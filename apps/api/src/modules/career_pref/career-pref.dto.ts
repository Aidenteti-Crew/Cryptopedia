import { z } from 'zod';

/* 채용 조건 — 웹 lib/careers.ts 의 careerProfileSchema 와 같은 모양.
   값 목록(직무 · 근무 형태 id 등)은 웹이 정하고 읽을 때 다시 검사하므로, 여기서는 모양과 크기만 막는다. */
const shortId = z.string().trim().min(1).max(80);

export const careerProfileBodySchema = z
  .object({
    roles: z.array(shortId).max(50),
    skills: z.array(shortId).max(100),
    workModes: z.array(shortId).max(10),
    minSalary: z
      .object({
        amount: z.number().positive().max(1e12),
        currency: z.enum(['KRW', 'USD']),
      })
      .nullable()
      .default(null),
    experience: shortId.nullable().default(null),
  })
  .strict();

export type CareerProfileBody = z.infer<typeof careerProfileBodySchema>;

export const MAX_STARRED = 1000;

/** PUT 은 보낸 항목만 바꾼다. 조건을 지우려면 null */
export const careerPrefsPatchSchema = z
  .object({
    starredJobIds: z.array(z.string().trim().min(1).max(300)).max(MAX_STARRED),
    searchProfile: careerProfileBodySchema.nullable(),
    defaultProfile: careerProfileBodySchema.nullable(),
  })
  .partial()
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, {
    message: 'Nothing to update.',
  });

export type CareerPrefsPatch = z.infer<typeof careerPrefsPatchSchema>;

export interface CareerPrefs {
  starredJobIds: string[];
  searchProfile: CareerProfileBody | null;
  defaultProfile: CareerProfileBody | null;
  updatedAt: string | null;
}
