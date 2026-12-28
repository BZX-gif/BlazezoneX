/* BlazeZoneX — transactional tournament workflows.
   Every function here runs inside makeDatabase().atomic() so quota, lobby
   capacity, roster uniqueness, credential delivery and sheet replacement are
   serialized on both SQLite (BEGIN IMMEDIATE) and Postgres (advisory lock). */
import {randomUUID as id} from 'node:crypto';
import {
 ACTIVE_TOURNAMENT_LIMIT,DAILY_TOURNAMENT_LIMIT,DEFAULT_MAP,DEFAULT_MATCH_COUNT,MATCH_COUNTS,MAX_MATCHES,MAX_PLANNED_MATCHES,
 formatInfo,istDayWindow,normalizeEntryType,normalizeMapName,normalizeMatchCount,parsePlacement,plannedMatchLimit,plannedMatchMap,randomTeamName,slotUsage,tournamentMapName,tournamentMatchMaps,validateTournamentSchedule,
 validateSoloSheet,validateTeamSheet
} from './competition.mjs';
import {fail,handle,mode,num,text,time} from './validate.mjs';
import {purgeMatch} from './purge.mjs';
import {hasOrganizerAccess,hasPlayerAccess,playerRoleSql} from './access.mjs';

const ownHost=(t,u)=>{if(!t||t.owner!==u?.id)fail('You do not have permission to manage this tournament.',403);};

export const isApprovedOrganizer=u=>hasOrganizerAccess(u)&&!!u.org_name&&u.org_status==='approved';

export function requireApprovedOrganizer(u){
 if(!hasOrganizerAccess(u))fail('An organizer account is required.',403);
 if(!u.org_name)fail('Set up your permanent organizer name before hosting.',403);
 if(u.org_status!=='approved')fail('Organizer hosting is locked. Send an access request and wait for admin approval.',403);
}

export function readFormat(f){
 const m=mode(f),entryType=normalizeEntryType(m,f.get('entry_type'));
 const spec=formatInfo({mode:m,entry_type:entryType,capacity:48});
 return {m,entryType,capacity:spec.officialCapacity,spec};
}

const firstField=(f,...keys)=>{
 for(const k of keys){
  const v=f.get(k);
  if(v!==null&&v!==undefined&&String(v).trim()!=='')return String(v).trim();
 }
 return '';
};
const parseIstTime=(raw,label)=>{
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(raw))fail(`Enter ${label} in IST (date and time).`);
 const ts=Date.parse(raw+'+05:30');
 if(!Number.isFinite(ts))fail(`Enter a valid ${label} in IST.`);
 return ts;
};
/* Tournament schedule plan: registration opens at reg_start (the tournament
   becomes visible then), closes at deadline, and match 1 starts at starts.
   Older clients that only send starts/deadline keep working: registration
   then opens at creation time. match_count is the planned number of matches
   (1–6) and match_maps holds one map per planned match (match_map_1 …
   match_map_6 in forms, or a JSON/comma list as match_maps). map_name stays
   as the Match 1 map for legacy readers; each match may still override its
   planned map when the host schedules it. */
