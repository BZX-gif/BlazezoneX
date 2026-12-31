#!/usr/bin/env python3
"""BlazeZoneX — full-website Reel (Ultra 4K portrait), VYU-style structure.

Adapted from the reference black-hole website ad (14.4s landscape):
  1. camera DIVES into a glowing accretion vortex (here: volt/cyan arena
     portal instead of gold) until the core fills the frame
  2. wordmark ignites letter-by-letter (B -> BlazeZoneX)
  3. AI prompt box types itself: "Give India its own arena."
  4. the website's own pages fly through a 3D tunnel of cards; the Home
     page card snaps into hero focus at the vortex centre
  5. gallery pan across Tournament / Squad / Ranking page cards
  6. cards suck back into the vortex; a laptop rises showing the homepage
     with "Pulls you right in." kinetic side text
  7. eclipse arc rises, end card: "Your game. Your glory." + URL

2160x3840 @30, 16s. No voice-over (reference is music/SFX only): synth pad,
dive whoosh, typing clicks, card whooshes, hits, risers, final swell.
Pseudo-3D (orbiting disk streaks, spiral card flights, gallery parallax,
laptop squeeze-turn) rendered in Pillow/NumPy.

  python3 build_web_reel.py test   # proof sheet
  python3 build_web_reel.py        # full render
Output: ../blazezonex-web-reel-ultra-4k.mp4
"""
import os, sys, math, json, subprocess, wave
sys.path.insert(0, os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ultra")))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_ultra as B
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
import numpy as np

BASE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(BASE, "web-reel")
CARDS_DIR = os.path.join(WEB, "cards")
WORK = os.path.join(WEB, "work")
for d in (CARDS_DIR, WORK): os.makedirs(d, exist_ok=True)
ROOT = os.path.dirname(os.path.dirname(BASE))
RW, RH, FPS = 2160, 3840, 30
TOTAL = 16.0
OUT = os.path.join(os.path.dirname(BASE), "blazezonex-web-reel-ultra-4k.mp4")
FF = B.FF
SR = B.SR
INK, MUTED, VOLT, CYAN, VIOLET, EMBER, LINE, DARKTXT = B.INK, B.MUTED, B.VOLT, B.CYAN, B.VIOLET, B.EMBER, B.LINE, B.DARKTXT
CX, CY = RW // 2, RH // 2 + 60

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

# ---------------- website page cards ----------------
def rounded_mask(w, h, rad):
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], radius=rad, fill=255)
    return m

CARD_DEFS = [
    # key, art file, url, eyebrow, title lines, button
    ("home", "arena-hero-source.png", "blazezonex.vercel.app", "FREE TO PLAY · SEASON 01",
     ("Your game.", "Your glory."), "Enter the arena  \u2192"),
    ("tournaments", "tournaments-source.png", "blazezonex.vercel.app/tournaments", "TOURNAMENT ARENA",
     ("Find your", "lobby."), "Join tournament"),
    ("squads", "squads-source.png", "blazezonex.vercel.app/squads", "SQUADS",
     ("Team up.", "Play together."), "Find your squad"),
    ("rankings", "rankings-source.png", "blazezonex.vercel.app/rankings", "HALL OF FAME",
     ("Every win", "is recorded."), "See rankings"),
    ("community", "community-source.png", "blazezonex.vercel.app/community", "COMMUNITY",
     ("Clutches", "live here."), "Join the comms"),
    ("hosts", "share-source.png", "blazezonex.vercel.app", "MEET YOUR HOSTS",
     ("Four hosts.", "One arena."), "Say hello"),
]

