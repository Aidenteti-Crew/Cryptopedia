import { INestApplication, NotFoundException } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { jwtConstants } from 'src/common/constants/constants';
import { RoleJwtStrategy } from 'src/common/role-jwt.strategy';
import {
  EventAttendanceController,
  EventReviewsController,
} from './event-attendance.controller';
import type { Attendance, AttendancePut } from './event-attendance.dto';
import {
  EventAttendanceService,
  reviewColumns,
  toAttendance,
  toPublicReviews,
  toReviewCounts,
  type AttendanceRow,
} from './event-attendance.service';

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const PAST = 'luma-evt-past';
const FUTURE = 'luma-evt-future';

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

/* 실제 서비스의 행 변환을 그대로 쓰고, 저장만 메모리에 */
class MemoryAttendanceService {
  rows = new Map<string, AttendanceRow>();
  private key = (user: string, event: string) => `${user}|${event}`;
  async list(userId: string): Promise<Attendance[]> {
    return [...this.rows.entries()]
      .filter(([key]) => key.startsWith(`${userId}|`))
      .map(([, row]) => toAttendance(row));
  }
  async attend(userId: string, eventId: string, put: AttendancePut): Promise<Attendance> {
    if (eventId !== PAST) throw new NotFoundException('Event not found or not started yet.');
    const current = this.rows.get(this.key(userId, eventId)) ?? {
      event_id: eventId,
      feeling: null,
      good_points: [],
      bad_points: [],
      comment: null,
      visibility: 'PUBLIC',
      reviewed_at: null,
      created_at: new Date('2026-12-12T00:00:00Z'),
    };
    const next = { ...current, ...reviewColumns(put) } as AttendanceRow;
    this.rows.set(this.key(userId, eventId), next);
    return toAttendance(next);
  }
  async unattend(userId: string, eventId: string) {
    this.rows.delete(this.key(userId, eventId));
  }
  async reviewCounts(eventIds: string[]) {
    const rows = [...this.rows.values()]
      .filter((row) => eventIds.includes(row.event_id) && row.visibility === 'PUBLIC' && row.feeling)
      .map((row) => ({ event_id: row.event_id, feeling: row.feeling!, n: '1' }));
    return toReviewCounts(rows);
  }
  async publicReviews(eventId: string) {
    const rows = [...this.rows.values()].filter(
      (row) => row.event_id === eventId && row.visibility === 'PUBLIC' && row.feeling,
    );
    return toPublicReviews(eventId, rows);
  }
}

const review = {
  feeling: 'GREAT',
  goodPoints: ['BEGINNER', 'NETWORKING'],
  badPoints: ['DELAYED'],
  comment: '  처음 가 봤는데 친절했어요  ',
  visibility: 'PUBLIC',
};

