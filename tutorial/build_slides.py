#!/usr/bin/env python3
"""Render BlazeZoneX tutorial slides (1280x720) with Pillow.
Mock screens mirror the real signup/login/tournament/join UI text."""
import textwrap
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 1280, 720
OUT = "tutorial/slides"

FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FM = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
FMB = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"

INK = (238, 242, 255)
SOFT = (190, 200, 224)
MUTED = (147, 160, 189)
DIM = (108, 120, 148)
VOLT = (200, 255, 77)
DARKTXT = (9, 13, 18)
CYAN = (53, 213, 255)
VIOLET = (166, 102, 255)
EMBER = (255, 158, 77)
PANEL = (14, 22, 38)
PANEL2 = (18, 28, 48)
LINE = (38, 50, 80)
FIELD = (9, 15, 29)
FIELD_LINE = (46, 60, 96)
TAKEN = (26, 34, 56)
RED = (255, 104, 112)

def font(bold=True, size=24):
    return ImageFont.truetype(FB if bold else FR, size)

def mono(bold=False, size=17):
    return ImageFont.truetype(FMB if bold else FM, size)

def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

def base():
    img = Image.new("RGB", (W, H), (7, 11, 22))
    d = ImageDraw.Draw(img)
    top, bot = (8, 12, 24), (13, 20, 40)
    for y in range(H):
        d.line([(0, y), (W, y)], fill=lerp(top, bot, y / H))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([W - 420, -260, W + 260, 320], fill=(166, 102, 255, 52))
    gd.ellipse([-320, H - 300, 340, H + 280], fill=(53, 213, 255, 34))
    gd.ellipse([W - 200, H - 180, W + 200, H + 160], fill=(200, 255, 77, 26))
    glow = glow.filter(ImageFilter.GaussianBlur(90))
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")
    return img, ImageDraw.Draw(img)

def text_center(d, cx, y, s, fnt, color):
    w = d.textlength(s, font=fnt)
    d.text((cx - w / 2, y), s, font=fnt, fill=color)
    return w

def tracked(d, x, y, s, fnt, color, tr=5):
    cx = x
    for ch in s:
        d.text((cx, y), ch, font=fnt, fill=color)
        cx += d.textlength(ch, font=fnt) + tr
    return cx - x - tr

def tracked_center(d, cx, y, s, fnt, color, tr=6):
    total = sum(d.textlength(c, font=fnt) + tr for c in s) - tr
    tracked(d, cx - total / 2, y, s, fnt, color, tr)
    return total

def wrap(d, s, fnt, maxw):
    words, lines, cur = s.split(), [], ""
    for wd in words:
        t = (cur + " " + wd).strip()
        if d.textlength(t, font=fnt) <= maxw or not cur:
            cur = t
        else:
            lines.append(cur); cur = wd
    if cur: lines.append(cur)
    return lines

def draw_wrapped(d, x, y, s, fnt, color, maxw, lh=30):
    for ln in wrap(d, s, fnt, maxw):
        d.text((x, y), ln, font=fnt, fill=color)
        y += lh
    return y

def rr(d, box, rad, fill=None, outline=None, width=1):
    d.rounded_rectangle(box, radius=rad, fill=fill, outline=outline, width=width)

def caption(d, s, pill):
    d.rectangle([0, 632, W, H], fill=(5, 8, 16))
    d.rectangle([0, 632, W, 635], fill=VOLT)
    y = 652
    for ln in wrap(d, s, font(False, 22), 960)[:2]:
        d.text((48, y), ln, font=font(False, 22), fill=INK)
        y += 30
    pf = mono(True, 16)
    tw = d.textlength(pill, font=pf) + 36
    rr(d, [W - 48 - tw, 662, W - 48, 702], 20, fill=(14, 22, 38), outline=LINE, width=2)
    d.text((W - 48 - tw + 18, 673), pill, font=pf, fill=VOLT)