def make_card(key, art, url, eyebrow, title, btn):
    W, H = 1500, 940
    src = Image.open(os.path.join(ROOT, "art", art)).convert("RGB")
    # cover-crop to card aspect
    tw = int(src.height * W / H)
    x0 = max(0, (src.width - tw) // 2)
    if tw <= src.width: src = src.crop((x0, 0, x0 + tw, src.height))
    img = src.resize((W, H), Image.LANCZOS)
    img = ImageEnhance.Brightness(img).enhance(0.82)
    img = ImageEnhance.Color(img).enhance(1.06).convert("RGBA")
    # left-to-right dark gradient for text
    grad = Image.new("L", (256, 1))
    grad.putdata([int(225 * max(0.0, 1 - i / 200.0)) if i < 200 else 18 for i in range(256)])
    gimg = Image.new("RGBA", (W, H), (3, 5, 10, 255))
    gimg.putalpha(grad.resize((W, H), Image.BILINEAR))
    img.alpha_composite(gimg)
    # bottom scrim
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(ov).rectangle([0, H - 430, W, H], fill=(3, 5, 10, 120))
    img.alpha_composite(ov.filter(ImageFilter.GaussianBlur(30)))
    d = ImageDraw.Draw(img)
    # browser chrome
    d.rounded_rectangle([0, 0, W, 64], radius=0, fill=(8, 11, 20, 235))
    for i, c in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]):
        d.ellipse([28 + i * 34, 22, 48 + i * 34, 42], fill=c + (255,))
    fu = B.F('Medium', 27)
    uw = d.textlength(url, font=fu) + 44
    B.rr(d, [180, 14, 180 + uw, 50], 18, fill=(16, 22, 38, 255), outline=(52, 66, 102, 255), width=2)
    d.text((202, 20), url, font=fu, fill=(198, 208, 230, 255))
    # header brand right
    fb = B.F('ExtraBold', 30, 'Manrope')
    s = "BLAZEZONE X"
    tot = sum(d.textlength(c, font=fb) + 8 for c in s) - 8
    x = W - 36 - tot
    for ch in s:
        d.text((x, 17), ch, font=fb, fill=VOLT + (255,) if ch == "X" else INK + (255,))
        x += d.textlength(ch, font=fb) + 8
    # eyebrow + title + button
    B.tracked(d, 64, 512, eyebrow, B.F('ExtraBold', 34, 'Manrope'), VOLT + (255,), 10)
    y = 564
    for ln in title:
        col = VOLT if ln == title[1] else INK
        d.text((60, y), ln, font=B.F('ExtraBold', 102), fill=col + (255,))
        y += 114
    fbtn = B.F('SemiBold', 38)
    bw = int(d.textlength(btn, font=fbtn) + 84)
    B.rr(d, [64, 800, 64 + bw, 876], 38, fill=VOLT + (255,))
    B.ctext(d, 64 + bw / 2, 816, btn, fbtn, DARKTXT + (255,))
    # rounded corners + border
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    out.paste(img, (0, 0), rounded_mask(W, H, 40))
    od = ImageDraw.Draw(out)
    od.rounded_rectangle([3, 3, W - 4, H - 4], radius=40, outline=VOLT + (200,), width=5)
    p = os.path.join(CARDS_DIR, f"card-{key}.png")
    out.save(p)
    return out

CARDS = {}
def get_cards():
    if CARDS: return CARDS
    for key, art, url, eb, title, btn in CARD_DEFS:
        CARDS[key] = make_card(key, art, url, eb, title, btn)
    return CARDS

def paste_card(frame, spr, cx, cy, w_px, rot_deg, alpha=1.0, blur=0.0):
    if w_px < 24 or alpha <= 0.01: return
    h_px = int(w_px * spr.height / spr.width)
    im = spr.resize((max(8, int(w_px)), max(8, h_px)), Image.BICUBIC)
    if blur > 0.4: im = im.filter(ImageFilter.GaussianBlur(blur))
    if abs(rot_deg) > 0.05: im = im.rotate(rot_deg, resample=Image.BICUBIC, expand=True)
    if alpha < 0.999:
        im.putalpha(im.split()[3].point(lambda v: int(v * alpha)))
    frame.paste(im, (int(cx - im.width / 2), int(cy - im.height / 2)), im)

# ---------------- vortex (accretion disk) ----------------
_rng = np.random.default_rng(41)
STREAKS = []
for _ in range(120):
    rf = float(_rng.uniform(0.52, 1.55))            # radius fraction of R
    STREAKS.append(dict(rf=rf, speed=2.6 / (rf * rf), ph=float(_rng.uniform(0, 6.28)),
                        ln=float(_rng.uniform(0.25, 1.15)), wd=float(_rng.uniform(0.004, 0.016)),
                        ci=int(_rng.choice(4, p=[0.36, 0.30, 0.20, 0.14]))))
DISK_COLS = [VOLT, CYAN, (255, 255, 255), VIOLET]
BAND_NOISE = [float(x) for x in _rng.uniform(0.5, 1.3, 34)]
STARS = [(float(_rng.uniform(0, 2160)), float(_rng.uniform(0, 3840)), float(_rng.uniform(1, 3.2)),
          int(_rng.uniform(40, 170))) for _ in range(160)]

def lerp_col(c1, c2, u):
    return tuple(int(lerp(a, b, u)) for a, b in zip(c1, c2))

def band_color(rf):
    if rf < 0.75: return lerp_col((255, 255, 255), VOLT, (rf - 0.54) / 0.21)
    if rf < 1.12: return lerp_col(VOLT, CYAN, (rf - 0.75) / 0.37)
    return lerp_col(CYAN, VIOLET, min(1.0, (rf - 1.12) / 0.46))

