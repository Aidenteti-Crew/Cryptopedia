import { API_URL, authHeaders, getAccessToken, tryRefresh } from '@/lib/auth'

import { parseLearnerState, type LearnerState } from './store'

/* 계정 학습 기록 — GET/PUT /api/me/learner (apps/api/src/modules/learner).
   로그인돼 있지 않으면(토큰 없음 · 갱신 실패) signedOut. 로그인 화면으로 보내지는 않는다 — 학습은 로그인 없이도 한다. */

const LEARNER_URL = `${API_URL}/api/me/learner`

export type AccountResult<T> = { kind: 'ok'; value: T } | { kind: 'signedOut' } | { kind: 'error' }

type FetchLike = typeof fetch

async function accountRequest(fetchImpl: FetchLike, init: RequestInit = {}): Promise<Response | null> {
  if (!getAccessToken()) return null
  const send = () =>
    fetchImpl(LEARNER_URL, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      credentials: 'include',
    })
  let res = await send()
  if (res.status !== 401) return res
  if (!(await tryRefresh())) return null
  res = await send()
  return res.status === 401 ? null : res
}

/** 계정 응답 읽기 — 저장된 기록이 없으면 null, 깨진 기록은 빈 기록 */
export function parseAccountLearner(body: unknown): LearnerState | null | undefined {
  if (!body || typeof body !== 'object' || !('state' in body)) return undefined
  const { state } = body as { state: unknown }
  return state === null ? null : parseLearnerState(state)
}

async function readResult(res: Response | null): Promise<AccountResult<LearnerState | null>> {
  if (!res) return { kind: 'signedOut' }
  if (!res.ok) return { kind: 'error' }
  const state = parseAccountLearner(await res.json())
  return state === undefined ? { kind: 'error' } : { kind: 'ok', value: state }
}

export async function fetchAccountLearner(
  fetchImpl: FetchLike = fetch
): Promise<AccountResult<LearnerState | null>> {
  try {
    return await readResult(await accountRequest(fetchImpl))
  } catch {
    return { kind: 'error' }
  }
}

export async function putAccountLearner(
  state: LearnerState,
  fetchImpl: FetchLike = fetch
): Promise<AccountResult<LearnerState | null>> {
  try {
    return await readResult(
      await accountRequest(fetchImpl, { method: 'PUT', body: JSON.stringify({ state }) })
    )
  } catch {
    return { kind: 'error' }
  }
}
