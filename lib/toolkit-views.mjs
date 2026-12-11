/* Competitor Toolkit SSR components. All dynamic values are escaped here. */
import {downloadName} from './toolkit.mjs';

export function makeToolkitViews(h){
 const {esc,ic,form,date,profile,empty,fmtCount}=h;
 const shareButton=(path,title,label='Share')=>`<button type="button" class="btn-sm share-button" data-share-path="${esc(path)}" data-share-title="${esc(title)}" aria-label="${esc(label)} ${esc(title)}">${ic('share')}<span>${esc(label)}</span></button>`;

 function saveControl({t,u,saved=false,next=''}){
  const destination=next||`/tournaments/${t.id}`;
  if(!u)return `<a class="btn-sm" href="/login?next=${encodeURIComponent(destination)}">${ic('bookmark')}<span>Save event</span></a>`;
  return `<form class="inline save-form" method="post" action="/tournaments/${esc(t.id)}/save"><input type="hidden" name="next" value="${esc(destination)}"><button class="btn-sm${saved?' is-saved':''}" type="submit" aria-pressed="${saved?'true':'false'}" aria-label="${saved?'Saved — remove saved tournament':'Save event — save tournament'} ${esc(t.title)}">${ic(saved?'bookmarkFilled':'bookmark')}<span>${saved?'Saved':'Save event'}</span></button></form>`;
 }

 function eventTools({t,u,saved=false,hasScores=false,next=''}){
  return `<div class="event-tools" aria-label="Tournament tools">${saveControl({t,u,saved,next})}<a class="btn-sm" href="/tournaments/${esc(t.id)}/calendar.ics" download="${downloadName(t.title,'tournament')}.ics">${ic('calendar')}<span>Add to calendar</span></a>${shareButton(`/tournaments/${t.id}`,t.title)}${hasScores?`<a class="btn-sm" href="/tournaments/${esc(t.id)}/standings.csv" download="${downloadName(t.title,'standings')}-standings.csv">${ic('download')}<span>Standings CSV</span></a>`:''}</div>`;
 }

 function savedPanel(rows){
  return `<section class="panel saved-panel" id="saved-events"><div class="section-head compact"><div><p class="eyebrow">Your shortlist</p><h2>Saved tournaments</h2><p>Keep an eye on registration deadlines and starts—even before joining.</p></div><a class="section-link" href="/tournaments?state=Registration+open&amp;slots=1">Find open events${ic('arrow')}</a></div>${rows.length?`<div class="saved-list">${rows.map(t=>`<article class="saved-row"><span class="saved-mode mode-${esc(t.mode.toLowerCase())}">${esc(t.mode)}</span><div class="saved-copy"><a href="/tournaments/${esc(t.id)}"><b>${esc(t.title)}</b></a><span>${date(t.starts)} · ${esc(t.org_name||t.organizer)}</span></div><span class="badge ${t.status==='Published'?'open':t.status==='Ongoing'?'live':'muted'}">${esc(t.status)}</span><div class="saved-actions"><a class="btn-sm" href="/tournaments/${esc(t.id)}/calendar.ics" download aria-label="Add ${esc(t.title)} to calendar">${ic('calendar')}</a><form class="inline" method="post" action="/tournaments/${esc(t.id)}/save"><input type="hidden" name="next" value="/dashboard?saved=1#saved-events"><button class="btn-sm" type="submit" aria-label="Remove ${esc(t.title)} from saved tournaments">${ic('close')}</button></form></div></article>`).join('')}</div>`:`<div class="saved-empty"><span>${ic('bookmark')}</span><div><b>Build your match shortlist.</b><p>Tap <b>Save event</b> on any tournament. It will stay here across devices.</p></div><a class="btn-sm" href="/tournaments">Browse arena</a></div>`}</section>`;
 }

 const groupLabels={tournaments:['Tournaments','trophy'],squads:['Squads','users'],players:['Players','user'],organizers:['Organizers','shield'],guides:['Guides & tools','grid']};
 function resultGroup(kind,rows){
  if(!rows?.length)return '';
  const [label,icon]=groupLabels[kind];
  return `<section class="search-group"><div class="search-group-head"><h2>${ic(icon)}${label}</h2><span>${rows.length}${rows.length>=8?'+':''}</span></div><div class="search-result-list">${rows.map(r=>`<a class="search-result" href="${esc(r.url)}"><span class="search-result-icon">${ic(r.icon||icon)}</span><span class="search-result-copy"><b>${esc(r.title)}</b><small>${esc(r.meta)}</small></span>${r.badge?`<span class="badge muted">${esc(r.badge)}</span>`:''}${ic('chevronRight')}</a>`).join('')}</div></section>`;
 }

 function searchPage({q,type,groups}){
  const types=[['all','Everything'],['tournaments','Tournaments'],['squads','Squads'],['players','Players'],['organizers','Organizers'],['guides','Guides']];
  const total=Object.values(groups).reduce((n,rows)=>n+rows.length,0);
  const tabUrl=value=>{const params=new URLSearchParams();if(q)params.set('q',q);if(value!=='all')params.set('type',value);return '/search'+(params.size?'?'+params.toString():'');};
  return `<section class="search-workspace"><div class="search-page-head"><p class="eyebrow">Network discovery</p><h1>Find your next<br><em>move in the arena.</em></h1><p>Search real public tournaments, squads, contenders, approved organizers and network guides from one place.</p></div>
   <form class="network-search-form" action="/search" method="get" role="search" data-network-search><span>${ic('search')}</span><label class="sr-only" for="network-q">Search BlazeZoneX</label><input id="network-q" name="q" type="search" required minlength="2" maxlength="60" value="${esc(q)}" placeholder="Try a tournament, squad, @handle, role or guide…" autocomplete="off"><select name="type" aria-label="Search category">${types.map(([value,label])=>`<option value="${value}"${type===value?' selected':''}>${label}</option>`).join('')}</select><button class="btn">Search</button></form>
   <nav class="tabs search-tabs" aria-label="Search categories">${types.map(([value,label])=>`<a href="${esc(tabUrl(value))}"${type===value?' class="on" aria-current="page"':''}>${label}</a>`).join('')}</nav>
   ${q&&q.length<2?`<p class="notice warn">${ic('alert')}<span>Enter at least two characters to search the network.</span></p>`:q?`<p class="search-summary">${total?`Top matches for <b>“${esc(q)}”</b>`:`No public matches for <b>“${esc(q)}”</b>. Check the spelling or try a broader term.`}</p>`:'<p class="search-summary">Start typing above, or press <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> anywhere on BlazeZoneX.</p>'}
   <div class="search-groups">${Object.keys(groupLabels).map(kind=>resultGroup(kind,groups[kind])).join('')}</div>
   ${q&&q.length>=2&&!total?empty('Try a wider search','Search “Solo”, “Hindi”, a squad name, or browse all public tournaments.','search'):''}</section>`;
 }

 function comparisonPanel({p1='',p2='',mode='',rows=[],message=''}){
  const metrics=[['Circuit points','score',0],['Eliminations','kills',0],['Scored matches','played',0],['Points / match','average',1],['Public events','events',0]];
  return `<details class="compare-tool"${p1||p2||rows.length?' open':''}><summary>${ic('compare')}<span><b>Compare two contenders</b><small>Points, eliminations, volume and per-match average</small></span></summary><div class="compare-body"><form class="compare-form" action="/rankings" method="get"><input type="hidden" name="type" value="players">${mode?`<input type="hidden" name="mode" value="${esc(mode)}">`:''}<label class="field"><span>Player 1 @handle</span><input name="p1" required pattern="[a-zA-Z0-9_]{3,24}" maxlength="24" value="${esc(p1)}" placeholder="e.g. shadowqueen"></label><span class="compare-vs" aria-hidden="true">VS</span><label class="field"><span>Player 2 @handle</span><input name="p2" required pattern="[a-zA-Z0-9_]{3,24}" maxlength="24" value="${esc(p2)}" placeholder="e.g. arjunff"></label><button class="btn secondary">Compare</button></form>${message?`<p class="notice warn">${ic('alert')}<span>${esc(message)}</span></p>`:''}${rows.length===2?`<div class="comparison-board"><div class="comparison-players">${rows.map((r,i)=>`<div class="comparison-player"><span class="champion-avatar" style="--avatar-hue:${r.hue}">${esc(r.initials)}</span><div class="comparison-player-id">${profile(r.name,r.handle)}<small>@${esc(r.handle)} · ${esc(r.game_role||'Free Fire contender')}</small></div><a class="btn-sm" href="/players/${esc(r.handle)}">View profile</a></div>`).join('')}</div><div class="table-wrap"><table class="data comparison-table"><thead><tr><th scope="col">${esc(rows[0].handle)}</th><th scope="col">Metric</th><th scope="col">${esc(rows[1].handle)}</th></tr></thead><tbody>${metrics.map(([label,key,digits])=>{const a=Number(rows[0][key])||0,b=Number(rows[1][key])||0;return `<tr><td class="num ${a>b?'metric-win':''}"><b>${a.toFixed(digits)}</b></td><th scope="row">${label}</th><td class="num ${b>a?'metric-win':''}"><b>${b.toFixed(digits)}</b></td></tr>`;}).join('')}</tbody></table></div><p class="card-meta">Completed public tournaments${mode?` · ${esc(mode)} only`:''}. Duo/Squad player points count individual eliminations only; team placement is never multiplied across a roster.</p></div>`:''}</div></details>`;
 }

 function careerPanel({stats,recent=[]}){
  const played=Number(stats.played)||0,points=Number(stats.points)||0,kills=Number(stats.kills)||0,events=Number(stats.events)||0;
  if(!played&&!recent.length)return '';
  return `<section class="career-panel"><div class="section-head compact"><div><p class="eyebrow">Competitive record</p><h2>Career at a glance</h2></div><span class="chip">Completed public events</span></div><div class="career-stats"><div><b>${fmtCount(points)}</b><span>Circuit points</span></div><div><b>${fmtCount(kills)}</b><span>Eliminations</span></div><div><b>${fmtCount(played)}</b><span>Scored matches</span></div><div><b>${played?(points/played).toFixed(1):'0.0'}</b><span>Points / match</span></div><div><b>${fmtCount(events)}</b><span>Events</span></div></div>${recent.length?`<div class="recent-form"><h3>Recent form</h3>${recent.map((r,i)=>`<a class="recent-match" href="/tournaments/${esc(r.id)}#standings"><span class="recent-index">${String(i+1).padStart(2,'0')}</span><span><b>${esc(r.title)}</b><small>${esc(r.match_title)} · ${esc(r.mode)} · ${date(r.starts)}</small></span><span class="recent-outcome">${r.position?`#${r.position} finish · `:''}${r.kills} elims · <b>${r.score} pts</b></span></a>`).join('')}</div>`:''}</section>`;
 }

 return {shareButton,saveControl,eventTools,savedPanel,searchPage,comparisonPanel,careerPanel};
}
