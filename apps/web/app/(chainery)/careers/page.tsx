import type { Metadata } from 'next'

import { CareersPage } from '@/components/cherry/editorial/careers-page'
import { loadCareers } from '@/lib/careers-store'

export const metadata: Metadata = {
  title: 'Careers',
  description: '블록체인 업계 채용 공고를 모아 보고, 내 스킬에 맞는 공고를 찾아보세요.',
}

/* 공고 = 수집 공고(careers.json) + 어드민에서 직접 올린 공고(careers-manual.json), 숨긴 공고 제외.
   DB 가 정해지면 API 로 바꾼다 */
export default function Page() {
  const { data, pinned } = loadCareers()
  return <CareersPage data={data} pinned={pinned} />
}
