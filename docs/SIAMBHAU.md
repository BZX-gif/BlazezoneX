# Siambhau Free Fire API — isolated provider investigation

**Branch:** `arena/d8afb619-blazezonex`
**Status:** adapter built and tested; **inactive**, not imported by the app, maintenance gate untouched.
**Live verification:** **blocked — no `SIAMBHAU_API_KEY` is configured** in this workspace or in the Vercel project.

---

## 1. Summary

| Question | Answer |
|---|---|
| Is the API key configured? | **No.** Not in the sandbox environment, not in `process.env`, no `.env` file, and it is absent from the Vercel project `blazezonex` environment variables (production). |
| Was the profile endpoint verified live? | **No.** Without a key an authenticated profile response cannot be obtained, and the unauthenticated/placeholder requests returned nothing readable through the only available egress path. No authentication, Cloudflare, or rate-limit mechanism was bypassed. |
| Was the stats endpoint verified live? | **No.** Documented parameters were read from the provider's own documentation; nothing was invented or sent. |
| Is the adapter safe to review? | **Yes.** Transport, validation, error mapping, redaction, timeout and rate-limit behaviour are implemented and covered by 18 tests. |
| Does it change anything live? | **No.** `server.mjs`, `lib/freefire-api.mjs`, `public/app.js`, the Player Intelligence routes and the maintenance gate are byte-identical to `main`. |

### What is genuinely verified vs. what is not

| Item | Evidence |
|---|---|
| Provider documentation index is live | `GET https://freefireapi.cv/` returned a JSON index (API v8.0, 20 API groups, 45 endpoints) via the text reader. |
| `/freefireinfo` group page is live | Returned JSON: `status: "online"` and the endpoint list including `/freefireinfo/bhau`, `/freefireinfo/stats`, `/freefireinfo/bhau2`, `/freefireinfo/bhau3`, `/freefireinfo/levelinfo`, `/freefireinfo/refresh`. |
| Documented parameters | `uid`, `region`, `key` for both endpoints; `gamemode=br|cs` and `matchmode=RANKED` for stats. |
| Profile response shape | **Unverified.** No authenticated response observed. |
| Stats response shape | **Unverified.** |
| Rate limits | **Unverified.** No documented numbers; no live header observed. |

---

## 2. Phase 1 — existing architecture (unchanged)

| Concern | Where it lives | Consequence for this work |
|---|---|---|
| Provider transport | `lib/freefire-api.mjs` (`defaultProvider`, `fetchIndianProfile`) | Left untouched. A *separate* module was added instead of a second code path inside it. |
| Provider seam | `defaultProvider = {id, request, classify, normalize}` injected through `createFreeFireService({provider})` | Proves the app already supports a second provider without editing the first. The Siambhau adapter mirrors this interface so a cut-over is a constructor argument, not a rewrite. |
| UID validation | `validateFreeFireUid` — 5–20 digits, string only | Re-implemented identically in the adapter (no import, so the existing module stays independent). A test pins the same rule. |
| Region validation | `basicInfo.region` must equal `IND`, else `REGION_MISMATCH` (HTTP 422) | Adapter accepts only `IND` (`SUPPORTED_REGIONS`), same outward semantics. |
| Response normalization | Section allowlist `['basicInfo','clanBasicInfo',…]` + recursive `publicValue` scrubbing | Adapter re-uses the same *policy* (allowlisted sections, credential-name and credential-URL scrubbing) with its own implementation. |
| Error taxonomy | `FreeFireApiError` codes mapped to HTTP in `server.mjs` | Adapter keeps the shared codes (`PROVIDER_UNAVAILABLE`, `RATE_LIMITED`, `INVALID_UID`, `TIMEOUT`, `MALFORMED_RESPONSE`) and adds provider-specific ones. |
| Maintenance mode | `parseMaintenanceFlag` + `INTELLIGENCE_MAINTENANCE`; production defaults **ON** | Not touched. Default remains ON. |
| UI contract | `public/app.js` → `renderIntelligence` expects `basicInfo` + optional sections | This is why normalization is fail-closed: no field mapping is guessed before a live capture proves the names. |
| Test conventions | `node:test`, synthetic `Response` doubles, no live calls, `tests/fixtures/` for sanitized captures | Followed exactly: every test is offline, and no fixture pretends to be a live payload. |
| Existing route throttle | 30 req/min per socket address on `/api/player-intelligence` | Not touched; the adapter additionally coalesces and caches briefly so a cut-over cannot multiply provider calls. |

