"""The two bishops: stooped, under a deep hood, in a short heavy robe that hangs
straight from broad shoulders, with a staff whose great ring of signs floats free.

Ice, the Buried Well: thick blue cloth, round shells of steel like lying snow and a
closed ring of steel and light.
Volcano, the Cold Hearth: charred cloth in torn layers, shelves of slate on the
shoulders and a ring of broken stones on a thread of fire.
"""
import numpy as np

import ice
import volcano
from ice import CRYSTAL, EDGE, LEATHER, STEEL, bell, edged
from kit import coif, column, haft, lathe, main_hand, mask, net, off_hand, skirt_shape
from mesh import crystal, ramp, shard, sheet, solid, unit
from outfit import TAU, Outfit, mix, set_in
from volcano import DARK, IRON, LAVA, ROCK, zigzag

LOW, HIGH = -0.98, 0.72  # the staff, measured from the hand
RING, WIDE = 0.93, 0.230  # the middle of the ring, and its size
BASALT, SLATE, CHAR = 'basalt', 'slate', 'charcloth'


def robe(o, material, low, *, columns=60, rows=10, top=1.10, **shape):
    """The long skirt of a robe on its own net of bones. Returns the shape, the weights and the cloth."""
    place = skirt_shape(o, top, low, **shape)
    skin = net(o, 'robe', 'pelvis', place, 9, 4, closed=True)
    return place, skin, sheet('robe', material, place, columns, rows, flip=True, bone=skin, crease=180, density=0.85)


def under_robe(o):
    """Only boots and calves can be seen below the hem."""
    for part in o.parts:
        if part.name == 'trousers':
            part.faces = [f for f in part.faces if part.verts[list(f), 1].max() < 0.72]
            part.compact()


def bodice(o, material, low, high, off, folds, name='bodice', ornament=None):
    y = o.y

    def shape(a, t):
        height = t * 0.67 + 0.95
        hump = 0.055 * np.clip(-np.cos(a), 0, 1) ** 1.5 * bell(height, 1.45, 0.11)  # the back of somebody who bends over books
        straight = 0.040 * bell(height, 1.12, 0.10)  # no waist
        return off + hump + straight + 0.003 * np.sin(a * folds + 1.2 * np.sin(height * 9)) + 0.004 * ramp(height, 1.20, 1.08)
    part = o.plate(name, material, o.torso, (-180, 180), (y(low), y(high)), shape, 40, 8, bone='near', crease=180, ornament=ornament, density=0.9)
    h = o.body.heads['upperarm_l']
    part.clip(lambda p: np.hypot(np.hypot((np.abs(p.verts[:, 0]) - h[0] - 0.02) * 0.9, p.verts[:, 1] - h[1] + 0.02), p.verts[:, 2] - h[2]) - 0.075)
    return part


def wide_sleeve(o, material, *, start, open_to, drop, hem, ornament=None):
    """A sleeve that opens towards the wrist and hangs below the arm."""
    def place(u, v):
        a, t = u * TAU - np.pi, mix(start, 0.98, v)
        p = o.lowerarm.point(a, np.clip(t, 0.0, 0.97), 0.014 + open_to * v ** 1.5 + 0.004 * np.sin(a * 5) * v)
        down = np.clip(-o.lowerarm.ray(a)[..., 1], 0, 1)
        p[..., 1] -= drop * down * v ** 1.4
        return p
    part = sheet('robe-sleeve', material, place, 20, 6, bone=lambda p: sleeve_skin(o, p), mirror=True, crease=180, ornament=ornament, density=0.9)
    if hem:
        part.clip(hem)
    return part


def sleeve_skin(o, p):
    h = o.body.heads
    axis = unit(h['hand_l'] - h['lowerarm_l'])
    k = ramp((p - h['lowerarm_l']) @ axis, -0.03, 0.05)
    return {'upperarm_l': 1 - k, 'lowerarm_l': k}


