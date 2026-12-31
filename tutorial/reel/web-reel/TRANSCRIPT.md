# BlazeZoneX — Full-Website Reel (Ultra 4K)

Vertical website-showcase Reel in the structure of the reference
black-hole website ad (gold accretion-disk dive → logo ignite → AI prompt
typing → website cards flying through a vortex tunnel → gallery pan →
laptop finale → eclipse end card), restaged for BlazeZoneX in its
volt/cyan arena-portal colours. **No voice-over** (like the reference —
music and SFX only).

File: `../../blazezonex-web-reel-ultra-4k.mp4`
- **2160×3840 (9:16) @ 30 fps**, 0:16, H.264 High (CRF 16, capped 7.0 Mbps)
- AAC 48 kHz stereo, measured **−14.14 LUFS / −1.14 dBTP** on the final file
  (15,252,328 bytes before the loudness-lock trim; two-pass loudnorm in the
  builder lands ≈−14.7 LUFS, final +0.6 dB limiter trim (level=false,
  limit 0.86, video copied) locks −14.14 LUFS)

## Timeline

| Time | Beat |
|------|------|
| 0:00–0:02 | Camera dives into the volt/cyan accretion vortex (continuous glowing bands + orbiting streaks, photon ring, stars/embers) until the core fills the frame |
| 0:02–0:03 | Wordmark ignites: "BlazeZoneX" scales up from centre with focus-pull blur and flicker |
| 0:03–0:06 | Prompt box types itself char-by-char with blinking cursor: **"Give India its own arena."** (+ "Arena · Custom" pill), big volt orbit ring behind |
| 0:06–0:10 | Tunnel flight: the site's own pages (Tournaments, Rankings, Squads, Community, Hosts) spiral out of the centre vortex; the **Home page card snaps into hero focus** at 8.5 s |
| 0:10–0:12 | Gallery pan across Tournaments / Squads / Rankings cards, then all cards suck back into the vortex |
| 0:12–0:14 | Laptop rises showing the homepage; kinetic side text slides in: **"Pulls you" / "right in."** |
| 0:14–0:16 | Eclipse arc rises from the bottom; end card — BlazeZoneX, "Your game. Your glory.", URL pill |

## The web page cards

`cards/card-*.png` are full-viewport website hero renders (browser
chrome with real URL, brand header, eyebrow, headline, CTA pill) built
from the site's page artworks in `art/`:

| Card | Page | Headline |
|------|------|----------|
| `card-home.png` | `/` | Your game. / Your glory. |
| `card-tournaments.png` | `/tournaments` | Find your / lobby. |
| `card-squads.png` | `/squads` | Team up. / Play together. |
| `card-rankings.png` | `/rankings` | Every win / is recorded. |
| `card-community.png` | `/community` | Clutches / live here. |
| `card-hosts.png` | `/` (hosts) | Four hosts. / One arena. |

## Audio (synthesized, no voice)

Ultra synth pad bed with: dive sub-sweep + rising noise (0–2.3 s), logo
hit (2.35 s), prompt hit + per-character typing ticks (3.9–5.4 s),
tunnel riser + card whooshes (5.6–9 s), hero-card snap hit (8.5 s),
gallery glide (9.9 s), suck-back whoosh (11.45 s), laptop/text pops
(12.75/13.3 s), finale hit + shimmer (14.4 s). Peak-normalised,
two-pass loudnorm −14 LUFS.

## Files

| File | What it is |
|---|---|
| `../build_web_reel.py` | Renderer (cards, vortex, scenes, audio) |
| `cards/card-*.png` | Website page card renders (1500×940) |
| `contact-sheet-web-reel.png` | 13-frame proof sheet |
| `poster-web-reel.png` | Cover frame at 8.55 s (hero card snap) |

## Regeneration

```bash
python3 tutorial/reel/build_web_reel.py test   # proof sheet + cards
python3 tutorial/reel/build_web_reel.py        # full 4K render (~480 frames)
```

Requires Pillow, NumPy, `imageio-ffmpeg`, the Ultra sources in
`../ultra/` and page artworks in `../../art/`.

Reference note: structure inspired by the user-supplied reference Reel
(VYU black-hole website ad, landscape 14.4 s, uploaded to
`../SaveInta.com_*.mp4` on main). Only the structure/technique is matched;
all visuals, text and audio are original BlazeZoneX assets.
