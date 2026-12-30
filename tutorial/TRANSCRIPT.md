# BlazeZoneX Tutorial — Sign Up, Log In & Join a Tournament

Video: `blazezonex-signup-login-join-tutorial.mp4` (1280×720, 2:29, narrated)
Site: https://blazezonex.vercel.app

## Chapters

| Time | Section |
|---|---|
| 0:00 | Welcome — what this tutorial covers |
| 0:14 | Step 1 · Sign up — tap “Enter the arena” |
| 0:26 | Step 1 · Sign up form — name, @username, Player, email, 12+ character password |
| 0:42 | Step 2 · Log in — same email + password, tap Sign in |
| 0:56 | Step 3 · Open the Tournament Arena |
| 1:09 | Step 3 · Filter for open lobbies (Status: Registration open, Slots available) |
| 1:25 | Step 3 · Tap “Join tournament” on a card |
| 1:38 | Step 3 · Solo — pick an open slot, tap Join tournament |
| 1:51 | Step 3 · Duo/Squad teams vs Open for random |
| 2:08 | You’re registered — room details on match day |

## Narration script

**[0:00]** Welcome to BlazeZoneX, India's home for Free Fire tournaments. In this short tutorial, I'll show you how to create your free account, log in, and join a tournament to book your slot. Let's get started!

**[0:14]** Step one: create your account. Open BlazeZoneX in your browser, and on the home page tap the green button labelled Enter the arena. That takes you straight to the sign-up page.

**[0:26]** Fill in your display name, and choose a username. That's your unique, at-handle, like aaravff. Keep the account type as Player. Then enter your email, and a password of at least twelve characters. Finally, tap Create account.

**[0:42]** Step two: log in. Next time you visit, open the login page, enter the same email and password you just created, and tap Sign in. New here? The Create an account link at the bottom takes you back to sign-up.

**[0:56]** Step three: find a tournament. Tap Tournaments in the top menu to open the Tournament Arena, where every free lobby is listed, with its format, match date, host, and slots remaining.

**[1:09]** Use the filters to narrow things down. For example, set Status to Registration open, and tick Slots available. On each card, the green badge means registration is open, and the Join tournament button is your way in.

**[1:25]** Tap Join tournament on the card for the tournament you want. If you're already signed in, it takes you straight to the Player check-in section of that tournament's page. If you're signed out, you'll sign in first, then land right back here.

**[1:38]** This is the registration form. For a Solo tournament, pick any open numbered slot. Taken slots are locked. Then tap Join tournament to confirm, and your slot is booked instantly.

**[1:51]** Playing Duo or Squad? Team tournaments ask for a team name, plus each teammate's, at-username, and you pick a team slot. Or choose Open for random, and tap Join as random. No team name is needed there, and the host groups you automatically.

**[2:08]** You'll see a message saying You are registered, with your slot or team, and you'll appear in the participants list. On match day, your Room ID and password appear here, and on your dashboard, only for joined players, once the host sends them. Join the custom room fifteen minutes early. That's it. Free to play. See you in the arena!

## Regenerating

- Slides: `python3 tutorial/build_slides.py` (Pillow; renders `tutorial/slides/`)
- Video: `python3 tutorial/build_video.py` (ffmpeg via `imageio-ffmpeg`; needs Pillow + `imageio-ffmpeg`, narration clips in `tutorial/audio/`)
