import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {migrateSqlite} from '../lib/sqlite-migrate.mjs';
import {createApp} from '../server.mjs';
import {formatInfo,istDayWindow,buildLeaderboard,matchPlacement,placementPoints,DEFAULT_PLACEMENT,MAX_MATCHES,isRegistrationOpen,isTournamentVisible,normalizeMapName,normalizeMatchCount,normalizeMatchMaps,plannedMatchLimit,plannedMatchMap,tournamentMatchMaps,validateTournamentSchedule} from '../lib/competition.mjs';

const PASS_HASH=`${'0'.repeat(32)}:${'0'.repeat(128)}`;
const future=m=>new Date(Date.now()+19800000+m*60000).toISOString().slice(0,16);
const past=m=>new Date(Date.now()+19800000-m*60000).toISOString().slice(0,16);
const baseDraft={title:'Arena Cup',description:'Official custom lobby',rules:'Play fair',reg_start:past(1),starts:future(120),deadline:future(60),match_count:3,map_name:'Kalahari'};

async function boot(t,options={}){
 const {server,db}=createApp(':memory:','',{adminEmail:'owner@example.org',...options});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();db.close();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const req=(path,data,cookie='')=>fetch(origin+path,{redirect:'manual',...(data?{method:'POST',body:new URLSearchParams(data)}:{}),headers:{origin,cookie}});
 const status=async(path,code,data,cookie)=>{const r=await req(path,data,cookie);assert.equal(r.status,code,`${path}: expected ${code}, got ${r.status} ${r.status===code?'':(await r.clone().text()).match(/<p class="lede">([^<]*)<\/p><a class="button/)?.[1]||''}`);return r;};
 const html=async(path,cookie='')=>await (await status(path,200,null,cookie)).text();
 const signup=async(handle,role='player',extra={})=>{
  const r=await status('/signup',303,{handle,role,name:handle,email:`${handle}@example.org`,password:'a proper test password',...(role==='organizer'?{org_name:`${handle} Official`}:{}),...extra});
  return r.headers.get('set-cookie').split(';')[0];
 };
 // Bulk roster accounts without consuming the per-IP auth endpoint limiter.
 const directUser=(handle,role='player')=>{
  const uid=randomUUID(),token=createHash('sha256').update(`tok:${handle}`).digest('hex');
  db.prepare('INSERT INTO users(id,email,password,name,handle,role) VALUES(?,?,?,?,?,?)').run(uid,`${handle}@example.org`,PASS_HASH,handle,handle,role);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),uid,Date.now()+3600000);
  return {uid,cookie:`bzx=${token}`,handle};
 };
 const uid=h=>db.prepare('SELECT id FROM users WHERE handle=?').get(h).id;
 const count=(sql,...args)=>Number(db.prepare(sql).get(...args).n)||0;
 const approve=h=>db.prepare("UPDATE users SET org_status='approved' WHERE handle=?").run(h);
 const backdateCreated=tid=>db.prepare('UPDATE tournaments SET created=? WHERE id=?').run(Date.now()-2*86400000,tid);
 const createCup=async(cookie,overrides={})=>{
  const r=await status('/tournaments',303,{...baseDraft,...overrides},cookie);
  const path=r.headers.get('location').split('?')[0],tid=path.split('/').pop();
  return {path,tid};
 };
 return {db,req,status,html,signup,directUser,uid,count,approve,backdateCreated,createCup};
}

test('format rules, IST daily window and leaderboard tie-breakers',()=>{
 assert.equal(formatInfo({mode:'Solo',entry_type:'teams',capacity:48}).capacity,48);
 assert.equal(formatInfo({mode:'Solo',entry_type:'solo',capacity:48}).entryType,'solo');
 const duo=formatInfo({mode:'Duo',entry_type:'teams',capacity:24});
 assert.deepEqual([duo.capacity,duo.maxTeams,duo.maxPlayers,duo.teamSize],[24,24,48,2]);
 const squad=formatInfo({mode:'Squad',entry_type:'teams',capacity:12});
 assert.deepEqual([squad.capacity,squad.maxTeams,squad.maxPlayers,squad.teamSize],[12,12,48,4]);
 for(const mode of ['Duo','Squad']){
  const rnd=formatInfo({mode,entry_type:'random',capacity:48});
  assert.equal(rnd.capacity,48);assert.equal(rnd.maxPlayers,48);assert.ok(rnd.isRandom);
 }
 assert.equal(formatInfo({mode:'Squad',entry_type:'teams',capacity:2}).capacity,2); // legacy smaller lobby
 assert.equal(formatInfo({mode:'Duo',entry_type:'teams',capacity:48}).capacity,24); // forged larger cap clamped
 // Schedule plan helpers: maps (incl. common spellings), match counts, visibility window.
 assert.equal(normalizeMapName('Bermuda'),'Bermuda');assert.equal(normalizeMapName('barmuda'),'Bermuda');
 assert.equal(normalizeMapName('Purgatory'),'Purgatory');assert.equal(normalizeMapName('Kalhari'),'Kalahari');
 assert.equal(normalizeMapName('NexTerra'),'Nexterra');assert.equal(normalizeMapName('Atlantis'),null);
 assert.equal(normalizeMatchCount('1'),1);assert.equal(normalizeMatchCount('2'),2);assert.equal(normalizeMatchCount('6'),6);
 assert.equal(normalizeMatchCount('0'),null);assert.equal(normalizeMatchCount('7'),null);assert.equal(normalizeMatchCount('many'),null);
 assert.equal(plannedMatchLimit({match_count:4}),4);assert.equal(plannedMatchLimit({match_count:1}),1);assert.equal(plannedMatchLimit({match_count:0}),MAX_MATCHES);
 // Per-match map plan: one map per planned match, aliases canonicalised.
 assert.deepEqual(normalizeMatchMaps(['Bermuda','kalhari','Purgatory'],3,'Nexterra'),['Bermuda','Kalahari','Purgatory']);
 assert.deepEqual(normalizeMatchMaps('["Bermuda","Nexterra"]',3,'Kalahari'),['Bermuda','Nexterra','Kalahari'],'missing entries fall back');
 assert.equal(normalizeMatchMaps(['Bermuda','Atlantis'],2,''),null);
 assert.deepEqual(tournamentMatchMaps({match_count:3,map_name:'Bermuda',match_maps:'["Bermuda","Kalahari","Purgatory"]'}),['Bermuda','Kalahari','Purgatory']);
 assert.deepEqual(tournamentMatchMaps({match_count:2,map_name:'Nexterra',match_maps:''}),['Nexterra','Nexterra'],'legacy single map fills the plan');
 assert.deepEqual(tournamentMatchMaps({match_count:0,map_name:'Purgatory'}),['Purgatory']);
 assert.equal(plannedMatchMap({match_count:3,map_name:'Bermuda',match_maps:'["Bermuda","Kalahari","Purgatory"]'},2),'Kalahari');
 assert.equal(plannedMatchMap({match_count:1,map_name:'Nexterra'},1),'Nexterra');
 assert.equal(validateTournamentSchedule({regStarts:10,deadline:20,starts:30}),'');
 assert.match(validateTournamentSchedule({regStarts:20,deadline:10,starts:30}),/Registration start/);
 const sched={status:'Published',reg_starts:100,deadline:200,starts:300};
 assert.equal(isTournamentVisible(sched,50),false,'hidden before registration start');
 assert.equal(isRegistrationOpen(sched,50),false);
 assert.equal(isTournamentVisible(sched,150),true);assert.equal(isRegistrationOpen(sched,150),true);
 assert.equal(isTournamentVisible(sched,250),true);assert.equal(isRegistrationOpen(sched,250),false,'closed at registration end');
 assert.deepEqual(matchPlacement({placement:'[20,5,0]'}),[20,5,0]);
 assert.deepEqual(matchPlacement({placement:[15,10]}),[15,10]);
 assert.deepEqual(matchPlacement({placement:'15, 10, 5'}),[15,10,5]);
 assert.equal(placementPoints({placement:JSON.stringify([20,5,0])},3),0);
 assert.deepEqual(matchPlacement({placement:'[9999]'}),DEFAULT_PLACEMENT);
 assert.deepEqual(matchPlacement({placement:'not json['}),DEFAULT_PLACEMENT);

 // IST midnight is 18:30 UTC.
 const before=istDayWindow(Date.parse('2026-12-11T18:29:59Z')),after=istDayWindow(Date.parse('2026-12-11T18:30:00Z'));
 assert.equal(after.start-before.start,86400000);
 assert.equal(before.start,Date.parse('2026-12-10T18:30:00Z'));

 // Solo: total → Booyah → eliminations → placement points → handle.
 const users=[['u1','Alpha','alpha'],['u2','Bravo','bravo'],['u3','Charlie','charlie']].map(([id,name,handle])=>({id,name,handle}));
 const m={id:'m1',tid:'t1',title:'M1',starts:1,kill_points:1,placement:JSON.stringify(DEFAULT_PLACEMENT)};
 const board=buildLeaderboard({tournament:{mode:'Solo',entry_type:'solo',capacity:48},matches:[m],users,
  results:[{mid:'m1',uid:'u1',position:2,kills:3,score:12},{mid:'m1',uid:'u2',position:3,kills:4,score:12},{mid:'m1',uid:'u3',position:1,kills:0,score:12}]});
 assert.deepEqual(board.rows.map(r=>[r.handle,r.total]),[['charlie',12],['bravo',12],['alpha',12]]);

 // Duo: placement counts ONCE per team; eliminations sum across teammates.
 const teams=[{id:'tm1',tid:'t1',name:'Venom',slot:1,size:2,random:0},{id:'tm2',tid:'t1',name:'Storm',slot:2,size:2,random:0}];
 const four=[['p1','P One','p1'],['p2','P Two','p2'],['p3','P Three','p3'],['p4','P Four','p4']].map(([id,name,handle])=>({id,name,handle}));
 const members=[{team_id:'tm1',tid:'t1',uid:'p1',role:'captain'},{team_id:'tm1',tid:'t1',uid:'p2',role:'player'},{team_id:'tm2',tid:'t1',uid:'p3',role:'captain'},{team_id:'tm2',tid:'t1',uid:'p4',role:'player'}];
 const duoBoard=buildLeaderboard({tournament:{mode:'Duo',entry_type:'teams',capacity:24},matches:[m],teams,members,users:four,
  teamResults:[{mid:'m1',team_id:'tm1',position:1,place_pts:12,kills:4,score:16},{mid:'m1',team_id:'tm2',position:2,place_pts:9,kills:8,score:17}],
  results:[{mid:'m1',uid:'p1',position:null,kills:3,score:15},{mid:'m1',uid:'p2',position:null,kills:1,score:13},{mid:'m1',uid:'p3',position:null,kills:5,score:14},{mid:'m1',uid:'p4',position:null,kills:3,score:12}]});
 assert.deepEqual(duoBoard.rows.map(r=>[r.name,r.placePts,r.kills,r.total]),[['Storm',9,8,17],['Venom',12,4,16]]);
 assert.deepEqual(duoBoard.rows[1].perMatch.m1.playerKills.map(p=>p.kills),[3,1]);
});

