import type { EditorialView } from '@/components/cherry/editorial/editorial-app'
import type { ScreenId } from './cryptopedia-taxonomy'

/* / 는 플랫폼 입구(랜딩)이고, 블록체인 지식 홈은 /knowledge 다.
   생태계 화면은 app/(chainery)/(ecosystem) 라우트 그룹이라 주소에 /ecosystem 이 붙지 않는다.
   행사 목록은 /events 하나다. /knowledge/events 는 /events 로 넘어가고(next.config.mjs),
   그 아래 상세·지난 행사(/knowledge/events/:id · /archive)만 체인별 화면으로 남아 있다 */
const SCREEN_PATHS: Partial<Record<ScreenId, string>> = {
  ecosystem: '/knowledge',
  chains: '/chains',
  projects: '/projects',
  macro: '/macro',
  events: '/knowledge/events',
  'event-archive': '/knowledge/events/archive',
  updates: '/updates',
  'builder-test': '/builder-test',
  // 내 학습 경로는 컬렉션(체인)과 상관없이 하나 — 모든 체인의 경로를 한곳에서 본다
  'my-path': '/my-path',
  // LEARN 화면은 app/(chainery)/(learn) 라우트 그룹 — 주소는 메뉴 이름(핵심 개념·에이전트 스킬)을 따른다
  fundamentals: '/concepts',
  builders: '/skills',
  academy: '/academy',
}

const PATH_SCREENS = new Map(
  Object.entries(SCREEN_PATHS).map(([screen, path]) => [path, screen as ScreenId])
)
const CHAPTERS = new Set<ScreenId>(['fundamentals', 'builders', 'academy'])
const ECOSYSTEM_DETAILS = new Set<ScreenId>(['projects', 'macro', 'events', 'updates'])

function decodeEntryId(rawId: string): string | null {
  try {
    const id = decodeURIComponent(rawId)
    return id && !id.includes('/') ? id : null
  } catch {
    return null
  }
}

export function pathForEditorialView(view: EditorialView): string {
  if (view.kind === 'screen') {
    const path = SCREEN_PATHS[view.id]
    if (!path) throw new Error(`Unknown editorial screen: ${view.id}`)
    return path
  }
  if (view.kind === 'book') return `/projects/books/${encodeURIComponent(view.id)}`
  if (CHAPTERS.has(view.parent)) {
    return `${SCREEN_PATHS[view.parent]}/${encodeURIComponent(view.id)}`
  }
  if (ECOSYSTEM_DETAILS.has(view.parent)) {
    return `${SCREEN_PATHS[view.parent]}/${encodeURIComponent(view.id)}`
  }
  return `/articles/${encodeURIComponent(view.id)}`
}

/* 메뉴 링크. 행사·이벤트는 모든 체인과 운영자 행사를 담은 플랫폼 /events 달력으로 보낸다 —
   체인별 목록(/knowledge/events)은 /events 로 합쳐졌다. 체인 화면에서 들어가면 그 체인 칩을 미리 고른다. */
/* LEARN 챕터의 목록 화면(/concepts · /academy · /skills)은 쓰지 않는다 (12/12) — 사이드바 목록과 겹쳐서.
   챕터를 누르면 그 챕터의 대표 화면으로 바로 간다. 옛 주소는 next.config.mjs 가 같은 곳으로 넘긴다 */
export const CHAPTER_LANDING: Partial<Record<ScreenId, string>> = {
  fundamentals: 'glossary',
  academy: 'skill-graph',
  builders: 'skill-library',
}

export function navHref(id: ScreenId, chainId?: string): string {
  const landing = CHAPTER_LANDING[id]
  if (landing) return pathForEditorialView({ kind: 'article', id: landing, parent: id })
  if (id !== 'events') return pathForEditorialView({ kind: 'screen', id })
  return chainId ? `/events?chain=${encodeURIComponent(chainId)}` : '/events'
}

/* 개발 업데이트 한 건을 우리 요약(개발 업데이트 화면의 상세)으로 연다 — 개념 페이지 '이 개념의 변화'가 쓴다.
   화면은 ?update= 를 읽어 그 항목을 고른다 (development-updates-page.tsx) */
export const UPDATE_PARAM = 'update'

export function updateHref(id: string): string {
  return `${navHref('updates')}?${UPDATE_PARAM}=${encodeURIComponent(id)}`
}

// /events?chain= 값 — 체인 id 모양만 받는다 (그 밖의 값은 무시하고 전체 체인)
export function eventsChainParam(value: string | null | undefined): string[] {
  const key = value?.trim().toLowerCase() ?? ''
  return /^[a-z0-9-]+$/.test(key) ? [key] : []
}

export function editorialViewFromPath(pathname: string): EditorialView | null {
  const cleanPath = pathname !== '/' ? pathname.replace(/\/$/, '') : pathname
  const screen = PATH_SCREENS.get(cleanPath)
  if (screen) return { kind: 'screen', id: screen }

  const parts = cleanPath.split('/').filter(Boolean)
  // /projects/books/:id
  if (parts.length === 3 && parts[0] === 'projects' && parts[1] === 'books') {
    const id = decodeEntryId(parts[2])
    return id ? { kind: 'book', id, parent: 'projects' } : null
  }
  // /knowledge/events/:id
  if (parts.length === 3 && `/${parts[0]}/${parts[1]}` === SCREEN_PATHS.events) {
    const id = decodeEntryId(parts[2])
    return id ? { kind: 'article', id, parent: 'events' } : null
  }
  if (parts.length !== 2) return null
  // /academy/:id · /concepts/:id · /skills/:id
  const chapter = PATH_SCREENS.get(`/${parts[0]}`)
  if (chapter && CHAPTERS.has(chapter)) {
    const id = decodeEntryId(parts[1])
    return id ? { kind: 'article', id, parent: chapter } : null
  }
  // /:section/:id (projects·macro·updates) 와 /articles/:id — 섹션 주소가 /:section 인 것만
  const [parent, rawId] = parts
  const id = decodeEntryId(rawId)
  if (!id) return null
  if (
    ECOSYSTEM_DETAILS.has(parent as ScreenId) &&
    SCREEN_PATHS[parent as ScreenId] === `/${parent}`
  ) {
    return { kind: 'article', id, parent: parent as ScreenId }
  }
  if (parent === 'articles') return { kind: 'article', id, parent: 'ecosystem' }
  return null
}
