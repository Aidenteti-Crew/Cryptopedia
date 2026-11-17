import type { Metadata } from 'next'

import { MyPage } from '@/components/cherry/editorial/my-page'

export const metadata: Metadata = {
  title: '내 정보',
  description: '채용 기본 조건을 저장해 두면 채용 목록이 바로 맞춰져요.',
}

export default function Page() {
  return <MyPage />
}
