'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { isPublished, type HubData, type HubItem } from '@/lib/cryptopedia-hub'
import {
  ConceptChips,
  HUB_BUTTON_CLASS,
  HUB_PAGE_CLASS,
  HubHeader,
  RelatedLinks,
  ScopeBadge,
  SearchField,
} from './hub-shared'
import { useActiveChainId } from './editorial-chain-provider'
import {
  introRouteFor,
  LearningMap,
  LearningMapLegend,
  layoutLearningMap,
  neighborhood,
} from './learning-map'

/* 스킬·MCP 모음 카드의 종류 표시 */
const SKILL_TYPE_LABELS: Record<string, string> = {
  mcp: 'MCP 서버',
  skill: '에이전트 스킬',
  prompt: '프롬프트',
}

const PAGES: Record<string, { title: string; description: string }> = {
  practice: {
    title: '케이스별 실습',
    description:
      '만들고 싶은 결과물을 고르세요. 같은 케이스를 사람이 학습하고 에이전트가 활용할 수 있습니다.',
  },
  'skill-library': {
    title: '스킬·MCP 모음',
    description:
      '에이전트에게 연결할 공식 MCP 서버와 작업 스킬을 한곳에서 보고, 연결 방법과 파일을 받으세요.',
  },
  'official-docs': {
    title: '공식 문서',
    description:
      'Avalanche Docs·Academy·ACP를 목적에 맞게 찾아보고, 요약과 원문을 함께 확인합니다. 절차 자료의 확인 상태도 표시합니다.',
  },
  'code-reference': {
    title: '개발 도구 레퍼런스',
    description: '공통 EVM 도구와 체인별 개발 자료를 실습으로 연결합니다.',
  },
  'builder-articles': {
    title: '빌더 아티클',
    description: '공식 자료를 이해하고 실제 목적에 적용하는 큐레이션 가이드입니다.',
  },
  glossary: {
    title: '핵심 용어 사전',
    description: '블록체인 공통 개념에서 체인별 구조로 이어지는 관계를 탐색합니다.',
  },
  'skill-graph': {
    title: '학습 지도',
    description:
      '개념을 고르면 먼저 알아야 할 개념과 다음 개념, 이어지는 실습과 에이전트 스킬이 보입니다.',
  },
}

