# BlazeZoneX — Player Intelligence 2.0: Phase 1 Audit

**Date of live probes:** 2026-12-24, ~15:42–15:48 UTC  
**Branch:** `arena/e293ff32-blazezonex`  
**Scope:** Read-only diagnosis of the Free Fire Player Intelligence data provider, its response schema, failure classification, and fallback candidates. **No application code, auth, database, tournament, or UI behavior was changed. No commits or pushes were made.**

---

## 1. Executive summary

| Question | Evidence-based answer |
|---|---|
| Is the primary provider currently returning valid Indian player profiles? | **No.** Every live profile probe on 2026-12-24 returned HTTP **502** or **503** with JSON error bodies. No successful profile payload was observed during this audit window. |
| Which documented endpoints still exist? | Only `/player-info` responds with the provider's JSON application contract (400/502/503). `/get`, `/checkbanned` (with documented `id` or `uid`), and `/check_key` returned **404** Flask HTML "Not Found". |
| Does the current normalizer match observed responses? | It matches the **historical, user-supplied sanitized live `basicInfo` fixture** and the current frontend, but **not** the legacy `AccountInfo` / `AccountName` / `AccountRegion` schema in the API's own README. No live successful response exists in this audit to re-verify `basicInfo` field presence. `AccountID` was not observed in any authoritative documented response. |
| Can an upstream failure be misreported as `PLAYER_NOT_FOUND`? | **Not in the current code** — `PLAYER_NOT_FOUND` is never emitted. However, upstream 400s are surfaced as `UPSTREAM_REJECTED` → HTTP 400 with "Check the UID and try again", and upstream guest-auth 429s are flattened to `UPSTREAM_UNAVAILABLE` → HTTP 503. Both need finer classification. |
| Is `duyvinh09/FreeFireInfoSite` a viable legal/reliable fallback? | **No.** Its documented public deployment `ffdvinh09-info.vercel.app` returns Vercel `404 DEPLOYMENT_NOT_FOUND`; the repo has **no license**, bundles hardcoded Garena guest credentials, uses Garena internal endpoints, runs with `debug=True`, exposes an unauthenticated `/refresh`, and targets stale `OB49`. |
| Recommended primary / fallback | **Primary:** retain `https://api2.nftoken.info/player-info` (only documented no-key endpoint with an observed `basicInfo` profile schema), **keep the existing maintenance gate enabled** until live production lookups succeed. **Fallback:** **none approved** — do not integrate any of the tested unofficial alternatives; add a provider-agnostic adapter seam for a future legally cleared, tested provider. |

Current checkout state: `INTELLIGENCE_MAINTENANCE = true` in `server.mjs:266`. The `/intelligence` page shows "Under maintenance." and both intelligence API routes return `503`. The baseline `npm test` run yields **73 pass / 10 fail**, with all 10 failures attributable to that maintenance gate (the page/route tests expect the live scan form or 400/200 responses). The 11 non-HTTP tests in `tests/freefire-api.test.mjs` pass on synthetic fixtures.

---

## 2. Files inspected

Application / tests / docs:

- `lib/freefire-api.mjs` — transport, UID validation, normalizer, bounded reader, public-field scrubbing, warm-instance cache/coalescing, media URL allowlist and image proxy service.
- `tests/freefire-api.test.mjs` — 13 unit/HTTP tests, all driven by synthetic doubles and one sanitized fixture.
- `tests/fixtures/freefire-profile.sanitized.json` — sanitized, user-supplied **historical** live response (UID `2808126484`, `region: IND`, nickname/guild/captain redacted). Used as an authorized test identity.
- `server.mjs` — `/intelligence` page (lines 743–747), `/api/player-intelligence` and `/api/player-intelligence-image` routes (lines 315–343), `INTELLIGENCE_MAINTENANCE` gate (line 266), error-code → HTTP-status map (line 341), per-socket-address throttle (lines 322–328), request deadline guard (line 276).
- `public/app.js` — intelligence form/SPA handling (lines 687–890), `renderIntelligence`, UID links, same-origin image proxy URLs.
- `README.md` (Player Intelligence section, lines 71–79), `docs/DELIVERY.md`, `docs/DESIGN.md`, `.env.example`, `vercel.json` (`bom1` region), `package.json`, `.gitignore`.
- `tests/deployment.test.mjs`, `tests/uid-links.test.mjs`, `tests/loading-resilience.test.mjs` — route/browser expectations and integration surface.