def header(d, eyebrow, title):
    tracked(d, 64, 42, eyebrow, font(True, 19), VOLT, 5)
    d.text((62, 72), title, font=font(True, 42), fill=INK)
    d.rectangle([64, 134, 138, 140], fill=VOLT)

def browser(d, x, y, w, h, url):
    rr(d, [x, y, x + w, y + h], 16, fill=PANEL, outline=LINE, width=2)
    d.rectangle([x + 2, y + 44, x + w - 2, y + 46], fill=LINE)
    for i, c in enumerate((RED, (255, 196, 77), VOLT)):
        d.ellipse([x + 18 + i * 26, y + 15, x + 32 + i * 26, y + 29], fill=c)
    uf = mono(False, 16 if len(url) < 42 else 14)
    tw = d.textlength(url, font=uf) + 30
    ux = x + (w - tw) / 2
    rr(d, [ux, y + 9, ux + tw, y + 36], 13, fill=(22, 32, 54))
    d.text((ux + 15, y + 14), url, font=uf, fill=MUTED)

def field(d, x, y, w, label, value, hint=None, placeholder=False, mono_f=False, h=40, lgap=24):
    d.text((x, y), label, font=font(False, 16), fill=MUTED)
    if hint:
        hw = d.textlength(hint, font=font(False, 15))
        d.text((x + w - hw, y + 2), hint, font=font(False, 15), fill=DIM)
    yy = y + lgap
    rr(d, [x, yy, x + w, yy + h], 10, fill=FIELD, outline=FIELD_LINE, width=2)
    f = mono(False, 19) if mono_f else font(False, 20)
    d.text((x + 14, yy + 9), value, font=f, fill=DIM if placeholder else INK)
    return yy + h

def volt_btn(d, x, y, w, h, label, size=22):
    rr(d, [x, y, x + w, y + h], 11, fill=VOLT)
    text_center(d, x + w / 2, y + (h - size) / 2 - 2, label, font(True, size), DARKTXT)

def ghost_btn(d, x, y, w, h, label, size=21):
    rr(d, [x, y, x + w, y + h], 11, fill=(13, 18, 33), outline=LINE, width=2)
    text_center(d, x + w / 2, y + (h - size) / 2 - 2, label, font(True, size), SOFT)

def ring(d, box, pad=7):
    rr(d, [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad], 14, outline=VOLT, width=5)

def cursor(d, x, y, s=1.0):
    pts = [(0, 0), (0, 36), (10, 27), (15, 40), (22, 37), (17, 25), (28, 25)]
    pts = [(x + px * s, y + py * s) for px, py in pts]
    d.polygon(pts, fill=(255, 255, 255), outline=(10, 14, 22))
    d.line(pts + [pts[0]], fill=(10, 14, 22), width=2)

def callout(d, x, y, s, color=VOLT, anchor_right=False):
    f = font(True, 19)
    tw = d.textlength(s, font=f) + 32
    bx = x - tw if anchor_right else x
    rr(d, [bx, y, bx + tw, y + 38], 19, fill=(9, 15, 29), outline=color, width=2)
    d.text((bx + 16, y + 8), s, font=f, fill=color)
    return bx, bx + tw

def badge_open(d, x, y, s="Registration open"):
    f = font(True, 16)
    tw = d.textlength(s, font=f) + 34
    rr(d, [x, y, x + tw, y + 30], 15, fill=VOLT)
    d.ellipse([x + 12, y + 11, x + 20, y + 19], fill=DARKTXT)
    d.text((x + 27, y + 6), s, font=f, fill=DARKTXT)
    return x + tw

def chip(d, x, y, s, color=SOFT):
    f = font(True, 16)
    tw = d.textlength(s, font=f) + 28
    rr(d, [x, y, x + tw, y + 32], 16, fill=(16, 24, 42), outline=LINE, width=2)
    d.text((x + 14, y + 7), s, font=f, fill=color)
    return x + tw

def meter(d, x, y, w, pct, color=VOLT):
    rr(d, [x, y, x + w, y + 10], 5, fill=(30, 42, 68))
    fw = max(12, int(w * pct))
    rr(d, [x, y, x + fw, y + 10], 5, fill=color)

