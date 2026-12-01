-- ════════════════════════════════════════════════════════════════
-- Chainery 채용 — 로그인 계정에 별표 · 조건 저장 (2026-12-01)
-- 11/18 회의: "필터 로그인하면 저장하는 거나 별 하는 거". 로그인 전에는 브라우저(localStorage)에만 있던 것을
--             계정으로 옮긴다. 처음 로그인할 때 브라우저에 있던 별표는 계정 별표와 합치고, 조건은 계정에 없을 때만 올린다.
-- 원칙: 추가 전용. 기존 테이블·컬럼은 바꾸지 않는다. 테이블이 없으면 GET/PUT /api/me/career-prefs 만 500 이 되고
--       화면은 브라우저 저장으로 계속 동작한다.
-- 적용: 수동(DBeaver/psql). 공유 DB 적용 전 팀 승인 필요. 되돌리기: chainery-career-prefs-2026-12-01.rollback.sql
-- ════════════════════════════════════════════════════════════════
BEGIN;

CREATE TABLE IF NOT EXISTS core.user_career_pref (
  user_id          UUID PRIMARY KEY REFERENCES core.app_user(id) ON DELETE CASCADE,
  -- 별표한 공고 id (public/cryptopedia/careers*.json 의 id). 공고가 사라져도 남겨 두고 화면에서 거른다
  starred_job_ids  TEXT[] NOT NULL DEFAULT '{}',
  -- 채용 목록 왼쪽에서 마지막으로 고른 조건 (roles · skills · workModes · minSalary · experience). NULL = 고르지 않음
  search_profile   JSONB,
  -- 마이 페이지(/my)의 기본 조건. 있으면 채용 목록이 이 조건으로 열린다. NULL = 없음
  default_profile  JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_ucp_starred_size CHECK (cardinality(starred_job_ids) <= 1000),
  CONSTRAINT ck_ucp_search_profile CHECK (search_profile IS NULL OR jsonb_typeof(search_profile) = 'object'),
  CONSTRAINT ck_ucp_default_profile CHECK (default_profile IS NULL OR jsonb_typeof(default_profile) = 'object')
);

COMMENT ON TABLE core.user_career_pref IS
  '채용 화면의 회원별 저장값 — 별표 공고, 채용 목록 조건, 마이 페이지 기본 조건 (2026-12-01)';

COMMIT;
