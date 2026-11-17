import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  CAREER_SKILLS,
  careersSchema,
  computeFit,
  countCheckedConditions,
  experienceShare,
  loadStarred,
  saveStarred,
  skillShare,
  sourceName,
  emptyCareerProfile,
  formatMoney,
  formatLocation,
  formatPeriod,
  isClosed,
  formatSalary,
  isListableJob,
  loadCurrency,
  saveCurrency,
  isProfileReady,
  loadCareerProfile,
  nearestSalaryStep,
  saveCareerProfile,
  searchJobs,
  type CareerJob,
  type CareerProfile,
  loadMyCareerProfile,
  saveMyCareerProfile,
} from './careers'

const read = (path: string) =>
  careersSchema.parse(JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')))

/* 화면이 읽는 실제 수집본 — 계약에 맞는지만 본다 (내용은 수집할 때마다 바뀐다) */
const data = read('../public/cryptopedia/careers.json')
/* 계산 규칙 테스트는 내용이 고정된 샘플 공고로 */
const fixture = read('./careers.fixture.json')
const byId = (id: string) => fixture.items.find((job) => job.id === id) as CareerJob

test('careers.json 은 계약에 맞고 id 가 겹치지 않는다', () => {
  assert.ok(data.items.length > 0)
  assert.equal(new Set(data.items.map((job) => job.id)).size, data.items.length)
})

test('공고 스킬은 체크할 수 있는 스킬 목록 안에 있다', () => {
  const known = new Set<string>(CAREER_SKILLS)
  for (const job of data.items)
    for (const skill of job.skills) assert.ok(known.has(skill), `${job.id}: ${skill}`)
})

test('연봉은 min ≤ max', () => {
  for (const job of data.items) if (job.salary) assert.ok(job.salary.min <= job.salary.max, job.id)
})

test('수집 기준 — 한국 지원 불가 공고는 화면에 올리지 않고, 확인 필요는 올린다', () => {
  assert.equal(isListableJob(byId('sample-protocol-rust')), false) // koreaEligible: no
  assert.equal(isListableJob(byId('sample-smart-contract')), true) // unclear
  assert.equal(isListableJob(byId('sample-frontend-dapp')), true) // yes
})

test('모든 조건이 맞으면 100점, 조건별 결과가 모두 맞음', () => {
  const job = byId('sample-frontend-dapp')
  const profile: CareerProfile = {
    roles: ['frontend'],
    skills: [...job.skills],
    workModes: ['remote'],
    minSalary: { amount: 60_000, currency: 'USD' },
    experience: '1-3', // 공고는 mid
  }
  const fit = computeFit(job, profile)
  assert.equal(fit.score, 100)
  assert.deepEqual(fit.missingSkills, [])
  assert.deepEqual(
    fit.checks.map((check) => [check.key, check.state]),
    [
      ['role', 'match'],
      ['workMode', 'match'],
      ['experience', 'match'],
      ['salary', 'match'],
    ]
  )
})

test('체크하지 않은 항목은 점수에서 빠진다 — 스킬만 체크하면 스킬 비율이 곧 점수', () => {
  const job = byId('sample-smart-contract') // Solidity, EVM, Foundry, DeFi
  const fit = computeFit(job, { ...emptyCareerProfile(), skills: ['Solidity', 'EVM'] })
  assert.equal(fit.score, 50)
  assert.deepEqual(fit.matchedSkills, ['Solidity', 'EVM'])
  assert.deepEqual(fit.missingSkills, ['Foundry', 'DeFi'])
  assert.deepEqual(fit.checks, [])
})

test('직무가 다르면 그 몫만큼 깎이고 안 맞음으로 표시', () => {
  const job = byId('sample-backend-indexer')
  const fit = computeFit(job, { ...emptyCareerProfile(), roles: ['frontend'] })
  assert.equal(fit.score, 0)
  assert.equal(fit.checks[0].state, 'gap')
})

test('연봉 비공개는 절반 점수와 확인 필요', () => {
  const job = byId('sample-backend-indexer')
  const fit = computeFit(job, {
    ...emptyCareerProfile(),
    roles: ['backend'],
    minSalary: { amount: 80_000, currency: 'USD' },
  })
  // 직무 25 + 연봉 5(비공개라 절반) → 30/35
  assert.equal(fit.score, Math.round((30 / 35) * 100))
  assert.equal(fit.checks.find((check) => check.key === 'salary')?.state, 'info')
})

test('직무나 스킬을 하나도 체크하지 않으면 적합도를 계산하지 않는다', () => {
  assert.equal(isProfileReady(null), false)
  assert.equal(isProfileReady(emptyCareerProfile()), false)
  assert.equal(isProfileReady({ ...emptyCareerProfile(), workModes: ['remote'] }), false)
  assert.equal(isProfileReady({ ...emptyCareerProfile(), skills: ['Rust'] }), true)
})

test('연봉 표시 — 원래 통화는 그대로, 다른 통화로 볼 때만 환산', () => {
  assert.equal(formatMoney(70_000, 'USD'), '$70k')
  assert.equal(formatMoney(55_000_000, 'KRW'), '5,500만')
  assert.equal(formatMoney(150_000_000, 'KRW'), '1.5억')
  assert.equal(formatMoney(70_000, 'USD', 'KRW'), '9,800만')
  const usd = { min: 70_000, max: 110_000, currency: 'USD' } as const
  assert.equal(formatSalary(usd, 'KRW'), '9,800만 – 1.5억원')
  assert.equal(formatSalary(usd, 'USD'), '$70k – $110k')
  // 한국 공고는 원화 그대로 보인다
  assert.equal(formatSalary(byId('sample-product-manager').salary, 'KRW'), '6,000만 – 9,000만원')
  assert.equal(formatSalary(null, 'KRW'), '연봉 비공개')
})

test('원화 공고도 달러 희망 연봉과 비교된다', () => {
  const job = byId('sample-product-manager') // 6,000만 – 9,000만원
  const ok = computeFit(job, {
    ...emptyCareerProfile(),
    roles: ['product'],
    minSalary: { amount: 60_000, currency: 'USD' },
  })
  assert.equal(ok.checks.find((check) => check.key === 'salary')?.state, 'match')
  const gap = computeFit(job, {
    ...emptyCareerProfile(),
    roles: ['product'],
    minSalary: { amount: 100_000_000, currency: 'KRW' },
  })
  assert.equal(gap.checks.find((check) => check.key === 'salary')?.state, 'gap')
})

test('통화를 바꾸면 희망 연봉은 가장 가까운 단계로 옮겨진다', () => {
  assert.equal(nearestSalaryStep(null, 'KRW'), null)
  assert.deepEqual(nearestSalaryStep({ amount: 60_000, currency: 'USD' }, 'KRW'), {
    amount: 80_000_000,
    currency: 'KRW',
  })
  assert.deepEqual(nearestSalaryStep({ amount: 60_000_000, currency: 'KRW' }, 'USD'), {
    amount: 40_000,
    currency: 'USD',
  })
  assert.deepEqual(nearestSalaryStep({ amount: 40_000, currency: 'USD' }, 'USD'), {
    amount: 40_000,
    currency: 'USD',
  })
})

test('통화 선택 — 처음에는 원화, 저장한 값은 다시 읽힌다', () => {
  const memory = new Map<string, string>()
  const storage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, value),
    removeItem: (key: string) => void memory.delete(key),
  }
  assert.equal(loadCurrency(storage), 'KRW')
  saveCurrency('USD', storage)
  assert.equal(loadCurrency(storage), 'USD')
})