def save(img, n):
    import os
    os.makedirs(OUT, exist_ok=True)
    img.save(f"{OUT}/slide{n:02d}.png")
    print("slide", n)

# ---------------- S1 TITLE ----------------
def s01():
    img, d = base()
    tracked_center(d, W/2, 132, "BLAZEZONE X  •  FREE FIRE TOURNAMENTS", font(True, 21), VOLT, 7)
    text_center(d, W/2, 180, "YOUR GAME.", font(True, 96), INK)
    text_center(d, W/2, 292, "YOUR GLORY.", font(True, 96), VOLT)
    text_center(d, W/2, 428, "Get started in minutes: sign up, log in, join a tournament.", font(False, 28), SOFT)
    labels = ["1  Create account", "2  Log in", "3  Join a tournament"]
    widths = [d.textlength(s, font=font(True, 21)) + 52 for s in labels]
    total = sum(widths) + 24 * 2
    x = (W - total) / 2
    for s, w in zip(labels, widths):
        rr(d, [x, 492, x + w, 542], 25, fill=PANEL, outline=LINE, width=2)
        text_center(d, x + w/2, 505, s, font(True, 21), INK)
        x += w + 24
    text_center(d, W/2, 572, "blazezonex.vercel.app", mono(False, 19), MUTED)
    caption(d, "Sign up  •  Log in  •  Join a free tournament — in under 3 minutes.", "TUTORIAL")
    save(img, 1)

# ---------------- S2 STEP 1 INTRO ----------------
def s02():
    img, d = base()
    header(d, "STEP 1  •  SIGN UP", "Tap \u201cEnter the arena\u201d")
    browser(d, 64, 168, 1152, 424, "blazezonex.vercel.app")
    d.text((112, 262), "YOUR GAME.", font=font(True, 52), fill=INK)
    d.text((112, 326), "YOUR GLORY.", font=font(True, 52), fill=VOLT)
    draw_wrapped(d, 112, 404, "More than a tournament. A proving ground for India's boldest players — with verified lobbies and every victory on record.", font(False, 20), MUTED, 560, 28)
    volt_btn(d, 112, 496, 330, 56, "Enter the arena  \u2192", 24)
    ring(d, [112, 496, 442, 552])
    cursor(d, 392, 532, 1.05)
    callout(d, 112, 566, "Tap here to sign up")
    ghost_btn(d, 468, 496, 300, 56, "Explore tournaments", 21)
    # watermark X
    d.text((900, 300), "X", font=font(True, 300), fill=(30, 40, 66))
    d.text((916, 300), "SEASON 01 / 2026", font=font(True, 19), fill=DIM)
    caption(d, "On the home page, tap the green \u201cEnter the arena\u201d button to sign up.", "STEP 1 • SIGN UP")
    save(img, 2)

# ---------------- S3 SIGN-UP FORM ----------------
def s03():
    img, d = base()
    header(d, "STEP 1  •  SIGN UP", "Create your account")
    notes = [("Your @username", "is unique — like @aaravff"),
             ("Player", "plays tournaments for free"),
             ("Password", "at least 12 characters")]
    ny = 240
    for a, b in notes:
        d.text((64, ny), "\u2713", font=font(True, 24), fill=VOLT)
        d.text((100, ny), a, font=font(True, 23), fill=INK)
        draw_wrapped(d, 100, ny + 32, b, font(False, 19), MUTED, 230, 26)
        ny += 104
    bx, by, bw, bh = 360, 148, 620, 476
    browser(d, bx, by, bw, bh, "blazezonex.vercel.app/signup")
    fx, fw = bx + 44, bw - 88
    fy = by + 58
    tracked(d, fx, fy, "PLAYER ACCESS", font(True, 15), CYAN, 4)
    d.text((fx, fy + 20), "Create your account", font=font(True, 30), fill=INK)
    fy += 60
    fy = field(d, fx, fy, fw, "Display name", "Aarav Sharma", h=36, lgap=19) + 5
    fy = field(d, fx, fy, fw, "Username", "@aaravff", mono_f=True, h=36, lgap=19) + 5
    fy = field(d, fx, fy, fw, "Account type", "Player", h=36, lgap=19) + 5
    d.text((fx + fw - 34, fy - 42), "\u25be", font=font(True, 22), fill=MUTED)
    fy = field(d, fx, fy, fw, "Email", "aarav@example.com", h=36, lgap=19) + 5
    fy = field(d, fx, fy, fw, "Password", "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022", hint="12+ characters", h=36, lgap=19) + 12
    volt_btn(d, fx, fy, fw, 44, "Create account", 22)
    ring(d, [fx, fy, fx + fw, fy + 44])
    cursor(d, fx + fw - 70, fy + 34, 0.95)
    caption(d, "Display name, an @username, Player, email + a 12+ character password, then Create account.", "STEP 1 • SIGN UP")
    save(img, 3)

