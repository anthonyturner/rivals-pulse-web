import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const counters = ['calls', 'total_exec_ms', 'rows', 'shared_blks_read', 'shared_blks_hit', 'temp_blks_written'];
const rounded = (value) => Math.round(value * 1_000_000) / 1_000_000;

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

function timestamp(value) {
  requireCondition(typeof value === 'string' && Number.isFinite(Date.parse(value)), 'Invalid timestamp');
  return Date.parse(value);
}

function canonical(value) {
  if (Array.isArray(value)) return JSON.stringify(value.map(canonical).sort());
  if (value !== null && typeof value === 'object') {
    return JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))));
  }
  return JSON.stringify(value);
}

function entriesOf(snapshot) {
  requireCondition(Array.isArray(snapshot.statements), 'Missing statements');
  const entries = new Map();
  for (const entry of snapshot.statements) {
    requireCondition(typeof entry.entry_key === 'string' && /^[a-f0-9]{32}$/.test(entry.entry_key), 'Invalid entry key');
    requireCondition(!entries.has(entry.entry_key), 'Duplicate entry key');
    requireCondition(typeof entry.family === 'string' && typeof entry.toplevel === 'boolean', 'Invalid statement family');
    requireCondition(timestamp(entry.stats_since) <= timestamp(snapshot.observed_at), 'Entry starts after capture');
    for (const counter of counters) {
      requireCondition(typeof entry[counter] === 'number' && Number.isFinite(entry[counter]) && entry[counter] >= 0,
        `Invalid ${counter}`);
      if (counter !== 'total_exec_ms') requireCondition(Number.isSafeInteger(entry[counter]), `Unsafe ${counter}`);
    }
    entries.set(entry.entry_key, entry);
  }
  return entries;
}

export function analyzeSnapshots(snapshots) {
  requireCondition(Array.isArray(snapshots) && snapshots.length >= 2, 'Need at least two snapshots');
  const baseline = snapshots[0];
  const last = snapshots.at(-1);
  timestamp(baseline.server_started_at);
  timestamp(baseline.statement_statistics?.stats_reset);
  requireCondition(Number.isSafeInteger(baseline.statement_statistics?.dealloc)
    && baseline.statement_statistics.dealloc >= 0, 'Invalid deallocation count');
  requireCondition(Array.isArray(baseline.cleanup_function) && baseline.cleanup_function.length > 0
    && Array.isArray(baseline.purge_schedule), 'Missing function or schedule metadata');
  const duration = (timestamp(last.observed_at) - timestamp(baseline.observed_at)) / 1000;
  requireCondition(duration >= 1800, 'Observation window must be at least 1,800 seconds');
  const baselineEntries = entriesOf(baseline);
  let previous = baseline;
  let previousEntries = baselineEntries;
  let newEntries = 0;
  const totals = new Map();

  for (const snapshot of snapshots) {
    requireCondition(snapshot.collector === 'upload_cleanup_observer', 'Wrong collector');
    for (const field of ['postgres_version', 'server_started_at', 'statement_tracking', 'track_io_timing',
      'statement_statistics', 'cleanup_function', 'purge_schedule']) {
      requireCondition(snapshot[field] !== undefined && canonical(snapshot[field]) === canonical(baseline[field]),
        `Changed ${field}`);
    }
    const entries = entriesOf(snapshot);
    if (snapshot === baseline) continue;
    requireCondition(timestamp(snapshot.observed_at) > timestamp(previous.observed_at), 'Captures must be chronological');
    for (const key of previousEntries.keys()) requireCondition(entries.has(key), 'Statistics entry disappeared');
    for (const [key, entry] of entries) {
      const prior = previousEntries.get(key);
      if (prior) {
        requireCondition(prior.family === entry.family && prior.toplevel === entry.toplevel
          && prior.stats_since === entry.stats_since, 'Statement identity or start changed');
      } else {
        requireCondition(timestamp(entry.stats_since) >= timestamp(previous.observed_at), 'New entry predates previous capture');
        newEntries++;
      }
      const familyKey = `${entry.family}:${entry.toplevel}`;
      if (!totals.has(familyKey)) totals.set(familyKey, { family: entry.family, toplevel: entry.toplevel,
        ...Object.fromEntries(counters.map((counter) => [counter, 0])) });
      const total = totals.get(familyKey);
      for (const counter of counters) {
        const delta = entry[counter] - (prior?.[counter] ?? 0);
        requireCondition(delta >= 0, `Declining ${counter}`);
        total[counter] += delta;
      }
    }
    previous = snapshot;
    previousEntries = entries;
  }
  const families = [...totals.values()].sort((a, b) => a.family.localeCompare(b.family)
    || Number(a.toplevel) - Number(b.toplevel)).map((total) => ({
    ...total, total_exec_ms: rounded(total.total_exec_ms),
    mean_exec_ms: total.calls > 0 ? rounded(total.total_exec_ms / total.calls) : null,
  }));
  return {
    observed_from: baseline.observed_at, observed_to: last.observed_at,
    duration_seconds: rounded(duration),
    integrity: { valid: true, snapshots: snapshots.length, baseline_entries: baselineEntries.size,
      final_entries: previousEntries.size, new_entries: newEntries },
    families,
  };
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  requireCondition(process.argv.length === 3, 'Usage: node upload-cleanup-window-analysis.mjs <snapshots.json>');
  const snapshots = JSON.parse(await readFile(process.argv[2], 'utf8'));
  process.stdout.write(`${JSON.stringify(analyzeSnapshots(snapshots), null, 2)}\n`);
}
