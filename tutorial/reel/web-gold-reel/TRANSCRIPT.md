# BlazeZoneX — Gold Web Reel, Vertical Long Cut (Ultra 4K)

Vertical **9:16 Reel-format** version of the long gold web reel
(`../web-gold/`): the same ditto reference recreation — golden
accretion-vortex dive → wordmark ignite → prompt typing → website-card
tunnel → gallery suck-back → laptop finale → eclipse end card — restaged
for portrait and synced to the same **Monody** build→drop segment.

File: `../../blazezonex-web-gold-reel-ultra-4k.mp4`
- **2160×3840 (9:16) @ 30 fps**, 1:07.00, H.264 High (CRF 16, capped
  8.5 Mbps), 74,129,532 bytes
- AAC 48 kHz stereo, measured **−14.08 LUFS / −5.99 dBTP / LRA 4.90** on
  the final file (identical Monody master as the landscape cut:
  song 0:42–1:49, two-pass loudnorm −14 LUFS)

## Timeline (identical beats to the landscape long cut)

| Time | Beat |
|------|------|
| 0:00–0:06 | Dive into the golden accretion disk (song 0:42 quiet build) |
| 0:06–0:08 | **BlazeZoneX** wordmark ignites (gold X) |
| 0:08–0:12 | Prompt types itself: **"Give it its own arena."** (+ "Website · Custom" pill), gold orbit ring |
| 0:12 | **DROP** (song 0:54) — tunnel launches on the beat, 4 card-flight waves |
| 0:16.6 / 0:23.8 / 0:31 | Hero snaps: **Home** → **Tournaments** → **Squads** |
| 0:40–0:50 | Gallery mosaic pan, then suck-back into the vortex |
| 0:50–0:59 | Laptop rises (golden vortex + "blazezonex" on screen); **"Pulls you"** top-left / **"right in."** bottom-right (portrait diagonal layout) |
| 0:59–1:07 | White flash → eclipse arc; end card **"Build with BlazeZoneX."**, fade-out |

## Portrait adaptation notes

Builder `../build_web_gold_reel.py` is a copy of the landscape
`build_web_gold.py` with portrait geometry: canvas 2160×3840, dive disk
R 620→2250, prompt ring/box recentered at y≈1900–1980, tunnel centre
y=1920, hero snap widths ≤2050, gallery cards 1720 wide panning across
the portrait width, laptop 1880 wide with side texts moved above/below
its band (they flanked it in landscape), end-card arc R 2450 rising from
y≈5480 with text at y≈1400.

Cards are the same full-viewport website hero renders (16:10) built from
`art/` (Home / Tournaments / Squads / Rankings / Community / Hosts) —
centered in the portrait frame with the starfield around them, exactly
like the reference's card moments.

## Files

| File | What it is |
|------|------------|
| `../build_web_gold_reel.py` | Portrait renderer (same scenes/audio as landscape) |
| `contact-sheet-web-gold-reel.png` | 12-frame proof sheet |
| `poster-web-gold-reel.png` | Cover frame at 17.6 s (Home hero snap) |
| `../../blazezonex-web-gold-reel-ultra-4k.mp4` | Final film |

Rebuild: `python3 tutorial/reel/build_web_gold_reel.py test` for the
proof sheet, `python3 tutorial/reel/build_web_gold_reel.py` for the full
render (needs the Monody MP3 in `tutorial/reel/` or `/tmp/monody.mp3`).
