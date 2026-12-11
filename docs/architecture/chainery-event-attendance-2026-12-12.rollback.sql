-- 되돌리기: chainery-event-attendance-2026-12-12.sql
-- 회원이 남긴 참석 체크와 후기가 함께 지워진다. 행사 화면은 참석 칸 없이 그대로 동작한다.
BEGIN;

DROP TABLE IF EXISTS core.user_event_attendance;

COMMIT;
