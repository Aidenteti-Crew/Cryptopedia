'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Check } from 'lucide-react'

import {
  countCheckedConditions,
  emptyCareerProfile,
  loadCurrency,
  nearestSalaryStep,
  saveCurrency,
  type CareerProfile,
  type Currency,
} from '@/lib/careers'
import { useCareerPrefs } from '@/lib/career-account'

import { AboutHeader } from './about-header'
import { CareerProfileFields } from './career-fields'

/* 내 정보 (/my) — 채용 기본 조건을 한 번 저장해 두면, 채용 목록을 열 때 그 조건으로 바로 맞춤 정렬된다
   (11/11 회의: 데브폴리오 마이 페이지처럼 스킬 · 경력을 넣어 두고, 채용 목록의 왼쪽 조건은 그대로 둔다).
   채용 목록 왼쪽과 달리 누르는 즉시 저장하지 않는다 — 기본값이라 '저장'을 눌러야 바뀐다.
   로그인하면 계정에, 로그인 전에는 이 브라우저에 저장한다 (lib/career-account.ts). */

const SECTION_COUNT = 5

const filledSections = (profile: CareerProfile) =>
  [
    profile.roles.length,
    profile.skills.length,
    profile.experience,
    profile.workModes.length,
    profile.minSalary,
  ].filter(Boolean).length

