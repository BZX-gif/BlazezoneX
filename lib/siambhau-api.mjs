// Siambhau Free Fire API — ISOLATED, INACTIVE provider adapter.
//
// Status: transport is complete and tested; response normalization is
// deliberately fail-closed because no live authenticated response has been
// observed yet (see docs/SIAMBHAU.md, Phase 2). Nothing in this module is
// imported by server.mjs, public/app.js or lib/freefire-api.mjs, and it never
// runs unless a caller explicitly imports it.
//
// Security rules enforced here:
//   * The API key is read only from process.env.SIAMBHAU_API_KEY.
//   * The key is never written to a log, an error message, or a response body.
//   * Request URLs are never placed in error messages (the key travels in the
//     query string, so a URL is a credential).
//   * redirects are refused, so the key cannot be replayed to another origin.
//   * Only whitelisted public sections are returned; private-looking keys and
//     credential-looking values are dropped.
//   * No retry storm: one request per lookup, coalesced, with a short cache and
//     bounded concurrency so provider rate limits are respected.

const ORIGIN = 'https://freefireapi.cv';
const PROFILE_PATH = '/freefireinfo/bhau';
const STATS_PATH = '/freefireinfo/stats';
const MAX_BYTES = 256 * 1024;
const MAX_KEY_LENGTH = 512;

// Error codes. PROVIDER_UNAVAILABLE / RATE_LIMITED / INVALID_UID / TIMEOUT /
// MALFORMED_RESPONSE intentionally match the vocabulary the existing Player
// Intelligence HTTP layer already understands, so a future cut-over only has to
// add the new codes below.
export const PROVIDER_UNAVAILABLE = 'PROVIDER_UNAVAILABLE';
export const RATE_LIMITED = 'RATE_LIMITED';
export const INVALID_UID = 'INVALID_UID';
export const TIMEOUT = 'TIMEOUT';
export const MALFORMED_RESPONSE = 'MALFORMED_RESPONSE';
export const INVALID_REGION = 'INVALID_REGION';
export const INVALID_PARAM = 'INVALID_PARAM';
export const MISSING_API_KEY = 'MISSING_API_KEY';
export const PROVIDER_AUTH_FAILED = 'PROVIDER_AUTH_FAILED';
export const PROVIDER_BLOCKED = 'PROVIDER_BLOCKED';
export const ENDPOINT_NOT_FOUND = 'ENDPOINT_NOT_FOUND';
export const IDENTITY_MISMATCH = 'IDENTITY_MISMATCH';
export const REGION_MISMATCH = 'REGION_MISMATCH';
export const SCHEMA_UNVERIFIED = 'SCHEMA_UNVERIFIED';
// Reserved only: no documented, verified not-found contract exists for this
// provider, so the adapter never emits it. An upstream failure must never be
// reported to a player as "this account does not exist".
export const PLAYER_NOT_FOUND = 'PLAYER_NOT_FOUND';

export class SiambhauApiError extends Error {
 constructor(code, message, {retryAfter = null} = {}) {
  super(message);
  this.name = 'SiambhauApiError';
  this.code = code;
  this.retryAfter = retryAfter;
 }
}

const fail = (code, message, options) => { throw new SiambhauApiError(code, message, options); };

// Messages are static strings: no UID, no key, no URL, no provider body text.
const MESSAGES = Object.freeze({
 [PROVIDER_UNAVAILABLE]: 'The player service is unavailable. Please try again later.',
 [RATE_LIMITED]: 'The player service is busy. Please try again later.',
 [INVALID_UID]: 'Enter a numeric Free Fire UID of 5 to 20 digits.',
 [TIMEOUT]: 'The player service took too long to respond. Please try again.',
 [MALFORMED_RESPONSE]: 'The player service returned an invalid response.',
 [INVALID_REGION]: 'Choose a supported Free Fire region.',
 [INVALID_PARAM]: 'Unsupported player-statistics option.',
 [MISSING_API_KEY]: 'Player Intelligence is not configured on this server.',
 [PROVIDER_AUTH_FAILED]: 'The player service rejected this server\'s credentials.',
 [PROVIDER_BLOCKED]: 'The player service refused this server\'s request.',
 [ENDPOINT_NOT_FOUND]: 'The player service endpoint is unavailable.',
 [IDENTITY_MISMATCH]: 'The player service returned a different account. Please try again.',
 [REGION_MISMATCH]: 'This player is not on the Indian server.',
 [SCHEMA_UNVERIFIED]: 'The player service response has not been verified for this integration.'
});

