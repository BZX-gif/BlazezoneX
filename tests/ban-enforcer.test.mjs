import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createApp} from '../server.mjs';
import {BAN_ENFORCER,BAN_NOTICE_KEEP,banLineFor} from '../lib/ban-enforcer.mjs';

const PASSWORD='a proper test password';
const PASS_HASH=`${'0'.repeat(32)}:${'0'.repeat(128)}`;
const script=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');

async function boot(t){
 const {server,db}=createApp(':memory:','',{adminEmail:'owner@example.org'});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();db.close();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const user=(handle,name,role='player')=>{
  const uid=randomUUID(),token=createHash('sha256').update(`tok:${handle}`).digest('hex');
  db.prepare('INSERT INTO users(id,email,password,name,handle,role) VALUES(?,?,?,?,?,?)').run(uid,`${handle}@example.org`,PASS_HASH,name,handle,role);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),uid,Date.now()+3600000);
  return {uid,cookie:`bzx=${token}`};
 };
 const banViaAdmin=async(admin,handle,reason='')=>{
  const r=await fetch(origin+'/admin/users/ban',{method:'POST',redirect:'manual',headers:{cookie:admin.cookie,origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({handle,reason,confirm:'yes'})});
  await r.text();return r;
 };
 return {db,origin,user,banViaAdmin};
}
function jsdomFor(t,page,url){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 return {errors,dom:new JSDOM(page,{url,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc})};
}
async function waitFor(fn,ms=4000){
 const t0=Date.now();
 while(Date.now()-t0<ms){if(fn())return;await new Promise(r=>setTimeout(r,25));}
 assert.fail('waitFor timed out');
}

test('Victor is one shared portrait with ego lines, and notices stay pruned to the newest rows',async t=>{
 assert.equal(BAN_ENFORCER.name,'Victor Kane');
 assert.ok(BAN_ENFORCER.lines.length>=5&&BAN_ENFORCER.lines.some(l=>l.includes('{name}')),'ego lines carry the banned name slot');
 assert.equal(BAN_NOTICE_KEEP,25);
 assert.equal(banLineFor({id:1,name:'Rohan'}),BAN_ENFORCER.lines[1].split('{name}').join('Rohan'));
 assert.equal(banLineFor({id:1,name:'Rohan'}),banLineFor({id:1,name:'Rohan'}),'the line is stable per notice');
 const file=new URL(`../public/${BAN_ENFORCER.image}`,import.meta.url);
 const bytes=readFileSync(file);
 assert.equal(bytes.subarray(0,4).toString('hex'),'89504e47',`${BAN_ENFORCER.image} is a transparent PNG`);
 assert.equal(bytes.readUInt32BE(20),640,'portrait is 640 tall like the hosts');
 assert.ok(statSync(file).size<600000,'one shared portrait, web-sized');

 const {db,origin,user,banViaAdmin}=await boot(t);
 const admin=user('bossman','Boss','admin');
 user('cheater1','Rohan Cheat');
 /* Flood the table directly, then one real ban: storage must end pruned to
    the newest BAN_NOTICE_KEEP rows, newest first. */
 const ins=db.prepare('INSERT INTO ban_notices(name,handle,reason,created) VALUES(?,?,?,?)');
 for(let i=0;i<30;i++)ins.run(`Filler ${i}`,`filler${i}`,'',Date.now()-i);
 const r=await banViaAdmin(admin,'cheater1','Aimbot in finals');
 assert.equal(r.status,303,'admin ban redirects back to the console');
 const count=Number(db.prepare('SELECT count(*) n FROM ban_notices').get().n);
 assert.equal(count,BAN_NOTICE_KEEP,'older notices are pruned so storage never bloats');
 const kept=db.prepare('SELECT name FROM ban_notices ORDER BY id ASC LIMIT 1').get();
 assert.notEqual(kept.name,'Filler 0','the oldest notice was freed');
 assert.ok(db.prepare("SELECT 1 FROM ban_notices WHERE handle='cheater1'").get(),'the fresh ban notice is kept');
});

