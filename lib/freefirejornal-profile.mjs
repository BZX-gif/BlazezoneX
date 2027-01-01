// Server-side provider adapter for FreeFireJornal's basic profile preview.
// Authorized flow: bootstrap (temporary token) -> preview -> optional status polling.
// Isolated from the legacy advanced Player Intelligence provider (lib/freefire-api.mjs).
const ORIGIN = 'https://freefirejornal.com';
const BOOTSTRAP_PATH = '/api/freefire/profile-preview/bootstrap';
const PREVIEW_PATH = '/api/freefire/profile-preview';
const STATUS_PREFIX = '/api/freefire/profile-preview/status/';
const LANGUAGE_CODE = 'en';
const PROFILE_HEADERS = Object.freeze({
 'Accept': 'application/json',
 'Content-Type': 'application/json',
 'X-FFJ-FF-Profile': 'preview'
});
const MAX_BYTES = 64 * 1024;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 8000;
const TOTAL_TIMEOUT_MS = 100000;
const POLL_INTERVAL_MS = 1250;
const POLL_MAX_WAIT_MS = 90000;
const RETRY_WAIT_MAX_MS = 5000;
const MAX_TOKEN_LENGTH = 4096;

export const BASIC_PROFILE_ENDPOINT = ORIGIN + PREVIEW_PATH;
export const BASIC_PROFILE_BOOTSTRAP_ENDPOINT = ORIGIN + BOOTSTRAP_PATH;
export const BASIC_PROFILE_PROVIDER = 'freefirejornal-profile-preview';
export const BASIC_PROFILE_ATTRIBUTION = 'Free Fire Jornal by Remmi';
export const BASIC_PROFILE_POLL_INTERVAL_MS = POLL_INTERVAL_MS;
export const BASIC_PROFILE_POLL_MAX_WAIT_MS = POLL_MAX_WAIT_MS;

export class BasicProfileError extends Error {
 constructor(code, message) { super(message); this.name = 'BasicProfileError'; this.code = code; }
}

function error(code, message) { return new BasicProfileError(code, message); }

// Basic Profile requires 8 to 20 numeric digits (advanced Player Intelligence
// keeps its own separate 5 to 20 digit contract in lib/freefire-api.mjs).
export function validateFreeFireUid(uid) {
 if (typeof uid !== 'string' || !/^[0-9]{8,20}$/.test(uid)) {
  throw error('INVALID_UID', 'Enter a numeric Free Fire UID of 8 to 20 digits.');
 }
 return uid;
}

async function readBytes(response, maxBytes) {
 const advertised = response.headers?.get?.('content-length');
 if (advertised && Number(advertised) > maxBytes) throw error('INVALID_RESPONSE', 'The player service returned an invalid response.');
 if (!response.body) throw error('INVALID_RESPONSE', 'The player service returned an invalid response.');
 const reader = response.body.getReader();
 const chunks = []; let size = 0;
 try {
  while (true) {
   const {done, value} = await reader.read();
   if (done) break;
   size += value.byteLength;
   if (size > maxBytes) {
    await reader.cancel().catch(() => {});
    throw error('INVALID_RESPONSE', 'The player service returned an invalid response.');
   }
   chunks.push(value);
  }
 } finally { reader.releaseLock(); }
 const bytes = new Uint8Array(size); let offset = 0;
 for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
 return bytes;
}

function abortableSleep(ms, signal) {
 if (ms <= 0) return signal?.aborted ? Promise.reject(signal.reason || new Error('Aborted')) : Promise.resolve();
 return new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason || new Error('Aborted'));
  const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
  const onAbort = () => { clearTimeout(timer); reject(signal.reason || new Error('Aborted')); };
  signal?.addEventListener('abort', onAbort, {once: true});
 });
}

