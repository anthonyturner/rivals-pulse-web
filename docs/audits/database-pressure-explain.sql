begin read only;
set local statement_timeout='5s';
set local lock_timeout='500ms';
explain (format json)
select tm.match_uid, tm.played_at, tm.recorded_at, tm.raw_payload, tm.performance
from public.tracked_match_recorders r
join public.tracked_matches tm on tm.id=r.tracked_match_id
where r.recorded_by='audit-synthetic-nonexistent-recorder'
and (null::timestamptz is null or tm.recorded_at > null::timestamptz)
order by tm.recorded_at desc limit 500;
explain (format json)
with own_lines as (
 select tm.match_uid,tm.played_at,tm.performance as line,0 as source
 from public.tracked_matches tm
 where tm.provider='gep' and tm.performance->>'player_uid'='audit-synthetic-nonexistent-uid'
 order by tm.played_at desc nulls last limit 500
), listed as (
 select tm.match_uid,tm.played_at,entry as line,1 as source
 from public.tracked_matches tm
 cross join lateral jsonb_array_elements(case when jsonb_typeof(tm.raw_payload->'match_players')='array' then tm.raw_payload->'match_players' else '[]'::jsonb end) entry
 where tm.provider='gep'
 and (tm.raw_payload @> jsonb_build_object('match_players',jsonb_build_array(jsonb_build_object('player_uid','audit-synthetic-nonexistent-uid'::text))))
 and entry->'player_uid'=to_jsonb('audit-synthetic-nonexistent-uid'::text)
), best as (
 select distinct on (match_uid) match_uid,played_at,line
 from (select * from own_lines union all select * from listed) every_line
 order by match_uid,source,played_at desc nulls last
)
select coalesce(jsonb_agg(jsonb_build_object('matchUid',picked.match_uid,'kills',picked.line->'kills','deaths',picked.line->'deaths','assists',picked.line->'assists') order by picked.played_at desc nulls last),'[]'::jsonb)
from (select * from best order by played_at desc nulls last limit 500) picked;
rollback;
