# -*- coding: utf-8 -*-
"""BlazeZoneX Intelligence — "The UID Argument" case reel. 2160x3840 @30fps.

Victor Kane & Maya (Meera host cutout) fight over a player UID. PAPER (the
site's intelligence system persona) swoops in: "BlazeZoneX Intelligence."
Victor scans UID 4582546969 -> profile "BlazeZoneX" reveals (rank/guild/
credit, real /intelligence fields). TheFatRat "Monody" (repo copy) starts
under the panel entrance; its lift (song ~53.75s) hits exactly on the
INITIALIZE SCAN click. Dialogue: original TTS lines (espeak-ng wasm voices
Victor/Maya/Paper), ducked under the music. Timeline in intelligence-case/
timeline.json (generated from measured voice durations).
"""
import os, sys, json, math, subprocess, re, wave

BASE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE)
sys.path.insert(0, os.path.join(os.path.dirname(BASE), "ultra"))
import build_ad_dive as A
import build_ultra as B
import build_web_reel as W
from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageEnhance
import numpy as np

CASE = os.path.join(BASE, "intelligence-case")
TL = json.load(open(os.path.join(CASE, "timeline.json")))
LINES = TL["lines"]
PAPER_T = TL["PAPER_T"]; PANEL_T = TL["PANEL_T"]; TYPE_T0 = TL["TYPE_T0"]
CLICK_T = TL["CLICK_T"]; MUS_IN = TL["MUS_IN"]; FINALE_T = TL["FINALE_T"]
SLATE_T = TL["SLATE_T"]; STAMP_T = TL["STAMP_T"]
TOTAL = float(TL["TOTAL"]); SEG_START = float(TL["SEG_START"])
MORPH1 = (PANEL_T + 0.4, PANEL_T + 1.3)
MORPH2 = (FINALE_T, FINALE_T + 0.9)

RW, RH, FPS = A.RW, A.RH, A.FPS
CX = A.CX
GOLD, GOLD_HI, AMBER = A.GOLD, A.GOLD_HI, A.AMBER
INK, MUTED, DIM, VOLT, CYAN = A.INK, A.MUTED, A.DIM, A.VOLT, A.CYAN
FF = B.FF; SR = B.SR
WORK = os.path.join(CASE, "work"); os.makedirs(WORK, exist_ok=True)
OUT = os.path.join(os.path.dirname(BASE), "blazezonex-intelligence-case-ad-4k.mp4")
MONODY = os.path.join(BASE, "TheFatRat - Monody (feat. Laura Brehm).mp3")
VOICES48 = os.path.join(CASE, "voices48")
UID_STR = "4582546969"
PLAYER_NAME = "BlazeZoneX"

clamp01, ramp = A.clamp01, A.ramp
lerp, ease_out, ease_inout, smooth = A.lerp, A.ease_out, A.ease_inout, A.smooth
ease_out_back = A.ease_out_back

_FONTS = {}
def F(weight, size):
    k = (weight, size)
    if k not in _FONTS: _FONTS[k] = B.F(weight, size)
    return _FONTS[k]

def colA(c, a):
    a = max(0.0, min(1.0, a))
    if len(c) == 3: return c + (int(255 * a),)
    return (c[0], c[1], c[2], int(c[3] * a))

def paste_tl(frame, tile, x, y, alpha=1.0, scale=1.0):
    if alpha <= 0.01 or scale <= 0.01: return
    t = tile
    if scale != 1.0:
        t = t.resize((max(4, int(t.width * scale)), max(4, int(t.height * scale))), Image.LANCZOS)
    if alpha < 0.999:
        t = t.copy(); t.putalpha(t.split()[3].point(lambda v: int(v * alpha)))
    frame.paste(t, (int(x), int(y)), t)

def paste_tc(frame, tile, cx, y, alpha=1.0, scale=1.0):
    if scale != 1.0:
        tile = tile.resize((max(4, int(tile.width * scale)), max(4, int(tile.height * scale))), Image.LANCZOS)
    paste_tl(frame, tile, cx - tile.width / 2, y, alpha)

def rrect(d, box, r, fill=None, outline=None, width=1):
    d.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)

def tracked_w(d, s, font, tr):
    return sum(d.textlength(c, font=font) + tr for c in s) - tr

