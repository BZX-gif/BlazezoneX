# BlazeZoneX delivery notes

## Architecture and data

The starting checkout contained only a README. The MVP uses Node's HTTP server, server-rendered HTML, a responsive stylesheet, a local hero image, and SQLite in WAL mode by default (or PostgreSQL when `DATABASE_URL` is configured). `schema.sql` initializes an empty database. SQLite needs no credentials or network service and is the implemented backend, not a mock. For current PostgreSQL deployment instructions, see [Supabase deployment](SUPABASE.md).

| Tables | Purpose |
| --- | --- |
| `users`, `sessions` | Accounts, public profiles, roles and expiring token hashes |
| `tournaments`, `registrations` | Organizer-owned events and unique player registrations |
| `matches`, `results` | Schedules, restricted room instructions, scoring configuration and placement results |
| `squads`, `members` | Squad ownership, recruitment and pending/approved membership |
| `posts`, `reports`, `audit` | Community activity, moderation queue and sensitive action history |

Writes use prepared SQL statements and validated form inputs. Enrollment and squad capacity checks run inside SQLite `BEGIN IMMEDIATE` transactions, as do tournament quota and lifecycle checks. Organizer quota is calendar-month based in IST, not subscription based. Roles are loaded from the database; signup can only select player or organizer. Staff roles are assigned manually by an operator. SQLite is accessed only by the app process: authorization is application-enforced, with database constraints and transactions but without database row-level permissions.

## Implemented and partial features

| Page | Working features | Gaps |
| --- | --- | --- |
| Home | Hero, four pillars, upcoming and completed events, squads, standings, public organizers, community feed | No curated organizers or verification program |
| Signup / Login / Dashboard / Player profile | Local email/password signup, login, logout, profile editing, public pages and registrations | No email verification, password reset, notifications, extended game profile fields or achievements |
| Tournament Arena / Organizer | Mode, state, organizer and slot filters; draft creation and editing; publish, close, start, complete and cancel; atomic player join and leave | Free Fire only; no team entrants, application approvals, cover URLs, separate contact field or analytics dashboard. Lifecycle advancement is manual |
| Tournament details | Participants, schedule, room instructions for organizer/registered players, configurable placement and elimination points, leaderboard, audited corrections, reports | All registered players are eligible for each match; no match-specific roster, match status or independent results verification |
| SquadLink | Search, mode/language/recruitment filters, create/edit, request, approve/reject, leave/remove, transactional capacity | No rank fields or rank filtering |
| Rankings | Paginated player scores and organizer event counts from completed tournaments | No squad rankings |
| Community / Staff console | Text posts, profile links, reports, moderator hide/resolve, limited admin counts and audit view | No announcement curation or full administrative management; no health/error metrics or automated retention |
| CrownReign / Footer | Optional manually configured YouTube video link, about/guidelines/privacy/terms/reporting pages | No video embeds; policy pages are MVP copy and need operator/legal review |

No fees, prizes, subscriptions, wallets, payment simulation, media uploads, chat, or fabricated activity are implemented. The only generated content in the UI is decorative artwork.

## Security and operating limits

Passwords use salted scrypt. Random session tokens are hashed at rest, expire after seven days, and use HttpOnly/SameSite cookies (Secure over HTTPS). State-changing requests are checked against an exact origin. HTML output is escaped and covered by a CSP; errors omit internal exception details. Writes are rate-limited in memory; authentication uses a tighter limit shared by unauthenticated requests from the same socket IP. Behind a reverse proxy, add trusted edge rate limits instead of accepting arbitrary client-supplied IP headers. There is no IP-distributed rate limiter, account-recovery flow, audit immutability guarantee, or independent security assessment. A single operator must restrict database filesystem access and protect backups.

## Deployment / manual configuration

