import assert from 'node:assert/strict'
import test from 'node:test'

import { setStudyChecks } from './actions'
import { parseAccountLearner } from './account-store'
import { MAX_PATHS, mergeLearner } from './merge'
import {
  LEARNER_STORAGE_KEY,
  createLocalLearnerStore,
  emptyLearnerState,
  type LearnerPath,
  type LearnerState,
} from './store'

const learner = (patch: Partial<LearnerState> = {}): LearnerState => ({
  ...emptyLearnerState(),
  ...patch,
})

const path = (id: string, name = id): LearnerPath => ({
  id,
  name,
  mode: 'track',
  role: 'junior',
  chainId: 'avalanche',
  goal: null,
  createdAt: '2026-12-01T00:00:00.000Z',
})

/* localStorage 처럼 key(i) · length 까지 흉내 낸다 */
function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
    key: (index: number) => [...items.keys()][index] ?? null,
    get length() {
      return items.size
    },
    items,
  }
}

test('with no account record the browser record moves as is, unless it is empty', () => {
  const local = learner({ paths: [path('p1')], activePathId: 'p1' })
  assert.deepEqual(mergeLearner(null, local), { merged: local, changed: true })
  assert.deepEqual(mergeLearner(null, emptyLearnerState()).changed, false)
})

test('progress keeps the later record of the same concept', () => {
  const account = learner({
    progress: {
      a: { status: 'done', at: '2026-12-05T00:00:00.000Z' },
      b: { status: 'known', at: '2026-12-01T00:00:00.000Z' },
    },
  })
  const local = learner({
    progress: {
      a: { status: 'todo', at: '2026-12-01T00:00:00.000Z' },
      b: { status: 'todo', at: '2026-12-08T00:00:00.000Z' },
      c: { status: 'done', at: '2026-12-02T00:00:00.000Z' },
    },
  })
  const { merged, changed } = mergeLearner(account, local)
  assert.equal(changed, true)
  assert.deepEqual(merged.progress, {
    a: { status: 'done', at: '2026-12-05T00:00:00.000Z' },
    b: { status: 'todo', at: '2026-12-08T00:00:00.000Z' },
    c: { status: 'done', at: '2026-12-02T00:00:00.000Z' },
  })
})

test('paths are joined by id with the account first, and the active path stays valid', () => {
  const account = learner({ paths: [path('p1', '계정')], activePathId: null })
  const local = learner({ paths: [path('p1', '브라우저'), path('p2')], activePathId: 'p2' })
  const { merged } = mergeLearner(account, local)
  assert.deepEqual(
    merged.paths.map((item) => [item.id, item.name]),
    [
      ['p1', '계정'],
      ['p2', 'p2'],
    ]
  )
  assert.equal(merged.activePathId, 'p2')

  const many = learner({ paths: Array.from({ length: MAX_PATHS + 5 }, (_, i) => path(`l${i}`)) })
  assert.equal(mergeLearner(learner(), many).merged.paths.length, MAX_PATHS)
})

test('role and experience from the account win; the browser fills them only when empty', () => {
  const local = learner({ profile: { role: 'bd', experience: ['wallet'] } })
  assert.deepEqual(
    mergeLearner(learner({ profile: { role: 'senior', experience: [] } }), local).merged.profile,
    { role: 'senior', experience: [] }
  )
  assert.deepEqual(mergeLearner(learner(), local).merged.profile, local.profile)
})

test('case checks are joined and an unchanged account needs no save', () => {
  const account = learner({ studies: { a: [0, 2] }, ui: { onboardingDismissed: true } })
  const { merged } = mergeLearner(account, learner({ studies: { a: [1, 2], b: [0] } }))
  assert.deepEqual(merged.studies, { a: [0, 1, 2], b: [0] })
  assert.equal(merged.ui.onboardingDismissed, true)
  assert.equal(mergeLearner(account, learner()).changed, false)
})

test('case checks are set as a sorted list and an empty list removes the case', () => {
  const state = setStudyChecks(learner(), 'case-a', [2, 0, 2])
  assert.deepEqual(state.studies, { 'case-a': [0, 2] })
  assert.deepEqual(setStudyChecks(state, 'case-a', []).studies, {})
})

test('the local store brings in old per-case check records and clears everything it owns', async () => {
  const storage = memoryStorage({
    'cryptopedia-study:case-a': JSON.stringify([2, 0, 'x', -1, 2]),
    'cryptopedia-study:case-b': '{broken',
    'cryptopedia-study:case-c': JSON.stringify([1]),
    [LEARNER_STORAGE_KEY]: JSON.stringify(learner({ studies: { 'case-c': [0] } })),
    accessToken: 'keep-me',
  })
  const store = createLocalLearnerStore(storage)
  const loaded = await store.load()
  // 이미 studies 에 있는 케이스(case-c)는 예전 기록으로 덮지 않는다
  assert.deepEqual(loaded.studies, { 'case-a': [0, 2], 'case-c': [0] })

  store.clear()
  assert.deepEqual([...storage.items.keys()], ['accessToken'])
  assert.deepEqual(await store.load(), emptyLearnerState())
})

test('an old browser record without case checks still loads', async () => {
  const { studies: _, ...old } = learner({ paths: [path('p1')], activePathId: 'p1' })
  const storage = memoryStorage({ [LEARNER_STORAGE_KEY]: JSON.stringify(old) })
  const loaded = await createLocalLearnerStore(storage).load()
  assert.equal(loaded.paths.length, 1)
  assert.deepEqual(loaded.studies, {})
})

test('the account response is read as saved, empty or unreadable', () => {
  const saved = learner({ paths: [path('p1')], activePathId: 'p1' })
  assert.deepEqual(parseAccountLearner({ state: saved, updatedAt: null }), saved)
  assert.equal(parseAccountLearner({ state: null, updatedAt: null }), null)
  assert.equal(parseAccountLearner({ nope: true }), undefined)
  assert.deepEqual(parseAccountLearner({ state: { version: 9 } }), emptyLearnerState())
})
