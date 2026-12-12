import type { DefiLlamaLocation, SourceConfig } from '../config/source-config.js'
import type { AdapterCursor } from '../ingestion/contracts.js'
import type { DirectoryCollectionResult, EcoProjectRecord } from './github-project-directory-adapter.js'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/* DefiLlama 공개 프로토콜 목록(https://api.llama.fi/protocols, 키 없이 무료)에서 한 체인의 프로젝트를 고른다.
   - 그 체인의 예치 규모(chainTvls[체인]) 큰 순, 거래소(CEX) 같은 제외 분야는 뺀다
   - 같은 프로젝트의 여러 버전(Aave V2 · V3 → parentProtocol 같음)은 가장 큰 것 하나만
   - 상위 limit 개를 넣는다. 순위가 밀려도 지우지 않고, DefiLlama 목록에서 아예 사라진 것만 지운다
     (매일 순위가 조금씩 바뀌어 경계의 프로젝트가 생겼다 사라졌다 하지 않게)
   - 설명 · 분야 · 사이트는 DefiLlama 값 그대로, 원문은 그 프로젝트의 DefiLlama 페이지 */

export const DEFILLAMA_PROTOCOLS_URL = 'https://api.llama.fi/protocols'

export interface DefiLlamaProtocol {
  id?: string
  name?: string
  slug?: string
  url?: string | null
  description?: string | null
  category?: string | null
  chains?: string[] | null
  chainTvls?: Record<string, number | null> | null
  parentProtocol?: string | null
  twitter?: string | null
}

const clean = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null
  const text = value.replace(/\s+/g, ' ').trim()
  return text ? text.slice(0, max) : null
}

const httpUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString().slice(0, 1000) : null
  } catch {
    return null
  }
}

export const defillamaKey = (slug: string) => `defillama:${slug}`

/** 체인의 상위 프로젝트 — 제외 분야를 빼고, 부모 프로젝트당 하나, 예치 규모 순 */
export function pickProtocols(protocols: DefiLlamaProtocol[], location: DefiLlamaLocation): DefiLlamaProtocol[] {
  const exclude = new Set(location.excludeCategories.map((c) => c.toLowerCase()))
  const tvl = (p: DefiLlamaProtocol) => Number(p.chainTvls?.[location.chainName] ?? 0) || 0
  const onChain = protocols
    .filter((p) => p.slug && p.name && (p.chains ?? []).includes(location.chainName))
    .filter((p) => !exclude.has(String(p.category ?? '').toLowerCase()))
    .filter((p) => tvl(p) > 0)
    .sort((a, b) => tvl(b) - tvl(a) || String(a.name).localeCompare(String(b.name)))
  const seenParents = new Set<string>()
  const picked: DefiLlamaProtocol[] = []
  for (const p of onChain) {
    const parent = p.parentProtocol ?? null
    if (parent) {
      if (seenParents.has(parent)) continue
      seenParents.add(parent)
    }
    picked.push(p)
    if (picked.length >= location.limit) break
  }
  return picked
}

export function toProjectRecord(p: DefiLlamaProtocol, location: DefiLlamaLocation): EcoProjectRecord {
  return {
    externalKey: defillamaKey(p.slug!),
    name: clean(p.name, 200)!,
    category: clean(p.category, 100),
    developer: null,
    websiteUrl: httpUrl(p.url),
    documentationUrl: null,
    description: clean(p.description, 2000),
    chains: [location.chainName],
    sourceUrl: `https://defillama.com/protocol/${encodeURIComponent(p.slug!)}`,
  }
}

/** cursor 에는 지금까지 넣은 key 목록을 둔다 — 목록에서 사라진 것만 지우려고 */
function readKeys(cursor: AdapterCursor): string[] {
  if (!cursor.value) return []
  try {
    const parsed: unknown = JSON.parse(cursor.value)
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : []
  } catch {
    return []
  }
}

export class DefiLlamaProtocolsAdapter {
  constructor(
    private readonly fetchFn: FetchLike = fetch,
    private readonly url = DEFILLAMA_PROTOCOLS_URL
  ) {}

  async collect(source: SourceConfig, cursor: AdapterCursor = {}): Promise<DirectoryCollectionResult> {
    if (source.adapter !== 'DEFILLAMA_PROTOCOLS' || !source.defillama) {
      throw new Error('DefiLlamaProtocolsAdapter requires adapter=DEFILLAMA_PROTOCOLS with defillama config')
    }
    const res = await this.fetchFn(this.url, {
      headers: { Accept: 'application/json', 'User-Agent': 'ChaineryPipeline/1.0' },
      signal: AbortSignal.timeout(60_000),
    })
    if (!res.ok) throw new Error(`DefiLlama protocols returned HTTP ${res.status}`)
    const all = (await res.json()) as unknown
    if (!Array.isArray(all) || all.length < 100) throw new Error('DefiLlama protocols: unexpected response')

    const location = source.defillama
    const picked = pickProtocols(all as DefiLlamaProtocol[], location)
    const projects = picked.map((p) => toProjectRecord(p, location))
    const listed = new Set((all as DefiLlamaProtocol[]).filter((p) => p.slug).map((p) => defillamaKey(p.slug!)))
    const previous = readKeys(cursor)
    const removedKeys = previous.filter((key) => !listed.has(key))
    const kept = [...new Set([...previous.filter((key) => listed.has(key)), ...projects.map((p) => p.externalKey)])]
    return { status: 'SUCCESS', projects, removedKeys, cursor: { value: JSON.stringify(kept) } }
  }
}
