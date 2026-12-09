import { z } from 'zod'

import type { HubData } from '@/lib/cryptopedia-hub'
import { EXPERIENCE_IDS, ROLE_IDS, type ExperienceId, type LearnerRole } from './tracks'

/* 학습자 기록 — 로그인 전에는 이 브라우저의 localStorage 한 키에, 로그인하면 계정(account-store.ts)에 저장한다.
   화면은 LearnerStore 만 쓰고, 어느 저장소를 쓸지는 use-learner.ts 가 정한다.
   경로의 순서·단계는 저장하지 않는다 — 목표 · 완료 기록 · hub.json 으로 매번 계산한다(route.ts). */

export const LEARNER_STORAGE_KEY = 'cryptopedia-learner:v1'
/** 예전 케이스 화면이 케이스마다 따로 남기던 체크 기록 — 읽어서 studies 로 옮긴다 */
export const LEGACY_STUDY_PREFIX = 'cryptopedia-study:'

const roleSchema = z.enum(ROLE_IDS as [LearnerRole, ...LearnerRole[]])
const experienceSchema = z.enum(EXPERIENCE_IDS as [ExperienceId, ...ExperienceId[]])

/* known = 이미 앎 · done = 직접 마침 · todo = 해본 것으로 아는 개념을 사용자가 되돌림 */
const progressEntrySchema = z.object({
  status: z.enum(['known', 'done', 'todo']),
  at: z.string(),
})

const pathSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  mode: z.enum(['track', 'goal']),
  role: roleSchema,
  /** 설문 첫 단계에서 고른 체인 (chains.json id) — 예전 기록은 Avalanche */
  chainId: z.string().min(1).default('avalanche'),
  /** 목표 이루기일 때 고른 목표 — 케이스 id 또는 SPECIAL_GOALS 의 id */
  goal: z.string().nullable(),
  createdAt: z.string(),
})

/* 케이스 실습 체크 — 케이스 id → 체크한 항목 번호. 깨져 있으면 이 부분만 비운다 */
const studiesSchema = z.record(z.string(), z.array(z.number().int().min(0))).catch({})

const learnerStateSchema = z.object({
  version: z.literal(1),
  profile: z.object({
    role: roleSchema.nullable(),
    experience: z.array(experienceSchema),
  }),
  progress: z.record(z.string(), progressEntrySchema),
  paths: z.array(pathSchema),
  activePathId: z.string().nullable(),
  ui: z.object({ onboardingDismissed: z.boolean() }),
  studies: studiesSchema.default({}),
})

export type LearnerState = z.infer<typeof learnerStateSchema>
export type LearnerPath = z.infer<typeof pathSchema>
export type ProgressEntry = z.infer<typeof progressEntrySchema>

export function emptyLearnerState(): LearnerState {
  return {
    version: 1,
    profile: { role: null, experience: [] },
    progress: {},
    paths: [],
    activePathId: null,
    ui: { onboardingDismissed: false },
    studies: {},
  }
}

/* 형식이 다르거나 깨진 기록은 버리고 빈 상태로 시작한다 (옛 기록 때문에 화면이 깨지지 않게) */
export function parseLearnerState(raw: unknown): LearnerState {
  const parsed = learnerStateSchema.safeParse(raw)
  return parsed.success ? parsed.data : emptyLearnerState()
}

/** 기록이 하나도 없는지 — 빈 기록은 계정으로 옮기지 않는다 */
export function isEmptyLearnerState(state: LearnerState): boolean {
  return (
    !state.profile.role &&
    !state.profile.experience.length &&
    !Object.keys(state.progress).length &&
    !state.paths.length &&
    !state.ui.onboardingDismissed &&
    !Object.keys(state.studies).length
  )
}

export interface LearnerStore {
  load(): Promise<LearnerState>
  /** 저장하지 못하면 false — 화면은 메모리 상태로 계속 동작한다 */
  save(state: LearnerState): Promise<boolean>
}

export interface LocalLearnerStore extends LearnerStore {
  /** 계정으로 옮긴 뒤 브라우저 기록을 지운다 — 로그아웃 뒤 다른 계정에 섞여 들어가지 않게 */
  clear(): void
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'> &
  Partial<Pick<Storage, 'removeItem' | 'key' | 'length'>>

function browserStorage(): KeyValueStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function legacyStudyKeys(storage: KeyValueStorage): string[] {
  if (typeof storage.key !== 'function' || typeof storage.length !== 'number') return []
  const keys: string[] = []
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (key?.startsWith(LEGACY_STUDY_PREFIX)) keys.push(key)
  }
  return keys
}

/* 예전 케이스 체크 기록을 studies 로 — 이미 studies 에 있는 케이스는 건드리지 않는다 */
function withLegacyStudies(state: LearnerState, storage: KeyValueStorage): LearnerState {
  const studies = { ...state.studies }
  let changed = false
  for (const key of legacyStudyKeys(storage)) {
    const caseId = key.slice(LEGACY_STUDY_PREFIX.length)
    if (!caseId || studies[caseId]) continue
    try {
      const saved: unknown = JSON.parse(storage.getItem(key) ?? '[]')
      if (!Array.isArray(saved)) continue
      const checks = [...new Set(saved.filter((value) => Number.isInteger(value) && value >= 0))]
      if (!checks.length) continue
      studies[caseId] = checks.sort((a, b) => a - b)
      changed = true
    } catch {
      /* 읽을 수 없는 기록은 건너뛴다 */
    }
  }
  return changed ? { ...state, studies } : state
}

export function createLocalLearnerStore(
  storage: KeyValueStorage | null = browserStorage()
): LocalLearnerStore {
  return {
    async load() {
      if (!storage) return emptyLearnerState()
      try {
        const text = storage.getItem(LEARNER_STORAGE_KEY)
        const state = text ? parseLearnerState(JSON.parse(text)) : emptyLearnerState()
        return withLegacyStudies(state, storage)
      } catch {
        return withLegacyStudies(emptyLearnerState(), storage)
      }
    },
    async save(state) {
      if (!storage) return false
      try {
        storage.setItem(LEARNER_STORAGE_KEY, JSON.stringify(state))
        return true
      } catch {
        return false
      }
    },
    clear() {
      if (!storage?.removeItem) return
      try {
        for (const key of legacyStudyKeys(storage)) storage.removeItem(key)
        storage.removeItem(LEARNER_STORAGE_KEY)
      } catch {
        /* 지우지 못해도 화면은 계정 기록으로 동작한다 */
      }
    },
  }
}

/** 케이스 실습 체크 — 범위 밖 번호를 빼고 정렬한 목록 */
export function studyChecks(
  state: Pick<LearnerState, 'studies'> | null,
  study: Pick<HubData['cases'][number], 'id' | 'checks'>
): number[] {
  const saved = state?.studies[study.id] ?? []
  return [...new Set(saved.filter((value) => value >= 0 && value < study.checks.length))].sort(
    (a, b) => a - b
  )
}

/* 케이스 실습 완료 — 체크 항목을 모두 체크했으면 완료 */
export function readCompletedCases(
  hub: Pick<HubData, 'cases'>,
  state: Pick<LearnerState, 'studies'> | null
): Set<string> {
  const done = new Set<string>()
  for (const study of hub.cases) {
    if (studyChecks(state, study).length === study.checks.length) done.add(study.id)
  }
  return done
}
