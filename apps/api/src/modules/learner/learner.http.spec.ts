import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { jwtConstants } from 'src/common/constants/constants';
import { RoleJwtStrategy } from 'src/common/role-jwt.strategy';
import { LearnerController } from './learner.controller';
import { MAX_PATHS, type LearnerRecord, type LearnerStateBody } from './learner.dto';
import { LearnerService, toLearnerRecord } from './learner.service';

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';

const state = (): LearnerStateBody => ({
  version: 1,
  profile: { role: 'junior', experience: ['wallet'] },
  progress: { 'concept-evm': { status: 'done', at: '2026-12-09T00:00:00.000Z' } },
  paths: [
    {
      id: 'path-a',
      name: 'EVM 빌더 기본기',
      mode: 'track',
      role: 'junior',
      chainId: 'avalanche',
      goal: null,
      createdAt: '2026-12-09T00:00:00.000Z',
    },
  ],
  activePathId: 'path-a',
  ui: { onboardingDismissed: true },
  studies: { 'case-first-contract': [0, 2] },
});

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

class MemoryLearnerService {
  rows = new Map<string, LearnerRecord>();
  async get(userId: string): Promise<LearnerRecord> {
    return this.rows.get(userId) ?? toLearnerRecord(undefined);
  }
  async put(userId: string, next: LearnerStateBody): Promise<LearnerRecord> {
    const record = { state: next, updatedAt: '2026-12-09T00:00:00.000Z' };
    this.rows.set(userId, record);
    return record;
  }
}

describe('learner record over HTTP (signed-in member only)', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const store = new MemoryLearnerService();
  const api = () => request(app.getHttpServer());
  const tokenFor = (id: string) =>
    `Bearer ${jwt.sign({ id, email: 'x@example.test', role: 'user', tokenType: 'access' }, { secret: jwtConstants.secret })}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: jwtConstants.secret }),
      ],
      controllers: [LearnerController],
      providers: [
        RoleJwtStrategy,
        { provide: 'KNEX_CONNECTION', useValue: fakeKnex() },
        { provide: LearnerService, useValue: store },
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
    await api().get('/api/me/learner').expect(401);
    await api().put('/api/me/learner').send({ state: state() }).expect(401);
  });

  it('starts empty for a member who saved nothing', async () => {
    const res = await api().get('/api/me/learner').set('Authorization', tokenFor(ALICE)).expect(200);
    expect(res.body).toEqual({ state: null, updatedAt: null });
  });

  it('saves and reads back the whole record', async () => {
    await api().put('/api/me/learner').set('Authorization', tokenFor(ALICE)).send({ state: state() }).expect(200);
    const res = await api().get('/api/me/learner').set('Authorization', tokenFor(ALICE)).expect(200);
    expect(res.body.state).toEqual(state());
    expect(res.body.updatedAt).toBe('2026-12-09T00:00:00.000Z');
  });

  it("never shows one member another member's record", async () => {
    const res = await api().get('/api/me/learner').set('Authorization', tokenFor(BOB)).expect(200);
    expect(res.body.state).toBeNull();
  });

  it('rejects unknown keys, wrong shapes and oversized records', async () => {
    const put = (body: unknown) =>
      api().put('/api/me/learner').set('Authorization', tokenFor(BOB)).send(body as object);
    await put({}).expect(400);
    await put({ state: state(), userId: ALICE }).expect(400);
    await put({ state: { ...state(), version: 2 } }).expect(400);
    await put({ state: { ...state(), extra: true } }).expect(400);
    await put({ state: { ...state(), progress: { x: { status: 'maybe', at: 'now' } } } }).expect(400);
    await put({ state: { ...state(), studies: { 'case-a': [-1] } } }).expect(400);
    const many = Array.from({ length: MAX_PATHS + 1 }, (_, i) => ({ ...state().paths[0], id: `p${i}` }));
    await put({ state: { ...state(), paths: many } }).expect(400);
    expect((await store.get(BOB)).state).toBeNull();
  });
});
