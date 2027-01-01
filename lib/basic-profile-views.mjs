// Presentation module for the isolated Basic Player Profile feature.
import {validateProfileUrl} from './freefirejornal-profile.mjs';

export const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g,
 c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

const IST = new Intl.DateTimeFormat('en-IN', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata'});

export function basicProfileAvatarEndpoint(uid) {
 return '/api/basic-profile/avatar?uid=' + encodeURIComponent(uid);
}

export function basicProfilePage({prefill = '', enabled = true} = {}) {
 const safePrefill = /^[0-9]{8,20}$/.test(String(prefill)) ? String(prefill) : '';
 const notice = enabled ? '' : '<p class="notice warn" role="status">Basic Player Profile is currently unavailable. Please check back soon.</p>';
 return `<div class="bpx-page"><div class="bpx-topline"><span>BLAZEZONEX / PLAYER INTELLIGENCE</span><span>FREE FIRE JORNAL BY REMMI · BASIC PROFILE</span></div>
<section class="bpx-intro"><p class="bpx-kicker">Player Intelligence · Basic profile</p><h1>Know the <em>player.</em></h1><p>Enter your Free Fire UID for a clean, genuine basic profile: identity, level, likes and rank overview. Nothing is estimated or invented.</p></section>
${notice}<section class="bpx-search" aria-labelledby="bpx-search-heading"><div class="bpx-search-head"><div><p class="bpx-index">01 / START HERE</p><h2 id="bpx-search-heading">Basic profile lookup</h2><p>Basic account fields supplied by Free Fire Jornal by Remmi.</p></div><span class="bpx-source">FREE FIRE JORNAL BY REMMI</span></div>
<form data-basic-profile-form action="/basic-profile" method="get"><label for="bpx-uid">FREE FIRE UID</label><div class="bpx-input-row"><input id="bpx-uid" name="uid" inputmode="numeric" pattern="[0-9]{8,20}" maxlength="20" required autocomplete="off" value="${escapeHtml(safePrefill)}" placeholder="Enter player UID"><button type="submit">VIEW PROFILE <span aria-hidden="true">↗</span></button></div><p class="bpx-hint">8–20 digits · No account required · Server-side lookup only</p></form>
<p class="bpx-status" data-basic-profile-status role="status" aria-live="polite"></p><noscript><p class="bpx-hint">JavaScript is required to run a basic profile lookup.</p></noscript><div data-basic-profile-results></div></section>
<section class="bpx-advanced" aria-labelledby="bpx-advanced-heading"><div class="bpx-advanced-head"><span class="bpx-badge">COMING SOON / MAINTENANCE</span><h2 id="bpx-advanced-heading">Advanced Player Intelligence</h2></div><p>Battle Royale and Clash Squad match statistics, guild, pet, equipment, social and other advanced categories are <strong>not supported</strong> by this basic profile source. Advanced Player Intelligence remains in maintenance; see the <a href="/intelligence">existing Player Intelligence page</a> for its status.</p></section>
<section class="bpx-footnote"><span>ATTRIBUTION</span><p>Profile data and avatars are provided by <strong>Free Fire Jornal by Remmi</strong> via its authorized profile-preview service. BlazeZoneX is an independent community and does not own or operate FreeFireJornal. Missing fields stay blank and are never inferred. BlazeZoneX is not affiliated with Garena.</p></section></div>`;
}

const valueCell = (value, esc = escapeHtml) => value === null || value === undefined || value === ''
 ? '<span class="bpx-empty">Not provided</span>' : esc(value);

// Escaped HTML rendering of a normalized profile. Every dynamic value passes
// through esc(), and external URLs are re-validated before use in attributes.
export function renderBasicProfileCard(profile, {fetchedAt, cached = false, esc = escapeHtml} = {}) {
 const uid = profile.playerId;
 const avatarSrc = profile.avatarUrl ? basicProfileAvatarEndpoint(uid) : '';
 const profileUrl = validateProfileUrl(profile.profileUrl, uid);
 const updated = profile.updatedAt ? `${IST.format(new Date(profile.updatedAt))} IST` : null;
 const initial = escapeHtml(String(profile.nickname || '?').trim().slice(0, 1).toUpperCase());
 return `<article class="bpx-card" aria-label="Basic player profile">
  <div class="bpx-card-glow" aria-hidden="true"></div>
  <div class="bpx-identity">
   <div class="bpx-avatar">${avatarSrc
    ? `<img src="${esc(avatarSrc)}" alt="" width="88" height="88" loading="lazy" referrerpolicy="no-referrer">`
    : ''}<span class="bpx-avatar-fallback" aria-hidden="true">${initial}</span></div>
   <div class="bpx-identity-copy"><p class="bpx-index">BASIC PROFILE · VERIFIED UID</p><h3 class="bpx-nickname">${esc(profile.nickname)}</h3>
    <div class="bpx-tags"><span class="bpx-tag">UID ${esc(uid)}</span>${profile.region ? `<span class="bpx-tag bpx-tag-region">${esc(profile.region)}</span>` : ''}</div>
   </div>
   <span class="bpx-badge">${cached ? 'CACHED RESPONSE' : 'FREE FIRE JORNAL'}</span>
  </div>
  <div class="bpx-sections">
   <section class="bpx-group"><div class="bpx-group-head"><p class="bpx-index">02 / PLAYER OVERVIEW</p><h4>Player overview</h4></div>
    <dl class="bpx-stats"><div><dt>Level</dt><dd>${valueCell(profile.level, esc)}</dd></div><div><dt>Likes</dt><dd>${valueCell(profile.likes === null ? null : Number(profile.likes).toLocaleString('en-IN'), esc)}</dd></div></dl>
   </section>
   <section class="bpx-group"><div class="bpx-group-head"><p class="bpx-index">03 / RANK OVERVIEW</p><h4>Rank overview</h4></div>
    <dl class="bpx-stats"><div><dt>Rank</dt><dd>${valueCell(profile.rank, esc)}</dd></div><div><dt>Rank points</dt><dd>${valueCell(profile.rankPoints === null ? null : Number(profile.rankPoints).toLocaleString('en-IN'), esc)}</dd></div></dl>
   </section>
   <section class="bpx-group"><div class="bpx-group-head"><p class="bpx-index">04 / ADDITIONAL INFORMATION</p><h4>Additional information</h4></div>
    <dl class="bpx-stats"><div><dt>Last updated</dt><dd>${updated ? `<time datetime="${esc(profile.updatedAt)}">${esc(updated)}</time>` : '<span class="bpx-empty">Not provided</span>'}</dd></div>
     <div><dt>Public profile</dt><dd>${profileUrl ? `<a class="bpx-external" href="${esc(profileUrl)}" target="_blank" rel="noopener noreferrer">View on FreeFireJornal <span aria-hidden="true">↗</span></a>` : '<span class="bpx-empty">Not provided</span>'}</dd></div></dl>
   </section>
  </div>
  <p class="bpx-card-foot">${fetchedAt ? `Retrieved ${esc(new Date(fetchedAt).toLocaleString('en-IN', {timeZone: 'Asia/Kolkata'}))} IST · ` : ''}Data: Free Fire Jornal by Remmi · Only fields returned by the provider are shown · Advanced statistics are not included.</p>
 </article>`;
}
