"""The knights: a rider in full plate on an armoured horse, with lance and shield.

Ice: layered pale steel and crystal over a long cloth with a pointed hem, on a grey horse.
Volcano: broken basalt over iron and embers, a short torn cloth, on a black horse.
Metres, y up, z ahead, +x left. The horse stands at the origin; the rider, the lance and the
shield are modelled apart from it, so that they do not shade each other, and joined by the page.
"""
import numpy as np

import ice
import ornaments
import steed
import volcano
from body import Body
from flesh import Creature, line_at, tube
from ice import blade_sheet, edged
from mesh import Part, crystal, merge, ramp, shard, sheet, slabs, solid, thin, unit
from outfit import TAU, Outfit, dome, mix, ring_of, tufts
from rig import helper_bones
from steed import BROW, FACE, head_at, lock, trunk_share

SIZE = 0.94  # the rider, against a pawn
APART = np.array([0.0, 3.0, 0.0])
STEEL, EDGE, CRYSTAL, CLOTH, LEATHER, FUR = ice.STEEL, ice.EDGE, ice.CRYSTAL, ice.CLOTH, ice.LEATHER, ice.FUR
ROCK, IRON, LAVA, DARK = volcano.ROCK, volcano.IRON, volcano.LAVA, volcano.DARK
zigzag = volcano.zigzag


def build(army, light=False, data=None):
    c = Creature()
    c.light, c.rng, c.extras = light, np.random.default_rng(5 if army == 'ice' else 17), {}
    s = steed.horse(c)
    wrap = Wrap(c, s)
    hair(c, army)
    (ice_barding if army == 'ice' else volcano_barding)(c, wrap)
    saddle(c, wrap, army)
    reins(c, army)
    rider(c, army, data)
    if light:
        for i, p in enumerate(c.parts):
            if p.name in ('breast-slabs', 'rump-slabs', 'shield-slabs', 'brow'):
                c.parts[i] = fewer(p, 0.40)
    return c


def ice_cloth():
    """Silver bands and lozenges along the pointed hem, and the army's shard on the side."""
    s = ornaments.Sheet(61, 1.30, 0.95)
    for y, w in ((0.028, 0.007), (0.120, 0.0035), (0.133, 0.0018)):
        s.line([(0, y), (1, y)], w, height=0.62, inlay=1)
    for k in range(26):
        x = (k + 0.5) / 26
        s.shape([(x, 0.046), (x + 0.013, 0.076), (x, 0.106), (x - 0.013, 0.076)], height=0.66, inlay=1)
    for x in (0.30, 0.72):
        ornaments.shard_mark(s, (x, 0.36), 0.105, height=0.64, inlay=1)
    return s


def volcano_cloth():
    """Coarse iron stitches in broken lines, and the army's ember."""
    s = ornaments.Sheet(62, 1.30, 0.85)
    for y in (0.46, 0.50):
        for k in range(44):
            s.line([(k / 44, y), ((k + 0.5) / 44, y + 0.014 * (k % 2))], 0.0035, height=0.6, inlay=0.9)
    for x in (0.30, 0.72):
        ornaments.ember_mark(s, (x, 0.35), 0.10, height=0.60, inlay=1)
    return s


ornaments.ICE['ice-caparison'] = ice_cloth
ornaments.VOLCANO['volcano-caparison'] = volcano_cloth


# ---------- Laying things on the horse ----------

class Wrap:
    """Finds the surface of the horse from points inside it."""

    def __init__(self, c, s):
        self.c, self.s = c, s

    def out(self, start, way, lift=0.0, far=0.9):
        """Walk in from outside until the skin is `lift` away."""
        start, way = np.broadcast_arrays(np.asarray(start, float), unit(way))
        t = np.full(start.shape[:-1], far)
        lift = np.broadcast_to(np.asarray(lift, float), t.shape)
        for _ in range(26):
            t = t - np.clip(self.s.distance(start + way * t[..., None]) - lift, -0.03, 0.25) * 0.92
        return start + way * t[..., None]

    def side(self, zs, angle, lift, y=1.12):
        """Round the barrel: angle 0 is up, 90 degrees is out to the left."""
        way = np.stack([np.sin(angle), np.cos(angle), np.zeros_like(angle)], -1)
        start = np.stack([np.zeros_like(zs), np.full_like(zs, y), zs], -1)
        return self.out(start, way, lift)

    def neck(self, k, angle, lift):
        p = line_at(steed.CREST, k)
        ahead = unit(line_at(steed.CREST, np.minimum(k + 0.03, 1.0)) - line_at(steed.CREST, np.maximum(k - 0.03, 0.0)))
        up = np.stack([ahead[..., 0] * 0, ahead[..., 2], -ahead[..., 1]], -1)
        up = np.where(up[..., 1:2] < 0, -up, up)
        way = np.cos(angle)[..., None] * up + np.sin(angle)[..., None] * np.array([1.0, 0, 0])
        return self.out(p, way, lift, far=0.6)

    def face(self, along, angle, lift):
        p = steed.POLL + FACE * along[..., None] - BROW * 0.040
        way = np.cos(angle)[..., None] * BROW + np.sin(angle)[..., None] * np.array([1.0, 0, 0])
        return self.out(p, way, lift, far=0.35)


def plate(c, name, material, place, columns, rows, *, rim=0.006, trim=None, width=0.008, height=0.004, cut=None, only=None, **options):
    """A plate with a thick edge; the light version keeps only its face."""
    if c.light:
        columns, rows = max(2, round(columns * 0.42)), max(1, round(rows * 0.45))
    part = sheet(name, material, place, columns, rows, **options)
    middle = part.verts.mean(axis=0)
    inside = np.array([0, middle[1] - 0.12, middle[2]]) if 'inside' not in c.extras else c.extras['inside']
    if (part.vertex_normals() * (part.verts - inside)).sum() < 0:
        part.faces = [f[::-1] for f in part.faces]
    if cut:
        part.clip(cut)
    c.add(part)
    if not c.light:
        c.add(part.rim(rim))
        if trim:
            c.add(part.trim(width, height, trim, only=only))
    return part


# ---------- Cloth of the horse ----------

