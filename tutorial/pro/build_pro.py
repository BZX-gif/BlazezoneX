#!/usr/bin/env python3
"""BlazeZoneX tutorial — PRO edition.
Apple-style product film: floating iPhone (titanium frame, Dynamic Island,
floor reflection, studio backdrop) showing mobile screens of the real site,
animated tap pulses, huge fade-in headlines. Renders 1920x1080 @24fps by
streaming Pillow-composited frames straight into ffmpeg.
Test mode:  python3 build_pro.py test   -> one frame per scene + contact sheet
Full build: python3 build_pro.py        -> tutorial/blazezonex-tutorial-pro.mp4
"""
import math, os, re, struct, subprocess, sys, wave
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
BASE = os.path.dirname(os.path.abspath(__file__))
AUD = os.path.join(BASE, "audio")
WORK = os.path.join(BASE, "work")
os.makedirs(WORK, exist_ok=True)

FW, FH, FPS = 1920, 1080, 24
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FM = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"

INK = (240, 244, 255); SOFT = (196, 206, 228); MUTED = (148, 162, 192); DIM = (104, 116, 144)
VOLT = (200, 255, 77); DARKTXT = (9, 13, 18); CYAN = (53, 213, 255); VIOLET = (166, 102, 255); EMBER = (255, 158, 77)
LINE = (36, 48, 76); FIELD_LINE = (44, 58, 94); CARD = (15, 23, 40); FIELD = (12, 20, 37)
METAL1 = (150, 153, 161); METAL2 = (66, 68, 75); METAL3 = (104, 106, 114)

def F(bold, size): return ImageFont.truetype(FB if bold else FR, size)
def lerp(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
def rr(d, box, rad, fill=None, outline=None, width=1): d.rounded_rectangle(box, radius=rad, fill=fill, outline=outline, width=width)
def ctext(d, cx, y, s, fnt, color):
    w = d.textlength(s, font=fnt); d.text((cx - w / 2, y), s, font=fnt, fill=color); return w
def tracked(d, x, y, s, fnt, color, tr=5):
    for ch in s:
        d.text((cx := x, y), ch, font=fnt, fill=color); x += d.textlength(ch, font=fnt) + tr
    return x
def wrap(d, s, fnt, maxw):
    lines, cur = [], ""
    for wd in s.split():
        t = (cur + " " + wd).strip()
        if d.textlength(t, font=fnt) <= maxw or not cur: cur = t
        else: lines.append(cur); cur = wd
    if cur: lines.append(cur)
    return lines
def wrapped(d, x, y, s, fnt, color, maxw, lh):
    for ln in wrap(d, s, fnt, maxw):
        d.text((x, y), ln, font=fnt, fill=color); y += lh
    return y

# ---------------- phone screen builders (434 x 940) ----------------
SW, SH = 434, 940

def scr_base():
    img = Image.new("RGB", (SW, SH), (7, 11, 22))
    d = ImageDraw.Draw(img)
    for y in range(SH):
        d.line([(0, y), (SW, y)], fill=lerp((8, 12, 24), (12, 18, 36), y / SH))
    return img, d

def status_bar(d):
    d.text((30, 20), "9:41", font=F(True, 25), fill=INK)
    x = SW - 118
    for i, h in enumerate((9, 13, 17, 21)):
        d.rectangle([x + i * 8, 44 - h, x + i * 8 + 5, 44], fill=INK)
    # wifi arcs (simple fan)
    for r in (7, 12, 17):
        d.arc([x + 38 - r, 30, x + 38 + r, 30 + 2 * r], 200, 340, fill=INK, width=3)
    # battery
    bx = x + 68
    rr(d, [bx, 26, bx + 34, 44], 6, outline=INK, width=2)
    d.rectangle([bx + 3, 29, bx + 24, 41], fill=INK)
    d.rectangle([bx + 36, 31, bx + 39, 39], fill=INK)

def app_header(d, initial="A"):
    d.text((28, 74), "BLAZEZONE", font=F(True, 25), fill=INK)
    w = d.textlength("BLAZEZONE", font=F(True, 25))
    d.text((28 + w, 74), "X", font=F(True, 25), fill=VOLT)
    cx, cy, r = SW - 54, 88, 25
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(20, 30, 52), outline=LINE, width=2)
    ctext(d, cx, cy - 16, initial, F(True, 26), VOLT)
    d.line([(28, 126), (SW - 28, 126)], fill=(28, 38, 62), width=2)

