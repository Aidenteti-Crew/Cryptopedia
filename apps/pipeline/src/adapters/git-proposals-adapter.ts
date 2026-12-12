import { execFile } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { stageOfProposal } from '../classify/protocol-stage.js'
import type { ProposalRepoLocation, SourceConfig } from '../config/source-config.js'
import type { AdapterCursor, CollectionResult, NormalizedArticle } from '../ingestion/contracts.js'
import { parseFrontmatter } from './github-markdown-adapter.js'

/* 개선 제안 저장소(ethereum/EIPs · ethereum/ERCs · solana-foundation/solana-improvement-documents)를
   git 으로 읽는다. 문서가 수백 개라 문서마다 GitHub API 를 부르면 시간당 60번 한도에 바로 걸린다 —
   파일 내용은 필요할 때만 받는 partial clone(--filter=blob:none)을 캐시 폴더에 두고 fetch 만 한다.

   - 첫 실행: 최근 initialWindowDays 동안 바뀐 제안의 지금 상태 (CURRENT)
   - 그 뒤: 새로 생긴 제안(CREATED) · 상태가 바뀐 제안(STATUS_CHANGED)만. 오타 수정 같은 내용 변경은
     소식으로 만들지 않는다 (개발 업데이트가 잡음으로 덮이지 않게)
   - 분류(categories) · 상태(statuses / excludeStatuses) 필터는 설정에서
   - 본문 맨 위에 Proposal · Status · Stage 줄을 붙인다 — classify/protocol-stage.ts parseProposalHeader 가
     읽어 단계(제안 · 확정 · 적용 · 중단)를 문서 기준으로 정한다 (LLM 이 정하지 않는다) */

export type ProposalEvent = 'CURRENT' | 'CREATED' | 'STATUS_CHANGED'

export interface GitRunner {
  run(args: string[], cwd?: string): Promise<string>
}

export const execGit: GitRunner = {
  run: (args, cwd) =>
    new Promise((resolve, reject) => {
      execFile(
        'git',
        args,
        {
          cwd,
          timeout: 180_000,
          maxBuffer: 64 * 1024 * 1024,
          env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        },
        (error, stdout, stderr) => {
          if (error) reject(new Error(`git ${args[0]} failed: ${String(stderr || error.message).slice(0, 300)}`))
          else resolve(stdout)
        }
      )
    }),
}

export interface ProposalDoc {
  label: string
  number: string
  title: string
  status: string
  category: string | null
  authors: string | null
  created: string | null
  content: string
}

const text = (value: unknown): string | null => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10)
  if (typeof value === 'number') return String(value)
  if (typeof value !== 'string') return null
  const t = value.trim()
  return t || null
}

/** 저자 — EIP 는 "Name (@handle), Name <mail>" 한 줄, SIMD 는 YAML 목록. 메일 주소는 지우고 250자까지
 *  (content.article_raw.author 는 VARCHAR(255)) */
function authorsOf(value: unknown): string | null {
  const joined = Array.isArray(value) ? value.map(text).filter(Boolean).join(', ') : text(value)
  const cleaned = joined?.replace(/\s*<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  return cleaned ? cleaned.slice(0, 250) : null
}

/** 문서 하나 읽기 — 번호 · 제목 · 상태가 없으면 null (제안 문서가 아닌 것: README, 템플릿) */
export function parseProposal(markdown: string, location: ProposalRepoLocation): ProposalDoc | null {
  let parsed: ReturnType<typeof parseFrontmatter>
  try {
    parsed = parseFrontmatter(markdown)
  } catch {
    return null
  }
  const meta = parsed.meta
  const number = text(meta[location.numberField])
  const title = text(meta.title)
  const status = text(meta.status)
  if (!number || !/^\d+$/.test(number) || !title || !status) return null
  return {
    label: `${location.prefix}-${number}`,
    number,
    title: title.slice(0, 300),
    status,
    category: text(meta.category),
    authors: authorsOf(meta.author ?? meta.authors),
    created: text(meta.created),
    content: parsed.content,
  }
}

export function keepProposal(doc: ProposalDoc, location: ProposalRepoLocation): boolean {
  const lower = (list: string[]) => list.map((v) => v.toLowerCase())
  if (location.categories.length && !lower(location.categories).includes((doc.category ?? '').toLowerCase()))
    return false
  if (location.statuses.length && !lower(location.statuses).includes(doc.status.toLowerCase())) return false
  if (lower(location.excludeStatuses).includes(doc.status.toLowerCase())) return false
  return stageOfProposal(location.prefix, doc.status, doc.category) !== null
}

export function proposalEvent(previousStatus: string | null | undefined, doc: ProposalDoc, initial: boolean): ProposalEvent | null {
  if (initial) return 'CURRENT'
  if (previousStatus === undefined || previousStatus === null) return 'CREATED'
  return previousStatus.toLowerCase() === doc.status.toLowerCase() ? null : 'STATUS_CHANGED'
}

/** 본문 — 맨 위 줄들은 parseProposalHeader 가 다시 읽는다. 줄 모양을 바꾸지 말 것 */
export function proposalBody(doc: ProposalDoc, location: ProposalRepoLocation, event: ProposalEvent, updatedAt: string | null): string {
  const stage = stageOfProposal(location.prefix, doc.status, doc.category)
  return [
    `Event: ${event}`,
    `Proposal: ${doc.label}`,
    `Status: ${doc.status}`,
    `Stage: ${stage}`,
    ...(doc.category ? [`Category: ${doc.category}`] : []),
    ...(doc.authors ? [`Authors: ${doc.authors}`] : []),
    ...(doc.created ? [`Created: ${doc.created}`] : []),
    ...(updatedAt ? [`Updated: ${updatedAt}`] : []),
    '',
    `# ${doc.label}: ${doc.title}`,
    '',
    doc.content.trim(),
  ].join('\n')
}

function repoParts(repoUrl: string): { owner: string; repo: string } {
  const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)\.git$/.exec(repoUrl)
  if (!match?.[1] || !match[2]) throw new Error(`not a GitHub repository URL: ${repoUrl}`)
  return { owner: match[1], repo: match[2] }
}

