-- Official tournament management:
-- * Permanent organizer names + admin-approved organizer access requests
-- * Official lobby formats (Solo 48 · Duo 24 teams · Squad 12 teams · Open for random 48)
-- * Host-sent Room ID / password visibility and match lifecycle
-- * Team rosters and team-level Duo/Squad leaderboard results
--
-- Backward-compatible with the previous app build: existing tables that used
-- positional INSERTs (registrations, matches, results) are left untouched, and
-- every added column has a default so the migration can run before deployment.
SET LOCAL search_path = blazezonex, pg_catalog;

ALTER TABLE blazezonex.users ADD COLUMN IF NOT EXISTS org_name TEXT NOT NULL DEFAULT '';
ALTER TABLE blazezonex.users ADD COLUMN IF NOT EXISTS org_status TEXT NOT NULL DEFAULT 'none';
ALTER TABLE blazezonex.tournaments ADD COLUMN IF NOT EXISTS entry_type TEXT NOT NULL DEFAULT 'teams';
-- Duo/Squad sheets store official finish # once per team in team_results;
-- per-player elimination rows in results use position = NULL (UNIQUE(mid,position) allows multiple NULLs).
ALTER TABLE blazezonex.results ALTER COLUMN position DROP NOT NULL;

-- Existing organizer accounts keep their display name as permanent organizer name
-- and must request admin approval before creating or publishing new events.
UPDATE blazezonex.users SET org_name = name WHERE role = 'organizer' AND org_name = '';
UPDATE blazezonex.users SET org_status = 'locked' WHERE role = 'organizer' AND org_status = 'none';
UPDATE blazezonex.tournaments SET entry_type = 'solo' WHERE mode = 'Solo';

CREATE TABLE IF NOT EXISTS blazezonex.organizer_requests(
 id TEXT PRIMARY KEY,
 uid TEXT NOT NULL REFERENCES blazezonex.users(id),
 org_name TEXT NOT NULL,
 message TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','cancelled')),
 created BIGINT NOT NULL,
 decided BIGINT,
 reviewer TEXT REFERENCES blazezonex.users(id),
 review_note TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS organizer_requests_pending ON blazezonex.organizer_requests(uid) WHERE status='pending';
CREATE INDEX IF NOT EXISTS organizer_requests_queue ON blazezonex.organizer_requests(status,created);

CREATE TABLE IF NOT EXISTS blazezonex.teams(
 id TEXT PRIMARY KEY,
 tid TEXT NOT NULL REFERENCES blazezonex.tournaments(id),
 name TEXT NOT NULL,
 captain TEXT REFERENCES blazezonex.users(id),
 slot INTEGER NOT NULL,
 size INTEGER NOT NULL,
 random INTEGER NOT NULL DEFAULT 0,
 created BIGINT NOT NULL,
 UNIQUE(tid,slot)
);
CREATE INDEX IF NOT EXISTS teams_tournament ON blazezonex.teams(tid,slot);

CREATE TABLE IF NOT EXISTS blazezonex.team_members(
 team_id TEXT NOT NULL REFERENCES blazezonex.teams(id),
 tid TEXT NOT NULL REFERENCES blazezonex.tournaments(id),
 uid TEXT NOT NULL REFERENCES blazezonex.users(id),
 role TEXT NOT NULL DEFAULT 'player' CHECK(role IN ('captain','player')),
 created BIGINT NOT NULL,
 PRIMARY KEY(team_id,uid),
 UNIQUE(tid,uid)
);
CREATE INDEX IF NOT EXISTS team_members_user ON blazezonex.team_members(uid);

CREATE TABLE IF NOT EXISTS blazezonex.match_rooms(
 mid TEXT PRIMARY KEY REFERENCES blazezonex.matches(id),
 tid TEXT NOT NULL REFERENCES blazezonex.tournaments(id),
 room_id TEXT NOT NULL DEFAULT '',
 room_pass TEXT NOT NULL DEFAULT '',
 note TEXT NOT NULL DEFAULT '',
 sent INTEGER NOT NULL DEFAULT 0,
 sent_at BIGINT,
 status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','live','finished')),
 updated BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS match_rooms_tournament ON blazezonex.match_rooms(tid);

CREATE TABLE IF NOT EXISTS blazezonex.team_results(
 mid TEXT NOT NULL REFERENCES blazezonex.matches(id),
 tid TEXT NOT NULL REFERENCES blazezonex.tournaments(id),
 team_id TEXT NOT NULL REFERENCES blazezonex.teams(id),
 position INTEGER NOT NULL,
 place_pts INTEGER NOT NULL,
 kills INTEGER NOT NULL,
 score INTEGER NOT NULL,
 submitted BIGINT NOT NULL,
 submitter TEXT REFERENCES blazezonex.users(id),
 PRIMARY KEY(mid,team_id),
 UNIQUE(mid,position)
);
CREATE INDEX IF NOT EXISTS team_results_tournament ON blazezonex.team_results(tid);

DO $$
DECLARE table_name text;
BEGIN
 FOREACH table_name IN ARRAY ARRAY['organizer_requests','teams','team_members','match_rooms','team_results'] LOOP
  EXECUTE format('ALTER TABLE blazezonex.%I ENABLE ROW LEVEL SECURITY', table_name);
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname='blazezonex' AND tablename=table_name AND policyname='app_access') THEN
   EXECUTE format('CREATE POLICY app_access ON blazezonex.%I TO bzx_app USING (true) WITH CHECK (true)', table_name);
  END IF;
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON blazezonex.%I TO bzx_app', table_name);
 END LOOP;
END $$;
