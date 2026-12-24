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
 const html=async(path,cookie='')=>(await status(path,200,null,cookie)).text();
 const signup=async(handle,role='player',extra={})=>{
  const r=await status('/signup',303,{handle,role,name:handle,email:`${handle}@example.org`,password:PASSWORD,...(role==='organizer'?{org_name:`${handle} Ops`}:{}),...extra});
  return r.headers.get('set-cookie').split(';')[0];
 };
 const directUser=(handle,role='player')=>{
  const uid=randomUUID(),token=createHash('sha256').update(`tok:${handle}`).digest('hex');
  db.prepare('INSERT INTO users(id,email,password,name,handle,role) VALUES(?,?,?,?,?,?)').run(uid,`${handle}@example.org`,PASS_HASH,handle,handle,role);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),uid,Date.now()+3600000);
  return {uid,cookie:`bzx=${token}`,handle};
 };
 const uid=handle=>db.prepare('SELECT id FROM users WHERE handle=?').get(handle).id;
 const count=(sql,...params)=>Number(db.prepare(sql).get(...params).n);
 let cupSeq=0;
 const cup=({owner,title,mode='Solo',entryType='solo',capacity=48})=>{
  const tid=randomUUID();
  db.prepare("INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,status,created,code,private,entry_type) VALUES(?,?,?,?,?,?,?,?,?,'Published',?,?,0,?)")
   .run(tid,owner,title,'Ban flow test lobby',mode,Date.now()+3*3600000,Date.now()+2*3600000,capacity,'Play fair',Date.now(),`BAN${String(++cupSeq).padStart(4,'0')}`,entryType);
  return {tid,path:`/tournaments/${tid}`};
 };
 /** A team roster written straight to the table, e.g. a captain on their own. */
 const roster=(tid,name,slot,members)=>{
  const teamId=randomUUID();
  db.prepare('INSERT INTO teams(id,tid,name,captain,slot,size,random,created) VALUES(?,?,?,?,?,?,0,?)').run(teamId,tid,name,uid(members[0]),slot,members.length,Date.now());
  members.forEach((h,i)=>db.prepare('INSERT INTO team_members(team_id,tid,uid,role,created) VALUES(?,?,?,?,?)').run(teamId,tid,uid(h),i?'player':'captain',Date.now()+i));
  for(const h of members)db.prepare('INSERT INTO registrations(tid,uid,slot) VALUES(?,?,NULL)').run(tid,uid(h));
  return teamId;
 };
 /** A session cookie issued straight to the table (a leftover login). */
 const leftoverSession=handle=>{
  const token=createHash('sha256').update(`left:${handle}`).digest('hex');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),uid(handle),Date.now()+3600000);
  return `bzx=${token}`;
 };
 const terminal=async(cmd,cookie)=>{
  const r=await req('/admin/terminal',{cmd,format:'json'},cookie);
  if(r.status!==200)return {status:r.status,lines:[]};
  return {status:r.status,lines:(await r.json()).lines||[]};
 };
 return {db,req,status,html,signup,directUser,uid,count,cup,roster,leftoverSession,terminal};
}

const adminCookie=async app=>app.signup('boss','player',{email:'owner@example.org'});

test('admin console is its own command-center page with code rain and a terminal',async t=>{
 const app=await boot(t),{html}=app,admin=await adminCookie(app);
 const page=await html('/admin',admin);
 // New chrome: revolving code, prompt and a working console.
 assert.match(page,/class="code-rain"/);
 assert.match(page,/rain-col/);
 assert.match(page,/console-prompt/);
 assert.match(page,/bzx@arena:~\$/);
 assert.match(page,/id="admin-terminal"/);
 assert.match(page,/data-terminal-form/);
 assert.match(page,/action="\/admin\/terminal"/);
 assert.match(page,/id="admin-users"/);
 assert.match(page,/action="\/admin\/users\/ban"/);
 // Everything the console already promised still ships.
 assert.match(page,/Compete, recruit, host, approve organizers/);
 assert.match(page,/Organizer access requests/);
 assert.match(page,/Audit log/);
 assert.match(page,/id="managed-tournaments"/);
 assert.match(page,/Manage tournaments/);
 // Moderators get the terminal but never the ban controls.
 const moderator=app.directUser('mod','moderator');
 const staff=await html('/admin',moderator.cookie);
 assert.match(staff,/id="admin-terminal"/);
 assert.doesNotMatch(staff,/id="admin-users"/);
 assert.doesNotMatch(staff,/action="\/admin\/users\/ban"/);
});

