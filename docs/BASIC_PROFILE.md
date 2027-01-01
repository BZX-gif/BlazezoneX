# Basic Player Profile (Free Fire Jornal by Remmi)

A separate, minimal Free Fire UID lookup feature under `/basic-profile`. It is
deliberately isolated from the advanced Paper / Player Intelligence module at
`/intelligence` and from its maintenance gate
(`PLAYER_INTELLIGENCE_MAINTENANCE`, which remains ON by default and is never
changed by this feature). Advanced BR/CS, guild, pet, social, equipment and
other statistics are **not supported** by this basic source and are labelled
Coming Soon / Maintenance on the page.

**Attribution:** profile data and avatars are provided by **Free Fire Jornal
by Remmi**. BlazeZoneX does not own or operate FreeFireJornal.

## Authorized provider workflow

Base URL: `https://freefirejornal.com`. All provider requests are made
server-side only. Temporary tokens are never hardcoded, never sent to the
browser, never included in API responses, and never logged.

1. **Bootstrap** — `POST /api/freefire/profile-preview/bootstrap`
   - Headers: `Accept: application/json`, `Content-Type: application/json`,
     `X-FFJ-FF-Profile: preview`
   - Body: `{"id":"<PLAYER_UID>","languageCode":"en"}`
   - Expected: `state:"prepared"`, a short-lived `token`, optional `delay`.
2. **Profile** — `POST /api/freefire/profile-preview`
   - Same headers; body:
     `{"id":"<PLAYER_UID>","token":"<BOOTSTRAP_TOKEN>","languageCode":"en"}`
   - `ready` returns the basic profile fields below.
   - HTTP `425` with `retryAfter`: wait, then retry the profile request once.
     A second `425` is reported as rate limited.
   - HTTP `202` or `state:"pending"`: poll the status endpoint.
3. **Status polling** — `GET /api/freefire/profile-preview/status/{id}?token={pollToken}&lang=en`
   - Poll every 1250 ms, maximum wait 90 s (whole workflow capped at 100 s,
     each individual request at 8 s).
   - Stop on `ready` (profile may be top-level or nested under `profile`),
     `stale`, `notfound`/`not_found`, or `error`.

The adapter throws fixed, token-free errors for bootstrap/profile/status
HTTP failures (401/403 authorization, 404 not found, 429 rate limited,
5xx unavailable), malformed JSON, oversized bodies (64 KB JSON cap), and
redirects (`redirect:'error'`). No Cloudflare, authentication, or rate-limit
bypass is attempted and no undocumented endpoints are called.

## Supported fields

Only these ten fields are normalized and displayed; anything missing stays
`null` and renders as **Not provided** — nothing is estimated or inferred:

`playerId`, `nickname`, `region`, `level`, `likes`, `avatarUrl`, `rank`,
`rankPoints`, `profileUrl`, `updatedAt`.

The response example in the project brief is illustrative, not a guaranteed
schema, so every field is treated as optional except identity (`playerId`
must exactly match the requested UID) and `nickname`. Numeric fields must be
safe non-negative integers. `avatarUrl` is accepted only as an HTTPS image
URL on `https://freefirejornal.com/uploads/...`; `profileUrl` is accepted
only as an HTTPS link to `/{lang}/profile/{same-uid}/` on the provider
origin. Anything else is rejected (avatar) or dropped to `null` (profile
link).

## Feature flag, caching, and throttling

- **Feature flag:** `BASIC_PROFILE_ENABLED` (default enabled; explicit
  `false`/`0`/`no`/`off` disables only this feature). When disabled,
  `/api/basic-profile` returns HTTP 503 (`FEATURE_DISABLED`) and the page
  shows an unavailable notice. In code this is `parseBasicProfileFlag()` /
  the `basicProfileEnabled` `createApp()` option — fully separate from the
  advanced maintenance gate.
