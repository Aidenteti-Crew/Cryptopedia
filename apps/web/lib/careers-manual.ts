import { z } from 'zod'

import {
  isClosed,
  careerDetailSchema,
  careerJobSchema,
  type CareerDetail,
  type CareerJob,
  type CareersData,
} from './careers'

/* 채용 어드민 데이터 — 운영자가 직접 올린 공고(HR 의뢰) + 공고별 상단 고정 · 숨김.
   DB 가 정해지기 전까지 public/cryptopedia/careers-manual.json 한 파일에 둔다.
   어드민(/admin/careers)은 로컬 개발 서버에서만 이 파일을 고친다 → 커밋하면 배포에 반영.

   회의 결정
   - 10/28: HR 의뢰받은 공고는 가장 위에 고정하고, 검증된 곳이라고 보인다 (크롤링 공고는 검증 안 됨)
   - 11/4: 받은 데이터로 공고를 올릴 곳 = 우리가 만드는 어드민
   - 11/11: 운영자가 고치거나 뺄 수 있어야 한다 */

export const manualJobSchema = careerJobSchema.extend({ source: z.literal('chainery') })
export type ManualJob = z.infer<typeof manualJobSchema>

export const manualCareersSchema = z.object({
  /** 운영자가 직접 올린 공고 — 늘 'chainery' 출처 = 검증된 공고 */
  jobs: z.array(manualJobSchema),
  /** 직접 올린 공고의 상세(주요 업무 · 자격 요건 …) — 공고 id 별 */
  details: z.record(z.string(), careerDetailSchema),
  /** 상단 고정할 공고 id — 적힌 순서대로 맨 위에. 수집 공고도 고정할 수 있다 */
  pinned: z.array(z.string()),
  /** 목록에서 뺄 공고 id — 수집 공고를 지우지 않고 숨긴다 (다음 수집에도 숨긴 채로) */
  hidden: z.array(z.string()),
  /** 운영자가 마감 처리한 공고 id — 지우지 않고 남긴다 (채용 목록에서는 빠지고, 상세는 '마감'으로) */
  closed: z.array(z.string()).default([]),
  updatedAt: z.string().nullable(),
})
export type ManualCareers = z.infer<typeof manualCareersSchema>

export const emptyManualCareers = (): ManualCareers => ({
  jobs: [],
  details: {},
  pinned: [],
  hidden: [],
  closed: [],
  updatedAt: null,
})

/** 운영자가 올린(검증된) 공고인지 */
export const isVerifiedJob = (job: Pick<CareerJob, 'source'>) => job.source === 'chainery'

/** 수집 공고 + 직접 올린 공고 → 화면에 보일 목록. 숨긴 공고는 빠지고, 같은 id 는 직접 올린 쪽이 남는다 */
export function mergeCareers(crawled: CareersData, manual: ManualCareers): CareersData {
  const hidden = new Set(manual.hidden)
  const closed = new Set(manual.closed)
  const manualIds = new Set(manual.jobs.map((job) => job.id))
  return {
    sample: crawled.sample && manual.jobs.length === 0,
    items: [
      ...manual.jobs,
      ...crawled.items.filter((job) => !manualIds.has(job.id)),
    ]
      .filter((job) => !hidden.has(job.id))
      .map((job) => (closed.has(job.id) ? { ...job, closedEarly: true } : job)),
  }
}

/** 고정 순서 — 고정 목록에 있으면 그 자리(0, 1, …), 없으면 Infinity. 정렬의 첫 기준 */
export const pinRank = (pinned: readonly string[], id: string) => {
  const index = pinned.indexOf(id)
  return index === -1 ? Infinity : index
}

/* ── 어드민 입력 폼 → 공고 ── */

export type ManualJobInput = Omit<ManualJob, 'source' | 'chains' | 'summary' | 'fetchedAt'> & {
  detail: Omit<CareerDetail, 'summary' | 'korea'>
}