test('organizer identity: permanent name, optional YouTube, admin-only approval and revocation',async t=>{
 const app=await boot(t);const {db,req,status,html,signup,uid}=app;
 const owner=await signup('owner','organizer',{email:'owner@example.org',org_name:'BlazeZoneX Ops'});
 const adminRow=db.prepare("SELECT role,org_name,org_status FROM users WHERE handle='owner'").get();
 assert.deepEqual({...adminRow},{role:'admin',org_name:'BlazeZoneX Ops',org_status:'approved'});

 await status('/signup',400,{handle:'noname',role:'organizer',name:'No Name',email:'noname@example.org',password:'a proper test password'});
 const host=await signup('nighthost','organizer',{org_name:'Night Owls',instagram:'nightowls.ff'}); // no YouTube
 const saved=db.prepare("SELECT org_name,org_status,youtube,instagram FROM users WHERE handle='nighthost'").get();
 assert.deepEqual({...saved},{org_name:'Night Owls',org_status:'locked',youtube:'',instagram:'nightowls.ff'});
 const gate=await html('/organizer',host);
 assert.match(gate,/Night Owls/);assert.match(gate,/can never be changed/i);assert.match(gate,/Send access request/);assert.ok(!gate.includes('action="/tournaments"'));
 await status('/tournaments',403,{...baseDraft,mode:'Solo'},host);
 await status('/profile',303,{name:'Host Contact',org_name:'Forged Name',bio:'bio'},host);
 assert.equal(db.prepare("SELECT org_name FROM users WHERE handle='nighthost'").get().org_name,'Night Owls');

 await status('/organizer/request',400,{message:'too short'},host);
 await status('/organizer/request',303,{message:'Running two free custom lobbies every weekend with audited match sheets.'},host);
 assert.equal(db.prepare("SELECT org_status FROM users WHERE handle='nighthost'").get().org_status,'pending');
 await status('/organizer/request',409,{message:'Duplicate pending request attempt with enough characters.'},host);
 assert.match(await html('/organizer',host),/Access request pending/);
 const rid=db.prepare("SELECT id FROM organizer_requests WHERE uid=? AND status='pending'").get(uid('nighthost')).id;

 const mod=app.directUser('moduser','moderator');
 assert.ok(!(await html('/admin',mod.cookie)).includes(`/admin/organizers/${rid}`));
 await status(`/admin/organizers/${rid}`,403,{decision:'approved'},mod.cookie);
 await status(`/admin/organizers/${rid}`,403,{decision:'approved'},host);
 assert.match(await html('/admin',owner),/Night Owls/);
 await status(`/admin/organizers/${rid}`,400,{decision:'rejected',review_note:''},owner);
 await status(`/admin/organizers/${rid}`,303,{decision:'rejected',review_note:'Add your Free Fire UID and match schedule.'},owner);
 assert.equal(db.prepare("SELECT org_status FROM users WHERE handle='nighthost'").get().org_status,'locked');
 assert.match(await html('/organizer',host),/Add your Free Fire UID and match schedule\./);

 await status('/organizer/request',303,{message:'UID added to profile; publishing Bermuda & Purgatory series on schedule.'},host);
 const rid2=db.prepare("SELECT id FROM organizer_requests WHERE uid=? AND status='pending'").get(uid('nighthost')).id;
 await status(`/admin/organizers/${rid2}`,303,{decision:'approved'},owner);
 assert.equal(db.prepare("SELECT org_status FROM users WHERE handle='nighthost'").get().org_status,'approved');
 const {path}=await app.createCup(host,{title:'Night Owls Solo',mode:'Solo'});
 await status(`${path}/status`,303,{status:'Published'},host);
 assert.match(await html('/tournaments'),/Night Owls/);
 assert.match(await html(path),/Night Owls/);
 assert.match(await html('/players/nighthost'),/Night Owls/);
 assert.match(await html('/tournaments?organizer=Night+Owls'),/Night Owls Solo/);

 // Revoke locks new creation without deleting existing tournaments.
 await status('/admin/organizers',303,{uid:uid('nighthost'),review_note:'Paused for review'},owner);
 assert.equal(db.prepare("SELECT org_status FROM users WHERE handle='nighthost'").get().org_status,'revoked');
 await status('/tournaments',403,{...baseDraft,mode:'Solo'},host);
 assert.match(await html('/organizer',host),/revoked by the platform admin/);
 const revokedHostView=await html(path,host);
 assert.match(revokedHostView,/Night Owls Solo/);assert.match(revokedHostView,/New tournaments and publishing are locked/);
 assert.match(await html(path),/Night Owls Solo/);

 // TEMP-GUILD-LOCK: player upgrade is admin-only while organizer setup is paused.
 const up=await signup('upgrader','player');
 await status('/upgrade',403,{org_name:'Rising Sun Esports',ff_uid:'5588991122',instagram:'risingsun'},up);
 const upRow=db.prepare("SELECT role,org_name,org_status FROM users WHERE handle='upgrader'").get();
 assert.deepEqual({...upRow},{role:'player',org_name:'',org_status:'none'});
 // The paused setup screen replaces the become-organizer form for non-admins.
 assert.match(await html('/organizer',up),/Becoming an organizer is paused/);
 await req('/logout',{},up);
});

