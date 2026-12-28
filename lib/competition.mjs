/* BlazeZoneX — official tournament formats, scoring and leaderboard math.
   Pure functions only: no database, HTTP or HTML dependencies. */

export const IST_OFFSET=19800000;
export const DAY_MS=86400000;
export const DAILY_TOURNAMENT_LIMIT=2;
export const ACTIVE_TOURNAMENT_LIMIT=2;
export const MAX_MATCHES=50;
export const LOBBY_PLAYERS=48;
export const MODES=['Solo','Duo','Squad'];
export const ENTRY_TYPES=['teams','random'];
export const DEFAULT_PLACEMENT=[12,9,8,7,6,5,4,3,2,1];
export const MAPS=['Bermuda','Purgatory','Kalahari','Nexterra'];
export const MATCH_COUNTS=[1,2,3,4,5,6];
export const MAX_PLANNED_MATCHES=6;
export const DEFAULT_MATCH_COUNT=3;
export const DEFAULT_MAP='Bermuda';

const SPECS={
 Solo:{kind:'solo',teamSize:1,maxTeams:48,noun:'player',group:'Player'},
 Duo:{kind:'duo',teamSize:2,maxTeams:24,noun:'duo',group:'Duo'},
 Squad:{kind:'squad',teamSize:4,maxTeams:12,noun:'squad',group:'Squad'}
};

export function normalizeEntryType(mode,entryType){
 if(mode==='Solo')return 'solo';
 return ENTRY_TYPES.includes(entryType)?entryType:'teams';
}

const MAP_ALIASES={
 bermuda:'Bermuda',barmuda:'Bermuda',bermunda:'Bermuda',
 purgatory:'Purgatory',
 kalahari:'Kalahari',kalhari:'Kalahari',kalahar:'Kalahari',
 nexterra:'Nexterra'
};
export function normalizeMapName(value){
 const key=String(value||'').trim().toLowerCase().replace(/[^a-z]/g,'');
 return MAP_ALIASES[key]||null;
}
export function normalizeMatchCount(value){
 const n=Number(String(value??'').trim());
 return Number.isInteger(n)&&MATCH_COUNTS.includes(n)?n:null;
}
export function plannedMatchLimit(t){
 return normalizeMatchCount(t?.match_count)||MAX_MATCHES;
}
export function registrationStart(t){
 const n=Number(t?.reg_starts??t?.registration_start??t?.reg_start??0);
 return Number.isFinite(n)&&n>0?n:0;
}
export function tournamentMapName(t){
 return normalizeMapName(t?.map_name)||normalizeMapName(t?.map)||'';
}
export function matchMapName(m,t){
 return normalizeMapName(m?.map_name)||normalizeMapName(m?.map)||tournamentMapName(t);
}
/* Per-match map plan: match_maps is stored as a JSON array aligned with the
   match numbers, e.g. '["Bermuda","Kalahari","Purgatory"]' for a 3-match
   tournament. Every entry must be a known map; missing entries fall back to
   the tournament map (legacy rows only carry the single map_name). */