/** 새 공고 id — 수집 공고 id(`<ats>-<board>-<id>`)와 겹치지 않게 chainery- 로 시작 */
export const newManualJobId = (now = new Date()) =>
  `chainery-${now.getTime().toString(36)}`

/** 폼 값을 저장할 공고 + 상세로. 상세 목록은 빈 줄을 뺀다 */
export function toManualJob(
  input: ManualJobInput,
  now = new Date()
): { job: ManualJob; detail: CareerDetail } {
  const { detail, ...fields } = input
  const lines = (list: string[]) => list.map((line) => line.trim()).filter(Boolean)
  const summaryKo = fields.summaryKo?.trim() || undefined
  const job = manualJobSchema.parse({
    ...fields,
    summaryKo,
    summary: summaryKo ?? '',
    source: 'chainery',
    chains: [],
    fetchedAt: now.toISOString(),
  })
  return {
    job,
    detail: careerDetailSchema.parse({
      summary: summaryKo ?? `${job.company} ${job.title}`.slice(0, 200),
      responsibilities: lines(detail.responsibilities).slice(0, 10),
      requirements: lines(detail.requirements).slice(0, 10),
      preferred: lines(detail.preferred).slice(0, 8),
      conditions: lines(detail.conditions).slice(0, 8),
      korea: job.koreaEligible,
    }),
  }
}

/** 공고 하나를 넣거나 바꾼다 (같은 id 면 교체). 새 공고는 pin 이면 고정 목록 맨 앞에 */
export function upsertManualJob(
  doc: ManualCareers,
  job: ManualJob,
  detail: CareerDetail,
  pin: boolean
): ManualCareers {
  const exists = doc.jobs.some((item) => item.id === job.id)
  const jobs = exists ? doc.jobs.map((item) => (item.id === job.id ? job : item)) : [job, ...doc.jobs]
  const unpinned = doc.pinned.filter((id) => id !== job.id)
  const pinned = pin ? (doc.pinned.includes(job.id) ? doc.pinned : [job.id, ...unpinned]) : unpinned
  return { ...doc, jobs, details: { ...doc.details, [job.id]: detail }, pinned }
}

/** 직접 올린 공고를 지운다 — 상세 · 고정 · 숨김에서도 함께 뺀다 */
export function removeManualJob(doc: ManualCareers, id: string): ManualCareers {
  const { [id]: _removed, ...details } = doc.details
  return {
    ...doc,
    jobs: doc.jobs.filter((job) => job.id !== id),
    details,
    pinned: doc.pinned.filter((item) => item !== id),
    hidden: doc.hidden.filter((item) => item !== id),
    closed: doc.closed.filter((item) => item !== id),
  }
}

/** 어드민에서 보는 공고 상태 — 마감 처리했거나 마감일이 지났으면 마감 */
export const jobStatus = (doc: ManualCareers, job: CareerJob, today = new Date()) =>
  isClosed({ ...job, closedEarly: doc.closed.includes(job.id) }, today) ? 'closed' : 'open'

/** 마감일이 지나서 닫힌 공고 — 다시 열려면 마감일부터 고쳐야 한다 */
export const isPastDeadline = (job: CareerJob, today = new Date()) =>
  isClosed({ closesAt: job.closesAt }, today)

/** 고정 · 숨김 · 마감 켜고 끄기 — 숨기거나 마감하면 고정은 풀린다 (목록에 없는 공고를 고정할 수는 없으니) */
export function setFlag(
  doc: ManualCareers,
  id: string,
  flag: 'pinned' | 'hidden' | 'closed',
  on: boolean
): ManualCareers {
  const without = (list: string[]) => list.filter((item) => item !== id)
  if (flag === 'pinned')
    return { ...doc, pinned: on ? [...without(doc.pinned), id] : without(doc.pinned) }
  return {
    ...doc,
    [flag]: on ? [...without(doc[flag]), id] : without(doc[flag]),
    pinned: on ? without(doc.pinned) : doc.pinned,
  }
}
