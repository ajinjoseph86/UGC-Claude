"""The Tortoise & the Hare - 12 second clay-style stop-motion, made entirely in code.

Everything (characters, sets, text, music, sound effects) is drawn/synthesised here.
Run: python3 make_video.py  ->  tortoise_and_hare_12s.mp4
"""
import math, random, os, wave, subprocess
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, SS = 1280, 720, 2          # logical size, supersample factor
FPS = 12                          # stop-motion pose rate ("on twos" at 24fps)
DUR = 12.0
NF = int(DUR * FPS)
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "tortoise_and_hare_12s.mp4")
FONT = "/usr/share/fonts/opentype/inter/Inter-Black.otf"
FONT2 = "/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf"
_fonts = {}


def font(sz, path=FONT):
    k = (sz, path)
    if k not in _fonts:
        _fonts[k] = ImageFont.truetype(path, int(sz * SS))
    return _fonts[k]


def sh(c, k):
    return tuple(max(0, min(255, int(v * k))) for v in c)


def mix(a, b, k):
    return tuple(int(a[i] * (1 - k) + b[i] * k) for i in range(3))


def ellpts(cx, cy, rx, ry, a=0.0, n=44, t0=0.0, t1=2 * math.pi):
    ca, sa = math.cos(a), math.sin(a)
    out = []
    for i in range(n + 1):
        t = t0 + (t1 - t0) * i / n
        x, y = rx * math.cos(t), ry * math.sin(t)
        out.append((cx + x * ca - y * sa, cy + x * sa + y * ca))
    return out


class C:
    """Canvas in logical coords, drawn at SS resolution."""
    def __init__(self, img):
        self.img = img
        self.d = ImageDraw.Draw(img)

    def poly(self, pts, fill):
        self.d.polygon([(x * SS, y * SS) for x, y in pts], fill=fill)

    def line(self, pts, fill, w):
        self.d.line([(x * SS, y * SS) for x, y in pts], fill=fill, width=int(w * SS), joint="curve")

    def rect(self, x0, y0, x1, y1, fill):
        self.d.rectangle([x0 * SS, y0 * SS, x1 * SS, y1 * SS], fill=fill)

    def clay(self, cx, cy, rx, ry, a, col, flat=False):
        self.poly(ellpts(cx, cy, rx + 2.2, ry + 2.2, a), sh(col, 0.55))
        if flat:
            self.poly(ellpts(cx, cy, rx, ry, a), col)
            return
        self.poly(ellpts(cx, cy, rx, ry, a), sh(col, 0.82))
        self.poly(ellpts(cx - rx * 0.06, cy - ry * 0.07, rx * 0.92, ry * 0.9, a), col)
        self.poly(ellpts(cx - rx * 0.3, cy - ry * 0.34, rx * 0.38, ry * 0.3, a), mix(col, (255, 255, 255), 0.35))


class Rig:
    """Local character space: origin at feet, facing right. f=-1 mirrors."""
    def __init__(self, c, ox, oy, f=1, sc=1.0, rot=0.0):
        self.c, self.ox, self.oy, self.f, self.sc, self.rot = c, ox, oy, f, sc, rot

    def p(self, x, y):
        cr, sr = math.cos(self.rot), math.sin(self.rot)
        x2, y2 = x * cr - y * sr, x * sr + y * cr
        return self.ox + self.f * x2 * self.sc, self.oy + y2 * self.sc

    def ell(self, x, y, rx, ry, a, col, flat=False):
        X, Y = self.p(x, y)
        self.c.clay(X, Y, rx * self.sc, ry * self.sc, self.f * (a + self.rot), col, flat)

    def poly(self, pts, col):
        self.c.poly([self.p(x, y) for x, y in pts], col)

    def line(self, pts, col, w):
        self.c.line([self.p(x, y) for x, y in pts], col, w * self.sc)


# ---------------------------------------------------------------- characters
FUR, CREAM, PINK, INK = (178, 140, 104), (244, 230, 204), (236, 146, 160), (40, 30, 30)


