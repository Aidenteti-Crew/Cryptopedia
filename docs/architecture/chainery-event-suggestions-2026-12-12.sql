-- ════════════════════════════════════════════════════════════════
-- Chainery 행사 — 회원의 행사 제안 (2026-12-12)
-- 로그인한 회원이 행사 링크 하나만 보낸다. 관리자(/admin/events)가 링크를 열어 제목 · 일시 · 장소 · 체인을 채워
-- 승인하면 content.chain_event 에 PUBLISHED 로 들어가 달력에 보이고, 거부하면 제안 행이 지워진다.
-- 링크는 서버가 열지 않는다 (관리자가 브라우저로 연다) — 서버가 회원이 준 주소로 요청을 보내지 않게.
-- 원칙: 추가 전용. 기존 테이블·컬럼은 바꾸지 않는다.
-- 적용: 수동(psql). 되돌리기: chainery-event-suggestions-2026-12-12.rollback.sql
-- ════════════════════════════════════════════════════════════════
BEGIN;

CREATE TABLE IF NOT EXISTS content.event_suggestion (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  url           VARCHAR(1000) NOT NULL,
  -- 제안한 회원. 탈퇴하면 제안은 남기고 연결만 끊는다
  suggested_by  UUID REFERENCES core.app_user(id) ON DELETE SET NULL,
  -- PENDING: 관리자 확인 전 · APPROVED: 행사로 올림(event_key). 거부는 행을 지운다
  status        VARCHAR(10) NOT NULL DEFAULT 'PENDING',
  event_key     VARCHAR(300),
  reviewed_by   UUID REFERENCES core.app_user(id) ON DELETE SET NULL,
  reviewed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_evs_status CHECK (status IN ('PENDING', 'APPROVED')),
  CONSTRAINT ck_evs_url CHECK (url ~ '^https?://'),
  CONSTRAINT ck_evs_approved CHECK (status <> 'APPROVED' OR event_key IS NOT NULL)
);

-- 같은 링크는 확인 전 제안이 하나만
CREATE UNIQUE INDEX IF NOT EXISTS uq_evs_pending_url
  ON content.event_suggestion (url) WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_evs_pending
  ON content.event_suggestion (created_at) WHERE status = 'PENDING';

COMMENT ON TABLE content.event_suggestion IS
  '회원이 링크로 제안한 행사 — 관리자 승인 시 chain_event 로, 거부 시 삭제 (2026-12-12)';

COMMIT;
