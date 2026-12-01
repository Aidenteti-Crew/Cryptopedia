-- 되돌리기: chainery-career-prefs-2026-12-01.sql
-- 회원이 계정에 저장한 별표 · 채용 조건이 함께 지워진다. 화면은 브라우저 저장으로 돌아간다.
BEGIN;

DROP TABLE IF EXISTS core.user_career_pref;

COMMIT;