def hare(c, x, y, f=1, run=None, lean=0.0, eyes="open", mouth="smile", ear=0.0, bob=0.0, sc=1.0):
    r = Rig(c, x, y, f, sc, lean)
    ph = run if run is not None else 0.0
    s = math.sin(ph) if run is not None else 0.0
    b = bob - (7 * abs(math.sin(ph)) if run is not None else 0)
    r.ell(-48, -62 + b, 13, 12, 0, (248, 244, 236))                       # tail
    r.ell(24, -160 + b, 11, 40, -0.35 + ear, FUR); r.ell(24, -158 + b, 5, 29, -0.35 + ear, PINK, True)
    r.ell(-26, -36 + b, 30, 26, 0, FUR)                                   # haunch
    r.ell(-20 + 22 * s, -8, 28, 9, 0, FUR)                                # back foot
    r.ell(0, -62 + b, 46, 40, -0.25, FUR)                                 # body
    r.ell(14, -58 + b, 24, 26, -0.2, CREAM)                               # belly
    r.ell(30 - 18 * s, -18, 9, 21, -0.5 * s, FUR)                         # front leg
    r.ell(42, -112 + b, 32, 29, 0, FUR)                                   # head
    r.ell(46, -165 + b, 11, 40, 0.12 + ear, FUR); r.ell(46, -163 + b, 5, 29, 0.12 + ear, PINK, True)
    r.ell(64, -101 + b, 15, 11, 0, CREAM)                                 # muzzle
    r.ell(48, -103 + b, 7, 4.5, 0, (232, 160, 150), True)                 # blush
    if eyes == "open":
        r.ell(53, -121 + b, 8, 10, 0, (255, 255, 255), True); r.ell(56, -120 + b, 4.5, 6.5, 0, INK, True)
        r.ell(54, -123 + b, 1.8, 1.8, 0, (255, 255, 255), True)
    elif eyes == "wide":
        r.ell(53, -123 + b, 12, 14, 0, (255, 255, 255), True); r.ell(55, -123 + b, 3.5, 4, 0, INK, True)
    elif eyes == "sad":
        r.line([(45, -122 + b), (53, -118 + b), (61, -122 + b)], INK, 3)
    else:
        r.line([(45, -120 + b), (53, -116 + b), (61, -120 + b)], INK, 3)
    r.ell(75, -106 + b, 5, 4, 0, PINK, True)
    if mouth == "open":
        r.ell(68, -94 + b, 6, 7, 0, (120, 40, 50), True)
    elif mouth == "frown":
        r.line([(62, -92 + b), (67, -96 + b), (72, -92 + b)], INK, 2.5)
    else:
        r.line([(62, -97 + b), (67, -93 + b), (72, -97 + b)], INK, 2.5)
    for dy in (-4, 4):
        r.line([(72, -102 + b), (92, -104 + b + dy * 2)], (90, 70, 60), 1.5)
    r.ell(40, -72 + b, 8, 19, 0.5 - 0.6 * s, FUR)                         # arm


def hare_sleep(c, x, y, t):
    r = Rig(c, x, y, 1, 1.0)
    br = 1 + 0.05 * math.sin(t * 5)
    r.ell(-64, -36, 12, 11, 0, (248, 244, 236))
    r.ell(-10, -62, 10, 42, 1.35, FUR); r.ell(-10, -62, 4, 30, 1.35, PINK, True)
    r.ell(0, -32 * br, 62, 30 * br, 0, FUR)
    r.ell(-32, -30, 28, 24, 0, FUR)
    r.ell(10, -24, 30, 14, 0, CREAM)
    r.ell(70, -8, 22, 7, 0, FUR)
    r.ell(56, -40, 30, 26, 0.1, FUR)
    r.ell(4, -70, 10, 40, 1.45, FUR); r.ell(4, -70, 4, 29, 1.45, PINK, True)
    r.ell(76, -30, 14, 10, 0, CREAM)
    r.line([(56, -46), (63, -42), (70, -46)], INK, 3)
    r.ell(88, -34, 5, 4, 0, PINK, True)


SKIN, SHELL, RIM, PATCH = (150, 182, 96), (84, 128, 62), (180, 148, 80), (126, 164, 82)


