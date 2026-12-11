# BlazeZoneX delivery notes

## Architecture and data

The MVP uses Node's HTTP server, server-rendered HTML, progressive client enhancement (`public/app.js`), a responsive stylesheet (`public/style.css`), local artwork, and SQLite in WAL mode by default (or PostgreSQL when `DATABASE_URL` is configured). `schema.sql` initializes a fresh database; `lib/sqlite-migrate.mjs` upgrades older local SQLite files in place (adding columns before indexes, backfilling organizer identity/codes, and rebuilding `results` only when an old `position NOT NULL` constraint is present). For PostgreSQL, see [Supabase deployment](SUPABASE.md).

| Tables | Purpose |
| --- | --- |
| `users`, `sessions` | Accounts, public profiles, roles, permanent `org_name`, `org_status` and expiring token hashes |
| `organizer_requests` | Organizer hosting requests, single pending request per user, admin decision and review note |
| `tournaments`, `registrations` | Organizer-owned events (`mode`, `entry_type`, official capacity) and unique player registrations |
| `teams`, `team_members` | Named Duo/Squad entries (captain + roster, unique slot) and auto-generated Open-for-random groups |
| `matches`, `match_rooms` | Match schedule, placement/kill-point config, host-sent Room ID & password, `sent` flag and match state |
| `results`, `team_results` | Solo scores; Duo/Squad team placement once per team (`team_results`) plus per-player eliminations (`results.position = NULL`) |
| `squads`, `members` | One owned squad per player, recruitment and pending/approved membership |
| `posts`, `reports`, `audit` | Community activity, moderation queue and sensitive action history |

Shared validators live in `lib/validate.mjs`; format rules, IST day windows, sheet validation and leaderboard aggregation are pure functions in `lib/competition.mjs`. Transactional host/player workflows live in `lib/tournament-service.mjs`; SSR components are split into `lib/tournament-views.mjs` and `lib/organizer-views.mjs`.

## Official tournament management rules

- **Organizer identity**: organizer signup and `/upgrade` require a 2–60 character `org_name` with explicit *"this can never be changed"* copy. `/profile` never updates `org_name` or `role`. YouTube and Instagram are both optional. `orgDisplay()` shows the permanent organizer name on tournament cards, listings, detail pages, dashboard lobbies and organizer profiles; home lists only approved organizers.
- **Owner-gated access**: `ADMIN_EMAIL` (comma-separated, case-insensitive) bootstraps `role='admin'` on signup/login with an audit entry. New organizers are `locked` and submit `/organizer/request` (20–800 chars; can withdraw while pending). Only `role='admin'` can approve/reject (`/admin/organizers/:requestId`, rejection note required) or revoke (`/admin/organizers`). Self-approval/revocation is blocked (403); moderators keep report moderation only. Rejected organizers return to `locked` with the note; revoked organizers cannot re-request (contact admin) or create/publish events, while retaining operational control (rooms, finish, score, cancel, delete) over existing events so joined players are not stranded.
- **Quotas**: maximum **2 tournament creations per owner per IST day** (`istDayWindow`, `created` timestamp) and at most **2 active** (`Published`, `Registration Closed`, `Ongoing`) events at publish time. Both checks run inside the write transaction.
- **Formats**: Solo = 48 individual players; Duo = 24 named teams of 2 OR Open for random = 48 players auto-paired (`Duo 01…24`); Squad = 12 named teams of 4 OR Open for random = 48 players auto-grouped (`Squad 01…12`). Client-submitted `capacity` is ignored on new events; legacy smaller caps remain respected. Named teams validate distinct existing `player` handles, case-insensitive team-name uniqueness per event, full-roster registration and captain-only withdrawal. Random groups fill the first non-full slot and delete empty auto-groups on leave.
- **Room secrecy**: `match_rooms.room_id` / `room_pass` render only for the host or a registered entrant (including teammates and random-group members), and only when `sent = 1`. Unsent, anonymous and non-joined views never receive the values. Joined players also get sent credentials in `/dashboard` → *Your match access*, with tap-to-copy.
- **Host-only scoring**: only `t.owner` can manage match state or submit `/tournaments/:id/leaderboard`. A match must have started and be `finished` before its sheet saves (legacy matches without `match_rooms` remain scoreable once started on `Ongoing`/`Completed` events). Saving replaces that match's `results` and `team_results` atomically and audits publish vs correction. Finish numbers must be unique within entrants/scored teams; blank finish + 0 eliminations is unscored. Placement tables accept JSON arrays or CSV.
- **Leaderboards**: Solo uses a top-3 podium + numeric table; Duo uses paired duo emblem + teammate links; Squad uses broadcast squad cards with 4-man rosters and WWCD. Overall and per-match tabs share tie-breakers: total → Booyah/WWCD → eliminations → placement points → name/handle. Team member `results.score` stores only `kills × kill_points` so global player rankings never multiply team placement by roster size; global player ranking ties break on eliminations then handle.
- **Real deletion**: `lib/purge.mjs` deletes child-first in the caller's transaction — tournament purge removes `results`, `team_results`, `match_rooms`, `matches`, `team_members`, `teams`, `registrations`, `reports(target='tournament:<id>')` and the tournament; match purge removes its scores, room and match; squad and post purges remove members/reports or reports/post. Tournament deletion requires `confirm=yes` and `Draft`/`Cancelled`/`Completed` status; completed match history is locked against single-match deletion in both UI and service. After committed SQLite deletes, `reclaimSqliteSpace` runs `wal_checkpoint(PASSIVE)` + `optimize` so freed pages are reused and WAL space is truncated without blocking requests (a no-op on Postgres).

