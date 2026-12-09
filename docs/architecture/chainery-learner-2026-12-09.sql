-- ════════════════════════════════════════════════════════════════
-- Chainery 학습 — 로그인 계정에 학습 기록 저장 (2026-12-09)
-- 로그인 전에는 브라우저(localStorage cryptopedia-learner:v1)에만 있던 학습 기록을 계정으로 옮긴다.
-- 학습 기록 = 역할 · 해본 것 · 개념 진도 · 맞춤 경로 목록 · 케이스 실습 체크. 웹 lib/learner/store.ts 의
-- LearnerState 를 그대로 JSON 한 칸에 둔다 — 화면이 이 모양으로 읽고 쓰므로 표로 쪼개지 않는다.
-- 처음 로그인할 때 브라우저 기록을 계정 기록과 합친다(웹 lib/learner/merge.ts).
-- 원칙: 추가 전용. 기존 테이블·컬럼은 바꾸지 않는다. 테이블이 없으면 GET/PUT /api/me/learner 만 500 이 되고
--       화면은 브라우저 저장으로 계속 동작한다.
-- 적용: 수동(psql). 되돌리기: chainery-learner-2026-12-09.rollback.sql
-- ════════════════════════════════════════════════════════════════
BEGIN;

CREATE TABLE IF NOT EXISTS core.user_learner (
  user_id     UUID PRIMARY KEY REFERENCES core.app_user(id) ON DELETE CASCADE,
  -- LearnerState (version · profile · progress · paths · activePathId · ui · studies)
  state       JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_ul_state_object CHECK (jsonb_typeof(state) = 'object'),
  -- 비정상적으로 큰 기록을 막는다 (API 도 같은 상한을 검사한다)
  CONSTRAINT ck_ul_state_size CHECK (pg_column_size(state) <= 1048576)
);

COMMENT ON TABLE core.user_learner IS
  '학습 화면의 회원별 기록 — 역할, 해본 것, 개념 진도, 맞춤 경로, 케이스 실습 체크 (2026-12-09)';

COMMIT;
