'use client'

import { CalendarCheck, Heart } from 'lucide-react'

import type { ChainOption } from '@/lib/platform-events'

import { EditorialViewToggle, type EditorialViewMode } from './editorial-view-toggle'

const chip =
  'inline-flex h-9 items-center gap-1.5 border px-3 text-sm transition-colors'
const chipOn = 'border-[var(--editorial-accent)] bg-[var(--editorial-accent)] text-[var(--editorial-on-accent)]'
const chipOff =
  'border-[var(--editorial-line)] text-[var(--editorial-muted)] hover:border-[var(--editorial-accent)] hover:text-[var(--editorial-strong)]'

export function PlatformEventsToolbar({
  view,
  onViewChange,
  chains,
  selectedChains,
  onToggleChain,
  onClearChains,
  savedOnly,
  savedCount,
  onToggleSavedOnly,
  attended,
}: {
  view: EditorialViewMode
  onViewChange: (view: EditorialViewMode) => void
  chains: ChainOption[]
  selectedChains: string[]
  onToggleChain: (key: string) => void
  onClearChains: () => void
  savedOnly: boolean
  savedCount: number
  onToggleSavedOnly: () => void
  /** 로그인해서 참석 기록을 읽었을 때만 넘긴다 — 없으면 칩을 그리지 않는다 */
  attended?: { on: boolean; count: number; onToggle: () => void }
}) {
  const none = selectedChains.length === 0

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
      <EditorialViewToggle value={view} onChange={onViewChange} />
      <div role="group" aria-label="체인별 보기" className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={none}
          onClick={onClearChains}
          className={`${chip} ${none ? chipOn : chipOff}`}
        >
          전체
        </button>
        {chains.map((chain) => {
          const on = selectedChains.includes(chain.key)
          return (
            <button
              key={chain.key}
              type="button"
              aria-pressed={on}
              aria-label={`${chain.label} ${chain.count}건`}
              onClick={() => onToggleChain(chain.key)}
              className={`${chip} ${on ? chipOn : chipOff}`}
            >
              {chain.label}
              <span className="tabular-nums opacity-70">{chain.count}</span>
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-2 sm:ml-auto">
        <button
          type="button"
          aria-pressed={savedOnly}
          onClick={onToggleSavedOnly}
          className={`${chip} ${savedOnly ? chipOn : chipOff}`}
        >
          <Heart size={15} aria-hidden fill={savedOnly ? 'currentColor' : 'none'} />
          관심 행사만 ({savedCount})
        </button>
        {attended && (
          <button
            type="button"
            aria-pressed={attended.on}
            onClick={attended.onToggle}
            className={`${chip} ${attended.on ? chipOn : chipOff}`}
          >
            <CalendarCheck size={15} aria-hidden />
            참석한 행사만 ({attended.count})
          </button>
        )}
      </div>
    </div>
  )
}
