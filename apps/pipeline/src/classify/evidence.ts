import { toPlainText } from './prompt.js'
import type { ChangeLine } from './schema.js'

// The shortest quote accepted as evidence; shorter ones ("the", "Fuji") match almost any post.
const MIN_QUOTE_CHARS = 12

// Compare text as a reader sees it: same width, case, quotes and spacing, no markdown marks.
function normalize(value: string): string {
  return value
    .normalize('NFKC')
    // Markdown links and images read as their text: [ACP-194](https://...) -> ACP-194
    .replace(/!?\[([^\]]*)\]\([^)\s]*\)/g, '$1')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[*_`#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// True when the quote appears in the post. A quote the model shortened with "..." passes when
// every part of it appears, in order.
export function isQuoteIn(quote: string, plainBody: string): boolean {
  const body = normalize(plainBody)
  const parts = normalize(quote)
    .replace(/^["']+|["'.]+$/g, '')
    .split(/\.{3}|…/)
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.join('').length < MIN_QUOTE_CHARS) return false
  let from = 0
  for (const part of parts) {
    const at = body.indexOf(part, from)
    if (at === -1) return false
    from = at + part.length
  }
  return true
}

export interface CheckedChangeLine {
  text: string
  // Number of the source the line rests on; 1 is the post itself.
  source: number
  evidence: string
}

// Keeps the lines whose quote is really in the post, so no line on the page rests on words the
// model made up.
export function supportedChangeLines(
  lines: ChangeLine[],
  body: string | null
): { kept: CheckedChangeLine[]; dropped: number } {
  const plain = toPlainText(body ?? '')
  const kept = lines
    .filter((line) => isQuoteIn(line.evidence, plain))
    .map((line) => ({ text: line.text, source: 1, evidence: line.evidence }))
  return { kept, dropped: lines.length - kept.length }
}
