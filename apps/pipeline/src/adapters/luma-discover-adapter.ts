import { createHash } from 'node:crypto'

import type { SourceConfig } from '../config/source-config.js'
import { cleanTags, nonEmpty, safePublicUrl } from '../events/sanitize.js'
import { countryCodeFromName } from '../events/time.js'
import type { ChainEventInput } from '../events/types.js'
import type { AdapterCursor } from '../ingestion/contracts.js'
import type { CalendarCollectionResult } from './luma-calendar-adapter.js'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

// Shapes of the parts of Luma's discover and event responses this adapter reads.
interface GeoInfo {
  address?: string | null
  full_address?: string | null
  city?: string | null
  region?: string | null
  country?: string | null
  country_code?: string | null
  mode?: string | null
}
export interface DiscoverEvent {
  api_id: string
  name: string
  start_at: string
  end_at?: string | null
  timezone?: string | null
  url: string
  cover_url?: string | null
  location_type?: string | null
  geo_address_info?: GeoInfo | null
}
export interface DiscoverEntry {
  event: DiscoverEvent
  calendar?: { name?: string | null } | null
  hosts?: { name?: string | null }[]
}
interface DiscoverPage {
  entries?: DiscoverEntry[]
  has_more?: boolean
  next_cursor?: string | null
}
interface ProseNode {
  type?: string
  text?: string
  content?: ProseNode[]
}

const MAX_PAGES = 5

// Luma's event description is a ProseMirror document. Each block becomes one line; the first
// heading usually repeats the title and "Hosted by …" is already the organizer, so both go.
export function descriptionText(doc: ProseNode | null | undefined, title: string): string {
  const lines: string[] = []
  const walk = (node: ProseNode): string =>
    node.text ?? (node.content ?? []).map(walk).join(node.type === 'paragraph' ? '' : ' ')
  for (const block of doc?.content ?? []) {
    const line = walk(block).replace(/\s+/g, ' ').trim()
    if (!line || line === title.trim() || /^hosted by\b/i.test(line)) continue
    lines.push(line)
  }
  return lines.join(' ').slice(0, 2000)
}

function categoryOf(title: string): string {
  if (/hack|buildathon|해커톤/i.test(title)) return 'HACKATHON'
  if (/summit|conference|컨퍼런스|서밋|포럼|forum/i.test(title)) return 'CONFERENCE'
  return 'COMMUNITY'
}

function coverUrl(raw: string | null | undefined): string | null {
  const path = /^https:\/\/images\.lumacdn\.com\/(.+)$/.exec(raw ?? '')?.[1]
  if (!path || path.includes('..')) return null
  return `https://images.lumacdn.com/cdn-cgi/image/format=auto,fit=cover,width=480,height=480/${path}`
}

function countryOf(geo: GeoInfo | null | undefined): string | null {
  const code = geo?.country_code?.trim().toUpperCase()
  if (code && /^[A-Z]{2}$/.test(code)) return code
  return countryCodeFromName(geo?.country ?? null)
}

// One discover entry as a chain event. The key matches the calendar adapter's (`luma-evt-…`), so
// an event that also sits in a subscribed calendar of the same feed is one row, not two.
export function mapDiscoverEntry(
  entry: DiscoverEntry,
  context: { chain: string; description: string }
): ChainEventInput | null {
  const ev = entry.event
  const title = nonEmpty(ev.name, 500)
  const startsAt = new Date(ev.start_at)
  if (!title || !/^evt-[A-Za-z0-9]+$/.test(ev.api_id) || Number.isNaN(startsAt.getTime())) {
    return null
  }
  let endsAt = ev.end_at ? new Date(ev.end_at) : null
  if (endsAt && (Number.isNaN(endsAt.getTime()) || endsAt < startsAt)) endsAt = null
  const geo = ev.geo_address_info ?? null
  // An "obfuscated" address is the host hiding the venue until registration: area only.
  const hidden = geo?.mode === 'obfuscated'
  const calendarName = entry.calendar?.name?.trim()
  const hostNames = (entry.hosts ?? []).map((h) => h.name?.trim()).filter(Boolean)
  const organizer =
    nonEmpty(hostNames.join(', '), 200) ??
    (calendarName && calendarName !== 'Personal' ? nonEmpty(calendarName, 200) : null)
  const isOnline = ev.location_type === 'online'
  return {
    chain: context.chain,
    eventKey: `luma-${ev.api_id}`,
    title,
    summary: context.description,
    startsAt,
    endsAt,
    timezone: nonEmpty(ev.timezone, 64) ?? 'Asia/Seoul',
    allDay: false,
    organizer,
    venueName: hidden ? null : nonEmpty(geo?.address, 300),
    venueAddress: hidden ? null : nonEmpty(geo?.full_address, 500),
    city: nonEmpty(geo?.city ?? geo?.region, 100),
    country: isOnline ? null : countryOf(geo),
    isOnline,
    sourceUrl: safePublicUrl(`https://luma.com/${encodeURIComponent(ev.url)}`),
    registrationUrl: null,
    imageUrl: coverUrl(ev.cover_url),
    category: categoryOf(title),
    tags: cleanTags(['Luma', calendarName && calendarName !== 'Personal' ? calendarName : null]),
    statusOverride: null,
    confidence: hidden ? 0.8 : 1,
    publishedAt: null,
  }
}

