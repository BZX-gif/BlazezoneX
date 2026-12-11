import {deploymentPool,makeDatabase} from './database.mjs';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {gzip as gzipCb,brotliCompress as brotliCb,constants as zlibConstants} from 'node:zlib';
import {loadAssets} from './lib/media.mjs';
import {fail,text,num,time,mode,link,insta,gameRole,orgName,GAME_ROLES as gameRoles,MODES as modes} from './lib/validate.mjs';
import {buildLeaderboard,slotUsage} from './lib/competition.mjs';
import {migrateSqlite} from './lib/sqlite-migrate.mjs';
import {purgeTournament,purgePost,purgeSquad,reclaimSqliteSpace} from './lib/purge.mjs';
import {makeTournamentViews,orgDisplay,formatChip,DEFAULT_RULES} from './lib/tournament-views.mjs';
import {makeOrganizerViews} from './lib/organizer-views.mjs';
import * as cups from './lib/tournament-service.mjs';
const derive=promisify(scrypt),gzipAsync=promisify(gzipCb),brotliAsync=promisify(brotliCb), now=Date.now, id=randomUUID;
const esc=(s='')=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hash=s=>createHash('sha256').update(s).digest('hex');
const dtf=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const date=n=>dtf.format(n)+' IST';
const dayDtf=new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',timeZone:'Asia/Kolkata'});
const calendarParts=n=>{const parts=Object.fromEntries(dayDtf.formatToParts(Number(n)).map(x=>[x.type,x.value]));return {day:parts.day||'—',month:(parts.month||'').toUpperCase()};};
const fmtCount=n=>Number(n||0).toLocaleString('en-IN');
const hueFor=value=>{let h=0;for(const c of String(value||'bzx'))h=(h*31+c.charCodeAt(0))%360;return h;};
const initials=name=>String(name||'BX').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()||'BX';
const codeAlphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const genCode=()=>Array.from({length:6},()=>codeAlphabet[Math.floor(Math.random()*codeAlphabet.length)]).join('');
const isOrganizerAccount=u=>!!u&&(u.role==='organizer'||(u.role==='admin'&&!!u.org_name));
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
 lock:'<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
 send:'<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
 play:'<polygon points="7 4 20 12 7 20 7 4"/>',
 shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'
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
const JUMBO_INDEX={arena:'00',tournaments:'01',squads:'02',rankings:'03',community:'04'};
const heading=(tag,title,desc,img)=>{
 if(!img)return `<div class="heading"><span class="heading-code" aria-hidden="true">BZX // OFFICIAL NETWORK</span><p class="eyebrow">${tag}</p><h1>${title}</h1>${desc?`<p class="lede">${desc}</p>`:''}</div>`;
 const base=String(img).replace(/\.jpg$/,''),index=JUMBO_INDEX[base]||'01';
 return `<div class="page-jumbo jumbo-${esc(base)}" data-theme="${esc(base)}">${picture(base,{className:'jumbo-media',priority:true,position:'center'})}<div class="jumbo-grid" aria-hidden="true"></div><div class="page-jumbo-inner"><div class="jumbo-kicker"><p class="eyebrow">${tag}</p><span class="jumbo-index">${index} / BLAZEZONEX</span></div><h1>${title}</h1>${desc?`<p class="lede">${desc}</p>`:''}<div class="jumbo-meta"><span><i></i>Official circuit</span><span>Free Fire</span><span>India · IST</span></div></div></div>`;
};
const nav=[['/','Home','home'],['/tournaments','Tournaments','trophy'],['/squads','Squads','users'],['/rankings','Rankings','chart'],['/community','Community','message']];
const {assets:assetBodies,version,picture,decorative}=loadAssets();
const SCHEMA=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const pickEncoding=(req,payload)=>{
 if(payload.body.length<1024)return [null,payload.body];
 const ae=req.headers['accept-encoding']||'';
 if(ae.includes('br')&&payload.br)return ['br',payload.br];
 if(ae.includes('gzip')&&payload.gz)return ['gzip',payload.gz];
 return [null,payload.body];
};
// Dynamic HTML must never gzipSync on the event loop: compress off-thread.
const encodeHtml=async(req,body)=>{
 if(body.length<1024)return [null,body];
 const ae=req.headers['accept-encoding']||'';
 if(ae.includes('br'))return ['br',await brotliAsync(body,{params:{[zlibConstants.BROTLI_PARAM_QUALITY]:4}})];
 if(ae.includes('gzip'))return ['gzip',await gzipAsync(body)];
 return [null,body];
};
const pageMeta=path=>{
 const seg=path.split('/').filter(Boolean)[0]||'home';
 const map={
  home:['BlazeZoneX · Free Fire Tournaments, Squads & Rankings','The independent competitive Free Fire arena. Free tournaments with open registration, honest standings, audited results and squad recruitment.'],
  tournaments:['Tournaments · BlazeZoneX','Browse Free Fire tournaments with open registration, live standings and audited results.'],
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
const logo=(place='nav')=>{
 const uid=`bzx-${place}`;
 return `<a class="brand" href="/" aria-label="BlazeZoneX home"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 64 64" fill="none"><defs><linearGradient id="${uid}-a" x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse"><stop stop-color="#b084ff"/><stop offset=".52" stop-color="#725dff"/><stop offset="1" stop-color="#35d7ff"/></linearGradient><linearGradient id="${uid}-b" x1="52" y1="12" x2="12" y2="52" gradientUnits="userSpaceOnUse"><stop stop-color="#ff8a68"/><stop offset=".48" stop-color="#c8ff4d"/><stop offset="1" stop-color="#35d7ff"/></linearGradient><linearGradient id="${uid}-f" x1="8" y1="8" x2="58" y2="58" gradientUnits="userSpaceOnUse"><stop stop-color="#a678ff"/><stop offset=".48" stop-color="#35d7ff"/><stop offset="1" stop-color="#c8ff4d"/></linearGradient></defs><path d="M18 3h28l15 15v28L46 61H18L3 46V18Z" fill="#0a0e1d" stroke="url(#${uid}-f)" stroke-width="1.6"/><path d="M15 15h12l22 34H37Z" fill="url(#${uid}-a)"/><path d="M49 15H37L15 49h12Z" fill="url(#${uid}-b)"/><path d="m32 24 8 8-8 8-8-8Z" fill="#090d1b"/><path d="m32 28 4.5 4-4.5 4-4.5-4Z" fill="#f6f8ff"/></svg></span><span class="brand-copy"><span class="brand-text">BLAZEZONE<b>X</b></span><span class="brand-sub">Esports network</span></span></a>`;
};
const featureVisual=kind=>{
 const shapes={
  tournaments:'<path d="M70 32h40l-5 35c-3 18-27 18-30 0Z"/><path d="M70 42H55c-12 0-12 20 5 20h13m37-20h15c12 0 12 20-5 20h-13M90 84v18m-18 6h36"/><path class="thin" d="M18 30h24v22h20m76-22h-24v22h-20M18 76h30m84 0h30"/><path class="fill" d="m90 44 5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2Z"/>',
  squads:'<path class="thin" d="m49 45 39 25m42-25L91 70M49 45l41-18 40 18M49 94l42-24 39 24"/><path d="m49 29 14 8v16l-14 8-14-8V37Zm41-18 14 8v16l-14 8-14-8V19Zm40 18 14 8v16l-14 8-14-8V37ZM49 78l14 8v16l-14 8-14-8V86Zm81 0 14 8v16l-14 8-14-8V86Z"/><circle class="fill" cx="90" cy="70" r="9"/>',
  rankings:'<path d="M24 62h28v48H24Zm40-24h28v72H64Zm40 38h28v34h-28Z"/><path class="thin" d="M12 110h136M78 18v10M63 23l7 7m23-7-7 7"/><path class="fill" d="m78 4 4 8 9 1-6.5 6 1.5 9-8-4-8 4 1.5-9L65 13l9-1Z"/>',
  community:'<path d="M18 24h76v48H58L40 86V72H18Z"/><path class="thin" d="M70 52h74v44h-18v14l-18-14H70"/><path class="fill" d="m123 66 3 7 8 3-8 3-3 8-3-8-8-3 8-3Z"/><circle class="fill" cx="38" cy="48" r="4"/><path class="thin" d="M52 48h26"/>'
 };
 return `<svg class="feature-visual" viewBox="0 0 160 120" fill="none" aria-hidden="true"><g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${shapes[kind]||shapes.tournaments}</g></svg>`;
};
function layout(path,u,body){
 const current=href=>path===href||(href!=='/'&&path.startsWith(href+'/'));
 const [title,desc]=pageMeta(path),rawTheme=path.split('/').filter(Boolean)[0]||'home';
 const theme=['home','tournaments','squads','rankings','community','dashboard','organizer','admin','login','signup','players','info'].includes(rawTheme)?rawTheme:'home';
 return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#070914">
<meta name="color-scheme" content="dark">
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="BlazeZoneX">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta name="twitter:card" content="summary">
<title>${esc(title)}</title>
<link rel="icon" href="/favicon.svg?v=${version('favicon.svg')}" type="image/svg+xml">
<link rel="preload" href="/fonts/space-grotesk-var.woff2?v=${version('fonts/space-grotesk-var.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/inter-var.woff2?v=${version('fonts/inter-var.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css?v=${version('style.css')}">
<script src="/app.js?v=${version('app.js')}" defer></script>
<style>@font-face{font-family:"Space Grotesk";src:url("/fonts/space-grotesk-var.woff2?v=${version('fonts/space-grotesk-var.woff2')}") format("woff2");font-weight:300 700;font-display:swap}@font-face{font-family:Inter;src:url("/fonts/inter-var.woff2?v=${version('fonts/inter-var.woff2')}") format("woff2");font-weight:100 900;font-display:swap}:root{--arena-panel:url("${decorative('arena')}");--trophy-panel:url("${decorative('tournaments')}")}</style>
</head>
<body class="theme-${theme}" data-page="${theme}">
<div class="ambient" aria-hidden="true"><i></i><i></i><i></i></div>
<a class="skip" href="#content">Skip to content</a>
<header class="site-header">
 <div class="header-inner">
  ${logo('nav')}
  <nav class="site-nav" id="site-nav" aria-label="Main navigation">${nav.map(([href,label,icon])=>`<a href="${href}"${current(href)?' class="current" aria-current="page"':''}>${ic(icon)}<span>${label}</span></a>`).join('')}</nav>
  <div class="account">${u?`<a class="account-link" href="/dashboard"><span class="account-avatar" style="--avatar-hue:${hueFor(u.handle)}">${esc(initials(u.name).slice(0,1))}</span><span>Dashboard</span></a>${form('/logout','','Sign out','inline')}`:`<a class="account-link" href="/login">Sign in</a><a class="button nav-join" href="/signup"><span class="nav-join-full">Join the arena</span><span class="nav-join-short">Join</span>${ic('arrow')}</a>`}</div>
  <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="Toggle navigation menu"><span></span><span></span><span></span></button>
 </div>
</header>
<main id="content">${body}</main>
<footer class="site-footer">
 <div class="footer-inner">
  <div class="footer-col footer-brand">${logo('footer')}<p>India’s independent competitive gaming network. Built for fearless players, verified organizers and the squads behind every Booyah.</p><span class="network-status"><i></i>Circuit online · Season 01</span></div>
  <nav class="footer-col" aria-label="Explore"><h4>Explore</h4>${[['/tournaments','Tournament arena'],['/squads','SquadLink'],['/rankings','Hall of fame'],['/community','Community feed']].map(([h,l])=>`<a href="${h}">${l}</a>`).join('')}</nav>
  <nav class="footer-col" aria-label="Compete"><h4>Compete</h4><a href="/signup">Create free account</a><a href="/organizer">Host a tournament</a><a href="/dashboard">Player dashboard</a><a href="/info/contact">Report an issue</a></nav>
  <nav class="footer-col" aria-label="Company"><h4>Network</h4>${[['about','Our story'],['guidelines','Fair play code'],['privacy','Privacy'],['terms','Terms of arena']].map(([p,l])=>`<a href="/info/${p}">${l}</a>`).join('')}</nav>
 </div>
 <div class="footer-wordmark" aria-hidden="true">BLAZEZONE<span>X</span></div>
 <div class="footer-base"><span>© ${new Date().getFullYear()} BlazeZoneX · Made for India’s boldest</span><span>Independent gaming community · Not affiliated with Garena</span></div>
</footer>
</body>
</html>`;
}
export function createApp(file=':memory:', origin='', {readOnly=false,pool,adminEmail=process.env.ADMIN_EMAIL||'',anonTtl=5000}={}){
 const adminEmails=new Set(String(adminEmail).split(',').map(e=>e.trim().toLowerCase()).filter(Boolean));
 const db=pool?null:new DatabaseSync(file);if(db)migrateSqlite(db,SCHEMA,genCode);
 const {get,all,run,atomic}=makeDatabase(db,pool);
 const audit=(u,action,target)=>run('INSERT INTO audit VALUES(?,?,?,?,?)',id(),u.id,action,target,now());
 const own=(item,u)=>{if(!item)fail('Not found.',404);if(item.owner!==u.id)fail('You do not have permission to manage this item.',403);};
 const open=t=>t.status==='Published'&&now()<t.deadline&&now()<t.starts;
 const tournament=(tid)=>get('SELECT t.*,u.name organizer,u.org_name,u.org_status,u.handle,u.youtube,u.instagram,u.ff_uid,(SELECT count(*) FROM registrations WHERE tid=t.id) registered,(SELECT count(*) FROM teams WHERE tid=t.id) team_count FROM tournaments t JOIN users u ON u.id=t.owner WHERE t.id=?',tid);
 const statusClass=s=>s==='Published'?'open':s==='Ongoing'?'live':s==='Cancelled'?'danger':s==='Completed'?'complete':'muted';
 const card=(t,i=0)=>{const usage=slotUsage(t,t.registered,t.team_count),pct=Math.min(100,Math.round(100*usage.used/Math.max(1,usage.capacity))),when=calendarParts(t.starts),modeName=String(t.mode||'Solo').toLowerCase();
  return `<article class="card tournament-card mode-${esc(modeName)}" style="--card-order:${i}"><div class="card-top"><span class="chip mode-chip">${ic(t.mode==='Solo'?'user':'users')}${esc(formatChip(t))}</span><span class="badge ${open(t)?(usage.full?'muted':'open'):statusClass(t.status)}">${open(t)?(usage.full?'Full':'Registration open'):t.status==='Published'?'Registration closed':esc(t.status)}</span></div><div class="card-event"><span class="card-date" aria-hidden="true"><b>${esc(when.day)}</b><small>${esc(when.month)}</small></span><div class="card-event-title"><span class="card-serial">ARENA / ${String(i+1).padStart(2,'0')}</span><h3><a href="/tournaments/${esc(t.id)}">${esc(t.title)}</a></h3></div></div><p class="card-meta">By <b>${esc(orgDisplay(t))}</b></p><p class="card-schedule">${ic('clock')}${t.status!=='Completed'&&t.status!=='Cancelled'&&t.starts>now()?`<time data-cd="${t.starts}">${date(t.starts)}</time>`:`<span>${date(t.starts)}</span>`}</p><div class="lobby-meter"><div class="meter-meta"><span>Lobby fill</span><b>${pct}%</b></div><div class="meter"><div style="width:${pct}%"></div></div></div><div class="card-foot"><span>${usage.used} / ${usage.capacity} ${esc(usage.unit)}</span><span class="slots">${usage.left} left${ic('arrow')}</span></div></article>`;};
 const list=(where,params=[],offset=0,order='starts,id',limit=12)=>all(`SELECT t.*,u.name organizer,u.org_name,u.handle,(SELECT count(*) FROM registrations WHERE tid=t.id) registered,(SELECT count(*) FROM teams WHERE tid=t.id) team_count FROM tournaments t JOIN users u ON t.owner=u.id WHERE ${where} ORDER BY ${order} LIMIT ${Number.isInteger(limit)&&limit>0&&limit<=48?limit:12} OFFSET ?`,...params,offset);
 const rank=(type,offset=0,limit=20)=>{const lim=Number.isInteger(limit)&&limit>0&&limit<=50?limit:20;return type==='organizers'?all(`SELECT coalesce(nullif(u.org_name,''),u.name) name,u.handle,count(*) score FROM tournaments t JOIN users u ON u.id=t.owner WHERE status='Completed' AND t.private=0 GROUP BY u.id ORDER BY score DESC,u.handle LIMIT ${lim} OFFSET ?`,offset):all(`SELECT u.name,u.handle,sum(r.score) score,sum(r.kills) kills FROM results r JOIN users u ON u.id=r.uid JOIN matches m ON m.id=r.mid JOIN tournaments t ON t.id=m.tid WHERE t.status='Completed' AND t.private=0 GROUP BY u.id ORDER BY score DESC,kills DESC,u.handle LIMIT ${lim} OFFSET ?`,offset);};
 const tiles=(rows,msg)=>rows.length?`<div class="grid">${rows.map(card).join('')}</div>`:empty('No tournaments yet',msg,'trophy');
 const report=target=>`<details class="report"><summary>${ic('flag')}<span>Report an issue</span></summary>${form('/report',`<input type="hidden" name="target" value="${esc(target)}">${area('reason','Reason',500)}`,'Submit report')}</details>`;
 const rates=new Map();
 // Short-lived, per-instance cache for PUBLIC anonymous HTML only. Requests
 // carrying a session cookie always bypass it, so personalized pages and
 // joined-only room credentials can never be served from this cache.
 const anonPages=new Map();let contentEpoch=0;
 const ANON_TTL=anonTtl,ANON_MAX=64;
 const server=createServer(async(req,res)=>{
  const started=performance.now();
  let u,path='/',anonKey='';
  const html=async(s,status=200)=>{
   const doc=layout(path,u,(readOnly?`<p class="notice">${ic('alert')}<span>Read-only preview: accounts and registrations are unavailable on this deployment.</span></p>`:'')+s);
   if(anonKey&&status===200&&!u){
    if(anonPages.size>=ANON_MAX)anonPages.delete(anonPages.keys().next().value);
    anonPages.set(anonKey,{epoch:contentEpoch,at:now(),doc});
   }
   const [enc,blob]=await encodeHtml(req,Buffer.from(doc));
   res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Vary':'Accept-Encoding','Server-Timing':`app;dur=${(performance.now()-started).toFixed(1)}`,...(enc?{'Content-Encoding':enc}:{})});
   res.end(req.method==='HEAD'?undefined:blob);
  };
  const go=(url,cookie)=>{res.writeHead(303,{Location:url,...(cookie?{'Set-Cookie':cookie}:{})});res.end();};
  const secure=origin.startsWith('https:')||req.headers['x-forwarded-proto']==='https';
  const cookie=(value,max)=>`bzx=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${max}${secure?'; Secure':''}`;
  res.setHeader('Content-Security-Policy',"default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; script-src 'self'; frame-ancestors "+(origin?"'none'":'*'));if(origin.startsWith('https:'))res.setHeader('Strict-Transport-Security','max-age=31536000');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  try{
   const url=new URL(req.url,'http://local');path=url.pathname;const [,page,key,sub]=path.split('/');
   if((req.method==='GET'||req.method==='HEAD')&&assetBodies.has(path)){
    const a=assetBodies.get(path),versioned=url.searchParams.get('v')===a.v;
    const cache=versioned?'public, max-age=31536000, immutable':'public, max-age=3600';
    if(req.headers['if-none-match']===a.etag){res.writeHead(304,{'ETag':a.etag,'Cache-Control':cache,'Vary':'Accept-Encoding'});return res.end();}
    const [enc,blob]=pickEncoding(req,a);
    res.writeHead(200,{'Content-Type':a.mime,'Cache-Control':cache,'ETag':a.etag,'Vary':'Accept-Encoding',...(enc?{'Content-Encoding':enc}:{})});
    return res.end(req.method==='HEAD'?undefined:blob);
   }
   if(req.method==='GET'&&!req.headers.cookie){
    const hit=anonPages.get(req.url);
    if(hit&&hit.epoch===contentEpoch&&now()-hit.at<ANON_TTL){
     anonPages.delete(req.url);anonPages.set(req.url,hit);
     const [enc,blob]=await encodeHtml(req,Buffer.from(hit.doc));
     res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Vary':'Accept-Encoding','Server-Timing':`hit;dur=${(performance.now()-started).toFixed(1)}, app;dur=0`,...(enc?{'Content-Encoding':enc}:{})});
     return res.end(blob);
    }
    anonKey=req.url;
   }
   const token=(req.headers.cookie||'').match(/(?:^|;\s*)bzx=([a-f0-9]{64})(?:;|$)/)?.[1];
   if(token)u=await get('SELECT u.id,u.role,u.name,u.handle,u.bio,u.ff_uid,u.game_role,u.instagram,u.youtube,u.org_name,u.org_status FROM sessions s JOIN users u ON u.id=s.uid WHERE s.id=? AND s.expires>?',hash(token),now());
   if(req.method==='POST'){
    contentEpoch++;anonPages.clear();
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
     const bootstrapAdmin=adminEmails.has(email);let nextPage='/dashboard';
     if(page==='signup'){
      const name=text(f,'name',50,2),handle=text(f,'handle',24,3).toLowerCase(),requestedRole=text(f,'role',12),ff=text(f,'ff_uid',24,0),yt=link(f,'youtube',200),ig=insta(f);
      if(!/^[a-z0-9_]{3,24}$/.test(handle)||!['player','organizer'].includes(requestedRole))fail('Use a valid username and account type.');
      const org=requestedRole==='organizer'?orgName(f):'';nextPage=requestedRole==='organizer'?'/organizer':'/dashboard';
      if(account||await get('SELECT id FROM users WHERE handle=?',handle))fail('Email or username is unavailable.');
      const uid=id(),salt=randomBytes(16).toString('hex'),digest=await derive(pass,salt,64);
      const role=bootstrapAdmin?'admin':requestedRole,orgStatus=org?(bootstrapAdmin?'approved':'locked'):'none';
      try{await run('INSERT INTO users(id,email,password,name,handle,role,ff_uid,youtube,instagram,org_name,org_status) VALUES(?,?,?,?,?,?,?,?,?,?,?)',uid,email,`${salt}:${digest.toString('hex')}`,name,handle,role,ff,yt,ig,org,orgStatus);}catch(e){if(e.errcode===2067||e.code==='23505')fail('Email or username is unavailable.');throw e;}
      account={id:uid};
     }else{
      const [salt,digest]=account?.password.split(':')||['00000000000000000000000000000000','0'.repeat(128)];
      if(!timingSafeEqual(await derive(pass,salt,64),Buffer.from(digest,'hex'))||!account)fail('Email or password is incorrect.',401);
      nextPage=isOrganizerAccount(account)?'/organizer':'/dashboard';
     }
     const session=randomBytes(32).toString('hex');await atomic(async()=>{
      if(bootstrapAdmin&&account.role!=='admin'){await run("UPDATE users SET role='admin',org_status=CASE WHEN org_name<>'' THEN 'approved' ELSE org_status END WHERE id=?",account.id);await audit(account,'bootstrap admin',account.id);}
      await run('DELETE FROM sessions WHERE expires<=? OR id=?',now(),token?hash(token):'');await run('INSERT INTO sessions VALUES(?,?,?)',hash(session),account.id,now()+604800000);
     });return go(bootstrapAdmin?'/admin':nextPage,cookie(session,604800));
    }
    if(!u)return go('/login');
    if(page==='logout'){await run('DELETE FROM sessions WHERE id=?',hash(token));return go('/',cookie('',0));}
    if(page==='profile'){await run('UPDATE users SET name=?,bio=?,ff_uid=?,instagram=?,youtube=? WHERE id=?',text(f,'name',50,2),text(f,'bio',300,0),text(f,'ff_uid',24,0),insta(f),link(f,'youtube',200),u.id);return go('/dashboard?saved=1');}
    if(page==='lft'){if(u.role!=='player')fail('A player account is required.',403);if(f.get('off')==='1'){await run('UPDATE users SET lft=0 WHERE id=?',u.id);return go('/squads?saved=1');}const ff=text(f,'ff_uid',24,4),r=gameRole(f),ig=insta(f);await run('UPDATE users SET lft=1,ff_uid=?,game_role=?,instagram=? WHERE id=?',ff,r,ig,u.id);return go('/squads?saved=1');}
    if(page==='upgrade'){
     if(u.role!=='player')fail('Only player accounts can become organizers.',403);
     const org=orgName(f),ff=text(f,'ff_uid',24,4),yt=link(f,'youtube',200),ig=insta(f);
     const email=adminEmails.size?(await get('SELECT email FROM users WHERE id=?',u.id))?.email?.toLowerCase():'';
     const isAdmin=!!email&&adminEmails.has(email);
     await run("UPDATE users SET role=?,org_name=?,org_status=?,ff_uid=?,youtube=?,instagram=? WHERE id=? AND role='player'",isAdmin?'admin':'organizer',org,isAdmin?'approved':'locked',ff,yt,ig,u.id);
     await audit(u,'become organizer',u.id);return go('/organizer?saved=1');
    }
    if(page==='organizer'&&key==='request'){
     if(!isOrganizerAccount(u))fail('Set up an organizer profile first.',403);
     if(u.org_status==='approved')fail('Your organizer access is already approved.',409);
     await atomic(async()=>{
      if(f.get('withdraw')==='1'){
       const pending=await get("SELECT id FROM organizer_requests WHERE uid=? AND status='pending'",u.id);if(!pending)fail('No pending request to withdraw.',404);
       await run("UPDATE organizer_requests SET status='cancelled',decided=? WHERE id=?",now(),pending.id);
       await run("UPDATE users SET org_status='locked' WHERE id=? AND org_status='pending'",u.id);
       await audit(u,'withdraw organizer request',pending.id);return;
      }
      if(u.org_status==='revoked')fail('Revoked organizer access can only be restored by a platform admin.',403);
      if(!u.org_name)fail('Your organizer name is not set.',409);
      if(await get("SELECT 1 FROM organizer_requests WHERE uid=? AND status='pending'",u.id))fail('You already have an access request under review.',409);
      const message=text(f,'message',800,20),rid=id();
      try{await run("INSERT INTO organizer_requests(id,uid,org_name,message,status,created) VALUES(?,?,?,?,'pending',?)",rid,u.id,u.org_name,message,now());}
      catch(e){if(e.errcode===2067||e.code==='23505')fail('You already have an access request under review.',409);throw e;}
      await run("UPDATE users SET org_status='pending' WHERE id=?",u.id);
      await audit(u,'request organizer access',rid);
     });return go('/organizer?saved=1');
    }
    if(page==='tournaments'){
     const dbTx={get,all,run};
     if(!key){const tid=await atomic(()=>cups.createTournament(dbTx,{u,f,genCode,audit:(usr,a,t)=>audit(usr,a,t)}));return go(`/tournaments/${tid}?saved=1`);}
     let redirect=`/tournaments/${key}?saved=1`,purged=false;
     await atomic(async()=>{
      const t=await tournament(key);if(!t||(t.status==='Draft'&&t.owner!==u.id))fail('Tournament not found.',404);
      const ctx={t,u,f,audit};
      if(sub==='join')await cups.joinTournament(dbTx,{...ctx,openAt:open});
      else if(sub==='leave')await cups.leaveTournament(dbTx,{...ctx,openAt:open});
      else{
       own(t,u);
       if(sub==='status')await cups.changeStatus(dbTx,{...ctx,openAt:open,approved:cups.isApprovedOrganizer(u)});
       else if(sub==='edit')await cups.editDraft(dbTx,ctx);
       else if(sub==='match')await cups.createMatch(dbTx,ctx);
       else if(sub==='room')await cups.sendRoom(dbTx,ctx);
       else if(sub==='match-state')await cups.setMatchState(dbTx,ctx);
       else if(sub==='leaderboard')await cups.saveLeaderboard(dbTx,ctx);
       else if(sub==='delete-match'){await cups.deleteMatch(dbTx,ctx);purged=true;}
       else if(sub==='delete'){
        if(f.get('confirm')!=='yes')fail('Confirm deletion to permanently delete this tournament.');
        if(!['Draft','Cancelled','Completed'].includes(t.status))fail('Cancel this tournament before deleting it.',409);
        await purgeTournament(dbTx,key);await audit(u,'delete tournament',key);
        redirect='/organizer?deleted=1';purged=true;
       }
       else if(sub==='code'){let c=genCode();for(let i=0;i<4&&await get('SELECT 1 FROM tournaments WHERE code=?',c);i++)c=genCode();await run('UPDATE tournaments SET code=? WHERE id=?',c,key);await audit(u,'regenerate code',key);}
       else fail('Not found.',404);
      }
     });
     if(purged)reclaimSqliteSpace(db);
     return go(redirect);
    }
    if(page==='squads'){
     const sid=key||id();let next=`/squads/${sid}?saved=1`,purged=false;await atomic(async()=>{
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
        if(!await get('SELECT 1 FROM squads WHERE id=? AND owner=?',sid,u.id))fail('Squad not found.',404);
        await purgeSquad({run},sid);
        await audit(u,'delete squad',sid);
        next='/squads?deleted=1';purged=true;
        return;
       }
       const uid=text(f,'player',40);if(uid===u.id)fail('Cannot remove the owner.');
       if(sub==='approve'){if((await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",sid)).n>=s.capacity)fail('Squad is full.',409);await run("UPDATE members SET status='member' WHERE sid=? AND uid=? AND status='pending'",sid,uid);}
       else if(sub==='remove')await run('DELETE FROM members WHERE sid=? AND uid=?',sid,uid);
       else fail('Not found.',404);
      }
     });if(purged)reclaimSqliteSpace(db);return go(next);
    }
    if(page==='community'&&key&&sub==='delete'){
     const postRow=await get('SELECT * FROM posts WHERE id=?',key);if(!postRow)fail('Post not found.',404);
     if(postRow.uid!==u.id&&!['admin','moderator'].includes(u.role))fail('You do not have permission to delete this post.',403);
     await atomic(async()=>{await purgePost({run},key);await audit(u,'delete post',key);});
     reclaimSqliteSpace(db);return go('/community?saved=1');
    }
    if(page==='community'&&!key){await run('INSERT INTO posts(id,uid,body,created) VALUES(?,?,?,?)',id(),u.id,text(f,'body',500),now());return go('/community?saved=1');}
    if(page==='report'){const target=text(f,'target',100),[kind,ref]=target.split(':');if(target!=='platform'&&!((kind==='tournament'&&await get("SELECT 1 FROM tournaments WHERE id=? AND status<>'Draft'",ref||''))||(kind==='squad'&&await get('SELECT 1 FROM squads WHERE id=?',ref||''))||(kind==='post'&&await get('SELECT 1 FROM posts WHERE id=? AND hidden=0',ref||''))))fail('Invalid report target.');await atomic(async()=>{if(await get('SELECT 1 FROM reports WHERE uid=? AND target=?',u.id,target))fail('You already reported this item.',409);await run('INSERT INTO reports(id,uid,target,body) VALUES(?,?,?,?)',id(),u.id,target,text(f,'reason',500));});return go('/dashboard?saved=1');}
    if(page==='admin'&&key==='organizers'){
     if(u.role!=='admin')fail('Only platform admins can manage organizer access.',403);
     await atomic(async()=>{
      if(!sub){
       const targetId=text(f,'uid',40),note=text(f,'review_note',300,0);
       const target=await get("SELECT * FROM users WHERE id=? AND org_status='approved'",targetId);
       if(!target)fail('Approved organizer not found.',404);
       if(target.id===u.id)fail('You cannot revoke your own admin organizer access.',409);
       await run("UPDATE users SET org_status='revoked' WHERE id=?",target.id);
       await run("UPDATE organizer_requests SET review_note=? WHERE uid=? AND status='approved' AND decided=(SELECT max(decided) FROM organizer_requests WHERE uid=? AND status='approved')",note,target.id,target.id);
       await audit(u,`revoke organizer ${target.org_name}`,target.id);return;
      }
      const r=await get("SELECT * FROM organizer_requests WHERE id=? AND status='pending'",sub);
      if(!r)fail('Pending organizer request not found.',404);
      const decision=text(f,'decision',12),note=text(f,'review_note',300,0);
      if(decision==='approved'&&r.uid===u.id)fail('Another platform admin must approve your request.',403);
      if(!['approved','rejected'].includes(decision))fail('Choose approve or reject.');
      if(decision==='rejected'&&!note)fail('Add a short reason so the organizer knows what to fix.');
      const ts=now();
      await run('UPDATE organizer_requests SET status=?,decided=?,reviewer=?,review_note=? WHERE id=?',decision,ts,u.id,note,r.id);
      await run('UPDATE users SET org_status=? WHERE id=?',decision==='approved'?'approved':'locked',r.uid);
      await audit(u,`${decision==='approved'?'approve':'reject'} organizer ${r.org_name}`,r.uid);
     });return go('/admin?saved=1#organizer-requests');
    }
    if(page==='admin'&&key){if(!['admin','moderator'].includes(u.role))fail('Access denied.',403);await atomic(async()=>{const r=await get('SELECT * FROM reports WHERE id=? AND resolved=0',key);if(!r)fail('Report not found.',404);if(f.get('hide')==='yes'&&r.target.startsWith('post:'))await run('UPDATE posts SET hidden=1 WHERE id=?',r.target.slice(5));await run('UPDATE reports SET resolved=1 WHERE id=?',key);await audit(u,'resolve report',key);});return go('/admin?saved=1');}
    fail('Not found.',404);
   }
   if(req.method!=='GET')fail('Method not allowed.',405);
   const deletedMsg=page==='squads'&&!key?'Squad and all related reports permanently deleted. You can create a new squad whenever you are ready.':page==='organizer'?'Tournament permanently deleted along with all matches, room credentials, teams, registrations, scores and reports.':'';
   const notice=deletedMsg&&url.searchParams.has('deleted')?`<p class="notice" role="status">${ic('check')}<span>${deletedMsg}</span></p>`:url.searchParams.has('saved')?`<p class="notice" role="status">${ic('check')}<span>Changes saved successfully.</span></p>`:'';
   const show=s=>html(notice+s);
   const offset=(Math.min(1000,Math.max(1,parseInt(url.searchParams.get('p'),10)||1))-1);
   const pager=(size,rows)=>{const link=n=>{const q=new URLSearchParams(url.searchParams);q.set('p',n);return `?${esc(q.toString())}`;};return `<nav class="pager" aria-label="Pagination">${offset?`<a href="${link(offset)}">${ic('chevronLeft')}Previous</a>`:''}${rows.length===size?`<a href="${link(offset+2)}">Next${ic('chevronRight')}</a>`:''}</nav>`;};
   const dots=(n,max)=>`<span class="slots-dots" aria-hidden="true">${'<i class="on"></i>'.repeat(Math.min(n,max))}${'<i></i>'.repeat(Math.max(0,max-n))}</span>`;
  const creatorLinks=x=>(x.youtube||x.instagram)?`<p class="creator-links">${x.youtube?`<a class="btn-sm" href="${esc(x.youtube)}" rel="noreferrer noopener" target="_blank">${ic('arrow')}YouTube channel</a>`:''}${x.instagram?`<a class="btn-sm" href="https://instagram.com/${esc(x.instagram)}" rel="noreferrer noopener" target="_blank">Instagram · @${esc(x.instagram)}</a>`:''}</p>`:'';
  const profile=(name,handle)=>`<a class="person" href="/players/${esc(handle)}"><span class="avatar" style="--avatar-hue:${hueFor(handle||name)}" aria-hidden="true">${esc((name||'?').trim().slice(0,1)||'?')}</span><span>${esc(name)}</span></a>`;
  const tv=makeTournamentViews({esc,ic,form,field,area,select,date,profile,empty,creatorLinks,report});
  const orgViews=makeOrganizerViews({esc,ic,form,field,area,select,date,profile,empty});
   const posts=(n,off=0)=>all('SELECT p.*,u.name,u.handle FROM posts p JOIN users u ON u.id=p.uid WHERE hidden=0 ORDER BY p.created DESC,p.id LIMIT ? OFFSET ?',n,off);
   const post=(p,i=0)=>{const canDelete=u&&(u.id===p.uid||['admin','moderator'].includes(u.role));
    return `<article class="card post post-card" style="--avatar-hue:${hueFor(p.handle)}"><span class="post-index">FIELD NOTES / ${String(i+1).padStart(2,'0')}</span><div class="post-head">${profile(p.name,p.handle)}<span class="dot">·</span><span>${date(p.created)}</span>${canDelete?form(`/community/${esc(p.id)}/delete`,'','Delete','inline danger'):''}</div><p class="prose">${esc(p.body)}</p>${u&&u.id!==p.uid?report('post:'+p.id):''}</article>`;};
   const squadRows=(where='TRUE',params=[],off=0,limit=12)=>all(`SELECT s.*,(SELECT count(*) FROM members WHERE sid=s.id AND status='member') count FROM squads s WHERE ${where} ORDER BY count DESC,s.id LIMIT ${Number.isInteger(limit)&&limit>0&&limit<=48?limit:12} OFFSET ?`,...params,off);
   const squadCard=s=>{const pct=Math.min(100,Math.round(100*Number(s.count)/Math.max(1,Number(s.capacity)))),hue=hueFor(s.name+s.id);
    return `<article class="card squad-card mode-${esc(String(s.mode).toLowerCase())}"><div class="squad-card-top"><span class="squad-emblem" style="--avatar-hue:${hue}" aria-hidden="true">${esc(initials(s.name))}${s.recruiting&&s.count<s.capacity?'<i></i>':''}</span><span class="badge ${s.recruiting&&s.count<s.capacity?'open':'muted'}">${s.recruiting&&s.count<s.capacity?'Recruiting':'Closed'}</span></div><span class="chip">Free Fire · ${esc(s.mode)}</span><h3><a href="/squads/${esc(s.id)}">${esc(s.name)}</a></h3><p class="squad-desc">${esc(s.description)}</p><div class="squad-strength"><span>Squad strength</span><b>${s.count}<small> / ${s.capacity}</small></b></div><div class="meter"><div style="width:${pct}%"></div></div><div class="card-foot"><span>${esc(s.language)}</span><span class="slots">${dots(s.count,s.capacity)} ${s.count}/${s.capacity} members</span></div></article>`;};
   if(path==='/'){
    const [upcoming,recent,squads,leaders,news,organizers,counts]=await Promise.all([
     list("t.status IN ('Published','Registration Closed') AND starts>? AND t.private=0",[now()],0,'starts,id',3),
     list("t.status='Completed' AND t.private=0",[],0,"starts DESC,id",3),
     squadRows('TRUE',[],0,3),
     rank('players',0,3),
     posts(3),
     all("SELECT coalesce(nullif(org_name,''),name) name,handle FROM users WHERE org_status='approved' AND org_name<>'' ORDER BY created DESC,id LIMIT 6"),
     get("SELECT (SELECT count(*) FROM users) players,(SELECT count(*) FROM tournaments WHERE status<>'Draft') cups,(SELECT count(*) FROM results) results,(SELECT count(*) FROM squads) squads,(SELECT count(*) FROM tournaments WHERE status='Ongoing') live")
    ]);
    const plural=(n,one,many=one+'s')=>Number(n)===1?one:many;
    const nextMatch=upcoming[0]||null;
    const matchWhen=nextMatch?calendarParts(nextMatch.starts):null;
    const featured=upcoming[0],featuredUsage=featured?slotUsage(featured,featured.registered,featured.team_count):null;
    return show(`<section class="hero" aria-labelledby="hero-title">${picture('arena',{className:'hero-media',priority:true,position:'center'})}<div class="hero-grid" aria-hidden="true"></div><div class="hero-topline"><span><i></i>India’s independent esports circuit</span><span>Season 01 / 2026</span></div><div class="hero-inner"><p class="eyebrow"><span>Free Fire</span> · Where contenders become champions</p><h1 id="hero-title">YOUR GAME.<br><em>YOUR GLORY.</em></h1><p class="lede">More than a tournament. A proving ground for India’s boldest players—with verified lobbies, fearless squads and every victory on record.</p><div class="actions">${u?`<a class="button" href="/dashboard">Enter your arena${ic('arrow')}</a><a class="button ghost" href="/tournaments">Explore circuit</a>`:`<a class="button" href="/signup">Enter the arena${ic('arrow')}</a><a class="button ghost" href="/tournaments">Explore tournaments</a>`}</div><div class="hero-trust"><span class="trust-avatars" aria-hidden="true"><i>S</i><i>V</i><i>A</i><i>+</i></span><p><b>${fmtCount(counts.players)} ${plural(counts.players,'player')}</b> already in the arena<br><span>₹0 entry fees · Always free to compete</span></p></div></div><div class="hero-side-label" aria-hidden="true">BLAZE THE ORDINARY · 26.9124° N · 75.7873° E</div>${nextMatch?`<aside class="hero-match" aria-label="Next tournament"><div class="match-top"><span class="badge live">Next drop</span><span>Next up</span></div><div class="match-title"><span class="match-date"><b>${esc(matchWhen.day)}</b><small>${esc(matchWhen.month)}</small></span><div><p>${esc(formatChip(nextMatch))}</p><h2><a href="/tournaments/${esc(nextMatch.id)}">${esc(nextMatch.title)}</a></h2></div></div><div class="match-bottom"><span><i></i>Hosted by <b>${esc(orgDisplay(nextMatch))}</b></span><a href="/tournaments/${esc(nextMatch.id)}" aria-label="View ${esc(nextMatch.title)}">${ic('arrow')}</a></div></aside>`:`<aside class="hero-match hero-match-empty"><div class="match-top"><span class="badge open">Open circuit</span><span>New season</span></div><h2>Your first tournament starts here.</h2><a class="section-link" href="/tournaments">View the calendar${ic('arrow')}</a></aside>`}<div class="hero-scroll" aria-hidden="true"><span>Scroll to compete</span><i></i></div></section>
   <section class="stat-band" aria-label="Circuit statistics">${[['players','Registered player','Registered players','01'],['cups','Tournament hosted','Tournaments hosted','02'],['results','Verified result','Verified results','03'],['squads','Squad formed','Squads formed','04']].map(([k,one,many,index])=>`<div class="stat"><span class="stat-index">${index}</span><b>${fmtCount(counts[k])}</b><span>${plural(counts[k],one,many)}</span></div>`).join('')}<div class="circuit-signal"><i></i><span>${counts.live?`${counts.live} live now`:'All systems ready'}</span></div></section>
   <section class="home-section arena-section">
    <div class="section-head"><div><p class="eyebrow">01 / Drop into competition</p><h2>The next <em>Booyah</em><br>could be yours.</h2><p>Curated free-to-enter lobbies. Clear rules. Verified results. No pay-to-play.</p></div><a class="section-link" href="/tournaments">Explore full calendar${ic('arrow')}</a></div>
    ${featured?`<div class="arena-showcase"><article class="featured-tournament"><div class="featured-top"><span class="badge open"><i></i>Registration open</span><span>Featured tournament</span></div><div class="featured-copy"><span class="chip">${esc(formatChip(featured))} · Free entry</span><h3><a href="/tournaments/${esc(featured.id)}">${esc(featured.title)}</a></h3><p>Secure your place in the lobby. Bring your best drops, clean rotations and clutch instincts.</p></div><div class="featured-details"><div><span>Starts in</span><b><time data-cd="${featured.starts}">${date(featured.starts)}</time></b></div><div><span>Lobby status</span><b>${featuredUsage.used} / ${featuredUsage.capacity} ${esc(featuredUsage.unit)}</b></div><div><span>Hosted by</span><b>${esc(orgDisplay(featured))}</b></div></div><div class="featured-bottom"><div class="featured-meter"><span>${featuredUsage.left} ${plural(featuredUsage.left,'slot')} remaining</span><div class="meter"><div style="width:${Math.min(100,Math.round(100*featuredUsage.used/Math.max(1,featuredUsage.capacity)))}%"></div></div></div><a class="button" href="/tournaments/${esc(featured.id)}">View tournament${ic('arrow')}</a></div></article><div class="upcoming-stack">${upcoming.slice(1,3).map((t,i)=>card(t,i+1)).join('')}<a class="calendar-card" href="/tournaments"><span class="calendar-card-icon">${ic('calendar')}</span><div><b>See what’s dropping next</b><span>Filter by mode, organizer and status</span></div>${ic('arrow')}</a></div></div>`:tiles(upcoming,'Upcoming events will appear here once organizers publish them.')}
   </section>
   <section class="home-section ecosystem-section">
    <div class="section-head"><div><p class="eyebrow">02 / One connected ecosystem</p><h2>Everything you need<br>to <em>play beyond.</em></h2></div><p class="section-aside">From your first lobby to the top of the leaderboard. Every part of the grind, finally in one place.</p></div>
    <div class="bento-grid">${[['tournaments','Tournament arena','Claim your lobby','Compete in verified custom rooms, track every match and turn great games into official records.','trophy','01'],['squads','SquadLink','Build your four','Find players who match your energy, language and role—because chemistry wins games.','users','02'],['rankings','Hall of fame','Own the leaderboard','Every placement and elimination counts. Rise through transparent, audited competitive standings.','chart','03'],['community','The comms','Talk beyond the game','Share match stories, discover creators and stay close to the people who make the circuit.','message','04']].map(([kind,title,strap,desc,icon,index])=>`<a class="bento-card bento-${kind}" href="/${kind}"><div class="bento-top"><span class="bento-number">${index}</span><span class="card-icon">${ic(icon)}</span></div>${featureVisual(kind)}<div class="bento-copy"><span>${strap}</span><h3>${title}${ic('arrow')}</h3><p>${desc}</p></div></a>`).join('')}</div>
   </section>
   <section class="home-section split-section">
    <div class="podium-panel"><div class="section-head compact"><div><p class="eyebrow">03 / Hall of fame</p><h2>Legends in<br>the making.</h2></div><a class="icon-link" href="/rankings" aria-label="View full standings">${ic('arrow')}</a></div>${leaders.length?`<div class="podium" aria-label="Top three players">${[leaders[1],leaders[0],leaders[2]].map((x,pos)=>{if(!x)return '';const rankNo=[2,1,3][pos];return `<a class="podium-place place-${rankNo}" href="/players/${esc(x.handle)}"><span class="podium-avatar" style="--avatar-hue:${hueFor(x.handle)}">${esc(initials(x.name))}<i>${rankNo}</i></span><b>${esc(x.name)}</b><span>@${esc(x.handle)}</span><div class="podium-block"><strong>${fmtCount(x.score)}</strong><small>PTS</small><i aria-hidden="true"></i></div></a>`;}).join('')}</div>`:empty('The podium is waiting','Completed tournament results will crown the first circuit champions.','chart')}<a class="podium-footer" href="/rankings">View complete standings <span>${fmtCount(counts.results)} verified ${plural(counts.results,'result')}${ic('arrow')}</span></a></div>
    <div class="squad-spotlight"><div class="section-head compact"><div><p class="eyebrow">04 / SquadLink</p><h2>Don’t queue<br>with strangers.</h2></div><a class="icon-link" href="/squads" aria-label="Find a squad">${ic('arrow')}</a></div><div class="spotlight-art">${picture('squads',{className:'spotlight-media',sizes:'(max-width: 900px) 100vw, 45vw',position:'74% center'})}<span>Find your people.<br><b>Find your power.</b></span></div>${squads.length?`<div class="compact-squads">${squads.map(x=>`<a href="/squads/${esc(x.id)}"><span class="mini-emblem" style="--avatar-hue:${hueFor(x.name+x.id)}">${esc(initials(x.name))}</span><span><b>${esc(x.name)}</b><small>${esc(x.mode)} · ${esc(x.language)}</small></span><span class="squad-spots">${x.count}/${x.capacity}${ic('chevronRight')}</span></a>`).join('')}</div>`:empty('Build the first squad','Create a roster and start recruiting.','users')}</div>
   </section>
   <section class="home-section journey-section">
    <div class="section-head"><div><p class="eyebrow">05 / From lobby to legacy</p><h2>Three steps to<br><em>your first W.</em></h2></div><a class="section-link" href="/info/guidelines">Read the fair play code${ic('arrow')}</a></div>
    <ol class="journey-grid"><li><span class="journey-num">01</span><span class="journey-icon">${ic('user')}</span><h3>Create your identity</h3><p>Claim your handle, link your Free Fire UID and build a competitive profile that’s yours.</p><span class="journey-tag">60-second setup</span></li><li><span class="journey-num">02</span><span class="journey-icon">${ic('users')}</span><h3>Lock in your squad</h3><p>Queue solo or recruit the perfect roster. Pick a free tournament and secure your lobby slot.</p><span class="journey-tag">₹0 entry · Always</span></li><li><span class="journey-num">03</span><span class="journey-icon">${ic('trophy')}</span><h3>Make history count</h3><p>Get private room access, play your game and watch verified results power your ranking.</p><span class="journey-tag">Every result on record</span></li></ol>
   </section>
   <section class="home-section pulse-section"><div class="section-head"><div><p class="eyebrow">06 / The circuit pulse</p><h2>Stories from<br>the <em>drop zone.</em></h2></div><a class="section-link" href="/community">Enter the community${ic('arrow')}</a></div><div class="pulse-layout">${news.length?`<div class="pulse-posts">${news.map(post).join('')}</div>`:empty('The comms are quiet','Start the first conversation in Community.','message')}<aside class="organizer-rail"><p class="eyebrow">Trusted hosts</p><h3>Run by organizers.<br>Built for players.</h3><p>Approved hosts keep every lobby transparent, on time and fair.</p>${organizers.length?`<div class="organizer-stack">${organizers.map(x=>`<a href="/players/${esc(x.handle)}"><span class="avatar" style="--avatar-hue:${hueFor(x.handle)}">${esc(initials(x.name).slice(0,1))}</span><span><b>${esc(x.name)}</b><small>@${esc(x.handle)}</small></span>${ic('shield')}</a>`).join('')}</div>`:'<p class="muted-copy">Approved organizers will appear here.</p>'}<a class="organizer-cta" href="/organizer">Become an organizer${ic('arrow')}</a></aside></div></section>
   <section class="home-section archive-section"><div class="section-head"><div><p class="eyebrow">07 / Receipts, not rumors</p><h2>Recent <em>champions.</em></h2></div><a class="section-link" href="/tournaments?state=Completed">Explore results archive${ic('arrow')}</a></div>${tiles(recent,'Completed events will appear here.')}</section>
   <section class="callout">${picture('tournaments',{className:'callout-media',sizes:'(max-width: 1280px) 100vw, 1240px',position:'center'})}<div class="callout-grid" aria-hidden="true"></div><div class="callout-copy"><p class="eyebrow">The arena is open</p><h2>THE LOBBY IS WAITING.<br><em>MAKE IT YOURS.</em></h2><p>${u?'Your next match is closer than you think. Jump back in and make this game count.':'No entry fee. No gatekeepers. Just you, your squad and a shot at the top.'}</p><div class="actions"><a class="button" href="${u?'/dashboard':'/signup'}">${u?'Open dashboard':'Claim your free account'}${ic('arrow')}</a><a class="button ghost" href="/tournaments">Browse tournaments</a></div></div><span class="callout-stamp" aria-hidden="true">FREE TO PLAY<br>BUILT TO WIN</span></section>`);
   }
   if(page==='signup'||page==='login'){
    if(u)return go('/dashboard');const signup=page==='signup';const rolePre=signup&&url.searchParams.get('role')==='organizer'?'organizer':'player';
    return show(`<div class="auth"><aside class="auth-aside"><p class="eyebrow">BlazeZoneX arena</p><div><p class="auth-claim">One arena. Everything Free Fire.</p><ul class="ticks"><li>${ic('check')}Free tournaments with open registration</li><li>${ic('check')}Public standings and audited results</li><li>${ic('check')}Squads, profiles and community</li></ul></div><p class="auth-note">Independent community · Not affiliated with Garena</p></aside><div class="panel auth-panel">${heading('PLAYER ACCESS',signup?'Create your account':'Welcome back',signup?'Free forever — set up your profile and enter your first tournament in minutes.':'Sign in to manage your tournaments, squads and profile.')}${form('/'+page,(signup?field('name','Display name')+field('handle','Username','text','required pattern="[a-zA-Z0-9_]{3,24}"')+select('role','Account type',['player','organizer'],{player:'Player',organizer:'Organizer'},signup?rolePre:'')+`<div class="role-fields"${rolePre==='organizer'?'':' hidden'}>${orgViews.orgNameField()}${orgViews.optionalSocials(false)}<p class="card-meta">Hosting is locked until you send an access request and a platform admin approves it.</p></div>${signup&&rolePre!=='organizer'?'<noscript><p class="card-meta">Registering as an organizer? <a href="/signup?role=organizer">Use organizer signup</a> — your permanent organizer name is required.</p></noscript>':''}`+'<p class="auth-meta">Primary game · Free Fire</p>':'')+field('email','Email','email','required maxlength="254" autocomplete="email"')+field('password','Password','password',`required minlength="12" maxlength="128" autocomplete="${signup?'new-password':'current-password'}"`),signup?'Create account':'Sign in','auth-form primary')}<p class="auth-switch">${signup?'Already registered? <a href="/login">Sign in</a>':'New here? <a href="/signup">Create an account</a>'}</p></div></div>`);
   }
   if(page==='tournaments'){
    if(!key){let flash='';const codeSearch=(url.searchParams.get('code')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);if(codeSearch){const hit=await get('SELECT id FROM tournaments WHERE code=?',codeSearch);if(hit)return go('/tournaments/'+hit.id);flash=`<p class="notice warn" role="status">${ic('alert')}<span>No tournament found for code ${esc(codeSearch)} — check for typos and try again.</span></p>`;}const filters=["t.status<>'Draft'","t.private=0"],args=[];const m=url.searchParams.get('mode'),state=url.searchParams.get('state'),org=url.searchParams.get('organizer')?.slice(0,50);if(modes.includes(m)){filters.push('mode=?');args.push(m);}if(state==='Upcoming'){filters.push("t.status IN ('Published','Registration Closed') AND starts>?");args.push(now());}else if(state==='Registration open'){filters.push("t.status='Published' AND deadline>?");args.push(now());}else if(['Ongoing','Completed','Cancelled'].includes(state)){filters.push('t.status=?');args.push(state);}if(org){filters.push("(instr(lower(u.org_name),lower(?))>0 OR instr(lower(u.name),lower(?))>0 OR instr(lower(u.handle),lower(?))>0)");args.push(org,org,org);}if(url.searchParams.has('slots'))filters.push("CASE WHEN t.mode<>'Solo' AND t.entry_type='teams' THEN (SELECT count(*) FROM teams WHERE tid=t.id) ELSE (SELECT count(*) FROM registrations WHERE tid=t.id) END < t.capacity");const rows=await list(filters.join(' AND '),args,offset*12);return show(flash+heading('COMPETE / FREE FIRE','Tournament Arena','Free tournaments with open registration, live standings and audited results.','tournaments.jpg')+`<form class="code-search" method="get" action="/tournaments"><span class="code-ic">${ic('search')}</span><input name="code" maxlength="8" autocomplete="off" placeholder="Tournament code · e.g. K7M2QX" aria-label="Tournament code"><button class="btn">Find tournament</button></form><form class="panel filters" method="get">${select('mode','Mode',['All',...modes])}${select('state','Status',['All','Upcoming','Registration open','Ongoing','Completed','Cancelled'])}${field('organizer','Organizer','text',`maxlength="50" value="${esc(org||'')}"`)}<label class="check"><input type="checkbox" name="slots" ${url.searchParams.has('slots')?'checked':''}> Slots available</label><button class="btn secondary">Filter</button></form>${m||state||org||url.searchParams.has('slots')?`<p class="filter-note">Filters: ${esc([m,state,org,url.searchParams.has('slots')?'Slots available':''].filter(Boolean).join(' · '))} <a href="/tournaments">Clear</a></p>`:''}${tiles(rows,'No public events match your filters.')}${pager(12,rows)}`);}
    const [t,members,teams,teamMembers,matches,rooms,results,teamResults]=await Promise.all([
     tournament(key),
     all('SELECT u.id,u.handle,u.name FROM registrations r JOIN users u ON u.id=r.uid WHERE r.tid=? ORDER BY u.handle',key),
     all('SELECT * FROM teams WHERE tid=? ORDER BY slot',key),
     all('SELECT * FROM team_members WHERE tid=? ORDER BY created,uid',key),
     all('SELECT * FROM matches WHERE tid=? ORDER BY starts,id LIMIT 100',key),
     all('SELECT * FROM match_rooms WHERE tid=?',key),
     all('SELECT r.* FROM results r JOIN matches m ON m.id=r.mid WHERE m.tid=?',key),
     all('SELECT * FROM team_results WHERE tid=?',key)
    ]);
    const mine=!!(u&&t?.owner===u.id);
    if(!t||(t.status==='Draft'&&!mine))fail('Tournament not found.',404);
    const usage=slotUsage(t,members.length,teams.length),fmt=usage;
    const userById=new Map(members.map(p=>[p.id,p])),rosterByTeam=new Map();
    for(const tm of teamMembers){
     if(!rosterByTeam.has(tm.team_id))rosterByTeam.set(tm.team_id,[]);
     if(userById.has(tm.uid))rosterByTeam.get(tm.team_id).push({...userById.get(tm.uid),role:tm.role});
    }
    const joined=!!(u&&members.some(x=>x.id===u.id));
    const myMembership=u?teamMembers.find(m=>m.uid===u.id):null;
    const myTeam=myMembership?teams.find(x=>x.id===myMembership.team_id):null;
    const myRoster=myTeam?(rosterByTeam.get(myTeam.id)||[]):[];
    const requestedMatch=url.searchParams.get('match')||'';
    const scoredIds=new Set([...results.map(r=>r.mid),...teamResults.map(r=>r.mid)]);
    const matchId=matches.some(m=>m.id===requestedMatch)&&scoredIds.has(requestedMatch)?requestedMatch:'';
    const matchesForBoard=matches.map(m=>({...m,hasScores:scoredIds.has(m.id)}));
    const board=buildLeaderboard({tournament:t,matches:matchesForBoard,rooms,results,teamResults,teams,members:teamMembers,users:members,matchId});
    const next={Draft:'Published',Published:'Registration Closed','Registration Closed':'Ongoing',Ongoing:'Completed'}[t.status];
    const approved=cups.isApprovedOrganizer(u);
    const codeStrip=`<div class="code-strip"><div class="code-strip-main"><span class="code-symbol">${ic('shield')}</span><div><p class="eyebrow">Private circuit code</p><p class="code-value"><button type="button" class="copy-button" data-copy="${esc(t.code||'')}" aria-label="Copy tournament code">${esc(t.code||'—')}</button><span class="card-meta">Tap to copy · share with your squad${t.private?' · hidden from public listings':''}</span></p></div></div>${mine?form(`/tournaments/${key}/code`,'','Rotate code','inline'):`<span class="code-verified">${ic('check')}Verified event</span>`}</div>`;
    const joinBox=tv.joinPanel({t,u,mine,joined,usage,myMembership,myTeam,myRoster,isOpen:open(t)});
    const pct=Math.min(100,Math.round(100*usage.used/Math.max(1,usage.capacity))),when=calendarParts(t.starts);
    const stats=`<div class="stats detail-stats"><div class="stat"><b>${usage.used}<small> / ${usage.capacity}</small></b><span>${esc(usage.unit)} registered</span></div><div class="stat"><b>${members.length}<small> / ${usage.maxPlayers}</small></b><span>Players locked in</span></div><div class="stat"><b>${usage.left}</b><span>${esc(usage.unit)} remaining</span></div></div>`;
    const tournamentHero=`<section class="tournament-hero mode-${esc(String(t.mode).toLowerCase())}"><div class="tournament-hero-art" aria-hidden="true"></div><a class="back-link" href="/tournaments">${ic('chevronLeft')}Back to tournament arena</a><div class="tournament-hero-grid"><div class="tournament-hero-copy"><div class="tournament-badges"><span class="badge ${statusClass(t.status)}">${t.status==='Ongoing'?'<i></i>':''}${esc(t.status)}</span><span class="badge muted">${esc(fmt.shortLabel)}</span>${fmt.isRandom?'<span class="badge open">Open for random</span>':''}${t.private?'<span class="badge muted">Private</span>':''}</div><p class="eyebrow">Free Fire / ${esc(t.mode)} circuit</p><h1>${esc(t.title)}</h1><p class="tournament-host">Presented by <a href="/players/${esc(t.handle)}">${esc(orgDisplay(t))}${ic('arrow')}</a></p><div class="tournament-facts"><div>${ic('calendar')}<span>Match day<b><time data-cd="${t.starts}">${date(t.starts)}</time></b></span></div><div>${ic('clock')}<span>Registration<b>${t.deadline>now()?`<time data-cd="${t.deadline}" data-cd-label="closes">${date(t.deadline)}</time>`:`Closed · ${date(t.deadline)}`}</b></span></div><div>${ic('trophy')}<span>Entry fee<b>Free · ₹0</b></span></div></div></div><aside class="tournament-capacity"><div class="capacity-date"><span>${esc(when.month)}</span><b>${esc(when.day)}</b><small>IST / 2026</small></div><div class="capacity-ring" style="--capacity:${pct}"><span><b>${pct}%</b><small>lobby filled</small></span></div><p>${usage.full?'The lobby is at full capacity.':`<b>${usage.left}</b> ${esc(usage.unit)} left to claim.`}</p><a class="button${open(t)&&!usage.full?'':' secondary'}" href="#registration">${open(t)&&!usage.full?'Secure your slot':'View event details'}${ic('arrow')}</a></aside></div></section>`;
    return show(tournamentHero+codeStrip
     +`<nav class="detail-nav" aria-label="Tournament sections"><a href="#overview">Overview</a><a href="#participants">Participants</a><a href="#schedule">Match schedule</a><a href="#standings">Standings</a></nav>`
     +`<div class="detail-overview" id="overview"><article class="card event-brief"><div class="card-kicker"><span class="card-icon">${ic('grid')}</span><div><p class="eyebrow">Tournament brief</p><h2>Built for your next big play.</h2></div></div><p class="prose">${esc(t.description)}</p>${stats}<div class="lobby-meter"><div class="meter-meta"><span>Lobby capacity</span><b>${usage.used} / ${usage.capacity} ${esc(usage.unit)}</b></div><div class="meter"><div style="width:${pct}%"></div></div></div><p class="format-line">${ic(fmt.kind==='solo'?'user':'users')}<span>${esc(fmt.formatLabel)}</span></p><div class="host-by"><span class="card-meta">Official host</span><div class="host-by-line"><b>${esc(orgDisplay(t))}</b>${profile(t.organizer,t.handle)}</div></div>${creatorLinks(t)}${t.reason?`<p class="notice warn">${ic('alert')}<span>Cancellation reason: ${esc(t.reason)}</span></p>`:''}<div class="registration-box" id="registration"><p class="eyebrow">Player check-in</p>${joinBox}</div></article><aside class="card rules-card"><span class="rules-number" aria-hidden="true">RULES / 01</span><span class="card-icon">${ic('shield')}</span><p class="eyebrow">Fair play protocol</p><h2>Format &amp; arena rules</h2><p class="prose">${esc(t.rules)}</p><div class="rules-foot">${ic('check')}Host-reviewed · Audited results</div>${u&&t.status!=='Draft'?report('tournament:'+key):''}</aside></div>`
     +tv.participantsSection({t,usage,teams,rosterByTeam,members})
     +tv.scheduleSection({t,matches,rooms,results,teamResults,mine,joined})
     +tv.leaderboardSection({t,board})
     +(mine?tv.hostControls({t,fmt,usage,u,approved,canManage:approved||t.status!=='Draft',next,matches,rooms,teams,rosterByTeam,members,results,teamResults}):''));
   }
   if(page==='dashboard'||page==='organizer'||page==='admin'){
    if(!u)return go('/login');
    const dashStats=await get("SELECT (SELECT count(*) FROM registrations WHERE uid=?) joined,(SELECT count(*) FROM members WHERE uid=? AND status='member') squads,(SELECT count(*) FROM results WHERE uid=?) played,(SELECT coalesce(sum(score),0) FROM results WHERE uid=?) points",u.id,u.id,u.id,u.id);
    const joined=Number(dashStats.joined)||0,squadCount=Number(dashStats.squads)||0,played=Number(dashStats.played)||0,points=Number(dashStats.points)||0;
    const orgAccount=isOrganizerAccount(u),approvedOrg=cups.isApprovedOrganizer(u);
    const avatar=`<span class="avatar xl" style="--avatar-hue:${hueFor(u.handle)}" aria-hidden="true">${esc(initials(u.org_name||u.name))}</span>`;
    const roleChip=`<span class="badge open">${esc(u.role)}</span>${u.org_name?` <span class="badge ${approvedOrg?'open':'muted'}">${approvedOrg?'Approved host':'Host locked'}</span>`:''}`;
    const quick=pairs=>`<div class="quick-stats">${pairs.map(([label,value],i)=>`<div class="quick quick-${i+1}"><span class="quick-index">0${i+1}</span><b>${value}</b><span>${label}</span></div>`).join('')}</div>`;
    const dashActions=`<div class="dash-actions"><a class="button secondary" href="/players/${esc(u.handle)}">View public profile</a><a class="button" href="/tournaments">Find tournaments</a>${approvedOrg&&page!=='organizer'?'<a class="button" href="/organizer#new">Create tournament</a>':!orgAccount&&u.role==='player'?'<a class="button secondary" href="/organizer">Host tournaments</a>':''}${page!=='organizer'&&orgAccount?`<a class="button secondary" href="/organizer">${approvedOrg?'Organizer workspace':'Organizer access'}</a>`:''}${page!=='admin'&&['admin','moderator'].includes(u.role)?`<a class="button secondary" href="/admin">${u.role==='admin'?'Admin console':'Staff console'}</a>`:''}</div>`;
    if(page==='admin'){
     if(!['admin','moderator'].includes(u.role))fail('Access denied.',403);
     const isAdmin=u.role==='admin';
     const rows=await all('SELECT * FROM reports WHERE resolved=0 ORDER BY id LIMIT 20 OFFSET ?',offset*20);
     let stats='',orgQueue='';
     if(isAdmin){
      const [pending,approvedList,decided,pendingCount,activeCups]=await Promise.all([
       all("SELECT r.*,u.name,u.handle,u.ff_uid,u.youtube,u.instagram FROM organizer_requests r JOIN users u ON u.id=r.uid WHERE r.status='pending' ORDER BY r.created LIMIT 30"),
       all("SELECT id,name,handle,org_name FROM users WHERE org_status='approved' AND org_name<>'' ORDER BY org_name LIMIT 50"),
       all("SELECT org_name,status,decided,review_note FROM organizer_requests WHERE status IN ('approved','rejected') ORDER BY decided DESC LIMIT 10"),
       get("SELECT count(*) n FROM organizer_requests WHERE status='pending'"),
       get("SELECT count(*) n FROM tournaments WHERE status IN ('Published','Registration Closed','Ongoing')")
      ]);
      const counts=await Promise.all(['users','tournaments','registrations'].map(async t=>({label:t,value:Number((await get(`SELECT count(*) n FROM ${t}`)).n)||0})));
      stats=`<div class="stats">${counts.map(x=>`<div class="stat"><b>${x.value}</b><span>${x.label}</span></div>`).join('')}<div class="stat"><b>${Number(activeCups.n)||0}</b><span>Active tournaments</span></div><div class="stat"><b>${Number(pendingCount.n)||0}</b><span>Organizer requests</span></div></div>`;
      orgQueue=orgViews.adminQueue({pending,approved:approvedList,decided});
     }
     return show(`<section class="dash-hero admin-dash"><span class="dash-watermark" aria-hidden="true">CTRL</span><div class="dash-id">${avatar}<div><p class="eyebrow">Protected / ${isAdmin?'platform admin':'staff'}</p><h1>${isAdmin?'Admin console':'Moderation'}</h1><p class="card-meta">${esc(u.name)} ${roleChip} <span>${isAdmin?'Approve organizer hosts and review reports.':'Review reports and record your actions. Organizer approvals are admin-only.'}</span></p></div></div></section>
      ${stats}${orgQueue}
      <section><div class="section-head"><div><p class="eyebrow">Moderation</p><h2>Open reports</h2></div></div>${rows.length?`<div class="stack">${rows.map(r=>`<article class="card"><div class="card-top"><span class="chip">${esc(r.target)}</span><span class="badge danger">Open report</span></div><p class="prose">${esc(r.body)}</p>${form('/admin/'+r.id,r.target.startsWith('post:')?'<label class="check"><input type="checkbox" name="hide" value="yes"> Hide post</label>':'','Resolve report','inline primary')}</article>`).join('')}</div>`:empty('No open reports','New reports will appear here.','flag')}${pager(20,rows)}</section>
      ${isAdmin?`<section><div class="section-head"><div><p class="eyebrow">Audit log</p><h2>Recent activity</h2></div></div><div class="table-wrap"><table class="data"><thead><tr><th scope="col">Action</th><th scope="col">Target</th><th scope="col">When</th></tr></thead><tbody>${(await all('SELECT * FROM audit ORDER BY created DESC LIMIT 30')).map(a=>`<tr><td>${esc(a.action)}</td><td class="num mono-cell">${esc(a.target)}</td><td class="num">${date(a.created)}</td></tr>`).join('')||'<tr><td colspan="3">No recorded actions.</td></tr>'}</tbody></table></div></section>`:''}`);
    }
    if(page==='organizer'){
     if(!orgAccount){
      const intro=heading('HOST TOURNAMENTS','Organizer workspace','Official Solo, Duo and Squad custom lobbies — with admin-approved hosts, joined-only Room ID & password delivery and mode-specific leaderboards.','tournaments.jpg');
      return show(intro+(u.role==='player'?orgViews.upgradeIntro():`<article class="card"><p class="prose">Staff accounts manage platform approvals and moderation from the staff console.</p><a class="button secondary" href="/admin">Open console</a></article>`));
     }
     const [rows,stat]=await Promise.all([list('t.owner=?',[u.id],offset*12),get(`SELECT (SELECT count(*) FROM tournaments WHERE owner=?) total,(SELECT count(*) FROM tournaments WHERE owner=? AND status IN ('Published','Registration Closed','Ongoing')) active,(SELECT count(*) FROM tournaments WHERE owner=? AND status='Completed') done,(SELECT count(*) FROM registrations r JOIN tournaments t ON t.id=r.tid WHERE t.owner=?) signups`,u.id,u.id,u.id,u.id)]);
     if(!approvedOrg){
      const request=await get('SELECT * FROM organizer_requests WHERE uid=? ORDER BY created DESC LIMIT 1',u.id);
      const existing=Number(stat.total)?`<section><div class="section-head"><div><p class="eyebrow">Existing events</p><h2>My tournaments</h2><p>You can finish or cancel already-published events while new creation and publishing stay locked.</p></div></div>${tiles(rows,'')}${pager(12,rows)}</section>`:'';
      return show(dashActions+orgViews.accessGate({u,request})+existing);
     }
     const quota=await cups.dailyUsage({get},u.id);
     const rulesArea=`<label class="field"><span>Rules</span><textarea name="rules" required maxlength="2000">${esc(DEFAULT_RULES)}</textarea></label>`;
     const createPanel=`<section class="panel console" id="new"><div><p class="eyebrow">New event · ${quota.used}/${quota.limit} created today (IST)</p><h2>Create tournament</h2><p>Official lobby capacities: Solo 48 players · Duo 24 named teams or 48 random · Squad 12 named teams or 48 random. Drafts stay private until published.</p></div>${quota.left?form('/tournaments',field('title','Tournament title','text','required maxlength="85"')+tv.formatFields()+area('description','Description',1500)+`<div class="format-grid">${field('starts','Start (IST)','datetime-local','required')}${field('deadline','Registration deadline (IST)','datetime-local','required')}</div>`+rulesArea+`<label class="check"><input type="checkbox" name="private" value="yes"> Private tournament — hidden from listings, findable only by code</label>`,'Create draft','panel form primary'):`<p class="notice warn">${ic('clock')}<span>Daily creation limit reached (${quota.used}/${quota.limit} today, IST). New slots open after midnight IST.</span></p>`}</section>`;
     return show(`<section class="dash-hero organizer-dash"><span class="dash-watermark" aria-hidden="true">OPS</span><div class="dash-id">${avatar}<div><p class="eyebrow">Organizer command center</p><h1>${esc(u.org_name)}</h1><p class="card-meta">${esc(u.name)} · @${esc(u.handle)} ${roleChip}</p></div></div>${orgViews.readonlyOrg(u)}${dashActions}${quick([['Events created',Number(stat.total)||0],['Active now',Number(stat.active)||0],['Completed',Number(stat.done)||0],['Created today (IST)',`${quota.used}/${quota.limit}`],['Total signups',Number(stat.signups)||0]])}</section>
      ${createPanel}
      <section><div class="section-head"><div><p class="eyebrow">Workspace</p><h2>My tournaments</h2></div></div>${tiles(rows,'Create your first tournament above.')}${pager(12,rows)}</section>`);
    }
    const activeFilter="('Published','Registration Closed','Ongoing')";
    const [rows,invites,activeJoined,lobbyTeams,lobbyMatches]=await Promise.all([
     list('EXISTS (SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?)',[u.id],offset*12),
     all("SELECT m.sid,s.name FROM members m JOIN squads s ON s.id=m.sid WHERE m.uid=? AND m.status='pending' AND m.invited=1",u.id),
     all(`SELECT t.id,t.title,t.mode,t.starts,u.name organizer,u.org_name FROM tournaments t JOIN users u ON u.id=t.owner
      WHERE t.status IN ${activeFilter} AND EXISTS(SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?) ORDER BY t.starts LIMIT 6`,u.id),
     all(`SELECT m.tid,tm.name FROM team_members m JOIN teams tm ON tm.id=m.team_id WHERE m.uid=? AND EXISTS(
      SELECT 1 FROM tournaments t JOIN registrations r ON r.tid=t.id AND r.uid=m.uid WHERE t.id=m.tid AND t.status IN ${activeFilter})`,u.id),
     all(`SELECT tid,title,starts,sent,room_id,room_pass FROM (
      SELECT m.tid,m.title,m.starts,coalesce(mr.sent,0) sent,mr.room_id,mr.room_pass,
       ROW_NUMBER() OVER (PARTITION BY m.tid ORDER BY m.starts,m.id) rn
      FROM matches m LEFT JOIN match_rooms mr ON mr.mid=m.id
      WHERE coalesce(mr.status,'scheduled')<>'finished' AND EXISTS(
       SELECT 1 FROM tournaments t JOIN registrations r ON r.tid=t.id AND r.uid=? WHERE t.id=m.tid AND t.status IN ${activeFilter})
     ) upcoming WHERE rn=1`,u.id)
    ]);
    const teamByTid=new Map(lobbyTeams.map(x=>[x.tid,x.name])),matchByTid=new Map(lobbyMatches.map(x=>[x.tid,x]));
    const lobbyItems=activeJoined.map(t=>{
     const nm=matchByTid.get(t.id),sent=!!nm&&Number(nm.sent)===1;
     return {...t,teamName:teamByTid.get(t.id)||'',nextMatch:nm?{title:nm.title,starts:nm.starts,sent,room_id:sent?nm.room_id:'',room_pass:sent?nm.room_pass:''}:null};
    });
    const invitePanel=invites.length?`<section class="panel invites"><div><p class="eyebrow">Squad invites</p><h2>${invites.length} squad${invites.length===1?'':'s'} want${invites.length===1?'s':''} you</h2></div>${invites.map(i=>`<div class="row"><span class="row-lead"><a class="person" href="/squads/${esc(i.sid)}">${esc(i.name)}</a></span><span class="actions">${form(`/squads/${i.sid}/accept`,'','Accept','inline primary')}${form(`/squads/${i.sid}/leave`,'','Decline','inline')}</span></div>`).join('')}</section>`:'';
    return show(`<section class="dash-hero"><span class="dash-watermark" aria-hidden="true">HQ</span><div class="dash-id">${avatar}<div><p class="eyebrow">Player headquarters</p><h1>Welcome back, ${esc(u.name)}.</h1><p class="card-meta">@${esc(u.handle)} ${roleChip} <span>${joined} tournament${joined===1?'':'s'} joined</span></p></div></div>${dashActions}${quick([['Tournaments',joined],['Squads',squadCount],['Matches scored',played],['Career points',points]])}</section>
     ${tv.joinedLobbyPanel(lobbyItems)}
     <div class="dash-cols"><div class="dash-col">${invitePanel}<section><div class="section-head"><div><p class="eyebrow">History</p><h2>My registrations</h2></div><a class="section-link" href="/tournaments">Find more${ic('arrow')}</a></div>${tiles(rows,'Join a free tournament to begin your history.')}${pager(12,rows)}</section></div>
     <section class="panel console dash-side"><div><p class="eyebrow">Profile</p><h2>Public identity</h2><p>How you appear across the arena.</p></div>${orgViews.readonlyOrg(u)}${form('/profile',`<label class="field"><span>Display name</span><input name="name" required minlength="2" maxlength="50" value="${esc(u.name)}"></label><label class="field"><span>Introduction</span><textarea name="bio" maxlength="300">${esc(u.bio)}</textarea></label><label class="field"><span>Free Fire UID</span><input name="ff_uid" maxlength="24" value="${esc(u.ff_uid)}" placeholder="Your in-game UID"></label><label class="field"><span>Instagram (optional)</span><input name="instagram" maxlength="64" value="${esc(u.instagram)}" placeholder="insta handle"></label><label class="field"><span>YouTube channel (optional)</span><input name="youtube" type="url" maxlength="200" value="${esc(u.youtube)}" placeholder="https://youtube.com/@yourchannel"></label>`,'Save profile','panel form primary')}</section></div>`);
   }
   if(page==='players'&&key){
    const p=await get('SELECT id,name,handle,bio,created,role,ff_uid,game_role,instagram,youtube,org_name,org_status FROM users WHERE handle=?',key);
    if(!p)fail('Profile not found.',404);
    const isOrg=!!p.org_name||p.role==='organizer';
    const [rows,memberships]=await Promise.all([
     list(isOrg?"t.owner=? AND t.status<>'Draft' AND t.private=0":"t.status='Completed' AND t.private=0 AND EXISTS(SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?)",[p.id],offset*12),
     all("SELECT s.id,s.name FROM members m JOIN squads s ON s.id=m.sid WHERE m.uid=? AND m.status='member' ORDER BY s.name LIMIT 20",p.id)
    ]);
    const orgLine=p.org_name?`<p class="card-meta">${ic('lock')} Organizer name: <b>${esc(p.org_name)}</b> · Contact: ${esc(p.name)} ${p.org_status==='approved'?'<span class="badge open">Approved host</span>':''}</p>`:'';
    return show(`<section class="dash-hero"><div class="dash-id"><span class="avatar xl" style="--avatar-hue:${hueFor(p.handle)}" aria-hidden="true">${esc(initials(p.org_name||p.name))}</span><div><p class="eyebrow">Public profile</p><h1>${esc(p.org_name||p.name)}</h1><p class="card-meta">@${esc(p.handle)} <span class="badge open">${esc(p.role)}</span> <span>Free Fire · Joined ${esc(p.created.slice(0,10))}</span></p>${orgLine}</div></div></section><article class="card"><p class="prose">${esc(p.bio)||'No introduction yet.'}</p>${p.game_role||p.ff_uid?`<p class="card-meta">${p.game_role?`<span class="badge open">${esc(p.game_role)}</span> `:''}${p.ff_uid?`<span class="uid-chip">Free Fire UID · ${esc(p.ff_uid)}</span>`:''}</p>`:''}${creatorLinks(p)}<h3>Squads</h3>${memberships.length?`<ul class="chips">${memberships.map(s=>`<li><a class="person" href="/squads/${esc(s.id)}">${esc(s.name)}</a></li>`).join('')}</ul>`:'<p>No public squad memberships.</p>'}</article><section><div class="section-head"><div><p class="eyebrow">History</p><h2>${isOrg?'Events organized':'Tournaments'}</h2></div></div>${tiles(rows,'No public tournament history yet.')}${pager(12,rows)}</section>`);
   }
   if(page==='squads'){
    if(!key){const filters=['TRUE'],args=[];for(const [k,col] of [['q','name'],['language','language']]){const v=url.searchParams.get(k)?.slice(0,60);if(v){filters.push(`instr(lower(${col}),lower(?))>0`);args.push(v);}}const m=url.searchParams.get('mode');if(modes.includes(m)){filters.push('mode=?');args.push(m);}if(url.searchParams.has('recruiting'))filters.push("recruiting=1 AND (SELECT count(*) FROM members WHERE sid=s.id AND status='member')<capacity");const [agents,owned,myLftRow,rows]=await Promise.all([
      all("SELECT u.id,u.name,u.handle,u.bio,u.ff_uid,u.game_role,u.instagram FROM users u WHERE u.role='player' AND u.lft=1 AND NOT EXISTS(SELECT 1 FROM members m WHERE m.uid=u.id AND m.status='member') ORDER BY u.created DESC,u.handle LIMIT 12"),
      u?.role==='player'?all("SELECT s.id,s.name,s.recruiting,s.capacity,(SELECT count(*) FROM members m WHERE m.sid=s.id AND m.status='member') count FROM squads s WHERE s.owner=? ORDER BY s.name,s.id",u.id):Promise.resolve([]),
      u?.role==='player'?get('SELECT lft FROM users WHERE id=?',u.id):Promise.resolve(null),
      squadRows(filters.join(' AND '),args,offset*12)
     ]);
     const mySquads=owned.filter(s=>s.recruiting&&s.count<s.capacity),myLft=myLftRow?.lft||0;
     const squadConsole=u?.role!=='player'?'':owned.length?`<section class="panel console" id="my-squad"><div><p class="eyebrow">Recruitment</p><h2>Your squad</h2><p>${owned.length===1?'You already own a squad. Delete it from its settings before creating a new one.':'You already own squads. Delete your existing squads from their settings before creating a new one.'}</p></div><div>${owned.map(s=>`<div class="row"><span class="row-lead"><a class="person" href="/squads/${esc(s.id)}">${esc(s.name)}</a><span class="badge ${s.recruiting&&s.count<s.capacity?'open':'muted'}">${s.recruiting&&s.count<s.capacity?'Recruiting':'Closed'}</span></span><span class="actions"><span class="card-meta">${s.count}/${s.capacity} members</span><a class="btn-sm" href="/squads/${esc(s.id)}">Manage squad</a></span></div>`).join('')}</div></section>`:`<section class="panel console" id="create-squad"><div><p class="eyebrow">Recruitment</p><h2>Create a squad</h2><p>One squad per captain — delete your squad from its settings if you want to start a new one.</p></div>${form('/squads',field('name','Squad name')+area('description','Description',600)+field('language','Language','text','required maxlength="30"')+select('mode','Mode',modes)+field('capacity','Maximum members','number','required min="2" max="12" value="4"'),'Create squad','panel form primary')}</section>`;
     return show(heading('FIND YOUR TEAM','SquadLink','Find Free Fire teammates who play the way you do.','squads.jpg')+`<form class="panel filters">${field('q','Squad name','search',`maxlength="60" value="${esc(url.searchParams.get('q')||'')}"`)}${field('language','Language','text',`maxlength="30" value="${esc(url.searchParams.get('language')||'')}"`)}${select('mode','Mode',['All',...modes])}<label class="check"><input name="recruiting" type="checkbox" ${url.searchParams.has('recruiting')?'checked':''}> Recruiting only</label><button class="btn secondary">Search</button></form>${agents.length||u?.role==='player'?`<section><div class="section-head"><div><p class="eyebrow">Free agents</p><h2>Players looking for a team</h2><p>Open players — squad owners can recruit them in one tap.</p></div>${u?.role==='player'&&myLft?form('/lft','<input type="hidden" name="off" value="1">','Stop looking for a team','inline'):''}</div>${u?.role==='player'&&!myLft?`<details class="lft-form"><summary><span class="lft-ic">${ic('users')}</span><span>I am open to recruitment</span><span class="lft-hint">UID · role · optional Instagram</span></summary>${form('/lft',`<p class="card-meta">Show recruiters how to reach you. Your UID and in-game role are required — Instagram is optional.</p><div class="lft-fields">${field('ff_uid','Free Fire UID','text','required maxlength="24" placeholder="Your in-game UID"')}${select('game_role','My in-game role',gameRoles)}${field('instagram','Instagram (optional)','text','maxlength="64" placeholder="insta handle"')}</div>`,'Join the free agents board','panel form primary')}</details>`:''}${agents.length?`<div class="grid">${agents.map(a=>`<article class="card agent"><div class="post-head">${profile(a.name,a.handle)}</div><p class="agent-info">${a.game_role?`<span class="badge open">${esc(a.game_role)}</span>`:''}${a.ff_uid?`<span class="uid-chip">UID ${esc(a.ff_uid)}</span>`:''}${a.instagram?`<a class="ig-link" href="https://instagram.com/${esc(a.instagram)}" rel="noreferrer noopener" target="_blank">@${esc(a.instagram)}</a>`:''}</p><p class="card-meta">${esc(a.bio)||'Ready to compete.'}</p>${mySquads.length?`<div class="actions">${mySquads.map(s=>form(`/squads/${s.id}/invite`,`<input type="hidden" name="player" value="${a.id}">`,`Recruit → ${esc(s.name)}`,'inline primary')).join('')}</div>`:'<p class="card-meta">Squad owners can recruit free agents here.</p>'}</article>`).join('')}</div>`:empty('No free agents right now','Players who flip "open to recruitment" land on this board.','users')}</section>`:''}<section class="squad-directory"><div class="section-head"><div><p class="eyebrow">Open rosters</p><h2>Find your next lineup.</h2><p>Every squad has a different rhythm. Find the one that plays like you.</p></div><span class="chip">${rows.length} squad${rows.length===1?'':'s'} found</span></div>${rows.length?`<div class="grid">${rows.map(squadCard).join('')}</div>`:empty('No squads found','Try different filters or create a squad to recruit teammates.','users')}${pager(12,rows)}</section>${squadConsole}`);
    }
    const s=await get("SELECT s.*,(SELECT count(*) FROM members WHERE sid=s.id AND status='member') n FROM squads s WHERE id=?",key);if(!s)fail('Squad not found.',404);
    const mine=s.owner===u?.id,[rows,membership]=await Promise.all([
     all("SELECT u.id,u.name,u.handle,m.status,m.invited FROM members m JOIN users u ON m.uid=u.id WHERE sid=? AND (m.status='member' OR ?=1) ORDER BY u.handle LIMIT 50 OFFSET ?",key,Number(mine),offset*50),
     u?get('SELECT status FROM members WHERE sid=? AND uid=?',key,u.id):Promise.resolve(null)
    ]),n=s.n;
    const roster=rows.filter(r=>r.status==='member'),requests=mine?rows.filter(r=>r.status!=='member'):[];
    const squadHero=`<section class="squad-profile-hero"><div class="squad-hero-emblem" style="--avatar-hue:${hueFor(s.name+s.id)}" aria-hidden="true"><span>${esc(initials(s.name))}</span>${s.recruiting&&n<s.capacity?'<i></i>':''}</div><div class="squad-hero-copy"><a class="back-link" href="/squads">${ic('chevronLeft')}Back to SquadLink</a><p class="eyebrow">SquadLink / ${esc(s.mode)} roster</p><h1>${esc(s.name)}</h1><div class="squad-hero-meta"><span>${esc(s.language)}</span><span>${n}/${s.capacity} players</span><span class="badge ${s.recruiting&&n<s.capacity?'open':'muted'}">${s.recruiting&&n<s.capacity?'Recruiting now':'Roster closed'}</span></div></div><div class="squad-capacity"><b>${n}<small> / ${s.capacity}</small></b><span>Squad strength</span><div class="meter"><div style="width:${Math.min(100,Math.round(100*n/Math.max(1,s.capacity)))}%"></div></div></div></section>`;
    return show(squadHero+`<div class="squad-detail-grid"><article class="card squad-manifesto"><p class="eyebrow">Squad manifesto</p><h2>Built together.<br>Playing to win.</h2><p class="prose">${esc(s.description)}</p>${u?.role==='player'&&!mine?(membership?`<div class="actions"><span class="badge muted">Membership: ${esc(membership.status)}</span>${form(`/squads/${key}/leave`,'',membership.status==='member'?'Leave squad':'Withdraw request','inline')}</div>`:s.recruiting&&n<s.capacity?form(`/squads/${key}/request`,'','Request to join','inline primary'):''):''}${u?report('squad:'+key):''}</article><aside class="squad-protocol"><span>${ic('shield')}</span><p class="eyebrow">The squad code</p><h3>One comms channel.<br>One shared ambition.</h3><p>Good rotations start with great teammates. Respect the grind and play as one.</p></aside></div><section><div class="section-head"><div><p class="eyebrow">Active lineup</p><h2>Meet the roster</h2></div><span class="chip">${n}/${s.capacity} locked in</span></div>${roster.length?`<div class="roster-grid">${roster.map((r,i)=>`<article class="roster-card"><span class="roster-number">${String(i+1).padStart(2,'0')}</span>${profile(r.name,r.handle)}<span class="badge ${r.id===s.owner?'open':'muted'}">${r.id===s.owner?'Captain':'Player'}</span></article>`).join('')}</div>`:empty('Roster is forming','The captain is building the starting lineup.','users')}${requests.length?`<div class="request-list"><h3>Pending requests &amp; invitations</h3>${requests.map(r=>`<div class="row"><span class="row-lead">${profile(r.name,r.handle)}<span class="badge muted">${r.invited?'Invited':'Requested'}</span></span><span class="actions">${form(`/squads/${key}/approve`,`<input type="hidden" name="player" value="${r.id}">`,'Approve','inline primary')}${form(`/squads/${key}/remove`,`<input type="hidden" name="player" value="${r.id}">`,'Reject','inline danger')}</span></div>`).join('')}</div>`:''}${mine&&roster.some(r=>r.id!==s.owner)?`<div class="request-list"><h3>Manage active players</h3>${roster.filter(r=>r.id!==s.owner).map(r=>`<div class="row"><span class="row-lead">${profile(r.name,r.handle)}</span>${form(`/squads/${key}/remove`,`<input type="hidden" name="player" value="${r.id}">`,'Remove','inline danger')}</div>`).join('')}</div>`:''}${pager(50,rows)}</section>${mine?`<section class="panel console"><div><p class="eyebrow">Captain’s quarters</p><h2>Squad settings</h2></div>${form(`/squads/${key}/edit`,`<label class="field"><span>Name</span><input name="name" value="${esc(s.name)}" required maxlength="60"></label><label class="field"><span>Description</span><textarea name="description" required maxlength="600">${esc(s.description)}</textarea></label><label class="check"><input type="checkbox" name="recruiting" value="yes" ${s.recruiting?'checked':''}> Open recruitment</label>`,'Save squad')}<div class="danger-zone"><div><p class="eyebrow danger-eyebrow">Danger zone</p><h3>Disband squad</h3><p class="card-meta">Permanently deletes this squad, removes every member and cancels pending requests and invitations. Once deleted, you can create a new squad.</p></div>${form(`/squads/${key}/delete`,`<label class="check"><input type="checkbox" name="confirm" value="yes" required> I understand this permanently deletes ${esc(s.name)}</label>`,'Delete squad','form danger')}</div></section>`:''}`);
   }
   if(page==='rankings'){
    const type=url.searchParams.get('type')==='organizers'?'organizers':'players',rows=await rank(type,offset*20);
    const top=offset===0?rows.slice(0,3):[],splitTable=offset===0&&rows.length>3,tableRows=splitTable?rows.slice(3):rows;
    const podium=top.length===3?`<div class="rankings-podium" aria-label="Top three ${type}">${[top[1],top[0],top[2]].map((r,i)=>{const rankNo=[2,1,3][i];return `<a class="rank-champion rank-${rankNo}" href="/players/${esc(r.handle)}"><span class="champion-crown">${rankNo===1?ic('trophy'):`0${rankNo}`}</span><span class="champion-avatar" style="--avatar-hue:${hueFor(r.handle)}">${esc(initials(r.name))}</span><b>${esc(r.name)}</b><small>@${esc(r.handle)}</small><strong>${fmtCount(r.score)} ${type==='players'?'points':'completed'}</strong><span class="champion-base">RANK 0${rankNo}</span></a>`;}).join('')}</div>`:'';
    return show(heading('HALL OF FAME / SEASON 01',type==='players'?'The ones who<br><em>refuse to lose.</em>':'The hosts behind<br><em>every great game.</em>',type==='players'?'Official points from completed public tournaments. Every placement. Every elimination. Every point earned.':'Recognizing approved organizers whose completed tournaments keep the circuit moving.','rankings.jpg')+`<div class="ranking-toolbar"><div class="tabs"><a href="/rankings"${type==='players'?' class="on" aria-current="page"':''}>${ic('user')}Top players</a><a href="/rankings?type=organizers"${type==='organizers'?' class="on" aria-current="page"':''}>${ic('shield')}Top organizers</a></div><span class="season-chip"><i></i>Season 01 · Live standings</span></div>${podium}<section class="standings-section"><div class="section-head compact"><div><p class="eyebrow">Official circuit table</p><h2>${splitTable?'Chasing the throne':'Competitive standings'}</h2></div><span class="table-hint">Ties: ${type==='players'?'eliminations, then username':'username'}</span></div>${tableRows.length?`<div class="table-wrap ranking-table-wrap"><table class="data ranking-table"><thead><tr><th scope="col">Position</th><th scope="col">${type==='players'?'Contender':'Organizer'}</th>${type==='players'?'<th scope="col" class="num">Eliminations</th>':''}<th scope="col" class="num">${type==='players'?'Circuit points':'Events completed'}</th><th scope="col"><span class="sr-only">Profile</span></th></tr></thead><tbody>${tableRows.map((r,i)=>{const rankNo=offset*20+i+(splitTable?4:1);return `<tr><td class="num"><span class="table-rank">${String(rankNo).padStart(2,'0')}</span></td><td>${profile(r.name,r.handle)}<small class="table-handle">@${esc(r.handle)}</small></td>${type==='players'?`<td class="num">${fmtCount(r.kills)}</td>`:''}<td class="num score-cell"><b>${fmtCount(r.score)} ${type==='players'?'points':'completed'}</b></td><td class="num"><a class="row-arrow" href="/players/${esc(r.handle)}" aria-label="View ${esc(r.name)}">${ic('arrow')}</a></td></tr>`;}).join('')}</tbody></table></div>`:!top.length?empty('The leaderboard is waiting','Official standings appear after the first completed tournament.','chart'):''}${pager(20,rows)}</section>`);
   }
   if(page==='community'){
    const rows=await posts(12,offset*12),video=process.env.CROWNREIGN_VIDEO_ID;if(key)fail('Not found.',404);
    const composer=u?`<section class="community-composer"><div><span class="composer-avatar avatar" style="--avatar-hue:${hueFor(u.handle)}">${esc(initials(u.name))}</span><div><p class="eyebrow">Open comms / @${esc(u.handle)}</p><h2>What’s the play?</h2><p>Share a clutch, find a lobby or celebrate your squad.</p></div></div>${form('/community',`<label class="field"><span class="sr-only">Write a post</span><textarea name="body" required maxlength="500" placeholder="Drop your match story here…"></textarea></label><div class="composer-foot"><span>500 characters · Keep it respectful</span></div>`,'Broadcast to the arena','form primary')}</section>`:`<section class="community-join"><div>${ic('message')}<span><b>Your voice belongs in the arena.</b> Sign in to share highlights and connect with contenders.</span></div><a class="button" href="/login">Join the conversation${ic('arrow')}</a></section>`;
    return show(heading('THE COMMS / COMMUNITY','More than matches.<br><em>This is our culture.</em>','Clutch moments, squad stories, creator drops and the people who make every tournament worth playing.','community.jpg')+`<div class="community-layout"><div class="community-main">${composer}<section><div class="section-head compact"><div><p class="eyebrow">Live from the circuit</p><h2>Community feed</h2></div><span class="season-chip"><i></i>Open channel</span></div>${rows.length?`<div class="community-feed">${rows.map(post).join('')}</div>`:empty('Start the conversation','Be the first player to drop a story in the arena.','message')}${pager(12,rows)}</section></div><aside class="community-side"><article class="card creator-spotlight"><span class="spotlight-label">Creator spotlight</span><span class="card-icon">${ic('play')}</span><p class="eyebrow">On the big screen</p><h2>CrownReign<br>Gaming</h2><p>Big plays, bigger energy. Meet the creators bringing the circuit to life.</p>${/^[\w-]{11}$/.test(video||'')?`<a class="button" href="https://www.youtube.com/watch?v=${video}" rel="noreferrer noopener" target="_blank">Watch on YouTube${ic('arrow')}</a>`:'<p class="card-meta">New creator drops are coming soon.</p>'}</article><article class="community-code"><p class="eyebrow">The arena code</p><h3>Play loud.<br>Respect louder.</h3><ul class="ticks"><li>${ic('check')}Celebrate the play, not the put-down</li><li>${ic('check')}No cheats, hate or harassment</li><li>${ic('check')}Keep private room details private</li></ul><a class="section-link" href="/info/guidelines">Read full guidelines${ic('arrow')}</a></article></aside></div>`);
   }
   if(page==='info'){
    const info={
     about:{title:'About BlazeZoneX',desc:'India’s independent Free Fire community and competitive tournament network.',lead:'Built for the players who queue up with something to prove.',body:'BlazeZoneX brings free custom-room tournaments, transparent standings, squad recruitment and community conversation into one connected arena.',points:['Free entry on every published tournament','Audited match sheets and public competitive records','Approved organizers with permanent public identities','Independent and community-led — not affiliated with Garena']},
     guidelines:{title:'Community Guidelines',desc:'Play fiercely. Compete fairly. Respect every person in the lobby.',lead:'Great competition needs a standard worth protecting.',body:'Do not harass other users, impersonate organizers, cheat, team with rival entries or share private information. Emulator use, hacks and unsportsmanlike collusion have no place in the circuit.',points:['Use only the game and device setup allowed by tournament rules','Keep room credentials inside your registered roster','Celebrate the play without personal attacks or hate','Report suspicious scores or conduct to moderation']},
     privacy:{title:'Privacy Policy',desc:'Clear information about what stays private and what appears in the arena.',lead:'Your account is yours. Your competitive record is public.',body:'Email addresses are used for account sign-in and are never shown publicly. Passwords are stored as salted hashes. Your handle, profile, posts, rosters and tournament activity may be visible to other players.',points:['Never post Room IDs, passwords or personal contact details publicly','Free Fire UIDs and optional social links appear only where you choose to share them','Private tournaments stay out of public listings and are shared by code or direct link','Moderation reports are visible to authorized staff only']},
     terms:{title:'Terms of the Arena',desc:'Simple rules for an open, free and trustworthy competitive network.',lead:'Free to enter. Fair by design.',body:'Participation is free. Organizers may not collect entry fees, offer cash prizes through the platform or publish misleading event details. Players and hosts are responsible for accurate profiles, rosters and match information.',points:['One owned squad per player account','Organizer names are permanent after setup','Publishing requires platform admin approval','Fraudulent activity can lead to access revocation or removal']},
     contact:{title:'Contact & Reports',desc:'Bring a tournament, player, squad or post issue directly to moderation.',lead:'Help us keep the circuit clean.',body:'Use the moderation report form with the tournament code, player handle and a clear description of what happened. Never include room passwords or sensitive personal information in a report.',points:['Include the relevant tournament code or public handle','Describe what happened and when in IST','Attach the context moderators need inside your message','For a specific post, squad or tournament, use its on-page report form']}
    };
    if(!Object.hasOwn(info,key))fail('Not found.',404);const item=info[key];
    const links=[['about','Our story'],['guidelines','Fair play code'],['privacy','Privacy'],['terms','Terms of arena'],['contact','Contact & reports']];
    const rail=`<aside class="info-rail"><p class="eyebrow">Network directory</p><h3>The fine print,<br>without the fog.</h3><nav aria-label="Information pages">${links.map(([slug,label])=>`<a href="/info/${slug}"${slug===key?' aria-current="page"':''}>${label}${ic('arrow')}</a>`).join('')}</nav><p>BlazeZoneX is an independent gaming community and is not affiliated with Garena.</p></aside>`;
    const action=key==='contact'?(u?`<div class="contact-report">${report('platform').replace('<details class="report">','<details class="report" open>')}</div>`:'<a class="button" href="/login">Sign in to send a report'+ic('arrow')+'</a>'):'';
    return show(heading('BLAZEZONEX / NETWORK',item.title,item.desc)+`<div class="info-layout"><article class="card info-card"><p class="eyebrow">0${Object.keys(info).indexOf(key)+1} / Network standard</p><h2>${item.lead}</h2><p>${item.body}</p><ul class="ticks">${item.points.map(point=>`<li>${ic('check')}${point}</li>`).join('')}</ul>${action}<a class="section-link" href="/tournaments">Return to the arena${ic('arrow')}</a></article>${rail}</div>`);
   }
   fail('Page not found.',404);
  }catch(e){if(!e.status){console.error('Request failed:',e.message||e.code||e.name);if(e.stack)console.error(e.stack);if(/column|does not exist|42703|42P01|no such table/i.test(`${e.message||''} ${e.code||''}`))console.error('Schema mismatch hint: apply every file in supabase/migrations/ to the connected database (see docs/SUPABASE.md).');}await html(`<div class="narrow"><div class="panel alert-card"><span class="alert-icon">${ic('alert')}</span><p class="eyebrow danger-eyebrow">Error ${e.status||500}</p><h1>Something needs your attention</h1><p class="lede">${esc(e.status?e.message:'An unexpected error occurred. Try again shortly.')}</p><a class="button secondary" href="/">Back to home</a></div></div>`,e.status||500);}
 });
 return {server,db};
}
function configuredApp(){
 const onVercel=process.env.VERCEL==='1';
 const origin=process.env.APP_ORIGIN||'';
 const pool=process.env.DATABASE_URL?deploymentPool(process.env.DATABASE_URL,process.env.DATABASE_CA_CERT):undefined;
 if(pool&&onVercel&&(!origin.startsWith('https://')||new URL(origin).origin!==origin))throw new Error('Set APP_ORIGIN to the exact deployment HTTPS origin.');
 return createApp(onVercel?':memory:':(process.env.DB_PATH||'blazezonex.sqlite'),origin,{pool,readOnly:onVercel&&!pool,adminEmail:process.env.ADMIN_EMAIL||''});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const {server}=configuredApp();server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('BlazeZoneX ready'));}

let deploymentServer;
export default function handler(req,res){
 deploymentServer??=configuredApp().server;
 deploymentServer.emit('request',req,res);
}
