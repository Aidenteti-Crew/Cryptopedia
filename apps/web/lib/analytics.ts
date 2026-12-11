/* GA4 맞춤 이벤트 — layout.tsx 가 심어 둔 gtag 로 보낸다.
   gtag 가 없으면(로컬·광고 차단·서버 렌더) 아무 일도 하지 않는다.
   이메일·지갑 주소 같은 개인정보는 절대 넣지 않는다: id 와 분류 값만. */

type AnalyticsEvents = {
  login: { method: 'google' }
  nav_click: {
    nav_area: 'home_header' | 'home_mobile' | 'sidebar' | 'mobile_menu'
    /** 상위 카테고리 id (예: knowledge, careers) */
    nav_group: string
    /** 누른 항목 id·경로 — 상위 카테고리 자체를 눌렀으면 nav_group 과 같다 */
    nav_item: string
  }
  select_chain: { chain_id: string }
  event_bookmark: { event_id: string; action: 'add' | 'remove' }
  event_register_click: { event_id: string; chain?: string; link_host?: string }
  career_star: { career_id: string; action: 'add' | 'remove' }
  builder_test_complete: { result_type: string }
  learn_step_complete: { step_id: string; chain_id: string }
  /** 화면이 바뀔 때마다 — content_group 은 GA 기본 측정기준 "콘텐츠 그룹"으로 잡힌다 */
  section_view: { content_group: string; page_path: string }
}

declare global {
  interface Window {
    gtag?: (command: 'event', name: string, params?: Record<string, unknown>) => void
  }
}

export function track<K extends keyof AnalyticsEvents>(name: K, params: AnalyticsEvents[K]): void {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return
  try {
    window.gtag('event', name, params)
  } catch {
    // 분석 실패가 화면 동작을 막지 않게
  }
}
