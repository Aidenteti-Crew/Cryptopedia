import { describe, expect, it } from 'vitest'

import { isQuoteIn, supportedChangeLines } from '../src/classify/evidence.js'
import { classificationSchema } from '../src/classify/schema.js'

const POST = `<h2>Motivation</h2><p>Validators must be <strong>online</strong> for at least 90% of their
staking period to receive rewards, up from the current 80%.</p>
<p>The new requirement applies only to staking periods that start after the activation.</p>`

describe('isQuoteIn', () => {
  it('finds a quote across tags, spacing, case and curly quotes', () => {
    const plain = POST.replace(/<[^>]+>/g, ' ')
    expect(isQuoteIn('validators must be online for at least 90% of their staking period', plain)).toBe(true)
    expect(isQuoteIn('“Validators must be online for at least 90%”.', plain)).toBe(true)
  })

  it('accepts a quote shortened with an ellipsis only when its parts appear in order', () => {
    const plain = POST.replace(/<[^>]+>/g, ' ')
    expect(isQuoteIn('Validators must be online … up from the current 80%', plain)).toBe(true)
    expect(isQuoteIn('up from the current 80% ... Validators must be online', plain)).toBe(false)
  })

  it('reads markdown links as their text, as the reader sees them', () => {
    const notes = '- [ACP-194](https://github.com/x/194/README.md) C-Chain Async Execution\n- **All Mainnet nodes must upgrade**'
    expect(isQuoteIn('ACP-194 C-Chain Async Execution', notes)).toBe(true)
    expect(isQuoteIn('All Mainnet nodes must upgrade', notes)).toBe(true)
  })

  it('rejects made-up or too short quotes', () => {
    const plain = POST.replace(/<[^>]+>/g, ' ')
    expect(isQuoteIn('Validators must be online for at least 95%', plain)).toBe(false)
    expect(isQuoteIn('90%', plain)).toBe(false)
  })
})

describe('supportedChangeLines', () => {
  it('keeps lines backed by the post, numbers them as source 1 and counts the rest', () => {
    const result = supportedChangeLines(
      [
        { text: '보상 기준이 80%에서 90%로 올라요.', evidence: 'at least 90% of their staking period to receive rewards' },
        { text: '수수료가 절반으로 줄어요.', evidence: 'Fees are cut in half for every transaction' },
      ],
      POST
    )
    expect(result).toEqual({
      kept: [
        { text: '보상 기준이 80%에서 90%로 올라요.', source: 1, evidence: 'at least 90% of their staking period to receive rewards' },
      ],
      dropped: 1,
    })
  })
})

describe('classificationSchema tech lines', () => {
  it('keeps well-formed lines, drops malformed ones and caps the count', () => {
    const parsed = classificationSchema.parse({
      category: 'TECH_UPDATE',
      importance: 3,
      summary_ko: '요약',
      tech: {
        network: 'MAINNET',
        what_changed: [
          { text: 'a', evidence: 'x' },
          { text: '', evidence: 'x' },
          'not an object',
          { text: 'b', evidence: 'y' },
          { text: 'c', evidence: 'z' },
          { text: 'd', evidence: 'w' },
          { text: 'e', evidence: 'v' },
        ],
      },
    })
    expect(parsed.tech?.what_changed.map((l) => l.text)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('treats a broken list as empty', () => {
    const parsed = classificationSchema.parse({
      category: 'TECH_UPDATE',
      importance: 3,
      summary_ko: '요약',
      tech: { network: 'MAINNET', what_changed: 'none' },
    })
    expect(parsed.tech?.what_changed).toEqual([])
  })
})
