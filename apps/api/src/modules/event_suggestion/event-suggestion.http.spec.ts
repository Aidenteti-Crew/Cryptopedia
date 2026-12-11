import { ConflictException, INestApplication, NotFoundException } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { jwtConstants } from 'src/common/constants/constants';
import { RoleJwtStrategy } from 'src/common/role-jwt.strategy';
import { RolesGuard } from 'src/middleware/roles.guard';
import {
  EventSuggestionAdminController,
  EventSuggestionController,
} from './event-suggestion.controller';
import { approveBodySchema, type ApproveBody } from './event-suggestion.dto';
import { EventSuggestionService, eventRow, maskEmail, toPending } from './event-suggestion.service';

const MEMBER = '11111111-1111-4111-8111-111111111111';
const ADMIN = '33333333-3333-4333-8333-333333333333';

/* 가드가 회원을 확인하는 쿼리만 흉내 낸다 — 회원과 관리자 (역할은 DB 값) */
function fakeKnex() {
  const users = new Map([
    [MEMBER, { id: MEMBER, email: 'm@example.test', name: null, role: 'GENERAL', subscription_tier: 'FREE' }],
    [ADMIN, { id: ADMIN, email: 'a@example.test', name: null, role: 'ADMIN', subscription_tier: 'FREE' }],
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

class MemorySuggestionService {
  rows = new Map<string, { id: string; url: string; status: string; by: string }>();
  events: ReturnType<typeof eventRow>[] = [];
  private seq = 0;
  async suggest(userId: string, url: string) {
    if ([...this.rows.values()].some((r) => r.url === url && r.status === 'PENDING'))
      throw new ConflictException({ code: 'ALREADY_SUGGESTED' });
    const id = `aaaaaaaa-aaaa-4aaa-8aaa-${String(++this.seq).padStart(12, '0')}`;
    this.rows.set(id, { id, url, status: 'PENDING', by: userId });
    return { id };
  }
  async pending() {
    return [...this.rows.values()]
      .filter((r) => r.status === 'PENDING')
      .map((r) =>
        toPending({
          id: r.id,
          url: r.url,
          created_at: new Date('2026-12-12T00:00:00Z'),
          name: null,
          email: r.by === MEMBER ? 'member@example.test' : null,
          member_approved: 0,
          member_pending: 1,
        }),
      );
  }
  async preview(id: string) {
    if (!this.rows.has(id)) throw new NotFoundException();
    return { ok: false as const, reason: 'BLOCKED_ADDRESS' as const };
  }
  async approve(id: string, body: ApproveBody, reviewer: string) {
    const row = this.rows.get(id);
    if (!row || row.status !== 'PENDING') throw new NotFoundException();
    const event = eventRow(row, body, reviewer);
    this.events.push(event);
    row.status = 'APPROVED';
    return { eventId: event.event_key };
  }
  async reject(id: string) {
    if (this.rows.get(id)?.status !== 'PENDING') throw new NotFoundException();
    this.rows.delete(id);
  }
}

const approval = {
  title: '이더리움 서울 밋업',
  startsAt: '2027-01-10T19:00:00+09:00',
  endsAt: '2027-01-10T21:00:00+09:00',
  venueName: '역삼 공간',
  city: 'Seoul',
  country: 'KR',
  chain: 'ethereum',
};

describe('event suggestions over HTTP', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const store = new MemorySuggestionService();
  const api = () => request(app.getHttpServer());
  const tokenFor = (id: string) =>
    `Bearer ${jwt.sign({ id, tokenType: 'access' }, { secret: jwtConstants.secret })}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: jwtConstants.secret }),
      ],
      controllers: [EventSuggestionController, EventSuggestionAdminController],
      providers: [
        RoleJwtStrategy,
        RolesGuard,
        { provide: 'KNEX_CONNECTION', useValue: fakeKnex() },
        { provide: EventSuggestionService, useValue: store },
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

  it('takes a link only from a signed-in member, and only a plain http(s) link', async () => {
    await api().post('/api/event-suggestions').send({ url: 'https://luma.com/abc' }).expect(401);
    const post = (body: object) =>
      api().post('/api/event-suggestions').set('Authorization', tokenFor(MEMBER)).send(body);
    await post({ url: 'javascript:alert(1)' }).expect(400);
    await post({ url: 'https://user:pw@luma.com/x' }).expect(400);
    await post({ url: 'not a link' }).expect(400);
    // 내부 주소 · 기본이 아닌 포트는 제출부터 막는다
    await post({ url: 'http://169.254.169.254/latest/meta-data' }).expect(400);
    await post({ url: 'http://127.0.0.1/' }).expect(400);
    await post({ url: 'http://[::1]/' }).expect(400);
    await post({ url: 'http://localhost/' }).expect(400);
    await post({ url: 'https://luma.com:8443/x' }).expect(400);
    await post({ url: 'https://luma.com/abc', title: 'extra' }).expect(400);
    await post({ url: 'https://luma.com/abc#top' }).expect(201);
    // 같은 링크(#뒤는 버림)는 확인 전에 한 번만
    await post({ url: 'https://luma.com/abc' }).expect(409);
  });

  it('shows and decides suggestions only for an admin', async () => {
    await api().get('/api/admin/event-suggestions').set('Authorization', tokenFor(MEMBER)).expect(403);
    const res = await api().get('/api/admin/event-suggestions').set('Authorization', tokenFor(ADMIN)).expect(200);
    expect(res.body.items).toEqual([
      {
        id: expect.any(String),
        url: 'https://luma.com/abc',
        createdAt: expect.any(String),
        suggestedBy: 'me***@example.test',
        memberApproved: 0,
        memberPending: 1,
      },
    ]);
    // 제안한 회원은 가린 이메일로만 — 이메일 원문 · 회원 id 는 없다
    expect(JSON.stringify(res.body)).not.toMatch(/member@example|1111/);
    const id = res.body.items[0].id;
    await api().get(`/api/admin/event-suggestions/${id}/preview`).set('Authorization', tokenFor(MEMBER)).expect(403);
    const preview = await api()
      .get(`/api/admin/event-suggestions/${id}/preview`)
      .set('Authorization', tokenFor(ADMIN))
      .expect(200);
    expect(preview.body).toEqual({ ok: false, reason: 'BLOCKED_ADDRESS' });
    await api()
      .post(`/api/admin/event-suggestions/${id}/approve`)
      .set('Authorization', tokenFor(MEMBER))
      .send(approval)
      .expect(403);
    await api().delete(`/api/admin/event-suggestions/${id}`).set('Authorization', tokenFor(MEMBER)).expect(403);
  });

  it('publishes an approved suggestion as an event with the link as its source', async () => {
    const [{ id }] = await store.pending();
    const res = await api()
      .post(`/api/admin/event-suggestions/${id}/approve`)
      .set('Authorization', tokenFor(ADMIN))
      .send(approval)
      .expect(201);
    expect(res.body).toEqual({ eventId: `suggested-${id}` });
    expect(store.events[0]).toMatchObject({
      chain: 'ethereum',
      title: '이더리움 서울 밋업',
      source_url: 'https://luma.com/abc',
      registration_url: 'https://luma.com/abc',
      review_state: 'PUBLISHED',
      reviewed_by: ADMIN,
      venue_name: '역삼 공간',
    });
    expect((await store.pending()).length).toBe(0);
  });

  it('deletes a rejected suggestion', async () => {
    const { id } = await store.suggest(MEMBER, 'https://luma.com/spam');
    await api().delete(`/api/admin/event-suggestions/${id}`).set('Authorization', tokenFor(ADMIN)).expect(204);
    expect(store.rows.has(id)).toBe(false);
    await api().delete(`/api/admin/event-suggestions/${id}`).set('Authorization', tokenFor(ADMIN)).expect(404);
  });

  it('refuses an approval without a title, with an unknown chain or an end before the start', async () => {
    const { id } = await store.suggest(MEMBER, 'https://luma.com/next');
    const approve = (body: object) =>
      api().post(`/api/admin/event-suggestions/${id}/approve`).set('Authorization', tokenFor(ADMIN)).send(body);
    await approve({ ...approval, title: ' ' }).expect(400);
    await approve({ ...approval, chain: 'bitcoin' }).expect(400);
    await approve({ ...approval, endsAt: '2027-01-10T18:00:00+09:00' }).expect(400);
    await approve({ ...approval, startsAt: '2027-01-10 19:00' }).expect(400);
  });
});

describe('who suggested', () => {
  it('shows a name, or a masked email, never the whole address', () => {
    expect(maskEmail('godam@gmail.com')).toBe('go***@gmail.com');
    expect(maskEmail('a@b.io')).toBe('a***@b.io');
    expect(maskEmail(null)).toBeNull();
    expect(maskEmail('broken')).toBeNull();
  });
});

describe('approved event row', () => {
  it('drops the place for an online event', () => {
    const body = approveBodySchema.parse({ ...approval, isOnline: true });
    const row = eventRow({ id: 'x', url: 'https://luma.com/x' }, body, ADMIN);
    expect(row).toMatchObject({ is_online: true, venue_name: null, city: null, country: null, summary: '' });
  });
});