function parseMapList(value){
 if(Array.isArray(value))return value;
 if(typeof value==='string'&&value.trim()){
  try{const parsed=JSON.parse(value);if(Array.isArray(parsed))return parsed;}catch{/* comma list below */}
  return value.split(',');
 }
 return null;
}
export function normalizeMatchMaps(value,count,fallback=''){
 const fallbackMap=normalizeMapName(fallback)||DEFAULT_MAP;
 const list=parseMapList(value);
 if(!list)return null;
 const out=[];
 for(let i=0;i<count;i++){
  const raw=list[i];
  if(raw===undefined||raw===null||String(raw).trim()===''){out.push(fallbackMap);continue;}
  const map=normalizeMapName(raw);
  if(!map)return null;
  out.push(map);
 }
 return out;
}
export function tournamentMatchMaps(t){
 const count=normalizeMatchCount(t?.match_count);
 const fallback=tournamentMapName(t);
 const list=parseMapList(t?.match_maps);
 if(count){
  const maps=normalizeMatchMaps(list,count,fallback||DEFAULT_MAP);
  if(maps)return maps;
  return Array.from({length:count},()=>fallback||DEFAULT_MAP);
 }
 if(list){
  const maps=normalizeMatchMaps(list,list.length,fallback||DEFAULT_MAP);
  if(maps)return maps;
 }
 return fallback?[fallback]:[];
}
export function plannedMatchMap(t,matchNumber){
 const maps=tournamentMatchMaps(t);
 const n=Number(matchNumber);
 return Number.isInteger(n)&&n>=1?maps[n-1]||tournamentMapName(t)||'':'';
}
export function validateTournamentSchedule({regStarts,deadline,starts}={}){
 return Number.isFinite(regStarts)&&Number.isFinite(deadline)&&Number.isFinite(starts)&&regStarts<deadline&&deadline<starts
  ?'':'Registration start must be before registration end, and registration end must be before the first match.';
}
export function isRegistrationOpen(t,at=Date.now()){
 const reg=registrationStart(t),end=Number(t?.deadline),starts=Number(t?.starts);
 return t?.status==='Published'&&reg<=at&&at<end&&at<starts;
}
export function isTournamentVisible(t,at=Date.now()){
 if(!t||t.status==='Draft')return false;
 const reg=registrationStart(t);
 // A published tournament stays hidden until its registration-start time.
 // Legacy rows (reg_starts = 0/created) are visible straight away, and once
 // the deadline/match times have passed the schedule no longer hides it.
 return !(at<reg&&at<Number(t.deadline)&&at<Number(t.starts));
}
export function schedulePhase(t,at=Date.now()){
 if(!t||t.status==='Draft')return 'draft';
 if(!isTournamentVisible(t,at))return 'scheduled';
 if(isRegistrationOpen(t,at))return 'registration-open';
 if(at<Number(t.starts)&&['Published','Registration Closed'].includes(t.status))return 'registration-closed';
 if(at>=Number(t.starts)&&['Published','Registration Closed','Ongoing'].includes(t.status))return 'matches';
 return String(t.status||'').toLowerCase();
}

/* Official lobby sizes: Solo 48 players · Duo 24 teams · Squad 12 teams.
   Duo/Squad may instead be "Open for random": 48 individual players auto-grouped.
   Older tournaments with a smaller custom capacity keep their lower cap. */
export function formatInfo(t){
 const spec=SPECS[t.mode]||SPECS.Solo;
 const entryType=normalizeEntryType(t.mode,t.entry_type);
 const isTeams=entryType==='teams'&&spec.teamSize>1;
 const isRandom=entryType==='random'&&spec.teamSize>1;
 const officialCapacity=isTeams?spec.maxTeams:LOBBY_PLAYERS;
 const raw=Number(t.capacity);
 const capacity=Number.isInteger(raw)&&raw>0?Math.min(raw,officialCapacity):officialCapacity;
 const maxTeams=isTeams?capacity:spec.maxTeams;
 const maxPlayers=isTeams?capacity*spec.teamSize:capacity;
 const unit=isTeams?spec.noun+'s':'players';
 const formatLabel=isTeams?`${capacity} ${spec.noun} teams · team name + ${spec.teamSize} players`
  :isRandom?`${capacity} players · Open for random (auto ${spec.noun} groups)`
  :`${capacity} players · individual`;
 const shortLabel=isTeams?`${capacity} ${spec.noun}s`:isRandom?`${capacity} random`:`${capacity} players`;
 return {mode:t.mode,entryType,kind:spec.kind,teamSize:spec.teamSize,noun:spec.noun,group:spec.group,isTeams,isRandom,officialCapacity,capacity,maxTeams,maxPlayers,unit,formatLabel,shortLabel};
}

