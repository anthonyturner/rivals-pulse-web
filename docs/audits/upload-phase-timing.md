# Measure time spent saving and cleaning up an upload

One ordinary successful upload spent **1,270.3 ms in cleanup out of 4,723.7 ms in the handler: 26.9%**. This is one real observation, not a capacity or fleet-latency result. The temporary experiment is finished and disabled.

The upload handler now has an **off-by-default, time-limited measurement** that separates verification, the upload rate check, writes and awaited cleanup. No completion event contains player, recorder, match, session, token, project, header, payload, SQL or raw-error data. Upload responses, verification, rate accounting, write order and cleanup scheduling remain the same.

Implementation: [upload handler](../../supabase/functions/track-match-history/upload-handler.ts), [timing and fixed serializer](../../supabase/functions/track-match-history/upload-timing.ts), [existing database operations adapter](../../supabase/functions/track-match-history/upload-store.ts). Work: [#930, Measure time spent saving and cleaning up each match upload](https://github.com/anthonyturner/rivals-pulse-web/issues/930).

## Existing evidence and retention

The earlier [passive database window](upload-cleanup-window.md) was quiet and could not attribute cleanup to an upload. Existing authenticated Supabase invocation logs are now verified accessible: the [sanitized aggregate capture](upload-phase-existing-totals.json) covers 2026-12-06T01:16:00Z–02:16:00Z and contains two successful POST invocations, with whole-function execution durations of **4,839 and 5,518 ms**. These are provider totals, not cleanup time, browser response time or a representative latency distribution. No raw invocation was retained.

The [actual organization-plan check](upload-phase-log-retention.json) returned Free. Supabase's [retention documentation](https://supabase.com/docs/guides/observability/logs) maps Free to **one day**. The later [log-drain check](upload-phase-log-drains.json) returned zero configured destinations. No plan, retention setting, drain or database tracking setting was changed. Export only sanitized aggregates needed by the report; do not export raw provider events or request metadata. Provider metadata and pre-existing error logs are outside this new completion-payload allowlist; the collector must not retain them.

The installed CLI remains unchanged. Existing logs were read through the authenticated Management API with explicit whole-second UTC start/end parameters, bounded SQL and a LIMIT. Both HTTP errors and provider query errors must be checked; an empty result alone is not proof of no traffic. Current provider [logging guidance](https://supabase.com/docs/guides/functions/logging) supplies invocation totals but cannot reconstruct internal phases that were never emitted.

## Completion payload

Exactly one `console.info` JSON string is attempted for a selected POST completion. It has only these keys:

| Field | Allowed value |
|---|---|
| `event`, `version`, `route` | Fixed `upload_timing`, `1`, `track-match-history` |
| `outcome` | `success`, `partial`, `auth_rejected`, `rate_rejected`, `invalid_payload`, `failure` |
| `status` | 200, 400, 401, 429, 500 or 503 |
| `total_ms` | Finite 0–600,000 ms |
| `verification_ms`, `upload_slot_ms`, `writes_ms`, `cleanup_ms` | Finite nonnegative milliseconds, or null when skipped |

Times use injected monotonic `performance.now`, rounded to 0.1 ms. The helper rejects backwards/nonfinite/overlong timing and inconsistent phase use rather than logging misleading data. The duration bound is a measurement validity limit, not an upload timeout. Serialization is fixed-field and capped at **512 UTF-8 bytes**. Configuration, random-source, clock, serialization and synchronous logger failures fail closed for measurement and cannot alter upload work or its response. No network request or database write is added by measurement.

`verification_ms` includes existing Overwolf confirmation and recorder hashing. `upload_slot_ms` measures the awaited existing rate-slot RPC. `writes_ms` includes player/match/recorder writes, existing surplus selection/deletion, participant writes and any optional extras/abilities/timelines. `cleanup_ms` measures the awaited purge RPC including network and all nested database work. `total_ms` starts after sampling/configuration and the POST method check, and ends after response creation but before event emission. It includes parsing/fingerprinting and client preparation outside the named phases, so phase totals need not equal the total. None includes the provider's gateway/cold-start accounting or measures the client-observed response latency.

Returned optional recorder/extras/ability/timeline/cleanup errors retain HTTP success and mark `partial`. Authentication refusal is 401; verification-provider outage remains 503/failure; rate refusal retains 429/Retry-After; invalid input remains 400. Hard errors retain 500, including a thrown cleanup exception: the earlier handler only softened a returned purge error. Skipped phases remain null, and an interrupted active phase ends at completion. Existing error-log content is untouched; it never enters the new event.

## Gate, sampling and volume

- `UPLOAD_TIMING_SAMPLE_RATE`: unset/0 disables. Accept a plain finite decimal in [0,1], at most four decimal places; 1 selects every eligible attempt before the cap.
- `UPLOAD_TIMING_UNTIL`: a valid future UTC timestamp no more than **60 minutes** ahead when the request starts. Missing, expired or too-distant expiry disables. Completion rechecks expiry, so requests finishing after it emit nothing.
- Sampling is one injected random choice independent of the request. Invalid/throwing randomness disables that sample.
- Each isolate emits at most **60 events per monotonic minute**: at most 30,720 payload bytes/minute/isolate. This is not a fleet-wide cap. More isolates can emit more; sampling and the fixed expiry are the fleet controls. Cap/sample/expiry omissions bias coverage and are not HTTP request counts.

The gate is read on every POST start, not cached by the timing factory. A sampled in-flight request keeps its selected expiry. Supabase may retain a warmed isolate's environment; clearing a secret is not assumed to update every existing isolate immediately. Expiry remains the hard backstop. No request identity or durable cross-isolate counter is introduced.

## Reviewed rollout and observation

1. Complete exact-head independent QA, focused/full function checks, SDK compatibility check and build before any live deployment. Preserve the current deployed version as the rollback reference. There is no migration or dependency change.
2. Verify authenticated logs access, the current plan/retention and drains. Check the two gate names were absent, or preserve existing settings without printing values. Do not overwrite unrelated secrets. Choose a fixed UTC expiry within 60 minutes and a bounded sampling rate appropriate to the quiet baseline.
3. Set only the two reviewed gate settings immediately before deploying **only `track-match-history`** from the reviewed worktree, keeping `verify_jwt=false`. Verify its deployed version/status. This explicit reviewed pre-merge deployment is needed because observation is a completion gate; waiting for merge-to-deploy would make that gate circular.
4. Observe existing ordinary traffic only. Query provider runtime logs scoped to the exact deployed function/version and the fixed event/route/schema. Retain only explicit window bounds, counts by status/outcome and validated numeric/null phase distributions. Do not retain raw events, resource identifiers or user metadata. Stop at a small useful completed-upload sample or expiry, whichever comes first; do not create production uploads or extend an empty window silently.
5. Query the final scoped version before changing the function version. Record sample size, omissions/cap/expiry limits, success/partial/failure counts and how cleanup compares with the same requests' totals. Two earlier provider totals are not a baseline suitable for a claimed speedup.
6. Clear only the experiment's two gate names. For immediate warmed-isolate disable, redeploy the reviewed code with the gate absent after the final collection; verify version/status. Otherwise fixed expiry is the backstop, not a claim that secret clearing was instantaneous. Confirm unrelated secret names/digests remain unchanged, without exposing values.
7. Keep the issue and pull request open if no valid completed-upload sample is obtained. Do not change acceptance criteria or call synthetic tests a live observation. Merge only after the full issue evidence, posted QA approval and passing checks are present.

If the new version misbehaves, disable the gate and restore the reviewed prior handler version using the supported single-function deployment path. Do not change retention schedules, auth, rate limits, database settings or unrelated secrets to make measurement work.

## Validation and remaining evidence

Focused helper/request tests cover privacy, bounded sampling/expiry/cap, clock/emission failure, success, optional returned/thrown failures, hard errors, rate/auth rejection, skipped phases, surplus deletion and unchanged replies/write order. The two suites have **42 passing tests** (29 timing and 13 request tests). The full function/script suite has **850 passing tests across 122 suites**. `npm run build` passes. A separate strict TypeScript check covers the actual index/store/handler/helper/test boundary against the installed Supabase SDK 2.118.0; no `any` or compatibility cast was added. The platform runtime still uses the existing `@2` import URL. Deno is not installed locally, so that check uses temporary ambient Deno signatures and the installed SDK's types rather than claiming a native Deno check. Native Supabase CLI bundling/deployment also passed.

Exact-head deployment QA approved `0729c5cea69659d4ae939ad857a4c351180b09b9` and all CI checks passed before mutation. Only the two previously absent gate settings were added: sampling 1, fixed expiry 2026-12-06T03:10:20Z. Only `track-match-history` was then deployed from that reviewed source; native CLI bundling/deployment exited successfully. Active version **33** retains `verify_jwt=false`, with custom Overwolf verification unchanged. Downloaded deployed source was compared to the reviewed commit: [all nine runtime source blobs match](upload-phase-source-verification.json). The old version 31's six downloaded source files also matched the pre-change default branch and were privately retained for rollback, without copying raw source into the report.

The [existing-traffic phase observation](upload-phase-live-results.json) covers **2026-12-06T02:40:44Z–03:03:52Z**, ending at the first useful completed-upload sample before the fixed expiry. The authenticated aggregate query returned HTTP 200 without query errors and retained **one status-200 success**, with all phases present, zero observed partial/failure groups and one paired total/cleanup sample:

| Measured handler phase | Observed milliseconds |
|---|---:|
| Total | 4,723.7 |
| Verification and recorder hashing | 31.6 |
| Upload rate slot | 481.6 |
| Writes and tracked-match pruning | 2,934.2 |
| Awaited participant cleanup | 1,270.3 |

Cleanup took **26.892% of that same completion event's handler total**. The named phase sum is 6.0 ms below the total; this gap includes unassigned handler work and rounding, not a separately measured phase. This demonstrates real per-upload attribution, not a representative performance baseline. The sample has **N=1**: it establishes no fleet percentiles, capacity, concurrency, retention-boundary behavior or proven optimization. The aggregate artifact retains provider-computed quantile fields; with one sample they all describe the same event and must not be presented as fleet p50/p95.

The [independently scoped provider invocation aggregate](upload-phase-live-invocations.json) for the same window/version contains one status-200 POST and one whole-function execution duration of 4,837 ms. There is no retained request identity, so the two aggregate sources are not a record-level correlation or a basis for subtracting their totals as overhead. No product requests were generated to obtain either sample.

The [rollout/disablement record](upload-phase-rollout.json) verifies both experiment settings were removed at **03:07:27.072Z**, restoring the original setting names. The same reviewed code was deployed with the gate absent, yielding **version 35, ACTIVE, `verify_jwt=false`**, verified at **03:08:36.927Z**. Both gate names are absent, so later requests on that deployment take the tested disabled path. No generated upload was used to check disablement; the proof is configuration, reviewed code/default-off tests and deployment metadata. Fixed expiry at 03:10:20Z also bounds any earlier in-flight/warmed measurement. No other secret write or database setting change was issued.

**Operational evidence limitation:** the initial secret metadata journal selected a nonexistent `digest` property; the API names its hashes `value`. Consequently there is no valid full start-to-end baseline for unrelated secret-value hashes, and none is claimed. The experiment's own two setting hashes were checked against their expected values before removal. Actual unrelated hashes were then compared **immediately before and after removal** and matched. This corrects the earlier journal assertion rather than treating a missing property as proof. Only the two named temporary settings were written and removed. The narrow evidence correction is retained explicitly for review.

The [read-only settings check](upload-phase-nested-metrics.sql) and [capture](upload-phase-nested-metrics.json) at 2026-12-06T03:02:40.578715Z show statement tracking `top`, function tracking `none`, `log_lock_waits=on` and `deadlock_timeout=1s`. Existing PostgreSQL logs can therefore signal long waits; lock observability is not entirely absent. The [database-wide lock-message aggregate](upload-phase-lock-logs.json), 02:40:00Z–03:03:00Z, contains zero `still waiting for` and zero `acquired…after` messages. It does not attribute a wait to an upload or purge, cover all waits below one second, or establish a complete wait distribution. A cleanup RPC duration includes nested freeze/delete/lock costs but cannot split them. No database tracking/logging setting was changed. There is no capacity, scheduling or cache conclusion yet.

Single responsibility separates the fixed event/budget from upload decisions. Dependency injection exposes only the existing database operations and platform clocks, so privacy and response behavior are tested without network/player data. A generic telemetry framework or persistent metrics store would add unrelated responsibilities and was deliberately omitted. No changelog entry: internal opt-in measurement, no player-visible behavior change.
