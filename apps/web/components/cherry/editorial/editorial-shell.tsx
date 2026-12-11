import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

import { AccountControl } from '@/components/auth/account-control'
import { chainThemeStyle, type ChainTheme } from '@/lib/chain-theme'
import type { ScreenId } from '@/lib/cryptopedia-taxonomy'

import { EditorialBrand, EditorialCollectionButton, type SelectedChain } from './editorial-brand'
import { EditorialIndex } from './editorial-index'
import { EditorialMobileNav } from './editorial-mobile-nav'
import { EditorialFooter } from './editorial-footer'
import { FeedbackButton } from './feedback-button'
import {
  EditorialBreadcrumb,
  getEditorialBreadcrumbs,
  type BreadcrumbTarget,
  type EditorialBreadcrumbItem,
} from './editorial-breadcrumb'

interface EditorialShellProps {
  activeScreen: ScreenId
  activeEntryId?: string
  activeChainName?: string
  /** 지금 컬렉션(체인) id — 목차에서 다른 체인 전용 문서를 뺀다 */
  activeChainId?: string
  activeChainLogoUrl?: string
  /** 활성 체인 테마 — 포인트 색을 --chain-accent 로 내려보낸다 (레이아웃·배경은 바뀌지 않음) */
  chainTheme?: ChainTheme
  /** 로고 클릭 동작 — 없으면 생태계 홈 화면으로 이동. (푸터 링크는 영향 없음) */
  onLogoClick?: () => void
  onSelect: (screen: ScreenId) => void
  onSelectChain?: (chain: SelectedChain) => void
  onOpenEntry?: (id: string) => void
  /** 사이드바 맨 아래(모바일은 메뉴 패널 맨 아래)에 붙는 칸 — 내 학습 경로 카드 */
  sidebarFooter?: ReactNode
  /** 모바일(lg 미만)에서 화면 아래에 고정되는 띠 — 내 학습 경로 */
  mobileBar?: ReactNode
  breadcrumbs?: EditorialBreadcrumbItem[]
  onBreadcrumbNavigate?: (target: BreadcrumbTarget) => void
  children: ReactNode
}

/* ─────────────────────────────────────────────
   앱 셸 — 기존 Cherry 레이아웃과 같은 구조
   · lg 이상: 왼쪽 260px 사이드바(로고 + 컬렉션 선택 + 목차) / 오른쪽 본문
   · lg 미만: 상단 헤더(로고 · 컬렉션 · 햄버거) + 본문
───────────────────────────────────────────── */
export function EditorialShell({
  activeScreen,
  activeEntryId,
  activeChainName = 'Avalanche',
  activeChainId,
  activeChainLogoUrl,
  chainTheme,
  onLogoClick,
  onSelect,
  onSelectChain,
  onOpenEntry,
  sidebarFooter,
  mobileBar,
  breadcrumbs,
  onBreadcrumbNavigate,
  children,
}: EditorialShellProps) {
  const goHome = () => onSelect('ecosystem')
  const collection = (
    <EditorialCollectionButton
      activeChainName={activeChainName}
      activeChainLogoUrl={activeChainLogoUrl}
      onSelectChain={onSelectChain}
    />
  )

  return (
    <div
      className="editorial-root lg:flex"
      style={chainTheme ? chainThemeStyle(chainTheme) : undefined}
    >
      {/* Desktop sidebar — hidden below lg */}
      <aside
        aria-label="Main navigation"
        className="sticky top-0 hidden h-[100dvh] w-[260px] shrink-0 flex-col border-r border-[var(--editorial-line)]/60 bg-[var(--editorial-sidebar)] lg:flex"
      >
        <EditorialBrand onHome={onLogoClick ?? goHome} className="shrink-0 px-5 pb-5 pt-6" />
        <div className="shrink-0 px-5">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 py-1 text-xs text-[var(--editorial-muted)] hover:text-[var(--editorial-accent)]"
          >
            <ArrowLeft aria-hidden size={13} />
            홈으로 돌아가기
          </Link>
        </div>
        <div className="shrink-0 px-5 pt-2">{collection}</div>
        <EditorialIndex
          activeScreen={activeScreen}
          activeEntryId={activeEntryId}
          activeChainId={activeChainId}
          onSelect={onSelect}
          onOpenEntry={onOpenEntry}
        />
        {sidebarFooter && <div className="mt-auto shrink-0 p-4">{sidebarFooter}</div>}
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* 로그인 · 내 계정 (데스크톱) — 홈 헤더(about-page.module.css .headerBar)와 같은 자리:
            위 24px · 오른쪽 20px, 사이드바 로고 줄과 세로 가운데. 모바일은 아래 모바일 헤더에 있다 */}
        <div className="absolute right-5 top-6 z-20 hidden h-[38px] items-center gap-2 lg:flex">
          {/* 베타 의견 받기 — 로그인 버튼 옆 */}
          <FeedbackButton />
          <AccountControl />
        </div>
        {/* Mobile header — hidden on lg+ */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2.5 border-b border-[var(--editorial-line)] bg-[var(--editorial-sidebar)] px-4 lg:hidden">
          <EditorialBrand onHome={onLogoClick ?? goHome} />
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <FeedbackButton compact />
            <AccountControl />
            {collection}
            <EditorialMobileNav
              activeScreen={activeScreen}
              activeEntryId={activeEntryId}
              activeChainId={activeChainId}
              onSelect={onSelect}
              onOpenEntry={onOpenEntry}
            />
          </div>
        </header>

        <main className="min-h-[calc(100dvh-64px)] min-w-0 flex-1 bg-[var(--editorial-paper)] lg:min-h-dvh">
          <EditorialBreadcrumb
            items={breadcrumbs ?? getEditorialBreadcrumbs({ kind: 'screen', id: activeScreen })}
            onNavigate={
              onBreadcrumbNavigate ??
              ((target) =>
                target.kind === 'screen' ? onSelect(target.id) : onOpenEntry?.(target.id))
            }
          />
          {children}
        </main>
        <EditorialFooter onHome={goHome} />
        {mobileBar && <div className="lg:hidden">{mobileBar}</div>}
      </div>
    </div>
  )
}