## Security and operating limits

Writes use prepared SQL statements, validated form inputs, exact-origin POST checks (with null-origin same-origin navigation allowed), escaped HTML under CSP, salted scrypt passwords, hashed 7-day HttpOnly/SameSite cookies (`Secure` with HTTPS `APP_ORIGIN`), and in-memory write/auth rate limits. SQLite writes use `BEGIN IMMEDIATE`; Postgres wraps multi-step mutations in a transaction with an advisory lock. Behind a reverse proxy, add trusted edge rate limits rather than trusting client IP headers. Email verification, password reset, push/email notifications, distributed rate limiting and independent anti-cheat verification remain out of scope.

## Deployment / manual configuration

See `.env.example` and [SUPABASE.md](SUPABASE.md):

- `PORT` (default `3000`; binds `0.0.0.0`), `DB_PATH` (default `blazezonex.sqlite` on a private persistent volume).
- `APP_ORIGIN` — exact external HTTPS origin for public deploys; leave unset for the iframe-based Arena preview.
- `ADMIN_EMAIL` — comma-separated owner email allowlist (only path that grants `admin` automatically). Moderators can still be assigned manually by an operator for report handling only.
- `DATABASE_URL` / `DATABASE_CA_CERT` — private-schema Postgres with verified TLS; apply `202612110001_tournament_management.sql` before deploying this build.
- `CROWNREIGN_VIDEO_ID` — optional 11-character YouTube ID.

On Vercel without `DATABASE_URL`, the default export in `server.mjs` intentionally serves an empty read-only preview and returns HTTP 503 for writes.

## Tests actually run

- `npm run lint`: `node --check` across `server.mjs`, `lib/*.mjs`, `public/app.js`, `scripts/*.mjs` and `tests/*.mjs`.
- `npm test`: HTTP/SQLite suite (`tests/app.test.mjs`), tournament management suite (`tests/tournaments.test.mjs`), full-chain Postgres/PGlite suite under restricted `bzx_app` + RLS denial checks for `anon`/`authenticated` (`tests/postgres.test.mjs`), same-origin/CSRF origin suite, Vercel read-only entry suite, and database TLS trust suite — 24 passing TAP tests across 6 files, 0 failures.
- Tournament suite covers: official capacities and forged-capacity clamping, IST day window, JSON/CSV placement parsing, tie-breakers, team placement counted once, permanent organizer name + optional YouTube, request/reject/re-request/approve/withdraw/revoke, moderator & self-approval denial, 2/day + 2-active quotas, named Duo/Squad roster validation and captain withdrawal, random grouping and empty-group cleanup, concurrent last-slot join race, joined-only + rotated room credentials on event and dashboard, host-only finish gate and Solo/Duo/Squad sheets, match delete cleanup, tournament/post/squad hard deletes with `PRAGMA foreign_key_check`, and in-place upgrade of a legacy `results.position NOT NULL` SQLite file.
- Seeded `/tmp/bzx-preview.sqlite` preview smoke-tested over HTTP: all public pages 200; player/host/admin/locked-organizer logins redirect correctly; anon and logged-in non-joined users never receive sent Room ID/password; joined player sees them on event + dashboard without host sheet access; admin queue approves while organizer decision (403) and self-action (409) are blocked; fresh organizer signup without YouTube → request → admin approval → Open-for-random Duo create (forged `capacity=2` ignored → 48/random) → publish → match → send room → hidden before join / visible on event + dashboard after join → 2nd create 303 / 3rd create 409 → active delete 409 → cancel → confirmed delete → 404 with 0 dependent rows, `foreign_key_check=0` and freed freelist page. Preview log had zero `Request failed:` entries.
- Live Supabase (`nugouqwioymytxfkqquk`): stage-4 migration applied as `20261211023956` (`blazezonex_tournament_management`) after PGlite verification and checked read-only (16/16 tables with RLS, 5 policies, 20 grants, `results.position` nullable, existing rows untouched).
- Not run: multi-viewport browser automation, Lighthouse, load testing, email delivery, or an external security audit.

## Before a public launch

1. Set `ADMIN_EMAIL`, `DATABASE_URL` and `APP_ORIGIN` in Vercel, apply stage-4 migration first, and run the smoke checklist in `docs/SUPABASE.md`.
2. Add edge rate limiting, backup/restore drills and account recovery / email verification if public signups scale; consider Supabase Auth if provider-managed recovery is required.
3. Run browser checks at 320/375/430px, tablet, 1366px and 1920px plus keyboard/screen-reader review of the format picker, disclosure panels and match sheets.
4. Add notifications (room-sent / request-approved), dispute holds before deletion, and squad-level global rankings based on pilot feedback.