test('an admin ban stores one notice every screen can read, and the banned sessions die',async t=>{
 const {db,origin,user,banViaAdmin}=await boot(t);
 const admin=user('bossman','Boss','admin');
 const player=user('cheater1','Rohan Cheat');
 const r=await banViaAdmin(admin,'cheater1','Aimbot in finals');
 assert.equal(r.status,303);
 assert.equal(Number(db.prepare("SELECT banned FROM users WHERE handle='cheater1'").get().banned),1,'account is banned');
 assert.equal(Number(db.prepare('SELECT count(*) n FROM sessions WHERE uid=?').get(player.uid).n),0,'every session revoked');

 const res=await fetch(origin+'/api/ban-notices?after=0');
 assert.equal(res.status,200,'guests can read the notice feed too');
 const body=await res.json();
 assert.equal(body.enforcer.name,'Victor Kane');
 assert.equal(body.enforcer.image,'host-victor.png');
 assert.equal(body.notices.length,1);
 const [n]=body.notices;
 assert.equal(n.name,'Rohan Cheat','the notice names the banned account');
 assert.equal(n.handle,'cheater1');
 assert.equal(n.reason,'Aimbot in finals');
 assert.equal(n.line,banLineFor(n),'the server deals Victor’s ego line');

 const later=await (await fetch(origin+`/api/ban-notices?after=${n.id}`)).json();
 assert.deepEqual(later.notices,[],'a browser that saw it never sees it again');

 const img=await fetch(origin+'/host-victor.png');
 assert.equal(img.status,200);await img.arrayBuffer();
 const css=await (await fetch(origin+'/style.css')).text();
 assert.ok(css.includes('.ban-overlay')&&css.includes('banFlicker'),'the red-lightning overlay styles ship with the site');
});

test('Victor takes over the screen once — for online players and for those who were offline',async t=>{
 const {db,origin}=await boot(t);
 db.prepare('INSERT INTO ban_notices(name,handle,reason,created) VALUES(?,?,?,?)').run('Offline Cheat','offlinecheat','Wallhack',Date.now());
 const page=await (await fetch(origin+'/')).text();
 const {dom,errors}=jsdomFor(t,page,origin+'/');
 const w=dom.window;
 w.localStorage.setItem('bzxBanSeen','0'); /* this browser was offline for the ban */
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.eval(script);
 t.after(()=>{w.close();assert.deepEqual(errors,[]);});

 await waitFor(()=>w.document.querySelector('.ban-overlay'));
 const root=w.document.querySelector('.ban-overlay');
 assert.equal(root.querySelector('.ban-name').textContent,'Offline Cheat','the notice names the banned account');
 assert.equal(root.querySelector('.ban-victor').getAttribute('src'),'/host-victor.png','Victor stands in his black suit');
 assert.equal(root.querySelectorAll('.ban-bolt').length,3,'red lightning bolts frame the screen');
 assert.match(root.querySelector('.ban-by').textContent,/Victor Kane/);
 assert.ok(root.querySelector('.ban-line').textContent.length>2,'his ego line is on screen');

 await new Promise(r=>setTimeout(r,1500));
 assert.ok(w.document.querySelector('.ban-overlay'),'Victor stays on screen until clicked — no auto-dismiss');
 root.click();
 await waitFor(()=>!w.document.querySelector('.ban-overlay'));
 assert.equal(w.localStorage.getItem('bzxBanSeen'),String(db.prepare('SELECT max(id) id FROM ban_notices').get().id),'only the seen id is remembered');
 /* Coming back (visibility check) does not replay it. */
 w.document.dispatchEvent(new w.Event('visibilitychange'));
 await new Promise(r=>setTimeout(r,400));
 assert.equal(w.document.querySelector('.ban-overlay'),null,'shown exactly once, then never again');
});

test('a first-time visitor sees only the latest ban, not a queue of history',async t=>{
 const {db,origin}=await boot(t);
 const ins=db.prepare('INSERT INTO ban_notices(name,handle,reason,created) VALUES(?,?,?,?)');
 ins.run('First Cheat','firstcheat','',Date.now()-2000);
 ins.run('Second Cheat','secondcheat','',Date.now()-1000);
 ins.run('Third Cheat','thirdcheat','',Date.now());
 const page=await (await fetch(origin+'/')).text();
 const {dom,errors}=jsdomFor(t,page,origin+'/');
 const w=dom.window;
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.eval(script);
 t.after(()=>{w.close();assert.deepEqual(errors,[]);});

 await waitFor(()=>w.document.querySelector('.ban-overlay'));
 assert.equal(w.document.querySelector('.ban-name').textContent,'Third Cheat','only the freshest ban interrupts a new visitor');
 w.document.querySelector('.ban-overlay').click();
 await waitFor(()=>!w.document.querySelector('.ban-overlay'));
 assert.equal(w.localStorage.getItem('bzxBanSeen'),String(db.prepare('SELECT max(id) id FROM ban_notices').get().id));
 await new Promise(r=>setTimeout(r,400));
 assert.equal(w.document.querySelector('.ban-overlay'),null,'no backlog queue follows');
});
