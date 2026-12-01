import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';

import type {
  CareerPrefs,
  CareerPrefsPatch,
  CareerProfileBody,
} from './career-pref.dto';

const TABLE = 'core.user_career_pref';

interface CareerPrefRow {
  user_id: string;
  starred_job_ids: string[] | null;
  search_profile: CareerProfileBody | null;
  default_profile: CareerProfileBody | null;
  updated_at: Date | null;
}

const empty = (): CareerPrefs => ({
  starredJobIds: [],
  searchProfile: null,
  defaultProfile: null,
  updatedAt: null,
});

export function toCareerPrefs(row: CareerPrefRow | undefined): CareerPrefs {
  if (!row) return empty();
  return {
    starredJobIds: [...new Set(row.starred_job_ids ?? [])],
    searchProfile: row.search_profile ?? null,
    defaultProfile: row.default_profile ?? null,
    updatedAt: row.updated_at ? row.updated_at.toISOString() : null,
  };
}

/** 보낸 항목만 컬럼으로 — 보내지 않은 컬럼은 그대로 둔다 */
export function patchColumns(patch: CareerPrefsPatch): Record<string, unknown> {
  const columns: Record<string, unknown> = {};
  if (patch.starredJobIds !== undefined)
    columns.starred_job_ids = [...new Set(patch.starredJobIds)];
  if (patch.searchProfile !== undefined)
    columns.search_profile =
      patch.searchProfile === null ? null : JSON.stringify(patch.searchProfile);
  if (patch.defaultProfile !== undefined)
    columns.default_profile =
      patch.defaultProfile === null
        ? null
        : JSON.stringify(patch.defaultProfile);
  return columns;
}

@Injectable()
export class CareerPrefService {
  constructor(@Inject('KNEX_CONNECTION') private readonly knex: Knex) {}

  async get(userId: string): Promise<CareerPrefs> {
    const row = await this.knex<CareerPrefRow>(TABLE)
      .where({ user_id: userId })
      .first();
    return toCareerPrefs(row);
  }

  async update(userId: string, patch: CareerPrefsPatch): Promise<CareerPrefs> {
    const columns = patchColumns(patch);
    const [row] = await this.knex(TABLE)
      .insert({ user_id: userId, ...columns })
      .onConflict('user_id')
      .merge({ ...columns, updated_at: this.knex.fn.now() })
      .returning<CareerPrefRow[]>([
        'user_id',
        'starred_job_ids',
        'search_profile',
        'default_profile',
        'updated_at',
      ]);
    return toCareerPrefs(row);
  }
}
