/* 맞춤 학습 경로의 정본 표 — 하는 일(역할) · 해본 것 · 목표.
   id 는 public/cryptopedia/hub.json 의 실제 id 를 쓴다 (tracks.test.ts 가 실재를 확인).
   목표(케이스)가 요구하는 개념은 여기 적지 않고 hub.json 의 케이스 단계에서 읽는다 — route.ts 참고.
   TRACKS 는 Avalanche 표, 다른 체인은 CHAIN_TRACKS (tracksFor). */

export type LearnerRole = 'newbie' | 'junior' | 'middle' | 'senior' | 'pm' | 'bd' | 'research'
export type ExperienceId =
  | 'wallet'
  | 'defi'
  | 'read-contract'
  | 'deploy'
  | 'rpc'
  | 'node'
  | 'used-chain'

/* 개념 뒤에 붙는 단계 — 케이스 실습 · 에이전트 스킬 · LIVE 화면 */
export type ExtraStep =
  | { kind: 'case'; id: string }
  | { kind: 'skill'; id: string }
  | { kind: 'screen'; id: 'projects' | 'events' | 'updates' }

export interface RoleInfo {
  label: string
  summary: string
}

export const ROLES: Record<LearnerRole, RoleInfo> = {
  newbie: { label: '블록체인 입문자', summary: '지갑도 아직 낯설어요' },
  junior: { label: '주니어 빌더', summary: '블록체인 개발 1~2년차' },
  middle: { label: '미들 빌더', summary: '블록체인 개발 3~5년차' },
  senior: { label: '시니어 빌더', summary: '블록체인 개발 5년 이상 · 아키텍처를 다뤄요' },
  pm: { label: '기획·PM', summary: '서비스와 기능을 설계해요' },
  bd: { label: 'BD·마케팅', summary: '파트너와 생태계를 연결해요' },
  research: { label: '리서치·투자', summary: '프로젝트를 분석하고 평가해요' },
}
export const ROLE_IDS = Object.keys(ROLES) as LearnerRole[]

/* 처음부터 쌓기 — 역할마다 목표 개념(선행 개념은 route.ts 가 자동으로 더한다)과 뒤에 붙는 것 */
export interface Track {
  name: string
  concepts: string[]
  extras: ExtraStep[]
}

export const TRACKS: Record<LearnerRole, Track> = {
  newbie: {
    name: '블록체인 기본기',
    concepts: [
      'concept-consensus',
      'concept-validator',
      'concept-evm',
      'concept-wallet',
      'concept-gas',
      'concept-network',
      'concept-c-chain',
    ],
    extras: [
      { kind: 'screen', id: 'projects' },
      { kind: 'case', id: 'case-ecosystem-research' },
    ],
  },
  junior: {
    name: 'EVM 빌더 기본기',
    concepts: [
      'concept-evm',
      'concept-wallet',
      'concept-gas',
      'concept-contract',
      'concept-testing',
      'concept-rpc',
      'concept-network',
      'concept-c-chain',
    ],
    extras: [
      { kind: 'case', id: 'case-first-contract' },
      { kind: 'skill', id: 'skill-contract-review' },
    ],
  },
  middle: {
    name: 'Avalanche 실전 개발',
    concepts: [
      'concept-contract',
      'concept-testing',
      'concept-rpc',
      'concept-network',
      'concept-c-chain',
      'concept-avalanche-l1',
    ],
    extras: [
      { kind: 'case', id: 'case-chain-reader' },
      { kind: 'skill', id: 'skill-chain-reader' },
      { kind: 'skill', id: 'skill-network-check' },
    ],
  },
  senior: {
    name: 'Avalanche 아키텍처',
    concepts: [
      'concept-p-chain',
      'concept-c-chain',
      'concept-x-chain',
      'concept-avalanche-l1',
      'concept-l1-validator',
      'concept-validator-manager',
    ],
    extras: [
      { kind: 'case', id: 'case-primary-network-map' },
      { kind: 'skill', id: 'skill-avalanche-mcp' },
    ],
  },
  pm: {
    name: '기획자를 위한 핵심 구조',
    concepts: [
      'concept-consensus',
      'concept-evm',
      'concept-wallet',
      'concept-gas',
      'concept-contract',
      'concept-avalanche-l1',
    ],
    extras: [{ kind: 'case', id: 'case-ecosystem-research' }],
  },
  bd: {
    name: '생태계 지형 파악',
    concepts: ['concept-c-chain', 'concept-avalanche-l1', 'concept-network'],
    extras: [
      { kind: 'screen', id: 'projects' },
      { kind: 'screen', id: 'events' },
      { kind: 'case', id: 'case-ecosystem-research' },
    ],
  },
  research: {
    name: '구조·검증 분석',
    concepts: [
      'concept-consensus',
      'concept-validator',
      'concept-p-chain',
      'concept-avalanche-l1',
      'concept-l1-validator',
      'concept-validator-manager',
    ],
    extras: [
      { kind: 'screen', id: 'updates' },
      { kind: 'skill', id: 'skill-primary-network-map' },
    ],
  },
}

