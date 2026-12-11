import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  CONCEPT_CATALOG,
  conceptPromptLines,
  conceptsForChain,
  keepChainConcepts,
} from '../src/classify/concept-catalog.js'
import { buildUserMessage } from '../src/classify/prompt.js'

const ONTOLOGY = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../web/public/cryptopedia/ontology.json'
)

describe('concept catalog', () => {
  it('matches the web ontology concepts (minus navigation groups)', () => {
    const ontology = JSON.parse(readFileSync(ONTOLOGY, 'utf8')) as {
      navigation: { id: string }[]
      concepts: { id: string; nameEn: string; scope: string[] }[]
    }
    const groups = new Set(ontology.navigation.map((item) => `concept-${item.id}`))
    const expected = ontology.concepts
      .filter((concept) => !groups.has(concept.id))
      .map(({ id, nameEn, scope }) => ({ id, name: nameEn, scope }))
    expect(CONCEPT_CATALOG).toEqual(expected)
  })

  it('offers each chain only its own and shared concepts', () => {
    const ids = (chain: string) => conceptsForChain(chain).map((concept) => concept.id)
    expect(ids('solana')).toContain('concept-pda')
    expect(ids('solana')).not.toContain('concept-evm')
    expect(ids('solana')).not.toContain('concept-c-chain')
    expect(ids('ethereum')).toContain('concept-evm')
    expect(ids('ethereum')).toContain('concept-blob')
    expect(ids('ethereum')).not.toContain('concept-p-chain')
    expect(ids('avalanche')).toContain('concept-c-chain')
    expect(ids('avalanche')).toContain('concept-node')
  })

  it("keeps at most three known ids of the post's chain", () => {
    expect(
      keepChainConcepts(
        ['concept-node', 'concept-c-chain', 'made-up', 7, 'concept-node', 'concept-validator', 'concept-consensus', 'concept-rpc'],
        'solana'
      )
    ).toEqual(['concept-node', 'concept-validator', 'concept-consensus'])
    expect(keepChainConcepts('concept-node', 'solana')).toEqual([])
    expect(keepChainConcepts(undefined, 'solana')).toEqual([])
  })

  it('lists the chain concepts in the message the model reads', () => {
    const message = buildUserMessage({
      title: 'Agave v4.5.0',
      url: 'https://example.test',
      author: null,
      body: 'notes',
      publishedAt: new Date('2026-12-08T00:00:00Z'),
      sourceName: 'Agave Releases',
      contentKind: 'RELEASE',
      chain: 'solana',
    })
    expect(message).toContain(`Concepts:\n${conceptPromptLines('solana')}\n---`)
    expect(message).toContain('concept-pda (Program Derived Address)')
    expect(message).not.toContain('concept-c-chain')
  })
})
