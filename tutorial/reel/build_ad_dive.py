#!/usr/bin/env python3
"""BlazeZoneX — 'Into The Arena' : crazy high-energy luxury Instagram ad (Ultra 4K portrait).

NOT a copy of any reference. One continuous golden light trail (the "glory
trail") travels through the whole film — igniting, drawing an S-curve,
diving through a bloom flare into the Tournaments card, streaking to a
phone Match-Access unlock, weaving a SquadLink formation, gliding over
the leaderboard, spiralling around the phone finale and settling into
the wordmark. Every transition is a soft easeInOut bloom morph ON the
same moving light (no hard cuts, no glitch, no shake) — butter-smooth
agency motion. Real BlazeZoneX page cards (build_web_reel.get_cards),
real site artworks (art/), host cutouts (public/host-*.png).

2160x3840 @30, exactly 50.0s. On & On segment 0.00->50.00 (drop at reel
12.0, major morphs land on/near beats), loudnorm -11 LUFS as house spec.

  python3 build_ad_glory_trail.py test   # proof sheet
  python3 build_ad_glory_trail.py        # full render
Output: ../blazezonex-into-the-arena-ad-50s-4k.mp4
"""
import os, sys, math, re, subprocess
sys.path.insert(0, os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ultra")))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_ultra as B
import build_web_reel as W
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageChops
import numpy as np

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(BASE))
WORK = os.path.join(BASE, "glory-trail", "work")
os.makedirs(WORK, exist_ok=True)
RW, RH, FPS = 2160, 3840, 30
TOTAL = 50.0
SEG_START = 0.00  # On & On (Slowed): intro lift hits song 12.00s = reel 12.0s
OUT = os.path.join(os.path.dirname(BASE), "blazezonex-into-the-arena-ad-50s-4k.mp4")
FF = B.FF
SR = B.SR
CX, CY = RW // 2, RH // 2

GOLD = (255, 176, 66); GOLD_HI = (255, 228, 168); AMBER = (255, 140, 32)
INK = B.INK; MUTED = B.MUTED; DIM = B.DIM; VOLT = B.VOLT; CYAN = B.CYAN
SONG_FILE = os.path.join(os.path.dirname(BASE), "Cartoon On & On (Slowed + Reverb) - rtxslowed.mp3")  # user-uploaded song, brought in from main


def clamp01(x): return max(0.0, min(1.0, x))
def ramp(t, a, b): return clamp01((t - a) / (b - a)) if b > a else (1.0 if t >= b else 0.0)
def lerp(a, b, t): return a + (b - a) * t
def ease_out(t):
    t = clamp01(t); return 1 - (1 - t) ** 3
def ease_inout(t):
    t = clamp01(t)
    return 16 * t ** 5 if t < 0.5 else 1 - ((-2 * t + 2) ** 5) / 2
def ease_in(t):
    t = clamp01(t); return t ** 3
def ease_out_back(t, s=1.15):
    t = clamp01(t); c3 = s + 1.0
    return 1 + c3 * (t - 1) ** 3 + s * (t - 1) ** 2
def smooth(u):
    u = clamp01(u); return u * u * (3 - 2 * u)


# ------------------------------------------------------------------ orb path
# (time, x_frac, y_frac, radius_px) — one continuous journey, smoothstep interp
WAYPOINTS = [
    (0.0, 0.50, 0.68, 0), (1.0, 0.53, 0.61, 26), (2.6, 0.81, 0.47, 30),
    (4.2, 0.28, 0.35, 30), (5.6, 0.50, 0.44, 34), (7.6, 0.50, 0.44, 38),
    (9.2, 0.63, 0.40, 44), (11.9, 0.50, 0.48, 95), (13.6, 0.73, 0.33, 40),
    (16.2, 0.28, 0.30, 40), (18.9, 0.50, 0.52, 88), (21.2, 0.69, 0.63, 42),
    (23.9, 0.50, 0.50, 84), (27.0, 0.50, 0.42, 38), (30.5, 0.50, 0.44, 40),
    (31.9, 0.50, 0.46, 88), (34.6, 0.75, 0.35, 40), (37.2, 0.50, 0.39, 44),
    (39.9, 0.50, 0.48, 88), (42.2, 0.36, 0.35, 42), (44.2, 0.64, 0.33, 42),
    (45.9, 0.50, 0.43, 80), (47.4, 0.50, 0.46, 26), (50.0, 0.50, 0.46, 0),
]
def orb_pos(t):
    if t <= WAYPOINTS[0][0]:
        _, x, y, r = WAYPOINTS[0]; return x * RW, y * RH, r
    for i in range(len(WAYPOINTS) - 1):
        t0, x0, y0, r0 = WAYPOINTS[i]; t1, x1, y1, r1 = WAYPOINTS[i + 1]
        if t0 <= t <= t1:
            u = smooth((t - t0) / max(1e-6, t1 - t0))
            r = lerp(r0, r1, u) * (1 + 0.07 * math.sin(t * 2.3))
            return lerp(x0, x1, u) * RW, lerp(y0, y1, u) * RH, max(0.0, r)
    _, x, y, r = WAYPOINTS[-1]; return x * RW, y * RH, r


