#!/usr/bin/env python3
"""BlazeZoneX Tutorial — Instagram Reel (vertical 4K) + Ultra thumbnail.

Reel: 2160x3840 @30 (9:16), same narration/music mix as the Ultra film
(reuses tutorial/ultra clips + audio builder), portrait-staged scenes:
centered headline stack on top, large floating iPhone, tap pulses,
sentence captions, film grain, fade transitions.

Thumbnail: composed at 7680x4320 (8K) matching the website's dark/volt
design language, exported also at 3840x2160 (supersampled 4K).
"""
import os, sys, math, subprocess
sys.path.insert(0, os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ultra")))
import build_ultra as B
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import numpy as np

BASE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(BASE, "work")
os.makedirs(WORK, exist_ok=True)
RW, RH, FPS = 2160, 3840, 30
OUT = os.path.join(os.path.dirname(BASE), "blazezonex-tutorial-reel-ultra-4k.mp4")
THUMB_8K = os.path.join(BASE, "thumbnail-ultra-8k.png")
THUMB_4K = os.path.join(BASE, "thumbnail-4k.png")
FF = B.FF
INK, SOFT, MUTED, DIM = B.INK, B.SOFT, B.MUTED, B.DIM
VOLT, CYAN, VIOLET, EMBER, DARKTXT = B.VOLT, B.CYAN, B.VIOLET, B.EMBER, B.DARKTXT
LINE, CARD = B.LINE, B.CARD

# ---------------- generic backdrop ----------------
def backdrop_wh(W, H, glow_color, cx_f=0.5, cy_f=0.45, floor_f=0.89):
    w2, h2 = W // 2, H // 2
    top = np.array([5, 7, 13], np.float32); bot = np.array([11, 15, 28], np.float32)
    yy = np.linspace(0, 1, h2, dtype=np.float32)[:, None, None]
    xx = np.linspace(0, 1, w2, dtype=np.float32)[None, :, None]
    base = top * (1 - yy) + bot * yy + (xx - 0.5) * np.array([1.5, 2.0, 4.0], np.float32)
    xs = np.arange(w2, dtype=np.float32)[None, :]; ys = np.arange(h2, dtype=np.float32)[:, None]
    dist = (((xs - cx_f * w2) / (0.34 * w2)) ** 2 + ((ys - cy_f * h2) / (0.30 * h2)) ** 2)
    glow = np.exp(-dist * 2.0).astype(np.float32)
    gc = np.array(glow_color, np.float32)
    arr = base + glow[:, :, None] * (gc * 0.32)
    fy = floor_f * h2
    floor_d = np.exp(-(((ys - fy) / (0.045 * h2)) ** 2)).astype(np.float32)
    arr += floor_d[:, :, None] * (gc * 0.10 + np.array([14, 16, 22], np.float32))
    vdist = np.sqrt(((xs - w2 / 2) / (w2 * 0.66)) ** 2 + ((ys - h2 / 2) / (h2 * 0.66)) ** 2)
    vig = np.clip(1.18 - 0.52 * vdist ** 2, 0.55, 1.12).astype(np.float32)
    arr = np.clip(arr * vig[:, :, None], 0, 255)
    img = Image.fromarray(arr.astype(np.uint8), "RGB").resize((W, H), Image.LANCZOS)
    ov = Image.new("RGBA", (w2, h2), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    gx, gy = int(cx_f * w2), int(cy_f * h2)
    od.ellipse([gx - int(0.30 * w2), gy - int(0.16 * h2), gx + int(0.30 * w2), gy + int(0.16 * h2)],
               fill=glow_color + (42,))
    od.ellipse([int(0.06 * w2), int(0.62 * h2), int(0.30 * w2), int(0.72 * h2)], fill=(255, 255, 255, 11))
    ov = ov.filter(ImageFilter.GaussianBlur(70)).resize((W, H), Image.LANCZOS)
    return Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB")

# ---------------- portrait sprites ----------------
def headline_sprite(sc):
    w = 1960
    img = Image.new("RGBA", (w, 940), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    y = 8
    if sc["eyebrow"]:
        f = B.F('ExtraBold', 54, 'Manrope')
        tw = sum(d.textlength(c, font=f) + 14 for c in sc["eyebrow"]) - 14
        B.tracked(d, (w - tw) / 2, y, sc["eyebrow"], f, sc["accent"], 14)
        y += 96
    B.ctext(d, w / 2, y, sc["line1"], B.F('ExtraBold', 182), INK); y += 208
    B.ctext(d, w / 2, y, sc["line2"], B.F('ExtraBold', 182), sc["accent"]); y += 238
    if sc["sub"]:
        yy = y + 10
        for ln in B.wrap(d, sc["sub"], B.F('Regular', 62), 1820):
            B.ctext(d, w / 2, yy, ln, B.F('Regular', 62), (176, 190, 214)); yy += 88
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img

def title_sprite_p():
    w = 1960
    img = Image.new("RGBA", (w, 700), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = "BLAZEZONE X"; f = B.F('ExtraBold', 62, 'Manrope')
    total = sum(d.textlength(c, font=f) + 16 for c in s) - 16
    x = (w - total) / 2
    for ch in s:
        d.text((x, 4), ch, font=f, fill=VOLT if ch == "X" else INK)
        x += d.textlength(ch, font=f) + 16
    B.ctext(d, w / 2, 140, "Your game.", B.F('ExtraBold', 188), INK)
    B.ctext(d, w / 2, 356, "Your glory.", B.F('ExtraBold', 188), VOLT)
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img

def end_sprite_p():
    w = 2040
    img = Image.new("RGBA", (w, 980), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f1 = B.F('Black', 238)
    t1, t2 = "BlazeZone", "X"
    tw = d.textlength(t1, font=f1) + d.textlength(t2, font=f1)
    x = (w - tw) / 2
    d.text((x, 0), t1, font=f1, fill=INK)
    d.text((x + d.textlength(t1, font=f1), 0), t2, font=f1, fill=VOLT)
    B.ctext(d, w / 2, 330, "Your game. Your glory.", B.F('SemiBold', 98), VOLT)
    url = "blazezonex.vercel.app"; fu = B.F('Medium', 68)
    uw = d.textlength(url, font=fu) + 150
    B.rr(d, [(w - uw) / 2, 516, (w + uw) / 2, 516 + 128], 64, fill=(10, 14, 24, 235), outline=VOLT, width=4)
    B.ctext(d, w / 2, 542, url, fu, INK)
    B.ctext(d, w / 2, 710, "Free to play \u00b7 Sign up in seconds", B.F('Regular', 54), MUTED)
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img

def caption_sprite_p(text):
    f = B.F('Medium', 60)
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    lines = B.wrap(tmp, text, f, 1820)
    tw = max(tmp.textlength(ln, font=f) for ln in lines)
    w = int(tw + 100); h = int(len(lines) * 82 + 56)
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    B.rr(d, [2, 2, w - 2, h - 2], h // 2, fill=(4, 7, 13, 208), outline=(255, 255, 255, 46), width=2)
    y = 28
    for ln in lines:
        B.ctext(d, w / 2, y, ln, f, (242, 246, 255)); y += 82
    return img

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

BLACKP = None
def fade_p(frame, a):
    global BLACKP
    if BLACKP is None: BLACKP = Image.new("RGB", (RW, RH), (0, 0, 0))
    frame.paste(BLACKP, (0, 0), Image.new("L", (RW, RH), int(a * 255)))

# ---------------- reel scenes ----------------
def prepare_p(sc, clip_dur, start_abs):
    dur = B.LEAD + clip_dur + (B.TAIL_END if sc["n"] == 9 else B.TAIL)
    nf = int(math.ceil(dur * FPS))
    prep = dict(dur=nf / FPS, nframes=nf, start=start_abs)
    caps = []
    tot = sum(len(s) for s in sc["sentences"]) or 1
    acc = 0.0
    for s in sc["sentences"]:
        f0 = acc / tot; acc += len(s); f1 = acc / tot
        caps.append(dict(t0=start_abs + B.LEAD + f0 * clip_dur,
                         t1=start_abs + B.LEAD + f1 * clip_dur,
                         spr=caption_sprite_p(s)))
    prep["caps"] = caps
    if sc["pos"] == "end":
        prep["back"] = backdrop_wh(RW, RH, sc["glow"], 0.5, 0.46, 0.99)
        prep["txt"] = end_sprite_p()
        prep["txt_box"] = ((RW - prep["txt"].width) // 2, (RH - prep["txt"].height) // 2 - 60)
        return prep
    cx, target_h, top_base = RW // 2, 2350, 1080
    floor_y = top_base + target_h
    prep["back"] = backdrop_wh(RW, RH, sc["glow"], 0.5, 0.62, min(0.95, (floor_y + 18) / RH))
    screen, taps = B.SCREENS[sc["screen"]]()
    spr_full = B.make_phone(screen)
    disp_w = int(B.SPR_W * target_h / B.SPR_H)
    spr = spr_full.resize((disp_w, target_h), Image.LANCZOS)
    del spr_full
    refl_h = max(80, RH - floor_y - 14)
    prep.update(
        spr=spr, disp_w=disp_w, disp_h=target_h, cx=cx, top=top_base,
        refl=B.make_reflection(spr, refl_h),
        shadow=B.make_shadow(int(disp_w * 1.06)),
        taps=[(B.PAD + B.INSET + tx, B.PAD + B.INSET + ty, f0, f1) for (tx, ty, f0, f1) in taps],
        sweep=B.sweep_assets(disp_w, target_h),
    )
    if sc["n"] == 1:
        txt = title_sprite_p()
        prep["txt_box"] = ((RW - txt.width) // 2, 190)
    else:
        txt = headline_sprite(sc)
        prep["txt_box"] = ((RW - txt.width) // 2, 210)
    prep["txt"] = txt
    return prep

def render_p(prep, sc, t, t_abs):
    frame = prep["back"].copy()
    dur = prep["dur"]
    if sc["pos"] == "end":
        if t > 0.25:
            f = B.ease_out(min(1.0, (t - 0.25) / 1.1))
            txt = prep["txt"].copy()
            if f < 0.999:
                txt = txt.filter(ImageFilter.GaussianBlur((1 - f) * 16))
                txt.putalpha(txt.split()[3].point(lambda v: int(v * f)))
            tx, ty = prep["txt_box"]
            frame.paste(txt, (tx, ty + int(46 * (1 - f))), txt)
        a = 0.0
        if t < 0.5: a = 1 - t / 0.5
        elif t > dur - 0.9: a = (t - (dur - 0.9)) / 0.9
        if a > 0.01: fade_p(frame, a)
        return frame
    phase = sc["n"] * 1.37
    entry = B.ease_out(min(1.0, t / 0.95))
    bob = int(round(15 * math.sin(2 * math.pi * t / 4.6 + phase) * entry))
    drift = int(round(9 * math.sin(2 * math.pi * t / 5.3 + phase + 1.2) * entry))
    rise = int(round(150 * (1 - entry)))
    u = t / dur if dur else 0
    s = 0.972 + 0.055 * B.smooth(min(1.0, u))
    w = int(prep["disp_w"] * s); h = int(prep["disp_h"] * s)
    spr = prep["spr"] if (w, h) == (prep["disp_w"], prep["disp_h"]) else prep["spr"].resize((w, h), Image.BICUBIC)
    px = int(prep["cx"] - w / 2 + drift)
    py = int(prep["top"] + rise + bob)
    floor_y = py + h
    ry = floor_y + 10
    if ry < RH:
        frame.paste(prep["refl"], (int(prep["cx"] - prep["refl"].width / 2 + drift), ry), prep["refl"])
    shw = int(prep["shadow"].width * (1.03 - bob * 0.0011))
    shh = max(40, int(prep["shadow"].height * shw / prep["shadow"].width))
    sh = prep["shadow"].resize((shw, shh), Image.BICUBIC)
    frame.paste(sh, (int(prep["cx"] + drift - shw / 2), floor_y + 2), sh)
    frame.paste(spr, (px, py), spr)
    if 1.05 <= t <= 2.25 and sc["n"] > 1:
        band, mask = prep["sweep"]
        p = (t - 1.05) / 1.2
        bx = int(p * prep["disp_w"])
        crop = band.crop((bx, 0, bx + prep["disp_w"], prep["disp_h"])).copy()
        crop.putalpha(ImageChops.multiply(crop.split()[3], mask))
        frame.paste(crop, (px, py), crop)
    if t > 0.18:
        f = B.ease_out(min(1.0, (t - 0.18) / 0.95))
        txt = prep["txt"].copy()
        if f < 0.999:
            txt = txt.filter(ImageFilter.GaussianBlur((1 - f) * 13))
            txt.putalpha(txt.split()[3].point(lambda v: int(v * f)))
        tx, ty = prep["txt_box"]
        frame.paste(txt, (tx, ty + int(64 * (1 - f))), txt)
    for (spx, spy, f0, f1) in prep["taps"]:
        if f0 * dur - 0.05 <= t <= f1 * dur + 0.05:
            fx = px + spx / B.SPR_W * w; fy = py + spy / B.SPR_H * h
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
    for cap in prep["caps"]:
        if cap["t0"] - 0.04 <= t_abs <= cap["t1"] + 0.04:
            fa = min(1.0, (t_abs - cap["t0"]) / 0.12, (cap["t1"] - t_abs) / 0.12)
            spr_c = cap["spr"]
            if fa < 0.999:
                spr_c = spr_c.copy()
                spr_c.putalpha(spr_c.split()[3].point(lambda v: int(v * max(0.0, fa))))
            frame.paste(spr_c, ((RW - spr_c.width) // 2, RH - spr_c.height - 64), spr_c)
    a = 0.0
    if t < 0.5: a = 1 - t / 0.5
    elif t > dur - 0.5: a = (t - (dur - 0.5)) / 0.5
    if a > 0.01: fade_p(frame, a)
    return frame

# ---------------- thumbnail (8K design, 4K export) ----------------
def build_thumbnail():
    Wd, Hd = 3840, 2160          # design space; canvas is 2x
    TS = 2
    W, H = Wd * TS, Hd * TS
    def X(v): return int(v * TS)
    # phone (arena screen) on the right
    screen, taps = B.SCREENS[3]()
    spr_full = B.make_phone(screen)
    target_h_d = 1850
    disp_w, disp_h = X(int(B.SPR_W * target_h_d / B.SPR_H)), X(target_h_d)
    spr = spr_full.resize((disp_w, disp_h), Image.LANCZOS)
    del spr_full
    cx_d, top_d = 3050, 150
    floor_d = top_d + target_h_d
    img = backdrop_wh(W, H, VOLT, cx_f=cx_d / Wd, cy_f=0.44, floor_f=(floor_d + 16) / Hd).convert("RGBA")
    refl_h = X(Hd - floor_d - 16)
    refl = B.make_reflection(spr, refl_h)
    px, py = X(int(cx_d - disp_w / TS / 2)), X(top_d)
    img.paste(refl, (px, X(floor_d) + 10), refl)
    shadow = B.make_shadow(int(disp_w * 1.06))
    img.paste(shadow, (px + disp_w // 2 - shadow.width // 2, X(floor_d) + 2), shadow)
    img.paste(spr, (px, py), spr)
    # static tap pulse on the Join button
    tx, ty = taps[0][0], taps[0][1]
    fx = px + (B.PAD + B.INSET + tx) / B.SPR_W * disp_w
    fy = py + (B.PAD + B.INSET + ty) / B.SPR_H * disp_h
    ring = Image.new("RGBA", (X(392), X(392)), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    c = X(392) // 2
    for r_d, col, wd in [(120, VOLT + (235,), 16), (168, VOLT + (130,), 10), (208, (255, 255, 255, 90), 6)]:
        r = X(r_d)
        rd.ellipse([c - r, c - r, c + r, c + r], outline=col, width=X(wd))
    rd.ellipse([c - X(24), c - X(24), c + X(24), c + X(24)], fill=(255, 255, 255, 235))
    rd.ellipse([c - X(11), c - X(11), c + X(11), c + X(11)], fill=VOLT + (255,))
    img.paste(ring, (int(fx - c), int(fy - c)), ring)
    d = ImageDraw.Draw(img)
    # top-left brand lockup (website header)
    f = B.F('ExtraBold', X(52), 'Manrope')
    s = "BLAZEZONE X"
    total = sum(d.textlength(ch, font=f) + X(14) for ch in s) - X(14)
    x = X(176)
    for ch in s:
        d.text((x, X(88)), ch, font=f, fill=VOLT if ch == "X" else INK)
        x += d.textlength(ch, font=f) + X(14)
    # eyebrow
    eb = "FREE TO PLAY \u00b7 SEASON 01"
    fe = B.F('ExtraBold', X(44), 'Manrope')
    twd = sum(d.textlength(c, font=fe) + X(12) for c in eb) - X(12)
    B.tracked(d, X(178), X(428), eb, fe, CYAN, X(12))
    # headline
    fh = B.F('ExtraBold', X(196))
    d.text((X(170), X(498)), "Join your", font=fh, fill=INK)
    d.text((X(170), X(708)), "first", font=fh, fill=VOLT)
    d.text((X(170), X(918)), "tournament.", font=fh, fill=INK)
    d.text((X(176), X(1168)), "Sign up \u00b7 Log in \u00b7 Play free", font=B.F('Regular', X(62)), fill=(176, 190, 214))
    # CTA pills (website buttons)
    by = X(1310)
    label = "Enter the arena  \u2192"; fb = B.F('SemiBold', X(52))
    bw = int(d.textlength(label, font=fb) + X(150))
    B.rr(d, [X(176), by, X(176) + bw, by + X(112)], X(56), fill=VOLT)
    B.ctext(d, X(176) + bw / 2, by + X(28), label, fb, DARKTXT)
    label2 = "Explore tournaments"; fb2 = B.F('SemiBold', X(48))
    bw2 = int(d.textlength(label2, font=fb2) + X(140))
    x2 = X(176) + bw + X(36)
    B.rr(d, [x2, by, x2 + bw2, by + X(112)], X(56), fill=(13, 18, 33, 255), outline=LINE, width=X(3))
    B.ctext(d, x2 + bw2 / 2, by + X(30), label2, fb2, SOFT)
    # bottom feature chips
    x = X(176)
    for s_, col in [("Free entry", VOLT), ("48-player lobby", CYAN), ("Room ID on match day", VOLT)]:
        fc = B.F('Bold', X(34))
        cw = int(d.textlength(s_, font=fc) + X(72))
        B.rr(d, [x, X(1570), x + cw, X(1570) + X(84)], X(42), fill=(16, 24, 42, 255), outline=LINE, width=X(3))
        d.text((x + X(36), X(1570) + X(22)), s_, font=fc, fill=col)
        x += cw + X(28)
    d.text((X(176), X(1760)), "blazezonex.vercel.app", font=B.F('SemiBold', X(54)), fill=MUTED)
    out8 = img.convert("RGB")
    out8.save(THUMB_8K, optimize=True)
    out8.resize((3840, 2160), Image.LANCZOS).save(THUMB_4K, optimize=True)
    print("thumbnail 8k:", THUMB_8K, os.path.getsize(THUMB_8K))
    print("thumbnail 4k:", THUMB_4K, os.path.getsize(THUMB_4K))

# ---------------- build ----------------
def build(test=False):
    clips = B.load_clips()
    infos, total = B.layout(clips)
    for sc, info in zip(B.SCENES, infos):
        print(f"scene {sc['n']}: start {info['start']:.1f}s dur {info['dur']:.1f}s ({info['nframes']}f)", flush=True)
    print(f"TOTAL {total:.1f}s", flush=True)
    if test:
        for sc, info in zip(B.SCENES, infos):
            prep = prepare_p(sc, info["clip_dur"], info["start"])
            tloc = 2.0 if sc["n"] == 9 else 3.4
            fr = render_p(prep, sc, tloc, info["start"] + tloc)
            fr.save(os.path.join(WORK, f"test{sc['n']:02d}.png"))
            if sc["n"] == 4:
                fr.crop((500, 1000, 1700, 3560)).save(os.path.join(WORK, "crop-arena.png"))
            del prep
        sheet = Image.new("RGB", (360 * 3, 640 * 3), (20, 20, 20))
        for i in range(9):
            im = Image.open(os.path.join(WORK, f"test{i+1:02d}.png")).resize((360, 640))
            sheet.paste(im, ((i % 3) * 360, (i // 3) * 640))
        sheet.save(os.path.join(BASE, "contact-sheet-reel.png"))
        print("test sheet saved", flush=True)
        return
    mastered = B.build_audio(clips, infos, total)
    vonly = os.path.join(WORK, "video_only.mp4")
    enc_log = open(os.path.join(WORK, "encode.log"), "w")
    cmd = [FF, "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{RW}x{RH}", "-r", str(FPS), "-i", "-",
           "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "16",
           "-maxrate", "7000k", "-bufsize", "14000k", "-pix_fmt", "yuv420p", vonly]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=enc_log)
    tiles = grain_tiles()
    done = 0; tot_f = sum(x["nframes"] for x in infos)
    try:
        for sc, info in zip(B.SCENES, infos):
            prep = prepare_p(sc, info["clip_dur"], info["start"])
            for i in range(info["nframes"]):
                t = i / FPS
                frame = render_p(prep, sc, t, info["start"] + t)
                if i % 3 == 0:
                    tile = tiles[int((info["start"] + t) * FPS // 3) % len(tiles)]
                    frame.paste(tile, (0, 0), tile)
                proc.stdin.write(frame.tobytes())
                done += 1
                if done % 300 == 0: print(f"  frames {done}/{tot_f}", flush=True)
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
                        "-c:a", "aac", "-b:a", "192k", "-ar", str(B.SR), "-t", f"{total:.2f}",
                        "-metadata", "title=BlazeZoneX Tutorial - Sign Up, Log In & Join a Tournament (Reel Ultra 4K)",
                        "-movflags", "+faststart", OUT], capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-3000:]); sys.exit(1)
    subprocess.run([FF, "-y", "-ss", "3", "-i", OUT, "-frames:v", "1", os.path.join(BASE, "poster-reel.png")],
                   capture_output=True)
    print("FINAL", OUT, f"{os.path.getsize(OUT)/1e6:.1f} MB", flush=True)

if __name__ == "__main__":
    if "thumb" in sys.argv:
        build_thumbnail()
    else:
        build(test=("test" in sys.argv))
