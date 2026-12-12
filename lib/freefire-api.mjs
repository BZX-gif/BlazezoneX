// Server-side transport for the user-verified player-info endpoint.
const ENDPOINT = 'https://api2.nftoken.info/player-info';
const MAX_BYTES = 256 * 1024;

export class FreeFireApiError extends Error {
 constructor(code, message) { super(message); this.name = 'FreeFireApiError'; this.code = code; }
}

function error(code, message) { return new FreeFireApiError(code, message); }

// This is a defensive input bound, not a claim about the game's UID range.
export function validateFreeFireUid(uid) {
 if (typeof uid !== 'string' || !/^[0-9]{1,20}$/.test(uid)) {
  throw error('INVALID_UID', 'Enter a numeric Free Fire UID of at most 20 digits.');
 }
 return uid;
}

async function readBytes(response, maxBytes = MAX_BYTES) {
 const advertised = response.headers.get('content-length');
 if (advertised && Number(advertised) > maxBytes) throw error('MALFORMED_RESPONSE', 'The player service returned an invalid response.');
 if (!response.body) throw error('MALFORMED_RESPONSE', 'The player service returned an invalid response.');
 const reader = response.body.getReader();
 const chunks = []; let size = 0;
 try {
  while (true) {
   const {done, value} = await reader.read();
   if (done) break;
   size += value.byteLength;
   if (size > maxBytes) {
    await reader.cancel().catch(() => {});
    throw error('MALFORMED_RESPONSE', 'The player service returned an invalid response.');
   }
   chunks.push(value);
  }
 } finally { reader.releaseLock(); }
 const bytes = new Uint8Array(size); let offset = 0;
 for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
 return bytes;
}

async function readLimited(response) {
 try { return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(await readBytes(response))); }
 catch (cause) { if (cause instanceof FreeFireApiError) throw cause; throw error('MALFORMED_RESPONSE', 'The player service returned an invalid response.'); }
}

// Keep only public profile sections; never forward credentials or private contact fields.
const SECTIONS = ['basicInfo','clanBasicInfo','captainBasicInfo','profileInfo','socialInfo','petInfo','creditScoreInfo','mediaInfo','diamondCostRes'];
const PRIVATE_KEY = /password|passwd|token|secret|authorization|cookie|credential|email|phone|mobile|private|jwt|bearer/i;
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

export function normalizeIndianProfile(data, uid) {
 validateFreeFireUid(uid);
 const basic = data?.basicInfo;
 if (!data || typeof data !== 'object' || Array.isArray(data) || data.error ||
     !basic || typeof basic !== 'object' || Array.isArray(basic) ||
     typeof basic.nickname !== 'string' || !basic.nickname.trim() ||
     typeof basic.region !== 'string' ||
     !((typeof basic.accountId === 'string' && /^[0-9]+$/.test(basic.accountId)) ||
       (typeof basic.accountId === 'number' && Number.isSafeInteger(basic.accountId) && basic.accountId >= 0))) {
  throw error('MALFORMED_RESPONSE', 'The player service returned an incomplete or invalid profile.');
 }
 if (String(basic.accountId) !== uid) throw error('IDENTITY_MISMATCH', 'The player service returned a different account. Please try again.');
 if (basic.region.toUpperCase() !== 'IND') throw error('REGION_MISMATCH', 'This player is not on the Indian server.');
 const result = Object.create(null);
 for (const section of SECTIONS) {
  const value = data[section];
  if (value && typeof value === 'object' && !Array.isArray(value)) result[section] = publicValue(value);
 }
 return result;
}

export async function fetchIndianProfile(uid, {fetchImpl = fetch, timeoutMs = 8000} = {}) {
 validateFreeFireUid(uid);
 const url = new URL(ENDPOINT);
 url.searchParams.set('uid', uid);
 const signal = AbortSignal.timeout(timeoutMs);
 try {
  const response = await fetchImpl(url, {method: 'GET', headers: {'Accept': 'application/json'}, redirect: 'error', signal});
  if (response.status === 429) throw error('RATE_LIMITED', 'The player service is busy. Please try again later.');
  if (response.status === 400) throw error('UPSTREAM_REJECTED', 'The player service rejected this request. Check the UID and try again.');
  // The provider documents 500 for both bad UIDs and service failures.
  if (!response.ok) throw error('UPSTREAM_UNAVAILABLE', 'The player service is unavailable. Please try again later.');
  return normalizeIndianProfile(await readLimited(response), uid);
 } catch (cause) {
  if (signal.aborted) throw error('TIMEOUT', 'The player service took too long to respond. Please try again.');
  if (cause instanceof FreeFireApiError) throw cause;
  // Preserve a safe transport error code in server logs without logging a UID,
  // response body, URL, or arbitrary exception text.
  const code = cause?.cause?.code;
  const safeCode = typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,39}$/.test(code) ? code : 'UNKNOWN';
  console.error(`Player intelligence upstream connection failed (${safeCode}).`);
  throw error('UPSTREAM_UNAVAILABLE', 'The player service could not be reached from this server. Please try again later.');
 }
}

