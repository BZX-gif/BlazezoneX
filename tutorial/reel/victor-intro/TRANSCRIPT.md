# BlazeZoneX — Victor Kane Intro Film (Ultra 4K)

Character teaser for **Victor Kane, the Arena Enforcer** — Blender-style
pseudo-3D cinematography rendered in Pillow/NumPy: parallax hero-art
backdrop with camera push-in, rim-lit Victor cutout (volt/cyan/violet
silhouette glows), a deterministic pseudo-3D shard field flying past the
camera, rising embers, climax light streaks, shockwave rings, beat
flashes and heartbeat camera shake, kinetic type (name plate behind
Victor for depth occlusion, foreground subtitle, popping 100% FREE burst,
sentence captions), film grain and an end-card crossfade.

File: `../../blazezonex-victor-intro-ultra-4k.mp4`
- **2160×3840 (9:16) @ 30 fps**, 0:28, H.264 High (CRF 16, capped 7.0 Mbps)
- AAC 48 kHz stereo 253 kbps, measured **−14.35 LUFS / −1.14 dBTP** on the final file
  (two-pass loudnorm in the builder lands ≈−15.5 LUFS due to the wide cinematic
  dynamics; a final +1.25 dB trim through a limiter (level=false, limit 0.86,
  video copied) locks it to −14.35 LUFS — command in Regeneration below)

## Timeline / script (voice-00, en-IN)

| Time | Visual | Voice |
|------|--------|-------|
| 0:00–0:01 | Fade from black, embers + shards over darkened arena | — |
| 0:01 | Victor rim-light silhouette emerges from darkness | "Welcome to BlazeZoneX." |
| 0:05 | Camera push-in begins, top brand fades in | "One arena. Four hosts. Zero tolerance for cheaters." |
| 0:11 | First shockwave ring + beat flash | captions continue |
| 0:13 | "VICTOR KANE" name plate focus-pulls in *behind* Victor (depth occlusion), foreground subtitle "THE ARENA ENFORCER" | "Victor Kane. The Arena Enforcer." |
| 0:18 | Climax: streaks, burst shockwaves, riser, 100% FREE badge pops in | — |
| 0:22 | Crossfade to end card | "Your game. Your glory." |
| 0:24–0:28 | End card hold (logo, URL pill), ember drift, fade out | music tail |

## Audio

Synth pad (Ultra chords) lowered under voice with v2-style ducking
(floor 0.40), presence EQ + gentle compression on the voice track,
cinematic hits on the beat grid (1.2/4.0/7.0/10.5/14.0/18.5/22.0 s),
heartbeat sub-pulses early, a noise riser into the 18.5 s climax and
whooshes at the transitions. Two-pass loudnorm to −14 LUFS.

## Files

| File | What it is |
|---|---|
| `../build_victor_intro.py` | Renderer (picture + audio), `test` = proof sheet |
| `audio/seg01–04.wav` | Narration lines (24 kHz mono WAV, voice-00) |
| `contact-sheet-victor-intro.png` | 9-frame proof sheet |
| `poster-victor-intro.png` | Cover frame at 15 s (2160×3840) |

## Regeneration

```bash
python3 tutorial/reel/build_victor_intro.py test   # proof sheet
python3 tutorial/reel/build_victor_intro.py        # full 4K render
# loudness lock (video copied, audio re-encoded):
ffmpeg -i tutorial/blazezonex-victor-intro-ultra-4k.mp4 \
  -filter_complex "[0:a]volume=1.25dB,alimiter=limit=0.86:level=false:attack=2:release=60[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 256k -ar 48000 \
  -metadata title="BlazeZoneX - Victor Kane Intro (Ultra 4K)" -movflags +faststart /tmp/out.mp4
```

Requires Pillow, NumPy, `imageio-ffmpeg`, the Ultra sources in
`../ultra/`, `../victor-hd.png` and `../../art/arena-hero-source.png`.