def drape(c, wrap, name, material, posts, start, faces, hem, bones, *, lift=0.016, columns=26, rows=12, flare=0.075, waves=5.0, cut=None, ornament=None, trim=None):
    """Half of a caparison: over the back, down the side and round the end.

    posts: from where and to where the post inside the body moves; faces: how far it turns.
    hem(u) is the height of the lower edge.
    """
    a, b = np.array([0, 1.14, posts[0]]), np.array([0, 1.14, posts[1]])
    if c.light:
        columns, rows = 8, 5
    heights = np.linspace(1.14, 0.90, 7)

    def place(u, v):
        run = np.clip(u / 0.55, 0, 1)[..., None]
        post = a + (b - a) * run
        turn = np.clip((u - 0.42) / 0.58, 0, 1) * faces * np.pi / 2
        level = np.cos(turn)[..., None] * np.array([1.0, 0, 0]) + np.sin(turn)[..., None] * unit(b - a)
        k = np.clip(v / 0.42, 0, 1)
        t = mix(start(u), np.pi / 2, k)
        way = np.cos(t)[..., None] * np.array([0, 1.0, 0]) + np.sin(t)[..., None] * level
        on = wrap.out(post, way, lift + 0.004 * np.sin(u * 31 + v * 9) * k)
        # Below the widest place it hangs straight and free of the legs.
        reach = 0
        for y in heights:
            q = wrap.out(post * [1, 0, 1] + [0, y, 0], level, lift + 0.012)
            reach = np.maximum(reach, ((q - post) * level).sum(-1))
        d = np.clip((v - 0.42) / 0.58, 0, 1)
        fold = np.sin(u * TAU * waves + 0.6) + 0.4 * np.sin(u * TAU * waves * 2.1 + 1.7)
        far = mix(((on - post) * level).sum(-1), reach, ramp(d, 0.0, 0.40)) + flare * d ** 1.15 + 0.024 * fold * d ** 0.8
        hang = post * [1, 0, 1] + level * far[..., None]
        hang[..., 1] = 1.14 - d * (1.14 - hem(u))
        return np.where((v <= 0.42)[..., None], on, hang)

    top, low = bones

    def share(p):
        base = trunk_share(p)
        k = ramp(p[:, 1], 1.10, 0.92)
        j = ramp(p[:, 1], 0.90, 0.68)
        left = ramp(p[:, 0], -0.11, 0.11)
        out = {n: w * (1 - k) for n, w in base.items()}
        for s, w in (('_l', left), ('_r', 1 - left)):
            out[top + s] = k * (1 - j) * w
            out[low + s] = k * j * w
        return out

    part = sheet(name, material, place, columns, np.concatenate([np.linspace(0, 0.42, rows // 2 + 1), np.linspace(0.42, 1, rows - rows // 2 + 1)[1:]]), bone=share, mirror=True, crease=180, ornament=ornament, density=0.75)
    if (part.vertex_normals()[:, 0] * part.verts[:, 0]).sum() < 0:
        part.faces = [f[::-1] for f in part.faces]
    if cut:
        part.clip(cut)
    c.add(part)
    if trim and not c.light:
        for band in part.trim(0.013, 0.005, trim, only=lambda q: q[1] < 0.86):
            band.bone = share
            c.add(band)
    return part


def cloth_bones(c):
    c.pair('drape_f', 'trunk', (0.16, 1.12, 0.24), (0.17, 0.84, 0.25))
    c.pair('hem_f', 'drape_f_l', (0.17, 0.84, 0.25), (0.18, 0.55, 0.26))
    c.pair('drape_h', 'rump', (0.16, 1.12, -0.58), (0.18, 0.84, -0.62))
    c.pair('hem_h', 'drape_h_l', (0.18, 0.84, -0.62), (0.18, 0.55, -0.64))


# ---------- Hair ----------

def hair(c, army):
    rng, light = c.rng, c.light
    steed.tail(c, 9 if light else 46, 0.050 if army == 'ice' else 0.036)
    parts = []
    if army == 'ice':  # a long white mane that falls to both sides
        count = 10 if light else 52
        for i in range(count):
            k = 0.16 + 0.80 * (i + 0.5) / count
            p, out, way = (x[0] for x in steed.crest_at(np.array([k])))
            s = 1 if i % 2 else -1
            size = rng.uniform(0.17, 0.27)
            side = np.array([s, 0, 0.0])
            points = [p - out * 0.012, p + out * 0.018 + side * 0.035, p + side * 0.075 - out * size * 0.40 + way * -0.02, p + side * 0.092 - out * size * 0.55 + [0, -size * 0.55, -0.03] + rng.normal(0, 0.012, 3)]
            parts.append(lock('mane', points, (0.050 if light else 0.020) * rng.uniform(0.8, 1.2), way, 3 if light else 5))
    else:  # stiff and upright, like a flame that leans back
        count = 14 if light else 64
        for i in range(count):
            k = 0.10 + 0.88 * (i + 0.5) / count
            p, out, way = (x[0] for x in steed.crest_at(np.array([k])))
            size = (0.10 + 0.075 * np.sin(k * np.pi)) * rng.uniform(0.75, 1.25)
            lean = np.array([rng.normal(0, 0.16), 0, 0])
            points = [p - out * 0.015, p + unit(out + lean) * size * 0.55, p + unit(out * 0.75 - way * 0.65 + lean * 1.4) * size * 1.15]
            parts.append(lock('mane', points, (0.034 if light else 0.017) * rng.uniform(0.8, 1.2), unit(way + [0.5 * (i % 2 * 2 - 1), 0, 0]), 2 if light else 4))
    c.add(merge('mane', 'hair', parts, bone=c.necked))
    # The forelock.
    parts = []
    for i in range(3 if light else 9):
        x = (i / (2 if light else 8) - 0.5) * 0.06
        parts.append(lock('forelock', [head_at(-0.02, 0.055, x), head_at(0.05, 0.085, x * 1.4), head_at(0.17 + rng.uniform(-0.03, 0.03), 0.072, x * 1.7)], 0.020 if light else 0.011, (1, 0, 0), 3))
    c.add(merge('forelock', 'hair', parts, bone='skull'))


# ---------- Ice barding ----------

def lame_bone(k):
    """A stiff ring of the neck armour rides on the bone under its middle."""
    t = np.clip(k * 4 - 0.5, 0, 3)
    low = int(np.floor(t))
    f = t - low
    return lambda p: {f'neck_{low}': np.full(len(p), 1 - f), f'neck_{min(low + 1, 3)}' if low < 3 else 'skull': np.full(len(p), f)} if low < 3 else {'neck_3': np.ones(len(p))}


def ice_barding(c, wrap):
    light, rng = c.light, np.random.default_rng(8)
    cloth_bones(c)
    # Long blue cloth whose hem runs down into points like icicles.
    point = lambda u, n: np.abs(((u * n) % 1) - 0.5) * 2
    drape(c, wrap, 'caparison', CLOTH, (0.235, 0.255), lambda u: mix(np.radians(16), np.radians(66), ramp(u, 0.35, 1.0)), 1.0,
          lambda u: 0.60 - 0.13 * point(u, 4), ('drape_f', 'hem_f'), ornament='ice-caparison', trim=FUR, waves=4)
    drape(c, wrap, 'caparison', CLOTH, (-0.30, -0.56), lambda u: mix(np.radians(2), np.radians(30), ramp(u, 0.55, 1.0)), 0.93,
          lambda u: 0.62 - 0.13 * point(u, 5), ('drape_h', 'hem_h'), ornament='ice-caparison', trim=FUR, waves=5)

    # Breastplate: three layers that climb to a point at the middle.
    def breast(layer):
        low, high = 0.955 + 0.075 * layer, 1.115 + 0.082 * layer
        def place(u, v):
            turn = mix(np.radians(4), np.radians(90), u)
            level = np.stack([np.cos(turn), 0 * turn, np.sin(turn)], -1)
            y = mix(low - 0.045 * ramp(u, 0.65, 1.0), high, v)
            start = np.stack([0 * u, y, np.full_like(u, 0.18)], -1)
            return wrap.out(start, level, 0.040 + 0.010 * (2 - layer) + 0.012 * (1 - v) + 0.020 * ramp(u, 0.86, 1.0) * (1 - 0.5 * v))
        return place
    for k in range(3):
        plate(c, 'peytral', STEEL, breast(k), 18, 4, bone='trunk', mirror=True, trim=EDGE, ornament='ice-pauldron', only=lambda q: q[0] > 0.004,
              cut=lambda p, k=k: 1.0 - p.param[:, 1] - 0.30 * (1 - ramp(p.param[:, 0], 0.55, 1.0)) * np.abs(np.sin(p.param[:, 0] * 9)) + 0.001)
    c.add(solid('gem', CRYSTAL, [np.array([x, 1.055 + y, 0.532 + z]) for x, y, z in ((0, 0.085, 0), (0, -0.11, 0.0), (0.040, 0.01, -0.006), (-0.040, 0.01, -0.006), (0, 0.02, 0.034), (0, -0.03, 0.030), (0, 0, -0.04))], bone='trunk'))

    # Rump: broad petals of steel from the tail forwards.
    for k, (z0, z1) in enumerate(((-0.44, -0.30), (-0.58, -0.40), (-0.755, -0.53))):
        def place(u, v, z0=z0, z1=z1, k=k):
            return wrap.side(mix(z1, z0, v), mix(np.radians(-88), np.radians(88), u), 0.030 + 0.008 * k + 0.010 * v)
        def petals(p, k=k):
            a = np.abs(p.param[:, 0] - 0.5) * 2
            return 1.0 - p.param[:, 1] - 0.42 * np.abs(np.sin(a * np.pi * (1.5 + 0.5 * k))) + 0.02
        plate(c, 'crupper', STEEL, place, 30, 5, bone='rump', trim=EDGE, ornament='ice-petal', cut=petals)
    for k, z in enumerate(np.linspace(-0.36, -0.70, 3 if light else 6)):
        q = wrap.side(np.array([z]), np.array([0.0]), 0.03)[0]
        size = 0.13 - 0.012 * k
        c.add(crystal('spine', CRYSTAL, q, (0, 0.72, -0.70), size, size * 0.16, depth=size * 0.30, side=(1, 0, 0), rng=rng, bone='rump', sides=4 if light else 6))

    # Neck: overlapping rings, open below, so the mane falls out between them.
    rings = 4 if light else 8
    for i in range(rings):
        k0 = 0.10 + 0.82 * i / rings
        k1 = k0 + 0.82 / rings * 1.35
        half = np.radians(mix(100, 118, i / rings))
        def place(u, v, k0=k0, k1=k1, half=half, i=i):
            a = mix(-half, half, u)
            return wrap.neck(np.clip(mix(k1, k0, v) - 0.05 * np.abs(np.sin(a)), 0, 1), a, 0.014 + 0.014 * v)
        c.extras['inside'] = line_at(steed.CREST, (k0 + k1) / 2)
        plate(c, 'crinet', STEEL, place, 14, 2, bone=lame_bone((k0 + k1) / 2), rim=0.008)
        q, out, way = (x[0] for x in steed.crest_at(np.array([(k0 + k1) / 2 - 0.02])))
        size = 0.085 + 0.055 * np.sin((i + 1) / rings * np.pi)
        c.add(crystal('spine', CRYSTAL, q + out * 0.012, unit(out - way * 0.75), size, size * 0.15, depth=size * 0.30, side=(1, 0, 0), rng=rng, bone=lame_bone((k0 + k1) / 2), sides=4 if light else 6))

    # Face: a long mask with a raised line, round eye holes and a low fan of crystals between the ears.
    c.extras['inside'] = head_at(0.25, -0.10)
    def mask(u, v):
        a = mix(np.radians(-92), np.radians(92), u)
        along = mix(0.0, 0.435, v)
        return wrap.face(along, a, 0.009 + 0.012 * np.exp(-np.abs(a) / 0.13) * ramp(v, 0.02, 0.2) + 0.010 * ramp(v, 0.92, 1.0))
    def holes(p):
        a, along = np.abs(mix(-92, 92, p.param[:, 0])), p.param[:, 1] * 0.435
        eye = np.hypot((a - 72) / 30, (along - 0.162) / 0.046) - 1
        edge = (78 - 34 * ramp(along, 0.22, 0.435) + 10 * ramp(along, 0.10, 0.0) - a) / 40
        tip = (0.435 - 0.05 * a / 40 - along) * 8
        return np.minimum(np.minimum(eye, edge), tip)
    plate(c, 'chanfron', STEEL, mask, 26, 18, bone='skull', trim=EDGE, width=0.006, height=0.003, cut=holes, ornament='ice-leaf', density=1.2)
    for i, (x, size, turn) in enumerate(((0, 0.175, 0), (0.020, 0.145, 0.30), (-0.020, 0.145, -0.30), (0.035, 0.100, 0.62), (-0.035, 0.100, -0.62))):
        c.add(crystal('fan', CRYSTAL, head_at(0.035, 0.050, x), unit([np.sin(turn), 0.95, 0.25]), size, 0.016, depth=0.009, side=(0, 0, 1), rng=rng, bone='skull', sides=4 if light else 6))
    c.add(solid('gem', CRYSTAL, [head_at(0.13 + a, 0.062 + z, x) for a, x, z in ((-0.045, 0, 0), (0.055, 0, 0), (0, 0.017, 0), (0, -0.017, 0), (0, 0, 0.018), (0, 0, -0.02))], bone='skull'))
    del c.extras['inside']


# ---------- Volcano barding ----------

def volcano_barding(c, wrap):
    light, rng = c.light, np.random.default_rng(15)
    cloth_bones(c)
    def ragged(teeth, seed, depth):
        def cut(p):
            u, v = p.param[:, 0], p.param[:, 1]
            edge = 1 - depth * zigzag(u, seed, teeth) - 0.08 * zigzag(u, seed + 3, teeth * 2)
            slit = np.minimum(np.abs(u - 0.34 + 0.02 * np.sin(v * 9)), np.abs(u - 0.78)) - 0.024 * ramp(v, 0.55, 1.0)
            return np.minimum(edge - v, slit + (v < 0.55))
        return None if light else cut
    drape(c, wrap, 'caparison', CLOTH, (0.225, 0.25), lambda u: mix(np.radians(22), np.radians(70), ramp(u, 0.35, 1.0)), 1.0,
          lambda u: 0.70 + 0 * u if not light else 0.76 - 0.10 * (np.round(u * 8) % 2), ('drape_f', 'hem_f'), cut=ragged(5, 61, 0.24), waves=3, flare=0.05, ornament='volcano-caparison')
    drape(c, wrap, 'caparison', CLOTH, (-0.31, -0.56), lambda u: mix(np.radians(2), np.radians(32), ramp(u, 0.55, 1.0)), 0.93,
          lambda u: 0.52 + 0 * u if not light else 0.60 - 0.12 * (np.round(u * 8) % 2), ('drape_h', 'hem_h'), cut=ragged(6, 72, 0.30), waves=4, flare=0.06, ornament='volcano-caparison')

    # Breast: one heavy curved ram of iron with stone riding on it.
    def breast(u, v, lift=0.044):
        turn = mix(np.radians(2), np.radians(178), u)
        level = np.stack([np.cos(turn), 0 * turn, np.sin(turn)], -1)
        y = mix(0.90, 1.205, v) + 0.045 * np.abs(np.cos(turn)) ** 2
        start = np.stack([0 * u, y, np.full_like(u, 0.18)], -1)
        return wrap.out(start, level, lift + 0.030 * ramp(np.sin(turn), 0.75, 1.0) * np.sin(np.clip(v, 0, 1) * np.pi) ** 0.5 + 0.016 * ramp(v, 0.25, 0))
    plate(c, 'peytral', IRON, breast, 34, 6, bone='trunk', rim=0.010, ornament='volcano-plate',
          cut=lambda p: np.minimum(p.param[:, 1] - 0.20 * zigzag(p.param[:, 0], 19, 7), 1 - 0.16 * zigzag(p.param[:, 0], 23, 8) - p.param[:, 1]))
    for u0, span, n, seed in ((0.04, 0.38, 13, 3), (0.58, 0.38, 13, 4)):
        spot = lambda u, v, u0=u0, span=span: breast(1 - (u0 + span * u), 0.16 + 0.72 * v, 0.048)
        if not light:
            c.add(sheet('breast-glow', LAVA, lambda u, v, spot=spot: spot(mix(0.06, 0.94, u), mix(0.10, 0.90, v)), 9, 3, bone='trunk'))
        c.add(slabs('breast-slabs', ROCK, spot, (0.34, 0.22), 3 if light else n, 0.020, np.random.default_rng(seed), gap=0.007, keep=None, bone='trunk'))
    for x, y, size, lean in ((0, 1.10, 0.150, 0), (0.062, 1.065, 0.105, 0.4), (-0.062, 1.065, 0.105, -0.4), (0, 1.00, 0.095, 0)):
        turn = np.pi / 2 - x * 3
        q = wrap.out(np.array([x * 0.6, y, 0.18]), np.array([np.cos(turn), 0, np.sin(turn)]), 0.05)
        c.add(shard('ram', ROCK, q, (lean, 0.32, 1), size, 0.034, 0.030, rng=rng, bone='trunk'))

    # Rump: iron ribs hold slabs of basalt that lie like a tortoise shell.
    def back(u, v, lift=0.028):
        return wrap.side(mix(-0.30, -0.745, v), mix(np.radians(-80), np.radians(80), u), lift + 0.018 * np.cos((u - 0.5) * np.pi))
    plate(c, 'crupper', IRON, back, 26, 9, bone='rump', rim=0.009, ornament='volcano-plate',
          cut=lambda p: np.minimum(np.minimum(p.param[:, 0] - 0.13 * zigzag(p.param[:, 1], 5, 5), 1 - 0.13 * zigzag(p.param[:, 1], 6, 5) - p.param[:, 0]), 1 - 0.14 * zigzag(p.param[:, 0], 7, 6) - p.param[:, 1]))
    if not light:
        c.add(sheet('rump-glow', LAVA, lambda u, v: back(mix(0.24, 0.76, u), mix(0.08, 0.80, v), 0.032), 12, 6, flip=True, bone='rump'))
    c.add(slabs('rump-slabs', ROCK, lambda u, v: back(mix(0.20, 0.80, u), mix(0.04, 0.85, v), 0.034), (0.48, 0.36), 6 if light else 26, 0.026, np.random.default_rng(6), gap=0.008, bone='rump'))
    for z, size, x in ((-0.36, 0.13, 0.03), (-0.47, 0.17, -0.035), (-0.58, 0.14, 0.03), (-0.68, 0.10, -0.02)):
        q = wrap.side(np.array([z]), np.array([x * 4]), 0.045)[0]
        c.add(shard('rump-shard', ROCK, q, (x * 6, 0.80, -0.62), size, 0.036, 0.030, rng=rng, bone='rump'))

    # Neck: separate iron scales on both sides; the mane burns free between them.
    rings = 3 if light else 5
    for i in range(rings):
        k0 = 0.12 + 0.80 * i / rings
        k1 = k0 + 0.80 / rings * 1.30
        c.extras['inside'] = line_at(steed.CREST, (k0 + k1) / 2)
        for s in (1, -1):
            def place(u, v, k0=k0, k1=k1, s=s):
                a = s * np.radians(mix(26, 118, u))
                return wrap.neck(np.clip(mix(k1, k0, v) - 0.05 * np.sin(np.abs(a)), 0, 1), a, 0.016 + 0.018 * v)
            plate(c, 'crinet', IRON, place, 8, 3, bone=lame_bone((k0 + k1) / 2), rim=0.008, ornament='volcano-plate',
                  cut=lambda p, i=i, s=s: 1 - 0.34 * zigzag(p.param[:, 0], 80 + i * 2 + (s > 0), 3) - p.param[:, 1])

    # Face: a cleft iron mask, two broken columns as a brow and nostrils that glow.
    c.extras['inside'] = head_at(0.25, -0.10)
    def mask(u, v):
        a = mix(np.radians(-88), np.radians(88), u)
        along = mix(0.0, 0.40, v)
        return wrap.face(along, a, 0.010 + 0.010 * ramp(np.abs(a), 0.10, 0.28) * ramp(np.abs(a), 0.9, 0.5) + 0.012 * ramp(v, 0.25, 0.10))
    def holes(p):
        a, along = np.abs(mix(-88, 88, p.param[:, 0])), p.param[:, 1] * 0.40
        eye = np.maximum(np.hypot((a - 78) / 32, (along - 0.166) / 0.050) - 1, (0.135 - along) * 9 - (a - 60) / 60)
        side = (70 - 26 * ramp(along, 0.22, 0.40) - 9 * zigzag(p.param[:, 1], 9 + 0, 7) - a) / 40
        cleft = (a - 2.0 - 5 * ramp(along, 0.24, 0.40)) / 20
        tip = (0.40 - 0.045 * zigzag(p.param[:, 0], 12, 5) - along) * 8
        return np.minimum(np.minimum(np.minimum(eye, side), tip), np.maximum(cleft, (0.10 - along) * 9))
    plate(c, 'chanfron', IRON, mask, 26, 18, bone='skull', rim=0.008, cut=holes, ornament='volcano-plate', density=1.2)
    if not light:
        c.add(sheet('face-glow', LAVA, lambda u, v: wrap.face(mix(0.10, 0.36, v), np.radians(mix(-9, 9, u)), 0.005), 2, 5, flip=True, bone='skull', density=1.2))
    for s in (1, -1):
        for along, out, x, size, wide, way in ((0.085, 0.052, 0.040, 0.10, 0.026, (0.75, 0.55, 0.30)), (0.045, 0.045, 0.030, 0.125, 0.026, (0.42, 0.90, 0.05)), (0.120, 0.045, 0.050, 0.060, 0.022, (0.95, 0.15, 0.45))):
            c.add(shard('brow', ROCK, head_at(along, out, x * s), (way[0] * s, way[1], way[2]), size, wide, wide * 0.85, rng=rng, bone='skull'))
    del c.extras['inside']


# ---------- Saddle, stirrups and reins ----------

SEAT = np.array([0, 1.475, -0.075])


def saddle(c, wrap, army):
    light = c.light
    metal, edge = (STEEL, EDGE) if army == 'ice' else (IRON, IRON)
    def flap(u, v):  # the leather and the cloth under it
        return wrap.side(mix(0.175, -0.285, u) + 0.0 * v, np.radians(mix(-104, 104, v)), 0.022)
    c.extras['inside'] = np.array([0, 1.12, -0.05])
    plate(c, 'saddle-cloth', DARK if army == 'volcano' else CLOTH, flap, 6, 20, rim=0.006, bone='trunk', crease=180)
    def pad(u, v):
        a = np.radians(mix(-68, 68, v))
        z = mix(0.125, -0.265, u)
        return wrap.side(z, a, 0.040 + 0.016 * np.cos(a) + 0.030 * ramp(np.abs(u - 0.5), 0.25, 0.5) * np.cos(a))
    plate(c, 'saddle', LEATHER, pad, 9, 12, rim=0.012, bone='trunk', crease=180)
    # High plates in front and behind hold the rider in the shock.
    def bow(z, tall, wide, lean, cut):
        def place(u, v):
            a = np.radians(mix(-wide, wide, u))
            foot = wrap.side(np.full_like(a, z), a, 0.045)
            up = np.stack([np.sin(a) * 0.55, 0.35 + 0.65 * np.cos(a), np.full_like(a, lean)], -1)
            return foot + up * (tall * (0.45 + 0.55 * np.cos(a * 90 / wide)) * v)[..., None]
        c.extras['inside'] = np.array([0, 1.5, -0.07])
        plate(c, 'bow', metal, place, 16, 4, rim=0.012, trim=edge if army == 'ice' else None, bone='trunk', cut=cut, ornament='ice-petal' if army == 'ice' else 'volcano-plate')
        back = c.parts[-1 if light else -3]
        return back
    ragged = (lambda p: 1 - 0.22 * zigzag(p.param[:, 0], 44, 5) - p.param[:, 1]) if army == 'volcano' else (lambda p: 1.0 - p.param[:, 1] - 0.24 * np.abs(np.sin(p.param[:, 0] * np.pi * 3)) + 0.001)
    bow(0.130, 0.190, 74, 0.30, ragged)
    bow(-0.275, 0.200, 70, -0.32, ragged)
    del c.extras['inside']

    # Stirrups hang apart from the rider and are turned to the foot by the page.
    top, tread = np.array([0.300, 1.300, 0.02]), np.array([0.300, 0.720, 0.02])
    c.pair('stirrup', 'trunk', top, tread)
    c.add(sheet('strap', LEATHER, lambda u, v: np.stack([0.300 + 0 * u, mix(1.30, 0.845, v), 0.02 + (u - 0.5) * 0.030], -1), 1, 2 if light else 5, bone='stirrup_l', mirror=True))
    n = 6 if light else 14
    ring = np.radians(np.linspace(-128, 128, n + 1))
    arch = [(0.300 + 0.062 * np.sin(a), 0.782 + 0.066 * np.cos(a), 0.02) for a in ring]
    c.add(tube('stirrup', metal, arch, [0.0075, 0.0065, 0.0075], sides=4 if light else 6, steps=n, bone='stirrup_l', mirror=True))
    c.add(solid('stirrup', metal, [(0.300 + x, 0.726 + y, 0.02 + z) for x in (-0.054, 0.054) for y in (-0.005, 0.005) for z in (-0.035, 0.035)], bone='stirrup_l', mirror=True))


REIN = 6


def reins(c, army):
    """Straps from the bit to the hand: small stiff pieces that the page strings together."""
    a, b = head_at(0.43, -0.075, 0.055), np.array([0.055, 1.62, 0.30])
    for i in range(REIN):
        at, to = a + (b - a) * i / REIN, a + (b - a) * (i + 1) / REIN
        c.pair(f'rein_{i}', 'trunk', at, to)
    line = unit(b - a)
    size = np.linalg.norm(b - a)

    def share(p):
        t = np.clip((p * [np.sign(1), 1, 1] - a) @ line / size, 0, 1) * REIN
        out = {}
        for i in range(REIN):
            # At a joint both neighbours agree, because each piece starts where the last one ends.
            out[f'rein_{i}_l'] = np.where((t >= i) & (t < i + 1) | ((i == REIN - 1) & (t >= REIN - 1e-9)), 1.0, 0.0)
        return out
    down = unit(np.cross(line, [1, 0, 0]))
    c.add(sheet('rein', LEATHER, lambda u, v: a + (b - a) * v[..., None] + down * ((u - 0.5) * 0.020)[..., None], 1, REIN * (1 if c.light else 2), bone=share, mirror=True, crease=180))
    metal = EDGE if army == 'ice' else IRON
    c.add(tube('bit', metal, [a + [0.004, 0.034 * np.cos(t), 0.034 * np.sin(t)] for t in np.linspace(0, TAU, 9)], [0.0055, 0.0055], sides=3 if c.light else 5, steps=6 if c.light else 14, bone='skull', mirror=True))


# ---------- The rider ----------

KEEP = {  # what the light version keeps, and how much of it
    'sleeves': 0.10, 'trousers': 0.08, 'breastplate': 0.16, 'petal-0': 0.18, 'pauldron-0': 0.35, 'pauldron-1': 0.4, 'bracer': 0.30, 'greave': 0.22, 'knee': 0.30, 'cuisse': 0.4,
    'boot': 0.14, 'mail-skirt': 0.22, 'tasset-0': 0.4, 'chest-slabs': 0.15, 'ribs': 0.10, 'lame': 0.14, 'skirt': 0.18, 'shoulder-slabs': 0.15, 'shoulder-shard': 0.55, 'shoulder-iron': 0.3, 'tasset': 0.3,
    'fur-base': 0.35, 'fin': 0.6,
}


def rider(c, army, data):
    body = Body(data)
    helper_bones(body)
    o = Outfit(body, 7 if army == 'ice' else 23)
    kit = ice if army == 'ice' else volcano
    o.undersuit(CLOTH if army == 'ice' else DARK, LEATHER)
    for part in ('chest', 'waist', 'shoulders', 'arms', 'legs'):
        getattr(kit, part)(o)
    if army == 'ice':
        ice.collar(o)
        ice_helm(o, c.light)
    else:
        volcano_helm(o, c.light)
    o.parts = [p for p in o.parts if p.name not in ('tabard', 'buckle', 'ember')]
    if not c.light:
        # Small borders cost much and are never seen at this distance.
        spare = {f'{n}-trim' for n in ('pauldron-1', 'pauldron-2', 'lame', 'belt', 'bracer', 'elbow', 'handplate', 'petal-0', 'petal-1', 'knee', 'cuisse')}
        o.parts = [p for p in o.parts if p.name not in spare]
        for i, p in enumerate(o.parts):
            if p.name == 'gloves':
                o.parts[i] = thin(p, 0.5)
            elif p.name == 'fur':  # two faces make one lock
                p.faces = [f for k, f in enumerate(p.faces) if (k // 2) % 5 < 3]
    grips = {s: o.grip(s) for s in 'lr'}
    # The lance is held like the pawn's sword; the shield stands on its own beside the rider.
    origin, across, ahead, palm = grips['r']
    body.add_bone('lance', 'hand_r', origin, origin + across * 2.0)
    lance = (ice_lance if army == 'ice' else volcano_lance)(c.light)
    turn = np.stack([ahead, across, np.cross(ahead, across)], axis=1)
    for p in lance:
        p.verts = origin + p.verts @ turn.T
        p.bone = 'lance'
    o.add(lance)
    stand = np.array([1.70, 1.15, 0.0])
    body.add_bone('shield', 'lowerarm_l', stand, stand + [0, 0, 0.3])
    shield = (ice_shield if army == 'ice' else volcano_shield)(c.light)
    for p in shield:
        p.verts = p.verts + stand
        p.bone = 'shield'
    o.add(shield)
    if c.light:
        lighten(o, grips, kit, lance + shield)
    o.fill_weights()

    # Give everything to the horse's creature, a little smaller and out of its way.
    fingers = [] if not c.light else [b for b in body.bones if any(b.startswith(f) for f in ('index', 'middle', 'ring', 'pinky', 'thumb'))]
    for b in body.bones:
        if b == 'root' or b in fingers:
            continue
        parent = body.parents[b]
        c.bone(b, 'trunk' if parent == 'root' else parent, body.heads[b] * SIZE + APART, body.tails[b] * SIZE + APART)
    names = {b: c.bones.index(b if b not in ('root', *fingers) else ('trunk' if b == 'root' else 'hand' + b[-2:])) for b in body.bones}
    for p in o.parts:
        table = np.zeros((len(p.verts), len(c.bones)))
        for k, b in enumerate(body.bones):
            table[:, names[b]] += p.weights[:, k]
        p.weights = table
        p.verts = p.verts * SIZE + APART
        c.add(p)


def fewer(p, ratio, o=None):
    """The same part with a share of its triangles; it keeps its bone."""
    p.weights = None
    q = thin(p, ratio)
    q.bone, q.param, q.ornament, q.unwrap = p.bone, q.uv.copy(), None, p.unwrap
    if q.weights is None and q.bone is None:
        q.weights = o.near(q.verts)
    return q


def lighten(o, grips, kit, own):
    keep = []
    for p in o.parts:
        if any(p is q for q in own) or p.name.startswith('helm'):
            keep.append(p)
        elif p.name in KEEP:
            k = KEEP[p.name]
            if k < 1 and p.triangles > 40:
                p = fewer(p, k, o)
            keep.append(p)
    h = o.body.heads
    for s in 'lr':  # closed fists
        origin, across, ahead, palm = grips[s]
        width = 0.052
        keep.append(solid('fist', kit.STEEL if kit is ice else IRON, [origin + across * a * width + ahead * b + palm * d for a in (-1, 1) for b, d in ((-0.045, -0.040), (0.030, -0.045), (0.045, 0.0), (0.022, 0.030), (-0.020, 0.030))]
                          + [h['hand_' + s] + across * a * 0.028 - palm * 0.02 for a in (-1, 1)], bone='hand_' + s))
    o.parts = keep


def skull_shape(head, radii, extra=0.0):
    """A helmet as a shape of its own round the middle of the head."""
    rx, ry, rz = radii

    def point(angle, lift, out=0.0):
        way = head.ray(angle, lift)
        r = 1 / np.sqrt((way[..., 0] / rx) ** 2 + (way[..., 1] / ry) ** 2 + (way[..., 2] / rz) ** 2)
        return np.asarray(head.middle) + way * (r + out)[..., None]
    return point


def ice_helm(o, light):
    """A tall smooth skull, a visor drawn out like the bow of a ship, and a fan of ice from side to side."""
    at = skull_shape(o.head, (0.128, 0.172, 0.148))
    deg = np.degrees
    cols = lambda n: max(6, round(n * 0.42)) if light else n
    add = (lambda part, **k: o.add(part)) if light else (lambda part, **k: edged(o, part, **k))

    def shell(u, v):
        a, b = mix(-np.pi, np.pi, u), mix(np.radians(-52), np.pi / 2, v)
        ridge = 0.012 * np.exp(-(deg(np.abs(a)) / 6) ** 2) * ramp(deg(b), 25, 50) + 0.014 * np.exp(-((180 - deg(np.abs(a))) / 7) ** 2)
        tail = 0.040 * ramp(np.abs(deg(a)), 80, 160) * ramp(deg(b), -5, -50)
        return at(a, b, ridge + tail)
    helm = sheet('helm', STEEL, shell, cols(34), cols(15), bone='head', density=1.5, ornament='ice-helm')
    helm.clip(lambda p: np.maximum(np.abs(mix(-180, 180, p.param[:, 0])) - 62, mix(-52, 90, p.param[:, 1]) - 16) / 60)
    add(helm, rim=0.008, width=0.007, height=0.0035)

    def visor(u, v):
        a, b = np.radians(mix(-84, 84, u)), np.radians(mix(-56, 24, v))
        d = np.abs(deg(a))
        beak = 0.092 * np.exp(-d / 21) * np.exp(-((deg(b) + 13) / 25) ** 2)
        return at(a, b, 0.010 + beak + 0.006 * ramp(deg(b), 10, 24))
    def sight(p):
        a, b = np.abs(mix(-84, 84, p.param[:, 0])), mix(-56, 24, p.param[:, 1])
        slot = np.maximum(np.abs(b - (3.5 + 0.05 * a)) - 2.6, 5 - a) / 60
        slot = np.where(a > 58, 1, slot)
        top = (24 - 5 * np.abs(np.sin(a / 84 * np.pi * 1.5)) - b) / 60
        low = (b + 56 - 0.20 * a) / 60
        return np.minimum(np.minimum(slot, top), low)
    face = sheet('helm-visor', STEEL, visor, 14 if light else 34, 7 if light else 26, bone='head', density=1.7, crease=32)
    if not light:
        face.clip(sight)
    add(face, rim=0.007, width=0.005, height=0.0025)
    # Darkness behind the slit, with a cold light in it.
    o.add(sheet('helm-dark', 'leather', lambda u, v: at(np.radians(mix(-62, 62, u)), np.radians(mix(-20, 22, v)), -0.006), 6 if light else 10, 3, bone='head'))
    for s in (-1, 1):
        q = at(np.radians(np.array(20.0 * s)), np.radians(np.array(4.0)), 0.012 if light else -0.001)
        o.add(solid('helm-eye', CRYSTAL, [q + np.array(d) for d in ((0.014, 0.004, 0), (-0.014, 0.004, 0), (0.010, -0.004, 0.002), (-0.010, -0.004, 0.002), (0, 0, 0.007), (0, 0, -0.006))], bone='head'))
    # A plume of frozen water: it leaves the crown together and streams away behind.
    rng = np.random.default_rng(21)
    for k, (tilt, size, x) in enumerate(((22, 0.120, 0.0), (40, 0.190, 0.010), (56, 0.250, -0.012), (72, 0.290, 0.012), (88, 0.290, -0.010), (104, 0.245, 0.010), (120, 0.180, 0.0))):
        if light and k % 2:
            continue
        a = np.radians(tilt)
        q = at(np.array(np.pi), np.array(np.pi / 2 - np.radians(tilt * 0.42)), 0.004) + [x, 0, 0]
        o.add(crystal('helm-plume', CRYSTAL, q, (x * 4, np.cos(a), -np.sin(a)), size, 0.013, depth=0.028, side=(1, 0, 0), rng=rng, shoulder=0.48, sides=4 if light else 6, bone='head'))
    o.add(sheet('helm-band', EDGE, lambda u, v: at(np.pi * np.ones_like(u), np.pi / 2 - np.radians(mix(-16, 66, v)), 0.024 - 0.030 * np.abs(2 * u - 1) ** 2) + np.stack([(u - 0.5) * 0.050, 0 * u, 0 * u], -1), 2 if light else 4, 4 if light else 10, bone='head'))


def volcano_helm(o, light):
    """A frog-mouthed tilting helm of iron: only a glowing gap above a great lower lip."""
    at = skull_shape(o.head, (0.135, 0.150, 0.150))
    deg = np.degrees
    cols = lambda n: max(6, round(n * 0.42)) if light else n
    add = (lambda part, **k: o.add(part)) if light else (lambda part, **k: edged(o, part, **k))

    def cap(u, v):  # a low flat skull, bent down over the eyes
        a, b = mix(-np.pi, np.pi, u), mix(np.radians(2), np.pi / 2, v)
        front = np.exp(-(deg(np.abs(a)) / 46) ** 2)
        return at(a, b, 0.012 + 0.024 * front * ramp(deg(b), 45, 6) - 0.022 * ramp(deg(b), 55, 90))
    top = sheet('helm', IRON, cap, cols(30), cols(8), bone='head', density=1.5, crease=30, ornament='volcano-plate')
    top.clip(lambda p: (mix(2, 90, p.param[:, 1]) - 13 + 9 * ramp(np.abs(mix(-180, 180, p.param[:, 0])), 50, 80)) / 60)
    add(top, rim=0.010, trim=None)

    def lip(u, v):  # the lower half runs down on to the breast
        a = mix(-np.pi, np.pi, u)
        y = np.interp(v, [0, 0.35, 0.8, 1], [1.535, 1.600, 1.715, 1.762])
        front = np.clip(np.cos(a), 0, 1)
        r = np.interp(v, [0, 0.35, 0.8, 1], [0.172, 0.142, 0.150, 0.148])
        keel = np.interp(v, [0, 0.35, 0.8, 1], [0.040, 0.055, 0.125, 0.140]) * np.exp(-np.abs(a) / 0.55) * (np.cos(a) > 0)
        y = y + (0.012 * front ** 2 + 0.022 * ramp(deg(np.abs(a)), 34, 68)) * ramp(v, 0.7, 1) - 0.030 * front * ramp(v, 0.3, 0)
        return np.stack([(r * 0.98) * np.sin(a), y, 0.022 + r * 0.92 * np.cos(a) + keel * np.cos(a)], -1)
    low = sheet('helm-lip', IRON, lip, cols(36), cols(11), flip=True, bone=lambda p: {'head': ramp(p[:, 1], 1.565, 1.64), 'spine_03': 1 - ramp(p[:, 1], 1.565, 1.64)}, density=1.5, crease=30, ornament='volcano-plate')
    low.clip(lambda p: p.param[:, 1] - 0.13 * zigzag(p.param[:, 0], 55, 7))
    if (low.vertex_normals()[:, 2] * (low.verts[:, 2] - 0.02)).sum() < 0:
        low.faces = [f[::-1] for f in low.faces]
    add(low, rim=0.010, trim=None)
    o.add(sheet('helm-glow', LAVA, lambda u, v: at(np.radians(mix(-86, 86, u)), np.radians(mix(-10, 18, v)), -0.014), 6 if light else 12, 2, bone='head', density=1.4))
    # A torn red collar under it.
    def collar(u, v):
        a = u * TAU - np.pi
        r = np.interp(v, [0, 0.5, 1], [0.150, 0.190, 0.215]) + 0.008 * np.sin(a * 6 + v * 5) * v
        return np.stack([1.10 * r * np.sin(a), np.interp(v, [0, 0.5, 1], [1.590, 1.560, 1.490]) - 0.04 * np.clip(np.cos(a), 0, 1) * v, 0.012 - 0.02 * v + r * 0.90 * np.cos(a)], -1)
    wrap = sheet('helm-collar', CLOTH, collar, cols(30), 2 if light else 5, flip=True, bone='spine_03', crease=180, ornament='volcano-hood')
    if not light:
        wrap.clip(lambda p: 1 - 0.36 * zigzag(p.param[:, 0], 91, 12) - p.param[:, 1])
    o.add(wrap)
    # Broken columns stand in a crooked row over the crown, taller on one side.
    rng = np.random.default_rng(27)
    for x, z, size, wide, lean in ((-0.075, -0.030, 0.085, 0.025, -0.45), (-0.042, -0.012, 0.150, 0.028, -0.24), (-0.004, -0.025, 0.225, 0.031, -0.10), (0.036, -0.012, 0.130, 0.028, 0.14), (0.072, -0.032, 0.070, 0.024, 0.42), (-0.022, -0.075, 0.140, 0.027, -0.16), (0.024, -0.080, 0.095, 0.026, 0.12)):
        foot = np.array([x, 1.752 + 0.118 - 3.2 * x * x, 0.045 + z])
        way = unit([lean, 1, -0.38])
        ring = ring_of(5 if light else 6, rng.uniform(0, 1))
        s, t = unit(np.cross(way, [0, 0, 1.0])), None
        t = np.cross(way, s)
        cutoff = unit(rng.normal(0, 0.35, 3) + way)
        pts = [foot + wide * (np.cos(a) * s + np.sin(a) * t) for a in ring]
        for a in ring:
            q = wide * 0.94 * (np.cos(a) * s + np.sin(a) * t)
            pts.append(foot + q + way * (size - (q @ cutoff) / (way @ cutoff)))
        o.add(solid('helm-column', ROCK, pts, axis=(foot, way, size), bone='head', density=1.1))


# ---------- Lances: y along the shaft, 0 at the hand ----------

BUTT, POINT = -0.52, 2.10


def shaft(name, material, radius, light, sides=12, steps=20, twist=0.0, **options):
    def place(u, v):
        y = mix(BUTT, POINT - 0.20, v)
        a = u * TAU
        r = radius(y) * (1 + twist * np.cos(3 * (a - y * 7)))
        return np.stack([r * np.cos(a), y, r * np.sin(a)], -1)
    return sheet(name, material, place, 5 if light else sides, 5 if light else steps, flip=True, crease=60, **options)


def cone_guard(name, material, y0, y1, r0, r1, light, rows=4, bow=0.0, **options):
    def place(u, v):
        a = u * TAU
        r = mix(r0, r1, v) + bow * np.sin(v * np.pi)
        return np.stack([r * np.cos(a), mix(y0, y1, v), r * np.sin(a)], -1)
    return sheet(name, material, place, 8 if light else 20, 2 if light else rows, flip=True, **options)


def lance_radius(y):
    return np.interp(y, [BUTT, -0.42, -0.10, -0.065, 0.065, 0.10, 0.22, 1.1, POINT - 0.20], [0.026, 0.030, 0.027, 0.0165, 0.0165, 0.026, 0.034, 0.026, 0.015])


def ice_lance(light):
    """A slim fluted shaft with bands of steel, a guard like an opening flower and a long point of ice."""
    rng = np.random.default_rng(31)
    parts = [shaft('lance', STEEL, lance_radius, light, 12, 30, 0.10, density=0.8)]
    parts.append(cone_guard('lance-grip', LEATHER, -0.062, 0.062, 0.0185, 0.0185, light))
    guard = cone_guard('lance-guard', STEEL, 0.085, 0.205, 0.128, 0.034, light, 5, -0.018, crease=50)
    if not light:
        guard.clip(lambda p: p.param[:, 1] - 0.30 * np.abs(np.sin(p.param[:, 0] * np.pi * 6)) + 0.0)
    parts.append(guard)
    if not light:
        parts += [guard.rim(0.005), *guard.trim(0.005, 0.0025, EDGE)]
    for k in range(3 if light else 6):
        a = (k + 0.5) / (3 if light else 6) * TAU
        d = np.array([np.cos(a), 0, np.sin(a)])
        parts.append(crystal('lance-crystal', CRYSTAL, d * 0.055 + [0, 0.165, 0], d * 0.5 + [0, 1, 0], 0.115, 0.013, side=(0, 0, 1), rng=rng, sides=4 if light else 6))
    if not light:
        for y in (0.50, 0.95, 1.40, 1.80):
            parts.append(cone_guard('lance-band', EDGE, y, y + 0.035, lance_radius(y) + 0.005, lance_radius(y) + 0.005, light, 1, 0.003))
    parts.append(crystal('lance-point', CRYSTAL, (0, POINT - 0.27, 0), (0, 1, 0), 0.27, 0.026, depth=0.016, side=(1, 0, 0), rng=rng, shoulder=0.35, sides=4 if light else 6))
    for s in (-1, 1):
        parts.append(crystal('lance-point', CRYSTAL, (s * 0.012, POINT - 0.255, 0), (s * 0.42, 1, 0), 0.115, 0.011, depth=0.008, side=(0, 0, 1), rng=rng, sides=4 if light else 6))
    parts.append(crystal('lance-butt', CRYSTAL, (0, BUTT + 0.01, 0), (0, -1, 0), 0.060, 0.022, side=(1, 0, 0), rng=rng, sides=4 if light else 6))
    return parts


def volcano_lance(light):
    """A thick black pole split by heat, a guard of broken stone and a head like a chisel."""
    rng = np.random.default_rng(37)
    parts = [shaft('lance', IRON, lambda y: lance_radius(y) * 1.14, light, 8, 22, 0.05, density=0.8), cone_guard('lance-grip', LEATHER, -0.062, 0.062, 0.0205, 0.0205, light)]
    parts.append(cone_guard('lance-guard', IRON, 0.085, 0.150, 0.105, 0.036, light, 3, 0.010, crease=40))
    n = 3 if light else 9
    for k in range(n):
        a = k / n * TAU + rng.uniform(-0.12, 0.12)
        d = np.array([np.cos(a), 0, np.sin(a)])
        parts.append(shard('lance-stone', ROCK, d * 0.085 + [0, 0.120, 0], d * 0.55 + [0, rng.uniform(0.4, 1.0) * (1 if k % 3 else -0.6), 0], rng.uniform(0.060, 0.115), 0.026, 0.017, side=np.cross(d, [0, 1, 0]), rng=rng))
    if not light:
        for y, size in ((0.46, 0.06), (0.86, 0.045), (1.30, 0.07), (1.68, 0.05)):  # iron cuffs with embers between
            parts.append(cone_guard('lance-band', IRON, y, y + size, lance_radius(y) * 1.14 + 0.007, lance_radius(y) * 1.14 + 0.005, light, 1, 0.002, crease=30))
            parts.append(cone_guard('lance-ember', LAVA, y + size, y + size + 0.022, lance_radius(y) * 1.14 + 0.0025, lance_radius(y) * 1.14 + 0.0025, light, 1))
    head = [(0.020, POINT - 0.30), (0.044, POINT - 0.235), (0.050, POINT - 0.165), (0.034, POINT - 0.07), (0.004, POINT)]
    parts.append(solid('lance-point', 'obsidian', [(s * x * k, y, z) for x, y in head for s, k in ((1, 1.0), (-1, 0.78)) for z in (0,)] + [(x * 0.3 * s, y, z * 0.017) for x, y in head[:4] for s in (1, -1) for z in (1, -1)]))
    parts.append(cone_guard('lance-ember', LAVA, POINT - 0.315, POINT - 0.285, 0.024, 0.024, light, 1))
    parts.append(solid('lance-butt', ROCK, [np.array([0, BUTT - 0.005, 0]) + unit(rng.normal(size=3)) * 0.040 for _ in range(14)]))
    return parts


# ---------- Shields: x across, y up, z out ----------

def ice_shield(light):
    """Shaped like a falling leaf of ice: a waist, a long point below and a split ridge."""
    def half(y):
        return np.interp(y, [-0.46, -0.34, -0.14, 0.04, 0.16, 0.26, 0.30], [0.002, 0.075, 0.172, 0.176, 0.192, 0.226, 0.215])
    def place(u, v, lift=0.0, scale=1.0):
        y = mix(-0.46, 0.285, v)
        x = mix(-1, 1, u)
        w = half(y) * scale
        top = 0.040 * np.abs(x) ** 1.5 * ramp(v, 0.75, 1.0)
        z = 0.075 * (1 - x ** 2) + 0.020 * (1 - np.abs(x)) ** 2 - 0.05 * np.clip((y + 0.05) / 0.4, -1, 1) ** 2 + lift
        return np.stack([x * w, y + top, z], -1)
    cols, rows = (4, 5) if light else (14, 16)
    face = sheet('shield', STEEL, place, cols, rows, crease=60, ornament='ice-chest')
    back = sheet('shield-back', LEATHER, lambda u, v: place(u, v, -0.012), 4, 4 if light else 8, flip=True, crease=180)
    parts = [face, back]
    if not light:
        parts += [face.rim(0.013), *face.trim(0.016, 0.006, EDGE)]
    for k, (low, high, turn) in enumerate(((0.10, 0.94, 0.0), (0.22, 0.80, 0.42), (0.22, 0.80, -0.42))):
        def leaf(u, v, low=low, high=high, turn=turn):
            t = mix(low, high, v)
            w = np.interp(v, [0, 0.5, 0.8, 1], [0.02, 0.15, 0.20, 0.03])
            x = 0.5 + turn * 0.52 * np.sin(np.clip(v, 0, 1) * 2.0) + (u - 0.5) * w * 1.35
            return place(x, t, 0.007 + 0.010 * (1 - np.abs(2 * u - 1)) * np.sin(np.clip(v * 0.9 + 0.08, 0, 1) * np.pi))
        part = sheet('shield-leaf', EDGE if turn else STEEL, leaf, 2 if light else 4, 3 if light else 9, crease=25, ornament='ice-leaf')
        parts += [part] if light else [part, part.rim(0.005)]
    rng = np.random.default_rng(12)
    for y, size in ((0.115, 0.13), (-0.02, 0.10), (-0.13, 0.075)):
        parts.append(crystal('shield-crystal', CRYSTAL, place(np.array(0.5), np.array((y + 0.46) / 0.745), 0.012), (0, 0.85, 0.55), size, 0.020, depth=0.012, side=(1, 0, 0), rng=rng, sides=4 if light else 6))
    return parts


def volcano_shield(light):
    """A square tilting shield of iron with a notch for the lance; one corner has broken away."""
    rng = np.random.default_rng(41)
    def place(u, v, lift=0.0):
        x, y = mix(-0.215, 0.215, u), mix(-0.285, 0.265, v)
        z = 0.030 - 0.055 * np.sin(mix(-0.2, 1.0, v) * np.pi) + 0.045 * (np.abs(x) / 0.215) ** 2 + lift
        return np.stack([x * (1 - 0.10 * ramp(v, 0.45, 0.0)), y, z], -1)
    def cut(p):
        x, y = p.param[:, 0], p.param[:, 1]
        notch = np.hypot((x - 0.0) / 0.20, (y - 1.0) / 0.20) - 1  # on the lance side
        broken = (1 - x) + y - 0.34 - 0.10 * zigzag(np.clip((x - 0.5) * 2, 0, 1), 6, 4)
        low = y - 0.07 * zigzag(x, 14, 5) * (x < 0.75)
        return np.minimum(np.minimum(notch, broken), low)
    n = (5, 6) if light else (16, 18)
    face = sheet('shield', IRON, place, *n, crease=60, ornament='volcano-plate')
    face.clip(cut)
    back = sheet('shield-back', 'wood', lambda u, v: place(u, v, -0.014), *((4, 4) if light else (10, 12)), flip=True, crease=180)
    back.clip(cut)
    parts = [face, back]
    if not light:
        parts.append(face.rim(0.016))
        parts.append(sheet('shield-glow', LAVA, lambda u, v: place(mix(0.22, 0.80, u), mix(0.32, 0.77, v), 0.004), 5, 6))
    parts.append(slabs('shield-slabs', ROCK, lambda u, v: place(mix(0.13, 0.87, u), mix(0.20, 0.90, v), 0.004), (0.34, 0.40), 5 if light else 20, 0.020, rng, gap=0.009, keep=lambda p, u, v: v > 0.10 + 0.5 * np.clip(u - 0.6, 0, 1)))
    for x, y, size in () if light else ((0.0, 0.02, 0.085), (0.05, -0.07, 0.055), (-0.055, 0.09, 0.060)):
        parts.append(shard('shield-spike', ROCK, (x, y, 0.0), (x * 2, 0.15, 1), size, 0.030, 0.026, rng=rng))
    return parts
