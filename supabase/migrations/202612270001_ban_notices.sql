-- Victor Kane ban notices:
-- * One tiny row per admin ban, naming the banned account, so every screen can
--   show the full-screen red-lightning ban notice — immediately via polling,
--   and exactly once for players who were offline (each browser remembers the
--   last notice id it showed).
-- * The app prunes this table to the newest 25 rows on every ban, so its
--   footprint in Supabase storage stays negligible. The enforcer portrait is a
--   single shared static asset; nothing is uploaded per ban.
--
-- Backward-compatible: additive table only, safe to run before the app build.
SET LOCAL search_path = blazezonex, pg_catalog;

CREATE TABLE IF NOT EXISTS blazezonex.ban_notices(
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 name TEXT NOT NULL,
 handle TEXT NOT NULL DEFAULT '',
 reason TEXT NOT NULL DEFAULT '',
 created BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS ban_notices_recent ON blazezonex.ban_notices(id DESC);
