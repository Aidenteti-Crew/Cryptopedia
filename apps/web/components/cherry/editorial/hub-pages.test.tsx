import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { filterHubForChain } from '@/lib/cryptopedia-hub'
import { fullHub, publishedHub, readHubFile } from '@/lib/hub-test-data'
import { CaseStudyPage } from './case-study-page'
import { bodyPoints, positionLevels } from './concept-article'
import { DevelopmentPatchNotes } from './development-patch-notes'
import { EcosystemLandscape } from './ecosystem-landscape'
import { HubDetailPage } from './hub-detail-page'
import { HubLibraryPage } from './hub-library-page'
import { INTRO_ROUTE, INTRO_ROUTES, layoutLearningMap, neighborhood } from './learning-map'
import { InventoryCard } from '../kaas-workshop-panel'
import { asWorkshopItem } from '@/lib/cryptopedia-hub'

// 화면이 받는 Avalanche 학습 데이터 (hub.json + ontology.json) — 컴포넌트 동작은 케이스 · 스킬을 모두 공개한 것으로 보고 검사
const data = filterHubForChain(publishedHub(), 'avalanche')
// 베타 데이터 그대로 (대부분 준비 중)
const beta = filterHubForChain(fullHub(), 'avalanche')
const noop = () => undefined

test('shows ecosystem categories and both common and chain-specific tools', () => {
  const html = renderToStaticMarkup(<EcosystemLandscape data={data} onOpen={noop} />)
  assert.match(html, /지갑·계정/)
  assert.match(html, /viem/)
  assert.match(html, /EVM 공통/)
  assert.match(html, /Avalanche MCP/)
  assert.doesNotMatch(html, /TOP PICK/)
})

test('case pages connect ordered learning, agent bundles and explicit completion checks', () => {
  const html = renderToStaticMarkup(
    <CaseStudyPage study={data.cases[0]} data={data} onOpen={noop} />
  )
  assert.match(html, /학습하기/)
  assert.match(html, /에이전트용 묶음 받기/)
  assert.match(html, /STEP 01/)
  assert.match(html, /완료 체크리스트/)
  assert.match(html, /Foundry 테스트 레퍼런스/)
  assert.doesNotMatch(html, /installed|Install succeeded|구매하기/)
})

test('updates make demo status and impact connections explicit', () => {
  // 베타 화면 데이터에는 예시 업데이트가 없다 — 컴포넌트는 hub.json 의 예시로 확인한다
  assert.deepEqual(data.updates, [])
  const withDemo = { ...data, updates: readHubFile().updates }
  const html = renderToStaticMarkup(<DevelopmentPatchNotes data={withDemo} onOpen={noop} />)
  assert.match(html, /실시간 수집 소식이 아닙니다/)
  assert.match(html, /조회 클라이언트 예제 변경 시나리오/)
  const detail = renderToStaticMarkup(
    <HubDetailPage id="change-client-example" data={withDemo} onOpen={noop} />
  )
  assert.match(detail, /영향받는 지식·실습·스킬/)
  assert.match(detail, /공개 체인 데이터 조회/)
  assert.match(detail, /체인 데이터를 읽는 도구 만들기/)
})

test('skills expose complete instructions and graph reuses navigable concept relations', () => {
  const html = renderToStaticMarkup(
    <HubDetailPage id="skill-contract-review" data={data} onOpen={noop} />
  )
  assert.match(html, /필요한 입력/)
  assert.match(html, /기대 결과물/)
  assert.match(html, /스킬 파일 받기/)
  assert.match(html, /다운로드 파일 미리보기/)
  const graph = renderToStaticMarkup(<HubLibraryPage id="skill-graph" data={data} onOpen={noop} />)
  assert.match(graph, /개념 학습 지도/)
  assert.match(graph, /지금 여기/)
  assert.match(graph, /입문 경로/)
  assert.match(graph, /먼저 알아야 할 개념/)
  assert.match(graph, /이 개념을 활용하는 실습/)
})

test('a concept page leads both to the learning map and to the skills that use it', () => {
  const html = renderToStaticMarkup(
    <HubDetailPage id="concept-primary-network" data={data} onOpen={noop} onOpenInGraph={noop} />
  )
  assert.match(html, /학습 지도에서 위치 보기/)
  assert.match(html, /이 개념이 들어간 스킬 받기/)
  assert.match(html, /id="concept-skills"/)
})