test('official lobby capacities, named Duo/Squad rosters and Open for random grouping',async t=>{
 const app=await boot(t);const {db,req,status,html,signup,directUser,uid,count}=app;
 const host=await signup('captainorg','organizer',{org_name:'Circuit Guild'});app.approve('captainorg');

 const solo=await app.createCup(host,{title:'Solo 48',mode:'Solo',capacity:2});
 assert.deepEqual({...db.prepare('SELECT capacity,entry_type FROM tournaments WHERE id=?').get(solo.tid)},{capacity:48,entry_type:'solo'});
 const duo=await app.createCup(host,{title:'Duo 24',mode:'Duo',entry_type:'teams',capacity:48});
 assert.deepEqual({...db.prepare('SELECT capacity,entry_type FROM tournaments WHERE id=?').get(duo.tid)},{capacity:24,entry_type:'teams'});
 app.backdateCreated(solo.tid);app.backdateCreated(duo.tid);
 const squad=await app.createCup(host,{title:'Squad 12',mode:'Squad',entry_type:'teams',capacity:48});
 assert.deepEqual({...db.prepare('SELECT capacity,entry_type FROM tournaments WHERE id=?').get(squad.tid)},{capacity:12,entry_type:'teams'});
 app.backdateCreated(squad.tid);
 const duoR=await app.createCup(host,{title:'Duo Random',mode:'Duo',entry_type:'random'});
 app.backdateCreated(duoR.tid);
 const squadR=await app.createCup(host,{title:'Squad Random',mode:'Squad',entry_type:'random'});
 assert.equal(db.prepare('SELECT capacity FROM tournaments WHERE id=?').get(duoR.tid).capacity,48);
 assert.equal(db.prepare('SELECT capacity FROM tournaments WHERE id=?').get(squadR.tid).capacity,48);

 const players=Array.from({length:12},(_,i)=>directUser(`p${String(i+1).padStart(2,'0')}`));
 const orgMate=await signup('mateorg','organizer',{org_name:'Mate Org'});
 void orgMate;

 // Solo lobby full check (legacy cap 2 respected) + concurrent last-slot race.
 db.prepare('UPDATE tournaments SET capacity=2 WHERE id=?').run(solo.tid);
 await status(`${solo.path}/status`,303,{status:'Published'},host);
 const soloRace=await Promise.all([0,1,2].map(i=>req(`${solo.path}/join`,{},players[i].cookie)));
 assert.deepEqual(soloRace.map(r=>r.status).sort(),[303,303,409]);
 assert.equal(count('SELECT count(*) n FROM registrations WHERE tid=?',solo.tid),2);
 await status(`${solo.path}/status`,303,{status:'Cancelled',reason:'Rescheduled'},host);

 // Duo named teams: validation, uniqueness, slot cap and captain-only withdrawal.
 await status(`${duo.path}/status`,303,{status:'Published'},host);
 assert.match(await html(duo.path,players[2].cookie),/Register your duo/);
 await status(`${duo.path}/join`,400,{team_name:'Venom'},players[2].cookie);
 await status(`${duo.path}/join`,400,{team_name:'Venom',mate_1:'p03'},players[2].cookie); // self
 await status(`${duo.path}/join`,400,{team_name:'Venom',mate_1:'mateorg'},players[2].cookie); // organizer account
 await status(`${duo.path}/join`,400,{team_name:'Venom',mate_1:'ghost_handle'},players[2].cookie);
 await status(`${duo.path}/join`,303,{team_name:'Venom',mate_1:'@p04'},players[2].cookie);
 assert.equal(count('SELECT count(*) n FROM registrations WHERE tid=?',duo.tid),2);
 await status(`${duo.path}/join`,409,{team_name:'vEnOm',mate_1:'p06'},players[4].cookie); // case-insensitive name
 await status(`${duo.path}/join`,409,{team_name:'Storm',mate_1:'p04'},players[4].cookie); // already registered mate
 await status(`${duo.path}/leave`,403,{},players[3].cookie); // teammate cannot withdraw roster
 await status(`${duo.path}/join`,303,{team_name:'Storm',mate_1:'p06'},players[4].cookie);
 db.prepare('UPDATE tournaments SET capacity=2 WHERE id=?').run(duo.tid); // full at 2 teams
 await status(`${duo.path}/join`,409,{team_name:'Titan',mate_1:'p08'},players[6].cookie);
 const duoPage=await html(duo.path,players[6].cookie);
 assert.match(duoPage,/Lobby full/);assert.match(duoPage,/Venom/);
 await status(`${duo.path}/leave`,303,{},players[2].cookie); // captain withdraws whole Venom duo; Storm remains
 assert.equal(count('SELECT count(*) n FROM registrations WHERE tid=?',duo.tid),2);
 assert.equal(count('SELECT count(*) n FROM team_members WHERE tid=?',duo.tid),2);
 assert.deepEqual(db.prepare('SELECT name FROM teams WHERE tid=?').all(duo.tid).map(r=>r.name),['Storm']);
 await status(`${duo.path}/status`,303,{status:'Cancelled',reason:'Done testing'},host);

 // Squad named team requires 3 distinct teammates and registers all four.
 await status(`${squad.path}/status`,303,{status:'Published'},host);
 await status(`${squad.path}/join`,400,{team_name:'Phoenix',mate_1:'p02',mate_2:'p03'},players[0].cookie); // p01 already in solo cup, not this one; missing mate_3
 await status(`${squad.path}/join`,400,{team_name:'Phoenix',mate_1:'p02',mate_2:'p02',mate_3:'p04'},players[0].cookie);
 await status(`${squad.path}/join`,303,{team_name:'Phoenix',mate_1:'p02',mate_2:'p03',mate_3:'p04'},players[0].cookie);
 assert.equal(count('SELECT count(*) n FROM registrations WHERE tid=?',squad.tid),4);
 const teammateView=await html(squad.path,players[1].cookie);
 assert.match(teammateView,/You are registered/);assert.match(teammateView,/Phoenix/);assert.ok(!teammateView.includes('Withdraw team'));
 await status(`${squad.path}/leave`,303,{},players[0].cookie);
 assert.equal(count('SELECT count(*) n FROM registrations WHERE tid=?',squad.tid),0);

 // Open for random: no team name; squads auto-fill 4 then spill into next group; cap enforced.
 db.prepare('UPDATE tournaments SET capacity=5 WHERE id=?').run(squadR.tid);
 await status(`${squadR.path}/status`,303,{status:'Published'},host);
 for(let i=0;i<5;i++)await status(`${squadR.path}/join`,303,{},players[i].cookie);
 await status(`${squadR.path}/join`,409,{},players[5].cookie); // 6th blocked by 5-player cap
 const groups=db.prepare('SELECT t.slot,t.name,t.size,count(m.uid) n FROM teams t JOIN team_members m ON m.team_id=t.id WHERE t.tid=? GROUP BY t.id ORDER BY t.slot').all(squadR.tid);
 assert.deepEqual(groups.map(g=>[g.name,g.n]),[['Squad 01',4],['Squad 02',1]]);
 const rndPage=await html(squadR.path,players[4].cookie);
 assert.match(rndPage,/Squad 02/);assert.match(rndPage,/Open for random/);
 await status(`${squadR.path}/leave`,303,{},players[4].cookie);
 assert.equal(count("SELECT count(*) n FROM teams WHERE tid=? AND name='Squad 02'",squadR.tid),0); // empty auto-group removed
 await status(`${squadR.path}/join`,303,{team_name:'Ignored For Random'},players[5].cookie); // no team name required
 assert.equal(count('SELECT count(*) n FROM registrations WHERE tid=?',squadR.tid),5);
 void uid;void signup;
});