def draw_vortex(draw, t, cx, cy, R, alpha_g=1.0, speed_mul=1.0, tilt=0.58):
    if R < 8 or alpha_g <= 0.01: return
    # wide soft glow underlay
    for rf, wd_f, al, col in ((0.70, 0.17, 44, VOLT), (1.02, 0.13, 32, CYAN), (1.32, 0.10, 22, VIOLET)):
        r = R * rf
        draw.arc([cx - r, cy - r * tilt, cx + r, cy + r * tilt], 0, 360,
                 fill=col + (int(al * alpha_g),), width=max(4, int(R * wd_f)))
    # continuous glowing bands (the accretion disk body)
    nb = 34
    for i in range(nb):
        rf = 0.54 + (1.58 - 0.54) * i / (nb - 1)
        r = R * rf
        if r > 5600: continue
        bright = float(np.clip((1.2 - rf * 0.5) * BAND_NOISE[i], 0.15, 1.25))
        a = int(155 * bright * alpha_g)
        if a < 6: continue
        draw.ellipse([cx - r, cy - r * tilt, cx + r, cy + r * tilt],
                     outline=band_color(rf) + (a,), width=max(2, int(R * 0.032)))
    # bright orbiting streaks on top
    for s in STREAKS:
        r = R * s["rf"]
        if r > 5200: continue
        a0 = math.degrees(s["ph"] + t * s["speed"] * speed_mul) % 360
        ln = math.degrees(s["ln"] * (0.55 + 0.24 * s["rf"]))
        a1 = a0 + ln
        bbox = [cx - r, cy - r * tilt, cx + r, cy + r * tilt]
        bright = float(np.clip(1.35 - s["rf"] * 0.55, 0.25, 1.0))
        a = int(230 * bright * alpha_g)
        if a < 7: continue
        base = DISK_COLS[s["ci"]]
        wd = max(2, int(R * s["wd"] * 1.7))
        draw.arc(bbox, a0, a1, fill=base + (a,), width=wd)
    # black core + photon ring
    cr = R * 0.52
    draw.ellipse([cx - cr, cy - cr * tilt, cx + cr, cy + cr * tilt], fill=(2, 3, 6, int(255 * alpha_g)))
    pr = R * 0.54
    draw.ellipse([cx - pr, cy - pr * tilt, cx + pr, cy + pr * tilt],
                 outline=VOLT + (int(240 * alpha_g),), width=max(3, int(R * 0.014)))
    pr2 = R * 0.575
    draw.ellipse([cx - pr2, cy - pr2 * tilt, cx + pr2, cy + pr2 * tilt],
                 outline=(255, 255, 255, int(110 * alpha_g)), width=max(2, int(R * 0.006)))

# ---------------- particles / misc sprites ----------------
EMBERS = []
for _ in range(150):
    EMBERS.append(dict(sx=_rng.uniform(0, 1), sy=_rng.random(), sp=_rng.uniform(0.015, 0.05),
                       size=_rng.uniform(2, 7), ph=_rng.uniform(0, 6.28), fl=_rng.uniform(2, 6),
                       col=[EMBER, VOLT, CYAN][int(_rng.integers(0, 3))]))
def draw_embers(draw, t, alpha_g=1.0):
    for e in EMBERS:
        yf = (e["sy"] - t * e["sp"]) % 1.0
        x = e["sx"] * RW + 40 * math.sin(t * 0.7 + e["ph"] + yf * 6)
        y = yf * RH
        r = e["size"] * (0.7 + 0.6 * (1 - yf)) * 1.7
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
        rgba.putalpha(Image.new("L", (RW, RH), 20))
        GRAIN.append(rgba)
    return GRAIN

