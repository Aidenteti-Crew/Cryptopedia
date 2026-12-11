import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { fullHub } from '@/lib/hub-test-data'
import { CHAPTER_NAV, PRIMARY_NAV, resolveParentScreen } from '@/lib/cryptopedia-taxonomy'
import { EditorialBreadcrumb, getEditorialBreadcrumbs, menuEntryFor } from './editorial-breadcrumb'
import { EditorialIndex } from './editorial-index'
import { EditorialShell } from './editorial-shell'

// 화면이 받는 학습 데이터 (hub.json + ontology.json)
const hub = fullHub()

test('all screen breadcrumbs start at their sidebar section and mark only the current page', () => {
  for (const screen of [...PRIMARY_NAV, ...CHAPTER_NAV]) {
    const items = getEditorialBreadcrumbs({ kind: 'screen', id: screen.id })
    assert.equal(
      items[0].label,
      CHAPTER_NAV.some((chapter) => chapter.id === screen.id) ? 'LEARN' : 'LIVE'
    )
    assert.equal(items[0].target, undefined)
    if (items[0].label === 'LIVE')
      assert.deepEqual(items[1].target, { kind: 'screen', id: 'ecosystem' })
    assert.equal(items.at(-1)?.target, undefined)
    assert.equal(items.at(-1)?.label, screen.label)
  }
  assert.deepEqual(getEditorialBreadcrumbs({ kind: 'screen', id: 'ecosystem' }), [
    { label: 'LIVE' },
    { label: '생태계 홈' },
  ])
  assert.deepEqual(
    getEditorialBreadcrumbs({ kind: 'screen', id: 'event-archive' }).map((item) => item.label),
    ['LIVE', '생태계 홈', '행사·이벤트', '행사 아카이브']
  )
})

test('connected details include the correct library independently of the entry point', () => {
  for (const [id, expected] of [
    ['case-first-contract', ['LEARN', '아카데미', '케이스별 실습', '첫 컨트랙트 준비하기']],
    [
      'skill-contract-review',
      ['LEARN', '에이전트 스킬', '스킬·MCP 모음', '첫 컨트랙트 테스트 가이드'],
    ],
    ['concept-contract', ['LEARN', '핵심 개념', '핵심 용어 사전', '스마트 컨트랙트']],
    ['resource-viem', ['LEARN', '에이전트 스킬', '개발 도구 레퍼런스', 'viem 체인 조회 레퍼런스']],
    ['project-viem', ['LIVE', '생태계 홈', '체인·프로젝트', 'viem']],
    // 새 체인 자료도 같은 규칙으로 — Anchor 는 도구라 에이전트 스킬 아래
    ['resource-anchor', ['LEARN', '에이전트 스킬', '개발 도구 레퍼런스', 'Anchor 프레임워크']],
    // (예시 업데이트 시나리오 change-* 는 베타에서 화면으로 넘기지 않는다 — ontology-hub.test)
  ] as const) {
    const items = getEditorialBreadcrumbs(
      { kind: 'article', id, parent: resolveParentScreen(id)! },
      { hub }
    )
    assert.deepEqual(
      items.map((item) => item.label),
      [...expected]
    )
    assert.equal(items[0].target, undefined)
    assert.ok(items.slice(1, -1).every((item) => item.target))
    assert.equal(items.at(-1)?.target, undefined)
  }
})

test('loading and legacy detail paths remain navigable without depending on fetched labels', () => {
  const items = getEditorialBreadcrumbs({
    kind: 'article',
    id: 'case-first-contract',
    parent: 'academy',
  })
  assert.equal(items[2].target?.id, 'practice')
  assert.equal(items.at(-1)?.label, '자료 불러오는 중…')
  assert.deepEqual(
    getEditorialBreadcrumbs({ kind: 'article', id: 'pcx-chains', parent: 'fundamentals' }).map(
      (item) => item.label
    ),
    ['LEARN', '핵심 개념', '네트워크·체인 구조']
  )
  assert.deepEqual(
    getEditorialBreadcrumbs(
      { kind: 'book', id: 'book-avalanche', parent: 'projects' },
      { title: 'Avalanche' }
    ).map((item) => item.label),
    ['LIVE', '생태계 홈', '체인·프로젝트', 'Avalanche']
  )
})

