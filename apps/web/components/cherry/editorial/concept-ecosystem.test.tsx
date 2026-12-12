import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { filterHubForChain } from '@/lib/cryptopedia-hub'
import {
  PROJECT_CATEGORY_CONCEPTS,
  categoriesForConcept,
  isPrerelease,
  projectsForConcept,
  updatesForConcept,
} from '@/lib/concept-ecosystem'
import type { ContentEntry, EcosystemProject } from '@/lib/cryptopedia-types'
import { fullHub } from '@/lib/hub-test-data'

import { ConceptProjectsAside, ConceptRecentChanges } from './concept-ecosystem'

const snapshot = <T,>(chain: string, file: string): T[] =>
  JSON.parse(
    readFileSync(new URL(`../../../public/cryptopedia/live/${chain}/${file}`, import.meta.url), 'utf8')
  ).items

const project = (patch: Partial<EcosystemProject>): EcosystemProject => ({
  id: patch.name ?? 'p',
  key: patch.name ?? 'p',
  name: 'p',
  category: null,
  developer: null,
  websiteUrl: null,
  documentationUrl: null,
  description: null,
  chains: [],
  sourceUrl: null,
  importance: null,
  importanceReason: null,
  ...patch,
})

const update = (patch: Partial<ContentEntry>): ContentEntry => ({
  id: patch.title ?? 'u',
  title: 'u',
  summary: '요약',
  kind: 'UPDATE',
  ...patch,
})

test('every project category points at concepts every chain shows', () => {
  for (const chain of ['avalanche', 'ethereum', 'solana']) {
    const ids = new Set(filterHubForChain(fullHub(), chain).concepts.map((concept) => concept.id))
    for (const [category, concepts] of Object.entries(PROJECT_CATEGORY_CONCEPTS))
      for (const id of concepts) assert.ok(ids.has(id), `${chain}: ${category} → ${id}`)
  }
})

test('most Avalanche directory projects reach a concept through their category', () => {
  const projects = snapshot<EcosystemProject>('avalanche', 'ecosystem-projects.json')
  // 표의 카테고리 이름이 실제 디렉터리 이름과 같다 (오타로 아무 프로젝트도 안 붙는 일 방지).
  // Avalanche 는 Builder Hub 이름, Ethereum · Solana 는 DefiLlama 이름 — 어느 체인에든 있으면 된다
  const categories = new Set(
    ['avalanche', 'ethereum', 'solana'].flatMap((chain) =>
      snapshot<EcosystemProject>(chain, 'ecosystem-projects.json').map((item) => item.category)
    )
  )
  for (const category of Object.keys(PROJECT_CATEGORY_CONCEPTS))
    assert.ok(categories.has(category), category)
  const linked = projects.filter((item) => PROJECT_CATEGORY_CONCEPTS[item.category ?? ''])
  assert.ok(linked.length / projects.length > 0.7, `${linked.length} / ${projects.length}`)
})

test('Ethereum and Solana projects (DefiLlama) also reach concepts through their category', () => {
  for (const chain of ['ethereum', 'solana']) {
    const projects = snapshot<EcosystemProject>(chain, 'ecosystem-projects.json')
    assert.ok(projects.length >= 100, `${chain}: ${projects.length} projects`)
    const linked = projects.filter((item) => PROJECT_CATEGORY_CONCEPTS[item.category ?? ''])
    assert.ok(linked.length / projects.length > 0.5, `${chain}: ${linked.length} / ${projects.length}`)
  }
})

test('projects for a concept come by importance, then name', () => {
  const list = projectsForConcept(
    [
      project({ name: 'B', category: 'Oracles', importance: 3 }),
      project({ name: 'A', category: 'Data Feeds', importance: 3 }),
      project({ name: 'Top', category: 'VRF', importance: 5 }),
      project({ name: 'Wallet', category: 'Hardware Wallets', importance: 5 }),
      project({ name: 'KYC', category: 'KYC / Identity Verification', importance: 5 }),
    ],
    'concept-oracle'
  )
  assert.deepEqual(list.map((item) => item.name), ['Top', 'A', 'B'])
})

