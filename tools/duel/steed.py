"""The knights' horses: skeleton, muscles, hooves, mane and tail. Metres, y up, z ahead, +x left.

Built from the proportions of a short, strong riding horse: withers at 1.47 m, the elbow at
0.6 and the knee at a third of that height, hocks higher than knees, weight on one toe each.
"""
import numpy as np

from flesh import Sculpture, chain, line_at, tube
from mesh import Part, merge, ramp, sheet, solid, unit
from rook import orbs

TAU = 2 * np.pi
CREST = [(0, 1.24, 0.27), (0, 1.41, 0.45), (0, 1.60, 0.555), (0, 1.76, 0.605), (0, 1.845, 0.655)]  # the middle of the neck
NECK = [f'neck_{i}' for i in range(4)]
DOCK = [f'dock_{i}' for i in range(6)]
TAIL = [(0, 1.355, -0.80), (0, 1.375, -0.92), (0, 1.27, -1.03), (0, 1.09, -1.075), (0, 0.90, -1.08), (0, 0.72, -1.065), (0, 0.56, -1.045)]
POLL = np.array([0, 1.835, 0.665])
FACE = unit([0, -0.83, 0.56])  # from the poll to the nose
BROW = np.array([0, 0.56, 0.83])  # out of the forehead
FORE = dict(scap=(0.10, 1.38, 0.13), humer=(0.165, 1.06, 0.37), radius=(0.150, 0.90, 0.19), cannon=(0.145, 0.50, 0.235), pastern=(0.145, 0.215, 0.225), hoof=(0.145, 0.095, 0.285))
HIND = dict(femur=(0.13, 1.18, -0.60), tibia=(0.185, 0.95, -0.41), metat=(0.145, 0.56, -0.745), pasternh=(0.145, 0.225, -0.70), hoofh=(0.145, 0.10, -0.645))
TOE = {'hoof': (0.145, 0.0, 0.335), 'hoofh': (0.145, 0.0, -0.595)}


def head_at(along, out=0.0, side=0.0):
    return POLL + FACE * along + BROW * out + np.array([side, 0, 0])


def trunk_share(p):
    k = ramp(p[:, 2], -0.22, -0.50)
    return {'trunk': 1 - k, 'rump': k}


def skeleton(c):
    c.bone('trunk', 'root', (0, 1.15, -0.10), (0, 1.15, 0.35))
    c.bone('rump', 'trunk', (0, 1.28, -0.34), (0, 1.22, -0.82))
    for i, n in enumerate(NECK):
        c.bone(n, NECK[i - 1] if i else 'trunk', CREST[i], CREST[i + 1])
    c.bone('skull', NECK[-1], POLL, head_at(0.55))
    c.bone('jaw', 'skull', head_at(0.13, -0.10), head_at(0.50, -0.05))
    c.pair('ear', 'skull', head_at(-0.005, 0.02, 0.052), head_at(-0.15, 0.05, 0.075))
    for i, n in enumerate(DOCK):
        c.bone(n, DOCK[i - 1] if i else 'rump', TAIL[i], TAIL[i + 1])
    for table, parent in ((FORE, 'trunk'), (HIND, 'rump')):
        names = list(table)
        for i, n in enumerate(names):
            end = table[names[i + 1]] if i + 1 < len(names) else TOE[n]
            c.pair(n, names[i - 1] + '_l' if i else parent, table[n], end)


def bend(joints, names, soft=0.05):
    """Weights along a leg; every joint takes `soft` metres to turn."""
    joints = [np.asarray(j, float) for j in joints]

    def share(p):
        q = p * [np.sign(joints[0][0]), 1, 1]
        out, left = {}, np.ones(len(p))
        for i, n in enumerate(names):
            if i + 1 < len(names):
                axis = unit(unit(joints[i + 1] - joints[i]) + unit(joints[i + 2] - joints[i + 1]))
                k = ramp((q - joints[i + 1]) @ axis, -soft, soft)
            else:
                k = np.zeros(len(p))
            out[n] = left * (1 - k)
            left = left * k
        return out
    return share


