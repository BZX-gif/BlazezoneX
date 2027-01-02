import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {createApp} from '../server.mjs';
import {
 fetchProfile, fetchStats, createService, normalizeProfile, normalizeMatchStats, fetchMatchStats, describeShape, probeProfileShape, apiKeyFromEnv, validateUid, validateRegion, SIAMBHAU_PROFILE_MAPPING,
 validateStatsOptions, httpStatusFor, EMPTY_MAPPING, SiambhauApiError,
 PROVIDER_UNAVAILABLE, RATE_LIMITED, INVALID_UID, TIMEOUT, MALFORMED_RESPONSE, INVALID_REGION, INVALID_PARAM,
 MISSING_API_KEY, PROVIDER_AUTH_FAILED, PROVIDER_BLOCKED, ENDPOINT_NOT_FOUND, IDENTITY_MISMATCH, REGION_MISMATCH,
 SCHEMA_UNVERIFIED, PLAYER_NOT_FOUND
} from '../lib/siambhau-api.mjs';

// A clearly fake key. No real credential exists in this repository or its tests.
const FAKE_KEY = 'test-key-not-a-real-credential';
const ENV = {SIAMBHAU_API_KEY: FAKE_KEY};
const UID = '2808126484';

// Mapping used ONLY by tests, to prove the verification mechanism works. The
// adapter ships with EMPTY_MAPPING, so production code cannot normalize an
// unverified payload shape.
const MAPPING = Object.freeze({
 verified: true,
 identity: 'basicInfo.accountId',
 region: 'basicInfo.region',
 sections: Object.freeze([
  {from: 'basicInfo', to: 'basicInfo'},
  {from: 'clanBasicInfo', to: 'clanBasicInfo'},
  {from: 'petInfo', to: 'petInfo'},
  {from: 'creditScoreInfo', to: 'creditScoreInfo'},
  {from: 'mediaInfo', to: 'mediaInfo'}
 ])
});

const profileBody = {
 basicInfo: {
  accountId: UID, nickname: 'Synthetic player', region: 'IND', level: 66, exp: 2029703, liked: 62934,
  rank: 322, maxRank: 322, rankingPoints: 4040, csRank: 309, csMaxRank: 309, csRankingPoints: 30, seasonId: 54
 },
 clanBasicInfo: {clanId: '123456', clanName: 'Synthetic guild', clanLevel: 2, memberNum: 26, capacity: 40},
 petInfo: {id: 1300000120, level: 7, exp: 6057, selectedSkillId: 1315000010},
 creditScoreInfo: {creditScore: 100, rewardState: 'REWARD_STATE_UNCLAIMED'},
 mediaInfo: {avatarUrl: `/api/avatar/avatar_${UID}.webp?region=IND`, bannerUrl: `/api/banner/banner_${UID}.webp?region=IND`}
};

const json = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), {status, headers: {'content-type': 'application/json', ...headers}});
const rejectsCode = (promise, code) => assert.rejects(promise, err => err instanceof SiambhauApiError && err.code === code);

// Records the request so tests can prove the key is transmitted server-side only.
function okFetch(body = profileBody) {
 const calls = [];
 const impl = async (url, options) => { calls.push({url, options}); return json(body); };
 impl.calls = calls;
 return impl;
}

test('fetches a profile server-side with the environment key and no secrets in the result', async () => {
 const fetchImpl = okFetch();
 const result = await fetchProfile(UID, {fetchImpl, env: ENV, mapping: MAPPING});
 const {url, options} = fetchImpl.calls[0];
 assert.equal(url.origin, 'https://freefireapi.cv');
 assert.equal(url.pathname, '/freefireinfo/bhau');
 assert.equal(url.searchParams.get('uid'), UID);
 assert.equal(url.searchParams.get('region'), 'IND');
 assert.equal(url.searchParams.get('key'), FAKE_KEY, 'the key is sent to the provider from the server');
 assert.equal(options.method, 'GET');
 assert.equal(options.redirect, 'error', 'a redirect could replay the key to another origin');
 assert.ok(options.signal, 'every request is abortable');
 assert.equal(result.provider, 'siambhau');
 assert.equal(result.verified, true);
 assert.equal(result.profile.basicInfo.accountId, UID);
 assert.equal(result.profile.basicInfo.nickname, 'Synthetic player');
 assert.equal(result.profile.basicInfo.level, 66);
 assert.equal(result.profile.basicInfo.exp, 2029703);
 assert.equal(result.profile.basicInfo.liked, 62934);
 assert.equal(result.profile.basicInfo.rank, 322);
 assert.equal(result.profile.basicInfo.csRank, 309);
 assert.equal(result.profile.clanBasicInfo.clanName, 'Synthetic guild');
 assert.equal(result.profile.petInfo.level, 7);
 assert.equal(result.profile.creditScoreInfo.creditScore, 100);
 // Nothing about the credential may appear in the value handed back to callers.
 const serialized = JSON.stringify(result);
 assert.doesNotMatch(serialized, new RegExp(FAKE_KEY));
 assert.doesNotMatch(serialized, /freefireapi\.cv/, 'the provider URL must not be returned');
 assert.equal(JSON.stringify(result).includes('"key"'), false);
});

