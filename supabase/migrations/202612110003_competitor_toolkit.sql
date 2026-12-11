-- Competitor Toolkit: cross-device saved tournaments.
-- Additive and safe to apply before the application release.
SET LOCAL search_path = blazezonex, pg_catalog;

CREATE TABLE IF NOT EXISTS blazezonex.saved_tournaments(
 uid TEXT NOT NULL REFERENCES blazezonex.users(id),
 tid TEXT NOT NULL REFERENCES blazezonex.tournaments(id),
 created BIGINT NOT NULL,
 PRIMARY KEY(uid,tid)
);
CREATE INDEX IF NOT EXISTS saved_tournaments_user ON blazezonex.saved_tournaments(uid,created DESC);
CREATE INDEX IF NOT EXISTS saved_tournaments_tournament ON blazezonex.saved_tournaments(tid);

-- SquadLink matching: optional role needed and recurring play schedule.
ALTER TABLE blazezonex.squads ADD COLUMN IF NOT EXISTS looking_for TEXT NOT NULL DEFAULT '';
ALTER TABLE blazezonex.squads ADD COLUMN IF NOT EXISTS play_time TEXT NOT NULL DEFAULT '';

ALTER TABLE blazezonex.saved_tournaments ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname='blazezonex' AND tablename='saved_tournaments' AND policyname='app_access') THEN
  CREATE POLICY app_access ON blazezonex.saved_tournaments TO bzx_app USING (true) WITH CHECK (true);
 END IF;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON blazezonex.saved_tournaments TO bzx_app;