// One bounded, server-side JSON request. Temporary tokens are never logged.
async function requestJson(url, {fetchImpl = fetch, signal, method = 'GET', headers, body}) {
 const perRequest = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
 const callSignal = signal ? AbortSignal.any([signal, perRequest]) : perRequest;
 try {
  const response = await fetchImpl(url, {method, headers, body, redirect: 'error', signal: callSignal});
  let parsed = null;
  if (response.body) {
   const bytes = await readBytes(response, MAX_BYTES);
   try { parsed = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)); }
   catch {
    if (response.ok) throw error('INVALID_RESPONSE', 'The player service returned an invalid response.');
   }
  } else if (response.ok) {
   throw error('INVALID_RESPONSE', 'The player service returned an invalid response.');
  }
  return {response, body: parsed};
 } catch (cause) {
  if (callSignal.aborted) throw error('TIMEOUT', 'The player service took too long to respond. Please try again.');
  if (cause instanceof BasicProfileError) throw cause;
  // Fixed log line: exception text could contain a temporary token or upstream body.
  console.error('Basic profile provider connection failed.');
  throw error('PROVIDER_UNAVAILABLE', 'The player service could not be reached from this server. Please try again later.');
 }
}

function stateOf(body) {
 return typeof body?.state === 'string' ? body.state.trim().toLowerCase() : '';
}

function stateError(state, context = 'preview') {
 if (/not[_-]?found|notfound|unknown/.test(state)) return error('PLAYER_NOT_FOUND', 'Player not found.');
 if (/auth|unauthorized|forbidden|expired/.test(state)) return error('AUTHORIZATION_FAILED', 'Basic profile authorization failed. Please try again later.');
 if (/rate|limit|busy/.test(state) || state === '425') return error('RATE_LIMITED', 'The player service is busy. Please try again in a minute.');
 if (state === 'stale') return error('PROVIDER_UNAVAILABLE', 'The player service returned outdated information. Please try again later.');
 if (context === 'bootstrap') return error('AUTHORIZATION_FAILED', 'Basic profile authorization could not be prepared. Please try again later.');
 return error('PROVIDER_UNAVAILABLE', 'The player service is temporarily unavailable. Please try again later.');
}

function classifyHttp(response, context = 'preview') {
 const status = response.status;
 if (status === 401 || status === 403) return error('AUTHORIZATION_FAILED', 'Basic profile authorization failed. Please try again later.');
 if (status === 429) return error('RATE_LIMITED', 'The player service is busy. Please try again in a minute.');
 if (status >= 500) return error('PROVIDER_UNAVAILABLE', 'The player service is temporarily unavailable. Please try again later.');
 if (status === 404 || status === 410) {
  return context === 'preview'
   ? error('PLAYER_NOT_FOUND', 'Player not found.')
   : error('PROVIDER_UNAVAILABLE', 'The player service is temporarily unavailable. Please try again later.');
 }
 if (status >= 400) return error('PROVIDER_UNAVAILABLE', 'The player service is temporarily unavailable. Please try again later.');
 return null;
}

export function classifyProviderResponse(response, body) {
 const context = response?.url?.includes(BOOTSTRAP_PATH) ? 'bootstrap'
  : response?.url?.includes(STATUS_PREFIX) ? 'status' : 'preview';
 const httpError = classifyHttp(response, context);
 if (httpError) return httpError;
 if (!body || typeof body !== 'object' || Array.isArray(body)) {
  return error('INVALID_RESPONSE', 'The player service returned an invalid response.');
 }
 const state = stateOf(body);
 if (state && !['ready', 'prepared', 'pending', '202'].includes(state)) return stateError(state, context);
 if (typeof body.error === 'string' && body.error.trim() && state !== 'pending') {
  return error('PROVIDER_UNAVAILABLE', 'The player service is temporarily unavailable. Please try again later.');
 }
 return null;
}

function validToken(value) {
 return typeof value === 'string' && value.trim().length > 0 &&
  value.trim().length <= MAX_TOKEN_LENGTH && !/[\x00-\x1f\x7f]/.test(value.trim()) ? value.trim() : null;
}

