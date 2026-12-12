import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {fetchIndianProfile, validateFreeFireUid, createFreeFireService, createFreeFireImageService, playerMediaUrl} from '../lib/freefire-api.mjs';
import {createApp} from '../server.mjs';

// Synthetic test data based ONLY on the fields named in the user's summary.
// It is not a live response and is never served except by test doubles.
const realFixture = JSON.parse(readFileSync(new URL('./fixtures/freefire-profile.sanitized.json', import.meta.url), 'utf8'));
const fixture = {basicInfo: {accountId: '123456789', nickname: 'Test player', region: 'IND'}, clanBasicInfo: {}, captainBasicInfo: {}, petInfo: {}};
const json = (value, status = 200) => new Response(JSON.stringify(value), {status, headers: {'content-type': 'application/json'}});
const rejectsCode = async (promise, code) => assert.rejects(promise, err => err.code === code);

test('validates UIDs without coercion or precision loss', () => {
 assert.equal(validateFreeFireUid('12345678901234567890'), '12345678901234567890');
 for (const uid of ['', ' 123', '12a', '1.2', '123456789012345678901', 123, null]) assert.throws(() => validateFreeFireUid(uid), {code: 'INVALID_UID'});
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
 await rejectsCode(fetchIndianProfile('1', {fetchImpl: async () => json(fixture)}), 'IDENTITY_MISMATCH');
 await rejectsCode(fetchIndianProfile('123456789', {fetchImpl: async () => json({basicInfo: {...fixture.basicInfo, region:'SG'}})}), 'REGION_MISMATCH');
 await rejectsCode(fetchIndianProfile('123456789', {fetchImpl: async () => json({basicInfo: {...fixture.basicInfo, accountId:9007199254740992}})}), 'MALFORMED_RESPONSE');
});

test('rejects provider errors without claiming an unknown player', async () => {
 for (const [status, code] of [[400, 'UPSTREAM_REJECTED'], [429, 'RATE_LIMITED'], [404, 'UPSTREAM_UNAVAILABLE'], [500, 'UPSTREAM_UNAVAILABLE'], [503, 'UPSTREAM_UNAVAILABLE']])
  await rejectsCode(fetchIndianProfile('1', {fetchImpl: async () => json({error: 'failure'}, status)}), code);
 await rejectsCode(fetchIndianProfile('1', {fetchImpl: async () => {throw new TypeError('network failure');}}), 'UPSTREAM_UNAVAILABLE');
});

test('transport failures are logged without exposing the UID or exception text', async () => {
 const saved=console.error, logs=[];
 console.error=(...args)=>logs.push(args.join(' '));
 try {
  const cause=new TypeError('private exception text', {cause:{code:'ECONNRESET'}});
  await assert.rejects(fetchIndianProfile('2808126484', {fetchImpl:async()=>{throw cause;}}), err=>err.code==='UPSTREAM_UNAVAILABLE' && /could not be reached from this server/.test(err.message));
 } finally {console.error=saved;}
 assert.deepEqual(logs,['Player intelligence upstream connection failed (ECONNRESET).']);
 assert.doesNotMatch(logs[0],/2808126484|private exception text/);
});

test('rejects malformed, incomplete and oversized responses', async () => {
 const responses = [new Response('{not json'), json({error: 'failure'}), json({basicInfo: {}}), new Response('x'.repeat(256 * 1024 + 1))];
 for (const response of responses) await rejectsCode(fetchIndianProfile('1', {fetchImpl: async () => response}), 'MALFORMED_RESPONSE');
});

test('aborts a request that exceeds the deadline', async () => {
 await rejectsCode(fetchIndianProfile('1', {timeoutMs: 15, fetchImpl: (_url, {signal}) => new Promise((_resolve, reject) => {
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
 now+=101; fail=true; await rejectsCode(lookup('123456789'),'UPSTREAM_UNAVAILABLE'); assert.equal(calls,2);
 fail=false; await lookup('123456789'); assert.equal(calls,3);
});

test('HTTP endpoint serves page, rejects bad UIDs, caches valid data and throttles', async t => {
 let calls=0;
 const {server,db}=createApp(':memory:', '', {showExamples:false,freeFireFetch:async()=>{calls++;return json(fixture);}});
 server.listen(0,'127.0.0.1'); await once(server,'listening'); t.after(()=>{server.close();db.close();});
 const origin=`http://127.0.0.1:${server.address().port}`;
 const page=await fetch(origin+'/intelligence'); assert.equal(page.status,200); assert.match(await page.text(),/INITIALIZE SCAN/);
 for(const path of ['/api/player-intelligence','/api/player-intelligence?uid=abc','/api/player-intelligence?uid=1&uid=2']) assert.equal((await fetch(origin+path)).status,400);
 const res=await fetch(origin+'/api/player-intelligence?uid=123456789'); assert.equal(res.status,200); assert.equal(res.headers.get('cache-control'),'no-store');
 assert.equal((await res.json()).profile.basicInfo.accountId,'123456789');
 const again=await (await fetch(origin+'/api/player-intelligence?uid=123456789')).json(); assert.equal(again.cached,true); assert.equal(calls,1);
 let last;for(let i=0;i<30;i++)last=await fetch(origin+'/api/player-intelligence?uid=123456789');assert.equal(last.status,429);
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
 await rejectsCode(fetchIndianProfile('1', {fetchImpl: async () => json(realFixture)}), 'IDENTITY_MISMATCH');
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
 now+=101;fail=true;await rejectsCode(image(realFixture,'2808126484','avatar'),'UPSTREAM_UNAVAILABLE');
 const bad=createFreeFireImageService({fetchImpl:async()=>new Response('<svg onload=alert(1)>')});
 await rejectsCode(bad(realFixture,'2808126484','banner'),'MALFORMED_RESPONSE');
 const large=createFreeFireImageService({fetchImpl:async()=>new Response(new Uint8Array(2*1024*1024+1))});
 await rejectsCode(large(realFixture,'2808126484','banner'),'MALFORMED_RESPONSE');
});

test('HTTP image proxy fetches only the stored provider path and uses server-side cache', async t => {
 const uid='2808126484', webp=Uint8Array.from([82,73,70,70,4,0,0,0,87,69,66,80]);
 let profiles=0,images=0;
 const {server,db}=createApp(':memory:', '', {showExamples:false,freeFireFetch:async(url)=>{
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
