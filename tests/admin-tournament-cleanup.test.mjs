import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {createApp} from '../server.mjs';

const PASSWORD='a proper test password';
const PASS_HASH=`${'0'.repeat(32)}:${'0'.repeat(128)}`;

async function boot(t){
 const {server,db}=createApp(':memory:','',{adminEmail:'owner@example.org'});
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
 const uid=handle=>db.prepare('SELECT id FROM users WHERE handle=?').get(handle).id;
 // A full tournament tree: named teams, roster rows, two scored matches with room
 // credentials, a saved event and a moderation report that must all disappear.
 const buildTournament=({owner,title,mode='Squad',status='Completed',privateFlag=0})=>{
  const tid=randomUUID(),starts=Date.now()-3600000;
  db.prepare('INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,status,created,code,private,entry_type) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
   .run(tid,owner,title,'Cleanup fixture','Squad',starts,starts-600000,12,'Play fair',status,Date.now(),`CLN${tid.slice(0,5)}`,privateFlag,'teams');
  for(let team=1;team<=2;team++){
   const teamId=randomUUID();
   db.prepare('INSERT INTO teams(id,tid,name,captain,slot,size,random,created) VALUES(?,?,?,?,?,?,?,?)').run(teamId,tid,`Team ${team}`,null,team,4,0,Date.now());
   for(let seat=1;seat<=4;seat++){
    const player=randomUUID();
    db.prepare('INSERT INTO users(id,email,password,name,handle,role) VALUES(?,?,?,?,?,?)').run(player,`${player}@example.org`,PASS_HASH,`P ${seat}`,`p${player.slice(0,8)}`,'player');
    db.prepare('INSERT INTO registrations(tid,uid) VALUES(?,?)').run(tid,player);
    db.prepare('INSERT INTO team_members(team_id,tid,uid,role,created) VALUES(?,?,?,?,?)').run(teamId,tid,player,seat===1?'captain':'player',Date.now());
   }
  }
  for(let m=0;m<2;m++){
   const mid=randomUUID();
   db.prepare('INSERT INTO matches(id,tid,title,starts,room,kill_points,placement) VALUES(?,?,?,?,?,?,?)').run(mid,tid,`Match ${m+1}`,starts+m*600000,'',1,'[12,9,8,7,6,5,4,3,2,1]');
   db.prepare('INSERT INTO match_rooms(mid,tid,room_id,room_pass,note,sent,sent_at,status,updated) VALUES(?,?,?,?,?,?,?,?,?)').run(mid,tid,'778899','secret','',1,Date.now(),'finished',Date.now());
   const roster=db.prepare('SELECT id AS team_id FROM teams WHERE tid=? ORDER BY slot').all(tid);
   roster.forEach((row,i)=>{
    db.prepare('INSERT INTO team_results(mid,tid,team_id,position,place_pts,kills,score,submitted,submitter) VALUES(?,?,?,?,?,?,?,?,?)').run(mid,tid,row.team_id,i+1,i===0?12:9,4,20,Date.now(),owner);
    db.prepare('SELECT uid FROM team_members WHERE team_id=?').all(row.team_id).forEach((member,seat)=>{
     db.prepare('INSERT INTO results(mid,uid,position,kills,score,submitted,submitter) VALUES(?,?,?,?,?,?,?)').run(mid,member.uid,(i*4)+seat+1,seat,0,Date.now(),owner);
    });
   });
  }
  const viewer=db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get();
  db.prepare('INSERT INTO saved_tournaments(uid,tid,created) VALUES(?,?,?)').run(viewer.id,tid,Date.now());
  db.prepare('INSERT INTO reports(id,uid,target,body) VALUES(?,?,?,?)').run(randomUUID(),viewer.id,`tournament:${tid}`,'Fixture report');
  return {tid,title,mode,status};
 };
 const dependentRows=tid=>({
  tournaments:db.prepare('SELECT count(*) n FROM tournaments WHERE id=?').get(tid).n,
  registrations:db.prepare('SELECT count(*) n FROM registrations WHERE tid=?').get(tid).n,
  teams:db.prepare('SELECT count(*) n FROM teams WHERE tid=?').get(tid).n,
  team_members:db.prepare('SELECT count(*) n FROM team_members WHERE tid=?').get(tid).n,
  matches:db.prepare('SELECT count(*) n FROM matches WHERE tid=?').get(tid).n,
  match_rooms:db.prepare('SELECT count(*) n FROM match_rooms WHERE tid=?').get(tid).n,
  results:db.prepare('SELECT count(*) n FROM results r JOIN matches m ON m.id=r.mid WHERE m.tid=?').get(tid).n,
  team_results:db.prepare('SELECT count(*) n FROM team_results WHERE tid=?').get(tid).n,
  saved:db.prepare('SELECT count(*) n FROM saved_tournaments WHERE tid=?').get(tid).n,
  reports:db.prepare('SELECT count(*) n FROM reports WHERE target=?').get(`tournament:${tid}`).n
 });
 return {db,status,html,signup,directUser,uid,buildTournament,dependentRows};
}

const adminCookie=async app=>(await app.signup('owner','player',{email:'owner@example.org'})).cookie;

test('admin console lists every tournament with the data it keeps and can delete one permanently',async t=>{
 const app=await boot(t),admin=await adminCookie(app);
 const host=app.directUser('host','organizer'),moderator=app.directUser('mod','moderator'),player=app.directUser('fan','player');
 const cup=app.buildTournament({owner:host.uid,title:'Cleanup Cup Alpha'});
 const other=app.buildTournament({owner:host.uid,title:'Cleanup Cup Beta',status:'Published'});

 const console=await app.html('/admin',admin);
 assert.match(console,/id="managed-tournaments"/);
 assert.match(console,/Manage tournaments/);
 assert.match(console,/Cleanup Cup Alpha/, 'the cleanup table lists the event');
 assert.match(console,/action="\/admin\/tournaments\/delete"/);
 assert.match(console,new RegExp(`value="${cup.tid}"`));
 assert.match(console,/8 entries · 2 matches · 16 scores/);
 assert.match(console,/Confirm/);

 // Read-only filtering keeps the browser URL shareable.
 const filtered=await app.html('/admin?tq=Alpha&t=completed',admin);
 assert.match(filtered,/Cleanup Cup Alpha/);
 assert.doesNotMatch(filtered,/Cleanup Cup Beta/);
 const none=await app.html('/admin?tq=nothing-matches',admin);
 assert.match(none,/No tournaments match/);

 // Moderators keep moderation tools but never get tournament deletion.
 const staff=await app.html('/admin',moderator.cookie);
 assert.doesNotMatch(staff,/managed-tournaments/);
 assert.doesNotMatch(staff,/admin\/tournaments\/delete/);

 // Guard rails: confirmation, role and target existence.
 await app.status('/admin/tournaments/delete',400,{id:cup.tid},admin);
 await app.status('/admin/tournaments/delete',403,{id:cup.tid,confirm:'yes'},moderator.cookie);
 await app.status('/admin/tournaments/delete',403,{id:cup.tid,confirm:'yes'},player.cookie);
 await app.status('/admin/tournaments/delete',404,{id:'missing-tournament',confirm:'yes'},admin);
 assert.equal(app.dependentRows(cup.tid).tournaments,1,'failed attempts delete nothing');

 const removed=await app.status('/admin/tournaments/delete',303,{id:cup.tid,confirm:'yes',tp:'1'},admin);
 assert.equal(removed.headers.get('location'),'/admin?deleted=1&tp=1#managed-tournaments');
 assert.deepEqual(app.dependentRows(cup.tid),{tournaments:0,registrations:0,teams:0,team_members:0,matches:0,match_rooms:0,results:0,team_results:0,saved:0,reports:0});
 assert.equal(app.dependentRows(other.tid).tournaments,1,'other tournaments are untouched');
 assert.ok(app.db.prepare("SELECT 1 FROM audit WHERE action='admin delete tournament' AND target=?").get(cup.tid));

 const notice=await app.html('/admin?deleted=1',admin);
 assert.match(notice,/Tournament permanently deleted/);
 assert.doesNotMatch(notice,/Cleanup Cup Alpha/,'the deleted event leaves the cleanup table');
 assert.match(notice,/Cleanup Cup Beta/);

 // Repeat deletion is a clean 404, not a crash or a silent success.
 await app.status('/admin/tournaments/delete',404,{id:cup.tid,confirm:'yes'},admin);
});

test('admin cleanup reaches drafts and active events without exposing them publicly',async t=>{
 const app=await boot(t),admin=await adminCookie(app);
 const host=app.directUser('host2','organizer');
 const draft=app.buildTournament({owner:host.uid,title:'Hidden Draft',status:'Draft'});
 const live=app.buildTournament({owner:host.uid,title:'Live Lobby',status:'Ongoing'});

 const drafts=await app.html('/admin?t=drafts',admin);
 assert.match(drafts,/Hidden Draft/);assert.doesNotMatch(drafts,/Live Lobby/);
 assert.match(drafts,new RegExp(`value="${draft.tid}"`));
 const active=await app.html('/admin?t=active',admin);
 assert.match(active,/Live Lobby/);assert.doesNotMatch(active,/Hidden Draft/);

 // Drafts stay invisible to the public tournament list while listed for admins.
 assert.doesNotMatch(await app.html('/tournaments'),/Hidden Draft/);

 await app.status('/admin/tournaments/delete',303,{id:draft.tid,confirm:'yes'},admin);
 await app.status('/admin/tournaments/delete',303,{id:live.tid,confirm:'yes'},admin);
 assert.equal(app.dependentRows(draft.tid).tournaments,0);
 assert.equal(app.dependentRows(live.tid).tournaments,0);
});
