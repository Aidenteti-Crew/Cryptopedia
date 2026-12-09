import { z } from 'zod'

import type { ConceptPage } from './api'
import type { InventoryItem } from './workshop-mock'

const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const ids = z.array(id).default([])
export const scopeSchema = z
  .object({
    kind: z.enum(['BLOCKCHAIN', 'EVM', 'CHAIN']),
    chainIds: ids,
  })
  .superRefine((scope, context) => {
    if (scope.kind === 'CHAIN' && scope.chainIds.length === 0) {
      context.addIssue({ code: 'custom', message: 'Chain-specific content needs a chain' })
    }
  })

const base = {
  id,
  title: z.string().min(1),
  summary: z.string().min(1),
  scope: scopeSchema,
  sourceIds: z.array(id).min(1),
}
const relations = z.object({
  id,
  type: z.enum(['SUBTOPIC', 'PREREQUISITE', 'EXTENDS', 'RELATED', 'CONTRADICTS']),
  /** 왜 이어지는지 한 문장 — 개념 화면의 '먼저 읽으면 좋아요' 카드에 쓴다 */
  reason: z.string().min(1).optional(),
})

/* 개념 화면(핵심 개념 > 개념 상세)의 구조화 필드 — 모두 선택. 없으면 body 문단을 그대로 보여 준다.
   points 의 sourceIds 는 그 개념의 sourceIds 안에서만 고른다 (cryptopedia-hub.test 가 확인). */
const conceptPoint = z.object({ text: z.string().min(1), sourceIds: ids })
const conceptAudience = z.object({
  /** 맞춤 경로의 역할 id (lib/learner/tracks.ts ROLES) — 내 역할 줄을 강조할 때 맞춘다 */
  role: z.enum(['newbie', 'junior', 'middle', 'senior', 'pm', 'bd', 'research']),
  level: z.enum(['HIGH', 'MEDIUM', 'LOW']),
  note: z.string().min(1),
})
const sourceSchema = z.object({
  id,
  name: z.string().min(1),
  url: z.string().url(),
  origin: z.enum(['OFFICIAL', 'STANDARD', 'COMMUNITY', 'CURATED']),
  materialType: z.enum(['DOCS', 'ACADEMY', 'ACP', 'TOOL', 'STANDARD']).optional(),
  reviewStatus: z.enum(['CHECKED', 'COMPARE_REQUIRED']).optional(),
  checkedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  reviewNote: z.string().min(1).optional(),
})
/* 케이스 · 스킬 공개 상태 — 사람이 검토한 것만 PUBLISHED. 값이 없으면 준비 중(검토 안 된 새 항목이 실수로 공개되지 않게).
   준비 중 항목은 목록에 '준비 중' 카드로만 보이고, 연결 링크 · 맞춤 경로 · 목표에서는 빠진다 (filterHubForChain) */
const publishStatus = z.enum(['PUBLISHED', 'COMING_SOON']).default('COMING_SOON')
export type PublishStatus = z.infer<typeof publishStatus>

const variantSchema = z.object({
  conceptId: id,
  /** 네트워크(avalanche · ethereum · solana …) 또는 계열(evm · svm · move) */
  network: id,
  /** false = 이 체인에는 대응하는 개념이 없다 */
  hasEquivalent: z.boolean(),
  localName: z.string().nullable().default(null),
  summary: z.string().min(1),
  description: z.string().nullable().default(null),
  contentStatus: z.enum(['DRAFT', 'REVIEWED']).optional(),
})
export type HubVariant = z.infer<typeof variantSchema>

