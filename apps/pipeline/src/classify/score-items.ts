import { z } from 'zod'

import { extractJsonObject } from './classify-article.js'
import type { LlmClient } from './llm-client.js'
import { IMPORTANCE_RUBRIC } from './rubric.js'

// Batch importance scoring for rows that never pass through article classification: the project
// directory and calendar events. Only importance (and a one-line reason) comes from the model;
// names, dates and places stay exactly as the source published them.

export type ScoreKind = 'PROJECT' | 'EVENT'

export interface ScoreItem {
  id: string
  // Plain facts shown to the model, one item per entry.
  facts: Record<string, string | string[] | boolean | null>
}

export interface ItemScore {
  importance: number
  reason: string
}

/** 체인 id → 글에 쓰는 이름 (web3-kr 처럼 체인이 아닌 피드는 그대로 둔다) */
const CHAIN_NAMES: Record<string, string> = {
  avalanche: 'Avalanche',
  ethereum: 'Ethereum',
  solana: 'Solana',
  'web3-kr': 'the Korean Web3 community',
}
export const chainDisplayName = (chain: string) =>
  CHAIN_NAMES[chain] ?? chain.charAt(0).toUpperCase() + chain.slice(1)

// What is being rated differs; the scale is the shared IMPORTANCE_RUBRIC. The chain is the one the
// rows belong to — the prompt said "Avalanche" for every chain until 12/12, so Ethereum and Solana
// projects were marked down for not being on Avalanche.
const SUBJECT: Record<ScoreKind, (chain: string) => string> = {
  PROJECT: (chain) =>
    `You rate each project listed in the ${chain} ecosystem directory, from the given facts and what you know about it. Judge its relevance and impact for people following ${chain}, not global fame alone; never mark a project down for not being on another chain. If you do not know the project, rely on the facts.`,
  EVENT: (chain) =>
    `You rate each ${chain} ecosystem event (meetup, workshop, hackathon, conference), using only the given facts. Do not reward an event for being in the past or the future; rate what it is.`,
}

function systemPrompt(kind: ScoreKind, chain = 'avalanche'): string {
  return `${SUBJECT[kind](chainDisplayName(chain))}
${IMPORTANCE_RUBRIC}
Reply with ONE JSON object and nothing else: {"scores": [{"id": string, "importance": integer 1-5, "reason": importance_reason}]}
Return exactly one entry for every input id, with the id copied unchanged.`
}

const replySchema = z.object({
  scores: z.array(
    z.object({
      id: z.string(),
      importance: z.coerce
        .number()
        .min(1)
        .max(5)
        .transform((n) => Math.round(n)),
      reason: z.string().trim().min(1).max(500),
    })
  ),
})

function parseScores(text: string, ids: Set<string>): Map<string, ItemScore> {
  const parsed = replySchema.safeParse(extractJsonObject(text))
  if (!parsed.success) {
    throw new Error(`score reply does not match the schema: ${parsed.error.issues[0]?.message}`)
  }
  const scores = new Map<string, ItemScore>()
  for (const s of parsed.data.scores) {
    // Ignore ids the model invented; a missing id just stays unscored for the next run.
    if (ids.has(s.id)) scores.set(s.id, { importance: s.importance, reason: s.reason })
  }
  if (scores.size === 0) throw new Error('score reply contains none of the requested ids')
  return scores
}

export function scoreSystemPrompt(kind: ScoreKind, chain = 'avalanche'): string {
  return systemPrompt(kind, chain)
}

export async function scoreBatch(
  llm: LlmClient,
  kind: ScoreKind,
  items: ScoreItem[],
  chain = 'avalanche'
): Promise<Map<string, ItemScore>> {
  const ids = new Set(items.map((i) => i.id))
  const user = JSON.stringify(items.map((i) => ({ id: i.id, ...i.facts })))
  const first = await llm.complete(systemPrompt(kind, chain), user)
  try {
    return parseScores(first, ids)
  } catch (error) {
    const problem = error instanceof Error ? error.message : String(error)
    const second = await llm.complete(
      systemPrompt(kind, chain),
      `${user}\n\nYour previous reply was rejected: ${problem}. Reply again with ONE valid JSON object.`
    )
    return parseScores(second, ids)
  }
}
