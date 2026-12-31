#!/usr/bin/env python3
"""BlazeZoneX — ditto recreation of the reference black-hole website ad.

Frame-structure-for-frame-structure match of the user-supplied reference
(VYU golden accretion-disk ad, landscape 1276x718, 14.42s), with every
brand element replaced by BlazeZoneX and rendered at Ultra 4K landscape
(3840x2160 @30):

  0.00-2.30  dive into the GOLDEN accretion vortex (continuous glowing
             bands + orbiting streaks + photon ring), core fills frame
  2.30-3.30  wordmark ignites from centre with flicker/focus-pull
             (reference: "V" -> "VYU.")
  3.30-5.90  prompt box types itself: "Give it its own arena."
             (reference: "Give it its own gravity" / Website Custom)
  5.90-9.20  website cards fly through the vortex tunnel; Home card
             snaps to hero focus (~7.9s, the reference "float" moment)
  9.20-11.10 gallery wall pan (mosaic of mini page cards behind), cards
             suck back into the vortex (~9.8s)
  11.30-13.0 laptop rises with BlazeZoneX vortex homepage on screen;
             "Pulls you" / "right in." kinetic side text
  13.00-14.42 white flash -> eclipse arc rises -> "Build with BlazeZoneX."

Audio: the SAME track as the reference (extracted from the user-supplied
reference file tutorial/reel/SaveInta.com_*.mp4, loudnormed to -14 LUFS).
The reference file itself is NOT re-committed by this builder's output.

  python3 build_web_gold.py test   # proof sheet
  python3 build_web_gold.py        # full render
Output: ../blazezonex-web-gold-ultra-4k.mp4
"""
import re
import os, sys, math, json, subprocess, wave
sys.path.insert(0, os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ultra")))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_ultra as B
import build_web_reel as W   # page cards (make_card/get_cards/paste_card)
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
import numpy as np

BASE = os.path.dirname(os.path.abspath(__file__))
WEBG = os.path.join(BASE, "web-gold-reel")
WORK = os.path.join(WEBG, "work")
os.makedirs(WORK, exist_ok=True)
RW, RH, FPS = 2160, 3840, 30
TOTAL = 67.0
SEG_START = 41.95
MONODY_CANDIDATES = [os.path.join(BASE, "TheFatRat - Monody (feat. Laura Brehm).mp3"), "/tmp/monody.mp3"]
OUT = os.path.join(os.path.dirname(BASE), "blazezonex-web-gold-reel-ultra-4k.mp4")
FF = B.FF
SR = B.SR
INK, VOLT = B.INK, B.VOLT
GOLD = (198, 255, 74); AMBER = (64, 214, 255); HOT = (208, 253, 255); DEEP = (14, 148, 214)  # brand volt/cyan theme
CX, CY = RW // 2, RH // 2
REF_CANDIDATES = [
    os.path.join(BASE, "SaveInta.com_AQPoOm960iKVqMJFS4SpZxBGBLhBxZA9TQ2ZFUDCy-JbEd8GxnWBri9G0tqvVpiqQfXzNRGaIN0ZEWke6ThHggo-fV5aEJ5yk7zmouc.mp4"),
    "/tmp/ref-reel.mp4",
]

def clamp01(x): return max(0.0, min(1.0, x))
def ramp(t, a, b):
    u = clamp01((t - a) / (b - a)) if b > a else (1.0 if t >= b else 0.0)
    return u * u * (3 - 2 * u)
def ease_out(t): return 1 - (1 - clamp01(t)) ** 3
def ease_in(t): u = clamp01(t); return u * u * u
def ease_inout(t):
    u = clamp01(t); return u * u * (3 - 2 * u)
def lerp(a, b, u): return a + (b - a) * u
def interp_keys(t, keys):
    if t <= keys[0][0]: return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            u = ease_inout((t - t0) / (t1 - t0))
            return tuple(lerp(a, b, u) for a, b in zip(v0, v1)) if isinstance(v0, tuple) else lerp(v0, v1, u)
    return keys[-1][1]
def lerp_col(c1, c2, u): return tuple(int(lerp(a, b, u)) for a, b in zip(c1, c2))

# ---------------- golden vortex ----------------
_rng = np.random.default_rng(41)
STREAKS = []
for _ in range(150):
    rf = float(_rng.uniform(0.52, 1.55))
    STREAKS.append(dict(rf=rf, speed=2.6 / (rf * rf), ph=float(_rng.uniform(0, 6.28)),
                        ln=float(_rng.uniform(0.25, 1.2)), wd=float(_rng.uniform(0.004, 0.016)),
                        ci=int(_rng.choice(4, p=[0.38, 0.28, 0.22, 0.12]))))
DISK_COLS = [GOLD, AMBER, HOT, (255, 255, 255)]
BAND_NOISE = [float(x) for x in _rng.uniform(0.5, 1.3, 36)]
STARS = [(float(_rng.uniform(0, RW)), float(_rng.uniform(0, RH)), float(_rng.uniform(1, 3.4)),
          int(_rng.uniform(40, 180))) for _ in range(220)]
EMBERS = []
for _ in range(160):
    EMBERS.append(dict(sx=_rng.uniform(0, 1), sy=_rng.random(), sp=_rng.uniform(0.015, 0.05),
                       size=_rng.uniform(2, 7), ph=_rng.uniform(0, 6.28), fl=_rng.uniform(2, 6),
                       col=[GOLD, AMBER, HOT][int(_rng.integers(0, 3))]))

def band_color(rf):
    if rf < 0.75: return lerp_col((255, 255, 255), HOT, (rf - 0.54) / 0.21)
    if rf < 0.95: return lerp_col(HOT, GOLD, (rf - 0.75) / 0.20)
    if rf < 1.25: return lerp_col(GOLD, AMBER, (rf - 0.95) / 0.30)
    return lerp_col(AMBER, DEEP, min(1.0, (rf - 1.25) / 0.33))

def draw_vortex(draw, t, cx, cy, R, alpha_g=1.0, speed_mul=1.0, tilt=0.42):
    if R < 8 or alpha_g <= 0.01: return
    for rf, wd_f, al, col in ((0.70, 0.17, 46, GOLD), (1.02, 0.13, 32, AMBER), (1.32, 0.10, 22, DEEP)):
        r = R * rf
        draw.arc([cx - r, cy - r * tilt, cx + r, cy + r * tilt], 0, 360,
                 fill=col + (int(al * alpha_g),), width=max(4, int(R * wd_f)))
    nb = 36
    for i in range(nb):
        rf = 0.54 + (1.58 - 0.54) * i / (nb - 1)
        r = R * rf
        if r > 9000: continue
        bright = float(np.clip((1.2 - rf * 0.5) * BAND_NOISE[i], 0.15, 1.25))
        a = int(160 * bright * alpha_g)
        if a < 6: continue
        draw.ellipse([cx - r, cy - r * tilt, cx + r, cy + r * tilt],
                     outline=band_color(rf) + (a,), width=max(2, int(R * 0.030)))
    for s in STREAKS:
        r = R * s["rf"]
        if r > 9000: continue
        a0 = math.degrees(s["ph"] + t * s["speed"] * speed_mul) % 360
        ln = math.degrees(s["ln"] * (0.55 + 0.24 * s["rf"]))
        bbox = [cx - r, cy - r * tilt, cx + r, cy + r * tilt]
        bright = float(np.clip(1.35 - s["rf"] * 0.55, 0.25, 1.0))
        a = int(235 * bright * alpha_g)
        if a < 7: continue
        draw.arc(bbox, a0, a0 + ln, fill=DISK_COLS[s["ci"]] + (a,), width=max(2, int(R * s["wd"] * 1.7)))
    cr = R * 0.52
    draw.ellipse([cx - cr, cy - cr * tilt, cx + cr, cy + cr * tilt], fill=(2, 2, 4, int(255 * alpha_g)))
    pr = R * 0.54
    draw.ellipse([cx - pr, cy - pr * tilt, cx + pr, cy + pr * tilt],
                 outline=GOLD + (int(245 * alpha_g),), width=max(3, int(R * 0.014)))
    pr2 = R * 0.575
    draw.ellipse([cx - pr2, cy - pr2 * tilt, cx + pr2, cy + pr2 * tilt],
                 outline=(255, 255, 255, int(115 * alpha_g)), width=max(2, int(R * 0.006)))

def draw_embers(draw, t, alpha_g=1.0):
    for e in EMBERS:
        yf = (e["sy"] - t * e["sp"]) % 1.0
        x = e["sx"] * RW + 40 * math.sin(t * 0.7 + e["ph"] + yf * 6)
        y = yf * RH
        r = e["size"] * (0.7 + 0.6 * (1 - yf)) * 1.8
        a = int(np.clip(85 + 70 * math.sin(t * e["fl"] + e["ph"]), 20, 170) * alpha_g)
        if a > 6: draw.ellipse([x - r, y - r, x + r, y + r], fill=e["col"] + (a,))

BLACKI = Image.new("RGB", (RW, RH), (0, 0, 0))
_MASKS = {}
def fade_black(frame, a):
    if a <= 0.003: return
    lvl = int(round(a * 40))
    if lvl not in _MASKS: _MASKS[lvl] = Image.new("L", (RW, RH), int(lvl / 40 * 255))
    frame.paste(BLACKI, (0, 0), _MASKS[lvl])

GRAIN = []
def grain_tiles():
    if GRAIN: return GRAIN
    rng = np.random.default_rng(7)
    for _ in range(4):
        arr = rng.integers(92, 168, (RH // 2, RW // 2, 3), dtype=np.uint8)
        rgba = Image.fromarray(arr, "RGB").resize((RW, RH), Image.BILINEAR).convert("RGBA")
        rgba.putalpha(Image.new("L", (RW, RH), 18))
        GRAIN.append(rgba)
    return GRAIN

def wordmark_sprite(size=235):
    s1, s2 = "BlazeZone", "X"
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    f = B.F('ExtraBold', size)
    w = int(tmp.textlength(s1, font=f) + tmp.textlength(s2, font=f) + 60)
    img = Image.new("RGBA", (w, size + 90), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    x = 20
    d.text((x, 24), s1, font=f, fill=INK + (255,))
    d.text((x + tmp.textlength(s1, font=f), 24), s2, font=f, fill=GOLD + (255,))
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img

def side_text_sprite(text):
    f = B.F('ExtraBold', 112)
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    w = int(tmp.textlength(text, font=f) + 36)
    img = Image.new("RGBA", (w, 175), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.text((12, 18), text, font=f, fill=INK + (255,))
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img

def end_sprite():
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    f1 = B.F('Regular', 116); f2 = B.F('ExtraBold', 116)
    s1, s2 = "Build with ", "BlazeZoneX"
    w1 = int(tmp.textlength(s1, font=f1) + tmp.textlength(s2, font=f2) + tmp.textlength(".", font=f2))
    url = "blazezonex.vercel.app"
    fp = B.F('SemiBold', 36)
    uw = int(tmp.textlength(url, font=fp)) + 100
    tag = "YOUR GAME.  YOUR GLORY."
    ft = B.F('SemiBold', 31)
    tw = int(sum(tmp.textlength(c, font=ft) + 8 for c in tag) - 8)
    W_ = max(w1, uw, tw) + 40
    H_ = 244 + 31 + 14
    img = Image.new("RGBA", (W_, H_), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    x = (W_ - w1) // 2
    d.text((x, 6), s1, font=f1, fill=INK + (255,))
    x += tmp.textlength(s1, font=f1)
    d.text((x, 6), s2, font=f2, fill=INK + (255,))
    x += tmp.textlength(s2, font=f2)
    d.text((x, 6), ".", font=f2, fill=GOLD + (255,))
    px0 = (W_ - uw) // 2; py0 = 156; ph = 68
    d.rounded_rectangle([px0, py0, px0 + uw, py0 + ph], radius=ph // 2, fill=(13, 13, 18, 238), outline=GOLD + (235,), width=4)
    B.ctext(d, W_ / 2, py0 + ph // 2 - 36 // 2 - 4, url, fp, INK + (255,))
    x = (W_ - tw) // 2
    for c in tag:
        d.text((x, 244), c, font=ft, fill=(205, 212, 224, 235))
        x += tmp.textlength(c, font=ft) + 8
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img


def laptop_screen():
    sw, sh = 1864, 1054
    img = Image.new("RGBA", (sw, sh), (4, 4, 8, 255))
    ov = Image.new("RGBA", (sw, sh), (0, 0, 0, 0))
    draw_vortex(ImageDraw.Draw(ov), 1.1, sw // 2, sh // 2 + 30, 560, 1.0, 1.0)
    img.paste(ov.filter(ImageFilter.GaussianBlur(1.2)), (0, 0), ov.filter(ImageFilter.GaussianBlur(1.2)))
    d = ImageDraw.Draw(img)
    # top nav
    f = B.F('ExtraBold', 34, 'Manrope')
    x = sw + 0  # placeholder (computed below)
    s = "BLAZEZONE X"; tot = sum(d.textlength(c, font=f) + 6 for c in s) - 6
    x = sw - 40 - tot
    for ch in s:
        d.text((x, 26), ch, font=f, fill=GOLD + (255,) if ch == "X" else INK + (255,))
        x += d.textlength(ch, font=f) + 6
    B.ctext(d, sw / 2, sh // 2 - 52, "blazezonex", B.F('ExtraBold', 118), INK + (255,))
    return img

def make_laptop():
    LW, LH = 2420, 1560
    img = Image.new("RGBA", (LW, LH), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    sx, sy, sw, sh = 258, 60, 1904, 1094
    B.rr(d, [sx, sy, sx + sw, sy + sh], 40, fill=(10, 10, 14, 255), outline=(96, 104, 126, 255), width=4)
    scr = laptop_screen().resize((sw - 36, sh - 36), Image.LANCZOS)
    img.paste(scr, (sx + 18, sy + 18), W.rounded_mask(sw - 36, sh - 36, 26))
    d = ImageDraw.Draw(img)
    d.ellipse([sx + sw / 2 - 9, sy + 8, sx + sw / 2 + 9, sy + 26], fill=(36, 44, 62, 255))
    sheen = Image.new("RGBA", (LW, LH), (0, 0, 0, 0))
    ImageDraw.Draw(sheen).polygon([(sx + 240, sy), (sx + 720, sy), (sx + 320, sy + sh), (sx - 80, sy + sh)], fill=(255, 255, 255, 18))
    img.alpha_composite(sheen.filter(ImageFilter.GaussianBlur(26)))
    d = ImageDraw.Draw(img)
    d.polygon([(sx + 80, sy + sh + 8), (sx + sw - 80, sy + sh + 8), (sx + sw + 180, sy + sh + 190), (sx - 180, sy + sh + 190)],
              fill=(19, 20, 27, 255), outline=(96, 104, 126, 255))
    for r in range(3):
        yy = sy + sh + 52 + r * 38
        span = int(1250 - r * 170)
        d.rounded_rectangle([sx + sw / 2 - span / 2, yy, sx + sw / 2 + span / 2, yy + 20], 10, fill=(38, 44, 62, 255))
    d.rounded_rectangle([sx + sw / 2 - 340, sy + sh + 140, sx + sw / 2 + 340, sy + sh + 164], 12, fill=(50, 58, 82, 255))
    return img

_GLOW = None
def glow_sprite():
    global _GLOW
    if _GLOW is not None: return _GLOW
    S = 512
    yy, xx = np.mgrid[0:S, 0:S]
    r = np.sqrt((xx - S/2 + .5)**2 + (yy - S/2 + .5)**2) / (S/2)
    a = np.clip(1 - r, 0, 1) ** 2.2
    arr = np.zeros((S, S, 4), np.uint8)
    arr[..., 0] = 218; arr[..., 1] = 253; arr[..., 2] = 255
    arr[..., 3] = (a * 255).astype(np.uint8)
    _GLOW = Image.fromarray(arr, "RGBA")
    return _GLOW

def make_eclipse():
    src = Image.open(os.path.join(BASE, "web-gold-reel", "eclipse-photo.jpg")).convert("RGB")
    w, h = src.size; sq = min(w, h)
    src = src.crop(((w - sq)//2, (h - sq)//2, (w + sq)//2, (h + sq)//2)).resize((1760, 1760), Image.LANCZOS)
    _arr = np.asarray(src).astype(np.float32)
    _arr[..., 0] *= 0.52; _arr[..., 1] *= 0.97; _arr[..., 2] *= 1.16  # golden corona -> icy brand cyan-white
    src = Image.fromarray(np.clip(_arr, 0, 255).astype(np.uint8))
    yy, xx = np.mgrid[0:256, 0:256]
    r = np.sqrt((xx - 127.5)**2 + (yy - 127.5)**2) / 127.5
    m = np.clip(1.18 - r, 0, 1) ** 1.5
    mask = Image.fromarray((m * 255).astype(np.uint8), "L").resize((1760, 1760), Image.BILINEAR)
    out = src.convert("RGBA"); out.putalpha(mask)
    return out

SPR = {}
def sprites():
    if SPR: return SPR
    SPR["word"] = wordmark_sprite()
    SPR["end"] = end_sprite()
    SPR["laptop"] = make_laptop()
    SPR["pulls"] = side_text_sprite("Pulls you")
    SPR["rightin"] = side_text_sprite("right in.")
    SPR["eclipse"] = make_eclipse()
    # mini cards for gallery mosaic
    cards = W.get_cards()
    SPR["minis"] = {k: v.resize((620, 389), Image.LANCZOS) for k, v in cards.items()}
    return SPR

# ---------------- scenes ----------------
def scene_dive(t):
    frame = Image.new("RGB", (RW, RH), (2, 2, 4))
    u = clamp01(t / 6.2)
    R = lerp(620, 2250, u ** 1.7)
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    draw_vortex(od, t, CX + 40 * math.sin(t * 0.8), CY - 20, R, 1.0, 1.0 + u * 1.6)
    for sx, sy, sr, sa in STARS:
        od.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(215, 245, 255, sa))
    draw_embers(od, t, 0.7)
    frame.paste(ov, (0, 0), ov)
    bloom = ramp(t, 5.5, 6.2)
    if bloom > 0.01:
        gl = glow_sprite().resize((1500, 1500), Image.BILINEAR)
        gl.putalpha(gl.split()[3].point(lambda v: int(v * bloom)))
        frame.paste(gl, (CX - 750, CY - 750), gl); del gl
        ov2 = Image.new("RGBA", (RW, RH), (0, 0, 0, 0)); d2 = ImageDraw.Draw(ov2)
        d2.rectangle([0, CY - 3, RW, CY + 3], fill=(205, 255, 170, int(150 * bloom)))
        ov2b = ov2.filter(ImageFilter.GaussianBlur(10))
        frame.paste(ov2b, (0, 0), ov2b); del ov2, ov2b
    return frame.filter(ImageFilter.GaussianBlur(1.0))

def scene_logo(t):
    frame = Image.new("RGB", (RW, RH), (2, 2, 4)).convert("RGBA")
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    draw_embers(ImageDraw.Draw(ov), t, 0.5)
    frame.paste(ov, (0, 0), ov); del ov
    gw = ramp(t, 6.2, 6.95)
    if gw < 0.99:
        gl = glow_sprite().resize((1700, 900), Image.BILINEAR)
        gl.putalpha(gl.split()[3].point(lambda v: int(v * (1 - gw) * 0.85)))
        frame.paste(gl, (CX - 850, CY - 450), gl); del gl
    wm = sprites()["word"]
    p = ramp(t, 6.55, 7.25)
    fl = 0.82 + 0.18 * math.sin(t * 29.0) * math.exp(-max(0.0, t - 6.2) * 2.6)
    if p > 0.005:
        sc = 0.30 + 0.70 * ease_out(p)
        part = wm.resize((max(16, int(wm.width * sc)), max(16, int(wm.height * sc))), Image.BICUBIC)
        if p < 0.999: part = part.filter(ImageFilter.GaussianBlur((1 - p) * 13))
        part.putalpha(part.split()[3].point(lambda v: int(v * fl)))
        frame.paste(part, (CX - part.width // 2, CY - part.height // 2), part)
    fade_black(frame, ramp(t, 7.7, 8.0))
    return frame.convert("RGB")

PROMPT_TEXT = "Give it its own arena."
def scene_prompt(t):
    frame = Image.new("RGB", (RW, RH), (2, 2, 4)).convert("RGBA")
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    Rr = 880
    od.ellipse([CX - Rr, 1980 - Rr, CX + Rr, 1980 + Rr], outline=GOLD + (215,), width=10)
    od.ellipse([CX - Rr, 1980 - Rr, CX + Rr, 1980 + Rr], outline=GOLD + (70,), width=42)
    for k in range(2):
        a = math.radians((t * 50 + k * 180) % 360)
        x, y = CX + Rr * math.cos(a), 1980 + Rr * math.sin(a)
        od.ellipse([x - 14, y - 14, x + 14, y + 14], fill=GOLD + (235,))
    draw_embers(od, t, 0.6)
    frame.paste(ov, (0, 0), ov); del ov
    ein = ramp(t, 8.0, 8.5)
    eout = ramp(t, 11.3, 11.85)
    sc = (0.84 + 0.16 * ease_out(ein)) * (1 - 0.82 * eout)
    al = min(ein, 1 - eout)
    if sc > 0.05 and al > 0.01:
        bw, bh = int(1880 * sc), int(350 * sc)
        x0, y0 = CX - bw // 2, 1900 - bh // 2
        d = ImageDraw.Draw(frame)
        d.rounded_rectangle([x0, y0, x0 + bw, y0 + bh], radius=bh // 3,
                            fill=(13, 13, 18, int(248 * al)), outline=GOLD + (int(175 * al),), width=max(2, int(5 * sc)))
        fs = max(18, int(76 * sc))
        f = B.F('Medium', fs)
        d.text((x0 + int(52 * sc), y0 + int(50 * sc)), "+", font=B.F('Regular', max(18, int(84 * sc))), fill=INK + (int(235 * al),))
        p = clamp01((t - 8.7) / 1.9)
        txt = PROMPT_TEXT[:int(round(p * len(PROMPT_TEXT)))]
        tx = x0 + int(165 * sc); ty = y0 + int(58 * sc)
        d.text((tx, ty), txt, font=f, fill=INK + (int(250 * al),))
        tw = d.textlength(txt, font=f) if txt else 0
        if (t * 1.7) % 1.0 < 0.62 and t < 11.2:
            d.rectangle([tx + tw + 12, ty + 5, tx + tw + 12 + max(3, int(8 * sc)), ty + fs + 10], fill=GOLD + (int(240 * al),))
        pill = "Website  ·  Custom"
        fp = B.F('SemiBold', max(16, int(38 * sc)))
        pw = int(d.textlength(pill, font=fp) + 92 * sc)
        px1, py1 = x0 + bw - int(44 * sc) - pw, y0 + bh - int(88 * sc)
        d.rounded_rectangle([px1, py1, px1 + pw, py1 + int(58 * sc)], radius=int(29 * sc), fill=(26, 26, 34, int(242 * al)))
        B.ctext(d, px1 + pw / 2 - int(10 * sc), py1 + int(12 * sc), pill, fp, (230, 230, 238, int(242 * al)))
        _tri = int(9 * sc); _tx = px1 + pw - int(34 * sc)
        d.polygon([(_tx, py1 + int(23 * sc)), (_tx + 2 * _tri, py1 + int(23 * sc)), (_tx + _tri, py1 + int(36 * sc))],
                  fill=(230, 230, 238, int(242 * al)))
    if t > 11.6: fade_black(frame, ramp(t, 11.6, 12.0) * 0.55)
    return frame.convert("RGB")

FLIGHT_KEYS = ["tournaments", "rankings", "squads", "community", "hosts"]
FLIGHTS = []
for _wi, _w0 in enumerate((12.0, 16.57, 21.14, 25.71, 30.29, 34.86)):
    for _fi in range(len(FLIGHT_KEYS)):
        _key = FLIGHT_KEYS[(_fi + _wi) % len(FLIGHT_KEYS)]
        _dir = -1 if (_fi + _wi) % 2 == 0 else 1
        FLIGHTS.append((_key, _w0 + _fi * 0.45, 3.2, _dir, (140 + _fi * 65 + _wi * 37) % 360))
def scene_tunnel(t):
    cards = W.get_cards()
    frame = Image.new("RGB", (RW, RH), (2, 2, 4)).convert("RGBA")
    va = ramp(t, 11.9, 12.6) * (1 - ramp(t, 39.2, 40.0))
    if va > 0.01:
        ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
        draw_vortex(ImageDraw.Draw(ov), t, CX, 1920, 430, va * 0.95, 1.7)
        frame.paste(ov, (0, 0), ov); del ov
    # wormhole rings
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    for k in range(6):
        p = (t * 0.45 + k / 6.0) % 1.0
        r = 180 + p * 1350
        a = int(100 * (1 - p) * va)
        if a > 5:
            od.ellipse([CX - r, 1920 - r * 0.46, CX + r, 1920 + r * 0.46], outline=GOLD + (a,), width=4)
    frame.paste(ov, (0, 0), ov); del ov
    swp = clamp01((t - 12.0) / 0.55)
    if swp < 1:
        orb_r = int(lerp(420, 1250, ease_out(swp)))
        gl = glow_sprite().resize((orb_r * 2, orb_r * 2), Image.BILINEAR)
        gl.putalpha(gl.split()[3].point(lambda v: int(v * (1 - swp) ** 1.4)))
        frame.paste(gl, (CX - orb_r, 1920 - orb_r), gl); del gl
        ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
        rr = lerp(240, 1400, ease_out(swp))
        od.ellipse([CX - rr, 1920 - rr * 0.46, CX + rr, 1920 + rr * 0.46], outline=(198, 255, 74, int(150 * (1 - swp))), width=64)
        ovb = ov.filter(ImageFilter.GaussianBlur(22))
        frame.paste(ovb, (0, 0), ovb); del ov, ovb
    items = []
    for key, t0, dur, direction, a0 in FLIGHTS:
        u = (t - t0) / dur
        if 0 <= u <= 1:
            ang = math.radians(a0 + direction * u * 310)
            rad = ease_out(u) * 1350
            w_px = lerp(240, 1650, u ** 1.45)
            rot = lerp(-150, 150, u) * direction * -1 + direction * 10
            blur = 8.0 * math.sin(math.pi * clamp01(u)) if 0.15 < u < 0.85 else 0.0
            alpha = min(ramp(u, 0.0, 0.10), 1 - ramp(u, 0.80, 1.0))
            x = CX + math.cos(ang) * rad * 1.18
            y = 1920 + math.sin(ang) * rad * 0.62
            items.append((u, key, x, y, w_px, rot, alpha, blur))
    items.sort(key=lambda z: z[0])
    for _, key, x, y, w_px, rot, alpha, blur in items:
        W.paste_card(frame, cards[key], x, y, w_px, rot, alpha, blur * 0.7)
    # hero page-card snaps synced to the drop plateau (Home -> Tournaments -> Squads)
    for skey, st0 in (("home", 18.05), ("tournaments", 22.54), ("squads", 27.04), ("rankings", 31.53)):
        lt = t - st0
        hw, hrot, hx, hy, hal = interp_keys(lt, [(0.0, (300, -24, -60, -40, 0.0)), (0.55, (1750, -7, 0, -10, 1.0)),
                                                 (0.95, (1980, -2, 0, 0, 1.0)), (1.15, (2050, 0, 0, 8, 1.0)),
                                                 (1.7, (2600, 8, 220, 60, 0.0))])
        if hal > 0.01:
            blur = 3.5 * (1 - ramp(lt, 0.85, 1.1)) if lt < 1.1 else 0.0
            W.paste_card(frame, cards[skey], CX + hx, 1900 + hy, hw, hrot, hal, blur)
            # landing flash bloom as the snap peaks on the downbeat
            fp = (lt - 0.8) / 0.55
            if 0 <= fp < 1:
                fr_ = int(lerp(320, 980, ease_out(fp)))
                gl = glow_sprite().resize((fr_ * 2, fr_ * 2), Image.BILINEAR)
                gl.putalpha(gl.split()[3].point(lambda v: int(v * (1 - fp) * 0.9)))
                frame.paste(gl, (int(CX + hx) - fr_, int(1900 + hy) - fr_), gl); del gl
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    draw_embers(ImageDraw.Draw(ov), t, 0.8)
    frame.paste(ov, (0, 0), ov)
    return frame.convert("RGB")

def scene_gallery(t):
    sp = sprites()
    cards = W.get_cards()
    frame = Image.new("RGB", (RW, RH), (2, 2, 5)).convert("RGBA")
    # mosaic wall of mini page cards, slow pan + dark veil
    keys = ["home", "tournaments", "squads", "rankings", "community", "hosts"]
    mw, mh = 640, 401
    off = int((t - 40.0) * 130) % mw
    for gy in range(-1, 11):
        for gx in range(-1, 8):
            k = keys[(gx + gy * 3) % len(keys)]
            mini = sp["minis"][k]
            x = gx * (mw + 36) - off - 300
            y = gy * (mh + 36) - 160
            frame.paste(mini, (x, y), mini)
    veil = Image.new("RGBA", (RW, RH), (2, 2, 6, 150))
    frame.paste(veil, (0, 0), veil)
    pan = ease_inout(clamp01((t - 40.4) / 3.4))
    gx0 = lerp(1080, -650, pan)
    shrink = ramp(t, 47.8, 49.4)
    keys3 = ["tournaments", "squads", "rankings"]
    rots = [-3, 1.5, -2]
    for i, key in enumerate(keys3):
        cx = gx0 + i * 1780
        cy = 1900 + 26 * math.sin(t * 1.4 + i * 2.1)
        sc = 1 - 0.9 * shrink
        cx = lerp(cx, CX, shrink * 0.88)
        cy = lerp(cy, 1920, shrink * 0.88)
        W.paste_card(frame, cards[key], cx, cy, 1720 * sc, rots[i] + shrink * 140, 1 - shrink * 0.35)
    if shrink > 0.02:
        ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
        draw_vortex(ImageDraw.Draw(ov), t, CX, 1920, 420 * (0.3 + shrink * 0.9), shrink * 0.9, 1.8)
        frame.paste(ov, (0, 0), ov)
    return frame.convert("RGB")

def scene_laptop(t):
    sp = sprites()
    frame = Image.new("RGB", (RW, RH), (2, 2, 4)).convert("RGBA")
    va = ramp(t, 49.6, 50.4) * (1 - ramp(t, 51.8, 52.5))
    if va > 0.01:
        ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
        draw_vortex(ImageDraw.Draw(ov), t, CX, 1920, 520, va * 0.5, 0.85)
        frame.paste(ov, (0, 0), ov); del ov
    ein = ramp(t, 50.4, 52.0)
    eout = ramp(t, 58.0, 58.8)
    if ein > 0.01 and eout < 0.99:
        sc = (0.24 + 0.76 * ease_out(ein)) * (1 - 0.30 * eout)
        rot = lerp(-12, -3, ease_out(ein)) + 3.0 * math.sin(max(0.0, t - 52.0) * 1.2) * ramp(t, 52.0, 53.2)
        squeeze = 1 - 0.18 * max(0.0, math.sin((t - 52.0) * 1.2 + 0.6)) * ramp(t, 52.0, 53.2)
        lap = sp["laptop"]
        lw = int(1880 * sc * squeeze)
        lh = int(1212 * sc)
        im = lap.resize((max(16, lw), max(16, lh)), Image.BICUBIC)
        if abs(rot) > 0.05: im = im.rotate(rot, resample=Image.BICUBIC, expand=True)
        alpha = min(ein * 1.6, 1.0) * (1 - eout)
        if alpha < 0.999: im.putalpha(im.split()[3].point(lambda v: int(v * clamp01(alpha))))
        bob = 12 * math.sin(t * 1.5)
        ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
        ImageDraw.Draw(ov).ellipse([CX - 620, 2590, CX + 620, 2710], fill=GOLD + (44,))
        _ovb = ov.filter(ImageFilter.GaussianBlur(44))
        frame.paste(_ovb, (0, 0), _ovb)
        frame.paste(im, (int(CX - im.width / 2), int(1920 - im.height / 2 + bob)), im)
    for key, side, t0 in (("pulls", -1, 53.55), ("rightin", +1, 54.12)):
        f = ramp(t, t0, t0 + 0.4) * (1 - ramp(t, 57.9, 58.7))
        if f > 0.01:
            s = sp[key].copy()
            if f < 0.999:
                s = s.filter(ImageFilter.GaussianBlur((1 - f) * 10))
                s.putalpha(s.split()[3].point(lambda v: int(v * f)))
            if side < 0: x = 130 + int(60 * (1 - f))
            else: x = RW - 130 - s.width - int(60 * (1 - f))
            ty = 1130 if side < 0 else 2840   # portrait: texts sit above/below the laptop band
            frame.paste(s, (x, ty), s)
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    draw_embers(ImageDraw.Draw(ov), t, 0.7)
    frame.paste(ov, (0, 0), ov)
    return frame.convert("RGB")

def scene_end(t):
    frame = Image.new("RGB", (RW, RH), (2, 2, 4)).convert("RGBA")
    # white flash at the cut (59.0s), decaying fast
    fl = max(0.0, 1 - (t - 59.0) / 0.22) if t >= 59.0 else 0.0
    rise = ramp(t, 59.1, 60.6)
    # real eclipse (photo asset) rising through the lower frame, corona gently breathing
    ec = sprites()["eclipse"]
    ecy = int(lerp(3020, 2740, ease_out(rise)))
    pulse = 0.92 + 0.08 * math.sin(t * 1.3)
    gl = Image.new("RGBA", (RW, RH), (0, 0, 0, 0)); gd = ImageDraw.Draw(gl)
    gd.ellipse([CX - 1750, ecy + 380, CX + 1750, ecy + 1500], fill=GOLD + (int(34 * (0.3 + 0.7 * rise)),))
    glb = gl.filter(ImageFilter.GaussianBlur(150))
    frame.paste(glb, (0, 0), glb); del gl, glb
    ecp = ec.copy()
    ecp.putalpha(ec.split()[3].point(lambda v: int(v * pulse)))
    frame.paste(ecp, (CX - ec.width // 2, ecy - ec.height // 2), ecp); del ecp
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    draw_embers(ImageDraw.Draw(ov), t, 0.8)
    frame.paste(ov, (0, 0), ov); del ov
    f = ramp(t, 59.7, 60.9)
    if f > 0.01:
        e = sprites()["end"].copy()
        if f < 0.999:
            e = e.filter(ImageFilter.GaussianBlur((1 - f) * 14))
            e.putalpha(e.split()[3].point(lambda v: int(v * f)))
        frame.paste(e, ((RW - e.width) // 2, 1250 + int(46 * (1 - f))), e)
    if fl > 0.01:
        ov = Image.new("RGBA", (RW, RH), (255, 250, 240, int(fl * 255)))
        frame.paste(ov, (0, 0), ov)
    fade_black(frame, ramp(t, 66.3, 67.0))
    return frame.convert("RGB")

def render(t):
    if 39.55 <= t < 40.0:
        f = (t - 39.55) / 0.45
        return Image.blend(scene_tunnel(t).convert("RGB"), scene_gallery(t).convert("RGB"), f)
    if 49.6 <= t < 50.05:
        f = (t - 49.6) / 0.45
        return Image.blend(scene_gallery(t).convert("RGB"), scene_laptop(t).convert("RGB"), f)
    if t < 6.2: return scene_dive(t)
    if t < 8.0: return scene_logo(t)
    if t < 12.0: return scene_prompt(t)
    if t < 40.0: return scene_tunnel(t)
    if t < 50.0: return scene_gallery(t)
    if t < 59.0: return scene_laptop(t)
    return scene_end(t)

# ---------------- audio: user song (Monody) build->drop segment ----------------
def build_audio():
    song = next((p for p in MONODY_CANDIDATES if os.path.exists(p)), None)
    if not song:
        print("Monody song file not found:", MONODY_CANDIDATES); sys.exit(1)
    raw = os.path.join(WORK, "monody_raw.wav")
    af_pre = f"afade=t=in:st=0:d=0.25,afade=t=out:st={TOTAL - 3.0}:d=3.0"
    r = subprocess.run([FF, "-y", "-v", "error", "-ss", str(SEG_START), "-t", str(TOTAL),
                        "-i", song, "-vn", "-af", af_pre, "-ac", "2", "-ar", str(SR), raw],
                       capture_output=True, text=True)
    if r.returncode != 0: print(r.stderr[-2000:]); sys.exit(1)
    r1 = subprocess.run([FF, "-hide_banner", "-i", raw,
                         "-af", "loudnorm=I=-11:TP=-1.2:LRA=11:print_format=json", "-f", "null", "-"],
                        capture_output=True, text=True)
    m = re.search(r'"input_i"\s*:\s*"([\-0-9.]+)".*?"input_tp"\s*:\s*"([\-0-9.]+)".*?"input_lra"\s*:\s*"([\-0-9.]+)".*?"input_thresh"\s*:\s*"([\-0-9.]+)".*?"target_offset"\s*:\s*"([\-0-9.]+)"', r1.stderr, re.S)
    mastered = os.path.join(WORK, "mastered.wav")
    if m:
        mi, mtp, mlra, mth, moff = m.groups()
        print(f"monody seg loudnorm pass1: I={mi} TP={mtp} LRA={mlra}")
        af2 = (f"loudnorm=I=-11:TP=-1.2:LRA=11:measured_I={mi}:measured_TP={mtp}:"
               f"measured_LRA={mlra}:measured_thresh={mth}:offset={moff}:linear=true")
    else:
        print("loudnorm pass1 parse failed, single-pass fallback")
        af2 = "loudnorm=I=-11:TP=-1.2:LRA=11"
    r2 = subprocess.run([FF, "-y", "-v", "error", "-i", raw, "-af", af2, "-ar", str(SR), mastered],
                        capture_output=True, text=True)
    if r2.returncode != 0: print(r2.stderr[-2500:]); sys.exit(1)
    return mastered

# ---------------- build ----------------
def build(test=False):
    W.get_cards()
    if test:
        times = [1.2, 4.2, 7.0, 9.3, 11.7, 19.0, 24.8, 33.0, 43.5, 48.6, 54.5, 62.5]
        tw, th = 360, 640
        rows = (len(times) + 2) // 3
        sheet = Image.new("RGB", (tw * 3, th * rows), (20, 20, 20))
        for i, t in enumerate(times):
            fr = render(t)
            fr.save(os.path.join(WORK, f"test{i+1:02d}.png"))
            sheet.paste(fr.resize((tw, th)), ((i % 3) * tw, (i // 3) * th))
            print(f"test frame t={t} done", flush=True)
        sheet.save(os.path.join(WEBG, "contact-sheet-web-gold-reel.png"))
        print("test sheet saved", flush=True)
        return
    mastered = build_audio()
    vonly = os.path.join(WORK, "video_only.mp4")
    enc_log = open(os.path.join(WORK, "encode.log"), "w")
    cmd = [FF, "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{RW}x{RH}", "-r", str(FPS), "-i", "-",
           "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "16",
           "-maxrate", "8500k", "-bufsize", "17000k", "-pix_fmt", "yuv420p", vonly]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=enc_log)
    tiles = grain_tiles()
    nframes = int(TOTAL * FPS); done = 0
    try:
        for i in range(nframes):
            t = i / FPS
            frame = render(t)
            if i % 3 == 0:
                tile = tiles[int(t * FPS // 3) % len(tiles)]
                frame.paste(tile, (0, 0), tile)
            proc.stdin.write(frame.tobytes())
            done += 1
            if done % 120 == 0: print(f"  frames {done}/{nframes}", flush=True)
        proc.stdin.close()
    except BrokenPipeError:
        proc.wait(); enc_log.close()
        print(open(os.path.join(WORK, "encode.log")).read()[-3000:]); sys.exit(1)
    proc.wait(); enc_log.close()
    if proc.returncode != 0:
        print(open(os.path.join(WORK, "encode.log")).read()[-3000:]); sys.exit(1)
    r = subprocess.run([FF, "-y", "-i", vonly, "-i", mastered,
                        "-map", "0:v", "-map", "1:a", "-c:v", "copy",
                        "-c:a", "aac", "-b:a", "256k", "-ar", str(SR), "-t", f"{TOTAL:.2f}",
                        "-metadata", "title=BlazeZoneX - Full Website Reel Gold Long Monody Cut Vertical (Ultra 4K)",
                        "-movflags", "+faststart", OUT], capture_output=True, text=True)
    if r.returncode != 0: print(r.stderr[-3000:]); sys.exit(1)
    subprocess.run([FF, "-y", "-v", "error", "-ss", "19.0", "-i", OUT, "-frames:v", "1",
                    os.path.join(WEBG, "poster-web-gold-reel.png")], capture_output=True)
    print("FINAL", OUT, f"{os.path.getsize(OUT)/1e6:.1f} MB", flush=True)

if __name__ == "__main__":
    build(test=("test" in sys.argv))
