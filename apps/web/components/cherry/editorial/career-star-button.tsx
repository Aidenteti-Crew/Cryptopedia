'use client'

import { Star } from 'lucide-react'

/* 별표(관심 공고) 버튼 — 목록 카드와 상세 화면이 같이 쓴다. 저장은 부르는 쪽이 한다 */
export function CareerStarButton({
  on,
  onToggle,
  label,
}: {
  on: boolean
  onToggle: () => void
  /** 읽어 줄 공고 이름 */
  label: string
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${label} 관심 공고${on ? '에서 빼기' : '로 표시'}`}
      title={on ? '관심 공고에서 빼기' : '관심 공고로 표시'}
      onClick={onToggle}
      className={`inline-flex min-h-10 min-w-10 items-center justify-center rounded-md border border-[var(--editorial-line)] hover:border-[var(--editorial-accent)] ${on ? 'text-[var(--editorial-accent)]' : 'text-[var(--editorial-muted)]'}`}
    >
      <Star size={16} aria-hidden fill={on ? 'currentColor' : 'none'} />
    </button>
  )
}