def flesh(c):
    """All muscles as soft shapes. Armour and cloth are later laid on the same shapes."""
    s = Sculpture(0.011)
    X = (1, 0, 0)
    z = np.array([-0.865, -0.80, -0.68, -0.52, -0.32, -0.12, 0.06, 0.20, 0.32, 0.40, 0.440])
    top = np.array([1.27, 1.365, 1.435, 1.455, 1.425, 1.400, 1.435, 1.445, 1.36, 1.27, 1.22])
    low = np.array([1.12, 1.03, 0.98, 0.95, 0.925, 0.865, 0.815, 0.80, 0.84, 0.92, 0.98])
    wide = np.array([0.040, 0.135, 0.215, 0.255, 0.262, 0.295, 0.285, 0.240, 0.200, 0.150, 0.110])
    s.loft(z, wide, top - 1.15, 1.15 - low, 1.15, bone=trunk_share, power=2.15)
    # Withers, shoulder blade, breast and the big muscles of the quarters.
    s.cone((0, 1.40, 0.20), (0, 1.385, -0.02), 0.075, 0.055, bone='trunk', soft=0.07, flat=(X, 0.6))
    s.ball((0.165, 1.13, 0.215), (0.090, 0.25, 0.135), bone='trunk', soft=0.06, both=True, turn=[(1, 0, 0), (0, 0.90, -0.43), (0, 0.43, 0.90)])
    s.ball((0.165, 0.985, 0.225), (0.080, 0.115, 0.135), bone=lambda p: {'trunk': np.full(len(p), 0.55), 'humer_l': 0.45 * (p[:, 0] > 0), 'humer_r': 0.45 * (p[:, 0] <= 0)}, soft=0.05, both=True)
    s.ball((0.080, 1.035, 0.375), (0.090, 0.130, 0.095), bone='trunk', soft=0.07, both=True)
    s.ball((0, 1.13, 0.385), (0.10, 0.14, 0.085), bone='trunk', soft=0.08)
    s.ball((0.105, 1.26, -0.60), (0.125, 0.17, 0.215), bone='rump', soft=0.07, both=True)
    s.ball((0.120, 1.08, -0.730), (0.090, 0.22, 0.105), bone='rump', soft=0.08, both=True)

    def arm(joints, names, radii, soft=0.04, spread=0.05):
        share = bend(joints, names, spread)
        for a, b, (ra, rb) in zip(joints, joints[1:], radii):
            if ra:
                s.cone(a, b, ra, rb, bone=share, soft=soft, both=False)
                m = np.array([-1.0, 1, 1])
                s.cone(np.asarray(a) * m, np.asarray(b) * m, ra, rb, bone=lambda p, share=share: {n[:-2] + '_r': w for n, w in share(p * m).items()}, soft=soft)
        return share

    def two(at, r, share, soft=0.03, turn=None):
        m = np.array([-1.0, 1, 1])
        s.ball(at, r, bone=share, soft=soft, turn=turn)
        s.ball(np.asarray(at) * m, r, bone=lambda p: {n[:-2] + '_r': w for n, w in share(p * m).items()}, soft=soft, turn=None if turn is None else np.asarray(turn) * m)

    # Front leg.
    names = [n + '_l' for n in FORE][1:]
    line = [np.array(FORE[n]) for n in list(FORE)[1:]] + [np.array(TOE['hoof'])]
    share = arm(line, names, [(0.090, 0.085), (0.078, 0.044), (0.034, 0.030), (0.034, 0.036), (0, 0)])
    two((0.155, 0.80, 0.215), (0.056, 0.13, 0.072), share, 0.04)  # forearm
    two((0.145, 0.505, 0.243), (0.046, 0.060, 0.047), share, 0.02)  # knee
    two((0.145, 0.505, 0.195), (0.022, 0.034, 0.025), share, 0.02)  # the bone behind it
    s.cone((0.145, 0.46, 0.200), (0.145, 0.25, 0.192), 0.019, 0.021, bone=share, soft=0.012)
    s.cone((-0.145, 0.46, 0.200), (-0.145, 0.25, 0.192), 0.019, 0.021, bone=lambda p, share=share: {n[:-2] + '_r': w for n, w in share(p * [-1, 1, 1]).items()}, soft=0.012)
    two((0.145, 0.215, 0.216), (0.039, 0.040, 0.044), share, 0.02)  # fetlock

    # Hind leg.
    names = [n + '_l' for n in HIND]
    line = [np.array(HIND[n]) for n in HIND] + [np.array(TOE['hoofh'])]
    share = arm(line, names, [(0.150, 0.105), (0.092, 0.046), (0.036, 0.029), (0.034, 0.036), (0, 0)], 0.05, 0.06)
    two((0.150, 1.02, -0.585), (0.110, 0.185, 0.175), share, 0.06)  # thigh
    two((0.175, 0.955, -0.425), (0.070, 0.075, 0.070), share, 0.04)  # stifle
    two((0.165, 0.80, -0.560), (0.062, 0.13, 0.082), share, 0.04, turn=[(1, 0, 0), (0, 0.80, 0.60), (0, -0.60, 0.80)])  # gaskin
    s_line = (0.150, 0.80, -0.695), (0.145, 0.615, -0.800)
    for m in (1, -1):  # the strong tendon to the point of the hock
        flip = np.array([m, 1, 1])
        fn = share if m > 0 else (lambda p: {n[:-2] + '_r': w for n, w in share(p * [-1, 1, 1]).items()})
        s.cone(np.array(s_line[0]) * flip, np.array(s_line[1]) * flip, 0.030, 0.025, bone=fn, soft=0.035)
        s.cone(np.array([0.145, 0.50, -0.768]) * flip, np.array([0.145, 0.26, -0.728]) * flip, 0.017, 0.018, bone=fn, soft=0.012)
    two((0.145, 0.560, -0.757), (0.044, 0.070, 0.052), share, 0.025)  # hock
    two((0.145, 0.225, -0.708), (0.040, 0.042, 0.046), share, 0.02)  # fetlock

    # Neck: deep at the shoulder, thin from side to side, with an arched crest.
    at = [np.array(p) for p in CREST]
    mid = [(a + b) / 2 for a, b in zip(at, at[1:])]
    def necked(p):  # joints cross the neck at a slant, so go by the nearest point of its middle line
        k = np.linspace(0, 1, 41)
        line_ = line_at(CREST, k)
        d = np.linalg.norm(p[:, None] - line_[None], axis=2)
        t = k[d.argmin(axis=1)] * 4 - 0.5
        out = {n: np.clip(1 - np.abs(np.clip(t, 0, 3) - i), 0, 1) for i, n in enumerate(NECK)}
        low_ = ramp(t, 0.35, -0.55)
        out = {n: w * (1 - low_) for n, w in out.items()}
        out['trunk'] = low_
        return out
    c.necked = necked
    for a, b, ra, rb, f in ((at[0] - [0, 0.05, 0.10], at[1], 0.255, 0.185, 0.56), (at[1], at[2], 0.185, 0.142, 0.55), (at[2], at[3], 0.142, 0.112, 0.58), (at[3], at[4] - [0, 0.02, 0.01], 0.112, 0.092, 0.66)):
        s.cone(a, b, ra, rb, bone=necked, soft=0.05, flat=(X, f))

    # Head: a flat wedge with round cheeks and a fine, square muzzle.
    s.ball(head_at(0.085, -0.035), (0.082, 0.100, 0.092), bone='skull', soft=0.04, turn=[(1, 0, 0), FACE, BROW])
    s.cone(head_at(0.10, -0.030), head_at(0.44, -0.028), 0.080, 0.050, bone='skull', soft=0.04, flat=(X, 0.80))
    s.ball(head_at(0.17, -0.095, 0.036), (0.034, 0.100, 0.082), bone='skull', soft=0.025, both=True, turn=[(1, 0, 0), FACE, BROW])
    s.cone(head_at(0.24, -0.100), head_at(0.475, -0.083), 0.040, 0.028, bone='jaw', soft=0.022, flat=(X, 0.95))
    s.ball(head_at(0.485, -0.035), (0.047, 0.052, 0.052), bone='skull', soft=0.03, turn=[(1, 0, 0), FACE, BROW])
    s.ball(head_at(0.505, -0.085), (0.034, 0.034, 0.024), bone='jaw', soft=0.012, turn=[(1, 0, 0), FACE, BROW])
    s.cone(head_at(0.13, 0.018, 0.058), head_at(0.20, 0.000, 0.066), 0.021, 0.016, bone='skull', soft=0.022, both=True)  # brow over the eye
    s.cone(head_at(0.22, -0.045, 0.060), head_at(0.34, -0.040, 0.044), 0.013, 0.008, bone='skull', soft=0.02, both=True)  # cheek ridge
    s.ball(head_at(0.480, 0.000, 0.032), (0.016, 0.026, 0.020), bone='skull', soft=0.018, both=True, turn=[(1, 0, 0), FACE, BROW])
    s.ball(head_at(0.487, 0.004, 0.049), (0.013, 0.021, 0.012), bone='skull', soft=0.012, both=True, cut=True, turn=[(1, 0, 0), FACE, BROW])  # nostril
    s.cone(head_at(0.52, -0.066, 0.05), head_at(0.38, -0.070, 0.055), 0.0065, 0.004, bone='skull', soft=0.008, both=True, cut=True)  # mouth
    return s


