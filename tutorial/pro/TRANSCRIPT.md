# BlazeZoneX Tutorial (Pro) — Sign Up, Log In & Join a Tournament

Video: `../blazezonex-tutorial-pro.mp4` (1920×1080, 1:32, narrated, Apple-style iPhone presentation)
Site: https://blazezonex.vercel.app

## Chapters

| Time | Section |
|---|---|
| 0:00 | Your game. Your glory. — welcome |
| 0:12 | Step 1 · Sign up in seconds |
| 0:28 | Step 2 · Welcome back (log in) |
| 0:37 | Step 3 · Find your lobby (Tournament Arena + filters) |
| 0:48 | Step 3 · Tap Join tournament → Player check-in |
| 0:58 | Step 3 · Pick your slot (Solo) |
| 1:07 | Step 3 · Team up, or random (Duo/Squad) |
| 1:18 | Match day · You're in. Free to play. |

## Narration script

**[0:00]** Welcome to BlazeZoneX. Your game, your glory, right in your pocket. In the next two minutes, I'll show you how to sign up, log in, and join a tournament. Let's go.

**[0:12]** Step one. Tap Enter the arena, and create your free account. Display name, a unique username, Player, your email, and a password of at least twelve characters. Then tap Create account.

**[0:28]** Step two. Log in anytime with the same email and password. Tap Sign in, and you're straight back in.

**[0:37]** Step three. Open the Tournament Arena. Filter by Registration open, and Slots available. Every card shows the slots left, and a Join tournament button.

**[0:48]** Tap Join tournament. Signed in, you go straight to Player check-in. Signed out, you sign in first, then land right back here.

**[0:58]** For Solo, pick any open numbered slot. Taken slots are locked. Tap Join tournament, and it's yours.

**[1:07]** Playing Duo or Squad? Register your team name and teammates, or choose Open for random. No team name needed. The host groups you automatically.

**[1:18]** And you're in. Your Room ID and password appear here on match day, only for joined players, once the host sends them. Join the room fifteen minutes early. Free to play. See you in the arena!

## Production notes

- Rendered frame-by-frame with Pillow (`build_pro.py`), iPhone device drawn vectorially (titanium frame, Dynamic Island, screen glare, floor reflection) over a studio-gradient backdrop per scene.
- Motion: floating phone (bob/drift), animated tap-pulse rings on the exact buttons/slots being described, headline fade-and-rise, scene fades.
- Encoded with ffmpeg (libx264, CRF 17, 24 fps, 1080p), narration mixed over a soft synthesized pad.
- Regenerate: `python3 tutorial/pro/build_pro.py test` (contact sheet) / `python3 tutorial/pro/build_pro.py` (full film, needs `tutorial/pro/audio/seg01–08.mp3`).
