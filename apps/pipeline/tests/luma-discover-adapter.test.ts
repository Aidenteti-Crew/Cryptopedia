import { describe, expect, it } from 'vitest'

import {
  descriptionText,
  LumaDiscoverAdapter,
  mapDiscoverEntry,
  type DiscoverEntry,
} from '../src/adapters/luma-discover-adapter.js'
import type { SourceConfig } from '../src/config/source-config.js'

const source: SourceConfig = {
  url: 'https://luma.com/crypto',
  chain: 'web3-kr',
  sourceName: 'Luma: 국내 크립토 행사',
  sourceType: 'WEBSITE',
  adapter: 'LUMA_DISCOVER',
  contentKind: 'EVENT',
  authority: 'THIRD_PARTY',
  enabled: true,
  consecutiveFailuresThreshold: 3,
  lumaDiscover: { categoryId: 'cat-crypto', latitude: 37.5665, longitude: 126.978, countryCode: 'KR' },
}

const SEOUL_NIGHT: DiscoverEntry = {
  event: {
    api_id: 'evt-EgXrxe9iaW1IJIA',
    name: 'XRP Money App Night',
    start_at: '2026-12-17T10:00:00.000Z',
    end_at: '2026-12-17T13:00:00.000Z',
    timezone: 'Asia/Seoul',
    url: 'dpnmhws1',
    cover_url: 'https://images.lumacdn.com/event-covers/ab/cover.png',
    location_type: 'offline',
    geo_address_info: {
      mode: 'obfuscated',
      city: null,
      region: 'Seoul',
      country: 'South Korea',
      country_code: 'KR',
    },
  },
  calendar: { name: 'Tria Club Korea' },
  hosts: [{ name: 'Tria Club Korea' }],
}

const VENUE_SHOWN: DiscoverEntry = {
  event: {
    api_id: 'evt-DiOjmrxairetBDm',
    name: 'NEXT WALLET : 웹3 대중화의 관문',
    start_at: '2026-12-12T05:00:00.000Z',
    timezone: 'Asia/Seoul',
    url: 'ierz8cmr',
    location_type: 'offline',
    geo_address_info: {
      address: '서울용산시제품제작소',
      full_address: '서울특별시 용산구 청파로 109',
      region: 'Seoul',
      country: 'South Korea',
    },
  },
  calendar: { name: 'Personal' },
  hosts: [{ name: 'AidentetiCrew' }, { name: 'Avron' }],
}

const TOKYO: DiscoverEntry = {
  event: {
    api_id: 'evt-Tokyo123',
    name: 'Tokyo Crypto Night',
    start_at: '2026-12-18T10:00:00.000Z',
    timezone: 'Asia/Tokyo',
    url: 'tokyo1',
    location_type: 'offline',
    geo_address_info: { country: 'Japan', country_code: 'JP' },
  },
}

describe('descriptionText', () => {
  it('flattens the document and drops the repeated title and the host line', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', content: [{ type: 'text', text: 'XRP Money App Night' }] },
        { type: 'heading', content: [{ type: 'text', text: 'Hosted by Tria Club Korea' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'XRP 생태계와 ' }, { type: 'text', text: '페이먼츠를 이야기해요.' }] },
        { type: 'bullet_list', content: [{ type: 'list_item', content: [{ type: 'paragraph', content: [{ type: 'text', text: '세션 1' }] }] }] },
      ],
    }
    expect(descriptionText(doc, 'XRP Money App Night')).toBe('XRP 생태계와 페이먼츠를 이야기해요. 세션 1')
    expect(descriptionText(undefined, 'x')).toBe('')
  })
})

