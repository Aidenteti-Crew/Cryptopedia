import { ACP_STATUSES, type AcpStatus } from '../adapters/acp-github-adapter.js'

export const LIFECYCLE_STAGES = ['PROPOSED', 'ACCEPTED', 'ACTIVATED', 'STALE'] as const
export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number]

// 제안 · 확정 · 적용 · 중단. Decided from the proposal document's own status, never by the LLM.
export const STAGE_BY_ACP_STATUS: Record<AcpStatus, LifecycleStage> = {
  Proposed: 'PROPOSED',
  Implementable: 'ACCEPTED',
  Activated: 'ACTIVATED',
  Stale: 'STALE',
}

export interface IncludedRelease {
  name: string
  url: string
}

export interface ProtocolStage {
  stage: LifecycleStage
  evidence: string
  sourceUrl: string
  proposalCreatedAt: string | null
  proposalUpdatedAt: string | null
  includedIn: IncludedRelease | null
}

export interface AcpHeader {
  number: number
  status: AcpStatus
  createdAt: string | null
  updatedAt: string | null
}

function headerLine(body: string, label: string): string | undefined {
  return new RegExp(`^${label}: (.+)$`, 'm').exec(body)?.[1]?.trim()
}

// Reads the header lines AcpGitHubAdapter writes above every ACP document (eventBody). Bodies
// from any other source have no such header and give null.
export function parseAcpHeader(body: string): AcpHeader | null {
  const number = headerLine(body, 'ACP')
  const status = ACP_STATUSES.find((s) => s === headerLine(body, 'Status'))
  if (!number || !/^\d+$/.test(number) || !status) return null
  return {
    number: Number(number),
    status,
    createdAt: headerLine(body, 'Created') ?? null,
    updatedAt: headerLine(body, 'Updated') ?? null,
  }
}

/* ── EIP · ERC · SIMD (GitProposalsAdapter) — 문서의 상태를 같은 네 단계로 ── */

export type ProposalPrefix = 'EIP' | 'ERC' | 'SIMD'

/** 문서 상태 → 단계. 모르는 상태는 null (단계 칸을 그리지 않는다)
 *  EIP · ERC: Draft · Review · Last Call = 제안, Final = 확정(Core · Networking EIP 는 메인넷 적용까지 마친 것이라 적용),
 *  Living = 확정, Stagnant · Withdrawn = 중단.
 *  SIMD: Idea · Draft · Review = 제안, Accepted · Implemented · Living = 확정, Activated = 적용, Stagnant · Withdrawn = 중단. */
export function stageOfProposal(
  prefix: ProposalPrefix,
  status: string,
  category: string | null
): LifecycleStage | null {
  const s = status.trim().toLowerCase()
  if (prefix === 'SIMD') {
    if (['idea', 'draft', 'review'].includes(s)) return 'PROPOSED'
    if (['accepted', 'implemented', 'living'].includes(s)) return 'ACCEPTED'
    if (s === 'activated') return 'ACTIVATED'
    if (['stagnant', 'withdrawn'].includes(s)) return 'STALE'
    return null
  }
  if (['draft', 'review', 'last call'].includes(s)) return 'PROPOSED'
  if (s === 'final') {
    const protocolLevel = prefix === 'EIP' && ['core', 'networking'].includes((category ?? '').toLowerCase())
    return protocolLevel ? 'ACTIVATED' : 'ACCEPTED'
  }
  if (s === 'living') return 'ACCEPTED'
  if (['stagnant', 'withdrawn'].includes(s)) return 'STALE'
  return null
}

export interface ProposalHeader {
  /** EIP-7928, SIMD-0326 */
  label: string
  status: string
  stage: LifecycleStage
  createdAt: string | null
  updatedAt: string | null
}

// Reads the header lines GitProposalsAdapter writes above every proposal document.
export function parseProposalHeader(body: string): ProposalHeader | null {
  const label = headerLine(body, 'Proposal')
  const status = headerLine(body, 'Status')
  const stage = LIFECYCLE_STAGES.find((s) => s === headerLine(body, 'Stage'))
  if (!label || !/^(EIP|ERC|SIMD)-\d+$/.test(label) || !status || !stage) return null
  return {
    label,
    status,
    stage,
    createdAt: headerLine(body, 'Created') ?? null,
    updatedAt: headerLine(body, 'Updated') ?? null,
  }
}

export function protocolStageFromProposal(header: ProposalHeader, documentUrl: string): ProtocolStage {
  return {
    stage: header.stage,
    evidence: `Status: ${header.status}`,
    sourceUrl: documentUrl,
    proposalCreatedAt: header.createdAt,
    proposalUpdatedAt: header.updatedAt,
    includedIn: null,
  }
}

export function protocolStageFromAcp(
  header: AcpHeader,
  documentUrl: string,
  includedIn: IncludedRelease | null
): ProtocolStage {
  return {
    stage: STAGE_BY_ACP_STATUS[header.status],
    evidence: `Status: ${header.status}`,
    sourceUrl: documentUrl,
    proposalCreatedAt: header.createdAt,
    proposalUpdatedAt: header.updatedAt,
    includedIn,
  }
}

// avalanchego notes list the ACPs an upgrade activates as links to their documents
// ("Helicon activates the following ... ACPs: - [ACP-267](…/ACPs/267-uptime-…/README.md)").
// Plain mentions ("ACP-176 gas target" in a metrics line) are not inclusion, so only links count.
export function acpDocumentLinkPattern(acpNumber: number): string {
  return `avalanche-foundation/ACPs/(blob|tree)/[^/"\\s)]+/ACPs/${acpNumber}-`
}

function isStableTag(releaseUrl: string): boolean {
  const tag = releaseUrl.split('/releases/tag/')[1] ?? ''
  return tag !== '' && !tag.includes('-')
}

// The release that first included the proposal: a stable release over its Fuji pre-release
// (tag "v1.15.0" over "v1.15.0-fuji"), then the earliest.
export function pickIncludingRelease(
  candidates: { name: string; url: string; publishedAt: Date }[]
): IncludedRelease | null {
  const sorted = [...candidates].sort(
    (a, b) =>
      Number(isStableTag(b.url)) - Number(isStableTag(a.url)) ||
      a.publishedAt.getTime() - b.publishedAt.getTime()
  )
  const first = sorted[0]
  return first ? { name: first.name, url: first.url } : null
}
