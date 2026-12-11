'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Bot, BookOpen, ChevronDown, Code2, Globe, GraduationCap, User } from 'lucide-react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

import {
  CHAPTER_NAV,
  ECOSYSTEM_HOME_NAV,
  AUDIENCE_BADGE,
  entryAvailableOn,
  NAV_SECTION_LABELS,
  PRIMARY_NAV,
  type ScreenId,
} from '@/lib/cryptopedia-taxonomy'
import { track } from '@/lib/analytics'

/* ─────────────────────────────────────────────
   목차 — 기존 Cherry 사이드바 nav 구조를 그대로 따른다.
   섹션 라벨 → 아이콘 그룹 → 좌측 선으로 묶인 하위 항목.
   그룹 본문 클릭 = 이동 + 펼치기, 오른쪽 화살표 = 접기/펴기.
───────────────────────────────────────────── */

export interface EditorialIndexProps {
  /** 현재 화면 — 목차 밖 화면(/about 등)에서는 비워 둔다 */
  activeScreen?: ScreenId
  /** 문서 상세를 보고 있을 때 그 문서 id — 해당 하위 항목을 활성으로 표시 */
  activeEntryId?: string
  onSelect: (screen: ScreenId) => void
  /** 분석용 — 어느 목차에서 눌렀는지 (데스크톱 사이드바 / 모바일 메뉴) */
  navArea?: 'sidebar' | 'mobile_menu'
  /** 챕터 하위 항목(문서) 열기 */
  onOpenEntry?: (id: string) => void
  /** 지금 컬렉션(체인) — 다른 체인 전용 문서는 목차에서 뺀다 */
  activeChainId?: string
  className?: string
}

type ChildKind = 'screen' | 'entry'

interface GroupDef {
  id: ScreenId
  label: string
  icon: ReactNode
  badge?: 'people' | 'agents'
  childKind: ChildKind
  children: { id: string; label: string; soon?: boolean }[]
}

interface SectionDef {
  id: string
  label: string
  groups: GroupDef[]
}

const ICON_SIZE = 18

const CHAPTER_ICON: Partial<Record<ScreenId, ReactNode>> = {
  fundamentals: <BookOpen size={ICON_SIZE} strokeWidth={1.6} />,
  builders: <Code2 size={ICON_SIZE} strokeWidth={1.6} />,
  academy: <GraduationCap size={ICON_SIZE} strokeWidth={1.6} />,
}

const SECTIONS: SectionDef[] = [
  {
    id: 'ecosystem',
    label: NAV_SECTION_LABELS.live,
    groups: [
      {
        id: 'ecosystem',
        label: ECOSYSTEM_HOME_NAV.label,
        icon: <Globe size={ICON_SIZE} strokeWidth={1.6} />,
        childKind: 'screen',
        children: PRIMARY_NAV.map((item) => ({ id: item.id, label: item.label })),
      },
    ],
  },
  {
    id: 'chapters',
    label: NAV_SECTION_LABELS.learn,
    groups: CHAPTER_NAV.map((item) => ({
      id: item.id,
      label: item.label,
      icon: CHAPTER_ICON[item.id],
      badge: item.audience,
      childKind: 'entry' as const,
      children: item.children ?? [],
    })),
  },
]

/* 기본: 생태계는 펼침, 챕터는 접힘 (기존 Cherry 기본값과 같은 방식) */
const DEFAULT_COLLAPSED: Record<string, boolean> = {
  ecosystem: false,
  fundamentals: true,
  builders: true,
  academy: true,
}

function groupOf(screen: ScreenId | undefined, entryId?: string): ScreenId | null {
  if (!screen) return null
  for (const section of SECTIONS) {
    for (const group of section.groups) {
      if (group.id === screen) return group.id
      if (group.childKind === 'screen' && group.children.some((c) => c.id === screen)) {
        return group.id
      }
      if (entryId && group.children.some((c) => c.id === entryId)) return group.id
    }
  }
  return null
}

function NavButton({
  label,
  icon,
  badge,
  active,
  isChild = false,
  hasActiveChild = false,
  collapsed,
  soon = false,
  onClick,
  onToggle,
}: {
  label: string
  icon?: ReactNode
  /** 누구를 위한 메뉴인지 — 사람용은 포도(primary), 에이전트용은 초록(secondary) */
  badge?: 'people' | 'agents'
  active: boolean
  isChild?: boolean
  /** 펼쳐진 그룹 안에 실제 선택된 하위 항목이 있을 때 — 배경 없이 글자만 살짝 진하게 */
  hasActiveChild?: boolean
  collapsed?: boolean
  /** 아직 공개 전 — TBA 뱃지, 눌리지 않음 */
  soon?: boolean
  onClick: () => void
  onToggle?: () => void
}) {
  const hasToggle = !!onToggle

  if (soon)
    return (
      <div
        aria-disabled="true"
        className={`flex w-full cursor-default items-center gap-3 rounded-[12px] text-left leading-[1.25] text-[var(--editorial-muted)] ${
          isChild ? 'min-h-[40px] px-3 py-2 text-[14px]' : 'min-h-[48px] px-3.5 py-2.5 text-[15px]'
        }`}
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span
          title="준비 중이에요 · To be announced"
          className="shrink-0 rounded-full border border-[var(--editorial-line)] px-1.5 py-px text-[10px] font-semibold tracking-[0.6px]"
        >
          TBA
          <span className="sr-only"> · 준비 중이에요</span>
        </span>
      </div>
    )

  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      aria-expanded={hasToggle ? !collapsed : undefined}
      className={`relative flex w-full items-center gap-3 rounded-[12px] text-left leading-[1.25] ${
        isChild ? 'min-h-[40px] px-3 py-2 text-[14px]' : 'min-h-[48px] px-3.5 py-2.5 text-[15px]'
      } ${
        active
          ? 'font-medium text-[var(--editorial-accent)]'
          : `${hasActiveChild ? 'font-medium' : 'font-normal'} text-[var(--editorial-ink)] hover:bg-[var(--editorial-sidebar-hover)]`
      }`}
    >
      {active && (
        <span
          aria-hidden="true"
          className={`absolute w-[2px] rounded-full bg-[var(--editorial-accent)] ${
            isChild ? '-left-[15px] bottom-2 top-2' : 'bottom-3 left-0 top-3'
          }`}
        />
      )}
      {icon && <span className="flex h-4 w-4 shrink-0 items-center justify-center">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge && <AudienceBadge audience={badge} />}
      {hasToggle && (
        <span
          role="button"
          aria-label={collapsed ? '펼치기' : '접기'}
          onClick={(event) => {
            event.stopPropagation()
            onToggle()
          }}
          className="-my-2 -mr-2 flex w-8 shrink-0 cursor-pointer items-center justify-center self-stretch"
        >
          <ChevronDown
            size={13}
            className={`opacity-70 transition-transform duration-150 ${collapsed ? '-rotate-90' : ''}`}
          />
        </span>
      )}
    </button>
  )
}

