# BlazeZoneX — Circuit OS design system

The 2026 redesign replaces the original single-accent skin with a complete competitive-gaming identity across public pages, authentication, player headquarters, SquadLink, tournament operations, and administration. It remains server-rendered and has no external runtime CSS, font, or image dependency.

## Brand language

**Idea:** a broadcast-quality Indian esports circuit, not a generic gaming template. Editorial headlines and spacious dark surfaces carry the hierarchy; angular geometry, custom line illustrations, crystalline original artwork, and live tournament data supply the energy.

| Token | Hex | Role |
| --- | --- | --- |
| Midnight | `#070914` | Primary canvas |
| Raised navy | `#131a2d` | Cards, tables, workspaces |
| Electric violet | `#a678ff` | Core brand, Solo events, editorial accents |
| Laser cyan | `#35d7ff` | SquadLink, Duo events, verified/live systems |
| Chartreuse volt | `#c8ff4d` | Primary actions, open registration, points |
| Warm ember | `#ff8066` | Squad events, community, urgent states |
| Championship gold | `#ffc968` | Hall of Fame, podiums, trusted review states |
| Signal pink | `#ff65b3` | Live match pulse and creator accents |

Body-level `theme-*` classes set each route's accent without collapsing the wider palette. Tournament mode colors remain consistent on cards, meters, detail heroes, and history views.

### Identity and typography

- `public/favicon.svg` and the inline header/footer mark use a custom geometric BX/X emblem with a dark octagonal frame, crossing violet/cyan/volt/ember planes, and a central arena diamond.
- **Space Grotesk Variable** is the display face; **Inter Variable** is the UI face. Latin WOFF2 files are self-hosted in `public/fonts/` and licensed under the SIL Open Font License (`docs/licenses/`).
- The SSR shell injects content-hashed `@font-face` URLs from `lib/media.mjs`. Preload and font-use URLs are identical, preventing duplicate downloads and allowing year-long immutable caching.

## Experience map

- **Home:** full-bleed athlete campaign art, live next-match card, circuit metrics, data-driven featured tournament, asymmetric four-color ecosystem bento, three-player podium, SquadLink spotlight, three-step competitor journey, community/organizer rail, results archive, and crystalline trophy finale.
- **Tournament Arena:** cinematic trophy header, tournament-code lookup, compact filters, mode-coded date cards, countdowns, lobby-fill meters, and explicit capacity units.
- **Tournament detail:** event identity, permanent organizer brand, IST schedule, conic capacity ring, private copyable circuit code, sticky section navigation, event brief, fair-play protocol, roster cards, joined-only room credentials, and mode-specific official scoring.
- **Host control room:** focused lifecycle progression, disclosed cancellation workflow, match scheduling, joined-only credential delivery, scoring sheets, audited corrections, and guarded deletion.
- **SquadLink:** tactical-table artwork, free-agent board, distinct directory hierarchy, generated geometric squad crests, recruiting truth states, roster profiles, and captain controls.
- **Hall of Fame:** championship artwork, player/organizer tabs, gold/silver/ember podium, eliminations, circuit points, and complete tie-aware standings.
- **Community:** creator-studio artwork, player composer, editorial field-note feed, creator spotlight, and visible arena code.
- **Account and staff spaces:** split-screen auth, player headquarters with match access and public identity, organizer command center with quotas/format picker, and admin approval/moderation/audit views.
- **Network pages:** structured editorial layouts for About, Guidelines, Privacy, Terms, and Contact rather than bare text endpoints.

## Responsive media pipeline

Each of the five original campaign scenes (`arena`, `tournaments`, `squads`, `rankings`, `community`) ships as:

- `1536 × 864` high-quality JPEG fallback;
- `640w`, `1024w`, and `1536w` AVIF;
- `640w`, `1024w`, and `1536w` WebP.

`lib/media.mjs` recursively registers top-level media and nested font assets at startup, hashes bytes, precompresses only compressible text/SVG assets, and emits responsive `<picture>` markup with explicit dimensions. Raw JPEG/WebP/AVIF bytes are never mislabeled as gzip. High-resolution original PNG masters are retained under `art/` for provenance and future art direction; only the optimized browser-ready derivatives under `public/` are served or registered by the runtime asset loader.

