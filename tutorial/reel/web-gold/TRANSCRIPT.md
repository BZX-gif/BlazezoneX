# BlazeZoneX — Gold Web Reel, Long Cut (Ultra 4K)

Long version of the ditto same-to-same recreation of the reference
black-hole website ad (golden accretion-vortex dive → wordmark ignite →
prompt typing → website-card tunnel → gallery pan / suck-back → laptop
finale → eclipse end card), stretched to **1:07** so it rides the
build→drop arc of the user's song **TheFatRat — Monody (feat. Laura
Brehm)** (`tutorial/reel/TheFatRat - Monody (feat. Laura Brehm).mp3`,
uploaded to `main`), with beat-perfect card timing and a full ad end
slate (headline + website pill).

File: `../../blazezonex-web-gold-ultra-4k.mp4` (same path as the 14 s
cut — this long cut replaces it)
- **3840×2160 (16:9) @ 30 fps**, 1:07.00, H.264 High (CRF 16, capped
  8.5 Mbps), 74,217,293 bytes
- AAC 48 kHz stereo, measured **−11.08 LUFS / −2.63 dBTP / LRA 4.90** on
  the final file (two-pass loudnorm −11 LUFS / −1.2 dBTP / LRA 11 —
  mastered louder per user request, still platform-safe headroom)

## Song segment & beat sync

Energy + onset analysis of the full 4:50 track (105 BPM): verse/intro
0–38 s, quiet pre-drop build 38–53 s, **drop plateau 54–158 s** at peak
energy. The reel uses **song 0:41.95 → 1:48.95 (67 s)** so the drop
onset (song 0:53.95) lands at reel **0:12.00 frame-exact** on the tunnel
launch. Card flights ride an **8-beat grid (4.571 s)** — waves launch on
0:12.00, 0:16.57, 0:21.14, 0:25.71, 0:30.29, 0:34.86 (6 waves × 5 cards =
30 flights, continuous with no empty gaps) — and the hero snaps peak on
the strongest measured downbeats: **Home 0:19.0, Tournaments 0:23.49,
Squads 0:27.99, Rankings 0:32.48**. Laptop side-texts pop on beats
(0:53.95 / 0:54.52 visible). 0.25 s fade-in, 3 s fade-out into the end
card. Builder constants: `SEG_START = 41.95`, `TOTAL = 67.0`.

## Timeline

| Time | Beat (song time) | What happens |
|------|------------------|--------------|
| 0:00–0:06 | 0:42–0:48 quiet build | Camera dives into the golden accretion disk (dense glowing bands + orbiting streaks, photon ring, stars/embers) |
| 0:06–0:08 | build rising | Wordmark ignites: **BlazeZoneX** (gold X) scales up from centre with focus-pull blur and flicker |
| 0:08–0:12 | riser peak | Prompt box types itself char-by-char with blinking cursor: **"Give it its own arena."** (+ "Website · Custom" pill), big gold orbit ring behind |
| 0:12 | **DROP** (song 0:53.95) | Tunnel launches on the beat: page cards burst from the centre vortex in 6 waves across the drop |
| 0:19.0 / 0:23.49 / 0:27.99 / 0:32.48 | strong downbeats | Hero snaps peak in sequence: **Home** → **Tournaments** → **Squads** → **Rankings** |
| 0:40–0:50 | plateau | Gallery mosaic pan across all page cards, then everything sucks back into the vortex |
| 0:50–0:59 | plateau | Laptop rises showing the golden vortex + "blazezonex"; kinetic side text pops on beats — **"Pulls you" / "right in."** |
| 0:59–1:07 | plateau + fade-out | White flash → eclipse arc rises; **end slate — "Build with BlazeZoneX." + `blazezonex.vercel.app` pill + "YOUR GAME. YOUR GLORY."** over a soft golden horizon glow |

## The web page cards

Full-viewport website hero renders (browser chrome with real URL, brand
header, eyebrow, headline, CTA pill) built from the site's page artworks
in `art/`:

| Page | Headline |
|------|----------|
| `/` (Home) | Your game. / Your glory. |
| `/tournaments` | Find your / lobby. |
| `/squads` | Team up. / Play together. |
| `/rankings` | Every win / is recorded. |
| `/community` | Clutches / live here. |
| `/` (hosts) | Four hosts. / One arena. |

## Audio

The user's Monody MP3 (192 kb/s), segment 0:41.95–1:48.95 extracted,
fades applied, two-pass loudnorm mastered to **−11 LUFS** (louder,
punchier master; TP −2.63 dBTP keeps safe headroom). No voice-over
(music only, like the reference).

## Files

| File | What it is |
|------|------------|
| `../build_web_gold.py` | Renderer (golden vortex, scenes, cards, Monody segment audio, ad end slate) |
| `contact-sheet-web-gold.png` | 12-frame proof sheet |
| `poster-web-gold.png` | Cover frame at 19.0 s (Home hero snap on the downbeat) |
| `../../blazezonex-web-gold-ultra-4k.mp4` | Final film |

Rebuild: `python3 tutorial/reel/build_web_gold.py test` for the proof
sheet, `python3 tutorial/reel/build_web_gold.py` for the full render
(needs the Monody MP3 in `tutorial/reel/` or `/tmp/monody.mp3`).
