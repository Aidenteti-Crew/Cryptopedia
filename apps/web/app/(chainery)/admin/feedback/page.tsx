import type { Metadata } from 'next'

import { FeedbackAdminPage } from '@/components/cherry/editorial/feedback-admin-page'

export const metadata: Metadata = {
  title: '베타 의견',
  robots: { index: false, follow: false },
}

/* 블록체인 지식 화면 '의견 보내기'로 받은 의견 — 관리자 확인은 API(ADMIN 역할)가 한다 */
export default function Page() {
  return <FeedbackAdminPage />
}
