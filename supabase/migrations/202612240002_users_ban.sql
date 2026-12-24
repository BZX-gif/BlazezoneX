-- Account bans: a banned member can no longer sign in, every session is revoked
-- at ban time and their lobby slots are released for other players.
SET LOCAL search_path = blazezonex, pg_catalog;

ALTER TABLE blazezonex.users ADD COLUMN IF NOT EXISTS banned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE blazezonex.users ADD COLUMN IF NOT EXISTS ban_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE blazezonex.users ADD COLUMN IF NOT EXISTS banned_at INTEGER;