export function readSchedule(f,{now=Date.now(),existing=null}={}){
 const rawReg=firstField(f,'reg_start','registration_start','registration_starts','reg_starts');
 const rawDeadline=firstField(f,'deadline','registration_end','registration_deadline','reg_end');
 const rawStarts=firstField(f,'starts','first_match_start','match_start','tournament_start');
 const regStarts=rawReg?parseIstTime(rawReg,'registration start'):Number(existing?.reg_starts||existing?.registration_start||0)||now;
 const deadline=rawDeadline?parseIstTime(rawDeadline,'registration end'):Number(existing?.deadline||0);
 const starts=rawStarts?parseIstTime(rawStarts,'first match start'):Number(existing?.starts||0);
 if(!deadline||!starts)fail('Set registration start, registration end and first match start (IST).');
 if(deadline<=now)fail('Registration end must be in the future.');
 const scheduleError=validateTournamentSchedule({regStarts,deadline,starts});
 if(scheduleError)fail(scheduleError);
 const rawCount=firstField(f,'match_count','matches','num_matches','number_of_matches');
 let matchCount;
 if(rawCount==='')matchCount=normalizeMatchCount(existing?.match_count)||DEFAULT_MATCH_COUNT;
 else{
  matchCount=normalizeMatchCount(rawCount);
  if(!matchCount)fail(`Select how many matches this tournament has: ${MATCH_COUNTS.join(', ')}.`);
 }
 const rawMap=firstField(f,'map_name','map');
 let fallbackMap;
 if(rawMap==='')fallbackMap=tournamentMapName(existing)||DEFAULT_MAP;
 else{
  fallbackMap=normalizeMapName(rawMap);
  if(!fallbackMap)fail('Select a map: Bermuda, Purgatory, Kalahari or Nexterra.');
 }
 // Per-match maps: position i in the plan is the map for match i+1.
 const existingMaps=existing?tournamentMatchMaps(existing):[];
 const rawMaps=firstField(f,'match_maps','maps');
 let provided=null; // {index, normalized} entries explicitly submitted
 if(rawMaps){
  const rawList=(()=>{try{const p=JSON.parse(rawMaps);if(Array.isArray(p))return p;}catch{}return rawMaps.split(',');})();
  // Validate each supplied entry so a bad map names its match.
  provided=[];
  for(let i=0;i<Math.min(rawList.length,matchCount);i++){
   if(String(rawList[i]??'').trim()==='')continue;
   const map=normalizeMapName(rawList[i]);
   if(!map)fail(`Select a valid map for match ${i+1}: Bermuda, Purgatory, Kalahari or Nexterra.`);
   provided.push({index:i,map});
  }
 }else{
  provided=[];
  for(let i=1;i<=MAX_PLANNED_MATCHES;i++){
   const v=f.get(`match_map_${i}`);
   if(v===null||v===undefined||String(v).trim()==='')continue;
   if(i>matchCount)continue; // stale hidden fields beyond the planned count
   const map=normalizeMapName(v);
   if(!map)fail(`Select a valid map for match ${i}: Bermuda, Purgatory, Kalahari or Nexterra.`);
   provided.push({index:i-1,map});
  }
 }
 const matchMaps=Array.from({length:matchCount},(_,i)=>existingMaps[i]||fallbackMap);
 for(const {index,map} of provided)matchMaps[index]=map;
 if(!provided.length&&!rawMap&&existingMaps.length)fallbackMap=matchMaps[0]||fallbackMap;
 const mapName=matchMaps[0]||fallbackMap;
 return {regStarts,deadline,starts,matchCount,mapName,matchMaps,matchMapsJson:JSON.stringify(matchMaps)};
}

export async function dailyUsage(db,uid,ts=Date.now()){
 const {start,end}=istDayWindow(ts);
 const row=await db.get('SELECT count(*) n FROM tournaments WHERE owner=? AND created>=? AND created<?',uid,start,end);
 const used=Number(row?.n)||0;
 return {used,limit:DAILY_TOURNAMENT_LIMIT,left:Math.max(0,DAILY_TOURNAMENT_LIMIT-used),start,end};
}