// A. Bootstrap: obtains a short-lived token for the requested UID.
async function bootstrap(uid, {fetchImpl, signal}) {
 const {response, body} = await requestJson(BASIC_PROFILE_BOOTSTRAP_ENDPOINT, {
  fetchImpl, signal, method: 'POST', headers: PROFILE_HEADERS,
  body: JSON.stringify({id: uid, languageCode: LANGUAGE_CODE})
 });
 const classified = classifyHttp(response, 'bootstrap');
 if (classified) throw classified;
 if (!body || typeof body !== 'object' || Array.isArray(body)) {
  throw error('AUTHORIZATION_FAILED', 'Basic profile authorization could not be prepared. Please try again later.');
 }
 const state = stateOf(body);
 if (state && state !== 'prepared') throw stateError(state, 'bootstrap');
 const token = validToken(body.token);
 if (!token) throw error('AUTHORIZATION_FAILED', 'Basic profile authorization could not be prepared. Please try again later.');
 return token;
}

function retryAfterMs(body, response) {
 const raw = body?.retryAfter ?? response?.headers?.get?.('retry-after');
 const value = Number(raw);
 if (!Number.isFinite(value) || value <= 0) return POLL_INTERVAL_MS;
 // Values above 1000 are treated as milliseconds; smaller values as seconds.
 return Math.min(Math.max(1, value <= 1000 ? value * 1000 : value), RETRY_WAIT_MAX_MS);
}

// B. Profile preview: returns ready/pending/425-retry or throws a classified error.
async function requestPreview(uid, token, {fetchImpl, signal}) {
 const {response, body} = await requestJson(BASIC_PROFILE_ENDPOINT, {
  fetchImpl, signal, method: 'POST', headers: PROFILE_HEADERS,
  body: JSON.stringify({id: uid, token, languageCode: LANGUAGE_CODE})
 });
 if (response.status === 425) {
  return {kind: 'retry425', retryAfter: retryAfterMs(body, response)};
 }
 const httpError = classifyHttp(response, 'preview');
 if (httpError) throw httpError;
 if (!body || typeof body !== 'object' || Array.isArray(body)) {
  throw error('INVALID_RESPONSE', 'The player service returned an invalid response.');
 }
 const state = stateOf(body);
 if (response.status === 202 || state === 'pending' || state === '202') {
  const pollToken = validToken(body.pollToken) || validToken(body.token) || token;
  const rawId = body.id ?? body.playerId ?? uid;
  const statusId = typeof rawId === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(rawId) ? rawId : uid;
  return {kind: 'pending', statusId, pollToken, body};
 }
 if (state && state !== 'ready') throw stateError(state, 'preview');
 return {kind: 'ready', body};
}

// C. Status polling: every 1250ms, up to 90s, stopping on terminal states.
async function pollStatus({statusId, pollToken, fetchImpl, signal, intervalMs, maxWaitMs}) {
 const started = Date.now();
 while (Date.now() - started < maxWaitMs && !signal.aborted) {
  await abortableSleep(Math.min(intervalMs, Math.max(0, maxWaitMs - (Date.now() - started))), signal);
  const url = `${ORIGIN}${STATUS_PREFIX}${encodeURIComponent(statusId)}?token=${encodeURIComponent(pollToken)}&lang=${LANGUAGE_CODE}`;
  const {response, body} = await requestJson(url, {
   fetchImpl, signal, method: 'GET', headers: {Accept: 'application/json'}
  });
  const httpError = classifyHttp(response, 'status');
  if (httpError) throw httpError;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
   throw error('INVALID_RESPONSE', 'The player service returned an invalid response.');
  }
  const state = stateOf(body);
  if (state === 'ready' && (body.profile || typeof body.nickname === 'string')) return body;
  if (state === 'ready') return body;
  if (state === 'notfound' || state === 'not_found') throw error('PLAYER_NOT_FOUND', 'Player not found.');
  if (state === 'stale') throw error('PROVIDER_UNAVAILABLE', 'The player service returned outdated information. Please try again later.');
  if (state === 'error') throw error('PROVIDER_UNAVAILABLE', 'The player service is temporarily unavailable. Please try again later.');
  if (typeof body.error === 'string' && body.error.trim()) {
   throw error('PROVIDER_UNAVAILABLE', 'The player service is temporarily unavailable. Please try again later.');
  }
 }
 throw error('TIMEOUT', 'The player service is still preparing this profile. Please try again shortly.');
}

