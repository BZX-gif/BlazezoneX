# BlazeZoneX Tutorial (Ultra 4K) — Sign Up, Log In & Join a Tournament

Video: `../blazezonex-tutorial-ultra-4k.mp4` — **3840×2160 @ 30 fps**, 1:51, H.264 High (CRF 16, capped 6.4 Mbps — share copy; see note below), AAC 48 kHz stereo 192 kbps.
Site: https://blazezonex.vercel.app

This is the third-generation edit, rebuilt from scratch after the 1080p Pro cut was rejected for soft picture quality and fading voice levels.

## What changed vs. the Pro (1080p) cut

- **True 4K end-to-end** — screens redesigned at 868×1880 (2× the old art), iPhone sprite supersampled and downscaled, single-generation encode. No upscaled frames anywhere.
- **Real typography** — Inter (headlines/UI) and Manrope (eyebrows) variable fonts at true weights, replacing the blocky system font.
- **Motion design** — phone enters with a rise, floats with a breathing shadow, slow 5% push-in across every scene, a light sweep crosses the screen, headlines focus-pull from blur, tap pulses land on the exact controls, subtle animated film grain, sentence-timed burned-in captions.
- **Voice fixed properly** — narration re-recorded as 384 kbps WAV (the old MP3s were 32 kbps). Each clip is trimmed and RMS-levelled to the same loudness, placed on a continuous timeline with no dead gaps, over a synthesized pad that is **sidechain-ducked ~9 dB under the voice** and swells in the breaths. Master is two-pass loudnormed: **−14.1 LUFS, −1.0 dB true peak** (verified on the final file), with no near-silent windows anywhere.

## Chapters

| Time | Section |
|---|---|
| 0:00 | Your game. Your glory. — welcome |
| 0:13 | Step 1 · Sign up in seconds |
| 0:30 | Step 2 · Welcome back (log in) |
| 0:40 | Step 3 · Find your lobby (arena + filters) |
| 0:54 | Step 3 · Tap Join tournament → Player check-in |
| 1:05 | Step 3 · Pick your slot (Solo) |
| 1:17 | Step 3 · Team up, or random (Duo/Squad) |
| 1:29 | Match day · You're in. Free to play. |
| 1:44 | BlazeZoneX end card — blazezonex.vercel.app |

## Narration script

1. "Welcome to BlazeZoneX — your game, your glory, right in your pocket. In the next ninety seconds, I'll show you how to sign up, log in, and join your first tournament."
2. "Step one. Tap Enter the arena. Add your display name, choose a unique username, select Player, then your email and a strong password — at least twelve characters. Tap Create account. Done. You're in."
3. "Step two. Coming back is just as fast. Enter the same email and password, tap Sign in — and you're right back where you left off."
4. "Step three. Open the Tournament Arena. Filter to Registration open, and Slots available. Every tournament card shows exactly how many slots are left — and a Join tournament button."
5. "Tap Join tournament. If you're signed in, you land straight on Player check-in. If you're signed out, you sign in first — then return right here automatically."
6. "Playing Solo? Pick any open slot. Taken slots stay locked, so there's never a clash. Tap Join tournament, and that slot is yours."
7. "Playing Duo or Squad? Register your team name and your teammates' usernames. No team? Choose Open for random — join solo, and the host groups you automatically."
8. "And you're registered. On match day, your Room ID and password appear right here — visible only to players who've joined, when the host sends them. Join the room fifteen minutes early. Free to play. See you in the arena."
9. "BlazeZoneX. Your game. Your glory."

## Files

| File | What it is |
|---|---|
| `../blazezonex-tutorial-ultra-4k.mp4` | Finished film (92.2 MB share copy; audio bit-identical to the 107.6 MB master render) |
| `poster-4k.png` | 3840×2160 poster frame |
| `contact-sheet-4k.png` | Proof sheet of all 9 scenes |
| `build_ultra.py` | Full renderer (video + audio mix) |
| `audio/seg01–09.wav` | Narration clips (384 kbps WAV) |
| `fonts/` | Inter + Manrope variable fonts |

## Regenerate

```bash
python3 tutorial/ultra/build_ultra.py test   # proof sheet + screen crop QA
python3 tutorial/ultra/build_ultra.py         # full 4K film (~10 min on 2 cores)
```

Requires Pillow, NumPy, `imageio-ffmpeg`, the fonts in `fonts/`, and ffmpeg's libx264 + loudnorm filters (all bundled with the imageio-ffmpeg binary).

Note on versions: the master render was encoded CRF 16 capped at 7.5 Mbps (107.6 MB), which exceeds GitHub's 100 MB per-file limit — and the sandbox cannot reach GitHub's release-upload host. The committed film is therefore a share copy re-capped at 6.4 Mbps (92.2 MB, video re-encoded, **audio copied bit-for-bit** so the −14.1 LUFS mix is unchanged). At 4K on this low-motion content the difference is not visible; verify with the crop QA in `build_ultra.py test` renders. Re-cap value lives in the encode command in `build_ultra.py` (`-maxrate`).

## Voice fix v2 applied to landscape Ultra (audio-only)

Same audio rebuild first applied to the reel (`../reel/fix_reel_audio.py`, accepts
src/out path arguments), now also on this landscape film. Video stream copied
unchanged from the 92.2 MB share copy (3840×2160, 6442 kb/s); only audio replaced:

- Phrase-level levelling: all 51 spoken phrases RMS-matched (spread 6.5 dB → 0.0 dB)
- Presence EQ (+3.2 dB @ 2.8 kHz, +2.2 dB @ 6.2 kHz, shelf @ 9.5 kHz; 3–8 kHz energy +2.0 dB)
- Gentle compression + limiter; removed v1 tanh soft-clip saturation
- Music bed −6 dB with shallower/slower ducking (floor 0.40 vs 0.22)
- Two-pass loudnorm measured on final file: **−14.17 LUFS / −1.39 dBTP**, AAC ≈256 kbps
- New file size: 93,089,827 bytes (still under GitHub's 100 MiB limit)
