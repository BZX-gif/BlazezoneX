# Supabase Postgres on Vercel

BlazeZoneX uses a private Supabase Postgres schema (`blazezonex`) without exposing it through the Data API. Keep `blazezonex` out of the Data API's exposed schemas. Anonymous and `authenticated` roles have no table access; only the dedicated server role (`bzx_app`, granted to the `bzx_web` login) can read or write.

## Migration chain (apply before deploying code)

Deploying code that queries new columns or tables requires the matching migration to be applied **first** — otherwise requests return errors. On a fresh project, apply every file in `supabase/migrations/` in filename order inside a transaction:

1. `202612090001_blazezonex.sql` — base schema (tables, RLS, `bzx_app` role).
2. `202612100001_blazezonex_discovery.sql` — tournament codes, private tournaments, squad invitations (`members.invited`), free agents (`users.lft`).
3. `202612100002_blazezonex_creator_profiles.sql` — Free Fire UID, in-game role, optional Instagram and YouTube profile fields.
4. `202612110001_tournament_management.sql` — official tournament management:
   - `users.org_name` + `users.org_status` (`organizer_requests` queue; existing organizers backfilled to `org_name = name`, `org_status = 'locked'`).
   - `tournaments.entry_type` (`Solo` backfilled to `'solo'`).
   - `teams`, `team_members` (named Duo/Squad rosters and Open-for-random auto groups).
   - `match_rooms` (host-sent Room ID/password, `sent`/`sent_at`, `scheduled`/`live`/`finished` state).
   - `team_results` (one placement per Duo/Squad team + summed eliminations).
   - `results.position DROP NOT NULL` so per-player elimination rows in team modes store `position = NULL` (official team finish lives once in `team_results`; Postgres `UNIQUE(mid, position)` permits multiple `NULL`s).
5. `202612110002_performance_indexes.sql` — 7 additive hot-path indexes.
6. `202612110003_competitor_toolkit.sql` — `saved_tournaments` (user × event, FK/indexes/RLS/`bzx_app` grant) and optional `squads.looking_for` / `squads.play_time` recruitment filters. Existing tournaments and squads are untouched.
7. `202612110004_admin_superset.sql` — recreates only the partial `users_free_agents` index with `role IN ('player','admin')` so player-capable platform admins use the same covering recruitment lookup. No table, grant, policy or user-data change; old player-only queries remain compatible with the wider predicate.

On the connected project (`nugouqwioymytxfkqquk`), all six stages are **already applied** through the Supabase migration API under these recorded versions — do not rerun them:

| Local file | Recorded live version | Name |
| --- | --- | --- |
| `202612090001_blazezonex.sql` | `20261209133331` | `blazezonex_private_database` |
| `202612100001_blazezonex_discovery.sql` | `20261210172237` | `blazezonex_discovery_codes` |
| `202612100002_blazezonex_creator_profiles.sql` | `20261210174812` | `blazezonex_creator_profiles` |
| `202612110001_tournament_management.sql` | `20261211023956` | `blazezonex_tournament_management` |
| `202612110002_performance_indexes.sql` | `20261211134934` | `blazezonex_performance_indexes` |
| `202612110003_competitor_toolkit.sql` | `20261211160710` | `blazezonex_competitor_toolkit` |

Stage-5 (`performance_indexes`) verification on `2026-12-11`: the hot-path indexes (`sessions_expiry`, `members_user_status`, `results_user`, `reports_open`, `audit_recent`, `users_free_agents`, `users_approved_orgs`) confirmed present in schema `blazezonex` via `pg_indexes`; additive `CREATE INDEX IF NOT EXISTS` only.

