# BlazeZoneX delivery notes

## Architecture and data

The product uses Node's HTTP server, server-rendered HTML, progressive client enhancement (`public/app.js`), the Circuit OS stylesheet (`public/style.css`), original responsive campaign artwork and self-hosted variable fonts, and SQLite in WAL mode by default (or PostgreSQL when `DATABASE_URL` is configured). `schema.sql` initializes a fresh database; `lib/sqlite-migrate.mjs` upgrades older local SQLite files in place (adding columns before indexes, backfilling organizer identity/codes, and rebuilding `results` only when an old `position NOT NULL` constraint is present). For PostgreSQL, see [Supabase deployment](SUPABASE.md).

| Tables | Purpose |
| --- | --- |
| `users`, `sessions` | Accounts, public profiles, roles, permanent `org_name`, `org_status` and expiring token hashes |
| `organizer_requests` | Organizer hosting requests, single pending request per user, admin decision and review note |
| `tournaments`, `registrations`, `saved_tournaments` | Organizer-owned events, unique player registrations and private user-saved event bookmarks |
| `teams`, `team_members` | Named Duo/Squad entries (captain + roster, unique slot) and auto-generated Open-for-random groups |
| `matches`, `match_rooms` | Match schedule, placement/kill-point config, host-sent Room ID & password, `sent` flag and match state |
| `results`, `team_results` | Solo scores; Duo/Squad team placement once per team (`team_results`) plus per-player eliminations (`results.position = NULL`) |
| `squads`, `members` | One owned squad per player, needed-role/schedule recruitment metadata and pending/approved membership |
| `posts`, `reports`, `audit` | Community activity, moderation queue and sensitive action history |

Shared validators live in `lib/validate.mjs`; format rules, IST day windows, sheet validation and leaderboard aggregation are pure functions in `lib/competition.mjs`. Transactional host/player workflows live in `lib/tournament-service.mjs`; SSR components are split into `lib/tournament-views.mjs`, `lib/organizer-views.mjs` and `lib/toolkit-views.mjs`. Literal case-insensitive search, CSV formula hardening, roster-aware sheet parsing and folded RFC 5545 calendars live in `lib/toolkit.mjs`; temporary examples are isolated in `lib/examples.mjs`.

## Official tournament management rules

