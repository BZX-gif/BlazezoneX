/* BlazeZoneX — demo content seeder for previews and staging.
   Loads clearly fictional sample users, tournaments, squads and posts into the
   local SQLite database so the product can be reviewed with realistic content.
   Usage: npm run seed:demo   (safe to re-run; demo rows are replaced, real data untouched) */
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {randomBytes,scrypt} from 'node:crypto';
import {promisify} from 'node:util';

const derive=promisify(scrypt);
const db=new DatabaseSync(process.env.DB_PATH||'blazezonex.sqlite');
db.exec('PRAGMA journal_mode=WAL;');
db.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));

const now=Date.now(),day=86400000,hour=3600000,min=60000;
const at=(ms)=>now+ms;

const run=(sql,...p)=>db.prepare(sql).run(...p);
const get=(sql,...p)=>db.prepare(sql).get(...p);

async function seed(){
 const salt=randomBytes(16).toString('hex');
 const digest=(await derive('blaze-demo-2026',salt,64)).toString('hex');
 const password=`${salt}:${digest}`;

 // wipe previous demo rows (children first; safe for real data — only demo-* rows are touched)
 run("DELETE FROM results WHERE mid LIKE 'demo-%' OR uid LIKE 'demo-%'");
 run("DELETE FROM matches WHERE id LIKE 'demo-%' OR tid LIKE 'demo-%'");
 run("DELETE FROM registrations WHERE tid LIKE 'demo-%' OR uid LIKE 'demo-%'");
 run("DELETE FROM members WHERE sid LIKE 'demo-%' OR uid LIKE 'demo-%'");
 run("DELETE FROM posts WHERE id LIKE 'demo-%' OR uid LIKE 'demo-%'");
 run("DELETE FROM squads WHERE id LIKE 'demo-%' OR owner LIKE 'demo-%'");
 run("DELETE FROM tournaments WHERE id LIKE 'demo-%' OR owner LIKE 'demo-%'");
 run("DELETE FROM sessions WHERE uid LIKE 'demo-%'");
 run("DELETE FROM users WHERE id LIKE 'demo-%'");

 const users=[
  ['demo-user-blaze','ops@blazeesports.demo','Blaze Esports India','blazeesports','organizer','Official demo organizer profile. Hosting free Fire cups across Rajasthan.'],
  ['demo-user-crown','ops@crownreign.demo','CrownReign Gaming','crownreign','organizer','Competitive Free Fire organization. Weekly community cups and academy scrims.'],
  ['demo-user-raven','ops@ravencup.demo','Raven Cup Series','ravencup','organizer','Independent tournament series. Fair play, audited results, open slots.'],
  ['demo-user-shadow','shadow@example.demo','Aarti Sharma','shadowqueen','player','IGL · Jaipur Phoenix · Conqueror every season since 4.'],
  ['demo-user-arjun','arjun@example.demo','Arjun Mehta','arjunff','player','Entry fragger. Grim Reaper main. Looking for duo partners.'],
  ['demo-user-venom','venom@example.demo','Rohit Verma','venomstrike','player','Sniper specialist with a habit of impossible clutches.'],
  ['demo-user-silent','silent@example.demo','Kabir Singh','silentops','player','Support player. Shot-caller. Never tilts.'],
  ['demo-user-noor','noor@example.demo','Noor Khan','noorff','player','Free Fire esports hopeful from Jaipur. DM for scrims.'],
  ['demo-user-dynamo','dynamo@example.demo','Vikram Rao','dynamoboy','player','Aggressive rusher. 3.2 K/D in ranked.'],
  ['demo-user-angel','angel@example.demo','Priya Nair','angelshot','player','Marksman · streamer · community mentor.'],
  ['demo-user-head','head@example.demo','Imran Qureshi','headhunter','player','One-tap specialist. Calm under pressure.'],
  ['demo-user-blazefury','fury@example.demo','Sanjay Joshi','blazefury','player','Shotgun rusher and proud squad captain.'],
  ['demo-user-mystique','mystique@example.demo','Tanvi Rao','mystique','player','Strategist and analyst. VOD reviewer.'],
  ['demo-user-ghost','ghost@example.demo','Aditya Bose','ghostop','player','Lurker. Info gatherer. Objective player.']
 ];
 for(const [id,email,name,handle,role,bio] of users)
  run('INSERT INTO users(id,email,password,name,handle,role,bio) VALUES(?,?,?,?,?,?,?)',id,email,password,name,handle,role,bio);

 // creator + recruitment profile details (UID, YouTube channel, Instagram, in-game role)
 const creator=(id,ff,yt,ig,role1='')=>run('UPDATE users SET ff_uid=?,youtube=?,instagram=?,game_role=? WHERE id=?',ff,yt,ig,role1,id);
 creator('demo-user-blaze','5550001112','https://www.youtube.com/@BlazeEsportsIndia','blazeesports.in');
 creator('demo-user-crown','6660002223','https://www.youtube.com/@CrownReignGaming','crownreign.gg');
 creator('demo-user-raven','7770003334','https://www.youtube.com/@RavenCupSeries','ravencup.series');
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

 const cup=(id,owner,title,description,mode,starts,deadline,capacity,rules,status,code,priv=0)=>run(
  'INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,status,created,code,private) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
  id,owner,title,description,mode,starts,deadline,capacity,rules,status,now,code,priv);

 cup('demo-cup-1','demo-user-blaze','Jaipur Fire Cup — Season 01','The flagship community cup of Jaipur. Four squad matches on Bermuda, points across the series decide the champion. Free entry, open slots, streamed finals.',
  'Squad',at(6*day),at(4*day),24,'Standard competitive rules. No emulators. No teaming. Check-in opens 30 minutes before match one. Room credentials are shared with registered players only.','Published','FIRE01');
 cup('demo-cup-2','demo-user-crown','Midnight Mayhem Solo Blitz','Fast-paced solo event for night owls. Three back-to-back matches, one life of pressure, total score takes the crown.',
  'Solo',at(2*day),at(1*day),16,'Solo only. One account per player. Placement points per published table. Toxicity results in immediate disqualification.','Published','MIDNYT');
 cup('demo-cup-3','demo-user-raven','Duo Destruction League','The tightest duo bracket around. Twelve teams, closed lobby, best two matches out of three.',
  'Duo',at(12*hour),at(-2*hour),12,'Duo teams locked at registration. Roster changes are not allowed after the deadline.','Registration Closed','DUO12X');
 cup('demo-cup-4','demo-user-blaze','Weekend Warriors Cup','A relaxed weekend squad event with live results. Perfect first tournament for new rosters.',
  'Squad',at(-3*hour),at(-1*day),16,'Squad matches on Kalahari. Results are submitted by organizers after each match and visible on the leaderboard.','Ongoing','WEEKND');
 cup('demo-cup-5','demo-user-crown','Desert Storm Championship','The completed flagship of the season. Sixteen squads, three maps, one trophy — every result audited and archived.',
  'Squad',at(-10*day),at(-12*day),16,'Full competitive ruleset with placement points 12,9,8,7,6,5,4,3,2,1 and two points per elimination.','Completed','DSTRM1');
 cup('demo-cup-6','demo-user-raven','Monsoon Clash Invitational','An invitational duo series from the Monsoon season. Clean games, tight scores, archived standings.',
  'Duo',at(-25*day),at(-27*day),12,'Invitational rules. Organizers may correct results within 24 hours of a match.','Completed','MONSUN');

 cup('demo-cup-7','demo-user-crown','Invite-Only Scrim Series','A private scrim series for invited rosters only. Hidden from public listings — players find it with its code.','Squad',at(4*day),at(2*day),12,'Private scrims. Share the tournament code with invited captains only.','Published','SCRIM42',1);

 // registrations
 const regs=[
  ['demo-cup-1',['demo-user-shadow','demo-user-arjun','demo-user-venom','demo-user-silent','demo-user-noor','demo-user-dynamo','demo-user-angel','demo-user-head','demo-user-blazefury','demo-user-mystique','demo-user-ghost']],
  ['demo-cup-2',['demo-user-arjun','demo-user-venom','demo-user-noor','demo-user-dynamo','demo-user-angel','demo-user-head','demo-user-mystique','demo-user-ghost','demo-user-shadow']],
  ['demo-cup-3',['demo-user-shadow','demo-user-arjun','demo-user-venom','demo-user-silent','demo-user-noor','demo-user-dynamo','demo-user-angel','demo-user-head','demo-user-blazefury','demo-user-mystique','demo-user-ghost','demo-user-blaze']],
  ['demo-cup-4',['demo-user-shadow','demo-user-arjun','demo-user-silent','demo-user-noor','demo-user-dynamo','demo-user-blazefury','demo-user-angel','demo-user-ghost']],
  ['demo-cup-5',['demo-user-shadow','demo-user-arjun','demo-user-venom','demo-user-silent','demo-user-noor','demo-user-dynamo','demo-user-angel','demo-user-head','demo-user-blazefury','demo-user-mystique','demo-user-ghost','demo-user-blaze']],
  ['demo-cup-6',['demo-user-venom','demo-user-silent','demo-user-head','demo-user-mystique','demo-user-ghost','demo-user-dynamo','demo-user-angel','demo-user-blazefury','demo-user-noor','demo-user-arjun']],
  ['demo-cup-7',['demo-user-venom','demo-user-head','demo-user-mystique']]
 ];
 for(const [tid,list] of regs)for(const uid of list)run('INSERT INTO registrations VALUES(?,?)',tid,uid);

 // matches + results
 const match=(id,tid,title,starts,room,kp,placement)=>run('INSERT INTO matches VALUES(?,?,?,?,?,?,?)',id,tid,title,starts,room,kp,JSON.stringify(placement));
 const result=(mid,uid,pos,kills,submitter)=>{
  const m=get('SELECT placement,kill_points FROM matches WHERE id=?',mid);
  const score=(JSON.parse(m.placement)[pos-1]||0)+kills*m.kill_points;
  run('INSERT INTO results VALUES(?,?,?,?,?,?,?)',mid,uid,pos,kills,score,now,submitter);
 };
 match('demo-match-1','demo-cup-4','Weekend Warriors — Match 1',at(-2*hour),'Room ID shared with registered players in the squad chat.',2,[12,9,8,7,6,5,4,3]);
 match('demo-match-2','demo-cup-4','Weekend Warriors — Match 2',at(2*hour),'Room ID shared with registered players in the squad chat.',2,[12,9,8,7,6,5,4,3]);
 result('demo-match-1','demo-user-shadow',1,5,'demo-user-blaze');
 result('demo-match-1','demo-user-arjun',2,4,'demo-user-blaze');
 result('demo-match-1','demo-user-silent',3,3,'demo-user-blaze');
 result('demo-match-1','demo-user-noor',4,2,'demo-user-blaze');
 result('demo-match-1','demo-user-dynamo',5,3,'demo-user-blaze');
 result('demo-match-1','demo-user-blazefury',6,1,'demo-user-blaze');

 match('demo-match-3','demo-cup-5','Desert Storm — Match 1',at(-10*day),'Room credentials were shared with registered captains.',2,[12,9,8,7,6,5,4,3,2,1]);
 match('demo-match-4','demo-cup-5','Desert Storm — Match 2',at(-10*day+2*hour),'Room credentials were shared with registered captains.',2,[12,9,8,7,6,5,4,3,2,1]);
 match('demo-match-5','demo-cup-5','Desert Storm — Grand Final',at(-9*day),'Room credentials were shared with registered captains.',3,[12,9,8,7,6,5,4,3,2,1]);
 const d5=[['demo-user-shadow',1,6],['demo-user-venom',2,5],['demo-user-arjun',3,4],['demo-user-head',4,4],['demo-user-silent',5,3],['demo-user-noor',6,3],['demo-user-mystique',7,2],['demo-user-dynamo',8,2],['demo-user-angel',9,1],['demo-user-blazefury',10,1]];
 for(const [uid,pos,kills] of d5)result('demo-match-3',uid,pos,kills,'demo-user-crown');
 const d6=[['demo-user-venom',1,7],['demo-user-shadow',2,5],['demo-user-head',3,5],['demo-user-arjun',4,3],['demo-user-mystique',5,3],['demo-user-noor',6,2],['demo-user-silent',7,2],['demo-user-angel',8,2],['demo-user-dynamo',9,1],['demo-user-blazefury',10,0]];
 for(const [uid,pos,kills] of d6)result('demo-match-4',uid,pos,kills,'demo-user-crown');
 const d7=[['demo-user-shadow',1,8],['demo-user-arjun',2,6],['demo-user-venom',3,5],['demo-user-silent',4,4],['demo-user-head',5,3],['demo-user-mystique',6,3],['demo-user-noor',7,2],['demo-user-dynamo',8,1],['demo-user-angel',9,1],['demo-user-blazefury',10,0]];
 for(const [uid,pos,kills] of d7)result('demo-match-5',uid,pos,kills,'demo-user-crown');

 match('demo-match-6','demo-cup-6','Monsoon Clash — Match 1',at(-25*day),'Room credentials were shared with registered captains.',2,[10,7,5,3,1]);
 match('demo-match-7','demo-cup-6','Monsoon Clash — Match 2',at(-25*day+90*min),'Room credentials were shared with registered captains.',2,[10,7,5,3,1]);
 const d8=[['demo-user-head',1,5],['demo-user-venom',2,4],['demo-user-mystique',3,3],['demo-user-ghost',4,2],['demo-user-silent',5,1]];
 for(const [uid,pos,kills] of d8)result('demo-match-6',uid,pos,kills,'demo-user-raven');
 const d9=[['demo-user-venom',1,6],['demo-user-mystique',2,4],['demo-user-head',3,3],['demo-user-silent',4,2],['demo-user-ghost',5,1]];
 for(const [uid,pos,kills] of d9)result('demo-match-7',uid,pos,kills,'demo-user-raven');

 // squads + members
 const squad=(id,owner,name,description,language,mode,capacity,recruiting)=>run('INSERT INTO squads VALUES(?,?,?,?,?,?,?,?)',id,owner,name,description,language,mode,capacity,recruiting);
 const member=(sid,uid,status='member',invited=0)=>run('INSERT INTO members(sid,uid,status,invited) VALUES(?,?,?,?)',sid,uid,status,invited);
 squad('demo-squad-1','demo-user-shadow','Jaipur Phoenix','Conqueror-grind squad from Jaipur. We scrim four nights a week and play every community cup. Looking for a disciplined fifth.','Hindi / English','Squad',6,1);
 member('demo-squad-1','demo-user-shadow');member('demo-squad-1','demo-user-arjun');member('demo-squad-1','demo-user-silent');member('demo-squad-1','demo-user-noor');
 squad('demo-squad-2','demo-user-venom','CrownReign Academy','Academy roster for rising duos. Coaching, VOD reviews and a real shot at competitive brackets.','English','Duo',6,1);
 member('demo-squad-2','demo-user-venom');member('demo-squad-2','demo-user-head');
 squad('demo-squad-3','demo-user-dynamo','Midnight Ops','Late-night squad for players who perform best when the lobby sleeps. Aggressive, loud, unstoppable.','Hindi','Squad',8,1);
 member('demo-squad-3','demo-user-dynamo');member('demo-squad-3','demo-user-ghost');member('demo-squad-3','demo-user-mystique');
 squad('demo-squad-4','demo-user-head','Raven Elite','Closed roster of tournament winners. No open slots — respect the grind.','English','Squad',6,0);
 member('demo-squad-4','demo-user-head');member('demo-squad-4','demo-user-venom');member('demo-squad-4','demo-user-mystique');member('demo-squad-4','demo-user-silent');member('demo-squad-4','demo-user-shadow');member('demo-squad-4','demo-user-arjun');

 // free agents + a live squad invite (see SquadLink recruiting board)
 run("UPDATE users SET lft=1 WHERE id IN ('demo-user-angel','demo-user-blazefury')");
 member('demo-squad-2','demo-user-dynamo','pending',1);

 // community posts
 const post=(id,uid,body,ago)=>run('INSERT INTO posts VALUES(?,?,?,0,?)',id,uid,body,at(-ago));
 post('demo-post-1','demo-user-shadow','That Grand Final last match was unreal — three squads alive in the last circle and we still pulled it off. Phoenix rising 🏆',18*min);
 post('demo-post-2','demo-user-arjun','Midnight Mayhem registration is open. Solo grinders, this one is for us. Who is queuing up?',2*hour);
 post('demo-post-3','demo-user-angel','Reminder to new players: check the room instructions page before every match. Half the no-shows are just people missing the credentials.',5*hour);
 post('demo-post-4','demo-user-venom','CrownReign Academy is looking for one duo that wants to take scrims seriously. Send a request through SquadLink.',9*hour);
 post('demo-post-5','demo-user-noor','First tournament ever and I finished top 5. This platform makes it so easy to just start playing.',26*hour);
 post('demo-post-6','demo-user-mystique','Published a full VOD breakdown of the Desert Storm Grand Final on my profile. Placement points won that series, not kills. Study the rotations!',2*day);

 console.log('Demo content seeded:');
 console.log(`  ${get('SELECT count(*) n FROM users').n} users · ${get('SELECT count(*) n FROM tournaments').n} tournaments · ${get('SELECT count(*) n FROM matches').n} matches · ${get('SELECT count(*) n FROM results').n} results`);
 console.log(`  ${get('SELECT count(*) n FROM squads').n} squads · ${get('SELECT count(*) n FROM posts').n} posts`);
 console.log('Demo login: any demo email above with password "blaze-demo-2026"');
 db.close();
}

seed().catch(e=>{console.error(e);process.exit(1);});
