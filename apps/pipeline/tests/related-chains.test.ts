import { describe, expect, it } from 'vitest'

import { relatedChains } from '../src/events/related-chains.js'

describe('relatedChains', () => {
  it('finds the chains an event names, in English or Korean', () => {
    expect(relatedChains({ title: 'Ethereum Seoul Meetup' }, 'web3-kr')).toEqual(['ethereum'])
    expect(relatedChains({ title: '솔라나 개발자 밋업', summary: '이더리움 빌더도 환영' }, 'web3-kr')).toEqual([
      'ethereum',
      'solana',
    ])
    expect(relatedChains({ title: 'ETHSeoul 2027 Hackathon' }, 'web3-kr')).toEqual(['ethereum'])
    expect(relatedChains({ title: 'Builder night', organizer: 'Team1 Korea' }, 'web3-kr')).toEqual(['avalanche'])
    expect(relatedChains({ title: 'Meetup', tags: ['solana'] }, 'web3-kr')).toEqual(['solana'])
  })

  it("leaves out the feed's own chain and words that only look like a chain name", () => {
    expect(relatedChains({ title: 'Avalanche Summit', summary: 'Solana and Avalanche' }, 'avalanche')).toEqual([
      'solana',
    ])
    expect(relatedChains({ title: 'Something about ethics and methods' }, 'web3-kr')).toEqual([])
    expect(relatedChains({ title: 'Snow avalanches in the Alps', summary: null }, 'web3-kr')).toEqual([])
  })
})