test('joined-only Room ID & password, host-only finish gate and Solo / Duo / Squad match sheets',async t=>{
 const app=await boot(t);const {db,req,status,html,directUser}=app;
 const host=directUser('host1','organizer');db.prepare("UPDATE users SET org_name='Prime Hosts',org_status='approved' WHERE handle='host1'").run();
 const outsider=directUser('outsider');
 const roster=Array.from({length:8},(_,i)=>directUser(`rp${i+1}`));

 // --- SOLO ---
 const solo=await app.createCup(host.cookie,{title:'Prime Solo',mode:'Solo'});
 await status(`${solo.path}/status`,303,{status:'Published'},host.cookie);
 const scheduleForm=await html(solo.path,host.cookie);
 assert.ok(scheduleForm.includes('value="Match 1"></label><label class="field"><span>Match start (IST)</span><input name="starts"'),'default match title must not swallow the match-start label');
 for(const p of roster.slice(0,3))await status(`${solo.path}/join`,303,{},p.cookie);
 await status(`${solo.path}/match`,303,{title:'Solo M1',starts:future(121),placement:'12,9,8',kill_points:1},host.cookie);
 const soloMid=db.prepare('SELECT id FROM matches WHERE tid=?').get(solo.tid).id;
 await status(`${solo.path}/room`,403,{match:soloMid,room_id:'112233',room_pass:'secret'},outsider.cookie);
 assert.ok(!(await html(solo.path,roster[0].cookie)).includes('112233'));
 assert.match(await html(solo.path,roster[0].cookie),/Waiting for the host/);
 await status(`${solo.path}/room`,303,{match:soloMid,room_id:'112233',room_pass:'alpha-pw',note:'Bermuda'},host.cookie);
 for(const ck of ['',outsider.cookie]){
  const page=await html(solo.path,ck);
  assert.ok(!page.includes('112233')&&!page.includes('alpha-pw'));
  assert.match(page,/visible only to joined players/);
 }
 const joinedPage=await html(solo.path,roster[0].cookie);
 assert.ok(joinedPage.includes('112233')&&joinedPage.includes('alpha-pw'));
 assert.ok(!(await html('/dashboard',outsider.cookie)).includes('alpha-pw'));
 assert.ok((await html('/dashboard',roster[0].cookie)).includes('alpha-pw'));
 await status(`${solo.path}/room`,303,{match:soloMid,room_id:'445566',room_pass:'rotated-pw'},host.cookie);
 assert.ok(!(await html(solo.path,roster[0].cookie)).includes('alpha-pw'));
 assert.ok((await html(solo.path,roster[0].cookie)).includes('rotated-pw'));

 await status(`${solo.path}/match-state`,403,{match:soloMid,state:'finished'},roster[0].cookie);
 await status(`${solo.path}/match-state`,409,{match:soloMid,state:'finished'},host.cookie); // not started yet
 await status(`${solo.path}/leaderboard`,409,{match:soloMid,[`pos_${roster[0].uid}`]:1},host.cookie); // finish gate
 db.prepare('UPDATE matches SET starts=? WHERE id=?').run(Date.now()-5000,soloMid);
 await status(`${solo.path}/match-state`,303,{match:soloMid,state:'live'},host.cookie);
 await status(`${solo.path}/match-state`,303,{match:soloMid,state:'finished'},host.cookie);
 const dup={match:soloMid,[`pos_${roster[0].uid}`]:1,[`kills_${roster[0].uid}`]:2,[`pos_${roster[1].uid}`]:1};
 await status(`${solo.path}/leaderboard`,400,dup,host.cookie);
 const soloSheet={match:soloMid,[`pos_${roster[0].uid}`]:1,[`kills_${roster[0].uid}`]:3,[`pos_${roster[1].uid}`]:2,[`kills_${roster[1].uid}`]:6,[`pos_${roster[2].uid}`]:3,[`kills_${roster[2].uid}`]:1};
 await status(`${solo.path}/leaderboard`,403,soloSheet,roster[0].cookie);
 await status(`${solo.path}/leaderboard`,303,soloSheet,host.cookie);
 const soloHostView=await html(solo.path,host.cookie);
 assert.match(soloHostView,/Tournament control room/);assert.match(soloHostView,/sheet-form solo/);assert.match(soloHostView,/Save leaderboard correction/);
 const soloBoard=await html(solo.path);
 assert.match(soloBoard,/lb-solo/);assert.ok(soloBoard.indexOf('@')!==-1);
 // r1 (15 pts + Booyah) beats r2 (15 pts, 0 Booyah); podium DOM order is #1, #2, #3.
 const soloRows=soloBoard.slice(soloBoard.lastIndexOf('lb-podium'));assert.ok(soloRows.indexOf('@rp1')<soloRows.indexOf('@rp2')&&soloRows.indexOf('@rp2')<soloRows.indexOf('@rp3'),'solo order by total then Booyah');
 assert.match(await html(`${solo.path}?match=${soloMid}`),/Single-match standings/);
 db.prepare('UPDATE tournaments SET starts=?,deadline=? WHERE id=?').run(Date.now()-10000,Date.now()-20000,solo.tid);
 await status(`${solo.path}/status`,303,{status:'Registration Closed'},host.cookie);
 await status(`${solo.path}/status`,303,{status:'Ongoing'},host.cookie);
 await status(`${solo.path}/status`,303,{status:'Completed'},host.cookie);
 assert.match(await html(solo.path),/Champion/);

 // --- DUO (placement counted once per duo) ---
 app.backdateCreated(solo.tid);
 const duo=await app.createCup(host.cookie,{title:'Prime Duos',mode:'Duo',entry_type:'teams'});
 await status(`${duo.path}/status`,303,{status:'Published'},host.cookie);
 await status(`${duo.path}/join`,303,{team_name:'Venom',mate_1:'rp2'},roster[0].cookie);
 await status(`${duo.path}/join`,303,{team_name:'Storm',mate_1:'rp4'},roster[2].cookie);
 db.prepare('UPDATE tournaments SET starts=?,deadline=? WHERE id=?').run(Date.now()-600000,Date.now()-660000,duo.tid);
 await status(`${duo.path}/match`,303,{title:'Duo M1',starts:past(1),placement:'12,9,8',kill_points:1},host.cookie);
 const duoMid=db.prepare('SELECT id FROM matches WHERE tid=?').get(duo.tid).id;
 await status(`${duo.path}/room`,303,{match:duoMid,room_id:'duo-room',room_pass:'duo-pass'},host.cookie);
 // Non-captain teammate also receives sent credentials; outsiders never do.
 const matePage=await html(duo.path,roster[1].cookie);
 assert.ok(matePage.includes('duo-room')&&matePage.includes('duo-pass'));
 assert.ok(!(await html(duo.path,roster[7].cookie)).includes('duo-pass'));
 db.prepare('UPDATE matches SET starts=? WHERE id=?').run(Date.now()-5000,duoMid);
 await status(`${duo.path}/match-state`,303,{match:duoMid,state:'finished'},host.cookie);
 const [venom,storm]=db.prepare('SELECT id,name FROM teams WHERE tid=? ORDER BY slot').all(duo.tid);
 await status(`${duo.path}/leaderboard`,400,{match:duoMid,[`tpos_${venom.id}`]:1,[`tpos_${storm.id}`]:1},host.cookie);
 await status(`${duo.path}/leaderboard`,303,{match:duoMid,
  [`tpos_${venom.id}`]:1,[`kills_${roster[0].uid}`]:3,[`kills_${roster[1].uid}`]:1,
  [`tpos_${storm.id}`]:2,[`kills_${roster[2].uid}`]:5,[`kills_${roster[3].uid}`]:3},host.cookie);
 const duoTr=db.prepare('SELECT team_id,place_pts,kills,score FROM team_results WHERE mid=? ORDER BY score DESC').all(duoMid);
 assert.deepEqual(duoTr.map(x=>[x.place_pts,x.kills,x.score]),[[9,8,17],[12,4,16]]);
 assert.equal(countNullPositions(db,duoMid),4);
 // Global player rows hold individual elimination points only; team placement is stored once in team_results.
 assert.deepEqual(db.prepare('SELECT uid,score FROM results WHERE mid=? ORDER BY kills DESC,uid').all(duoMid).map(r=>r.score),[5,3,3,1]);
 const duoHostView=await html(duo.path,host.cookie);
 assert.match(duoHostView,/sheet-form duo/);assert.match(duoHostView,/Delete match/);
 const duoHtml=await html(duo.path);
 assert.match(duoHtml,/lb-duo/);assert.match(duoHtml,/Venom/);assert.match(duoHtml,/Storm/);
 assert.ok(duoHtml.indexOf('Storm')<duoHtml.lastIndexOf('Venom'),'Storm leads duo standings');
 // Host deletes match -> scores, team_results and room credentials vanish.
 await status(`${duo.path}/delete-match`,403,{match:duoMid},outsider.cookie);
 await status(`${duo.path}/delete-match`,303,{match:duoMid},host.cookie);
 for(const table of ['matches','match_rooms','results','team_results'])assert.equal(app.count(`SELECT count(*) n FROM ${table} WHERE ${table==='matches'?'id':'mid'}=?`,duoMid),0,table);
 await status(`${duo.path}/status`,303,{status:'Cancelled',reason:'Series wrapped'},host.cookie);

 // --- SQUAD (4-man roster aggregation & squad design) ---
 app.backdateCreated(duo.tid);
 const squad=await app.createCup(host.cookie,{title:'Prime Squads',mode:'Squad',entry_type:'teams'});
 await status(`${squad.path}/status`,303,{status:'Published'},host.cookie);
 await status(`${squad.path}/join`,303,{team_name:'Alpha Four',mate_1:'rp2',mate_2:'rp3',mate_3:'rp4'},roster[0].cookie);
 await status(`${squad.path}/join`,303,{team_name:'Omega Four',mate_1:'rp6',mate_2:'rp7',mate_3:'rp8'},roster[4].cookie);
 db.prepare('UPDATE tournaments SET starts=?,deadline=? WHERE id=?').run(Date.now()-600000,Date.now()-660000,squad.tid);
 await status(`${squad.path}/match`,303,{title:'Squad M1',starts:past(1),placement:'12,9',kill_points:1},host.cookie);
 const sqMid=db.prepare('SELECT id FROM matches WHERE tid=?').get(squad.tid).id;
 db.prepare('UPDATE matches SET starts=? WHERE id=?').run(Date.now()-5000,sqMid);
 await status(`${squad.path}/match-state`,303,{match:sqMid,state:'finished'},host.cookie);
 const [alpha4,omega4]=db.prepare('SELECT id FROM teams WHERE tid=? ORDER BY slot').all(squad.tid);
 const kills=Object.fromEntries(roster.map((p,i)=>[`kills_${p.uid}`,i<4?1:2]));
 await status(`${squad.path}/leaderboard`,303,{match:sqMid,[`tpos_${alpha4.id}`]:1,[`tpos_${omega4.id}`]:2,...kills},host.cookie);
 const sqTr=db.prepare('SELECT team_id,place_pts,kills,score FROM team_results WHERE mid=? ORDER BY score DESC').all(sqMid);
 assert.deepEqual(sqTr.map(x=>[x.place_pts,x.kills,x.score]),[[9,8,17],[12,4,16]]);
 const sqHostView=await html(squad.path,host.cookie);
 assert.match(sqHostView,/sheet-form squad/);assert.match(sqHostView,/Team finish #/);
 const sqHtml=await html(squad.path);
 assert.match(sqHtml,/lb-squad/);assert.match(sqHtml,/WWCD/);assert.match(sqHtml,/Alpha Four/);assert.match(sqHtml,/Omega Four/);
});

test('registration window gates visibility, planned match count and map selection',async t=>{
 const app=await boot(t);const {db,status,html,directUser}=app;
 const host=directUser('schedhost','organizer');db.prepare("UPDATE users SET org_name='Schedule Ops',org_status='approved' WHERE handle='schedhost'").run();
 const player=directUser('schedplayer'),late=directUser('schedlate');
 const title='Scheduled Window Cup';
 const wizard=await html('/organizer',host.cookie);
 for(const label of ['Registration start (IST)','Registration end (IST)','First match start (IST)','Number of matches','Match 1 map','Match 2 map','Match 3 map','Match 4 map','Match 5 map','Match 6 map'])assert.ok(wizard.includes(label),`creator wizard includes ${label}`);
 for(const opt of ['<option value="1"','<option value="2"','<option value="3"','<option value="4"','<option value="5"','<option value="6"','>Bermuda</option>','>Purgatory</option>','>Kalahari</option>','>Nexterra</option>'])assert.ok(wizard.includes(opt),`creator wizard offers ${opt}`);

 // Bad order / bad plan values are rejected before anything is stored.
 await status('/tournaments',400,{title,description:'Timed cup',rules:'Play fair',mode:'Solo',reg_start:future(90),deadline:future(60),starts:future(180),match_count:3,match_map_1:'Bermuda'},host.cookie);
 await status('/tournaments',400,{title,description:'Timed cup',rules:'Play fair',mode:'Solo',reg_start:future(30),deadline:future(60),starts:future(180),match_count:7,match_map_1:'Bermuda'},host.cookie);
 await status('/tournaments',400,{title,description:'Timed cup',rules:'Play fair',mode:'Solo',reg_start:future(30),deadline:future(60),starts:future(180),match_count:3,match_map_1:'Bermuda',match_map_2:'Atlantis'},host.cookie);
 assert.equal(app.count('SELECT count(*) n FROM tournaments WHERE owner=?',host.uid),0);

 // Three matches, one map each: Bermuda → Kalahari → Purgatory.
 const cup=await app.createCup(host.cookie,{title,mode:'Solo',reg_start:future(60),deadline:future(120),starts:future(180),match_count:3,match_map_1:'Bermuda',match_map_2:'kalhari',match_map_3:'Purgatory'});
 const row=db.prepare('SELECT reg_starts,deadline,starts,match_count,map_name,match_maps,status FROM tournaments WHERE id=?').get(cup.tid);
 assert.equal(row.match_count,3);assert.equal(row.map_name,'Bermuda','tournament map is the Match 1 map');
 assert.deepEqual(JSON.parse(row.match_maps),['Bermuda','Kalahari','Purgatory'],'per-match map plan stored, aliases canonicalised');
 assert.ok(row.reg_starts<row.deadline&&row.deadline<row.starts);
 // While it is still a draft, the host must be told players cannot see it yet
 // and exactly how publishing ties visibility to the registration window.
 const draftView=await html(cup.path,host.cookie);
 assert.match(draftView,/still a draft/,'host is warned the draft is invisible to players');
 assert.match(draftView,/appear at <b>registration start/);
 assert.match(draftView,/Publish tournament/,'publish call-to-action is offered');
 assert.match(draftView,/id="host-controls"/,'publish control room is anchor-linked');
 await status(`${cup.path}/status`,303,{status:'Published'},host.cookie);

 // Before registration start: host sees it, the public does not — anywhere.
 assert.ok(!(await html('/tournaments')).includes(title),'hidden from the arena list before registration start');
 assert.ok(!(await html('/')).includes(title),'hidden from the home page before registration start');
 await status(cup.path,404);
 await status(`${cup.path}/join`,404,{},player.cookie);
 const hostView=await html(cup.path,host.cookie);
 assert.match(hostView,/Registration<b>Opens /);assert.match(hostView,/Kalahari/);assert.match(hostView,/3 matches/);assert.match(hostView,/Match maps: 1\) Bermuda · 2\) Kalahari · 3\) Purgatory/);


 // Registration start arrives: visible everywhere and slots open.
 db.prepare('UPDATE tournaments SET reg_starts=? WHERE id=?').run(Date.now()-1000,cup.tid);
 assert.match(await html('/tournaments'),/Scheduled Window Cup/);
 assert.match(await html('/tournaments?state=Registration+open'),/Scheduled Window Cup/);
 await status(`${cup.path}/join`,303,{},player.cookie);

 // Registration end arrives: closed again, even though matches are future.
 db.prepare('UPDATE tournaments SET deadline=? WHERE id=?').run(Date.now()-1000,cup.tid);
 assert.ok(!(await html('/tournaments?state=Registration+open')).includes(title),'registration-open filter drops it at the end time');
 await status(`${cup.path}/join`,409,{},late.cookie);
 assert.match(await html(cup.path),/Registration is closed/);
 db.prepare('UPDATE tournaments SET deadline=? WHERE id=?').run(Date.now()+3600000,cup.tid);

 // Planned matches: exactly 3 may be scheduled, and each match defaults to
 // its own planned map (Bermuda, then Kalahari, then Purgatory).
 await status(`${cup.path}/match`,303,{title:'W M1',starts:future(180),placement:'12,9',kill_points:1},host.cookie);
 await status(`${cup.path}/match`,303,{title:'W M2',starts:future(181),placement:'12,9',kill_points:1},host.cookie);
 await status(`${cup.path}/match`,303,{title:'W M3',starts:future(182),placement:'12,9',kill_points:1},host.cookie);
 await status(`${cup.path}/match`,409,{title:'W M4',starts:future(183),placement:'12,9',kill_points:1,map_name:'Nexterra'},host.cookie);
 assert.deepEqual(db.prepare('SELECT title,map_name FROM matches WHERE tid=? ORDER BY starts').all(cup.tid).map(m=>[m.title,m.map_name]),
  [['W M1','Bermuda'],['W M2','Kalahari'],['W M3','Purgatory']]);
 const page=await html(cup.path);
 assert.match(page,/3 planned matches/);assert.match(page,/Match maps: 1\) Bermuda · 2\) Kalahari · 3\) Purgatory/);
 // Share link: short /t/<code> URL, polished link preview, one-tap share targets.
 const cupCode=db.prepare('SELECT code FROM tournaments WHERE id=?').get(cup.tid).code;
 assert.ok(page.includes(`https://blazezonex.vercel.app/t/${cupCode}`),'short share link is shown on the tournament page');
 assert.match(page,/property="og:title" content="Scheduled Window Cup · BlazeZoneX"/,'preview title carries the tournament name');
 assert.match(page,/property="og:description" content="[^"]*Registration open until/,'preview description carries the live registration window');
 assert.match(page,/property="og:image" content="[^"]*tournament-share\.jpg/,'preview uses the tournament banner image');
 assert.match(page,/property="og:image:width" content="1280"/);
 assert.match(page,/share-panel/);assert.match(page,/wa\.me\/\?text=/);assert.match(page,/t\.me\/share\/url/);assert.match(page,/twitter\.com\/intent\/tweet/);assert.match(page,/data-copy="https:\/\/blazezonex\.vercel\.app\/t\//,'copy-link button targets the short URL');
 const short=await status(`/t/${cupCode.toLowerCase()}`,302);
 assert.equal(short.headers.get('location'),cup.path,'short link (any case) redirects to the canonical page');
 await status('/t/000000',404);
 const hostPage=await html(cup.path,host.cookie);
 assert.match(hostPage,/All 3 planned matches are scheduled/);
 assert.ok(!/still a draft/.test(hostPage),'draft warning disappears once published');

 // A single-match tournament: count 1 with its one map, capped at one match.
 const single=await app.createCup(host.cookie,{title:'One Match Cup',mode:'Solo',reg_start:future(60),deadline:future(120),starts:future(180),match_count:1,match_map_1:'Nexterra'});
 const singleRow=db.prepare('SELECT match_count,map_name,match_maps FROM tournaments WHERE id=?').get(single.tid);
 assert.deepEqual({...singleRow},{match_count:1,map_name:'Nexterra',match_maps:'["Nexterra"]'});
 await status(`${single.path}/status`,303,{status:'Published'},host.cookie);
 await status(`${single.path}/match`,303,{title:'Only M1',starts:future(180),placement:'12,9',kill_points:1},host.cookie);
 await status(`${single.path}/match`,409,{title:'Extra',starts:future(181),placement:'12,9',kill_points:1},host.cookie);
 assert.deepEqual(db.prepare('SELECT map_name FROM matches WHERE tid=?').all(single.tid).map(m=>m.map_name),['Nexterra']);

 // Draft editing can fix the whole schedule plan before publishing.
 const host2=directUser('schedhost2','organizer');db.prepare("UPDATE users SET org_name='Schedule Two',org_status='approved' WHERE handle='schedhost2'").run();
 const draft=await app.createCup(host2.cookie,{title:'Editable Schedule Cup',mode:'Solo',reg_start:future(60),deadline:future(120),starts:future(180),match_count:2,match_map_1:'Bermuda',match_map_2:'Bermuda'});
 await status(`${draft.path}/edit`,303,{title:'Editable Schedule Cup',description:'Official custom lobby',rules:'Play fair',mode:'Solo',reg_start:future(30),deadline:future(60),starts:future(90),match_count:1,match_map_1:'nexterra'},host2.cookie);
 const edited=db.prepare('SELECT match_count,map_name,match_maps FROM tournaments WHERE id=?').get(draft.tid);
 assert.deepEqual({...edited},{match_count:1,map_name:'Nexterra',match_maps:'["Nexterra"]'});
 // A draft's short link must not leak it to players before publishing.
 const draftCode=db.prepare('SELECT code FROM tournaments WHERE id=?').get(draft.tid).code;
 await status(`/t/${draftCode}`,404);
});

