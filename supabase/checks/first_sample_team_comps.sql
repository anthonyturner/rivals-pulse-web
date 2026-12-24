-- Uses synthetic fixtures and the actual anonymous RPC role. Everything rolls back.
begin;

insert into public.triple_support_totals (
  half_season, play_mode_id, rank_bucket, matches, decided_matches, recorders,
  top_recorder_matches, classified_teams, unclassified_teams, four_plus_teams
) values
  (997.5, 1, -1, 1, 1, 1, 1, 1, 1, 0),
  (997.5, 0, 2, 50, 50, 1, 50, 100, 0, 0),
  (997.5, 1, 2, 50, 50, 2, 25, 100, 0, 0),
  (998.0, 1, -1, 1, 1, 1, 1, 0, 2, 0),
  (998.5, 1, -1, 1, 1, 1, 1, 2, 0, 0);

insert into public.team_lineup_shapes (
  half_season, play_mode_id, rank_bucket, vanguards, duelists, strategists, teams, wins
) values
  (997.5, 1, -1, 1, 2, 3, 1, 0),
  (997.5, 0, 2, 1, 2, 3, 50, 40),
  (997.5, 1, 2, 1, 2, 3, 1, 1),
  (997.5, 1, 2, 2, 2, 2, 50, 25),
  (998.5, 1, -1, 1, 2, 3, 1, 1),
  (998.5, 1, -1, 2, 2, 2, 1, 0);

insert into public.triple_support_trios (
  half_season, play_mode_id, rank_bucket, hero_a, hero_b, hero_c, matches, teams, wins
) values
  (997.5, 1, -1, 1016, 1025, 1031, 1, 1, 0),
  (997.5, 0, 2, 1016, 1025, 1031, 10, 10, 8),
  (997.5, 1, 2, 1016, 1025, 1031, 1, 1, 1),
  (997.5, 1, 2, 1020, 1023, 1031, 10, 10, 5);

-- A season frozen under the old floor may still have shapes but no stored trio.
insert into public.triple_support_aggregate_half_seasons (half_season, computed_at, frozen_at)
values (998.5, now(), now());

do $$
begin
  assert not public.rebuild_triple_support_aggregates(998.5),
    'the normal rebuild must leave frozen evidence alone';
end
$$;

set local role anon;

do $$
begin
  assert exists (
    select 1 from public.read_team_lineup_shapes()
    where half_season = 997.5 and rank_bucket = -1 and enough_data
      and (vanguards, duelists, strategists, teams, wins) = (1, 2, 3, 1, 0)
      and (classified_teams, unclassified_teams) = (1, 1)
  ), 'default competitive lineup preserves a single classified loss';
  assert exists (
    select 1 from public.read_triple_support_trios()
    where half_season = 997.5 and rank_bucket = -1 and (matches, teams, wins) = (1, 1, 0)
  ), 'default blended trio preserves a single decided loss';
  assert exists (
    select 1 from public.read_team_lineup_shapes()
    where half_season = 998 and rank_bucket = -1 and not enough_data and vanguards is null
      and (classified_teams, unclassified_teams) = (0, 2)
  ), 'unclassified teams do not become a lineup';
  assert not exists (
    select 1 from public.read_triple_support_trios() where half_season = 998
  ), 'unclassified teams do not become a trio';
  assert (select count(*) from public.read_team_lineup_shapes()
          where half_season = 998.5 and enough_data) = 2,
    'a frozen season can publish its existing sparse lineup results';
  assert not exists (
    select 1 from public.read_triple_support_trios() where half_season = 998.5
  ), 'a frozen season does not reconstruct omitted trios from shapes';
  assert not exists (
    select 1 from public.read_team_lineup_shapes(array[0]::smallint[]) where half_season = 997.5
  ), 'one rated contributor cannot release a lineup through a single-mode query';
  assert not exists (
    select 1 from public.read_triple_support_trios(array[0]::smallint[]) where half_season = 997.5
  ), 'one rated contributor cannot release a trio through a single-mode query';
  assert exists (
    select 1 from public.read_team_lineup_shapes(array[0, 1]::smallint[])
    where half_season = 997.5 and rank_bucket = 2 and vanguards = 1
      and not enough_data and teams = 1 and wins is null and classified_teams = 100
  ), 'joint-mode lineup excludes the hidden mode and retains the 50-team rated floor';
  assert exists (
    select 1 from public.read_team_lineup_shapes(array[0, 1]::smallint[])
    where half_season = 997.5 and rank_bucket = 2 and vanguards = 2 and enough_data and teams = 50
  ), 'an eligible rated lineup still publishes at 50 teams';
  assert not exists (
    select 1 from public.read_triple_support_trios(array[0, 1]::smallint[])
    where half_season = 997.5 and rank_bucket = 2 and hero_a = 1016
  ), 'joint-mode trio excludes the hidden mode and retains the 10-match rated floor';
  assert exists (
    select 1 from public.read_triple_support_trios(array[0, 1]::smallint[])
    where half_season = 997.5 and rank_bucket = 2 and hero_a = 1020
      and matches = 10 and wins = 5 and classified_teams = 100
  ), 'an eligible rated trio still publishes at ten matches';
  assert not has_function_privilege('anon', 'public.triple_support_min_matches()', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.team_lineup_min_teams()', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.fill_triple_support_aggregates(numeric)', 'EXECUTE');
  assert not has_table_privilege('anon', 'public.triple_support_totals', 'SELECT');
  assert not has_table_privilege('anon', 'public.triple_support_trios', 'SELECT');
  assert not has_table_privilege('anon', 'public.team_lineup_shapes', 'SELECT');
  assert has_function_privilege('service_role', 'public.read_triple_support_trios(smallint[])', 'EXECUTE');
  assert has_function_privilege('service_role', 'public.read_team_lineup_shapes(smallint[])', 'EXECUTE');
end
$$;

reset role;

rollback;