External documentation / source inspected (read-only):

- `https://api2.nftoken.info/` — provider landing page ("FREE FIRE INFO API", "API Protocol (OB55 v2.2.0)", "Try UIDs: 4422076728 338277714 3686689562", "Developed by refatbd").
- `github.com/ravi252/Freefireapi` — `README.md`, the published no-key API documentation for `api2.nftoken.info` (endpoint list, parameters, legacy response examples, supported regions, error table).
- `github.com/duyvinh09/FreeFireInfoSite` — `README.md`, `app.py`, `requirements.txt`, `vercel.json`, `accounts.txt` (cloned shallow to `/tmp`, not added to this repository).
- `github.com/refatbd/free-fire-info-starter` and `github.com/refatbd/FreeFireInfoSite` — related projects by the same developer, inspected to establish the modern `basicInfo` schema and provenance of `/api/avatar` / `/api/banner` assets.

---

## 3. Test methodology and boundaries

1. **Sandbox egress:** direct `curl`/`fetch` to `api2.nftoken.info` and `ffdvinh09-info.vercel.app` fails at TLS (`SSL_ERROR_SYSCALL`); only `github.com`, `codeload.github.com`, `api.github.com`, `registry.npmjs.org`, `pypi.org`, `files.pythonhosted.org` are directly reachable from the workspace. Therefore, **no direct origin latency or exact `Content-Type` header measurement was possible from the sandbox**.
2. **Live HTTP observation method:** read-only fetch through the public text reader `https://r.jina.ai/<target URL>` via `fetch_page`, which reports the target's HTTP status in a `Warning: Target URL returned error NNN` line and returns the response body. Direct `fetch_page` on `https://api2.nftoken.info/` succeeded (HTML landing page); direct `fetch_page` on non-2xx API responses failed, consistent with the 502/503 statuses confirmed via the reader. No header-caching bypass, CAPTCHA bypass, Cloudflare bypass, authentication bypass, credential use, or rate-limit bypass was attempted. Only documented, unauthenticated GET parameters (`uid`, documented `id`, documented `region`) were used. `/refresh` was deliberately **not** called because it is a state-changing upstream token refresh.
3. **Authorized test UIDs only:** `2808126484` (UID in this repository's own sanitized fixture and test suite), `4422076728`, `338277714`, and `3686689562` (public "Try UIDs" on the provider homepage and public examples in `duyvinh09/FreeFireInfoSite`'s README). `1` and `abc` were used solely as invalid-input probes. No personal data or credentials were sent or stored.
4. **Local baseline:** `npm ci` (existing lockfile only; `node_modules/` is gitignored) followed by `npm test` and `node --test tests/freefire-api.test.mjs` to record the current test state. No source files were edited.
5. **Honesty about latency:** response-time figures for the origin are **not available**; the reader proxy does not expose origin timing headers. All observed probes returned their error bodies within a normal short proxy round trip (single-digit seconds); no 8 s `TIMEOUT` was observed. Successful-profile latency could not be sampled because no profile was returned.

---

## 4. Documented vs. observed endpoint behavior

### 4.1 Published contract (`ravi252/Freefireapi` README)

| Endpoint | Documented parameters | Documented response |
|---|---|---|
| `GET /player-info` | `uid` required | Legacy `AccountInfo`, `AccountProfileInfo`, `GuildInfo`, `captainBasicInfo`, `creditScoreInfo`, `petInfo`, `socialinfo`; documented `Content-Type: application/json`; errors 400 / 500 with `{"error": ...}` |
| `GET /get` | `uid` required, `region` optional | "Response format is identical to `/player-info`" |
| `GET /checkbanned` | `id` required | `player_id`, `nickname`, `region`, `level`, `is_banned`, `ban_period`, `status` |
| `GET /check_key`, `GET /refresh` | none | key status / token refresh |

Note: the published README is stale relative to the live service. The live `/player-info` returns `{"code": ..., "error": ...}` structured errors, accepts `uid` 5–20 digits plus optional `region`, and the service's own homepage and this repository's historical fixture show a modern `basicInfo`-shaped response.

### 4.2 Live probe log (2026-12-24 UTC)