**Files that would need modification to actually activate the provider (not done, pending approval):**

1. `server.mjs` — pass a Siambhau-backed service into the two intelligence routes (one constructor argument today).
2. `lib/freefire-api.mjs` — *not required*; the seam already exists. A cut-over should prefer adding `server.mjs` wiring only.
3. `public/app.js` — *not required* if the normalized profile uses the same section names; required only if the provider's field names differ.
4. `.env.example` / `README.md` — configuration documentation (env example updated here already).

---

## 3. Phase 2 — key configuration and profile verification

### 3.1 Key status

`SIAMBHAU_API_KEY` is **not configured**:

- no `.env` file in the repository (`.gitignore` excludes `.env`);
- `process.env.SIAMBHAU_API_KEY` is undefined in this workspace;
- the Vercel project `blazezonex` (project id `prj_tcLmTSHKsQHl9AbwS3BpvXFR5vP7`, production target) has exactly these variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `APP_ORIGIN`, `DATABASE_URL`, `DATABASE_CA_CERT`, `ADMIN_EMAIL`. No Siambhau variable exists.

### 3.2 How to configure it (never paste the key into chat)

**Locally**

```bash
# 1. create the gitignored env file (it is already in .gitignore)
printf 'SIAMBHAU_API_KEY=%s\n' 'YOUR_KEY' > .env    # or edit .env by hand

# 2. load it into the shell, then run the opt-in check
set -a; . ./.env; set +a
npm run smoke:siambhau -- 2808126484
```

The script prints a redacted structure report and exits `0` only when the
profile and all three documented stats calls succeed. Add `--with-values` to
also print the profile values for your own UID.

**Vercel**

1. Project → **Settings** → **Environment Variables** → **Add**.
2. Key `SIAMBHAU_API_KEY`, value = the provider key, **type: Sensitive**,
   targets: **Production** and **Preview** (add Development too if you use
   `vercel dev`).
3. **Redeploy** — existing deployments do not receive new variables.
4. Verify without exposing the secret: hit `/intelligence` in a preview or run
   the smoke script from a machine that has the key.

Never commit the key, never inline it in `public/`, and never echo it in a
terminal that is being screen-shared.

### 3.3 What was actually observed

| Probe | Result |
|---|---|
| Direct `curl` to `https://freefireapi.cv` from the workspace | `SSL_ERROR_SYSCALL` at connect — this sandbox only permits egress to a small allowlist (GitHub, npm, PyPI). No HTTP status obtainable. |
| `GET /` via the public text reader | 200, JSON index (see §1). |
| `GET /freefireinfo` via the reader | 200, JSON with `status: "online"` and the endpoint catalogue. |
| `GET /freefireinfo/bhau?uid=2808126484&region=IND` (no key) | No readable response — the reader reported a fetch failure, so status, content-type and body are **unknown**. |
| Same request with an obviously invalid placeholder key (one request, no brute force) | Identical failure. Nothing was retried or escalated. |
| `GET /freefireinfo/stats?…&gamemode=br&matchmode=RANKED` (no key) | No readable response. |

**Conclusion:** the provider's API path does not serve non-browser/relay clients a
JSON contract we can inspect, so HTTP status, content type, response keys, UID
echo, nickname/level/EXP/likes, BR/CS ranks, guild, pet, avatar, equipped skills
and credit score **cannot be confirmed from this environment**.
No attempt was made to defeat that refusal (no spoofed browser headers, no
Cloudflare solving, no key guessing).

