'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Plus } from 'lucide-react'

import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { getAccessToken, useAuthTick } from '@/lib/auth'
import { SUGGEST_MESSAGES, isSuggestableUrl, suggestEvent } from '@/lib/event-suggestions'
import { loginHref } from '@/lib/session'

/* 행사 제안 — 행사 페이지 링크 하나만 받는다. 로그인한 회원만 보낼 수 있고, 로그인 전에는 로그인으로 보낸다.
   운영자가 확인해서 승인하면 달력에 올라가고, 거부하면 지워진다. */
export function EventSuggestButton() {
  useAuthTick()
  // 서버 렌더와 첫 화면은 로그인 전 모양으로 — 토큰은 화면이 뜬 뒤 읽는다 (hydration 이 어긋나지 않게)
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const signedIn = mounted && !!getAccessToken()
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState('')
  const [status, setStatus] = useState<{ kind: 'idle' | 'sending' | 'sent' } | { kind: 'failed'; message: string }>({
    kind: 'idle',
  })

  const button =
    'inline-flex h-9 items-center gap-1.5 border border-[var(--editorial-line)] px-3 text-sm text-[var(--editorial-strong)] hover:border-[var(--editorial-accent)]'

  if (!signedIn)
    return (
      <Link href={loginHref('/events')} className={button} title="로그인하면 행사를 제안할 수 있어요">
        <Plus size={15} aria-hidden />
        행사 제안하기
      </Link>
    )

  const close = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setUrl('')
      setStatus({ kind: 'idle' })
    }
  }

  const submit = async () => {
    setStatus({ kind: 'sending' })
    const result = await suggestEvent(url)
    setStatus(result.ok ? { kind: 'sent' } : { kind: 'failed', message: SUGGEST_MESSAGES[result.reason] })
  }

  const valid = isSuggestableUrl(url)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={button}>
        <Plus size={15} aria-hidden />
        행사 제안하기
      </button>
      <Dialog open={open} onOpenChange={close}>
        {/* editorial-root 는 화면 높이만큼 최소 높이를 잡는다 — 창에서는 풀어야 내용 높이로 줄어든다 */}
        <DialogContent className="editorial-root editorial-dark !min-h-0 rounded-none border-[var(--editorial-line)] bg-[#1b1326] text-[#f3eefb] sm:max-w-[480px]">
          <DialogTitle className="text-[18px] font-semibold text-[var(--editorial-strong)]">행사 제안하기</DialogTitle>
          <DialogDescription className="text-sm leading-6 text-[var(--editorial-muted)]">
            달력에 없는 행사의 페이지 링크(Luma, 이벤터스, 공식 사이트 등)를 보내 주세요. 운영자가 확인한 뒤 달력에
            올려요.
          </DialogDescription>
          {status.kind === 'sent' ? (
            <div className="space-y-4">
              <p role="status" className="text-[15px] text-[var(--editorial-strong)]">
                제안을 받았어요. 확인되면 달력에 올라가요.
              </p>
              <div className="flex justify-end">
                <button type="button" onClick={() => close(false)} className={button}>
                  닫기
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (valid && status.kind !== 'sending') void submit()
              }}
              className="space-y-3"
            >
              <label className="block">
                <span className="text-xs text-[var(--editorial-muted)]">행사 링크</span>
                <input
                  type="url"
                  inputMode="url"
                  autoFocus
                  required
                  maxLength={1000}
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value)
                    if (status.kind === 'failed') setStatus({ kind: 'idle' })
                  }}
                  placeholder="https://luma.com/..."
                  className="mt-2 h-11 w-full border border-[var(--editorial-line)] bg-transparent px-3 text-sm text-[var(--editorial-ink)] placeholder:text-[var(--editorial-muted)] focus:border-[var(--editorial-accent)] focus:outline-none"
                />
              </label>
              {status.kind === 'failed' && (
                <p role="alert" className="text-sm text-[var(--editorial-accent)]">
                  {status.message}
                </p>
              )}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!valid || status.kind === 'sending'}
                  className="inline-flex h-10 items-center bg-[var(--editorial-accent)] px-4 text-sm font-medium text-[var(--editorial-on-accent)] disabled:opacity-40"
                >
                  {status.kind === 'sending' ? '보내는 중…' : '제안 보내기'}
                </button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
