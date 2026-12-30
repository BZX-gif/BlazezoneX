#!/usr/bin/env python3
"""YouTube thumbnail v2 — Victor Kane (arena enforcer) over the website's
arena hero art, crazy energy effects, ultra 8K design (7680x4320) with
4K PNG/JPG exports. Different concept from the phone-based v1 thumbnail:
no video frame, built from the site's own art assets.

  python3 build_yt_thumb.py test   # 4K preview -> yt-thumbnail-test.png
  python3 build_yt_thumb.py        # 8K master + 4K PNG + upload JPG
"""
import os, sys, math, random
sys.path.insert(0, os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ultra")))
import build_ultra as B
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
import numpy as np

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(BASE))
VICTOR_HD = os.path.join(BASE, "victor-hd.png")
HERO = os.path.join(ROOT, "art", "arena-hero-source.png")
DW, DH = 3840, 2160
INK, SOFT, MUTED = B.INK, B.SOFT, B.MUTED
VOLT, CYAN, VIOLET, EMBER, DARKTXT = B.VOLT, B.CYAN, B.VIOLET, B.EMBER, B.DARKTXT
rng = random.Random(42)

def victor_cutout():
    """White-background AI recreation -> transparent RGBA, trimmed, enhanced."""
    im = Image.open(VICTOR_HD).convert("RGB")
    lum = im.convert("L")
    mask = lum.point(lambda v: 255 if v > 236 else 0)
    md = ImageDraw.Draw(mask)
    w, h = mask.size
    seeds = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1),
             (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]
    for x in range(0, w, 48):
        seeds += [(x, 0), (x, h - 1)]
    for y in range(0, h, 48):
        seeds += [(0, y), (w - 1, y)]
    for s in seeds:
        try: ImageDraw.floodfill(mask, s, 128, thresh=28)
        except Exception: pass
    alpha = mask.point(lambda v: 255 if v == 0 else 0).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.1))
    out = im.convert("RGBA")
    out.putalpha(alpha)
    bbox = alpha.getbbox()
    if bbox: out = out.crop(bbox)
    out = out.convert("RGB").convert("RGBA") if False else out
    rgb = out.convert("RGB")
    rgb = ImageEnhance.Color(rgb).enhance(1.07)
    rgb = ImageEnhance.Contrast(rgb).enhance(1.05)
    rgb = ImageEnhance.Brightness(rgb).enhance(1.02)
    res = rgb.convert("RGBA")
    res.putalpha(out.split()[3])
    return res

def paste_glow(img, cx_d, cy_d, r_d, color, max_alpha, ts):
    r = int(r_d * ts)
    small = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    arr = np.zeros((256, 256, 4), np.uint8)
    yy, xx = np.mgrid[0:256, 0:256]
    dist = np.sqrt(((xx - 127.5) / 127.5) ** 2 + ((yy - 127.5) / 127.5) ** 2)
    a = np.clip(1 - dist, 0, 1) ** 2 * max_alpha
    arr[..., 0], arr[..., 1], arr[..., 2] = color
    arr[..., 3] = a.astype(np.uint8)
    glow = Image.fromarray(arr, "RGBA").resize((2 * r, 2 * r), Image.BILINEAR)
    img.alpha_composite(glow, (int(cx_d * ts) - r, int(cy_d * ts) - r))

