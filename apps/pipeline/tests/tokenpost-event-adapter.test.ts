import { describe, expect, it } from 'vitest'

import {
  dropRepeatedListings,
  parseEventPage,
  parseList,
  parseWhen,
  TokenPostEventAdapter,
} from '../src/adapters/tokenpost-event-adapter.js'
import type { SourceConfig } from '../src/config/source-config.js'

const source: SourceConfig = {
  url: 'https://www.tokenpost.kr/event',
  chain: 'web3-kr',
  sourceName: '토큰포스트 이벤트',
  sourceType: 'WEBSITE',
  adapter: 'TOKENPOST_EVENTS',
  contentKind: 'EVENT',
  authority: 'THIRD_PARTY',
  enabled: true,
  consecutiveFailuresThreshold: 3,
}

const listPage = (items: [string, string][]): string => `
<div class="_eventList">${items
  .map(
    ([id, when]) => `
  <div class="_img"><a href="/event/${id}"><img src="x.png"></a></div>
  <div class="_content">
    <div class="_title marginB15"><a href="/event/${id}"><span>Event ${id}</span></a></div>
    <dl><dt>행사일시</dt><dd> ${when} </dd><dt>신청기간</dt><dd> - </dd></dl>
  </div>`
  )
  .join('')}</div>`

function eventPage(o: {
  title: string
  when: string
  status?: string
  kind?: string
  place?: string
  address?: string
  host?: string
  intro?: string
  button?: string
  cover?: string
}): string {
  return `
<div class="_infoLeft">
  <div class="_imgBox"><div class="_img"><img src = "${o.cover ?? 'https://f1.tokenpost.kr/2026/12/cover.png'}"></div></div>
  <div class="_cetegory"><ul>
    <li><span class="tagRound1">${o.status ?? '신청중'}</span></li>
    <li><span class="tagRound3">${o.kind ?? '소모임/친목행사'}</span></li>
    <li><span class="tagEventPayFree">무료</span></li>
  </ul></div>
  <div class="_info"><div class="_title">문의</div>
    <dl><dt><img src="i.png"></dt><dd><span>${o.host ?? 'Tria Club Korea'}</span></dd>
        <dt><img src="i2.png"></dt><dd><span>[email&#160;protected]</span></dd></dl>
  </div>
</div>
<div class="_infoRight">
  <div class="_title"> ${o.title} </div>
  <dl>
    <dt>행사일시</dt><dd> ${o.when} </dd>
    <dt>신청기간</dt><dd> 26.12.01(화) 09:00 ~ 26.12.16(수) 21:00 </dd>
    <dt><div> 장 소 <span></span></div></dt><dd> ${o.place ?? '-'} </dd>
    <dt><div> 주 소 <span></span></div></dt><dd> ${o.address ?? '등록시 장소 공유 &nbsp; -'} </dd>
    <dt>모집인원</dt><dd> 무제한 </dd>
  </dl>
  <div class="_intro1 marginT15"> ${o.intro ?? '설명이에요.'} </div>
</div>
<div class="_bottom"><div class="_button">${o.button ? `<a class="" href="${o.button}" target="_blank">신청하기</a>` : ''}</div></div>`
}

describe('parseWhen', () => {
  it('reads a same-day range, a range over days and a bare date in Korean time', () => {
    expect(parseWhen('26.12.17(목) 19:00 ~ 20:00')).toEqual({
      startsAt: new Date('2026-12-17T10:00:00Z'),
      endsAt: new Date('2026-12-17T11:00:00Z'),
      allDay: false,
    })
    expect(parseWhen('26.11.29(일) 15:00 ~ 26.12.06(일) 19:00')).toEqual({
      startsAt: new Date('2026-11-29T06:00:00Z'),
      endsAt: new Date('2026-12-06T10:00:00Z'),
      allDay: false,
    })
    expect(parseWhen('26.12.20(일)')).toEqual({
      startsAt: new Date('2026-12-19T15:00:00Z'),
      endsAt: null,
      allDay: true,
    })
    expect(parseWhen('미정')).toBeNull()
  })
})

describe('parseList', () => {
  it('reads each listing id and date', () => {
    expect(parseList(listPage([['1514', '26.12.05(토) 13:00 ~ 15:00'], ['1513', '26.12.17(목) 19:00 ~ 20:00']]))).toEqual([
      { id: '1514', when: '26.12.05(토) 13:00 ~ 15:00' },
      { id: '1513', when: '26.12.17(목) 19:00 ~ 20:00' },
    ])
  })
})