def glyphs(o, material, count, seed, *, radius=WIDE, thick=0.013, size=0.038, stroke=0.0062):
    """Signs of our own round both faces of the ring: a stem and one to three strokes each."""
    rng = np.random.default_rng(seed)
    parts = []
    strokes = [[(0, -1, 0, 1), (0, 0.9, 0.7, 0.2)], [(0, -1, 0, 1), (-0.6, -0.4, 0.6, 0.4)], [(-0.5, -1, 0.1, 1), (0.1, 1, 0.6, -0.3), (-0.3, -0.3, 0.4, -0.3)],
               [(0, -1, 0, 1), (0, 0, 0.7, 0.8), (0, 0, -0.7, 0.8)], [(-0.4, -1, -0.4, 1), (0.4, -0.5, 0.4, 0.6), (-0.4, 0, 0.4, 0)], [(0, -1, 0, 0.2), (0, 0.2, 0.6, 1), (0, 0.2, -0.6, 1)]]
    for k in range(count):
        a = (k + 0.5) / count * TAU
        out, along = np.array([np.cos(a), np.sin(a), 0]), np.array([-np.sin(a), np.cos(a), 0])
        sign = strokes[(k * 5 + rng.integers(0, 2)) % len(strokes)]
        for face in (-1, 1):
            for x0, y0, x1, y1 in sign:
                p, q = (radius * out + along * x * size * 0.62 + out * y * size * 0.86 for x, y in ((x0, y0), (x1, y1)))
                d = unit(q - p)
                s = np.cross(d, (0, 0, 1.0)) * stroke
                points = [e + w * s + np.array([0, 0, face * (thick + z)]) for e in (p, q) for w in (-1, 1) for z in (-0.004, 0.003)]
                parts.append(solid('rune', material, points, bone='ring', density=0.8))
    return parts


def hood(o, material, *, torn=None, edge=None, ornament=None, peak=0.045):
    """A deep hood: it stands out in front of the face and hangs over at the back."""
    middle = o.head.middle + np.array([0, 0.012, 0])

    def place(u, v):
        a = np.radians(mix(-150, 150, np.asarray(u)))
        v = np.asarray(v, float)
        rx = np.interp(v, [0, 0.12, 0.40, 0.70, 0.90, 1], [0.112, 0.132, 0.150, 0.142, 0.095, 0.020])
        ry = np.interp(v, [0, 0.12, 0.40, 0.70, 0.90, 1], [0.142, 0.156, 0.166, 0.140, 0.085, 0.020])
        low = np.clip(-np.cos(a), 0, 1)
        z = np.interp(v, [0, 0.12, 0.40, 0.70, 0.90, 1], [0.195, 0.175, 0.050, -0.110, -0.205, -0.235]) - 0.075 * (1 - np.cos(a)) / 2 * (1 - v)
        fold = 0.006 * np.sin(v * 21 + 2 * np.cos(a)) * ramp(v, 0.1, 0.4)
        x = (rx + fold + 0.030 * low) * np.sin(a)
        y = (ry + fold) * np.cos(a) - 0.055 * low + peak * np.exp(-(a / 0.35) ** 2) * (1 - v) ** 2 - 0.10 * ramp(v, 0.55, 1.0)
        return middle + np.stack([x, y, z], -1)
    part = sheet('hood', material, place, 30, 14, flip=True, bone='head', crease=180, ornament=ornament, density=1.3)
    if torn:
        part.clip(torn)
    o.add(part)
    if edge:
        for band in part.trim(0.020, 0.009, edge, only=lambda q: q[2] > middle[2] + 0.06):
            band.name = 'hood-band'
            band.bone = 'head'
            o.add(band)


def shawl(o, material, *, low, out, torn=None, edge=None, ornament=None, name='shawl', lift=0.0):
    """Heavy cloth over neck and shoulders, on which the hood sits."""
    def place(u, v):
        a = u * TAU - np.pi
        r = np.interp(v, [0, 0.3, 0.65, 1], [0.100, 0.140, 0.215, out]) + 0.007 * np.sin(a * 7 + 1.5 * np.sin(a * 2)) * v
        yy = np.interp(v, [0, 0.3, 0.65, 1], [1.665, 1.625, 1.575, low]) - 0.045 * np.clip(np.cos(a), 0, 1) ** 1.5 * v + lift * v
        return np.stack([1.16 * r * np.sin(a), yy, 0.012 - 0.045 * v + r * 0.86 * np.cos(a)], -1)
    part = sheet(name, material, place, 40, 7, flip=True, bone=lambda p: {'spine_03': 1 - ramp(p[:, 1], 1.57, 1.65), 'neck_01': ramp(p[:, 1], 1.57, 1.65)}, crease=180, ornament=ornament, density=1.0)
    if torn:
        part.clip(torn)
    o.add(part)
    if edge:
        for band in part.trim(0.018, 0.008, edge, only=lambda q: q[1] < 1.58):
            band.name = name + '-band'
            band.bone = 'spine_03'
            o.add(band)