def grad_tile(w, h, radius, cols, vertical=False, top_round_only=False):
    xs = np.linspace(0, 1, w)
    img = np.zeros((h, w, 3), dtype=np.uint8)
    stops = np.linspace(0, 1, len(cols))
    for ch in range(3):
        img[:, :, ch] = np.interp(xs, stops, [c[ch] for c in cols]).astype(np.uint8)[None, :]
    if vertical:
        img = np.repeat(img[:1], h, axis=0)
        ys = np.linspace(0, 1, h)[::-1]
        for ch in range(3):
            img[:, :, ch] = np.interp(ys, stops, [c[ch] for c in cols]).astype(np.uint8)[:, None]
    im = Image.fromarray(img, "RGB").convert("RGBA")
    mask = Image.new("L", (w, h), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=255)
    if top_round_only:
        md.rectangle([0, h // 2, w - 1, h - 1], fill=255)
    im.putalpha(mask)
    return im

def wrap_lines(text, font, maxw, tmp):
    lines, cur = [], ""
    for word in text.split():
        trial = (cur + " " + word).strip()
        if tmp.textlength(trial, font=font) <= maxw or not cur:
            cur = trial
        else:
            lines.append(cur); cur = word
    if cur: lines.append(cur)
    return lines

def wrap_tile(text, weight, size, color, maxw, leading=1.32):
    f = F(weight, size)
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    lines = wrap_lines(text, f, maxw, tmp)
    lh = int(size * leading)
    tw = int(max(tmp.textlength(ln, font=f) for ln in lines)) + 8
    tile = Image.new("RGBA", (tw, lh * len(lines) + size // 3), (0, 0, 0, 0))
    d = ImageDraw.Draw(tile)
    for i, ln in enumerate(lines):
        d.text((4, i * lh), ln, font=f, fill=color + (255,))
    return tile

# ---------------------------------------------------------------- panel tiles
PW, PH, HEADER = 1780, 2060, 132
PAD = 110
VW = PW - 112
VH = PH - HEADER - 78

def make_shadow():
    lay = Image.new("RGBA", (PW + 340, PH + 340), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    d.rounded_rectangle([170, 190, 170 + PW, 190 + PH], radius=52, fill=(0, 0, 0, 175))
    return lay.filter(ImageFilter.GaussianBlur(46))

def make_panel_base():
    im = Image.new("RGBA", (PW, PH), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    rrect(d, [0, 0, PW - 1, PH - 1], 52, fill=(11, 14, 24, 255),
          outline=colA(GOLD, 0.45), width=3)
    rrect(d, [9, 9, PW - 10, PH - 10], 44, outline=(255, 255, 255, 20), width=2)
    d.rectangle([3, 3, PW - 3, HEADER], fill=(17, 21, 36, 255))
    d.rectangle([3, 3, PW - 3, HEADER], outline=colA(GOLD, 0.45), width=3)
    d.line([(8, HEADER), (PW - 8, HEADER)], fill=colA(GOLD, 0.30), width=3)
    for i, c in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]):
        x = 52 + i * 46
        d.ellipse([x - 13, HEADER // 2 - 13, x + 13, HEADER // 2 + 13], fill=c + (225,))
    ux0, uy0, ux1, uy1 = 200, HEADER // 2 - 33, 1210, HEADER // 2 + 33
    rrect(d, [ux0, uy0, ux1, uy1], 33, fill=(8, 10, 18, 255), outline=(255, 255, 255, 34), width=2)
    d.ellipse([ux0 + 30, HEADER // 2 - 9, ux0 + 48, HEADER // 2 + 9], fill=GOLD + (255,))
    d.text((ux0 + 68, HEADER // 2), "blazezonex.vercel.app/intelligence",
           font=F('SemiBold', 40), fill=MUTED + (255,), anchor="lm")
    stamp = "PAPER / INTELLIGENCE"
    tw = tracked_w(d, stamp, F('SemiBold', 34), 8)
    B.tracked(d, PW - 52 - tw, HEADER // 2 - 20, stamp, F('SemiBold', 34), GOLD + (255,), tr=8)
    rrect(d, [56, HEADER + 34, PW - 56, PH - 44], 26, fill=(15, 18, 30, 255),
          outline=(255, 255, 255, 22), width=2)
    return im

SHADOW = make_shadow()
PANEL_BASE = make_panel_base()
BTN_TILE = grad_tile(1652, 140, 70, [AMBER, GOLD, GOLD_HI])
_bd = ImageDraw.Draw(BTN_TILE, "RGBA")
B.ctext(_bd, 1652 // 2, 38, "INITIALIZE SCAN", F('ExtraBold', 56), (26, 17, 4, 255))
BANNER_TILE = grad_tile(VW, 210, 30, [(66, 48, 160), (124, 92, 255), GOLD], top_round_only=True)

def make_avatar():
    s = 300
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    grad = grad_tile(s, s, s // 2, [(88, 70, 220), (50, 44, 150)], vertical=True)
    im.paste(grad, (0, 0), grad)
    d = ImageDraw.Draw(im, "RGBA")
    d.ellipse([18, 14, 130, 90], fill=(255, 255, 255, 42))
    d.ellipse([5, 5, s - 6, s - 6], outline=GOLD + (255,), width=9)
    d.ellipse([22, 22, s - 23, s - 23], outline=(255, 255, 255, 60), width=3)
    B.ctext(d, s // 2, s // 2 - 78, "B", F('ExtraBold', 158), (255, 255, 255, 255))
    return im
AVATAR = make_avatar()

def make_chip(text, dot=GOLD, rot=0.0):
    f = F('SemiBold', 40); tr = 7
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    tw = int(tracked_w(tmp, text, f, tr)) + 118
    im = Image.new("RGBA", (tw, 104), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    rrect(d, [3, 3, tw - 4, 100], 50, fill=(16, 20, 34, 242), outline=colA(GOLD, 0.75), width=3)
    d.ellipse([34, 40, 58, 64], fill=dot + (255,))
    B.tracked(d, 78, 30, text, f, INK + (255,), tr=tr)
    if rot:
        im = im.rotate(rot, resample=Image.BICUBIC, expand=True)
    return im

CHIP_SCAN = make_chip("REAL-TIME SCAN", GOLD, -4)
CHIP_SRC = make_chip("SOURCE-VERIFIED DATA", VOLT, 3)
CHIP_LOGIN = make_chip("NO LOGIN NEEDED", CYAN, -2)
CHIP_LIKES = make_chip("84,210 LIKES", GOLD, -3)
CHIP_PTS = make_chip("4,040 RANK POINTS", VOLT, 2)
CHIP_CREDIT = make_chip("CREDIT 100 / 100", GOLD, -2)

def make_section_tile(index, title, note):
    im = Image.new("RGBA", (VW, 232), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    B.tracked(d, 6, 2, index, F('SemiBold', 42), GOLD + (255,), tr=12)
    d.text((4, 66), title, font=F('ExtraBold', 78), fill=INK + (255,))
    d.text((6, 172), note, font=F('Medium', 40), fill=MUTED + (255,))
    return im

SEC_RANK = make_section_tile("03 / COMPETITIVE", "Rank intelligence",
                             "Rank codes and points as returned")
SEC_OVER = make_section_tile("02 / OVERVIEW", "Player overview",
                             "Account values returned by the source")
SEC_GUILD = make_section_tile("05 / GUILD", "Guild intelligence",
                              "Guild information returned by the source")
IDX_START = A.text_tile("01 / START HERE", 'SemiBold', 44, GOLD, tracking=14)
LBL_UID = A.text_tile("FREE FIRE UID", 'SemiBold', 42, GOLD, tracking=12)
H_SCAN = A.text_tile("Initialize a scan", 'ExtraBold', 96, INK)
SUB_SCAN = wrap_tile("Enter an Indian-server Free Fire UID to retrieve a profile.",
                     'Medium', 48, MUTED, 1520)
HINT_SCAN = A.text_tile("Numbers only · Indian server · No account required",
                        'Medium', 42, MUTED, tracking=2)
NOTE_SCAN = wrap_tile("Profile data by Paper — fields shown exactly as returned.",
                      'Medium', 38, DIM, 1500)
STAMP1 = A.text_tile("PAPER / FRESH RESPONSE", 'SemiBold', 38, GOLD, tracking=10)
STAMP2 = A.text_tile("Retrieved just now", 'Medium', 40, MUTED)
NOTE_END = wrap_tile("Match, win, kill and headshot stats aren't in this source "
                     "response — so we never invent them.",
                     'Medium', 40, MUTED, 1580)
LBL_TILES = {s: A.text_tile(s, 'SemiBold', 38, MUTED, tracking=10)
             for s in ("LEVEL", "LIKES", "BADGES")}
GLOW_BIG = A.FLARE.resize((2300, 2300), Image.LANCZOS)

# ---------------------------------------------------------------- host tiles
def tinted(sprite, rgb, a_scale=1.0):
    im = Image.new("RGBA", sprite.size, rgb + (0,))
    im.putalpha(sprite.split()[3].point(lambda v: int(v * a_scale)))
    return im

GLOWS = {"gold": A.FLARE,
         "volt": tinted(A.FLARE, VOLT),
         "violet": tinted(A.FLARE, (124, 92, 255))}
_GLOW_CACHE = {}
def glow_for(color, size):
    k = (color, size)
    if k not in _GLOW_CACHE:
        _GLOW_CACHE[k] = GLOWS[color].resize((size, size), Image.LANCZOS)
    return _GLOW_CACHE[k]

HOST_SRC = {
    "victor": os.path.join(A.ROOT, "public", "host-victor.png"),
    "maya": os.path.join(A.ROOT, "public", "host-meera-auth.png"),
}
_HOST_CACHE = {}
def host_tile(who, h):
    k = (who, h)
    if k not in _HOST_CACHE:
        im = Image.open(HOST_SRC[who]).convert("RGBA")
        # trim transparent margins
        bb = im.split()[3].getbbox()
        if bb: im = im.crop(bb)
        # PRE-resize decontamination: source cutouts carry WHITE rgb under transparent
        # pixels; Lanczos upscale bleeds it into the silhouette. Darken it first.
        import numpy as _np
        _a = _np.asarray(im).copy()
        _a[:, :, :3][_a[:, :, 3] < 160] = (24, 20, 28)
        im = Image.fromarray(_a, "RGBA")
        nw = int(h * im.width / im.height)
        im = im.resize((nw, h), Image.LANCZOS)
        im = ImageEnhance.Sharpness(im).enhance(1.55)
        im = ImageEnhance.Contrast(im).enhance(1.05)
        # decontaminate bright cutout halo: hard-gate alpha, erode a few px, repaint
        # near-white halo/transparent pixels with dark clothes tone before re-softening
        import numpy as _np
        im = im.convert("RGBA")
        al = im.split()[3].point(lambda v: 255 if v > 180 else 0)
        big = ImageFilter.MinFilter(9)
        er = al.filter(big).filter(big)
        er = er.filter(ImageFilter.GaussianBlur(1.2))
        im.putalpha(er)
        arr = _np.asarray(im).copy()
        arr[:, :, :3][arr[:, :, 3] < 200] = (26, 22, 30)
        # kill detached specks + near-white pixels in the edge band
        big9 = ImageFilter.MaxFilter(9)
        dil = er.filter(big9).filter(big9).filter(big9)
        a = arr[:, :, 3]
        a[_np.asarray(dil) < 128] = 0
        band = (_np.asarray(dil) > 128) & (_np.asarray(er) < 200)
        # interior near-white low-saturation = backdrop remnant baked into the cutout:
        # punch it fully transparent (shadow backdrop behind reads as silhouette gap)
        _mx = arr[:, :, :3].max(axis=2).astype(int); _mn = arr[:, :, :3].min(axis=2).astype(int)
        wh = (_mn > 202) & ((_mx - _mn) < 34) & (arr[:, :, 3] > 128)
        arr[:, :, :3][wh] = (24, 20, 28)
        arr[:, :, 3][wh] = 0
        wh2 = (arr[:, :, 0] > 205) & (arr[:, :, 1] > 205) & (arr[:, :, 2] > 192) & band
        arr[:, :, :3][wh2] = (24, 20, 28)
        arr[:, :, 3] = a
        im = Image.fromarray(arr, "RGBA")
        _HOST_CACHE[k] = im
    return _HOST_CACHE[k]

SPK_COLOR = {"maya": GOLD, "victor": VOLT, "paper": (245, 247, 255)}
SPK_GLOW = {"maya": "gold", "victor": "volt", "paper": "violet"}

def active_line(t):
    for ln in LINES:
        if ln["start"] <= t <= ln["start"] + ln["dur"]:
            return ln
    return None

def host_draw(frame, who, cx, bottom_y, h, t, phase=0.0, lean=0, excited=False):
    ln = active_line(t)
    speaking = ln is not None and ln["speaker"] == who
    tile = host_tile(who, h)
    # soft stage-shadow backdrop: bright bg crystals must not blast through silhouette gaps
    shw, shh = int(h * 0.62), int(h * 1.08)
    sh = Image.new("RGBA", (shw, shh), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([0, 0, shw, shh], fill=(0, 0, 0, 118))
    sh = sh.filter(ImageFilter.GaussianBlur(70))
    frame.paste(sh, (int(cx - shw / 2), int(bottom_y - shh + 40)), sh)
    if speaking:
        g = glow_for(SPK_GLOW[who], int(h * 1.18))
        ga = g.copy(); ga.putalpha(ga.split()[3].point(lambda v: int(v * 0.34)))
        frame.paste(ga, (int(cx - ga.width / 2), int(bottom_y - h * 0.62 - ga.height / 2)), ga)
    amp = 16 if speaking else (11 if excited else 5)
    freq = 10.5 if speaking else (6.0 if excited else 1.7)
    by = -abs(math.sin(t * freq + phase)) * amp
    rot = math.sin(t * 1.25 + phase) * 0.7 + lean * (2.4 if speaking else 0.9)
    pop = 1.0
    if speaking:
        pop = 1.0 + 0.035 * ease_out_back(ramp(t, ln["start"], ln["start"] + 0.35))
    tt = tile
    if abs(rot) > 0.05:
        tt = tt.rotate(rot, resample=Image.BICUBIC, expand=False)
    if pop != 1.0:
        tt = tt.resize((max(8, int(tt.width * pop)), max(8, int(tt.height * pop))), Image.LANCZOS)
    frame.paste(tt, (int(cx - tt.width / 2), int(bottom_y - tt.height + by)), tt)

def sparks(frame, t):
    d = ImageDraw.Draw(frame, "RGBA")
    lut = {"maya": (545, 2020), "victor": (1615, 2020)}
    for ln in LINES:
        lt = t - ln["start"]
        if ln["speaker"] in lut and 0 <= lt < 0.45:
            cx0, hh = lut[ln["speaker"]]
            hy = int(RH * 0.965) - hh + 250
            R = 90 + lt * 300
            aa = int((1 - lt / 0.45) * 210)
            col = SPK_COLOR[ln["speaker"]]
            for k in range(8):
                ang = math.radians(k * 45 + lt * 220)
                x1 = cx0 + math.cos(ang) * R * 0.55; y1 = hy + math.sin(ang) * R * 0.55
                x2 = cx0 + math.cos(ang) * R; y2 = hy + math.sin(ang) * R
                d.line([(x1, y1), (x2, y2)], fill=col + (aa,), width=6)

# ---------------------------------------------------------------- paper card + VS
def make_paper_card():
    w, h = 800, 1020
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    rrect(d, [6, 6, w - 7, h - 7], 40, fill=(243, 239, 230, 255), outline=(196, 184, 162, 255), width=3)
    rrect(d, [6, 6, w - 7, 150], 40, fill=GOLD + (255,))
    d.rectangle([6, 100, w - 7, 150], fill=GOLD + (255,))
    d.text((48, 42), "PAPER", font=F('ExtraBold', 88), fill=(26, 17, 4, 255))
    B.ctext(d, w - 150, 30, "BZX", F('ExtraBold', 62), (26, 17, 4, 255))
    # punched holes
    for i in range(3):
        y = 240 + i * 120
        d.ellipse([30, y - 16, 62, y + 16], fill=(15, 18, 30, 255))
    # text lines
    for i, lw in enumerate([560, 620, 480, 600, 520, 420, 560]):
        y = 230 + i * 66
        rrect(d, [110, y, 110 + lw, y + 26], 13, fill=(176, 170, 156, 255))
    # stamp
    stamp = Image.new("RGBA", (560, 150), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stamp, "RGBA")
    rrect(sd, [8, 8, 551, 141], 22, outline=(178, 44, 44, 255), width=10)
    B.ctext(sd, 280, 18, "PAPER INTELLIGENCE", F('ExtraBold', 52), (178, 44, 44, 255))
    B.ctext(sd, 280, 84, "TRUTH · BY UID", F('SemiBold', 40), (178, 44, 44, 255))
    stamp = stamp.rotate(-11, resample=Image.BICUBIC, expand=True)
    im.paste(stamp, (w - stamp.width - 40, h - stamp.height - 110), stamp)
    return im

PAPER_CARD = make_paper_card()

def make_vs():
    s = 340
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    d.ellipse([8, 8, s - 9, s - 9], fill=GOLD + (255,), outline=(26, 17, 4, 255), width=8)
    d.ellipse([34, 34, s - 35, s - 35], outline=(26, 17, 4, 170), width=5)
    B.ctext(d, s // 2, s // 2 - 62, "VS", F('ExtraBold', 148), (26, 17, 4, 255))
    return im
VS_BADGE = make_vs()

def make_big_stamp():
    w, h = 980, 320
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    rrect(d, [10, 10, w - 11, h - 11], 30, outline=GOLD + (255,), width=12)
    rrect(d, [34, 34, w - 35, h - 35], 20, outline=colA(GOLD, 0.7), width=5)
    B.ctext(d, w // 2, 52, "PAPER / FRESH RESPONSE", F('ExtraBold', 84), GOLD + (255,))
    B.ctext(d, w // 2, 176, "UID VERIFIED · IND", F('SemiBold', 52), colA(INK, 0.95))
    return im
BIG_STAMP = make_big_stamp()

# ---------------------------------------------------------------- subtitles

_WORD_T_CACHE = None
def _word_times_all():
    """Per-word reveal times from each voice file's speech-energy curve:
    a word appears when cumulative spoken time reaches its share, so pauses
    (digit recitation, dramatic beats) hold the subtitle instead of drifting."""
    global _WORD_T_CACHE
    if _WORD_T_CACHE is not None:
        return _WORD_T_CACHE
    out = {}
    for ln in LINES:
        try:
            a, sr = _load_wav(os.path.join(VOICES48, ln["wav"]))
            mono = a.mean(axis=1) if a.ndim > 1 else a
            hop = int(sr * 0.02); win = int(sr * 0.03)
            n = max(1, len(mono) // hop)
            env = np.array([np.sqrt((mono[i*hop:i*hop+win]**2).mean())
                            for i in range(n)], dtype=np.float64)
            thr = max(0.15 * float(np.percentile(env, 95)), 0.004)
            S = np.cumsum(env > thr) * (hop / sr)
            total = float(S[-1]) if len(S) else 0.0
            if total <= 0.2:
                out[ln["id"]] = []
                continue
            words = ln["sub"].split()
            lens = np.array([len(w) + 1 for w in words], dtype=np.float64)
            fstart = (np.cumsum(lens) - lens) / lens.sum()
            wt = []
            for f0 in fstart:
                idx = int(np.searchsorted(S, f0 * total))
                wt.append(ln["start"] + min(idx * hop / sr, ln["dur"]))
            out[ln["id"]] = wt
        except Exception:
            out[ln["id"]] = []
    _WORD_T_CACHE = out
    return out

def draw_subtitle(frame, t):
    ln = active_line(t)
    if ln is None: return
    p = clamp01((t - ln["start"]) / max(0.1, ln["dur"]))
    a_in = ramp(t, ln["start"], ln["start"] + 0.18)
    a_out = 1 - ramp(t, ln["start"] + ln["dur"] - 0.18, ln["start"] + ln["dur"])
    alpha = min(a_in, a_out)
    if alpha <= 0.01: return
    words = ln["sub"].split()
    wt = _word_times_all().get(ln["id"])
    if wt and len(wt) == len(words):
        shown = max(1, min(len(words), sum(1 for x in wt if x <= t)))
    else:
        shown = max(1, int(len(words) * clamp01(p * 1.12)))
    text = " ".join(words[:shown])
    f = F('ExtraBold', 52)
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    lines = wrap_lines(text, f, 1520, tmp)
    lh = 68
    pill_w = int(max(tmp.textlength(x, font=f) for x in lines)) + 96
    pill_h = len(lines) * lh + 78
    px0 = CX - pill_w // 2
    py1 = int(RH * 0.912)
    py0 = py1 - pill_h
    d = ImageDraw.Draw(frame, "RGBA")
    col = SPK_COLOR[ln["speaker"]]
    rrect(d, [px0, py0, px0 + pill_w, py1], 34, fill=colA((8, 10, 18), 0.88 * alpha),
          outline=colA(col, alpha), width=4)
    ty = py0 + 34
    for x in lines:
        B.ctext(d, CX, ty, x, f, colA(INK, alpha))
        ty += lh
    # speaker name chip
    nm = ln["speaker"].upper()
    nf = F('SemiBold', 36)
    nw = int(tmp.textlength(nm, font=nf, )) + 56 if False else int(sum(tmp.textlength(c, font=nf) + 8 for c in nm)) + 48
    rrect(d, [px0 + 26, py0 - 26, px0 + 26 + nw, py0 + 30], 28, fill=colA((13, 16, 24), alpha),
          outline=colA(col, alpha), width=3)
    # tracked name centred
    xcur = px0 + 26 + 24
    for c in nm:
        d.text((xcur, py0 - 18), c, font=nf, fill=colA(col, alpha))
        xcur += d.textlength(c, font=nf) + 8

# ---------------------------------------------------------------- search phase
BTN_C = (VW // 2, 1400)
_TT = TYPE_T0
def draw_search(t):
    lay = Image.new("RGBA", (VW, VH), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay, "RGBA")
    paste_tl(lay, IDX_START, 8, 450)
    paste_tl(lay, H_SCAN, 4, 522)
    paste_tl(lay, SUB_SCAN, 6, 695)
    paste_tl(lay, LBL_UID, 8, 945)
    type_start = _TT + 0.2
    typing = type_start <= t < type_start + 3.2
    full = t >= type_start + 3.2
    border_a = 0.55 + 0.45 * ramp(t, _TT - 0.3, _TT + 0.5) if not full else 1.0
    if typing: border_a = 1.0
    rrect(d, [8, 1030, VW - 8, 1182], 28, fill=(7, 9, 16, 255),
          outline=colA(GOLD, border_a), width=5)
    n = 0
    if t >= type_start:
        n = min(10, int((t - type_start) / 0.30) + 1)
    f_dig = F('SemiBold', 76)
    cy_in = 1106
    if n == 0:
        d.text((56, cy_in), "Enter player UID", font=f_dig, fill=colA(MUTED, 0.85), anchor="lm")
    else:
        s = UID_STR[:n]
        last_t0 = type_start + (n - 1) * 0.30
        pop = 1.0 - clamp01((t - last_t0) / 0.22)
        if pop > 0.05 and n >= 1:
            d.text((56, cy_in), s[:-1], font=f_dig, fill=INK + (255,), anchor="lm")
            x_last = 56 + d.textlength(s[:-1], font=f_dig)
            f_pop = F('SemiBold', int(76 + 26 * pop))
            d.text((x_last, cy_in - 4 * pop), s[-1], font=f_pop, fill=GOLD_HI + (255,), anchor="lm")
        else:
            d.text((56, cy_in), s, font=f_dig, fill=INK + (255,), anchor="lm")
        x_c = 56 + d.textlength(s, font=f_dig) + 16
        ca = 1.0 if typing else (1.0 if (t % 1.0) < 0.55 else 0.25)
        d.rectangle([x_c, cy_in - 42, x_c + 7, cy_in + 42], fill=colA(GOLD, ca))
    paste_tc(lay, HINT_SCAN, VW // 2, 1225)
    if t > _TT + 3.2:
        ga = 0.30 + 0.18 * math.sin(t * 5.2)
        glow = GLOW_BIG.copy()
        glow.putalpha(glow.split()[3].point(lambda v: int(v * max(0.12, ga))))
        gl = glow.resize((2000, 520), Image.LANCZOS)
        lay.paste(gl, (VW // 2 - 1000, 1330 - 190), gl)
    press = 0.0
    if CLICK_T <= t < CLICK_T + 0.3:
        press = math.sin((t - CLICK_T) / 0.3 * math.pi) * 0.035
    paste_tc(lay, BTN_TILE, VW // 2, 1330, scale=1.0 - press)
    if CLICK_T <= t < CLICK_T + 1.1:
        for k in range(2):
            lt = (t - CLICK_T) - k * 0.18
            if lt <= 0: continue
            r = lt * 1050
            aa = max(0.0, 1 - lt / 1.05) * 200
            d.ellipse([BTN_C[0] - r * 1.85, BTN_C[1] - r * 0.52,
                       BTN_C[0] + r * 1.85, BTN_C[1] + r * 0.52],
                      outline=(255, 200, 110, int(aa)), width=6)
    # cursor
    c0 = _TT + 3.55
    if t > c0 - 0.3:
        p = clamp01((t - c0) / 0.85)
        e = ease_inout(p)
        start = (1520, 1580)
        end = (BTN_C[0] + 36, BTN_C[1] - 6)
        pos = (lerp(start[0], end[0], e), lerp(start[1], end[1], e))
        fade = ramp(t, c0 - 0.3, c0 + 0.1)
        if p < 1.0:
            tp = clamp01((t - 0.14 - c0) / 0.85); te = ease_inout(tp)
            tpos = (lerp(start[0], end[0], te), lerp(start[1], end[1], te))
            d.ellipse([tpos[0] - 9, tpos[1] - 9, tpos[0] + 9, tpos[1] + 9],
                      fill=colA(GOLD, 0.55 * fade))
        d.ellipse([pos[0] - 17, pos[1] - 17, pos[0] + 17, pos[1] + 17],
                  fill=colA((255, 255, 255), fade))
        d.ellipse([pos[0] - 27, pos[1] - 27, pos[0] + 27, pos[1] + 27],
                  outline=colA(GOLD, fade), width=5)
        if CLICK_T - 0.05 <= t < CLICK_T + 0.4:
            lt = t - (CLICK_T - 0.05)
            r = 30 + lt * 520
            d.ellipse([end[0] - r, end[1] - r, end[0] + r, end[1] + r],
                      outline=(255, 255, 255, int(max(0.0, 1 - lt / 0.45) * 230)), width=5)
    d.line([(240, 1580), (VW - 240, 1580)], fill=(255, 255, 255, 36), width=3)
    paste_tc(lay, NOTE_SCAN, VW // 2, 1620)
    return lay

# ---------------------------------------------------------------- profile phase
P_BANNER = 0
P_STATS_Y = 500
P_STATS = [(0, "LEVEL", 68, CLICK_T + 1.3), (570, "LIKES", 84210, CLICK_T + 1.75),
           (1140, "BADGES", 14, CLICK_T + 2.2)]
P_SEC03 = 800; P_RANKY = 1070; P_SEC02 = 1510; P_OVERY = 1790
P_SEC05 = 2600; P_GUILDY = 2850; P_CREDIT = 3340; P_NOTE = 3530
PROF_MAX = 3700 - VH

def reveal(t, t0, dur=0.7):
    p = clamp01((t - t0) / dur)
    e = ease_out(p)
    return e, (1 - e) * 36

def count_val(t, t0, dur, end):
    return end * ease_out(clamp01((t - t0) / dur))

def scroll_at(t):
    keys = [(CLICK_T, 0.0), (CLICK_T + 2.0, 40.0), (CLICK_T + 5.5, 750.0),
            (CLICK_T + 8.5, 1420.0), (CLICK_T + 11.5, 1780.0), (CLICK_T + 14.0, PROF_MAX)]
    if t <= keys[0][0]: return 0.0
    for (t0, s0), (t1, s1) in zip(keys, keys[1:]):
        if t0 <= t <= t1:
            return lerp(s0, s1, smooth((t - t0) / (t1 - t0)))
    return PROF_MAX

def _stat_tile(d, lay, t, x, label, end, t0, comma=False, sc=0.0):
    a, dy = reveal(t, t0)
    if a <= 0.01: return
    y = P_STATS_Y + dy - sc
    rrect(d, [x, y, x + 528, y + 250], 30, fill=colA((19, 23, 38), a),
          outline=colA((255, 255, 255), 0.10 * a + 0.02), width=2)
    v = count_val(t, t0 + 0.15, 1.4, end)
    vs = f"{int(round(v)):,}" if comma else f"{int(round(v))}"
    d.text((x + 264, y + 92), vs, font=F('ExtraBold', 88),
           fill=colA(INK if label != "LIKES" else GOLD, a), anchor="mm")
    paste_tc(lay, LBL_TILES[label], x + 264, y + 158, a)

def _rank_card(d, t, x, mode_name, rows, t0, sc=0.0):
    a, dy = reveal(t, t0, 0.5)
    if a <= 0.01: return
    yy = P_RANKY + dy - sc
    rrect(d, [x, yy, x + 813, yy + 380], 30, fill=colA((19, 23, 38), a),
          outline=colA((255, 255, 255), 0.10 * a + 0.02), width=2)
    d.text((x + 38, yy + 52), "COMPETITIVE / " + mode_name.upper(), font=F('SemiBold', 36),
           fill=colA(GOLD, a), anchor="lm")
    d.text((x + 38, yy + 112), mode_name, font=F('ExtraBold', 64),
           fill=colA(INK, a), anchor="lm")
    d.line([(x + 38, yy + 168), (x + 775, yy + 168)], fill=colA((255, 255, 255), 0.14 * a), width=3)
    for i, (lab, val) in enumerate(rows):
        ra, rdy = reveal(t, t0 + 0.3 + i * 0.42, 0.5)
        if ra <= 0.01: continue
        ry = yy + 228 + i * 62 + rdy
        d.text((x + 38, ry), lab, font=F('Medium', 42), fill=colA(MUTED, ra), anchor="lm")
        if lab == "Points":
            vv = count_val(t, t0 + 0.5 + i * 0.5, 1.1, val)
            vs = f"{int(round(vv)):,}"
        else:
            vs = f"{val:,}"
        d.text((x + 775, ry), vs, font=F('SemiBold', 54), fill=colA(INK, ra), anchor="rm")

OVERVIEW = [("Level", "68"), ("Likes", "84,210"), ("Badges", "14"),
            ("Experience", "2,029,703"), ("Region", "IND"), ("Season", "54")]

def draw_profile(t):
    lay = Image.new("RGBA", (VW, VH), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay, "RGBA")
    sc = scroll_at(t)
    top, bot = sc, sc + VH
    def vis(y, h=200):
        return y + h > top - 80 and y < bot + 80
    R = CLICK_T
    if vis(0, 800):
        a, _ = reveal(t, R + 0.30, 0.6)
        if a > 0.01:
            paste_tl(lay, BANNER_TILE, 0, -sc, a)
            sp = clamp01((t - (R + 0.9)) / 1.4)
            if 0 < sp < 1:
                shine = Image.new("RGBA", (VW, 210), (0, 0, 0, 0))
                sd = ImageDraw.Draw(shine)
                sx = -420 + sp * (VW + 840)
                sd.polygon([(sx, 210), (sx + 180, 0), (sx + 360, 0), (sx + 180, 210)],
                           fill=(255, 255, 255, 44))
                lay.paste(shine, (0, int(-sc)), BANNER_TILE.split()[3])
        asc = ease_out_back(ramp(t, R + 0.45, R + 1.3))
        if asc > 0.01:
            paste_tl(lay, AVATAR, 46, 150 - sc, min(1.0, asc), scale=max(0.05, asc))
            pa, _ = reveal(t, R + 1.0)
            if pa > 0.01:
                rrect(d, [126, 428 - sc, 310, 486 - sc], 29, fill=colA(GOLD, pa))
                d.text((218, 458 - sc), "LV 68", font=F('ExtraBold', 40),
                       fill=colA((26, 17, 4), pa), anchor="mm")
        na, ndy = reveal(t, R + 0.75)
        if na > 0.01:
            d.text((392, 272 - sc + ndy), PLAYER_NAME, font=F('ExtraBold', 100),
                   fill=colA(INK, na), anchor="lm")
            uid_s = "UID " + UID_STR
            d.text((394, 392 - sc + ndy), uid_s, font=F('SemiBold', 54),
                   fill=colA(GOLD, na), anchor="lm")
            uw = d.textlength(uid_s, font=F('SemiBold', 54))
            d.text((394 + uw + 6, 392 - sc + ndy), "  /  IND", font=F('SemiBold', 54),
                   fill=colA(MUTED, na), anchor="lm")
            cx0 = 394 + uw + 196
            rrect(d, [cx0, 366 - sc + ndy, cx0 + 34, 400 - sc + ndy], 8,
                  outline=colA(GOLD, na), width=4)
            rrect(d, [cx0 + 14, 380 - sc + ndy, cx0 + 48, 414 - sc + ndy], 8,
                  outline=colA(GOLD, na), width=4)
        sa, _ = reveal(t, R + 1.1)
        if sa > 0.01:
            paste_tl(lay, STAMP1, VW - 14 - STAMP1.width, 238 - sc, sa)
            paste_tl(lay, STAMP2, VW - 14 - STAMP2.width, 300 - sc, sa)
        for (x, label, end, t0) in P_STATS:
            if vis(P_STATS_Y, 280):
                _stat_tile(d, lay, t, x, label, end, t0, comma=(label == "LIKES"), sc=sc)
    if vis(P_SEC03, 900):
        a, dy = reveal(t, R + 4.6)
        if a > 0.01: paste_tl(lay, SEC_RANK, 0, P_SEC03 - sc + dy, a)
        _rank_card(d, t, 0, "Battle Royale",
                   [("Rank", 322), ("Max Rank", 322), ("Points", 4040)], R + 4.8, sc=sc)
        _rank_card(d, t, 855, "Clash Squad",
                   [("Rank", 309), ("Max Rank", 309), ("Points", 30)], R + 5.3, sc=sc)
    if vis(P_SEC02, 1100):
        a, dy = reveal(t, R + 8.4)
        if a > 0.01: paste_tl(lay, SEC_OVER, 0, P_SEC02 - sc + dy, a)
        for i, (lab, val) in enumerate(OVERVIEW):
            cx0 = (i % 2) * 855
            cy0 = P_OVERY + (i // 2) * 182
            if not vis(cy0, 160): continue
            ra, rdy = reveal(t, R + 8.55 + i * 0.25, 0.5)
            if ra <= 0.01: continue
            yy = cy0 - sc + rdy
            rrect(d, [cx0, yy, cx0 + 813, yy + 148], 26, fill=colA((19, 23, 38), ra),
                  outline=colA((255, 255, 255), 0.10 * ra + 0.02), width=2)
            tile = A.text_tile(lab.upper(), 'SemiBold', 36, GOLD, tracking=8)
            paste_tl(lay, tile, cx0 + 34, yy + 24, ra)
            d.text((cx0 + 36, yy + 96), val, font=F('ExtraBold', 62),
                   fill=colA(INK, ra), anchor="lm")
    if vis(P_SEC05, 1000):
        a, dy = reveal(t, R + 10.8)
        if a > 0.01: paste_tl(lay, SEC_GUILD, 0, P_SEC05 - sc + dy, a)
        ga, gdy = reveal(t, R + 11.2, 0.5)
        if ga > 0.01:
            yy = P_GUILDY - sc + gdy
            rrect(d, [0, yy, VW, yy + 470], 30, fill=colA((19, 23, 38), ga),
                  outline=colA((255, 255, 255), 0.10 * ga + 0.02), width=2)
            icx, icy = 120, yy + 105
            d.polygon([(icx, icy - 58), (icx + 58, icy), (icx, icy + 58), (icx - 58, icy)],
                      outline=colA(GOLD, ga), width=7)
            d.text((icx, icy), "B", font=F('ExtraBold', 56), fill=colA(GOLD, ga), anchor="mm")
            d.text((215, yy + 82), "BlazeZoneX Elite", font=F('ExtraBold', 70),
                   fill=colA(INK, ga), anchor="lm")
            d.text((217, yy + 150), "Guild information returned by the source",
                   font=F('Medium', 38), fill=colA(MUTED, ga), anchor="lm")
            d.line([(38, yy + 196), (VW - 38, yy + 196)], fill=colA((255, 255, 255), 0.14 * ga), width=3)
            for i, (lab, val) in enumerate([("Guild Level", "2"), ("Members", "26 / 40")]):
                ra, _ = reveal(t, R + 11.6 + i * 0.4)
                if ra <= 0.01: continue
                ry = yy + 248 + i * 84
                d.text((38, ry), lab, font=F('Medium', 44), fill=colA(MUTED, ra), anchor="lm")
                d.text((VW - 38, ry), val, font=F('SemiBold', 56), fill=colA(INK, ra), anchor="rm")
            bp = clamp01((t - (R + 12.2)) / 1.2)
            if bp > 0:
                bw = int((VW - 76) * 0.65 * ease_out(bp))
                rrect(d, [38, yy + 378, VW - 38, yy + 400], 11, fill=colA((255, 255, 255), 0.10))
                rrect(d, [38, yy + 378, 38 + bw, yy + 400], 11, fill=colA(GOLD, 0.95))
            ca, _ = reveal(t, R + 12.8)
            if ca > 0.01:
                d.text((38, yy + 434), "Captain UID", font=F('Medium', 42),
                       fill=colA(MUTED, ca), anchor="lm")
                d.text((VW - 38, yy + 434), UID_STR, font=F('SemiBold', 50),
                       fill=colA(GOLD, ca), anchor="rm")
    if vis(P_CREDIT, 240):
        ca, dy = reveal(t, R + 12.6)
        if ca > 0.01:
            yy = P_CREDIT - sc + dy
            rrect(d, [0, yy, VW, yy + 150], 26, fill=colA((19, 23, 38), ca),
                  outline=colA(VOLT, 0.35 * ca), width=3)
            d.ellipse([44, yy + 57, 80, yy + 93], fill=colA(VOLT, ca))
            d.text((104, yy + 76), "CREDIT SCORE", font=F('SemiBold', 44),
                   fill=colA(INK, ca), anchor="lm")
            vv = int(round(count_val(t, R + 12.85, 0.8, 100)))
            d.text((VW - 44, yy + 76), f"{vv} / 100", font=F('ExtraBold', 62),
                   fill=colA(VOLT, ca), anchor="rm")
    if vis(P_NOTE, 200):
        na, dy = reveal(t, R + 12.9, 0.6)
        if na > 0.01:
            paste_tc(lay, NOTE_END, VW // 2, P_NOTE - sc + dy, na)
    return lay

def hblur2(img, px):
    px = int(px)
    if px <= 1: return img
    w, h = img.size
    a = img.crop((px, 0, w, h)); b = img.crop((0, 0, w - px, h))
    out = img.copy(); out.paste(a, (0, 0)); out.paste(b, (px, 0))
    return Image.blend(img, out, 0.55)

def draw_content(t):
    if t < CLICK_T:
        return draw_search(t)
    if t < CLICK_T + 1.0:
        p = (t - CLICK_T) / 1.0
        u = ease_inout(p)
        a = draw_search(t)
        a = hblur2(a, int(20 * math.sin(math.pi * p)))
        return Image.blend(a, draw_profile(t), u)
    return draw_profile(t)

def panel_layer(t):
    lay = Image.new("RGBA", (PW + 2 * PAD, PH + 2 * PAD), (0, 0, 0, 0))
    lay.paste(SHADOW, (PAD - 170, PAD - 170), SHADOW)
    lay.paste(PANEL_BASE, (PAD, PAD), PANEL_BASE)
    content = draw_content(t)
    lay.paste(content, (PAD + 56, PAD + HEADER + 34), content)
    return lay

def paste_panel(frame, t):
    lay = panel_layer(t)
    s = ease_out_back(ramp(t, PANEL_T, PANEL_T + 1.3))
    a = ramp(t, PANEL_T, PANEL_T + 0.7)
    if CLICK_T <= t < CLICK_T + 0.7:
        s *= 1.0 + 0.022 * math.sin((t - CLICK_T) / 0.7 * math.pi)
    sc = max(0.05, s)
    if sc != 1.0:
        lay = lay.resize((max(8, int(lay.width * sc)), max(8, int(lay.height * sc))), Image.LANCZOS)
    if a < 0.999:
        lay.putalpha(lay.split()[3].point(lambda v: int(v * a)))
    cx, cy = CX, int(RH * 0.465)
    frame.paste(lay, (int(cx - lay.width / 2), int(cy - lay.height / 2)), lay)

def pop_chip(frame, tile, cx, y, t0, t, fade_out=None):
    p = ramp(t, t0, t0 + 0.55)
    if p <= 0.01: return
    s = ease_out_back(p)
    a = min(1.0, p * 1.6)
    if fade_out is not None: a *= 1.0 - ramp(t, fade_out, fade_out + 1.2)
    if a <= 0.01: return
    paste_tc(frame, tile, cx, y, alpha=a, scale=max(0.05, s))

# ---------------------------------------------------------------- scenes
BG_CACHE = {}
def bg(t, name="arena-hero-source.png", darken=0.62, z1=1.13):
    key = (name, darken)
    if key not in BG_CACHE:
        BG_CACHE[key] = A.cover_bg(name, darken, 0.5)
    return A.push_bg(BG_CACHE[key], t, 0, TOTAL, 1.0, z1, 0.5, 0.42).convert("RGBA")

def glow_center(frame, cx, cy, size, alpha, color="gold"):
    g = glow_for(color, size).copy()
    g.putalpha(g.split()[3].point(lambda v: int(v * alpha)))
    frame.paste(g, (int(cx - size / 2), int(cy - size / 2)), g)

def draw_paper_card(frame, t):
    if t < PAPER_T: return
    p = ramp(t, PAPER_T, PAPER_T + 1.15)
    e = ease_out_back(p)
    x = lerp(CX + 620, CX, ease_out(p))
    y = lerp(RH * 0.15, RH * 0.42, ease_out(p)) + math.sin(t * 2.0) * 10 * p
    rot = lerp(20, 0, ease_out(p)) + math.sin(t * 1.4) * 2 * p
    sc = 0.45 + 0.60 * e
    tile = PAPER_CARD.rotate(rot, resample=Image.BICUBIC, expand=True)
    paste_tc(frame, tile, x, y - tile.height * sc / 2, ramp(t, PAPER_T, PAPER_T + 0.25), scale=sc)

def scene_fight(t):
    frame = bg(t, darken=0.33, z1=1.16)
    glow_center(frame, 545, int(RH * 0.52), 1900, 0.30, "violet")
    glow_center(frame, 1615, int(RH * 0.52), 1900, 0.30, "gold")
    d = ImageDraw.Draw(frame, "RGBA")
    A.dust(d, t, 36, 0.8)
    bottom = int(RH * 0.965)
    host_draw(frame, "maya", 545, bottom, 2020, t, phase=0.0, lean=-1)
    host_draw(frame, "victor", 1615, bottom, 2020, t, phase=2.1, lean=1)
    sparks(frame, t)
    # VS badge
    p = ramp(t, 4.6, 5.15)
    if p > 0.01:
        a = ease_out(ramp(t, 4.6, 5.0)) * (1 - ramp(t, PAPER_T - 0.5, PAPER_T + 0.1))
        if a > 0.01:
            sc = ease_out_back(p) * (1 + 0.04 * math.sin(t * 5))
            paste_tc(frame, VS_BADGE, CX, int(RH * 0.38) - VS_BADGE.height * sc / 2, a, scale=sc)
            r = 190 * sc * (1 + 0.05 * math.sin(t * 5))
            cy0 = int(RH * 0.38)
            d.ellipse([CX - r, cy0 - r, CX + r, cy0 + r], outline=colA(GOLD, 0.5 * a), width=4)
    draw_paper_card(frame, t)
    draw_subtitle(frame, t)
    return frame

def scene_panel(t):
    frame = bg(t, darken=0.48)
    glow_center(frame, CX, int(RH * 0.465), 2500, 0.34 + 0.05 * math.sin(t * 1.7), "gold")
    d = ImageDraw.Draw(frame, "RGBA")
    A.dust(d, t, 30, 0.75)
    bottom = int(RH * 0.955)
    typing_exc = TYPE_T0 - 0.3 <= t < CLICK_T
    paste_panel(frame, t)
    host_draw(frame, "victor", 255, bottom, 1480, t, phase=2.1, lean=0, excited=typing_exc)
    host_draw(frame, "maya", 1875, bottom, 1480, t, phase=0.0, lean=0)
    pop_chip(frame, CHIP_SCAN, 405, 1005, TYPE_T0 + 0.6, t, fade_out=CLICK_T + 3.0)
    pop_chip(frame, CHIP_SRC, 1735, 1275, TYPE_T0 + 1.8, t, fade_out=CLICK_T + 3.2)
    pop_chip(frame, CHIP_LOGIN, 410, 1565, TYPE_T0 + 3.0, t, fade_out=CLICK_T + 3.4)
    pop_chip(frame, CHIP_LIKES, 1735, 835, CLICK_T + 4.0, t, fade_out=CLICK_T + 7.5)
    pop_chip(frame, CHIP_PTS, 430, 1765, CLICK_T + 5.2, t, fade_out=CLICK_T + 7.5)
    pop_chip(frame, CHIP_CREDIT, 1735, 1935, CLICK_T + 13.5, t)
    # stamp slam
    if STAMP_T - 0.05 <= t < STAMP_T + 2.0:
        lt = t - STAMP_T
        sc = ease_out_back(ramp(t, STAMP_T, STAMP_T + 0.35))
        a = ramp(t, STAMP_T, STAMP_T + 0.12) * (1 - ramp(t, STAMP_T + 1.25, STAMP_T + 1.95))
        if a > 0.01:
            tile = BIG_STAMP.rotate(-9, resample=Image.BICUBIC, expand=True)
            paste_tc(frame, tile, CX, int(RH * 0.60) - tile.height * sc / 2, a, scale=max(0.05, sc))
        if lt < 0.9:
            r = 200 + lt * 900
            d.ellipse([CX - r, int(RH * 0.60) - r * 0.4, CX + r, int(RH * 0.60) + r * 0.4],
                      outline=colA(GOLD, max(0.0, 0.65 * (1 - lt / 0.9))), width=6)
    if t > CLICK_T + 11:
        frame = A.zoom_frame(frame.convert("RGB"), 1.0 + 0.15 * smooth(ramp(t, CLICK_T + 11, FINALE_T))).convert("RGBA")
    draw_subtitle(frame, t)
    return frame

def scene_finale(t):
    frame = bg(t, darken=0.50)
    cy0 = int(RH * 0.44)
    glow_center(frame, CX, cy0, 2300, 0.46, "gold")
    d = ImageDraw.Draw(frame, "RGBA")
    A.dust(d, t, 36, 0.85)
    for t0 in (FINALE_T + 0.25, FINALE_T + 1.45):
        lt = t - t0
        if 0 <= lt < 1.5:
            r = 150 + lt * 620
            d.ellipse([CX - r, cy0 - r, CX + r, cy0 + r],
                      outline=colA(GOLD, max(0.0, 0.7 * (1 - lt / 1.5))), width=5)
    y = int(RH * 0.285)
    p = ramp(t, FINALE_T + 0.2, FINALE_T + 1.2)
    if p > 0.01:
        tile = A.text_tile("BLAZEZONEX PLAYER INTELLIGENCE", 'SemiBold', 46, GOLD, tracking=15)
        A.paste_tile(frame, tile, CX, y + (1 - ease_out(p)) * 36, alpha=ease_out(p))
    y += 100
    p = ramp(t, FINALE_T + 0.55, FINALE_T + 1.7)
    if p > 0.01:
        tile = A.text_tile("ONE UID.", 'ExtraBold', 252, INK)
        sc = min(1.0, (RW * 0.88) / tile.width)
        A.paste_tile(frame, tile, CX, y + (1 - ease_out(p)) * 44, alpha=ease_out(p), scale=sc)
    y += 335
    p = ramp(t, FINALE_T + 0.95, FINALE_T + 2.1)
    if p > 0.01:
        tile = A.text_tile("EVERY STAT.", 'ExtraBold', 252, GOLD)
        sc = min(1.0, (RW * 0.88) / tile.width)
        ty = y + (1 - ease_out(p)) * 48
        A.paste_tile(frame, tile, CX, ty, alpha=ease_out(p), scale=sc)
        sp = clamp01((t - (FINALE_T + 3.4)) / 1.1)
        if 0 < sp < 1:
            tw2 = int(tile.width * sc)
            hh = int(252 * 1.28 * sc)
            sx = CX - tw2 // 2 - 300 + sp * (tw2 + 600)
            poly = Image.new("L", (RW, RH), 0)
            pd = ImageDraw.Draw(poly)
            pd.polygon([(sx, ty + hh), (sx + 150, ty), (sx + 320, ty), (sx + 170, ty + hh)], fill=255)
            glyph = Image.new("L", (RW, RH), 0)
            glyph.paste(tile.split()[3].resize((tw2, int(tile.height * sc))), (int(CX - tw2 // 2), int(ty)))
            shine_mask = ImageChops.multiply(poly, glyph).point(lambda v: int(v * 0.55))
            frame.paste(Image.new("RGBA", (RW, RH), (255, 255, 255, 255)), (0, 0), shine_mask)
    y += 400
    p = ramp(t, FINALE_T + 1.9, FINALE_T + 3.0)
    if p > 0.01:
        e = ease_out(p)
        tile = wrap_tile("Level · Rank · Guild · Credit — straight from the source.",
                         'Medium', 50, MUTED, 1700)
        paste_tc(frame, tile, CX, y + (1 - e) * 30, e)
    p = ramp(t, FINALE_T + 2.6, FINALE_T + 3.6)
    if p > 0.01:
        e = ease_out(p)
        url = "blazezonex.vercel.app/intelligence"
        f = F('SemiBold', 52)
        tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
        uw = int(tmp.textlength(url, font=f)) + 150; ph = 106
        px0, py0 = CX - uw // 2, int(RH * 0.735)
        lay = Image.new("RGBA", (RW, RH), (0, 0, 0, 0))
        dd = ImageDraw.Draw(lay, "RGBA")
        rrect(dd, [px0, py0, px0 + uw, py0 + ph], ph // 2, fill=colA((13, 16, 24), e),
              outline=colA(GOLD, e), width=4)
        B.ctext(dd, CX, py0 + 27, url, f, colA(INK, e))
        frame.paste(lay, (0, 0), lay)
    # hosts flanking finale
    bottom = int(RH * 0.985)
    host_draw(frame, "maya", 330, bottom, 1250, t, phase=0.0, lean=-1)
    host_draw(frame, "victor", 1830, bottom, 1250, t, phase=2.1, lean=1)
    draw_subtitle(frame, t)
    return frame

def scene_slate(t):
    frame = bg(t, darken=0.55, z1=1.06)
    glow_center(frame, CX, int(RH * 0.44), 2000, 0.38, "gold")
    d = ImageDraw.Draw(frame, "RGBA")
    A.dust(d, t, 34, 0.8)
    p = ramp(t, SLATE_T, SLATE_T + 0.8)
    e = ease_out(p)
    y = int(RH * 0.36)
    tile = A.text_tile("PLAY FREE · NO ACCOUNT NEEDED", 'SemiBold', 44, GOLD, tracking=14)
    A.paste_tile(frame, tile, CX, y + (1 - e) * 34, alpha=e)
    y += 95
    tile = A.text_tile("BlazeZoneX", 'ExtraBold', 168, GOLD)
    A.paste_tile(frame, tile, CX, y + (1 - e) * 40, alpha=e)
    y += 250
    tile = A.text_tile("PLAYER INTELLIGENCE — NOW LIVE", 'Medium', 44, MUTED, tracking=12)
    A.paste_tile(frame, tile, CX, y + (1 - e) * 30, alpha=e)
    y += 105
    url = "blazezonex.vercel.app/intelligence"
    f = F('SemiBold', 54)
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    uw = int(tmp.textlength(url, font=f)) + 150; ph = 110
    px0, py0 = CX - uw // 2, y + (1 - e) * 30
    rrect(d, [px0, py0, px0 + uw, py0 + ph], ph // 2, fill=colA((13, 16, 24), e),
          outline=colA(GOLD, e), width=4)
    B.ctext(d, CX, py0 + 28, url, f, colA(INK, e))
    return frame

def morph(fa, fb, t, a, b):
    pp = clamp01((t - a) / (b - a))
    u = ease_inout(pp)
    za = A.zoom_frame(fa.convert("RGB"), 1.0 + 0.42 * A.ease_in(pp))
    zb = A.zoom_frame(fb.convert("RGB"), 1.38 - 0.38 * ease_out(pp))
    frame = Image.blend(za, zb, u)
    st = math.sin(math.pi * pp)
    if st > 0.05:
        frame = Image.blend(frame, A.zoom_frame(frame, 1.16), 0.5 * st)
    return frame

def render(t):
    a1, b1 = MORPH1
    a2, b2 = MORPH2
    if a1 <= t < b1:
        frame = morph(scene_fight(t), scene_panel(t), t, a1, b1).convert("RGBA")
        pp = clamp01((t - a1) / (b1 - a1))
        s = math.sin(math.pi * pp)
        if s > 0.03:
            tile = PAPER_CARD
            paste_tc(frame, tile, CX, int(RH * 0.42) - tile.height * (0.9 + 1.1 * s) / 2,
                     s, scale=0.9 + 1.1 * s)
    elif a2 <= t < b2:
        frame = morph(scene_panel(t), scene_finale(t), t, a2, b2)
    elif t < a1:
        frame = scene_fight(t).convert("RGB")
    elif t < a2:
        frame = scene_panel(t).convert("RGB")
    elif t < SLATE_T:
        frame = scene_finale(t).convert("RGB")
    else:
        frame = scene_slate(t).convert("RGB")
    if SLATE_T <= t < SLATE_T + 0.8:
        f1 = scene_finale(t).convert("RGB")
        f2 = scene_slate(t).convert("RGB")
        frame = Image.blend(f1, f2, ease_inout((t - SLATE_T) / 0.8))
    if t < 0.6:
        frame = Image.blend(Image.new("RGB", (RW, RH), (2, 3, 6)), frame, ramp(t, 0.0, 0.6))
    if t > TOTAL - 0.6:
        frame = Image.blend(frame, Image.new("RGB", (RW, RH), (2, 3, 6)), ramp(t, TOTAL - 0.6, TOTAL))
    if frame.mode != "RGB":
        frame = frame.convert("RGB")
    frame = ImageChops.multiply(frame, A.vignette())
    return frame

# ---------------------------------------------------------------- audio
def _load_wav(path):
    w = wave.open(path); sr = w.getframerate(); ch = w.getnchannels()
    a = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768.0
    if ch == 2: a = a.reshape(-1, 2)
    else: a = np.stack([a, a], axis=1)
    return a, sr

def _ss(u):
    u = np.clip(u, 0, 1)
    return u * u * (3 - 2 * u)

def build_audio():
    # music segment (Monody) — drop lands on CLICK_T by construction of SEG_START
    raw_mus = os.path.join(WORK, "music_raw.wav")
    r = subprocess.run([FF, "-y", "-v", "error", "-ss", str(SEG_START), "-t", str(TOTAL),
                        "-i", MONODY, "-vn", "-ac", "2", "-ar", str(SR), raw_mus],
                       capture_output=True, text=True)
    if r.returncode != 0: print(r.stderr[-2000:]); sys.exit(1)
    mus, _ = _load_wav(raw_mus)
    n = int(TOTAL * SR)
    if len(mus) < n: mus = np.pad(mus, ((0, n - len(mus)), (0, 0)))
    mus = mus[:n].copy()
    tt = np.arange(n) / SR
    # music gain envelope: fade in at MUS_IN, duck under dialogue, fade out tail
    g = np.zeros(n, dtype=np.float32)
    g[:] = 0.92 * _ss((tt - MUS_IN) / 1.2)
    for ln in LINES:
        if ln["start"] + ln["dur"] < MUS_IN: continue
        w0, w1 = ln["start"] - 0.15, ln["start"] + ln["dur"] + 0.12
        duck = 0.92 - 0.58 * (_ss((tt - w0) / 0.18) * (1 - _ss((tt - w1) / 0.18)))
        g = np.minimum(g, np.where((tt >= w0 - 0.01) & (tt <= w1 + 0.2), duck, g))
    tail = tt > TOTAL - 3.0
    g[tail] *= np.linspace(1.0, 0.05, int(tail.sum()))
    mix = mus * g[:, None]
    # voices (peak-normalised per line)
    for ln in LINES:
        v, _ = _load_wav(os.path.join(VOICES48, ln["wav"]))
        pk = np.abs(v).max()
        if pk > 1e-4: v = v * (1.25 / pk)  # hot pre-tanh: voices punch over ducked music
        s0 = int(ln["start"] * SR)
        e0 = min(n, s0 + len(v))
        mix[s0:e0] += v[:e0 - s0]
        print(f"voice {ln['id']} ({ln['speaker']}) at {ln['start']}s dur {ln['dur']}s", flush=True)
    rng = np.random.default_rng(7)
    # paper swoosh
    s0 = int(PAPER_T * SR); L = int(0.8 * SR)
    noise = rng.standard_normal(L).astype(np.float32)
    noise = np.convolve(noise, np.ones(17, dtype=np.float32) / 17, mode="same")
    env = (np.sin(np.pi * np.arange(L) / L) ** 2) * 0.5
    mix[s0:s0 + L] += (noise * env)[:, None] * np.array([1.0, 0.92], dtype=np.float32)
    # stamp thud
    s0 = int(STAMP_T * SR); L = int(0.5 * SR)
    th = np.sin(2 * np.pi * 58 * np.arange(L) / SR) * np.exp(-np.arange(L) / SR * 7) * 0.9
    mix[s0:s0 + L] += th[:, None]
    # master glue
    mix = np.tanh(mix * 1.02)
    pk = np.abs(mix).max() or 1.0
    mix *= 0.95 / pk
    raw = os.path.join(WORK, "mix_raw.wav")
    pcm = (np.clip(mix, -1, 1) * 32767).astype("<i2")
    with wave.open(raw, "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    r1 = subprocess.run([FF, "-hide_banner", "-i", raw,
                         "-af", "loudnorm=I=-12.5:TP=-1.4:LRA=11:print_format=json", "-f", "null", "-"],
                        capture_output=True, text=True)
    m = re.search(r'"input_i"\s*:\s*"([\-0-9.]+)".*?"input_tp"\s*:\s*"([\-0-9.]+)".*?"input_lra"\s*:\s*"([\-0-9.]+)".*?"input_thresh"\s*:\s*"([\-0-9.]+)".*?"target_offset"\s*:\s*"([\-0-9.]+)"', r1.stderr, re.S)
    mastered = os.path.join(WORK, "mastered.wav")
    if m:
        mi, mtp, mlra, mth, moff = m.groups()
        print(f"case mix loudnorm pass1: I={mi} TP={mtp} LRA={mlra}")
        af2 = (f"loudnorm=I=-12.5:TP=-1.4:LRA=11:measured_I={mi}:measured_TP={mtp}:"
               f"measured_LRA={mlra}:measured_thresh={mth}:offset={moff}:linear=true")
    else:
        af2 = "loudnorm=I=-12.5:TP=-1.4:LRA=11"
    r2 = subprocess.run([FF, "-y", "-v", "error", "-i", raw, "-af", af2, "-ar", str(SR), mastered],
                        capture_output=True, text=True)
    if r2.returncode != 0: print(r2.stderr[-2500:]); sys.exit(1)
    return mastered

# ---------------------------------------------------------------- build
def build(test=False):
    if test:
        times = [2.2, 7.0, 15.0, 19.0, 22.5, 25.0, 28.9, 30.5, 34.0, 38.0, 41.6, 44.5, 48.5, 53.5]
        tw, th = 540, 960
        rows = (len(times) + 2) // 3
        sheet = Image.new("RGB", (tw * 3, th * rows), (18, 18, 18))
        for i, t in enumerate(times):
            fr = render(t)
            sheet.paste(fr.resize((tw, th)), ((i % 3) * tw, (i // 3) * th))
            print(f"test frame t={t} done", flush=True)
        out = os.path.join(CASE, "contact-sheet-case.png")
        sheet.save(out)
        print("test sheet saved", out, flush=True)
        return
    mastered = build_audio()
    vonly = os.path.join(WORK, "video_only.mp4")
    enc_log = open(os.path.join(WORK, "encode.log"), "w")
    cmd = [FF, "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{RW}x{RH}", "-r", str(FPS), "-i", "-",
           "-an", "-c:v", "libx264", "-preset", "faster", "-crf", "18",
           "-maxrate", "14000k", "-bufsize", "28000k", "-pix_fmt", "yuv420p", vonly]  # capped <100MiB for GitHub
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
    r = subprocess.run([FF, "-y", "-v", "error", "-i", vonly, "-i", mastered,
                        "-map", "0:v", "-map", "1:a", "-af", "volume=-1dB",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "256k",
                        "-movflags", "+faststart", OUT], capture_output=True, text=True)
    if r.returncode != 0: print(r.stderr[-2500:]); sys.exit(1)
    print("FINAL", OUT, os.path.getsize(OUT) / 1e6, "MB")

if __name__ == "__main__":
    build(test=len(sys.argv) > 1 and sys.argv[1] == "test")
