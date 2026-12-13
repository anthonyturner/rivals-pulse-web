BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL lock_timeout = '500ms';
SELECT jsonb_build_object(
 'audit925_catalog',true,'observed_at',clock_timestamp(),
 'statement_stats_info',(SELECT to_jsonb(i) FROM extensions.pg_stat_statements_info i),
 'indexes',(SELECT jsonb_agg(to_jsonb(i)) FROM (SELECT schemaname,tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename IN('tracked_matches','tracked_match_recorders','players','participants') ORDER BY tablename,indexname)i),
 'scheduled_jobs',(SELECT jsonb_agg(jsonb_build_object('jobname',j.jobname,'schedule',j.schedule,'active',j.active,'command_md5',md5(j.command))) FROM cron.job j),
 'cron_24h',(SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT j.jobname,d.status,count(*) AS runs,min(d.start_time) AS first_start,max(d.end_time) AS last_end,round(avg(extract(epoch FROM(d.end_time-d.start_time))*1000)::numeric,3) AS mean_duration_ms,round(max(extract(epoch FROM(d.end_time-d.start_time))*1000)::numeric,3) AS max_duration_ms,round(percentile_cont(0.5) within group(order by extract(epoch FROM(d.end_time-d.start_time))*1000)::numeric,3) AS p50_duration_ms,round(percentile_cont(0.95) within group(order by extract(epoch FROM(d.end_time-d.start_time))*1000)::numeric,3) AS p95_duration_ms FROM cron.job_run_details d JOIN cron.job j USING(jobid) WHERE d.start_time>=now()-interval '24 hours' GROUP BY j.jobname,d.status ORDER BY j.jobname,d.status)s)
) AS snapshot;
ROLLBACK;