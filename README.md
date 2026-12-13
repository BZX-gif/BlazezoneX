# BlazeZoneX

An independent Free Fire tournament and community platform with the multi-color **Circuit OS** visual identity: official custom-room tournaments, joined-only Room ID & password delivery, host-submitted Solo / Duo / Squad leaderboards, role-filtered squads, global search, saved-event calendars, CSV results/host sheets, head-to-head player comparison and community. The server renders fast, dependency-free HTML over SQLite locally or private-schema Supabase Postgres in deployment. No entry fees, wallets or fabricated activity.

## Start locally

Requires Node.js 22.x, 22.13 or newer (SQLite support; the major version is pinned for predictable deployments). Run `npm ci`, optionally copy `.env.example` settings into your environment, then `npm start` and open `http://localhost:3000`. A new database is created and upgraded automatically. Dates entered in forms are India Standard Time (IST).

### Tournament & organizer flow

1. **Platform owner (`ADMIN_EMAIL`)**: set `ADMIN_EMAIL` to a comma-separated allowlist of owner email(s) (see `.env.example`). When an allowlisted email signs up or logs in, the account is promoted to `admin` (audited) and lands on `/admin` unless a safe `next` destination was requested. **Admin is a superset role**: it retains the approval/moderation/audit console while also supporting every player and hosting workflow—tournament entry, teammate selection, saves/calendars, community, career/comparison, free-agent discovery and SquadLink ownership/recruitment. Only `admin` accounts can approve, reject or revoke organizer hosting; self-approval/revocation is blocked.
2. **Organizer setup**: sign up as an organizer (or upgrade from `/organizer`) with a permanent **Organizer name** — the form warns that *this can never be changed*, and the server ignores attempts to alter it later. YouTube and Instagram are both optional. New non-admin organizers start **locked** and send an access request (`/organizer`); hosting unlocks only after an admin approves it. An admin without an organizer name completes the same permanent-name setup at `/organizer` and receives hosting access immediately without losing player or admin access.
3. **Create & publish**: approved organizers can create up to **2 tournaments per IST day** (and run at most 2 active events at once). Capacities are fixed by format:
   - **Solo** — 48 players.
   - **Duo** — 24 named teams of 2, or **Open for random**: 48 individual sign-ups auto-paired into `Duo 01…24` with no team name.
   - **Squad** — 12 named teams of 4, or **Open for random**: 48 individual sign-ups auto-grouped into `Squad 01…12` with no team name.
4. **Join & play**: players and admins can enter Solo, named Duo/Squad and Open-for-random events. Named-team captains register existing player/admin `@handles` (teammates get full lobby access; only the captain withdraws the roster). To protect result integrity, a host cannot enter their own tournament directly or as another captain's teammate. Hosts schedule matches, send **Room ID & password**, and only joined players (and the host) ever see sent credentials — both on the tournament page and in the player's **Dashboard → Your match access** panel.
5. **Finish & score**: once a match has started, only its host can mark it finished and fill the match sheet. Solo, Duo and Squad each render their own leaderboard design (podium + precision table, paired duo table, broadcast squad cards) with series and per-match tabs. Tie-breakers: total → Booyah/WWCD → eliminations → placement points. Team placement counts once in `team_results`; member rows carry individual eliminations only.
6. **Clean deletion**: deleting a cancelled/completed/draft tournament (with confirmation), a match, a squad or a community post hard-deletes dependent rows and matching reports in one transaction so no orphan data keeps consuming space. Local SQLite reuses freed pages and checkpoints its WAL after deletes.

To review the product with realistic sample content (approved hosts, a pending access request, live sent room credentials, named teams, random groups, completed standings, squads and posts), run `npm run seed:demo` — it is safe to re-run and touches only `demo-*` rows. Demo accounts sign in with password `blaze-demo-2026`:

- `owner@example.demo` — platform admin (`/admin` approval queue)
- `ops@blazeesports.demo` — approved organizer (`Blaze Esports India`)
- `rising@example.demo` — locked organizer with a pending request
- `shadow@example.demo` / `arjun@example.demo` — joined players
- `venom@example.demo` — joined Mystic Ghosts player (`demo-cup-4` / `WEEKND` room-access verification)

