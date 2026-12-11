'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'

import type { EventEntry } from '@/lib/cryptopedia-types'
import { cryptopediaRepository } from '@/lib/cryptopedia-repository'
import { eventsChainParam } from '@/lib/cryptopedia-routes'
import { calendarDay } from '@/lib/editorial-discovery'
import { useEventBookmarks } from '@/lib/event-bookmarks'
import { feelingOf, useEventAttendance, type Attendance } from '@/lib/event-attendance'
import {
  calendarEvents,
  chainOptions,
  withSelectedChains,
  eventHref,
  eventsOnDay,
  eventTitle,
  eventWhen,
  filterPlatformEvents,
  groupPlatformEvents,
  listedEventIds,
  listedEvents,
  neighbors,
} from '@/lib/platform-events'

import type { EditorialViewMode } from './editorial-view-toggle'
import { EventDetailPanel } from './platform-event-detail'
import { ARCHIVE_HREF, PlatformEventList } from './platform-event-list'
import { PlatformEventsCalendarView } from './platform-events-calendar-view'
import { PlatformEventsToolbar } from './platform-events-toolbar'
import { EventSuggestButton } from './event-suggest-button'
import { PLATFORM_BODY_GAP, PLATFORM_MAIN, PlatformPageHeader } from './platform-page'
import { PlatformShell } from './platform-shell'

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; events: EventEntry[] }
  | { status: 'error' }

const MUTED = 'text-sm text-[var(--editorial-muted)]'