# ---------------- S4 LOGIN ----------------
def s04():
    img, d = base()
    header(d, "STEP 2  •  LOG IN", "Log in with your account")
    bx, by, bw, bh = 64, 168, 640, 420
    browser(d, bx, by, bw, bh, "blazezonex.vercel.app/login")
    fx, fw = bx + 44, bw - 88
    fy = by + 72
    tracked(d, fx, fy, "PLAYER ACCESS", font(True, 15), CYAN, 4)
    d.text((fx, fy + 24), "Welcome back", font=font(True, 32), fill=INK)
    fy += 88
    fy = field(d, fx, fy, fw, "Email", "aarav@example.com") + 16
    fy = field(d, fx, fy, fw, "Password", "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022") + 20
    volt_btn(d, fx, fy, fw, 52, "Sign in", 24)
    ring(d, [fx, fy, fx + fw, fy + 52])
    cursor(d, fx + fw - 84, fy + 36, 0.95)
    d.text((fx, fy + 74), "New here?  ", font=font(False, 19), fill=MUTED)
    lw = d.textlength("New here?  ", font=font(False, 19))
    d.text((fx + lw, fy + 74), "Create an account", font=font(True, 19), fill=CYAN)
    # right explainer
    px, py, pw, ph = 744, 168, 472, 420
    rr(d, [px, py, px + pw, py + ph], 16, fill=PANEL, outline=LINE, width=2)
    d.text((px + 36, py + 34), "Good to know", font=font(True, 27), fill=INK)
    items = [("Same details", "Use the email + password you signed up with."),
             ("Straight back in", "You land on the page you came from — like the registration form."),
             ("Your dashboard", "Joined tournaments and room details live there.")]
    iy = py + 100
    for a, b in items:
        d.text((px + 36, iy), "\u2713", font=font(True, 24), fill=VOLT)
        d.text((px + 74, iy), a, font=font(True, 23), fill=INK)
        draw_wrapped(d, px + 74, iy + 34, b, font(False, 20), MUTED, pw - 120, 28)
        iy += 108
    caption(d, "Log in with the same email and password — tap Sign in.", "STEP 2 • LOG IN")
    save(img, 4)

# ---------------- S5 TOURNAMENT ARENA ----------------
def mini_card(d, x, y, w, h, mode, title, badge, pct, btn_label, btn_primary):
    rr(d, [x, y, x + w, y + h], 14, fill=PANEL2, outline=LINE, width=2)
    chip(d, x + 18, y + 16, mode)
    f = font(True, 15); tw = d.textlength(badge, font=f) + 30
    rr(d, [x + w - tw - 16, y + 16, x + w - 16, y + 46], 15, fill=VOLT if badge == "Registration open" else (30, 42, 68))
    d.text((x + w - tw - 2, y + 23), badge, font=f, fill=DARKTXT if badge == "Registration open" else MUTED)
    yy = draw_wrapped(d, x + 18, y + 58, title, font(True, 22), INK, w - 36, 28)
    meter(d, x + 18, y + 122, w - 36, pct)
    if btn_primary:
        volt_btn(d, x + 18, y + 140, w - 36, 38, btn_label, 19)
    else:
        ghost_btn(d, x + 18, y + 140, w - 36, 38, btn_label, 19)

