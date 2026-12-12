import type { ContentEntry, EcosystemProject } from './cryptopedia-types'

/* 개념 ↔ LIVE 연결 — 개념 페이지의 "이 개념을 쓰는 프로젝트" · "이 개념의 최근 변화" 칸.

   프로젝트: 생태계 디렉터리의 카테고리로 정한다 (LLM 없이 표 하나). 개념에 딱 맞지 않는 카테고리
   (KYC · 결제 · 법정화폐 입금 · 엔터프라이즈 · 미니앱 등)는 일부러 비워 둔다 — 억지로 붙이지 않는다.
   업데이트: 수집 파이프라인 분류기가 붙인 conceptIds (apps/pipeline concept-catalog) 를 그대로 쓴다. */

export const PROJECT_CATEGORY_CONCEPTS: Record<string, string[]> = {
  Assets: ['concept-fungible-token'],
  'Tokenization Platforms': ['concept-token-standard', 'concept-fungible-token'],
  'Stablecoins as a Service': ['concept-stablecoin'],
  'Wallets and Account Abstraction': ['concept-wallet', 'concept-account-abstraction'],
  'Hardware Wallets': ['concept-wallet', 'concept-key-management'],
  Custody: ['concept-key-management'],
  'Analytics & Data': ['concept-indexing'],
  Indexers: ['concept-indexing'],
  Oracles: ['concept-oracle'],
  'Data Feeds': ['concept-oracle'],
  VRF: ['concept-oracle'],
  DeFi: ['concept-dex-amm'],
  'Token Aggregators': ['concept-dex-amm'],
  'Crosschain Solutions': ['concept-bridge', 'concept-cross-chain-messaging'],
  'Chain Abstraction': ['concept-cross-chain-messaging'],
  'RPC Endpoints': ['concept-rpc', 'concept-node'],
  'Validator Infrastructure': ['concept-validator', 'concept-node'],
  'Validator Marketplace': ['concept-validator'],
  Explorers: ['concept-block-explorer'],
  'Security Audits': ['concept-audit'],
  'Audit Firms': ['concept-audit'],
  'Security Tooling': ['concept-contract-vulnerability', 'concept-audit'],
  'Developer Tooling': ['concept-dev-framework', 'concept-testing'],
  'Development Infrastructure': ['concept-dev-framework'],
  'Blockchain as a Service': ['concept-appchain', 'concept-node'],
  x402: ['concept-agent-integration'],
  /* Ethereum · Solana 프로젝트는 DefiLlama 분야 이름을 쓴다 (pipeline DEFILLAMA_PROTOCOLS, 12/12) */
  Dexs: ['concept-dex-amm'],
  'Liquidity Manager': ['concept-dex-amm'],
  Lending: ['concept-oracle'],
  'Uncollateralized Lending': ['concept-oracle'],
  'Collateral Markets': ['concept-oracle'],
  CDP: ['concept-stablecoin', 'concept-oracle'],
  'CDP Manager': ['concept-stablecoin'],
  'Stablecoin Issuer': ['concept-stablecoin'],
  'Dual-Token Stablecoin': ['concept-stablecoin'],
  'Stablecoin Wrapper': ['concept-stablecoin'],
  'Liquid Staking': ['concept-proof-of-stake', 'concept-validator'],
  'Staking Pool': ['concept-proof-of-stake', 'concept-validator'],
  Restaking: ['concept-proof-of-stake', 'concept-validator'],
  'Liquid Restaking': ['concept-proof-of-stake'],
  Bridge: ['concept-bridge', 'concept-cross-chain-messaging'],
  'Canonical Bridge': ['concept-bridge', 'concept-rollup'],
  'Cross Chain Bridge': ['concept-bridge', 'concept-cross-chain-messaging'],
  RWA: ['concept-fungible-token', 'concept-token-standard'],
  Launchpad: ['concept-fungible-token'],
  'Prediction Market': ['concept-oracle'],
  Chain: ['concept-rollup'],
}

/* 개념 → 그 개념을 쓰는 프로젝트 분야들 (/projects?concept= 필터) */
export function categoriesForConcept(conceptId: string): string[] {
  return Object.entries(PROJECT_CATEGORY_CONCEPTS)
    .filter(([, concepts]) => concepts.includes(conceptId))
    .map(([category]) => category)
}

/* 개념 페이지 → 걸러진 프로젝트 목록 */
export function conceptProjectsHref(projectsPath: string, conceptId: string): string {
  return `${projectsPath}?concept=${encodeURIComponent(conceptId)}`
}

export function conceptsOfProject(project: Pick<EcosystemProject, 'category'>): string[] {
  return project.category ? (PROJECT_CATEGORY_CONCEPTS[project.category] ?? []) : []
}

/* 중요도 높은 순 → 이름 순. 상위 몇 개만 보여 주고 나머지는 프로젝트 화면에서 */
export function projectsForConcept(
  projects: EcosystemProject[],
  conceptId: string
): EcosystemProject[] {
  return projects
    .filter((project) => conceptsOfProject(project).includes(conceptId))
    .toSorted(
      (a, b) => (b.importance ?? 0) - (a.importance ?? 0) || a.name.localeCompare(b.name)
    )
}

/* 시험판(rc · beta · alpha) — prerelease 값이 비어 있는 피드가 많아 버전 이름으로도 본다 */
export function isPrerelease(update: Pick<ContentEntry, 'prerelease' | 'version'>): boolean {
  return update.prerelease === true || /-(rc|beta|alpha)\b/i.test(update.version ?? '')
}

/* 최신 순. 시험판은 뺀다 — 노드 릴리스의 rc · beta 가 칸을 덮지 않게 (정식판만 학습자에게 의미가 있다) */
export function updatesForConcept(updates: ContentEntry[], conceptId: string): ContentEntry[] {
  return updates
    .filter((update) => update.conceptIds?.includes(conceptId) && !isPrerelease(update))
    .toSorted((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
}
