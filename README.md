# BlazeZoneX

An independent Free Fire tournament and community platform: official custom-room tournaments, joined-only Room ID & password delivery, host-submitted Solo / Duo / Squad leaderboards, squads and community. The server renders fast, dependency-free HTML over SQLite locally or private-schema Supabase Postgres in deployment. No entry fees, wallets or fabricated activity.

## Start locally

Requires Node.js 22.13+ (SQLite support). Run `npm ci`, optionally copy `.env.example` settings into your environment, then `npm start` and open `http://localhost:3000`. A new database is created and upgraded automatically. Dates entered in forms are India Standard Time (IST).

### Tournament & organizer flow

1. **Platform owner (`ADMIN_EMAIL`)**: set `ADMIN_EMAIL` to a comma-separated allowlist of owner email(s) (see `.env.example`). When an allowlisted email signs up or logs in, the account is promoted to `admin` (audited) and lands on `/admin`. Only `admin` accounts can approve, reject or revoke organizer hosting; self-approval is blocked.
2. **Organizer setup**: sign up as an organizer (or upgrade from `/organizer`) with a permanent **Organizer name** — the form warns that *this can never be changed*, and the server ignores attempts to alter it later. YouTube and Instagram are both optional. New organizers start **locked** and send an access request (`/organizer`); hosting unlocks only after an admin approves it.
3. **Create & publish**: approved organizers can create up to **2 tournaments per IST day** (and run at most 2 active events at once). Capacities are fixed by format:
   - **Solo** — 48 players.
   - **Duo** — 24 named teams of 2, or **Open for random**: 48 individual sign-ups auto-paired into `Duo 01…24` with no team name.
   - **Squad** — 12 named teams of 4, or **Open for random**: 48 individual sign-ups auto-grouped into `Squad 01…12` with no team name.
4. **Join & play**: named-team captains register existing player `@handles` (teammates get full lobby access; only the captain withdraws the roster). Hosts schedule matches, send **Room ID & password**, and only joined players (and the host) ever see sent credentials — both on the tournament page and in the player's **Dashboard → Your match access** panel.
5. **Finish & score**: once a match has started, only its host can mark it finished and fill the match sheet. Solo, Duo and Squad each render their own leaderboard design (podium + precision table, paired duo table, broadcast squad cards) with series and per-match tabs. Tie-breakers: total → Booyah/WWCD → eliminations → placement points. Team placement counts once in `team_results`; member rows carry individual eliminations only.
6. **Clean deletion**: deleting a cancelled/completed/draft tournament (with confirmation), a match, a squad or a community post hard-deletes dependent rows and matching reports in one transaction so no orphan data keeps consuming space. Local SQLite reuses freed pages and checkpoints its WAL after deletes.

To review the product with realistic sample content (approved hosts, a pending access request, live sent room credentials, named teams, random groups, completed standings, squads and posts), run `npm run seed:demo` — it is safe to re-run and touches only `demo-*` rows. Demo accounts sign in with password `blaze-demo-2026`:

- `owner@example.demo` — platform admin (`/admin` approval queue)
- `ops@blazeesports.demo` — approved organizer (`Blaze Esports India`)
- `rising@example.demo` — locked organizer with a pending request
- `shadow@example.demo` / `arjun@example.demo` — joined players

## Performance

HTML is generated in-memory and served compressed (brotli/gzip negotiated per request). Static assets are cached in memory with strong `ETag` revalidation and year-long `immutable` caching behind content-hash URLs (`/style.css?v=…`). JavaScript is deferred and non-blocking; there are no third-party fonts, trackers or client frameworks.

## Quality & deployment

Run `npm run lint` for syntax checks across the server, `lib/`, client script, seeder and tests, and `npm test` for real HTTP/SQLite/Postgres (PGlite) integration tests. For durable Vercel deployment, apply the Postgres migration chain — including `202612110001_tournament_management.sql` — **before** deploying code; see [Supabase deployment](docs/SUPABASE.md) and [delivery notes](docs/DELIVERY.md).
