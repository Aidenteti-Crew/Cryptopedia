import { z } from 'zod'

import { hubSchema, type ContentScope, type HubData } from './cryptopedia-hub'

/* ontology.json(블록체인 온톨로지, scripts/ontology 에서 추출) → 화면들이 읽는 HubData 모양.
   화면 20여 개는 그대로 두고 데이터 출처만 바꾼다 (plan/chainery-learning-3day-implementation-plan.md Phase B).

   · 개념 · 관계 · 체인별 차이 · 케이스 · 자료 · 스킬 · 출처 = ontology.json
   · 학습자용 문구(제목 · 요약 · 리드 · 포인트 · 대상 · 출처 · 관계 설명)는 hub.json 에 있는 개념이면 hub.json 것
     — 골격 규약 "학습자용 문구는 hub.json 에 따로 둔다" (scripts/ontology/blockchain-skeleton.json conventions)
   · 프로젝트 · 카테고리 = hub.json (ontology 에 없음). hub.json 의 예시 업데이트 시나리오는 넘기지 않는다

   관계 방향 (Cherry 규약): ontology 는 "from 이 to 의 <type>" — PREREQUISITE 면 from 이 to 의 선행.
   hub 는 개념 X 에 {id: Y, type} 를 달고, PREREQUISITE 면 "Y 가 X 의 선행"이다.
   골격 규약상 상위 → 하위(SUBTOPIC), 기반 → 확장(EXTENDS)도 학습 순서라 hub 에서는 PREREQUISITE 로 둔다
   (학습 지도 · 경로는 PREREQUISITE 만 본다). */

const nullable = <T extends z.ZodTypeAny>(schema: T) => schema.nullable().optional()

const ontologySchema = z.object({
  version: z.literal(2),
  networks: z.array(
    z.object({ key: z.string(), type: z.enum(['NETWORK', 'FAMILY']), families: z.array(z.string()) })
  ),
  concepts: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      summary: z.string(),
      description: nullable(z.string()),
      contentStatus: z.enum(['DRAFT', 'REVIEWED']).optional(),
      scope: z.array(z.string()),
      learner: nullable(
        z.object({
          body: nullable(z.string()),
          lede: nullable(z.string()),
          points: nullable(z.array(z.unknown())),
          audience: nullable(z.array(z.unknown())),
        })
      ),
    })
  ),
  relations: z.array(
    z.object({
      fromId: z.string(),
      toId: z.string(),
      type: z.enum(['SUBTOPIC', 'PREREQUISITE', 'EXTENDS', 'RELATED', 'CONTRADICTS']),
    })
  ),
  variants: z.array(z.record(z.string(), z.unknown())),
  sources: z.array(z.record(z.string(), z.unknown())),
  conceptSources: z.array(z.object({ conceptId: z.string(), sourceId: z.string() })),
  assets: z.array(
    z.object({ id: z.string(), kind: z.enum(['CASE', 'RESOURCE', 'SKILL']), payload: z.unknown() })
  ),
  assetConcepts: z.array(z.object({ assetId: z.string(), conceptId: z.string() })),
})

export type OntologyData = z.infer<typeof ontologySchema>

export function parseOntology(raw: unknown): OntologyData {
  return ontologySchema.parse(raw)
}

type HubConcept = HubData['concepts'][number]
type HubRelation = HubConcept['relations'][number]

const withoutNulls = (value: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== null && item !== undefined))

/* ontology scope(키 목록) → hub scope. [] = 모든 체인, evm = EVM 계열, 그 밖의 계열은 그 계열 네트워크들 */
export function hubScope(scope: string[], networks: OntologyData['networks']): ContentScope {
  if (!scope.length) return { kind: 'BLOCKCHAIN', chainIds: [] }
  if (scope.length === 1 && scope[0] === 'evm') return { kind: 'EVM', chainIds: [] }
  const chainIds = new Set<string>()
  for (const key of scope) {
    const network = networks.find((item) => item.key === key)
    if (network?.type === 'FAMILY')
      networks
        .filter((item) => item.type === 'NETWORK' && item.families.includes(key))
        .forEach((item) => chainIds.add(item.key))
    else chainIds.add(key)
  }
  return { kind: 'CHAIN', chainIds: [...chainIds].sort() }
}

/* 최상위 개념(상위가 없는 개념 = 목차의 장 8개). 장 제목 같은 개념이라 하위 개념의 선행으로 끌어오지 않는다 */
export function rootConceptIds(relations: OntologyData['relations'], conceptIds: string[]): Set<string> {
  const hasParent = new Set(relations.filter((r) => r.type === 'SUBTOPIC').map((r) => r.fromId))
  return new Set(conceptIds.filter((id) => !hasParent.has(id)))
}

/* 개념 X 의 hub 관계 — 선행이 앞, 같은 상대는 하나만 (선행 우선).
   roots 에 든 상위 개념은 선행이 아니라 '상위 분류'(RELATED)로 둔다 */
