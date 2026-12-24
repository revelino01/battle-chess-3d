"""The rook: a tower with a dragon round it. Metres, y up, z ahead, +x left.

The tower stands at the origin. The dragon is modelled in the air above it,
stretched out with open wings; the page coils it round the stone.
"""
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from flesh import Creature, Sculpture, chain, follow, line_at, outward, tube
from mesh import Part, crystal, merge, ramp, sheet, solid, unit
from outfit import tufts

TAU = 2 * np.pi
ALOFT = np.array([0.0, 6.0, 0.0])


def build(army, light=False, data=None):
    c = Creature()
    c.light = light
    c.rng = np.random.default_rng(11 if army == 'ice' else 23)
    c.extras = {}
    tower = (ice_tower if army == 'ice' else volcano_tower)(c)
    first = len(c.parts)
    bones = len(c.bones)
    (ice_dragon if army == 'ice' else volcano_dragon)(c)
    c.move(c.bones[bones:], c.parts[first:], ALOFT)
    c.extras['tower'] = {**tower, **(skyline(c.parts[:first], 64, 56) if light else skyline(c.parts[:first]))}
    return c


# ---------- Towers ----------

class Stones:
    """Loose stones, gathered in groups that fall together when the tower breaks."""

    def __init__(self, c):
        self.c, self.groups = c, {}
        c.bone('tower', 'root', (0, 0, 0))

    def add(self, key, part):
        self.groups.setdefault(key, []).append(part)

    def done(self):
        for i, (key, parts) in enumerate(self.groups.items()):
            points = np.concatenate([p.verts for p in parts])
            name = f'stone_{i}'
            self.c.bone(name, 'tower', (points.min(axis=0) + points.max(axis=0)) / 2)
            if key[0] == 'core':
                self.c.extras[name] = {'core': True}
            for p in parts:
                p.bone = name
                self.c.add(p)


def skyline(parts, turns=96, steps=88, top=2.95):
    """How far the stone reaches in every direction, so claws can find it."""
    verts, faces, base = [], [], 0
    for p in parts:
        verts.append(p.verts)
        faces += [tuple(i + base for i in f) for f in p.faces]
        base += len(p.verts)
    tree = BVHTree.FromPolygons([Vector(v) for v in np.concatenate(verts)], faces)
    out = []
    for y in np.linspace(0.02, top, steps):
        for a in np.arange(turns) / turns * TAU:
            best = []
            for da, dy in ((0, 0), (0.013, 0.011), (-0.013, -0.011)):  # do not fall into the joints
                way = np.array([np.sin(a + da), 0, np.cos(a + da)])
                hit = tree.ray_cast(Vector(way * 2.5 + [0, y + dy, 0]), Vector(-way))
                best.append(max(0.0, 2.5 - hit[3]) if hit[0] is not None else 0.0)
            out.append(round(float(np.median(best)), 3))
    return {'turns': turns, 'steps': steps, 'low': 0.02, 'top': top, 'reach': out}


def around(a, r, y):
    return np.array([np.sin(a) * r, y, np.cos(a) * r])


def hewn(name, material, corners, inset, rng=None, rough=0.0, **options):
    """A block from its 8 corners (4 outside, 4 inside), with bevelled outer edges."""
    outer, inner = np.asarray(corners[:4], float), np.asarray(corners[4:], float)
    middle = outer.mean(axis=0)
    n = unit(middle - inner.mean(axis=0))
    if not inset:
        return solid(name, material, np.concatenate([outer, inner]), **options)
    face = middle + (outer - middle) * (1 - inset / np.maximum(np.linalg.norm(outer - middle, axis=1), 1e-6))[:, None]
    if rng is not None:
        face = face + rng.normal(0, rough, face.shape)
    return solid(name, material, np.concatenate([face, outer - n * inset * 0.7, inner]), crease=28, **options)


