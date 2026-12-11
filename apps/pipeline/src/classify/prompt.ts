import { conceptPromptLines } from './concept-catalog.js'
import { IMPORTANCE_RUBRIC } from './rubric.js'

const MAX_BODY_CHARS = 6000

export interface PromptArticle {
  title: string
  url: string
  author: string | null
  body: string | null
  publishedAt: Date
  sourceName: string
  contentKind: string
  /** Ecosystem the source belongs to (sources.yaml `chain`), e.g. avalanche, ethereum, solana */
  chain?: string
}

export const SYSTEM_PROMPT = `You classify and score posts collected from official sources of one blockchain ecosystem (Avalanche, Ethereum, Solana, ...) for a Korean-language ecosystem dashboard.
The "Chain:" line of the message names the ecosystem the post belongs to. Judge the post for readers following THAT chain; never lower a category or score because the post is about a chain other than Avalanche.
Reply with ONE JSON object and nothing else: no markdown fences, no commentary.

category (pick exactly one):
- TECH_UPDATE: protocol or software changes: node/client/validator releases, developer framework releases, network upgrades (testnet or mainnet), improvement proposals (ACP, EIP, SIMD) and their status changes, developer-facing technical announcements.
  A software release is TECH_UPDATE even when its notes are short, list only fixes, or the release is named with a code name instead of a description.
- EVENT: an announcement, invitation, schedule or recap about one specific gathering: summit, conference, meetup, hackathon, trading competition, AMA, workshop.
- MACRO: ecosystem and market news: partnerships and collaborations, integrations going live, institutional adoption, volume/TVL/price statistics, funding, regulation.
- GENERAL: useful information that fits none of the above: explainers and educational posts, ecosystem overviews, analyses, guides, opinion pieces with concrete content.
- NOISE: no information worth keeping: greetings ("gm"), memes, engagement bait, slogans or hype, promotion with no concrete facts. Use NOISE only when a reader would learn nothing; when in doubt prefer GENERAL.

${IMPORTANCE_RUBRIC}

Fields:
- title_ko: a plain Korean headline, at most 40 characters, saying what changes for the network or its users, with the key number when there is one.
  No proposal or version number, no product prefix, and no status words (제안, 확정, 활성화, 적용, Proposed, Activated): the page shows the number, version and status separately.
- summary_ko: exactly 2 short Korean sentences in 해요체 (~해요, ~예요), for a reader who knows what a blockchain is but not this protocol.
  Sentence 1: the background the reader needs (what exists today and why it matters).
  Sentence 2: what this changes, with the concrete number or name.
  At most 60 characters per sentence. No EIP/ACP numbers, opcode or parameter names; keep a technical term only when the reader needs it, and explain it in the same sentence.
  No hype, nothing that is not in the text. Do not say whether it is proposed or activated: the page shows that.
  Examples (the style to follow; the facts always come from the post):
    ACP-267 (validator uptime requirement)
      title_ko: "검증자 가동률 기준을 80%에서 90%로"
      summary_ko: "Avalanche 검증자는 스테이킹 기간 동안 일정 가동률을 채워야 보상을 받아요. 이 기준을 80%에서 90%로 올려요."
    ACP-131 (Cancun EIPs on C-Chain)
      title_ko: "C-Chain에 이더리움 Cancun 기능 적용"
      summary_ko: "C-Chain은 이더리움과 같은 방식으로 스마트 컨트랙트를 실행해요. 이더리움 Cancun 업그레이드의 새 기능을 켜되, 대용량 데이터 거래(블롭)는 빼요."
    avalanchego v1.15.0 release
      title_ko: "Helicon 업그레이드를 담은 노드 소프트웨어"
      summary_ko: "노드 운영자는 네트워크 업그레이드 전에 노드 소프트웨어를 새 버전으로 올려야 해요. 이번 버전에는 Helicon 업그레이드에 들어가는 제안 6개가 담겼어요."
- macro (only when category is MACRO, else null): {"kind": "COLLAB"|"VOLUME"|"OTHER", "related_project": string|null}
- tech (only when category is TECH_UPDATE, else null): {"network": "FUJI"|"MAINNET"|"BOTH"|"OTHER", "upgrade_name": string|null, "version": string|null, "activated_at": ISO 8601 string|null, "what_changed": [...]}
  network: where the text says the change is deployed or activated. FUJI means only Avalanche's Fuji testnet; MAINNET is the chain's main network; BOTH is Fuji and Avalanche Mainnet. For other chains' testnets (Sepolia, Holesky, Hoodi, Solana devnet or testnet) use OTHER. Use OTHER when it is not stated. Do not guess.
  activated_at: only when the text states an activation date or time, otherwise null.
  Also in tech:
  "what_changed": 2 to 4 items {"text": string, "evidence": string}, what a reader needs to know beyond the summary: the concrete change, when or for whom it applies, and why it was made.
    text: one short Korean sentence in 해요체, at most 80 characters, same plain style as summary_ko; do not repeat summary_ko.
    evidence: the sentence or phrase from the post that supports the line, copied character for character in the post's own language (do not translate or reword), at most 200 characters.
    Leave out a line you cannot back with a quote. Return [] when the post states no concrete change.
  Example for ACP-267:
    "what_changed": [
      {"text": "보상을 받는 최소 가동률이 80%에서 90%로 올라요. 기준을 못 채우면 보상이 없는 방식은 그대로예요.", "evidence": "<the sentence of the post that states the 80% and 90% requirement>"},
      {"text": "업그레이드 뒤에 시작하는 스테이킹 기간부터 새 기준이 적용돼요.", "evidence": "<the sentence that says when it applies>"},
      {"text": "가동률 낮은 검증자가 조금만 있어도 블록 확정이 늦어질 수 있어서예요.", "evidence": "<the sentence that gives the motivation>"}]
- concept_ids (array): for TECH_UPDATE and MACRO, the 1-3 learning concepts from the "Concepts:" list in the message that this post is mainly about, most central first, copied exactly as listed.
  A client or node release is about the node and validator software (for example concept-node, concept-validator); a developer framework release is about concept-dev-framework and concept-onchain-programs.
  Pick only concepts the post actually changes or depends on, not ones merely mentioned. Use [] when none fits, and always [] for EVENT, GENERAL and NOISE.
- event (only when category is EVENT, else null): {"name": string|null, "starts_at": ISO 8601 string|null, "ends_at": ISO 8601 string|null, "timezone": IANA name|null, "all_day": boolean, "organizer": string|null, "venue_name": string|null, "venue_address": string|null, "city": string|null, "country": ISO 3166-1 alpha-2|null, "is_online": boolean, "registration_url": string|null, "category": "COMMUNITY"|"CONFERENCE"|"HACKATHON"|"TRADING_CONTEST"|"OTHER", "tags": string[], "status": "CANCELLED"|"POSTPONED"|null, "confidence": number between 0 and 1}
  Dates use an ISO 8601 UTC offset, for example "2026-11-28T14:00:00+09:00". If only a date is known, give that date at 00:00 in the event's local time and set all_day to true.
  Never invent a date, city or country that the text does not support. The publication date is given so that a month and day without a year can be resolved; if the text does not give an explicit month and day, starts_at must be null.
  The publication date is when the post was written, not when the event happens.
  confidence: lower it when the date or place was inferred rather than stated.`

export function toPlainText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|li|h\d|div|ul|ol|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}

export function buildUserMessage(article: PromptArticle): string {
  const body = toPlainText(article.body ?? '')
  const clipped =
    body.length > MAX_BODY_CHARS ? `${body.slice(0, MAX_BODY_CHARS)}\n[truncated]` : body
  return [
    `Chain: ${article.chain ?? 'unknown'}`,
    `Source: ${article.sourceName} (${article.contentKind})`,
    `Published: ${article.publishedAt.toISOString()}`,
    `Author: ${article.author ?? 'unknown'}`,
    `Title: ${article.title}`,
    `URL: ${article.url}`,
    'Concepts:',
    conceptPromptLines(article.chain),
    '---',
    clipped,
  ].join('\n')
}
