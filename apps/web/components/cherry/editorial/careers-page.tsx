'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Check, ChevronDown, Search } from 'lucide-react'

import {
  EMPLOYMENT_TYPES,
  nearestSalaryStep,
  computeFit,
  countCheckedConditions,
  emptyCareerProfile,
  formatLocation,
  formatPeriod,
  formatSalary,
  isListableJob,
  isProfileReady,
  labelOf,
  loadCurrency,
  saveCurrency,
  searchJobs,
  sourceName,
  type CareerFit,
  type CareerJob,
  type CareerProfile,
  type CareersData,
  type Currency,
} from '@/lib/careers'
import { useCareerPrefs } from '@/lib/career-account'
import { isVerifiedJob, pinRank } from '@/lib/careers-manual'

import { AboutHeader } from './about-header'
import { JobBadges } from './career-badges'
import { CareerProfileFields, Chip } from './career-fields'
import { CareerStarButton } from './career-star-button'

/* 채용 (/careers) — 블록체인 지식과 같은 흰 바탕 화면(읽기 쉬움이 우선). 깊이 없이 한 화면:
   왼쪽 = 내 조건(체크하는 즉시 반영), 오른쪽 = 검색 + 공고 목록.
   마이 페이지(/my)에 기본 조건을 저장해 두었으면 열 때 그 조건이 걸려 있다. 왼쪽에서 바꾸는 건 이번에만 —
   기본값은 마이 페이지에서만 바꾼다. 기본 조건이 없으면 왼쪽에서 고른 것을 기억한다.
   기본 조건 · 왼쪽 조건 · 별표는 로그인하면 계정에, 로그인 전에는 이 브라우저에 저장한다 (lib/career-account.ts).
   조건을 체크하면 공고마다 적합도가 붙고 잘 맞는 순으로 정렬된다.
   공고는 펼치지 않는다 — 한국어 요약 · 이름표 붙은 정보 · 스킬(내 스킬은 초록)이 바로 보이고, 원문 지원하기 버튼.
   연봉은 원 / 달러를 바꿔 볼 수 있다 (공고에 적힌 통화로 저장, 표시만 환산).
   한국 지원 불가 공고는 수집 단계에서 거른다(isListableJob) — 사용자가 고르는 조건이 아니다.
   크롤링 공고라 안전을 보장하지 않는다는 안내는 늘 보인다.

   입구(/)의 .landing 클래스는 쓰지 않는다 — 그 클래스가 붙으면 문서 전체에 화면 단위 스냅 스크롤이 걸린다. */

/* 고정 헤더 아래 왼쪽 칸이 붙는 위치(px) — lg:top-28 과 같은 값 */
const PANEL_TOP = 112

const APPLY_BUTTON =
  'inline-flex min-h-10 items-center justify-center gap-1 rounded-md bg-[var(--editorial-accent)] px-4 text-sm font-medium text-[var(--editorial-on-accent)] hover:opacity-90'

/* 왼쪽 칸을 따로 스크롤시키지 않고 페이지 스크롤 하나로 끝까지 보이게 한다.
   칸이 화면보다 길면 붙는 위치(top)를 위로 올려서, 페이지를 내리면 칸도 함께 내려가다가
   칸의 끝이 화면 아래에 닿을 때 멈춘다. 짧으면 헤더 아래에 그대로 붙어 있다. */
function useStickyTop<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [top, setTop] = useState(PANEL_TOP)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => setTop(Math.min(PANEL_TOP, window.innerHeight - element.offsetHeight - 24))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])
  return { ref, top }
}

