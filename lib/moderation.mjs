/* BlazeZoneX — account moderation and the admin console command runner.

   A ban is one transaction: the account is flagged, every session is revoked,
   squad rows are dropped and every lobby slot the account held (solo player
   slots and team seats alike) is released so another player can take it.

   Every function here runs inside makeDatabase().atomic(), so a ban can never
   half-apply. */
import {fail} from './validate.mjs';
import {slotUsage} from './competition.mjs';
import {BAN_NOTICE_KEEP} from './ban-enforcer.mjs';

export const TERMINAL_COMMANDS=['help','whoami','stats','users','tournaments','slots','reports','ban','unban'];

const line=(kind,text)=>({kind,text:String(text)});

/** Free everything a banned account was holding in an open lobby. */
async function releaseLobbySlots(db,target){
 const freed={registrations:0,teams:0,seats:0};
 freed.registrations=Number((await db.get('SELECT count(*) n FROM registrations WHERE uid=?',target.id)).n)||0;
 const heldSeats=Number((await db.get('SELECT count(*) n FROM team_members WHERE uid=?',target.id)).n)||0;
 // Squad seats first: drop the member, then any team left without a roster
 // disappears with it, which hands its team slot back to the tournament.
 await db.run('DELETE FROM team_members WHERE uid=?',target.id);
 const empty=await db.all('SELECT id FROM teams t WHERE NOT EXISTS(SELECT 1 FROM team_members m WHERE m.team_id=t.id)');
 for(const t of empty){
  await db.run('DELETE FROM team_results WHERE team_id=?',t.id);
  await db.run('DELETE FROM teams WHERE id=?',t.id);
  freed.teams++;
 }
 // A surviving team keeps its slot but needs a captain who is still on it.
 await db.run(`UPDATE teams SET captain=(SELECT uid FROM team_members m WHERE m.team_id=teams.id ORDER BY m.created,m.uid LIMIT 1)
  WHERE captain=? AND EXISTS(SELECT 1 FROM team_members m WHERE m.team_id=teams.id)`,target.id);
 await db.run('DELETE FROM registrations WHERE uid=?',target.id);
 freed.seats=heldSeats;
 return freed;
}

export async function banUser(db,{target,reason='',by,audit}){
 if(!target)fail('Account not found.',404);
 if(target.id===by.id)fail('You cannot ban your own account.',403);
 if(Number(target.banned))fail('That account is already banned.',409);
 const freed=await releaseLobbySlots(db,target);
 // Invitations and recruitment listings die with the account too.
 await db.run('DELETE FROM members WHERE uid=?',target.id);
 await db.run('UPDATE users SET lft=0 WHERE id=?',target.id);
 await db.run('DELETE FROM sessions WHERE uid=?',target.id);
 await db.run('UPDATE users SET banned=1,ban_reason=?,banned_at=? WHERE id=?',String(reason).slice(0,200),Date.now(),target.id);
 /* Victor's notice: stored once so every screen shows it — live via polling,
    and once-only for whoever was offline. Pruned to the newest rows on every
    ban so the table (and its Supabase space) never bloats. */
 await db.run('INSERT INTO ban_notices(name,handle,reason,created) VALUES(?,?,?,?)',String(target.name||target.handle||'Unknown player'),String(target.handle||''),String(reason||'').slice(0,200),Date.now());
 await db.run(`DELETE FROM ban_notices WHERE id NOT IN (SELECT id FROM ban_notices ORDER BY id DESC LIMIT ${BAN_NOTICE_KEEP})`);
 await audit(by,`ban user @${target.handle}`,target.id);
 return {freed};
}

export async function unbanUser(db,{target,by,audit}){
 if(!target)fail('Account not found.',404);
 if(!Number(target.banned))fail('That account is not banned.',409);
 await db.run("UPDATE users SET banned=0,ban_reason='',banned_at=NULL WHERE id=?",target.id);
 await audit(by,`unban user @${target.handle}`,target.id);
 return {};
}

const HELP=[
 'help                 — this command list',
 'whoami               — your staff identity',
 'stats                — platform counters',
 'users [search]       — accounts, banned ones flagged',
 'tournaments [filter] — events (active | completed | drafts)',
 'slots <id|code|title> — lobby occupancy for one event',
 'reports              — open reports waiting',
 'ban <handle> [reason]— ban an account and free its slots',
 'unban <handle>       — restore an account'
];

