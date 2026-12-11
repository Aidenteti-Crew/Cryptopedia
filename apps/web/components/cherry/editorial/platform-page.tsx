import type { ReactNode } from 'react'

/* 플랫폼 페이지(채용 · 행사/이벤트 · 내 정보)의 공통 골격 — 본문 너비 · 여백 · 제목 줄을 한곳에서 정한다.
   페이지마다 조금씩 달랐던 것(너비 1120/1160/760, 여백, 제목 크기, 설명 글씨)을 맞췄다 (12/12) */
export const PLATFORM_MAIN = 'mx-auto w-full max-w-[1160px] px-4 pb-24 pt-24 sm:px-8 lg:pt-32'

/** 제목 아래 본문이 시작하는 간격 */
export const PLATFORM_BODY_GAP = 'mt-8'

export function PlatformPageHeader({
  eyebrow,
  title,
  action,
  children,
}: {
  /** 제목 위 영문 작은 글씨 (Events · Careers) */
  eyebrow?: string
  title: string
  /** 제목 줄 오른쪽 버튼 (예: 행사 제안하기) */
  action?: ReactNode
  /** 제목 아래 설명 */
  children?: ReactNode
}) {
  return (
    <header>
      {eyebrow && (
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--editorial-accent)]">
          {eyebrow}
        </p>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.02em] text-[var(--editorial-strong)] sm:text-[36px]">
          {title}
        </h1>
        {action}
      </div>
      {children && (
        <p className="mt-3 max-w-[680px] text-[15px] leading-7 text-[var(--editorial-muted)]">{children}</p>
      )}
    </header>
  )
}
