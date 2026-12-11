import { z } from 'zod'

import { accountRequest } from './account-request'
import { API_URL } from './auth'

/* 회원의 행사 제안 (12/12) — 링크 하나만 보낸다. 관리자(/admin/events)가 승인하면 달력에, 거부하면 삭제.
   API: apps/api/src/modules/event_suggestion */

export type SuggestResult =
  | { ok: true }
  | { ok: false; reason: 'signedOut' | 'invalid' | 'alreadyListed' | 'alreadySuggested' | 'tooMany' | 'error' }

/** 화면에서 먼저 거르는 링크 모양 — 서버도 같은 규칙으로 다시 검사한다 */
export function isSuggestableUrl(value: string): boolean {
  try {
    const url = new URL(value.trim())
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password
  } catch {
    return false
  }
}

export const SUGGEST_MESSAGES: Record<Exclude<SuggestResult, { ok: true }>['reason'], string> = {
  signedOut: '로그인이 풀렸어요. 다시 로그인한 뒤 제안해 주세요.',
  invalid: 'http:// 나 https:// 로 시작하는 행사 페이지 링크를 넣어 주세요.',
  alreadyListed: '이미 달력에 있는 행사예요.',
  alreadySuggested: '누군가 이미 제안한 링크예요. 확인되면 달력에 올라가요.',
  tooMany: '확인을 기다리는 제안이 많아요. 먼저 보낸 제안이 처리된 뒤 다시 보내 주세요.',
  error: '보내지 못했어요. 잠시 뒤 다시 해 주세요.',
}

const CONFLICTS: Record<string, SuggestResult> = {
  ALREADY_LISTED: { ok: false, reason: 'alreadyListed' },
  ALREADY_SUGGESTED: { ok: false, reason: 'alreadySuggested' },
  TOO_MANY_PENDING: { ok: false, reason: 'tooMany' },
}

export async function suggestEvent(url: string): Promise<SuggestResult> {
  if (!isSuggestableUrl(url)) return { ok: false, reason: 'invalid' }
  try {
    const res = await accountRequest(`${API_URL}/api/event-suggestions`, {
      method: 'POST',
      body: JSON.stringify({ url: url.trim() }),
    })
    if (!res) return { ok: false, reason: 'signedOut' }
    if (res.ok) return { ok: true }
    if (res.status === 400) return { ok: false, reason: 'invalid' }
    if (res.status === 409) {
      const body = (await res.json().catch(() => null)) as { code?: string } | null
      return CONFLICTS[body?.code ?? ''] ?? { ok: false, reason: 'alreadySuggested' }
    }
    return { ok: false, reason: 'error' }
  } catch {
    return { ok: false, reason: 'error' }
  }
}

/* ── 관리자 ── */

export const EVENT_CHAIN_CHOICES = [
  { id: 'web3-kr', label: '국내 Web3' },
  { id: 'avalanche', label: 'Avalanche' },
  { id: 'ethereum', label: 'Ethereum' },
  { id: 'solana', label: 'Solana' },
] as const

export type EventChainChoice = (typeof EVENT_CHAIN_CHOICES)[number]['id']

const pendingSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      url: z.string(),
      createdAt: z.string(),
      // 이름, 없으면 가린 이메일 — 이메일 원문은 API 가 내보내지 않는다
      suggestedBy: z.string().catch('알 수 없음'),
      memberApproved: z.number().int().nonnegative().catch(0),
      memberPending: z.number().int().nonnegative().catch(0),
    })
  ),
})

export type PendingSuggestion = z.infer<typeof pendingSchema>['items'][number]

export type AdminResult<T> = { kind: 'ok'; value: T } | { kind: 'forbidden' } | { kind: 'signedOut' } | { kind: 'error' }

const ADMIN_URL = `${API_URL}/api/admin/event-suggestions`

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

export function fetchPendingSuggestions(): Promise<AdminResult<PendingSuggestion[]>> {
  return adminCall(ADMIN_URL, {}, async (res) => pendingSchema.parse(await res.json()).items)
}

export interface ApprovalForm {
  title: string
  summary: string
  /** <input type="datetime-local"> 값 (한국시간) */
  startsLocal: string
  endsLocal: string
  allDay: boolean
  isOnline: boolean
  venueName: string
  city: string
  /** 두 글자 나라 코드 (KR) — 비우면 국내 Web3 행사만 KR 로 */
  country: string
  organizer: string
  chain: EventChainChoice
}

/** datetime-local(한국시간) → ISO(+09:00). 날짜만 있으면 그날 00:00 */
export function seoulIso(local: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/.exec(local.trim())
  if (!match) return null
  return `${match[1]}T${match[2] ?? '00:00'}:00+09:00`
}