test('listing cards carry a working Join action for the viewer and lobby state',async t=>{
 const app=await boot(t);const {db,status,html,directUser}=app;
 const host=directUser('cardhost','organizer');db.prepare("UPDATE users SET org_name='Card Ops',org_status='approved' WHERE handle='cardhost'").run();
 const player=directUser('cardplayer'),other=directUser('cardother'),mod=directUser('cardmod','moderator');
 const search=async(title,cookie='')=>html(`/tournaments?q=${encodeURIComponent(title)}`,cookie);
 const cup=await app.createCup(host.cookie,{title:'Dawn Rages Card Cup',mode:'Solo'});
 await status(`${cup.path}/status`,303,{status:'Published'},host.cookie);

 // Signed-out visitors get a Join button that signs them in and lands them
 // back on the registration form; signed-in players book straight there.
 let page=await search('Dawn Rages Card Cup');
 assert.match(page,new RegExp(`href="/login\\?next=%2Ftournaments%2F${cup.tid}%23registration"[^>]*aria-label="Join Dawn Rages Card Cup`),'signed-out card Join goes through sign-in to the registration form');
 assert.match(page,/>Join tournament</);
 page=await search('Dawn Rages Card Cup',player.cookie);
 assert.match(page,new RegExp(`href="/tournaments/${cup.tid}#registration"[^>]*aria-label="Join Dawn Rages Card Cup`),'signed-in card Join links to the registration form');

 // The host manages their own event from the card instead of joining it, and
 // staff accounts without player access are offered details, not a Join.
 page=await search('Dawn Rages Card Cup',host.cookie);
 assert.match(page,/Manage tournament/);assert.ok(!page.includes('>Join tournament<'),'host card has no Join');
 page=await search('Dawn Rages Card Cup',mod.cookie);
 assert.match(page,/View details/);assert.ok(!page.includes('>Join tournament<'),'staff card has no Join');

 // Once entered, the player's card says so and opens their entry.
 await status(`${cup.path}/join`,303,{},player.cookie);
 page=await search('Dawn Rages Card Cup',player.cookie);
 assert.match(page,/You're in/);assert.match(page,/Open tournament/);assert.ok(!page.includes('>Join tournament<'),'entered card has no Join');

 // A full lobby offers details instead of a Join that cannot succeed.
 const fullHost=directUser('fullcardhost','organizer');db.prepare("UPDATE users SET org_name='Full Card Ops',org_status='approved' WHERE handle='fullcardhost'").run();
 const full=await app.createCup(fullHost.cookie,{title:'Full Card Cup',mode:'Solo'});
 await status(`${full.path}/status`,303,{status:'Published'},fullHost.cookie);
 db.prepare('UPDATE tournaments SET capacity=2 WHERE id=?').run(full.tid);
 await status(`${full.path}/join`,303,{},other.cookie);
 await status(`${full.path}/join`,303,{},player.cookie);
 page=await search('Full Card Cup');
 assert.match(page,/View details/);assert.ok(!page.includes('>Join tournament<'),'full card cannot be joined');

 // Registration-closed and completed cards never offer Join.
 const doneHost=directUser('donecardhost','organizer');db.prepare("UPDATE users SET org_name='Done Card Ops',org_status='approved' WHERE handle='donecardhost'").run();
 const done=await app.createCup(doneHost.cookie,{title:'Done Card Cup',mode:'Solo'});
 await status(`${done.path}/status`,303,{status:'Published'},doneHost.cookie);
 await status(`${done.path}/status`,303,{status:'Registration Closed'},doneHost.cookie);
 page=await search('Done Card Cup');
 assert.match(page,/View details/);assert.ok(!page.includes('>Join tournament<'),'closed card cannot be joined');
 db.prepare('UPDATE tournaments SET starts=?,deadline=? WHERE id=?').run(Date.now()-10000,Date.now()-20000,done.tid);
 await status(`${done.path}/status`,303,{status:'Ongoing'},doneHost.cookie);
 await status(`${done.path}/status`,303,{status:'Completed'},doneHost.cookie);
 page=await search('Done Card Cup');
 assert.match(page,/View results/);assert.ok(!page.includes('>Join tournament<'),'completed card cannot be joined');
 assert.ok(!page.includes(`href="/tournaments/${done.tid}#registration"`),'completed card does not link to registration');

 // The home showcase carries the same booking action.
 assert.match(await html('/'),/>Join tournament</,'home featured card offers Join');
});

function countNullPositions(db,mid){
 return Number(db.prepare('SELECT count(*) n FROM results WHERE mid=? AND position IS NULL').get(mid).n)||0;
}

test('hard deletes remove every dependent row for tournaments, posts and squads',async t=>{
 const app=await boot(t);const {db,status,html,directUser}=app;
 const host=directUser('purgehost','organizer');db.prepare("UPDATE users SET org_name='Purge Ops',org_status='approved' WHERE handle='purgehost'").run();
 const cap=directUser('teamcap'),mate=directUser('teammate'),reporter=directUser('reporter'),mod=directUser('mod','moderator');

 const cup=await app.createCup(host.cookie,{title:'Purge Cup',mode:'Duo',entry_type:'teams'});
 await status(`${cup.path}/status`,303,{status:'Published'},host.cookie);
 await status(`${cup.path}/join`,303,{team_name:'Doomed Duo',mate_1:'teammate'},cap.cookie);
 db.prepare('UPDATE tournaments SET starts=?,deadline=? WHERE id=?').run(Date.now()-600000,Date.now()-660000,cup.tid);
 await status(`${cup.path}/match`,303,{title:'Purge M1',starts:past(1),placement:'12,9',kill_points:1},host.cookie);
 const mid=db.prepare('SELECT id FROM matches WHERE tid=?').get(cup.tid).id;
 await status(`${cup.path}/room`,303,{match:mid,room_id:'purge-id',room_pass:'purge-pw'},host.cookie);
 db.prepare('UPDATE matches SET starts=? WHERE id=?').run(Date.now()-5000,mid);
 await status(`${cup.path}/match-state`,303,{match:mid,state:'finished'},host.cookie);
 const teamId=db.prepare('SELECT id FROM teams WHERE tid=?').get(cup.tid).id;
 await status(`${cup.path}/leaderboard`,303,{match:mid,[`tpos_${teamId}`]:1,[`kills_${cap.uid}`]:2,[`kills_${mate.uid}`]:1},host.cookie);
 await status('/report',303,{target:`tournament:${cup.tid}`,reason:'Check this event'},reporter.cookie);
 assert.ok(app.count('SELECT count(*) n FROM team_results WHERE mid=?',mid)>0);

 await status(`${cup.path}/delete`,403,{confirm:'yes'},cap.cookie);
 await status(`${cup.path}/delete`,409,{confirm:'yes'},host.cookie); // active -> cancel first
 await status(`${cup.path}/status`,303,{status:'Cancelled',reason:'Organizer withdrew event'},host.cookie);
 await status(`${cup.path}/delete`,400,{},host.cookie);
 const del=await status(`${cup.path}/delete`,303,{confirm:'yes'},host.cookie);
 assert.equal(del.headers.get('location'),'/organizer?deleted=1');
 await status(cup.path,404);
 assert.equal(app.count('SELECT count(*) n FROM tournaments WHERE id=?',cup.tid),0);
 assert.equal(app.count('SELECT count(*) n FROM registrations WHERE tid=?',cup.tid),0);
 assert.equal(app.count('SELECT count(*) n FROM teams WHERE tid=?',cup.tid),0);
 assert.equal(app.count('SELECT count(*) n FROM team_members WHERE tid=?',cup.tid),0);
 assert.equal(app.count('SELECT count(*) n FROM matches WHERE tid=?',cup.tid),0);
 assert.equal(app.count('SELECT count(*) n FROM match_rooms WHERE tid=?',cup.tid),0);
 assert.equal(app.count('SELECT count(*) n FROM team_results WHERE tid=?',cup.tid),0);
 assert.equal(app.count('SELECT count(*) n FROM results WHERE mid=?',mid),0);
 assert.equal(app.count('SELECT count(*) n FROM reports WHERE target=?',`tournament:${cup.tid}`),0);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 assert.match(await html('/organizer?deleted=1',host.cookie),/permanently deleted/);

 // Community post hard delete removes the post and its reports.
 await status('/community',303,{body:'Delete me cleanly'},cap.cookie);
 const postId=db.prepare('SELECT id FROM posts WHERE uid=?').get(cap.uid).id;
 await status('/report',303,{target:`post:${postId}`,reason:'Spam check'},reporter.cookie);
 await status(`/community/${postId}/delete`,403,{},reporter.cookie);
 await status(`/community/${postId}/delete`,303,{},cap.cookie);
 assert.equal(app.count('SELECT count(*) n FROM posts WHERE id=?',postId),0);
 assert.equal(app.count('SELECT count(*) n FROM reports WHERE target=?',`post:${postId}`),0);
 await status('/community',303,{body:'Moderator cleanup'},cap.cookie);
 const post2=db.prepare("SELECT id FROM posts WHERE body='Moderator cleanup'").get().id;
 await status(`/community/${post2}/delete`,303,{},mod.cookie);
 assert.equal(app.count('SELECT count(*) n FROM posts WHERE id=?',post2),0);

 // Squad hard delete also purges reports targeting the squad.
 await status('/squads',303,{name:'Gone Squad',description:'Temporary roster',language:'English',mode:'Duo',capacity:4},cap.cookie);
 const sid=db.prepare("SELECT id FROM squads WHERE name='Gone Squad'").get().id;
 await status('/report',303,{target:`squad:${sid}`,reason:'Report squad'},reporter.cookie);
 await status(`/squads/${sid}/delete`,303,{confirm:'yes'},cap.cookie);
 assert.equal(app.count('SELECT count(*) n FROM squads WHERE id=?',sid),0);
 assert.equal(app.count('SELECT count(*) n FROM members WHERE sid=?',sid),0);
 assert.equal(app.count('SELECT count(*) n FROM reports WHERE target=?',`squad:${sid}`),0);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('existing local SQLite databases upgrade in place (NOT NULL results.position rebuilt)',()=>{
 const legacy=new DatabaseSync(':memory:');
 // Pre-upgrade schema shape: results.position INTEGER NOT NULL + no org/entry columns yet.
 legacy.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,password TEXT NOT NULL,name TEXT NOT NULL,handle TEXT NOT NULL UNIQUE,role TEXT NOT NULL,bio TEXT NOT NULL DEFAULT '',created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE sessions(id TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);
 CREATE TABLE tournaments(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,description TEXT NOT NULL,mode TEXT NOT NULL,starts INTEGER NOT NULL,deadline INTEGER NOT NULL CHECK(deadline<starts),capacity INTEGER NOT NULL CHECK(capacity BETWEEN 2 AND 48),rules TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Draft',created INTEGER NOT NULL,reason TEXT);
 CREATE TABLE registrations(tid TEXT REFERENCES tournaments(id),uid TEXT REFERENCES users(id),PRIMARY KEY(tid,uid));
 CREATE TABLE matches(id TEXT PRIMARY KEY,tid TEXT REFERENCES tournaments(id),title TEXT NOT NULL,starts INTEGER NOT NULL,room TEXT NOT NULL,kill_points INTEGER NOT NULL,placement TEXT NOT NULL);
 CREATE TABLE results(mid TEXT REFERENCES matches(id),uid TEXT REFERENCES users(id),position INTEGER NOT NULL,kills INTEGER NOT NULL,score INTEGER NOT NULL,submitted INTEGER NOT NULL,submitter TEXT REFERENCES users(id),PRIMARY KEY(mid,uid),UNIQUE(mid,position));
 INSERT INTO users(id,email,password,name,handle,role) VALUES('u-old','old@example.org','x:y','Old Org','oldorg','organizer');
 INSERT INTO users(id,email,password,name,handle,role) VALUES('p-old','pold@example.org','x:y','Old Player','oldplayer','player');
 INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,created) VALUES('t-old','u-old','Old Cup','Legacy','Duo',200000,100000,12,'Fair',50000);
 INSERT INTO matches VALUES('m-old','t-old','M1',200000,'',1,'[12,9]');
 INSERT INTO results VALUES('m-old','p-old',1,2,14,210000,'u-old');
 INSERT INTO registrations VALUES('t-old','p-old');`);
 const schema=readFileSync(new URL('../schema.sql',import.meta.url),'utf8');
 let n=0;const genCode=()=>`OLDCD${++n}`;
 migrateSqlite(legacy,schema,genCode);
 const pos=legacy.prepare('PRAGMA table_info(results)').all().find(c=>c.name==='position');
 assert.equal(Number(pos.notnull),0);
 assert.equal(legacy.prepare('SELECT score FROM results WHERE mid=?').get('m-old').score,14);
 assert.equal(legacy.prepare('SELECT org_name,org_status FROM users WHERE id=?').get('u-old').org_status,'locked');
 assert.equal(legacy.prepare('SELECT entry_type FROM tournaments WHERE id=?').get('t-old').entry_type,'teams');
 assert.ok(legacy.prepare('SELECT code FROM tournaments WHERE id=?').get('t-old').code);
 // Legacy registrations are backfilled with their registration order as the slot.
 assert.equal(legacy.prepare('SELECT slot FROM registrations WHERE tid=?').get('t-old').slot,1);
 // Member rows with NULL position coexist under UNIQUE(mid,position).
 legacy.prepare("INSERT INTO users(id,email,password,name,handle,role) VALUES('p-old2','pold2@example.org','x:y','Old Mate','oldmate','player')").run();
 legacy.prepare('UPDATE results SET position=NULL WHERE mid=?').run('m-old');
 legacy.prepare('INSERT INTO results VALUES(?,?,NULL,?,?,?,?)').run('m-old','p-old2',3,3,220000,'u-old');
 legacy.prepare('INSERT INTO results VALUES(?,?,NULL,?,?,?,?)').run('m-old','u-old',1,1,220000,'u-old');
 assert.equal(legacy.prepare('SELECT count(*) n FROM results WHERE mid=? AND position IS NULL').get('m-old').n,3);
 assert.deepEqual(legacy.prepare('PRAGMA foreign_key_check').all(),[]);
 // Re-running the upgrade is idempotent.
 migrateSqlite(legacy,schema,genCode);
 legacy.close();
});
