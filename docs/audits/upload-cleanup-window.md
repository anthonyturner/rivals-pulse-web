# Cleanup while match uploads arrive

This follows the [database-pressure audit](database-pressure.md). The 30-minute passive window contained **no new upload-slot, upload-write or participant-cleanup calls**. It therefore cannot measure how much cleanup adds to a match upload. The observation and reproducible checks are complete; match-end coverage and request-phase attribution remain open in the linked collection follow-up. No scheduling or cache change is justified by this quiet sample.

## Collection boundary

Source: website commit `a501291b18d7374adaddf747abee069d20400129`. The [upload handler](../../supabase/functions/track-match-history/index.ts) still awaits `purge_expired_participants` after its writes. No application, retention, authentication, rate limit, database setting or deployment changes are part of this report.

The installed Supabase CLI 2.122.0 uses its existing linked Management API access. The configured website project and linked project were checked for equality without retaining either identifier. Exact [collection SQL](upload-cleanup-window.sql) wraps catalog/statistics reads in `BEGIN READ ONLY`, five-second statement timeout, 500 ms lock timeout and `ROLLBACK`. It calls no upload, purge, freeze or rebuild function, resets no counters and generates no product traffic. Its fixed time predicate reads existing scheduler history; it does not schedule work.

A preliminary capture reused the earlier audit collector at 2026-12-06T00:07:57.313081Z. The focused window runs from **2026-12-06T00:09:35.137193Z to 00:39:42.411908Z**, December 5 at 19:09:35–19:39:42 Eastern: **1,807.274 seconds**, rounded to milliseconds. Seven [sanitized snapshots](upload-cleanup-window-snapshots.json) retain the baseline and six later captures at approximately five-minute intervals. The preliminary capture is not part of the focused subtraction.

The collector uses the current database's statistics entries and excludes both its `upload_cleanup_observer` marker and the earlier `audit925_` marker. CASE classification is first-match: non-SELECT/WITH statements are excluded, then cleanup, upload slot, participant/extras/ability/timeline writes, then broad tracked-match references. Mixed-name statements belong only to the first matching family. The broad tracked-match family includes mixed callers and is not a count of upload writes.

Each retained entry has a stable MD5 key of database/role/query/top-level identity, its `stats_since`, call/time/row/block counters and family. No raw SQL, player identifier, match contents, project identifier, credential or backend process identifier is retained. A change in server start, global reset/deallocation count, entry start, missing entry or declining cumulative counter invalidates an unqualified subtraction; new entries require their own `stats_since` within the window. Existing entries' counters include statements that finish between captures, including work that began before the baseline.

Initial PostgreSQL version is 17.6; statement tracking is `top`, I/O timing is off, statistics reset is 2026-07-31T03:17:10.593831Z and deallocations are zero. Nested freeze/delete/lock time is included in the parent purge statement; it is not separately attributed. `rows` is a statement result counter, not the number of source rows examined. Shared-buffer reads/hits are not hosting-cache hits. Neither cumulative maximum nor mean yields HTTP percentiles.

Scheduler aggregates use the slightly broader fixed lower bound **2026-12-06T00:07:57.313081Z**, selected before the focused baseline was known. No scheduler row existed at the focused baseline. The report must distinguish this interval from the focused statement-statistics window. Scheduler rows are selected by start time and joined to current job definitions; an unfinished run has no completed duration. The daily purge schedule is active at `17 3 * * *`; it is not scheduled inside this window. Changes to that schedule or unexpected manual callers would prevent inferring that every purge came from an upload.

Activity groups are instantaneous snapshots of connection state and wait events, including the observer. Five-minute snapshots cannot establish peak concurrency, lock-wait duration or absence of brief contention.

The [initial Edge version metadata](upload-cleanup-edge-versions.json) and [post-window metadata](upload-cleanup-edge-versions-final.json) both record ACTIVE upload version 31 and history-reader versions 1, with unchanged update timestamps and JWT settings. This matches the earlier audit metadata but does not prove exact deployed source identity. Purge and XP-freeze definition fingerprints match the earlier deployed catalog and remain unchanged in all seven focused captures.

## Results

The [machine-readable result](upload-cleanup-window-results.json) passed all integrity checks: 115 entries at both ends, no new or missing entries, stable family/top-level identities and entry starts, nondecreasing counters, and unchanged server/reset/deallocation, cleanup-function and purge-schedule metadata across all seven captures. Every retained call/time/row/block counter had zero delta.

