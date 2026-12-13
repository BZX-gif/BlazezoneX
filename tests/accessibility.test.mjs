import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createApp} from '../server.mjs';

const PASSWORD='a proper test password';
const PASS_HASH=`${'0'.repeat(32)}:${'0'.repeat(128)}`;
const future=m=>new Date(Date.now()+19800000+m*60000).toISOString().slice(0,16);

/* Accessibility contracts verified by the Chromium/axe audit. These assertions keep the
   structure that made the audit pass from silently regressing in server-rendered HTML. */
test('SSR emits the accessibility structure the axe audit depends on',async t=>{
 const {server,db}=createApp(':memory:','',{adminEmail:'owner@example.org'});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();db.close();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const req=(path,data=null,cookie='')=>fetch(origin+path,{redirect:'manual',...(data?{method:'POST',body:new URLSearchParams(data)}:{}),headers:{origin,cookie}});
 const html=async(path,cookie='')=>{const r=await req(path,null,cookie);assert.equal(r.status,200,path);return r.text();};
 const directUser=(handle,role='player')=>{
  const uid=randomUUID(),token=createHash('sha256').update(`tok:${handle}`).digest('hex');
  db.prepare('INSERT INTO users(id,email,password,name,handle,role) VALUES(?,?,?,?,?,?)').run(uid,`${handle}@example.org`,PASS_HASH,handle,handle,role);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),uid,Date.now()+3600000);
  return {uid,cookie:`bzx=${token}`,handle};
 };

 const home=await html('/');
 // Skip link, focusable main target and the decorative logo tagline.
 assert.match(home,/<a class="skip" href="#content">Skip to content<\/a>/);
 assert.match(home,/<main id="content" tabindex="-1">/);
 assert.match(home,/<span class="brand-sub" aria-hidden="true">Esports network<\/span>/);
 // The logo's accessible name must contain its visible wordmark (axe label-content-name-mismatch).
 const brand=home.match(/<a class="brand" href="\/"[^>]*aria-label="([^"]+)"/);
 assert.ok(brand,'logo exposes an accessible name');
 assert.equal(brand[1].toLowerCase(),'blazezonex home','logo name matches its visible wordmark');
 assert.doesNotMatch(home,/aria-label="Search BlazeZoneX"/,'search link is named by its visible text instead');
 // Footer groups use real headings instead of h4 jumps.
 assert.match(home,/<nav class="footer-col" aria-label="Explore"><h2>Explore<\/h2>/);
 assert.doesNotMatch(home,/<nav class="footer-col"[^>]*><h4>/);
 // The route announcer is opt-out-safe: JS creates it, the page supplies no aria-live noise.
 assert.match(home,/<kbd aria-hidden="true">⌘K<\/kbd>/);

 // A listing whose cards are h3 must sit under an h2, not directly under the page h1.
 const organiser=directUser('organizer','organizer');
 db.prepare("UPDATE users SET org_name='Arena Host',org_status='approved' WHERE id=?").run(organiser.uid);
 const tid=randomUUID();
 db.prepare("INSERT INTO tournaments(id,owner,title,description,mode,starts,deadline,capacity,rules,status,created,code,private,entry_type) VALUES(?,?,?,?,?,?,?,?,?,'Published',?,?,0,'solo')")
  .run(tid,organiser.uid,'A11y Cup','Accessible listing',  'Solo',Date.now()+3*3600000,Date.now()+2*3600000,48,'Play fair',Date.now(),'A11Y01');
 const listing=await html('/tournaments');
 assert.match(listing,/<h2 class="sr-only">Tournament listings<\/h2>/,'card h3s are scoped by an h2');
 assert.match(listing,/<div class="lobby-meter"><div class="meter-meta"><span>Lobby fill<\/span><span class="meter-value" role="img" aria-label="[0-9]+% filled">[0-9]+%<\/span>/,
  'the numeric fill label cannot leak into card link text');

 // Public profile: the biography card needs its own h2 before the "Squads" h3.
 db.prepare("INSERT INTO squads(id,owner,name,description,language,mode,capacity,recruiting) VALUES(?,?,?,?,?,?,?,?)")
  .run(randomUUID(),organiser.uid,'A11y Squad','Accessible roster','English','Squad',4,1);
 const profile=await html('/players/organizer');
 assert.match(profile,/<article class="card"><h2 class="card-title">Player profile<\/h2>/);
 assert.match(profile,/<h3>Squads<\/h3>/);

 // Copy controls keep their visible value inside the accessible name (axe mismatch rule).
 const host=directUser('host','player');
 db.prepare("INSERT INTO squads(id,owner,name,description,language,mode,capacity,recruiting) VALUES(?,?,?,?,?,?,?,?)")
  .run(randomUUID(),host.uid,'Host Squad','Owned roster','English','Squad',4,1);
 const codePage=await html('/tournaments/'+tid,organiser.cookie);
 assert.match(codePage,/aria-label="Copy tournament code A11Y01"/);

 // Organizer setup is progressive-enhancement friendly and provides an accessible guided wizard.
 const workspace=await html('/organizer',organiser.cookie);
 assert.match(workspace,/data-tournament-wizard/);
 assert.doesNotMatch(workspace,/data-tournament-wizard novalidate/,'browser-native validation remains available without JavaScript');
 assert.equal((workspace.match(/data-wizard-step="[0-2]"/g)||[]).length,3);
 assert.match(workspace,/data-wizard-status aria-live="polite"/);
 assert.match(workspace,/Reuse settings from your last tournament/);
 assert.match(workspace,/From draft to final score/);
 assert.match(workspace,/हिंदी में सहायता/);
 assert.match(workspace,/type="datetime-local"/);
 // Signed-in visitors get the save toggle; its name must contain the visible "Save event".
 const fan=directUser('fan');
 const dashboard=await html('/dashboard',fan.cookie);
 assert.match(dashboard,/Quick start/);
 assert.match(dashboard,/What needs your attention/);
 assert.match(dashboard,/Calendar reminders/);
 assert.match(dashboard,/does not send email or push notifications/);
 assert.match(dashboard,/हिंदी में त्वरित शुरुआत/);
 assert.match(dashboard,/href="\/info\/contact"[^>]*>[^<]*Report an issue/);
 const saveButton=await html('/tournaments/'+tid,fan.cookie);
 assert.match(saveButton,/aria-pressed="false" aria-label="Save event[^"]*"/,'save toggle names its visible text');
 assert.match(saveButton,/<span>Save event<\/span>/);
 // Anonymous visitors still get an equivalent, named login call to action.
 const anon=await html('/tournaments/'+tid);
 assert.match(anon,/<span>Save event<\/span>/);
});