- **Organizer identity**: organizer signup and `/upgrade` require a 2–60 character `org_name` with explicit *"this can never be changed"* copy. `/profile` never updates `org_name` or `role`. YouTube and Instagram are both optional. `orgDisplay()` shows the permanent organizer name on tournament cards, listings, detail pages, dashboard lobbies and organizer profiles; home lists only approved organizers.
- **Owner-gated access**: `ADMIN_EMAIL` (comma-separated, case-insensitive) bootstraps `role='admin'` on signup/login with an audit entry. New organizers are `locked` and submit `/organizer/request` (20–800 chars; can withdraw while pending). Only `role='admin'` can approve/reject (`/admin/organizers/:requestId`, rejection note required) or revoke (`/admin/organizers`). Self-approval/revocation is blocked (403); moderators keep report moderation only. Rejected organizers return to `locked` with the note; revoked organizers cannot re-request (contact admin) or create/publish events, while retaining operational control (rooms, finish, score, cancel, delete) over existing events so joined players are not stranded.
- **Quotas**: maximum **2 tournament creations per owner per IST day** (`istDayWindow`, `created` timestamp) and at most **2 active** (`Published`, `Registration Closed`, `Ongoing`) events at publish time. Both checks run inside the write transaction.
- **Formats**: Solo = 48 individual players; Duo = 24 named teams of 2 OR Open for random = 48 players auto-paired (`Duo 01…24`); Squad = 12 named teams of 4 OR Open for random = 48 players auto-grouped (`Squad 01…12`). Client-submitted `capacity` is ignored on new events; legacy smaller caps remain respected. Named teams validate distinct existing `player` handles, case-insensitive team-name uniqueness per event, full-roster registration and captain-only withdrawal. Random groups fill the first non-full slot and delete empty auto-groups on leave.
- **Room secrecy**: `match_rooms.room_id` / `room_pass` render only for the host or a registered entrant (including teammates and random-group members), and only when `sent = 1`. Unsent, anonymous and non-joined views never receive the values. Joined players also get sent credentials in `/dashboard` → *Your match access*, with keyboard-accessible native-button copy controls.
- **Host-only scoring**: only `t.owner` can manage match state or submit `/tournaments/:id/leaderboard`. A match must have started and be `finished` before its sheet saves (legacy matches without `match_rooms` remain scoreable once started on `Ongoing`/`Completed` events). Saving replaces that match's `results` and `team_results` atomically and audits publish vs correction. Finish numbers must be unique within entrants/scored teams; blank finish + 0 eliminations is unscored. Placement tables accept JSON arrays or CSV.
- **Leaderboards**: Solo uses a top-3 podium + numeric table; Duo uses paired duo emblem + teammate links; Squad uses broadcast squad cards with 4-man rosters and WWCD. Overall and per-match tabs share tie-breakers: total → Booyah/WWCD → eliminations → placement points → name/handle. Team member `results.score` stores only `kills × kill_points` so global player rankings never multiply team placement by roster size; global player ranking ties break on eliminations then handle.
- **Real deletion**: `lib/purge.mjs` deletes child-first in the caller's transaction — tournament purge removes `saved_tournaments`, `results`, `team_results`, `match_rooms`, `matches`, `team_members`, `teams`, `registrations`, `reports(target='tournament:<id>')` and the tournament; match purge removes its scores, room and match; squad and post purges remove members/reports or reports/post. Tournament deletion requires `confirm=yes` and `Draft`/`Cancelled`/`Completed` status; completed match history is locked against single-match deletion in both UI and service. After committed SQLite deletes, `reclaimSqliteSpace` runs `wal_checkpoint(PASSIVE)` + `optimize` so freed pages are reused and WAL space is truncated without blocking requests (a no-op on Postgres).

## Security and operating limits

Writes use prepared SQL statements, validated form inputs, exact-origin POST checks (with null-origin same-origin navigation allowed), escaped HTML under CSP (`default-src 'none'` with same-origin-only `connect-src` for client navigation), salted scrypt passwords, hashed 7-day HttpOnly/SameSite cookies (`Secure` with HTTPS `APP_ORIGIN`), and in-memory write/auth rate limits. SQLite writes use `BEGIN IMMEDIATE`; Postgres wraps multi-step mutations in a transaction with an advisory lock. Behind a reverse proxy, add trusted edge rate limits rather than trusting client IP headers. Email verification, password reset, push/email notifications, distributed rate limiting and independent anti-cheat verification remain out of scope.

## Deployment / manual configuration

See `.env.example` and [SUPABASE.md](SUPABASE.md):

- `PORT` (default `3000`; binds `0.0.0.0`), `DB_PATH` (default `blazezonex.sqlite` on a private persistent volume).
- `APP_ORIGIN` — exact external HTTPS origin for public deploys; leave unset for the iframe-based Arena preview.
- `ADMIN_EMAIL` — comma-separated owner email allowlist (only path that grants `admin` automatically). Moderators can still be assigned manually by an operator for report handling only.
- `DATABASE_URL` / `DATABASE_CA_CERT` — private-schema Postgres with verified TLS; apply migrations through `202612110003_competitor_toolkit.sql` before deploying this build.
- `PGPOOL_MAX` / `PGPOOL_IDLE_MS` / `PGPOOL_CONNECT_MS` — optional Postgres pool tuning (defaults `8` / `60000` / `5000`).
- `vercel.json` pins the function region to `bom1` so compute sits beside Supabase `ap-south-1`.
- `SHOW_EXAMPLES` — `0` removes all temporary Example Lab UI centrally; default `1`. Remove `lib/examples.mjs` and its four shell/style hooks for permanent deletion.
- `CROWNREIGN_VIDEO_ID` — optional 11-character YouTube ID.

