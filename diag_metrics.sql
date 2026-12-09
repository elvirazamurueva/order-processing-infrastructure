\pset pager off
SELECT event_type, count(*) AS cnt, min(created_at) AS first, max(created_at) AS last
FROM behavior_metrics
GROUP BY event_type
ORDER BY cnt DESC;

\echo '--- cursor_track points ---'
SELECT id, page, session_id, x, y, created_at
FROM behavior_metrics
WHERE event_type = 'cursor_track'
ORDER BY created_at DESC
LIMIT 20;
