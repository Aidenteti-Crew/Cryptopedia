-- 되돌리기: chainery-event-suggestions-2026-12-12.sql
-- 확인 전 제안과 승인 기록이 지워진다. 승인해서 이미 달력에 올린 행사(content.chain_event)는 그대로 남는다.
BEGIN;

DROP TABLE IF EXISTS content.event_suggestion;

COMMIT;
