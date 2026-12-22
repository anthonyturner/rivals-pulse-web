BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL lock_timeout = '500ms';
/* upload_cleanup_observer */
WITH observed AS (
  SELECT clock_timestamp() AS at
), classified AS (
  SELECT s.*, CASE
    WHEN query !~* '^\s*(select|with)' THEN 'other_statement'
    WHEN query ILIKE '%purge_expired_participants%' THEN 'cleanup'
    WHEN query ILIKE '%claim_upload_slot%' THEN 'upload_slot'
    WHEN query ILIKE '%record_match_participants%' THEN 'participants_write'
    WHEN query ILIKE '%record_match_extras%' THEN 'extras_write'
    WHEN query ILIKE '%record_match_ability_uses%' THEN 'abilities_write'
    WHEN query ILIKE '%record_match_hero_timelines%' THEN 'timelines_write'
    WHEN query ILIKE '%tracked_matches%' THEN 'tracked_matches_reference'
    ELSE 'other_statement'
  END AS family
  FROM extensions.pg_stat_statements s
  WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
    AND position('upload_cleanup_observer' IN query) = 0
    AND position('audit925_' IN query) = 0
), statements AS (
  SELECT family, toplevel,
    md5(dbid::text || ':' || userid::text || ':' || queryid::text || ':' || toplevel::text) AS entry_key,
    stats_since, calls, total_exec_time AS total_exec_ms, rows,
    shared_blks_read, shared_blks_hit, temp_blks_written
  FROM classified WHERE family <> 'other_statement'
)
SELECT jsonb_build_object(
  'collector', 'upload_cleanup_observer',
  'observed_at', (SELECT at FROM observed),
  'postgres_version', current_setting('server_version'),
  'server_started_at', pg_postmaster_start_time(),
  'statement_tracking', current_setting('pg_stat_statements.track', true),
  'track_io_timing', current_setting('track_io_timing'),
  'statement_statistics', (SELECT to_jsonb(i) FROM extensions.pg_stat_statements_info i),
  'statements', (SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY family, entry_key), '[]'::jsonb) FROM statements s),
  'activity', (SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY backend_type, state, wait_event_type, wait_event), '[]'::jsonb)
    FROM (SELECT backend_type, state, wait_event_type, wait_event, count(*) AS connections
      FROM pg_stat_activity WHERE datname = current_database()
      GROUP BY backend_type, state, wait_event_type, wait_event) a),
  'cleanup_function', (SELECT jsonb_agg(jsonb_build_object('name', p.proname,
    'definition_md5', md5(pg_get_functiondef(p.oid))))
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN ('purge_expired_participants', 'freeze_hero_xp_carry_overs')),
  'purge_schedule', (SELECT jsonb_agg(jsonb_build_object('jobname', jobname, 'schedule', schedule,
    'active', active, 'command_md5', md5(command)))
    FROM cron.job WHERE command ILIKE '%purge_expired_participants%'),
  'cron_since_baseline', (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY jobname, status), '[]'::jsonb)
    FROM (SELECT j.jobname, d.status, count(*) AS runs,
      min(d.start_time) AS first_start, max(d.end_time) AS last_end,
      sum(extract(epoch FROM (d.end_time - d.start_time)) * 1000) AS total_duration_ms
      FROM cron.job_run_details d JOIN cron.job j USING (jobid)
      WHERE d.start_time >= timestamptz '2026-12-06T00:07:57.313081Z'
        AND d.start_time <= (SELECT at FROM observed)
      GROUP BY j.jobname, d.status) c)
) AS snapshot;
ROLLBACK;
