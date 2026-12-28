/* SQLite bootstrap / in-place upgrades for existing local databases. */

const COLUMNS=[
 ['tournaments','code','TEXT'],
 ['tournaments','private','INTEGER NOT NULL DEFAULT 0'],
 ['tournaments','entry_type',"TEXT NOT NULL DEFAULT 'teams'"],
 // Schedule plan: reg_starts 0 = visible immediately (legacy), match_count 0 =
 // no planned cap (legacy), map_name '' = not specified (legacy).
 ['tournaments','reg_starts','INTEGER NOT NULL DEFAULT 0'],
 ['tournaments','match_count','INTEGER NOT NULL DEFAULT 0'],
 ['tournaments','map_name',"TEXT NOT NULL DEFAULT ''"],
 ['tournaments','match_maps',"TEXT NOT NULL DEFAULT ''"],
 ['matches','map_name',"TEXT NOT NULL DEFAULT ''"],
 ['members','invited','INTEGER NOT NULL DEFAULT 0'],
 ['squads','looking_for',"TEXT NOT NULL DEFAULT ''"],
 ['squads','play_time',"TEXT NOT NULL DEFAULT ''"],
 ['users','lft','INTEGER NOT NULL DEFAULT 0'],
 ['users','ff_uid',"TEXT NOT NULL DEFAULT ''"],
 ['users','game_role',"TEXT NOT NULL DEFAULT ''"],
 ['users','instagram',"TEXT NOT NULL DEFAULT ''"],
 ['users','youtube',"TEXT NOT NULL DEFAULT ''"],
 ['users','org_name',"TEXT NOT NULL DEFAULT ''"],
 ['users','org_status',"TEXT NOT NULL DEFAULT 'none'"],
 ['users','banned','INTEGER NOT NULL DEFAULT 0'],
 ['users','ban_reason',"TEXT NOT NULL DEFAULT ''"],
 ['users','banned_at','INTEGER'],
 ['registrations','slot','INTEGER']
];

