#!/usr/bin/env python3
"""BlazeZoneX Tutorial ULTRA — true 4K (3840x2160@30) Apple-style product film.

Pipeline:
  * Pillow renders supersampled iPhone + full-resolution mobile screens
    (Inter/Manrope variable fonts), cinematic studio backdrops, floating
    phone with push-in, light sweep, focus-pull headlines, tap pulses,
    sentence-timed captions and subtle animated film grain.
  * Frames stream raw into a single libx264 encode (CRF17, capped bitrate).
  * Audio: WAV narration trimmed + RMS-levelled per clip, placed on a
    continuous timeline (no gaps), under which a synthesized pad is
    sidechain-ducked; master is two-pass loudnormed to -14 LUFS.
"""
import os, sys, math, json, subprocess, wave, struct
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageFont
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
BASE = os.path.dirname(os.path.abspath(__file__))
AUD = os.path.join(BASE, "audio")
WORK = os.path.join(BASE, "work")
FONTS = os.path.join(BASE, "fonts")
OUT = os.path.join(os.path.dirname(BASE), "blazezonex-tutorial-ultra-4k.mp4")
POSTER = os.path.join(BASE, "poster-4k.png")
os.makedirs(WORK, exist_ok=True)

FW, FH, FPS = 3840, 2160, 30
SW, SH = 868, 1880                      # screen design canvas (2x the old 434x940)

INK   = (245, 248, 255); SOFT = (198, 208, 230); MUTED = (150, 163, 190); DIM = (105, 118, 146)
VOLT  = (198, 255, 74);  DARKTXT = (9, 13, 18);  CYAN = (64, 214, 255)
VIOLET = (172, 110, 255); EMBER = (255, 162, 80)
LINE = (38, 50, 80); FIELD_LINE = (50, 64, 102); CARD = (16, 24, 42); FIELD = (12, 20, 38)

# ---------------- fonts (variable, weight-selected) ----------------
_fcache = {}
_WNUM = {'Thin':100,'ExtraLight':200,'Light':300,'Regular':400,'Medium':500,
         'SemiBold':600,'Bold':700,'ExtraBold':800,'Black':900}
def F(weight, size, family='Inter'):
    key = (family, weight, size)
    if key in _fcache: return _fcache[key]
    f = ImageFont.truetype(os.path.join(FONTS, family + ".ttf"), size)
    try:
        f.set_variation_by_name(weight.encode())
    except Exception:
        try:
            axes = f.get_variation_axes()
            vals = []
            for a in axes:
                nm = a['name'].decode() if isinstance(a['name'], bytes) else str(a['name'])
                vals.append(_WNUM.get(weight, 400) if nm == 'wght' else 14)
            f.set_variation_by_axes(vals)
        except Exception:
            pass
    _fcache[key] = f
    return f

def lerp(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
def rr(d, box, rad, fill=None, outline=None, width=1):
    d.rounded_rectangle(box, radius=rad, fill=fill, outline=outline, width=width)
def ctext(d, cx, y, s, fnt, color):
    d.text((cx - d.textlength(s, font=fnt) / 2, y), s, font=fnt, fill=color)
def tracked(d, x, y, s, fnt, color, tr=10):
    cx = x
    for ch in s:
        d.text((cx, y), ch, font=fnt, fill=color)
        cx += d.textlength(ch, font=fnt) + tr
    return cx - tr
def wrap(d, s, fnt, maxw):
    lines, cur = [], ""
    for w in s.split():
        t = (cur + " " + w).strip()
        if d.textlength(t, font=fnt) <= maxw or not cur: cur = t
        else: lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines
def wrapped(d, x, y, s, fnt, color, maxw, lh):
    for ln in wrap(d, s, fnt, maxw):
        d.text((x, y), ln, font=fnt, fill=color); y += lh
    return y
def ease_out(t): return 1 - (1 - t) ** 3
def smooth(u): return u * u * (3 - 2 * u)

# ---------------- screens (868 x 1880) ----------------
def scr_base():
    top = np.array([7, 11, 22], np.float32); bot = np.array([11, 17, 34], np.float32)
    g = np.linspace(0, 1, SH, dtype=np.float32)[:, None, None]
    arr = (top * (1 - g) + bot * g).astype(np.uint8)
    arr = np.broadcast_to(arr, (SH, SW, 3)).copy()
    img = Image.fromarray(arr, "RGB")
    ov = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    ImageDraw.Draw(ov).ellipse([-260, -420, 560, 420], fill=(120, 160, 255, 26))
    img = Image.alpha_composite(img.convert("RGBA"), ov.filter(ImageFilter.GaussianBlur(90))).convert("RGB")
    return img, ImageDraw.Draw(img)

def status_bar(d):
    d.text((56, 36), "9:41", font=F('SemiBold', 50), fill=INK)
    x = SW - 240
    for i, h in enumerate((18, 26, 34, 42)):
        d.rectangle([x + i * 16, 88 - h, x + i * 16 + 10, 88], fill=INK)
    wx, wy = x + 82, 84
    d.ellipse([wx - 6, wy - 6, wx + 6, wy + 6], fill=INK)
    for r in (16, 28, 40):
        d.arc([wx - r, wy - r, wx + r, wy + r], 205, 335, fill=INK, width=6)
    bx = x + 136
    rr(d, [bx, 52, bx + 68, 88], 12, outline=INK, width=4)
    d.rectangle([bx + 6, 58, bx + 48, 82], fill=INK)
    d.rectangle([bx + 72, 62, bx + 78, 78], fill=INK)

def app_header(d, initial="A"):
    f = F('ExtraBold', 50)
    w = d.textlength("BLAZEZONE", font=f)
    d.text((56, 148), "BLAZEZONE", font=f, fill=INK)
    d.text((56 + w, 148), "X", font=f, fill=VOLT)
    cx, cy, r = SW - 108, 176, 50
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(20, 30, 52), outline=LINE, width=3)
    d.text((cx - d.textlength(initial, font=F('Bold', 52)) / 2, cy - 36), initial, font=F('Bold', 52), fill=VOLT)
    d.line([(56, 252), (SW - 56, 252)], fill=(28, 38, 62), width=3)

