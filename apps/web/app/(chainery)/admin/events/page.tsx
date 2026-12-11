import type { Metadata } from 'next'

import { EventSuggestionAdminPage } from '@/components/cherry/editorial/event-suggestion-admin-page'

export const metadata: Metadata = {
  title: '행사 제안 검토',
  robots: { index: false, follow: false },
}

/* 회원이 링크로 제안한 행사를 관리자가 승인(달력에 올림) · 거부(삭제)한다.
   배포에서도 열린다 — 관리자 확인은 API(ADMIN 역할)가 한다 */
export default function Page() {
  return <EventSuggestionAdminPage />
}
