# Siambhau Free Fire API — verification and integration

**Branch:** `arena/d8afb619-blazezonex`
**Verified:** 2027-01-02, from the Vercel production runtime (region `bom1`) for UID `2808126484`, region `IND`.
**State:** integrated behind an opt-in flag; the key is configured as a Vercel secret; the existing provider code path is untouched and remains the default when the flag is off.

> The API key is a server-side secret. It is configured in Vercel as a sensitive
> environment variable and in a gitignored `.env` locally. It never appears in
> this repository, a browser response, a log line or an error message.

---

## 1. Verified results

| Question | Answer |
|---|---|
| Does the key work? | **Yes.** Authenticated profile and stats requests succeed from the Vercel runtime. |
| Does the returned UID match the request? | **Yes** — `basicInfo.accountId` is a string equal to the requested UID; the adapter enforces it and returns HTTP 502 `IDENTITY_MISMATCH` otherwise. |
| Region | `IND`, enforced locally as well (`REGION_MISMATCH` → HTTP 422). |
| Nickname / level / EXP / likes | Returned in `basicInfo` (`nickname`, `level`, `exp`, `liked`). |
| BR and CS rank | `basicInfo.rank`, `rankingPoints` (BR) and `basicInfo.csRank`, `csMaxRank`, `csRankingPoints` (CS). Raw codes, no tier names inferred. |
| Guild | `clanBasicInfo`: `clanId`, `clanName`, `captainId`, `clanLevel`, `capacity`, `memberNum`. |
| Guild captain profile | **Not returned.** `captainBasicInfo` is absent, so that UI section is omitted rather than fabricated. |
| Pet | `petInfo`: `id`, `level`, `exp`, `skinId`, `selectedSkillId`, flags. |
| Avatar / banner URL | **Not returned.** No `mediaInfo` section, so no profile image is shown; the numeric `headPic`/`bannerId` values are not turned into image URLs. |
| Equipped skills | `profileInfo.equipedSkills` (14 entries observed) plus `clothes` and `avatarId`. |
| Credit score | `creditScoreInfo.creditScore` (+ `rewardState`, `periodicSummaryEndTime`). |
| Other sections | `socialInfo` (gender, language, rankShow, signature), `diamondCostRes.diamondCost`, and a provider watermark section `Owner` that the adapter **drops**. |

### Stats endpoint

| Request | Result |
|---|---|
| `GET /freefireinfo/stats?uid=…&region=IND&key=…` | Works. Returns `success`, `uid`, `region`, `gamemode`, `matchmode`, and `stats.solostats` / `stats.duostats` / `stats.quadstats`, each with `gamesplayed`, `wins`, `kills` and a `detailedstats` block (deaths, topntimes, highestkills, damage, headshots, headshotkills, roadkills, pickups, survivaltime, distancetravelled, revives, knockdown). |
| `…&gamemode=br&matchmode=RANKED` | Works; for this UID the ranked blocks came back with empty `detailedstats`. |
| `…&gamemode=cs&matchmode=RANKED` | Works; returns `stats.csstats` (empty detail for this UID). |

Only documented parameter combinations are supported; any other
`gamemode`/`matchmode` value is refused locally with `INVALID_PARAM` and never
forwarded.

**Statistics are now shown.** Two documented calls run in parallel with the
profile — the default call (Battle Royale solo/duo/squad with full detail) and
Clash Squad ranked — and their blocks are cached in the same entry as the profile.
Live example for UID `2808126484`: solo 1,438 games / 53 wins / 1,754 kills /
1,385 deaths / 652 headshots / 303 headshot kills; duo 1,172 / 97 / 1,267; squad
1,156 / 136 / 1,485. Clash Squad returned rank codes but no match blocks, so that
card shows ranks only rather than an empty table.

Guarantees: raw provider values only (no ratio, rate, average or tier), provider
block names preserved, a block whose embedded `accountid` does not match the
searched UID is dropped, and a stats failure/timeout/rate limit degrades to
`matchStats: null` without touching the profile. `SIAMBHAU_STATS_ENABLED=false`
removes the extra provider calls entirely.