On Vercel without `DATABASE_URL`, the default export in `server.mjs` intentionally serves an empty read-only preview and returns HTTP 503 for writes.

## Tests actually run

- `npm run lint`: `node --check` across `server.mjs`, `lib/*.mjs`, `public/app.js`, `scripts/*.mjs` and `tests/*.mjs`.
- `npm test`: HTTP/SQLite suite (`tests/app.test.mjs`), tournament management suite (`tests/tournaments.test.mjs`), full-chain Postgres/PGlite suite under restricted `bzx_app` + RLS denial checks for `anon`/`authenticated` (`tests/postgres.test.mjs`), same-origin/CSRF origin suite, Vercel read-only entry suite, and database TLS trust suite, toolkit CSV/ICS/search/saves/import/career + Example Lab removal suite (`tests/toolkit.test.mjs`), and performance regression suite (`tests/performance.test.mjs`: 1-RTT reads, advisory-lock writes, warm-pool/TLS config, responsive AVIF/WebP weight, anonymous-cache secrecy/invalidation/TTL, async gzip + immutable asset revalidation, raw-image encoding headers, recursive font registry/preload matching, same-origin navigation CSP, permanent organizer branding in the home hero, and valid host schedule-form markup) — **34 passing TAP tests across 8 files, 0 failures**.
- Tournament suite covers: official capacities and forged-capacity clamping, IST day window, JSON/CSV placement parsing, tie-breakers, team placement counted once, permanent organizer name + optional YouTube, request/reject/re-request/approve/withdraw/revoke, moderator & self-approval denial, 2/day + 2-active quotas, named Duo/Squad roster validation and captain withdrawal, random grouping and empty-group cleanup, concurrent last-slot join race, joined-only + rotated room credentials on event and dashboard, host-only finish gate and Solo/Duo/Squad sheets, match delete cleanup, tournament/post/squad hard deletes with `PRAGMA foreign_key_check`, and in-place upgrade of a legacy `results.position NOT NULL` SQLite file.
- Seeded `/tmp/bzx-preview.sqlite` preview smoke-tested over HTTP: all public pages 200; player/host/admin/locked-organizer logins redirect correctly; anon and logged-in non-joined users never receive sent Room ID/password; joined player sees them on event + dashboard without host sheet access; admin queue approves while organizer decision (403) and self-action (409) are blocked; fresh organizer signup without YouTube → request → admin approval → Open-for-random Duo create (forged `capacity=2` ignored → 48/random) → publish → match → send room → hidden before join / visible on event + dashboard after join → 2nd create 303 / 3rd create 409 → active delete 409 → cancel → confirmed delete → 404 with 0 dependent rows, `foreign_key_check=0` and freed freelist page. Preview log had zero `Request failed:` entries.
- Live Supabase (`nugouqwioymytxfkqquk`): stage-4 migration applied as `20261211023956` (`blazezonex_tournament_management`) after PGlite verification and checked read-only (16/16 tables with RLS, 5 policies, 20 grants, `results.position` nullable, existing rows untouched).
- Vercel PR #16 preview `dpl_8dJMJL7F77xf7aAoRxM1X4mVNkYh` (commit `8b34a9a`): READY in 8.7s with `regions=["bom1"]` and `originCacheRegion="bom1"` confirmed via deployment API (previously `iad1`). Preview runs the intentional read-only SQLite mode because `DATABASE_URL` is production-scoped.
- Vercel PR #17 Circuit OS preview `dpl_FPRvcCcZfVoDjW7MtKVwEPDtYSF1` (commit `eea9c20`): READY in 10.5s with `regions=["bom1"]` and `originCacheRegion="bom1"` confirmed via deployment API. This redesign adds no schema migration; preview uses the same intentional read-only SQLite mode while production retains Supabase Postgres.
- Live Supabase stage-6 migration applied as `20261211160710` (`blazezonex_competitor_toolkit`): 17/17 RLS tables, 1 new policy, 4 `bzx_app` grants, 2 FKs, 2 indexes, both SquadLink columns, anonymous/authenticated denial and unchanged existing row counts verified. PR #19 feature preview `dpl_CE5yPS1bbkREVcsEadHVcMFtdqev` (`9640437`) READY in 7.8s in `bom1`.
- Load benchmark (`npm run bench`) run at realistic volume against both `git archive HEAD` (before) and the optimized tree; results below. Live Supabase stage-5 index migration `20261211134934` applied and verified read-only.
- **Circuit OS browser verification (2026-12-11):** Chromium 158 completed 65 route/viewport audits at 320/375/430/768/1024/1366/1920px with zero page-level overflow, duplicate IDs, unlabelled controls or console errors. Real same-document SPA transitions, mobile keyboard navigation, no-JS 320px navigation, signup role/password controls, filters/code lookup, organizer format switching, cancellation disclosure, native-button keyboard copy, player/organizer/host/admin screens, and anon/non-joined/joined room secrecy passed. Full evidence and capture notes: [DESIGN.md](DESIGN.md).
- Not run: Lighthouse, email delivery, a dedicated screen-reader pass, real-device iOS/Android testing, or an external security audit.

