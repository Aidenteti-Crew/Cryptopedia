import { z } from 'zod'
import { filterHubForChain, hubFileSchema, type HubData } from './cryptopedia-hub'
import { hubFromOntology } from './ontology-hub'

import {
  articleDetailSchema,
  bookDetailSchema,
  chainCollectionPageSchema,
  collectionPageSchema,
  collectionVolumeSchema,
  contentEntrySchema,
  eventFeedResponseSchema,
  ecosystemProjectsResponseSchema,
  ecosystemPageSchema,
  type ArticleDetail,
  type BookDetail,
  type ChainCollectionPageData,
  type CollectionPageData,
  type CollectionVolume,
  type ContentEntry,
  type EventFeedResponse,
  type EcosystemProjectsResponse,
  type EcosystemPageData,
  type EventStatus,
} from './cryptopedia-types'

export type CryptopediaDataErrorKind = 'network' | 'validation' | 'not-found'

export class CryptopediaDataError extends Error {
  constructor(
    readonly kind: CryptopediaDataErrorKind,
    message: string,
    readonly cause?: unknown
  ) {
    super(message)
    this.name = 'CryptopediaDataError'
  }
}

export interface CryptopediaRepository {
  getHub(chainId: string): Promise<HubData>
  getChains(): Promise<ChainCollectionPageData>
  getEcosystem(chainId?: string): Promise<EcosystemPageData>
  /** 라이브 피드에 연결할 수 없을 때 쓰는 큐레이션 전용 홈 — latest 는 비어 있다 (샘플·가짜 소식을 만들지 않는다) */
  getEcosystemOffline?(chainId?: string): Promise<EcosystemPageData>
  getCollection(id: string): Promise<CollectionPageData>
  getProjects(): Promise<CollectionVolume[]>
  getEcosystemProjects(chainId?: string): Promise<EcosystemProjectsResponse>
  getMacroArticles(chainId?: string): Promise<ContentEntry[]>
  getUpdates(chainId?: string): Promise<ContentEntry[]>
  getEvents(chainId?: string, status?: 'past'): Promise<EventFeedResponse>
  getArticle(id: string): Promise<ArticleDetail>
  getBook(id: string): Promise<BookDetail>
}

const collectionListSchema = z.array(collectionPageSchema)
const projectListSchema = z.array(collectionVolumeSchema)
const contentListSchema = z.array(contentEntrySchema)
const articleListSchema = z.array(articleDetailSchema)
const bookListSchema = z.array(bookDetailSchema)

const STATUS_ORDER: Record<EventStatus, number> = {
  UPCOMING: 0,
  ONGOING: 0,
  POSTPONED: 1,
  CANCELLED: 1,
  PAST: 2,
}

async function loadJson<T>(
  fetchImpl: typeof fetch,
  path: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>
): Promise<T> {
  let response: Response
  try {
    response = await fetchImpl(path)
  } catch (error) {
    throw new CryptopediaDataError('network', `Failed to load ${path}`, error)
  }

  if (!response.ok) {
    throw new CryptopediaDataError('network', `Failed to load ${path} (${response.status})`)
  }

  try {
    return schema.parse(await response.json())
  } catch (error) {
    throw new CryptopediaDataError('validation', `Invalid data in ${path}`, error)
  }
}

function sortEvents(feed: EventFeedResponse): EventFeedResponse {
  const items = feed.items.toSorted((left, right) => {
    const rank = STATUS_ORDER[left.status] - STATUS_ORDER[right.status]
    if (rank !== 0) return rank

    const leftTime = new Date(left.startsAt).getTime()
    const rightTime = new Date(right.startsAt).getTime()
    return left.status === 'PAST' ? rightTime - leftTime : leftTime - rightTime
  })

  return { ...feed, items }
}

