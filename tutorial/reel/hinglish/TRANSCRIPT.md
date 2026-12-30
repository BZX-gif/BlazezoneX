# BlazeZoneX Tutorial — Instagram Reel (Hinglish Edition, Ultra 4K)

## Video

File: `../../blazezonex-tutorial-reel-ultra-4k-hinglish.mp4`
- **2160×3840 (9:16) @ 30 fps**, 1:48, H.264 High (CRF 16, capped 7.0 Mbps, ~7.05 Mbps actual), 98,878,223 bytes
- AAC 48 kHz stereo 259 kbps, measured **−14.13 LUFS / −1.34 dBTP**; voice-fix v2
  measured on the Hinglish clips: 51 utterances levelled (RMS spread std 1.21 dB → 0.00 dB),
  presence (3–8 kHz) +3.1 dB; no silent 0.5 s windows in the final mix.
  **Voice-fix v2 audio chain** (phrase-level
  levelling, presence EQ, gentle compression, steadier ducked music bed,
  two-pass loudnorm −14 LUFS) — same chain as the fixed English Reel.

Same Ultra portrait film as the English Reel — identical picture, iPhone
staging, tap pulses, grain and transitions. Only the voice-over and the
sentence captions change, to **Hinglish**: natural Roman Hindi mixed with
the English gaming/UI terms people actually say (sign up, log in,
tournament, Room ID, match day). Not pure Hindi, not Devanagari.

On-screen headlines and the phone UI stay in the website's English
(Sign up in seconds / Tournament Arena / Join tournament) — brand system
unchanged; only voice + captions are Hinglish.

## Hinglish script (voice-01, hi-IN)

| # | Scene | Narration |
|---|-------|-----------|
| 01 | Welcome | Welcome to BlazeZoneX. Aapka game, aapki shaan, ab seedha aapke phone mein. Agle ninety seconds mein sign up karo, log in karo, aur apna pehla tournament join karo. |
| 02 | Step 1 · Sign up | Step one. Enter the arena par tap karo. Display name, ek unique username, Player type, email, aur baarah se zyada characters wala password daalo. Phir Create account par tap karo. Bas, ho gaya. Tum andar ho. |
| 03 | Step 2 · Log in | Step two. Wapas aana bhi utna hi fast hai. Wahi email, wahi password. Sign in par tap karo, aur tum seedha wapas apne arena mein ho. |
| 04 | Step 3 · Tournaments | Step three. Tournament Arena kholo. Registration open aur Slots available filter lagao. Har card par slots bache hue dikhte hain, aur ek Join button bhi. |
| 05 | Step 3 · Join | Join tournament par tap karo. Agar tum signed in ho, toh seedha Player check-in par pahunch jaoge. Agar signed out ho, toh pehle sign in karo, phir wapas yahi, exactly yahan. |
| 06 | Step 3 · Check-in | Solo khel rahe ho? Koi bhi open slot pick karo. Taken slots locked rehte hain, no clash, kabhi nahi. Join tournament par tap karo. Woh slot ab sirf tumhara hai. |
| 07 | Step 3 · Teams | Duo ya Squad hai? Apni team aur teammates register karo. Team nahi hai? Open for random choose karo. Solo join karo, host tumhe automatically group kar dega. |
| 08 | Match day | Aur tum registered ho. Room ID aur password match day par milenge, sirf joined players ke liye. Room mein pandrah minute pehle aa jana. Hamesha free to play. Milte hain arena mein! |
| 09 | End card | BlazeZoneX. Aapka game. Aapki shaan. |

Captions shown on screen are the same Hinglish lines (sentence-timed).

Chapters: 0:00 Welcome · 0:13 Step 1 Sign up · 0:30 Step 2 Log in ·
0:41 Step 3 Find your lobby · 0:53 Tap Join tournament · 1:04 Pick your
slot · 1:16 Team up, or random · 1:28 You're registered · 1:41 end card.

## Files

| File | What it is |
|---|---|
| `../build_reel_hinglish.py` | Hinglish picture builder (reuses `build_reel.py` + Ultra screens) |
| `../fix_hinglish_audio.py` | Voice-fix v2 chain adapted to the Hinglish clips (audio-only, video copied) |
| `audio/seg01–09.wav` | Hinglish narration (24 kHz mono WAV, voice-01) |
| `contact-sheet-reel-hinglish.png` | 9-scene proof sheet |
| `poster-reel-hinglish.png` | Reel cover frame from the Hinglish render (2160×3840) |

## Regeneration

```bash
python3 tutorial/reel/build_reel_hinglish.py test   # proof sheet
python3 tutorial/reel/build_reel_hinglish.py        # full 4K picture render (~10 min, 2 cores)
python3 tutorial/reel/fix_hinglish_audio.py tutorial/blazezonex-tutorial-reel-ultra-4k-hinglish.mp4 tutorial/reel/hinglish/voicefix-tmp.mp4
# verify loudness, then move voicefix-tmp.mp4 over the canonical Hinglish file
```

Requires Pillow, NumPy, `imageio-ffmpeg`, plus the Ultra sources in
`../ultra/` and the English Reel builders in `../`.
