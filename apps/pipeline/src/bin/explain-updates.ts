import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { config as loadEnv } from 'dotenv'

import { classifyArticle } from '../classify/classify-article.js'
import { supportedChangeLines } from '../classify/evidence.js'
import { OpenAiCompatibleClient, llmConfigFromEnv } from '../classify/llm-client.js'
import { loadSourceConfig } from '../config/source-config.js'
import { createPgConnection } from '../db/pg-pool.js'

// Updates classified before "what changed" existed have it empty. This asks the model again for
// those rows and writes only what_changed; title and summary stay as they are. Lines whose quote is not in the post are dropped, as in classify.
//   node dist/bin/explain-updates.js --dry-run [--limit 5]
//   node dist/bin/explain-updates.js --backup before.json [--all]
// Without --all only rows with no lines yet are asked again.

const __dirname = path.dirname(fileURLToPath(import.meta.url))
loadEnv()
loadEnv({ path: path.join(__dirname, '../../../../../.env') })
const CONFIG_PATH = path.join(__dirname, '../../../config/sources.yaml')

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

interface Row {
  id: string
  update_title: string
  what_changed: unknown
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
  const onlyEmpty = !process.argv.includes('--all')

  const kinds = Object.fromEntries(loadSourceConfig(CONFIG_PATH).map((s) => [s.url, s.contentKind]))
  const llm = new OpenAiCompatibleClient(llmConfigFromEnv())
  const connection = createPgConnection(databaseUrl)
  try {
    const { rows } = await connection.query(
      `SELECT t.id, t.title AS update_title, t.what_changed,
              a.title, a.url, a.author, a.content_raw AS body, a.published_at,
              s.name AS source_name, s.url_handle AS source_url
         FROM content.tech_update t
         JOIN content.article_raw a ON a.id = t.article_raw_id
         JOIN content.source s ON s.id = a.source_id
        WHERE t.revoked_at IS NULL
          ${onlyEmpty ? "AND t.what_changed = '[]'::jsonb" : ''}
        ORDER BY a.published_at DESC
        LIMIT $1`,
      [limit]
    )
    type Result = {
      id: string
      title: string
      before: { what_changed: unknown }
      after?: { what_changed: unknown[]; dropped: number }
      skipped?: string
    }
    const results: Result[] = []
    for (const row of rows as unknown as Row[]) {
      const base = {
        id: row.id,
        title: row.update_title,
        before: { what_changed: row.what_changed },
      }
      let result: Result
      try {
        const { classification: c } = await classifyArticle(llm, {
          title: row.title,
          url: row.url,
          author: row.author,
          body: row.body,
          publishedAt: new Date(row.published_at),
          sourceName: row.source_name,
          contentKind: kinds[row.source_url] ?? 'UNKNOWN',
        })
        const lines = supportedChangeLines(c.tech?.what_changed ?? [], row.body)
        result =
          c.category !== 'TECH_UPDATE'
            ? { ...base, skipped: `model now says ${c.category}` }
            : !lines.kept.length
              ? { ...base, skipped: `nothing backed by the post (${lines.dropped} lines dropped)` }
              : { ...base, after: { what_changed: lines.kept, dropped: lines.dropped } }
      } catch (error) {
        result = { ...base, skipped: error instanceof Error ? error.message : String(error) }
      }
      results.push(result)
      console.log(
        `[explain-updates] ${result.skipped ? `SKIP (${result.skipped})` : `OK   ${result.after!.what_changed.length} lines, ${result.after!.dropped} dropped`}  ${row.update_title.slice(0, 50)}`
      )
    }

    const updates = results.filter((r) => r.after)
    if (dryRun) {
      console.log(JSON.stringify(updates.map(({ title, after }) => ({ title, ...after })), null, 2))
      console.log(`[explain-updates] DRY RUN, nothing written. ${updates.length} of ${results.length} would change.`)
      return
    }
    writeFileSync(backup!, JSON.stringify(results.map(({ id, before }) => ({ id, ...before })), null, 2))
    for (const r of updates) {
      await connection.query(
        `UPDATE content.tech_update SET what_changed = $2::jsonb, updated_at = now() WHERE id = $1`,
        [r.id, JSON.stringify(r.after!.what_changed)]
      )
    }
    console.log(`[explain-updates] updated ${updates.length} of ${results.length}; previous values in ${backup}`)
  } finally {
    await connection.close()
  }
}

main().catch((err) => {
  console.error('[explain-updates] fatal error:', err instanceof Error ? err.message : err)
  process.exitCode = 1
})