// ── Input validation ────────────────────────────────────────────────────────
// Same rule as lib/freefire-api.mjs (5–20 digits) so a future cut-over cannot
// widen the accepted input; kept local so this adapter has no coupling to the
// existing provider module.
export function validateUid(uid) {
 if (typeof uid !== 'string' || !/^[0-9]{5,20}$/.test(uid)) fail(INVALID_UID, MESSAGES[INVALID_UID]);
 return uid;
}

// The provider documents a `region` query parameter (examples use BD and IND).
// BlazeZoneX only serves the Indian server, so only IND is accepted here.
export const SUPPORTED_REGIONS = Object.freeze(['IND']);

export function validateRegion(region) {
 if (typeof region !== 'string') fail(INVALID_REGION, MESSAGES[INVALID_REGION]);
 const value = region.trim().toUpperCase();
 if (!/^[A-Z]{2,4}$/.test(value)) fail(INVALID_REGION, MESSAGES[INVALID_REGION]);
 if (!SUPPORTED_REGIONS.includes(value)) fail(REGION_MISMATCH, MESSAGES[REGION_MISMATCH]);
 return value;
}

// Only the two gamemodes and one matchmode named in the provider's own
// documentation at /freefireinfo. Nothing else is assumed or forwarded.
export const GAMEMODES = Object.freeze(['br', 'cs']);
export const MATCHMODES = Object.freeze(['RANKED']);

export function validateStatsOptions({gamemode, matchmode} = {}) {
 const result = {};
 if (gamemode !== undefined && gamemode !== null) {
  if (!GAMEMODES.includes(gamemode)) fail(INVALID_PARAM, MESSAGES[INVALID_PARAM]);
  result.gamemode = gamemode;
 }
 if (matchmode !== undefined && matchmode !== null) {
  if (!MATCHMODES.includes(matchmode)) fail(INVALID_PARAM, MESSAGES[INVALID_PARAM]);
  result.matchmode = matchmode;
 }
 return result;
}

// ── Key handling ────────────────────────────────────────────────────────────
// An absent, empty, whitespace-only or oversized value is a configuration
// error, not a request error, and is reported without echoing any fragment.
export function apiKeyFromEnv(env = process.env) {
 const raw = env?.SIAMBHAU_API_KEY;
 if (typeof raw !== 'string') fail(MISSING_API_KEY, MESSAGES[MISSING_API_KEY]);
 const key = raw.trim();
 if (!key || key.length > MAX_KEY_LENGTH) fail(MISSING_API_KEY, MESSAGES[MISSING_API_KEY]);
 if (/[\u0000-\u001f\u007f\s]/.test(key)) fail(MISSING_API_KEY, MESSAGES[MISSING_API_KEY]);
 return key;
}

// ── Transport ───────────────────────────────────────────────────────────────
function buildRequestUrl(path, params) {
 const url = new URL(path, ORIGIN);
 for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
 return url;
}

async function readBounded(response, maxBytes) {
 const advertised = response.headers.get('content-length');
 if (advertised && Number(advertised) > maxBytes) fail(MALFORMED_RESPONSE, MESSAGES[MALFORMED_RESPONSE]);
 if (!response.body) fail(MALFORMED_RESPONSE, MESSAGES[MALFORMED_RESPONSE]);
 const reader = response.body.getReader();
 const chunks = [];
 let size = 0;
 try {
  for (;;) {
   const {done, value} = await reader.read();
   if (done) break;
   size += value.byteLength;
   if (size > maxBytes) {
    await reader.cancel().catch(() => {});
    fail(MALFORMED_RESPONSE, MESSAGES[MALFORMED_RESPONSE]);
   }
   chunks.push(value);
  }
 } finally {
  reader.releaseLock();
 }
 const bytes = new Uint8Array(size);
 let offset = 0;
 for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
 return bytes;
}