test('skills point back to the concepts they contain', () => {
  const skill = data.skills.find((item) => item.conceptIds.length > 0)!
  const concept = data.concepts.find((item) => item.id === skill.conceptIds[0])!
  const detail = renderToStaticMarkup(<HubDetailPage id={skill.id} data={data} onOpen={noop} />)
  assert.match(detail, /포함 개념/)
  assert.ok(detail.includes(concept.title))
  const library = renderToStaticMarkup(
    <HubLibraryPage id="skill-library" data={data} onOpen={noop} />
  )
  assert.match(library, /포함 개념/)
  assert.doesNotMatch(library, /<button[^>]*>(?:(?!<\/button>).)*<button/)
})

test('the learning map lays concepts out by prerequisite depth and scope band', () => {
  const layout = layoutLearningMap(data.concepts)
  const x = (id: string) => layout.nodes.get(id)!.x
  // 선행 개념은 항상 더 왼쪽 열에 놓인다
  for (const [id, parents] of layout.prereqs)
    for (const parent of parents) assert.ok(x(parent) < x(id), `${parent} → ${id}`)
  assert.deepEqual(
    layout.bands.map((band) => band.label),
    ['체인 전용', 'EVM 공통', '블록체인 공통']
  )
  const { before, after } = neighborhood(layout, 'concept-l1-validator')
  // Avalanche L1 은 앱체인의 하위, 검증자는 지분증명을 거친다 (온톨로지 골격)
  assert.deepEqual([...before].sort(), [
    'concept-appchain',
    'concept-avalanche-l1',
    'concept-consensus',
    'concept-network',
    'concept-primary-network',
    'concept-proof-of-stake',
    'concept-validator',
  ])
  assert.deepEqual([...after], ['concept-validator-manager'])
  for (const id of INTRO_ROUTE) assert.ok(layout.nodes.has(id), id)
})

test('the shared Workshop card keeps legacy drag behavior and supports editorial selection', () => {
  const item = asWorkshopItem(data.skills[0])
  const legacy = renderToStaticMarkup(<InventoryCard item={item} />)
  assert.match(legacy, /draggable="true"/)
  assert.match(legacy, /cursor-grab/)
  assert.match(legacy, /View source/)
  const editorial = renderToStaticMarkup(
    <InventoryCard item={item} appearance="editorial" selected onToggle={noop} onInspect={noop} />
  )
  assert.match(editorial, /draggable="false"/)
  assert.match(editorial, /type="checkbox"[^>]*checked=""/)
  assert.match(editorial, /지침 보기/)
})

test('structured concept fields stay inside each concept\'s own sources and relations', () => {
  // 선행 설명 문장은 hub.json 에 학습자 문구로 쓴 관계만 요구한다. 온톨로지에서 온 선행 관계는
  // 설명이 없으면 개념 화면이 기본 문장("…을(를) 알고 나면 …")을 보인다
  const written = new Map(
    readHubFile().concepts.map((c) => [c.id, new Set(c.relations.filter((r) => r.type === 'PREREQUISITE').map((r) => r.id))])
  )
  for (const concept of data.concepts) {
    for (const point of concept.points ?? [])
      for (const id of point.sourceIds) assert.ok(concept.sourceIds.includes(id), `${concept.id}: ${id}`)
    for (const relation of concept.relations)
      if (relation.type === 'PREREQUISITE' && written.get(concept.id)?.has(relation.id))
        assert.ok(relation.reason, `${concept.id} → ${relation.id}`)
  }
})

test('a concept page reads lede, cited points and audience in order, with sources and no status box', () => {
  const html = renderToStaticMarkup(
    <HubDetailPage id="concept-validator" data={data} onOpen={noop} onOpenInGraph={noop} />
  )
  const main = html.slice(0, html.indexOf('aria-label="학습 행동과 근거"'))
  const order = ['핵심 포인트', '누구에게 해당하나요'].map((label) => main.indexOf(label))
  order.forEach((index) => assert.ok(index > 0))
  assert.deepEqual([...order].sort((a, b) => a - b), order)
  // 지금 상태 · 연결 규칙은 뺐다. 앞뒤 개념은 본문이 아니라 오른쪽 위치 칸에만
  assert.doesNotMatch(html, /지금 상태|연결 규칙|다음에 읽는 개념이에요/)
  assert.doesNotMatch(main, /먼저 읽으면 좋아요|이어서 볼 개념/)
  assert.match(html, /href="#concept-source-2"/)
  assert.match(html, /id="concept-source-2"/)
  // 베타 런칭 동안 초안 표시는 숨긴다 (contentStatus 는 데이터에 남는다)
  assert.equal(data.concepts.find((item) => item.id === 'concept-validator')?.contentStatus, 'DRAFT')
  assert.doesNotMatch(html, /체이너리 초안|검토 중|내용 상태/)
})

