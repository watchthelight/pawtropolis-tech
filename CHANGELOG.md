# Changelog

All changes to Pawtropolis Tech are tracked here.

**Versions:** [Unreleased](#unreleased) | [26.3.0](#2630---2026-11-28) | [26.2.0](#2620---2026-11-15) | [26.1.0](#2610---2026-11-15) | [26.0.0](#2600---2026-11-14) | [7.0.0](#700---2026-09-02) | [6.2.1](#621---2026-09-02) | [6.2.0](#620---2026-09-01) | [6.1.0](#610---2026-08-29) | [6.0.0](#600---2026-05-15) | [5.2.0](#520---2026-05-02) | [5.1.1](#511---2026-01-27) | [5.1.0](#510---2026-01-17) | [5.0.0](#500---2026-01-12) | [4.9.2](#492---2026-01-07) | [4.9.1](#491---2026-01-07) | [4.9.0](#490---2026-01-04) | [4.8.0](#480---2025-12-08) | [4.7.1](#471---2025-12-03) | [4.7.0](#470---2025-12-03) | [4.6.0](#460---2025-12-03) | [4.5.0](#450---2025-12-02) | [4.4.4](#444---2025-12-03) | [4.4.3](#443---2025-12-03) | [4.4.2](#442---2025-12-03) | [4.4.1](#441---2025-12-03) | [4.4.0](#440---2025-12-03) | [4.3.0](#430---2025-12-02) | [4.2.0](#420---2025-12-01) | [4.1.0](#410---2025-12-01) | [4.0.3](#403---2025-12-01) | [4.0.2](#402---2025-12-01) | [4.0.1](#401---2025-12-01) | [4.0.0](#400---2025-12-01) | [Earlier versions](#earlier-versions)

## [Unreleased]

### Added

- A merch shop and its workspace, built and tested with sample data and switched off everywhere. The workspace at `/dashboard/merch` imports supplier files, prices products, sends orders and shows what each sale earned. The shop at its own host sells to guests, splits a cart by supplier and quotes shipping per country before the payment. No supplier and no payment service is connected. Without `MERCH_DB_PATH` neither part exists. See [`docs/merch/README.md`](docs/merch/README.md) (#00300).

### Changed

- The dashboard accepts uploads up to 12 MB (`BODY_SIZE_LIMIT`), for supplier files and product pictures. The adapter's own limit is 512 KB.
- A web deploy also restarts the shop's process, if the host has one.

### Fixed

- The ops health check resolves an open "DB Integrity Fail" alert once a later integrity check passes. Before, the alert stayed active until someone resolved it by hand: the one raised during the move to Node 24 on 2026-11-15 was still shown two weeks later.

## [26.3.0] - 2026-11-28

26.3.0 holds two things staff asked for in tickets: `/age`, which looks up the age an applicant gave, and the art channel cleanup, which keeps one post per member in the art channels an administrator picks. Both went to production on 2026-11-28, each with its own deploy, before the version was cut. The record of those deploys is in [`docs/releases/26.3.0.md`](docs/releases/26.3.0.md). It is also the first version with a tag and a release on GitHub, and that release covers all of version 26.

### Added

- `/age user:` shows staff the age a user gave when they applied. It lists what the user wrote under the age question in up to five of their most recent submitted applications, each with its date, app code, status and a link to the review card. Only the caller sees the reply, and a user ID works for someone who left the server. Anyone the bot counts as staff can run it (a mod role, the reviewer role or Manage Guild), and the handler checks that itself. Staff asked for it in a ticket: until now an age was found by searching the answers channel for the user's ID.
- Art channel cleanup, set up with `/config art-cleanup`. In a channel an administrator adds with `add-channel`, a member keeps only their newest post: when they post again, the bot deletes their older posts in that channel. A post is a message with an image, a file or a link that is not a reply, so replies and plain text stay and people can still talk under a post. Pinned messages are never deleted, and messages sent within five minutes of the new one count as part of it. The posts a channel already holds are read from the message archive once, when it is added, and each one is fetched and checked again before it is deleted. `add-channel` refuses a channel in which the bot lacks View Channel, Read Message History or Manage Messages. `remove-channel` turns the cleanup off and `list` shows where it is on. It is off everywhere until a channel is added. Staff asked for it in a ticket, to stop reposted commission sheets from filling a channel.
- Migration 087 adds the two tables behind the cleanup, `art_cleanup_channel` and `art_cleanup_post`. A post row holds the ids of the message, the channel and the author and the time, and no text.

### Changed

- `/config` has a tenth group, `art-cleanup`, and counts 5,919 of the 8,000 characters Discord accepts for one command, up from 5,636. A test fails when it goes over, because the commands are registered in one request and one command that is too long would fail them all.

### Tests

- 345 test files and 6832 tests on the dev machine, up from 341 and 6774. The new ones cover `/age` (10 tests), the cleanup's rule and its channel list (19), `/config art-cleanup` (13) and migration 087 (4). Nothing in them talks to Discord.
- The coverage floors stay where they are: lines 45, statements 45, functions 51, branches 40. The suite measures 46.74, 46.69, 52.67 and 41.75.

### Upgrade notes

The steps on the host are in [`docs/releases/26.3.0.md`](docs/releases/26.3.0.md). In short:

- The deploy runs migration 087 after its database backup. It adds two tables and one index and changes no row.
- It registers `/age` and the changed `/config` with Discord. `./deploy.sh --bot` does not register commands: after a `--bot` deploy that adds or changes a command, run `npm run deploy:cmds` on the host.
- The cleanup deletes nothing until an administrator adds a channel with `/config art-cleanup add-channel`. In that channel the bot needs View Channel, Read Message History and Manage Messages.
- No new environment key is needed.

## [26.2.0] - 2026-11-15

26.2.0 brings the chat research pipeline back, which the owner decided on 2026-11-15 (`MODERNIZATION_PLAN.md`, section 7, item 15). One job scores the messages of the main chat on the host's own CPU and keeps the scores in a file of its own, and the dashboard has its Quality tab again, for moderators and up. In the bot itself only the `/help` texts of `/cleanup` and `/purge` change. It went to production on 2026-11-15 (UTC), and the record of that deploy and of the cutover on the host is in [`docs/releases/26.2.0.md`](docs/releases/26.2.0.md).

### Added

- The chat research job, `dist/scripts/research.js`. It reads the main chat from the message archive and gives every message that has text and is not from a bot an effort score, a rule-based score, its novelty against the three messages before it, substantiveness and resonance (the replies it drew). It also builds one row of weekly measures per week. Cron starts it every 15 minutes, outside the bot process. A run looks at the last three days; the first run after 09:00 UTC goes over the whole channel and catches what the short window cannot see, such as a late edit or deletion and a reply to an old message. After a run the score file says what the archive says: new and edited messages have a score, deleted ones have lost theirs. A run can stop anywhere or be started twice, and the next one puts it right (#00295).
- The scores are in `data/research.db`, outside the bot's database: one row of about 100 bytes per message and one row per week. The first pipeline kept two vectors and a second copy of the text for every message in the bot's database, which had grown to 9.4 GB when the pipeline was taken out in May. The job computes the vectors, uses them and throws them away. The file refuses a run for another channel or another model, because that would mix two series. `RESEARCH_DB_PATH` moves the file and has to be the same for the bot and for the dashboard (#00295).
- The vectors come from all-MiniLM-L6-v2 at full precision, run on the machine's own CPU. No message leaves the host and no outside service is called. The model is pinned to one revision and to the SHA-256 of each of its four files, the files are checked on every load, and the library may not download anything by itself. The library, `@huggingface/transformers` 4.3.2 with its ONNX runtime, takes 470 MB and is not a dependency of the bot: `research/` has its own `package.json` and lockfile, and `npm audit` reports 0 vulnerabilities there (#00295).
- The Quality tab of the dashboard, for moderators and up. For a time window it shows five headline numbers, the last twelve weeks against the four before them, effort by week, the spread of the effort scores, ten weekly measures and three boards of authors with at least 200 scored messages in the window. Every measure has a small chart of its own; the spread and the weekly measures also come as tables, and the arrow keys move through the weeks of a chart. A banner says how many messages are scored and when the job last ran. On a host without a score file the page says that nothing has been scored there (#00295).
- `./deploy.sh` prepares the job on the host. It ships `research/package.json` with its lockfile and the `models/` folder, installs the library when the lockfile or the host's Node has changed, and runs `fetch-model`, which downloads a model file only when it is missing or is not the pinned one. Neither step can fail a deploy: a failure prints a warning with the command to run by hand (#00295).
- `scripts/quality-cron.txt` holds the one crontab line of the job and the command that installs it. `flock` skips a run while the one before it is still at work, and `nice` lets the bot go first on the host's two CPUs (#00295).

### Fixed

- The Active Flags card on the dashboard's Pulse page linked to the flags page, which was removed with the first pipeline in May, and led to a 404. It is a plain card now, like the one for modmail next to it.
- `scripts/quality-cron.txt` is checked out with LF line endings on every system. The deploy packs the working copy, and the crontab line of a Windows checkout would have ended in a carriage return, right after the redirect of the job's output (#00295).
- The failure table in `docs/operations/deployment-hardening.md` said that a failed migration logs a warning and the deploy goes on. `deploy.sh` has stopped there, before the restart, since #00063.
- The texts about `/cleanup` and `/purge` said that messages older than 14 days are skipped or cannot be deleted. Both commands delete them, one by one: `/cleanup` since the day it was written, 2026-05-01, and `/purge` since the repo's first commit. The `/help` entries of both commands say so now, and so do the bot handbook, the admin guide and the permission matrix, which also gave `/purge` a limit of 100 messages where the command takes up to 10,000 in one run. The commands themselves are unchanged.

### Performance

- A batch of texts for the embedding model is limited by what it costs in memory, which is texts x tokens x tokens, and no longer by its number of texts alone. One message of 512 tokens made its batch cost sixteen times that of 32 texts of 128 tokens, and the runtime keeps the most it ever needed. On 3,001 messages around the longest one of the main chat, with one thread: 2,026 MB and 46.9 s before, 392 MB and 36.2 s after. Every score is the same (#00295).
- The daily pass over the whole channel reads the archive a day at a time, not thirty days at a time, and fills its reply counts row by row. A pass with nothing to score over 1,965,039 scores, on the dev machine: 875 MB and 10.2 s before, 314 MB and 9.4 s after. On the host, where the pass also scored the 311 and then 323 messages that had come in: 1,142 MB and 33.3 s before, 632 MB and 26.2 s after. Both builds leave the same file (#00295).

### Changed

- The build writes a third bundle, `dist/scripts/research.js`, next to the bot and the slash command sync (#00295).
- The coverage floors follow the measured values: lines 45, statements 45, functions 51, branches 40.

### Removed

- Migration 086 drops five score tables of the first pipeline where they are empty: `general_messages_effort`, `general_messages_resonance`, `general_messages_score`, `general_messages_substantiveness` and `general_messages_overlay_weekly`. On the host each held 0 rows: the pipeline's scripts had kept running from cron after the tables were dropped in May, and five of them create their output table when it is missing. A table that holds a row stays, so a developer's copy of the study keeps its results. `user_names` stays too, because `scripts/charts` and `scripts/report` read it (#00295).

### Tests

- 341 test files and 6774 tests on the dev machine, up from 329 and 6584. The new ones cover the research job (144 tests: the text measures, the effort model, the embedder against a stand-in for the library, the archive reader, the score file, the weekly rows, the run and the command line), the Quality tab's queries and its loader, migration 086 and the research steps of `deploy.sh`. Nothing in the suite loads the embedding model (#00295).

### Upgrade notes

The steps on the host are in [`docs/releases/26.2.0.md`](docs/releases/26.2.0.md). In short:

- The deploy installs the job's library in `research/` and fetches the four model files into `data/research-model`, 91 MB together. It runs migration 086 after its database backup. No command is added or changed.
- The history of the main chat was scored once on the dev machine, 1,965,039 messages from 2021-10-08 on, and the finished file of 200 MB was copied to `data/research.db` before the first run. Without it the job would score the whole history on the host, 2,000 messages per run.
- The crontab line is installed once, by hand, with the command in `scripts/quality-cron.txt`. Nothing starts the job before that.
- No new environment key is needed. `RESEARCH_DB_PATH` is optional.

## [26.1.0] - 2026-11-15

26.1.0 carries out the owner's decisions of 2026-11-15 on the questions 26.0.0 left open (`MODERNIZATION_PLAN.md`, section 7). The outside API keys are set from Discord, `/investigate-artist` also searches the open web and rates by the mod handbook, `/purge` checks for a staff role, and the host moved from Node 20 to Node 24. It went to production on 2026-11-15 (UTC), and the record of that deploy and of the Node move is in [`docs/releases/26.1.0.md`](docs/releases/26.1.0.md).

### Breaking

- `/purge` refuses a caller without a staff role (bot owner, a configured mod role, Manage Server or reviewer access). Someone who was given the command in Discord's Integrations settings and has none of these can no longer run it (#00291).
- Log fields: the level number in the level-up and level reward lines and in the `/roles` lines is `levelNumber` instead of `level`, and the disk space alert carries `alertLevel`. Anything that reads those fields from the bot log has to follow (#00286).

### Added

- `/service-keys`, owner only: `status`, `set`, `clear` and `test` for the Google Vision, SauceNAO and e621 keys. A key is entered in a private form, tried against its service in one real request and stored only when the service accepts it. It goes into the host's `.env` and into the running bot, so it counts from the next scan or lookup on, without a restart. No reply, log line or error message shows a key (#00289).
- Google web detection as a fourth lookup in `/investigate-artist`. It finds pages on the open web that hold the image or a part of it, which is where a picture taken from a shop listing, a portfolio site or a social feed turns up. It runs on the Google Vision key, so there is no second key to set; without a key it is skipped and the report names it as skipped. Google bills every image sent, on the Google Cloud project, and that cost is not counted against `INVESTIGATE_MONTHLY_CAP_USD`. The report says how many images the run sent (#00290).
- The mod handbook has the three rules the artist criteria lacked: which process evidence is enough, the three six-month rules and work made on a base. It also says that it goes above the applicant-facing text (#00292).
- A lint rule that refuses a log call with a field named `level` (#00286).

### Security

- `/purge` was gated by Discord's Manage Messages default permission and the admin password. The default permission is only a default: a server admin can hand the command to anyone, and then the password was the one thing in the way. The handler checks for a staff role first and refuses before the password is compared, so a guess costs no cooldown and tells nothing (#00291).
- With `VERBOSE_PAYLOADS=1` the interaction router logs the first 300 characters of every form field at debug level. The `/config isitreal` setup forms take API keys, so a key entered while that flag was on went into the log file. Forms whose fields are keys are left out of the value log (#00289).
- The last step of the `/config isitreal` wizard rewrote the host's `.env` by itself. A key with a dollar sign could be stored as a different key, a second line for the same name brought the old key back after a restart, and a crash in the middle of the write could leave half of the file that holds every secret of the bot. It now uses the writer `/service-keys` uses, which replaces one line and renames a finished temporary file over the old one (#00289).

### Fixed

- Thirteen log calls passed a field named `level`, which replaces the line's own log level in pino's JSON output. "User leveled up to 15" read as a line of level 15, and the error line for a level reward that could not be granted carried the member's level instead of 50, so a scan of the log for errors passed over it. The ten log files on the host hold no such error line (#00286).
- `./deploy.sh` and the dashboard deploy workflow skipped `npm ci` after a Node upgrade on the host: the marker was the lockfile's hash alone, so it still matched while better-sqlite3 was built for the old Node. The key is now the lockfile's hash plus the module ABI number of the host's Node, in `node_modules/.install-key` (#00293).
- `./deploy.sh` applied `ecosystem.config.cjs` with `pm2 startOrRestart` and never ran `pm2 save`. When the PM2 daemon started again, it brought the apps back as they were defined at the last manual save. The full deploy and `--restart` save the process list now (#00293).
- Tests that mock the environment opened `data/data.db`, on a dev machine a copy of production, and created tables in it. The database module and the integrity check look at `process.env.DB_PATH` before they take the default.

### Performance

- Migration 085 drops `idx_msgarc_author_time` and `idx_msgarc_channel_time`. They held 208 MB of the 1,227 MB database, every archived message was written into both, and no query in the bot, the dashboard or the scripts reads through them: the planner on the host picks `idx_msgarc_guild_time` or the primary key every time. Replaying the last 40,000 live messages into a table rebuilt from the production keys, median of five rounds on the dev machine: 6,846 ms and 5.78 page writes a row with three indexes, 3,181 ms and 3.09 with one. The two heaviest report queries keep their plan and their time. The file does not shrink; the freed pages are reused as the archive grows (#00294).

### Changed

- `/investigate-artist` rates by the handbook where the applicant-facing requirements differ. Two of timelapse, layered source file and dated WIP photo are enough; the public line that asks for three sets of WIPs or layers stays listed, marked as overruled. The "Where the workflow is unclear" block is gone from the report. When a ticket's greeting carries the overruled line, the Notes say so, because the applicant was told it (#00292).
- The Google Vision key and the lookup keys are read from the process environment when they are used, not once at start. The skip texts in the `/investigate-artist` report and the hint on the gate config card point to `/service-keys` (#00289).
- The dashboard deploy workflow waits for the CI run of the same commit and deploys only when that run passed. Started by hand it does not wait. Each commit on `main` keeps its own CI run (#00287).
- First-party tickets: a member can hold one open ticket per type. The open button answers with a link to the ticket they already have and creates nothing; until now only a 5 second cooldown was in the way. That ticket system is not live, Ticket Tool is, so nothing changes in the server today (#00287).
- The ticket cutover guide is marked as on hold (#00287).

### Removed

- `scripts/deploy-commands.ts`, which nothing called: the deploy registers commands through `dist/scripts/commands.js`. `TODO.md`, whose three open lines moved to a todo (#00288), and `CLAUDE_CODE_PROMPT.md`. `.playwright-mcp/` is no longer tracked (#00287).

### Tests

- 329 test files and 6584 tests on the dev machine, up from 321 and 6363. The new ones cover `/service-keys` and the `.env` writer, web detection against stubbed answers, the staff check in `/purge`, the criteria against the handbook, migration 085, the database path under a mocked environment, and the install key and `pm2 save` steps of `deploy.sh` (#00289 to #00294).
- The coverage floors follow the measured values: lines 44, statements 44, functions 49, branches 39.

### Upgrade notes

What the upgrade needed on the host, and how it went there, is in [`docs/releases/26.1.0.md`](docs/releases/26.1.0.md). In short:

- The deploy registers `/service-keys` with Discord and runs migration 085 after its database backup. The migration drops two indexes and no data; the two `CREATE INDEX` statements that bring them back are in its header.
- The first deploy installs dependencies again in the root and in `web/`, because the install key is new.
- No new environment key is needed. The three outside keys are optional and are entered with `/service-keys set`.
- The host moved to Node 24.22.3 in the same maintenance window, after the release was running on Node 20. A second deploy then installed the dependencies again for the new Node. `engines` stays at `>=20.9.0` for this release, and CI keeps its Node 20 test leg.

## [26.0.0] - 2026-11-14

Version 26 is the end-of-2026 release; the number jumps from 7. It has one new command, `/investigate-artist`, and a modernization pass over the whole repository: security and reliability fixes from an audit, dependency updates, quality gates that pass for real and are now enforced, and four measured optimizations. The audit, everything that was deferred and why, and the decisions left for the owner are in [`MODERNIZATION_PLAN.md`](MODERNIZATION_PLAN.md). It went to production on 2026-11-15 (UTC), and the record of that deploy is in [`docs/releases/26.0.0.md`](docs/releases/26.0.0.md).

### Breaking

- Node: `engines` is now `>=20.9.0`. sharp 0.35 requires it and canvas 3.2 does not support 20.0 to 20.8. The host runs 20.20.2 (#00282).
- Dashboard sessions: a session cookie that does not decrypt is rejected. Anyone still holding a cookie from before cookies were encrypted signs in again (#00280).
- Dashboard API: the bot's internal API listens on `127.0.0.1` by default instead of all interfaces. Set `DASHBOARD_API_HOST=0.0.0.0` only if the dashboard calls the bot from another machine (#00280).
- Stats: weekly active users in the Stats Observatory and the Pulse daily chart show different numbers from this release on. The old ones were wrong (#00284).
- CI: lint, knip, the coverage floors and the new dashboard job fail the build now. They used to be soft or absent (#00283).

### Added

- `/investigate-artist`: an owner-only, private review aid for 2D artist verification tickets. Run inside the ticket, it reads the whole history, fetches every image the applicant posted, runs reverse image lookups (Fluffle, e621 and SauceNAO where a key is set), gathers the applicant's server history and asks the Claude API to rate the application against the handbook's own criteria. The answer is ephemeral: an advisory score, a per-criterion breakdown with the evidence behind each rating, every lookup match with its link, flags, follow-up questions and what could not be determined. It never approves, denies, changes roles or messages the applicant, and nothing is posted in the ticket. Only user IDs in `OWNER_IDS` can run it, checked in the handler (#00279).
- Per-run token usage and estimated cost are recorded in `artist_investigation_run` (migration 084). The report footer shows the run's cost and the month's total, and a run that could pass `INVESTIGATE_MONTHLY_CAP_USD` is refused before anything is sent (#00279).
- Optional environment keys: `ANTHROPIC_WORKSPACE_ID`, `INVESTIGATE_MODEL`, `INVESTIGATE_MONTHLY_CAP_USD`, `INVESTIGATE_MAX_IMAGES`, `SAUCENAO_API_KEY`, `E621_LOGIN`, `E621_API_KEY`, `PROVENANCE_USER_AGENT` (#00279).
- `DASHBOARD_API_HOST`: bind address of the bot's internal dashboard API, `127.0.0.1` by default (#00280).
- A test that holds the hand-written `/help` registry against the registered slash commands. A new command has to be added to the registry or to a short hidden list (#00283).

### Security

- Dashboard sessions could be forged. When a session cookie failed to decrypt, the server parsed it as plain JSON, so anyone could write a cookie naming any user at any tier, owner included. A cookie that does not decrypt and authenticate now gives no session (#00280).
- The GitHub bot token could leak. `/update banner`, `/update avatar` and the server audit docs job put the token in the push URL, so a failed push printed it in a public Discord reply and in the logs. The token now reaches git through an environment-supplied header, never the command line or the remote URL; Discord gets a fixed message and the log line is scrubbed (#00280).
- The bot's internal dashboard API listened on all interfaces and compared its shared secret with `!==`. It now binds to loopback by default and compares in constant time (#00280).
- GitHub workflows run with `contents: read` unless they push, and the third-party gist action is pinned to a commit instead of a tag (#00280).

### Fixed

- Panic mode was off after every restart until the full member fetch finished. Its state is now loaded before the member cache warm-up (#00281).
- A modmail open that died half way left a `pending` row that blocked that applicant's modmail for good. Pending rows older than 120 seconds are treated as abandoned, and a thread that was created but never registered is deleted. An open that is still running after 120 seconds can now be overtaken by a second one (#00281).
- A failed log-channel send aborted the rest of the member join and leave handlers: join tracking, the verify thread, leave tracking, flag dismissal and the review card refresh. Both sends are guarded now (#00281).
- Verify thread cleanup was skipped for members who left without a submitted application. It runs for every leaver (#00281).
- Ticket attachment downloads and the image downloads in `/update banner` and `/update avatar` had no timeout, so one stalled download held up everything behind it. Both give up after 30 seconds (#00281).
- Shutdown: one throwing scheduler stop skipped the remaining buffer flushes and the database close. Each step is isolated now, and the buffered welcome batch is posted on shutdown (capped at 5 seconds) instead of being dropped (#00281).
- `/redeemreward` removed the member's ticket role before checking the artist queue, so an empty queue cost them the ticket. It checks the queue first and spends nothing when it is empty (#00281).
- Slash commands that had already deferred were recorded as 10 second event timeouts. Interactions get a 15 minute budget, the lifetime of an interaction token; every other event keeps 10 seconds (#00281).
- Opening a ticket reported "Failed to open ticket" when only the welcome message failed to post, although the channel and the ticket existed. The reply now says the ticket opened and the welcome message could not be posted (#00281).
- A discord.js client `error` event had no listener and could take the process down. It is logged now (#00281).
- Weekly active users in the Stats Observatory and the Pulse daily chart were computed from fractional day buckets: one bucket per second instead of one per day. Weekly active users undercounted and the chart showed 1 for most days. Both use whole days now (#00284).
- `./deploy.sh` never installed dependencies on a host that already had a lockfile. It compared the local lockfile with the remote one after its own tarball had replaced the remote one, so the two always matched and `npm ci` was skipped. The host was still running on packages installed in May 2026 while later deploys shipped newer lockfiles, and this release would not have started on them. The script now records which lockfile `node_modules` was installed from, in `node_modules/.lock-sha256`, and installs whenever that differs from the lockfile on the host. A new test runs the script against a fake remote (#00285).
- The dashboard deploy workflow shipped `web/package-lock.json` and never installed from it. It now runs `npm ci --omit=dev` on the host when the lockfile changed, using the same marker as `deploy.sh` (#00285).
- `scripts/cleanup-backups.sh` deleted nothing: it built its keep list from one file name pattern and deleted by another. The repo now has the version the host has run from cron since October 2026, which prunes the deploy snapshots and the migration runner's copies (#00269).

### Performance

Query numbers were measured on a read-only copy of the production database, median of several runs.

- Stats refresh query, 101-day lookback: 478,091 rows in 1084 ms to 9,899 rows in 747 ms. Pulse daily query for 30 days: 109,340 rows in 119 ms to 30 rows in 32.5 ms. Both come from the day-bucket fix above (#00284).
- `/activity` heatmap groups messages by hour in SQL instead of reading every row. 8 weeks: 222,882 rows in 69.7 ms to 1,352 rows in 32.1 ms. 1 week: 19.5 ms to 6.8 ms. The image is unchanged (#00284).
- `/audit members` loads the guild's message authors once instead of scanning the activity table for every member. The activity lookups for 100 members went from 13,694 ms to 310 ms. An index was measured as the alternative and rejected: 4.8 s to build, 95 MB on disk, and it slowed a 50,000-row insert from 470 ms to 1,558 ms (#00284).
- Leaderboard and heatmap images are encoded off the event loop. The encode of a 1600x1900 image blocked the loop for 100.0 ms and now blocks for 0.4 ms; the bytes are identical (#00284).

### Changed

- A failed push from `/update` or the server audit docs job shows a fixed message in Discord. The detail is in the bot log (#00280).
- CI runs on Node 24 with a second test leg on Node 20, uses the current action majors, cancels superseded runs, has job timeouts and also builds pushes to `release/**` (#00283).
- Coverage counts every file in `src/`, not only the files a test imports, which moved the reported line coverage from 47.7% to 39.8% without any code changing. The floors are set one point under the measured values: lines 43, statements 43, functions 48, branches 37 (#00283).
- Lint passes with 0 errors (it had 1274) and is a hard gate. `no-explicit-any` stays an error in `src/`, is a warning in `scripts/` and is off in tests and migrations (#00283).
- knip passes and is a hard gate; a dead barrel file, an unused test helper and a handful of unused exports are gone (#00283).
- The dashboard has a CI job: `svelte-check` and a production build (#00283).
- The files this release adds follow the prettier config; 41 of them had to be reformatted. 819 older files fail `npm run format:check`, so that gate stays soft until they are formatted in one commit of their own (#00283).
- vitest, eslint and prettier skip `.claude/worktrees/`, where each worktree is a full copy of the repo (#00283).

### Dependencies

- fastify 5.8.5 to 5.12.8 (four high advisories) (#00282).
- discord.js 14.27.0 to 14.28.1, with undici at the patched 6.29.1 (#00282).
- sharp 0.34.5 to 0.35.5 in the bot and the dashboard (bundled libvips and libheif advisories); `@types/sharp` is gone because sharp ships its own types (#00282).
- `@anthropic-ai/sdk` moves from a 0.91 dev dependency to a 1.8 runtime dependency, since production installs without dev dependencies (#00282).
- In-range updates: Sentry 10.78.0, canvas 3.2.3, dotenv 17.4.2, pino 10.4.0, vitest 4.1.12, eslint 9.39.5, typescript-eslint 8.72.2, knip 6.45.1, prettier 3.10.1, tsup 8.5.1; in the dashboard SvelteKit 2.70.4, svelte 5.57.3, vite 7.3.8 and mermaid 11.17.2, which clears the critical dompurify advisory (#00282).
- Overrides for packages that are no longer in the tree are removed, and the fast-uri and brace-expansion floors are raised (#00282).
- Both `package.json` files carry an `allowScripts` allowlist, so `npm ci` on npm 11.21 runs the native builds it needs without the install-script warning (#00282).
- `npm audit` for the bot went from 26 findings (11 high) to 1: zod, which needs the zod 4 major and whose advisory is in a v4 code path this repo does not use. The dashboard went from 28 (1 critical, 8 high) to 14, none critical or high (#00282).
- Held back: better-sqlite3 stays at 12.4.1 in the bot and 12.6.2 in the dashboard while the host runs Node 20. Releases from 12.10.0 on ship no prebuilt binary for Node 20, so the host would compile them from source. The major upgrades (Sentry 11, zod 4, vitest 5, eslint 10, TypeScript 7, SvelteKit 3 with Vite 8) are deferred with reasons in `MODERNIZATION_PLAN.md` (#00286).

### Tests

- 321 test files and 6357 tests in a clean checkout, up from 289 and 5736. The new ones cover `/investigate-artist` with every external API mocked, each security, reliability and performance change, and the dependency install step of `deploy.sh` (#00279 to #00285).

### Upgrade notes

26.0.0 went to production on 2026-11-15 (UTC). What was done on the host, what was checked afterwards and how to roll back are in [`docs/releases/26.0.0.md`](docs/releases/26.0.0.md). What the upgrade needs:

- Node 20.9.0 or newer on the host. It runs 20.20.2.
- In the host `.env`: `ANTHROPIC_API_KEY`, `ANTHROPIC_WORKSPACE_ID` and the owner's Discord user ID in `OWNER_IDS`. Optional: `SAUCENAO_API_KEY`, `E621_LOGIN` and `E621_API_KEY` (free accounts), `INVESTIGATE_MONTHLY_CAP_USD` (default 200). Without `OWNER_IDS` the command refuses everyone; without the Anthropic key it runs the lookups and gives no assessment.
- The first deploy of this version installs dependencies on the host from scratch: `npm ci --omit=dev` in the root and in `web/`. That took 10 and 17 seconds, and it removes any package that was added there by hand.
- The deploy runs migration 084, which only adds two tables (`artist_investigation_run`, `artist_provenance_cache`).
- `./deploy.sh` registers the slash commands on the host as step 6.6, which is what makes `/investigate-artist` appear. If it prints a registration warning, run `npm run deploy:cmds` on the host.
- A push to `main` also starts the dashboard deploy workflow, because `docs/**` and `web/**` changed.
- Anyone still holding a dashboard cookie from before cookies were encrypted is asked to sign in again.

## [7.0.0] - 2026-09-02

Major version for the September performance and housekeeping passes. 6.2.0 and 6.2.1 are the code already running in production; 7.0.0 is that code with the version raised, because the operational contract changed in ways a patch number hides: environment keys and scripts are gone, the retention scheduler deletes data once enabled, the gateway asks for less, and the process list on the host is different. Nothing in this section is new code beyond the version bump. The detail is in the two sections below.

### Breaking

- Environment: `TRUST_PROXY`, `CORS_ORIGIN`, `NSFW_TAGGER_ENABLE`, `SSH_HOSTS` and `REMOTE_SSH` are removed from `.env.example`; nothing ever read them. The example now defaults `LOG_LEVEL` to `info` (#00272).
- Retention: with `RETENTION_ENABLED=true` the bot deletes security issue history older than 90 days, consumed confirmations older than 1 day, config audit log rows older than 365 days, restored role snapshots older than 180 days, deploy backups beyond the 3 newest plus 7 days, and its own verification review posts older than 30 days. The default stays `false`, which logs a daily dry run (#00265, #00269, #00258).
- Gateway: the `GuildPresences` intent is no longer requested. Anything that read member presence sees nothing (#00266).
- Scripts: 20 one-off scripts are deleted; `scripts/README.md` lists what remains (#00271).
- pm2: `pawtropolis-backfill` is no longer in `ecosystem.config.cjs`. Run `scripts/backfill/run.ts` by hand when an archive backfill is needed (#00276).
- Internal exports: 196 unused exports and 103 unused types are gone from `src/`. Code outside this repository that imported them breaks (#00271).
- Tests: the suite creates `tests/.tmp/vitest-<pid>-<pool>.db` from the fixture schema and never opens `data/data.db` (#00274).
- Docs: the generated snapshots (`docs/index.md`, `architecture.md`, `SLASH-COMMANDS.md` and five more) moved to `docs/_archive/2026-scan/`; links to the old paths are dead (#00272).

### Upgrade notes

- Production `.env`: `LOG_LEVEL=info`, no `*_SCHEDULER_DISABLED=1` lines, `SENTRY_PROFILES_SAMPLE_RATE=0`. The 6.2.0 deploy already applied this on the host (`.env.bak-6.2.0` holds the previous file).
- One day after running with `RETENTION_ENABLED` unset, read the `retention` and `retention_backups` dry-run lines, then set `RETENTION_ENABLED=true` and restart the bot.
- Live pm2 logs are `~/.pm2/logs/pawtropolis-out-<pm_id>.log`; the id-less `pawtropolis-out.log` is a stale file from an earlier process id.
- Regenerate `docs/reference/database-schema.md` with `npm run docs:schema` after any migration; `npm run knip` reports dead code.

## [6.2.1] - 2026-09-02

Housekeeping release after the 6.2.0 performance pass: dead code out, documentation checked against the code by tests, the dashboard config editor completed.

### Added

- Dashboard config editor covers every column the bot accepts: QOTD review channel and role, verify thread parent, unverified rules channel, level reward DMs, pulse excluded categories and the vote-out threshold (#00273).
- Documentation parity tests under `tests/docs/`: handbook and command reference against the registered commands, permission matrix against `roles.ts`, both env example files against the variables the code reads, and the config editor against the bot's allowlist (#00272).
- `npm run knip` dead-code report, also a soft CI step; `npm run docs:schema` regenerates the database schema reference from the fixture schema (#00271, #00272).
- Handbook sections for `/modmail`, `/movie`, `/event`, `/attendance` and `/resetprofile`; permission matrix rows for `/attendance`, `/modmail` and `/resetprofile` (#00272).

### Changed

- Google Vision pauses avatar scans for six hours after a 403 or 429 instead of failing every member join (#00275).
- The public handbook page no longer shifts its layout when the Inter web font loads (#00275).
- `.env.example` documents every variable the bot reads (38 operator knobs were missing) and drops five keys nothing read; `web/.env.example` gains the twelve dashboard keys it lacked (#00272).
- README, deployment and troubleshooting docs describe the current deploy flow, the operator knobs, backup pruning, the VACUUM procedure and how to read the performance log events (#00272).

### Removed

- 196 unused exports and 103 unused types across 60 files, found by knip and confirmed by `tsc` (#00271).
- 20 finished one-off scripts; `scripts/README.md` indexes what remains (#00271).
- The `pawtropolis-backfill` pm2 app, whose run completed (#00276).
- Generated documentation snapshots from March to June (moved to `docs/_archive/2026-scan/`) and the tracked `graphify-out`, `_charts_out`, `charts` and `design_handoff` output directories (#00272, #00261).

## [6.2.0] - 2026-09-01

Performance release. Nothing here changes what the bot does for members; it changes how much work each event, command and scheduler costs, and it makes that cost visible.

### Performance

- Interaction and member-event handlers import their modules statically instead of with `await import()` inside the click path (#00263).
- Prepared statements are cached in both the bot and the dashboard, so repeated SQL no longer compiles per call (#00263).
- The message path checks in-memory state (open modmail threads, active DM sessions, first-message and non-ticket channel caches) before touching the database (#00263).
- Modmail and ticket private threads add staff four members at a time; overwrites that are already granted are skipped (#00263).
- Reviewer permissions read from the config cache; short-code lookups and draft collision checks use indexes (#00263).
- The gate reads its banner asset once per process and waits for the review card event instead of polling (#00263).
- Invite tracking writes only changed invites; leave classification does one audit-log fetch (#00263).
- Mod metrics recalculate hourly; the Patreon sweep, security audit and NSFW audit read the member cache instead of fetching, and the security audit only posts when something changed (#00277, #00264).
- The NSFW avatar audit skips Vision calls for avatars it has already scored and found clean (#00264).
- Observatory rolling-author and cohort queries are set-based; search resolves usernames from `user_cache` instead of REST (#00264).
- Attendance is recorded in one transaction; inventory capture fetches the audit log once per guild per drain (#00264).
- The database is memory-mapped, the WAL is capped at 64 MB, and the dashboard page cache is smaller (#00265).
- Migrations back up with the online backup API and keep two copies (#00265).
- Startup warm-ups run concurrently, the message cache is smaller, `PRAGMA optimize` runs before close, and canvas and sharp load on demand (#00266).
- Logging writes through an asynchronous stream that is flushed on shutdown and fatal errors; Sentry profiling is opt-in (#00266).
- Badge SVGs and the manifest are served from memory; backup checksums stream instead of reading whole files (#00266).
- The dashboard streams backfill progress every 3 seconds with change-only payloads, caches the handbook what's-new walk per tier and day, streams ticket attachments from disk, and decodes one art upload at a time (#00267).
- The `GuildPresences` intent is gone: nothing reads presence, and the online count comes from the guild snapshot (#00266).
- User identity upserts are skipped when nothing changed (#00267).

### Operations

- The database integrity check runs in a child process every 6 hours instead of inline on every 60 second health tick; the boot check defaults to `quick` in production (#00277).
- Event handler timeout timers are cleared when the handler finishes (#00277).
- New retention scheduler: hourly full-text catch-up for the action log, daily `PRAGMA optimize`, and pruning of expired rows, deploy backups and 30-day-old verification review posts. Deletes run only with `RETENTION_ENABLED=true`; otherwise the scheduler logs what it would remove (#00265, #00269, #00258).
- Slow transaction warnings name the calling file and line (#00270).
- The system page shows database file, WAL and free-page sizes, the archived message count and event-loop lag; `/health` reports the last off-process integrity result (#00277).
- `scripts/cleanup-backups.sh` looks in `data/backups` and matches the names `deploy.sh` writes (#00269).
- New optional environment knobs: `SENTRY_PROFILES_SAMPLE_RATE`, `DB_INTEGRITY_INTERVAL_HOURS`, `SECURITY_AUDIT_INTERVAL_MINUTES`, `PATREON_SWEEP_INTERVAL_MINUTES`, `MOD_METRICS_INTERVAL_MINUTES`, `LOOP_LAG_WARN_P99_MS`, `RETENTION_ENABLED`. The example file now defaults `LOG_LEVEL` to `info` and the Sentry trace rate to 0.05.
- Dropped the unused `@google-cloud/vision` and `adapter-auto` dependencies; `@types/node` moved to dev dependencies (#00266).

### Fixed

- The dashboard modmail filter is whitelisted and bound as a parameter (#00267).

### Tests

- The suite runs against a per-worker temporary database seeded from the fixture schema instead of `data/data.db` (#00274).

## [6.1.0] - 2026-08-29

Everything landed since 6.0.0 (2026-05-15). Three headlines: the public Stats
Observatory page, the Sage Observatory redesign of the whole dashboard, and a
196-finding multi-agent codebase audit worked end to end. Underneath that,
TypeScript strict mode finished, the test framework upgraded, large modules
split apart, and every May security finding cleared.

### Added

- **Sage Observatory design system**: a token-based visual language adopted across
  every dashboard route and component, with three themes plus a Night/Day toggle, a
  Legacy switch, and an Appearance panel. The old four-style switcher and its alias
  token layer are gone. The public Observatory page also gained an optional classic
  Windows 95/98 desktop theme.
- **Handbook bookmarks**: star any section from its heading or from the table of
  contents; saved sections appear in a rail alongside the doc and persist per user
  rather than living in the browser.
- **Handbook diagrams**: ```mermaid fences render as diagrams instead of literal
  source, which fixes the Mod Handbook decision-flow chart.
- **Handbook what's-new highlights**: a section marked with an HTML comment carries a
  "New" badge and appears in a banner on the handbook and the dashboard home for a
  week, then drops off on its own.
- **Stackable reward inventory** (`/stash`, `/redeem`, migration 083): a Discord role
  is binary, so a second copy of a reward role used to be lost. Reward roles are now
  captured into a per-user ledger that stacks. Capture waits out a grace window so
  Mimu and Amari can finish their own post-grant checks, queues in SQLite so a restart
  mid-window still banks the item, and reads the audit log so a role handed out by a
  member of staff is left alone. `/redeem` hands one role back for the existing
  `/redeemreward` and `/usebyte` flows to consume.
- **Claim all open** on the reviews queue, for the bot developer.
- **Level reward DM toggle** (migration 082, wired into `/config`): silence reward DMs
  per guild.
- **Welcome flow**: the welcome embed is sent by DM and chat gets a single grouped
  ping line instead of one message per member.
- **Modmail** acknowledges relayed applicant DMs.
- **`/redeemreward` opened to all staff** (Junior Moderator and above).
- **Verified YCH role** wired into the art channel ping.

- **Stats Observatory** (`/observatory`): a public, zero-JavaScript stats page
  with its own fixed night-sky theme, separate from the rest of the site. Fourteen
  server-rendered SVG and pure-CSS charts (member growth, joins vs leaves, a 7x24
  activity heatmap, cohort retention, channel and voice activity, event turnout,
  QOTD funnel, top reactions, and an anonymized moderation-transparency block). The
  page reads only precomputed rollup tables (migration 078) refreshed out of band by
  `npm run stats:refresh`, so a request is a handful of small indexed reads: 3
  network requests total (1 HTML + 2 CSS), no client JS, no web fonts, no images.
  One-command update path documented in `docs/operations/stats-observatory.md`.
  (#00049 to #00055)
- **`/changelog` web page**: this changelog, rendered and themed on the dashboard.
  `/CHANGELOG.md` redirects here. (#00059)
- **`gen:test-schema` script**: regenerates `tests/fixtures/schema.sql` from a
  fully migrated database so the test fixture cannot silently drift from the real
  schema. (#00045)

### Changed

- **196-finding codebase audit** from a full multi-agent pass, filed as tracked issues
  and worked through in batches across commands, core and schedulers, modmail, review
  handlers, verify and gate, scripts and migrations, and the web dashboard.
- **Tautological tests replaced**, in two waves: suites that asserted against string
  literals now exercise the real modules.
- **Migration runner owns stamping** and supports an optional `verify<Version><Name>`
  post-condition, so a body that half-applies without throwing rolls back instead of
  being recorded as applied (#00141).
- **Observatory churn, cohort and pulse figures** derive from the append-only
  `action_log`, and member departures are logged as events.
- **Byte token config** extracted to `src/constants/byteTokens.ts` so modules needing
  only the role IDs no longer pull in prepared statements at import time.
- **Dead code removed**: the unregistered `/analytics` and `/approval-rate` modules,
  the duplicate review barrel, the help search-session and nonce machinery, the Xenova
  embed pipeline and its production cron entry, and a long tail of unused exports.

- **TypeScript strict mode completed.** Enabled `noUncheckedIndexedAccess`
  (354 errors cleared across `src/lib`, `src/web`, `src/features`, `src/commands`,
  and `scripts`) and `noUnusedLocals` + `noUnusedParameters` (114 unused symbols
  pruned). Index access is now guarded everywhere; dead imports and variables are
  gone. (#00024)
- **Vitest upgraded 3.2.4 to 4.1.7** (with `@vitest/coverage-v8` and `@vitest/ui`).
  Fixed the v4 fallout: mock constructors now use function implementations, default
  mock implementations are re-established between tests (v4 resets them), a stale
  mock path was repointed, and two tests that had been passing for the wrong reason
  now exercise the real code path. (#00032)
- **Large modules split for readability**, no behavior change: `index.ts`
  (2705 to 341 lines) into `src/events/` handlers plus a startup module (#00007);
  `dashboardApi.ts` (1792 to 114) into 11 route modules (#00008); `audit.ts`
  (1760 to 115) into subcommand modules (#00009); `serverAuditDocs.ts` into
  analyze/docs/types modules (#00010); and `gate.ts` (1602 lines) into a
  Discord-independent state machine plus focused handler modules (#00011).
- **TypeScript upgraded to 6.0.3** (#00033) and **typescript-eslint to ^8.59.4**
  (#00034).
- `@anthropic-ai/sdk` moved to devDependencies (offline tooling only), out of the
  production install footprint (#00038).

### Fixed

- **Byte tokens**: redemption is grant-then-consume with rollback, the confirm button
  is guarded against double-clicks, overlapping multipliers resolve longest-wins, and
  expiry reconciles per row (#00062, #00064, #00146, #00166, #00170).
- **Patreon art tickets**: redemptions are tracked, so a tier granting more than one
  ticket re-issues the role instead of permanently under-paying the top tier (#00077,
  #00085).
- **`/redeemreward`**: the next artist is claimed atomically at confirm time, closing a
  race where two back-to-back confirms drew the same artist; a spend now hard-fails
  when the recipient does not hold the ticket role.
- **Modmail**: the 7-day reopen window parses `closed_at` as UTC, threads resolve
  before reopening in place, and `modmail_delete_on_close` is honored (#00114, #00116).
- **Review**: ephemeral claim feedback no longer clobbers the public card, post-defer
  error handlers stay ephemeral, duplicate review cards are guarded, and vote-out
  survives the member leaving (#00073, #00074, #00078, #00079, #00138, #00142).
- **Art**: `art_job` timestamps parse as UTC, the monthly leaderboard boundary is
  computed in SQLite UTC, and the reassign INSERT binds `ticket_id` so the transaction
  commits.
- **Push notifications**: a stale cached tier is no longer trusted at send time, and
  demoted subscriptions are pruned, closing a tier-gated PII leak.
- **Verify**: the Finalize button is acknowledged, and the identity-document log
  channel resolves from per-guild config with an env override (#00162).
- **Gate**: `fetchPins().items` is treated as an array, and DM verification sessions
  are scoped by guild (#00164, #00239).
- **Timers**: the health-check timeout and the rate-limit cleanup interval are cleared
  and unref'd (#00189, #00238).
- **Retention**: the daily `message_activity` prune is actually scheduled (#00250).
- **Stats**: permanent rejections are counted via the `permanently_rejected` flag.
- **Web**: the OAuth state cookie is scoped to the apex domain, the bot owner can log
  in without guild membership, and the review queue cache busts on review events.

- **Error-card "Ping developer" is now rate limited per trace** (10 minutes). One
  error pings the bot dev once no matter how many times the button is clicked;
  blocked clicks get an ephemeral reply instead of another public ping. (#00058)
- **Dashboard reset-to-Discord theme button restored**: a refactor had removed the
  function and its backing state while the button kept calling it, so it threw at
  runtime. Also fixed the remaining web type errors (scan-session null narrowing,
  art job `thumbnailUrl`, two async GSAP callbacks): web `svelte-check` is now at
  zero errors. (#00057)
- **`/api/export`**: removed two routes that referenced a nonexistent table and
  column and returned 500 in production. (#00044)
- **Migration runner**: repaired migrations the runner could not apply, and guarded
  `applied_at` formatting against millisecond and invalid values. Regenerated
  `schema.sql` from the post-077 dump (88 tables) and dropped all `MISSING_DDL`
  shims. (#00045)
- **Litestream**: the replication data directory must be writable; corrected a
  read-only mount assumption.

### Security

- Patched all HIGH and CRITICAL npm vulnerabilities across root and `web/`: removed
  the unused `@xenova/transformers` (32 transitive packages dropped), upgraded
  fastify, discord.js, and the web Vite/SvelteKit/Svelte chain, and added overrides
  for protobufjs, fast-uri, jws, minimatch, and ws. (#00002, #00003, #00004)
- Upgraded Sentry packages (`@sentry/node`, `@sentry/profiling-node`) 26 patches
  forward. (#00005)
- `npm audit fix`: rollup path-traversal (HIGH) and ajv ReDoS (moderate) in the root
  build chain (#00048); postcss XSS and brace-expansion DoS in `web/` (#00056).
  Both audits are now clean of all non-`cookie`-chain issues.
- **CSRF**: state-changing dashboard routes now require an `Origin` in the
  configured allowlist (#00006).
- Guild slash commands hidden in DMs via `setDMPermission(false)` (#00025); deploy
  lock moved out of world-writable `/tmp` (#00028); SSH host validation added to
  `deploy.sh` (#00039); database auto-backup before deploy is now the default
  (#00031).

### Internal

- **Performance**: SSE-driven cache invalidation plus bounded review, modmail, heatmap
  and pulse queries (#00094, #00149, #00176, #00177, #00244).
- **Documentation**: `/stash` and `/redeem` documented in the bot handbook, the
  permissions matrix and the slash-command reference; the stale `/sync` row removed
  (it is not a registered command); the missing `/usebyte` row added; and the
  Moderation category row that appeared twice with different contents merged.

- **Test coverage expanded** without booting the bot: web API route and dashboard
  page tests (about 125 tests, new `tests/web/` helpers) (#00012); SSE handler tests
  (#00043); `flagsStore` CRUD (#00047); `securityDiff` and `avatarScan` helpers
  (#00016, #00017); scheduler smoke tests (#00018); `health` timeout and
  `hasStaffPermissions` suites restored (#00015, #00014). The suite is now 252 files
  / 5457 tests, green, no skips.
- CI: smoke-check the built artifact with `node --check dist/index.js` (#00030);
  Discord webhook alert on cron failures (#00027).
- Operational hardening: PM2 `kill_timeout` raised for graceful shutdown (#00029);
  `/listopen` rate limited per guild (#00019); ESLint env configured for
  scripts/workers/web/Svelte runes, cutting `no-undef` noise about 91% (#00023);
  `web/` reformatted with Prettier (#00022); `.env.example` synced with the runtime
  variables and stale `.env` backups removed (#00041, #00042).
- Replaced `any` with precise types in `scripts/commands.ts` and `opsHealth.ts`
  (#00020, #00021); resolved or annotated stale `TODO`s in `activityTracker`,
  `art.ts`, and `build-overlay-weekly.mjs` (#00036, #00035, #00037).

## [6.0.0] - 2026-05-15

Major release. Ships a new `/handbook` web page that mirrors every word of
`docs/` and renders it with per-section permission badges sourced from the
viewer's Discord roles. Also folds in the in-flight bot-side work from the
Unreleased section (cookie-cutter `/testidea`, `/help` drift closure, full
docs sweep, error-card buttons).

### Added

- **`/handbook` web page** (`web/src/routes/handbook/**`): Permission-aware
  live documentation at `/handbook` on the dashboard. Server-renders each
  `docs/*.md` file at startup with `marked.lexer()`, then walks the token
  tree to produce custom Svelte components (`MdNode`, `CommandSection`,
  `SectionBlock`, `Heading`, `Paragraph`, `Lists`, `Table`, `CodeBlock`,
  `Blockquote`, `Callout`, `Inline`, `PermissionBadge`, `LoginCta`). Every
  command and section gets a tier badge: green dot for "you can run this",
  lock icon + 55% body opacity for "you can read it, but cannot run it."
  Logged-out visitors see public-tier content with an inline sign-in CTA on
  staff-only sections. Mobile gets a bottom-sheet "On this page" TOC; the
  doc index lives in a left rail on desktop and a sliding drawer on phones.
- **Permission resolver** (`web/src/lib/server/handbook/permissionResolver.ts`):
  Parses "Who can use it" prose into a structured `HandbookTier` requirement.
  Handles `Bot Owner`, `Community Manager+`, `Senior Admin+`, `Admin+`,
  `Senior Mod+`, `Moderator+`, `Junior Mod+`, `Gatekeeper+`, `[GK]` (exact),
  bare `Staff` (treated as Gatekeeper+), Discord permission fallbacks
  (`Manage Messages`/`Manage Guild`/`Manage Roles`), `Mod Team`/`Community
  Ambassador`/`Server Artist` (viewer tier), and hybrid statements like
  `Manage Roles OR Community Ambassador OR Mod Team` (resolves to the
  lowest tier that satisfies the floor).
- **`/testidea` bot-dev cookie cutter** (`src/commands/testidea/currentAction.ts`):
  Rotating mass-action slot for the bot dev. Snapshot/restore are scoped by
  `ACTION_ID` so the action body can be swapped without schema churn or
  cross-contamination of stored state. Bot-owner-only.
- **Error-card action row** (`src/lib/errorCardV2.ts`,
  `src/handlers/errorCardButtons.ts`): Every "Command Failed" embed now
  ships with **Ping bot dev**, **Copy trace**, and **Run trace** buttons.
  *Ping* mentions `OWNER_IDS[0]` with the trace ID (staff-gated). *Copy*
  replies ephemerally with the trace ID in a code block for manual copy.
  *Run trace* invokes the same renderer as `/developer trace <id>` and
  replies ephemerally (staff-gated). All three reuse the existing trace
  cache.

### Changed

- **`/help` drift closed** (`src/commands/help/registry.ts`): 12 commands
  that were registered but missing from `/help` are now documented
  (`welcomebatch`, `verify`, `admin-migrate-unverified`, `cleanup`,
  `restoreroles`, `postticketpanel`, `closeticket`, `assignticket`,
  `review-set-notify-config`, `review-get-notify-config`,
  `review-set-listopen-output`, `qotd`). Six phantom standalone analytics
  entries (`activity`, `approval-rate`, `modstats`, `modhistory`,
  `analytics`, `analytics-export`) folded into one `/stats` parent with
  subcommands, mirroring how `/gate` and `/config` are modeled.
- **Docs sweep** (`docs/`): `BOT-HANDBOOK.md`, `PERMS-MATRIX.md`,
  `ADMIN-GUIDE.md`, `LEADERSHIP-GUIDE.md` now cover every shipped command.
  New `docs/TICKET-SYSTEM-GUIDE.md`. `docs/reference/slash-commands.md`
  converted to a short pointer so we don't sign up to keep two indexes in
  sync.

### Fixed

- **`deploy:cmds` on EC2**: Switched the npm script from
  `npx dotenvx run -- tsx ...` to `npx -y tsx ...`. The unscoped `dotenvx`
  package is now 404 on npmjs (renamed to `@dotenvx/dotenvx`), and EC2's
  `npm ci --omit=dev` strips local `tsx`. `npx -y tsx` fetches the binary
  on demand and runs `deploy-commands.ts` which already imports
  `dotenv/config` itself, so the wrapper was redundant.

### GitHub Discord Badge System (2026-05-02)

GitHub Markdown cannot render Discord mention syntax. Added a self-hosted SVG badge system that renders Discord roles, channels, and users as Discord-style pills using the real names and role colors. Plan: `docs/roadmap/github-discord-badges-plan-2026-05-02.md`.

#### Added

- **Badge feature module** (`src/features/badges/`): `types.ts`, `registry.ts`, `color.ts`, `svgEscape.ts`, `renderSvg.ts`, `store.ts`, `resolve.ts`, `liveUpdates.ts`, `index.ts`. Stable kebab-style badge ids; XML-safe escaping; contrast-aware color helpers; pill renderer with stale + suffix variants; manifest IO with traversal-safe paths.
- **Public HTTP endpoint** (`src/web/badgeEndpoint.ts`): default port 3004. Routes `/badges/<id>.svg`, `/api/badges/manifest.json`, `/api/badges/health`. Direct Discord ID routes are gated behind `BADGE_ALLOW_DIRECT_DISCORD_ID_ROUTES=true` (off by default). ETag-based 304 handling.
- **Daily refresh scheduler** (`src/scheduler/badgeRefreshScheduler.ts`): refreshes every `BADGE_REFRESH_INTERVAL_HOURS` hours (default 24); initial refresh delayed 60s after bot ready; per-badge errors fall back to prior cache and mark stale.
- **Live event-driven updates** (`src/features/badges/liveUpdates.ts`): `roleUpdate`, `roleDelete`, `channelUpdate`, `channelDelete`, `userUpdate` listeners refresh just the affected badge within ~1.5s, debounced.
- **CLI helper** (`scripts/generate-badges.ts`): `--list`, `--id <id>`, `--dry-run` for offline regen.
- **Tests**: 60+ new tests covering escape, color, render, registry, store, resolve, endpoint, scheduler, live updates, and a docs guard test that fails on raw Discord mention regressions.
- **Docs**: `docs/reference/github-discord-badges.md`, `docs/reference/documentation-badge-style-guide.md`, `docs/operations/badge-refresh.md`, `docs/architecture/badge-system.md`. README has a Discord Badges section.

#### Changed

- `docs/MOD-QUICKREF.md`, `docs/BOT-HANDBOOK.md`, `docs/MOD-HANDBOOK.md` use generated badge image references instead of raw Discord mention syntax for the movie tier roles, Server Artist role, and `「✍️」writing` / `「🗣️」yapping-space` channels.
- `src/startup/web.ts` and `src/startup/schedulers.ts` mount the badge endpoint, scheduler, and live listeners.
- `.env.example` documents the new badge env vars.

### Reliability / Test / Orchestration Pass (2026-05-02)

Behavior-preserving hardening pass. No commands, customId formats, dashboard contracts, or features were changed. Plan: `docs/roadmap/pawtropolis-hardening-plan-2026-05-02.md`.

#### Added

- **Command registration drift guard**: `src/commands/runtimeManifest.ts` is the single source of truth for runtime command names; `src/index.ts` asserts at startup that the runtime command Collection matches. `tests/commands/registration.test.ts` (8 cases) ties `buildCommands.ts` to the manifest. Doc: `docs/reference/command-registration-invariants.md`.

- **Review kick transaction tests**: `tests/features/review/kick.test.ts` (12 cases) covering submitted/needs_info → kicked, terminal-state rejections, and audit row insertion. Tightened `reject.test.ts` to assert bound values (not just SQL shape) for the permanent rejection path.

- **Dashboard API authorization tests**: Pulled `TIER_ORDER`, `hasMinTier`, `missingStringFields`, `missingIntegerFields` out of `dashboardApi.ts` into a sibling `dashboardAuth.ts`. `tests/web/dashboardAuth.test.ts` (50 cases) covers the seven-tier hierarchy, fail-closed semantics for unknown tiers, body validation, and the `admin` requirement on permreject. Doc: `docs/reference/dashboard-api-security.md`.

- **Modmail routing observability tests**: Added 18 cases to `tests/features/modmail/routing.test.ts` covering image attachment selection, reply-mapping in both directions, `SAFE_ALLOWED_MENTIONS` application, transcript persistence, dashboard notification, forwarded-cache loop guard, and thread-fetch / DM-send failure paths.

- **Startup task wrapper + extracted modules**: `src/startup/runStartupTask.ts` standardizes the fail-soft try/catch shape; `src/startup/{schema,schedulers,web}.ts` host the corresponding ClientReady and gracefulShutdown sections. `tests/startup/runStartupTask.test.ts` (8 cases) verifies isolation. Doc: `docs/architecture/startup-lifecycle.md`.

- **DB schema utility extraction**: `src/db/columnUtil.ts` (extracted from `src/db/db.ts`) holds `addColumnIfMissing`, identifier validation, and definition sanitization. `tests/db/columnUtil.test.ts` (22 cases) and `tests/db/legacyGuard.test.ts` (7 cases) cover SQL identifier safety and the `__old` / `ALTER TABLE ... RENAME` guard regex. Doc: `docs/reference/database-schema-safety.md`.

- **Deployment hardening**: `deploy.sh` now supports env overrides for `REMOTE_USER` / `REMOTE_HOST` / `REMOTE_PATH` / `PM2_PROCESS_BOT` / `PM2_PROCESS_WEB`, SSH/SCP timeouts (`ConnectTimeout=15`, keepalive 30s × 3), an atomic remote deploy lock under `/tmp/pawtropolis-deploy.lock`, optional pre-deploy DB backup (`BACKUP_BEFORE_DEPLOY=1`), `--dry-run`, and a preflight summary. All existing flags (`--logs`, `--restart`, `--status`, `--fast`, `--web`, `--bot`, `--graceful`) keep working unchanged. Doc: `docs/operations/deployment-hardening.md`.

- **Observability and error cards reference**: `docs/reference/observability-and-error-cards.md` documents the structured-logging conventions, `withStep` / `withSql` usage, error card V1 vs V2, and `SAFE_ALLOWED_MENTIONS` policy.

- **CI policy doc**: `docs/operations/ci-policy.md` enumerates HARD vs SOFT gates with explicit promotion conditions for each soft gate.

#### Changed

- **CI typecheck is now a HARD gate**: Removed `continue-on-error: true` from the typecheck step in `.github/workflows/ci.yml` after fixing two real defects in `src/commands/cleanup.ts` (`requireMinRole` was being called with two args instead of three; channel-narrowing collapsed to `never` after the exhaustive type check). Lint, format, and tests remain SOFT with documented exit conditions.

- **Lazy module-level prepare for `src/features/tickets/counters.ts`**: `incrementStmt` is now lazy-prepared on first call rather than at module load, so the file imports cleanly on a fresh DB. The `service.ts` counterpart is tracked for the same treatment in the next pass; the test soft-gate in `docs/operations/ci-policy.md` documents the path forward.

#### Stats

- 6 new test files, 1 file with additions: `tests/commands/registration.test.ts`, `tests/features/review/kick.test.ts`, `tests/web/dashboardAuth.test.ts`, `tests/startup/runStartupTask.test.ts`, `tests/db/columnUtil.test.ts`, `tests/db/legacyGuard.test.ts`, `tests/features/modmail/routing.test.ts` (additions).
- ~125 new test cases.
- 3 new modules: `src/startup/{runStartupTask,schema,schedulers,web}.ts`, `src/commands/runtimeManifest.ts`, `src/db/columnUtil.ts`, `src/web/dashboardAuth.ts`.
- 7 new docs: registration invariants, dashboard API security, database schema safety, observability, startup lifecycle, deployment hardening, CI policy, plus the hardening plan in `docs/roadmap/`.

### Added

- **`/attendance` Command**: Public event attendance stats and leaderboards:
  - `/attendance user [user]`: View your own or another user's movie/game night stats
  - `/attendance leaderboard [type]`: View top event attendees with optional movie/game filter
  - Shows total qualified events, time spent, and recent event history
  - Leaderboard displays top 15 with user's own rank if not listed
  - Available to everyone: no permission requirements
  - See `src/commands/attendance.ts`

### Changed

- **`/event` Permission Update**: Now accessible to Event Host and Events Manager roles, in addition to Moderator+. Allows independent event hosts to manage movie/game nights without needing mod roles.

- **`/config set movie_threshold` → `/config set-advanced movie_threshold`**: Moved to fix Discord's 25-subcommand limit. The `/config set` group was at 26 subcommands which caused command registration to fail.

- **`/report` Command Enhancements**: Updated per manager feedback:
  - **Thread title is now the user ID**: Makes searching for existing reports easier
  - **Mod team ping**: Automatically pings `@Moderation Team` when a report is created
  - **Reuses existing threads**: If a user already has a report thread, new reports post there instead of creating a new thread
  - **Default channel fallback**: Now defaults to `#reports` if no report forum is configured via `/config set report_forum`
  - **New `actions` option**: Reporters can document what actions they took (e.g., "Deleted message", "Issued warning")

---

## [5.1.1] - 2026-01-27

### Fixed

- **Event Voice Channel Switch Tracking**: Previously, users who switched directly between voice channels (e.g., from another VC to Gaming Lounge) weren't tracked for event attendance. Now properly detects channel switches in addition to join/leave from no channel. See `src/index.ts` voiceStateUpdate handler.

- **Event Command Defer Timing**: `/event game start`, `/event game end`, `/event movie start`, `/event movie end` now call `deferReply()` immediately to prevent Discord's 3-second timeout. Previously, database checks ran before defer which could cause "The application did not respond" errors.

- **Interaction Deduplication**: Added protection against Discord sending duplicate interaction events (observed: 4 duplicates within 19ms for a single command). Tracks recent interaction IDs and skips duplicates to prevent race conditions and "Unknown interaction" errors.

### Improved

- **Review Card Debug Logging**: Added info-level logging for member fetch results in `ensureReviewMessage()` to help diagnose "left server" detection issues. Logs whether member was found and their display name.

---

## [5.1.0] - 2026-01-17

### Added

- **`/report` Command**: Ambassador content violation reporting system:
  - Ambassadors and staff can report rule violations with screenshot evidence
  - Creates forum thread in configurable report forum channel
  - Staff resolves reports via Resolve button with optional note
  - Thread automatically archived on resolution
  - Configure with `/config set report_forum channel:#content-reports`
  - See `src/commands/report.ts`, `src/features/report/`

- **Disk Space Monitor**: Scheduler that monitors server disk usage and alerts before outages:
  - Runs every 30 minutes (configurable via `DISK_SPACE_CHECK_INTERVAL_MINUTES`)
  - Warning alert at 80% usage, critical alert at 90%
  - Critical alerts ping bot_dev_role
  - Includes suggested cleanup commands in alert embed
  - 4-hour cooldown between repeated alerts (unless escalating from warning to critical)
  - See `src/scheduler/diskSpaceScheduler.ts`

- **`/usebyte` Command**: Self-service byte token redemption for XP multipliers:
  - Members with Byte Token roles can redeem them without opening support tickets
  - Supports 5 token rarities: Common (2x/12h), Rare (3x/24h), Epic (5x/48h), Legendary (5x/72h), Mythic (10x/168h)
  - Confirmation flow shows token info, multiplier details, and expiration time
  - Warning displayed when redemption would replace an active multiplier
  - Automatic expiration cleanup via scheduler (runs every 60 seconds)
  - Full audit trail logging with new action types
  - See `src/commands/usebyte.ts`, `src/features/byteTokenHandler.ts`, `src/scheduler/byteMultiplierScheduler.ts`
- **New Audit ActionTypes** for byte token system:
  - `byte_token_redeemed`: User redeemed a byte token
  - `byte_multiplier_applied`: Multiplier role granted to user
  - `byte_multiplier_expired`: Scheduler removed expired multiplier role
  - `byte_multiplier_replaced`: User upgraded to higher multiplier
- **Database Table** `active_byte_multipliers`: Tracks active XP multipliers with expiration times
- **Ambassador `/redeemreward` access**: Community Ambassadors can now use `/redeemreward` to assign art rewards, improving ticket response time

### Fixed

- **Trace ID consistency**: Permission denied embeds now use the request context trace ID instead of generating a new one. This ensures `/developer trace` can find the trace for any error. Fixed in:
  - `src/lib/permissionCard.ts`
  - `src/features/review/handlers/buttons.ts`
  - `src/features/review/handlers/modals.ts`
  - `src/features/modmail/threadOpen.ts`

- **Byte token stacking race condition**: Fixed issue where rapidly clicking multiple confirm buttons could stack multiplier roles. Now removes ALL multiplier roles before adding the new one, with post-add cleanup for concurrent requests.

---

## [5.0.0] - 2026-01-12

### Added

- **`/art cancel` Subcommand**: Staff-only command to cancel an art job without counting towards the artist's completed pieces:
  - Use case: Job reassignment, recipient left server, request withdrawn
  - Adds new "cancelled" status to job workflow (separate from "done")
  - Cancelled jobs don't appear in `/art jobs`, `/art all`, or leaderboards
  - Usage: `/art cancel id:<job_number> [reason:<text>]`

- **Security Audit Overhaul**: Major enhancement to `/audit security` with comprehensive permission analysis:
  - **Snapshot & Diff Tracking**: Each audit stores a snapshot for change detection between runs
  - **New Subcommands:**
    - `/audit trends [days]`: Show security issue trends over 7/30 days
    - `/audit diff`: Show permission changes since last audit with dangerous change highlights
  - **New Security Checks:**
    - Role hierarchy inversions (lower role with more perms than higher)
    - ManageRoles scope warnings (position vs assignable roles)
    - Channel sync validation (overrides category denials)
    - Webhook access to sensitive channels detection
    - Gate channel exposure detection
    - Unverified role dangerous permission detection
  - **New Documentation:**
    - `HIERARCHY.md`: Visual role hierarchy with permission analysis
    - `DIFF.md`: Permission changes since last audit (auto-generated)
  - **Enhanced Scheduler:**
    - Now posts diff alerts when dangerous permissions are added
    - Pings leadership for critical issues AND dangerous permission changes
    - Stores snapshots for trend tracking
  - **Database Tables:**
    - `security_audit_snapshots`: Complete audit state for diff tracking
    - `security_issue_history`: Issue counts over time for trends
    - `bot_permission_requirements`: Document expected bot permissions (future)
  - See `migrations/042_security_audit_snapshots.ts`, `src/features/securityDiff.ts`, `src/store/securitySnapshotStore.ts`

- **Automated Security Audit Scheduler**: New scheduler that runs `/audit security` automatically every 30 minutes:
  - Posts results to the logging channel (#bot-logs)
  - Pings Server Dev, Community Manager, and Senior Administrator roles for unacknowledged critical issues
  - Helps catch dangerous permission misconfigurations like INC-002 (Community Apps with Admin)
  - See `src/scheduler/securityAuditScheduler.ts`
- **`/skullmode` Command Registration**: The `/skullmode` command was missing from Discord command registration. Now properly registered in `buildCommands.ts` and `index.ts`.
- **`/developer trace` Command**: Staff can now look up verbose trace details from error card trace IDs:
  - Request overview (command, user, guild, outcome, duration)
  - Execution timeline with individual phase timings
  - Database queries with SQL and timing
  - User context (roles, permissions)
  - Full error details (kind, code, message, stack trace in dev)
  - Custom attributes and affected entities
  - Traces stored in-memory for 30 minutes (500 trace max)
- **`/developer stats` Command**: Shows trace cache statistics (size, TTL, memory estimate)
- **Slash Command System Documentation**: Comprehensive developer guide at `docs/SLASH-COMMANDS.md` covering:
  - Command file structure and required exports
  - Registration in `buildCommands.ts` and `index.ts`
  - Deployment process and runtime auto-sync
  - Interaction handlers (buttons, modals, autocomplete)
  - Helper patterns (withStep, withSql, permissions)
  - Troubleshooting guide and checklist for new commands
- **`metrics_reset` ActionType**: New audit trail action type for `/resetdata` command. Previously used `modmail_close` as a workaround.
- **New Audit ActionTypes**: Added 5 new action types for unified audit trail logging:
  - `flag_added`: User manually flagged as suspicious
  - `flag_removed`: User unflagged
  - `message_purge`: Bulk message deletion
  - `dm_sent`: Anonymous DM sent via `/send`
  - `user_unblocked`: Permanent rejection removed
- **Audit Trail Logging**: Added `logActionPretty` calls to `/flag`, `/purge`, `/send`, and `/unblock` commands for unified audit trail visibility.

### Security

- **Rate Limit on `/send`**: Added 60-second cooldown per user to prevent DM spam abuse via the anonymous message command.
- **Rate Limit on `/poke`**: Added 60-second cooldown per user to prevent notification spam.
- **Rate Limit on `/stats export`**: Added 5-minute cooldown per user to prevent expensive CSV generation abuse.
- **DM Permission Restrictions**: Added `.setDMPermission(false)` to prevent guild-only commands from being used in DMs:
  - `/roles`: Role automation configuration
  - `/flag`: User flagging system
  - `/art`: Artist job management
  - `/artistqueue`: Artist rotation queue management

### Fixed

- **`/resetdata` ActionType**: Changed from incorrect `"modmail_close"` to proper `"metrics_reset"` action type for accurate audit logging.

### Changed

- **Command Instrumentation Unification (Complete: 10 Phases)**: Standardized execution tracing across 50+ command handlers using `withStep()` and `withSql()` patterns:
  - **Config Handlers (11 files)**: setRoles, setChannels, setAdvanced, setFeatures, get, artist, movie, game, poke, isitreal, toggleapis
  - **Gate Commands (5 files)**: gateMain (10 subcommands), accept, reject, kick, unclaim
  - **Event Commands (3 files)**: event/index (router), event/movie (7 handlers), event/game (7 handlers)
  - **Complex Commands (9 files)**: send, purge, backfill, resetdata, panic, audit (5 subcommands), database, update (4 subcommands), help
  - **Remaining Commands (5 files)**: poke (verified), redeemreward (4 phases), review/setNotifyConfig (6 phases), review/getNotifyConfig (6 phases), review-set-listopen-output (4 phases)
  - All commands now have consistent phase tracking for debugging via `/developer trace`
  - Database operations are properly instrumented for query timing in error cards
  - Updated `withStep()` to accept all interaction types (ChatInput, Modal, Button)
- **Structured Logging `evt` Fields**: Added `evt` (event type) field to all logger calls in commands for consistent log aggregation and filtering:
  - `/unblock`: 8 event types: `unblock_success`, `unblock_error`, `unblock_dm_sent`, `unblock_dm_failed`, etc.
  - `/search`: 3 event types: `search_executed`, `search_unauthorized`, `search_error`
  - `/stats user`: Added `stats_user_view` event
  - `/stats export`: Added `stats_export` event
- **Deployment Script Robustness**: Improved `deploy.sh` reliability:
  - Added `set -euo pipefail` for stricter error handling
  - Added post-deploy health check (waits 3s, verifies PM2 process status)
  - Added remote tarball cleanup step
  - Updated step count from 7 to 9 steps

### Deprecated

- **`/movie` Command**: This command is deprecated in favor of `/event movie`. All subcommands (start, end, attendance, add, credit, bump, resume) show a deprecation notice in the response footer. Target removal: **v6.0.0**. Migration path: Use the equivalent `/event movie *` subcommands which are part of the unified event tracking system.

### Removed

- **Dead Code Cleanup**: Removed 9 unused exports and 2 unused imports:
  - `invalidateDraftsCache` from listopen.ts
  - `clearMetricsEpoch` from metricsEpoch.ts
  - `APPLICANT_ACTIONS`, `getModeratorMetrics`, `getTopModerators` from modPerformance.ts
  - `getConfiguredGuilds` from notifyConfig.ts
  - `getAssignmentHistory`, `getRecentAssignments` from roleAutomation.ts
  - `OAUTH_RATE_LIMIT_MAX_REQUESTS` from constants.ts
  - Unused `ensureDeferred` imports from movie.ts and unblock.ts

---

## [4.9.2] - 2026-01-07

### Fixed

- **`/audit acknowledge` & `/audit unacknowledge` Timeout**: Fixed "The application did not respond" error that occurred when these commands took too long. Interaction is now deferred immediately before permission checks.
- **`/audit security` Git Sync**: Fixed push failures when the server's git repo was out of sync with remote. The command now auto-syncs (fetch, stash, pull --rebase, pop) before pushing.

### Changed

- **`/audit security` Verbose Progress**: Now shows real-time progress updates instead of "is thinking":
  - Fetching server roles
  - Analyzing permissions
  - Git operations (sync, commit, push)
  - Final summary with issue breakdown

---

## [4.9.1] - 2026-01-07

### Changed

- **`/unclaim` Admin Override**: Administrators+ can now unclaim applications claimed by other staff members. Previously, only the person who claimed an application could unclaim it. This allows admins to resolve stalemates when a staff member is unavailable.

---

## [4.9.0] - 2026-01-04

### Added

- **GitHub Actions CI/CD** - Automated quality checks on every push/PR:
  - Typecheck, lint, format check, and test jobs
  - Coverage reports uploaded as artifacts
  - Build verification for production readiness
- **Dynamic README Badges** - Auto-updating badges via GitHub Gist:
  - Commands count, lines of code, test count, coverage percentage, version
  - Updated automatically on push to main (every 6 hours fallback)
  - Scripts in `scripts/generate-badge-metrics.js`
- **Status Endpoint** - Bot now serves `/api/status` and `/api/health` endpoints:
  - Shields.io-compatible JSON format for status badges
  - Shows online/offline status, uptime, WebSocket latency
  - Runs on port 3002 (configurable via `STATUS_PORT` env var)
- **Auto-Commit Assets** - `/update banner` and `/update avatar` now auto-push to GitHub:
  - Assets saved to `assets/` folder and committed automatically
  - Requires `GITHUB_BOT_TOKEN`, `GITHUB_BOT_USERNAME`, `GITHUB_BOT_EMAIL`, `GITHUB_REPO` env vars
  - Reply includes link to GitHub commit on success
- **Professional README** - Redesigned with centered banner, avatar, and badge rows

- **Security Issue Acknowledgments** - Staff can now acknowledge security warnings that are intentional:
  - `/audit acknowledge <issue-id> [reason]` - Mark a security warning as intentional (e.g., Chat Reviver needs MentionEveryone)
  - `/audit unacknowledge <issue-id>` - Remove acknowledgment if you change your mind
  - Acknowledged issues appear in a separate "Acknowledged Issues" section in CONFLICTS.md
  - Acknowledgments auto-reset when underlying permissions change (forcing re-review)
  - Shows who acknowledged each issue and when, with optional reason
- **Server Audit Documentation** - Comprehensive internal documentation of server structure:
  - `docs/internal-info/ROLES.md` - All 219 roles with positions, colors, member counts, and full permission matrix
  - `docs/internal-info/CHANNELS.md` - All 225 channels with categories, types, and permission overwrites
  - `docs/internal-info/CONFLICTS.md` - Security analysis identifying 7 issues (2 critical, 1 high, 4 medium)
  - `docs/internal-info/SERVER-INFO.md` - Server metadata, settings, and statistics
  - `/audit security` - Bot command to regenerate documentation, auto-commit, and push to GitHub with link
  - `scripts/audit-server-full.ts` - Re-runnable script to regenerate documentation
- **Unclaim Button** - Review cards have an "Unclaim" button that requires typing "UNCLAIM" to confirm. Only the person who claimed it can unclaim.
- **Incident Log** - Added `INCIDENTS.md` to track production incidents and resolutions
- **Game Night Tracking** - New `/event game` command for game night attendance tracking with percentage-based qualification:
  - `/event game start #channel` - Start tracking attendance in a voice channel
  - `/event game end` - End event and calculate qualification based on % of event duration attended
  - `/event game attendance` - View attendance stats (live during event, historical after)
  - `/event game add/credit/bump` - Manual attendance adjustments
  - `/config set game_threshold` - Configure qualification percentage (default: 50%)
  - `/config get game_config` - View game night configuration
- **Game Night Tier Roles** - Automatic tier role rewards for game night attendance:
  - `/roles add-game-tier` - Configure tier roles (e.g., 1 game = T1, 5 games = T2)
  - `/roles remove-game-tier` - Remove a game tier
  - `/roles list` - View configured game tiers
  - Automatically assigns roles when users qualify, removes lower tiers
  - DMs users with progress updates after each game night
- **Unified Event System** - `/event movie` now mirrors `/movie` (which is deprecated). Both movie and game nights use the same underlying tracking system.
- **Combined Event Stats** - Movie and game night attendance tracked in same database for unified statistics

### Security

- **Guild Allowlist** - Bot now only operates in Pawtropolis (guild ID `896070888594759740`). Automatically leaves any other server it's added to. See INC-001 in `INCIDENTS.md`.

### Fixed

- **Movie Night DM Role Display** - DMs now show the actual role name (e.g., "Movie Buff") instead of "@unknown-role" since role mentions don't render in DMs

### Changed

- **Repository Renamed** - Repo renamed from `pawtech-v2` to `pawtropolis-tech`. All URLs and references updated throughout codebase.
- **Documentation Unified Events** - All staff docs now reference both movie and game nights under unified "Events" section:
  - BOT-HANDBOOK: Combined Movie Night + Game Night into single Events section
  - MODERATOR-GUIDE, MOD-QUICKREF: Updated with both event types and commands
  - ADMIN-GUIDE: Added game tier role commands
- **Badge Files Reorganized** - Moved badge JSON files from root to `.github/badges/` for cleaner project structure
- **Modmail Open Message** - Now includes clearer instructions: explains that replies go to staff only, are confidential, and verification continues after modmail closes
- **Permission System Redesign** - Commands now use specific role names instead of generic "staff" permissions. Each command requires a minimum role level. Bot owners and server devs can bypass all restrictions. Error messages show which roles you need. See `PERMS-MATRIX.md` for details.
- **Analytics Command Consolidation** - Unified analytics commands under `/stats`:
  - `/activity` → `/stats activity`
  - `/approval-rate` → `/stats approval-rate`
  - `/modstats leaderboard` → `/stats leaderboard`
  - `/modstats user` → `/stats user`
  - `/modstats export` → `/stats export`
  - `/modstats reset` → `/stats reset`
  - `/modhistory` → `/stats history`

### Removed

- **`/activity`** - Replaced by `/stats activity`
- **`/approval-rate`** - Replaced by `/stats approval-rate`
- **`/modstats`** - Replaced by `/stats`
- **`/modhistory`** - Replaced by `/stats history`
- **`/analytics`** and **`/analytics-export`** - Replaced by `/stats activity`

### Deprecated

- **`/movie` command** - Use `/event movie` instead. The `/movie` command still works but will be removed in a future version.

### Security

- Added cooldowns to prevent spam and abuse:
  - Avatar NSFW scans: 1 hour per user
  - `/search`: 30 seconds per user, 50ms delay between API calls
  - `/backfill`: 30 minutes per server
  - `/purge`: 5 minutes per user
  - `/flag`: 15 seconds (increased from 2)
  - `/artistqueue sync`: 5 minutes per server
- Added 30-second lockout after wrong passwords on `/resetdata` and `/purge`
- Hide sensitive data in error messages and logs
- Added input validation to prevent malicious code injection
- Limited modmail memory to 10,000 entries to prevent crashes
- Limited flagged user queries to 10,000 entries

---

## [4.8.0] - 2025-12-08

### Added

- **Better Permission Errors** - Permission denied messages now show which roles you need to use a command
- **"Is It Real?" Context Menu** - Right-click any message → Apps → "Is It Real?" to check if images are AI-generated
- **Skull Mode** - Random skull emoji reactions. Use `/skullmode chance:N` to set odds, `/config set skullmode` to toggle on/off

### Removed

- Removed right-click context menu for opening modmail threads

### Fixed

- **Welcome Card Retry Logic** - Welcome cards now retry up to 3 times when network errors occur
- **Bot Dev Ping** - Fixed bug where bot devs weren't getting pinged on new applications even when enabled

### Changed

- `/update status` without text now clears the status instead of showing an error
- **AI Detection API Switch** - Switched from Illuminarty to RapidAPI. Update your `.env` file with `RAPIDAPI_KEY`

---

## [4.7.1] - 2025-12-03

### Fixed

- Fixed autocomplete and select menus not working in `/help` command

### Changed

- Only the person who ran `/help` can use its buttons and menus
- Removed all emojis from help system for a cleaner look

---

## [4.7.0] - 2025-12-03

### Added

- **Interactive Help System** - New `/help` command with search, categories, autocomplete, and navigation. Only shows commands you have permission to use.

- **Movie Night Improvements**:
  - Users already in voice chat get credit when `/movie start` runs
  - Sessions save every 5 minutes and recover after bot restarts
  - New commands: `/movie add`, `/movie credit`, `/movie bump` for manual attendance adjustments
  - Use `/movie resume` to check recovered session status

- **AI Detection Setup Wizard** - New `/config isitreal` command to set up API keys with a visual dashboard. Test keys before saving. No restart needed.

---

## [4.6.0] - 2025-12-03

### Added

- **AI Detection Command** - New `/isitreal` command checks if images are AI-generated using Hive, SightEngine, and Optic APIs. Shows average score and breakdown per service. Staff-only.

### Documentation

- Added cross-links between all handbooks
- Fixed outdated references and dates

### Removed

- Removed ~1,400 lines of unused code and 14 old migration files
- Fixed duplicate migration numbers
- Cleaned up 10 empty folders

---

## [4.5.0] - 2025-12-02

### Database

- Improved database query speed by caching prepared statements across 10 files
- Added transaction wrapping to ensure atomic operations
- Added validation helpers for Discord IDs and empty values

### Security

- Prevented SQL injection attacks with input validation
- Moved API keys out of URLs to prevent log exposure
- Added permission checks for dangerous `/database recover` command
- Added rate limiting to expensive commands
- Prevented path manipulation attacks in file handling
- Limited reason text to 512 characters to prevent bloat

### Refactored

- Cleaned up file structure by merging scattered utilities
- Fixed naming conflicts between types
- Updated import paths across 15 files

### Changed

- Better error handling with debug logging instead of silent failures
- Notify users when critical operations fail

### Performance

- **Much faster queries**: Fixed slow database patterns that were making too many requests
- **Faster NSFW audits**: Changed from one-at-a-time to batch processing (100+ seconds → ~15 seconds for 1000 members)
- **New database indexes**: Added 5 indexes to speed up common searches
- **Memory protection**: Added limits to prevent crashes during high traffic

### Cleanup

- Removed unused code and functions
- Dropped empty database tables
- Cleaned up unused test files

---

## [4.4.4] - 2025-12-03

### Changed

- Split large files into smaller, easier-to-maintain modules:
  - Modmail threads code split into 5 files
  - Modstats split into 5 files
  - Gate commands split into 7 files
  - Config commands split into 11 files

---

## [4.4.3] - 2025-12-03

### Changed

- Split review handlers into 6 smaller files
- Extracted modmail thread state code

---

## [4.4.2] - 2025-12-03

### Changed

- Removed website references (website no longer exists)

---

## [4.4.1] - 2025-12-03

### Added

- Added AI detection tool links to moderator handbook

---

## [4.4.0] - 2025-12-03

### Added

- **Auto NSFW Avatar Scan** - Bot now scans avatars automatically when users change them. Alerts go to logging channel.
- **Resume NSFW Audits** - Can now resume interrupted audits. Progress saves to database.
- `/health` command now shows active event listeners

### Changed

- NSFW audit progress updates more frequently with better feedback

---

## [4.3.0] - 2025-12-02

### Added

- **New `/audit nsfw` command** - Scan avatars for NSFW content using Google Vision API. Can scan all members or only flagged users.

### Changed

- Split `/audit` into `/audit members` and `/audit nsfw` subcommands

### Removed

- Removed unused suggestions feature (~1,700 lines of code)

---

## [4.2.0] - 2025-12-01

### Changed

- Added many new configuration options to `/config` command

---

## [4.1.0] - 2025-12-01

### Changed

- More configuration options and improvements

---

## [4.0.3] - 2025-12-01

### Changed

- Minor handbook fixes

---

## [4.0.2] - 2025-12-01

### Changed

- Expanded documentation

---

## [4.0.1] - 2025-12-01

### Changed

- Minor documentation updates

---

## [4.0.0] - 2025-12-01

### Added

- **Art Jobs System** - New `/art` command to track commissions and requests. Fully integrated with search.

---

## Earlier Versions

### [3.1.2] - 2025-11-30
- Added moderator handbook
- Removed cage command

### [3.1.1] - 2025-11-30
- Cleaned up 89 roadmap files

### [3.1.0] - 2025-11-30
- Fixed memory leaks with LRU cache
- Added scheduler health monitoring
- Fixed 40+ bugs from codebase audit

### [3.0.0] - 2025-11-30
- Full codebase audit (48 issues found and fixed)
- Fixed SQL injection bug
- Fixed memory leaks
- Security improvements

### [2.3.1 - 2.3.11] - 2025-11-29
- Created BOT-HANDBOOK and MOD-QUICKREF documentation

### [2.3.0] - 2025-11-29
- **Artist Rotation System** - Queue management for rotating artist role

### [2.2.0] - 2025-11-28
- Added `/search` command
- Added suggestions system (later removed)
- Added approval rate analytics
- Added stale application checker

### [2.1.0] - 2025-11-27
- Cleaned up project structure

### [2.0.0 - 2.0.4] - 2025-11-26
- **Major error handling overhaul**
- Added comprehensive error system
- Security hardening
- Bug fixes

### [1.1.0 - 1.1.5] - 2025-11-25
- Added role automation system
- Added `/movie` command for movie night voting
- Added `/panic` emergency lockdown
- Added documentation

### [1.0.0] - 2025-11-25
- **Initial release**
- Gate system for application review
- Modmail system
- Review system with claim tracking
- Mod tools (`/flag`, `/modstats`, `/purge`, etc.)
- Analytics and activity tracking
- Full configuration system

