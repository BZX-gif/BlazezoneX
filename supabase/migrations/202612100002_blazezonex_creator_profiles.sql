-- Creator and recruitment profiles: Free Fire UID, in-game role,
-- Instagram handle and organizer YouTube channel links.
ALTER TABLE blazezonex.users ADD COLUMN IF NOT EXISTS ff_uid TEXT NOT NULL DEFAULT '';
ALTER TABLE blazezonex.users ADD COLUMN IF NOT EXISTS game_role TEXT NOT NULL DEFAULT '';
ALTER TABLE blazezonex.users ADD COLUMN IF NOT EXISTS instagram TEXT NOT NULL DEFAULT '';
ALTER TABLE blazezonex.users ADD COLUMN IF NOT EXISTS youtube TEXT NOT NULL DEFAULT '';
