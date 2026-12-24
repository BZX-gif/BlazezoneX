import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {fetchIndianProfile, validateFreeFireUid, createFreeFireService, createFreeFireImageService, playerMediaUrl,
 classifyProviderError, defaultProvider, normalizeIndianProfile, PROVIDER_UNAVAILABLE, UPSTREAM_UNAVAILABLE, PLAYER_NOT_FOUND} from '../lib/freefire-api.mjs';
import {createApp, parseMaintenanceFlag} from '../server.mjs';

// Synthetic test data based ONLY on the fields named in the user's summary.
// It is not a live response and is never served except by test doubles.
const realFixture = JSON.parse(readFileSync(new URL('./fixtures/freefire-profile.sanitized.json', import.meta.url), 'utf8'));
const fixture = {basicInfo: {accountId: '123456789', nickname: 'Test player', region: 'IND'}, clanBasicInfo: {}, captainBasicInfo: {}, petInfo: {}};
const json = (value, status = 200) => new Response(JSON.stringify(value), {status, headers: {'content-type': 'application/json'}});
const rejectsCode = async (promise, code) => assert.rejects(promise, err => err.code === code);

test('validates UIDs without coercion or precision loss', () => {
 assert.equal(validateFreeFireUid('12345'), '12345');
 assert.equal(validateFreeFireUid('12345678901234567890'), '12345678901234567890');
 for (const uid of ['', '1', '1234', ' 12345', '12a45', '1.2', '123456789012345678901', 12345, null])
  assert.throws(() => validateFreeFireUid(uid), {code: 'INVALID_UID'});
 assert.throws(() => validateFreeFireUid('1234'), err => err.code === 'INVALID_UID' && /5 to 20 digits/.test(err.message));
});

test('uses player-info and verifies the searched identity and region', async () => {
 const data = await fetchIndianProfile('123456789', {fetchImpl: async (url, options) => {
  assert.equal(url.origin + url.pathname, 'https://api2.nftoken.info/player-info');
  assert.equal(url.searchParams.get('uid'), '123456789');
  assert.equal(url.searchParams.has('region'), false);
  assert.equal(options.redirect, 'error');
  return json(fixture);
 }});
 assert.equal(data.basicInfo.nickname, 'Test player');
 await rejectsCode(fetchIndianProfile('999999999', {fetchImpl: async () => json(fixture)}), 'IDENTITY_MISMATCH');
 await rejectsCode(fetchIndianProfile('123456789', {fetchImpl: async () => json({basicInfo: {...fixture.basicInfo, region:'SG'}})}), 'REGION_MISMATCH');
 await rejectsCode(fetchIndianProfile('123456789', {fetchImpl: async () => json({basicInfo: {...fixture.basicInfo, accountId:9007199254740992}})}), 'MALFORMED_RESPONSE');
});

test('rejects provider errors without claiming an unknown player', async () => {
 for (const [status, code] of [[400, 'UPSTREAM_REJECTED'], [429, 'RATE_LIMITED'], [404, PROVIDER_UNAVAILABLE], [500, PROVIDER_UNAVAILABLE], [503, PROVIDER_UNAVAILABLE]])
  await rejectsCode(fetchIndianProfile('1234567890', {fetchImpl: async () => json({error: 'failure'}, status)}), code);
 await rejectsCode(fetchIndianProfile('1234567890', {fetchImpl: async () => {throw new TypeError('network failure');}}), PROVIDER_UNAVAILABLE);
 assert.equal(UPSTREAM_UNAVAILABLE, PROVIDER_UNAVAILABLE, 'legacy alias resolves to the canonical code');
 assert.equal(PLAYER_NOT_FOUND, 'PLAYER_NOT_FOUND');
});

