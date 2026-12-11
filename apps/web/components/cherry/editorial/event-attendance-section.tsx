'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check } from 'lucide-react'

import type { EventEntry } from '@/lib/cryptopedia-types'
import {
  BAD_POINTS,
  FEELINGS,
  GOOD_POINTS,
  MAX_COMMENT,
  canAttend,
  feelingOf,
  fetchPublicReviews,
  summarizeReviews,
  toDraft,
  useEventAttendance,
  type Attendance,
  type PublicReviews,
  type ReviewDraft,
} from '@/lib/event-attendance'
import { eventHref } from '@/lib/platform-events'
import { loginHref } from '@/lib/session'

const LABEL = 'text-xs text-[var(--editorial-muted)]'
const chip = 'inline-flex min-h-9 items-center gap-1.5 border px-3 text-sm transition-colors'
const chipOn = 'border-[var(--editorial-accent)] bg-[var(--editorial-accent)] text-[var(--editorial-on-accent)]'
const chipOff =
  'border-[var(--editorial-line)] text-[var(--editorial-ink)] hover:border-[var(--editorial-accent)]'

/* 행사 상세의 참석 · 후기 칸 — 이미 시작한 행사에만.
   누구나: 공개 후기 요약(이름 없이). 로그인: "참석했어요" 체크 → 후기 쓰기 · 고치기. 로그인 전: 한 줄 안내. */
export function EventAttendanceSection({ event }: { event: EventEntry }) {
  const attendance = useEventAttendance()
  const [reviews, setReviews] = useState<PublicReviews | null>(null)
  const [reviewsVersion, setReviewsVersion] = useState(0)
  const open = canAttend(event)

  useEffect(() => {
    if (!open) return
    let alive = true
    void fetchPublicReviews(event.id).then((result) => alive && setReviews(result))
    return () => {
      alive = false
    }
  }, [event.id, open, reviewsVersion])

  if (!open) return null
  const mine = attendance.get(event.id)

  return (
    <section aria-label="참석 · 후기" className="space-y-4 border-t border-[var(--editorial-line)] pt-6">
      {attendance.ready ? (
        <MyAttendance
          key={event.id}
          event={event}
          mine={mine}
          onAttend={() => attendance.attend(event.id)}
          onUnattend={() => attendance.unattend(event.id)}
          onSave={async (draft) => {
            const ok = await attendance.saveReview(event.id, draft)
            if (ok) setReviewsVersion((v) => v + 1)
            return ok
          }}
        />
      ) : (
        !attendance.signedIn && (
          <p className="text-sm text-[var(--editorial-muted)]">
            다녀온 행사라면{' '}
            <Link href={loginHref(eventHref(event.id))} className="text-[var(--editorial-accent)] underline-offset-2 hover:underline">
              로그인
            </Link>
            하고 참석 체크와 후기를 남겨 보세요.
          </p>
        )
      )}
      {reviews && reviews.count > 0 && <PublicReviewList reviews={reviews} />}
    </section>
  )
}

