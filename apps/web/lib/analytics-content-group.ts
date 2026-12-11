/* GA4 콘텐츠 그룹 — 화면마다 "어느 카테고리에 들어갔는지".
   section_view 이벤트의 content_group 값으로 보낸다 (SectionViewTracker).
   GA → 보고서 → 이벤트 → section_view, 측정기준 "콘텐츠 그룹"으로 카테고리별 합계를 본다. */

export function contentGroupOf(path: string): string {
  if (path === '/') return '홈'
  if (/^\/careers(\/|$)/.test(path)) return '채용'
  if (/^\/(events|knowledge\/events)(\/|$)/.test(path)) return '행사·이벤트'
  if (/^\/(my|my-path|account|login)(\/|$)/.test(path)) return '내 정보·로그인'
  if (/^\/(admin|start|demo-hanbit|template)(\/|$)/.test(path)) return '기타'
  return '블록체인 지식'
}
