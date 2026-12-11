# BlazeZoneX

An independent Free Fire tournament and community platform with the multi-color **Circuit OS** visual identity: official custom-room tournaments, joined-only Room ID & password delivery, host-submitted Solo / Duo / Squad leaderboards, squads and community. The server renders fast, dependency-free HTML over SQLite locally or private-schema Supabase Postgres in deployment. No entry fees, wallets or fabricated activity.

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
- `venom@example.demo` — joined Mystic Ghosts player (`demo-cup-4` / `WEEKND` room-access verification)

## Circuit OS visual identity

The complete product—not only the landing page—uses an original electric-violet × laser-cyan × chartreuse-volt × ember/gold design system:

- Custom geometric BX/X emblem and favicon; Space Grotesk display type + Inter UI, both self-hosted as immutable variable WOFF2 assets with OFL licenses.
- Five original, art-directed Indian esports campaign scenes shipped as responsive `640/1024/1536w` AVIF/WebP plus JPEG fallback.
- Data-driven home hero and featured match, asymmetric ecosystem bento with custom line illustrations, championship podiums, geometric squad crests, editorial community feed, and structured network/policy pages.
- Purpose-built player headquarters, organizer command center, host lifecycle/match controls, scoring sheets, and admin approval/moderation workspaces.
- Deliberate phone compositions (not scaled-down desktop), a no-JS 320px navigation fallback, reduced-motion support, visible keyboard focus, native keyboard-copy buttons, bounded scrolling tables, and synchronized SPA route themes.

See **[docs/DESIGN.md](docs/DESIGN.md)** for tokens, page architecture, asset weights, accessibility details, the 65-audit browser matrix, and visual-test harness notes.

## Performance

The rendering path is engineered for low-latency serverless + Postgres:

- **One round trip per query, not five.** Standalone Postgres reads/writes execute directly on a warm pooled client (`pg` startup-packet `search_path=pg_catalog,blazezonex` keeps the hardened role config with zero extra RTTs). Only genuine multi-step writes open a transaction with its advisory lock. Independent page reads run in parallel (`Promise.all`), the dashboard lobby is batched with a window function instead of per-tournament loops, and covering/partial indexes back the hot filters.
- **Co-located compute.** `vercel.json` pins the function region to **`bom1` (Mumbai)** next to Supabase **`ap-south-1`**, eliminating ~180 ms US↔India round trips. Idle pool connections stay warm for 60s with TCP keep-alive instead of re-handshaking every 10s.
- **Fast LCP media.** Hero and page banners are responsive **AVIF/WebP `<picture>`** elements (`640/1024/1536w`) discovered immediately in HTML with `fetchpriority="high"` — 13–57 KB instead of 149–188 KB CSS-background JPEGs. All assets use content-hashed year-long `immutable` caching; text/SVG use precompressed brotli/gzip, while raw image bytes are served without a false compression header. Local fonts share identical versioned preload/`@font-face` URLs so each downloads once.
- **Non-blocking server & sane client.** Dynamic HTML compresses asynchronously off the event loop. Anonymous public HTML has a 5-second write-invalidated per-instance burst cache (any cookie bypasses it, so session data and joined-only room credentials are never cached). Hover prefetch is intent-delayed, bounded (12 entries / 20s TTL / 2 in flight), respects Save-Data and never retains failures; mobile taps no longer double-fetch. Countdown timers no longer retrigger their own `MutationObserver`. Same-origin CSP (`connect-src 'self'`) allows bounded prefetch/view transitions, and client swaps synchronize body themes, metadata, account controls and ARIA state.

Reproduce the numbers with `npm run bench` (400 users, 150 tournaments, ~10.8k results; warm-pool Postgres simulation over PGlite, tunable via `BZX_PG_RTT`). See [delivery notes](docs/DELIVERY.md#performance-investigation-2026-12-11) for the measured before/after tables.

## Quality & deployment

Run `npm run lint` for syntax checks across the server, `lib/`, client script, seeder and tests, and `npm test` for 30 real HTTP/SQLite/Postgres (PGlite) integration tests. The redesign was additionally verified in Chromium across 320–1920px with 65 overflow/accessibility audits, real player/organizer/admin workflows, room-secrecy checks, and zero console errors (details in `docs/DESIGN.md`). For durable Vercel deployment, apply the Postgres migration chain — including `202612110001_tournament_management.sql` and `202612110002_performance_indexes.sql` — **before** deploying code; see [Supabase deployment](docs/SUPABASE.md) and [delivery notes](docs/DELIVERY.md).
