import {deploymentPool,makeDatabase} from './database.mjs';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';
const derive=promisify(scrypt), now=Date.now, id=randomUUID;
const dateFmt=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const MONTHS=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const assetCache=new Map();
const send=(req,res,status,headers,body)=>{
 const buf=Buffer.isBuffer(body)?body:Buffer.from(body);
 let out=buf;const h={...headers};
 if(buf.length>=1024&&/\bgzip\b/.test(req.headers['accept-encoding']||'')){out=gzipSync(buf,{level:6});h['Content-Encoding']='gzip';h.Vary='Accept-Encoding';}
 h['Content-Length']=out.length;
 res.writeHead(status,h);res.end(out);
};
const loadAsset=file=>{
 if(!assetCache.has(file)){const buf=readFileSync(new URL(`./public/${file}`,import.meta.url));assetCache.set(file,{buf,etag:`W/"${createHash('sha1').update(buf).digest('base64').slice(0,26)}"`});}
 return assetCache.get(file);
};
const esc=(s='')=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hash=s=>createHash('sha256').update(s).digest('hex');
const date=n=>dateFmt.format(n)+' IST';
const dateTile=n=>{const d=new Date(n);return `<span class="date-tile" aria-hidden="true"><b>${d.getDate()}</b><small>${MONTHS[d.getMonth()]}</small></span>`;};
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
 clock:'<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
 shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
 coin:'<circle cx="12" cy="12" r="9"/><path d="M12 7v10"/><path d="M9.5 9.5h5"/><path d="M9.5 14.5h5"/>',
 zap:'<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/>'
};
const ic=(name,cls='')=>`<svg class="ic${cls?' '+cls:''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||''}</svg>`;
const options=(values,labels={})=>values.map(v=>`<option value="${esc(v)}">${esc(labels[v]||v)}</option>`).join('');
const field=(name,label,type='text',attrs='required maxlength="120"')=>type==='password'
 ? `<div class="field"><label for="${name}">${label}</label><span class="pw"><input id="${name}" name="${name}" type="password" ${attrs}><button type="button" class="pw-toggle" data-pw="${name}" aria-pressed="false" aria-label="Show password">Show</button></span></div>`
 : `<label class="field"><span>${label}</span><input name="${name}" type="${type}" ${attrs}></label>`;