test('transport failures are logged without exposing the UID or exception text', async () => {
 const saved=console.error, logs=[];
 console.error=(...args)=>logs.push(args.join(' '));
 try {
  const cause=new TypeError('private exception text', {cause:{code:'ECONNRESET'}});
  await assert.rejects(fetchIndianProfile('2808126484', {fetchImpl:async()=>{throw cause;}}), err=>err.code===PROVIDER_UNAVAILABLE && /could not be reached from this server/.test(err.message));
 } finally {console.error=saved;}
 assert.deepEqual(logs,['Player intelligence upstream connection failed (ECONNRESET).']);
 assert.doesNotMatch(logs[0],/2808126484|private exception text/);
});

test('rejects malformed, incomplete and oversized responses', async () => {
 const responses = [new Response('{not json'), json({}), json({basicInfo: {}}), new Response('x'.repeat(256 * 1024 + 1))];
 for (const response of responses) await rejectsCode(fetchIndianProfile('123456789', {fetchImpl: async () => response}), 'MALFORMED_RESPONSE');
});

test('aborts a request that exceeds the deadline', async () => {
 await rejectsCode(fetchIndianProfile('123456789', {timeoutMs: 15, fetchImpl: (_url, {signal}) => new Promise((_resolve, reject) => {
  signal.addEventListener('abort', () => reject(signal.reason), {once: true}); setTimeout(() => {}, 30);
 })}), 'TIMEOUT');
});

test('only forwards bounded public sections and excludes sensitive fields', async () => {
 const data = await fetchIndianProfile('123456789', {fetchImpl: async () => json({...fixture, secret:'private', basicInfo:{...fixture.basicInfo, token:'private'}, profileInfo:{password:'private', equipped:[1,2]}})});
 assert.equal(data.secret, undefined); assert.equal(data.basicInfo.token, undefined); assert.equal(data.profileInfo.password, undefined);
 assert.deepEqual(data.profileInfo.equipped, [1,2]);
});

test('coalesces concurrent requests, caches success and never serves expired data on failure', async () => {
 let calls=0, now=1000, fail=false;
 const lookup = createFreeFireService({clock:()=>now, ttlMs:100, fetchImpl:async()=>{calls++; await new Promise(r=>setTimeout(r,5)); if(fail) throw Error('offline'); return json(fixture);}});
 const [a,b]=await Promise.all([lookup('123456789'),lookup('123456789')]);
 assert.equal(calls,1); assert.equal(a.profile.basicInfo.accountId,b.profile.basicInfo.accountId); assert.equal(a.cached,false);
 assert.equal((await lookup('123456789')).cached,true); assert.equal(calls,1);
 now+=101; fail=true; await rejectsCode(lookup('123456789'),PROVIDER_UNAVAILABLE); assert.equal(calls,2);
 fail=false; await lookup('123456789'); assert.equal(calls,3);
});

