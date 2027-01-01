import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {JSDOM,VirtualConsole} from 'jsdom';
import {
 fetchBasicProfile, createBasicProfileService, fetchAvatarImage, validateFreeFireUid,
 normalizeBasicProfile, validateAvatarUrl, validateProfileUrl,
 classifyProviderResponse, BasicProfileError, BASIC_PROFILE_ENDPOINT,
 BASIC_PROFILE_BOOTSTRAP_ENDPOINT, BASIC_PROFILE_ATTRIBUTION
} from '../lib/freefirejornal-profile.mjs';
import {basicProfilePage, renderBasicProfileCard} from '../lib/basic-profile-views.mjs';
import {createApp, parseMaintenanceFlag, parseBasicProfileFlag} from '../server.mjs';

const script=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const UID='2808126484';
// Synthetic test double modeled on the documented example; never a live response.
const validRaw={
 state:'ready', playerId:UID, nickname:'Example Player', region:'IND',
 level:66, likes:62935,
 avatarUrl:'https://freefirejornal.com/uploads/iconff/imagem-de-cabeca-avatar-filhos-da-noite.png',
 rank:'Bronze I', rankPoints:1000,
 profileUrl:'https://freefirejornal.com/en/profile/2808126484/',
 updatedAt:'2027-01-01T13:22:40.266699+00:00'
};
const TOKEN='temporary-bootstrap-token-for-tests';
const POLL_TOKEN='temporary-poll-token-for-tests';
const STATUS_PREFIX='https://freefirejornal.com/api/freefire/profile-preview/status/';
const pngBytes=Uint8Array.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,0]);
const json=(value,status=200,extra={})=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json',...extra}});
const rejectsCode=async(promise,code)=>assert.rejects(promise,err=>err.code===code);

