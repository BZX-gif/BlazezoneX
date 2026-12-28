PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,password TEXT NOT NULL, name TEXT NOT NULL, handle TEXT NOT NULL UNIQUE,role TEXT NOT NULL CHECK(role IN ('player','organizer','moderator','admin')),bio TEXT NOT NULL DEFAULT '',lft INTEGER NOT NULL DEFAULT 0,ff_uid TEXT NOT NULL DEFAULT '',game_role TEXT NOT NULL DEFAULT '',instagram TEXT NOT NULL DEFAULT '',youtube TEXT NOT NULL DEFAULT '',org_name TEXT NOT NULL DEFAULT '',org_status TEXT NOT NULL DEFAULT 'none',
 banned INTEGER NOT NULL DEFAULT 0,ban_reason TEXT NOT NULL DEFAULT '',banned_at INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tournaments(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,description TEXT NOT NULL,mode TEXT NOT NULL, starts INTEGER NOT NULL,deadline INTEGER NOT NULL CHECK(deadline<starts),reg_starts INTEGER NOT NULL DEFAULT 0,match_count INTEGER NOT NULL DEFAULT 0 CHECK(match_count=0 OR match_count BETWEEN 1 AND 6),map_name TEXT NOT NULL DEFAULT '' CHECK(map_name='' OR map_name IN ('Bermuda','Purgatory','Kalahari','Nexterra')),match_maps TEXT NOT NULL DEFAULT '',capacity INTEGER NOT NULL CHECK(capacity BETWEEN 2 AND 48),rules TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft','Published','Registration Closed','Ongoing','Completed','Cancelled')),created INTEGER NOT NULL, reason TEXT, code TEXT, private INTEGER NOT NULL DEFAULT 0, entry_type TEXT NOT NULL DEFAULT 'teams');
CREATE TABLE IF NOT EXISTS registrations(tid TEXT REFERENCES tournaments(id),uid TEXT REFERENCES users(id),slot INTEGER,PRIMARY KEY(tid,uid));
CREATE TABLE IF NOT EXISTS saved_tournaments(uid TEXT NOT NULL REFERENCES users(id),tid TEXT NOT NULL REFERENCES tournaments(id),created INTEGER NOT NULL,PRIMARY KEY(uid,tid));
CREATE TABLE IF NOT EXISTS squads(id TEXT PRIMARY KEY,owner TEXT REFERENCES users(id),name TEXT NOT NULL,description TEXT NOT NULL,language TEXT NOT NULL,mode TEXT NOT NULL,capacity INTEGER NOT NULL,recruiting INTEGER NOT NULL DEFAULT 1,looking_for TEXT NOT NULL DEFAULT '',play_time TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS members(sid TEXT REFERENCES squads(id),uid TEXT REFERENCES users(id),status TEXT CHECK(status IN ('pending','member')),invited INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(sid,uid));
CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,uid TEXT REFERENCES users(id),body TEXT NOT NULL,hidden INTEGER DEFAULT 0,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,uid TEXT REFERENCES users(id),target TEXT NOT NULL,body TEXT NOT NULL,resolved INTEGER DEFAULT 0, UNIQUE(uid,target));
CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,uid TEXT REFERENCES users(id),action TEXT NOT NULL,target TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY,tid TEXT REFERENCES tournaments(id),title TEXT NOT NULL,starts INTEGER NOT NULL,room TEXT NOT NULL,kill_points INTEGER NOT NULL,placement TEXT NOT NULL,map_name TEXT NOT NULL DEFAULT '' CHECK(map_name='' OR map_name IN ('Bermuda','Purgatory','Kalahari','Nexterra')));
CREATE TABLE IF NOT EXISTS results(mid TEXT REFERENCES matches(id),uid TEXT REFERENCES users(id),position INTEGER,kills INTEGER NOT NULL,score INTEGER NOT NULL,submitted INTEGER NOT NULL,submitter TEXT REFERENCES users(id),PRIMARY KEY(mid,uid),UNIQUE(mid,position));

