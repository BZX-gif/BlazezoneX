/* Competitor Toolkit — portable calendar, CSV and host sheet-import helpers.
   Pure functions only; room credentials and private account fields never belong here. */

const encoder=new TextEncoder();
export const cleanQuery=(value,max=60)=>String(value||'').trim().replace(/\s+/g,' ').slice(0,max);

export function csvCell(value){
 if(typeof value==='number'&&Number.isFinite(value))return String(value);
 let text=String(value??'').replace(/\r\n/g,'\n').replace(/\r/g,'\n');
 // Prevent spreadsheet formula execution when user-authored content is exported.
 if(/^\s*[=+\-@]/.test(text))text="'"+text;
 return /[",\n]/.test(text)?`"${text.replace(/"/g,'""')}"`:text;
}

export function toCsv(headers,rows){
 return [headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}

export function downloadName(value,fallback='export'){
 const slug=String(value||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48);
 return `blazezonex-${slug||fallback}`;
}

const icsEscape=value=>String(value??'').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
export const icsStamp=ms=>new Date(Number(ms)).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');

function foldLine(line){
 const parts=[];let current='',bytes=0,limit=75;
 for(const char of line){
  const size=encoder.encode(char).length;
  if(bytes+size>limit){parts.push(current);current=' '+char;bytes=1+size;limit=74;}
  else{current+=char;bytes+=size;}
 }
 parts.push(current);return parts.join('\r\n');
}

export function calendarFile(events,{name='BlazeZoneX schedule',generatedAt=Date.now()}={}){
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//BlazeZoneX//Competitor Toolkit//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH',`X-WR-CALNAME:${icsEscape(name)}`,'X-WR-TIMEZONE:Asia/Kolkata'];
 const stamp=icsStamp(generatedAt);
 for(const event of events){
  const start=Number(event.start),end=Number(event.end)||start+7200000;
  if(!event.uid||!event.title||!Number.isFinite(start)||start<=0||!Number.isFinite(end)||end<=start)continue;
  lines.push('BEGIN:VEVENT',`UID:${icsEscape(event.uid)}`,`DTSTAMP:${stamp}`,`DTSTART:${icsStamp(start)}`,`DTEND:${icsStamp(end)}`,`SUMMARY:${icsEscape(event.title)}`);
  if(event.description)lines.push(`DESCRIPTION:${icsEscape(event.description)}`);
  if(event.url)lines.push(`URL:${icsEscape(event.url)}`);
  const cancelled=event.status==='cancelled';
  lines.push(`LOCATION:${icsEscape(event.location||'Free Fire custom room · India')}`,`STATUS:${cancelled?'CANCELLED':'CONFIRMED'}`,'TRANSP:OPAQUE');
  const reminder=cancelled?0:Number(event.reminderMinutes??30);
  if(reminder>0)lines.push('BEGIN:VALARM','ACTION:DISPLAY',`TRIGGER:-PT${Math.min(1440,Math.round(reminder))}M`,`DESCRIPTION:${icsEscape(event.title)}`,'END:VALARM');
  lines.push('END:VEVENT');
 }
 lines.push('END:VCALENDAR');
 return lines.map(foldLine).join('\r\n')+'\r\n';
}

function parseCsvRows(raw){
 if(typeof raw==='string')raw=raw.replace(/^\uFEFF/,'');
 if(typeof raw!=='string'||!raw.trim())return {error:'Paste at least one score row from the downloaded template.'};
 if(raw.length>12000)return {error:'Score import is too large. Import one match at a time (up to 48 entries).'};
 const rows=[];let row=[],cell='',quoted=false;
 const pushCell=()=>{if(cell.length>160)throw new Error('A score-sheet cell is too long.');row.push(cell.trim());cell='';};
 const pushRow=()=>{pushCell();if(row.some(Boolean))rows.push(row);row=[];};
 try{
  for(let i=0;i<raw.length;i++){
   const ch=raw[i];
   if(quoted){
    if(ch==='"'){if(raw[i+1]==='"'){cell+='"';i++;}else quoted=false;}
    else if(ch==='\r'||ch==='\n')throw new Error('Quoted team names cannot contain line breaks.');
    else cell+=ch;
   }else if(ch==='"'){
    if(cell.trim())throw new Error('Unexpected quote in score sheet.');
    quoted=true;
   }else if(ch===',')pushCell();
   else if(ch==='\n')pushRow();
   else if(ch==='\r'){if(raw[i+1]==='\n')i++;pushRow();}
   else cell+=ch;
  }
  if(quoted)throw new Error('A quoted team name is missing its closing quote.');
  pushRow();
 }catch(error){return {error:error.message};}
 if(rows.length>52||rows.some(r=>r.length>8))return {error:'Use one row per entry and only the columns in the downloaded template.'};
 return {rows};
}

const intText=(value,{min,max,blank=null})=>{
 const text=String(value??'').trim();
 if(!text)return blank;
 if(!/^\d+$/.test(text))return NaN;
 const number=Number(text);
 return Number.isInteger(number)&&number>=min&&number<=max?number:NaN;
};

/* Convert a filled template into the same fields used by the interactive host
   sheet. tournament-service still performs every lifecycle/roster/score check. */
export function parseSheetImport(raw,{tournament,members=[],teams=[],teamMembers=[]}={}){
 const parsed=parseCsvRows(raw);if(parsed.error)return parsed;
 const rows=[...parsed.rows];
 if(rows.length&&/^(player|handle|team)$/i.test(rows[0][0])&&/^(finish|position)/i.test(rows[0][1]||''))rows.shift();
 if(!rows.length)return {error:'The template has headers but no score rows.'};
 const form=new URLSearchParams();let scored=0;
 const record=(position,kills)=>{if(position!==null||kills>0)scored++;};
 try{
 if(tournament.mode==='Solo'){
  const byHandle=new Map(members.map(p=>[String(p.handle).toLowerCase(),p])),seen=new Set();
  rows.forEach((cells,index)=>{
   if(cells.length!==3)throw new Error(`Row ${index+1}: use handle,finish,eliminations.`);
   const key=cells[0].replace(/^@/,'').toLowerCase(),player=byHandle.get(key);
   if(!player)throw new Error(`Row ${index+1}: @${cells[0]||'unknown'} is not registered in this Solo lobby.`);
   if(seen.has(player.id))throw new Error(`Row ${index+1}: @${player.handle} appears more than once.`);
   seen.add(player.id);
   const position=intText(cells[1],{min:1,max:Math.max(1,members.length)}),kills=intText(cells[2],{min:0,max:100,blank:0});
   if(Number.isNaN(position)||Number.isNaN(kills))throw new Error(`Row ${index+1}: check finish # and eliminations for @${player.handle}.`);
   if(position!==null)form.set(`pos_${player.id}`,String(position));
   form.set(`kills_${player.id}`,String(kills));record(position,kills);
  });
 }else{
  const byTeam=new Map(teams.map(team=>[String(team.name).toLowerCase(),team])),seen=new Set();
  const rosterByTeam=new Map(),memberById=new Map(members.map(p=>[p.id,p]));
  for(const tm of teamMembers){
   const player=memberById.get(tm.uid);if(!player)continue;
   if(!rosterByTeam.has(tm.team_id))rosterByTeam.set(tm.team_id,[]);
   rosterByTeam.get(tm.team_id).push(player);
  }
  rows.forEach((cells,index)=>{
   if(cells.length<3)throw new Error(`Row ${index+1}: use team,finish,handle:eliminations,…`);
   const team=byTeam.get(cells[0].toLowerCase());
   if(!team)throw new Error(`Row ${index+1}: team “${cells[0]||'unknown'}” is not registered.`);
   if(seen.has(team.id))throw new Error(`Row ${index+1}: ${team.name} appears more than once.`);
   seen.add(team.id);
   const roster=rosterByTeam.get(team.id)||[],byHandle=new Map(roster.map(p=>[p.handle.toLowerCase(),p])),killsById=new Map();
   for(const token of cells.slice(2)){
    if(!token.trim())continue; // unused placeholder column in an incomplete/legacy roster
    const match=/^@?([a-zA-Z0-9_]{3,24})\s*:\s*(\d*)$/.exec(token);
    if(!match)throw new Error(`Row ${index+1}: “${token}” must look like handle:eliminations.`);
    const player=byHandle.get(match[1].toLowerCase());
    if(!player)throw new Error(`Row ${index+1}: @${match[1]} is not on ${team.name}.`);
    if(killsById.has(player.id))throw new Error(`Row ${index+1}: @${player.handle} has duplicate eliminations.`);
    const kills=intText(match[2],{min:0,max:100,blank:0});
    if(Number.isNaN(kills))throw new Error(`Row ${index+1}: eliminations for @${player.handle} must be 0–100.`);
    killsById.set(player.id,kills);
   }
   const missing=roster.find(p=>!killsById.has(p.id));
   if(missing)throw new Error(`Row ${index+1}: add eliminations for every ${team.name} player (missing @${missing.handle}).`);
   const position=intText(cells[1],{min:1,max:Math.max(1,teams.length)});
   if(Number.isNaN(position))throw new Error(`Row ${index+1}: check team finish # for ${team.name}.`);
   if(position!==null)form.set(`tpos_${team.id}`,String(position));
   let total=0;for(const [uid,kills] of killsById){form.set(`kills_${uid}`,String(kills));total+=kills;}
   record(position,total);
  });
 }
 }catch(error){return {error:error.message||'Could not read the score sheet.'};}
 if(!scored)return {error:'Enter at least one finish # or elimination before importing.'};
 return {form,count:scored};
}