export function EditorialIndex({
  activeScreen,
  activeEntryId,
  onSelect,
  onOpenEntry,
  navArea = 'sidebar',
  activeChainId,
  className = '',
}: EditorialIndexProps) {
  const sections = SECTIONS.map((section) => ({
    ...section,
    groups: section.groups.map((group) =>
      group.childKind === 'entry'
        ? { ...group, children: group.children.filter((child) => entryAvailableOn(child.id, activeChainId)) }
        : group
    ),
  }))
  // 주소로 바로 들어와도 첫 화면부터 현재 그룹이 펼쳐져 있게 (접혔다 펼쳐지는 깜빡임 없이)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    const group = groupOf(activeScreen, activeEntryId)
    return group ? { ...DEFAULT_COLLAPSED, [group]: false } : DEFAULT_COLLAPSED
  })

  /* 현재 보고 있는 화면이 속한 그룹은 자동으로 펼친다 (닫지는 않는다 → 메뉴가 튀지 않음) */
  useEffect(() => {
    const group = groupOf(activeScreen, activeEntryId)
    if (!group) return
    setCollapsed((current) => (current[group] === false ? current : { ...current, [group]: false }))
  }, [activeScreen, activeEntryId])

  const toggle = (id: string) => setCollapsed((c) => ({ ...c, [id]: !c[id] }))
  const open = (id: string) => setCollapsed((c) => (c[id] === false ? c : { ...c, [id]: false }))

  return (
    <nav
      aria-label="Chainery 목차"
      className={`flex-1 overflow-y-auto px-3 pb-7 pt-3.5 ${className}`}
    >
      {sections.map((section, si) => (
        <div key={section.id} className={si === 0 ? 'mt-0.5' : 'mt-6'}>
          <div className="mb-3 px-2 text-[10px] font-semibold uppercase tracking-[1.1px] text-[var(--editorial-muted)]">
            {section.label}
          </div>

          {section.groups.map((group) => {
            const isCollapsed = !!collapsed[group.id]
            const childActive = group.children.some((child) =>
              group.childKind === 'screen' ? child.id === activeScreen : child.id === activeEntryId
            )
            const groupActive = activeScreen === group.id && !childActive && !activeEntryId

            return (
              <div key={group.id} className="mb-1 last:mb-0">
                <NavButton
                  label={group.label}
                  icon={group.icon}
                  badge={group.badge}
                  active={groupActive}
                  hasActiveChild={childActive}
                  collapsed={isCollapsed}
                  onClick={() => {
                    track('nav_click', { nav_area: navArea, nav_group: group.id, nav_item: group.id })
                    open(group.id)
                    onSelect(group.id)
                  }}
                  onToggle={() => toggle(group.id)}
                />
                {!isCollapsed && (
                  <div className="ml-[18px] mt-1 mb-1 space-y-1 border-l border-[var(--editorial-line)]/60 pl-3.5">
                    {group.children.map((child) => {
                      const active =
                        group.childKind === 'screen'
                          ? child.id === activeScreen
                          : child.id === activeEntryId
                      return (
                        <NavButton
                          key={child.id}
                          label={child.label}
                          active={active}
                          isChild
                          soon={child.soon}
                          onClick={() => {
                            track('nav_click', { nav_area: navArea, nav_group: group.id, nav_item: child.id })
                            if (group.childKind === 'screen') onSelect(child.id as ScreenId)
                            else onOpenEntry?.(child.id)
                          }}
                        />
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

/* 누구를 위한 메뉴인지 — 사람용은 포도(primary), 에이전트용은 초록(secondary) 아이콘.
   글자 뱃지는 사이드바 폭에서 메뉴 이름을 두 줄로 밀어내서, 아이콘 + 말풍선 설명으로 보여 준다.
   메뉴 버튼 안이라 따로 포커스를 받지 않고, 화면 낭독기에는 설명 문장을 그대로 읽힌다. */
function AudienceBadge({ audience }: { audience: 'people' | 'agents' }) {
  const Icon = audience === 'people' ? User : Bot
  const { description } = AUDIENCE_BADGE[audience]
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={`flex h-5 w-5 shrink-0 items-center justify-center ${
            audience === 'people'
              ? 'text-[var(--editorial-accent)]'
              : 'text-[var(--editorial-secondary)]'
          }`}
        >
          <Icon size={16} strokeWidth={2} aria-hidden="true" />
          <span className="sr-only">{description}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={8} className="max-w-[220px] break-keep text-xs">
        {description}
      </TooltipContent>
    </Tooltip>
  )
}
