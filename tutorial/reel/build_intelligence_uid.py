# -*- coding: utf-8 -*-
"""BlazeZoneX Player Intelligence reel — 2160x3840 (4K portrait), exactly 40.0s, 30fps.

Sells the real /intelligence feature (public/app.js + server.mjs): "Know the
player." — Initialize a scan by Free Fire UID, then the returned profile:
identity, rank intelligence, overview, guild, credit score. Demo player uses
the repo's own sanitized fixture values (UID 2808126484, LV66, 62,934 likes,
BR 322 / 4,040 pts, CS 309 / 30 pts, guild Lv2 26/40, credit 100). No invented
match/win/kill stats — exactly like the real page's honesty note.

Audio: original phonk synth score (phonk_synth_audio, 105 BPM, drop at 12.0s
= the INITIALIZE SCAN click), loudnorm -11 LUFS house master.
Encode: libx264 medium, CRF16, maxrate 16000k (house spec).
"""
import os, sys, math, subprocess, re

BASE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE)
sys.path.insert(0, os.path.join(os.path.dirname(BASE), "ultra"))
import build_ad_dive as A
import build_ultra as B
import build_web_reel as W
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import numpy as np

RW, RH, FPS = A.RW, A.RH, A.FPS
CX = A.CX
TOTAL = 40.0
GOLD, GOLD_HI, AMBER = A.GOLD, A.GOLD_HI, A.AMBER
INK, MUTED, DIM, VOLT, CYAN = A.INK, A.MUTED, A.DIM, A.VOLT, A.CYAN
FF = B.FF
SR = B.SR
WORK = os.path.join(BASE, "intelligence", "work")
os.makedirs(WORK, exist_ok=True)
OUT = os.path.join(os.path.dirname(BASE), "blazezonex-player-intelligence-ad-40s-4k.mp4")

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
    """Horizontal (or vertical) multi-stop gradient RGBA tile, rounded mask."""
    xs = np.linspace(0, 1, w)
    img = np.zeros((h, w, 3), dtype=np.uint8)
    stops = np.linspace(0, 1, len(cols))
    for ch in range(3):
        vals = [c[ch] for c in cols]
        img[:, :, ch] = np.interp(xs, stops, vals).astype(np.uint8)[None, :]
    if vertical:
        img = img.transpose(1, 0, 2)[::-1].copy()
        img = np.repeat(img[:1], h, axis=0) if False else img
    im = Image.fromarray(img, "RGB").convert("RGBA")
    mask = Image.new("L", (w, h), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=255)
    if top_round_only:
        md.rectangle([0, h // 2, w - 1, h - 1], fill=255)
    im.putalpha(mask)
    return im

def wrap_tile(text, weight, size, color, maxw, leading=1.32):
    f = F(weight, size)
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    lines, cur = [], ""
    for word in text.split():
        trial = (cur + " " + word).strip()
        if tmp.textlength(trial, font=f) <= maxw or not cur:
            cur = trial
        else:
            lines.append(cur); cur = word
    if cur: lines.append(cur)
    lh = int(size * leading)
    tw = int(max(tmp.textlength(ln, font=f) for ln in lines)) + 8
    tile = Image.new("RGBA", (tw, lh * len(lines) + size // 3), (0, 0, 0, 0))
    d = ImageDraw.Draw(tile)
    for i, ln in enumerate(lines):
        d.text((4, i * lh), ln, font=f, fill=color + (255,))
    return tile

# ---------------------------------------------------------------- static tiles
PW, PH, HEADER = 1780, 2060, 132
PAD = 110
VW = PW - 112            # inner content width  (1668)
VH = PH - HEADER - 78    # inner content height (1850)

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
    # header bar
    d.rectangle([3, 3, PW - 3, HEADER], fill=(17, 21, 36, 255))
    d.rectangle([3, 3, PW - 3, HEADER], outline=colA(GOLD, 0.45), width=3)
    d.line([(8, HEADER), (PW - 8, HEADER)], fill=colA(GOLD, 0.30), width=3)
    # traffic dots
    for i, c in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]):
        x = 52 + i * 46
        d.ellipse([x - 13, HEADER // 2 - 13, x + 13, HEADER // 2 + 13], fill=c + (225,))
    # url pill
    ux0, uy0, ux1, uy1 = 200, HEADER // 2 - 33, 1210, HEADER // 2 + 33
    rrect(d, [ux0, uy0, ux1, uy1], 33, fill=(8, 10, 18, 255), outline=(255, 255, 255, 34), width=2)
    d.ellipse([ux0 + 30, HEADER // 2 - 9, ux0 + 48, HEADER // 2 + 9], fill=GOLD + (255,))
    d.text((ux0 + 68, HEADER // 2), "blazezonex.vercel.app/intelligence",
           font=F('SemiBold', 40), fill=colA(MUTED, 1.0), anchor="lm")
    # stamp right
    stamp = "PAPER / INTELLIGENCE"
    tw = tracked_w(d, stamp, F('SemiBold', 34), 8)
    B.tracked(d, PW - 52 - tw, HEADER // 2 - 20, stamp, F('SemiBold', 34), GOLD + (255,), tr=8)
    # inner viewport bg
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
CHIP_LIKES = make_chip("62,934 LIKES", GOLD, -3)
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

# ---------------------------------------------------------------- helpers
def reveal(t, t0, dur=0.7):
    p = clamp01((t - t0) / dur)
    e = ease_out(p)
    return e, (1 - e) * 36

def count_val(t, t0, dur, end):
    p = clamp01((t - t0) / dur)
    return end * ease_out(p)

def scroll_at(t):
    keys = [(13.0, 0.0), (16.5, 40.0), (20.0, 720.0), (23.5, 1380.0),
            (27.0, 1760.0), (32.0, PROF_MAX)]
    if t <= keys[0][0]: return 0.0
    for (t0, s0), (t1, s1) in zip(keys, keys[1:]):
        if t0 <= t <= t1:
            return lerp(s0, s1, smooth((t - t0) / (t1 - t0)))
    return PROF_MAX

# profile content layout (y in scroll-canvas coords)
P_BANNER = 0
P_STATS = [(0, "LEVEL", 66, 13.3), (570, "LIKES", 62934, 13.75), (1140, "BADGES", 11, 14.2)]
P_SEC03 = 800
P_RANKY = 1070
P_SEC02 = 1510
P_OVERY = 1790
P_SEC05 = 2600
P_GUILDY = 2850
P_CREDIT = 3340
P_NOTE = 3530
PROF_MAX = 3700 - VH

# ---------------------------------------------------------------- search phase
UID_STR = "2808126484"
BTN_C = (VW // 2, 1400)

def draw_search(t):
    lay = Image.new("RGBA", (VW, VH), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay, "RGBA")
    paste_tl(lay, IDX_START, 8, 450)
    paste_tl(lay, H_SCAN, 4, 522)
    paste_tl(lay, SUB_SCAN, 6, 695)
    paste_tl(lay, LBL_UID, 8, 945)
    # input box
    typing = 6.3 <= t < 9.8
    full = t >= 9.8
    border_a = 0.55 + 0.45 * ramp(t, 6.0, 6.8) if not full else 1.0
    if typing: border_a = 1.0
    rrect(d, [8, 1030, VW - 8, 1182], 28, fill=(7, 9, 16, 255),
          outline=colA(GOLD, border_a), width=5)
    n = 0
    if t >= 6.3:
        n = min(10, int((t - 6.3) / 0.34) + 1)
    f_dig = F('SemiBold', 76)
    cy_in = 1106
    if n == 0:
        d.text((56, cy_in), "Enter player UID", font=f_dig, fill=colA(MUTED, 0.85), anchor="lm")
    else:
        s = UID_STR[:n]
        # pop on the newest digit
        last_t0 = 6.3 + (n - 1) * 0.34
        pop = 1.0 - clamp01((t - last_t0) / 0.22)
        if pop > 0.05 and n >= 1:
            d.text((56, cy_in), s[:-1], font=f_dig, fill=INK + (255,), anchor="lm")
            x_last = 56 + d.textlength(s[:-1], font=f_dig)
            f_pop = F('SemiBold', int(76 + 26 * pop))
            d.text((x_last, cy_in - 4 * pop), s[-1], font=f_pop, fill=GOLD_HI + (255,), anchor="lm")
        else:
            d.text((56, cy_in), s, font=f_dig, fill=INK + (255,), anchor="lm")
        # caret
        x_c = 56 + d.textlength(s, font=f_dig) + 16
        if typing:
            ca = 1.0
        else:
            ca = 1.0 if (t % 1.0) < 0.55 else 0.25
        d.rectangle([x_c, cy_in - 42, x_c + 7, cy_in + 42], fill=colA(GOLD, ca))
    paste_tc(lay, HINT_SCAN, VW // 2, 1225)
    # button glow + button
    if t > 9.4:
        ga = 0.30 + 0.18 * math.sin(t * 5.2)
        glow = GLOW_BIG.copy()
        glow.putalpha(glow.split()[3].point(lambda v: int(v * max(0.12, ga))))
        gl = glow.resize((2000, 520), Image.LANCZOS)
        lay.paste(gl, (VW // 2 - 1000, 1330 - 190), gl)
    press = 0.0
    if 12.0 <= t < 12.3:
        press = math.sin((t - 12.0) / 0.3 * math.pi) * 0.035
    paste_tc(lay, BTN_TILE, VW // 2, 1330, scale=1.0 - press)
    # click ripples
    if 12.0 <= t < 13.1:
        for k in range(2):
            lt = (t - 12.0) - k * 0.18
            if lt <= 0: continue
            r = lt * 1050
            aa = max(0.0, 1 - lt / 1.05) * 200
            d.ellipse([BTN_C[0] - r * 1.85, BTN_C[1] - r * 0.52,
                       BTN_C[0] + r * 1.85, BTN_C[1] + r * 0.52],
                      outline=(255, 200, 110, int(aa)), width=6)
    # cursor
    if t > 10.2:
        p = clamp01((t - 10.7) / 1.2)
        e = ease_inout(p)
        start = (1520, 1580)
        end = (BTN_C[0] + 36, BTN_C[1] - 6)
        pos = (lerp(start[0], end[0], e), lerp(start[1], end[1], e))
        if p < 1.0:
            tp = clamp01((t - 0.14 - 10.7) / 1.2); te = ease_inout(tp)
            tpos = (lerp(start[0], end[0], te), lerp(start[1], end[1], te))
            d.ellipse([tpos[0] - 9, tpos[1] - 9, tpos[0] + 9, tpos[1] + 9],
                      fill=colA(GOLD, 0.55))
        d.ellipse([pos[0] - 17, pos[1] - 17, pos[0] + 17, pos[1] + 17],
                  fill=(255, 255, 255, 255))
        d.ellipse([pos[0] - 27, pos[1] - 27, pos[0] + 27, pos[1] + 27],
                  outline=GOLD + (255,), width=5)
        if 11.9 <= t < 12.35:
            lt = t - 11.9
            r = 30 + lt * 520
            d.ellipse([end[0] - r, end[1] - r, end[0] + r, end[1] + r],
                      outline=(255, 255, 255, int(max(0.0, 1 - lt / 0.45) * 230)), width=5)
    # divider + source note
    d.line([(240, 1580), (VW - 240, 1580)], fill=(255, 255, 255, 36), width=3)
    paste_tc(lay, NOTE_SCAN, VW // 2, 1620)
    return lay

# ---------------------------------------------------------------- profile phase
def _stat_tile(d, lay, t, x, label, end, t0, comma=False, sc=0.0):
    a, dy = reveal(t, t0)
    if a <= 0.01: return
    y = P_STATS_Y + dy - sc
    rrect(d, [x, y, x + 528, y + 250], 30, fill=colA((19, 23, 38), a),
          outline=colA((255, 255, 255), 0.10 * a + 0.02), width=2)
    v = count_val(t, t0 + 0.15, 1.5, end)
    vs = f"{int(round(v)):,}" if comma else f"{int(round(v))}"
    d.text((x + 264, y + 92), vs, font=F('ExtraBold', 92),
           fill=colA(INK if label != "LIKES" else GOLD, a), anchor="mm")
    paste_tc(lay, LBL_TILES[label], x + 264, y + 158, a)

P_STATS_Y = 500

def _rank_card(d, t, x, mode_idx, mode_name, rows, t0, sc=0.0):
    y = P_RANKY
    a, dy = reveal(t, t0)
    if a <= 0.01: return
    yy = y + dy - sc
    rrect(d, [x, yy, x + 813, yy + 380], 30, fill=colA((19, 23, 38), a),
          outline=colA((255, 255, 255), 0.10 * a + 0.02), width=2)
    d.text((x + 38, yy + 52), "COMPETITIVE / " + mode_name.upper(), font=F('SemiBold', 36),
           fill=colA(GOLD, a), anchor="lm")
    # tracked gold label drawn plain (tracking via tiles not needed at this size)
    d.text((x + 38, yy + 112), mode_name, font=F('ExtraBold', 64),
           fill=colA(INK, a), anchor="lm")
    d.line([(x + 38, yy + 168), (x + 775, yy + 168)], fill=colA((255, 255, 255), 0.14 * a), width=3)
    for i, (lab, val) in enumerate(rows):
        ra, rdy = reveal(t, t0 + 0.35 + i * 0.55)
        if ra <= 0.01: continue
        ry = yy + 228 + i * 62 + rdy
        d.text((x + 38, ry), lab, font=F('Medium', 42), fill=colA(MUTED, ra), anchor="lm")
        if lab == "Points":
            vv = count_val(t, t0 + 0.5 + i * 0.55, 1.3, val)
            vs = f"{int(round(vv)):,}"
        else:
            vs = f"{val:,}"
        d.text((x + 775, ry), vs, font=F('SemiBold', 54), fill=colA(INK, ra), anchor="rm")

OVERVIEW = [("Level", "66"), ("Likes", "62,934"), ("Badges", "11"),
            ("Experience", "2,029,703"), ("Region", "IND"), ("Season", "54")]

def draw_profile(t):
    lay = Image.new("RGBA", (VW, VH), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay, "RGBA")
    sc = scroll_at(t)
    top, bot = sc, sc + VH
    def vis(y, h=200):
        return y + h > top - 80 and y < bot + 80
    # ---- identity block
    if vis(0, 800):
        a, _ = reveal(t, 12.30, 0.6)
        if a > 0.01:
            paste_tl(lay, BANNER_TILE, 0, -sc, a)
            # shine sweep across banner
            sp = clamp01((t - 13.2) / 1.4)
            if 0 < sp < 1:
                shine = Image.new("RGBA", (VW, 210), (0, 0, 0, 0))
                sd = ImageDraw.Draw(shine)
                sx = -420 + sp * (VW + 840)
                sd.polygon([(sx, 210), (sx + 180, 0), (sx + 360, 0), (sx + 180, 210)],
                           fill=(255, 255, 255, 44))
                lay.paste(shine, (0, int(-sc)), BANNER_TILE.split()[3])
        asc = ease_out_back(ramp(t, 12.45, 13.3))
        if asc > 0.01:
            paste_tl(lay, AVATAR, 46, 150 - sc, min(1.0, asc), scale=max(0.05, asc))
            # LV pill
            pa, _ = reveal(t, 13.0)
            if pa > 0.01:
                rrect(d, [126, 428 - sc, 310, 486 - sc], 29, fill=colA(GOLD, pa))
                d.text((218, 458 - sc), "LV 66", font=F('ExtraBold', 40),
                       fill=colA((26, 17, 4), pa), anchor="mm")
        na, ndy = reveal(t, 12.75)
        if na > 0.01:
            d.text((392, 272 - sc + ndy), "BlazeFang", font=F('ExtraBold', 100),
                   fill=colA(INK, na), anchor="lm")
            uid_s = "UID 2808126484"
            d.text((394, 392 - sc + ndy), uid_s, font=F('SemiBold', 54),
                   fill=colA(GOLD, na), anchor="lm")
            uw = d.textlength(uid_s, font=F('SemiBold', 54))
            d.text((394 + uw + 6, 392 - sc + ndy), "  /  IND", font=F('SemiBold', 54),
                   fill=colA(MUTED, na), anchor="lm")
            # copy icon
            cx0 = 394 + uw + 150
            rrect(d, [cx0, 366 - sc + ndy, cx0 + 34, 400 - sc + ndy], 8,
                  outline=colA(GOLD, na), width=4)
            rrect(d, [cx0 + 14, 380 - sc + ndy, cx0 + 48, 414 - sc + ndy], 8,
                  outline=colA(GOLD, na), width=4)
        sa, _ = reveal(t, 13.10)
        if sa > 0.01:
            paste_tl(lay, STAMP1, VW - 14 - STAMP1.width, 238 - sc, sa)
            paste_tl(lay, STAMP2, VW - 14 - STAMP2.width, 300 - sc, sa)
        # stat tiles
        for (x, label, end, t0) in P_STATS:
            if vis(P_STATS_Y, 280):
                _stat_tile(d, lay, t, x, label, end, t0, comma=(label == "LIKES"), sc=sc)
    # ---- 03 rank intelligence
    if vis(P_SEC03, 900):
        a, dy = reveal(t, 16.8)
        if a > 0.01: paste_tl(lay, SEC_RANK, 0, P_SEC03 - sc + dy, a)
        _rank_card(d, t, 0, "BR", "Battle Royale",
                   [("Rank", 322), ("Max Rank", 322), ("Points", 4040)], 17.3, sc=sc)
        _rank_card(d, t, 855, "CS", "Clash Squad",
                   [("Rank", 309), ("Max Rank", 309), ("Points", 30)], 17.9, sc=sc)
    # ---- 02 overview
    if vis(P_SEC02, 1100):
        a, dy = reveal(t, 20.6)
        if a > 0.01: paste_tl(lay, SEC_OVER, 0, P_SEC02 - sc + dy, a)
        for i, (lab, val) in enumerate(OVERVIEW):
            cx0 = (i % 2) * 855
            cy0 = P_OVERY + (i // 2) * 182
            if not vis(cy0, 160): continue
            ra, rdy = reveal(t, 21.0 + i * 0.35)
            if ra <= 0.01: continue
            yy = cy0 - sc + rdy
            rrect(d, [cx0, yy, cx0 + 813, yy + 148], 26, fill=colA((19, 23, 38), ra),
                  outline=colA((255, 255, 255), 0.10 * ra + 0.02), width=2)
            tile = A.text_tile(lab.upper(), 'SemiBold', 36, GOLD, tracking=8)
            paste_tl(lay, tile, cx0 + 34, yy + 24, ra)
            d.text((cx0 + 36, yy + 96), val, font=F('ExtraBold', 62),
                   fill=colA(INK, ra), anchor="lm")
    # ---- 05 guild
    if vis(P_SEC05, 1000):
        a, dy = reveal(t, 23.9)
        if a > 0.01: paste_tl(lay, SEC_GUILD, 0, P_SEC05 - sc + dy, a)
        ga, gdy = reveal(t, 24.3)
        if ga > 0.01:
            yy = P_GUILDY - sc + gdy
            rrect(d, [0, yy, VW, yy + 470], 30, fill=colA((19, 23, 38), ga),
                  outline=colA((255, 255, 255), 0.10 * ga + 0.02), width=2)
            # guild diamond icon
            icx, icy = 120, yy + 105
            d.polygon([(icx, icy - 58), (icx + 58, icy), (icx, icy + 58), (icx - 58, icy)],
                      outline=colA(GOLD, ga), width=7)
            d.text((icx, icy), "B", font=F('ExtraBold', 56), fill=colA(GOLD, ga), anchor="mm")
            d.text((215, yy + 82 + gdy * 0), "BlazeZoneX Elite", font=F('ExtraBold', 70),
                   fill=colA(INK, ga), anchor="lm")
            d.text((217, yy + 150), "Guild information returned by the source",
                   font=F('Medium', 38), fill=colA(MUTED, ga), anchor="lm")
            d.line([(38, yy + 196), (VW - 38, yy + 196)], fill=colA((255, 255, 255), 0.14 * ga), width=3)
            rows_g = [("Guild Level", "2"), ("Members", "26 / 40")]
            for i, (lab, val) in enumerate(rows_g):
                ra, _ = reveal(t, 24.8 + i * 0.4)
                if ra <= 0.01: continue
                ry = yy + 248 + i * 84
                d.text((38, ry), lab, font=F('Medium', 44), fill=colA(MUTED, ra), anchor="lm")
                d.text((VW - 38, ry), val, font=F('SemiBold', 56), fill=colA(INK, ra), anchor="rm")
            # members bar
            bp = clamp01((t - 25.4) / 1.4)
            if bp > 0:
                bw = int((VW - 76) * 0.65 * ease_out(bp))
                rrect(d, [38, yy + 378, VW - 38, yy + 400], 11, fill=colA((255, 255, 255), 0.10))
                rrect(d, [38, yy + 378, 38 + bw, yy + 400], 11, fill=colA(GOLD, 0.95))
            # captain pill
            ca, _ = reveal(t, 26.2)
            if ca > 0.01:
                d.text((38, yy + 434), "Captain UID", font=F('Medium', 42),
                       fill=colA(MUTED, ca), anchor="lm")
                cap = "2808126484"
                d.text((VW - 38, yy + 434), cap, font=F('SemiBold', 50),
                       fill=colA(GOLD, ca), anchor="rm")
    # ---- 12 credit strip
    if vis(P_CREDIT, 240):
        ca, dy = reveal(t, 26.9)
        if ca > 0.01:
            yy = P_CREDIT - sc + dy
            rrect(d, [0, yy, VW, yy + 150], 26, fill=colA((19, 23, 38), ca),
                  outline=colA(VOLT, 0.35 * ca), width=3)
            d.ellipse([44, yy + 57, 80, yy + 93], fill=colA(VOLT, ca))
            d.text((104, yy + 76), "CREDIT SCORE", font=F('SemiBold', 44),
                   fill=colA(INK, ca), anchor="lm")
            vv = int(round(count_val(t, 27.2, 1.1, 100)))
            d.text((VW - 44, yy + 76), f"{vv} / 100", font=F('ExtraBold', 62),
                   fill=colA(VOLT, ca), anchor="rm")
    # ---- honesty note
    if vis(P_NOTE, 200):
        na, dy = reveal(t, 28.3, 0.9)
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
    if t < 12.0:
        return draw_search(t)
    if t < 13.0:
        p = (t - 12.0) / 1.0
        u = ease_inout(p)
        a = draw_search(t)
        a = hblur2(a, int(20 * math.sin(math.pi * p)))
        b = draw_profile(t)
        return Image.blend(a, b, u)
    return draw_profile(t)

def panel_layer(t):
    """Full panel (shadow+base+content) as one RGBA layer."""
    LW, LH = PW + 2 * PAD, PH + 2 * PAD
    lay = Image.new("RGBA", (LW, LH), (0, 0, 0, 0))
    lay.paste(SHADOW, (PAD - 170, PAD - 170), SHADOW)
    lay.paste(PANEL_BASE, (PAD, PAD), PANEL_BASE)
    content = draw_content(t)
    lay.paste(content, (PAD + 56, PAD + HEADER + 34), content)
    return lay

def paste_panel(frame, t):
    lay = panel_layer(t)
    # entrance
    s = ease_out_back(ramp(t, 5.0, 6.3))
    a = ramp(t, 5.0, 5.7)
    # click pulse at 12.0
    if 12.0 <= t < 12.7:
        s *= 1.0 + 0.022 * math.sin((t - 12.0) / 0.7 * math.pi)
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

def glow_center(frame, t, cx, cy, size, alpha):
    g = GLOW_BIG.resize((size, size), Image.LANCZOS)
    g.putalpha(g.split()[3].point(lambda v: int(v * alpha)))
    frame.paste(g, (int(cx - size / 2), int(cy - size / 2)), g)

def scene_hook(t):
    frame = bg(t)
    cy0 = int(RH * 0.42)
    glow_center(frame, t, CX, cy0, 2100, 0.42)
    d = ImageDraw.Draw(frame, "RGBA")
    r1 = 640 + 26 * math.sin(t * 2.1)
    d.ellipse([CX - r1, cy0 - r1, CX + r1, cy0 + r1], outline=colA(GOLD, 0.55), width=5)
    r2 = r1 + 165
    d.ellipse([CX - r2, cy0 - r2, CX + r2, cy0 + r2], outline=colA(GOLD, 0.22), width=4)
    A.dust(d, t, 40, 0.85)
    y = int(RH * 0.225)
    p = ramp(t, 0.25, 1.35)
    if p > 0.01:
        tile = A.text_tile("BLAZEZONEX  ·  PLAYER INTELLIGENCE", 'SemiBold', 48, GOLD, tracking=16)
        A.paste_tile(frame, tile, CX, y + (1 - ease_out(p)) * 40, alpha=ease_out(p))
    y += 105
    p = ramp(t, 0.55, 1.7)
    if p > 0.01:
        tile = A.text_tile("KNOW EVERY", 'ExtraBold', 215, INK)
        sc = min(1.0, (RW * 0.88) / tile.width)
        A.paste_tile(frame, tile, CX, y + (1 - ease_out(p)) * 46, alpha=ease_out(p), scale=sc)
    y += 285
    p = ramp(t, 0.95, 2.2)
    if p > 0.01:
        tile = A.text_tile("LEGEND.", 'ExtraBold', 300, GOLD)
        sc = min(1.0, (RW * 0.88) / tile.width)
        A.paste_tile(frame, tile, CX, y + (1 - ease_out(p)) * 50, alpha=ease_out(p), scale=sc)
    y += 430
    p = ramp(t, 1.7, 2.9)
    if p > 0.01:
        e = ease_out(p)
        rw_ = int(RW * 0.30 * e)
        d.rectangle([CX - rw_ // 2, y, CX + rw_ // 2, y + 6], fill=colA(GOLD, 0.9 * e))
        tile = A.text_tile("BY UID. IN SECONDS.", 'Medium', 52, MUTED, tracking=13)
        A.paste_tile(frame, tile, CX, y + 46 + (1 - e) * 28, alpha=e)
    return frame

def scene_panel(t):
    frame = bg(t)
    glow_center(frame, t, CX, int(RH * 0.465), 2500, 0.34 + 0.05 * math.sin(t * 1.7))
    d = ImageDraw.Draw(frame, "RGBA")
    A.dust(d, t, 34, 0.8)
    paste_panel(frame, t)
    # search-phase side chips
    pop_chip(frame, CHIP_SCAN, 405, 1005, 7.5, t, fade_out=19.5)
    pop_chip(frame, CHIP_SRC, 1735, 1275, 8.7, t, fade_out=19.5)
    pop_chip(frame, CHIP_LOGIN, 410, 1565, 9.9, t, fade_out=19.5)
    # burst chips during deep-zoom finale of panel act
    pop_chip(frame, CHIP_LIKES, 1735, 835, 30.8, t)
    pop_chip(frame, CHIP_PTS, 430, 1765, 31.7, t)
    pop_chip(frame, CHIP_CREDIT, 1735, 1935, 32.6, t)
    if t > 28.0:
        frame = A.zoom_frame(frame.convert("RGB"), 1.0 + 0.15 * smooth(ramp(t, 28.0, 34.0))).convert("RGBA")
    return frame

def scene_finale(t):
    frame = bg(t, darken=0.50)
    cy0 = int(RH * 0.44)
    glow_center(frame, t, CX, cy0, 2300, 0.46)
    d = ImageDraw.Draw(frame, "RGBA")
    A.dust(d, t, 40, 0.85)
    # expanding rings
    for t0 in (35.15, 36.35):
        lt = t - t0
        if 0 <= lt < 1.5:
            r = 150 + lt * 620
            d.ellipse([CX - r, cy0 - r, CX + r, cy0 + r],
                      outline=colA(GOLD, max(0.0, 0.7 * (1 - lt / 1.5))), width=5)
    y = int(RH * 0.285)
    p = ramp(t, 34.2, 35.2)
    if p > 0.01:
        tile = A.text_tile("BLAZEZONEX PLAYER INTELLIGENCE", 'SemiBold', 46, GOLD, tracking=15)
        A.paste_tile(frame, tile, CX, y + (1 - ease_out(p)) * 36, alpha=ease_out(p))
    y += 100
    p = ramp(t, 34.55, 35.7)
    if p > 0.01:
        tile = A.text_tile("ONE UID.", 'ExtraBold', 252, INK)
        sc = min(1.0, (RW * 0.88) / tile.width)
        A.paste_tile(frame, tile, CX, y + (1 - ease_out(p)) * 44, alpha=ease_out(p), scale=sc)
    y += 335
    p = ramp(t, 34.95, 36.1)
    if p > 0.01:
        tile = A.text_tile("EVERY STAT.", 'ExtraBold', 252, GOLD)
        sc = min(1.0, (RW * 0.88) / tile.width)
        ty = y + (1 - ease_out(p)) * 48
        A.paste_tile(frame, tile, CX, ty, alpha=ease_out(p), scale=sc)
        # shine sweep over gold line
        sp = clamp01((t - 36.3) / 1.1)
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
    p = ramp(t, 35.9, 37.0)
    if p > 0.01:
        e = ease_out(p)
        tile = wrap_tile("Level · Rank · Guild · Credit — straight from the source.",
                         'Medium', 50, MUTED, 1700)
        paste_tc(frame, tile, CX, y + (1 - e) * 30, e)
    p = ramp(t, 36.6, 37.6)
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
    return frame

def scene_slate(t):
    frame = bg(t, darken=0.55, z1=1.06)
    glow_center(frame, t, CX, int(RH * 0.44), 2000, 0.38)
    d = ImageDraw.Draw(frame, "RGBA")
    A.dust(d, t, 34, 0.8)
    p = ramp(t, 38.3, 39.1)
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
    if 5.0 <= t < 5.9:
        frame = morph(scene_hook(t), scene_panel(t), t, 5.0, 5.9)
    elif 34.0 <= t < 35.0:
        frame = morph(scene_panel(t), scene_finale(t), t, 34.0, 35.0)
    elif t < 5.0:
        frame = scene_hook(t).convert("RGB")
    elif t < 34.0:
        frame = scene_panel(t).convert("RGB")
    elif t < 38.3:
        frame = scene_finale(t).convert("RGB")
    else:
        frame = scene_slate(t).convert("RGB")
    # slate crossfade 38.3-39.1 handled by slate's own fade-in over bg; add blend tail:
    if 38.3 <= t < 39.1:
        f1 = scene_finale(t).convert("RGB")
        f2 = scene_slate(t).convert("RGB")
        frame = Image.blend(f1, f2, ease_inout((t - 38.3) / 0.8))
    # fade in from black / out at end (house finish)
    if t < 0.6:
        frame = Image.blend(Image.new("RGB", (RW, RH), (2, 3, 6)), frame, ramp(t, 0.0, 0.6))
    if t > 39.4:
        frame = Image.blend(frame, Image.new("RGB", (RW, RH), (2, 3, 6)), ramp(t, 39.4, 40.0))
    frame = ImageChops.multiply(frame, A.vignette())
    return frame

# ---------------------------------------------------------------- audio
def build_audio():
    import phonk_synth_audio as P
    raw = os.path.join(WORK, "phonk_raw.wav")
    P.make_phonk(raw, TOTAL, SR)
    r1 = subprocess.run([FF, "-hide_banner", "-i", raw,
                         "-af", "loudnorm=I=-11:TP=-1.2:LRA=11:print_format=json", "-f", "null", "-"],
                        capture_output=True, text=True)
    m = re.search(r'"input_i"\s*:\s*"([\-0-9.]+)".*?"input_tp"\s*:\s*"([\-0-9.]+)".*?"input_lra"\s*:\s*"([\-0-9.]+)".*?"input_thresh"\s*:\s*"([\-0-9.]+)".*?"target_offset"\s*:\s*"([\-0-9.]+)"', r1.stderr, re.S)
    mastered = os.path.join(WORK, "mastered.wav")
    if m:
        mi, mtp, mlra, mth, moff = m.groups()
        print(f"phonk seg loudnorm pass1: I={mi} TP={mtp} LRA={mlra}")
        af2 = (f"loudnorm=I=-11:TP=-1.2:LRA=11:measured_I={mi}:measured_TP={mtp}:"
               f"measured_LRA={mlra}:measured_thresh={mth}:offset={moff}:linear=true")
    else:
        af2 = "loudnorm=I=-11:TP=-1.2:LRA=11"
    r2 = subprocess.run([FF, "-y", "-v", "error", "-i", raw, "-af", af2, "-ar", str(SR), mastered],
                        capture_output=True, text=True)
    if r2.returncode != 0: print(r2.stderr[-2500:]); sys.exit(1)
    return mastered

# ---------------------------------------------------------------- build
def build(test=False):
    if test:
        times = [2.2, 4.5, 6.5, 9.0, 11.8, 12.4, 15.5, 18.5, 22.0, 25.5, 29.0, 32.0, 35.5, 37.0, 39.2]
        tw, th = 540, 960
        rows = (len(times) + 2) // 3
        sheet = Image.new("RGB", (tw * 3, th * rows), (18, 18, 18))
        for i, t in enumerate(times):
            fr = render(t)
            sheet.paste(fr.resize((tw, th)), ((i % 3) * tw, (i // 3) * th))
            print(f"test frame t={t} done", flush=True)
        out = os.path.join(BASE, "intelligence", "contact-sheet-intelligence.png")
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
    r = subprocess.run([FF, "-y", "-v", "error", "-i", vonly, "-i", mastered,
                        "-map", "0:v", "-map", "1:a", "-af", "volume=-1dB",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "256k",
                        "-movflags", "+faststart", OUT], capture_output=True, text=True)
    if r.returncode != 0: print(r.stderr[-2500:]); sys.exit(1)
    print("FINAL", OUT, os.path.getsize(OUT) / 1e6, "MB")

if __name__ == "__main__":
    build(test=len(sys.argv) > 1 and sys.argv[1] == "test")