function cleanText(value, maxLength) {
 if (value === undefined || value === null || value === '') return null;
 if (typeof value !== 'string') throw error('INVALID_RESPONSE', 'The player service returned an invalid response.');
 const text = value.trim();
 if (!text || text.length > maxLength || /[\x00-\x1f\x7f]/.test(text)) {
  throw error('INVALID_RESPONSE', 'The player service returned an invalid response.');
 }
 return text;
}

function optionalCount(value, max) {
 if (value === undefined || value === null || value === '') return null;
 const number = typeof value === 'number' ? value
  : (typeof value === 'string' && /^[0-9]{1,12}$/.test(value) ? Number(value) : NaN);
 if (!Number.isSafeInteger(number) || number < 0 || number > max) {
  throw error('INVALID_RESPONSE', 'The player service returned an invalid response.');
 }
 return number;
}

// The browser uses a same-origin avatar proxy (CSP img-src 'self'), so only an
// exact, validated HTTPS image URL on the provider's uploads path may be used.
export function validateAvatarUrl(value) {
 if (value === undefined || value === null || value === '') return null;
 if (typeof value !== 'string' || value.length > 512 || /[\x00-\x1f\x7f]/.test(value)) {
  throw error('INVALID_AVATAR_URL', 'The player avatar returned by the service is invalid.');
 }
 let url;
 try { url = new URL(value); } catch {
  throw error('INVALID_AVATAR_URL', 'The player avatar returned by the service is invalid.');
 }
 const path = url.pathname;
 const valid = url.protocol === 'https:' && url.origin === ORIGIN &&
  !url.username && !url.password && !url.search && !url.hash &&
  /^\/uploads\/[A-Za-z0-9][A-Za-z0-9/_-]*\.(?:png|jpe?g|webp|gif)$/i.test(path) &&
  !path.includes('..') && !path.includes('//');
 if (!valid) throw error('INVALID_AVATAR_URL', 'The player avatar returned by the service is invalid.');
 return url.href;
}

// Only a public profile URL for the exact searched UID on the provider's own
// origin is ever rendered; anything else is dropped rather than linked.
export function validateProfileUrl(value, uid) {
 if (value === undefined || value === null || value === '') return null;
 if (typeof value !== 'string' || value.length > 512 || /[\x00-\x1f\x7f]/.test(value)) return null;
 let url;
 try { url = new URL(value); } catch { return null; }
 if (url.protocol !== 'https:' || url.origin !== ORIGIN || url.username || url.password || url.search || url.hash) return null;
 const match = url.pathname.match(/^\/[a-z]{2}(?:-[A-Z]{2})?\/profile\/([0-9]{8,20})\/?$/i);
 if (!match || match[1] !== uid) return null;
 return url.href;
}