test('rejects invalid UIDs before any network call or key lookup', async () => {
 const fetchImpl = okFetch();
 for (const uid of ['', '1', '1234', ' 12345', '12a45', '1.2', '123456789012345678901', 12345, null, undefined])
  await rejectsCode(fetchProfile(uid, {fetchImpl, env: ENV, mapping: MAPPING}), INVALID_UID);
 assert.equal(fetchImpl.calls.length, 0);
 for (const uid of ['', 'x', 42]) assert.throws(() => validateUid(uid), {code: INVALID_UID});
 assert.equal(validateUid('12345'), '12345');
 assert.equal(validateUid('12345678901234567890'), '12345678901234567890');
});

test('reports a missing API key without a network call and without leaking anything', async () => {
 const fetchImpl = okFetch();
 for (const env of [{}, {SIAMBHAU_API_KEY: ''}, {SIAMBHAU_API_KEY: '   '}, {SIAMBHAU_API_KEY: 12345}, undefined])
  await rejectsCode(fetchProfile(UID, {fetchImpl, env, mapping: MAPPING}), MISSING_API_KEY);
 assert.equal(fetchImpl.calls.length, 0);
 assert.throws(() => apiKeyFromEnv({SIAMBHAU_API_KEY: 'a'.repeat(600)}), {code: MISSING_API_KEY});
 assert.throws(() => apiKeyFromEnv({SIAMBHAU_API_KEY: 'bad key with spaces'}), {code: MISSING_API_KEY});
 assert.equal(apiKeyFromEnv({SIAMBHAU_API_KEY: `  ${FAKE_KEY}  `}), FAKE_KEY, 'surrounding whitespace is trimmed');
 await assert.rejects(fetchProfile(UID, {fetchImpl, env: {}, mapping: MAPPING}), err => {
  assert.equal(err.code, MISSING_API_KEY);
  assert.equal(err.message, 'Player Intelligence is not configured on this server.');
  assert.doesNotMatch(err.message, /key|env|SIAMBHAU/i);
  return true;
 });
});

test('rejects unsupported and malformed regions', async () => {
 const fetchImpl = okFetch();
 for (const region of ['ZZZZZ', 'I', '', 'IND1', 42, null]) await rejectsCode(fetchProfile(UID, {fetchImpl, env: ENV, mapping: MAPPING, region}), INVALID_REGION);
 for (const region of ['BD', 'SG', 'US']) await rejectsCode(fetchProfile(UID, {fetchImpl, env: ENV, mapping: MAPPING, region}), REGION_MISMATCH);
 assert.equal(fetchImpl.calls.length, 0, 'invalid regions never reach the provider');
 assert.equal(validateRegion('ind'), 'IND');
 assert.throws(() => validateRegion('BR'), {code: REGION_MISMATCH});
});

test('maps provider authentication and edge-block failures without exposing the key', async () => {
 const cases = [
  [401, PROVIDER_AUTH_FAILED, 'rejected this server'],
  [403, PROVIDER_AUTH_FAILED, 'rejected this server'],
  [404, ENDPOINT_NOT_FOUND, 'endpoint is unavailable']
 ];
 for (const [status, code, message] of cases) {
  await assert.rejects(fetchProfile(UID, {fetchImpl: async () => json({error: 'nope'}, status), env: ENV, mapping: MAPPING}), err => {
   assert.equal(err.code, code);
   assert.match(err.message, new RegExp(message));
   assert.doesNotMatch(err.message, /key|url|http|freefireapi/i);
   assert.equal(err.message.includes(FAKE_KEY), false);
   return true;
  });
 }
 // A Cloudflare interstitial is an edge block, not a malformed API response.
 const challenge = new Response('<!doctype html><title>Just a moment...</title><p>Enable JavaScript and cookies</p>',
  {status: 403, headers: {'content-type': 'text/html', 'cf-mitigated': 'challenge'}});
 await rejectsCode(fetchProfile(UID, {fetchImpl: async () => challenge, env: ENV, mapping: MAPPING}), PROVIDER_BLOCKED);
});