export const hubSchema = z
  .object({
    version: z.literal(1),
    demo: z.literal(true),
    sources: z.array(sourceSchema),
    categories: z.array(z.object({ id, title: z.string().min(1), summary: z.string() })),
    projects: z.array(
      z.object({
        ...base,
        categoryId: id,
        detail: z.string(),
        website: z.string().url(),
        conceptIds: ids,
        caseIds: ids,
        skillIds: ids,
        resourceIds: ids,
      })
    ),
    resources: z.array(
      z.object({
        ...base,
        kind: z.enum(['DOCS', 'COURSE', 'CODE', 'ARTICLE', 'TOOL']),
        body: z.string(),
        conceptIds: ids,
        caseIds: ids,
        skillIds: ids,
        projectIds: ids,
      })
    ),
    concepts: z.array(
      z.object({
        ...base,
        /** 온톨로지에서 새로 온 개념은 아직 출처가 없을 수 있다 — 화면은 출처 목록을 비워 둔다 */
        sourceIds: ids,
        body: z.string(),
        relations: z.array(relations),
        resourceIds: ids,
        caseIds: ids,
        skillIds: ids,
        /** 제목 아래 두세 문장 리드 — 없으면 summary */
        lede: z.string().min(1).optional(),
        /** 핵심 포인트 — 문장마다 근거(출처) 번호를 단다 */
        points: z.array(conceptPoint).optional(),
        /** 누구에게 해당하나요 — 체이너리 해석 */
        audience: z.array(conceptAudience).optional(),
        /** DRAFT = 체이너리 초안(사람 검토 전) · REVIEWED = 검토 끝 */
        contentStatus: z.enum(['DRAFT', 'REVIEWED']).optional(),
      })
    ),
    skills: z.array(
      z.object({
        ...base,
        type: z.enum(['prompt', 'mcp', 'skill']),
        environment: z.string().min(1),
        content: z.string().min(1),
        inputs: z.array(z.string()).min(1),
        outputs: z.array(z.string()).min(1),
        checks: z.array(z.string()).min(1),
        resourceIds: ids,
        conceptIds: ids,
        status: publishStatus,
      })
    ),
    cases: z.array(
      z.object({
        ...base,
        level: z.enum(['BEGINNER', 'INTERMEDIATE']),
        minutes: z.number().int().positive(),
        outcome: z.string().min(1),
        steps: z
          .array(
            z.object({
              title: z.string().min(1),
              body: z.string(),
              conceptIds: ids,
              resourceIds: ids,
            })
          )
          .min(1),
        skillIds: z.array(id).min(1),
        projectIds: ids,
        checks: z.array(z.string()).min(1),
        status: publishStatus,
      })
    ),
    updates: z.array(
      z.object({
        ...base,
        date: z.string().datetime(),
        category: z.enum(['NETWORK', 'TOOL', 'KNOWLEDGE']),
        change: z.string(),
        action: z.string(),
        isDemo: z.literal(true),
        impacts: z.array(z.object({ id, reason: z.string().min(1) })).min(1),
      })
    ),
    /** 체인별 차이 — 공통 개념이 이 체인(또는 계열)에서 어떻게 다른지. ontology.json 의 variants */
    variants: z.array(variantSchema).default([]),
  })
  .superRefine((data, context) => {
    const groups = ['projects', 'resources', 'concepts', 'skills', 'cases', 'updates'] as const
    const all = [
      ...data.projects,
      ...data.resources,
      ...data.concepts,
      ...data.skills,
      ...data.cases,
      ...data.updates,
    ]
    const unique = new Set<string>()
    for (const item of [...data.sources, ...data.categories, ...all]) {
      if (unique.has(item.id))
        context.addIssue({ code: 'custom', message: `Duplicate id: ${item.id}` })
      unique.add(item.id)
    }
    const sets = Object.fromEntries(
      groups.map((group) => [group, new Set(data[group].map((item) => item.id))])
    )
    const sourceIds = new Set(data.sources.map((source) => source.id))
    const categoryIds = new Set(data.categories.map((category) => category.id))
    const contentIds = new Set(all.map((item) => item.id))
    const check = (owner: string, refs: string[], target: Set<string>) => {
      for (const ref of refs)
        if (!target.has(ref)) {
          context.addIssue({ code: 'custom', message: `${owner}: unknown reference ${ref}` })
        }
    }
    for (const item of all) {
      check(item.id, item.sourceIds, sourceIds)
      for (const [key, target] of Object.entries({
        conceptIds: sets.concepts,
        resourceIds: sets.resources,
        caseIds: sets.cases,
        skillIds: sets.skills,
        projectIds: sets.projects,
      })) {
        if (key in item) check(item.id, (item as unknown as Record<string, string[]>)[key], target)
      }
    }
    for (const project of data.projects) check(project.id, [project.categoryId], categoryIds)
    for (const concept of data.concepts)
      check(
        concept.id,
        concept.relations.map((relation) => relation.id),
        sets.concepts
      )
    for (const study of data.cases)
      for (const step of study.steps) {
        check(study.id, step.conceptIds, sets.concepts)
        check(study.id, step.resourceIds, sets.resources)
      }
    for (const update of data.updates)
      check(
        update.id,
        update.impacts.map((impact) => impact.id),
        contentIds
      )
  })

/* hub.json 만 따로 읽을 때 — 모양만 검사한다. 개념 참조는 온톨로지 개념까지 합친 뒤(ontology-hub.ts) hubSchema 로 검사한다
   (hub.json 의 자료 · 케이스가 온톨로지에만 있는 개념을 가리킬 수 있어서) */
export const hubFileSchema = hubSchema.innerType()

export type HubData = z.infer<typeof hubSchema>
export type ContentScope = z.infer<typeof scopeSchema>
export type HubItem =
  | HubData['projects'][number]
  | HubData['resources'][number]
  | HubData['concepts'][number]
  | HubData['skills'][number]
  | HubData['cases'][number]
  | HubData['updates'][number]