const area=(name,label,max)=>`<label class="field"><span>${label}</span><textarea name="${name}" required maxlength="${max}"></textarea></label>`;
const select=(name,label,values,labels)=>`<label class="field"><span>${label}</span><select name="${name}">${options(values,labels)}</select></label>`;
const form=(action,body,label,cls='panel form')=>{const inline=cls.split(' ').includes('inline'),primary=cls.includes(' primary'),danger=cls.includes(' danger');const b=inline?`btn-sm${primary?' primary':''}${danger?' danger':''}`:primary?'btn':'btn secondary';return `<form class="${cls}" method="post" action="${action}">${body}<button class="${b}">${label}</button></form>`;};
const empty=(title,body,icon='home',cta=null)=>`<div class="empty"><span class="empty-icon">${ic(icon)}</span><h3>${title}</h3><p>${body}</p>${cta?`<a class="button secondary" href="${esc(cta[0])}">${esc(cta[1])}</a>`:''}</div>`;
const heading=(tag,title,desc)=>`<div class="heading"><p class="eyebrow">${tag}</p><h1>${title}</h1>${desc?`<p class="lede">${desc}</p>`:''}</div>`;
const nav=[['/','Home','home'],['/tournaments','Tournaments','trophy'],['/squads','Squads','users'],['/rankings','Rankings','chart'],['/community','Community','message']];
const logo='<a class="brand" href="/"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/></svg></span><span class="brand-text">BLAZEZONE<b>X</b></span></a>';
function layout(path,u,body){const current=href=>path===href||(href!=='/'&&path.startsWith(href+'/'));return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#070809">
<meta name="description" content="BlazeZoneX is the independent Free Fire arena: free tournaments, public standings, squads and community.">
<title>BlazeZoneX · The Gaming Arena</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css">
${['/','/login','/signup'].includes(path)?'<link rel="preload" as="image" href="/arena.jpg" fetchpriority="high">':''}
<script>document.documentElement.classList.add('js');</script>
<script src="/app.js" defer></script>
</head>
<body>
<a class="skip-link" href="#content">Skip to main content</a>
<a class="skip" href="#content">Skip to content</a>
<header class="site-header">
 <div class="header-inner">
  ${logo}
  <nav class="site-nav" id="site-nav" aria-label="Main navigation">${nav.map(([href,label,icon])=>`<a href="${href}"${current(href)?' class="current" aria-current="page"':''}>${ic(icon)}<span>${label}</span></a>`).join('')}</nav>
  <div class="account">${u?`<a class="account-link" href="/dashboard">${ic('grid')}<span>Dashboard</span></a>${form('/logout','','Sign out','inline')}`:'<a class="account-link" href="/login">Sign in</a><a class="button" href="/signup">Join now</a>'}</div>
  <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="Toggle navigation menu">${ic('menu')}</button>
 </div>
</header>
<main id="content" tabindex="-1">${body}</main>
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
/* Sample activity for the read-only preview build only (no persistent DB there,
   POSTs are rejected with 503, and real deployments never run this). */
function seedPreview(db){
 if((db.prepare('SELECT count(*) n FROM users').get()).n)return;
 const T=now(),D=86400000,H=3600000,P='00000000000000000000000000000000:'+'0'.repeat(128);
 db.exec(`
 INSERT INTO users(id,email,password,name,handle,role,bio) VALUES
 ('demo-arjun','arjun@preview.blazezonex.dev','${P}','Arjun Mehta','arjun','organizer','Tournament organizer building the independent Free Fire scene.'),
 ('demo-riya','riya@preview.blazezonex.dev','${P}','Riya Sharma','riya','player','Entry fragger. If it peaks, it dies.'),
 ('demo-kabir','kabir@preview.blazezonex.dev','${P}','Kabir Singh','kabir','player','IGL looking for consistent scrims every weekend.'),
 ('demo-ishaan','ishaan@preview.blazezonex.dev','${P}','Ishaan Verma','ishaan','player','Solo queue grinder turned squad player.'),
 ('demo-neha','neha@preview.blazezonex.dev','${P}','Neha Gupta','neha','player','Support main. Calm comms, clean rotations.');
 INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,status,created) VALUES
 ('demo-monsoon','demo-arjun','Monsoon Clash Cup','Season-opening open bracket for the monsoon circuit. Top four take the podium and the standings points.','Squad',${T-6*D},${T-7*D},32,'Fair play only. Room codes shared 15 minutes before start. Screenshots required for results.','Completed',${T-7*D}),
 ('demo-blitz','demo-arjun','Weekly Blitz #12','Fast-format weekly cup. Four rounds, drop-in friendly, streamed highlights for the top plays.','Solo',${T+3*D},${T+2*D},24,'No teaming. Emulators matched separately. Admin decisions are final.','Published',${T-2*D}),
 ('demo-ranked','demo-arjun','Ranked Rumble','Invite-free ranked ladder night — every slot on a first-come basis until the bracket locks.','Duo',${T+10*D},${T+9*D},4,'Both duo partners must register individually. Stand-ins not permitted.','Published',${T-D}),
 ('demo-nightops','demo-arjun','Night Ops Scrim','Late-night scrim series for squads building chemistry before the weekend cup.','Squad',${T-2*H},${T-3*H},16,'Practice results do not count toward the public ladder.','Ongoing',${T-4*D}),
 ('demo-creator','demo-arjun','Creator Cup Showdown','A showcase bracket for streamers and community creators with community-voted awards.','Solo',${T+6*D},${T-2*H},40,'Registration closed while the bracket is seeded.','Published',${T-5*D});
 INSERT INTO registrations VALUES
 ('demo-monsoon','demo-riya'),('demo-monsoon','demo-kabir'),('demo-monsoon','demo-ishaan'),('demo-monsoon','demo-neha'),
 ('demo-blitz','demo-riya'),('demo-blitz','demo-kabir'),('demo-blitz','demo-ishaan'),('demo-blitz','demo-neha'),
 ('demo-ranked','demo-riya'),('demo-ranked','demo-kabir'),('demo-ranked','demo-ishaan'),('demo-ranked','demo-neha'),
 ('demo-nightops','demo-riya'),('demo-nightops','demo-kabir'),('demo-nightops','demo-ishaan'),('demo-nightops','demo-neha'),
 ('demo-creator','demo-riya'),('demo-creator','demo-kabir');
 INSERT INTO matches(id,tid,title,starts,room,kill_points,placement) VALUES
 ('demo-match1','demo-monsoon','Grand Finals',${T-6*D+2*H},'Private room · code shared with registered players on match day',5,'[1,2,3,4]');
 INSERT INTO results VALUES
 ('demo-match1','demo-riya',1,8,41,${T-6*D+3*H},'demo-arjun'),
 ('demo-match1','demo-kabir',2,5,27,${T-6*D+3*H},'demo-arjun'),
 ('demo-match1','demo-ishaan',3,4,23,${T-6*D+3*H},'demo-arjun'),
 ('demo-match1','demo-neha',4,2,14,${T-6*D+3*H},'demo-arjun');
 INSERT INTO squads(id,owner,name,description,language,mode,capacity,recruiting) VALUES
 ('demo-owls','demo-riya','Night Owls','Late-night scrims and ranked push. Hindi and English comms, zero toxicity.','Hindi','Squad',5,1),
 ('demo-solos','demo-ishaan','Solo Grinders','Duo-ready players looking for consistent partners for the weekend circuit.','English','Duo',2,0);
 INSERT INTO members VALUES
 ('demo-owls','demo-riya','member'),('demo-owls','demo-kabir','member'),
 ('demo-solos','demo-ishaan','member'),('demo-solos','demo-neha','member');
 INSERT INTO posts(id,uid,body,created) VALUES
 ('demo-post1','demo-riya','Monsoon Clash finals were unreal — 41 points on the board. GGs to everyone who showed up.',${T-5*D}),
 ('demo-post2','demo-kabir','Looking for a fifth for tonight''s ranked push. Mic required, no toxicity.',${T-2*D}),
 ('demo-post3','demo-arjun','Registration for Weekly Blitz #12 is open — slots are moving fast.',${T-6*H});`);
}
export function createApp(file=':memory:', origin='', {readOnly=false,pool}={}){
 const db=pool?null:new DatabaseSync(file);db?.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');db?.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));if(readOnly&&db)seedPreview(db);
 const {get,all,run,atomic}=makeDatabase(db,pool);
 const audit=(u,action,target)=>run('INSERT INTO audit VALUES(?,?,?,?,?)',id(),u.id,action,target,now());
 const own=(item,u)=>{if(!item)fail('Not found.',404);if(item.owner!==u.id)fail('You do not have permission to manage this item.',403);};
 const open=t=>t.status==='Published'&&now()<t.deadline&&now()<t.starts;
 const tournament=(tid)=>get('SELECT t.*,u.name organizer,u.handle,(SELECT count(*) FROM registrations WHERE tid=t.id) registered FROM tournaments t JOIN users u ON u.id=t.owner WHERE t.id=?',tid);
 const statusClass=s=>s==='Published'?'open':s==='Ongoing'?'live':s==='Cancelled'?'danger':'muted';
 const card=t=>`<article class="card event-card"><div class="card-top">${dateTile(t.starts)}<span class="badge ${open(t)?(t.registered<t.capacity?'open':'muted'):statusClass(t.status)}">${readOnly?'Demo · ':''}${open(t)?(t.registered<t.capacity?'Registration open':'Full'):t.status==='Published'?'Registration closed':esc(t.status)}</span></div><span class="chip">Free Fire · ${esc(t.mode)}</span><h3><a href="/tournaments/${t.id}">${esc(t.title)}</a></h3><p class="card-meta">By ${esc(t.organizer)} · ${date(t.starts)}</p><div class="meter"><div style="width:${100*t.registered/t.capacity}%"></div></div><div class="card-foot"><span>${t.registered} / ${t.capacity} registered</span><span class="slots">${t.capacity-t.registered} slots left</span></div></article>`;
 const list=(where,params=[],offset=0,order='starts,id')=>all(`SELECT t.*,u.name organizer,(SELECT count(*) FROM registrations WHERE tid=t.id) registered FROM tournaments t JOIN users u ON t.owner=u.id WHERE ${where} ORDER BY ${order} LIMIT 12 OFFSET ?`,...params,offset);
 const rank=(type,offset=0)=>type==='organizers'?all("SELECT u.name,u.handle,count(*) score FROM tournaments t JOIN users u ON u.id=t.owner WHERE status='Completed' GROUP BY u.id ORDER BY score DESC,u.handle LIMIT 20 OFFSET ?",offset):all("SELECT u.name,u.handle,sum(r.score) score FROM results r JOIN users u ON u.id=r.uid JOIN matches m ON m.id=r.mid JOIN tournaments t ON t.id=m.tid WHERE t.status='Completed' GROUP BY u.id ORDER BY score DESC,u.handle LIMIT 20 OFFSET ?",offset);
 const tiles=(rows,msg,icon='trophy',cta=null)=>rows.length?`<div class="grid">${rows.map(card).join('')}</div>`:empty('No tournaments yet',msg,icon,cta);
 const report=target=>`<details class="report"><summary>${ic('flag')}<span>Report an issue</span></summary>${form('/report',`<input type="hidden" name="target" value="${esc(target)}">${area('reason','Reason',500)}`,'Submit report')}</details>`;
 const rates=new Map();
 const server=createServer(async(req,res)=>{
  let u,path='/';
  const html=(s,status=200)=>send(req,res,status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'},layout(path,u,(readOnly?`<p class="notice">${ic('alert')}<span>Read-only preview: sample activity is shown for demonstration; accounts and registrations are unavailable on this deployment.</span></p>`:'')+s));
  const go=(url,cookie)=>{res.writeHead(303,{Location:url,...(cookie?{'Set-Cookie':cookie}:{})});res.end();};
  const secure=origin.startsWith('https:')||req.headers['x-forwarded-proto']==='https';
  const cookie=(value,max)=>`bzx=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${max}${secure?'; Secure':''}`;
  res.setHeader('Content-Security-Policy',"default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'self'; script-src 'self' 'sha256-/x7W7R75k8Roq0WaVRQX9blP4OufE5xbAdzklGxsgpw='; frame-ancestors "+(origin?"'none'":'*'));if(origin.startsWith('https:'))res.setHeader('Strict-Transport-Security','max-age=31536000');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  try{
   const url=new URL(req.url,'http://local');path=url.pathname;const [,page,key,sub]=path.split('/');
   const assets={'/style.css':['style.css','text/css'],'/arena.jpg':['arena.jpg','image/jpeg'],'/app.js':['app.js','text/javascript'],'/favicon.svg':['favicon.svg','image/svg+xml']};
   if(req.method==='GET'&&Object.hasOwn(assets,path)){const [file,mime]=assets[path];const {buf,etag}=loadAsset(file);if(req.headers['if-none-match']===etag){res.writeHead(304,{'ETag':etag,'Cache-Control':'public, max-age=86400','Vary':'Accept-Encoding'});return res.end();}return send(req,res,200,{'Content-Type':mime,'Cache-Control':'public, max-age=86400','ETag':etag},buf);}
   const token=(req.headers.cookie||'').match(/(?:^|;\s*)bzx=([a-f0-9]{64})(?:;|$)/)?.[1];
   if(token)u=await get('SELECT u.id,u.role,u.name,u.handle,u.bio FROM sessions s JOIN users u ON u.id=s.uid WHERE s.id=? AND s.expires>?',hash(token),now());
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
      const name=text(f,'name',50,2),handle=text(f,'handle',24,3).toLowerCase(),role=text(f,'role',12);
      if(!/^[a-z0-9_]{3,24}$/.test(handle)||!['player','organizer'].includes(role))fail('Use a valid username and account type.');
      if(account||await get('SELECT id FROM users WHERE handle=?',handle))fail('Email or username is unavailable.');
      const uid=id(),salt=randomBytes(16).toString('hex'),digest=await derive(pass,salt,64);
      try{await run('INSERT INTO users(id,email,password,name,handle,role) VALUES(?,?,?,?,?,?)',uid,email,`${salt}:${digest.toString('hex')}`,name,handle,role);}catch(e){if(e.errcode===2067||e.code==='23505')fail('Email or username is unavailable.');throw e;}
      account={id:uid};
     }else{
      const [salt,digest]=account?.password.split(':')||['00000000000000000000000000000000','0'.repeat(128)];
      if(!timingSafeEqual(await derive(pass,salt,64),Buffer.from(digest,'hex'))||!account)fail('Email or password is incorrect.',401);
     }
     const session=randomBytes(32).toString('hex');await atomic(async()=>{await run('DELETE FROM sessions WHERE expires<=? OR id=?',now(),token?hash(token):'');await run('INSERT INTO sessions VALUES(?,?,?)',hash(session),account.id,now()+604800000);});return go('/dashboard',cookie(session,604800));
    }
    if(!u)return go('/login');
    if(page==='logout'){await run('DELETE FROM sessions WHERE id=?',hash(token));return go('/',cookie('',0));}
    if(page==='profile'){await run('UPDATE users SET name=?,bio=? WHERE id=?',text(f,'name',50,2),text(f,'bio',300,0),u.id);return go('/dashboard?saved=1');}
    if(page==='tournaments'){
     if(!key){
      if(u.role!=='organizer')fail('An organizer account is required.',403);
      const title=text(f,'title',85),description=text(f,'description',1500),rules=text(f,'rules',2000),m=mode(f),starts=time(f,'starts'),deadline=time(f,'deadline'),capacity=num(f,'capacity',2,48),tid=id();
      if(deadline<=now()||deadline>=starts)fail('Registration must close in the future and before the start.');
      await atomic(async()=>{const dt=new Date(now()+19800000),month=Date.UTC(dt.getUTCFullYear(),dt.getUTCMonth(),1)-19800000;if((await get('SELECT count(*) n FROM tournaments WHERE owner=? AND created>=?',u.id,month)).n>=10)fail('Monthly limit of 10 tournaments reached.',409);await run('INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,created) VALUES(?,?,?,?,?,?,?,?,?,?)',tid,u.id,title,description,m,starts,deadline,capacity,rules,now());await audit(u,'create tournament',tid);});return go(`/tournaments/${tid}?saved=1`);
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
        if(t.status!=='Draft')fail('Only drafts can be edited.');await run('UPDATE tournaments SET title=?,description=?,rules=? WHERE id=?',text(f,'title',85),text(f,'description',1500),text(f,'rules',2000),key);await audit(u,'edit tournament',key);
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
       }else fail('Not found.',404);
      }
     });return go(`/tournaments/${key}?saved=1`);
    }
    if(page==='squads'){
     const sid=key||id();await atomic(async()=>{
      if(!key){if(u.role!=='player')fail('A player account is required.',403);if((await get('SELECT count(*) n FROM squads WHERE owner=?',u.id)).n>=5)fail('Squad ownership limit reached.');await run('INSERT INTO squads(id,owner,name,description,language,mode,capacity) VALUES(?,?,?,?,?,?,?)',sid,u.id,text(f,'name',60),text(f,'description',600),text(f,'language',30),mode(f),num(f,'capacity',2,12));await run("INSERT INTO members VALUES(?,?,'member')",sid,u.id);return;}
      const s=await get('SELECT * FROM squads WHERE id=?',sid);if(!s)fail('Squad not found.',404);
      if(sub==='request'){if(u.role!=='player')fail('A player account is required.',403);if(!s.recruiting||(await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",sid)).n>=s.capacity)fail('Recruitment is closed or the squad is full.',409);if(await get('SELECT 1 FROM members WHERE sid=? AND uid=?',sid,u.id))fail('You already have a membership or request.',409);if((await get("SELECT count(*) n FROM members WHERE uid=? AND status='pending'",u.id)).n>=10)fail('Pending request limit reached.');await run("INSERT INTO members VALUES(?,?,'pending')",sid,u.id);}
      else if(sub==='leave'){if(s.owner===u.id)fail('Owners cannot leave their own squad.');await run('DELETE FROM members WHERE sid=? AND uid=?',sid,u.id);}
      else{own(s,u);if(sub==='edit'){await run('UPDATE squads SET name=?,description=?,recruiting=? WHERE id=?',text(f,'name',60),text(f,'description',600),f.get('recruiting')==='yes'?1:0,sid);return;}const uid=text(f,'player',40);if(uid===u.id)fail('Cannot remove the owner.');if(sub==='approve'){if((await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",sid)).n>=s.capacity)fail('Squad is full.',409);await run("UPDATE members SET status='member' WHERE sid=? AND uid=? AND status='pending'",sid,uid);}else if(sub==='remove')await run('DELETE FROM members WHERE sid=? AND uid=?',sid,uid);else fail('Not found.',404);}
     });return go(`/squads/${sid}?saved=1`);
    }
    if(page==='community'&&!key){await run('INSERT INTO posts(id,uid,body,created) VALUES(?,?,?,?)',id(),u.id,text(f,'body',500),now());return go('/community?saved=1');}
    if(page==='report'){const target=text(f,'target',100),[kind,ref]=target.split(':');if(target!=='platform'&&!((kind==='tournament'&&await get("SELECT 1 FROM tournaments WHERE id=? AND status<>'Draft'",ref||''))||(kind==='squad'&&await get('SELECT 1 FROM squads WHERE id=?',ref||''))||(kind==='post'&&await get('SELECT 1 FROM posts WHERE id=? AND hidden=0',ref||''))))fail('Invalid report target.');await atomic(async()=>{if(await get('SELECT 1 FROM reports WHERE uid=? AND target=?',u.id,target))fail('You already reported this item.',409);await run('INSERT INTO reports(id,uid,target,body) VALUES(?,?,?,?)',id(),u.id,target,text(f,'reason',500));});return go('/dashboard?saved=1');}
    if(page==='admin'&&key){if(!['admin','moderator'].includes(u.role))fail('Access denied.',403);await atomic(async()=>{const r=await get('SELECT * FROM reports WHERE id=? AND resolved=0',key);if(!r)fail('Report not found.',404);if(f.get('hide')==='yes'&&r.target.startsWith('post:'))await run('UPDATE posts SET hidden=1 WHERE id=?',r.target.slice(5));await run('UPDATE reports SET resolved=1 WHERE id=?',key);await audit(u,'resolve report',key);});return go('/admin?saved=1');}
    fail('Not found.',404);
   }
   if(req.method!=='GET')fail('Method not allowed.',405);
   const notice=url.searchParams.has('saved')?`<p class="notice" role="status">${ic('check')}<span>Changes saved successfully.</span></p>`:'';
   const show=s=>html(notice+s);
   const offset=(Math.min(1000,Math.max(1,parseInt(url.searchParams.get('p'),10)||1))-1);
   const pager=(size,rows)=>{const link=n=>{const q=new URLSearchParams(url.searchParams);q.set('p',n);return `?${esc(q.toString())}`;};return `<nav class="pager" aria-label="Pagination">${offset?`<a href="${link(offset)}">${ic('chevronLeft')}Previous</a>`:''}${rows.length===size?`<a href="${link(offset+2)}">Next${ic('chevronRight')}</a>`:''}</nav>`;};
   const profile=(name,handle)=>`<a class="person" href="/players/${esc(handle)}"><span class="avatar" aria-hidden="true">${esc((name||'?').trim().slice(0,1)||'?')}</span><span>${esc(name)}</span></a>`;
   const posts=(n,off=0)=>all('SELECT p.*,u.name,u.handle FROM posts p JOIN users u ON u.id=p.uid WHERE hidden=0 ORDER BY p.created DESC,p.id LIMIT ? OFFSET ?',n,off);
   const post=p=>`<article class="card post"><div class="post-head">${profile(p.name,p.handle)}<span class="dot">·</span><span>${date(p.created)}</span>${String(p.uid).startsWith('demo-')?'<span class="chip preview-badge">Preview post</span>':''}</div><p class="prose">${esc(p.body)}</p>${u?report('post:'+p.id):''}</article>`;
   const squadRows=(where='TRUE',params=[],off=0)=>all(`SELECT s.*,(SELECT count(*) FROM members WHERE sid=s.id AND status='member') count FROM squads s WHERE ${where} ORDER BY count DESC,s.id LIMIT 12 OFFSET ?`,...params,off);
   const squadCard=s=>`<article class="card"><div class="card-top"><span class="chip">Free Fire · ${esc(s.mode)}</span><span class="badge ${s.recruiting&&s.count<s.capacity?'open':'muted'}">${s.recruiting&&s.count<s.capacity?'Recruiting':'Closed'}</span></div><h3><a href="/squads/${s.id}">${esc(s.name)}</a></h3><p>${esc(s.description)}</p><div class="card-foot"><span>${esc(s.language)}</span><span class="slots">${s.count}/${s.capacity} members</span></div></article>`;
   if(path==='/'){
    const [upcomingAll,recentAll,squadsAll,leadersAll,news,organizers]=await Promise.all([
     list("t.status IN ('Published','Registration Closed') AND starts>?",[now()]),
     list("t.status='Completed'",[],0,"starts DESC,id"),
     squadRows(),
     rank('players'),
     posts(3),
     all("SELECT name,handle FROM users WHERE role='organizer' ORDER BY created DESC,id LIMIT 6")
    ]);
    const upcoming=upcomingAll.slice(0,3),recent=recentAll.slice(0,3),squads=squadsAll.slice(0,3),leaders=leadersAll.slice(0,3);
    return show(`<section class="hero"><div class="hero-inner"><p class="eyebrow">The independent Free Fire arena</p><h1>WHERE FREE FIRE<br><em>GETS COMPETITIVE.</em></h1><p class="lede">Free tournaments, honest standings and the squads behind every win — BlazeZoneX is the independent home of competitive Free Fire.</p><div class="actions">${u?'<a class="button" href="/dashboard">Go to dashboard</a><a class="button secondary" href="/tournaments">Explore tournaments</a>':'<a class="button" href="/signup">Create free account</a><a class="button secondary" href="/tournaments">Explore tournaments</a>'}</div><div class="hero-meta"><span>Free Fire</span><span>Open registration</span><span>No entry fee</span><span>India · Season 01</span></div></div></section>
   <section>
    <div class="section-head"><div><p class="eyebrow">Live calendar</p><h2>Tournament arena</h2><p>Find your next match and make it count.</p></div><a class="section-link" href="/tournaments">View all tournaments${ic('arrow')}</a></div>
    ${tiles(upcoming,'Upcoming events will appear here once organizers publish them.')}
   </section>
   <section>
    <div class="section-head"><div><p class="eyebrow">01 / The ecosystem</p><h2>Built for competition.</h2></div></div>
    <div class="grid four">${[['trophy','Tournament Arena','Find free events and secure your slot.','tournaments'],['users','SquadLink','Find teammates who play your way.','squads'],['chart','Player Rankings','See who is climbing the standings.','rankings'],['message','Gaming Community','Connect beyond the match.','community']].map(([icon,title,desc,href])=>`<a class="card feature" href="/${href}"><span class="card-icon">${ic(icon)}</span><h3>${title}${ic('arrow')}</h3><p>${desc}</p></a>`).join('')}</div>
   </section>
   <section>
    <div class="split">
     <div class="section-head"><p class="eyebrow">Why BlazeZoneX</p><h2>Fair by design.</h2><p>No pay-to-win, no hidden brackets — every result lands in public standings anyone can check.</p></div>
     <ul class="feature-list">${[
      ['shield','Honest scoring','Organizer-submitted results use published placement and elimination points, with audited corrections in the public record.'],
      ['zap','Free and open','No entry fee, no subscription. Create an account, pick a tournament and secure your slot in minutes.'],
      ['coin','Yours to verify','Standings, rosters and match records are public pages — check every point yourself.']
     ].map(([icon,title,desc])=>`<li class="feature">${ic(icon)}<div><b>${title}</b><p>${desc}</p></div></li>`).join('')}</ul>
    </div>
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
    ${leaders.length?`<div class="podium">${leaders.map((x,i)=>`<div class="stat"><b>${x.score}</b><span>points · #${i+1}</span>${profile(x.name,x.handle)}</div>`).join('')}</div>`:empty('No ranked players yet','Rankings start with completed tournament results.','chart')}
   </section>
   <section>
    <div class="section-head"><div><p class="eyebrow">05 / Getting started</p><h2>How it works</h2></div></div>
    <div class="steps">${[
     ['01','Create your profile','Sign up free as a player or organizer — your public profile and standings start immediately.'],
     ['02','Secure your slot','Join open tournaments before the deadline; capacity is enforced live so brackets never oversell.'],
     ['03','Climb the standings','Results publish to public rankings, and audited corrections keep the ladder honest.']
    ].map(([n,title,desc])=>`<div class="step"><b>${n}</b><h3>${title}</h3><p>${desc}</p></div>`).join('')}</div>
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
    if(u)return go('/dashboard');const signup=page==='signup';
    return show(`<div class="auth"><aside class="auth-aside"><p class="eyebrow">BlazeZoneX arena</p><div><p class="auth-claim">One arena. Everything Free Fire.</p><ul class="ticks"><li>${ic('check')}Free tournaments with open registration</li><li>${ic('check')}Public standings and audited results</li><li>${ic('check')}Squads, profiles and community</li></ul></div><p class="auth-note">Independent community · Not affiliated with Garena</p></aside><div class="panel auth-panel">${heading('PLAYER ACCESS',signup?'Create your account':'Welcome back',signup?'Free forever — set up your profile and enter your first tournament in minutes.':'Sign in to manage your tournaments, squads and profile.')}${form('/'+page,(signup?field('name','Display name')+field('handle','Username','text','required pattern="[a-zA-Z0-9_]{3,24}"')+select('role','Account type',['player','organizer'],{player:'Player',organizer:'Organizer'})+'<p class="auth-meta">Primary game · Free Fire</p>':'')+field('email','Email','email','required maxlength="254" autocomplete="email"')+field('password','Password','password',`required minlength="12" maxlength="128" autocomplete="${signup?'new-password':'current-password'}"`),signup?'Create account':'Sign in','auth-form primary')}<p class="auth-switch">${signup?'Already registered? <a href="/login">Sign in</a>':'New here? <a href="/signup">Create an account</a>'}</p></div></div>`);
   }
   if(page==='tournaments'){
    if(!key){const filters=["t.status<>'Draft'"],args=[];const m=url.searchParams.get('mode'),state=url.searchParams.get('state'),org=url.searchParams.get('organizer')?.slice(0,50);if(modes.includes(m)){filters.push('mode=?');args.push(m);}if(state==='Upcoming'){filters.push("t.status IN ('Published','Registration Closed') AND starts>?");args.push(now());}else if(state==='Registration open'){filters.push("t.status='Published' AND deadline>?");args.push(now());}else if(['Ongoing','Completed','Cancelled'].includes(state)){filters.push('t.status=?');args.push(state);}if(org){filters.push('instr(lower(u.name),lower(?))>0');args.push(org);}if(url.searchParams.has('slots'))filters.push('(SELECT count(*) FROM registrations WHERE tid=t.id)<capacity');const rows=await list(filters.join(' AND '),args,offset*12);return show(heading('COMPETE / FREE FIRE','Tournament Arena','Free tournaments with open registration, live standings and audited results.')+`<form class="panel filters" method="get">${select('mode','Mode',['All',...modes])}${select('state','Status',['All','Upcoming','Registration open','Ongoing','Completed','Cancelled'])}${field('organizer','Organizer','text',`maxlength="50" value="${esc(org||'')}"`)}<label class="check"><input type="checkbox" name="slots" ${url.searchParams.has('slots')?'checked':''}> Slots available</label><button class="btn secondary">Filter</button></form>${m||state||org||url.searchParams.has('slots')?`<p class="filter-note">Filters: ${esc([m,state,org,url.searchParams.has('slots')?'Slots available':''].filter(Boolean).join(' · '))} <a href="/tournaments">Clear</a></p>`:''}${tiles(rows,'No public events match your filters.')}${pager(12,rows)}`);}
    const t=await tournament(key),mine=u&&t?.owner===u.id;if(!t||(t.status==='Draft'&&!mine))fail('Tournament not found.',404);
    const [members,matches,scores]=await Promise.all([
     all('SELECT u.id,u.handle,u.name FROM registrations r JOIN users u ON u.id=r.uid WHERE tid=? ORDER BY u.handle',key),
     all('SELECT * FROM matches WHERE tid=? ORDER BY starts,id LIMIT 100',key),
     all('SELECT u.handle,u.name,sum(r.score) score,sum(r.kills) kills FROM results r JOIN matches m ON m.id=r.mid JOIN users u ON u.id=r.uid WHERE m.tid=? GROUP BY u.id ORDER BY score DESC,kills DESC,u.handle',key)
    ]);
    const joined=members.some(x=>x.id===u?.id);
    const next={Draft:'Published',Published:'Registration Closed','Registration Closed':'Ongoing',Ongoing:'Completed'}[t.status];
    const status=(s,reason='')=>form(`/tournaments/${key}/status`,`<input name="status" type="hidden" value="${s}">${reason}`,s==='Cancelled'?'Cancel tournament':`Move to ${s}`);
    const matchForm=form(`/tournaments/${key}/match`,field('title','Match title')+field('starts','Match start (IST)','datetime-local','required')+area('room','Private room instructions',500)+field('placement','Placement points, comma-separated','text','required maxlength="300" placeholder="12, 9, 8, 7"')+field('kill_points','Points per elimination','number','required min="0" max="100"'),'Create match');
    const resultForm=matches.length&&members.length?form(`/tournaments/${key}/result`,`<label>Match<select name="match">${matches.map(m=>`<option value="${m.id}">${esc(m.title)}</option>`).join('')}</select></label><label>Player<select name="player">${members.map(m=>`<option value="${m.id}">${esc(m.name)} (@${esc(m.handle)})</option>`).join('')}</select></label>`+field('position','Position','number',`required min="1" max="${members.length}"`)+field('kills','Eliminations','number','required min="0" max="100"'),'Save result or correction'):'';
    return show(heading('FREE FIRE / '+esc(t.mode),esc(t.title),`${date(t.starts)} · <span class="badge ${statusClass(t.status)}">${esc(t.status)}</span>`)+`<div class="grid two"><article class="card"><p class="eyebrow">Overview</p><h2>Event details</h2><p class="prose">${esc(t.description)}</p><div class="stats"><div class="stat"><b>${t.registered}/${t.capacity}</b><span>Registered</span></div><div class="stat"><b>${t.capacity-t.registered}</b><span>Slots left</span></div></div><p class="card-meta">Organizer ${profile(t.organizer,t.handle)}</p><p class="card-meta">Registration closes ${date(t.deadline)}</p>${t.reason?`<p class="card-meta">Cancellation reason: ${esc(t.reason)}</p>`:''}${open(t)?u?.role==='player'?(joined?form(`/tournaments/${key}/leave`,'','Cancel registration','inline'):t.registered<t.capacity?form(`/tournaments/${key}/join`,'','Join tournament','inline primary'):'<p class="muted">Tournament full</p>'):!u?'<a class="button secondary" href="/login">Sign in to register</a>':'':'<p class="card-meta">Registration not open</p>'}${joined?`<p class="notice">${ic('check')}<span>You are registered.</span></p>`:''}</article><article class="card"><p class="eyebrow">Rules</p><h2>Format &amp; rules</h2><p class="prose">${esc(t.rules)}</p>${u&&t.status!=='Draft'?report('tournament:'+key):''}</article></div><section><div class="section-head"><div><p class="eyebrow">Roster</p><h2>Participants</h2></div><span class="chip">${members.length} registered</span></div>${members.length?`<ul class="chips">${members.map(m=>`<li>${profile(m.name,m.handle)}</li>`).join('')}</ul>`:empty('No participants yet','Registrations will appear here.','users')}</section><section><div class="section-head"><div><p class="eyebrow">Schedule</p><h2>Match schedule</h2></div></div>${matches.length?`<div class="grid">${matches.map(m=>`<article class="card"><div class="card-top"><span class="chip">Match</span><span class="chip">${date(m.starts)}</span></div><h3>${esc(m.title)}</h3>${mine||joined?`<p class="prose">${esc(m.room)}</p>`:''}</article>`).join('')}</div>`:empty('No matches scheduled','Check back after the organizer publishes a match.','calendar')}</section><section><div class="section-head"><div><p class="eyebrow">Standings</p><h2>Results &amp; leaderboard</h2></div></div><p class="filter-note">Organizer-submitted results; not independently verified. Sorted by total score, then eliminations, then username.</p>${scores.length?`<div class="table-wrap"><table class="data"><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Score</th><th scope="col">Eliminations</th></tr></thead><tbody>${scores.map((s,i)=>`<tr><td class="num">${i+1}</td><td>${profile(s.name,s.handle)}</td><td class="num">${s.score}</td><td class="num">${s.kills}</td></tr>`).join('')}</tbody></table></div>`:empty('No results yet','Results appear after the organizer submits them.','chart')}</section>${mine?`<section class="panel console"><div><p class="eyebrow">Owner tools</p><h2>Organizer controls</h2></div>${next?status(next)+status('Cancelled',area('reason','Cancellation reason',500)):''}${t.status==='Draft'?form(`/tournaments/${key}/edit`,`<label class="field"><span>Title</span><input name="title" required maxlength="85" value="${esc(t.title)}"></label><label class="field"><span>Description</span><textarea name="description" required maxlength="1500">${esc(t.description)}</textarea></label><label class="field"><span>Rules</span><textarea name="rules" required maxlength="2000">${esc(t.rules)}</textarea></label>`,'Save draft'):''}${['Published','Registration Closed','Ongoing'].includes(t.status)&&matches.length<100?matchForm:''}${['Ongoing','Completed'].includes(t.status)?resultForm:''}</section>`:''}`);
   }
   if(page==='dashboard'||page==='organizer'||page==='admin'){
    if(!u)return go('/login');
    if(page==='admin'){
     if(!['admin','moderator'].includes(u.role))fail('Access denied.',403);
     const [rows,counts,auditRows]=await Promise.all([
      all('SELECT * FROM reports WHERE resolved=0 ORDER BY id LIMIT 20 OFFSET ?',offset*20),
      u.role==='admin'?Promise.all(['users','tournaments','registrations'].map(t=>get(`SELECT count(*) n FROM ${t}`)).concat([get("SELECT count(*) n FROM tournaments WHERE status IN ('Published','Registration Closed','Ongoing')")])):Promise.resolve(null),
      u.role==='admin'?all('SELECT * FROM audit ORDER BY created DESC LIMIT 30'):Promise.resolve(null)
     ]);
     const adminStats=counts?`<div class="stats">${counts.map((c,i)=>`<div class="stat"><b>${c.n}</b><span>${['users','tournaments','registrations','Active tournaments'][i]}</span></div>`).join('')}</div>`:'';
     return show(heading('PROTECTED / STAFF','Moderation','Review reports and record your actions.')+adminStats+(rows.length?`<div class="stack">${rows.map(r=>`<article class="card"><div class="card-top"><span class="chip">${esc(r.target)}</span><span class="badge open">Open report</span></div><p class="prose">${esc(r.body)}</p>${form('/admin/'+r.id,r.target.startsWith('post:')?'<label class="check"><input type="checkbox" name="hide" value="yes"> Hide post</label>':'','Resolve report')}</article>`).join('')}</div>`:empty('No open reports','New reports will appear here.','flag'))+pager(20,rows)+(auditRows?`<section><div class="section-head"><div><p class="eyebrow">Audit log</p><h2>Recent activity</h2></div></div>${auditRows.map(a=>`<div class="row"><span>${esc(a.action)}</span><span class="muted">${date(a.created)}</span></div>`).join('')||'<p>No recorded actions.</p>'}</section>`:''));
    }
    if(page==='organizer'){
     if(u.role!=='organizer')fail('Access denied.',403);const rows=await list('t.owner=?',[u.id],offset*12);
     return show(heading('ORGANIZER WORKSPACE','Organizer Dashboard','Create free tournaments and manage your events.')+`<section class="panel console"><div><p class="eyebrow">New event</p><h2>Create tournament</h2></div>${form('/tournaments',field('title','Tournament title','text','required maxlength="85"')+area('description','Description',1500)+select('mode','Game mode',modes)+field('starts','Start (IST)','datetime-local','required')+field('deadline','Registration deadline (IST)','datetime-local','required')+field('capacity','Maximum players','number','required min="2" max="48" value="48"')+area('rules','Rules',2000),'Create draft','panel form primary')}</section><section><div class="section-head"><div><p class="eyebrow">Workspace</p><h2>My tournaments</h2></div></div>${tiles(rows,'Create your first tournament above.')}${pager(12,rows)}</section>`);
    }
    const [rows,regRow,squadRow]=await Promise.all([
     list('EXISTS (SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?)',[u.id],offset*12),
     get('SELECT count(*) n FROM registrations WHERE uid=?',u.id),
     get("SELECT count(*) n FROM members WHERE uid=? AND status='member'",u.id)
    ]);
    return show(heading('PERSONAL WORKSPACE',`Welcome, ${esc(u.name)}.`,`@${esc(u.handle)} · ${esc(u.role)}`)+`<div class="stats dashboard-stats"><div class="stat"><b>${regRow.n}</b><span>Registrations</span></div><div class="stat"><b>${squadRow.n}</b><span>Squads</span></div><div class="stat"><b>${u.role==='organizer'?'Organizer':u.role==='player'?'Player':'Staff'}</b><span>Account type</span></div></div><div class="actions"><a class="button secondary" href="/players/${esc(u.handle)}">View public profile</a>${u.role==='organizer'?'<a class="button" href="/organizer">Organizer dashboard</a>':''}${['admin','moderator'].includes(u.role)?'<a class="button secondary" href="/admin">Staff console</a>':''}</div><section><div class="section-head"><div><p class="eyebrow">Profile</p><h2>Edit profile</h2></div></div>${form('/profile',`<label class="field"><span>Display name</span><input name="name" required minlength="2" maxlength="50" value="${esc(u.name)}"></label><label class="field"><span>Introduction</span><textarea name="bio" maxlength="300">${esc(u.bio)}</textarea></label>`,'Save profile')}</section><section><div class="section-head"><div><p class="eyebrow">History</p><h2>My registrations</h2></div></div>${tiles(rows,'Join a free tournament to begin your history.')}${pager(12,rows)}</section>`);
   }
   if(page==='players'&&key){const p=await get('SELECT id,name,handle,bio,created,role FROM users WHERE handle=?',key);if(!p)fail('Profile not found.',404);
    const [rows,memberships,joinedN,memberN]=await Promise.all([
     list(p.role==='organizer'?"t.owner=? AND t.status<>'Draft'":"t.status='Completed' AND EXISTS(SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?)",[p.id],offset*12),
     all("SELECT s.id,s.name FROM members m JOIN squads s ON s.id=m.sid WHERE m.uid=? AND m.status='member' ORDER BY s.name LIMIT 20",p.id),
     get('SELECT count(*) n FROM registrations WHERE uid=?',p.id),
     get("SELECT count(*) n FROM members WHERE uid=? AND status='member'",p.id)
    ]);
    const statsRow=`<div class="stats profile-stats"><div class="stat"><b>${p.role==='organizer'?(await get("SELECT count(*) n FROM tournaments WHERE owner=? AND status<>'Draft'",p.id)).n:joinedN.n}</b><span>${p.role==='organizer'?'Events run':'Events joined'}</span></div><div class="stat"><b>${memberN.n}</b><span>Squads</span></div><div class="stat"><b>${esc(p.created.slice(0,10))}</b><span>Joined</span></div></div>`;return show(heading('PUBLIC PROFILE',esc(p.name),`@${esc(p.handle)} · Free Fire · Joined ${esc(p.created.slice(0,10))}`)+`<article class="card"><div class="post-head"><span class="avatar lg" aria-hidden="true">${esc((p.name||'?').trim().slice(0,1)||'?')}</span><span class="card-meta">@${esc(p.handle)} · ${esc(p.role)} · Joined ${esc(p.created.slice(0,10))}</span></div>${statsRow}<p class="prose">${esc(p.bio)||'No introduction yet.'}</p><h3>Squads</h3>${memberships.length?`<ul class="chips">${memberships.map(s=>`<li><a class="person" href="/squads/${s.id}">${esc(s.name)}</a></li>`).join('')}</ul>`:'<p>No public squad memberships.</p>'}</article><section><div class="section-head"><div><p class="eyebrow">History</p><h2>${p.role==='organizer'?'Events organized':'Tournaments'}</h2></div></div>${tiles(rows,'No public tournament history yet.')}${pager(12,rows)}</section>`);}
   if(page==='squads'){
    if(!key){const filters=['TRUE'],args=[];for(const [k,col] of [['q','name'],['language','language']]){const v=url.searchParams.get(k)?.slice(0,60);if(v){filters.push(`instr(lower(${col}),lower(?))>0`);args.push(v);}}const m=url.searchParams.get('mode');if(modes.includes(m)){filters.push('mode=?');args.push(m);}if(url.searchParams.has('recruiting'))filters.push("recruiting=1 AND (SELECT count(*) FROM members WHERE sid=s.id AND status='member')<capacity");const rows=await squadRows(filters.join(' AND '),args,offset*12);
     return show(heading('FIND YOUR TEAM','SquadLink','Find Free Fire teammates who play the way you do.')+`<form class="panel filters">${field('q','Squad name','search',`maxlength="60" value="${esc(url.searchParams.get('q')||'')}"`)}${field('language','Language','text',`maxlength="30" value="${esc(url.searchParams.get('language')||'')}"`)}${select('mode','Mode',['All',...modes])}<label class="check"><input name="recruiting" type="checkbox" ${url.searchParams.has('recruiting')?'checked':''}> Recruiting only</label><button class="btn secondary">Search</button></form>${rows.length?`<div class="grid">${rows.map(squadCard).join('')}</div>`:empty('No squads found','Try different filters or create a squad to recruit teammates.','users')}${pager(12,rows)}${u?.role==='player'?`<section class="panel console"><div><p class="eyebrow">Recruitment</p><h2>Create a squad</h2></div>${form('/squads',field('name','Squad name')+area('description','Description',600)+field('language','Language','text','required maxlength="30"')+select('mode','Mode',modes)+field('capacity','Maximum members','number','required min="2" max="12" value="4"'),'Create squad','panel form primary')}</section>`:''}`);
    }
    const s=await get('SELECT * FROM squads WHERE id=?',key);if(!s)fail('Squad not found.',404);const mine=s.owner===u?.id;
    const [rows,membership,countRow]=await Promise.all([
     all("SELECT u.id,u.name,u.handle,m.status FROM members m JOIN users u ON m.uid=u.id WHERE sid=? AND (m.status='member' OR ?=1) ORDER BY u.handle LIMIT 50 OFFSET ?",key,Number(mine),offset*50),
     u?get('SELECT status FROM members WHERE sid=? AND uid=?',key,u.id):Promise.resolve(undefined),
     get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",key)
    ]);
    const n=countRow.n;
    return show(heading('SQUADLINK / '+esc(s.mode),esc(s.name),`${esc(s.language)} · ${n}/${s.capacity} members`)+`<article class="card"><p class="prose">${esc(s.description)}</p><div class="card-top"><span class="badge ${s.recruiting&&n<s.capacity?'open':'muted'}">${s.recruiting&&n<s.capacity?'Recruitment open':'Recruitment closed'}</span></div>${u?.role==='player'&&!mine?(membership?`<div class="actions"><span class="badge muted">Membership: ${esc(membership.status)}</span>${form(`/squads/${key}/leave`,'',membership.status==='member'?'Leave squad':'Withdraw request','inline')}</div>`:s.recruiting&&n<s.capacity?form(`/squads/${key}/request`,'','Request to join','inline primary'):''):''}${u?report('squad:'+key):''}</article><section><div class="section-head"><div><p class="eyebrow">Team</p><h2>Roster${mine?' &amp; requests':''}</h2></div><span class="chip">${n}/${s.capacity} members</span></div>${rows.map(r=>`<div class="row"><span class="row-lead">${profile(r.name,r.handle)}<span class="badge ${r.id===s.owner?'muted':r.status==='member'?'open':'muted'}">${r.id===s.owner?'Owner':esc(r.status)}</span></span>${mine&&r.id!==s.owner?`<span class="actions">${r.status==='pending'?form(`/squads/${key}/approve`,`<input type="hidden" name="player" value="${r.id}">`,'Approve','inline primary'):''}${form(`/squads/${key}/remove`,`<input type="hidden" name="player" value="${r.id}">`,r.status==='pending'?'Reject':'Remove','inline danger')}</span>`:''}</div>`).join('')}${pager(50,rows)}</section>${mine?`<section class="panel console"><div><p class="eyebrow">Settings</p><h2>Edit squad</h2></div>${form(`/squads/${key}/edit`,`<label class="field"><span>Name</span><input name="name" value="${esc(s.name)}" required maxlength="60"></label><label class="field"><span>Description</span><textarea name="description" required maxlength="600">${esc(s.description)}</textarea></label><label class="check"><input type="checkbox" name="recruiting" value="yes" ${s.recruiting?'checked':''}> Open recruitment</label>`,'Save squad')}</section>`:''}`);
   }
   if(page==='rankings'){const type=url.searchParams.get('type')==='organizers'?'organizers':'players',rows=await rank(type,offset*20);return show(heading('COMPETITIVE STANDINGS','Rankings',type==='players'?'Player standings sum organizer-submitted scores from completed tournaments. Ties are ordered by username.':'Organizer standings count completed tournaments. Ties are ordered by username.')+`<div class="tabs"><a href="/rankings"${type==='players'?' class="on" aria-current="page"':''}>Top players</a><a href="/rankings?type=organizers"${type==='organizers'?' class="on" aria-current="page"':''}>Top organizers</a></div><section>${rows.length?`<div class="table-wrap"><table class="data"><thead><tr><th scope="col">Rank</th><th scope="col">${type==='players'?'Player':'Organizer'}</th><th scope="col">${type==='players'?'Score':'Events completed'}</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td class="num">#${offset*20+i+1}</td><td>${profile(r.name,r.handle)}</td><td class="num">${r.score} ${type==='players'?'points':'completed'}</td></tr>`).join('')}</tbody></table></div>`:empty('No standings yet','Standings are calculated only from completed tournaments.','chart')}${pager(20,rows)}</section>`);}
   if(page==='community'){const rows=await posts(12,offset*12),video=process.env.CROWNREIGN_VIDEO_ID;if(key)fail('Not found.',404);return show(heading('BEYOND THE MATCH','Community','Share tournament highlights and connect with other players.')+`${u?form('/community',area('body','Write a post',500),'Publish post','panel form wide primary'):`<p class="notice">${ic('user')}<span><a href="/login">Sign in</a> to post.</span></p>`}<section><div class="section-head"><div><p class="eyebrow">Feed</p><h2>Latest posts</h2></div></div>${rows.length?`<div class="grid">${rows.map(post).join('')}</div>`:empty('No posts yet','Be the first to share something.','message')}${pager(12,rows)}</section><section class="card"><p class="eyebrow">Media spotlight</p><h2>CrownReign Gaming</h2>${/^[\w-]{11}$/.test(video||'')?`<a class="button secondary" href="https://www.youtube.com/watch?v=${video}" rel="noreferrer">Watch on YouTube</a>`:'<p>No videos have been configured yet.</p>'}<p class="card-meta"><a class="section-link" href="/info/guidelines">Read the Community Guidelines${ic('arrow')}</a></p></section>`);}
   if(page==='info'){
    const info={about:['About','BlazeZoneX is an independent Free Fire community and tournament platform.'],guidelines:['Community Guidelines','Play fairly. Do not harass other users, impersonate organizers, cheat, or share private information. Report problems to moderation.'],privacy:['Privacy Policy','Email addresses are used for account sign-in and are not shown publicly. Your profile, posts, rosters and tournament activity may be public. Passwords are stored as salted hashes. Do not post private information.'],terms:['Terms of Service','Participation is free. Do not collect entry fees, offer cash prizes through the platform, or publish misleading event details.'],contact:['Contact / Report an Issue','Use the report form to contact platform moderators.']};if(!Object.hasOwn(info,key))fail('Not found.',404);const [title,desc]=info[key];return show(heading('INFO',title,desc)+(key==='contact'?(u?report('platform'):'<p><a class="button secondary" href="/login">Sign in to send a report</a></p>'):''));
   }
   fail('Page not found.',404);
  }catch(e){if(!e.status)console.error('Request failed:',e.code||e.name);html(`<div class="narrow"><div class="panel alert-card"><span class="alert-icon">${ic('alert')}</span><p class="eyebrow danger-eyebrow">Error ${e.status||500}</p><h1>Something needs your attention</h1><p class="lede">${esc(e.status?e.message:'An unexpected error occurred. Try again shortly.')}</p><div class="actions center"><a class="button secondary" href="/">Back to home</a><a class="button ghost" href="/tournaments">Browse tournaments</a><a class="button ghost" href="/community">Community</a></div></div></div>`,e.status||500);}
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
