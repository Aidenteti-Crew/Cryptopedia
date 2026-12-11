import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Knex } from 'knex';

import {
  MAX_PENDING_PER_MEMBER,
  type ApproveBody,
  type PendingSuggestion,
} from './event-suggestion.dto';
import { extractEvent, type EventPrefill } from './extract-event';
import { SafeFetchFailure, safeFetchHtml, type SafeFetchError } from './safe-fetch';

const TABLE = 'content.event_suggestion';

export type SuggestionPreview =
  | { ok: true; finalUrl: string; prefill: EventPrefill }
  | { ok: false; reason: SafeFetchError };

interface PendingRow {
  id: string;
  url: string;
  created_at: Date;
  name: string | null;
  email: string | null;
  member_approved: number | string;
  member_pending: number | string;
}

/** go***@gmail.com — 앞 두 글자와 도메인만 */
export function maskEmail(email: string | null): string | null {
  const at = email?.indexOf('@') ?? -1;
  if (!email || at < 1) return null;
  return `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`;
}

export function toPending(row: PendingRow): PendingSuggestion {
  return {
    id: row.id,
    url: row.url,
    createdAt: row.created_at.toISOString(),
    suggestedBy: row.name?.trim() || maskEmail(row.email) || '탈퇴한 회원',
    memberApproved: Number(row.member_approved ?? 0),
    memberPending: Number(row.member_pending ?? 0),
  };
}

/** 승인한 제안의 행사 id — 제안마다 하나 */
export const suggestedEventKey = (suggestionId: string) => `suggested-${suggestionId}`;

/** 승인 정보를 chain_event 행으로. 링크는 원문이자 신청 링크다 */
export function eventRow(suggestion: { id: string; url: string }, body: ApproveBody, reviewer: string) {
  return {
    chain: body.chain,
    event_key: suggestedEventKey(suggestion.id),
    title: body.title,
    summary: body.summary ?? '',
    starts_at: body.startsAt,
    ends_at: body.endsAt,
    timezone: body.timezone,
    all_day: body.allDay,
    organizer: body.organizer,
    venue_name: body.isOnline ? null : body.venueName,
    city: body.isOnline ? null : body.city,
    country: body.isOnline ? null : body.country,
    is_online: body.isOnline,
    source_url: suggestion.url,
    registration_url: suggestion.url,
    tags: [],
    review_state: 'PUBLISHED',
    reviewed_by: reviewer,
    reviewed_at: new Date(),
  };
}

@Injectable()
export class EventSuggestionService {
  constructor(@Inject('KNEX_CONNECTION') private readonly knex: Knex) {}

  /** 이미 달력에 있거나 확인을 기다리는 링크면 409 */
  async suggest(userId: string, url: string): Promise<{ id: string }> {
    const existing = await this.knex('content.chain_event')
      .whereNull('revoked_at')
      .where((q) => q.where({ source_url: url }).orWhere({ registration_url: url }))
      .first('id');
    if (existing)
      throw new ConflictException({ code: 'ALREADY_LISTED', message: 'This event is already listed.' });

    const pending = await this.knex(TABLE)
      .where({ suggested_by: userId, status: 'PENDING' })
      .count<{ n: string }[]>({ n: '*' });
    if (Number(pending[0]?.n ?? 0) >= MAX_PENDING_PER_MEMBER)
      throw new ConflictException({ code: 'TOO_MANY_PENDING', message: 'Too many suggestions waiting.' });

    const [row] = await this.knex(TABLE)
      .insert({ url, suggested_by: userId })
      .onConflict(this.knex.raw("(url) WHERE status = 'PENDING'"))
      .ignore()
      .returning<{ id: string }[]>(['id']);
    if (!row)
      throw new ConflictException({ code: 'ALREADY_SUGGESTED', message: 'Someone already suggested this link.' });
    return { id: row.id };
  }

  async pending(): Promise<PendingSuggestion[]> {
    const rows: PendingRow[] = await this.knex(`${TABLE} as s`)
      .leftJoin('core.app_user as u', 'u.id', 's.suggested_by')
      .select(
        's.id',
        's.url',
        's.created_at',
        'u.name',
        'u.email',
        this.knex.raw(
          `(SELECT count(*) FROM ${TABLE} m WHERE m.suggested_by = s.suggested_by AND m.status = 'APPROVED')::int AS member_approved`,
        ),
        this.knex.raw(
          `(SELECT count(*) FROM ${TABLE} m WHERE m.suggested_by = s.suggested_by AND m.status = 'PENDING')::int AS member_pending`,
        ),
      )
      .where('s.status', 'PENDING')
      .orderBy('s.created_at', 'asc');
    return rows.map(toPending);
  }

  /** 관리자가 연 제안의 링크를 안전하게 읽어 승인 폼에 채울 값을 돌려준다. 실패해도 200 + 이유 */
  async preview(id: string, fetchHtml: typeof safeFetchHtml = safeFetchHtml): Promise<SuggestionPreview> {
    const suggestion = await this.knex(TABLE).where({ id, status: 'PENDING' }).first('url');
    if (!suggestion) throw new NotFoundException('Suggestion not found.');
    try {
      const { finalUrl, html } = await fetchHtml(suggestion.url);
      return { ok: true, finalUrl, prefill: extractEvent(html) };
    } catch (error) {
      return { ok: false, reason: error instanceof SafeFetchFailure ? error.code : 'FETCH_FAILED' };
    }
  }

  /** 행사로 올리고 제안을 APPROVED 로 — 한 트랜잭션 */
  async approve(id: string, body: ApproveBody, reviewer: string): Promise<{ eventId: string }> {
    return this.knex.transaction(async (trx) => {
      const suggestion = await trx(TABLE).where({ id, status: 'PENDING' }).forUpdate().first('id', 'url');
      if (!suggestion) throw new NotFoundException('Suggestion not found.');
      const event = eventRow(suggestion, body, reviewer);
      await trx('content.chain_event').insert(event);
      await trx(TABLE)
        .where({ id })
        .update({ status: 'APPROVED', event_key: event.event_key, reviewed_by: reviewer, reviewed_at: trx.fn.now() });
      return { eventId: event.event_key };
    });
  }

  /** 거부 — 제안을 지운다 */
  async reject(id: string): Promise<void> {
    const deleted = await this.knex(TABLE).where({ id, status: 'PENDING' }).delete();
    if (!deleted) throw new NotFoundException('Suggestion not found.');
  }
}
