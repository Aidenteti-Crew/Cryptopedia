import { v7 as uuidv7 } from 'uuid'

import {
  isCalendarEventKey,
  SAME_EVENT_SEARCH_MS,
  startsMatch,
  titlesMatch,
  type EventTiming,
} from '../events/dedup.js'
import { relatedChains } from '../events/related-chains.js'
import type { ChainEventInput } from '../events/types.js'
import type { QueryFn } from './query.js'

export interface UpsertChainEventsResult {
  inserted: number
  updated: number
}

// A calendar feed is the source of truth for its events, so a repeated event key updates the
// row (rescheduled time, revealed address) instead of keeping the first version. importance and
// first_article_raw_id are left alone: the feed does not provide them.
export async function upsertChainEvents(
  query: QueryFn,
  events: ChainEventInput[]
): Promise<UpsertChainEventsResult> {
  let inserted = 0
  let updated = 0
  for (const e of events) {
    const result = await query(
      `INSERT INTO content.chain_event
         (id, chain, event_key, title, summary, starts_at, ends_at, timezone, all_day, organizer,
          venue_name, venue_address, city, country, is_online, source_url, registration_url,
          category, tags, status_override, confidence, published_at, image_url, related_chains,
          fetched_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
               $19, $20, $21, $22, $23, $24, now())
       ON CONFLICT (chain, event_key) WHERE (revoked_at IS NULL) DO UPDATE SET
         title = EXCLUDED.title,
         summary = EXCLUDED.summary,
         starts_at = EXCLUDED.starts_at,
         ends_at = EXCLUDED.ends_at,
         timezone = EXCLUDED.timezone,
         all_day = EXCLUDED.all_day,
         organizer = EXCLUDED.organizer,
         venue_name = EXCLUDED.venue_name,
         venue_address = EXCLUDED.venue_address,
         city = EXCLUDED.city,
         country = EXCLUDED.country,
         is_online = EXCLUDED.is_online,
         source_url = EXCLUDED.source_url,
         registration_url = EXCLUDED.registration_url,
         category = EXCLUDED.category,
         tags = EXCLUDED.tags,
         status_override = EXCLUDED.status_override,
         confidence = EXCLUDED.confidence,
         -- a page that could not be read this run keeps the cover found earlier
         image_url = COALESCE(EXCLUDED.image_url, content.chain_event.image_url),
         related_chains = EXCLUDED.related_chains,
         fetched_at = now()
       RETURNING (xmax = 0) AS inserted`,
      [
        uuidv7(),
        e.chain,
        e.eventKey,
        e.title,
        e.summary,
        e.startsAt,
        e.endsAt,
        e.timezone,
        e.allDay,
        e.organizer,
        e.venueName,
        e.venueAddress,
        e.city,
        e.country,
        e.isOnline,
        e.sourceUrl,
        e.registrationUrl,
        e.category,
        e.tags,
        e.statusOverride,
        e.confidence,
        e.publishedAt,
        e.imageUrl,
        relatedChains(e, e.chain),
      ]
    )
    const row = result.rows[0] as { inserted: boolean } | undefined
    if (row?.inserted) inserted++
    else updated++
  }
  return { inserted, updated }
}

export interface MatchedEvent {
  id: string
  eventKey: string
}

// Finds an active event on the same chain that starts at the same time (or on the same day, when
// either side is all-day) and has a matching title. Calendar (Luma) rows are preferred when
// several match, as the official event page.
export async function findMatchingEvent(
  query: QueryFn,
  chain: string,
  event: EventTiming & { title: string }
): Promise<MatchedEvent | null> {
  const start = new Date(event.startsAt)
  const result = await query(
    `SELECT id, event_key, title, starts_at, all_day, timezone FROM content.chain_event
      WHERE chain = $1 AND revoked_at IS NULL
        AND starts_at BETWEEN $2::timestamptz AND $3::timestamptz`,
    [
      chain,
      new Date(start.getTime() - SAME_EVENT_SEARCH_MS),
      new Date(start.getTime() + SAME_EVENT_SEARCH_MS),
    ]
  )
  const matches = result.rows
    .filter((r) =>
      startsMatch(event, {
        startsAt: r.starts_at as Date | string,
        allDay: Boolean(r.all_day),
        timezone: (r.timezone as string | null) ?? null,
      })
    )
    .map((r) => ({ id: String(r.id), eventKey: String(r.event_key), title: String(r.title) }))
    .filter((r) => titlesMatch(r.title, event.title))
    .sort((a, b) => Number(isCalendarEventKey(b.eventKey)) - Number(isCalendarEventKey(a.eventKey)))
  const best = matches[0]
  return best ? { id: best.id, eventKey: best.eventKey } : null
}

