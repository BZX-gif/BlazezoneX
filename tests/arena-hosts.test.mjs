import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createApp} from '../server.mjs';
import {loadAssets} from '../lib/media.mjs';
import {ARENA_HOSTS,HOST_IDS,hostContextForPath,pickHostLine,fillHostLine} from '../lib/arena-hosts.mjs';

const PASSWORD='a proper test password';
const PASS_HASH=`${'0'.repeat(32)}:${'0'.repeat(128)}`;
const script=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');

test('hosts are three distinct women with lines for every context and small portraits',()=>{
 assert.deepEqual(HOST_IDS,['aanya','zara','meera']);
 assert.equal(new Set(HOST_IDS.map(id=>ARENA_HOSTS[id].image)).size,3);
 for(const id of HOST_IDS){
  const host=ARENA_HOSTS[id];
  assert.ok(host.name&&host.role&&host.alt,id);
  for(const ctx of ['home','tournaments','tournament','squads','rankings','community','dashboard','other']){
   assert.ok(Array.isArray(host.lines[ctx])&&host.lines[ctx].length>=2,`${id}.${ctx} needs at least two lines`);
  }
  const file=new URL(`../public/${host.image}`,import.meta.url);
  const size=statSync(file).size;
  assert.ok(size>10000&&size<200000,`${host.image} should be a web-sized cut-out (${size} bytes)`);
  assert.equal(readFileSync(file).subarray(0,4).toString('hex'),'89504e47',`${host.image} is a transparent PNG`);
 }
});

test('route mapping puts Aanya on home, Zara on tournaments and Meera on squads/rankings',()=>{
 assert.deepEqual(hostContextForPath('/'),{context:'home',hostId:'aanya',hidden:false});
 assert.equal(hostContextForPath('/tournaments').hostId,'zara');
 assert.deepEqual(hostContextForPath('/tournaments/cup-1'),{context:'tournament',hostId:'zara',hidden:false});
 assert.equal(hostContextForPath('/squads').hostId,'meera');
 assert.equal(hostContextForPath('/rankings').hostId,'meera');
 assert.equal(hostContextForPath('/community').hostId,'aanya');
 assert.equal(hostContextForPath('/dashboard').hostId,'aanya');
 assert.equal(hostContextForPath('/something-else').hostId,'meera');
 assert.equal(hostContextForPath('/login').hidden,true);
 assert.equal(hostContextForPath('/signup').hidden,true);
 assert.equal(hostContextForPath('/admin').hidden,true);
 assert.equal(hostContextForPath('/organizer').hidden,true);
});

test('lines greet guests as Sir, use the first name when known, and never repeat on request',()=>{
 assert.equal(fillHostLine('Welcome, {name}.',''),'Welcome, Sir.');
 assert.equal(fillHostLine('Welcome back, {name}.','Aarav Shah'),'Welcome back, Aarav.');
 const first=pickHostLine('aanya','home',{random:()=>0});
 const second=pickHostLine('aanya','home',{random:()=>0,avoid:first});
 assert.notEqual(second,first,'asking again must deal a different line');
 const pool=new Set();
 for(let i=0;i<12;i++)pool.add(pickHostLine('zara','tournaments',{random:()=>i/12}));
 assert.ok(pool.size>=4,'random lines actually vary');
});

async function boot(t){
 const {server,db}=createApp(':memory:','',{adminEmail:'owner@example.org'});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();db.close();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const html=async(path,cookie='')=>{const r=await fetch(origin+path,{headers:{cookie}});assert.equal(r.status,200,path);return r.text();};
 const user=(handle,name,role='player')=>{
  const uid=randomUUID(),token=createHash('sha256').update(`tok:${handle}`).digest('hex');
  db.prepare('INSERT INTO users(id,email,password,name,handle,role) VALUES(?,?,?,?,?,?)').run(uid,`${handle}@example.org`,PASS_HASH,name,handle,role);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),uid,Date.now()+3600000);
  return {uid,cookie:`bzx=${token}`};
 };
 return {db,origin,html,user};
}
const hostOf=html=>({
 context:html.match(/data-arena-host data-host-context="([^"]+)"/)?.[1],
 user:html.match(/data-host-user="([^"]*)"/)?.[1],
 name:html.match(/data-host-name>([^<]+)</)?.[1],
 line:html.match(/data-host-line>([^<]+)</)?.[1],
 photo:html.match(/data-host-photo src="([^"]+)"/)?.[1],
 hidden:/data-arena-host[^>]* hidden/.test(html),
 docks:(html.match(/<aside class="arena-host"/g)||[]).length,
 h1:(html.match(/<h1[\s>]/g)||[]).length
});