/** Run one console command. Returns an array of {kind,text} lines. */
export async function adminCommand(db,{cmd,by,audit}){
 const raw=String(cmd||'').trim().slice(0,200);
 if(!raw)return [line('info',"Type 'help' to list commands.")];
 const [verb,...rest]=raw.split(/\s+/),name=verb.toLowerCase(),arg=rest.join(' ').trim();
 if(name==='clear')return [];
 if(name==='help')return [line('info','BZX admin console — available commands:'),...HELP.map(t=>line('out','  '+t))];
 if(name==='whoami')return [line('ok',`${by.name} @${by.handle} · role ${by.role}`)];
 if(name==='stats'){
  const rows=await Promise.all(['users','tournaments','registrations','teams'].map(async table=>[table,Number((await db.get(`SELECT count(*) n FROM ${table}`)).n)||0]));
  const banned=Number((await db.get('SELECT count(*) n FROM users WHERE banned=1')).n)||0;
  const open=Number((await db.get("SELECT count(*) n FROM tournaments WHERE status IN ('Published','Registration Closed','Ongoing')")).n)||0;
  const reports=Number((await db.get('SELECT count(*) n FROM reports WHERE resolved=0')).n)||0;
  return [line('info','Platform counters'),...rows.map(([k,v])=>line('out',`  ${k.padEnd(14)}${v}`)),
   line('out',`  ${'banned'.padEnd(14)}${banned}`),line('out',`  ${'live events'.padEnd(14)}${open}`),line('out',`  ${'open reports'.padEnd(14)}${reports}`)];
 }
 if(name==='users'){
  const q=arg.toLowerCase();
  const rows=q
   ?await db.all("SELECT handle,role,banned,(SELECT count(*) FROM registrations r WHERE r.uid=users.id) slots FROM users WHERE instr(lower(handle),lower(?))>0 OR instr(lower(name),lower(?))>0 ORDER BY banned DESC,created DESC LIMIT 12",arg,arg)
   :await db.all("SELECT handle,role,banned,(SELECT count(*) FROM registrations r WHERE r.uid=users.id) slots FROM users ORDER BY banned DESC,created DESC LIMIT 12");
  if(!rows.length)return [line('err',`No accounts match "${arg}".`)];
  return [line('info',q?`Accounts matching "${arg}":`:'Most recent accounts:'),
   ...rows.map(u=>line(u.banned?'err':'out',`  @${u.handle.padEnd(16)}${u.role.padEnd(10)}${u.banned?'BANNED':'active'} · ${u.slots} slot${u.slots===1?'':'s'}`))];
 }
 if(name==='tournaments'){
  const f=(rest[0]||'').toLowerCase();
  const where=f==='active'?"WHERE status IN ('Published','Registration Closed','Ongoing')":f==='completed'?"WHERE status IN ('Completed','Cancelled')":f==='drafts'?"WHERE status='Draft'":'';
  const rows=await db.all(`SELECT id,title,status,(SELECT count(*) FROM registrations r WHERE r.tid=tournaments.id) taken FROM tournaments ${where} ORDER BY created DESC LIMIT 10`);
  if(!rows.length)return [line('info','No tournaments yet.')];
  return [line('info','Recent tournaments:'),...rows.map(t=>line('out',`  ${t.title.slice(0,34).padEnd(36)}${t.status.padEnd(22)}${t.taken} entered  ${t.id}`))];
 }
 if(name==='slots'){
  if(!arg)return [line('err','Usage: slots <tournament id | code | title>')];
  let t=await db.get('SELECT id,title,status,mode,capacity,entry_type FROM tournaments WHERE id=? OR code=?',arg,arg.toUpperCase());
  if(!t)t=await db.get('SELECT id,title,status,mode,capacity,entry_type FROM tournaments WHERE instr(lower(title),lower(?))>0 ORDER BY created DESC',arg);
  if(!t)return [line('err',`No tournament matches "${arg}".`)];
  const reg=(await db.get('SELECT count(*) n FROM registrations WHERE tid=?',t.id)).n;
  const teams=(await db.get('SELECT count(*) n FROM teams WHERE tid=?',t.id)).n;
  const usage=slotUsage(t,Number(reg),Number(teams));
  return [line('ok',`${t.title} · ${t.status}`),
   line('out',`  ${usage.used}/${usage.capacity} ${usage.unit} used · ${usage.left} free`),
   line('out',`  format ${usage.formatLabel} · ${usage.isTeams?`teams of ${usage.teamSize}`:'one player per slot'}`),
   line('info',`  open the sheet → /admin/tournaments/${t.id}`)];
 }
 if(name==='reports'){
  const rows=await db.all('SELECT id,target,body FROM reports WHERE resolved=0 ORDER BY id LIMIT 10');
  if(!rows.length)return [line('ok','No open reports. All clear.')];
  return [line('info',`${rows.length} open report(s):`),...rows.map(r=>line('out',`  ${r.id} · ${r.target} · ${String(r.body).slice(0,60)}`))];
 }
 if(name==='ban'||name==='unban'){
  if(by.role!=='admin')return [line('err','Only platform admins can ban or unban accounts.')];
  const handle=rest[0]?rest[0].replace(/^@/,'').toLowerCase():'';
  if(!handle)return [line('err',`Usage: ${name} <handle> ${name==='ban'?'[reason]':''}`)];
  const target=await db.get('SELECT * FROM users WHERE lower(handle)=?',handle);
  if(!target)return [line('err',`No account matches @${handle}.`)];
  if(name==='ban'){
   const reason=rest.slice(1).join(' ').trim()||'Removed by platform admin';
   const {freed}=await banUser(db,{target,reason,by,audit});
   return [line('ok',`@${handle} is banned. ${freed.registrations} lobby slot(s) and ${freed.teams} empty team slot(s) released.`),
    line('info','  their sessions are revoked — they can no longer sign in.')];
  }
  await unbanUser(db,{target,by,audit});
  return [line('ok',`@${handle} can sign in again.`)];
 }
 return [line('err',`Unknown command: ${name}. Type 'help' for the list.`)];
}