function retryAfterSeconds(response) {
 const raw = response?.headers?.get?.('retry-after');
 if (!raw) return null;
 const seconds = Number(raw);
 if (Number.isFinite(seconds) && seconds >= 0 && seconds <= 3600) return Math.ceil(seconds);
 const when = Date.parse(raw);
 if (Number.isFinite(when)) {
  const delta = Math.ceil((when - Date.now()) / 1000);
  if (delta >= 0 && delta <= 3600) return delta;
 }
 return null;
}

// Cloudflare-style interstitials arrive as HTML with a 403/503 status. They are
// an edge block, not a malformed API response, and must never be retried hard.
function looksBlocked(response, text) {
 if (response?.headers?.get?.('cf-mitigated')) return true;
 if (!/text\/html/i.test(response?.headers?.get?.('content-type') || '')) return false;
 return /just a moment|attention required|cf-error|cloudflare|enable javascript and cookies/i.test(text);
}

function classifyStatus(response, text) {
 const status = response.status;
 const retryAfter = retryAfterSeconds(response);
 if (status === 401) return new SiambhauApiError(PROVIDER_AUTH_FAILED, MESSAGES[PROVIDER_AUTH_FAILED]);
 if (status === 403) return new SiambhauApiError(looksBlocked(response, text) ? PROVIDER_BLOCKED : PROVIDER_AUTH_FAILED,
  looksBlocked(response, text) ? MESSAGES[PROVIDER_BLOCKED] : MESSAGES[PROVIDER_AUTH_FAILED]);
 if (status === 404) return new SiambhauApiError(ENDPOINT_NOT_FOUND, MESSAGES[ENDPOINT_NOT_FOUND]);
 if (status === 429) return new SiambhauApiError(RATE_LIMITED, MESSAGES[RATE_LIMITED], {retryAfter});
 if (status === 400 || status === 422) return new SiambhauApiError(MALFORMED_RESPONSE, MESSAGES[MALFORMED_RESPONSE]);
 // 500, 502, 503, 504 and anything else unexpected: an upstream outage.
 return new SiambhauApiError(looksBlocked(response, text) ? PROVIDER_BLOCKED : PROVIDER_UNAVAILABLE,
  looksBlocked(response, text) ? MESSAGES[PROVIDER_BLOCKED] : MESSAGES[PROVIDER_UNAVAILABLE], {retryAfter});
}

async function requestJson(path, params, {fetchImpl, signal, maxBytes = MAX_BYTES}) {
 const response = await fetchImpl(buildRequestUrl(path, params), {
  method: 'GET',
  headers: {Accept: 'application/json'},
  // The key is in the query string; a redirect could hand it to another host.
  redirect: 'error',
  signal
 });
 const bytes = await readBounded(response, maxBytes);
 let text = '';
 try { text = new TextDecoder('utf-8', {fatal: true}).decode(bytes); }
 catch { fail(MALFORMED_RESPONSE, MESSAGES[MALFORMED_RESPONSE]); }
 if (!response.ok) throw classifyStatus(response, text);
 if (looksBlocked(response, text)) fail(PROVIDER_BLOCKED, MESSAGES[PROVIDER_BLOCKED]);
 if (!text.trim()) fail(MALFORMED_RESPONSE, MESSAGES[MALFORMED_RESPONSE]);
 let body;
 try { body = JSON.parse(text); }
 catch { fail(MALFORMED_RESPONSE, MESSAGES[MALFORMED_RESPONSE]); }
 if (!body || typeof body !== 'object' || Array.isArray(body)) fail(MALFORMED_RESPONSE, MESSAGES[MALFORMED_RESPONSE]);
 return {body, response};
}