| Statement family | Completed-call delta | Execution-time delta | Mean for this window |
|---|---:|---:|---|
| Participant cleanup | 0 | 0 ms | Not measurable |
| Upload rate slot | 0 | 0 ms | Not measurable |
| Participants write | 0 | 0 ms | Not measurable |
| Extras write | 0 | 0 ms | Not measurable |
| Ability writes | 0 | 0 ms | Not measurable |
| Timeline writes | 0 | 0 ms | Not measurable |
| Broad tracked-match references (mixed callers) | 0 | 0 ms | Not measurable |

Zero completed calls is evidence of a quiet window, not evidence of zero-cost cleanup or spare capacity. It establishes no upload request count, match-end latency, concurrency, cleanup/write ratio or retention-boundary behavior. The historical purge costs in the original audit remain historical evidence, not a measured contribution to a current upload.

The broader scheduler interval contains six successful link-data purges (44.294 ms total) and one successful run each of extended aggregates (1,650.121 ms), community-match aggregates (489.045 ms) and play-time aggregates (272.512 ms). All returned job starts are after the focused baseline, and all returned runs are finished. These are unrelated scheduled jobs, not participant cleanup or upload requests. No participant-purge run appears. None of the seven activity snapshots showed a `Lock` wait; this cannot exclude brief waits between snapshots or attribute a nested wait to cleanup.

The [local analyzer](upload-cleanup-window-analysis.mjs) performs the integrity checks before subtracting successive snapshots, groups matching family/top-level entries and records zero-call means as null. It rejects short or nonchronological windows, malformed/duplicate entries, changed identities or counters and reset/source/schedule changes. It includes a newly visible entry only when its recorded start falls after the previous capture. It emits SQL totals and means, never HTTP percentiles. Reproduce the final result with:

```sh
node --test docs/audits/upload-cleanup-window-analysis.test.mjs
node docs/audits/upload-cleanup-window-analysis.mjs docs/audits/upload-cleanup-window-snapshots.json
```

## Remaining attribution gap

Local access did not establish an authenticated hosting-log/analytics session: no Vercel CLI/config/auth file or named Vercel/Logflare/OTEL credential was found in the inspected environment. This describes this session's access, not a claim that the providers have no logs. Existing upload source logs cleanup errors but has no successful per-request phase timers. Database `top` tracking cannot separate freeze discovery, helper work, deletion and advisory-lock waiting inside purge, or correlate a purge to one upload request.

Consequently this collection cannot provide HTTP request/status rates, response percentiles, actual CDN-hit ratios, per-upload cleanup contribution or nested lock-wait distributions. No new telemetry was silently added. [#930, Measure time spent saving and cleaning up each match upload](https://github.com/anthonyturner/rivals-pulse-web/issues/930) scopes the missing upload measurement: use existing logs first, or separately review bounded opt-in phase timing with no player/session/payload data. It requires explicit sampling/retention, monotonic durations, success/partial/failure coverage and no upload-response changes. Nested database waiting remains a distinct evidence gap if existing metrics cannot explain it. This follow-up is queued, not implemented by this passive collection.

## Verification

The focused collector executed successfully under read-only limits. Dependency installation and `npm run build` passed. Local build ran at 2026-12-06T00:10:15.698095Z–00:10:56.034388Z, including its normal single `/api/heroes` roster fetch. CI/preview builds triggered by the published commits can make the same usual roster fetch; those were not instrumented as HTTP samples. This is observer traffic rather than a demand measurement. No synthetic upload, cache-busting request or load scenario was generated. The analyzer tests first failed with the module absent, then all 21 passed after implementation. They exercise reset/eviction/restart, source/schedule change, missing/new entries, malformed/declining counters, short/nonchronological windows, three-capture accumulation and separate top-level/nested groups. Final live-window analysis passed and exactly reproduces the saved result; both Edge metadata captures also match. The sampler exited successfully after the final capture. Browser tests and manual game checks do not verify this documentation/catalog collection; no application behavior changes.

Single responsibility keeps measurement evidence separate from production behavior. A new application telemetry abstraction was rejected because it would change the running system and needs its own scope; interface substitution, interface segregation and dependency inversion add nothing to a SQL/documentation capture.