// Mocked authorized provider: bootstrap -> preview -> optional status polling.
// Handlers may be a Response factory function (call, index) => Response.
function providerMock({bootstrap,preview,status,avatar}={}){
 const calls=[];let previewCount=0,statusCount=0,bootstrapCount=0;
 const pick=(handler,call,index,fallback)=>{
  if(handler===undefined)return fallback();
  return typeof handler==='function'?handler(call,index):handler;
 };
 const fetchImpl=async(url,options={})=>{
  const call={
   url:String(url),method:options.method||'GET',headers:options.headers||{},
   redirect:options.redirect,signal:options.signal,
   body:options.body?JSON.parse(options.body):null
  };
  calls.push(call);
  if(call.url===BASIC_PROFILE_BOOTSTRAP_ENDPOINT)
   return pick(bootstrap,call,bootstrapCount++,()=>json({state:'prepared',token:TOKEN,delay:0}));
  if(call.url===BASIC_PROFILE_ENDPOINT)
   return pick(preview,call,previewCount++,()=>json(validRaw));
  if(call.url.startsWith(STATUS_PREFIX))
   return pick(status,call,statusCount++,()=>json(validRaw));
  if(call.url===validRaw.avatarUrl)
   return pick(avatar,call,0,()=>new Response(pngBytes,{headers:{'content-type':'image/png'}}));
  throw new Error('unexpected provider url in test mock');
 };
 return {
  fetchImpl,calls,
  previewCount:()=>previewCount,statusCount:()=>statusCount,bootstrapCount:()=>bootstrapCount
 };
}
function assertPreviewHeaders(call){
 assert.equal(call.headers.Accept,'application/json');
 assert.equal(call.headers['Content-Type'],'application/json');
 assert.equal(call.headers['X-FFJ-FF-Profile'],'preview');
 assert.equal(call.redirect,'error');
 assert.ok(call.signal,'request must carry a timeout signal');
}
async function boot(t,{fetchImpl,intelligenceMaintenance=false,basicProfileEnabled=true,timeoutMs,pollIntervalMs,pollMaxWaitMs}={}){
 const {server,db}=createApp(':memory:','',{
  intelligenceMaintenance,basicProfileFetch:fetchImpl,basicProfileEnabled,
  ...(timeoutMs!==undefined?{basicProfileTimeoutMs:timeoutMs}:{}),
  ...(pollIntervalMs!==undefined?{basicProfilePollIntervalMs:pollIntervalMs}:{}),
  ...(pollMaxWaitMs!==undefined?{basicProfilePollMaxWaitMs:pollMaxWaitMs}:{})
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.close();db.close();});
 return {origin:`http://127.0.0.1:${server.address().port}`,db};
}
async function waitFor(fn,timeout=2000){
 const end=Date.now()+timeout;
 while(Date.now()<end){if(fn())return;await new Promise(r=>setTimeout(r,10));}
 assert.fail('Timed out waiting for browser state');
}
function browser(html,url,fetchImpl){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const dom=new JSDOM(html,{url,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window;w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 const realSetTimeout=w.setTimeout.bind(w);
 w.setTimeout=(fn,ms,...args)=>realSetTimeout(fn,ms>=1000?10:ms,...args);
 w.fetch=(u,o)=>String(u).includes('/api/ban-notices')||String(u).includes('/api/announcements')
  ?Promise.resolve({ok:true,json:async()=>({enforcer:{name:'',role:'',image:'',alt:''},notices:[],announcements:[]})})
  :fetchImpl(u,o);
 w.eval(script);
 return {w,dom,errors};
}

test('bootstrap success then profile success submits the documented workflow and normalizes all ten fields',async()=>{
 const mock=providerMock();
 const profile=await fetchBasicProfile(UID,{fetchImpl:mock.fetchImpl});
 assert.deepEqual(profile,Object.freeze({
  playerId:UID, nickname:'Example Player', region:'IND', level:66, likes:62935,
  avatarUrl:validRaw.avatarUrl, rank:'Bronze I', rankPoints:1000,
  profileUrl:validRaw.profileUrl, updatedAt:'2027-01-01T13:22:40.266Z'
 }));
 assert.equal(Object.isFrozen(profile),true);
 assert.equal(mock.calls.length,2);
 const [bootstrapCall,previewCall]=mock.calls;
 assert.equal(bootstrapCall.url,BASIC_PROFILE_BOOTSTRAP_ENDPOINT);
 assert.equal(bootstrapCall.method,'POST');
 assertPreviewHeaders(bootstrapCall);
 assert.deepEqual(bootstrapCall.body,{id:UID,languageCode:'en'},'bootstrap sends no token');
 assert.equal(previewCall.url,BASIC_PROFILE_ENDPOINT);
 assert.equal(previewCall.method,'POST');
 assertPreviewHeaders(previewCall);
 assert.deepEqual(previewCall.body,{id:UID,token:TOKEN,languageCode:'en'});
 assert.equal(validateFreeFireUid(UID),UID);
 assert.equal(validateFreeFireUid('12345678'),'12345678');
 assert.equal(validateFreeFireUid('12345678901234567890'),'12345678901234567890');
 assert.doesNotMatch(JSON.stringify(profile),new RegExp(TOKEN));
});

test('missing optional fields are null and never fabricated',async()=>{
 const mock=providerMock({preview:()=>json({state:'ready',playerId:UID,nickname:'Sparse Player'})});
 const sparse=await fetchBasicProfile(UID,{fetchImpl:mock.fetchImpl});
 for(const key of ['region','level','likes','avatarUrl','rank','rankPoints','profileUrl','updatedAt'])
  assert.equal(sparse[key],null,key);
 const html=renderBasicProfileCard(sparse,{});
 assert.equal((html.match(/Not provided/g)||[]).length,6,'all six overview/info values stay blank');
 assert.doesNotMatch(html,/avatar\/|View on FreeFireJornal|<time/);
 assert.match(html,/Free Fire Jornal by Remmi/);
});

test('HTTP 202 pending response polls the status endpoint until ready',async()=>{
 const mock=providerMock({
  preview:()=>json({state:'pending',id:UID,pollToken:POLL_TOKEN},202),
  status:(_call,i)=>i===0?json({state:'pending'}):json(validRaw)
 });
 const profile=await fetchBasicProfile(UID,{fetchImpl:mock.fetchImpl,pollIntervalMs:5,pollMaxWaitMs:5000});
 assert.equal(profile.nickname,'Example Player');
 assert.equal(mock.bootstrapCount(),1);
 assert.equal(mock.previewCount(),1);
 assert.equal(mock.statusCount(),2);
 const statusCalls=mock.calls.filter(c=>c.url.startsWith(STATUS_PREFIX));
 for(const call of statusCalls){
  assert.equal(call.method,'GET');
  assert.equal(call.headers.Accept,'application/json');
  assert.equal(call.url,`${STATUS_PREFIX}${UID}?token=${POLL_TOKEN}&lang=en`);
 }
 assert.doesNotMatch(JSON.stringify(profile),new RegExp(POLL_TOKEN));
});

test('state pending with a nested ready profile polls with the bootstrap token fallback',async()=>{
 const mock=providerMock({
  preview:()=>json({state:'pending',id:UID}),
  status:()=>json({state:'ready',profile:validRaw})
 });
 const profile=await fetchBasicProfile(UID,{fetchImpl:mock.fetchImpl,pollIntervalMs:5,pollMaxWaitMs:5000});
 assert.equal(profile.playerId,UID);
 assert.equal(profile.likes,62935);
 const statusCall=mock.calls.find(c=>c.url.startsWith(STATUS_PREFIX));
 assert.equal(statusCall.url,`${STATUS_PREFIX}${UID}?token=${TOKEN}&lang=en`);
});

test('polling stops on stale, error and notfound terminal states',async()=>{
 const cases=[
  [{state:'stale'},'PROVIDER_UNAVAILABLE'],
  [{state:'error'},'PROVIDER_UNAVAILABLE'],
  [{state:'notfound'},'PLAYER_NOT_FOUND'],
  [{state:'not_found'},'PLAYER_NOT_FOUND']
 ];
 for(const [body,code] of cases){
  const mock=providerMock({
   preview:()=>json({state:'pending',id:UID,pollToken:POLL_TOKEN},202),
   status:()=>json(body)
  });
  await rejectsCode(fetchBasicProfile(UID,{fetchImpl:mock.fetchImpl,pollIntervalMs:5,pollMaxWaitMs:5000}),code);
  assert.equal(mock.statusCount(),1,body.state);
 }
});

test('polling that never becomes ready times out',async()=>{
 const mock=providerMock({
  preview:()=>json({state:'pending',id:UID,pollToken:POLL_TOKEN},202),
  status:()=>json({state:'pending'})
 });
 await rejectsCode(
  fetchBasicProfile(UID,{fetchImpl:mock.fetchImpl,pollIntervalMs:5,pollMaxWaitMs:25,timeoutMs:5000}),
  'TIMEOUT'
 );
 assert.ok(mock.statusCount()>=1);
});

test('HTTP 425 waits and retries the profile request once',async()=>{
 const mock=providerMock({
  // retryAfter is treated as seconds by the adapter; a fractional value keeps
  // this mocked test fast while exercising the same code path.
  preview:(_call,i)=>i===0?json({state:'too_early',retryAfter:0.001},425):json(validRaw)
 });
 const profile=await fetchBasicProfile(UID,{fetchImpl:mock.fetchImpl});
 assert.equal(profile.nickname,'Example Player');
 assert.equal(mock.previewCount(),2);
 assert.equal(mock.bootstrapCount(),1);
 const previewCalls=mock.calls.filter(c=>c.url===BASIC_PROFILE_ENDPOINT);
 assert.deepEqual(previewCalls[1].body,{id:UID,token:TOKEN,languageCode:'en'});
});

test('a second HTTP 425 is rate limited',async()=>{
 const mock=providerMock({preview:()=>json({retryAfter:0.001},425)});
 await rejectsCode(fetchBasicProfile(UID,{fetchImpl:mock.fetchImpl}),'RATE_LIMITED');
 assert.equal(mock.previewCount(),2);
});

test('bootstrap failures are classified and never reach the profile endpoint',async()=>{
 const cases=[
  [()=>json({state:'prepared'}),'AUTHORIZATION_FAILED'], // missing token
  [()=>json({error:'denied'},401),'AUTHORIZATION_FAILED'],
  [()=>json({error:'forbidden'},403),'AUTHORIZATION_FAILED'],
  [()=>json({state:'auth_expired',token:TOKEN}),'AUTHORIZATION_FAILED'],
  [()=>json({state:'error'}),'AUTHORIZATION_FAILED'],
  [()=>json({},429),'RATE_LIMITED'],
  [()=>json({},503),'PROVIDER_UNAVAILABLE'],
  [()=>new Response('{not json',{status:200,headers:{'content-type':'application/json'}}),'INVALID_RESPONSE']
 ];
 for(const [bootstrap,code] of cases){
  const mock=providerMock({bootstrap});
  await rejectsCode(fetchBasicProfile(UID,{fetchImpl:mock.fetchImpl}),code);
  assert.equal(mock.previewCount(),0,code);
 }
});

test('preview authorization failure maps to AUTHORIZATION_FAILED without leaking the token',async t=>{
 for(const statusCode of [401,403]){
  const mock=providerMock({preview:()=>json({error:'denied'},statusCode)});
  await rejectsCode(fetchBasicProfile(UID,{fetchImpl:mock.fetchImpl}),'AUTHORIZATION_FAILED');
 }
 const mock=providerMock({preview:()=>json({state:'auth_expired'},401)});
 const {origin}=await boot(t,{fetchImpl:mock.fetchImpl});
 const res=await fetch(origin+'/api/basic-profile?uid='+UID);
 assert.equal(res.status,502);
 const text=await res.text();
 assert.match(text,/authorization failed/i);
 assert.doesNotMatch(text,new RegExp(TOKEN));
});

test('player not found from preview state, HTTP status and polling',async()=>{
 const fromState=providerMock({preview:()=>json({state:'not_found'})});
 await rejectsCode(fetchBasicProfile(UID,{fetchImpl:fromState.fetchImpl}),'PLAYER_NOT_FOUND');
 const fromHttp=providerMock({preview:()=>json({},404)});
 await rejectsCode(fetchBasicProfile(UID,{fetchImpl:fromHttp.fetchImpl}),'PLAYER_NOT_FOUND');
 const fromPoll=providerMock({
  preview:()=>json({state:'pending',id:UID,pollToken:POLL_TOKEN}),
  status:()=>json({state:'notfound'})
 });
 await rejectsCode(
  fetchBasicProfile(UID,{fetchImpl:fromPoll.fetchImpl,pollIntervalMs:5,pollMaxWaitMs:5000}),
  'PLAYER_NOT_FOUND'
 );
});

test('invalid UID is rejected in adapter and API (8-20 digits)',async t=>{
 for(const uid of ['','1','1234567','123456789012345678901',' 2808126484','12345a',12345678,null])
  assert.throws(()=>validateFreeFireUid(uid),{code:'INVALID_UID'},String(uid));
 const mock=providerMock();
 await rejectsCode(fetchBasicProfile('1234567',{fetchImpl:mock.fetchImpl}),'INVALID_UID');
 assert.equal(mock.calls.length,0,'no provider request for an invalid UID');
 const {origin}=await boot(t,{fetchImpl:mock.fetchImpl});
 for(const path of ['/api/basic-profile','/api/basic-profile?uid=abc','/api/basic-profile?uid=1234567','/api/basic-profile?uid=1&uid=2'])
  assert.equal((await fetch(origin+path)).status,400,path);
 assert.equal((await fetch(origin+'/api/basic-profile',{method:'POST'})).status,405);
});

test('invalid or incomplete provider responses are rejected',async()=>{
 const badFactories=[
  ()=>new Response('{not json',{headers:{'content-type':'application/json'}}),
  ()=>json([]), ()=>json({}), ()=>json({state:'loading',playerId:UID,nickname:'X'}),
  ()=>json({...validRaw,playerId:'9999999999'}),
  ()=>json({...validRaw,nickname:''}),
  ()=>json({...validRaw,level:-1}), ()=>json({...validRaw,likes:'lots'}),
  ()=>json({...validRaw,rankPoints:Number.MAX_SAFE_INTEGER+1}),
  ()=>json({...validRaw,nickname:'Bad\nNickname'}),
  ()=>new Response('<html>503 gateway</html>',{status:503})
 ];
 for(const make of badFactories){
  const mock=providerMock({preview:make});
  const err=await fetchBasicProfile(UID,{fetchImpl:mock.fetchImpl}).then(()=>null,e=>e);
  assert.ok(err instanceof BasicProfileError,'must reject');
  assert.ok(['INVALID_RESPONSE','IDENTITY_MISMATCH','PROVIDER_UNAVAILABLE'].includes(err.code),err.code);
 }
 assert.equal(classifyProviderResponse(json(validRaw),validRaw),null);
 assert.equal(classifyProviderResponse(json({state:'not_found'}),{state:'not_found'}).code,'PLAYER_NOT_FOUND');
 assert.equal(classifyProviderResponse(json({},404),{}).code,'PLAYER_NOT_FOUND');
 assert.equal(classifyProviderResponse(json({},429),{}).code,'RATE_LIMITED');
});

test('provider timeout maps to TIMEOUT and HTTP 504',async t=>{
 const hangingFetch=(_url,{signal}={})=>new Promise((_resolve,reject)=>{
  // Keep a ref'd timer so the event loop stays alive until the abort fires
  // (AbortSignal.timeout timers are unref'd and would let the runner exit).
  const timer=setTimeout(()=>{},500);
  if(signal)signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason);},{once:true});
 });
 await rejectsCode(fetchBasicProfile(UID,{fetchImpl:hangingFetch,timeoutMs:15}),'TIMEOUT');
 const {origin}=await boot(t,{fetchImpl:hangingFetch,timeoutMs:20});
 const res=await fetch(origin+'/api/basic-profile?uid='+UID);
 assert.equal(res.status,504);
 assert.match((await res.json()).error,/took too long/i);
});

