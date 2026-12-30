-- The existing open-season writer uses this minimum when materializing trio rows.
-- Frozen seasons retain the evidence already stored.
create or replace function public.triple_support_min_matches() returns integer
language sql
immutable
set search_path = ''
as $$ select 1 $$;

-- Rated inputs must pass the per-mode contributor gate before summing.
-- Keep their existing floors and keep the unranked bucket separate.
create or replace function public.read_triple_support_trios(
  p_play_mode_ids smallint[] default array[0, 1]::smallint[]
) returns table (
  half_season numeric,
  rank_bucket smallint,
  hero_a integer,
  hero_b integer,
  hero_c integer,
  matches integer,
  teams integer,
  wins integer,
  classified_teams integer,
  unclassified_teams integer,
  four_plus_teams integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with shown as (
    select t.half_season, t.play_mode_id, t.rank_bucket,
           t.classified_teams, t.unclassified_teams, t.four_plus_teams
    from public.triple_support_totals t
    where t.play_mode_id = any (p_play_mode_ids)
      and (t.rank_bucket < 0
           or public.community_bucket_shown(t.matches, t.recorders, t.top_recorder_matches))
  ),
  denominators as (
    select s.half_season, s.rank_bucket,
           sum(s.classified_teams) as classified_teams,
           sum(s.unclassified_teams) as unclassified_teams,
           sum(s.four_plus_teams) as four_plus_teams
    from shown s
    group by s.half_season, s.rank_bucket
  ),
  summed as (
    select x.half_season, x.rank_bucket, x.hero_a, x.hero_b, x.hero_c,
           sum(x.matches) as matches, sum(x.teams) as teams, sum(x.wins) as wins
    from public.triple_support_trios x
    join shown s
      on s.half_season = x.half_season and s.play_mode_id = x.play_mode_id and s.rank_bucket = x.rank_bucket
    group by x.half_season, x.rank_bucket, x.hero_a, x.hero_b, x.hero_c
    having sum(x.matches) >= case when x.rank_bucket < 0 then public.triple_support_min_matches() else 10 end
  )
  select u.half_season, u.rank_bucket, u.hero_a, u.hero_b, u.hero_c,
         u.matches::integer, u.teams::integer, u.wins::integer,
         d.classified_teams::integer, d.unclassified_teams::integer, d.four_plus_teams::integer
  from summed u
  join denominators d on d.half_season = u.half_season and d.rank_bucket = u.rank_bucket
  order by u.half_season, u.rank_bucket, u.hero_a, u.hero_b, u.hero_c
$$;

create or replace function public.read_team_lineup_shapes(
  p_play_mode_ids smallint[] default array[1]::smallint[]
) returns table (
  half_season numeric,
  rank_bucket smallint,
  vanguards smallint,
  duelists smallint,
  strategists smallint,
  teams integer,
  wins integer,
  enough_data boolean,
  classified_teams integer,
  unclassified_teams integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with shown as (
    select t.half_season, t.play_mode_id, t.rank_bucket, t.classified_teams, t.unclassified_teams
    from public.triple_support_totals t
    where t.play_mode_id = any (p_play_mode_ids)
      and (t.rank_bucket < 0
           or public.community_bucket_shown(t.matches, t.recorders, t.top_recorder_matches))
  ),
  denominators as (
    select s.half_season, s.rank_bucket,
           sum(s.classified_teams) as classified_teams,
           sum(s.unclassified_teams) as unclassified_teams
    from shown s
    group by s.half_season, s.rank_bucket
  ),
  summed as (
    select x.half_season, x.rank_bucket, x.vanguards, x.duelists, x.strategists,
           sum(x.teams) as teams, sum(x.wins) as wins
    from public.team_lineup_shapes x
    join shown s
      on s.half_season = x.half_season and s.play_mode_id = x.play_mode_id and s.rank_bucket = x.rank_bucket
    group by x.half_season, x.rank_bucket, x.vanguards, x.duelists, x.strategists
  )
  select d.half_season, d.rank_bucket, u.vanguards, u.duelists, u.strategists,
         u.teams::integer,
         case when u.teams >= case when d.rank_bucket < 0 then 1 else public.team_lineup_min_teams() end then u.wins::integer end,
         coalesce(u.teams >= case when d.rank_bucket < 0 then 1 else public.team_lineup_min_teams() end, false),
         d.classified_teams::integer, d.unclassified_teams::integer
  from denominators d
  left join summed u on u.half_season = d.half_season and u.rank_bucket = d.rank_bucket
  order by d.half_season, d.rank_bucket, u.vanguards, u.duelists, u.strategists
$$;

revoke execute on function public.triple_support_min_matches() from public, anon, authenticated;
grant execute on function public.triple_support_min_matches() to service_role;

revoke execute on function public.read_triple_support_trios(smallint[]) from public, anon, authenticated;
grant execute on function public.read_triple_support_trios(smallint[]) to anon, service_role;

revoke execute on function public.read_team_lineup_shapes(smallint[]) from public, anon, authenticated;
grant execute on function public.read_team_lineup_shapes(smallint[]) to anon, service_role;
