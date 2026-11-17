import { z } from 'zod'

/* 채용 (/careers) — 공고 데이터 계약 · 수집 기준 · 적합도 계산 · 내 조건 저장.
   공고는 크롤링(LinkedIn · Web3 잡보드 · 텔레그램 등)으로 모으고, 지금은 public/cryptopedia/careers.json 샘플로 화면을 그린다.
   이력서는 받지 않는다 — 사용자가 직무·스킬·근무 형태·연봉만 직접 체크하고, 그 값으로 적합도와 근거를 보여 준다.
   지원은 원문 공고에서 한다 (우리는 연결만). */

export const CAREER_ROLES = [
  { id: 'frontend', label: '프론트엔드' },
  { id: 'backend', label: '백엔드' },
  { id: 'smart-contract', label: '스마트 컨트랙트' },
  { id: 'protocol', label: '프로토콜·인프라' },
  { id: 'product', label: '프로덕트' },
  { id: 'design', label: '디자인' },
  { id: 'devrel', label: 'DevRel' },
  { id: 'community', label: '커뮤니티·마케팅' },
  { id: 'research', label: '리서치' },
] as const

export const WORK_MODES = [
  { id: 'remote', label: '원격' },
  { id: 'hybrid', label: '하이브리드' },
  { id: 'onsite', label: '출근' },
] as const

/* 한국에서 지원할 수 있는지 — 원격이어도 거주 국가를 제한하는 공고가 많아 수집할 때 적는다 (isListableJob) */
export const KOREA_ELIGIBILITY = [
  { id: 'yes', label: '한국에서 지원 가능' },
  { id: 'unclear', label: '확인 필요' },
  { id: 'no', label: '한국 지원 불가' },
] as const

/* 고용 형태 — 채용 페이지가 주거나 제목에 적힌 것만 (모르면 비워 둔다) */
export const EMPLOYMENT_TYPES = [
  { id: 'fulltime', label: '정규직' },
  { id: 'contract', label: '계약직' },
  { id: 'parttime', label: '파트타임' },
  { id: 'intern', label: '인턴' },
] as const

/* 내 경력 — 연차 구간. 마이 페이지(로그인 후)에서도 같은 칸을 쓴다.
   공고의 seniority 와 비교한다: 구간마다 잘 맞는 단계를 정해 두고, 한 단계 차이는 절반 점수 */
export const EXPERIENCE_LEVELS = [
  { id: '0-1', label: '1년 미만' },
  { id: '1-3', label: '1~3년' },
  { id: '3-5', label: '3~5년' },
  { id: '5+', label: '5년 이상' },
] as const

export const SENIORITY_LABELS = {
  junior: '주니어',
  mid: '미드',
  senior: '시니어',
  lead: '리드',
} as const

export const JOB_SOURCES = [
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'web3-board', label: 'Web3 잡보드' },
  { id: 'telegram', label: '텔레그램' },
  { id: 'company', label: '회사 채용 페이지' },
  { id: 'chainery', label: 'chainery 등록' },
] as const

/* 체크할 수 있는 스킬 — 공고의 skills 값도 이 목록 안에서 쓴다 (테스트로 확인) */
export const CAREER_SKILLS = [
  'TypeScript',
  'React',
  'Next.js',
  'Node.js',
  'Go',
  'Rust',
  'Python',
  'Solidity',
  'EVM',
  'Foundry',
  'Hardhat',
  'viem/ethers',
  'Avalanche',
  'Cosmos SDK',
  'Solana',
  'ZK',
  'DeFi',
  'Wallet',
  'Indexer',
  'PostgreSQL',
  'Kubernetes',
  'Figma',
  'Product',
  'Technical Writing',
  'Community',
  'Korean',
  'English',
] as const

type Ids<T extends readonly { id: string }[]> = T[number]['id']
export type CareerRole = Ids<typeof CAREER_ROLES>
export type WorkMode = Ids<typeof WORK_MODES>
export type KoreaEligibility = Ids<typeof KOREA_ELIGIBILITY>
export type JobSource = Ids<typeof JOB_SOURCES>
export type EmploymentType = Ids<typeof EMPLOYMENT_TYPES>
export type ExperienceLevel = Ids<typeof EXPERIENCE_LEVELS>