test('banning locks the account out and frees every lobby slot for other players',async t=>{
 const app=await boot(t),{db,status,signup,directUser,uid,count,cup,roster,leftoverSession}=app;
 const admin=await adminCookie(app);
 const host=directUser('host','organizer');
 const solo=cup({owner:host.uid,title:'Ban Solo Cup',mode:'Solo',entryType:'solo',capacity:48});
 const squad=cup({owner:host.uid,title:'Ban Squad Cup',mode:'Squad',entryType:'teams',capacity:12});
 const victim=await signup('victim');
 await status(`${solo.path}/join`,303,{slot:'5'},victim);
 // The victim captains a one-person squad at team slot 4; slot 2 is an untouched squad.
 roster(squad.tid,'Lone Wolves',4,['victim']);
 for(const h of ['p1','p2','p3','p4'])directUser(h);
 roster(squad.tid,'Untouched',2,['p1','p2','p3','p4']);
 assert.equal(count('SELECT count(*) n FROM registrations WHERE uid=?',uid('victim')),2,'one solo slot plus the squad roster row');
 assert.equal(count('SELECT count(*) n FROM teams WHERE tid=? AND name=?',squad.tid,'Lone Wolves'),1);

 // Ban from the console: sessions die, slots are handed back.
 await status('/admin/users/ban',303,{handle:'victim',confirm:'yes',reason:'ranking abuse'},admin);
 assert.equal(db.prepare('SELECT banned FROM users WHERE handle=?').get('victim').banned,1);
 assert.equal(db.prepare('SELECT ban_reason FROM users WHERE handle=?').get('victim').ban_reason,'ranking abuse');
 assert.equal(count('SELECT count(*) n FROM sessions WHERE uid=?',uid('victim')),0,'every session is revoked');
 assert.equal(count('SELECT count(*) n FROM registrations WHERE uid=?',uid('victim')),0,'the solo slot is released');
 assert.equal(count('SELECT count(*) n FROM teams WHERE tid=? AND name=?',squad.tid,'Lone Wolves'),0,'the emptied team slot is released');
 assert.equal(count('SELECT count(*) n FROM teams WHERE tid=? AND name=?',squad.tid,'Untouched'),1,'other squads are untouched');
 assert.equal(count('SELECT count(*) n FROM team_members WHERE tid=?',squad.tid),4,'the untouched roster keeps its four players');
 assert.ok(db.prepare("SELECT 1 FROM audit WHERE action LIKE 'ban user%' AND target=?").get(uid('victim')),'the ban is audited');

 // Sign-in is refused while banned, and a leftover cookie is ignored.
 await status('/login',403,{email:'victim@example.org',password:PASSWORD});
 await status('/dashboard',303,null,leftoverSession('victim'));

 // The released solo slot goes to the next player, the released team slot to the next captain.
 const taker=await signup('taker');
 await status(`${solo.path}/join`,303,{slot:'5'},taker);
 assert.equal(db.prepare('SELECT u.handle FROM registrations r JOIN users u ON u.id=r.uid WHERE r.tid=? AND r.slot=?').get(solo.tid,5).handle,'taker');
 const mates={};
 for(const h of ['qm1','qm2','qm3','qm4','rm1','rm2','rm3','rm4'])mates[h]=directUser(h);
 await status(`${squad.path}/join`,303,{team_name:'Fresh Squad',mate_1:'qm2',mate_2:'qm3',mate_3:'qm4',slot:'4'},taker);
 assert.equal(count('SELECT count(*) n FROM teams WHERE tid=? AND name=?',squad.tid,'Fresh Squad'),1);
 // Slot 2 is still held by the untouched squad, so a new captain cannot claim it.
 await status(`${squad.path}/join`,409,{team_name:'Late Squad',mate_1:'rm2',mate_2:'rm3',mate_3:'rm4',slot:'2'},mates.rm1.cookie);
 assert.equal(count('SELECT count(*) n FROM teams WHERE tid=? AND name=?',squad.tid,'Untouched'),1);

 // Unbanning restores sign-in, but the released slots stay released.
 await status('/admin/users/unban',303,{handle:'victim'},admin);
 assert.equal(db.prepare('SELECT banned FROM users WHERE handle=?').get('victim').banned,0);
 await status('/login',303,{email:'victim@example.org',password:PASSWORD});
 assert.equal(count('SELECT count(*) n FROM registrations WHERE uid=?',uid('victim')),0,'a ban is not rolled back by unbanning');
});