test('provider unavailable, rate limiting and player not found map to safe HTTP statuses without token leaks',async t=>{
 const saved=console.error,logs=[];console.error=(...a)=>logs.push(a.join(' '));
 try{
  const down=providerMock({bootstrap:()=>{throw new TypeError('ECONNRESET with '+TOKEN);}});
  const {origin}=await boot(t,{fetchImpl:down.fetchImpl});
  const res=await fetch(origin+'/api/basic-profile?uid='+UID);
  assert.equal(res.status,503);
  assert.match((await res.json()).error,/temporarily unavailable/i);
 }finally{console.error=saved;}
 assert.deepEqual(logs,['Basic profile provider connection failed.']);
 assert.doesNotMatch(logs[0],new RegExp(TOKEN));
 const busy=providerMock({preview:()=>json({},429)});
 const {origin:busyOrigin}=await boot(t,{fetchImpl:busy.fetchImpl});
 const limited=await fetch(busyOrigin+'/api/basic-profile?uid='+UID);
 assert.equal(limited.status,429);assert.equal(limited.headers.get('retry-after'),'60');
 const missing=providerMock({preview:()=>json({state:'not_found'},404)});
 const {origin:missingOrigin}=await boot(t,{fetchImpl:missing.fetchImpl});
 assert.equal((await fetch(missingOrigin+'/api/basic-profile?uid='+UID)).status,404);
});

