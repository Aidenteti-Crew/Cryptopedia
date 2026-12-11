'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ExternalLink } from 'lucide-react'

import {
  EVENT_CHAIN_CHOICES,
  PREVIEW_FAILURES,
  applyPrefill,
  approvalBody,
  approveSuggestion,
  fetchPendingSuggestions,
  fetchSuggestionPreview,
  rejectSuggestion,
  type ApprovalForm,
  type EventPrefill,
  type PendingSuggestion,
} from '@/lib/event-suggestions'
import { loginHref } from '@/lib/session'

import { PLATFORM_BODY_GAP, PLATFORM_MAIN, PlatformPageHeader } from './platform-page'
import { PlatformShell } from './platform-shell'

type LoadState =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'forbidden' }
  | { kind: 'error' }
  | { kind: 'ready'; items: PendingSuggestion[] }

const MUTED = 'text-sm text-[var(--editorial-muted)]'
const INPUT =
  'mt-1.5 h-10 w-full border border-[var(--editorial-line)] bg-transparent px-3 text-sm text-[var(--editorial-ink)] focus:border-[var(--editorial-accent)] focus:outline-none'
const LABEL = 'block text-xs text-[var(--editorial-muted)]'

const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

/* 행사 제안 검토 — 관리자만 (권한은 API 가 확인한다. 화면은 결과에 따라 안내만).
   링크를 새 탭으로 열어 보고 제목 · 일시 · 장소 · 체인을 채워 승인하면 달력에 올라간다. 거부하면 제안이 지워진다. */
