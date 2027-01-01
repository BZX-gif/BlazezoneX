import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createApp} from '../server.mjs';

test('PostgreSQL migration and server routes under the restricted database role',async t=>{
 const db=new PGlite();
 const dir=new URL('../supabase/migrations/',import.meta.url);
 const files=(await readdir(dir)).filter(f=>f.endsWith('.sql')).sort();
 assert.ok(files.includes('202612110001_tournament_management.sql'));
 assert.ok(files.includes('202612110003_competitor_toolkit.sql'));
 assert.ok(files.includes('202612110004_admin_superset.sql'));
 const migrations=files.map(f=>readFileSync(new URL(f,dir),'utf8')).join('\n');
 await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; BEGIN;'+migrations+'COMMIT;');
 await db.exec('SET ROLE anon');
 for(const table of ['users','match_rooms','teams','team_results','organizer_requests','saved_tournaments']){
  await assert.rejects(db.query(`SELECT * FROM blazezonex.${table}`),/permission denied/,table);
 }
 await db.exec('SET ROLE authenticated');
 await assert.rejects(db.query('SELECT room_id, room_pass FROM blazezonex.match_rooms'),/permission denied/);
 await db.exec('RESET ROLE');
 const savedRls=await db.query("SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid='blazezonex.saved_tournaments'::regclass");assert.equal(savedRls.rows[0].relrowsecurity,true);

 const nullable=await db.query("SELECT is_nullable FROM information_schema.columns WHERE table_schema='blazezonex' AND table_name='results' AND column_name='position'");
 assert.equal(nullable.rows[0].is_nullable,'YES','team member elimination rows use position=NULL');
 const freeAgentIndex=await db.query("SELECT pg_get_indexdef('blazezonex.users_free_agents'::regclass) definition");
 assert.match(freeAgentIndex.rows[0].definition,/'player'/);assert.match(freeAgentIndex.rows[0].definition,/'admin'/);

 await db.exec('SET ROLE bzx_app');
 const {server}=createApp(undefined,'',{pool:{connect:async()=>({query:db.query.bind(db),release(){}})},adminEmail:'owner@example.org'});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{server.close();await db.close();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const request=(path,data,cookie='')=>fetch(origin+path,{redirect:'manual',headers:{origin,cookie},...(data?{method:'POST',body:new URLSearchParams(data)}:{})});
 const status=async(path,code,data,cookie)=>{const r=await request(path,data,cookie);assert.equal(r.status,code,`${path}: ${r.status}`);return r;};
 const html=async(path,cookie='')=>await (await status(path,200,null,cookie)).text();
 const scalar=async(sql,params=[])=>{const r=await db.query(sql,params);return Number(Object.values(r.rows[0])[0]);};
 const one=async(sql,params=[])=>(await db.query(sql,params)).rows[0];

 for(const path of ['/','/squads?q=fire','/tournaments?organizer=test','/rankings','/community'])await status(path,200);
 const hostPoll=await status('/api/host-poll',200);
 const hostPollBody=await hostPoll.json();
 assert.ok(Array.isArray(hostPollBody.counts)&&hostPollBody.counts.length>=2,'Postgres poll votes use the migrated table');
 for(const [path,header] of [['/rankings.csv?type=players&mode=Solo','rank,player,handle,matches,eliminations,circuit_points'],['/rankings.csv?type=organizers&mode=Solo','rank,organizer,handle,completed_tournaments']]){
  const response=await status(path,200);assert.match(response.headers.get('content-type'),/^text\/csv/);assert.equal(await response.text(),header+'\r\n','empty PG circuit still exports a valid header-only CSV');
 }
 async function signup(handle,role,extra={}){
  const response=await status('/signup',303,{email:handle+'@example.org',name:handle,handle,role,password:'a proper test password',...(role==='organizer'?{org_name:`${handle} Official`}:{}),...extra});
  return response.headers.get('set-cookie').split(';')[0];
 }
 const owner=await signup('owner','player',{email:'owner@example.org'});
 assert.match(await html('/organizer',owner),/action="\/upgrade"/);
 await status('/upgrade',303,{org_name:'BZX PG Ops',ff_uid:'9988776655'},owner);
 assert.deepEqual(await one("SELECT role,org_name,org_status FROM blazezonex.users WHERE handle='owner'"),{role:'admin',org_name:'BZX PG Ops',org_status:'approved'});
 const organizer=await signup('organizer','organizer',{org_name:'PG Esports',instagram:'pg.esports'});
 const player=await signup('player','player');
 const mate=await signup('mate','player');
 const p3=await signup('third','player');
 const p4=await signup('fourth','player');
 const p5=await signup('fifth','player');
 const uid=async h=>(await one('SELECT id FROM blazezonex.users WHERE handle=$1',[h])).id;

 // Locked organizer cannot create; admin approves request; YouTube stays optional.
 const future=h=>new Date(Date.now()+19800000+h*3600000).toISOString().slice(0,16);
 const past=m=>new Date(Date.now()+19800000-m*60000).toISOString().slice(0,16);
 const base={title:'Test cup',description:'Free event',rules:'Play fair',starts:future(3),deadline:future(2)};
 await status('/tournaments',403,{...base,mode:'Solo'},organizer);
 await status('/organizer/request',303,{message:'Postgres verified weekly duo and solo custom rooms.'},organizer);
 const reqRow=await one("SELECT id FROM blazezonex.organizer_requests WHERE status='pending'");
 await status(`/admin/organizers/${reqRow.id}`,303,{decision:'approved'},owner);
 const orgUser=await one("SELECT org_name,org_status,youtube FROM blazezonex.users WHERE handle='organizer'");
 assert.deepEqual(orgUser,{org_name:'PG Esports',org_status:'approved',youtube:''});

 // Solo flow: official capacity, custom JSON placement, joined-only room credentials, finish + sheet.
 const draft=await status('/tournaments',303,{...base,mode:'Solo',capacity:2},organizer);
 const path=draft.headers.get('location').split('?')[0],tid=path.split('/').pop();
 assert.equal((await one('SELECT capacity FROM blazezonex.tournaments WHERE id=$1',[tid])).capacity,48);
 await status(path+'/status',303,{status:'Published'},organizer);
 await status(path+'/join',303,{},owner);await status(path+'/leave',303,{},owner);
 await status(path+'/join',303,{},player);
 await status(path+'/join',409,{},player);
 await status(path+'/join',303,{},mate);
 assert.match(await html(path,player),/You are registered/);
 assert.match(await html(path),/PG Esports/);
 const pgSearch=JSON.parse(await(await status('/api/search?q=test%20CUP',200)).text());assert.ok(pgSearch.groups.tournaments.some(x=>x.title==='Test cup'),'PG search is literal and case-insensitive');

 await status(`${path}/match`,303,{title:'Solo PG M1',starts:future(3),placement:'20,5,0',kill_points:2},organizer);
 const soloMid=(await one('SELECT id FROM blazezonex.matches WHERE tid=$1',[tid])).id;
 await status(`${path}/room`,303,{match:soloMid,room_id:'pg-solo-room',room_pass:'pg-solo-secret'},organizer);
 assert.ok(!(await html(path,p3)).includes('pg-solo-secret'));
 assert.ok((await html(path,player)).includes('pg-solo-secret'));
 assert.ok((await html('/dashboard',mate)).includes('pg-solo-secret'));
 await db.query('UPDATE blazezonex.matches SET starts=$2 WHERE id=$1',[soloMid,Date.now()-5000]);
 await status(`${path}/match-state`,303,{match:soloMid,state:'finished'},organizer);
 const pUid=await uid('player'),mUid=await uid('mate');
 await status(`${path}/leaderboard`,303,{match:soloMid,[`pos_${pUid}`]:1,[`kills_${pUid}`]:2,[`pos_${mUid}`]:2,[`kills_${mUid}`]:3},organizer);
 assert.equal((await one('SELECT score FROM blazezonex.results WHERE mid=$1 AND uid=$2',[soloMid,pUid])).score,24,'JSON placement [20,5,0] + 2 kills * 2');
 assert.match(await html(path),/lb-solo/);
 // Toolkit parity under bzx_app: truthful saves, private calendar secrecy and bulk-sheet import.
 assert.match(await html(path,player),/aria-pressed="false"/);
 await status(`${path}/save`,303,{next:path},player);assert.match(await html(path,player),/aria-pressed="true"/);
 const eventCalendar=await(await status(`${path}/calendar.ics`,200)).text();assert.match(eventCalendar,/Solo PG M1/);assert.doesNotMatch(eventCalendar,/pg-solo-secret/);
 const myCalendarResponse=await status('/calendar.ics',200,null,player),myCalendar=await myCalendarResponse.text();assert.equal(myCalendarResponse.headers.get('cache-control'),'private, no-store');assert.doesNotMatch(myCalendar,/pg-solo-secret/);
 await status(`${path}/sheet.csv`,403,null,p3);assert.match(await(await status(`${path}/sheet.csv`,200,null,organizer)).text(),/handle,finish,eliminations/);
 await status(`${path}/import`,400,{match:soloMid,csv:'handle,finish,eliminations\nplayer,1,3\nunknown,2,1'},organizer);
 assert.equal((await one('SELECT score FROM blazezonex.results WHERE mid=$1 AND uid=$2',[soloMid,pUid])).score,24);
 await status(`${path}/import`,303,{match:soloMid,csv:'handle,finish,eliminations\nplayer,1,3\nmate,2,1'},organizer);
 assert.equal((await one('SELECT score FROM blazezonex.results WHERE mid=$1 AND uid=$2',[soloMid,pUid])).score,26);
 assert.match(await(await status(`${path}/standings.csv`,200)).text(),/1,player,player,1,1,20,3,26/);
 assert.equal(await scalar('SELECT count(*) FROM blazezonex.saved_tournaments WHERE tid=$1',[tid]),1);
 const pgHost=await html(path,organizer);assert.match(pgHost,/Tournament control room/);assert.match(pgHost,/sheet-form solo/);
 // Cancel + hard delete removes every dependent PG row.
 await status(`${path}/status`,303,{status:'Cancelled',reason:'PG purge check'},organizer);
 await status(`${path}/delete`,303,{confirm:'yes'},organizer);
 for(const table of ['tournaments','registrations','matches','match_rooms','saved_tournaments']){
  const col=table==='tournaments'?'id':'tid';
  assert.equal(await scalar(`SELECT count(*) FROM blazezonex.${table} WHERE ${col}=$1`,[tid]),0,table);
 }
 assert.equal(await scalar('SELECT count(*) FROM blazezonex.results WHERE mid=$1',[soloMid]),0);

 // Duo flow: named teams, per-team placement once + NULL member positions under bzx_app, squad-design math parity.
 await db.query('UPDATE blazezonex.tournaments SET created=created-1 WHERE false'); // no-op keeps SET ROLE session warm
 const duoDraft=await status('/tournaments',303,{...base,title:'PG Duos',mode:'Duo',entry_type:'teams',capacity:48},organizer);
 const duoPath=duoDraft.headers.get('location').split('?')[0],duoTid=duoPath.split('/').pop();
 assert.equal((await one('SELECT capacity FROM blazezonex.tournaments WHERE id=$1',[duoTid])).capacity,24);
 await status(`${duoPath}/status`,303,{status:'Published'},organizer);
 await status(`${duoPath}/join`,303,{team_name:'PG Admin Duo',mate_1:'fifth'},owner);await status(`${duoPath}/leave`,303,{},owner);
 await status(`${duoPath}/join`,303,{team_name:'PG Admin Selected',mate_1:'owner'},player);
 assert.equal(await scalar('SELECT count(*) FROM blazezonex.registrations WHERE tid=$1 AND uid=$2',[duoTid,await uid('owner')]),1);
 await status(`${duoPath}/leave`,303,{},player);
 await status(`${duoPath}/join`,303,{team_name:'PG Venom',mate_1:'mate'},player);
 await status(`${duoPath}/join`,303,{team_name:'PG Storm',mate_1:'fourth'},p3);
 await db.query('UPDATE blazezonex.tournaments SET starts=$2,deadline=$3 WHERE id=$1',[duoTid,Date.now()-600000,Date.now()-660000]);
 await status(`${duoPath}/match`,303,{title:'Duo PG M1',starts:past(1),placement:'12,9',kill_points:1},organizer);
 const duoMid=(await one('SELECT id FROM blazezonex.matches WHERE tid=$1',[duoTid])).id;
 await db.query('UPDATE blazezonex.matches SET starts=$2 WHERE id=$1',[duoMid,Date.now()-5000]);
 await status(`${duoPath}/match-state`,303,{match:duoMid,state:'finished'},organizer);
 const [venom,storm]=(await db.query('SELECT id,name FROM blazezonex.teams WHERE tid=$1 ORDER BY slot',[duoTid])).rows;
 const p3Uid=await uid('third'),p4Uid=await uid('fourth');
 await status(`${duoPath}/leaderboard`,303,{match:duoMid,
  [`tpos_${venom.id}`]:1,[`kills_${pUid}`]:3,[`kills_${mUid}`]:1,
  [`tpos_${storm.id}`]:2,[`kills_${p3Uid}`]:5,[`kills_${p4Uid}`]:3},organizer);
 const teamScores=(await db.query('SELECT place_pts,kills,score FROM blazezonex.team_results WHERE mid=$1 ORDER BY score DESC',[duoMid])).rows;
 assert.deepEqual(teamScores,[{place_pts:9,kills:8,score:17},{place_pts:12,kills:4,score:16}]);
 assert.equal(await scalar('SELECT count(*) FROM blazezonex.results WHERE mid=$1 AND position IS NULL',[duoMid]),4);
 assert.match(await html(duoPath),/lb-duo/);
 await status(`${duoPath}/delete-match`,303,{match:duoMid},organizer);
 assert.equal(await scalar('SELECT count(*) FROM blazezonex.team_results WHERE mid=$1',[duoMid]),0);
 assert.equal(await scalar('SELECT count(*) FROM blazezonex.results WHERE mid=$1',[duoMid]),0);
 assert.equal(await scalar('SELECT count(*) FROM blazezonex.match_rooms WHERE mid=$1',[duoMid]),0);

 // Open-for-random Squad entry uses the same admin player capability under bzx_app.
 const randomDraft=await status('/tournaments',303,{...base,title:'PG Random Squad',mode:'Squad',entry_type:'random'},organizer),randomPath=randomDraft.headers.get('location').split('?')[0],randomTid=randomPath.split('/').pop();
 await status(`${randomPath}/status`,303,{status:'Published'},organizer);
 await status(`${randomPath}/join`,303,{},owner);
 assert.equal(await scalar('SELECT count(*) FROM blazezonex.team_members WHERE tid=$1 AND uid=$2',[randomTid,await uid('owner')]),1);
 await status(`${randomPath}/leave`,303,{},owner);
 await status(`${randomPath}/status`,303,{status:'Cancelled',reason:'PG admin random check complete'},organizer);
 await status(`${randomPath}/delete`,303,{confirm:'yes'},organizer);

 // Existing Postgres community & one-owned-squad behavior must not regress.
 await status('/players/player',200);
 await status('/community',303,{body:'Hello arena'},player);
 await status('/lft',303,{ff_uid:'9988776655',game_role:'IGL'},owner);
 assert.match(await html('/squads?role=IGL'),/href="\/players\/owner"/);
 const adminPlayerSearch=JSON.parse(await(await status('/api/search?q=owner&type=players',200)).text());assert.ok(adminPlayerSearch.groups.players.some(x=>x.url==='/players/owner'));
 assert.match(await html('/rankings?p1=owner&p2=player'),/comparison-board/);
 assert.match(await html('/admin',owner),/SquadLink &amp; recruitment/);
 const squadForm={name:'PG Squad',description:'Postgres roster',language:'English',mode:'Squad',capacity:4,looking_for:'Support',play_time:'Fri · 21:00 IST'};
 const created=await status('/squads',303,squadForm,player);
 const squadPath=created.headers.get('location').split('?')[0],squadSid=squadPath.split('/').pop();
 await status(`${squadPath}/invite`,303,{player:await uid('owner')},player);
 assert.match(await html(squadPath,owner),/Accept invitation/);await status(`${squadPath}/accept`,303,{},owner);
 assert.equal((await one('SELECT status FROM blazezonex.members WHERE sid=$1 AND uid=$2',[squadSid,await uid('owner')])).status,'member');
 assert.doesNotMatch(await html('/squads?role=IGL'),/href="\/players\/owner"/);
 await status(`${squadPath}/leave`,303,{},owner);
 // Joining closed the free-agent listing for good; players re-list explicitly to appear again.
 assert.doesNotMatch(await html('/squads?role=IGL'),/href="\/players\/owner"/);
 await status('/lft',303,{ff_uid:'9988776655',game_role:'IGL'},owner);
 assert.match(await html('/squads?role=IGL'),/href="\/players\/owner"/);
 assert.match(await html('/squads?role=Support&recruiting=1'),/PG Squad/);assert.doesNotMatch(await html('/squads?role=IGL'),/PG Squad/);
 await status('/squads',409,{...squadForm,name:'Second PG Squad'},player);
 const listing=await html('/squads',player);
 assert.ok(!listing.includes('action="/squads"'));assert.match(listing,/Delete it from its settings before creating a new one/);
 await status(squadPath+'/delete',400,{},player);
 await status(squadPath+'/delete',403,{confirm:'yes'},organizer);
 const removed=await status(squadPath+'/delete',303,{confirm:'yes'},player);
 assert.equal(removed.headers.get('location'),'/squads?deleted=1');
 await status(squadPath,404);
 assert.match(await html('/squads',player),/action="\/squads"/);
 await status('/squads',303,{...squadForm,name:'Replacement PG Squad'},player);
 const ownerSquad=await status('/squads',303,{...squadForm,name:'Owner PG Squad',looking_for:'IGL'},owner),ownerSquadPath=ownerSquad.headers.get('location').split('?')[0];
 assert.match(await html('/squads?role=IGL&recruiting=1'),/Owner PG Squad/);
 await status(`${ownerSquadPath}/delete`,303,{confirm:'yes'},owner);await status(ownerSquadPath,404);
 await status('/lft',303,{off:'1'},owner);

 // Ban flow end-to-end under Postgres: banned_at must hold a millisecond
 // timestamp (Date.now() exceeds the int4 range) — with an INTEGER column the
 // ban transaction dies with "integer out of range", rolls back as a 500 and
 // no Victor notice is ever stored. SQLite cannot catch this (64-bit ints),
 // so the ban must be exercised here, against the migrated schema.
 const stormBefore=await one("SELECT id,captain FROM blazezonex.teams WHERE name='PG Storm'");
 const thirdUid=await uid('third');
 await status('/admin/users/ban',303,{handle:'third',confirm:'yes',reason:'PG ban regression'},owner);
 const bannedRow=await one('SELECT banned,ban_reason,banned_at FROM blazezonex.users WHERE id=$1',[thirdUid]);
 assert.equal(bannedRow.banned,1,'the account is banned');
 assert.equal(bannedRow.ban_reason,'PG ban regression');
 assert.ok(Number(bannedRow.banned_at)>2147483647,'banned_at keeps the full millisecond timestamp');
 const bannedAtType=await one("SELECT data_type FROM information_schema.columns WHERE table_schema='blazezonex' AND table_name='users' AND column_name='banned_at'");
 assert.equal(bannedAtType.data_type,'bigint','banned_at is wide enough for millisecond timestamps');
 assert.equal(await scalar('SELECT count(*) FROM blazezonex.sessions WHERE uid=$1',[thirdUid]),0,'every session revoked');
 assert.equal(await scalar('SELECT count(*) FROM blazezonex.team_members WHERE uid=$1',[thirdUid]),0,'team seat released');
 assert.equal(await scalar('SELECT count(*) FROM blazezonex.registrations WHERE uid=$1',[thirdUid]),0,'player slots released');
 assert.equal((await one('SELECT captain FROM blazezonex.teams WHERE id=$1',[stormBefore.id])).captain,await uid('fourth'),'team captain passes to the remaining member');
 const notice=(await db.query("SELECT name,handle,reason FROM blazezonex.ban_notices WHERE handle='third'")).rows;
 assert.equal(notice.length,1,'Victor stores exactly one ban notice');
 assert.equal(notice[0].reason,'PG ban regression');
 const feed=JSON.parse(await(await status('/api/ban-notices?after=0',200)).text());
 assert.equal(feed.enforcer.name,'Victor Kane');
 assert.equal(feed.notices.length,1,'every screen can read the notice feed');
 assert.equal(feed.notices[0].handle,'third');
 assert.ok(feed.notices[0].line.length>2,'the notice carries Victor’s ego line');
 await status('/admin/users/unban',303,{handle:'third'},owner);
 const restored=await one('SELECT banned,banned_at FROM blazezonex.users WHERE id=$1',[thirdUid]);
 assert.deepEqual([restored.banned,restored.banned_at],[0,null],'unban clears the ban stamp');
});