def s05():
    img, d = base()
    header(d, "STEP 3  •  JOIN TOURNAMENTS", "Open the Tournament Arena")
    bx, by, bw, bh = 48, 162, 1184, 448
    browser(d, bx, by, bw, bh, "blazezonex.vercel.app/tournaments")
    # fake site header
    d.text((bx + 36, by + 64), "BLAZEZONE", font=font(True, 24), fill=INK)
    xw = d.textlength("BLAZEZONE", font=font(True, 24))
    d.text((bx + 36 + xw, by + 64), "X", font=font(True, 24), fill=VOLT)
    nav_y = by + 68
    nx = bx + 270
    for item in ["Home", "Tournaments", "Squads", "Rankings", "Community"]:
        f = font(True, 19)
        tw = d.textlength(item, font=f)
        if item == "Tournaments":
            rr(d, [nx - 12, nav_y - 6, nx + tw + 12, nav_y + 30], 10, outline=VOLT, width=3)
            d.text((nx, nav_y), item, font=f, fill=VOLT)
        else:
            d.text((nx, nav_y), item, font=f, fill=MUTED)
        nx += tw + 26
    ghost_btn(d, bx + bw - 270, by + 60, 108, 38, "Log in", 17)
    volt_btn(d, bx + bw - 148, by + 60, 116, 38, "Sign up", 17)
    cursor(d, nx - 190, nav_y + 22, 0.9)
    callout(d, bx + 36, by + 112, "Tap Tournaments")
    d.text((bx + 36, by + 164), "Tournament Arena", font=font(True, 34), fill=INK)
    d.text((bx + 36, by + 208), "Free tournaments with open registration, live standings and audited results.", font=font(False, 19), fill=MUTED)
    cw, gap = 358, 24
    cx = bx + 36
    mini_card(d, cx, by + 246, cw, 186, "Squad", "Jaipur Fire Cup — S01", "Registration open", 0.55, "Join tournament", True)
    mini_card(d, cx + cw + gap, by + 246, cw, 186, "Solo", "Midnight Mayhem Solo Blitz", "Registration open", 0.3, "Join tournament", True)
    mini_card(d, cx + 2 * (cw + gap), by + 246, cw, 186, "Duo", "Monsoon Random Duos", "Completed", 1.0, "View results", False)
    caption(d, "Tap Tournaments in the top menu to open the Tournament Arena.", "STEP 3 • JOIN")
    save(img, 5)

