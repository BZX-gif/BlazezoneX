import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createApp} from '../server.mjs';

const script=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const fixture=JSON.parse(readFileSync(new URL('./fixtures/freefire-profile.sanitized.json',import.meta.url),'utf8'));
const password=`${'0'.repeat(32)}:${'0'.repeat(128)}`;
async function boot(t){
 const {server,db}=createApp(':memory:','');
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();db.close();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const html=async(path,cookie='')=>{const r=await fetch(origin+path,{headers:{cookie}});assert.equal(r.status,200,path);return r.text();};
 const user=(handle,role,uid)=>{
  const id=randomUUID(),token=createHash('sha256').update(handle).digest('hex');
  db.prepare('INSERT INTO users(id,email,password,name,handle,role,ff_uid,lft,game_role,org_name) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,handle+'@example.org',password,handle,handle,role,uid,role==='player'?1:0,'IGL',role==='organizer'?'Test Org':'');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),id,Date.now()+3600000);
  return {id,cookie:`bzx=${token}`};
 };
 return {db,origin,html,user};
}
async function waitFor(fn){
 const end=Date.now()+3000;
 while(Date.now()<end){if(fn())return;await new Promise(resolve=>setTimeout(resolve,10));}
 assert.fail('Timed out waiting for browser state');
}
async function browser(t,app,path,opts={}){
 const calls=[],errors=[],html=await app.html(path);
 const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const dom=new JSDOM(html,{url:app.origin+path,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window;w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 if(opts.transition)w.document.startViewTransition=cb=>{opts.transition.push(cb);return {};};
 w.fetch=async url=>{
  const u=new URL(url,w.location.href);
  if(u.pathname==='/api/player-intelligence'){
   const uid=u.searchParams.get('uid');calls.push(uid);
   if(uid==='999')return {ok:false,json:async()=>({error:'Player unavailable.'})};
   const profile=structuredClone(fixture);profile.basicInfo.accountId=uid;profile.captainBasicInfo.accountId='1234567';profile.clanBasicInfo.captainId='1234567';profile.clanBasicInfo.clanId='987654';profile.socialInfo.accountId=uid;
   if(opts.transform)opts.transform(profile);
   return {ok:true,json:async()=>({profile,fetchedAt:'2026-01-01T00:00:00Z',cached:!!opts.cached,...(opts.extras||{})})};
  }
  return fetch(u);
 };
 w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 return {w,calls};
}

test('UID displays link valid values and safely preserve invalid legacy text',async t=>{
 const app=await boot(t),{db,user,html}=app;
 const player=user('alpha','player','001234'),legacy=user('legacy','player','<img src=x onerror=alert(1)>'),admin=user('admin','admin',''),organizer=user('host','organizer','223344');
 db.prepare("INSERT INTO organizer_requests(id,uid,org_name,message,status,created) VALUES(?,?,?,?,'pending',?)").run(randomUUID(),organizer.id,'Test Org','A pending request',Date.now());
 for(const path of ['/players/alpha','/squads']){
  const doc=new JSDOM(await html(path)).window.document;
  const a=doc.querySelector('a[href="/intelligence?uid=001234"]');assert.ok(a,path);assert.match(a.textContent,/001234/);
 }
 const legacyDoc=new JSDOM(await html('/players/legacy')).window.document;
 assert.equal(legacyDoc.querySelector('.uid-chip').textContent,'Free Fire UID · <img src=x onerror=alert(1)>');
 assert.equal(legacyDoc.querySelector('.uid-chip').tagName,'SPAN');assert.equal(legacyDoc.querySelector('.uid-chip img'),null);
 assert.ok(new JSDOM(await html('/admin',admin.cookie)).window.document.querySelector('a[href="/intelligence?uid=223344"]'));
 const profile=new JSDOM(await html('/dashboard',player.cookie)).window.document;
 assert.equal(profile.querySelector('input[name=ff_uid]').value,'001234');
 assert.ok(legacy.id);
});

test('Paper branding is visible while preserving provider and cache attribution',async t=>{
 const app=await boot(t);
 const page=new JSDOM(await app.html('/intelligence')).window.document;
 assert.match(page.querySelector('.intel-topline').textContent,/PAPER \/ PLAYER INTELLIGENCE/);
 assert.match(page.querySelector('.intel-kicker').textContent,/Paper/);
 assert.match(page.querySelector('.intel-source').textContent,/PAPER/);
 assert.match(page.querySelector('.intel-footnote').textContent,/independent, unofficial data provider/);
 assert.doesNotMatch(page.querySelector('.intel-page').textContent,/SOURCE \/ PLAYER-INFO/);
 for(const cached of [false,true]){
  const {w}=await browser(t,app,'/intelligence?uid=001234',{cached});
  await waitFor(()=>w.document.querySelector('.intel-profile-stamp'));
  assert.equal(w.document.querySelector('.intel-profile-stamp span').textContent,cached?'PAPER / CACHED RESPONSE':'PAPER / FRESH RESPONSE');
  assert.match(w.document.querySelector('[data-intelligence-status]').textContent,/Paper · Profile retrieved from the player service/);
 }
});

test('direct UID links prefill, submit exactly once, show details and preserve error handling',async t=>{
 const app=await boot(t),{w,calls}=await browser(t,app,'/intelligence?uid=001234');
 await waitFor(()=>w.document.querySelector('.intel-player-name'));
 assert.deepEqual(calls,['001234']);assert.equal(w.document.querySelector('#intel-uid').value,'001234');
 assert.match(w.document.querySelector('.intel-player-name').textContent,/REDACTED PLAYER/);
 assert.ok(w.document.querySelector('a[href="/intelligence?uid=1234567"]'));
 assert.equal(w.document.querySelector('a[href="/intelligence?uid=987654"]'),null,'guild IDs are not player UIDs');
 const form=w.document.querySelector('[data-intelligence-form]');form.querySelector('input').value='999';form.requestSubmit();
 await waitFor(()=>w.document.querySelector('[data-intelligence-status]').textContent==='Player unavailable.');
 assert.deepEqual(calls,['001234','999']);
});

test('account and captain Unix timestamps display readable local dates without changing other values',async t=>{
 const app=await boot(t),{w}=await browser(t,app,'/intelligence?uid=001234',{transform:profile=>{profile.captainBasicInfo.lastLoginAt=1796873180;}});
 await waitFor(()=>w.document.querySelector('.intel-player-name'));
 const section=title=>[...w.document.querySelectorAll('.intel-section')].find(el=>el.querySelector('h2')?.textContent===title);
 const field=(sectionEl,label)=>[...sectionEl.querySelectorAll('.intel-data-item')].find(el=>el.querySelector('dt').textContent===label)?.querySelector('dd').textContent;
 const options={year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'};
 const account=section('Account information'),captain=section('Guild captain');
 for(const [el,label,seconds] of [[account,'Account created',1612936719],[account,'Last login',1796957645],[captain,'Account created',1630143421],[captain,'Last login',1796873180]])
  assert.equal(field(el,label),new w.Date(seconds*1000).toLocaleString(undefined,options));
 assert.match(account.textContent,/dates in your local time/);assert.match(captain.textContent,/dates in your local time/);
 assert.equal(field(account,'Badge Cnt'),'11');
});

test('unrecognized timestamps and zero placeholders are not fabricated as dates',async t=>{
 const app=await boot(t),{w}=await browser(t,app,'/intelligence?uid=001234',{transform:profile=>{
  profile.basicInfo.createAt='not-a-timestamp';profile.basicInfo.lastLoginAt='0';
  profile.captainBasicInfo.createAt='1796873180000';profile.captainBasicInfo.lastLoginAt=null;
 }});
 await waitFor(()=>w.document.querySelector('.intel-player-name'));
 const section=title=>[...w.document.querySelectorAll('.intel-section')].find(el=>el.querySelector('h2')?.textContent===title);
 const field=(el,label)=>[...el.querySelectorAll('.intel-data-item')].find(item=>item.querySelector('dt').textContent===label)?.querySelector('dd').textContent;
 assert.equal(field(section('Account information'),'Account created'),'not-a-timestamp');
 assert.equal(field(section('Account information'),'Last login'),'0');
 assert.equal(field(section('Guild captain'),'Account created'),'1796873180000');
 assert.equal(field(section('Guild captain'),'Last login'),undefined);
});

test('a returned guild captain UID navigates to the captain lookup',async t=>{
 const app=await boot(t),{w,calls}=await browser(t,app,'/intelligence?uid=001234');
 await waitFor(()=>w.document.querySelector('a[href="/intelligence?uid=1234567"]'));
 w.document.querySelector('a[href="/intelligence?uid=1234567"]').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>calls.length===2&&w.document.querySelector('.intel-player-name'));
 assert.deepEqual(calls,['001234','1234567']);assert.equal(w.document.querySelector('#intel-uid').value,'1234567');
});

test('invalid, duplicate and overlong URL UIDs never auto-submit',async t=>{
 const app=await boot(t);
 for(const q of ['uid=abc','uid=123&uid=456','uid=123456789012345678901','uid=%3Cscript%3E','uid=']){
  const {w,calls}=await browser(t,app,'/intelligence?'+q);
  await new Promise(resolve=>setTimeout(resolve,20));assert.deepEqual(calls,[],q);assert.equal(w.document.querySelector('#intel-uid').value,'',q);
 }
});

test('SPA links, prefetch, back and forward run lookup only on navigation',async t=>{
 const app=await boot(t);app.user('alpha','player','001234');
 const {w,calls}=await browser(t,app,'/players/alpha');
 const link=w.document.querySelector('a[href="/intelligence?uid=001234"]');
 link.dispatchEvent(new w.MouseEvent('mouseover',{bubbles:true}));await new Promise(resolve=>setTimeout(resolve,150));assert.deepEqual(calls,[]);
 link.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>w.document.querySelector('.intel-player-name'));
 assert.deepEqual(calls,['001234']);assert.equal(w.location.search,'?uid=001234');
 w.history.back();await waitFor(()=>w.location.pathname==='/players/alpha'&&w.document.querySelector('a[href="/intelligence?uid=001234"]'));
 w.history.forward();await waitFor(()=>calls.length===2&&w.document.querySelector('.intel-player-name'));
 assert.deepEqual(calls,['001234','001234']);
});

test('stale asynchronous view transitions do not initiate a lookup after navigating away',async t=>{
 const app=await boot(t);app.user('alpha','player','1234');const transitions=[];
 const {w,calls}=await browser(t,app,'/players/alpha',{transition:transitions});
 w.document.querySelector('a[href="/intelligence?uid=1234"]').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
 await waitFor(()=>transitions.length===1);w.history.back();await waitFor(()=>transitions.length===2);
 transitions[0]();transitions[1]();await new Promise(resolve=>setTimeout(resolve,20));
 assert.deepEqual(calls,[]);assert.equal(w.location.pathname,'/players/alpha');
});

test('organizer tournament wizard validates each step, applies previous settings and keeps keyboard controls usable',async t=>{
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const markup=`<!doctype html><html><body><main id="content"><form data-tournament-wizard>
  <div data-wizard-step="0"><label>Title<input name="title" required></label><label>Mode<select name="mode"><option>Solo</option><option>Duo</option><option>Squad</option></select></label><label>Entry<select name="entry_type"><option value="teams">Teams</option><option value="random">Random</option></select></label><button type="button" data-copy-settings='{"mode":"Squad","entry_type":"random","description":"Shared details","rules":"Play fair","private":true}'>Reuse</button><span data-settings-status role="status"></span></div>
  <div data-wizard-step="1"><label>Description<textarea name="description" required></textarea></label><label>Rules<textarea name="rules" required></textarea><input type="checkbox" name="private" value="yes"></label></div>
  <div data-wizard-step="2"><label>Start<input name="starts" type="datetime-local" required></label><label>Deadline<input name="deadline" type="datetime-local" required></label></div>
  <p data-wizard-status aria-live="polite"></p><i data-wizard-progress></i><button type="button" data-wizard-back>Back</button><button type="button" data-wizard-next>Continue</button><button type="submit">Create draft</button>
 </form></main></body></html>`;
 const dom=new JSDOM(markup,{url:'https://example.test/organizer',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window;w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.scrollTo=()=>{};w.eval(script);t.after(()=>{w.close();assert.deepEqual(errors,[]);});
 const form=w.document.querySelector('[data-tournament-wizard]'),steps=[...form.querySelectorAll('[data-wizard-step]')],next=form.querySelector('[data-wizard-next]'),back=form.querySelector('[data-wizard-back]'),submit=form.querySelector('[type=submit]');
 assert.equal(steps[0].hidden,false);assert.equal(steps[1].hidden,true);assert.equal(next.hidden,false);assert.equal(submit.hidden,true);
 next.click();assert.equal(steps[0].hidden,false,'required title keeps user on current step');
 form.querySelector('[data-copy-settings]').click();
 assert.equal(form.elements.mode.value,'Squad');assert.equal(form.elements.entry_type.value,'random');assert.equal(form.elements.description.value,'Shared details');assert.equal(form.elements.private.checked,true);assert.equal(form.elements.title.value,'','title is never copied');assert.equal(form.elements.starts.value,'','dates are never copied');
 assert.match(form.querySelector('[data-settings-status]').textContent,/Title and dates are still yours/);
 form.elements.title.value='Weekend Cup';next.click();assert.equal(steps[1].hidden,false);assert.equal(form.querySelector('[data-wizard-status]').textContent,'Step 2 of 3 · Details');
 form.elements.description.value='Open community tournament';form.elements.rules.value='Play fair';next.click();assert.equal(steps[2].hidden,false);assert.equal(submit.hidden,false);assert.equal(back.hidden,false);
 form.elements.starts.value='2027-01-01T18:00';form.elements.deadline.value='2027-01-01T17:00';
 const event=new w.Event('submit',{bubbles:true,cancelable:true});form.dispatchEvent(event);assert.equal(event.defaultPrevented,false,'complete form can proceed to server-side validation');
 back.click();assert.equal(steps[1].hidden,false);assert.equal(steps[2].hidden,true);
});

// Statistics shape observed live from the provider on 2027-01-02.
const matchStatsFixture = {
 solostats: {gamesplayed: 120, wins: 18, kills: 305, detailedstats: {deaths: 96, headshots: 132, headshotkills: 77}},
 duostats: {gamesplayed: 40, wins: 7, kills: 91, detailedstats: {deaths: 33}},
 quadstats: {gamesplayed: 25, wins: 4, kills: 60, detailedstats: {deaths: 21}},
 csstats: {gamesplayed: 12, wins: 3, kills: 44, detailedstats: {deaths: 9}}
};

test('match statistics render inside the competitive section with raw provider values',async t=>{
 const app=await boot(t);
 const {w}=await browser(t,app,'/intelligence?uid=001234',{extras:{matchStats:matchStatsFixture}});
 await waitFor(()=>w.document.querySelector('[data-intelligence-results] .intel-rank-cards'));
 const results=w.document.querySelector('[data-intelligence-results]');
 const cards=[...results.querySelectorAll('.intel-rank-card')];
 assert.equal(cards.length,2,'one card per mode, no duplicates');
 const [br,cs]=cards;
 assert.match(br.querySelector('h3').textContent,/Battle Royale/);
 const titles=[...br.querySelectorAll('.intel-match-title')].map(n=>n.textContent);
 assert.deepEqual(titles,['Solo','Duo','Squad']);
 assert.deepEqual([...cs.querySelectorAll('.intel-match-title')].map(n=>n.textContent),['Ranked']);
 const pairs=node=>[...node.querySelectorAll('.intel-match-list>div')].map(r=>[r.querySelector('dt').textContent,r.querySelector('dd').textContent]);
 assert.deepEqual(pairs(br.querySelectorAll('.intel-match')[0]),[['Games played','120'],['Wins','18'],['Kills','305'],['Deaths','96'],['Headshots','132'],['Headshot kills','77']]);
 // Raw values only: no derived ratio or rate is invented.
 const statsText=[...results.querySelectorAll('.intel-match')].map(n=>n.textContent).join(' ');
 assert.doesNotMatch(statsText,/%|K\/D|ratio|average/i,'no derived value is shown');
 const competitive=results.querySelector('.intel-rank-cards').closest('section');
 assert.match(competitive.querySelector('.intel-section-note').textContent,/match statistics from the provider/i);
 assert.match(results.querySelector('.intel-result-note').textContent,/Match statistics are returned by the provider/);
});

test('statistics degrade gracefully when the provider returns none',async t=>{
 const app=await boot(t);
 const {w}=await browser(t,app,'/intelligence?uid=001234',{extras:{matchStats:null}});
 await waitFor(()=>w.document.querySelector('[data-intelligence-results] .intel-rank-cards'));
 const results=w.document.querySelector('[data-intelligence-results]');
 assert.equal(results.querySelectorAll('.intel-match').length,0);
 assert.match(results.querySelector('.intel-result-note').textContent,/were not returned for this player and are not estimated/);
 // A mode with only statistics still gets a card, and unknown keys stay labelled.
 const {w:w2}=await browser(t,app,'/intelligence?uid=001234',{extras:{matchStats:{csstats:{gamesplayed:1,wins:0,kills:2,detailedstats:{futurestat:7}}}}});
 await waitFor(()=>w2.document.querySelector('[data-intelligence-results] .intel-rank-cards'));
 const csCard=[...w2.document.querySelectorAll('.intel-rank-card')].find(c=>/Clash Squad/.test(c.querySelector('h3').textContent));
 assert.ok(csCard,'a statistics-only mode still renders');
 assert.match(csCard.textContent,/Futurestat/);
 assert.match(csCard.textContent,/7/);
});

test('performance charts plot only returned values and stay absent without data',async t=>{
 const app=await boot(t);
 const {w}=await browser(t,app,'/intelligence?uid=001234',{extras:{matchStats:matchStatsFixture}});
 await waitFor(()=>w.document.querySelector('[data-intelligence-results] .intel-chart-grid'));
 const section=[...w.document.querySelectorAll('.intel-section')].find(el=>el.querySelector('h2')?.textContent==='Performance charts');
 assert.ok(section,'charts section renders beside the competitive section');
 const bars=[...section.querySelectorAll('.intel-chart-svg rect.intel-bar')];
 assert.equal(bars.length,12,'games, wins and kills for four modes');
 const heights=bars.map(r=>Number(r.getAttribute('height')));
 assert.ok(heights.every(h=>h>0),'every bar is drawn from a returned value');
 assert.ok(bars.some(r=>/Solo · Games played: 120/.test(r.querySelector('title').textContent)));
 assert.match(section.querySelector('.intel-chart-grid').textContent,/Deaths/);
 assert.doesNotMatch(section.querySelector('.intel-chart-grid').textContent,/%|K\/D|ratio|average/i,'no derived value is plotted');
 const {w:w2}=await browser(t,app,'/intelligence?uid=001234',{extras:{matchStats:null}});
 await waitFor(()=>w2.document.querySelector('[data-intelligence-results] .intel-rank-cards'));
 assert.equal(w2.document.querySelectorAll('.intel-chart-svg rect.intel-bar').length,0,'no statistics means no volume bars');
});
