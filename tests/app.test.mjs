import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {createApp} from '../server.mjs';

test('HTTP and SQLite: accounts, competition, recruitment and moderation',async t=>{
 const {server,db}=createApp();server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();db.close();});const origin=`http://127.0.0.1:${server.address().port}`;
 const req=(path,data,cookie='',overrides={})=>fetch(origin+path,{redirect:'manual',...(data?{method:'POST',body:new URLSearchParams(data)}:{}),headers:{origin,cookie,...overrides}});
 const status=async (p,s,data,cookie,h)=>{const r=await req(p,data,cookie,h);assert.equal(r.status,s,`${p}: ${r.status===s?'':await r.clone().text()}`);return r;};
 const signup=async (handle,role='player')=>{const r=await status('/signup',303,{handle,role,name:handle,email:`${handle}@example.org`,password:'a proper test password',...(role==='organizer'?{org_name:'Alpha Esports'}:{})});return r.headers.get('set-cookie').split(';')[0];};
 const dbid=(table,column,value)=>db.prepare(`SELECT id FROM ${table} WHERE ${column}=?`).get(value).id;
 let organizer,a,b,c,tid,sid,mid;
 await t.test('public routes and access controls',async()=>{
  for(const page of ['/','/tournaments','/squads','/rankings','/community','/info/privacy'])await status(page,200);
  await status('/events',404);await status('/official-events',404);await status('/winterlands-banner.webp',404);
  const shell=await status('/',200);
  assert.match(shell.headers.get('content-security-policy'),/default-src 'none'/);
  assert.match(shell.headers.get('content-security-policy'),/connect-src 'self'/,'same-origin SPA prefetch/navigation must be allowed');
  const emptyHome=await shell.text();
  assert.match(emptyHome,/<b>0 players<\/b>/);
  assert.match(emptyHome,/Build your four/);
  assert.doesNotMatch(emptyHome,/Build your five/);
  assert.equal((await status('/admin',303)).headers.get('location'),'/login');
  await status('/signup',403,{},'',{origin:'https://example.org'});
  await status('/signup',400,{role:'admin',name:'staff',handle:'staff',email:'staff@example.org',password:'a proper test password'});
 });
 await t.test('signup, login, logout, private profile fields',async()=>{
  organizer=await signup('organizer','organizer');db.prepare("UPDATE users SET org_status='approved' WHERE handle='organizer'").run();
  // A host-only organizer is not a competitive player, so the public player statistic stays empty.
  const hostOnlyHome=await (await status('/',200)).text();
  assert.match(hostOnlyHome,/<b>0 players<\/b> already in the arena/);
  a=await signup('alpha');b=await signup('bravo');c=await signup('charlie');
  const singlePlayerHome=await (await status('/',200)).text();
  assert.match(singlePlayerHome,/<b>3 players<\/b> already in the arena/);
  assert.match(singlePlayerHome,/<span>Registered players<\/span>/);
  assert.doesNotMatch(singlePlayerHome,/1 players/);
  const pub=await (await status('/players/alpha',200)).text();assert.ok(!pub.includes('alpha@example.org'));
  await status('/admin',403,null,a);await status('/logout',303,{},a);await status('/dashboard',303,null,a);
  await status('/login',401,{email:'alpha@example.org',password:'a wrong test password'});
  a=(await status('/login',303,{email:'alpha@example.org',password:'a proper test password'})).headers.get('set-cookie').split(';')[0];
 });
 const future=m=>new Date(Date.now()+19800000+m*60000).toISOString().slice(0,16);
 const draft={title:'First Match',description:'Competitive event',rules:'Play fair',mode:'Solo',capacity:2,starts:future(180),deadline:future(120)};
 await t.test('draft ownership, capacity race, duplicates and deadlines',async()=>{
  await status('/tournaments',403,draft,a);const r=await status('/tournaments',303,draft,organizer);tid=r.headers.get('location').split('/').pop().split('?')[0];
  assert.equal(db.prepare('SELECT capacity FROM tournaments WHERE id=?').get(tid).capacity,48);
  db.prepare('UPDATE tournaments SET capacity=2 WHERE id=?').run(tid); // legacy lower-cap lobby for the slot race
  await status(`/tournaments/${tid}`,404,null,a);await status(`/tournaments/${tid}/status`,404,{status:'Published'},a);
  await status(`/tournaments/${tid}/status`,303,{status:'Published'},organizer);
  assert.match(await (await status('/tournaments',200)).text(),/Alpha Esports/);
  await status(`/tournaments/${tid}/join`,303,{},a);await status(`/tournaments/${tid}/join`,409,{},a);
  const oneCupHome=await (await status('/',200)).text();
  assert.match(oneCupHome,/<span>Tournament hosted<\/span>/);
  assert.match(oneCupHome,/1 slot remaining/);
  const race=await Promise.all([req(`/tournaments/${tid}/join`,{},b),req(`/tournaments/${tid}/join`,{},c)]);assert.deepEqual(race.map(x=>x.status).sort(),[303,409]);
  await status(`/tournaments/${tid}/leave`,303,{},a);await status(`/tournaments/${tid}/join`,303,{},a);
  db.prepare('UPDATE tournaments SET deadline=? WHERE id=?').run(Date.now()-2000,tid);
  await status(`/tournaments/${tid}/leave`,409,{},a);
 });
 await t.test('match scoring and audited corrections',async()=>{
  await status(`/tournaments/${tid}/match`,303,{title:'Round 1',starts:future(181),room:'secret room code',placement:'12,9',kill_points:2},organizer);
  mid=dbid('matches','tid',tid);assert.ok(!(await (await status(`/tournaments/${tid}`,200)).text()).includes('secret room code'));
  await status(`/tournaments/${tid}/status`,303,{status:'Registration Closed'},organizer);
  await status(`/tournaments/${tid}/status`,400,{status:'Ongoing'},organizer);
  db.prepare('UPDATE tournaments SET starts=?,deadline=? WHERE id=?').run(Date.now()-1000,Date.now()-2000,tid);
  db.prepare('UPDATE matches SET starts=? WHERE id=?').run(Date.now()-1000,mid);
  await status(`/tournaments/${tid}/status`,303,{status:'Ongoing'},organizer);
  const alphaId=dbid('users','handle','alpha');
  const result={match:mid,[`pos_${alphaId}`]:1,[`kills_${alphaId}`]:3};
  await status(`/tournaments/${tid}/match-state`,303,{match:mid,state:'finished'},organizer);
  await status(`/tournaments/${tid}/leaderboard`,403,result,a);await status(`/tournaments/${tid}/leaderboard`,303,result,organizer);
  await status(`/tournaments/${tid}/leaderboard`,303,{...result,[`kills_${alphaId}`]:4},organizer);
  assert.equal(db.prepare('SELECT score FROM results').get().score,20);
  assert.match(await (await status(`/tournaments/${tid}`,200)).text(),/lb-solo/);
  assert.ok(db.prepare("SELECT 1 FROM audit WHERE action LIKE 'leaderboard correction%'").get());
  await status(`/tournaments/${tid}/status`,303,{status:'Completed'},organizer);
  const oneResultHome=await (await status('/',200)).text();
  assert.match(oneResultHome,/<span>Verified result<\/span>/);
  assert.match(oneResultHome,/1 verified result/);
  assert.match(await (await status('/rankings',200)).text(),/20 points/);
 });
 await t.test('squad request duplicates and approval capacity',async()=>{
  assert.match(await (await status('/squads',200,null,a)).text(),/action="\/squads"/);
  await status('/squads',303,{name:'Fire Team',description:'For competitive matches',language:'Hindi',mode:'Duo',capacity:2},a);sid=dbid('squads','name','Fire Team');
  assert.match(await (await status('/',200)).text(),/<span>Squad formed<\/span>/);
  await status(`/squads/${sid}/request`,303,{},b);await status(`/squads/${sid}/request`,409,{},b);await status(`/squads/${sid}/request`,303,{},c);
  await status(`/squads/${sid}/approve`,403,{player:dbid('users','handle','charlie')},b);
  await status(`/squads/${sid}/approve`,303,{player:dbid('users','handle','bravo')},a);
  await status(`/squads/${sid}/approve`,409,{player:dbid('users','handle','charlie')},a);
  await status(`/squads/${sid}`,200,null,a);await status(`/squads/${sid}`,200);
 });
 await t.test('free agents request squads from cards and drop off the board when they join',async()=>{
  // Users and sessions are created directly in the DB so the shared auth rate bucket stays untouched.
  const directUser=handle=>{const uid=randomUUID(),token=createHash('sha256').update(`tok:${handle}`).digest('hex');
   db.prepare('INSERT INTO users(id,email,password,name,handle,role) VALUES(?,?,?,?,?,?)').run(uid,`${handle}@example.org`,`${'0'.repeat(32)}:${'0'.repeat(128)}`,handle,handle,'player');
   db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),uid,Date.now()+3600000);
   return {uid,cookie:`bzx=${token}`};};
  const d=directUser('delta'),e=directUser('echo');
  // A free agent who creates a squad becomes a captain and closes their own listing
  await status('/lft',303,{ff_uid:'55667788',game_role:'Rusher'},e.cookie);
  assert.match(await (await status('/squads',200)).text(),/\/players\/echo/);
  await status('/squads',303,{name:'Delta Squad',description:'Fresh roster',language:'Hindi',mode:'Squad',capacity:4},e.cookie);const dsid=dbid('squads','name','Delta Squad');
  assert.equal(db.prepare("SELECT lft FROM users WHERE handle='echo'").get().lft,0);
  assert.ok(!(await (await status('/squads',200)).text()).includes('/players/echo'));
  // Free agents send join requests straight from the squad directory card
  await status('/lft',303,{ff_uid:'11223344',game_role:'IGL'},d.cookie);
  const board=await (await status('/squads',200,null,d.cookie)).text();
  assert.match(board,/\/players\/delta/);assert.match(board,/Request to join/);
  await status(`/squads/${dsid}/request`,303,{},d.cookie);
  assert.match(await (await status('/squads',200,null,d.cookie)).text(),/Request sent/);
  assert.match(await (await status('/dashboard',200,null,d.cookie)).text(),/My join requests/);
  await status(`/squads/${dsid}/leave`,303,{},d.cookie); // withdraw from the dashboard
  assert.ok(!(await (await status('/dashboard',200,null,d.cookie)).text()).includes('My join requests'));
  // Request again — only the captain approves, and joining closes the free-agent listing
  await status(`/squads/${dsid}/request`,303,{},d.cookie);
  await status(`/squads/${dsid}/approve`,403,{player:d.uid},a);
  await status(`/squads/${dsid}/approve`,303,{player:d.uid},e.cookie);
  await status(`/squads/${dsid}/approve`,404,{player:d.uid},e.cookie);
  assert.equal(db.prepare("SELECT lft FROM users WHERE handle='delta'").get().lft,0);
  assert.ok(!(await (await status('/squads',200)).text()).includes('/players/delta'));
  // A roster spot hides the create form and blocks creating a second squad
  const memberBoard=await (await status('/squads',200,null,d.cookie)).text();
  assert.ok(!memberBoard.includes('action="/squads"'),'a squad member must not see the create form');
  assert.match(memberBoard,/id="my-squad"/);
  assert.match(memberBoard,/already on a squad roster/);
  assert.ok(memberBoard.includes(`/squads/${dsid}`));
  assert.match(memberBoard,/Open squad/);
  const memberBlocked=await status('/squads',409,{name:'Delta Own Team',description:'Cannot captain two',language:'Hindi',mode:'Squad',capacity:4},d.cookie);
  assert.match(await memberBlocked.text(),/Leave that squad before creating your own/);
  // The squad page becomes a clear member view with a leave button
  const memberPage=await (await status(`/squads/${dsid}`,200,null,d.cookie)).text();
  assert.match(memberPage,/You're in/);assert.match(memberPage,/Leave squad/);
  assert.ok(!memberPage.includes(`/squads/${dsid}/delete`));
  assert.match(await (await status('/dashboard',200,null,d.cookie)).text(),/My squads/);
  await status(`/squads/${dsid}/leave`,303,{},d.cookie);
  // Leaving restores the normal squad page with the join call-to-action
  const leftPage=await (await status(`/squads/${dsid}`,200,null,d.cookie)).text();
  assert.match(leftPage,/Request to join/);assert.ok(!leftPage.includes('Leave squad'));
  // ...and brings the create-squad option back for the now squad-less player
  assert.match(await (await status('/squads',200,null,d.cookie)).text(),/action="\/squads"/);
 });
 await t.test('one owned squad per player, concurrent creates and legacy owners',async()=>{
  const second={name:'Second Team',description:'Another roster',language:'English',mode:'Squad',capacity:4};
  const mine=await (await status('/squads',200,null,a)).text();
  assert.ok(!mine.includes('action="/squads"'));assert.ok(!mine.includes('>Create squad</button>'));
  assert.match(mine,/id="my-squad"/);assert.match(mine,/Delete it from its settings before creating a new one/);assert.ok(mine.includes(`/squads/${sid}`));
  const blocked=await status('/squads',409,second,a);assert.match(await blocked.text(),/Delete your current squad before creating a new one/);
  assert.equal(db.prepare('SELECT count(*) n FROM squads WHERE owner=?').get(dbid('users','handle','alpha')).n,1);
  const race=await Promise.all([req('/squads',{...second,name:'Charlie One'},c),req('/squads',{...second,name:'Charlie Two'},c)]);
  assert.deepEqual(race.map(x=>x.status).sort(),[303,409]);
  const cid=dbid('users','handle','charlie');assert.equal(db.prepare('SELECT count(*) n FROM squads WHERE owner=?').get(cid).n,1);
  db.prepare("INSERT INTO squads(id,owner,name,description,language,mode,capacity) VALUES('legacy-squad',?,'Legacy Squad','Old roster','English','Duo',2)").run(cid);
  const legacy=await (await status('/squads',200,null,c)).text();
  assert.ok(!legacy.includes('action="/squads"'));assert.match(legacy,/Delete your existing squads/);assert.ok(legacy.includes('/squads/legacy-squad'));
  await status('/squads',409,{...second,name:'Third Team'},c);
 });
 await t.test('squad deletion permissions, confirmation, cleanup and recreation',async()=>{
  const ownerPage=await (await status(`/squads/${sid}`,200,null,a)).text();
  assert.ok(ownerPage.includes(`action="/squads/${sid}/delete"`));assert.match(ownerPage,/Delete squad/);
  const memberPage=await (await status(`/squads/${sid}`,200,null,b)).text();assert.ok(!memberPage.includes(`/squads/${sid}/delete`));
  await status(`/squads/${sid}/delete`,403,{confirm:'yes'},b);
  await status(`/squads/${sid}/delete`,400,{},a);await status(`/squads/${sid}/leave`,400,{},a);
  assert.equal(db.prepare('SELECT count(*) n FROM members WHERE sid=?').get(sid).n,3);
  const gone=await status(`/squads/${sid}/delete`,303,{confirm:'yes'},a);assert.equal(gone.headers.get('location'),'/squads?deleted=1');
  assert.equal(db.prepare('SELECT count(*) n FROM squads WHERE id=?').get(sid).n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM members WHERE sid=?').get(sid).n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM squads WHERE id=?').get('legacy-squad').n,1);
  assert.ok(db.prepare("SELECT 1 FROM audit WHERE action='delete squad' AND target=?").get(sid));
  await status(`/squads/${sid}`,404);await status('/report',400,{target:`squad:${sid}`,reason:'Deleted squad'},b);
  const restored=await (await status('/squads?deleted=1',200,null,a)).text();
  assert.match(restored,/Squad and all related reports permanently deleted/);assert.ok(restored.includes('action="/squads"'));
  await status('/squads',303,{name:'Phoenix Team',description:'Fresh start',language:'Hindi',mode:'Squad',capacity:4},a);
  assert.equal(db.prepare('SELECT count(*) n FROM squads WHERE owner=?').get(dbid('users','handle','alpha')).n,1);
 });
 await t.test('post escaping, duplicate reports and staff-only moderation',async()=>{
  await status('/community',303,{body:'<script>not markup</script>'},a);const post=db.prepare('SELECT id FROM posts').get().id;
  assert.match(await (await status('/community',200)).text(),/&lt;script&gt;/);
  const report={target:`post:${post}`,reason:'Review this post'};
  await status('/report',303,report,b);await status('/report',409,report,b);
  const rid=db.prepare('SELECT id FROM reports').get().id;await status(`/admin/${rid}`,403,{hide:'yes'},b);
  db.prepare("UPDATE users SET role='moderator' WHERE handle='charlie'").run();
  await status('/admin',200,null,c);await status(`/admin/${rid}`,303,{hide:'yes'},c);
  assert.doesNotMatch(await (await status('/community',200)).text(),/not markup/);
 });
 await t.test('organizer active limit, two-per-day IST quota and permanent organizer name',async()=>{
  const create=async title=>(await status('/tournaments',303,{...draft,title},organizer)).headers.get('location').split('?')[0];
  const publish=(path,code)=>status(`${path}/status`,code,{status:'Published'},organizer);
  const p1=await create('Daily cup 2');await publish(p1,303); // First Match + Daily cup 2 = 2 today
  await status('/tournaments',409,{...draft,title:'Daily cup 3 blocked'},organizer);
  db.prepare('UPDATE tournaments SET created=? WHERE id=?').run(Date.now()-86400000,tid);
  const p2=await create('Daily cup 3');await publish(p2,303); // active #2
  db.prepare('UPDATE tournaments SET created=? WHERE id=?').run(Date.now()-86400000,p1.split('/').pop());
  const p3=await create('Daily cup 4');await publish(p3,409); // two active tournaments already
  await status('/tournaments',409,{...draft,title:'Over daily quota'},organizer);
  await status('/profile',303,{name:'Renamed Contact',org_name:'Forged Org'},organizer);
  assert.equal(db.prepare("SELECT org_name FROM users WHERE handle='organizer'").get().org_name,'Alpha Esports');
  const home=await (await status('/',200)).text();
  assert.match(home,/Hosted by <b>Alpha Esports<\/b>/);
  assert.doesNotMatch(home,/Hosted by <b>Renamed Contact<\/b>/);
  const ws=await (await status('/organizer',200,null,organizer)).text();
  assert.match(ws,/Alpha Esports/);assert.match(ws,/can never be changed/i);assert.match(ws,/Daily creation limit reached/);
 });
 await t.test('account request rate limit',async()=>{
  await status('/login',401,{email:'unknown@example.org',password:'bad test password'});
  await status('/login',429,{email:'unknown@example.org',password:'bad test password'});
 });
});