All responses below are **actual observed responses**, not fixtures. Latency column reflects the sandbox limitation described in §3.

| # | Target (GET) | Status | Content type | Observed body / structure | Response time | Valid profile? | UID / region match |
|---|---|---|---|---|---|---|---|
| 1 | `https://api2.nftoken.info/` | 200 | `text/html` (rendered page) | "FREE FIRE INFO API", "API Protocol (OB55 v2.2.0)", "Try UIDs: 4422076728 338277714 3686689562", "Developed by refatbd"; placeholder `--` values | not measurable | N/A (HTML UI) | N/A |
| 2 | `/player-info?uid=2808126484` | 503 | JSON body (documented `application/json`; header not readable) | `{"code":"LOOKUP_INCOMPLETE","error":"Some login gateways are unavailable. Player lookup could not be completed; try again later or specify a region."}` | not measurable (short proxy round trip) | No | N/A |
| 3 | `/player-info?uid=2808126484` (repeat) | 503 | JSON body | identical `LOOKUP_INCOMPLETE` | not measurable | No | N/A |
| 4 | `/player-info?uid=2808126484&region=IND` | 502 | JSON body | `{"code":"UPSTREAM_HTTP_ERROR","error":"Guest authentication returned HTTP 429. Please try again later."}` | not measurable | No | N/A |
| 5 | `/player-info?uid=2808126484&region=IND` (repeat) | 502 | JSON body | identical `UPSTREAM_HTTP_ERROR` (guest auth 429) | not measurable | No | N/A |
| 6 | `/player-info?uid=2808126484&region=ind` | 502 | JSON body | identical `UPSTREAM_HTTP_ERROR` (guest auth 429); region matching appears case-insensitive | not measurable | No | N/A |
| 7 | `/player-info?uid=4422076728` | 503 | JSON body | `LOOKUP_INCOMPLETE` | not measurable | No | N/A |
| 8 | `/player-info?uid=4422076728&region=BD` | 502 | JSON body | `{"code":"UPSTREAM_HTTP_ERROR","error":"MajorLogin returned HTTP 503. Please try again later."}` | not measurable | No | N/A |
| 9 | `/player-info?uid=338277714&region=IND` | 502 | JSON body | `UPSTREAM_HTTP_ERROR` (guest auth 429) | not measurable | No | N/A |
| 10 | `/player-info?uid=abc` | 400 | JSON body | `{"code":"INVALID_INPUT","error":"UID must contain 5 to 20 digits."}` | not measurable | No | N/A |
| 11 | `/player-info?uid=1` | 400 | JSON body | identical `INVALID_INPUT` | not measurable | No | N/A |
| 12 | `/player-info` (no `uid`) | 400 | JSON body | `{"error":"Please provide UID."}` | not measurable | No | N/A |
| 13 | `/get?uid=2808126484` | 404 | `text/html` (Flask default) | `# Not Found — The requested URL was not found on the server...` | not measurable | No | N/A |
| 14 | `/get?uid=2808126484&region=IND` | 404 | `text/html` | identical Flask "Not Found" | not measurable | No | N/A |
| 15 | `/checkbanned?uid=2808126484` | 404 | `text/html` | identical Flask "Not Found" | not measurable | No | N/A |
| 16 | `/checkbanned?id=2808126484` (documented param) | 404 | `text/html` | identical Flask "Not Found" | not measurable | No | N/A |
| 17 | `/check_key` | 404 | `text/html` | identical Flask "Not Found" | not measurable | No | N/A |
| 18 | `/api/avatar/avatar_2808126484.webp?region=IND` | 502 | JSON body (**not** `image/webp`) | `{"code":"UPSTREAM_HTTP_ERROR","error":"MajorLogin returned HTTP 503. Please try again later."}` | not measurable | No (not an image) | N/A |

**Availability verdict:** `/player-info` responds (does not time out), but 0/7 valid-UID profile attempts returned a profile; 100% returned 502/503. Both auto-region and explicit-region modes failed, with upstream Garena guest authentication / MajorLogin rate limiting (429/503) as the stated cause. The `/get`, `/checkbanned`, and `/check_key` routes documented in the README are no longer deployed. Even the cached-media path failed with an upstream JSON error, so the image proxy has no live WebP source at present.

---

## 5. Response-schema verification against the normalizer