Post-apply verification on `2026-12-11`: 16 tables, RLS enabled on all 16, 5 new `app_access` policies and 20 `bzx_app` table privileges on the new tables, all 3 new columns present, `results.position` nullable (`YES`), existing user/tournament counts unchanged. On any **other** project, apply pending files once in order (the base file's `CREATE POLICY` statements are run-once) before deploying.

Stage-6 live verification on `2026-12-11`: 17 tables with RLS enabled on all 17, one `saved_tournaments` `app_access` policy, `SELECT,INSERT,UPDATE,DELETE` grants to `bzx_app`, 2 foreign keys + 2 saved-event indexes, both SquadLink columns present (`NOT NULL`), `anon`/`authenticated` SELECT denied, and existing user/tournament/squad counts unchanged. On another project, confirm the same invariants. `tests/postgres.test.mjs` executes all seven files under `bzx_app` and checks anonymous/authenticated denial, Solo sheet imports, saved-event deletion cleanup and calendar secrecy.

The migration is additive and safe to run before the old build stops serving traffic: old columns keep their types and defaults, and dropping `NOT NULL` only relaxes `results.position`. `npm test` executes the entire chain from scratch against PGlite and exercises organizer approval, Solo and Duo scoring, joined-only credentials and hard deletes under `SET ROLE bzx_app`.

## Provisioning and Vercel environment

1. Using an authenticated administrator connection in `psql`, provision a dedicated login and set its password interactively (use a generated unique password). Do not use the `postgres` account for the website.

   ```sql
   CREATE ROLE bzx_web LOGIN INHERIT;
   GRANT bzx_app TO bzx_web;
   \password bzx_web
   ```

2. Keep compute next to the database: this project is in **`ap-south-1`**, and `vercel.json` pins Vercel functions to **`bom1`**. Do not move the function back to `iad1` — cross-region RTTs dominated page latency. In the Supabase **Connect** panel copy the shared **Transaction pooler** connection details (port `6543`, `ap-south-1` pooler host). Use the displayed pooler hostname and port and replace the pooler username `postgres.<project-ref>` with `bzx_web.<project-ref>`. URL-encode the password. The app requires TLS with certificate validation; omit URL `sslmode` and other `ssl*` options. If your Node runtime needs an additional trusted CA, configure `DATABASE_CA_CERT`; do not disable verification.
3. In Vercel **Settings → Environment Variables**, set these as server-side Production variables (see `.env.example`):
   - `DATABASE_URL` — the `bzx_web.<project-ref>` pooler connection string (secret).
   - `APP_ORIGIN` — `https://blazezonex.vercel.app` (or your exact custom HTTPS origin, no trailing slash).
   - `ADMIN_EMAIL` — comma-separated email allowlist for platform owner account(s), e.g. `you@yourdomain.com`. Only these accounts are promoted to `admin` on signup/login and can approve or revoke organizer hosting; never grant `admin` to ordinary organizers or moderators. Use separate credentials, origin and `ADMIN_EMAIL` for any separate preview database.
   - `DATABASE_CA_CERT` — optional Production Config PEM if needed (below).
   - `SHOW_EXAMPLES` — set `0` to remove all temporary Example Lab UI globally (default `1`).
   - `CROWNREIGN_VIDEO_ID` — optional 11-character YouTube video ID.
   - `PGQUERY_MS` — optional client-side query deadline (default `8000`); `REQUEST_TIMEOUT_MS` — optional overall server request deadline (default `15000`). Both prevent a stalled connection from producing an endless browser spinner; the Postgres startup packet also sets 5-second statement and lock timeouts.

   Do not put credentials in the repository or chat.
4. With stage-6 applied on the connected project, deploy using Node.js 22.x or newer. Smoke-test: owner login → `/admin`, organizer signup (optional YouTube, permanent name) → `/organizer` request → admin approval → create/publish → player join → host sends Room ID & password → non-joined visitor cannot see credentials while the joined player sees them on `/dashboard` and the event page → host finishes match and saves leaderboard (or downloads a sheet template and imports a validated CSV) → save event + download Room-free `.ics` calendar and standings CSV → compare two player handles on `/rankings` → cancel + confirmed delete returns 404 with zero dependent rows. Without `DATABASE_URL`, Vercel intentionally remains read-only.

The app uses its own salted-scrypt authentication and hashed sessions, not Supabase Auth; password resets and email verification aren't included. Per-player, host-only and admin-only authorization is enforced in the app; a transaction-scoped advisory lock serializes the 2-per-day creation quota, active-event limit, team-name/slot uniqueness, capacity checks and leaderboard replacement across instances. Rate limiting is still instance-local, so add trusted edge controls before public signup. Deletions are hard, child-first deletes inside the same transaction (`lib/purge.mjs`). This setup starts with an empty Postgres database and does not copy any existing SQLite data.

## Fixing `SELF_SIGNED_CERT_IN_CHAIN`

If Postgres reports `SELF_SIGNED_CERT_IN_CHAIN`, download the official **SSL certificate** from your Supabase project's **Database settings → SSL Configuration**. Use the CA certificate for the exact endpoint in `DATABASE_URL`; confirm your hostname against **Connect → Transaction pooler**. Do not copy a certificate presented by an unverified connection.

In Vercel, add `DATABASE_CA_CERT` as a **Production Config** variable and paste the entire CA PEM, including the `BEGIN CERTIFICATE` and `END CERTIFICATE` lines. Multiline PEM and literal `\n` line breaks are both supported. This option applies only to the app's database connection and replaces the default CA list for that connection; certificate and hostname validation remain enabled. It does not change `DATABASE_URL`. Deploy after saving the variable, and verify the home page and login. Do not set `NODE_TLS_REJECT_UNAUTHORIZED=0`.
