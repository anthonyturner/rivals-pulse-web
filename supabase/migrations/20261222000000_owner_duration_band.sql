-- The upload accepts a complete match clock only for its recorder. Keep just its range on that
-- participant, subject to the existing opt-out and retention rules. Legacy and repeat rows stay null.
alter table public.participants add column owner_duration_band smallint;
-- The column is new and all historical values are null. Enforce new writes without scanning the retained roster.
alter table public.participants add constraint participants_owner_duration_band_check
  check (owner_duration_band is null or
    (owner_duration_band between 0 and 3 and uid is not null and play_mode_id is not null and play_mode_id in (0, 1)))
  not valid;

create or replace function public.record_match_participants(
  p_fingerprint text,
  p_half_season numeric,
  p_played_at timestamptz,
  p_recorded_by text,
  p_players jsonb,
  p_play_mode_id smallint default null,
  p_map_name text default null
) returns integer
language plpgsql
set search_path = ''
as $$
declare
  written integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_fingerprint, 0));

  if exists (
    select 1 from public.participants
    where fingerprint = p_fingerprint
      and played_at between p_played_at - interval '4 minutes' and p_played_at + interval '4 minutes'
  ) then
    -- A repeat upload fills what the first one lacked and never changes what is already known.
    update public.participants as p
    set is_win = coalesce(p.is_win, x.is_win),
        final_hits = coalesce(p.final_hits, x.final_hits)
    from jsonb_to_recordset(p_players) as x(uid text, name text, is_win boolean, final_hits integer)
    where p.fingerprint = p_fingerprint
      and p.played_at between p_played_at - interval '4 minutes' and p_played_at + interval '4 minutes'
      and ((p.is_win is null and x.is_win is not null)
        or (p.final_hits is null and x.final_hits is not null))
      and case
            when x.uid is not null then p.uid = x.uid
            else p.uid is null and lower(btrim(p.name)) = lower(btrim(x.name))
          end;

    -- Mode and map belong to the whole match, so they need no per-player match.
    update public.participants as p
    set play_mode_id = coalesce(p.play_mode_id, p_play_mode_id),
        map_name = coalesce(p.map_name, p_map_name)
    where p.fingerprint = p_fingerprint
      and p.played_at between p_played_at - interval '4 minutes' and p_played_at + interval '4 minutes'
      and ((p.play_mode_id is null and p_play_mode_id is not null)
        or (p.map_name is null and p_map_name is not null));

    return 0;
  end if;

  insert into public.participants
    (fingerprint, half_season, played_at, uid, name, team, hero_id, kills, deaths, assists, final_hits, is_win,
     play_mode_id, map_name, recorded_by, owner_duration_band)
  select
    p_fingerprint, p_half_season, p_played_at,
    x.uid, x.name, x.team, x.hero_id, x.kills, x.deaths, x.assists, x.final_hits, x.is_win,
    p_play_mode_id, p_map_name, p_recorded_by, x.owner_duration_band
  from jsonb_to_recordset(p_players) as x(
    uid text, name text, team smallint, hero_id integer,
    kills integer, deaths integer, assists integer, final_hits integer, is_win boolean, owner_duration_band smallint
  )
  where not exists (
    select 1 from public.do_not_store d
    where (d.kind = 'uid' and d.key = x.uid)
       or (d.kind = 'name' and d.key = lower(btrim(x.name)))
  );

  get diagnostics written = row_count;
  return written;
end
$$;

-- Postgres grants EXECUTE to everyone on a new function, so the grants are stated again.
revoke execute on function public.record_match_participants(text, numeric, timestamptz, text, jsonb, smallint, text) from public, anon, authenticated;
grant execute on function public.record_match_participants(text, numeric, timestamptz, text, jsonb, smallint, text) to service_role;

create or replace function public.read_own_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  account uuid := (select auth.uid());
  own_link public.player_links%rowtype;
  -- The most lines one answer carries. A heavy player has about 2,000 lines in the six months that
  -- `participants` is kept; the answer says when more existed.
  line_cap constant integer := 2000;
  found_lines jsonb;
  most_wanted integer;
begin
  if account is null then
    raise exception 'Sign in to read your dashboard' using errcode = '28000';
  end if;

  -- An anonymous Supabase session has an account id but no identity worth reading for.
  if coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') = 'true' then
    raise exception 'Create an account to read your dashboard' using errcode = '42501';
  end if;

  select * into own_link from public.player_links where user_id = account;

  if not found then
    return jsonb_build_object('linked', false);
  end if;

  -- One line more than the cap is read, only to learn whether the cap cut anything off.
  select
    coalesce(jsonb_agg(
      jsonb_build_object(
        'playedAt', l.played_at,
        'heroId', l.hero_id,
        'kills', l.kills,
        'deaths', l.deaths,
        'assists', l.assists,
        'finalHits', l.final_hits,
        'isWin', l.is_win,
        'playModeId', l.play_mode_id,
        'mapName', l.map_name,
        'durationBand', l.owner_duration_band,
        'figures', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'heroId', f.hero_id,
            'seconds', f.seconds,
            'damage', f.damage_dealt,
            'healing', f.healing,
            'blocked', f.damage_blocked
          ) order by f.hero_id), '[]'::jsonb)
          from public.participant_hero_figures f
          where f.participant_id = l.id
        )
      ) order by l.rn
    ) filter (where l.rn <= line_cap), '[]'::jsonb),
    coalesce(max(l.rn), 0)
  into found_lines, most_wanted
  from (
    select p.*, row_number() over (order by p.played_at desc, p.id desc) as rn
    from public.participants p
    where p.recorded_by = own_link.recorder_id
      and p.uid = own_link.player_uid
    order by p.played_at desc, p.id desc
    limit line_cap + 1
  ) l;

  return jsonb_build_object(
    'linked', true,
    'name', own_link.player_name,
    'avatarUrl', own_link.avatar_url,
    'truncated', most_wanted > line_cap,
    'lines', found_lines
  );
end
$$;

-- Postgres grants EXECUTE to everyone on a new function, and Supabase's default privileges give
-- service_role its own grant too, so it is named here; restate who may call it.
revoke execute on function public.read_own_dashboard() from public, anon, authenticated, service_role;
grant execute on function public.read_own_dashboard() to authenticated;