test('검색 — 제목 · 회사 · 스킬', () => {
  assert.equal(searchJobs(fixture.items, '  ').length, fixture.items.length)
  const solidity = searchJobs(fixture.items, 'solidity')
  assert.ok(solidity.length > 0 && solidity.every((job) => job.skills.includes('Solidity')))
})

test('내 조건 저장 · 읽기 · 깨진 기록은 무시 · 예전 필드는 버린다', () => {
  const memory = new Map<string, string>()
  const storage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, value),
    removeItem: (key: string) => void memory.delete(key),
  }
  const profile = { ...emptyCareerProfile(), skills: ['Rust'] }
  assert.equal(saveCareerProfile(profile, storage), true)
  assert.deepEqual(loadCareerProfile(storage), profile)

  // 지난 버전에 있던 needKorea 는 읽을 때 사라진다
  memory.set('chainery-career-profile', JSON.stringify({ ...profile, needKorea: true }))
  assert.deepEqual(loadCareerProfile(storage), profile)

  memory.set('chainery-career-profile', '{"roles":["nope"]}')
  assert.equal(loadCareerProfile(storage), null)

  saveCareerProfile(null, storage)
  assert.equal(loadCareerProfile(storage), null)
})

test('공고 기간 — 연도까지 같은 형식, 마감일이 없으면 채용 시 마감, 지난 공고는 목록에서 뺀다', () => {
  assert.equal(
    formatPeriod({ postedAt: '2026-11-06', closesAt: null }),
    '2026.11.06 ~ 채용 시 마감'
  )
  assert.equal(
    formatPeriod({ postedAt: '2026-11-06', closesAt: '2026-12-31' }),
    '2026.11.06 ~ 2026.12.31'
  )
  assert.equal(formatPeriod({ postedAt: '2025-12-01' }), '2025.12.01 ~ 채용 시 마감')
  const today = new Date('2026-11-11T09:00:00Z')
  assert.equal(isClosed({ closesAt: '2026-11-10' }, today), true)
  assert.equal(isClosed({ closesAt: '2026-11-11' }, today), false)
  assert.equal(isClosed({ closesAt: null }, today), false)
})

test('위치는 장소만 — 원격인데 장소가 없으면 원격', () => {
  assert.equal(formatLocation({ workMode: 'remote', location: '' }), '원격')
  assert.equal(formatLocation({ workMode: 'remote', location: '아시아' }), '원격 · 아시아')
  assert.equal(formatLocation({ workMode: 'hybrid', location: '서울' }), '서울 · 하이브리드')
  assert.equal(formatLocation({ workMode: 'onsite', location: '' }), '지역 미기재')
})