### 5.1 Observed schemas

**A. Live error schema (observed 2026-12-24):**
```json
{ "code": "LOOKUP_INCOMPLETE", "error": "Some login gateways are unavailable. ..." }
{ "code": "UPSTREAM_HTTP_ERROR", "error": "Guest authentication returned HTTP 429. ..." }
{ "code": "UPSTREAM_HTTP_ERROR", "error": "MajorLogin returned HTTP 503. ..." }
{ "code": "INVALID_INPUT", "error": "UID must contain 5 to 20 digits." }
{ "error": "Please provide UID." }
```
There is **no** `basicInfo`, `AccountInfo`, `accountId`, `AccountID`, `nickname`, `AccountName`, `region`, or `AccountRegion` in any live response observed during this audit.

**B. Historical live profile schema (sanitized fixture in `tests/fixtures/freefire-profile.sanitized.json`, user-supplied, not re-observed live today):**
Top-level keys: `basicInfo`, `captainBasicInfo`, `clanBasicInfo`, `creditScoreInfo`, `diamondCostRes`, `mediaInfo`, `petInfo`, `profileInfo`, `socialInfo`.  
`basicInfo` contains `accountId` (string `"2808126484"`), `nickname` (string, redacted), `region` (`"IND"`), plus `level`, `liked`, `exp`, `rank`, `maxRank`, `rankingPoints`, `csRank`, `csMaxRank`, `csRankingPoints`, `seasonId`, `createAt`, `lastLoginAt`, `headPic`, `bannerId`, `title`, `releaseVersion`, etc. `mediaInfo` contains relative paths `/api/avatar/avatar_2808126484.webp?region=IND&v=...` and `/api/banner/banner_2808126484.webp?region=IND&v=...`.

**C. Documented legacy profile schema (`ravi252/Freefireapi` README; never observed live):**
`AccountInfo` with `AccountName`, `AccountRegion`, `AccountLevel`, `AccountEXP`, `AccountLikes`, `AccountCreateTime`, `AccountLastLogin`, `BrMaxRank`, `BrRankPoint`, `CsMaxRank`, `CsRankPoint`, `Title`, `ReleaseVersion`, etc.; `AccountProfileInfo`, `GuildInfo` (`GuildID`, `GuildName`, `GuildOwner`, `GuildLevel`, `GuildMember`, `GuildCapacity`), `captainBasicInfo`, `creditScoreInfo`, `petInfo`, `socialinfo`. No `accountId` or `AccountID` field is present in that documented legacy payload.

**D. Open-source project documentation (`duyvinh09/FreeFireInfoSite` README example; never observed live):**
`basicInfo` with `accountId`, `nickname`, `region`, `level`, `exp`, `rank`, `rankingPoints`, `csRank`, `csRankingPoints`, `createAt`, `lastLoginAt`, `seasonId`, etc., plus `profileInfo`, `clanBasicInfo`, `captainBasicInfo`, `petInfo`, `socialInfo`, `diamondCostRes`, `creditScoreInfo`. This is schema-compatible with the current normalizer, but the project's hosted demo is dead.

### 5.2 Field-by-field comparison

| Field | Current normalizer expects | Observed live (2026-12-24) | Historical fixture | Documented legacy README | Verdict |
|---|---|---|---|---|---|
| `basicInfo` | Required object | Absent (error JSON only) | Present | Absent (`AccountInfo` instead) | Valid for modern schema only; **cannot be live-verified today** |
| `accountId` | `basicInfo.accountId`, digits string or safe integer; must equal requested UID | Absent | `"2808126484"` | Absent | Correct for modern schema; do **not** assume on legacy schema |
| `AccountID` | Not handled | Absent | Absent | Absent | **No observed or documented authoritative response contains `AccountID`** — do not build normalization for it |
| `nickname` | `basicInfo.nickname`, non-empty string | Absent | Present | `AccountInfo.AccountName` (documented only) | Current check is right for modern schema; `AccountName` is documented but unverified live |
| `region` | `basicInfo.region`, must uppercase to `IND` | Absent | `"IND"` | `AccountInfo.AccountRegion` (documented only) | Current check is right for modern schema; `AccountRegion` is documented but unverified live |
| `AccountInfo` / `AccountName` / `AccountRegion` | Not handled | Absent | Absent | Present in stale README | If `/get` or `/player-info` ever reverted to this legacy schema, `normalizeIndianProfile` would throw `MALFORMED_RESPONSE` — **do not add a mapping until an actual documented response with those fields is observed** |