test('honours provider rate limiting and its Retry-After header', async () => {
 for (const [headers, expected] of [[{'retry-after': '42'}, 42], [{}, null], [{'retry-after': 'not-a-date'}, null]]) {
  await assert.rejects(
   fetchProfile(UID, {fetchImpl: async () => json({error: 'slow down'}, 429, headers), env: ENV, mapping: MAPPING}),
   err => { assert.equal(err.code, RATE_LIMITED); assert.equal(err.retryAfter, expected); assert.equal(httpStatusFor(err), 429); return true; }
  );
 }
 const service = createService({fetchImpl: async () => json({error: 'slow down'}, 429), env: ENV, mapping: MAPPING});
 await rejectsCode(service(UID), RATE_LIMITED);
});

test('aborts a request that exceeds the deadline', async () => {
 await rejectsCode(fetchProfile(UID, {
  env: ENV, mapping: MAPPING, timeoutMs: 15,
  fetchImpl: (_url, {signal}) => new Promise((_resolve, reject) => {
   signal.addEventListener('abort', () => reject(signal.reason), {once: true});
   setTimeout(() => {}, 30);
  })
 }), TIMEOUT);
});

test('rejects malformed, empty, oversized and non-JSON bodies', async () => {
 const responses = [
  new Response('{not json', {status: 200, headers: {'content-type': 'application/json'}}),
  new Response('', {status: 200, headers: {'content-type': 'application/json'}}),
  new Response('null', {status: 200, headers: {'content-type': 'application/json'}}),
  new Response('[]', {status: 200, headers: {'content-type': 'application/json'}}),
  new Response('x'.repeat(256 * 1024 + 1), {status: 200}),
  new Response(new Uint8Array([0xff, 0xfe, 0xfd]), {status: 200})
 ];
 for (const response of responses)
  await rejectsCode(fetchProfile(UID, {fetchImpl: async () => response, env: ENV, mapping: MAPPING}), MALFORMED_RESPONSE);
});

test('tolerates missing optional profile sections and drops private fields', async () => {
 const partial = {
  basicInfo: {accountId: UID, nickname: 'Minimal player', region: 'IND', token: 'private', sessionToken: 'private'},
  mediaInfo: null, // absent media must not fail the lookup
  petInfo: {},
  profileInfo: {equipped: [1, 2], password: 'private', note: 'see https://x.example/?token=abc'}
 };
 const result = await fetchProfile(UID, {fetchImpl: async () => json(partial), env: ENV, mapping: MAPPING});
 assert.equal(result.profile.basicInfo.nickname, 'Minimal player');
 assert.equal(result.profile.basicInfo.token, undefined);
 assert.equal(result.profile.basicInfo.sessionToken, undefined);
 assert.equal(result.profile.petInfo, undefined, 'an empty section is not returned');
 assert.equal(result.profile.clanBasicInfo, undefined, 'absent sections are simply skipped');
 assert.equal(result.profile.creditScoreInfo, undefined);
 assert.equal(result.profile.mediaInfo, undefined);
 // Sections outside the mapping are never forwarded, even when present.
 assert.equal(result.profile.profileInfo, undefined);
});

test('rejects a response whose account id does not match the requested UID', async () => {
 const other = {basicInfo: {...profileBody.basicInfo, accountId: '999999999'}};
 await rejectsCode(fetchProfile(UID, {fetchImpl: async () => json(other), env: ENV, mapping: MAPPING}), IDENTITY_MISMATCH);
 // Numeric ids compare as strings, so no precision loss or coercion surprises.
 const numeric = {basicInfo: {...profileBody.basicInfo, accountId: Number(UID)}};
 const result = await fetchProfile(UID, {fetchImpl: async () => json(numeric), env: ENV, mapping: MAPPING});
 assert.equal(result.profile.basicInfo.accountId, Number(UID));
 // A different region on the same account is a region mismatch, not a lookup failure.
 const foreign = {basicInfo: {...profileBody.basicInfo, region: 'SG'}};
 await rejectsCode(fetchProfile(UID, {fetchImpl: async () => json(foreign), env: ENV, mapping: MAPPING}), REGION_MISMATCH);
 // A payload with no identity field at all cannot be trusted.
 const anonymous = {data: {nickname: 'x'}};
 await rejectsCode(fetchProfile(UID, {fetchImpl: async () => json(anonymous), env: ENV, mapping: MAPPING}), MALFORMED_RESPONSE);
});

