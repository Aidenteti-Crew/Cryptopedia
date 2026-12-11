'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'

import {
  conceptProjectsHref,
  projectsForConcept,
  updatesForConcept,
} from '@/lib/concept-ecosystem'
import { cryptopediaRepository } from '@/lib/cryptopedia-repository'
import { navHref } from '@/lib/cryptopedia-routes'
import type { ContentEntry, EcosystemProject } from '@/lib/cryptopedia-types'

/* 개념 페이지의 LIVE 연결 두 칸 — 본문: 이 개념의 최근 변화(개발 업데이트) · 오른쪽 칸: 이 개념을 쓰는 프로젝트.
   LIVE 피드를 못 불러오거나 연결된 항목이 없으면 그 칸을 그리지 않는다 (학습 본문을 가리지 않게). */

const UPDATE_LIMIT = 3
const PROJECT_LIMIT = 3

const SECTION_LABEL = 'text-xs font-semibold tracking-[0.14em] text-[var(--editorial-muted)]'

export interface ConceptEcosystemData {
  projects: EcosystemProject[]
  updates: ContentEntry[]
}

/* 체인이 바뀌면 다시 불러온다. 불러오기 전 · 실패 시 null / 빈 목록 */
export function useConceptEcosystem(chainId: string): ConceptEcosystemData | null {
  const [loaded, setLoaded] = useState<(ConceptEcosystemData & { chainId: string }) | null>(null)
  useEffect(() => {
    let cancelled = false
    Promise.all([
      cryptopediaRepository
        .getEcosystemProjects(chainId)
        .then((response) => response.items)
        .catch(() => []),
      cryptopediaRepository.getUpdates(chainId).catch(() => []),
    ]).then(([projects, updates]) => {
      if (!cancelled) setLoaded({ chainId, projects, updates })
    })
    return () => {
      cancelled = true
    }
  }, [chainId])
  return loaded && loaded.chainId === chainId ? loaded : null
}

export function ConceptRecentChanges({
  conceptId,
  chainName,
  updates,
}: {
  conceptId: string
  chainName: string
  updates: ContentEntry[]
}) {
  const recent = updatesForConcept(updates, conceptId)
  if (!recent.length) return null
  // 최신 1건은 요약까지, 나머지는 제목만 — 페이지의 ③단계(더 알아보기)라 작고 밋밋하게
  return (
    <section
      aria-labelledby="concept-recent-changes"
      className="border border-[var(--editorial-line)] bg-[var(--editorial-surface)] p-5"
    >
      <h2 id="concept-recent-changes" className={SECTION_LABEL}>
        지금 {chainName}에서 이 개념의 변화
      </h2>
      <ul className="mt-3 space-y-2.5">
        {recent.slice(0, UPDATE_LIMIT).map((update, index) => (
          <li key={update.id} className="text-sm">
            {update.sourceUrl ? (
              <a
                href={update.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--editorial-ink)] underline decoration-[var(--editorial-line)] underline-offset-4 hover:text-[var(--editorial-accent)]"
              >
                {update.title} ↗
              </a>
            ) : (
              <span className="text-[var(--editorial-ink)]">{update.title}</span>
            )}
            <span className="ml-2 text-xs text-[var(--editorial-muted)]">
              {[update.sourceName, update.version].filter(Boolean).join(' · ')}
            </span>
            {index === 0 && update.summary && (
              <p className="mt-1.5 text-[13px] leading-6 text-[var(--editorial-muted)]">
                {update.summary}
              </p>
            )}
          </li>
        ))}
      </ul>
      <SeeAll href={navHref('updates')} label={`${chainName} 개발 업데이트 전체 보기`} />
    </section>
  )
}

/* 오른쪽 칸 — 중요도 높은 3개만, 나머지는 /projects?concept= 로 걸러진 목록에서 */
export function ConceptProjectsAside({
  conceptId,
  chainName,
  projects,
}: {
  conceptId: string
  chainName: string
  projects: EcosystemProject[]
}) {
  const using = projectsForConcept(projects, conceptId)
  if (!using.length) return null
  return (
    <section
      aria-labelledby="concept-projects"
      className="mt-8 border-t border-[var(--editorial-line)] pt-5"
    >
      <h2 id="concept-projects" className="text-xs tracking-[0.14em] text-[var(--editorial-muted)]">
        이 개념을 쓰는 {chainName} 프로젝트
      </h2>
      <ul className="mt-3 divide-y divide-[var(--editorial-line)]">
        {using.slice(0, PROJECT_LIMIT).map((project) => {
          const href = project.websiteUrl ?? project.documentationUrl ?? project.sourceUrl
          return (
            <li key={project.id} className="py-3 first:pt-0">
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-sm text-[var(--editorial-ink)] hover:text-[var(--editorial-accent)]"
                >
                  {project.name} ↗
                </a>
              ) : (
                <p className="text-sm text-[var(--editorial-ink)]">
                  {project.name}
                </p>
              )}
              <p className="mt-0.5 text-xs text-[var(--editorial-muted)]">{project.category}</p>
              {project.description && (
                <p className="mt-1.5 line-clamp-2 text-[13px] leading-6 text-[var(--editorial-muted)]">
                  {project.description}
                </p>
              )}
            </li>
          )
        })}
      </ul>
      <SeeAll
        href={conceptProjectsHref(navHref('projects'), conceptId)}
        label={using.length > PROJECT_LIMIT ? `관련 프로젝트 ${using.length}개 전체 보기` : '프로젝트 목록에서 보기'}
      />
    </section>
  )
}

function SeeAll({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="mt-3 inline-flex items-center gap-1.5 text-sm text-[var(--editorial-muted)] hover:text-[var(--editorial-accent)]"
    >
      {label} <ArrowRight size={14} />
    </Link>
  )
}