export function CareersPage({ data, pinned = [] }: { data: CareersData; pinned?: string[] }) {
  // 서버 렌더와 첫 화면에서는 기본값으로 그리고, 계정(또는 이 브라우저)을 읽은 뒤 바꾼다. 통화는 늘 이 브라우저에
  const { prefs, place, update: savePrefs } = useCareerPrefs()
  const myDefaults = prefs.defaultProfile
  const starred = prefs.starredJobIds
  const [profile, setProfile] = useState<CareerProfile>(emptyCareerProfile)
  const [currency, setCurrency] = useState<Currency>('KRW')
  const [query, setQuery] = useState('')
  const [starredOnly, setStarredOnly] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false) // 모바일에서만 접고 편다
  const panel = useStickyTop<HTMLElement>()

  useEffect(() => setCurrency(loadCurrency()), [])

  // 저장값을 다 읽으면 한 번만 조건을 건다 — 기본 조건이 있으면 그것, 없으면 마지막으로 고른 조건
  // 그 전까지는 조건 칸과 공고 목록을 숨겨 둔다 — 빈 조건으로 그렸다가 내 조건으로 바뀌며 깜빡이지 않게
  const started = useRef(false)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    if (place === 'loading' || started.current) return
    started.current = true
    const start = prefs.defaultProfile ?? prefs.searchProfile
    if (start) setProfile(start)
    setLoaded(true)
  }, [place, prefs.defaultProfile, prefs.searchProfile])

  const update = (next: CareerProfile) => {
    setProfile(next)
    // 마이 페이지 기본값이 있으면 왼쪽에서 바꾼 건 저장하지 않는다 (다음에 열면 다시 기본값)
    if (!myDefaults) void savePrefs({ searchProfile: countCheckedConditions(next) ? next : null })
  }

  const toggleStar = (id: string) => {
    const next = starred.includes(id) ? starred.filter((item) => item !== id) : [...starred, id]
    void savePrefs({ starredJobIds: next })
  }

  const changeCurrency = (next: Currency) => {
    setCurrency(next)
    saveCurrency(next)
    // 고른 희망 연봉은 새 통화의 가장 가까운 단계로 옮겨 선택이 사라지지 않게
    if (profile.minSalary && profile.minSalary.currency !== next)
      update({ ...profile, minSalary: nearestSalaryStep(profile.minSalary, next) })
  }

  const ready = isProfileReady(profile)
  const listable = useMemo(() => data.items.filter(isListableJob), [data.items])
  const fits = useMemo(() => {
    const map = new Map<string, CareerFit>()
    if (ready) for (const job of listable) map.set(job.id, computeFit(job, profile))
    return map
  }, [listable, profile, ready])

  // 어드민이 고정한 공고(HR 의뢰)가 늘 맨 위 — 그 아래는 조건이 있으면 잘 맞는 순, 없으면 최신 순
  const jobs = useMemo(() => {
    const byPin = (a: CareerJob, b: CareerJob) => {
      const diff = pinRank(pinned, a.id) - pinRank(pinned, b.id)
      return Number.isNaN(diff) ? 0 : diff
    }
    const byRecent = (a: CareerJob, b: CareerJob) => byPin(a, b) || b.postedAt.localeCompare(a.postedAt)
    const pool = starredOnly ? listable.filter((job) => starred.includes(job.id)) : listable
    return [...searchJobs(pool, query)].sort(
      ready
        ? (a, b) =>
            byPin(a, b) ||
            (fits.get(b.id)?.score ?? 0) - (fits.get(a.id)?.score ?? 0) ||
            byRecent(a, b)
        : byRecent
    )
  }, [listable, query, fits, ready, starredOnly, starred, pinned])

  const checkedCount = countCheckedConditions(profile)
  const onDefaults = !!myDefaults && JSON.stringify(myDefaults) === JSON.stringify(profile)

  return (
    <div className="editorial-root min-h-screen bg-[var(--editorial-paper)] text-[var(--editorial-ink)]">
      <AboutHeader light />
      <main className="mx-auto w-full max-w-[1160px] px-4 pb-24 pt-24 sm:px-8 lg:pt-32">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--editorial-accent)]">
          Careers
        </p>
        <h1 className="mt-3 text-[30px] font-semibold leading-tight tracking-[-0.02em] text-[var(--editorial-strong)] sm:text-[36px]">
          웹3 채용
        </h1>
        <p className="mt-2 text-[13px] text-[var(--editorial-muted)]">
          외부 공고 모음 · 안전을 보장하지 않아요 · 지원은 원문에서
          {data.sample && ' · 지금은 샘플 공고'}
        </p>

        <div
          aria-busy={!loaded}
          className={`mt-8 grid gap-6 transition-opacity duration-150 lg:grid-cols-[264px_minmax(0,1fr)] lg:items-start lg:gap-10 ${
            loaded ? 'opacity-100' : 'invisible opacity-0'
          }`}
        >
          <aside
            ref={panel.ref}
            aria-label="내 조건"
            style={{ top: panel.top }}
            className="lg:sticky"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--editorial-line)] pb-3">
              {/* 모바일: 제목 줄을 눌러 접고 편다. 데스크톱: 늘 펼쳐져 있다 */}
              <button
                type="button"
                onClick={() => setPanelOpen((open) => !open)}
                aria-expanded={panelOpen}
                className="flex min-h-9 items-center gap-2 text-[15px] font-semibold text-[var(--editorial-strong)] lg:pointer-events-none"
              >
                내 조건
                {checkedCount > 0 && (
                  <span className="text-xs font-normal tabular-nums text-[var(--editorial-accent)]">
                    {checkedCount}
                  </span>
                )}
                <ChevronDown
                  size={16}
                  aria-hidden
                  className={`text-[var(--editorial-muted)] transition-transform lg:hidden ${panelOpen ? 'rotate-180' : ''}`}
                />
              </button>
              {myDefaults && !onDefaults ? (
                <button
                  type="button"
                  onClick={() => update(myDefaults)}
                  className="min-h-9 text-xs text-[var(--editorial-muted)] hover:text-[var(--editorial-ink)]"
                >
                  기본값으로
                </button>
              ) : (
                checkedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => update(emptyCareerProfile())}
                    className="min-h-9 text-xs text-[var(--editorial-muted)] hover:text-[var(--editorial-ink)]"
                  >
                    지우기
                  </button>
                )
              )}
            </div>

            <div className={`${panelOpen ? 'block' : 'hidden'} lg:block`}>
              <MyDefaultsNote hasDefaults={!!myDefaults} />
              <div className="pt-4">
                <CareerProfileFields
                  profile={profile}
                  currency={currency}
                  onChange={update}
                  onCurrencyChange={changeCurrency}
                />
              </div>
            </div>
          </aside>

          <section aria-label="채용 공고" className="min-w-0">
            <label className="flex min-h-11 items-center gap-2.5 rounded-md border border-[var(--editorial-line)] bg-[var(--editorial-wash)] px-3 focus-within:border-[var(--editorial-accent)]">
              <Search size={16} className="shrink-0 text-[var(--editorial-muted)]" aria-hidden />
              <span className="sr-only">공고 검색</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="직무, 회사, 기술"
                className="min-w-0 flex-1 bg-transparent text-sm text-[var(--editorial-ink)] placeholder:text-[var(--editorial-muted)] focus:outline-none"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
              <p
                role="status"
                aria-live="polite"
                className="text-[13px] text-[var(--editorial-muted)]"
              >
                <strong className="font-medium tabular-nums text-[var(--editorial-ink)]">
                  {jobs.length}
                </strong>
                개 ·{' '}
                {ready ? '잘 맞는 순' : '최신 순 · 직무나 스킬을 체크하면 잘 맞는 순으로 바뀌어요'}
              </p>
              <Chip on={starredOnly} onClick={() => setStarredOnly((on) => !on)}>
                관심 공고만
                <span className="tabular-nums">{starred.length}</span>
              </Chip>
            </div>

            {jobs.length ? (
              <ol className="divide-y divide-[var(--editorial-line)] border-y border-[var(--editorial-line)]">
                {jobs.map((job) => (
                  <li key={job.id}>
                    <JobRow
                      job={job}
                      pinned={pinned.includes(job.id)}
                      fit={fits.get(job.id)}
                      currency={currency}
                      starred={starred.includes(job.id)}
                      onToggleStar={() => toggleStar(job.id)}
                    />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="border-y border-[var(--editorial-line)] py-16 text-center text-[15px] text-[var(--editorial-ink)]">
                {starredOnly && !query
                  ? '별표한 공고가 없어요 · 공고 오른쪽 ☆을 눌러 모아 보세요'
                  : '맞는 공고가 없어요'}
              </p>
            )}

            <p className="mt-8 text-xs leading-6 text-[var(--editorial-muted)]">
              chainery는 공고를 모아 보여 줄 뿐 채용에 관여하지 않아요. 채용을 이유로 지갑 연결,
              시드 문구, 입금을 요구한다면 사기예요.
            </p>
          </section>
        </div>
      </main>
    </div>
  )
}

/* ── 공고 카드 — 펼치지 않는다. 누르면 한국어 상세(/careers/[id])
   회사 → 제목 → 한국어 한 줄 요약 → 이름표 붙은 정보(위치 · 고용 형태 · 연봉 · 기간) → 스킬(내 스킬은 초록 ✓)
   오른쪽(모바일은 아래): 적합도 + 원문에서 지원하기 ── */
function JobRow({
  job,
  pinned,
  fit,
  currency,
  starred,
  onToggleStar,
}: {
  job: CareerJob
  pinned: boolean
  fit: CareerFit | undefined
  currency: Currency
  starred: boolean
  onToggleStar: () => void
}) {
  const matched = new Set(fit?.matchedSkills)
  const facts = [
    { label: '위치', value: formatLocation(job) },
    {
      label: '고용 형태',
      value: job.employment ? labelOf(EMPLOYMENT_TYPES, job.employment) : null,
    },
    { label: '연봉', value: formatSalary(job.salary, currency) },
    { label: '기간', value: formatPeriod(job) },
    { label: '출처', value: sourceName(job) },
  ].filter((fact): fact is { label: string; value: string } => !!fact.value)

  return (
    <article className="flex flex-col gap-4 py-6 sm:flex-row sm:items-start sm:gap-6 sm:px-4">
      <Link href={`/careers/${job.id}`} className="group min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-[13px] font-medium text-[var(--editorial-muted)]">{job.company}</p>
          <JobBadges pinned={pinned} verified={isVerifiedJob(job)} />
        </div>
        <h2 className="mt-1 text-[18px] font-semibold leading-snug text-[var(--editorial-strong)] group-hover:text-[var(--editorial-accent)]">
          {job.title}
        </h2>
        {/* 영문 원문 요약은 보이지 않는다 — 한국어 정리가 끝난 공고만 요약이 붙는다 */}
        <p
          className={`mt-2 line-clamp-2 text-[14px] leading-6 ${job.summaryKo ? 'text-[var(--editorial-ink)]' : 'text-[var(--editorial-faint)]'}`}
        >
          {job.summaryKo ?? '한국어 요약 준비 중'}
        </p>
        <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px]">
          {facts.map((fact) => (
            <div key={fact.label} className="flex gap-1.5">
              <dt className="text-[var(--editorial-muted)]">{fact.label}</dt>
              <dd className="font-medium text-[var(--editorial-ink)]">{fact.value}</dd>
            </div>
          ))}
        </dl>
        {job.skills.length > 0 && (
          <ul aria-label="요구 스킬" className="mt-3 flex flex-wrap gap-1.5">
            {job.skills.map((skill) => (
              <li
                key={skill}
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[12px] ${matched.has(skill) ? 'bg-[var(--editorial-secondary-soft)] text-[var(--editorial-secondary)]' : 'bg-[var(--editorial-hover)] text-[var(--editorial-muted)]'}`}
              >
                {matched.has(skill) && <Check size={12} aria-hidden />}
                {skill}
                {matched.has(skill) && <span className="sr-only">(보유)</span>}
              </li>
            ))}
          </ul>
        )}
      </Link>

      <div className="flex shrink-0 items-center justify-between gap-4 sm:flex-col sm:items-end sm:justify-start">
        {/* 하나도 안 맞는 공고는 0% 대신 비워 둔다 — 맞는 공고의 숫자만 눈에 띄게 */}
        {fit && fit.score > 0 ? <FitScore score={fit.score} /> : <span />}
        <div className="flex items-center gap-2">
          <CareerStarButton on={starred} onToggle={onToggleStar} label={job.title} />
          {job.sourceUrl ? (
            <a
              href={job.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${job.company} ${job.title} 원문에서 지원 (새 창)`}
              className={APPLY_BUTTON}
            >
              지원하기
              <ArrowUpRight size={15} aria-hidden />
            </a>
          ) : (
            <span
              aria-disabled
              title="샘플 공고라 원문 링크가 없어요"
              className={`${APPLY_BUTTON} cursor-not-allowed opacity-40`}
            >
              지원하기
              <ArrowUpRight size={15} aria-hidden />
            </span>
          )}
        </div>
      </div>
    </article>
  )
}

function FitScore({ score }: { score: number }) {
  return (
    <span
      className={`shrink-0 text-right tabular-nums ${score >= 70 ? 'text-[var(--editorial-strong)]' : 'text-[var(--editorial-muted)]'}`}
    >
      <span className="text-lg font-semibold">{score}</span>
      <span className="text-xs">%</span>
      <span className="sr-only"> 맞음</span>
    </span>
  )
}

/* 왼쪽 칸 위 한 줄 — 마이 페이지 기본 조건이 걸려 있는지, 없으면 저장해 두라고 */
function MyDefaultsNote({ hasDefaults }: { hasDefaults: boolean }) {
  return (
    <p className="mt-3 rounded-md bg-[var(--editorial-wash)] px-3 py-2.5 text-xs leading-5 text-[var(--editorial-muted)]">
      {hasDefaults ? (
        <>
          내 정보의 기본 조건으로 보고 있어요. 여기서 바꾼 건 이번에만 적용돼요.{' '}
          <Link href="/my" className="font-medium text-[var(--editorial-accent)] hover:underline">
            기본 조건 수정
          </Link>
        </>
      ) : (
        <>
          매번 고르기 번거롭다면{' '}
          <Link href="/my" className="font-medium text-[var(--editorial-accent)] hover:underline">
            내 정보에 기본 조건 저장
          </Link>
        </>
      )}
    </p>
  )
}