## Event Hub & regular circuit updates

`/events` is a public, mobile-friendly home for the live community schedule. Its **Winterlands / Before Dawn** hero uses a clean crop of the poster image supplied in the conversation (`public/winterlands-banner.webp`)—the surrounding chat/player UI was removed. Below it, the hub is populated from real public BlazeZoneX records:

- A live countdown and lobby-fill snapshot for the next published event, plus current `Ongoing` tournaments and recent completions.
- Search and Solo / Duo / Squad filters, an open-registration filter, truthful lobby status, and pagination.
- Save-event and add-to-calendar controls connected to the existing personal dashboard and private calendar feed.
- A **Match Day Radar** with countdowns for scheduled public matches (never room credentials), alongside current live tournaments and 30-day verified results.
- A fresh Community Pulse and current free-agent cards so players can find new discussion and teammates without leaving the hub.
- A 30-day completed-event pulse so repeat visitors can see what changed since their last visit. Drafts and private events are excluded throughout.

No event is invented to fill an empty calendar; the page shows an honest empty state until approved organizers publish one. The Event Hub is linked in primary navigation, on the home page and in the footer.

## Competitor Toolkit & SquadLink recruitment

- **Global search**: `/search` and `Ctrl/Cmd+K` search public non-draft tournaments, squads, players, approved organizers and static help guides. Instant results come from `/api/search`; private events, drafts and unapproved hosts are excluded. SQL matching is literal and case-insensitive on both SQLite and Postgres (`%` and `_` are not wildcards).
- **Saved events & calendars**: signed-in players save/unsave public events from tournament pages and review them in `/dashboard`. `/calendar.ics` is a private, no-store personal feed of joined, hosted and public saved events; `/tournaments/:id/calendar.ics` exports one event's matches (or the event window) without Room IDs/passwords. Private event saves/calendars return 404 unless the requester is joined or is the owner/staff.
- **Exports**: every scored public event exposes `/tournaments/:id/standings.csv`; `/rankings.csv?type=players&mode=Solo` exports up to 50 official standings rows (use `type=organizers`, another `mode`, or omit `mode` for all formats). Hosts alone can download `/tournaments/:id/roster.csv` and `/tournaments/:id/sheet.csv` (an exact roster template), then upload a CSV via `/tournaments/:id/import`. Host exports include entrants even before scores exist. Formula cells are neutralized, and Room IDs, passwords and emails are never exported.
- **Bulk host sheets**: open a finished match's host sheet, download or paste a CSV, and import it. The parser accepts the exact template, UTF-8 BOM-prefixed files, quoted CSV cells, case-insensitive `@handles` and unscored blank-finish/zero-elimination rows. Rows are validated against that match's registered entrants/named teams and scoring rules, then replace **only that match's** scores in the existing audited transaction. Any invalid row returns 400 and rolls the entire import back. Empty roster tails in team sheets are allowed; invented handles, duplicates, bad finishes and negative eliminations are not.
- **Career & comparison**: player and admin profiles include circuit totals, per-match average and five recent scored matches alongside public tournament history. An admin with an organizer identity sees both hosted and played events without losing their competitive record. `/rankings?p1=handle-a&p2=handle-b&mode=Solo` compares two individual contenders (points, eliminations, scored matches, average and public events); change or omit `mode` for Duo/Squad/all-format records. Team placement is never multiplied across a roster.
- **SquadLink**: players and admins can mark themselves open to recruitment, appear on the free-agent board, send/respond to invitations, request tryouts and own one squad. Free agents can send join requests straight from any recruiting squad card (with Request sent / Invited / You're in states right on the card), track every pending request under **My join requests** on the dashboard and withdraw in one tap. Squad pages switch to a clear member view — a "You're in" banner, the viewer marked on the roster and a Leave squad button — and return to the normal visitor page after leaving. Joining a squad (accepted invitation, approved request or creating your own) closes the free-agent listing automatically; leaving never silently restores it, players re-list explicitly. Squad owners can set a needed in-game role and scrim/play schedule; `/squads?role=…&language=…&mode=…&recruiting=1` filters them, while `q=` also matches schedule text. Full squads never advertise recruiting even if the flag was left on.

### Temporary Example Lab — single switch for removal

Pages currently include clearly labelled **`SAMPLE · NOT LIVE DATA`** examples (and a host bulk-score copy/paste sheet) so the toolkit is easy to evaluate. All samples live centrally in **`lib/examples.mjs`** and are injected by the shared `layout()` shell—no real account, ranking or Room credential is involved, and sample buttons never submit real forms.

- **Disable everywhere immediately**: set **`SHOW_EXAMPLES=0`** in the environment (documented in `.env.example`). The header trigger and every page's Example Lab disappear; all real toolkit features remain.
- **Permanent removal**: remove `lib/examples.mjs`, its import/call in `server.mjs`, the Examples trigger in `layout()`, the `[data-example-target]` prefill handler in `public/app.js`, and the `.example-*` rules in `public/style.css`. A regression test verifies `SHOW_EXAMPLES=0` across every route family.

## Circuit OS visual identity

The complete product—not only the landing page—uses an original electric-violet × laser-cyan × chartreuse-volt × ember/gold design system:

- Custom geometric BX/X emblem and favicon; Space Grotesk display type + Inter UI, both self-hosted as immutable variable WOFF2 assets with OFL licenses.
- Five original, art-directed Indian esports campaign scenes shipped as responsive `640/1024/1536w` AVIF/WebP plus JPEG fallback.
- Data-driven home hero and featured match, asymmetric ecosystem bento with custom line illustrations, championship podiums, geometric squad crests, editorial community feed, and structured network/policy pages.
- Purpose-built player headquarters, organizer command center, host lifecycle/match controls, scoring sheets, and admin approval/moderation workspaces.
- Deliberate phone compositions (not scaled-down desktop), a no-JS 320px navigation fallback, reduced-motion support, visible keyboard focus, native keyboard-copy buttons, bounded scrolling tables, and synchronized SPA route themes.

See **[docs/DESIGN.md](docs/DESIGN.md)** for tokens, page architecture, asset weights, accessibility details, the 99-audit browser matrix, and visual-test harness notes.

## Performance

The rendering path is engineered for low-latency serverless + Postgres:

- **One round trip per query, not five.** Standalone Postgres reads/writes execute directly on a warm pooled client (`pg` startup-packet `search_path=pg_catalog,blazezonex` keeps the hardened role config with zero extra RTTs). Only genuine multi-step writes open a transaction with its advisory lock. Independent page reads run in parallel (`Promise.all`), the dashboard lobby is batched with a window function instead of per-tournament loops, and covering/partial indexes back the hot filters.
- **Co-located compute.** `vercel.json` pins the function region to **`bom1` (Mumbai)** next to Supabase **`ap-south-1`**, eliminating ~180 ms US↔India round trips. Idle pool connections stay warm for 60s with TCP keep-alive instead of re-handshaking every 10s.
- **Fast LCP media.** Hero and page banners are responsive **AVIF/WebP `<picture>`** elements (`640/1024/1536w`) discovered immediately in HTML with `fetchpriority="high"` — 13–57 KB instead of 149–188 KB CSS-background JPEGs. All assets use content-hashed year-long `immutable` caching; text/SVG use precompressed brotli/gzip, while raw image bytes are served without a false compression header. Local fonts share identical versioned preload/`@font-face` URLs so each downloads once.
- **Non-blocking server & sane client.** Dynamic HTML compresses asynchronously off the event loop. Anonymous public HTML has a 5-second write-invalidated per-instance burst cache (any cookie bypasses it, so session data and joined-only room credentials are never cached). Hover prefetch is intent-delayed, bounded (12 entries / 20s TTL / 2 in flight), respects Save-Data and never retains failures; mobile taps no longer double-fetch. Countdown timers no longer retrigger their own `MutationObserver`. Same-origin CSP (`connect-src 'self'`) allows bounded prefetch/view transitions, and client swaps synchronize body themes, metadata, account controls and ARIA state.
- **Bounded waits, no endless spinners.** SPA navigation, instant search and player lookups use abortable client deadlines; failed navigations show a retry state and fall back to a normal page load, stale requests cannot override a newer route, and failed form submissions become retryable again. The server returns a retryable 504 after `REQUEST_TIMEOUT_MS` (15s by default), while Postgres statement, lock and client-query deadlines keep stalled connections out of the warm pool.

Reproduce the numbers with `npm run bench` (400 users, 150 tournaments, ~10.8k results; warm-pool Postgres simulation over PGlite, tunable via `BZX_PG_RTT`). See [delivery notes](docs/DELIVERY.md#performance-investigation-2026-12-11) for the measured before/after tables.

## Quality & deployment

Run `npm run lint` for syntax checks across the server, `lib/`, client script, seeder and tests, and `npm test` for 71 checks across 12 files, including HTTP/SQLite/Postgres (PGlite) integration, official in-game poster gallery, end-to-end admin-superset hosting, tournament, career and SquadLink workflows, and browser/server loading-deadline regressions. The redesign was additionally verified in Chromium across 320–1920px with 99 overflow/accessibility audits, real player/organizer/admin workflows, room-secrecy checks, and zero console errors (details in `docs/DESIGN.md`). For durable Vercel deployment, apply the Postgres migration chain through `202612110004_admin_superset.sql` **before** deploying code; see [Supabase deployment](docs/SUPABASE.md) and [delivery notes](docs/DELIVERY.md).

## Official In-Game Event Posters

`/official-events` is an image-only gallery, kept separate from the community tournament hub. When poster artwork is supplied, place it in `public/official-event-posters/` and register its image path and alt text in `OFFICIAL_EVENT_POSTERS` in `server.mjs`; no event database or publishing forms are used.

## Player Intelligence

The interface carries Paper branding; profile data still comes from an independent, unofficial provider. Paper is not a substitute for the provider or an additional AI processing step in this lookup.

Valid UIDs shown on public profiles, the SquadLink free-agent board and organizer review cards link to `/intelligence?uid=…`; opening a link automatically starts the lookup when JavaScript is enabled. Player and captain UIDs returned in the results are also links; guild IDs are not player UIDs. Existing nonnumeric or overlong profile values remain visible as text and cannot be looked up.

`/intelligence` accepts an Indian Free Fire UID and calls the unofficial, no-key `GET https://api2.nftoken.info/player-info?uid=…` **server-side**. The backend requires `basicInfo.accountId` to match the requested UID and `basicInfo.region` to be `IND`; mismatched or incomplete profiles are rejected. Account, rank, guild, guild-captain, profile/equipment, pet, social, credit and media fields are shown only when returned. Rank fields are raw source values, not inferred tier names. No match statistics are calculated. Captains are presented separately from the searched player. Recognized account creation and last-login Unix timestamps are displayed in the visitor’s local time zone; unrecognized values remain unchanged. For avatar and banner paths matching the supplied response format, the backend fetches WebP bytes only from the fixed provider host and serves them from a same-origin endpoint. The path must match the requested UID; other media references remain text.

Successful verified responses are cached for five minutes in the warm function instance, with request coalescing; expired responses are never used as a fallback. The UI displays the source retrieval time. A bounded instance-local throttle uses the socket address (on a proxy this may group visitors), so it is not a distributed per-IP rate limit; configure appropriate trusted edge controls before relying on it for public abuse protection. No database, new environment variable, or paid service is needed. Source capacity and uptime are not guaranteed. The existing Node 22 Vercel deployment serves the feature; run the standard test suite before deployment and check an actual lookup from the deployed environment.

The API repository example differs from the user-supplied live `basicInfo` response. Tests include a sanitized fixture based on that response, plus synthetic failure cases. Sandbox network access to the provider is restricted, so a fresh live lookup and actual image retrieval must still be verified from the deployment environment.
