'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

import { track } from '@/lib/analytics'
import { contentGroupOf } from '@/lib/analytics-content-group'

/* 화면(경로)이 바뀔 때마다 section_view 를 한 번 보낸다 — 어느 카테고리에 들어갔는지 세려고.
   GA 의 자동 page_view 에는 콘텐츠 그룹이 붙지 않아서(gtag set/config 가 먹지 않음) 이벤트로 따로 보낸다.
   첫 화면에서는 gtag 스크립트가 아직 안 붙었을 수 있어 잠깐 기다렸다 보낸다. */
export function SectionViewTracker() {
  const pathname = usePathname()

  useEffect(() => {
    if (!pathname) return
    const send = () => track('section_view', { content_group: contentGroupOf(pathname), page_path: pathname })
    if (typeof window.gtag === 'function') {
      send()
      return
    }
    let tries = 0
    const timer = setInterval(() => {
      tries += 1
      if (typeof window.gtag === 'function') {
        clearInterval(timer)
        send()
      } else if (tries >= 50) {
        clearInterval(timer) // 5초 — 광고 차단 등으로 gtag 가 없으면 포기
      }
    }, 100)
    return () => clearInterval(timer)
  }, [pathname])

  return null
}