def hoof(name, bone, coronet, toe, light):
    """A horn capsule: narrow above, wide below, steep in front."""
    top, ground = np.asarray(coronet, float), np.asarray(toe, float)
    ground = ground * [1, 0, 1] + [0, 0, -0.022]
    n = 8 if light else 18

    def place(u, v):
        a = u * TAU
        k = np.interp(v, [0, 0.12, 0.9, 1.0], [0, 0.06, 1, 1])
        r = np.interp(v, [0, 0.12, 0.90, 1.0], [0.034, 0.045, 0.062, 0.0601])
        heel = np.where(np.cos(a) < 0, 0.80, 1.08)
        middle = top[None, None] * (1 - k)[..., None] + ground * k[..., None]
        y = np.interp(v, [0, 0.12, 0.9, 1.0], [top[1] + 0.012, top[1], 0.007, 0.0])
        y = y - 0.030 * (np.cos(a) < 0) * -np.cos(a) * (1 - k)  # lower at the heel
        return np.stack([middle[..., 0] + r * 0.94 * np.sin(a), y, middle[..., 2] + r * heel * np.cos(a)], -1)

    wall = sheet(name, 'hoof', place, n, [0, 0.12, 0.9, 1.0] if light else [0, 0.05, 0.12, 0.4, 0.7, 0.9, 1.0], bone=bone, mirror=True, crease=50)
    under = sheet(name, 'hoof', lambda u, v: ground + (place(u, np.ones_like(v)) - ground) * v[..., None], n, 1, bone=bone, mirror=True, crease=50)
    for part, way in ((wall, None), (under, -1)):
        nrm = part.vertex_normals()
        out = (nrm * (part.verts - (top + ground) / 2)).sum(1).mean() if way is None else -nrm[:, 1].mean()
        if out < 0:
            part.faces = [f[::-1] for f in part.faces]
    return [wall, under]


