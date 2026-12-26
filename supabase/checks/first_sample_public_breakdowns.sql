begin;

-- Use a future half-season so these fixtures do not overlap a live season.
insert into public.community_mode_aggregates
  (half_season, play_mode_id, matches, duration_sum_seconds, duration_n, recorders, top_recorder_matches)
values (99.5, 1, 1, 540, 1, 1, 1), (99.5, 0, 1, 0, 0, 1, 1);

insert into public.community_map_aggregates
  (half_season, play_mode_id, map_name, matches, decided_matches, wins, recorders, top_recorder_matches)
values (99.5, 1, 'Fixture first result', 1, 1, 0, 1, 1),
       (99.5, 0, 'Fixture unknown result', 1, 0, 0, 1, 1);

insert into public.community_day_aggregates (half_season, day, matches, recorders, top_recorder_matches)
values (99.5, date '2099-12-25', 1, 1, 1);

insert into public.participants
  (fingerprint, half_season, played_at, name, team, hero_id, kills, deaths, assists, final_hits, is_win, recorded_by, play_mode_id)
values
  ('fixture-first-sample-decided', 99.5, timestamptz '2099-12-25 10:00:00Z', 'Fixture first hero', 1, 1011, 5, 2, 3, 2, true, 'fixture-first-sample', 1),
  ('fixture-first-sample-decided', 99.5, timestamptz '2099-12-25 10:00:00Z', 'Fixture ally', 1, 1022, 1, 1, 2, 1, true, 'fixture-first-sample', 1),
  ('fixture-first-sample-decided', 99.5, timestamptz '2099-12-25 10:00:00Z', 'Fixture enemy', 2, 1033, 2, 2, 1, 1, false, 'fixture-first-sample', 1),
  ('fixture-first-sample-unknown', 99.5, timestamptz '2099-12-25 11:00:00Z', 'Fixture undecided hero', 1, 1011, null, null, null, null, null, 'fixture-first-sample', 0),
  ('fixture-first-sample-unknown', 99.5, timestamptz '2099-12-25 11:00:00Z', 'Fixture undecided enemy', 2, 1050, null, null, null, null, null, 'fixture-first-sample', 0);

select public.fill_hero_pair_aggregates(99.5);
select public.fill_hero_aggregates(99.5);

-- Rank is currently unknown in real uploads. Exercise both layers of the future ranked rule.
insert into public.hero_pair_totals
  (half_season, play_mode_id, rank_bucket, matches, decided_matches, recorders, top_recorder_matches)
values (99.5, 1, 1, 12, 12, 1, 12), (99.5, 1, 2, 12, 12, 2, 6);

insert into public.hero_pair_aggregates
  (half_season, play_mode_id, rank_bucket, kind, hero_id, other_hero_id, matches, decided_matches, decided_lines, wins)
values (99.5, 1, 1, 'vs', 1011, 1033, 10, 10, 10, 7),
       (99.5, 1, 2, 'vs', 1011, 1033, 1, 1, 1, 1),
       (99.5, 1, 2, 'vs', 1022, 1033, 10, 10, 10, 7);

do $$
declare
  summary jsonb := public.read_community_matches();
begin
  assert (select count(*) = 2 from jsonb_array_elements(summary -> 'modes') as row
          where row ->> 'half_season' = '99.5' and (row ->> 'matches')::integer = 1),
    'a known mode appears from one upload, even if its result or length is missing';
  assert exists (select 1 from jsonb_array_elements(summary -> 'maps') as row
                 where row ->> 'map_name' = 'Fixture first result'
                   and row ->> 'decided_matches' = '1' and row ->> 'wins' = '0'),
    'one loss is a decided result';
  assert exists (select 1 from jsonb_array_elements(summary -> 'maps') as row
                 where row ->> 'map_name' = 'Fixture unknown result' and row ->> 'decided_matches' = '0'),
    'an observed map without a result does not invent a result';
  assert not exists (select 1 from jsonb_array_elements(summary -> 'days') as row
                     where row ->> 'day' = '2099-12-25'),
    'one match must not expose dated activity';

  assert exists (select 1 from public.read_hero_pairs(array[1]::smallint[])
                 where half_season = 99.5 and rank_bucket = -1 and kind = 'vs'
                   and hero_id = 1011 and other_hero_id = 1033 and decided_matches = 1),
    'an all-rank matchup is stored and read from one decided match';
  assert exists (select 1 from public.read_hero_pairs(array[1]::smallint[])
                 where half_season = 99.5 and rank_bucket = -1 and kind = 'with'
                   and hero_id = 1011 and other_hero_id = 1022 and decided_matches = 1),
    'an all-rank synergy is stored and read from one decided match';
  assert not exists (select 1 from public.read_hero_pairs(array[0]::smallint[]) where half_season = 99.5),
    'an undecided match alone does not publish a pair';
  assert not exists (select 1 from public.read_hero_pairs(array[1]::smallint[])
                     where half_season = 99.5 and rank_bucket = 1),
    'a ranked bucket still needs enough contributors';
  assert not exists (select 1 from public.read_hero_pairs(array[1]::smallint[])
                     where half_season = 99.5 and rank_bucket = 2 and hero_id = 1011),
    'a released ranked bucket still needs ten results per pair';
  assert exists (select 1 from public.read_hero_pairs(array[1]::smallint[])
                 where half_season = 99.5 and rank_bucket = 2 and hero_id = 1022),
    'a ranked pair that met both old gates remains available';

  assert exists (select 1 from jsonb_array_elements(public.read_hero_matchups(array[1]::smallint[])) as row
                 where row ->> 'half_season' = '99.5' and row ->> 'hero_id' = '1011'
                   and row ->> 'enemy_hero_id' = '1033' and row ->> 'decided_matches' = '1'
                   and row ->> 'kills_n' = '1' and row ->> 'final_hits_sum' = '2'),
    'supplemental matchup figures survive the same one-result boundary';
  assert has_function_privilege('anon', 'public.read_hero_pairs(smallint[])', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.community_non_dated_bucket_shown(integer, integer, integer)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.hero_pair_min_matches()', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.hero_matchup_min_matches()', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.read_community_matches()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'public.read_hero_pairs(smallint[])', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'public.read_community_matches()', 'EXECUTE');
  assert has_function_privilege('service_role', 'public.read_hero_pairs(smallint[])', 'EXECUTE');
  assert has_function_privilege('service_role', 'public.read_community_matches()', 'EXECUTE');
end
$$;

set local role anon;

do $$
begin
  assert exists (select 1 from public.read_hero_pairs(array[1]::smallint[])
                 where half_season = 99.5 and rank_bucket = -1 and kind = 'with'
                   and hero_id = 1011 and other_hero_id = 1022 and decided_matches = 1),
    'the public aggregate reader can fetch one-sample evidence with the publishable key role';
  assert not exists (select 1 from public.read_hero_pairs(array[1]::smallint[])
                     where half_season = 99.5 and (rank_bucket = 1 or (rank_bucket = 2 and hero_id = 1011))),
    'the public aggregate reader cannot fetch suppressed ranked rows';
end
$$;

reset role;

rollback;
