import { z } from 'zod';

/* 행사 참석 · 후기 — 웹 lib/event-attendance.ts 와 같은 값 목록.
   선택지 이름(한국어)은 웹이 정하고, 여기서는 id 만 받는다. */
export const FEELINGS = ['MEH', 'GOOD', 'GREAT'] as const;
export const GOOD_POINTS = [
  'CONTENT',
  'BEGINNER',
  'NETWORKING',
  'SPEAKERS',
  'HANDS_ON',
  'SMOOTH',
] as const;
export const BAD_POINTS = ['PROMO', 'HARD', 'DELAYED', 'VENUE'] as const;
export const MAX_COMMENT = 200;

const unique = <T>(items: T[]) => new Set(items).size === items.length;

export const reviewBodySchema = z
  .object({
    feeling: z.enum(FEELINGS),
    goodPoints: z.array(z.enum(GOOD_POINTS)).max(GOOD_POINTS.length).refine(unique).default([]),
    badPoints: z.array(z.enum(BAD_POINTS)).max(BAD_POINTS.length).refine(unique).default([]),
    // 공백만 쓴 한 줄 후기는 없는 것으로
    comment: z
      .string()
      .trim()
      .max(MAX_COMMENT)
      .nullable()
      .default(null)
      .transform((text) => (text ? text : null)),
    visibility: z.enum(['PUBLIC', 'PRIVATE']),
  })
  .strict();

export type ReviewBody = z.infer<typeof reviewBodySchema>;

/** PUT — 참석 표시. review 를 보내면 후기도 저장하고, null 이면 후기만 지운다. 빼면 후기는 그대로 */
export const attendancePutSchema = z
  .object({ review: reviewBodySchema.nullable().optional() })
  .strict();

export type AttendancePut = z.infer<typeof attendancePutSchema>;

/** 행사 id 모양 — chain_event.event_key (예: luma:evt-abc, 해시) */
export const eventIdSchema = z.string().trim().min(1).max(300);

export interface Review extends ReviewBody {
  reviewedAt: string | null;
}

export interface Attendance {
  eventId: string;
  attendedAt: string;
  review: Review | null;
}

export interface AttendanceList {
  items: Attendance[];
}

/** 달력 카드용 — 한 번에 묻는 행사 id 목록 (?ids=a,b,c) */
export const MAX_COUNT_IDS = 100;
export const reviewCountIdsSchema = z
  .string()
  .default('')
  .transform((value) => [...new Set(value.split(',').map((id) => id.trim()).filter(Boolean))])
  .pipe(z.array(eventIdSchema).max(MAX_COUNT_IDS));

/** 행사별 공개 후기 느낌 수. 공개 후기가 없는 행사는 빠진다 */
export interface ReviewCounts {
  items: Record<string, Record<(typeof FEELINGS)[number], number>>;
}

/* 누구나 보는 공개 후기 — 이름 없이. 아쉬웠던 점은 내보내지 않는다 */
export interface PublicReviews {
  eventId: string;
  count: number;
  feelings: Record<(typeof FEELINGS)[number], number>;
  goodPoints: Partial<Record<(typeof GOOD_POINTS)[number], number>>;
  comments: { feeling: (typeof FEELINGS)[number]; comment: string; reviewedAt: string | null }[];
}