test('shell renders one accessible breadcrumb with buttons for ancestors and wrapping for mobile', () => {
  const items = getEditorialBreadcrumbs(
    { kind: 'article', id: 'case-first-contract', parent: 'academy' },
    { hub }
  )
  const html = renderToStaticMarkup(
    <EditorialShell activeScreen="academy" breadcrumbs={items} onSelect={() => undefined}>
      <h1>Case</h1>
    </EditorialShell>
  )
  assert.equal((html.match(/aria-label="현재 위치"/g) ?? []).length, 1)
  const breadcrumb = renderToStaticMarkup(
    <EditorialBreadcrumb items={items} onNavigate={() => undefined} />
  )
  assert.match(breadcrumb, /aria-label="케이스별 실습 페이지로 이동"/)
  assert.match(breadcrumb, /<span aria-current="page"/)
  assert.match(breadcrumb, /flex-wrap/)
  assert.doesNotMatch(breadcrumb, /목록으로 돌아가기/)
})

test('detail pages mark the menu entry they belong to in the sidebar, same as the breadcrumb', () => {
  const cases: [string, string][] = [
    ['concept-primary-network', 'glossary'],
    // 케이스별 실습은 TBA 로 잠겨 있어 현재 위치 표시 대상이 아니다 (아래 TBA 테스트)
    ['skill-contract-review', 'skill-library'],
    ['resource-primary-network-docs', 'official-docs'],
    ['resource-viem', 'code-reference'],
    ['resource-mcp', 'skill-library'],
    ['skill-graph', 'skill-graph'],
  ]
  const label = (id: string) =>
    CHAPTER_NAV.flatMap((chapter) => chapter.children ?? []).find((child) => child.id === id)!.label
  for (const [id, entry] of cases) {
    assert.equal(menuEntryFor(id, hub), entry, id)
    const parent = resolveParentScreen(id)!
    const html = renderToStaticMarkup(
      <EditorialIndex
        activeScreen={parent}
        activeEntryId={menuEntryFor(id, hub)}
        onSelect={() => undefined}
        onOpenEntry={() => undefined}
      />
    )
    const current = html.match(/aria-current="page"[^>]*>([\s\S]*?)<\/button>/)
    assert.ok(current, `${id}: nothing marked`)
    assert.ok(current[1].includes(label(entry)), `${id}: marks ${current[1]}`)
  }
})

test('Avalanche-only articles stay out of the menu on other chains', () => {
  const menu = (activeChainId?: string) =>
    renderToStaticMarkup(
      <EditorialIndex activeScreen="fundamentals" activeChainId={activeChainId} onSelect={() => undefined} />
    )
  for (const label of ['체인 개요', '네트워크·체인 구조', '합의·밸리데이터']) {
    assert.match(menu('avalanche'), new RegExp(label))
    assert.match(menu(), new RegExp(label))
    assert.doesNotMatch(menu('ethereum'), new RegExp(label))
    assert.doesNotMatch(menu('solana'), new RegExp(label))
  }
  // 체인 공통 문서는 어느 체인에서나 보인다
  assert.match(menu('solana'), /핵심 용어 사전/)
  assert.match(menu('solana'), /공식 문서/)
})

test('the practice menu shows a TBA badge and cannot be clicked', () => {
  const html = renderToStaticMarkup(
    <EditorialIndex activeScreen="academy" onSelect={() => undefined} />
  )
  const item = html.match(/<div aria-disabled="true"[^>]*>([\s\S]*?)<\/div>/)
  assert.ok(item, 'no locked item')
  assert.match(item[1], /케이스별 실습/)
  assert.match(item[1], /TBA/)
  assert.doesNotMatch(html, /<button[^>]*>(?:(?!<\/button>)[\s\S])*케이스별 실습/)
  assert.match(html, /<button[^>]*>(?:(?!<\/button>)[\s\S])*학습 지도/)
})
