import { z } from 'zod';

/* 베타 의견 — 웹 lib/beta-feedback.ts 와 같은 값 목록 */
export const FEEDBACK_KINDS = ['BUG', 'CONTENT', 'IDEA', 'OTHER'] as const;
export const MAX_FEEDBACK = 2000;

export const feedbackBodySchema = z
  .object({
    kind: z.enum(FEEDBACK_KINDS),
    message: z.string().trim().min(1).max(MAX_FEEDBACK),
    // 보낸 화면 — 경로만. 관리자 화면에서 링크가 되므로 다른 사이트로 새는 모양(//x, /\x)은 받지 않는다
    pagePath: z
      .string()
      .trim()
      .max(500)
      .regex(/^\/(?![/\\])[^\\\s]*$/)
      .nullable()
      .default(null),
    chainId: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]{1,50}$/)
      .nullable()
      .default(null),
    // 사람에게는 안 보이는 칸 — 채워져 있으면 자동 스팸으로 보고 조용히 버린다
    website: z.string().max(200).optional(),
  })
  .strict();

export type FeedbackBody = z.infer<typeof feedbackBodySchema>;

export const feedbackListQuerySchema = z
  .object({ status: z.enum(['NEW', 'DONE', 'ALL']).default('NEW') })
  .strict();

export const feedbackStatusSchema = z.object({ status: z.enum(['NEW', 'DONE']) }).strict();

export interface FeedbackItem {
  id: string;
  kind: (typeof FEEDBACK_KINDS)[number];
  message: string;
  pagePath: string | null;
  chainId: string | null;
  /** 이름, 없으면 가린 이메일. 로그인 없이 보냈으면 null */
  sentBy: string | null;
  status: 'NEW' | 'DONE';
  createdAt: string;
}
