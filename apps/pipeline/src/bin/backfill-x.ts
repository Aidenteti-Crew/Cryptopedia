import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { config as loadEnv } from 'dotenv'

import { ApifyAdapter } from '../adapters/apify-adapter.js'
import { loadSourceConfig, type SourceConfig } from '../config/source-config.js'
import { insertArticles } from '../db/article-repository.js'
import { createPgConnection } from '../db/pg-pool.js'
import { getOrCreateSource } from '../db/source-repository.js'
import { validateArticle } from '../ingestion/validate.js'

// The daily X (Apify) sources read the newest 50 posts of each account, so a newly added
// account starts with only a few days. This one-off backfill asks the same actor for an
// account's posts since a date (search "from:<handle> since:<date>") and stores them like a
// normal run. Classification (classify.js) and scoring (score.js) pick them up afterwards.
// The source's cursor is left alone, so the daily run continues as before.
//
// Apify bills per post (minimum 50 per query), so --max caps each account.
//
//   node dist/src/bin/backfill-x.js --chains ethereum,solana --since 2026-11-28 --max 120 --dry-run
//   node dist/src/bin/backfill-x.js --chains ethereum,solana --since 2026-11-28 --max 120

const __dirname = path.dirname(fileURLToPath(import.meta.url))
loadEnv()
loadEnv({ path: path.join(__dirname, '../../../../../.env') })
const CONFIG_PATH = path.join(__dirname, '../../../config/sources.yaml')

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

/** x.com/<handle> → handle */
export function xHandle(source: Pick<SourceConfig, 'url'>): string | null {
  const match = /^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/?$/.exec(source.url)
  return match?.[1] ?? null
}

/** The actor input for "posts of this account since the date (and before --until)", newest first.
 *  A busy account fills --max within a few days, so an older window is asked with --until. */
export function backfillInput(handle: string, since: string, maxItems: number, until?: string) {
  const query = `from:${handle} since:${since}${until ? ` until:${until}` : ''}`
  return { searchTerms: [query], sort: 'Latest', maxItems }
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('DATABASE_URL is required')
  const since = arg('--since')
  if (!since || !/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new Error('--since YYYY-MM-DD is required')
  const until = arg('--until')
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('--until must be YYYY-MM-DD')
  const only = (arg('--sources') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const chains = (arg('--chains') ?? '').split(',').map((c) => c.trim()).filter(Boolean)
  if (!chains.length) throw new Error('--chains a,b is required')
  const maxItems = Number(arg('--max') ?? 100)
  if (!Number.isInteger(maxItems) || maxItems < 50 || maxItems > 500) throw new Error('--max must be 50..500')
  const dryRun = process.argv.includes('--dry-run')

  const sources = loadSourceConfig(CONFIG_PATH).filter(
    (s) =>
      s.adapter === 'APIFY' &&
      s.enabled !== false &&
      chains.includes(s.chain ?? '') &&
      xHandle(s) &&
      (!only.length || only.includes(xHandle(s)!))
  )
  console.log(
    `[backfill-x] ${sources.length} accounts, since ${since}${until ? ` until ${until}` : ''}, at most ${maxItems} posts each`
  )
  if (dryRun) {
    for (const s of sources) console.log(`  would ask: ${s.sourceName} (${xHandle(s)})`)
    return
  }

  const adapter = new ApifyAdapter()
  const connection = createPgConnection(databaseUrl)
  try {
    for (const source of sources) {
      const handle = xHandle(source)!
      const backfill: SourceConfig = {
        ...source,
        apify: { ...source.apify!, input: backfillInput(handle, since, maxItems, until) },
        // the backfill window is the point: do not drop posts older than the daily window
        recencyWindowDays: undefined,
      }
      const record = await getOrCreateSource(connection.query, {
        urlHandle: source.url,
        name: source.sourceName,
        type: source.sourceType,
      })
      const result = await adapter.collect(backfill, {})
      const valid = result.articles.filter(
        (article) =>
          validateArticle(article, {
            minBodyLength: source.minBodyLength,
            excludeTitlePatterns: source.excludeTitlePatterns,
          }).length === 0
      )
      const inserted = await insertArticles(connection.query, record.id, valid)
      console.log(
        `[backfill-x] ${source.sourceName}: ${result.articles.length} posts, ${inserted.inserted} new, ${inserted.skippedDuplicate} already stored`
      )
    }
  } finally {
    await connection.close()
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