test('invalid avatar URL is rejected and external URLs are validated',async t=>{
 assert.equal(validateAvatarUrl(validRaw.avatarUrl),validRaw.avatarUrl);
 for(const url of [
  'http://freefirejornal.com/uploads/a.png',
  'https://evil.example/uploads/a.png',
  '//evil.example/uploads/a.png',
  'https://freefirejornal.com/uploads/../../secret.png',
  'https://freefirejornal.com/other/a.png',
  'https://freefirejornal.com/uploads/a.svg',
  'https://freefirejornal.com/uploads/a.png?token='+TOKEN,
  'https://user:pass@freefirejornal.com/uploads/a.png',
  12345
 ]){
  assert.throws(()=>validateAvatarUrl(url),{code:'INVALID_AVATAR_URL'},String(url));
  const mock=providerMock({preview:()=>json({...validRaw,avatarUrl:url})});
  const err=await fetchBasicProfile(UID,{fetchImpl:mock.fetchImpl}).then(()=>null,e=>e);
  assert.equal(err?.code,'INVALID_AVATAR_URL',String(url));
 }
 assert.equal(validateProfileUrl(validRaw.profileUrl,UID),validRaw.profileUrl);
 assert.equal(validateProfileUrl('https://evil.example/en/profile/2808126484/',UID),null);
 assert.equal(validateProfileUrl('https://freefirejornal.com/en/profile/9999999999/',UID),null);
 assert.equal(validateProfileUrl('https://freefirejornal.com/en/profile/1234567/','1234567'),null);
 const strippedMock=providerMock({preview:()=>json({...validRaw,profileUrl:'https://evil.example/en/profile/2808126484/'})});
 assert.equal((await fetchBasicProfile(UID,{fetchImpl:strippedMock.fetchImpl})).profileUrl,null);
 const noAvatar=providerMock({preview:()=>json({...validRaw,avatarUrl:null})});
 const {origin}=await boot(t,{fetchImpl:noAvatar.fetchImpl});
 assert.equal((await fetch(origin+'/api/basic-profile/avatar?uid='+UID)).status,404);
});