export function sheetTemplate({tournament,members=[],teams=[],teamMembers=[]}={}){
 const memberById=new Map(members.map(p=>[p.id,p]));
 if(tournament.mode==='Solo')return toCsv(['handle','finish','eliminations'],members.map(p=>[p.handle,'',0]));
 const size=tournament.mode==='Duo'?2:4;
 const headers=['team','finish',...Array.from({length:size},(_,i)=>`player_${i+1}_eliminations`)];
 const rows=teams.map(team=>{
  const roster=teamMembers.filter(tm=>tm.team_id===team.id).map(tm=>memberById.get(tm.uid)).filter(Boolean);
  return [team.name,'',...Array.from({length:size},(_,i)=>roster[i]?`${roster[i].handle}:0`:'')];
 });
 return toCsv(headers,rows);
}

export function rosterCsv({tournament,teams=[],teamMembers=[],members=[]}={}){
 if(tournament?.mode==='Solo')return toCsv(['handle','display_name','free_fire_uid'],members.map(p=>[p.handle,p.name,p.ff_uid||'']).sort((a,b)=>a[0].localeCompare(b[0])));
 const memberById=new Map(members.map(p=>[p.id,p])),teamById=new Map(teams.map(t=>[t.id,t]));
 const rows=teamMembers.map(tm=>{
  const p=memberById.get(tm.uid),team=teamById.get(tm.team_id);
  return p&&team?[team.slot,team.name,tm.role,p.handle,p.name,p.ff_uid||'']:null;
 }).filter(Boolean).sort((a,b)=>a[0]-b[0]||a[2].localeCompare(b[2])||a[3].localeCompare(b[3]));
 return toCsv(['slot','team','roster_role','handle','display_name','free_fire_uid'],rows);
}

export function standingsCsv(board){
 const solo=board.kind==='solo';
 return toCsv(['rank',solo?'player':'team',solo?'handle':'roster','matches',solo?'booyahs':'wwcd','placement_points','eliminations','total_points'],board.rows.map(r=>[
  r.rank,r.name,solo?r.handle:r.players.map(p=>'@'+p.handle).join(' | '),r.matchesPlayed,r.booyahs,r.placePts,r.kills,r.total
 ]));
}

export function rankingsCsv(type,rows,offset=0){
 const players=type==='players';
 return toCsv(['rank',players?'player':'organizer','handle',...(players?['matches','eliminations','circuit_points']:['completed_tournaments'])],rows.map((r,i)=>[
  offset+i+1,r.name,r.handle,...(players?[r.played||0,r.kills||0,r.score||0]:[r.score||0])
 ]));
}