### Rate limits and reliability

- No published limits, and no `Retry-After` observed (no 429 was produced).
- The adapter therefore sends **one request per lookup, never retries**, coalesces
  concurrent identical lookups, caps 25 in-flight requests and caches for 60 s in
  memory only.
- Failure classification observed/handled end to end: `401` `PROVIDER_AUTH_FAILED`,
  `403` `PROVIDER_BLOCKED` (Cloudflare interstitial) or `PROVIDER_AUTH_FAILED`,
  `404` `ENDPOINT_NOT_FOUND`, `429` `RATE_LIMITED`, `5xx` `PROVIDER_UNAVAILABLE`,
  timeout `TIMEOUT`, non-JSON `MALFORMED_RESPONSE`. `PLAYER_NOT_FOUND` is never
  emitted.
- The host sits behind Cloudflare and refuses this development sandbox at TLS.
  It **does** answer Vercel's serverless egress, which is the path that matters.
  (A previous provider integration in this repo was removed because Cloudflare
  blocked Vercel egress — that did not happen here, but provider edge policy can
  change without notice, so the smoke script exists to re-check it.)

---

## 2. What changed in the app

`server.mjs`:

- imports the isolated adapter and selects it **only** when
  `SIAMBHAU_PROVIDER_ENABLED` is explicitly true-like (`parseEnableFlag`).
- with the flag off, the code path is exactly the previous `createFreeFireService`.
- the intelligence error map now also understands the adapter's extra codes
  (`PROVIDER_AUTH_FAILED`, `PROVIDER_BLOCKED`, `ENDPOINT_NOT_FOUND`,
  `SCHEMA_UNVERIFIED`, `MISSING_API_KEY`, `INVALID_REGION`, `INVALID_PARAM`).
- the response uses the same shapes the page already renders, so `public/app.js`
  needed no change: sections that the provider omits simply do not appear.

`lib/freefire-api.mjs` and `public/app.js` are unchanged; the previous provider
stays fully functional and is used whenever the flag is off.

---

## 3. Configuration

| Variable | Where | Purpose |
|---|---|---|
| `SIAMBHAU_API_KEY` | server only (Vercel secret / local `.env`) | Provider credential. Never commit, never expose. |
| `SIAMBHAU_PROVIDER_ENABLED` | server | `true` selects Siambhau as the intelligence source. Unset keeps the previous provider. |
| `PLAYER_INTELLIGENCE_MAINTENANCE` | server | Unset/anything but an explicit false-like value keeps the page **under maintenance**. |
| `SIAMBHAU_STATS_ENABLED` | server | Default **on**. Set to `false`/`0`/`off` to skip the two statistics calls and serve the profile only. |

To roll back instantly: set `SIAMBHAU_PROVIDER_ENABLED=false` (falls back to the
previous provider) or unset `PLAYER_INTELLIGENCE_MAINTENANCE` (page returns to
maintenance) and redeploy. No code change is required.

---

## 4. Tests

`tests/siambhau-api.test.mjs` — 20 offline tests: success path, invalid UID,
missing key, invalid/unsupported region, 401/403/404, Cloudflare challenge, 429
with and without `Retry-After`, timeout, malformed/empty/oversized/non-UTF-8
bodies, missing optional sections, private-field scrubbing, UID mismatch,
provider outages, log redaction, fail-closed normalization, stats parameter
validation, shape redaction, service coalescing/cache, the verified live-shape
mapping (`tests/fixtures/siambhau-profile.sanitized.json`, synthetic values), an
end-to-end `createApp` test proving the key never reaches the browser, and an
isolation test that the browser bundle and the previous provider module know
nothing about Siambhau.

Run `npm test` and `npm run lint`. The opt-in live check is
`SIAMBHAU_API_KEY=… npm run smoke:siambhau -- <UID>` (prints structure only unless
`--with-values` is passed).