test('same-origin avatar proxy serves only validated provider PNG bytes',async t=>{
 const mock=providerMock();
 const {origin}=await boot(t,{fetchImpl:mock.fetchImpl});
 const res=await fetch(origin+'/api/basic-profile/avatar?uid='+UID);
 assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'image/png');
 assert.equal(res.headers.get('cache-control'),'no-store');
 assert.deepEqual(new Uint8Array(await res.arrayBuffer()),pngBytes);
 assert.ok(mock.calls.some(c=>c.url===validRaw.avatarUrl&&c.method==='GET'));
 await rejectsCode(fetchAvatarImage('https://evil.example/x.png'),'INVALID_AVATAR_URL');
 await rejectsCode(fetchAvatarImage(validRaw.avatarUrl,{fetchImpl:async()=>new Response('<script>',{headers:{'content-type':'image/png'}})}),'INVALID_RESPONSE');
});

test('safe nickname rendering escapes server HTML and uses textContent in the browser',async t=>{
 const hostile={...validRaw,nickname:'<img src=x onerror=alert(1)><script>bad()</script>',profileUrl:'javascript:alert(1)'};
 const html=renderBasicProfileCard(normalizeBasicProfile(hostile,UID),{});
 assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;&lt;script&gt;bad\(\)&lt;\/script&gt;/);
 assert.doesNotMatch(html,/<img src=x|<script>bad/);
 assert.doesNotMatch(html,/javascript:alert/);
 const mock=providerMock({preview:()=>json(hostile)});
 const {origin}=await boot(t,{fetchImpl:mock.fetchImpl});
 const page=await (await fetch(origin+'/basic-profile?uid='+UID)).text();
 const {w,errors}=browser(page,origin+'/basic-profile?uid='+UID,async()=>json({profile:hostile,cached:false,fetchedAt:Date.now()}));
 t.after(()=>w.close());
 await waitFor(()=>w.document.querySelector('.bpx-nickname'));
 assert.equal(w.document.querySelector('.bpx-nickname').textContent,hostile.nickname);
 assert.equal(w.document.querySelector('.bpx-nickname img'),null);
 assert.equal(w.document.querySelector('.bpx-nickname script'),null);
 assert.equal(w.document.querySelector('.bpx-external'),null);
 assert.deepEqual(errors,[]);
});