export function MyPage() {
  const [saved, setSaved] = useState<CareerProfile>(emptyCareerProfile)
  const [draft, setDraft] = useState<CareerProfile>(emptyCareerProfile)
  const [currency, setCurrency] = useState<Currency>('KRW')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const { prefs, place, update } = useCareerPrefs()

  useEffect(() => setCurrency(loadCurrency()), [])

  // 계정(또는 이 브라우저)을 다 읽으면 한 번만 채운다 — 그 뒤로는 고치는 중인 값을 덮지 않는다
  // 그 전까지는 조건 카드를 숨겨 둔다 — 빈 조건으로 그렸다가 저장된 조건으로 바뀌며 깜빡이지 않게
  const started = useRef(false)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    if (place === 'loading' || started.current) return
    started.current = true
    const mine = prefs.defaultProfile ?? emptyCareerProfile()
    setSaved(mine)
    setDraft(mine)
    setLoaded(true)
  }, [place, prefs.defaultProfile])
  const hidden = loaded ? 'opacity-100' : 'invisible opacity-0'

  const dirty = JSON.stringify(saved) !== JSON.stringify(draft)
  const filled = filledSections(draft)

  const edit = (next: CareerProfile) => {
    setDraft(next)
    setStatus('idle')
  }

  const changeCurrency = (next: Currency) => {
    setCurrency(next)
    saveCurrency(next)
    if (draft.minSalary && draft.minSalary.currency !== next)
      edit({ ...draft, minSalary: nearestSalaryStep(draft.minSalary, next) })
  }

  const save = async () => {
    const snapshot = draft
    setStatus('saving')
    const ok = await update({ defaultProfile: countCheckedConditions(snapshot) ? snapshot : null })
    if (ok) {
      setSaved(snapshot)
      setStatus('saved')
    } else setStatus('failed')
  }

  return (
    <div className="editorial-root min-h-screen bg-[var(--editorial-wash)] text-[var(--editorial-ink)]">
      <AboutHeader light />
      <main className="mx-auto w-full max-w-[1160px] px-4 pb-24 pt-24 sm:px-8 lg:pt-32">
        <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.02em] text-[var(--editorial-strong)] sm:text-[36px]">
          내 정보
        </h1>
        <p className="mt-2 text-[14px] text-[var(--editorial-muted)]">
          한 번 저장해 두면 채용 목록이 이 조건으로 바로 맞춰져요.
        </p>

        <section
          aria-labelledby="career-defaults"
          aria-busy={!loaded}
          className={`${hidden} transition-opacity duration-150 mt-8 rounded-lg border border-[var(--editorial-line)] bg-[var(--editorial-paper)] shadow-[0_1px_2px_rgba(0,0,0,0.04)]`}
        >
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--editorial-line)] px-5 py-5 sm:px-7">
            <div>
              <h2
                id="career-defaults"
                className="text-[17px] font-semibold text-[var(--editorial-strong)]"
              >
                채용 기본 조건
              </h2>
              <p className="mt-1 text-[13px] text-[var(--editorial-muted)]">
                직무 · 스킬 · 경력 · 근무 · 희망 연봉
              </p>
            </div>
            <Progress filled={filled} />
          </header>

          <div className="px-5 py-6 sm:px-7">
            <CareerProfileFields
              profile={draft}
              currency={currency}
              onChange={edit}
              onCurrencyChange={changeCurrency}
              size="md"
            />
          </div>

          <footer className="flex flex-col-reverse gap-3 border-t border-[var(--editorial-line)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <p role="status" aria-live="polite" className="text-[13px]">
              {status === 'saved' ? (
                <span className="inline-flex items-center gap-1.5 text-[var(--editorial-secondary)]">
                  <Check size={14} aria-hidden />
                  저장했어요 ·{' '}
                  <Link
                    href="/careers"
                    className="inline-flex items-center gap-0.5 font-medium text-[var(--editorial-accent)] hover:underline"
                  >
                    맞춤 공고 보기
                    <ArrowRight size={13} aria-hidden />
                  </Link>
                </span>
              ) : status === 'failed' ? (
                <span className="text-[var(--editorial-accent)]">
                  {place === 'account'
                    ? '저장하지 못했어요. 잠시 뒤 다시 저장해 주세요.'
                    : '저장하지 못했어요. 브라우저 저장소가 막혀 있는지 확인해 주세요.'}
                </span>
              ) : status === 'saving' ? (
                <span className="text-[var(--editorial-muted)]">저장하는 중…</span>
              ) : dirty ? (
                <span className="text-[var(--editorial-ink)]">저장하지 않은 변경이 있어요</span>
              ) : (
                <span className="text-[var(--editorial-muted)]">
                  {countCheckedConditions(saved)
                    ? '채용 목록에 이 조건이 기본으로 걸려요'
                    : '아직 저장한 조건이 없어요'}
                </span>
              )}
            </p>
            <div className="flex gap-2 sm:shrink-0">
              <button
                type="button"
                onClick={() => edit(saved)}
                disabled={!dirty}
                className="min-h-10 flex-1 rounded-md border border-[var(--editorial-line)] px-4 text-sm text-[var(--editorial-ink)] hover:border-[var(--editorial-accent)] disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
              >
                되돌리기
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={!dirty || status === 'saving' || place === 'loading'}
                className="min-h-10 flex-1 rounded-md bg-[var(--editorial-accent)] px-5 text-sm font-medium text-[var(--editorial-on-accent)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
              >
                저장
              </button>
            </div>
          </footer>
        </section>

        <p className="mt-4 text-xs leading-5 text-[var(--editorial-muted)]">
          {place === 'account'
            ? '로그인한 계정에 저장돼요. 다른 기기에서 로그인해도 그대로예요.'
            : place === 'browser'
              ? '로그인하지 않아서 이 브라우저에만 저장돼요. 로그인하면 계정으로 옮겨져요.'
              : '\u00a0'}
        </p>
      </main>
    </div>
  )
}

/* 다섯 항목 중 몇 개를 채웠는지 — 막대 하나와 숫자 */
function Progress({ filled }: { filled: number }) {
  return (
    <div className="flex items-center gap-3" aria-label={`${SECTION_COUNT}개 중 ${filled}개 입력`}>
      <div className="h-1.5 w-28 overflow-hidden rounded-full bg-[var(--editorial-hover)]">
        <div
          className="h-full rounded-full bg-[var(--editorial-accent)] transition-[width]"
          style={{ width: `${(filled / SECTION_COUNT) * 100}%` }}
        />
      </div>
      <span aria-hidden className="text-xs tabular-nums text-[var(--editorial-muted)]">
        {filled}/{SECTION_COUNT}
      </span>
    </div>
  )
}
