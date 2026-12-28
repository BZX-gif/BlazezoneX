import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createApp} from '../server.mjs';
import {loadAssets} from '../lib/media.mjs';
import {ARENA_HOSTS,HOST_IDS,HOST_POLL,arenaHostMarkup,hostContextForPath,pickHostLine,pickHostMessage,fillHostLine,seasonalVariantFor,festivalForDate,daypartForHour,pickEventLine,pickTapLine,pickNudgeLine,pickDeepLinkLine,pollResultLine} from '../lib/arena-hosts.mjs';

const PASSWORD='a proper test password';
const PASS_HASH=`${'0'.repeat(32)}:${'0'.repeat(128)}`;
const script=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');

test('hosts are three distinct women with lines for every context and small portraits',()=>{
 assert.deepEqual(HOST_IDS,['aanya','zara','meera']);
 assert.equal(new Set(HOST_IDS.map(id=>ARENA_HOSTS[id].image)).size,3);
 for(const id of HOST_IDS){
  const host=ARENA_HOSTS[id];
  assert.ok(host.name&&host.role&&host.alt,id);
  for(const ctx of ['home','tournaments','tournament','squads','rankings','community','dashboard','other','auth']){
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
  // Living-host fields: seasonal outfit, taps, secrets, tips, chats, events…
  assert.ok(host.seasonal&&host.seasonal.image&&host.seasonal.from&&host.seasonal.to,`${id} needs a seasonal outfit window`);
  const sBytes=readFileSync(new URL(`../public/${host.seasonal.image}`,import.meta.url));
  assert.equal(sBytes.subarray(0,4).toString('hex'),'89504e47',`${host.seasonal.image} is a PNG`);
  assert.equal(sBytes.readUInt32BE(16),host.seasonal.width,`${id} seasonal width matches the file`);
  assert.equal(sBytes.readUInt32BE(20),640,`${id} seasonal portrait is 640 tall`);
  assert.ok(sBytes.length<600000,`${host.seasonal.image} stays a reasonable download (${sBytes.length} bytes)`);
  assert.ok(host.auth&&host.auth.image,`${id} needs an evening auth look`);
  const aBytes=readFileSync(new URL(`../public/${host.auth.image}`,import.meta.url));
  assert.equal(aBytes.subarray(0,4).toString('hex'),'89504e47',`${host.auth.image} is a PNG`);
  assert.equal(aBytes.readUInt32BE(16),host.auth.width,`${id} auth width matches the file`);
  assert.equal(aBytes.readUInt32BE(20),640,`${id} auth portrait is 640 tall`);
  assert.ok(aBytes.length<600000,`${host.auth.image} stays a reasonable download (${aBytes.length} bytes)`);
  assert.ok(host.tapLines.length>=3&&host.tapLines.every(l=>l.includes('{name}')),`${id} tap reactions are personalised`);
  assert.ok(host.doubleTapLine.includes('{name}'),`${id} double-tap secret is personalised`);
  assert.ok(host.goodbye.length>=2&&host.returning.length>=2,`${id} needs goodbye and returning lines`);
  for(const dp of ['morning','evening','night'])assert.ok(host.daypart[dp]&&host.daypart[dp].length>=1,`${id} needs ${dp} lines`);
  for(const f of ['diwali','newyear','eid'])assert.ok(host.festival[f]&&host.festival[f].length>=1,`${id} needs ${f} lines`);
  assert.ok(host.deepLink.length>=1&&host.deepLink.every(l=>l.includes('{mode}')),`${id} deep-link lines nod at the mode`);
  assert.ok(host.tips.default&&Object.keys(host.tips).length>=4,`${id} needs contextual tips`);
  assert.ok(host.chats.length>=2&&host.chats.every(c=>c.text.includes('{name}')&&c.answers.length>=2&&c.answers.every(a=>a.label&&a.react&&(a.href||a.action))),`${id} needs two-way chats`);
  assert.ok(host.events.won.length>=1&&host.events.rankUp.length>=1&&host.events.anniversary.length>=1,`${id} needs milestone reactions`);
  assert.ok(host.nudges.default.length>=1,`${id} needs idle nudges`);
  assert.ok(host.goals.gap[0].includes('{gap}')&&host.goals.slots[0].includes('{slots}'),`${id} goal lines carry stat tokens`);
  assert.ok(host.crossover.length>=2&&host.crossover.every(c=>HOST_IDS.includes(c.from)&&c.from!==id),`${id} crossover lines come from the other hosts`);
 }
 assert.ok(ARENA_HOSTS.aanya.events.posted.length>=1&&ARENA_HOSTS.aanya.guide.home&&ARENA_HOSTS.aanya.guide.dashboard,'Aanya needs posted reactions and the guided tour');
 assert.ok(ARENA_HOSTS.zara.events.joined.length>=1&&ARENA_HOSTS.zara.events.firstJoined.length>=1&&ARENA_HOSTS.zara.events.left.length>=1,'Zara needs lobby reactions');
 assert.ok(ARENA_HOSTS.meera.events.squadCreated.length>=1&&ARENA_HOSTS.meera.events.squadJoined.length>=1&&ARENA_HOSTS.meera.events.requested.length>=1,'Meera needs squad reactions');
 assert.ok(HOST_POLL.options.length>=2&&HOST_POLL.options.every(o=>o.base>0)&&HOST_POLL.ask.includes('{name}'),'Meera poll is defined with seeds');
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
 assert.deepEqual(hostContextForPath('/login'),{context:'auth',hostId:'aanya',hidden:true});
 assert.equal(hostContextForPath('/signup').context,'auth');
 assert.equal(hostContextForPath('/signup').hidden,true,'no host on the sign-up page');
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
 const jun15=new Date(2026,5,15,10,0);
 const guestMsg=pickHostMessage('aanya','home',{date:jun15,random:seq([0.9,0.1,0])});
 assert.ok(guestMsg.links.length>=2&&/tour/i.test(guestMsg.line),'guest interaction asks and offers links');
 assert.ok(guestMsg.line.includes('Sir'));
 assert.equal(guestMsg.kind,'interaction');
 const signedMsg=pickHostMessage('zara','tournaments',{name:'Aarav',date:jun15,random:seq([0.9,0.1,0])});
 assert.ok(signedMsg.links.length>=2&&signedMsg.line.includes('Aarav'),'signed-in interaction is personalised');
 assert.ok(!/sign up/i.test(signedMsg.line),'signed-in interaction never pitches signup');
 const plainMsg=pickHostMessage('aanya','home',{name:'Aarav',date:jun15,random:seq([0.9])});
 assert.deepEqual(plainMsg.links,[],'plain appearances carry no interaction links');
 assert.equal(plainMsg.kind,'line');
 /* If the dealt prompt equals the previous line, she rotates to another
    prompt (still with links) instead of repeating herself or dropping the links. */
 const rotated=pickHostMessage('aanya','home',{date:jun15,random:seq([0.9,0.1,0]),avoid:guestMsg.line});
 assert.notEqual(rotated.line,guestMsg.line,'never repeats the previous interaction line');
 assert.ok(rotated.links.length>=2,'rotated interaction still carries links');

 // Richer appearances: festival, returning, chat, tip, crossover, goal, daypart.
 const festMsg=pickHostMessage('zara','home',{date:new Date(2026,9,25,10,0),random:seq([0.1,0])});
 assert.equal(festMsg.kind,'festival');assert.match(festMsg.line,/Diwali/);
 const retMsg=pickHostMessage('meera','home',{date:jun15,returning:true,random:seq([0.1,0])});
 assert.equal(retMsg.kind,'returning');assert.match(retMsg.line,/Welcome back/);
 const chatMsg=pickHostMessage('aanya','home',{date:jun15,random:seq([0.05,0])});
 assert.equal(chatMsg.kind,'chat');assert.ok(chatMsg.chat&&chatMsg.chat.answers.length>=2,'chat carries tappable answers');
 const tipMsg=pickHostMessage('aanya','squads',{date:jun15,random:seq([0.9,0.9,0.05,0])});
 assert.equal(tipMsg.kind,'tip');assert.ok(tipMsg.links.length>=1,'tips can carry a useful link');
 const xoMsg=pickHostMessage('zara','home',{date:jun15,random:seq([0.9,0.9,0.9,0.05,0])});
 assert.equal(xoMsg.kind,'crossover');assert.match(xoMsg.line,/Meera|Aanya/,'crossover attributes the other host');
 const goalMsg=pickHostMessage('meera','rankings',{name:'Aarav',date:jun15,stats:{gap:120,slots:2},random:seq([0.9,0.9,0.05,0])});
 assert.equal(goalMsg.kind,'goal');assert.match(goalMsg.line,/120 points/);assert.ok(goalMsg.line.includes('Aarav'));
 const dpMsg=pickHostMessage('aanya','home',{date:new Date(2026,5,15,19,0),random:seq([0.9,0.9,0.9,0.9,0.05,0])});
 assert.equal(dpMsg.kind,'daypart');assert.match(dpMsg.line,/Good evening/);

 // Seasonal outfits, festivals and dayparts key off the date.
 assert.equal(seasonalVariantFor('meera',new Date(2026,0,15)).image,'host-meera-winter.png');
 assert.equal(seasonalVariantFor('meera',jun15),null);
 assert.equal(seasonalVariantFor('zara',new Date(2026,11,28)).image,'host-zara-trophy.png');
 assert.equal(seasonalVariantFor('aanya',new Date(2026,9,25)).image,'host-aanya-diwali.png');
 assert.equal(festivalForDate(new Date(2026,11,27)),'newyear');
 assert.equal(festivalForDate(new Date(2026,9,25)),'diwali');
 assert.equal(festivalForDate(jun15),null);
 assert.equal(daypartForHour(9),'morning');assert.equal(daypartForHour(13),'day');
 assert.equal(daypartForHour(19),'evening');assert.equal(daypartForHour(2),'night');

 // Event, tap, nudge and deep-link pickers.
 assert.match(pickEventLine('zara','joined',{name:'Aarav',random:()=>0}),/Slot claimed|Aarav/);
 assert.equal(pickEventLine('aanya','joined',{random:()=>0}),'','hosts without an event pool stay silent');
 assert.equal(pickTapLine('meera',{name:'Aarav',doubleTap:true}),fillHostLine(ARENA_HOSTS.meera.doubleTapLine,'Aarav'));
 assert.ok(ARENA_HOSTS.aanya.tapLines.map(l=>fillHostLine(l,'')).includes(pickTapLine('aanya',{random:()=>0.99})));
 assert.match(pickNudgeLine('aanya','home',{random:()=>0}),/Take your time/);
 assert.match(pickDeepLinkLine('zara','Duo',{name:'Aarav',random:()=>0}),/Duo/);
 assert.match(pollResultLine([413,287,201],0,{name:'Aarav',random:()=>0}),/Pochinok/);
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
 line:html.match(/data-host-line[^>]*>([^<]+)</)?.[1],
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
 /* The first-paint line is always a real, guest-safe filled line (greetings
    address guests as Sir; tips/chats/crossovers are named content). */
 const guestPool=new Set();
 {const h=ARENA_HOSTS.aanya,push=s=>guestPool.add(fillHostLine(s,''));
  h.lines.home.forEach(push);h.guestLines.forEach(push);
  h.interactions.forEach(i=>push(i.text));h.guestInteractions.forEach(i=>push(i.text));
  (h.tips.home||[]).forEach(t=>push(t.text));h.chats.forEach(c=>push(c.text));
  Object.values(h.festival).flat().forEach(push);h.returning.forEach(push);
  Object.values(h.daypart).flat().forEach(push);h.crossover.forEach(c=>push(c.text));}
 const homeLine=home.line.replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
 assert.ok(guestPool.has(homeLine),'guests are greeted warmly as Sir (or with named guest-safe content)');
 assert.match(home.photo,/^\/host-aanya(-diwali)?\.png\?v=[a-f0-9]{10}$/);
 assert.equal(home.docks,1);assert.equal(home.h1,1,'dock adds no second h1');
 assert.equal(home.cta,true,'guests are offered the Sign up button');
 assert.equal(home.controls,0,'no host control buttons are rendered');
 assert.equal((homeHtml.match(/data-sticker-host=/g)||[]).length,3,'three host stickers at the page end');
 assert.match(homeHtml,/data-secret-sticker hidden/,'the secret sticker starts hidden');
 for(const id of HOST_IDS){
  assert.match(homeHtml,new RegExp(`href="${ARENA_HOSTS[id].sticker.href.replace(/\//g,'\\/')}"`));
  assert.ok(homeHtml.includes(ARENA_HOSTS[id].sticker.message.replace(/'/g,'&#39;')),'sticker message is on the page');
 }

 const arena=hostOf(await html('/tournaments'));
 assert.equal(arena.name,'Zara');assert.equal(arena.context,'tournaments');
 assert.match(arena.photo,/host-zara(-trophy)?\.png/);

 assert.equal(hostOf(await html('/squads')).name,'Meera');
 assert.equal(hostOf(await html('/rankings')).name,'Meera');
 assert.equal(hostOf(await html('/community')).name,'Aanya');
 const loginHtml=await html('/login');
 const login=hostOf(loginHtml);
 assert.equal(login.hidden,true,'no floating host on the sign-in page');
 assert.equal(hostOf(await html('/signup')).hidden,true,'no floating host on the sign-up page');
 assert.equal(login.name,'Aanya');assert.equal(login.context,'auth');
 assert.match(login.photo,/host-aanya-auth\.png/,'auth pages use the evening look');
 assert.equal(login.ctaHidden,true,'no self-referential signup button at the doorway');
 assert.match(loginHtml,/data-sticker-host="aanya" href="\/"><span class="host-sticker-media"><img src="\/host-aanya-auth\.png/,'auth stickers wear the evening looks');
 assert.match(loginHtml,/data-sticker-host="zara" href="\/tournaments"><span class="host-sticker-media"><img src="\/host-zara-auth\.png/);
 const boss=user('boss','Boss','admin'); /* guests are redirected to /login (now hosted); check the real workspace as staff */
 assert.equal(hostOf(await html('/admin',boss.cookie)).hidden,true,'admin workspace stays host-free');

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
 /* Signed-in first paint is always a real pool line personalised for Aarav
    (a nameless tip is still his context's content, never a guest greeting). */
 const signedPool=new Set();
 {const h=ARENA_HOSTS.aanya,push=s=>signedPool.add(fillHostLine(s,'Aarav Shah'));
  h.lines.dashboard.forEach(push);h.flirty.forEach(push);
  h.interactions.forEach(i=>push(i.text));
  (h.tips.dashboard||[]).forEach(t=>push(t.text));h.chats.forEach(c=>push(c.text));
  Object.values(h.festival).flat().forEach(push);h.returning.forEach(push);
  Object.values(h.daypart).flat().forEach(push);h.crossover.forEach(c=>push(c.text));}
 const dashLine=(dash.line||'').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
 assert.ok(signedPool.has(dashLine),'signed-in players get personalised dashboard lines');
 assert.doesNotMatch(dash.line,/,\s*Sir\./);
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
 for(const id of HOST_IDS){
  const f=ARENA_HOSTS[id].seasonal.image;
  const res=await fetch(`${origin}/${f}?v=${version(f)}`);
  assert.equal(res.status,200,f);
  assert.equal(res.headers.get('content-type'),'image/png',f);
  const bytes=Buffer.from(await res.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0,4)],[0x89,0x50,0x4e,0x47],`${f} is a PNG`);
  assert.ok(bytes.length<600000,`${f} stays a reasonable download`);
 }
 for(const id of HOST_IDS){
  const f=ARENA_HOSTS[id].auth.image;
  const res=await fetch(`${origin}/${f}?v=${version(f)}`);
  assert.equal(res.status,200,f);
  assert.equal(res.headers.get('content-type'),'image/png',f);
  const bytes=Buffer.from(await res.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0,4)],[0x89,0x50,0x4e,0x47],`${f} is a PNG`);
  assert.ok(bytes.length<600000,`${f} stays a reasonable download`);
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
 assert.match(css,/arena-host-aanya-in/,'Aanya has a signature entrance');
 assert.match(css,/arena-host-zara-in/,'Zara sparkle-slides in');
 assert.match(css,/arena-host-meera-in/,'Meera floats in');
 assert.match(css,/\.arena-host\.is-leaving \.arena-host-stage\{animation:arena-host-out/,'dismissal plays a goodbye wave');
 assert.match(css,/arena-host-wave/,'her photo waves goodbye');
 assert.match(css,/\.host-sticker\.is-collected::after\{content:"COLLECTED"/,'collected stickers get a stamp');
 assert.match(css,/\.host-sticker\.sticker-secret\{/,'the secret sticker has its golden card');
 assert.match(css,/\.arena-host-link\.is-answer\{/,'chat answers and poll votes are tappable chips');
});

async function waitFor(fn,timeout=4000){
 const end=Date.now()+timeout;
 while(Date.now()<end){if(fn())return;await new Promise(resolve=>setTimeout(resolve,15));}
 assert.fail('Timed out waiting for browser state');
}

test('in the browser hosts appear and speak with no buttons, invite guests to sign up, and one tap dismisses them for good',async t=>{
 const {html,origin}=await boot(t);
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const dom=new JSDOM(await html('/'),{url:origin+'/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window;w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 w.__bzxHostNow=new Date(2026,5,15,10,0).getTime(); /* hermetic clock: no festival flavour */
 w.Math.random=()=>0.9; /* plain pool: greetings always address guests as Sir */
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 const dock=()=>w.document.querySelector('[data-arena-host]');
 const line=()=>w.document.querySelector('[data-host-line]').textContent;
 const name=()=>w.document.querySelector('[data-host-role]').textContent.split(' ·')[0];
 const cta=()=>w.document.querySelector('[data-host-cta]');
 const filledTap=(id,who='')=>ARENA_HOSTS[id].tapLines.map(l=>fillHostLine(l,who));
 assert.equal(name(),'Aanya');
 assert.match(line(),/Sir/,'guests are greeted as Sir');
 assert.equal(cta().hidden,false,'guests see the Sign up button in her message');
 assert.equal(cta().getAttribute('href'),'/signup');
 assert.equal(w.document.querySelector('[data-host-next]'),null,'no Another-word button');
 assert.equal(w.document.querySelector('[data-host-pick]'),null,'no host-switch buttons');
 assert.equal(w.document.querySelector('[data-host-hide]'),null,'no Hide button');
 assert.equal(w.document.querySelector('[data-host-show]'),null,'no reopen button');
 assert.equal(w.document.querySelector('[data-host-tap]').tagName,'BUTTON','the character is the tap target');
 assert.match(w.document.querySelector('[data-host-tap]').getAttribute('aria-label'),/Dismiss Aanya/,'the tap purpose is announced');
 const firstLine=line();

 // One tap on the character sends her off with a goodbye wave — for good.
 w.document.querySelector('[data-host-photo]').click();
 assert.ok(ARENA_HOSTS.aanya.goodbye.map(l=>fillHostLine(l,'')).includes(line()),'a goodbye line is dealt as she leaves');
 assert.ok(dock().classList.contains('is-leaving'),'the goodbye wave begins');
 await waitFor(()=>dock().hidden===true);
 assert.equal(w.localStorage.getItem('bzx-host-dismissed'),'dismissed','the dismissal is remembered in this browser');

 // Navigating elsewhere does not bring any host back.
 w.document.querySelector('.site-nav a[href="/tournaments"]').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>w.location.pathname==='/tournaments');
 assert.equal(dock().hidden,true,'dismissed hosts stay gone after navigation');

 // Tapping her bubble area now does nothing — she stays gone.
 w.document.querySelector('[data-host-bubble]').click();
 assert.equal(dock().hidden,true,'a dismissed host cannot be tapped back');
 // Re-tapping the current section or heading home never resurrects her.
 w.document.querySelector('.site-nav a[href="/tournaments"]').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>w.location.pathname==='/tournaments');
 assert.equal(dock().hidden,true,'re-tapping the current section does not bring her back');
 w.document.querySelector('.brand').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>w.location.pathname==='/');
 assert.equal(dock().hidden,true,'she stays dismissed on the way home too');
 assert.deepEqual(errors,[]);
});

test('the Sign up free button leads to /signup and dismisses the host for good',async t=>{
 const {html,origin}=await boot(t);
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const dom=new JSDOM(await html('/'),{url:origin+'/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window;w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 w.__bzxHostNow=new Date(2026,5,15,10,0).getTime();
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 const dock=()=>w.document.querySelector('[data-arena-host]');
 assert.equal(dock().hidden,false,'she is showing before the tap');
 assert.equal(w.document.querySelector('[data-host-cta]').hidden,false,'guests see Sign up free');
 w.document.querySelector('[data-host-cta]').click();
 await waitFor(()=>w.location.pathname==='/signup'&&dock().hidden===true);
 assert.equal(w.localStorage.getItem('bzx-host-dismissed'),'dismissed','following Sign up free dismisses her');
 w.document.querySelector('.brand').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>w.location.pathname==='/');
 assert.equal(dock().hidden,true,'she does not come back after signup');
 assert.deepEqual(errors,[]);
});

test('sometimes the host asks to interact: tappable suggestion links appear in her bubble',async t=>{
 const {html,origin}=await boot(t);
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const dom=new JSDOM(await html('/'),{url:origin+'/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window;w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.__bzxHostNow=new Date(2026,5,15,10,0).getTime(); /* neutral date: no festival flavour */
 w.Math.random=seqRandom([0.9,0.05,0]); /* skip the chat roll, then deal an interaction prompt */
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
 w.__bzxHostNow=new Date(2026,5,15,10,0).getTime();w.Math.random=()=>0.9; /* plain pool: name always lands */
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 assert.match(w.document.querySelector('[data-host-line]').textContent,/Aarav/);
 assert.doesNotMatch(w.document.querySelector('[data-host-line]').textContent,/,\s*Sir\./);
 assert.equal(w.document.querySelector('[data-host-cta]').hidden,true,'no signup prompt once signed in');
 assert.deepEqual(errors,[]);
});

function seqRandom(vals){let i=0;return()=>vals[Math.min(i++,vals.length-1)];}
const NEUTRAL_NOW=new Date(2026,5,15,10,0).getTime(); /* plain June morning: no festival, daypart=morning */
function neutralWindow(w){
 w.__bzxHostNow=NEUTRAL_NOW;
 w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
}
function jsdomFor(t,page,url){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 return {errors,dom:new JSDOM(page,{url,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc})};
}

test('tapping the character once dismisses her for good',async t=>{
 const {html,origin}=await boot(t);
 const {dom,errors}=jsdomFor(t,await html('/'),origin+'/');
 const w=dom.window;neutralWindow(w);
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.Math.random=()=>0.9;
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 const btn=w.document.querySelector('[data-host-tap]');
 btn.click();
 assert.ok(ARENA_HOSTS.aanya.goodbye.map(l=>fillHostLine(l,'')).includes(w.document.querySelector('[data-host-line]').textContent),'one tap deals a goodbye line');
 await waitFor(()=>w.document.querySelector('[data-arena-host]').hidden===true);
 assert.equal(w.localStorage.getItem('bzx-host-dismissed'),'dismissed','one tap is remembered across visits');
 btn.click();
 assert.equal(w.document.querySelector('[data-arena-host]').hidden,true,'she stays gone');
});

test('two-way chats: she asks, answers react, and Aanya can guide the tour',async t=>{
 const {html,origin}=await boot(t);
 /* The server could coincidentally deal the same chat first; refetch until it doesn't. */
 let page=await html('/'),guard=0;
 while(page.includes(fillHostLine(ARENA_HOSTS.aanya.chats[0].text,''))&&guard++<10)page=await html('/');
 const {dom,errors}=jsdomFor(t,page,origin+'/');
 const w=dom.window;neutralWindow(w);
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.Math.random=seqRandom([0.05,0]); /* deal chat #0 (the grand tour) */
 w.Math.random=(()=>{let n=0;return()=>n++?0:0.05;})(); /* parity-proof: first roll deals an interaction, every later roll picks index 0 */
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 const line=()=>w.document.querySelector('[data-host-line]').textContent;
 await waitFor(()=>/show you around/i.test(line()));
 assert.match(line(),/show you around/i,'the grand-tour chat is dealt');
 const answers=[...w.document.querySelectorAll('[data-host-answer]')];
 assert.equal(answers.length,2,'both answers are tappable chips');
 assert.equal(answers[0].textContent,'Show me around');
 answers[0].click();
 assert.match(line(),/Follow me/,'she reacts to the answer');
 // Guided: navigation now deals her tour lines per stop.
 w.document.querySelector('.site-nav a[href="/tournaments"]').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>line().includes("Zara's Tournament Arena"));
 w.document.querySelector('.arena-host-links a').click();
 await waitFor(()=>line().includes("Meera's domain"));
 // Tapping her bubble ends the tour and dismisses her.
 w.document.querySelector('[data-host-bubble]').click();
 await waitFor(()=>w.document.querySelector('[data-arena-host]').hidden===true);
 assert.deepEqual(errors,[]);
});

test('Meera\'s poll: tappable votes in the bubble, counted by the server',async t=>{
 const {html,origin}=await boot(t);
 const {dom,errors}=jsdomFor(t,await html('/community'),origin+'/community');
 const w=dom.window;neutralWindow(w);
 w.fetch=async(url,init)=>fetch(new URL(url,w.location.href),init);
 w.Math.random=seqRandom([0.05]); /* first roll deals the poll on the community page */
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 const line=()=>w.document.querySelector('[data-host-line]').textContent;
 assert.match(line(),/Meera is asking/,'the poll question is dealt');
 const opts=[...w.document.querySelectorAll('[data-host-poll]')];
 assert.deepEqual(opts.map(b=>b.textContent),HOST_POLL.options.map(o=>o.label),'poll options are chips');
 opts[0].click();
 await waitFor(()=>/players picked Pochinok|% chose Pochinok/.test(line()));
 assert.match(line(),/Pochinok/,'results line reports the vote');
 assert.equal(JSON.parse(w.localStorage.getItem(`bzx-host-poll-${HOST_POLL.id}`)).option,0,'the vote is remembered in this browser');
 assert.deepEqual(errors,[]);
});

test('returning visitors are welcomed back and the streak grows',async t=>{
 const {html,origin}=await boot(t);
 const {dom,errors}=jsdomFor(t,await html('/'),origin+'/');
 const w=dom.window;neutralWindow(w);
 const d=new Date(NEUTRAL_NOW);d.setDate(d.getDate()-1);
 const pad=n=>String(n).padStart(2,'0');
 w.localStorage.setItem('bzx-host-visits',JSON.stringify({d:`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`,s:2}));
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.Math.random=seqRandom([0.1,0]); /* deal the returning welcome */
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 assert.match(w.document.querySelector('[data-host-line]').textContent,/Welcome back/,'a returning line is dealt');
 assert.equal(JSON.parse(w.localStorage.getItem('bzx-host-visits')).s,3,'the streak grew to three days');
});

test('footer stickers collect as sections are visited; the secret sticker unlocks all three',async t=>{
 const {html,origin}=await boot(t);
 const page=await html('/');
 const mk=seed=>{
  const {dom,errors}=jsdomFor(t,page,origin+'/');
  const w=dom.window;neutralWindow(w);
  if(seed)w.localStorage.setItem('bzx-host-stickers',JSON.stringify(seed));
  w.fetch=async url=>fetch(new URL(url,w.location.href));
  w.eval(script);
  return {w,errors,close:()=>w.close()};
 };
 const seeded=mk(['zara','meera']);
 assert.ok(seeded.w.document.querySelector('[data-sticker-host="aanya"]').classList.contains('is-collected'),'home visit collects Aanya');
 assert.ok(seeded.w.document.querySelector('[data-sticker-host="zara"]').classList.contains('is-collected'),'seeded Zara stays collected');
 assert.equal(seeded.w.document.querySelector('[data-secret-sticker]').hidden,false,'all three collected reveals the secret sticker');
 seeded.close();
 const fresh=mk(null);
 assert.ok(fresh.w.document.querySelector('[data-sticker-host="aanya"]').classList.contains('is-collected'),'first visit collects only the current host');
 assert.equal(fresh.w.document.querySelector('[data-sticker-host="zara"]').classList.contains('is-collected'),false);
 assert.equal(fresh.w.document.querySelector('[data-secret-sticker]').hidden,true,'secret stays hidden until the album is complete');
 fresh.close();
 assert.deepEqual(seeded.errors,[]);assert.deepEqual(fresh.errors,[]);
});

test('idle on a page and she pipes up once with a contextual nudge',async t=>{
 const {html,origin}=await boot(t);
 const {dom,errors}=jsdomFor(t,await html('/'),origin+'/');
 const w=dom.window;neutralWindow(w);
 w.__bzxHostIdleMs=40;
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.Math.random=()=>0.9;
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 const line=()=>w.document.querySelector('[data-host-line]').textContent;
 await waitFor(()=>line()===fillHostLine(ARENA_HOSTS.aanya.nudges.home[0],''));
 assert.deepEqual(errors,[]);
});

test('success flags deal event reactions (first lobby) and are stripped from the URL',async t=>{
 const {html,origin}=await boot(t);
 const {dom,errors}=jsdomFor(t,await html('/tournaments'),origin+'/tournaments?joined=1');
 const w=dom.window;neutralWindow(w);
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.Math.random=()=>0.5;
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 const line=w.document.querySelector('[data-host-line]').textContent;
 assert.match(line,/first lobby|First registration/i,'her first-lobby reaction is dealt');
 assert.ok(!w.location.search.includes('joined'),'the one-shot flag is stripped');
});

test('deep links earn a knowing nod (?mode=Duo)',async t=>{
 const {html,origin}=await boot(t);
 const {dom,errors}=jsdomFor(t,await html('/tournaments'),origin+'/tournaments?mode=Duo');
 const w=dom.window;neutralWindow(w);
 w.fetch=async url=>fetch(new URL(url,w.location.href));
 w.Math.random=seqRandom([0.05,0]);
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 assert.match(w.document.querySelector('[data-host-line]').textContent,/Duo queue recognised/);
});

async function statsDom(t,{snap,stats}){
 const {html,origin,user}=await boot(t);
 const fan=user('aarav','Aarav Shah');
 const page=await html('/rankings',fan.cookie);
 const {dom,errors}=jsdomFor(t,page,origin+'/rankings');
 const w=dom.window;neutralWindow(w);
 if(snap)w.localStorage.setItem('bzx-host-snap',JSON.stringify(snap));
 /* Phase-based rolls: plain 0.9s (skip every stage) until the stats call,
    then the exact goal sequence. Immune to how many rolls dealt earlier. */
 let phase=0;
 const statsRolls=seqRandom([0.9,0.9,0.05,0]);
 w.Math.random=()=>phase===0?0.9:statsRolls();
 w.fetch=async(url,init)=>{if(String(url).includes('/api/host-stats')){phase=1;return {ok:true,json:async()=>stats};}return fetch(new URL(url,w.location.href),init);};
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 return {w,line:()=>w.document.querySelector('[data-host-line]').textContent,errors};
}

test('signed-in goal nudges use real stats (120 points to the next name up)',async t=>{
 const {line,errors}=await statsDom(t,{snap:{points:500,wins:1},stats:{points:500,gap:120,rank:4,slots:2,joins:3,wins:1,anniversary:0}});
 await waitFor(()=>/120 points/.test(line()));
 assert.deepEqual(errors,[]);
});

test('a new win since the last visit earns a milestone reaction',async t=>{
 const {line,errors}=await statsDom(t,{snap:{points:500,wins:0},stats:{points:640,gap:120,rank:4,slots:2,joins:3,wins:1,anniversary:0}});
 await waitFor(()=>/verified win|Victory recorded/.test(line()));
 assert.deepEqual(errors,[]);
});

test('the poll endpoint counts votes, keeps one vote per signed-in player and rejects junk',async t=>{
 const {origin,user}=await boot(t);
 const fan=user('aarav','Aarav Shah');
 const state=async(cookie='')=>{const r=await fetch(origin+'/api/host-poll',{headers:{cookie}});assert.equal(r.status,200);return r.json();};
 const vote=async(body,cookie='')=>fetch(origin+'/api/host-poll',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',cookie},body});
 let s=await state();
 assert.deepEqual(s.counts,HOST_POLL.options.map(o=>o.base),'seeded counts on day one');
 assert.equal(s.total,900);assert.equal(s.mine,null);assert.equal(s.line,null);
 let r=await vote('option=1');assert.equal(r.status,200);
 let j=await r.json();assert.equal(j.counts[1],HOST_POLL.options[1].base+1);assert.equal(j.mine,1);assert.match(j.line,/Riverside/);
 r=await vote('option=9');assert.equal(r.status,400,'out-of-range option rejected');
 r=await vote('option=abc');assert.equal(r.status,400,'non-numeric option rejected');
 r=await vote('option=0',fan.cookie);j=await r.json();assert.equal(j.mine,0);assert.equal(j.counts[0],HOST_POLL.options[0].base+1);
 r=await vote('option=2',fan.cookie);j=await r.json();assert.equal(j.mine,0,'a second signed-in vote does not move');assert.deepEqual(j.counts,[HOST_POLL.options[0].base+1,HOST_POLL.options[1].base+1,HOST_POLL.options[2].base]);
 s=await state(fan.cookie);assert.equal(s.mine,0);assert.match(s.line,/Pochinok/);
});

test('host-stats serves the signed-in player\'s real points, gap, joins, wins and squad seats',async t=>{
 const {db,origin,user}=await boot(t);
 const guest=await fetch(origin+'/api/host-stats');assert.equal(guest.status,401,'guests get no stats');
 const fan=user('aarav','Aarav Shah');
 const get=async()=>{const r=await fetch(origin+'/api/host-stats',{headers:{cookie:fan.cookie}});assert.equal(r.status,200);return r.json();};
 assert.deepEqual(await get(),{points:0,gap:null,rank:null,joins:0,wins:0,slots:0,anniversary:0});
 const org=user('hostorg','Host Org','organizer');
 db.prepare("UPDATE users SET org_name='Arena Host',org_status='approved' WHERE id=?").run(org.uid);
 const rival=user('rival','Rival Ray');
 const tid=randomUUID(),mid=randomUUID();
 db.prepare("INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,status,created,code,private,entry_type) VALUES(?,?,?,?,?,?,?,?,?,'Completed',?,?,0,'solo')")
  .run(tid,org.uid,'Done Cup','Finished','Solo',Date.now()-3600000,Date.now()-7200000,48,'Play fair',Date.now(),'DONE01');
 db.prepare('INSERT INTO matches(id,tid,title,starts,room,kill_points,placement) VALUES(?,?,?,?,?,?,?)').run(mid,tid,'Match 1',Date.now()-3600000,'','1','10');
 db.prepare('INSERT INTO results(mid,uid,position,kills,score,submitted,submitter) VALUES(?,?,?,?,?,?,?)').run(mid,rival.uid,1,5,220,Date.now(),org.uid);
 db.prepare('INSERT INTO results(mid,uid,position,kills,score,submitted,submitter) VALUES(?,?,?,?,?,?,?)').run(mid,fan.uid,2,3,100,Date.now(),org.uid);
 db.prepare('INSERT INTO registrations(tid,uid) VALUES(?,?)').run(tid,fan.uid);
 const sid=randomUUID();
 db.prepare('INSERT INTO squads(id,owner,name,description,language,mode,capacity,recruiting) VALUES(?,?,?,?,?,?,?,1)').run(sid,fan.uid,'Fan Squad','d','English','Squad',4);
 db.prepare("INSERT INTO members(sid,uid,status,invited) VALUES(?,?, 'member',0)").run(sid,fan.uid);
 const s=await get();
 assert.equal(s.points,100);assert.equal(s.gap,120);assert.equal(s.rank,2);
 assert.equal(s.joins,1);assert.equal(s.wins,0);assert.equal(s.slots,3);
});

test('seasonal outfits swap by date in the server markup',()=>{
 const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
 const version=()=>'v123456789';
 const photoOf=html=>html.match(/data-host-photo src="([^"]+)"/)?.[1]||'';
 const jan=arenaHostMarkup({path:'/squads',esc,version,now:new Date(2026,0,15,10,0)});
 assert.match(photoOf(jan),/host-meera-winter\.png\?v=v123456789/,'January shows winter Meera');
 const jun=arenaHostMarkup({path:'/squads',esc,version,now:new Date(2026,5,15,10,0)});
 assert.match(photoOf(jun),/^\/host-meera\.png\?v=v123456789$/,'June shows the classic Meera');
 const xmas=arenaHostMarkup({path:'/tournaments',esc,version,now:new Date(2026,11,28,10,0)});
 assert.match(photoOf(xmas),/host-zara-trophy\.png/,'New Year week shows trophy Zara');
});

test('auth pages stay host-free: no floating host on sign-in or sign-up',async t=>{
 const {html,origin}=await boot(t);
 for(const path of ['/login','/signup']){
  const {dom,errors}=jsdomFor(t,await html(path),origin+path);
  const w=dom.window;neutralWindow(w);
  w.fetch=async url=>fetch(new URL(url,w.location.href));
  w.Math.random=()=>0.9;
  w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
  const dock=()=>w.document.querySelector('[data-arena-host]');
  assert.equal(dock().hidden,true,`no host dock shows on ${path}`);
  assert.equal(w.document.querySelector('[data-host-role]').textContent.split(' ·')[0],'Aanya','the hidden dock still carries Aanya');
  assert.match(w.document.querySelector('[data-host-photo]').getAttribute('src'),/host-aanya-auth\.png/,'the hidden dock wears the evening look');
  assert.equal(w.document.querySelector('[data-host-cta]').hidden,true,'no self-referential signup button');
  w.document.querySelector('[data-host-tap]').click();
  w.document.querySelector('[data-host-bubble]').click();
  assert.equal(dock().hidden,true,'taps cannot summon her on auth pages');
  assert.deepEqual(errors,[]);
 }
});
