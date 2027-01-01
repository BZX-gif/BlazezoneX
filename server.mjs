import {deploymentPool,makeDatabase} from './database.mjs';
import {createFreeFireService,createFreeFireImageService,FreeFireApiError} from './lib/freefire-api.mjs';
import {createBasicProfileService,fetchAvatarImage,validateFreeFireUid,BasicProfileError,BASIC_PROFILE_HTTP_STATUS,BASIC_PROFILE_USER_MESSAGES,BASIC_PROFILE_PROVIDER,BASIC_PROFILE_ATTRIBUTION} from './lib/freefirejornal-profile.mjs';
import {basicProfilePage} from './lib/basic-profile-views.mjs';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {gzip as gzipCb,brotliCompress as brotliCb,constants as zlibConstants} from 'node:zlib';
import {loadAssets} from './lib/media.mjs';
import {fail,text,num,time,mode,link,insta,gameRole,orgName,handle as cleanHandle,GAME_ROLES as gameRoles,MODES as modes} from './lib/validate.mjs';
import {buildLeaderboard,isRegistrationOpen,isTournamentVisible,registrationStart,slotUsage,tournamentMapName,tournamentMatchMaps} from './lib/competition.mjs';
import {migrateSqlite} from './lib/sqlite-migrate.mjs';
import {purgeTournament,purgePost,purgeSquad,reclaimSqliteSpace} from './lib/purge.mjs';
import {makeTournamentViews,orgDisplay,formatChip,DEFAULT_RULES,buildSlotBoard} from './lib/tournament-views.mjs';
import {makeAdminViews} from './lib/admin-views.mjs';
import {adminCommand,banUser,unbanUser} from './lib/moderation.mjs';
import {makeOrganizerViews} from './lib/organizer-views.mjs';
import * as cups from './lib/tournament-service.mjs';
import {calendarFile,cleanQuery,downloadName,parseSheetImport,rankingsCsv,rosterCsv,sheetTemplate,standingsCsv} from './lib/toolkit.mjs';
import {makeToolkitViews} from './lib/toolkit-views.mjs';
import {hasOrganizerAccess,hasPlayerAccess,hasStaffAccess,playerRoleSql} from './lib/access.mjs';
import {arenaHostMarkup,arenaHostStickers,HOST_POLL,pollResultLine} from './lib/arena-hosts.mjs';
import {BAN_ENFORCER,banLineFor,ANNOUNCEMENT_KEEP} from './lib/ban-enforcer.mjs';
const derive=promisify(scrypt),gzipAsync=promisify(gzipCb),brotliAsync=promisify(brotliCb), now=Date.now, id=randomUUID;
const esc=(s='')=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uidLink=(uid,label='UID')=>{
 const value=String(uid);
 if(!/^[0-9]{1,20}$/.test(value))return `<span class="uid-chip">${esc(label)} ${esc(value)}</span>`;
 return `<a class="uid-chip uid-link" href="/intelligence?uid=${value}" aria-label="Open Player Intelligence for ${esc(label)} ${value}">${esc(label)} ${value}</a>`;
};
const hash=s=>createHash('sha256').update(s).digest('hex');
const dtf=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const date=n=>dtf.format(n)+' IST';
const dayDtf=new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',timeZone:'Asia/Kolkata'});
const calendarParts=n=>{const parts=Object.fromEntries(dayDtf.formatToParts(Number(n)).map(x=>[x.type,x.value]));return {day:parts.day||'—',month:(parts.month||'').toUpperCase()};};
const fmtCount=n=>Number(n||0).toLocaleString('en-IN');
const safeNext=(value,fallback='')=>{const v=String(value||'');return v.startsWith('/')&&!v.startsWith('//')&&!/[\r\n\\]/.test(v)&&v.length<=400&&!/^\/(?:logout|api)(?:\/|$)/.test(v)?v:fallback;};
const hueFor=value=>{let h=0;for(const c of String(value||'bzx'))h=(h*31+c.charCodeAt(0))%360;return h;};
const initials=name=>String(name||'BX').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()||'BX';
const codeAlphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const genCode=()=>Array.from({length:6},()=>codeAlphabet[Math.floor(Math.random()*codeAlphabet.length)]).join('');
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
 shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
 bookmark:'<path d="M6 3h12v18l-6-4-6 4V3Z"/>',
 bookmarkFilled:'<path d="M6 3h12v18l-6-4-6 4V3Z" fill="currentColor"/>',
 download:'<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
 trash:'<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
 share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/>',
 link:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 compare:'<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>'
};
const ic=(name,cls='')=>`<svg class="ic${cls?' '+cls:''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||''}</svg>`;
const options=(values,labels={},selected='')=>values.map(v=>`<option value="${esc(v)}"${v===selected?' selected':''}>${esc(labels[v]||v)}</option>`).join('');
const field=(name,label,type='text',attrs='required maxlength="120"')=>type==='password'
 ? `<div class="field"><label for="${name}">${label}</label><span class="pw"><input id="${name}" name="${name}" type="password" ${attrs}><button type="button" class="pw-toggle" data-pw="${name}" aria-pressed="false" aria-label="Show password">Show</button></span></div>`
 : `<label class="field"><span>${label}</span><input name="${name}" type="${type}" ${attrs}></label>`;
