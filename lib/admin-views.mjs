/* BlazeZoneX — admin console chrome: the revolving code backdrop, the terminal
   and the account (ban) management table. Pure presentation; every action
   posts back to /admin/users/* or /admin/terminal. */

const CODE_TOKENS=[
 '0x7fa3','await db.','SELECT *','IF NOT NULL','BEGIN;','slot=07','403 / 404',
 'INSERT INTO','uuid()','async','=>{}','COMMIT','role=admin','01001101','UPDATE',
 'tx.lock','uid TEXT','COUNT(*)','bzx --secure','INDEX uid','TRUE','PRAGMA',
 'handle','banned=0','ORDER BY','LEFT JOIN','db.atomic()','v1.4.0'
];

/** Decorative matrix-style columns of code that drift down the console. */
function codeRain(){
 const cols=Array.from({length:14},(_,c)=>{
  const tokens=Array.from({length:26},(_,i)=>CODE_TOKENS[(c*5+i*3)%CODE_TOKENS.length]);
  return `<span class="rain-col" style="--rain-i:${c};--rain-dur:${16+(c%6)*5}s;--rain-delay:-${(c%5)*4}s">${tokens.map(t=>`<i>${t}</i>`).join('')}</span>`;
 }).join('');
 return `<div class="code-rain" aria-hidden="true">${cols}</div>`;
}

const lineClass=kind=>kind==='err'?'is-err':kind==='ok'?'is-ok':kind==='cmd'?'is-cmd':'is-info';

function screenLines(lines){
 return lines.map(l=>`<p class="term-line ${lineClass(l.kind)}">${esc(l.text)}</p>`).join('');
}

function termForm(){
 return `<form class="term-form" method="post" action="/admin/terminal" data-terminal-form>
   <label class="term-prompt" for="term-cmd">bzx@arena:~$</label>
   <input class="term-input" id="term-cmd" name="cmd" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="200" placeholder="type a command, e.g. help" aria-label="Console command">
   <button class="btn-sm" type="submit">Run</button>
  </form>`;
}

const BOOT=[
 {kind:'ok',text:'BZX admin console · encrypted session established'},
 {kind:'info',text:"Type 'help' for commands — stats, users, tournaments, slots, reports, ban, unban."}
];

export function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