test('maps provider outages to PROVIDER_UNAVAILABLE and never to PLAYER_NOT_FOUND', async () => {
 for (const status of [500, 502, 503, 504, 418]) {
  await assert.rejects(fetchProfile(UID, {fetchImpl: async () => json({error: 'upstream'}, status), env: ENV, mapping: MAPPING}), err => {
   assert.equal(err.code, PROVIDER_UNAVAILABLE);
   assert.equal(httpStatusFor(err), 503);
   assert.notEqual(err.code, PLAYER_NOT_FOUND);
   assert.doesNotMatch(err.message, /not found|unknown|check the uid|invalid/i);
   return true;
  });
 }
 // A 200 body carrying a provider error envelope is an outage, not a profile.
 for (const body of [{error: 'invalid key'}, {success: false, message: 'failed'}, {status: 'error'}])
  await rejectsCode(fetchProfile(UID, {fetchImpl: async () => json(body), env: ENV, mapping: MAPPING}), PROVIDER_UNAVAILABLE);
 assert.equal(PLAYER_NOT_FOUND, 'PLAYER_NOT_FOUND', 'the code stays reserved');
 assert.equal(httpStatusFor(new SiambhauApiError(PLAYER_NOT_FOUND, 'x')), 503, 'even a reserved code cannot surface as 404');
});

test('network failures are logged without the UID, URL, key or exception text', async () => {
 const saved = console.error, logs = [];
 console.error = (...args) => logs.push(args.join(' '));
 try {
  const cause = new TypeError(`private exception text ${FAKE_KEY}`, {cause: {code: 'ECONNRESET'}});
  await assert.rejects(fetchProfile(UID, {fetchImpl: async () => { throw cause; }, env: ENV, mapping: MAPPING}),
   err => err.code === PROVIDER_UNAVAILABLE && /could not be reached|unavailable/i.test(err.message));
 } finally { console.error = saved; }
 assert.deepEqual(logs, ['Siambhau upstream request failed (ECONNRESET).']);
 assert.doesNotMatch(logs[0], new RegExp(`${UID}|${FAKE_KEY}|freefireapi`));
 // An arbitrary exception without a safe code still logs a bounded placeholder.
 console.error = (...args) => logs.push(args.join(' '));
 try {
  await assert.rejects(fetchProfile(UID, {fetchImpl: async () => { throw new Error(`boom ${FAKE_KEY}`); }, env: ENV, mapping: MAPPING}),
   {code: PROVIDER_UNAVAILABLE});
 } finally { console.error = saved; }
 assert.equal(logs[1], 'Siambhau upstream request failed (UNKNOWN).');
 assert.equal(logs[1].includes(FAKE_KEY), false);
});

test('normalization fails closed until a live response shape is verified', async () => {
 // Shipping default: no mapping, so no claim about undocumented fields.
 await rejectsCode(fetchProfile(UID, {fetchImpl: async () => json(profileBody), env: ENV}), SCHEMA_UNVERIFIED);
 assert.equal(httpStatusFor(new SiambhauApiError(SCHEMA_UNVERIFIED, 'x')), 503);
 assert.throws(() => normalizeProfile(profileBody, UID, 'IND'), {code: SCHEMA_UNVERIFIED});
 assert.throws(() => normalizeProfile(profileBody, UID, 'IND', {verified: false, identity: 'basicInfo.accountId'}), {code: SCHEMA_UNVERIFIED});
 assert.deepEqual(EMPTY_MAPPING, {verified: false, identity: '', region: '', sections: []});
 assert.equal(Object.isFrozen(EMPTY_MAPPING), true);
});

