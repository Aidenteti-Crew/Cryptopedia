import { createHash } from 'node:crypto'

import { parse, type HTMLElement } from 'node-html-parser'

import type { SourceConfig } from '../config/source-config.js'
import { normalizeTitle } from '../events/dedup.js'
import { cleanTags, nonEmpty, safePublicUrl } from '../events/sanitize.js'
import { zonedTimeToInstant } from '../events/time.js'
import type { ChainEventInput } from '../events/types.js'
import type { AdapterCursor } from '../ingestion/contracts.js'
import type { CalendarCollectionResult } from './luma-calendar-adapter.js'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

const BASE = 'https://www.tokenpost.kr'
const TIMEZONE = 'Asia/Seoul'
// The list shows the newest 10 per page; three pages cover about two months of new listings.
const LIST_PAGES = 3
const REQUEST_DELAY_MS = 1000
const HIDDEN_PLACE = /등록\s*시\s*(장소|주소)\s*공유/g

const CITIES: Record<string, string> = {
  서울: 'Seoul',
  부산: 'Busan',
  인천: 'Incheon',
  대구: 'Daegu',
  대전: 'Daejeon',
  광주: 'Gwangju',
  울산: 'Ulsan',
  세종: 'Sejong',
  제주: 'Jeju',
}

export interface TokenPostListItem {
  id: string
  when: string
}

const text = (el: HTMLElement | null | undefined): string =>
  (el?.textContent ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim()

// The value next to a label in one of the page's <dl> blocks ("행사일시", "장 소" ...).
function field(dl: HTMLElement | null, label: string): string | null {
  if (!dl) return null
  const want = label.replace(/\s/g, '')
  for (const dt of dl.querySelectorAll('dt')) {
    if (text(dt).replace(/\s/g, '') !== want) continue
    let next = dt.nextElementSibling
    while (next && next.tagName !== 'DD') next = next.nextElementSibling
    const value = text(next)
    return value && value !== '-' ? value : null
  }
  return null
}

export function parseList(html: string): TokenPostListItem[] {
  const root = parse(html)
  const items: TokenPostListItem[] = []
  for (const content of root.querySelectorAll('._eventList ._content')) {
    const href = content.querySelector('._title a')?.getAttribute('href') ?? ''
    const id = /^\/event\/(\d+)$/.exec(href)?.[1]
    if (id) items.push({ id, when: field(content.querySelector('dl'), '행사일시') ?? '' })
  }
  return items
}

// "26.12.17(목) 19:00 ~ 20:00", "26.11.25(수) 09:00 ~ 26.11.26(목) 18:00" or a bare date.
// All times are Korean time.
export function parseWhen(
  value: string
): { startsAt: Date; endsAt: Date | null; allDay: boolean } | null {
  const part = /(\d{2})\.(\d{2})\.(\d{2})(?:\([^)]*\))?\s*(\d{1,2}:\d{2})?/
  const [startText, endText] = value.split('~').map((s) => s.trim())
  const s = part.exec(startText ?? '')
  if (!s) return null
  const day = `20${s[1]}-${s[2]}-${s[3]}`
  const at = (date: string, time: string | undefined): Date =>
    zonedTimeToInstant(`${date}T${(time ?? '00:00').padStart(5, '0')}:00`, TIMEZONE)
  const startsAt = at(day, s[4])
  if (Number.isNaN(startsAt.getTime())) return null
  let endsAt: Date | null = null
  if (endText) {
    const e = part.exec(endText)
    if (e) endsAt = at(`20${e[1]}-${e[2]}-${e[3]}`, e[4])
    else if (/^\d{1,2}:\d{2}$/.test(endText)) endsAt = at(day, endText)
  }
  if (endsAt && (Number.isNaN(endsAt.getTime()) || endsAt <= startsAt)) endsAt = null
  return { startsAt, endsAt, allDay: !s[4] }
}

function categoryOf(tag: string, title: string): string {
  if (/hack|해커톤|buildathon/i.test(title) || /해커톤/.test(tag)) return 'HACKATHON'
  if (/세미나|컨퍼런스|포럼/.test(tag)) return 'CONFERENCE'
  if (/소모임|친목|파티|이벤트|밋업/.test(tag)) return 'COMMUNITY'
  return 'OTHER'
}

function cityOf(address: string | null): string | null {
  const first = address?.trim().slice(0, 2)
  return first ? (CITIES[first] ?? null) : null
}