test('HTTP endpoint serves page, rejects bad UIDs, caches valid data and throttles', async t => {
 let calls=0;
 const {server,db}=createApp(':memory:', '', {intelligenceMaintenance:false, freeFireFetch:async()=>{calls++;return json(fixture);}});
 server.listen(0,'127.0.0.1'); await once(server,'listening'); t.after(()=>{server.close();db.close();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const page=await fetch(origin+'/intelligence'); assert.equal(page.status,200); assert.match(await page.text(),/INITIALIZE SCAN/);
 for(const path of ['/api/player-intelligence','/api/player-intelligence?uid=abc','/api/player-intelligence?uid=1234','/api/player-intelligence?uid=1&uid=2']) assert.equal((await fetch(origin+path)).status,400);
 const res=await fetch(origin+'/api/player-intelligence?uid=123456789'); assert.equal(res.status,200); assert.equal(res.headers.get('cache-control'),'no-store');
 assert.equal((await res.json()).profile.basicInfo.accountId,'123456789');
 const again=await (await fetch(origin+'/api/player-intelligence?uid=123456789')).json(); assert.equal(again.cached,true); assert.equal(calls,1);
 let last;for(let i=0;i<30;i++)last=await fetch(origin+'/api/player-intelligence?uid=123456789');assert.equal(last.status,429);assert.equal(last.headers.get('retry-after'),'60');
});


test('user-supplied sanitized live response preserves searched identity and separate guild captain', async () => {
 const uid = '2808126484';
 const data = await fetchIndianProfile(uid, {fetchImpl: async () => json(realFixture)});
 assert.equal(data.basicInfo.accountId, uid);
 assert.equal(data.basicInfo.region, 'IND');
 assert.equal(data.basicInfo.level, 66);
 assert.equal(data.basicInfo.liked, 62934);
 assert.equal(data.basicInfo.rank, 322);
 assert.equal(data.basicInfo.rankingPoints, 4040);
 assert.equal(data.basicInfo.csRank, 309);
 assert.equal(data.basicInfo.csRankingPoints, 30);
 assert.notEqual(data.captainBasicInfo.accountId, data.basicInfo.accountId);
 assert.equal(data.clanBasicInfo.memberNum, 26);
 assert.equal(data.petInfo.level, 7);
 assert.equal(data.profileInfo.clothes.length, 6);
 assert.equal(data.profileInfo.equipedSkills.length, 14);
 assert.equal(data.creditScoreInfo.creditScore, 100);
 assert.equal(data.diamondCostRes.diamondCost, 390);
 assert.equal(data.mediaInfo.avatarUrl, realFixture.mediaInfo.avatarUrl);
 assert.equal(data.mediaInfo.bannerUrl, realFixture.mediaInfo.bannerUrl);
 await rejectsCode(fetchIndianProfile('999999999', {fetchImpl: async () => json(realFixture)}), 'IDENTITY_MISMATCH');
});

test('image paths are restricted to the observed provider format and searched account', () => {
 const uid = '2808126484';
 assert.equal(playerMediaUrl(realFixture, uid, 'avatar').href, 'https://api2.nftoken.info' + realFixture.mediaInfo.avatarUrl);
 assert.equal(playerMediaUrl(realFixture, uid, 'banner').href, 'https://api2.nftoken.info' + realFixture.mediaInfo.bannerUrl);
 for (const value of [
  'https://evil.example/api/avatar/avatar_2808126484.webp?region=IND',
  '//evil.example/api/avatar/avatar_2808126484.webp?region=IND',
  '/api/avatar/avatar_123.webp?region=IND',
  '/api/avatar/avatar_2808126484.webp?region=SG',
  '/api/avatar/avatar_2808126484.webp?region=IND&url=https://evil.example',
  '/api/avatar/avatar_2808126484.webp?region=IND&region=IND',
  '/api/avatar/avatar_2808126484.svg?region=IND',
  '/api/avatar/../avatar/avatar_2808126484.webp?region=IND#x'
 ]) assert.throws(() => playerMediaUrl({mediaInfo:{avatarUrl:value}}, uid, 'avatar'), {code:'INVALID_MEDIA'});
 assert.throws(() => playerMediaUrl(realFixture, uid, 'other'), {code:'INVALID_MEDIA'});
});

test('image service validates WebP, coalesces, caches, and expires without stale fallback', async () => {
 const webp=Uint8Array.from([82,73,70,70,4,0,0,0,87,69,66,80]);
 let calls=0, now=1, fail=false;
 const image=createFreeFireImageService({clock:()=>now,ttlMs:100,fetchImpl:async(url,options)=>{
  calls++;assert.equal(url.hostname,'api2.nftoken.info');assert.equal(options.redirect,'error');
  await new Promise(r=>setTimeout(r,5));if(fail)throw Error('offline');return new Response(webp);
 }});
 const [one,two]=await Promise.all([image(realFixture,'2808126484','avatar'),image(realFixture,'2808126484','avatar')]);
 assert.deepEqual(one,two);assert.equal(calls,1);
 await image(realFixture,'2808126484','avatar');assert.equal(calls,1);
 now+=101;fail=true;await rejectsCode(image(realFixture,'2808126484','avatar'),PROVIDER_UNAVAILABLE);
 const bad=createFreeFireImageService({fetchImpl:async()=>new Response('<svg onload=alert(1)>')});
 await rejectsCode(bad(realFixture,'2808126484','banner'),'MALFORMED_RESPONSE');
 const large=createFreeFireImageService({fetchImpl:async()=>new Response(new Uint8Array(2*1024*1024+1))});
 await rejectsCode(large(realFixture,'2808126484','banner'),'MALFORMED_RESPONSE');
});

test('HTTP image proxy fetches only the stored provider path and uses server-side cache', async t => {
 const uid='2808126484', webp=Uint8Array.from([82,73,70,70,4,0,0,0,87,69,66,80]);
 let profiles=0,images=0;
 const {server,db}=createApp(':memory:', '', {intelligenceMaintenance:false, freeFireFetch:async(url)=>{
  if(url.pathname==='/player-info'){profiles++;return json(realFixture);}
  images++; assert.equal(url.href, 'https://api2.nftoken.info'+realFixture.mediaInfo.avatarUrl);return new Response(webp);
 }});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.close();db.close();});
 const base=`http://127.0.0.1:${server.address().port}`;
 const request=`${base}/api/player-intelligence-image?uid=${uid}&kind=avatar`;
 const response=await fetch(request);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/webp');assert.equal(response.headers.get('cache-control'),'no-store');
 assert.deepEqual(new Uint8Array(await response.arrayBuffer()),webp);
 assert.equal((await fetch(request)).status,200);assert.equal(profiles,1);assert.equal(images,1);
 assert.equal((await fetch(`${base}/api/player-intelligence-image?uid=${uid}&kind=../../evil`)).status,400);
});

