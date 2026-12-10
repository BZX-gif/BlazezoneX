-- Tournament discovery: shareable codes, private (unlisted) tournaments,
-- squad invitations and the free-agent recruiting board.
SET LOCAL search_path = blazezonex, pg_catalog;
ALTER TABLE blazezonex.tournaments ADD COLUMN IF NOT EXISTS code TEXT;
ALTER TABLE blazezonex.tournaments ADD COLUMN IF NOT EXISTS private INTEGER NOT NULL DEFAULT 0;
ALTER TABLE blazezonex.members ADD COLUMN IF NOT EXISTS invited INTEGER NOT NULL DEFAULT 0;
ALTER TABLE blazezonex.users ADD COLUMN IF NOT EXISTS lft INTEGER NOT NULL DEFAULT 0;
UPDATE blazezonex.tournaments SET code = upper(substr(md5(id), 1, 6)) WHERE code IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tournaments_code ON blazezonex.tournaments(code);
