"""Shapes shared by the king, the queen and the bishop: cloth that the page moves,
helmets, masks, basalt columns, icicle edges and long weapons."""
import numpy as np
from scipy.spatial import cKDTree

from ice import edged
from mesh import merge, ramp, sheet, solid, unit
from outfit import TAU, mix, tufts

HEAD = 'head'


def deg(angle):
    return np.degrees(angle)


def wrap(angle):
    return np.angle(np.exp(1j * np.asarray(angle)))


# ---------- Cloth ----------

def net(o, name, parent, place, columns, rows, closed=False):
    """A net of bones through a cloth, and the skin weights that go with it.

    place(u, v) is the cloth: u across, v from the edge that is held to the hem.
    """
    span = columns if closed else columns - 1 + 1e-9
    for c in range(columns):
        u = c / columns if closed else (c + 0.5) / columns
        for r in range(rows):
            at, end = (place(np.array(u), np.array((r + k) / rows)) for k in (0, 1))
            o.body.add_bone(f'{name}_{c}_{r}', parent if r == 0 else f'{name}_{c}_{r - 1}', at, end)
    u, v = np.meshgrid(np.linspace(0, 1, 97), np.linspace(0, 1, 49))
    tree = cKDTree(place(u, v).reshape(-1, 3))
    u, v = u.reshape(-1), v.reshape(-1)

    def weights(p):
        _, i = tree.query(p, k=4)
        # Neighbours can lie on both sides of the seam, so take the nearest for u.
        a = u[i[:, 0]] * columns - (0 if closed else 0.5)
        b = v[i].mean(axis=1) * rows - 0.5
        out = {}
        for c in range(columns):
            d = np.abs(a - c)
            if closed:
                d = np.minimum(d, columns - d)
            else:
                d = np.abs(np.clip(a, 0, span) - c)
            for r in range(rows):
                out[f'{name}_{c}_{r}'] = np.clip(1 - d, 0, 1) * np.clip(1 - np.abs(np.clip(b, 0, rows - 1) - r), 0, 1)
        return out
    return weights


def skirt_shape(o, top, bottom, *, start=0.020, flare=0.10, folds=9, depth=0.016, early=0.030, seed=0.0, legs=0.0):
    """A cloth that falls from the waist. bottom(a) is the height of the hem; a = 0 in front."""
    def place(u, v):
        a = np.asarray(u) * TAU - np.pi
        v = np.asarray(v, float)
        p = o.torso.point(a, np.full_like(a, o.y(top)), start)
        low = bottom(a) if callable(bottom) else bottom
        fold = depth * v ** 0.8 * (np.sin(a * folds + seed + 0.9 * np.sin(a * 2)) + 0.4 * np.sin(a * folds * 2.1 + 1.3 + seed))
        p = p + o.torso.ray(a) * (early * ramp(v, 0, 0.22) + flare * v ** 1.1 + fold + legs * np.abs(np.sin(a)) * v)[..., None]
        p[..., 1] = mix(top, low, v)
        return p
    return place


def cloak_shape(half, top, bottom, *, back=0.0, wide=0.30, wrap_at=0.20, wrap_by=0.10, folds=3.0, depth=0.022, swell=0.05):
    """A cloak over the whole back. Its sides come forward round the shoulders."""
    def place(u, v):
        x = mix(-half, half, np.asarray(u)) * (1 + wide * v)
        low = bottom(u) if callable(bottom) else bottom
        y = mix(top, low, v) - 0.045 * ramp(np.abs(x), 0.10, half) * (1 - v)
        z = -0.150 - back - swell * ramp(v, 0.0, 0.5) - 0.05 * v
        z = z + wrap_by * ramp(np.abs(x), wrap_at, half * 1.05) * (1 - 0.45 * v)
        fold = np.sin(u * TAU * folds + 0.4 + 0.7 * np.sin(v * 3)) + 0.45 * np.sin(u * TAU * folds * 2.1 + 2.0)
        z = z - depth * fold * (0.2 + 0.9 * v) + 0.035 * ramp(v, 0.10, 0.0)
        return np.stack([x, y, z], -1)
    return place


