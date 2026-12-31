# BlazeZoneX — Gold Web Reel, Long Cut (Ultra 4K)

Long version of the ditto same-to-same recreation of the reference
black-hole website ad (golden accretion-vortex dive → wordmark ignite →
prompt typing → website-card tunnel → gallery pan / suck-back → laptop
finale → eclipse end card), stretched to **1:07** so it rides the
build→drop arc of the user's song **TheFatRat — Monody (feat. Laura
Brehm)** (`tutorial/reel/TheFatRat - Monody (feat. Laura Brehm).mp3`,
uploaded to `main`).

File: `../../blazezonex-web-gold-ultra-4k.mp4` (same path as the 14 s
cut — this long cut replaces it)
- **3840×2160 (16:9) @ 30 fps**, 1:07.00, H.264 High (CRF 16, capped
  8.5 Mbps), 74,270,243 bytes
- AAC 48 kHz stereo, measured **−14.08 LUFS / −5.99 dBTP / LRA 4.90** on
  the final file (two-pass loudnorm −14 LUFS / −1.5 dBTP / LRA 11;
  Monody is a hot master, so linear loudnorm lands TP well under target —
  integrated loudness is on target)

## Song segment & sync

Energy analysis (0.5 s RMS) of the full 4:50 track: verse/intro 0–38 s,
quiet pre-drop build 38–53 s, **drop plateau 54–158 s** at peak energy.
The reel uses **song 0:42 → 1:49 (67 s)**: the quiet build carries the
dive/logo/prompt, and the **drop lands at reel 0:12 exactly on the tunnel
launch**. Reel 0:12–1:07 rides the drop plateau; 0.25 s fade-in and a
3 s fade-out resolve the end card. Builder constants: `SEG_START = 42.0`,
`TOTAL = 67.0`.

## Timeline

| Time | Beat (song time) | What happens |
|------|------------------|--------------|
| 0:00–0:06 | 0:42–0:48 quiet build | Camera dives into the golden accretion disk (dense glowing bands + orbiting streaks, photon ring, stars/embers) |
| 0:06–0:08 | build rising | Wordmark ignites: **BlazeZoneX** (gold X) scales up from centre with focus-pull blur and flicker |
| 0:08–0:12 | riser peak | Prompt box types itself char-by-char with blinking cursor: **"Give it its own arena."** (+ "Website · Custom" pill), big gold orbit ring behind |
| 0:12 | **DROP** (song 0:54) | Tunnel launches on the beat: page cards spiral out of the centre vortex in 4 waves across the drop |
| 0:16.6 / 0:23.8 / 0:31 | drop plateau | Hero snaps in sequence: **Home** → **Tournaments** → **Squads** cards fly to full-frame focus and whip back out |
| 0:40–0:50 | plateau | Gallery mosaic pan across all page cards, then everything sucks back into the vortex |
| 0:50–0:59 | plateau | Laptop rises showing the golden vortex + "blazezonex"; kinetic side text — **"Pulls you" / "right in."** |
| 0:59–1:07 | plateau + fade-out | White flash → eclipse arc rises; end card — **"Build with BlazeZoneX."** over a soft golden horizon glow, fading to black |

## The web page cards

Full-viewport website hero renders (browser chrome with real URL, brand
header, eyebrow, headline, CTA pill) built from the site's page artworks
in `art/` (same card set as the vertical web reel):

| Page | Headline |
|------|----------|
| `/` (Home) | Your game. / Your glory. |
| `/tournaments` | Find your / lobby. |
| `/squads` | Team up. / Play together. |
| `/rankings` | Every win / is recorded. |
| `/community` | Clutches / live here. |
| `/` (hosts) | Four hosts. / One arena. |

## Audio

The user's Monody MP3 (192 kb/s), segment 0:42–1:49 extracted, fades
applied, two-pass loudnorm mastered to −14 LUFS. No voice-over (like the
reference — music only). The previous 14 s cut used the reference video's
own track; this long cut replaces it with Monody per the user's request.

## Files

| File | What it is |
|------|------------|
| `../build_web_gold.py` | Renderer (golden vortex, scenes, cards, Monody segment audio) |
| `contact-sheet-web-gold.png` | 12-frame proof sheet |
| `poster-web-gold.png` | Cover frame at 17.6 s (Home hero snap) |
| `../../blazezonex-web-gold-ultra-4k.mp4` | Final film |

Rebuild: `python3 tutorial/reel/build_web_gold.py test` for the proof
sheet, `python3 tutorial/reel/build_web_gold.py` for the full render
(needs the Monody MP3 in `tutorial/reel/` or `/tmp/monody.mp3`).
