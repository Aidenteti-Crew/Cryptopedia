import { describe, expect, it } from 'vitest'

import {
  DefiLlamaProtocolsAdapter,
  pickProtocols,
  type DefiLlamaProtocol,
} from '../src/adapters/defillama-protocols-adapter.js'
import { backfillInput, xHandle } from '../src/bin/backfill-x.js'
import type { SourceConfig } from '../src/config/source-config.js'

const location = { chainName: 'Ethereum', limit: 3, excludeCategories: ['CEX'] }

const p = (slug: string, tvl: number, extra: Partial<DefiLlamaProtocol> = {}): DefiLlamaProtocol => ({
  name: slug,
  slug,
  url: `https://${slug}.example`,
  description: `${slug} description`,
  category: 'Lending',
  chains: ['Ethereum'],
  chainTvls: { Ethereum: tvl },
  ...extra,
})

const filler = Array.from({ length: 100 }, (_, i) => p(`other-${i}`, 0, { chains: ['Base'], chainTvls: { Base: 1 } }))

describe('pickProtocols', () => {
  it('keeps the largest by TVL on the chain, one per parent, and leaves out exchanges', () => {
    const picked = pickProtocols(
      [
        p('binance-cex', 999, { category: 'CEX' }),
        p('aave-v2', 50, { parentProtocol: 'parent#aave' }),
        p('aave-v3', 90, { parentProtocol: 'parent#aave' }),
        p('lido', 80, { category: 'Liquid Staking' }),
        p('jito', 70, { chains: ['Solana'], chainTvls: { Solana: 70 } }),
        p('uniswap', 60, { category: 'Dexs' }),
        p('tiny', 1),
        p('zero', 0),
      ],
      location
    )
    expect(picked.map((x) => x.slug)).toEqual(['aave-v3', 'lido', 'uniswap'])
  })
})

describe('DefiLlamaProtocolsAdapter', () => {
  const source = {
    url: 'https://defillama.com/chain/ethereum',
    chain: 'ethereum',
    adapter: 'DEFILLAMA_PROTOCOLS',
    defillama: location,
  } as unknown as SourceConfig

  const respond = (body: unknown) => async () => new Response(JSON.stringify(body), { status: 200 })

  it('maps protocols to projects that link back to DefiLlama', async () => {
    const adapter = new DefiLlamaProtocolsAdapter(respond([p('lido', 80, { category: 'Liquid Staking' }), ...filler]))
    const result = await adapter.collect(source, {})
    expect(result.projects).toEqual([
      {
        externalKey: 'defillama:lido',
        name: 'lido',
        category: 'Liquid Staking',
        developer: null,
        websiteUrl: 'https://lido.example/',
        documentationUrl: null,
        description: 'lido description',
        chains: ['Ethereum'],
        sourceUrl: 'https://defillama.com/protocol/lido',
      },
    ])
    expect(JSON.parse(result.cursor.value!)).toEqual(['defillama:lido'])
  })

  it('removes only projects DefiLlama no longer lists, not ones that dropped in rank', async () => {
    const cursor = { value: JSON.stringify(['defillama:dropped-rank', 'defillama:delisted']) }
    const adapter = new DefiLlamaProtocolsAdapter(respond([p('lido', 80), p('dropped-rank', 0), ...filler]))
    const result = await adapter.collect(source, cursor)
    expect(result.removedKeys).toEqual(['defillama:delisted'])
    expect(JSON.parse(result.cursor.value!)).toEqual(['defillama:dropped-rank', 'defillama:lido'])
  })

  it('fails loudly on an error or a suspiciously short list', async () => {
    await expect(
      new DefiLlamaProtocolsAdapter(async () => new Response('no', { status: 503 })).collect(source, {})
    ).rejects.toThrow('HTTP 503')
    await expect(new DefiLlamaProtocolsAdapter(respond([p('lido', 1)])).collect(source, {})).rejects.toThrow(
      'unexpected response'
    )
  })
})

describe('backfill-x helpers', () => {
  it('reads the handle from an x.com source and searches its posts since a date', () => {
    expect(xHandle({ url: 'https://x.com/ethereumfndn' })).toBe('ethereumfndn')
    expect(xHandle({ url: 'https://x.com/a/status/1' })).toBeNull()
    expect(backfillInput('solana', '2026-11-28', 120)).toEqual({
      searchTerms: ['from:solana since:2026-11-28'],
      sort: 'Latest',
      maxItems: 120,
    })
    expect(backfillInput('solana', '2026-11-28', 200, '2026-12-08').searchTerms).toEqual([
      'from:solana since:2026-11-28 until:2026-12-08',
    ])
  })
})
