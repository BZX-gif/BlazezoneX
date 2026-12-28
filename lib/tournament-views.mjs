/* BlazeZoneX — tournament UI components:
   official format picker, team/random registration, joined-only lobby credentials,
   host match control center and mode-specific Solo / Duo / Squad leaderboards. */
import {DEFAULT_MAP,DEFAULT_MATCH_COUNT,DEFAULT_PLACEMENT,IST_OFFSET,MAPS,MATCH_COUNTS,MAX_PLANNED_MATCHES,formatInfo,matchMapName,matchPlacement,normalizeMatchCount,plannedMatchLimit,plannedMatchMap,randomTeamName,registrationStart,tournamentMapName,tournamentMatchMaps} from './competition.mjs';
import {hasPlayerAccess} from './access.mjs';

export const DEFAULT_RULES='Standard Free Fire competitive rules. No emulators, hacks or teaming with rival entries. Be in the custom room 15 minutes before match start; Room ID and password appear here for joined players once the host sends them. Scores = placement points + points per elimination. Organizer decisions on rule breaches are final.';

export function orgDisplay(t){
 return (t.org_name&&t.org_name.trim())||t.organizer||'Organizer';
}

export function formatChip(t){
 const f=formatInfo(t);
 const map=tournamentMapName(t),count=normalizeMatchCount(t?.match_count),maps=tournamentMatchMaps(t);
 const mapPlan=count&&maps.length?maps.join(' · '):map;
 return `Free Fire · ${t.mode} · ${f.shortLabel}${mapPlan?` · ${mapPlan}`:''}${count?` · ${count} match${count===1?'':'es'}`:''}`;
}

const pad2=n=>String(n).padStart(2,'0');

/* Occupancy of every lobby slot, in slot order.
   Solo / Open-for-random positions come from registrations.slot; Duo/Squad maps
   each team slot onto its roster. Legacy rows without a stored slot fall into
   the first open positions so no player ever disappears from the list. */
export function buildSlotBoard({usage,teams=[],rosterByTeam=new Map(),members=[]}){
 if(usage.isTeams){
  const bySlot=new Map();
  for(const team of teams){
   const n=Number(team.slot);
   if(Number.isInteger(n)&&n>=1&&n<=usage.capacity&&!bySlot.has(n))bySlot.set(n,team);
  }
  return Array.from({length:usage.capacity},(_,i)=>{
   const slot=i+1,team=bySlot.get(slot)||null;
   return {slot,open:!team,team,roster:team?(rosterByTeam.get(team.id)||[]):[]};
  });
 }
 const bySlot=new Map(),unslotted=[];
 for(const m of members){
  const n=Number(m.slot);
  if(m.slot!==null&&m.slot!==undefined&&Number.isInteger(n)&&n>=1&&n<=usage.capacity&&!bySlot.has(n))bySlot.set(n,m);
  else unslotted.push(m);
 }
 const taken=new Set(bySlot.keys());
 for(const m of unslotted){
  let n=1;while(n<=usage.capacity&&taken.has(n))n++;
  if(n>usage.capacity)break;
  taken.add(n);bySlot.set(n,m);
 }
 return Array.from({length:usage.capacity},(_,i)=>{
  const slot=i+1,player=bySlot.get(slot)||null;
  return {slot,open:!player,player};
 });
}