# ------------------------------------------------------------------- helpers
_BG = {}
def cover_bg(name, darken=0.55, cy_frac=0.5):
    key = (name, darken, cy_frac)
    if key in _BG: return _BG[key]
    im = Image.open(os.path.join(ROOT, "art", name)).convert("RGB")
    tw, th = RW, RH
    ar_t = tw / th; iw, ih = im.size; ar = iw / ih
    if ar > ar_t:
        nw = int(ih * ar_t); x0 = (iw - nw) // 2; im = im.crop((x0, 0, x0 + nw, ih))
    else:
        nh = int(iw / ar_t); y0 = int((ih - nh) * cy_frac); im = im.crop((0, y0, iw, y0 + nh))
    im = im.resize((tw, th), Image.LANCZOS)
    im = ImageEnhance.Brightness(im).enhance(darken)
    im = im.filter(ImageFilter.GaussianBlur(1.1))
    _BG[key] = im
    return im


def push_bg(base, t, t0, t1, z0=1.0, z1=1.14, cx=0.5, cy=0.5):
    u = ease_inout(clamp01((t - t0) / max(1e-6, t1 - t0)))
    z = lerp(z0, z1, u)
    cw, ch = int(RW / z), int(RH / z)
    x0 = int(min(max(0, RW * cx - cw / 2), RW - cw)); y0 = int(min(max(0, RH * cy - ch / 2), RH - ch))
    return base.crop((x0, y0, x0 + cw, y0 + ch)).resize((RW, RH), Image.LANCZOS)


def _radial_sprite(size=512, inner=(255, 246, 220), mid=(255, 176, 66)):
    yy, xx = np.mgrid[0:size, 0:size]
    d = np.sqrt((xx - size / 2) ** 2 + (yy - size / 2) ** 2) / (size / 2)
    a = np.clip(1 - d, 0, 1) ** 2.2
    arr = np.zeros((size, size, 4), dtype=np.uint8)
    for c in range(3):
        chan = mid[c] * (1 - a) + inner[c] * a
        arr[:, :, c] = chan.astype(np.uint8)
    arr[:, :, 3] = (a * 255).astype(np.uint8)
    return Image.fromarray(arr, "RGBA")
FLARE = _radial_sprite()
_VIG = None
def vignette():
    global _VIG
    if _VIG is None:
        sw, sh = 360, 640
        yy, xx = np.mgrid[0:sh, 0:sw]
        dx = (xx - sw / 2) / (sw * 0.72); dy = (yy - sh / 2) / (sh * 0.72)
        d = np.sqrt(dx * dx + dy * dy)
        v = np.clip(1.06 - 0.5 * d * d, 0.42, 1.0)
        _VIG = Image.fromarray((v * 255).astype(np.uint8), "L").resize((RW, RH), Image.BICUBIC).convert("RGB")
    return _VIG


