#!/usr/bin/env python3
"""BlazeZoneX Tutorial - Instagram Reel (Hinglish edition).

Same Ultra 4K portrait film as build_reel.py (2160x3840 @30, identical
picture: centered headline stack, floating iPhone, tap pulses, grain,
fade transitions), with a Hinglish voice-over and Hinglish (Roman-script)
captions instead of pure Hindi or the English narration.

Hinglish = natural Roman Hindi mixed with the English gaming/UI terms
people actually say (sign up, tournament, Room ID, match day).

The 9 narration clips live in hinglish/audio/seg01-09.wav (voice-01,
hi-IN). This builder only renders the picture + a placeholder mix via
build_reel.build(); the final audio is replaced bit-for-bit-video with
the voice-fix v2 chain in fix_hinglish_audio.py.

  python3 build_reel_hinglish.py test   # portrait proof sheet
  python3 build_reel_hinglish.py        # full render -> ../blazezonex-tutorial-reel-ultra-4k-hinglish.mp4
"""
import os, sys, copy
sys.path.insert(0, os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ultra")))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_ultra as B

BASE = os.path.dirname(os.path.abspath(__file__))
HING = os.path.join(BASE, "hinglish")
os.makedirs(HING, exist_ok=True)

# Hinglish narration clips instead of the English Ultra ones.
B.AUD = os.path.join(HING, "audio")

# Hinglish captions (sentence list per scene). On-screen headlines and the
# phone UI stay in the website's English - only voice + captions change.
HINGLISH_SENTENCES = {
    1: ["Welcome to BlazeZoneX \u2014 aapka game, aapki shaan, ab seedha aapke phone mein.",
        "Agle ninety seconds mein: sign up karo, log in karo, apna pehla tournament join karo."],
    2: ["Step one. Enter the arena par tap karo.",
        "Display name, unique username, Player, email \u2014 12+ characters wala password.",
        "Create account par tap karo. Bas ho gaya, tum andar ho."],
    3: ["Step two \u2014 wapas aana bhi utna hi fast hai.",
        "Wahi email, wahi password. Sign in par tap karo."],
    4: ["Step three. Tournament Arena kholo.",
        "Filter lagao: Registration open, Slots available.",
        "Har card par slots bache hue dikhte hain \u2014 aur ek Join button."],
    5: ["Join tournament par tap karo.",
        "Signed in ho? Seedha Player check-in par.",
        "Signed out ho? Pehle sign in karo \u2014 phir wapas yahi."],
    6: ["Solo khel rahe ho? Koi bhi open slot pick karo.",
        "Taken slots locked rehte hain \u2014 no clash, kabhi nahi.",
        "Join tournament par tap karo. Woh slot tumhara hai."],
    7: ["Duo ya Squad? Apni team aur teammates register karo.",
        "Team nahi hai? Open for random choose karo.",
        "Solo join karo \u2014 host tumhe automatically group kar dega."],
    8: ["Aur tum registered ho.",
        "Room ID aur password match day par milenge \u2014 sirf joined players ko.",
        "Room mein 15 minute pehle aa jana.",
        "Hamesha free to play. Milte hain arena mein!"],
    9: ["BlazeZoneX. Aapka game. Aapki shaan."],
}
for sc in B.SCENES:
    sc["sentences"] = list(HINGLISH_SENTENCES[sc["n"]])

import build_reel as R
R.OUT = os.path.join(os.path.dirname(BASE), "blazezonex-tutorial-reel-ultra-4k-hinglish.mp4")

def _read(path):
    return open(path, "rb").read() if os.path.exists(path) else None

def _write(path, data):
    if data is not None:
        open(path, "wb").write(data)

if __name__ == "__main__":
    test = "test" in sys.argv
    poster_en = _read(os.path.join(BASE, "poster-reel.png"))
    sheet_en = _read(os.path.join(BASE, "contact-sheet-reel.png"))
    try:
        R.build(test=test)
    finally:
        if test:
            sheet = os.path.join(BASE, "contact-sheet-reel.png")
            if os.path.exists(sheet):
                os.replace(sheet, os.path.join(HING, "contact-sheet-reel-hinglish.png"))
            _write(sheet_en and os.path.join(BASE, "contact-sheet-reel.png"), sheet_en)
        else:
            poster = os.path.join(BASE, "poster-reel.png")
            if os.path.exists(poster):
                os.replace(poster, os.path.join(HING, "poster-reel-hinglish.png"))
            _write(os.path.join(BASE, "poster-reel.png"), poster_en)
            _write(os.path.join(BASE, "contact-sheet-reel.png"), sheet_en)
    print("HINGLISH OUT:", R.OUT)