def ice_tower(c):
    rng, light = c.rng, c.light
    s = Stones(c)
    bevel = 0 if light else 0.016
    half = np.pi / 8

    def wall(y):  # from the middle to a flat side
        return np.interp(y, [0, 0.17, 0.175, 0.31, 0.32, 1.86, 2.06, 2.22, 2.55], [0.88, 0.88, 0.80, 0.78, 0.655, 0.545, 0.60, 0.735, 0.735])

    def corner(a, y, back=0.0, extra=0.0):
        """A point on the eight-sided wall."""
        near = (a + half) % (2 * half) - half
        r = (wall(y) + extra) / np.cos(near) - back
        return around(a, r, y)

    levels = [0, 0.17, 0.31, 0.50, 0.68, 0.86, 1.03, 1.20, 1.37, 1.54, 1.70, 1.86, 2.04, 2.22, 2.42] if not light else [0, 0.17, 0.31, 0.70, 1.09, 1.48, 1.86, 2.22, 2.42]
    for k, (y0, y1) in enumerate(zip(levels[:-1], levels[1:])):
        shift = half if k % 2 else 0.0  # odd rows are blocks that wrap round a corner
        tier = 0 if y1 < 0.32 else 1 if y1 < 0.87 else 2 if y1 < 1.4 else 3 if y1 < 1.87 else 4
        g = 0.0015 if light else 0.003
        for i in range(8):
            a = i * 2 * half + shift
            out = rng.normal(0, 0.004)
            spans = [(a - half, a + half)] if shift == 0 else [(a - half, a), (a, a + half)]
            points = []
            for b0, b1 in spans:
                n = around((b0 + b1) / 2, 1, 0)
                points += [corner(b0 + (g if b0 == a - half else 0), y0 + g, extra=out), corner(b1 - (g if b1 == a + half else 0), y0 + g, extra=out),
                           corner(b1 - (g if b1 == a + half else 0), y1 - g, extra=out), corner(b0 + (g if b0 == a - half else 0), y1 - g, extra=out)]
            points = np.array(points)
            inner = np.array([corner(a + d * (half - g), y, back=0.20) for d in (-1, 1) for y in (y0 + g, y1 - g)])
            if bevel:
                middle = points.mean(axis=0)
                shrink = middle + (points - middle) * (1 - bevel * 1.2 / np.linalg.norm(points - middle, axis=1))[:, None]
                if shift:  # keep the corner edge where it is
                    on = np.abs(np.arctan2(points[:, 0], points[:, 2]) - np.arctan2(np.sin(a), np.cos(a))) < 1e-6
                    shrink[on] = points[on] + np.array([0, 1, 0]) * np.sign(middle[1] - points[on, 1])[:, None] * bevel
                way = around(a, 1, 0)
                points = np.concatenate([shrink + rng.normal(0, 0.0015, shrink.shape), points - way * bevel * 0.8])
            s.add((tier, i // 2), solid('stone', 'masonry', np.concatenate([points, inner]), crease=30))
    # The floor behind the battlements.
    for q in range(4):
        ring = [around(q * TAU / 4 + d * TAU / 4, 0.60, y) for d in (0, 0.5, 1) for y in (2.30, 2.44)] + [np.array([0, y, 0]) for y in (2.30, 2.44)]
        s.add((4, q), solid('floor', 'masonry', ring, crease=30))
    # Battlements with steel copings.
    for i in range(8):
        a = i * 2 * half
        way, side = around(a, 1, 0), around(a + np.pi / 2, 1, 0)
        def spot(x, r, y):
            return way * r + side * x + np.array([0, y, 0])
        low = [spot(x, r, y) for r in (0.735, 0.57) for x, y in ((-0.30, 2.42), (0.30, 2.42), (0.30, 2.52), (-0.30, 2.52))]
        s.add((5, i), hewn('stone', 'masonry', low, bevel, rng, 0.001))
        tooth = [spot(x, r, y) for r in (0.735, 0.57) for x, y in ((-0.17, 2.523), (0.17, 2.523), (0.155, 2.74), (-0.155, 2.74))]
        s.add((5, i), hewn('stone', 'masonry', tooth, bevel, rng, 0.001))
        cap = [spot(x, r, y) for x, r, y in ((-0.175, 0.755, 2.742), (0.175, 0.755, 2.742), (0.175, 0.55, 2.742), (-0.175, 0.55, 2.742),
                                             (-0.165, 0.735, 2.785), (0.165, 0.735, 2.785), (0.165, 0.57, 2.785), (-0.165, 0.57, 2.785))]
        s.add((5, i), solid('coping', 'steel', cap, crease=25))
        if i in (2, 6):
            continue  # the claws hold these two
        s.add((5, i), solid('spike', 'crystal', [spot(x, 0.6525 + r, y) for x, r, y in ((0.05, 0, 2.78), (-0.05, 0, 2.78), (0, 0.045, 2.78), (0, -0.045, 2.78), (0.012, 0, 2.95), (0.055, 0, 2.83), (-0.055, 0, 2.83))], crease=15))
    # Steel bands, ice hanging from the crown, and windows with a cold light.
    for y, r in ((0.33, 0.655), (2.235, 0.735)):
        for i in range(8):
            a = i * 2 * half
            b0, b1 = a - half, a + half
            pts = [corner(b, h, extra=e) for b in (b0, b1) for h, e in ((y - 0.022, 0.012), (y + 0.022, 0.012), (y + 0.034, -0.02), (y - 0.034, -0.02))]
            s.add((1 if y < 1 else 4, i // 2), solid('band', 'frostiron', pts, crease=30))
    if not light:
        for i in range(8):
            a = (i + 0.5) * 2 * half
            if i in (0, 1, 2, 3):
                continue  # the dragon lies here
            for k in range(3):
                b = a + (k - 1) * 0.10
                s.add((4, i // 2), crystal('icicle', 'crystal', corner(b, 2.20, back=0.04), (0, -1, 0), [0.24, 0.40, 0.28][k] * rng.uniform(0.85, 1.15), 0.028, rng=rng, shoulder=0.35))
    for a, y in ((0.0, 0.98), (np.pi, 1.0), (-np.pi / 2, 1.42), (-np.pi / 2, 0.72)):
        window(s, c, a, y, wall(y), int(round(a / (2 * half))) % 8 // 2, 2 if y > 0.87 else 1 if y > 0.6 else 1)
    s.done()
    return {'perch': [0.6525, 2.785, 0.085], 'crown': 0.76, 'foot': 0.95}


def window(s, c, a, y, r, quarter, tier):
    way, side = around(a, 1, 0), around(a + np.pi / 2, 1, 0)
    lean = -0.071
    def spot(x, up, out):
        return way * (r + lean * up + out) + side * x + np.array([0, y + up, 0])
    s.add((tier, quarter), solid('pane', 'crystal', [spot(x, u, o) for x, u in ((-0.030, -0.13), (0.030, -0.13), (0.036, 0.07), (0, 0.15), (-0.036, 0.07)) for o in (-0.02, 0.006)] + [spot(0, 0, 0.018)], crease=12))
    if c.light:
        return
    outline = [(-0.04, -0.15), (0.04, -0.15), (0.05, 0.08), (0, 0.19), (-0.05, 0.08)]
    for (x0, u0), (x1, u1) in zip(outline, outline[1:] + outline[:1]):
        k = 1.36
        s.add((tier, quarter), solid('frame', 'frostiron', [spot(x * m, u * m, o) for x, u in ((x0, u0), (x1, u1)) for m, o in ((1, 0.024), (k, 0.02), (k, -0.02), (1, -0.02))], crease=30))


def prism(name, material, at, r, y0, y1, turn, rng, light, sides=6, tip=0.012, lean=(0, 0), **options):
    """One basalt column with a chipped rim."""
    pts = []
    at = np.asarray(at, float)
    size = r * rng.uniform(0.93, 1.07, sides)
    for i in range(sides):
        a = turn + i / sides * TAU
        way = np.array([np.sin(a), 0, np.cos(a)]) * size[i]
        shift = np.array([lean[0], 0, lean[1]])
        if light:
            pts += [at + way + [0, y0, 0], at + shift + way + [0, y1, 0]]
        else:
            chip = tip * rng.uniform(0.6, 2.2)
            pts += [at + way * 0.97 + [0, y0, 0], at + shift + way + [0, y1 - chip, 0], at + shift + way * (1 - 0.9 * tip / r) + [0, y1 + rng.uniform(-0.004, 0.004), 0]]
    return solid(name, material, pts, crease=22, **options)


def volcano_tower(c):
    rng, light = c.rng, c.light
    s = Stones(c)
    twist = TAU / 12
    # Twelve columns stand in a ring; each has cracked across into drums.
    for i in range(12):
        a = i * twist
        lean = 0.10
        cuts = [0.0] + [h + rng.uniform(-0.07, 0.07) for h in ((0.55, 1.05, 1.55) if not light else (0.85, 1.5))] + [2.10]
        for k, (y0, y1) in enumerate(zip(cuts[:-1], cuts[1:])):
            r0, r1 = (0.525 - lean * (y / 2.1) ** 0.8 for y in (y0, y1))
            wob = rng.uniform(-0.010, 0.010)
            at = around(a, r0 + wob, 0)
            d = around(a, r1 - r0, 0)
            tier = 1 + (k if not light else round(k * 1.5))
            s.add((min(tier, 4), i // 3), prism('column', 'column', at, 0.160, y0 + 0.004, y1 - 0.004, a + np.pi / 6 + rng.uniform(-0.05, 0.05), rng, light, lean=(d[0], d[2])))
    # Broken stumps lean on its foot like steps.
    for i in range(16):
        a = i * TAU / 16 + 0.1
        r = rng.uniform(0.70, 0.76)
        s.add((0, i // 4), prism('stump', 'column', around(a, r, 0), rng.uniform(0.135, 0.165), 0, rng.uniform(0.10, 0.30) if i % 2 else rng.uniform(0.16, 0.24), a + rng.uniform(0, 1), rng, light))
    # The crown flares out on corbels and carries a crater of lava.
    for i in range(12):
        a = i * twist
        out = around(a, 1, 0)
        side = around(a + np.pi / 2, 1, 0)
        def spot(x, r, y):
            return out * r + side * x + np.array([0, y, 0])
        pts = [spot(x * w, r, y) for x in (-1, 1) for w, r, y in ((0.095, 0.545, 1.92), (0.165, 0.745, 2.20), (0.175, 0.755, 2.46), (0.125, 0.52, 2.46), (0.10, 0.42, 1.92))]
        if not light:
            pts = [p + rng.normal(0, 0.005, 3) for p in pts]
        s.add((5, i // 3), solid('corbel', 'column', pts, crease=22))
    for i in range(6):
        a = i * TAU / 6 + TAU / 12
        grip = i in (1, 4)  # left and right, where the claws hold on
        # A merlon is three columns of its own.
        for d, high in ((-0.215, 2.72), (0.0, 2.80), (0.215, 2.76)):
            top = 2.785 if grip else high + rng.uniform(-0.05, 0.07)
            s.add((6, i), prism('merlon', 'column', around(a + d, 0.655, 0), 0.105 if d else 0.110, 2.45, top, a + d + np.pi / 6, rng, light, tip=0.008))
    # Fire inside.
    def core(u, v):
        a = -u * TAU
        r = np.interp(v, [0, 0.93, 1], [0.44, 0.33, 0.33])
        return np.stack([np.sin(a) * r, 0.03 + v * 2.2, np.cos(a) * r], -1)
    s.add(('core',), outward(sheet('core', 'lava', core, 10 if light else 24, 1 if light else 8, crease=180)))
    def pool(u, v):
        a = u * TAU
        r = v * 0.60
        return np.stack([np.sin(a) * r, 2.475 + 0.010 * np.sin(a * 5) * v, np.cos(a) * r], -1)
    s.add(('core',), sheet('pool', 'lava', pool, 10 if light else 24, 1 if light else 4, crease=180))
    # Iron hoops hold it together.
    for h, y in enumerate((0.47, 1.90)):
        lean = 0.10 * (y / 2.1) ** 0.8
        n = 12
        for i in range(n):
            pts = []
            for a in (i * TAU / n, (i + 1) * TAU / n):
                r = 0.525 - lean + 0.145
                pts += [around(a, r + e, y + d) for e, d in ((0.026, -0.036), (0.026, 0.036), (0.012, 0.046), (0.012, -0.046), (-0.03, 0.046), (-0.03, -0.046))]
            s.add(('hoop', h), solid('hoop', 'iron', pts, crease=30))
            if not light:
                s.add(('hoop', h), solid('rivet', 'iron', [around(i * TAU / n + dx, 0.525 - lean + 0.171 + o, y + dy) for dx, dy, o in
                                                            ((-0.03, 0, 0), (0.03, 0, 0), (0, 0.020, 0), (0, -0.020, 0), (-0.013, 0, 0.014), (0.013, 0, 0.014), (0, 0.009, 0.014), (0, -0.009, 0.014))], crease=30))
    s.done()
    return {'perch': [0.655, 2.785, 0.10], 'crown': 0.78, 'foot': 0.92}


# ---------- What both dragons share ----------

def spine(c, z, neck, tail):
    """z: the joints from the hips to the root of the neck."""
    names = ['pelvis'] + [f'spine_{i}' for i in range(1, len(z) - 1)]
    for i, n in enumerate(names):
        c.bone(n, names[i - 1] if i else 'root', (0, 0, z[i]), (0, 0, z[i + 1]))
    joints = list(z)
    last = names[-1]
    necks = []
    for i in range(neck[0]):
        c.bone(f'neck_{i}', last, (0, 0, joints[-1]), (0, 0, joints[-1] + neck[1]))
        joints.append(joints[-1] + neck[1])
        last = f'neck_{i}'
        necks.append(last)
    tails, at, last = [], [tail[2]], 'pelvis'
    for i in range(tail[0]):
        c.bone(f'tail_{i}', last, (0, 0, at[-1]), (0, 0, at[-1] - tail[1]))
        at.append(at[-1] - tail[1])
        last = f'tail_{i}'
        tails.append(last)
    order = tails[::-1] + names + necks
    ends = at[::-1][:-1] + [z[0]] + joints[1:]
    c.trunk = chain(order, ends, (0, 0, 1))
    c.head = np.array([0, 0, joints[-1]])
    c.bone('head', necks[-1], c.head, c.head + [0, 0, 0.4])
    c.bone('jaw', 'head', c.head + [0, -0.035, 0.03], c.head + [0, -0.05, 0.34])
    return c.trunk


def leg(c, sculpt, names, joints, radii, toes, length, thick, *, parent, soft=0.045):
    """A walking or gripping leg. names: upper, lower, foot, digit."""
    upper, lower, foot, digit = names
    j = np.asarray(joints, float)
    c.pair(upper, parent, j[0], j[1])
    c.pair(lower, upper + '_l', j[1], j[2])
    c.pair(foot, lower + '_l', j[2], j[3])
    r = radii
    sculpt.cone(j[0], j[0] + (j[1] - j[0]) * 0.55, r[0], r[0] * 0.92, bone=upper + '_l', soft=soft, flat=((1, 0, 0), 0.78), both=True)
    sculpt.cone(j[0] + (j[1] - j[0]) * 0.3, j[1], r[0] * 0.8, r[1], bone=upper + '_l', soft=soft, flat=((1, 0, 0), 0.85), both=True)
    back = unit(np.cross(np.cross(j[1] - j[0], j[2] - j[1]), j[2] - j[1]))
    sculpt.cone(j[1], j[2], r[1] * 0.92, r[2], bone=lower + '_l', soft=0.03, both=True)
    sculpt.cone(j[1] + (j[2] - j[1]) * 0.12 - back * r[1] * 0.3, j[1] + (j[2] - j[1]) * 0.55 - back * r[1] * 0.1, r[1] * 0.80, r[2], bone=lower + '_l', soft=0.03, both=True)
    sculpt.cone(j[2], j[3], r[2] * 1.05, r[3], bone=foot + '_l', soft=0.02, both=True)
    sculpt.ball(j[3], (thick * 1.7, thick * 1.1, thick * 1.6), bone=foot + '_l', soft=0.02, both=True)
    claws = []
    for i, (turn, scale) in enumerate(toes):
        a = np.radians(turn)
        way = np.array([np.sin(a), -0.10, np.cos(a)])
        start = j[3] + way * thick * 0.9
        mid = start + way * length[0] * scale + [0, thick * 0.35, 0]
        end = mid + unit(way + [0, -0.28, 0]) * length[1] * scale
        tip = end + unit(way + [0, -0.75, 0]) * length[2] * scale
        c.pair(f'{digit}_{i}_0', foot + '_l', start, mid)
        c.pair(f'{digit}_{i}_1', f'{digit}_{i}_0_l', mid, tip)
        sculpt.cone(start, mid, thick, thick * 0.92, bone=f'{digit}_{i}_0_l', soft=0.012, both=True)
        sculpt.cone(mid, end, thick * 0.92, thick * 0.72, bone=f'{digit}_{i}_1_l', soft=0.010, both=True)
        k = thick * 0.66
        curve = [end - way * k * 0.9, end + unit(way + [0, 0.06, 0]) * length[2] * scale * 0.5, tip]
        claws.append(tube('claw', 'horn', curve, [k * 0.95, k * 0.78, 0.0015], sides=4 if c.light else 6, steps=2 if c.light else 4, bone=f'{digit}_{i}_1_l', mirror=True))
    c.add(claws)


def wing(c, shoulder, elbow, wrist, fingers, radii, flank, *, parent, scallop=0.18, torn=0.0, camber=0.05):
    """Arm, long fingers and the skin between them, all in one level plane."""
    light = c.light
    s, e, w = (np.asarray(x, float) for x in (shoulder, elbow, wrist))
    c.pair('arm', parent, s, e)
    c.pair('fore', 'arm_l', e, w)
    c.pair('palm', 'fore_l', w, w + unit(w - e) * 0.06)
    sides = 5 if light else 9
    def upper(p):
        k = ramp((p - e) @ unit(w - e), -0.05, 0.06)
        return {'arm_l': 1 - k, 'fore_l': k}
    def lower(p):
        k = ramp((p - w) @ unit(w - e), -0.05, 0.03)
        j = ramp((p - e) @ unit(w - e), -0.05, 0.06) * (1 - k)
        return {'arm_l': 1 - k - j, 'fore_l': j, 'palm_l': k}
    r = radii
    c.add(tube('arm', 'hide', [s - [0.05, 0.01, 0], s + (e - s) * 0.45, e], [r[0], r[0] * 1.05, r[0] * 0.80, r[1]], sides=sides, steps=4 if light else 9, crease=180, bone=upper, mirror=True))
    c.add(tube('arm', 'hide', [e, e + (w - e) * 0.4, w], [r[1] * 1.15, r[1] * 1.12, r[1] * 0.80, r[2] * 1.15], sides=sides, steps=3 if light else 9, crease=180, bone=lower, mirror=True))
    lines, names = [], []
    for i, (turn, length) in enumerate(fingers):
        a = np.radians(turn)
        way = np.array([np.cos(a), 0, -np.sin(a)])
        bow = np.array([np.sin(a), 0, np.cos(a)]) * 0.06 * length  # fingers bend back towards the tip
        joints = [w + way * length * k + bow * np.sin(k * np.pi) * (1 if i < 2 else 0.6) for k in (0, 0.38, 0.72, 1.0)]
        joints = [np.asarray(j) for j in joints]
        chain_ = [f'finger_{i}_{j}_l' for j in range(3)]
        for j, n in enumerate(chain_):
            c.pair(n[:-2], 'palm_l' if j == 0 else chain_[j - 1], joints[j], joints[j + 1])
        lines.append(joints)
        names.append(chain_)
        def finger(p, joints=joints, chain_=chain_, way=way):
            at = np.array([(j - w) @ way for j in joints])
            x = (p - w) @ way
            a1, a2 = ramp(x, at[1] - 0.05, at[1] + 0.05), ramp(x, at[2] - 0.05, at[2] + 0.05)
            return {chain_[0]: 1 - a1, chain_[1]: a1 * (1 - a2), chain_[2]: a1 * a2}
        thick = r[2] * (1.0 if i == 0 else 0.86)
        knot = [thick * 1.15, thick * 0.80, thick * 0.66, thick * 0.80, thick * 0.55, thick * 0.60, thick * 0.38, 0.003]
        c.add(tube('finger', 'hide', joints, knot, sides=4 if light else 7, steps=4 if light else 14, crease=180, bone=finger, mirror=True))
        c.add(tube('nail', 'horn', [joints[3] - way * 0.05, joints[3] + way * 0.05, joints[3] + way * 0.12 - bow * 0.5], [thick * 0.45, thick * 0.5, 0.002], sides=4 if light else 5, steps=2, bone=chain_[2], mirror=True))

    def along(joints, chain_, v):
        """A point and its weights at v (0..1) down a finger."""
        k = np.clip(v, 0, 1) * 3
        i = np.minimum(k.astype(int), 2)
        f = k - i
        j = np.array(joints)
        p = j[i] * (1 - f)[:, None] + j[i + 1] * f[:, None]
        weights = np.zeros((len(v), len(c.bones)))
        soft = ramp(f, 0.72, 1.0) * 0.5
        lead = ramp(f, 0.28, 0.0) * 0.5
        ids = np.array([c.bones.index(n) for n in chain_])
        rows = np.arange(len(v))
        np.add.at(weights, (rows, ids[i]), 1 - np.where(i < 2, soft, 0) - np.where(i > 0, lead, 0))
        np.add.at(weights, (rows, ids[np.minimum(i + 1, 2)]), np.where(i < 2, soft, 0))
        np.add.at(weights, (rows, ids[np.maximum(i - 1, 0)]), np.where(i > 0, lead, 0))
        return p, weights

    def skin(name, a, b, columns, rows, cut, rag=0):
        u, v = np.meshgrid(np.linspace(0, 1, columns + 1), np.linspace(0, 1, rows + 1))
        u, v = u.reshape(-1), v.reshape(-1)
        notch = cut * (4 * u * (1 - u)) ** 0.75
        if rag:
            notch = notch + torn * np.abs(np.sin(u * np.pi * 3 + rag)) * (4 * u * (1 - u)) ** 0.5
        k = v * (1 - notch)
        pa, wa = a(k)
        pb, wb = b(k)
        p = pa * (1 - u)[:, None] + pb * u[:, None]
        span = np.linalg.norm(pa - pb, axis=1)
        p[:, 1] += camber * span * (4 * u * (1 - u)) * np.minimum(1, v * 3)
        weights = wa * (1 - u)[:, None] + wb * u[:, None]
        m = columns + 1
        faces = [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(rows) for j in range(columns)]
        uv = np.stack([u * span.max(), v * np.linalg.norm(pa.max(axis=0) - pa.min(axis=0))], -1)
        part = Part(name, 'membrane', p, faces, uv, np.stack([u, v], -1), crease=180, mirror=True)
        part.weights = weights
        up = part.vertex_normals()[:, 1].mean()
        if up < 0:
            part.faces = [f[::-1] for f in part.faces]
        c.add(part.drop_flat_faces())

    cols, rows = (2, 4) if light else (6, 12)
    for i in range(len(fingers) - 1):
        skin('membrane', lambda v, i=i: along(lines[i], names[i], v), lambda v, i=i: along(lines[i + 1], names[i + 1], v), cols, rows, scallop, i + 1 if torn else 0)

    # From the last finger to the flank, under the arm.
    f0, f1 = np.asarray(flank[0], float), np.asarray(flank[1], float)
    arm_line = np.array([s, e, w])
    arm_len = np.array([0, np.linalg.norm(e - s), np.linalg.norm(e - s) + np.linalg.norm(w - e)])
    arm_len = arm_len / arm_len[-1]
    columns, rows = (4, 4) if light else (14, 12)
    u, v = np.meshgrid(np.linspace(0, 1, columns + 1), np.linspace(0, 1, rows + 1))
    u, v = u.reshape(-1), v.reshape(-1)
    k = v * (1 - scallop * 0.9 * (4 * u * (1 - u)) ** 0.75 - torn * np.abs(np.sin(u * np.pi * 4)) * (4 * u * (1 - u)) ** 0.5)
    front = np.stack([np.interp(u, arm_len, arm_line[:, i]) for i in range(3)], -1)
    pf, wf = along(lines[-1], names[-1], k)
    body = f0 + (f1 - f0) * k[:, None]
    p0, p1 = np.asarray(f0), np.asarray(lines[-1][0])
    p = front + (body - p0) * (1 - u)[:, None] + (pf - p1) * u[:, None]
    p[:, 1] += camber * 0.7 * (4 * u * (1 - u)) * np.minimum(1, v * 3) - 0.004
    trunk = c.table(c.trunk(body), len(u))
    fore = c.table(upper(front), len(u))
    a = (1 - v) ** 1.5
    a = a[:, None]
    away = trunk * (1 - ramp(u, 0.0, 0.9))[:, None] + wf * ramp(u, 0.0, 0.9)[:, None]
    m = columns + 1
    faces = [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(rows) for j in range(columns)]
    part = Part('membrane', 'membrane', p, faces, np.stack([u * 1.2, v * 1.2], -1), np.stack([u, v], -1), crease=180, mirror=True)
    part.weights = fore * a + away * (1 - a)
    if part.vertex_normals()[:, 1].mean() < 0:
        part.faces = [f[::-1] for f in part.faces]
    c.add(part.drop_flat_faces())

    # The small sail in front of the elbow.
    columns, rows = (3, 1) if light else (8, 3)
    u, v = np.meshgrid(np.linspace(0, 1, columns + 1), np.linspace(0, 1, rows + 1))
    u, v = u.reshape(-1), v.reshape(-1)
    front = np.stack([np.interp(u, arm_len, arm_line[:, i]) for i in range(3)], -1)
    edge = s + (w - s) * u[:, None] + np.array([0, 0, 0.06]) + np.array([0, 0, -0.10]) * np.sin(u * np.pi)[:, None]
    p = front * (1 - v)[:, None] + edge * v[:, None]
    m = columns + 1
    faces = [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(rows) for j in range(columns)]
    part = Part('membrane', 'membrane', p, faces, np.stack([u * 1.1, v * 0.3], -1), np.stack([u, v * 0.6], -1), crease=180, mirror=True)
    k = ramp(u, arm_len[1] - 0.25, arm_len[1] + 0.25)
    part.weights = c.table({'arm_l': 1 - k, 'fore_l': k}, len(u))
    if part.vertex_normals()[:, 1].mean() < 0:
        part.faces = [f[::-1] for f in part.faces]
    c.add(part.drop_flat_faces())


def orbs(c, at, r, out):
    """Glowing eyes, set in the skull."""
    n = 6 if c.light else 12
    at = np.asarray(at, float)
    way = unit(out)
    ahead = unit(np.array([0, 0, 1.0]) - way[2] * way)
    up = np.cross(ahead, way)
    up = up * np.sign(up[1])

    def place(u, v):
        a, b = u * TAU, v * 1.75
        return at + r * (np.cos(b)[..., None] * way + (np.sin(b) * np.cos(a))[..., None] * ahead + (np.sin(b) * np.sin(a))[..., None] * up)
    part = sheet('eye', 'orb', place, n, 3 if c.light else 6, bone='head', mirror=True, crease=180, density=2.0)
    q = part.verts - at
    part.param = np.stack([q @ ahead, q @ up], -1) / (2 * r) + 0.5
    if ((part.vertex_normals() @ way).mean()) < 0:
        part.faces = [f[::-1] for f in part.faces]
    c.add(part)


def fangs(c, line, sizes, bone, down):
    parts = []
    for k, size in zip(np.linspace(0, 1, len(sizes)), sizes):
        p = line_at(line, k)
        parts.append(tube('tooth', 'tooth', [p - [0, 0.012 * down, 0], p + [0, down * size * 0.55, 0.004], p + [-0.002, down * size, -0.004]], [size * 0.26, size * 0.20, 0.0008],
                          sides=3 if c.light else 5, steps=1 if c.light else 2, bone=bone, mirror=True))
    c.add(parts)


def rigid(c, part, at):
    """Fix a part to the trunk where it grows, without bending it."""
    w = c.table(c.trunk(np.asarray(at, float)[None]), 1)
    part.weights = np.repeat(w, len(part.verts), axis=0)
    part.bone = None
    return part


def dorsal(width):
    """Texture coordinates of the hide: 0 under the belly to 1 on the back, then metres along."""
    def param(p, n):
        side = np.abs(p[:, 0])
        belly = (n[:, 1] < 0) * ramp(side, width * 0.78, width * 0.45) * ramp(p[:, 1], -0.36, -0.28)
        k = 0.5 + 0.5 * n[:, 1]
        k = np.where(belly > 0, np.minimum(k, 1 - 0.95 * belly), np.maximum(k, 0.34))
        return np.stack([k, p[:, 2]], -1)
    return param


# ---------- The Ice dragon: long, lean, four legs, a mane and a crest of ice ----------

def ice_dragon(c):
    light, rng = c.light, c.rng
    trunk = spine(c, [0, 0.29, 0.57, 0.84, 1.10], (7, 0.215), (13, 0.275, -0.12))
    top = c.head[2]
    z = [-3.72, -3.2, -2.4, -1.5, -0.7, -0.15, 0.18, 0.50, 0.84, 1.10, 1.40, 1.85, 2.30, top + 0.06]
    up = [0.014, 0.030, 0.050, 0.078, 0.112, 0.145, 0.150, 0.140, 0.165, 0.150, 0.108, 0.086, 0.078, 0.078]
    s = Sculpture(0.0125)
    s.loft(z, [0.012, 0.026, 0.046, 0.072, 0.105, 0.145, 0.150, 0.138, 0.172, 0.145, 0.100, 0.080, 0.072, 0.066], up,
           [0.012, 0.026, 0.046, 0.074, 0.108, 0.140, 0.150, 0.165, 0.235, 0.190, 0.120, 0.090, 0.080, 0.074], bone=trunk)
    # Muscles of the hips, shoulders and the wing roots.
    s.ball((0.10, -0.01, 0.04), (0.10, 0.13, 0.17), bone=trunk, soft=0.06, both=True)
    s.ball((0.115, -0.07, 0.90), (0.08, 0.15, 0.13), bone=trunk, soft=0.06, both=True)
    s.cone((0.07, 0.10, 0.70), (0.13, 0.115, 0.90), 0.065, 0.062, bone=trunk, soft=0.05, both=True)
    s.ball((0, -0.17, 0.80), (0.07, 0.09, 0.20), bone=trunk, soft=0.06)
    leg(c, s, ('thigh', 'shin', 'foot', 'toe'), [(0.11, -0.03, 0.05), (0.245, -0.27, 0.27), (0.25, -0.60, 0.00), (0.255, -0.83, 0.10)],
        [0.115, 0.062, 0.034, 0.032], [(-32, 0.95), (0, 1.1), (32, 0.95), (180, 0.75)], (0.085, 0.075, 0.075), 0.026, parent='pelvis')
    leg(c, s, ('upper', 'lower', 'hand', 'nail'), [(0.13, -0.08, 0.90), (0.225, -0.34, 0.76), (0.235, -0.62, 0.90), (0.24, -0.70, 0.96)],
        [0.085, 0.050, 0.030, 0.030], [(-34, 0.9), (0, 1.05), (34, 0.9), (180, 0.7)], (0.078, 0.070, 0.070), 0.024, parent='spine_3')
    hide = s.skin('body', 'hide', c, 1750 if light else 20000, dorsal(0.14))
    c.add(hide)
    wing(c, (0.125, 0.115, 0.90), (0.68, 0.16, 0.56), (1.36, 0.16, 1.08), [(6, 2.55), (31, 2.35), (57, 1.95), (86, 1.48)], (0.066, 0.045, 0.030),
         [(0.13, 0.05, 0.80), (0.10, 0.04, -0.12)], parent='spine_3', scallop=0.17)
    c.pair('thumb', 'palm_l', (1.36, 0.16, 1.09), (1.41, 0.10, 1.25))
    c.add(tube('claw', 'horn', [(1.355, 0.16, 1.07), (1.39, 0.17, 1.16), (1.41, 0.10, 1.25)], [0.026, 0.022, 0.002], sides=4 if light else 6, steps=2 if light else 5, bone='thumb_l', mirror=True))
    begin = len(c.parts)
    ice_head(c)
    enlarge(c, begin, 1.32)

    # A crest of thin ice blades down the back, tall over the shoulders.
    height = lambda q: np.interp(q, z, up)
    stations = np.concatenate([np.linspace(2.25, 1.35, 5 if light else 9), np.linspace(1.05, -0.1, 5 if light else 9), np.linspace(-0.3, -3.2, 8 if light else 19)])
    for i, q in enumerate(stations):
        size = np.interp(q, [-3.3, -1.5, 0.0, 0.8, 1.5, 2.3], [0.055, 0.085, 0.11, 0.165, 0.12, 0.085]) * rng.uniform(0.85, 1.15)
        at = np.array([0, height(q) - 0.022, q])
        blade = crystal('crest', 'crystal', at, unit([0, 0.78, -0.62]), size * 1.35, size * 0.30, depth=size * 0.085, side=(0, 0.62, 0.78), rng=rng, shoulder=0.42, sides=4 if light else 6)
        c.add(rigid(c, blade, at))
    # The tail ends in a fluke of ice, level like a whale's.
    end = np.array([0, 0, -3.62])
    for turn, size in ((0, 0.40), (26, 0.36), (-26, 0.36), (54, 0.25), (-54, 0.25)):
        a = np.radians(turn)
        way = np.array([np.sin(a), 0, -np.cos(a)])
        c.add(rigid(c, crystal('fluke', 'crystal', end + way * 0.02, way, size, 0.052, depth=0.014, side=np.cross(way, (0, 1, 0)), rng=rng, shoulder=0.55, sides=4 if light else 6), end))
    # A mane of white fur round the root of the neck.
    points, normals, flow = [], [], []
    n = hide.vertex_normals()
    pool = np.flatnonzero((hide.verts[:, 2] > 1.10) & (hide.verts[:, 2] < 1.52) & (hide.verts[:, 1] > -0.13) & (np.abs(hide.verts[:, 0]) < 0.2))
    for i in rng.choice(pool, min(len(pool), 26 if light else 170), replace=False):
        points.append(hide.verts[i] - n[i] * 0.006)
        normals.append(n[i])
        flow.append(unit(np.array([0, -0.10, -1.0]) + 0.2 * n[i]))
    ruff = tufts('mane', 'fur', points, normals, flow, rng, count=2 if light else 4, length=0.24, width=0.034 if light else 0.020)
    c.add(follow(ruff, hide, 1))


def ice_head(c):
    light, rng = c.light, c.rng
    o = c.head
    s = Sculpture(0.0062)
    p = lambda *v: o + np.array(v)
    b = 'head'
    s.ball(p(0, 0.022, 0.055), (0.082, 0.078, 0.115), bone=b)
    s.cone(p(0, 0.020, 0.12), p(0, -0.012, 0.415), 0.066, 0.036, bone=b, soft=0.05, flat=((0, 1, 0), 0.84))
    s.cone(p(0, 0.050, 0.14), p(0, 0.018, 0.40), 0.026, 0.014, bone=b, soft=0.04)
    s.cone(p(0.052, 0.072, 0.050), p(0.046, 0.058, 0.205), 0.026, 0.012, bone=b, soft=0.018, both=True)
    s.ball(p(0.058, -0.020, 0.045), (0.036, 0.055, 0.075), bone=b, soft=0.03, both=True)
    s.ball(p(0.021, 0.012, 0.418), (0.017, 0.015, 0.024), bone=b, soft=0.014, both=True)
    s.cone(p(0.045, -0.020, 0.12), p(0.028, -0.030, 0.39), 0.018, 0.013, bone=b, soft=0.02, both=True)
    s.ball(p(0.074, 0.040, 0.150), (0.024, 0.021, 0.030), soft=0.012, cut=True, both=True)
    s.ball(p(0.029, 0.017, 0.437), (0.007, 0.006, 0.010), soft=0.006, cut=True, both=True)
    s.ball(p(0, -0.105, 0.29), (0.075, 0.066, 0.22), soft=0.012, cut=True)
    c.add(s.skin('skull', 'hide', c, 480 if light else 3000, lambda q, n: np.stack([np.maximum(0.5 + 0.5 * n[:, 1], 0.42), q[:, 2]], -1), smooth=0, density=1.5))
    j = Sculpture(0.0062)
    b = 'jaw'
    j.cone(p(0.058, -0.052, 0.045), p(0.026, -0.062, 0.36), 0.026, 0.015, bone=b, soft=0.02, both=True)
    j.ball(p(0, -0.066, 0.375), (0.034, 0.020, 0.036), bone=b, soft=0.025)
    j.cone(p(0, -0.076, 0.08), p(0, -0.074, 0.36), 0.030, 0.018, bone=b, soft=0.03)
    c.add(j.skin('jaw', 'hide', c, 170 if light else 1100, lambda q, n: np.stack([np.maximum(0.5 + 0.5 * n[:, 1], 0.42), q[:, 2]], -1), smooth=0, density=1.4))
    lips(c, o, 0.050, 0.026, 0.38)
    orbs(c, p(0.0565, 0.040, 0.150), 0.021, (0.88, 0.16, 0.38))
    fangs(c, [p(0.049, -0.034, 0.17), p(0.040, -0.036, 0.29), p(0.024, -0.034, 0.405)], [0.018, 0.024, 0.020, 0.030, 0.022, 0.042, 0.026] if not light else [0.026, 0.044], 'head', -1)
    fangs(c, [p(0.046, -0.046, 0.18), p(0.036, -0.050, 0.29), p(0.020, -0.050, 0.385)], [0.016, 0.020, 0.018, 0.024, 0.034] if not light else [0.03], 'jaw', 1)
    # Long horns swept back, each with a second tine half way.
    sides, steps = (4, 3) if light else (9, 12)
    c.add(tube('horn', 'horn', [p(0.046, 0.072, 0.025), p(0.085, 0.150, -0.10), p(0.125, 0.180, -0.30), p(0.115, 0.265, -0.52)], [0.030, 0.026, 0.017, 0.002], sides=sides, steps=steps, bone='head', mirror=True))
    c.add(tube('horn', 'horn', [p(0.112, 0.172, -0.20), p(0.165, 0.235, -0.29), p(0.180, 0.315, -0.36)], [0.017, 0.013, 0.002], sides=sides, steps=steps // 2 + 1, bone='head', mirror=True))
    # A fan of ice on the cheeks and a beard of icicles.
    for k, (up, back, size) in enumerate(((0.35, 0.8, 0.13), (-0.05, 1.0, 0.16), (-0.45, 0.85, 0.12))):
        if light and k == 0:
            continue
        way = unit([0.62, up, -back])
        c.add(crystal('cheek', 'crystal', p(0.072, 0.01 - 0.028 * k, 0.0), way, size, 0.020, depth=0.006, side=np.cross(way, (1, 0, 0.6)), rng=rng, bone='head', mirror=True, shoulder=0.45, sides=4))
    if not light:
        for z, size in ((0.34, 0.075), (0.27, 0.11), (0.19, 0.085)):
            c.add(crystal('beard', 'crystal', p(0, -0.080, z), unit([0, -1, -0.45]), size, 0.012, rng=rng, bone='jaw', shoulder=0.35, sides=5))


def enlarge(c, begin, by):
    """A larger head reads better from across a chessboard."""
    for part in c.parts[begin:]:
        part.verts = c.head + (part.verts - c.head) * by
    for name in ('head', 'jaw'):
        c.heads[name] = c.head + (c.heads[name] - c.head) * by
        c.tails[name] = c.head + (c.tails[name] - c.head) * by


def lips(c, o, wide, narrow, length):
    """Dark skin inside the mouth, and a tongue."""
    if c.light:
        return
    for bone, y, lift in (('head', -0.036, 1), ('jaw', -0.052, -1)):
        def place(u, v):
            w = np.interp(v, [0, 1], [wide, narrow])
            return np.stack([(u * 2 - 1) * w, y + lift * 0.010 * np.sin(u * np.pi) + 0 * u, 0.05 + v * (length - 0.05)], -1) + o
        part = sheet('mouth', 'mouth', place, 4, 6, bone=bone, crease=180)
        if part.vertex_normals()[:, 1].mean() * lift > 0:
            part.faces = [f[::-1] for f in part.faces]
        c.add(part)
    c.add(tube('tongue', 'mouth', [o + [0, -0.052, 0.07], o + [0, -0.043, 0.20], o + [0, -0.040, length - 0.06]], [0.024, 0.020, 0.005], sides=6, steps=6, flat=0.4, bone='jaw', crease=180))


# ---------- The Volcano dragon: heavy, two legs, wings that climb, a basalt back ----------

def volcano_dragon(c):
    light, rng = c.light, c.rng
    trunk = spine(c, [0, 0.26, 0.50, 0.74, 0.98], (5, 0.215), (10, 0.265, -0.14))
    top = c.head[2]
    z = [-2.80, -2.3, -1.6, -0.9, -0.4, -0.05, 0.20, 0.46, 0.74, 0.98, 1.28, 1.65, top + 0.05]
    up = [0.050, 0.062, 0.088, 0.128, 0.168, 0.190, 0.185, 0.180, 0.205, 0.200, 0.165, 0.135, 0.120]
    s = Sculpture(0.0135)
    s.loft(z, [0.048, 0.060, 0.084, 0.122, 0.165, 0.200, 0.200, 0.190, 0.225, 0.205, 0.150, 0.122, 0.108], up,
           [0.044, 0.056, 0.080, 0.118, 0.160, 0.180, 0.185, 0.200, 0.250, 0.235, 0.165, 0.125, 0.105], bone=trunk, power=2.3)
    s.ball((0.14, -0.02, 0.03), (0.13, 0.16, 0.19), bone=trunk, soft=0.07, both=True)
    s.ball((0.15, 0.02, 0.76), (0.115, 0.14, 0.17), bone=trunk, soft=0.07, both=True)
    s.cone((0.10, 0.13, 0.52), (0.18, 0.11, 0.80), 0.085, 0.085, bone=trunk, soft=0.06, both=True)
    s.ball((0.06, -0.17, 0.70), (0.09, 0.10, 0.20), bone=trunk, soft=0.06, both=True)
    leg(c, s, ('thigh', 'shin', 'foot', 'toe'), [(0.15, -0.04, 0.03), (0.32, -0.30, 0.27), (0.33, -0.62, -0.03), (0.335, -0.83, 0.07)],
        [0.150, 0.086, 0.052, 0.048], [(-34, 1.0), (0, 1.1), (34, 1.0), (180, 0.85)], (0.088, 0.078, 0.090), 0.038, parent='pelvis', soft=0.06)
    hide = s.skin('body', 'hide', c, 1650 if light else 20000, dorsal(0.19))
    c.add(hide)
    wing(c, (0.175, 0.105, 0.80), (0.74, 0.15, 0.40), (1.38, 0.15, 0.92), [(2, 2.45), (36, 2.20), (74, 1.80)], (0.098, 0.070, 0.044),
         [(0.18, 0.04, 0.70), (0.14, 0.03, -0.12)], parent='spine_3', scallop=0.20, torn=0.05, camber=0.07)
    # The wrist carries two hooks: this animal climbs with its wings.
    c.pair('thumb', 'palm_l', (1.38, 0.15, 0.94), (1.46, 0.06, 1.16))
    for x, size in ((0.0, 1.0), (0.055, 0.8)):
        c.add(tube('claw', 'horn', [(1.37 + x, 0.15, 0.91), (1.41 + x, 0.175, 0.91 + 0.13 * size), (1.42 + x, 0.06, 0.91 + 0.25 * size)], [0.042 * size, 0.034 * size, 0.002],
                   sides=4 if light else 7, steps=2 if light else 6, bone='thumb_l', mirror=True))
    begin = len(c.parts)
    volcano_head(c)
    enlarge(c, begin, 1.22)

    # Basalt grows out of the back in two rows of six-sided columns.
    height = lambda q: np.interp(q, z, up)
    width = lambda q: np.interp(q, z, [0.048, 0.060, 0.084, 0.122, 0.165, 0.200, 0.200, 0.190, 0.225, 0.205, 0.150, 0.122, 0.108])
    stations = np.linspace(1.86, -2.35, 15 if light else 33)
    for i, q in enumerate(stations):
        side = (-1 if i % 2 else 1) * 0.42
        r = np.interp(q, [-2.4, -0.8, 0.6, 1.9], [0.036, 0.052, 0.070, 0.046]) * rng.uniform(0.85, 1.15) * (1.35 if light else 1)
        size = np.interp(q, [-2.4, -0.8, 0.6, 1.2, 1.9], [0.06, 0.09, 0.15, 0.13, 0.08]) * rng.uniform(0.75, 1.3)
        at = np.array([np.sin(side) * width(q) * 0.90, np.cos(side) * height(q) - 0.035, q])
        part = prism('plate', 'column', (0, 0, 0), r, 0, size + 0.03, rng.uniform(0, 1), rng, light, tip=0.007)
        way = unit([np.sin(side) * 1.0, 1.0, -0.42])
        x = unit(np.cross(way, (0, 0, 1)))
        part.verts = at + part.verts @ np.array([x, way, np.cross(x, way)])
        c.add(rigid(c, part, at))
    # The tail carries a club of the same stone.
    end = np.array([0, 0, -2.80])
    for k in range(7 if light else 12):
        a, b = k * 2.39996, np.arccos(1 - 1.55 * (k + 0.5) / (7 if light else 12))
        way = np.array([np.sin(b) * np.cos(a), np.sin(b) * np.sin(a), -np.cos(b)])
        part = prism('club', 'column', (0, 0, 0), 0.068 if light else 0.056, 0, rng.uniform(0.13, 0.20), 0.3 * k, rng, light, tip=0.008)
        x = unit(np.cross(way, (0.3, 1, 0.1)))
        part.verts = end + part.verts @ np.array([x, way, np.cross(x, way)])
        c.add(rigid(c, part, end))


def volcano_head(c):
    light, rng = c.light, c.rng
    o = c.head
    s = Sculpture(0.0068)
    p = lambda *v: o + np.array(v)
    b = 'head'
    s.ball(p(0, 0.020, 0.045), (0.118, 0.098, 0.125), bone=b)
    s.cone(p(0, 0.010, 0.11), p(0, -0.004, 0.315), 0.098, 0.070, bone=b, soft=0.05, flat=((0, 1, 0), 0.80))
    s.ball(p(0, -0.018, 0.375), (0.052, 0.046, 0.034), bone=b, soft=0.04)
    s.cone(p(0.085, 0.066, 0.035), p(0.055, 0.060, 0.21), 0.034, 0.024, bone=b, soft=0.020, both=True)
    s.cone(p(0.030, 0.052, 0.20), p(0.026, 0.044, 0.345), 0.024, 0.022, bone=b, soft=0.025, both=True)
    s.ball(p(0.090, -0.030, 0.035), (0.048, 0.066, 0.080), bone=b, soft=0.035, both=True)
    s.cone(p(0.072, -0.022, 0.11), p(0.048, -0.034, 0.33), 0.024, 0.020, bone=b, soft=0.02, both=True)
    s.ball(p(0.106, 0.034, 0.140), (0.026, 0.020, 0.030), soft=0.012, cut=True, both=True)
    s.ball(p(0.034, 0.044, 0.372), (0.010, 0.009, 0.014), soft=0.008, cut=True, both=True)
    s.ball(p(0, -0.125, 0.24), (0.105, 0.080, 0.19), soft=0.014, cut=True)
    c.add(s.skin('skull', 'hide', c, 460 if light else 3000, lambda q, n: np.stack([np.maximum(0.5 + 0.5 * n[:, 1], 0.45), q[:, 2]], -1), smooth=0, density=1.5))
    j = Sculpture(0.0068)
    b = 'jaw'
    j.cone(p(0.086, -0.062, 0.035), p(0.046, -0.082, 0.315), 0.036, 0.026, bone=b, soft=0.025, both=True)
    j.ball(p(0, -0.086, 0.335), (0.058, 0.034, 0.046), bone=b, soft=0.03)
    j.cone(p(0, -0.095, 0.06), p(0, -0.100, 0.30), 0.045, 0.030, bone=b, soft=0.035)
    c.add(j.skin('jaw', 'hide', c, 170 if light else 1200, lambda q, n: np.stack([np.maximum(0.5 + 0.5 * n[:, 1], 0.45), q[:, 2]], -1), smooth=0, density=1.4))
    lips(c, o, 0.078, 0.046, 0.33)
    orbs(c, p(0.0835, 0.034, 0.140), 0.022, (0.86, 0.10, 0.45))
    fangs(c, [p(0.074, -0.044, 0.14), p(0.064, -0.048, 0.24), p(0.036, -0.050, 0.345)], [0.022, 0.030, 0.026, 0.036, 0.030, 0.034] if not light else [0.034, 0.036], 'head', -1)
    fangs(c, [p(0.070, -0.060, 0.15), p(0.060, -0.066, 0.25), p(0.034, -0.064, 0.345)], [0.020, 0.026, 0.024, 0.070, 0.030] if not light else [0.07], 'jaw', 1)
    # Heavy horns meet in a boss of stone on the brow, sink past the cheeks and turn up in front.
    sides, steps = (5, 4) if light else (10, 16)
    c.add(tube('horn', 'horn', [p(0.012, 0.108, 0.055), p(0.110, 0.112, 0.015), p(0.215, 0.045, -0.030), p(0.250, -0.070, 0.050), p(0.225, -0.085, 0.185), p(0.215, -0.020, 0.265)],
               [0.050, 0.056, 0.052, 0.042, 0.026, 0.003], sides=sides, steps=steps, flat=1.0, hint=(0, 0, 1), bone='head', mirror=True))
    for k in range(3 if light else 7):
        q = 0.10 - 0.036 * k
        part = prism('boss', 'column', p((-1) ** k * 0.022, 0.098 if k else 0.090, q), 0.030, 0, rng.uniform(0.045, 0.085), k, rng, light, tip=0.006, bone='head')
        c.add(part)
