import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { contentEntrySchema, type ContentEntry } from '@/lib/cryptopedia-types'

import { WhatChangedSection } from './update-explanation-section'

const entry = (overrides: Partial<ContentEntry>): ContentEntry =>
  ({
    id: 'u1',
    title: '검증자 가동률 기준을 80%에서 90%로',
    summary: '요약',
    kind: 'UPDATE',
    subKind: 'ACP',
    sourceUrl: 'https://github.com/avalanche-foundation/ACPs/blob/main/ACPs/267-x/README.md',
    ...overrides,
  }) as ContentEntry

test('무엇이 바뀌나요 lists each line with a source number that links to the source', () => {
  const html = renderToStaticMarkup(
    <WhatChangedSection
      entry={entry({
        whatChanged: [
          { text: '보상을 받는 최소 가동률이 80%에서 90%로 올라요.', source: 1, evidence: 'at least 90% uptime' },
          { text: '업그레이드 뒤 시작하는 스테이킹부터 적용돼요.', source: 1, evidence: 'applies to staking periods' },
        ],
      })}
    />
  )
  assert.match(html, />무엇이 바뀌나요</)
  assert.match(html, /보상을 받는 최소 가동률이 80%에서 90%로 올라요\./)
  assert.match(html, /aria-label="근거 1: ACP 원문 열기"/)
  assert.match(html, /title="at least 90% uptime"/)
  // One source list entry, however many lines rest on it.
  assert.equal(html.match(/근거 1 ·/g)?.length, 1)
  assert.match(html, />ACP 원문</)
})

test('nothing is shown for an update without lines', () => {
  assert.equal(renderToStaticMarkup(<WhatChangedSection entry={entry({})} />), '')
})

test('the content schema accepts the new fields and older snapshots without them', () => {
  const base = { id: 'u', title: 't', summary: 's', kind: 'UPDATE' }
  assert.equal(contentEntrySchema.safeParse(base).success, true)
  assert.equal(
    contentEntrySchema.safeParse({
      ...base,
      whatChanged: [{ text: 'a', source: 1, evidence: 'b' }],
    }).success,
    true
  )
  assert.equal(
    contentEntrySchema.safeParse({ ...base, whatChanged: [{ text: 'a', source: 0, evidence: 'b' }] }).success,
    false
  )
})