### 5.3 Normalization / classification issues found

1. **Provider error bodies are indistinguishable from malformed profiles.** `normalizeIndianProfile()` rejects `data.error` with `MALFORMED_RESPONSE` (HTTP 502). The live `{"code":"...","error":"..."}` responses are taken care of by HTTP status handling first (`!response.ok` → `UPSTREAM_UNAVAILABLE` / `UPSTREAM_REJECTED`), so they never reach the normalizer today — but any future 200-with-error payload would be misclassified as `MALFORMED_RESPONSE`.
2. **UID-length mismatch between local validation and provider.** `validateFreeFireUid()` accepts 1–20 digits; the live provider returns `400 INVALID_INPUT` for 1–4 digits ("UID must contain 5 to 20 digits"), which `fetchIndianProfile` maps to `UPSTREAM_REJECTED` (HTTP 400, "Check the UID and try again"). Locally invalid UIDs and provider-side UID rejections therefore share an HTTP status and a confusing message.
3. **Upstream rate limiting is misclassified.** Guest-auth HTTP 429 is wrapped by the provider in **502 `UPSTREAM_HTTP_ERROR`**. Current code maps this to `UPSTREAM_UNAVAILABLE` (503) instead of `RATE_LIMITED` (429/503 with retry guidance).
4. **Upstream 400 conflation.** `400` from the provider always becomes `UPSTREAM_REJECTED` → HTTP 400 with "Check the UID and try again". This is not `PLAYER_NOT_FOUND`, but a user could reasonably read it as "this player does not exist" when the real cause is provider-side validation or upstream rejection.
5. **No `PLAYER_NOT_FOUND` signal is verifiable.** The provider never documented a distinct "valid UID, no account" response and none was observed (all valid-UID probes failed upstream). Emitting `PLAYER_NOT_FOUND` without a positive, documented not-found contract would risk false negatives; the current absence of that code is the safe behavior.
6. **Status map omits no code but aliases are missing.** `server.mjs` maps `INVALID_UID`, `INVALID_MEDIA`, `UPSTREAM_REJECTED`, `RATE_LIMITED`, `TIMEOUT`, `REGION_MISMATCH`, `IDENTITY_MISMATCH`, `MALFORMED_RESPONSE`, `UPSTREAM_UNAVAILABLE`. The requested code vocabulary uses `PROVIDER_UNAVAILABLE` and `PLAYER_NOT_FOUND`; an alias and explicit documentation would remove ambiguity.
7. **Cache and coalescing behavior are sound:** 5-minute TTL, request coalescing, max 50 pending profiles, bounded 256 KB body, strict WebP magic check on images, never serving expired data on upstream failure. No stale-fallback bug found.
8. **Media schema coupling:** `playerMediaUrl()` hard-codes the relative `/api/{avatar,banner}/...webp?region=IND&v=...` format and `https://api2.nftoken.info` origin. That single observed format is currently unavailable (probe #18 returned JSON), so media will fail until profile/media lookups recover.

### 5.4 Failure-state separation matrix

| State | Current implementation | Recommended behavior |
|---|---|---|
| `INVALID_UID` | `validateFreeFireUid`: 1–20 digits → 400 | Tighten to 5–20 digits (matches provider); map provider `400 INVALID_INPUT` to `INVALID_UID` |
| `PLAYER_NOT_FOUND` | **Never emitted** (correct: no false "not found") | Keep unimplemented until provider documents and returns an unambiguous not-found signal; only then map to 404 |
| `PROVIDER_UNAVAILABLE` | `UPSTREAM_UNAVAILABLE` on non-ok (except 400/429) and transport errors → 503 | Add `PROVIDER_UNAVAILABLE` as canonical code (keep `UPSTREAM_UNAVAILABLE` alias), map `LOOKUP_INCOMPLETE` (503) and `UPSTREAM_HTTP_ERROR` MajorLogin 503 to it |
| `RATE_LIMITED` | HTTP 429 and >50 pending → 429 | Also map provider `502 UPSTREAM_HTTP_ERROR` containing "Guest authentication returned HTTP 429" to `RATE_LIMITED` |
| `TIMEOUT` | 8 s `AbortSignal.timeout` → 504 | Keep; consider 10 s only if live production latency proves necessary |
| `MALFORMED_RESPONSE` | Bad JSON, oversized, incomplete `basicInfo`, non-WebP image → 502 | Keep; handle `data.code` / `data.error` before schema check so provider errors are not labeled "malformed" |
| `IDENTITY_MISMATCH` | `String(basicInfo.accountId) !== uid` → 502 | Keep — essential guard against cross-account responses |
| `REGION_MISMATCH` (extra) | `basicInfo.region.toUpperCase() !== 'IND'` → 422 | Keep — do not weaken to satisfy availability |

**Confirmation:** no code path in `lib/freefire-api.mjs` or `server.mjs` reports an upstream failure as `PLAYER_NOT_FOUND`.

---

## 6. Fallback provider investigation: `duyvinh09/FreeFireInfoSite`

**Repository:** `https://github.com/duyvinh09/FreeFireInfoSite` (single commit `55b441f`, 23 stars, 53 forks, GitHub `license: null`, no LICENSE file).  
**Documented endpoint:** `GET https://ffdvinh09-info.vercel.app/player-info?region=SG&uid=338277714`, supported regions include `IND`.

### 6.1 Live tests (2026-12-24 UTC)

| Target | Status | Observed body | Valid Indian profile? |
|---|---|---|---|
| `/player-info?region=IND&uid=2808126484` | 404 | `404 DEPLOYMENT_NOT_FOUND` (Vercel: "This page doesn't exist") | No |
| `/player-info?region=SG&uid=338277714` (README example) | 404 | `404 DEPLOYMENT_NOT_FOUND` | No |

**The documented deployment does not exist.** It cannot retrieve Indian (or any) player profiles today.

### 6.2 Source / legality / reliability review

- **No license:** no LICENSE file and `license: null` on GitHub → all rights reserved by default; no permission to copy, modify, or self-host the code.
- **Hardcoded credentials:** `app.py` embeds plaintext `uid=...&password=...` for IND, BR/US/SAC/NA, VN, SG, ID, TH, TW, plus `accounts.txt` (~209 KB) of additional `UID PASSWORD` pairs used for other regions. Publishing or reusing these would mean handling third-party account credentials.
- **Unofficial internal protocol:** calls `ffmconnect.live.gop.garenanow.com/oauth/guest/token/grant` with an embedded `client_secret` and `loginbp.ggblueshark.com/MajorLogin` with AES-CBC-encrypted protobuf (`MAIN_KEY` / `MAIN_IV` hardcoded). This is reverse-engineered access to Garena internal endpoints, not an authorized public API; ToS and legal risk are unresolved.
- **Security hygiene:** `app.run(host='0.0.0.0', port=5000, debug=True)`, wildcard CORS, and an unauthenticated `/refresh` endpoint that rotates all regional tokens (denial-of-service / credential-churn risk).
- **Protocol staleness:** `RELEASEVERSION = "OB49"`; the live primary service advertises `OB55 v2.2.0` and this repository's fixture shows `releaseVersion: "OB55"`.
- **Shared upstream failure mode:** even if redeployed, it authenticates through the same Garena guest-login infrastructure that just returned 429/503 to the primary provider, so it offers **no independence** against the observed outage cause.

**Verdict: reject.** It fails both the actual-test requirement and the legality check. **Do not integrate.**

### 6.3 Other candidates checked (context only, none integrated)

- `refatbd/FreeFireInfoSite` (modern OB55/v2.2.0 fork by the primary provider's author): README badge claims MIT but **no LICENSE file exists** (`license: null`); `accounts.txt` still bundles active Garena guest credentials; no public hosted endpoint documented; same guest-auth infrastructure. **Reject pending legal review and independent live test.**
- `developers.freefirecommunity.com/api/v1/info` (Free Fire Community API): documented free trial tier requires an `x-api-key` and custom User-Agent, with paid plans beyond trial. **Disallowed by "no paid APIs / no new paid services"**; not a no-key fallback.
- Passed-over paid/key-sale panels (`ff-api.com`, `siambhau/FreeFireApi`, etc.): require paid keys or opaque backends. **Disallowed.**

---

## 7. Security and operational concerns

1. **Legal / ToS exposure of the primary provider.** Its own README states it is "powered by internal Garena endpoints and protobuf decoding"; the associated `refatbd` projects bundle Garena guest credentials. BlazeZoneX consumes only public-profile JSON, but relying on shared guest credentials creates upstream ToS, availability, and reputational risk with no SLA, privacy policy, or license.
2. **Correlated global failure.** Observed `Guest authentication returned HTTP 429` and `MajorLogin returned HTTP 503` show that all consumers share a limited upstream credential pool. Retrying or switching to another guest-credential provider does not solve this.
3. **Unauthenticated upstream mutation.** Documented `/refresh` on `api2.nftoken.info` can be triggered by anyone to force token refresh for all regions — a third-party availability risk outside BlazeZoneX's control.
4. **Hard-coded maintenance switch.** `INTELLIGENCE_MAINTENANCE = true` in `server.mjs` requires a code edit to restore; with the gate on, 10 existing tests fail, which makes CI red and can mask real regressions.
5. **Proxy-collapsed throttling.** `intelligenceRates` keys on `req.socket.remoteAddress`, capped at 30 requests/minute per instance. Behind Vercel's proxy, many visitors can share one socket address and receive collateral 429s; this is not a distributed per-user rate limit.
6. **Error-message ambiguity.** `UPSTREAM_REJECTED` (400, "Check the UID and try again") can be mistaken for a non-existent player; upstream 429 hidden in a 502 body is not surfaced as rate limiting. Neither is a `PLAYER_NOT_FOUND` false positive, but both degrade trust.
7. **Strict transport limits (positive).** `redirect: 'error'`, bounded body reads (256 KB JSON / 2 MB image), WebP magic-byte validation, private-key/URL-credential scrubbing, `playerMediaUrl` origin+path allowlist, identity (`accountId === uid`) and region (`IND`) verification, and `no-store` responses are all sound and should be preserved.
8. **Privacy of probe data.** The UID `2808126484` comes from the repository's own redacted fixture; nickname, guild, and captain values in that fixture are already redacted. No credentials or personal data were transmitted or added to this report.

---

## 8. Recommended primary and fallback provider

- **Recommended primary:** `GET https://api2.nftoken.info/player-info?uid=…` — the only documented, no-key endpoint that has produced the `basicInfo` profile shape integrated into this app (historical sanitized live response plus matching frontend). **Keep `INTELLIGENCE_MAINTENANCE = true` until a live lookup from the deployed `bom1` region succeeds end-to-end** (status 200, `basicInfo.accountId === requested UID`, `basicInfo.region === 'IND'`, and a valid WebP from `/api/player-intelligence-image`). Do not turn the feature back on based on synthetic tests alone.
- **Recommended fallback:** **No automatic fallback provider is approved at this time.** `duyvinh09/FreeFireInfoSite` fails live tests and legal review; `refatbd/FreeFireInfoSite` is unlicensed and shares the same guest-auth bottleneck; keyed providers are excluded by the no-paid-API rule. Instead, define a single provider-adapter interface in `lib/freefire-api.mjs` so that a future fallback can be added only after it (a) has an explicit license/permission, (b) does not require bundled third-party credentials or internal-protocol access, (c) passes repeat live IND-UID probes with identity and region checks, and (d) is tested under rate-limit and outage conditions. Until then, fail closed with `PROVIDER_UNAVAILABLE` / `RATE_LIMITED` and a clear maintenance/retry message — never with `PLAYER_NOT_FOUND`.

---

## 9. Exact implementation changes recommended (Phase 2 — NOT applied)

### `lib/freefire-api.mjs`
1. Change `validateFreeFireUid()` regex from `/^[0-9]{1,20}$/` to `/^[0-9]{5,20}$/` to align with the provider's observed `INVALID_INPUT` rule ("UID must contain 5 to 20 digits"). Keep string-only validation and no coercion.
2. Introduce canonical codes `PROVIDER_UNAVAILABLE` and `PLAYER_NOT_FOUND` (with `UPSTREAM_UNAVAILABLE` kept as a backward-compatible alias). **Do not emit `PLAYER_NOT_FOUND`** unless and until a provider documents and returns an explicit valid-UID-not-found signal.
3. Add a `classifyProviderError(response, body)` helper called before `!response.ok` normalization, based only on observed responses:
   - `400` with `code === 'INVALID_INPUT'` (or `"UID must contain 5 to 20 digits"`) → `INVALID_UID`.
   - `502` with `code === 'UPSTREAM_HTTP_ERROR'` and `/Guest authentication returned HTTP 429/i` → `RATE_LIMITED`.
   - `502` with `code === 'UPSTREAM_HTTP_ERROR'` and `/MajorLogin returned HTTP 503/i`, or `503` with `code === 'LOOKUP_INCOMPLETE'` → `PROVIDER_UNAVAILABLE`.
   - Any other non-ok status → `PROVIDER_UNAVAILABLE` (except existing explicit `RATE_LIMITED` on 429); keep safe generic user messages and log only an allowlisted uppercase `safeCode`, never UID/body/URL.
   - If a `200` body carries `data.code` / `data.error` without `basicInfo`, classify via the same helper rather than `MALFORMED_RESPONSE`.
4. Keep `normalizeIndianProfile()` **strictly on the observed `basicInfo.accountId` / `basicInfo.nickname` / `basicInfo.region` schema and `IDENTITY_MISMATCH` / `REGION_MISMATCH` checks**. Do **not** add `AccountInfo`, `AccountName`, `AccountRegion`, or `AccountID` fallbacks without a live documented sample.
5. Extract the provider call behind a small `createprovider({endpoint, normalize, mediaPolicy})` seam so a vetted fallback can be registered later without changing `server.mjs`.
6. Do not add `region=IND` by default; the optional `region` parameter improved neither availability nor latency in live probes and would break the existing documented `/player-info?uid=…` request contract asserted by tests. Revisit only if deployment probes show a measurable benefit.

### `server.mjs`
7. Keep `INTELLIGENCE_MAINTENANCE = true` for now. Optionally read a boolean `PLAYER_INTELLIGENCE_MAINTENANCE` env var defaulting to `true` so operations can flip the gate on a verified deployment without a code change (no new dependency, no new paid service).
8. Update the error-code → HTTP-status map to include `PROVIDER_UNAVAILABLE: 503`, `RATE_LIMITED: 429`, `INVALID_UID: 400`, `TIMEOUT: 504`, `MALFORMED_RESPONSE: 502`, `IDENTITY_MISMATCH: 502`, `REGION_MISMATCH: 422`, `INVALID_MEDIA: 404`, and `PLAYER_NOT_FOUND: 404` (reserved, unemitted). Replace the "Check the UID and try again" wording for upstream `400` with a provider-agnostic message unless the code is `INVALID_UID`.
9. Add `Retry-After` on `RATE_LIMITED` responses and document/limit the per-socket throttle's behavior behind Vercel (prefer edge rate limiting per trusted client identity where available).
10. Do not touch authentication, session cookies, tournaments, database code, or UI markup.

### `tests/freefire-api.test.mjs` and `tests/deployment.test.mjs`
11. Add synthetic double cases for the **observed** provider responses: `503 LOOKUP_INCOMPLETE`, `502 UPSTREAM_HTTP_ERROR` (guest-auth 429 and MajorLogin 503), `400 INVALID_INPUT`, and `400 {"error":"Please provide UID."}`; assert the expected codes and explicitly assert **`PLAYER_NOT_FOUND` is never thrown**.
12. Make the maintenance flag injectable in `createApp` options (defaulting to current behavior) so the HTTP route tests can run both gated and open states without editing production code, restoring the 10 currently failing tests to a meaningful green baseline.
13. Add an **opt-in** live smoke script (not part of CI, no credentials, redacted output) that runs one authorized UID lookup from the deployed environment and records HTTP status, elapsed milliseconds, content type, and `accountId`/`region` identity match before anyone flips the maintenance gate.

### `README.md`
14. Update the Player Intelligence section to state that upstream availability is currently degraded, that no verified fallback provider is integrated, that the maintenance gate is intentional, and that the published third-party endpoint documentation does not match the live `basicInfo` schema; keep the existing no-fake-data and no-inferred-statistics disclosures.

---

## 10. Stop point

Investigation and report are complete. **Implementation has not started**; no production code was modified, and no changes were committed or pushed. Await approval of the evidence-based recommendation in §8–§9 before Phase 2.
