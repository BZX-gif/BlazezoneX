# Supabase Postgres on Vercel

BlazeZoneX can use a private Supabase Postgres schema without exposing it through the Data API. The connected project's migration has been applied and checked: 11 tables, RLS enabled, and no anonymous schema access. On a different project, apply `supabase/migrations/202612090001_blazezonex.sql` once in a transaction, for example using the Supabase CLI. Do not rerun it on the initialized project. Keep `blazezonex` out of the Data API's exposed schemas.

1. Using an authenticated administrator connection in `psql`, provision a dedicated login and set its password interactively (use a generated unique password). Do not use the `postgres` account for the website.

   ```sql
   CREATE ROLE bzx_web LOGIN INHERIT;
   GRANT bzx_app TO bzx_web;
   \password bzx_web
   ```

2. In the Supabase **Connect** panel copy the shared **Transaction pooler** connection details. Use the displayed pooler hostname and port and replace the pooler username `postgres.<project-ref>` with `bzx_web.<project-ref>`. URL-encode the password. The app requires TLS with certificate validation; omit URL `sslmode` and other `ssl*` options. If your Node runtime needs an additional trusted CA, configure its trust store; do not disable verification.
3. In Vercel **Settings → Environment Variables**, set `DATABASE_URL` to that connection string as a server-side Production secret. Set `APP_ORIGIN` to `https://blazezonex.vercel.app` for that hostname (exact origin, no trailing slash). Use separate credentials and origin for any separate preview database. Do not put credentials in the repository or chat.
4. Deploy the branch containing this adapter (or merge it into your production branch and redeploy) using Node.js 22.x or newer. Test signup, tournament creation and registration; verify the data survives a redeploy. Without `DATABASE_URL`, Vercel intentionally remains read-only.

The app still uses its own salted-password authentication and sessions, not Supabase Auth; password resets and email verification aren't included. The private schema's RLS blocks public roles and permits the dedicated server role. Per-player and organizer authorization remains in the app. A transaction-scoped advisory lock serializes quota and capacity check-and-write workflows across instances; rate limiting is still instance-local, so add edge controls before public signup. This setup starts with an empty Postgres database and does not copy any existing SQLite data.