# ---------------- S6 FILTERS + CARD ----------------
def s06():
    img, d = base()
    header(d, "STEP 3  •  JOIN TOURNAMENTS", "Find a lobby that's open")
    bx, by, bw, bh = 48, 162, 1184, 448
    browser(d, bx, by, bw, bh, "blazezonex.vercel.app/tournaments")
    fx, fy = bx + 36, by + 68
    fw = [330, 200, 280, 210]
    labels = [("Keyword", "Title, format or host", True), ("Mode", "All", False), ("Status", "Registration open", False)]
    x = fx
    for (lab, val, ph), w in zip(labels, fw):
        field(d, x, fy, w, lab, val, placeholder=ph)
        x += w + 20
    # status ring
    ring(d, [fx + 570, fy + 20, fx + 850, fy + 68], 6)
    # slots checkbox + apply
    cy = fy + 38
    rr(d, [x, cy, x + 26, cy + 26], 6, fill=VOLT)
    d.line([(x + 6, cy + 13), (x + 11, cy + 19), (x + 21, cy + 6)], fill=DARKTXT, width=4)
    d.text((x + 38, cy + 2), "Slots available", font=font(True, 19), fill=INK)
    # big card
    cx, cy2, cw, ch = bx + 36, by + 176, bw - 72, 210
    rr(d, [cx, cy2, cx + cw, cy2 + ch], 16, fill=PANEL2, outline=LINE, width=2)
    chip(d, cx + 28, cy2 + 24, "Free Fire · Squad · 12 squads", CYAN)
    be = badge_open(d, cx + cw - 270, cy2 + 24)
    ring(d, [cx + cw - 270, cy2 + 24, be, cy2 + 54], 6)
    d.text((cx + 28, cy2 + 72), "Jaipur Fire Cup — Season 01", font=font(True, 34), fill=INK)
    d.text((cx + 28, cy2 + 118), "By BlazeZoneX Esports  •  First match soon", font=font(False, 19), fill=MUTED)
    d.text((cx + 28, cy2 + 158), "Lobby fill", font=font(True, 15), fill=MUTED)
    d.text((cx + 108, cy2 + 158), "2 / 12 squads", font=font(True, 17), fill=INK)
    meter(d, cx + 28, cy2 + 184, 520, 2/12, EMBER)
    d.text((cx + 28, cy2 + 200 - 14), "", font=font(False, 1), fill=INK)
    volt_btn(d, cx + cw - 330, cy2 + 138, 300, 52, "Join tournament  \u2192", 23)
    ring(d, [cx + cw - 330, cy2 + 138, cx + cw - 30, cy2 + 190])
    cursor(d, cx + cw - 86, cy2 + 176, 1.0)
    d.text((cx + 580, cy2 + 164), "10 squads left", font=font(True, 18), fill=VOLT)
    callout(d, cx + cw - 560, cy2 - 2, "Green badge = registration open", INK, anchor_right=True)
    caption(d, "Filter: Registration open + Slots available. The green Join button is your way in.", "STEP 3 • JOIN")
    save(img, 6)

# ---------------- S7 TAP JOIN ----------------
def s07():
    img, d = base()
    header(d, "STEP 3  •  JOIN TOURNAMENTS", "Tap \u201cJoin tournament\u201d")
    bx, by, bw, bh = 120, 162, 1040, 448
    browser(d, bx, by, bw, bh, "blazezonex.vercel.app/tournaments/jaipur-fire-cup#registration")
    cx, cy2, cw, ch = bx + 90, by + 76, bw - 180, 196
    rr(d, [cx, cy2, cx + cw, cy2 + ch], 16, fill=PANEL2, outline=LINE, width=2)
    chip(d, cx + 28, cy2 + 24, "Free Fire · Squad · 12 squads", CYAN)
    badge_open(d, cx + cw - 270, cy2 + 24)
    d.text((cx + 28, cy2 + 72), "Jaipur Fire Cup — Season 01", font=font(True, 36), fill=INK)
    d.text((cx + 28, cy2 + 120), "By BlazeZoneX Esports", font=font(False, 20), fill=MUTED)
    btn = [cx + cw - 430, cy2 + 118, cx + cw - 60, cy2 + 176]
    volt_btn(d, btn[0], btn[1], btn[2] - btn[0], btn[3] - btn[1], "Join tournament  \u2192", 26)
    ring(d, btn, 9)
    px_, py_ = btn[2] - 80, btn[3] - 6
    for r in (18, 34, 52):
        d.ellipse([px_ - r, py_ - r, px_ + r, py_ + r], outline=VOLT, width=3)
    cursor(d, px_, py_, 1.1)
    rows = [("Signed in?", "Straight to the Player check-in form below."),
            ("Signed out?", "Sign in first — then you land right back here.")]
    ry = by + 300
    for a, b in rows:
        f1 = font(True, 21)
        d.text((bx + 90, ry), a, font=f1, fill=VOLT)
        aw = d.textlength(a, font=f1) + 18
        d.text((bx + 90 + aw, ry), b, font=font(False, 21), fill=SOFT)
        ry += 40
    caption(d, "Tap Join tournament — signed-out players sign in first, then land on the form.", "STEP 3 • JOIN")
    save(img, 7)

