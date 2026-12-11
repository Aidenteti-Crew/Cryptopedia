import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { config as loadEnv } from 'dotenv'

import { createPgConnection } from '../db/pg-pool.js'
import { relatedChains } from '../events/related-chains.js'

// Events stored before related_chains was filled have it empty. This reads each active event's
// own text and sets related_chains the way collection now does (no LLM, no network). Only rows
// whose value changes are written; it can be run again safely.
//
//   node dist/src/bin/fill-related-chains.js --dry-run
//   node dist/src/bin/fill-related-chains.js

const __dirname = path.dirname(fileURLToPath(import.meta.url))
loadEnv()
loadEnv({ path: path.join(__dirname, '../../../../../.env') })

interface Row {
  id: string
  chain: string
  title: string
  summary: string | null
  organizer: string | null
  tags: string[] | null
  related_chains: string[] | null
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('DATABASE_URL is required')
  const dryRun = process.argv.includes('--dry-run')
  const connection = createPgConnection(databaseUrl)
  try {
    const { rows } = await connection.query(
      `SELECT id, chain, title, summary, organizer, tags, related_chains
         FROM content.chain_event WHERE revoked_at IS NULL`,
      []
    )
    const counts = new Map<string, number>()
    let changed = 0
    for (const row of rows as unknown as Row[]) {
      const next = relatedChains({ ...row, tags: row.tags ?? [] }, row.chain)
      for (const chain of next) counts.set(chain, (counts.get(chain) ?? 0) + 1)
      if (JSON.stringify(next) === JSON.stringify(row.related_chains ?? [])) continue
      changed++
      if (dryRun) {
        console.log(`${row.chain} · ${row.title} → [${next.join(', ')}]`)
        continue
      }
      await connection.query(`UPDATE content.chain_event SET related_chains = $2 WHERE id = $1`, [
        row.id,
        next,
      ])
    }
    console.log(
      `${dryRun ? 'would change' : 'changed'} ${changed} of ${rows.length} events;`,
      Object.fromEntries(counts)
    )
  } finally {
    await connection.close()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