test('stats transport validates only the provider-documented parameters', async () => {
 const calls = [];
 const fetchImpl = async (url, options) => { calls.push({url, options}); return json({br: {points: 4040}, cs: {points: 30}}); };
 const br = await fetchStats(UID, {fetchImpl, env: ENV, gamemode: 'br', matchmode: 'RANKED'});
 assert.equal(calls[0].url.pathname, '/freefireinfo/stats');
 assert.equal(calls[0].url.searchParams.get('gamemode'), 'br');
 assert.equal(calls[0].url.searchParams.get('matchmode'), 'RANKED');
 assert.equal(calls[0].url.searchParams.get('uid'), UID);
 assert.equal(calls[0].url.searchParams.get('region'), 'IND');
 assert.equal(calls[0].url.searchParams.get('key'), FAKE_KEY);
 assert.equal(br.provider, 'siambhau');
 assert.equal(br.stats.br.points, 4040);
 assert.ok(br.shape.br, 'a redacted shape report is returned for review');
 // The default stats call sends no gamemode/matchmode at all.
 const plain = await fetchStats(UID, {fetchImpl, env: ENV});
 assert.equal(calls[1].url.searchParams.has('gamemode'), false);
 assert.equal(calls[1].url.searchParams.has('matchmode'), false);
 assert.ok(plain.stats);
 // Undocumented values are refused locally instead of being forwarded.
 for (const options of [{gamemode: 'BR'}, {gamemode: 'cs2'}, {matchmode: 'CASUAL'}, {matchmode: 'ranked'}])
  await rejectsCode(fetchStats(UID, {fetchImpl, env: ENV, ...options}), INVALID_PARAM);
 assert.equal(calls.length, 2, 'refused parameters never reach the provider');
 assert.deepEqual(validateStatsOptions({gamemode: 'cs', matchmode: 'RANKED'}), {gamemode: 'cs', matchmode: 'RANKED'});
 await rejectsCode(fetchStats(UID, {fetchImpl, env: ENV, gamemode: 'br', matchmode: 'RANKED', region: 'BD'}), REGION_MISMATCH);
 await rejectsCode(fetchStats('1234', {fetchImpl, env: ENV}), INVALID_UID);
});

test('the capture probe reports shape without enforcing an unverified mapping', async () => {
 const {shape, raw} = await probeProfileShape(UID, {fetchImpl: async () => json(profileBody), env: ENV});
 assert.equal(shape.basicInfo.accountId, 'string');
 assert.equal(shape.clanBasicInfo.clanName, 'string');
 assert.deepEqual(JSON.parse(JSON.stringify(shape.petInfo)), {id: 'number', level: 'number', exp: 'number', selectedSkillId: 'number'});
 assert.equal(raw.basicInfo.accountId, UID, 'the raw capture stays server-side for mapping review');
 await rejectsCode(probeProfileShape(UID, {fetchImpl: async () => json({error: 'invalid key'}), env: ENV}), PROVIDER_UNAVAILABLE);
 await rejectsCode(probeProfileShape(UID, {fetchImpl: async () => json(profileBody), env: {}}), MISSING_API_KEY);
 await rejectsCode(probeProfileShape('1234', {fetchImpl: async () => json(profileBody), env: ENV}), INVALID_UID);
});

test('describeShape reports structure only and redacts credential-like keys', () => {
 const shape = describeShape({basicInfo: {accountId: UID, nickname: 'x', token: 'secret', nested: {level: 3}}, list: [1, 2, 3], empty: [], nil: null});
 assert.equal(shape.basicInfo.accountId, 'string');
 assert.equal(shape.basicInfo.nickname, 'string');
 assert.equal(shape.basicInfo.token, '<redacted-key>');
 assert.equal(shape.basicInfo.nested.level, 'number');
 assert.deepEqual(shape.list, ['number']);
 assert.deepEqual(shape.empty, []);
 assert.equal(shape.nil, 'null');
 const serialized = JSON.stringify(shape);
 assert.doesNotMatch(serialized, new RegExp(UID));
 assert.equal(serialized.includes('secret'), false, 'values are never included');
});

test('service coalesces concurrent lookups, caches briefly and never serves stale data', async () => {
 let calls = 0, now = 1000, fail = false;
 const service = createService({
  env: ENV, mapping: MAPPING, clock: () => now, ttlMs: 100, includeStats: false,
  fetchImpl: async () => { calls++; await new Promise(r => setTimeout(r, 5)); if (fail) throw new Error('offline'); return json(profileBody); }
 });
 const [a, b] = await Promise.all([service(UID), service(UID)]);
 assert.equal(calls, 1, 'concurrent identical lookups share one provider request');
 assert.equal(a.profile.basicInfo.accountId, UID);
 assert.equal(a.cached, false);
 assert.equal((await service(UID)).cached, true);
 assert.equal(calls, 1, 'a warm cache avoids a second provider request');
 now += 101; fail = true;
 await rejectsCode(service(UID), PROVIDER_UNAVAILABLE);
 assert.equal(calls, 2, 'expired entries are refetched, never served stale on failure');
 fail = false;
 await service(UID);
 assert.equal(calls, 3);
 await rejectsCode(service('1234'), INVALID_UID);
});