test('frontend shows loading skeleton then the basic card with attribution, and clear error states',async t=>{
 const pageHtml=basicProfilePage({prefill:UID});
 assert.match(pageHtml,/pattern="\[0-9\]\{8,20\}"/);
 assert.match(pageHtml,/Free Fire Jornal by Remmi/);
 let resolveFetch;
 const {w,errors}=browser(pageHtml,'https://example.test/basic-profile?uid='+UID,
  ()=>new Promise(resolve=>{resolveFetch=resolve;}));
 t.after(()=>w.close());
 await waitFor(()=>w.document.querySelector('.bpx-skeleton'));
 assert.equal(w.document.querySelector('[data-basic-profile-results]').getAttribute('aria-busy'),null);
 const res=json({profile:validRaw,cached:false,fetchedAt:Date.now()});
 resolveFetch({ok:true,json:async()=>await res.json()});
 await waitFor(()=>w.document.querySelector('.bpx-card'));
 assert.equal(w.document.querySelector('.bpx-skeleton'),null);
 assert.equal(w.document.querySelector('.bpx-nickname').textContent,'Example Player');
 assert.match(w.document.querySelector('.bpx-card').textContent,/UID 2808126484/);
 assert.match(w.document.querySelector('.bpx-card').textContent,/IND/);
 assert.match(w.document.querySelector('.bpx-card').textContent,/62,935/);
 assert.match(w.document.querySelector('.bpx-card').textContent,/Bronze I/);
 assert.match(w.document.querySelector('.bpx-card').textContent,/Free Fire Jornal by Remmi/);
 assert.equal(w.document.querySelector('.bpx-badge').textContent,'FREE FIRE JORNAL');
 assert.equal(w.document.querySelector('.bpx-card img').getAttribute('src'),'/api/basic-profile/avatar?uid='+UID);
 assert.equal(w.document.querySelector('.bpx-external').getAttribute('href'),validRaw.profileUrl);
 assert.equal(w.document.querySelector('.bpx-external').getAttribute('rel'),'noopener noreferrer');
 assert.match(w.document.querySelector('[data-basic-profile-status]').textContent,/Free Fire Jornal by Remmi/);
 assert.deepEqual(errors,[]);
});

