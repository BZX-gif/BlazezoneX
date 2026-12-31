#!/usr/bin/env python3
"""BlazeZoneX — VICTOR KANE character intro film (Ultra 4K portrait).

28s cinematic character teaser, 2160x3840 @30. Blender-style pseudo-3D
image-based cinematography rendered in Pillow/NumPy:
  * oversized hero-art backdrop with parallax drift + camera push-in
  * rim-lit Victor cutout (volt/cyan/violet silhouette glows) scaling up
    toward camera with handheld micro-drift and heartbeat shake
  * deterministic pseudo-3D shard field (depth-cycled, exponential zoom),
    rising embers, climax light streaks, shockwave rings, beat flashes
  * kinetic type: focus-pull name plate BEHIND Victor (depth occlusion),
    foreground subtitle, popping FREE burst badge, sentence captions
  * film grain, end-card crossfade, fade in/out
Audio: voice-00 English lines over the synth pad, cinematic hits /
heartbeat / risers, presence EQ + ducking, two-pass loudnorm -14 LUFS.

  python3 build_victor_intro.py test   # 9-frame proof sheet
  python3 build_victor_intro.py        # full render
Output: ../blazezonex-victor-intro-ultra-4k.mp4
"""
import os, sys, math, json, subprocess, wave
sys.path.insert(0, os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ultra")))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_ultra as B
import build_reel as R
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageChops
import numpy as np

BASE = os.path.dirname(os.path.abspath(__file__))
INTRO = os.path.join(BASE, "victor-intro")
AUD = os.path.join(INTRO, "audio")
WORK = os.path.join(INTRO, "work")
os.makedirs(WORK, exist_ok=True)
RW, RH, FPS = 2160, 3840, 30
TOTAL = 28.0
OUT = os.path.join(os.path.dirname(BASE), "blazezonex-victor-intro-ultra-4k.mp4")
FF = B.FF
INK, MUTED, VOLT, CYAN, VIOLET, EMBER = B.INK, B.MUTED, B.VOLT, B.CYAN, B.VIOLET, B.EMBER
SR = B.SR
HERO = os.path.join(os.path.dirname(os.path.dirname(BASE)), "art", "arena-hero-source.png")
VICTOR_HD = os.path.join(BASE, "victor-hd.png")
FEET_Y = 3360
BEATS = [1.2, 4.0, 7.0, 10.5, 14.0, 18.5, 22.0]
PLACEMENTS = [0.8, 5.2, 12.5, 21.5]      # voice line start times

def clamp01(x): return max(0.0, min(1.0, x))
def ramp(t, a, b):
    u = clamp01((t - a) / (b - a)) if b > a else (1.0 if t >= b else 0.0)
    return u * u * (3 - 2 * u)
def ease_out(t): return 1 - (1 - clamp01(t)) ** 3
def interp_keys(t, keys):
    if t <= keys[0][0]: return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            u = (t - t0) / (t1 - t0)
            u = u * u * (3 - 2 * u)
            return v0 + (v1 - v0) * u
    return keys[-1][1]
def shake(t):
    dx = dy = 0.0
    for b in BEATS:
        dt = t - b
        if 0 <= dt < 0.5:
            e = math.exp(-dt * 7.0) * 16.0
            dx += e * math.sin(dt * 90.0)
            dy += e * math.cos(dt * 74.0) * 0.7
    return dx, dy
def flash(t):
    f = 0.0
    for b in BEATS:
        dt = t - b
        if 0 <= dt < 0.18: f = max(f, (1 - dt / 0.18) * 0.16)
    return f

# ---------------- Victor cutout + rim-lit stack ----------------
def victor_cutout():
    im = Image.open(VICTOR_HD).convert("RGB")
    lum = im.convert("L")
    mask = lum.point(lambda v: 255 if v > 236 else 0)
    md = ImageDraw.Draw(mask)
    w, h = mask.size
    seeds = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]
    seeds += [(x, 0) for x in range(0, w, 48)] + [(x, h - 1) for x in range(0, w, 48)]
    seeds += [(0, y) for y in range(0, h, 48)] + [(w - 1, y) for y in range(0, h, 48)]
    for s in seeds:
        try: ImageDraw.floodfill(mask, s, 128, thresh=28)
        except Exception: pass
    alpha = mask.point(lambda v: 255 if v == 0 else 0).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.1))
    out = im.convert("RGBA"); out.putalpha(alpha)
    bbox = alpha.getbbox()
    if bbox: out = out.crop(bbox)
    rgb = out.convert("RGB")
    rgb = ImageEnhance.Color(rgb).enhance(1.07)
    rgb = ImageEnhance.Contrast(rgb).enhance(1.06)
    rgb = ImageEnhance.Brightness(rgb).enhance(1.03)
    res = rgb.convert("RGBA"); res.putalpha(out.split()[3])
    return res

