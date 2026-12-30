import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createUploadTiming, type UploadTimingRuntime } from './upload-timing.ts';

function fixture(overrides: Partial<UploadTimingRuntime> = {}) {
  let monotonic = 0;
  let wall = Date.parse('2026-12-06T02:00:00Z');
  const events: string[] = [];
  const settings: Record<string, string> = {
    UPLOAD_TIMING_SAMPLE_RATE: '1', UPLOAD_TIMING_UNTIL: '2026-12-06T02:30:00Z',
  };
  const start = createUploadTiming({
    env: name => settings[name], now: () => monotonic, wallNow: () => wall,
    random: () => 0, emit: line => { events.push(line); }, ...overrides,
  });
  return { start, events, settings, advance: (ms: number): void => { monotonic += ms; wall += ms; } };
}

test('emits exactly one bounded allowlisted event with monotonic phase milliseconds', () => {
  const f = fixture();
  const m = f.start();
  m.begin('verification'); f.advance(15); m.end('verification');
  m.begin('upload_slot'); f.advance(20); m.end('upload_slot');
  m.begin('writes'); f.advance(100); m.end('writes');
  m.begin('cleanup'); f.advance(400); m.end('cleanup');
  m.complete(200, false); m.complete(200, false);
  assert.equal(f.events.length, 1);
  assert.deepEqual(JSON.parse(f.events[0]), {
    event: 'upload_timing', version: 1, route: 'track-match-history', outcome: 'success', status: 200,
    total_ms: 535, verification_ms: 15, upload_slot_ms: 20, writes_ms: 100, cleanup_ms: 400,
  });
  assert.ok(new TextEncoder().encode(f.events[0]).length <= 512);
});

test('represents skipped phases as null and finishes an interrupted phase', () => {
  const f = fixture(); const m = f.start(); m.begin('verification'); f.advance(4); m.complete(401, false);
  assert.deepEqual(JSON.parse(f.events[0]), {
    event: 'upload_timing', version: 1, route: 'track-match-history', outcome: 'auth_rejected', status: 401,
    total_ms: 4, verification_ms: 4, upload_slot_ms: null, writes_ms: null, cleanup_ms: null,
  });
});

for (const [status, partial, outcome] of [
  [200, true, 'partial'], [429, false, 'rate_rejected'], [400, false, 'invalid_payload'],
  [500, false, 'failure'], [503, false, 'failure'],
] as const) {
  test(`classifies ${status}/${partial} without accepting a user-derived outcome`, () => {
    const f = fixture(); f.start().complete(status, partial);
    assert.equal(JSON.parse(f.events[0]).outcome, outcome);
  });
}

for (const rate of [undefined, '', '-1', 'NaN', 'Infinity', '1.1', '0', 'user-secret']) {
  test(`fails closed for disabled/invalid sample setting ${String(rate)}`, () => {
    const f = fixture({ env: name => name === 'UPLOAD_TIMING_SAMPLE_RATE' ? rate : '2026-12-06T02:30:00Z',
      random: () => { throw new Error('must not sample'); } });
    assert.doesNotThrow(() => f.start().complete(200, false)); assert.equal(f.events.length, 0);
  });
}

for (const until of [undefined, 'invalid', '2026-12-06T01:59:59Z', '2027-12-06T00:00:00Z']) {
  test(`requires a short future expiry ${String(until)}`, () => {
    const f = fixture({ env: name => name === 'UPLOAD_TIMING_SAMPLE_RATE' ? '1' : until });
    f.start().complete(200, false); assert.equal(f.events.length, 0);
  });
}

test('sampling is independent of request data and honors its probability', () => {
  const f = fixture({ random: () => 0.5 }); f.settings.UPLOAD_TIMING_SAMPLE_RATE = '0.1';
  f.start().complete(200, false); assert.equal(f.events.length, 0);
});

test('the gate is read for each request so disabling it stops new samples', () => {
  const f = fixture(); f.start().complete(200, false);
  f.settings.UPLOAD_TIMING_SAMPLE_RATE = '0'; f.start().complete(200, false);
  assert.equal(f.events.length, 1);
});

for (const random of [() => NaN, () => -1, () => 1, () => { throw new Error('private'); }]) {
  test('fails closed when the randomness source fails or is invalid', () => {
    const f = fixture({ random }); assert.doesNotThrow(() => f.start().complete(200, false));
    assert.equal(f.events.length, 0);
  });
}

test('expiry also stops events from requests still running when the gate ends', () => {
  const f = fixture(); f.settings.UPLOAD_TIMING_UNTIL = '2026-12-06T02:00:01Z';
  const m = f.start(); f.advance(2_000); m.complete(200, false);
  assert.equal(f.events.length, 0);
});

test('bounds each isolate to sixty emitted events per monotonic minute', () => {
  const f = fixture(); for (let i = 0; i < 65; i++) f.start().complete(200, false);
  assert.equal(f.events.length, 60); f.advance(60_000); f.start().complete(200, false);
  assert.equal(f.events.length, 61);
});

test('clock, configuration and emission failures never escape into upload behavior', () => {
  for (const overrides of [
    { now: () => { throw new Error('private'); } }, { wallNow: () => { throw new Error('private'); } },
    { env: () => { throw new Error('private'); } }, { emit: () => { throw new Error('private'); } },
  ]) {
    const f = fixture(overrides); assert.doesNotThrow(() => {
      const m = f.start(); m.begin('writes'); m.end('writes'); m.complete(200, false);
    });
  }
});

test('drops backwards/invalid/overlong durations and unsupported status values', () => {
  for (const ms of [-1, NaN, Infinity, 600_001]) {
    const f = fixture(); const m = f.start(); f.advance(ms); m.complete(200, false);
    assert.equal(f.events.length, 0);
  }
  const f = fixture(); f.start().complete(999, false); assert.equal(f.events.length, 0);
});
