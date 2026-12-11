'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'

import {
  deleteFeedback,
  fetchFeedback,
  kindOf,
  setFeedbackStatus,
  type FeedbackItem,
  type FeedbackList,
  type FeedbackStatusFilter,
} from '@/lib/beta-feedback'
import { loginHref } from '@/lib/session'

import { PLATFORM_BODY_GAP, PLATFORM_MAIN, PlatformPageHeader } from './platform-page'
import { PlatformShell } from './platform-shell'

type LoadState =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'forbidden' }
  | { kind: 'error' }
  | { kind: 'ready'; data: FeedbackList }

const MUTED = 'text-sm text-[var(--editorial-muted)]'
const chip = 'inline-flex h-9 items-center gap-1.5 border px-3 text-sm transition-colors'
const chipOn = 'border-[var(--editorial-accent)] bg-[var(--editorial-accent)] text-[var(--editorial-on-accent)]'
const chipOff = 'border-[var(--editorial-line)] text-[var(--editorial-ink)] hover:border-[var(--editorial-accent)]'

const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

/* 베타 의견 — 관리자만 (권한은 API 가 확인한다). 새 의견부터, 처리하면 '완료'로 넘긴다 */
export function FeedbackAdminPage() {
  const [filter, setFilter] = useState<FeedbackStatusFilter>('NEW')
  const [state, setState] = useState<LoadState>({ kind: 'loading' })

  const load = useCallback(async (status: FeedbackStatusFilter) => {
    const result = await fetchFeedback(status)
    setState(result.kind === 'ok' ? { kind: 'ready', data: result.value } : result)
  }, [])

  useEffect(() => {
    void load(filter)
  }, [filter, load])

  const act = async (action: Promise<{ kind: string }>) => {
    const result = await action
    if (result.kind === 'ok') void load(filter)
    else window.alert('처리하지 못했어요. 잠시 뒤 다시 해 주세요.')
  }

  const counts = state.kind === 'ready' ? state.data.counts : null

  return (
    <PlatformShell>
      <main className={PLATFORM_MAIN}>
        <PlatformPageHeader eyebrow="Admin" title="베타 의견">
          블록체인 지식 화면의 &lsquo;의견 보내기&rsquo;로 들어온 의견이에요. 확인하고 처리했으면 완료로 넘겨 주세요.
        </PlatformPageHeader>
        <div className={`${PLATFORM_BODY_GAP} max-w-[820px] space-y-5`}>
          <div role="group" aria-label="상태별 보기" className="flex flex-wrap gap-2">
            {(
              [
                ['NEW', '새 의견', counts?.NEW],
                ['DONE', '완료', counts?.DONE],
                ['ALL', '전체', counts ? counts.NEW + counts.DONE : undefined],
              ] as const
            ).map(([value, label, count]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={`${chip} ${filter === value ? chipOn : chipOff}`}
              >
                {label}
                {count !== undefined && <span className="tabular-nums opacity-70">{count}</span>}
              </button>
            ))}
          </div>

          {state.kind === 'loading' && <p className={MUTED}>불러오는 중…</p>}
          {state.kind === 'signedOut' && (
            <p className={MUTED}>
              <Link href={loginHref('/admin/feedback')} className="text-[var(--editorial-accent)] hover:underline">
                로그인
              </Link>
              이 필요해요.
            </p>
          )}
          {state.kind === 'forbidden' && <p className={MUTED}>관리자만 볼 수 있어요.</p>}
          {state.kind === 'error' && <p className={MUTED}>불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>}
          {state.kind === 'ready' &&
            (state.data.items.length === 0 ? (
              <p className={MUTED}>{filter === 'NEW' ? '새 의견이 없어요.' : '의견이 없어요.'}</p>
            ) : (
              <ol className="space-y-3">
                {state.data.items.map((item) => (
                  <li key={item.id}>
                    <FeedbackCard
                      item={item}
                      onToggle={() => act(setFeedbackStatus(item.id, item.status === 'NEW' ? 'DONE' : 'NEW'))}
                      onDelete={() => {
                        if (window.confirm('이 의견을 지울까요? 되돌릴 수 없어요.')) void act(deleteFeedback(item.id))
                      }}
                    />
                  </li>
                ))}
              </ol>
            ))}
        </div>
      </main>
    </PlatformShell>
  )
}

function FeedbackCard({ item, onToggle, onDelete }: { item: FeedbackItem; onToggle: () => void; onDelete: () => void }) {
  const kind = kindOf(item.kind)
  return (
    <article
      className={`space-y-3 border border-[var(--editorial-line)] p-4 ${item.status === 'DONE' ? 'opacity-60' : ''}`}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--editorial-muted)]">
        <span className="text-sm text-[var(--editorial-strong)]">
          <span aria-hidden>{kind.emoji}</span> {kind.label}
        </span>
        <span>{dateFormat.format(new Date(item.createdAt))}</span>
        <span>{item.sentBy ?? '로그인 없이'}</span>
        {item.chainId && <span>체인 {item.chainId}</span>}
      </header>
      <p className="whitespace-pre-line break-words text-[15px] leading-7 text-[var(--editorial-ink)]">{item.message}</p>
      <footer className="flex flex-wrap items-center justify-between gap-2">
        {item.pagePath ? (
          <a
            href={item.pagePath}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-0 truncate text-xs text-[var(--editorial-accent)] hover:underline"
          >
            보낸 화면 {item.pagePath}
          </a>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onDelete} className={`${chip} ${chipOff}`}>
            지우기
          </button>
          <button type="button" onClick={onToggle} className={`${chip} ${item.status === 'NEW' ? chipOn : chipOff}`}>
            {item.status === 'NEW' ? '완료로' : '다시 새 의견으로'}
          </button>
        </div>
      </footer>
    </article>
  )
}
