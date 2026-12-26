-- Dated buckets still use community_tab_bucket_shown, including its sample floor.
-- The non-dated buckets keep the same recorder count and share controls.
create function public.community_non_dated_bucket_shown(
  p_matches integer,
  p_recorders integer,
  p_top_recorder_matches integer
) returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_matches >= 1
     and p_recorders >= public.insights_min_recorders()
     and p_top_recorder_matches::bigint * 100 <= p_matches::bigint * public.insights_max_recorder_share_percent()
$$;

revoke execute on function public.community_non_dated_bucket_shown(integer, integer, integer) from public, anon, authenticated;
grant execute on function public.community_non_dated_bucket_shown(integer, integer, integer) to service_role;

create or replace function public.read_community_matches() returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'half_seasons', coalesce((
      select jsonb_agg(jsonb_build_object('half_season', h.half_season, 'starts_at', h.starts_at)
                       order by h.half_season)
      from public.half_seasons h
    ), '[]'::jsonb),
    'modes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'half_season', a.half_season,
               'play_mode_id', a.play_mode_id,
               'matches', a.matches,
               'duration_sum_seconds', a.duration_sum_seconds,
               'duration_n', a.duration_n)
             order by a.half_season, a.play_mode_id)
      from public.community_mode_aggregates a
      where public.community_non_dated_bucket_shown(a.matches, a.recorders, a.top_recorder_matches)
    ), '[]'::jsonb),
    'maps', coalesce((
      select jsonb_agg(jsonb_build_object(
               'half_season', a.half_season,
               'play_mode_id', a.play_mode_id,
               'map_name', a.map_name,
               'matches', a.matches,
               'decided_matches', a.decided_matches,
               'wins', a.wins)
             order by a.half_season, a.play_mode_id, a.map_name)
      from public.community_map_aggregates a
      where public.community_non_dated_bucket_shown(a.matches, a.recorders, a.top_recorder_matches)
    ), '[]'::jsonb),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
               'half_season', a.half_season,
               'day', a.day,
               'matches', a.matches)
             order by a.half_season, a.day)
      from public.community_day_aggregates a
      where public.community_tab_bucket_shown(a.matches, a.recorders, a.top_recorder_matches)
    ), '[]'::jsonb)
  )
$$;

-- Materialize sparse public evidence on the next ordinary open-season rebuild.
-- Frozen aggregates retain their previously stored evidence.
create or replace function public.hero_pair_min_matches() returns integer
language sql
immutable
set search_path = ''
as $$ select 1 $$;

create or replace function public.hero_matchup_min_matches() returns integer
language sql
immutable
set search_path = ''
as $$ select 1 $$;

-- Keep the 10-match floor and contributor check on ranked buckets.
create or replace function public.read_hero_pairs(
  p_play_mode_ids smallint[] default array[0, 1]::smallint[]
) returns table (
  half_season numeric,
  rank_bucket smallint,
  kind text,
  hero_id integer,
  other_hero_id integer,
  decided_matches integer,
  decided_lines integer,
  wins integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select x.half_season, x.rank_bucket, x.kind, x.hero_id, x.other_hero_id,
         sum(x.decided_matches)::integer,
         sum(x.decided_lines)::integer,
         sum(x.wins)::integer
  from public.hero_pair_aggregates x
  where x.play_mode_id = any (p_play_mode_ids)
    and (x.rank_bucket < 0
         or exists (
           select 1 from public.hero_pair_totals t
           where t.half_season = x.half_season
             and t.play_mode_id = x.play_mode_id
             and t.rank_bucket = x.rank_bucket
             and public.community_bucket_shown(t.matches, t.recorders, t.top_recorder_matches)))
  group by x.half_season, x.rank_bucket, x.kind, x.hero_id, x.other_hero_id
  having sum(x.decided_matches) >= case
    when x.rank_bucket < 0 then public.hero_pair_min_matches()
    else 10
  end
  order by x.half_season, x.rank_bucket, x.kind, x.hero_id, x.other_hero_id
$$;

revoke execute on function public.read_community_matches() from public, anon, authenticated;
revoke execute on function public.hero_pair_min_matches() from public, anon, authenticated;
revoke execute on function public.hero_matchup_min_matches() from public, anon, authenticated;
revoke execute on function public.read_hero_pairs(smallint[]) from public, anon, authenticated;
grant execute on function public.read_community_matches() to service_role;
grant execute on function public.hero_pair_min_matches() to service_role;
grant execute on function public.hero_matchup_min_matches() to service_role;
grant execute on function public.read_hero_pairs(smallint[]) to anon, service_role;
