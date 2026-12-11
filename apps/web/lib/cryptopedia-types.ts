import { z } from 'zod'

const isoDateTimeSchema = z.string().datetime({ offset: true })

export const contentKindSchema = z.enum([
  'OVERVIEW',
  'ARCHITECTURE',
  'NETWORK',
  'GLOSSARY',
  'DOCS',
  'CODE',
  'ARTICLE',
  'PROTOCOL',
  'FOUNDATION',
  'STRUCTURE',
  'PRACTICE',
  'LEARNING_MAP',
  'MACRO',
  'UPDATE',
  'PROJECT',
  'EVENT',
  'DEV',
])

export const contentEntrySchema = z.object({
  id: z.string().min(1),
  order: z.number().int().positive().optional(),
  title: z.string().min(1),
  summary: z.string(),
  kind: contentKindSchema,
  sourceName: z.string().min(1).optional(),
  sourceUrl: z.string().url().optional(),
  subKind: z.string().min(1).optional(),
  version: z.string().nullable().optional(),
  upgradeName: z.string().nullable().optional(),
  activatedAt: isoDateTimeSchema.nullable().optional(),
  relatedProject: z.string().nullable().optional(),
  network: z.string().nullable().optional(),
  importance: z.number().min(1).max(5).nullable().optional(),
  importanceReason: z.string().nullable().optional(),
  /** 분류기가 연결한 학습 개념(ontology id) — 개념 페이지의 "최근 변화" 칸이 쓴다 */
  conceptIds: z.array(z.string()).optional(),
  prerelease: z.boolean().nullable().optional(),
  compareUrl: z.string().url().nullable().optional(),
  changeFlags: z
    .array(
      z.object({
        kind: z.enum(['mandatory', 'breaking', 'security', 'protocol']),
        evidence: z.string().min(1),
        sourceUrl: z.string().url(),
      })
    )
    .optional(),
  activations: z
    .array(
      z.object({
        network: z.enum(['MAINNET', 'FUJI']),
        at: isoDateTimeSchema,
        evidence: z.string().min(1),
        sourceUrl: z.string().url(),
      })
    )
    .optional(),
  // Proposals (ACP) only; snapshots made before it existed parse as null.
  protocolStage: z
    .object({
      stage: z.enum(['PROPOSED', 'ACCEPTED', 'ACTIVATED', 'STALE']),
      needsCheck: z.boolean(),
      evidence: z.string().nullable(),
      sourceUrl: z.string().url().nullable(),
      proposalCreatedAt: isoDateTimeSchema.nullable(),
      proposalUpdatedAt: isoDateTimeSchema.nullable(),
      includedIn: z.object({ name: z.string().min(1), url: z.string().url() }).nullable(),
    })
    .nullable()
    .optional(),
  // Updates only: what changed, each line with the number of the source it rests on (1 = the
  // update's own source page) and the words there.
  whatChanged: z
    .array(z.object({ text: z.string().min(1), source: z.number().int().min(1), evidence: z.string().min(1) }))
    .optional(),
  publishedAt: isoDateTimeSchema.optional(),
  collectedAt: isoDateTimeSchema.optional(),
  startsAt: isoDateTimeSchema.optional(),
})

export const collectionPageSchema = z.object({
  id: z.string().min(1),
  breadcrumb: z.array(z.string().min(1)).min(1),
  volume: z.number().int().positive(),
  eyebrow: z.string().min(1),
  title: z.string().min(1),
  tagline: z.string().min(1),
  introduction: z.array(z.string().min(1)).min(1),
  sectionTitle: z.string().min(1),
  entries: z.array(contentEntrySchema),
})

export const chainCollectionItemSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().positive(),
  name: z.string().min(1),
  summary: z.string().min(1),
  status: z.enum(['AVAILABLE', 'COMING_SOON']),
  /** 체인 공식 로고 아바타 (public 경로) */
  logoUrl: z.string().min(1).optional(),
  tagline: z.string().min(1).optional(),
  taglineSourceUrl: z.string().url().optional(),
  taglineCheckedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
})

export const chainCollectionPageSchema = z.object({
  breadcrumb: z.array(z.string().min(1)).min(1),
  title: z.string().min(1),
  subtitle: z.string().min(1),
  currentChainId: z.string().min(1),
  items: z.array(chainCollectionItemSchema).min(1),
})

export const ecosystemEntrySchema = z.object({
  id: z.enum(['projects', 'macro', 'events', 'updates']),
  label: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
})

export const ecosystemPageSchema = z.object({
  breadcrumb: z.array(z.string().min(1)).min(1),
  eyebrow: z.string().min(1),
  title: z.string().min(1),
  tagline: z.string().min(1),
  taglineSourceUrl: z.string().url().optional(),
  introduction: z.array(z.string().min(1)).min(1),
  entries: z.array(ecosystemEntrySchema).length(4),
  latest: z.array(contentEntrySchema),
})

export const eventStatusSchema = z.enum(['UPCOMING', 'ONGOING', 'PAST', 'CANCELLED', 'POSTPONED'])