Current LCP weights:

| Asset | 640w AVIF | 1536w AVIF |
| --- | ---: | ---: |
| Home athletes | ~14 KB | ~53 KB |
| Tournaments trophy | ~17 KB | ~51 KB |
| Squads strategy | ~13 KB | ~38 KB |
| Rankings podium | ~13 KB | ~32 KB |
| Community studio | ~21 KB | ~57 KB |

Phone layouts art-direct the same image rather than shrinking desktop: the full four-athlete lineup is shown above the home message, interior banners become stacked editorial headers, and the trophy finale uses a dedicated focal point.

## Accessibility and resilience

- Semantic SSR landmarks, one page `h1`, labelled form controls, scoped table headers, skip link, visible `:focus-visible` treatment, and `aria-current` navigation.
- Tournament codes and room credentials are native `type="button"` copy controls with explicit labels; Enter/Space activation works without a pointer.
- Mobile navigation supports Escape and restores focus. Without JavaScript, a compact five-link in-flow grid remains usable down to 320px.
- Tables and scoring sheets scroll inside bounded containers without creating page-level horizontal overflow.
- `prefers-reduced-motion` disables non-essential animation and view transitions. Core content is never hidden waiting for an intersection observer.
- Client-side navigation synchronizes the main content, title, description, account controls, body theme, active navigation, countdowns, and role/format controls. CSP permits only same-origin connections (`connect-src 'self'`) under `default-src 'none'`.

## Verification — 2026-12-11

Automated headless Chromium 158 QA covered **65 route/viewport audits** plus real role-based interactions:

- Viewports: **320, 375, 430, 768, 1024, 1366, and 1920px**.
- Public routes: home, tournaments, SquadLink, rankings, community, signup, network/guidelines, and Squad tournament detail; additional desktop/mobile captures covered login, joined detail, player dashboard, organizer workspace, host control room, and admin console.
- Assertions on every audit: no document horizontal overflow, no duplicate IDs, and no unlabelled visible form controls. Full-page media checks verified responsive image decoding and local variable-font loading.
- Interactions: mobile drawer and Escape, **same-document** SPA navigation with theme/ARIA synchronization, signup organizer fields, password reveal, Duo filtering, `WEEKND` code redirect, keyboard credential copy, official Solo/Duo/Squad/random format switching, and cancellation disclosure.
- Security: anonymous and authenticated non-joined (`rising@example.demo`) responses contained zero occurrences of `BZX-WW2`; joined Mystic Ghosts player `venom@example.demo` could read/copy it, while host controls remained owner-only.
- Result: **zero browser console errors / uncaught page errors**. All **30 Node TAP tests**, syntax lint, and `git diff --check` pass.

### Visual-test harness notes

Offscreen sections intentionally use `content-visibility: auto`. Full-page capture tools must activate those subtrees (or scroll through the page) before judging layout. Software Chromium can wrap full-page screenshots taller than its ~8192px texture limit; use normal-viewport scrolled captures or element screenshots for very tall phone pages. Return to scroll position zero before full-page captures of documents with sticky headers.

### Current benchmark check

`npm run bench` (400 users, 150 tournaments, ~10.8k results, warm `max=8` pool, 20ms simulated Postgres RTT):

| Route | p50 | p95 | DB messages / request |
| --- | ---: | ---: | ---: |
| `/` | 36.8 ms | 41.5 ms | 7 |
| `/tournaments` | 26.7 ms | 30.4 ms | 1 |
| `/tournaments/:id` | 29.5 ms | 34.2 ms | 8 |
| `/squads` | 24.6 ms | 26.9 ms | 2 |
| `/rankings` | 29.4 ms | 32.9 ms | 1 |
| `/community` | 25.4 ms | 27.5 ms | 1 |

Warm uncached SQLite p50 is 1.9–5.5ms across public routes; 80 mixed concurrent SQLite requests completed in 300ms (267 req/s). The home page still performs the same seven parallel reads as the pre-redesign optimized baseline.
