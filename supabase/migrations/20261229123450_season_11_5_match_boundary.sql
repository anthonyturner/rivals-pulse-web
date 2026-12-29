-- The scheduled maintenance began at 09:00 UTC. The publisher confirmed Season 11.5 live
-- at 11:00:41.610 UTC. Atlas records that exact announcement as the verified release.
do $$
declare
  cutoff constant timestamptz := '2026-12-11T11:00:41.610Z';
  upper_bound timestamptz;
  season numeric;
  family text;
  matches_before bigint;
  matches_after bigint;
  moved_participants bigint;
  moved_tracked bigint;
  moved_kills bigint;
  moved_timelines bigint;
begin
  perform set_config('lock_timeout', '5s', true);
  -- The retention job takes these same locks before deleting source rows.
  foreach family in array array['hero_aggregates', 'extended_aggregates', 'hero_pair_aggregates',
    'triple_support_aggregates', 'hero_switch_in_aggregates', 'community_match_aggregates', 'play_time_aggregates'] loop
    perform pg_advisory_xact_lock(hashtextextended(family, 0));
  end loop;
  lock table public.half_seasons, public.tracked_matches, public.participants,
    public.match_hero_kills, public.match_hero_timelines in share row exclusive mode;

  if public.match_half_season_at(cutoff - interval '1 microsecond') is distinct from 11
    or exists (select 1 from public.half_seasons where half_season = 11.5 and starts_at <> cutoff)
    or exists (select 1 from public.half_seasons where half_season <> 11.5 and starts_at = cutoff) then
    raise exception 'The existing season schedule conflicts with the verified Season 11.5 boundary';
  end if;

  insert into public.half_seasons (half_season, starts_at) values (11.5, cutoff)
  on conflict (half_season) do nothing;
  if public.match_half_season_at(cutoff) is distinct from 11.5 then
    raise exception 'The shared match classifier does not resolve Season 11.5 at the boundary';
  end if;

  select coalesce(min(starts_at), 'infinity'::timestamptz) into upper_bound
  from public.half_seasons where starts_at > cutoff;

  if exists (
    select 1 from public.hero_aggregate_half_seasons where frozen_at is not null and half_season in (11, 11.5)
    union all select 1 from public.extended_aggregate_half_seasons where frozen_at is not null and half_season in (11, 11.5)
    union all select 1 from public.hero_pair_aggregate_half_seasons where frozen_at is not null and half_season in (11, 11.5)
    union all select 1 from public.triple_support_aggregate_half_seasons where frozen_at is not null and half_season in (11, 11.5)
    union all select 1 from public.hero_switch_in_aggregate_half_seasons where frozen_at is not null and half_season in (11, 11.5)
    union all select 1 from public.community_match_half_seasons where frozen_at is not null and half_season in (11, 11.5)
    union all select 1 from public.play_time_aggregate_half_seasons where frozen_at is not null and half_season in (11, 11.5)
  ) then
    raise exception 'An affected aggregate family is frozen';
  end if;

  select count(distinct (fingerprint, played_at)) into matches_before
  from public.participants where half_season in (11, 11.5);

  -- These stores have different coverage. Classify each from its own canonical match timestamp.
  update public.tracked_matches
    set raw_payload = jsonb_set(raw_payload, '{match_season}', '11.5'::jsonb, true)
    where raw_payload ->> 'match_season' in ('11', '11.0')
      and played_at >= cutoff and played_at < upper_bound;
  get diagnostics moved_tracked = row_count;

  update public.participants set half_season = 11.5
    where half_season = 11 and played_at >= cutoff and played_at < upper_bound;
  get diagnostics moved_participants = row_count;

  update public.match_hero_kills set half_season = 11.5
    where half_season = 11 and played_at >= cutoff and played_at < upper_bound;
  get diagnostics moved_kills = row_count;

  update public.match_hero_timelines set half_season = 11.5
    where half_season = 11 and played_at >= cutoff and played_at < upper_bound;
  get diagnostics moved_timelines = row_count;

  select count(distinct (fingerprint, played_at)) into matches_after
  from public.participants where half_season in (11, 11.5);
  if matches_before <> matches_after
    or exists (select 1 from public.participants where half_season = 11 and played_at >= cutoff and played_at < upper_bound)
    or exists (select 1 from public.match_hero_kills where half_season = 11 and played_at >= cutoff and played_at < upper_bound)
    or exists (select 1 from public.match_hero_timelines where half_season = 11 and played_at >= cutoff and played_at < upper_bound)
    or exists (select 1 from public.tracked_matches where raw_payload ->> 'match_season' in ('11', '11.0')
      and played_at >= cutoff and played_at < upper_bound) then
    raise exception 'The retained match count changed or rows still have the old season';
  end if;

  if moved_participants + moved_kills + moved_timelines > 0 then
    foreach season in array array[11::numeric, 11.5::numeric] loop
      if not public.rebuild_hero_aggregates(season, false)
        or not public.rebuild_extended_aggregates(season, false)
        or not public.rebuild_hero_pair_aggregates(season, false)
        or not public.rebuild_triple_support_aggregates(season, false)
        or not public.rebuild_hero_switch_in_aggregates(season, false)
        or not public.rebuild_community_match_aggregates(season, false)
        or not public.rebuild_play_time_aggregates(season, false) then
        raise exception 'An affected aggregate family could not rebuild Season %', season;
      end if;
    end loop;
  end if;

  raise notice 'Season 11.5 repair: participants %, tracked %, kills %, timelines %, conserved matches %',
    moved_participants, moved_tracked, moved_kills, moved_timelines, matches_after;
end
$$;