## Before a public launch

1. Set `ADMIN_EMAIL`, `DATABASE_URL` and `APP_ORIGIN` in Vercel, apply stage-6 migration first, and run the smoke checklist in `docs/SUPABASE.md`.
2. Add edge rate limiting, backup/restore drills and account recovery / email verification if public signups scale; consider Supabase Auth if provider-managed recovery is required.
3. Complete a dedicated assistive-technology screen-reader review and real-device iOS Safari / Android Chrome sanity pass; the automated 320–1920px Chromium and keyboard matrix is recorded in [DESIGN.md](DESIGN.md).
4. Add notifications (room-sent / request-approved), dispute holds before deletion, and squad-level global rankings based on pilot feedback.

## Performance investigation (2026-12-11)

### Root causes found

1. **Cross-region topology × transaction amplification (dominant).** Vercel functions ran in `iad1` (US East) while Supabase Postgres is in `ap-south-1` (Mumbai). Worse, `makeDatabase` wrapped *every* standalone `get`/`all`/`run` in `BEGIN` + `SET LOCAL search_path` + `SET LOCAL statement_timeout` + query + `COMMIT` — **5 wire round trips per logical read**. The anonymous home page ran 7 reads **sequentially** = **35 RTTs**; tournament detail = 40 RTTs; the pool allowed only 3 clients and closed idle sockets after 10s, adding fresh TLS handshakes.
2. **Over-fetching and N+1 reads.** Home fetched `LIMIT 12` then sliced to 3 for four sections; `/dashboard` looped over up to 6 active tournaments issuing 2 queries each; dashboard/admin/profile pages issued independent counts and lists sequentially; several hot filters (`sessions.expires`, `members(uid,status)`, `results(uid)`, open reports, audit ordering, free agents, approved organizers) had no index.
3. **LCP media.** Five 1536–1672px JPEGs (149–188 KB each) were CSS backgrounds, discovered only after CSS download; home preloaded an unversioned `/arena.jpg` (1-hour cache).
4. **Main-thread and client waste.** Dynamic HTML used synchronous `gzipSync` per request. `public/app.js` prefetched every hovered/touched internal link as a full SSR document with an unbounded, TTL-less cache that retained rejected promises (mobile taps double-fetched). The countdown `MutationObserver` observed `#content` `childList` while `tick()` rewrote countdown `textContent`, retriggering itself continuously.

### Fixes