// Observed provider error bodies from the Phase 1 audit (synthetic doubles only).
const observedErrors = [
 ['400 INVALID_INPUT', 400, {code:'INVALID_INPUT', error:'UID must contain 5 to 20 digits.'}, 'INVALID_UID'],
 ['400 missing UID', 400, {error:'Please provide UID.'}, 'UPSTREAM_REJECTED'],
 ['502 guest-auth 429', 502, {code:'UPSTREAM_HTTP_ERROR', error:'Guest authentication returned HTTP 429. Please try again later.'}, 'RATE_LIMITED'],
 ['502 MajorLogin 503', 502, {code:'UPSTREAM_HTTP_ERROR', error:'MajorLogin returned HTTP 503. Please try again later.'}, PROVIDER_UNAVAILABLE],
 ['503 LOOKUP_INCOMPLETE', 503, {code:'LOOKUP_INCOMPLETE', error:'Some login gateways are unavailable. Player lookup could not be completed; try again later or specify a region.'}, PROVIDER_UNAVAILABLE],
 ['200 provider error body', 200, {code:'LOOKUP_INCOMPLETE', error:'Some login gateways are unavailable.'}, PROVIDER_UNAVAILABLE]
];

test('classifies every observed provider error without ever emitting PLAYER_NOT_FOUND', async () => {
 assert.equal(classifyProviderError(json(fixture), fixture), null);
 for (const [name, status, body, code] of observedErrors) {
  const response = json(body, status);
  const classified = classifyProviderError(response, body);
  assert.ok(classified instanceof Error, name);
  assert.equal(classified.code, code, name);
  assert.notEqual(classified.code, PLAYER_NOT_FOUND, name);
  await rejectsCode(fetchIndianProfile('2808126484', {fetchImpl: async () => response}), code, name);
 }
 // A non-JSON gateway outage must be an upstream outage, not MALFORMED_RESPONSE.
 const gateway = new Response('<html>503 Service Unavailable</html>', {status: 503, headers: {'content-type': 'text/html'}});
 await rejectsCode(fetchIndianProfile('2808126484', {fetchImpl: async () => gateway}), PROVIDER_UNAVAILABLE);
});

