import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { config as loadEnv } from 'dotenv'

import { classifyArticle } from '../classify/classify-article.js'
import { OpenAiCompatibleClient, llmConfigFromEnv } from '../classify/llm-client.js'
import { loadSourceConfig } from '../config/source-config.js'
import { createPgConnection } from '../db/pg-pool.js'

// classify only handles articles with no classification yet, so rows classified before
// concept_ids existed never get one. This re-asks the model for the tech updates and macro news
// already shown and merges ONLY concept_ids into their raw_json; category, importance, title and
// summary stay as they are. The previous concept_ids go to --backup first so a run can be undone.
//
//   node dist/src/bin/tag-concepts.js --dry-run [--limit 5]
//   node dist/src/bin/tag-concepts.js --backup concept-backup.json [--all]
//
// Without --all only rows that have no concept_ids yet are asked.

const __dirname = path.dirname(fileURLToPath(import.meta.url))
loadEnv()
loadEnv({ path: path.join(__dirname, '../../../../../.env') })
const CONFIG_PATH = path.join(__dirname, '../../../config/sources.yaml')

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

interface Row {
  article_raw_id: string
  old_concept_ids: unknown
  title: string
  url: string
  author: string | null
  body: string | null
  published_at: Date
  source_name: string
  source_url: string
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('DATABASE_URL is required')
  const dryRun = process.argv.includes('--dry-run')
  const backup = arg('--backup')
  if (!dryRun && !backup) throw new Error('--backup <file.json> is required unless --dry-run')
  const limit = Number(arg('--limit') ?? 1000)
  const onlyMissing = !process.argv.includes('--all')

  const sources = Object.fromEntries(
    loadSourceConfig(CONFIG_PATH).map((s) => [s.url, { contentKind: s.contentKind, chain: s.chain }])
  )
  const llm = new OpenAiCompatibleClient(llmConfigFromEnv())
  const connection = createPgConnection(databaseUrl)
  try {
    const { rows } = await connection.query(
      `SELECT c.article_raw_id, c.raw_json->'concept_ids' AS old_concept_ids,
              a.title, a.url, a.author, a.content_raw AS body, a.published_at,
              s.name AS source_name, s.url_handle AS source_url
         FROM content.article_classification c
         JOIN content.article_raw a ON a.id = c.article_raw_id
         JOIN content.source s ON s.id = a.source_id
        WHERE c.status = 'SUCCESS' AND c.category IN ('TECH_UPDATE', 'MACRO')
          ${onlyMissing ? "AND NOT (c.raw_json ? 'concept_ids')" : ''}
        ORDER BY a.published_at DESC
        LIMIT $1`,
      [limit]
    )
    type Result = { id: string; before: unknown; after?: string[]; skipped?: string }
    const results: Result[] = []
    for (const row of rows as unknown as Row[]) {
      const source = sources[row.source_url]
      let result: Result
      if (!source) {
        result = { id: row.article_raw_id, before: row.old_concept_ids, skipped: 'source not in sources.yaml' }
      } else {
        try {
          const { rawJson } = await classifyArticle(llm, {
            title: row.title,
            url: row.url,
            author: row.author,
            body: row.body,
            publishedAt: new Date(row.published_at),
            sourceName: row.source_name,
            contentKind: source.contentKind,
            chain: source.chain,
          })
          result = { id: row.article_raw_id, before: row.old_concept_ids, after: rawJson.concept_ids as string[] }
        } catch (error) {
          result = {
            id: row.article_raw_id,
            before: row.old_concept_ids,
            skipped: error instanceof Error ? error.message : String(error),
          }
        }
      }
      results.push(result)
      console.log(
        `[tag-concepts] ${result.skipped ? `SKIP (${result.skipped})` : 'OK  '} ${row.title.slice(0, 50)}${result.after ? `  ->  ${result.after.join(', ') || '(none)'}` : ''}`
      )
    }

    const updates = results.filter((r) => r.after)
    if (dryRun) {
      console.log(`[tag-concepts] DRY RUN, nothing written. ${updates.length} of ${results.length} would be tagged.`)
      return
    }
    writeFileSync(backup!, JSON.stringify(results.map(({ id, before }) => ({ id, concept_ids: before ?? null })), null, 2))
    for (const r of updates) {
      await connection.query(
        `UPDATE content.article_classification
            SET raw_json = raw_json || jsonb_build_object('concept_ids', $2::jsonb)
          WHERE article_raw_id = $1`,
        [r.id, JSON.stringify(r.after)]
      )
    }
    console.log(`[tag-concepts] tagged ${updates.length} of ${results.length}; previous values in ${backup}`)
  } finally {
    await connection.close()
  }
}

main().catch((err) => {
  console.error('[tag-concepts] fatal error:', err instanceof Error ? err.message : err)
  process.exitCode = 1
})