def ring_bone(o):
    origin, across, ahead = main_hand(o)
    o.body.add_bone('ring', 'weapon', origin + across * RING, origin + across * (RING + 0.1))
    return origin, across, ahead


def at_ring(parts):
    for part in parts:
        part.verts = part.verts + np.array([0, RING, 0])
    return parts


def arc(name, material, start, end, inner, outer, thick, columns, *, rough=None, **options):
    """A flat piece of a ring with a square section, closed at both ends."""
    section = np.array([(inner, -thick), (outer, -thick * 0.8), (outer, thick * 0.8), (inner, thick), (inner, -thick)])

    def place(u, v):
        a = mix(start, end, v)
        k = np.clip((u * 4).round().astype(int), 0, 4)
        r, z = section[k, 0], section[k, 1]
        if rough is not None:
            r = r + rough(a, k)
        shut = 1.0 if end - start >= TAU - 1e-6 else np.where((v < 1e-6) | (v > 1 - 1e-6), 0.55, 1.0)
        middle = (inner + outer) / 2
        r, z = middle + (r - middle) * shut, z * shut
        return np.stack([r * np.cos(a), r * np.sin(a), z], -1)
    return sheet(name, material, place, 4, columns, flip=True, bone='ring', crease=25, **options)


# ---------- Ice ----------

def build_ice(body):
    o = Outfit(body, 307)
    main_hand(o)
    off_hand(o)
    o.undersuit(ice.CLOTH, LEATHER)
    o.face()
    o.boots(LEATHER, LEATHER, shaft_top=0.33)
    under_robe(o)
    ice_robe(o)
    ice_shell(o)
    ice.gauntlet(o, STEEL, EDGE)
    ice_hood(o)
    ice_staff(o)
    return o


def ice_robe(o):
    place, skin, cloth = robe(o, ice.CLOTH, 0.27, columns=72, start=0.070, flare=0.045, folds=10, depth=0.013, early=0.030, legs=0.035)
    cloth.ornament = 'ice-bishop-robe'
    o.add(cloth)
    for band in cloth.trim(0.030, 0.009, EDGE, only=lambda q: q[1] < 0.50):
        band.name, band.bone = 'robe-band', skin
        o.add(band)
    o.add(bodice(o, ice.CLOTH, 1.08, 1.56, 0.034, 10))
    sleeve = wide_sleeve(o, ice.CLOTH, start=0.0, open_to=0.070, drop=0.120, hem=None, ornament='ice-coat')
    o.add(sleeve)
    for band in sleeve.trim(0.012, 0.005, EDGE, crease=180):
        band.bone = 'lowerarm_l'
        o.add(band)

    # A long stole of steel scales hangs from the neck to the shins.
    y = o.y
    for name, low, high, half in (('stole-top', 1.075, 1.50, 0.062),):
        def upper(u, v):
            x = mix(-half, half, u)
            p = o.torso.point(np.arcsin(np.clip(x / 0.17, -1, 1)), y(mix(low, high, v)), 0.048 + 0.042 * bell(mix(low, high, v), 1.12, 0.10))
            return np.stack([x, p[..., 1], p[..., 2]], -1)
        edged(o, sheet(name, STEEL, upper, 6, 8, bone='near', ornament='ice-stole', density=1.1), rim=0.005, width=0.006, height=0.003)

    def lower(u, v):
        x = mix(-0.062, 0.062, u) * (1 + 0.40 * v)
        q = place(np.arctan2(x, 0.17) / TAU + 0.5, np.asarray(v) * 0.80)
        middle = place(np.full_like(np.asarray(v, float), 0.5), np.asarray(v) * 0.80)
        return np.stack([x, middle[..., 1], np.maximum(q[..., 2], middle[..., 2]) + 0.018], -1)
    fall = sheet('stole', STEEL, lower, 6, 12, flip=True, bone=skin, ornament='ice-stole', density=1.0)
    fall.clip(lambda p: 1 - 0.09 * np.abs(2 * p.param[:, 0] - 1) - p.param[:, 1])
    edged(o, fall, rim=0.005, width=0.006, height=0.003)
    belt = o.plate('belt', LEATHER, o.torso, (-180, 180), (y(1.030), y(1.085)), 0.090, 30, 1, bone='pelvis', ornament='belt')
    edged(o, belt, rim=0.010, width=0.006, height=0.003)
    front = o.torso.point(np.array(0.0), np.array(y(1.057)), 0.100)
    o.add(solid('gem', CRYSTAL, [front + np.array(v) for v in ((0, 0.040, 0), (0.030, 0, 0), (0, -0.040, 0), (-0.030, 0, 0), (0, 0, 0.022))], bone='pelvis'))


