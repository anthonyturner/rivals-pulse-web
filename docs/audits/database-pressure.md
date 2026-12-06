# Which requests create database pressure?

Audit date: 2026-12-05. This is an evidence report, with no application, SQL, cache, authentication or retention changes.

A match upload does more than save a match: it makes several database calls and then waits for shared retention cleanup. That cleanup is the first place to investigate when many players finish together. Public statistics also account for substantial historical database time, despite existing hosting cache policy. Player-details reads can search and expand stored scoreboards before returning their capped answer. None of this yet establishes a current capacity limit.

**Shared-cache decision: evidence insufficient.** Redis could reuse repeated reads, but cannot remove upload writes, freeze-before-delete work or synchronized client arrivals. First separate those costs and verify existing cache hits. No purchase or Redis implementation is recommended by this audit.

## Evidence boundary and versions

- **Source inspection:** website commit `4b0bd40a` (the full commit is in the [source link](https://github.com/anthonyturner/rivals-pulse-web/tree/4b0bd40a)); linked paths below refer to this audit's unchanged base files. A migration describes source behavior, not automatic proof of the deployed definition.
- **Production observation:** the lead collected sanitized existing PostgreSQL statistics through the already installed Supabase CLI 2.122.0 Management API, in a read-only transaction with a five-second statement timeout and 500 ms lock timeout. No product endpoint was called and no upload or maintenance function was executed. See [database-pressure-runtime.json](database-pressure-runtime.json). Capture: 2026-12-05T10:09:49.769589Z, PostgreSQL 17.6, pg_stat_statements 1.11, tracking `top`, I/O timing off. The configured project and CLI-linked project were checked for equality without retaining their identifiers.
- Database function signatures and definition fingerprints were observed; migration versions include `20261109000000` (verified history) and `20261115130000` (XP-preserving purge), plus `20261113160000` from an unmerged repair branch. Presence of migration records is not a byte-for-byte source comparison. Current Edge Function bundle/source and Vercel deployed commit/cache behavior still need independent evidence.
- **Companion simulation:** merged app commit [8950cb64b979cd78bcdd2b4e442dc6d7c101c0aa](https://github.com/anthonyturner/rivals_pulse/blob/8950cb64b979cd78bcdd2b4e442dc6d7c101c0aa/docs/audits/request-bursts.md), with [results](https://github.com/anthonyturner/rivals_pulse/blob/8950cb64b979cd78bcdd2b4e442dc6d7c101c0aa/docs/audits/request-bursts-results.json): 15 network-free scenarios, 137,720 synthetic starts, at most 1,000 clients over two hours. These are arrivals, not production traffic, SQL calls or measured concurrency.

Additional read-only catalog evidence at 2026-12-05T10:12:13.436311Z is in [database-pressure-catalog.json](database-pressure-catalog.json): 13 deployed indexes, active cron schedules and a preceding-24-hour job summary. Statement statistics reset at 2026-07-31T03:17:10.593831Z, with zero deallocations reported. [Edge metadata](database-pressure-edge-versions.json) records ACTIVE upload version 31 and both history readers version 1; `verify_jwt=false` uses the custom Overwolf verification described below, not anonymous access. Version/timestamp metadata does not identify an exact source commit.

The exact existing collectors are retained as [initial snapshot SQL](database-pressure-runtime-snapshot.sql), [follow-up SQL](database-pressure-runtime-followup.sql) and [catalog SQL](database-pressure-runtime-catalog.sql); they were not executed again when added to this report. The main family classifier filters `pg_stat_statements` to the current database's `dbid` and excludes query text containing `audit925_`. Its CASE uses first-match precedence: non-SELECT/WITH statements first, then named functions in the recorded order, then broad freeze/rebuild/rate-slot/table references. A statement mentioning several names belongs only to the first matching family. Groups retain `toplevel`; observed tracking was `top`, so nested work is not separately attributed. Follow-up upload-slot and non-SELECT breakdowns use their own recorded filters, without the main classifier's audit exclusion. These are SQL-name-reference groups with mixed callers, not exact HTTP request attribution. The cron summary includes runs whose **start time** is within the preceding 24 hours, joins current job definitions, and groups by job name/status; it is not an HTTP observation window or a sample selected by completion time.

GitHub hosting metadata records Production deployment [8128881543](https://api.github.com/repos/anthonyturner/rivals-pulse-web/deployments/8128881543), created 2026-11-28T11:46:11Z, at `4b0bd40ad1023b9912c4dca58a69c6a34d65e919`, matching the inspected website source. This is a deployment record, not a cache-hit observation or independent verification of content served by the host. No audit or load requests were generated against public APIs. The standard build's existing sitemap step did make its normal single `/api/heroes` roster fetch; it was not used as a timing/cache sample.

## 1. Upload and retention, first

The request is `POST /functions/v1/track-match-history`. The desktop outbox sends one match at a time per PC, not one at a time across the fleet.

### Database calls behind one request

The [upload handler](../../supabase/functions/track-match-history/index.ts) performs these sequential API operations after [Overwolf identity verification](../../supabase/functions/_shared/overwolf-identity.ts). A syntactically valid session token causes one external Overwolf verification request (five-second timeout); missing/invalid tokens stop before database work.

| Order | Operation | Calls and branch |
|---|---|---|
| 1 | `claim_upload_slot` | One RPC. Limit 30 uploads per recorder per hour. A refused upload stops here with 429/Retry-After, but still paid verification and rate-check cost. Body validation follows this slot, so invalid authenticated payloads can also consume a slot. |
| 2 | `players` upsert, returning id | One request. |
| 3 | `tracked_matches` upsert, returning id | One request. Repeat uploads still write. |
| 4 | `tracked_match_recorders` upsert | One request; errors logged and swallowed by the [recorder writer](../../supabase/functions/track-match-history/tracked-match-recorder.ts). |
| 5 | Surplus tracked-match id lookup | One select ordered by played_at then id, offset 5,000, at most 100 rows. [Limits](../../supabase/functions/track-match-history/tracked-match-retention.ts). |
| 5a | Delete returned surplus ids for that player | Zero or one request. The ordinary surplus is one; cap bounds one catch-up batch, not rows examined. |
| 6 | `record_match_participants` | One RPC, fingerprint lock and participant writes/deduplication inside it. |
| 6a | `record_match_extras` | Zero or one RPC, when parsed extended data exists. |
| 6b | `record_match_ability_uses` | Zero or one RPC, for nonempty ability data. |
| 6c | `record_match_hero_timelines` | Zero or one RPC, for nonempty timeline data. |
| 7 | `purge_expired_participants` | One awaited RPC on every completed full upload path. Failure is logged without failing the already stored upload. |

**Total: seven mandatory database API operations plus up to four optional operations = seven to eleven.** These are HTTP-to-database API calls, not individual SQL statement counts. RPCs execute multiple statements and triggers may add work. Earlier hard failures stop later stages; optional recorder/extras/ability/timeline and purge failures can leave an HTTP success with incomplete optional work. Earlier successful calls are separate transactions, not one atomic upload. A retry can repeat work.

### What cleanup actually does

The latest [purge definition](../../supabase/migrations/20261115130000_hero_xp_carry_overs.sql) first groups participants by half-season and checks each oldest time against retention. For each due half-season it calls the hero aggregate rebuild with freeze=true. Then it calls five freeze helpers: extended figures/kills/abilities, hero pairs, triple-support/team-lineups, switch-ins and linked-account hero XP. Only afterwards does it delete expired participants, kills and timelines. Participant figures/abilities follow their foreign-key cascade.

Retention means after the following half-season ends, or six months after the match, whichever comes first; the [predicate](../../supabase/migrations/20261030000000_hero_aggregates.sql) is authoritative. A scheduler is also declared by the original [participants migration](../../supabase/migrations/20261009000000_participants.sql). Do not infer the deployed schedule from that declaration alone.

| Condition | Work source proves | Work not yet measured separately |
|---|---|---|
| Ordinary upload, no data due | Calls all freeze helpers; due-season discovery and delete predicates still inspect data. XP helper takes its global advisory lock and loops linked accounts even if none has expiring matches. | Scan time, rows examined, lock wait and total endpoint overhead. No evidence of a full rebuild on every upload. |
| Concurrent uploads | Each can invoke the sweep. Rebuild helpers have aggregate-family global locks; XP helper has its own global lock. Recorder and fingerprint locks protect different scopes. | Whether real arrivals overlap these locks or create a queue; deadlocks=0 does not mean no waits. |
| First retention boundary | Due families can rebuild and freeze while source rows remain; XP totals and bonus chains are preserved before cascade/delete. | Rebuild/freeze/delete time, deleted rows, temporary I/O and waiting per family. |
| Further sweeps of a frozen season | Rebuild helpers lock, then can return for already frozen/no-source seasons. | Cost of repeated eligibility work and remaining late rows. |

The observed historical purge family has 935 calls and 396,575.658 ms cumulative execution, mean 424.145 ms and maximum 2,104.056 ms. That is meaningful evidence to prioritize measurement; it cannot distinguish scheduled sweeps from upload sweeps or prove the current upload latency contribution.

The observed active daily purge schedule is `17 3 * * *`; its one run in the 24-hour catalog window succeeded in 845.091 ms. The seven hourly aggregate jobs are staggered at minutes 7, 13, 17, 37, 43, 47 and 53. Each has 24 successful runs in that window, with per-job mean durations ranging from 167.563 to 1,432.610 ms and the largest maximum 2,115.108 ms. These are actual scheduled-job durations, not HTTP response times. No failed status appears in that returned sample; it does not establish absence of all upload failures or waits.

**Alternatives to measure, not implement:** a scheduled worker could amortize repeated scans, but requires verified job health, bounded deletion delay and recovery when cron fails. A coordinated due-work gate could avoid simultaneous duplicate cleanup, but must preserve freeze-before-delete and eventual retention even if the gate/worker fails. Merely skipping cleanup on contention without a retry guarantee is inadequate. One database transaction must still freeze all affected families/XP before deleting their inputs. No retention guarantee is relaxed here.

## 2. Private player-history requests

Both named Edge Functions use [verified endpoint handling](../../supabase/functions/_shared/overwolf-endpoint.ts), so preflight/wrong methods and failed identity stop before their handler's database call. POST responses use no shared-cache policy in this wrapper; never assume authenticated responses are safe to publish. Invalid input is rejected before the read RPC.

| Request | API fanout | Internal database work |
|---|---|---|
| `POST /functions/v1/read-match-history` | One `read_own_tracked_matches` RPC after verification. | `take_link_app_call('history', recorder,120)` first; then join recorder ownership to tracked matches, optional recorded_at cursor, newest recorded_at first, maximum 500 matches. |
| `POST /functions/v1/read-player-scoreboard` | One `read_player_scoreboard_lines` RPC after verification and UID validation; maximum 500 returned lines. | `take_link_app_call('scoreboard',recorder,240)` first; own performance JSON UID lookup plus matching scoreboard JSON containment, lateral array expansion, UID equality, union, match deduplication and newest-time sort before final cap. |

The [history SQL](../../supabase/migrations/20261109000000_verified_match_history_reads.sql) uses verified recorder ownership for own-history; a caller cannot ask for another uploader by name. Scoreboard access is a separately verified/rate-limited lookup, returning only match key/K/D/A, not the entire payload. String and safe numeric UIDs are both recognized. The listed-scoreboard branch can examine many stored rows/entries before returning 500. A response cap is not a scan cap.

The [shared rate limiter](../../supabase/migrations/20261101040000_refresh_linked_player.sql) itself locks by kind+recorder, deletes expired log rows for that kind, counts the caller's window and inserts accepted attempts. Refused calls still do database work. A future cache that bypasses this call changes rate-limit accounting and needs an explicit design.

### Index evidence reused, without repeating the old work

Historical app [#859, Add an index review and analysis views to the match database](https://github.com/anthonyturner/rivals_pulse/issues/859) is open. Its refinement lists player identity/normalized-name indexes, tracked_matches `(player_id,match_uid)` and `(player_id,played_at desc)`, participants fingerprint/UID/name/time indexes, and upload-log recorder/time indexes. Its suggested EXPLAIN deliberately disables sequential scans to show index eligibility. That is historical source review, not a representative deployed plan or proof that the planner should use those indexes.

Current own-history instead joins `tracked_match_recorders`, whose [migration](../../supabase/migrations/20261109000000_verified_match_history_reads.sql) adds `(recorded_by,recorded_at desc)`, but sorts/filters `tm.recorded_at`. Its cap is 500 returned matches, while per-player retention is now 5,000, so the old “at most 500 candidate rows” justification cannot be transferred. The scoreboard JSON expression and containment branches likewise need current deployed index/plan evidence. No new index or SQL rewrite is prescribed from source suspicion.

The deployed catalog confirms those recorder and tracked-match indexes, and contains no expression index on the performance UID or GIN index on tracked-match JSON. The lead executed two reviewed **EXPLAIN-only** underlying SELECTs, with synthetic unmatched constants, the normal planner, no ANALYZE and no rate-writing RPC. [Exact SQL](database-pressure-explain.sql) and [full plans](database-pressure-plans.json) are retained. Own-history chooses the recorder index, tracked-match primary-key nested loop, then sort (total cost 4.39 planner units). Scoreboard chooses sequential scans for both tracked-match branches, array expansion, union, sort/unique and final sort/limit (total cost 303.38 planner units). These costs are not milliseconds; sequential scans on this small dataset are not by themselves a defect. The synthetic nonnumeric UID omits the numeric-UID alternative, and the own-history probe uses a null cursor. Neither plan executes rows or establishes representative player cost; cursor/skew/numeric branches remain unmeasured.

**Required representative follow-up:** on a sanitized isolated copy with deployed schema/indexes, inspect normal planner choices for missing, median and high-history players, null/incremental cursors, string/safe-numeric UIDs and duplicate uploader scoreboards. Record candidate rows, JSON entries, sort/dedup rows, buffers and execution. EXPLAIN-only synthetic missing-player estimates cannot establish high-history cost.

A history cache must bind verified access, cursor, response version and query to its key. Own-history must also bind recorder ownership. Upload/replacement, forget-player, account/link deletion and retention require deletion/invalidation behavior before reuse. Repeated reads need a demonstrated reuse window; the app currently requests newer data even after showing its local cached matches. Do not invent a new freshness delay as part of this audit.

## 3. Public statistics and current cache

[Hero-pairs route](../../api/hero-pairs.ts), [hero-stats route](../../api/hero-stats.ts) and the [response wrapper](../../src/server/http/vercel-api.ts) declare `s-maxage=300, stale-while-revalidate=3600` for success; errors/wrong methods are `no-store`. This is CDN policy, not observed hits. Browser `max-age` is not declared here. Source query parsing uses the first halfSeason/mode value; semantically equal query variants need not share a CDN key.

| Request reaching origin | Database API fanout |
|---|---|
| `GET /api/hero-pairs` | [Pair reader](../../src/server/heroes/pairs/hero-pairs-read.ts): P nonempty 1,000-row pages plus one empty terminating page of `read_hero_pairs`, and one concurrent `read_hero_stats`: P+2 calls. Empty pairs still costs two. At most 200 pair requests before failure, plus stats. A below-1,000 PostgREST cap increases pages. Invalid mode skips pair reads but still reads stats. halfSeason filtering happens after fetching rows. |
| `GET /api/hero-stats` | [Stats reader](../../src/server/heroes/stats/hero-stats-read.ts): one `read_hero_stats`. If source has heroes, also paged `hero_content` role selects through the [catalog reader](../../src/server/heroes/catalog/hero-store.ts), 500 rows/page, stopping on a short page. With fewer than 500 heroes this is one additional call; with none it is zero. Invalid season/mode still reads the source. |
| CDN hit of either | Can avoid origin/database work, but no measured hit ratio is available yet. Concurrent misses can still duplicate origin reads; no shared in-process request coalescing is established by these readers. |

Pairs fetch stats even when another simultaneous hero-stats request asks for the same source; there is no request-shared stats cache in this code. A default pairs request and a default stats request reaching origin cost P+3+catalog-page calls together. Existing hourly aggregate rebuilds are separate scheduled write workloads; caching their reads does not remove rebuilding.

The cache wrapper is not a database cache: [matchups](../../src/server/heroes/matchups/hero-matchups-read.ts) calls the pair reader directly and adds a `read_hero_matchups` RPC, so a default `/api/hero-matchups` origin request costs P+3 database calls. Synergies also calls the pair reader directly. Trio, lineup, specialist and switch-in readers call the stats-source reader directly; those internal calls do not traverse the cached `/api/hero-stats` HTTP route. The [community status reader](../../src/server/community/community-hero-stats-status.ts) likewise calls the hero-stats library. Outer HTTP responses can still be cached by their own handlers. The [Angular service](../../src/app/features/insights/hero-stats.service.ts) uses HTTP `/api/hero-stats`, including during rendering; no direct SSR-only library call was identified in the scoped callsites. Express mounts library calls through its own response helper in [server.ts](../../src/server.ts). Count reuse at the actual outer request boundary; never assume these library calls inherit the CDN headers of another route.

The companion app consumes static Pulse Atlas files, not these APIs per PC. Its unchanged manifest hashes avoid dataset downloads. The feed generator calls public APIs centrally; database demand must not be multiplied by the number of static-file consumers. Server-rendered site pages may call their own API through hosting; the [architecture](../architecture.md) describes a separate function call and five-minute successful-page cache, but deployment/hit evidence remains required.

## 4. Available baseline

These are existing-database statement statistics, not generated load. Dataset sizes are estimates from pg_stat_user_tables at the capture: participants 10,725; tracked_matches 1,346; tracked_match_recorders 1,337; hero_pair_aggregates 10,956; kills 23,767; timelines 6,589. They are neither unique-player counts nor an isolated test dataset.

| SQL-reference family | Calls | Cumulative execution ms | Weighted mean ms | Maximum statement ms |
|---|---:|---:|---:|---:|
| read_hero_stats | 6,420 | 548,220.042 | 85.393 | 410.990 |
| read_hero_matchups | 2,426 | 534,195.630 | 220.196 | 782.134 |
| purge_expired_participants | 935 | 396,575.658 | 424.145 | 2,104.056 |
| read_hero_pairs | 4,382 | 366,348.183 | 83.603 | 1,122.030 |
| record_match_participants | 898 | 35,334.156 | 39.348 | 176.711 |
| record_match_extras | 617 | 23,831.185 | 38.624 | 106.765 |
| record_match_hero_timelines | 448 | 15,175.635 | 33.874 | 84.169 |
| read_own_tracked_matches | 239 | 11,657.176 | 48.775 | 282.580 |
| record_match_ability_uses | 600 | 6,657.555 | 11.096 | 51.429 |
| read_player_scoreboard_lines | 5 | 353.830 | 70.766 | 198.215 |

Families classify top-level SQL by references to known names; they may include maintenance, tests or administrative calls. Their first-entry timestamps differ (October 27–November 11 for these families), entries may span source revisions, and entry-start is not last-execution time. Do not divide counts by a shared observation window and call the result HTTP traffic. Nested functions are not individually tracked under `top`; do not sum hypothetical nested costs into the observed parent. Maximum and mean are not percentiles. Five scoreboard calls are far too little to establish its growth behavior. Broad unmatched families are retained in the JSON but not assigned to product paths. In particular, the collector's `other_or_administrative_statement` name includes INSERT/UPDATE/DELETE and session/DDL commands: it does not establish that all those costs are administrative or irrelevant to product traffic.

### Short current-window comparison

The [follow-up snapshot](database-pressure-followup.json) at 2026-12-05T10:17:03.830658Z is 434.061069 seconds after the first. Purge increased by one call/1,128.914 ms; participants by one/62.106 ms; extras by one/44.743 ms; ability uses by one/16.308 ms; timelines by one/33.697 ms; tracked-match references by two/124.888 ms; recompute references by one/1,033.595 ms. All named read families had zero new calls. This is not enough to infer read demand or prove the changed calls belong to one upload: there is no HTTP correlation. The observer's catalog/plan queries and the standard build roster fetch also fall in this window. It is a short, quiet sample, not the requested 30-minute endpoint baseline. A separately selected cumulative upload-slot family reports 903 calls/18,114.885 ms/20.061 ms mean at the second snapshot; no comparable first capture was selected, so no delta is claimed.

| Requested baseline | Available evidence | Missing/limit |
|---|---|---|
| Request rate/concurrency | Companion synthetic arrivals; database connection snapshot below. | No 30-minute existing-HTTP-traffic sample, match-end correlation or request concurrency. |
| p50/p95/p99 response latency | None. | SQL mean/max cannot supply HTTP percentiles or identity/network duration. |
| Execution counts/cumulative database time | Table above and per-family entry timestamps in JSON. | No common current window; nested phase attribution absent. |
| Query plans | Two natural-planner deployed EXPLAIN estimates with synthetic unmatched parameters, catalog and exact SQL attached. | Representative data/execution plans, incremental cursor and numeric UID still needed; no forced-index proof accepted. |
| Locks | Deployed XP freeze reports a direct advisory lock; parent purge has no direct lock but calls helpers. | No historical wait durations, waiter attribution or retention-boundary comparison. |
| Connections | 16 backends at capture: 14 client backends (one active/13 idle), cron launcher and pg_net worker. | Includes observer; snapshot is not peak, pool saturation or capacity. |
| Errors | Database cumulative 0 deadlocks/475 rollbacks since database stats reset 2026-07-24. | Rollbacks include intentional transactions and are not endpoint errors. No status/error-rate sample. |
| Actual cache hits | Database shared-buffer hit/read counters available. | Buffer hits are not HTTP/CDN/Redis hits; no actual route-cache hits. |

## 5. Bounded isolated scenarios (not run)

No non-production HTTP/load scenarios ran. The exact missing access is an already isolated disposable backend with matching deployed migrations/indexes/functions, synthetic records and test Overwolf identity/session accepted by its unchanged verification, plus existing per-request latency/status and per-phase database/lock metrics. No new staging or instrumentation is created here. A Vercel preview sharing the live database is not an isolated target.

Before execution the operator must prove the target uses a different project and only synthetic data. Keep auth/rate limits enabled; use synthetic recorder identities, never production tokens. Record bundle/schema fingerprints, data shape, sample sizes and all observed counts. All scenarios: maximum five minutes each, at most four in flight, five-second request timeout; stop on any unexpected authorization result, connection leak, lock timeout, data outside synthetic namespace, more than two 5xx/timeouts, or inability to verify isolation. Do not retry failures. These limits are experimental safety bounds, not service targets.

| Scenario | Exact bounded demand | Data/observation |
|---|---|---|
| Cold/warm public reads | At most 24 requests, serial: pairs/stats × default, explicit-current and reordered-query variants × two reads; six extra cold/warm repeats. No query nonce/bust against live hosting. | Existing isolated hosting cache only. Capture actual cache-status/age, latency, origin calls and database pages. A repeated URL may be warm; lack of a header is not proof of miss. |
| History skew | At most 24 serial reads across zero, median and high-history synthetic players, null/incremental cursor and string/safe-numeric UID branches. | Record examined/candidate/returned rows, array entries, buffers, sort/temp work and latency. Do not call a rate-writing RPC in a read-only production probe. |
| Ordinary upload | Four sequential uploads from distinct synthetic recorders, no expired rows. | Compare verification, slot, write calls, retention scans, freezes, deletes and lock wait separately. |
| Concurrent upload | Four simultaneous uploads from four recorders; at most two batches, eight total uploads. | Preserve fingerprint/recorder locks; distinguish same-match duplicate uploads from distinct matches. Compare with sequential using identical initial snapshot. |
| Retention boundary | At most eight uploads: four serial/four concurrent from reset copies. | Seed one due season plus current rows and linked XP before run; verify frozen totals/chains and no raw due rows after purge, including idempotent repeat. Reset disposable copies between arms; never alter production clock or expiry. |
| Reconnect backlog | Four clients, two queued uploads each, eight uploads total; at most four simultaneous. | Preserve one queue per PC; observe starts and repeated work. This is a bounded backend smoke scenario, not a 1,000-client capacity test. |

For meaningful cold/warm/database comparisons, retain scenario order and reset/cold definition. Database “cold” cannot mean restarting production or flushing shared caches. If existing observability cannot separate phases, record the gap and scope collection separately.

## 6. Companion workload and ranked follow-ups

The app simulation holds total ordinary work constant at 48 calls/client (eight matches, one upload/two history reads/three distinct detail lookups per match). At 1,000 clients, spread versus aligned arrivals change the peak from eight to 1,000 starts/second, not the 48,000 total calls. Under its assumed one-second successful upload, five-item queues create five seconds of 1,000 starts/second. These are synthetic function starts across multiple routes, not 1,000 measured simultaneous database queries.

Source findings include startup releasing saved server retry delays, a one-hour cap on longer server hints and deterministic retries. The app's serial queue protects one machine, not the fleet. Preserve server retry floors and measure bounded random spreading in the app before treating a database cache as burst control. Local player-detail reuse, own-history cursors and hash-based static Atlas reuse already reduce redundant work and must remain.

Rank means next investigation priority, not a proven production bottleneck ranking.

| Rank | Follow-up / owner | Evidence and expected benefit | Verification before a fix |
|---|---|---|---|
| 1 | Separate/amortize upload retention / website backend | Every full upload awaits the sweep; historical purge 396.6 s cumulative. Coordination could avoid redundant scans/lock queues. Redis cannot remove this write/maintenance path. | Current-window sweep count, due/not-due rows and phase/lock times; isolated ordinary/concurrent/boundary comparison; verify freeze/XP/deletion and failed-worker recovery. |
| 2 | Preserve server delays; spread recovery / overlay app | Companion source/simulation shows aligned fleet arrivals despite serial PC queues. Benefit is a smaller arrival peak, not fewer necessary writes. | Existing outbox tests plus deterministic replay with retry-floor assertions and bounded jitter; compare peak starts without losing queued matches. |
| 3 | Verify hosting reuse and pair paging / website/hosting | Stats/pairs historically consume 914.6 s combined; pairs page fanout and duplicate stats-source reads are source-confirmed. Existing CDN may already supply reuse. | Current origin/cache counts per normalized route, cold/warm variants and simultaneous misses; deployed source version; pages/rows per request. Optimize existing layer first if evidence supports it. |
| 4 | Assess history query shape/indexes / website database | JSON expansion/dedup precedes answer cap; older index review does not cover this current shape. Own-history historical cost is 11.7 s; scoreboard only five calls. | Representative plans with real distribution represented synthetically; buffers/row counts and rate-limit semantics. Index storage/write cost measured before selecting one. |
| 5 | Shared read cache only if residual repeated reads dominate / website backend | Current historical totals do not establish current reuse, misses or acceptable freshness. Expected savings would be avoided origin-read calls × measured cost, not upload-write savings. | Establish key reuse distribution, hit rate after existing CDN, deletion/freshness requirements and workload-based request/storage/egress cost. |

**No Redis design is selected.** A future justified proposal must define normalized route/season/mode/schema keys for public counts; recorder/access/cursor keys for private data; freshness after uploads and aggregate rebuilds; immediate deletion/forget/invalidation handling; protection against many simultaneous misses; bounded fallback/concurrency when cache fails; and cost from observed reads, key count/bytes, churn and provider rates. None can be inferred from this historical sample alone. Do not publicly cache private results or bypass verification/rate accounting.

**One exact next action:** collect a 30-minute aggregate sample of existing traffic covering match ends, pairing function/status/latency counts and actual CDN-hit evidence with database statement deltas and lock waits; attribute upload retention separately from writes. Use existing read-only observability only. If phase attribution or HTTP/cache metrics are absent, open a narrowly scoped collection follow-up with that precise gap; do not generate production load or silently add telemetry.

The [follow-up upload-cleanup observation](upload-cleanup-window.md) retains the passive collection method, per-entry/reset checks and current-window evidence separately from this historical audit. Missing per-upload phase measurement is scoped in [#930, Measure time spent saving and cleaning up each match upload](https://github.com/anthonyturner/rivals-pulse-web/issues/930); no retention or cache change follows from statement totals alone.

## Validation and non-changes

This report changes no player behavior, persisted shape, dependency or deployment. No changelog entry is needed. `npm ci` and `npm run build` passed, including Angular build, sitemap generation and API/script typechecks. Browser tests add no useful coverage for a documentation-only artifact; no new mirror tests were added. Running-app/manual game checks and the isolated scenarios above were not performed. The report deliberately adds no abstraction: single responsibility is achieved by separating evidence, source inference and proposed experiments in the document; interface segregation/dependency inversion are inapplicable without a code change.
