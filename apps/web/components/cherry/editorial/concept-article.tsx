'use client'

import { Fragment, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'

import { findHubItem, scopeLabel, type HubData } from '@/lib/cryptopedia-hub'
import { activePathOf, setProgress } from '@/lib/learner/actions'
import { computeRoute, prerequisitesOf } from '@/lib/learner/route'
import { readCompletedCases } from '@/lib/learner/store'
import { ROLES } from '@/lib/learner/tracks'
import { updateLearner, useLearner } from '@/lib/learner/use-learner'

import { ConceptProjectsAside, ConceptRecentChanges, useConceptEcosystem } from './concept-ecosystem'
import { useActiveChainName } from './editorial-chain-provider'
import { HUB_PAGE_CLASS, MATERIAL_LABEL, ORIGIN_LABEL } from './hub-shared'

/* 핵심 개념 상세 — 읽는 순서대로: 태그 · 제목 · 리드 → 먼저 읽으면 좋아요 → 핵심 포인트(근거 번호) →
   체인별 차이 → 누구에게 해당하나요 → 내 경로에서 완료 → 이 개념의 최근 변화(LIVE) → 이어서 볼 개념 · 연결 자료.
   오른쪽 칸은 근거(출처) 목록 · 이동 버튼 · 이 개념을 쓰는 프로젝트(LIVE 3개).
   선행 개념은 "먼저 읽으면 좋아요"에만 싣는다 — 같은 관계를 여러 칸에 되풀이하지 않는다.
   구조화 필드(lede·points·audience)가 없으면 body 문단으로 보여 준다. */

type Concept = HubData['concepts'][number]

export const CONCEPT_SKILLS_ID = 'concept-skills'

const LEVEL_LABEL = { HIGH: '높음', MEDIUM: '보통', LOW: '낮음' } as const

/* 초안 · 검토 상태 표시 — 베타 런칭 동안 끈다 (12/09 결정). 체인 담당자 검토 페이지가 생기면 다시 켠다 */
const SHOW_CONTENT_STATUS = false

/* 체인별 차이 상자의 제목 — ontology.json networks */
const NETWORK_LABELS: Record<string, string> = {
  avalanche: 'Avalanche',
  ethereum: 'Ethereum',
  solana: 'Solana',
  sui: 'Sui',
  cosmos: 'Cosmos',
  evm: 'EVM 체인',
  svm: 'SVM 체인',
  move: 'Move 체인',
}

const SECTION_LABEL = 'text-xs font-semibold tracking-[0.14em] text-[var(--editorial-muted)]'
const PILL = 'inline-flex items-center border px-2.5 py-1 text-xs'

export function ConceptArticle({
  concept,
  data,
  onOpen,
  onOpenInGraph,
  activeChainId,
}: {
  concept: Concept
  data: HubData
  onOpen: (id: string) => void
  onOpenInGraph?: (conceptId: string) => void
  activeChainId?: string
}) {
  const { state } = useLearner()
  const chainName = useActiveChainName()
  const byId = useMemo(() => new Map(data.concepts.map((item) => [item.id, item])), [data])
  const sources = concept.sourceIds.flatMap((id) => {
    const source = data.sources.find((item) => item.id === id)
    return source ? [source] : []
  })
  const footnote = (id: string) => concept.sourceIds.indexOf(id) + 1
  const prerequisites = concept.relations.filter(
    (relation) => relation.type === 'PREREQUISITE' && byId.has(relation.id)
  )
  // 이어서 볼 개념 = 이 개념을 알면 읽을 수 있는 개념 + 그 밖의 관계. "먼저 읽으면 좋아요"에 나온 개념은 다시 싣지 않는다
  const prerequisiteIds = new Set(prerequisites.map((relation) => relation.id))
  const related = [
    ...new Set([
      ...data.concepts.filter((item) => prerequisitesOf(item).includes(concept.id)).map((item) => item.id),
      ...concept.relations
        .filter((relation) => relation.type !== 'PREREQUISITE')
        .map((relation) => relation.id),
    ]),
  ].filter((id) => !prerequisiteIds.has(id) && id !== concept.id)
  const ecosystem = useConceptEcosystem(activeChainId ?? 'avalanche')

  // 내 경로 안에서 이 개념의 자리
  const path = state ? activePathOf(state) : null
  const route = useMemo(
    () => (state && path ? computeRoute(data, path, state, readCompletedCases(data, state)) : null),
    [data, path, state]
  )
  const stepIndex = route?.steps.findIndex((step) => step.id === concept.id) ?? -1
  const step = stepIndex >= 0 ? route!.steps[stepIndex] : null
  const floatCurrentConcept = !!(
    step && !step.status && route?.start?.kind === 'concept' &&
    route.start.id === concept.id && path?.chainId === activeChainId
  )
  const nextStep = route?.steps.slice(stepIndex + 1).find((item) => !item.status) ?? null
  const myRole = state?.profile.role ?? null

  // 베타 런칭 동안 초안 표시를 숨긴다 — contentStatus 는 데이터에 그대로 둔다 (체인 담당자 검토 페이지에서 쓸 값)
  const draft = SHOW_CONTENT_STATUS && concept.contentStatus === 'DRAFT'
  const variant = data.variants.find((item) => item.conceptId === concept.id) ?? null
  const now = () => new Date().toISOString()

  const portalRoot = typeof document === 'undefined'
    ? null
    : document.querySelector('.editorial-root')
  const completionCard = step && route ? (
    <section
      aria-label="내 경로에서 이 개념"
      className={floatCurrentConcept
        ? 'fixed bottom-20 right-4 z-50 max-h-[calc(100dvh-7rem)] w-[min(360px,calc(100vw-2rem))] overflow-y-auto border border-[var(--editorial-accent)] bg-[var(--editorial-surface)] p-5 shadow-xl lg:bottom-6 lg:right-6 lg:max-h-[calc(100dvh-3rem)]'
        : 'border border-[var(--editorial-accent)] bg-[var(--editorial-surface)] p-5'}
    >
      {step.status ? (
        <p className="flex items-center gap-2 text-[15px] font-semibold text-[var(--editorial-strong)]">
          <Check size={18} className="text-[var(--editorial-secondary)]" />
          {step.status === 'known' ? '이미 아는 개념으로 표시했어요' : '이 개념을 마쳤어요'}
        </p>
      ) : (
        <>
          <p className="text-[15px] font-semibold text-[var(--editorial-strong)]">
            이 개념, 이해하셨나요?
          </p>
          <p className="mt-1 text-sm text-[var(--editorial-muted)]">
            표시하면 학습 지도에 ✓가 생기고 다음 단계로 넘어가요.
          </p>
        </>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {step.status ? (
          <button
            type="button"
            onClick={() =>
              updateLearner((current) =>
                setProgress(
                  current,
                  concept.id,
                  step.status === 'known' ? 'todo' : null,
                  now()
                )
              )
            }
            className="border border-[var(--editorial-line)] px-4 py-2.5 text-sm text-[var(--editorial-ink)] hover:border-[var(--editorial-accent)]"
          >
            {step.status === 'known' ? '아직 몰라요' : '완료 취소'}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() =>
                updateLearner((current) => setProgress(current, concept.id, 'done', now()))
              }
              className="inline-flex items-center gap-2 bg-[var(--editorial-accent)] px-4 py-2.5 text-sm font-semibold text-[var(--editorial-on-accent)] hover:brightness-110"
            >
              다 읽었어요 <Check size={15} />
            </button>
            <button
              type="button"
              onClick={() =>
                updateLearner((current) => setProgress(current, concept.id, 'known', now()))
              }
              className="border border-[var(--editorial-line)] px-4 py-2.5 text-sm text-[var(--editorial-ink)] hover:border-[var(--editorial-accent)]"
            >
              이미 알아요
            </button>
          </>
        )}
        {nextStep && step.status && (
          <button
            type="button"
            onClick={() => onOpen(nextStep.kind === 'screen' ? 'my-path' : nextStep.id)}
            className="inline-flex items-center gap-2 bg-[var(--editorial-accent)] px-4 py-2.5 text-sm font-semibold text-[var(--editorial-on-accent)] hover:brightness-110"
          >
            다음: {nextStep.title} <ArrowRight size={15} />
          </button>
        )}
      </div>
    </section>
  ) : null

  return (
    <article className={HUB_PAGE_CLASS}>
      <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          {/* ① 가장 강조 — 무엇이고(제목 · 리드) 무엇이 핵심인지(포인트) · 이 체인에서는 어떻게 다른지 */}
          <div className="flex flex-wrap gap-2">
            <span className={`${PILL} border-[var(--editorial-line)] text-[var(--editorial-ink)]`}>
              {scopeLabel(concept.scope)}
            </span>
            {draft && (
              <span className={`${PILL} border-[#d8b98a] text-[#8a5a1a]`}>
                체이너리 초안 · 검토 중
              </span>
            )}
            {step && route && (
              <span
                className={`${PILL} border-[var(--editorial-accent)] text-[var(--editorial-accent)]`}
              >
                내 경로 {stepIndex + 1} / {route.steps.length}단계
              </span>
            )}
          </div>
          <h1 className="editorial-detail-title mt-6 text-[34px] font-bold leading-[1.25] tracking-[-0.02em] text-[var(--editorial-strong)] sm:text-[44px]">
            {concept.title}
          </h1>
          <p className="mt-6 max-w-[46ch] text-lg leading-[1.75] text-[var(--editorial-strong)] sm:text-xl">
            {concept.lede ?? concept.summary}
          </p>

          <section aria-labelledby="concept-points" className="mt-12">
            <h2 id="concept-points" className={SECTION_LABEL}>
              핵심 포인트
            </h2>
            <ul className="mt-5 space-y-4">
              {(concept.points?.length
                ? concept.points
                : bodyPoints(concept.body).map((text) => ({ text, sourceIds: [] as string[] }))
              ).map((point) => (
                <li
                  key={point.text}
                  className="flex gap-3 text-[17px] leading-8 text-[var(--editorial-ink)]"
                >
                  <span
                    aria-hidden="true"
                    className="mt-[13px] h-1.5 w-1.5 shrink-0 bg-[var(--editorial-secondary)]"
                  />
                  <span className="min-w-0">
                    {point.text}
                    {point.sourceIds.map((id) => (
                      <sup
                        key={id}
                        className="ml-0.5 text-[11px] font-semibold text-[var(--editorial-secondary)]"
                      >
                        <a href={`#concept-source-${footnote(id)}`} aria-label={`근거 ${footnote(id)}`}>
                          {footnote(id)}
                        </a>
                      </sup>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {variant && (
            <section
              aria-labelledby="concept-variant"
              className="mt-10 border-l-2 border-[var(--editorial-accent)] bg-[var(--editorial-surface)] px-5 py-5 sm:px-6"
            >
              <h2 id="concept-variant" className="text-sm font-semibold text-[var(--editorial-accent)]">
                {NETWORK_LABELS[variant.network] ?? variant.network}에서는
              </h2>
              {variant.hasEquivalent ? (
                variant.localName && (
                  <p className="mt-3 text-lg font-semibold text-[var(--editorial-strong)]">
                    {variant.localName}
                  </p>
                )
              ) : (
                <p className="mt-3 text-sm font-semibold text-[var(--editorial-muted)]">
                  이 체인에는 같은 개념이 따로 없어요
                </p>
              )}
              <p className="mt-2 text-[17px] leading-8 text-[var(--editorial-ink)]">
                {variant.summary}
              </p>
              {variant.description && (
                <p className="mt-3 text-[15px] leading-7 text-[var(--editorial-muted)]">
                  {variant.description}
                </p>
              )}
            </section>
          )}

          {/* ② 보통 — 나에게 해당하는 정도. 내 역할 한 줄만, 나머지는 접어 둔다 */}
          {concept.audience?.length ? (
            <AudienceRows
              audience={concept.audience}
              myRole={myRole}
              onChooseRole={() => onOpen('my-path')}
            />
          ) : null}

          {floatCurrentConcept && completionCard && portalRoot
            ? createPortal(completionCard, portalRoot)
            : null}

          {/* ③ 밋밋하게 — 더 알아보고 싶을 때. 카드 · 굵은 글씨 없이 작은 글자 링크로 */}
          <div className="mt-14 space-y-8 border-t border-[var(--editorial-line)] pt-8">
            {ecosystem && (
              <ConceptRecentChanges
                conceptId={concept.id}
                chainName={chainName}
                updates={ecosystem.updates}
              />
            )}
            <TextLinks title="이 개념을 사용하는 실습" ids={concept.caseIds} data={data} onOpen={onOpen} />
            <div id={CONCEPT_SKILLS_ID} className="scroll-mt-24">
              <TextLinks
                title="이 개념이 들어간 에이전트 스킬"
                ids={concept.skillIds}
                data={data}
                onOpen={onOpen}
              />
            </div>
            <TextLinks title="참고 자료" ids={concept.resourceIds} data={data} onOpen={onOpen} />
          </div>
        </div>

        <aside
          aria-label="학습 행동과 근거"
          className="min-w-0 lg:sticky lg:top-8 lg:self-start lg:pt-12"
        >
          {/* 행동은 맨 위 — 읽다가 언제든 완료 표시 · 지도 이동 */}
          {!floatCurrentConcept && completionCard}

          <div className={`grid gap-2 ${completionCard && !floatCurrentConcept ? 'mt-4' : ''}`}>
            <ConceptPosition
              title={concept.title}
              before={prerequisites.map((relation) => ({
                id: relation.id,
                title: byId.get(relation.id)!.title,
                reason: relation.reason ?? `${byId.get(relation.id)!.title}을(를) 알고 나면 이 개념이 더 잘 이해돼요.`,
              }))}
              after={related.flatMap((id) => {
                const item = findHubItem(data, id)
                return item ? [{ id, title: item.title, reason: item.summary }] : []
              })}
              isKnown={(id) => {
                const status = state?.progress[id]?.status
                return status === 'done' || status === 'known'
              }}
              prerequisitesOfId={(id) => {
                const item = byId.get(id)
                return item ? prerequisitesOf(item) : []
              }}
              onOpen={onOpen}
              onOpenInGraph={onOpenInGraph ? () => onOpenInGraph(concept.id) : undefined}
            />
            {concept.skillIds.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById(CONCEPT_SKILLS_ID)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="flex items-center justify-between gap-2 border border-[var(--editorial-line)] bg-[var(--editorial-surface)] px-4 py-3 text-left text-sm hover:border-[var(--editorial-accent)] hover:text-[var(--editorial-accent)]"
              >
                이 개념이 들어간 스킬 받기 <ArrowRight size={15} />
              </button>
            )}
          </div>

          {ecosystem && (
            <ConceptProjectsAside
              conceptId={concept.id}
              chainName={chainName}
              projects={ecosystem.projects}
            />
          )}

          {/* 근거는 펼친 채 맨 아래 — 핵심 포인트의 번호가 여기로 이어진다 */}
          {sources.length > 0 && (
            <section aria-labelledby="concept-sources" className="mt-8 border-t border-[var(--editorial-line)] pt-5">
              <h2 id="concept-sources" className="text-xs tracking-[0.14em] text-[var(--editorial-muted)]">
                근거 {sources.length}개
              </h2>
              <ol className="mt-3 divide-y divide-[var(--editorial-line)]">
                {sources.map((source, index) => (
                  <li
                    key={source.id}
                    id={`concept-source-${index + 1}`}
                    className="scroll-mt-24 py-3 first:pt-0"
                  >
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-sm text-[var(--editorial-ink)] hover:text-[var(--editorial-accent)]"
                    >
                      <span className="mr-1 text-[var(--editorial-secondary)]">{index + 1}</span>
                      {source.name} ↗
                    </a>
                    <p className="mt-1 text-xs leading-5 text-[var(--editorial-muted)]">
                      {[
                        ORIGIN_LABEL[source.origin],
                        source.materialType && MATERIAL_LABEL[source.materialType],
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      {source.reviewStatus === 'COMPARE_REQUIRED' && (
                        <span className="block text-[#8a5a1a]">내용 대조 필요</span>
                      )}
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </aside>
      </div>
    </article>
  )
}

/* 구조화 포인트가 없는 개념 — body 를 문장 단위 글머리표로 (긴 문단 한 덩어리보다 훑어 읽기 쉽게) */
export function bodyPoints(body: string): string[] {
  return body
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
}

function AudienceRows({
  audience,
  myRole,
  onChooseRole,
}: {
  audience: NonNullable<Concept['audience']>
  myRole: string | null
  onChooseRole: () => void
}) {
  const mine = audience.find((row) => row.role === myRole) ?? null
  const others = audience.filter((row) => row !== mine)
  const row = (item: (typeof audience)[number]) => (
    <div
      key={item.role}
      className="grid gap-1 border-b border-[var(--editorial-line)] py-3 last:border-b-0 sm:grid-cols-[160px_1fr] sm:gap-6"
    >
      <span className="text-sm text-[var(--editorial-strong)]">{ROLES[item.role].label}</span>
      <span className="text-sm text-[var(--editorial-ink)]">
        {LEVEL_LABEL[item.level]}. {item.note}
      </span>
    </div>
  )
  return (
    <section aria-labelledby="concept-audience" className="mt-12">
      <h2 id="concept-audience" className={SECTION_LABEL}>
        누구에게 해당하나요 <span className="font-normal tracking-normal">· 체이너리 해석</span>
      </h2>
      {mine ? (
        <p className="mt-4 text-[15px] leading-7 text-[var(--editorial-ink)]">
          <span className="mr-2 text-[var(--editorial-accent)]">내 역할 · {ROLES[mine.role].label}</span>
          {LEVEL_LABEL[mine.level]}. {mine.note}
        </p>
      ) : (
        <p className="mt-4 text-sm text-[var(--editorial-muted)]">
          역할을 고르면 나에게 얼마나 중요한지 한 줄로 보여 드려요.{' '}
          <button
            type="button"
            onClick={onChooseRole}
            className="text-[var(--editorial-ink)] underline decoration-[var(--editorial-line)] underline-offset-4 hover:text-[var(--editorial-accent)]"
          >
            내 역할 고르기
          </button>
        </p>
      )}
      {others.length > 0 && (
        <details className="group mt-3">
          <summary className="cursor-pointer text-sm text-[var(--editorial-muted)] hover:text-[var(--editorial-accent)]">
            {mine ? '다른 역할 보기' : '역할별로 보기'}
          </summary>
          <div className="mt-2 border-t border-[var(--editorial-line)]">{others.map(row)}</div>
        </details>
      )}
    </section>
  )
}

/* ③단계 연결 목록 — 제목: 링크 · 링크 · 링크 (카드 없이) */
function TextLinks({
  title,
  ids,
  data,
  onOpen,
}: {
  title: string
  ids: string[]
  data: HubData
  onOpen: (id: string) => void
}) {
  const items = ids.flatMap((id) => {
    const item = findHubItem(data, id)
    return item ? [item] : []
  })
  if (!items.length) return null
  return (
    <section>
      <h2 className={SECTION_LABEL}>{title}</h2>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onOpen(item.id)}
              title={item.summary}
              className="text-sm text-[var(--editorial-ink)] underline decoration-[var(--editorial-line)] underline-offset-4 hover:text-[var(--editorial-accent)]"
            >
              {item.title}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* 오른쪽 칸 맨 위 — 학습 지도(learning-map.tsx)와 같은 노드 모양을 세로로 간단히:
   먼저 알아야 할 개념(진한 테두리) → 지금 개념(채움) → 다음 개념(점선). 마친 개념은 ✓ 와 옅은 배경 */
/* 같은 칸(먼저 · 다음) 안의 개념끼리 선후 관계가 있으면 단계로 나눈다 — 합의 → 지분증명 처럼.
   단계 = 그 칸 안에서 자기보다 먼저 와야 하는 개념의 가장 긴 사슬. 같은 단계는 화살표 없이 나란히 */
export function positionLevels<T extends { id: string }>(
  items: T[],
  prerequisitesOfId: (id: string) => string[]
): T[][] {
  const inSet = new Set(items.map((item) => item.id))
  const depth = new Map<string, number>()
  const walk = (id: string, seen: Set<string>): number => {
    if (depth.has(id)) return depth.get(id)!
    if (seen.has(id)) return 0
    seen.add(id)
    const inner = prerequisitesOfId(id).filter((pre) => inSet.has(pre))
    const value = inner.length ? Math.max(...inner.map((pre) => walk(pre, seen))) + 1 : 0
    depth.set(id, value)
    return value
  }
  const levels: T[][] = []
  for (const item of items) (levels[walk(item.id, new Set())] ??= []).push(item)
  return levels.filter(Boolean)
}

interface PositionLink {
  id: string
  title: string
  reason: string
}

const MAP_NODE =
  'flex h-9 w-full items-center gap-2 border px-3 text-left text-[13px] transition-colors hover:border-[var(--editorial-accent)]'
const MAP_BAND = 'mb-1.5 text-[10px] tracking-[0.12em] text-[var(--editorial-muted)]'

function MapArrow() {
  return (
    <svg aria-hidden="true" width="12" height="22" viewBox="0 0 12 22" className="mx-auto my-1 block text-[var(--editorial-muted)]">
      <line x1="6" y1="0" x2="6" y2="16" stroke="currentColor" strokeWidth="1" />
      <path d="M2 14 L6 21 L10 14 z" fill="currentColor" />
    </svg>
  )
}

function ConceptPosition({
  title,
  before,
  after,
  isKnown,
  prerequisitesOfId,
  onOpen,
  onOpenInGraph,
}: {
  title: string
  before: PositionLink[]
  after: PositionLink[]
  isKnown: (id: string) => boolean
  prerequisitesOfId: (id: string) => string[]
  onOpen: (id: string) => void
  onOpenInGraph?: () => void
}) {
  // 칸 안에서도 선후가 있으면 단계마다 화살표로 잇는다
  const nodes = (items: PositionLink[], label: string, kind: 'before' | 'after') => (
    <div aria-label={label} role="group">
      {positionLevels(items, prerequisitesOfId).map((level, index) => (
        <Fragment key={level[0].id}>
          {index > 0 && <MapArrow />}
          {levelNodes(level, kind)}
        </Fragment>
      ))}
    </div>
  )
  const levelNodes = (items: PositionLink[], kind: 'before' | 'after') => (
    <ul className="space-y-1.5">
      {items.map((item) => {
        const done = isKnown(item.id)
        return (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onOpen(item.id)}
              title={item.reason}
              className={`${MAP_NODE} ${
                done
                  ? 'border-[var(--editorial-line)] bg-[var(--editorial-secondary-soft)] text-[var(--editorial-muted)]'
                  : kind === 'before'
                    ? 'border-[var(--editorial-ink)] bg-[var(--editorial-surface)] text-[var(--editorial-ink)]'
                    : 'border-dashed border-[var(--editorial-accent)] bg-[var(--editorial-surface)] text-[var(--editorial-accent)]'
              }`}
            >
              {done && (
                <span aria-label="마친 개념" className="w-4 shrink-0 text-[11px] text-[var(--editorial-secondary)]">
                  ✓
                </span>
              )}
              <span className="truncate">{item.title}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
  return (
    <section
      aria-labelledby="concept-position"
      className="border border-[var(--editorial-line)] bg-[var(--editorial-surface)] px-4 pb-3 pt-4"
    >
      <h2 id="concept-position" className="sr-only">
        학습 지도에서 위치
      </h2>
      {before.length > 0 && (
        <>
          <p className={MAP_BAND}>먼저 알아야 할 개념</p>
          {nodes(before, '먼저 읽으면 좋아요', 'before')}
          <MapArrow />
        </>
      )}
      <p
        aria-current="location"
        className={`${MAP_NODE} cursor-default border-[var(--editorial-accent)] bg-[var(--editorial-accent)] text-[var(--editorial-paper)] hover:border-[var(--editorial-accent)]`}
      >
        <span className="truncate font-medium">{title}</span>
        <span className="ml-auto shrink-0 text-[10px] tracking-[0.12em] opacity-80">지금 여기</span>
      </p>
      {after.length > 0 && (
        <>
          <MapArrow />
          <p className={MAP_BAND}>다음 개념</p>
          {nodes(after, '이어서 볼 개념', 'after')}
        </>
      )}
      {onOpenInGraph && (
        <button
          type="button"
          onClick={onOpenInGraph}
          className="mt-3 flex w-full items-center gap-2 border-t border-[var(--editorial-line)] pt-3 text-left text-[13px] text-[var(--editorial-muted)] hover:text-[var(--editorial-accent)]"
        >
          <ArrowLeft size={14} /> 학습 지도에서 위치 보기
        </button>
      )}
    </section>
  )
}
