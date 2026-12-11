import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Knex } from 'knex';

import {
  FEELINGS,
  type Attendance,
  type AttendancePut,
  type PublicReviews,
  type Review,
  type ReviewCounts,
} from './event-attendance.dto';

const TABLE = 'core.user_event_attendance';
const MAX_PUBLIC_COMMENTS = 20;

export interface AttendanceRow {
  event_id: string;
  feeling: string | null;
  good_points: string[] | null;
  bad_points: string[] | null;
  comment: string | null;
  visibility: string;
  reviewed_at: Date | null;
  created_at: Date;
}

export function toAttendance(row: AttendanceRow): Attendance {
  return {
    eventId: row.event_id,
    attendedAt: row.created_at.toISOString(),
    review: row.feeling
      ? {
          // DB 제약(ck_uea_*)이 값 목록을 지키므로 그대로 쓴다
          feeling: row.feeling as Review['feeling'],
          goodPoints: (row.good_points ?? []) as Review['goodPoints'],
          badPoints: (row.bad_points ?? []) as Review['badPoints'],
          comment: row.comment,
          visibility: row.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
          reviewedAt: row.reviewed_at ? row.reviewed_at.toISOString() : null,
        }
      : null,
  };
}

/** 저장할 후기 컬럼. review 를 빼면 {} (후기는 그대로), null 이면 후기를 비운다 */
export function reviewColumns(put: AttendancePut): Record<string, unknown> {
  if (put.review === undefined) return {};
  if (put.review === null)
    return { feeling: null, good_points: [], bad_points: [], comment: null, visibility: 'PUBLIC', reviewed_at: null };
  const r = put.review;
  return {
    feeling: r.feeling,
    good_points: r.goodPoints,
    bad_points: r.badPoints,
    comment: r.comment,
    visibility: r.visibility,
    reviewed_at: new Date(),
  };
}

/** 공개 후기 행들을 화면용으로 모은다 — 아쉬웠던 점은 넣지 않는다 */
export function toPublicReviews(eventId: string, rows: AttendanceRow[]): PublicReviews {
  const feelings = Object.fromEntries(FEELINGS.map((f) => [f, 0])) as PublicReviews['feelings'];
  const goodPoints: PublicReviews['goodPoints'] = {};
  const comments: PublicReviews['comments'] = [];
  for (const row of rows) {
    const feeling = row.feeling as (typeof FEELINGS)[number] | null;
    if (!feeling || !(feeling in feelings)) continue;
    feelings[feeling]++;
    for (const point of row.good_points ?? [])
      goodPoints[point as keyof PublicReviews['goodPoints']] =
        (goodPoints[point as keyof PublicReviews['goodPoints']] ?? 0) + 1;
    if (row.comment && comments.length < MAX_PUBLIC_COMMENTS)
      comments.push({
        feeling,
        comment: row.comment,
        reviewedAt: row.reviewed_at ? row.reviewed_at.toISOString() : null,
      });
  }
  return { eventId, count: FEELINGS.reduce((sum, f) => sum + feelings[f], 0), feelings, goodPoints, comments };
}

export function toReviewCounts(
  rows: { event_id: string; feeling: string; n: string | number }[],
): ReviewCounts {
  const items: ReviewCounts['items'] = {};
  for (const row of rows) {
    const feeling = row.feeling as (typeof FEELINGS)[number];
    if (!FEELINGS.includes(feeling)) continue;
    const counts = (items[row.event_id] ??= { MEH: 0, GOOD: 0, GREAT: 0 });
    counts[feeling] += Number(row.n);
  }
  return { items };
}

const COLUMNS = [
  'event_id',
  'feeling',
  'good_points',
  'bad_points',
  'comment',
  'visibility',
  'reviewed_at',
  'created_at',
];

@Injectable()
export class EventAttendanceService {
  constructor(@Inject('KNEX_CONNECTION') private readonly knex: Knex) {}

  async list(userId: string): Promise<Attendance[]> {
    const rows: AttendanceRow[] = await this.knex(TABLE)
      .select(COLUMNS)
      .where({ user_id: userId })
      .orderBy('created_at', 'desc');
    return rows.map(toAttendance);
  }

  /** 이미 시작했고 취소되지 않은 행사에만 참석을 남길 수 있다 */
  private async assertAttendable(eventId: string): Promise<void> {
    const row = await this.knex('content.chain_event')
      .where({ event_key: eventId })
      .whereNull('revoked_at')
      .where('starts_at', '<=', this.knex.fn.now())
      .where((q) => q.whereNull('status_override').orWhereNot('status_override', 'CANCELLED'))
      .first('event_key');
    if (!row) throw new NotFoundException('Event not found or not started yet.');
  }

  async attend(userId: string, eventId: string, put: AttendancePut): Promise<Attendance> {
    await this.assertAttendable(eventId);
    const columns = reviewColumns(put);
    const [row] = await this.knex(TABLE)
      .insert({ user_id: userId, event_id: eventId, ...columns })
      .onConflict(['user_id', 'event_id'])
      .merge({ ...columns, updated_at: this.knex.fn.now() })
      .returning<AttendanceRow[]>(COLUMNS);
    return toAttendance(row);
  }

  async unattend(userId: string, eventId: string): Promise<void> {
    await this.knex(TABLE).where({ user_id: userId, event_id: eventId }).delete();
  }

  /** 여러 행사의 공개 후기 느낌별 수 — 달력 카드용. 공개 후기가 없는 행사는 빠진다 */
  async reviewCounts(eventIds: string[]): Promise<ReviewCounts> {
    if (!eventIds.length) return { items: {} };
    const rows: { event_id: string; feeling: string; n: string | number }[] = await this.knex(TABLE)
      .select('event_id', 'feeling')
      .count({ n: '*' })
      .whereIn('event_id', eventIds)
      .where({ visibility: 'PUBLIC' })
      .whereNotNull('feeling')
      .groupBy('event_id', 'feeling');
    return toReviewCounts(rows);
  }

  async publicReviews(eventId: string): Promise<PublicReviews> {
    const rows: AttendanceRow[] = await this.knex(TABLE)
      .select(COLUMNS)
      .where({ event_id: eventId, visibility: 'PUBLIC' })
      .whereNotNull('feeling')
      .orderBy('reviewed_at', 'desc');
    return toPublicReviews(eventId, rows);
  }
}
