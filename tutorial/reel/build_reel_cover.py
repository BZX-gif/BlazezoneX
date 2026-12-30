#!/usr/bin/env python3
"""Instagram Reel cover v2 — same Victor concept as the YT thumbnail,
portrait 9:16. Designed at 4320x7680, exported at 2160x3840 (PNG/JPG).
Key content sits inside the center 3:4 grid-crop safe zone.

  python3 build_reel_cover.py test   # 2160x3840 preview -> reel-cover-test.png
  python3 build_reel_cover.py        # 8K master + 4K PNG/JPG exports
"""
import os, sys, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_yt_thumb as T
import build_ultra as B
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageChops
import numpy as np

BASE = os.path.dirname(os.path.abspath(__file__))
DW, DH = 2160, 3840
INK, SOFT, MUTED = B.INK, B.SOFT, B.MUTED
VOLT, CYAN, VIOLET, EMBER, DARKTXT = B.VOLT, B.CYAN, B.VIOLET, B.EMBER, B.DARKTXT
rng = random.Random(42)

def vgrad(W, H, fn):
    strip = Image.new("L", (1, 256))
    strip.putdata([max(0, min(255, int(fn(i / 255.0)))) for i in range(256)])
    return strip.resize((W, H), Image.BILINEAR)

def build_cover(ts):
    W, H = DW * ts, DH * ts
    def X(v): return int(round(v * ts))
    # --- background: website arena hero art, portrait crop on the squad ---
    bg = Image.open(T.HERO).convert("RGB")
    w, h = bg.size
    cw = int(h * 9 / 16)
    x0 = min(w - cw, 1020)
    bg = bg.crop((x0, 0, x0 + cw, h))
    bg = ImageEnhance.Brightness(bg).enhance(0.62)
    bg = ImageEnhance.Color(bg).enhance(1.08)
    bg = ImageEnhance.Contrast(bg).enhance(1.06)
    img = bg.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(max(3, X(9)))).convert("RGBA")
    del bg
    # top + bottom darkening gradients (text legibility / cover finish)
    for fn in (lambda t: 205 * max(0.0, 1 - t / 0.45),
               lambda t: 195 * max(0.0, (t - 0.58) / 0.42)):
        black = Image.new("RGBA", (W, H), (2, 3, 6, 255))
        black.putalpha(vgrad(W, H, fn))
        img.alpha_composite(black)
        del black
    # --- glows behind Victor ---
    T.paste_glow(img, 1080, 2350, 1050, VOLT, 50, ts)
    T.paste_glow(img, 1080, 2350, 750, VIOLET, 58, ts)
    # --- crazy stuff behind Victor ---
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    cx, cy = X(1080), X(2400)
    for _ in range(10):
        ang = rng.uniform(0, 2 * math.pi); ln = X(rng.uniform(500, 1500))
        wd = max(2, X(rng.uniform(3, 8)))
        col = rng.choice([VOLT, CYAN, VIOLET]) + (rng.randint(25, 75),)
        od.line([(cx, cy), (cx + int(ln * math.cos(ang)), cy + int(ln * math.sin(ang) * 0.7))],
                fill=col, width=wd)
    shard_cols = [(190, 160, 255), (120, 220, 255), (198, 255, 74), (255, 255, 255)]
    for _ in range(16):
        sx, sy = X(rng.uniform(60, 2100)), X(rng.uniform(300, 3700))
        sr = X(rng.uniform(14, 68))
        stretch = rng.uniform(1.6, 3.2); rot = rng.uniform(0, math.pi)
        pts = []
        for k in range(rng.choice([3, 3, 4])):
            a = rot + k * (2 * math.pi / 3) + rng.uniform(-0.3, 0.3)
            rr_ = sr * (stretch if k % 2 == 0 else rng.uniform(0.5, 0.9))
            pts.append((sx + int(rr_ * math.cos(a)), sy + int(rr_ * math.sin(a))))
        col = rng.choice(shard_cols) + (rng.randint(30, 95),)
        od.polygon(pts, fill=col)
        if rng.random() < 0.5:
            od.polygon(pts, outline=col[:3] + (190,), width=max(1, X(2)))
    for _ in range(240):
        ex, ey = X(rng.uniform(40, 2120)), X(rng.uniform(100, 3800))
        er = max(2, X(rng.uniform(2, 9)))
        col = rng.choice([(255, 170, 80), VOLT, (255, 255, 255), (255, 120, 60)])
        od.ellipse([ex - er, ey - er, ex + er, ey + er], fill=col + (rng.randint(70, 220),))
    img.alpha_composite(ov.filter(ImageFilter.GaussianBlur(max(2, X(5)))))
    img.alpha_composite(ov)
    del ov
    # --- Victor, standing front-center ---
    vc = T.victor_cutout()
    v_h, feet = 2250, 3780
    v_w = int(v_h * vc.width / vc.height)
    vic = vc.resize((X(v_w), X(v_h)), Image.LANCZOS)
    vic_a = vic.split()[3]
    vic = vic.filter(ImageFilter.UnsharpMask(radius=max(2, X(3)), percent=68, threshold=2))
    vic.putalpha(vic_a)
    vx, vy = X(1080 - v_w // 2), X(feet - v_h)
    for dx_d, col, al in [(-16, VOLT, 85), (16, CYAN, 85)]:
        sil = Image.new("RGBA", vic.size, col + (255,))
        sil.putalpha(vic_a.point(lambda v: int(v * al / 255)))
        sil = sil.filter(ImageFilter.GaussianBlur(max(2, X(4))))
        img.alpha_composite(sil, (vx + X(dx_d), vy))
        del sil
    sh = Image.new("RGBA", (X(v_w) + X(240), X(190)), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([X(10), X(40), X(v_w) + X(230), X(150)], fill=(0, 0, 0, 175))
    sh = sh.filter(ImageFilter.GaussianBlur(max(3, X(26))))
    img.alpha_composite(sh, (vx - X(120), X(feet) - X(58)))
    del sh
    refl_h = X(120)
    refl = vic.transpose(Image.FLIP_TOP_BOTTOM).resize((X(v_w), refl_h), Image.BILINEAR)
    ga = np.zeros((refl_h, 1), np.float32)
    tt = np.linspace(0, 1, refl_h)
    ga[:, 0] = (np.maximum(0, 1 - tt) ** 1.4 * 0.30 * 255).astype(np.float32)
    gimg = Image.fromarray(np.broadcast_to(ga, (refl_h, X(v_w))).copy().astype(np.uint8), "L")
    refl.putalpha(ImageChops.multiply(refl.split()[3], gimg))
    refl = refl.filter(ImageFilter.GaussianBlur(max(2, X(4))))
    img.alpha_composite(refl, (vx, X(feet) + X(8)))
    del refl
    img.alpha_composite(vic, (vx, vy))
    del vic, vc
    # foreground embers/shards
    ov2 = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od2 = ImageDraw.Draw(ov2)
    for _ in range(80):
        ex_d, ey_d = rng.uniform(60, 2100), rng.uniform(400, 3800)
        if 920 < ex_d < 1240 and (feet - v_h - 20) < ey_d < (feet - v_h + 450): continue
        ex, ey = X(ex_d), X(ey_d)
        er = max(2, X(rng.uniform(2, 7)))
        col = rng.choice([(255, 170, 80), VOLT, (255, 255, 255)])
        od2.ellipse([ex - er, ey - er, ex + er, ey + er], fill=col + (rng.randint(120, 235),))
    for _ in range(4):
        sx, sy = X(rng.uniform(150, 2000)), X(rng.uniform(500, 3600))
        sr = X(rng.uniform(30, 75))
        pts = [(sx, sy - sr), (sx + int(sr * 0.4), sy + sr), (sx - int(sr * 0.5), sy + int(sr * 0.4))]
        od2.polygon(pts, fill=rng.choice(shard_cols) + (rng.randint(90, 150),))
    img.alpha_composite(ov2)
    del ov2
    # vignette
    vw, vh = 270, 480
    yy, xx = np.mgrid[0:vh, 0:vw]
    vd = np.sqrt(((xx - vw / 2) / (vw * 0.72)) ** 2 + ((yy - vh / 2) / (vh * 0.72)) ** 2)
    vig = (np.clip(1.22 - 0.62 * vd ** 2, 0.42, 1.0) * 255).astype(np.uint8)
    vig_img = Image.fromarray(vig, "L").resize((W, H), Image.BILINEAR)
    rgb = img.convert("RGB")
    img = Image.merge("RGB", [ImageChops.multiply(c, vig_img) for c in rgb.split()]).convert("RGBA")
    del rgb, vig_img
    d = ImageDraw.Draw(img)
    # --- brand lockup (centered, in safe zone) ---
    f = B.F('ExtraBold', X(52), 'Manrope')
    s = "BLAZEZONE X"
    tw = sum(d.textlength(c, font=f) + X(14) for c in s) - X(14)
    bx = (W - tw) / 2
    for ch in s:
        d.text((bx, X(500)), ch, font=f, fill=VOLT if ch == "X" else INK)
        bx += d.textlength(ch, font=f) + X(14)
    # --- eyebrow + headline ---
    eb = "VICTOR KANE \u00b7 ARENA ENFORCER"
    fe = B.F('ExtraBold', X(40), 'Manrope')
    tw = sum(d.textlength(c, font=fe) + X(10) for c in eb) - X(10)
    B.tracked(d, (W - tw) / 2, X(610), eb, fe, CYAN, X(10))
    def big_c(y_d, s_, size, col):
        fnt = B.F('ExtraBold', X(size))
        twd = d.textlength(s_, font=fnt)
        x0 = (W - twd) / 2
        d.text((x0 + X(5), X(y_d) + X(7)), s_, font=fnt, fill=(0, 0, 0, 170),
               stroke_width=X(3), stroke_fill=(0, 0, 0, 170))
        d.text((x0, X(y_d)), s_, font=fnt, fill=col,
               stroke_width=X(5), stroke_fill=(4, 6, 10, 230))
    big_c(700, "JOIN YOUR", 205, INK)
    big_c(938, "FIRST", 258, VOLT)
    big_c(1208, "TOURNAMENT.", 205, INK)
    B.ctext(d, W / 2, X(1418), "Sign up \u00b7 Log in \u00b7 Play free", B.F('Regular', X(52)), (196, 208, 232))
    # --- URL pill (bottom-left, clear of Victor's legs) ---
    url = "blazezonex.vercel.app"; fu = B.F('SemiBold', X(44))
    uw = int(d.textlength(url, font=fu) + X(110))
    B.rr(d, [X(80), X(3240), X(80) + uw, X(3240) + X(92)], X(46),
         fill=(8, 11, 20, 235), outline=VOLT, width=X(3))
    B.ctext(d, X(80) + uw / 2, X(3240) + X(22), url, fu, INK)
    # --- FREE burst badge ---
    S = X(500)
    spr = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(spr)
    pts = []
    for k in range(32):
        a = -math.pi / 2 + k * math.pi / 16
        r_ = S // 2 - X(8) if k % 2 == 0 else int((S // 2 - X(8)) * 0.80)
        pts.append((S // 2 + int(r_ * math.cos(a)), S // 2 + int(r_ * math.sin(a))))
    sd.polygon(pts, fill=VOLT + (255,))
    sd.polygon(pts, outline=DARKTXT + (255,), width=X(4))
    B.ctext(sd, S / 2, S / 2 - X(84), "100%", B.F('ExtraBold', X(92)), DARKTXT)
    B.ctext(sd, S / 2, S / 2 + X(20), "FREE", B.F('ExtraBold', X(92)), DARKTXT)
    spr = spr.rotate(12, expand=True, resample=Image.BICUBIC)
    img.alpha_composite(spr, (X(1880) - spr.width // 2, X(1750) - spr.height // 2))
    return img.convert("RGB")

if __name__ == "__main__":
    if "test" in sys.argv:
        im = build_cover(1)
        im.save(os.path.join(BASE, "reel-cover-test.png"))
        print("test preview:", im.size)
    else:
        im = build_cover(2)
        p8 = os.path.join(BASE, "reel-cover-victor-8k.png")
        im.save(p8, optimize=True)
        print("8K:", p8, im.size, os.path.getsize(p8))
        p4 = os.path.join(BASE, "reel-cover-victor-4k.png")
        im.resize((2160, 3840), Image.LANCZOS).save(p4, optimize=True)
        print("4K PNG:", p4, os.path.getsize(p4))
        pj = os.path.join(BASE, "reel-cover-victor-4k.jpg")
        im.resize((2160, 3840), Image.LANCZOS).save(pj, quality=90)
        print("4K JPG:", pj, os.path.getsize(pj))
