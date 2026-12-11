import net from 'node:net';

import { z } from 'zod';

import { isPublicAddress } from './safe-fetch';

/* 회원의 행사 제안 — 링크 하나. 서버는 링크를 열지 않는다 (관리자가 브라우저로 연다) */
export const MAX_PENDING_PER_MEMBER = 10;

export const suggestionUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .transform((value, ctx) => {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Not a link.' });
      return z.NEVER;
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Only plain http(s) links.' });
      return z.NEVER;
    }
    // 내부 IP 를 직접 적은 링크 · 기본이 아닌 포트는 처음부터 받지 않는다 (열 때도 safe-fetch 가 다시 막는다)
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const defaultPort = url.protocol === 'https:' ? '443' : '80';
    if ((net.isIP(host) && !isPublicAddress(host)) || /^localhost$|\.localhost$|\.local$|\.internal$/i.test(host) || (url.port && url.port !== defaultPort)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Not a public link.' });
      return z.NEVER;
    }
    url.hash = '';
    return url.toString();
  });

export const suggestBodySchema = z.object({ url: suggestionUrlSchema }).strict();
export type SuggestBody = z.infer<typeof suggestBodySchema>;

/* 승인할 때 관리자가 채우는 행사 정보. 체인은 달력 칩 이름이 된다 */
export const EVENT_CHAINS = ['web3-kr', 'avalanche', 'ethereum', 'solana'] as const;

const isoWithOffset = z.string().datetime({ offset: true });
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .default(null)
    .transform((text) => (text ? text : null));

export const approveBodySchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    summary: optionalText(2000),
    startsAt: isoWithOffset,
    endsAt: isoWithOffset.nullable().default(null),
    allDay: z.boolean().default(false),
    timezone: z.string().trim().min(1).max(50).default('Asia/Seoul'),
    isOnline: z.boolean().default(false),
    venueName: optionalText(300),
    city: optionalText(100),
    country: z
      .string()
      .trim()
      .regex(/^[A-Z]{2}$/)
      .nullable()
      .default(null),
    organizer: optionalText(200),
    chain: z.enum(EVENT_CHAINS),
  })
  .strict()
  .refine((body) => !body.endsAt || new Date(body.endsAt) >= new Date(body.startsAt), {
    message: 'endsAt must not be before startsAt.',
    path: ['endsAt'],
  });

export type ApproveBody = z.infer<typeof approveBodySchema>;

export interface PendingSuggestion {
  id: string;
  url: string;
  createdAt: string;
  /** 제안한 회원 — 이름, 없으면 가린 이메일(go***@gmail.com). 이메일 원문은 내보내지 않는다 */
  suggestedBy: string;
  /** 이 회원이 지금까지 승인받은 제안 수 / 확인 대기 수 — 처음 보는 회원인지 가늠용 */
  memberApproved: number;
  memberPending: number;
}