const idsOf = <T extends readonly { id: string }[]>(list: T) =>
  list.map((item) => item.id) as unknown as [Ids<T>, ...Ids<T>[]]

export const labelOf = (list: readonly { id: string; label: string }[], id: string) =>
  list.find((item) => item.id === id)?.label ?? id

/* ── 연봉 통화 ──
   공고 연봉은 공고에 적힌 통화 그대로 저장하고, 사용자가 다른 통화로 볼 때만 환산한다.
   환산 환율은 고정 근사치 — 같은 통화끼리는 환산하지 않으니 한국 공고를 원화로 보면 원문 금액 그대로다. */
export const CURRENCIES = ['KRW', 'USD'] as const
export type Currency = (typeof CURRENCIES)[number]
export const USD_KRW_RATE = 1400

const moneyRangeSchema = z.object({
  min: z.number().positive(),
  max: z.number().positive(),
  currency: z.enum(CURRENCIES),
})

export const careerJobSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  company: z.string().min(1),
  summary: z.string(),
  /* 본문을 AI 로 한국어 정리한 한 줄 요약 (scripts/translate-careers.ts) — 없으면 summary 를 보인다 */
  summaryKo: z.string().optional(),
  role: z.enum(idsOf(CAREER_ROLES)),
  seniority: z.enum(['junior', 'mid', 'senior', 'lead']),
  workMode: z.enum(idsOf(WORK_MODES)),
  /* 고용 형태 — 모르면 null */
  employment: z.enum(idsOf(EMPLOYMENT_TYPES)).nullable().optional(),
  koreaEligible: z.enum(idsOf(KOREA_ELIGIBILITY)),
  location: z.string(),
  /* 연봉(연 기준) — 공고에 있을 때만. 공고에 적힌 통화 그대로 (한국 공고는 원화, 해외 공고는 달러) */
  salary: moneyRangeSchema.nullable(),
  /* 본문에서 찾은 스킬 — 못 찾으면 빈 목록 (적합도에서 스킬 몫은 빠진다) */
  skills: z.array(z.string()),
  chains: z.array(z.string()),
  source: z.enum(idsOf(JOB_SOURCES)),
  /* 원문 공고 — 샘플은 null 이고 지원 버튼을 비활성으로 보인다 */
  sourceUrl: z.string().url().nullable(),
  postedAt: z.string(),
  /* 마감일 'YYYY-MM-DD' — 대부분의 공고는 마감일 없이 채용될 때까지 열려 있다(null · 없음 = 채용 시 마감) */
  closesAt: z.string().nullable().optional(),
  /* 운영자가 어드민에서 '마감 처리'한 공고 — 마감일과 상관없이 마감 (careers-manual.json 의 closed 에서 붙는다) */
  closedEarly: z.boolean().optional(),
  fetchedAt: z.string(),
})

export const careersSchema = z.object({
  /** true 면 화면 확인용 샘플 — 제목 아래에 샘플이라고 적는다 */
  sample: z.boolean(),
  items: z.array(careerJobSchema),
})

export type CareerJob = z.infer<typeof careerJobSchema>

/* 공고 상세 — 항목별 한국어 정리. 수집 공고는 AI 번역(careers-translate), 직접 올린 공고는 어드민에서 쓴다 */
export const careerDetailSchema = z.object({
  /** 목록에 보이는 한 줄 요약 */
  summary: z.string().min(1).max(200),
  /** 주요 업무 */
  responsibilities: z.array(z.string().min(1)).max(10),
  /** 자격 요건 */
  requirements: z.array(z.string().min(1)).max(10),
  /** 우대 사항 */
  preferred: z.array(z.string().min(1)).max(8),
  /** 근무 조건 · 복지 (위치 · 원격 · 연봉 · 혜택 등 본문에 적힌 것만) */
  conditions: z.array(z.string().min(1)).max(8),
  /** 본문의 거주 · 취업 자격 조건으로 본 한국 지원 가능 여부 */
  korea: z.enum(['yes', 'no', 'unclear']),
})
export type CareerDetail = z.infer<typeof careerDetailSchema>
export type CareersData = z.infer<typeof careersSchema>

