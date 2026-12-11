import { z } from 'zod'

import { accountRequest } from './account-request'
import { API_URL, getAccessToken } from './auth'

/* 베타 의견 (12/12) — 블록체인 지식 화면 오른쪽 위 '의견 보내기'. 로그인한 회원만 보낼 수 있고
   계정이 함께 남는다. 관리자는 /admin/feedback 에서 본다. API: apps/api/src/modules/beta_feedback */

export const FEEDBACK_KINDS = [
  { id: 'BUG', emoji: '🐞', label: '안 돼요', hint: '버튼이 안 눌리거나 화면이 깨지는 등' },
  { id: 'CONTENT', emoji: '✏️', label: '내용이 틀려요', hint: '설명 · 숫자 · 링크가 틀리거나 오래됨' },
  { id: 'IDEA', emoji: '💡', label: '이런 게 있으면', hint: '있으면 좋겠는 기능 · 다뤄 줬으면 하는 내용' },
  { id: 'OTHER', emoji: '💬', label: '기타', hint: '그 밖의 무엇이든' },
] as const

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]['id']
export const MAX_FEEDBACK = 2000

export const kindOf = (id: string) => FEEDBACK_KINDS.find((kind) => kind.id === id) ?? FEEDBACK_KINDS[3]

/** 보낸 화면 — 같은 사이트의 경로 + 쿼리만 (다시 보기 위해). 500자까지 */
export function currentPagePath(): string | null {
  if (typeof window === 'undefined') return null
  return `${window.location.pathname}${window.location.search}`.slice(0, 500)
}

export type SendResult = 'sent' | 'signedOut' | 'invalid' | 'tooMany' | 'error'

export async function sendFeedback(input: {
  kind: FeedbackKind
  message: string
  chainId: string | null
  /** 사람에게 안 보이는 칸의 값 — 자동 스팸 거르기용 */
  website?: string
}): Promise<SendResult> {
  const message = input.message.trim()
  if (!message || message.length > MAX_FEEDBACK) return 'invalid'
  const body = JSON.stringify({
    kind: input.kind,
    message,
    pagePath: currentPagePath(),
    chainId: input.chainId && /^[a-z0-9-]{1,50}$/.test(input.chainId) ? input.chainId : null,
    ...(input.website ? { website: input.website } : {}),
  })
  const url = `${API_URL}/api/feedback`
  try {
    // 로그인한 회원만 보낸다 (12/12) — 로그인이 풀렸으면 다시 로그인하도록 알린다
    const res = getAccessToken() ? await accountRequest(url, { method: 'POST', body }) : null
    if (!res) return 'signedOut'
    if (res.ok) return 'sent'
    if (res.status === 429) return 'tooMany'
    if (res.status === 400) return 'invalid'
    return 'error'
  } catch {
    return 'error'
  }
}

/* ── 관리자 ── */

const itemSchema = z.object({
  id: z.string(),
  kind: z.string(),
  message: z.string(),
  pagePath: z.string().nullable(),
  chainId: z.string().nullable(),
  sentBy: z.string().nullable(),
  status: z.enum(['NEW', 'DONE']),
  createdAt: z.string(),
})

const listSchema = z.object({
  items: z.array(itemSchema),
  counts: z.object({ NEW: z.number(), DONE: z.number() }),
})

export type FeedbackItem = z.infer<typeof itemSchema>
export type FeedbackList = z.infer<typeof listSchema>
export type FeedbackStatusFilter = 'NEW' | 'DONE' | 'ALL'

export type AdminResult<T> = { kind: 'ok'; value: T } | { kind: 'forbidden' } | { kind: 'signedOut' } | { kind: 'error' }

async function adminCall<T>(url: string, init: RequestInit, read: (res: Response) => Promise<T>): Promise<AdminResult<T>> {
  try {
    const res = await accountRequest(url, init)
    if (!res) return { kind: 'signedOut' }
    if (res.status === 403) return { kind: 'forbidden' }
    if (!res.ok) return { kind: 'error' }
    return { kind: 'ok', value: await read(res) }
  } catch {
    return { kind: 'error' }
  }
}

const ADMIN_URL = `${API_URL}/api/admin/feedback`

export function fetchFeedback(status: FeedbackStatusFilter): Promise<AdminResult<FeedbackList>> {
  return adminCall(`${ADMIN_URL}?status=${status}`, {}, async (res) => listSchema.parse(await res.json()))
}

export function setFeedbackStatus(id: string, status: 'NEW' | 'DONE'): Promise<AdminResult<null>> {
  return adminCall(
    `${ADMIN_URL}/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify({ status }) },
    async () => null
  )
}

export function deleteFeedback(id: string): Promise<AdminResult<null>> {
  return adminCall(`${ADMIN_URL}/${encodeURIComponent(id)}`, { method: 'DELETE' }, async () => null)
}
