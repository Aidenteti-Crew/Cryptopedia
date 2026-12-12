import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { createCryptopediaRepository } from './cryptopedia-data'
import { createSnapshotFetch, snapshotFileFor } from './cryptopedia-live-snapshot'

// 브라우저 대신 public/ 아래 파일을 그대로 돌려주는 fetch
const publicFetch = (async (input: string) => {
  const file = new URL(`../public${input}`, import.meta.url)
  return Response.json(JSON.parse(readFileSync(file, 'utf8')))
}) as typeof fetch

test('API requests map to the checked-in snapshot files', () => {
  assert.equal(
    snapshotFileFor('/api/ecosystem/projects?chain=avalanche&limit=500'),
    'avalanche/ecosystem-projects.json'
  )
  assert.equal(
    snapshotFileFor('/api/ecosystem/macro?chain=avalanche&limit=4'),
    'avalanche/ecosystem-macro.json'
  )
  assert.equal(
    snapshotFileFor('/api/events?scope=avalanche&status=past&limit=100'),
    'avalanche/events-past.json'
  )
  assert.equal(
    snapshotFileFor('/api/ecosystem/updates?chain=solana&sort=latest&limit=100'),
    'solana/ecosystem-updates.json'
  )
  assert.equal(snapshotFileFor('/api/ecosystem/updates?chain=..%2F..%2Fsecret'), null)
  assert.equal(snapshotFileFor('/cryptopedia/hub.json'), null)
})

test('without an API server every LIVE screen loads from the snapshot', async () => {
  const repository = createCryptopediaRepository(createSnapshotFetch(publicFetch), '')
  assert.ok((await repository.getEcosystemProjects('avalanche')).items.length > 0)
  assert.ok((await repository.getMacroArticles('avalanche')).length > 0)
  assert.ok((await repository.getUpdates('avalanche')).length > 0)
  assert.ok((await repository.getEvents('avalanche')).items.length > 0)
  assert.ok((await repository.getEvents('avalanche', 'past')).items.length > 0)
  const home = await repository.getEcosystem('avalanche')
  // 홈은 소식마다 limit=4 만큼만 받는다
  assert.ok(home.latest.length > 0 && home.latest.length <= 12)
})

test('Ethereum and Solana have their own snapshot with release updates', async () => {
  const repository = createCryptopediaRepository(createSnapshotFetch(publicFetch), '')
  // 다른 체인의 소식이 섞이지 않는다 — 소스(sources.yaml)로 확인
  // 릴리스 + 개선 제안(EIP · ERC · SIMD, 12/12) + 공식 블로그·X 에서 나온 기술 소식
  const sources: Record<string, RegExp> = {
    ethereum:
      /^((Geth|Lighthouse) Releases|Ethereum Improvement Proposals|Ethereum Request for Comments|Ethereum Foundation (Blog|X)|Ethereum X)$/,
    solana: /^((Agave|Firedancer|Anchor) Releases|Solana Improvement Documents|Solana X|Superteam Korea X)$/,
  }
  for (const [chain, from] of Object.entries(sources)) {
    const updates = await repository.getUpdates(chain)
    assert.ok(updates.length > 0, chain)
    const raw = JSON.parse(
      readFileSync(new URL(`../public/cryptopedia/live/${chain}/ecosystem-updates.json`, import.meta.url), 'utf8')
    ) as { items: { sourceName: string }[] }
    for (const item of raw.items) assert.match(item.sourceName, from, chain)
  }
})