/* ── 수집 기준 ──
   한국에서 지원할 수 없는 공고(거주 국가 제한 등)는 화면에 올리지 않는다.
   사용자가 고르는 조건이 아니라 우리가 공고를 가져올 때 거르는 기준이다.
   'unclear'(공고에 지역 조건이 적혀 있지 않음)는 일단 올린다. */
export const isListableJob = (job: CareerJob) => job.koreaEligible !== 'no' && !isClosed(job)

/* ── 내 조건 ── */

export const careerProfileSchema = z.object({
  roles: z.array(z.enum(idsOf(CAREER_ROLES))),
  skills: z.array(z.string()),
  workModes: z.array(z.enum(idsOf(WORK_MODES))),
  /** 희망 최소 연봉 — 고른 통화 그대로. null 이면 상관없음 (예전 기록에 없으면 null) */
  minSalary: z
    .object({ amount: z.number().positive(), currency: z.enum(CURRENCIES) })
    .nullable()
    .default(null),
  /** 내 경력(연차 구간) — null 이면 고르지 않음 (예전 기록에 없으면 null) */
  experience: z.enum(idsOf(EXPERIENCE_LEVELS)).nullable().default(null),
})

export type CareerProfile = z.infer<typeof careerProfileSchema>

export const emptyCareerProfile = (): CareerProfile => ({
  roles: [],
  skills: [],
  workModes: [],
  minSalary: null,
  experience: null,
})

/** 고른 조건 개수 — 0 이면 저장할 것이 없다 */
export const countCheckedConditions = (profile: CareerProfile) =>
  profile.roles.length +
  profile.skills.length +
  profile.workModes.length +
  (profile.minSalary ? 1 : 0) +
  (profile.experience ? 1 : 0)

/* 적합도를 계산할 만큼 골랐는지 — 직무나 스킬 중 하나는 있어야 한다 */
export const isProfileReady = (profile: CareerProfile | null): profile is CareerProfile =>
  !!profile && (profile.roles.length > 0 || profile.skills.length > 0)

/* ── 연봉 표시 ── */

/** 금액을 다른 통화로 — 같은 통화면 그대로 */
export function convertMoney(amount: number, from: Currency, to: Currency) {
  if (from === to) return amount
  return from === 'USD' ? amount * USD_KRW_RATE : amount / USD_KRW_RATE
}

/* 희망 연봉 단계 — 통화마다 딱 떨어지는 값 */
export const SALARY_STEPS: Record<Currency, readonly number[]> = {
  KRW: [40_000_000, 60_000_000, 80_000_000, 100_000_000, 150_000_000],
  USD: [40_000, 60_000, 80_000, 100_000, 130_000],
}

/** 금액 하나를 보여 줄 통화로 — 달러는 $70k, 원화는 5,500만 / 1.5억 */
export function formatMoney(amount: number, from: Currency, to: Currency = from) {
  const value = convertMoney(amount, from, to)
  if (to === 'USD') return `$${Math.round(value / 1000)}k`
  const man = value / 10_000
  if (man >= 10_000) return `${(Math.round(man / 1000) / 10).toFixed(1).replace(/\.0$/, '')}억`
  return `${(Math.round(man / 100) * 100).toLocaleString('ko-KR')}만`
}

export const formatSalary = (salary: CareerJob['salary'], to: Currency) =>
  salary
    ? `${formatMoney(salary.min, salary.currency, to)} – ${formatMoney(salary.max, salary.currency, to)}${to === 'KRW' ? '원' : ''}`
    : '연봉 비공개'

/** 통화를 바꿀 때 고른 희망 연봉을 새 통화의 가장 가까운 단계로 옮긴다 (선택이 사라지지 않게) */
export function nearestSalaryStep(
  minSalary: CareerProfile['minSalary'],
  to: Currency
): CareerProfile['minSalary'] {
  if (!minSalary || minSalary.currency === to) return minSalary
  const target = convertMoney(minSalary.amount, minSalary.currency, to)
  const amount = SALARY_STEPS[to].reduce((best, step) =>
    Math.abs(step - target) < Math.abs(best - target) ? step : best
  )
  return { amount, currency: to }
}