def ice_shell(o):
    """Steel like lying snow: one smooth round shell over each shoulder and a wide collar between."""
    h = o.body.heads
    joint = h['upperarm_l']
    axis = unit(h['lowerarm_l'] - joint)
    across = unit(np.array([0.80, 0.62, 0]) - (np.array([0.80, 0.62, 0]) @ axis) * axis)
    ahead = np.cross(axis, across)
    ahead = unit(ahead * np.sign(ahead[2]))
    for k, (s0, s1, radius, flare, half, bone) in enumerate(((0.030, 0.205, 0.108, 0.034, 108, 'upperarm_l'), (-0.115, 0.105, 0.138, 0.012, 122, 'pauldron_l'))):
        def place(u, v):
            a, s = np.radians(mix(-half, half, u)), mix(s0, s1, v)
            r = radius * (np.sqrt(np.clip(1 - np.clip(1 - v / 0.75, 0, 1) ** 2.0 * 0.95, 0.02, 1)) if k else 1.0) + flare * v ** 2
            return joint + s[..., None] * axis + (r * np.cos(a))[..., None] * across + (r * 1.05 * np.sin(a))[..., None] * ahead
        part = sheet(f'pauldron-{k}', STEEL, place, 20, 7 if k else 4, bone=bone, mirror=True, ornament='ice-pauldron')
        part.clip(lambda p: 1 - 0.16 * (1 - np.abs(np.sin(p.param[:, 0] * np.pi * 5))) - p.param[:, 1])
        edged(o, part, rim=0.007, width=0.007, height=0.004)


def ice_hood(o):
    coif(o, ice.CLOTH, 0.013)
    mask(o, STEEL, lambda a, b: 0.010 + 0.010 * np.exp(-a / 12), lambda a: np.interp(a, [0, 10, 26, 84], [-4, -9, -11, -2]), half=60, ornament='ice-mask', trim=EDGE)
    hood(o, ice.CLOTH, edge=EDGE)
    shawl(o, ice.CLOTH, low=1.470, out=0.262, edge=EDGE)


def ice_staff(o):
    origin, across, ahead = ring_bone(o)
    rng = np.random.default_rng(371)
    parts = [haft(EDGE, LOW + 0.05, HIGH - 0.12, radius=0.0175, wraps=0, rows=6, name='staff'), haft(LEATHER, -0.16, 0.16, radius=0.0195, rows=8)]
    for at in (-0.62, -0.19, 0.19, 0.42):
        parts.append(lathe('staff-knot', STEEL, [(at - 0.026, 0.017), (at - 0.014, 0.030), (at + 0.014, 0.030), (at + 0.026, 0.017)], columns=8))
    parts.append(crystal('staff-foot', CRYSTAL, (0, LOW + 0.09, 0), (0, -1, 0), 0.09, 0.018, shoulder=0.4, rng=rng, bone='weapon'))
    # Two horns of ice hold the ring without touching it.
    parts.append(lathe('staff-cup', STEEL, [(HIGH - 0.150, 0.014), (HIGH - 0.110, 0.034), (HIGH - 0.080, 0.030), (HIGH - 0.070, 0.010)], columns=10))
    for s in (-1, 1):
        parts.append(crystal('staff-horn', CRYSTAL, (s * 0.018, HIGH - 0.095, 0), (s * 0.95, 0.40, 0), 0.190, 0.0200, depth=0.016, shoulder=0.55, side=(0, 0, 1), rng=rng, bone='weapon'))
        parts.append(crystal('staff-horn', CRYSTAL, (s * 0.175, HIGH - 0.035, 0), (s * 0.70, 1, 0), 0.130, 0.0135, depth=0.011, shoulder=0.4, side=(0, 0, 1), rng=rng, bone='weapon'))
    parts.append(crystal('staff-horn', CRYSTAL, (0, HIGH - 0.080, 0), (0, 1, 0), 0.045, 0.018, rng=rng, bone='weapon'))
    ring = [arc('ring', STEEL, 0, TAU, WIDE - 0.036, WIDE + 0.036, 0.0130, 36, density=1.2),
            arc('ring-thread', CRYSTAL, 0, TAU, WIDE - 0.052, WIDE - 0.036, 0.0090, 36), arc('ring-thread', CRYSTAL, 0, TAU, WIDE + 0.036, WIDE + 0.046, 0.0090, 36)]
    ring += glyphs(o, CRYSTAL, 10, 5)
    for k in range(6):
        a = (k + 0.5) / 6 * TAU
        ring.append(crystal('ring-point', CRYSTAL, np.array([np.cos(a), np.sin(a), 0]) * (WIDE + 0.040), (np.cos(a), np.sin(a), 0), 0.050, 0.016, depth=0.010, side=(0, 0, 1), rng=rng, bone='ring'))
    ring.append(solid('ring-heart', CRYSTAL, [(0, 0.085, 0), (0, -0.085, 0)] + [(np.cos(a) * 0.036, 0, np.sin(a) * 0.036) for a in np.arange(6) / 6 * TAU], bone='ring'))
    parts += at_ring(ring)
    o.add([set_in(p, origin, across, ahead) for p in parts])