export function createStaticCryptopediaRepository(
  fetchImpl: typeof fetch = fetch
): CryptopediaRepository {
  /* 학습 데이터 = ontology.json(개념 · 관계 · 체인별 차이 · 케이스 · 자료 · 스킬) + hub.json(학습자용 문구 ·
     프로젝트 · 업데이트). 한 번 만들어 두고 체인마다 거른다 (lib/ontology-hub.ts) */
  let fullHub: Promise<HubData> | null = null
  const loadFullHub = () => {
    fullHub ??= Promise.all([
      loadJson(fetchImpl, '/cryptopedia/hub.json', hubFileSchema),
      loadJson(fetchImpl, '/cryptopedia/ontology.json', z.unknown()),
    ]).then(([legacy, ontology]) => {
      try {
        return hubFromOntology(ontology, legacy)
      } catch (error) {
        throw new CryptopediaDataError('validation', 'Invalid /cryptopedia/ontology.json', error)
      }
    })
    fullHub.catch(() => {
      fullHub = null // 실패하면 다음에 다시 읽는다
    })
    return fullHub
  }

  return {
    async getHub(chainId) {
      return filterHubForChain(await loadFullHub(), chainId)
    },
    getChains() {
      return loadJson(fetchImpl, '/cryptopedia/chains.json', chainCollectionPageSchema)
    },

    getEcosystem() {
      return loadJson(fetchImpl, '/cryptopedia/ecosystem.json', ecosystemPageSchema)
    },

    async getCollection(id) {
      const collections = await loadJson(
        fetchImpl,
        '/cryptopedia/collections.json',
        collectionListSchema
      )
      const collection = collections.find((item) => item.id === id)
      if (!collection) {
        throw new CryptopediaDataError('not-found', `Unknown collection: ${id}`)
      }
      return collection
    },

    async getProjects() {
      const projects = await loadJson(fetchImpl, '/cryptopedia/projects.json', projectListSchema)
      return projects.toSorted((left, right) => left.volume - right.volume)
    },

    getEcosystemProjects() {
      throw new CryptopediaDataError('not-found', 'Static ecosystem directory is unavailable')
    },

    getMacroArticles() {
      return loadJson(fetchImpl, '/cryptopedia/macro.json', contentListSchema)
    },

    getUpdates() {
      return loadJson(fetchImpl, '/cryptopedia/updates.json', contentListSchema)
    },

    async getEvents() {
      const feed = await loadJson(fetchImpl, '/cryptopedia/events.json', eventFeedResponseSchema)
      return sortEvents(feed)
    },

    async getArticle(id) {
      const articles = await loadJson(fetchImpl, '/cryptopedia/articles.json', articleListSchema)
      const article = articles.find((item) => item.id === id)
      if (!article) {
        throw new CryptopediaDataError('not-found', `Unknown article: ${id}`)
      }
      return article
    },

    async getBook(id) {
      const books = await loadJson(fetchImpl, '/cryptopedia/books.json', bookListSchema)
      const book = books.find((item) => item.id === id)
      if (!book) {
        throw new CryptopediaDataError('not-found', `Unknown book: ${id}`)
      }
      return book
    },
  }
}

