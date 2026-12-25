"""Drawn detail for the plates and cloth. All of it is original line work.

Each picture is laid over a part from edge to edge. Red is height (grey is
level), green marks inlay or dye, blue marks glow.
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SIZE = 1024
SCALE = 2


class Sheet:
    def __init__(self, seed, width=1.0, height=1.0):
        """width and height in metres, so lines keep an even thickness."""
        self.rng = np.random.default_rng(seed)
        self.n = SIZE * SCALE
        self.size = np.array([width, height])
        self.layers = [Image.new('L', (self.n, self.n), value) for value in (128, 0, 0)]
        self.pens = [ImageDraw.Draw(i) for i in self.layers]

    def at(self, points):
        p = np.asarray(points, float).reshape(-1, 2)
        return [(x * self.n, (1 - y) * self.n) for x, y in p]

    def line(self, points, width, height=None, inlay=None, glow=None):
        w = max(1, int(width / self.size.mean() * self.n))
        for pen, value in zip(self.pens, (height, inlay, glow)):
            if value is not None:
                pen.line(self.at(points), fill=int(value * 255), width=w, joint='curve')

    def shape(self, points, height=None, inlay=None, glow=None):
        for pen, value in zip(self.pens, (height, inlay, glow)):
            if value is not None:
                pen.polygon(self.at(points), fill=int(value * 255))

    def dot(self, at, radius, height=None, inlay=None, glow=None):
        rx, ry = radius / self.size
        a = np.linspace(0, 2 * np.pi, 20)
        self.shape(np.stack([at[0] + rx * np.cos(a), at[1] + ry * np.sin(a)], -1), height, inlay, glow)

    def rivet(self, at, radius=0.004):
        self.dot(at, radius * 1.5, height=0.38)
        self.dot(at, radius, height=0.8)
        self.dot(at, radius * 0.6, height=0.92)

    def save(self, path, blur=1.2):
        out = [i.filter(ImageFilter.GaussianBlur(blur * SCALE)) .resize((SIZE, SIZE), Image.LANCZOS) for i in self.layers]
        Image.merge('RGB', out).save(path)


def fern(s, root, angle, length, depth=3, width=0.0016, height=0.30, inlay=0.55):
    """Frost that grows in feathered branches."""
    root = np.asarray(root, float)
    steps = 9
    points = [root]
    bend = s.rng.normal(0, 0.05)
    for _ in range(steps):
        angle += bend * 0.5
        points.append(points[-1] + np.array([np.cos(angle), np.sin(angle)]) * length / steps / s.size)
    s.line(points, width, height=height, inlay=inlay)
    if depth > 0:
        for k in range(2, steps):
            for side in (-1, 1):
                size = length * 0.42 * (1 - k / (steps + 1.5)) * s.rng.uniform(0.75, 1.15)
                if size > 0.006:
                    fern(s, points[k], angle + side * 1.05, size, depth - 1, width * 0.72, height, inlay)


def crack(s, start, angle, length, width=0.003, depth=2, glow=0.9):
    """A jagged break in the metal with heat behind it."""
    p = np.asarray(start, float)
    points = [p]
    steps = 8
    for _ in range(steps):
        angle += s.rng.normal(0, 0.55)
        p = p + np.array([np.cos(angle), np.sin(angle)]) * length / steps * s.rng.uniform(0.6, 1.4) / s.size
        points.append(p)
    for k in range(steps):
        w = width * (1 - k / steps) + 0.0006
        s.line(points[k:k + 2], w * 2.4, height=0.36)
        s.line(points[k:k + 2], w, height=0.08, glow=glow * (1 - 0.4 * k / steps))
    if depth:
        for k in (2, 4, 5):
            crack(s, points[k], angle + s.rng.choice([-1, 1]) * 1.0, length * 0.42, width * 0.6, depth - 1, glow * 0.85)


def border(s, inset, width, **values):
    x, y = inset / s.size
    s.line([(x, y), (1 - x, y), (1 - x, 1 - y), (x, 1 - y), (x, y)], width, **values)


def ferns(s, spots, length):
    for x, y, angle in spots:
        fern(s, (x, y), np.radians(angle), length)


def shard_mark(s, at, size, up=1, **values):
    """The Ice mark: a split shard over three rising chevrons. up=-1 on cloth that is measured from the top down."""
    at = np.asarray(at, float)

    def q(points):
        return at + np.asarray(points) * [1, up] * size / s.size
    s.shape(q([(-0.05, 0.02), (-0.05, 0.95), (-0.34, 0.42)]), **values)
    s.shape(q([(0.05, 0.02), (0.05, 0.95), (0.34, 0.42)]), **values)
    for k, y in enumerate((-0.18, -0.44, -0.70)):
        w = 0.62 - 0.12 * k
        s.line(q([(-w, y + 0.26), (0, y), (w, y + 0.26)]), size * 0.085, **values)


def ember_mark(s, at, size, up=1, **values):
    """The Volcano mark: three broken peaks inside an open ring. up=-1 as for Ice."""
    at = np.asarray(at, float)

    def q(points):
        return at + np.asarray(points) * [1, up] * size / s.size
    for a0, a1 in ((-0.35, 1.1), (1.45, 2.2), (2.45, 3.5), (3.85, 5.55)):
        a = np.linspace(a0, a1, 24)
        s.line(q(np.stack([np.cos(a), np.sin(a)], -1)), size * 0.13, **values)
    s.shape(q([(-0.66, -0.42), (-0.34, 0.20), (-0.20, -0.42)]), **values)
    s.shape(q([(-0.13, -0.42), (0.02, 0.62), (0.12, 0.26), (0.22, 0.40), (0.26, -0.42)]), **values)
    s.shape(q([(0.33, -0.42), (0.46, 0.12), (0.68, -0.42)]), **values)


def gouges(s, count, length=0.02):
    for _ in range(count):
        p = s.rng.uniform(0, 1, 2)
        a = s.rng.uniform(0, np.pi)
        d = np.array([np.cos(a), np.sin(a)]) * length * s.rng.uniform(0.3, 1.2) / s.size
        s.line([p, p + d], s.rng.uniform(0.0006, 0.0018), height=s.rng.uniform(0.25, 0.40))


def face(s, heavy, seed):
    """Eyebrows, lashes, lips and stubble, seen from straight ahead (20 cm square)."""
    rng = s.rng

    def spot(x, y):
        return np.array([x / 0.2 + 0.5, (y - 1.62) / 0.2])
    eye = np.array(EYE)
    for side in (-1, 1):
        for _ in range(420):
            k = rng.uniform(0, 1)
            x = eye[0] - 0.020 + 0.047 * k
            y = eye[1] + 0.0185 + 0.0062 * np.sin(k * 2.3) - 0.005 * k + rng.normal(0, 0.0017) * (1.15 - 0.6 * k)
            lean = 0.9 - 1.1 * k + rng.normal(0, 0.2)
            size = rng.uniform(0.003, 0.006)
            s.line([spot(side * x, y), spot(side * (x + np.cos(lean) * size), y + np.sin(lean) * size * 0.7)], 0.0005, height=0.62, inlay=0.95)
        a = np.linspace(0.1, np.pi - 0.1, 14)
        s.line([spot(side * (eye[0] + 0.0165 * np.cos(t)), eye[1] + 0.0005 + 0.0062 * np.sin(t)) for t in a], 0.0013, inlay=0.75)
    lips = MOUTH
    for sign, tall in ((1, 0.0055), (-1, 0.0075)):
        a = np.linspace(-1, 1, 24)
        outline = [spot(x * 0.025, lips + sign * tall * (1 - abs(x) ** 2.2)) for x in a] + [spot(0.025, lips), spot(-0.025, lips)]
        s.shape(outline, glow=0.75)
    for _ in range(int(5200 * heavy)):
        x, y = rng.normal(0, 0.034), rng.uniform(1.625, lips + 0.018)
        if abs(x) < 0.026 and abs(y - lips) < 0.009:
            continue
        s.dot(spot(x, y), 0.00035, inlay=rng.uniform(0.25, 0.6), height=0.52)


EYE, MOUTH = (0.0305, 1.7475), 1.6745


def draw(name, folder):
    path = f'{folder}/{name}.png'
    make = {**ICE, **VOLCANO, **RANKS}[name]
    make().save(path)
    return path


def _plates(seed, width, height, spots, length, lines=()):
    s = Sheet(seed, width, height)
    ferns(s, spots, length)
    for points in lines:
        s.line(points, 0.0022, height=0.24, inlay=0.8)
    return s


def _cape(mark, seed):
    s = Sheet(seed, 0.42, 0.95)
    if mark == 'ice':
        for y, w in ((0.035, 0.006), (0.115, 0.003), (0.125, 0.0015)):
            s.line([(0, y), (1, y)], w, height=0.62, inlay=1)
        for k in range(13):
            x = (k + 0.5) / 13
            s.shape([(x, 0.048), (x + 0.026, 0.075), (x, 0.102), (x - 0.026, 0.075)], height=0.66, inlay=1)
            s.shape([(x, 0.061), (x + 0.013, 0.075), (x, 0.089), (x - 0.013, 0.075)], height=0.5, inlay=0)
        for x in (0.035, 0.965):
            s.line([(x, 0), (x, 1)], 0.004, height=0.6, inlay=1)
        shard_mark(s, (0.5, 0.56), 0.105, up=-1, height=0.64, inlay=1)
    else:
        ember_mark(s, (0.5, 0.60), 0.115, up=-1, height=0.60, inlay=1)
        for k in range(30):
            x = k / 30
            s.line([(x, 0.30), (x + 1 / 60, 0.33), (x + 1 / 30, 0.30)], 0.003, height=0.6, inlay=0.9)
        s.line([(0, 0.355), (1, 0.355)], 0.003, height=0.6, inlay=0.9)
    return s


def _banner(mark, seed):
    """One large mark that can be read from across the board."""
    s = Sheet(seed, 0.40, 0.70)
    if mark == 'ice':
        shard_mark(s, (0.5, 0.47), 0.190, up=-1, height=0.64, inlay=1)
    else:
        ember_mark(s, (0.5, 0.47), 0.165, up=-1, height=0.60, inlay=1, glow=0.8)
        for x in (0.04, 0.96):
            s.line([(x, 0), (x, 1)], 0.012, height=0.6, inlay=0.9)
    return s


def _belt(seed):
    s = Sheet(seed, 0.95, 0.05)
    for y in (0.14, 0.86):
        for k in range(110):
            s.line([(k / 110, y), ((k + 0.6) / 110, y)], 0.0016 * 6, height=0.78)
    for k in range(0, 24):
        s.rivet((k / 24 + 0.02, 0.5), 0.0045)
    return s


def _ribs():
    s = Sheet(3, 1.0, 0.2)
    gouges(s, 260)
    for x in np.linspace(0.02, 0.98, 21):
        s.rivet((x, 0.10), 0.0045)
    for x, a in ((0.38, 1.5), (0.52, 1.7), (0.63, 1.4), (0.16, 1.5), (0.86, 1.6)):
        crack(s, (x, 0.18), a, 0.10, 0.0028)
    return s


def _plate():
    s = Sheet(4, 0.22, 0.24)
    gouges(s, 150)
    border(s, 0.010, 0.003, height=0.30)
    for x in (0.10, 0.90):
        for y in (0.10, 0.37, 0.63, 0.90):
            s.rivet((x, y), 0.0038)
    crack(s, (0.52, 0.12), 1.4, 0.13, 0.0030)
    crack(s, (0.28, 0.80), -0.9, 0.08, 0.0022, 1)
    return s


def _jaw():
    s = Sheet(5, 0.27, 0.16)
    gouges(s, 60, 0.012)
    for k in range(4):
        for side in (-1, 1):
            x, y0, y1 = 0.5 + side * (0.075 + 0.052 * k), 0.17 + 0.03 * k, 0.45 + 0.03 * k
            lean = side * 0.012
            s.shape([(x - 0.013, y0 - 0.03), (x + 0.013, y0 - 0.03), (x + lean + 0.014, y1 + 0.04), (x + lean - 0.012, y1 + 0.04)], height=0.34)
            s.shape([(x - 0.006, y0), (x + 0.007, y0), (x + lean + 0.007, y1), (x + lean - 0.005, y1)], height=0.03, glow=0.55)
    for side in (-1, 1):
        for x, y in ((0.36, 0.30), (0.40, 0.52), (0.42, 0.72)):
            s.rivet((0.5 + side * x, y), 0.003)
    crack(s, (0.80, 0.62), 0.6, 0.05, 0.0016, 1)
    return s


def _crown():
    s = Sheet(6, 0.5, 0.045)
    gouges(s, 80, 0.012)
    for k in range(24):
        x = (k + 0.5) / 24
        s.shape([(x - 0.011, 0.36), (x + 0.011, 0.36), (x, 0.60)], height=0.16, glow=0.42 if k % 3 == 1 else 0.0)
    return s


def _petal(seed):
    s = Sheet(seed, 0.75, 0.24)
    ferns(s, [(0.5, 0.05, 90), (0.40, 0.05, 100), (0.60, 0.05, 80), (0.27, 0.03, 95), (0.73, 0.03, 85), (0.14, 0.03, 90), (0.86, 0.03, 90)], 0.125)
    return s


ICE = {
    'ice-chest': lambda: _plates(11, 1.05, 0.40, [(0.5 + x, 0.74, a) for x, a in ((-0.10, 205), (0.10, -25), (-0.055, 165), (0.055, 15))] + [(0.04, 0.2, 90), (0.96, 0.2, 90), (0.12, 0.2, 80), (0.88, 0.2, 100)], 0.16),
    'ice-petal': lambda: _petal(12),
    'ice-tasset': lambda: _plates(13, 0.17, 0.19, [(0.5, 0.96, -90), (0.22, 0.97, -80), (0.78, 0.97, -100)], 0.13),
    'ice-pauldron': lambda: _plates(14, 0.40, 0.14, [(0.5, 0.05, 90), (0.34, 0.05, 80), (0.66, 0.05, 100), (0.18, 0.05, 70), (0.82, 0.05, 110)], 0.085),
    'ice-bracer': lambda: _plates(15, 0.27, 0.22, [(0.5, 0.95, -90), (0.33, 0.95, -85), (0.67, 0.95, -95), (0.1, 0.95, -90), (0.9, 0.95, -90)], 0.14),
    'ice-greave': lambda: _plates(16, 0.29, 0.39, [(0.38, 0.95, -100), (0.62, 0.95, -80), (0.2, 0.9, -95), (0.8, 0.9, -85)], 0.24),
    'ice-helm': lambda: _plates(17, 0.85, 0.42, [(0.30, 0.10, 80), (0.70, 0.10, 100), (0.16, 0.05, 85), (0.84, 0.05, 95), (0.04, 0.05, 85), (0.96, 0.05, 95)], 0.20),
    'ice-shield': lambda: _plates(18, 1.9, 0.25, [((k + 0.5) / 24, 0.98, -90) for k in range(24)], 0.10),
    'ice-leaf': lambda: _plates(19, 0.09, 0.20, [(0.5, 0.06, 90)], 0.16),
    'ice-blade': lambda: _plates(20, 0.12, 0.8, [], 0.1, [[(x, 0.05), (x, 0.80)] for x in (0.26, 0.40, 0.76, 0.90)]),
    'ice-cape': lambda: _cape('ice', 21),
    'ice-banner': lambda: _banner('ice', 23),
    'belt': lambda: _belt(22),
    'face': lambda: _face(0.35),
    'eye': lambda: _eye(),
}


def _face(heavy):
    s = Sheet(30, 0.2, 0.2)
    face(s, heavy, 30)
    return s


def _eye():
    """Green: iris. Blue: pupil. Red: the ring and fibres of the iris."""
    s = Sheet(31, 0.03, 0.03)
    s.dot((0.5, 0.5), 0.0072, height=0.25, inlay=1)
    for k in range(90):
        a = s.rng.uniform(0, 2 * np.pi)
        r0, r1 = s.rng.uniform(0.0026, 0.004), s.rng.uniform(0.0048, 0.0064)
        d = np.array([np.cos(a), np.sin(a)]) / 0.03
        s.line([0.5 + d * r0, 0.5 + d * r1], 0.00022, height=s.rng.uniform(0.35, 0.8))
    s.dot((0.5, 0.5), 0.0027, glow=1)
    return s


VOLCANO = {
    'volcano-ribs': _ribs,
    'volcano-plate': _plate,
    'volcano-jaw': _jaw,
    'volcano-crown': _crown,
    'volcano-cape': lambda: _cape('volcano', 41),
    'volcano-banner': lambda: _banner('volcano', 46),
    'volcano-rim': lambda: _rim(),
    'volcano-hood': lambda: _hem(43, 0.9, 0.35),
    'volcano-skirt': lambda: _hem(44, 1.1, 0.27),
    'volcano-tabard': lambda: _tabard(),
}


def _rim():
    s = Sheet(42, 0.45, 0.05)
    gouges(s, 60, 0.015)
    for k in range(5):
        s.rivet(((k + 0.5) / 5, 0.38), 0.006)
    return s


def _hem(seed, width, height):
    s = Sheet(seed, width, height)
    for k in range(60):
        x = k / 60
        s.line([(x, 0.10), (x + 0.6 / 60, 0.10)], 0.0018, height=0.68, inlay=0.7)
    return s


def _tabard():
    s = Sheet(45, 0.17, 0.40)
    ember_mark(s, (0.5, 0.60), 0.052, up=-1, height=0.62, inlay=1)
    for x in (0.07, 0.93):
        s.line([(x, 0), (x, 1)], 0.0035, height=0.6, inlay=0.9)
    return s


# ---------- The higher ranks ----------

def _ledge():
    """Rain that froze as it ran down: fine grooves over each icicle."""
    s = Sheet(50, 0.62, 0.14)
    for k in range(120):
        x = s.rng.uniform(0, 1)
        y = s.rng.uniform(0.15, 0.75)
        s.line([(x, y), (x + s.rng.normal(0, 0.003), y - s.rng.uniform(0.1, 0.5))], s.rng.uniform(0.0006, 0.0014), height=0.32, inlay=0.45)
    s.line([(0, 0.93), (1, 0.93)], 0.004, height=0.30, inlay=0.9)
    return s


def _mask(slots):
    s = Sheet(51, 0.24, 0.15)
    for side in (-1, 1):
        for k in range(slots):
            x = 0.5 + side * (0.075 + 0.060 * k)
            s.line([(x, 0.20 + 0.03 * k), (x + side * 0.014, 0.46 - 0.02 * k)], 0.0042, height=0.05, inlay=1)
    return s


def _gallery():
    s = Sheet(52, 0.9, 0.12)
    for k in range(22):
        x = (k + 0.5) / 22
        s.line([(x, 0.12), (x, 0.80)], 0.0045, height=0.24, inlay=0.85)
        s.dot((x, 0.86), 0.0045, height=0.24, inlay=0.85)
    s.line([(0, 0.05), (1, 0.05)], 0.003, height=0.75)
    return s


def _coat():
    """A border of falling points along the hem, dyed in pale silver."""
    s = Sheet(53, 1.6, 0.75)
    for y, w in ((0.03, 0.010), (0.21, 0.005)):
        s.line([(0, y), (1, y)], w, height=0.62, inlay=1)
    for k in range(36):
        x = (k + 0.5) / 36
        long = 0.13 if k % 2 else 0.085
        s.shape([(x - 0.010, 0.195), (x + 0.010, 0.195), (x, 0.195 - long)], height=0.64, inlay=1)
    return s


def _helm():
    s = Sheet(54, 0.95, 0.40)
    gouges(s, 200, 0.014)
    for k in range(28):
        s.rivet(((k + 0.5) / 28, 0.505), 0.0042)
    for x, a in ((0.30, 1.2), (0.74, 1.8), (0.93, 1.4)):
        crack(s, (x, 0.30), a, 0.10, 0.0024, 1)
    return s


def _pleats():
    """A deep border of pale lines like the rings in lake ice, and a sign above it."""
    s = Sheet(62, 1.7, 1.0)
    for y, w in ((0.055, 0.012), (0.085, 0.004), (0.185, 0.005), (0.200, 0.003)):
        s.line([(0, y), (1, y)], w, height=0.62, inlay=1)
    for k in range(18):
        x = (k + 0.5) / 18
        for r in (0.036, 0.022):
            a = np.linspace(0, 2 * np.pi, 7)
            s.line(np.stack([x + r * np.cos(a) / 1.7, 0.135 + r * np.sin(a)], -1), 0.0045, height=0.62, inlay=1)
        s.line([(x, 0.21), (x, 0.21 + (0.16 if k % 2 else 0.09))], 0.0035, height=0.60, inlay=0.9)
    return s


def _scales():
    s = Sheet(63, 0.14, 0.9)
    for row in range(34):
        y = 1 - (row + 1) / 34
        for k in range(5):
            x = (k + 0.5 * (row % 2)) / 4
            a = np.linspace(np.pi, 2 * np.pi, 9)
            s.line(np.stack([x + 0.125 * np.cos(a), y + 0.030 + 0.026 * np.sin(a)], -1), 0.0042, height=0.18, inlay=0.55)
    return s


def _bud():
    """Veins that run up a leaf and meet at its tip."""
    s = Sheet(64, 0.36, 0.46)
    for k in range(-5, 6):
        x = 0.5 + k * 0.085
        s.line([(x, 0.02), (x + (0.5 - x) * 0.10, 0.45), (x + (0.5 - x) * 0.45, 0.85)], 0.0035, height=0.26, inlay=0.8)
    s.line([(0, 0.05), (1, 0.05)], 0.004, height=0.7, inlay=0.6)
    return s


def _veins():
    s = Sheet(59, 1.05, 0.43)
    gouges(s, 260, 0.016)
    for x, y, a in ((0.56, 0.62, -1.0), (0.62, 0.50, -1.4), (0.68, 0.40, -0.9), (0.44, 0.75, -1.9), (0.80, 0.30, -1.2)):
        crack(s, (x, y), a, 0.16, 0.0026, 2)
    return s


def _ribbons():
    """Rows of small sparks that thin out as they rise from the hem."""
    s = Sheet(60, 1.7, 0.75)
    for row in range(9):
        y = 0.05 + 0.055 * row
        for k in range(64):
            if s.rng.uniform() < 0.10 * row:
                continue
            x = (k + 0.5 * (row % 2)) / 64
            size = 0.0042 * (1 - 0.07 * row)
            s.shape([(x - size, y), (x, y + size * 4.4), (x + size, y), (x, y - size * 2)], height=0.60, inlay=0.95)
    return s


def _frost_gown():
    """Frost that climbs from the floor in tall feathers; hanging lines above it."""
    s = Sheet(71, 2.7, 1.05)
    for k in range(26):
        x = (k + 0.5) / 26
        fern(s, (x, 0.995), np.radians(-90 + s.rng.uniform(-7, 7)), s.rng.uniform(0.24, 0.52) if k % 2 else s.rng.uniform(0.50, 0.72), depth=2, width=0.0042, height=0.62, inlay=0.95)
    for y, w in ((0.985, 0.022), (0.945, 0.006)):
        s.line([(0, y), (1, y)], w, height=0.64, inlay=1)
    for k in range(52):
        x = (k + 0.5) / 52
        for j in range(3):
            s.dot((x, 0.10 + 0.07 * j + 0.035 * (k % 2)), 0.0045 - 0.0009 * j, height=0.66, inlay=0.9)
    return s


def _veil():
    s = Sheet(72, 0.5, 0.75)
    for k in range(5):
        x = (k + 0.5) / 5
        s.line([(x, 0.02), (x, 0.96)], 0.0030, height=0.66, inlay=0.9)
        for j in range(16):
            s.dot((x, 0.04 + 0.058 * j), 0.0055, height=0.72, inlay=1)
    return s


def _ember_gown():
    """Cracks of fire that climb from the hem and die out on the way."""
    s = Sheet(73, 2.7, 1.05)
    for k in range(30):
        x = (k + s.rng.uniform(0.2, 0.8)) / 30
        crack(s, (x, 0.99), np.radians(-90 + s.rng.uniform(-14, 14)), s.rng.uniform(0.16, 0.42), width=0.0085, depth=2, glow=0.85)
    s.line([(0, 0.988), (1, 0.988)], 0.018, height=0.45, glow=0.95)
    return s


def _grille():
    s = Sheet(55, 0.26, 0.15)
    gouges(s, 60, 0.012)
    for row, y in enumerate((0.24, 0.36, 0.48)):
        for k in range(3 - row % 2):
            for side in (-1, 1):
                x = 0.5 + side * (0.050 + 0.062 * k + 0.031 * (row % 2))
                s.shape([(x - 0.020, y - 0.034), (x + 0.020, y - 0.034), (x + 0.020, y + 0.034), (x - 0.020, y + 0.034)], height=0.10, glow=0.50)
    return s


RANKS = {
    'ice-king-chest': lambda: _plates(56, 1.05, 0.40, [(x, 0.2, 90) for x in (0.05, 0.12, 0.88, 0.95)], 0.16),
    'ice-ledge': _ledge,
    'ice-mask': lambda: _mask(3),
    'ice-crown': _gallery,
    'ice-coat': _coat,
    'ice-tine': lambda: _plates(57, 0.05, 1.0, [], 0.1, [[(0.62, 0.03), (0.62, 0.86)]]),
    'ice-queen-chest': lambda: _plates(58, 1.05, 0.43, [(x, 0.12, 90) for x in (0.10, 0.22, 0.42, 0.58, 0.78, 0.90)], 0.20, [[(0.5, 0.06), (0.5, 0.90)]]),
    'ice-bishop-robe': _pleats,
    'ice-stole': _scales,
    'ice-gown': _frost_gown,
    'ice-veil': _veil,
    'volcano-gown': _ember_gown,
    'ice-bud': _bud,
    'volcano-bishop-robe': lambda: _hem(61, 1.7, 0.95),
    'volcano-queen-chest': _veins,
    'volcano-queen-skirt': _ribbons,
    'volcano-helm': _helm,
    'volcano-grille': _grille,
}