# ---------- Volcano ----------

def build_volcano(body):
    o = Outfit(body, 323)
    main_hand(o)
    off_hand(o)
    o.undersuit(DARK, LEATHER)
    o.face()
    o.boots(LEATHER, LEATHER, shaft_top=0.34, puff=0.015)
    under_robe(o)
    volcano_robe(o)
    volcano_shelves(o)
    ice.gauntlet(o, IRON, IRON)
    volcano_hood(o)
    volcano_staff(o)
    return o


def volcano_robe(o):
    place, skin, under = robe(o, CHAR, lambda a: 0.24 + 0.03 * np.sin(a * 2), columns=60, start=0.062, flare=0.040, folds=8, depth=0.013, early=0.024, legs=0.035, seed=1.0)
    under.ornament = 'volcano-bishop-robe'
    under.clip(lambda p: 1 - 0.13 * zigzag(p.param[:, 0], 331, 21) - p.param[:, 1])
    o.add(under)
    # Two shorter layers over it. They share its bones, so they move as one garment.
    for k, (to, lift, seed, slant, material) in enumerate(((0.78, 0.010, 333, 0.12, volcano.CLOTH), (0.50, 0.018, 335, -0.10, CHAR))):
        def layer(u, v):
            a = np.asarray(u) * TAU - np.pi
            reach = to + slant * np.sin(a)
            return place(u, np.asarray(v) * reach) + o.torso.ray(a) * (lift * ramp(v, 0, 0.30) + 0.018 * v)[..., None]
        part = sheet(f'robe-{k}', material, layer, 60, 8 - 2 * k, flip=True, bone=skin, crease=180, ornament='volcano-bishop-robe', density=0.85)
        part.clip(lambda p, seed=seed: 1 - 0.30 * zigzag(p.param[:, 0], seed, 13) - p.param[:, 1])
        o.add(part)
    o.add(bodice(o, CHAR, 1.08, 1.56, 0.028, 9))
    # A torn mantle falls over the chest and back, longer on the left, and a charred one lies on it.
    y = o.y
    for k, (low, off, seed, material) in enumerate(((1.13, 0.048, 351, volcano.CLOTH), (1.29, 0.066, 353, CHAR))):
        def fall(u, v):
            a = u * TAU - np.pi
            height = mix(1.565, low - 0.045 * np.sin(a) * (1 - 2 * k), v)
            fold = 0.007 * np.sin(a * 9 + 2 * k + 1.1 * np.sin(a * 2)) * v
            return o.torso.point(a, y(height), off * (0.45 + 0.55 * v) + fold)
        part = sheet(f'mantle-{k}', material, fall, 48, 8 - 2 * k, flip=True, bone=lambda p: torso_skin(o, p), crease=180, ornament='volcano-bishop-robe', density=0.95)
        part.clip(lambda p, seed=seed: 1 - 0.26 * zigzag(p.param[:, 0], seed, 12) - p.param[:, 1])
        o.add(part)
    hem = lambda p: 1 - 0.26 * zigzag(p.param[:, 0], 337, 7) - p.param[:, 1]  # noqa: E731
    o.add(wide_sleeve(o, CHAR, start=0.02, open_to=0.052, drop=0.110, hem=hem, ornament='volcano-hood'))
    belt = o.plate('belt', IRON, o.torso, (-180, 180), (y(1.025), y(1.100)), 0.082, 32, 2, bone='pelvis', ornament='volcano-plate')
    belt.clip(lambda p: np.minimum(p.param[:, 1] - 0.20 * zigzag(p.param[:, 0], 341, 9), 1 - 0.20 * zigzag(p.param[:, 0], 342, 9) - p.param[:, 1]))
    edged(o, belt, rim=0.010, trim=None)
    # Shards of slate hang from it on both sides.
    rng = np.random.default_rng(343)
    for a, tall in ((-0.95, 0.20), (-0.55, 0.27), (0.60, 0.24), (1.0, 0.17)):
        at = o.torso.point(np.array(a), np.array(y(1.045)), 0.094)
        o.add(shard('belt-shard', ROCK, at, unit(o.torso.ray(np.array(a)) * 0.10 + np.array([0, -1, 0])), tall, 0.027, 0.012, side=(np.cos(a), 0, -np.sin(a)), rng=rng, bone='pelvis'))