export const eventEntrySchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  summary: z.string(),
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema.nullable(),
  timezone: z.string().min(1),
  allDay: z.boolean(),
  status: eventStatusSchema,
  organizer: z.string().min(1).nullable(),
  venueName: z.string().min(1).nullable(),
  venueAddress: z.string().min(1).nullable(),
  city: z.string().min(1).nullable(),
  country: z.string().min(1).nullable(),
  isOnline: z.boolean(),
  sourceUrl: z.string().url().nullable(),
  registrationUrl: z.string().url().nullable(),
  imageUrl: z.string().url().nullable(),
  category: z.string().min(1).nullable(),
  tags: z.array(z.string().min(1)),
  chain: z.string().min(1).nullable(),
  project: z.string().min(1).nullable(),
  publishedAt: isoDateTimeSchema.nullable(),
  fetchedAt: isoDateTimeSchema,
  confidence: z.number().min(0).max(1).nullable(),
  // Added 2026-10-31 (apps/docs/events-auth/2-detail-design.md §4-1). Defaults keep older
  // snapshots in public/cryptopedia/live/ parsing until they are regenerated.
  registrationDeadline: isoDateTimeSchema.nullable().default(null),
  registrationStatus: z.enum(["OPEN", "CLOSING_SOON", "CLOSED", "UNKNOWN"]).default("UNKNOWN"),
  daysUntilDeadline: z.number().int().positive().nullable().default(null),
  audience: z.array(z.enum(["STUDENT", "DEVELOPER", "STARTUP", "RESEARCHER", "ANYONE"])).default([]),
  level: z.enum(["BEGINNER_OK", "EXPERIENCE_RECOMMENDED", "ADVANCED"]).nullable().default(null),
  fee: z.enum(["FREE", "PAID"]).nullable().default(null),
  relatedChains: z.array(z.string().min(1)).default([]),
  scope: z.string().min(1).nullable().default(null),
})

export const eventFeedResponseSchema = z.object({
  items: z.array(eventEntrySchema),
  nextCursor: z.string().min(1).nullable(),
  generatedAt: isoDateTimeSchema,
})

export const ecosystemProjectSchema = z.object({
  id: z.string().min(1),
  key: z.string().min(1),
  name: z.string().min(1),
  category: z.string().nullable(),
  developer: z.string().nullable(),
  websiteUrl: z.string().url().nullable(),
  documentationUrl: z.string().url().nullable(),
  description: z.string().nullable(),
  chains: z.array(z.string()),
  sourceUrl: z.string().url().nullable(),
  importance: z.number().min(1).max(5).nullable(),
  importanceReason: z.string().nullable(),
})

export const ecosystemProjectsResponseSchema = z.object({
  items: z.array(ecosystemProjectSchema),
  categories: z.array(z.object({ name: z.string(), count: z.number().int().nonnegative() })),
  total: z.number().int().nonnegative(),
  generatedAt: isoDateTimeSchema,
  nextCursor: z.string().nullable().optional(),
})

export const collectionVolumeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['CHAIN', 'PROJECT']),
  volume: z.number().int().positive(),
  networkType: z.string().min(1).optional(),
  description: z.string(),
  coverAsset: z.string().min(1).optional(),
  href: z.string().min(1),
})

export const articleSectionSchema = z.object({
  id: z.string().min(1),
  heading: z.string().min(1),
  body: z.string(),
})

export const articleVariantSchema = z.enum([
  'reader',
  'architecture',
  'validator',
  'glossary',
  'docs',
  'code',
  'protocol',
  'course',
  'lesson',
  'graph',
  'article',
  'macro',
])

export const codeSampleSchema = z.object({
  label: z.string().min(1),
  code: z.string().min(1),
})

export const articleDetailSchema = z.object({
  id: z.string().min(1),
  variant: articleVariantSchema.default('reader'),
  breadcrumb: z.array(z.string().min(1)).min(1),
  eyebrow: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string(),
  quickSummary: z.string().optional(),
  sections: z.array(articleSectionSchema),
  relatedItems: z.array(contentEntrySchema),
  officialUrl: z.string().url().optional(),
  nextItemId: z.string().min(1).optional(),
  codeSample: codeSampleSchema.optional(),
  learningSteps: z.array(contentEntrySchema).default([]),
  sourceInfo: z.array(z.string().min(1)).default([]),
  actionLabel: z.string().min(1).optional(),
  prototypeNote: z.string().min(1).optional(),
})

export const bookDetailSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['CHAIN', 'PROJECT']),
  volume: z.number().int().positive(),
  networkType: z.string().min(1).optional(),
  description: z.string(),
  readingGuide: z.string(),
  contentStatus: z.string(),
  coverAsset: z.string().min(1).optional(),
  chapters: z.array(contentEntrySchema),
})

export type ContentKind = z.infer<typeof contentKindSchema>
export type ContentEntry = z.infer<typeof contentEntrySchema>
export type CollectionPageData = z.infer<typeof collectionPageSchema>
export type ChainCollectionItem = z.infer<typeof chainCollectionItemSchema>
export type ChainCollectionPageData = z.infer<typeof chainCollectionPageSchema>
export type EcosystemEntry = z.infer<typeof ecosystemEntrySchema>
export type EcosystemPageData = z.infer<typeof ecosystemPageSchema>
export type EventStatus = z.infer<typeof eventStatusSchema>
export type EventEntry = z.infer<typeof eventEntrySchema>
export type EventFeedResponse = z.infer<typeof eventFeedResponseSchema>
export type EcosystemProject = z.infer<typeof ecosystemProjectSchema>
export type EcosystemProjectsResponse = z.infer<typeof ecosystemProjectsResponseSchema>
export type CollectionVolume = z.infer<typeof collectionVolumeSchema>
export type ArticleSection = z.infer<typeof articleSectionSchema>
export type ArticleVariant = z.infer<typeof articleVariantSchema>
export type ArticleDetail = z.input<typeof articleDetailSchema>
export type BookDetail = z.infer<typeof bookDetailSchema>
