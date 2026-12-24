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
   .run(tid,owner,title,'Slot list test lobby',mode,Date.now()+3*3600000,Date.now()+2*3600000,capacity,'Play fair',Date.now(),`SLOT${String(++cupSeq).padStart(5,'0')}`,entryType);
  return {tid,path:`/tournaments/${tid}`};
 };
 const slotOf=(tid,handle)=>db.prepare('SELECT slot FROM registrations WHERE tid=? AND uid=?').get(tid,uid(handle))?.slot;
 const teamSlot=(tid,name)=>db.prepare('SELECT slot FROM teams WHERE tid=? AND lower(name)=lower(?)').get(tid,name)?.slot;
 return {db,req,status,html,signup,directUser,uid,count,cup,slotOf,teamSlot};
}

test('Solo join: pick a single-player slot, collisions rejected, every slot listed',async t=>{
 const app=await boot(t),{status,html,signup,cup,slotOf}=app;
 const host=app.directUser('host','organizer');
 const solo=cup({owner:host.uid,title:'Solo Slot Cup',mode:'Solo',entryType:'solo',capacity:48});
 const a=await signup('slotsa'),b=await signup('slotsb'),c=await signup('slotsc'),d=await signup('slotsd');

 // The join form is a radio slot picker: one slot per player, nothing taken yet.
 const before=await html(solo.path,a);
 assert.match(before,/Select your slot/);
 assert.match(before,/name="slot"/);
 assert.match(before,/value="48"/);
 assert.equal((before.match(/name="slot"/g)||[]).length,48,'every solo slot is offered');
 assert.equal((before.match(/name="slot" value="\d+" disabled/g)||[]).length,0,'no slot is taken yet');

 await status(`${solo.path}/join`,303,{slot:'7'},a);
 assert.equal(slotOf(solo.tid,'slotsa'),7,'the chosen slot is stored');
 await status(`${solo.path}/join`,409,{slot:'7'},b);
 await status(`${solo.path}/join`,400,{slot:'99'},b);
 await status(`${solo.path}/join`,303,{},b);
 assert.equal(slotOf(solo.tid,'slotsb'),1,'no choice falls back to the next free slot');
 await status(`${solo.path}/join`,303,{slot:'2'},c);
 assert.equal(slotOf(solo.tid,'slotsc'),2);

 // Taken slots are locked and show their holder; the public list numbers all 48.
 const page=await html(solo.path,a);
 assert.match(page,/You are registered/);
 assert.ok(!page.includes('name="slot"'),'the picker disappears once the player is registered');
 const spectator=await html(solo.path,d);
 assert.match(spectator,/class="slot-cell taken">\s*<input type="radio" name="slot" value="7" disabled/);
 assert.match(spectator,/class="slot-cell taken">\s*<input type="radio" name="slot" value="1" disabled/);
 assert.equal((spectator.match(/name="slot"/g)||[]).length,48,'every solo slot stays offered');
 const open=await html(solo.path);
 assert.equal((open.match(/board-cell taken/g)||[]).length,3,'three slots are filled');
 assert.equal((open.match(/board-cell open/g)||[]).length,45,'forty-five slots stay open');
 assert.match(open,/board-no">07</);
 assert.match(open,/id="participants"/);

 // Leaving frees the slot so it can be claimed again.
 await status(`${solo.path}/leave`,303,{},a);
 await status(`${solo.path}/join`,303,{slot:'7'},d);
 assert.equal(slotOf(solo.tid,'slotsd'),7,'the freed slot is handed out again');
});

test('Squad join: pick one of the 12 team slots, each holding 4 players',async t=>{
 const app=await boot(t),{status,html,cup,teamSlot,count}=app;
 const host=app.directUser('host','organizer');
 const squad=cup({owner:host.uid,title:'Squad Slot Cup',mode:'Squad',entryType:'teams',capacity:12});
 const captain=app.directUser('lead');
 const mates={};
 for(const h of ['mate2','mate3','mate4','mate5','mate6','mate7','mate8','mate9','mate10','mate11','mate12'])mates[h]=app.directUser(h);
 const roster=(name,m1,m2,m3)=>({team_name:name,mate_1:m1,mate_2:m2,mate_3:m3});

 // 12 selectable team slots, four player seats each, nothing claimed yet.
 const before=await html(squad.path,captain.cookie);
 assert.match(before,/slot-grid team/);
 assert.equal((before.match(/class="slot-cell team-slot/g)||[]).length,12,'twelve squad slots');
 assert.equal((before.match(/class="seat open"/g)||[]).length,48,'4 × 12 open player seats');
 assert.match(before,/Pick which of the 12 squads your squad takes/);

 await status(`${squad.path}/join`,303,{...roster('Squad Alpha','mate2','mate3','mate4'),slot:'7'},captain.cookie);
 assert.equal(teamSlot(squad.tid,'Squad Alpha'),7,'the chosen team slot is stored');
 assert.equal(count('SELECT count(*) n FROM team_members WHERE tid=?',squad.tid),4,'four players fill the slot');

 await status(`${squad.path}/join`,409,{...roster('Squad Beta','mate6','mate7','mate8'),slot:'7'},mates.mate5.cookie);
 await status(`${squad.path}/join`,400,{...roster('Squad Ghost','mate10','mate11','mate12'),slot:'13'},mates.mate9.cookie);
 await status(`${squad.path}/join`,303,{...roster('Squad Beta','mate6','mate7','mate8')},mates.mate5.cookie);
 assert.equal(teamSlot(squad.tid,'Squad Beta'),1,'no choice falls back to the next free team slot');

 // The public list renders all 12 slots: 2 filled, 10 still open.
 const page=await html(squad.path);
 assert.equal((page.match(/<article class="team-entry squad"/g)||[]).length,2);
 assert.equal((page.match(/class="team-entry squad empty-slot"/g)||[]).length,10);
 assert.match(page,/Open squad slot/);
 assert.match(page,/Squad Alpha/);
});

test('Admin panel: every tournament links to its own slot list',async t=>{
 const app=await boot(t),{status,html,signup,cup}=app;
 const admin=await signup('boss','player',{email:'owner@example.org'});
 const player=await signup('plainviewer');
 const host=app.directUser('host','organizer');
 const solo=cup({owner:host.uid,title:'Admin Slot Cup',mode:'Solo',entryType:'solo',capacity:48});
 const squad=cup({owner:host.uid,title:'Admin Squad Cup',mode:'Squad',entryType:'teams',capacity:12});
 const first=await signup('firstjoin'),second=await signup('secondjoin');
 await status(`${solo.path}/join`,303,{slot:'3'},first);
 await status(`${solo.path}/join`,303,{},second);

 // The cleanup table links each row to its slot sheet.
 const consoleHtml=await html('/admin',admin);
 assert.match(consoleHtml,/Slot list/);
 assert.match(consoleHtml,new RegExp(`href="/admin/tournaments/${solo.tid}"`));
 assert.match(consoleHtml,new RegExp(`href="/admin/tournaments/${squad.tid}"`));

 const sheet=await html(`/admin/tournaments/${solo.tid}`,admin);
 assert.match(sheet,/Back to admin console/);
 assert.match(sheet,/Slot list/);
 assert.match(sheet,/Admin \/ lobby slots/);
 assert.match(sheet,/Admin Slot Cup/);
 assert.equal((sheet.match(/board-cell taken/g)||[]).length,2,'both joiners appear in their slots');
 assert.match(sheet,/board-no">Slot 03</);
 assert.match(sheet,/2<small> \/ 48/);

 const squadSheet=await html(`/admin/tournaments/${squad.tid}`,admin);
 assert.equal((squadSheet.match(/board-cell team-board/g)||[]).length,12,'all twelve team slots listed');
 assert.equal((squadSheet.match(/board-p empty/g)||[]).length,48,'every open player seat is shown');
 assert.match(squadSheet,/Open squad slot/);

 // Access: staff only, and only for real tournaments.
 await status(`/admin/tournaments/${solo.tid}`,303);
 await status(`/admin/tournaments/${solo.tid}`,403,null,player);
 await status(`/admin/tournaments/${randomUUID()}`,404,null,admin);
});

test('Open-for-random joins without a slot still take distinct player slots',async t=>{
 const app=await boot(t),{db,status,signup,cup}=app;
 const host=app.directUser('host','organizer');
 const random=cup({owner:host.uid,title:'Random Slot Cup',mode:'Squad',entryType:'random',capacity:48});
 const players=await Promise.all(Array.from({length:6},(_,i)=>signup(`rnd${i}`)));
 for(const p of players)await status(`${random.path}/join`,303,{},p);
 const slots=db.prepare('SELECT slot FROM registrations WHERE tid=? ORDER BY slot').all(random.tid).map(r=>r.slot);
 assert.deepEqual(slots,[1,2,3,4,5,6],'auto-grouped entries still take distinct player slots');
 assert.ok(db.prepare('SELECT count(*) n FROM teams WHERE tid=?').get(random.tid).n>0,'random groups still form');
});
