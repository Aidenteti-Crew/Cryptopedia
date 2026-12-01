'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { z } from 'zod'

import { API_URL, authHeaders, getAccessToken, tryRefresh } from './auth'
import {
  careerProfileSchema,
  countCheckedConditions,
  emptyCareerProfile,
  loadCareerProfile,
  loadMyCareerProfile,
  loadStarred,
  saveCareerProfile,
  saveMyCareerProfile,
  saveStarred,
  type CareerProfile,
} from './careers'

/* 채용 화면의 저장값 — 별표 공고 · 채용 목록 왼쪽 조건 · 마이 페이지 기본 조건 (11/18 회의).
   로그인하면 계정(GET/PUT /api/me/career-prefs)에, 로그인 전에는 지금처럼 이 브라우저(localStorage)에 둔다.
   처음 로그인해 계정을 읽을 때 브라우저에 있던 것을 계정으로 옮긴다:
   별표는 합치고, 조건은 계정에 없을 때만 올린다 — 다른 기기에서 정해 둔 조건을 덮어쓰지 않는다.
   옮긴 뒤에는 브라우저 저장분을 지운다 — 로그아웃 뒤 다른 계정으로 들어갔을 때 섞여 들어가지 않게. */

export interface CareerPrefs {
  starredJobIds: string[]
  searchProfile: CareerProfile | null
  defaultProfile: CareerProfile | null
}

export type CareerPrefsPatch = Partial<CareerPrefs>

/** 저장 위치 — 'loading' 은 계정을 확인하는 동안 */
export type CareerPrefsPlace = 'loading' | 'account' | 'browser'

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const emptyPrefs = (): CareerPrefs => ({ starredJobIds: [], searchProfile: null, defaultProfile: null })

/** 고른 게 없는 조건은 null 로 — 저장값에 빈 조건을 남기지 않는다 */
const meaningful = (profile: CareerProfile | null) =>
  profile && countCheckedConditions(profile) ? profile : null

/* ── 계정 응답 읽기 — 깨진 조건은 버리고 나머지는 쓴다 ── */

const looseProfile = z.unknown().transform((value) => {
  const parsed = careerProfileSchema.safeParse(value)
  return parsed.success ? meaningful(parsed.data) : null
})

const accountPrefsSchema = z.object({
  starredJobIds: z.array(z.string()).catch([]),
  searchProfile: looseProfile,
  defaultProfile: looseProfile,
})

export function parseAccountPrefs(body: unknown): CareerPrefs | null {
  const parsed = accountPrefsSchema.safeParse(body)
  if (!parsed.success) return null
  return { ...parsed.data, starredJobIds: [...new Set(parsed.data.starredJobIds)] }
}

/* ── 브라우저 저장분을 계정으로 옮기기 ── */

/** 합친 결과와, 계정에 보내야 할 항목(없으면 null) */
export function mergeIntoAccount(
  account: CareerPrefs,
  local: CareerPrefs
): { merged: CareerPrefs; patch: CareerPrefsPatch | null } {
  const added = local.starredJobIds.filter((id) => !account.starredJobIds.includes(id))
  const merged: CareerPrefs = {
    starredJobIds: [...account.starredJobIds, ...added],
    searchProfile: account.searchProfile ?? meaningful(local.searchProfile),
    defaultProfile: account.defaultProfile ?? meaningful(local.defaultProfile),
  }
  const patch: CareerPrefsPatch = {}
  if (added.length) patch.starredJobIds = merged.starredJobIds
  if (!account.searchProfile && merged.searchProfile) patch.searchProfile = merged.searchProfile
  if (!account.defaultProfile && merged.defaultProfile) patch.defaultProfile = merged.defaultProfile
  return { merged, patch: Object.keys(patch).length ? patch : null }
}

/* ── 브라우저 저장 — 기존 localStorage 키를 그대로 쓴다 ── */

export function loadBrowserPrefs(storage?: KeyValueStorage | null): CareerPrefs {
  return {
    starredJobIds: loadStarred(storage ?? undefined),
    searchProfile: meaningful(loadCareerProfile(storage ?? undefined)),
    defaultProfile: loadMyCareerProfile(storage ?? undefined),
  }
}