def torso_skin(o, p):
    """Moves with the trunk only, so that lifted arms do not pull it."""
    names = ['spine_01', 'spine_02', 'spine_03']
    w = o.near(p, names)
    skin = {n: w[:, o.body.bones.index(n)] for n in names}
    # By the collar bones no part of the trunk may be near; such a point belongs to the chest.
    skin['spine_03'] = skin['spine_03'] + (1 - sum(skin.values()))
    return skin


def volcano_shelves(o):
    """Slate in level shelves, wider towards the bottom, with fire between them."""
    h = o.body.heads
    for side, scale in (('l', 1.0), ('r', 0.88)):
        s = 1.0 if side == 'l' else -1.0
        joint = h['upperarm_l'] * [s, 1, 1]
        rng = np.random.default_rng(351 if side == 'l' else 352)
        for k, (yy, rx, rz, out) in enumerate(((0.020, 0.168, 0.142, 0.030), (0.062, 0.142, 0.122, 0.012), (0.102, 0.112, 0.102, -0.010), (0.140, 0.078, 0.078, -0.030))):
            if side == 'r' and k == 3:
                continue
            centre = joint + np.array([s * out * scale, yy, -0.006])
            points = []
            for i in range(8):
                a = (i + rng.uniform(-0.25, 0.25)) / 8 * TAU
                r = rng.uniform(0.86, 1.10) * scale
                x, z = np.cos(a) * rx * r, np.sin(a) * rz * r
                droop = -0.30 * max(0.0, x * s) - 0.10 * abs(z)
                points += [centre + np.array([x, droop, z]), centre + np.array([x * 0.93, droop + 0.030, z * 0.93])]
            o.add(solid('shelf', BASALT if k % 2 else ROCK, points, bone=f'pauldron_{side}', density=1.1, crease=18))
        glow = [joint + np.array([s * (0.012 + x) * scale, yy, z * scale]) for yy, r in ((0.024, 0.088), (0.120, 0.044)) for x, z in [(np.cos(a) * r, np.sin(a) * r) for a in np.arange(8) / 8 * TAU]]
        o.add(solid('shelf-glow', LAVA, glow, bone=f'pauldron_{side}'))


def volcano_hood(o):
    coif(o, DARK, 0.014)
    # The cloth is drawn up over the mouth.
    mask(o, volcano.CLOTH, lambda a, b: 0.012 + 0.010 * np.exp(-a / 14) + 0.003 * np.sin(b * 0.35 + a * 0.05), lambda a: np.interp(a, [0, 12, 26, 60, 84], [-1, -7, -10, -4, 6]), half=70, ornament='volcano-hood', trim=None)
    hood(o, CHAR, peak=0.030, torn=lambda p: p.param[:, 1] - 0.10 * zigzag(p.param[:, 0], 401, 9))
    hood_lining(o)
    shawl(o, volcano.CLOTH, low=1.455, out=0.268, ornament='volcano-hood', torn=lambda p: 1 - 0.24 * zigzag(p.param[:, 0], 391, 13) - p.param[:, 1])
    shawl(o, CHAR, name='shawl-over', low=1.520, out=0.225, lift=0.012, torn=lambda p: 1 - 0.24 * zigzag(p.param[:, 0], 392, 9) - p.param[:, 1])