# ---------------- S8 SOLO SLOT PICKER ----------------
def s08():
    img, d = base()
    header(d, "STEP 3  •  JOIN TOURNAMENTS", "Pick a slot, confirm your join")
    bx, by, bw, bh = 170, 158, 940, 452
    browser(d, bx, by, bw, bh, "blazezonex.vercel.app/tournaments/jaipur-fire-cup#registration")
    fx, fy = bx + 44, by + 66
    tracked(d, fx, fy, "PLAYER CHECK-IN", font(True, 15), CYAN, 4)
    d.text((fx, fy + 26), "Pick your slot \u00b7 38 of 48 open", font=font(True, 28), fill=INK)
    d.text((fx, fy + 64), "Taken slots are locked.", font=font(False, 18), fill=MUTED)
    gx, gy = fx, fy + 102
    cw_, ch_, gap = 76, 56, 12
    taken = {1: "@b1aze", 2: "@shadow", 4: "@arjun", 5: "@viper", 9: "@nova"}
    selected = 7
    for i in range(24):
        n = i + 1
        col, row = i % 10, i // 10
        x = gx + col * (cw_ + gap); y = gy + row * (ch_ + gap)
        if n == selected:
            rr(d, [x, y, x + cw_, y + ch_], 12, fill=VOLT)
            text_center(d, x + cw_/2, y + 8, "\u2713", font(True, 18), DARKTXT)
            text_center(d, x + cw_/2, y + 26, str(n), font(True, 22), DARKTXT)
            ring(d, [x, y, x + cw_, y + ch_], 5)
        elif n in taken:
            rr(d, [x, y, x + cw_, y + ch_], 12, fill=TAKEN, outline=LINE, width=1)
            text_center(d, x + cw_/2, y + 6, str(n), font(True, 19), DIM)
            text_center(d, x + cw_/2, y + 30, taken[n], mono(False, 12), DIM)
        else:
            rr(d, [x, y, x + cw_, y + ch_], 12, fill=FIELD, outline=FIELD_LINE, width=2)
            text_center(d, x + cw_/2, y + 16, str(n), font(True, 22), SOFT)
    byy = gy + 3 * ch_ + 2 * gap + 22
    volt_btn(d, gx, byy, 348, 54, "Join tournament", 24)
    ring(d, [gx, byy, gx + 348, byy + 54])
    cursor(d, gx + 292, byy + 40, 1.0)
    callout(d, gx + 380, byy + 8, "Booked instantly")
    caption(d, "Pick any open numbered slot (taken ones are locked), then tap Join tournament.", "STEP 3 • JOIN")
    save(img, 8)

# ---------------- S9 TEAMS / RANDOM ----------------
def s09():
    img, d = base()
    header(d, "STEP 3  •  JOIN TOURNAMENTS", "Team or random — your choice")
    bx, by, bw, bh = 48, 162, 1184, 448
    browser(d, bx, by, bw, bh, "blazezonex.vercel.app/tournaments/...#registration")
    # left team panel
    lx, ly, lw, lh = bx + 32, by + 56, 560, 362
    rr(d, [lx, ly, lx + lw, ly + lh], 14, fill=PANEL2, outline=LINE, width=2)
    chip(d, lx + 24, ly + 20, "TEAM ENTRY", EMBER)
    d.text((lx + 24, ly + 64), "Register your Squad \u00b7 10 team slots left", font=font(True, 22), fill=INK)
    fy = field(d, lx + 24, ly + 100, lw - 48, "Squad name", "Night Owls", h=36, lgap=19) + 6
    for i in range(1, 4):
        fy = field(d, lx + 24, fy, lw - 48, f"Teammate {i} @username", "teammate username", placeholder=True, h=36, lgap=19) + 6
    volt_btn(d, lx + 24, fy + 4, lw - 48, 44, "Register Squad (4 players)", 20)
    # right random panel
    rx, ry, rw, rh = bx + bw - 592, by + 56, 560, 362
    rr(d, [rx, ry, rx + rw, ry + rh], 14, fill=PANEL2, outline=CYAN, width=2)
    chip(d, rx + 24, ry + 20, "OPEN FOR RANDOM", CYAN)
    d.text((rx + 24, ry + 64), "No team name needed", font=font(True, 24), fill=INK)
    draw_wrapped(d, rx + 24, ry + 104, "Join as one of 48 individual players. The host auto-groups you into squads of 4 — just bring your game.", font(False, 21), SOFT, rw - 48, 30)
    volt_btn(d, rx + 24, ry + 210, rw - 48, 52, "Join as random", 23)
    ring(d, [rx + 24, ry + 210, rx + rw - 24, ry + 262])
    d.text((rx + 24, ry + 288), "48 players  \u2022  individual entry  \u2022  auto groups", font=font(False, 18), fill=MUTED)
    caption(d, "Duo/Squad teams: team name + teammates. Or Open for random \u2192 Join as random.", "STEP 3 • JOIN")
    save(img, 9)