- `database.mjs`: standalone statements execute directly on a pooled client (**1 RTT**); hardened `search_path=pg_catalog,blazezonex` + timeouts moved into the Postgres startup packet (custom/PGlite pools get a one-time session `SET`); write `atomic()` keeps `BEGIN` + `pg_advisory_xact_lock(764195,1)` + `COMMIT`/`ROLLBACK` with broken connections discarded; pool defaults `max=8`, `idleTimeoutMillis=60000`, `keepAlive=true` (`PGPOOL_*` overrides). SQLite reads no longer enter the global write queue except while a write transaction is open on that connection.
- `server.mjs`: home runs 7 exact-limit (`3`) reads in one `Promise.all`; tournament detail fetches the event + all 7 datasets in a single wave; dashboard combines 4 stat reads into 1 and replaces the per-tournament lobby loop with 2 batched queries (`ROW_NUMBER() OVER (PARTITION BY tid …)`), preserving `sent=1` room-credential gating; squad list/detail, player profile and organizer workspace reads parallelized; dynamic HTML compressed with async brotli/gzip; `Server-Timing` header added; 5s/64-entry write-invalidated anonymous-only HTML burst cache (bypassed by any cookie).
- `schema.sql` + `supabase/migrations/202612110002_performance_indexes.sql`: 7 additive indexes, applied live as `20261211134934`.
- `lib/media.mjs` + `public/`: 30 responsive AVIF/WebP variants (`640/1024/1536w`) served with content-hashed immutable caching; hero and `.page-jumbo` render `<picture>` with `fetchpriority="high"`; decorative auth panel uses a versioned 35 KB WebP; the Circuit OS artwork keeps mobile hero AVIF at **14 KB** and desktop 1536w AVIF at **53 KB**, with matching local variable-font preload/`@font-face` URLs and correct uncompressed binary response headers.
- `public/app.js`: intent-delayed (90 ms) hover/focus prefetch only on hover-capable devices, LRU 12 / 20s TTL / max 2 in flight, Save-Data/2g opt-out, rejected promises evicted, cache cleared on submit/hide; removed duplicate `touchstart` SSR prefetch; countdown observer only reacts to real element insertions, writes only on text change, and the 1s interval runs only while clocks exist. View transitions synchronize body theme, metadata, account HTML and ARIA state; `connect-src 'self'` explicitly permits the bounded same-origin fetch path under the strict CSP.

### Measured results (`scripts/benchmark.mjs`, 400 users / 150 tournaments / ~10.8k results, warm pool)

Postgres simulation over PGlite at the previous production topology's cross-region RTT (180 ms/msg, 720 ms handshake on new connections):

| Route | Before (msgs) | After @180ms | After @2ms (`bom1` co-located) | Speedup vs before |
|---|---|---|---|---|
| `/` | 6349.3 ms (35) | 196.0 ms | **17.4 ms** | **365×** |
| `/tournaments` | 908.1 ms (5) | 185.8 ms | **6.2 ms** | **146×** |
| `/tournaments/:id` | 1817.3 ms (40) | 189.9 ms | **9.7 ms** | **187×** |
| `/squads` | 1810.9 ms (10) | 185.4 ms | **6.0 ms** | **302×** |
| `/rankings` | 912.5 ms (5) | 189.3 ms | **10.4 ms** | **88×** |
| `/community` | 909.2 ms (5) | 185.2 ms | **4.9 ms** | **186×** |
| 40 mixed concurrent | 16366 ms | 3287 ms | **257 ms** | **64×** |

All three runs use an identical warm `max=8` pool for like-for-like comparison (the old production pool was actually `max=3` with 10s idle teardown, so real "before" latency was worse still). At a conservative 20 ms RTT, the optimized tree serves home in 35.4 ms, tournament detail in 28.9 ms and every list route in 23.7–28.6 ms. Local warm SQLite p50 stays ~1.3–4.3 ms across public routes (~330–380 req/s mixed), and repeat anonymous views are served from the burst cache with **0 database queries** (`Server-Timing: hit`). Seeded HTTP smoke re-verified room secrecy for anonymous, non-joined and joined/teammate accounts on both the event page and dashboard.