test('frontend error states explain authorization failure and block invalid UIDs locally',async t=>{
 const pageHtml=basicProfilePage({prefill:UID});
 let calls=0;
 const {w,errors}=browser(pageHtml,'https://example.test/basic-profile?uid='+UID,
  async()=>{calls++;return {ok:false,json:async()=>({error:'Basic profile authorization failed. Please try again later.'})} ;});
 t.after(()=>w.close());
 await waitFor(()=>w.document.querySelector('.bpx-error'));
 assert.match(w.document.querySelector('.bpx-error').textContent,/authorization failed/i);
 assert.equal(w.document.querySelector('.bpx-skeleton'),null);
 assert.equal(w.document.querySelector('button[type=submit]').disabled,false);
 const callsBefore=calls;
 const input=w.document.querySelector('[name=uid]');input.value='1234567';
 w.document.querySelector('[data-basic-profile-form]').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 assert.match(w.document.querySelector('[data-basic-profile-status]').textContent,/8 to 20 digits/);
 assert.equal(calls,callsBefore,'invalid UID must not trigger a request');
 assert.deepEqual(errors,[]);
});

test('HTTP endpoint returns the ten-field profile with attribution, no default caching, and advanced maintenance stays ON',async t=>{
 const mock=providerMock();
 const {origin}=await boot(t,{fetchImpl:mock.fetchImpl,intelligenceMaintenance:true});
 const page=await fetch(origin+'/basic-profile?uid='+UID);
 assert.equal(page.status,200);
 const html=await page.text();
 assert.match(html,/COMING SOON \/ MAINTENANCE/);
 assert.match(html,/data-basic-profile-form/);
 assert.match(html,/Free Fire Jornal by Remmi/);
 assert.match(html,/href="\/intelligence"/);
 const res=await fetch(origin+'/api/basic-profile?uid='+UID);
 assert.equal(res.status,200);
 assert.equal(res.headers.get('cache-control'),'no-store');
 const body=await res.json();
 assert.equal(body.provider,'freefirejornal-profile-preview');
 assert.equal(body.attribution,BASIC_PROFILE_ATTRIBUTION);
 assert.equal(body.attribution,'Free Fire Jornal by Remmi');
 assert.equal(body.cached,false);
 assert.deepEqual(Object.keys(body.profile).sort(),[
  'avatarUrl','level','likes','nickname','playerId','profileUrl','rank','rankPoints','region','updatedAt'
 ]);
 assert.equal(body.profile.nickname,'Example Player');
 assert.doesNotMatch(JSON.stringify(body),new RegExp(TOKEN));
 // Cache is opt-in (default off): a second lookup runs the provider workflow again.
 const second=await (await fetch(origin+'/api/basic-profile?uid='+UID)).json();
 assert.equal(second.cached,false);
 assert.equal(mock.bootstrapCount(),2);
 assert.equal(mock.previewCount(),2);
 // Advanced Player Intelligence is untouched.
 assert.equal(parseMaintenanceFlag(undefined),true);
 assert.match(await (await fetch(origin+'/intelligence')).text(),/Under/);
 const intel=await fetch(origin+'/api/player-intelligence?uid='+UID);
 assert.equal(intel.status,503);
 assert.match((await intel.json()).error,/Player Intelligence is under maintenance/);
});

test('separate Basic Profile feature flag disables only the basic lookup',async t=>{
 assert.equal(parseBasicProfileFlag(undefined),true);
 assert.equal(parseBasicProfileFlag(true),true);
 assert.equal(parseBasicProfileFlag(false),false);
 assert.equal(parseBasicProfileFlag('false'),false);
 assert.equal(parseBasicProfileFlag('0'),false);
 assert.equal(parseBasicProfileFlag('yes'),true);
 const bomb=async()=>{throw new Error('provider must not be called while disabled');};
 const {origin}=await boot(t,{fetchImpl:bomb,basicProfileEnabled:false,intelligenceMaintenance:true});
 const res=await fetch(origin+'/api/basic-profile?uid='+UID);
 assert.equal(res.status,503);
 assert.match((await res.json()).error,/Basic Player Profile is currently unavailable/);
 const page=await (await fetch(origin+'/basic-profile')).text();
 assert.match(page,/Basic Player Profile is currently unavailable/);
 assert.match(page,/Free Fire Jornal by Remmi/);
 // Advanced gate is independent and unchanged.
 assert.match(await (await fetch(origin+'/intelligence')).text(),/Under/);
});