test('SSR greets with the right host per page without disturbing the page itself',async t=>{
 const {db,html,origin,user}=await boot(t);
 const home=hostOf(await html('/'));
 assert.equal(home.name,'Aanya');assert.equal(home.context,'home');assert.equal(home.hidden,false);
 assert.match(home.line,/Sir/,'guests are greeted warmly as Sir');
 assert.match(home.photo,/^\/host-aanya\.png\?v=[a-f0-9]{10}$/);
 assert.equal(home.docks,1);assert.equal(home.h1,1,'dock adds no second h1');

 const arena=hostOf(await html('/tournaments'));
 assert.equal(arena.name,'Zara');assert.equal(arena.context,'tournaments');
 assert.match(arena.photo,/host-zara\.png/);

 assert.equal(hostOf(await html('/squads')).name,'Meera');
 assert.equal(hostOf(await html('/rankings')).name,'Meera');
 assert.equal(hostOf(await html('/community')).name,'Aanya');
 assert.equal(hostOf(await html('/login')).hidden,true,'auth pages stay host-free');
 assert.equal(hostOf(await html('/admin')).hidden,true);

 // Tournament detail pages are Zara's stage too.
 const org=user('hostorg','Host Org','organizer');
 db.prepare("UPDATE users SET org_name='Arena Host',org_status='approved' WHERE id=?").run(org.uid);
 const tid=randomUUID();
 db.prepare("INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,status,created,code,private,entry_type) VALUES(?,?,?,?,?,?,?,?,?,'Published',?,?,0,'solo')")
  .run(tid,org.uid,'Hosted Cup','A friendly lobby','Solo',Date.now()+3*3600000,Date.now()+2*3600000,48,'Play fair',Date.now(),'HOST01');
 const detail=hostOf(await html('/tournaments/'+tid));
 assert.equal(detail.name,'Zara');assert.equal(detail.context,'tournament');

 // Signed-in players are greeted by first name, not as a guest.
 const fan=user('aarav','Aarav Shah');
 const dash=hostOf(await html('/dashboard',fan.cookie));
 assert.equal(dash.user,'Aarav');
 assert.match(dash.line,/Aarav/);assert.doesNotMatch(dash.line,/,\s*Sir\./);
});

test('host cut-outs are served as small immutable transparent PNGs',async t=>{
 const {origin}=await boot(t);
 const {version}=loadAssets();
 for(const id of HOST_IDS){
  const res=await fetch(`${origin}/${ARENA_HOSTS[id].image}?v=${version(ARENA_HOSTS[id].image)}`);
  assert.equal(res.status,200,id);
  assert.equal(res.headers.get('content-type'),'image/png');
  assert.match(res.headers.get('cache-control'),/immutable/);
  const bytes=Buffer.from(await res.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0,4)],[0x89,0x50,0x4e,0x47],`${id} is a PNG`);
  assert.ok(bytes.length<200000,`${id} cut-out stays light`);
 }
});

async function waitFor(fn,timeout=4000){
 const end=Date.now()+timeout;
 while(Date.now()<end){if(fn())return;await new Promise(resolve=>setTimeout(resolve,15));}
 assert.fail('Timed out waiting for browser state');
}

test('in the browser hosts greet fresh per page, never repeat, switch, hide and return',async t=>{
 const {html,origin}=await boot(t);
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const dom=new JSDOM(await html('/'),{url:origin+'/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window;w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 const dock=()=>w.document.querySelector('[data-arena-host]');
 const line=()=>w.document.querySelector('[data-host-line]').textContent;
 const name=()=>w.document.querySelector('[data-host-name]').textContent;
 assert.equal(name(),'Aanya');
 assert.match(line(),/Sir/);
 const firstLine=line();
 w.document.querySelector('[data-host-next]').click();
 assert.notEqual(line(),firstLine,'Another word deals a different greeting');
 w.document.querySelector('[data-host-next]').click();
 assert.ok(line().length>10);

 // Clicking Tournaments swaps the page (thin SPA) and Zara appears with a fresh line.
 const beforeNav=line();
 w.document.querySelector('.site-nav a[href="/tournaments"]').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>name()==='Zara'&&w.location.pathname==='/tournaments');
 assert.equal(dock().getAttribute('data-host-context'),'tournaments');
 assert.equal(w.document.querySelector('[data-host-pick="zara"]').getAttribute('aria-pressed'),'true');
 assert.ok(line().length>10&&line()!==beforeNav);

 // Meet another host without leaving the page.
 w.document.querySelector('[data-host-pick="meera"]').click();
 assert.equal(name(),'Meera');
 assert.equal(w.document.querySelector('[data-host-pick="meera"]').getAttribute('aria-pressed'),'true');
 assert.match(w.document.querySelector('[data-host-photo]').getAttribute('src'),/host-meera\.png/);

 // Hide collapses to a small reopen pill; reopening brings the host back.
 w.document.querySelector('[data-host-hide]').click();
 assert.equal(dock().hidden,true);
 const reopen=w.document.querySelector('[data-host-show]');
 assert.equal(reopen.hidden,false);assert.equal(reopen.textContent,'Meet Meera');
 reopen.click();
 assert.equal(dock().hidden,false);assert.equal(name(),'Meera');

 // Navigating home returns to Aanya.
 w.document.querySelector('.brand').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>name()==='Aanya'&&w.location.pathname==='/');
 assert.equal(dock().hidden,false);
 assert.deepEqual(errors,[]);
});