export async function createTournament(db,{u,f,genCode,audit}){
 requireApprovedOrganizer(u);
 const title=text(f,'title',85),description=text(f,'description',1500),rules=text(f,'rules',2000);
 const {m,entryType,capacity}=readFormat(f);
 const ts=Date.now(),tid=id();
 const schedule=readSchedule(f,{now:ts});
 const quota=await dailyUsage(db,u.id,ts);
 if(quota.used>=DAILY_TOURNAMENT_LIMIT)fail('Daily limit reached: organizers can create up to 2 tournaments per day (IST).',409);
 const code=genCode();
 await db.run('INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,reg_starts,match_count,map_name,match_maps,capacity,rules,created,code,private,entry_type) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  tid,u.id,title,description,m,schedule.starts,schedule.deadline,schedule.regStarts,schedule.matchCount,schedule.mapName,schedule.matchMapsJson,capacity,rules,ts,code,f.has('private')?1:0,entryType);
 await audit(u,'create tournament',tid);
 return tid;
}

export async function editDraft(db,{t,u,f,audit}){
 ownHost(t,u);
 if(t.status!=='Draft')fail('Only drafts can be edited.',409);
 const title=text(f,'title',85),description=text(f,'description',1500),rules=text(f,'rules',2000);
 const {m,entryType,capacity}=readFormat(f);
 const schedule=readSchedule(f,{existing:t});
 await db.run('UPDATE tournaments SET title=?,description=?,rules=?,private=?,mode=?,entry_type=?,capacity=?, starts=?,deadline=?,reg_starts=?,match_count=?,map_name=?,match_maps=? WHERE id=?',
  title,description,rules,f.has('private')?1:0,m,entryType,capacity,schedule.starts,schedule.deadline,schedule.regStarts,schedule.matchCount,schedule.mapName,schedule.matchMapsJson,t.id);
 await audit(u,'edit tournament',t.id);
}

const TRANSITIONS={Draft:'Published',Published:'Registration Closed','Registration Closed':'Ongoing',Ongoing:'Completed'};

export async function changeStatus(db,{t,u,f,openAt,approved,audit}){
 ownHost(t,u);
 const next=text(f,'status',24);
 if(next==='Cancelled'){if(!TRANSITIONS[t.status])fail('This tournament cannot be cancelled.',409);}
 else if(TRANSITIONS[t.status]!==next)fail('Invalid tournament transition.',409);
 if(next==='Published'){
  if(!approved)fail('Organizer hosting is locked until an admin approves your access request.',403);
  const active=Number((await db.get("SELECT count(*) n FROM tournaments WHERE owner=? AND status IN ('Published','Registration Closed','Ongoing')",u.id)).n)||0;
  // Publishing may happen before registration opens: the tournament simply
  // stays hidden until reg_starts, then registration runs until deadline.
  const scheduleError=validateTournamentSchedule({regStarts:Number(t.reg_starts||0),deadline:Number(t.deadline),starts:Number(t.starts)});
  if(scheduleError||Number(t.deadline)<=Date.now()||active>=ACTIVE_TOURNAMENT_LIMIT)fail('Check the schedule (registration start < registration end < first match, and registration must not have ended yet) and the limit of two active tournaments.',409);
 }
 if(next==='Ongoing'&&Date.now()<t.starts)fail('The scheduled start has not arrived.');
 await db.run('UPDATE tournaments SET status=?,reason=? WHERE id=?',next,next==='Cancelled'?text(f,'reason',500):null,t.id);
 await audit(u,`status ${next}`,t.id);
}

async function teamCount(db,tid){
 return Number((await db.get('SELECT count(*) n FROM teams WHERE tid=?',tid)).n)||0;
}

async function registeredCount(db,tid){
 return Number((await db.get('SELECT count(*) n FROM registrations WHERE tid=?',tid)).n)||0;
}

async function nextFreeSlot(db,tid,max){
 const rows=await db.all('SELECT slot FROM teams WHERE tid=? ORDER BY slot',tid);
 const used=new Set(rows.map(r=>Number(r.slot)));
 for(let s=1;s<=max;s++)if(!used.has(s))return s;
 return null;
}

/* Solo / Open-for-random lobby positions live on registrations.slot. */
async function nextFreeRegistrationSlot(db,tid,max){
 const rows=await db.all('SELECT slot FROM registrations WHERE tid=? AND slot IS NOT NULL ORDER BY slot',tid);
 const used=new Set(rows.map(r=>Number(r.slot)));
 for(let s=1;s<=max;s++)if(!used.has(s))return s;
 return null;
}

/* Slot picked in the join form. Empty means "next free slot" so older clients and
   the plain join links keep working. */
function slotChoice(raw,max){
 const s=String(raw??'').trim();
 if(!s)return null;
 if(!/^\d{1,3}$/.test(s))fail('Select an open slot from the list.');
 const n=Number(s);
 if(!Number.isInteger(n)||n<1||n>max)fail(`Choose a slot between 1 and ${max}.`);
 return n;
}

export async function joinTournament(db,{t,u,f,openAt,audit}){
 if(!hasPlayerAccess(u))fail('A player account is required.',403);
 if(t.owner===u.id)fail('Tournament hosts cannot enter their own lobby as players.',409);
 if(!openAt(t))fail('Registration is closed.',409);
 if(await db.get('SELECT 1 FROM registrations WHERE tid=? AND uid=?',t.id,u.id))fail('You are already registered for this tournament.',409);
 const reg=await registeredCount(db,t.id),tc=await teamCount(db,t.id);
 const usage=slotUsage(t,reg,tc),ts=Date.now();

 if(usage.isTeams){
  const name=text(f,'team_name',40,2);
  if(/[\r\n\t<>]/.test(name))fail('Team name must be a single line without angle brackets.');
  const rawMates=Array.from({length:usage.teamSize-1},(_,i)=>handle(f.get(`mate_${i+1}`)));
  if(rawMates.some(h=>!h))fail(`Enter all ${usage.teamSize-1} teammate usernames (3–24 letters, numbers or underscores).`);
  const handles=[u.handle,...rawMates];
  if(new Set(handles).size!==handles.length)fail('Each teammate must be a different account (and not yourself).');
  if(await db.get('SELECT 1 FROM teams WHERE tid=? AND lower(name)=lower(?)',t.id,name))fail('That team name is already taken in this tournament.',409);
  const mates=await Promise.all(rawMates.map(h=>db.get(`SELECT id,handle FROM users WHERE handle=? AND ${playerRoleSql()}`,h)));
  const missing=rawMates.find((h,i)=>!mates[i]);
  if(missing)fail(`Teammate @${missing} needs a BlazeZoneX player account before you can register.`);
  if(mates.some(m=>m.id===t.owner))fail('The tournament host cannot be on a playing roster.',409);
  for(const mate of mates){
   if(await db.get('SELECT 1 FROM registrations WHERE tid=? AND uid=?',t.id,mate.id))fail(`@${mate.handle} is already registered in this tournament.`,409);
  }
  // Slot picker: the captain may claim a specific open team slot, otherwise the
  // next free one is used (same behaviour as before the picker existed).
  if(usage.full)fail('All team slots are full.',409);
  const wanted=slotChoice(f.get('slot'),usage.capacity);
  const slot=wanted??await nextFreeSlot(db,t.id,usage.capacity);
  if(slot===null)fail('All team slots are full.',409);
  if(await db.get('SELECT 1 FROM teams WHERE tid=? AND slot=?',t.id,slot))fail('That slot was just taken — pick another open slot.',409);
  const teamId=id(),roster=[{id:u.id,role:'captain'},...mates.map(m=>({id:m.id,role:'player'}))];
  await db.run('INSERT INTO teams(id,tid,name,captain,slot,size,random,created) VALUES(?,?,?,?,?,?,0,?)',teamId,t.id,name,u.id,slot,usage.teamSize,ts);
  for(const p of roster){
   await db.run('INSERT INTO team_members(team_id,tid,uid,role,created) VALUES(?,?,?,?,?)',teamId,t.id,p.id,p.role,ts);
   await db.run('INSERT INTO registrations(tid,uid) VALUES(?,?)',t.id,p.id);
  }
  await audit(u,`register ${usage.noun} ${name}`,t.id);
  return {teamId,name};
 }

 if(usage.full)fail('This tournament lobby is full.',409);
 // Solo / Open-for-random: claim a specific player slot, or take the next free one.
 const wantedSlot=slotChoice(f.get('slot'),usage.capacity);
 const slot=wantedSlot??await nextFreeRegistrationSlot(db,t.id,usage.capacity);
 if(slot===null)fail('This tournament lobby is full.',409);
 if(await db.get('SELECT 1 FROM registrations WHERE tid=? AND slot=?',t.id,slot))fail('That slot was just taken — pick another open slot.',409);
 await db.run('INSERT INTO registrations(tid,uid,slot) VALUES(?,?,?)',t.id,u.id,slot);
 if(usage.isRandom){
  const target=await db.get(`SELECT t.id,t.size,t.slot FROM teams t
   WHERE t.tid=? AND t.random=1 AND (SELECT count(*) FROM team_members m WHERE m.team_id=t.id)<t.size ORDER BY t.slot LIMIT 1`,t.id);
  let teamId=target?.id;
  if(!teamId){
   const slot=await nextFreeSlot(db,t.id,usage.maxTeams);
   if(slot===null)fail('All random groups are full.',409);
   teamId=id();
   await db.run('INSERT INTO teams(id,tid,name,captain,slot,size,random,created) VALUES(?,?,?,?,?,?,1,?)',teamId,t.id,randomTeamName(t.mode,slot),null,slot,usage.teamSize,ts);
  }
  await db.run('INSERT INTO team_members(team_id,tid,uid,role,created) VALUES(?,?,?,?,?)',teamId,t.id,u.id,'player',ts);
  await audit(u,'join random lobby',t.id);
  return {teamId};
 }
 await audit(u,'join tournament',t.id);
 return {};
}

export async function leaveTournament(db,{t,u,openAt,audit}){
 if(!hasPlayerAccess(u))fail('A player account is required.',403);
 if(!openAt(t))fail('Registration is closed — contact the host about roster changes.',409);
 if(!await db.get('SELECT 1 FROM registrations WHERE tid=? AND uid=?',t.id,u.id))fail('You are not registered for this tournament.',409);
 const membership=await db.get('SELECT m.*,t.random,t.name FROM team_members m JOIN teams t ON t.id=m.team_id WHERE m.tid=? AND m.uid=?',t.id,u.id);
 if(membership&&Number(membership.random)!==1){
  if(membership.role!=='captain')fail('Only your team captain can withdraw the team before registration closes.',403);
  const roster=await db.all('SELECT uid FROM team_members WHERE team_id=?',membership.team_id);
  await db.run('DELETE FROM team_results WHERE team_id=?',membership.team_id);
  await db.run('DELETE FROM team_members WHERE team_id=?',membership.team_id);
  for(const p of roster)await db.run('DELETE FROM registrations WHERE tid=? AND uid=?',t.id,p.uid);
  await db.run('DELETE FROM teams WHERE id=?',membership.team_id);
  await audit(u,`withdraw team ${membership.name}`,t.id);
  return;
 }
 await db.run('DELETE FROM registrations WHERE tid=? AND uid=?',t.id,u.id);
 if(membership){
  await db.run('DELETE FROM team_members WHERE team_id=? AND uid=?',membership.team_id,u.id);
  await db.run('DELETE FROM teams WHERE id=? AND NOT EXISTS(SELECT 1 FROM team_members WHERE team_id=?)',membership.team_id,membership.team_id);
 }
 await audit(u,'leave tournament',t.id);
}

export async function createMatch(db,{t,u,f,audit}){
 ownHost(t,u);
 if(!['Published','Registration Closed','Ongoing'].includes(t.status))fail('Matches can only be added to active tournaments.',409);
 const count=Number((await db.get('SELECT count(*) n FROM matches WHERE tid=?',t.id)).n)||0;
 const planned=plannedMatchLimit(t);
 if(count>=planned)fail(planned<=6?`This tournament is planned for ${planned} matches. Delete a match before adding another.`:'Match limit reached.',409);
 const starts=time(f,'starts'),placement=parsePlacement(f.get('placement'),48);
 if(starts<t.starts||!placement)fail(`Check match time (on or after the first match start) and placement points (1–48 integers from 0 to 1000).`);
 const rawMap=firstField(f,'map_name','map');
 let mapName;
 // Default to this match's planned map (match 1 → match_maps[0], etc.).
 if(rawMap==='')mapName=plannedMatchMap(t,count+1)||tournamentMapName(t)||DEFAULT_MAP;
 else{
  mapName=normalizeMapName(rawMap);
  if(!mapName)fail('Select a map: Bermuda, Purgatory, Kalahari or Nexterra.');
 }
 const mid=id(),kp=num(f,'kill_points',0,100),title=text(f,'title',85),note=text(f,'room',500,0),ts=Date.now();
 await db.run('INSERT INTO matches(id,tid,title,starts,room,kill_points,placement,map_name) VALUES(?,?,?,?,?,?,?,?)',mid,t.id,title,starts,'',kp,JSON.stringify(placement),mapName);
 await db.run('INSERT INTO match_rooms(mid,tid,room_id,room_pass,note,sent,status,updated) VALUES(?,?,?,?,?,0,?,?)',mid,t.id,'','',note,'scheduled',ts);
 await audit(u,'create match',mid);
 return mid;
}

export async function sendRoom(db,{t,u,f,audit}){
 ownHost(t,u);
 if(['Draft','Cancelled','Completed'].includes(t.status))fail('Room credentials can only be sent for active tournaments.',409);
 const mid=text(f,'match',40),m=await db.get('SELECT * FROM matches WHERE id=? AND tid=?',mid,t.id);
 if(!m)fail('Match not found.',404);
 const roomId=text(f,'room_id',32),roomPass=text(f,'room_pass',32),note=text(f,'note',300,0),ts=Date.now();
 const old=await db.get('SELECT * FROM match_rooms WHERE mid=?',mid);
 if((old?.status||'scheduled')==='finished')fail('This match is already finished.',409);
 await db.run(`INSERT INTO match_rooms(mid,tid,room_id,room_pass,note,sent,sent_at,status,updated) VALUES(?,?,?,?,?,1,?,?,?)
  ON CONFLICT(mid) DO UPDATE SET room_id=excluded.room_id,room_pass=excluded.room_pass,note=excluded.note,sent=1,sent_at=excluded.sent_at,updated=excluded.updated`,
  mid,t.id,roomId,roomPass,note,ts,old?.status||'scheduled',ts);
 await audit(u,'send room credentials',mid);
}

export async function setMatchState(db,{t,u,f,audit}){
 ownHost(t,u);
 if(!['Published','Registration Closed','Ongoing'].includes(t.status))fail('Match state can only change during an active tournament.',409);
 const mid=text(f,'match',40),state=text(f,'state',12),m=await db.get('SELECT * FROM matches WHERE id=? AND tid=?',mid,t.id);
 if(!m)fail('Match not found.',404);
 const room=await db.get('SELECT * FROM match_rooms WHERE mid=?',mid),cur=room?.status||'scheduled';
 const ok=(state==='live'&&cur==='scheduled')||(state==='finished'&&(cur==='scheduled'||cur==='live'));
 if(!ok)fail('Invalid match transition.',409);
 if(state==='finished'&&Date.now()<m.starts)fail('The match has not started yet.',409);
 const ts=Date.now();
 await db.run(`INSERT INTO match_rooms(mid,tid,status,updated) VALUES(?,?,?,?)
  ON CONFLICT(mid) DO UPDATE SET status=excluded.status,updated=excluded.updated`,mid,t.id,state,ts);
 await audit(u,`match ${state}`,mid);
}

export async function saveLeaderboard(db,{t,u,f,audit}){
 ownHost(t,u);
 if(!['Ongoing','Completed','Published','Registration Closed'].includes(t.status))fail('Leaderboards require an active or completed tournament.',409);
 const mid=text(f,'match',40),m=await db.get('SELECT * FROM matches WHERE id=? AND tid=?',mid,t.id);
 if(!m)fail('Match not found.',404);
 if(Date.now()<m.starts)fail('This match has not started yet.',409);
 const room=await db.get('SELECT * FROM match_rooms WHERE mid=?',mid);
 const fmt=formatInfo(t);
 const [teams,teamMembers,players]=await Promise.all([
  db.all('SELECT * FROM teams WHERE tid=? ORDER BY slot',t.id),
  db.all('SELECT * FROM team_members WHERE tid=? ORDER BY created,uid',t.id),
  db.all('SELECT u.id,u.name,u.handle FROM registrations r JOIN users u ON u.id=r.uid WHERE r.tid=? ORDER BY u.handle',t.id)
 ]);
 const userById=new Map(players.map(p=>[p.id,p]));
 const rosterByTeam=new Map();
 for(const tm of teamMembers){
  if(!rosterByTeam.has(tm.team_id))rosterByTeam.set(tm.team_id,[]);
  if(userById.has(tm.uid))rosterByTeam.get(tm.team_id).push(userById.get(tm.uid));
 }
 const scoredTeams=fmt.kind==='solo'?[]:teams.filter(team=>(rosterByTeam.get(team.id)||[]).length>0);
 const hadResults=!!await db.get('SELECT 1 FROM results WHERE mid=?',mid)||!!await db.get('SELECT 1 FROM team_results WHERE mid=?',mid);
 const legacyOpen=!room&&['Ongoing','Completed'].includes(t.status)&&Date.now()>=m.starts;
 if((room?.status||'scheduled')!=='finished'&&!legacyOpen)fail('Finish the match first, then fill its leaderboard.',409);

 const ts=Date.now();
 if(fmt.kind==='solo'){
  const check=validateSoloSheet(f,{players,match:m,maxPosition:Math.max(1,players.length)});
  if(check.error)fail(check.error);
  await db.run('DELETE FROM results WHERE mid=?',mid);
  await db.run('DELETE FROM team_results WHERE mid=?',mid);
  for(const e of check.entries)await db.run('INSERT INTO results(mid,uid,position,kills,score,submitted,submitter) VALUES(?,?,?,?,?,?,?)',mid,e.uid,e.position,e.kills,e.score,ts,u.id);
  await audit(u,hadResults?`leaderboard correction (${check.entries.length} players)`:`leaderboard published (${check.entries.length} players)`,mid);
 }else{
  const check=validateTeamSheet(f,{teams:scoredTeams,rosterByTeam,match:m,maxPosition:Math.max(1,scoredTeams.length)});
  if(check.error)fail(check.error);
  await db.run('DELETE FROM results WHERE mid=?',mid);
  await db.run('DELETE FROM team_results WHERE mid=?',mid);
  for(const e of check.entries){
   await db.run('INSERT INTO team_results(mid,tid,team_id,position,place_pts,kills,score,submitted,submitter) VALUES(?,?,?,?,?,?,?,?,?)',mid,t.id,e.teamId,e.position,e.placePts,e.kills,e.score,ts,u.id);
   for(const p of e.members)await db.run('INSERT INTO results(mid,uid,position,kills,score,submitted,submitter) VALUES(?,?,NULL,?,?,?,?)',mid,p.uid,p.kills,p.score,ts,u.id);
  }
  await audit(u,hadResults?`leaderboard correction (${check.entries.length} ${fmt.unit})`:`leaderboard published (${check.entries.length} ${fmt.unit})`,mid);
 }
 await db.run(`INSERT INTO match_rooms(mid,tid,status,updated) VALUES(?,?,'finished',?)
  ON CONFLICT(mid) DO UPDATE SET status='finished',updated=excluded.updated`,mid,t.id,ts);
}

export async function deleteMatch(db,{t,u,f,audit}){
 ownHost(t,u);
 if(t.status==='Completed')fail('Completed tournaments are locked; delete the tournament if the series must be removed.',409);
 const mid=text(f,'match',40),m=await db.get('SELECT id FROM matches WHERE id=? AND tid=?',mid,t.id);
 if(!m)fail('Match not found.',404);
 await purgeMatch(db,mid);
 await audit(u,'delete match',mid);
}
