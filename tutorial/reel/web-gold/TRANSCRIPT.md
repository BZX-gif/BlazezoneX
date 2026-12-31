# BlazeZoneX — Gold Web Reel (Ultra 4K)

**Ditto same-to-same recreation** of the user-supplied reference
black-hole website ad: golden accretion-vortex dive → wordmark ignite →
prompt typing → website-card tunnel → gallery pan / suck-back → laptop
finale → eclipse end card. Same structure, same cuts, **the same song**
(the reference track itself, extracted and loudness-matched) — only the
brand and the website pages are replaced with BlazeZoneX.

File: `../../blazezonex-web-gold-ultra-4k.mp4`
- **3840×2160 (16:9) @ 30 fps**, 0:14.42, H.264 High (CRF 16, capped
  10 Mbps), 19,359,203 bytes
- AAC 48 kHz stereo, measured **−14.02 LUFS / −1.78 dBTP / LRA 5.60** on
  the final file (reference track input: −13.87 LUFS / −1.65 dBTP /
  LRA 5.60 — track identity and dynamics preserved; two-pass loudnorm
  −14 LUFS / −1.5 dBTP / LRA 11 in the builder)

## Timeline (mirrors the reference cuts)

| Time | Beat |
|------|------|
| 0:00–0:02.3 | Camera dives into the golden accretion disk (dense glowing bands + orbiting streaks, photon ring, stars/embers) until the core fills the frame |
| 0:02.3–0:03.35 | Wordmark ignites: **BlazeZoneX** (gold X) scales up from centre with focus-pull blur and flicker |
| 0:03.35–0:05.95 | Prompt box types itself char-by-char with blinking cursor: **"Give it its own arena."** (+ "Website · Custom" pill), big gold orbit ring behind |
| 0:05.95–0:09.2 | Tunnel flight: BlazeZoneX pages (Tournaments, Rankings, Squads, Community, Hosts) spiral out of the centre vortex; the **Home page card snaps into hero focus** at ~7.85–8.5 s |
| 0:09.2–0:11.3 | Gallery mosaic pan across the page cards, then all cards suck back into the vortex |
| 0:11.3–0:13.05 | Laptop rises showing the golden vortex + "blazezonex" on screen; kinetic side text — **"Pulls you" / "right in."** |
| 0:13.05–0:14.42 | White flash → eclipse arc rises from the bottom; end card — **"Build with BlazeZoneX."** over a soft golden horizon glow |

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

## Audio — the same song

No synthesized bed and no voice-over (like the reference): the audio is
the **reference video's own music track**, extracted from the
user-supplied reference file (`../SaveInta.com_*.mp4`, also on `main`)
and two-pass loudnormed to −14 LUFS. Builder finds the reference file
automatically (`tutorial/reel/SaveInta.com_*.mp4` or `/tmp/ref-reel.mp4`).

## Files

| File | What it is |
|------|------------|
| `../build_web_gold.py` | Renderer (golden vortex, scenes, cards, reference-track audio) |
| `contact-sheet-web-gold.png` | 14-frame proof sheet |
| `poster-web-gold.png` | Cover frame at 8.1 s (hero Home card snap, mid-flight) |
| `../../blazezonex-web-gold-ultra-4k.mp4` | Final film |

Rebuild: `python3 tutorial/reel/build_web_gold.py test` for the proof
sheet, `python3 tutorial/reel/build_web_gold.py` for the full render.