test('integration is additive: the existing provider and the browser stay untouched', () => {
 // The existing provider module must never learn about the second provider.
 const existing = readFileSync(new URL('../lib/freefire-api.mjs', import.meta.url), 'utf8');
 assert.equal(existing.includes('siambhau-api'), false);
 assert.doesNotMatch(existing, /freefireapi\.cv/);
 // No browser-side file may call the provider or hold a key: the request is
 // server-side only and the key never leaves process.env.
 const client = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
 assert.doesNotMatch(client, /siambhau|freefireapi\.cv|SIAMBHAU_API_KEY/i);
 const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
 // Wiring must stay opt-in and must keep the maintenance default ON.
 assert.match(server, /siambhauEnabled=false/);
 assert.match(server, /parseMaintenanceFlag\(undefined\), true|if \(value === undefined \|\| value === null\) return true/);
 assert.match(server, /intelligenceMaintenance:parseMaintenanceFlag\(process\.env\.PLAYER_INTELLIGENCE_MAINTENANCE\)/);
 // The provider selection falls back to the existing service when the flag is off.
 assert.match(server, /SIAMBHAU_ENABLED\?\(uid=>lookupSiambhau\(uid\)\):\(uid=>lookupFreeFire\(uid\)\)/);
 // No credential may be assigned inline anywhere in the server: the value is
 // read from the environment only, never from a literal.
 assert.doesNotMatch(server, /SIAMBHAU_API_KEY\s*[:=]\s*['"`][^'"`]+['"`]/);
 assert.doesNotMatch(server, /process\.env\.SIAMBHAU_API_KEY\s*\|\|/);
});

// Shape observed live on 2027-01-02 from the Vercel production runtime; values
// in the fixture are synthetic. This pins the mapping that the app now uses.
const liveShapeFixture = JSON.parse(readFileSync(new URL('./fixtures/siambhau-profile.sanitized.json', import.meta.url), 'utf8'));

test('the shipped mapping matches the verified live payload and excludes the watermark', async () => {
 assert.equal(SIAMBHAU_PROFILE_MAPPING.verified, true);
 assert.equal(SIAMBHAU_PROFILE_MAPPING.identity, 'basicInfo.accountId');
 assert.equal(SIAMBHAU_PROFILE_MAPPING.region, 'basicInfo.region');
 assert.deepEqual(SIAMBHAU_PROFILE_MAPPING.sections.map(s => s.from),
  ['basicInfo', 'profileInfo', 'clanBasicInfo', 'petInfo', 'socialInfo', 'diamondCostRes', 'creditScoreInfo']);
 const uid = liveShapeFixture.basicInfo.accountId;
 const result = await fetchProfile(uid, {fetchImpl: async () => json(liveShapeFixture), env: ENV, mapping: SIAMBHAU_PROFILE_MAPPING});
 // Every field Phase 2 asked to verify is present and unchanged.
 assert.equal(result.profile.basicInfo.accountId, uid);
 assert.equal(result.profile.basicInfo.region, 'IND');
 assert.equal(result.profile.basicInfo.nickname, 'Synthetic player');
 assert.equal(result.profile.basicInfo.level, 66);
 assert.equal(result.profile.basicInfo.exp, 2032276);
 assert.equal(result.profile.basicInfo.liked, 62935);
 assert.equal(result.profile.basicInfo.rank, 301);
 assert.equal(result.profile.basicInfo.rankingPoints, 1000);
 assert.equal(result.profile.basicInfo.csRank, 309);
 assert.equal(result.profile.basicInfo.csRankingPoints, 30);
 assert.equal(result.profile.clanBasicInfo.memberNum, 23);
 assert.equal(result.profile.clanBasicInfo.capacity, 40);
 assert.equal(result.profile.petInfo.level, 7);
 assert.equal(result.profile.profileInfo.equipedSkills.length, 14);
 assert.equal(result.profile.creditScoreInfo.creditScore, 100);
 assert.equal(result.profile.diamondCostRes.diamondCost, 390);
 // The provider's own branding section is never forwarded as player data.
 assert.equal(result.profile.Owner, undefined);
 // The payload has no avatar/banner URL, so the UI must not claim one.
 assert.equal(result.profile.mediaInfo, undefined);
 assert.equal(result.verified, true);
 // A profile from another account is still refused with the real mapping.
 const other = {...liveShapeFixture, basicInfo: {...liveShapeFixture.basicInfo, accountId: '999999999'}};
 await rejectsCode(fetchProfile(uid, {fetchImpl: async () => json(other), env: ENV, mapping: SIAMBHAU_PROFILE_MAPPING}), IDENTITY_MISMATCH);
});

test('the wired app serves a verified profile end to end without leaking the key', async t => {
 const uid = liveShapeFixture.basicInfo.accountId;
 const {server, db} = createApp(':memory:', '', {
  intelligenceMaintenance: false,
  siambhauEnabled: true,
  siambhauMapping: SIAMBHAU_PROFILE_MAPPING,
  freeFireFetch: async (url, options) => {
   // The key travels server-side only; the browser request never carries it.
   assert.equal(url.searchParams.get('key'), FAKE_KEY);
   assert.equal(options.redirect, 'error');
   if (url.pathname === '/freefireinfo/stats') {
    // Blocks for the requested UID are served; one foreign block proves the
    // identity guard also holds on the HTTP path.
    const requested = url.searchParams.get('uid');
    return json({success: true, stats: {
     solostats: {accountid: requested, gamesplayed: 120, wins: 18, kills: 305, detailedstats: {deaths: 96, headshotkills: 77}},
     csstats: {accountid: '999999999', gamesplayed: 500, wins: 99, kills: 999, detailedstats: {deaths: 1}}
    }});
   }
   return json(liveShapeFixture);
  }
 });
 server.listen(0, '127.0.0.1');
 await once(server, 'listening');
 t.after(() => { server.close(); db.close(); });
 const base = `http://127.0.0.1:${server.address().port}`;
 const previous = process.env.SIAMBHAU_API_KEY;
 process.env.SIAMBHAU_API_KEY = FAKE_KEY;
 t.after(() => { if (previous === undefined) delete process.env.SIAMBHAU_API_KEY; else process.env.SIAMBHAU_API_KEY = previous; });
 const response = await fetch(`${base}/api/player-intelligence?uid=${uid}`);
 assert.equal(response.status, 200);
 assert.equal(response.headers.get('cache-control'), 'no-store');
 const text = await response.text();
 assert.doesNotMatch(text, new RegExp(FAKE_KEY), 'the key must never reach the browser');
 assert.doesNotMatch(text, /freefireapi\.cv/, 'the provider host must never reach the browser');
 const body = JSON.parse(text);
 assert.equal(body.profile.basicInfo.accountId, uid);
 assert.equal(body.profile.basicInfo.nickname, 'Synthetic player');
 assert.equal(body.profile.Owner, undefined);
 assert.equal(body.provider, 'siambhau');
 // Match statistics ride along inside the same cached payload.
 assert.equal(body.matchStats.solostats.gamesplayed, 120);
 assert.equal(body.matchStats.solostats.detailedstats.headshotkills, 77);
 assert.equal(body.matchStats.csstats, undefined);
});

// Shape observed live on 2027-01-02: stats.solostats / duostats / quadstats with
// per-mode totals plus a detailedstats block; csstats from the Clash Squad call.
const statsBody = {
 success: true, uid: UID, region: 'IND', gamemode: 'br', matchmode: 'RANKED',
 stats: {
  solostats: {accountid: UID, gamesplayed: 120, wins: 18, kills: 305,
   detailedstats: {deaths: 96, topntimes: 41, headshots: 132, headshotkills: 77, highestkills: 9, damage: 41200, pickups: 512}},
  duostats: {accountid: UID, gamesplayed: 40, wins: 7, kills: 91, detailedstats: {deaths: 33, revives: 12}},
  quadstats: {accountid: UID, gamesplayed: 25, wins: 4, kills: 60, detailedstats: {deaths: 21, knockdown: 30}},
  // A block for a different account must never be forwarded.
  csstats: {accountid: '999999999', gamesplayed: 500, wins: 99, kills: 999, detailedstats: {deaths: 1}}
 },
 Owner: {Owner: 'provider-watermark', Telegram: 'provider-watermark'}
};

test('match statistics keep the provider block names, numbers only, and drop foreign blocks', () => {
 const stats = normalizeMatchStats(statsBody, UID);
 assert.deepEqual(Object.keys(stats).sort(), ['duostats', 'quadstats', 'solostats']);
 assert.equal(stats.solostats.gamesplayed, 120);
 assert.equal(stats.solostats.wins, 18);
 assert.equal(stats.solostats.kills, 305);
 assert.equal(stats.solostats.detailedstats.headshotkills, 77);
 assert.equal(stats.duostats.detailedstats.revives, 12);
 assert.equal(stats.csstats, undefined, 'a block for another account id is dropped');
 assert.equal(stats.Owner, undefined, 'the provider watermark is never treated as statistics');
 assert.equal(Object.isFrozen(stats), true);
 // No statistics for this player is a normal, empty answer — not an error.
 assert.equal(normalizeMatchStats({success: true, stats: {}}, UID), null);
 assert.equal(normalizeMatchStats({success: true}, UID), null);
 assert.equal(normalizeMatchStats({stats: {solostats: {accountid: UID, detailedstats: {}}}}, UID), null);
 // Provider error envelopes and malformed payloads are still classified.
 assert.throws(() => normalizeMatchStats({error: 'failed'}, UID), {code: PROVIDER_UNAVAILABLE});
 assert.throws(() => normalizeMatchStats([], UID), {code: MALFORMED_RESPONSE});
 assert.throws(() => normalizeMatchStats(statsBody, '1234'), {code: INVALID_UID});
});

test('the stats fetcher uses only documented calls and survives a partial failure', async () => {
 const calls = [];
 const fetchImpl = async url => {
  calls.push(Object.fromEntries(url.searchParams));
  const cs = url.searchParams.get('gamemode') === 'cs';
  return json(cs ? {stats: {csstats: {accountid: UID, detailedstats: {kills: 12, headshotkills: 4}}}} : statsBody);
 };
 const stats = await fetchMatchStats(UID, {fetchImpl, env: ENV});
 assert.equal(calls.length, 2, 'exactly the two documented calls');
 assert.deepEqual(calls.map(c => c.gamemode || 'default').sort(), ['cs', 'default']);
 for (const params of calls) {
  assert.equal(params.uid, UID);
  assert.equal(params.region, 'IND');
  assert.equal(params.key, FAKE_KEY);
  if (params.gamemode) assert.equal(params.matchmode, 'RANKED', 'the documented ranked combination only');
 }
 assert.equal(stats.solostats.kills, 305);
 assert.equal(stats.csstats.detailedstats.kills, 12);
 // One failing call must not discard the other.
 const partial = await fetchMatchStats(UID, {fetchImpl: async url => {
  if (url.searchParams.get('gamemode') === 'cs') throw new TypeError('offline');
  return json(statsBody);
 }, env: ENV});
 assert.equal(partial.solostats.gamesplayed, 120);
 assert.equal(partial.csstats, undefined);
 // Both failing, no data, or no key: null or a classified error, never a crash.
 assert.equal(await fetchMatchStats(UID, {fetchImpl: async () => json({success: true, stats: {}}), env: ENV}), null);
 await rejectsCode(fetchMatchStats(UID, {fetchImpl: async () => json(statsBody), env: {}}), MISSING_API_KEY);
 await rejectsCode(fetchMatchStats('1234', {fetchImpl: async () => json(statsBody), env: ENV}), INVALID_UID);
 await rejectsCode(fetchMatchStats(UID, {fetchImpl: async () => json(statsBody), env: ENV, region: 'BD'}), REGION_MISMATCH);
 const quiet = await fetchMatchStats(UID, {fetchImpl: async () => { throw new TypeError('offline'); }, env: ENV});
 assert.equal(quiet, null, 'a total stats outage is silently absent, not an error');
});

test('a stats outage never breaks the profile, and stats are cached with it', async () => {
 let profileCalls = 0, statsCalls = 0, statsFail = true, now = 1000;
 const service = createService({
  env: ENV, mapping: MAPPING, clock: () => now, ttlMs: 100, includeStats: true,
  fetchImpl: async url => {
   if (url.pathname === '/freefireinfo/stats') { statsCalls++; if (statsFail) throw new TypeError('offline'); return json(statsBody); }
   profileCalls++;
   return json(profileBody);
  }
 });
 const withoutStats = await service(UID);
 assert.equal(withoutStats.profile.basicInfo.accountId, UID, 'the profile still works');
 assert.equal(withoutStats.matchStats, null);
 statsFail = false;
 now += 101;
 const withStats = await service(UID);
 assert.equal(withStats.matchStats.solostats.gamesplayed, 120);
 const cached = await service(UID);
 assert.equal(cached.cached, true);
 assert.equal(cached.matchStats.solostats.gamesplayed, 120, 'the cached entry carries the statistics');
 assert.equal(profileCalls, 2, 'stats and profile share one cached entry');
 // Turning statistics off issues no stats request at all.
 let statsOffCalls = 0;
 const noStatsService = createService({env: ENV, mapping: MAPPING, includeStats: false, fetchImpl: async url => {
  if (url.pathname === '/freefireinfo/stats') { statsOffCalls++; return json(statsBody); }
  return json(profileBody);
 }});
 const bare = await noStatsService(UID);
 assert.equal(bare.matchStats, null);
 assert.equal(statsOffCalls, 0, 'the flag removes the extra provider calls entirely');
});
