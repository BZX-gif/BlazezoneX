import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createApp} from '../server.mjs';
import {BAN_ENFORCER,BAN_NOTICE_KEEP,ANNOUNCEMENT_KEEP,banLineFor} from '../lib/ban-enforcer.mjs';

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
 const announceFile=new URL(`../public/${BAN_ENFORCER.announceImage}`,import.meta.url);
 const announceBytes=readFileSync(announceFile);
 assert.equal(BAN_ENFORCER.announceImage,'host-victor-announce.png');
 assert.equal(announceBytes.subarray(0,4).toString('hex'),'89504e47','the announcing pose is a transparent PNG');
 assert.equal(announceBytes.readUInt32BE(20),640,'the announcing pose is 640 tall');
 assert.ok(statSync(announceFile).size<600000&&ANNOUNCEMENT_KEEP===25,'one shared announce pose, web-sized, notices pruned');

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

test('admins write announcements in the console block and Victor reads them back pruned',async t=>{
 const {db,origin,user}=await boot(t);
 const admin=user('bossman','Boss','admin');
 const adminPage=await (await fetch(origin+'/admin',{headers:{cookie:admin.cookie}})).text();
 assert.ok(adminPage.includes('id="admin-announcements"')&&adminPage.includes('action="/admin/announcements"'),'admin console carries Victor’s announcement block');
 const post=async(title,body)=>{
  const r=await fetch(origin+'/admin/announcements',{method:'POST',redirect:'manual',headers:{cookie:admin.cookie,origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({title,body})});
  await r.text();return r;
 };
 const ins=db.prepare('INSERT INTO announcements(title,body,by_name,created) VALUES(?,?,?,?)');
 for(let i=0;i<30;i++)ins.run(`Filler ${i}`,'x','Boss',Date.now()-i);
 const r=await post('Grand Finals Tonight','Be there at 7 PM sharp — lobby doors open early.');
 assert.equal(r.status,303,'sending redirects back to the console block');
 assert.equal(Number(db.prepare('SELECT count(*) n FROM announcements').get().n),ANNOUNCEMENT_KEEP,'older announcements are pruned so storage never bloats');
 const maxId=Number(db.prepare('SELECT max(id) id FROM announcements').get().id);
 const res=await fetch(origin+`/api/announcements?after=${maxId-1}`);
 assert.equal(res.status,200);
 const body=await res.json();
 assert.equal(body.enforcer.image,'host-victor-announce.png','Victor presents in his announcing pose');
 assert.equal(body.announcements.length,1);
 const [a]=body.announcements;
 assert.equal(a.title,'Grand Finals Tonight');
 assert.match(a.body,/7 PM/);
 assert.equal(a.by,'Boss');
 const later=await (await fetch(origin+`/api/announcements?after=${a.id}`)).json();
 assert.deepEqual(later.announcements,[],'a browser that saw it never sees it again');
 const css=await (await fetch(origin+'/style.css')).text();
 assert.ok(css.includes('.ann-overlay')&&css.includes('annPageFall')&&css.includes('annFold'),'the premium-blue newspaper styles ship with the site');
});

test('Victor presents an announcement in premium blue on a click-to-close screen, exactly once',async t=>{
 const {db,origin}=await boot(t);
 db.prepare('INSERT INTO announcements(title,body,by_name,created) VALUES(?,?,?,?)').run('Grand Finals Tonight','Be there at 7 PM sharp — lobby doors open early.','Boss',Date.now());
 const page=await (await fetch(origin+'/')).text();
 const {dom,errors}=jsdomFor(t,page,origin+'/');
 const w=dom.window;
 w.localStorage.setItem('bzxAnnSeen','0'); /* offline when it was sent */
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.eval(script);
 t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 await waitFor(()=>w.document.querySelector('.ann-overlay'));
 const root=w.document.querySelector('.ann-overlay');
 assert.equal(root.querySelector('.ann-title').textContent,'Grand Finals Tonight');
 assert.match(root.querySelector('.ann-body').textContent,/7 PM/);
 assert.equal(root.querySelector('.ann-victor').getAttribute('src'),'/host-victor-announce.png','Victor presents in his announcing pose');
 assert.ok(root.querySelectorAll('.ann-page').length>=5,'newspaper front pages drift down around him');
 assert.ok(root.querySelector('.ann-ticker-track'),'a live news ticker runs along the bottom');
 assert.ok(root.querySelector('.ann-glow'),'a premium blue glow backs the screen');
 assert.equal(w.document.querySelector('.ban-overlay'),null,'the red ban screen stays out of an announcement');
 root.click();
 assert.ok(root.classList.contains('leaving'),'the fold-away closing animation starts on click');
 await waitFor(()=>!w.document.querySelector('.ann-overlay'));
 assert.equal(w.localStorage.getItem('bzxAnnSeen'),String(db.prepare('SELECT max(id) id FROM announcements').get().id),'only the seen id is remembered');
 w.document.dispatchEvent(new w.Event('visibilitychange'));
 await new Promise(r=>setTimeout(r,400));
 assert.equal(w.document.querySelector('.ann-overlay'),null,'shown exactly once, then freed');
});

test('admins crown champions from the inbox: solo one name, squad four names, same feed',async t=>{
 const {db,origin,user}=await boot(t);
 const admin=user('bossman','Boss','admin');
 const adminPage=await (await fetch(origin+'/admin',{headers:{cookie:admin.cookie}})).text();
 assert.ok(adminPage.includes('id="admin-champion"')&&adminPage.includes('action="/admin/champion"'),'admin console carries the champion inbox');
 const post=async(data)=>{
  const r=await fetch(origin+'/admin/champion',{method:'POST',redirect:'manual',headers:{cookie:admin.cookie,origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(data)});
  await r.text();return r;
 };
 const solo=await post({title:'Friday Solo Cup',format:'solo',winner1:'SoloStar',body:'Undefeated run.'});
 assert.equal(solo.status,303,'crowning redirects back to the champion inbox');
 const short=await post({title:'Friday Squad Cup',format:'squad',winner1:'AaravOP',winner2:'RitikX',winner3:'SahilGod',winner4:''});
 assert.equal(short.status,400,'a squad crown needs all four names');
 const dup=await post({title:'Friday Squad Cup',format:'squad',winner1:'AaravOP',winner2:'aaravop',winner3:'SahilGod',winner4:'TusharYT'});
 assert.equal(dup.status,400,'duplicate names are rejected');
 const squad=await post({title:'Friday Squad Cup',format:'squad',winner1:'AaravOP',winner2:'RitikX',winner3:'SahilGod',winner4:'TusharYT',body:'Clean sweep.'});
 assert.equal(squad.status,303);
 const rows=db.prepare("SELECT kind,winners FROM announcements WHERE kind='champion' ORDER BY id").all();
 assert.equal(rows.length,2,'champions ride the same pruned announcements table — no new storage');
 assert.deepEqual(String(rows[0].winners).split('\n'),['SoloStar']);
 assert.equal(String(rows[1].winners).split('\n').length,4);
 const feed=await (await fetch(origin+'/api/announcements?after=0')).json();
 const champ=feed.announcements.find(a=>a.kind==='champion'&&a.format==='squad');
 assert.ok(champ&&champ.winners.length===4&&champ.winners[0]==='AaravOP','the feed carries the crowned squad');
});

test('Victor crowns the solo winner, then the squad of four, each click-to-close',async t=>{
 const {db,origin}=await boot(t);
 const ins=db.prepare('INSERT INTO announcements(title,body,by_name,kind,winners,created) VALUES(?,?,?,?,?,?)');
 ins.run('Friday Solo Cup','Undefeated run.','Boss','champion','SoloStar',Date.now());
 ins.run('Friday Squad Cup','Clean sweep.','Boss','champion','AaravOP\nRitikX\nSahilGod\nTusharYT',Date.now()+1);
 const page=await (await fetch(origin+'/')).text();
 const {dom,errors}=jsdomFor(t,page,origin+'/');
 const w=dom.window;
 w.localStorage.setItem('bzxAnnSeen','0'); /* was offline for both coronations */
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.eval(script);
 t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 await waitFor(()=>w.document.querySelector('.ann-overlay'));
 assert.equal(w.document.querySelector('.ann-champ-name').textContent,'SoloStar','the solo champion takes the stage alone');
 assert.match(w.document.querySelector('.ann-eyebrow').textContent,/Solo champion/);
 assert.ok(w.document.querySelectorAll('.ann-confetti').length>=20,'champion confetti rains down');
 assert.ok(w.document.querySelector('.ann-crown svg'),'the crown drops in');
 assert.ok(w.document.querySelector('.ann-overlay').classList.contains('ann-champ'),'the premium-mix champion palette is on');
 assert.equal(w.document.querySelectorAll('.ann-spot').length,2,'spotlight beams cross the stage');
 assert.equal(w.document.querySelector('.ann-page'),null,'newspaper pages stand down for a champion');
 w.document.querySelector('.ann-overlay').click();
 await waitFor(()=>w.document.querySelectorAll('.ann-champ-card').length===4);
 assert.match(w.document.querySelector('.ann-eyebrow').textContent,/Champion squad/);
 assert.deepEqual([...w.document.querySelectorAll('.ann-champ-card')].map(c=>c.textContent.replace(/^#\d/,'' )),['AaravOP','RitikX','SahilGod','TusharYT'],'all four squad winners are crowned by name');
 w.document.querySelector('.ann-overlay').click();
 await waitFor(()=>!w.document.querySelector('.ann-overlay'));
 assert.equal(w.localStorage.getItem('bzxAnnSeen'),String(db.prepare('SELECT max(id) id FROM announcements').get().id));
});