describe('mapDiscoverEntry', () => {
  it('keeps a hidden venue as area only and links back to the Luma page', () => {
    expect(mapDiscoverEntry(SEOUL_NIGHT, { chain: 'web3-kr', description: '설명' })).toEqual({
      chain: 'web3-kr',
      eventKey: 'luma-evt-EgXrxe9iaW1IJIA',
      title: 'XRP Money App Night',
      summary: '설명',
      startsAt: new Date('2026-12-17T10:00:00.000Z'),
      endsAt: new Date('2026-12-17T13:00:00.000Z'),
      timezone: 'Asia/Seoul',
      allDay: false,
      organizer: 'Tria Club Korea',
      venueName: null,
      venueAddress: null,
      city: 'Seoul',
      country: 'KR',
      isOnline: false,
      sourceUrl: 'https://luma.com/dpnmhws1',
      registrationUrl: null,
      imageUrl:
        'https://images.lumacdn.com/cdn-cgi/image/format=auto,fit=cover,width=480,height=480/event-covers/ab/cover.png',
      category: 'COMMUNITY',
      tags: ['Luma', 'Tria Club Korea'],
      statusOverride: null,
      confidence: 0.8,
      publishedAt: null,
    })
  })

  it('uses a shown venue, joins the hosts and leaves a personal calendar out', () => {
    const event = mapDiscoverEntry(VENUE_SHOWN, { chain: 'web3-kr', description: '' })!
    expect(event.venueName).toBe('서울용산시제품제작소')
    expect(event.venueAddress).toBe('서울특별시 용산구 청파로 109')
    expect(event.country).toBe('KR')
    expect(event.organizer).toBe('AidentetiCrew, Avron')
    expect(event.tags).toEqual(['Luma'])
    expect(event.endsAt).toBeNull()
    expect(event.confidence).toBe(1)
  })

  it('refuses an entry without a usable id or start', () => {
    const bad = { ...SEOUL_NIGHT, event: { ...SEOUL_NIGHT.event, start_at: 'soon' } }
    expect(mapDiscoverEntry(bad, { chain: 'web3-kr', description: '' })).toBeNull()
    const noId = { ...SEOUL_NIGHT, event: { ...SEOUL_NIGHT.event, api_id: '../x' } }
    expect(mapDiscoverEntry(noId, { chain: 'web3-kr', description: '' })).toBeNull()
  })
})

describe('LumaDiscoverAdapter', () => {
  function fakeLuma(entries: DiscoverEntry[], failDetail = false) {
    const calls: string[] = []
    const fetchFn = async (url: string): Promise<Response> => {
      calls.push(url)
      if (url.includes('/discover/get-paginated-events')) {
        return Response.json({ entries, has_more: false, next_cursor: null })
      }
      if (failDetail) return new Response('nope', { status: 500 })
      return Response.json({
        description_mirror: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'desc' }] }] },
      })
    }
    return { calls, adapter: new LumaDiscoverAdapter(fetchFn as typeof fetch, 'https://api.example') }
  }

  it('asks for the category around the point and keeps only events in the country', async () => {
    const { calls, adapter } = fakeLuma([TOKYO, SEOUL_NIGHT, VENUE_SHOWN])
    const result = await adapter.collect(source)
    expect(calls[0]).toBe(
      'https://api.example/discover/get-paginated-events?discover_category_api_id=cat-crypto&latitude=37.5665&longitude=126.978&pagination_limit=50'
    )
    expect(result.status).toBe('SUCCESS')
    expect(result.events.map((e) => e.eventKey)).toEqual(['luma-evt-DiOjmrxairetBDm', 'luma-evt-EgXrxe9iaW1IJIA'])
    expect(result.events.every((e) => e.summary === 'desc')).toBe(true)
    expect(result.skipped).toEqual({ 'outside KR': 1 })
  })

  it('keeps an event whose description fails, and reports NOT_MODIFIED for the same listing', async () => {
    const { adapter } = fakeLuma([SEOUL_NIGHT], true)
    const first = await adapter.collect(source)
    expect(first.events).toHaveLength(1)
    expect(first.events[0]!.summary).toBe('')
    expect(first.skipped).toEqual({ 'description unavailable': 1 })
    const again = await adapter.collect(source, first.cursor)
    expect(again.status).toBe('NOT_MODIFIED')
  })

  it('refuses a source without the discover config', async () => {
    const { adapter } = fakeLuma([])
    await expect(adapter.collect({ ...source, lumaDiscover: undefined })).rejects.toThrow(/LUMA_DISCOVER/)
  })
})