## Circuit OS redesign verification (2026-12-11)

The full visual redesign preserved the seven-parallel-read home query plan and all tournament/security invariants. Browser-level QA also caught and fixed four issues outside pure visual styling: raw image responses could advertise gzip without a compressed body; CSP lacked `connect-src 'self'` and forced SPA fetch fallbacks; SPA swaps did not update route theme state; and the host schedule form's default title attribute missed a closing quote, swallowing the match-start label. Regression assertions now cover each server-side contract, and the browser matrix verifies the client behavior.

Fresh `npm run bench` on the redesigned tree (same 400 users / 150 cups / ~10.8k results, warm `max=8`, 20ms RTT): home **36.8ms p50 / 41.5ms p95 / 7 messages**, tournament list **26.7ms**, tournament detail **29.5ms / 8 messages**, squads **24.6ms**, rankings **29.4ms**, community **25.4ms**, with **0 handshakes**. Warm uncached SQLite p50 is **1.9–5.5ms**; 80 mixed concurrent requests completed in **300ms (267 req/s)**. See [DESIGN.md](DESIGN.md) for the complete design and visual QA record.


## Competitor Toolkit & temporary Example Lab (2026-12-11)

The toolkit adds no new authentication surface and does not alter existing scoring rules. Every export derives from the same authoritative tournament, entrant, match and result records as the HTML page. Personal calendar responses use `Cache-Control: private, no-store`; public search, profiles, rankings and CSVs never join private/draft results. Signed-in non-members receive 404—not a disclosure—for private event save/calendar endpoints. Host CSV imports cap requests at 32 KB and CSV text at 12,000 characters / 52 parsed rows (48 entrants plus header), validate against official roster/scoring data, and use `cups.saveLeaderboard` in the existing request transaction/advisory lock, so partial imports cannot survive an error.

The Example Lab is **explicitly temporary**: every card says `SAMPLE · NOT LIVE DATA`; examples never submit forms or create database activity. Setting `SHOW_EXAMPLES=0` disables the shared renderer and trigger in one place, while toolkit workflows continue working. `tests/toolkit.test.mjs` checks every Example Lab route family and the disable switch.

Verification: `npm run lint`, `git diff --check`, and **34/34 TAP tests across 8 files** pass, including the full six-file PGlite migration chain under restricted `bzx_app`. Seeded SQLite HTTP smokes passed public/private save and calendar boundaries, all CSV endpoints, formula hardening, and transactional Solo/Duo/Squad imports (`TOOLKIT_SMOKE_OK`, `IMPORT_SMOKE_OK`). Headless Chromium completed **99 route/responsive/auth audits with zero errors** plus `INTERACTIONS_OK`: command/instant search, share-copy, comparison, host template/import, guarded sample prefill, mobile navigation, private-calendar secrecy and saved events. Captures were inspected at desktop and 390px phone sizes; button pseudo-element hit-target interception, tall-page Example Lab `content-visibility` specificity, and smooth-fragment destination drift were found and fixed before the passing run. Roster/template exports explicitly sort handles for deterministic downloads. A fresh `npm run bench` retained 7 home messages / 0 handshakes (38.9ms p50 at 20ms simulated Postgres RTT) and completed 80 mixed SQLite requests in 266ms (300 req/s).

Production rollout: PR #19 merged as `d983521` and promoted as `dpl_1gmPuoC76KpZKzfrLMjSC43ae7rN` (READY in 10.9s, `bom1`). Live smoke checks passed for `/`, `/tournaments`, `/squads?role=IGL&recruiting=1`, `/rankings`, `/players/thor`, `/search?q=Solo`, `/api/search?q=Solo`, `/info/toolkit`, and header-only player/organizer `rankings.csv` downloads on the empty production circuit. Restricted-role PGlite regression coverage also asserts both empty-circuit CSV variants.