export const CURRENCY_STORAGE_KEY = 'chainery-career-currency'

/* ── 적합도 ──
   체크한 항목만 점수에 넣고 100점으로 맞춘다 (체크하지 않은 항목 때문에 점수가 깎이지 않게).
   스킬은 맞는 비율만큼, 직무·근무는 맞으면 전부, 경력은 한 단계 차이면 절반, 연봉은 비공개면 절반.

   스킬 비율은 공고에서 찾은 스킬 수만큼만 믿는다 — 스킬이 1개뿐인 공고는 그 하나만 맞아도 100%가 되어
   점수가 98 · 77 처럼 몰렸다. 찾은 스킬이 SKILL_EVIDENCE 개보다 적으면 그만큼 '모름(절반)' 쪽으로 당긴다.
   스킬을 하나도 못 찾은 공고는 빼지 않고 절반으로 본다 (빼면 직무·근무만으로 100%가 된다). */

const WEIGHTS = { skills: 40, role: 25, workMode: 15, experience: 10, salary: 10 } as const
const SKILL_EVIDENCE = 4

const SENIORITY_ORDER = ['junior', 'mid', 'senior', 'lead'] as const
/* 연차 구간마다 잘 맞는 공고 단계 */
const EXPERIENCE_FITS: Record<ExperienceLevel, readonly CareerJob['seniority'][]> = {
  '0-1': ['junior'],
  '1-3': ['junior', 'mid'],
  '3-5': ['mid', 'senior'],
  '5+': ['senior', 'lead'],
}

/** 스킬 몫(0~1) — 찾은 스킬이 적을수록 절반 쪽으로 당긴다 */
export function skillShare(matched: number, found: number) {
  const evidence = Math.min(1, found / SKILL_EVIDENCE)
  const ratio = found ? matched / found : 0
  return ratio * evidence + 0.5 * (1 - evidence)
}

/** 경력 몫(0~1) — 잘 맞는 단계면 1, 한 단계 차이면 0.5, 그 이상이면 0 */
export function experienceShare(level: ExperienceLevel, seniority: CareerJob['seniority']) {
  const index = SENIORITY_ORDER.indexOf(seniority)
  const distance = Math.min(
    ...EXPERIENCE_FITS[level].map((fit) => Math.abs(SENIORITY_ORDER.indexOf(fit) - index))
  )
  return distance === 0 ? 1 : distance === 1 ? 0.5 : 0
}

/* 공고를 펼쳤을 때 보이는 조건별 결과 — 짧은 이름 + 맞음 / 안 맞음 / 확인 필요 */
export interface FitCheck {
  key: 'role' | 'workMode' | 'experience' | 'salary'
  state: 'match' | 'gap' | 'info'
  label: string
}

export interface CareerFit {
  score: number
  matchedSkills: string[]
  missingSkills: string[]
  checks: FitCheck[]
}

export function computeFit(job: CareerJob, profile: CareerProfile): CareerFit {
  let earned = 0
  let possible = 0
  const checks: FitCheck[] = []
  const mine = new Set(profile.skills)
  const matchedSkills = job.skills.filter((skill) => mine.has(skill))
  const missingSkills = job.skills.filter((skill) => !mine.has(skill))

  if (profile.skills.length) {
    possible += WEIGHTS.skills
    earned += skillShare(matchedSkills.length, job.skills.length) * WEIGHTS.skills
  }

  if (profile.roles.length) {
    possible += WEIGHTS.role
    const match = profile.roles.includes(job.role)
    if (match) earned += WEIGHTS.role
    checks.push({
      key: 'role',
      state: match ? 'match' : 'gap',
      label: labelOf(CAREER_ROLES, job.role),
    })
  }

  if (profile.workModes.length) {
    possible += WEIGHTS.workMode
    const match = profile.workModes.includes(job.workMode)
    if (match) earned += WEIGHTS.workMode
    checks.push({
      key: 'workMode',
      state: match ? 'match' : 'gap',
      label: labelOf(WORK_MODES, job.workMode),
    })
  }

  if (profile.experience) {
    possible += WEIGHTS.experience
    const share = experienceShare(profile.experience, job.seniority)
    earned += share * WEIGHTS.experience
    checks.push({
      key: 'experience',
      state: share === 1 ? 'match' : 'gap',
      label: SENIORITY_LABELS[job.seniority],
    })
  }

  if (profile.minSalary) {
    possible += WEIGHTS.salary
    let state: FitCheck['state'] = 'gap'
    const { amount, currency } = profile.minSalary
    if (!job.salary) {
      earned += WEIGHTS.salary / 2
      state = 'info'
    } else if (convertMoney(job.salary.max, job.salary.currency, currency) >= amount) {
      earned += WEIGHTS.salary
      state = 'match'
    }
    checks.push({ key: 'salary', state, label: '연봉' })
  }

  const score = possible ? Math.round((earned / possible) * 100) : 0
  return { score, matchedSkills, missingSkills, checks }
}