def build(ts):
    """Render at canvas = DW*ts x DH*ts. ts=1 -> 4K preview, ts=2 -> 8K."""
    W, H = DW * ts, DH * ts
    def X(v): return int(round(v * ts))
    # --- background: website arena hero art, graded ---
    bg = Image.open(HERO).convert("RGB")
    # crop to exact 16:9 (source is 1672x941)
    target_ratio = 16 / 9
    w, h = bg.size
    nh = int(w / target_ratio)
    if nh <= h: bg = bg.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    bg = ImageEnhance.Brightness(bg).enhance(0.90)
    bg = ImageEnhance.Color(bg).enhance(1.08)
    bg = ImageEnhance.Contrast(bg).enhance(1.06)
    img = bg.resize((W, H), Image.LANCZOS).convert("RGBA")
    del bg
    # left-side darkening gradient for text legibility
    strip = Image.new("L", (256, 1))
    strip.putdata([int(215 * max(0.0, 1 - i / 190.0)) if i < 190 else 0 for i in range(256)])
    grad = strip.resize((W, H), Image.BILINEAR)
    black = Image.new("RGBA", (W, H), (2, 3, 6, 255))
    black.putalpha(grad)
    img.alpha_composite(black)
    del black, grad, strip
    # --- glows behind Victor ---
    paste_glow(img, 2950, 1050, 1150, VOLT, 52, ts)
    paste_glow(img, 2950, 1050, 800, VIOLET, 60, ts)
    # --- crazy stuff behind Victor: streaks, shards, embers ---
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    cx, cy = X(2950), X(1050)
    for _ in range(10):
        ang = rng.uniform(0, 2 * math.pi); ln = X(rng.uniform(500, 1500))
        wd = max(2, X(rng.uniform(3, 8)))
        col = rng.choice([VOLT, CYAN, VIOLET]) + (rng.randint(25, 75),)
        x2, y2 = cx + int(ln * math.cos(ang)), cy + int(ln * math.sin(ang) * 0.55)
        od.line([(cx, cy), (x2, y2)], fill=col, width=wd)
    shard_cols = [(190, 160, 255), (120, 220, 255), (198, 255, 74), (255, 255, 255)]
    for _ in range(16):
        sx, sy = X(rng.uniform(1450, 3780)), X(rng.uniform(40, 2050))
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
        ex, ey = X(rng.uniform(120, 3820)), X(rng.uniform(40, 2120))
        er = max(2, X(rng.uniform(2, 9)))
        col = rng.choice([(255, 170, 80), VOLT, (255, 255, 255), (255, 120, 60)])
        od.ellipse([ex - er, ey - er, ex + er, ey + er], fill=col + (rng.randint(70, 220),))
    ov_blur = ov.filter(ImageFilter.GaussianBlur(max(2, X(5))))
    img.alpha_composite(ov_blur)
    img.alpha_composite(ov)
    del ov, ov_blur
    # --- Victor (cutout, rim light, shadow, reflection) ---
    vc = victor_cutout()
    v_h_d, feet_d = 2000, 2010
    v_w_d = int(v_h_d * vc.width / vc.height)
    vic = vc.resize((X(v_w_d), X(v_h_d)), Image.LANCZOS)
    vic_rgb_a = vic.split()[3]
    vic = vic.filter(ImageFilter.UnsharpMask(radius=max(2, X(3)), percent=68, threshold=2))
    vic.putalpha(vic_rgb_a)
    vcx_d = 2950
    vx, vy = X(vcx_d - v_w_d // 2), X(feet_d - v_h_d)
    # rim-light silhouettes
    for dx_d, col, al in [(-16, VOLT, 85), (16, CYAN, 85)]:
        sil = Image.new("RGBA", vic.size, col + (255,))
        sil.putalpha(vic_rgb_a.point(lambda v: int(v * al / 255)))
        sil = sil.filter(ImageFilter.GaussianBlur(max(2, X(4))))
        img.alpha_composite(sil, (vx + X(dx_d), vy))
        del sil
    # floor shadow + reflection + Victor
    sh = Image.new("RGBA", (X(v_w_d) + X(240), X(190)), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([X(10), X(40), X(v_w_d) + X(230), X(150)], fill=(0, 0, 0, 175))
    sh = sh.filter(ImageFilter.GaussianBlur(max(3, X(26))))
    img.alpha_composite(sh, (vx - X(120), X(feet_d) - X(58)))
    del sh
    refl_h = X(150)
    refl = vic.transpose(Image.FLIP_TOP_BOTTOM).resize((X(v_w_d), refl_h), Image.BILINEAR)
    ga = np.zeros((refl_h, 1), np.float32)
    tt = np.linspace(0, 1, refl_h)
    ga[:, 0] = (np.maximum(0, 1 - tt) ** 1.4 * 0.34 * 255).astype(np.float32)
    gimg = Image.fromarray(np.broadcast_to(ga, (refl_h, X(v_w_d))).copy().astype(np.uint8), "L")
    refl.putalpha(ImageChops_multiply(refl.split()[3], gimg))
    refl = refl.filter(ImageFilter.GaussianBlur(max(2, X(4))))
    img.alpha_composite(refl, (vx, X(feet_d) + X(10)))
    del refl
    img.alpha_composite(vic, (vx, vy))
    del vic, vc
    # --- foreground embers/shards (sharp layer) ---
    ov2 = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od2 = ImageDraw.Draw(ov2)
    for _ in range(90):
        ex, ey = X(rng.uniform(1500, 3820)), X(rng.uniform(40, 2120))
        er = max(2, X(rng.uniform(2, 7)))
        col = rng.choice([(255, 170, 80), VOLT, (255, 255, 255)])
        od2.ellipse([ex - er, ey - er, ex + er, ey + er], fill=col + (rng.randint(120, 235),))
    for _ in range(4):
        sx, sy = X(rng.uniform(1800, 3700)), X(rng.uniform(60, 2000))
        sr = X(rng.uniform(30, 75))
        pts = [(sx, sy - sr), (sx + int(sr * 0.4), sy + sr), (sx - int(sr * 0.5), sy + int(sr * 0.4))]
        od2.polygon(pts, fill=rng.choice(shard_cols) + (rng.randint(90, 150),))
    img.alpha_composite(ov2)
    del ov2
    # --- vignette ---
    vw, vh = 480, 270
    yy, xx = np.mgrid[0:vh, 0:vw]
    vd = np.sqrt(((xx - vw / 2) / (vw * 0.72)) ** 2 + ((yy - vh / 2) / (vh * 0.72)) ** 2)
    vig = (np.clip(1.22 - 0.62 * vd ** 2, 0.42, 1.0) * 255).astype(np.uint8)
    vig_img = Image.fromarray(vig, "L").resize((W, H), Image.BILINEAR)
    img = ImageChops_multiply_rgb(img, vig_img)
    d = ImageDraw.Draw(img)
    # --- brand lockup top-left ---
    f = B.F('ExtraBold', X(52), 'Manrope')
    s = "BLAZEZONE X"; bx = X(176)
    for ch in s:
        d.text((bx, X(86)), ch, font=f, fill=VOLT if ch == "X" else INK)
        bx += d.textlength(ch, font=f) + X(14)
    # --- eyebrow + headline ---
    eb = "VICTOR KANE \u00b7 ARENA ENFORCER"
    B.tracked(d, X(178), X(392), eb, B.F('ExtraBold', X(44), 'Manrope'), CYAN, X(12))
    def big_text(y_d, s_, size, col):
        d.text((X(168) + X(6), X(y_d) + X(8)), s_, font=B.F('ExtraBold', X(size)),
               fill=(0, 0, 0, 170), stroke_width=X(3), stroke_fill=(0, 0, 0, 170))
        d.text((X(168), X(y_d)), s_, font=B.F('ExtraBold', X(size)), fill=col,
               stroke_width=X(5), stroke_fill=(4, 6, 10, 230))
    big_text(462, "JOIN YOUR", 196, INK)
    big_text(692, "FIRST", 248, VOLT)
    big_text(976, "TOURNAMENT.", 196, INK)
    d.text((X(176), X(1246)), "Sign up \u00b7 Log in \u00b7 Play free", font=B.F('Regular', X(62)), fill=(196, 208, 232))
    # --- URL pill ---
    url = "blazezonex.vercel.app"; fu = B.F('SemiBold', X(50))
    uw = int(d.textlength(url, font=fu) + X(130))
    B.rr(d, [X(176), X(1396), X(176) + uw, X(1396) + X(104)], X(52),
         fill=(8, 11, 20, 235), outline=VOLT, width=X(3))
    B.ctext(d, X(176) + uw / 2, X(1396) + X(24), url, fu, INK)
    # --- FREE burst badge ---
    S = X(560)
    spr = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(spr)
    pts = []
    for k in range(32):
        a = -math.pi / 2 + k * math.pi / 16
        r_ = S // 2 - X(8) if k % 2 == 0 else int((S // 2 - X(8)) * 0.80)
        pts.append((S // 2 + int(r_ * math.cos(a)), S // 2 + int(r_ * math.sin(a))))
    sd.polygon(pts, fill=VOLT + (255,))
    sd.polygon(pts, outline=DARKTXT + (255,), width=X(4))
    B.ctext(sd, S / 2, S / 2 - X(96), "100%", B.F('ExtraBold', X(104)), DARKTXT)
    B.ctext(sd, S / 2, S / 2 + X(22), "FREE", B.F('ExtraBold', X(104)), DARKTXT)
    spr = spr.rotate(12, expand=True, resample=Image.BICUBIC)
    img.alpha_composite(spr, (X(3520) - spr.width // 2, X(330) - spr.height // 2))
    return img.convert("RGB")

def ImageChops_multiply(a, b):
    from PIL import ImageChops as IC
    return IC.multiply(a, b)

def ImageChops_multiply_rgb(img_rgba, vig_l):
    from PIL import ImageChops as IC
    rgb = img_rgba.convert("RGB")
    chans = [IC.multiply(c, vig_l) for c in rgb.split()]
    return Image.merge("RGB", chans).convert("RGBA")

if __name__ == "__main__":
    if "test" in sys.argv:
        im = build(1)
        im.save(os.path.join(BASE, "yt-thumbnail-test.png"))
        print("test preview:", im.size)
    else:
        im = build(2)
        p8 = os.path.join(BASE, "yt-thumbnail-victor-8k.png")
        im.save(p8, optimize=True)
        print("8K:", p8, im.size, os.path.getsize(p8))
        p4 = os.path.join(BASE, "yt-thumbnail-victor-4k.png")
        im.resize((3840, 2160), Image.LANCZOS).save(p4, optimize=True)
        print("4K PNG:", p4, os.path.getsize(p4))
        pj = os.path.join(BASE, "yt-thumbnail-victor-4k.jpg")
        im.resize((3840, 2160), Image.LANCZOS).save(pj, quality=90)
        print("4K JPG (YT upload):", pj, os.path.getsize(pj))