export function defaultCacheDir(): string {
  return process.env.PIPELINE_CACHE_DIR ?? path.join(os.homedir(), '.cache', 'chainery-pipeline')
}

export class GitProposalsAdapter {
  constructor(
    private readonly git: GitRunner = execGit,
    private readonly cacheDir = defaultCacheDir(),
    private readonly now = () => new Date()
  ) {}

  /** 캐시 폴더의 partial clone — 없으면 만들고, 있으면 fetch */
  private async sync(location: ProposalRepoLocation): Promise<string> {
    const { owner, repo } = repoParts(location.repoUrl)
    const dir = path.join(this.cacheDir, 'git', `${owner}__${repo}`)
    if (!existsSync(path.join(dir, '.git')) && !existsSync(path.join(dir, 'HEAD'))) {
      mkdirSync(path.dirname(dir), { recursive: true })
      await this.git.run([
        'clone',
        '--quiet',
        '--filter=blob:none',
        '--no-checkout',
        '--single-branch',
        '--branch',
        location.branch,
        location.repoUrl,
        dir,
      ])
    } else {
      await this.git.run(['fetch', '--quiet', '--filter=blob:none', 'origin', location.branch], dir)
    }
    return dir
  }

  async collect(source: SourceConfig, cursor: AdapterCursor = {}): Promise<CollectionResult> {
    if (source.adapter !== 'GIT_PROPOSALS' || !source.proposals) {
      throw new Error('GitProposalsAdapter requires adapter=GIT_PROPOSALS with proposals config')
    }
    const location = source.proposals
    const dir = await this.sync(location)
    const head = (await this.git.run(['rev-parse', `origin/${location.branch}`], dir)).trim()
    if (cursor.value === head) return { status: 'NOT_MODIFIED', articles: [], cursor }

    // 지난번 커밋이 아직 있으면 그 뒤로 바뀐 것만, 없으면(첫 실행) 최근 며칠 동안 바뀐 것
    const known = cursor.value ? await this.hasCommit(dir, cursor.value) : false
    const initial = !known
    const listed = initial
      ? await this.git.run(
          ['log', `--since=${location.initialWindowDays}.days`, '--name-only', '--format=', head, '--', location.folder],
          dir
        )
      : await this.git.run(['diff', '--name-only', '--diff-filter=AMR', cursor.value!, head, '--', location.folder], dir)
    const inFolder = new RegExp(`^${location.folder}/[^/]+\\.md$`)
    const paths = [...new Set(listed.split('\n').map((p) => p.trim()).filter((p) => inFolder.test(p)))].sort()

    const { owner, repo } = repoParts(location.repoUrl)
    const articles: NormalizedArticle[] = []
    for (const file of paths) {
      const markdown = await this.show(dir, head, file)
      if (markdown === null) continue // removed since the listing
      const doc = parseProposal(markdown, location)
      if (!doc || !keepProposal(doc, location)) continue
      const previous = initial ? null : await this.show(dir, cursor.value!, file)
      const previousStatus = previous === null ? undefined : (parseProposal(previous, location)?.status ?? undefined)
      const event = proposalEvent(previousStatus, doc, initial)
      if (!event) continue
      const updatedAt = (await this.git.run(['log', '-1', '--format=%cI', head, '--', file], dir)).trim() || null
      const eventUrl = `https://github.com/${owner}/${repo}/blob/${head}/${file}`
      articles.push({
        sourceUrl: source.url,
        adapter: source.adapter,
        contentKind: source.contentKind,
        authority: source.authority,
        externalId: `${doc.label}@${head}`,
        guid: `${doc.label}@${head}`,
        title: `[${event}] ${doc.label}: ${doc.title}`,
        url: eventUrl,
        normalizedUrl: eventUrl,
        canonicalUrl: `https://github.com/${owner}/${repo}/blob/${location.branch}/${file}`,
        body: proposalBody(doc, location, event, updatedAt),
        // when this proposal last changed, not when the repository did
        publishedAt: updatedAt ? new Date(updatedAt).toISOString() : this.now().toISOString(),
        author: doc.authors ?? undefined,
      })
    }
    return {
      status: 'SUCCESS',
      articles: articles.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
      cursor: { value: head },
    }
  }

  private async hasCommit(dir: string, sha: string): Promise<boolean> {
    if (!/^[0-9a-f]{7,40}$/.test(sha)) return false
    try {
      await this.git.run(['cat-file', '-e', `${sha}^{commit}`], dir)
      return true
    } catch {
      return false
    }
  }

  private async show(dir: string, rev: string, file: string): Promise<string | null> {
    try {
      return await this.git.run(['show', `${rev}:${file}`], dir)
    } catch {
      return null
    }
  }
}
