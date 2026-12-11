import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createApp} from '../server.mjs';
import {hasOrganizerAccess,hasPlayerAccess,hasStaffAccess,playerRoleSql} from '../lib/access.mjs';
import {isApprovedOrganizer} from '../lib/tournament-service.mjs';
import {formatInfo} from '../lib/competition.mjs';
import {migrateSqlite} from '../lib/sqlite-migrate.mjs';

const PASSWORD='a proper test password';
const PASS_HASH=`${'0'.repeat(32)}:${'0'.repeat(128)}`;
const future=m=>new Date(Date.now()+19800000+m*60000).toISOString().slice(0,16);
const baseDraft={title:'Admin Arena Cup',description:'Official admin-hosted lobby',rules:'Play fair',starts:future(180),deadline:future(120)};

async function boot(t){
 const {server,db}=createApp(':memory:','',{adminEmail:'owner@example.org',showExamples:false});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();db.close();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const req=(path,data=null,cookie='')=>fetch(origin+path,{redirect:'manual',...(data?{method:'POST',body:new URLSearchParams(data)}:{}),headers:{origin,cookie}});
 const status=async(path,code,data=null,cookie='')=>{const r=await req(path,data,cookie);assert.equal(r.status,code,`${path}: expected ${code}, got ${r.status} ${r.status===code?'':await r.clone().text()}`);return r;};
 const html=async(path,cookie='')=>await (await status(path,200,null,cookie)).text();
 const signup=async(handle,role='player',extra={})=>{
  const r=await status('/signup',303,{handle,role,name:handle,email:`${handle}@example.org`,password:PASSWORD,...(role==='organizer'?{org_name:`${handle} Official`}:{}),...extra});
  return {cookie:r.headers.get('set-cookie').split(';')[0],location:r.headers.get('location')};
 };
 const directUser=(handle,role='player')=>{
  const uid=randomUUID(),token=createHash('sha256').update(`tok:${handle}`).digest('hex');
  db.prepare('INSERT INTO users(id,email,password,name,handle,role) VALUES(?,?,?,?,?,?)').run(uid,`${handle}@example.org`,PASS_HASH,handle,handle,role);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),uid,Date.now()+3600000);
  return {uid,cookie:`bzx=${token}`,handle};
 };
 const approveHost=(handle,orgName=`${handle} Official`)=>db.prepare("UPDATE users SET org_name=?,org_status='approved' WHERE handle=?").run(orgName,handle);
 const uid=handle=>db.prepare('SELECT id FROM users WHERE handle=?').get(handle).id;
 let cupSeq=0;
 const publishedCup=({owner,title,mode='Solo',entryType})=>{
  const tid=randomUUID(),entry_type=entryType||(mode==='Solo'?'solo':'teams'),capacity=formatInfo({mode,entry_type,capacity:48}).officialCapacity;
  const starts=Date.now()+3*3600000,deadline=Date.now()+2*3600000,code=`ADMIN${++cupSeq}`;
  db.prepare("INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,status,created,code,private,entry_type) VALUES(?,?,?,?,?,?,?,?,?,'Published',?,?,0,?)")
   .run(tid,owner,title,'Open admin superset test lobby',mode,starts,deadline,capacity,'Play fair',Date.now(),code,entry_type);
  return {tid,path:`/tournaments/${tid}`};
 };
 return {db,status,html,signup,directUser,approveHost,uid,publishedCup};
}

const adminCookie=async app=>(await app.signup('owner','player',{email:'owner@example.org'})).cookie;

