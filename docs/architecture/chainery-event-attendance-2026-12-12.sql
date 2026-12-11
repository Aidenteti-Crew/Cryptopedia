-- ════════════════════════════════════════════════════════════════
-- Chainery 행사 — 참석 체크 · 후기 (2026-12-12)
-- 로그인한 회원이 이미 시작한 행사에 "참석했어요"를 남기고, 짧은 후기를 쓴다.
-- 후기 = 전체 느낌 3단계(필수) + 좋았던 점 · 아쉬웠던 점(선택지) + 한 줄 후기(선택, 200자) + 공개/나만 보기.
-- 공개 범위: 좋았던 점은 공개 후기만 모아 보여 주고, 한 줄 후기는 공개일 때만 이름 없이 보인다.
--           아쉬웠던 점은 공개여도 화면에 내보내지 않는다 (운영 참고용).
-- 원칙: 추가 전용. 기존 테이블·컬럼은 바꾸지 않는다. 테이블이 없으면 /api/me/event-attendance 와
--       /api/events/:id/reviews 만 실패하고 행사 화면은 그대로 동작한다 (참석 칸만 숨는다).
-- 적용: 수동(psql). 되돌리기: chainery-event-attendance-2026-12-12.rollback.sql
-- ════════════════════════════════════════════════════════════════
BEGIN;

CREATE TABLE IF NOT EXISTS core.user_event_attendance (
  user_id      UUID NOT NULL REFERENCES core.app_user(id) ON DELETE CASCADE,
  -- 행사 id = API 가 내보내는 EventEntry.id (content.chain_event.event_key)
  event_id     VARCHAR(300) NOT NULL,
  -- 후기 — 참석만 체크하고 후기를 안 쓰면 feeling 이 NULL
  feeling      VARCHAR(10),
  good_points  TEXT[] NOT NULL DEFAULT '{}',
  bad_points   TEXT[] NOT NULL DEFAULT '{}',
  comment      TEXT,
  visibility   VARCHAR(10) NOT NULL DEFAULT 'PUBLIC',
  reviewed_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id),
  CONSTRAINT ck_uea_feeling CHECK (feeling IS NULL OR feeling IN ('MEH', 'GOOD', 'GREAT')),
  CONSTRAINT ck_uea_visibility CHECK (visibility IN ('PUBLIC', 'PRIVATE')),
  CONSTRAINT ck_uea_comment CHECK (comment IS NULL OR char_length(comment) BETWEEN 1 AND 200),
  CONSTRAINT ck_uea_points CHECK (cardinality(good_points) <= 10 AND cardinality(bad_points) <= 10),
  -- 선택지·한 줄 후기는 전체 느낌을 고른 후기에만
  CONSTRAINT ck_uea_review CHECK (
    feeling IS NOT NULL OR (cardinality(good_points) = 0 AND cardinality(bad_points) = 0 AND comment IS NULL)
  )
);

-- 행사 상세의 공개 후기 모음
CREATE INDEX IF NOT EXISTS idx_uea_event_public
  ON core.user_event_attendance (event_id)
  WHERE visibility = 'PUBLIC' AND feeling IS NOT NULL;

COMMENT ON TABLE core.user_event_attendance IS
  '행사 참석 체크와 후기 — 전체 느낌 3단계, 좋았던/아쉬웠던 점 선택지, 한 줄 후기, 공개/나만 보기 (2026-12-12)';

COMMIT;
