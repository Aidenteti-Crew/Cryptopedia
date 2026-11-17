import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { isListableJob, type CareerJob, type CareersData } from './careers'
import {
  emptyManualCareers,
  isPastDeadline,
  isVerifiedJob,
  jobStatus,
  manualCareersSchema,
  mergeCareers,
  newManualJobId,
  pinRank,
  removeManualJob,
  setFlag,
  toManualJob,
  upsertManualJob,
  type ManualJobInput,
} from './careers-manual'

const crawledJob = (id: string): CareerJob => ({
  id,
  title: `Job ${id}`,
  company: 'Acme',
  summary: '',
  role: 'frontend',
  seniority: 'mid',
  workMode: 'remote',
  employment: null,
  koreaEligible: 'yes',
  location: 'Remote',
  salary: null,
  skills: [],
  chains: [],
  source: 'company',
  sourceUrl: null,
  postedAt: '2026-11-01',
  closesAt: null,
  fetchedAt: '2026-11-01T00:00:00.000Z',
})

const input: ManualJobInput = {
  id: 'chainery-test',
  title: '프론트엔드 엔지니어',
  company: '체이너리 파트너',
  summaryKo: '  지갑 화면을 만들어요  ',
  role: 'frontend',
  seniority: 'mid',
  workMode: 'hybrid',
  employment: 'fulltime',
  koreaEligible: 'yes',
  location: '서울 강남구',
  salary: { min: 60_000_000, max: 80_000_000, currency: 'KRW' },
  skills: ['React', 'TypeScript'],
  sourceUrl: 'https://example.com/apply',
  postedAt: '2026-11-17',
  closesAt: null,
  detail: {
    responsibilities: ['지갑 UI 개발', '  ', '디자인 시스템 관리'],
    requirements: ['React 3년 이상'],
    preferred: [],
    conditions: ['주 2회 출근'],
  },
}

const crawled: CareersData = { sample: false, items: [crawledJob('a'), crawledJob('b')] }

test('폼 값 → 공고: chainery 출처(검증), 요약은 다듬고 빈 줄은 뺀다', () => {
  const { job, detail } = toManualJob(input, new Date('2026-11-17T09:00:00Z'))
  assert.equal(job.source, 'chainery')
  assert.equal(isVerifiedJob(job), true)
  assert.equal(job.summaryKo, '지갑 화면을 만들어요')
  assert.equal(job.fetchedAt, '2026-11-17T09:00:00.000Z')
  assert.deepEqual(detail.responsibilities, ['지갑 UI 개발', '디자인 시스템 관리'])
  assert.equal(detail.korea, 'yes')
})

test('수집 공고 + 직접 올린 공고 합치기 — 직접 올린 게 먼저, 숨긴 건 빠진다', () => {
  const { job, detail } = toManualJob(input)
  let doc = upsertManualJob(emptyManualCareers(), job, detail, true)
  doc = setFlag(doc, 'b', 'hidden', true)
  const merged = mergeCareers(crawled, doc)
  assert.deepEqual(
    merged.items.map((item) => item.id),
    ['chainery-test', 'a']
  )
  assert.equal(isVerifiedJob(crawledJob('a')), false)
})

test('새 공고를 고정해 올리면 고정 목록 맨 앞, 고치면 자리 유지', () => {
  let doc = setFlag(emptyManualCareers(), 'a', 'pinned', true)
  const { job, detail } = toManualJob(input)
  doc = upsertManualJob(doc, job, detail, true)
  assert.deepEqual(doc.pinned, ['chainery-test', 'a'])
  doc = upsertManualJob(doc, { ...job, title: '바뀐 제목' }, detail, true)
  assert.deepEqual(doc.pinned, ['chainery-test', 'a'])
  assert.equal(doc.jobs.length, 1)
  assert.equal(doc.jobs[0].title, '바뀐 제목')
  assert.equal(pinRank(doc.pinned, 'a'), 1)
  assert.equal(pinRank(doc.pinned, 'b'), Infinity)
})

test('숨기면 고정이 풀리고, 지우면 상세 · 고정 · 숨김에서도 빠진다', () => {
  const { job, detail } = toManualJob(input)
  let doc = upsertManualJob(emptyManualCareers(), job, detail, true)
  doc = setFlag(doc, job.id, 'hidden', true)
  assert.deepEqual(doc.pinned, [])
  doc = removeManualJob(doc, job.id)
  assert.deepEqual(doc, emptyManualCareers())
})

test('새 공고 id 는 chainery- 로 시작한다', () => {
  assert.match(newManualJobId(new Date('2026-11-17T00:00:00Z')), /^chainery-[0-9a-z]+$/)
})

test('저장된 어드민 파일이 형식에 맞다', () => {
  const text = readFileSync(
    new URL('../public/cryptopedia/careers-manual.json', import.meta.url),
    'utf8'
  )
  assert.equal(manualCareersSchema.safeParse(JSON.parse(text)).success, true)
})

test('마감 처리 — 고정이 풀리고, 목록에서는 빠지지만 공고는 남는다 (상세는 마감으로)', () => {
  let doc = setFlag(emptyManualCareers(), 'a', 'pinned', true)
  doc = setFlag(doc, 'a', 'closed', true)
  assert.deepEqual(doc.pinned, [])
  assert.deepEqual(doc.closed, ['a'])
  const merged = mergeCareers(crawled, doc)
  const a = merged.items.find((job) => job.id === 'a')
  assert.equal(a?.closedEarly, true)
  assert.equal(isListableJob(a!), false)
  assert.equal(jobStatus(doc, crawledJob('a')), 'closed')
  assert.equal(jobStatus(doc, crawledJob('b')), 'open')
  doc = setFlag(doc, 'a', 'closed', false)
  assert.equal(jobStatus(doc, crawledJob('a')), 'open')
})

test('마감일이 지난 공고는 마감 처리 없이도 마감 · 다시 열려면 마감일을 고쳐야 한다', () => {
  const today = new Date('2026-11-17T12:00:00Z')
  const past = { ...crawledJob('c'), closesAt: '2026-11-10' }
  assert.equal(jobStatus(emptyManualCareers(), past, today), 'closed')
  assert.equal(isPastDeadline(past, today), true)
  assert.equal(isPastDeadline({ ...past, closesAt: '2026-12-01' }, today), false)
})

test('예전 어드민 파일(closed 없음)도 읽힌다', () => {
  const { closed: _closed, ...old } = emptyManualCareers()
  assert.deepEqual(manualCareersSchema.parse(old).closed, [])
})