test('coalescing and opt-in cache never serve stale data on upstream failure',async()=>{
 let bootstrapCalls=0,now=1000,fail=false;
 const mock=providerMock({
  bootstrap:()=>{
   bootstrapCalls++;
   if(fail)throw new Error('offline');
   return json({state:'prepared',token:TOKEN});
  }
 });
 const lookup=createBasicProfileService({clock:()=>now,ttlMs:100,fetchImpl:mock.fetchImpl});
 const [a,b]=await Promise.all([lookup(UID),lookup(UID)]);
 assert.equal(bootstrapCalls,1,'concurrent lookups coalesce into one workflow');
 assert.equal(a.cached,false);assert.equal(b.profile.nickname,a.profile.nickname);
 assert.equal((await lookup(UID)).cached,true);assert.equal(bootstrapCalls,1);
 now+=101;fail=true;
 await rejectsCode(lookup(UID),'PROVIDER_UNAVAILABLE');
 fail=false;await lookup(UID);assert.equal(bootstrapCalls,3);
});

test('HTTP basic profile route throttles per client with Retry-After',async t=>{
 const mock=providerMock();
 const {origin}=await boot(t,{fetchImpl:mock.fetchImpl});
 let last;
 for(let i=0;i<31;i++)last=await fetch(origin+'/api/basic-profile?uid='+UID);
 assert.equal(last.status,429);assert.equal(last.headers.get('retry-after'),'60');
 assert.match((await last.json()).error,/busy|many requests/i);
});

test('frontend deadline shows timeout error',async t=>{
 const pageHtml=basicProfilePage({prefill:UID});
 const signals=[];
 const {w,errors}=browser(pageHtml,'https://example.test/basic-profile?uid='+UID,
  (_u,o)=>new Promise((_res,reject)=>{signals.push(o&&o.signal);if(o&&o.signal)o.signal.addEventListener('abort',()=>{
   const e=new Error('Aborted');e.name='AbortError';reject(e);
  },{once:true});}));
 t.after(()=>w.close());
 await waitFor(()=>w.document.querySelector('.bpx-error'));
 assert.match(w.document.querySelector('.bpx-error').textContent,/took too long|Unable to reach/i);
 assert.equal(signals[0].aborted,true);
 assert.equal(w.document.querySelector('button[type=submit]').disabled,false);
 assert.deepEqual(errors,[]);
});

test('provider state strings classify authorization, rate limits and outages',()=>{
 assert.equal(classifyProviderResponse(json({state:'auth_expired'}),{state:'auth_expired'}).code,'AUTHORIZATION_FAILED');
 assert.equal(classifyProviderResponse(json({state:'rate_limited'}),{state:'rate_limited'}).code,'RATE_LIMITED');
 assert.equal(classifyProviderResponse(json({state:'unavailable'}),{state:'unavailable'}).code,'PROVIDER_UNAVAILABLE');
 assert.equal(classifyProviderResponse(json({error:'gateway down'}),{error:'gateway down'}).code,'PROVIDER_UNAVAILABLE');
 const odd=normalizeBasicProfile({...validRaw,updatedAt:'not-a-date',region:'IND'},UID);
 assert.equal(odd.updatedAt,null);assert.equal(odd.region,'IND');
});

test('broken avatar image is removed and the monogram fallback remains',async t=>{
 const pageHtml=basicProfilePage({prefill:UID});
 const {w,errors}=browser(pageHtml,'https://example.test/basic-profile?uid='+UID,
  async()=>({ok:true,json:async()=>({profile:validRaw,cached:false,fetchedAt:Date.now()})}));
 t.after(()=>w.close());
 await waitFor(()=>w.document.querySelector('.bpx-card img'));
 const img=w.document.querySelector('.bpx-card img');
 img.dispatchEvent(new w.Event('error'));
 assert.equal(w.document.querySelector('.bpx-card img'),null);
 assert.equal(w.document.querySelector('.bpx-avatar-fallback').textContent,'E');
 assert.deepEqual(errors,[]);
});