def tortoise(c, x, y, f=1, walk=0.0, sc=1.0, bob=0.0, cheer=False):
    r = Rig(c, x, y, f, sc, 0)
    hb = 2.5 * math.sin(2 * walk) + bob
    for lx, off in ((-52, 0), (-18, math.pi), (26, math.pi), (58, 0)):
        p = walk + off
        r.ell(lx + 9 * math.cos(p), -14 - max(0, math.sin(p)) * 9, 14, 17, 0, SKIN)
    r.poly([(-78, -22 + hb), (-98, -12), (-76, -12 + hb)], sh(SKIN, 0.85))
    hy = -12 if cheer else 0
    r.ell(74, -34 + hb + hy / 2, 20, 13, -0.35, SKIN)
    r.ell(98, -50 + hb + hy, 25, 21, 0, SKIN)
    r.ell(95, -66 + hb + hy, 22, 5, -0.12, (214, 62, 58))                 # sweatband
    r.ell(106, -56 + hb + hy, 7, 8, 0, (255, 255, 255), True); r.ell(108, -55 + hb + hy, 4, 5, 0, INK, True)
    r.ell(106.5, -57.5 + hb + hy, 1.5, 1.5, 0, (255, 255, 255), True)
    r.ell(112, -45 + hb + hy, 5, 3.5, 0, (226, 150, 140), True)
    r.line([(103, -41 + hb + hy), (110, -36 + hb + hy), (118, -40 + hb + hy)], INK, 2.5)
    r.ell(0, -26 + hb, 86, 14, 0, RIM)
    dome = ellpts(0, -28 + hb, 80, 66, 0, 40, math.pi, 2 * math.pi)
    r.poly([(px, py - 2.5) for px, py in ellpts(0, -28 + hb, 82.5, 68.5, 0, 40, math.pi, 2 * math.pi)], sh(SHELL, 0.55))
    r.poly(dome, SHELL)
    for px, py, rx, ry in ((-42, -46, 19, 14), (0, -68, 22, 15), (42, -46, 19, 14), (-20, -36, 13, 8), (20, -36, 13, 8)):
        r.ell(px, py + hb, rx, ry, 0, PATCH)
    r.ell(-24, -72 + hb, 22, 9, -0.3, mix(SHELL, (255, 255, 255), 0.3), True)


# ---------------------------------------------------------------- set pieces
START, TREE, FINISH = 600, 2050, 3500
LANE_H, LANE_T = 592, 628


def tree(c, sx, base, sc=1.0):
    trunk = (122, 86, 56)
    c.poly([(sx - 16 * sc, base), (sx - 10 * sc, base - 120 * sc), (sx + 10 * sc, base - 120 * sc), (sx + 16 * sc, base)], sh(trunk, 0.6))
    c.poly([(sx - 13 * sc, base), (sx - 8 * sc, base - 118 * sc), (sx + 8 * sc, base - 118 * sc), (sx + 13 * sc, base)], trunk)
    for i, (dx, dy, rx, ry) in enumerate(((-48, -140, 52, 44), (46, -145, 54, 46), (0, -190, 64, 52), (-22, -120, 46, 34), (28, -118, 48, 36))):
        c.clay(sx + dx * sc, base + dy * sc, rx * sc, ry * sc, 0, [(70, 140, 70), (82, 156, 74), (64, 128, 62)][i % 3])


def flowers(c, cam):
    rng = random.Random(3)
    for i in range(70):
        wx = i * 70 + rng.uniform(0, 50)
        y = rng.choice([rng.uniform(510, 540), rng.uniform(655, 705)])
        sx = wx - cam
        if -20 < sx < W + 20:
            col = rng.choice([(240, 90, 110), (250, 210, 80), (250, 250, 250), (180, 120, 220)])
            if rng.random() < 0.3:
                c.clay(sx, y, 10, 6, 0, (150, 150, 140))
            else:
                c.line([(sx, y), (sx, y - 14)], (60, 120, 50), 2)
                c.clay(sx, y - 16, 6, 6, 0, col, True)
                c.clay(sx, y - 16, 2.5, 2.5, 0, (250, 200, 60), True)