test('provider-adapter seam preserves default behavior and allows injection', async () => {
 assert.equal(defaultProvider.id, 'api2-nftoken-player-info');
 let seen = 0;
 const adapter = {
  id: 'synthetic-test-adapter',
  async request(uid, {signal}) { seen++; assert.ok(signal); return {response: json(fixture), body: fixture}; },
  classify: classifyProviderError,
  normalize: normalizeIndianProfile
 };
 const data = await fetchIndianProfile('123456789', {provider: adapter, fetchImpl: async () => {throw new Error('must not be called');}});
 assert.equal(data.basicInfo.nickname, 'Test player'); assert.equal(seen, 1);
 const lookup = createFreeFireService({provider: adapter, fetchImpl: async () => {throw new Error('must not be called');}});
 assert.equal((await lookup('123456789')).profile.basicInfo.accountId, '123456789');
 assert.equal(seen, 2);
});

test('maintenance configuration defaults safely and is injectable through createApp', async t => {
 assert.equal(parseMaintenanceFlag(undefined), true);
 assert.equal(parseMaintenanceFlag(''), true);
 assert.equal(parseMaintenanceFlag('garbage'), true);
 assert.equal(parseMaintenanceFlag('true'), true);
 for (const off of [false, '0', 'false', 'FALSE', 'no', 'off']) assert.equal(parseMaintenanceFlag(off), false);
 for (const option of [{intelligenceMaintenance:true}, {intelligenceMaintenance:parseMaintenanceFlag(undefined)}]) {
  const {server,db}=createApp(':memory:', '', option);
  server.listen(0,'127.0.0.1'); await once(server,'listening'); t.after(()=>{server.close();db.close();});
  const base=`http://127.0.0.1:${server.address().port}`;
  const page=await fetch(base+'/intelligence'); assert.equal(page.status,200); assert.match(await page.text(),/Under/);
  const api=await fetch(base+'/api/player-intelligence?uid=123456789');assert.equal(api.status,503);
  assert.equal((await api.json()).error,'Player Intelligence is under maintenance. Please check back soon.');
 }
 // Embedded createApp defaults to the injectable open state for route/browser tests;
 // production entry points (server.mjs CLI and Vercel handler) default to ON.
 const embedded=createApp(':memory:', '');
 embedded.server.listen(0,'127.0.0.1'); await once(embedded.server,'listening'); t.after(()=>{embedded.server.close();embedded.db.close();});
 const embedPage=await fetch(`http://127.0.0.1:${embedded.server.address().port}/intelligence`);
 assert.match(await embedPage.text(),/INITIALIZE SCAN/);
});

test('rate-limited and outage responses map to safe HTTP statuses with Retry-After', async t => {
 let body = observedErrors[2][2], status = observedErrors[2][1];
 const {server,db}=createApp(':memory:', '', {intelligenceMaintenance:false, freeFireFetch: async () => json(body, status)});
 server.listen(0,'127.0.0.1'); await once(server,'listening'); t.after(()=>{server.close();db.close();});
 const base=`http://127.0.0.1:${server.address().port}`;
 const probe=async uid=>fetch(base+'/api/player-intelligence?uid='+uid);
 const limited=await probe('2808126484'); assert.equal(limited.status,429); assert.equal(limited.headers.get('retry-after'),'60');
 assert.match((await limited.json()).error,/busy/i);
 const badUid=await probe('1234'); assert.equal(badUid.status,400); assert.match((await badUid.json()).error,/5 to 20 digits/);
 status=503; body=observedErrors[4][2];
 const outage=await probe('2808126484'); assert.equal(outage.status,503); assert.equal(outage.headers.get('retry-after'),null);
 const outageBody=await outage.json(); assert.match(outageBody.error,/unavailable/i);
 assert.doesNotMatch(outageBody.error,/invalid|not found|unknown player|check the uid/i);
});