- **Caching:** opt-in and **off by default** (`ttlMs=0`), because explicit
  provider caching permission has not been confirmed. Concurrent identical
  lookups are coalesced into one provider workflow while in flight. No stale
  data is ever served after a failure or expiry.
- **Throttling:** the browser-facing API allows 30 requests per 60 s per
  socket address (instance-local safeguard), returning `Retry-After: 60`.
- **Timeouts:** the server request guard is extended for
  `/api/basic-profile*` so a legitimate 90 s poll is not cut off by the
  default 15 s guard, and the browser deadline for this lookup is 100 s.
  On serverless deployments ensure the platform function timeout allows the
  poll window (see Deployment below).

UIDs are validated as **8–20 digits** for Basic Profile only; advanced
Player Intelligence keeps its own separate 5–20 digit contract.

## Request flow

```
Browser (/basic-profile, UID form)
  -> GET /api/basic-profile?uid=<uid>              (same-origin, no-store, throttled)
     -> lib/freefirejornal-profile.mjs
        -> validate UID (8-20 digits)
        -> POST bootstrap (temporary token, server-side only)
        -> POST profile-preview {id, token, languageCode:"en"}
        -> on 425: wait retryAfter, retry preview once
        -> on 202/pending: GET status poll every 1.25s, max 90s
        -> classifyProviderResponse() + normalizeBasicProfile()
  -> DOM rendering via textContent (safe nicknames, validated URLs, skeleton, error states)
  -> GET /api/basic-profile/avatar?uid=<uid>       (same-origin proxy, CSP img-src 'self')
     -> fresh validated lookup -> validated https://freefirejornal.com/uploads/... URL
     -> content-type + magic-byte checked image bytes (max 2 MB, no redirects)
```

Error codes mapped to HTTP statuses: `INVALID_UID` 400, `PLAYER_NOT_FOUND`
404, `AUTHORIZATION_FAILED` 502, `RATE_LIMITED` 429 (with
`Retry-After: 60`), `TIMEOUT` 504, `FEATURE_DISABLED` 503,
`PROVIDER_UNAVAILABLE` 503, `INVALID_RESPONSE` / `INVALID_AVATAR_URL` /
`IDENTITY_MISMATCH` 502. Error JSON contains only fixed user-facing
messages — no tokens, credentials, stack traces, or raw upstream bodies.
The successful API response includes `provider` and
`attribution: "Free Fire Jornal by Remmi"`.

## Manual verification on a deployed website

1. Deploy this branch. Confirm `PLAYER_INTELLIGENCE_MAINTENANCE` is still
   unset (ON) — `/intelligence` must still show "Under maintenance" and
   `/api/player-intelligence?uid=2808126484` must return 503. Do **not** set
   `BASIC_PROFILE_ENABLED=false` unless you intend to disable this feature.
2. Visit `https://<your-origin>/basic-profile` and confirm the form, the
   "Free Fire Jornal by Remmi" attribution, and the **Coming Soon /
   Maintenance** advanced section. No token configuration is required: the
   server bootstraps a temporary token per lookup.
3. Enter a known Free Fire UID with 8–20 digits (e.g. `2808126484`) and
   confirm:
   - the loading skeleton appears, then a card with the returned nickname,
     UID, region, level, likes, rank, rank points, last updated time,
     validated avatar, and (when provided) the public profile link;
   - a broken or absent avatar shows the monogram fallback;
   - an invalid UID (`1234567`, 7 digits) is rejected before any request;
   - a non-existent UID shows "Player not found" if the provider returns it;
   - advanced BR/CS/guild/pet information is not displayed.
4. To verify the flag, set `BASIC_PROFILE_ENABLED=false`, redeploy/restart,
   and confirm `/api/basic-profile?uid=2808126484` returns 503 with
   "Basic Player Profile is currently unavailable." while `/intelligence`
   behaviour is unchanged. Remove the setting to re-enable.

Automated tests use mocked provider responses exclusively (no live calls):
`node --test tests/basic-profile.test.mjs` (27 checks) and `npm test`.