export function migrateSqlite(db,schema,genCode){
 db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
 const tableExists=table=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
 const hasColumn=(table,column)=>tableExists(table)&&db.prepare(`PRAGMA table_info(${table})`).all().some(c=>c.name===column);
 // Add columns BEFORE running schema.sql so its indexes on newer columns succeed on old files.
 for(const [table,column,ddl] of COLUMNS){
  if(tableExists(table)&&!hasColumn(table,column)){
   db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
   // One-shot backfill in the same pass as the ALTER (never re-runs): legacy rows
   // keep their registration order as the lobby slot before the unique index exists.
   if(table==='registrations')db.exec(`UPDATE registrations SET slot=(SELECT COUNT(*) FROM registrations r2 WHERE r2.tid=registrations.tid AND r2.rowid<=registrations.rowid) WHERE slot IS NULL`);
  }
 }
 db.exec(schema);
 const freeAgentIndex=db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='users_free_agents'").get();
 if(freeAgentIndex&&!String(freeAgentIndex.sql||'').includes("role IN ('player','admin')")){
  db.exec("DROP INDEX users_free_agents; CREATE INDEX users_free_agents ON users(created DESC,handle) WHERE role IN ('player','admin') AND lft=1;");
 }
 db.exec(`CREATE TABLE IF NOT EXISTS organizer_requests(id TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES users(id),org_name TEXT NOT NULL,message TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','cancelled')),created INTEGER NOT NULL,decided INTEGER,reviewer TEXT REFERENCES users(id),review_note TEXT NOT NULL DEFAULT '');
 CREATE TABLE IF NOT EXISTS teams(id TEXT PRIMARY KEY,tid TEXT NOT NULL REFERENCES tournaments(id),name TEXT NOT NULL,captain TEXT REFERENCES users(id),slot INTEGER NOT NULL,size INTEGER NOT NULL,random INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,UNIQUE(tid,slot));
 CREATE TABLE IF NOT EXISTS team_members(team_id TEXT NOT NULL REFERENCES teams(id),tid TEXT NOT NULL REFERENCES tournaments(id),uid TEXT NOT NULL REFERENCES users(id),role TEXT NOT NULL DEFAULT 'player' CHECK(role IN ('captain','player')),created INTEGER NOT NULL,PRIMARY KEY(team_id,uid),UNIQUE(tid,uid));
 CREATE TABLE IF NOT EXISTS match_rooms(mid TEXT PRIMARY KEY REFERENCES matches(id),tid TEXT NOT NULL REFERENCES tournaments(id),room_id TEXT NOT NULL DEFAULT '',room_pass TEXT NOT NULL DEFAULT '',note TEXT NOT NULL DEFAULT '',sent INTEGER NOT NULL DEFAULT 0,sent_at INTEGER,status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','live','finished')),updated INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS team_results(mid TEXT NOT NULL REFERENCES matches(id),tid TEXT NOT NULL REFERENCES tournaments(id),team_id TEXT NOT NULL REFERENCES teams(id),position INTEGER NOT NULL,place_pts INTEGER NOT NULL,kills INTEGER NOT NULL,score INTEGER NOT NULL,submitted INTEGER NOT NULL,submitter TEXT REFERENCES users(id),PRIMARY KEY(mid,team_id),UNIQUE(mid,position));
 CREATE UNIQUE INDEX IF NOT EXISTS organizer_requests_pending ON organizer_requests(uid) WHERE status='pending';
 CREATE INDEX IF NOT EXISTS organizer_requests_queue ON organizer_requests(status,created);
 CREATE INDEX IF NOT EXISTS teams_tournament ON teams(tid,slot);
 CREATE INDEX IF NOT EXISTS team_members_user ON team_members(uid);
 CREATE INDEX IF NOT EXISTS match_rooms_tournament ON match_rooms(tid);
 CREATE INDEX IF NOT EXISTS team_results_tournament ON team_results(tid);
 CREATE INDEX IF NOT EXISTS squads_owner ON squads(owner);
 CREATE TABLE IF NOT EXISTS host_poll_votes(option INTEGER NOT NULL,uid TEXT,created INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS host_poll_votes_option ON host_poll_votes(option);
 CREATE TABLE IF NOT EXISTS ban_notices(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,handle TEXT NOT NULL DEFAULT '',reason TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS ban_notices_recent ON ban_notices(id DESC);
 CREATE TABLE IF NOT EXISTS announcements(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,body TEXT NOT NULL,by_name TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS announcements_recent ON announcements(id DESC);`);
 // Older local SQLite files declared results.position NOT NULL. Rebuild only when
 // needed so Duo/Squad member elimination rows can store position = NULL.
 const posCol=db.prepare('PRAGMA table_info(results)').all().find(c=>c.name==='position');
 if(posCol&&Number(posCol.notnull)===1){
  db.exec(`PRAGMA foreign_keys=OFF;
  BEGIN IMMEDIATE;
  CREATE TABLE results_upgraded(mid TEXT REFERENCES matches(id),uid TEXT REFERENCES users(id),position INTEGER,kills INTEGER NOT NULL,score INTEGER NOT NULL,submitted INTEGER NOT NULL,submitter TEXT REFERENCES users(id),PRIMARY KEY(mid,uid),UNIQUE(mid,position));
  INSERT INTO results_upgraded(mid,uid,position,kills,score,submitted,submitter) SELECT mid,uid,position,kills,score,submitted,submitter FROM results;
  DROP TABLE results;
  ALTER TABLE results_upgraded RENAME TO results;
  COMMIT;
  PRAGMA foreign_keys=ON;`);
 }
 db.exec("UPDATE users SET org_name=name WHERE role='organizer' AND org_name=''");
 db.exec("UPDATE users SET org_status='locked' WHERE role='organizer' AND org_status='none'");
 db.exec("UPDATE tournaments SET entry_type='solo' WHERE mode='Solo'");
 for(let pass=0;pass<5;pass++){
  const missing=db.prepare('SELECT id FROM tournaments WHERE code IS NULL').all();
  if(!missing.length)break;
  for(const r of missing){try{db.prepare('UPDATE tournaments SET code=? WHERE id=?').run(genCode(),r.id);}catch{/* retry on collision */}}
 }
 try{db.exec('CREATE UNIQUE INDEX IF NOT EXISTS tournaments_code ON tournaments(code)');}catch{/* existing duplicate legacy codes */}
}
