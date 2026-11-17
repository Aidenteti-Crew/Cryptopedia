'use client'

import { Check } from 'lucide-react'

import {
  CAREER_ROLES,
  CAREER_SKILLS,
  EXPERIENCE_LEVELS,
  SALARY_STEPS,
  WORK_MODES,
  formatMoney,
  type CareerProfile,
  type Currency,
} from '@/lib/careers'

/* 채용 조건 칩 묶음 — 채용 목록 왼쪽(내 조건)과 마이 페이지(기본 조건)가 같이 쓴다.
   모서리는 6px(rounded-md) — 알약처럼 둥글지도, 날카롭게 각지지도 않게. */

const toggle = <T,>(list: T[], value: T) =>
  list.includes(value) ? list.filter((item) => item !== value) : [...list, value]

export function CareerProfileFields({
  profile,
  currency,
  onChange,
  onCurrencyChange,
  size = 'sm',
}: {
  profile: CareerProfile
  currency: Currency
  onChange: (profile: CareerProfile) => void
  onCurrencyChange: (currency: Currency) => void
  /** sm = 채용 목록 왼쪽의 좁은 칸, md = 마이 페이지의 넓은 카드 */
  size?: 'sm' | 'md'
}) {
  const chip = (on: boolean, onClick: () => void, label: React.ReactNode, key: string) => (
    <Chip key={key} on={on} onClick={onClick} size={size}>
      {label}
    </Chip>
  )

  return (
    <div className={size === 'md' ? 'space-y-7' : 'space-y-5'}>
      <Group label="직무" hint={size === 'md' ? '여러 개 골라도 돼요' : undefined} size={size}>
        {CAREER_ROLES.map((role) =>
          chip(
            profile.roles.includes(role.id),
            () => onChange({ ...profile, roles: toggle(profile.roles, role.id) }),
            role.label,
            role.id
          )
        )}
      </Group>

      <Group label="스킬" hint={size === 'md' ? '자신 있는 것만' : undefined} size={size}>
        {CAREER_SKILLS.map((skill) =>
          chip(
            profile.skills.includes(skill),
            () => onChange({ ...profile, skills: toggle(profile.skills, skill) }),
            skill,
            skill
          )
        )}
      </Group>

      <Group label="경력" hint={size === 'md' ? '하나만' : undefined} size={size}>
        {/* 하나만 고른다 — 다시 누르면 고르지 않음 */}
        {EXPERIENCE_LEVELS.map((level) => {
          const on = profile.experience === level.id
          return chip(
            on,
            () => onChange({ ...profile, experience: on ? null : level.id }),
            level.label,
            level.id
          )
        })}
      </Group>

      <Group label="근무" size={size}>
        {WORK_MODES.map((mode) =>
          chip(
            profile.workModes.includes(mode.id),
            () => onChange({ ...profile, workModes: toggle(profile.workModes, mode.id) }),
            mode.label,
            mode.id
          )
        )}
      </Group>

      <Group
        label="희망 연봉"
        size={size}
        action={<CurrencyToggle value={currency} onChange={onCurrencyChange} />}
      >
        {/* 하나만 고른다 — 다시 누르면 '상관없음' */}
        {SALARY_STEPS[currency].map((step) => {
          const on = profile.minSalary?.currency === currency && profile.minSalary.amount === step
          return chip(
            on,
            () => onChange({ ...profile, minSalary: on ? null : { amount: step, currency } }),
            `${formatMoney(step, currency)}+`,
            String(step)
          )
        })}
      </Group>
    </div>
  )
}

function Group({
  label,
  hint,
  action,
  size,
  children,
}: {
  label: string
  hint?: string
  action?: React.ReactNode
  size: 'sm' | 'md'
  children: React.ReactNode
}) {
  return (
    <fieldset>
      {/* legend 는 fieldset 의 첫 자식이어야 해서 읽기용으로 두고, 보이는 이름은 토글과 한 줄에 */}
      <legend className="sr-only">{label}</legend>
      <div className="mb-2 flex min-h-7 items-center justify-between gap-2">
        <span aria-hidden className="flex items-baseline gap-2">
          <span
            className={`font-semibold text-[var(--editorial-ink)] ${size === 'md' ? 'text-sm' : 'text-xs'}`}
          >
            {label}
          </span>
          {hint && <span className="text-xs text-[var(--editorial-muted)]">{hint}</span>}
        </span>
        {action}
      </div>
      <div className={`flex flex-wrap ${size === 'md' ? 'gap-1.5' : 'gap-1'}`}>{children}</div>
    </fieldset>
  )
}

export function Chip({
  on,
  onClick,
  size = 'sm',
  children,
}: {
  on: boolean
  onClick: () => void
  size?: 'sm' | 'md'
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-md border transition-colors ${size === 'md' ? 'min-h-9 px-3 text-[13px]' : 'min-h-8 px-2.5 text-xs'} ${on ? 'border-[var(--editorial-accent)] bg-[var(--editorial-hover)] text-[var(--editorial-strong)]' : 'border-[var(--editorial-line)] text-[var(--editorial-muted)] hover:border-[var(--editorial-accent)] hover:text-[var(--editorial-ink)]'}`}
    >
      {on && <Check size={12} aria-hidden />}
      {children}
    </button>
  )
}

/* 원 · $ 두 칸 토글 — 목록의 연봉 표시도 함께 바뀐다 */
function CurrencyToggle({
  value,
  onChange,
}: {
  value: Currency
  onChange: (currency: Currency) => void
}) {
  return (
    <div
      role="group"
      aria-label="연봉 통화"
      className="flex overflow-hidden rounded-md border border-[var(--editorial-line)]"
    >
      {(
        [
          ['KRW', '원'],
          ['USD', '$'],
        ] as const
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={`min-h-7 min-w-8 px-2 text-[11px] ${value === id ? 'bg-[var(--editorial-accent)] font-semibold text-[var(--editorial-on-accent)]' : 'text-[var(--editorial-muted)] hover:text-[var(--editorial-ink)]'}`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
