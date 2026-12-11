/* BlazeZoneX — demo content seeder for previews and staging.
   Loads clearly fictional sample users, official-format tournaments (Solo 48,
   Duo 24 teams / random 48, Squad 12 teams / random 48), host-sent match rooms,
   team standings, squads and posts into the local SQLite database.
   Usage: npm run seed:demo   (safe to re-run; demo-* rows are replaced, real data untouched) */
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {randomBytes,scrypt} from 'node:crypto';
import {promisify} from 'node:util';
import {migrateSqlite} from '../lib/sqlite-migrate.mjs';

const derive=promisify(scrypt);
const db=new DatabaseSync(process.env.DB_PATH||'blazezonex.sqlite');
migrateSqlite(db,readFileSync(new URL('../schema.sql',import.meta.url),'utf8'),()=>`DEMO${randomBytes(3).toString('hex').toUpperCase()}`);

const now=Date.now(),day=86400000,hour=3600000,min=60000;
const at=ms=>now+ms;

const run=(sql,...p)=>db.prepare(sql).run(...p);
const get=(sql,...p)=>db.prepare(sql).get(...p);

async function seed(){
 const salt=randomBytes(16).toString('hex');
 const digest=(await derive('blaze-demo-2026',salt,64)).toString('hex');
 const password=`${salt}:${digest}`;

 db.exec('BEGIN IMMEDIATE');
 try{
  // Wipe previous demo rows child-first; only demo-* IDs and demo targets are touched.
  run("DELETE FROM team_results WHERE tid LIKE 'demo-%' OR mid LIKE 'demo-%' OR team_id LIKE 'demo-%'");
  run("DELETE FROM results WHERE mid LIKE 'demo-%' OR uid LIKE 'demo-%'");
  run("DELETE FROM match_rooms WHERE tid LIKE 'demo-%' OR mid LIKE 'demo-%'");
  run("DELETE FROM matches WHERE id LIKE 'demo-%' OR tid LIKE 'demo-%'");
  run("DELETE FROM team_members WHERE tid LIKE 'demo-%' OR team_id LIKE 'demo-%' OR uid LIKE 'demo-%'");
  run("DELETE FROM teams WHERE tid LIKE 'demo-%' OR id LIKE 'demo-%'");
  run("DELETE FROM registrations WHERE tid LIKE 'demo-%' OR uid LIKE 'demo-%'");
  run("DELETE FROM saved_tournaments WHERE tid LIKE 'demo-%' OR uid LIKE 'demo-%'");
  run("DELETE FROM organizer_requests WHERE id LIKE 'demo-%' OR uid LIKE 'demo-%'");
  run("UPDATE organizer_requests SET reviewer=NULL WHERE reviewer LIKE 'demo-%'");
  run("UPDATE results SET submitter=NULL WHERE submitter LIKE 'demo-%'");
  run("UPDATE team_results SET submitter=NULL WHERE submitter LIKE 'demo-%'");
  run("DELETE FROM reports WHERE uid LIKE 'demo-%' OR target LIKE '%:demo-%'");
  run("DELETE FROM audit WHERE uid LIKE 'demo-%' OR target LIKE 'demo-%'");
  run("DELETE FROM members WHERE sid LIKE 'demo-%' OR uid LIKE 'demo-%'");
  run("DELETE FROM posts WHERE id LIKE 'demo-%' OR uid LIKE 'demo-%'");
  run("DELETE FROM squads WHERE id LIKE 'demo-%' OR owner LIKE 'demo-%'");
  run("DELETE FROM tournaments WHERE id LIKE 'demo-%' OR owner LIKE 'demo-%'");
  run("DELETE FROM sessions WHERE uid LIKE 'demo-%'");
  run("DELETE FROM users WHERE id LIKE 'demo-%'");

  const users=[
   // id, email, display/contact name, handle, role, org_name, org_status, bio
   ['demo-user-owner','owner@example.demo','Platform Operations','bzxops','admin','BlazeZoneX Official','approved','Platform owner demo account. Reviews organizer access requests and moderation.'],
   ['demo-user-blaze','ops@blazeesports.demo','Devansh Rathore','blazeesports','organizer','Blaze Esports India','approved','Official demo organizer profile. Hosting free Fire cups across Rajasthan.'],
   ['demo-user-crown','ops@crownreign.demo','Meera Kapoor','crownreign','organizer','CrownReign Gaming','approved','Competitive Free Fire organization. Weekly community cups and academy scrims.'],
   ['demo-user-raven','ops@ravencup.demo','Kabir Anand','ravencup','organizer','Raven Cup Series','approved','Independent tournament series. Fair play, audited results, open slots.'],
   ['demo-user-rising','rising@example.demo','Ishaan Verma','risingesports','organizer','Rising Sun Esports','locked','New organizer awaiting platform approval for Friday community duos.'],
   ['demo-user-shadow','shadow@example.demo','Aarti Sharma','shadowqueen','player','','none','IGL · Jaipur Phoenix · Conqueror every season since 4.'],
   ['demo-user-arjun','arjun@example.demo','Arjun Mehta','arjunff','player','','none','Entry fragger. Grim Reaper main. Looking for duo partners.'],
   ['demo-user-venom','venom@example.demo','Rohit Verma','venomstrike','player','','none','Sniper specialist with a habit of impossible clutches.'],
   ['demo-user-silent','silent@example.demo','Kabir Singh','silentops','player','','none','Support player. Shot-caller. Never tilts.'],
   ['demo-user-noor','noor@example.demo','Noor Khan','noorff','player','','none','Free Fire esports hopeful from Jaipur. DM for scrims.'],
   ['demo-user-dynamo','dynamo@example.demo','Vikram Rao','dynamoboy','player','','none','Aggressive rusher. 3.2 K/D in ranked.'],
   ['demo-user-angel','angel@example.demo','Priya Nair','angelshot','player','','none','Marksman · streamer · community mentor.'],
   ['demo-user-head','head@example.demo','Imran Qureshi','headhunter','player','','none','One-tap specialist. Calm under pressure.'],
   ['demo-user-blazefury','fury@example.demo','Sanjay Joshi','blazefury','player','','none','Shotgun rusher and proud squad captain.'],
   ['demo-user-mystique','mystique@example.demo','Tanvi Rao','mystique','player','','none','Strategist and analyst. VOD reviewer.'],
   ['demo-user-ghost','ghost@example.demo','Aditya Bose','ghostop','player','','none','Lurker. Info gatherer. Objective player.'],
   ['demo-user-falcon','falcon@example.demo','Zoya Sheikh','falconff','player','','none','Rotational support and utility specialist.']
  ];
  for(const [id,email,name,handle,role,orgName,orgStatus,bio] of users)
   run('INSERT INTO users(id,email,password,name,handle,role,bio,org_name,org_status) VALUES(?,?,?,?,?,?,?,?,?)',id,email,password,name,handle,role,bio,orgName,orgStatus);

  // Creator + recruitment details (Free Fire UID, optional YouTube, optional Instagram, in-game role).
  const creator=(id,ff,yt,ig,role1='')=>run('UPDATE users SET ff_uid=?,youtube=?,instagram=?,game_role=? WHERE id=?',ff,yt,ig,role1,id);
  creator('demo-user-blaze','5550001112','https://www.youtube.com/@BlazeEsportsIndia','blazeesports.in');
  creator('demo-user-crown','6660002223','','crownreign.gg'); // YouTube intentionally optional
  creator('demo-user-raven','7770003334','https://www.youtube.com/@RavenCupSeries','ravencup.series');
  creator('demo-user-rising','7770009990','','risingsun.ff');
  creator('demo-user-shadow','1110004445','','shadowqueen_ff','IGL');
  creator('demo-user-arjun','1110004446','','arjun.fragger','Rusher');
  creator('demo-user-venom','1110004447','','venom.strike','Sniper');
  creator('demo-user-silent','1110004448','','silentops','Support');
  creator('demo-user-noor','1110004449','','noor.ff','Marksman');
  creator('demo-user-dynamo','1110004450','','dynamoboy.ff','Rusher');
  creator('demo-user-angel','1110004451','','angel.shot','Marksman');
  creator('demo-user-head','1110004452','','headhunter.ff','Sniper');
  creator('demo-user-blazefury','1110004453','','blazefury','Rusher');
  creator('demo-user-mystique','1110004454','','mystique.ff','IGL');
  creator('demo-user-ghost','1110004455','','ghostop','Flex');
  creator('demo-user-falcon','1110004456','','falcon.ff','Support');

  // One pending organizer request so owner@example.demo can review the admin approval queue.
  run("INSERT INTO organizer_requests(id,uid,org_name,message,status,created) VALUES('demo-orgreq-1','demo-user-rising','Rising Sun Esports',?,'pending',?)",
   'Planning Friday night Duo custom rooms (24 named teams) and Sunday Open-for-random lobbies. Free Fire UID 7770009990; scores posted after every map.',at(-3*hour));

  // Tournaments use official capacities; created is backdated so reviewers can also test today's 2/day quota.
  const entryFor=(mode,entry='teams')=>mode==='Solo'?'solo':entry;
  const capFor=(mode,entry)=>mode==='Solo'?48:entry==='teams'?(mode==='Duo'?24:12):48;
  const cup=(id,owner,title,description,mode,starts,deadline,entry,rules,status,code,priv=0,created=now-2*day)=>run(
   'INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,status,created,code,private,entry_type) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
   id,owner,title,description,mode,starts,deadline,capFor(mode,entry),rules,status,created,code,priv,entryFor(mode,entry));

  const stdRules='Standard competitive rules. No emulators, hacks or teaming across entries. Check in 15 minutes early — Room ID and password appear on this page and your dashboard after the host sends them, for joined players only.';
  cup('demo-cup-1','demo-user-blaze','Jaipur Fire Cup — Season 01','Flagship Jaipur squad cup. Three squad matches on Bermuda; official placement once per squad plus summed 4-man eliminations decide the title.',
   'Squad',at(6*day),at(4*day),'teams',stdRules,'Published','FIRE01');
  cup('demo-cup-2','demo-user-crown','Midnight Mayhem Solo Blitz','48-player solo lobby for night owls. Three back-to-back matches; total points, Booyahs then eliminations break ties.',
   'Solo',at(2*day),at(1*day),'solo',stdRules,'Published','MIDNYT');
  cup('demo-cup-3','demo-user-raven','Duo Destruction League','Named duos locked for check-in. Two maps on Purgatory; placement counts once per duo and both teammates\' eliminations combine.',
   'Duo',at(12*hour),at(-2*hour),'teams',stdRules,'Registration Closed','DUO12X');
  cup('demo-cup-4','demo-user-blaze','Weekend Warriors Squad Series','Live squad series on Kalahari. Match 1 standings are published; Match 2 Room ID and password have been sent to joined squads.',
   'Squad',at(-3*hour),at(-1*day),'teams',stdRules,'Ongoing','WEEKND',0,now-3*day);
  cup('demo-cup-5','demo-user-crown','Desert Storm Championship','Completed flagship squad final: three maps, audited team sheets and WWCD tie-breakers.',
   'Squad',at(-10*day),at(-12*day),'teams','Placement 12,9,8 + 2 points per elimination. Team placement once per squad; roster eliminations summed.','Completed','DSTRM1',0,now-15*day);
  cup('demo-cup-6','demo-user-raven','Monsoon Open-for-Random Duos','Archived Open-for-random duo cup: players joined without team names and were auto-paired into Duo 01–05.',
   'Duo',at(-25*day),at(-27*day),'random','Open random pairing. Placement 10,7,5,3,1 + 2 points per elimination across each auto-paired duo.','Completed','MONSUN',0,now-30*day);
  cup('demo-cup-7','demo-user-crown','Invite-Only Random Squad Scrims','Private Open-for-random squad scrims. Hidden from public listings — find it with code SCRIM42.',
   'Squad',at(4*day),at(2*day),'random','Private scrims. Share the tournament code with invited players only.','Published','SCRIM42',1);
  cup('demo-cup-8','demo-user-raven','Sunday Open Random Duos','No team name needed: up to 48 solo sign-ups are automatically paired into duos of two.',
   'Duo',at(3*day),at(2*day),'random',stdRules,'Published','RANDUO');

  const P={
   shadow:'demo-user-shadow',arjun:'demo-user-arjun',venom:'demo-user-venom',silent:'demo-user-silent',
   noor:'demo-user-noor',dynamo:'demo-user-dynamo',angel:'demo-user-angel',head:'demo-user-head',
   fury:'demo-user-blazefury',mystique:'demo-user-mystique',ghost:'demo-user-ghost',falcon:'demo-user-falcon'
  };
  const reg=(tid,uid)=>run('INSERT INTO registrations(tid,uid) VALUES(?,?)',tid,uid);
  const team=(tid,slot,name,size,roster,random=0)=>{
   const id=`demo-team-${tid}-${slot}`,captain=random?null:P[roster[0]];
   run('INSERT INTO teams(id,tid,name,captain,slot,size,random,created) VALUES(?,?,?,?,?,?,?,?)',id,tid,name,captain,slot,size,random,now-2*day);
   roster.forEach((k,i)=>{reg(tid,P[k]);run('INSERT INTO team_members(team_id,tid,uid,role,created) VALUES(?,?,?,?,?)',id,tid,P[k],!random&&i===0?'captain':'player',now-2*day+i);});
   return id;
  };

  // Jaipur Fire Cup — named squads (2 full squads registered, 10 team slots open).
  team('demo-cup-1',1,'Jaipur Phoenix',4,['shadow','arjun','silent','noor']);
  team('demo-cup-1',2,'Night Owls',4,['venom','head','mystique','ghost']);

  // Midnight Mayhem — individual Solo entries.
  for(const k of ['arjun','venom','noor','dynamo','angel','head','mystique','ghost','shadow','falcon'])reg('demo-cup-2',P[k]);

  // Duo Destruction League — named duos, check-in closed; Match 1 room sent to registered duos.
  team('demo-cup-3',1,'Phoenix Core',2,['shadow','arjun']);
  team('demo-cup-3',2,'Silent Venom',2,['venom','silent']);
  team('demo-cup-3',3,'Noor & Dynamo',2,['noor','dynamo']);
  team('demo-cup-3',4,'Angel Eyes',2,['angel','head']);

  // Weekend Warriors (Ongoing) — three squads.
  team('demo-cup-4',1,'Phoenix Four',4,['shadow','arjun','silent','noor']);
  team('demo-cup-4',2,'Dynamo Angels',4,['dynamo','angel','fury','falcon']);
  team('demo-cup-4',3,'Mystic Ghosts',4,['mystique','ghost','head','venom']);

  // Desert Storm (Completed) — three squads across three matches.
  team('demo-cup-5',1,'Phoenix Champions',4,['shadow','arjun','silent','noor']);
  team('demo-cup-5',2,'Venom Headshots',4,['venom','head','mystique','ghost']);
  team('demo-cup-5',3,'Dynamo Fury',4,['dynamo','angel','fury','falcon']);

  // Monsoon Open-for-random Duos (Completed) — auto-paired groups without custom team names.
  team('demo-cup-6',1,'Duo 01',2,['venom','head'],1);
  team('demo-cup-6',2,'Duo 02',2,['mystique','silent'],1);
  team('demo-cup-6',3,'Duo 03',2,['ghost','dynamo'],1);
  team('demo-cup-6',4,'Duo 04',2,['angel','fury'],1);
  team('demo-cup-6',5,'Duo 05',2,['noor','arjun'],1);

  // Private scrims + public random duo lobby (auto-grouped, no custom team names).
  team('demo-cup-7',1,'Squad 01',4,['venom','head','mystique'],1);
  team('demo-cup-8',1,'Duo 01',2,['shadow','arjun'],1);
  team('demo-cup-8',2,'Duo 02',2,['dynamo','angel'],1);
  team('demo-cup-8',3,'Duo 03',2,['falcon'],1);

  // Matches, host-sent rooms and official sheets.
  const match=(id,tid,title,starts,kp,placement,room=null)=>{
   run('INSERT INTO matches(id,tid,title,starts,room,kill_points,placement) VALUES(?,?,?,?,?,?,?)',id,tid,title,starts,'',kp,JSON.stringify(placement));
   if(room)run('INSERT INTO match_rooms(mid,tid,room_id,room_pass,note,sent,sent_at,status,updated) VALUES(?,?,?,?,?,?,?,?,?)',
    id,tid,room.id||'',room.pass||'',room.note||'',room.sent?1:0,room.sent?now-30*min:null,room.state||'scheduled',now-30*min);
  };
  const soloResult=(mid,uid,pos,kills,submitter)=>{
   const m=get('SELECT placement,kill_points FROM matches WHERE id=?',mid);
   const score=(JSON.parse(m.placement)[pos-1]||0)+kills*m.kill_points;
   run('INSERT INTO results(mid,uid,position,kills,score,submitted,submitter) VALUES(?,?,?,?,?,?,?)',mid,uid,pos,kills,score,now,submitter);
  };
  const teamSheet=(mid,tid,slot,pos,killList,submitter)=>{
   const m=get('SELECT placement,kill_points FROM matches WHERE id=?',mid);
   const place=JSON.parse(m.placement)[pos-1]||0,kills=killList.reduce((a,b)=>a+b,0);
   run('INSERT INTO team_results(mid,tid,team_id,position,place_pts,kills,score,submitted,submitter) VALUES(?,?,?,?,?,?,?,?,?)',
    mid,tid,`demo-team-${tid}-${slot}`,pos,place,kills,place+kills*m.kill_points,now,submitter);
   const members=db.prepare('SELECT uid FROM team_members WHERE team_id=? ORDER BY created').all(`demo-team-${tid}-${slot}`);
   members.forEach((r,i)=>run('INSERT INTO results(mid,uid,position,kills,score,submitted,submitter) VALUES(?,?,NULL,?,?,?,?)',mid,r.uid,killList[i]||0,(killList[i]||0)*m.kill_points,now,submitter));
  };

  match('demo-match-1','demo-cup-4','Weekend Warriors — Match 1',at(-2*hour),2,[12,9,8],{state:'finished',note:'Kalahari · Match 1 complete'});
  teamSheet('demo-match-1','demo-cup-4',1,1,[2,2,1,1],'demo-user-blaze'); // 12 + 6*2 = 24
  teamSheet('demo-match-1','demo-cup-4',2,2,[2,1,1,0],'demo-user-blaze'); // 9 + 4*2 = 17
  teamSheet('demo-match-1','demo-cup-4',3,3,[1,1,1,0],'demo-user-blaze'); // 8 + 3*2 = 14
  match('demo-match-2','demo-cup-4','Weekend Warriors — Match 2',at(90*min),2,[12,9,8],
   {id:'784512',pass:'BZX-WW2',note:'Kalahari · custom lobby opens 15 min early',sent:true,state:'scheduled'});

  match('demo-match-8','demo-cup-3','Duo Destruction — Match 1',at(12*hour),1,[12,9,8,7],
   {id:'552190',pass:'DUO-PURG',note:'Purgatory · captains check in at T-15m',sent:true,state:'scheduled'});

  match('demo-match-3','demo-cup-5','Desert Storm — Match 1',at(-10*day),2,[12,9,8],{state:'finished',note:'Bermuda'});
  match('demo-match-4','demo-cup-5','Desert Storm — Match 2',at(-10*day+2*hour),2,[12,9,8],{state:'finished',note:'Purgatory'});
  match('demo-match-5','demo-cup-5','Desert Storm — Grand Final',at(-9*day),3,[12,9,8],{state:'finished',note:'Kalahari'});
  teamSheet('demo-match-3','demo-cup-5',1,1,[2,2,1,1],'demo-user-crown');
  teamSheet('demo-match-3','demo-cup-5',2,2,[2,1,1,1],'demo-user-crown');
  teamSheet('demo-match-3','demo-cup-5',3,3,[1,1,0,0],'demo-user-crown');
  teamSheet('demo-match-4','demo-cup-5',2,1,[3,2,1,1],'demo-user-crown');
  teamSheet('demo-match-4','demo-cup-5',1,2,[2,1,1,1],'demo-user-crown');
  teamSheet('demo-match-4','demo-cup-5',3,3,[1,1,1,0],'demo-user-crown');
  teamSheet('demo-match-5','demo-cup-5',1,1,[3,2,2,1],'demo-user-crown');
  teamSheet('demo-match-5','demo-cup-5',3,2,[2,1,1,1],'demo-user-crown');
  teamSheet('demo-match-5','demo-cup-5',2,3,[2,1,1,0],'demo-user-crown');

  match('demo-match-6','demo-cup-6','Monsoon Random Duos — Match 1',at(-25*day),2,[10,7,5,3,1],{state:'finished',note:'Bermuda'});
  match('demo-match-7','demo-cup-6','Monsoon Random Duos — Match 2',at(-25*day+90*min),2,[10,7,5,3,1],{state:'finished',note:'Bermuda'});
  teamSheet('demo-match-6','demo-cup-6',1,1,[3,2],'demo-user-raven');
  teamSheet('demo-match-6','demo-cup-6',2,2,[2,1],'demo-user-raven');
  teamSheet('demo-match-6','demo-cup-6',3,3,[1,1],'demo-user-raven');
  teamSheet('demo-match-6','demo-cup-6',4,4,[1,0],'demo-user-raven');
  teamSheet('demo-match-6','demo-cup-6',5,5,[0,0],'demo-user-raven');
  teamSheet('demo-match-7','demo-cup-6',2,1,[4,2],'demo-user-raven');
  teamSheet('demo-match-7','demo-cup-6',1,2,[3,3],'demo-user-raven');
  teamSheet('demo-match-7','demo-cup-6',4,3,[1,1],'demo-user-raven');
  teamSheet('demo-match-7','demo-cup-6',3,4,[1,0],'demo-user-raven');
  teamSheet('demo-match-7','demo-cup-6',5,5,[0,0],'demo-user-raven');

  // Squads + members (one owned squad per captain).
  const squad=(id,owner,name,description,language,mode,capacity,recruiting)=>run('INSERT INTO squads(id,owner,name,description,language,mode,capacity,recruiting,looking_for,play_time) VALUES(?,?,?,?,?,?,?,?,?,?)',id,owner,name,description,language,mode,capacity,recruiting,name==='Jaipur Phoenix'?'Support':name==='CrownReign Academy'?'IGL':'Flex',mode==='Duo'?'Fri / Sun · 21:00 IST':'Mon–Thu · 20:30 IST');
  const member=(sid,uid,status='member',invited=0)=>run('INSERT INTO members(sid,uid,status,invited) VALUES(?,?,?,?)',sid,uid,status,invited);
  squad('demo-squad-1','demo-user-shadow','Jaipur Phoenix','Conqueror-grind squad from Jaipur. We scrim four nights a week and play every community cup. Looking for a disciplined fifth (substitute / scrim rotation).','Hindi / English','Squad',6,1);
  member('demo-squad-1','demo-user-shadow');member('demo-squad-1','demo-user-arjun');member('demo-squad-1','demo-user-silent');member('demo-squad-1','demo-user-noor');
  squad('demo-squad-2','demo-user-venom','CrownReign Academy','Academy roster for rising duos. Coaching, VOD reviews and a real shot at competitive brackets.','English','Duo',6,1);
  member('demo-squad-2','demo-user-venom');member('demo-squad-2','demo-user-head');
  squad('demo-squad-3','demo-user-dynamo','Midnight Ops','Late-night squad for players who perform best when the lobby sleeps. Aggressive, loud, unstoppable.','Hindi','Squad',8,1);
  member('demo-squad-3','demo-user-dynamo');member('demo-squad-3','demo-user-ghost');member('demo-squad-3','demo-user-mystique');
  squad('demo-squad-4','demo-user-falcon','Falcon Tactics','Closed four-stack focused on zone rotations and utility timing.','English / Hindi','Squad',4,0);
  member('demo-squad-4','demo-user-falcon');

  run("UPDATE users SET lft=1 WHERE id IN ('demo-user-angel','demo-user-blazefury')");
  member('demo-squad-2','demo-user-angel','pending',1);

  // Community posts.
  const post=(id,uid,body,ago)=>run('INSERT INTO posts VALUES(?,?,?,0,?)',id,uid,body,at(-ago));
  post('demo-post-1','demo-user-shadow','Desert Storm Grand Final went down to rotations — placement once per squad plus our 8 eliminations sealed it. Phoenix rising 🏆',18*min);
  post('demo-post-2','demo-user-arjun','Midnight Mayhem Solo Blitz is open for 48 players. Joined from my dashboard — room ID and password show up there once CrownReign sends them.',2*hour);
  post('demo-post-3','demo-user-angel','No duo partner for Sunday? Raven Cup\'s Open-for-random lobby pairs 48 individual sign-ups automatically — no team name needed.',5*hour);
  post('demo-post-4','demo-user-venom','CrownReign Academy has one Duo invite out on SquadLink. Check the free agents board if you want serious scrims.',9*hour);
  post('demo-post-5','demo-user-falcon','Weekend Warriors Match 2 credentials are already in my joined tournaments panel. Clean flow.',26*hour);
  post('demo-post-6','demo-user-mystique','VOD notes from Desert Storm: WWCD breaks ties before eliminations, so late-circle discipline beat hot-dropping over three maps.',2*day);

  db.exec('COMMIT');
 }catch(err){db.exec('ROLLBACK');throw err;}

 console.log('Demo content seeded:');
 console.log(`  ${get('SELECT count(*) n FROM users').n} users · ${get('SELECT count(*) n FROM tournaments').n} tournaments · ${get('SELECT count(*) n FROM teams').n} teams · ${get('SELECT count(*) n FROM matches').n} matches · ${get('SELECT count(*) n FROM team_results').n} team results`);
 console.log(`  ${get('SELECT count(*) n FROM squads').n} squads · ${get('SELECT count(*) n FROM posts').n} posts · ${get("SELECT count(*) n FROM organizer_requests WHERE status='pending'").n} pending organizer request`);
 console.log('Demo login: any demo email above with password "blaze-demo-2026"');
 console.log('  Platform admin: owner@example.demo · Approved host: ops@blazeesports.demo · Joined player: shadow@example.demo / arjun@example.demo');
 db.close();
}

seed().catch(e=>{console.error(e);process.exit(1);});