test('the side column shows where the concept sits: before, this concept, after', () => {
  const html = renderToStaticMarkup(
    <HubDetailPage id="concept-validator" data={data} onOpen={noop} onOpenInGraph={noop} />
  )
  const aside = html.slice(html.indexOf('aria-label="학습 행동과 근거"'))
  const box = aside.slice(aside.indexOf('학습 지도에서 위치'), aside.indexOf('학습 지도에서 위치 보기'))
  const validator = data.concepts.find((item) => item.id === 'concept-validator')!
  const titleOf = (id: string) => data.concepts.find((item) => item.id === id)!.title
  const before = validator.relations.filter((item) => item.type === 'PREREQUISITE').map((item) => titleOf(item.id))
  assert.ok(before.length > 0)
  const beforeList = box.slice(box.indexOf('aria-label="먼저 읽으면 좋아요"'), box.indexOf('aria-current="location"'))
  const afterList = box.slice(box.indexOf('aria-label="이어서 볼 개념"'))
  for (const title of before) {
    assert.ok(beforeList.includes(`>${title}</span></button>`), `${title} before`)
    assert.ok(!afterList.includes(`>${title}</span></button>`), `${title} repeated after`)
  }
  // 먼저 → 지금 → 이어서 순서, 지금 개념이 표시된다
  const marks = ['aria-label="먼저 읽으면 좋아요"', 'aria-current="location"', 'aria-label="이어서 볼 개념"'].map((m) => box.indexOf(m))
  marks.forEach((index) => assert.ok(index > 0))
  assert.deepEqual([...marks].sort((a, b) => a - b), marks)
  assert.match(box, /aria-current="location"[^>]*>.*검증자/)
  // 왜 먼저 읽는지는 마우스를 올리면
  assert.match(beforeList, /검증자는 합의에 참여하는 주체라서/)
  // 위치 칸이 근거보다 위
  assert.ok(aside.indexOf('학습 지도에서 위치') < aside.indexOf('근거 '))
})

test('concepts in the same column that depend on each other get their own step and an arrow', () => {
  const html = renderToStaticMarkup(
    <HubDetailPage id="concept-validator" data={data} onOpen={noop} onOpenInGraph={noop} />
  )
  const before = html.slice(html.indexOf('aria-label="먼저 읽으면 좋아요"'), html.indexOf('aria-current="location"'))
  // 합의 → 지분증명 → 검증자: 합의가 위, 그 사이에 화살표
  const consensus = before.indexOf('>합의</span>')
  const pos = before.indexOf('>지분증명</span>')
  assert.ok(consensus > 0 && pos > consensus, `${consensus} < ${pos}`)
  assert.match(before.slice(consensus, pos), /<svg/)

  const pre: Record<string, string[]> = { b: ['a'], c: ['b'], d: [] }
  const levels = positionLevels(
    ['c', 'd', 'a', 'b'].map((id) => ({ id })),
    (id) => pre[id] ?? []
  )
  assert.deepEqual(levels.map((level) => level.map((item) => item.id)), [['d', 'a'], ['b'], ['c']])
})

