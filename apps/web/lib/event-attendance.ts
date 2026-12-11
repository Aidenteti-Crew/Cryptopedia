'use client'

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { z } from 'zod'

import { accountRequest } from './account-request'
import { API_URL, getAccessToken, useAuthTick } from './auth'
import type { EventEntry } from './cryptopedia-types'

/* 행사 참석 체크 · 후기 (12/12) — 로그인한 회원만. 계정(/api/me/event-attendance)에만 저장하고 브라우저에는 두지 않는다.
   후기 = 전체 느낌 3단계(필수) + 좋았던 점 · 아쉬웠던 점(선택지) + 한 줄 후기(선택, 200자) + 공개/나만 보기.
   공개 후기는 이름 없이: 좋았던 점은 모아서 개수로, 한 줄 후기는 그대로. 아쉬웠던 점은 공개여도 보이지 않는다.
   값 목록은 API apps/api/src/modules/event_attendance/event-attendance.dto.ts 와 같아야 한다. */

export const FEELINGS = [
  { id: 'MEH', emoji: '😕', label: '아쉬웠어요' },
  { id: 'GOOD', emoji: '🙂', label: '좋았어요' },
  { id: 'GREAT', emoji: '😍', label: '최고였어요' },
] as const

export const GOOD_POINTS = [
  { id: 'CONTENT', label: '내용이 알찼어요' },
  { id: 'BEGINNER', label: '초보도 따라가기 좋았어요' },
  { id: 'NETWORKING', label: '네트워킹이 좋았어요' },
  { id: 'SPEAKERS', label: '연사가 좋았어요' },
  { id: 'HANDS_ON', label: '실습이 도움됐어요' },
  { id: 'SMOOTH', label: '운영이 매끄러웠어요' },
] as const

export const BAD_POINTS = [
  { id: 'PROMO', label: '광고·홍보 위주였어요' },
  { id: 'HARD', label: '초보에겐 어려웠어요' },
  { id: 'DELAYED', label: '일정이 지연됐어요' },
  { id: 'VENUE', label: '장소가 불편했어요' },
] as const

export const MAX_COMMENT = 200

const ids = <T extends readonly { id: string }[]>(items: T) =>
  items.map((item) => item.id) as [T[number]['id'], ...T[number]['id'][]]

const feelingSchema = z.enum(ids(FEELINGS))
const goodSchema = z.enum(ids(GOOD_POINTS))
const badSchema = z.enum(ids(BAD_POINTS))

export const reviewSchema = z.object({
  feeling: feelingSchema,
  goodPoints: z.array(goodSchema),
  badPoints: z.array(badSchema),
  comment: z.string().max(MAX_COMMENT).nullable(),
  visibility: z.enum(['PUBLIC', 'PRIVATE']),
})

export type Feeling = z.infer<typeof feelingSchema>
export type GoodPoint = z.infer<typeof goodSchema>
export type BadPoint = z.infer<typeof badSchema>
export type ReviewDraft = z.infer<typeof reviewSchema>

const attendanceSchema = z.object({
  eventId: z.string().min(1),
  attendedAt: z.string(),
  review: reviewSchema.extend({ reviewedAt: z.string().nullable() }).nullable(),
})

export type Attendance = z.infer<typeof attendanceSchema>

/* 모르는 선택지(나중에 바뀐 값)는 버리고 나머지는 쓴다 */
const looseNumbers = z.record(z.string(), z.number().int().nonnegative()).catch({})

export const publicReviewsSchema = z.object({
  eventId: z.string(),
  count: z.number().int().nonnegative(),
  feelings: looseNumbers,
  goodPoints: looseNumbers,
  comments: z
    .array(z.object({ feeling: z.string(), comment: z.string().min(1), reviewedAt: z.string().nullable() }))
    .catch([]),
})

export type PublicReviews = z.infer<typeof publicReviewsSchema>

/** 참석을 남길 수 있는 행사 — 이미 시작했고 취소되지 않은 것 (서버도 같은 조건으로 막는다) */
export function canAttend(event: Pick<EventEntry, 'startsAt' | 'status'>, now = new Date()): boolean {
  return event.status !== 'CANCELLED' && new Date(event.startsAt).getTime() <= now.getTime()
}

export const feelingOf = (id: string) => FEELINGS.find((item) => item.id === id) ?? null

/** 공개 후기 요약 — "좋았어요"(좋았어요 + 최고였어요) 수와 많이 고른 좋았던 점 순 */
export function summarizeReviews(reviews: PublicReviews): {
  positive: number
  points: { id: string; label: string; count: number }[]
} {
  const positive = (reviews.feelings.GOOD ?? 0) + (reviews.feelings.GREAT ?? 0)
  const points = GOOD_POINTS.map((point) => ({ ...point, count: reviews.goodPoints[point.id] ?? 0 }))
    .filter((point) => point.count > 0)
    .sort((a, b) => b.count - a.count)
  return { positive, points }
}

/** 후기 쓰기 칸의 시작 값 — 저장된 후기가 있으면 보낼 항목만 골라 쓴다 (reviewedAt 등은 서버가 거절한다) */
export function toDraft(saved: ReviewDraft | null): ReviewDraft {
  if (!saved) return { feeling: 'GOOD', goodPoints: [], badPoints: [], comment: null, visibility: 'PUBLIC' }
  const { feeling, goodPoints, badPoints, comment, visibility } = saved
  return { feeling, goodPoints, badPoints, comment, visibility }
}

/* ── API ── */

const MINE_URL = `${API_URL}/api/me/event-attendance`

