import { z } from 'zod';

/* 학습 기록 — 웹 lib/learner/store.ts 의 learnerStateSchema 와 같은 모양.
   값 목록(역할 · 해본 것 id, 개념 id 등)은 웹이 정하고 읽을 때 다시 검사하므로, 여기서는 모양과 크기만 막는다. */
const shortId = z.string().trim().min(1).max(120);
const isoTime = z.string().min(1).max(40);

export const MAX_PROGRESS = 2000;
export const MAX_PATHS = 50;
export const MAX_STUDIES = 500;
export const MAX_STUDY_CHECKS = 100;

const progressEntrySchema = z
  .object({ status: z.enum(['known', 'done', 'todo']), at: isoTime })
  .strict();

const pathSchema = z
  .object({
    id: shortId,
    name: z.string().trim().min(1).max(120),
    mode: z.enum(['track', 'goal']),
    role: shortId,
    chainId: shortId,
    goal: shortId.nullable(),
    createdAt: isoTime,
  })
  .strict();

const maxKeys = (max: number) => (value: Record<string, unknown>) =>
  Object.keys(value).length <= max;

export const learnerStateBodySchema = z
  .object({
    version: z.literal(1),
    profile: z
      .object({
        role: shortId.nullable(),
        experience: z.array(shortId).max(30),
      })
      .strict(),
    progress: z
      .record(shortId, progressEntrySchema)
      .refine(maxKeys(MAX_PROGRESS), { message: `At most ${MAX_PROGRESS} progress entries.` }),
    paths: z.array(pathSchema).max(MAX_PATHS),
    activePathId: shortId.nullable(),
    ui: z.object({ onboardingDismissed: z.boolean() }).strict(),
    /** 케이스 실습 체크 — 케이스 id → 체크한 항목 번호 */
    studies: z
      .record(shortId, z.array(z.number().int().min(0).max(999)).max(MAX_STUDY_CHECKS))
      .refine(maxKeys(MAX_STUDIES), { message: `At most ${MAX_STUDIES} studies.` }),
  })
  .strict();

export type LearnerStateBody = z.infer<typeof learnerStateBodySchema>;

/** PUT 은 학습 기록 전체를 바꾼다 — 화면이 늘 전체 상태를 들고 있다 */
export const learnerPutSchema = z.object({ state: learnerStateBodySchema }).strict();

export type LearnerPut = z.infer<typeof learnerPutSchema>;

export interface LearnerRecord {
  /** 저장된 기록이 없으면 null */
  state: LearnerStateBody | null;
  updatedAt: string | null;
}