// One event page. Returns null when the page has no title or no usable date.
export function parseEventPage(html: string, id: string, chain: string): ChainEventInput | null {
  const root = parse(html)
  const right = root.querySelector('._infoRight')
  const title = nonEmpty(text(right?.querySelector('._title')), 500)
  const dl = right?.querySelector('dl') ?? null
  const when = parseWhen(field(dl, '행사일시') ?? '')
  if (!title || !when) return null

  const tags = root.querySelectorAll('._cetegory span').map(text)
  const status = tags.find((t) => /신청|마감|종료|취소|연기/.test(t)) ?? ''
  const kind = root.querySelector('._cetegory .tagRound3')
  const place = field(dl, '장 소')
  const address = field(dl, '주 소')?.replace(HIDDEN_PLACE, '').replace(/^-\s*|\s*-$/g, '').trim() || null
  const isOnline = /^온라인$|online/i.test(place ?? '')
  const host = text(root.querySelector('._info dl dd'))
  const cover = root.querySelector('._infoLeft ._img img')?.getAttribute('src') ?? null

  return {
    chain,
    eventKey: `tokenpost-${id}`,
    title,
    summary: text(right?.querySelector('._intro1')).slice(0, 2000),
    startsAt: when.startsAt,
    endsAt: when.endsAt,
    timezone: TIMEZONE,
    allDay: when.allDay,
    organizer: host && host !== '-' ? nonEmpty(host, 200) : null,
    venueName: isOnline ? null : nonEmpty(place, 300),
    venueAddress: isOnline ? null : nonEmpty(address, 500),
    city: isOnline ? null : cityOf(address ?? place),
    country: isOnline ? null : 'KR',
    isOnline,
    sourceUrl: `${BASE}/event/${id}`,
    // The button leads to the host's own sign-up page (Luma, Event-us, a form); it is only
    // there while sign-up is open.
    registrationUrl: safePublicUrl(root.querySelector('._bottom ._button a')?.getAttribute('href')),
    imageUrl:
      cover && /^https:\/\/f\d\.tokenpost\.kr\//.test(cover) ? safePublicUrl(cover) : null,
    category: categoryOf(text(kind), title),
    tags: cleanTags(['TokenPost', text(kind) || null]),
    statusOverride: /취소/.test(status) ? 'CANCELLED' : /연기/.test(status) ? 'POSTPONED' : null,
    confidence: 1,
    publishedAt: null,
  }
}

// TokenPost sometimes lists one event twice, once in Korean and once in English. Same start, same
// end and the same opening words of the title: keep the newer listing.
export function dropRepeatedListings(events: ChainEventInput[]): number {
  const seen = new Map<string, ChainEventInput>()
  let dropped = 0
  for (const event of [...events].sort((a, b) => b.eventKey.localeCompare(a.eventKey, 'en', { numeric: true }))) {
    const key = [
      event.startsAt.getTime(),
      event.endsAt?.getTime() ?? '',
      normalizeTitle(event.title).slice(0, 20),
    ].join('|')
    if (seen.has(key)) {
      events.splice(events.indexOf(event), 1)
      dropped++
    } else seen.set(key, event)
  }
  return dropped
}

// Reads TokenPost's event board (tokenpost.kr/event), the listing Korean blockchain hosts post
// their meetups, conferences and hackathons to. robots.txt allows every crawler. We keep the
// facts (title, time, place, host, a short description) and link back to the TokenPost page and
// the host's sign-up page.
export class TokenPostEventAdapter {
  constructor(
    private readonly fetchFn: FetchLike = fetch,
    private readonly delayMs = REQUEST_DELAY_MS
  ) {}

  async collect(source: SourceConfig, cursor: AdapterCursor = {}): Promise<CalendarCollectionResult> {
    if (source.adapter !== 'TOKENPOST_EVENTS') {
      throw new Error('TokenPostEventAdapter requires adapter=TOKENPOST_EVENTS')
    }
    const listed: TokenPostListItem[] = []
    for (let page = 1; page <= LIST_PAGES; page++) {
      listed.push(...parseList(await this.get(page === 1 ? '/event' : `/event?page=${page}`)))
    }
    if (!listed.length) throw new Error('TokenPost event list had no events; the page layout may have changed')

    // A new listing, or a changed date on one, changes the list; status and text changes inside
    // a page wait for the next change to the list.
    const hash = createHash('sha256').update(JSON.stringify(listed)).digest('hex')
    if (hash === cursor.value) return { status: 'NOT_MODIFIED', events: [], skipped: {}, cursor }

    const events: ChainEventInput[] = []
    const skipped: Record<string, number> = {}
    for (const item of new Map(listed.map((i) => [i.id, i])).values()) {
      try {
        const event = parseEventPage(await this.get(`/event/${item.id}`), item.id, source.chain)
        if (event) events.push(event)
        else skipped['no title or date'] = (skipped['no title or date'] ?? 0) + 1
      } catch {
        skipped['page failed'] = (skipped['page failed'] ?? 0) + 1
      }
    }
    const repeated = dropRepeatedListings(events)
    if (repeated) skipped['listed twice'] = repeated
    return { status: 'SUCCESS', events, skipped, cursor: { value: hash } }
  }

  private async get(path: string): Promise<string> {
    if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs))
    const response = await this.fetchFn(`${BASE}${path}`, {
      headers: { 'User-Agent': 'cryptopedia-crawler', Accept: 'text/html' },
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) {
      throw new Error(`TokenPost request failed: ${response.status} ${response.statusText}`)
    }
    return response.text()
  }
}