/* 체인별 처음부터 쌓기 — 위 TRACKS 는 Avalanche 표(기본값). 다른 체인은 그 체인에서 보이는 개념 · 케이스 · 스킬로
   따로 둔다 (Avalanche 전용 개념은 다른 체인 hub 에서 빠져 경로가 비어 버리므로). learner.test 가 실재를 확인한다 */
const screen = (id: 'projects' | 'events' | 'updates'): ExtraStep => ({ kind: 'screen', id })
const caseStep = (id: string): ExtraStep => ({ kind: 'case', id })
const skillStep = (id: string): ExtraStep => ({ kind: 'skill', id })

export const CHAIN_TRACKS: Record<string, Record<LearnerRole, Track>> = {
  ethereum: {
    newbie: {
      name: '블록체인 기본기',
      concepts: ['concept-consensus', 'concept-validator', 'concept-wallet', 'concept-gas', 'concept-network', 'concept-native-token'],
      extras: [screen('projects'), caseStep('case-ethereum-fee-reader')],
    },
    junior: {
      name: 'EVM 빌더 기본기',
      concepts: ['concept-evm', 'concept-wallet', 'concept-gas', 'concept-contract', 'concept-testing', 'concept-rpc', 'concept-network'],
      extras: [caseStep('case-ethereum-first-contract'), skillStep('skill-contract-review')],
    },
    middle: {
      name: 'Ethereum 실전 개발',
      concepts: ['concept-contract', 'concept-testing', 'concept-rpc', 'concept-network', 'concept-fee-market', 'concept-event-log', 'concept-account-abstraction'],
      extras: [caseStep('case-ethereum-fee-reader'), skillStep('skill-chain-reader'), skillStep('skill-ethereum-fee-check')],
    },
    senior: {
      name: 'Ethereum 아키텍처',
      concepts: ['concept-node', 'concept-finality', 'concept-rollup', 'concept-blob', 'concept-account-abstraction', 'concept-network-upgrade'],
      extras: [skillStep('skill-ethereum-fee-check'), screen('updates')],
    },
    pm: {
      name: '기획자를 위한 핵심 구조',
      concepts: ['concept-consensus', 'concept-evm', 'concept-wallet', 'concept-gas', 'concept-contract', 'concept-rollup'],
      extras: [caseStep('case-ethereum-fee-reader')],
    },
    bd: {
      name: '생태계 지형 파악',
      concepts: ['concept-network', 'concept-rollup', 'concept-token-standard'],
      extras: [screen('projects'), screen('events'), skillStep('skill-ecosystem-research')],
    },
    research: {
      name: '구조·검증 분석',
      concepts: ['concept-consensus', 'concept-validator', 'concept-proof-of-stake', 'concept-finality', 'concept-fee-market', 'concept-blob'],
      extras: [screen('updates'), skillStep('skill-ecosystem-research')],
    },
  },
  solana: {
    newbie: {
      name: '블록체인 기본기',
      concepts: ['concept-consensus', 'concept-validator', 'concept-wallet', 'concept-gas', 'concept-network', 'concept-native-token'],
      extras: [screen('projects'), caseStep('case-solana-account-reader')],
    },
    junior: {
      name: 'Solana 빌더 기본기',
      concepts: ['concept-account-model', 'concept-wallet', 'concept-transaction', 'concept-contract', 'concept-pda', 'concept-testing', 'concept-rpc', 'concept-network'],
      extras: [caseStep('case-solana-first-program'), skillStep('skill-solana-program-review')],
    },
    middle: {
      name: 'Solana 실전 개발',
      concepts: ['concept-contract', 'concept-pda', 'concept-compute-unit', 'concept-fee-market', 'concept-rpc', 'concept-contract-deployment', 'concept-token-standard'],
      extras: [caseStep('case-solana-account-reader'), skillStep('skill-solana-account-reader'), skillStep('skill-solana-fee-check')],
    },
    senior: {
      name: 'Solana 아키텍처',
      concepts: ['concept-execution-environment', 'concept-account-model', 'concept-compute-unit', 'concept-finality', 'concept-validator', 'concept-upgradeable-contract'],
      extras: [skillStep('skill-solana-program-review'), screen('updates')],
    },
    pm: {
      name: '기획자를 위한 핵심 구조',
      concepts: ['concept-consensus', 'concept-wallet', 'concept-gas', 'concept-contract', 'concept-account-model', 'concept-token-standard'],
      extras: [caseStep('case-solana-account-reader')],
    },
    bd: {
      name: '생태계 지형 파악',
      concepts: ['concept-network', 'concept-token-standard', 'concept-dex-amm'],
      extras: [screen('projects'), screen('events'), skillStep('skill-ecosystem-research')],
    },
    research: {
      name: '구조·검증 분석',
      concepts: ['concept-consensus', 'concept-validator', 'concept-proof-of-stake', 'concept-finality', 'concept-fee-market', 'concept-compute-unit'],
      extras: [screen('updates'), skillStep('skill-ecosystem-research')],
    },
  },
}

