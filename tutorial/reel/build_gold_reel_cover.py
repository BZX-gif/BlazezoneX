#!/usr/bin/env python3
"""BlazeZoneX — Gold Reel (vertical masterpiece) cover, Ultra 4K.

Design: real photo eclipse rising on a starfield, BlazeZoneX wordmark,
"YOUR GAME. / YOUR GLORY." hook, gold website pill. Canvas 2160x3840,
exported PNG (full) + 1080x1920 JPG (Instagram-ready).

  python3 build_gold_reel_cover.py
"""
import os, sys, math
sys.path.insert(0, os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ultra")))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_ultra as B
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

BASE = os.path.dirname(os.path.abspath(__file__))
OUTDIR = os.path.join(BASE, "web-gold-reel")
W, H = 2160, 3840
INK = (255, 255, 255)
GOLD = (198, 255, 74); CYAN = (64, 214, 255)  # website volt/cyan brand theme

def eclipse_sprite(size=1900):
    src = Image.open(os.path.join(OUTDIR, "eclipse-photo.jpg")).convert("RGB")
    w, h = src.size; sq = min(w, h)
    src = src.crop(((w - sq)//2, (h - sq)//2, (w + sq)//2, (h + sq)//2)).resize((size, size), Image.LANCZOS)
    _arr = np.asarray(src).astype(np.float32)
    _arr[..., 0] *= 0.52; _arr[..., 1] *= 0.97; _arr[..., 2] *= 1.16  # golden corona -> icy brand cyan-white
    src = Image.fromarray(np.clip(_arr, 0, 255).astype(np.uint8))
    yy, xx = np.mgrid[0:256, 0:256]
    r = np.sqrt((xx - 127.5)**2 + (yy - 127.5)**2) / 127.5
    m = np.clip(1.18 - r, 0, 1) ** 1.5
    mask = Image.fromarray((m * 255).astype(np.uint8), "L").resize((size, size), Image.BILINEAR)
    out = src.convert("RGBA"); out.putalpha(mask)
    return out

def spaced_width(d, text, font, ls):
    return sum(d.textlength(c, font=font) + ls for c in text) - ls

def spaced_text(d, xy, text, font, fill, ls, anchor_top=True):
    x, y = xy
    for c in text:
        d.text((x, y), c, font=font, fill=fill)
        x += d.textlength(c, font=font) + ls
    return x - ls

def glow_paste(base, layer_text_draw):
    """layer_text_draw(img) draws text; we paste a blurred gold copy beneath handled by caller."""
    pass

def main():
    rng = np.random.default_rng(42)
    # --- background: deep space vertical gradient + warm core glow ---
    top = np.array([10, 10, 16], np.float32); bot = np.array([3, 3, 6], np.float32)
    grad = (top[None, None, :] * (1 - np.linspace(0, 1, H)[:, None, None]) +
            bot[None, None, :] * np.linspace(0, 1, H)[:, None, None])
    bg = Image.fromarray(np.repeat(grad, W, axis=1).astype(np.uint8)).convert("RGBA")
    # warm glow behind eclipse
    gl = Image.new("RGBA", (W, H), (0, 0, 0, 0)); gd = ImageDraw.Draw(gl)
    gd.ellipse([W//2 - 1050, 2350 - 1050, W//2 + 1050, 2350 + 1050], fill=(64, 214, 255, 42))
    glb = gl.filter(ImageFilter.GaussianBlur(160))
    bg.paste(glb, (0, 0), glb); del gl, glb
    # --- real eclipse ---
    ec = eclipse_sprite(1900)
    bg.paste(ec, (W//2 - ec.width//2, 2350 - ec.height//2), ec); del ec
    # --- starfield + embers ---
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
    for _ in range(300):
        x, y = rng.uniform(0, W), rng.uniform(0, H)
        r = rng.uniform(1.2, 3.6); a = int(rng.uniform(40, 180))
        od.ellipse([x - r, y - r, x + r, y + r], fill=(215, 245, 255, a))
    emb = Image.new("RGBA", (W, H), (0, 0, 0, 0)); ed = ImageDraw.Draw(emb)
    for _i in range(90):
        x, y = rng.uniform(0, W), rng.uniform(0, H)
        r = rng.uniform(3, 9); a = int(rng.uniform(50, 150))
        _col = GOLD if _i % 2 == 0 else CYAN
        ed.ellipse([x - r, y - r, x + r, y + r], fill=_col + (a,))
    bg.paste(ov, (0, 0), ov); del ov
    eb = emb.filter(ImageFilter.GaussianBlur(7)); bg.paste(eb, (0, 0), eb); del emb, eb
    # --- top contrast veil so text always pops ---
    veil = Image.new("RGBA", (W, H), (0, 0, 0, 0)); vd = ImageDraw.Draw(veil)
    for yy in range(0, 1500):
        a = int(150 * (1 - yy / 1500) ** 1.6)
        vd.line([(0, yy), (W, yy)], fill=(2, 2, 5, a))
    bg.paste(veil, (0, 0), veil); del veil

    d = ImageDraw.Draw(bg)
    def text_block(draw_fn, blur_src):
        draw_fn(d)
    # helper: draw text with soft golden under-glow
    def glow_text(draw_fn, glow_col=(255, 176, 66), alpha=110, blur=16):
        layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        draw_fn(ld, glow_col + (alpha,))
        lb = layer.filter(ImageFilter.GaussianBlur(blur))
        bg.paste(lb, (0, 0), lb); del layer, lb
        draw_fn(d, INK + (255,))

    # --- wordmark: BLAZEZONE (white) X (gold), letterspaced, top center ---
    fw = B.F('ExtraBold', 168)
    wm1, wm2 = "BLAZEZONE", "X"
    ls_w = 26
    wtot = spaced_width(d, wm1, fw, ls_w) + 30 + d.textlength(wm2, font=fw)
    x0 = (W - wtot) // 2; y_wm = 430
    def draw_wm(dd, fill):
        x = x0
        x = spaced_text(dd, (x, y_wm), wm1, fw, fill, ls_w) + 30
        gold_fill = GOLD + (255,) if fill == INK + (255,) else fill
        dd.text((x, y_wm), wm2, font=fw, fill=gold_fill)
    glow_text(draw_wm, alpha=90, blur=20)

    # --- gold rule under wordmark ---
    rule_y = y_wm + 235
    d.line([(W//2 - 330, rule_y), (W//2 + 330, rule_y)], fill=GOLD + (220,), width=6)

    # --- hook: YOUR GAME. (white) / YOUR GLORY. (gold) ---
    fh = B.F('ExtraBold', 196)
    ls_h = 10
    y1 = rule_y + 95
    l1, l2 = "YOUR GAME.", "YOUR GLORY."
    x1 = (W - spaced_width(d, l1, fh, ls_h)) // 2
    x2 = (W - spaced_width(d, l2, fh, ls_h)) // 2
    def draw_hook(dd, fill):
        spaced_text(dd, (x1, y1), l1, fh, fill, ls_h)
        gold_fill = GOLD + (255,) if fill == INK + (255,) else fill
        spaced_text(dd, (x2, y1 + 245), l2, fh, gold_fill, ls_h)
    glow_text(draw_hook, alpha=100, blur=18)

    # --- eyebrow above pill ---
    fe = B.F('SemiBold', 44)
    eye = "FREE TO PLAY  ·  SEASON 01"
    ew = spaced_width(d, eye, fe, 12)
    spaced_text(d, ((W - ew)//2, 3225), eye, fe, (205, 212, 224, 235), 12)

    # --- URL pill bottom center ---
    url = "blazezonex.vercel.app"
    fp = B.F('SemiBold', 56)
    pw = int(d.textlength(url, font=fp)) + 150; ph = 116; px0 = (W - pw)//2; py0 = 3315
    d.rounded_rectangle([px0, py0, px0 + pw, py0 + ph], radius=ph//2,
                        fill=(10, 10, 15, 242), outline=GOLD + (240,), width=5)
    B.ctext(d, W/2, py0 + ph//2 - 34, url, fp, INK + (255,))

    # --- vignette ---
    yy, xx = np.mgrid[0:H, 0:W]
    r = np.sqrt(((xx - W/2)/(W/2))**2 + ((yy - H/2)/(H/2))**2)
    vig = np.clip((r - 0.72) * 190, 0, 150).astype(np.uint8)
    varr = np.zeros((H, W, 4), np.uint8); varr[..., 3] = vig
    bg.paste(Image.fromarray(varr, "RGBA"), (0, 0), Image.fromarray(varr, "RGBA")); del varr

    # --- film grain ---
    g = rng.integers(0, 255, (H//2, W//2)).astype(np.uint8)
    gim = Image.fromarray(g, "L").resize((W, H), Image.BILINEAR).convert("RGBA")
    gim.putalpha(Image.new("L", (W, H), 10))
    bg.paste(gim, (0, 0), gim); del gim

    out = bg.convert("RGB")
    png_path = os.path.join(OUTDIR, "cover-gold-reel-4k.png")
    jpg_path = os.path.join(OUTDIR, "cover-gold-reel.jpg")
    out.save(png_path)
    out.resize((1080, 1920), Image.LANCZOS).save(jpg_path, quality=92)
    print("saved", png_path, os.path.getsize(png_path))
    print("saved", jpg_path, os.path.getsize(jpg_path))

if __name__ == "__main__":
    main()