export type HubSkill = HubData['skills'][number]
export type HubCase = HubData['cases'][number]

// EVM support is explicit; a shared tool is never assumed to work on every chain.
const EVM_CHAINS = new Set(['avalanche', 'ethereum'])

/* 체인이 속한 계열 — ontology.json networks.families 와 같게 (ontology-hub.test 가 확인) */
export const CHAIN_FAMILIES: Record<string, string[]> = {
  avalanche: ['evm'],
  ethereum: ['evm'],
  solana: ['svm'],
  sui: ['move'],
}

/* 개념마다 이 체인에 맞는 차이 하나 — 네트워크 전용이 계열 것보다 우선 (가장 구체적인 것 하나) */
export function variantsForChain(variants: HubVariant[], chainId: string): HubVariant[] {
  const families = CHAIN_FAMILIES[chainId] ?? []
  const chosen = new Map<string, HubVariant>()
  for (const variant of variants) {
    if (variant.network === chainId) chosen.set(variant.conceptId, variant)
    else if (families.includes(variant.network) && !chosen.has(variant.conceptId))
      chosen.set(variant.conceptId, variant)
  }
  return [...chosen.values()]
}
/** 공개된 항목인지 — 상태가 없는 종류(개념 · 자료 · 프로젝트)는 항상 공개 */
export function isPublished(item: object): boolean {
  return !('status' in item) || item.status === 'PUBLISHED'
}

export function appliesToChain(scope: ContentScope, chainId: string): boolean {
  if (scope.kind === 'CHAIN') return scope.chainIds.includes(chainId)
  if (scope.chainIds.length > 0 && !scope.chainIds.includes(chainId)) return false
  return scope.kind === 'BLOCKCHAIN' || EVM_CHAINS.has(chainId)
}

export function filterHubForChain(data: HubData, chainId: string): HubData {
  const available = <T extends { scope: ContentScope }>(items: T[]) =>
    items.filter((item) => appliesToChain(item.scope, chainId))
  const filtered = {
    ...data,
    projects: available(data.projects),
    resources: available(data.resources),
    concepts: available(data.concepts),
    // 준비 중 스킬은 화면 어디에도 보이지 않는다 (케이스는 데이터에 남고, 실습 메뉴 자체가 TBA)
    skills: available(data.skills).filter(isPublished),
    cases: available(data.cases),
    updates: available(data.updates),
  }
  const ids = new Set(
    [
      ...filtered.projects,
      ...filtered.resources,
      ...filtered.concepts,
      ...filtered.skills,
      ...filtered.cases,
      ...filtered.updates,
    ]
      // 준비 중 케이스 · 스킬은 어디서도 링크하지 않는다 — 목록의 '준비 중' 카드로만 남는다
      .filter(isPublished)
      .map((item) => item.id)
  )
  const refs = (values: string[]) => values.filter((value) => ids.has(value))
  return {
    ...filtered,
    projects: filtered.projects.map((item) => ({
      ...item,
      conceptIds: refs(item.conceptIds),
      resourceIds: refs(item.resourceIds),
      caseIds: refs(item.caseIds),
      skillIds: refs(item.skillIds),
    })),
    resources: filtered.resources.map((item) => ({
      ...item,
      conceptIds: refs(item.conceptIds),
      projectIds: refs(item.projectIds),
      caseIds: refs(item.caseIds),
      skillIds: refs(item.skillIds),
    })),
    concepts: filtered.concepts.map((item) => ({
      ...item,
      relations: item.relations.filter((relation) => ids.has(relation.id)),
      resourceIds: refs(item.resourceIds),
      caseIds: refs(item.caseIds),
      skillIds: refs(item.skillIds),
    })),
    skills: filtered.skills.map((item) => ({
      ...item,
      conceptIds: refs(item.conceptIds),
      resourceIds: refs(item.resourceIds),
    })),
    cases: filtered.cases.map((item) => ({
      ...item,
      skillIds: refs(item.skillIds),
      projectIds: refs(item.projectIds),
      steps: item.steps.map((step) => ({
        ...step,
        conceptIds: refs(step.conceptIds),
        resourceIds: refs(step.resourceIds),
      })),
    })),
    updates: filtered.updates
      .map((item) => ({ ...item, impacts: item.impacts.filter((impact) => ids.has(impact.id)) }))
      .filter((item) => item.impacts.length > 0),
    variants: variantsForChain(data.variants, chainId).filter((variant) =>
      ids.has(variant.conceptId)
    ),
  }
}

