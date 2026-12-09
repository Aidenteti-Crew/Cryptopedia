-- 되돌리기: chainery-learner-2026-12-09.sql
-- 회원이 계정에 저장한 학습 기록이 함께 지워진다. 화면은 브라우저 저장으로 돌아간다.
BEGIN;

DROP TABLE IF EXISTS core.user_learner;

COMMIT;