/** Keep curated learning content while loading the home feed from the crawler API. */
export function createCryptopediaRepository(
  fetchImpl: typeof fetch = fetch,
  apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
): CryptopediaRepository {
  const curated = createStaticCryptopediaRepository(fetchImpl)
  const feedSchema = z.object({ items: z.array(contentEntrySchema) })
  const apiBase = `${apiUrl.replace(/\/$/, '')}/api`
  const liveFetch: typeof fetch = (input, init) =>
    fetchImpl(input, {
      ...init,
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    })
  return {
    ...curated,
    async getEcosystemProjects(chainId = 'avalanche') {
      const first = await loadJson(
        liveFetch,
        `${apiBase}/ecosystem/projects?chain=${encodeURIComponent(chainId)}&limit=500`,
        ecosystemProjectsResponseSchema
      )
      const items = [...first.items]
      const seen = new Set<string>()
      let cursor = first.nextCursor
      while (cursor) {
        if (seen.has(cursor))
          throw new CryptopediaDataError('validation', 'Repeated project cursor')
        seen.add(cursor)
        const page = await loadJson(
          liveFetch,
          `${apiBase}/ecosystem/projects?chain=${encodeURIComponent(chainId)}&limit=500&cursor=${encodeURIComponent(cursor)}`,
          ecosystemProjectsResponseSchema
        )
        items.push(...page.items)
        cursor = page.nextCursor
      }
      return {
        ...first,
        items: [...new Map(items.map((item) => [item.id, item])).values()],
        nextCursor: null,
      }
    },
    async getMacroArticles(chainId = 'avalanche') {
      const schema = feedSchema.extend({ nextCursor: z.string().nullable().optional() })
      const items: ContentEntry[] = []
      const seen = new Set<string>()
      let cursor: string | null = null
      do {
        const feed: z.infer<typeof schema> = await loadJson(
          liveFetch,
          `${apiBase}/ecosystem/macro?chain=${encodeURIComponent(chainId)}&sort=latest&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
          schema
        )
        items.push(...feed.items)
        cursor = feed.nextCursor ?? null
        if (cursor && seen.has(cursor))
          throw new CryptopediaDataError('validation', 'Repeated macro cursor')
        if (cursor) seen.add(cursor)
      } while (cursor)
      return items
    },
    async getUpdates(chainId = 'avalanche') {
      const schema = feedSchema.extend({ nextCursor: z.string().nullable().optional() })
      const items: ContentEntry[] = []
      const seen = new Set<string>()
      let cursor: string | null = null
      do {
        const feed: z.infer<typeof schema> = await loadJson(
          liveFetch,
          `${apiBase}/ecosystem/updates?chain=${encodeURIComponent(chainId)}&sort=latest&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
          schema
        )
        items.push(...feed.items)
        cursor = feed.nextCursor ?? null
        if (cursor && seen.has(cursor))
          throw new CryptopediaDataError('validation', 'Repeated update cursor')
        if (cursor) seen.add(cursor)
      } while (cursor)
      return items
    },
    async getEvents(chainId = 'avalanche', status) {
      const fetchStatus = async (eventStatus: string) => {
        const first = await loadJson(
          liveFetch,
          `${apiBase}/events?scope=${encodeURIComponent(chainId)}&status=${eventStatus}&limit=100`,
          eventFeedResponseSchema
        )
        const items = [...first.items]
        const seen = new Set<string>()
        let cursor = first.nextCursor
        while (cursor) {
          if (seen.has(cursor))
            throw new CryptopediaDataError('validation', 'Repeated event cursor')
          seen.add(cursor)
          const page = await loadJson(
            liveFetch,
            `${apiBase}/events?scope=${encodeURIComponent(chainId)}&status=${eventStatus}&limit=100&cursor=${encodeURIComponent(cursor)}`,
            eventFeedResponseSchema
          )
          items.push(...page.items)
          cursor = page.nextCursor
        }
        return { ...first, items, nextCursor: null }
      }
      if (status) return fetchStatus(status)

      const feeds = await Promise.all(
        ['upcoming', 'ongoing', 'past', 'cancelled', 'postponed'].map(fetchStatus)
      )
      return {
        items: [
          ...new Map(feeds.flatMap((feed) => feed.items).map((item) => [item.id, item])).values(),
        ],
        nextCursor: null,
        generatedAt: feeds[0].generatedAt,
      }
    },
    async getEcosystemOffline() {
      return { ...(await curated.getEcosystem()), latest: [] }
    },
    async getEcosystem(chainId = 'avalanche') {
      const query = `chain=${encodeURIComponent(chainId)}&limit=4`
      const [page, macro, updates, events] = await Promise.all([
        curated.getEcosystem(),
        loadJson(liveFetch, `${apiBase}/ecosystem/macro?${query}&sort=latest`, feedSchema),
        loadJson(liveFetch, `${apiBase}/ecosystem/updates?${query}&sort=latest`, feedSchema),
        loadJson(liveFetch, `${apiBase}/events?${query}&status=upcoming`, eventFeedResponseSchema),
      ])
      return {
        ...page,
        latest: [
          ...macro.items,
          ...updates.items,
          ...events.items.map(
            (event): ContentEntry => ({
              id: event.id,
              title: event.title,
              summary: event.summary,
              kind: 'EVENT',
              startsAt: event.startsAt,
              sourceName: event.organizer ?? undefined,
              sourceUrl: event.sourceUrl ?? event.registrationUrl ?? undefined,
              publishedAt: event.publishedAt ?? undefined,
              collectedAt: event.fetchedAt,
            })
          ),
        ],
      }
    },
  }
}