function optionalTimestamp(value) {
 if (value === undefined || value === null || value === '') return null;
 if (typeof value !== 'string' ||
     !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
 const ms = Date.parse(value);
 const date = new Date(ms);
 if (!Number.isFinite(ms) || date.getUTCFullYear() < 2000 || date.getUTCFullYear() > 2100) return null;
 return date.toISOString();
}

// Produces only the ten supported basic fields. Optional or absent fields stay
// null — nothing is estimated, inferred, or borrowed from advanced stats.
export function normalizeBasicProfile(raw, uid) {
 validateFreeFireUid(uid);
 if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
  throw error('INVALID_RESPONSE', 'The player service returned an invalid response.');
 }
 const state = stateOf(raw);
 if (state && state !== 'ready') throw stateError(state, 'preview');
 if (typeof raw.playerId !== 'string' || !/^[0-9]{8,20}$/.test(raw.playerId)) {
  throw error('INVALID_RESPONSE', 'The player service returned an incomplete or invalid profile.');
 }
 if (raw.playerId !== uid) throw error('IDENTITY_MISMATCH', 'The player service returned a different account. Please try again.');
 const nickname = cleanText(raw.nickname, 100);
 if (!nickname) throw error('INVALID_RESPONSE', 'The player service returned an incomplete or invalid profile.');
 const region = cleanText(raw.region, 16);
 if (region !== null && !/^[A-Za-z0-9_-]{1,16}$/.test(region)) {
  throw error('INVALID_RESPONSE', 'The player service returned an invalid response.');
 }
 return Object.freeze({
  playerId: raw.playerId,
  nickname,
  region,
  level: optionalCount(raw.level, 100000),
  likes: optionalCount(raw.likes, 1000000000000),
  avatarUrl: validateAvatarUrl(raw.avatarUrl),
  rank: cleanText(raw.rank, 60),
  rankPoints: optionalCount(raw.rankPoints, 1000000000),
  profileUrl: validateProfileUrl(raw.profileUrl, uid),
  updatedAt: optionalTimestamp(raw.updatedAt)
 });
}

// Full authorized workflow: bootstrap -> profile -> [425 retry | status poll].
// No temporary token is returned, logged, or included in any error message.
export async function fetchBasicProfile(uid, {
 fetchImpl = fetch, timeoutMs = TOTAL_TIMEOUT_MS,
 pollIntervalMs = POLL_INTERVAL_MS, pollMaxWaitMs = POLL_MAX_WAIT_MS, signal
} = {}) {
 validateFreeFireUid(uid);
 const overall = signal ? AbortSignal.any([AbortSignal.timeout(timeoutMs), signal]) : AbortSignal.timeout(timeoutMs);
 try {
  const token = await bootstrap(uid, {fetchImpl, signal: overall});
  let result = await requestPreview(uid, token, {fetchImpl, signal: overall});
  if (result.kind === 'retry425') {
   await abortableSleep(result.retryAfter, overall);
   result = await requestPreview(uid, token, {fetchImpl, signal: overall});
   if (result.kind === 'retry425') {
    throw error('RATE_LIMITED', 'The player service is busy. Please try again in a minute.');
   }
  }
  if (result.kind === 'pending') {
   const statusBody = await pollStatus({
    statusId: result.statusId, pollToken: result.pollToken, fetchImpl, signal: overall,
    intervalMs: pollIntervalMs, maxWaitMs: pollMaxWaitMs
   });
   return normalizeBasicProfile(statusBody.profile && typeof statusBody.profile === 'object' ? statusBody.profile : statusBody, uid);
  }
  return normalizeBasicProfile(result.body, uid);
 } catch (cause) {
  if (overall.aborted) throw error('TIMEOUT', 'The player service took too long to respond. Please try again.');
  if (cause instanceof BasicProfileError) throw cause;
  console.error('Basic profile provider connection failed.');
  throw error('PROVIDER_UNAVAILABLE', 'The player service could not be reached from this server. Please try again later.');
 }
}

// Coalesces concurrent requests; caching is opt-in (default off) because the
// provider has not granted explicit caching permission.
export function createBasicProfileService({
 fetchImpl = fetch, timeoutMs = TOTAL_TIMEOUT_MS, ttlMs = 0,
 pollIntervalMs = POLL_INTERVAL_MS, pollMaxWaitMs = POLL_MAX_WAIT_MS,
 clock = Date.now, maxEntries = 250, signal
} = {}) {
 const cache = new Map(), pending = new Map();
 return async uid => {
  validateFreeFireUid(uid);
  const entry = cache.get(uid);
  if (entry && clock() - entry.at < ttlMs) return {profile: entry.profile, fetchedAt: entry.at, cached: true};
  if (entry) cache.delete(uid);
  if (pending.has(uid)) return pending.get(uid);
  if (pending.size >= 50) throw error('RATE_LIMITED', 'The player service is busy. Please try again in a minute.');
  const task = (async () => {
   const profile = await fetchBasicProfile(uid, {fetchImpl, timeoutMs, pollIntervalMs, pollMaxWaitMs, signal});
   const at = clock();
   if (ttlMs > 0) {
    if (cache.size >= maxEntries) cache.delete(cache.keys().next().value);
    cache.set(uid, {profile, at});
   }
   return {profile, fetchedAt: at, cached: false};
  })();
  pending.set(uid, task);
  try { return await task; } finally { pending.delete(uid); }
 };
}