_TILES = {}
def text_tile(text, weight, size, color, tracking=0):
    key = (text, weight, size, color, tracking)
    if key in _TILES: return _TILES[key]
    f = B.F(weight, size)
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    w = int(sum(tmp.textlength(c, font=f) + tracking for c in text) - tracking) if text else 10
    h = int(size * 1.5)
    img = Image.new("RGBA", (w + 24, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    x = 12
    for c in text:
        d.text((x, h // 2), c, font=f, fill=color + (255,), anchor="lm")
        x += d.textlength(c, font=f) + tracking
    bbox = img.getbbox()
    tile = img.crop(bbox) if bbox else img
    _TILES[key] = tile
    return tile


def paste_tile(frame, tile, cx, y_top, alpha=1.0, scale=1.0, blur=0.0):
    if alpha <= 0.01 or scale <= 0.01: return
    t = tile
    if scale != 1.0:
        t = t.resize((max(4, int(t.width * scale)), max(4, int(t.height * scale))), Image.LANCZOS)
    if blur > 0.4: t = t.filter(ImageFilter.GaussianBlur(blur))
    if alpha < 0.999:
        t = t.copy(); t.putalpha(t.split()[3].point(lambda v: int(v * alpha)))
    frame.paste(t, (int(cx - t.width / 2), int(y_top)), t)


def caption(frame, t, t0, eyebrow, headline, sub, y_frac=0.795, head_size=118):
    """Luxury stacked caption: tracked eyebrow, headline, growing gold rule, sub."""
    d = ImageDraw.Draw(frame, "RGBA")
    y = RH * y_frac
    p = ramp(t, t0, t0 + 0.8)
    if p <= 0.01: return frame
    rise = (1 - ease_out(p)) * 34
    if eyebrow:
        tile = text_tile(eyebrow.upper(), 'SemiBold', 46, GOLD, tracking=16)
        paste_tile(frame, tile, CX, y + rise, alpha=ease_out(p))
        y += 96
    p2 = ramp(t, t0 + 0.14, t0 + 0.95)
    if p2 > 0.01:
        r2 = (1 - ease_out(p2)) * 40
        lines = headline.split("\n")
        for li, ln in enumerate(lines):
            tile = text_tile(ln, 'ExtraBold', head_size, INK)
            sc = min(1.0, (RW * 0.88) / tile.width)
            paste_tile(frame, tile, CX, y + r2 + li * int(head_size * 1.28), alpha=ease_out(p2), scale=sc)
        y += len(lines) * int(head_size * 1.28) + 6
    p3 = ramp(t, t0 + 0.45, t0 + 1.35)
    if p3 > 0.01:
        rw_ = int(RW * 0.30 * ease_out(p3))
        d.rectangle([CX - rw_ // 2, y, CX + rw_ // 2, y + 5], fill=GOLD + (int(235 * ease_out(p3)),))
        y += 44
    p4 = ramp(t, t0 + 0.6, t0 + 1.5)
    if sub and p4 > 0.01:
        tile = text_tile(sub.upper(), 'Medium', 42, MUTED, tracking=13)
        sc = min(1.0, (RW * 0.88) / tile.width)
        paste_tile(frame, tile, CX, y + (1 - ease_out(p4)) * 26, alpha=ease_out(p4), scale=sc)
    return frame


def dust(d, t, n=46, alpha_g=1.0):
    for i in range(n):
        seed = i * 37.7
        x = (seed * 91.7 + t * (6 + (i % 5) * 3)) % RW
        y = (seed * 57.3 - t * (4 + (i % 4) * 2)) % RH
        r = 1.6 + (i % 4)
        a = int((40 + 45 * math.sin(t * 0.7 + seed)) * alpha_g)
        if a > 8: d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 220, 160, max(0, min(120, a))))


def trail_and_flare(frame, t):
    """Golden ribbon trail (quarter-res glow composite) + orb head + bloom morph flare."""
    # ribbon: past positions
    qs = 0.25
    small = Image.new("RGBA", (int(RW * qs), int(RH * qs)), (0, 0, 0, 0))
    sd = ImageDraw.Draw(small)
    ox, oy, orad = orb_pos(t)
    pts = []
    for k in range(34):
        tt = t - k * 0.035
        if tt < 0: break
        x, y, r = orb_pos(tt)
        pts.append((x * qs, y * qs, max(1.0, r * qs * 0.62 * (1 - k / 40.0))))
    for i in range(len(pts) - 1):
        (x0, y0, r0), (x1, y1, r1) = pts[i], pts[i + 1]
        wdt = max(1, int((r0 + r1) * 1.35))
        sd.line([x0, y0, x1, y1], fill=GOLD + (190,), width=wdt)
    if len(pts) > 1:
        big = small.resize((RW, RH), Image.BICUBIC)
        glow = big.filter(ImageFilter.GaussianBlur(18))
        frame.paste(glow, (0, 0), glow)
        frame.paste(big, (0, 0), big)
    # orb head glow
    if orad > 2:
        dia = int(orad * 5)
        sp = FLARE.resize((dia, dia), Image.LANCZOS)
        frame.paste(sp, (int(ox - dia / 2), int(oy - dia / 2)), sp)
    return frame


MORPH_FLARE = [(11.3, 12.7), (18.6, 19.9), (23.6, 24.9), (31.6, 32.9), (39.6, 40.9), (45.6, 46.6)]
def flare_overlay(frame, t):
    for a, b in MORPH_FLARE:
        if a <= t <= b:
            p = (t - a) / (b - a)
            amp = math.sin(math.pi * p)
            ox, oy = CX, int(RH * 0.46)
            dia = int(lerp(900, 3600, ease_out(p)))
            sp = FLARE.resize((dia, dia), Image.LANCZOS)
            sp.putalpha(sp.split()[3].point(lambda v: int(v * amp * 0.85)))
            frame.paste(sp, (int(ox - dia / 2), int(oy - dia / 2)), sp)
            return frame
    return frame


# ------------------------------------------------------------------ phone UI
def phone_screen_match(t):
    w, h = 1120, 2420
    img = Image.new("RGBA", (w, h), (10, 14, 24, 255))
    d = ImageDraw.Draw(img)
    # soft top glow
    glow = FLARE.resize((1400, 1400), Image.LANCZOS)
    glow.putalpha(glow.split()[3].point(lambda v: int(v * 0.20)))
    img.paste(glow, (-140, -700), glow); d = ImageDraw.Draw(img)
    tile = text_tile("BLAZEZONEX", 'ExtraBold', 44, INK, tracking=8)
    img.paste(tile, (56, 52), tile)
    d.ellipse([w - 110, 66, w - 78, 98], fill=VOLT + (255,))
    d.text((56, 176), "Match access", font=B.F('ExtraBold', 92), fill=INK + (255,))
    # access panel
    px0, py0, px1, py1 = 56, 380, w - 56, 1180
    d.rounded_rectangle([px0, py0, px1, py1], radius=44, fill=(17, 23, 40, 255), outline=(64, 80, 116, 255), width=3)
    d.text((px0 + 56, py0 + 54), "ROOM READY — FOR YOU", font=B.F('SemiBold', 44), fill=MUTED + (255,))
    # lock icon
    lx, ly = w // 2, py0 + 300
    unlock = ramp(t, 21.6, 22.3)
    d.rounded_rectangle([lx - 74, ly, lx + 74, ly + 118], radius=26, fill=None, outline=GOLD + (255,), width=12)
    d.arc([lx - 52, ly - 84, lx + 52, ly + 30], start=180, end=360, fill=GOLD + (255,), width=12)
    gapx = int(30 * unlock)
    d.line([lx - 52 + gapx, ly - 84, lx - 52 + gapx, ly - 10], fill=(17, 23, 40, 255), width=13)
    d.ellipse([lx - 13, ly + 44, lx + 13, ly + 70], fill=GOLD + (255,))
    # room id + password dots
    f_lab = B.F('SemiBold', 40); f_dot = B.F('Medium', 96)
    d.text((px0 + 56, py0 + 560), "ROOM ID", font=f_lab, fill=DIM + (255,))
    d.text((px0 + 56, py0 + 616), "••••  ••••  ••••", font=f_dot, fill=INK + (255,))
    d.text((px0 + 56, py0 + 760), "PASSWORD", font=f_lab, fill=DIM + (255,))
    d.text((px0 + 56, py0 + 816), "••••••••••", font=f_dot, fill=INK + (255,))
    # shimmer sweep 20.6 -> 22.4
    sp = ramp(t, 20.6, 22.4)
    if 0 < sp < 1:
        sx = lerp(px0, px1, ease_inout(sp))
        for k in range(-4, 5):
            a = int(70 * (1 - abs(k) / 4.5))
            if a > 4: d.rectangle([sx + k * 46 - 22, py0 + 8, sx + k * 46 + 22, py1 - 8], fill=GOLD + (a,))
    # unlock pill
    pp = ease_out_back(ramp(t, 22.2, 22.75))
    if pp > 0.02:
        pw_, ph_ = int(520 * pp), int(104 * pp)
        cxp, cyp = w // 2, py1 + 130
        d.rounded_rectangle([cxp - pw_ // 2, cyp - ph_ // 2, cxp + pw_ // 2, cyp + ph_ // 2], radius=ph_ // 2, fill=VOLT + (255,))
        if pp > 0.6:
            d.text((cxp, cyp - 34), "JOIN MATCH  →", font=B.F('ExtraBold', 52), fill=(9, 13, 18, 255), anchor="mm")
    note = "Only joined players can see this." if t < 22.2 else "Your slot is locked in."
    d.text((56, py1 + 240), note, font=B.F('Regular', 44), fill=MUTED + (255,))
    # upcoming rows (static elegance below)
    ry = py1 + 360
    for label, val in (("MODE", "SQUAD  •  BERMUDA"), ("STARTS IN", "12 MIN"), ("SLOTS LEFT", "07 / 48")):
        d.text((56, ry), label, font=B.F('SemiBold', 38), fill=DIM + (255,))
        d.text((w - 56, ry - 8), val, font=B.F('Bold', 48), fill=INK + (255,), anchor="ra")
        ry += 120
        d.line([56, ry - 34, w - 56, ry - 34], fill=(40, 54, 86, 255), width=3)
    tile = text_tile("YOUR GAME.  YOUR GLORY.", 'SemiBold', 40, GOLD, tracking=10)
    img.paste(tile, ((w - tile.width) // 2, ry + 120), tile)
    d.ellipse([w // 2 - 10, ry + 250, w // 2 + 10, ry + 270], fill=GOLD + (255,))
    return img


def phone_screen_home(t):
    w, h = 1120, 2420
    img = Image.new("RGBA", (w, h), (10, 14, 24, 255))
    d = ImageDraw.Draw(img)
    glow = FLARE.resize((1400, 1400), Image.LANCZOS)
    glow.putalpha(glow.split()[3].point(lambda v: int(v * 0.17)))
    img.paste(glow, (-140, -700), glow); d = ImageDraw.Draw(img)
    tile = text_tile("BLAZEZONEX", 'ExtraBold', 44, INK, tracking=8)
    img.paste(tile, (56, 52), tile)
    d.ellipse([w - 110, 66, w - 78, 98], fill=VOLT + (255,))
    d.text((56, 176), "Your arena awaits", font=B.F('ExtraBold', 84), fill=INK + (255,))
    cards = W.get_cards()
    home = cards["home"].resize((w - 112, int((w - 112) * cards["home"].height / cards["home"].width)), Image.LANCZOS)
    img.paste(home, (56, 340), home)
    ry = 340 + home.height + 90
    for label, val, col in (("MY TOURNAMENTS", "3 OPEN", VOLT), ("MY SQUAD", "4 ONLINE", CYAN), ("RANKINGS", "#07", GOLD)):
        d.rounded_rectangle([56, ry, w - 56, ry + 150], radius=34, fill=(17, 23, 40, 255), outline=(52, 68, 102, 255), width=3)
        d.text((104, ry + 38), label, font=B.F('Bold', 50), fill=INK + (255,))
        d.text((w - 104, ry + 38), val, font=B.F('ExtraBold', 50), fill=col + (255,), anchor="ra")
        ry += 196
    tile = text_tile("YOUR GAME.  YOUR GLORY.", 'SemiBold', 40, GOLD, tracking=10)
    img.paste(tile, ((w - tile.width) // 2, ry + 150), tile)
    d.ellipse([w // 2 - 10, ry + 290, w // 2 + 10, ry + 310], fill=GOLD + (255,))
    return img


def draw_phone(frame, screen, cx, cy, w_px, rot_deg, alpha=1.0, t=0.0):
    h_px = int(w_px * screen.height / screen.width)
    tile = Image.new("RGBA", (w_px + 90, h_px + 90), (0, 0, 0, 0))
    d = ImageDraw.Draw(tile)
    d.rounded_rectangle([45, 45, w_px + 45, h_px + 45], radius=110, fill=(7, 9, 15, 255), outline=(120, 132, 162, 255), width=6)
    try: d.rounded_rectangle([45, 45, w_px + 45, h_px + 45], radius=110, outline=(255, 255, 255, 60), width=2)
    except Exception: pass
    mask = W.rounded_mask(w_px - 36, h_px - 36, 82)
    scr = screen.resize((w_px - 36, h_px - 36), Image.LANCZOS)
    tile.paste(scr, (63, 63), mask)
    # side button
    d.rounded_rectangle([w_px + 82, int(h_px * 0.28), w_px + 102, int(h_px * 0.42)], radius=10, fill=(90, 100, 130, 255))
    if abs(rot_deg) > 0.05:
        tile = tile.rotate(rot_deg, resample=Image.BICUBIC, expand=True)
    if alpha < 0.999:
        tile.putalpha(tile.split()[3].point(lambda v: int(v * alpha)))
    frame.paste(tile, (int(cx - tile.width / 2), int(cy - tile.height / 2)), tile)
    return frame


_CHIPS = {}
def squad_chip(fname, ring=GOLD):
    if fname in _CHIPS: return _CHIPS[fname]
    im = Image.open(os.path.join(ROOT, "public", fname)).convert("RGBA")
    w_, h_ = im.size
    sq = min(w_, int(h_ * 0.62))
    x0 = (w_ - sq) // 2
    crop = im.crop((x0, 0, x0 + sq, sq)).resize((360, 360), Image.LANCZOS)
    mask = Image.new("L", (360, 360), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, 359, 359], fill=255)
    out = Image.new("RGBA", (392, 392), (0, 0, 0, 0))
    out.paste(crop, (16, 16), mask)
    d = ImageDraw.Draw(out)
    d.ellipse([8, 8, 383, 383], outline=ring + (255,), width=9)
    _CHIPS[fname] = out
    return out


# ------------------------------------------------------------------- scenes
def scene_s1(t):
    frame = Image.new("RGBA", (RW, RH), (3, 4, 9, 255))
    d = ImageDraw.Draw(frame)
    glow = FLARE.resize((1500, 1500), Image.LANCZOS)
    glow.putalpha(glow.split()[3].point(lambda v: int(v * 0.15)))
    frame.paste(glow, (CX - 750, int(RH * 0.42) - 750), glow); d = ImageDraw.Draw(frame)
    dust(d, t, 46, 0.85)
    for k in range(5):
        ph = ((t * 0.42) + k / 5.0) % 1.0
        rr_ = int(lerp(RW * 0.03, RW * 1.05, ease_in(ph)))
        aa = int(170 * (1 - ph) * ramp(t, 0.2, 0.9))
        if aa > 6:
            d.ellipse([CX - rr_, int(RH * 0.42) - rr_ * 0.98, CX + rr_, int(RH * 0.42) + rr_ * 0.98], outline=GOLD + (aa,), width=int(4 + ph * 26))
    fr = frame.convert("RGB")
    p1 = ease_out_back(ramp(t, 0.7, 1.35), 1.3)
    if p1 > 0.02:
        tile = text_tile("THIS IS", 'ExtraBold', 190, INK, tracking=10)
        paste_tile(fr, tile, CX, RH * 0.285 + (1 - ease_out(ramp(t, 0.7, 1.35))) * 50, alpha=clamp01(p1), scale=min(p1, 1.15))
    wm = W.wordmark_sprite(300)
    p2 = ramp(t, 1.25, 2.1)
    if p2 > 0.02:
        sc = 0.82 + 0.18 * ease_out_back(p2, 1.2)
        paste_tile(fr, wm, CX, RH * 0.365 + (1 - ease_out(p2)) * 60, alpha=ease_out(p2), scale=sc)
    p3 = ramp(t, 1.9, 2.8)
    if p3 > 0.02:
        tile = text_tile("THE ARENA IS CALLING", 'SemiBold', 50, GOLD, tracking=16)
        paste_tile(fr, tile, CX, RH * 0.565 + (1 - ease_out(p3)) * 34, alpha=ease_out(p3))
    return fr


def scene_s2(t):
    bg = cover_bg("tournaments-source.png", 0.5)
    frame = push_bg(bg, t, 12.0, 19.6, 1.02, 1.16).convert("RGBA")
    d = ImageDraw.Draw(frame)
    dust(d, t, 30, 0.5)
    p = ease_out_back(ramp(t, 12.25, 13.55), 1.35)
    cw = int(lerp(1150, 1740, p))
    cy = RH * 0.425
    W.paste_card(frame, W.get_cards()["tournaments"], CX, cy, cw, lerp(-2.4, 0.0, p), alpha=ramp(t, 12.25, 13.2))
    _n = int(48 * ease_out(ramp(t, 13.3, 14.9)))
    if t > 13.25:
        _tile = text_tile(f"{_n:02d} / 48  SLOTS FILLED", 'Bold', 54, GOLD, tracking=8)
        paste_tile(frame, _tile, CX, RH * 0.725, alpha=ease_out(ramp(t, 13.25, 13.9)))
    frame = caption(frame.convert("RGB"), t, 14.3, "Tournaments", "Free to enter.", "48 slots  •  Solo  •  Duo  •  Squad", y_frac=0.795)
    return frame


def scene_s3(t):
    bg = cover_bg("arena-hero-source.png", 0.42)
    frame = push_bg(bg, t, 19.9, 24.9, 1.05, 1.13, cy=0.42).convert("RGBA")
    p = ramp(t, 19.95, 21.6)
    cy = lerp(RH * 0.66, RH * 0.435, ease_out(p))
    scr = phone_screen_match(t)
    frame = draw_phone(frame, scr, CX, cy, 1180, lerp(-3.0, 0.0, p), alpha=ramp(t, 19.95, 20.55))
    if t < 20.95:
        frame = hblur(frame.convert("RGB"), int(26 * (1 - ramp(t, 19.95, 20.95)))).convert("RGBA")
    frame = caption(frame.convert("RGB"), t, 20.4, "Match access", "Your room. Your code.", "Room id + password — only for joined players", y_frac=0.845, head_size=104)
    return frame


def scene_s4(t):
    bg = cover_bg("squads-source.png", 0.27)
    frame = push_bg(bg, t, 24.9, 32.9, 1.03, 1.12).convert("RGBA")
    files = ["host-victor-announce.png", "host-zara-trophy.png", "host-aanya-auth.png", "host-meera-auth.png"]
    names = ["VICTOR", "ZARA", "AANYA", "MEERA"]
    pos = [(0.25, 0.34), (0.50, 0.285), (0.75, 0.34), (0.50, 0.50)]
    d = ImageDraw.Draw(frame, "RGBA")
    # connecting lines draw in sequence
    for i in range(3):
        lp = ease_inout(ramp(t, 26.2 + i * 0.55, 27.0 + i * 0.55))
        if lp > 0.02:
            x0, y0 = pos[i][0] * RW, pos[i][1] * RH
            x1, y1 = pos[i + 1][0] * RW, pos[i + 1][1] * RH
            d.line([x0, y0, lerp(x0, x1, lp), lerp(y0, y1, lp)], fill=GOLD + (200,), width=7)
    for i, (fn, nm) in enumerate(zip(files, names)):
        chip = squad_chip(fn)
        pp = ease_out_back(ramp(t, 24.95 + i * 0.42, 25.85 + i * 0.42))
        if pp <= 0.02: continue
        size = int(500 * min(pp, 1.12))
        im = chip.resize((size, size), Image.LANCZOS)
        x = lerp(pos[i][0] * RW + (900 if i % 2 == 0 else -900), pos[i][0] * RW, ease_inout(ramp(t, 24.95 + i * 0.42, 26.1 + i * 0.42)))
        y = lerp(pos[i][1] * RH + 500, pos[i][1] * RH, ease_inout(ramp(t, 24.95 + i * 0.42, 26.1 + i * 0.42)))
        if pp < 0.999:
            _ang = (1 - ease_out(ramp(t, 24.95 + i * 0.42, 25.85 + i * 0.42))) * 170 * (1 if i % 2 == 0 else -1)
            im = im.rotate(_ang, resample=Image.BICUBIC, expand=True)
            im.putalpha(im.split()[3].point(lambda v: int(v * clamp01(pp))))
        frame.paste(im, (int(x - im.width / 2), int(y - im.height / 2)), im)
        if pp > 0.85:
            tile = text_tile(nm, 'Bold', 46, GOLD, tracking=10)
            frame.paste(tile, (int(x - tile.width / 2), int(y + size / 2 + 26)), tile)
    frame = caption(frame.convert("RGB"), t, 26.6, "Squadlink", "Find your squad.", "Free agents  •  Tryouts  •  Invites", y_frac=0.795)
    return frame


def _lb_rows(frame, t, y0, rr_):
    names = [("RAJA_OP", "1,284"), ("ShadowYT", "1,198"), ("HeadshotBhai", "1,187"), ("ClutchQueen", "1,175")]
    d = ImageDraw.Draw(frame, "RGBA")
    rw_, rh_ = RW - 430, 158
    for i, (nm, pts) in enumerate(names):
        p = ease_out(ramp(t, 33.6 + i * 0.5, 34.4 + i * 0.5))
        if p <= 0.02: continue
        y = y0 + i * (rh_ + 30) + (1 - p) * 60
        x0, x1 = (RW - rw_) // 2, (RW + rw_) // 2
        gold = (i == 0)
        d.rounded_rectangle([x0, y, x1, y + rh_], radius=30, fill=((46, 34, 8, int(235 * p)) if gold else (13, 18, 32, int(225 * p))),
                            outline=(GOLD if gold else (58, 72, 104)) + (int(255 * p),), width=4 if gold else 2)
        d.text((x0 + 48, y + rh_ // 2), f"#{i+1}", font=B.F('ExtraBold', 62), fill=(GOLD if gold else MUTED) + (int(255 * p),), anchor="lm")
        d.text((x0 + 190, y + rh_ // 2), nm, font=B.F('Bold', 64), fill=INK + (int(255 * p),), anchor="lm")
        d.text((x1 - 48, y + rh_ // 2), f"{pts} PTS", font=B.F('Bold', 58), fill=(GOLD if gold else CYAN) + (int(255 * p),), anchor="rm")
        if gold:
            sp = ramp(t, 36.9, 38.3)
            if 0 < sp < 1:
                sx = lerp(x0, x1, ease_inout(sp))
                for k in range(-3, 4):
                    a = int(60 * (1 - abs(k) / 3.5))
                    if a > 4: d.rectangle([sx + k * 44 - 20, y + 6, sx + k * 44 + 20, y + rh_ - 6], fill=GOLD + (a,))
    return frame


def scene_s5(t):
    bg = cover_bg("rankings-source.png", 0.5)
    frame = push_bg(bg, t, 32.9, 40.9, 1.03, 1.14).convert("RGBA")
    p = ease_inout(ramp(t, 33.0, 35.2))
    cw = int(lerp(1200, 1890, p))
    W.paste_card(frame, W.get_cards()["rankings"], CX, RH * 0.315, cw, lerp(2.0, 0.0, p), alpha=ramp(t, 33.0, 33.9))
    rr_ = _lb_rows(frame, t, int(RH * 0.515), None)
    if 36.7 < t < 38.8:
        _bp = clamp01((t - 36.7) / 1.6)
        _bd = ImageDraw.Draw(rr_, "RGBA")
        _cxb, _cyb = CX, int(RH * 0.515) + 79
        for _i in range(42):
            _rad = math.radians((_i * 137.5) % 360)
            _dist = ease_out(_bp) * (260 + (_i % 7) * 95)
            _bd.line([_cxb + math.cos(_rad) * _dist * 0.18, _cyb + math.sin(_rad) * _dist * 0.14,
                      _cxb + math.cos(_rad) * _dist * 0.55, _cyb + math.sin(_rad) * _dist * 0.4],
                     fill=GOLD_HI + (int(220 * (1 - _bp)),), width=7)
    frame = caption(rr_.convert("RGB"), t, 35.2, "Leaderboards", "Every win is recorded.", "Solo  •  Duo  •  Squad standings", y_frac=0.845, head_size=104)
    return frame


def scene_s6(t):
    bg = cover_bg("arena-hero-source.png", 0.4, cy_frac=0.62)
    frame = push_bg(bg, t, 40.9, 46.6, 1.06, 1.15, cy=0.45).convert("RGBA")
    d = ImageDraw.Draw(frame)
    dust(d, t, 34, 0.55)
    _rp = ramp(t, 41.2, 44.4)
    if 0.01 < _rp < 0.99:
        _rr = int(lerp(RW * 0.16, RW * 0.72, ease_out(_rp)))
        d.ellipse([CX - _rr, int(RH * 0.47) - _rr, CX + _rr, int(RH * 0.47) + _rr], outline=GOLD + (int(130 * (1 - _rp)),), width=8)
    p = ease_out(ramp(t, 41.0, 42.8))
    cy = lerp(RH * 0.70, RH * 0.518, ease_out(p))
    scr = phone_screen_home(t)
    frame = draw_phone(frame, scr, CX, cy, 1040, lerp(2.5, 0.0, p), alpha=ramp(t, 41.0, 41.9))
    # stacked slogan above phone
    fr = frame.convert("RGB")
    for i, (word, col) in enumerate((("YOUR GAME.", INK), ("YOUR GLORY.", GOLD))):
        pp = ramp(t, 42.7 + i * 0.55, 43.6 + i * 0.55)
        if pp > 0.02:
            tile = text_tile(word, 'ExtraBold', 150, col)
            sc = min(1.0, (RW * 0.88) / tile.width)
            paste_tile(fr, tile, CX, RH * 0.108 + i * 178 + (1 - ease_out(pp)) * 46, alpha=ease_out(pp), scale=sc)
    return fr


def scene_s7(t):
    frame = Image.new("RGBA", (RW, RH), (4, 6, 12, 255))
    glow = FLARE.resize((2400, 2400), Image.LANCZOS)
    glow.putalpha(glow.split()[3].point(lambda v: int(v * 0.38)))
    frame.paste(glow, (CX - 1200, int(RH * 0.62) - 1200), glow)
    d = ImageDraw.Draw(frame)
    dust(d, t, 36, 0.7)
    wm = W.wordmark_sprite(300)
    p = ramp(t, 46.7, 47.7)
    if p > 0.01:
        tw_ = int(RW * 0.78)
        th_ = int(tw_ * wm.height / wm.width)
        im = wm.resize((tw_, th_), Image.LANCZOS)
        if p < 0.999:
            im = im.filter(ImageFilter.GaussianBlur((1 - p) * 9))
            im.putalpha(im.split()[3].point(lambda v: int(v * ease_out(p))))
        oy = int(RH * 0.40 + (1 - ease_out(p)) * 40)
        frame.paste(im, (CX - tw_ // 2, oy), im)
    fr = frame.convert("RGB")
    p2 = ramp(t, 47.5, 48.3)
    if p2 > 0.02:
        tile = text_tile("PLAY FREE  •  NO ENTRY FEE", 'SemiBold', 52, GOLD, tracking=14)
        sc = min(1.0, (RW * 0.88) / tile.width)
        paste_tile(fr, tile, CX, RH * 0.40 + int(RW * 0.78 * wm.height / wm.width) + 66 + (1 - ease_out(p2)) * 30, alpha=ease_out(p2), scale=sc)
    p3 = ramp(t, 48.0, 48.8)
    if p3 > 0.02:
        url = "blazezonex.vercel.app"
        f = B.F('SemiBold', 54)
        tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
        uw = int(tmp.textlength(url, font=f)) + 150
        ph = 104; px0 = CX - uw // 2; py0 = int(RH * 0.40 + int(RW * 0.78 * wm.height / wm.width) + 210)
        dd = ImageDraw.Draw(fr, "RGBA")
        dd.rounded_rectangle([px0, py0 + (1 - ease_out(p3)) * 30, px0 + uw, py0 + ph + (1 - ease_out(p3)) * 30], radius=ph // 2,
                             fill=(13, 16, 24, int(240 * ease_out(p3))), outline=GOLD + (int(240 * ease_out(p3)),), width=4)
        B.ctext(dd, CX, py0 + 24 + (1 - ease_out(p3)) * 30, url, f, INK + (int(255 * ease_out(p3)),))
    return fr


SCENES = [scene_s1, scene_s2, scene_s3, scene_s4, scene_s5, scene_s6, scene_s7]
BOUNDS = [11.3, 18.6, 23.6, 31.6, 39.6, 45.6]
def zoom_frame(img, zoom):
    if zoom <= 1.001: return img
    cw, ch = int(RW / zoom), int(RH / zoom)
    x0, y0 = (RW - cw) // 2, (RH - ch) // 2
    return img.crop((x0, y0, x0 + cw, y0 + ch)).resize((RW, RH), Image.LANCZOS)

def hblur(frame, px):
    px = int(px)
    if px <= 1: return frame
    a = frame.crop((px, 0, RW, RH)); b = frame.crop((0, 0, RW - px, RH))
    out = frame.copy(); out.paste(a, (0, 0)); out.paste(b, (px, 0))
    return Image.blend(frame, out, 0.55)

def render(t):
    frame = None
    for (a, b), fa, fb in zip(MORPH_FLARE, SCENES[:-1], SCENES[1:]):
        if a <= t < b:
            pp = (t - a) / (b - a)
            u = ease_inout(pp)
            za = zoom_frame(fa(t).convert("RGB"), 1.0 + 0.42 * ease_in(pp))
            zb = zoom_frame(fb(t).convert("RGB"), 1.38 - 0.38 * ease_out(pp))
            frame = Image.blend(za, zb, u)
            _streak = math.sin(math.pi * clamp01(pp))
            if _streak > 0.05:
                frame = Image.blend(frame, zoom_frame(frame, 1.16), 0.5 * _streak)
            break
    if frame is None:
        idx = 0
        while idx < len(BOUNDS) and t >= BOUNDS[idx]: idx += 1
        frame = SCENES[idx](t).convert("RGB")
    frame = frame.convert("RGBA")
    # light trail removed by request — clean frames, morph blooms only
    frame = flare_overlay(frame, t)
    frame = frame.convert("RGB")
    # fade in from black (0.5s) / out at end
    fin = ramp(t, 0.0, 0.5); fout = ramp(t, 49.25, 50.0)
    a = 1 - min(fin if t < 0.5 else 1.0, 1 - fout) if (t < 0.5 or t > 49.25) else 0.0
    if t < 0.5: a = 1 - fin
    if t > 49.25: a = fout
    if a > 0.003:
        black = Image.new("RGB", (RW, RH), (2, 3, 6))
        frame = Image.blend(black, frame, 1 - a)
    frame = ImageChops.multiply(frame, vignette())
    return frame


# --------------------------------------------------------------------- audio
def build_audio():
    if not os.path.exists(SONG_FILE):
        print("On & On song file not found:", SONG_FILE); sys.exit(1)
    raw = os.path.join(WORK, "onandon_raw.wav")
    af_pre = f"afade=t=in:st=0:d=0.25,afade=t=out:st={TOTAL - 3.0}:d=3.0"
    r = subprocess.run([FF, "-y", "-v", "error", "-ss", str(SEG_START), "-t", str(TOTAL),
                        "-i", SONG_FILE, "-vn", "-af", af_pre, "-ac", "2", "-ar", str(SR), raw],
                       capture_output=True, text=True)
    if r.returncode != 0: print(r.stderr[-2000:]); sys.exit(1)
    r1 = subprocess.run([FF, "-hide_banner", "-i", raw,
                         "-af", "loudnorm=I=-11:TP=-1.2:LRA=11:print_format=json", "-f", "null", "-"],
                        capture_output=True, text=True)
    m = re.search(r'"input_i"\s*:\s*"([\-0-9.]+)".*?"input_tp"\s*:\s*"([\-0-9.]+)".*?"input_lra"\s*:\s*"([\-0-9.]+)".*?"input_thresh"\s*:\s*"([\-0-9.]+)".*?"target_offset"\s*:\s*"([\-0-9.]+)"', r1.stderr, re.S)
    mastered = os.path.join(WORK, "mastered.wav")
    if m:
        mi, mtp, mlra, mth, moff = m.groups()
        print(f"onandon seg loudnorm pass1: I={mi} TP={mtp} LRA={mlra}")
        af2 = (f"loudnorm=I=-11:TP=-1.2:LRA=11:measured_I={mi}:measured_TP={mtp}:"
               f"measured_LRA={mlra}:measured_thresh={mth}:offset={moff}:linear=true")
    else:
        af2 = "loudnorm=I=-11:TP=-1.2:LRA=11"
    r2 = subprocess.run([FF, "-y", "-v", "error", "-i", raw, "-af", af2, "-ar", str(SR), mastered],
                        capture_output=True, text=True)
    if r2.returncode != 0: print(r2.stderr[-2500:]); sys.exit(1)
    return mastered


def build(test=False):
    W.get_cards()
    if test:
        times = [2.5, 6.0, 12.0, 14.0, 21.0, 27.0, 35.0, 38.0, 43.0, 44.5, 47.6, 49.0]
        tw, th = 540, 960
        rows = (len(times) + 2) // 3
        sheet = Image.new("RGB", (tw * 3, th * rows), (18, 18, 18))
        for i, t in enumerate(times):
            fr = render(t)
            sheet.paste(fr.resize((tw, th)), ((i % 3) * tw, (i // 3) * th))
            print(f"test frame t={t} done", flush=True)
        out = os.path.join(BASE, "glory-trail", "contact-sheet-glory-trail.png")
        sheet.save(out)
        print("test sheet saved", out, flush=True)
        return
    mastered = build_audio()
    vonly = os.path.join(WORK, "video_only.mp4")
    enc_log = open(os.path.join(WORK, "encode.log"), "w")
    cmd = [FF, "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{RW}x{RH}", "-r", str(FPS), "-i", "-",
           "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "16",
           "-maxrate", "16000k", "-bufsize", "32000k", "-pix_fmt", "yuv420p", vonly]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=enc_log)
    tiles = W.grain_tiles()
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
                        "-metadata", "title=BlazeZoneX - Into The Arena Ad 50s (Ultra 4K Portrait)",
                        "-movflags", "+faststart", OUT], capture_output=True, text=True)
    if r.returncode != 0: print(r.stderr[-3000:]); sys.exit(1)
    subprocess.run([FF, "-y", "-v", "error", "-ss", "27.5", "-i", OUT, "-frames:v", "1",
                    os.path.join(BASE, "glory-trail", "poster-glory-trail.png")], capture_output=True)
    print("FINAL", OUT, f"{os.path.getsize(OUT)/1e6:.1f} MB", flush=True)


if __name__ == "__main__":
    build(test=("test" in sys.argv))