export function makeAdminViews(h){
 const {ic,date,empty}=h;

 /** Terminal panel: works as a plain form without JS, enhanced by app.js. */
 function terminalPanel({role='staff',lines=BOOT}={}){
  return `<section class="admin-terminal" id="admin-terminal" data-terminal>
   <div class="term-head"><span class="term-lights" aria-hidden="true"><i></i><i></i><i></i></span><span class="term-title">bzx@arena — console</span><span class="badge open">${esc(role)}</span></div>
   <div class="term-screen" data-term-screen role="log" aria-live="polite" aria-label="Console output">${screenLines(lines)}</div>
   ${termForm()}
   <p class="term-hint">Commands: <code>help</code> <code>stats</code> <code>users</code> <code>tournaments</code> <code>slots &lt;event&gt;</code> <code>reports</code> <code>ban &lt;handle&gt;</code> <code>unban &lt;handle&gt;</code></p>
  </section>`;
 }

 /** No-JS result page after a console command posts. */
 function terminalResult({lines=[],cmd=''}={}){
  return `<div class="heading admin-slot-heading"><span class="heading-code">BZX // CONSOLE</span><p class="eyebrow">Admin / terminal</p><h1>Command output</h1><p class="lede">Executed: <code>${esc(cmd)}</code></p></div>
   ${terminalPanel({lines:[...BOOT,{kind:'cmd',text:`bzx@arena:~$ ${cmd}`},...lines]})}
   <a class="back-link" href="/admin">${ic('chevronLeft')}Back to admin console</a>`;
 }

 /** Account list with ban / unban controls (admins only). */
 function usersSection({rows=[],q='',bannedCount=0}={}){
  const table=rows.length?`<div class="table-wrap"><table class="data admin-users-table"><caption class="sr-only">Accounts and their ban status</caption>
   <thead><tr><th scope="col">Account</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col" class="num">Lobby slots</th><th scope="col">Action</th></tr></thead>
   <tbody>${rows.map(r=>{
    const slots=Number(r.slots)||0,seats=Number(r.seats)||0;
    const status=Number(r.banned)
     ?`<span class="badge danger">Banned</span><small class="table-handle">${esc(r.ban_reason||'No reason recorded')}${r.banned_at?` · ${date(Number(r.banned_at))}`:''}</small>`
     :'<span class="badge open">Active</span>';
    const action=Number(r.banned)
     ?`<form class="manage-unban" method="post" action="/admin/users/unban"><input type="hidden" name="handle" value="${esc(r.handle)}"><button class="btn-sm secondary">Unban</button></form>`
     :`<form class="manage-ban" method="post" action="/admin/users/ban"><input type="hidden" name="handle" value="${esc(r.handle)}"><label class="ban-reason"><span class="sr-only">Ban reason for ${esc(r.handle)}</span><input name="reason" maxlength="120" placeholder="reason (optional)" aria-label="Ban reason for ${esc(r.handle)}"></label><label class="check"><input type="checkbox" name="confirm" value="yes" required aria-label="Confirm banning ${esc(r.handle)}"> Confirm</label><button class="btn-sm danger">Ban</button></form>`;
    return `<tr${Number(r.banned)?' class="row-banned"':''}><td>${r.name?`<b>${esc(r.name)}</b>`:''}<small class="table-handle">@${esc(r.handle)}</small></td><td><span class="badge muted">${esc(r.role)}</span></td><td>${status}</td><td class="num mono-cell">${slots} player · ${seats} team</td><td>${action}</td></tr>`;
   }).join('')}</tbody></table></div>`
   :empty(q?'No accounts match':'No accounts yet',q?'Try a different handle or name.':'New signups appear here.','users');
  return `<section id="admin-users" class="admin-users"><div class="section-head"><div><p class="eyebrow">Admin / accounts</p><h2>Users</h2><p>Banning revokes every session, blocks sign-in and releases the player's lobby slots — solo slots and team seats — so another player can take them. Unbanning restores the account; their old entries stay released.</p></div><span class="chip">${bannedCount} banned</span></div>
   <form class="panel filters admin-users-filters" method="get" action="/admin"><label class="field"><span>Search accounts</span><input name="uq" type="search" maxlength="40" value="${esc(q)}" placeholder="Handle or display name"></label><button class="btn secondary">Filter accounts</button></form>
   ${table}</section>`;
 }


 /** Victor announcement composer (admins only): write it, send it, and the
    enforcer presents it in person on a gold broadcast to every screen. */
 function announcementsSection({latest=null}={}){
  return `<section id="admin-announcements" class="admin-announcements"><div class="section-head"><div><p class="eyebrow">Admin / announcements</p><h2>Victor announces</h2><p>Write it here and hit send — Victor presents it in person on a full-screen premium-blue newspaper broadcast to every open tab, and exactly once to anyone who was offline. It stays until they click it away, then frees the screen. Only the newest 25 announcements are kept, so storage stays tiny.</p></div>${latest?`<span class="chip">Latest: ${esc((latest.title||'').slice(0,42))}</span>`:''}</div>
   <form class="panel manage-announce" method="post" action="/admin/announcements">
    <label class="field"><span>Announcement title</span><input name="title" type="text" required maxlength="80" placeholder="e.g. Grand Finals tonight, 7 PM"></label>
    <label class="field"><span>Announcement message</span><textarea name="body" required maxlength="500" rows="4" placeholder="Write what Victor should say to the arena..."></textarea></label>
    <button class="btn primary" type="submit">Send announcement</button>
   </form></section>`;
 }


 /** Champion inbox (admins only): crown a solo winner or a four-player squad;
    Victor presents the names in his broadcast. Rides the announcement feed. */
 function championSection({latest=null}={}){
  const latestName=latest?String(latest.winners||'').split('\n').filter(Boolean)[0]:'';
  return `<section id="admin-champion" class="admin-champion"><div class="section-head"><div><p class="eyebrow">Admin / champion</p><h2>Champion inbox</h2><p>Pick the format, type the winner name(s) — one for Solo, four for a Squad — and Victor crowns them by name on every screen in his newspaper broadcast. Same feed, same tiny storage as announcements; click dismisses.</p></div>${latestName?`<span class="chip">Latest champion: ${esc(latestName)}</span>`:''}</div>
   <form class="panel manage-champion" method="post" action="/admin/champion">
    <label class="field"><span>Tournament / title</span><input name="title" type="text" required maxlength="80" placeholder="e.g. Friday Night Squad Cup"></label>
    <fieldset class="field champ-format"><legend>Format</legend>
     <label class="check champ-opt"><input type="radio" name="format" value="solo" checked> Solo — 1 winner name</label>
     <label class="check champ-opt"><input type="radio" name="format" value="squad"> Squad — 4 winner names</label>
    </fieldset>
    <label class="field"><span>Winner 1 name</span><input name="winner1" type="text" required maxlength="60" placeholder="Player / IGN"></label>
    <label class="field"><span>Squad winner 2 name (squad only)</span><input name="winner2" type="text" maxlength="60" placeholder="Player / IGN"></label>
    <label class="field"><span>Squad winner 3 name (squad only)</span><input name="winner3" type="text" maxlength="60" placeholder="Player / IGN"></label>
    <label class="field"><span>Squad winner 4 name (squad only)</span><input name="winner4" type="text" maxlength="60" placeholder="Player / IGN"></label>
    <label class="field"><span>Champion message (optional)</span><textarea name="body" maxlength="300" rows="2" placeholder="e.g. Undefeated run — not a single lobby given away."></textarea></label>
    <button class="btn primary" type="submit">Crown the champion</button>
   </form></section>`;
 }

 return {codeRain,terminalPanel,terminalResult,usersSection,announcementsSection,championSection};
}
