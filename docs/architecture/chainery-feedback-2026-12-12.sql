-- ════════════════════════════════════════════════════════════════
-- Chainery 베타 의견 (2026-12-12)
-- 블록체인 지식 화면 오른쪽 위 '의견 보내기'로 받은 버그 · 내용 오류 · 제안. 로그인한 회원만 보낸다
-- 보낸 회원을 남기고, IP · 이메일은 저장하지 않는다. 회원이 탈퇴하면 의견은 남기고 연결만 끊는다.
-- 관리자는 /admin/feedback 에서 보고 처리 완료로 표시하거나 지운다.
-- 원칙: 추가 전용. 적용: 수동(psql). 되돌리기: chainery-feedback-2026-12-12.rollback.sql
-- ════════════════════════════════════════════════════════════════
BEGIN;

CREATE TABLE IF NOT EXISTS core.beta_feedback (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- BUG: 안 되는 것 · CONTENT: 내용이 틀림 · IDEA: 이런 게 있으면 · OTHER
  kind        VARCHAR(10) NOT NULL,
  message     TEXT NOT NULL,
  -- 보낸 화면 주소(경로 + 쿼리)와 그때 고른 체인 — 재현용
  page_path   VARCHAR(500),
  chain_id    VARCHAR(50),
  user_id     UUID REFERENCES core.app_user(id) ON DELETE SET NULL,
  status      VARCHAR(10) NOT NULL DEFAULT 'NEW',
  handled_by  UUID REFERENCES core.app_user(id) ON DELETE SET NULL,
  handled_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_bf_kind CHECK (kind IN ('BUG', 'CONTENT', 'IDEA', 'OTHER')),
  CONSTRAINT ck_bf_status CHECK (status IN ('NEW', 'DONE')),
  CONSTRAINT ck_bf_message CHECK (char_length(message) BETWEEN 1 AND 2000)
);

CREATE INDEX IF NOT EXISTS idx_bf_status_created ON core.beta_feedback (status, created_at DESC);

COMMENT ON TABLE core.beta_feedback IS
  '베타 의견 — 지식 화면 의견 보내기. IP · 이메일은 저장하지 않는다 (2026-12-12)';

COMMIT;