export function EventSuggestionAdminPage() {
  const [state, setState] = useState<LoadState>({ kind: 'loading' })

  const load = useCallback(async () => {
    const result = await fetchPendingSuggestions()
    setState(result.kind === 'ok' ? { kind: 'ready', items: result.value } : result)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const remove = (id: string) =>
    setState((current) =>
      current.kind === 'ready' ? { kind: 'ready', items: current.items.filter((item) => item.id !== id) } : current
    )

  return (
    <PlatformShell>
      <main className={PLATFORM_MAIN}>
        <PlatformPageHeader eyebrow="Admin" title="행사 제안 검토">
          회원이 보낸 행사 링크예요. 링크를 열어 확인하고 정보를 채워 승인하면 달력에 올라가요. 거부하면 제안이 지워져요.
        </PlatformPageHeader>
        <div className={`${PLATFORM_BODY_GAP} max-w-[760px]`}>
          {state.kind === 'loading' && <p className={MUTED}>불러오는 중…</p>}
          {state.kind === 'signedOut' && (
            <p className={MUTED}>
              <Link href={loginHref('/admin/events')} className="text-[var(--editorial-accent)] hover:underline">
                로그인
              </Link>
              이 필요해요.
            </p>
          )}
          {state.kind === 'forbidden' && <p className={MUTED}>관리자만 볼 수 있어요.</p>}
          {state.kind === 'error' && <p className={MUTED}>불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>}
          {state.kind === 'ready' &&
            (state.items.length === 0 ? (
              <p className={MUTED}>확인을 기다리는 제안이 없어요.</p>
            ) : (
              <ol className="space-y-6">
                {state.items.map((item) => (
                  <li key={item.id}>
                    <SuggestionCard suggestion={item} onDone={() => remove(item.id)} />
                  </li>
                ))}
              </ol>
            ))}
        </div>
      </main>
    </PlatformShell>
  )
}

const emptyForm = (): ApprovalForm => ({
  title: '',
  summary: '',
  startsLocal: '',
  endsLocal: '',
  allDay: false,
  isOnline: false,
  venueName: '',
  city: '',
  country: '',
  organizer: '',
  chain: 'web3-kr',
})

type PreviewState =
  | { kind: 'loading' }
  | { kind: 'filled'; source: EventPrefill['source'] }
  | { kind: 'failed'; message: string }

function SuggestionCard({ suggestion, onDone }: { suggestion: PendingSuggestion; onDone: () => void }) {
  const [form, setForm] = useState<ApprovalForm>(emptyForm)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [preview, setPreview] = useState<PreviewState>({ kind: 'loading' })
  const set = <K extends keyof ApprovalForm>(key: K, value: ApprovalForm[K]) => setForm({ ...form, [key]: value })
  const body = approvalBody(form)

  // 카드를 열면 서버가 링크를 안전하게 읽어 폼을 미리 채운다 (내부망 주소 · 큰 파일 · 느린 서버는 서버가 막는다)
  const loadPreview = useCallback(async () => {
    setPreview({ kind: 'loading' })
    const result = await fetchSuggestionPreview(suggestion.id)
    if (result.kind !== 'ok') {
      setPreview({ kind: 'failed', message: '링크를 불러오지 못했어요. 직접 열어 확인해 주세요.' })
      return
    }
    if (!result.value.ok) {
      setPreview({ kind: 'failed', message: PREVIEW_FAILURES[result.value.reason] ?? PREVIEW_FAILURES.FETCH_FAILED })
      return
    }
    const { prefill } = result.value
    setForm((current) => applyPrefill(current, prefill))
    setPreview({ kind: 'filled', source: prefill.source })
  }, [suggestion.id])

  useEffect(() => {
    void loadPreview()
  }, [loadPreview])

  const approve = async () => {
    if (!body) return
    setBusy(true)
    const result = await approveSuggestion(suggestion.id, body)
    setBusy(false)
    if (result.kind === 'ok') onDone()
    else setMessage(result.kind === 'forbidden' ? '관리자만 승인할 수 있어요.' : '승인하지 못했어요. 입력을 확인해 주세요.')
  }

  const reject = async () => {
    if (!window.confirm('이 제안을 거부하고 지울까요?')) return
    setBusy(true)
    const result = await rejectSuggestion(suggestion.id)
    setBusy(false)
    if (result.kind === 'ok') onDone()
    else setMessage('거부하지 못했어요. 잠시 뒤 다시 해 주세요.')
  }

  return (
    <article className="space-y-4 border border-[var(--editorial-line)] p-5">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <a
          href={suggestion.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex min-w-0 items-center gap-1.5 break-all text-[15px] text-[var(--editorial-accent)] hover:underline"
        >
          {suggestion.url}
          <ExternalLink size={13} aria-hidden className="shrink-0" />
        </a>
        <span className="text-xs tabular-nums text-[var(--editorial-muted)]">
          {dateFormat.format(new Date(suggestion.createdAt))} 제안
        </span>
      </header>

      {/* 누가 제안했는지 — 이름, 없으면 가린 이메일. 처음 보는 회원인지 가늠하도록 이전 승인 수도 */}
      <p className="text-sm text-[var(--editorial-ink)]">
        <span className="text-[var(--editorial-muted)]">제안한 회원</span> {suggestion.suggestedBy}
        <span className="ml-2 text-xs text-[var(--editorial-muted)]">
          · 승인된 제안 {suggestion.memberApproved}개 · 확인 대기 {suggestion.memberPending}개
        </span>
      </p>

      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 border border-[var(--editorial-line)] px-3 py-2 text-sm"
      >
        <span className={preview.kind === 'failed' ? 'text-[var(--editorial-accent)]' : 'text-[var(--editorial-muted)]'}>
          {preview.kind === 'loading'
            ? '링크에서 행사 정보를 불러오는 중…'
            : preview.kind === 'failed'
              ? preview.message
              : preview.source === 'json-ld'
                ? '링크의 행사 정보로 미리 채웠어요. 맞는지 확인한 뒤 승인해 주세요.'
                : preview.source === 'meta'
                  ? '제목·소개만 불러왔어요. 일시와 장소는 링크를 열어 채워 주세요.'
                  : '링크에서 행사 정보를 찾지 못했어요. 직접 채워 주세요.'}
        </span>
        {preview.kind !== 'loading' && (
          <button
            type="button"
            onClick={() => void loadPreview()}
            className="text-xs text-[var(--editorial-accent)] hover:underline"
          >
            다시 불러오기
          </button>
        )}
      </div>

      <form
        aria-label="승인할 행사 정보"
        onSubmit={(e) => {
          e.preventDefault()
          void approve()
        }}
        className="grid gap-3 sm:grid-cols-2"
      >
        <label className={`${LABEL} sm:col-span-2`}>
          제목 (필수)
          <input value={form.title} onChange={(e) => set('title', e.target.value)} maxLength={300} className={INPUT} />
        </label>
        <label className={LABEL}>
          시작 (한국시간, 필수)
          <input
            type={form.allDay ? 'date' : 'datetime-local'}
            value={form.allDay ? form.startsLocal.slice(0, 10) : form.startsLocal}
            onChange={(e) => set('startsLocal', e.target.value)}
            className={INPUT}
          />
        </label>
        <label className={LABEL}>
          끝 (선택)
          <input
            type={form.allDay ? 'date' : 'datetime-local'}
            value={form.allDay ? form.endsLocal.slice(0, 10) : form.endsLocal}
            onChange={(e) => set('endsLocal', e.target.value)}
            className={INPUT}
          />
        </label>
        <div className="flex flex-wrap gap-4 sm:col-span-2">
          <label className="inline-flex items-center gap-2 text-sm text-[var(--editorial-ink)]">
            <input type="checkbox" checked={form.allDay} onChange={(e) => set('allDay', e.target.checked)} />
            종일
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-[var(--editorial-ink)]">
            <input type="checkbox" checked={form.isOnline} onChange={(e) => set('isOnline', e.target.checked)} />
            온라인
          </label>
        </div>
        {!form.isOnline && (
          <>
            <label className={LABEL}>
              장소
              <input value={form.venueName} onChange={(e) => set('venueName', e.target.value)} maxLength={300} className={INPUT} />
            </label>
            <label className={LABEL}>
              도시 · 나라 코드
              <span className="mt-1.5 flex gap-2">
                <input value={form.city} onChange={(e) => set('city', e.target.value)} maxLength={100} placeholder="Seoul" className={`${INPUT} mt-0`} />
                <input
                  aria-label="나라 코드"
                  value={form.country}
                  onChange={(e) => set('country', e.target.value)}
                  maxLength={2}
                  placeholder="KR"
                  className={`${INPUT} mt-0 w-16 uppercase`}
                />
              </span>
            </label>
          </>
        )}
        <label className={LABEL}>
          주최
          <input value={form.organizer} onChange={(e) => set('organizer', e.target.value)} maxLength={200} className={INPUT} />
        </label>
        <label className={LABEL}>
          체인 (달력 칩)
          <select
            value={form.chain}
            onChange={(e) => set('chain', e.target.value as ApprovalForm['chain'])}
            className={`${INPUT} bg-[#1b1326]`}
          >
            {EVENT_CHAIN_CHOICES.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
        <label className={`${LABEL} sm:col-span-2`}>
          소개 (선택)
          <textarea
            value={form.summary}
            onChange={(e) => set('summary', e.target.value)}
            maxLength={2000}
            rows={3}
            className={`${INPUT} h-auto resize-y py-2`}
          />
        </label>
        {message && (
          <p role="alert" className="text-sm text-[var(--editorial-accent)] sm:col-span-2">
            {message}
          </p>
        )}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button
            type="button"
            onClick={() => void reject()}
            disabled={busy}
            className="inline-flex h-10 items-center border border-[var(--editorial-line)] px-4 text-sm text-[var(--editorial-ink)] hover:border-[var(--editorial-accent)] disabled:opacity-40"
          >
            거부 (삭제)
          </button>
          <button
            type="submit"
            disabled={!body || busy}
            className="inline-flex h-10 items-center bg-[var(--editorial-accent)] px-4 text-sm font-medium text-[var(--editorial-on-accent)] disabled:opacity-40"
          >
            승인하고 달력에 올리기
          </button>
        </div>
      </form>
    </article>
  )
}
