import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createApp} from '../server.mjs';
import {loadAssets} from '../lib/media.mjs';
import {ARENA_HOSTS,HOST_IDS,hostContextForPath,pickHostLine,pickHostMessage,fillHostLine} from '../lib/arena-hosts.mjs';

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
  assert.ok(host.flirty.length>=3&&host.flirty.every(l=>l.includes('{name}')),`${id} needs personalised flirty lines`);
  assert.ok(host.interactions.length>=2&&host.guestInteractions.length>=2,`${id} needs interaction prompts`);
  assert.ok(host.sticker.message&&host.sticker.href.startsWith('/')&&host.sticker.cta,`${id} needs a page-end sticker message`);
  assert.ok(host.guestLines.length>=2&&host.guestLines.some(l=>/sign up/i.test(l)),`${id} needs sign-up invite lines for guests`);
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

 // Signed-in players sometimes hear playful flirty lines; guests never do —
 // guests instead sometimes hear the sign-up invitation lines.
 const filled=(host,who)=>new Set((who?host.flirty:host.guestLines).map(l=>fillHostLine(l,who)));
 for(const id of HOST_IDS){
  const host=ARENA_HOSTS[id];
  const signed=new Set(),guest=new Set();
  for(let i=0;i<40;i++){
   signed.add(pickHostLine(id,'home',{name:'Aarav',random:()=>i/40}));
   guest.add(pickHostLine(id,'home',{random:()=>i/40}));
  }
  assert.ok([...signed].some(l=>filled(host,'Aarav').has(l)),`${id}: signed-in welcomes include flirty lines`);
  assert.ok([...guest].some(l=>filled(host,'').has(l)),`${id}: guest welcomes include sign-up invites`);
  assert.ok(![...guest].some(l=>filled(host,'Aarav').has(l)&&!/Sir/.test(l)),`${id}: guests never get flirty lines`);
 }

 // Interaction prompts: a low coin deals a question + tappable links,
 // a high coin deals a plain line; audiences never cross over.
 const seq=vals=>{let i=0;return ()=>vals[Math.min(i++,vals.length-1)];};
 const guestMsg=pickHostMessage('aanya','home',{random:seq([0.1,0])});
 assert.ok(guestMsg.links.length>=2&&/tour/i.test(guestMsg.line),'guest interaction asks and offers links');
 assert.ok(guestMsg.line.includes('Sir'));
 const signedMsg=pickHostMessage('zara','tournaments',{name:'Aarav',random:seq([0.1,0])});
 assert.ok(signedMsg.links.length>=2&&signedMsg.line.includes('Aarav'),'signed-in interaction is personalised');
 assert.ok(!/sign up/i.test(signedMsg.line),'signed-in interaction never pitches signup');
 const plainMsg=pickHostMessage('aanya','home',{name:'Aarav',random:seq([0.9,0])});
 assert.deepEqual(plainMsg.links,[],'plain appearances carry no interaction links');
 /* If the dealt prompt equals the previous line, she rotates to another
    prompt (still with links) instead of repeating herself or dropping the links. */
 const rotated=pickHostMessage('aanya','home',{random:seq([0.1,0]),avoid:guestMsg.line});
 assert.notEqual(rotated.line,guestMsg.line,'never repeats the previous interaction line');
 assert.ok(rotated.links.length>=2,'rotated interaction still carries links');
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
 name:html.match(/data-host-role>([^<·]+)/)?.[1]?.trim(),
 line:html.match(/data-host-line>([^<]+)</)?.[1],
 photo:html.match(/data-host-photo src="([^"]+)"/)?.[1],
 cta:/data-host-cta href="\/signup">/.test(html),
 ctaHidden:/data-host-cta href="\/signup" hidden/.test(html),
 controls:(html.match(/data-host-(next|hide|pick|show)/g)||[]).length,
 hidden:/data-arena-host[^>]* hidden/.test(html),
 docks:(html.match(/<aside class="arena-host"/g)||[]).length,
 h1:(html.match(/<h1[\s>]/g)||[]).length
});