def mfield(d, x, y, w, label, value, ph=False, h=54, size=24, hint=None):
    d.text((x, y), label, font=F(False, 19), fill=MUTED)
    if hint:
        hw = d.textlength(hint, font=F(False, 18))
        d.text((x + w - hw, y + 2), hint, font=F(False, 18), fill=DIM)
    yy = y + 28
    rr(d, [x, yy, x + w, yy + h], 12, fill=FIELD, outline=FIELD_LINE, width=2)
    d.text((x + 16, yy + (h - size) // 2 - 2), value, font=F(False, size), fill=DIM if ph else INK)
    return yy + h

def mbtn(d, x, y, w, h, label, size=27, primary=True):
    if primary:
        rr(d, [x, y, x + w, y + h], 15, fill=VOLT)
        ctext(d, x + w / 2, y + (h - size) // 2 - 2, label, F(True, size), DARKTXT)
    else:
        rr(d, [x, y, x + w, y + h], 15, fill=(13, 18, 33), outline=LINE, width=2)
        ctext(d, x + w / 2, y + (h - size) // 2 - 2, label, F(True, size), SOFT)
    return (x + w / 2, y + h / 2)

def mbadge(d, x, y, s):
    f = F(True, 17); tw = d.textlength(s, font=f) + 30
    rr(d, [x, y, x + tw, y + 32], 16, fill=VOLT)
    d.ellipse([x + 11, y + 12, x + 19, y + 20], fill=DARKTXT)
    d.text((x + 25, y + 6), s, font=f, fill=DARKTXT)
    return tw

def mchip(d, x, y, s, color=SOFT, fill=(16, 24, 42)):
    f = F(True, 17); tw = d.textlength(s, font=f) + 28
    rr(d, [x, y, x + tw, y + 34], 17, fill=fill, outline=LINE, width=2)
    d.text((x + 14, y + 7), s, font=f, fill=color)
    return x + tw

def mmeter(d, x, y, w, pct, color=VOLT):
    rr(d, [x, y, x + w, y + 10], 5, fill=(30, 42, 68))
    rr(d, [x, y, x + max(12, int(w * pct)), y + 10], 5, fill=color)

def scr_home():
    img, d = scr_base(); status_bar(d); app_header(d)
    d.text((28, 168), "YOUR GAME.", font=F(True, 45), fill=INK)
    d.text((28, 222), "YOUR GLORY.", font=F(True, 45), fill=VOLT)
    y = wrapped(d, 28, 292, "More than a tournament. A proving ground for India's boldest players.", F(False, 23), MUTED, SW - 60, 32)
    tap = mbtn(d, 28, 392, SW - 56, 62, "Enter the arena  \u2192", 27)
    mbtn(d, 28, 470, SW - 56, 56, "Explore tournaments", 24, primary=False)
    x = 28
    x = mchip(d, x, 552, "Free entry") + 10
    x = mchip(d, x, 552, "48-player lobby")
    # next match card
    cy = 628
    rr(d, [28, cy, SW - 28, cy + 196], 18, fill=CARD, outline=LINE, width=2)
    mchip(d, 52, cy + 22, "NEXT DROP", EMBER)
    d.text((52, cy + 72), "Jaipur Fire Cup", font=F(True, 29), fill=INK)
    d.text((52, cy + 110), "Season 01 · Squad · First match soon", font=F(False, 20), fill=MUTED)
    d.text((52, cy + 150), "10 squads left", font=F(True, 21), fill=VOLT)
    mmeter(d, 52, cy + 180, SW - 104, 0.18, EMBER)
    return img, [(tap[0], tap[1], 0.0, 1.0)]

def scr_signup():
    img, d = scr_base(); status_bar(d)
    d.text((28, 84), "Create your", font=F(True, 38), fill=INK)
    d.text((28, 128), "account", font=F(True, 38), fill=VOLT)
    wrapped(d, 28, 184, "Free forever — set up your profile in minutes.", F(False, 21), MUTED, SW - 60, 28)
    y = 238
    y = mfield(d, 28, y, SW - 56, "Display name", "Aarav Sharma") + 16
    y = mfield(d, 28, y, SW - 56, "Username", "@aaravff") + 16
    y = mfield(d, 28, y, SW - 56, "Account type", "Player") + 16
    d.text((SW - 68, y - 52), "\u25be", font=F(True, 24), fill=MUTED)
    y = mfield(d, 28, y, SW - 56, "Email", "aarav@example.com") + 16
    y = mfield(d, 28, y, SW - 56, "Password", "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022", hint="12+ characters") + 24
    tap = mbtn(d, 28, y, SW - 56, 62, "Create account", 28)
    tw = d.textlength("Already registered?  ", font=F(False, 21))
    d.text(((SW - tw) / 2 - 70, y + 84), "Already registered?  ", font=F(False, 21), fill=MUTED)
    d.text(((SW - tw) / 2 - 70 + tw, y + 84), "Sign in", font=F(True, 21), fill=CYAN)
    return img, [(tap[0], tap[1], 0.0, 1.0)]

def scr_login():
    img, d = scr_base(); status_bar(d)
    d.text((28, 84), "Welcome", font=F(True, 38), fill=INK)
    d.text((28, 128), "back.", font=F(True, 38), fill=VOLT)
    wrapped(d, 28, 184, "Sign in to manage your tournaments, squads and profile.", F(False, 21), MUTED, SW - 60, 28)
    y = 252
    y = mfield(d, 28, y, SW - 56, "Email", "aarav@example.com") + 18
    y = mfield(d, 28, y, SW - 56, "Password", "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022") + 26
    tap = mbtn(d, 28, y, SW - 56, 62, "Sign in", 28)
    tw = d.textlength("New here?  ", font=F(False, 21))
    d.text(((SW - tw) / 2 - 80, y + 86), "New here?  ", font=F(False, 21), fill=MUTED)
    d.text(((SW - tw) / 2 - 80 + tw, y + 86), "Create an account", font=F(True, 21), fill=CYAN)
    cy = y + 160
    rr(d, [28, cy, SW - 28, cy + 118], 18, fill=CARD, outline=LINE, width=2)
    d.text((52, cy + 20), "\u2713", font=F(True, 28), fill=VOLT)
    wrapped(d, 92, cy + 22, "Joined tournaments and room details live on your dashboard.", F(False, 21), SOFT, SW - 160, 28)
    return img, [(tap[0], tap[1], 0.0, 1.0)]

def arena_card(d, x, y, w, mode, title, meta, badge, pct, pct_label, btn=None):
    h = 302
    rr(d, [x, y, x + w, y + h], 18, fill=CARD, outline=LINE, width=2)
    mchip(d, x + 20, y + 18, mode, CYAN)
    if badge:
        bw = d.textlength(badge, font=F(True, 16)) + 30
        rr(d, [x + w - bw - 18, y + 18, x + w - 18, y + 50], 16, fill=VOLT)
        d.text((x + w - bw - 6, y + 24), badge, font=F(True, 16), fill=DARKTXT)
    yy = wrapped(d, x + 20, y + 66, title, F(True, 27), INK, w - 40, 34)
    d.text((x + 20, y + 140), meta, font=F(False, 19), fill=MUTED)
    d.text((x + 20, y + 182), "Lobby fill", font=F(True, 16), fill=MUTED)
    tw = d.textlength(pct_label, font=F(True, 19))
    d.text((x + w - 20 - tw, y + 180), pct_label, font=F(True, 19), fill=INK)
    mmeter(d, x + 20, y + 208, w - 40, pct)
    tap = None
    if btn:
        tap = mbtn(d, x + 20, y + 234, w - 40, 52, btn, 24)
    return tap

def scr_arena():
    img, d = scr_base(); status_bar(d); app_header(d)
    d.text((28, 150), "Tournament Arena", font=F(True, 34), fill=INK)
    wrapped(d, 28, 198, "Free tournaments with open registration and audited results.", F(False, 20), MUTED, SW - 56, 27)
    y = 262
    y = mfield(d, 28, y, SW - 56, "", "Title, format or host", ph=True, h=50, size=22) + 14
    # filter chips (replace empty label offset visually fine)
    x = 28
    f = F(True, 16); s = "Registration open"; tw = d.textlength(s, font=f) + 32
    rr(d, [x, y, x + tw, y + 40], 20, fill=VOLT)
    ctext(d, x + tw / 2, y + 9, s, f, DARKTXT); x += tw + 10
    f = F(True, 16); s = "\u2713 Slots available"; tw = d.textlength(s, font=f) + 32
    rr(d, [x, y, x + tw, y + 40], 20, fill=(16, 24, 42), outline=LINE, width=2)
    ctext(d, x + tw / 2, y + 9, s, f, SOFT)
    tap = arena_card(d, 28, y + 66, SW - 56, "Free Fire · Squad", "Jaipur Fire Cup — Season 01",
                     "By BlazeZoneX Esports · 10 squads left", "Registration open", 0.18, "18%", "Join tournament  \u2192")
    arena_card(d, 28, y + 66 + 322, SW - 56, "Free Fire · Solo", "Midnight Mayhem Solo Blitz",
               "By Circuit Guild · 38 players left", "Registration open", 0.3, "30%", None)
    return img, [(tap[0], tap[1], 0.0, 1.0)]

def slot_grid(d, x, y, cols, cell_w, cell_h, gap, total, taken, selected):
    taps = {}
    for i in range(total):
        n = i + 1
        cx = x + (i % cols) * (cell_w + gap); cy = y + (i // cols) * (cell_h + gap)
        if n == selected:
            rr(d, [cx, cy, cx + cell_w, cy + cell_h], 12, fill=VOLT)
            ctext(d, cx + cell_w / 2, cy + 8, "\u2713", F(True, 19), DARKTXT)
            ctext(d, cx + cell_w / 2, cy + 30, str(n), F(True, 24), DARKTXT)
            taps[n] = (cx + cell_w / 2, cy + cell_h / 2)
        elif n in taken:
            rr(d, [cx, cy, cx + cell_w, cy + cell_h], 12, fill=(26, 34, 56), outline=LINE, width=1)
            ctext(d, cx + cell_w / 2, cy + 10, str(n), F(True, 20), DIM)
            ctext(d, cx + cell_w / 2, cy + 34, taken[n], F(True, 13), DIM)
        else:
            rr(d, [cx, cy, cx + cell_w, cy + cell_h], 12, fill=FIELD, outline=FIELD_LINE, width=2)
            ctext(d, cx + cell_w / 2, cy + (cell_h - 24) // 2 - 2, str(n), F(True, 24), SOFT)
    rows = (total + cols - 1) // cols
    return y + rows * cell_h + (rows - 1) * gap, taps

def scr_checkin():
    img, d = scr_base(); status_bar(d)
    d.text((30, 80), "\u2039", font=F(True, 44), fill=SOFT)
    d.text((66, 88), "Jaipur Fire Cup", font=F(True, 27), fill=INK)
    wrapped(d, 66, 124, "Season 01 · Squad", F(False, 20), MUTED, 300, 26)
    mbadge(d, 28, 148, "Registration open")
    cy = 204
    rr(d, [28, cy, SW - 28, cy + 176], 18, fill=CARD, outline=LINE, width=2)
    d.text((52, cy + 18), "First match", font=F(False, 19), fill=MUTED)
    d.text((52, cy + 46), "Sat, 8:00 PM IST", font=F(True, 24), fill=INK)
    d.text((52, cy + 82), "Registration closes", font=F(False, 19), fill=MUTED)
    d.text((52, cy + 110), "Sat, 5:00 PM IST", font=F(True, 24), fill=INK)
    d.text((52, cy + 142), "10 squads left to claim", font=F(True, 20), fill=VOLT)
    py = 404
    tracked(d, 28, py, "PLAYER CHECK-IN", F(True, 17), CYAN, 4)
    d.text((28, py + 28), "Pick your slot \u00b7 38 open", font=F(True, 25), fill=INK)
    d.text((28, py + 66), "Taken slots are locked.", font=F(False, 20), fill=MUTED)
    endy, tapsd = slot_grid(d, 28, py + 104, 6, 58, 52, 10, 18, {1: "@b1aze", 2: "@shadow", 4: "@arjun", 5: "@viper"}, 7)
    tap = mbtn(d, 28, endy + 22, SW - 56, 60, "Join tournament", 27)
    wrapped(d, 28, endy + 104, "Secure your slot before registration closes.", F(False, 20), MUTED, SW - 56, 27)
    return img, [(tap[0], tap[1], 0.0, 1.0)]

def scr_picker():
    img, d = scr_base(); status_bar(d)
    d.text((30, 80), "\u2039", font=F(True, 44), fill=SOFT)
    d.text((66, 88), "Player check-in", font=F(True, 27), fill=INK)
    d.text((28, 150), "Pick your slot", font=F(True, 40), fill=INK)
    wrapped(d, 28, 204, "38 of 48 open · Taken slots are locked.", F(False, 21), MUTED, SW - 56, 28)
    endy, tapsd = slot_grid(d, 28, 258, 4, 86, 76, 12, 24, {1: "@b1aze", 2: "@shadow", 4: "@arjun", 5: "@viper", 9: "@nova", 12: "@kai"}, 7)
    tap = mbtn(d, 28, endy + 26, SW - 56, 62, "Join tournament", 28)
    sel = tapsd[7]
    return img, [(sel[0], sel[1], 0.0, 0.5), (tap[0], tap[1], 0.5, 1.0)]

def scr_teams():
    img, d = scr_base(); status_bar(d)
    d.text((28, 78), "Duo & Squad entry", font=F(True, 33), fill=INK)
    wrapped(d, 28, 122, "Register a team — or join solo and let the host group you.", F(False, 21), MUTED, SW - 56, 28)
    cy = 176
    rr(d, [28, cy, SW - 28, cy + 472], 18, fill=CARD, outline=LINE, width=2)
    mchip(d, 52, cy + 18, "TEAM ENTRY", EMBER)
    d.text((52, cy + 62), "Register your Squad", font=F(True, 25), fill=INK)
    d.text((52, cy + 94), "10 team slots left", font=F(False, 20), fill=MUTED)
    def cfield(y, label, value, ph=False):
        d.text((52, y), label, font=F(False, 18), fill=MUTED)
        yy = y + 24
        rr(d, [52, yy, SW - 52, yy + 42], 10, fill=FIELD, outline=FIELD_LINE, width=2)
        d.text((66, yy + 9), value, font=F(False, 21), fill=DIM if ph else INK)
        return yy + 42
    y = cy + 124
    y = cfield(y, "Squad name", "Night Owls") + 8
    for i in range(1, 4):
        y = cfield(y, f"Teammate {i} @username", "teammate username", ph=True) + 8
    tap1 = mbtn(d, 52, y + 2, SW - 104, 50, "Register Squad (4 players)", 22)
    ry = cy + 496
    rr(d, [28, ry, SW - 28, ry + 248], 18, fill=(12, 22, 34), outline=CYAN, width=2)
    mchip(d, 52, ry + 18, "OPEN FOR RANDOM", CYAN)
    d.text((52, ry + 62), "No team name needed", font=F(True, 25), fill=INK)
    wrapped(d, 52, ry + 100, "Join individually — squads of 4 are auto-grouped by the host.", F(False, 21), SOFT, SW - 104, 29)
    tap2 = mbtn(d, 52, ry + 176, SW - 104, 54, "Join as random", 25)
    return img, [(tap1[0], tap1[1], 0.0, 0.5), (tap2[0], tap2[1], 0.5, 1.0)]

def scr_success():
    img, d = scr_base(); status_bar(d)
    cx, cy, r = SW / 2, 252, 74
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=VOLT, width=6)
    d.line([(cx - 36, cy + 2), (cx - 10, cy + 28), (cx + 40, cy - 28)], fill=VOLT, width=13, joint="curve")
    ctext(d, cx, 368, "You're registered", F(True, 42), INK)
    ctext(d, cx, 428, "Night Owls \u00b7 Slot #07", F(True, 25), VOLT)
    x = 28
    x = mchip(d, x, 476, "@aaravff (C)") + 10
    x = mchip(d, x, 476, "@viperx")
    x = 28
    x = mchip(d, x, 522, "@nova07") + 10
    x = mchip(d, x, 522, "@blazeit")
    cy2 = 588
    rr(d, [28, cy2, SW - 28, cy2 + 164], 18, fill=CARD, outline=LINE, width=2)
    d.text((52, cy2 + 20), "Room ID & password", font=F(True, 20), fill=MUTED)
    d.text((52, cy2 + 54), "\u2022\u2022\u2022\u2022\u2022\u2022", font=F(True, 30), fill=DIM)
    wrapped(d, 52, cy2 + 100, "Visible only to joined players once the host sends them.", F(False, 20), MUTED, SW - 104, 27)
    tap = mbtn(d, 28, 776, SW - 56, 56, "Open dashboard", 25, primary=False)
    ctext(d, cx, 856, "Be ready 15 minutes early", F(True, 19), CYAN)
    return img, [(cx, cy, 0.0, 1.0)]
SCREENS = [scr_home, scr_signup, scr_login, scr_arena, scr_checkin, scr_picker, scr_teams, scr_success]

# ---------------- iPhone sprite ----------------
DEV_W, DEV_H, PAD, INSET = 460, 966, 26, 13
SPR_W, SPR_H = DEV_W + 2 * PAD, DEV_H + 2 * PAD

def metal_gradient(w, h):
    stops = [(0.0, (158, 161, 170)), (0.18, (92, 94, 102)), (0.5, (58, 60, 67)), (0.82, (100, 102, 110)), (1.0, (150, 152, 160))]
    img = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(img)
    for x in range(w):
        t = x / max(1, w - 1)
        for i in range(len(stops) - 1):
            if stops[i][0] <= t <= stops[i + 1][0]:
                lt = (t - stops[i][0]) / (stops[i + 1][0] - stops[i][0])
                col = lerp(stops[i][1], stops[i + 1][1], lt); break
        d.line([(x, 0), (x, h)], fill=col)
    return img

def rounded_mask(w, h, rad):
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], radius=rad, fill=255)
    return m

def make_phone(screen):
    spr = Image.new("RGBA", (SPR_W, SPR_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(spr)
    x0, y0 = PAD, PAD
    # side buttons
    for yy, hh in ((150, 34), (200, 58), (270, 58)):
        rr(d, [x0 - 5, y0 + yy, x0 + 2, y0 + yy + hh], 3, fill=(74, 76, 84, 255))
    rr(d, [x0 + DEV_W - 2, y0 + 170, x0 + DEV_W + 5, y0 + 258], 3, fill=(74, 76, 84, 255))
    # titanium frame
    frame = metal_gradient(DEV_W, DEV_H)
    spr.paste(frame, (x0, y0), rounded_mask(DEV_W, DEV_H, 68))
    d = ImageDraw.Draw(spr)
    rr(d, [x0 + 5, y0 + 5, x0 + DEV_W - 5, y0 + DEV_H - 5], 63, fill=(7, 7, 9, 255))
    # screen
    sx, sy = x0 + INSET, y0 + INSET
    scr_mask = rounded_mask(SW, SH, 50)
    spr.paste(screen, (sx, sy), scr_mask)
    # glare
    glare = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glare)
    gd.polygon([(70, 0), (230, 0), (60, SH), (-110, SH)], fill=(255, 255, 255, 20))
    glare = glare.filter(ImageFilter.GaussianBlur(28))
    ga = ImageChops.darker(glare.split()[3], scr_mask)
    glare.putalpha(ga)
    spr.alpha_composite(glare, (sx, sy))
    d = ImageDraw.Draw(spr)
    # dynamic island
    iw, ih = 152, 40
    ix = x0 + (DEV_W - iw) // 2; iy = sy + 17
    rr(d, [ix, iy, ix + iw, iy + ih], 20, fill=(0, 0, 0, 255))
    cx2, cy2 = ix + iw - 30, iy + ih // 2
    d.ellipse([cx2 - 10, cy2 - 10, cx2 + 10, cy2 + 10], fill=(18, 24, 38, 255))
    d.ellipse([cx2 - 4, cy2 - 4, cx2 + 4, cy2 + 4], fill=(38, 74, 116, 255))
    d.ellipse([cx2 - 6, cy2 - 7, cx2 - 2, cy2 - 3], fill=(140, 170, 210, 255))
    d.ellipse([ix + 18, iy + 13, ix + 26, iy + 21], fill=(22, 26, 34, 255))
    # home indicator
    hw = 150
    hx = x0 + (DEV_W - hw) // 2; hy = y0 + DEV_H - INSET - 22
    hi = Image.new("RGBA", (SPR_W, SPR_H), (0, 0, 0, 0))
    ImageDraw.Draw(hi).rounded_rectangle([hx, hy, hx + hw, hy + 9], radius=4, fill=(255, 255, 255, 190))
    spr.alpha_composite(hi)
    return spr

def make_reflection(sprite):
    refl = sprite.transpose(Image.FLIP_TOP_BOTTOM)
    h = refl.height
    grad = Image.new("L", (1, h))
    gp = grad.load()
    for yy in range(h):
        gp[0, yy] = int(255 * max(0.0, 1.0 - yy / (h * 0.62)) ** 1.4)
    grad = grad.resize((refl.width, h)).filter(ImageFilter.GaussianBlur(3))
    a = refl.split()[3]
    a = ImageChops.multiply(a, grad.point(lambda v: int(v * 0.42)))
    refl.putalpha(a)
    return refl.filter(ImageFilter.GaussianBlur(2))

def make_shadow(w=560):
    img = Image.new("RGBA", (w + 80, 150), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([40, 30, w + 40, 120], fill=(0, 0, 0, 170))
    return img.filter(ImageFilter.GaussianBlur(26))

def backdrop(glow_x, glow_color):
    img = Image.new("RGB", (FW, FH), (5, 6, 11))
    d = ImageDraw.Draw(img)
    for y in range(FH):
        d.line([(0, y), (FW, y)], fill=lerp((6, 7, 13), (11, 14, 26), y / FH))
    ov = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    od.ellipse([glow_x - 520, 90, glow_x + 520, 1010], fill=glow_color + (52,))
    od.ellipse([FW/2 - 700, 800, FW/2 + 700, 1250], fill=(255, 255, 255, 16))
    # vignette
    od.rounded_rectangle([-260, -260, FW + 260, FH + 260], radius=320, outline=(0, 0, 0, 150), width=340)
    ov = ov.filter(ImageFilter.GaussianBlur(120))
    return Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB")

# ---------------- text blocks ----------------
def text_block(lines, sub, w=820):
    # estimate height
    img = Image.new("RGBA", (w, 560), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    y = 0
    return img, d

def make_text_sprite(eyebrow, line1, line2, sub, accent=VOLT, w=840, align_left=True):
    img = Image.new("RGBA", (w, 520), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    y = 8
    if eyebrow:
        tracked(d, 4, y, eyebrow, F(True, 25), accent, 7)
        y += 52
    d.text((0, y), line1, font=F(True, 96), fill=INK); y += 108
    d.text((0, y), line2, font=F(True, 96), fill=accent); y += 128
    if sub:
        yy = y + 6
        for ln in wrap(d, sub, F(False, 33), w - 30):
            d.text((2, yy), ln, font=F(False, 33), fill=(172, 184, 208)); yy += 47
    # tight crop
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img

def make_title_sprite():
    w = FW
    img = Image.new("RGBA", (w, 330), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    tracked(d, 0, 0, "", F(True, 1), VOLT)  # noop warm
    s = "BLAZEZONE X"
    total = sum(d.textlength(c, font=F(True, 30)) + 10 for c in s) - 10
    x = (w - total) / 2
    for ch in s:
        col = VOLT if ch == "X" else INK
        d.text((x, 6), ch, font=F(True, 30), fill=col)
        x += d.textlength(ch, font=F(True, 30)) + 10
    ctext(d, w/2, 56, "Your game.", F(True, 104), INK)
    ctext(d, w/2, 174, "Your glory.", F(True, 104), VOLT)
    return img

# ---------------- scene definitions ----------------
SCENES = [
    dict(n=1, screen=0, pos="center", scale=0.80,
         eyebrow=None, line1=None, line2=None, sub=None, glow=(166, 102, 255)),
    dict(n=2, screen=1, pos="right", scale=0.85,
         eyebrow="STEP 1 \u00b7 SIGN UP", line1="Sign up", line2="in seconds.",
         sub="Tap Enter the arena, then create your free account. It's free forever.", glow=(200, 255, 77)),
    dict(n=3, screen=2, pos="left", scale=0.85,
         eyebrow="STEP 2 \u00b7 LOG IN", line1="Welcome", line2="back.",
         sub="Log in with the same email and password — pick up right where you left off.", glow=(53, 213, 255)),
    dict(n=4, screen=3, pos="right", scale=0.85,
         eyebrow="STEP 3 \u00b7 TOURNAMENTS", line1="Find your", line2="lobby.",
         sub="Filter open tournaments. Every card shows slots left — and a Join button.", glow=(200, 255, 77)),
    dict(n=5, screen=4, pos="left", scale=0.85,
         eyebrow="STEP 3 \u00b7 JOIN", line1="Tap Join", line2="tournament.",
         sub="Signed in goes straight to check-in. Signed out? Sign in first — then you're right back.", glow=(255, 158, 77)),
    dict(n=6, screen=5, pos="right", scale=0.85,
         eyebrow="STEP 3 \u00b7 CHECK-IN", line1="Pick your", line2="slot.",
         sub="Open slots are yours to claim. Taken ones are locked.", glow=(200, 255, 77)),
    dict(n=7, screen=6, pos="left", scale=0.85,
         eyebrow="STEP 3 \u00b7 TEAMS", line1="Team up,", line2="or random.",
         sub="Register a full roster — or join solo and let the host group you automatically.", glow=(53, 213, 255)),
    dict(n=8, screen=7, pos="right", scale=0.85,
         eyebrow="MATCH DAY", line1="You're in.", line2="Free to play.",
         sub="Room ID & password appear here on match day. See you in the arena.", glow=(166, 102, 255)),
]

def phone_xy(pos, scale):
    sw, sh = SPR_W * scale, SPR_H * scale
    y = 344 if pos == "center" else 96
    if pos == "right": x = FW - sw - 150
    elif pos == "left": x = 150
    else: x = (FW - sw) / 2
    return int(x), int(y)

def prepare_scene(sc):
    screen, taps = SCREENS[sc["screen"]]()
    spr = make_phone(screen)
    if sc["scale"] != 1.0:
        spr = spr.resize((int(SPR_W * sc["scale"]), int(SPR_H * sc["scale"])), Image.LANCZOS)
    refl = make_reflection(spr)
    px, py = phone_xy(sc["pos"], sc["scale"])
    glow_x = px + spr.width / 2
    back = backdrop(glow_x, sc["glow"])
    if sc["n"] == 1:
        txt = make_title_sprite()
        txt_box = ((FW - txt.width) // 2, 64)
    else:
        txt = make_text_sprite(sc["eyebrow"], sc["line1"], sc["line2"], sc["sub"])
        if sc["pos"] == "right":
            txt_box = (96, 352)
        else:
            txt_box = (FW - 96 - txt.width, 352)
    # tap points -> frame coords (unscaled phone geometry inside sprite)
    ftaps = []
    for (sx, sy, f0, f1) in taps:
        fx = px + (PAD + INSET + sx) * sc["scale"]
        fy = py + (PAD + INSET + sy) * sc["scale"]
        ftaps.append((fx, fy, f0, f1))
    shadow = make_shadow(int(spr.width * 1.02))
    return dict(spr=spr, refl=refl, back=back, txt=txt, txt_box=txt_box, ftaps=ftaps, px=px, py=py, shadow=shadow)

def ease_out(t):
    return 1 - (1 - t) ** 3

def render_frame(prep, sc, t, dur):
    frame = prep["back"].copy()
    phase = sc["n"] * 1.37
    bob = int(round(9 * math.sin(2 * math.pi * t / 3.4 + phase)))
    drift = int(round(4 * math.sin(2 * math.pi * t / 4.7 + phase + 1.2)))
    px, py = prep["px"] + drift, prep["py"] + bob
    spr = prep["spr"]
    # reflection
    ry = py + spr.height + 8
    if ry < FH:
        frame.paste(prep["refl"], (px, ry), prep["refl"])
    # shadow
    sh = prep["shadow"]
    sx = px + spr.width // 2 - sh.width // 2
    sy = py + spr.height + 6 - bob // 3
    frame.paste(sh, (sx, sy), sh)
    # phone
    frame.paste(spr, (px, py), spr)
    d = ImageDraw.Draw(frame)
    frac = t / dur if dur else 0
    for (fx, fy, f0, f1) in prep["ftaps"]:
        if f0 - 0.02 <= frac <= f1 + 0.02:
            fx += drift; fy += bob
            for k in (0.0, 0.5):
                p = ((t * 0.85) + k) % 1.0
                r = 12 + p * 52
                a = int(235 * (1 - p))
                d.ellipse([fx - r, fy - r, fx + r, fy + r], outline=VOLT + (a,) if False else VOLT, width=5)
            d.ellipse([fx - 6, fy - 6, fx + 6, fy + 6], fill=(255, 255, 255))
    # headline fade/rise
    if t > 0.15:
        f = ease_out(min(1.0, (t - 0.15) / 0.9))
        if f > 0:
            txt = prep["txt"]
            tx, ty = prep["txt_box"]
            ty += int(26 * (1 - f))
            layer = txt.copy()
            alpha = layer.split()[3].point(lambda v: int(v * f))
            layer.putalpha(alpha)
            frame.paste(layer, (tx, ty), layer)
    # fade in/out
    fade = 0.5
    a = 0.0
    if t < fade: a = 1 - t / fade
    elif t > dur - fade: a = (t - (dur - fade)) / fade
    if a > 0:
        black = Image.new("RGBA", (FW, FH), (0, 0, 0, 255))
        mask = Image.new("L", (FW, FH), int(255 * a))
        frame.paste(black, (0, 0), mask)
    return frame

def audio_dur(path):
    r = subprocess.run([FF, "-i", path], capture_output=True, text=True)
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", r.stderr)
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-3000:]); sys.exit(1)
    return r

def build(test=False):
    scene_files = []
    total = 0.0
    for sc in SCENES:
        prep = prepare_scene(sc)
        adur = audio_dur(os.path.join(AUD, f"seg{sc['n']:02d}.mp3"))
        dur = max(adur + 1.1, 8.5)
        total += dur
        print(f"scene {sc['n']}: audio {adur:.1f}s dur {dur:.1f}s taps {len(prep['ftaps'])}")
        if test:
            fr = render_frame(prep, sc, 3.2, dur)
            fr.save(os.path.join(WORK, f"test{sc['n']:02d}.png"))
            continue
        out = os.path.join(WORK, f"scene{sc['n']:02d}.mp4")
        cmd = [FF, "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{FW}x{FH}", "-r", str(FPS),
               "-i", "-", "-i", os.path.join(AUD, f"seg{sc['n']:02d}.mp3"),
               "-map", "0:v", "-map", "[a]",
               "-filter_complex", "[1:a]apad=pad_dur=2,aresample=44100[a]",
               "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
               "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-t", f"{dur:.2f}", out]
        errlog = open(os.path.join(WORK, f"enc{sc['n']:02d}.log"), "w")
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=errlog)
        nframes = int(round(dur * FPS))
        for i in range(nframes):
            proc.stdin.write(render_frame(prep, sc, i / FPS, dur).tobytes())
        proc.stdin.close(); proc.wait()
        errlog.close()
        if proc.returncode != 0:
            print(f"encode failed scene {sc['n']}:")
            print(open(os.path.join(WORK, f"enc{sc['n']:02d}.log")).read()[-2500:]); sys.exit(1)
        scene_files.append(out)
    print(f"total {total:.1f}s")
    if test:
        from PIL import Image as I
        sheet = I.new("RGB", (640 * 2, 360 * 4), (20, 20, 20))
        for i in range(8):
            im = I.open(os.path.join(WORK, f"test{i+1:02d}.png")).resize((640, 360))
            sheet.paste(im, ((i % 2) * 640, (i // 2) * 360))
        sheet.save(os.path.join(BASE, "contact-sheet-pro.png"))
        print("test sheet saved")
        return
    lst = os.path.join(WORK, "concat.txt")
    with open(lst, "w") as f:
        for o in scene_files: f.write(f"file '{os.path.abspath(o)}'\n")
    merged = os.path.join(WORK, "merged.mp4")
    run([FF, "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", merged])
    # music pad
    sr = 44100; mdur = total + 1.0
    freqs = [110.0, 164.81, 220.0, 261.63, 329.63, 440.0]
    gains = [0.50, 0.34, 0.28, 0.22, 0.18, 0.10]
    samples = []
    for n in range(int(sr * mdur)):
        t = n / sr
        env = min(1.0, t / 2.5) * min(1.0, max(0.0, (mdur - t) / 3.5))
        lfo = 0.85 + 0.15 * math.sin(2 * math.pi * 0.07 * t)
        v = sum(g * math.sin(2 * math.pi * fr * t) for fr, g in zip(freqs, gains))
        v += 0.04 * math.sin(2 * math.pi * 880.0 * t) * (0.5 + 0.5 * math.sin(2 * math.pi * 0.11 * t))
        samples.append(v * env * lfo)
    peak = max(abs(x) for x in samples) or 1.0
    scale = 0.5 / peak
    with wave.open(os.path.join(WORK, "music.wav"), "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(sr)
        buf = bytearray()
        for v in samples:
            s16 = int(max(-1.0, min(1.0, v * scale)) * 32767)
            buf += struct.pack("<hh", s16, s16)
        wf.writeframes(bytes(buf))
    final = os.path.join(os.path.dirname(BASE), "blazezonex-tutorial-pro.mp4")
    fc = (f"[1:a]volume=0.20[m];[0:a][m]amix=inputs=2:duration=first:normalize=0,"
          f"afade=t=out:st={max(0.0, total - 1.8):.2f}:d=1.8[a]")
    run([FF, "-y", "-i", merged, "-i", os.path.join(WORK, "music.wav"),
         "-filter_complex", fc, "-map", "0:v", "-map", "[a]",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "44100",
         "-metadata", "title=BlazeZoneX Tutorial - Sign Up, Log In & Join a Tournament (Pro)",
         "-movflags", "+faststart", final])
    # poster from title scene
    run([FF, "-y", "-ss", "4", "-i", final, "-frames:v", "1", os.path.join(BASE, "poster-pro.png")])
    print("final:", final, f"{os.path.getsize(final)/1e6:.1f} MB, {total:.0f}s")

if __name__ == "__main__":
    build(test=("test" in sys.argv))