def mfield(d, x, y, w, label, value, ph=False, h=108, size=46, hint=None):
    lh = 54 if label else 0
    if label: d.text((x, y), label, font=F('Regular', 38), fill=MUTED)
    if hint:
        hw = d.textlength(hint, font=F('Regular', 36))
        d.text((x + w - hw, y + 2), hint, font=F('Regular', 36), fill=DIM)
    yy = y + lh
    rr(d, [x, yy, x + w, yy + h], 24, fill=FIELD, outline=FIELD_LINE, width=3)
    d.text((x + 32, yy + (h - size) // 2 - 5), value, font=F('Regular', size), fill=DIM if ph else INK)
    return yy + h

def mbtn(d, x, y, w, h, label, size=50, primary=True):
    if primary:
        rr(d, [x, y, x + w, y + h], 30, fill=VOLT)
        ctext(d, x + w / 2, y + (h - size) // 2 - 5, label, F('SemiBold', size), DARKTXT)
    else:
        rr(d, [x, y, x + w, y + h], 30, fill=(13, 18, 33), outline=LINE, width=3)
        ctext(d, x + w / 2, y + (h - size) // 2 - 5, label, F('SemiBold', size), SOFT)
    return (x + w / 2, y + h / 2)

def mbadge(d, x, y, s):
    f = F('Bold', 34); tw = d.textlength(s, font=f) + 64
    rr(d, [x, y, x + tw, y + 64], 32, fill=VOLT)
    d.ellipse([x + 24, y + 24, x + 40, y + 40], fill=DARKTXT)
    d.text((x + 52, y + 12), s, font=f, fill=DARKTXT)
    return tw

def mchip(d, x, y, s, color=SOFT, fill=(16, 24, 42)):
    f = F('Bold', 34); tw = d.textlength(s, font=f) + 60
    rr(d, [x, y, x + tw, y + 68], 34, fill=fill, outline=LINE, width=3)
    d.text((x + 30, y + 14), s, font=f, fill=color)
    return x + tw

def mmeter(d, x, y, w, pct, color=VOLT):
    rr(d, [x, y, x + w, y + 20], 10, fill=(30, 42, 68))
    rr(d, [x, y, x + max(24, int(w * pct)), y + 20], 10, fill=color)

def scr_home():
    img, d = scr_base(); status_bar(d); app_header(d)
    d.text((56, 336), "YOUR GAME.", font=F('ExtraBold', 92), fill=INK)
    d.text((56, 452), "YOUR GLORY.", font=F('ExtraBold', 92), fill=VOLT)
    wrapped(d, 56, 584, "More than a tournament. A proving ground for India's boldest players.",
            F('Regular', 46), MUTED, SW - 120, 64)
    tap = mbtn(d, 56, 784, SW - 112, 124, "Enter the arena  \u2192", 54)
    mbtn(d, 56, 936, SW - 112, 112, "Explore tournaments", 48, primary=False)
    x = mchip(d, 56, 1104, "Free entry") + 20
    mchip(d, x, 1104, "48-player lobby")
    cy = 1256
    rr(d, [56, cy, SW - 56, cy + 392], 36, fill=CARD, outline=LINE, width=3)
    mchip(d, 104, cy + 44, "NEXT DROP", EMBER)
    d.text((104, cy + 144), "Jaipur Fire Cup", font=F('Bold', 58), fill=INK)
    d.text((104, cy + 220), "Season 01 \u00b7 Squad \u00b7 First match soon", font=F('Regular', 40), fill=MUTED)
    d.text((104, cy + 300), "10 squads left", font=F('Bold', 42), fill=VOLT)
    mmeter(d, 104, cy + 360, SW - 208, 0.18, EMBER)
    return img, [(tap[0], tap[1], 0.0, 1.0)]

def scr_signup():
    img, d = scr_base(); status_bar(d)
    d.text((56, 168), "Create your", font=F('Bold', 80), fill=INK)
    d.text((56, 262), "account", font=F('Bold', 80), fill=VOLT)
    wrapped(d, 56, 372, "Free forever \u2014 set up your profile in minutes.", F('Regular', 42), MUTED, SW - 120, 56)
    y = 476
    y = mfield(d, 56, y, SW - 112, "Display name", "Aarav Sharma") + 32
    y = mfield(d, 56, y, SW - 112, "Username", "@aaravff") + 32
    y_acct = y
    y = mfield(d, 56, y, SW - 112, "Account type", "Player") + 32
    ay = y_acct + 54 + 108 // 2
    d.polygon([(SW - 118, ay - 10), (SW - 78, ay - 10), (SW - 98, ay + 12)], fill=MUTED)
    y = mfield(d, 56, y, SW - 112, "Email", "aarav@example.com") + 32
    y = mfield(d, 56, y, SW - 112, "Password", "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022", hint="12+ characters") + 48
    tap = mbtn(d, 56, y, SW - 112, 124, "Create account", 56)
    s1 = "Already registered?  "; tw = d.textlength(s1, font=F('Regular', 42))
    sx = (SW - tw - d.textlength("Sign in", font=F('Bold', 42))) / 2
    d.text((sx, y + 168), s1, font=F('Regular', 42), fill=MUTED)
    d.text((sx + tw, y + 168), "Sign in", font=F('Bold', 42), fill=CYAN)
    return img, [(tap[0], tap[1], 0.0, 1.0)]

def scr_login():
    img, d = scr_base(); status_bar(d)
    d.text((56, 168), "Welcome", font=F('Bold', 80), fill=INK)
    d.text((56, 262), "back.", font=F('Bold', 80), fill=VOLT)
    wrapped(d, 56, 372, "Sign in to manage your tournaments, squads and profile.", F('Regular', 42), MUTED, SW - 120, 56)
    y = 504
    y = mfield(d, 56, y, SW - 112, "Email", "aarav@example.com") + 36
    y = mfield(d, 56, y, SW - 112, "Password", "\u2022\u2022\u2022\u2022\u2022\u2022\u2022") + 52
    tap = mbtn(d, 56, y, SW - 112, 124, "Sign in", 56)
    s1 = "New here?  "; tw = d.textlength(s1, font=F('Regular', 42))
    sx = (SW - tw - d.textlength("Create an account", font=F('Bold', 42))) / 2
    d.text((sx, y + 170), s1, font=F('Regular', 42), fill=MUTED)
    d.text((sx + tw, y + 170), "Create an account", font=F('Bold', 42), fill=CYAN)
    cy = y + 320
    rr(d, [56, cy, SW - 56, cy + 236], 36, fill=CARD, outline=LINE, width=3)
    d.text((104, cy + 36), "\u2713", font=F('Bold', 56), fill=VOLT)
    wrapped(d, 184, cy + 40, "Joined tournaments and room details live on your dashboard.",
            F('Regular', 42), SOFT, SW - 280, 56)
    return img, [(tap[0], tap[1], 0.0, 1.0)]

def arena_card(d, x, y, w, mode, title, meta, badge, pct, pct_label, btn=None):
    h = 604
    rr(d, [x, y, x + w, y + h], 36, fill=CARD, outline=LINE, width=3)
    mchip(d, x + 40, y + 36, mode, CYAN)
    if badge:
        bw = d.textlength(badge, font=F('Bold', 32)) + 56
        rr(d, [x + w - bw - 36, y + 36, x + w - 36, y + 104], 34, fill=VOLT)
        d.text((x + w - bw - 8, y + 54), badge, font=F('Bold', 32), fill=DARKTXT)
    wrapped(d, x + 40, y + 132, title, F('Bold', 54), INK, w - 80, 68)
    d.text((x + 40, y + 280), meta, font=F('Regular', 38), fill=MUTED)
    d.text((x + 40, y + 364), "Lobby fill", font=F('Bold', 32), fill=MUTED)
    tw = d.textlength(pct_label, font=F('Bold', 38))
    d.text((x + w - 40 - tw, y + 360), pct_label, font=F('Bold', 38), fill=INK)
    mmeter(d, x + 40, y + 416, w - 80, pct)
    tap = None
    if btn:
        tap = mbtn(d, x + 40, y + 468, w - 80, 104, btn, 48)
    return tap

def scr_arena():
    img, d = scr_base(); status_bar(d); app_header(d)
    d.text((56, 300), "Tournament Arena", font=F('Bold', 68), fill=INK)
    wrapped(d, 56, 396, "Free tournaments with open registration and audited results.",
            F('Regular', 40), MUTED, SW - 112, 54)
    sy = 524
    rr(d, [56, sy, SW - 56, sy + 100], 24, fill=FIELD, outline=FIELD_LINE, width=3)
    d.ellipse([92, sy + 30, 128, sy + 66], outline=MUTED, width=6)
    d.line([(122, sy + 60), (144, sy + 82)], fill=MUTED, width=6)
    d.text((168, sy + 26), "Title, format or host", font=F('Regular', 44), fill=DIM)
    y = 648
    x = 56
    s = "Registration open"; tw = d.textlength(s, font=F('Bold', 32)) + 64
    rr(d, [x, y, x + tw, y + 80], 40, fill=VOLT)
    ctext(d, x + tw / 2, y + 20, s, F('Bold', 32), DARKTXT); x += tw + 20
    s = "\u2713 Slots available"; tw = d.textlength(s, font=F('Bold', 32)) + 64
    rr(d, [x, y, x + tw, y + 80], 40, fill=(16, 24, 42), outline=LINE, width=3)
    ctext(d, x + tw / 2, y + 20, s, F('Bold', 32), SOFT)
    tap = arena_card(d, 56, 764, SW - 112, "Free Fire \u00b7 Squad", "Jaipur Fire Cup \u2014 Season 01",
                     "By BlazeZoneX Esports \u00b7 10 squads left", "Registration open", 0.18, "18%", "Join tournament  \u2192")
    arena_card(d, 56, 1400, SW - 112, "Free Fire \u00b7 Solo", "Midnight Mayhem Solo Blitz",
               "By Circuit Guild \u00b7 38 players left", "Registration open", 0.3, "30%", None)
    return img, [(tap[0], tap[1], 0.0, 1.0)]

def slot_grid(d, x, y, cols, cw, ch, gap, total, taken, selected):
    taps = {}
    for i in range(total):
        n = i + 1
        cx = x + (i % cols) * (cw + gap); cy = y + (i // cols) * (ch + gap)
        if n == selected:
            rr(d, [cx, cy, cx + cw, cy + ch], 24, fill=VOLT)
            ctext(d, cx + cw / 2, cy + ch * 0.06, "\u2713", F('Bold', max(24, int(ch * 0.34))), DARKTXT)
            ctext(d, cx + cw / 2, cy + ch * 0.36, str(n), F('ExtraBold', max(26, int(ch * 0.44))), DARKTXT)
            taps[n] = (cx + cw / 2, cy + ch / 2)
        elif n in taken:
            rr(d, [cx, cy, cx + cw, cy + ch], 24, fill=(26, 34, 56), outline=LINE, width=2)
            ctext(d, cx + cw / 2, cy + ch * 0.10, str(n), F('Bold', max(22, int(ch * 0.36))), DIM)
            ctext(d, cx + cw / 2, cy + ch * 0.54, taken[n], F('SemiBold', max(18, int(ch * 0.24))), DIM)
        else:
            rr(d, [cx, cy, cx + cw, cy + ch], 24, fill=FIELD, outline=FIELD_LINE, width=3)
            nfs = max(26, int(ch * 0.44))
            ctext(d, cx + cw / 2, cy + (ch - nfs) // 2 - 4, str(n), F('Bold', nfs), SOFT)
    rows = (total + cols - 1) // cols
    return y + rows * ch + (rows - 1) * gap, taps

def scr_checkin():
    img, d = scr_base(); status_bar(d)
    d.line([(66, 196), (48, 224), (66, 252)], fill=SOFT, width=9, joint="curve")
    d.text((116, 190), "Jaipur Fire Cup", font=F('Bold', 54), fill=INK)
    wrapped(d, 116, 258, "Season 01 \u00b7 Squad", F('Regular', 40), MUTED, 560, 52)
    mbadge(d, 56, 296, "Registration open")
    cy = 408
    rr(d, [56, cy, SW - 56, cy + 352], 36, fill=CARD, outline=LINE, width=3)
    d.text((104, cy + 36), "First match", font=F('Regular', 38), fill=MUTED)
    d.text((104, cy + 92), "Sat, 8:00 PM IST", font=F('Bold', 48), fill=INK)
    d.text((104, cy + 164), "Registration closes", font=F('Regular', 38), fill=MUTED)
    d.text((104, cy + 220), "Sat, 5:00 PM IST", font=F('Bold', 48), fill=INK)
    d.text((104, cy + 284), "10 squads left to claim", font=F('Bold', 40), fill=VOLT)
    py = 808
    tracked(d, 56, py, "PLAYER CHECK-IN", F('ExtraBold', 34, 'Manrope'), CYAN, 8)
    d.text((56, py + 56), "Pick your slot \u00b7 38 open", font=F('Bold', 50), fill=INK)
    d.text((56, py + 132), "Taken slots are locked.", font=F('Regular', 40), fill=MUTED)
    endy, _ = slot_grid(d, 56, py + 208, 6, 116, 104, 20, 18,
                        {1: "@b1aze", 2: "@shadow", 4: "@arjun", 5: "@viper"}, 7)
    tap = mbtn(d, 56, endy + 44, SW - 112, 120, "Join tournament", 54)
    wrapped(d, 56, endy + 208, "Secure your slot before registration closes.", F('Regular', 40), MUTED, SW - 112, 54)
    return img, [(tap[0], tap[1], 0.0, 1.0)]

def scr_picker():
    img, d = scr_base(); status_bar(d)
    d.line([(66, 196), (48, 224), (66, 252)], fill=SOFT, width=9, joint="curve")
    d.text((116, 190), "Player check-in", font=F('Bold', 54), fill=INK)
    d.text((56, 300), "Pick your slot", font=F('ExtraBold', 80), fill=INK)
    wrapped(d, 56, 408, "38 of 48 open \u00b7 Taken slots are locked.", F('Regular', 42), MUTED, SW - 112, 56)
    endy, tapsd = slot_grid(d, 56, 516, 4, 196, 152, 24, 24,
                            {1: "@b1aze", 2: "@shadow", 4: "@arjun", 5: "@viper", 9: "@nova", 12: "@kai"}, 7)
    tap = mbtn(d, 56, endy + 26, SW - 112, 124, "Join tournament", 56)
    sel = tapsd[7]
    return img, [(sel[0], sel[1], 0.0, 0.45), (tap[0], tap[1], 0.55, 1.0)]

def scr_teams():
    img, d = scr_base(); status_bar(d)
    d.text((56, 156), "Duo & Squad entry", font=F('ExtraBold', 66), fill=INK)
    wrapped(d, 56, 244, "Register a team \u2014 or join solo and let the host group you.",
            F('Regular', 42), MUTED, SW - 112, 56)
    cy = 352
    rr(d, [56, cy, SW - 56, cy + 960], 36, fill=CARD, outline=LINE, width=3)
    mchip(d, 104, cy + 36, "TEAM ENTRY", EMBER)
    d.text((104, cy + 124), "Register your Squad", font=F('Bold', 50), fill=INK)
    d.text((104, cy + 188), "10 team slots left", font=F('Regular', 40), fill=MUTED)
    def cfield(y, label, value, ph=False):
        d.text((104, y), label, font=F('Regular', 36), fill=MUTED)
        yy = y + 48
        rr(d, [104, yy, SW - 104, yy + 76], 20, fill=FIELD, outline=FIELD_LINE, width=3)
        d.text((132, yy + 17), value, font=F('Regular', 42), fill=DIM if ph else INK)
        return yy + 76
    y = cy + 240
    y = cfield(y, "Squad name", "Night Owls") + 16
    for i in range(1, 4):
        y = cfield(y, f"Teammate {i} @username", "teammate username", ph=True) + 16
    tap1 = mbtn(d, 104, y + 4, SW - 208, 96, "Register Squad (4 players)", 44)
    ry = cy + 992
    rr(d, [56, ry, SW - 56, ry + 496], 36, fill=(12, 22, 34), outline=CYAN, width=3)
    mchip(d, 104, ry + 36, "OPEN FOR RANDOM", CYAN)
    d.text((104, ry + 124), "No team name needed", font=F('Bold', 50), fill=INK)
    wrapped(d, 104, ry + 200, "Join individually \u2014 squads of 4 are auto-grouped by the host.",
            F('Regular', 42), SOFT, SW - 208, 58)
    tap2 = mbtn(d, 104, ry + 352, SW - 208, 108, "Join as random", 50)
    return img, [(tap1[0], tap1[1], 0.0, 0.45), (tap2[0], tap2[1], 0.55, 1.0)]

def scr_success():
    img, d = scr_base(); status_bar(d)
    cx, cy, r = SW / 2, 504, 148
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=VOLT, width=12)
    d.line([(cx - 72, cy + 4), (cx - 20, cy + 56), (cx + 80, cy - 56)], fill=VOLT, width=26, joint="curve")
    ctext(d, cx, 736, "You're registered", F('ExtraBold', 84), INK)
    ctext(d, cx, 856, "Night Owls \u00b7 Slot #07", F('Bold', 50), VOLT)
    x = mchip(d, 56, 952, "@aaravff (C)") + 20
    mchip(d, x, 952, "@viperx")
    x = mchip(d, 56, 1044, "@nova07") + 20
    mchip(d, x, 1044, "@blazeit")
    cy2 = 1176
    rr(d, [56, cy2, SW - 56, cy2 + 328], 36, fill=CARD, outline=LINE, width=3)
    d.text((104, cy2 + 40), "Room ID & password", font=F('Regular', 40), fill=MUTED)
    d.text((104, cy2 + 108), "\u2022\u2022\u2022\u2022\u2022\u2022", font=F('Bold', 60), fill=DIM)
    wrapped(d, 104, cy2 + 200, "Visible only to joined players once the host sends them.",
            F('Regular', 40), MUTED, SW - 208, 54)
    mbtn(d, 56, 1552, SW - 112, 112, "Open dashboard", 50, primary=False)
    ctext(d, cx, 1712, "Be ready 15 minutes early", F('Bold', 38), CYAN)
    return img, [(cx, cy, 0.0, 1.0)]

SCREENS = [scr_home, scr_signup, scr_login, scr_arena, scr_checkin, scr_picker, scr_teams, scr_success]

# ---------------- iPhone sprite (supersampled titanium) ----------------
DEV_W, DEV_H, PAD, INSET = 920, 1932, 54, 26
SPR_W, SPR_H = DEV_W + 2 * PAD, DEV_H + 2 * PAD

def rounded_mask(w, h, rad):
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], radius=rad, fill=255)
    return m

def metal_gradient(w, h):
    stops = [(0.0, (168, 171, 180)), (0.16, (96, 99, 108)), (0.48, (60, 63, 70)),
             (0.82, (104, 107, 115)), (1.0, (158, 161, 170))]
    xs = np.linspace(0, 1, w)
    cols = np.zeros((w, 3), np.float32)
    cols_arr = np.array([s[1] for s in stops], np.float32)
    xp = np.array([s[0] for s in stops], np.float32)
    for c in range(3): cols[:, c] = np.interp(xs, xp, cols_arr[:, c])
    img = np.broadcast_to(cols[None, :, :], (h, w, 3)).copy()
    rowf = (0.86 + 0.28 * np.linspace(0, 1, h, dtype=np.float32) ** 2)[:, None, None]
    img = np.clip(img * rowf, 0, 255).astype(np.uint8)
    return Image.fromarray(img, "RGB")

def make_phone(screen):
    spr = Image.new("RGBA", (SPR_W, SPR_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(spr)
    x0, y0 = PAD, PAD
    for yy, hh in ((300, 68), (400, 116), (540, 116)):
        rr(d, [x0 - 10, y0 + yy, x0 + 4, y0 + yy + hh], 6, fill=(72, 75, 83, 255))
    rr(d, [x0 + DEV_W - 4, y0 + 340, x0 + DEV_W + 10, y0 + 516], 6, fill=(72, 75, 83, 255))
    frame = metal_gradient(DEV_W, DEV_H)
    spr.paste(frame, (x0, y0), rounded_mask(DEV_W, DEV_H, 136))
    d = ImageDraw.Draw(spr)
    rr(d, [x0 + 10, y0 + 10, x0 + DEV_W - 10, y0 + DEV_H - 10], 126, fill=(6, 6, 8, 255))
    sx, sy = x0 + INSET, y0 + INSET
    scr_mask = rounded_mask(SW, SH, 100)
    spr.paste(screen, (sx, sy), scr_mask)
    glare = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glare)
    gd.polygon([(140, 0), (460, 0), (120, SH), (-220, SH)], fill=(255, 255, 255, 17))
    gd.polygon([(560, 0), (640, 0), (300, SH), (220, SH)], fill=(255, 255, 255, 8))
    glare = glare.filter(ImageFilter.GaussianBlur(56))
    ga = ImageChops.darker(glare.split()[3], scr_mask)
    glare.putalpha(ga)
    spr.alpha_composite(glare, (sx, sy))
    d = ImageDraw.Draw(spr)
    rr(d, [x0 + 12, y0 + 12, x0 + DEV_W - 12, y0 + DEV_H - 12], 124, outline=(255, 255, 255, 70), width=3)
    rr(d, [sx, sy, sx + SW, sy + SH], 100, outline=(255, 255, 255, 36), width=2)
    iw, ih = 304, 80
    ix = x0 + (DEV_W - iw) // 2; iy = sy + 34
    rr(d, [ix, iy, ix + iw, iy + ih], 40, fill=(0, 0, 0, 255))
    cx2, cy2 = ix + iw - 60, iy + ih // 2
    d.ellipse([cx2 - 20, cy2 - 20, cx2 + 20, cy2 + 20], fill=(16, 22, 36, 255))
    d.ellipse([cx2 - 8, cy2 - 8, cx2 + 8, cy2 + 8], fill=(40, 78, 120, 255))
    d.ellipse([cx2 - 12, cy2 - 14, cx2 - 4, cy2 - 6], fill=(150, 182, 218, 255))
    d.ellipse([ix + 36, iy + 26, ix + 52, iy + 42], fill=(24, 28, 38, 255))
    hw = 300
    hx = x0 + (DEV_W - hw) // 2; hy = y0 + DEV_H - INSET - 44
    hi = Image.new("RGBA", (SPR_W, SPR_H), (0, 0, 0, 0))
    ImageDraw.Draw(hi).rounded_rectangle([hx, hy, hx + hw, hy + 18], radius=9, fill=(255, 255, 255, 200))
    spr.alpha_composite(hi)
    return spr

def make_reflection(sprite, target_h):
    refl = sprite.transpose(Image.FLIP_TOP_BOTTOM).resize((sprite.width, target_h), Image.BILINEAR)
    grad = np.zeros((target_h, 1), np.float32)
    t = np.linspace(0, 1, target_h)
    grad[:, 0] = (np.maximum(0, 1 - t) ** 1.35 * 0.34 * 255).astype(np.float32)
    gimg = Image.fromarray(np.broadcast_to(grad, (target_h, sprite.width)).copy().astype(np.uint8), "L")
    a = gimg.filter(ImageFilter.GaussianBlur(3))
    alpha = ImageChops.multiply(refl.split()[3], a)
    refl.putalpha(alpha)
    return refl.filter(ImageFilter.GaussianBlur(7))

def make_shadow(w):
    img = Image.new("RGBA", (w + 160, 300), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([80, 60, w + 80, 240], fill=(0, 0, 0, 175))
    return img.filter(ImageFilter.GaussianBlur(52))

# ---------------- backdrop (rendered at half res, upscaled) ----------------
_bd_cache = {}
def backdrop(glow_cx_frac, glow_color, floor_frac=0.875):
    key = (round(glow_cx_frac, 3), glow_color, round(floor_frac, 3))
    if key in _bd_cache: return _bd_cache[key]
    w2, h2 = FW // 2, FH // 2
    top = np.array([5, 7, 13], np.float32); bot = np.array([11, 15, 28], np.float32)
    yy = np.linspace(0, 1, h2, dtype=np.float32)[:, None, None]
    xx = np.linspace(0, 1, w2, dtype=np.float32)[None, :, None]
    base = top * (1 - yy) + bot * yy + (xx - 0.5) * np.array([1.5, 2.0, 4.0], np.float32)
    cx, cy = glow_cx_frac * w2, 0.42 * FH
    dist = (((np.arange(w2)[None, :] - cx) / (0.30 * FW)) ** 2 +
            ((np.arange(h2)[:, None] - cy) / (0.34 * FH)) ** 2)
    glow = np.exp(-dist * 2.2).astype(np.float32)
    gc = np.array(glow_color, np.float32)
    img_arr = base + glow[:, :, None] * (gc * 0.34)
    floor_d = np.exp(-((np.arange(h2)[:, None] - floor_frac * FH) / (0.05 * FH)) ** 2).astype(np.float32)
    img_arr += floor_d[:, :, None] * (gc * 0.10 + np.array([14, 16, 22], np.float32))
    vdist = np.sqrt(((np.arange(w2)[None, :] - w2 / 2) / (w2 * 0.62)) ** 2 +
                    ((np.arange(h2)[:, None] - h2 / 2) / (h2 * 0.62)) ** 2)
    vig = np.clip(1.18 - 0.55 * vdist ** 2, 0.55, 1.12).astype(np.float32)
    img_arr = np.clip(img_arr * vig[:, :, None], 0, 255)
    img = Image.fromarray(img_arr.astype(np.uint8), "RGB").resize((FW, FH), Image.LANCZOS)
    ov = Image.new("RGBA", (FW // 2, FH // 2), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    od.ellipse([int(glow_cx_frac * FW // 2) - 620, 140, int(glow_cx_frac * FW // 2) + 620, 860],
               fill=glow_color + (44,))
    od.ellipse([200, 700, 640, 1060], fill=(255, 255, 255, 12))
    od.ellipse([FW // 2 - 560, 820, FW // 2 + 560, 1080], fill=(255, 255, 255, 13))
    ov = ov.filter(ImageFilter.GaussianBlur(90)).resize((FW, FH), Image.LANCZOS)
    img = Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB")
    _bd_cache[key] = img
    return img

# ---------------- sprite text ----------------
def make_text_sprite(eyebrow, line1, line2, sub, accent=VOLT, w=1560):
    img = Image.new("RGBA", (w, 980), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    y = 6
    if eyebrow:
        tracked(d, 4, y, eyebrow, F('ExtraBold', 52, 'Manrope'), accent, 13)
        y += 92
    d.text((0, y), line1, font=F('ExtraBold', 190), fill=INK); y += 210
    d.text((0, y), line2, font=F('ExtraBold', 190), fill=accent); y += 238
    if sub:
        yy = y + 8
        for ln in wrap(d, sub, F('Regular', 62), w - 24):
            d.text((2, yy), ln, font=F('Regular', 62), fill=(176, 190, 214)); yy += 88
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img

def make_title_sprite():
    w = 2600
    img = Image.new("RGBA", (w, 640), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = "BLAZEZONE X"; f = F('ExtraBold', 62, 'Manrope')
    total = sum(d.textlength(c, font=f) + 16 for c in s) - 16
    x = (w - total) / 2
    for ch in s:
        d.text((x, 4), ch, font=f, fill=VOLT if ch == "X" else INK)
        x += d.textlength(ch, font=f) + 16
    ctext(d, w / 2, 130, "Your game.", F('ExtraBold', 178), INK)
    ctext(d, w / 2, 332, "Your glory.", F('ExtraBold', 178), VOLT)
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img

def make_end_sprite():
    w = 2800
    img = Image.new("RGBA", (w, 940), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f1 = F('Black', 300)
    t1, t2 = "BlazeZone", "X"
    tw = d.textlength(t1, font=f1) + d.textlength(t2, font=f1)
    x = (w - tw) / 2
    d.text((x, 0), t1, font=f1, fill=INK)
    d.text((x + d.textlength(t1, font=f1), 0), t2, font=f1, fill=VOLT)
    ctext(d, w / 2, 352, "Your game. Your glory.", F('SemiBold', 116), VOLT)
    url = "blazezonex.vercel.app"; fu = F('Medium', 72)
    uw = d.textlength(url, font=fu) + 150
    rr(d, [(w - uw) / 2, 556, (w + uw) / 2, 556 + 128], 64, fill=(10, 14, 24, 235), outline=VOLT, width=4)
    ctext(d, w / 2, 580, url, fu, INK)
    ctext(d, w / 2, 736, "Free to play \u00b7 Sign up in seconds", F('Regular', 56), MUTED)
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img

def make_caption_sprite(text):
    f = F('Medium', 54)
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    lines = wrap(tmp, text, f, 2350)
    tw = max(tmp.textlength(ln, font=f) for ln in lines)
    w = int(tw + 96); h = int(len(lines) * 74 + 52)
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    rr(d, [2, 2, w - 2, h - 2], h // 2, fill=(4, 7, 13, 208), outline=(255, 255, 255, 46), width=2)
    y = 26
    for ln in lines:
        ctext(d, w / 2, y, ln, f, (242, 246, 255)); y += 74
    return img

def make_grain_tiles(n=4):
    tiles = []
    rng = np.random.default_rng(7)
    for _ in range(n):
        arr = rng.integers(92, 168, (FH // 2, FW // 2, 3), dtype=np.uint8)
        rgb = Image.fromarray(arr, "RGB").resize((FW, FH), Image.BILINEAR)
        rgba = rgb.convert("RGBA")
        rgba.putalpha(Image.new("L", (FW, FH), 20))
        tiles.append(rgba)
    return tiles

# ---------------- scenes ----------------
SCENES = [
    dict(n=1, screen=0, pos="center", glow=VIOLET, accent=VOLT,
         eyebrow=None, line1=None, line2=None, sub=None,
         sentences=["Welcome to BlazeZoneX \u2014 your game, your glory, right in your pocket.",
                    "In the next ninety seconds: sign up, log in, join your first tournament."]),
    dict(n=2, screen=1, pos="right", glow=VOLT, accent=VOLT,
         eyebrow="STEP 1 \u00b7 SIGN UP", line1="Sign up", line2="in seconds.",
         sub="Tap Enter the arena, then create your free account. Free forever.",
         sentences=["Step one. Tap Enter the arena.",
                    "Display name, unique username, Player, email, 12+ character password.",
                    "Tap Create account. Done \u2014 you're in."]),
    dict(n=3, screen=2, pos="left", glow=CYAN, accent=CYAN,
         eyebrow="STEP 2 \u00b7 LOG IN", line1="Welcome", line2="back.",
         sub="Same email, same password \u2014 right back where you left off.",
         sentences=["Step two \u2014 coming back is just as fast.",
                    "Same email, same password. Tap Sign in."]),
    dict(n=4, screen=3, pos="right", glow=VOLT, accent=VOLT,
         eyebrow="STEP 3 \u00b7 TOURNAMENTS", line1="Find your", line2="lobby.",
         sub="Filter open tournaments. Every card shows slots left \u2014 and a Join button.",
         sentences=["Step three. Open the Tournament Arena.",
                    "Filter: Registration open + Slots available.",
                    "Every card shows slots left \u2014 and a Join button."]),
    dict(n=5, screen=4, pos="left", glow=EMBER, accent=EMBER,
         eyebrow="STEP 3 \u00b7 JOIN", line1="Tap Join", line2="tournament.",
         sub="Signed in? Straight to check-in. Signed out? Sign in first \u2014 then right back.",
         sentences=["Tap Join tournament.",
                    "Signed in? Straight to Player check-in.",
                    "Signed out? Sign in first \u2014 then right back here."]),
    dict(n=6, screen=5, pos="right", glow=VOLT, accent=VOLT,
         eyebrow="STEP 3 \u00b7 CHECK-IN", line1="Pick your", line2="slot.",
         sub="Open slots are yours to claim. Taken ones stay locked.",
         sentences=["Playing Solo? Pick any open slot.",
                    "Taken slots stay locked \u2014 no clashes, ever.",
                    "Tap Join tournament. That slot is yours."]),
    dict(n=7, screen=6, pos="left", glow=CYAN, accent=CYAN,
         eyebrow="STEP 3 \u00b7 TEAMS", line1="Team up,", line2="or random.",
         sub="Register a full roster \u2014 or join solo and let the host group you.",
         sentences=["Duo or Squad? Register your team and teammates.",
                    "No team? Choose Open for random.",
                    "Join solo \u2014 the host groups you automatically."]),
    dict(n=8, screen=7, pos="right", glow=VIOLET, accent=VIOLET,
         eyebrow="MATCH DAY", line1="You're in.", line2="Free to play.",
         sub="Room ID & password appear on match day. See you in the arena.",
         sentences=["And you're registered.",
                    "Room ID & password appear on match day \u2014 only for joined players.",
                    "Join the room 15 minutes early.",
                    "Free to play. See you in the arena!"]),
    dict(n=9, screen=None, pos="end", glow=VOLT, accent=VOLT,
         eyebrow=None, line1=None, line2=None, sub=None,
         sentences=["BlazeZoneX. Your game. Your glory."]),
]
LEAD, TAIL, TAIL_END = 0.60, 0.90, 2.60

def phone_geom(pos):
    if pos == "center": return 1920, 1500, 548
    if pos == "right":  return 2780, 1760, 118
    return 1060, 1760, 118

_sweep_cache = {}
def sweep_assets(disp_w, disp_h):
    key = (disp_w, disp_h)
    if key in _sweep_cache: return _sweep_cache[key]
    band = Image.new("RGBA", (disp_w * 2, disp_h), (0, 0, 0, 0))
    bd = ImageDraw.Draw(band)
    bd.polygon([(disp_w * 0.62, 0), (disp_w * 1.02, 0), (disp_w * 0.30, disp_h), (int(-disp_w * 0.10), disp_h)],
               fill=(255, 255, 255, 66))
    bd.polygon([(disp_w * 1.10, 0), (disp_w * 1.24, 0), (disp_w * 0.92, disp_h), (int(disp_w * 0.78), disp_h)],
               fill=(255, 255, 255, 30))
    band = band.filter(ImageFilter.GaussianBlur(34))
    scale = disp_w / SPR_W
    sx = int((PAD + INSET) * scale); sy = int((PAD + INSET) * disp_h / SPR_H)
    mask = Image.new("L", (disp_w, disp_h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([sx, sy, sx + int(SW * scale), sy + int(SH * disp_h / SPR_H)],
                                           radius=int(100 * scale), fill=255)
    _sweep_cache[key] = (band, mask)
    return band, mask

def prepare_scene(sc, clip_dur, start_abs):
    dur = LEAD + clip_dur + (TAIL_END if sc["n"] == 9 else TAIL)
    nframes = int(math.ceil(dur * FPS))
    prep = dict(dur=nframes / FPS, nframes=nframes, start=start_abs)
    # captions (sentence timings proportional to caption length)
    caps = []
    tot = sum(len(s) for s in sc["sentences"]) or 1
    acc = 0.0
    for s in sc["sentences"]:
        f0 = acc / tot; acc += len(s); f1 = acc / tot
        caps.append(dict(t0=start_abs + LEAD + f0 * clip_dur,
                         t1=start_abs + LEAD + f1 * clip_dur,
                         spr=make_caption_sprite(s)))
    prep["caps"] = caps
    if sc["pos"] == "end":
        prep["back"] = backdrop(0.5, sc["glow"], 1.05)
        prep["txt"] = make_end_sprite()
        prep["txt_box"] = ((FW - prep["txt"].width) // 2, (FH - prep["txt"].height) // 2 - 30)
        return prep
    cx, target_h, top_base = phone_geom(sc["pos"])
    floor_y = top_base + target_h
    glow_frac = cx / FW
    prep["back"] = backdrop(glow_frac, sc["glow"], min(0.92, (floor_y + 18) / FH))
    screen, taps = SCREENS[sc["screen"]]()
    spr_full = make_phone(screen)
    disp_w = int(SPR_W * target_h / SPR_H)
    spr = spr_full.resize((disp_w, target_h), Image.LANCZOS)
    del spr_full
    refl_h = max(60, FH - floor_y - 14)
    prep.update(
        spr=spr, disp_w=disp_w, disp_h=target_h, cx=cx, top=top_base,
        refl=make_reflection(spr, refl_h),
        shadow=make_shadow(int(disp_w * 1.06)),
        taps=[(PAD + INSET + tx, PAD + INSET + ty, f0, f1) for (tx, ty, f0, f1) in taps],
    )
    prep["sweep"] = sweep_assets(disp_w, target_h)
    if sc["n"] == 1:
        txt = make_title_sprite()
        txt_box = ((FW - txt.width) // 2, 84)
    else:
        txt = make_text_sprite(sc["eyebrow"], sc["line1"], sc["line2"], sc["sub"], accent=sc["accent"])
        if sc["pos"] == "right": txt_box = (172, 660)
        else: txt_box = (FW - 172 - txt.width, 660)
    prep["txt"], prep["txt_box"] = txt, txt_box
    return prep

BLACK = None; BLACK_MASKS = {}
def fade_overlay(frame, a):
    global BLACK
    if BLACK is None: BLACK = Image.new("RGB", (FW, FH), (0, 0, 0))
    lvl = int(round(a * 24))
    if lvl not in BLACK_MASKS:
        BLACK_MASKS[lvl] = Image.new("L", (FW, FH), int(lvl / 24 * 255))
    frame.paste(BLACK, (0, 0), BLACK_MASKS[lvl])

GRAIN = []
def add_grain(frame, t_abs):
    if not GRAIN: GRAIN.extend(make_grain_tiles())
    tile = GRAIN[int(t_abs * FPS // 3) % len(GRAIN)]
    frame.paste(tile, (0, 0), tile)

def render_frame(prep, sc, t, t_abs):
    frame = prep["back"].copy()
    dur = prep["dur"]
    if sc["pos"] == "end":
        if t > 0.25:
            f = ease_out(min(1.0, (t - 0.25) / 1.1))
            txt = prep["txt"].copy()
            if f < 0.999:
                txt = txt.filter(ImageFilter.GaussianBlur((1 - f) * 16))
                txt.putalpha(txt.split()[3].point(lambda v: int(v * f)))
            tx, ty = prep["txt_box"]
            frame.paste(txt, (tx, ty + int(46 * (1 - f))), txt)
        a = 0.0
        if t < 0.5: a = 1 - t / 0.5
        elif t > dur - 0.9: a = (t - (dur - 0.9)) / 0.9
        if a > 0.01: fade_overlay(frame, a)
        return frame
    phase = sc["n"] * 1.37
    entry = ease_out(min(1.0, t / 0.95))
    bob = int(round(15 * math.sin(2 * math.pi * t / 4.6 + phase) * entry))
    drift = int(round(9 * math.sin(2 * math.pi * t / 5.3 + phase + 1.2) * entry))
    rise = int(round(150 * (1 - entry)))
    u = t / dur if dur else 0
    s = 0.972 + 0.055 * smooth(min(1.0, u))
    w = int(prep["disp_w"] * s); h = int(prep["disp_h"] * s)
    spr = prep["spr"] if (w, h) == (prep["disp_w"], prep["disp_h"]) else prep["spr"].resize((w, h), Image.BICUBIC)
    px = int(prep["cx"] - w / 2 + drift)
    py = int(prep["top"] + rise + bob)
    floor_y = py + h
    # reflection
    ry = floor_y + 10
    if ry < FH:
        frame.paste(prep["refl"], (int(prep["cx"] - prep["refl"].width / 2 + drift), ry), prep["refl"])
    # shadow (breathes with the float)
    shw = int(prep["shadow"].width * (1.03 - bob * 0.0011))
    shh = max(40, int(prep["shadow"].height * shw / prep["shadow"].width))
    sh = prep["shadow"].resize((shw, shh), Image.BICUBIC)
    frame.paste(sh, (int(prep["cx"] + drift - shw / 2), floor_y + 2), sh)
    # phone
    frame.paste(spr, (px, py), spr)
    # light sweep across the screen
    if 1.05 <= t <= 2.25 and sc["n"] > 1:
        band, mask = prep["sweep"]
        p = (t - 1.05) / 1.2
        bx = int(p * prep["disp_w"])
        crop = band.crop((bx, 0, bx + prep["disp_w"], prep["disp_h"])).copy()
        crop.putalpha(ImageChops.multiply(crop.split()[3], mask))
        frame.paste(crop, (px, py), crop)
    # headline focus-pull
    if t > 0.18:
        f = ease_out(min(1.0, (t - 0.18) / 0.95))
        txt = prep["txt"].copy()
        if f < 0.999:
            txt = txt.filter(ImageFilter.GaussianBlur((1 - f) * 13))
            txt.putalpha(txt.split()[3].point(lambda v: int(v * f)))
        tx, ty = prep["txt_box"]
        frame.paste(txt, (tx, ty + int(64 * (1 - f))), txt)
    # tap pulses
    frac = t / dur if dur else 0
    for (spx, spy, f0, f1) in prep["taps"]:
        if f0 * dur - 0.05 <= t <= f1 * dur + 0.05:
            fx = px + spx / SPR_W * w; fy = py + spy / SPR_H * h
            ring = Image.new("RGBA", (392, 392), (0, 0, 0, 0))
            rd = ImageDraw.Draw(ring)
            for k in (0.0, 0.5):
                p = (t * 1.12 + k) % 1.0
                r = 28 + p * 118
                rd.ellipse([196 - r, 196 - r, 196 + r, 196 + r], outline=VOLT + (int(220 * (1 - p)),), width=8)
                r2 = r + 24
                rd.ellipse([196 - r2, 196 - r2, 196 + r2, 196 + r2], outline=(255, 255, 255, int(105 * (1 - p))), width=4)
            rd.ellipse([178, 178, 214, 214], fill=(255, 255, 255, 205))
            rd.ellipse([187, 187, 205, 205], fill=VOLT + (255,))
            frame.paste(ring, (int(fx - 196), int(fy - 196)), ring)
    # captions
    for cap in prep["caps"]:
        if cap["t0"] - 0.04 <= t_abs <= cap["t1"] + 0.04:
            fa = min(1.0, (t_abs - cap["t0"]) / 0.12, (cap["t1"] - t_abs) / 0.12)
            spr_c = cap["spr"]
            if fa < 0.999:
                spr_c = spr_c.copy()
                spr_c.putalpha(spr_c.split()[3].point(lambda v: int(v * max(0.0, fa))))
            frame.paste(spr_c, ((FW - spr_c.width) // 2, FH - spr_c.height - 52), spr_c)
    # scene fade
    a = 0.0
    if t < 0.5: a = 1 - t / 0.5
    elif t > dur - 0.5: a = (t - (dur - 0.5)) / 0.5
    if a > 0.01: fade_overlay(frame, a)
    return frame

# ---------------- audio ----------------
SR = 48000
def decode_clip(path):
    raw = subprocess.run([FF, "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()

def load_clips():
    clips = []
    for sc in SCENES:
        x = decode_clip(os.path.join(AUD, f"seg{sc['n']:02d}.wav"))
        peak = np.max(np.abs(x)) or 1.0
        idx = np.where(np.abs(x) > peak * 0.03)[0]
        if len(idx):
            x = x[max(0, idx[0] - int(0.16 * SR)): idx[-1] + int(0.20 * SR)]
        rms = np.sqrt(np.mean(x.astype(np.float64) ** 2)) or 1.0
        target = 10 ** (-20 / 20)
        x = np.clip(x * min(4.0, target / rms), -1, 1).astype(np.float32)
        clips.append(dict(arr=x, dur=len(x) / SR))
        print(f"clip {sc['n']}: {len(x)/SR:.2f}s rms-normalised")
    return clips

def layout(clips):
    infos, start = [], 0.0
    for sc, cl in zip(SCENES, clips):
        dur = LEAD + cl["dur"] + (TAIL_END if sc["n"] == 9 else TAIL)
        nf = int(math.ceil(dur * FPS))
        infos.append(dict(start=start, dur=nf / FPS, nframes=nf, voice_at=start + LEAD, clip_dur=cl["dur"]))
        start += nf / FPS
    return infos, start

def box_smooth(x, win):
    if win <= 1: return x
    pad = win // 2
    xp = np.pad(x, (pad, pad), mode="edge")
    c = np.cumsum(np.insert(xp, 0, 0.0))
    y = (c[win:] - c[:-win]) / win
    return y[:len(x)] if len(y) >= len(x) else np.pad(y, (0, len(x) - len(y)), mode="edge")

CHORDS = [
    [110.00, 164.81, 220.00, 261.63],   # Am
    [87.31, 130.81, 174.61, 220.00],    # F
    [130.81, 164.81, 196.00, 261.63],   # C
    [98.00, 146.83, 196.00, 246.94],    # G
]
def synth_music(total):
    n = int((total + 2.5) * SR)
    out = np.zeros((n, 2), np.float32)
    seg_len = total / 9.0
    fade = int(1.1 * SR)
    gains = [0.50, 0.36, 0.28, 0.20]
    for ci in range(9):
        chord = CHORDS[ci % 4]
        s0 = int(ci * seg_len * SR); s1 = int(min(n, (ci + 1) * seg_len * SR) + fade)
        tt = np.arange(s0, s1, dtype=np.float64) / SR
        seg = np.zeros((len(tt), 2), np.float64)
        for ch, det in enumerate((0.9990, 1.0010)):
            acc = np.zeros(len(tt))
            for f, g in zip(chord, gains):
                acc += g * np.sin(2 * np.pi * f * det * tt)
                acc += g * 0.22 * np.sin(2 * np.pi * 2 * f * det * tt)
                acc += g * 0.07 * np.sin(2 * np.pi * 3 * f * det * tt)
            seg[:, ch] = acc
        env = np.ones(len(tt))
        fi = min(fade, len(tt))
        if ci > 0: env[:fi] *= np.linspace(0, 1, fi)
        env[-fi:] *= np.linspace(1, 0, fi) ** 1.5
        out[s0:s1] += (seg * env[:, None]).astype(np.float32)
    rng = np.random.default_rng(11)
    for k in range(int(total / 0.48)):
        t0 = 1.2 + k * 0.48
        i0 = int(t0 * SR); ln = int(0.4 * SR)
        if i0 + ln >= n: break
        chord = CHORDS[(k // 4) % 4]
        f = chord[rng.integers(0, 4)] * (2 if k % 3 else 4)
        tt = np.arange(ln) / SR
        note = (np.sin(2 * np.pi * f * tt) * np.exp(-tt * 7) * 0.10).astype(np.float32)
        pan = 0.75 if k % 2 else 1.0
        out[i0:i0 + ln, 0] += note * pan
        out[i0:i0 + ln, 1] += note * (1.25 - pan)
    rms = np.sqrt(np.mean(out.astype(np.float64) ** 2)) or 1.0
    out *= np.float32((10 ** (-27 / 20)) / rms)
    return out

def build_audio(clips, infos, total):
    voice = np.zeros(int((total + 2.5) * SR), np.float32)
    for info, cl in zip(infos, clips):
        s = int(info["voice_at"] * SR)
        voice[s:s + len(cl["arr"])] += cl["arr"]
    music = synth_music(total)
    env = box_smooth(np.abs(voice), int(0.35 * SR))
    red = 1.0 / (1.0 + (env / 0.055) * 1.9)
    gain = np.clip(box_smooth(red, int(0.30 * SR)), 0.22, 1.0).astype(np.float32)
    music *= gain[:len(music), None]
    master = np.column_stack([voice, voice]) * 0.92 + music
    master = (np.tanh(master * 1.12) * 0.82).astype(np.float32)
    peak = np.max(np.abs(master)) or 1.0
    master *= np.float32(0.84 / peak)
    fi = int(0.35 * SR)
    master[:fi] *= np.linspace(0.15, 1.0, fi)[:, None]
    fo = int(1.8 * SR)
    master[-fo:] *= np.linspace(1.0, 0.0, fo)[:, None]
    raw_path = os.path.join(WORK, "mix_raw.wav")
    pcm = (np.clip(master, -1, 1) * 32767).astype(np.int16)
    with wave.open(raw_path, "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    # two-pass loudnorm to -14 LUFS
    mastered = os.path.join(WORK, "mastered.wav")
    r1 = subprocess.run([FF, "-i", raw_path, "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json",
                         "-f", "null", "-"], capture_output=True, text=True)
    measured = None
    txt = r1.stderr
    j = txt[txt.rfind("{"):] if "{" in txt else ""
    try:
        measured = json.loads(j[:j.rfind("}") + 1])
    except Exception:
        measured = None
    if measured and "input_i" in measured:
        af = ("loudnorm=I=-14:TP=-1.5:LRA=11:"
              f"measured_I={measured['input_i']}:measured_TP={measured['input_tp']}:"
              f"measured_LRA={measured['input_lra']}:measured_thresh={measured['input_thresh']}:"
              f"offset={measured['target_offset']}:linear=true")
        print(f"loudnorm pass1: I={measured['input_i']} TP={measured['input_tp']} LRA={measured['input_lra']}")
    else:
        af = "loudnorm=I=-14:TP=-1.5:LRA=11"
        print("loudnorm: single-pass fallback")
    r = subprocess.run([FF, "-y", "-i", raw_path, "-af", af, "-ar", str(SR), mastered],
                       capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-2500:]); sys.exit(1)
    return mastered

# ---------------- build ----------------
def build(test=False):
    clips = load_clips()
    infos, total = layout(clips)
    for sc, info in zip(SCENES, infos):
        print(f"scene {sc['n']}: start {info['start']:.1f}s dur {info['dur']:.1f}s ({info['nframes']}f) voice {info['clip_dur']:.1f}s")
    print(f"TOTAL {total:.1f}s")
    if test:
        for sc, info in zip(SCENES, infos):
            prep = prepare_scene(sc, info["clip_dur"], info["start"])
            tloc = 2.0 if sc["n"] == 9 else 3.4
            fr = render_frame(prep, sc, tloc, info["start"] + tloc)
            fr.save(os.path.join(WORK, f"test{sc['n']:02d}.png"))
            if sc["n"] == 2:  # native-res phone crop for crispness QA
                fr.crop((2050, 60, 3400, 2050)).save(os.path.join(WORK, "crop-signup.png"))
            del prep
        sheet = Image.new("RGB", (640 * 3, 360 * 3), (20, 20, 20))
        for i in range(9):
            im = Image.open(os.path.join(WORK, f"test{i+1:02d}.png")).resize((640, 360))
            sheet.paste(im, ((i % 3) * 640, (i // 3) * 360))
        sheet.save(os.path.join(BASE, "contact-sheet-4k.png"))
        print("test sheet saved")
        return
    mastered = build_audio(clips, infos, total)
    vonly = os.path.join(WORK, "video_only.mp4")
    enc_log = open(os.path.join(WORK, "encode.log"), "w")
    cmd = [FF, "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{FW}x{FH}", "-r", str(FPS), "-i", "-",
           "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "16",
           "-maxrate", "7500k", "-bufsize", "15000k", "-pix_fmt", "yuv420p", vonly]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=enc_log)
    done = 0
    try:
        for sc, info in zip(SCENES, infos):
            prep = prepare_scene(sc, info["clip_dur"], info["start"])
            for i in range(info["nframes"]):
                t = i / FPS
                frame = render_frame(prep, sc, t, info["start"] + t)
                if i % 3 == 0: add_grain(frame, info["start"] + t)
                proc.stdin.write(frame.tobytes())
                done += 1
                if done % 300 == 0: print(f"  frames {done}/{sum(x['nframes'] for x in infos)}", flush=True)
            del prep
            print(f"scene {sc['n']} streamed", flush=True)
        proc.stdin.close()
    except BrokenPipeError:
        proc.wait(); enc_log.close()
        print(open(os.path.join(WORK, "encode.log")).read()[-3000:]); sys.exit(1)
    proc.wait(); enc_log.close()
    if proc.returncode != 0:
        print(open(os.path.join(WORK, "encode.log")).read()[-3000:]); sys.exit(1)
    r = subprocess.run([FF, "-y", "-i", vonly, "-i", mastered,
                        "-map", "0:v", "-map", "1:a", "-c:v", "copy",
                        "-c:a", "aac", "-b:a", "192k", "-ar", str(SR), "-t", f"{total:.2f}",
                        "-metadata", "title=BlazeZoneX Tutorial - Sign Up, Log In & Join a Tournament (Ultra 4K)",
                        "-movflags", "+faststart", OUT], capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-3000:]); sys.exit(1)
    subprocess.run([FF, "-y", "-ss", "3", "-i", OUT, "-frames:v", "1", POSTER],
                   capture_output=True)
    dur_txt = ""
    ri = subprocess.run([FF, "-i", OUT], capture_output=True, text=True)
    for ln in ri.stderr.splitlines():
        if "Duration" in ln: dur_txt = ln.strip()
    print("FINAL", OUT, f"{os.path.getsize(OUT)/1e6:.1f} MB", dur_txt)

if __name__ == "__main__":
    build(test=("test" in sys.argv))
