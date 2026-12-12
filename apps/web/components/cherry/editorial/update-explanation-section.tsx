import { ArrowUpRight } from 'lucide-react'

import type { ContentEntry } from '@/lib/cryptopedia-types'
import { proposalKind } from '@/lib/development-discovery'

type ChangeLine = NonNullable<ContentEntry['whatChanged']>[number]

// The sources a line can point at, by number. Lines from the model always rest on the update's
// own page (1).
function sourceOf(entry: ContentEntry, n: number): { label: string; url: string } | null {
  if (n !== 1 || !entry.sourceUrl) return null
  const label =
    entry.subKind === 'ACP'
      ? `${proposalKind(entry.sourceUrl)} 원문`
      : entry.subKind === 'RELEASE'
        ? '릴리스 노트'
        : '원문'
  return { label, url: entry.sourceUrl }
}

function SourceNumber({ entry, line }: { entry: ContentEntry; line: ChangeLine }) {
  const source = sourceOf(entry, line.source)
  const mark = <sup className="ml-1 text-[11px] tabular-nums">{line.source}</sup>
  if (!source) return mark
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      title={line.evidence}
      aria-label={`근거 ${line.source}: ${source.label} 열기`}
      className="text-[var(--editorial-accent)] no-underline"
    >
      {mark}
    </a>
  )
}

// 무엇이 바뀌나요: each line rests on words of the source page, its number links there.
export function WhatChangedSection({ entry }: { entry: ContentEntry }) {
  const lines = entry.whatChanged ?? []
  if (!lines.length) return null
  const sources = [...new Set(lines.map((l) => l.source))]
    .map((n) => ({ n, source: sourceOf(entry, n) }))
    .filter((s): s is { n: number; source: { label: string; url: string } } => !!s.source)
  return (
    <section className="mt-8 border-t border-[var(--editorial-line)] pt-6">
      <h3 className="text-xs font-semibold tracking-wide text-[var(--editorial-accent)]">무엇이 바뀌나요</h3>
      <ul className="mt-4 space-y-3">
        {lines.map((line) => (
          <li
            key={line.text}
            className="relative break-keep pl-4 text-[15px] leading-[1.85] text-[var(--editorial-ink)] [overflow-wrap:anywhere] before:absolute before:left-0 before:top-[.8em] before:h-1 before:w-1 before:rounded-full before:bg-[var(--editorial-accent)]"
          >
            {line.text}
            <SourceNumber entry={entry} line={line} />
          </li>
        ))}
      </ul>
      {!!sources.length && (
        <ol className="mt-5 space-y-1 text-xs text-[var(--editorial-muted)]">
          {sources.map(({ n, source }) => (
            <li key={n}>
              근거 {n} ·{' '}
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[var(--editorial-accent)]"
              >
                {source.label}
                <ArrowUpRight size={12} aria-hidden />
              </a>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
