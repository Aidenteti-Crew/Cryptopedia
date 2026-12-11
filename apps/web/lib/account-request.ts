import { authHeaders, getAccessToken, tryRefresh } from './auth'

/**
 * 로그인한 회원으로 API 를 부른다. 토큰이 만료됐으면 한 번 갱신해서 다시 보낸다.
 * 로그인돼 있지 않으면(토큰 없음 · 갱신 실패) null — 로그인 화면으로 보내지는 않는다 (화면이 알아서 안내한다).
 */
export async function accountRequest(url: string, init: RequestInit = {}): Promise<Response | null> {
  if (!getAccessToken()) return null
  const send = () =>
    fetch(url, {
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