test('SSR greets with the right host per page without disturbing the page itself',async t=>{
 const {db,html,origin,user}=await boot(t);
 const homeHtml=await html('/');
 const home=hostOf(homeHtml);
 assert.equal(home.name,'Aanya');assert.equal(home.context,'home');assert.equal(home.hidden,false);
 assert.match(home.line,/Sir/,'guests are greeted warmly as Sir');
 assert.match(home.photo,/^\/host-aanya\.png\?v=[a-f0-9]{10}$/);
 assert.equal(home.docks,1);assert.equal(home.h1,1,'dock adds no second h1');
 assert.equal(home.cta,true,'guests are offered the Sign up button');
 assert.equal(home.controls,0,'no host control buttons are rendered');
 assert.equal((homeHtml.match(/class="host-sticker /g)||[]).length,3,'three host stickers at the page end');
 for(const id of HOST_IDS){
  assert.match(homeHtml,new RegExp(`href="${ARENA_HOSTS[id].sticker.href.replace(/\//g,'\\/')}"`));
  assert.ok(homeHtml.includes(ARENA_HOSTS[id].sticker.message.replace(/'/g,'&#39;')),'sticker message is on the page');
 }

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
 assert.equal(dash.ctaHidden,true,'signed-in players never see the Sign up button');
 assert.equal(dash.cta,false);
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

test('host stage fits the viewport: bubble by her head, size clamps, gentle idle motion',()=>{
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 assert.match(css,/\.arena-host-photo\{[^}]*height:min\(320px,46vh\)/,'character height is viewport-fitted, never oversized');
 assert.match(css,/\.arena-host-bubble\{[^}]*align-self:flex-start/,'speech bubble aligns beside her head, not her feet');
 assert.match(css,/@media\(max-height:560px\)/,'short viewports get a compact host');
 assert.match(css,/arena-host-float/,'a gentle idle float keeps her alive');
 assert.match(css,/\.arena-host-char\{animation:none\}/,'idle motion respects reduced-motion');
 assert.match(css,/@media\(max-width:380px\)/,'very small phones get their own compact host sizing');
 assert.match(css,/height:min\(178px,32vh\)/,'380px stage shrinks the character to fit');
 assert.match(css,/\.host-sticker\{[^}]*transform:rotate\(/,'stickers are tilted');
 assert.match(css,/\.arena-host-link\{/,'interaction prompts have tappable link chips');
});

async function waitFor(fn,timeout=4000){
 const end=Date.now()+timeout;
 while(Date.now()<end){if(fn())return;await new Promise(resolve=>setTimeout(resolve,15));}
 assert.fail('Timed out waiting for browser state');
}

test('in the browser hosts appear and speak with no buttons, invite guests to sign up, and vanish when clicked',async t=>{
 const {html,origin}=await boot(t);
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const dom=new JSDOM(await html('/'),{url:origin+'/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window;w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 const dock=()=>w.document.querySelector('[data-arena-host]');
 const line=()=>w.document.querySelector('[data-host-line]').textContent;
 const name=()=>w.document.querySelector('[data-host-role]').textContent.split(' ·')[0];
 const cta=()=>w.document.querySelector('[data-host-cta]');
 assert.equal(name(),'Aanya');
 assert.match(line(),/Sir/,'guests are greeted as Sir');
 assert.equal(cta().hidden,false,'guests see the Sign up button in her message');
 assert.equal(cta().getAttribute('href'),'/signup');
 assert.equal(w.document.querySelector('[data-host-next]'),null,'no Another-word button');
 assert.equal(w.document.querySelector('[data-host-pick]'),null,'no host-switch buttons');
 assert.equal(w.document.querySelector('[data-host-hide]'),null,'no Hide button');
 assert.equal(w.document.querySelector('[data-host-show]'),null,'no reopen button');
 assert.equal(w.document.querySelector('[data-host-dismiss]').tagName,'BUTTON','clicking the character dismisses her');
 const firstLine=line();

 // Clicking the character herself makes her disappear.
 w.document.querySelector('[data-host-photo]').click();
 assert.equal(dock().hidden,true,'host disappears when clicked');

 // Clicking Tournaments brings Zara in with a fresh line (guest CTA still shown).
 w.document.querySelector('.site-nav a[href="/tournaments"]').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>name()==='Zara'&&w.location.pathname==='/tournaments'&&!dock().hidden);
 assert.equal(dock().getAttribute('data-host-context'),'tournaments');
 assert.ok(line().length>10&&line()!==firstLine,'each appearance deals a fresh line');
 assert.equal(cta().hidden,false);
 assert.match(w.document.querySelector('[data-host-photo]').getAttribute('src'),/host-zara\.png/);

 // Clicking Zara makes her disappear; re-tapping Tournaments brings her back fresh.
 const zaraLine=line();
 w.document.querySelector('[data-host-dismiss]').click();
 assert.equal(dock().hidden,true);
 w.document.querySelector('.site-nav a[href="/tournaments"]').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>!dock().hidden&&name()==='Zara');
 assert.notEqual(line(),zaraLine,'returning deals a different line');

 // Navigating home returns to Aanya.
 w.document.querySelector('.brand').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>name()==='Aanya'&&w.location.pathname==='/');
 assert.equal(dock().hidden,false);
 assert.deepEqual(errors,[]);
});

test('sometimes the host asks to interact: tappable suggestion links appear in her bubble',async t=>{
 const {html,origin}=await boot(t);
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const dom=new JSDOM(await html('/'),{url:origin+'/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window;w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.Math.random=()=>0.05; /* low coin: deal an interaction prompt */
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 const linksBox=w.document.querySelector('[data-host-links]');
 assert.equal(linksBox.hidden,false,`interaction links are showing (rand=${w.Math.random()}, line=${w.document.querySelector('[data-host-line]').textContent}, box=${linksBox.innerHTML})`);
 const hrefs=[...linksBox.querySelectorAll('a')].map(a=>a.getAttribute('href'));
 assert.ok(hrefs.length>=2,`guest interaction links: ${hrefs}`);
 /* Either guest prompt is a valid deal (the client rotates away from the
    server-rendered line when they would collide). */
 assert.match(w.document.querySelector('[data-host-line]').textContent,/Enjoying the tour|Curious where you stand/);
 assert.deepEqual(errors,[]);
});

test('signed-in visitors get personalised welcomes and no Sign up button',async t=>{
 const {html,origin,user}=await boot(t);
 const fan=user('aarav','Aarav Shah');
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const dom=new JSDOM(await html('/',fan.cookie),{url:origin+'/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window;w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 assert.match(w.document.querySelector('[data-host-line]').textContent,/Aarav/);
 assert.doesNotMatch(w.document.querySelector('[data-host-line]').textContent,/,\s*Sir\./);
 assert.equal(w.document.querySelector('[data-host-cta]').hidden,true,'no signup prompt once signed in');
 assert.deepEqual(errors,[]);
});