test('a concept page quiets the extras', () => {
  const html = renderToStaticMarkup(
    <HubDetailPage id="concept-validator" data={data} onOpen={noop} onOpenInGraph={noop} />
  )
  // 역할을 안 고른 사람 — 표는 접어 두고 고르기 링크
  assert.match(html, /내 역할 고르기/)
  assert.match(html, /<details[^>]*><summary[^>]*>역할별로 보기<\/summary>/)
  // 연결 자료는 카드가 아니라 글자 링크, 근거는 오른쪽 칸 맨 아래에 펼친 채
  const aside = html.slice(html.indexOf('aria-label="학습 행동과 근거"'))
  assert.match(aside, /id="concept-source-1"/)
  assert.doesNotMatch(html, /rounded-lg border[^"]*p-4 text-left/)
})

test('a concept without structured points still reads as short bullets', () => {
  assert.deepEqual(bodyPoints('노드는 소프트웨어다. 상태를 저장한다! 정말?  끝'), [
    '노드는 소프트웨어다.',
    '상태를 저장한다!',
    '정말?',
    '끝',
  ])
})

test('a concept page shows how the chosen chain differs, and nothing when it does not', () => {
  const withVariant = {
    ...data,
    variants: [
      {
        conceptId: 'concept-validator',
        network: 'solana',
        hasEquivalent: true,
        localName: 'Solana 검증자',
        summary: '지분을 위임받아 리더 일정에 따라 블록을 만든다.',
        description: null,
      },
    ],
  }
  const html = renderToStaticMarkup(
    <HubDetailPage id="concept-validator" data={withVariant} onOpen={noop} onOpenInGraph={noop} />
  )
  assert.match(html, /Solana에서는/)
  assert.match(html, /Solana 검증자/)
  const plain = renderToStaticMarkup(
    <HubDetailPage id="concept-validator" data={{ ...data, variants: [] }} onOpen={noop} onOpenInGraph={noop} />
  )
  assert.doesNotMatch(plain, /에서는<\/h2>/)
})

test('beta: the practice menu is locked and unreviewed skills are gone', () => {
  // 사람이 검토한 케이스는 아직 없다 → 실습 메뉴 자체가 준비 중. 스킬은 공식 제공 도구만 남는다
  assert.ok(beta.cases.length > 0 && beta.cases.every((item) => item.status === 'COMING_SOON'))
  assert.deepEqual(beta.skills.map((item) => item.id), ['skill-avalanche-mcp'])
  const practice = renderToStaticMarkup(<HubLibraryPage id="practice" data={beta} onOpen={noop} />)
  assert.match(practice, /To be continued/)
  assert.doesNotMatch(practice, /학습·스킬 묶음 살펴보기/)
  const skills = renderToStaticMarkup(<HubLibraryPage id="skill-library" data={beta} onOpen={noop} />)
  assert.doesNotMatch(skills, /준비 중/)
  // 개념 · 자료 화면에서 준비 중 케이스 · 스킬로 가는 링크가 없다
  for (const item of [...beta.concepts, ...beta.resources, ...beta.projects])
    for (const id of [...item.caseIds, ...item.skillIds])
      assert.ok(beta.skills.some((x) => x.id === id), `${item.id} → ${id}`)
  // 주소로 바로 들어와도 내용 대신 준비 중 안내
  const detail = renderToStaticMarkup(<HubDetailPage id="case-first-contract" data={beta} onOpen={noop} />)
  assert.match(detail, /준비 중이에요/)
  assert.doesNotMatch(detail, /완료 체크리스트/)
  // 예전 MCP 도구 주소도 합쳐진 스킬·MCP 모음을 연다
  const mcp = renderToStaticMarkup(<HubLibraryPage id="mcp-tools" data={beta} onOpen={noop} />)
  assert.match(mcp, /스킬·MCP 모음/)
  assert.match(mcp, /Avalanche 공식 MCP/)
  assert.match(mcp, /MCP 서버/)
  assert.doesNotMatch(mcp, /Avalanche MCP 연결 안내/)
  assert.doesNotMatch(mcp, /출처 확인 \d/)
})

test('each chain has its own intro route on the learning map, left to right', () => {
  for (const [chainId, route] of Object.entries(INTRO_ROUTES)) {
    const layout = layoutLearningMap(filterHubForChain(fullHub(), chainId).concepts)
    assert.ok(route.length >= 5, chainId)
    for (const id of route) assert.ok(layout.nodes.has(id), `${chainId}: ${id}`)
    // 다른 체인 전용 개념은 들어가지 않는다
    if (chainId !== 'avalanche')
      for (const id of route) assert.doesNotMatch(id, /primary-network|p-chain|c-chain|x-chain|avalanche|l1-validator/)
    // 지도에서 왼쪽에서 오른쪽으로 (선행 깊이가 줄지 않는다)
    const xs = route.map((id) => layout.nodes.get(id)!.x)
    xs.forEach((x, index) => index && assert.ok(x >= xs[index - 1], `${chainId}: ${route[index]}`))
  }
})