-- Organizer access: only platform admins approve hosting requests; org_name is immutable.
CREATE TABLE IF NOT EXISTS organizer_requests(id TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES users(id),org_name TEXT NOT NULL,message TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','cancelled')),created INTEGER NOT NULL,decided INTEGER,reviewer TEXT REFERENCES users(id),review_note TEXT NOT NULL DEFAULT '');

-- Official lobby entries: named Duo/Squad teams and auto-grouped Open-for-random teams.
CREATE TABLE IF NOT EXISTS teams(id TEXT PRIMARY KEY,tid TEXT NOT NULL REFERENCES tournaments(id),name TEXT NOT NULL,captain TEXT REFERENCES users(id),slot INTEGER NOT NULL,size INTEGER NOT NULL,random INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,UNIQUE(tid,slot));
CREATE TABLE IF NOT EXISTS team_members(team_id TEXT NOT NULL REFERENCES teams(id),tid TEXT NOT NULL REFERENCES tournaments(id),uid TEXT NOT NULL REFERENCES users(id),role TEXT NOT NULL DEFAULT 'player' CHECK(role IN ('captain','player')),created INTEGER NOT NULL,PRIMARY KEY(team_id,uid),UNIQUE(tid,uid));

-- Host-sent lobby credentials and match lifecycle (only sent credentials reach joined players).
CREATE TABLE IF NOT EXISTS match_rooms(mid TEXT PRIMARY KEY REFERENCES matches(id),tid TEXT NOT NULL REFERENCES tournaments(id),room_id TEXT NOT NULL DEFAULT '',room_pass TEXT NOT NULL DEFAULT '',note TEXT NOT NULL DEFAULT '',sent INTEGER NOT NULL DEFAULT 0,sent_at INTEGER,status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','live','finished')),updated INTEGER NOT NULL);

-- Official Duo/Squad match results: one placement per team, eliminations summed across roster.
CREATE TABLE IF NOT EXISTS team_results(mid TEXT NOT NULL REFERENCES matches(id),tid TEXT NOT NULL REFERENCES tournaments(id),team_id TEXT NOT NULL REFERENCES teams(id),position INTEGER NOT NULL,place_pts INTEGER NOT NULL,kills INTEGER NOT NULL,score INTEGER NOT NULL,submitted INTEGER NOT NULL,submitter TEXT REFERENCES users(id),PRIMARY KEY(mid,team_id),UNIQUE(mid,position));

CREATE INDEX IF NOT EXISTS tournaments_owner ON tournaments(owner,created);
CREATE INDEX IF NOT EXISTS tournaments_public ON tournaments(status,starts);
CREATE INDEX IF NOT EXISTS registrations_user ON registrations(uid);
-- One chosen lobby slot per entry (NULL while a Duo/Squad roster member is grouped by team slot).
CREATE UNIQUE INDEX IF NOT EXISTS registrations_slot ON registrations(tid,slot);
CREATE INDEX IF NOT EXISTS saved_tournaments_user ON saved_tournaments(uid,created DESC);
CREATE INDEX IF NOT EXISTS saved_tournaments_tournament ON saved_tournaments(tid);
CREATE INDEX IF NOT EXISTS squads_owner ON squads(owner);
CREATE INDEX IF NOT EXISTS matches_tournament ON matches(tid);
CREATE INDEX IF NOT EXISTS posts_recent ON posts(hidden,created);
CREATE UNIQUE INDEX IF NOT EXISTS tournaments_code ON tournaments(code);
CREATE UNIQUE INDEX IF NOT EXISTS organizer_requests_pending ON organizer_requests(uid) WHERE status='pending';
CREATE INDEX IF NOT EXISTS organizer_requests_queue ON organizer_requests(status,created);
CREATE INDEX IF NOT EXISTS teams_tournament ON teams(tid,slot);
CREATE INDEX IF NOT EXISTS team_members_user ON team_members(uid);
CREATE INDEX IF NOT EXISTS match_rooms_tournament ON match_rooms(tid);
CREATE INDEX IF NOT EXISTS team_results_tournament ON team_results(tid);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
CREATE INDEX IF NOT EXISTS members_user_status ON members(uid,status);
CREATE INDEX IF NOT EXISTS results_user ON results(uid,score);
CREATE INDEX IF NOT EXISTS reports_open ON reports(resolved,id);
CREATE INDEX IF NOT EXISTS audit_recent ON audit(created DESC);
CREATE INDEX IF NOT EXISTS users_free_agents ON users(created DESC,handle) WHERE role IN ('player','admin') AND lft=1;
CREATE INDEX IF NOT EXISTS users_approved_orgs ON users(created DESC,id) WHERE org_status='approved';

-- Admin cleanup & listing performance: public ordering, hostile-sort protection
-- and the completed-result join used by every ranking board.
CREATE INDEX IF NOT EXISTS tournaments_listing ON tournaments(private,status,starts);
CREATE INDEX IF NOT EXISTS tournaments_recent ON tournaments(created DESC);
CREATE INDEX IF NOT EXISTS tournaments_completed_public ON tournaments(id) WHERE status='Completed' AND private=0;
CREATE INDEX IF NOT EXISTS matches_schedule ON matches(tid,starts);
