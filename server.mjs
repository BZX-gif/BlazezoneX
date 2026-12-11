import {deploymentPool,makeDatabase} from './database.mjs';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {gzipSync,brotliCompressSync,constants as zlibConstants} from 'node:zlib';
const derive=promisify(scrypt), now=Date.now, id=randomUUID;
const esc=(s='')=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hash=s=>createHash('sha256').update(s).digest('hex');
const dtf=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const date=n=>dtf.format(n)+' IST';
const link=(f,k,max=200)=>{const v=(f.get(k)||'').trim();if(!v)return '';if(v.length>max||!/^https:\/\/[^\s<>"']+\.[^\s<>"']+/i.test(v))fail('Enter a full link starting with https://');return v;};
const insta=(f,k='instagram',max=64)=>{const v=(f.get(k)||'').trim().replace(/^@/,'');if(!v)return '';if(v.length>max||!/^[A-Za-z0-9._]+$/.test(v))fail('Instagram handle may use letters, numbers, dots and underscores.');return v;};
const gameRoles=['IGL','Rusher','Sniper','Marksman','Support','Flex'];
const gameRole=f=>{const v=text(f,'game_role',12);if(!gameRoles.includes(v))fail('Select your in-game role.');return v;};
const codeAlphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const genCode=()=>Array.from({length:6},()=>codeAlphabet[Math.floor(Math.random()*codeAlphabet.length)]).join('');
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const text=(f,k,max,min=1)=>{const v=(f.get(k)||'').trim();if(v.length<min||v.length>max)fail(`Check ${k}: expected ${min}–${max} characters.`);return v;};
const num=(f,k,min,max)=>{const v=Number(text(f,k,10));if(!Number.isInteger(v)||v<min||v>max)fail(`Check ${k}: expected ${min}–${max}.`);return v;};
const time=(f,k)=>{const v=text(f,k,16,16);const d=Date.parse(v+'+05:30');if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v)||!Number.isFinite(d))fail('Enter a valid date and time in IST.');return d;};
const modes=['Solo','Duo','Squad'];
const mode=f=>{const v=text(f,'mode',8);if(!modes.includes(v))fail('Select a mode.');return v;};
const icons={
 home:'<path d="M3 11 12 4l9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
 trophy:'<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
 users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
 chart:'<path d="M3 3v18h18"/><path d="M7 16v-5"/><path d="M12 16V8"/><path d="M17 16v-3"/>',
 message:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
 arrow:'<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
 check:'<path d="M20 6 9 17l-5-5"/>',
 alert:'<path d="m10.29 3.86-8.47 14A2 2 0 0 0 3.53 21h16.94a2 2 0 0 0 1.71-3.14l-8.47-14a2 2 0 0 0-3.42 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
 flag:'<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
 user:'<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
 grid:'<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
 logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
 calendar:'<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
 search:'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
 plus:'<path d="M12 5v14"/><path d="M5 12h14"/>',
 menu:'<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>',
 chevronLeft:'<path d="m15 18-6-6 6-6"/>',
 chevronRight:'<path d="m9 18 6-6-6-6"/>',
 clock:'<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'
};
const ic=(name,cls='')=>`<svg class="ic${cls?' '+cls:''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||''}</svg>`;
const options=(values,labels={},selected='')=>values.map(v=>`<option value="${esc(v)}"${v===selected?' selected':''}>${esc(labels[v]||v)}</option>`).join('');
const field=(name,label,type='text',attrs='required maxlength="120"')=>type==='password'
 ? `<div class="field"><label for="${name}">${label}</label><span class="pw"><input id="${name}" name="${name}" type="password" ${attrs}><button type="button" class="pw-toggle" data-pw="${name}" aria-pressed="false" aria-label="Show password">Show</button></span></div>`
 : `<label class="field"><span>${label}</span><input name="${name}" type="${type}" ${attrs}></label>`;
const area=(name,label,max)=>`<label class="field"><span>${label}</span><textarea name="${name}" required maxlength="${max}"></textarea></label>`;
const select=(name,label,values,labels,selected)=>`<label class="field"><span>${label}</span><select name="${name}">${options(values,labels,selected)}</select></label>`;
const form=(action,body,label,cls='panel form')=>{const inline=cls.split(' ').includes('inline'),primary=cls.includes(' primary'),danger=cls.includes(' danger');const b=inline?`btn-sm${primary?' primary':''}${danger?' danger':''}`:primary?'btn':danger?'btn danger':'btn secondary';return `<form class="${cls}" method="post" action="${action}">${body}<button class="${b}">${label}</button></form>`;};
const empty=(title,body,icon='home')=>`<div class="empty"><span class="empty-icon">${ic(icon)}</span><h3>${title}</h3><p>${body}</p></div>`;
const heading=(tag,title,desc,img)=>img?`<div class="page-jumbo" style="--jumbo:url(/${img})"><div class="page-jumbo-inner"><p class="eyebrow">${tag}</p><h1>${title}</h1>${desc?`<p class="lede">${desc}</p>`:''}</div></div>`:`<div class="heading"><p class="eyebrow">${tag}</p><h1>${title}</h1>${desc?`<p class="lede">${desc}</p>`:''}</div>`;
const nav=[['/','Home','home'],['/tournaments','Tournaments','trophy'],['/squads','Squads','users'],['/rankings','Rankings','chart'],['/community','Community','message']];
const assetFiles={'/style.css':['style.css','text/css; charset=utf-8'],'/arena.jpg':['arena.jpg','image/jpeg'],'/tournaments.jpg':['tournaments.jpg','image/jpeg'],'/squads.jpg':['squads.jpg','image/jpeg'],'/rankings.jpg':['rankings.jpg','image/jpeg'],'/community.jpg':['community.jpg','image/jpeg'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/favicon.svg':['favicon.svg','image/svg+xml']};
const assetBodies={},versions={};
for(const [url,[file,mime]] of Object.entries(assetFiles)){
 const body=readFileSync(new URL(`./public/${file}`,import.meta.url));
 const v=createHash('sha256').update(body).digest('hex').slice(0,10);versions[file]=v;
 const packable=mime.startsWith('text/')||mime.includes('javascript')||mime.includes('svg');
 assetBodies[url]={body,mime,v,etag:`W/"${v}"`,gz:packable?gzipSync(body):null,br:packable?brotliCompressSync(body,{params:{[zlibConstants.BROTLI_PARAM_QUALITY]:6}}):null};
}
const SCHEMA=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const pickEncoding=(req,payload)=>{
 if(payload.body.length<1024)return [null,payload.body];
 const ae=req.headers['accept-encoding']||'';
 if(ae.includes('br')&&payload.br)return ['br',payload.br];
 if(ae.includes('gzip'))return ['gzip',payload.gz||gzipSync(payload.body)];
 return [null,payload.body];
};
const pageMeta=path=>{
 const seg=path.split('/').filter(Boolean)[0]||'home';
 const map={
  home:['BlazeZoneX · Free Fire Tournaments, Squads & Rankings','The independent competitive Free Fire arena. Free tournaments with open registration, honest standings, audited results and squad recruitment.'],
  tournaments:['Tournaments · BlazeZoneX','Browse free Fire tournaments with open registration, live standings and audited results.'],
  squads:['Squads · BlazeZoneX','Find Free Fire teammates who play the way you do. Squad recruitment on BlazeZoneX.'],
  rankings:['Rankings · BlazeZoneX','Competitive Free Fire standings: top players and organizers, calculated from completed tournaments.'],
  community:['Community · BlazeZoneX','Tournament highlights, squad talk and the Free Fire community beyond the match.'],
  dashboard:['Dashboard · BlazeZoneX','Your personal workspace on BlazeZoneX.'],
  organizer:['Organizer workspace · BlazeZoneX','Create and manage free Fire tournaments.'],
  admin:['Moderation · BlazeZoneX','Staff console.'],
  login:['Sign in · BlazeZoneX','Sign in to manage your tournaments, squads and profile.'],
  signup:['Create account · BlazeZoneX','Free forever — set up your profile and enter your first tournament in minutes.'],
  players:['Player profile · BlazeZoneX','Public Free Fire profile on BlazeZoneX.'],
  info:['Info · BlazeZoneX','Platform information, guidelines and policies.']
 };
 return map[seg]||map.home;
};
const logo='<a class="brand" href="/"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/></svg></span><span class="brand-text">BLAZEZONE<b>X</b></span></a>';
function layout(path,u,body){const current=href=>path===href||(href!=='/'&&path.startsWith(href+'/'));const [title,desc]=pageMeta(path);return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#07080a">
<meta name="color-scheme" content="dark">
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="BlazeZoneX">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta name="twitter:card" content="summary">
<title>${esc(title)}</title>
<link rel="icon" href="/favicon.svg?v=${versions['favicon.svg']}" type="image/svg+xml">
${path==='/'?'<link rel="preload" as="image" href="/arena.jpg" fetchpriority="high">':''}
<link rel="stylesheet" href="/style.css?v=${versions['style.css']}">
<script src="/app.js?v=${versions['app.js']}" defer></script>
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header class="site-header">
 <div class="header-inner">
  ${logo}
  <nav class="site-nav" id="site-nav" aria-label="Main navigation">${nav.map(([href,label,icon])=>`<a href="${href}"${current(href)?' class="current" aria-current="page"':''}>${ic(icon)}<span>${label}</span></a>`).join('')}</nav>
  <div class="account">${u?`<a class="account-link" href="/dashboard">${ic('grid')}<span>Dashboard</span></a>${form('/logout','','Sign out','inline')}`:'<a class="account-link" href="/login">Sign in</a><a class="button" href="/signup">Join now</a>'}</div>
  <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="Toggle navigation menu">${ic('menu')}</button>
 </div>
</header>
<main id="content">${body}</main>
<footer class="site-footer">
 <div class="footer-inner">
  <div class="footer-col footer-brand">${logo}<p>The independent arena for Free Fire competition. Free tournaments, honest standings, real squads.</p></div>
  <nav class="footer-col" aria-label="Platform"><h4>Platform</h4>${[['/tournaments','Tournaments'],['/squads','Squads'],['/rankings','Rankings'],['/community','Community']].map(([h,l])=>`<a href="${h}">${l}</a>`).join('')}</nav>
  <nav class="footer-col" aria-label="Company"><h4>Company</h4>${[['about','About'],['guidelines','Community Guidelines'],['privacy','Privacy Policy'],['terms','Terms of Service'],['contact','Contact / Report an Issue']].map(([p,l])=>`<a href="/info/${p}">${l}</a>`).join('')}</nav>
 </div>
 <div class="footer-base"><span>© ${new Date().getFullYear()} BlazeZoneX</span><span>Independent gaming community · Not affiliated with Garena</span></div>
</footer>
</body>
</html>`;}
export function createApp(file=':memory:', origin='', {readOnly=false,pool}={}){
 const db=pool?null:new DatabaseSync(file);db?.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');db?.exec(SCHEMA);if(db){for(const alter of ['ALTER TABLE tournaments ADD COLUMN code TEXT','ALTER TABLE tournaments ADD COLUMN private INTEGER NOT NULL DEFAULT 0','ALTER TABLE members ADD COLUMN invited INTEGER NOT NULL DEFAULT 0','ALTER TABLE users ADD COLUMN lft INTEGER NOT NULL DEFAULT 0',"ALTER TABLE users ADD COLUMN ff_uid TEXT NOT NULL DEFAULT ''","ALTER TABLE users ADD COLUMN game_role TEXT NOT NULL DEFAULT ''","ALTER TABLE users ADD COLUMN instagram TEXT NOT NULL DEFAULT ''","ALTER TABLE users ADD COLUMN youtube TEXT NOT NULL DEFAULT ''"]){try{db.exec(alter)}catch(e){if(!/duplicate column/i.test(e.message||''))throw e;}}for(let pass=0;pass<5;pass++){const missing=db.prepare('SELECT id FROM tournaments WHERE code IS NULL').all();if(!missing.length)break;for(const r of missing){try{db.prepare('UPDATE tournaments SET code=? WHERE id=?').run(genCode(),r.id)}catch{}}}try{db.exec('CREATE UNIQUE INDEX IF NOT EXISTS tournaments_code ON tournaments(code)')}catch{}}
 const {get,all,run,atomic}=makeDatabase(db,pool);
 const audit=(u,action,target)=>run('INSERT INTO audit VALUES(?,?,?,?,?)',id(),u.id,action,target,now());
 const own=(item,u)=>{if(!item)fail('Not found.',404);if(item.owner!==u.id)fail('You do not have permission to manage this item.',403);};
 const open=t=>t.status==='Published'&&now()<t.deadline&&now()<t.starts;
 const tournament=(tid)=>get('SELECT t.*,u.name organizer,u.handle,u.youtube,u.instagram,u.ff_uid,(SELECT count(*) FROM registrations WHERE tid=t.id) registered FROM tournaments t JOIN users u ON u.id=t.owner WHERE t.id=?',tid);
 const statusClass=s=>s==='Published'?'open':s==='Ongoing'?'live':s==='Cancelled'?'danger':'muted';
 const card=t=>`<article class="card"><div class="card-top"><span class="chip">Free Fire · ${esc(t.mode)}</span><span class="badge ${open(t)?(t.registered<t.capacity?'open':'muted'):statusClass(t.status)}">${open(t)?(t.registered<t.capacity?'Registration open':'Full'):t.status==='Published'?'Registration closed':esc(t.status)}</span></div><h3><a href="/tournaments/${t.id}">${esc(t.title)}</a></h3><p class="card-meta">By ${esc(t.organizer)} · ${t.status!=='Completed'&&t.status!=='Cancelled'&&t.starts>now()?`<time data-cd="${t.starts}">${date(t.starts)}</time>`:date(t.starts)}</p><div class="meter"><div style="width:${Math.min(100,Math.round(100*t.registered/t.capacity))}%"></div></div><div class="card-foot"><span>${t.registered} / ${t.capacity} registered</span><span class="slots">${t.capacity-t.registered} slots left</span></div></article>`;
 const list=(where,params=[],offset=0,order='starts,id')=>all(`SELECT t.*,u.name organizer,(SELECT count(*) FROM registrations WHERE tid=t.id) registered FROM tournaments t JOIN users u ON t.owner=u.id WHERE ${where} ORDER BY ${order} LIMIT 12 OFFSET ?`,...params,offset);
 const rank=(type,offset=0)=>type==='organizers'?all("SELECT u.name,u.handle,count(*) score FROM tournaments t JOIN users u ON u.id=t.owner WHERE status='Completed' AND t.private=0 GROUP BY u.id ORDER BY score DESC,u.handle LIMIT 20 OFFSET ?",offset):all("SELECT u.name,u.handle,sum(r.score) score FROM results r JOIN users u ON u.id=r.uid JOIN matches m ON m.id=r.mid JOIN tournaments t ON t.id=m.tid WHERE t.status='Completed' AND t.private=0 GROUP BY u.id ORDER BY score DESC,u.handle LIMIT 20 OFFSET ?",offset);
 const tiles=(rows,msg)=>rows.length?`<div class="grid">${rows.map(card).join('')}</div>`:empty('No tournaments yet',msg,'trophy');
 const report=target=>`<details class="report"><summary>${ic('flag')}<span>Report an issue</span></summary>${form('/report',`<input type="hidden" name="target" value="${esc(target)}">${area('reason','Reason',500)}`,'Submit report')}</details>`;
 const rates=new Map();
 const server=createServer(async(req,res)=>{
  let u,path='/';
  const html=(s,status=200)=>{const [enc,blob]=pickEncoding(req,{body:Buffer.from(layout(path,u,(readOnly?`<p class="notice">${ic('alert')}<span>Read-only preview: accounts and registrations are unavailable on this deployment.</span></p>`:'')+s))});res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Vary':'Accept-Encoding',...(enc?{'Content-Encoding':enc}:{})});res.end(req.method==='HEAD'?undefined:blob);};
  const go=(url,cookie)=>{res.writeHead(303,{Location:url,...(cookie?{'Set-Cookie':cookie}:{})});res.end();};
  const secure=origin.startsWith('https:')||req.headers['x-forwarded-proto']==='https';
  const cookie=(value,max)=>`bzx=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${max}${secure?'; Secure':''}`;
  res.setHeader('Content-Security-Policy',"default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'self'; script-src 'self'; frame-ancestors "+(origin?"'none'":'*'));if(origin.startsWith('https:'))res.setHeader('Strict-Transport-Security','max-age=31536000');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  try{
   const url=new URL(req.url,'http://local');path=url.pathname;const [,page,key,sub]=path.split('/');
   if((req.method==='GET'||req.method==='HEAD')&&Object.hasOwn(assetBodies,path)){
    const a=assetBodies[path],versioned=url.searchParams.get('v')===a.v;
    const cache=versioned?'public, max-age=31536000, immutable':'public, max-age=3600';
    if(req.headers['if-none-match']===a.etag){res.writeHead(304,{'ETag':a.etag,'Cache-Control':cache,'Vary':'Accept-Encoding'});return res.end();}
    const [enc,blob]=pickEncoding(req,a);
    res.writeHead(200,{'Content-Type':a.mime,'Cache-Control':cache,'ETag':a.etag,'Vary':'Accept-Encoding',...(enc?{'Content-Encoding':enc}:{})});
    return res.end(req.method==='HEAD'?undefined:blob);
   }
   const token=(req.headers.cookie||'').match(/(?:^|;\s*)bzx=([a-f0-9]{64})(?:;|$)/)?.[1];
   if(token)u=await get('SELECT u.id,u.role,u.name,u.handle,u.bio,u.ff_uid,u.game_role,u.instagram,u.youtube FROM sessions s JOIN users u ON u.id=s.uid WHERE s.id=? AND s.expires>?',hash(token),now());
   if(req.method==='POST'){
    if(readOnly)fail('This deployment has no persistent database. Account and tournament changes are disabled.',503);
    const expected=origin||`${secure?'https':'http'}://${req.headers.host}`;
    const requestOrigin=req.headers.origin;
    const expectedUrl=new URL(expected);

    const sameOriginNavigation =
      requestOrigin === 'null' &&
      req.headers['sec-fetch-site'] === 'same-origin' &&
      req.headers['sec-fetch-mode'] === 'navigate' &&
      req.headers.host === expectedUrl.host &&
      secure === (expectedUrl.protocol === 'https:');

    if(requestOrigin !== expected && !sameOriginNavigation) {
      fail('Request origin not allowed.',403);
    }
    if(!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))fail('Unsupported form type.',415);
    const cutoff=now();if(rates.size>1000)for(const [k,v] of rates)if(v.end<cutoff)rates.delete(k);
    const bucket=(u?.id||req.socket.remoteAddress)+(['login','signup'].includes(page)?':auth':':write');
    let rate=rates.get(bucket);if(!rate||rate.end<cutoff){if(rates.size>=5000)fail('Try again later.',429);rates.set(bucket,rate={end:cutoff+60000,count:0});}
    if(++rate.count>(['login','signup'].includes(page)?8:30))fail('Too many requests. Try again in a minute.',429);
    let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16000)fail('Form is too large.',413);}const f=new URLSearchParams(raw);
    if(page==='signup'||page==='login'){
     const email=text(f,'email',254).toLowerCase(),pass=f.get('password')||'';
     if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||pass.length<12||pass.length>128)fail('Enter a valid email and a password of 12–128 characters.');
     let account=await get('SELECT * FROM users WHERE email=?',email);
     if(page==='signup'){
      const name=text(f,'name',50,2),handle=text(f,'handle',24,3).toLowerCase(),role=text(f,'role',12),ff=text(f,'ff_uid',24,0),yt=link(f,'youtube',200),ig=insta(f);
      if(!/^[a-z0-9_]{3,24}$/.test(handle)||!['player','organizer'].includes(role))fail('Use a valid username and account type.');
      if(account||await get('SELECT id FROM users WHERE handle=?',handle))fail('Email or username is unavailable.');
      const uid=id(),salt=randomBytes(16).toString('hex'),digest=await derive(pass,salt,64);
      try{await run('INSERT INTO users(id,email,password,name,handle,role,ff_uid,youtube,instagram) VALUES(?,?,?,?,?,?,?,?,?)',uid,email,`${salt}:${digest.toString('hex')}`,name,handle,role,ff,yt,ig);}catch(e){if(e.errcode===2067||e.code==='23505')fail('Email or username is unavailable.');throw e;}
      account={id:uid};
     }else{
      const [salt,digest]=account?.password.split(':')||['00000000000000000000000000000000','0'.repeat(128)];
      if(!timingSafeEqual(await derive(pass,salt,64),Buffer.from(digest,'hex'))||!account)fail('Email or password is incorrect.',401);
     }
     const session=randomBytes(32).toString('hex');await atomic(async()=>{await run('DELETE FROM sessions WHERE expires<=? OR id=?',now(),token?hash(token):'');await run('INSERT INTO sessions VALUES(?,?,?)',hash(session),account.id,now()+604800000);});return go('/dashboard',cookie(session,604800));
    }
    if(!u)return go('/login');
    if(page==='logout'){await run('DELETE FROM sessions WHERE id=?',hash(token));return go('/',cookie('',0));}
    if(page==='profile'){await run('UPDATE users SET name=?,bio=?,ff_uid=?,instagram=?,youtube=? WHERE id=?',text(f,'name',50,2),text(f,'bio',300,0),text(f,'ff_uid',24,0),insta(f),link(f,'youtube',200),u.id);return go('/dashboard?saved=1');}
    if(page==='lft'){if(u.role!=='player')fail('A player account is required.',403);if(f.get('off')==='1'){await run('UPDATE users SET lft=0 WHERE id=?',u.id);return go('/squads?saved=1');}const ff=text(f,'ff_uid',24,4),r=gameRole(f),ig=insta(f);await run('UPDATE users SET lft=1,ff_uid=?,game_role=?,instagram=? WHERE id=?',ff,r,ig,u.id);return go('/squads?saved=1');}
    if(page==='upgrade'){if(u.role!=='player')fail('Only player accounts can become organizers.',403);const ff=text(f,'ff_uid',24,4),yt=link(f,'youtube',200),ig=insta(f);if(!yt)fail('Add your YouTube channel link — it is shown next to your tournaments.');await run("UPDATE users SET role='organizer',ff_uid=?,youtube=?,instagram=? WHERE id=?",ff,yt,ig,u.id);await audit(u,'become organizer',u.id);return go('/organizer?saved=1');}
    if(page==='tournaments'){
     if(!key){
      if(u.role!=='organizer')fail('An organizer account is required.',403);
      const title=text(f,'title',85),description=text(f,'description',1500),rules=text(f,'rules',2000),m=mode(f),starts=time(f,'starts'),deadline=time(f,'deadline'),capacity=num(f,'capacity',2,48),tid=id();
      if(deadline<=now()||deadline>=starts)fail('Registration must close in the future and before the start.');
      await atomic(async()=>{const dt=new Date(now()+19800000),month=Date.UTC(dt.getUTCFullYear(),dt.getUTCMonth(),1)-19800000;if((await get('SELECT count(*) n FROM tournaments WHERE owner=? AND created>=?',u.id,month)).n>=10)fail('Monthly limit of 10 tournaments reached.',409);const code=genCode();await run('INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,created,code,private) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',tid,u.id,title,description,m,starts,deadline,capacity,rules,now(),code,f.has('private')?1:0);await audit(u,'create tournament',tid);});return go(`/tournaments/${tid}?saved=1`);
     }
     await atomic(async()=>{
      const t=await tournament(key);if(!t||(t.status==='Draft'&&t.owner!==u.id))fail('Tournament not found.',404);
      if(sub==='join'||sub==='leave'){
       if(u.role!=='player')fail('A player account is required.',403);if(!open(t))fail('Registration is closed.',409);
       if(sub==='leave')await run('DELETE FROM registrations WHERE tid=? AND uid=?',key,u.id);
       else{if(await get('SELECT 1 FROM registrations WHERE tid=? AND uid=?',key,u.id))fail('You already registered.',409);if(t.registered>=t.capacity)fail('This tournament is full.',409);await run('INSERT INTO registrations VALUES(?,?)',key,u.id);}
      }else{
       own(t,u);
       if(sub==='status'){
        const next=text(f,'status',24), transitions={Draft:'Published',Published:'Registration Closed','Registration Closed':'Ongoing',Ongoing:'Completed'};
        if(next==='Cancelled'){if(!transitions[t.status])fail('This tournament cannot be cancelled.');}else if(transitions[t.status]!==next)fail('Invalid tournament transition.');
        if(next==='Published'&&(!open({...t,status:next})||(await get("SELECT count(*) n FROM tournaments WHERE owner=? AND status IN ('Published','Registration Closed','Ongoing')",u.id)).n>=2))fail('Check the deadline and the limit of two active tournaments.',409);
        if(next==='Ongoing'&&now()<t.starts)fail('The scheduled start has not arrived.');
        await run('UPDATE tournaments SET status=?,reason=? WHERE id=?',next,next==='Cancelled'?text(f,'reason',500):null,key);await audit(u,`status ${next}`,key);
       }else if(sub==='edit'){
        if(t.status!=='Draft')fail('Only drafts can be edited.');await run('UPDATE tournaments SET title=?,description=?,rules=?,private=? WHERE id=?',text(f,'title',85),text(f,'description',1500),text(f,'rules',2000),f.has('private')?1:0,key);await audit(u,'edit tournament',key);
       }else if(sub==='match'){
        if(!['Published','Registration Closed','Ongoing'].includes(t.status))fail('Matches can only be added to active tournaments.');
        if((await get('SELECT count(*) n FROM matches WHERE tid=?',key)).n>=100)fail('Match limit reached.',409);
        const starts=time(f,'starts'), raw=text(f,'placement',300),placement=raw.split(',').map(x=>Number(x.trim()));if(starts<t.starts||!/^\d+(\s*,\s*\d+)*$/.test(raw)||placement.length>48||placement.some(x=>x>1000))fail('Check match time and placement scoring.');
        await run('INSERT INTO matches VALUES(?,?,?,?,?,?,?)',id(),key,text(f,'title',85),starts,text(f,'room',500),num(f,'kill_points',0,100),JSON.stringify(placement));
       }else if(sub==='result'){
        if(!['Ongoing','Completed'].includes(t.status))fail('Results require an ongoing or completed tournament.');
        const mid=text(f,'match',40),uid=text(f,'player',40),m=await get('SELECT * FROM matches WHERE id=? AND tid=?',mid,key);if(!m||!await get('SELECT 1 FROM registrations WHERE tid=? AND uid=?',key,uid))fail('Invalid match or unregistered player.');if(now()<m.starts)fail('This match has not started.');
        const pos=num(f,'position',1,t.registered),kills=num(f,'kills',0,100),score=(JSON.parse(m.placement)[pos-1]||0)+kills*m.kill_points,old=await get('SELECT position,kills,score FROM results WHERE mid=? AND uid=?',mid,uid);if(t.status==='Completed'&&!old)fail('Completed tournaments allow corrections only.',409);if(await get('SELECT 1 FROM results WHERE mid=? AND position=? AND uid<>?',mid,pos,uid))fail('That position is already assigned.',409);
        await run('INSERT INTO results VALUES(?,?,?,?,?,?,?) ON CONFLICT(mid,uid) DO UPDATE SET position=excluded.position,kills=excluded.kills,score=excluded.score,submitted=excluded.submitted,submitter=excluded.submitter',mid,uid,pos,kills,score,now(),u.id);await audit(u,old?`result correction ${JSON.stringify(old)}`:'result submitted',`${mid}:${uid}`);
       }else if(sub==='code'){own(t,u);let c=genCode();for(let i=0;i<4&&await get('SELECT 1 FROM tournaments WHERE code=?',c);i++)c=genCode();await run('UPDATE tournaments SET code=? WHERE id=?',c,key);await audit(u,'regenerate code',key);}else fail('Not found.',404);
      }
     });return go(`/tournaments/${key}?saved=1`);
    }
    if(page==='squads'){
     const sid=key||id();let next=`/squads/${sid}?saved=1`;await atomic(async()=>{
      if(!key){
       if(u.role!=='player')fail('A player account is required.',403);
       if(await get('SELECT 1 FROM squads WHERE owner=?',u.id))fail('You already own a squad. Delete your current squad before creating a new one.',409);
       await run('INSERT INTO squads(id,owner,name,description,language,mode,capacity) VALUES(?,?,?,?,?,?,?)',sid,u.id,text(f,'name',60),text(f,'description',600),text(f,'language',30),mode(f),num(f,'capacity',2,12));
       await run("INSERT INTO members(sid,uid,status) VALUES(?,?,'member')",sid,u.id);
       await audit(u,'create squad',sid);
       return;
      }
      const s=await get('SELECT * FROM squads WHERE id=?',sid);if(!s)fail('Squad not found.',404);
      if(sub==='request'){if(u.role!=='player')fail('A player account is required.',403);if(!s.recruiting||(await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",sid)).n>=s.capacity)fail('Recruitment is closed or the squad is full.',409);if(await get('SELECT 1 FROM members WHERE sid=? AND uid=?',sid,u.id))fail('You already have a membership or request.',409);if((await get("SELECT count(*) n FROM members WHERE uid=? AND status='pending'",u.id)).n>=10)fail('Pending request limit reached.');await run("INSERT INTO members(sid,uid,status,invited) VALUES(?,?,'pending',0)",sid,u.id);}
      else if(sub==='leave'){if(s.owner===u.id)fail('Owners cannot leave their own squad. Delete it from squad settings instead.');await run('DELETE FROM members WHERE sid=? AND uid=?',sid,u.id);}
      else if(sub==='invite'){own(s,u);const uid=text(f,'player',40);if(uid===u.id)fail('That player is you.');if(!await get("SELECT 1 FROM users WHERE id=? AND role='player'",uid))fail('Player not found.',404);if(await get('SELECT 1 FROM members WHERE sid=? AND uid=?',sid,uid))fail('That player already has a membership or request.',409);if((await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",sid)).n>=s.capacity)fail('The squad is full.',409);if((await get("SELECT count(*) n FROM members WHERE uid=? AND status='pending'",uid)).n>=10)fail('That player has too many pending requests.');await run("INSERT INTO members(sid,uid,status,invited) VALUES(?,?,'pending',1)",sid,uid);}
      else if(sub==='accept'){if(u.role!=='player')fail('A player account is required.',403);if(!await get("SELECT 1 FROM members WHERE sid=? AND uid=? AND status='pending' AND invited=1",sid,u.id))fail('No pending invitation.',404);if((await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",sid)).n>=s.capacity)fail('The squad is full.',409);await run("UPDATE members SET status='member' WHERE sid=? AND uid=?",sid,u.id);}
      else{
       own(s,u);
       if(sub==='edit'){await run('UPDATE squads SET name=?,description=?,recruiting=? WHERE id=?',text(f,'name',60),text(f,'description',600),f.get('recruiting')==='yes'?1:0,sid);return;}
       if(sub==='delete'){
        if(f.get('confirm')!=='yes')fail('Confirm deletion to permanently delete this squad.');
        await run('DELETE FROM members WHERE sid=?',sid);
        await run('DELETE FROM squads WHERE id=? AND owner=?',sid,u.id);
        await audit(u,'delete squad',sid);
        next='/squads?deleted=1';
        return;
       }
       const uid=text(f,'player',40);if(uid===u.id)fail('Cannot remove the owner.');
       if(sub==='approve'){if((await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",sid)).n>=s.capacity)fail('Squad is full.',409);await run("UPDATE members SET status='member' WHERE sid=? AND uid=? AND status='pending'",sid,uid);}
       else if(sub==='remove')await run('DELETE FROM members WHERE sid=? AND uid=?',sid,uid);
       else fail('Not found.',404);
      }
     });return go(next);
    }
    if(page==='community'&&!key){await run('INSERT INTO posts(id,uid,body,created) VALUES(?,?,?,?)',id(),u.id,text(f,'body',500),now());return go('/community?saved=1');}
    if(page==='report'){const target=text(f,'target',100),[kind,ref]=target.split(':');if(target!=='platform'&&!((kind==='tournament'&&await get("SELECT 1 FROM tournaments WHERE id=? AND status<>'Draft'",ref||''))||(kind==='squad'&&await get('SELECT 1 FROM squads WHERE id=?',ref||''))||(kind==='post'&&await get('SELECT 1 FROM posts WHERE id=? AND hidden=0',ref||''))))fail('Invalid report target.');await atomic(async()=>{if(await get('SELECT 1 FROM reports WHERE uid=? AND target=?',u.id,target))fail('You already reported this item.',409);await run('INSERT INTO reports(id,uid,target,body) VALUES(?,?,?,?)',id(),u.id,target,text(f,'reason',500));});return go('/dashboard?saved=1');}
    if(page==='admin'&&key){if(!['admin','moderator'].includes(u.role))fail('Access denied.',403);await atomic(async()=>{const r=await get('SELECT * FROM reports WHERE id=? AND resolved=0',key);if(!r)fail('Report not found.',404);if(f.get('hide')==='yes'&&r.target.startsWith('post:'))await run('UPDATE posts SET hidden=1 WHERE id=?',r.target.slice(5));await run('UPDATE reports SET resolved=1 WHERE id=?',key);await audit(u,'resolve report',key);});return go('/admin?saved=1');}
    fail('Not found.',404);
   }
   if(req.method!=='GET')fail('Method not allowed.',405);
   const notice=page==='squads'&&!key&&url.searchParams.has('deleted')?`<p class="notice" role="status">${ic('check')}<span>Squad deleted. You can create a new squad whenever you are ready.</span></p>`:url.searchParams.has('saved')?`<p class="notice" role="status">${ic('check')}<span>Changes saved successfully.</span></p>`:'';
   const show=s=>html(notice+s);
   const offset=(Math.min(1000,Math.max(1,parseInt(url.searchParams.get('p'),10)||1))-1);
   const pager=(size,rows)=>{const link=n=>{const q=new URLSearchParams(url.searchParams);q.set('p',n);return `?${esc(q.toString())}`;};return `<nav class="pager" aria-label="Pagination">${offset?`<a href="${link(offset)}">${ic('chevronLeft')}Previous</a>`:''}${rows.length===size?`<a href="${link(offset+2)}">Next${ic('chevronRight')}</a>`:''}</nav>`;};
   const dots=(n,max)=>`<span class="slots-dots" aria-hidden="true">${'<i class="on"></i>'.repeat(Math.min(n,max))}${'<i></i>'.repeat(Math.max(0,max-n))}</span>`;
  const creatorLinks=x=>(x.youtube||x.instagram)?`<p class="creator-links">${x.youtube?`<a class="btn-sm" href="${esc(x.youtube)}" rel="noreferrer noopener" target="_blank">${ic('arrow')}YouTube channel</a>`:''}${x.instagram?`<a class="btn-sm" href="https://instagram.com/${esc(x.instagram)}" rel="noreferrer noopener" target="_blank">Instagram · @${esc(x.instagram)}</a>`:''}</p>`:'';
  const profile=(name,handle)=>`<a class="person" href="/players/${esc(handle)}"><span class="avatar" aria-hidden="true">${esc((name||'?').trim().slice(0,1)||'?')}</span><span>${esc(name)}</span></a>`;
   const posts=(n,off=0)=>all('SELECT p.*,u.name,u.handle FROM posts p JOIN users u ON u.id=p.uid WHERE hidden=0 ORDER BY p.created DESC,p.id LIMIT ? OFFSET ?',n,off);
   const post=p=>`<article class="card post"><div class="post-head">${profile(p.name,p.handle)}<span class="dot">·</span><span>${date(p.created)}</span></div><p class="prose">${esc(p.body)}</p>${u?report('post:'+p.id):''}</article>`;
   const squadRows=(where='TRUE',params=[],off=0)=>all(`SELECT s.*,(SELECT count(*) FROM members WHERE sid=s.id AND status='member') count FROM squads s WHERE ${where} ORDER BY count DESC,s.id LIMIT 12 OFFSET ?`,...params,off);
   const squadCard=s=>`<article class="card"><div class="card-top"><span class="chip">Free Fire · ${esc(s.mode)}</span><span class="badge ${s.recruiting&&s.count<s.capacity?'open':'muted'}">${s.recruiting&&s.count<s.capacity?'Recruiting':'Closed'}</span></div><h3><a href="/squads/${s.id}">${esc(s.name)}</a></h3><p>${esc(s.description)}</p><div class="card-foot"><span>${esc(s.language)}</span><span class="slots">${dots(s.count,s.capacity)} ${s.count}/${s.capacity} members</span></div></article>`;
   if(path==='/'){
    const upcoming=(await list("t.status IN ('Published','Registration Closed') AND starts>? AND t.private=0",[now()])).slice(0,3),recent=(await list("t.status='Completed' AND t.private=0",[],0,"starts DESC,id")).slice(0,3),squads=(await squadRows()).slice(0,3),leaders=(await rank('players')).slice(0,3),news=await posts(3),organizers=await all("SELECT name,handle FROM users WHERE role='organizer' ORDER BY created DESC,id LIMIT 6"),counts=await get("SELECT (SELECT count(*) FROM users) players,(SELECT count(*) FROM tournaments WHERE status<>'Draft') cups,(SELECT count(*) FROM results) results,(SELECT count(*) FROM squads) squads");
    return show(`<section class="hero"><div class="hero-inner"><p class="eyebrow">The independent Free Fire arena</p><h1>WHERE FREE FIRE<br><em>GETS COMPETITIVE.</em></h1><p class="lede">Free tournaments, honest standings and the squads behind every win — BlazeZoneX is the independent home of competitive Free Fire.</p><div class="actions">${u?'<a class="button" href="/dashboard">Go to dashboard</a><a class="button secondary" href="/tournaments">Explore tournaments</a>':'<a class="button" href="/signup">Create free account</a><a class="button secondary" href="/tournaments">Explore tournaments</a>'}</div><div class="hero-meta"><span>Free Fire</span><span>Open registration</span><span>No entry fee</span><span>India · Season 01</span></div></div></section>
   <section class="stat-band" aria-label="Platform statistics">${[['players','Registered players'],['cups','Tournaments hosted'],['results','Results recorded'],['squads','Recruiting squads']].map(([k,label])=>`<div class="stat"><b>${counts[k]}</b><span>${label}</span></div>`).join('')}</section>
   <section>
    <div class="section-head"><div><p class="eyebrow">Live calendar</p><h2>Tournament arena</h2><p>Find your next match and make it count.</p></div><a class="section-link" href="/tournaments">View all tournaments${ic('arrow')}</a></div>
    ${tiles(upcoming,'Upcoming events will appear here once organizers publish them.')}
   </section>
   <section>
    <div class="section-head"><div><p class="eyebrow">01 / The ecosystem</p><h2>Built for competition.</h2></div></div>
    <div class="grid four">${[['trophy','Tournament Arena','Find free events and secure your slot.','tournaments'],['users','SquadLink','Find teammates who play your way.','squads'],['chart','Player Rankings','See who is climbing the standings.','rankings'],['message','Gaming Community','Connect beyond the match.','community']].map(([icon,title,desc,href])=>`<a class="card feature" href="/${href}"><span class="card-icon">${ic(icon)}</span><h3>${title}${ic('arrow')}</h3><p>${desc}</p></a>`).join('')}</div>
   </section>
   <section>
    <div class="section-head"><div><p class="eyebrow">02 / Recent activity</p><h2>Completed tournaments</h2></div><a class="section-link" href="/tournaments?state=Completed">Results archive${ic('arrow')}</a></div>
    ${tiles(recent,'Completed events will appear here.')}
   </section>
   <section>
    <div class="section-head"><div><p class="eyebrow">03 / SquadLink</p><h2>Discover squads</h2></div><a class="section-link" href="/squads">Find your team${ic('arrow')}</a></div>
    ${squads.length?`<div class="grid">${squads.map(squadCard).join('')}</div>`:empty('No squads yet','Create a squad and open recruitment.','users')}
   </section>
   <section>
    <div class="section-head"><div><p class="eyebrow">04 / The leaderboard</p><h2>Top players</h2></div><a class="section-link" href="/rankings">Full standings${ic('arrow')}</a></div>
    ${leaders.length?leaders.map((x,i)=>`<div class="row"><span class="row-lead"><span class="rank-num${i<3?' top-'+(i+1):''}">${i+1}</span>${profile(x.name,x.handle)}</span><span class="row-stat">${x.score} points</span></div>`).join(''):empty('No ranked players yet','Rankings start with completed tournament results.','chart')}
   </section>
   <section>
    <div class="section-head"><div><p class="eyebrow">05 / Getting started</p><h2>How it works</h2></div></div>
    <div class="grid two"><div class="card step"><span class="step-num">For players</span><h3>Create a profile, find a tournament, secure your slot.</h3><p>Registration is free and every result lands in the public standings.</p></div><div class="card step"><span class="step-num">For organizers</span><h3>Publish a free event and manage every match.</h3><p>Drafts, schedules, room instructions and audited scoring in one workspace.</p></div></div>
   </section>
   <section>
    <div class="section-head"><div><p class="eyebrow">Organizers</p><h2>Running events on BlazeZoneX</h2></div></div>
    ${organizers.length?organizers.map(x=>`<div class="row">${profile(x.name,x.handle)}<span class="chip">Organizer</span></div>`).join(''):empty('No organizer profiles yet','Public organizer profiles will appear here.','user')}
   </section>
   <section>
    <div class="section-head"><div><p class="eyebrow">Community</p><h2>Latest from the feed</h2></div><a class="section-link" href="/community">Open community${ic('arrow')}</a></div>
    ${news.length?`<div class="grid">${news.map(post).join('')}</div>`:empty('Nothing posted yet','Start the conversation in Community.','message')}
   </section>
   <section class="callout"><p class="eyebrow">Enter the arena</p><h2>YOUR GAME. YOUR SQUAD. YOUR ARENA.</h2><p>${u?'Your dashboard is one click away — jump back into the action.':'Create your free account and secure your first tournament slot.'}</p><div class="actions"><a class="button" href="${u?'/dashboard':'/signup'}">${u?'Go to dashboard':'Create your free account'}${ic('arrow')}</a><a class="button secondary" href="/tournaments">Browse tournaments</a></div></section>`);
   }
   if(page==='signup'||page==='login'){
    if(u)return go('/dashboard');const signup=page==='signup';const rolePre=signup&&url.searchParams.get('role')==='organizer'?'organizer':'player';
    return show(`<div class="auth"><aside class="auth-aside"><p class="eyebrow">BlazeZoneX arena</p><div><p class="auth-claim">One arena. Everything Free Fire.</p><ul class="ticks"><li>${ic('check')}Free tournaments with open registration</li><li>${ic('check')}Public standings and audited results</li><li>${ic('check')}Squads, profiles and community</li></ul></div><p class="auth-note">Independent community · Not affiliated with Garena</p></aside><div class="panel auth-panel">${heading('PLAYER ACCESS',signup?'Create your account':'Welcome back',signup?'Free forever — set up your profile and enter your first tournament in minutes.':'Sign in to manage your tournaments, squads and profile.')}${form('/'+page,(signup?field('name','Display name')+field('handle','Username','text','required pattern="[a-zA-Z0-9_]{3,24}"')+select('role','Account type',['player','organizer'],{player:'Player',organizer:'Organizer'},signup?rolePre:'')+`<div class="role-fields"${rolePre==='organizer'?'':' hidden'}>${field('ff_uid','Free Fire UID','text','maxlength="24" placeholder="Your in-game UID"')}${field('youtube','YouTube channel link','url','maxlength="200" placeholder="https://youtube.com/@yourchannel"')}${field('instagram','Instagram (optional)','text','maxlength="64" placeholder="insta handle"')}</div>`+'<p class="auth-meta">Primary game · Free Fire</p>':'')+field('email','Email','email','required maxlength="254" autocomplete="email"')+field('password','Password','password',`required minlength="12" maxlength="128" autocomplete="${signup?'new-password':'current-password'}"`),signup?'Create account':'Sign in','auth-form primary')}<p class="auth-switch">${signup?'Already registered? <a href="/login">Sign in</a>':'New here? <a href="/signup">Create an account</a>'}</p></div></div>`);
   }
   if(page==='tournaments'){
    if(!key){let flash='';const codeSearch=(url.searchParams.get('code')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);if(codeSearch){const hit=await get('SELECT id FROM tournaments WHERE code=?',codeSearch);if(hit)return go('/tournaments/'+hit.id);flash=`<p class="notice warn" role="status">${ic('alert')}<span>No tournament found for code ${esc(codeSearch)} — check for typos and try again.</span></p>`;}const filters=["t.status<>'Draft'","t.private=0"],args=[];const m=url.searchParams.get('mode'),state=url.searchParams.get('state'),org=url.searchParams.get('organizer')?.slice(0,50);if(modes.includes(m)){filters.push('mode=?');args.push(m);}if(state==='Upcoming'){filters.push("t.status IN ('Published','Registration Closed') AND starts>?");args.push(now());}else if(state==='Registration open'){filters.push("t.status='Published' AND deadline>?");args.push(now());}else if(['Ongoing','Completed','Cancelled'].includes(state)){filters.push('t.status=?');args.push(state);}if(org){filters.push('instr(lower(u.name),lower(?))>0');args.push(org);}if(url.searchParams.has('slots'))filters.push('(SELECT count(*) FROM registrations WHERE tid=t.id)<capacity');const rows=await list(filters.join(' AND '),args,offset*12);return show(flash+heading('COMPETE / FREE FIRE','Tournament Arena','Free tournaments with open registration, live standings and audited results.','tournaments.jpg')+`<form class="code-search" method="get" action="/tournaments"><span class="code-ic">${ic('search')}</span><input name="code" maxlength="8" autocomplete="off" placeholder="Tournament code · e.g. K7M2QX" aria-label="Tournament code"><button class="btn">Find tournament</button></form><form class="panel filters" method="get">${select('mode','Mode',['All',...modes])}${select('state','Status',['All','Upcoming','Registration open','Ongoing','Completed','Cancelled'])}${field('organizer','Organizer','text',`maxlength="50" value="${esc(org||'')}"`)}<label class="check"><input type="checkbox" name="slots" ${url.searchParams.has('slots')?'checked':''}> Slots available</label><button class="btn secondary">Filter</button></form>${m||state||org||url.searchParams.has('slots')?`<p class="filter-note">Filters: ${esc([m,state,org,url.searchParams.has('slots')?'Slots available':''].filter(Boolean).join(' · '))} <a href="/tournaments">Clear</a></p>`:''}${tiles(rows,'No public events match your filters.')}${pager(12,rows)}`);}
    const t=await tournament(key),mine=u&&t?.owner===u.id;if(!t||(t.status==='Draft'&&!mine))fail('Tournament not found.',404);
    const members=await all('SELECT u.id,u.handle,u.name FROM registrations r JOIN users u ON u.id=r.uid WHERE tid=? ORDER BY u.handle',key), joined=members.some(x=>x.id===u?.id),matches=await all('SELECT * FROM matches WHERE tid=? ORDER BY starts,id LIMIT 100',key);
    const scores=await all('SELECT u.handle,u.name,sum(r.score) score,sum(r.kills) kills FROM results r JOIN matches m ON m.id=r.mid JOIN users u ON u.id=r.uid WHERE m.tid=? GROUP BY u.id ORDER BY score DESC,kills DESC,u.handle',key);
    const next={Draft:'Published',Published:'Registration Closed','Registration Closed':'Ongoing',Ongoing:'Completed'}[t.status];
    const status=(s,reason='')=>form(`/tournaments/${key}/status`,`<input name="status" type="hidden" value="${s}">${reason}`,s==='Cancelled'?'Cancel tournament':`Move to ${s}`);
    const matchForm=form(`/tournaments/${key}/match`,field('title','Match title')+field('starts','Match start (IST)','datetime-local','required')+area('room','Private room instructions',500)+field('placement','Placement points, comma-separated','text','required maxlength="300" placeholder="12, 9, 8, 7"')+field('kill_points','Points per elimination','number','required min="0" max="100"'),'Create match');
    const resultForm=matches.length&&members.length?form(`/tournaments/${key}/result`,`<label>Match<select name="match">${matches.map(m=>`<option value="${m.id}">${esc(m.title)}</option>`).join('')}</select></label><label>Player<select name="player">${members.map(m=>`<option value="${m.id}">${esc(m.name)} (@${esc(m.handle)})</option>`).join('')}</select></label>`+field('position','Position','number',`required min="1" max="${members.length}"`)+field('kills','Eliminations','number','required min="0" max="100"'),'Save result or correction'):'';
    const codeStrip=`<div class="code-strip"><div class="code-strip-main"><p class="eyebrow">Tournament code</p><p class="code-value"><b data-copy="${esc(t.code||'')}">${esc(t.code||'—')}</b><span class="card-meta">Tap to copy · searching this code finds this tournament${t.private?' · hidden from public listings':''}</span></p></div>${mine?form(`/tournaments/${key}/code`,'','New code','inline'):''}</div>`;
    return show(heading('FREE FIRE / '+esc(t.mode),esc(t.title),`${date(t.starts)} · <span class="badge ${statusClass(t.status)}">${esc(t.status)}</span>${t.private?' · <span class="badge muted">Private</span>':''}`)+codeStrip+`<div class="grid two"><article class="card"><p class="eyebrow">Overview</p><h2>Event details</h2><p class="prose">${esc(t.description)}</p><div class="stats"><div class="stat"><b>${t.registered}/${t.capacity}</b><span>Registered</span></div><div class="stat"><b>${t.capacity-t.registered}</b><span>Slots left</span></div></div><p class="card-meta">Organizer ${profile(t.organizer,t.handle)}</p>${creatorLinks(t)}<p class="card-meta">Registration closes ${t.deadline>now()?`<time data-cd="${t.deadline}" data-cd-label="closes">${date(t.deadline)}</time>`:date(t.deadline)}</p>${t.reason?`<p class="card-meta">Cancellation reason: ${esc(t.reason)}</p>`:''}${open(t)?u?.role==='player'?(joined?form(`/tournaments/${key}/leave`,'','Cancel registration','inline'):t.registered<t.capacity?form(`/tournaments/${key}/join`,'','Join tournament','inline primary'):'<p class="muted">Tournament full</p>'):!u?'<a class="button secondary" href="/login">Sign in to register</a>':'':'<p class="card-meta">Registration not open</p>'}${joined?`<p class="notice">${ic('check')}<span>You are registered.</span></p>`:''}</article><article class="card"><p class="eyebrow">Rules</p><h2>Format &amp; rules</h2><p class="prose">${esc(t.rules)}</p>${u&&t.status!=='Draft'?report('tournament:'+key):''}</article></div><section><div class="section-head"><div><p class="eyebrow">Roster</p><h2>Participants</h2></div><span class="chip">${members.length} registered</span></div>${members.length?`<ul class="chips">${members.map(m=>`<li>${profile(m.name,m.handle)}</li>`).join('')}</ul>`:empty('No participants yet','Registrations will appear here.','users')}</section><section><div class="section-head"><div><p class="eyebrow">Schedule</p><h2>Match schedule</h2></div></div>${matches.length?`<div class="grid">${matches.map(m=>`<article class="card"><div class="card-top"><span class="chip">Match</span><span class="chip">${date(m.starts)}</span></div><h3>${esc(m.title)}</h3>${mine||joined?`<p class="prose">${esc(m.room)}</p>`:''}</article>`).join('')}</div>`:empty('No matches scheduled','Check back after the organizer publishes a match.','calendar')}</section><section><div class="section-head"><div><p class="eyebrow">Standings</p><h2>Results &amp; leaderboard</h2></div></div><p class="filter-note">Organizer-submitted results; not independently verified. Sorted by total score, then eliminations, then username.</p>${scores.length?`<div class="table-wrap"><table class="data"><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Score</th><th scope="col">Eliminations</th></tr></thead><tbody>${scores.map((s,i)=>`<tr><td class="num">${i+1}</td><td>${profile(s.name,s.handle)}</td><td class="num">${s.score}</td><td class="num">${s.kills}</td></tr>`).join('')}</tbody></table></div>`:empty('No results yet','Results appear after the organizer submits them.','chart')}</section>${mine?`<section class="panel console"><div><p class="eyebrow">Owner tools</p><h2>Organizer controls</h2></div>${next?status(next)+status('Cancelled',area('reason','Cancellation reason',500)):''}${t.status==='Draft'?form(`/tournaments/${key}/edit`,`<label class="field"><span>Title</span><input name="title" required maxlength="85" value="${esc(t.title)}"></label><label class="field"><span>Description</span><textarea name="description" required maxlength="1500">${esc(t.description)}</textarea></label><label class="field"><span>Rules</span><textarea name="rules" required maxlength="2000">${esc(t.rules)}</textarea></label><label class="check"><input type="checkbox" name="private" value="yes" ${t.private?'checked':''}> Private — only visible with the code</label>`,'Save draft'):''}${['Published','Registration Closed','Ongoing'].includes(t.status)&&matches.length<100?matchForm:''}${['Ongoing','Completed'].includes(t.status)?resultForm:''}</section>`:''}`);
   }
   if(page==='dashboard'||page==='organizer'||page==='admin'){
    if(!u)return go('/login');
    const joined=(await get('SELECT count(*) n FROM registrations WHERE uid=?',u.id)).n;
    const squadCount=(await get("SELECT count(*) n FROM members WHERE uid=? AND status='member'",u.id)).n;
    const played=(await get('SELECT count(*) n FROM results WHERE uid=?',u.id)).n;
    const points=(await get('SELECT coalesce(sum(score),0) n FROM results WHERE uid=?',u.id)).n;
    const avatar=`<span class="avatar xl" aria-hidden="true">${esc((u.name||'?').trim().slice(0,1)||'?')}</span>`;
    const roleChip=`<span class="badge open">${esc(u.role)}</span>`;
    const quick=pairs=>`<div class="quick-stats">${pairs.map(([label,value])=>`<div class="quick"><b>${value}</b><span>${label}</span></div>`).join('')}</div>`;
    const dashActions=`<div class="dash-actions"><a class="button secondary" href="/players/${esc(u.handle)}">View public profile</a><a class="button" href="/tournaments">Find tournaments</a>${u.role==='organizer'?'<a class="button" href="/organizer#new">Create tournament</a>':'<a class="button secondary" href="/organizer">Host tournaments</a>'}${page!=='organizer'&&u.role==='organizer'?'<a class="button secondary" href="/organizer">Organizer workspace</a>':''}${page!=='admin'&&['admin','moderator'].includes(u.role)?'<a class="button secondary" href="/admin">Staff console</a>':''}</div>`;
    if(page==='admin'){
     if(!['admin','moderator'].includes(u.role))fail('Access denied.',403);
     const rows=await all('SELECT * FROM reports WHERE resolved=0 ORDER BY id LIMIT 20 OFFSET ?',offset*20);
     const stats=u.role==='admin'?`<div class="stats">${(await Promise.all(['users','tournaments','registrations'].map(async t=>({label:t,value:(await get(`SELECT count(*) n FROM ${t}`)).n})))).map(s=>`<div class="stat"><b>${s.value}</b><span>${s.label}</span></div>`).join('')}<div class="stat"><b>${(await get("SELECT count(*) n FROM tournaments WHERE status IN ('Published','Registration Closed','Ongoing')")).n}</b><span>Active tournaments</span></div></div>`:'';
     return show(`<section class="dash-hero"><div class="dash-id">${avatar}<div><p class="eyebrow">Protected / staff</p><h1>Moderation</h1><p class="card-meta">${esc(u.name)} ${roleChip} <span>Review reports and record your actions.</span></p></div></div></section>
      <section>${stats}${rows.length?`<div class="stack">${rows.map(r=>`<article class="card"><div class="card-top"><span class="chip">${esc(r.target)}</span><span class="badge danger">Open report</span></div><p class="prose">${esc(r.body)}</p>${form('/admin/'+r.id,r.target.startsWith('post:')?'<label class="check"><input type="checkbox" name="hide" value="yes"> Hide post</label>':'','Resolve report','inline primary')}</article>`).join('')}</div>`:empty('No open reports','New reports will appear here.','flag')}${pager(20,rows)}</section>
      ${u.role==='admin'?`<section><div class="section-head"><div><p class="eyebrow">Audit log</p><h2>Recent activity</h2></div></div><div class="table-wrap"><table class="data"><thead><tr><th scope="col">Action</th><th scope="col">When</th></tr></thead><tbody>${(await all('SELECT * FROM audit ORDER BY created DESC LIMIT 30')).map(a=>`<tr><td>${esc(a.action)}</td><td class="num">${date(a.created)}</td></tr>`).join('')||'<tr><td colspan="2">No recorded actions.</td></tr>'}</tbody></table></div></section>`:''}`);
    }
    if(page==='organizer'){
     if(u.role!=='organizer')return show(heading('HOST TOURNAMENTS','Organizer workspace','Every event gets a unique code. Players search the code and land in your tournament — private events never appear in public listings.','tournaments.jpg')+`<div class="grid two"><article class="card step"><span class="step-num">How hosting works</span><h3>Organizer accounts create, schedule and score events.</h3><p>Drafts, live matches, audited results and shareable tournament codes — the full competition workspace, free.</p></article><article class="card step"><span class="step-num">Get started</span><h3>Create a free organizer account.</h3><p>Your player profile stays exactly as it is — upgrade it below and start hosting in minutes. Your YouTube channel appears right next to every tournament you create.</p>${form('/upgrade',field('ff_uid','Free Fire UID','text','required maxlength="24" placeholder="Your in-game UID"')+field('youtube','YouTube channel link','url','required maxlength="200" placeholder="https://youtube.com/@yourchannel"')+field('instagram','Instagram (optional)','text','maxlength="64" placeholder="insta handle"'),'Create organizer account','panel form primary')}</article></div>`);
     const rows=await list('t.owner=?',[u.id],offset*12);
     const stat=await get(`SELECT (SELECT count(*) FROM tournaments WHERE owner=?) total,(SELECT count(*) FROM tournaments WHERE owner=? AND status IN ('Published','Registration Closed','Ongoing')) active,(SELECT count(*) FROM tournaments WHERE owner=? AND status='Completed') done,(SELECT count(*) FROM registrations r JOIN tournaments t ON t.id=r.tid WHERE t.owner=?) signups`,u.id,u.id,u.id,u.id);
     return show(`<section class="dash-hero"><div class="dash-id">${avatar}<div><p class="eyebrow">Organizer workspace</p><h1>Run the arena.</h1><p class="card-meta">${esc(u.name)} ${roleChip} <span>Draft, schedule and score free Fire tournaments.</span></p></div></div>${dashActions}${quick([['Events created',stat.total],['Active now',stat.active],['Completed',stat.done],['Total signups',stat.signups]])}</section>
      <section class="panel console" id="new"><div><p class="eyebrow">New event</p><h2>Create tournament</h2><p>Drafts stay private until you publish them.</p></div>${form('/tournaments',field('title','Tournament title','text','required maxlength="85"')+area('description','Description',1500)+select('mode','Game mode',modes)+field('starts','Start (IST)','datetime-local','required')+field('deadline','Registration deadline (IST)','datetime-local','required')+field('capacity','Maximum players','number','required min="2" max="48" value="48"')+area('rules','Rules',2000)+`<label class="check"><input type="checkbox" name="private" value="yes"> Private tournament — hidden from listings, findable only by code</label>`,'Create draft','panel form primary')}</section>
      <section><div class="section-head"><div><p class="eyebrow">Workspace</p><h2>My tournaments</h2></div></div>${tiles(rows,'Create your first tournament above.')}${pager(12,rows)}</section>`);
    }
    const rows=await list('EXISTS (SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?)',[u.id],offset*12);
    const invites=await all("SELECT m.sid,s.name FROM members m JOIN squads s ON s.id=m.sid WHERE m.uid=? AND m.status='pending' AND m.invited=1",u.id);
    const invitePanel=invites.length?`<section class="panel invites"><div><p class="eyebrow">Squad invites</p><h2>${invites.length} squad${invites.length===1?'':'s'} want${invites.length===1?'s':''} you</h2></div>${invites.map(i=>`<div class="row"><span class="row-lead"><a class="person" href="/squads/${i.sid}">${esc(i.name)}</a></span><span class="actions">${form(`/squads/${i.sid}/accept`,'','Accept','inline primary')}${form(`/squads/${i.sid}/leave`,'','Decline','inline')}</span></div>`).join('')}</section>`:'';
    return show(`<section class="dash-hero"><div class="dash-id">${avatar}<div><p class="eyebrow">Personal workspace</p><h1>Welcome back, ${esc(u.name)}.</h1><p class="card-meta">@${esc(u.handle)} ${roleChip} <span>${joined} tournament${joined===1?'':'s'} joined</span></p></div></div>${dashActions}${quick([['Tournaments',joined],['Squads',squadCount],['Matches scored',played],['Career points',points]])}</section>
     <div class="dash-cols"><div class="dash-col">${invitePanel}<section><div class="section-head"><div><p class="eyebrow">History</p><h2>My registrations</h2></div><a class="section-link" href="/tournaments">Find more${ic('arrow')}</a></div>${tiles(rows,'Join a free tournament to begin your history.')}${pager(12,rows)}</section></div>
     <section class="panel console dash-side"><div><p class="eyebrow">Profile</p><h2>Public identity</h2><p>How you appear across the arena.</p></div>${form('/profile',`<label class="field"><span>Display name</span><input name="name" required minlength="2" maxlength="50" value="${esc(u.name)}"></label><label class="field"><span>Introduction</span><textarea name="bio" maxlength="300">${esc(u.bio)}</textarea></label><label class="field"><span>Free Fire UID</span><input name="ff_uid" maxlength="24" value="${esc(u.ff_uid)}" placeholder="Your in-game UID"></label><label class="field"><span>Instagram</span><input name="instagram" maxlength="64" value="${esc(u.instagram)}" placeholder="insta handle"></label><label class="field"><span>YouTube channel</span><input name="youtube" type="url" maxlength="200" value="${esc(u.youtube)}" placeholder="https://youtube.com/@yourchannel"></label>`,'Save profile','panel form primary')}</section></div>`);
   }
   if(page==='players'&&key){const p=await get('SELECT id,name,handle,bio,created,role,ff_uid,game_role,instagram,youtube FROM users WHERE handle=?',key);if(!p)fail('Profile not found.',404);const rows=await list(p.role==='organizer'?"t.owner=? AND t.status<>'Draft' AND t.private=0":"t.status='Completed' AND t.private=0 AND EXISTS(SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?)",[p.id],offset*12);const memberships=await all("SELECT s.id,s.name FROM members m JOIN squads s ON s.id=m.sid WHERE m.uid=? AND m.status='member' ORDER BY s.name LIMIT 20",p.id);return show(`<section class="dash-hero"><div class="dash-id"><span class="avatar xl" aria-hidden="true">${esc((p.name||'?').trim().slice(0,1)||'?')}</span><div><p class="eyebrow">Public profile</p><h1>${esc(p.name)}</h1><p class="card-meta">@${esc(p.handle)} <span class="badge open">${esc(p.role)}</span> <span>Free Fire · Joined ${esc(p.created.slice(0,10))}</span></p></div></div></section><article class="card"><p class="prose">${esc(p.bio)||'No introduction yet.'}</p>${p.game_role||p.ff_uid?`<p class="card-meta">${p.game_role?`<span class="badge open">${esc(p.game_role)}</span> `:''}${p.ff_uid?`<span class="uid-chip">Free Fire UID · ${esc(p.ff_uid)}</span>`:''}</p>`:''}${creatorLinks(p)}<h3>Squads</h3>${memberships.length?`<ul class="chips">${memberships.map(s=>`<li><a class="person" href="/squads/${s.id}">${esc(s.name)}</a></li>`).join('')}</ul>`:'<p>No public squad memberships.</p>'}</article><section><div class="section-head"><div><p class="eyebrow">History</p><h2>${p.role==='organizer'?'Events organized':'Tournaments'}</h2></div></div>${tiles(rows,'No public tournament history yet.')}${pager(12,rows)}</section>`);}
   if(page==='squads'){
    if(!key){const agents=await all("SELECT u.id,u.name,u.handle,u.bio,u.ff_uid,u.game_role,u.instagram FROM users u WHERE u.role='player' AND u.lft=1 AND NOT EXISTS(SELECT 1 FROM members m WHERE m.uid=u.id AND m.status='member') ORDER BY u.created DESC,u.handle LIMIT 12"),owned=u?.role==='player'?await all("SELECT s.id,s.name,s.recruiting,s.capacity,(SELECT count(*) FROM members m WHERE m.sid=s.id AND m.status='member') count FROM squads s WHERE s.owner=? ORDER BY s.name,s.id",u.id):[],mySquads=owned.filter(s=>s.recruiting&&s.count<s.capacity),myLft=u?.role==='player'?(await get('SELECT lft FROM users WHERE id=?',u.id)).lft:0;const filters=['TRUE'],args=[];for(const [k,col] of [['q','name'],['language','language']]){const v=url.searchParams.get(k)?.slice(0,60);if(v){filters.push(`instr(lower(${col}),lower(?))>0`);args.push(v);}}const m=url.searchParams.get('mode');if(modes.includes(m)){filters.push('mode=?');args.push(m);}if(url.searchParams.has('recruiting'))filters.push("recruiting=1 AND (SELECT count(*) FROM members WHERE sid=s.id AND status='member')<capacity");const rows=await squadRows(filters.join(' AND '),args,offset*12);
     const squadConsole=u?.role!=='player'?'':owned.length?`<section class="panel console" id="my-squad"><div><p class="eyebrow">Recruitment</p><h2>Your squad</h2><p>${owned.length===1?'You already own a squad. Delete it from its settings before creating a new one.':'You already own squads. Delete your existing squads from their settings before creating a new one.'}</p></div><div>${owned.map(s=>`<div class="row"><span class="row-lead"><a class="person" href="/squads/${esc(s.id)}">${esc(s.name)}</a><span class="badge ${s.recruiting&&s.count<s.capacity?'open':'muted'}">${s.recruiting&&s.count<s.capacity?'Recruiting':'Closed'}</span></span><span class="actions"><span class="card-meta">${s.count}/${s.capacity} members</span><a class="btn-sm" href="/squads/${esc(s.id)}">Manage squad</a></span></div>`).join('')}</div></section>`:`<section class="panel console" id="create-squad"><div><p class="eyebrow">Recruitment</p><h2>Create a squad</h2><p>One squad per captain — delete your squad from its settings if you want to start a new one.</p></div>${form('/squads',field('name','Squad name')+area('description','Description',600)+field('language','Language','text','required maxlength="30"')+select('mode','Mode',modes)+field('capacity','Maximum members','number','required min="2" max="12" value="4"'),'Create squad','panel form primary')}</section>`;
     return show(heading('FIND YOUR TEAM','SquadLink','Find Free Fire teammates who play the way you do.','squads.jpg')+`<form class="panel filters">${field('q','Squad name','search',`maxlength="60" value="${esc(url.searchParams.get('q')||'')}"`)}${field('language','Language','text',`maxlength="30" value="${esc(url.searchParams.get('language')||'')}"`)}${select('mode','Mode',['All',...modes])}<label class="check"><input name="recruiting" type="checkbox" ${url.searchParams.has('recruiting')?'checked':''}> Recruiting only</label><button class="btn secondary">Search</button></form>${agents.length||u?.role==='player'?`<section><div class="section-head"><div><p class="eyebrow">Free agents</p><h2>Players looking for a team</h2><p>Open players — squad owners can recruit them in one tap.</p></div>${u?.role==='player'&&myLft?form('/lft','<input type="hidden" name="off" value="1">','Stop looking for a team','inline'):''}</div>${u?.role==='player'&&!myLft?`<details class="lft-form"><summary><span class="lft-ic">${ic('users')}</span><span>I am open to recruitment</span><span class="lft-hint">UID · role · optional Instagram</span></summary>${form('/lft',`<p class="card-meta">Show recruiters how to reach you. Your UID and in-game role are required — Instagram is optional.</p><div class="lft-fields">${field('ff_uid','Free Fire UID','text','required maxlength="24" placeholder="Your in-game UID"')}${select('game_role','My in-game role',gameRoles)}${field('instagram','Instagram (optional)','text','maxlength="64" placeholder="insta handle"')}</div>`,'Join the free agents board','panel form primary')}</details>`:''}${agents.length?`<div class="grid">${agents.map(a=>`<article class="card agent"><div class="post-head">${profile(a.name,a.handle)}</div><p class="agent-info">${a.game_role?`<span class="badge open">${esc(a.game_role)}</span>`:''}${a.ff_uid?`<span class="uid-chip">UID ${esc(a.ff_uid)}</span>`:''}${a.instagram?`<a class="ig-link" href="https://instagram.com/${esc(a.instagram)}" rel="noreferrer noopener" target="_blank">@${esc(a.instagram)}</a>`:''}</p><p class="card-meta">${esc(a.bio)||'Ready to compete.'}</p>${mySquads.length?`<div class="actions">${mySquads.map(s=>form(`/squads/${s.id}/invite`,`<input type="hidden" name="player" value="${a.id}">`,`Recruit → ${esc(s.name)}`,'inline primary')).join('')}</div>`:'<p class="card-meta">Squad owners can recruit free agents here.</p>'}</article>`).join('')}</div>`:empty('No free agents right now','Players who flip "open to recruitment" land on this board.','users')}</section>`:''}${rows.length?`<div class="grid">${rows.map(squadCard).join('')}</div>`:empty('No squads found','Try different filters or create a squad to recruit teammates.','users')}${pager(12,rows)}${squadConsole}`);
    }
    const s=await get('SELECT * FROM squads WHERE id=?',key);if(!s)fail('Squad not found.',404);const mine=s.owner===u?.id,rows=await all("SELECT u.id,u.name,u.handle,m.status,m.invited FROM members m JOIN users u ON m.uid=u.id WHERE sid=? AND (m.status='member' OR ?=1) ORDER BY u.handle LIMIT 50 OFFSET ?",key,Number(mine),offset*50),n=(await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",key)).n, membership=u&&await get('SELECT status FROM members WHERE sid=? AND uid=?',key,u.id);
    return show(heading('SQUADLINK / '+esc(s.mode),esc(s.name),`${esc(s.language)} · ${n}/${s.capacity} members`)+`<article class="card"><p class="prose">${esc(s.description)}</p><div class="card-top"><span class="badge ${s.recruiting&&n<s.capacity?'open':'muted'}">${s.recruiting&&n<s.capacity?'Recruitment open':'Recruitment closed'}</span></div>${u?.role==='player'&&!mine?(membership?`<div class="actions"><span class="badge muted">Membership: ${esc(membership.status)}</span>${form(`/squads/${key}/leave`,'',membership.status==='member'?'Leave squad':'Withdraw request','inline')}</div>`:s.recruiting&&n<s.capacity?form(`/squads/${key}/request`,'','Request to join','inline primary'):''):''}${u?report('squad:'+key):''}</article><section><div class="section-head"><div><p class="eyebrow">Team</p><h2>Roster${mine?' &amp; requests':''}</h2></div><span class="chip">${n}/${s.capacity} members</span></div>${rows.map(r=>`<div class="row"><span class="row-lead">${profile(r.name,r.handle)}<span class="badge ${r.id===s.owner?'muted':r.status==='member'?'open':'muted'}">${r.id===s.owner?'Owner':r.status==='pending'?(r.invited?'Invited':'Requested'):esc(r.status)}</span></span>${mine&&r.id!==s.owner?`<span class="actions">${r.status==='pending'?form(`/squads/${key}/approve`,`<input type="hidden" name="player" value="${r.id}">`,'Approve','inline primary'):''}${form(`/squads/${key}/remove`,`<input type="hidden" name="player" value="${r.id}">`,r.status==='pending'?'Reject':'Remove','inline danger')}</span>`:''}</div>`).join('')}${pager(50,rows)}</section>${mine?`<section class="panel console"><div><p class="eyebrow">Settings</p><h2>Edit squad</h2></div>${form(`/squads/${key}/edit`,`<label class="field"><span>Name</span><input name="name" value="${esc(s.name)}" required maxlength="60"></label><label class="field"><span>Description</span><textarea name="description" required maxlength="600">${esc(s.description)}</textarea></label><label class="check"><input type="checkbox" name="recruiting" value="yes" ${s.recruiting?'checked':''}> Open recruitment</label>`,'Save squad')}<div class="danger-zone"><div><p class="eyebrow danger-eyebrow">Danger zone</p><h3>Delete squad</h3><p class="card-meta">Permanently deletes this squad, removes every member and cancels pending requests and invitations. Once deleted, you can create a new squad.</p></div>${form(`/squads/${key}/delete`,`<label class="check"><input type="checkbox" name="confirm" value="yes" required> I understand this permanently deletes ${esc(s.name)}</label>`,'Delete squad','form danger')}</div></section>`:''}`);
   }
   if(page==='rankings'){const type=url.searchParams.get('type')==='organizers'?'organizers':'players',rows=await rank(type,offset*20);return show(heading('COMPETITIVE STANDINGS','Rankings',type==='players'?'Player standings sum organizer-submitted scores from completed tournaments. Ties are ordered by username.':'Organizer standings count completed tournaments. Ties are ordered by username.','rankings.jpg')+`<div class="tabs"><a href="/rankings"${type==='players'?' class="on" aria-current="page"':''}>Top players</a><a href="/rankings?type=organizers"${type==='organizers'?' class="on" aria-current="page"':''}>Top organizers</a></div><section>${rows.length?`<div class="table-wrap"><table class="data"><thead><tr><th scope="col">Rank</th><th scope="col">${type==='players'?'Player':'Organizer'}</th><th scope="col">${type==='players'?'Score':'Events completed'}</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td class="num">#${offset*20+i+1}</td><td>${profile(r.name,r.handle)}</td><td class="num">${r.score} ${type==='players'?'points':'completed'}</td></tr>`).join('')}</tbody></table></div>`:empty('No standings yet','Standings are calculated only from completed tournaments.','chart')}${pager(20,rows)}</section>`);}
   if(page==='community'){const rows=await posts(12,offset*12),video=process.env.CROWNREIGN_VIDEO_ID;if(key)fail('Not found.',404);return show(heading('BEYOND THE MATCH','Community','Share tournament highlights and connect with other players.','community.jpg')+`${u?form('/community',area('body','Write a post',500),'Publish post','panel form wide primary'):`<p class="notice">${ic('user')}<span><a href="/login">Sign in</a> to post.</span></p>`}<section><div class="section-head"><div><p class="eyebrow">Feed</p><h2>Latest posts</h2></div></div>${rows.length?`<div class="grid">${rows.map(post).join('')}</div>`:empty('No posts yet','Be the first to share something.','message')}${pager(12,rows)}</section><section class="card"><p class="eyebrow">Media spotlight</p><h2>CrownReign Gaming</h2>${/^[\w-]{11}$/.test(video||'')?`<a class="button secondary" href="https://www.youtube.com/watch?v=${video}" rel="noreferrer">Watch on YouTube</a>`:'<p>No videos have been configured yet.</p>'}<p class="card-meta"><a class="section-link" href="/info/guidelines">Read the Community Guidelines${ic('arrow')}</a></p></section>`);}
   if(page==='info'){
    const info={about:['About','BlazeZoneX is an independent Free Fire community and tournament platform.'],guidelines:['Community Guidelines','Play fairly. Do not harass other users, impersonate organizers, cheat, or share private information. Report problems to moderation.'],privacy:['Privacy Policy','Email addresses are used for account sign-in and are not shown publicly. Your profile, posts, rosters and tournament activity may be public. Passwords are stored as salted hashes. Do not post private information.'],terms:['Terms of Service','Participation is free. Do not collect entry fees, offer cash prizes through the platform, or publish misleading event details.'],contact:['Contact / Report an Issue','Use the report form to contact platform moderators.']};if(!Object.hasOwn(info,key))fail('Not found.',404);const [title,desc]=info[key];return show(heading('INFO',title,desc)+(key==='contact'?(u?report('platform'):'<p><a class="button secondary" href="/login">Sign in to send a report</a></p>'):''));
   }
   fail('Page not found.',404);
  }catch(e){if(!e.status){console.error('Request failed:',e.message||e.code||e.name);if(e.stack)console.error(e.stack);if(/column|does not exist|42703|42P01|no such table/i.test(`${e.message||''} ${e.code||''}`))console.error('Schema mismatch hint: apply every file in supabase/migrations/ to the connected database (see docs/SUPABASE.md).');}html(`<div class="narrow"><div class="panel alert-card"><span class="alert-icon">${ic('alert')}</span><p class="eyebrow danger-eyebrow">Error ${e.status||500}</p><h1>Something needs your attention</h1><p class="lede">${esc(e.status?e.message:'An unexpected error occurred. Try again shortly.')}</p><a class="button secondary" href="/">Back to home</a></div></div>`,e.status||500);}
 });
 return {server,db};
}
function configuredApp(){
 const onVercel=process.env.VERCEL==='1';
 const origin=process.env.APP_ORIGIN||'';
 const pool=process.env.DATABASE_URL?deploymentPool(process.env.DATABASE_URL,process.env.DATABASE_CA_CERT):undefined;
 if(pool&&onVercel&&(!origin.startsWith('https://')||new URL(origin).origin!==origin))throw new Error('Set APP_ORIGIN to the exact deployment HTTPS origin.');
 return createApp(onVercel?':memory:':(process.env.DB_PATH||'blazezonex.sqlite'),origin,{pool,readOnly:onVercel&&!pool});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const {server}=configuredApp();server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('BlazeZoneX ready'));}

let deploymentServer;
export default function handler(req,res){
 deploymentServer??=configuredApp().server;
 deploymentServer.emit('request',req,res);
}
