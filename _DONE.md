# Pawtropolis: Done

One-line dated ledger. Detail in [`done/`](./done/). Pair of [`_BACKLOG.md`](./_BACKLOG.md).

Reverse chronological by completion date.

## 2026-12-30

The merch shop, built and tested with fictional suppliers and test money. Not on the host yet.

- [x] [Merch database in its own file with versioned migrations](done/00301.md) `High`
- [x] [Backup and restore of the merch database](done/00302.md) `High`
- [x] [Serve the shop on its own host, and nothing else there](done/00303.md) `High`
- [x] [Access list for the merch workspace](done/00304.md) `Critical`
- [x] [Audit log for merch changes](done/00305.md) `High`
- [x] [Money in whole cents, rates in exact decimals](done/00306.md) `High`
- [x] [Supplier contract that every connector follows](done/00307.md) `High`
- [x] [Two fictional suppliers for development](done/00308.md) `High`
- [x] [Read a supplier's CSV file](done/00309.md) `High`
- [x] [Importing again changes nothing twice](done/00310.md) `High`
- [x] [Show what changed at the supplier](done/00311.md) `High`
- [x] [Suppliers page: connect, test, browse, sync, disconnect](done/00312.md) `High`
- [x] [Compare suppliers for the same item](done/00313.md) `Medium`
- [x] [Fetch supplier pictures safely](done/00314.md) `High`
- [x] [Written comparison of Printful and Printify](done/00315.md) `Medium`
- [x] [Add from supplier](done/00316.md) `High`
- [x] [Product editor](done/00317.md) `High`
- [x] [Pictures: upload, order, color, alt text, rights](done/00318.md) `High`
- [x] [Artwork approval](done/00319.md) `High`
- [x] [Publish checklist](done/00320.md) `High`
- [x] [Preview as a customer](done/00321.md) `Medium`
- [x] [Profit calculator](done/00322.md) `High`
- [x] [Lowest price for a target margin](done/00323.md) `High`
- [x] [Pricing table with a calculator per row](done/00324.md) `High`
- [x] [Change many prices at once](done/00325.md) `High`
- [x] [Exchange rates with source and date](done/00326.md) `Medium`
- [x] [Margin floor](done/00327.md) `High`
- [x] [Shipping table by supplier, profile and country](done/00328.md) `High`
- [x] [Countries we sell to, with a review each](done/00329.md) `High`
- [x] [Split a cart into packages](done/00330.md) `High`
- [x] [Quotes that are stored and run out](done/00331.md) `High`
- [x] [Addresses for every country](done/00332.md) `High`
- [x] [Import terms before payment](done/00333.md) `High`
- [x] [Look of the shop](done/00334.md) `High`
- [x] [Front page and collections](done/00335.md) `High`
- [x] [Product page](done/00336.md) `High`
- [x] [Cart that survives and stays true](done/00337.md) `High`
- [x] [Shipping, returns, privacy, terms and contact pages](done/00338.md) `Medium`
- [x] [Checkout as a guest](done/00339.md) `High`
- [x] [Payment simulator for development](done/00340.md) `High`
- [x] [Payment messages count once](done/00342.md) `Critical`
- [x] [Order page for the customer](done/00343.md) `High`
- [x] [Mail for receipts and shipping](done/00344.md) `Medium`
- [x] [Switches that stop checkout and automatic orders](done/00345.md) `Critical`
- [x] [Orders list and order page](done/00346.md) `High`
- [x] [Job queue that never orders twice](done/00347.md) `Critical`
- [x] [Orders by hand](done/00348.md) `High`
- [x] [Shipments and tracking](done/00349.md) `High`
- [x] [Refund and supplier cancellation are two things](done/00350.md) `High`
- [x] [Returns, reships and lost parcels](done/00351.md) `Medium`
- [x] [Ledger with entries that are never rewritten](done/00352.md) `Critical`
- [x] [Earnings page](done/00353.md) `High`
- [x] [Reconciliation](done/00354.md) `High`
- [x] [Running costs](done/00355.md) `Medium`
- [x] [CSV exports](done/00356.md) `High`
- [x] [Browser test of the whole demo](done/00357.md) `High`
- [x] [All repo gates on the branch](done/00358.md) `High`
- [x] [Operator guide](done/00359.md) `High`
- [x] [Launch runbook with the way back](done/00360.md) `High`
- [x] [Alerts for what goes wrong](done/00362.md) `Medium`

## 2026-11-15

- [x] [Owner decisions from the v26 audit](done/00287.md) `High` All sixteen decided by the owner. The two held changes are merged, the dashboard deploy waits for CI and three dead files are gone. The rest is in #00289 to #00296 and ships with 26.1.0.
- [x] [Service keys set from Discord](done/00289.md) `High` `/service-keys`, owner only: set, test and clear the Google Vision, SauceNAO and e621 keys from Discord. A key is stored in the host's `.env` once its service accepts it and counts without a restart. Shipped in 26.1.0. Not yet run as a real interaction.
- [x] [Google web detection as a lookup in /investigate-artist](done/00290.md) `Medium` A fourth reverse image lookup, through the Google Vision key. Shipped in 26.1.0. It has only run against stubbed answers, because Google refuses the production key with 403.
- [x] [/purge requires a staff role in the handler](done/00291.md) `Medium` A caller without a staff role is refused before the password is compared. Shipped in 26.1.0.
- [x] [Artist verification criteria follow the handbook](done/00292.md) `Medium` The handbook has the three rules the owner settled, `criteria.ts` quotes them and a parity test holds the two together. Shipped in 26.1.0. Staff still have to edit the public requirements message and the ticket greeting.
- [x] [Move the host to Node 24](done/00293.md) `High` The host runs Node 24.22.3 from the NodeSource apt package. Every Node app on it was restarted and checked. The way back to Node 20 is kept for now. The record is in `docs/releases/26.1.0.md`.
- [x] [Drop the two unused indexes on messages_archive](done/00294.md) `Medium` Migration 085 dropped `idx_msgarc_author_time` and `idx_msgarc_channel_time`, 208 MB. On a rebuilt copy an archived message takes a little under half the time and a little over half the page writes. Applied on the host with 26.1.0.
- [x] [Bring the research pipeline back](done/00295.md) `Medium` One job scores the main chat on the host into a file of its own, and the dashboard has its Quality tab again. The seven dead cron lines, their five empty tables and their logs are gone. Shipped in 26.2.0, in production since 18:59 UTC. The record is in `docs/releases/26.2.0.md`. Left over: #00297 and #00298.
- [x] [Release 26.1.0](done/00296.md) `High` Carries out the owner decisions of 2026-11-15. In production since 13:03 UTC, on Node 24 since 13:16 UTC. The record is in `docs/releases/26.1.0.md`.

## 2026-11-14

- [x] [Owner-only /investigate-artist for 2D artist verification tickets](done/00279.md) `High` Private, advisory review of a 2D artist ticket against the handbook's criteria: reverse image lookups, Claude analysis, per-run cost and a monthly cap. Not yet run as a real interaction (no test guild). Shipped in 26.0.0.
- [x] [v26 security fixes: forged dashboard sessions, GitHub token leak, dashboard API exposure](done/00280.md) `Critical` Plain session cookies rejected, GitHub token kept out of argv, logs and Discord, dashboard API on loopback with a constant-time secret check, workflows on least privilege. Shipped in 26.0.0.
- [x] [v26 reliability fixes from the audit](done/00281.md) `High` Eleven fixes in 13 commits, each with tests. One open ticket per type is held on a branch for an owner decision (#00287). Shipped in 26.0.0.
- [x] [v26 dependency and runtime upgrades](done/00282.md) `High` fastify 5.12.8, discord.js 14.28.1, sharp 0.35.5, dashboard in-range updates, Anthropic SDK 1.8 in dependencies, engines floor 20.9. Root audit 26 findings to 1, dashboard 28 to 14. Shipped in 26.0.0.
- [x] [v26 quality gates: lint, format, knip, coverage and dashboard checks pass and are enforced](done/00283.md) `Medium` Lint 1274 errors to 0, knip clean, coverage floors on real numbers, dashboard job, Node 24 CI: all hard gates. Format stays soft, with 819 older files left for one mechanical commit (#00286). Shipped in 26.0.0.
- [x] [v26 measured optimizations](done/00284.md) `Medium` Four changes with numbers: integer day buckets in stats, /activity heatmap grouped in SQL, /audit members preload (13,694 ms to 310 ms per 100 members), async PNG encode. PERF-5 deferred (#00286). Shipped in 26.0.0.

## 2026-10-14

- [x] [Handbook: 2026-10 gatekeeper review rules, ticket deadlines, conduct rewrite](done/00278.md) `Medium` Gatekeeper Guide review rules and Staff Handbook ticket deadlines and conduct sections updated from the 10/10 meeting; regression tests lock them.

## 2026-09-02

- [x] [Remove Claude from the GitHub contributors panel](done/00259.md) `Low` Declined: needs a history rewrite and force push of a repository other systems track; the no-trailer rule already holds for new commits.
- [x] [Tighten .gitignore; generated artifact directories are tracked](done/00261.md) `Medium` graphify-out, _charts_out, charts and design_handoff ignored and untracked (177 MB of regenerable output out of the index); audit, docs-audit and context stay tracked.
- [x] [Perf pass T1: per-message and per-interaction hot path](done/00263.md) `High` Static imports on the interaction, message and member paths, statement cache, in-memory guards, concurrent thread member adds. Shipped in 6.2.0 and 6.2.1.
- [x] [Perf pass T2: schedulers and background jobs](done/00264.md) `Medium` Cache-first audits and sweeps, set-based observatory queries, Vision skipped for avatars already scored clean. Shipped in 6.2.0 and 6.2.1.
- [x] [Perf pass T3: DB layer, pragmas, indexes, retention](done/00265.md) `Medium` mmap, WAL cap, smaller dashboard page cache, online migration backups, retention scheduler. Shipped in 6.2.0.
- [x] [Perf pass T4: startup, process, dependencies, deploy](done/00266.md) `Medium` Concurrent warm-ups, smaller caches, presence intent dropped, async logging, on-demand native modules, memory-served badges. Shipped in 6.2.0 and 6.2.1.
- [x] [Perf pass T5: web dashboard queries and streaming](done/00267.md) `Medium` Change-only backfill stream, cached handbook walk, streamed attachments, single-decode uploads, unchanged-identity upsert skip. Shipped in 6.2.0 and 6.2.1.
- [x] [Dead code and dependency audit with knip; script index](done/00271.md) `Medium` knip adopted as a soft CI step, 196 exports and 103 types removed, 20 one-off scripts deleted, scripts/README.md indexes the rest.
- [x] [Documentation truth: parity tests for commands, env, permissions and config; archive stale generated docs](done/00272.md) `High` Parity tests for the handbook, command reference, permission matrix, env examples and config editor; stale generated docs archived; README, operations and schema docs refreshed; 6.2.0 and 6.2.1 changelogs.
- [x] [Dashboard config editor is missing 17 bot-editable columns](done/00273.md) `Medium` Seven columns gained field metadata and four gained validation rules; a test holds the bot allowlist, both rule sets and the metadata together. Shipped in 6.2.1.
- [x] [Test suite must not open data/data.db](done/00274.md) `High` tests/setup.ts points DB_PATH at a per-worker temp file seeded from the fixture schema; nothing opens data/data.db any more.
- [x] [Backfill process stuck in waiting restart](done/00276.md) `Medium` The run had completed; app removed from ecosystem.config.cjs and pm2, script kept as a manual tool.


## 2026-08-30

- [x] [Actions workflows are red on main; get the commit check mark green](done/00260.md) `Medium` Three separate causes. CI failed at `npm ci` on a lockfile that was regenerated locally but never committed. Update Badges ran the suite without the env vars, test DB or SvelteKit sync the CI test job sets up, so it published a fabricated 0% coverage. Refresh Discord Badges failed nightly trying to open a PR the repo forbids Actions to create, on a diff that was never real: every SVG embedded its own resolve timestamp, so all 82 changed on every run. Deprecated action pins bumped in the same pass.

## 2026-08-29

- [x] [Claim all open button on the reviews page](done/00262.md) `Low` Owner-only button on the reviews queue that loops the unclaimed applications through the existing `POST /api/review/claim`, so the permission gate, appId validation and 409 already-claimed handling all still apply. Confirm step with a count, progress while running, result line, queue refresh at the end. No new endpoint and no bot API change.

## 2026-05-31

- [x] [PM2 self-stop kills the process mid-restore](done/00068.md) `High` restoreCandidate no longer stops its own PM2 process (which killed this event loop mid-restore). It replaces (atomic temp+rename, WAL-sidecar cleanup) and verifies while running, then schedules a detached `pm2 restart` so the success reply flushes first. Atomic rename isolates the old connection on the unlinked inode, so the live restore cannot corrupt the new file.
- [x] [Artist-rotation next-artist confirm TOCTOU race](done/00075.md) `High` New claimNextArtist() selects + rotates the next artist atomically in one transaction at confirm time, replacing the stale command-time artistId baked into the button. With the existing consumed_confirmations + ticket-spend guards, double/concurrent confirms can no longer double-assign. 5 tests.
- [x] [Patreon quantity>1 art tickets permanently under-granted](done/00077.md) `High` Added quantity_redeemed to patreon_art_granted (migration 081); /redeemreward confirm records the spend and the sweep re-grants the binary ticket role while granted - redeemed > 0. Closes the second-emoji-ticket loss. 7 tests. (Dup of #00085.)
- [x] [Patreon quantity>1 collapses onto a single binary ticket role](done/00085.md) `High` Fixed together with #00077: a redemption ledger (quantity_redeemed) lets the periodic sweep re-issue the ticket role until all granted tickets are spent.
- [x] [Cron-scheduled prod script imports undeclared @xenova/transformers](done/00089.md) `High` Removed the dead embed pipeline (embed-incremental/all/gold.mjs) and its 30-min prod cron entry; the package was deleted for a protobufjs RCE in #00003 and nothing in src/ or web/ consumes the embeddings. local-pipeline.mjs updated to drop the embed step.
- [x] [Re-skin /observatory as a classic Windows 95/98 desktop](done/00060.md) `Medium` Teal desktop, silver 3D-beveled window with navy title bar, sunken white chart wells, VGA palette, Tahoma, square. Token remap + page chrome only; 11 chart components untouched. Zero-JS held. Pushed + deployed --web; live and verified by screenshot.
- [x] [Verify production migration state and advance past 045](done/00046.md) `High` Verified over SSH: prod was at head 077 (not stuck at 045); full deploy applied the remaining migration 078. Prod now fully migrated to head 078, bot + web healthy.
- [x] [Changelog web page and full changelog refresh](done/00059.md) `Medium` Brought CHANGELOG.md fully current (everything since 6.0.0) and added a themed `/changelog` page that inlines + renders it; `/CHANGELOG.md` now 308-redirects there instead of 404ing.
- [x] [Rate limit the error-card Ping developer button](done/00058.md) `High` Per-trace 10 min cooldown on the dev-ping button; repeat clicks reply ephemerally instead of spamming a public ping. Fixes observed 10x ping spam on one trace.
- [x] [Fix web svelte-check type errors](done/00057.md) `Medium` Cleared all 15 web check errors (was a runtime regression: reset-to-Discord button + restored its backing state; plus session null-narrowing, art thumbnailUrl, two async GSAP callbacks). Web check 0 errors, build green.
- [x] [Patch web moderate npm audit vulnerabilities](done/00056.md) `Medium` npm --prefix web audit fix bumped postcss (XSS) + brace-expansion (DoS) transitives. Web check baseline unchanged, build green. 5 low cookie-chain vulns left (no non-destructive fix; awaiting SvelteKit bump). Root audit 0.
- [x] [Upgrade Vitest to 4.x (major)](done/00032.md) `Medium` vitest+coverage-v8+ui 3.2.4 -> 4.1.7. Fixed 44 failures across 9 files (arrow-constructor mocks, v4 mock-impl reset between tests, stale vi.mock path to a removed module, two tests that were green for the wrong reason). No src/ changes, no weakened assertions. typecheck 0, 5455 tests, build, coverage all green.
- [x] [Enable tsconfig noUncheckedIndexedAccess and unused checks](done/00024.md) `Medium` TypeScript strict mode completed. Cleared 354 noUncheckedIndexedAccess errors across 5 layers (src/lib, src/web, src/features, src/commands, scripts) then flipped the flag; enabled noUnusedLocals + noUnusedParameters and pruned 114 unused symbols (8-agent sweep). Two real bug-guards landed (gate/dmVerification zero-questions crash earlier; isitreal unknown-service). typecheck 0, 5455 tests, build green.

## 2026-05-28

- [x] [Stats Observatory: public no-JS stats page with isolated theme](done/00049.md) `High` Epic. Public zero-JS /observatory page, fixed Observatory night-sky theme, ten precomputed rollup tables (migration 078) refreshed via `npm run stats:refresh`. 3 requests (1 HTML + 2 CSS), LCP ~116ms, CLS 0. Prod deploy + 078 apply stay owner-triggered (gated on #00046).
- [x] [Stats Observatory Phase 0: discovery and metric selection](done/00050.md) `High` 16-agent workflow verified schema, enumerated 56 metrics, chose 14 for v1. Brief at docs/stats-observatory/design-brief.md.
- [x] [Stats Observatory Phase 1: isolated theme design](done/00051.md) `High` 11-agent judge-panel; owner picked Observatory. Hardcoded scoped tokens, no --hue, zero webfonts.
- [x] [Stats Observatory Phase 2: rollup migration, refresh script, query module](done/00052.md) `High` Migration 078 + refreshPublicStats + stats:refresh CLI + rollup-only query module. 11 aggregation tests; 5453 total green.
- [x] [Stats Observatory Phase 3: page build with server-rendered SVG charts](done/00053.md) `High` /observatory route (csr=false), 11 zero-JS SVG/CSS chart components, web check + build green.
- [x] [Stats Observatory Phase 4: performance verification](done/00054.md) `High` Chrome DevTools: 0 JS/fonts/images, LCP ~116ms, CLS 0. 8 skeptic agents + contrast pass; donut/a11y/contrast/zero-JS fixes landed.
- [x] [Stats Observatory Phase 5: code review, docs, ship](done/00055.md) `High` Triple-lens review clean; one-click update path documented at docs/operations/stats-observatory.md.

## 2026-05-27

- [x] [Refactor index.ts into event modules](done/00007.md) `High` 2705 -> 341 lines. Handlers extracted to src/events/ + ClientReady to startup/ready.ts; index.ts now registration + lifecycle wiring only.
- [x] [Refactor dashboardApi.ts into route modules](done/00008.md) `High` 1792 -> 114 lines. Routes to src/web/routes/ (11 modules) + shared context.ts; tests per route group also satisfied #00012.
- [x] [Refactor audit.ts into subcommand modules](done/00009.md) `High` 1760 -> 115 lines. Dispatcher routes to src/commands/audit/ (12 modules) + shared.ts + buttonRouter.ts.
- [x] [Refactor serverAuditDocs.ts into 3 modules](done/00010.md) `High` 1740 -> 373 lines. Split to src/features/serverAudit/{analyze,docs,types}.ts; analyzer API now reused by scheduler + subcommands. Gap: no dedicated analyzer unit test (covered indirectly by suite).
- [x] [Refactor gate.ts into a state machine](done/00011.md) `High` 1602 -> 28 lines (barrel). Status lifecycle extracted to src/features/gate/flow.ts (predicates + GATE_TRANSITIONS + classifyDraftStatus, Discord-independent); ensureGateEntry moved to gate/entryPanel.ts. 20 new flow tests. Gap: handlers stayed in one handlers.ts rather than a per-handler subdir.
- [x] [Regenerate schema.sql from post-077 dump](done/00045.md) `Medium` Fixture now reflects all migrations (88 tables vs 63; ticket 17-col post-067). Added scripts/gen-test-schema.ts + `npm run gen:test-schema` (was referenced but missing); dropped all 4 MISSING_DDL shims. Bonus: fixed 5 latent migration-runner bugs (046/055/058/062/063) blocking advance past 045. Note: prod may also be stuck at 045.
- [x] [Un-skip flag.store.test.ts, cover flagsStore CRUD](done/00047.md) `Medium` 13 tests against in-memory DB (getExistingFlag, isAlreadyFlagged, getFlaggedUserIds, upsertManualFlag insert/update/override/truncate). Module was already lazy-init; only the skipped placeholder remained. Audit finding 7. 5425 tests, no skips.
- [x] [Patch current npm audit vulnerabilities](done/00048.md) `High` npm audit fix: rollup 4.52.4 -> 4.60.4 (path-traversal HIGH) + ajv ReDoS (moderate). Transitive build-chain only, package.json unchanged. 0 vulnerabilities now. Security finding 2 (present-day form).

## 2026-05-22

- [x] [Add web/ API route and dashboard page tests](done/00012.md) `High` 13 slices: routes 36/36 (slices 1-9), pages 22/22 (slices 10-13). Around 125 new tests. Established `tests/web/_helpers/{requestEvent,db}.ts` + `tests/web/pages/` directory. Spawned #00043 (sse), #00044 (closed export branches), #00045 (schema regen).

## 2026-05-20

- [x] [SSE handler tests](done/00043.md) `Medium` 7 tests covering auth, fan-out registration, heartbeat cadence, and cancel cleanup. Sibling slice covered backfill/stream with the same fake-timer pattern.
- [x] [api/export: drop broken audit + config_audit branches](done/00044.md) `High` Both queries referenced nonexistent identifiers (`audit_results` table; `config_audit_log.changed_at_s` column) and threw 500 in production. No UI consumers found, so removed rather than guessing intent. Spawn feat todos if anyone wants the exports back.

## 2026-05-19

- [x] [securityDiff tests](done/00017.md) `Medium` 8 tests covering computeSnapshotDiff + hasMeaningfulChanges + getDangerousChanges. auditRunner deferred (orchestration; mock-heavy).
- [x] [avatarScan helper tests](done/00016.md) `Medium` 8 tests for googleReverseImageUrl + getScan. scanAvatar deeper coverage deferred.
- [x] [Scheduler smoke tests x5](done/00018.md) `Medium` 5 new test files (19 tests) covering start/stop/disable for byteMultiplier, diskSpace, eventTimeout, guildSnapshot, securityAudit.
- [x] [TypeScript 6.0.3 upgrade](done/00033.md) `Medium` Clean: 0 typecheck errors, all 4927 tests pass.
- [x] [Litestream pre-deploy status check](done/00040.md) `Low` deploy.sh now verifies systemctl is-active litestream before bot/full deploys.
- [x] [setDMPermission(false) on guild commands](done/00025.md) `Low` 16 commands now hide in DMs. Discord deploy:cmds still required.
- [x] [health.ts timeout test re-enabled](done/00015.md) `Medium` Fixed stale .ephemeral assertion to MessageFlags pattern. All 7 tests pass.
- [x] [hasStaffPermissions tests restored](done/00014.md) `Medium` Skip premise was wrong (no require() in function). Implemented 5 tests, all pass.
- [x] [Origin CSRF check on dashboardApi](done/00006.md) `Medium` State-changing routes now require Origin in allowlist (env DASHBOARD_ALLOWED_ORIGINS).
- [x] [Refactor flagsStore.ts for testability](done/00013.md) `Medium` Lazy-prepare statements via memoized lazyStmt factory; unblocks vi.mock interception.
- [x] [Prettier format web/](done/00022.md) `Medium` 139 files reformatted. .prettierignore expanded for build artifacts.
- [x] [Replace any in scripts/commands.ts](done/00020.md) `Medium` 16 any -> CmdOption/CommandSpec + unknown catches. Typecheck clean.
- [x] [Replace any in opsHealth.ts](done/00021.md) `Medium` 12 any -> unknown + errMsg helper. Typecheck clean.
- [x] [CI smoke check on built artifact](done/00030.md) `Medium` Added node --check dist/index.js to build job.
- [x] [/listopen rate limit](done/00019.md) `Medium` LISTOPEN_MS=60s per guild. Ephemeral cooldown reply on hit.
- [x] [Eslint env for scripts/workers/web/svelte](done/00023.md) `Medium` 1038 -> 95 no-undef (-91%). Added Node18 web globals + browser globals + Svelte 5 runes + Workers runtime.
- [x] [Discord webhook for cron failures](done/00027.md) `Medium` Failure step added to both badge workflows; gracefully no-ops if webhook secret unset.
- [x] [Deploy lock moved out of /tmp](done/00028.md) `Medium` Lock now lives in /home/ubuntu (user-owned), not /tmp (world-writable).
- [x] [PM2 kill_timeout raised for graceful shutdown](done/00029.md) `Medium` Bot 5s -> 15s, web default -> 10s. Lets in-flight work drain.
- [x] [Default BACKUP_BEFORE_DEPLOY=1](done/00031.md) `Medium` Production deploys now auto-backup DB; override with =0.
- [x] [Resolve TODO in activityTracker (JSON fallback)](done/00036.md) `Low` Replaced with Pino-covers-it note; feature redundant.
- [x] [Resolve TODO in art.ts (circular dep workaround)](done/00035.md) `Low` Replaced vague TODO with deliberate-choice comment.
- [x] [Add SSH host validation to deploy.sh](done/00039.md) `Low` Checks ~/.ssh/config + known_hosts before deploy; fails fast with clear error if alias missing.
- [x] [Sync .env.example with runtime variables](done/00041.md) `Low` Added 15 missing vars across NSFW/GitHub/SSH/Anthropic sections. Diff now empty.
- [x] [Upgrade typescript-eslint to ^8.59.4](done/00034.md) `Low` 13 patches integrated cleanly. Typecheck green.
- [x] [Clean stale .env backups](done/00042.md) `Low` Deleted 3 local files (.env.build, .env.migration-backup, .env.pre-new-bot.bak). Already gitignored via `.env.*` pattern.
- [x] [Remove 5 unused exports](done/00026.md) `Low` No-op close: 4 of 5 already absent from source (stale audit), 5th (OAUTH_RATE_LIMIT_MAX_REQUESTS) actually in use.
- [x] [Fix empty block in build-overlay-weekly.mjs](done/00037.md) `Low` Annotated intentional empty catch with inline comment.
- [x] [Move @anthropic-ai/sdk to devDeps](done/00038.md) `Low` Used by scripts/llm-label.mjs (offline tool). Moved out of prod install footprint instead of removing.
- [x] [Upgrade Sentry packages (26 patches behind)](done/00005.md) `High` Bumped @sentry/node + @sentry/profiling-node ^10.20.0 -> ^10.53.1. No API changes, typecheck clean.
- [x] [Patch HIGH and CRITICAL npm vulnerabilities](done/00002.md) `Critical` Root + web/ npm audit clean of HIGH/CRITICAL in production. Five commits: removed @xenova, upgraded fastify, upgraded discord.js, added root overrides for protobufjs+fast-uri+jws+minimatch+ws, upgraded web vite/sveltekit/svelte.
- [x] [Remove or isolate @xenova/transformers](done/00003.md) `Critical` Confirmed unused via grep + Vision-only inference path. Removed cleanly. 32 transitive packages dropped.
- [x] [Upgrade Vite in web/ to patch dev-server path traversal](done/00004.md) `High` Bundled into #00002 step 5; web build verified clean.
- [x] [Smoke test the new issue system](done/00001.md) Round trip verified end to end: file created, GH issue 1 mirrored with correct labels (TODO/chore/Nominal/IP), file moved to done/, sync closed the issue.