// The adapter's own request path is never surfaced: it contains the key.
async function safeRequest(path, params, options) {
 const signal = options.signal || AbortSignal.timeout(options.timeoutMs ?? 8000);
 try {
  return await requestJson(path, params, {...options, signal});
 } catch (cause) {
  if (cause instanceof SiambhauApiError) throw cause;
  if (signal.aborted) fail(TIMEOUT, MESSAGES[TIMEOUT]);
  const code = cause?.cause?.code;
  const safeCode = typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,39}$/.test(code) ? code : 'UNKNOWN';
  // No UID, no URL, no key, no exception text.
  console.error(`Siambhau upstream request failed (${safeCode}).`);
  fail(PROVIDER_UNAVAILABLE, MESSAGES[PROVIDER_UNAVAILABLE]);
 }
}

// ── Public-data scrubbing ───────────────────────────────────────────────────
// Mirrors the allow-by-default / deny-by-name policy of the existing provider so
// a future cut-over cannot widen what reaches the browser.
const PRIVATE_KEY = /password|passwd|token|secret|authorization|cookie|credential|email|phone|mobile|private|jwt|bearer|api_?key|signature/i;

function publicValue(value, depth = 0) {
 if (depth > 5 || value === null || value === undefined) return undefined;
 if (typeof value === 'string') {
  if (/[?&](?:token|secret|password|auth|authorization|signature|key)=/i.test(value)) return undefined;
  return value.length <= 1000 ? value : value.slice(0, 1000);
 }
 if (typeof value === 'number') return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : undefined;
 if (typeof value === 'boolean') return value;
 if (Array.isArray(value)) return value.slice(0, 100).map(v => publicValue(v, depth + 1)).filter(v => v !== undefined);
 if (typeof value !== 'object') return undefined;
 const result = Object.create(null);
 for (const [key, val] of Object.entries(value).slice(0, 100)) {
  if (PRIVATE_KEY.test(key) || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
  const safe = publicValue(val, depth + 1);
  if (safe !== undefined) result[key] = safe;
 }
 return result;
}

// ── Response shape inspection ───────────────────────────────────────────────
// Prints structure only (key names, JSON types, array lengths) so the very first
// authenticated probe can be reviewed without publishing any player's data.
export function describeShape(value, depth = 0) {
 if (depth > 6) return '…';
 if (value === null) return 'null';
 if (Array.isArray(value)) return value.length ? [describeShape(value[0], depth + 1)] : [];
 if (typeof value === 'object') {
  const out = Object.create(null);
  for (const key of Object.keys(value).slice(0, 120)) {
   if (PRIVATE_KEY.test(key)) { out[key] = '<redacted-key>'; continue; }
   out[key] = describeShape(value[key], depth + 1);
  }
  return out;
 }
 return typeof value;
}

function getPath(value, path) {
 let cursor = value;
 for (const part of String(path).split('.')) {
  if (cursor === null || typeof cursor !== 'object') return undefined;
  cursor = cursor[part];
 }
 return cursor;
}

// ── Normalization ───────────────────────────────────────────────────────────
// FAIL CLOSED BY DEFAULT. `mapping` is empty until a live, authenticated
// response proves the field names; nothing about the payload shape is assumed.
//
// mapping = {
//   verified: true,                       // set only after a live capture review
//   identity: 'basicInfo.accountId',      // path to the account id
//   region: 'basicInfo.region',           // path to the server region
//   sections: [{from: 'basicInfo', to: 'basicInfo'}]
// }
export const EMPTY_MAPPING = Object.freeze({verified: false, identity: '', region: '', sections: Object.freeze([])});

// Mapping injected by server.mjs.
//
// Verified live on 2027-01-02 from the Vercel production runtime: a successful
// UID 2808126484 / region IND lookup returned exactly these top-level sections
// (basicInfo, profileInfo, clanBasicInfo, petInfo, socialInfo, diamondCostRes,
// creditScoreInfo) plus a provider watermark section `Owner`. Only sections that
// the Player Intelligence interface already renders are mapped; `Owner` is the
// provider's own branding, not player data, and is deliberately excluded. No
// field is invented and no undocumented section is forwarded.
export const SIAMBHAU_PROFILE_MAPPING = Object.freeze({
 verified: true,
 identity: 'basicInfo.accountId',
 region: 'basicInfo.region',
 sections: Object.freeze([
  {from: 'basicInfo', to: 'basicInfo'},
  {from: 'profileInfo', to: 'profileInfo'},
  {from: 'clanBasicInfo', to: 'clanBasicInfo'},
  {from: 'petInfo', to: 'petInfo'},
  {from: 'socialInfo', to: 'socialInfo'},
  {from: 'diamondCostRes', to: 'diamondCostRes'},
  {from: 'creditScoreInfo', to: 'creditScoreInfo'}
 ])
});

function looksLikeProviderError(body) {
 if (!body || typeof body !== 'object') return false;
 if (typeof body.error === 'string' && body.error.trim()) return true;
 if (body.success === false || body.status === false || body.ok === false) return true;
 if (body.status === 'error') return true;
 return false;
}

export function normalizeProfile(body, uid, region, mapping = EMPTY_MAPPING) {
 validateUid(uid);
 const expectedRegion = validateRegion(region);
 if (typeof body !== 'object' || body === null || Array.isArray(body)) fail(MALFORMED_RESPONSE, MESSAGES[MALFORMED_RESPONSE]);
 if (looksLikeProviderError(body)) fail(PROVIDER_UNAVAILABLE, MESSAGES[PROVIDER_UNAVAILABLE]);
 if (mapping?.verified !== true || !mapping.identity) fail(SCHEMA_UNVERIFIED, MESSAGES[SCHEMA_UNVERIFIED]);
 const actualId = getPath(body, mapping.identity);
 if (actualId === undefined || actualId === null || actualId === '') fail(MALFORMED_RESPONSE, MESSAGES[MALFORMED_RESPONSE]);
 if (String(actualId) !== uid) fail(IDENTITY_MISMATCH, MESSAGES[IDENTITY_MISMATCH]);
 if (mapping.region) {
  const actualRegion = getPath(body, mapping.region);
  if (typeof actualRegion !== 'string' || actualRegion.trim() === '') fail(MALFORMED_RESPONSE, MESSAGES[MALFORMED_RESPONSE]);
  if (actualRegion.trim().toUpperCase() !== expectedRegion) fail(REGION_MISMATCH, MESSAGES[REGION_MISMATCH]);
 }
 const profile = Object.create(null);
 for (const section of Array.isArray(mapping.sections) ? mapping.sections : []) {
  const source = getPath(body, section.from);
  // Optional sections: absent, null or empty sections are simply not returned.
  if (source === null || source === undefined) continue;
  const safe = publicValue(source);
  if (safe === undefined) continue;
  if (typeof safe === 'object' && !Array.isArray(safe) && !Object.keys(safe).length) continue;
  profile[section.to || section.from] = safe;
 }
 return profile;
}

// ── Public entry points ─────────────────────────────────────────────────────
export async function fetchProfile(uid, {
 region = 'IND', mapping = EMPTY_MAPPING, fetchImpl = fetch, timeoutMs = 8000, env = process.env, signal, maxBytes = MAX_BYTES
} = {}) {
 validateUid(uid);
 const verifiedRegion = validateRegion(region);
 const key = apiKeyFromEnv(env);
 const {body} = await safeRequest(PROFILE_PATH, {uid, region: verifiedRegion, key}, {fetchImpl, timeoutMs, signal, maxBytes});
 const profile = normalizeProfile(body, uid, verifiedRegion, mapping);
 return {
  provider: 'siambhau',
  profile,
  verified: mapping?.verified === true,
  fetchedAt: Date.now()
 };
}

// Transport-only probe used once, with a live key, to capture the payload SHAPE
// before any normalization mapping is written. It applies no field assumptions
// and is never called by the app.
export async function probeProfileShape(uid, {
 region = 'IND', fetchImpl = fetch, timeoutMs = 8000, env = process.env, signal, maxBytes = MAX_BYTES
} = {}) {
 validateUid(uid);
 const verifiedRegion = validateRegion(region);
 const key = apiKeyFromEnv(env);
 const {body} = await safeRequest(PROFILE_PATH, {uid, region: verifiedRegion, key}, {fetchImpl, timeoutMs, signal, maxBytes});
 if (looksLikeProviderError(body)) fail(PROVIDER_UNAVAILABLE, MESSAGES[PROVIDER_UNAVAILABLE]);
 // `raw` stays on the server: it is the capture used to decide the mapping.
 return {provider: 'siambhau', shape: describeShape(body), raw: body, fetchedAt: Date.now()};
}

// Stats transport only. The provider documents `gamemode=br|cs` and
// `matchmode=RANKED`; nothing else is forwarded and no field mapping is claimed
// until a live capture is reviewed (see docs/SIAMBHAU.md, Phase 3).
export async function fetchStats(uid, {
 region = 'IND', gamemode, matchmode, fetchImpl = fetch, timeoutMs = 8000, env = process.env, signal, maxBytes = MAX_BYTES
} = {}) {
 validateUid(uid);
 const verifiedRegion = validateRegion(region);
 const options = validateStatsOptions({gamemode, matchmode});
 const key = apiKeyFromEnv(env);
 const {body} = await safeRequest(STATS_PATH, {uid, region: verifiedRegion, ...options, key}, {fetchImpl, timeoutMs, signal, maxBytes});
 if (looksLikeProviderError(body)) fail(PROVIDER_UNAVAILABLE, MESSAGES[PROVIDER_UNAVAILABLE]);
 return {provider: 'siambhau', stats: publicValue(body), shape: describeShape(body), fetchedAt: Date.now()};
}

// ── Match statistics ────────────────────────────────────────────────────────
// The provider's documented stats call returns its own block names. They are
// forwarded under exactly those names (`solostats`, `duostats`, `quadstats`,
// `csstats`) with numeric values only, so nothing is renamed or invented and
// the page can label them explicitly.
const STATS_BLOCKS = ['solostats', 'duostats', 'quadstats', 'csstats'];

function numericObject(value) {
 if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
 const out = Object.create(null);
 for (const [key, val] of Object.entries(value).slice(0, 40)) {
  if (typeof val === 'number' && Number.isFinite(val) && Math.abs(val) <= Number.MAX_SAFE_INTEGER) out[key] = val;
 }
 return Object.keys(out).length ? out : undefined;
}

// Returns null when the provider has no statistics for this player. A block whose
// embedded account id does not match the requested UID is dropped, never shown.
export function normalizeMatchStats(body, uid) {
 validateUid(uid);
 if (!body || typeof body !== 'object' || Array.isArray(body)) fail(MALFORMED_RESPONSE, MESSAGES[MALFORMED_RESPONSE]);
 if (looksLikeProviderError(body)) fail(PROVIDER_UNAVAILABLE, MESSAGES[PROVIDER_UNAVAILABLE]);
 const stats = body.stats;
 if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return null;
 const result = Object.create(null);
 for (const name of STATS_BLOCKS) {
  const block = stats[name];
  if (!block || typeof block !== 'object' || Array.isArray(block)) continue;
  if (block.accountid !== undefined && String(block.accountid) !== uid) continue;
  const values = Object.create(null);
  for (const [key, val] of Object.entries(block).slice(0, 40)) {
   if (key === 'accountid' || PRIVATE_KEY.test(key)) continue;
   if (key === 'detailedstats') {
    const detail = numericObject(val);
    if (detail) values.detailedstats = detail;
    continue;
   }
   if (typeof val === 'number' && Number.isFinite(val)) values[key] = val;
  }
  if (Object.keys(values).length) result[name] = values;
 }
 return Object.keys(result).length ? Object.freeze(result) : null;
}

// One documented default call (Battle Royale solo/duo/squad) plus the documented
// Clash Squad ranked call. Both run in parallel; either may be empty, and a
// failure of one never discards the other or the profile.
export async function fetchMatchStats(uid, {
 region = 'IND', fetchImpl = fetch, timeoutMs = 8000, env = process.env, signal, maxBytes = MAX_BYTES
} = {}) {
 validateUid(uid);
 const verifiedRegion = validateRegion(region);
 const key = apiKeyFromEnv(env);
 const [battleRoyale, clashSquad] = await Promise.allSettled([
  safeRequest(STATS_PATH, {uid, region: verifiedRegion, key}, {fetchImpl, timeoutMs, signal, maxBytes}),
  safeRequest(STATS_PATH, {uid, region: verifiedRegion, gamemode: 'cs', matchmode: 'RANKED', key}, {fetchImpl, timeoutMs, signal, maxBytes})
 ]);
 const merged = Object.create(null);
 for (const outcome of [battleRoyale, clashSquad]) {
  if (outcome.status !== 'fulfilled') continue;
  const normalized = normalizeMatchStats(outcome.value.body, uid);
  if (normalized) Object.assign(merged, normalized);
 }
 return Object.keys(merged).length ? Object.freeze(merged) : null;
}

// Coalescing + a short-lived in-memory cache only. No disk, no database, no
// cross-request persistence, so nothing private is stored unnecessarily.
export function createService({
 fetchImpl = fetch, timeoutMs = 8000, ttlMs = 60000, clock = Date.now, maxEntries = 100, maxPending = 25,
 env = process.env, mapping = EMPTY_MAPPING, region = 'IND', includeStats = true
} = {}) {
 const cache = new Map();
 const pending = new Map();
 return async uid => {
  validateUid(uid);
  const cached = cache.get(uid);
  if (cached && clock() - cached.at < ttlMs) return {...cached.value, cached: true};
  if (cached) cache.delete(uid);
  if (pending.has(uid)) return pending.get(uid);
  if (pending.size >= maxPending) fail(RATE_LIMITED, MESSAGES[RATE_LIMITED]);
  const task = (async () => {
   // The profile is required; statistics are optional and must never turn a
   // working profile into an error, so both run together and stats degrade to null.
   const [profileOutcome, statsOutcome] = await Promise.allSettled([
    fetchProfile(uid, {region, mapping, fetchImpl, timeoutMs, env}),
    includeStats ? fetchMatchStats(uid, {region, fetchImpl, timeoutMs, env}) : Promise.resolve(null)
   ]);
   if (profileOutcome.status === 'rejected') throw profileOutcome.reason;
   const value = {...profileOutcome.value, matchStats: statsOutcome.status === 'fulfilled' ? statsOutcome.value : null};
   const at = clock();
   if (cache.size >= maxEntries) cache.delete(cache.keys().next().value);
   cache.set(uid, {value, at});
   return {...value, cached: false};
  })();
  pending.set(uid, task);
  try { return await task; } finally { pending.delete(uid); }
 };
}

// Map a thrown adapter error to an outward HTTP status without leaking detail.
export function httpStatusFor(err) {
 const code = err instanceof SiambhauApiError ? err.code : PROVIDER_UNAVAILABLE;
 return ({
  [INVALID_UID]: 400,
  [INVALID_PARAM]: 400,
  [INVALID_REGION]: 400,
  [REGION_MISMATCH]: 422,
  [IDENTITY_MISMATCH]: 502,
  [MALFORMED_RESPONSE]: 502,
  [SCHEMA_UNVERIFIED]: 503,
  [PROVIDER_AUTH_FAILED]: 503,
  [PROVIDER_BLOCKED]: 503,
  [ENDPOINT_NOT_FOUND]: 503,
  [MISSING_API_KEY]: 503,
  [PROVIDER_UNAVAILABLE]: 503,
  [RATE_LIMITED]: 429,
  [TIMEOUT]: 504
 })[code] || 503;
}

// Descriptive aliases, so a call site that talks to more than one provider can
// import without ambiguous names. The originals above keep their short names.
export {
 createService as createSiambhauService,
 fetchProfile as fetchSiambhauProfile,
 fetchStats as fetchSiambhauStats,
 fetchMatchStats as fetchSiambhauMatchStats,
 probeProfileShape as probeSiambhauProfileShape
};
