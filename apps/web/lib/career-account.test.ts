import assert from 'node:assert/strict'
import test from 'node:test'

import {
  clearBrowserPrefs,
  loadBrowserPrefs,
  mergeIntoAccount,
  parseAccountPrefs,
  saveBrowserPrefs,
  type CareerPrefs,
} from './career-account'
import { emptyCareerProfile, type CareerProfile } from './careers'

const memoryStorage = () => {
  const memory = new Map<string, string>()
  return {
    memory,
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, value),
    removeItem: (key: string) => void memory.delete(key),
  }
}

const rust: CareerProfile = { ...emptyCareerProfile(), skills: ['Rust'] }
const solidity: CareerProfile = { ...emptyCareerProfile(), skills: ['Solidity'] }
const empty: CareerPrefs = { starredJobIds: [], searchProfile: null, defaultProfile: null }

test('처음 로그인: 계정이 비어 있으면 브라우저 것을 그대로 올린다', () => {
  const local: CareerPrefs = { starredJobIds: ['a', 'b'], searchProfile: rust, defaultProfile: solidity }
  const { merged, patch } = mergeIntoAccount(empty, local)
  assert.deepEqual(merged, local)
  assert.deepEqual(patch, local)
})

test('별표는 합치고 계정 순서를 앞에 둔다 · 겹치는 건 한 번만', () => {
  const account = { ...empty, starredJobIds: ['b', 'c'] }
  const { merged, patch } = mergeIntoAccount(account, { ...empty, starredJobIds: ['a', 'b'] })
  assert.deepEqual(merged.starredJobIds, ['b', 'c', 'a'])
  assert.deepEqual(patch, { starredJobIds: ['b', 'c', 'a'] })
})

test('조건은 계정에 있으면 덮어쓰지 않는다', () => {
  const account = { ...empty, searchProfile: solidity, defaultProfile: solidity }
  const { merged, patch } = mergeIntoAccount(account, { ...empty, searchProfile: rust, defaultProfile: rust })
  assert.deepEqual(merged.searchProfile, solidity)
  assert.deepEqual(merged.defaultProfile, solidity)
  assert.equal(patch, null)
})

test('브라우저에 새로 올릴 게 없으면 보낼 것도 없다', () => {
  const account = { ...empty, starredJobIds: ['a'] }
  assert.equal(mergeIntoAccount(account, { ...empty, starredJobIds: ['a'] }).patch, null)
  assert.equal(mergeIntoAccount(account, empty).patch, null)
})

test('빈 조건은 올리지 않는다', () => {
  const { merged, patch } = mergeIntoAccount(empty, { ...empty, searchProfile: emptyCareerProfile() })
  assert.equal(merged.searchProfile, null)
  assert.equal(patch, null)
})

test('계정 응답: 깨진 조건은 버리고 별표는 겹침 없이', () => {
  const prefs = parseAccountPrefs({
    starredJobIds: ['a', 'a', 'b'],
    searchProfile: { roles: ['not-a-role'], skills: [], workModes: [] },
    defaultProfile: rust,
    updatedAt: null,
  })
  assert.deepEqual(prefs, { starredJobIds: ['a', 'b'], searchProfile: null, defaultProfile: rust })
  assert.equal(parseAccountPrefs('nope'), null)
})

test('브라우저 저장 · 읽기 · 지우기는 기존 localStorage 키를 그대로 쓴다', () => {
  const storage = memoryStorage()
  assert.deepEqual(loadBrowserPrefs(storage), empty)
  assert.equal(saveBrowserPrefs({ starredJobIds: ['a'], searchProfile: rust, defaultProfile: solidity }, storage), true)
  assert.deepEqual(loadBrowserPrefs(storage), { starredJobIds: ['a'], searchProfile: rust, defaultProfile: solidity })
  assert.deepEqual(
    [...storage.memory.keys()].sort(),
    ['chainery-career-profile', 'chainery-career-starred', 'chainery-my-career-profile']
  )

  // 보낸 항목만 바뀐다
  saveBrowserPrefs({ searchProfile: null }, storage)
  assert.deepEqual(loadBrowserPrefs(storage), { starredJobIds: ['a'], searchProfile: null, defaultProfile: solidity })

  clearBrowserPrefs(storage)
  assert.deepEqual(loadBrowserPrefs(storage), empty)
  assert.equal(storage.memory.size, 0)
})
