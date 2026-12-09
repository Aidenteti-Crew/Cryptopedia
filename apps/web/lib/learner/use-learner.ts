'use client'

import { useEffect, useSyncExternalStore } from 'react'

import { getAccessToken } from '@/lib/auth'

import { fetchAccountLearner, putAccountLearner } from './account-store'
import { mergeLearner } from './merge'
import { createLocalLearnerStore, type LearnerState } from './store'

/* 화면들이 함께 쓰는 학습자 기록 — 홈 카드 · 설문 · 내 경로 · 개념 상세 · 케이스가 같은 상태를 본다.
   저장 위치: 로그인 전에는 이 브라우저(localStorage), 로그인하면 계정(GET/PUT /api/me/learner).
   처음 로그인해 계정을 읽을 때 브라우저 기록을 계정 기록과 합치고(merge.ts), 계정에 저장되면 브라우저 기록을 지운다.
   계정을 읽지 못하면 브라우저 저장으로 계속 동작한다. 로그인 · 로그아웃(auth:changed)마다 다시 읽는다.
   서버 렌더와 첫 화면에서는 state 가 null(아직 안 읽음) — 기록에 따라 달라지는 부분은 그 뒤에 그린다. */

export type LearnerPlace = 'loading' | 'browser' | 'account'

interface Snapshot {
  state: LearnerState | null
  /** 마지막 저장이 실패했으면 false — 저장할 수 없다는 안내를 보인다 */
  persisted: boolean
  place: LearnerPlace
}

let snapshot: Snapshot = { state: null, persisted: true, place: 'loading' }
let loading: Promise<void> | null = null
/** 로그인 상태가 바뀔 때마다 늘린다 — 늦게 도착한 예전 읽기 결과를 버리려고 */
let generation = 0
let listening = false
const listeners = new Set<() => void>()
const SERVER_SNAPSHOT: Snapshot = { state: null, persisted: true, place: 'loading' }

/* 계정 저장 — 전체 상태를 보내므로 밀린 것 중 마지막 하나만 보내면 된다 */
let pending: LearnerState | null = null
let sending = false

function emit(next: Snapshot) {
  snapshot = next
  listeners.forEach((listener) => listener())
}

async function load() {
  const current = ++generation
  const browser = createLocalLearnerStore()
  const local = await browser.load()
  if (current !== generation) return
  if (!getAccessToken()) {
    emit({ state: local, persisted: true, place: 'browser' })
    return
  }
  const account = await fetchAccountLearner()
  if (current !== generation) return
  if (account.kind !== 'ok') {
    // 로그아웃됐거나 계정을 못 읽으면 브라우저 저장으로 계속 — 브라우저 기록은 지우지 않는다
    emit({ state: local, persisted: true, place: 'browser' })
    return
  }
  const { merged, changed } = mergeLearner(account.value, local)
  emit({ state: merged, persisted: true, place: 'account' })
  if (!changed) {
    browser.clear()
    return
  }
  const moved = await putAccountLearner(merged)
  if (current !== generation) return
  if (moved.kind === 'ok') browser.clear()
  else emit({ ...snapshot, persisted: false })
}

function reload() {
  loading = load()
}

function onStorage(event: StorageEvent) {
  if (event.key === null || event.key === 'accessToken') reload()
}

function ensureLoaded() {
  if (!listening && typeof window !== 'undefined') {
    listening = true
    window.addEventListener('auth:changed', reload)
    window.addEventListener('storage', onStorage)
  }
  if (!loading) reload()
}

async function flushAccount() {
  if (sending) return
  sending = true
  try {
    while (pending) {
      const state = pending
      pending = null
      const result = await putAccountLearner(state)
      if (result.kind === 'signedOut') {
        // 다른 탭에서 로그아웃한 경우 — 이번 것은 브라우저에 남긴다
        const persisted = await createLocalLearnerStore().save(pending ?? state)
        pending = null
        emit({ ...snapshot, persisted, place: 'browser' })
        return
      }
      const persisted = result.kind === 'ok'
      if (persisted !== snapshot.persisted) emit({ ...snapshot, persisted })
    }
  } finally {
    sending = false
  }
}

export function updateLearner(change: (state: LearnerState) => LearnerState) {
  if (!snapshot.state) return
  const state = change(snapshot.state)
  if (state === snapshot.state) return
  emit({ ...snapshot, state })
  if (snapshot.place === 'account') {
    pending = state
    void flushAccount()
    return
  }
  void createLocalLearnerStore()
    .save(state)
    .then((persisted) => {
      if (persisted !== snapshot.persisted) emit({ ...snapshot, persisted })
    })
}

export function useLearner(): Snapshot {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => snapshot,
    () => SERVER_SNAPSHOT
  )
  useEffect(ensureLoaded, [])
  return current
}

/* 같은 브라우저 안에서 겹치지 않는 경로 id */
export function newPathId() {
  return `path-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}
