import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';

import type { LearnerRecord, LearnerStateBody } from './learner.dto';

const TABLE = 'core.user_learner';

interface LearnerRow {
  user_id: string;
  state: LearnerStateBody | null;
  updated_at: Date | null;
}

export function toLearnerRecord(row: LearnerRow | undefined): LearnerRecord {
  if (!row) return { state: null, updatedAt: null };
  return {
    state: row.state ?? null,
    updatedAt: row.updated_at ? row.updated_at.toISOString() : null,
  };
}

@Injectable()
export class LearnerService {
  constructor(@Inject('KNEX_CONNECTION') private readonly knex: Knex) {}

  async get(userId: string): Promise<LearnerRecord> {
    const row = await this.knex<LearnerRow>(TABLE).where({ user_id: userId }).first();
    return toLearnerRecord(row);
  }

  async put(userId: string, state: LearnerStateBody): Promise<LearnerRecord> {
    const json = JSON.stringify(state);
    const [row] = await this.knex(TABLE)
      .insert({ user_id: userId, state: json })
      .onConflict('user_id')
      .merge({ state: json, updated_at: this.knex.fn.now() })
      .returning<LearnerRow[]>(['user_id', 'state', 'updated_at']);
    return toLearnerRecord(row);
  }
}
