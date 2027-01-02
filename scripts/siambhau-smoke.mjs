// Opt-in live verification for the INACTIVE Siambhau adapter. NOT part of
// `npm test`, and not imported by the app.
//
// Usage:
//   SIAMBHAU_API_KEY=... npm run smoke:siambhau -- 2808126484
//   SIAMBHAU_API_KEY=... npm run smoke:siambhau -- 2808126484 --with-values
//
// It performs one profile request plus the three documented stats requests and
// prints a REDACTED structure report (key names and JSON types only), so the
// payload shape can be reviewed before any normalization mapping is written.
// `--with-values` additionally prints the profile values for the operator's own
// authorized UID, which is what Phase 2 of the investigation asks to verify.
//
// The API key and the request URLs are never printed. Exit codes: 0 = every
// probe succeeded, 2 = key not configured or bad usage, 1 = a probe failed
// (only the adapter's error code is printed, never the provider body).
import {probeProfileShape, fetchStats, SiambhauApiError} from '../lib/siambhau-api.mjs';

const args = process.argv.slice(2);
const withValues = args.includes('--with-values');
const uid = args.find(arg => !arg.startsWith('--')) || process.env.BZX_SMOKE_UID || '';

if (!/^[0-9]{5,20}$/.test(uid)) {
 console.error('Usage: npm run smoke:siambhau -- <UID with 5 to 20 digits> [--with-values]');
 process.exit(2);
}

if (!process.env.SIAMBHAU_API_KEY || !process.env.SIAMBHAU_API_KEY.trim()) {
 console.error([
  'SIAMBHAU_API_KEY is not configured for this process.',
  '',
  'Local:  add SIAMBHAU_API_KEY=... to .env (gitignored), then',
  '        set -a; . ./.env; set +a; npm run smoke:siambhau -- <UID>',
  'Vercel: Project -> Settings -> Environment Variables -> add SIAMBHAU_API_KEY',
  '        (type: sensitive; targets: production and preview), then redeploy.',
  '',
  'Never paste the key into chat, a commit, a log, or a client-side file.'
 ].join('\n'));
 process.exit(2);
}

const code = cause => (cause instanceof SiambhauApiError ? cause.code : 'UNKNOWN');
const started = process.hrtime.bigint();
const since = at => Math.round(Number(process.hrtime.bigint() - at) / 1e6);

async function probe(run) {
 const at = process.hrtime.bigint();
 try {
  return {status: 'ok', elapsedMs: since(at), value: await run()};
 } catch (cause) {
  return {status: 'failed', elapsedMs: since(at), error: code(cause)};
 }
}

const report = {checkedAt: new Date().toISOString(), ok: false, profile: null, stats: [], keyPresent: true};

// ── Profile ────────────────────────────────────────────────────────────────
const profile = await probe(() => probeProfileShape(uid));
if (profile.status === 'ok') {
 const {shape, raw} = profile.value;
 report.profile = {
  status: 'ok',
  elapsedMs: profile.elapsedMs,
  topLevelKeys: Object.keys(shape),
  shape,
  ...(withValues ? {values: raw} : {})
 };
} else {
 report.profile = {status: 'failed', elapsedMs: profile.elapsedMs, error: profile.error};
}

// ── Stats (documented parameters only) ─────────────────────────────────────
for (const [label, options] of [['default', {}], ['br/RANKED', {gamemode: 'br', matchmode: 'RANKED'}], ['cs/RANKED', {gamemode: 'cs', matchmode: 'RANKED'}]]) {
 const result = await probe(() => fetchStats(uid, options));
 report.stats.push({
  params: label,
  status: result.status,
  elapsedMs: result.elapsedMs,
  ...(result.status === 'ok' ? {shape: result.value.shape} : {error: result.error})
 });
}

report.ok = report.profile.status === 'ok' && report.stats.every(entry => entry.status === 'ok');
console.log(JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 1);