export function slotUsage(t,registered,teamCount=0){
 const f=formatInfo(t);
 const used=f.isTeams?Math.min(teamCount,f.capacity):Math.min(Number(registered)||0,f.capacity);
 return {...f,used,left:Math.max(0,f.capacity-used),full:used>=f.capacity};
}

export function istDayWindow(ts=Date.now()){
 const shifted=new Date(ts+IST_OFFSET);
 const start=Date.UTC(shifted.getUTCFullYear(),shifted.getUTCMonth(),shifted.getUTCDate())-IST_OFFSET;
 return {start,end:start+DAY_MS};
}

export function randomTeamName(mode,slot){
 const group=(SPECS[mode]||SPECS.Duo).group;
 return `${group} ${String(slot).padStart(2,'0')}`;
}

export function parsePlacement(raw,max=48){
 const s=String(raw??'').trim();
 if(!/^\d+(\s*,\s*\d+)*$/.test(s))return null;
 const list=s.split(',').map(x=>Number(x.trim()));
 if(!list.length||list.length>max||list.some(x=>!Number.isInteger(x)||x<0||x>1000))return null;
 return list;
}

const validPlacement=list=>Array.isArray(list)&&list.length>=1&&list.length<=48&&list.every(x=>Number.isInteger(x)&&x>=0&&x<=1000)?list:null;
export function matchPlacement(match){
 const raw=match?.placement;
 if(Array.isArray(raw))return validPlacement(raw)||DEFAULT_PLACEMENT;
 const s=String(raw??'').trim();
 if(s.startsWith('[')){
  try{const parsed=JSON.parse(s);if(validPlacement(parsed))return parsed;}catch{/* fall through to default */}
  return DEFAULT_PLACEMENT;
 }
 return parsePlacement(s,48)||DEFAULT_PLACEMENT;
}

export function placementPoints(match,position){
 return matchPlacement(match)[position-1]??0;
}

export function computeScore(match,position,kills){
 return placementPoints(match,position)+kills*Number(match.kill_points||0);
}

const intField=(raw,{min,max,def=null})=>{
 const s=String(raw??'').trim();
 if(s==='')return def;
 if(!/^\d+$/.test(s))return NaN;
 const n=Number(s);
 return Number.isInteger(n)&&n>=min&&n<=max?n:NaN;
};

/* Host match sheet — Solo: optional finish # per player + eliminations (default 0). */
export function validateSoloSheet(form,{players,match,maxPosition}){
 const entries=[],used=new Map();
 for(const p of players){
  const position=intField(form.get(`pos_${p.id}`),{min:1,max:maxPosition});
  const kills=intField(form.get(`kills_${p.id}`),{min:0,max:100,def:0});
  if(Number.isNaN(position)||Number.isNaN(kills))return {error:`Check finish # (1–${maxPosition}) and eliminations (0–100) for @${p.handle}.`};
  if(position===null&&kills===0)continue;
  if(position===null)return {error:`Enter a finish # for @${p.handle} or set eliminations to 0.`};
  if(used.has(position))return {error:`Finish #${position} is assigned to both @${used.get(position)} and @${p.handle}.`};
  used.set(position,p.handle);
  const placePts=placementPoints(match,position);
  entries.push({uid:p.id,position,kills,placePts,score:placePts+kills*Number(match.kill_points||0)});
 }
 if(!entries.length)return {error:'Enter at least one finish # before saving the leaderboard.'};
 return {entries};
}

/* Host match sheet — Duo/Squad: one finish # per team, eliminations per teammate.
   Placement points count once per team; team eliminations are the sum of its roster. */