describe('event attendance over HTTP', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const store = new MemoryAttendanceService();
  const api = () => request(app.getHttpServer());
  const tokenFor = (id: string) =>
    `Bearer ${jwt.sign({ id, email: 'x@example.test', role: 'user', tokenType: 'access' }, { secret: jwtConstants.secret })}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: jwtConstants.secret }),
      ],
      controllers: [EventAttendanceController, EventReviewsController],
      providers: [
        RoleJwtStrategy,
        { provide: 'KNEX_CONNECTION', useValue: fakeKnex() },
        { provide: EventAttendanceService, useValue: store },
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

  it('refuses attendance without a sign-in', async () => {
    await api().get('/api/me/event-attendance').expect(401);
    await api().put(`/api/me/event-attendance/${PAST}`).send({}).expect(401);
    await api().delete(`/api/me/event-attendance/${PAST}`).expect(401);
  });

  it('marks attendance only for an event that has started', async () => {
    const res = await api()
      .put(`/api/me/event-attendance/${PAST}`)
      .set('Authorization', tokenFor(ALICE))
      .send({})
      .expect(200);
    expect(res.body).toMatchObject({ eventId: PAST, review: null });
    await api()
      .put(`/api/me/event-attendance/${FUTURE}`)
      .set('Authorization', tokenFor(ALICE))
      .send({})
      .expect(404);
  });

  it('saves a review (comment trimmed) and keeps it when attendance is sent again', async () => {
    const saved = await api()
      .put(`/api/me/event-attendance/${PAST}`)
      .set('Authorization', tokenFor(ALICE))
      .send({ review })
      .expect(200);
    expect(saved.body.review).toMatchObject({ ...review, comment: '처음 가 봤는데 친절했어요' });
    await api().put(`/api/me/event-attendance/${PAST}`).set('Authorization', tokenFor(ALICE)).send({}).expect(200);
    const mine = await api().get('/api/me/event-attendance').set('Authorization', tokenFor(ALICE)).expect(200);
    expect(mine.body.items[0].review.feeling).toBe('GREAT');
  });

  it("never lists one member's attendance for another", async () => {
    const res = await api().get('/api/me/event-attendance').set('Authorization', tokenFor(BOB)).expect(200);
    expect(res.body.items).toEqual([]);
  });

  it('shows public reviews to anyone, without names or 아쉬웠던 점', async () => {
    const res = await api().get(`/api/events/${PAST}/reviews`).expect(200);
    expect(res.body).toEqual({
      eventId: PAST,
      count: 1,
      feelings: { MEH: 0, GOOD: 0, GREAT: 1 },
      goodPoints: { BEGINNER: 1, NETWORKING: 1 },
      comments: [{ feeling: 'GREAT', comment: '처음 가 봤는데 친절했어요', reviewedAt: expect.any(String) }],
    });
    expect(JSON.stringify(res.body)).not.toMatch(/DELAYED|alice|1111/);
  });

  it('keeps a 나만 보기 review out of the public reviews', async () => {
    await api()
      .put(`/api/me/event-attendance/${PAST}`)
      .set('Authorization', tokenFor(BOB))
      .send({ review: { feeling: 'MEH', visibility: 'PRIVATE', comment: '별로' } })
      .expect(200);
    const res = await api().get(`/api/events/${PAST}/reviews`).expect(200);
    expect(res.body.count).toBe(1);
    expect(JSON.stringify(res.body)).not.toContain('별로');
  });

  it('counts public reviews by feeling for several events at once, for anyone', async () => {
    const res = await api().get(`/api/events/review-counts?ids=${PAST},${FUTURE},${PAST}`).expect(200);
    // 나만 보기(MEH)는 빠지고, 후기가 없는 행사는 아예 없다
    expect(res.body).toEqual({ items: { [PAST]: { MEH: 0, GOOD: 0, GREAT: 1 } } });
    await api().get('/api/events/review-counts').expect(200, { items: {} });
    const many = Array.from({ length: 101 }, (_, i) => `e${i}`).join(',');
    await api().get(`/api/events/review-counts?ids=${many}`).expect(400);
  });

  it('rejects unknown choices, long comments, duplicates and extra keys', async () => {
    const put = (body: unknown) =>
      api().put(`/api/me/event-attendance/${PAST}`).set('Authorization', tokenFor(BOB)).send(body as object);
    await put({ review: { ...review, feeling: 'AMAZING' } }).expect(400);
    await put({ review: { ...review, goodPoints: ['FREE_FOOD'] } }).expect(400);
    await put({ review: { ...review, goodPoints: ['CONTENT', 'CONTENT'] } }).expect(400);
    await put({ review: { ...review, comment: 'x'.repeat(201) } }).expect(400);
    await put({ review: { ...review, visibility: 'FRIENDS' } }).expect(400);
    await put({ userId: ALICE }).expect(400);
  });

  it('clears a review with null and removes attendance with DELETE', async () => {
    const cleared = await api()
      .put(`/api/me/event-attendance/${PAST}`)
      .set('Authorization', tokenFor(ALICE))
      .send({ review: null })
      .expect(200);
    expect(cleared.body.review).toBeNull();
    await api().delete(`/api/me/event-attendance/${PAST}`).set('Authorization', tokenFor(ALICE)).expect(204);
    const mine = await api().get('/api/me/event-attendance').set('Authorization', tokenFor(ALICE)).expect(200);
    expect(mine.body.items).toEqual([]);
  });
});

describe('event attendance columns', () => {
  it('leaves the review alone when none is sent, and empties it for null', () => {
    expect(reviewColumns({})).toEqual({});
    expect(reviewColumns({ review: null })).toMatchObject({ feeling: null, comment: null, reviewed_at: null });
  });
});