/* ── 검색 ── */

export function searchJobs(jobs: CareerJob[], query: string): CareerJob[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return jobs
  return jobs.filter((job) =>
    [
      job.title,
      job.company,
      job.summary,
      job.summaryKo ?? '',
      job.location,
      ...job.skills,
      ...job.chains,
    ]
      .join(' ')
      .toLowerCase()
      .includes(needle)
  )
}

/* ── 내 조건 저장 — 로그인 전에는 이 브라우저의 localStorage 한 키 ── */

export const CAREER_PROFILE_STORAGE_KEY = 'chainery-career-profile'

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function browserStorage(): KeyValueStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function loadCareerProfile(storage = browserStorage()): CareerProfile | null {
  try {
    const text = storage?.getItem(CAREER_PROFILE_STORAGE_KEY)
    if (!text) return null
    const parsed = careerProfileSchema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** 저장하지 못하면 false — 화면은 메모리 상태로 계속 동작한다 */
export function saveCareerProfile(profile: CareerProfile | null, storage = browserStorage()) {
  if (!storage) return false
  try {
    if (profile) storage.setItem(CAREER_PROFILE_STORAGE_KEY, JSON.stringify(profile))
    else storage.removeItem(CAREER_PROFILE_STORAGE_KEY)
    return true
  } catch {
    return false
  }
}

/* ── 내 정보(마이 페이지)의 기본 조건 — 채용 목록을 열 때 이 조건으로 바로 걸린다 (11/11 회의).
   채용 목록 왼쪽에서 바꾼 조건과는 따로 둔다 — 왼쪽은 그때그때 바꿔 보는 것, 이것은 늘 쓰는 기본값.
   로그인이 붙기 전까지는 이 브라우저에 저장하고, 붙으면 계정으로 옮긴다 ── */

export const MY_CAREER_PROFILE_STORAGE_KEY = 'chainery-my-career-profile'

export function loadMyCareerProfile(storage = browserStorage()): CareerProfile | null {
  try {
    const text = storage?.getItem(MY_CAREER_PROFILE_STORAGE_KEY)
    if (!text) return null
    const parsed = careerProfileSchema.safeParse(JSON.parse(text))
    return parsed.success && countCheckedConditions(parsed.data) ? parsed.data : null
  } catch {
    return null
  }
}

/** 하나도 고르지 않았으면 지운다. 저장하지 못하면 false */
export function saveMyCareerProfile(profile: CareerProfile, storage = browserStorage()) {
  if (!storage) return false
  try {
    if (countCheckedConditions(profile))
      storage.setItem(MY_CAREER_PROFILE_STORAGE_KEY, JSON.stringify(profile))
    else storage.removeItem(MY_CAREER_PROFILE_STORAGE_KEY)
    return true
  } catch {
    return false
  }
}

/* ── 별표(관심 공고) — 로그인 전에는 이 브라우저에 공고 id 목록으로. 지원했는지는 적지 않는다 (11/11 회의) ── */

export const STARRED_STORAGE_KEY = 'chainery-career-starred'

export function loadStarred(storage = browserStorage()): string[] {
  try {
    const parsed = z
      .array(z.string())
      .safeParse(JSON.parse(storage?.getItem(STARRED_STORAGE_KEY) ?? '[]'))
    return parsed.success ? [...new Set(parsed.data)] : []
  } catch {
    return []
  }
}

export function saveStarred(ids: string[], storage = browserStorage()) {
  try {
    if (ids.length) storage?.setItem(STARRED_STORAGE_KEY, JSON.stringify(ids))
    else storage?.removeItem(STARRED_STORAGE_KEY)
  } catch {
    // 저장하지 못해도 이번 화면에서는 별표가 보인다
  }
}

/* 원 / 달러 선택은 조건과 따로 저장한다 — 조건을 지워도 보던 통화는 그대로. 처음에는 원화 */
export function loadCurrency(storage = browserStorage()): Currency {
  try {
    return storage?.getItem(CURRENCY_STORAGE_KEY) === 'USD' ? 'USD' : 'KRW'
  } catch {
    return 'KRW'
  }
}

export function saveCurrency(currency: Currency, storage = browserStorage()) {
  try {
    storage?.setItem(CURRENCY_STORAGE_KEY, currency)
  } catch {
    // 저장하지 못해도 이번 화면에서는 고른 통화로 보인다
  }
}

/** 'YYYY-MM-DD' → 'YYYY.MM.DD' — 목록 · 상세 어디서나 연도까지 같은 형식 */
export const formatDay = (day: string) => day.slice(0, 10).replaceAll('-', '.')

/** 공고 기간 — 등록일 ~ 마감일. 마감일이 없으면(대부분) 채용될 때 내려가므로 '채용 시 마감'
    등록일은 공고가 얼마나 오래됐는지 보여 주는 값이라 늘 보인다 */
export function formatPeriod(job: Pick<CareerJob, 'postedAt' | 'closesAt' | 'closedEarly'>) {
  if (job.closedEarly) return `${formatDay(job.postedAt)} ~ 마감`
  return `${formatDay(job.postedAt)} ~ ${job.closesAt ? formatDay(job.closesAt) : '채용 시 마감'}`
}

/** 마감된 공고(마감일이 지났거나 운영자가 마감 처리) — 목록에 올리지 않는다 */
export const isClosed = (job: Pick<CareerJob, 'closesAt' | 'closedEarly'>, today = new Date()) =>
  !!job.closedEarly || (!!job.closesAt && job.closesAt < today.toISOString().slice(0, 10))

/** 화면의 위치 칸 — 근무 방식과 장소를 한 칸에: '원격 · 아시아·태평양', '원격', '서울 강남구', '서울 강남구 · 하이브리드' */
export function formatLocation(job: Pick<CareerJob, 'workMode' | 'location'>) {
  if (job.workMode === 'remote') return job.location ? `원격 · ${job.location}` : '원격'
  if (job.workMode === 'hybrid') return job.location ? `${job.location} · 하이브리드` : '하이브리드'
  return job.location || '지역 미기재'
}

/* ── 출처 이름 — 공고를 가져온 플랫폼을 밝힌다 (출처 표시를 요구하는 잡보드가 있다 · 11/11 회의)
   수집한 공고 id 는 '<수집처>-<보드>-<원문 id>' (careers-collect toCareerJob) — 앞부분으로 플랫폼을 안다.
   회사 채용 시스템(ATS)에서 직접 받은 공고는 '<회사> 채용 페이지'. */
const PLATFORM_NAMES: Record<string, string> = {
  jobstash: 'JobStash',
  cryptojobslist: 'CryptoJobsList',
  cryptocurrencyjobs: 'Cryptocurrency Jobs',
}
const COMPANY_ATS = new Set(['greenhouse', 'lever', 'ashby', 'ninehire'])

export function sourceName(job: Pick<CareerJob, 'id' | 'company' | 'source'>) {
  const prefix = job.id.split('-')[0]
  if (PLATFORM_NAMES[prefix]) return PLATFORM_NAMES[prefix]
  if (COMPANY_ATS.has(prefix)) return `${job.company} 채용 페이지`
  return labelOf(JOB_SOURCES, job.source)
}