export function validateTeamSheet(form,{teams,rosterByTeam,match,maxPosition}){
 const entries=[],used=new Map();
 for(const team of teams){
  const roster=rosterByTeam.get(team.id)||[];
  const position=intField(form.get(`tpos_${team.id}`),{min:1,max:maxPosition});
  if(Number.isNaN(position))return {error:`Check team finish # (1–${maxPosition}) for ${team.name}.`};
  const members=[];let kills=0;
  for(const p of roster){
   const k=intField(form.get(`kills_${p.id}`),{min:0,max:100,def:0});
   if(Number.isNaN(k))return {error:`Check eliminations (0–100) for @${p.handle}.`};
   kills+=k;members.push({uid:p.id,kills:k});
  }
  if(position===null&&kills===0)continue;
  if(position===null)return {error:`Enter a team finish # for ${team.name} or set its eliminations to 0.`};
  if(used.has(position))return {error:`Finish #${position} is assigned to both ${used.get(position)} and ${team.name}.`};
  used.set(position,team.name);
  const placePts=placementPoints(match,position),kp=Number(match.kill_points||0);
  // Team placement counts ONCE in team_results; member result rows carry only
  // individual elimination points so global player rankings never multiply team placement by roster size.
  entries.push({teamId:team.id,position,placePts,kills,score:placePts+kills*kp,
   members:members.map(m=>({...m,placePts:0,score:m.kills*kp}))});
 }
 if(!entries.length)return {error:'Enter at least one team finish # before saving the leaderboard.'};
 return {entries};
}

const cmpStanding=(a,b)=>b.total-a.total||b.booyahs-a.booyahs||b.kills-a.kills||b.placePts-a.placePts||a.sortKey.localeCompare(b.sortKey);
const rankRows=rows=>rows.sort(cmpStanding).map((r,i)=>({...r,rank:i+1}));

/* Normalized standings for overall series or a single match.
   Supports new team_results sheets and transparently aggregates older result rows. */