// Reads Luma's public discover listing for one category around a point (crypto near Seoul) and
// keeps the events held in one country. Hosts pick the category themselves, so it is already
// limited to crypto; the country check drops the odd online or overseas event the search returns.
export class LumaDiscoverAdapter {
  constructor(
    private readonly fetchFn: FetchLike = fetch,
    private readonly apiBase = 'https://api.lu.ma'
  ) {}

  async collect(source: SourceConfig, cursor: AdapterCursor = {}): Promise<CalendarCollectionResult> {
    const place = source.lumaDiscover
    if (source.adapter !== 'LUMA_DISCOVER' || !place) {
      throw new Error('LumaDiscoverAdapter requires adapter=LUMA_DISCOVER with luma_discover config')
    }
    const entries: DiscoverEntry[] = []
    let pageCursor: string | null = null
    for (let page = 0; page < MAX_PAGES; page++) {
      const params = new URLSearchParams({
        discover_category_api_id: place.categoryId,
        latitude: String(place.latitude),
        longitude: String(place.longitude),
        pagination_limit: '50',
      })
      if (pageCursor) params.set('pagination_cursor', pageCursor)
      const body = (await this.getJson(`/discover/get-paginated-events?${params}`)) as DiscoverPage
      entries.push(...(body.entries ?? []))
      if (!body.has_more || !body.next_cursor) break
      pageCursor = body.next_cursor
    }

    const skipped: Record<string, number> = {}
    const skip = (reason: string): void => {
      skipped[reason] = (skipped[reason] ?? 0) + 1
    }
    const inCountry = entries.filter((entry) => {
      const ok = countryOf(entry.event.geo_address_info) === place.countryCode
      if (!ok) skip(`outside ${place.countryCode}`)
      return ok
    })

    // The listing changes when an event is added, moved or renamed; anything else is a re-run.
    const hash = createHash('sha256')
      .update(
        JSON.stringify(
          inCountry.map((e) => [e.event.api_id, e.event.name, e.event.start_at, e.event.end_at])
        )
      )
      .digest('hex')
    if (hash === cursor.value) return { status: 'NOT_MODIFIED', events: [], skipped, cursor }

    const events: ChainEventInput[] = []
    const queue = [...inCountry]
    const worker = async (): Promise<void> => {
      for (let entry = queue.shift(); entry; entry = queue.shift()) {
        // The description is extra: if the event page fails the event is kept without it.
        let description = ''
        try {
          const detail = (await this.getJson(
            `/event/get?event_api_id=${encodeURIComponent(entry.event.api_id)}`
          )) as { description_mirror?: ProseNode }
          description = descriptionText(detail.description_mirror, entry.event.name)
        } catch {
          skip('description unavailable')
        }
        const mapped = mapDiscoverEntry(entry, { chain: source.chain, description })
        if (mapped) events.push(mapped)
        else skip('missing id, title or start')
      }
    }
    await Promise.all([worker(), worker(), worker()])
    events.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    return { status: 'SUCCESS', events, skipped, cursor: { value: hash } }
  }

  private async getJson(path: string): Promise<unknown> {
    const response = await this.fetchFn(`${this.apiBase}${path}`, {
      headers: { 'User-Agent': 'cryptopedia-crawler', Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) {
      throw new Error(`Luma discover request failed: ${response.status} ${response.statusText}`)
    }
    return response.json()
  }
}