test('the console terminal runs admin commands, including ban and unban',async t=>{
 const app=await boot(t),{db,status,signup,directUser,uid,terminal}=app;
 const admin=await adminCookie(app);
 const player=await signup('plain');
 const rogue=directUser('rogue');

 const help=await terminal('help',admin);
 assert.equal(help.status,200);
 assert.ok(help.lines.some(l=>l.text.includes('ban <handle>')));
 assert.ok(help.lines.some(l=>l.text.includes('slots <id')));

 const stats=await terminal('stats',admin);
 assert.ok(stats.lines.some(l=>/\busers\b/.test(l.text)));

 const nope=await terminal('frobnicate',admin);
 assert.equal(nope.lines[0].kind,'err');
 assert.match(nope.lines[0].text,/Unknown command/);

 const slots=await terminal('slots',admin);
 assert.equal(slots.lines[0].kind,'err','slots needs an argument');

 const listed=await terminal('users rogue',admin);
 assert.ok(listed.lines.some(l=>l.text.includes('@rogue')));

 // Ban straight from the prompt, then undo it.
 const banned=await terminal('ban rogue ranking abuse',admin);
 assert.equal(banned.lines[0].kind,'ok');
 assert.equal(db.prepare('SELECT banned FROM users WHERE handle=?').get('rogue').banned,1);
 const freed=await terminal('unban rogue',admin);
 assert.equal(freed.lines[0].kind,'ok');
 assert.equal(db.prepare('SELECT banned FROM users WHERE handle=?').get('rogue').banned,0);

 // Without JS the same form posts a transcript page instead of JSON.
 const transcript=await status('/admin/terminal',200,{cmd:'help'},admin);
 const body=await transcript.text();
 assert.match(body,/Command output/);
 assert.match(body,/bzx@arena:~\$ help/);

 // Staff may look around; only admins may ban, and never from outside the console.
 const mod=directUser('mod','moderator');
 const modBan=await terminal('ban rogue',mod.cookie);
 assert.equal(modBan.lines[0].kind,'err');
 assert.match(modBan.lines[0].text,/Only platform admins/);
 await status('/admin/terminal',403,{cmd:'help',format:'json'},player);
 assert.equal(db.prepare('SELECT banned FROM users WHERE handle=?').get('rogue').banned,0);
});

test('only platform admins can ban, never themselves, and never without confirming',async t=>{
 const app=await boot(t),{status,signup,directUser}=app;
 const admin=await adminCookie(app);
 const player=await signup('plain');
 const mod=directUser('mod','moderator');
 const target=directUser('target');

 await status('/admin/users/ban',403,{handle:'target',confirm:'yes'},player);
 await status('/admin/users/ban',403,{handle:'target',confirm:'yes'},mod.cookie);
 await status('/admin/users/ban',403,{handle:'boss',confirm:'yes'},admin);
 await status('/admin/users/ban',400,{handle:'target'},admin);
 await status('/admin/users/ban',404,{handle:'nobodyhere',confirm:'yes'},admin);
 await status('/admin/users/ban',303,{},'');
 await status('/admin/users/unban',403,{handle:'target'},player);
});