export function makeTournamentViews(h){
 const {esc,ic,form,field,area,select,date,profile,empty,creatorLinks}=h;

 const matchStatus=(m,room,hasScores)=>room?.status||(hasScores?'finished':'scheduled');
 const statusPill=s=>s==='finished'?'<span class="badge muted">Finished</span>':s==='live'?'<span class="badge live">Live</span>':'<span class="badge open">Scheduled</span>';

 function formatFields(t=null){
  const mode=t?.mode||'Solo',entry=t?.entry_type||(mode==='Solo'?'solo':'teams');
  const f=formatInfo(t||{mode,entry_type:entry,capacity:48});
  return `<div class="format-picker" data-format-picker>
   <div class="format-grid">
    ${select('mode','Game mode',['Solo','Duo','Squad'],undefined,mode)}
    <label class="field" data-entry-wrap${f.kind==='solo'?' hidden':''}><span>Registration format</span><select name="entry_type" data-entry-select>
     <option value="teams"${entry==='teams'?' selected':''}>Team entry — named teams, full roster</option>
     <option value="random"${entry==='random'?' selected':''}>Open for random — 48 players, no team name</option>
    </select></label>
   </div>
   <div class="format-summary" data-format-summary data-mode="${esc(mode)}" data-entry="${esc(entry)}">
    <span class="format-ic">${ic(f.kind==='solo'?'user':'users')}</span>
    <div><b data-format-title>${esc(f.formatLabel)}</b><span data-format-sub>Official 48-player custom lobby · fixed capacity for this format</span></div>
   </div>
   <noscript><p class="card-meta">Solo: 48 players · Duo: 24 teams of 2 or Open for random (48 players) · Squad: 12 teams of 4 or Open for random (48 players).</p></noscript>
  </div>`;
 }

 const istLocalValue=ts=>{
  const n=Number(ts||0);
  if(!Number.isFinite(n)||!n)return '';
  return new Date(n+IST_OFFSET).toISOString().slice(0,16);
 };
 /* Schedule plan shared by the creator wizard and the draft editor:
    registration opens (tournament becomes visible) at reg_start, closes at
    deadline, match 1 starts at starts; then choose the planned number of
    matches (1–6) and one map for EACH match (Match 1 map, Match 2 map, …).
    All six map pickers render; app.js shows only the first N for the chosen
    count, and the service ignores any beyond the planned count. */
 function scheduleFields(t=null){
  const count=normalizeMatchCount(t?.match_count)||DEFAULT_MATCH_COUNT;
  const maps=tournamentMatchMaps(t||{});
  const mapFields=Array.from({length:MAX_PLANNED_MATCHES},(_,i)=>
   `<div class="match-map-field" data-match-map="${i+1}"${i+1>count?' hidden':''}>${select(`match_map_${i+1}`,`Match ${i+1} map`,MAPS,undefined,maps[i]||tournamentMapName(t)||DEFAULT_MAP)}</div>`).join('');
  return `<div class="schedule-fields" data-schedule-fields>
   <div class="format-grid">
    ${field('reg_start','Registration start (IST)','datetime-local',`required value="${esc(istLocalValue(registrationStart(t||{})))}"`)}
    ${field('deadline','Registration end (IST)','datetime-local',`required value="${esc(istLocalValue(t?.deadline))}"`)}
    ${field('starts','First match start (IST)','datetime-local',`required value="${esc(istLocalValue(t?.starts))}"`)}
    ${select('match_count','Number of matches',MATCH_COUNTS,Object.fromEntries(MATCH_COUNTS.map(n=>[n,`${n} match${n===1?'':'es'}`])),count)}
   </div>
   <div class="format-grid match-map-fields" data-match-map-fields>${mapFields}</div>
   <p class="card-meta">Pick a map for every match — e.g. Match 1 Bermuda, Match 2 Kalahari, Match 3 Purgatory. Order matters: registration start &lt; registration end &lt; first match. The tournament becomes visible when registration starts, registration closes at the end time, and you then schedule each match time in the control room; each match is created with its planned map.</p>
  </div>`;
 }

 /* Radio-slot picker inside the join form: every open slot is selectable, taken
   slots are disabled and show who holds them. Works without JavaScript. */
 function slotPicker({usage,board}){
  const cells=board.map(s=>{
   const off=s.open?'':' disabled',req=s.open?' required':'';
   if(usage.isTeams){
    const roster=s.open?[]:s.roster;
    const openSeats=Array.from({length:Math.max(0,usage.teamSize-roster.length)},()=>'<i class="seat open">open</i>').join('');
    return `<label class="slot-cell team-slot${s.open?'':' taken'}">
     <input type="radio" name="slot" value="${s.slot}"${off}${req}>
     <span class="slot-no">Slot ${pad2(s.slot)}</span>
     <span class="slot-who">${s.open?`Open ${esc(usage.noun)} slot`:esc(s.team.name)}</span>
     <span class="slot-seats">${roster.map(p=>`<i class="seat">${esc(p.name)}${p.role==='captain'?' · C':''}</i>`).join('')}${openSeats}</span>
    </label>`;
   }
   return `<label class="slot-cell${s.open?'':' taken'}">
    <input type="radio" name="slot" value="${s.slot}"${off}${req}>
    <span class="slot-no">${pad2(s.slot)}</span>
    <span class="slot-who">${s.open?'Open slot':`@${esc(s.player.handle)}`}</span>
   </label>`;
  }).join('');
  return `<fieldset class="slot-picker${usage.isTeams?' teams':''}"><legend>Select your slot</legend>
   <p class="slot-hint">${usage.isTeams
    ?`Pick which of the ${usage.capacity} ${esc(usage.unit)} your ${esc(usage.noun)} takes — each slot holds ${usage.teamSize} players. Filled slots are locked.`
    :`Pick which of the ${usage.capacity} lobby slots is yours. Taken slots are locked.`}</p>
   <div class="slot-grid${usage.isTeams?' team':''}">${cells}</div></fieldset>`;
 }

 function joinPanel({t,u,mine,joined,usage,myMembership,myTeam,myRoster,isOpen,slots=[]}){
  if(mine)return `<p class="notice">${ic('check')}<span>You are the host · ${usage.used}/${usage.capacity} ${esc(usage.unit)} registered (${membersCountNote(usage)}).</span></p>`;
  let body='';
  if(joined){
   body+=`<p class="notice">${ic('check')}<span>You are registered${myTeam?` for <b>${esc(myTeam.name)}</b>`:''}.</span></p>`;
   if(myTeam){
    body+=`<div class="my-entry ${usage.kind}"><div class="my-entry-head"><b>${esc(myTeam.name)}</b><span class="chip">${Number(myTeam.random)===1?'Open for random':`Slot #${myTeam.slot}`}</span></div><ul class="chips">${myRoster.map(p=>`<li>${profile(p.name,p.handle)}${p.role==='captain'?' <span class="card-meta">(C)</span>':''}</li>`).join('')}</ul></div>`;
   }
   if(isOpen&&hasPlayerAccess(u)){
    if(myMembership?.role==='captain'&&usage.isTeams)body+=form(`/tournaments/${t.id}/leave`,'','Withdraw team','inline danger')+'<p class="card-meta">Withdrawing removes your full team before registration closes.</p>';
    else if(usage.isTeams)body+=`<p class="card-meta">Your roster is managed by captain @${esc(myRoster.find(p=>p.role==='captain')?.handle||'captain')} until registration closes.</p>`;
    else body+=form(`/tournaments/${t.id}/leave`,'','Leave tournament','inline danger');
   }
   return body;
  }
  if(!isOpen){
   if(t.status==='Published'&&registrationStart(t)>Date.now())return `<p class="card-meta">Registration opens ${date(registrationStart(t))} — the tournament becomes visible and slots open then.</p>`;
   return `<p class="card-meta">${t.status==='Published'?'Registration is closed.':t.status==='Draft'?(mine?'Draft — only you can see this yet. Publish it in the control room below and it appears on the Tournament page from registration start until registration end.':'Draft — not open for registration.'):t.status==='Cancelled'?'This tournament was cancelled.':'Registration is not open.'}</p>`;
  }
  if(!u)return `<a class="button secondary" href="/login?next=${encodeURIComponent(`/tournaments/${t.id}#registration`)}">Sign in to register</a>`;
  if(!hasPlayerAccess(u))return `<p class="card-meta">This staff or organizer account type cannot enter as a player.</p>`;
  if(usage.full)return `<p class="notice warn">${ic('alert')}<span>Lobby full · ${usage.used}/${usage.capacity} ${esc(usage.unit)} registered.</span></p>`;
  if(usage.isTeams){
   const mates=Array.from({length:usage.teamSize-1},(_,i)=>field(`mate_${i+1}`,`Teammate ${i+1} @username`,'text',`required maxlength="24" pattern="[a-zA-Z0-9_]{3,24}" placeholder="teammate username"`)).join('');
   return `<details class="join-sheet" open><summary>${ic('users')}<span>Register your ${esc(usage.noun)} · ${usage.left} team slots left</span></summary>${form(`/tournaments/${t.id}/join`,
    `${slots.length?slotPicker({usage,board:slots}):''}<p class="card-meta">You enter as captain (@${esc(u.handle)}). Add ${usage.teamSize-1} teammate${usage.teamSize===2?'':'s'} with eligible BlazeZoneX accounts — everyone on the roster gets lobby access and appears on the ${esc(usage.noun)} leaderboard.</p>
     ${field('team_name',`${usage.group} name`,'text','required minlength="2" maxlength="40" placeholder="Your official team name"')}
     <div class="mate-grid">${mates}</div>`,`Register ${usage.noun} (${usage.teamSize} players)`,'panel form primary')}</details>`;
  }
  if(usage.isRandom){
   return `<div class="join-random"><p class="card-meta"><b>Open for random:</b> join without a team name. Up to 48 players enter individually and are grouped into ${esc(usage.noun)}s of ${usage.teamSize}.</p>${form(`/tournaments/${t.id}/join`,'','Join as random','inline primary')}</div>`;
  }
  if(!slots.length)return form(`/tournaments/${t.id}/join`,'','Join tournament','inline primary');
  return `<details class="join-sheet" open><summary>${ic('user')}<span>Pick your slot · ${usage.left} of ${usage.capacity} open</span></summary>${form(`/tournaments/${t.id}/join`,slotPicker({usage,board:slots}),'Join tournament','panel form primary')}</details>`;
 }
 const membersCountNote=usage=>usage.isTeams?`${usage.maxPlayers} max players`:usage.isRandom?`auto ${usage.noun}s of ${usage.teamSize}`:`${usage.left} slots left`;

 function participantsSection({t,usage,teams,rosterByTeam,members,slots=[]}){
  // Solo: the numbered slot list — every lobby position, taken or open.
  if(!usage.isTeams&&!usage.isRandom){
   if(!slots.length)return `<section id="participants"><div class="section-head"><div><p class="eyebrow">Solo lobby</p><h2>Participants</h2></div><span class="chip">${usage.used}/${usage.capacity} players</span></div>${members.length?`<ul class="chips">${members.map(m=>`<li>${profile(m.name,m.handle)}</li>`).join('')}</ul>`:empty('No players joined yet','Individual slots are open to 48 players.','users')}</section>`;
   const cells=slots.map(s=>s.open
    ?`<div class="board-cell open"><span class="board-no">${pad2(s.slot)}</span><span class="board-who">Open slot</span></div>`
    :`<div class="board-cell taken"><span class="board-no">${pad2(s.slot)}</span><span class="board-who">${profile(s.player.name,s.player.handle)}</span></div>`).join('');
   return `<section id="participants"><div class="section-head"><div><p class="eyebrow">Solo lobby</p><h2>Slot list</h2><p>Every slot holds one player — the number is the lobby position the host sees.</p></div><span class="chip">${usage.used}/${usage.capacity} players</span></div><div class="slot-board solo">${cells}</div></section>`;
  }
  const playersJoined=members.length;
  const teamCard=(team,roster)=>{
   const blanks=Number(team.random)===1?Array.from({length:Math.max(0,team.size-roster.length)},()=>'<li class="open-slot">Open random slot</li>').join(''):'';
   return `<article class="team-entry ${usage.kind}${Number(team.random)===1?' random':''}">
    <div class="team-entry-top"><span class="slot-num">#${pad2(team.slot)}</span><span class="badge ${Number(team.random)===1?'muted':'open'}">${Number(team.random)===1?'Random group':`${roster.length}/${team.size} roster`}</span></div>
    <h3>${esc(team.name)}</h3>
    <ul class="team-roster">${roster.map(p=>`<li>${profile(p.name,p.handle)}${p.role==='captain'?'<span class="cap-tag">C</span>':''}</li>`).join('')}${blanks}</ul>
   </article>`;
  };
  // Team formats show EVERY slot, including the ones no squad has claimed yet.
  let cards='';
  if(usage.isTeams&&slots.length){
   cards=slots.map(s=>s.open
    ?`<article class="team-entry ${usage.kind} empty-slot"><div class="team-entry-top"><span class="slot-num">#${pad2(s.slot)}</span><span class="badge muted">Open slot</span></div><h3>Open ${esc(usage.noun)} slot</h3><ul class="team-roster">${Array.from({length:usage.teamSize},()=>'<li class="open-slot">Open player slot</li>').join('')}</ul></article>`
    :teamCard(s.team,s.roster)).join('');
  }else{
   cards=teams.map(team=>teamCard(team,rosterByTeam.get(team.id)||[])).join('');
  }
  const showEmpty=!(usage.isTeams&&slots.length)&&!teams.length;
  return `<section id="participants"><div class="section-head"><div><p class="eyebrow">${usage.isRandom?'Open for random':'Team lobby'}</p><h2>${usage.isRandom?'Players & auto groups':usage.isTeams?'Slot list':'Registered teams'}</h2><p>${playersJoined}/${usage.maxPlayers} players · ${usage.isTeams?`${usage.used}/${usage.capacity} ${esc(usage.unit)}`:`auto-grouped into ${esc(usage.noun)}s of ${usage.teamSize}`}</p></div><span class="chip">${usage.isTeams?`${usage.left} team slots left`:`${usage.left} player slots left`}</span></div>${showEmpty?empty(usage.isRandom?'No random entries yet':`No ${usage.noun}s registered yet`,usage.isRandom?`Join individually — ${esc(usage.noun)} groups fill automatically without team names.`:`Captains register a ${esc(usage.noun)} name with ${usage.teamSize} players.`,'users'):`<div class="team-grid ${usage.kind}">${cards}</div>`}</section>`;
 }

 function credentialBox(m,room){
  if(Number(room?.sent)===1){
   return `<div class="room-creds">
    <div class="cred"><span>Room ID</span><button type="button" class="copy-button" data-copy="${esc(room.room_id)}" aria-label="Copy Room ID ${esc(room.room_id)}">${esc(room.room_id)}</button></div>
    <div class="cred"><span>Password</span><button type="button" class="copy-button" data-copy="${esc(room.room_pass)}" aria-label="Copy room password ${esc(room.room_pass)}">${esc(room.room_pass)}</button></div>
    ${room.note?`<p class="cred-note">${esc(room.note)}</p>`:''}
    <p class="cred-meta">Sent by host · ${date(room.sent_at)} · tap to copy</p>
   </div>`;
  }
  return `<p class="room-waiting">${ic('clock')}<span>Waiting for the host to send Room ID &amp; password.</span></p>${m.room?`<p class="prose">${esc(m.room)}</p>`:''}`;
 }

 function scheduleSection({t,matches,rooms,results,teamResults,mine,joined}){
  if(!matches.length)return `<section><div class="section-head"><div><p class="eyebrow">Schedule</p><h2>Match schedule</h2></div></div>${empty('No matches scheduled','Check back after the host publishes a match.','calendar')}</section>`;
  const roomBy=new Map(rooms.map(r=>[r.mid,r]));
  const scored=new Set([...results.map(r=>r.mid),...teamResults.map(r=>r.mid)]);
  const cards=matches.map((m,i)=>{
   const room=roomBy.get(m.id),st=matchStatus(m,room,scored.has(m.id));
   let access='';
   if(joined&&!mine)access=credentialBox(m,room);
   else if(mine)access=`<p class="card-meta">${Number(room?.sent)===1?`Room ID &amp; password sent · ${date(room.sent_at)}`:'Room ID &amp; password not sent yet.'} <a href="#host-match-${esc(m.id)}">Manage match</a></p>`;
   else access=`<p class="room-locked">${ic('alert')}<span>Room ID &amp; password are visible only to joined players after the host sends them.</span></p>`;
   const mapName=matchMapName(m,t);
   return `<article class="card match-card ${st}" id="match-${esc(m.id)}"><div class="card-top"><span class="chip">Match ${i+1}</span>${statusPill(st)}</div><h3>${esc(m.title)}</h3><p class="card-meta">${m.starts>Date.now()?`<time data-cd="${m.starts}">${date(m.starts)}</time>`:date(m.starts)}${mapName?` · ${esc(mapName)}`:''}</p>${access}</article>`;
  }).join('');
  const planned=normalizeMatchCount(t?.match_count),tMap=tournamentMapName(t),mapPlan=tournamentMatchMaps(t);
  const planText=planned&&mapPlan.length?` Match maps: ${mapPlan.map((mp,i)=>`${i+1}) ${esc(mp)}`).join(' · ')}.`:tMap?` ${esc(tMap)} ·`:'';
  return `<section><div class="section-head"><div><p class="eyebrow">Lobby &amp; schedule</p><h2>Matches &amp; room access</h2><p>${planned?`${planned} planned match${planned===1?'':'es'}${matches.length?` · ${matches.length} scheduled`:''}.`:''}${planText} ${joined&&!mine?'Your Room ID & password appear on each match once the host sends them.':'Custom lobby schedule for this series.'}</p></div></div><div class="grid">${cards}</div></section>`;
 }

 function podium(board){
  const top=board.rows.slice(0,3);if(top.length<3)return '';
  return `<div class="lb-podium ${board.kind}">${top.map(r=>`<div class="podium-step rank-${r.rank}"><span class="podium-rank">#${r.rank}</span><b>${esc(r.name)}</b><span class="podium-sub">${board.kind==='solo'?`@${esc(r.handle)}`:`${r.players.length} player${r.players.length===1?'':'s'}`}</span><strong>${r.total}<small> pts</small></strong></div>`).join('')}</div>`;
 }

 function boardTabs(t,board){
  const scored=board.matches.filter(m=>m.hasScores);
  if(!scored.length)return '';
  return `<div class="tabs lb-tabs"><a href="/tournaments/${esc(t.id)}#standings"${!board.matchId?' class="on" aria-current="page"':''}>Overall</a>${scored.map((m,i)=>`<a href="/tournaments/${esc(t.id)}?match=${encodeURIComponent(m.id)}#standings"${board.matchId===m.id?' class="on" aria-current="page"':''}>Match ${i+1}</a>`).join('')}</div>`;
 }

 function soloBoard(board){
  return `<div class="lb lb-solo">
   ${podium(board)}
   <div class="table-wrap"><table class="data lb-table"><thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col" class="num">Matches</th><th scope="col" class="num">Booyah</th><th scope="col" class="num">Place pts</th><th scope="col" class="num">Elims</th><th scope="col" class="num">Total</th></tr></thead><tbody>
   ${board.rows.map(r=>`<tr class="${r.rank<=3?`top-${r.rank}`:''}"><td class="num"><span class="lb-rank">${r.rank}</span></td><td>${profile(r.name,r.handle)}</td><td class="num">${r.matchesPlayed}</td><td class="num">${r.booyahs}</td><td class="num">${r.placePts}</td><td class="num">${r.kills}</td><td class="num lb-total">${r.total}</td></tr>`).join('')}
   </tbody></table></div></div>`;
 }

 function duoBoard(board){
  return `<div class="lb lb-duo">
   ${board.summary.scoredMatches?`<div class="duo-legend"><span>Duo standings</span><span>Placement counts once · eliminations combined across both teammates</span></div>`:''}
   <div class="table-wrap"><table class="data lb-table duo-table"><thead><tr><th scope="col">#</th><th scope="col">Duo</th><th scope="col" class="num">Matches</th><th scope="col" class="num">Booyah</th><th scope="col" class="num">Place</th><th scope="col" class="num">Team elims</th><th scope="col" class="num">Total</th></tr></thead><tbody>
   ${board.rows.map(r=>{
    const pm=board.matchId?r.perMatch[board.matchId]:null;
    return `<tr class="${r.rank<=3?`top-${r.rank}`:''}"><td class="num"><span class="lb-rank duo">${r.rank}</span></td><td><div class="duo-cell"><span class="duo-mark" aria-hidden="true">${esc(r.name.trim().slice(0,2).toUpperCase()||'DU')}</span><div><div class="team-line"><b>${esc(r.name)}</b>${r.tag?`<span class="team-tag">${esc(r.tag)}</span>`:''}</div><div class="pair-links">${r.players.map(p=>{const pk=pm?.playerKills?.find(x=>x.id===p.id);return `<span class="pair-p">${profile(p.name,p.handle)}${pk?`<small>${pk.kills} el</small>`:''}</span>`;}).join('<span class="pair-x">+</span>')}</div></div></div></td><td class="num">${r.matchesPlayed}</td><td class="num">${r.booyahs}</td><td class="num">${r.placePts}</td><td class="num">${r.kills}</td><td class="num lb-total">${r.total}</td></tr>`;
   }).join('')}
   </tbody></table></div></div>`;
 }

 function squadBoard(board){
  return `<div class="lb lb-squad">
   <div class="squad-board-head"><span>Tactical squad standings</span><span>WWCD · placement once per squad · 4-man elimination total</span></div>
   <div class="squad-rows">
    <div class="squad-cols" aria-hidden="true"><span>Rank / Squad</span><span>Matches</span><span>WWCD</span><span>Place</span><span>Elims</span><span>Total</span></div>
    ${board.rows.map(r=>{
     const pm=board.matchId?r.perMatch[board.matchId]:null;
     return `<article class="squad-line ${r.rank===1?'leader':''} ${r.rank<=3?`top-${r.rank}`:''}">
      <div class="squad-id"><span class="squad-rank">${String(r.rank).padStart(2,'0')}</span><span class="squad-crest" aria-hidden="true">${esc(r.name.trim().slice(0,2).toUpperCase()||'SQ')}</span><div><div class="team-line"><h3>${esc(r.name)}</h3>${r.tag?`<span class="team-tag">${esc(r.tag)}</span>`:''}</div><div class="squad-roster">${r.players.map(p=>{const pk=pm?.playerKills?.find(x=>x.id===p.id);return `<span>${profile(p.name,p.handle)}${pk?`<small>${pk.kills} el</small>`:''}</span>`;}).join('')}</div></div></div>
      <div class="squad-stat"><span>Matches</span><b>${r.matchesPlayed}</b></div>
      <div class="squad-stat"><span>WWCD</span><b>${r.booyahs}</b></div>
      <div class="squad-stat"><span>Place</span><b>${r.placePts}</b></div>
      <div class="squad-stat"><span>Elims</span><b>${r.kills}</b></div>
      <div class="squad-stat total"><span>Total</span><b>${r.total}</b></div>
     </article>`;
    }).join('')}
   </div></div>`;
 }

 function leaderboardSection({t,board}){
  const champion=!board.matchId&&t.status==='Completed'&&board.rows[0];
  const body=!board.summary.scoredMatches?empty('Leaderboard not published yet','Once the host finishes a match and saves the match sheet, official standings appear here.','chart')
   :`<div class="lb-meta"><span>${board.matchId?'Single-match standings':'Series overall standings'}</span><span>${board.rows.length} ${board.kind==='solo'?'players':board.format.unit} · ${board.summary.kills} eliminations · sorted by total, Booyah/WWCD, then eliminations</span></div>${champion?`<div class="lb-champion ${board.kind}"><span class="eyebrow">Champion</span><b>${esc(champion.name)}</b><span>${champion.total} points · ${champion.booyahs} ${board.kind==='squad'?'WWCD':'Booyah'}${champion.booyahs===1?'':'s'}</span></div>`:''}${board.kind==='solo'?soloBoard(board):board.kind==='duo'?duoBoard(board):squadBoard(board)}`;
  return `<section id="standings"><div class="section-head"><div><p class="eyebrow">Official scoring</p><h2>${t.mode} leaderboard</h2></div></div>${boardTabs(t,board)}<p class="filter-note">Host-submitted match sheets; corrections are audited. Tie-breakers: total points → Booyah/WWCD → eliminations → placement points.</p>${body}</section>`;
 }

 function sheetForm({t,m,fmt,teams,rosterByTeam,members,existingResults,existingTeamResults}){
  const resByUser=new Map(existingResults.filter(r=>r.mid===m.id).map(r=>[r.uid,r]));
  const trByTeam=new Map(existingTeamResults.filter(r=>r.mid===m.id).map(r=>[r.team_id,r]));
  const hasOld=existingResults.some(r=>r.mid===m.id)||existingTeamResults.some(r=>r.mid===m.id);
  const numInput=(name,value,max,min=0)=>`<input type="number" name="${esc(name)}" min="${min}" max="${max}" inputmode="numeric" value="${value===null||value===undefined?'':esc(value)}" placeholder="—">`;
  let rows='';
  if(fmt.kind==='solo'){
   const maxPos=Math.max(1,members.length);
   rows=`<div class="sheet-grid solo-sheet"><div class="sheet-head"><span>Player</span><span>Finish # (1–${maxPos})</span><span>Elims</span></div>${members.map(p=>{
    const r=resByUser.get(p.id);
    return `<div class="sheet-row"><span>${profile(p.name,p.handle)}</span><label><span class="sr-only">Finish # for ${esc(p.name)}</span>${numInput(`pos_${p.id}`,r?.position??'',maxPos,1)}</label><label><span class="sr-only">Eliminations for ${esc(p.name)}</span>${numInput(`kills_${p.id}`,r?.kills??0,100)}</label></div>`;
   }).join('')}</div>`;
  }else{
   const maxPos=Math.max(1,teams.length);
   rows=`<div class="sheet-teams ${fmt.kind}">${teams.map(team=>{
    const tr=trByTeam.get(team.id),roster=rosterByTeam.get(team.id)||[];
    return `<fieldset class="sheet-team"><legend><span>#${team.slot}</span> ${esc(team.name)}</legend><div class="sheet-team-grid"><label class="field"><span>Team finish # (1–${maxPos})</span>${numInput(`tpos_${team.id}`,tr?.position??'',maxPos,1)}</label>${roster.map(p=>{
     const r=resByUser.get(p.id);
     return `<label class="field"><span>@${esc(p.handle)} elims</span>${numInput(`kills_${p.id}`,r?.kills??0,100)}</label>`;
    }).join('')}</div></fieldset>`;
   }).join('')}</div>`;
  }
  return form(`/tournaments/${t.id}/leaderboard`,`<input type="hidden" name="match" value="${esc(m.id)}"><p class="card-meta">Placement table: ${esc(matchPlacement(m).join(' · '))} + ${m.kill_points} pt/elim. ${fmt.kind==='solo'?'Each finish # must be unique.':`Each team finish # is unique; placement points count once and teammate eliminations add together.`} Blank finish + 0 elims = unscored.</p>${rows}`,hasOld?'Save leaderboard correction':'Publish match leaderboard',`form sheet-form ${fmt.kind}`);
 }

 function hostMatchCenter({t,fmt,matches,rooms,teams,rosterByTeam,members,results,teamResults,canManage,approved}){
  if(!['Published','Registration Closed','Ongoing','Completed'].includes(t.status))return '';
  const accessNote=!approved?`<p class="notice warn">${ic('lock')}<span>New tournaments and publishing are locked until admin approval. You can still send rooms, finish and score matches, or cancel/delete your existing events.</span></p>`:'';
  if(!canManage)return accessNote;
  const roomBy=new Map(rooms.map(r=>[r.mid,r]));
  const defaultTitle=`Match ${matches.length+1}`;
  const plannedCount=normalizeMatchCount(t?.match_count),plannedLimit=plannedMatchLimit(t),tournamentMap=tournamentMapName(t)||DEFAULT_MAP;
  const nextMap=plannedMatchMap(t,matches.length+1)||tournamentMap;
  const createForm=t.status!=='Completed'&&matches.length<plannedLimit?`<details class="match-create"${matches.length?'':' open'}><summary>${ic('plus')}<span>Schedule match ${matches.length+1}${plannedCount?` of ${plannedCount}`:''}</span></summary>${form(`/tournaments/${t.id}/match`,
   field('title','Match title','text',`required maxlength="85" value="${esc(defaultTitle)}"`)+
   field('starts','Match start (IST)','datetime-local','required')+
   select('map_name',`Map for match ${matches.length+1}`,MAPS,undefined,nextMap)+
   `<div class="format-grid">${field('placement','Placement points (comma-separated)','text',`required maxlength="300" value="${DEFAULT_PLACEMENT.join(',')}"`)}${field('kill_points','Points per elimination','number','required min="0" max="100" value="1"')}</div>`,'Create match','panel form primary')}</details>`:plannedCount?`<p class="card-meta">All ${plannedCount} planned match${plannedCount===1?' is':'es are'} scheduled.</p>`:'';
  const list=matches.map((m,i)=>{
   const room=roomBy.get(m.id),mResults=results.filter(r=>r.mid===m.id),mTeamResults=teamResults.filter(r=>r.mid===m.id);
   const st=matchStatus(m,room,mResults.length+mTeamResults.length>0);
   const started=Date.now()>=m.starts;
   const roomForm=form(`/tournaments/${t.id}/room`,`<input type="hidden" name="match" value="${esc(m.id)}"><div class="format-grid">${field('room_id','Room ID','text',`required maxlength="32" value="${esc(room?.room_id||'')}" placeholder="Custom room ID"`)}${field('room_pass','Room password','text',`required maxlength="32" value="${esc(room?.room_pass||'')}" placeholder="Room password"`)}</div>${field('note','Map / lobby note (optional)','text',`maxlength="300" value="${esc(room?.note||'')}" placeholder="Bermuda · join 15 min early"`)}<p class="card-meta">${Number(room?.sent)===1?`Last sent ${date(room.sent_at)} — saving sends the updated credentials to joined players.`:'Only joined players (and your registered teammates) will see these credentials.'}</p>`,Number(room?.sent)===1?'Resend ID & pass to joined players':'Send ID & pass to joined players','form primary');
   const actions=[];
   if(st==='scheduled')actions.push(form(`/tournaments/${t.id}/match-state`,`<input type="hidden" name="match" value="${esc(m.id)}"><input type="hidden" name="state" value="live">`,'Mark live','inline'));
   if(st!=='finished')actions.push(started?form(`/tournaments/${t.id}/match-state`,`<input type="hidden" name="match" value="${esc(m.id)}"><input type="hidden" name="state" value="finished">`,'Finish match & fill leaderboard','inline primary'):`<span class="card-meta">Leaderboard unlocks at match start (${date(m.starts)}).</span>`);
   const legacySheet=!room&&started&&['Ongoing','Completed'].includes(t.status)&&!(mResults.length+mTeamResults.length);
   const sheet=st==='finished'||mResults.length+mTeamResults.length>0||legacySheet?sheetForm({t,m,fmt,teams,rosterByTeam,members,existingResults:results,existingTeamResults:teamResults}):'';
   const importSheet=sheet&&members.length?`<details class="bulk-import"><summary>${ic('download')}<span>Import a filled CSV score sheet</span></summary><p class="card-meta">Download the template pre-filled with this tournament’s exact handles/teams, fill finish # and eliminations in any spreadsheet, then paste its CSV rows here. Importing <b>replaces this match’s current sheet</b> after the same scoring and roster validation.</p><a class="btn-sm" href="/tournaments/${esc(t.id)}/sheet.csv" download>${ic('download')}Download roster-matched CSV template</a>${form(`/tournaments/${t.id}/import`,`<input type="hidden" name="match" value="${esc(m.id)}"><label class="field"><span>Paste filled CSV (including the header row)</span><textarea name="csv" required maxlength="12000" rows="6" spellcheck="false" placeholder="${fmt.kind==='solo'?'handle,finish,eliminations':'team,finish,player_1_eliminations,…'}"></textarea></label>`,'Validate & import match sheet','form secondary')}</details>`:'';
   return `<details class="match-admin ${st}" id="host-match-${esc(m.id)}"${st!=='finished'||!matches.slice(i+1).some(x=>matchStatus(x,roomBy.get(x.id))!=='finished')?' open':''}>
    <summary><span class="chip">M${i+1}</span><span class="match-admin-title">${esc(m.title)}${matchMapName(m,t)?` · ${esc(matchMapName(m,t))}`:''}</span>${statusPill(st)}<span class="match-admin-when">${date(m.starts)}</span></summary>
    <div class="match-admin-body">
     <div class="actions match-admin-actions">${actions.join('')}${t.status==='Completed'?'<span class="card-meta">Match history is locked on completed events.</span>':form(`/tournaments/${t.id}/delete-match`,`<input type="hidden" name="match" value="${esc(m.id)}">`,'Delete match','inline danger')}</div>
     ${st!=='finished'?`<div class="host-sub"><h4>Send lobby credentials</h4>${roomForm}</div>`:''}
     ${sheet?`<div class="host-sub"><div class="host-sheet-head"><h4>Match ${i+1} leaderboard sheet · ${esc(fmt.kind)}</h4>${importSheet}</div>${members.length?sheet:'<p class="card-meta">No registered players to score.</p>'}</div>`:''}
    </div>
   </details>`;
  }).join('');
  const mapPlan=tournamentMatchMaps(t);
  const mapSummary=plannedCount&&mapPlan.length?`Match maps: ${mapPlan.map((mp,i)=>`${i+1}) ${esc(mp)}`).join(' · ')}.`:`Tournament map: ${esc(tournamentMap)}.`;
  return `${accessNote}<div class="host-block"><div class="section-head compact"><div><p class="eyebrow">Match operations</p><h3>Matches, Room ID &amp; password, leaderboards</h3><p>${plannedCount?`${plannedCount} planned match${plannedCount===1?'':'es'} · ${matches.length} scheduled. `:''}${mapSummary} ${members.length} registered player${members.length===1?'':'s'} receive sent credentials${teams.length?` across ${teams.length} ${esc(fmt.unit)}`:''}.</p></div><a class="btn-sm" href="/tournaments/${esc(t.id)}/roster.csv" download>${ic('download')}Export check-in roster CSV</a></div>${createForm}<div class="match-admin-list">${list}</div></div>`;
 }

 function hostControls(opts){
  const {t,approved,next}=opts;
  const status=(s,reason='',label='')=>form(`/tournaments/${t.id}/status`,`<input name="status" type="hidden" value="${s}">${reason}`,label||(s==='Cancelled'?'Cancel tournament':`Move to ${s}`),s==='Cancelled'?'panel form danger':'panel form primary');
  let lifecycle='';
  if(next){
   lifecycle=next==='Published'&&!approved?`<p class="notice warn">${ic('alert')}<span>Publishing is locked until an admin approves your organizer access request.</span></p>`
    :`<div class="host-lifecycle"><div class="lifecycle-next"><div><p class="eyebrow">Tournament lifecycle</p><h3>${next==='Published'?'Publish this tournament':'Ready for the next stage?'}</h3><p>${next==='Published'?`Publishing makes it visible on the Tournament page from <b>registration start (${date(registrationStart(t)||t.deadline)})</b> until <b>registration end (${date(t.deadline)})</b>. The first match is on match day (${date(t.starts)}) — registration runs on its own window before that.`:`Move from <b>${esc(t.status)}</b> to <b>${esc(next)}</b>. Players see status changes immediately.`}</p></div>${status(next,'',next==='Published'?'Publish tournament':'')}</div><details class="cancel-event"><summary>${ic('alert')}<span>Cancel this tournament</span></summary>${status('Cancelled',area('reason','Cancellation reason (shown to players)',500),'Cancel tournament')}</details></div>`;
  }
  const edit=t.status==='Draft'?`<div class="host-block"><p class="eyebrow">Draft setup</p><h3>Edit draft</h3>${form(`/tournaments/${t.id}/edit`,field('title','Tournament title','text',`required maxlength="85" value="${esc(t.title)}"`)+formatFields(t)+scheduleFields(t)+`<label class="field"><span>Description</span><textarea name="description" required maxlength="1500">${esc(t.description)}</textarea></label><label class="field"><span>Rules</span><textarea name="rules" required maxlength="2000">${esc(t.rules)}</textarea></label><label class="check"><input type="checkbox" name="private" value="yes" ${Number(t.private)===1||t.private===true?'checked':''}> Private — only visible with the code</label>`,'Save draft')}</div>`:'';
  const deletable=['Draft','Cancelled','Completed'].includes(t.status);
  const danger=`<div class="danger-zone"><div><p class="eyebrow danger-eyebrow">Danger zone</p><h3>Delete tournament</h3><p class="card-meta">${deletable?'Permanently deletes this tournament together with every match, sent room credential, team, registration, leaderboard score and related report. Deleted pages are reclaimed and standings recalculate automatically.':'Cancel this tournament before deleting it so active players are notified by its cancelled status first.'}</p></div>${deletable?form(`/tournaments/${t.id}/delete`,`<label class="check"><input type="checkbox" name="confirm" value="yes" required> Permanently delete ${esc(t.title)} and all of its data</label>`,'Delete tournament permanently','form danger'):''}</div>`;
  return `<section class="panel console host-console" id="host-controls"><div><p class="eyebrow">Host only</p><h2>Tournament control room</h2><p>Organizer: <b>${esc(orgDisplay(t))}</b> · ${esc(t.mode)} · ${esc(opts.fmt.formatLabel)}</p></div>${lifecycle}${edit}${hostMatchCenter(opts)}${danger}</section>`;
 }

 function joinedLobbyPanel(items){
  if(!items.length)return '';
  return `<section class="panel joined-lobbies"><div class="section-head compact"><div><p class="eyebrow">Joined tournaments</p><h2>Your match access</h2><p>Room ID &amp; password sent by your hosts appear here and on the tournament page.</p></div></div><div class="stack">${items.map(x=>`<article class="joined-item"><div class="joined-item-head"><div><a class="joined-title" href="/tournaments/${esc(x.id)}">${esc(x.title)}</a><p class="card-meta">${esc(orgDisplay(x))} · ${esc(x.mode)}${x.teamName?` · <b>${esc(x.teamName)}</b>`:''}</p></div><a class="btn-sm" href="/tournaments/${esc(x.id)}">Open tournament</a></div>${x.nextMatch?`<div class="joined-match"><span class="chip">${esc(x.nextMatch.title)} · ${date(x.nextMatch.starts)}</span>${Number(x.nextMatch.sent)===1||x.nextMatch.sent===true?`<div class="room-creds compact"><div class="cred"><span>Room ID</span><button type="button" class="copy-button" data-copy="${esc(x.nextMatch.room_id)}" aria-label="Copy Room ID ${esc(x.nextMatch.room_id)}">${esc(x.nextMatch.room_id)}</button></div><div class="cred"><span>Password</span><button type="button" class="copy-button" data-copy="${esc(x.nextMatch.room_pass)}" aria-label="Copy room password ${esc(x.nextMatch.room_pass)}">${esc(x.nextMatch.room_pass)}</button></div></div>`:'<p class="room-waiting">Host has not sent Room ID &amp; password yet.</p>'}</div>`:'<p class="card-meta">No upcoming match scheduled yet.</p>'}</article>`).join('')}</div></section>`;
 }

 /* Admin slot sheet: one tournament, every slot, filled and open at a glance. */
 function adminSlotSheet({t,usage,slots}){
  const filled=slots.filter(s=>!s.open).length,openCount=slots.length-filled;
  const players=usage.isTeams?slots.reduce((n,s)=>n+s.roster.length,0):filled;
  const cells=slots.map(s=>{
   if(usage.isTeams){
    const seats=Array.from({length:usage.teamSize},(_,i)=>{
     const p=s.roster[i];
     return `<span class="board-p${p?'':' empty'}"><b>${pad2(s.slot)}.${i+1}</b> ${p?profile(p.name,p.handle):'open'}</span>`;
    }).join('');
    return `<div class="board-cell team-board ${s.open?'open':'taken'}">
     <div class="board-top"><span class="board-no">Slot ${pad2(s.slot)}</span><span class="badge ${s.open?'muted':'open'}">${s.open?'Open':`${s.roster.length}/${usage.teamSize}`}</span></div>
     <b class="board-title">${s.open?`Open ${esc(usage.noun)} slot`:esc(s.team.name)}</b>
     <div class="board-roster">${seats}</div>
    </div>`;
   }
   return `<div class="board-cell ${s.open?'open':'taken'}">
    <div class="board-top"><span class="board-no">Slot ${pad2(s.slot)}</span><span class="badge ${s.open?'muted':'open'}">${s.open?'Open':'Taken'}</span></div>
    <span class="board-who">${s.open?'Waiting for a player':profile(s.player.name,s.player.handle)}</span>
   </div>`;
  }).join('');
  const stats=`<div class="stats admin-slot-stats">
    <div class="stat"><b>${filled}<small> / ${slots.length}</small></b><span>${esc(usage.unit)} slots filled</span></div>
    <div class="stat"><b>${openCount}</b><span>Open slots</span></div>
    ${usage.isTeams?`<div class="stat"><b>${players}<small> / ${usage.maxPlayers}</small></b><span>Players checked in</span></div>`:''}
    <div class="stat"><b>${esc(usage.shortLabel)}</b><span>${usage.isTeams?`Teams of ${usage.teamSize}`:usage.isRandom?'Auto-grouped':'One player per slot'}</span></div>
   </div>`;
  return `${stats}<div class="slot-board admin ${usage.kind}">${cells}</div>`;
 }

 return {formatFields,scheduleFields,joinPanel,participantsSection,scheduleSection,leaderboardSection,hostControls,joinedLobbyPanel,credentialBox,randomTeamName,creatorLinks,adminSlotSheet};
}
