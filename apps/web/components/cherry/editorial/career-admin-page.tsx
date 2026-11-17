'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, EyeOff, Lock, LockOpen, Pencil, Pin, Plus, Search, Trash2 } from 'lucide-react'

import {
  CAREER_ROLES,
  CAREER_SKILLS,
  CURRENCIES,
  EMPLOYMENT_TYPES,
  KOREA_ELIGIBILITY,
  SENIORITY_LABELS,
  WORK_MODES,
  labelOf,
  sourceName,
  type CareerJob,
  type Currency,
} from '@/lib/careers'
import {
  isPastDeadline,
  jobStatus,
  newManualJobId,
  removeManualJob,
  setFlag,
  toManualJob,
  upsertManualJob,
  type ManualCareers,
  type ManualJob,
} from '@/lib/careers-manual'

import { AboutHeader } from './about-header'
import { Chip } from './career-fields'

/* 채용 어드민 (/admin/careers, 로컬 전용)
   - 직접 올린 공고: HR 의뢰 공고를 등록 · 수정 · 삭제. 등록하면 'chainery 검증' 표시, 기본으로 상단 고정
   - 수집 공고: 지우지 않고 숨기거나, 맨 위에 고정
   바꿀 때마다 바로 저장한다 (공고 폼만 '저장'을 눌러야 저장). */

type CrawledRow = Pick<CareerJob, 'id' | 'title' | 'company' | 'postedAt' | 'source' | 'closesAt'>

const INPUT =
  'w-full rounded-md border border-[var(--editorial-line)] bg-[var(--editorial-paper)] px-3 py-2 text-sm text-[var(--editorial-ink)] placeholder:text-[var(--editorial-faint)] focus:border-[var(--editorial-accent)] focus:outline-none'