def wordmark_sprite(size=300):
    s1, s2 = "BlazeZone", "X"
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    f = B.F('ExtraBold', size)
    w = int(tmp.textlength(s1, font=f) + tmp.textlength(s2, font=f) + 40)
    img = Image.new("RGBA", (w, size + 80), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    x = 20
    d.text((x, 20), s1, font=f, fill=INK + (255,))
    d.text((x + tmp.textlength(s1, font=f), 20), s2, font=f, fill=VOLT + (255,))
    B.ctext(d, w / 2, 20 + size + 16 - 44, "·", f, VOLT + (255,))
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img

def side_text_sprite(text):
    f = B.F('ExtraBold', 88)
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    w = int(tmp.textlength(text, font=f) + 30)
    img = Image.new("RGBA", (w, 150), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.text((10, 16), text, font=f, fill=INK + (255,))
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img

def end_sprite():
    w, h = 1960, 980
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f1 = B.F('Black', 250)
    t1, t2 = "BlazeZone", "X"
    tw = d.textlength(t1, font=f1) + d.textlength(t2, font=f1)
    x = (w - tw) / 2
    d.text((x, 0), t1, font=f1, fill=INK + (255,))
    d.text((x + d.textlength(t1, font=f1), 0), t2, font=f1, fill=VOLT + (255,))
    B.ctext(d, w / 2, 330, "Your game.", B.F('ExtraBold', 150), INK + (255,))
    B.ctext(d, w / 2, 500, "Your glory.", B.F('ExtraBold', 150), VOLT + (255,))
    url = "blazezonex.vercel.app"; fu = B.F('Medium', 66)
    uw = d.textlength(url, font=fu) + 150
    B.rr(d, [(w - uw) / 2, 736, (w + uw) / 2, 736 + 124], 62, fill=(10, 14, 24, 240), outline=VOLT + (255,), width=4)
    B.ctext(d, w / 2, 762, url, fu, INK + (255,))
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img

def make_laptop():
    cards = get_cards()
    W, H = 1780, 1340
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    sx, sy, sw, sh = 190, 50, 1400, 890
    B.rr(d, [sx, sy, sx + sw, sy + sh], 38, fill=(8, 10, 16, 255), outline=(86, 98, 124, 255), width=4)
    scr = cards["home"].resize((sw - 36, sh - 36), Image.LANCZOS)
    img.paste(scr, (sx + 18, sy + 18), rounded_mask(sw - 36, sh - 36, 26))
    d = ImageDraw.Draw(img)
    d.ellipse([sx + sw / 2 - 9, sy + 8, sx + sw / 2 + 9, sy + 26], fill=(30, 40, 58, 255))
    sheen = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(sheen).polygon([(sx + 180, sy), (sx + 560, sy), (sx + 240, sy + sh), (sx - 60, sy + sh)], fill=(255, 255, 255, 20))
    img.alpha_composite(sheen.filter(ImageFilter.GaussianBlur(24)))
    d = ImageDraw.Draw(img)
    d.polygon([(sx + 60, sy + sh + 6), (sx + sw - 60, sy + sh + 6), (sx + sw + 130, sy + sh + 150), (sx - 130, sy + sh + 150)],
              fill=(17, 20, 29, 255), outline=(86, 98, 124, 255))
    # keyboard hint lines
    for r in range(3):
        yy = sy + sh + 42 + r * 30
        span = int(900 - r * 120)
        d.rounded_rectangle([sx + sw / 2 - span / 2, yy, sx + sw / 2 + span / 2, yy + 16], 8, fill=(34, 42, 60, 255))
    d.rounded_rectangle([sx + sw / 2 - 260, sy + sh + 108, sx + sw / 2 + 260, sy + sh + 126], 9, fill=(44, 54, 78, 255))
    return img

SPR = {}
def sprites():
    if SPR: return SPR
    SPR["word"] = wordmark_sprite()
    SPR["end"] = end_sprite()
    SPR["laptop"] = make_laptop()
    SPR["pulls"] = side_text_sprite("Pulls you")
    SPR["rightin"] = side_text_sprite("right in.")
    return SPR

# ---------------- scene pieces ----------------
def scene_dive(t):
    frame = Image.new("RGB", (RW, RH), (2, 3, 6))
    u = clamp01(t / 2.4)
    R = lerp(520, 2500, ease_in(u))
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    draw_vortex(od, t, CX + 30 * math.sin(t * 0.8), CY - 40, R, 1.0, 1.0 + u * 1.5)
    for sx, sy, sr, sa in STARS:
        od.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(220, 235, 255, sa))
    draw_embers(od, t, 0.75)
    frame.paste(ov, (0, 0), ov)
    return frame.filter(ImageFilter.GaussianBlur(1.1))

def scene_logo(t):
    frame = Image.new("RGB", (RW, RH), (2, 3, 6)).convert("RGBA")
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    draw_embers(ImageDraw.Draw(ov), t, 0.5)
    frame.paste(ov, (0, 0), ov); del ov
    sp = sprites()
    wm = sp["word"]
    p = ramp(t, 2.55, 3.15)
    fl = 0.8 + 0.2 * math.sin(t * 31.0) * math.exp(-max(0.0, t - 2.4) * 3.0)
    if p > 0.005:
        sc = 0.34 + 0.66 * ease_out(p)
        part = wm.resize((max(16, int(wm.width * sc)), max(16, int(wm.height * sc))), Image.BICUBIC)
        if p < 0.999: part = part.filter(ImageFilter.GaussianBlur((1 - p) * 14))
        part.putalpha(part.split()[3].point(lambda v: int(v * fl)))
        frame.paste(part, (CX - part.width // 2, CY - part.height // 2), part)
    fade_black(frame, ramp(t, 3.15, 3.45))
    return frame.convert("RGB")

PROMPT_TEXT = "Give India its own arena."
def scene_prompt(t):
    frame = Image.new("RGB", (RW, RH), (2, 3, 6)).convert("RGBA")
    # big arena arc behind
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    Rr = 1180
    od.ellipse([CX - Rr, 1960 - Rr, CX + Rr, 1960 + Rr], outline=VOLT + (150,), width=6)
    od.ellipse([CX - Rr, 1960 - Rr, CX + Rr, 1960 + Rr], outline=VOLT + (38,), width=26)
    for k in range(2):
        a = math.radians((t * 55 + k * 180) % 360)
        x, y = CX + Rr * math.cos(a), 1960 + Rr * math.sin(a)
        od.ellipse([x - 13, y - 13, x + 13, y + 13], fill=VOLT + (230,))
    draw_embers(od, t, 0.6)
    frame.paste(ov, (0, 0), ov); del ov
    # prompt box (entrance scale, exit shrink into vortex)
    ein = ramp(t, 3.45, 3.85)
    eout = ramp(t, 5.55, 6.05)
    sc = (0.82 + 0.18 * ease_out(ein)) * (1 - 0.72 * eout)
    al = min(ein, 1 - eout * 0.9)
    if sc > 0.05 and al > 0.01:
        bw, bh = int(1720 * sc), int(320 * sc)
        x0, y0 = CX - bw // 2, 1880 - bh // 2
        d = ImageDraw.Draw(frame)
        box = [(x0, y0, x0 + bw, y0 + bh)]
        d.rounded_rectangle(box[0], radius=bh // 3, fill=(13, 16, 24, int(245 * al)), outline=VOLT + (int(160 * al),), width=max(2, int(4 * sc)))
        fs = max(18, int(64 * sc))
        f = B.F('Medium', fs)
        d.text((x0 + int(48 * sc), y0 + int(44 * sc)), "+", font=B.F('Regular', max(18, int(72 * sc))), fill=INK + (int(235 * al),))
        p = clamp01((t - 3.95) / 1.45)
        txt = PROMPT_TEXT[:int(round(p * len(PROMPT_TEXT)))]
        tx = x0 + int(150 * sc); ty = y0 + int(52 * sc)
        d.text((tx, ty), txt, font=f, fill=INK + (int(250 * al),))
        tw = d.textlength(txt, font=f) if txt else 0
        if (t * 1.7) % 1.0 < 0.62 and t < 5.55:
            d.rectangle([tx + tw + 10, ty + 4, tx + tw + 10 + max(3, int(7 * sc)), ty + fs + 8], fill=VOLT + (int(240 * al),))
        # dropdown pill
        pill = "Arena  ·  Custom"
        fp = B.F('SemiBold', max(16, int(36 * sc)))
        pw = int(d.textlength(pill, font=fp) + 64 * sc)
        px1, py1 = x0 + bw - int(40 * sc) - pw, y0 + bh - int(84 * sc)
        d.rounded_rectangle([px1, py1, px1 + pw, py1 + int(56 * sc)], radius=int(28 * sc), fill=(24, 30, 46, int(240 * al)))
        B.ctext(d, px1 + pw / 2 - int(10 * sc), py1 + int(12 * sc), pill, fp, (198, 208, 230, int(240 * al)))
        _tri = int(9 * sc)
        _tx = px1 + pw - int(30 * sc)
        d.polygon([(_tx, py1 + int(22 * sc)), (_tx + 2 * _tri, py1 + int(22 * sc)), (_tx + _tri, py1 + int(22 * sc) + int(13 * sc))],
                  fill=(198, 208, 230, int(240 * al)))
    fade_black(frame, (1 - ramp(t, 0.0, 0.4)) * 0.0 + (1 - ramp(t, 3.45, 3.8)) * 0.55 if t < 3.8 else 0.0)
    if t > 5.8: fade_black(frame, ramp(t, 5.8, 6.1) * 0.85)
    return frame.convert("RGB")

FLIGHTS = [  # key, t0, dur, orbit_dir, start_angle_deg
    ("tournaments", 6.0, 2.6, -1, 150),
    ("rankings",    6.7, 2.6, +1, 15),
    ("squads",      7.4, 2.6, -1, 285),
    ("community",   8.1, 2.6, +1, 205),
    ("hosts",       8.8, 2.4, -1, 70),
]
def scene_tunnel(t):
    cards = get_cards()
    frame = Image.new("RGB", (RW, RH), (2, 3, 6)).convert("RGBA")
    # centre vortex feeding the tunnel
    va = ramp(t, 5.9, 6.5) * (1 - ramp(t, 9.6, 10.4))
    if va > 0.01:
        ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
        draw_vortex(ImageDraw.Draw(ov), t, CX, 1960, 470, va * 0.95, 1.7)
        frame.paste(ov, (0, 0), ov); del ov
    # wormhole rings rushing past (speed tunnel)
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    _va = ramp(t, 5.9, 6.5) * (1 - ramp(t, 9.7, 10.3))
    for k in range(6):
        p = (t * 0.42 + k / 6.0) % 1.0
        r = 170 + p * 1550
        a = int(95 * (1 - p) * _va)
        if a > 5:
            od.ellipse([CX - r, 1960 - r * 0.62, CX + r, 1960 + r * 0.62], outline=VOLT + (a,), width=3)
    frame.paste(ov, (0, 0), ov); del ov
    items = []
    for key, t0, dur, direction, a0 in FLIGHTS:
        u = (t - t0) / dur
        if 0 <= u <= 1:
            ang = math.radians(a0 + direction * u * 300)
            rad = ease_out(u) * 1520
            w_px = lerp(250, 1650, u ** 1.45)
            rot = lerp(-150, 150, u) * direction * -1 + direction * 12
            blur = 7.0 * math.sin(math.pi * clamp01(u)) if 0.15 < u < 0.85 else 0.0
            alpha = min(ramp(u, 0.0, 0.10), 1 - ramp(u, 0.80, 1.0))
            x = CX + math.cos(ang) * rad * 1.02
            y = 1960 + math.sin(ang) * rad * 0.66
            items.append((u, key, x, y, w_px, rot, alpha, blur))
    items.sort(key=lambda z: z[0])
    for _, key, x, y, w_px, rot, alpha, blur in items:
        paste_card(frame, cards[key], x, y, w_px, rot, alpha, blur * 0.7)
    # hero Home card snap at centre
    hu = interp_keys(t, [(7.4, (220, -26, -60, -40, 0.0)), (8.05, (1150, -8, 0, -10, 1.0)),
                         (8.5, (1850, -2, 0, 0, 1.0)), (8.8, (1980, 0, 0, 8, 1.0)),
                         (9.25, (2950, 7, 160, 60, 0.0))])
    hw, hrot, hx, hy, hal = hu
    if hal > 0.01:
        blur = 3.0 * (1 - ramp(t, 8.3, 8.55)) if t < 8.55 else 0.0
        paste_card(frame, cards["home"], CX + hx, 1920 + hy, hw, hrot, hal, blur)
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    draw_embers(ImageDraw.Draw(ov), t, 0.8)
    frame.paste(ov, (0, 0), ov)
    return frame.convert("RGB")

def scene_gallery(t):
    cards = get_cards()
    frame = Image.new("RGB", (RW, RH), (2, 4, 8)).convert("RGBA")
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    # faint arena glow ring backdrop
    od.ellipse([CX - 1300, 1960 - 1300, CX + 1300, 1960 + 1300], outline=VOLT + (46,), width=5)
    draw_embers(od, t, 0.7)
    frame.paste(ov, (0, 0), ov); del ov
    pan = ease_inout(clamp01((t - 10.05) / 1.45))
    gx = lerp(760, -1180, pan)
    shrink = ramp(t, 11.55, 12.05)
    keys = ["tournaments", "squads", "rankings"]
    rots = [-3, 1.5, -2]
    for i, key in enumerate(keys):
        cx = gx + i * 1460
        cy = 1920 + 26 * math.sin(t * 1.4 + i * 2.1)
        sc = 1 - 0.88 * shrink
        # converge toward centre as they shrink into the vortex
        cx = lerp(cx, CX, shrink * 0.85)
        cy = lerp(cy, 1960, shrink * 0.85)
        paste_card(frame, cards[key], cx, cy, 1360 * sc, rots[i] + shrink * 130, 1 - shrink * 0.4)
    if shrink > 0.02:
        ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
        draw_vortex(ImageDraw.Draw(ov), t, CX, 1960, 430 * (0.3 + shrink * 0.9), shrink * 0.9, 1.8)
        frame.paste(ov, (0, 0), ov)
    return frame.convert("RGB")

def scene_laptop(t):
    sp = sprites()
    frame = Image.new("RGB", (RW, RH), (2, 3, 6)).convert("RGBA")
    va = ramp(t, 12.0, 12.7) * (1 - ramp(t, 13.8, 14.5))
    if va > 0.01:
        ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
        draw_vortex(ImageDraw.Draw(ov), t, CX, 1980, 640, va * 0.42, 0.8)
        frame.paste(ov, (0, 0), ov); del ov
    ein = ramp(t, 12.1, 13.0)
    eout = ramp(t, 13.85, 14.4)
    if ein > 0.01 and eout < 0.99:
        sc = (0.30 + 0.70 * ease_out(ein)) * (1 - 0.35 * eout)
        rot = lerp(-13, -3, ease_out(ein)) + 3.2 * math.sin(max(0.0, t - 13.0) * 1.1) * ramp(t, 13.0, 13.8)
        squeeze = 1 - 0.20 * max(0.0, math.sin((t - 13.0) * 1.1 + 0.6)) * ramp(t, 13.0, 13.9)
        lap = sp["laptop"]
        lw = int(1780 * sc * squeeze * 0.86)
        lh = int(lap.height * (lw / squeeze) / lap.width * squeeze) if squeeze > 0 else int(lap.height * sc)
        lh = int(1340 * sc * 0.86)
        im = lap.resize((max(16, lw), max(16, lh)), Image.BICUBIC)
        if abs(rot) > 0.05: im = im.rotate(rot, resample=Image.BICUBIC, expand=True)
        alpha = min(ein * 1.6, 1.0) * (1 - eout)
        if alpha < 0.999: im.putalpha(im.split()[3].point(lambda v: int(v * clamp01(alpha))))
        bob = 14 * math.sin(t * 1.5)
        # floor glow + reflection hint
        ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
        od = ImageDraw.Draw(ov)
        od.ellipse([CX - 620, 2490, CX + 620, 2610], fill=VOLT + (42,))
        _ovb = ov.filter(ImageFilter.GaussianBlur(40))
        frame.paste(_ovb, (0, 0), _ovb)
        frame.paste(im, (int(CX - im.width / 2), int(2060 - im.height / 2 + bob)), im)
    # kinetic side text
    for key, side, t0 in (("pulls", -1, 12.9), ("rightin", +1, 13.15)):
        f = ramp(t, t0, t0 + 0.45) * (1 - ramp(t, 13.95, 14.4))
        if f > 0.01:
            s = sp[key].copy()
            if f < 0.999:
                s = s.filter(ImageFilter.GaussianBlur((1 - f) * 10))
                s.putalpha(s.split()[3].point(lambda v: int(v * f)))
            if side < 0: x = 84 + int(60 * (1 - f))
            else: x = RW - 84 - s.width - int(60 * (1 - f))
            frame.paste(s, (x, 1980 - s.height // 2), s)
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    draw_embers(ImageDraw.Draw(ov), t, 0.7)
    frame.paste(ov, (0, 0), ov)
    return frame.convert("RGB")

def scene_end(t):
    frame = Image.new("RGB", (RW, RH), (2, 3, 6)).convert("RGBA")
    # eclipse arc rising from the bottom
    rise = ramp(t, 14.15, 15.0)
    cy_arc = lerp(5650, 5220, ease_out(rise))
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    for wd, al, rr in ((120, 26, 3450), (44, 60, 3450), (16, 230, 3450)):
        od.ellipse([CX - rr, cy_arc - rr, CX + rr, cy_arc + rr], outline=VOLT + (int(al * (0.3 + 0.7 * rise)),), width=wd)
    draw_embers(od, t, 0.8)
    frame.paste(ov, (0, 0), ov); del ov
    sp = sprites()
    f = ramp(t, 14.35, 15.15)
    if f > 0.01:
        e = sp["end"].copy()
        if f < 0.999:
            e = e.filter(ImageFilter.GaussianBlur((1 - f) * 16))
            e.putalpha(e.split()[3].point(lambda v: int(v * f)))
        frame.paste(e, ((RW - e.width) // 2, 1080 + int(50 * (1 - f))), e)
    fade_black(frame, ramp(t, 15.55, 16.0))
    return frame.convert("RGB")

def render(t):
    if t < 2.4: return scene_dive(t)
    if t < 3.5: return scene_logo(t)
    if t < 6.1: return scene_prompt(t)
    if t < 10.0: return scene_tunnel(t)
    if t < 12.1: return scene_gallery(t)
    if t < 14.2: return scene_laptop(t)
    return scene_end(t)

# ---------------- audio ----------------
def smooth_noise(n, win=65, seed=5):
    x = np.random.default_rng(seed).standard_normal(n).astype(np.float32)
    y = np.convolve(x, np.ones(win, dtype=np.float32) / win, mode="same")
    return y / (np.max(np.abs(y)) + 1e-9)

def add_tone(arr, t, f0, f1, gain, dur):
    n = int(dur * SR); s0 = int(t * SR)
    if s0 >= len(arr): return
    n = min(n, len(arr) - s0)
    tt = np.arange(n) / SR
    f = f0 * (f1 / f0) ** (tt / dur)
    ph = np.cumsum(f) / SR * 2 * math.pi
    s = (np.sin(ph) * np.exp(-tt * 3.0) * gain).astype(np.float32)
    arr[s0:s0 + n, 0] += s; arr[s0:s0 + n, 1] += s

def add_noise(arr, t, dur, gain, win=97, env_pow=1.0, seed=9):
    n = int(dur * SR); s0 = int(t * SR)
    if s0 >= len(arr): return
    n = min(n, len(arr) - s0)
    env = np.linspace(0, 1, n) ** env_pow if env_pow > 0 else np.ones(n)
    s = (smooth_noise(n, win, seed) * env * gain).astype(np.float32)
    arr[s0:s0 + n, 0] += s; arr[s0:s0 + n, 1] += s * 0.92

def add_hit(arr, t, gain=0.5):
    add_tone(arr, t, 78, 38, gain, 1.1)
    add_noise(arr, t, 0.5, gain * 0.35, 41, -1, seed=int(t * 10) + 3)

def build_audio():
    n = int(TOTAL * SR)
    music = B.synth_music(TOTAL)[:n] * np.float32(0.5)
    # dive: sub sweep down + rising drone noise
    add_tone(music, 0.1, 150, 42, 0.34, 2.3)
    add_noise(music, 0.1, 2.3, 0.16, 129, 2.0, seed=21)
    add_hit(music, 2.35, 0.55)          # logo ignite
    add_hit(music, 3.9, 0.3)            # prompt appears
    for i in range(len(PROMPT_TEXT)):   # typing ticks
        add_noise(music, 3.98 + i * (1.42 / len(PROMPT_TEXT)), 0.045, 0.055, 7, -1, seed=100 + i)
    add_hit(music, 5.45, 0.32)          # prompt complete
    add_noise(music, 5.6, 2.9, 0.13, 161, 2.0, seed=33)   # tunnel riser
    for wt in (6.0, 6.7, 7.4, 8.1, 8.8): # card whooshes
        add_noise(music, wt, 0.55, 0.10, 129, 1.0, seed=int(wt * 10))
    add_hit(music, 8.5, 0.6)            # hero card snap
    add_noise(music, 9.9, 1.6, 0.07, 161, 1.0, seed=44)   # gallery glide
    add_noise(music, 11.45, 0.65, 0.14, 129, -1, seed=55)  # suck-back (decay env)
    add_hit(music, 12.75, 0.42)         # laptop pop
    add_hit(music, 13.3, 0.3)           # side text pop
    add_hit(music, 14.4, 0.65)          # finale
    add_tone(music, 14.4, 660, 660, 0.05, 1.4)
    add_tone(music, 14.4, 990, 990, 0.035, 1.2)
    peak = np.max(np.abs(music)) or 1.0
    music *= np.float32(0.86 / peak)
    fi = int(0.3 * SR); music[:fi] *= np.linspace(0.3, 1.0, fi, dtype=np.float32)[:, None]
    fo = int(0.7 * SR); music[-fo:] *= np.linspace(1.0, 0.15, fo, dtype=np.float32)[:, None]
    mix = os.path.join(WORK, "mix.wav")
    pcm = (np.clip(music, -1, 1) * 32767).astype(np.int16)
    with wave.open(mix, "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(SR); wf.writeframes(pcm.tobytes())
    r1 = subprocess.run([FF, "-i", mix, "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True)
    measured = None
    j = r1.stderr[r1.stderr.rfind("{"):] if "{" in r1.stderr else ""
    try: measured = json.loads(j[:j.rfind("}") + 1])
    except Exception: pass
    if measured and "input_i" in measured:
        af2 = ("loudnorm=I=-14:TP=-1.5:LRA=11:" + f"measured_I={measured['input_i']}:measured_TP={measured['input_tp']}:"
               f"measured_LRA={measured['input_lra']}:measured_thresh={measured['input_thresh']}:"
               f"offset={measured['target_offset']}:linear=true")
        print(f"loudnorm pass1: I={measured['input_i']} TP={measured['input_tp']} LRA={measured['input_lra']}", flush=True)
    else:
        af2 = "loudnorm=I=-14:TP=-1.5:LRA=11"; print("loudnorm single-pass fallback", flush=True)
    mastered = os.path.join(WORK, "mastered.wav")
    r = subprocess.run([FF, "-y", "-i", mix, "-af", af2, "-ar", str(SR), mastered], capture_output=True, text=True)
    if r.returncode != 0: print(r.stderr[-2500:]); sys.exit(1)
    return mastered

# ---------------- build ----------------
def build(test=False):
    get_cards()  # also saves card PNGs for reuse/QA
    if test:
        times = [0.8, 1.8, 2.8, 3.6, 4.7, 5.7, 6.9, 8.55, 9.8, 10.9, 12.7, 13.6, 15.2]
        tw, th = 360, 640
        rows = (len(times) + 2) // 3
        sheet = Image.new("RGB", (tw * 3, th * rows), (20, 20, 20))
        for i, t in enumerate(times):
            fr = render(t)
            fr.save(os.path.join(WORK, f"test{i+1:02d}.png"))
            sheet.paste(fr.resize((tw, th)), ((i % 3) * tw, (i // 3) * th))
            print(f"test frame t={t} done", flush=True)
        sheet.save(os.path.join(WEB, "contact-sheet-web-reel.png"))
        print("test sheet saved", flush=True)
        return
    mastered = build_audio()
    vonly = os.path.join(WORK, "video_only.mp4")
    enc_log = open(os.path.join(WORK, "encode.log"), "w")
    cmd = [FF, "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{RW}x{RH}", "-r", str(FPS), "-i", "-",
           "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "16",
           "-maxrate", "7000k", "-bufsize", "14000k", "-pix_fmt", "yuv420p", vonly]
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
                        "-metadata", "title=BlazeZoneX - Full Website Reel (Ultra 4K)",
                        "-movflags", "+faststart", OUT], capture_output=True, text=True)
    if r.returncode != 0: print(r.stderr[-3000:]); sys.exit(1)
    subprocess.run([FF, "-y", "-v", "error", "-ss", "8.55", "-i", OUT, "-frames:v", "1",
                    os.path.join(WEB, "poster-web-reel.png")], capture_output=True)
    print("FINAL", OUT, f"{os.path.getsize(OUT)/1e6:.1f} MB", flush=True)

if __name__ == "__main__":
    build(test=("test" in sys.argv))