export function HubLibraryPage({
  id: requestedId,
  data,
  onOpen,
}: {
  id: string
  data: HubData
  onOpen: (id: string) => void
}) {
  // 예전 'MCP·에이전트 도구' 주소는 합쳐진 스킬·MCP 모음으로 연다
  const id = requestedId === 'mcp-tools' ? 'skill-library' : requestedId
  const chainId = useActiveChainId()
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState('all')
  const [showRoute, setShowRoute] = useState(false)
  const conceptDescription = useRef<HTMLElement>(null)
  const [conceptId, setConceptId] = useState(
    () =>
      // 체인의 입문 경로 첫 개념부터 (Avalanche 는 Primary Network)
      introRouteFor(chainId).find((routeId) => data.concepts.some((item) => item.id === routeId)) ??
      data.concepts[0]?.id ??
      ''
  )
  // 핵심 개념 페이지의 '학습 지도에서 위치 보기'는 ?concept= 로 시작 개념을 넘긴다
  useEffect(() => {
    if (id !== 'skill-graph') return
    const requested = new URLSearchParams(window.location.search).get('concept')
    if (requested && data.concepts.some((item) => item.id === requested)) setConceptId(requested)
  }, [id, data])
  const page = PAGES[id]
  let items: HubItem[] = []
  switch (id) {
    case 'practice':
      items = data.cases
      break
    case 'skill-library':
      // MCP 서버 → 스킬 순서로, 에이전트에게 줄 수 있는 것을 한 화면에.
      // 연결 안내 자료(TOOL)는 같은 MCP 와 겹쳐서 카드로 두지 않고 상세의 '함께 사용할 자료'로 잇는다
      items = [
        ...data.skills.filter((item) => item.type === 'mcp'),
        ...data.skills.filter((item) => item.type !== 'mcp'),
      ]
      break
    case 'glossary':
      items = data.concepts
      break
    case 'official-docs':
      items = data.resources.filter((item) => item.kind === 'DOCS' || item.kind === 'COURSE')
      break
    case 'code-reference':
      items = data.resources.filter((item) => item.kind === 'CODE')
      break
    case 'builder-articles':
      items = data.resources.filter((item) => item.kind === 'ARTICLE')
      break
  }
  const filtered = items
    .filter(
      (item) =>
        (scope === 'all' || item.scope.kind === scope) &&
        `${item.title} ${item.summary}`.toLowerCase().includes(search.toLowerCase())
    )
    // 공개된 것을 앞에, 준비 중은 뒤에 잠긴 카드로
    .sort((a, b) => Number(isPublished(b)) - Number(isPublished(a)))
  const concept = data.concepts.find((item) => item.id === conceptId)
  const mapLayout = useMemo(() => layoutLearningMap(data.concepts), [data.concepts])
  const nearby = neighborhood(mapLayout, conceptId)
  const introRoute = introRouteFor(chainId).filter((routeId) => mapLayout.nodes.has(routeId))
  const routeTitle = (routeId: string | undefined) =>
    data.concepts.find((item) => item.id === routeId)?.title ?? ''
  const fundamentalsCourse = data.resources.find(
    (item) => item.id === 'resource-avalanche-fundamentals-course'
  )
  const selectMapConcept = (selectedId: string) => {
    setConceptId(selectedId)
    conceptDescription.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'start',
    })
  }
  // 실습 메뉴는 아직 공개 전 — 사이드바에서 잠겨 있고, 주소로 들어와도 안내만
  if (id === 'practice')
    return (
      <article className={HUB_PAGE_CLASS}>
        <HubHeader title={page.title} description="사람이 직접 검토한 실습부터 차례로 공개해요." />
        <p className="mt-6 rounded-xl border border-dashed border-[var(--editorial-line)] p-5 text-sm leading-7 text-[var(--editorial-muted)]">
          준비 중이에요 · To be continued
        </p>
      </article>
    )
  return (
    <article className={HUB_PAGE_CLASS}>
      <HubHeader title={page.title} description={page.description} />
      {id === 'skill-graph' ? (
        <>
          <div
            className="mt-6 flex flex-wrap items-center gap-2"
            role="group"
            aria-label="지도 보기"
          >
            {[
              [false, '전체 지도'],
              [true, '입문 경로'],
            ].map(([value, label]) => (
              <button
                key={String(label)}
                type="button"
                aria-pressed={showRoute === value}
                onClick={() => {
                  setShowRoute(value as boolean)
                  if (value && introRoute[0]) setConceptId(introRoute[0])
                }}
                className={`${HUB_BUTTON_CLASS} ${showRoute === value ? 'border-[var(--editorial-accent)] text-[var(--editorial-accent)]' : ''}`}
              >
                {label}
              </button>
            ))}
            {showRoute && (
              <p className="ml-1 text-xs leading-6 text-[var(--editorial-muted)]">
                {routeTitle(introRoute[0])}에서 {routeTitle(introRoute.at(-1))}까지 {introRoute.length}단계
                {fundamentalsCourse && ' · '}
                {fundamentalsCourse && (
                  <button
                    type="button"
                    onClick={() => onOpen(fundamentalsCourse.id)}
                    className="text-[var(--editorial-accent)] hover:underline"
                  >
                    공식 Avalanche Fundamentals 과정과 함께 보기 →
                  </button>
                )}
              </p>
            )}
          </div>
          <LearningMap
            layout={mapLayout}
            selected={conceptId}
            route={showRoute ? introRoute : null}
            onSelect={selectMapConcept}
          />
          <LearningMapLegend route={showRoute} />
          {concept && (
            <section ref={conceptDescription} className="mt-8 grid scroll-mt-20 gap-8 border-t border-[var(--editorial-line)] pt-7 lg:grid-cols-[1fr_300px]">
              <div>
                <ScopeBadge scope={concept.scope} />
                <h2 className="mt-4 text-2xl">{concept.title}</h2>
                <p className="mt-3 text-sm leading-7 text-[var(--editorial-muted)]">
                  {concept.body}
                </p>
                <button
                  type="button"
                  onClick={() => onOpen(concept.id)}
                  className={`${HUB_BUTTON_CLASS} mt-4`}
                >
                  개념 상세 →
                </button>
              </div>
              <div className="space-y-5 text-sm">
                {[
                  ['먼저 알아야 할 개념', [...nearby.before]],
                  ['다음 개념', [...nearby.after]],
                ].map(([title, ids]) => (
                  <div key={title as string}>
                    <h3 className="text-xs text-[var(--editorial-muted)]">{title as string}</h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(ids as string[]).length ? (
                        (ids as string[]).map((nearId) => (
                          <button
                            key={nearId}
                            type="button"
                            onClick={() => setConceptId(nearId)}
                            className="border border-[var(--editorial-line)] px-2.5 py-1 text-xs hover:border-[var(--editorial-accent)] hover:text-[var(--editorial-accent)]"
                          >
                            {mapLayout.nodes.get(nearId)?.concept.title}
                          </button>
                        ))
                      ) : (
                        <span className="text-xs text-[var(--editorial-muted)]">없음</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
          {concept && (
            <>
              <RelatedLinks
                title="이 개념을 활용하는 실습"
                ids={concept.caseIds}
                data={data}
                onOpen={onOpen}
              />
              <RelatedLinks
                title="이어지는 에이전트 스킬"
                ids={concept.skillIds}
                data={data}
                onOpen={onOpen}
              />
            </>
          )}
        </>
      ) : (
        <>
          <SearchField value={search} onChange={setSearch} placeholder={`${page.title} 검색`} />
          <div className="mt-4 flex flex-wrap gap-2" aria-label="적용 범위 필터">
            {[
              ['all', '전체'],
              ['CHAIN', '체인 전용'],
              ['EVM', 'EVM 공통'],
              ['BLOCKCHAIN', '블록체인 공통'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={scope === value}
                onClick={() => setScope(value)}
                className={`${HUB_BUTTON_CLASS} text-xs ${scope === value ? 'border-[var(--editorial-accent)] text-[var(--editorial-accent)]' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="mt-5 text-xs text-[var(--editorial-muted)]">
            {filtered.length}개 자료 · 출처와 적용 범위를 각각 확인하세요.
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {filtered.map((item) =>
              !isPublished(item) ? (
                <div
                  key={item.id}
                  aria-disabled="true"
                  className="flex flex-col rounded-xl border border-dashed border-[var(--editorial-line)] p-5 opacity-70"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <ScopeBadge scope={item.scope} />
                    <span className="rounded border border-[var(--editorial-line)] px-2 py-1 text-[10px] text-[var(--editorial-muted)]">
                      준비 중
                    </span>
                  </div>
                  <h2 className="mt-4 text-lg text-[var(--editorial-muted)]">{item.title}</h2>
                  <p className="mt-3 text-sm leading-7 text-[var(--editorial-muted)]">{item.summary}</p>
                  <span className="mt-5 block text-xs text-[var(--editorial-muted)]">
                    사람이 직접 검토한 뒤 공개해요 · To be continued
                  </span>
                </div>
              ) : (
              <div
                key={item.id}
                className="flex flex-col rounded-xl border border-[var(--editorial-line)] bg-[var(--editorial-surface)] hover:border-[var(--editorial-accent)]"
              >
                <button
                  type="button"
                  onClick={() => onOpen(item.id)}
                  className="flex flex-1 flex-col items-start p-5 text-left"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <ScopeBadge scope={item.scope} />
                    {SKILL_TYPE_LABELS[data.skills.find((skill) => skill.id === item.id)?.type ?? ''] && (
                      <span className="rounded border border-[var(--editorial-line)] px-2 py-1 text-[10px] text-[var(--editorial-muted)]">
                        {SKILL_TYPE_LABELS[data.skills.find((skill) => skill.id === item.id)!.type]}
                      </span>
                    )}
                  </div>
                  {'kind' in item && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] text-[var(--editorial-muted)]">
                      <span className="rounded border border-[var(--editorial-line)] px-2 py-1">
                        {item.kind === 'COURSE'
                          ? '공식 강의'
                          : item.kind === 'DOCS'
                            ? '공식 문서'
                            : item.kind}
                      </span>
                      {item.sourceIds.flatMap((sourceId) => {
                        const source = data.sources.find((entry) => entry.id === sourceId)
                        if (!source) return []
                        return [
                          <span key={source.id}>
                            {source.reviewStatus === 'COMPARE_REQUIRED' ? '내용 대조 필요' : null}
                          </span>,
                        ]
                      })}
                    </div>
                  )}
                  <h2 className="mt-4 text-lg">{item.title}</h2>
                  <p className="mt-3 text-sm leading-7 text-[var(--editorial-muted)]">
                    {item.summary}
                  </p>
                  {'minutes' in item && (
                    <span className="mt-3 block text-xs text-[var(--editorial-muted)]">
                      {item.level === 'BEGINNER' ? '입문' : '중급'} · 예상 {item.minutes}분
                    </span>
                  )}
                  <span className="mt-5 block text-xs text-[var(--editorial-accent)]">
                    {'steps' in item ? '학습·스킬 묶음 살펴보기' : '내용과 연결 자료 보기'} →
                  </span>
                </button>
                {'environment' in item && (
                  <ConceptChips
                    ids={item.conceptIds}
                    data={data}
                    onOpen={onOpen}
                    className="border-t border-[var(--editorial-line)] px-5 py-3"
                  />
                )}
              </div>
              )
            )}
          </div>
          {!filtered.length && (
            <p className="mt-7 text-sm text-[var(--editorial-muted)]">
              조건에 맞는 자료가 없습니다. 검색어나 적용 범위를 바꿔보세요.
            </p>
          )}
        </>
      )}
    </article>
  )
}