function MyAttendance({
  event,
  mine,
  onAttend,
  onUnattend,
  onSave,
}: {
  event: EventEntry
  mine: Attendance | null
  onAttend: () => Promise<boolean>
  onUnattend: () => Promise<boolean>
  onSave: (draft: ReviewDraft) => Promise<boolean>
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState(false)

  const run = async (action: () => Promise<boolean>) => {
    setBusy(true)
    setFailed(false)
    const ok = await action()
    setBusy(false)
    setFailed(!ok)
    return ok
  }

  const toggle = () => {
    if (!mine) return void run(onAttend)
    // 참석을 지우면 후기도 같이 지워진다
    if (mine.review && !window.confirm('참석 표시를 지우면 남긴 후기도 함께 지워져요. 지울까요?')) return
    void run(onUnattend).then((ok) => ok && setEditing(false))
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        role="checkbox"
        aria-checked={!!mine}
        disabled={busy}
        onClick={toggle}
        className="flex w-full items-center gap-3 border border-[var(--editorial-line)] p-3 text-left hover:border-[var(--editorial-accent)] disabled:opacity-60"
      >
        <span
          aria-hidden
          className={`flex h-5 w-5 shrink-0 items-center justify-center border ${
            mine ? 'border-[var(--editorial-accent)] bg-[var(--editorial-accent)] text-[var(--editorial-on-accent)]' : 'border-[var(--editorial-line)]'
          }`}
        >
          {mine && <Check size={13} strokeWidth={3} />}
        </span>
        <span className="text-[15px] font-medium text-[var(--editorial-strong)]">참석했어요</span>
        <span className="ml-auto text-xs text-[var(--editorial-muted)]">나만 보는 기록</span>
      </button>
      {failed && <p role="alert" className="text-sm text-[var(--editorial-accent)]">저장하지 못했어요. 잠시 뒤 다시 해 주세요.</p>}

      {mine &&
        (mine.review && !editing ? (
          <MyReview attendance={mine} onEdit={() => setEditing(true)} />
        ) : (
          <ReviewForm
            initial={mine.review ?? null}
            busy={busy}
            onCancel={mine.review ? () => setEditing(false) : undefined}
            onSave={async (draft) => {
              const ok = await run(() => onSave(draft))
              if (ok) setEditing(false)
            }}
            eventTitle={event.title}
          />
        ))}
    </div>
  )
}

function MyReview({ attendance, onEdit }: { attendance: Attendance; onEdit: () => void }) {
  const review = attendance.review!
  const feeling = feelingOf(review.feeling)
  const labels = (list: readonly { id: string; label: string }[], picked: string[]) =>
    list.filter((item) => picked.includes(item.id)).map((item) => item.label)
  return (
    <div className="space-y-2 border border-[var(--editorial-line)] p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[15px] text-[var(--editorial-strong)]">
          <span aria-hidden>{feeling?.emoji}</span> {feeling?.label}
        </p>
        <div className="flex items-center gap-3">
          <span className={LABEL}>{review.visibility === 'PUBLIC' ? '공개' : '나만 보기'}</span>
          <button type="button" onClick={onEdit} className="text-sm text-[var(--editorial-accent)] hover:underline">
            고치기
          </button>
        </div>
      </div>
      {review.goodPoints.length > 0 && (
        <p className="text-sm text-[var(--editorial-ink)]">👍 {labels(GOOD_POINTS, review.goodPoints).join(' · ')}</p>
      )}
      {review.badPoints.length > 0 && (
        <p className="text-sm text-[var(--editorial-muted)]">아쉬운 점 · {labels(BAD_POINTS, review.badPoints).join(' · ')}</p>
      )}
      {review.comment && <p className="whitespace-pre-line text-sm leading-6 text-[var(--editorial-ink)]">“{review.comment}”</p>}
    </div>
  )
}

function ReviewForm({
  initial,
  busy,
  onSave,
  onCancel,
  eventTitle,
}: {
  initial: ReviewDraft | null
  busy: boolean
  onSave: (draft: ReviewDraft) => void
  onCancel?: () => void
  eventTitle: string
}) {
  // 처음 쓰는 후기는 느낌을 직접 고르게 한다 (기본값을 미리 찍어 두지 않는다)
  // 저장된 후기에는 reviewedAt 이 붙어 있다 — 서버는 모르는 항목을 거절하므로 보낼 항목만 남긴다
  const [draft, setDraft] = useState<ReviewDraft>(() => toDraft(initial))
  const [feelingPicked, setFeelingPicked] = useState(!!initial)
  const toggleIn = <T extends string>(list: T[], id: T) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  const comment = draft.comment ?? ''

  return (
    <form
      aria-label={`${eventTitle} 후기`}
      onSubmit={(e) => {
        e.preventDefault()
        if (!feelingPicked) return
        onSave({ ...draft, comment: comment.trim() ? comment.trim() : null })
      }}
      className="space-y-5 border border-[var(--editorial-line)] p-4"
    >
      <fieldset>
        <legend className="text-[15px] font-medium text-[var(--editorial-strong)]">어떠셨어요?</legend>
        <div role="radiogroup" aria-label="전체 느낌" className="mt-3 grid grid-cols-3 gap-2">
          {FEELINGS.map((feeling) => {
            const on = feelingPicked && draft.feeling === feeling.id
            return (
              <button
                key={feeling.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  setDraft({ ...draft, feeling: feeling.id })
                  setFeelingPicked(true)
                }}
                className={`flex flex-col items-center gap-1 border py-3 text-sm ${on ? chipOn : chipOff}`}
              >
                <span aria-hidden className="text-2xl">
                  {feeling.emoji}
                </span>
                {feeling.label}
              </button>
            )
          })}
        </div>
      </fieldset>

      {feelingPicked && (
        <>
          <PointPicker
            legend="좋았던 점"
            items={GOOD_POINTS}
            picked={draft.goodPoints}
            onToggle={(id) => setDraft({ ...draft, goodPoints: toggleIn(draft.goodPoints, id) })}
          />
          <PointPicker
            legend="아쉬웠던 점"
            note="공개 후기에도 보이지 않아요"
            items={BAD_POINTS}
            picked={draft.badPoints}
            onToggle={(id) => setDraft({ ...draft, badPoints: toggleIn(draft.badPoints, id) })}
          />
          <label className="block">
            <span className={LABEL}>한 줄 후기 (선택)</span>
            <textarea
              value={comment}
              maxLength={MAX_COMMENT}
              rows={2}
              onChange={(e) => setDraft({ ...draft, comment: e.target.value })}
              placeholder="다른 참석자에게 도움이 될 한마디"
              className="mt-2 w-full resize-none border border-[var(--editorial-line)] bg-transparent p-3 text-sm text-[var(--editorial-ink)] placeholder:text-[var(--editorial-muted)] focus:border-[var(--editorial-accent)] focus:outline-none"
            />
            <span className="block text-right text-xs tabular-nums text-[var(--editorial-muted)]">
              {comment.length}/{MAX_COMMENT}
            </span>
          </label>
          <fieldset>
            <legend className={LABEL}>공개 범위</legend>
            <div role="radiogroup" aria-label="공개 범위" className="mt-2 flex gap-2">
              {(
                [
                  ['PUBLIC', '공개'],
                  ['PRIVATE', '나만 보기'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={draft.visibility === value}
                  onClick={() => setDraft({ ...draft, visibility: value })}
                  className={`${chip} ${draft.visibility === value ? chipOn : chipOff}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs leading-5 text-[var(--editorial-muted)]">
              {draft.visibility === 'PUBLIC'
                ? '좋았던 점과 한 줄 후기가 이름 없이 이 행사에 보여요.'
                : '나에게만 보이고, 행사 후기 집계에도 들어가지 않아요.'}
            </p>
          </fieldset>
        </>
      )}

      <div className="flex justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className={`${chip} ${chipOff}`}>
            취소
          </button>
        )}
        <button
          type="submit"
          disabled={!feelingPicked || busy}
          className="inline-flex min-h-9 items-center bg-[var(--editorial-accent)] px-4 text-sm font-medium text-[var(--editorial-on-accent)] disabled:opacity-40"
        >
          {busy ? '저장하는 중…' : '후기 저장'}
        </button>
      </div>
    </form>
  )
}

function PointPicker<T extends string>({
  legend,
  note,
  items,
  picked,
  onToggle,
}: {
  legend: string
  note?: string
  items: readonly { id: T; label: string }[]
  picked: T[]
  onToggle: (id: T) => void
}) {
  return (
    <fieldset>
      <legend className={LABEL}>
        {legend} (여러 개 골라도 돼요){note && ` · ${note}`}
      </legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {items.map((item) => {
          const on = picked.includes(item.id)
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(item.id)}
              className={`${chip} ${on ? chipOn : chipOff}`}
            >
              {item.label}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function PublicReviewList({ reviews }: { reviews: PublicReviews }) {
  const { positive, points } = summarizeReviews(reviews)
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium text-[var(--editorial-strong)]">
        참석자 후기 {reviews.count}개
        {positive > 0 && <span className="ml-2 font-normal text-[var(--editorial-muted)]">· {positive}명이 좋았대요</span>}
      </h3>
      {points.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="많이 고른 좋았던 점">
          {points.map((point) => (
            <li key={point.id} className="border border-[var(--editorial-line)] px-2.5 py-1 text-sm text-[var(--editorial-ink)]">
              {point.label} <span className="tabular-nums text-[var(--editorial-muted)]">{point.count}</span>
            </li>
          ))}
        </ul>
      )}
      {reviews.comments.length > 0 && (
        <ul className="space-y-2">
          {reviews.comments.map((item, index) => (
            <li key={index} className="text-sm leading-6 text-[var(--editorial-ink)]">
              <span aria-hidden>{feelingOf(item.feeling)?.emoji}</span> {item.comment}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