# ---------- Edges ----------

def icicles(x, count, seed=1, low=0.35):
    """A hem of hanging points between 0 (gap) and 1 (tip)."""
    rng = np.random.default_rng(seed)
    size = rng.uniform(low, 1.0, count + 1)
    k = np.asarray(x, float) * count
    i = np.clip(k.astype(int), 0, count - 1)
    f = k - i
    return size[i] * np.clip(1 - np.abs(f - 0.5) * 2, 0, 1) ** 1.25


# ---------- Heads ----------

def helm(o, material, shell, opening, hem, *, columns=38, rows=16, ornament=None, rim=0.009, trim=None, crease=40, density=1.6):
    """A helmet round the head. shell(a, b) is its distance from the skin; opening(a, b) > 0 keeps metal."""
    head = o.head

    def place(u, v):
        angle = mix(-np.pi, np.pi, u)
        lift = mix(np.radians(hem(np.abs(deg(angle)))), np.pi / 2, v)
        return head.point(angle, lift, shell(np.abs(deg(angle)), deg(lift)))

    part = sheet('helmet', material, place, columns, rows, bone=HEAD, density=density, ornament=ornament, crease=crease)

    def keep(p):
        angle = mix(-np.pi, np.pi, p.param[:, 0])
        lift = mix(np.radians(hem(np.abs(deg(angle)))), np.pi / 2, p.param[:, 1])
        return opening(np.abs(deg(angle)), deg(lift))
    part.clip(keep)
    edged(o, part, rim=rim, width=0.008, height=0.004, trim=trim)
    return part


def mask(o, material, cover, upper, *, half=84, low=-52, high=8, columns=24, rows=9, ornament=None, trim=None, lower=None):
    """A plate over the lower face. upper(a) is its top edge in degrees."""
    def place(u, v):
        a, b = mix(-half, half, u), mix(low, high, v)
        return o.jaw.point(np.radians(a), np.radians(b), cover(np.abs(a), b))
    part = sheet('mask', material, place, columns, rows, bone=HEAD, density=1.8, crease=30, ornament=ornament)

    def keep(p):
        a, b = mix(-half, half, p.param[:, 0]), mix(low, high, p.param[:, 1])
        out = (upper(np.abs(a)) - b) / 60
        return np.minimum(out, (b - lower(np.abs(a))) / 60) if lower else out
    part.clip(keep)
    edged(o, part, rim=0.008, width=0.006, height=0.003, trim=trim)
    return part


def coif(o, material, thick=0.015):
    """Close cover for the head and neck; no hair comes out anywhere."""
    def opening(a, b):
        side = np.interp(b, [-62, -40, -20, 0, 20, 34], [27, 33, 42, 47, 44, 30])
        return np.maximum((b - 30) / 60, (a - side) / 60)
    helm(o, material, lambda a, b: thick + 0.018 * ramp(a, 80, 160) * ramp(b, 10, -50), opening, lambda a: np.interp(a, [0, 40, 90, 180], [-60, -60, -56, -58]), columns=32, rows=11, rim=0.006, crease=180, density=1.3)

    def neck(u, v):
        a = u * TAU - np.pi
        r = np.interp(v, [0, 0.4, 1], [0.128, 0.086, 0.074])
        return np.stack([r * np.sin(a), mix(1.515, 1.668, v), 0.004 + 0.016 * v + r * np.cos(a)], -1)
    o.add(sheet('scarf', material, neck, 22, 5, bone=lambda p: {'spine_03': 1 - ramp(p[:, 1], 1.53, 1.60), 'neck_01': ramp(p[:, 1], 1.53, 1.60)}, crease=180))


def on_head(o, a, b, off):
    """A point on the helmet (degrees round, degrees up) and the way out from it."""
    angle, lift = np.radians(np.array(float(a))), np.radians(np.array(float(b)))
    return o.head.point(angle, lift, off), o.head.ray(angle, lift)


# ---------- Stone ----------

