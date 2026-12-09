CREATE ROLE bzx_app NOLOGIN;
CREATE SCHEMA blazezonex;
SET LOCAL search_path = blazezonex, pg_catalog;
REVOKE ALL ON SCHEMA blazezonex FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,password TEXT NOT NULL, name TEXT NOT NULL, handle TEXT NOT NULL UNIQUE,role TEXT NOT NULL CHECK(role IN ('player','organizer','moderator','admin')),bio TEXT NOT NULL DEFAULT '',created TEXT DEFAULT (CURRENT_TIMESTAMP::text));
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id), expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS tournaments(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,description TEXT NOT NULL,mode TEXT NOT NULL, starts BIGINT NOT NULL,deadline BIGINT NOT NULL CHECK(deadline<starts),capacity INTEGER NOT NULL CHECK(capacity BETWEEN 2 AND 48),rules TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft','Published','Registration Closed','Ongoing','Completed','Cancelled')),created BIGINT NOT NULL, reason TEXT);
CREATE TABLE IF NOT EXISTS registrations(tid TEXT REFERENCES tournaments(id),uid TEXT REFERENCES users(id),PRIMARY KEY(tid,uid));
CREATE TABLE IF NOT EXISTS squads(id TEXT PRIMARY KEY,owner TEXT REFERENCES users(id),name TEXT NOT NULL,description TEXT NOT NULL,language TEXT NOT NULL,mode TEXT NOT NULL,capacity INTEGER NOT NULL,recruiting INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS members(sid TEXT REFERENCES squads(id),uid TEXT REFERENCES users(id),status TEXT CHECK(status IN ('pending','member')),PRIMARY KEY(sid,uid));
CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,uid TEXT REFERENCES users(id),body TEXT NOT NULL,hidden INTEGER DEFAULT 0,created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,uid TEXT REFERENCES users(id),target TEXT NOT NULL,body TEXT NOT NULL,resolved INTEGER DEFAULT 0, UNIQUE(uid,target));
CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,uid TEXT REFERENCES users(id),action TEXT NOT NULL,target TEXT NOT NULL,created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY,tid TEXT REFERENCES tournaments(id),title TEXT NOT NULL,starts BIGINT NOT NULL,room TEXT NOT NULL,kill_points INTEGER NOT NULL,placement TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS results(mid TEXT REFERENCES matches(id),uid TEXT REFERENCES users(id),position INTEGER NOT NULL,kills INTEGER NOT NULL,score INTEGER NOT NULL,submitted BIGINT NOT NULL,submitter TEXT REFERENCES users(id),PRIMARY KEY(mid,uid),UNIQUE(mid,position));
CREATE INDEX IF NOT EXISTS tournaments_owner ON tournaments(owner,created);
CREATE INDEX IF NOT EXISTS tournaments_public ON tournaments(status,starts);
CREATE INDEX IF NOT EXISTS registrations_user ON registrations(uid);
CREATE INDEX IF NOT EXISTS matches_tournament ON matches(tid);
CREATE INDEX IF NOT EXISTS posts_recent ON posts(hidden,created);

CREATE FUNCTION instr(haystack text, needle text) RETURNS integer
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog
AS $$ SELECT strpos(haystack, needle) $$;
GRANT USAGE ON SCHEMA blazezonex TO bzx_app;
DO $$
DECLARE table_name text;
BEGIN
 FOREACH table_name IN ARRAY ARRAY['users','sessions','tournaments','registrations','squads','members','posts','reports','audit','matches','results'] LOOP
  EXECUTE format('ALTER TABLE blazezonex.%I ENABLE ROW LEVEL SECURITY', table_name);
  EXECUTE format('CREATE POLICY app_access ON blazezonex.%I TO bzx_app USING (true) WITH CHECK (true)', table_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON blazezonex.%I TO bzx_app', table_name);
 END LOOP;
END $$;
REVOKE UPDATE, DELETE ON audit FROM bzx_app;