const area=(name,label,max)=>`<label class="field"><span>${label}</span><textarea name="${name}" required maxlength="${max}"></textarea></label>`;
const select=(name,label,values,labels,selected)=>`<label class="field"><span>${label}</span><select name="${name}">${options(values,labels,selected)}</select></label>`;
const form=(action,body,label,cls='panel form',attrs='')=>{const inline=cls.split(' ').includes('inline'),primary=cls.includes(' primary'),danger=cls.includes(' danger');const b=inline?`btn-sm${primary?' primary':''}${danger?' danger':''}`:primary?'btn':danger?'btn danger':'btn secondary';return `<form class="${cls}" method="post" action="${action}" ${attrs}>${body}<button class="${b}">${label}</button></form>`;};
const empty=(title,body,icon='home')=>`<div class="empty"><span class="empty-icon">${ic(icon)}</span><h3>${title}</h3><p>${body}</p></div>`;
// Admin console chrome (code rain, terminal, account table) is stateless view code.
const adminViews=makeAdminViews({ic,date,empty});
const JUMBO_INDEX={arena:'00',tournaments:'01',squads:'02',rankings:'03',community:'04'};
const heading=(tag,title,desc,img)=>{
 if(!img)return `<div class="heading"><span class="heading-code" aria-hidden="true">BZX // OFFICIAL NETWORK</span><p class="eyebrow">${tag}</p><h1>${title}</h1>${desc?`<p class="lede">${desc}</p>`:''}</div>`;
 const base=String(img).replace(/\.jpg$/,''),index=JUMBO_INDEX[base]||'01';
 return `<div class="page-jumbo jumbo-${esc(base)}" data-theme="${esc(base)}">${picture(base,{className:'jumbo-media',priority:true,position:'center'})}<div class="jumbo-grid" aria-hidden="true"></div><div class="page-jumbo-inner"><div class="jumbo-kicker"><p class="eyebrow">${tag}</p><span class="jumbo-index">${index} / BLAZEZONEX</span></div><h1>${title}</h1>${desc?`<p class="lede">${desc}</p>`:''}<div class="jumbo-meta"><span><i></i>Official circuit</span><span>Free Fire</span><span>India · IST</span></div></div></div>`;
};
const nav=[['/','Home','home'],['/tournaments','Tournaments','trophy'],['/squads','Squads','users'],['/rankings','Rankings','chart'],['/intelligence','Intelligence','search'],['/community','Community','message']];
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
  home:['BlazeZoneX · Free Fire Tournaments, Squads & Rankings','Find teammates, enter Solo, Duo or Squad tournaments and climb the rankings in India’s independent Free Fire circuit.'],
  tournaments:['Tournaments · BlazeZoneX','Browse Free Fire tournaments with open registration, live standings and audited results.'],
  squads:['Squads · BlazeZoneX','Find Free Fire teammates who play the way you do. Squad recruitment on BlazeZoneX.'],
  intelligence:['Player Intelligence · BlazeZoneX','Search Indian-server Free Fire player profiles by UID.'],
  'basic-profile':['Basic Player Profile · BlazeZoneX','Look up basic Free Fire player details by UID.'],
  rankings:['Rankings · BlazeZoneX','Competitive Free Fire standings: top players and organizers, calculated from completed tournaments.'],
  community:['Community · BlazeZoneX','Tournament highlights, squad talk and the Free Fire community beyond the match.'],
  dashboard:['Dashboard · BlazeZoneX','Your personal workspace on BlazeZoneX.'],
  organizer:['Organizer workspace · BlazeZoneX','Create and manage free Fire tournaments.'],
  admin:['Moderation · BlazeZoneX','Staff console.'],
  login:['Sign in · BlazeZoneX','Sign in to manage your tournaments, squads and profile.'],
  signup:['Create account · BlazeZoneX','Free forever — set up your profile and enter your first tournament in minutes.'],
  players:['Player profile · BlazeZoneX','Public Free Fire profile on BlazeZoneX.'],
  info:['Info · BlazeZoneX','Platform information, guidelines and policies.'],
  search:['Network search · BlazeZoneX','Search public Free Fire tournaments, squads, players, approved organizers and network guides.']
 };
 return map[seg]||map.home;
};
const logo=(place='nav')=>{
 const uid=`bzx-${place}`;
 return `<a class="brand" href="/" aria-label="BLAZEZONEX home"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 64 64" fill="none"><defs><linearGradient id="${uid}-a" x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse"><stop stop-color="#b084ff"/><stop offset=".52" stop-color="#725dff"/><stop offset="1" stop-color="#35d7ff"/></linearGradient><linearGradient id="${uid}-b" x1="52" y1="12" x2="12" y2="52" gradientUnits="userSpaceOnUse"><stop stop-color="#ff8a68"/><stop offset=".48" stop-color="#c8ff4d"/><stop offset="1" stop-color="#35d7ff"/></linearGradient><linearGradient id="${uid}-f" x1="8" y1="8" x2="58" y2="58" gradientUnits="userSpaceOnUse"><stop stop-color="#a678ff"/><stop offset=".48" stop-color="#35d7ff"/><stop offset="1" stop-color="#c8ff4d"/></linearGradient></defs><path d="M18 3h28l15 15v28L46 61H18L3 46V18Z" fill="#0a0e1d" stroke="url(#${uid}-f)" stroke-width="1.6"/><path d="M15 15h12l22 34H37Z" fill="url(#${uid}-a)"/><path d="M49 15H37L15 49h12Z" fill="url(#${uid}-b)"/><path d="m32 24 8 8-8 8-8-8Z" fill="#090d1b"/><path d="m32 28 4.5 4-4.5 4-4.5-4Z" fill="#f6f8ff"/></svg></span><span class="brand-copy"><span class="brand-text">BLAZEZONE<b>X</b></span><span class="brand-sub" aria-hidden="true">Esports network</span></span></a>`;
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
// Signed-in players get a dismissible "install the app" card. It stays hidden
// until public/app.js decides to show it (not installed, not snoozed).
function appInstallCard(){
 return `<aside class="app-install" data-app-install hidden aria-labelledby="app-install-title"><img src="/icons/icon-192.png?v=${version('icons/icon-192.png')}" width="48" height="48" alt=""><div><p class="eyebrow">Get the app</p><h2 id="app-install-title">Take BlazeZoneX everywhere</h2><p>Add it to your home screen for one-tap access to your dashboard, joined lobbies and squads.</p><p data-install-hint>Open your browser menu and choose “Install app” or “Add to Home Screen”.</p><p class="app-install-ios" data-install-ios hidden>On iPhone: tap Share, then “Add to Home Screen”.</p></div><div class="app-install-actions"><button type="button" class="button" data-install-go hidden>Install app</button><button type="button" class="button ghost" data-install-later>Not now</button></div></aside>`;
}

function layout(path,u,body,{baseUrl,metaTitle='',metaDesc='',metaImage='',metaAlt='',metaType='website',metaImageWidth=1200,metaImageHeight=630}){
 const shareImage=esc(metaImage?`${baseUrl}${metaImage}`:`${baseUrl}/blazezonex-share.jpg?v=${version('blazezonex-share.jpg')}`);
 const shareAlt=metaAlt||'BlazeZoneX — Feel the fire. Own the zone. Three esports players stand in front of a glowing violet and cyan X.';
 const current=href=>path===href||(href!=='/'&&path.startsWith(href+'/'));
 const [pageTitle,pageDesc]=pageMeta(path),rawTheme=path.split('/').filter(Boolean)[0]||'home';
 const title=metaTitle||pageTitle,desc=metaDesc||pageDesc;
 const theme=['home','tournaments','events','squads','rankings','community','dashboard','organizer','admin','login','signup','players','info','search','intelligence','basic-profile'].includes(rawTheme)?rawTheme:'home';
 return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#070914">
<meta name="color-scheme" content="dark">
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="${esc(metaType)}">
<meta property="og:site_name" content="BlazeZoneX">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(baseUrl+path)}">
<meta property="og:image" content="${shareImage}">${baseUrl.startsWith('https:')?`
<meta property="og:image:secure_url" content="${shareImage}">`:''}
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="${Number(metaImageWidth)||1200}">
<meta property="og:image:height" content="${Number(metaImageHeight)||630}">
<meta property="og:image:alt" content="${esc(shareAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${shareImage}">
<meta name="twitter:image:alt" content="${esc(shareAlt)}">
<title>${esc(title)}</title>
<link rel="icon" href="/favicon.svg?v=${version('favicon.svg')}" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest?v=${version('manifest.webmanifest')}">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png?v=${version('icons/apple-touch-icon.png')}">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="BlazeZoneX">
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
  <div class="header-tools"><a class="header-tool search-trigger${path==='/search'?' current':''}" href="/search" data-search-open>${ic('search')}<span>Search</span><kbd aria-hidden="true">⌘K</kbd></a></div>
  <div class="account">${u?`<a class="account-link" href="/dashboard"><span class="account-avatar" style="--avatar-hue:${hueFor(u.handle)}">${esc(initials(u.name).slice(0,1))}</span><span>Dashboard</span></a>${form('/logout','','Sign out','inline')}`:`<a class="account-link" href="/login">Sign in</a><a class="button nav-join" href="/signup"><span class="nav-join-full">Join the arena</span><span class="nav-join-short">Join</span>${ic('arrow')}</a>`}</div>
  <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="Toggle navigation menu"><span></span><span></span><span></span></button>
 </div>
</header>
<dialog class="search-dialog" id="search-dialog" aria-labelledby="search-dialog-title"><div class="search-dialog-head"><div><p class="eyebrow">Network command</p><h2 id="search-dialog-title">Search BlazeZoneX</h2></div><button type="button" class="icon-button" data-search-close aria-label="Close search">${ic('close')}</button></div><form action="/search" method="get" role="search" data-dialog-search><span>${ic('search')}</span><label class="sr-only" for="command-q">Search tournaments, squads, players and guides</label><input id="command-q" name="q" type="search" minlength="2" maxlength="60" required placeholder="Tournament, squad, @handle or guide…" autocomplete="off"><button class="btn">Go</button></form><div class="instant-results" data-search-results aria-live="polite"><p class="search-hint">Type at least two characters for instant results, or jump to a tool:</p><div class="command-shortcuts"><a href="/tournaments?state=Registration+open&amp;slots=1">${ic('trophy')}Open lobbies</a><a href="/squads?recruiting=1">${ic('users')}Recruiting squads</a><a href="/rankings">${ic('chart')}Compare rankings</a><a href="/info/contact">${ic('flag')}Report an issue</a></div></div><p class="search-dialog-foot"><kbd>Esc</kbd> close <span>·</span> <kbd>Enter</kbd> full search <span>·</span> Private events stay private</p></dialog>
<main id="content" tabindex="-1">${body}</main>
<footer class="site-footer">
 <div class="footer-inner">
  <div class="footer-col footer-brand">${logo('footer')}<p>India’s independent competitive gaming network. Built for fearless players, verified organizers and the squads behind every Booyah.</p><span class="network-status"><i></i>Circuit online · Season 01</span></div>
  <nav class="footer-col" aria-label="Explore"><h2>Explore</h2>${[['/search','Network search'],['/tournaments','Tournament arena'],['/squads','SquadLink'],['/rankings','Hall of fame'],['/intelligence','Player intelligence'],['/basic-profile','Basic player profile'],['/community','Community feed']].map(([h,l])=>`<a href="${h}">${l}</a>`).join('')}</nav>
  <nav class="footer-col" aria-label="Compete"><h2>Compete</h2><a href="/signup">Create free account</a><a href="/organizer">Host a tournament</a><a href="/dashboard">Player dashboard</a><a href="/info/contact">Report an issue</a></nav>
  <nav class="footer-col" aria-label="Company"><h2>Network</h2>${[['about','Our story'],['toolkit','Competitor Toolkit'],['guidelines','Fair play code'],['privacy','Privacy'],['terms','Terms of arena']].map(([p,l])=>`<a href="/info/${p}">${l}</a>`).join('')}</nav>
 </div>
 ${arenaHostStickers({esc,version,path})}
 <div class="footer-wordmark" aria-hidden="true">BLAZEZONE<span>X</span></div>
 <div class="footer-base"><span>© ${new Date().getFullYear()} BlazeZoneX · Made for India’s boldest</span><span>Independent gaming community · Not affiliated with Garena</span></div>
</footer>
${u&&!path.startsWith('/admin')?appInstallCard():''}
${arenaHostMarkup({path,userName:u?u.name:'',esc,version})}
</body>
</html>`;
}
// Only explicit false-like values disable maintenance via the environment.
// Unset, empty or unrecognized values keep the safe ON default.
export function parseMaintenanceFlag(value) {
 if (value === undefined || value === null) return true;
 if (typeof value === 'boolean') return value;
 return !['0', 'false', 'no', 'off'].includes(String(value).trim().toLowerCase());
}
// Separate Basic Profile feature flag: enabled by default, and independent of
// the advanced Player Intelligence maintenance gate above. Only an explicit
// false-like value (or boolean false) disables it.
export function parseBasicProfileFlag(value) {
 if (value === undefined || value === null) return true;
 if (typeof value === 'boolean') return value;
 return !['0', 'false', 'no', 'off'].includes(String(value).trim().toLowerCase());
}
export function createApp(file=':memory:', origin='', {readOnly=false,pool,adminEmail=process.env.ADMIN_EMAIL||'',anonTtl=5000,freeFireFetch=fetch,requestTimeoutMs=Number(process.env.REQUEST_TIMEOUT_MS)||15000,intelligenceMaintenance=false,basicProfileFetch=fetch,basicProfileEnabled=true,basicProfileTimeoutMs=100000,basicProfilePollIntervalMs,basicProfilePollMaxWaitMs}={}){
 const requestTimeout=Number.isFinite(Number(requestTimeoutMs))&&Number(requestTimeoutMs)>0?Number(requestTimeoutMs):15000;
 // Use a trusted public origin for cached share previews and calendar links, never the request Host.
 const baseUrl=origin?new URL(origin).origin:'https://blazezonex.vercel.app';
 const adminEmails=new Set(String(adminEmail).split(',').map(e=>e.trim().toLowerCase()).filter(Boolean));
 const db=pool?null:new DatabaseSync(file);if(db)migrateSqlite(db,SCHEMA,genCode);
 const {get,all,run,atomic}=makeDatabase(db,pool);
 const audit=(u,action,target)=>run('INSERT INTO audit VALUES(?,?,?,?,?)',id(),u.id,action,target,now());
 /* ══ TEMP-GUILD-LOCK · temporary guild limits (delete this block to go back to normal) ══
    1) TEMP_USER_CAP          — signup stops once this many accounts exist (0 = unlimited).
    2) TEMP_ORGANIZERS_ADMIN_ONLY — the "become an organizer" flow stays admin-only.
    Every other code path below is marked with a TEMP-GUILD-LOCK comment. ═══════════════ */
 const TEMP_USER_CAP=60;
 const TEMP_ORGANIZERS_ADMIN_ONLY=true;
 const tempIsAdmin=u=>!!u&&u.role==='admin';
 const tempCap=async()=>{
  const claimed=Number((await get('SELECT count(*) n FROM users')).n)||0,cap=TEMP_USER_CAP;
  const left=Math.max(0,cap-claimed);
  return {claimed,cap,left,pct:cap?Math.min(100,Math.round(100*claimed/cap)):0,full:cap>0&&claimed>=cap};
 };
 const tempCapBar=s=>`<div class="guild-cap${s.full?' full':''}"><div class="meter-meta"><span>Founding member spots</span><b>${s.full?'0 left':s.left+' left'} / ${s.cap}</b></div><div class="meter" role="img" aria-label="${s.claimed} of ${s.cap} spots claimed"><div style="width:${s.pct}%"></div></div><p class="guild-cap-note">${s.full?`All ${s.cap} spots are claimed — new signups are paused for now.`:`${s.claimed} of ${s.cap} claimed · ${s.left} ${s.left===1?'spot':'spots'} remaining`}</p></div>`;
 /* ══ end TEMP-GUILD-LOCK ══ */
 const own=(item,u)=>{if(!item)fail('Not found.',404);if(item.owner!==u.id)fail('You do not have permission to manage this item.',403);};
 const open=t=>isRegistrationOpen(t,now());
 const visibleAt=t=>isTournamentVisible(t,now());
 const tournament=(tid)=>get('SELECT t.*,u.name organizer,u.org_name,u.org_status,u.handle,u.youtube,u.instagram,u.ff_uid,(SELECT count(*) FROM registrations WHERE tid=t.id) registered,(SELECT count(*) FROM teams WHERE tid=t.id) team_count FROM tournaments t JOIN users u ON u.id=t.owner WHERE t.id=?',tid);
 // Occupancy of every lobby slot for ONE tournament — used by the admin slot sheet.
 const slotSheet=async tid=>{
  const t=await tournament(tid);
  if(!t)return null;
  const [members,teams,teamMembers]=await Promise.all([
   all('SELECT u.id,u.handle,u.name,r.slot FROM registrations r JOIN users u ON u.id=r.uid WHERE r.tid=? ORDER BY u.handle',tid),
   all('SELECT * FROM teams WHERE tid=? ORDER BY slot',tid),
   all('SELECT * FROM team_members WHERE tid=? ORDER BY created,uid',tid)
  ]);
  const usage=slotUsage(t,members.length,teams.length);
  const userById=new Map(members.map(p=>[p.id,p]));
  const rosterByTeam=new Map();
  for(const tm of teamMembers){
   if(!rosterByTeam.has(tm.team_id))rosterByTeam.set(tm.team_id,[]);
   if(userById.has(tm.uid))rosterByTeam.get(tm.team_id).push({...userById.get(tm.uid),role:tm.role});
  }
  return {t,usage,members,teams,slots:buildSlotBoard({usage,teams,rosterByTeam,members})};
 };
 const statusClass=s=>s==='Published'?'open':s==='Ongoing'?'live':s==='Cancelled'?'danger':s==='Completed'?'complete':'muted';
 /* Listing card action: players book a slot from the card itself. An open,
    non-full lobby gets a primary Join button to the registration form on the
    tournament page (signed-out visitors go to sign-in first and land back on
    that form); joined players and the host get their own shortcuts, and every
    other state links to the details/results instead of a dead-end Join. */
 const card=(t,i=0,opts={})=>{const o=opts&&!Array.isArray(opts)?opts:{},viewer=o.viewer||null,joinedIds=o.joinedIds instanceof Set?o.joinedIds:null;
  const usage=slotUsage(t,t.registered,t.team_count),pct=Math.min(100,Math.round(100*usage.used/Math.max(1,usage.capacity))),when=calendarParts(t.starts),modeName=String(t.mode||'Solo').toLowerCase();
  const mine=!!(viewer&&t.owner&&t.owner===viewer.id),joined=!mine&&(joinedIds?joinedIds.has(t.id):o.joined===true),canJoin=open(t)&&!usage.full&&(!viewer||hasPlayerAccess(viewer));
  const joinHref=viewer?`/tournaments/${esc(t.id)}#registration`:`/login?next=${encodeURIComponent(`/tournaments/${t.id}#registration`)}`;
  const action=mine?`<span class="badge open">Your tournament</span><a class="btn-sm" href="/tournaments/${esc(t.id)}#host-controls" aria-label="Manage ${esc(t.title)} tournament">Manage tournament${ic('arrow')}</a>`
   :joined?`<span class="badge open">You're in</span><a class="btn-sm" href="/tournaments/${esc(t.id)}#registration" aria-label="Open your entry for ${esc(t.title)}">Open tournament${ic('arrow')}</a>`
   :canJoin?`<a class="btn-sm primary card-join-btn" href="${joinHref}" aria-label="Join ${esc(t.title)} — book your slot, ${usage.left} ${esc(usage.unit)} left">Join tournament${ic('arrow')}</a>`
   :`<a class="btn-sm card-join-btn" href="/tournaments/${esc(t.id)}" aria-label="${t.status==='Completed'?'View results for':'View details for'} ${esc(t.title)}">${t.status==='Completed'?'View results':'View details'}${ic('arrow')}</a>`;
  return `<article class="card tournament-card mode-${esc(modeName)}" style="--card-order:${i}"><div class="card-top"><span class="chip mode-chip">${ic(t.mode==='Solo'?'user':'users')}${esc(formatChip(t))}</span> <span class="badge ${open(t)?(usage.full?'muted':'open'):statusClass(t.status)}">${open(t)?(usage.full?'Full':'Registration open'):t.status==='Published'&&!visibleAt(t)?`Registration opens ${date(registrationStart(t))}`:t.status==='Published'?'Registration closed':esc(t.status)}</span></div><div class="card-event"><span class="card-date" aria-hidden="true"><b>${esc(when.day)}</b><small>${esc(when.month)}</small></span><div class="card-event-title"><span class="card-serial">ARENA / ${String(i+1).padStart(2,'0')}</span><h3><a href="/tournaments/${esc(t.id)}">${esc(t.title)}</a></h3></div></div><p class="card-meta">By <b>${esc(orgDisplay(t))}</b></p><p class="card-schedule">${ic('clock')}${t.status!=='Completed'&&t.status!=='Cancelled'&&t.starts>now()?`<time data-cd="${t.starts}" data-cd-label="matches start">${date(t.starts)}</time>`:`<span>${date(t.starts)}</span>`}</p><div class="lobby-meter"><div class="meter-meta"><span>Lobby fill</span><span class="meter-value" role="img" aria-label="${pct}% filled">${pct}%</span></div><div class="meter" role="presentation"><div style="width:${pct}%"></div></div></div><div class="card-join">${action}</div><div class="card-foot"><span>${usage.used} / ${usage.capacity} ${esc(usage.unit)}</span><span class="slots">${usage.left} left${ic('arrow')}</span></div></article>`;};
 const list=(where,params=[],offset=0,order='starts,id',limit=12)=>all(`SELECT t.*,u.name organizer,u.org_name,u.handle,(SELECT count(*) FROM registrations WHERE tid=t.id) registered,(SELECT count(*) FROM teams WHERE tid=t.id) team_count FROM tournaments t JOIN users u ON t.owner=u.id WHERE ${where} ORDER BY ${order} LIMIT ${Number.isInteger(limit)&&limit>0&&limit<=48?limit:12} OFFSET ?`,...params,offset);
 const rank=(type,offset=0,limit=20,format='')=>{
  const lim=Number.isInteger(limit)&&limit>0&&limit<=50?limit:20,modeSql=modes.includes(format)?' AND t.mode=?':'',modeArgs=modeSql?[format]:[];
  return type==='organizers'
   ?all(`SELECT coalesce(nullif(u.org_name,''),u.name) name,u.handle,count(*) score FROM tournaments t JOIN users u ON u.id=t.owner WHERE status='Completed' AND t.private=0${modeSql} GROUP BY u.id ORDER BY score DESC,u.handle LIMIT ${lim} OFFSET ?`,...modeArgs,offset)
   :all(`SELECT u.name,u.handle,sum(r.score) score,sum(r.kills) kills,count(r.mid) played FROM results r JOIN users u ON u.id=r.uid JOIN matches m ON m.id=r.mid JOIN tournaments t ON t.id=m.tid WHERE t.status='Completed' AND t.private=0${modeSql} GROUP BY u.id ORDER BY score DESC,kills DESC,u.handle LIMIT ${lim} OFFSET ?`,...modeArgs,offset);
 };
 // Announce the listing so its h3 event cards sit under an h2, never directly under the page h1.
 const tiles=(rows,msg,opts={})=>`<h2 class="sr-only">Tournament listings</h2>`+(rows.length?`<div class="grid">${rows.map((t,i)=>card(t,i,opts)).join('')}</div>`:empty('No tournaments yet',msg,'trophy'));
 const report=target=>`<details class="report"><summary>${ic('flag')}<span>Report an issue</span></summary>${form('/report',`<input type="hidden" name="target" value="${esc(target)}">${area('reason','Reason',500)}`,'Submit report')}</details>`;
 const rates=new Map();
 const lookupPlayer=createFreeFireService({fetchImpl:freeFireFetch});
 const lookupPlayerImage=createFreeFireImageService({fetchImpl:freeFireFetch});
 const intelligenceRates=new Map();
 // Isolated Basic Profile service: separate provider, cache, and throttle from
 // the advanced Player Intelligence module and its maintenance gate.
 const BASIC_PROFILE_ENABLED=parseBasicProfileFlag(basicProfileEnabled);
 const basicProfileTimeout=Number.isFinite(Number(basicProfileTimeoutMs))&&Number(basicProfileTimeoutMs)>0?Number(basicProfileTimeoutMs):100000;
 const lookupBasicProfile=createBasicProfileService({
  fetchImpl:basicProfileFetch,timeoutMs:basicProfileTimeout,
  ...(Number.isFinite(Number(basicProfilePollIntervalMs))&&Number(basicProfilePollIntervalMs)>0?{pollIntervalMs:Number(basicProfilePollIntervalMs)}:{}),
  ...(Number.isFinite(Number(basicProfilePollMaxWaitMs))&&Number(basicProfilePollMaxWaitMs)>0?{pollMaxWaitMs:Number(basicProfilePollMaxWaitMs)}:{})
 });
 const basicProfileRates=new Map();
 const hostPollRates=new Map(); // Meera's poll throttle, per player/IP (mirrors intelligenceRates).
 const INTELLIGENCE_MAINTENANCE=Boolean(intelligenceMaintenance); // Injectable; production entry points default to ON.
 // Short-lived, per-instance cache for PUBLIC anonymous HTML only. Requests
 // carrying a session cookie always bypass it, so personalized pages and
 // joined-only room credentials can never be served from this cache.
 const anonPages=new Map();let contentEpoch=0;
 const ANON_TTL=anonTtl,ANON_MAX=64;
 const server=createServer(async(req,res)=>{
  const started=performance.now();
  // A stalled database connection, request body or upstream call must never
  // leave a browser spinner running until the platform's 300s function limit.
  // The guard sends one bounded 504 and makes all late response writes no-ops.
  let timedOut=false;
  const writeHead=res.writeHead.bind(res),endResponse=res.end.bind(res);
  const timeoutBody=Buffer.from('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Taking too long · BlazeZoneX</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070914;color:#f6f8ff;font:16px/1.6 system-ui,sans-serif}main{max-width:34rem;padding:2rem;border:1px solid #343b61;border-radius:1rem;background:#11162c}h1{margin:0 0 .5rem;font-size:1.5rem}a{color:#8ff3ff}</style></head><body><main><h1>This request is taking too long.</h1><p>The page did not finish loading. Check your connection and try again.</p><a href="/">Return to the arena</a></main></body></html>');
  // Basic Profile may legitimately poll the provider for up to 90s, so its
  // API requests get a guard at least as long as the overall provider timeout.
  const isBasicProfileRequest=typeof req.url==='string'&&(req.url==='/api/basic-profile'||req.url.startsWith('/api/basic-profile?')||req.url.startsWith('/api/basic-profile/'));
  const effectiveRequestTimeout=isBasicProfileRequest?Math.max(requestTimeout,basicProfileTimeout+5000):requestTimeout;
  const guard=setTimeout(()=>{
   if(timedOut||res.headersSent||res.writableEnded)return;
   timedOut=true;
   writeHead(504,{'Content-Type':'text/html; charset=utf-8','Content-Length':timeoutBody.length,'Cache-Control':'private, no-store','Retry-After':'1','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
   endResponse(req.method==='HEAD'?undefined:timeoutBody);
  },effectiveRequestTimeout);
  const clearGuard=()=>clearTimeout(guard);
  res.once('finish',clearGuard);res.once('close',clearGuard);
  res.writeHead=function(...args){return timedOut||res.headersSent||res.writableEnded?res:writeHead(...args);};
  res.end=function(...args){return timedOut||res.writableEnded?res:endResponse(...args);};
  let u,path='/',anonKey='';
  const html=async(s,status=200,meta={})=>{
   const doc=layout(path,u,(readOnly?`<p class="notice">${ic('alert')}<span>Read-only preview: accounts and registrations are unavailable on this deployment.</span></p>`:'')+s,{baseUrl,...meta});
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
  res.setHeader('Content-Security-Policy',"default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; manifest-src 'self'; script-src 'self'; frame-ancestors "+(origin?"'none'":'*'));if(origin.startsWith('https:'))res.setHeader('Strict-Transport-Security','max-age=31536000');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  try{
   const url=new URL(req.url,'http://local');path=url.pathname;const [,page,key,sub]=path.split('/');
   if((req.method==='GET'||req.method==='HEAD')&&assetBodies.has(path)){
    const a=assetBodies.get(path),versioned=url.searchParams.get('v')===a.v;
    const cache=versioned?'public, max-age=31536000, immutable':'public, max-age=3600';
    if(req.headers['if-none-match']===a.etag){res.writeHead(304,{'ETag':a.etag,'Cache-Control':cache,'Vary':'Accept-Encoding'});return res.end();}
    const [enc,blob]=pickEncoding(req,a);
    res.writeHead(200,{'Content-Type':a.mime,'Content-Length':blob.length,'Cache-Control':cache,'ETag':a.etag,'Vary':'Accept-Encoding',...(enc?{'Content-Encoding':enc}:{})});
    return res.end(req.method==='HEAD'?undefined:blob);
   }
   if(path==='/api/player-intelligence'||path==='/api/player-intelligence-image'){
    const sendJson=(status,body,extra)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(extra||{})});res.end(JSON.stringify(body));};
    const retryAfter={'Retry-After':'60'}; // Matches the 60s instance-local throttle window.
    if(INTELLIGENCE_MAINTENANCE)return sendJson(503,{error:'Player Intelligence is under maintenance. Please check back soon.'});
    if(req.method!=='GET')return sendJson(405,{error:'Method not allowed.'});
    // Socket address is deliberately used instead of client-controlled forwarding headers.
    // On a proxy this may group visitors; it is an instance-local safeguard, not an edge WAF.
    const address=req.socket.remoteAddress||'unknown', timestamp=now();
    if(intelligenceRates.size>1000)for(const [ip,entry] of intelligenceRates)if(entry.until<=timestamp)intelligenceRates.delete(ip);
    let rate=intelligenceRates.get(address);
    if(!rate||rate.until<=timestamp){
     if(intelligenceRates.size>=5000)return sendJson(429,{error:'Too many requests. Please try again later.'},retryAfter);
     rate={until:timestamp+60000,count:0};intelligenceRates.set(address,rate);
    }
    if(++rate.count>30)return sendJson(429,{error:'Too many requests. Please try again in a minute.'},retryAfter);
    try{
     const values=url.searchParams.getAll('uid');
     if(values.length!==1)return sendJson(400,{error:'Enter one numeric Free Fire UID.'});
     if(path==='/api/player-intelligence-image'){
      const kinds=url.searchParams.getAll('kind');
      if(kinds.length!==1||!['avatar','banner'].includes(kinds[0]))return sendJson(400,{error:'Invalid player image type.'});
      const result=await lookupPlayer(values[0]);
      const image=await lookupPlayerImage(result.profile,values[0],kinds[0]);
      res.writeHead(200,{'Content-Type':'image/webp','Content-Length':image.byteLength,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(image);
     }
     const result=await lookupPlayer(values[0]);return sendJson(200,result);
    }catch(e){
     // PLAYER_NOT_FOUND is reserved: no verified provider contract exists, so it is never emitted.
     const status=({INVALID_UID:400,INVALID_MEDIA:404,UPSTREAM_REJECTED:400,RATE_LIMITED:429,TIMEOUT:504,REGION_MISMATCH:422,IDENTITY_MISMATCH:502,MALFORMED_RESPONSE:502,PROVIDER_UNAVAILABLE:503,UPSTREAM_UNAVAILABLE:503,PLAYER_NOT_FOUND:404})[e.code]||503;
     return sendJson(status,{error:e instanceof FreeFireApiError?e.message:'Player lookup is temporarily unavailable.'},status===429?retryAfter:undefined);
    }
   }
   if(path==='/api/basic-profile'||path==='/api/basic-profile/avatar'){
    const sendJson=(status,body,extra)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(extra||{})});res.end(JSON.stringify(body));};
    const retryAfter={'Retry-After':'60'};
    if(!BASIC_PROFILE_ENABLED)return sendJson(503,{error:BASIC_PROFILE_USER_MESSAGES.FEATURE_DISABLED});
    if(req.method!=='GET')return sendJson(405,{error:'Method not allowed.'});
    const address=req.socket.remoteAddress||'unknown', timestamp=now();
    if(basicProfileRates.size>1000)for(const [ip,entry] of basicProfileRates)if(entry.until<=timestamp)basicProfileRates.delete(ip);
    let rate=basicProfileRates.get(address);
    if(!rate||rate.until<=timestamp){
     if(basicProfileRates.size>=5000)return sendJson(429,{error:'Too many requests. Please try again later.'},retryAfter);
     rate={until:timestamp+60000,count:0};basicProfileRates.set(address,rate);
    }
    if(++rate.count>30)return sendJson(429,{error:'Too many requests. Please try again in a minute.'},retryAfter);
    try{
     const values=url.searchParams.getAll('uid');
     if(values.length!==1)return sendJson(400,{error:'Enter one numeric Free Fire UID.'});
     validateFreeFireUid(values[0]);
     const result=await lookupBasicProfile(values[0]);
     if(path==='/api/basic-profile/avatar'){
      if(!result.profile.avatarUrl)return sendJson(404,{error:'Player avatar is not available.'});
      const image=await fetchAvatarImage(result.profile.avatarUrl,{fetchImpl:basicProfileFetch});
      res.writeHead(200,{'Content-Type':image.contentType,'Content-Length':image.bytes.byteLength,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      return res.end(image.bytes);
     }
     return sendJson(200,{...result,provider:BASIC_PROFILE_PROVIDER,attribution:BASIC_PROFILE_ATTRIBUTION});
    }catch(e){
     const status=BASIC_PROFILE_HTTP_STATUS[e.code]||503;
     const message=e instanceof BasicProfileError?(BASIC_PROFILE_USER_MESSAGES[e.code]||'Basic profile lookup is temporarily unavailable.'):'Basic profile lookup is temporarily unavailable.';
     return sendJson(status,{error:message},status===429?retryAfter:undefined);
    }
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
   if(token)u=await get('SELECT u.id,u.role,u.name,u.handle,u.bio,u.ff_uid,u.game_role,u.instagram,u.youtube,u.org_name,u.org_status,u.banned FROM sessions s JOIN users u ON u.id=s.uid WHERE s.id=? AND s.expires>?',hash(token),now());
   // A banned account is treated as signed out everywhere — belt and braces on top
   // of the session rows that banUser() already deletes.
   if(u&&Number(u.banned))u=null;

   /* Arena-host JSON: signed-in player stats for goal nudges + milestone
      reactions, and Meera's community poll (seeded counts in the lib plus
      stored votes). Same-origin, urlencoded POSTs, small and throttled. */
   const sendJsonHost=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));};
   const pollState=async()=>{
    const rows=await all('SELECT option,count(*) c FROM host_poll_votes GROUP BY option');
    const counts=HOST_POLL.options.map(o=>o.base);
    for(const r of rows){const i=Number(r.option);if(counts[i]!=null)counts[i]+=Number(r.c)||0;}
    let mine=null;
    if(u){const v=await get('SELECT option FROM host_poll_votes WHERE uid=? ORDER BY created DESC LIMIT 1',u.id);if(v)mine=Number(v.option);}
    return {counts,total:counts.reduce((a,b)=>a+b,0),mine};
   };
   if(path==='/api/host-stats'&&req.method==='GET'){
    if(!u)return sendJsonHost(401,{error:'Sign in required.'});
    const career=await get(`SELECT coalesce(sum(r.score),0) points FROM results r JOIN matches m ON m.id=r.mid JOIN tournaments t ON t.id=m.tid WHERE r.uid=? AND t.private=0 AND t.status='Completed'`,u.id);
    const points=Number(career?.points)||0;
    let gap=null,rank=null;
    if(points>0){
     const above=await get(`SELECT count(*) c FROM (SELECT sum(r.score) pts FROM results r JOIN matches m ON m.id=r.mid JOIN tournaments t ON t.id=m.tid WHERE t.private=0 AND t.status='Completed' GROUP BY r.uid) WHERE pts>?`,points);
     const greater=Number(above?.c)||0;rank=greater+1;
     if(greater>0){const nxt=await get(`SELECT min(pts) p FROM (SELECT sum(r.score) pts FROM results r JOIN matches m ON m.id=r.mid JOIN tournaments t ON t.id=m.tid WHERE t.private=0 AND t.status='Completed' GROUP BY r.uid) WHERE pts>?`,points);gap=(Number(nxt?.p)||0)-points;}
    }
    const joinsRow=await get('SELECT count(*) c FROM registrations WHERE uid=?',u.id);
    const soloWins=await all(`SELECT DISTINCT m.tid FROM results r JOIN matches m ON m.id=r.mid JOIN tournaments t ON t.id=m.tid WHERE r.uid=? AND r.position=1 AND t.private=0 AND t.status='Completed'`,u.id);
    const teamWins=await all(`SELECT DISTINCT m.tid FROM team_results tr JOIN team_members tm ON tm.team_id=tr.team_id JOIN matches m ON m.id=tr.mid JOIN tournaments t ON t.id=m.tid WHERE tm.uid=? AND tr.position=1 AND t.private=0 AND t.status='Completed'`,u.id);
    const wins=new Set([...soloWins,...teamWins].map(r=>r.tid)).size;
    const slotRows=await all(`SELECT s.capacity-(SELECT count(*) FROM members WHERE sid=s.id AND status='member') open_slots FROM squads s WHERE s.owner=? AND s.recruiting=1`,u.id);
    const slots=slotRows.reduce((a,r)=>a+Math.max(0,Number(r.open_slots)||0),0);
    const me=await get('SELECT created FROM users WHERE id=?',u.id);
    let anniversary=0;const born=me&&me.created?new Date(me.created):null;
    if(born){const today=new Date();if(born.getMonth()===today.getMonth()&&born.getDate()===today.getDate()){const yrs=today.getFullYear()-born.getFullYear();if(yrs>=1)anniversary=yrs;}}
    return sendJsonHost(200,{points,gap,rank,joins:Number(joinsRow?.c)||0,wins,slots,anniversary});
   }
   /* Victor Kane's ban notices: every screen polls this (and once on load)
      so a fresh ban takes over every open tab, and players who were offline
      catch up exactly once — each browser remembers the last id it showed. */
   if(path==='/api/announcements'&&req.method==='GET'){
    const after=Math.max(0,parseInt(url.searchParams.get('after')||'0',10)||0);
    const rows=await all('SELECT id,title,body,by_name,created FROM announcements WHERE id>? ORDER BY id ASC LIMIT 10',after);
    return sendJsonHost(200,{enforcer:{name:BAN_ENFORCER.name,role:BAN_ENFORCER.role,image:BAN_ENFORCER.announceImage,alt:BAN_ENFORCER.announceAlt},announcements:rows.map(r=>({id:Number(r.id),title:String(r.title||''),body:String(r.body||''),by:String(r.by_name||''),created:Number(r.created)||0}))});
   }
   if(path==='/api/ban-notices'&&req.method==='GET'){
    const after=Math.max(0,parseInt(url.searchParams.get('after')||'0',10)||0);
    const rows=await all('SELECT id,name,handle,reason,created FROM ban_notices WHERE id>? ORDER BY id ASC LIMIT 10',after);
    return sendJsonHost(200,{enforcer:{name:BAN_ENFORCER.name,role:BAN_ENFORCER.role,image:BAN_ENFORCER.image,alt:BAN_ENFORCER.alt},notices:rows.map(r=>({id:Number(r.id),name:String(r.name||''),handle:String(r.handle||''),reason:String(r.reason||''),created:Number(r.created)||0,line:banLineFor(r)}))});
   }
   if(path==='/api/host-poll'){
    if(req.method==='GET'){const s=await pollState();return sendJsonHost(200,{...s,line:s.mine!=null&&HOST_POLL.options[s.mine]?pollResultLine(s.counts,s.mine,{name:u?u.name:''}):null});}
    if(req.method!=='POST')return sendJsonHost(405,{error:'Method not allowed.'});
    const expectedHost=origin||`${secure?'https':'http'}://${req.headers.host}`;
    if(req.headers.origin&&req.headers.origin!==expectedHost)return sendJsonHost(403,{error:'Origin not allowed.'});
    if(!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))return sendJsonHost(415,{error:'Unsupported form type.'});
    const rateKey=u?u.id:(req.socket.remoteAddress||'unknown'),stamp=now();
    let rateRec=hostPollRates.get(rateKey);if(!rateRec||rateRec.until<=stamp){if(hostPollRates.size>2000)hostPollRates.clear();rateRec={until:stamp+60000,count:0};hostPollRates.set(rateKey,rateRec);}
    if(++rateRec.count>10)return sendJsonHost(429,{error:'Too many votes. Try again in a minute.'});
    let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1000)return sendJsonHost(413,{error:'Too large.'});}
    const option=Number(new URLSearchParams(raw).get('option'));
    if(!Number.isInteger(option)||option<0||option>=HOST_POLL.options.length)return sendJsonHost(400,{error:'Choose a valid poll option.'});
    if(u){const existing=await get('SELECT option FROM host_poll_votes WHERE uid=? ORDER BY created DESC LIMIT 1',u.id);if(existing){const s=await pollState();return sendJsonHost(200,{...s,line:pollResultLine(s.counts,Number(existing.option),{name:u.name})});}}
    await run('INSERT INTO host_poll_votes(option,uid,created) VALUES(?,?,?)',option,u?u.id:null,now());
    const s=await pollState();
    return sendJsonHost(200,{counts:s.counts,total:s.total,mine:option,line:pollResultLine(s.counts,option,{name:u?u.name:''})});
   }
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
    const bodyLimit=page==='tournaments'&&sub==='import'?32000:16000;
    let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>bodyLimit)fail('Form is too large.',413);}const f=new URLSearchParams(raw);
    if(page==='signup'||page==='login'){
     const email=text(f,'email',254).toLowerCase(),pass=f.get('password')||'';
     if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||pass.length<12||pass.length>128)fail('Enter a valid email and a password of 12–128 characters.');
     let account=await get('SELECT * FROM users WHERE email=?',email);
     const bootstrapAdmin=adminEmails.has(email),requestedNext=safeNext(f.get('next'));let nextPage=requestedNext||'/dashboard';
     if(page==='signup'){
      const name=text(f,'name',50,2),handle=text(f,'handle',24,3).toLowerCase(),requestedRole=text(f,'role',12),ff=text(f,'ff_uid',24,0),yt=link(f,'youtube',200),ig=insta(f);
      if(!/^[a-z0-9_]{3,24}$/.test(handle)||!['player','organizer'].includes(requestedRole))fail('Use a valid username and account type.');
      const org=requestedRole==='organizer'?orgName(f):'';nextPage=requestedRole==='organizer'?'/organizer':requestedNext||'/dashboard';
      if(account||await get('SELECT id FROM users WHERE handle=?',handle))fail('Email or username is unavailable.');
      const uid=id(),salt=randomBytes(16).toString('hex'),digest=await derive(pass,salt,64);
      const role=bootstrapAdmin?'admin':requestedRole,orgStatus=org?(bootstrapAdmin?'approved':'locked'):'none';
      // TEMP-GUILD-LOCK: cap the guild at TEMP_USER_CAP accounts — count + insert in one
      // transaction so two parallel signups can never both take the last spot. Bootstrap
      // admins (ADMIN_EMAIL) always bypass the cap so the owner can never be locked out.
      await atomic(async()=>{
       if(TEMP_USER_CAP>0&&!bootstrapAdmin&&Number((await get('SELECT count(*) n FROM users')).n)>=TEMP_USER_CAP)
        fail(`All ${TEMP_USER_CAP} founding spots are taken — new signups are paused for now.`,403);
       try{await run('INSERT INTO users(id,email,password,name,handle,role,ff_uid,youtube,instagram,org_name,org_status) VALUES(?,?,?,?,?,?,?,?,?,?,?)',uid,email,`${salt}:${digest.toString('hex')}`,name,handle,role,ff,yt,ig,org,orgStatus);}catch(e){if(e.errcode===2067||e.code==='23505')fail('Email or username is unavailable.');throw e;}
      });
      account={id:uid};
     }else{
      const [salt,digest]=account?.password.split(':')||['00000000000000000000000000000000','0'.repeat(128)];
      if(!timingSafeEqual(await derive(pass,salt,64),Buffer.from(digest,'hex'))||!account)fail('Email or password is incorrect.',401);
      // TEMP-BAN: a banned account can never sign in again until an admin unbans it.
      if(Number(account.banned))fail(`This account is suspended${account.ban_reason?` — ${account.ban_reason}`:''}. Contact a platform admin.`,403);
      nextPage=requestedNext||(bootstrapAdmin?'/admin':hasOrganizerAccess(account)&&account.org_name?'/organizer':'/dashboard');
     }
     const session=randomBytes(32).toString('hex');await atomic(async()=>{
      if(bootstrapAdmin&&account.role!=='admin'){await run("UPDATE users SET role='admin',org_status=CASE WHEN org_name<>'' THEN 'approved' ELSE org_status END WHERE id=?",account.id);await audit(account,'bootstrap admin',account.id);}
      await run('DELETE FROM sessions WHERE expires<=? OR id=?',now(),token?hash(token):'');await run('INSERT INTO sessions VALUES(?,?,?)',hash(session),account.id,now()+604800000);
     });return go(requestedNext||(bootstrapAdmin?'/admin':nextPage),cookie(session,604800));
    }
    if(!u){const next=page==='tournaments'&&sub==='save'?`?next=${encodeURIComponent(safeNext(f.get('next'),`/tournaments/${key||''}`))}`:'';return go('/login'+next);}
    if(page==='logout'){await run('DELETE FROM sessions WHERE id=?',hash(token));return go('/',cookie('',0));}
    if(page==='profile'){const role=(f.get('game_role')||'').trim();if(role&&!gameRoles.includes(role))fail('Select a valid in-game role.');await run('UPDATE users SET name=?,bio=?,ff_uid=?,game_role=?,instagram=?,youtube=? WHERE id=?',text(f,'name',50,2),text(f,'bio',300,0),text(f,'ff_uid',24,0),role,insta(f),link(f,'youtube',200),u.id);return go('/dashboard?saved=1');}
    if(page==='lft'){if(!hasPlayerAccess(u))fail('A player account is required.',403);if(f.get('off')==='1'){await run('UPDATE users SET lft=0 WHERE id=?',u.id);return go('/squads?saved=1');}const ff=text(f,'ff_uid',24,4),r=gameRole(f),ig=insta(f);await run('UPDATE users SET lft=1,ff_uid=?,game_role=?,instagram=? WHERE id=?',ff,r,ig,u.id);return go('/squads?saved=1');}
    if(page==='upgrade'){
     if(!hasPlayerAccess(u)||u.org_name)fail('Only player or admin accounts without an organizer name can complete organizer setup.',403);
     // TEMP-GUILD-LOCK: the become-organizer step is admin-only for now.
     if(TEMP_ORGANIZERS_ADMIN_ONLY&&!tempIsAdmin(u))fail('Organizer setup is paused for now — only the platform admin can become an organizer.',403);
     const org=orgName(f),ff=text(f,'ff_uid',24,4),yt=link(f,'youtube',200),ig=insta(f);
     await atomic(async()=>{
      const current=await get('SELECT role,email,org_name FROM users WHERE id=?',u.id);
      if(!hasPlayerAccess(current)||current.org_name)fail('Organizer setup is already complete.',409);
      const isAdmin=current.role==='admin'||adminEmails.has(String(current.email||'').toLowerCase());
      await run("UPDATE users SET role=?,org_name=?,org_status=?,ff_uid=?,youtube=?,instagram=? WHERE id=? AND org_name=''",isAdmin?'admin':'organizer',org,isAdmin?'approved':'locked',ff,yt,ig,u.id);
      await audit(u,'become organizer',u.id);
     });return go('/organizer?saved=1');
    }
    if(page==='organizer'&&key==='request'){
     if(!hasOrganizerAccess(u))fail('Set up an organizer profile first.',403);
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
     if(key&&sub==='save'){
      const t=await findEvent(key),destination=safeNext(f.get('next'),`/tournaments/${key}`);
      await atomic(async()=>{
       if(await get('SELECT 1 ok FROM saved_tournaments WHERE uid=? AND tid=?',u.id,key))await run('DELETE FROM saved_tournaments WHERE uid=? AND tid=?',u.id,key);
       else await run('INSERT INTO saved_tournaments(uid,tid,created) VALUES(?,?,?) ON CONFLICT(uid,tid) DO NOTHING',u.id,key,now());
      });
      return go(destination);
     }
     if(!key){const tid=await atomic(()=>cups.createTournament(dbTx,{u,f,genCode,audit:(usr,a,t)=>audit(usr,a,t)}));return go(`/tournaments/${tid}?saved=1`);}
     let redirect=`/tournaments/${key}?saved=1`,purged=false;
     await atomic(async()=>{
      const t=await tournament(key);if(!t||(t.status==='Draft'&&t.owner!==u.id)||(!visibleAt(t)&&t.owner!==u.id&&!hasStaffAccess(u)))fail('Tournament not found.',404);
      const ctx={t,u,f,audit};
      if(sub==='join'){await cups.joinTournament(dbTx,{...ctx,openAt:open});redirect=`/tournaments/${key}?saved=1&joined=1`;}
      else if(sub==='leave'){await cups.leaveTournament(dbTx,{...ctx,openAt:open});redirect=`/tournaments/${key}?saved=1&left=1`;}
      else{
       own(t,u);
       if(sub==='status')await cups.changeStatus(dbTx,{...ctx,openAt:open,approved:cups.isApprovedOrganizer(u)});
       else if(sub==='edit')await cups.editDraft(dbTx,ctx);
       else if(sub==='match')await cups.createMatch(dbTx,ctx);
       else if(sub==='room')await cups.sendRoom(dbTx,ctx);
       else if(sub==='match-state')await cups.setMatchState(dbTx,ctx);
       else if(sub==='leaderboard')await cups.saveLeaderboard(dbTx,ctx);
       else if(sub==='import'){
        const mid=text(f,'match',40),csv=text(f,'csv',12000);
        if(!await get('SELECT 1 ok FROM matches WHERE id=? AND tid=?',mid,key))fail('Match not found.',404);
        const [importMembers,importTeams,importTeamMembers]=await Promise.all([cupMembers(key),cupTeams(key),cupTeamMembers(key)]);
        const parsed=parseSheetImport(csv,{tournament:t,members:importMembers,teams:importTeams,teamMembers:importTeamMembers});
        if(parsed.error)fail(parsed.error);
        parsed.form.set('match',mid);
        await cups.saveLeaderboard(dbTx,{...ctx,f:parsed.form});
        redirect=`/tournaments/${encodeURIComponent(key)}?saved=1&imported=${parsed.count}#host-match-${encodeURIComponent(mid)}`;
       }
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
       if(!hasPlayerAccess(u))fail('A player account is required.',403);
       if(await get('SELECT 1 FROM squads WHERE owner=?',u.id))fail('You already own a squad. Delete your current squad before creating a new one.',409);
       if(await get("SELECT 1 FROM members WHERE uid=? AND status='member'",u.id))fail('You are already on a squad roster. Leave that squad before creating your own.',409);
       const lookingFor=(f.get('looking_for')||'').trim();if(lookingFor&&!gameRoles.includes(lookingFor))fail('Select a valid role needed.');
       await run('INSERT INTO squads(id,owner,name,description,language,mode,capacity,looking_for,play_time) VALUES(?,?,?,?,?,?,?,?,?)',sid,u.id,text(f,'name',60),text(f,'description',600),text(f,'language',30),mode(f),num(f,'capacity',2,12),lookingFor,text(f,'play_time',80,0));
       await run("INSERT INTO members(sid,uid,status) VALUES(?,?,'member')",sid,u.id);
       await run('UPDATE users SET lft=0 WHERE id=?',u.id);// Captains are in a squad: close their free-agent listing.
       await audit(u,'create squad',sid);next=`/squads/${sid}?saved=1&created=1`;
       return;
      }
      const s=await get('SELECT * FROM squads WHERE id=?',sid);if(!s)fail('Squad not found.',404);
      if(sub==='request'){if(!hasPlayerAccess(u))fail('A player account is required.',403);if(!s.recruiting||(await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",sid)).n>=s.capacity)fail('Recruitment is closed or the squad is full.',409);if(await get('SELECT 1 FROM members WHERE sid=? AND uid=?',sid,u.id))fail('You already have a membership or request.',409);if((await get("SELECT count(*) n FROM members WHERE uid=? AND status='pending'",u.id)).n>=10)fail('Pending request limit reached.');await run("INSERT INTO members(sid,uid,status,invited) VALUES(?,?,'pending',0)",sid,u.id);next=`/squads/${sid}?requested=1`;}
      else if(sub==='leave'){if(s.owner===u.id)fail('Owners cannot leave their own squad. Delete it from squad settings instead.');const was=await get('SELECT status FROM members WHERE sid=? AND uid=?',sid,u.id);await run('DELETE FROM members WHERE sid=? AND uid=?',sid,u.id);next=`/squads/${sid}?${was&&was.status==='member'?'left':'withdrawn'}=1`;}
      else if(sub==='invite'){own(s,u);const uid=text(f,'player',40);if(uid===u.id)fail('That player is you.');if(!await get(`SELECT 1 FROM users WHERE id=? AND ${playerRoleSql()}`,uid))fail('Player not found.',404);if(await get('SELECT 1 FROM members WHERE sid=? AND uid=?',sid,uid))fail('That player already has a membership or request.',409);if((await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",sid)).n>=s.capacity)fail('The squad is full.',409);if((await get("SELECT count(*) n FROM members WHERE uid=? AND status='pending'",uid)).n>=10)fail('That player has too many pending requests.');await run("INSERT INTO members(sid,uid,status,invited) VALUES(?,?,'pending',1)",sid,uid);}
      else if(sub==='accept'){if(!hasPlayerAccess(u))fail('A player account is required.',403);if(!await get("SELECT 1 FROM members WHERE sid=? AND uid=? AND status='pending' AND invited=1",sid,u.id))fail('No pending invitation.',404);if((await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",sid)).n>=s.capacity)fail('The squad is full.',409);await run("UPDATE members SET status='member' WHERE sid=? AND uid=?",sid,u.id);await run('UPDATE users SET lft=0 WHERE id=?',u.id);// Joined a squad: the free-agent listing is gone.
       next=`/squads/${sid}?joined=1`;}
      else{
       own(s,u);
       if(sub==='edit'){const lookingFor=(f.get('looking_for')||'').trim();if(lookingFor&&!gameRoles.includes(lookingFor))fail('Select a valid role needed.');await run('UPDATE squads SET name=?,description=?,recruiting=?,looking_for=?,play_time=? WHERE id=?',text(f,'name',60),text(f,'description',600),f.get('recruiting')==='yes'?1:0,lookingFor,text(f,'play_time',80,0),sid);return;}
       if(sub==='delete'){
        if(f.get('confirm')!=='yes')fail('Confirm deletion to permanently delete this squad.');
        if(!await get('SELECT 1 FROM squads WHERE id=? AND owner=?',sid,u.id))fail('Squad not found.',404);
        await purgeSquad({run},sid);
        await audit(u,'delete squad',sid);
        next='/squads?deleted=1';purged=true;
        return;
       }
       const uid=text(f,'player',40);if(uid===u.id)fail('Cannot remove the owner.');
       if(sub==='approve'){if(!await get("SELECT 1 FROM members WHERE sid=? AND uid=? AND status='pending'",sid,uid))fail('No pending request or invitation for that player.',404);if((await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",sid)).n>=s.capacity)fail('Squad is full.',409);await run("UPDATE members SET status='member' WHERE sid=? AND uid=? AND status='pending'",sid,uid);await run('UPDATE users SET lft=0 WHERE id=?',uid);// The player joined: close their free-agent listing.
        next=`/squads/${sid}?approved=1`;}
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
    if(page==='community'&&!key){await run('INSERT INTO posts(id,uid,body,created) VALUES(?,?,?,?)',id(),u.id,text(f,'body',500),now());return go('/community?saved=1&posted=1');}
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
    if(page==='admin'&&key==='tournaments'&&sub==='delete'){
     if(u.role!=='admin')fail('Only platform admins can delete tournaments.',403);
     if(f.get('confirm')!=='yes')fail('Confirm deletion to permanently delete this tournament.');
     const tid=(f.get('id')||'').trim();
     if(!tid||tid.length>64)fail('Choose the tournament you want to delete.');
     const dbTx={get,all,run};
     await atomic(async()=>{
      const target=await get('SELECT id,title,status FROM tournaments WHERE id=?',tid);
      if(!target)fail('Tournament not found.',404);
      await purgeTournament(dbTx,tid);
      await audit(u,'admin delete tournament',tid);
     });
     reclaimSqliteSpace(db);
     const back=Math.min(500,Math.max(1,parseInt(f.get('tp'),10)||1));
     return go(`/admin?deleted=1&tp=${back}#managed-tournaments`);
    }
    // Account moderation: banning locks the account out and frees its lobby slots.
    if(page==='admin'&&key==='users'&&(sub==='ban'||sub==='unban')){
     if(u.role!=='admin')fail('Only platform admins can manage accounts.',403);
     if(sub==='ban'&&f.get('confirm')!=='yes')fail('Confirm the ban to lock this account and release its slots.');
     const wanted=(text(f,'handle',24,3)||'').toLowerCase();
     if(!/^[a-z0-9_]{3,24}$/.test(wanted))fail('Choose a valid account handle.');
     const account=await get('SELECT * FROM users WHERE lower(handle)=?',wanted);
     if(!account)fail('Account not found.',404);
     const dbTx={get,all,run};
     await atomic(()=>sub==='ban'
      ?banUser(dbTx,{target:account,reason:text(f,'reason',200,0),by:u,audit})
      :unbanUser(dbTx,{target:account,by:u,audit}));
     return go(`/admin?${sub==='ban'?'banned':'unbanned'}=1#admin-users`);
    }
    // Victor announcements: an admin writes it in the console block; Victor
    // presents it to every screen (gold broadcast, click to close).
    if(page==='admin'&&key==='announcements'){
     if(u.role!=='admin')fail('Only platform admins can send announcements.',403);
     const title=text(f,'title',80,1),body=text(f,'body',500,1);
     await atomic(async()=>{
      await run('INSERT INTO announcements(title,body,by_name,created) VALUES(?,?,?,?)',title,body,String(u.name||u.handle||'Arena Admin'),now());
      await run(`DELETE FROM announcements WHERE id NOT IN (SELECT id FROM announcements ORDER BY id DESC LIMIT ${ANNOUNCEMENT_KEEP})`);
     });
     return go('/admin?announced=1#admin-announcements');
    }
    // Admin terminal: JSON for the console widget, a transcript page without JS.
    if(page==='admin'&&key==='terminal'){
     if(!['admin','moderator'].includes(u.role))fail('Access denied.',403);
     const cmd=String(f.get('cmd')||'').slice(0,200);
     let lines;
     try{lines=await atomic(()=>adminCommand({get,all,run},{cmd,by:u,audit}));}
     catch(e){lines=[{kind:'err',text:e.message||'Command failed.'}];}
     if(f.get('format')==='json'){
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      return res.end(JSON.stringify({lines}));
     }
     return html(adminViews.terminalResult({cmd,lines}));
    }
    if(page==='admin'&&key){if(!['admin','moderator'].includes(u.role))fail('Access denied.',403);await atomic(async()=>{const r=await get('SELECT * FROM reports WHERE id=? AND resolved=0',key);if(!r)fail('Report not found.',404);if(f.get('hide')==='yes'&&r.target.startsWith('post:'))await run('UPDATE posts SET hidden=1 WHERE id=?',r.target.slice(5));await run('UPDATE reports SET resolved=1 WHERE id=?',key);await audit(u,'resolve report',key);});return go('/admin?saved=1');}
    fail('Not found.',404);
   }
   if(req.method!=='GET')fail('Method not allowed.',405);
   const deletedMsg=page==='squads'&&!key?'Squad and all related reports permanently deleted. You can create a new squad whenever you are ready.':page==='organizer'?'Tournament permanently deleted along with all matches, room credentials, teams, registrations, scores and reports.':page==='admin'&&url.searchParams.has('deleted')?'Tournament permanently deleted — every match, room credential, team, registration, score row and linked report was removed and the space released.':'';
   const actionMsg=url.searchParams.has('joined')?'You have joined this squad — you are on the roster now, and your free-agent listing has been closed.':url.searchParams.has('requested')?'Join request sent. The captain will review it — track it under My join requests on your dashboard.':url.searchParams.has('approved')?'Player approved — they are on the roster now.':url.searchParams.has('left')?'You have left this squad.':url.searchParams.has('withdrawn')?'Your request has been withdrawn.':url.searchParams.has('banned')?'Account banned — every session revoked and all of their lobby slots released.':url.searchParams.has('unbanned')?'Account restored — they can sign in again.':url.searchParams.has('announced')?'Announcement sent — Victor is broadcasting it to every screen now.':'';
   const notice=deletedMsg&&url.searchParams.has('deleted')?`<p class="notice" role="status">${ic('check')}<span>${deletedMsg}</span></p>`:actionMsg?`<p class="notice" role="status">${ic('check')}<span>${actionMsg}</span></p>`:url.searchParams.has('saved')?`<p class="notice" role="status">${ic('check')}<span>Changes saved successfully.</span></p>`:'';
   const show=(s,meta)=>html(notice+s,200,meta);
   const offset=(Math.min(1000,Math.max(1,parseInt(url.searchParams.get('p'),10)||1))-1);
   const pager=(size,rows)=>{const link=n=>{const q=new URLSearchParams(url.searchParams);q.set('p',n);return `?${esc(q.toString())}`;};return `<nav class="pager" aria-label="Pagination">${offset?`<a href="${link(offset)}">${ic('chevronLeft')}Previous</a>`:''}${rows.length===size?`<a href="${link(offset+2)}">Next${ic('chevronRight')}</a>`:''}</nav>`;};
   const dots=(n,max)=>`<span class="slots-dots" aria-hidden="true">${'<i class="on"></i>'.repeat(Math.min(n,max))}${'<i></i>'.repeat(Math.max(0,max-n))}</span>`;
  const creatorLinks=x=>(x.youtube||x.instagram)?`<p class="creator-links">${x.youtube?`<a class="btn-sm" href="${esc(x.youtube)}" rel="noreferrer noopener" target="_blank">${ic('arrow')}YouTube channel</a>`:''}${x.instagram?`<a class="btn-sm" href="https://instagram.com/${esc(x.instagram)}" rel="noreferrer noopener" target="_blank">Instagram · @${esc(x.instagram)}</a>`:''}</p>`:'';
  const profile=(name,handle)=>`<a class="person" href="/players/${esc(handle)}"><span class="avatar" style="--avatar-hue:${hueFor(handle||name)}" aria-hidden="true">${esc((name||'?').trim().slice(0,1)||'?')}</span><span>${esc(name)}</span></a>`;
  const tv=makeTournamentViews({esc,ic,form,field,area,select,date,profile,empty,creatorLinks,report});
  const orgViews=makeOrganizerViews({esc,ic,form,field,area,select,date,profile,empty,uidLink});
  const kit=makeToolkitViews({esc,ic,form,date,profile,empty,fmtCount});
  const savedEvent=async(uid,tid)=>!!(await get('SELECT 1 ok FROM saved_tournaments WHERE uid=? AND tid=?',uid,tid));
  const cupStandings=async tid=>{
   const t=await tournament(tid);if(!t)return null;
   const [members,teams,teamMembers,matches,rooms,results,teamResults]=await Promise.all([
    all('SELECT u.id,u.handle,u.name FROM registrations r JOIN users u ON u.id=r.uid WHERE r.tid=?',tid),
    cupTeams(tid),all('SELECT * FROM team_members WHERE tid=? ORDER BY created,uid',tid),
    all('SELECT * FROM matches WHERE tid=? ORDER BY starts,id LIMIT 100',tid),all('SELECT * FROM match_rooms WHERE tid=?',tid),
    all('SELECT r.* FROM results r JOIN matches m ON m.id=r.mid WHERE m.tid=?',tid),all('SELECT * FROM team_results WHERE tid=?',tid)
   ]);
   const scoredIds=new Set([...results.map(r=>r.mid),...teamResults.map(r=>r.mid)]);
   const scored=matches.filter(m=>scoredIds.has(m.id)).map(m=>({...m,hasScores:true}));
   return buildLeaderboard({tournament:t,matches:scored,rooms,results,teamResults,teams,members:teamMembers,users:members});
  };
  function cupTeams(tid){return all('SELECT * FROM teams WHERE tid=? ORDER BY slot,name',tid);}
  function cupMembers(tid){return all('SELECT u.id,u.name,u.handle,u.ff_uid,u.created FROM registrations r JOIN users u ON u.id=r.uid WHERE r.tid=? ORDER BY u.handle,u.id',tid);}
  function cupTeamMembers(tid){return all('SELECT tm.*,u.name,u.handle,u.ff_uid FROM team_members tm JOIN users u ON u.id=tm.uid WHERE tm.tid=?',tid);}
  function canInspectTournament(user,t){return !!user&&(user.id===t.owner||hasStaffAccess(user));}
  async function findEvent(tid){
   const t=await tournament(tid);if(!t)throw Object.assign(new Error('not found'),{status:404});
   if(((t.private||!['Published','Registration Closed','Ongoing','Completed','Cancelled'].includes(t.status))&&!canInspectTournament(u,t)&&!(u&&await get('SELECT 1 ok FROM registrations WHERE tid=? AND uid=?',t.id,u.id)))||(!visibleAt(t)&&!canInspectTournament(u,t)))throw Object.assign(new Error('not found'),{status:404});
   return t;
  }
  const searchGuides=q=>[
   {title:'Competitor Toolkit guide',meta:'Save events, build a calendar, export results and import host score sheets',url:'/info/toolkit',icon:'trophy',badge:'How-to'},
   {title:'SquadLink recruitment guide',meta:'Find a role, write a useful application and run tryouts safely',url:'/squads',icon:'users',badge:'SquadLink'},
   {title:'Custom room safety',meta:'Credentials, privacy, reports and what room hosts should verify',url:'/info/privacy',icon:'shield',badge:'Safety'},
   {title:'Rankings & scoring guide',meta:'Solo and team points, tie-breakers, eliminations and fair competition',url:'/rankings',icon:'chart',badge:'Scoring'},
   {title:'Contact network operations',meta:'Report a match issue, get tournament support or apply as a host',url:'/info/contact',icon:'flag',badge:'Support'}
  ].filter(g=>(g.title+' '+g.meta).toLowerCase().includes(q.toLowerCase()));
  async function searchNetwork(raw,kind='all',limit=8){
   const q=cleanQuery(raw);const groups={tournaments:[],squads:[],players:[],organizers:[],guides:[]};if(q.length<2)return {q,groups};
   const needle=q.replace(/^@/,''),term=needle.toLowerCase();
   if(kind==='all'||kind==='tournaments')groups.tournaments=await all(`SELECT t.*,u.name organizer,u.org_name FROM tournaments t JOIN users u ON u.id=t.owner WHERE t.private=0 AND t.status IN ('Published','Registration Closed','Ongoing','Completed','Cancelled') AND t.reg_starts<=? AND (instr(lower(t.title),lower(?))>0 OR instr(lower(t.description),lower(?))>0 OR instr(lower(t.mode),lower(?))>0 OR instr(lower(u.name),lower(?))>0 OR instr(lower(u.org_name),lower(?))>0) ORDER BY CASE t.status WHEN 'Ongoing' THEN 0 WHEN 'Published' THEN 1 WHEN 'Registration Closed' THEN 2 ELSE 3 END,t.starts DESC LIMIT ?`,now(),needle,needle,needle,needle,needle,limit).then(rows=>rows.map(t=>({title:t.title,meta:`${t.mode} · ${date(t.starts)} · ${orgDisplay(t)}`,url:`/tournaments/${t.id}`,icon:'trophy',badge:t.status})));
   if(kind==='all'||kind==='squads')groups.squads=await all(`SELECT s.*,(SELECT count(*) FROM members m WHERE m.sid=s.id AND m.status='member') members FROM squads s WHERE instr(lower(s.name),lower(?))>0 OR instr(lower(s.description),lower(?))>0 OR instr(lower(s.language),lower(?))>0 OR instr(lower(s.looking_for),lower(?))>0 OR instr(lower(s.play_time),lower(?))>0 ORDER BY s.recruiting DESC,s.name,s.id LIMIT ?`,needle,needle,needle,needle,needle,limit).then(rows=>rows.map(r=>({title:r.name,meta:`${r.mode} · ${r.language} · ${r.members} members${r.looking_for?' · Needs '+r.looking_for:''}`,url:`/squads/${r.id}`,icon:'users',badge:r.recruiting&&Number(r.members)<Number(r.capacity)?'Recruiting':'Full roster'})));
   if(kind==='all'||kind==='players')groups.players=await all(`SELECT name,handle,game_role,bio FROM users WHERE ${playerRoleSql()} AND (instr(lower(handle),lower(?))>0 OR instr(lower(name),lower(?))>0 OR instr(lower(game_role),lower(?))>0 OR instr(lower(bio),lower(?))>0) ORDER BY CASE WHEN handle=? THEN 0 ELSE 1 END,handle LIMIT ?`,needle,needle,needle,needle,term,limit).then(rows=>rows.map(r=>({title:r.name,meta:`@${r.handle}${r.game_role?' · '+r.game_role:''}`,url:`/players/${r.handle}`,icon:'user',badge:r.game_role||'Player'})));
   if(kind==='all'||kind==='organizers')groups.organizers=await all(`SELECT name,handle,org_name,bio FROM users WHERE role IN ('organizer','admin') AND org_status='approved' AND org_name<>'' AND (instr(lower(name),lower(?))>0 OR instr(lower(org_name),lower(?))>0 OR instr(lower(handle),lower(?))>0 OR instr(lower(bio),lower(?))>0) ORDER BY org_name,name LIMIT ?`,needle,needle,needle,needle,limit).then(rows=>rows.map(r=>({title:r.org_name||r.name,meta:`@${r.handle} · Approved organizer`,url:`/players/${r.handle}`,icon:'shield',badge:'Organizer'})));
   if(kind==='all'||kind==='guides')groups.guides=searchGuides(q).slice(0,limit);
   return {q,groups};
  }
  async function playerComparison(raw1,raw2,format=''){
   const p1=cleanHandle(raw1),p2=cleanHandle(raw2);if(!p1&&!p2)return {rows:[],message:''};
   if(!p1||!p2||p1===p2)return {p1,p2,rows:[],message:p1===p2?'Choose two different public players to compare.':'Enter both valid player handles (3–24 letters, numbers or underscores).'};
   const hasFormat=modes.includes(format),formatSql=hasFormat?' AND t.mode=?':'',params=hasFormat?[format,p1,p2,p1]:[p1,p2,p1];
   const rows=await all(`WITH public_results AS (SELECT r.uid,r.mid,r.score,r.kills,m.tid FROM results r JOIN matches m ON m.id=r.mid JOIN tournaments t ON t.id=m.tid WHERE t.private=0 AND t.status='Completed'${formatSql}) SELECT u.id,u.name,u.handle,u.game_role,u.bio,u.created,u.instagram,u.youtube,coalesce(sum(pr.score),0) score,coalesce(sum(pr.kills),0) kills,count(pr.mid) played,count(DISTINCT pr.tid) events FROM users u LEFT JOIN public_results pr ON pr.uid=u.id WHERE ${playerRoleSql('u.role')} AND (u.handle=? OR u.handle=?) GROUP BY u.id ORDER BY CASE u.handle WHEN ? THEN 0 ELSE 1 END`,...params);
   if(rows.length!==2)return {p1,p2,rows:[],message:'Both handles must belong to public player profiles. No records were changed.'};
   const decorated=rows.map(r=>({...r,initials:initials(r.name),hue:hueFor(r.handle),score:Number(r.score)||0,kills:Number(r.kills)||0,played:Number(r.played)||0,events:Number(r.events)||0,average:Number(r.played)?Number(r.score)/Number(r.played):0}));
   return {p1,p2,rows:decorated,message:''};
  }
  async function playerCareer(uid){
   const stats=await get(`SELECT count(r.mid) played,coalesce(sum(r.score),0) points,coalesce(sum(r.kills),0) kills,count(DISTINCT t.id) events FROM results r JOIN matches m ON m.id=r.mid JOIN tournaments t ON t.id=m.tid WHERE r.uid=? AND t.private=0 AND t.status='Completed'`,uid);
   const recent=await all(`SELECT r.position,r.kills,r.score,m.title match_title,t.id,t.title,t.mode,t.starts FROM results r JOIN matches m ON m.id=r.mid JOIN tournaments t ON t.id=m.tid WHERE r.uid=? AND t.private=0 AND t.status='Completed' ORDER BY t.starts DESC,m.starts DESC LIMIT 5`,uid);
   return {stats,recent};
  }
  const calendarEntries=(t,matches=[])=>{
   const url=`${baseUrl}/tournaments/${encodeURIComponent(t.id)}`,host=orgDisplay(t);
   const description=`${t.mode} · Hosted by ${host}. Free entry. Room ID and password stay inside BlazeZoneX and appear only to joined players after host delivery.`;
   if(!matches.length)return [{uid:`${t.id}@blazezonex`,title:`${t.title} · Free Fire ${t.mode}`,start:t.starts,end:t.starts+7200000,description,url,status:t.status==='Cancelled'?'cancelled':'confirmed',reminderMinutes:30}];
   return matches.map(m=>({uid:`${m.id}@blazezonex`,title:`${t.title} — ${m.title}`,start:m.starts,end:m.starts+5400000,description:`${description} Match: ${m.title}.`,url:`${url}#schedule`,status:t.status==='Cancelled'?'cancelled':'confirmed',reminderMinutes:20}));
  };
  const download=(res,body,type,filename,privateResponse=false)=>{res.writeHead(200,{'Content-Type':type,'Content-Disposition':`attachment; filename="${filename}"`,'Cache-Control':privateResponse?'private, no-store':'public, max-age=60','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:body);};

   const posts=(n,off=0,q='')=>q?all('SELECT p.*,u.name,u.handle FROM posts p JOIN users u ON u.id=p.uid WHERE p.hidden=0 AND (instr(lower(p.body),lower(?))>0 OR instr(lower(u.name),lower(?))>0 OR instr(lower(u.handle),lower(?))>0) ORDER BY p.created DESC,p.id LIMIT ? OFFSET ?',q,q,q,n,off):all('SELECT p.*,u.name,u.handle FROM posts p JOIN users u ON u.id=p.uid WHERE hidden=0 ORDER BY p.created DESC,p.id LIMIT ? OFFSET ?',n,off);
   const post=(p,i=0)=>{const canDelete=u&&(u.id===p.uid||['admin','moderator'].includes(u.role));
    return `<article class="card post post-card" style="--avatar-hue:${hueFor(p.handle)}"><span class="post-index">FIELD NOTES / ${String(i+1).padStart(2,'0')}</span><div class="post-head">${profile(p.name,p.handle)}<span class="dot">·</span><span>${date(p.created)}</span>${canDelete?form(`/community/${esc(p.id)}/delete`,'','Delete','inline danger'):''}</div><p class="prose">${esc(p.body)}</p>${u&&u.id!==p.uid?report('post:'+p.id):''}</article>`;};
   const squadRows=(where='TRUE',params=[],off=0,limit=12)=>all(`SELECT s.*,(SELECT count(*) FROM members WHERE sid=s.id AND status='member') count FROM squads s WHERE ${where} ORDER BY count DESC,s.id LIMIT ${Number.isInteger(limit)&&limit>0&&limit<=48?limit:12} OFFSET ?`,...params,off);
   const squadJoinRow=(s,m)=>{if(!u)return `<div class="card-join"><a class="btn-sm" href="/login?next=${encodeURIComponent(`/squads/${s.id}`)}">Sign in to join</a></div>`;
    if(s.owner===u.id)return `<div class="card-join"><span class="badge open">Your squad</span><a class="btn-sm" href="/squads/${esc(s.id)}">Manage</a></div>`;
    if(m&&m.status==='member')return `<div class="card-join"><span class="badge open">You're in</span><a class="btn-sm" href="/squads/${esc(s.id)}">Open squad page</a></div>`;
    if(m&&m.status==='pending'&&Number(m.invited)===1)return `<div class="card-join"><span class="badge open">Invited</span>${form(`/squads/${s.id}/accept`,'','Accept','inline primary')}${form(`/squads/${s.id}/leave`,'','Decline','inline')}</div>`;
    if(m&&m.status==='pending')return `<div class="card-join"><span class="badge muted">Request sent</span>${form(`/squads/${s.id}/leave`,'','Withdraw','inline')}</div>`;
    if(hasPlayerAccess(u)&&s.recruiting&&s.count<s.capacity)return `<div class="card-join">${form(`/squads/${s.id}/request`,'','Request to join','inline primary')}</div>`;
    return '';};
   const squadCard=(s,m)=>{const pct=Math.min(100,Math.round(100*Number(s.count)/Math.max(1,Number(s.capacity)))),hue=hueFor(s.name+s.id);
    return `<article class="card squad-card mode-${esc(String(s.mode).toLowerCase())}"><div class="squad-card-top"><span class="squad-emblem" style="--avatar-hue:${hue}" aria-hidden="true">${esc(initials(s.name))}${s.recruiting&&s.count<s.capacity?'<i></i>':''}</span><span class="badge ${s.recruiting&&s.count<s.capacity?'open':'muted'}">${s.recruiting&&s.count<s.capacity?'Recruiting':'Closed'}</span></div><span class="chip">Free Fire · ${esc(s.mode)}</span>${s.looking_for?` <span class="badge open role-needed">Needs ${esc(s.looking_for)}</span>`:''}<h3><a href="/squads/${esc(s.id)}">${esc(s.name)}</a></h3><p class="squad-desc">${esc(s.description)}</p><div class="squad-strength"><span>Squad strength</span><b>${s.count}<small> / ${s.capacity}</small></b></div><div class="meter"><div style="width:${pct}%"></div></div>${s.play_time?`<p class="squad-play-time">${ic('clock')}${esc(s.play_time)}</p>`:''}${squadJoinRow(s,m)}<div class="card-foot"><span>${esc(s.language)}</span><span class="slots">${dots(s.count,s.capacity)} ${s.count}/${s.capacity} members</span></div></article>`;};
   if(path==='/'){
    const [upcoming,recent,squads,leaders,news,organizers,counts,guildCap,homeJoined]=await Promise.all([
     list("t.status IN ('Published','Registration Closed') AND starts>? AND reg_starts<=? AND t.private=0",[now(),now()],0,'starts,id',3),
     list("t.status='Completed' AND t.private=0",[],0,"starts DESC,id",3),
     squadRows('TRUE',[],0,3),
     rank('players',0,3),
     posts(3),
     all("SELECT coalesce(nullif(org_name,''),name) name,handle FROM users WHERE org_status='approved' AND org_name<>'' ORDER BY created DESC,id LIMIT 6"),
     get(`SELECT (SELECT count(*) FROM users WHERE ${playerRoleSql('role')}) players,(SELECT count(*) FROM tournaments WHERE status<>'Draft') cups,(SELECT count(*) FROM results) results,(SELECT count(*) FROM squads) squads,(SELECT count(*) FROM tournaments WHERE status='Ongoing') live`),
     tempCap(), // TEMP-GUILD-LOCK: founding-member counter for the hero bar
     u?all('SELECT tid FROM registrations WHERE uid=?',u.id):[]
    ]);
    const plural=(n,one,many=one+'s')=>Number(n)===1?one:many;
    const nextMatch=upcoming[0]||null;
    const matchWhen=nextMatch?calendarParts(nextMatch.starts):null;
    const featured=upcoming[0],featuredUsage=featured?slotUsage(featured,featured.registered,featured.team_count):null;
    const homeJoinedIds=new Set(homeJoined.map(r=>r.tid)),cardOpts={viewer:u||null,joinedIds:homeJoinedIds};
    const featuredMine=!!(featured&&u&&featured.owner===u.id),featuredJoined=!!(featured&&homeJoinedIds.has(featured.id)),featuredCanJoin=!!(featured&&!featuredMine&&!featuredJoined&&open(featured)&&!featuredUsage.full&&(!u||hasPlayerAccess(u)));
    const featuredAction=!featured?'':featuredMine?`<a class="button" href="/tournaments/${esc(featured.id)}#host-controls" aria-label="Manage ${esc(featured.title)} tournament">Manage tournament${ic('arrow')}</a>`
     :featuredJoined?`<a class="button" href="/tournaments/${esc(featured.id)}#registration" aria-label="Open your entry for ${esc(featured.title)}">Open tournament${ic('arrow')}</a>`
     :featuredCanJoin?`<a class="button" href="${u?`/tournaments/${esc(featured.id)}#registration`:`/login?next=${encodeURIComponent(`/tournaments/${featured.id}#registration`)}`}" aria-label="Join ${esc(featured.title)} — book your slot, ${featuredUsage.left} ${esc(featuredUsage.unit)} left">Join tournament${ic('arrow')}</a>`
     :`<a class="button secondary" href="/tournaments/${esc(featured.id)}" aria-label="View ${esc(featured.title)} tournament">View tournament${ic('arrow')}</a>`;
    const featuredBadge=featured?(open(featured)?(featuredUsage.full?'Lobby full':'Registration open'):featured.status==='Published'?'Registration closed':featured.status):'';
    return show(`<section class="hero" aria-labelledby="hero-title">${picture('arena',{className:'hero-media',priority:true,position:'center'})}<div class="hero-grid" aria-hidden="true"></div><div class="hero-topline"><span><i></i>India’s independent esports circuit</span><span>Season 01 / 2026</span></div><div class="hero-inner"><p class="eyebrow"><span>Free Fire</span> · Where contenders become champions</p><h1 id="hero-title">YOUR GAME.<br><em>YOUR GLORY.</em></h1><p class="lede">More than a tournament. A proving ground for India’s boldest players—with verified lobbies, fearless squads and every victory on record.</p><div class="actions">${u?`<a class="button" href="/dashboard">Enter your arena${ic('arrow')}</a><a class="button ghost" href="/tournaments">Explore circuit</a>`:`<a class="button" href="/signup">Enter the arena${ic('arrow')}</a><a class="button ghost" href="/tournaments">Explore tournaments</a>`}</div><div class="hero-trust"><span class="trust-avatars" aria-hidden="true"><i>S</i><i>V</i><i>A</i><i>+</i></span><p><b>${fmtCount(counts.players)} ${plural(counts.players,'player')}</b> already in the arena<br><span>₹0 entry fees · Always free to compete</span></p></div>${tempCapBar(guildCap)}</div><div class="hero-side-label" aria-hidden="true">BLAZE THE ORDINARY · 26.9124° N · 75.7873° E</div>${nextMatch?`<aside class="hero-match" aria-label="Next tournament"><div class="match-top"><span class="badge live">Next drop</span><span>Next up</span></div><div class="match-title"><span class="match-date"><b>${esc(matchWhen.day)}</b><small>${esc(matchWhen.month)}</small></span><div><p>${esc(formatChip(nextMatch))}</p><h2><a href="/tournaments/${esc(nextMatch.id)}">${esc(nextMatch.title)}</a></h2></div></div><div class="match-bottom"><span><i></i>Hosted by <b>${esc(orgDisplay(nextMatch))}</b></span><a href="/tournaments/${esc(nextMatch.id)}" aria-label="View ${esc(nextMatch.title)}">${ic('arrow')}</a></div></aside>`:`<aside class="hero-match hero-match-empty"><div class="match-top"><span class="badge open">Open circuit</span><span>New season</span></div><h2>Your first tournament starts here.</h2><a class="section-link" href="/tournaments">View the calendar${ic('arrow')}</a></aside>`}<div class="hero-scroll" aria-hidden="true"><span>Scroll to compete</span><i></i></div></section>
   <section class="stat-band" aria-label="Circuit statistics">${[['players','Registered player','Registered players','01'],['cups','Tournament hosted','Tournaments hosted','02'],['results','Verified result','Verified results','03'],['squads','Squad formed','Squads formed','04']].map(([k,one,many,index])=>`<div class="stat"><span class="stat-index">${index}</span><b>${fmtCount(counts[k])}</b><span>${plural(counts[k],one,many)}</span></div>`).join('')}<div class="circuit-signal"><i></i><span>${counts.live?`${counts.live} live now`:'All systems ready'}</span></div></section>
   <section class="home-section arena-section">
    <div class="section-head"><div><p class="eyebrow">01 / Drop into competition</p><h2>The next <em>Booyah</em><br>could be yours.</h2><p>Curated free-to-enter lobbies. Clear rules. Verified results. No pay-to-play.</p></div><a class="section-link" href="/tournaments">Explore full calendar${ic('arrow')}</a></div>
    ${featured?`<div class="arena-showcase"><article class="featured-tournament"><div class="featured-top"><span class="badge ${featured&&open(featured)&&!featuredUsage.full?'open':'muted'}">${featured&&open(featured)&&!featuredUsage.full?'<i></i>':''}${esc(featuredBadge)}</span><span>Featured tournament</span></div><div class="featured-copy"><span class="chip">${esc(formatChip(featured))} · Free entry</span><h3><a href="/tournaments/${esc(featured.id)}">${esc(featured.title)}</a></h3><p>Secure your place in the lobby. Bring your best drops, clean rotations and clutch instincts.</p></div><div class="featured-details"><div><span>First match</span><b><time data-cd="${featured.starts}" data-cd-label="matches start">${date(featured.starts)}</time></b></div><div><span>Lobby status</span><b>${featuredUsage.used} / ${featuredUsage.capacity} ${esc(featuredUsage.unit)}</b></div><div><span>Hosted by</span><b>${esc(orgDisplay(featured))}</b></div></div><div class="featured-bottom"><div class="featured-meter"><span>${featuredUsage.left} ${plural(featuredUsage.left,'slot')} remaining</span><div class="meter"><div style="width:${Math.min(100,Math.round(100*featuredUsage.used/Math.max(1,featuredUsage.capacity)))}%"></div></div></div>${featuredAction}</div></article><div class="upcoming-stack">${upcoming.slice(1,3).map((t,i)=>card(t,i+1,cardOpts)).join('')}<a class="calendar-card" href="/tournaments"><span class="calendar-card-icon">${ic('trophy')}</span><div><b>Browse all tournaments</b><span>Open lobbies and current standings</span></div>${ic('arrow')}</a></div></div>`:tiles(upcoming,'Upcoming events will appear here once organizers publish them.')}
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
   <section class="home-section pulse-section"><div class="section-head"><div><p class="eyebrow">06 / The circuit pulse</p><h2>Stories from<br>the <em>drop zone.</em></h2></div><a class="section-link" href="/community">Enter the community${ic('arrow')}</a></div><div class="pulse-layout">${news.length?`<div class="pulse-posts">${news.map(post).join('')}</div>`:empty('The comms are quiet','Start the first conversation in Community.','message')}<aside class="organizer-rail"><p class="eyebrow">Trusted hosts</p><h3>Run by organizers.<br>Built for players.</h3><p>Approved hosts keep every lobby transparent, on time and fair.</p>${organizers.length?`<div class="organizer-stack">${organizers.map(x=>`<a href="/players/${esc(x.handle)}"><span class="avatar" style="--avatar-hue:${hueFor(x.handle)}">${esc(initials(x.name).slice(0,1))}</span><span><b>${esc(x.name)}</b><small>@${esc(x.handle)}</small></span>${ic('shield')}</a>`).join('')}</div>`:'<p class="muted-copy">Approved organizers will appear here.</p>'}${TEMP_ORGANIZERS_ADMIN_ONLY&&!tempIsAdmin(u)?`<span class="organizer-cta organizer-cta-locked">${ic('lock')}Organizer signups are paused</span>`:`<a class="organizer-cta" href="/organizer">Become an organizer${ic('arrow')}</a>`}</aside></div></section>
   <section class="home-section archive-section"><div class="section-head"><div><p class="eyebrow">07 / Receipts, not rumors</p><h2>Recent <em>champions.</em></h2></div><a class="section-link" href="/tournaments?state=Completed">Explore results archive${ic('arrow')}</a></div>${tiles(recent,'Completed events will appear here.',cardOpts)}</section>
   <section class="callout">${picture('tournaments',{className:'callout-media',sizes:'(max-width: 1280px) 100vw, 1240px',position:'center'})}<div class="callout-grid" aria-hidden="true"></div><div class="callout-copy"><p class="eyebrow">The arena is open</p><h2>THE LOBBY IS WAITING.<br><em>MAKE IT YOURS.</em></h2><p>${u?'Your next match is closer than you think. Jump back in and make this game count.':'No entry fee. No gatekeepers. Just you, your squad and a shot at the top.'}</p><div class="actions"><a class="button" href="${u?'/dashboard':'/signup'}">${u?'Open dashboard':'Claim your free account'}${ic('arrow')}</a><a class="button ghost" href="/tournaments">Browse tournaments</a></div></div><span class="callout-stamp" aria-hidden="true">FREE TO PLAY<br>BUILT TO WIN</span></section>`);
   }
   if(page==='basic-profile'&&!key){
    const requested=url.searchParams.getAll('uid');
    const prefill=requested.length===1&&/^[0-9]{8,20}$/.test(requested[0])?requested[0]:'';
    return show(basicProfilePage({prefill,enabled:BASIC_PROFILE_ENABLED}));
   }
   if(page==='intelligence'&&!key){
    if(INTELLIGENCE_MAINTENANCE)return show(`<div class="intel-page"><div class="intel-topline"><span>PAPER / PLAYER INTELLIGENCE</span><span>INDIA SERVER · UID LOOKUP</span></div><section class="intel-intro"><p class="intel-kicker">Player Intelligence by Paper</p><h1>Under<br><em>maintenance.</em></h1><p>Player Intelligence is temporarily unavailable while we carry out maintenance. Please check back soon.</p></section><p class="intel-hint"><a href="/basic-profile">Basic Player Profile →</a></p></div>`);
    const requestedUids=url.searchParams.getAll('uid');
    const prefill=requestedUids.length===1&&/^[0-9]{1,20}$/.test(requestedUids[0])?requestedUids[0]:'';
    return show(`<div class="intel-page"><div class="intel-topline"><span>PAPER / PLAYER INTELLIGENCE</span><span>INDIA SERVER · UID LOOKUP</span></div><section class="intel-intro"><p class="intel-kicker">Player Intelligence by Paper</p><h1>Know the<br><em>player.</em></h1><p>Go beyond the name. Explore the available account, competitive and guild details returned for a Free Fire UID.</p></section><section class="intel-search" aria-labelledby="intel-search-heading"><div class="intel-search-heading"><div><span class="intel-index">01 / START HERE</span><h2 id="intel-search-heading">Initialize a scan</h2><p>Enter an Indian-server Free Fire UID to retrieve a profile.</p></div><span class="intel-source">PAPER / INTELLIGENCE</span></div><form data-intelligence-form action="/intelligence" method="get"><label for="intel-uid">FREE FIRE UID</label><div class="intel-input-row"><input id="intel-uid" name="uid" inputmode="numeric" pattern="[0-9]{1,20}" maxlength="20" required autocomplete="off" value="${esc(prefill)}" placeholder="Enter player UID"><button type="submit">INITIALIZE SCAN <span aria-hidden="true">↗</span></button></div><p class="intel-hint">Numbers only · Indian server · No account required</p></form><p class="intel-status" data-intelligence-status role="status" aria-live="polite"></p><noscript><p class="intel-hint">JavaScript is required to run a player lookup.</p></noscript></section><div data-intelligence-results></div><section class="intel-footnote"><span>ABOUT THIS DATA</span><p>Paper presents information from an independent, unofficial data provider. Only available fields are shown. Match statistics and rank names are not inferred. BlazeZoneX is not affiliated with Garena.</p></section><p class="intel-hint"><a href="/basic-profile">Looking for a quick basic profile? Open Basic Player Profile →</a></p></div>`);
   }
   if(page==='signup'||page==='login'){
    if(u)return go('/dashboard');const signup=page==='signup',nextParam=safeNext(url.searchParams.get('next')),nextHidden=nextParam?`<input type="hidden" name="next" value="${esc(nextParam)}">`:'';
    // TEMP-GUILD-LOCK: the cap bar shows how many of the TEMP_USER_CAP spots are left, and
    // the Organizer account type is hidden from the picker while setup is admin-only.
    const tempOrgPaused=TEMP_ORGANIZERS_ADMIN_ONLY,rolePre=signup&&!tempOrgPaused&&url.searchParams.get('role')==='organizer'?'organizer':'player',guildCap=signup?await tempCap():null;
    const roleSelect=tempOrgPaused?select('role','Account type',['player'],{player:'Player'},'player')+`<p class="card-meta">Organizer accounts are paused for now — only the platform admin can become an organizer.</p>`:select('role','Account type',['player','organizer'],{player:'Player',organizer:'Organizer'},signup?rolePre:'');
    const noscriptOrg=signup&&rolePre!=='organizer'&&!tempOrgPaused?'<noscript><p class="card-meta">Registering as an organizer? <a href="/signup?role=organizer">Use organizer signup</a> — your permanent organizer name is required.</p></noscript>':'';
    const fullNotice=signup&&guildCap&&guildCap.full?`<p class="notice warn">${ic('alert')}<span><b>All ${guildCap.cap} founding spots are claimed.</b> New signups are paused for now. Already a member? <a href="/login${nextParam?'?next='+encodeURIComponent(nextParam):''}">Sign in</a>.</span></p>`:'';
    return show(`<div class="auth"><aside class="auth-aside"><p class="eyebrow">BlazeZoneX arena</p><div><p class="auth-claim">One arena. Everything Free Fire.</p><ul class="ticks"><li>${ic('check')}Free tournaments with open registration</li><li>${ic('check')}Public standings and audited results</li><li>${ic('check')}Squads, profiles and community</li></ul></div><p class="auth-note">Independent community · Not affiliated with Garena</p></aside><div class="panel auth-panel">${heading('PLAYER ACCESS',signup?'Create your account':'Welcome back',signup?'Free forever — set up your profile and enter your first tournament in minutes.':'Sign in to manage your tournaments, squads and profile.')}${signup?tempCapBar(guildCap):''}${fullNotice||form('/'+page,nextHidden+(signup?field('name','Display name')+field('handle','Username','text','required pattern="[a-zA-Z0-9_]{3,24}"')+roleSelect+`<div class="role-fields"${rolePre==='organizer'?'':' hidden'}>${orgViews.orgNameField()}${orgViews.optionalSocials(false)}<p class="card-meta">Hosting is locked until you send an access request and a platform admin approves it.</p></div>${noscriptOrg}`+'<p class="auth-meta">Primary game · Free Fire</p>':'')+field('email','Email','email','required maxlength="254" autocomplete="email"')+field('password','Password','password',`required minlength="12" maxlength="128" autocomplete="${signup?'new-password':'current-password'}"`),signup?'Create account':'Sign in','auth-form primary')}<p class="auth-switch">${signup?`Already registered? <a href="/login${nextParam?'?next='+encodeURIComponent(nextParam):''}">Sign in</a>`:`New here? <a href="/signup${nextParam?'?next='+encodeURIComponent(nextParam):''}">Create an account</a>`}</p></div></div>`);
   }

   if(path==='/api/search'){
    const kind=url.searchParams.get('type')||'all',allowed=['all','tournaments','squads','players','organizers','guides'];
    const result=await searchNetwork(url.searchParams.get('q')||'',allowed.includes(kind)?kind:'all',4);
    res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'});return res.end(JSON.stringify(result));
   }
   if(page==='search'&&!key){
    const kind=url.searchParams.get('type')||'all',allowed=['all','tournaments','squads','players','organizers','guides'];
    const result=await searchNetwork(url.searchParams.get('q')||'',allowed.includes(kind)?kind:'all',12);
    return show(kit.searchPage({q:result.q,type:allowed.includes(kind)?kind:'all',groups:result.groups}));
   }
   if(path==='/calendar.ics'){
    if(!u)return go('/login?next=/calendar.ics');
    const rows=await all(`SELECT DISTINCT t.*,u.name organizer,u.org_name FROM tournaments t JOIN users u ON u.id=t.owner WHERE t.owner=? OR EXISTS(SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?) OR (t.private=0 AND t.status<>'Draft' AND EXISTS(SELECT 1 FROM saved_tournaments st WHERE st.tid=t.id AND st.uid=?)) ORDER BY t.starts LIMIT 100`,u.id,u.id,u.id);
    const ids=rows.map(t=>t.id),matchRows=ids.length?await all(`SELECT id,tid,title,starts FROM matches WHERE tid IN (${ids.map(()=>'?').join(',')}) ORDER BY starts,id`,...ids):[];
    const events=rows.flatMap(t=>calendarEntries(t,matchRows.filter(m=>m.tid===t.id)));
    return download(res,calendarFile(events,{name:`${u.name} · BlazeZoneX schedule`}),'text/calendar; charset=utf-8',`${downloadName(u.handle,'player')}-schedule.ics`,true);
   }
   if(page==='tournaments'&&key&&['calendar.ics','standings.csv','roster.csv','sheet.csv'].includes(sub)){
    const t=await findEvent(key),privateResponse=!!t.private||t.status==='Draft';
    if(sub==='calendar.ics'){
     const matches=await all('SELECT id,title,starts FROM matches WHERE tid=? ORDER BY starts,id LIMIT 100',key);
     return download(res,calendarFile(calendarEntries(t,matches),{name:t.title}),'text/calendar; charset=utf-8',`${downloadName(t.title,'tournament')}.ics`,privateResponse);
    }
    if(sub==='standings.csv'){
     const board=await cupStandings(key);if(!board?.rows.length)fail('No published standings to export yet.',404);
     const matchId=url.searchParams.get('match')||'';
     if(matchId&&board.matches.some(m=>m.id===matchId)){
      const [members,teams,teamMembers,rooms,results,teamResults]=await Promise.all([cupMembers(key),cupTeams(key),cupTeamMembers(key),all('SELECT * FROM match_rooms WHERE tid=?',key),all('SELECT r.* FROM results r JOIN matches m ON m.id=r.mid WHERE m.tid=? AND r.mid=?',key,matchId),all('SELECT * FROM team_results WHERE tid=? AND mid=?',key,matchId)]);
      const matchBoard=buildLeaderboard({tournament:t,matches:board.matches.filter(m=>m.id===matchId),rooms,results,teamResults,teams,members:teamMembers,users:members,matchId});
      return download(res,standingsCsv(matchBoard),'text/csv; charset=utf-8',`${downloadName(t.title,'tournament')}-match-standings.csv`,privateResponse);
     }
     return download(res,standingsCsv(board),'text/csv; charset=utf-8',`${downloadName(t.title,'tournament')}-standings.csv`,privateResponse);
    }
    if(!u||t.owner!==u.id)fail('Only the tournament host can export roster data and score templates.',403);
    const [members,teams,teamMembers]=await Promise.all([cupMembers(key),cupTeams(key),cupTeamMembers(key)]);
    if(sub==='roster.csv')return download(res,rosterCsv({tournament:t,members,teams,teamMembers}),'text/csv; charset=utf-8',`${downloadName(t.title,'tournament')}-roster.csv`,true);
    return download(res,sheetTemplate({tournament:t,members,teams,teamMembers}),'text/csv; charset=utf-8',`${downloadName(t.title,'tournament')}-score-template.csv`,true);
   }
   if(path==='/rankings.csv'){
    const type=url.searchParams.get('type')==='organizers'?'organizers':'players',format=url.searchParams.get('mode')||'',rows=await rank(type,0,50,format);
    return download(res,rankingsCsv(type,rows),'text/csv; charset=utf-8',`blazezonex-${type}${modes.includes(format)?'-'+format.toLowerCase():''}-rankings.csv`);
   }
   if(page==='t'&&key){
    // Short share link: /t/<6-char code> → canonical tournament page. The same
    // visibility gate as the detail page applies, so drafts and not-yet-open
    // tournaments 404 for players instead of leaking their page.
    const code=decodeURIComponent(key).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);
    const hit=code?await get('SELECT id FROM tournaments WHERE code=?',code):null;
    if(!hit)fail('Tournament not found.',404);
    const t=await tournament(hit.id);
    const mineT=!!(u&&t&&t.owner===u.id);
    if(!t||(t.status==='Draft'&&!mineT)||(!mineT&&!hasStaffAccess(u)&&!visibleAt(t)))fail('Tournament not found.',404);
    res.writeHead(302,{Location:`/tournaments/${t.id}`});return res.end();
   }
   if(page==='tournaments'){
    if(!key){
     let flash='';const codeSearch=(url.searchParams.get('code')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);
     if(codeSearch){const hit=await get('SELECT id FROM tournaments WHERE code=?',codeSearch);if(hit)return go('/tournaments/'+hit.id);flash=`<p class="notice warn" role="status">${ic('alert')}<span>No tournament found for code ${esc(codeSearch)} — check for typos and try again.</span></p>`;}
     const filters=["t.status<>'Draft'","t.private=0","t.reg_starts<=?"],args=[now()];
     const q=cleanQuery(url.searchParams.get('q')),m=url.searchParams.get('mode'),state=url.searchParams.get('state'),org=cleanQuery(url.searchParams.get('organizer'),50),entry=url.searchParams.get('entry'),sort=url.searchParams.get('sort')||'date';
     if(q){filters.push('(instr(lower(t.title),lower(?))>0 OR instr(lower(t.description),lower(?))>0 OR instr(lower(u.org_name),lower(?))>0 OR instr(lower(u.name),lower(?))>0)');args.push(q,q,q,q);}
     if(modes.includes(m)){filters.push('mode=?');args.push(m);}
     if(state==='Upcoming'){filters.push("t.status IN ('Published','Registration Closed') AND starts>?");args.push(now());}
     else if(state==='Registration open'){filters.push("t.status='Published' AND reg_starts<=? AND deadline>? AND starts>?");args.push(now(),now(),now());}
     else if(['Ongoing','Completed','Cancelled'].includes(state)){filters.push('t.status=?');args.push(state);}
     if(org){filters.push("(instr(lower(u.org_name),lower(?))>0 OR instr(lower(u.name),lower(?))>0 OR instr(lower(u.handle),lower(?))>0)");args.push(org,org,org);}
     if(['teams','random'].includes(entry)){filters.push("t.mode<>'Solo' AND t.entry_type=?");args.push(entry);}
     if(url.searchParams.has('slots'))filters.push("CASE WHEN t.mode<>'Solo' AND t.entry_type='teams' THEN (SELECT count(*) FROM teams WHERE tid=t.id) ELSE (SELECT count(*) FROM registrations WHERE tid=t.id) END < t.capacity");
     if(u&&url.searchParams.has('shortlist')){filters.push('EXISTS(SELECT 1 FROM saved_tournaments st WHERE st.tid=t.id AND st.uid=?)');args.push(u.id);}
     const fillExpr="CASE WHEN t.mode<>'Solo' AND t.entry_type='teams' THEN CAST((SELECT count(*) FROM teams WHERE tid=t.id) AS REAL) ELSE CAST((SELECT count(*) FROM registrations WHERE tid=t.id) AS REAL) END / t.capacity";
     const order=sort==='filled'?`${fillExpr} DESC,t.starts,id`:sort==='recent'?'t.created DESC,t.id':state==='Completed'?'t.starts DESC,t.id':'t.starts,t.id';
     const rows=await list(filters.join(' AND '),args,offset*12,order);
     const joinedIds=u?new Set((await all('SELECT tid FROM registrations WHERE uid=?',u.id)).map(r=>r.tid)):new Set();
     const active=[q,m,state,org,entry,url.searchParams.has('slots')?'Slots available':'',url.searchParams.has('shortlist')?'My saved events':'',sort!=='date'?({filled:'Most filled',recent:'Recently created'}[sort]||''):''].filter(Boolean);
     return show(flash+heading('COMPETE / FREE FIRE','Tournament Arena','Free tournaments with open registration, live standings and audited results.','tournaments.jpg')
      +`<form class="code-search" method="get" action="/tournaments"><span class="code-ic">${ic('search')}</span><input name="code" maxlength="8" autocomplete="off" placeholder="Tournament code · e.g. K7M2QX" aria-label="Tournament code"><button class="btn">Find tournament</button></form>`
      +`<form class="panel filters arena-filters" method="get">${field('q','Keyword','search',`maxlength="60" value="${esc(q)}" placeholder="Title, format or host"`)}${select('mode','Mode',['All',...modes],undefined,m||'All')}${select('state','Status',['All','Upcoming','Registration open','Ongoing','Completed','Cancelled'],undefined,state||'All')}${field('organizer','Organizer','text',`maxlength="50" value="${esc(org)}"`)}${select('entry','Team entry',['All','teams','random'],{All:'All formats',teams:'Named teams',random:'Open for random'},entry||'All')}${select('sort','Sort by',['date','filled','recent'],{date:'Match date',filled:'Most filled',recent:'Recently created'},sort)}<label class="check"><input type="checkbox" name="slots" ${url.searchParams.has('slots')?'checked':''}> Slots available</label>${u?`<label class="check"><input type="checkbox" name="shortlist" ${url.searchParams.has('shortlist')?'checked':''}> My saved events</label>`:''}<button class="btn secondary">Apply filters</button></form>`
      +(active.length?`<p class="filter-note">Filters: ${esc(active.join(' · '))} <a href="/tournaments">Clear</a></p>`:'')
      +tiles(rows,url.searchParams.has('shortlist')?'No saved public tournaments match. Save an event from its page to build your shortlist.':'No public events match your filters.',{viewer:u||null,joinedIds})+pager(12,rows));
    }
    const [t,members,teams,teamMembers,matches,rooms,results,teamResults,isSaved]=await Promise.all([
     tournament(key),
     all('SELECT u.id,u.handle,u.name,r.slot FROM registrations r JOIN users u ON u.id=r.uid WHERE r.tid=? ORDER BY u.handle',key),
     all('SELECT * FROM teams WHERE tid=? ORDER BY slot',key),
     all('SELECT * FROM team_members WHERE tid=? ORDER BY created,uid',key),
     all('SELECT * FROM matches WHERE tid=? ORDER BY starts,id LIMIT 100',key),
     all('SELECT * FROM match_rooms WHERE tid=?',key),
     all('SELECT r.* FROM results r JOIN matches m ON m.id=r.mid WHERE m.tid=?',key),
     all('SELECT * FROM team_results WHERE tid=?',key),
     u?savedEvent(u.id,key):Promise.resolve(false)
    ]);
    const mine=!!(u&&t?.owner===u.id);
    if(!t||(t.status==='Draft'&&!mine)||(!mine&&!hasStaffAccess(u)&&!visibleAt(t)))fail('Tournament not found.',404);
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
    const slots=buildSlotBoard({usage,teams,rosterByTeam,members});
    const requestedMatch=url.searchParams.get('match')||'';
    const scoredIds=new Set([...results.map(r=>r.mid),...teamResults.map(r=>r.mid)]);
    const matchId=matches.some(m=>m.id===requestedMatch)&&scoredIds.has(requestedMatch)?requestedMatch:'';
    const matchesForBoard=matches.map(m=>({...m,hasScores:scoredIds.has(m.id)}));
    const board=buildLeaderboard({tournament:t,matches:matchesForBoard,rooms,results,teamResults,teams,members:teamMembers,users:members,matchId});
    const next={Draft:'Published',Published:'Registration Closed','Registration Closed':'Ongoing',Ongoing:'Completed'}[t.status];
    const approved=cups.isApprovedOrganizer(u);
    const codeStrip=`<div class="code-strip"><div class="code-strip-main"><span class="code-symbol">${ic('shield')}</span><div><p class="eyebrow">Private circuit code</p><p class="code-value"><button type="button" class="copy-button" data-copy="${esc(t.code||'')}" aria-label="Copy tournament code ${esc(t.code||'')}">${esc(t.code||'—')}</button><span class="card-meta">Tap to copy · share with your squad${t.private?' · hidden from public listings':''}</span></p></div></div>${mine?form(`/tournaments/${key}/code`,'','Rotate code','inline'):`<span class="code-verified">${ic('check')}Verified event</span>`}</div>`;
    const joinBox=tv.joinPanel({t,u,mine,joined,usage,myMembership,myTeam,myRoster,isOpen:open(t),slots});
    const pct=Math.min(100,Math.round(100*usage.used/Math.max(1,usage.capacity))),when=calendarParts(t.starts);
    const stats=`<div class="stats detail-stats"><div class="stat"><b>${usage.used}<small> / ${usage.capacity}</small></b><span>${esc(usage.unit)} registered</span></div><div class="stat"><b>${members.length}<small> / ${usage.maxPlayers}</small></b><span>Players locked in</span></div><div class="stat"><b>${usage.left}</b><span>${esc(usage.unit)} remaining</span></div></div>`;
    const tournamentHero=`<section class="tournament-hero mode-${esc(String(t.mode).toLowerCase())}"><div class="tournament-hero-art" aria-hidden="true"></div><a class="back-link" href="/tournaments">${ic('chevronLeft')}Back to tournament arena</a><div class="tournament-hero-grid"><div class="tournament-hero-copy"><div class="tournament-badges"><span class="badge ${statusClass(t.status)}">${t.status==='Ongoing'?'<i></i>':''}${esc(t.status)}</span><span class="badge muted">${esc(fmt.shortLabel)}</span>${tournamentMapName(t)?`<span class="badge muted">${esc(tournamentMapName(t))}</span>`:''}${Number(t.match_count)>=1?`<span class="badge muted">${esc(t.match_count)} match${Number(t.match_count)===1?'':'es'}</span>`:''}${fmt.isRandom?'<span class="badge open">Open for random</span>':''}${t.private?'<span class="badge muted">Private</span>':''}</div><p class="eyebrow">Free Fire / ${esc(t.mode)} circuit</p><h1>${esc(t.title)}</h1><p class="tournament-host">Presented by <a href="/players/${esc(t.handle)}">${esc(orgDisplay(t))}${ic('arrow')}</a></p><div class="tournament-facts"><div>${ic('calendar')}<span>First match<b><time data-cd="${t.starts}" data-cd-label="matches start">${date(t.starts)}</time></b></span></div><div>${ic('clock')}<span>Registration<b>${registrationStart(t)>now()?`Opens ${date(registrationStart(t))} · closes ${date(t.deadline)}`:t.deadline>now()?`<time data-cd="${t.deadline}" data-cd-label="closes">${date(t.deadline)}</time>`:`Closed · ${date(t.deadline)}`}</b></span></div><div>${ic('trophy')}<span>Entry fee<b>Free · ₹0</b></span></div></div></div><aside class="tournament-capacity"><div class="capacity-date"><span>${esc(when.month)}</span><b>${esc(when.day)}</b><small>IST / 2026</small></div><div class="capacity-ring" style="--capacity:${pct}"><span><b>${pct}%</b><small>lobby filled</small></span></div><p>${usage.full?'The lobby is at full capacity.':`<b>${usage.left}</b> ${esc(usage.unit)} left to claim.`}</p>${mine&&t.status==='Draft'?`<a class="button" href="#host-controls">Publish tournament${ic('arrow')}</a>`:`<a class="button${open(t)&&!usage.full?'':' secondary'}" href="#registration">${open(t)&&!usage.full?'Secure your slot':'View event details'}${ic('arrow')}</a>`}</aside></div></section>`;
    const tools=kit.eventTools({t,u,saved:isSaved,hasScores:board.summary.scoredMatches>0});
    const draftNotice=mine&&t.status==='Draft'?`<p class="notice warn" role="status">${ic('alert')}<span><b>This tournament is still a draft</b> — players cannot see it on the Tournament page yet. Publish it in the control room below and it will appear at <b>registration start (${date(registrationStart(t)||t.deadline)})</b>, stay open until <b>registration end (${date(t.deadline)})</b>, and the first match is on match day (${date(t.starts)}). <a href="#host-controls">Publish tournament</a></span></p>`:'';
    // Share link + link-preview meta: short /t/<code> URL players can tap from
    // WhatsApp/Telegram/X, with the tournament's own title, dates and banner
    // image unfurled by chat apps when the link is pasted.
    const shareCode=String(t.code||'').toUpperCase();
    const sharePath=shareCode?`/t/${shareCode}`:`/tournaments/${t.id}`;
    const shareUrl=`${baseUrl}${sharePath}`;
    const shareMaps=tournamentMatchMaps(t),shareCount=Number(t.match_count);
    const sharePlan=shareCount>=1?` · ${shareCount} match${shareCount===1?'':'es'}${shareMaps.length?` on ${shareMaps.join(', ')}`:''}`:'';
    const shareReg=isRegistrationOpen(t,now())?`Registration open until ${date(t.deadline)}`:t.status==='Published'&&registrationStart(t)>now()?`Registration opens ${date(registrationStart(t))}`:t.status==='Draft'?'Tournament details on BlazeZoneX':`First match ${date(t.starts)}`;
    const shareText=`${t.title} — Free Fire ${t.mode} tournament by ${orgDisplay(t)}${sharePlan} · ${shareReg} · First match ${date(t.starts)}. Join free on BlazeZoneX:`;
    const sharePanel=`<section class="share-panel panel" aria-label="Share this tournament"><div class="share-panel-copy"><p class="eyebrow">${ic('share')}Share tournament</p><h3>Send this lobby to your squad</h3><p>One tap opens the full tournament — format, maps, schedule and registration. The short link is easy to paste in WhatsApp, Telegram or anywhere else.</p></div><div class="share-panel-actions"><p class="share-link-row"><span class="share-link-url">${esc(shareUrl)}</span><button type="button" class="btn-sm" data-copy="${esc(shareUrl)}" aria-label="Copy share link for ${esc(t.title)}">${ic('link')}<span>Copy link</span></button></p><div class="share-buttons"><a class="btn-sm" href="https://wa.me/?text=${encodeURIComponent(shareText+' '+shareUrl)}" target="_blank" rel="noopener noreferrer">${ic('message')}<span>WhatsApp</span></a><a class="btn-sm" href="https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}" target="_blank" rel="noopener noreferrer">${ic('send')}<span>Telegram</span></a><a class="btn-sm" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener noreferrer"><span class="share-x" aria-hidden="true">X</span><span>Post to X</span></a>${kit.shareButton(sharePath,t.title,'Share')}</div></div></section>`;
    const shareMeta={metaTitle:`${t.title} · BlazeZoneX`,metaDesc:`Free Fire ${t.mode} tournament by ${orgDisplay(t)}${sharePlan} · ${shareReg} · First match ${date(t.starts)}. Free entry — register on BlazeZoneX.`,metaImage:`/tournament-share.jpg?v=${version('tournament-share.jpg')}`,metaAlt:`${t.title} — Free Fire ${t.mode} tournament on BlazeZoneX`,metaType:'article',metaImageWidth:1280,metaImageHeight:720};
    return show(draftNotice+tournamentHero+codeStrip+tools+sharePanel
     +`<nav class="detail-nav" aria-label="Tournament sections"><a href="#overview">Overview</a><a href="#participants">Participants</a><a href="#schedule">Match schedule</a><a href="#standings">Standings</a></nav>`
     +`<div class="detail-overview" id="overview"><article class="card event-brief"><div class="card-kicker"><span class="card-icon">${ic('grid')}</span><div><p class="eyebrow">Tournament brief</p><h2>Built for your next big play.</h2></div></div><p class="prose">${esc(t.description)}</p>${stats}<div class="lobby-meter"><div class="meter-meta"><span>Lobby capacity</span><b>${usage.used} / ${usage.capacity} ${esc(usage.unit)}</b></div><div class="meter"><div style="width:${pct}%"></div></div></div><p class="format-line">${ic(fmt.kind==='solo'?'user':'users')}<span>${esc(fmt.formatLabel)}</span></p><div class="host-by"><span class="card-meta">Official host</span><div class="host-by-line"><b>${esc(orgDisplay(t))}</b>${profile(t.organizer,t.handle)}</div></div>${creatorLinks(t)}${t.reason?`<p class="notice warn">${ic('alert')}<span>Cancellation reason: ${esc(t.reason)}</span></p>`:''}<div class="registration-box" id="registration"><p class="eyebrow">Player check-in</p>${joinBox}</div></article><aside class="card rules-card"><span class="rules-number" aria-hidden="true">RULES / 01</span><span class="card-icon">${ic('shield')}</span><p class="eyebrow">Fair play protocol</p><h2>Format &amp; arena rules</h2><p class="prose">${esc(t.rules)}</p><div class="rules-foot">${ic('check')}Host-reviewed · Audited results</div>${u&&t.status!=='Draft'?report('tournament:'+key):''}</aside></div>`
     +tv.participantsSection({t,usage,teams,rosterByTeam,members,slots})
     +tv.scheduleSection({t,matches,rooms,results,teamResults,mine,joined})
     +tv.leaderboardSection({t,board})
     +(mine?tv.hostControls({t,fmt,usage,u,approved,canManage:approved||t.status!=='Draft',next,matches,rooms,teams,rosterByTeam,members,results,teamResults}):''),shareMeta);
   }
   if(page==='dashboard'||page==='organizer'||page==='admin'){
    if(!u)return go('/login');
    const dashStats=await get("SELECT (SELECT count(*) FROM registrations WHERE uid=?) joined,(SELECT count(*) FROM members WHERE uid=? AND status='member') squads,(SELECT count(*) FROM results WHERE uid=?) played,(SELECT coalesce(sum(score),0) FROM results WHERE uid=?) points",u.id,u.id,u.id,u.id);
    const joined=Number(dashStats.joined)||0,squadCount=Number(dashStats.squads)||0,played=Number(dashStats.played)||0,points=Number(dashStats.points)||0;
    const orgAccount=hasOrganizerAccess(u),approvedOrg=cups.isApprovedOrganizer(u);
    const avatar=`<span class="avatar xl" style="--avatar-hue:${hueFor(u.handle)}" aria-hidden="true">${esc(initials(u.org_name||u.name))}</span>`;
    const roleChip=`<span class="badge open">${esc(u.role)}</span>${u.org_name?` <span class="badge ${approvedOrg?'open':'muted'}">${approvedOrg?'Approved host':'Host locked'}</span>`:''}`;
    const quick=pairs=>`<div class="quick-stats">${pairs.map(([label,value],i)=>`<div class="quick quick-${i+1}"><span class="quick-index">0${i+1}</span><b>${value}</b><span>${label}</span></div>`).join('')}</div>`;
    // TEMP-GUILD-LOCK: the "Host tournaments" become-organizer entry stays admin-only.
    const hostCta=page==='organizer'?'':approvedOrg?'<a class="button" href="/organizer#new">Create tournament</a>':hasPlayerAccess(u)&&(!TEMP_ORGANIZERS_ADMIN_ONLY||tempIsAdmin(u))?`<a class="button secondary" href="/organizer">${orgAccount?(u.org_name?'Organizer access':'Complete organizer setup'):'Host tournaments'}</a>`:'';
    const workspaceCta=page!=='organizer'&&orgAccount&&(approvedOrg||!hasPlayerAccess(u))?`<a class="button secondary" href="/organizer">${approvedOrg?'Organizer workspace':'Organizer access'}</a>`:'';
    const squadCta=hasPlayerAccess(u)?`<a class="button secondary" href="/squads">${ic('users')}SquadLink &amp; recruitment</a>`:'';
    const dashboardCta=page==='admin'?`<a class="button secondary" href="/dashboard">${ic('user')}Player dashboard</a>`:'';
    const dashActions=`<div class="dash-actions">${dashboardCta}${page==='admin'&&u.role==='admin'?`<a class="button secondary" href="#managed-tournaments">${ic('trash')}Manage tournaments</a>`:''}<a class="button secondary" href="/calendar.ics" download>${ic('calendar')}My calendar (.ics)</a><a class="button secondary" href="/players/${esc(u.handle)}">View public profile</a><a class="button secondary" href="/info/contact">Report an issue</a><a class="button" href="/tournaments">Find tournaments</a>${hostCta}${workspaceCta}${squadCta}${page!=='admin'&&hasStaffAccess(u)?`<a class="button secondary" href="/admin">${u.role==='admin'?'Admin console':'Staff console'}</a>`:''}</div>`;
    const nextStepList=[];
    if(orgAccount&&!approvedOrg)nextStepList.push([u.org_status==='pending'?'Organizer request under review':'Complete organizer setup',u.org_status==='pending'?'Your hosting request is awaiting an admin decision. Open the organizer workspace to check its status.':'Finish your permanent organizer profile and send an access request to the platform admin.','/organizer',u.org_status==='pending'?'Check request status':'Open organizer setup','आयोजक अनुरोध की स्थिति आयोजक कार्यक्षेत्र में देखें।']);
    if(hasPlayerAccess(u)){
     if(!u.ff_uid||!u.game_role)nextStepList.push(['Complete your player profile','Add your Free Fire UID and primary role so teams and organizers know who is joining.','/dashboard#profile','Edit profile','अपनी खिलाड़ी प्रोफ़ाइल में Free Fire UID और मुख्य भूमिका जोड़ें।']);
     if(!joined)nextStepList.push(['Find your first tournament','Filter to open lobbies with available slots. Every listed tournament is free to enter.','/tournaments?state=Registration+open&amp;slots=1','Browse open lobbies','खुली प्रतियोगिताएँ देखें—सभी सूचीबद्ध प्रतियोगिताएँ निःशुल्क हैं।']);
     if(!squadCount)nextStepList.push(['Find a squad','Browse recruiting teams by role, format, and language.','/squads?recruiting=1','Explore squads','भूमिका और भाषा के अनुसार भर्ती कर रहे स्क्वॉड खोजें।']);
    }
    const nextStepsPanel=nextStepList.length?`<section class="panel next-step-panel"><div class="section-head compact"><div><p class="eyebrow">Your next plays</p><h2>Quick start</h2><p>Small steps you can do now. These suggestions update as your profile and activity change.</p></div></div><div class="grid two">${nextStepList.slice(0,3).map(([title,copy,href,label])=>`<article class="card step"><span class="step-num">Recommended</span><h3>${title}</h3><p>${copy}</p><a class="section-link" href="${href}">${label}${ic('arrow')}</a></article>`).join('')}</div><details class="dashboard-hindi"><summary>हिंदी में त्वरित शुरुआत · Quick start in Hindi</summary><ul lang="hi">${nextStepList.slice(0,3).map(item=>`<li>${item[4]||'अपना अगला कदम चुनने के लिए ऊपर दिए गए लिंक खोलें।'}</li>`).join('')}</ul></details></section>`:'';
    const calendarHelp=`<aside class="panel calendar-help"><div><p class="eyebrow">Stay in sync</p><h2>Calendar reminders</h2><p>Download “My calendar (.ics)” above and add the private feed to a calendar app. It includes event and match reminders where the app supports them. BlazeZoneX does not send email or push notifications.</p></div><details><summary>हिंदी में · Hindi</summary><p lang="hi">अपनी निजी कैलेंडर फ़ाइल डाउनलोड करके कैलेंडर ऐप में जोड़ें। ऐप के अनुसार प्रतियोगिता और मैच के रिमाइंडर दिखेंगे। BlazeZoneX ईमेल या पुश नोटिफ़िकेशन नहीं भेजता।</p></details></aside>`;
    if(page==='admin'){
     if(!['admin','moderator'].includes(u.role))fail('Access denied.',403);
     // Admin slot sheet: /admin/tournaments/<id> — every slot of one tournament.
     if(key==='tournaments'&&sub){
      const sheet=await slotSheet(sub);
      if(!sheet)fail('Tournament not found.',404);
      const {t,usage,slots}=sheet;
      return show(`<a class="back-link" href="/admin#managed-tournaments">${ic('chevronLeft')}Back to admin console</a>
       <div class="heading admin-slot-heading"><span class="heading-code">BZX // ADMIN</span><p class="eyebrow">Admin / lobby slots</p><h1>Slot list</h1><p class="lede">${esc(t.title)} · ${esc(usage.formatLabel)} · ${esc(t.status)} · starts ${date(t.starts)}</p></div>
       <div class="admin-slot-actions"><a class="section-link" href="/tournaments/${esc(t.id)}">Open the public tournament page${ic('arrow')}</a></div>
       <p class="notice">${ic('grid')}<span>${usage.isTeams?`Each slot is one ${esc(usage.noun)} of ${usage.teamSize} players — the number its captain picks when registering.`:usage.isRandom?'Each slot is one player position. Open-for-random entries are grouped automatically after joining.':'Each slot is one player — the number they pick when joining.'} Taken slots show who is in them; open slots are still free.</span></p>
       ${tv.adminSlotSheet({t,usage,slots})}`);
     }
     const isAdmin=u.role==='admin';
     const rows=await all('SELECT * FROM reports WHERE resolved=0 ORDER BY id LIMIT 20 OFFSET ?',offset*20);
     let stats='',orgQueue='',tournamentAdmin='',usersAdmin='',announceAdmin='';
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
      orgQueue=orgViews.adminQueue({pending,approved:approvedList,decided,currentUserId:u.id});

      // Account moderation: ban or restore a member. A ban revokes sessions and
      // releases every lobby slot the account was holding for other players.
      const userQuery=cleanQuery(url.searchParams.get('uq'),40);
      const userRows=await all(`SELECT u.id,u.handle,u.name,u.role,u.banned,u.ban_reason,u.banned_at,
       (SELECT count(*) FROM registrations r WHERE r.uid=u.id) slots,
       (SELECT count(*) FROM team_members tm WHERE tm.uid=u.id) seats
       FROM users u${userQuery?' WHERE instr(lower(u.handle),lower(?))>0 OR instr(lower(u.name),lower(?))>0':''}
       ORDER BY u.banned DESC,u.created DESC,u.handle LIMIT 25`,...(userQuery?[userQuery,userQuery]:[]));
      const bannedCount=Number((await get('SELECT count(*) n FROM users WHERE banned=1')).n)||0;
      usersAdmin=adminViews.usersSection({rows:userRows,q:userQuery,bannedCount});
      announceAdmin=adminViews.announcementsSection({latest:await get('SELECT title,created FROM announcements ORDER BY id DESC LIMIT 1')});

      // Tournament cleanup console: admins can permanently delete unwanted events
      // (tests, duplicates, spam) and reclaim every dependent row in one transaction.
      const managedFilter=['all','active','completed','drafts'].includes(url.searchParams.get('t'))?url.searchParams.get('t'):'all';
      const managedQuery=cleanQuery(url.searchParams.get('tq'));
      const managedPage=Math.min(500,Math.max(1,parseInt(url.searchParams.get('tp'),10)||1));
      const managedWhere=[],managedArgs=[];
      if(managedFilter==='active')managedWhere.push("t.status IN ('Published','Registration Closed','Ongoing')");
      else if(managedFilter==='completed')managedWhere.push("t.status IN ('Completed','Cancelled')");
      else if(managedFilter==='drafts')managedWhere.push("t.status='Draft'");
      if(managedQuery){
       managedWhere.push("(instr(lower(t.title),lower(?))>0 OR instr(lower(u.name),lower(?))>0 OR instr(lower(coalesce(u.org_name,'')),lower(?))>0)");
       managedArgs.push(managedQuery,managedQuery,managedQuery);
      }
      const managedSql=managedWhere.length?` WHERE ${managedWhere.join(' AND ')}`:'';
      const [managedRows,managedTotal]=await Promise.all([
       all(`SELECT t.id,t.title,t.status,t.mode,t.starts,t.private,u.name organizer,u.org_name,u.handle,(SELECT count(*) FROM registrations r WHERE r.tid=t.id) registered,(SELECT count(*) FROM matches m WHERE m.tid=t.id) matches,(SELECT count(*) FROM results r JOIN matches m ON m.id=r.mid WHERE m.tid=t.id) scores FROM tournaments t JOIN users u ON u.id=t.owner${managedSql} ORDER BY t.created DESC,t.id LIMIT 20 OFFSET ?`,...managedArgs,(managedPage-1)*20),
       get(`SELECT count(*) n FROM tournaments t JOIN users u ON u.id=t.owner${managedSql}`,...managedArgs)
      ]);
      const managedCount=Number(managedTotal?.n)||0;
      const managedLink=pageNo=>{const q=new URLSearchParams();if(managedFilter!=='all')q.set('t',managedFilter);if(managedQuery)q.set('tq',managedQuery);if(pageNo>1)q.set('tp',pageNo);const qs=q.toString();return `/admin${qs?'?'+esc(qs):''}#managed-tournaments`;};
      const managedPager=`<nav class="pager" aria-label="Tournament cleanup pagination">${managedPage>1?`<a href="${managedLink(managedPage-1)}">${ic('chevronLeft')}Previous</a>`:''}${managedRows.length===20?`<a href="${managedLink(managedPage+1)}">Next${ic('chevronRight')}</a>`:''}</nav>`;
      tournamentAdmin=`<section id="managed-tournaments" class="admin-manage"><div class="section-head"><div><p class="eyebrow">Admin / cleanup</p><h2>Manage tournaments</h2><p>Permanently delete unwanted events. Every match, room credential, named team, registration, score row and linked report is removed in one transaction and the database space is released — so this is the safe way to clean up test or duplicate lobbies.</p></div><span class="chip">${managedCount} ${managedCount===1?'event':'events'}</span></div>
       <form class="panel filters admin-manage-filters" method="get" action="/admin"><label class="field"><span>Search tournaments</span><input name="tq" type="search" maxlength="60" value="${esc(managedQuery)}" placeholder="Title, host or organizer"></label><label class="field"><span>Status</span><select name="t">${[['all','All statuses'],['active','Live &amp; upcoming'],['completed','Completed &amp; cancelled'],['drafts','Drafts only']].map(([value,label])=>`<option value="${value}"${managedFilter===value?' selected':''}>${label}</option>`).join('')}</select></label><button class="btn secondary">Filter tournaments</button></form>
       ${managedRows.length?`<div class="table-wrap"><table class="data admin-manage-table"><caption class="sr-only">Tournaments available for permanent deletion</caption><thead><tr><th scope="col">Tournament</th><th scope="col">Host</th><th scope="col">Status</th><th scope="col">Starts</th><th scope="col" class="num">Stored data</th><th scope="col">Slots</th><th scope="col">Delete</th></tr></thead><tbody>${managedRows.map(t=>`<tr><td><b>${t.status==='Draft'?esc(t.title):`<a class="manage-title" href="/tournaments/${esc(t.id)}">${esc(t.title)}</a>`}</b><small class="table-handle">${esc(t.mode)}${Number(t.private)===1?' · Private':''}</small></td><td>${esc(orgDisplay(t))}<small class="table-handle">@${esc(t.handle)}</small></td><td><span class="badge ${statusClass(t.status)}">${esc(t.status)}</span></td><td>${date(t.starts)}</td><td class="num mono-cell">${Number(t.registered)||0} entries · ${Number(t.matches)||0} matches · ${Number(t.scores)||0} scores</td><td><a class="btn-sm" href="/admin/tournaments/${esc(t.id)}">${ic('grid')}Slot list</a></td><td><form class="manage-delete" method="post" action="/admin/tournaments/delete"><input type="hidden" name="id" value="${esc(t.id)}"><input type="hidden" name="tp" value="${managedPage}"><label class="check"><input type="checkbox" name="confirm" value="yes" required aria-label="Confirm permanently deleting ${esc(t.title)}"> Confirm</label><button class="btn-sm danger">${ic('trash')}Delete</button></form></td></tr>`).join('')}</tbody></table></div><p class="admin-manage-note">${ic('alert')}<span>Deletion cannot be undone. Cancel an event first if you only want to stop it accepting entries.</span></p>${managedPager}`:empty(managedQuery||managedFilter!=='all'?'No tournaments match':'No tournaments yet',managedQuery||managedFilter!=='all'?'Try a different search or status filter.':'Published tournaments will appear here for review.','trophy')}</section>`;
     }
     return show(`${adminViews.codeRain()}<section class="dash-hero admin-dash"><span class="dash-watermark" aria-hidden="true">CTRL</span><div class="dash-id">${avatar}<div><p class="eyebrow">Protected / ${isAdmin?'platform admin':'staff'}</p><h1>${isAdmin?'Admin console':'Moderation'}</h1><p class="card-meta">${esc(u.name)} ${roleChip} <span>${isAdmin?'Compete, recruit, host, approve organizers and review reports.':'Review reports and record your actions. Organizer approvals are admin-only.'}</span></p><p class="console-prompt" aria-hidden="true">bzx@arena:~$&nbsp;<i></i></p></div></div></section>
      ${dashActions}${stats}${adminViews.terminalPanel({role:u.role})}${usersAdmin}${announceAdmin}${orgQueue}${tournamentAdmin}
      <section><div class="section-head"><div><p class="eyebrow">Moderation</p><h2>Open reports</h2></div></div>${rows.length?`<div class="stack">${rows.map(r=>`<article class="card"><div class="card-top"><span class="chip">${esc(r.target)}</span><span class="badge danger">Open report</span></div><p class="prose">${esc(r.body)}</p>${form('/admin/'+r.id,r.target.startsWith('post:')?'<label class="check"><input type="checkbox" name="hide" value="yes"> Hide post</label>':'','Resolve report','inline primary')}</article>`).join('')}</div>`:empty('No open reports','New reports will appear here.','flag')}${pager(20,rows)}</section>
      ${isAdmin?`<section><div class="section-head"><div><p class="eyebrow">Audit log</p><h2>Recent activity</h2></div></div><div class="table-wrap"><table class="data"><thead><tr><th scope="col">Action</th><th scope="col">Target</th><th scope="col">When</th></tr></thead><tbody>${(await all('SELECT * FROM audit ORDER BY created DESC LIMIT 30')).map(a=>`<tr><td>${esc(a.action)}</td><td class="num mono-cell">${esc(a.target)}</td><td class="num">${date(a.created)}</td></tr>`).join('')||'<tr><td colspan="3">No recorded actions.</td></tr>'}</tbody></table></div></section>`:''}`);
    }
    if(page==='organizer'){
     const intro=heading('HOST TOURNAMENTS','Organizer workspace','Official Solo, Duo and Squad custom lobbies — with admin-approved hosts, joined-only Room ID & password delivery and mode-specific leaderboards.','tournaments.jpg');
     if(!orgAccount){
      // TEMP-GUILD-LOCK: non-admins see the paused notice instead of the setup form.
      return show(intro+(hasPlayerAccess(u)?(TEMP_ORGANIZERS_ADMIN_ONLY&&!tempIsAdmin(u)?orgViews.organizerPaused():orgViews.upgradeIntro()):`<article class="card"><p class="prose">Staff accounts manage platform approvals and moderation from the staff console.</p><a class="button secondary" href="/admin">Open console</a></article>`));
     }
     // TEMP-GUILD-LOCK: only the admin completes organizer-name setup right now.
     if(!u.org_name)return show(dashActions+intro+(TEMP_ORGANIZERS_ADMIN_ONLY&&!tempIsAdmin(u)?orgViews.organizerPaused():orgViews.upgradeIntro({admin:u.role==='admin'})));
     const [rows,stat]=await Promise.all([list('t.owner=?',[u.id],offset*12),get(`SELECT (SELECT count(*) FROM tournaments WHERE owner=?) total,(SELECT count(*) FROM tournaments WHERE owner=? AND status IN ('Published','Registration Closed','Ongoing')) active,(SELECT count(*) FROM tournaments WHERE owner=? AND status='Completed') done,(SELECT count(*) FROM registrations r JOIN tournaments t ON t.id=r.tid WHERE t.owner=?) signups`,u.id,u.id,u.id,u.id)]);
     if(!approvedOrg){
      const request=await get('SELECT * FROM organizer_requests WHERE uid=? ORDER BY created DESC LIMIT 1',u.id);
      const existing=Number(stat.total)?`<section><div class="section-head"><div><p class="eyebrow">Existing events</p><h2>My tournaments</h2><p>You can finish or cancel already-published events while new creation and publishing stay locked.</p></div></div>${tiles(rows,'',{viewer:u})}${pager(12,rows)}</section>`:'';
      return show(dashActions+orgViews.accessGate({u,request})+existing);
     }
     const quota=await cups.dailyUsage({get},u.id);
     const previous=await get('SELECT mode,entry_type,description,rules,private,match_count,map_name,match_maps FROM tournaments WHERE owner=? ORDER BY created DESC,id DESC LIMIT 1',u.id);
     const previousMaps=previous?tournamentMatchMaps(previous):[];
     const reuseSettings=previous?`<button type="button" class="btn-sm secondary" data-copy-settings="${esc(JSON.stringify({mode:previous.mode,entry_type:previous.entry_type,description:previous.description,rules:previous.rules,private:!!Number(previous.private),match_count:previous.match_count||'',...Object.fromEntries(previousMaps.slice(0,6).map((mp,i)=>[`match_map_${i+1}`,mp]))}))}">Reuse settings from your last tournament</button><span class="card-meta" role="status" data-settings-status></span>`:'';
     const wizardForm=`<form class="panel form primary tournament-wizard" method="post" action="/tournaments" data-tournament-wizard>
      <div class="wizard-locale"><p class="card-meta">Take it one step at a time. This creates a private draft; you can review it before publishing.</p><details><summary>हिंदी में सहायता · Hindi help</summary><p lang="hi">हर चरण में जानकारी भरें। यह पहले एक निजी ड्राफ़्ट बनाएगा; प्रकाशित करने से पहले आप इसकी समीक्षा कर सकते हैं। पिछली प्रतियोगिता की सेटिंग दोबारा इस्तेमाल कर सकते हैं, लेकिन शीर्षक और तारीखें फिर से भरें।</p></details></div>
      <div class="wizard-progress"><span class="wizard-progress-bar"><i data-wizard-progress></i></span><p data-wizard-status aria-live="polite">Step 1 of 3 · Basics</p></div>
      <div class="wizard-step" data-wizard-step="0"><p class="eyebrow">Step 1 · Basics</p><h3>Name your tournament and choose a format.</h3>${field('title','Tournament title','text','required maxlength="85" placeholder="e.g. Jaipur Weekend Solo Cup"')}${tv.formatFields()}<p class="card-meta">Solo = 48 individual players. Duo = 24 teams or 48 random players. Squad = 12 teams or 48 random players.</p>${reuseSettings}</div>
      <div class="wizard-step" data-wizard-step="1"><p class="eyebrow">Step 2 · Details</p><h3>Tell players what to expect.</h3><label class="field"><span>Description</span><textarea name="description" required maxlength="1500" placeholder="What makes this tournament special?"></textarea></label><label class="field"><span>Rules</span><textarea name="rules" required maxlength="2000">${esc(DEFAULT_RULES)}</textarea></label><label class="check"><input type="checkbox" name="private" value="yes"> Private tournament — hidden from listings, findable only by code</label></div>
      <div class="wizard-step" data-wizard-step="2"><p class="eyebrow">Step 3 · Schedule</p><h3>Set registration, matches and map.</h3>${tv.scheduleFields()}<p class="notice">${ic('clock')}<span>Times use India Standard Time (IST). The tournament becomes visible at registration start, registration closes at registration end, and you schedule each match time/map after publishing.</span></p><details><summary>हिंदी में समय संबंधी सहायता · Hindi timing help</summary><p lang="hi">पंजीकरण शुरू होने का समय, पंजीकरण बंद होने का समय और पहले मैच का समय IST में दर्ज करें। क्रम यही रहे: पंजीकरण शुरू &lt; पंजीकरण बंद &lt; पहला मैच।</p></details><p class="card-meta">After saving, open the draft to review the details and publish when everything is ready.</p></div>
      <div class="wizard-controls"><button type="button" class="btn-sm secondary" data-wizard-back hidden>Back</button><span class="wizard-control-spacer"></span><button type="button" class="btn-sm secondary" data-wizard-next hidden>Continue</button><button type="submit" class="btn">Create private draft</button></div>
     </form>`;
     const hostGuide=`<section class="panel host-guide"><div class="section-head compact"><div><p class="eyebrow">Host checklist</p><h2>From draft to final score</h2><p>Keep control at each step. Review details before publishing; only joined players can see sent room credentials.</p></div><a class="section-link" href="/info/toolkit">Host tools &amp; help${ic('arrow')}</a></div><ol class="host-flow"><li><b>Draft</b><span>Set your format, rules and IST schedule.</span></li><li><b>Review &amp; publish</b><span>Check capacity and dates before opening registration.</span></li><li><b>Schedule &amp; share</b><span>Add matches and send room details to registered players.</span></li><li><b>Finish &amp; score</b><span>Mark matches finished, then enter or import verified scores.</span></li></ol><details><summary>हिंदी में होस्ट करने के चरण · Host steps in Hindi</summary><ol lang="hi"><li>ड्राफ़्ट में प्रारूप, नियम और IST समय भरें।</li><li>तारीख़ और क्षमता जाँचकर प्रतियोगिता प्रकाशित करें।</li><li>मैच जोड़ें और रूम विवरण केवल पंजीकृत खिलाड़ियों को भेजें।</li><li>मैच समाप्त चिह्नित करें और सत्यापित स्कोर दर्ज या आयात करें।</li></ol></details></section>`;
     const createPanel=`<section class="panel console" id="new"><div><p class="eyebrow">New event · ${quota.used}/${quota.limit} created today (IST)</p><h2>Create tournament</h2><p>Draft first, review, then publish. Official capacities stay fixed by format.</p></div>${quota.left?wizardForm:`<p class="notice warn">${ic('clock')}<span>Daily creation limit reached (${quota.used}/${quota.limit} today, IST). New slots open after midnight IST.</span></p>`}</section>`;
     return show(`<section class="dash-hero organizer-dash"><span class="dash-watermark" aria-hidden="true">OPS</span><div class="dash-id">${avatar}<div><p class="eyebrow">Organizer command center</p><h1>${esc(u.org_name)}</h1><p class="card-meta">${esc(u.name)} · @${esc(u.handle)} ${roleChip}</p></div></div>${orgViews.readonlyOrg(u)}${dashActions}${quick([['Events created',Number(stat.total)||0],['Active now',Number(stat.active)||0],['Completed',Number(stat.done)||0],['Created today (IST)',`${quota.used}/${quota.limit}`],['Total signups',Number(stat.signups)||0]])}</section>
      ${hostGuide}${createPanel}
      <section><div class="section-head"><div><p class="eyebrow">Workspace</p><h2>My tournaments</h2></div></div>${tiles(rows,'Create your first tournament above.',{viewer:u})}${pager(12,rows)}</section>`);
    }
    const activeFilter="('Published','Registration Closed','Ongoing')";
    const [rows,invites,sentRequests,squadList,activeJoined,lobbyTeams,lobbyMatches,savedRows]=await Promise.all([
     list('EXISTS (SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?)',[u.id],offset*12),
     all("SELECT m.sid,s.name FROM members m JOIN squads s ON s.id=m.sid WHERE m.uid=? AND m.status='pending' AND m.invited=1 ORDER BY s.name",u.id),
     all("SELECT m.sid,s.name FROM members m JOIN squads s ON s.id=m.sid WHERE m.uid=? AND m.status='pending' AND m.invited=0 ORDER BY s.name",u.id),
     all("SELECT m.sid,s.name,s.owner FROM members m JOIN squads s ON s.id=m.sid WHERE m.uid=? AND m.status='member' ORDER BY s.name LIMIT 20",u.id),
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
     ) upcoming WHERE rn=1`,u.id),
     all(`SELECT t.id,t.title,t.mode,t.status,t.starts,u.name organizer,u.org_name FROM saved_tournaments st JOIN tournaments t ON t.id=st.tid JOIN users u ON u.id=t.owner WHERE st.uid=? AND t.private=0 AND t.status<>'Draft' ORDER BY CASE t.status WHEN 'Ongoing' THEN 0 WHEN 'Published' THEN 1 ELSE 2 END,t.starts LIMIT 8`,u.id)
    ]);
    const teamByTid=new Map(lobbyTeams.map(x=>[x.tid,x.name])),matchByTid=new Map(lobbyMatches.map(x=>[x.tid,x]));
    const lobbyItems=activeJoined.map(t=>{
     const nm=matchByTid.get(t.id),sent=!!nm&&Number(nm.sent)===1;
     return {...t,teamName:teamByTid.get(t.id)||'',nextMatch:nm?{title:nm.title,starts:nm.starts,sent,room_id:sent?nm.room_id:'',room_pass:sent?nm.room_pass:''}:null};
    });
    const invitePanel=invites.length?`<section class="panel invites" id="squad-invites"><div><p class="eyebrow">Squad invites</p><h2>${invites.length} squad${invites.length===1?'':'s'} want${invites.length===1?'s':''} you</h2></div>${invites.map(i=>`<div class="row"><span class="row-lead"><a class="person" href="/squads/${esc(i.sid)}">${esc(i.name)}</a></span><span class="actions">${form(`/squads/${i.sid}/accept`,'','Accept','inline primary')}${form(`/squads/${i.sid}/leave`,'','Decline','inline')}</span></div>`).join('')}</section>`:'';
    const sentPanel=sentRequests.length?`<section class="panel invites" id="join-requests"><div><p class="eyebrow">SquadLink</p><h2>My join requests</h2><p class="card-meta">${sentRequests.length} request${sentRequests.length===1?'':'s'} waiting on a captain. Once approved, you join the roster and come off the free-agent board.</p></div>${sentRequests.map(i=>`<div class="row"><span class="row-lead"><a class="person" href="/squads/${esc(i.sid)}">${esc(i.name)}</a></span><span class="actions">${form(`/squads/${i.sid}/leave`,'','Withdraw request','inline')}</span></div>`).join('')}</section>`:'';
    const squadPanel=squadList.length?`<section class="panel invites"><div><p class="eyebrow">My squads</p><h2>You are on ${squadList.length} roster${squadList.length===1?'':'s'}</h2></div>${squadList.map(i=>`<div class="row"><span class="row-lead"><a class="person" href="/squads/${esc(i.sid)}">${esc(i.name)}</a>${i.owner===u.id?'<span class="badge open">Captain</span>':''}</span><span class="actions"><a class="btn-sm" href="/squads/${esc(i.sid)}">Open squad page</a></span></div>`).join('')}</section>`:'';
    const updates=[
     ...(invites.length?[{label:`${invites.length} squad invite${invites.length===1?'':'s'} waiting`,href:'#squad-invites'}]:[]),
     ...(sentRequests.length?[{label:`${sentRequests.length} squad join request${sentRequests.length===1?'':'s'} awaiting review`,href:'#join-requests'}]:[]),
     ...lobbyItems.filter(t=>t.nextMatch?.sent||t.starts>now()&&t.starts-now()<72*3600000).slice(0,4).map(t=>({label:t.nextMatch?.sent?`Room details ready · ${t.title}`:`Upcoming tournament · ${t.title}`,href:`/tournaments/${encodeURIComponent(t.id)}`}))
    ].slice(0,5);
    const updatesPanel=`<section class="panel updates-panel"><div class="section-head compact"><div><p class="eyebrow">Your updates</p><h2>What needs your attention</h2></div><span class="badge ${updates.length?'open':'muted'}">${updates.length?`${updates.length} update${updates.length===1?'':'s'}`:'All caught up'}</span></div>${updates.length?`<ul class="update-list">${updates.map(item=>`<li>${ic('clock')}<a href="${item.href}">${esc(item.label)}</a></li>`).join('')}</ul>`:'<p class="card-meta">New invitations, room-ready status and tournaments starting soon will appear here.</p>'}</section>`;
    return show(`<section class="dash-hero"><span class="dash-watermark" aria-hidden="true">HQ</span><div class="dash-id">${avatar}<div><p class="eyebrow">Player headquarters</p><h1>Welcome back, ${esc(u.name)}.</h1><p class="card-meta">@${esc(u.handle)} ${roleChip} <span>${joined} tournament${joined===1?'':'s'} joined</span></p></div></div>${dashActions}${quick([['Tournaments',joined],['Squads',squadCount],['Matches scored',played],['Career points',points]])}</section>
     ${nextStepsPanel}${updatesPanel}${tv.joinedLobbyPanel(lobbyItems)}${calendarHelp}${kit.savedPanel(savedRows)}
     <div class="dash-cols"><div class="dash-col">${invitePanel}${sentPanel}${squadPanel}<section><div class="section-head"><div><p class="eyebrow">History</p><h2>My registrations</h2></div><a class="section-link" href="/tournaments">Find more${ic('arrow')}</a></div>${tiles(rows,'Join a free tournament to begin your history.',{viewer:u,joinedIds:new Set(rows.map(r=>r.id))})}${pager(12,rows)}</section></div>
     <section class="panel console dash-side" id="profile"><div><p class="eyebrow">Profile</p><h2>Public identity</h2><p>How you appear across the arena.</p></div>${orgViews.readonlyOrg(u)}${form('/profile',`<label class="field"><span>Display name</span><input name="name" required minlength="2" maxlength="50" value="${esc(u.name)}"></label><label class="field"><span>Introduction</span><textarea name="bio" maxlength="300">${esc(u.bio)}</textarea></label><label class="field"><span>Free Fire UID</span><input name="ff_uid" maxlength="24" value="${esc(u.ff_uid)}" placeholder="Your in-game UID"></label>${select('game_role','Primary in-game role',['',...gameRoles],{'':'Not specified',...Object.fromEntries(gameRoles.map(r=>[r,r]))},u.game_role||'')}<label class="field"><span>Instagram (optional)</span><input name="instagram" maxlength="64" value="${esc(u.instagram)}" placeholder="insta handle"></label><label class="field"><span>YouTube channel (optional)</span><input name="youtube" type="url" maxlength="200" value="${esc(u.youtube)}" placeholder="https://youtube.com/@yourchannel"></label>`,'Save profile','panel form primary')}</section></div>`);
   }
   if(page==='players'&&key){
    const p=await get('SELECT id,name,handle,bio,created,role,ff_uid,game_role,instagram,youtube,org_name,org_status FROM users WHERE handle=?',key);
    if(!p)fail('Profile not found.',404);
    const isOrg=!!p.org_name||p.role==='organizer',dualCareer=isOrg&&hasPlayerAccess(p);
    const historyWhere=dualCareer?"t.reg_starts<=? AND t.status<>'Draft' AND t.private=0 AND (t.owner=? OR (t.status='Completed' AND EXISTS(SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?)))":isOrg?"t.reg_starts<=? AND t.owner=? AND t.status<>'Draft' AND t.private=0":"t.reg_starts<=? AND t.status='Completed' AND t.private=0 AND EXISTS(SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?)";
    const [rows,memberships,career,viewerJoined]=await Promise.all([
     list(historyWhere,dualCareer?[now(),p.id,p.id]:[now(),p.id],offset*12),
     all("SELECT s.id,s.name FROM members m JOIN squads s ON s.id=m.sid WHERE m.uid=? AND m.status='member' ORDER BY s.name LIMIT 20",p.id),
     playerCareer(p.id),
     u?all('SELECT tid FROM registrations WHERE uid=?',u.id):[]
    ]);
    const orgLine=p.org_name?`<p class="card-meta">${ic('lock')} Organizer name: <b>${esc(p.org_name)}</b> · Contact: ${esc(p.name)} ${p.org_status==='approved'?'<span class="badge open">Approved host</span>':''}</p>`:'';
    return show(`<section class="dash-hero"><div class="dash-id"><span class="avatar xl" style="--avatar-hue:${hueFor(p.handle)}" aria-hidden="true">${esc(initials(p.org_name||p.name))}</span><div><p class="eyebrow">Public profile</p><h1>${esc(p.org_name||p.name)}</h1><p class="card-meta">@${esc(p.handle)} <span class="badge open">${esc(p.role)}</span> <span>Free Fire · Joined ${esc(p.created.slice(0,10))}</span></p>${orgLine}</div></div></section><article class="card"><h2 class="card-title">Player profile</h2><p class="prose">${esc(p.bio)||'No introduction yet.'}</p>${p.game_role||p.ff_uid?`<p class="card-meta">${p.game_role?`<span class="badge open">${esc(p.game_role)}</span> `:''}${p.ff_uid?uidLink(p.ff_uid,'Free Fire UID ·'):''}</p>`:''}${creatorLinks(p)}<h3>Squads</h3>${memberships.length?`<ul class="chips">${memberships.map(s=>`<li><a class="person" href="/squads/${esc(s.id)}">${esc(s.name)}</a></li>`).join('')}</ul>`:'<p>No public squad memberships.</p>'}</article>${(!isOrg||dualCareer)?kit.careerPanel(career):''}<section><div class="section-head"><div><p class="eyebrow">History</p><h2>${dualCareer?'Hosted &amp; played events':isOrg?'Events organized':'Tournaments'}</h2></div></div>${tiles(rows,'No public tournament history yet.',{viewer:u||null,joinedIds:new Set(viewerJoined.map(r=>r.tid))})}${pager(12,rows)}</section>`);
   }
   if(page==='squads'){
    if(!key){
     const filters=['TRUE'],args=[],q=cleanQuery(url.searchParams.get('q')),language=cleanQuery(url.searchParams.get('language'),30),m=url.searchParams.get('mode'),role=url.searchParams.get('role');
     if(q){filters.push('(instr(lower(s.name),lower(?))>0 OR instr(lower(s.description),lower(?))>0 OR instr(lower(s.looking_for),lower(?))>0 OR instr(lower(s.play_time),lower(?))>0)');args.push(q,q,q,q);}
     if(language){filters.push('instr(lower(s.language),lower(?))>0');args.push(language);}
     if(modes.includes(m)){filters.push('s.mode=?');args.push(m);}
     if(gameRoles.includes(role)){filters.push('s.looking_for=?');args.push(role);}
     if(url.searchParams.has('recruiting'))filters.push("s.recruiting=1 AND (SELECT count(*) FROM members WHERE sid=s.id AND status='member')<s.capacity");
     const roleSql=gameRoles.includes(role)?' AND u.game_role=?':'',roleArgs=roleSql?[role]:[],playerUser=hasPlayerAccess(u);
     const [agents,mySquadRows,myLftRow,rows,myMemberRows]=await Promise.all([
      all(`SELECT u.id,u.name,u.handle,u.bio,u.ff_uid,u.game_role,u.instagram FROM users u WHERE ${playerRoleSql('u.role')} AND u.lft=1${roleSql} AND NOT EXISTS(SELECT 1 FROM members m WHERE m.uid=u.id AND m.status='member') ORDER BY u.created DESC,u.handle LIMIT 12`,...roleArgs),
      playerUser?all("SELECT s.id,s.name,s.recruiting,s.capacity,CASE WHEN s.owner=? THEN 1 ELSE 0 END mine,(SELECT count(*) FROM members m WHERE m.sid=s.id AND m.status='member') count FROM squads s WHERE s.owner=? OR EXISTS(SELECT 1 FROM members j WHERE j.sid=s.id AND j.uid=? AND j.status='member') ORDER BY mine DESC,s.name,s.id",u.id,u.id,u.id):Promise.resolve([]),
      playerUser?get('SELECT lft FROM users WHERE id=?',u.id):Promise.resolve(null),
      squadRows(filters.join(' AND '),args,offset*12),
      playerUser?all('SELECT sid,status,invited FROM members WHERE uid=?',u.id):Promise.resolve([])
     ]);
     const memberBySid=new Map(myMemberRows.map(m=>[m.sid,m]));
     // A player can only captain a squad while they are in none: an owned squad
     // or an active roster spot both hide the create form.
     const owned=mySquadRows.filter(s=>Number(s.mine)===1),inSquad=mySquadRows.length>0;
     const mySquads=owned.filter(s=>s.recruiting&&s.count<s.capacity),myLft=myLftRow?.lft||0;
     const recruitmentFields=select('looking_for','Role needed (optional)',['',...gameRoles],{'':'Any role / not specified',...Object.fromEntries(gameRoles.map(r=>[r,r]))})+field('play_time','Scrim schedule (optional)','text','maxlength="80" placeholder="Mon–Thu · 20:30 IST"');
     const squadConsole=!playerUser?'':inSquad?`<section class="panel console" id="my-squad"><div><p class="eyebrow">Recruitment</p><h2>Your squad</h2><p>${owned.length?(owned.length===1?'You already own a squad. Delete it from its settings before creating a new one.':'You already own squads. Delete your existing squads from their settings before creating a new one.'):'You are already on a squad roster, so the create-squad option stays hidden. Leave that squad from its page if you want to captain your own.'}</p></div><div>${mySquadRows.map(s=>`<div class="row"><span class="row-lead"><a class="person" href="/squads/${esc(s.id)}">${esc(s.name)}</a><span class="badge ${Number(s.mine)===1?(s.recruiting&&s.count<s.capacity?'open':'muted'):'muted'}">${Number(s.mine)===1?(s.recruiting&&s.count<s.capacity?'Recruiting':'Closed'):'Member'}</span></span><span class="actions"><span class="card-meta">${s.count}/${s.capacity} members</span><a class="btn-sm" href="/squads/${esc(s.id)}">${Number(s.mine)===1?'Manage squad':'Open squad'}</a></span></div>`).join('')}</div><p class="card-meta">The create-squad option appears only while you are not part of any squad.</p></section>`:`<section class="panel console" id="create-squad"><div><p class="eyebrow">Recruitment</p><h2>Create a squad</h2><p>One squad per captain — add the role and schedule you need so compatible players can find you.</p></div>${form('/squads',field('name','Squad name')+area('description','Description',600)+field('language','Language','text','required maxlength="30"')+select('mode','Mode',modes)+field('capacity','Maximum members','number','required min="2" max="12" value="4"')+recruitmentFields,'Create squad','panel form primary')}</section>`;
     const filterBar=`<form class="panel filters squad-filters">${field('q','Keyword','search',`maxlength="60" value="${esc(q)}" placeholder="Name, role or schedule"`)}${field('language','Language','text',`maxlength="30" value="${esc(language)}"`)}${select('mode','Mode',['All',...modes],undefined,m||'All')}${select('role','Role match',['All',...gameRoles],undefined,gameRoles.includes(role)?role:'All')}<label class="check"><input name="recruiting" type="checkbox" ${url.searchParams.has('recruiting')?'checked':''}> Recruiting only</label><button class="btn secondary">Search</button></form>${q||language||m||gameRoles.includes(role)||url.searchParams.has('recruiting')?`<p class="filter-note">Matching ${esc([q,language,m,gameRoles.includes(role)?role+' role':'',url.searchParams.has('recruiting')?'Recruiting':''].filter(Boolean).join(' · '))} <a href="/squads">Clear</a></p>`:''}`;
     const squadHow=`<section class="panel squad-how" aria-label="How SquadLink works"><div><p class="eyebrow">How SquadLink works</p><h2>Three steps to your next lineup.</h2></div><ol class="how-steps"><li><b>Find a squad</b> that fits your role, language and schedule</li><li><b>Send a join request</b> — captains can also recruit you from the free-agent board</li><li><b>The captain approves</b> — you join the roster and your free-agent listing closes</li></ol></section>`;
    const agentBoard=agents.length||playerUser?`<section><div class="section-head"><div><p class="eyebrow">Free agents</p><h2>Players looking for a team</h2><p>${gameRoles.includes(role)?`Showing open ${esc(role)} players and squads recruiting that role.`:'Open players — captains can recruit them in one tap, or send your own join request to any recruiting squad below.'}</p></div>${playerUser&&myLft?`<div class="actions">${form('/lft','<input type="hidden" name="off" value="1">','Stop looking for a team','inline')}<a class="btn-sm" href="/squads?recruiting=1">Find a squad to join</a></div>`:''}</div>${playerUser&&!myLft?`<details class="lft-form"><summary><span class="lft-ic">${ic('users')}</span><span>I am open to recruitment</span><span class="lft-hint">UID · role · optional Instagram</span></summary>${form('/lft',`<p class="card-meta">Show recruiters how to reach you. Your UID and in-game role are required — Instagram is optional.</p><div class="lft-fields">${field('ff_uid','Free Fire UID','text','required maxlength="24" placeholder="Your in-game UID"')}${select('game_role','My in-game role',gameRoles,undefined,u.game_role||'Flex')}${field('instagram','Instagram (optional)','text','maxlength="64" placeholder="insta handle"')}</div>`,'Join the free agents board','panel form primary')}</details>`:''}${agents.length?`<div class="grid">${agents.map(a=>`<article class="card agent"><div class="post-head">${profile(a.name,a.handle)}</div><p class="agent-info">${a.game_role?`<span class="badge open">${esc(a.game_role)}</span>`:''}${a.ff_uid?uidLink(a.ff_uid):''}${a.instagram?`<a class="ig-link" href="https://instagram.com/${esc(a.instagram)}" rel="noreferrer noopener" target="_blank">@${esc(a.instagram)}</a>`:''}</p><p class="card-meta">${esc(a.bio)||'Ready to compete.'}</p>${mySquads.length?`<div class="actions">${mySquads.map(s=>form(`/squads/${s.id}/invite`,`<input type="hidden" name="player" value="${a.id}">`,`Recruit → ${esc(s.name)}`,'inline primary')).join('')}</div>`:'<p class="card-meta">Squad owners can recruit free agents here.</p>'}</article>`).join('')}</div>`:empty('No matching free agents',gameRoles.includes(role)?`No open ${role} players right now. Clear the role filter to see every free agent.`:'Players who flip “open to recruitment” land on this board.','users')}</section>`:'';
     return show(heading('FIND YOUR TEAM','SquadLink','Find Free Fire teammates who play the way you do.','squads.jpg')+filterBar+squadHow+agentBoard+`<section class="squad-directory"><div class="section-head"><div><p class="eyebrow">Open rosters</p><h2>Find your next lineup.</h2><p>Every squad has a different rhythm. Find the one that plays like you.</p></div><span class="chip">${rows.length} squad${rows.length===1?'':'s'} found</span></div>${rows.length?`<div class="grid">${rows.map(x=>squadCard(x,memberBySid.get(x.id))).join('')}</div>`:empty('No squads found',playerUser&&inSquad?'Try different filters to find more rosters.':'Try different filters or create a squad to recruit teammates.','users')}${pager(12,rows)}</section>${squadConsole}`);
    }
    const s=await get("SELECT s.*,(SELECT count(*) FROM members WHERE sid=s.id AND status='member') n FROM squads s WHERE id=?",key);if(!s)fail('Squad not found.',404);
    const mine=s.owner===u?.id,[rows,membership]=await Promise.all([
     all("SELECT u.id,u.name,u.handle,u.game_role,m.status,m.invited FROM members m JOIN users u ON m.uid=u.id WHERE sid=? AND (m.status='member' OR ?=1) ORDER BY u.handle LIMIT 50 OFFSET ?",key,Number(mine),offset*50),
     u?get('SELECT status,invited FROM members WHERE sid=? AND uid=?',key,u.id):Promise.resolve(null)
    ]),n=s.n;
    const roster=rows.filter(r=>r.status==='member'),requests=mine?rows.filter(r=>r.status!=='member'):[];
    const squadHero=`<section class="squad-profile-hero"><div class="squad-hero-emblem" style="--avatar-hue:${hueFor(s.name+s.id)}" aria-hidden="true"><span>${esc(initials(s.name))}</span>${s.recruiting&&n<s.capacity?'<i></i>':''}</div><div class="squad-hero-copy"><a class="back-link" href="/squads">${ic('chevronLeft')}Back to SquadLink</a><p class="eyebrow">SquadLink / ${esc(s.mode)} roster</p><h1>${esc(s.name)}</h1><div class="squad-hero-meta"><span>${esc(s.language)}</span><span>${n}/${s.capacity} players</span>${s.looking_for?`<span>Needs ${esc(s.looking_for)}</span>`:''}${s.play_time?`<span>${esc(s.play_time)}</span>`:''}<span class="badge ${s.recruiting&&n<s.capacity?'open':'muted'}">${s.recruiting&&n<s.capacity?'Recruiting now':'Roster closed'}</span></div></div><div class="squad-capacity"><b>${n}<small> / ${s.capacity}</small></b><span>Squad strength</span><div class="meter"><div style="width:${Math.min(100,Math.round(100*n/Math.max(1,s.capacity)))}%"></div></div></div></section>`;
    const squadJoinActions=!u?`<a class="button secondary" href="/login?next=${encodeURIComponent(`/squads/${key}`)}">Sign in to request a tryout</a>`:hasPlayerAccess(u)?(mine?`<div class="squad-role-note"><span class="badge open">You're the captain</span><p class="card-meta">This is your squad — manage recruitment, requests and settings below.</p></div>`:membership&&membership.status==='member'?`<div class="squad-role-note joined-note"><span class="badge open">You're in</span><div><b>You're on the ${esc(s.name)} roster.</b><p class="card-meta">This is the squad you joined — you can leave at any time.</p></div>${form(`/squads/${key}/leave`,'','Leave squad','inline danger')}</div>`:membership&&membership.status==='pending'&&Number(membership.invited)===1?`<div class="squad-role-note"><span class="badge open">Squad invitation</span><p class="card-meta">The captain invited you to join this squad.</p>${form(`/squads/${key}/accept`,'','Accept invitation','inline primary')}${form(`/squads/${key}/leave`,'','Decline','inline')}</div>`:membership&&membership.status==='pending'?`<div class="squad-role-note"><span class="badge muted">Request sent</span><p class="card-meta">The captain is reviewing your join request.</p>${form(`/squads/${key}/leave`,'','Withdraw request','inline')}</div>`:s.recruiting&&n<s.capacity?`<div class="squad-role-note"><span class="badge open">Recruiting now</span><p class="card-meta">Send a join request and the captain will review it.</p>${form(`/squads/${key}/request`,'','Request to join','inline primary')}</div>`:`<div class="squad-role-note"><span class="badge muted">Roster closed</span><p class="card-meta">This squad is not accepting join requests right now.</p></div>`):'';
    return show(squadHero+`<div class="event-tools squad-tools">${kit.shareButton(`/squads/${s.id}`,s.name,'Share squad')}</div><div class="squad-detail-grid"><article class="card squad-manifesto"><p class="eyebrow">Squad manifesto</p><h2>Built together.<br>Playing to win.</h2><p class="prose">${esc(s.description)}</p>${squadJoinActions}${u?report('squad:'+key):''}</article><aside class="squad-protocol"><span>${ic('shield')}</span><p class="eyebrow">The squad code</p><h3>One comms channel.<br>One shared ambition.</h3><p>Good rotations start with great teammates. Respect the grind and play as one.</p></aside></div><section><div class="section-head"><div><p class="eyebrow">Active lineup</p><h2>Meet the roster</h2></div><span class="chip">${n}/${s.capacity} locked in</span></div>${roster.length?`<div class="roster-grid">${roster.map((r,i)=>`<article class="roster-card"><span class="roster-number">${String(i+1).padStart(2,'0')}</span>${profile(r.name,r.handle)}<span class="badge ${r.id===s.owner?'open':'muted'}">${r.id===s.owner?'Captain':esc(r.game_role||'Player')}</span>${u&&r.id===u.id?'<span class="badge open">You</span>':''}</article>`).join('')}</div>`:empty('Roster is forming','The captain is building the starting lineup.','users')}${requests.length?`<div class="request-list"><h3>Pending requests &amp; invitations</h3>${requests.map(r=>`<div class="row"><span class="row-lead">${profile(r.name,r.handle)}<span class="badge muted">${r.invited?'Invited':'Requested'}</span></span><span class="actions">${form(`/squads/${key}/approve`,`<input type="hidden" name="player" value="${r.id}">`,'Approve','inline primary')}${form(`/squads/${key}/remove`,`<input type="hidden" name="player" value="${r.id}">`,'Reject','inline danger')}</span></div>`).join('')}</div>`:''}${mine&&roster.some(r=>r.id!==s.owner)?`<div class="request-list"><h3>Manage active players</h3>${roster.filter(r=>r.id!==s.owner).map(r=>`<div class="row"><span class="row-lead">${profile(r.name,r.handle)}</span>${form(`/squads/${key}/remove`,`<input type="hidden" name="player" value="${r.id}">`,'Remove','inline danger')}</div>`).join('')}</div>`:''}${pager(50,rows)}</section>${mine?`<section class="panel console"><div><p class="eyebrow">Captain’s quarters</p><h2>Squad settings</h2></div>${form(`/squads/${key}/edit`,`<label class="field"><span>Name</span><input name="name" value="${esc(s.name)}" required maxlength="60"></label><label class="field"><span>Description</span><textarea name="description" required maxlength="600">${esc(s.description)}</textarea></label>${select('looking_for','Role needed (optional)',['',...gameRoles],{'':'Any role / not specified',...Object.fromEntries(gameRoles.map(r=>[r,r]))},s.looking_for||'')}${field('play_time','Scrim schedule (optional)','text',`maxlength="80" value="${esc(s.play_time||'')}" placeholder="Mon–Thu · 20:30 IST"`)}<label class="check"><input type="checkbox" name="recruiting" value="yes" ${s.recruiting?'checked':''}> Open recruitment</label>`,'Save squad')}<div class="danger-zone"><div><p class="eyebrow danger-eyebrow">Danger zone</p><h3>Disband squad</h3><p class="card-meta">Permanently deletes this squad, removes every member and cancels pending requests and invitations. Once deleted, you can create a new squad.</p></div>${form(`/squads/${key}/delete`,`<label class="check"><input type="checkbox" name="confirm" value="yes" required> I understand this permanently deletes ${esc(s.name)}</label>`,'Delete squad','form danger')}</div></section>`:''}`);
   }
   if(page==='rankings'){
    const type=url.searchParams.get('type')==='organizers'?'organizers':'players',format=url.searchParams.get('mode')||'',activeMode=modes.includes(format)?format:'';
    const [rows,comparison]=await Promise.all([rank(type,offset*20,20,activeMode),type==='players'?playerComparison(url.searchParams.get('p1'),url.searchParams.get('p2'),activeMode):Promise.resolve({rows:[],message:''})]);
    const top=offset===0?rows.slice(0,3):[],splitTable=offset===0&&rows.length>3,tableRows=splitTable?rows.slice(3):rows;
    const modeParam=activeMode?`&mode=${encodeURIComponent(activeMode)}`:'';
    const exportParams=new URLSearchParams({type});if(activeMode)exportParams.set('mode',activeMode);
    const podium=top.length===3?`<div class="rankings-podium" aria-label="Top three ${type}">${[top[1],top[0],top[2]].map((r,i)=>{const rankNo=[2,1,3][i];return `<a class="rank-champion rank-${rankNo}" href="/players/${esc(r.handle)}"><span class="champion-crown">${rankNo===1?ic('trophy'):`0${rankNo}`}</span><span class="champion-avatar" style="--avatar-hue:${hueFor(r.handle)}">${esc(initials(r.name))}</span><b>${esc(r.name)}</b><small>@${esc(r.handle)}</small><strong>${fmtCount(r.score)} ${type==='players'?'points':'completed'}</strong><span class="champion-base">RANK 0${rankNo}</span></a>`;}).join('')}</div>`:'';
    return show(heading('HALL OF FAME / SEASON 01',type==='players'?'The ones who<br><em>refuse to lose.</em>':'The hosts behind<br><em>every great game.</em>',type==='players'?'Official points from completed public tournaments. Every placement. Every elimination. Every point earned.':'Recognizing approved organizers whose completed tournaments keep the circuit moving.','rankings.jpg')
     +`<div class="ranking-toolbar"><div class="tabs"><a href="/rankings${activeMode?'?mode='+encodeURIComponent(activeMode):''}"${type==='players'?' class="on" aria-current="page"':''}>${ic('user')}Top players</a><a href="/rankings?type=organizers${modeParam}"${type==='organizers'?' class="on" aria-current="page"':''}>${ic('shield')}Top organizers</a></div><span class="season-chip"><i></i>Season 01 · Live standings</span></div>`
     +`<div class="ranking-tools"><form class="ranking-format-form" method="get" action="/rankings"><input type="hidden" name="type" value="${type}">${select('mode','Circuit format',['All',...modes],undefined,activeMode||'All')}<button class="btn-sm" type="submit">Filter standings</button></form><a class="btn-sm" href="/rankings.csv?${esc(exportParams.toString())}" download>${ic('download')}Export top 50 CSV</a></div>`
     +(type==='players'?kit.comparisonPanel({p1:comparison.p1||'',p2:comparison.p2||'',mode:activeMode,rows:comparison.rows,message:comparison.message}):'')
     +podium+`<section class="standings-section"><div class="section-head compact"><div><p class="eyebrow">Official circuit table${activeMode?' · '+esc(activeMode):''}</p><h2>${splitTable?'Chasing the throne':'Competitive standings'}</h2></div><span class="table-hint">Ties: ${type==='players'?'eliminations, then username':'username'}</span></div>${tableRows.length?`<div class="table-wrap ranking-table-wrap"><table class="data ranking-table"><thead><tr><th scope="col">Position</th><th scope="col">${type==='players'?'Contender':'Organizer'}</th>${type==='players'?'<th scope="col" class="num">Matches</th><th scope="col" class="num">Eliminations</th>':''}<th scope="col" class="num">${type==='players'?'Circuit points':'Events completed'}</th><th scope="col"><span class="sr-only">Profile</span></th></tr></thead><tbody>${tableRows.map((r,i)=>{const rankNo=offset*20+i+(splitTable?4:1);return `<tr><td class="num"><span class="table-rank">${String(rankNo).padStart(2,'0')}</span></td><td>${profile(r.name,r.handle)}<small class="table-handle">@${esc(r.handle)}</small></td>${type==='players'?`<td class="num">${fmtCount(r.played)}</td><td class="num">${fmtCount(r.kills)}</td>`:''}<td class="num score-cell"><b>${fmtCount(r.score)} ${type==='players'?'points':'completed'}</b></td><td class="num"><a class="row-arrow" href="/players/${esc(r.handle)}" aria-label="View ${esc(r.name)}">${ic('arrow')}</a></td></tr>`;}).join('')}</tbody></table></div>`:!top.length?empty('The leaderboard is waiting',activeMode?`No completed public ${activeMode} results yet. Try another format.`:'Official standings appear after the first completed tournament.','chart'):''}${pager(20,rows)}</section>`);
   }
   if(page==='community'){
    const feedQuery=cleanQuery(url.searchParams.get('q')),rows=await posts(12,offset*12,feedQuery),video=process.env.CROWNREIGN_VIDEO_ID;if(key)fail('Not found.',404);
    const composer=u?`<section class="community-composer"><div><span class="composer-avatar avatar" style="--avatar-hue:${hueFor(u.handle)}">${esc(initials(u.name))}</span><div><p class="eyebrow">Open comms / @${esc(u.handle)}</p><h2>What’s the play?</h2><p>Share a clutch, find a lobby or celebrate your squad.</p></div></div>${form('/community',`<label class="field"><span class="sr-only">Write a post</span><textarea name="body" required maxlength="500" placeholder="Drop your match story here…"></textarea></label><div class="composer-foot"><span>500 characters · Keep it respectful</span></div>`,'Broadcast to the arena','form primary')}</section>`:`<section class="community-join"><div>${ic('message')}<span><b>Your voice belongs in the arena.</b> Sign in to share highlights and connect with contenders.</span></div><a class="button" href="/login">Join the conversation${ic('arrow')}</a></section>`;
    return show(heading('THE COMMS / COMMUNITY','More than matches.<br><em>This is our culture.</em>','Clutch moments, squad stories, creator drops and the people who make every tournament worth playing.','community.jpg')+`<form class="community-search" action="/community" method="get" role="search">${ic('search')}<label class="sr-only" for="feed-q">Search community posts</label><input id="feed-q" name="q" type="search" maxlength="60" value="${esc(feedQuery)}" placeholder="Search stories, @handles or topics…"><button class="btn-sm">Search feed</button>${feedQuery?'<a class="btn-sm" href="/community">Clear</a>':''}</form><div class="community-layout"><div class="community-main">${composer}<section><div class="section-head compact"><div><p class="eyebrow">Live from the circuit</p><h2>Community feed</h2></div><span class="season-chip"><i></i>Open channel</span></div>${rows.length?`<div class="community-feed">${rows.map(post).join('')}</div>`:empty(feedQuery?'No matching posts':'Start the conversation',feedQuery?`Nothing in the public feed matches “${esc(feedQuery)}”.`:'Be the first player to drop a story in the arena.','message')}${pager(12,rows)}</section></div><aside class="community-side"><article class="card creator-spotlight"><span class="spotlight-label" aria-hidden="true">Creator spotlight</span><span class="card-icon">${ic('play')}</span><p class="eyebrow">On the big screen</p><h2>CrownReign<br>Gaming</h2><p>Big plays, bigger energy. Meet the creators bringing the circuit to life.</p>${/^[\w-]{11}$/.test(video||'')?`<a class="button" href="https://www.youtube.com/watch?v=${video}" rel="noreferrer noopener" target="_blank">Watch on YouTube${ic('arrow')}</a>`:'<p class="card-meta">New creator drops are coming soon.</p>'}</article><article class="community-code"><p class="eyebrow">The arena code</p><h3>Play loud.<br>Respect louder.</h3><ul class="ticks"><li>${ic('check')}Celebrate the play, not the put-down</li><li>${ic('check')}No cheats, hate or harassment</li><li>${ic('check')}Keep private room details private</li></ul><a class="section-link" href="/info/guidelines">Read full guidelines${ic('arrow')}</a></article></aside></div>`);
   }
   if(page==='info'){
    const info={
     about:{title:'About BlazeZoneX',desc:'India’s independent Free Fire community and competitive tournament network.',lead:'Built for the players who queue up with something to prove.',body:'BlazeZoneX brings free custom-room tournaments, transparent standings, squad recruitment and community conversation into one connected arena.',points:['Free entry on every published tournament','Audited match sheets and public competitive records','Approved organizers with permanent public identities','Independent and community-led — not affiliated with Garena']},
     toolkit:{title:'Competitor Toolkit',desc:'Practical tools for match planning, roster recruitment, host operations and competitive analysis.',lead:'Less tab juggling. More time in the game.',body:'Every tool works with real BlazeZoneX records. Public downloads exclude private events and room credentials; roster files and host score templates require the tournament owner’s account.',points:['Search everything with Ctrl/⌘ + K: public events, squads, players, organizers and guides','Save tournaments across devices and download one personal calendar for joined, hosted and saved events','Compare two player handles by points, eliminations, match volume and points per match; filter standings by Solo, Duo or Squad','Hosts can export check-in rosters, download exact score-sheet templates and validate bulk CSV imports through the official scoring engine']},
     guidelines:{title:'Community Guidelines',desc:'Play fiercely. Compete fairly. Respect every person in the lobby.',lead:'Great competition needs a standard worth protecting.',body:'Do not harass other users, impersonate organizers, cheat, team with rival entries or share private information. Emulator use, hacks and unsportsmanlike collusion have no place in the circuit.',points:['Use only the game and device setup allowed by tournament rules','Keep room credentials inside your registered roster','Celebrate the play without personal attacks or hate','Report suspicious scores or conduct to moderation']},
     privacy:{title:'Privacy Policy',desc:'Clear information about what stays private and what appears in the arena.',lead:'Your account is yours. Your competitive record is public.',body:'Email addresses are used for account sign-in and are never shown publicly. Passwords are stored as salted hashes. Your handle, profile, posts, rosters and tournament activity may be visible to other players.',points:['Never post Room IDs, passwords or personal contact details publicly','Free Fire UIDs and optional social links appear only where you choose to share them','Private tournaments stay out of public listings and are shared by code or direct link','Moderation reports are visible to authorized staff only']},
     terms:{title:'Terms of the Arena',desc:'Simple rules for an open, free and trustworthy competitive network.',lead:'Free to enter. Fair by design.',body:'Participation is free. Organizers may not collect entry fees, offer cash prizes through the platform or publish misleading event details. Players and hosts are responsible for accurate profiles, rosters and match information.',points:['One owned squad per player account','Organizer names are permanent after setup','Publishing requires platform admin approval','Fraudulent activity can lead to access revocation or removal']},
     contact:{title:'Contact & Reports',desc:'Bring a tournament, player, squad or post issue directly to moderation.',lead:'Help us keep the circuit clean.',body:'Use the moderation report form with the tournament code, player handle and a clear description of what happened. Never include room passwords or sensitive personal information in a report. For a technical issue, include the page path, what you were trying to do, the exact error text and the approximate time in IST; we do not attach private account or room data automatically.',points:['Include the relevant tournament code or public handle','For technical issues, share the page path, action, exact error and time in IST','Describe the steps to reproduce the problem without private credentials','For a specific post, squad or tournament, use its on-page report form']}
    };
    if(!Object.hasOwn(info,key))fail('Not found.',404);const item=info[key];
    const links=[['about','Our story'],['toolkit','Competitor Toolkit'],['guidelines','Fair play code'],['privacy','Privacy'],['terms','Terms of arena'],['contact','Contact & reports']];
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
 return createApp(onVercel?':memory:':(process.env.DB_PATH||'blazezonex.sqlite'),origin,{pool,readOnly:onVercel&&!pool,adminEmail:process.env.ADMIN_EMAIL||'',intelligenceMaintenance:parseMaintenanceFlag(process.env.PLAYER_INTELLIGENCE_MAINTENANCE),basicProfileEnabled:parseBasicProfileFlag(process.env.BASIC_PROFILE_ENABLED)});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const {server}=configuredApp();server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('BlazeZoneX ready'));}

let deploymentServer;
export default function handler(req,res){
 deploymentServer??=configuredApp().server;
 deploymentServer.emit('request',req,res);
}
