import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { CareerAdminPage } from '@/components/cherry/editorial/career-admin-page'
import { canEditCareers, readCrawledCareers, readManualCareers } from '@/lib/careers-store'

export const metadata: Metadata = {
  title: '채용 어드민',
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/* 채용 어드민 — 로컬 개발 서버에서만 열린다 (배포에서는 404).
   공고 직접 등록 · 수정 · 삭제, 수집 공고 고정 · 숨기기. 저장하면 careers-manual.json 이 바뀌고, 커밋해야 배포에 반영된다 */
export default function Page() {
  if (!canEditCareers()) notFound()
  const crawled = readCrawledCareers().items.map(
    ({ id, title, company, postedAt, source, closesAt }) => ({
      id,
      title,
      company,
      postedAt,
      source,
      closesAt,
    })
  )
  return <CareerAdminPage initial={readManualCareers()} crawled={crawled} />
}