/** 승인 폼 → API 본문. 제목 · 시작 일시가 없으면 null (보낼 수 없다) */
export function approvalBody(form: ApprovalForm): Record<string, unknown> | null {
  const title = form.title.trim()
  const startsAt = seoulIso(form.allDay ? form.startsLocal.slice(0, 10) : form.startsLocal)
  if (!title || !startsAt) return null
  const endsAt = form.endsLocal ? seoulIso(form.allDay ? form.endsLocal.slice(0, 10) : form.endsLocal) : null
  const text = (value: string) => value.trim() || null
  return {
    title,
    summary: text(form.summary),
    startsAt,
    endsAt,
    allDay: form.allDay,
    timezone: 'Asia/Seoul',
    isOnline: form.isOnline,
    venueName: form.isOnline ? null : text(form.venueName),
    city: form.isOnline ? null : text(form.city),
    country: form.isOnline
      ? null
      : /^[A-Za-z]{2}$/.test(form.country.trim())
        ? form.country.trim().toUpperCase()
        : form.chain === 'web3-kr'
          ? 'KR'
          : null,
    organizer: text(form.organizer),
    chain: form.chain,
  }
}

/* ── 링크에서 불러온 값 (API 가 안전하게 열어 읽는다) ── */

const prefillSchema = z.object({
  title: z.string().nullable(),
  summary: z.string().nullable(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  isOnline: z.boolean().nullable(),
  venueName: z.string().nullable(),
  city: z.string().nullable(),
  country: z.string().nullable(),
  organizer: z.string().nullable(),
  source: z.enum(['json-ld', 'meta', 'none']),
})

const previewSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), finalUrl: z.string(), prefill: prefillSchema }),
  z.object({ ok: z.literal(false), reason: z.string() }),
])

export type EventPrefill = z.infer<typeof prefillSchema>
export type SuggestionPreview = z.infer<typeof previewSchema>

export const PREVIEW_FAILURES: Record<string, string> = {
  BLOCKED_ADDRESS: '내부망·사설 주소라 열지 않았어요. 링크를 직접 확인해 주세요.',
  INVALID_URL: '열 수 없는 링크 모양이에요.',
  DNS_FAILED: '주소를 찾지 못했어요. 링크가 맞는지 확인해 주세요.',
  TOO_MANY_REDIRECTS: '다른 주소로 너무 많이 넘어가서 멈췄어요.',
  NOT_HTML: '웹 페이지가 아니에요 (파일 등).',
  TOO_LARGE: '페이지가 너무 커요.',
  HTTP_ERROR: '페이지가 열리지 않아요 (없는 페이지이거나 막혀 있어요).',
  TIMEOUT: '페이지가 너무 늦게 응답해요.',
  FETCH_FAILED: '페이지를 읽지 못했어요.',
}

export function fetchSuggestionPreview(id: string): Promise<AdminResult<SuggestionPreview>> {
  return adminCall(`${ADMIN_URL}/${encodeURIComponent(id)}/preview`, {}, async (res) =>
    previewSchema.parse(await res.json())
  )
}

const seoulLocal = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

/** ISO 시각 → datetime-local 값(한국시간). 날짜만 있으면 그대로(종일) */
export function toSeoulLocal(iso: string | null): { local: string; dateOnly: boolean } | null {
  if (!iso) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return { local: iso, dateOnly: true }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return { local: seoulLocal.format(date).replace(' ', 'T'), dateOnly: false }
}

/** 제목 · 소개 · 주최에 체인 이름이 있으면 그 체인, 없으면 국내 Web3 */
export function guessChain(text: string): EventChainChoice {
  if (/\bsolana\b|솔라나/i.test(text)) return 'solana'
  if (/\bethereum\b|\beth[a-z]*(seoul|korea|global)\b|이더리움/i.test(text)) return 'ethereum'
  if (/\bavalanche\b|\bavax\b|\bteam1\b|아발란체/i.test(text)) return 'avalanche'
  return 'web3-kr'
}

/** 불러온 값을 폼에 채운다 — 관리자가 이미 입력한 칸은 덮지 않는다 */
export function applyPrefill(form: ApprovalForm, prefill: EventPrefill): ApprovalForm {
  const start = toSeoulLocal(prefill.startsAt)
  const end = toSeoulLocal(prefill.endsAt)
  const keep = (current: string, next: string | null | undefined) => current || next || ''
  const untouched = form.title === '' && form.startsLocal === ''
  return {
    ...form,
    title: keep(form.title, prefill.title),
    summary: keep(form.summary, prefill.summary),
    startsLocal: keep(form.startsLocal, start?.local),
    endsLocal: keep(form.endsLocal, end?.local),
    allDay: form.startsLocal ? form.allDay : (start?.dateOnly ?? form.allDay),
    isOnline: prefill.isOnline ?? form.isOnline,
    venueName: keep(form.venueName, prefill.venueName),
    city: keep(form.city, prefill.city),
    country: keep(form.country, prefill.country),
    organizer: keep(form.organizer, prefill.organizer),
    chain: untouched
      ? guessChain([prefill.title, prefill.summary, prefill.organizer].filter(Boolean).join(' '))
      : form.chain,
  }
}

export function approveSuggestion(id: string, body: Record<string, unknown>): Promise<AdminResult<string>> {
  return adminCall(
    `${ADMIN_URL}/${encodeURIComponent(id)}/approve`,
    { method: 'POST', body: JSON.stringify(body) },
    async (res) => ((await res.json()) as { eventId: string }).eventId
  )
}

export function rejectSuggestion(id: string): Promise<AdminResult<null>> {
  return adminCall(`${ADMIN_URL}/${encodeURIComponent(id)}`, { method: 'DELETE' }, async () => null)
}
