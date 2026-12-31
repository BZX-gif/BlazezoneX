# BlazeZoneX Tutorial — Instagram Reel (Ultra 4K Portrait) + Thumbnail

## Reel video

File: `../blazezonex-tutorial-reel-ultra-4k.mp4`
- **2160×3840 (9:16) @ 30 fps**, 1:51, H.264 High (CRF 16, capped 7.0 Mbps, ~7.05 Mbps actual), 100.6 MB
- AAC 48 kHz stereo, mastered to **−14.09 LUFS / −0.98 dBTP** (same mix as the landscape Ultra film)

Same content, narration and music as the landscape Ultra cut, re-staged for portrait:
centered headline stack on top, large floating iPhone below, per-scene colour glow,
floor reflection, tap pulses on the exact controls, sentence-timed captions,
focus-pull headlines, light sweep, subtle film grain, end card with site URL.

Chapters: 0:00 welcome · 0:13 Step 1 Sign up · 0:30 Step 2 Log in · 0:40 Step 3 Find your lobby ·
0:54 Tap Join tournament · 1:05 Pick your slot · 1:17 Team up, or random · 1:29 You're registered · 1:44 end card.

### Instagram upload notes
- Upload the 2160×3840 master as-is: Instagram transcodes to 1080×1920, and starting
  from the 4K master gives its encoder the best possible source (sharper result than
  uploading a 1080p file).
- Duration 1:51 is within Reel limits.
- Cover frame: `poster-reel.png` (2160×3840 frame at 3 s) or pick any frame in-app.

## Thumbnail (website-matching, ultra)

| File | Size | Use |
|---|---|---|
| `thumbnail-ultra-8k.png` | 7680×4320 | 8K master (design render) |
| `thumbnail-4k.png` | 3840×2160 | Supersampled 4K export — YouTube/general thumbnail |
| `poster-reel.png` | 2160×3840 | Reel cover frame |

Design matches the website system: deep-navy studio backdrop, volt `#C6FF4A` + cyan accents,
Inter/Manrope type, BlazeZoneX header lockup, the site's own CTA pills
("Enter the arena →" / "Explore tournaments"), feature chips (Free entry · 48-player lobby ·
Room ID on match day), and the Tournament Arena phone screen with a tap ring on the
Join tournament button.

Note on "24K": there is no 24K display/upload standard — platforms cap at 4K (YouTube) or
1080p (Instagram). The thumbnail is therefore designed at **8K (7680×4320)** and exported
at 4K supersampled, which is the maximum useful resolution and stays razor-sharp at any
display size.

## Sources & regeneration

| File | What it is |
|---|---|
| `build_reel.py` | Portrait renderer + thumbnail builder (imports screens/audio/fonts from `../ultra/`) |
| `contact-sheet-reel.png` | 9-scene portrait proof sheet |
| `poster-reel.png` | Reel cover frame (2160×3840) |

```bash
python3 tutorial/reel/build_reel.py test    # portrait proof sheet + crop QA
python3 tutorial/reel/build_reel.py thumb   # 8K thumbnail + 4K export
python3 tutorial/reel/build_reel.py         # full reel render (~10 min on 2 cores)
```

Requires Pillow, NumPy, `imageio-ffmpeg`, plus the Ultra sources in `../ultra/`
(audio WAVs, fonts, `build_ultra.py` — the reel reuses its screen builders and audio mix).

## YouTube thumbnail v2 — Victor (website-style, ultra 8K)

A different concept from the v1 phone thumbnail and from the video's first frame:
built from the website's own assets — `art/arena-hero-source.png` backdrop with
**Victor Kane, the Arena Enforcer** (`public/host-victor.png` character, AI-enhanced
to `victor-hd.png` for large-scale use) standing front-right with volt/cyan rim
light, crystal shards, embers and light streaks, "100% FREE" burst badge, and
huge left-side type ("JOIN YOUR FIRST TOURNAMENT.").

| File | Size | Use |
|---|---|---|
| `yt-thumbnail-victor-8k.png` | 7680×4320, 14.8 MB | 8K master |
| `yt-thumbnail-victor-4k.png` | 3840×2160, 6.1 MB | 4K PNG |
| `yt-thumbnail-victor-4k.jpg` | 3840×2160, 0.98 MB | **YouTube upload (under the 2 MB limit)** |
| `victor-hd.png` | 576×1843 | Enhanced Victor cutout source |
| `build_yt_thumb.py` | — | `test` = 4K preview, no arg = 8K+4K exports |

Regenerate: `python3 tutorial/reel/build_yt_thumb.py` (needs Pillow/NumPy + `../ultra/fonts`).

## Reel voice fix v2 (audio-only)

The reel picture was kept bit-identical (video stream copied); only the audio was rebuilt
(`fix_reel_audio.py`) after feedback that the voice sounded faded/low-quality:

- **Phrase-level levelling** — all 51 spoken phrases RMS-matched to a common median
  (spread 6.5 dB → 0.0 dB on the voice track), removing the per-phrase level swings
  that read as "fading" between sentences.
