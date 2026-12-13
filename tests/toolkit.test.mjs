import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createApp} from '../server.mjs';
import {migrateSqlite} from '../lib/sqlite-migrate.mjs';
import {calendarFile,csvCell,parseSheetImport,rankingsCsv,rosterCsv,sheetTemplate,standingsCsv,toCsv} from '../lib/toolkit.mjs';

const PASS_HASH=`${'0'.repeat(32)}:${'0'.repeat(128)}`;
const future=m=>new Date(Date.now()+19800000+m*60000).toISOString().slice(0,16);

test('Toolkit CSV, calendar and bulk-sheet helpers preserve safety and official roster rules',()=>{
 for(const formula of ['=1+1','+CMD','-2+3','@SUM(A1:A2)','  =HYPERLINK("x")'])assert.ok(csvCell(formula).replace(/^"/, '').startsWith("'"),formula);
 assert.equal(csvCell('=1+1'),"'=1+1");
 assert.equal(csvCell('A, "B"\nC'),'"A, ""B""\nC"');
 assert.equal(toCsv(['h'],[['a\rb']]),'h\r\n"a\nb"\r\n');

 const start=Date.parse('2026-12-20T14:00:00Z');
 const ics=calendarFile([{uid:'match-1@blazezonex',title:'Sunday, Showdown; \\ 🔥 '+ 'a'.repeat(120),start,end:start+3600000,description:'Line one\nLine two, semi; slash \\',url:'https://blazezonex.vercel.app/tournaments/cup-1',room_pass:'NEVER-SERIALIZE-ME',reminderMinutes:20},{uid:'cancelled@blazezonex',title:'Cancelled cup',start,end:start+3600000,status:'cancelled'}],{generatedAt:start});
 for(const line of ics.split('\r\n'))assert.ok(Buffer.byteLength(line,'utf8')<=75,`ICS line too long: ${Buffer.byteLength(line,'utf8')}`);
 assert.match(ics,/BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT20M/);
 assert.match(ics,/STATUS:CANCELLED/);assert.doesNotMatch(ics,/NEVER-SERIALIZE-ME/);
 assert.equal((ics.match(/STATUS:CANCELLED/g)||[]).length,1);
 assert.equal((ics.match(/BEGIN:VALARM/g)||[]).length,1,'cancelled events should not fire reminders');

 const solo={mode:'Solo'},players=[{id:'u1',handle:'alpha',name:'=Alpha',ff_uid:'123'},{id:'u2',handle:'bravo',name:'Bravo',ff_uid:'456'}];
 const soloParsed=parseSheetImport('\uFEFFhandle,finish,eliminations\r\n@ALPHA,1,3\r\nbravo,2,0',{tournament:solo,members:players});
 assert.equal(soloParsed.error,undefined);assert.equal(soloParsed.count,2);
 assert.equal(soloParsed.form.get('pos_u1'),'1');assert.equal(soloParsed.form.get('kills_u1'),'3');assert.equal(soloParsed.form.get('pos_u2'),'2');
 assert.match(parseSheetImport('handle,finish,eliminations\nalpha,1,2\nalpha,2,1',{tournament:solo,members:players}).error,/more than once/);
 assert.match(parseSheetImport('handle,finish,eliminations\nunknown,1,2',{tournament:solo,members:players}).error,/not registered/);
 assert.match(parseSheetImport('handle,finish,eliminations\nalpha,3,2',{tournament:solo,members:players}).error,/check finish/i);
 assert.match(parseSheetImport('handle,finish,eliminations\nalpha,1,"2',{tournament:solo,members:players}).error,/closing quote/);
 assert.match(parseSheetImport('handle,finish,eliminations\nalpha,,0',{tournament:solo,members:players}).error,/at least one/);
 assert.match(rosterCsv({tournament:solo,members:players}),/handle,display_name,free_fire_uid\r\nalpha,'=Alpha,123/);
 assert.match(sheetTemplate({tournament:solo,members:players}),/alpha,,0\r\nbravo,,0/);

 const duo={mode:'Duo'},teams=[{id:'t1',name:'Venom, Prime',slot:1},{id:'t2',name:'Storm',slot:2}],teamMembers=[{team_id:'t1',uid:'u1',role:'captain'},{team_id:'t2',uid:'u2',role:'captain'}];
 // Legacy one-player teams still get four/two template columns; unused placeholders are ignored.
 const teamTemplate=sheetTemplate({tournament:duo,members:players,teams,teamMembers});
 assert.match(teamTemplate,/"Venom, Prime",,alpha:0,/);
 const teamParsed=parseSheetImport('team,finish,p1,p2\n"Venom, Prime",1,alpha:3,\nStorm,2,bravo:2,',{tournament:duo,members:players,teams,teamMembers});
 assert.equal(teamParsed.error,undefined);assert.equal(teamParsed.form.get('tpos_t1'),'1');assert.equal(teamParsed.form.get('kills_u1'),'3');
 assert.match(parseSheetImport('team,finish,p1,p2\n"Venom, Prime",1,bravo:3,',{tournament:duo,members:players,teams,teamMembers}).error,/not on Venom, Prime/);
 const four=[1,2,3,4].map(n=>({id:'p'+n,handle:'player'+n,name:'P'+n}));
 const fullTeam=[{id:'full',name:'Full Four',slot:1}],fullMembers=four.map(p=>({team_id:'full',uid:p.id}));
 assert.match(parseSheetImport('Full Four,1,player1:2,player2:1',{tournament:{mode:'Squad'},members:four,teams:fullTeam,teamMembers:fullMembers}).error,/missing @player3/);
 assert.match(rosterCsv({tournament:duo,members:players,teams,teamMembers}),/1,"Venom, Prime",captain,alpha,'=Alpha,123/);

 const soloCsv=standingsCsv({kind:'solo',rows:[{rank:1,name:'=Alpha',handle:'alpha',matchesPlayed:2,booyahs:1,placePts:20,kills:5,total:30}]});
 assert.match(soloCsv,/1,'=Alpha,alpha,2,1,20,5,30/);
 assert.match(rankingsCsv('players',[{name:'Alpha',handle:'alpha',played:2,kills:5,score:30}]),/1,Alpha,alpha,2,5,30/);
});

async function boot(t,options={}){
 const {server,db}=createApp(':memory:','',options);server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();db.close();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const req=(path,data=null,cookie='')=>fetch(origin+path,{redirect:'manual',...(data!==null?{method:'POST',body:new URLSearchParams(data)}:{}),headers:{origin,cookie}});
 const status=async(path,code,data=null,cookie='')=>{const r=await req(path,data,cookie);assert.equal(r.status,code,`${path}: expected ${code}, got ${r.status}: ${r.status===code?'':(await r.clone().text()).match(/<p class="lede">([^<]*)/)?.[1]||''}`);return r;};
 const html=async(path,cookie='')=>await(await status(path,200,null,cookie)).text();
 const text=async(path,code=200,cookie='')=>await(await status(path,code,null,cookie)).text();
 const user=(handle,role='player',extra={})=>{
  const uid=randomUUID(),raw=createHash('sha256').update(`raw:${handle}`).digest('hex');
  db.prepare('INSERT INTO users(id,email,password,name,handle,role,org_name,org_status,game_role) VALUES(?,?,?,?,?,?,?,?,?)').run(uid,`${handle}@example.org`,PASS_HASH,handle,handle,role,extra.org_name||'',extra.org_status||'none',extra.game_role||'');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(raw).digest('hex'),uid,Date.now()+3600000);
  return {uid,handle,cookie:`bzx=${raw}`};
 };
 const createCup=async(host,title,extra={})=>{
  const r=await status('/tournaments',303,{title,description:`${title} community description`,rules:'Play fair',mode:'Solo',starts:future(180),deadline:future(120),...extra},host.cookie);
  const path=r.headers.get('location').split('?')[0],tid=path.split('/').pop();
  await status(`${path}/status`,303,{status:'Published'},host.cookie);
  return {path,tid};
 };
 return {db,status,html,text,user,createCup};
}

test('Competitor Toolkit HTTP: search, saves, private boundaries, calendars, careers and validated import',async t=>{
 const app=await boot(t),{db,status,html,text,user,createCup}=app;
 const host=user('host','organizer',{org_name:'Toolkit Ops',org_status:'approved'}),host2=user('hosttwo','organizer',{org_name:'Second Ops',org_status:'approved'});
 const alpha=user('alpha','player',{game_role:'IGL'}),bravo=user('bravo','player',{game_role:'Rusher'}),outsider=user('outsider'),admin=user('root','admin');
 const pub=await createCup(host,'Toolkit Public Cup'),priv=await createCup(host,'Shadow Invitation Only',{private:'yes'}),watch=await createCup(host2,'Watch Later Solo');
 await status(`${pub.path}/join`,303,{},alpha.cookie);await status(`${pub.path}/join`,303,{},bravo.cookie);await status(`${priv.path}/join`,303,{},alpha.cookie);
 await status('/community',303,{body:'Looking for a scrim partner this weekend.'},alpha.cookie);
 await status('/lft',303,{ff_uid:'12345678',game_role:'IGL'},alpha.cookie);
 const eventHub=await html('/events',alpha.cookie);assert.match(eventHub,/Toolkit Public Cup/);assert.match(eventHub,/Watch Later Solo/);assert.doesNotMatch(eventHub,/Shadow Invitation Only/);assert.match(eventHub,/data-cd=/);assert.match(eventHub,/Looking for a scrim partner this weekend/);assert.match(eventHub,/Free agents/);assert.match(eventHub,/IGL/);
 assert.match(await html('/events?q=Shadow%20Invitation%20Only'),/No events match those filters/);
 const duoHub=await html('/events?mode=Duo');assert.match(duoHub,/option value="Duo" selected/);assert.match(duoHub,/0 matching future events/);assert.doesNotMatch(duoHub,/Toolkit Public Cup/);
 const radarCup=await createCup(host2,'Match Radar Cup');await status(`${radarCup.path}/match`,303,{title:'Radar Match 01',starts:future(181),placement:'20,5,0',kill_points:2},host2.cookie);
 const radarMid=db.prepare('SELECT id FROM matches WHERE tid=? AND title=?').get(radarCup.tid,'Radar Match 01').id;await status(`${radarCup.path}/room`,303,{match:radarMid,room_id:'RADAR-ID-SECRET',room_pass:'RADAR-PASSWORD-SECRET'},host2.cookie);
 const radarHub=await html('/events');assert.match(radarHub,/Match day radar[\s\S]*Radar Match 01/);assert.match(radarHub,/Match scheduled/);assert.doesNotMatch(radarHub,/RADAR-(?:ID|PASSWORD)-SECRET/);

 // Public discovery never reveals drafts/private events; filters keep their selected values.
 const publicSearch=JSON.parse(await text('/api/search?q=Shadow%20Invitation'));assert.equal(Object.values(publicSearch.groups).flat().length,0);
 const signedSearch=JSON.parse(await text('/api/search?q=Shadow%20Invitation',200,outsider.cookie));assert.equal(Object.values(signedSearch.groups).flat().length,0);
 assert.match(await html('/search?q=Toolkit%20Public'),/Toolkit Public Cup/);
 const filtered=await html('/tournaments?mode=Solo&entry=All&sort=filled&slots=1&q=Toolkit');assert.match(filtered,/value="Toolkit"/);assert.match(filtered,/Most filled/);assert.match(filtered,/option value="Solo" selected/);
 await status(`${priv.path}/calendar.ics`,404);await status(`${priv.path}/calendar.ics`,404,null,outsider.cookie);await status(`${priv.path}/standings.csv`,404,null,outsider.cookie);await status(`${priv.path}/save`,404,{next:'/dashboard'},outsider.cookie);
 const privateIcs=await text(`${priv.path}/calendar.ics`,200,alpha.cookie);assert.match(privateIcs,/Shadow Invitation Only/);

 // Saved state is truthful, toggles both ways, persists on dashboard and feeds a private calendar.
 assert.match(await html(watch.path,alpha.cookie),/aria-pressed="false"/);
 const unsafeReturn=await status(`${watch.path}/save`,303,{next:'//evil.example'},alpha.cookie);assert.equal(unsafeReturn.headers.get('location'),watch.path);
 assert.match(await html(watch.path,alpha.cookie),/aria-pressed="true"/);
 assert.match(await html('/dashboard',alpha.cookie),/Saved tournaments[\s\S]*Watch Later Solo/);
 assert.match(await html('/events',alpha.cookie),/Watch Later Solo[\s\S]*aria-pressed="true"/);
 assert.match(await html(`/tournaments?shortlist=1`,alpha.cookie),/Watch Later Solo/);assert.doesNotMatch(await html(`/tournaments?shortlist=1`,alpha.cookie),/Toolkit Public Cup/);
 await status(`${watch.path}/save`,303,{next:watch.path},alpha.cookie);assert.match(await html(watch.path,alpha.cookie),/aria-pressed="false"/);
 await status(`${watch.path}/save`,303,{next:watch.path},alpha.cookie);

 // Room credentials are joined-only and never copied into public/personal calendar files.
 async function finishMatch(cup,title,roomPass){
  await status(`${cup.path}/match`,303,{title,starts:future(181),placement:'20,5,0',kill_points:2},host.cookie);
  const mid=db.prepare('SELECT id FROM matches WHERE tid=?').get(cup.tid).id;
  await status(`${cup.path}/room`,303,{match:mid,room_id:'room-'+cup.tid.slice(0,8),room_pass:roomPass,note:'Bermuda'},host.cookie);
  db.prepare('UPDATE matches SET starts=? WHERE id=?').run(Date.now()-5000,mid);
  await status(`${cup.path}/match-state`,303,{match:mid,state:'finished'},host.cookie);
  return mid;
 }
 db.prepare('UPDATE tournaments SET starts=?,deadline=? WHERE id IN (?,?)').run(Date.now()-60000,Date.now()-120000,pub.tid,priv.tid);
 const pubMid=await finishMatch(pub,'Toolkit Match 1','PUBLIC-ROOM-SECRET'),privMid=await finishMatch(priv,'Shadow Match 1','PRIVATE-ROOM-SECRET');
 assert.doesNotMatch(await html(pub.path,outsider.cookie),/PUBLIC-ROOM-SECRET/);assert.match(await html(pub.path,alpha.cookie),/PUBLIC-ROOM-SECRET/);
 const eventIcs=await text(`${pub.path}/calendar.ics`);assert.match(eventIcs,/Toolkit Match 1/);assert.doesNotMatch(eventIcs,/PUBLIC-ROOM-SECRET|PRIVATE-ROOM-SECRET/);
 const personalResponse=await status('/calendar.ics',200,null,alpha.cookie),personalIcs=await personalResponse.text();
 assert.equal(personalResponse.headers.get('cache-control'),'private, no-store');assert.match(personalIcs,/Toolkit Match 1/);assert.match(personalIcs,/Shadow Match 1/);assert.match(personalIcs,/Watch Later Solo/);assert.doesNotMatch(personalIcs,/PUBLIC-ROOM-SECRET|PRIVATE-ROOM-SECRET/);

 // Owner-only roster/templates, transactional validation, correction and official score reuse.
 await status(`${pub.path}/roster.csv`,403);await status(`${pub.path}/sheet.csv`,403,null,alpha.cookie);
 const rosterResponse=await status(`${pub.path}/roster.csv`,200,null,host.cookie),roster=await rosterResponse.text();
 assert.equal(rosterResponse.headers.get('cache-control'),'private, no-store');assert.match(roster,/alpha,alpha,/);assert.doesNotMatch(roster,/alpha@example.org/);
 assert.match(await text(`${pub.path}/sheet.csv`,200,host.cookie),/handle,finish,eliminations\r\nalpha,,0\r\nbravo,,0/);
 const goodCsv='handle,finish,eliminations\nalpha,1,3\nbravo,2,1';
 await status(`${pub.path}/import`,403,{match:pubMid,csv:goodCsv},alpha.cookie);
 await status(`${pub.path}/import`,400,{match:pubMid,csv:'handle,finish,eliminations\nalpha,1,3\nbravo,1,1'},host.cookie);
 assert.equal(db.prepare('SELECT count(*) n FROM results WHERE mid=?').get(pubMid).n,0,'duplicate finishes roll back the whole import');
 const imported=await status(`${pub.path}/import`,303,{match:pubMid,csv:goodCsv},host.cookie);assert.match(imported.headers.get('location'),/imported=2/);
 const alphaUid=alpha.uid,bravoUid=bravo.uid;
 assert.equal(db.prepare('SELECT score FROM results WHERE mid=? AND uid=?').get(pubMid,alphaUid).score,26);
 const badCorrection='handle,finish,eliminations\nalpha,1,4\nunknown,2,0';
 await status(`${pub.path}/import`,400,{match:pubMid,csv:badCorrection},host.cookie);
 assert.equal(db.prepare('SELECT score FROM results WHERE mid=? AND uid=?').get(pubMid,alphaUid).score,26);
 await status(`${pub.path}/import`,303,{match:pubMid,csv:'handle,finish,eliminations\nalpha,1,4\nbravo,2,1'},host.cookie);
 assert.equal(db.prepare('SELECT score FROM results WHERE mid=? AND uid=?').get(pubMid,alphaUid).score,28);
 const publicCsv=await text(`${pub.path}/standings.csv`);assert.match(publicCsv,/1,alpha,alpha,1,1,20,4,28/);assert.doesNotMatch(publicCsv,/PUBLIC-ROOM-SECRET/);
 assert.match(await text(`${pub.path}/standings.csv?match=${pubMid}`),/1,alpha,alpha,1,1,20,4,28/);

 // Complete public and private records; comparison/career/rankings count only public results.
 await status(`${priv.path}/import`,303,{match:privMid,csv:'handle,finish,eliminations\nalpha,1,50'},host.cookie);
 for(const cup of [pub,priv])for(const state of ['Registration Closed','Ongoing','Completed'])await status(`${cup.path}/status`,303,{status:state},host.cookie);
 const comparison=await html('/rankings?p1=alpha&p2=bravo&mode=Solo');assert.match(comparison,/comparison-board/);assert.match(comparison,/28\.0/);const comparisonBoard=comparison.match(/<div class="comparison-board">([\s\S]*?)<p class="card-meta">/)?.[1]||'';assert.doesNotMatch(comparisonBoard,/>148<|>120<|>54<|74\.0/,'private 120-point result must not enter comparison');
 assert.match(await html('/players/alpha'),/Career at a glance[\s\S]*28[\s\S]*Toolkit Public Cup/);assert.doesNotMatch(await html('/players/alpha'),/Shadow Invitation Only/);
 const rankCsv=await text('/rankings.csv?type=players&mode=Solo');assert.match(rankCsv,/1,alpha,alpha,1,4,28/);assert.doesNotMatch(rankCsv,/120/);
 assert.match(await html('/rankings?p1=alpha&p2=alpha'),/Choose two different/);

 // SquadLink role/schedule metadata and public role profile editing.
 const squadResponse=await status('/squads',303,{name:'Toolkit Four',description:'Evening roster',language:'Hindi',mode:'Squad',capacity:4,looking_for:'Support',play_time:'Mon–Thu · 20:30 IST'},alpha.cookie);
 const squadPath=squadResponse.headers.get('location').split('?')[0],sid=squadPath.split('/').pop();
 assert.match(await html('/squads?role=Support&recruiting=1'),/Toolkit Four/);assert.doesNotMatch(await html('/squads?role=IGL'),/Toolkit Four/);
 await status(`${squadPath}/edit`,303,{name:'Toolkit Four',description:'Updated roster',recruiting:'yes',looking_for:'Marksman',play_time:'Fri · 21:00 IST'},alpha.cookie);
 assert.deepEqual({...db.prepare('SELECT looking_for,play_time FROM squads WHERE id=?').get(sid)},{looking_for:'Marksman',play_time:'Fri · 21:00 IST'});
 await status('/profile',303,{name:'Alpha',bio:'Calm caller',ff_uid:'123456',game_role:'Support',instagram:'',youtube:''},alpha.cookie);
 assert.equal(db.prepare('SELECT game_role FROM users WHERE id=?').get(alpha.uid).game_role,'Support');

 // Every normal/auth/error route family carries clearly marked examples.
 const publicRoutes=['/','/tournaments',pub.path,'/squads',squadPath,'/rankings','/community','/players/alpha','/search','/login','/signup',...['about','toolkit','guidelines','privacy','terms','contact'].map(x=>'/info/'+x)];
 for(const route of publicRoutes){const body=await html(route);assert.match(body,/data-example-lab/,route);assert.match(body,/SAMPLE · NOT LIVE DATA/,route);}
 for(const [route,cookie] of [['/dashboard',alpha.cookie],['/organizer',host.cookie],['/admin',admin.cookie]])assert.match(await html(route,cookie),/data-example-lab/,route);
 assert.match(await text('/missing-toolkit-route',404),/data-example-lab/);

 // Saved rows are purged child-first with the event.
 await status(`${watch.path}/status`,303,{status:'Cancelled',reason:'Toolkit cleanup'},host2.cookie);
 await status(`${watch.path}/delete`,303,{confirm:'yes'},host2.cookie);
 assert.equal(db.prepare('SELECT count(*) n FROM saved_tournaments WHERE tid=?').get(watch.tid).n,0);
});

test('SHOW_EXAMPLES=0 removes all temporary example UI centrally without removing toolkit features',async t=>{
 const old=process.env.SHOW_EXAMPLES;process.env.SHOW_EXAMPLES='0';
 try{
  const {server,db}=createApp(':memory:','');server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.close();db.close();});
  const base=`http://127.0.0.1:${server.address().port}`;
  for(const route of ['/','/search','/missing']){
   const r=await fetch(base+route),body=await r.text();assert.equal(r.status,route==='/missing'?404:200);
   assert.doesNotMatch(body,/example-lab|example-trigger|Example Lab|SAMPLE · NOT LIVE DATA/);
   assert.match(body,/id="search-dialog"/);assert.match(body,/data-search-open/);
  }
 }finally{if(old===undefined)delete process.env.SHOW_EXAMPLES;else process.env.SHOW_EXAMPLES=old;}
});

test('SQLite in-place migration adds toolkit tables and SquadLink fields without rebuilding user content',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE squads(id TEXT PRIMARY KEY,owner TEXT,name TEXT NOT NULL,description TEXT NOT NULL,language TEXT NOT NULL,mode TEXT NOT NULL,capacity INTEGER NOT NULL,recruiting INTEGER NOT NULL DEFAULT 1); INSERT INTO squads VALUES('keep-me',NULL,'Legacy','Keep this roster','Hindi','Squad',4,1);");
 migrateSqlite(db,readFileSync(new URL('../schema.sql',import.meta.url),'utf8'),()=> 'ABC123');
 const cols=db.prepare('PRAGMA table_info(squads)').all().map(r=>r.name);assert.ok(cols.includes('looking_for')&&cols.includes('play_time'));
 assert.equal(db.prepare("SELECT name FROM squads WHERE id='keep-me'").get().name,'Legacy');
 assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='saved_tournaments'").get());db.close();
});
