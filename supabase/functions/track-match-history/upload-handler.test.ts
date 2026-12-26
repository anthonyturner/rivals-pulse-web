import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { trackMatchHandler } from './upload-handler.ts';
import { createUploadTiming } from './upload-timing.ts';
import { IdentityError } from '../_shared/overwolf-identity.ts';
import type { DatabaseResult, UploadDatabase, UploadRpcResults } from './upload-database.ts';

function fixture(options: { failure?: string; thrown?: string; retry?: number; identity?: number; emitFailure?: boolean; enabled?: boolean; trim?: boolean } = {}) {
  const calls: string[] = [];
  const events: string[] = [];
  const writes: { participants?: Record<string, unknown>; match?: Record<string, unknown> } = {};
  const deletedIds: number[] = [];
  const filters: { column: string; value: number }[] = [];
  let clock = 0;
  const wall = Date.parse('2026-12-06T02:00:00Z');
  const error = { message: 'PRIVATE-ERROR-TOKEN' };
  const values: UploadRpcResults = {
    claim_upload_slot: options.retry ?? 0, record_match_participants: 1,
    record_match_extras: { hero_figures: 1, hero_kills: 0 },
    record_match_ability_uses: 1, record_match_hero_timelines: 1, purge_expired_participants: null,
  };
  const perform = async <T>(label: string, failureKey: string, data: T, elapsed: number): Promise<DatabaseResult<T>> => {
    calls.push(label); clock += elapsed;
    if (options.thrown === failureKey) throw new Error(error.message);
    return options.failure === failureKey ? { data: null, error } : { data, error: null };
  };
  const database: UploadDatabase = {
    rpc: (name, args) => {
      if (name === 'record_match_participants') writes.participants = args;
      return perform(name, name, values[name], name === 'purge_expired_participants' ? 400 : 10);
    },
    writePlayer: () => perform('players:upsert', 'players', { id: 1 }, 20),
    writeMatch: row => {
      writes.match = row;
      return perform('tracked_matches:upsert', 'tracked_matches', { id: 1 }, 20);
    },
    readSurplus: playerId => {
      filters.push({ column: 'player_id', value: playerId });
      return perform('tracked_matches:select', 'tracked_matches', options.trim ? [{ id: 99 }] : [], 5);
    },
    deleteSurplus: (playerId, ids) => {
      filters.push({ column: 'player_id', value: playerId }); deletedIds.push(...ids);
      return perform('tracked_matches:delete', 'tracked_matches', null, 0);
    },
    recorders: { from: table => ({ upsert: () => perform(`${table}:upsert`, table, null, 20) }) },
  };
  const startTiming = createUploadTiming({
    env: name => name === 'UPLOAD_TIMING_SAMPLE_RATE' ? (options.enabled === false ? undefined : '1') : '2026-12-06T02:30:00Z',
    now: () => clock, wallNow: () => wall, random: () => 0,
    emit: line => { if (options.emitFailure) throw new Error('PRIVATE-EMISSION'); events.push(line); },
  });
  const handle = trackMatchHandler({
    env: () => 'PRIVATE-CONFIG', createDatabase: () => database, startTiming, wallNow: () => wall,
    verifySession: async () => {
      calls.push('verify'); clock += 15;
      if (options.identity) throw new IdentityError(options.identity, 'PRIVATE-IDENTITY');
      return { username: 'PRIVATE-USERNAME' };
    },
    recorder: async () => 'PRIVATE-RECORDER',
  });
  const match = {
    match_uid: 'PRIVATE-MATCH', match_time_stamp: wall / 1000, match_season: 11,
    match_player: { player_uid: 'PRIVATE-UID', camp: 0, is_win: true },
    match_players: [{ player_uid: 'PRIVATE-UID', nick_name: 'PRIVATE-NAME', camp: 0 }],
  };
  const request = (body: unknown = { playerName: 'PRIVATE-PLAYER', match }, method = 'POST'): Request => new Request('https://unit.invalid', {
    method, headers: { 'x-overwolf-session': 'PRIVATE-SESSION' },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
  return { handle, request, events, calls, match, deletedIds, filters, writes };
}

test('successful legacy upload keeps its response and database order with separate cleanup timing', async () => {
  const f = fixture(); const response = await f.handle(f.request());
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { status: 'ok', recorded: 1, participants: 1 });
  assert.deepEqual(f.calls, ['verify', 'claim_upload_slot', 'players:upsert', 'tracked_matches:upsert',
    'tracked_match_recorders:upsert', 'tracked_matches:select', 'record_match_participants', 'purge_expired_participants']);
  const event = JSON.parse(f.events[0]);
  assert.equal(event.outcome, 'success'); assert.equal(event.verification_ms, 15);
  assert.equal(event.upload_slot_ms, 10); assert.equal(event.writes_ms, 75); assert.equal(event.cleanup_ms, 400);
  assert.equal(f.events.join('').includes('PRIVATE'), false); assert.equal(f.events.length, 1);
});

test('stores only the local range under the session recorder and keeps observed seconds out of history and replies', async () => {
  const f = fixture();
  const match = {
    ...f.match,
    play_mode_id: 1,
    match_player: { ...f.match.match_player, observed_full_duration_seconds_v1: 731 },
    match_players: [
      { ...f.match.match_players[0], is_bot: false },
      { player_uid: 'OTHER-UID', camp: 1, is_bot: false, owner_duration_band: 3 },
    ],
  };
  const response = await f.handle(f.request({ playerName: 'fixture', recorded_by: 'fake-recorder', match }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', recorded: 1, participants: 1 });
  assert.equal(f.writes.participants?.['p_recorded_by'], 'PRIVATE-RECORDER');
  const rows = f.writes.participants?.['p_players'] as Record<string, unknown>[];
  assert.deepEqual(rows.map(row => [row['uid'], row['owner_duration_band']]), [['PRIVATE-UID', 2], ['OTHER-UID', undefined]]);
  assert.ok(f.writes.match);
  for (const write of [f.writes.match, f.writes.participants]) {
    assert.doesNotMatch(JSON.stringify(write), /observed_full_duration_seconds_v1|731/);
  }
  assert.doesNotMatch(JSON.stringify(f.writes.match), /owner_duration_band/);
});

test('auth and provider rejection stop before any database call, retaining skipped phases', async () => {
  for (const status of [401, 503]) {
    const f = fixture({ identity: status }); const response = await f.handle(f.request());
    assert.equal(response.status, status); assert.deepEqual(f.calls, ['verify']);
    const event = JSON.parse(f.events[0]); assert.equal(event.status, status);
    assert.equal(event.upload_slot_ms, null); assert.equal(event.writes_ms, null); assert.equal(event.cleanup_ms, null);
    assert.equal(f.events[0].includes('PRIVATE'), false);
  }
});

test('rate refusal preserves Retry-After and stops before reading/writing the payload', async () => {
  const f = fixture({ retry: 120 }); const response = await f.handle(f.request());
  assert.equal(response.status, 429); assert.equal(response.headers.get('Retry-After'), '120');
  assert.deepEqual(f.calls, ['verify', 'claim_upload_slot']);
  const event = JSON.parse(f.events[0]); assert.equal(event.outcome, 'rate_rejected'); assert.equal(event.writes_ms, null);
});

test('invalid payload still pays the existing slot and cannot reach writes', async () => {
  const f = fixture(); const response = await f.handle(f.request({ playerName: 'PRIVATE' }));
  assert.equal(response.status, 400); assert.deepEqual(f.calls, ['verify', 'claim_upload_slot']);
  assert.equal(JSON.parse(f.events[0]).outcome, 'invalid_payload');
});

test('returned and thrown hard write failures preserve 500 and never run cleanup', async () => {
  for (const options of [{ failure: 'players' }, { thrown: 'players' }, { failure: 'record_match_participants' }]) {
    const f = fixture(options); const response = await f.handle(f.request());
    assert.equal(response.status, 500); assert.equal(f.calls.includes('purge_expired_participants'), false);
    const event = JSON.parse(f.events[0]); assert.equal(event.outcome, 'failure'); assert.equal(event.cleanup_ms, null);
    assert.equal(f.events[0].includes('PRIVATE'), false);
  }
});

test('recorder and cleanup soft failures remain successful uploads but measure partial outcomes', async () => {
  const log = mock.method(console, 'error', () => {});
  try {
    for (const failure of ['tracked_match_recorders', 'purge_expired_participants']) {
      const f = fixture({ failure }); const response = await f.handle(f.request());
      assert.equal(response.status, 200); assert.equal(JSON.parse(f.events[0]).outcome, 'partial');
      assert.equal(f.calls.includes('purge_expired_participants'), true); assert.equal(f.events[0].includes('PRIVATE'), false);
    }
  } finally { log.mock.restore(); }
});

test('optional extended-write failures preserve the existing successful upload reply', async () => {
  const log = mock.method(console, 'error', () => {});
  try {
    const f = fixture({ failure: 'record_match_extras' });
    const match = { ...f.match, match_player: { ...f.match.match_player,
      hero_segments: [{ hero_id: 1011, seconds: 60, damage_dealt: 100 }] } };
    const response = await f.handle(f.request({ playerName: 'PRIVATE-PLAYER', match }));
    assert.equal(response.status, 200); assert.deepEqual(await response.json(), { status: 'ok', recorded: 1, participants: 1 });
    assert.equal(JSON.parse(f.events[0]).outcome, 'partial'); assert.equal(f.events[0].includes('PRIVATE'), false);
  } finally { log.mock.restore(); }
});

test('disabled measurement and a broken emitter preserve the same response and writes', async () => {
  const ordinary = fixture(); const expected = await (await ordinary.handle(ordinary.request())).json();
  for (const options of [{ enabled: false }, { emitFailure: true }]) {
    const f = fixture(options); const response = await f.handle(f.request());
    assert.equal(response.status, 200); assert.deepEqual(await response.json(), expected);
    assert.deepEqual(f.calls, ordinary.calls); assert.equal(f.events.length, 0);
  }
});

test('OPTIONS and wrong methods preserve CORS/method replies and emit nothing', async () => {
  const f = fixture(); const preflight = await f.handle(f.request(undefined, 'OPTIONS'));
  assert.equal(preflight.status, 200); assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), '*');
  const wrong = await f.handle(f.request(undefined, 'GET')); assert.equal(wrong.status, 405);
  assert.deepEqual(f.calls, []); assert.deepEqual(f.events, []);
});

test('optional ability and timeline returned/thrown failures remain partial successful uploads', async () => {
  const log = mock.method(console, 'error', () => {});
  try {
    for (const name of ['record_match_ability_uses', 'record_match_hero_timelines']) {
      for (const kind of ['failure', 'thrown']) {
        const f = fixture({ [kind]: name });
        const match = { ...f.match,
          match_player: { ...f.match.match_player,
            hero_ability_uses: [{ hero_id: 1011, slot: 'ability_0', uses: 2 }] },
          match_players: f.match.match_players.map(player => ({ ...player, cur_hero_id: 1011 })),
          hero_timelines: [{ team: 0, picks: [{ hero_id: 1011, at_second: 0 }] }],
        };
        const response = await f.handle(f.request({ playerName: 'PRIVATE-PLAYER', match }));
        assert.equal(response.status, 200); assert.equal(f.calls.includes(name), true);
        assert.equal(f.calls.at(-1), 'purge_expired_participants');
        assert.equal(JSON.parse(f.events[0]).outcome, 'partial'); assert.equal(f.events[0].includes('PRIVATE'), false);
      }
    }
  } finally { log.mock.restore(); }
});

test('a thrown cleanup exception retains the pre-existing 500 behavior', async () => {
  const f = fixture({ thrown: 'purge_expired_participants' }); const response = await f.handle(f.request());
  assert.equal(response.status, 500); const event = JSON.parse(f.events[0]);
  assert.equal(event.outcome, 'failure'); assert.equal(event.cleanup_ms, 400); assert.equal(f.events[0].includes('PRIVATE'), false);
});

test('nonempty tracked-match pruning still deletes only selected surplus ids for this player', async () => {
  const f = fixture({ trim: true }); const response = await f.handle(f.request());
  assert.equal(response.status, 200); assert.deepEqual(f.deletedIds, [99]);
  assert.deepEqual(f.filters, [{ column: 'player_id', value: 1 }, { column: 'player_id', value: 1 }]);
  assert.ok(f.calls.indexOf('tracked_matches:delete') < f.calls.indexOf('record_match_participants'));
  assert.equal(JSON.parse(f.events[0]).outcome, 'success');
});

test('returned/thrown upload-slot failures stop before body writes and cleanup', async () => {
  for (const options of [{ failure: 'claim_upload_slot' }, { thrown: 'claim_upload_slot' }]) {
    const f = fixture(options); const response = await f.handle(f.request());
    assert.equal(response.status, 500); assert.deepEqual(f.calls, ['verify', 'claim_upload_slot']);
    const event = JSON.parse(f.events[0]); assert.equal(event.upload_slot_ms, 10);
    assert.equal(event.writes_ms, null); assert.equal(event.cleanup_ms, null); assert.equal(event.outcome, 'failure');
  }
});
