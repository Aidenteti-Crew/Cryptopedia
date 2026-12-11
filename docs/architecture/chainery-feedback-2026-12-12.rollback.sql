-- 되돌리기: chainery-feedback-2026-12-12.sql
-- 받은 베타 의견이 모두 지워진다.
BEGIN;

DROP TABLE IF EXISTS core.beta_feedback;

COMMIT;