test('recent changes keep this concept only, newest first, without test releases', () => {
  assert.ok(isPrerelease({ version: 'v4.5.0-rc.1' }))
  assert.ok(isPrerelease({ version: 'v5.0.0-alpha.2', prerelease: null }))
  assert.ok(!isPrerelease({ version: 'v4.5.0' }))
  const list = updatesForConcept(
    [
      update({ title: 'old', version: 'v4.4.2', publishedAt: '2026-11-01T00:00:00Z', conceptIds: ['concept-node'] }),
      update({ title: 'new', version: 'v4.5.0', publishedAt: '2026-12-08T00:00:00Z', conceptIds: ['concept-validator', 'concept-node'] }),
      update({ title: 'rc', version: 'v4.5.0-rc.1', publishedAt: '2026-12-01T00:00:00Z', conceptIds: ['concept-node'] }),
      update({ title: 'other', publishedAt: '2026-12-09T00:00:00Z', conceptIds: ['concept-dev-framework'] }),
      update({ title: 'untagged', publishedAt: '2026-12-10T00:00:00Z' }),
    ],
    'concept-node'
  )
  assert.deepEqual(list.map((item) => item.title), ['new', 'old'])
})

test('recent changes show the newest with its summary and the rest as titles only', () => {
  const html = renderToStaticMarkup(
    <ConceptRecentChanges
      conceptId="concept-node"
      chainName="Solana"
      updates={[
        update({
          title: 'Agave v4.5.0 안정 버전 출시',
          summary: '최신 요약',
          version: 'v4.5.0',
          sourceName: 'Agave Releases',
          sourceUrl: 'https://github.com/anza-xyz/agave/releases/tag/v4.5.0',
          publishedAt: '2026-12-08T22:58:30.000Z',
          conceptIds: ['concept-node'],
        }),
        ...['b', 'c', 'd'].map((name, index) =>
          update({ title: `older ${name}`, summary: `요약 ${name}`, publishedAt: `2026-11-0${index + 1}T00:00:00Z`, conceptIds: ['concept-node'] })
        ),
      ]}
    />
  )
  assert.match(html, /지금 Solana에서 이 개념의 변화/)
  // 원문(GitHub)이 아니라 우리 개발 업데이트 요약으로 간다
  assert.match(html, /href="\/updates\?update=[^"]+">Agave v4\.5\.0 안정 버전 출시<\/a>/)
  assert.doesNotMatch(html, /href="https:\/\/github\.com/)
  assert.match(html, />Agave Releases · v4\.5\.0</)
  assert.doesNotMatch(html, /2026-12-08/)
  assert.match(html, /최신 요약/)
  assert.doesNotMatch(html, /요약 [bcd]/)
  // 최신 3건까지만
  assert.equal((html.match(/<li/g) ?? []).length, 3)
  assert.equal(
    renderToStaticMarkup(<ConceptRecentChanges conceptId="concept-pda" chainName="Solana" updates={[]} />),
    ''
  )
})

test('the side column shows the three most important projects and links to the filtered list', () => {
  const projects = ['A', 'B', 'C', 'D', 'E'].map((name, index) =>
    project({ name, category: 'Validator Infrastructure', importance: index + 1, websiteUrl: `https://${name}.example` })
  )
  const html = renderToStaticMarkup(
    <ConceptProjectsAside conceptId="concept-validator" chainName="Avalanche" projects={projects} />
  )
  assert.match(html, /이 개념을 쓰는 Avalanche 프로젝트/)
  const shown = [...html.matchAll(/https:\/\/([A-E])\.example/g)].map((match) => match[1])
  assert.deepEqual(shown, ['E', 'D', 'C'])
  assert.match(html, /href="\/projects\?concept=concept-validator"/)
  assert.match(html, /관련 프로젝트 5개 전체 보기/)
  assert.deepEqual(categoriesForConcept('concept-validator'), [
    'Validator Infrastructure',
    'Validator Marketplace',
    // Ethereum · Solana(DefiLlama) 의 스테이킹 분야
    'Liquid Staking',
    'Staking Pool',
    'Restaking',
  ])
  assert.equal(
    renderToStaticMarkup(<ConceptProjectsAside conceptId="concept-pda" chainName="Solana" projects={projects} />),
    ''
  )
})
