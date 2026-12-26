BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL lock_timeout = '500ms';
/* audit925_followup */
WITH classified AS (
 SELECT *, CASE
  WHEN query !~* '^\s*(select|with)' THEN 'other_or_administrative_statement'
  WHEN query ILIKE '%purge_expired_participants%' THEN 'purge_expired_participants'
  WHEN query ILIKE '%read_player_scoreboard_lines%' THEN 'read_player_scoreboard_lines'
  WHEN query ILIKE '%read_own_tracked_matches%' THEN 'read_own_tracked_matches'
  WHEN query ILIKE '%record_match_participants%' THEN 'record_match_participants'
  WHEN query ILIKE '%record_match_extras%' THEN 'record_match_extras'
  WHEN query ILIKE '%record_match_hero_timelines%' THEN 'record_match_hero_timelines'
  WHEN query ILIKE '%record_match_ability_uses%' THEN 'record_match_ability_uses'
  WHEN query ILIKE '%read_hero_pairs%' THEN 'read_hero_pairs'
  WHEN query ILIKE '%read_hero_stats%' THEN 'read_hero_stats'
  WHEN query ILIKE '%read_hero_matchups%' THEN 'read_hero_matchups'
  WHEN query ILIKE '%read_hero_specialists%' THEN 'read_hero_specialists'
  WHEN query ILIKE '%read_community%' THEN 'other_read_community_function'
  WHEN query ILIKE '%freeze_%' THEN 'freeze_function_reference'
  WHEN query ILIKE '%rebuild_%' OR query ILIKE '%recompute_%' THEN 'rebuild_or_recompute_reference'
  WHEN query ILIKE '%take_%' AND query ILIKE '%call%' THEN 'rate_slot_function_reference'
  WHEN query ILIKE '%tracked_matches%' THEN 'tracked_matches_table_reference'
  WHEN query ILIKE '%participants%' THEN 'participants_table_reference'
  ELSE 'other_statement' END AS family
 FROM extensions.pg_stat_statements
 WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database())
 AND position('audit925_' IN query)=0
), grouped AS (
 SELECT family,toplevel,count(*) AS statement_shapes,sum(calls) AS calls,
 round(sum(total_exec_time)::numeric,3) AS total_exec_ms,
 round((sum(total_exec_time)/nullif(sum(calls),0))::numeric,3) AS weighted_mean_exec_ms,
 round(max(max_exec_time)::numeric,3) AS maximum_statement_exec_ms,
 sum(shared_blks_read) AS shared_blocks_read,sum(shared_blks_hit) AS shared_blocks_hit,
 sum(temp_blks_written) AS temp_blocks_written,min(stats_since) AS earliest_entry_since,max(stats_since) AS latest_entry_since
 FROM classified GROUP BY family,toplevel
)
SELECT jsonb_build_object(
 'audit925_snapshot',true,'observed_at',clock_timestamp(),'postgres_version',current_setting('server_version'),
 'server_started_at',pg_postmaster_start_time(),'pg_stat_statements_track',current_setting('pg_stat_statements.track',true),
 'track_io_timing',current_setting('track_io_timing'),
 'database', (SELECT to_jsonb(d) FROM (SELECT stats_reset,numbackends,xact_commit,xact_rollback,blks_read,blks_hit,temp_files,temp_bytes,deadlocks FROM pg_stat_database WHERE datname=current_database())d),
 'extensions',(SELECT jsonb_agg(jsonb_build_object('name',e.extname,'version',e.extversion,'schema',n.nspname)) FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname IN('pg_stat_statements','pg_cron')),
 'function_families',(SELECT jsonb_agg(to_jsonb(g) ORDER BY g.total_exec_ms DESC) FROM grouped g),
 'tables',(SELECT jsonb_agg(to_jsonb(t)) FROM (SELECT schemaname,relname,n_live_tup,n_dead_tup,seq_scan,seq_tup_read,idx_scan,last_analyze,last_autoanalyze FROM pg_stat_user_tables WHERE relname IN('tracked_matches','tracked_match_recorders','participants','participant_upload_log','link_attempt_log','participant_hero_figures','participant_hero_ability_uses','match_hero_kills','match_hero_timelines','hero_aggregates','hero_pair_aggregates','hero_xp_carry_overs') ORDER BY relname)t),
 'connections',(SELECT jsonb_agg(to_jsonb(a)) FROM (SELECT backend_type,state,wait_event_type,count(*) AS count FROM pg_stat_activity WHERE datname=current_database() GROUP BY backend_type,state,wait_event_type ORDER BY backend_type,state)a),
 'deployed_functions',(SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,'name',p.proname,'arguments',pg_get_function_identity_arguments(p.oid),'definition_md5',md5(pg_get_functiondef(p.oid)),'direct_advisory_lock',position('pg_advisory' IN p.prosrc)>0)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN('purge_expired_participants','freeze_hero_xp_carry_overs','read_player_scoreboard_lines','read_own_tracked_matches','record_match_participants','record_match_extras','record_match_hero_timelines','record_match_ability_uses','read_hero_pairs','read_hero_stats','read_hero_specialists')),
 'additional_named_calls',(SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT 'claim_upload_slot' AS family,toplevel,sum(calls) AS calls,round(sum(total_exec_time)::numeric,3) AS total_exec_ms,round((sum(total_exec_time)/nullif(sum(calls),0))::numeric,3) AS weighted_mean_exec_ms FROM extensions.pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND query ILIKE '%claim_upload_slot%' AND query ~* '^\s*(select|with)' GROUP BY toplevel)x),
 'nonselect_breakdown',(SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT CASE WHEN ltrim(query) ILIKE 'insert%' THEN 'insert' WHEN ltrim(query) ILIKE 'update%' THEN 'update' WHEN ltrim(query) ILIKE 'delete%' THEN 'delete' WHEN ltrim(query) ILIKE 'create%' THEN 'create' WHEN ltrim(query) ILIKE 'alter%' THEN 'alter' WHEN ltrim(query) ILIKE 'do %' OR ltrim(query) ILIKE 'do$%' THEN 'do_block' WHEN ltrim(query) ILIKE 'commit%' THEN 'commit' WHEN ltrim(query) ILIKE 'begin%' THEN 'begin' WHEN ltrim(query) ILIKE 'set%' THEN 'set' ELSE 'other_nonselect' END AS command_family,sum(calls) AS calls,round(sum(total_exec_time)::numeric,3) AS total_exec_ms FROM extensions.pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND query !~* '^\s*(select|with)' GROUP BY 1)x), 'statistics_info_available',to_regclass('extensions.pg_stat_statements_info') IS NOT NULL,
 'migration_versions',(SELECT jsonb_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations WHERE version>='20261101000000')
) AS snapshot;
ROLLBACK;