export async function linkEventSource(
  query: QueryFn,
  eventId: string,
  articleRawId: string | null,
  sourceUrl: string
): Promise<void> {
  await query(
    `INSERT INTO content.chain_event_source (id, chain_event_id, article_raw_id, source_url)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (chain_event_id, source_url) DO NOTHING`,
    [uuidv7(), eventId, articleRawId, sourceUrl]
  )
}

// After a calendar import: an event first created from a post (LLM path) that the calendar now
// also lists is folded into the calendar row. Its sources move over and the post-derived row is
// revoked, so the API shows the event once, with the official page as its source.
export async function absorbDuplicateEvents(query: QueryFn, chain: string): Promise<number> {
  const result = await query(
    `SELECT id, event_key, title, starts_at, all_day, timezone, first_article_raw_id, source_url
       FROM content.chain_event
      WHERE chain = $1 AND revoked_at IS NULL AND event_key NOT LIKE 'luma-%'`,
    [chain]
  )
  let absorbed = 0
  for (const row of result.rows) {
    const match = await findMatchingEvent(query, chain, {
      startsAt: row.starts_at as Date | string,
      allDay: Boolean(row.all_day),
      timezone: (row.timezone as string | null) ?? null,
      title: String(row.title),
    })
    if (!match || !isCalendarEventKey(match.eventKey)) continue
    if (row.source_url) {
      await linkEventSource(
        query,
        match.id,
        (row.first_article_raw_id as string | null) ?? null,
        String(row.source_url)
      )
    }
    await query(
      `UPDATE content.chain_event SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL`,
      [row.id]
    )
    absorbed++
  }
  return absorbed
}

// Luma pages live at both luma.com and lu.ma; compare them as one address.
function lumaAddresses(url: string | null): string[] {
  const slug = url && /^https:\/\/(?:lu\.ma|luma\.com)\/([^/?#]+)/.exec(url)?.[1]
  return slug ? [`https://luma.com/${slug}`, `https://lu.ma/${slug}`] : []
}

// A listing from an event board (TokenPost) that a Luma calendar already holds, in any feed: it
// links to the same Luma page, or starts at the same time under a matching title. The calendar
// row is the one shown; the board's row is not stored.
export async function findCalendarDuplicate(
  query: QueryFn,
  event: EventTiming & { title: string; registrationUrl: string | null; sourceUrl: string | null }
): Promise<string | null> {
  const start = new Date(event.startsAt)
  const urls = [...lumaAddresses(event.registrationUrl), ...lumaAddresses(event.sourceUrl)]
  const result = await query(
    `SELECT id, title, starts_at, all_day, timezone, source_url FROM content.chain_event
      WHERE revoked_at IS NULL AND event_key LIKE 'luma-%'
        AND (source_url = ANY($1::text[]) OR starts_at BETWEEN $2::timestamptz AND $3::timestamptz)`,
    [
      urls,
      new Date(start.getTime() - SAME_EVENT_SEARCH_MS),
      new Date(start.getTime() + SAME_EVENT_SEARCH_MS),
    ]
  )
  const match = result.rows.find(
    (r) =>
      urls.includes(String(r.source_url)) ||
      (startsMatch(event, {
        startsAt: r.starts_at as Date | string,
        allDay: Boolean(r.all_day),
        timezone: (r.timezone as string | null) ?? null,
      }) &&
        titlesMatch(String(r.title), event.title))
  )
  return match ? String(match.id) : null
}

// Board rows stored before the calendar listed the same event are folded into the calendar row
// once it does: the board page becomes one of its sources and the board row is revoked.
export async function absorbBoardDuplicates(query: QueryFn): Promise<number> {
  const result = await query(
    `SELECT id, title, starts_at, all_day, timezone, source_url, registration_url
       FROM content.chain_event
      WHERE revoked_at IS NULL AND event_key LIKE 'tokenpost-%'`,
    []
  )
  let absorbed = 0
  for (const row of result.rows) {
    const match = await findCalendarDuplicate(query, {
      startsAt: row.starts_at as Date | string,
      allDay: Boolean(row.all_day),
      timezone: (row.timezone as string | null) ?? null,
      title: String(row.title),
      registrationUrl: (row.registration_url as string | null) ?? null,
      sourceUrl: (row.source_url as string | null) ?? null,
    })
    if (!match) continue
    if (row.source_url) await linkEventSource(query, match, null, String(row.source_url))
    await query(
      `UPDATE content.chain_event SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL`,
      [row.id]
    )
    absorbed++
  }
  return absorbed
}