def lock(name, points, width, side, steps=4, material='hair'):
    """One flat lock of hair along a curve."""
    k = np.linspace(0, 1, steps + 1)
    p = line_at(points, k)
    way = np.gradient(p, axis=0)
    s = np.asarray(side, float)
    s = unit(s - (unit(way) @ s)[:, None] * unit(way))
    w = width * np.interp(k, [0, 0.35, 0.75, 1], [0.6, 1.0, 0.75, 0.06])
    verts = np.stack([p - s * w[:, None], p + s * w[:, None]], 1).reshape(-1, 3)
    faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(steps)]
    size = np.linalg.norm(np.diff(p, axis=0), axis=1).sum()
    uv = np.stack([np.tile([0, width * 2], steps + 1), np.repeat(k * size, 2)], -1)
    return Part(name, material, verts, faces, uv, np.stack([np.tile([0.0, 1.0], steps + 1), np.repeat(k, 2)], -1), crease=180, density=0.8)


def tail_share(p):
    k = np.linspace(0, 1, 61)
    d = np.linalg.norm(p[:, None, 1:] - line_at(TAIL, k)[None, :, 1:], axis=2)
    t = np.clip(k[d.argmin(axis=1)] * 6 - 0.5, 0, 5)
    return {n: np.clip(1 - np.abs(t - i), 0, 1) for i, n in enumerate(DOCK)}


