/* BlazeZoneX — organizer identity (permanent name, optional socials) and
   admin-only hosting access requests. */

export const ORG_NAME_RULE='Permanent organizer name — this can never be changed after setup.';
export const ORG_STATUSES=['none','locked','pending','approved','revoked'];

export function makeOrganizerViews(h){
 const {esc,ic,form,field,area,date,profile,empty,uidLink}=h;

 const orgNameField=(value='',required=false)=>field('org_name','Organizer name','text',`${required?'required ':''}minlength="2" maxlength="60" value="${esc(value)}" placeholder="e.g. Jaipur Esports Official"`)+
  `<p class="perm-note">${ic('lock')}<span>${ORG_NAME_RULE} Shown on every tournament you host.</span></p>`;

 const optionalSocials=(ffRequired=true)=>field('ff_uid','Free Fire UID','text',`${ffRequired?'required ':''}maxlength="24" placeholder="Your in-game UID"`)+
  field('youtube','YouTube channel link (optional)','url','maxlength="200" placeholder="https://youtube.com/@yourchannel"')+
  field('instagram','Instagram (optional)','text','maxlength="64" placeholder="insta handle"');

 const readonlyOrg=u=>u.org_name?`<div class="org-lock-box"><div><span class="org-lock-label">${ic('lock')}Organizer name · permanent</span><b>${esc(u.org_name)}</b></div><span class="badge muted">This can never be changed</span></div>`:'';

 function upgradeIntro({admin=false}={}){
  return `<div class="grid two">
   <article class="card step"><span class="step-num">How hosting works</span><h3>${admin?'Host the circuit without giving up player access.':'Approved organizers run official custom lobbies.'}</h3><p>Set your permanent organizer name${admin?'':', request hosting access'}, then publish Solo (48), Duo (24 teams) or Squad (12 teams) events — or Open for random lobbies for 48 players. Send Room ID &amp; password to joined players and score each match sheet.</p><ul class="ticks"><li>${ic('check')}Up to 2 tournaments created per day (IST)</li><li>${ic('check')}YouTube &amp; Instagram are optional</li><li>${ic('lock')}${admin?'Admin hosting unlocks after permanent name setup':'Hosting unlocks only after admin approval'}</li></ul></article>
   <article class="card step"><span class="step-num">Organizer setup</span><h3>Create your organizer profile.</h3><p>Your player history stays intact. Choose your organizer name carefully — <b>this can never be changed</b>. ${admin?'Your admin, hosting and competitive workspaces stay available together.':'You will send an access request on the next step.'}</p>${form('/upgrade',orgNameField('',true)+optionalSocials(true),admin?'Set up organizer workspace':'Continue to access request','panel form primary')}</article>
  </div><details class="organizer-hindi"><summary>हिंदी में आयोजक सेटअप · Organizer setup in Hindi</summary><p lang="hi">आयोजक का नाम हमेशा के लिए तय होगा और बाद में बदला नहीं जा सकेगा। आयोजक एक्सेस के लिए अनुरोध भेजें; प्रतियोगिता बनाने और प्रकाशित करने से पहले एडमिन की स्वीकृति चाहिए।</p></details>`;
 }

 /* TEMP-GUILD-LOCK: shown instead of upgradeIntro() while organizer setup is admin-only.
   Delete this function (and its two call sites in server.mjs) to restore normal setup. */
 function organizerPaused(){
  return `<div class="grid two">
   <article class="card step"><span class="step-num">How hosting works</span><h3>Approved organizers run official custom lobbies.</h3><p>Publish Solo (48), Duo (24 teams) or Squad (12 teams) events — or Open for random lobbies for 48 players. Send Room ID &amp; password to joined players and score each match sheet.</p><ul class="ticks"><li>${ic('check')}Up to 2 tournaments created per day (IST)</li><li>${ic('check')}YouTube &amp; Instagram are optional</li><li>${ic('lock')}Hosting unlocks only after admin approval</li></ul></article>
   <article class="card step"><span class="step-num">Organizer setup</span><h3>Becoming an organizer is paused.</h3><p>For now only the platform admin can set up an organizer account. Existing approved organizers keep hosting as normal, and player accounts are unaffected.</p><p class="notice warn">${ic('lock')}<span><b>New organizer setup is admin-only right now.</b> This is a temporary limit. Need to host something? Ask the platform admin through <a href="/info/contact">Contact / Report an Issue</a>.</span></p><a class="btn secondary" href="/dashboard">Back to dashboard</a></article>
  </div>`;
 }

 function accessGate({u,request}){
  const head=`<section class="dash-hero"><div class="dash-id"><div><p class="eyebrow">Organizer access</p><h1>${esc(u.org_name||u.name)}</h1><p class="card-meta">@${esc(u.handle)} · Hosting requires platform admin approval</p></div></div></section>`;
  const links=`<p class="card-meta">Optional links reviewers see: ${u.youtube?'YouTube added':'no YouTube'} · ${u.instagram?`Instagram @${esc(u.instagram)}`:'no Instagram'} · <a href="/dashboard">Edit profile links</a></p>`;
  let panel='';
  if(u.org_status==='pending'&&request){
   panel=`<section class="panel console"><p class="notice warn">${ic('clock')}<span><b>Access request pending.</b> Only the platform admin can approve organizer hosting.</span></p>${readonlyOrg(u)}<div class="request-receipt"><p class="eyebrow">Submitted ${date(request.created)}</p><p class="prose">${esc(request.message)}</p></div>${links}${form('/organizer/request','<input type="hidden" name="withdraw" value="1">','Withdraw request','inline danger')}</section>`;
  }else{
   if(u.org_status==='revoked'){
    panel=`<section class="panel console"><div><p class="eyebrow">Step 1 · Identity</p><h2>Your organizer profile</h2></div>${readonlyOrg(u)}<p class="notice warn">${ic('alert')}<span><b>Hosting access was revoked by the platform admin.</b>${request?.review_note?` Note: ${esc(request.review_note)}`:''} Contact the platform admin through <a href="/info/contact">Contact / Report an Issue</a> if you believe this is a mistake. Existing active tournaments can still be finished or cancelled.</span></p></section>`;
   }else{
    const rejected=request?.status==='rejected'?`<p class="notice warn">${ic('alert')}<span><b>Previous request was not approved.</b>${request.review_note?` Admin note: ${esc(request.review_note)}`:''} Update your details and request again.</span></p>`
     :`<p class="notice">${ic('lock')}<span><b>Hosting is locked.</b> Tell the admin what you plan to run. You can create and publish tournaments only after approval.</span></p>`;
    panel=`<section class="panel console"><div><p class="eyebrow">Step 1 · Identity</p><h2>Your organizer profile</h2></div>${readonlyOrg(u)}${rejected}<div class="host-block"><p class="eyebrow">Step 2 · Approval</p><h3>Request organizer access</h3>${form('/organizer/request',area('message','Tell the admin about your events (format, schedule, scoring & contact)',800)+`<p class="card-meta">Minimum 20 characters. Your permanent organizer name, Free Fire UID and optional YouTube/Instagram links are attached automatically.</p>${links}`,'Send access request','panel form primary')}</div></section>`;
   }
  }
  const hindiHelp=`<details class="organizer-hindi"><summary>हिंदी में सहायता · Organizer access help</summary><p lang="hi">अपना स्थायी आयोजक नाम सेट करें और बताएं कि आप किस तरह की प्रतियोगिताएँ आयोजित करना चाहते हैं। होस्टिंग शुरू करने से पहले एडमिन की स्वीकृति आवश्यक है। अनुरोध की स्थिति इसी पेज पर दिखेगी।</p></details>`;
  return head+hindiHelp+panel;
 }

 function adminQueue({pending,approved,decided,currentUserId=''}){
  const card=r=>`<article class="card org-req"><div class="card-top"><span class="chip">${esc(r.org_name)}</span><span class="badge open">Pending</span></div><div class="org-req-head">${profile(r.name,r.handle)}<span class="card-meta">Requested ${date(r.created)}</span></div><div class="org-req-facts"><span class="uid-chip">Organizer · ${esc(r.org_name)}</span>${r.ff_uid?uidLink(r.ff_uid):''}${r.youtube?`<a class="btn-sm" href="${esc(r.youtube)}" rel="noreferrer noopener" target="_blank">YouTube</a>`:''}${r.instagram?`<a class="btn-sm" href="https://instagram.com/${esc(r.instagram)}" rel="noreferrer noopener" target="_blank">@${esc(r.instagram)}</a>`:''}</div><p class="prose">${esc(r.message)}</p><div class="org-req-actions">${form(`/admin/organizers/${r.id}`,'<input type="hidden" name="decision" value="approved">','Approve hosting','inline primary')}${form(`/admin/organizers/${r.id}`,`<input type="hidden" name="decision" value="rejected">${field('review_note','Reason for rejection','text','required maxlength="300" placeholder="What should they fix?"')}`,'Reject','inline danger')}</div></article>`;
  return `<section id="organizer-requests"><div class="section-head"><div><p class="eyebrow">Admin only</p><h2>Organizer access requests</h2><p>Approving unlocks tournament creation and publishing for this organizer. Permanent organizer names stay locked.</p></div><span class="chip">${pending.length} pending</span></div>${pending.length?`<div class="grid two">${pending.map(card).join('')}</div>`:empty('No pending organizer requests','New organizer access requests appear here.','lock')}
   ${approved.length?`<details class="org-approved"><summary>${ic('check')}<span>Approved organizers (${approved.length})</span></summary><div>${approved.map(o=>`<div class="row"><span class="row-lead">${profile(o.name,o.handle)}<b>${esc(o.org_name)}</b></span><span class="actions">${o.id===currentUserId?'<span class="badge muted">Your admin hosting</span>':form(`/admin/organizers`,`<input type="hidden" name="uid" value="${esc(o.id)}">${field('review_note','Reason (optional)','text','maxlength="300"')}`,'Revoke access','inline danger')}</span></div>`).join('')}</div></details>`:''}
   ${decided.length?`<details class="org-approved"><summary>${ic('clock')}<span>Recent decisions</span></summary><div class="table-wrap"><table class="data"><thead><tr><th>Organizer</th><th>Decision</th><th>When</th><th>Note</th></tr></thead><tbody>${decided.map(d=>`<tr><td>${esc(d.org_name)}</td><td>${esc(d.status)}</td><td class="num">${date(d.decided)}</td><td>${esc(d.review_note||'—')}</td></tr>`).join('')}</tbody></table></div></details>`:''}
  </section>`;
 }

 return {orgNameField,optionalSocials,readonlyOrg,upgradeIntro,organizerPaused,accessGate,adminQueue};
}
