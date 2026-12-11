'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { MessageSquarePlus } from 'lucide-react'

import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { getAccessToken, useAuthTick } from '@/lib/auth'
import {
  FEEDBACK_KINDS,
  MAX_FEEDBACK,
  currentPagePath,
  sendFeedback,
  type FeedbackKind,
} from '@/lib/beta-feedback'
import { loginHref } from '@/lib/session'

import { useActiveChainId } from './editorial-chain-provider'

const chip = 'inline-flex min-h-10 items-center gap-1.5 border px-3 text-sm transition-colors'
// 창은 화면 밖(portal)에 그려져 체인 색(--editorial-accent)이 연하게 들어온다 — 고른 칸 · 보내기는 진한 글자색 면으로
const chipOn = 'border-[var(--editorial-strong)] bg-[var(--editorial-strong)] text-[var(--editorial-paper)]'
const chipOff = 'border-[var(--editorial-line)] text-[var(--editorial-ink)] hover:border-[var(--editorial-accent)]'

const FAILURE: Record<'signedOut' | 'invalid' | 'tooMany' | 'error', string> = {
  signedOut: '로그인이 풀렸어요. 다시 로그인한 뒤 보내 주세요.',
  invalid: '내용을 적어 주세요 (2000자까지).',
  tooMany: '잠시 뒤 다시 보내 주세요.',
  error: '보내지 못했어요. 잠시 뒤 다시 해 주세요.',
}

/* 베타 의견 보내기 — 블록체인 지식 화면 오른쪽 위, 로그인 버튼 옆.
   종류 하나 + 내용만 받는다. 지금 보는 화면 주소와 고른 체인이 같이 간다 (다시 보기 위해).
   로그인한 회원만 보낼 수 있고 계정이 함께 남는다 (12/12). compact 는 모바일 헤더용 아이콘 버튼 */
export function FeedbackButton({ compact = false }: { compact?: boolean }) {
  useAuthTick()
  const pathname = usePathname()
  const chainId = useActiveChainId()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const signedIn = mounted && !!getAccessToken()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<FeedbackKind | null>(null)
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | keyof typeof FAILURE>('idle')

  const close = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setKind(null)
      setMessage('')
      setWebsite('')
      setStatus('idle')
    }
  }

  const submit = async () => {
    if (!kind || !message.trim()) return
    setStatus('sending')
    setStatus(await sendFeedback({ kind, message, chainId, website }))
  }

  const ready = !!kind && !!message.trim() && status !== 'sending'

  const triggerClass = compact
    ? 'inline-flex h-9 w-9 items-center justify-center border border-[var(--editorial-line)] text-[var(--editorial-strong)] hover:border-[var(--editorial-accent)]'
    : 'inline-flex h-9 items-center gap-1.5 border border-[var(--editorial-line)] px-3 text-sm text-[var(--editorial-strong)] hover:border-[var(--editorial-accent)]'
  const triggerLabel = (
    <>
      <MessageSquarePlus size={15} aria-hidden />
      {!compact && (
        <>
          의견 보내기
          <span className="bg-[var(--editorial-accent)] px-1 text-[10px] font-semibold leading-4 tracking-wide text-[var(--editorial-on-accent)]">
            BETA
          </span>
        </>
      )}
    </>
  )

  // 로그인한 회원만 보낸다 — 로그인 전에는 버튼이 로그인으로 보낸다 (돌아오면 같은 화면)
  if (!signedIn)
    return (
      <Link
        href={loginHref(currentPagePath() ?? pathname)}
        aria-label={compact ? '로그인하고 의견 보내기 (베타)' : undefined}
        title="로그인하면 의견을 보낼 수 있어요"
        className={triggerClass}
      >
        {triggerLabel}
      </Link>
    )

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={compact ? '의견 보내기 (베타)' : undefined}
        className={triggerClass}
      >
        {triggerLabel}
      </button>
      <Dialog open={open} onOpenChange={close}>
        {/* editorial-root 는 화면 높이만큼 최소 높이를 잡는다 — 창에서는 풀어야 내용 높이로 줄어든다 */}
        <DialogContent className="editorial-root !min-h-0 rounded-none border-[var(--editorial-line)] bg-[var(--editorial-paper)] text-[var(--editorial-ink)] sm:max-w-[520px]">
          <DialogTitle className="text-[18px] font-semibold text-[var(--editorial-strong)]">
            체이너리에 의견 보내기
          </DialogTitle>
          <DialogDescription className="text-sm leading-6 text-[var(--editorial-muted)]">
            베타 기간이라 작은 것도 큰 도움이 돼요. 안 되는 것, 틀린 내용, 있었으면 하는 것 무엇이든 알려 주세요.
          </DialogDescription>
          {status === 'sent' ? (
            <div className="space-y-4">
              <p role="status" className="text-[15px] text-[var(--editorial-strong)]">
                고마워요! 의견을 잘 받았어요.
              </p>
              <div className="flex justify-end">
                <button type="button" onClick={() => close(false)} className={`${chip} ${chipOff}`}>
                  닫기
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (ready) void submit()
              }}
              className="space-y-4"
            >
              <fieldset>
                <legend className="text-xs text-[var(--editorial-muted)]">어떤 의견인가요?</legend>
                <div role="radiogroup" aria-label="의견 종류" className="mt-2 grid grid-cols-2 gap-2">
                  {FEEDBACK_KINDS.map((item) => {
                    const on = kind === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        title={item.hint}
                        onClick={() => setKind(item.id)}
                        className={`${chip} ${on ? chipOn : chipOff}`}
                      >
                        <span aria-hidden>{item.emoji}</span>
                        {item.label}
                      </button>
                    )
                  })}
                </div>
              </fieldset>
              <label className="block">
                <span className="text-xs text-[var(--editorial-muted)]">내용</span>
                <textarea
                  value={message}
                  maxLength={MAX_FEEDBACK}
                  rows={5}
                  onChange={(e) => {
                    setMessage(e.target.value)
                    if (status !== 'idle' && status !== 'sending') setStatus('idle')
                  }}
                  placeholder={
                    kind ? FEEDBACK_KINDS.find((item) => item.id === kind)?.hint : '무엇이든 편하게 적어 주세요'
                  }
                  className="mt-2 w-full resize-y border border-[var(--editorial-line)] bg-transparent p-3 text-sm leading-6 text-[var(--editorial-ink)] placeholder:text-[var(--editorial-muted)] focus:border-[var(--editorial-accent)] focus:outline-none"
                />
                <span className="block text-right text-xs tabular-nums text-[var(--editorial-muted)]">
                  {message.length}/{MAX_FEEDBACK}
                </span>
              </label>
              {/* 사람에게는 안 보이는 칸 — 자동으로 모든 칸을 채우는 스팸 봇만 채운다 */}
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className="absolute -left-[9999px] h-px w-px opacity-0"
              />
              <p className="text-xs leading-5 text-[var(--editorial-muted)]">
                지금 보고 있는 화면 주소가 같이 전달돼요.{' '}
                로그인한 계정으로 보내져요.
              </p>
              {(status === 'signedOut' || status === 'invalid' || status === 'tooMany' || status === 'error') && (
                <p role="alert" className="text-sm text-[var(--editorial-accent)]">
                  {FAILURE[status]}
                </p>
              )}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!ready}
                  className="inline-flex h-10 items-center bg-[var(--editorial-strong)] px-4 text-sm font-medium text-[var(--editorial-paper)] disabled:opacity-30"
                >
                  {status === 'sending' ? '보내는 중…' : '보내기'}
                </button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