> **Reliability warning worth carrying into review:** this repository previously
> shipped and then removed a different provider feature (PR #70) precisely because
> that provider's Cloudflare layer blocked Vercel's serverless egress with a 403
> challenge. `freefireapi.cv` is also fronted by an edge that refuses this
> environment. **Before any activation, the profile call must succeed from the
> Vercel runtime itself**, not only from a laptop.

---

## 4. Phase 3 — stats endpoint

Documented in the provider's own `/freefireinfo` page (quoted, not inferred):

| Purpose | Documented path |
|---|---|
| Default stats | `/freefireinfo/stats?uid=…&region=…&key=…` |
| CS ranked | `/freefireinfo/stats?uid=…&region=…&gamemode=cs&matchmode=RANKED&key=…` |
| BR ranked | `/freefireinfo/stats?uid=…&region=…&gamemode=br&matchmode=RANKED&key=…` |

Supported values as documented: `gamemode` ∈ {`br`, `cs`}, `matchmode` ∈ {`RANKED`}.

The adapter (`validateStatsOptions`) accepts **only** those values and forwards
nothing else; anything else is refused locally with `INVALID_PARAM` before a
request is made. Undocumented parameters are not supported and were not tested.

Whether the stats payload can feed the existing Player Intelligence interface is
**undetermined**: the interface renders profile sections (`basicInfo`,
`clanBasicInfo`, `petInfo`, …), and the stats payload's shape has never been
observed. `fetchStats` therefore returns the transport-scrubbed body plus a
redacted `shape` report, and makes no compatibility claim. The existing UI
already states that match statistics are not provided by the profile response
and are not estimated — that statement stays true.

---

## 5. Phase 4 — the isolated adapter

`lib/siambhau-api.mjs` — self-contained, no imports from the app, importing it
changes nothing.

**Transport**

- `GET https://freefireapi.cv/freefireinfo/bhau` and `/freefireinfo/stats`.
- Key read **only** from `process.env.SIAMBHAU_API_KEY` (`apiKeyFromEnv`), trimmed,
  rejected when empty/whitespace/control characters/over 512 chars.
- `redirect: 'error'` — the key is in the query string, so a redirect could hand
  it to another host.
- `AbortSignal.timeout` on every request (default 8 s), 256 KB body cap, fatal
  UTF-8 decode, strict `JSON.parse`.
- No automatic retries: a failed lookup returns a code, and the caller (or the
  user) decides. This is the rate-limit-respecting choice.

**Secrets**

- No error message contains a key, a URL, a UID or provider body text; messages
  are static strings.
- Transport failures log exactly `Siambhau upstream request failed (CODE).` with a
  bounded symbol code (`ECONNRESET`) or `UNKNOWN`.
- `describeShape()` reports key names and JSON types only — never values — so a
  capture can be reviewed safely.
- Credential-looking keys (`token`, `secret`, `key`, `password`, `jwt`, …) and
  credential-looking URL values are stripped before anything is returned.

**Status → code mapping**

| Upstream | Code | Outward HTTP (via `httpStatusFor`) |
|---|---|---|
| 400 / 422 | `MALFORMED_RESPONSE` | 502 |
| 401 | `PROVIDER_AUTH_FAILED` | 503 |
| 403 (Cloudflare interstitial) | `PROVIDER_BLOCKED` | 503 |
| 403 (plain) | `PROVIDER_AUTH_FAILED` | 503 |
| 404 | `ENDPOINT_NOT_FOUND` | 503 |
| 429 | `RATE_LIMITED` (+ `Retry-After` seconds when parseable) | 429 |
| 500 / 502 / 503 / 504 / other | `PROVIDER_UNAVAILABLE` | 503 |
| abort | `TIMEOUT` | 504 |
| non-JSON / oversized / bad UTF-8 / empty | `MALFORMED_RESPONSE` | 502 |
| 200 body that is a provider error envelope | `PROVIDER_UNAVAILABLE` | 503 |
| 200 body with no verifiable identity | `MALFORMED_RESPONSE` | 502 |
| identity ≠ requested UID | `IDENTITY_MISMATCH` | 502 |
| region ≠ IND | `REGION_MISMATCH` | 422 |
| no verified mapping | `SCHEMA_UNVERIFIED` | 503 |

`PLAYER_NOT_FOUND` stays **reserved and unreachable** — an outage is never shown
to a player as "this account does not exist".

**Normalization is fail-closed on purpose.** `normalizeProfile()` requires an
explicit, reviewed `mapping` (`EMPTY_MAPPING` is the default):

```js
const mapping = {
  verified: true,                     // set only after a live capture review
  identity: 'basicInfo.accountId',    // path to the account id, proven live
  region:   'basicInfo.region',       // path to the region, proven live
  sections: [{from: 'basicInfo', to: 'basicInfo'}, {from: 'clanBasicInfo', to: 'clanBasicInfo'}]
};
```

Until that mapping exists, a valid response raises `SCHEMA_UNVERIFIED` instead of
inventing fields, guessing an identity path, or rendering a half-empty card. This
is the direct implementation of "do not assume undocumented response fields".

**Caching / rate limits.** `createService()` coalesces concurrent lookups for the
same UID, keeps at most 100 entries for 60 s in memory, caps 25 in-flight
requests (further callers get `RATE_LIMITED`), and never serves an expired entry
when a refresh fails. Nothing is written to disk, the database or Supabase.

---

## 6. Phase 5 — tests

`tests/siambhau-api.test.mjs` — 18 offline tests, all passing:

successful profile (key sent server-side, never returned) · invalid UID (10 shapes,
zero network calls) · missing API key (`{}`, `''`, `'   '`, numeric, `undefined`,
oversized, embedded whitespace) · invalid and unsupported regions · 401/403/404
authentication and block mapping · Cloudflare challenge detection · 429 with and
without `Retry-After` · timeout/abort · malformed JSON, empty, `null`, array,
oversized, invalid UTF-8 · missing optional sections plus private-field scrubbing ·
UID mismatch (string and numeric) and region mismatch · provider unavailable for
500/502/503/504/418 and 200-with-error bodies, with a `PLAYER_NOT_FOUND` guard ·
log redaction (no UID, key, URL or exception text) · fail-closed normalization ·
stats parameter validation (documented values only, refusals never reach the
provider) · `describeShape` redaction · capture probe · service coalescing/caching/
stale-safety · **isolation test** asserting `server.mjs`, `lib/freefire-api.mjs`,
`public/app.js` and `database.mjs` contain no reference to Siambhau or
`freefireapi.cv`.

Full suite: **140 tests, 140 pass, 0 fail** (`npm test`). Lint: **clean**
(`npm run lint`, which now also checks the two new files automatically).

---

## 7. Phase 6 — readiness

**Ready for review:** the adapter, tests, smoke script and this document.
**Not ready for production, and not activated:** no live profile has ever been
retrieved, so the mapping is empty and any call through the app would return
`SCHEMA_UNVERIFIED`.

To finish verification, in order:

1. Set `SIAMBHAU_API_KEY` locally (never in chat) and run
   `npm run smoke:siambhau -- 2808126484 --with-values`.
2. Confirm from that report: HTTP success, UID echo, nickname/level/EXP/likes,
   BR and CS rank fields, guild, pet, avatar/skill fields, credit score, and the
   stats shapes for `br/RANKED` and `cs/RANKED`.
3. Repeat from the Vercel runtime (a preview deployment with the variable set).
   If the edge blocks serverless egress, the integration is not viable regardless
   of the key — do not attempt to defeat the edge.
4. Only then fill in `mapping` and add a sanitized fixture + normalization tests.
5. Only after that: wire it as a second provider and ask for approval to lift
   maintenance.

---

## 8. Files created or modified

**Created**

- `lib/siambhau-api.mjs` — the isolated adapter (transport, validation, error
  mapping, redaction, shape capture, fail-closed normalization, service wrapper).
- `tests/siambhau-api.test.mjs` — 18 offline tests.
- `scripts/siambhau-smoke.mjs` — opt-in live probe (never run by `npm test`).
- `docs/SIAMBHAU.md` — this document.

**Modified (documentation/tooling only, no behaviour change)**

- `.env.example` — added a documented, empty `SIAMBHAU_API_KEY=` entry.
- `package.json` — added the `smoke:siambhau` script.

**Deliberately untouched**

`server.mjs`, `lib/freefire-api.mjs`, `public/app.js`, `public/style.css`,
`README.md`, `vercel.json`, `schema.sql`, `supabase/migrations/*`,
`tests/freefire-api.test.mjs` and the existing fixture. The maintenance gate is
still ON by default in both production entry points.