/** 경로의 체인에 맞는 역할별 표 — 따로 없으면 Avalanche 표 */
export function tracksFor(chainId = 'avalanche'): Record<LearnerRole, Track> {
  return CHAIN_TRACKS[chainId] ?? TRACKS
}

/* 해본 것 — "얼마나 아세요?" 대신 해본 일로 묻고, 그만큼 개념을 이미 아는 것(known)으로 본다 */
export const EXPERIENCES: Record<ExperienceId, { label: string; known: string[] }> = {
  wallet: { label: '지갑을 만들어 써봤어요', known: ['concept-wallet'] },
  defi: { label: '토큰 전송·스왑·DeFi를 써봤어요', known: ['concept-wallet', 'concept-gas'] },
  'read-contract': {
    label: '컨트랙트 코드를 읽어봤어요',
    known: ['concept-evm', 'concept-contract'],
  },
  deploy: {
    label: '컨트랙트를 직접 배포해봤어요',
    known: [
      'concept-evm',
      'concept-contract',
      'concept-gas',
      'concept-testing',
      'concept-wallet',
      'concept-network',
    ],
  },
  rpc: {
    label: '앱에서 체인 데이터를 조회해봤어요 (RPC·SDK)',
    known: ['concept-evm', 'concept-rpc', 'concept-network'],
  },
  node: {
    label: '노드나 검증자를 운영해봤어요',
    known: ['concept-consensus', 'concept-validator'],
  },
  // 고른 체인을 써본 경험 — 라벨의 {chain} 은 설문에서 고른 체인 이름, 아는 개념은 체인마다 다르다
  'used-chain': { label: '{chain} 체인을 직접 써봤어요', known: [] },
}

const USED_CHAIN_KNOWN: Record<string, string[]> = {
  avalanche: ['concept-primary-network', 'concept-c-chain'],
  ethereum: ['concept-network', 'concept-wallet', 'concept-native-token'],
  solana: ['concept-network', 'concept-wallet', 'concept-native-token'],
}

export function experienceLabel(id: ExperienceId, chainName: string) {
  return EXPERIENCES[id].label.replace('{chain}', chainName)
}
export const EXPERIENCE_IDS = Object.keys(EXPERIENCES) as ExperienceId[]

/* 목표 이루기 — 고를 수 있는 케이스와, 목록에서 '추천'을 붙일 역할 */
export const GOAL_FIT: Record<string, LearnerRole[]> = {
  'case-first-contract': ['junior', 'newbie'],
  'case-chain-reader': ['junior', 'middle', 'senior'],
  'case-ecosystem-research': ['bd', 'pm', 'research'],
  'case-primary-network-map': ['research', 'middle', 'senior', 'bd'],
  'case-ethereum-first-contract': ['junior', 'newbie'],
  'case-ethereum-fee-reader': ['newbie', 'pm', 'research', 'middle'],
  'case-solana-first-program': ['junior', 'middle'],
  'case-solana-account-reader': ['newbie', 'junior', 'pm', 'research'],
}

/* 케이스가 아닌 목표 — 학습보다 바로 쓰기가 먼저인 사람. 꼭 필요한 개념 하나만 거치고 스킬로 간다 */
export const SPECIAL_GOALS: Record<
  string,
  { title: string; summary: string; concepts: string[]; extras: ExtraStep[] }
> = {
  'agent-skills': {
    title: '에이전트로 이 생태계 스킬 바로 써보기',
    summary: '공부는 최소로 — 이 생태계의 스킬을 받아 에이전트에게 맡겨요',
    concepts: ['concept-network'],
    extras: [
      { kind: 'skill', id: 'skill-avalanche-mcp' },
      { kind: 'skill', id: 'skill-network-check' },
      { kind: 'skill', id: 'skill-chain-reader' },
      { kind: 'skill', id: 'skill-ecosystem-research' },
      { kind: 'skill', id: 'skill-primary-network-map' },
      { kind: 'skill', id: 'skill-contract-review' },
      // 다른 체인의 스킬 — 경로의 체인 hub 에 없는 스킬은 route.ts 가 빼므로 체인마다 그 체인 것만 남는다
      { kind: 'skill', id: 'skill-ethereum-fee-check' },
      { kind: 'skill', id: 'skill-ethereum-testnet-check' },
      { kind: 'skill', id: 'skill-solana-account-reader' },
      { kind: 'skill', id: 'skill-solana-fee-check' },
      { kind: 'skill', id: 'skill-solana-program-review' },
      // 공식 제공 도구 — 지금 공개된 스킬은 이것뿐이다 (준비 중 스킬은 route.ts 가 뺀다)
      { kind: 'skill', id: 'skill-solana-mcp' },
      { kind: 'skill', id: 'skill-solana-dev' },
    ],
  },
}

export function knownFromExperience(
  experience: readonly ExperienceId[],
  chainId = 'avalanche'
): Set<string> {
  return new Set(
    experience.flatMap((id) =>
      id === 'used-chain' ? (USED_CHAIN_KNOWN[chainId] ?? []) : (EXPERIENCES[id]?.known ?? [])
    )
  )
}