export function hubRelations(
  conceptId: string,
  relations: OntologyData['relations'],
  roots: ReadonlySet<string> = new Set()
): HubRelation[] {
  const out = new Map<string, HubRelation['type']>()
  const add = (id: string, type: HubRelation['type']) => {
    if (id === conceptId) return
    const current = out.get(id)
    if (current === 'PREREQUISITE') return
    if (type === 'PREREQUISITE' || !current) out.set(id, type)
  }
  for (const relation of relations) {
    const { fromId, toId, type } = relation
    if (type === 'PREREQUISITE' && toId === conceptId) add(fromId, 'PREREQUISITE')
    // 상위 개념 · 기반 개념은 먼저 배울 개념 (최상위 장은 제외)
    if ((type === 'SUBTOPIC' || type === 'EXTENDS') && fromId === conceptId)
      add(toId, type === 'SUBTOPIC' && roots.has(toId) ? 'RELATED' : 'PREREQUISITE')
    // 하위 개념 · 확장 개념은 이 개념 화면의 연결 개념으로
    if ((type === 'SUBTOPIC' || type === 'EXTENDS') && toId === conceptId) add(fromId, type)
    if (type === 'RELATED' || type === 'CONTRADICTS') {
      if (fromId === conceptId) add(toId, type)
      if (toId === conceptId) add(fromId, type)
    }
  }
  const order = { PREREQUISITE: 0, SUBTOPIC: 1, EXTENDS: 2, RELATED: 3, CONTRADICTS: 4 }
  return [...out.entries()]
    .map(([id, type]) => ({ id, type }))
    .sort((a, b) => order[a.type] - order[b.type])
}

export interface HubFromOntologyOptions {
  /** 최상위 장(8개)도 하위 개념의 선행 단계로 넣을지 — 기본 false (경로가 장 제목으로 길어지지 않게) */
  rootsAsSteps?: boolean
}

export function hubFromOntology(
  rawOntology: unknown,
  legacy: HubData,
  options: HubFromOntologyOptions = {}
): HubData {
  const onto = parseOntology(rawOntology)
  const roots = options.rootsAsSteps
    ? new Set<string>()
    : rootConceptIds(
        onto.relations,
        onto.concepts.map((concept) => concept.id)
      )
  const legacyConcepts = new Map(legacy.concepts.map((concept) => [concept.id, concept]))
  const assetKind = new Map(onto.assets.map((asset) => [asset.id, asset.kind]))
  const linked = (conceptId: string, kind: 'CASE' | 'RESOURCE' | 'SKILL') =>
    onto.assetConcepts
      .filter((link) => link.conceptId === conceptId && assetKind.get(link.assetId) === kind)
      .map((link) => link.assetId)
  const union = (...lists: string[][]) => [...new Set(lists.flat())]
  const conceptSources = (conceptId: string) =>
    onto.conceptSources.filter((item) => item.conceptId === conceptId).map((item) => item.sourceId)

  const concepts: HubConcept[] = onto.concepts.map((concept) => {
    const old = legacyConcepts.get(concept.id)
    const reasons = new Map((old?.relations ?? []).map((relation) => [relation.id, relation.reason]))
    const relations = hubRelations(concept.id, onto.relations, roots).map((relation) => {
      const reason = reasons.get(relation.id)
      return reason ? { ...relation, reason } : relation
    })
    const learner = concept.learner ?? {}
    return {
      id: concept.id,
      title: old?.title ?? concept.title,
      summary: old?.summary ?? concept.summary,
      scope: hubScope(concept.scope, onto.networks),
      sourceIds: old?.sourceIds ?? conceptSources(concept.id),
      body: old?.body ?? learner.body ?? concept.description ?? concept.summary,
      relations,
      resourceIds: union(old?.resourceIds ?? [], linked(concept.id, 'RESOURCE')),
      caseIds: union(old?.caseIds ?? [], linked(concept.id, 'CASE')),
      skillIds: union(old?.skillIds ?? [], linked(concept.id, 'SKILL')),
      ...(old?.lede ?? learner.lede ? { lede: (old?.lede ?? learner.lede)! } : {}),
      ...(old?.points ? { points: old.points } : {}),
      ...(old?.audience ? { audience: old.audience } : {}),
      contentStatus: concept.contentStatus ?? old?.contentStatus,
    } as HubConcept
  })

  // ontology.json 은 자료를 id 순으로 내보낸다 — 화면 목록은 hub.json 에서 정한 순서를 지킨다 (없는 것은 뒤에 id 순)
  const legacyOrder = new Map(
    [...legacy.resources, ...legacy.cases, ...legacy.skills].map((item, index) => [item.id, index])
  )
  const rank = (id: string) => legacyOrder.get(id) ?? Number.MAX_SAFE_INTEGER
  const payloads = (kind: 'CASE' | 'RESOURCE' | 'SKILL') =>
    onto.assets
      .filter((asset) => asset.kind === kind)
      .sort((a, b) => rank(a.id) - rank(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((asset) => asset.payload)

  return hubSchema.parse({
    version: 1,
    demo: true,
    sources: onto.sources.map(withoutNulls),
    categories: legacy.categories,
    projects: legacy.projects,
    resources: payloads('RESOURCE'),
    concepts,
    skills: payloads('SKILL'),
    cases: payloads('CASE'),
    // hub.json 의 updates 는 실제 소식이 아닌 예시 시나리오(isDemo) — 베타에서는 보이지 않는다 (12/09 결정 B).
    // 실제 개발 업데이트는 LIVE '개발 업데이트' 화면(수집 파이프라인)에 있다
    updates: [],
    variants: onto.variants.map(withoutNulls),
  })
}