def tint_sil(cut, color, alpha_scale, blur):
    a = cut.split()[3].point(lambda v: int(v * alpha_scale))
    if blur: a = a.filter(ImageFilter.GaussianBlur(blur))
    sil = Image.new("RGBA", cut.size, color + (255,))
    sil.putalpha(a)
    return sil

def victor_stack():
    cut = victor_cutout()
    m = 150
    W, H = cut.width + 2 * m, cut.height + m // 2
    stack = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ox, oy = m, m // 4
    stack.alpha_composite(tint_sil(cut, VIOLET, 0.55, 42), (ox, oy))
    stack.alpha_composite(tint_sil(cut, VOLT, 0.85, 16), (ox - 26, oy))
    stack.alpha_composite(tint_sil(cut, CYAN, 0.75, 16), (ox + 26, oy))
    stack.alpha_composite(tint_sil(cut, (255, 255, 255), 0.35, 7), (ox, oy))
    stack.alpha_composite(cut, (ox, oy))
    bbox = stack.split()[3].getbbox()
    return stack.crop(bbox) if bbox else stack

STACK = None
def get_stack():
    global STACK
    if STACK is None: STACK = victor_stack()
    return STACK

# ---------------- backdrop ----------------
BG = None
def get_bg():
    global BG
    if BG is not None: return BG
    bw, bh = 2480, 4160
    src = Image.open(HERO).convert("RGB")
    cw = int(src.height * bw / bh)
    x0 = min(src.width - cw, int(src.width * 0.60))
    bg = src.crop((x0, 0, x0 + cw, src.height)).resize((bw, bh), Image.LANCZOS)
    bg = ImageEnhance.Brightness(bg).enhance(0.5)
    bg = ImageEnhance.Color(bg).enhance(1.05)
    bg = bg.filter(ImageFilter.GaussianBlur(16))
    # darken top/bottom + vignette
    arr = np.asarray(bg).astype(np.float32)
    h2, w2 = bh // 2, bw // 2
    small = np.asarray(bg.resize((w2, h2), Image.BILINEAR)).astype(np.float32)
    yy = np.linspace(0, 1, h2, dtype=np.float32)[:, None]
    shade = (0.45 + 0.75 * np.clip(yy * 1.6, 0, 1) * np.clip((1 - yy) * 3.2, 0.15, 1)).astype(np.float32)
    xs = np.arange(w2, dtype=np.float32)[None, :]
    ys = np.arange(h2, dtype=np.float32)[:, None]
    vd = np.sqrt(((xs - w2 / 2) / (w2 * 0.72)) ** 2 + ((ys - h2 / 2) / (h2 * 0.72)) ** 2)
    vig = np.clip(1.12 - 0.5 * vd ** 2, 0.5, 1.05).astype(np.float32)
    small = np.clip(small * shade[:, :, None] * vig[:, :, None], 0, 255).astype(np.uint8)
    BG = Image.fromarray(small, "RGB").resize((bw, bh), Image.LANCZOS)
    return BG