// Warm-instance cache only. Never serve expired data on upstream failure.
export function createFreeFireService({fetchImpl = fetch, timeoutMs = 8000, ttlMs = 300000, clock = Date.now, maxEntries = 250} = {}) {
 const cache = new Map(), pending = new Map();
 return async uid => {
  validateFreeFireUid(uid);
  const entry = cache.get(uid);
  if (entry && clock() - entry.at < ttlMs) return {profile: entry.profile, fetchedAt: entry.at, cached: true};
  if (entry) cache.delete(uid);
  if (pending.has(uid)) return pending.get(uid);
  // Prevent unbounded concurrent work across different UIDs.
  if (pending.size >= 50) throw error('RATE_LIMITED', 'The player service is busy. Please try again later.');
  const task = (async () => {
   const profile = await fetchIndianProfile(uid, {fetchImpl, timeoutMs});
   const at = clock();
   if (cache.size >= maxEntries) cache.delete(cache.keys().next().value);
   cache.set(uid, {profile, at});
   return {profile, fetchedAt: at, cached: false};
  })();
  pending.set(uid, task);
  try { return await task; } finally { pending.delete(uid); }
 };
}

// Accept only the relative provider asset format observed in the supplied live
// response. The client supplies neither a URL nor a hostname to this service.
export function playerMediaUrl(profile, uid, kind) {
 validateFreeFireUid(uid);
 if (!['avatar','banner'].includes(kind)) throw error('INVALID_MEDIA', 'Player image is unavailable.');
 const value = profile?.mediaInfo?.[kind + 'Url'];
 if (typeof value !== 'string' || !value.startsWith('/api/')) throw error('INVALID_MEDIA', 'Player image is unavailable.');
 let url;
 try { url = new URL(value, 'https://api2.nftoken.info'); }
 catch { throw error('INVALID_MEDIA', 'Player image is unavailable.'); }
 if (url.origin !== 'https://api2.nftoken.info' || url.pathname !== `/api/${kind}/${kind}_${uid}.webp` || url.hash ||
     [...url.searchParams.keys()].some(k => !['region','v'].includes(k)) ||
     url.searchParams.getAll('region').length > 1 || url.searchParams.getAll('v').length > 1 ||
     (url.searchParams.has('region') && url.searchParams.get('region') !== 'IND') ||
     (url.searchParams.has('v') && !/^[a-z0-9._-]{1,100}$/i.test(url.searchParams.get('v')))) {
  throw error('INVALID_MEDIA', 'Player image is unavailable.');
 }
 return url;
}

export function createFreeFireImageService({fetchImpl = fetch, clock = Date.now, ttlMs = 300000, timeoutMs = 8000} = {}) {
 const cache = new Map(), pending = new Map();
 let cacheSize = 0;
 const CACHE_LIMIT = 16 * 1024 * 1024, IMAGE_LIMIT = 2 * 1024 * 1024;
 return async (profile, uid, kind) => {
  const url = playerMediaUrl(profile, uid, kind), key = url.href;
  const hit = cache.get(key);
  if (hit && clock() - hit.at < ttlMs) return hit.bytes;
  if (hit) { cacheSize -= hit.bytes.byteLength; cache.delete(key); }
  if (pending.has(key)) return pending.get(key);
  if (pending.size >= 25) throw error('RATE_LIMITED', 'Player images are temporarily busy.');
  const task = (async () => {
   const signal = AbortSignal.timeout(timeoutMs);
   try {
    const response = await fetchImpl(url, {method:'GET', headers:{Accept:'image/webp'}, redirect:'error', signal});
    if (!response.ok) throw error('UPSTREAM_UNAVAILABLE', 'Player image is unavailable.');
    const bytes = await readBytes(response, IMAGE_LIMIT);
    if (bytes.length < 12 || new TextDecoder().decode(bytes.slice(0,4)) !== 'RIFF' || new TextDecoder().decode(bytes.slice(8,12)) !== 'WEBP') throw error('MALFORMED_RESPONSE', 'Player image is unavailable.');
    while ((cacheSize + bytes.byteLength > CACHE_LIMIT || cache.size >= 256) && cache.size) {
     const first = cache.keys().next().value; cacheSize -= cache.get(first).bytes.byteLength; cache.delete(first);
    }
    cache.set(key, {bytes, at:clock()}); cacheSize += bytes.byteLength;
    return bytes;
   } catch (cause) {
    if (signal.aborted) throw error('TIMEOUT', 'Player image timed out.');
    if (cause instanceof FreeFireApiError) throw cause;
    throw error('UPSTREAM_UNAVAILABLE', 'Player image is unavailable.');
   }
  })();
  pending.set(key, task);
  try { return await task; } finally { pending.delete(key); }
 };
}