const IMAGE_TYPES = {
 'image/png': bytes => bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47,
 'image/jpeg': bytes => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
 'image/gif': bytes => bytes.length >= 6 && (new TextDecoder().decode(bytes.slice(0, 6)) === 'GIF87a' || new TextDecoder().decode(bytes.slice(0, 6)) === 'GIF89a'),
 'image/webp': bytes => bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP'
};

// Server-side image bytes for the same-origin avatar proxy. The URL is always
// taken from a validated normalized profile, never from the client.
export async function fetchAvatarImage(avatarUrl, {fetchImpl = fetch, timeoutMs = REQUEST_TIMEOUT_MS} = {}) {
 const url = validateAvatarUrl(avatarUrl);
 if (!url) throw error('INVALID_AVATAR_URL', 'The player avatar returned by the service is invalid.');
 const signal = AbortSignal.timeout(timeoutMs);
 try {
  const response = await fetchImpl(url, {
   method: 'GET', headers: {Accept: Object.keys(IMAGE_TYPES).join(',')}, redirect: 'error', signal
  });
  if (!response.ok) throw error('PROVIDER_UNAVAILABLE', 'The player avatar is unavailable.');
  const contentType = String(response.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase();
  const matches = Object.keys(IMAGE_TYPES).filter(type => type === contentType);
  if (!matches.length) throw error('INVALID_RESPONSE', 'The player avatar is unavailable.');
  const bytes = await readBytes(response, MAX_AVATAR_BYTES);
  if (!IMAGE_TYPES[contentType](bytes)) throw error('INVALID_RESPONSE', 'The player avatar is unavailable.');
  return {bytes, contentType};
 } catch (cause) {
  if (signal.aborted) throw error('TIMEOUT', 'The player avatar timed out.');
  if (cause instanceof BasicProfileError) throw cause;
  console.error('Basic profile avatar connection failed.');
  throw error('PROVIDER_UNAVAILABLE', 'The player avatar is unavailable.');
 }
}

export const BASIC_PROFILE_HTTP_STATUS = Object.freeze({
 INVALID_UID: 400,
 AUTHORIZATION_UNAVAILABLE: 503,
 AUTHORIZATION_FAILED: 502,
 PLAYER_NOT_FOUND: 404,
 RATE_LIMITED: 429,
 TIMEOUT: 504,
 PROVIDER_UNAVAILABLE: 503,
 INVALID_RESPONSE: 502,
 INVALID_AVATAR_URL: 502,
 IDENTITY_MISMATCH: 502,
 FEATURE_DISABLED: 503
});

export const BASIC_PROFILE_USER_MESSAGES = Object.freeze({
 INVALID_UID: 'Enter a numeric Free Fire UID of 8 to 20 digits.',
 AUTHORIZATION_UNAVAILABLE: 'Basic profile authorization is currently unavailable. Please try again later.',
 AUTHORIZATION_FAILED: 'Basic profile authorization failed. Please try again later.',
 PLAYER_NOT_FOUND: 'Player not found.',
 RATE_LIMITED: 'The player service is busy. Please try again in a minute.',
 TIMEOUT: 'The player service took too long to respond. Please try again.',
 PROVIDER_UNAVAILABLE: 'The player service is temporarily unavailable. Please try again later.',
 INVALID_RESPONSE: 'The player service returned an incomplete or invalid profile.',
 INVALID_AVATAR_URL: 'The player avatar returned by the service is invalid.',
 IDENTITY_MISMATCH: 'The player service returned a different account. Please try again.',
 FEATURE_DISABLED: 'Basic Player Profile is currently unavailable.'
});