def radial_glow(size=512, color=VOLT):
    yy, xx = np.mgrid[0:size, 0:size]
    d = np.sqrt(((xx - size / 2) / (size / 2)) ** 2 + ((yy - size / 2) / (size / 2)) ** 2)
    a = np.clip(1 - d, 0, 1) ** 2.2
    arr = np.zeros((size, size, 4), np.uint8)
    arr[..., 0], arr[..., 1], arr[..., 2] = color
    arr[..., 3] = (a * 255).astype(np.uint8)
    return Image.fromarray(arr, "RGBA")

GLOWS = {}
def glow_at(frame, cx, cy, radius, color, alpha):
    key = (color, radius // 8)
    if key not in GLOWS:
        g = radial_glow(256, color).resize((2 * radius, 2 * radius), Image.BILINEAR)
        GLOWS[key] = g
    g = GLOWS[key].copy()
    ga = g.split()[3].point(lambda v: int(v * alpha / 255.0))
    g.putalpha(ga)
    frame.alpha_composite(g, (int(cx - radius), int(cy - radius)))

SHADOW_SPR = None
def floor_shadow():
    global SHADOW_SPR
    if SHADOW_SPR is None:
        img = Image.new("RGBA", (1200, 300), (0, 0, 0, 0))
        ImageDraw.Draw(img).ellipse([60, 60, 1140, 240], fill=(0, 0, 0, 190))
        SHADOW_SPR = img.filter(ImageFilter.GaussianBlur(48))
    return SHADOW_SPR

BLACKI = Image.new("RGB", (RW, RH), (0, 0, 0))
_MASKS = {}
def fade_black(frame, a):
    if a <= 0.003: return
    lvl = int(round(a * 40))
    if lvl not in _MASKS: _MASKS[lvl] = Image.new("L", (RW, RH), int(lvl / 40 * 255))
    frame.paste(BLACKI, (0, 0), _MASKS[lvl])

# ---------------- pseudo-3D particles ----------------
_rng = np.random.default_rng(23)
SHARDS = []
for _ in range(90):
    nv = int(_rng.choice([3, 3, 4]))
    angs = np.sort(_rng.uniform(0, 2 * math.pi, nv))
    rads = _rng.uniform(0.45, 1.15, nv)
    SHARDS.append(dict(
        sx=_rng.uniform(-0.15, 1.15), sy=_rng.uniform(-0.1, 1.05),
        size=_rng.uniform(14, 62), dur=_rng.uniform(2.2, 5.5), seed=_rng.random(),
        spin=_rng.uniform(-1.2, 1.2), front=bool(_rng.random() < 0.22),
        pts=[(float(rads[k]) * math.cos(float(angs[k])), float(rads[k]) * math.sin(float(angs[k]))) for k in range(nv)],
        col=[VOLT, CYAN, VIOLET, (255, 255, 255)][int(_rng.choice(4, p=[0.34, 0.26, 0.22, 0.18]))]))
EMBERS = []
for _ in range(170):
    EMBERS.append(dict(sx=_rng.uniform(0, 1), sy=_rng.random(), sp=_rng.uniform(0.018, 0.055),
                       size=_rng.uniform(2, 7.5), ph=_rng.uniform(0, 6.28), fl=_rng.uniform(2, 6),
                       front=bool(_rng.random() < 0.4),
                       col=[EMBER, VOLT, CYAN][int(_rng.choice(3, p=[0.4, 0.35, 0.25]))]))
STREAKS = []
for _ in range(36):
    STREAKS.append(dict(sx=_rng.uniform(0.1, 1.1), sy=_rng.uniform(0, 1), dur=_rng.uniform(0.7, 1.5),
                        seed=_rng.random(), ln=_rng.uniform(140, 460), wd=_rng.uniform(3, 6),
                        col=[VOLT, CYAN, (255, 255, 255)][int(_rng.integers(0, 3))]))

def draw_shards(draw, t, front, burst):
    cx, cy = RW / 2, RH * 0.46
    for s in SHARDS:
        if s["front"] != front: continue
        p = (t / s["dur"] + s["seed"]) % 1.0
        zoom = (0.45 + 1.25 * p * p) * (1 + 0.45 * burst)
        x = cx + (s["sx"] * RW - cx) * zoom + 30 * math.sin(t * 0.6 + s["seed"] * 20)
        y = cy + (s["sy"] * RH - cy) * zoom
        sc = s["size"] * (0.25 + 2.7 * p ** 1.5) * (1 + 0.3 * burst)
        alpha = int(200 * (math.sin(math.pi * min(p * 1.12, 1.0)) ** 0.8) * (1 + 0.3 * burst))
        if alpha < 8 or sc < 3: continue
        rot = s["seed"] * 6.28 + s["spin"] * p * 4.0 + t * 0.04
        ca, sa = math.cos(rot), math.sin(rot)
        pts = [(x + (ux * ca - uy * sa) * sc * 1.7, y + (ux * sa + uy * ca) * sc) for ux, uy in s["pts"]]
        col = s["col"] + (min(alpha, 235),)
        draw.polygon(pts, fill=col)
        if front and sc > 46:
            draw.polygon(pts, outline=s["col"] + (120,), width=3)

def draw_embers(draw, t, front):
    for e in EMBERS:
        if e["front"] != front: continue
        yf = (e["sy"] - t * e["sp"]) % 1.0
        x = e["sx"] * RW + 42 * math.sin(t * 0.7 + e["ph"] + yf * 6)
        y = yf * RH
        r = e["size"] * (0.7 + 0.6 * (1 - yf)) * 1.6
        a = int(np.clip(80 + 70 * math.sin(t * e["fl"] + e["ph"]), 20, 165) * (0.35 + 0.65 * (1 - yf)))
        draw.ellipse([x - r, y - r, x + r, y + r], fill=e["col"] + (a,))

def draw_streaks(draw, t, wgt):
    if wgt <= 0.01: return
    for s in STREAKS:
        p = (t / s["dur"] + s["seed"]) % 1.0
        x = s["sx"] * RW - p * 900
        y = s["sy"] * RH + p * 380
        ln = s["ln"] * math.sin(math.pi * p)
        if ln < 8: continue
        dx, dy = -0.92 * ln, 0.39 * ln
        a = int(150 * wgt * math.sin(math.pi * p))
        draw.line([(x, y), (x + dx, y + dy)], fill=s["col"] + (a,), width=int(s["wd"]))

def draw_rings(draw, t):
    for t0 in (10.5, 14.0, 18.5):
        p = (t - t0) / 1.1
        if not (0 <= p <= 1): continue
        for k, (fr, wd) in enumerate(((0.55, 12), (0.8, 7), (1.0, 4))):
            r = ease_out(p) * 1350 * fr
            a = int(210 * (1 - p) * (1 - k * 0.25))
            if a < 6: continue
            draw.ellipse([RW / 2 - r, 1980 - r * 0.72, RW / 2 + r, 1980 + r * 0.72],
                         outline=VOLT + (a,), width=wd)

# ---------------- text sprites ----------------
def fit_font(draw, text, weight, family, size, maxw):
    while size > 24:
        f = B.F(weight, size, family)
        if draw.textlength(text, font=f) <= maxw: return f
        size -= 8
    return B.F(weight, size, family)

def name_sprite():
    w, h = 2160, 470
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    f = fit_font(tmp, "VICTOR KANE", 'ExtraBold', 'Inter', 320, 2080)
    B.ctext(d, w / 2, 40, "VICTOR KANE", f, INK)
    tw = sum(tmp.textlength(c, font=f) + 10 for c in "VICTOR KANE") - 10
    d.rectangle([(w - tw) / 2, 40 + f.size + 26, (w + tw) / 2, 40 + f.size + 40], fill=VOLT + (255,))
    return img

def subtitle_sprite():
    s = "THE ARENA ENFORCER"
    f = B.F('ExtraBold', 66, 'Manrope')
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    tw = sum(tmp.textlength(c, font=f) + 18 for c in s) - 18
    w, h = int(tw + 80), 120
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    B.tracked(d, 40, 18, s, f, CYAN, 18)
    return img

def top_sprite():
    s = "BLAZEZONE X"
    f = B.F('ExtraBold', 58, 'Manrope')
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    tw = sum(tmp.textlength(c, font=f) + 16 for c in s) - 16
    w, h = int(tw + 40), 100
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    x = 20
    for ch in s:
        d.text((x, 10), ch, font=f, fill=VOLT if ch == "X" else INK)
        x += tmp.textlength(ch, font=f) + 16
    return img

def burst_sprite():
    S = 680
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx = cy = S // 2
    pts = []
    for k in range(28):
        a = k * math.pi / 14
        r = 318 if k % 2 == 0 else 238
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    d.polygon(pts, fill=VOLT + (255,))
    B.ctext(d, cx, cy - 108, "100%", B.F('ExtraBold', 132), B.DARKTXT)
    B.ctext(d, cx, cy + 38, "FREE", B.F('ExtraBold', 108, 'Manrope'), B.DARKTXT)
    return img.rotate(-10, resample=Image.BICUBIC, expand=True)

SPR = {}
def sprites():
    if SPR: return SPR
    SPR["name"] = name_sprite()
    SPR["sub"] = subtitle_sprite()
    SPR["top"] = top_sprite()
    SPR["burst"] = burst_sprite()
    SPR["end"] = R.end_sprite_p()
    SPR["endbg"] = R.backdrop_wh(RW, RH, VOLT, 0.5, 0.46, 0.99)
    SPR["caps"] = {}
    for txt in ["Welcome to BlazeZoneX.", "One arena. Four hosts.", "Zero tolerance for cheaters.",
                "Victor Kane \u2014 the Arena Enforcer."]:
        SPR["caps"][txt] = R.caption_sprite_p(txt)
    return SPR

CAPTIONS = [(0.8, 3.4, "Welcome to BlazeZoneX."),
            (5.2, 8.0, "One arena. Four hosts."),
            (8.0, 11.2, "Zero tolerance for cheaters."),
            (12.5, 17.0, "Victor Kane \u2014 the Arena Enforcer.")]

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

# ---------------- frame renderer ----------------
SCALE_KEYS = [(0, 0.86), (4, 0.94), (10, 1.03), (16, 1.12), (22, 1.18), (28, 1.14)]
def render(t):
    sp = sprites()
    bg = get_bg()
    shx, shy = shake(t)
    burst = ramp(t, 15.5, 18.5) * (1 - ramp(t, 21.5, 23.5))
    # background with parallax drift (oversize crop moves against camera)
    par_x = -160 + 46 * math.sin(t * 0.16) + shx * 0.6
    par_y = -170 + 34 * math.sin(t * 0.11 + 1.3) + shy * 0.6
    frame = bg.crop((int(-par_x), int(-par_y), int(-par_x) + RW, int(-par_y) + RH)).convert("RGBA")
    # pulsing glow column behind Victor
    pulse = 0.55 + 0.45 * ramp(t, 2, 6)
    glow_at(frame, RW / 2 + shx * 0.4, 2050, 1050, VOLT, int(58 * pulse))
    glow_at(frame, RW / 2 + shx * 0.4, 2050, 650, VIOLET, int(52 * pulse))
    # floor glow + shadow
    glow_at(frame, RW / 2, FEET_Y + 30, 560, VOLT, 66)
    shw = int(1250 * (0.9 + 0.1 * math.sin(t * 1.3)))
    sh = floor_shadow().resize((shw, int(shw * 0.25)), Image.BICUBIC)
    frame.paste(sh, (RW // 2 - shw // 2, FEET_Y - 40), sh)
    # opening beat: arena sits in near-darkness, Victor emerges from it
    fade_black(frame, 0.62 * (1 - ramp(t, 0.8, 4.0)))
    # back particles
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    draw_shards(od, t, False, burst)
    draw_embers(od, t, False)
    frame.paste(ov, (0, 0), ov); del ov
    # name plate behind Victor (focus pull in, depth occlusion)
    nf = ramp(t, 10.8, 13.2) * (1 - ramp(t, 21.0, 22.3))
    if nf > 0.01:
        nm = sp["name"].copy()
        if nf < 0.999:
            nm = nm.filter(ImageFilter.GaussianBlur((1 - nf) * 15))
            nm.putalpha(nm.split()[3].point(lambda v: int(v * nf)))
        ny = 2080 + int(50 * (1 - nf))
        frame.paste(nm, ((RW - nm.width) // 2, ny), nm)
    # Victor
    vf = ramp(t, 0.6, 3.2)
    vout = 1 - ramp(t, 22.2, 24.0)
    va = min(vf, vout)
    if va > 0.01:
        stack = get_stack()
        s = interp_keys(t, SCALE_KEYS) * (1 + 0.004 * math.sin(t * 2 * math.pi / 4.2))
        dh = int(2650 * s)
        dw = int(stack.width * dh / stack.height)
        spr = stack.resize((dw, dh), Image.BICUBIC)
        if va < 0.999:
            spr.putalpha(spr.split()[3].point(lambda v: int(v * va)))
        drift = 14 * math.sin(t * 0.9) + 7 * math.sin(t * 2.3 + 1.0)
        bob = 12 * math.sin(t * 2 * math.pi / 4.6)
        px = int(RW / 2 - dw / 2 + drift + shx)
        py = int(FEET_Y - dh + bob + shy)
        frame.paste(spr, (px, py), spr)
        del spr
    # foreground subtitle under feet
    sf = ramp(t, 13.0, 15.0) * (1 - ramp(t, 21.0, 22.3))
    if sf > 0.01:
        sub = sp["sub"].copy()
        if sf < 0.999:
            sub = sub.filter(ImageFilter.GaussianBlur((1 - sf) * 12))
            sub.putalpha(sub.split()[3].point(lambda v: int(v * sf)))
        frame.paste(sub, ((RW - sub.width) // 2, FEET_Y + 36), sub)
    # FREE burst badge pop
    bf = ramp(t, 17.6, 18.4) * (1 - ramp(t, 21.2, 22.0))
    if bf > 0.01:
        pop = ease_out(clamp01((t - 17.6) / 0.55))
        pop = 1 + 0.18 * math.sin(clamp01((t - 17.6) / 0.7) * math.pi) * (1 - clamp01((t - 17.6) / 0.7))
        bs = int(560 * pop * (0.35 + 0.65 * ease_out(bf)))
        b = sp["burst"].resize((bs, bs), Image.BICUBIC)
        al = int(255 * clamp01(bf * 2))
        b.putalpha(b.split()[3].point(lambda v: min(v, al)))
        frame.paste(b, (RW - bs - 110, 1080), b)
    # top brand
    tf = ramp(t, 3.0, 5.0) * (1 - ramp(t, 21.2, 22.4))
    if tf > 0.01:
        top = sp["top"].copy()
        if tf < 0.999: top.putalpha(top.split()[3].point(lambda v: int(v * tf)))
        frame.paste(top, ((RW - top.width) // 2, 96), top)
    # front particles + streaks + rings + flash
    ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    draw_shards(od, t, True, burst)
    draw_embers(od, t, True)
    draw_streaks(od, t, burst * 0.95 + 0.35 * ramp(t, 3, 5) * (1 - ramp(t, 8, 10)))
    draw_rings(od, t)
    fl = flash(t)
    if fl > 0.01:
        od.rectangle([0, 0, RW, RH], fill=(235, 255, 210, int(fl * 255)))
    frame.paste(ov, (0, 0), ov); del ov
    # captions
    for (t0, t1, txt) in CAPTIONS:
        if t0 - 0.04 <= t <= t1 + 0.04:
            cs = sp["caps"][txt]
            fa = min(1.0, (t - t0) / 0.12, (t1 - t) / 0.12)
            c2 = cs
            if fa < 0.999:
                c2 = cs.copy(); c2.putalpha(c2.split()[3].point(lambda v: int(v * max(0.0, fa))))
            frame.paste(c2, ((RW - c2.width) // 2, RH - c2.height - 84), c2)
    # end card crossfade
    ea = ramp(t, 22.2, 23.8)
    if ea > 0.01:
        endf = sp["endbg"].copy().convert("RGBA")
        ef = ease_out(clamp01((t - 22.4) / 1.2))
        if ef > 0.01:
            et = sp["end"].copy()
            if ef < 0.999:
                et = et.filter(ImageFilter.GaussianBlur((1 - ef) * 16))
                et.putalpha(et.split()[3].point(lambda v: int(v * ef)))
            tx, ty = (RW - et.width) // 2, (RH - et.height) // 2 - 60
            endf.paste(et, (tx, ty + int(46 * (1 - ef))), et)
        ov = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
        od = ImageDraw.Draw(ov)
        draw_embers(od, t, True)
        endf.paste(ov, (0, 0), ov); del ov
        frame = Image.blend(frame, endf, min(1.0, ea))
    # fades
    fade_black(frame, (1 - ramp(t, 0.0, 1.1)) * 0.97)
    if t > 27.1: fade_black(frame, ramp(t, 27.1, 28.0))
    return frame.convert("RGB")

# ---------------- audio ----------------
def trim_clip(path):
    x = B.decode_clip(path)
    peak = np.max(np.abs(x)) or 1.0
    idx = np.where(np.abs(x) > peak * 0.03)[0]
    if len(idx):
        x = x[max(0, idx[0] - int(0.16 * SR)): idx[-1] + int(0.20 * SR)]
    rms = np.sqrt(np.mean(x.astype(np.float64) ** 2)) or 1.0
    x = np.clip(x * min(4.0, (10 ** (-20 / 20)) / rms), -1, 1).astype(np.float32)
    return x

def smooth_noise(n, win=65):
    x = np.random.default_rng(5).standard_normal(n).astype(np.float32)
    k = np.ones(win, dtype=np.float32) / win
    y = np.convolve(x, k, mode="same")
    return y / (np.max(np.abs(y)) + 1e-9)

def add_hit(arr, t, gain=0.55, dur=1.1):
    n = int(dur * SR); s0 = int(t * SR)
    if s0 + n > len(arr): n = len(arr) - s0
    if n <= 0: return
    tt = np.arange(n) / SR
    f = 72 * np.exp(-tt * 2.2) + 36
    ph = np.cumsum(f) / SR * 2 * math.pi
    boom = np.sin(ph) * np.exp(-tt * 3.2) * gain
    nz = smooth_noise(n, 33) * np.exp(-tt * 5.0) * gain * 0.5
    arr[s0:s0 + n, 0] += (boom + nz).astype(np.float32)
    arr[s0:s0 + n, 1] += (boom + nz).astype(np.float32)

def build_audio():
    total = TOTAL
    voice = np.zeros(int((total + 1) * SR), np.float32)
    for i, at in enumerate(PLACEMENTS):
        cl = trim_clip(os.path.join(AUD, f"seg{i+1:02d}.wav"))
        s0 = int(at * SR)
        voice[s0:s0 + len(cl)] += cl
        print(f"voice seg{i+1} at {at}s dur {len(cl)/SR:.2f}s", flush=True)
    raw = os.path.join(WORK, "voice_raw.wav"); proc = os.path.join(WORK, "voice_proc.wav")
    pcm = (np.clip(voice, -1, 1) * 32767).astype(np.int16)
    with wave.open(raw, "wb") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(SR); wf.writeframes(pcm.tobytes())
    af = ("highpass=f=70,equalizer=f=2800:width_type=o:width=1.1:g=3.2,"
          "equalizer=f=6200:width_type=o:width=1.3:g=2.2,highshelf=frequency=9500:gain=1.5,"
          "acompressor=threshold=-19dB:ratio=2.8:attack=4:release=170:knee=2,alimiter=limit=0.92")
    r = subprocess.run([FF, "-y", "-i", raw, "-af", af, "-ar", str(SR), proc], capture_output=True, text=True)
    if r.returncode != 0: print(r.stderr[-2500:]); sys.exit(1)
    vp = B.decode_clip(proc)
    n = int(total * SR)
    vp = vp[:n]
    music = B.synth_music(total)[:n] * np.float32(0.5)
    # cinematic SFX into music bed
    for b in BEATS: add_hit(music, b, 0.5 if b < 20 else 0.65)
    # heartbeat lows before climax
    for hb in (1.2, 2.0, 4.0, 4.8, 7.0, 7.8):
        add_hit(music, hb, 0.28, 0.5)
    # riser 16.2 -> 18.5
    s0, s1 = int(16.2 * SR), int(18.5 * SR)
    ln = s1 - s0
    riser = smooth_noise(ln, 97) * (np.linspace(0, 1, ln) ** 2) * 0.20
    music[s0:s1, 0] += riser; music[s0:s1, 1] += riser * 0.9
    # whooshes
    for wt in (3.4, 10.4, 22.0):
        s0 = int(wt * SR); ln = int(0.7 * SR)
        env = np.sin(np.linspace(0, math.pi, ln)) ** 2
        w = smooth_noise(ln, 129) * env * 0.13
        music[s0:s0 + ln, 0] += w; music[s0:s0 + ln, 1] += w
    envv = B.box_smooth(np.abs(vp), int(0.50 * SR))
    red = 1.0 / (1.0 + (envv / 0.09) * 1.15)
    gain = np.clip(B.box_smooth(red, int(0.45 * SR)), 0.40, 1.0).astype(np.float32)
    music = music * gain[:, None]
    master = np.column_stack([vp, vp]) * np.float32(0.95) + music
    peak = np.max(np.abs(master)) or 1.0
    master *= np.float32(0.86 / peak)
    fi = int(0.3 * SR); master[:fi] *= np.linspace(0.25, 1.0, fi, dtype=np.float32)[:, None]
    fo = int(1.6 * SR); master[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)[:, None]
    mix = os.path.join(WORK, "mix.wav")
    pcm = (np.clip(master, -1, 1) * 32767).astype(np.int16)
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
    if test:
        times = [1.0, 3.5, 7.0, 10.8, 13.5, 16.5, 19.5, 23.5, 26.5]
        sheet = Image.new("RGB", (360 * 3, 640 * 3), (20, 20, 20))
        for i, t in enumerate(times):
            fr = render(t)
            fr.save(os.path.join(WORK, f"test{i+1:02d}.png"))
            sheet.paste(fr.resize((360, 640)), ((i % 3) * 360, (i // 3) * 640))
            print(f"test frame t={t} done", flush=True)
        sheet.save(os.path.join(INTRO, "contact-sheet-victor-intro.png"))
        # keep two full-res hero frames for detailed QA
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
            if done % 150 == 0: print(f"  frames {done}/{nframes}", flush=True)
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
                        "-metadata", "title=BlazeZoneX - Victor Kane Intro (Ultra 4K)",
                        "-movflags", "+faststart", OUT], capture_output=True, text=True)
    if r.returncode != 0: print(r.stderr[-3000:]); sys.exit(1)
    subprocess.run([FF, "-y", "-v", "error", "-ss", "15", "-i", OUT, "-frames:v", "1",
                    os.path.join(INTRO, "poster-victor-intro.png")], capture_output=True)
    print("FINAL", OUT, f"{os.path.getsize(OUT)/1e6:.1f} MB", flush=True)

if __name__ == "__main__":
    build(test=("test" in sys.argv))
