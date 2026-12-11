import { LumaCalendarAdapter, type CalendarCollectionResult } from '../adapters/luma-calendar-adapter.js'
import { LumaDiscoverAdapter } from '../adapters/luma-discover-adapter.js'
import { TokenPostEventAdapter } from '../adapters/tokenpost-event-adapter.js'
import type { AdapterCursor } from '../ingestion/contracts.js'
import type { SourceConfig } from '../config/source-config.js'
import {
  absorbBoardDuplicates,
  absorbDuplicateEvents,
  findCalendarDuplicate,
  upsertChainEvents,
} from '../db/chain-event-repository.js'
import { isCalendarEventKey } from '../events/dedup.js'
import type { ChainEventInput } from '../events/types.js'
import type { QueryFn } from '../db/query.js'
import {
  getOrCreateSource,
  getSourceCursor,
  recordSourceFailure,
  recordSourceSuccess,
  setSourceCursor,
} from '../db/source-repository.js'

export interface RunLumaSourceResult {
  status: 'SUCCESS' | 'NOT_MODIFIED'
  sourceId: string
  inserted: number
  updated: number
  // Post-derived events folded into the calendar's version of the same event.
  absorbed: number
  skipped: Record<string, number>
}

export interface EventFeedAdapter {
  collect(source: SourceConfig, cursor?: AdapterCursor): Promise<CalendarCollectionResult>
}

function defaultAdapter(source: SourceConfig): EventFeedAdapter {
  if (source.adapter === 'LUMA_DISCOVER') return new LumaDiscoverAdapter()
  if (source.adapter === 'TOKENPOST_EVENTS') return new TokenPostEventAdapter()
  return new LumaCalendarAdapter()
}

// Board listings a Luma calendar already holds are left out, so one event is stored once.
async function withoutCalendarDuplicates(
  query: QueryFn,
  events: ChainEventInput[],
  skipped: Record<string, number>
): Promise<ChainEventInput[]> {
  const kept: ChainEventInput[] = []
  for (const event of events) {
    if (!isCalendarEventKey(event.eventKey) && (await findCalendarDuplicate(query, event))) {
      skipped['already on a Luma calendar'] = (skipped['already on a Luma calendar'] ?? 0) + 1
    } else kept.push(event)
  }
  return kept
}

// Calendar events are structured already, so they go straight to content.chain_event with no
// article row and no LLM step. Same source lifecycle as the other runners.
export async function runLumaSource(
  query: QueryFn,
  source: SourceConfig,
  adapter: EventFeedAdapter = defaultAdapter(source)
): Promise<RunLumaSourceResult> {
  const sourceRecord = await getOrCreateSource(query, {
    urlHandle: source.url,
    name: source.sourceName,
    type: source.sourceType,
  })

  try {
    const cursor = (await getSourceCursor(query, sourceRecord.id)) ?? {}
    const result = await adapter.collect(source, cursor)
    if (result.status === 'NOT_MODIFIED') {
      // Posts classified since the last import may duplicate calendar events, so this runs even
      // when the calendar itself did not change.
      const absorbed =
        (await absorbDuplicateEvents(query, source.chain)) + (await absorbBoardDuplicates(query))
      await recordSourceSuccess(query, sourceRecord.id)
      return {
        status: 'NOT_MODIFIED',
        sourceId: sourceRecord.id,
        inserted: 0,
        updated: 0,
        absorbed,
        skipped: {},
      }
    }

    const events = await withoutCalendarDuplicates(query, result.events, result.skipped)
    const { inserted, updated } = await upsertChainEvents(query, events)
    const absorbed =
      (await absorbDuplicateEvents(query, source.chain)) + (await absorbBoardDuplicates(query))
    await setSourceCursor(query, sourceRecord.id, result.cursor)
    await recordSourceSuccess(query, sourceRecord.id)
    return {
      status: 'SUCCESS',
      sourceId: sourceRecord.id,
      inserted,
      updated,
      absorbed,
      skipped: result.skipped,
    }
  } catch (error) {
    await recordSourceFailure(
      query,
      sourceRecord.id,
      error instanceof Error ? error.message : String(error),
      source.consecutiveFailuresThreshold
    )
    throw error
  }
}