def banner(c, wx, cam, label, t, broken_at=None):
    sx = wx - cam
    if not (-250 < sx < W + 250):
        return
    for py in range(548, 640, 15):
        for k in range(2):
            col = (30, 30, 30) if ((py - 548) // 15 + k) % 2 else (250, 250, 250)
            c.rect(sx + k * 12 - 12, py, sx + k * 12, py + 15, col)
    for px in (sx - 90, sx + 90):
        c.rect(px - 6, 330, px + 6, 548, (110, 80, 50))
    c.poly([(sx - 110, 315), (sx + 110, 315), (sx + 110, 370), (sx - 110, 370)], sh((220, 60, 60), 0.6))
    c.poly([(sx - 106, 319), (sx + 106, 319), (sx + 106, 366), (sx - 106, 366)], (220, 60, 60))
    f = font(30)
    tw = c.d.textlength(label, font=f) / SS
    c.d.text(((sx - tw / 2) * SS, 323 * SS), label, font=f, fill=(255, 245, 225))


def tape(c, wx, cam, t, broken_at):
    sx = wx - cam
    red = (225, 40, 40)
    c.rect(sx - 3, 495, sx + 3, 548, (240, 240, 240))
    if broken_at is None or t < broken_at:
        c.line([(sx, 500), (sx + 6, 560), (sx, 610)], red, 4)
    else:
        k = min(1, (t - broken_at) * 3)
        c.line([(sx, 500), (sx + 20 + 20 * k, 520 + 25 * k)], red, 4)
        c.line([(sx, 610), (sx + 30 + 20 * k, 640 - 5 * k)], red, 4)


def tape_post_near(c, wx, cam):
    sx = wx - cam
    c.rect(sx - 3, 605, sx + 3, 660, (240, 240, 240))


SKY = None


def background(c, cam, t):
    global SKY
    if SKY is None:
        g = np.linspace(0, 1, H * SS)[:, None]
        top, bot = np.array([128, 196, 236]), np.array([232, 242, 222])
        arr = (top * (1 - g) + bot * g)[:, None, :].repeat(W * SS, 1).astype(np.uint8)
        SKY = Image.fromarray(arr)
    c.img.paste(SKY)
    # sun
    for i in range(12):
        a = i * math.pi / 6 + int(t * 4) * 0.08
        c.clay(1120 + 78 * math.cos(a), 105 + 78 * math.sin(a), 14, 6, a, (252, 196, 70), True)
    c.clay(1120, 105, 56, 56, 0, (252, 214, 84))
    # clouds
    for i in range(7):
        sx = (i * 430 + 120 - cam * 0.22 + t * 14) % (W + 400) - 200
        cy = 85 + (i % 3) * 48
        for dx, dy, rx, ry in ((-40, 8, 38, 26), (40, 8, 40, 26), (0, -10, 48, 34)):
            c.clay(sx + dx, cy + dy, rx, ry, 0, (252, 252, 250))
    # hills
    for par, base, amp, col in ((0.35, 430, 32, (128, 176, 118)), (0.6, 480, 24, (98, 160, 84))):
        pts = [(x, base + amp * math.sin((x + cam * par) / 170) + amp * 0.5 * math.sin((x + cam * par) / 63 + 1)) for x in range(-20, W + 21, 16)]
        c.poly([(x, y - 3) for x, y in pts] + [(W + 20, H), (-20, H)], sh(col, 0.7))
        c.poly(pts + [(W + 20, H), (-20, H)], col)
    c.rect(0, 505, W, 548, (112, 180, 82))
    c.rect(0, 640, W, H, (100, 166, 72))
    for wx in (800, 1450, 2900, 3150, 3900):
        if -200 < wx - cam < W + 200:
            tree(c, wx - cam, 528, 0.8)
    if -300 < TREE - cam < W + 300:
        tree(c, TREE - cam, 540, 1.25)
    c.rect(0, 546, W, 549, (150, 115, 75))
    c.rect(0, 549, W, 640, (208, 172, 120))
    c.rect(0, 637, W, 642, (150, 115, 75))
    off = cam % 90
    for k in range(-1, 16):
        x0 = k * 90 - off
        c.rect(x0, 607, x0 + 45, 611, (246, 236, 214))
    rng = random.Random(9)
    for i in range(300):
        wx = i * 15 + rng.uniform(0, 15)
        py = rng.uniform(554, 634)
        if -5 < wx - cam < W + 5:
            c.clay(wx - cam, py, 2.5, 1.6, 0, (176, 142, 98), True)
    flowers(c, cam)


def shadow(c, sx, y, rx):
    c.poly(ellpts(sx, y, rx, 9, 0), (176, 140, 96))


def dust(c, sx, y, age, seed):
    if age < 0 or age > 0.7:
        return
    rng = random.Random(seed)
    for _ in range(4):
        dx, dy = rng.uniform(-25, 25), rng.uniform(-20, 0)
        rr = (10 + rng.uniform(0, 8)) * (1 + age * 1.5) * (1 - age / 0.8)
        c.clay(sx + dx - age * 40, y + dy - age * 30, rr, rr * 0.8, 0, (226, 206, 170))


def speedlines(c, sx, y, f):
    for i, dy in enumerate((-140, -100, -60)):
        c.line([(sx - f * (60 + i * 10), y + dy), (sx - f * (150 + i * 25), y + dy)], (255, 255, 255), 4)


def bubble(c, text, ax, ay, age, size=30):
    if age < 0:
        return
    k = 0.6 if age < 1 / FPS else 1.0
    f = font(size * k, FONT2)
    tw = c.d.textlength(text, font=f) / SS
    th = size * k
    bw, bh = tw + 40 * k, th + 34 * k
    bx = min(max(ax - bw / 2, 20), W - 20 - bw)
    by = ay - 60 - bh
    pad = 3
    c.poly([(ax - 14, by + bh - 4), (ax + 14, by + bh - 4), (ax + 4, ay - 18)], INK)
    c.d.rounded_rectangle([(bx - pad) * SS, (by - pad) * SS, (bx + bw + pad) * SS, (by + bh + pad) * SS], radius=int(22 * SS), fill=INK)
    c.d.rounded_rectangle([bx * SS, by * SS, (bx + bw) * SS, (by + bh) * SS], radius=int(20 * SS), fill=(255, 252, 244))
    c.poly([(ax - 10, by + bh - 2), (ax + 10, by + bh - 2), (ax + 3, ay - 24)], (255, 252, 244))
    c.d.text(((bx + 20 * k) * SS, (by + 14 * k) * SS), text, font=f, fill=INK)


def wobble(c, text, cx, cy, size, t, appear, fi, col=(255, 244, 220), stroke=(60, 30, 20), step=0.05):
    f = font(size)
    widths = [c.d.textlength(ch, font=f) / SS for ch in text]
    x = cx - sum(widths) / 2
    for i, ch in enumerate(text):
        if t < appear + i * step:
            x += widths[i]
            continue
        age = t - appear - i * step
        rng = random.Random(fi * 131 + i * 7)
        sc = 1.35 if age < 1 / FPS else 1.0
        if ch.strip():
            s = int(size * SS * 2.2)
            tile = Image.new("RGBA", (s, s), (0, 0, 0, 0))
            td = ImageDraw.Draw(tile)
            ff = font(size * sc)
            td.text((s / 2, s / 2), ch, font=ff, fill=col, anchor="mm", stroke_width=int(5 * SS * sc), stroke_fill=stroke)
            tile = tile.rotate(rng.uniform(-7, 7), resample=Image.BICUBIC)
            jy = rng.uniform(-3, 3)
            c.img.paste(tile, (int((x + widths[i] / 2) * SS - s / 2), int((cy + jy) * SS - s / 2)), tile)
        x += widths[i]


def felt_card(c, fi):
    c.rect(0, 0, W, H, (38, 92, 108))
    rng = random.Random(77)
    for _ in range(500):
        x, y = rng.uniform(0, W), rng.uniform(0, H)
        c.clay(x, y, 3, 1.4, rng.uniform(0, 3), (46, 102, 118), True)
    for k in range(0, W - 80, 28):
        c.rect(40 + k, 36, 54 + k, 40, (230, 210, 170)); c.rect(40 + k, H - 40, 54 + k, H - 36, (230, 210, 170))
    for k in range(0, H - 80, 28):
        c.rect(36, 40 + k, 40, 54 + k, (230, 210, 170)); c.rect(W - 40, 40 + k, W - 36, 54 + k, (230, 210, 170))


def confetti(c, t, t0):
    if t < t0:
        return
    rng = random.Random(5)
    for i in range(90):
        x0, sp, ph = rng.uniform(0, W), rng.uniform(260, 420), rng.uniform(0, 6)
        delay = rng.uniform(0, 0.5)
        tt = t - t0 - delay
        if tt < 0:
            continue
        y = -20 + sp * tt
        x = x0 + 30 * math.sin(tt * 4 + ph)
        col = rng.choice([(240, 80, 90), (250, 200, 60), (80, 170, 240), (130, 210, 110), (200, 120, 230)])
        c.poly(ellpts(x, y, 8, 4, tt * 5 + ph, 8), col)


# ---------------------------------------------------------------- timeline (12 s)
# 0.0-1.3 title | 1.3-3.1 boast | 3.1-4.2 countdown | 4.2-5.0 hare dashes
# 5.0-6.5 hare naps | 6.5-8.4 tortoise passes | 8.4-9.3 hare wakes & sprints
# 9.3-11.0 finish | 11.0-12.0 moral card


def ease(a):
    a = max(0.0, min(1.0, a))
    return a * a * (3 - 2 * a)


def render(fi):
    t = fi / FPS
    img = Image.new("RGB", (W * SS, H * SS))
    c = C(img)
    J = random.Random(fi * 7919)
    jit = lambda: (J.uniform(-1.3, 1.3), J.uniform(-1.0, 1.0))

    if t < 1.3:
        felt_card(c, fi)
        wobble(c, "The Tortoise", W / 2, 190, 92, t, 0.0, fi, step=0.04)
        wobble(c, "& the Hare", W / 2, 300, 92, t, 0.45, fi, col=(252, 206, 90), step=0.04)
        hare(c, 470 + jit()[0], 600, 1, bob=-abs(math.sin(t * 9)) * 18)
        tortoise(c, 790 + jit()[0], 600, -1, walk=t * 4)
    elif t < 11.0:
        if t < 3.1:
            cam = 0
        elif t < 5.0:
            cam = 200
        elif t < 9.3:
            cam = 1450
        else:
            cam = 2850
        background(c, cam, t)
        tb = None
        if t >= 9.3:
            tx = FINISH - 330 + min(t - 9.3, 1.05) * 400
            tb = 9.3 + (FINISH - 100 - (FINISH - 330)) / 400
            banner(c, FINISH, cam, "FINISH", t)
            tape(c, FINISH, cam, t, tb)
        if 3.1 <= t < 5.0:
            banner(c, START, cam, "START", t)
        actors = []  # (y, fn)

        if t < 3.1:  # boast
            hop = abs(math.sin((t - 1.3) * 8)) * 28
            jx, jy = jit()
            laugh = t > 2.3
            actors.append((LANE_H, lambda: (shadow(c, 450, 610, 55),
                                             hare(c, 450 + jx, 610 - hop + jy, 1, run=(t * 8 if hop > 6 else None),
                                                  mouth="open" if laugh else "smile", eyes="closed" if laugh else "open"))))
            actors.append((LANE_T, lambda: (shadow(c, 830, 622, 85), tortoise(c, 830 + jx * 0.5, 622, -1, walk=0))))
            post = lambda: (bubble(c, "Nobody is faster than ME!", 470, 470, t - 1.4),
                            bubble(c, "Wanna race?", 760, 540, t - 2.3) if t > 2.3 else None)
        elif t < 4.2:  # countdown
            jx, jy = jit()
            actors.append((LANE_H, lambda: (shadow(c, 520 - cam + 10, LANE_H, 55), hare(c, 520 - cam + jx, LANE_H + jy, 1, lean=0.12))))
            actors.append((LANE_T, lambda: (shadow(c, 470 - cam, LANE_T, 85), tortoise(c, 470 - cam + jx * 0.5, LANE_T, 1))))
            n = int((t - 3.1) / 0.28)
            label = ["3", "2", "1", "GO!"][min(n, 3)]
            post = lambda: wobble(c, label, W / 2, 200, 130, t, 3.1 + n * 0.28, fi)
        elif t < 5.0:  # hare dashes off
            a = t - 4.2
            hx = 520 + 2600 * a * a
            tx = 470 + 30 * a
            jx, jy = jit()
            actors.append((LANE_H, lambda: (dust(c, 540 - cam, LANE_H, a, 1), dust(c, 700 - cam, LANE_H, a - 0.2, 2),
                                             speedlines(c, hx - cam, LANE_H, 1),
                                             hare(c, hx - cam + jx, LANE_H + jy, 1, run=t * 22, lean=0.25, ear=-0.6))))
            actors.append((LANE_T, lambda: (shadow(c, tx - cam, LANE_T, 85), tortoise(c, tx - cam + jx * 0.4, LANE_T, 1, walk=t * 5))))
            post = lambda: wobble(c, "GO!", W / 2, 200, 130, t, 3.1 + 3 * 0.28, fi) if t < 4.5 else None
        elif t < 9.3:  # at the tree
            jx, jy = jit()
            if t < 5.6:  # arrive
                a = (t - 5.0) / 0.6
                hx = 1400 + 600 * ease(a)
                actors.append((LANE_H, lambda: (dust(c, hx - cam - 40, LANE_H, a * 0.6, 3), shadow(c, hx - cam, LANE_H, 55),
                                                 hare(c, hx - cam + jx, LANE_H + jy, 1, run=t * 20, lean=0.25 * (1 - a), ear=-0.6 * (1 - a)))))
                post = lambda: None
            elif t < 6.5:  # brag + yawn
                actors.append((LANE_H, lambda: (shadow(c, 2000 - cam, LANE_H, 55),
                                                 hare(c, 2000 - cam + jx, LANE_H + jy, -1, mouth="open" if t > 6.1 else "smile",
                                                      eyes="closed" if t > 6.1 else "open"))))
                post = lambda: bubble(c, "He's SO slow... nap time!", 2000 - cam, 385, t - 5.65)
            elif t < 8.6:  # asleep
                actors.append((LANE_H - 15, lambda: (shadow(c, 1990 - cam, LANE_H - 18, 75), hare_sleep(c, 1990 - cam + jx * 0.4, LANE_H - 18, t))))
                post = lambda: None
            else:  # wake + sprint
                if t < 8.95:
                    actors.append((LANE_H, lambda: (shadow(c, 2000 - cam, LANE_H, 55),
                                                     hare(c, 2000 - cam + jx * 2, LANE_H + jy, 1, eyes="wide", mouth="open", ear=0.25))))
                    post = lambda: (wobble(c, "!", 1950 - cam, 330, 90, t, 8.6, fi, col=(250, 80, 70)),
                                    bubble(c, "WHAT?!", 2060 - cam, 385, t - 8.7))
                else:
                    a = t - 8.95
                    hx = 2000 + 3200 * a * a
                    actors.append((LANE_H, lambda: (dust(c, 2010 - cam, LANE_H, a, 4), speedlines(c, hx - cam, LANE_H, 1),
                                                     hare(c, hx - cam + jx, LANE_H + jy, 1, run=t * 24, lean=0.3, ear=-0.7, mouth="open"))))
                    post = lambda: None
            # tortoise passing
            if t >= 6.5:
                tx = 1300 + (t - 6.5) * 520
                if tx - cam < W + 150:
                    actors.append((LANE_T, lambda: (shadow(c, tx - cam, LANE_T, 85), tortoise(c, tx - cam + jx * 0.4, LANE_T, 1, walk=t * 7))))
                    if 7.0 <= t < 8.4:
                        old = post
                        post = lambda: (old(), bubble(c, "Slow and steady...", tx - cam + 90, 560, t - 7.05))
            if 6.6 <= t < 8.6:  # Zzz
                old2 = post
                def zz(old2=old2):
                    old2()
                    for i in range(3):
                        ph = ((t - 6.6) * 1.2 + i / 3) % 1
                        wobble(c, "z", 2070 - cam + ph * 50 + i * 4, 520 - ph * 110, 30 + ph * 30, t, 0, fi + i, col=(255, 255, 255))
                post = zz
        else:  # finish
            jx, jy = jit()
            broken = t >= tb
            tbob = -abs(math.sin((t - tb) * 10)) * 14 if broken and t > tb + 0.15 else 0
            actors.append((LANE_T, lambda: (shadow(c, tx - cam, LANE_T, 85),
                                             tortoise(c, tx - cam + jx * 0.4, LANE_T + tbob, 1, walk=t * 7 if t < 10.35 else 0, cheer=broken))))
            if t >= 9.9:
                a = min(1.0, (t - 9.9) / 0.45)
                hx = FINISH - 1000 + 780 * ease(a)
                sad = a >= 1
                actors.append((LANE_H, lambda: (dust(c, hx - cam - 50, LANE_H, (t - 10.3), 6) if sad else None,
                                                 shadow(c, hx - cam, LANE_H, 55),
                                                 hare(c, hx - cam + jx, LANE_H + jy, 1, run=None if sad else t * 24,
                                                      lean=0 if sad else 0.25, ear=(0.9 if sad else -0.6),
                                                      eyes="sad" if sad else "open", mouth="frown" if sad else "open"))))
            post = lambda: (confetti(c, t, tb), wobble(c, "WINNER!", tx - cam + 30, 230, 96, t, tb + 0.1, fi, col=(252, 206, 90)) if t > tb else None,
                            bubble(c, "Nooo!", hx - cam + 30, 385, t - 10.45) if t >= 10.45 else None)
        for _, fn in sorted(actors, key=lambda a: a[0]):
            fn()
        if t >= 9.3:
            tape_post_near(c, FINISH, cam)
        post()
    else:
        felt_card(c, fi)
        wobble(c, "Slow and steady", W / 2, 250, 84, t, 11.0, fi, step=0.025)
        wobble(c, "wins the race.", W / 2, 360, 84, t, 11.2, fi, col=(252, 206, 90), step=0.025)
        tortoise(c, W / 2 + jit()[0], 610, 1, cheer=True, bob=-abs(math.sin(t * 9)) * 10)

    small = img.resize((W, H), Image.LANCZOS)
    a = np.asarray(small).astype(np.float32)
    rng = np.random.default_rng(fi)
    a *= 1 + rng.uniform(-0.025, 0.025)                      # stop-motion light flicker
    a += rng.normal(0, 3.5, (H, W, 1))                       # grain
    yy, xx = np.mgrid[0:H, 0:W]
    vig = 1 - 0.28 * (((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2) / 2
    a *= vig[..., None]
    return np.clip(a, 0, 255).astype(np.uint8).tobytes()


# ---------------------------------------------------------------- audio
SR = 44100


def make_audio(path):
    n = int(SR * DUR)
    out = np.zeros(n)
    tt = np.arange(n) / SR

    def add(t0, sig, gain=1.0):
        i = int(t0 * SR)
        j = min(n, i + len(sig))
        if i < n:
            out[i:j] += sig[: j - i] * gain

    def tone(f, d, decay=6, harm=0.3):
        x = np.arange(int(d * SR)) / SR
        return (np.sin(2 * np.pi * f * x) + harm * np.sin(2 * np.pi * 4 * f * x) * np.exp(-x * 30)) * np.exp(-x * decay)

    def noise(d, smooth=8, seed=0):
        r = np.random.default_rng(seed).normal(0, 1, int(d * SR))
        return np.convolve(r, np.ones(smooth) / smooth, "same")

    # music: bouncy marimba, C-Am-F-G, 132 bpm
    beat = 60 / 132
    chords = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]]
    pent = [60, 62, 64, 67, 69, 72, 74, 76]
    rng = random.Random(4)
    mf = lambda m: 440 * 2 ** ((m - 69) / 12)
    b = 0
    while b * beat < 11.0:
        ch = chords[(b // 4) % 4]
        add(b * beat, tone(mf(ch[0] - 12), 0.5, 5, 0.1), 0.22)
        add(b * beat + beat / 2, tone(mf(ch[(b % 2) + 1]), 0.3, 9), 0.08)
        if rng.random() < 0.8:
            add(b * beat, tone(mf(rng.choice(pent)), 0.35, 8), 0.14)
        if rng.random() < 0.5:
            add(b * beat + beat / 2, tone(mf(rng.choice(pent)), 0.3, 8), 0.11)
        b += 1
    # title & end chimes
    for i, m in enumerate([72, 76, 79, 84]):
        add(0.05 + i * 0.09, tone(mf(m), 0.8, 5), 0.18)
        add(11.0 + i * 0.12, tone(mf(m), 1.0, 3), 0.2)
    # boing hops
    for k in range(5):
        x = np.arange(int(0.12 * SR)) / SR
        add(1.4 + k * 0.39, np.sin(2 * np.pi * (300 + 1800 * x) * x) * np.exp(-x * 20), 0.12)
    # countdown
    for i in range(3):
        add(3.1 + i * 0.28, tone(880, 0.15, 12, 0), 0.25)
    add(3.1 + 3 * 0.28, tone(1320, 0.45, 5, 0), 0.3)
    # whooshes
    for t0, d in ((4.25, 0.6), (8.95, 0.5), (9.9, 0.45)):
        x = np.linspace(0, 1, int(d * SR))
        add(t0, noise(d, 6, int(t0 * 10)) * np.sin(np.pi * x) ** 2, 0.5)
    # snore
    for t0 in (6.6, 7.5):
        x = np.arange(int(0.6 * SR)) / SR
        add(t0, noise(0.6, 60, int(t0 * 3)) * np.sin(np.pi * x / 0.6) * (1 + 0.5 * np.sin(2 * np.pi * 35 * x)), 1.2)
        add(t0 + 0.6, np.sin(2 * np.pi * (900 - 500 * x[: int(0.3 * SR)]) * x[: int(0.3 * SR)]) * np.exp(-x[: int(0.3 * SR)] * 6), 0.05)
    # tortoise steps
    for t0 in np.arange(6.6, 8.4, 0.22).tolist() + np.arange(9.35, 10.3, 0.22).tolist():
        add(t0, tone(95, 0.12, 25, 0), 0.25)
    # alarm sting
    x = np.arange(int(0.25 * SR)) / SR
    add(8.6, np.sin(2 * np.pi * (500 + 1500 * x) * x) * np.exp(-x * 6), 0.15)
    # finish: snap, cheer, fanfare
    add(9.88, noise(0.05, 2, 1), 0.5)
    x = np.linspace(0, 1, int(1.3 * SR))
    cheer = np.convolve(np.random.default_rng(2).normal(0, 1, len(x)), np.hanning(30) / 15, "same")
    add(9.9, cheer * np.sin(np.pi * x) * 0.6, 0.3)
    for i, m in enumerate([67, 72, 76, 79]):
        add(9.95 + i * 0.1, tone(mf(m), 0.7, 4), 0.2)
    # sad trombone for hare
    for i, m in enumerate([55, 54, 53]):
        add(10.45 + i * 0.16, np.sign(np.sin(2 * np.pi * mf(m) * np.arange(int(0.18 * SR)) / SR)) * np.exp(-np.arange(int(0.18 * SR)) / SR * 4), 0.04)

    fade = np.ones(n)
    fade[-int(0.4 * SR):] = np.linspace(1, 0, int(0.4 * SR))
    out = out * fade
    out = out / (np.abs(out).max() + 1e-9) * 0.85
    pcm = (out * 32767).astype(np.int16)
    st = np.stack([pcm, pcm], 1)
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(st.tobytes())


if __name__ == "__main__":
    wav = os.path.join(HERE, "_audio.wav")
    make_audio(wav)
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
           "-framerate", str(FPS), "-i", "-", "-i", wav, "-r", "24", "-c:v", "libx264", "-pix_fmt", "yuv420p",
           "-crf", "18", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", OUT]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    with Pool(os.cpu_count()) as pool:
        for buf in pool.imap(render, range(NF), chunksize=2):
            p.stdin.write(buf)
    p.stdin.close()
    p.wait()
    os.remove(wav)
    print("wrote", OUT)