# ---------------- S10 YOU'RE IN ----------------
def s10():
    img, d = base()
    header(d, "MATCH DAY  •  YOU'RE IN", "You're registered!")
    bx, by, bw, bh = 64, 168, 760, 420
    browser(d, bx, by, bw, bh, "blazezonex.vercel.app/tournaments/jaipur-fire-cup")
    fx = bx + 36
    # registered notice
    rr(d, [fx, by + 66, fx + bw - 72, by + 118], 12, fill=(24, 38, 20), outline=VOLT, width=2)
    d.text((fx + 22, by + 80), "\u2713", font=font(True, 26), fill=VOLT)
    d.text((fx + 58, by + 80), "You are registered for Night Owls.", font=font(True, 23), fill=INK)
    # entry card
    ey = by + 136
    rr(d, [fx, ey, fx + bw - 72, ey + 118], 12, fill=PANEL2, outline=LINE, width=2)
    d.text((fx + 22, ey + 18), "Night Owls", font=font(True, 26), fill=INK)
    ew = d.textlength("Night Owls", font=font(True, 26)) + 18
    chip(d, fx + ew, ey + 20, "Slot #07", VOLT)
    roster = ["@aaravff (C)", "@viperx", "@nova07", "@blazeit"]
    rx = fx + 22
    for name in roster:
        xt = chip(d, rx, ey + 64, name, SOFT)
        rx = xt + 10
    # room lock note
    ny = ey + 140
    rr(d, [fx, ny, fx + bw - 72, ny + 92], 12, fill=FIELD, outline=FIELD_LINE, width=2)
    d.text((fx + 22, ny + 14), "Room ID & password", font=font(True, 19), fill=MUTED)
    d.text((fx + 22, ny + 42), "\u2022\u2022\u2022\u2022\u2022\u2022  (shown once the host sends them)", font=font(False, 19), fill=DIM)
    d.text((fx, ny + 108), "Be in the custom room 15 minutes before match start.", font=font(True, 20), fill=CYAN)
    # right outro
    rx = 864
    text_center(d, rx + 176, 210, "FREE TO PLAY", font(True, 40), VOLT)
    items = ["Slot booked", "Room details on match day", "Your dashboard has it all"]
    iy = 290
    for a in items:
        d.text((rx + 10, iy), "\u2713", font=font(True, 26), fill=VOLT)
        d.text((rx + 48, iy), a, font=font(True, 22), fill=INK)
        iy += 52
    rr(d, [rx, iy + 16, rx + 352, iy + 62], 23, fill=PANEL, outline=LINE, width=2)
    text_center(d, rx + 176, iy + 30, "blazezonex.vercel.app", mono(False, 18), SOFT)
    text_center(d, rx + 176, iy + 92, "See you in the arena!", font(True, 26), CYAN)
    caption(d, "You are registered! Room details appear here for joined players on match day.", "YOU'RE IN")
    save(img, 10)

if __name__ == "__main__":
    s01(); s02(); s03(); s04(); s05(); s06(); s07(); s08(); s09(); s10()
    print("done")
