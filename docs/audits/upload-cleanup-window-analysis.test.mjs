import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeSnapshots } from './upload-cleanup-window-analysis.mjs';

function fixtures() {
  const start = {
    collector: 'upload_cleanup_observer', observed_at: '2026-12-06T00:00:00Z',
    postgres_version: '17.6', server_started_at: '2026-07-01T00:00:00Z',
    statement_tracking: 'top', track_io_timing: 'off',
    statement_statistics: { dealloc: 0, stats_reset: '2026-07-31T00:00:00Z' },
    cleanup_function: [{ name: 'purge', definition_md5: 'same' }], purge_schedule: [],
    statements: [{ family: 'cleanup', toplevel: true, entry_key: 'a'.repeat(32),
      stats_since: '2026-08-01T00:00:00Z', calls: 4, total_exec_ms: 100,
      rows: 4, shared_blks_read: 1, shared_blks_hit: 12, temp_blks_written: 0 }],
  };
  const end = structuredClone(start);
  end.observed_at = '2026-12-06T00:30:01Z';
  end.statements[0].calls = 6;
  end.statements[0].total_exec_ms = 160;
  end.statements[0].rows = 6;
  return [start, end];
}

test('subtracts stable statement counters without inventing latency percentiles', () => {
  const result = analyzeSnapshots(fixtures());
  assert.equal(result.duration_seconds, 1801);
  assert.equal(result.families[0].calls, 2);
  assert.equal(result.families[0].total_exec_ms, 60);
  assert.equal(result.families[0].mean_exec_ms, 30);
  assert.equal('p95' in result.families[0], false);
});

test('keeps a quiet window as zero calls with no fabricated mean', () => {
  const samples = fixtures();
  samples[1].statements = structuredClone(samples[0].statements);
  assert.equal(analyzeSnapshots(samples).families[0].mean_exec_ms, null);
});

test('includes a genuinely new entry only from its in-window start', () => {
  const samples = fixtures();
  const entry = structuredClone(samples[1].statements[0]);
  entry.entry_key = 'b'.repeat(32);
  entry.stats_since = '2026-12-06T00:15:00Z';
  entry.calls = 1;
  entry.total_exec_ms = 20;
  samples[1].statements.push(entry);
  const result = analyzeSnapshots(samples);
  assert.equal(result.integrity.new_entries, 1);
  assert.equal(result.families[0].calls, 3);
  assert.equal(result.families[0].total_exec_ms, 80);
});

for (const [name, mutate] of [
  ['global reset', (samples) => { samples[1].statement_statistics.stats_reset = '2026-12-06T00:10:00Z'; }],
  ['entry eviction', (samples) => { samples[1].statement_statistics.dealloc = 1; }],
  ['server restart', (samples) => { samples[1].server_started_at = '2026-12-06T00:10:00Z'; }],
  ['function change', (samples) => { samples[1].cleanup_function[0].definition_md5 = 'changed'; }],
  ['schedule change', (samples) => { samples[1].purge_schedule.push({ active: true }); }],
  ['missing entry', (samples) => { samples[1].statements = []; }],
  ['counter decline', (samples) => { samples[1].statements[0].shared_blks_hit = 0; }],
  ['entry reset', (samples) => { samples[1].statements[0].stats_since = '2026-12-06T00:01:00Z'; }],
  ['family change', (samples) => { samples[1].statements[0].family = 'participants_write'; }],
  ['top-level change', (samples) => { samples[1].statements[0].toplevel = false; }],
  ['short window', (samples) => { samples[1].observed_at = '2026-12-06T00:10:00Z'; }],
  ['nonchronological capture', (samples) => { samples[1].observed_at = samples[0].observed_at; }],
  ['malformed counter', (samples) => { samples[1].statements[0].calls = '6'; }],
  ['missing reset metadata', (samples) => { samples[0].statement_statistics = {}; samples[1].statement_statistics = {}; }],
  ['duplicate identity', (samples) => { samples[1].statements.push(structuredClone(samples[1].statements[0])); }],
]) {
  test(`rejects ${name} instead of reporting an unqualified delta`, () => {
    const samples = fixtures();
    mutate(samples);
    assert.throws(() => analyzeSnapshots(samples));
  });
}

test('rejects a newly visible entry whose history predates the previous capture', () => {
  const samples = fixtures();
  const entry = structuredClone(samples[1].statements[0]);
  entry.entry_key = 'b'.repeat(32);
  samples[1].statements.push(entry);
  assert.throws(() => analyzeSnapshots(samples));
});

test('accumulates successive deltas and a new middle entry without double counting', () => {
  const [start, end] = fixtures();
  const middle = structuredClone(start);
  middle.observed_at = '2026-12-06T00:15:00Z';
  middle.statements[0].calls = 5;
  middle.statements[0].total_exec_ms = 120;
  const born = structuredClone(middle.statements[0]);
  born.entry_key = 'b'.repeat(32);
  born.stats_since = '2026-12-06T00:10:00Z';
  born.calls = 1;
  born.total_exec_ms = 10;
  middle.statements.push(born);
  end.statements.push({ ...born, calls: 3, total_exec_ms: 50 });
  const result = analyzeSnapshots([start, middle, end]);
  assert.equal(result.integrity.new_entries, 1);
  assert.equal(result.families[0].calls, 5);
  assert.equal(result.families[0].total_exec_ms, 110);
});

test('keeps top-level and nested entries in separate groups', () => {
  const samples = fixtures();
  for (const sample of samples) {
    const nested = structuredClone(sample.statements[0]);
    nested.entry_key = 'b'.repeat(32);
    nested.toplevel = false;
    sample.statements.push(nested);
  }
  const result = analyzeSnapshots(samples);
  assert.equal(result.families.length, 2);
  assert.deepEqual(result.families.map((family) => [family.toplevel, family.calls]), [[false, 2], [true, 2]]);
});
