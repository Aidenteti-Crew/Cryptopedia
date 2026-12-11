import assert from 'node:assert/strict'
import test from 'node:test'

import {
  BAD_POINTS,
  FEELINGS,
  GOOD_POINTS,
  canAttend,
  publicReviewsSchema,
  reviewSchema,
  summarizeReviews,
  toDraft,
} from './event-attendance'

const NOW = new Date('2026-12-12T03:00:00Z')

test('attendance opens once an event has started, never for a cancelled one', () => {
  assert.equal(canAttend({ startsAt: '2026-12-11T19:00:00+09:00', status: 'PAST' }, NOW), true)
  assert.equal(canAttend({ startsAt: '2026-12-12T10:00:00+09:00', status: 'ONGOING' }, NOW), true)
  assert.equal(canAttend({ startsAt: '2026-12-20T19:00:00+09:00', status: 'UPCOMING' }, NOW), false)
  assert.equal(canAttend({ startsAt: '2026-12-01T19:00:00+09:00', status: 'CANCELLED' }, NOW), false)
})

test('choices match the API lists (apps/api event-attendance.dto.ts)', () => {
  assert.deepEqual(
    FEELINGS.map((f) => f.id),
    ['MEH', 'GOOD', 'GREAT']
  )
  assert.deepEqual(
    GOOD_POINTS.map((p) => p.id),
    ['CONTENT', 'BEGINNER', 'NETWORKING', 'SPEAKERS', 'HANDS_ON', 'SMOOTH']
  )
  assert.deepEqual(
    BAD_POINTS.map((p) => p.id),
    ['PROMO', 'HARD', 'DELAYED', 'VENUE']
  )
  assert.equal(
    reviewSchema.safeParse({ feeling: 'GREAT', goodPoints: ['FREE_FOOD'], badPoints: [], comment: null, visibility: 'PUBLIC' })
      .success,
    false
  )
})

test('editing a saved review sends only the review fields, never reviewedAt', () => {
  const saved = {
    feeling: 'GREAT' as const,
    goodPoints: ['BEGINNER' as const],
    badPoints: [],
    comment: '좋았어요',
    visibility: 'PUBLIC' as const,
    reviewedAt: '2026-12-12T00:00:00Z',
  }
  assert.deepEqual(Object.keys(toDraft(saved)).sort(), ['badPoints', 'comment', 'feeling', 'goodPoints', 'visibility'])
  assert.equal(toDraft(null).comment, null)
})

test('the public summary counts good feelings and orders good points by how often they were picked', () => {
  const reviews = publicReviewsSchema.parse({
    eventId: 'e',
    count: 4,
    feelings: { MEH: 1, GOOD: 1, GREAT: 2 },
    goodPoints: { NETWORKING: 1, BEGINNER: 3, UNKNOWN_LATER: 5 },
    comments: [],
  })
  const summary = summarizeReviews(reviews)
  assert.equal(summary.positive, 3)
  assert.deepEqual(
    summary.points.map((p) => [p.label, p.count]),
    [
      ['초보도 따라가기 좋았어요', 3],
      ['네트워킹이 좋았어요', 1],
    ]
  )
})