test('스킬 몫 — 찾은 스킬이 적으면 절반 쪽으로 당겨져 1개만 맞아도 100%가 되지 않는다', () => {
  assert.equal(skillShare(4, 4), 1)
  assert.equal(skillShare(2, 4), 0.5)
  assert.equal(skillShare(1, 1), 0.625)
  assert.equal(skillShare(0, 0), 0.5) // 스킬을 못 찾은 공고는 모름(절반)
  assert.ok(skillShare(1, 1) < skillShare(3, 3) && skillShare(3, 3) < skillShare(5, 5))
})

test('스킬을 못 찾은 공고는 직무·근무가 맞아도 100%가 아니다', () => {
  const job = { ...byId('sample-frontend-dapp'), skills: [] }
  const fit = computeFit(job, {
    ...emptyCareerProfile(),
    roles: ['frontend'],
    skills: ['React'],
    workModes: ['remote'],
  })
  assert.equal(fit.score, Math.round(((20 + 25 + 15) / 80) * 100))
})

test('경력 — 잘 맞는 단계는 전부, 한 단계 차이는 절반, 그 이상은 0', () => {
  assert.equal(experienceShare('0-1', 'junior'), 1)
  assert.equal(experienceShare('0-1', 'mid'), 0.5)
  assert.equal(experienceShare('0-1', 'senior'), 0)
  assert.equal(experienceShare('1-3', 'mid'), 1)
  assert.equal(experienceShare('3-5', 'lead'), 0.5)
  assert.equal(experienceShare('5+', 'junior'), 0)

  const fit = computeFit(byId('sample-smart-contract'), {
    ...emptyCareerProfile(),
    roles: ['smart-contract'],
    experience: '0-1', // 공고는 senior
  })
  assert.equal(fit.score, Math.round((25 / 35) * 100))
  assert.deepEqual(fit.checks.at(-1), { key: 'experience', state: 'gap', label: '시니어' })
})

test('경력만 고른 조건도 저장할 만한 조건으로 센다', () => {
  assert.equal(countCheckedConditions(emptyCareerProfile()), 0)
  assert.equal(countCheckedConditions({ ...emptyCareerProfile(), experience: '3-5' }), 1)
})

test('실제 수집본의 적합도가 한두 값에 몰리지 않는다', () => {
  const profile: CareerProfile = {
    ...emptyCareerProfile(),
    roles: ['frontend'],
    skills: ['TypeScript', 'React', 'Next.js'],
    workModes: ['remote'],
  }
  const scores = data.items.filter(isListableJob).map((job) => computeFit(job, profile).score)
  const top = Math.max(...scores)
  const atTop = scores.filter((score) => score === top).length
  assert.ok(new Set(scores).size >= 10, `서로 다른 점수 ${new Set(scores).size}개`)
  assert.ok(atTop <= scores.length * 0.05, `최고점 ${top} 에 ${atTop}개`)
})

test('출처 이름 — 잡보드는 플랫폼 이름, 회사 채용 시스템은 회사 채용 페이지', () => {
  const base = byId('sample-frontend-dapp')
  assert.equal(sourceName({ ...base, id: 'jobstash-x-1' }), 'JobStash')
  assert.equal(sourceName({ ...base, id: 'cryptojobslist-x-1' }), 'CryptoJobsList')
  assert.equal(
    sourceName({ ...base, id: 'ashby-ava-labs-1', company: 'Ava Labs' }),
    'Ava Labs 채용 페이지'
  )
  // 실제 수집본은 모두 알려진 수집처에서 왔다
  for (const job of data.items)
    assert.ok(
      /^(greenhouse|lever|ashby|ninehire|jobstash|cryptojobslist|cryptocurrencyjobs)-/.test(job.id),
      job.id
    )
})

test('별표 — 저장 · 읽기 · 중복 제거 · 깨진 기록은 빈 목록', () => {
  const memory = new Map<string, string>()
  const storage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, value),
    removeItem: (key: string) => void memory.delete(key),
  }
  assert.deepEqual(loadStarred(storage), [])
  saveStarred(['a', 'b', 'a'], storage)
  assert.deepEqual(loadStarred(storage), ['a', 'b'])
  memory.set('chainery-career-starred', '{"nope":1}')
  assert.deepEqual(loadStarred(storage), [])
  saveStarred([], storage)
  assert.equal(memory.has('chainery-career-starred'), false)
})

test('마이 페이지 기본 조건 — 고른 게 있으면 저장 · 읽기, 하나도 없으면 지운다', () => {
  const store = new Map<string, string>()
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  }
  assert.equal(loadMyCareerProfile(storage), null)
  const mine = { ...emptyCareerProfile(), roles: ['frontend' as const], experience: '1-3' as const }
  assert.equal(saveMyCareerProfile(mine, storage), true)
  assert.deepEqual(loadMyCareerProfile(storage), mine)
  // 채용 목록 왼쪽 조건과 다른 키에 저장된다
  assert.equal(loadCareerProfile(storage), null)
  saveMyCareerProfile(emptyCareerProfile(), storage)
  assert.equal(loadMyCareerProfile(storage), null)
})