const PRIMARY =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-[var(--editorial-accent)] px-4 text-sm font-medium text-[var(--editorial-on-accent)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40'
const SECONDARY =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border border-[var(--editorial-line)] px-4 text-sm text-[var(--editorial-ink)] hover:border-[var(--editorial-accent)]'
const ICON_BUTTON =
  'inline-flex min-h-9 min-w-9 items-center justify-center gap-1 rounded-md border px-2 text-xs transition-colors'

export function CareerAdminPage({
  initial,
  crawled,
}: {
  initial: ManualCareers
  crawled: CrawledRow[]
}) {
  const [doc, setDoc] = useState(initial)
  const [tab, setTab] = useState<'manual' | 'crawled'>('manual')
  const [editing, setEditing] = useState<ManualJob | 'new' | null>(null)
  const [statusFilter, setStatusFilter] = useState<'open' | 'closed' | 'all'>('open')
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  // 통째로 저장 — 실패하면 화면을 저장 전으로 되돌린다
  const persist = async (next: ManualCareers, message: string) => {
    const before = doc
    setDoc(next)
    setBusy(true)
    try {
      const response = await fetch('/api/admin/careers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.message ?? `저장 실패 (${response.status})`)
      setDoc(body)
      setStatus({ kind: 'ok', text: message })
      return true
    } catch (error) {
      setDoc(before)
      setStatus({ kind: 'error', text: (error as Error).message })
      return false
    } finally {
      setBusy(false)
    }
  }

  const flag = (id: string, name: 'pinned' | 'hidden' | 'closed', on: boolean, label: string) =>
    persist(setFlag(doc, id, name, on), label)

  const visibleJobs =
    statusFilter === 'all' ? doc.jobs : doc.jobs.filter((job) => jobStatus(doc, job) === statusFilter)

  return (
    <div className="editorial-root min-h-screen bg-[var(--editorial-wash)] text-[var(--editorial-ink)]">
      <AboutHeader light />
      <main className="mx-auto w-full max-w-[1040px] px-4 pb-24 pt-24 sm:px-8 lg:pt-32">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-[var(--editorial-strong)]">
            채용 어드민
          </h1>
          <span className="rounded bg-[var(--editorial-hover)] px-2 py-0.5 text-xs font-medium text-[var(--editorial-ink)]">
            로컬 전용
          </span>
        </div>
        <p className="mt-2 text-[13px] leading-6 text-[var(--editorial-muted)]">
          저장하면 <code className="text-[12px]">public/cryptopedia/careers-manual.json</code> 이
          바뀌어요. 커밋해야 배포된 사이트에 반영돼요.{' '}
          <Link href="/careers" className="text-[var(--editorial-accent)] hover:underline">
            채용 목록 보기
          </Link>
        </p>

        <div
          role="status"
          aria-live="polite"
          className={`mt-4 min-h-5 text-[13px] ${status?.kind === 'error' ? 'text-[var(--editorial-accent)]' : 'text-[var(--editorial-secondary)]'}`}
        >
          {busy ? '저장 중…' : status?.text}
        </div>

        <div role="tablist" className="mt-4 flex gap-1 border-b border-[var(--editorial-line)]">
          {(
            [
              ['manual', `직접 올린 공고 ${doc.jobs.length}`],
              ['crawled', `수집 공고 ${crawled.length} · 숨김 ${doc.hidden.length}`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`-mb-px min-h-11 border-b-2 px-3 text-sm ${tab === id ? 'border-[var(--editorial-accent)] font-semibold text-[var(--editorial-strong)]' : 'border-transparent text-[var(--editorial-muted)] hover:text-[var(--editorial-ink)]'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'manual' ? (
          <section className="mt-6">
            {editing ? (
              <JobForm
                job={editing === 'new' ? null : editing}
                pinned={editing !== 'new' && doc.pinned.includes(editing.id)}
                detail={editing === 'new' ? undefined : doc.details[editing.id]}
                busy={busy}
                onCancel={() => setEditing(null)}
                onSave={async (job, detail, pin) => {
                  const ok = await persist(
                    upsertManualJob(doc, job, detail, pin),
                    editing === 'new' ? '공고를 올렸어요' : '공고를 고쳤어요'
                  )
                  if (ok) setEditing(null)
                }}
              />
            ) : (
              <button type="button" onClick={() => setEditing('new')} className={PRIMARY}>
                <Plus size={16} aria-hidden />
                공고 등록
              </button>
            )}

            {/* 진행중 · 마감 — 마감 = 마감 처리했거나 마감일이 지난 공고 */}
            <div role="group" aria-label="공고 상태" className="mt-6 flex flex-wrap gap-1">
              {(
                [
                  ['open', '진행중'],
                  ['closed', '마감'],
                  ['all', '전체'],
                ] as const
              ).map(([id, label]) => (
                <Chip
                  key={id}
                  on={statusFilter === id}
                  onClick={() => setStatusFilter(id)}
                  size="md"
                >
                  {label}
                  <span className="tabular-nums">
                    {id === 'all'
                      ? doc.jobs.length
                      : doc.jobs.filter((job) => jobStatus(doc, job) === id).length}
                  </span>
                </Chip>
              ))}
            </div>

            <ul className="mt-3 space-y-2">
              {visibleJobs.length === 0 && (
                <li className="rounded-lg border border-dashed border-[var(--editorial-line)] bg-[var(--editorial-paper)] px-5 py-10 text-center text-sm text-[var(--editorial-muted)]">
                  {doc.jobs.length === 0
                    ? '아직 직접 올린 공고가 없어요. HR 의뢰를 받으면 여기서 등록해요.'
                    : statusFilter === 'closed'
                      ? '마감된 공고가 없어요.'
                      : '진행중인 공고가 없어요.'}
                </li>
              )}
              {visibleJobs.map((job) => {
                const pinned = doc.pinned.includes(job.id)
                const hidden = doc.hidden.includes(job.id)
                const closed = jobStatus(doc, job) === 'closed'
                const pastDeadline = isPastDeadline(job)
                return (
                  <li
                    key={job.id}
                    className={`flex flex-col gap-3 rounded-lg border border-[var(--editorial-line)] px-5 py-4 sm:flex-row sm:items-center ${closed ? 'bg-[var(--editorial-wash)]' : 'bg-[var(--editorial-paper)]'} ${hidden ? 'opacity-60' : ''}`}
                  >
                    <div className="min-w-0 flex-1">
                      {closed && <ClosedBadge pastDeadline={pastDeadline} />}
                      <p className="text-[13px] text-[var(--editorial-muted)]">
                        {job.company} · {labelOf(CAREER_ROLES, job.role)} ·{' '}
                        {SENIORITY_LABELS[job.seniority]} · {job.postedAt}
                      </p>
                      <p className="mt-0.5 truncate text-[15px] font-semibold text-[var(--editorial-strong)]">
                        {job.title}
                      </p>
                    </div>
                    <RowActions
                      pinned={pinned}
                      hidden={hidden}
                      closed={closed}
                      busy={busy}
                      href={`/careers/${job.id}`}
                      onPin={() => flag(job.id, 'pinned', !pinned, pinned ? '고정을 풀었어요' : '맨 위에 고정했어요')}
                      onHide={() => flag(job.id, 'hidden', !hidden, hidden ? '다시 보이게 했어요' : '목록에서 숨겼어요')}
                    >
                      <CloseButton
                        title={job.title}
                        closed={closed}
                        pastDeadline={pastDeadline}
                        busy={busy}
                        onChange={(on) => flag(job.id, 'closed', on, on ? '마감 처리했어요' : '다시 진행중으로 열었어요')}
                      />
                      <button
                        type="button"
                        onClick={() => setEditing(job)}
                        aria-label={`${job.title} 수정`}
                        className={`${ICON_BUTTON} border-[var(--editorial-line)] text-[var(--editorial-ink)] hover:border-[var(--editorial-accent)]`}
                      >
                        <Pencil size={14} aria-hidden />
                        수정
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`'${job.title}' 공고를 지울까요? 되돌릴 수 없어요.`))
                            persist(removeManualJob(doc, job.id), '공고를 지웠어요')
                        }}
                        aria-label={`${job.title} 삭제`}
                        className={`${ICON_BUTTON} border-[var(--editorial-line)] text-[var(--editorial-muted)] hover:border-[var(--editorial-accent)] hover:text-[var(--editorial-accent)]`}
                      >
                        <Trash2 size={14} aria-hidden />
                      </button>
                    </RowActions>
                  </li>
                )
              })}
            </ul>
          </section>
        ) : (
          <CrawledList crawled={crawled} doc={doc} busy={busy} onFlag={flag} />
        )}
      </main>
    </div>
  )
}

/* 행 오른쪽 — 고정 · 숨김 토글 + 보기 + (직접 올린 공고면) 수정 · 삭제 */
function RowActions({
  pinned,
  hidden,
  closed = false,
  busy,
  href,
  onPin,
  onHide,
  children,
}: {
  pinned: boolean
  hidden: boolean
  /** 마감된 공고는 고정할 수 없다 (채용 목록에 없으니) */
  closed?: boolean
  busy: boolean
  href: string
  onPin: () => void
  onHide: () => void
  children?: React.ReactNode
}) {
  const toggleClass = (on: boolean) =>
    `${ICON_BUTTON} ${on ? 'border-[var(--editorial-accent)] bg-[var(--editorial-hover)] font-medium text-[var(--editorial-strong)]' : 'border-[var(--editorial-line)] text-[var(--editorial-muted)] hover:border-[var(--editorial-accent)] hover:text-[var(--editorial-ink)]'}`
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
      <button
        type="button"
        aria-pressed={pinned}
        disabled={busy || hidden || closed}
        onClick={onPin}
        title={hidden ? '숨긴 공고는 고정할 수 없어요' : closed ? '마감된 공고는 고정할 수 없어요' : undefined}
        className={`${toggleClass(pinned)} disabled:cursor-not-allowed disabled:opacity-40`}
      >
        <Pin size={13} aria-hidden />
        고정
      </button>
      <button
        type="button"
        aria-pressed={hidden}
        disabled={busy}
        onClick={onHide}
        className={toggleClass(hidden)}
      >
        <EyeOff size={13} aria-hidden />
        숨김
      </button>
      {!hidden && (
        <Link
          href={href}
          target="_blank"
          className={`${ICON_BUTTON} border-[var(--editorial-line)] text-[var(--editorial-muted)] hover:border-[var(--editorial-accent)] hover:text-[var(--editorial-ink)]`}
        >
          보기
          <ArrowUpRight size={13} aria-hidden />
        </Link>
      )}
      {children}
    </div>
  )
}

/* 마감 처리 · 다시 열기 — 마감일이 지난 공고는 마감일을 고쳐야 다시 열 수 있다 (수집 공고는 다음 수집 때 바뀐다) */
function CloseButton({
  title,
  closed,
  pastDeadline,
  busy,
  onChange,
}: {
  title: string
  closed: boolean
  pastDeadline: boolean
  busy: boolean
  onChange: (closed: boolean) => void
}) {
  if (closed)
    return (
      <button
        type="button"
        disabled={busy || pastDeadline}
        title={pastDeadline ? '마감일이 지나서 닫힌 공고예요' : undefined}
        onClick={() => onChange(false)}
        className={`${ICON_BUTTON} border-[var(--editorial-line)] text-[var(--editorial-ink)] hover:border-[var(--editorial-accent)] disabled:cursor-not-allowed disabled:opacity-40`}
      >
        <LockOpen size={13} aria-hidden />
        다시 열기
      </button>
    )
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        if (window.confirm(`'${title}' 공고를 마감할까요? 채용 목록에서 빠지고, 다시 열 수 있어요.`))
          onChange(true)
      }}
      className={`${ICON_BUTTON} border-[var(--editorial-line)] text-[var(--editorial-ink)] hover:border-[var(--editorial-accent)]`}
    >
      <Lock size={13} aria-hidden />
      마감 처리
    </button>
  )
}

function ClosedBadge({ pastDeadline }: { pastDeadline: boolean }) {
  return (
    <span className="mb-1 inline-flex items-center gap-1 rounded bg-[var(--editorial-hover)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--editorial-ink)]">
      <Lock size={11} aria-hidden />
      {pastDeadline ? '마감일 지남' : '마감'}
    </span>
  )
}

/* 수집 공고 — 검색해서 고정 · 숨김 · 마감 처리. 너무 많으니 한 번에 100개까지만 */
const CRAWLED_LIMIT = 100

function CrawledList({
  crawled,
  doc,
  busy,
  onFlag,
}: {
  crawled: CrawledRow[]
  doc: ManualCareers
  busy: boolean
  onFlag: (id: string, name: 'pinned' | 'hidden' | 'closed', on: boolean, label: string) => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'open' | 'closed' | 'pinned' | 'hidden'>('open')
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const status = (job: CrawledRow) => jobStatus(doc, job as CareerJob)
    return crawled.filter(
      (job) =>
        (filter === 'all' ||
          (filter === 'open' || filter === 'closed'
            ? status(job) === filter
            : doc[filter].includes(job.id))) &&
        (!needle || `${job.title} ${job.company}`.toLowerCase().includes(needle))
    )
  }, [crawled, doc, filter, query])

  return (
    <section className="mt-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="flex min-h-10 flex-1 items-center gap-2 rounded-md border border-[var(--editorial-line)] bg-[var(--editorial-paper)] px-3 focus-within:border-[var(--editorial-accent)]">
          <Search size={15} className="text-[var(--editorial-muted)]" aria-hidden />
          <span className="sr-only">수집 공고 검색</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="회사, 제목"
            className="min-w-0 flex-1 bg-transparent text-sm focus:outline-none"
          />
        </label>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ['open', `진행중 ${crawled.filter((job) => jobStatus(doc, job as CareerJob) === 'open').length}`],
              ['closed', `마감 ${crawled.filter((job) => jobStatus(doc, job as CareerJob) === 'closed').length}`],
              ['pinned', `고정 ${crawled.filter((job) => doc.pinned.includes(job.id)).length}`],
              ['hidden', `숨김 ${crawled.filter((job) => doc.hidden.includes(job.id)).length}`],
              ['all', `전체 ${crawled.length}`],
            ] as const
          ).map(([id, label]) => (
            <Chip key={id} on={filter === id} onClick={() => setFilter(id)} size="md">
              {label}
            </Chip>
          ))}
        </div>
      </div>

      <ul className="mt-4 divide-y divide-[var(--editorial-line)] overflow-hidden rounded-lg border border-[var(--editorial-line)] bg-[var(--editorial-paper)]">
        {rows.slice(0, CRAWLED_LIMIT).map((job) => {
          const pinned = doc.pinned.includes(job.id)
          const hidden = doc.hidden.includes(job.id)
          const closed = jobStatus(doc, job as CareerJob) === 'closed'
          const pastDeadline = isPastDeadline(job as CareerJob)
          return (
            <li
              key={job.id}
              className={`flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 ${hidden || closed ? 'bg-[var(--editorial-wash)]' : ''}`}
            >
              <div className={`min-w-0 flex-1 ${hidden ? 'opacity-60' : ''}`}>
                {closed && <ClosedBadge pastDeadline={pastDeadline} />}
                <p className="text-[12px] text-[var(--editorial-muted)]">
                  {job.company} · {sourceName(job as CareerJob)} · {job.postedAt.slice(0, 10)}
                </p>
                <p className="truncate text-sm font-medium text-[var(--editorial-strong)]">
                  {job.title}
                </p>
              </div>
              <RowActions
                pinned={pinned}
                hidden={hidden}
                busy={busy}
                href={`/careers/${job.id}`}
                onPin={() => onFlag(job.id, 'pinned', !pinned, pinned ? '고정을 풀었어요' : '맨 위에 고정했어요')}
                onHide={() => onFlag(job.id, 'hidden', !hidden, hidden ? '다시 보이게 했어요' : '목록에서 숨겼어요')}
                closed={closed}
              >
                <CloseButton
                  title={job.title}
                  closed={closed}
                  pastDeadline={pastDeadline}
                  busy={busy}
                  onChange={(on) => onFlag(job.id, 'closed', on, on ? '마감 처리했어요' : '다시 진행중으로 열었어요')}
                />
              </RowActions>
            </li>
          )
        })}
        {rows.length === 0 && (
          <li className="px-4 py-10 text-center text-sm text-[var(--editorial-muted)]">
            맞는 공고가 없어요
          </li>
        )}
      </ul>
      {rows.length > CRAWLED_LIMIT && (
        <p className="mt-3 text-xs text-[var(--editorial-muted)]">
          {rows.length}개 중 {CRAWLED_LIMIT}개만 보여요. 검색으로 좁혀 주세요.
        </p>
      )}
    </section>
  )
}

/* ── 공고 등록 · 수정 폼 ── */

type FormState = {
  company: string
  title: string
  summaryKo: string
  role: ManualJob['role']
  seniority: ManualJob['seniority']
  workMode: ManualJob['workMode']
  employment: string
  koreaEligible: ManualJob['koreaEligible']
  location: string
  salaryMin: string
  salaryMax: string
  currency: Currency
  skills: string[]
  sourceUrl: string
  closesAt: string
  responsibilities: string
  requirements: string
  preferred: string
  conditions: string
  pin: boolean
}

const today = () => new Date().toISOString().slice(0, 10)

function formFrom(
  job: ManualJob | null,
  detail: { responsibilities: string[]; requirements: string[]; preferred: string[]; conditions: string[] } | undefined,
  pinned: boolean
): FormState {
  return {
    company: job?.company ?? '',
    title: job?.title ?? '',
    summaryKo: job?.summaryKo ?? '',
    role: job?.role ?? 'frontend',
    seniority: job?.seniority ?? 'mid',
    workMode: job?.workMode ?? 'remote',
    employment: job?.employment ?? 'fulltime',
    koreaEligible: job?.koreaEligible ?? 'yes',
    location: job?.location ?? '',
    salaryMin: job?.salary ? String(job.salary.min) : '',
    salaryMax: job?.salary ? String(job.salary.max) : '',
    currency: job?.salary?.currency ?? 'KRW',
    skills: job?.skills ?? [],
    sourceUrl: job?.sourceUrl ?? '',
    closesAt: job?.closesAt ?? '',
    responsibilities: detail?.responsibilities.join('\n') ?? '',
    requirements: detail?.requirements.join('\n') ?? '',
    preferred: detail?.preferred.join('\n') ?? '',
    conditions: detail?.conditions.join('\n') ?? '',
    pin: job ? pinned : true,
  }
}

function JobForm({
  job,
  detail,
  pinned,
  busy,
  onCancel,
  onSave,
}: {
  job: ManualJob | null
  detail: Parameters<typeof formFrom>[1]
  pinned: boolean
  busy: boolean
  onCancel: () => void
  onSave: (job: ManualJob, detail: ReturnType<typeof toManualJob>['detail'], pin: boolean) => void
}) {
  const [form, setForm] = useState(() => formFrom(job, detail, pinned))
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const min = Number(form.salaryMin)
    const max = Number(form.salaryMax || form.salaryMin)
    if (form.salaryMin && (!(min > 0) || !(max >= min))) {
      setError('연봉은 최소 ≤ 최대인 숫자로 적어 주세요 (원 단위, 예: 60000000)')
      return
    }
    const lines = (text: string) => text.split('\n')
    try {
      const result = toManualJob({
        id: job?.id ?? newManualJobId(),
        title: form.title.trim(),
        company: form.company.trim(),
        summaryKo: form.summaryKo,
        role: form.role,
        seniority: form.seniority,
        workMode: form.workMode,
        employment: (form.employment || null) as ManualJob['employment'],
        koreaEligible: form.koreaEligible,
        location: form.location.trim(),
        salary: form.salaryMin ? { min, max, currency: form.currency } : null,
        skills: form.skills,
        sourceUrl: form.sourceUrl.trim() || null,
        postedAt: job?.postedAt ?? today(),
        closesAt: form.closesAt || null,
        detail: {
          responsibilities: lines(form.responsibilities),
          requirements: lines(form.requirements),
          preferred: lines(form.preferred),
          conditions: lines(form.conditions),
        },
      })
      setError(null)
      onSave(result.job, result.detail, form.pin)
    } catch {
      setError('필수 칸(회사 · 제목)과 지원 링크 형식(https://…)을 확인해 주세요')
    }
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-lg border border-[var(--editorial-line)] bg-[var(--editorial-paper)] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
    >
      <header className="border-b border-[var(--editorial-line)] px-5 py-4 sm:px-6">
        <h2 className="text-[16px] font-semibold text-[var(--editorial-strong)]">
          {job ? '공고 수정' : '공고 등록'}
        </h2>
        <p className="mt-0.5 text-xs text-[var(--editorial-muted)]">
          회사에서 직접 받은 공고예요. 목록에 ‘chainery 검증’으로 보여요.
        </p>
      </header>

      <div className="grid gap-5 px-5 py-5 sm:grid-cols-2 sm:px-6">
        <Field label="회사" required>
          <input required value={form.company} onChange={(e) => set('company', e.target.value)} className={INPUT} placeholder="예: 체이너리 파트너스" />
        </Field>
        <Field label="공고 제목" required>
          <input required value={form.title} onChange={(e) => set('title', e.target.value)} className={INPUT} placeholder="예: 스마트 컨트랙트 엔지니어" />
        </Field>
        <Field label="한 줄 요약" wide hint="목록에 보이는 문장 (120자 안쪽)">
          <input maxLength={200} value={form.summaryKo} onChange={(e) => set('summaryKo', e.target.value)} className={INPUT} placeholder="어떤 일을 하는지 한 문장으로" />
        </Field>

        <Field label="직무">
          <Select value={form.role} onChange={(v) => set('role', v as FormState['role'])} options={CAREER_ROLES} />
        </Field>
        <Field label="경력 단계">
          <Select
            value={form.seniority}
            onChange={(v) => set('seniority', v as FormState['seniority'])}
            options={Object.entries(SENIORITY_LABELS).map(([id, label]) => ({ id, label }))}
          />
        </Field>
        <Field label="근무 방식">
          <Select value={form.workMode} onChange={(v) => set('workMode', v as FormState['workMode'])} options={WORK_MODES} />
        </Field>
        <Field label="고용 형태">
          <Select value={form.employment} onChange={(v) => set('employment', v)} options={[...EMPLOYMENT_TYPES, { id: '', label: '미기재' }]} />
        </Field>
        <Field label="위치">
          <input value={form.location} onChange={(e) => set('location', e.target.value)} className={INPUT} placeholder="예: 서울 강남구 / Remote" />
        </Field>
        <Field label="한국에서 지원">
          <Select value={form.koreaEligible} onChange={(v) => set('koreaEligible', v as FormState['koreaEligible'])} options={KOREA_ELIGIBILITY} />
        </Field>

        <Field label="연봉 (연, 선택)" wide group hint={form.currency === 'KRW' ? '원 단위 — 6천만 원이면 60000000' : '달러 — 80k 면 80000'}>
          <div className="flex flex-wrap items-center gap-2">
            <input inputMode="numeric" value={form.salaryMin} onChange={(e) => set('salaryMin', e.target.value.replace(/[^\d]/g, ''))} className={`${INPUT} w-40`} placeholder="최소" aria-label="최소 연봉" />
            <span className="text-[var(--editorial-muted)]">~</span>
            <input inputMode="numeric" value={form.salaryMax} onChange={(e) => set('salaryMax', e.target.value.replace(/[^\d]/g, ''))} className={`${INPUT} w-40`} placeholder="최대" aria-label="최대 연봉" />
            <Select value={form.currency} onChange={(v) => set('currency', v as Currency)} options={CURRENCIES.map((id) => ({ id, label: id === 'KRW' ? '원' : '$' }))} className="w-24" ariaLabel="연봉 통화" />
          </div>
        </Field>

        <Field label="스킬" wide group hint="공고에서 요구하는 것 — 사용자 조건과 맞춰 볼 때 써요">
          <div className="flex flex-wrap gap-1">
            {CAREER_SKILLS.map((skill) => (
              <Chip
                key={skill}
                on={form.skills.includes(skill)}
                onClick={() =>
                  set('skills', form.skills.includes(skill) ? form.skills.filter((s) => s !== skill) : [...form.skills, skill])
                }
              >
                {skill}
              </Chip>
            ))}
          </div>
        </Field>

        <Field label="지원 링크">
          <input type="url" value={form.sourceUrl} onChange={(e) => set('sourceUrl', e.target.value)} className={INPUT} placeholder="https://" />
        </Field>
        <Field label="마감일 (선택)" hint="비우면 채용 시 마감">
          <input type="date" value={form.closesAt} onChange={(e) => set('closesAt', e.target.value)} className={INPUT} />
        </Field>

        <Field label="주요 업무" hint="한 줄에 하나">
          <textarea rows={4} value={form.responsibilities} onChange={(e) => set('responsibilities', e.target.value)} className={INPUT} />
        </Field>
        <Field label="자격 요건" hint="한 줄에 하나">
          <textarea rows={4} value={form.requirements} onChange={(e) => set('requirements', e.target.value)} className={INPUT} />
        </Field>
        <Field label="우대 사항" hint="한 줄에 하나">
          <textarea rows={3} value={form.preferred} onChange={(e) => set('preferred', e.target.value)} className={INPUT} />
        </Field>
        <Field label="근무 조건 · 복지" hint="한 줄에 하나">
          <textarea rows={3} value={form.conditions} onChange={(e) => set('conditions', e.target.value)} className={INPUT} />
        </Field>

        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={form.pin} onChange={(e) => set('pin', e.target.checked)} className="h-4 w-4 accent-[var(--editorial-accent)]" />
          채용 목록 맨 위에 고정
        </label>
      </div>

      <footer className="flex flex-col-reverse gap-3 border-t border-[var(--editorial-line)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p role="alert" className="text-[13px] text-[var(--editorial-accent)]">
          {error}
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className={`${SECONDARY} flex-1 sm:flex-none`}>
            취소
          </button>
          <button type="submit" disabled={busy} className={`${PRIMARY} flex-1 sm:flex-none`}>
            {job ? '수정 저장' : '등록'}
          </button>
        </div>
      </footer>
    </form>
  )
}

/* 이름표 + 입력 — 입력이 하나면 <label> 로 묶어 이름표를 누르면 입력으로 간다.
   여러 입력을 묶는 칸(연봉 · 스킬)은 group: 각 입력에 aria-label 이 따로 있다 */
function Field({
  label,
  hint,
  required,
  wide,
  group,
  children,
}: {
  label: string
  hint?: string
  required?: boolean
  wide?: boolean
  group?: boolean
  children: React.ReactNode
}) {
  const Wrapper = group ? 'div' : 'label'
  return (
    <Wrapper
      className={`block ${wide ? 'sm:col-span-2' : ''}`}
      {...(group ? { role: 'group', 'aria-label': label } : {})}
    >
      <div className="mb-1.5 flex items-baseline gap-2">
        <span className="text-[13px] font-semibold text-[var(--editorial-ink)]">
          {label}
          {required && <span className="text-[var(--editorial-accent)]"> *</span>}
        </span>
        {hint && <span className="text-xs text-[var(--editorial-muted)]">{hint}</span>}
      </div>
      {children}
    </Wrapper>
  )
}

function Select({
  value,
  onChange,
  options,
  className = '',
  ariaLabel,
}: {
  value: string
  onChange: (value: string) => void
  options: readonly { id: string; label: string }[]
  className?: string
  ariaLabel?: string
}) {
  return (
    <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)} className={`${INPUT} ${className}`}>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  )
}