def hood_lining(o):
    """A red edge inside the charred hood, so that the opening can be seen from afar."""
    middle = o.head.middle + np.array([0, 0.012, 0])

    def place(u, v):
        a = np.radians(mix(-120, 120, np.asarray(u)))
        z = mix(0.186, 0.110, v) - 0.075 * (1 - np.cos(a)) / 2
        return middle + np.stack([mix(0.106, 0.120, v) * np.sin(a), mix(0.138, 0.144, v) * np.cos(a) + 0.022 * np.exp(-(a / 0.35) ** 2) * (1 - v), z], -1)
    o.add(sheet('hood-lining', volcano.CLOTH, place, 20, 2, flip=True, bone='head', crease=180, density=1.2))


def volcano_staff(o):
    origin, across, ahead = ring_bone(o)
    rng = np.random.default_rng(371)

    def shaft(u, v):
        a = u * TAU
        yy = mix(LOW + 0.03, HIGH - 0.10, v)
        r = 0.0190 + 0.0045 * np.sin(v * 41) * np.sin(a * 2 + v * 17)
        return np.stack([r * np.cos(a) + 0.006 * np.sin(v * 9), yy, r * np.sin(a) + 0.005 * np.sin(v * 13)], -1)
    parts = [sheet('staff', IRON, shaft, 8, 16, flip=True, bone='weapon', crease=40), haft(LEATHER, -0.15, 0.15, radius=0.0215, rows=8)]
    parts.append(shard('staff-foot', IRON, (0, LOW + 0.10, 0), (0, -1, 0), 0.10, 0.022, 0.020, rng=rng, bone='weapon'))
    for at in (-0.55, 0.30, 0.48):
        parts.append(lathe('staff-knot', IRON, [(at - 0.030, 0.020), (at - 0.012, 0.034), (at + 0.016, 0.031), (at + 0.030, 0.020)], columns=7))
    # A claw of three uneven fingers.
    for x, way, tall in ((-0.020, (-0.95, 0.45, 0), 0.220), (0.022, (0.95, 0.38, 0), 0.180), (0.0, (0.1, 1, 0.1), 0.060)):
        parts.append(shard('staff-claw', IRON, (x, HIGH - 0.115, 0), way, tall, 0.028, 0.021, side=(0, 0, 1), rng=rng, bone='weapon'))
    parts.append(shard('staff-claw', IRON, (-0.190, HIGH - 0.030, 0), (-0.60, 1, 0), 0.165, 0.021, 0.017, side=(0, 0, 1), rng=rng, bone='weapon'))
    parts.append(column('staff-cup', ROCK, np.array([0, HIGH - 0.155, 0]), (0, 1, 0), 0.075, 0.034, rng, bone='weapon'))
    # The ring is broken into five uneven stones on a thread of fire.
    ring = []
    for a0, a1, wide in ((0.10, 1.15, 0.030), (1.23, 2.05, 0.024), (2.13, 3.32, 0.031), (3.40, 4.12, 0.023), (4.20, 5.28, 0.029)):
        ring.append(arc('ring', SLATE, a0, a1, WIDE - wide * 1.35, WIDE + wide * 1.35, 0.0165, 6, rough=lambda a, k: 0.006 * np.sin(a * 23 + k * 2), density=1.2))
    ring.append(arc('ring-thread', LAVA, 0, TAU, WIDE - 0.012, WIDE + 0.012, 0.0110, 36))
    ring += glyphs(o, LAVA, 9, 8, thick=0.0165)
    ring.append(solid('ring-heart', LAVA, [np.array(p) * 0.052 * rng.uniform(0.8, 1.2) for p in ((1, 0, 0), (-1, 0, 0), (0, 1.3, 0), (0, -1.3, 0), (0, 0, 1), (0, 0, -1), (0.6, 0.7, 0.5), (-0.6, -0.6, 0.5))], bone='ring'))
    parts += at_ring(ring)
    o.add([set_in(p, origin, across, ahead) for p in parts])


__all__ = ['build_ice', 'build_volcano']