export function findHubItem(data: HubData, id: string): HubItem | undefined {
  return [
    ...data.projects,
    ...data.resources,
    ...data.concepts,
    ...data.skills,
    ...data.cases,
    ...data.updates,
  ].find((item) => item.id === id)
}

export function scopeLabel(scope: ContentScope) {
  return scope.kind === 'BLOCKCHAIN'
    ? '블록체인 공통'
    : scope.kind === 'EVM'
      ? 'EVM 공통'
      : scope.chainIds.map((chain) => CHAIN_NAMES[chain] ?? chain).join(' · ')
}

/* 범위 배지의 체인 이름 — chains.json 의 name 과 같게 */
const CHAIN_NAMES: Record<string, string> = {
  avalanche: 'Avalanche',
  ethereum: 'Ethereum',
  solana: 'Solana',
}

export function asWorkshopItem(skill: HubSkill): InventoryItem {
  return {
    id: skill.id,
    title: skill.title,
    type: skill.type,
    category: scopeLabel(skill.scope),
    source: 'builtin',
    updatedAt: '2026-10-10',
    summary: skill.summary,
    content: skill.content,
  }
}

export function asConceptPage(concept: HubData['concepts'][number], data: HubData): ConceptPage {
  return {
    slug: concept.id,
    node: concept.title,
    title: concept.title,
    section: 'BASICS',
    menuLabel: concept.title,
    aliases: [],
    meta: { updated: null, verified: false, source: 'Chainery', contributors: [] },
    overview: { definition: concept.summary, body: concept.body },
    cherries: [],
    references: [],
    childConcepts: concept.relations.flatMap((relation) => {
      const related = data.concepts.find((item) => item.id === relation.id)
      return related
        ? [
            {
              label: related.title,
              node: related.id,
              relation: relation.type,
              why: null,
              hasPage: true,
            },
          ]
        : []
    }),
  }
}

/* 모든 스킬에 공통으로 붙는 작업 원칙 — 예전 '출처·적용 범위' 개념을 에이전트용 수칙으로 옮긴 것 */
export const SKILL_PRINCIPLES = [
  '공식 출처라는 사실과 지금 작업에 적용할 수 있다는 사실은 별개입니다. 적용 체인·네트워크·버전을 따로 확인합니다.',
  '결과에는 근거로 쓴 출처 주소, 확인한 날짜, 지원 환경을 함께 남깁니다.',
]

export function buildSkillMarkdown(skill: HubSkill, data: HubData): string {
  const sources = skill.sourceIds.map((id) => data.sources.find((source) => source.id === id)!)
  return [
    '---',
    `name: ${skill.id}`,
    `description: ${JSON.stringify(skill.summary)}`,
    '---',
    '',
    `# ${skill.title}`,
    '',
    '> Chainery · 검토용 작업 지침. 다운로드는 원격 설치나 실행을 수행하지 않습니다.',
    '',
    `적용 범위: ${scopeLabel(skill.scope)}`,
    `환경: ${skill.environment}`,
    '',
    '## 입력',
    ...skill.inputs.map((input) => `- ${input}`),
    '',
    '## 수행 지침',
    skill.content,
    '',
    '## 결과물',
    ...skill.outputs.map((output) => `- ${output}`),
    '',
    '## 완료 확인',
    ...skill.checks.map((check) => `- [ ] ${check}`),
    '',
    '## 작업 원칙',
    ...SKILL_PRINCIPLES.map((principle) => `- ${principle}`),
    '',
    '## 출처',
    ...sources.map((source) => `- [${source.name}](${source.url})`),
    '',
  ].join('\n')
}

export function buildCaseBundle(study: HubCase, selectedIds: string[], data: HubData): string {
  const selected = data.skills.filter(
    (skill) => selectedIds.includes(skill.id) && study.skillIds.includes(skill.id)
  )
  if (selected.length === 0) throw new Error('다운로드할 스킬을 선택하세요.')
  return [
    `# ${study.title}`,
    '',
    '> Chainery · 에이전트용 지식·스킬 묶음',
    '',
    study.outcome,
    '',
    '## 학습 순서',
    ...study.steps.map((step, index) => `${index + 1}. ${step.title}: ${step.body}`),
    '',
    '## 케이스 완료 확인',
    ...study.checks.map((check) => `- [ ] ${check}`),
    '',
    ...selected.map((skill) => buildSkillMarkdown(skill, data)),
  ].join('\n')
}

export const HUB_ENTRY_IDS = new Set([
  'practice',
  'skill-graph',
  'skill-library',
  'official-docs',
  'code-reference',
  'builder-articles',
  'mcp-tools',
  'glossary',
])
export function isHubEntry(id: string) {
  return HUB_ENTRY_IDS.has(id) || /^(project|resource|concept|skill|case|change)-/.test(id)
}