const eventUrl = (eventId: string) => `${MINE_URL}/${encodeURIComponent(eventId)}`

export async function fetchPublicReviews(eventId: string): Promise<PublicReviews | null> {
  try {
    const res = await fetch(`${API_URL}/api/events/${encodeURIComponent(eventId)}/reviews`)
    if (!res.ok) return null
    const parsed = publicReviewsSchema.safeParse(await res.json())
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export type FeelingCounts = Partial<Record<Feeling, number>>

const reviewCountsSchema = z.object({ items: z.record(z.string(), looseNumbers) })

/** 여러 행사의 공개 후기 느낌별 수 — 달력 카드용. 못 읽으면 빈 값 (카드에 아무것도 안 붙는다) */
export async function fetchReviewCounts(eventIds: string[]): Promise<Record<string, FeelingCounts>> {
  if (!eventIds.length) return {}
  try {
    const res = await fetch(
      `${API_URL}/api/events/review-counts?ids=${eventIds.map(encodeURIComponent).join(',')}`
    )
    if (!res.ok) return {}
    const parsed = reviewCountsSchema.safeParse(await res.json())
    return parsed.success ? parsed.data.items : {}
  } catch {
    return {}
  }
}

/** 카드에 붙일 느낌 — 1개 이상인 것만, 최고였어요부터 */
export function feelingBadges(counts: FeelingCounts | undefined): { emoji: string; label: string; count: number }[] {
  if (!counts) return []
  return [...FEELINGS]
    .reverse()
    .map((feeling) => ({ emoji: feeling.emoji, label: feeling.label, count: counts[feeling.id] ?? 0 }))
    .filter((badge) => badge.count > 0)
}

/** 보이는 행사들의 후기 수 — id 목록이 바뀔 때만 다시 묻는다 */
export function useReviewCounts(eventIds: string[]): Record<string, FeelingCounts> {
  const key = eventIds.join(',')
  const [counts, setCounts] = useState<Record<string, FeelingCounts>>({})
  useEffect(() => {
    let alive = true
    void fetchReviewCounts(key ? key.split(',') : []).then((result) => alive && setCounts(result))
    return () => {
      alive = false
    }
  }, [key])
  return counts
}

/* ── 화면이 함께 쓰는 저장소 — 목록 필터와 상세 패널이 같은 값을 본다 ── */

type StoreState =
  | { status: 'signedOut' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; items: Attendance[] }

let state: StoreState = { status: 'signedOut' }
let loadedFor: string | null = null
const listeners = new Set<() => void>()

function setState(next: StoreState) {
  state = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

async function load(token: string) {
  loadedFor = token
  setState({ status: 'loading' })
  try {
    const res = await accountRequest(MINE_URL)
    if (loadedFor !== token) return
    if (!res) return setState({ status: 'signedOut' })
    if (!res.ok) return setState({ status: 'error' })
    const parsed = z.object({ items: z.array(attendanceSchema) }).safeParse(await res.json())
    setState(parsed.success ? { status: 'ready', items: parsed.data.items } : { status: 'error' })
  } catch {
    if (loadedFor === token) setState({ status: 'error' })
  }
}

function replace(eventId: string, next: Attendance | null) {
  if (state.status !== 'ready') return
  const rest = state.items.filter((item) => item.eventId !== eventId)
  setState({ status: 'ready', items: next ? [next, ...rest] : rest })
}

async function put(eventId: string, body: { review?: ReviewDraft | null }): Promise<boolean> {
  try {
    const res = await accountRequest(eventUrl(eventId), { method: 'PUT', body: JSON.stringify(body) })
    if (!res?.ok) return false
    const parsed = attendanceSchema.safeParse(await res.json())
    if (!parsed.success) return false
    replace(eventId, parsed.data)
    return true
  } catch {
    return false
  }
}

export interface EventAttendance {
  /** 로그인했고 내 참석 기록을 읽었는지 — false 면 참석 기능을 보이지 않는다 */
  ready: boolean
  signedIn: boolean
  ids: ReadonlySet<string>
  get: (eventId: string) => Attendance | null
  attend: (eventId: string) => Promise<boolean>
  unattend: (eventId: string) => Promise<boolean>
  saveReview: (eventId: string, review: ReviewDraft) => Promise<boolean>
}

export function useEventAttendance(): EventAttendance {
  useAuthTick()
  const token = typeof window === 'undefined' ? null : getAccessToken()
  const snapshot = useSyncExternalStore(subscribe, () => state, () => state)

  useEffect(() => {
    if (!token) {
      loadedFor = null
      if (state.status !== 'signedOut') setState({ status: 'signedOut' })
      return
    }
    if (loadedFor !== token) void load(token)
  }, [token])

  const items = snapshot.status === 'ready' ? snapshot.items : null
  const byId = useMemo(() => new Map((items ?? []).map((item) => [item.eventId, item])), [items])
  const get = useCallback((eventId: string) => byId.get(eventId) ?? null, [byId])

  return useMemo(
    () => ({
      ready: !!items,
      signedIn: !!token && snapshot.status !== 'signedOut',
      ids: new Set(byId.keys()),
      get,
      attend: (eventId: string) => put(eventId, {}),
      unattend: async (eventId: string) => {
        try {
          const res = await accountRequest(eventUrl(eventId), { method: 'DELETE' })
          if (!res?.ok) return false
          replace(eventId, null)
          return true
        } catch {
          return false
        }
      },
      saveReview: (eventId: string, review: ReviewDraft) => put(eventId, { review }),
    }),
    [items, token, snapshot.status, byId, get]
  )
}
