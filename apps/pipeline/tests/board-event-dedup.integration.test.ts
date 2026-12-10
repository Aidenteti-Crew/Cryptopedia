import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { CalendarCollectionResult } from '../src/adapters/luma-calendar-adapter.js'
import type { SourceConfig } from '../src/config/source-config.js'
import { createPgConnection, type PgConnection } from '../src/db/pg-pool.js'
import type { ChainEventInput } from '../src/events/types.js'
import { runLumaSource, type EventFeedAdapter } from '../src/jobs/run-luma-source.js'

// Needs Postgres with the chain_event table (TEST_DATABASE_URL). Board listings (TokenPost) that a
// Luma calendar already holds must end up stored once, whichever source is read first.
const url = process.env.TEST_DATABASE_URL
const TAG = `itest-board-${Date.now()}`
const LUMA_CHAIN = `${TAG}-luma`
const BOARD_CHAIN = `${TAG}-board`

function event(over: Partial<ChainEventInput> & Pick<ChainEventInput, 'chain' | 'eventKey' | 'title' | 'startsAt'>): ChainEventInput {
  return {
    summary: '',
    endsAt: null,
    timezone: 'Asia/Seoul',
    allDay: false,
    organizer: null,
    venueName: null,
    venueAddress: null,
    city: 'Seoul',
    country: 'KR',
    isOnline: false,
    sourceUrl: null,
    registrationUrl: null,
    imageUrl: null,
    category: 'COMMUNITY',
    tags: [],
    statusOverride: null,
    confidence: 1,
    publishedAt: null,
    ...over,
  }
}

const feed = (events: ChainEventInput[]): EventFeedAdapter => ({
  collect: async (): Promise<CalendarCollectionResult> => ({
    status: 'SUCCESS',
    events: events.map((e) => ({ ...e })),
    skipped: {},
    cursor: { value: `${Date.now()}-${Math.random()}` },
  }),
})

const config = (chain: string, name: string, adapter: SourceConfig['adapter']): SourceConfig => ({
  url: `https://example.com/${TAG}/${name}`,
  chain,
  sourceName: `${TAG} ${name}`,
  sourceType: 'WEBSITE',
  adapter,
  contentKind: 'EVENT',
  authority: 'THIRD_PARTY',
  enabled: true,
  consecutiveFailuresThreshold: 3,
})

describe.skipIf(!url)('board listings against Luma calendars (real Postgres)', () => {
  let connection: PgConnection
  const active = async () =>
    (
      await connection.query(
        `SELECT event_key FROM content.chain_event
          WHERE chain = ANY($1::text[]) AND revoked_at IS NULL ORDER BY event_key`,
        [[LUMA_CHAIN, BOARD_CHAIN]]
      )
    ).rows.map((r) => String(r.event_key))

  beforeAll(() => {
    connection = createPgConnection(url!)
  })

  afterAll(async () => {
    const q = connection.query
    await q(
      `DELETE FROM content.chain_event_source WHERE chain_event_id IN
         (SELECT id FROM content.chain_event WHERE chain = ANY($1::text[]))`,
      [[LUMA_CHAIN, BOARD_CHAIN]]
    )
    await q('DELETE FROM content.chain_event WHERE chain = ANY($1::text[])', [[LUMA_CHAIN, BOARD_CHAIN]])
    await q(`DELETE FROM content.source WHERE url_handle LIKE $1`, [`https://example.com/${TAG}/%`])
    await connection.close()
  })

  it('stores each event once, whichever source comes first', async () => {
    const lumaSource = config(LUMA_CHAIN, 'luma', 'LUMA_DISCOVER')
    const boardSource = config(BOARD_CHAIN, 'board', 'TOKENPOST_EVENTS')

    // 1. The board lists a hackathon before any calendar has it, and a meetup only it knows.
    const hackathon = event({
      chain: BOARD_CHAIN,
      eventKey: `tokenpost-${TAG}-1`,
      title: `${TAG} Busan Blockchain Hackathon`,
      startsAt: new Date('2031-03-07T01:00:00Z'),
      sourceUrl: 'https://www.tokenpost.kr/event/1',
    })
    const boardOnly = event({
      chain: BOARD_CHAIN,
      eventKey: `tokenpost-${TAG}-2`,
      title: `${TAG} Coffee Chat`,
      startsAt: new Date('2031-03-08T05:00:00Z'),
    })
    await runLumaSource(connection.query, boardSource, feed([hackathon, boardOnly]))
    expect(await active()).toEqual([`tokenpost-${TAG}-1`, `tokenpost-${TAG}-2`])

    // 2. A calendar lists the same hackathon (worded a little differently): the board row folds in.
    const lumaHackathon = event({
      chain: LUMA_CHAIN,
      eventKey: `luma-evt-${TAG}A`,
      title: `${TAG} Busan Blockchain Hackathon 2031`,
      startsAt: new Date('2031-03-07T01:30:00Z'),
      sourceUrl: `https://luma.com/${TAG}-hack`,
    })
    const lumaNight = event({
      chain: LUMA_CHAIN,
      eventKey: `luma-evt-${TAG}B`,
      title: `${TAG} Night`,
      startsAt: new Date('2031-03-20T10:00:00Z'),
      sourceUrl: `https://luma.com/${TAG}-night`,
    })
    const second = await runLumaSource(connection.query, lumaSource, feed([lumaHackathon, lumaNight]))
    expect(second.absorbed).toBe(1)
    expect(await active()).toEqual([`luma-evt-${TAG}A`, `luma-evt-${TAG}B`, `tokenpost-${TAG}-2`])
    const sources = await connection.query(
      `SELECT s.source_url FROM content.chain_event_source s JOIN content.chain_event e ON e.id = s.chain_event_id
        WHERE e.event_key = $1`,
      [`luma-evt-${TAG}A`]
    )
    expect(sources.rows.map((r) => r.source_url)).toEqual(['https://www.tokenpost.kr/event/1'])

    // 3. The board is read again: the hackathon is not stored again, and a listing whose sign-up
    // link is a calendar's Luma page (lu.ma spelling, unrelated title) is left out too.
    const viaLink = event({
      chain: BOARD_CHAIN,
      eventKey: `tokenpost-${TAG}-3`,
      title: '연말 네트워킹',
      startsAt: new Date('2031-03-20T10:00:00Z'),
      registrationUrl: `https://lu.ma/${TAG}-night`,
    })
    const third = await runLumaSource(connection.query, boardSource, feed([hackathon, boardOnly, viaLink]))
    expect(third.skipped).toEqual({ 'already on a Luma calendar': 2 })
    expect(await active()).toEqual([`luma-evt-${TAG}A`, `luma-evt-${TAG}B`, `tokenpost-${TAG}-2`])
  })
})
