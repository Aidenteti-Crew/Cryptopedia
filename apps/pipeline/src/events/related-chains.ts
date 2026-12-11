// Chains an event is about, read from its own text. Fills content.chain_event.related_chains so
// the events page can offer a chip per chain: a Korean Web3 meetup about Ethereum is stored under
// the web3-kr feed but should also show under "Ethereum".
// Only chains the site has pages for, and only names that cannot mean anything else, so a word
// match is enough and no LLM call is needed. The feed's own chain is left out (it is already the
// row's chain).

const CHAIN_NAMES: [chain: string, pattern: RegExp][] = [
  ['avalanche', /\bavalanche\b|\bavax\b|\bteam1\b|아발란체|아발란시/i],
  [
    'ethereum',
    /\bethereum\b|\beth(?:seoul|korea|global|denver|cc|prague|taipei|tokyo|singapore|online)\b|\bdevcon(?:nect)?\b|이더리움/i,
  ],
  ['solana', /\bsolana\b|\bbreakpoint\b|솔라나/i],
]

export interface RelatedChainsText {
  title: string
  summary?: string | null
  organizer?: string | null
  tags?: string[]
}

export function relatedChains(event: RelatedChainsText, ownChain: string): string[] {
  const text = [event.title, event.summary ?? '', event.organizer ?? '', ...(event.tags ?? [])].join('\n')
  const own = ownChain.trim().toLowerCase()
  return CHAIN_NAMES.filter(([chain, pattern]) => chain !== own && pattern.test(text)).map(
    ([chain]) => chain
  )
}
