import { BadgeCheck, Pin } from 'lucide-react'

/* 고정 · 검증 표시 — 고정은 어드민이 맨 위에 올린 공고, 검증은 chainery 가 직접 받은 공고(HR 의뢰) */
export function JobBadges({ pinned, verified }: { pinned: boolean; verified: boolean }) {
  if (!pinned && !verified) return null
  return (
    <span className="flex items-center gap-1">
      {verified && (
        <span className="inline-flex items-center gap-1 rounded bg-[var(--editorial-secondary-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--editorial-secondary)]">
          <BadgeCheck size={12} aria-hidden />
          chainery 검증
        </span>
      )}
      {pinned && (
        <span className="inline-flex items-center gap-1 rounded bg-[var(--editorial-hover)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--editorial-ink)]">
          <Pin size={11} aria-hidden />
          고정
        </span>
      )}
    </span>
  )
}
