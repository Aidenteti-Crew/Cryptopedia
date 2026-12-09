import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  CHAIN_FAMILIES,
  filterHubForChain,
  hubFileSchema,
  variantsForChain,
  type HubVariant,
} from './cryptopedia-hub'
import { hubFromOntology, hubRelations, hubScope, rootConceptIds } from './ontology-hub'
import { TRACKS, ROLE_IDS } from './learner/tracks'

const read = (name: string) =>
  JSON.parse(readFileSync(new URL(`../public/cryptopedia/${name}`, import.meta.url), 'utf8'))
const legacy = hubFileSchema.parse(read('hub.json'))
const ontology = read('ontology.json')
const hub = hubFromOntology(ontology, legacy)

test('the ontology becomes a valid hub with every ontology concept', () => {
  assert.equal(hub.concepts.length, ontology.concepts.length)
  assert.equal(hub.cases.length, legacy.cases.length)
  assert.equal(hub.skills.length, legacy.skills.length)
  assert.equal(hub.resources.length, legacy.resources.length)
  assert.deepEqual(hub.projects, legacy.projects)
  // 목록 순서는 hub.json 에서 정한 대로 (ontology.json 은 id 순으로 내보낸다)
  assert.deepEqual(hub.cases.map((c) => c.id), legacy.cases.map((c) => c.id))
  assert.deepEqual(hub.resources.map((r) => r.id), legacy.resources.map((r) => r.id))
  assert.deepEqual(hub.skills.map((s) => s.id), legacy.skills.map((s) => s.id))
  // 예시 업데이트 시나리오(isDemo)는 베타 화면에 넘기지 않는다
  assert.ok(legacy.updates.length > 0)
  assert.deepEqual(hub.updates, [])
})

test('concepts already in hub.json keep their learner text, sources and relation reasons', () => {
  for (const old of legacy.concepts) {
    const now = hub.concepts.find((item) => item.id === old.id)!
    for (const key of ['title', 'summary', 'lede', 'points', 'audience', 'sourceIds', 'body'] as const)
      assert.deepEqual(now[key], old[key], `${old.id}.${key}`)
    for (const relation of old.relations.filter((item) => item.reason)) {
      const kept = now.relations.find((item) => item.id === relation.id)
      if (kept) assert.equal(kept.reason, relation.reason, `${old.id} → ${relation.id}`)
    }
  }
})

test('relation directions follow the Cherry rule and parents come first', () => {
  const relations = [
    { fromId: 'a', toId: 'b', type: 'PREREQUISITE' as const }, // a 가 b 의 선행
    { fromId: 'b', toId: 'parent', type: 'SUBTOPIC' as const }, // b 는 parent 의 하위
    { fromId: 'parent', toId: 'root', type: 'SUBTOPIC' as const },
    { fromId: 'ext', toId: 'b', type: 'EXTENDS' as const }, // ext 는 b 를 확장
    { fromId: 'b', toId: 'z', type: 'RELATED' as const },
  ]
  const roots = rootConceptIds(relations, ['a', 'b', 'parent', 'root', 'ext', 'z'])
  assert.deepEqual([...roots].sort(), ['a', 'ext', 'root', 'z'].sort())
  assert.deepEqual(hubRelations('b', relations, roots), [
    { id: 'a', type: 'PREREQUISITE' },
    { id: 'parent', type: 'PREREQUISITE' },
    { id: 'ext', type: 'EXTENDS' },
    { id: 'z', type: 'RELATED' },
  ])
  // 최상위 장은 선행이 아니라 연결 개념
  assert.deepEqual(hubRelations('parent', relations, roots), [
    { id: 'b', type: 'SUBTOPIC' },
    { id: 'root', type: 'RELATED' },
  ])
  assert.deepEqual(hubRelations('ext', relations, roots), [{ id: 'b', type: 'PREREQUISITE' }])
  assert.deepEqual(hubRelations('z', relations, roots), [{ id: 'b', type: 'RELATED' }])
})

test('prerequisites in the real data have no cycles', () => {
  const pre = new Map(
    hub.concepts.map((c) => [c.id, c.relations.filter((r) => r.type === 'PREREQUISITE').map((r) => r.id)])
  )
  const state = new Map<string, 'visiting' | 'done'>()
  const visit = (id: string, trail: string[]) => {
    if (state.get(id) === 'done') return
    assert.notEqual(state.get(id), 'visiting', `cycle: ${[...trail, id].join(' > ')}`)
    state.set(id, 'visiting')
    for (const next of pre.get(id) ?? []) visit(next, [...trail, id])
    state.set(id, 'done')
  }
  for (const id of pre.keys()) visit(id, [])
})

test('scopes map to all chains, the EVM family, or the named chains', () => {
  const networks = ontology.networks
  assert.deepEqual(hubScope([], networks), { kind: 'BLOCKCHAIN', chainIds: [] })
  assert.deepEqual(hubScope(['evm'], networks), { kind: 'EVM', chainIds: [] })
  assert.deepEqual(hubScope(['avalanche'], networks), { kind: 'CHAIN', chainIds: ['avalanche'] })
  assert.deepEqual(hubScope(['svm'], networks), { kind: 'CHAIN', chainIds: ['solana'] })
})

test('chain families in the app match the ontology networks', () => {
  for (const network of ontology.networks.filter((item: { type: string }) => item.type === 'NETWORK'))
    assert.deepEqual(CHAIN_FAMILIES[network.key] ?? [], network.families, network.key)
})

test('each concept shows the most specific variant for the chain', () => {
  const v = (conceptId: string, network: string): HubVariant => ({
    conceptId,
    network,
    hasEquivalent: true,
    localName: null,
    summary: `${conceptId}@${network}`,
    description: null,
  })
  const variants = [v('a', 'evm'), v('a', 'avalanche'), v('b', 'evm'), v('c', 'solana')]
  assert.deepEqual(
    variantsForChain(variants, 'avalanche').map((item) => item.summary).sort(),
    ['a@avalanche', 'b@evm']
  )
  assert.deepEqual(
    variantsForChain(variants, 'ethereum').map((item) => item.summary).sort(),
    ['a@evm', 'b@evm']
  )
  assert.deepEqual(variantsForChain(variants, 'solana').map((item) => item.summary), ['c@solana'])
})

test('per chain: shared concepts everywhere, Avalanche-only concepts only on Avalanche', () => {
  const avalanche = filterHubForChain(hub, 'avalanche')
  const solana = filterHubForChain(hub, 'solana')
  const ethereum = filterHubForChain(hub, 'ethereum')
  assert.ok(avalanche.concepts.some((c) => c.id === 'concept-c-chain'))
  assert.ok(!solana.concepts.some((c) => c.id === 'concept-c-chain'))
  assert.ok(ethereum.concepts.some((c) => c.id === 'concept-evm'))
  assert.ok(!solana.concepts.some((c) => c.id === 'concept-evm'))
  assert.ok(solana.concepts.some((c) => c.id === 'concept-wallet'))
  assert.ok(solana.variants.every((item) => item.network === 'solana' || item.network === 'svm'))
})

test('every Avalanche track concept still exists after the switch', () => {
  const avalanche = filterHubForChain(hub, 'avalanche')
  const ids = new Set(avalanche.concepts.map((c) => c.id))
  for (const role of ROLE_IDS)
    for (const id of TRACKS[role].concepts) assert.ok(ids.has(id), `${role}: ${id}`)
})