test('role capability matrix keeps admin superset access explicit and upgrades the SQLite free-agent index',()=>{
 const player={role:'player',org_status:'none',org_name:''};
 const organizer={role:'organizer',org_status:'approved',org_name:'Org'};
 const moderator={role:'moderator',org_status:'approved',org_name:'Forged'};
 const adminSetup={role:'admin',org_status:'none',org_name:''};
 const admin={role:'admin',org_status:'approved',org_name:'BZX Ops'};
 for(const u of [player,adminSetup,admin])assert.equal(hasPlayerAccess(u),true,u.role);
 for(const u of [organizer,moderator])assert.equal(hasPlayerAccess(u),false,u.role);
 for(const u of [organizer,adminSetup,admin])assert.equal(hasOrganizerAccess(u),true,u.role);
 assert.equal(hasOrganizerAccess(player),false);assert.equal(hasOrganizerAccess(moderator),false);
 assert.equal(isApprovedOrganizer(organizer),true);assert.equal(isApprovedOrganizer(admin),true);
 assert.equal(isApprovedOrganizer(adminSetup),false,'an admin still completes permanent organizer-name setup');
 assert.equal(isApprovedOrganizer({...organizer,org_name:''}),false);
 assert.equal(isApprovedOrganizer(moderator),false,'a forged moderator organizer status grants nothing');
 assert.equal(hasStaffAccess(moderator),true);assert.equal(hasStaffAccess(admin),true);assert.equal(hasStaffAccess(player),false);
 assert.equal(playerRoleSql('u.role'),"u.role IN ('player','admin')");assert.throws(()=>playerRoleSql('role;DROP TABLE users'),/Invalid role column/);

 const db=new DatabaseSync(':memory:'),schema=readFileSync(new URL('../schema.sql',import.meta.url),'utf8'),genCode=()=> 'ABC234';
 migrateSqlite(db,schema,genCode);
 db.exec("DROP INDEX users_free_agents; CREATE INDEX users_free_agents ON users(created DESC,handle) WHERE role='player' AND lft=1;");
 migrateSqlite(db,schema,genCode);
 assert.match(db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='users_free_agents'").get().sql,/role IN \('player','admin'\) AND lft=1/);
 db.close();
});

test('admin without organizer identity sets up permanent hosting and runs the complete host + staff lifecycle',async t=>{
 const app=await boot(t),{db,status,html,directUser,uid}=app;
 const signed=await app.signup('owner','player',{email:'owner@example.org'});let owner=signed.cookie;
 assert.equal(signed.location,'/admin');
 let row=db.prepare("SELECT role,org_name,org_status FROM users WHERE handle='owner'").get();
 assert.deepEqual({...row},{role:'admin',org_name:'',org_status:'none'});

 // A deep-link survives owner bootstrap/login; a normal owner login still lands on the console.
 await status('/logout',303,{},owner);
 const deepLogin=await status('/login',303,{email:'owner@example.org',password:PASSWORD,next:'/squads?recruiting=1'});
 assert.equal(deepLogin.headers.get('location'),'/squads?recruiting=1');owner=deepLogin.headers.get('set-cookie').split(';')[0];
 await status('/logout',303,{},owner);
 const normalLogin=await status('/login',303,{email:'owner@example.org',password:PASSWORD});assert.equal(normalLogin.headers.get('location'),'/admin');owner=normalLogin.headers.get('set-cookie').split(';')[0];

 const consoleHtml=await html('/admin',owner);
 for(const link of ['/dashboard','/organizer','/squads','/tournaments'])assert.ok(consoleHtml.includes(`class="button${link==='/tournaments'?'"':' secondary"'} href="${link}"`),link);
 assert.match(consoleHtml,/Compete, recruit, host, approve organizers/);assert.match(consoleHtml,/Organizer access requests/);assert.match(consoleHtml,/Audit log/);
 const setup=await html('/organizer',owner);assert.match(setup,/action="\/upgrade"/);assert.match(setup,/Admin hosting unlocks after permanent name setup/);assert.doesNotMatch(setup,/Staff accounts manage/);
 await status('/tournaments',403,{...baseDraft,mode:'Solo'},owner);
 await status('/upgrade',303,{org_name:'BZX Owner Ops',ff_uid:'9988776655',instagram:'bzx.owner'},owner);
 row=db.prepare("SELECT role,org_name,org_status FROM users WHERE handle='owner'").get();
 assert.deepEqual({...row},{role:'admin',org_name:'BZX Owner Ops',org_status:'approved'});
 await status('/upgrade',403,{org_name:'Changed Identity',ff_uid:'9988776655'},owner);
 await status('/profile',303,{name:'Arena Owner',org_name:'Forged Identity',bio:'Compete and operate.'},owner);
 assert.equal(db.prepare("SELECT org_name FROM users WHERE handle='owner'").get().org_name,'BZX Owner Ops');
 assert.match(await html('/organizer',owner),/action="\/tournaments"/);

 const alpha=directUser('alpha'),moderator=directUser('moderator','moderator');
 // The public player statistic counts competitive accounts, never staff-only moderators.
 const home=await(await status('/',200)).text(),playerTotal=db.prepare(`SELECT count(*) n FROM users WHERE ${playerRoleSql('role')}`).get().n;
 assert.match(home,new RegExp(`<b>${playerTotal} player${playerTotal===1?'':'s'}</b>`));
 assert.equal(playerTotal,db.prepare('SELECT count(*) n FROM users').get().n-1,'only the moderator is excluded');
 const created=await status('/tournaments',303,{...baseDraft,mode:'Solo'},owner),path=created.headers.get('location').split('?')[0],tid=path.split('/').pop();
 const draftHtml=await html(path,owner);assert.match(draftHtml,/Tournament control room/);assert.match(draftHtml,/You are the host/);
 await status(`${path}/edit`,303,{...baseDraft,title:'BZX Owner Solo Masters',mode:'Solo'},owner);
 await status(`${path}/status`,303,{status:'Published'},owner);
 await status(`${path}/join`,409,{},owner,'a host cannot enter and score their own lobby');
 await status(`${path}/join`,303,{},alpha.cookie);
 await status(`${path}/status`,403,{status:'Registration Closed'},moderator.cookie,'staff read access is not tournament ownership');
 await status(`${path}/match`,303,{title:'Owner Round 1',starts:future(181),room:'',placement:'12,9',kill_points:2},owner);
 const mid=db.prepare('SELECT id FROM matches WHERE tid=?').get(tid).id;
 await status(`${path}/room`,303,{match:mid,room_id:'owner-room',room_pass:'owner-secret'},owner);
 assert.match(await(await status(`${path}/roster.csv`,200,null,owner)).text(),/alpha,alpha/);
 assert.match(await(await status(`${path}/sheet.csv`,200,null,owner)).text(),/handle,finish,eliminations\r\nalpha,,0/);
 await status(`${path}/sheet.csv`,403,null,alpha.cookie);
 assert.doesNotMatch(await(await status(`${path}/calendar.ics`,200)).text(),/owner-secret/);

 db.prepare('UPDATE tournaments SET starts=?,deadline=? WHERE id=?').run(Date.now()-1000,Date.now()-2000,tid);
 db.prepare('UPDATE matches SET starts=? WHERE id=?').run(Date.now()-1000,mid);
 await status(`${path}/status`,303,{status:'Registration Closed'},owner);
 await status(`${path}/status`,303,{status:'Ongoing'},owner);
 await status(`${path}/match-state`,303,{match:mid,state:'finished'},owner);
 await status(`${path}/import`,303,{match:mid,csv:'handle,finish,eliminations\nalpha,1,3'},owner);
 assert.equal(db.prepare('SELECT score FROM results WHERE mid=?').get(mid).score,18);
 await status(`${path}/import`,303,{match:mid,csv:'handle,finish,eliminations\nalpha,1,4'},owner);
 assert.equal(db.prepare('SELECT score FROM results WHERE mid=?').get(mid).score,20);
 assert.match(await(await status(`${path}/standings.csv`,200)).text(),/1,alpha,alpha,1,1,12,4,20/);
 await status(`${path}/status`,303,{status:'Completed'},owner);
 assert.match(await html('/players/owner'),/BZX Owner Solo Masters/);

 // A second event exercises publish → cancellation → confirmed child-first deletion.
 const second=await status('/tournaments',303,{...baseDraft,title:'Disposable Owner Cup',mode:'Duo',entry_type:'teams'},owner),secondPath=second.headers.get('location').split('?')[0],secondTid=secondPath.split('/').pop();
 await status(`${secondPath}/status`,303,{status:'Published'},owner);
 await status(`${secondPath}/status`,303,{status:'Cancelled',reason:'Schedule changed'},owner);
 await status(`${secondPath}/delete`,303,{confirm:'yes'},owner);
 await status(secondPath,404);assert.equal(db.prepare('SELECT count(*) n FROM tournaments WHERE id=?').get(secondTid).n,0);

 // Player-originated moderation still reaches the same admin queue and audit trail.
 await status('/report',303,{target:`tournament:${tid}`,reason:'Please review the published match sheet.'},alpha.cookie);
 const reportId=db.prepare('SELECT id FROM reports WHERE resolved=0').get().id;
 await status(`/admin/${reportId}`,303,{},owner);
 assert.equal(db.prepare('SELECT resolved FROM reports WHERE id=?').get(reportId).resolved,1);
 assert.ok(db.prepare("SELECT 1 FROM audit WHERE uid=? AND action='create tournament'").get(uid('owner')));
 const adminQueue=await html('/admin',owner);assert.match(adminQueue,/Your admin hosting/);assert.doesNotMatch(adminQueue,new RegExp(`name="uid" value="${uid('owner')}"`));
});

test('admin enters and withdraws from every tournament format, is selectable as a teammate, and keeps discovery + career history',async t=>{
 const app=await boot(t),{db,status,html,directUser,approveHost,uid,publishedCup}=app,owner=await adminCookie(app);
 approveHost('owner','BZX Dual Ops');
 const host=directUser('host','organizer');approveHost('host');
 const alpha=directUser('alpha'),bravo=directUser('bravo'),charlie=directUser('charlie');
 const moderator=directUser('mod','moderator'),locked=directUser('locked','organizer');
 db.prepare("UPDATE users SET org_name='Locked Org',org_status='locked' WHERE id=?").run(locked.uid);

 const solo=publishedCup({owner:host.uid,title:'Superset Solo'});
 const duo=publishedCup({owner:host.uid,title:'Superset Duo',mode:'Duo'});
 const squad=publishedCup({owner:host.uid,title:'Superset Squad',mode:'Squad'});
 const random=publishedCup({owner:host.uid,title:'Superset Random Squad',mode:'Squad',entryType:'random'});
 const asMate=publishedCup({owner:host.uid,title:'Admin Selected Duo',mode:'Duo'});
 const ownDuo=publishedCup({owner:uid('owner'),title:'Owner Hosted Duo',mode:'Duo'});

 assert.match(await html(solo.path,owner),/action="\/tournaments\/[^"]+\/join"/);
 await status(`${solo.path}/join`,303,{},owner);await status(`${solo.path}/join`,409,{},owner);
 await status(`${solo.path}/save`,303,{next:solo.path},owner);
 assert.match(await html('/dashboard',owner),/Superset Solo/);assert.match(await(await status('/calendar.ics',200,null,owner)).text(),/Superset Solo/);
 await status(`${solo.path}/leave`,303,{},owner);

 assert.match(await html(duo.path,owner),/name="mate_1"/);
 await status(`${duo.path}/join`,303,{team_name:'Owner Duo',mate_1:'alpha'},owner);
 assert.equal(db.prepare("SELECT captain FROM teams WHERE tid=? AND name='Owner Duo'").get(duo.tid).captain,uid('owner'));
 assert.match(await html(duo.path,owner),/Withdraw team/);await status(`${duo.path}/leave`,303,{},owner);
 assert.equal(db.prepare('SELECT count(*) n FROM registrations WHERE tid=?').get(duo.tid).n,0);

 await status(`${squad.path}/join`,303,{team_name:'Owner Squad',mate_1:'alpha',mate_2:'bravo',mate_3:'charlie'},owner);
 assert.equal(db.prepare('SELECT count(*) n FROM team_members WHERE tid=?').get(squad.tid).n,4);
 await status(`${squad.path}/leave`,303,{},owner);assert.equal(db.prepare('SELECT count(*) n FROM teams WHERE tid=?').get(squad.tid).n,0);

 await status(`${random.path}/join`,303,{},owner);
 const randomMembership=db.prepare('SELECT tm.team_id,t.random FROM team_members tm JOIN teams t ON t.id=tm.team_id WHERE tm.tid=? AND tm.uid=?').get(random.tid,uid('owner'));
 assert.equal(randomMembership.random,1);await status(`${random.path}/leave`,303,{},owner);
 assert.equal(db.prepare('SELECT count(*) n FROM teams WHERE id=?').get(randomMembership.team_id).n,0,'empty random group is cleaned up');

 // A regular captain can select the admin by handle; captain withdrawal rules still apply.
 await status(`${asMate.path}/join`,303,{team_name:'Alpha Duo',mate_1:'owner'},alpha.cookie);
 assert.ok(db.prepare('SELECT 1 FROM registrations WHERE tid=? AND uid=?').get(asMate.tid,uid('owner')));
 const mateView=await html(asMate.path,owner);assert.match(mateView,/managed by captain @alpha/);assert.doesNotMatch(mateView,/Leave tournament/);
 await status(`${asMate.path}/leave`,403,{},owner);await status(`${asMate.path}/leave`,303,{},alpha.cookie);
 assert.equal(db.prepare('SELECT count(*) n FROM registrations WHERE tid=?').get(asMate.tid).n,0);

 // Host conflict protection covers both direct entry and being added to another roster.
 await status(`${ownDuo.path}/join`,409,{team_name:'Conflict',mate_1:'alpha'},owner);
 await status(`${ownDuo.path}/join`,409,{team_name:'Conflict',mate_1:'owner'},alpha.cookie);

 // Play a public Solo event scored by another host to build an admin competitive career.
 await status(`${solo.path}/join`,303,{},owner);await status(`${solo.path}/join`,303,{},alpha.cookie);
 await status(`${solo.path}/match`,303,{title:'Career Round',starts:future(181),room:'',placement:'12,9',kill_points:2},host.cookie);
 const mid=db.prepare('SELECT id FROM matches WHERE tid=?').get(solo.tid).id;
 db.prepare('UPDATE tournaments SET starts=?,deadline=? WHERE id=?').run(Date.now()-1000,Date.now()-2000,solo.tid);
 db.prepare('UPDATE matches SET starts=? WHERE id=?').run(Date.now()-1000,mid);
 await status(`${solo.path}/status`,303,{status:'Registration Closed'},host.cookie);
 await status(`${solo.path}/status`,303,{status:'Ongoing'},host.cookie);
 await status(`${solo.path}/match-state`,303,{match:mid,state:'finished'},host.cookie);
 await status(`${solo.path}/leaderboard`,303,{match:mid,[`pos_${uid('owner')}`]:1,[`kills_${uid('owner')}`]:3,[`pos_${alpha.uid}`]:2,[`kills_${alpha.uid}`]:1},host.cookie);
 await status(`${solo.path}/status`,303,{status:'Completed'},host.cookie);

 const profile=await html('/players/owner');
 assert.match(profile,/BZX Dual Ops/);assert.match(profile,/Career at a glance/);assert.match(profile,/Hosted &amp; played events/);assert.match(profile,/Owner Hosted Duo/);assert.match(profile,/Superset Solo/);
 assert.match(await html(`/rankings?p1=owner&p2=${alpha.handle}`),/comparison-board/);
 assert.match(await(await status('/rankings.csv?type=players',200)).text(),/1,owner,owner,1,3,18/);
 const playerSearch=JSON.parse(await(await status('/api/search?q=owner&type=players',200)).text());
 assert.ok(playerSearch.groups.players.some(p=>p.url==='/players/owner'));
 const orgSearch=JSON.parse(await(await status('/api/search?q=BZX%20Dual&type=organizers',200)).text());
 assert.ok(orgSearch.groups.organizers.some(p=>p.url==='/players/owner'));
 // Staff-only moderators never surface as hosts, even if an org name was forged onto the row.
 db.prepare("UPDATE users SET org_name='Forged Moderator Org',org_status='approved' WHERE handle='moderator'").run();
 const modSearch=JSON.parse(await(await status('/api/search?q=Forged%20Moderator&type=organizers',200)).text());
 assert.deepEqual(modSearch.groups.organizers,[]);
 await status('/community',303,{body:'Admin competing in the same arena.'},owner);assert.match(await html('/community'),/Admin competing in the same arena/);

 // Superset access does not leak to moderators, ordinary organizers or locked hosts.
 await status(`${duo.path}/join`,403,{team_name:'Mod Duo',mate_1:'alpha'},moderator.cookie);
 await status(`${duo.path}/join`,403,{team_name:'Host Duo',mate_1:'alpha'},host.cookie);
 await status('/lft',403,{ff_uid:'12345678',game_role:'IGL'},moderator.cookie);
 await status('/squads',403,{name:'Mod Squad',description:'No staff squad',language:'English',mode:'Squad',capacity:4},moderator.cookie);
 await status('/tournaments',403,{...baseDraft,title:'Locked Cup',mode:'Solo'},locked.cookie);
 assert.match(await html('/organizer',moderator.cookie),/Staff accounts manage platform approvals/);
});

test('admin uses every SquadLink workflow: LFT, invitations, requests, ownership, recruitment filters and deletion',async t=>{
 const app=await boot(t),{db,status,html,directUser,approveHost,uid}=app,owner=await adminCookie(app);
 approveHost('owner','BZX Recruitment Ops');
 const alpha=directUser('alpha'),bravo=directUser('bravo'),charlie=directUser('charlie'),moderator=directUser('mod','moderator');
 const firstSquad=await html('/squads',owner);assert.match(firstSquad,/I am open to recruitment/);assert.match(firstSquad,/id="create-squad"/);
 await status('/lft',303,{ff_uid:'7766554433',game_role:'IGL',instagram:'owner.ff'},owner);
 assert.equal(db.prepare("SELECT lft FROM users WHERE handle='owner'").get().lft,1);
 const openBoard=await html('/squads?role=IGL',owner);assert.match(openBoard,/href="\/players\/owner"/);assert.match(openBoard,/Stop looking for a team/);

 const made=await status('/squads',303,{name:'Alpha Six',description:'Recruiting disciplined players',language:'English',mode:'Squad',capacity:6,looking_for:'IGL',play_time:'Daily · 20:00 IST'},alpha.cookie);
 const alphaPath=made.headers.get('location').split('?')[0],alphaSid=alphaPath.split('/').pop();
 await status(`${alphaPath}/invite`,303,{player:uid('owner')},alpha.cookie);
 assert.match(await html('/dashboard',owner),/1 squad wants you/);
 const invited=await html(alphaPath,owner);assert.match(invited,/Accept invitation/);assert.match(invited,/Decline/);
 await status(`${alphaPath}/leave`,303,{},owner);assert.equal(db.prepare('SELECT count(*) n FROM members WHERE sid=? AND uid=?').get(alphaSid,uid('owner')).n,0);
 assert.match(await html('/squads?role=IGL'),/href="\/players\/owner"/);

 await status(`${alphaPath}/invite`,303,{player:uid('owner')},alpha.cookie);
 await status(`${alphaPath}/accept`,303,{},owner);
 assert.equal(db.prepare("SELECT status FROM members WHERE sid=? AND uid=?").get(alphaSid,uid('owner')).status,'member');
 assert.doesNotMatch(await html('/squads?role=IGL'),/href="\/players\/owner"/,'members no longer appear as free agents');
 await status(`${alphaPath}/leave`,303,{},owner);

 assert.match(await html(alphaPath,owner),/Request to join/);
 await status(`${alphaPath}/request`,303,{},owner);await status(`${alphaPath}/request`,409,{},owner);
 await status(`${alphaPath}/approve`,303,{player:uid('owner')},alpha.cookie);
 assert.equal(db.prepare("SELECT status FROM members WHERE sid=? AND uid=?").get(alphaSid,uid('owner')).status,'member');
 await status(`${alphaPath}/leave`,303,{},owner);

 const own=await status('/squads',303,{name:'Owner Collective',description:'Admin-led competitive roster',language:'Hindi',mode:'Squad',capacity:6,looking_for:'Rusher',play_time:'Tue / Thu · 21:00 IST'},owner);
 const ownPath=own.headers.get('location').split('?')[0],ownSid=ownPath.split('/').pop();
 await status('/squads',409,{name:'Second Owner Squad',description:'One squad limit',language:'Hindi',mode:'Squad',capacity:4},owner);
 assert.match(await html('/squads?role=Rusher&recruiting=1'),/Owner Collective/);
 assert.match(await html('/squads?role=Rusher&recruiting=1'),/Tue \/ Thu · 21:00 IST/);
 assert.doesNotMatch(await html('/squads',owner),/action="\/squads"/);
 await status(`${ownPath}/edit`,303,{name:'Owner Collective',description:'Admin-led competitive roster',looking_for:'Support',play_time:'Wed · 21:30 IST',recruiting:'yes'},owner);
 assert.match(await html('/squads?role=Support&recruiting=1'),/Needs Support/);assert.match(await html('/squads?role=Support&recruiting=1'),/Wed · 21:30 IST/);

 // Recruit a matching free agent in one tap; the recipient can accept from the dashboard.
 await status('/lft',303,{ff_uid:'1122334455',game_role:'Support'},bravo.cookie);
 const recruitBoard=await html('/squads?role=Support',owner);assert.match(recruitBoard,new RegExp(`action="${ownPath}/invite"`));assert.match(recruitBoard,/Recruit → Owner Collective/);
 await status(`${ownPath}/invite`,303,{player:bravo.uid},owner);
 await status(`${ownPath}/accept`,303,{},bravo.cookie);
 assert.equal(db.prepare("SELECT status FROM members WHERE sid=? AND uid=?").get(ownSid,bravo.uid).status,'member');
 await status(`${ownPath}/remove`,303,{player:bravo.uid},owner);
 assert.equal(db.prepare('SELECT count(*) n FROM members WHERE sid=? AND uid=?').get(ownSid,bravo.uid).n,0);

 // Handle an inbound tryout request, then exercise guarded disband + recreation.
 await status(`${ownPath}/request`,303,{},charlie.cookie);
 await status(`${ownPath}/approve`,303,{player:charlie.uid},owner);
 assert.equal(db.prepare("SELECT status FROM members WHERE sid=? AND uid=?").get(ownSid,charlie.uid).status,'member');
 await status(`${ownPath}/remove`,303,{player:charlie.uid},owner);
 await status(`${ownPath}/delete`,400,{},owner);await status(`${ownPath}/delete`,403,{confirm:'yes'},alpha.cookie);
 await status(`${ownPath}/delete`,303,{confirm:'yes'},owner);await status(ownPath,404);
 await status('/squads',303,{name:'Owner Next Four',description:'Replacement roster',language:'English',mode:'Squad',capacity:4,looking_for:'Flex',play_time:'Weekends'},owner);
 await status('/lft',303,{off:'1'},owner);assert.equal(db.prepare("SELECT lft FROM users WHERE handle='owner'").get().lft,0);

 await status('/squads',403,{name:'Staff Squad',description:'Moderator remains staff-only',language:'English',mode:'Squad',capacity:4},moderator.cookie);
 await status(`${alphaPath}/request`,403,{},moderator.cookie);
 await status('/lft',403,{ff_uid:'12345678',game_role:'IGL'},moderator.cookie);
});