def column(name, material, foot, way, length, width, rng, *, sides=6, slant=0.35, taper=0.92, side=(1, 0, 0), **options):
    """One column of basalt: six flat sides and a broken, slanted top."""
    d = unit(np.asarray(way, float))
    s = unit(np.cross(d, side)) if abs(np.dot(d, unit(side))) < 0.95 else unit(np.cross(d, (0, 0, 1.0)))
    t = np.cross(d, s)
    lean = rng.uniform(-slant, slant, 2)
    turn = rng.uniform(0, TAU)
    points = []
    for i in range(sides):
        a = turn + i / sides * TAU + rng.uniform(-0.10, 0.10)
        x, y = np.cos(a) * width * rng.uniform(0.92, 1.06), np.sin(a) * width * rng.uniform(0.92, 1.06)
        top = length + lean[0] * x + lean[1] * y
        points += [foot + s * x + t * y, foot + (s * x + t * y) * taper + d * (top - width * 0.22), foot + (s * x + t * y) * taper * 0.78 + d * top]
    return solid(name, material, points, axis=(np.asarray(foot, float), d, length), crease=16, **options)


# ---------- Fur ----------

def fur_roll(o, material, middle, bone, rng, *, rows=(2.35, 1.75, 1.15, 0.55, 0.0, -0.45), around=(34, 4), thick=0.036, count=4, length=0.056, width=0.0062):
    """A roll of fur. middle(a) gives its centre line and the way out at angle a."""
    points, normals, flow = [], [], []
    for row, b in enumerate(rows):
        n = around[0] + around[1] * row
        for k in range(n):
            a = (k + 0.5 * (row % 2) + rng.uniform(-0.25, 0.25)) / n * TAU
            c = b + rng.uniform(-0.2, 0.2)
            centre, way = middle(np.array(a))
            points.append(centre + thick * (way * np.cos(c) + np.array([0, np.sin(c), 0])))
            normals.append(unit(way * np.cos(c) + [0, np.sin(c), 0]))
            flow.append(unit(way * max(np.sin(c), 0.25) + [0, -max(np.cos(c), -0.2), 0]))
    o.add(tufts('fur', material, np.array(points), np.array(normals), np.array(flow), rng, count=count, length=length, width=width, bone=bone, density=0.7))

    def base(u, v):
        a, b = u * TAU - np.pi, mix(-0.5, 2.6, v)
        centre, way = middle(a)
        return centre + thick * (way * np.cos(b)[..., None] + np.stack([b * 0, np.sin(b), b * 0], -1))
    o.add(sheet('fur-base', material, base, 26, 4, bone=bone, crease=180, density=0.5))


# ---------- Long handles ----------

def haft(material, low, high, radius=0.0150, wraps=30, columns=8, rows=10, name='grip', bone='weapon', **options):
    def place(u, v):
        a = u * TAU
        r = radius + 0.0010 * np.abs(np.sin(v * wraps))
        return np.stack([r * 1.08 * np.cos(a), mix(low, high, v), r * np.sin(a)], -1)
    return sheet(name, material, place, columns, rows, flip=True, bone=bone, crease=180, **options)


def lathe(name, material, profile, *, columns=10, bone='weapon', crease=30, **options):
    """A turned shape round the handle: profile = [(height, radius), ...]."""
    y, r = np.array(profile, float).T

    def place(u, v):
        a = u * TAU
        k = np.linspace(0, 1, len(y))
        return np.stack([np.interp(v, k, r) * np.cos(a), np.interp(v, k, y), np.interp(v, k, r) * np.sin(a)], -1)
    return sheet(name, material, place, columns, len(y) - 1, flip=True, bone=bone, crease=crease, **options)


def off_hand(o):
    """The bone in the left hand that every fighter has, with or without something in it."""
    origin, across, ahead, _ = o.grip('l')
    if 'shield' not in o.body.bones:
        o.body.add_bone('shield', 'hand_l', origin, origin + ahead)
    return origin, across, ahead


def main_hand(o):
    origin, across, ahead, _ = o.grip('r')
    if 'weapon' not in o.body.bones:
        o.body.add_bone('weapon', 'hand_r', origin, origin + across)
    return origin, across, ahead


__all__ = [n for n in dir() if not n.startswith('_')] + ['merge']
