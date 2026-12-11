import { INestApplication, NotFoundException } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { jwtConstants } from 'src/common/constants/constants';
import { RoleJwtStrategy } from 'src/common/role-jwt.strategy';
import { RolesGuard } from 'src/middleware/roles.guard';
import { BetaFeedbackAdminController, BetaFeedbackController } from './beta-feedback.controller';
import type { FeedbackBody } from './beta-feedback.dto';
import { BetaFeedbackService, toFeedbackItem, type FeedbackRow } from './beta-feedback.service';

const MEMBER = '11111111-1111-4111-8111-111111111111';
const ADMIN = '33333333-3333-4333-8333-333333333333';

function fakeKnex() {
  const users = new Map([
    [MEMBER, { id: MEMBER, email: 'member@example.test', name: null, role: 'GENERAL', subscription_tier: 'FREE' }],
    [ADMIN, { id: ADMIN, email: 'a@example.test', name: '운영자', role: 'ADMIN', subscription_tier: 'FREE' }],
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

class MemoryFeedback {
  rows: FeedbackRow[] = [];
  private seq = 0;
  async create(body: FeedbackBody, userId: string | null) {
    this.rows.unshift({
      id: `bbbbbbbb-bbbb-4bbb-8bbb-${String(++this.seq).padStart(12, '0')}`,
      kind: body.kind,
      message: body.message,
      page_path: body.pagePath,
      chain_id: body.chainId,
      status: 'NEW',
      created_at: new Date('2026-12-12T00:00:00Z'),
      user_id: userId,
      name: null,
      email: userId === MEMBER ? 'member@example.test' : null,
    });
  }
  async list(status: string) {
    const items = this.rows.filter((r) => status === 'ALL' || r.status === status).map(toFeedbackItem);
    return { items, counts: { NEW: this.rows.filter((r) => r.status === 'NEW').length, DONE: this.rows.filter((r) => r.status === 'DONE').length } };
  }
  async setStatus(id: string, status: 'NEW' | 'DONE') {
    const row = this.rows.find((r) => r.id === id);
    if (!row) throw new NotFoundException();
    row.status = status;
  }
  async remove(id: string) {
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => r.id !== id);
    if (this.rows.length === before) throw new NotFoundException();
  }
}

describe('beta feedback over HTTP', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const store = new MemoryFeedback();
  const api = () => request(app.getHttpServer());
  const tokenFor = (id: string) => `Bearer ${jwt.sign({ id, tokenType: 'access' }, { secret: jwtConstants.secret })}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule.register({ defaultStrategy: 'jwt' }), JwtModule.register({ secret: jwtConstants.secret })],
      controllers: [BetaFeedbackController, BetaFeedbackAdminController],
      providers: [
        RoleJwtStrategy,
        RolesGuard,
        { provide: 'KNEX_CONNECTION', useValue: fakeKnex() },
        { provide: BetaFeedbackService, useValue: store },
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

  it('takes feedback only from a signed-in member, and records who sent it', async () => {
    await api().post('/api/feedback').send({ kind: 'BUG', message: '로그인 없이' }).expect(401);
    await api()
      .post('/api/feedback')
      .set('Authorization', tokenFor(MEMBER))
      .send({ kind: 'BUG', message: ' 달력이 안 넘어가요 ', pagePath: '/updates?update=x', chainId: 'solana' })
      .expect(204);
    await api()
      .post('/api/feedback')
      .set('Authorization', tokenFor(ADMIN))
      .send({ kind: 'IDEA', message: '다크 모드도 있으면 좋겠어요' })
      .expect(204);
    expect(store.rows[1]).toMatchObject({ message: '달력이 안 넘어가요', user_id: MEMBER, chain_id: 'solana' });
    expect(store.rows[0]).toMatchObject({ user_id: ADMIN, kind: 'IDEA' });
  });

  it('rejects an empty or long message, an unknown kind, an outside address, extra keys', async () => {
    const post = (body: object) => api().post('/api/feedback').set('Authorization', tokenFor(MEMBER)).send(body);
    await post({ kind: 'BUG', message: '   ' }).expect(400);
    await post({ kind: 'BUG', message: 'x'.repeat(2001) }).expect(400);
    await post({ kind: 'PRAISE', message: 'hi' }).expect(400);
    await post({ kind: 'BUG', message: 'hi', pagePath: 'https://evil.example/' }).expect(400);
    await post({ kind: 'BUG', message: 'hi', pagePath: '//evil.example/' }).expect(400);
    await post({ kind: 'BUG', message: 'hi', pagePath: '/\\evil.example/' }).expect(400);
    await post({ kind: 'BUG', message: 'hi', userId: ADMIN }).expect(400);
  });

  it('quietly drops a bot that fills the hidden field', async () => {
    const before = store.rows.length;
    await api()
      .post('/api/feedback')
      .set('Authorization', tokenFor(MEMBER))
      .send({ kind: 'OTHER', message: 'buy now', website: 'http://spam' })
      .expect(204);
    expect(store.rows.length).toBe(before);
  });

  it('lets only an admin read, mark done and delete — showing a masked email, never the address', async () => {
    await api().get('/api/admin/feedback').expect(401);
    await api().get('/api/admin/feedback').set('Authorization', tokenFor(MEMBER)).expect(403);
    const res = await api().get('/api/admin/feedback').set('Authorization', tokenFor(ADMIN)).expect(200);
    expect(res.body.counts).toEqual({ NEW: 2, DONE: 0 });
    // 관리자는 이름이 있어 이름으로, 회원은 이름이 없어 가린 이메일로
    expect(res.body.items.map((i: { sentBy: string | null }) => i.sentBy)).toEqual(['회원', 'me***@example.test']);
    expect(JSON.stringify(res.body)).not.toMatch(/member@example|1111/);

    const id = res.body.items[0].id;
    await api().patch(`/api/admin/feedback/${id}`).set('Authorization', tokenFor(MEMBER)).send({ status: 'DONE' }).expect(403);
    await api().patch(`/api/admin/feedback/${id}`).set('Authorization', tokenFor(ADMIN)).send({ status: 'DONE' }).expect(204);
    const done = await api().get('/api/admin/feedback?status=DONE').set('Authorization', tokenFor(ADMIN)).expect(200);
    expect(done.body.items.map((i: { id: string }) => i.id)).toEqual([id]);
    await api().delete(`/api/admin/feedback/${id}`).set('Authorization', tokenFor(ADMIN)).expect(204);
    await api().delete(`/api/admin/feedback/${id}`).set('Authorization', tokenFor(ADMIN)).expect(404);
  });
});
