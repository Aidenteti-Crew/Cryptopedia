/* API 서버 없이 배포할 때(NEXT_PUBLIC_API_URL 미설정) LIVE 화면이 읽는 굳힌 응답.
   API 요청 주소(/api/ecosystem/…?chain=…, /api/events?status=…)를 public/cryptopedia/live/<체인>/*.json 으로 바꿔 읽고,
   limit 만큼 잘라 한 페이지로 돌려준다. 파일은 scripts/snapshot-live-feed.mjs 로 만든다.
   API 와 같은 모양의 응답이라 cryptopedia-data.ts 의 검증·화면 코드는 그대로 쓴다. */

export const LIVE_SNAPSHOT_DIR = '/cryptopedia/live'

const DEFAULT_CHAIN = 'avalanche'

function fileName(path: string, params: URLSearchParams): string | null {
  if (path === 'ecosystem/projects') return 'ecosystem-projects.json'
  if (path === 'ecosystem/macro') return 'ecosystem-macro.json'
  if (path === 'ecosystem/updates') return 'ecosystem-updates.json'
  if (path === 'events') return `events-${params.get('status') ?? 'upcoming'}.json`
  return null
}

/* 체인마다 폴더 하나 — 체인 id 는 소문자·숫자·하이픈만 받는다 (경로 밖으로 나가지 않게) */
export function snapshotFileFor(url: string): string | null {
  const parsed = new URL(url, 'http://snapshot.local')
  if (!parsed.pathname.startsWith('/api/')) return null
  const file = fileName(parsed.pathname.slice('/api/'.length), parsed.searchParams)
  if (!file) return null
  // 행사는 scope 로 묻는다 (scope=all 은 모든 체인 — 굳힌 파일은 체인별이라 기본 체인을 준다)
  const asked = parsed.searchParams.get('chain') ?? parsed.searchParams.get('scope')
  const chain = !asked || asked === 'all' ? DEFAULT_CHAIN : asked
  if (!/^[a-z0-9-]+$/.test(chain)) return null
  return `${chain}/${file}`
}

export function createSnapshotFetch(fetchImpl: typeof fetch = fetch): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const file = snapshotFileFor(url)
    if (!file) return fetchImpl(input, init)
    const response = await fetchImpl(`${LIVE_SNAPSHOT_DIR}/${file}`)
    if (!response.ok) return response
    const data = (await response.json()) as { items: unknown[] }
    const limit = Number(new URL(url, 'http://snapshot.local').searchParams.get('limit'))
    return Response.json({
      ...data,
      items: limit > 0 ? data.items.slice(0, limit) : data.items,
      nextCursor: null,
    })
  }) as typeof fetch
}
