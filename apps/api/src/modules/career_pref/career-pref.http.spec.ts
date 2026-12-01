import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { jwtConstants } from 'src/common/constants/constants';
import { RoleJwtStrategy } from 'src/common/role-jwt.strategy';
import { CareerPrefController } from './career-pref.controller';
import type { CareerPrefs, CareerPrefsPatch } from './career-pref.dto';
import { CareerPrefService, patchColumns, toCareerPrefs } from './career-pref.service';

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';

const profile = {
  roles: ['engineering'],
  skills: ['Solidity'],
  workModes: ['remote'],
  minSalary: null,
  experience: null,
};

/* 가드가 회원을 확인하는 쿼리만 흉내 낸다 — 활성 회원 두 명 */
function fakeKnex() {
  const users = new Map([
    [ALICE, { id: ALICE, email: 'alice@example.test', name: null, role: 'user', subscription_tier: 'free' }],
    [BOB, { id: BOB, email: 'bob@example.test', name: null, role: 'user', subscription_tier: 'free' }],
  ]);
  return () => {
    let id: string | undefined;
    const chain = {
      where(cond: Record<string, unknown>) {
        if (typeof cond.id === 'string') id = cond.id;
        return chain;
      },
      whereNull: () => chain,
      first: async () => (id ? users.get(id) : undefined),
    };
    return chain;
  };
}

/* 회원별 저장값을 메모리에 — 실제 서비스처럼 보낸 항목만 바꾼다 */
class MemoryCareerPrefService {
  rows = new Map<string, CareerPrefs>();
  async get(userId: string): Promise<CareerPrefs> {
    return this.rows.get(userId) ?? toCareerPrefs(undefined);
  }
  async update(userId: string, patch: CareerPrefsPatch): Promise<CareerPrefs> {
    const next = { ...(await this.get(userId)), ...patch, updatedAt: '2026-12-01T00:00:00.000Z' };
    next.starredJobIds = [...new Set(next.starredJobIds)];
    this.rows.set(userId, next);
    return next;
  }
}

describe('career prefs over HTTP (signed-in member only)', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const store = new MemoryCareerPrefService();
  const api = () => request(app.getHttpServer());
  const tokenFor = (id: string) =>
    `Bearer ${jwt.sign({ id, email: 'x@example.test', role: 'user', tokenType: 'access' }, { secret: jwtConstants.secret })}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: jwtConstants.secret }),
      ],
      controllers: [CareerPrefController],
      providers: [
        RoleJwtStrategy,
        { provide: 'KNEX_CONNECTION', useValue: fakeKnex() },
        { provide: CareerPrefService, useValue: store },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    jwt = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuses without a sign-in', async () => {
    await api().get('/api/me/career-prefs').expect(401);
    await api().put('/api/me/career-prefs').send({ starredJobIds: ['a'] }).expect(401);
  });

  it('starts empty for a member who saved nothing', async () => {
    const res = await api().get('/api/me/career-prefs').set('Authorization', tokenFor(ALICE)).expect(200);
    expect(res.body).toEqual({ starredJobIds: [], searchProfile: null, defaultProfile: null, updatedAt: null });
  });

  it('saves only what was sent and keeps the rest', async () => {
    await api()
      .put('/api/me/career-prefs')
      .set('Authorization', tokenFor(ALICE))
      .send({ starredJobIds: ['job-1', 'job-2', 'job-1'], defaultProfile: profile })
      .expect(200);
    const res = await api()
      .put('/api/me/career-prefs')
      .set('Authorization', tokenFor(ALICE))
      .send({ searchProfile: profile })
      .expect(200);
    expect(res.body.starredJobIds).toEqual(['job-1', 'job-2']);
    expect(res.body.defaultProfile).toEqual(profile);
    expect(res.body.searchProfile).toEqual(profile);
  });

  it('clears a condition with null', async () => {
    const res = await api()
      .put('/api/me/career-prefs')
      .set('Authorization', tokenFor(ALICE))
      .send({ defaultProfile: null })
      .expect(200);
    expect(res.body.defaultProfile).toBeNull();
    expect(res.body.starredJobIds).toEqual(['job-1', 'job-2']);
  });

  it("never shows one member another member's stars", async () => {
    const res = await api().get('/api/me/career-prefs').set('Authorization', tokenFor(BOB)).expect(200);
    expect(res.body.starredJobIds).toEqual([]);
  });

  it('rejects an empty body, unknown keys and malformed conditions', async () => {
    const put = (body: unknown) =>
      api().put('/api/me/career-prefs').set('Authorization', tokenFor(BOB)).send(body as object);
    await put({}).expect(400);
    await put({ userId: ALICE, starredJobIds: ['x'] }).expect(400);
    await put({ starredJobIds: 'job-1' }).expect(400);
    await put({ starredJobIds: Array.from({ length: 1001 }, (_, i) => `j${i}`) }).expect(400);
    await put({ searchProfile: { ...profile, extra: true } }).expect(400);
    await put({ searchProfile: { ...profile, minSalary: { amount: -1, currency: 'KRW' } } }).expect(400);
    expect((await store.get(BOB)).starredJobIds).toEqual([]);
  });
});

describe('career prefs columns', () => {
  it('writes only the columns that were sent', () => {
    expect(patchColumns({ starredJobIds: ['a', 'a', 'b'] })).toEqual({ starred_job_ids: ['a', 'b'] });
    expect(patchColumns({ searchProfile: null })).toEqual({ search_profile: null });
    expect(patchColumns({ defaultProfile: profile })).toEqual({ default_profile: JSON.stringify(profile) });
  });
});
