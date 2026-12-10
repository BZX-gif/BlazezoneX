import {deploymentPool,makeDatabase} from './database.mjs';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const derive=promisify(scrypt), now=Date.now, id=randomUUID;
const esc=(s='')=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hash=s=>createHash('sha256').update(s).digest('hex');
const date=n=>new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(n)+' IST';
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const text=(f,k,max,min=1)=>{const v=(f.get(k)||'').trim();if(v.length<min||v.length>max)fail(`Check ${k}: expected ${min}–${max} characters.`);return v;};
const num=(f,k,min,max)=>{const v=Number(text(f,k,10));if(!Number.isInteger(v)||v<min||v>max)fail(`Check ${k}: expected ${min}–${max}.`);return v;};
const time=(f,k)=>{const v=text(f,k,16,16);const d=Date.parse(v+'+05:30');if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v)||!Number.isFinite(d))fail('Enter a valid date and time in IST.');return d;};
const modes=['Solo','Duo','Squad'];
const mode=f=>{const v=text(f,'mode',8);if(!modes.includes(v))fail('Select a mode.');return v;};
const options=values=>values.map(v=>`<option>${esc(v)}</option>`).join('');
const field=(name,label,type='text',attrs='required maxlength="120"')=>`<label>${label}<input name="${name}" type="${type}" ${attrs}></label>`;
const area=(name,label,max)=>`<label>${label}<textarea name="${name}" required maxlength="${max}"></textarea></label>`;
const select=(name,label,values)=>`<label>${label}<select name="${name}">${options(values)}</select></label>`;
const form=(action,body,label,cls='panel form')=>`<form class="${cls}" method="post" action="${action}">${body}<button>${label}</button></form>`;
const empty=(title,body,icon='◇')=>`<div class="empty"><span>${icon}</span><h3>${title}</h3><p>${body}</p></div>`;
const heading=(tag,title,desc)=>`<div class="heading"><small>${tag}</small><h1>${title}</h1><p>${desc}</p></div>`;
const nav=[['/','Home','⌂'],['/tournaments','Tournaments','♜'],['/squads','Squads','♧'],['/rankings','Rankings','▥'],['/community','Community','◈']];
const logo='<a class="brand" href="/"><i>ϟ</i>BLAZEZONE<b>X</b></a>';
function layout(path,u,body){return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BlazeZoneX · The Gaming Arena</title><link rel="stylesheet" href="/style.css"><body><header>${logo}<nav aria-label="Main navigation">${nav.map(([href,label,icon])=>`<a class="${path===href?'current':''}" href="${href}"><span>${icon}</span>${label}</a>`).join('')}</nav><div class="account">${u?`<a href="/dashboard">Dashboard</a>${form('/logout','','Sign out','inline')}`:'<a href="/login">Sign in</a><a class="button" href="/signup">Join now ↗</a>'}</div></header><main>${body}</main><footer>${logo}<p>Independent gaming community. Not affiliated with Garena.</p><div>${[['about','About'],['guidelines','Community Guidelines'],['privacy','Privacy Policy'],['terms','Terms of Service'],['contact','Contact / Report an Issue']].map(([p,l])=>`<a href="/info/${p}">${l}</a>`).join('')}</div></footer></body></html>`;}
export function createApp(file=':memory:', origin='', {readOnly=false,pool}={}){
 const db=pool?null:new DatabaseSync(file);db?.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');db?.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 const {get,all,run,atomic}=makeDatabase(db,pool);
 const audit=(u,action,target)=>run('INSERT INTO audit VALUES(?,?,?,?,?)',id(),u.id,action,target,now());
 const own=(item,u)=>{if(!item)fail('Not found.',404);if(item.owner!==u.id)fail('You do not have permission to manage this item.',403);};
 const open=t=>t.status==='Published'&&now()<t.deadline&&now()<t.starts;
 const tournament=(tid)=>get('SELECT t.*,u.name organizer,u.handle,(SELECT count(*) FROM registrations WHERE tid=t.id) registered FROM tournaments t JOIN users u ON u.id=t.owner WHERE t.id=?',tid);
 const card=t=>`<article class="panel tile"><div class="tile-top"><small>FREE FIRE / ${esc(t.mode)}</small><span class="badge">${open(t)?(t.registered<t.capacity?'REGISTRATION OPEN':'FULL'):t.status==='Published'?'REGISTRATION CLOSED':esc(t.status)}</span></div><h3><a href="/tournaments/${t.id}">${esc(t.title)}</a></h3><p>By ${esc(t.organizer)} · ${date(t.starts)}</p><div class="meter"><div style="width:${100*t.registered/t.capacity}%"></div></div><div class="tile-top"><span>${t.registered} / ${t.capacity} registered</span><span>${t.capacity-t.registered} slots left</span></div></article>`;
 const list=(where,params=[],offset=0,order='starts,id')=>all(`SELECT t.*,u.name organizer,(SELECT count(*) FROM registrations WHERE tid=t.id) registered FROM tournaments t JOIN users u ON t.owner=u.id WHERE ${where} ORDER BY ${order} LIMIT 12 OFFSET ?`,...params,offset);
 const rank=(type,offset=0)=>type==='organizers'?all("SELECT u.name,u.handle,count(*) score FROM tournaments t JOIN users u ON u.id=t.owner WHERE status='Completed' GROUP BY u.id ORDER BY score DESC,u.handle LIMIT 20 OFFSET ?",offset):all("SELECT u.name,u.handle,sum(r.score) score FROM results r JOIN users u ON u.id=r.uid JOIN matches m ON m.id=r.mid JOIN tournaments t ON t.id=m.tid WHERE t.status='Completed' GROUP BY u.id ORDER BY score DESC,u.handle LIMIT 20 OFFSET ?",offset);
 const tiles=(rows,msg)=>rows.length?`<div class="grid">${rows.map(card).join('')}</div>`:empty('No tournaments yet',msg,'♜');
 const report=target=>`<details><summary>Report an issue</summary>${form('/report',`<input type="hidden" name="target" value="${esc(target)}">${area('reason','Reason',500)}`,'Submit report')}</details>`;
 const rates=new Map();
 const server=createServer(async(req,res)=>{
  let u,path='/';
  const html=(s,status=200)=>{res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(layout(path,u,(readOnly?'<p class="notice">Read-only preview: accounts and registrations are unavailable on this deployment.</p>':'')+s));};
  const go=(url,cookie)=>{res.writeHead(303,{Location:url,...(cookie?{'Set-Cookie':cookie}:{})});res.end();};
  const secure=origin.startsWith('https:')||req.headers['x-forwarded-proto']==='https';
  const cookie=(value,max)=>`bzx=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${max}${secure?'; Secure':''}`;
  res.setHeader('Content-Security-Policy',"default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors "+(origin?"'none'":'*'));if(origin.startsWith('https:'))res.setHeader('Strict-Transport-Security','max-age=31536000');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  try{
   const url=new URL(req.url,'http://local');path=url.pathname;const [,page,key,sub]=path.split('/');
   const assets={'/style.css':['style.css','text/css'],'/arena.jpg':['arena.jpg','image/jpeg']};
   if(req.method==='GET'&&Object.hasOwn(assets,path)){const [file,mime]=assets[path];res.writeHead(200,{'Content-Type':mime,'Cache-Control':'public, max-age=86400'});return res.end(readFileSync(new URL(`./public/${file}`,import.meta.url)));}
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
   const notice=url.searchParams.has('saved')?'<p class="notice" role="status">Changes saved successfully.</p>':'';
   const show=s=>html(notice+s);
   const offset=(Math.min(1000,Math.max(1,parseInt(url.searchParams.get('p'),10)||1))-1);
   const pager=(size,rows)=>{const link=n=>{const q=new URLSearchParams(url.searchParams);q.set('p',n);return `?${esc(q.toString())}`;};return `<div class="actions">${offset?`<a href="${link(offset)}">← Previous</a>`:''}${rows.length===size?`<a href="${link(offset+2)}">Next →</a>`:''}</div>`;};
   const profile=(name,handle)=>`<a href="/players/${esc(handle)}">${esc(name)}</a>`;
   const posts=(n,off=0)=>all('SELECT p.*,u.name,u.handle FROM posts p JOIN users u ON u.id=p.uid WHERE hidden=0 ORDER BY p.created DESC,p.id LIMIT ? OFFSET ?',n,off);
   const post=p=>`<article class="panel tile"><small>${profile(p.name,p.handle)} · ${date(p.created)}</small><p class="prose">${esc(p.body)}</p>${u?report('post:'+p.id):''}</article>`;
   const squadRows=(where='TRUE',params=[],off=0)=>all(`SELECT s.*,(SELECT count(*) FROM members WHERE sid=s.id AND status='member') count FROM squads s WHERE ${where} ORDER BY count DESC,s.id LIMIT 12 OFFSET ?`,...params,off);
   const squadCard=s=>`<article class="panel tile"><div class="tile-top"><small>FREE FIRE / ${esc(s.mode)}</small><span class="badge">${s.recruiting&&s.count<s.capacity?'RECRUITING':'CLOSED'}</span></div><h3><a href="/squads/${s.id}">${esc(s.name)}</a></h3><p>${esc(s.description)}</p><span>${esc(s.language)} · ${s.count}/${s.capacity} members</span></article>`;
   if(path==='/'){
    const upcoming=(await list("t.status IN ('Published','Registration Closed') AND starts>?",[now()])).slice(0,3),recent=(await list("t.status='Completed'",[],0,"starts DESC,id")).slice(0,3),squads=(await squadRows()).slice(0,3),leaders=(await rank('players')).slice(0,3),news=await posts(3),organizers=await all("SELECT name,handle FROM users WHERE role='organizer' ORDER BY created DESC,id LIMIT 6");
    return show(`<section class="hero"><div class="hero-inner"><div class="eyebrow"><i></i> THE INDEPENDENT ESPORTS ARENA</div><h1>THE NEXT ERA OF<br>GAMING <em>STARTS HERE.</em></h1><p>Discover tournaments. Build your squad. Compete.<br class="desktop"> Make your name known.</p><div class="actions"><a class="button" href="/tournaments">Explore Tournaments <span>↗</span></a><a class="button secondary" href="/community">Join the Community</a></div><div class="hero-foot"><span>◈ &nbsp; FREE FIRE</span><span>INDIA &nbsp; / &nbsp; SEASON 01</span></div></div></section><section class="ecosystem"><div class="section-head"><div><small><i></i> THE COMPETITIVE HUB</small><h2>Tournament Arena</h2><p>Find your next match and make it count.</p></div><a href="/tournaments">View all tournaments ↗</a></div>${tiles(upcoming,'Upcoming events will appear here once organizers publish them.')}</section><section><div class="section-head"><div><small>01 / THE ECOSYSTEM</small><h2>Built for the game.</h2></div></div><div class="grid four">${[['♜','Tournament Arena','Find free events and compete.','tournaments'],['♧','SquadLink','Find your next teammates.','squads'],['▥','Player Rankings','See who is climbing.','rankings'],['◈','Gaming Community','Connect beyond the match.','community']].map(([icon,title,desc,href])=>`<a class="panel tile" href="/${href}"><span class="feature-icon">${icon}</span><h3>${title} ↗</h3><p>${desc}</p></a>`).join('')}</div></section><section><small>02 / RECENT ACTIVITY</small><h2>Completed tournaments</h2>${tiles(recent,'Completed events will appear here.')}</section><section><small>03 / SQUADLINK</small><h2>Discover squads</h2>${squads.length?`<div class="grid">${squads.map(squadCard).join('')}</div>`:empty('No squads yet','Create a squad and open recruitment.','♧')}</section><section><small>04 / THE LEADERBOARD</small><h2>Top players</h2>${leaders.length?leaders.map(x=>`<div class="panel row">${profile(x.name,x.handle)} <span>${x.score} points</span></div>`).join(''):empty('No ranked players yet','Rankings start with completed tournament results.','▥')}</section><section><small>05 / GET STARTED</small><h2>How it works</h2><div class="grid two"><div class="panel tile"><h3>For players</h3><p>Create your profile, find a tournament, and secure a slot.</p></div><div class="panel tile"><h3>For organizers</h3><p>Create an organizer account, publish a free event, and manage matches.</p></div></div></section><section><h2>Organizers</h2>${organizers.length?organizers.map(x=>`<div class="panel row">${profile(x.name,x.handle)}</div>`).join(''):empty('No organizer profiles yet','Public organizer profiles will appear here.')}</section><section><h2>Community highlights</h2>${news.length?`<div class="grid">${news.map(post).join('')}</div>`:empty('Nothing posted yet','Start the conversation in Community.')}</section><section class="panel callout"><small>ENTER THE ARENA</small><h2>YOUR GAME. YOUR SQUAD. YOUR ARENA.</h2><a class="button" href="${u?'/dashboard':'/signup'}">${u?'Go to Dashboard':'Create your free account'} ↗</a></section>`);
   }
   if(page==='signup'||page==='login'){
    if(u)return go('/dashboard');const signup=page==='signup';
    return show(`<div class="narrow">${heading('PLAYER ACCESS',signup?'Join BlazeZoneX':'Welcome back',signup?'Create a free account to enter the arena.':'Sign in to manage your activity.')}${form('/'+page,(signup?field('name','Display name')+field('handle','Username','text','required pattern="[a-zA-Z0-9_]{3,24}"')+select('role','Account type',['player','organizer'])+'<p>Primary game: Free Fire</p>':'')+field('email','Email','email','required maxlength="254" autocomplete="email"')+field('password','Password','password',`required minlength="12" maxlength="128" autocomplete="${signup?'new-password':'current-password'}"`),signup?'Create account':'Sign in')}<p>${signup?'<a href="/login">Already registered? Sign in</a>':'<a href="/signup">New here? Create an account</a>'}</p></div>`);
   }
   if(page==='tournaments'){
    if(!key){const filters=["t.status<>'Draft'"],args=[];const m=url.searchParams.get('mode'),state=url.searchParams.get('state'),org=url.searchParams.get('organizer')?.slice(0,50);if(modes.includes(m)){filters.push('mode=?');args.push(m);}if(state==='Upcoming'){filters.push("t.status IN ('Published','Registration Closed') AND starts>?");args.push(now());}else if(state==='Registration open'){filters.push("t.status='Published' AND deadline>?");args.push(now());}else if(['Ongoing','Completed','Cancelled'].includes(state)){filters.push('t.status=?');args.push(state);}if(org){filters.push('instr(lower(u.name),lower(?))>0');args.push(org);}if(url.searchParams.has('slots'))filters.push('(SELECT count(*) FROM registrations WHERE tid=t.id)<capacity');const rows=await list(filters.join(' AND '),args,offset*12);return show(heading('COMPETE / FREE FIRE','Tournament Arena','Find free tournaments and secure your spot.')+`<form class="panel filters" method="get">${select('mode','Mode',['All',...modes])}${select('state','Status',['All','Upcoming','Registration open','Ongoing','Completed','Cancelled'])}${field('organizer','Organizer','text',`maxlength="50" value="${esc(org||'')}"`)}<label class="check"><input type="checkbox" name="slots" ${url.searchParams.has('slots')?'checked':''}> Slots available</label><button>Filter</button></form>${m||state||org||url.searchParams.has('slots')?`<p>Filters: ${esc([m,state,org,url.searchParams.has('slots')?'Slots available':''].filter(Boolean).join(' · '))} <a href="/tournaments">Clear</a></p>`:''}${tiles(rows,'No public events match your filters.')}${pager(12,rows)}`);}
    const t=await tournament(key),mine=u&&t?.owner===u.id;if(!t||(t.status==='Draft'&&!mine))fail('Tournament not found.',404);
    const members=await all('SELECT u.id,u.handle,u.name FROM registrations r JOIN users u ON u.id=r.uid WHERE tid=? ORDER BY u.handle',key), joined=members.some(x=>x.id===u?.id),matches=await all('SELECT * FROM matches WHERE tid=? ORDER BY starts,id LIMIT 100',key);
    const scores=await all('SELECT u.handle,u.name,sum(r.score) score,sum(r.kills) kills FROM results r JOIN matches m ON m.id=r.mid JOIN users u ON u.id=r.uid WHERE m.tid=? GROUP BY u.id ORDER BY score DESC,kills DESC,u.handle',key);
    const next={Draft:'Published',Published:'Registration Closed','Registration Closed':'Ongoing',Ongoing:'Completed'}[t.status];
    const status=(s,reason='')=>form(`/tournaments/${key}/status`,`<input name="status" type="hidden" value="${s}">${reason}`,s==='Cancelled'?'Cancel tournament':`Move to ${s}`);
    const matchForm=form(`/tournaments/${key}/match`,field('title','Match title')+field('starts','Match start (IST)','datetime-local','required')+area('room','Private room instructions',500)+field('placement','Placement points, comma-separated','text','required maxlength="300" placeholder="12, 9, 8, 7"')+field('kill_points','Points per elimination','number','required min="0" max="100"'),'Create match');
    const resultForm=matches.length&&members.length?form(`/tournaments/${key}/result`,`<label>Match<select name="match">${matches.map(m=>`<option value="${m.id}">${esc(m.title)}</option>`).join('')}</select></label><label>Player<select name="player">${members.map(m=>`<option value="${m.id}">${esc(m.name)} (@${esc(m.handle)})</option>`).join('')}</select></label>`+field('position','Position','number',`required min="1" max="${members.length}"`)+field('kills','Eliminations','number','required min="0" max="100"'),'Save result or correction'):'';
    return show(heading('FREE FIRE / '+esc(t.mode),esc(t.title),`${date(t.starts)} · ${esc(t.status)}`)+`<div class="grid two"><article class="panel tile"><h2>Overview</h2><p class="prose">${esc(t.description)}</p><p>Organizer: ${profile(t.organizer,t.handle)}</p><p>Registration closes ${date(t.deadline)}</p><p>${t.registered}/${t.capacity} registered · ${t.capacity-t.registered} slots left</p>${t.reason?`<p>Cancellation reason: ${esc(t.reason)}</p>`:''}${open(t)?u?.role==='player'?(joined?form(`/tournaments/${key}/leave`,'','Cancel registration','inline'):t.registered<t.capacity?form(`/tournaments/${key}/join`,'','Join tournament','inline'):'<p>Tournament full</p>'):!u?'<a href="/login">Sign in to register ↗</a>':'':'<p>Registration not open</p>'}${joined?'<p class="notice">You are registered.</p>':''}</article><article class="panel tile"><h2>Rules</h2><p class="prose">${esc(t.rules)}</p>${u&&t.status!=='Draft'?report('tournament:'+key):''}</article></div><section><h2>Participants</h2>${members.length?`<ul>${members.map(m=>`<li>${profile(m.name,m.handle)}</li>`).join('')}</ul>`:empty('No participants yet','Registrations will appear here.')}</section><section><h2>Match schedule</h2>${matches.length?matches.map(m=>`<article class="panel tile"><h3>${esc(m.title)}</h3><p>${date(m.starts)}</p>${mine||joined?`<p class="prose">${esc(m.room)}</p>`:''}</article>`).join(''):empty('No matches scheduled','Check back after the organizer publishes a match.')}</section><section><h2>Results & leaderboard</h2><p>Organizer-submitted results; not independently verified. Sorted by total score, then eliminations, then username.</p>${scores.length?scores.map((s,i)=>`<div class="panel row"><span>#${i+1} ${profile(s.name,s.handle)}</span><span>${s.score} points · ${s.kills} eliminations</span></div>`).join(''):empty('No results yet','Results appear after the organizer submits them.')}</section>${mine?`<section><h2>Organizer controls</h2>${next?status(next)+status('Cancelled',area('reason','Cancellation reason',500)):''}${t.status==='Draft'?form(`/tournaments/${key}/edit`,`<label>Title<input name="title" required maxlength="85" value="${esc(t.title)}"></label><label>Description<textarea name="description" required maxlength="1500">${esc(t.description)}</textarea></label><label>Rules<textarea name="rules" required maxlength="2000">${esc(t.rules)}</textarea></label>`,'Save draft'):''}${['Published','Registration Closed','Ongoing'].includes(t.status)&&matches.length<100?matchForm:''}${['Ongoing','Completed'].includes(t.status)?resultForm:''}</section>`:''}`);
   }
   if(page==='dashboard'||page==='organizer'||page==='admin'){
    if(!u)return go('/login');
    if(page==='admin'){
     if(!['admin','moderator'].includes(u.role))fail('Access denied.',403);const rows=await all('SELECT * FROM reports WHERE resolved=0 ORDER BY id LIMIT 20 OFFSET ?',offset*20);
     return show(heading('PROTECTED / STAFF','Moderation','Review reports and record your actions.')+(u.role==='admin'?`<div class="panel tile">${(await Promise.all(['users','tournaments','registrations'].map(async t=>`${(await get(`SELECT count(*) n FROM ${t}`)).n} ${t}`))).join(' · ')} · ${(await get("SELECT count(*) n FROM tournaments WHERE status IN ('Published','Registration Closed','Ongoing')")).n} active tournaments</div>`:'')+(rows.length?rows.map(r=>`<article class="panel tile"><h3>${esc(r.target)}</h3><p>${esc(r.body)}</p>${form('/admin/'+r.id,r.target.startsWith('post:')?'<label class="check"><input type="checkbox" name="hide" value="yes"> Hide post</label>':'','Resolve report')}</article>`).join(''):empty('No open reports','New reports will appear here.'))+pager(20,rows)+(u.role==='admin'?`<section><h2>Recent audit activity</h2>${(await all('SELECT * FROM audit ORDER BY created DESC LIMIT 30')).map(a=>`<div class="panel row">${esc(a.action)} <span>${date(a.created)}</span></div>`).join('')||'<p>No recorded actions.</p>'}</section>`:''));
    }
    if(page==='organizer'){
     if(u.role!=='organizer')fail('Access denied.',403);const rows=await list('t.owner=?',[u.id],offset*12);
     return show(heading('ORGANIZER WORKSPACE','Organizer Dashboard','Create free tournaments and manage your events.')+`<section><h2>Create tournament</h2>${form('/tournaments',field('title','Tournament title','text','required maxlength="85"')+area('description','Description',1500)+select('mode','Game mode',modes)+field('starts','Start (IST)','datetime-local','required')+field('deadline','Registration deadline (IST)','datetime-local','required')+field('capacity','Maximum players','number','required min="2" max="48" value="48"')+area('rules','Rules',2000),'Create draft')}</section><section><h2>My tournaments</h2>${tiles(rows,'Create your first tournament above.')}${pager(12,rows)}</section>`);
    }
    const rows=await list('EXISTS (SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?)',[u.id],offset*12);
    return show(heading('PERSONAL WORKSPACE',`Welcome, ${esc(u.name)}.`,`@${esc(u.handle)} · ${esc(u.role)}`)+`<div class="actions"><a class="button secondary" href="/players/${esc(u.handle)}">View public profile ↗</a>${u.role==='organizer'?'<a class="button" href="/organizer">Organizer Dashboard ↗</a>':''}${['admin','moderator'].includes(u.role)?'<a class="button" href="/admin">Staff console ↗</a>':''}</div><section><h2>Edit profile</h2>${form('/profile',`<label>Display name<input name="name" required minlength="2" maxlength="50" value="${esc(u.name)}"></label><label>Introduction<textarea name="bio" maxlength="300">${esc(u.bio)}</textarea></label>`,'Save profile')}</section><section><h2>My registrations</h2>${tiles(rows,'Join a free tournament to begin your history.')}${pager(12,rows)}</section>`);
   }
   if(page==='players'&&key){const p=await get('SELECT id,name,handle,bio,created,role FROM users WHERE handle=?',key);if(!p)fail('Profile not found.',404);const rows=await list(p.role==='organizer'?"t.owner=? AND t.status<>'Draft'":"t.status='Completed' AND EXISTS(SELECT 1 FROM registrations r WHERE r.tid=t.id AND r.uid=?)",[p.id],offset*12);const memberships=await all("SELECT s.id,s.name FROM members m JOIN squads s ON s.id=m.sid WHERE m.uid=? AND m.status='member' ORDER BY s.name LIMIT 20",p.id);return show(heading('PUBLIC PROFILE',esc(p.name),`@${esc(p.handle)} · Free Fire · Joined ${esc(p.created.slice(0,10))}`)+`<div class="panel tile"><p class="prose">${esc(p.bio)||'No introduction yet.'}</p><h3>Squads</h3>${memberships.map(s=>`<p><a href="/squads/${s.id}">${esc(s.name)}</a></p>`).join('')||'<p>No public squad memberships.</p>'}</div><section><h2>Tournaments</h2>${tiles(rows,'No public tournament history yet.')}${pager(12,rows)}</section>`);}
   if(page==='squads'){
    if(!key){const filters=['TRUE'],args=[];for(const [k,col] of [['q','name'],['language','language']]){const v=url.searchParams.get(k)?.slice(0,60);if(v){filters.push(`instr(lower(${col}),lower(?))>0`);args.push(v);}}const m=url.searchParams.get('mode');if(modes.includes(m)){filters.push('mode=?');args.push(m);}if(url.searchParams.has('recruiting'))filters.push("recruiting=1 AND (SELECT count(*) FROM members WHERE sid=s.id AND status='member')<capacity");const rows=await squadRows(filters.join(' AND '),args,offset*12);
     return show(heading('FIND YOUR TEAM','SquadLink','Find Free Fire teammates who play the way you do.')+`<form class="panel filters">${field('q','Squad name','search',`maxlength="60" value="${esc(url.searchParams.get('q')||'')}"`)}${field('language','Language','text',`maxlength="30" value="${esc(url.searchParams.get('language')||'')}"`)}${select('mode','Mode',['All',...modes])}<label class="check"><input name="recruiting" type="checkbox" ${url.searchParams.has('recruiting')?'checked':''}> Recruiting only</label><button>Search</button></form>${rows.length?`<div class="grid">${rows.map(squadCard).join('')}</div>`:empty('No squads found','Try different filters or create a squad to recruit teammates.','♧')}${pager(12,rows)}${u?.role==='player'?`<section><h2>Create a squad</h2>${form('/squads',field('name','Squad name')+area('description','Description',600)+field('language','Language','text','required maxlength="30"')+select('mode','Mode',modes)+field('capacity','Maximum members','number','required min="2" max="12" value="4"'),'Create squad')}</section>`:''}`);
    }
    const s=await get('SELECT * FROM squads WHERE id=?',key);if(!s)fail('Squad not found.',404);const mine=s.owner===u?.id,rows=(await all("SELECT u.id,u.name,u.handle,m.status FROM members m JOIN users u ON m.uid=u.id WHERE sid=? AND (m.status='member' OR ?=1) ORDER BY u.handle LIMIT 50 OFFSET ?",key,Number(mine),offset*50),n=(await get("SELECT count(*) n FROM members WHERE sid=? AND status='member'",key))).n, membership=u&&await get('SELECT status FROM members WHERE sid=? AND uid=?',key,u.id);
    return show(heading('SQUADLINK / '+esc(s.mode),esc(s.name),`${esc(s.language)} · ${n}/${s.capacity} members`)+`<article class="panel tile"><p class="prose">${esc(s.description)}</p><p>${s.recruiting&&n<s.capacity?'Recruitment open':'Recruitment closed'}</p>${u?.role==='player'&&!mine?(membership?`<p>${esc(membership.status)}</p>${form(`/squads/${key}/leave`,'',membership.status==='member'?'Leave squad':'Withdraw request','inline')}`:s.recruiting&&n<s.capacity?form(`/squads/${key}/request`,'','Request to join','inline'):''):''}${u?report('squad:'+key):''}</article><section><h2>Roster${mine?' & requests':''}</h2>${rows.map(r=>`<div class="panel row"><span>${profile(r.name,r.handle)} · ${r.id===s.owner?'owner':esc(r.status)}</span>${mine&&r.id!==s.owner?`<div class="actions">${r.status==='pending'?form(`/squads/${key}/approve`,`<input type="hidden" name="player" value="${r.id}">`,'Approve','inline'):''}${form(`/squads/${key}/remove`,`<input type="hidden" name="player" value="${r.id}">`,r.status==='pending'?'Reject':'Remove','inline')}</div>`:''}</div>`).join('')}${pager(50,rows)}</section>${mine?`<section><h2>Edit squad</h2>${form(`/squads/${key}/edit`,`<label>Name<input name="name" value="${esc(s.name)}" required maxlength="60"></label><label>Description<textarea name="description" required maxlength="600">${esc(s.description)}</textarea></label><label class="check"><input type="checkbox" name="recruiting" value="yes" ${s.recruiting?'checked':''}> Open recruitment</label>`,'Save squad')}</section>`:''}`);
   }
   if(page==='rankings'){const type=url.searchParams.get('type')==='organizers'?'organizers':'players',rows=await rank(type,offset*20);return show(heading('COMPETITIVE STANDINGS','Rankings',type==='players'?'Player standings sum organizer-submitted scores from completed tournaments. Ties are ordered by username.':'Organizer standings count completed tournaments. Ties are ordered by username.')+`<div class="actions"><a class="button ${type==='players'?'':'secondary'}" href="/rankings">Top Players</a><a class="button ${type==='organizers'?'':'secondary'}" href="/rankings?type=organizers">Top Organizers</a></div><section>${rows.length?rows.map((r,i)=>`<div class="panel row"><span>#${offset*20+i+1} &nbsp; ${profile(r.name,r.handle)}</span><span>${r.score} ${type==='players'?'points':'completed'}</span></div>`).join(''):empty('No standings yet','Standings are calculated only from completed tournaments.','▥')}${pager(20,rows)}</section>`);}
   if(page==='community'){const rows=await posts(12,offset*12),video=process.env.CROWNREIGN_VIDEO_ID;if(key)fail('Not found.',404);return show(heading('BEYOND THE MATCH','Community','Share tournament highlights and connect with other players.')+`${u?form('/community',area('body','Write a post',500),'Publish post'):'<p><a href="/login">Sign in</a> to post.</p>'}<section><h2>Latest posts</h2>${rows.length?`<div class="grid">${rows.map(post).join('')}</div>`:empty('No posts yet','Be the first to share something.','◈')}${pager(12,rows)}</section><section class="panel tile"><small>MEDIA SPOTLIGHT</small><h2>CrownReign Gaming</h2>${/^[\w-]{11}$/.test(video||'')?`<a class="button secondary" href="https://www.youtube.com/watch?v=${video}" rel="noreferrer">Watch on YouTube ↗</a>`:'<p>No videos have been configured yet.</p>'}<p><a href="/info/guidelines">Read the Community Guidelines ↗</a></p></section>`);}
   if(page==='info'){
    const info={about:['About','BlazeZoneX is an independent Free Fire community and tournament platform.'],guidelines:['Community Guidelines','Play fairly. Do not harass other users, impersonate organizers, cheat, or share private information. Report problems to moderation.'],privacy:['Privacy Policy','Email addresses are used for account sign-in and are not shown publicly. Your profile, posts, rosters and tournament activity may be public. Passwords are stored as salted hashes. Do not post private information.'],terms:['Terms of Service','Participation is free. Do not collect entry fees, offer cash prizes through the platform, or publish misleading event details.'],contact:['Contact / Report an Issue','Use the report form to contact platform moderators.']};if(!Object.hasOwn(info,key))fail('Not found.',404);const [title,desc]=info[key];return show(heading('BLAZEZONEX',title,desc)+(key==='contact'?(u?report('platform'):'<a href="/login">Sign in to send a report</a>'):''));
   }
   fail('Page not found.',404);
  }catch(e){if(!e.status)console.error('Request failed:',e.code||e.name);html(`<div class="narrow">${heading(e.status||500,'Something needs your attention',esc(e.status?e.message:'An unexpected error occurred. Try again shortly.'))}<a class="button secondary" href="/">Back to home</a></div>`,e.status||500);}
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