export function buildLeaderboard({tournament,matches=[],rooms=[],results=[],teamResults=[],teams=[],members=[],users=[],matchId=''}){
 const f=formatInfo(tournament);
 const roomByMatch=new Map(rooms.map(r=>[r.mid,r]));
 const selected=matches.filter(m=>!matchId||m.id===matchId);
 const selectedIds=new Set(selected.map(m=>m.id));
 const matchById=new Map(selected.map(m=>[m.id,m]));
 const userById=new Map(users.map(u=>[u.id,u]));
 const teamById=new Map(teams.map(t=>[t.id,t]));
 const rosterByTeam=new Map();
 for(const m of members){
  const u=userById.get(m.uid)||m;
  if(!rosterByTeam.has(m.team_id))rosterByTeam.set(m.team_id,[]);
  rosterByTeam.get(m.team_id).push({...u,role:m.role});
 }
 const scopedResults=results.filter(r=>selectedIds.has(r.mid));
 const scopedTeamResults=teamResults.filter(r=>selectedIds.has(r.mid));
 const killsByMatchUser=new Map();
 for(const r of scopedResults)killsByMatchUser.set(`${r.mid}:${r.uid}`,Number(r.kills)||0);
 const summary={matches:selected.length,scoredMatches:0,kills:0};
 const out={kind:f.kind,format:f,matchId:matchId||'',matches:selected.map(m=>({...m,room:roomByMatch.get(m.id)||null})),rows:[],summary};

 if(f.kind==='solo'){
  const byUser=new Map();
  const scoredMatchIds=new Set();
  for(const r of scopedResults){
   const u=userById.get(r.uid);if(!u)continue;
   const m=matchById.get(r.mid);scoredMatchIds.add(r.mid);
   let row=byUser.get(r.uid);
   if(!row){row={key:u.id,uid:u.id,name:u.name,handle:u.handle,sortKey:u.handle,players:[u],matchesPlayed:0,booyahs:0,placePts:0,kills:0,total:0,perMatch:{}};byUser.set(r.uid,row);}
   const kills=Number(r.kills)||0,total=Number(r.score)||0,pos=Number(r.position)||0;
   const placePts=pos>0?placementPoints(m,pos):Math.max(0,total-kills*Number(m.kill_points||0));
   row.matchesPlayed++;if(pos===1)row.booyahs++;row.placePts+=placePts;row.kills+=kills;row.total+=total;
   row.perMatch[r.mid]={position:pos,kills,placePts,total};
   summary.kills+=kills;
  }
  summary.scoredMatches=scoredMatchIds.size;
  out.rows=rankRows([...byUser.values()]);
  return out;
 }

 /* Duo / Squad standings */
 const byTeam=new Map();
 const ensureTeam=(key,team,fallbackUser)=>{
  let row=byTeam.get(key);
  if(!row){
   const players=team?(rosterByTeam.get(team.id)||[]):fallbackUser?[fallbackUser]:[];
   const name=team?team.name:fallbackUser?fallbackUser.name:'Team';
   row={key,teamId:team?.id||null,name,tag:team?(Number(team.random)===1?'Random fill':`Slot #${team.slot}`):'',random:Number(team?.random||0),slot:team?.slot||null,
    players,sortKey:name.toLowerCase(),matchesPlayed:0,booyahs:0,placePts:0,kills:0,total:0,perMatch:{}};
   byTeam.set(key,row);
  }
  return row;
 };
 const memberTeam=new Map(members.map(m=>[`${m.tid}:${m.uid}`,m.team_id]));
 const teamResultMatches=new Set(scopedTeamResults.map(r=>r.mid));
 const scoredMatchIds=new Set();

 for(const tr of scopedTeamResults){
  const team=teamById.get(tr.team_id);if(!team)continue;
  scoredMatchIds.add(tr.mid);
  const row=ensureTeam(team.id,team);
  const pos=Number(tr.position)||0,kills=Number(tr.kills)||0,placePts=Number(tr.place_pts)||0,total=Number(tr.score)||0;
  const playerKills=(rosterByTeam.get(team.id)||[]).map(p=>({...p,kills:killsByMatchUser.get(`${tr.mid}:${p.id}`)||0}));
  row.matchesPlayed++;if(pos===1)row.booyahs++;row.placePts+=placePts;row.kills+=kills;row.total+=total;
  row.perMatch[tr.mid]={position:pos,kills,placePts,total,playerKills};
  summary.kills+=kills;
 }

 /* Legacy matches (no team_results): group member rows by their tournament team. */
 for(const m of selected){
  if(teamResultMatches.has(m.id))continue;
  const rows=scopedResults.filter(r=>r.mid===m.id);if(!rows.length)continue;
  scoredMatchIds.add(m.id);
  const grouped=new Map();
  for(const r of rows){
   const u=userById.get(r.uid);if(!u)continue;
   const tid=memberTeam.get(`${m.tid}:${r.uid}`),team=tid?teamById.get(tid):null;
   const key=team?team.id:`solo:${r.uid}`;
   if(!grouped.has(key))grouped.set(key,{team,u,kills:0,total:0,bestPos:0});
   const g=grouped.get(key),k=Number(r.kills)||0,s=Number(r.score)||0,pos=Number(r.position)||0;
   g.kills+=k;g.total+=s;if(pos>0&&(!g.bestPos||pos<g.bestPos))g.bestPos=pos;
  }
  for(const [key,g] of grouped){
   const row=ensureTeam(key,g.team,g.u);
   const placePts=Math.max(0,g.total-g.kills*Number(m.kill_points||0));
   const booyah=g.bestPos===1; // legacy team rows stored per-player positions; one Booyah if any member won
   row.matchesPlayed++;if(booyah)row.booyahs++;row.placePts+=placePts;row.kills+=g.kills;row.total+=g.total;
   row.perMatch[m.id]={position:g.bestPos,kills:g.kills,placePts,total:g.total,playerKills:[],legacy:true};
   summary.kills+=g.kills;
  }
 }
 if(scopedTeamResults.length){
  for(const team of teams)ensureTeam(team.id,team);
 }
 summary.scoredMatches=scoredMatchIds.size;
 out.rows=rankRows([...byTeam.values()]);
 return out;
}