- **Presence/clearity EQ** — highpass 70 Hz, +3.2 dB @ 2.8 kHz, +2.2 dB @ 6.2 kHz,
  +1.5 dB shelf @ 9.5 kHz (3–8 kHz energy +2.0 dB measured).
- **Gentle compression** (2.8:1) + limiter; removed the v1 tanh soft-clip saturation.
- **Music bed lowered 6 dB** with shallower, slower ducking (floor 0.40 vs 0.22) —
  steadier bed, less pumping in the TTS pauses.
- Re-mastered two-pass loudnorm: **−14.17 LUFS / −1.39 dBTP** (measured on final file),
  AAC raised to 256 kbps. File: 101,498,001 bytes; video stream unchanged (7048 kb/s).

## Reel cover v2 — Victor (portrait, like the YT thumbnail)

Designed Reel cover matching the Victor YouTube thumbnail concept, portrait 9:16:
website arena hero art (defocused/darkened backdrop) with Victor Kane standing
front-center, crystal shards/embers/light streaks, "100% FREE" burst badge and
stacked JOIN YOUR FIRST TOURNAMENT type. Key content sits inside Instagram's
center 3:4 profile-grid crop safe zone.

| File | Size | Use |
|---|---|---|
| `reel-cover-victor-8k.png` | 4320×7680, 10.2 MB | Portrait 8K master |
| `reel-cover-victor-4k.png` | 2160×3840, 4.3 MB | 4K PNG |
| `reel-cover-victor-4k.jpg` | 2160×3840, 0.7 MB | Upload-ready JPG |

Builder: `build_reel_cover.py` (`test` = 4K preview, no arg = 8K + 4K exports).

## Hinglish edition (Ultra 4K Reel)

Same Ultra portrait film with a **Hinglish** voice-over and Hinglish
(Roman-script) captions — natural Roman Hindi + English gaming/UI terms,
not pure Hindi/Devanagari. Picture and headline/UI system unchanged;
voice-fix v2 audio chain applied (51 utterances levelled, presence +3.1 dB,
−14.13 LUFS / −1.34 dBTP measured, AAC 256 kbps, video copied).

| File | Size | Use |
|---|---|---|
| `../blazezonex-tutorial-reel-ultra-4k-hinglish.mp4` | 2160×3840, 1:48, 98.9 MB | **Hinglish Reel upload** |
| `hinglish/poster-reel-hinglish.png` | 2160×3840 | Hinglish cover frame |
| `hinglish/contact-sheet-reel-hinglish.png` | — | 9-scene proof sheet |
| `hinglish/audio/seg01–09.wav` | 24 kHz mono | Hinglish narration (voice-01) |
| `build_reel_hinglish.py` / `fix_hinglish_audio.py` | — | Builders (see `hinglish/TRANSCRIPT.md`) |

## Victor Kane intro film (Ultra 4K)

28s cinematic character teaser — Blender-style pseudo-3D in Pillow/NumPy:
parallax arena backdrop with camera push-in, rim-lit Victor (volt/cyan/
violet glows), pseudo-3D shard field, embers, climax streaks, shockwave
rings, beat flashes/heartbeat shake, kinetic type (name plate behind
Victor, foreground subtitle, 100% FREE burst, captions, grain, end-card
crossfade). Voice-00 English lines over synth pad + cinematic hits/
heartbeat/riser, presence EQ + ducking, loudnorm-locked.

| File | Size | Use |
|---|---|---|
| `../blazezonex-victor-intro-ultra-4k.mp4` | 2160×3840, 0:28 | **Victor intro Reel (upload-ready)** |
| `victor-intro/poster-victor-intro.png` | 2160×3840 | Cover frame (15 s) |
| `victor-intro/contact-sheet-victor-intro.png` | — | 9-frame proof sheet |
| `build_victor_intro.py` | — | Builder (see `victor-intro/TRANSCRIPT.md`) |

## Full-website Reel (Ultra 4K, VYU-style)

Website-showcase Reel in the reference black-hole ad structure, restaged
for BlazeZoneX: volt/cyan vortex dive → BlazeZoneX wordmark ignite →
prompt typing ("Give India its own arena.") → the site's own pages
(Home/Tournaments/Squads/Rankings/Community/Hosts as browser-chrome web
cards in `web-reel/cards/`) flying through a 3D tunnel with the Home card
snapping to hero → gallery pan → laptop finale ("Pulls you right in.") →
eclipse end card. Music/SFX only (synth pad, dive sweep, typing ticks,
card whooshes, hits, risers), −14.14 LUFS measured. See
`web-reel/TRANSCRIPT.md`.

| File | Size | Use |
|---|---|---|
| `../blazezonex-web-reel-ultra-4k.mp4` | 2160×3840, 0:16 | **Full-website Reel (upload-ready)** |
| `web-reel/poster-web-reel.png` | 2160×3840 | Cover frame (8.55 s hero snap) |
| `web-reel/contact-sheet-web-reel.png` | — | 13-frame proof sheet |
| `build_web_reel.py` | — | Builder (cards + vortex + scenes + audio) |