export function PlatformEventsPage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  useEffect(() => {
    let cancelled = false
    cryptopediaRepository
      .getEvents('all')
      .then((feed) => !cancelled && setState({ status: 'ready', events: feed.items }))
      .catch(() => !cancelled && setState({ status: 'error' }))
    return () => {
      cancelled = true
    }
  }, [])
  const router = useRouter()
  const searchParams = useSearchParams()
  const selectedId = searchParams.get('event')
  const now = new Date()
  const today = calendarDay(now.toISOString())

  // This state lives here, not in the URL: opening a detail only changes ?event=, so the page stays mounted.
  const [view, setView] = useState<EditorialViewMode>('calendar')
  // 체인 화면에서 들어오면(?chain=solana) 그 체인 칩을 미리 고른 채로 연다
  const [chains, setChains] = useState<string[]>(() => eventsChainParam(searchParams.get('chain')))
  const [savedOnly, setSavedOnly] = useState(false)
  // 참석한 행사만 — 로그인해서 참석 기록을 읽었을 때만 칩이 보인다
  const [attendedOnly, setAttendedOnly] = useState(false)
  const [day, setDay] = useState(today)
  const bookmarks = useEventBookmarks()
  const attendance = useEventAttendance()
  const showAttended = attendedOnly && attendance.ready

  const allEvents = state.status === 'ready' ? state.events : null
  const listed = useMemo(() => (allEvents ? listedEvents(allEvents) : []), [allEvents])
  // The calendar also draws past events (faded); the list keeps only those not yet over.
  const inCalendar = useMemo(() => (allEvents ? calendarEvents(allEvents) : []), [allEvents])
  // 참석한 행사는 대부분 지난 행사라 보기 방식과 상관없이 지난 행사까지 본다
  const pool = view === 'calendar' || showAttended ? inCalendar : listed
  // 미리 고른 체인에 아직 행사가 없어도 칩은 보여야 풀 수 있다
  const options = useMemo(() => withSelectedChains(chainOptions(pool), chains), [pool, chains])
  const savedIds = useMemo(() => new Set(bookmarks.ids), [bookmarks.ids])
  const savedCount = pool.filter((event) => savedIds.has(event.id)).length
  const attendedCount = inCalendar.filter((event) => attendance.ids.has(event.id)).length
  const shown = useMemo(
    () =>
      filterPlatformEvents(pool, {
        chains,
        savedIds: savedOnly ? savedIds : null,
        attendedIds: showAttended ? attendance.ids : null,
      }),
    [pool, chains, savedOnly, savedIds, showAttended, attendance.ids]
  )
  const attendedShown = useMemo(
    () => (showAttended ? [...shown].sort((a, b) => b.startsAt.localeCompare(a.startsAt)) : []),
    [showAttended, shown]
  )
  const groups = groupPlatformEvents(shown, now)
  const filtering = chains.length > 0 || savedOnly || showAttended

  // Any loaded event opens, listed or not, so a shared link to a past event still works.
  const selected = allEvents?.find((e) => e.id === selectedId) ?? null
  const shownIds = showAttended
    ? attendedShown.map((e) => e.id)
    : view === 'calendar'
      ? eventsOnDay(shown, day).map((e) => e.id)
      : listedEventIds(groups)
  const { previous, next } = selectedId ? neighbors(shownIds, selectedId) : { previous: null, next: null }
  const open = (id: string) => router.push(eventHref(id), { scroll: false })

  const toggleChain = (key: string) =>
    setChains((current) => (current.includes(key) ? current.filter((c) => c !== key) : [...current, key]))

  let emptyNote: string | null = null
  if (!shown.length && filtering) {
    emptyNote =
      showAttended && attendedCount === 0
        ? '아직 참석 표시한 행사가 없어요. 다녀온 행사를 열어 "참석했어요"를 눌러 보세요.'
        : savedOnly && savedCount === 0
          ? '아직 담은 관심 행사가 없어요. 행사 카드의 하트를 누르면 여기에 모아 볼 수 있어요.'
          : '조건에 맞는 행사가 없어요. 체인이나 관심 행사 선택을 바꿔 보세요.'
  }

  return (
    <PlatformShell>
      {/* 너비 · 여백 · 제목은 채용 페이지와 같은 골격 (platform-page.tsx) — 목록 보기만 안쪽을 좁힌다 */}
      <main className={PLATFORM_MAIN}>
        <PlatformPageHeader eyebrow="Events" title="행사/이벤트" action={<EventSuggestButton />}>
          체인별로 행사를 골라 달력에서 보고, 하트를 눌러 관심 행사만 따로 모아 볼 수 있어요. 신청은 각 행사의 공식 페이지에서 해요.
        </PlatformPageHeader>
        <div className={PLATFORM_BODY_GAP}>
          {state.status === 'loading' && <p className={MUTED}>행사를 불러오는 중…</p>}
          {state.status === 'error' && <p className={MUTED}>행사를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>}
          {allEvents && (
            <div className="space-y-6">
              <PlatformEventsToolbar
                view={view}
                onViewChange={setView}
                chains={options}
                selectedChains={chains}
                onToggleChain={toggleChain}
                onClearChains={() => setChains([])}
                savedOnly={savedOnly}
                savedCount={savedCount}
                onToggleSavedOnly={() => setSavedOnly((on) => !on)}
                attended={
                  attendance.ready
                    ? { on: attendedOnly, count: attendedCount, onToggle: () => setAttendedOnly((on) => !on) }
                    : undefined
                }
              />
              {showAttended ? (
                emptyNote ? (
                  <p className={MUTED}>{emptyNote}</p>
                ) : (
                  <AttendedEventList events={attendedShown} getAttendance={attendance.get} onOpen={open} />
                )
              ) : view === 'calendar' ? (
                <>
                  {emptyNote && <p className={MUTED}>{emptyNote}</p>}
                  <PlatformEventsCalendarView events={shown} day={day} now={now} onSelectDay={setDay} />
                </>
              ) : emptyNote ? (
                <p className={MUTED}>{emptyNote}</p>
              ) : (
                // 목록 카드는 읽기 좋은 너비로 — 페이지 너비(1160)는 그대로
                <div className="max-w-[760px]">
                  <PlatformEventList groups={groups} now={now} />
                </div>
              )}
            </div>
          )}
        </div>
        {allEvents && (view === 'calendar' || listed.length > 0) && (
          <Link
            href={ARCHIVE_HREF}
            className="mt-12 inline-block text-sm text-[var(--editorial-muted)] hover:text-[var(--editorial-accent)]"
          >
            지난 행사 →
          </Link>
        )}
      </main>
      <EventDetailPanel
        event={selected}
        previous={previous}
        next={next}
        onNavigate={open}
        onClose={() => router.push('/events', { scroll: false })}
        shareUrl={selected && typeof window !== 'undefined' ? `${window.location.origin}${eventHref(selected.id)}` : ''}
      />
    </PlatformShell>
  )
}

/* 참석한 행사만 — 최근 행사부터. 후기를 아직 안 썼으면 "후기 쓰기"로 상세를 연다 */
function AttendedEventList({
  events,
  getAttendance,
  onOpen,
}: {
  events: EventEntry[]
  getAttendance: (id: string) => Attendance | null
  onOpen: (id: string) => void
}) {
  return (
    <ol className="divide-y divide-[var(--editorial-line)] border-y border-[var(--editorial-line)]">
      {events.map((event) => {
        const review = getAttendance(event.id)?.review ?? null
        const feeling = review ? feelingOf(review.feeling) : null
        return (
          <li key={event.id}>
            <button
              type="button"
              onClick={() => onOpen(event.id)}
              className="flex w-full items-center gap-4 py-4 text-left hover:bg-[var(--editorial-hover)] sm:px-3"
            >
              <span className="w-32 shrink-0 text-sm tabular-nums text-[var(--editorial-muted)]">
                {eventWhen(event).day}
              </span>
              <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-[var(--editorial-strong)]">
                {eventTitle(event.title)}
              </span>
              <span className="shrink-0 text-sm text-[var(--editorial-muted)]">
                {feeling ? (
                  <>
                    <span aria-hidden>{feeling.emoji}</span> {feeling.label}
                  </>
                ) : (
                  <span className="text-[var(--editorial-accent)]">후기 쓰기</span>
                )}
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}
