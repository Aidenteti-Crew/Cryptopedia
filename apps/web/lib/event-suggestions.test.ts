import assert from 'node:assert/strict'
import test from 'node:test'

import {
  applyPrefill,
  approvalBody,
  guessChain,
  isSuggestableUrl,
  seoulIso,
  toSeoulLocal,
  type ApprovalForm,
} from './event-suggestions'

const form: ApprovalForm = {
  title: '  이더리움 서울 밋업 ',
  summary: '',
  startsLocal: '2027-01-10T19:00',
  endsLocal: '2027-01-10T21:00',
  allDay: false,
  isOnline: false,
  venueName: '역삼 공간',
  city: 'Seoul',
  country: '',
  organizer: '',
  chain: 'web3-kr',
}

test('only plain http(s) links can be suggested', () => {
  assert.equal(isSuggestableUrl('https://luma.com/abc'), true)
  assert.equal(isSuggestableUrl(' http://example.com/e '), true)
  assert.equal(isSuggestableUrl('javascript:alert(1)'), false)
  assert.equal(isSuggestableUrl('https://user:pw@example.com'), false)
  assert.equal(isSuggestableUrl('luma.com/abc'), false)
})

test('Korean local time becomes an ISO time at +09:00', () => {
  assert.equal(seoulIso('2027-01-10T19:00'), '2027-01-10T19:00:00+09:00')
  assert.equal(seoulIso('2027-01-10'), '2027-01-10T00:00:00+09:00')
  assert.equal(seoulIso(''), null)
})

test('the approval body needs a title and a start; an online event drops its place', () => {
  assert.deepEqual(approvalBody(form), {
    title: '이더리움 서울 밋업',
    summary: null,
    startsAt: '2027-01-10T19:00:00+09:00',
    endsAt: '2027-01-10T21:00:00+09:00',
    allDay: false,
    timezone: 'Asia/Seoul',
    isOnline: false,
    venueName: '역삼 공간',
    city: 'Seoul',
    country: 'KR',
    organizer: null,
    chain: 'web3-kr',
  })
  assert.equal(approvalBody({ ...form, title: ' ' }), null)
  assert.equal(approvalBody({ ...form, startsLocal: '' }), null)
  assert.deepEqual(
    { ...approvalBody({ ...form, isOnline: true }) },
    { ...approvalBody(form), isOnline: true, venueName: null, city: null, country: null }
  )
  // 종일 행사는 날짜만 본다
  assert.equal(approvalBody({ ...form, allDay: true })?.startsAt, '2027-01-10T00:00:00+09:00')
  // 불러온 나라 코드가 있으면 그것, 해외 체인 행사는 비워 둔다
  assert.equal(approvalBody({ ...form, country: 'sg', chain: 'ethereum' })?.country, 'SG')
  assert.equal(approvalBody({ ...form, chain: 'ethereum' })?.country, null)
})

test('a prefill from the link fills only empty fields, in Korean time, and guesses the chain', () => {
  const empty = { ...form, title: '', startsLocal: '', endsLocal: '', venueName: '', city: '' }
  const prefill = {
    title: 'Solana Seoul Night',
    summary: '밋업',
    startsAt: '2027-01-10T10:00:00Z',
    endsAt: null,
    isOnline: false,
    venueName: '성수',
    city: 'Seoul',
    country: 'KR',
    organizer: null,
    source: 'json-ld' as const,
  }
  const filled = applyPrefill(empty, prefill)
  assert.equal(filled.title, 'Solana Seoul Night')
  assert.equal(filled.startsLocal, '2027-01-10T19:00')
  assert.equal(filled.chain, 'solana')
  assert.equal(filled.country, 'KR')
  // 이미 입력한 칸과 체인은 그대로
  const typed = applyPrefill({ ...empty, title: '내가 쓴 제목', chain: 'avalanche' }, prefill)
  assert.equal(typed.title, '내가 쓴 제목')
  assert.equal(typed.chain, 'avalanche')
  // 날짜만 있는 행사는 종일
  assert.deepEqual(toSeoulLocal('2027-02-01'), { local: '2027-02-01', dateOnly: true })
  assert.equal(guessChain('Ethereum Korea meetup'), 'ethereum')
  assert.equal(guessChain('블록체인 밋업'), 'web3-kr')
})
