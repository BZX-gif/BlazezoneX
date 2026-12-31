# BlazeZoneX — Gold Web Reel, Vertical Long Cut · Masterpiece Pass (Ultra 4K)

Vertical **9:16 Reel-format** version of the long gold web reel
(`../web-gold/`), upgraded (vertical only — landscape untouched) with a
billion-dollar transition redesign and a **real photo eclipse** end
card. **Colour theme: website volt (198,255,74) + cyan (64,214,255)** —
vortex bands, rings, pills, glows, embers and the eclipse corona (tinted
icy cyan-white from the golden photo) all remapped to brand. The
landscape cut stays golden; this theme change is vertical-only. Same Monody build→drop beat sync as the landscape cut.

File: `../../blazezonex-web-gold-reel-ultra-4k.mp4`
- **2160×3840 (9:16) @ 30 fps**, 1:07.00, H.264 High (CRF 16, capped
  8.5 Mbps), 74,183,032 bytes
- AAC 48 kHz stereo, measured **−11.08 LUFS / −2.63 dBTP / LRA 4.90** on
  the final file (identical Monody master as the landscape cut:
  song 0:41.95–1:48.95, two-pass loudnorm −11 LUFS / −1.2 dBTP)

## Masterpiece pass (vertical only)

- **Real eclipse end card** — the drawn gold arc is retired. A
  photo-realistic total-eclipse asset (`eclipse-photo.jpg`, black disc +
  corona channel-tinted icy cyan-white and radially feathered) rises through
  the lower frame with a slow corona "breathing" pulse, under the ad
  slate: **"Build with BlazeZoneX." + `blazezonex.vercel.app` pill +
  "YOUR GAME. YOUR GLORY."**
- **Dive bloom** — as the camera dives in (0:05.5–0:06.2) the vortex
  core ignites into a white-hot radial-gradient bloom with an anamorphic
  flare streak, then the **logo ignites out of the lingering glow**
  (no hard cut).
- **Prompt implode** — on the drop the prompt box collapses into the
  vortex mouth (0.82 shrink in 0.55 s), then the tunnel launches with a
  **shockwave burst orb + thick soft energy pulse** at 0:12.00.
- **Hero snap landing flashes** — every snap (Home 0:19.0, Tournaments
  0:23.49, Squads 0:27.99, Rankings 0:32.48 on the measured downbeats)
  lands with a golden bloom halo behind the card.
- **Premium cross-dissolves** replace two hard cuts: tunnel→gallery
  (0:39.55–0:40.0) and gallery suck-back→laptop (0:49.6–50.05), rendered
  as true blends in `render()`.

All glows use one cached numpy radial-gradient sprite (`glow_sprite()`),
tinted warm white and alpha-modulated per use.

## Beat sync (identical to landscape)

Segment start 41.95 puts the drop (song 0:53.95) at reel **0:12.00**
frame-exact on the tunnel launch. 6 flight waves on the 8-beat grid
(0:12.00 → 0:34.86, continuous 30 flights), hero snaps peaking on the
strongest downbeats, laptop texts popping on beats at 0:53.95 / 0:54.52.

## Timeline

| Time | Beat |
|------|------|
| 0:00–0:06.2 | Dive into the volt/cyan accretion disk; core blooms icy-white with volt flare streak at the end (song 0:42 quiet build) |
| 0:06.2–0:08 | **BlazeZoneX** wordmark ignites out of the lingering core glow (gold X) |
| 0:08–0:12 | Prompt types itself: **"Give it its own arena."** (+ "Website · Custom" pill), then implodes into the vortex mouth on the drop |
| 0:12 | **DROP** — shockwave burst orb + energy pulse; tunnel launches, 6 card-flight waves burst from the vortex |
| 0:19.0 / 0:23.49 / 0:27.99 / 0:32.48 | Hero snaps on downbeats with golden landing flashes: **Home** → **Tournaments** → **Squads** → **Rankings** |
| 0:40–0:50 | Gallery mosaic pan (cross-dissolve in), then suck-back into the vortex (cross-dissolve out) |
| 0:50–0:59 | Laptop rises (golden vortex + "blazezonex" on screen); **"Pulls you"** top-left / **"right in."** bottom-right |
| 0:59–1:07 | White flash → **real photo eclipse rises**, corona breathing; ad slate — **"Build with BlazeZoneX." + `blazezonex.vercel.app` + "YOUR GAME. YOUR GLORY."**, fade-out |

## Portrait adaptation notes

Builder `../build_web_gold_reel.py` is a copy of the landscape
`build_web_gold.py` with portrait geometry: canvas 2160×3840, dive disk
R 620→2250, prompt ring/box recentered at y≈1900–1980, tunnel centre
y=1920, hero snap widths ≤2050, gallery cards 1720 wide, laptop 1880
wide with side texts above/below its band, eclipse sprite 1760² rising
to centre y≈2740, ad slate at y≈1250.

## Files

| File | What it is |
|------|------------|
| `../build_web_gold_reel.py` | Portrait renderer (gradient glows, dissolves, real eclipse) |
| `eclipse-photo.jpg` | Photo-realistic eclipse asset for the end card |
| `contact-sheet-web-gold-reel.png` | 12-frame proof sheet |
| `poster-web-gold-reel.png` | Cover frame at 19.0 s (Home snap + golden landing flash) |
| `../../blazezonex-web-gold-reel-ultra-4k.mp4` | Final film |

Rebuild: `python3 tutorial/reel/build_web_gold_reel.py test` for the
proof sheet, `python3 tutorial/reel/build_web_gold_reel.py` for the full
render (needs the Monody MP3 in `tutorial/reel/` or `/tmp/monody.mp3`,
and `eclipse-photo.jpg` beside this transcript).