- `PORT` defaults to `3000`. The server binds to `0.0.0.0` for previews.
- `DB_PATH` defaults to `blazezonex.sqlite`. For persistence, use an absolute path on a private persistent volume, not an ephemeral build filesystem. Keep the database and its WAL files private. Use SQLite's backup facilities or stop writes before taking an offline backup.
- `APP_ORIGIN` is optional for local use and should be set to the exact external HTTPS origin (no trailing slash) for any public test deployment. This enforces Secure cookies, enables HSTS and disallows framing. Do not enable it on the iframe-based Arena preview; the preview uses proxy headers. Expose public instances only through a trusted HTTPS reverse proxy and restrict direct access to the app port.
- `CROWNREIGN_VIDEO_ID` can be set to an actual 11-character YouTube video ID. It is not a credential.
- To bootstrap staff, create an account and use a trusted SQLite admin session on the private host to change its role to `moderator` or `admin` by its unique handle. Do not make role assignment a public endpoint.

The MVP costs ₹0 on existing hardware and in the development preview. A Supabase schema has been provisioned; Vercel must still be configured to connect. Many free hosting plans use ephemeral disks or sleep; verify persistence, backup allowances, bandwidth and terms before picking one. SQLite assumes a single writable host; multiple app replicas need a shared transactional database and shared rate limits. Storage, backups, bandwidth, and email delivery may eventually cost money. No capacity or uptime claims have been measured.

## Tests actually run

- `npm run lint`: passed (`node --check`, not a style linter or type checker).
- `npm test`: 22 passing TAP results across 6 suites, no failures. Exercises public routes, access controls and CSRF origin checks (including same-origin navigation with `Origin: null` while cross-site POSTs stay blocked), signup/login/logout, private email handling, tournament drafts and permissions, competing registration requests, duplicate and late enrollment, cancellation of registration, organizer quotas, scoring/corrections/audit, squad detail rendering, squad approval capacity, XSS output escaping, moderation, auth rate limiting, plus the delivery layer: gzip encoding with correct lengths, conditional asset caching (ETag/304), performance markup (preload, deferred app.js, CSP hash), and read-only preview sample activity.
- `git diff --check`: passed. A preview bound successfully to port 3000.
- Browser viewport checks, keyboard/accessibility audit, Lighthouse, load testing, RLS tests and email recovery tests were not run. No separate known-bug inventory beyond the gaps above has been established.

## Before a public launch

1. Configure and smoke-test the PostgreSQL deployment. Migrate to Supabase Auth if provider-managed verification and recovery are required; those flows are not implemented. The current private schema grants access only to the dedicated app role, and per-player permissions remain server-enforced.
2. Add safeguarded seven-day retention with dry-run, per-record deletion audit, dispute/legal holds, and preserved aggregate rankings. The current build does not delete tournament history.
3. Run browser tests at 320/375/430px, tablet, 1366px and 1920px; add accessibility, proxy, backup/restore, and load tests. Review security and operator policy before opening signup publicly.
4. Add team entrants, squad rankings, notifications, admin health tools and curated content based on pilot feedback.

This is a testable single-host MVP, not a production-ready release.

### Vercel preview

Use Node.js 22.x or newer. The default export in `server.mjs` is the request handler Vercel invokes. On Vercel it serves a clearly labeled read-only preview using an in-memory SQLite database; write requests return HTTP 503. This avoids both opening SQLite on the read-only deployment filesystem and silently losing user data. When that preview starts empty, it seeds a small set of clearly labeled sample events, squads, players and posts (status pills read "Demo preview" / "Read-only preview") so the public pages are not empty; this seed only ever runs against the read-only in-memory preview, never against a persistent SQLite or PostgreSQL database. Redeploy after updating the configured deployment branch. This fallback applies when `DATABASE_URL` is not set. To enable accounts and tournaments on Vercel, follow [Supabase deployment](SUPABASE.md); changing `DB_PATH` does not enable writes on Vercel. `vercel.json` pins serverless regions to `bom1` (Mumbai) to cut latency for Indian players.

### Performance

HTML is rendered per request but compressed with gzip when the client supports it (correct `Content-Length`, `Vary: Accept-Encoding`); static assets are cached in memory and revalidated with weak ETags (`304 Not Modified`); pages fetch their database queries concurrently; the homepage preloads the hero image and loads the small enhancement script with `defer` behind a CSP allowlisted inline bootstrap. These are server-side and markup-level wins only — no runtime libraries were added.