def tail(c, count, wide=0.055):
    rng = c.rng
    c.add(tube('dock', 'hair', TAIL[:4], [0.036, 0.040, 0.030, 0.012], sides=5 if c.light else 8, steps=4 if c.light else 8, crease=180, bone=tail_share))
    parts = []
    for i in range(count):
        a = (i + 0.5) / count * TAU
        start = rng.uniform(0.02, 0.36)
        end = rng.uniform(0.80, 1.0)
        k = np.linspace(start, end, 5)
        puff = np.sin(np.linspace(0.15, 0.92, 5) * np.pi) * rng.uniform(0.7, 1.1)
        out = np.array([np.sin(a), 0, np.cos(a)])
        p = line_at(TAIL, k) + out * (0.022 + wide * puff)[:, None] + rng.normal(0, 0.006, (5, 3))
        parts.append(lock('tail', p, (0.034 if c.light else 0.022) * rng.uniform(0.8, 1.2), np.cross(out, [0, 1, 0]), 3 if c.light else 6))
    c.add(merge('tail', 'hair', parts, bone=tail_share))


def crest_at(k):
    """A place on the top of the neck and the way out of it."""
    p = line_at(CREST, k)
    way = unit(line_at(CREST, np.minimum(np.asarray(k) + 0.02, 1.0)) - line_at(CREST, np.maximum(np.asarray(k) - 0.02, 0.0)))
    out = np.stack([way[..., 0] * 0, way[..., 2], -way[..., 1]], -1)
    out = np.where(out[..., 1:2] < 0, -out, out)
    r = np.interp(k, [0, 0.25, 0.5, 0.75, 1.0], [0.215, 0.187, 0.146, 0.116, 0.098])
    return p + out * r[..., None], out, way


def horse(c):
    """The bare animal. Returns the shapes, for laying things on them."""
    light = c.light
    skeleton(c)
    s = flesh(c)
    skin = s.skin('coat', 'coat', c, 1080 if light else 10700, lambda p, n: np.stack([0.5 + 0.5 * n[:, 1], p[:, 2]], -1), reach=0.022, density=0.55)
    c.add(skin)
    c.coat = skin
    for name, table in (('hoof', FORE), ('hoofh', HIND)):
        c.add(hoof('hoof', name + '_l', table[name], TOE[name], light))
    begin = len(c.parts)
    orbs(c, head_at(0.165, -0.012, 0.064), 0.021, (0.86, 0.10, 0.50))
    for p in c.parts[begin:]:
        p.bone = 'skull'

    def ear(u, v):
        a = (u - 0.5) * np.radians(290)
        w = 0.030 * np.interp(v, [0, 0.3, 0.65, 1], [0.62, 1.0, 0.72, 0.04])
        root, tip = head_at(0.0, 0.025, 0.050), head_at(-0.140, 0.055, 0.072)
        axis = root + (tip - root) * v[..., None]
        face = unit([0.45, 0.15, 0.85])
        side = unit(np.cross(face, tip - root))
        return axis - (np.cos(a) * w * 0.75)[..., None] * face + (np.sin(a) * w)[..., None] * side
    c.add(sheet('ear', 'coat', ear, 5 if light else 10, 2 if light else 6, bone='ear_l', mirror=True, crease=180))
    return s
