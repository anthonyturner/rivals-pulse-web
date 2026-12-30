-- Fixture only. Run together with dashboard.sql, which checks signed-out, anonymous, unlinked and revoked reads.
begin;
do $$
declare
  account_a uuid := gen_random_uuid();
  account_b uuid := gen_random_uuid();
  moment timestamptz := now();
  rows_a jsonb := '[{"uid":"dur-a","owner_duration_band":1},{"uid":"dur-b"}]';
  rows_b jsonb := '[{"uid":"dur-a"},{"uid":"dur-b","owner_duration_band":3}]';
  answer jsonb;
begin
  insert into auth.users (id, email) values
    (account_a, 'duration-a@example.invalid'), (account_b, 'duration-b@example.invalid');
  insert into public.player_links (user_id, recorder_id, player_uid, player_name) values
    (account_a, 'dur-rec-a', 'dur-a', 'A'), (account_b, 'dur-rec-b', 'dur-b', 'B');

  perform public.record_match_participants('dur-game', 11, moment, 'dur-rec-a', rows_a, 0::smallint, null);
  -- A retry can fill scoreboard results. It cannot fill or change a range, even for the same recorder.
  perform public.record_match_participants('dur-game', 11, moment, 'dur-rec-a', rows_b, 0::smallint, null);
  perform public.record_match_participants('dur-game', 11, moment + interval '1 minute', 'dur-rec-b', rows_b, 0::smallint, null);
  perform public.record_match_participants('dur-legacy', 11, moment - interval '1 hour', 'dur-rec-a',
    '[{"uid":"dur-a"}]', 1::smallint, null);
  perform public.record_match_participants('dur-legacy', 11, moment - interval '1 hour', 'dur-rec-a', rows_a, 1::smallint, null);
  perform public.record_match_participants('dur-other', 11, moment - interval '2 hours', 'dur-rec-b',
    '[{"uid":"dur-a","owner_duration_band":2}]', 1::smallint, null);
  insert into public.do_not_store (kind, key) values ('uid', 'dur-withheld');
  perform public.record_match_participants('dur-optout', 11, moment, 'dur-rec-a',
    '[{"uid":"dur-withheld","owner_duration_band":1}]', 0::smallint, null);
  if exists(select 1 from public.participants where fingerprint = 'dur-optout') or
     exists(select 1 from public.participants where fingerprint = 'dur-game' and uid = 'dur-b' and owner_duration_band is not null) then
    raise exception 'opt-out or repeat-uploader isolation failed';
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub',account_a,'role','authenticated')::text, true);
  set local role authenticated;
  answer := public.read_own_dashboard() -> 'lines';
  if jsonb_array_length(answer) <> 2 or answer->0->'durationBand' is distinct from '1'::jsonb
      or answer->1->'durationBand' is distinct from 'null'::jsonb then
    raise exception 'own range, legacy or recorder/UID filtering failed';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub',account_b,'role','authenticated')::text, true);
  if public.read_own_dashboard()->'lines' is distinct from '[]'::jsonb then
    raise exception 'second participant or mismatched UID received a range';
  end if;
  if has_table_privilege('authenticated','public.participants','select') or
     has_function_privilege('authenticated','public.record_match_participants(text,numeric,timestamptz,text,jsonb,smallint,text)','execute') then
    raise exception 'authenticated role directly reads or writes private participants';
  end if;
end
$$;
rollback;
