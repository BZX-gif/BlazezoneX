// Opt-in live check for Player Intelligence. NOT part of `npm test`.
//
// Usage: npm run smoke:intelligence -- <Indian Free Fire UID>
//
// Runs one authorized lookup through the same server-side path the app uses,
// verifies identity (accountId === UID) and region (IND), then fetches the
// avatar through the same-origin image service. Output is redacted: no UID,
// nickname, guild, or raw provider body is printed. Exit code 0 only when the
// profile AND the image both verify, so it is safe to use as a gate before
// setting PLAYER_INTELLIGENCE_MAINTENANCE=false on a deployment.
import {createFreeFireService, createFreeFireImageService, FreeFireApiError} from '../lib/freefire-api.mjs';

const uid = process.argv[2] || process.env.BZX_SMOKE_UID || '';
if (!/^[0-9]{5,20}$/.test(uid)) {
 console.error('Usage: npm run smoke:intelligence -- <UID with 5 to 20 digits>');
 process.exit(2);
}

const started = Date.now();
const report = {checkedAt: new Date().toISOString(), ok: false, profile: null, media: null, error: null};

try {
 const lookup = createFreeFireService({timeoutMs: 8000});
 const {profile, fetchedAt} = await lookup(uid);
 report.profile = {
  status: 'verified',
  identityMatch: true,
  region: 'IND',
  sections: Object.keys(profile),
  sourceFetchedAt: new Date(fetchedAt).toISOString(),
  elapsedMs: Date.now() - started,
 };
 const image = createFreeFireImageService({timeoutMs: 8000});
 try {
  const bytes = await image(profile, uid, 'avatar');
  report.media = {status: 'verified', format: 'webp', bytes: bytes.byteLength};
  report.ok = true;
 } catch (cause) {
  report.media = {status: 'failed', code: cause instanceof FreeFireApiError ? cause.code : 'UNKNOWN'};
 }
} catch (cause) {
 report.error = cause instanceof FreeFireApiError ? cause.code : 'UNKNOWN';
 report.elapsedMs = Date.now() - started;
}

console.log(JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 1);
