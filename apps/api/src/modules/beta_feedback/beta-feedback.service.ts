import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Knex } from 'knex';

import { maskEmail } from '../event_suggestion/event-suggestion.service';
import type { FeedbackBody, FeedbackItem } from './beta-feedback.dto';

const TABLE = 'core.beta_feedback';
const PAGE = 200;

export interface FeedbackRow {
  id: string;
  kind: string;
  message: string;
  page_path: string | null;
  chain_id: string | null;
  status: string;
  created_at: Date;
  user_id: string | null;
  name: string | null;
  email: string | null;
}

export function toFeedbackItem(row: FeedbackRow): FeedbackItem {
  return {
    id: row.id,
    kind: row.kind as FeedbackItem['kind'],
    message: row.message,
    pagePath: row.page_path,
    chainId: row.chain_id,
    sentBy: row.user_id ? row.name?.trim() || maskEmail(row.email) || '회원' : null,
    status: row.status === 'DONE' ? 'DONE' : 'NEW',
    createdAt: row.created_at.toISOString(),
  };
}

@Injectable()
export class BetaFeedbackService {
  constructor(@Inject('KNEX_CONNECTION') private readonly knex: Knex) {}

  async create(body: FeedbackBody, userId: string): Promise<void> {
    await this.knex(TABLE).insert({
      kind: body.kind,
      message: body.message,
      page_path: body.pagePath,
      chain_id: body.chainId,
      user_id: userId,
    });
  }

  async list(status: 'NEW' | 'DONE' | 'ALL'): Promise<{ items: FeedbackItem[]; counts: Record<'NEW' | 'DONE', number> }> {
    const query = this.knex(`${TABLE} as f`)
      .leftJoin('core.app_user as u', 'u.id', 'f.user_id')
      .select('f.id', 'f.kind', 'f.message', 'f.page_path', 'f.chain_id', 'f.status', 'f.created_at', 'f.user_id', 'u.name', 'u.email')
      .orderBy('f.created_at', 'desc')
      .limit(PAGE);
    if (status !== 'ALL') query.where('f.status', status);
    const rows: FeedbackRow[] = await query;
    const counted: { status: string; n: string | number }[] = await this.knex(TABLE)
      .select('status')
      .count({ n: '*' })
      .groupBy('status');
    const counts = { NEW: 0, DONE: 0 };
    for (const row of counted) if (row.status === 'NEW' || row.status === 'DONE') counts[row.status] = Number(row.n);
    return { items: rows.map(toFeedbackItem), counts };
  }

  async setStatus(id: string, status: 'NEW' | 'DONE', adminId: string): Promise<void> {
    const updated = await this.knex(TABLE)
      .where({ id })
      .update(
        status === 'DONE'
          ? { status, handled_by: adminId, handled_at: this.knex.fn.now() }
          : { status, handled_by: null, handled_at: null },
      );
    if (!updated) throw new NotFoundException('Feedback not found.');
  }

  async remove(id: string): Promise<void> {
    const deleted = await this.knex(TABLE).where({ id }).delete();
    if (!deleted) throw new NotFoundException('Feedback not found.');
  }
}