describe('parseEventPage', () => {
  it('maps an open listing with a hidden venue and a Luma sign-up link', () => {
    const event = parseEventPage(
      eventPage({ title: 'XRP Money App Night', when: '26.12.17(목) 19:00 ~ 20:00', button: 'https://luma.com/dpnmhws1' }),
      '1513',
      'web3-kr'
    )
    expect(event).toEqual({
      chain: 'web3-kr',
      eventKey: 'tokenpost-1513',
      title: 'XRP Money App Night',
      summary: '설명이에요.',
      startsAt: new Date('2026-12-17T10:00:00Z'),
      endsAt: new Date('2026-12-17T11:00:00Z'),
      timezone: 'Asia/Seoul',
      allDay: false,
      organizer: 'Tria Club Korea',
      venueName: null,
      venueAddress: null,
      city: null,
      country: 'KR',
      isOnline: false,
      sourceUrl: 'https://www.tokenpost.kr/event/1513',
      registrationUrl: 'https://luma.com/dpnmhws1',
      imageUrl: 'https://f1.tokenpost.kr/2026/12/cover.png',
      category: 'COMMUNITY',
      tags: ['TokenPost', '소모임/친목행사'],
      statusOverride: null,
      confidence: 1,
      publishedAt: null,
    })
  })

  it('keeps a shown venue, finds the city and marks a hackathon', () => {
    const event = parseEventPage(
      eventPage({
        title: 'HSK Chain Horizon Hackathon · Busan',
        when: '26.12.05(토) 09:00 ~ 19:00',
        status: '신청종료',
        kind: '공모전',
        place: '부산 국제금융센터',
        address: '부산 남구 문현금융로 40',
        cover: 'https://s1.tokenpost.kr/assets/images/tokenpost/events5/defaultImage.png',
      }),
      '1509',
      'web3-kr'
    )!
    expect(event.venueName).toBe('부산 국제금융센터')
    expect(event.venueAddress).toBe('부산 남구 문현금융로 40')
    expect(event.city).toBe('Busan')
    expect(event.category).toBe('HACKATHON')
    expect(event.registrationUrl).toBeNull()
    expect(event.imageUrl).toBeNull()
  })

  it('marks online, cancelled and conference listings', () => {
    const event = parseEventPage(
      eventPage({ title: 'Web3 포럼', when: '26.12.20(일) 14:00 ~ 17:00', status: '행사취소', kind: '세미나/컨퍼런스', place: '온라인', address: '서울 강남구 가로수길 5' }),
      '1600',
      'web3-kr'
    )!
    expect(event.isOnline).toBe(true)
    expect(event.country).toBeNull()
    expect(event.venueAddress).toBeNull()
    expect(event.statusOverride).toBe('CANCELLED')
    expect(event.category).toBe('CONFERENCE')
  })

  it('refuses a page without a title or a date', () => {
    expect(parseEventPage('<div class="_infoRight"></div>', '1', 'web3-kr')).toBeNull()
    expect(parseEventPage(eventPage({ title: 'x', when: '미정' }), '1', 'web3-kr')).toBeNull()
  })
})

describe('dropRepeatedListings', () => {
  it('keeps the newer of a Korean and an English listing of one event', () => {
    const ko = parseEventPage(eventPage({ title: 'Yellow Korea Meetup #4 — AI 에이전트 커피챗', when: '26.12.05(토) 13:00 ~ 15:00' }), '1514', 'web3-kr')!
    const en = parseEventPage(eventPage({ title: 'Yellow Korea Meetup #4 — AI Agents Coffee', when: '26.12.05(토) 13:00 ~ 15:00' }), '1512', 'web3-kr')!
    const other = parseEventPage(eventPage({ title: 'Yellow Korea Meetup #5', when: '26.12.12(토) 13:00 ~ 15:00' }), '1520', 'web3-kr')!
    const events = [ko, en, other]
    expect(dropRepeatedListings(events)).toBe(1)
    expect(events.map((e) => e.eventKey)).toEqual(['tokenpost-1514', 'tokenpost-1520'])
  })
})

describe('TokenPostEventAdapter', () => {
  function fakeSite(pages: Record<string, string>) {
    const calls: string[] = []
    const fetchFn = async (url: string): Promise<Response> => {
      calls.push(url)
      const path = url.replace('https://www.tokenpost.kr', '')
      return pages[path] !== undefined ? new Response(pages[path]) : new Response('missing', { status: 404 })
    }
    return { calls, adapter: new TokenPostEventAdapter(fetchFn as typeof fetch, 0) }
  }

  it('reads three list pages, then each event page once, and reports NOT_MODIFIED for the same list', async () => {
    const { calls, adapter } = fakeSite({
      '/event': listPage([['1513', '26.12.17(목) 19:00 ~ 20:00']]),
      '/event?page=2': listPage([['1500', '26.11.07(토) 19:00 ~ 22:00']]),
      '/event?page=3': listPage([['1513', '26.12.17(목) 19:00 ~ 20:00']]),
      '/event/1513': eventPage({ title: 'XRP Money App Night', when: '26.12.17(목) 19:00 ~ 20:00' }),
    })
    const first = await adapter.collect(source)
    expect(calls.slice(0, 3)).toEqual([
      'https://www.tokenpost.kr/event',
      'https://www.tokenpost.kr/event?page=2',
      'https://www.tokenpost.kr/event?page=3',
    ])
    expect(first.events.map((e) => e.eventKey)).toEqual(['tokenpost-1513'])
    expect(first.skipped).toEqual({ 'page failed': 1 })
    const again = await adapter.collect(source, first.cursor)
    expect(again.status).toBe('NOT_MODIFIED')
  })

  it('fails loudly when the list has no events (layout changed)', async () => {
    const { adapter } = fakeSite({ '/event': '<html></html>', '/event?page=2': '', '/event?page=3': '' })
    await expect(adapter.collect(source)).rejects.toThrow(/layout/)
  })
})