/** 보낸 항목만 저장. 저장하지 못한 항목이 있으면 false */
export function saveBrowserPrefs(patch: CareerPrefsPatch, storage?: KeyValueStorage | null): boolean {
  const target = storage ?? undefined
  let ok = true
  if (patch.starredJobIds !== undefined) saveStarred(patch.starredJobIds, target)
  if (patch.searchProfile !== undefined)
    ok = saveCareerProfile(meaningful(patch.searchProfile), target) && ok
  if (patch.defaultProfile !== undefined)
    ok = saveMyCareerProfile(patch.defaultProfile ?? emptyCareerProfile(), target) && ok
  return ok
}

export function clearBrowserPrefs(storage?: KeyValueStorage | null) {
  saveBrowserPrefs({ starredJobIds: [], searchProfile: null, defaultProfile: null }, storage)
}

/* ── 계정 API ── */

const PREFS_URL = `${API_URL}/api/me/career-prefs`

/** 로그인돼 있지 않으면(토큰 없음 · 갱신 실패) null. 로그인 화면으로 보내지는 않는다 — 채용은 로그인 없이도 본다 */
async function accountRequest(init: RequestInit = {}): Promise<Response | null> {
  if (!getAccessToken()) return null
  const send = () =>
    fetch(PREFS_URL, {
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

export type AccountResult<T> = { kind: 'ok'; value: T } | { kind: 'signedOut' } | { kind: 'error' }

export async function fetchAccountPrefs(): Promise<AccountResult<CareerPrefs>> {
  try {
    const res = await accountRequest()
    if (!res) return { kind: 'signedOut' }
    if (!res.ok) return { kind: 'error' }
    const prefs = parseAccountPrefs(await res.json())
    return prefs ? { kind: 'ok', value: prefs } : { kind: 'error' }
  } catch {
    return { kind: 'error' }
  }
}

export async function putAccountPrefs(patch: CareerPrefsPatch): Promise<AccountResult<CareerPrefs>> {
  try {
    const res = await accountRequest({ method: 'PUT', body: JSON.stringify(patch) })
    if (!res) return { kind: 'signedOut' }
    if (!res.ok) return { kind: 'error' }
    const prefs = parseAccountPrefs(await res.json())
    return prefs ? { kind: 'ok', value: prefs } : { kind: 'error' }
  } catch {
    return { kind: 'error' }
  }
}

/* ── 화면에서 쓰는 훅 ── */

/**
 * 채용 저장값. 서버 렌더와 첫 화면은 빈 값으로 그리고, 브라우저 · 계정을 읽은 뒤 바꾼다.
 * update 는 화면을 바로 바꾸고 저장 결과(true = 저장됨)를 돌려준다. 계정 저장은 순서대로 하나씩 보낸다.
 */
export function useCareerPrefs() {
  const [prefs, setPrefs] = useState<CareerPrefs>(emptyPrefs)
  const [place, setPlace] = useState<CareerPrefsPlace>('loading')
  const placeRef = useRef<CareerPrefsPlace>('loading')
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const moveTo = (next: CareerPrefsPlace) => {
    placeRef.current = next
    setPlace(next)
  }

  useEffect(() => {
    let alive = true
    const local = loadBrowserPrefs()
    setPrefs(local)
    if (!getAccessToken()) {
      moveTo('browser')
      return
    }
    void (async () => {
      const account = await fetchAccountPrefs()
      if (!alive) return
      if (account.kind !== 'ok') {
        // 로그아웃됐거나 계정을 못 읽으면 브라우저 저장으로 계속 — 브라우저 저장분은 지우지 않는다
        moveTo('browser')
        return
      }
      const { merged, patch } = mergeIntoAccount(account.value, local)
      setPrefs(merged)
      moveTo('account')
      const moved = patch ? await putAccountPrefs(patch) : null
      if (!patch || moved?.kind === 'ok') clearBrowserPrefs()
    })()
    return () => {
      alive = false
    }
  }, [])

  const update = useCallback((patch: CareerPrefsPatch): Promise<boolean> => {
    setPrefs((current) => ({ ...current, ...patch }))
    if (placeRef.current !== 'account') return Promise.resolve(saveBrowserPrefs(patch))
    const job = queue.current.then(async () => {
      const result = await putAccountPrefs(patch)
      if (result.kind === 'ok') return true
      if (result.kind === 'signedOut') {
        // 다른 탭에서 로그아웃한 경우 — 이번 것은 브라우저에 남긴다
        moveTo('browser')
        return saveBrowserPrefs(patch)
      }
      return false
    })
    queue.current = job.catch(() => undefined)
    return job
  }, [])

  return { prefs, place, update }
}
