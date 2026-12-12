BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL lock_timeout = '500ms';
/* upload_cleanup_observer */
SELECT jsonb_build_object('observed_at',clock_timestamp(),'statement_tracking',current_setting('pg_stat_statements.track',true),'function_tracking',current_setting('track_functions'),'log_lock_waits',current_setting('log_lock_waits'),'deadlock_timeout',current_setting('deadlock_timeout')) AS snapshot;
ROLLBACK;