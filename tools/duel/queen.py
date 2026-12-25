"""The two queens: a slim harness like jewellery over a wide gown that trails on the floor,
a dagger in each hand, and a halo of floating splinters behind the head.

Ice, the First Frost: a gown like frosted glass, a crystal veil and a crown of icicles that grow upwards.
Volcano, the Rising Plume: dark cloth that glows at the hem and a crown of thin obsidian spires.
"""
import numpy as np

import ice
import volcano
from ice import CRYSTAL, EDGE, LEATHER, MAIL, STEEL, arm_hole, bell, blade_sheet, edged, neck_hole
from kit import coif, haft, helm, lathe, main_hand, net, off_hand, wrap
from mesh import crystal, ramp, shard, sheet, slabs, solid, unit
from outfit import TAU, Outfit, mix, set_in
from volcano import DARK, IRON, LAVA, ROCK, zigzag

OBSIDIAN = 'obsidian'
BLADE = 0.50
# The gown: where it begins, and how far its hem stands from the middle in front, beside and behind.
WAIST, HEM = 1.045, (0.40, 0.46, 0.72)


def both_hands(o, make):
    """The same dagger in each hand, mirrored."""
    for side, bone, hand in (('r', 'weapon', main_hand), ('l', 'shield', off_hand)):
        origin, across, ahead = hand(o)
        for part in make(bone, 1 if side == 'r' else -1):
            o.add(set_in(part, origin, across, ahead))


def shoulder_frame(o, side='l', rise=0.75):
    h = o.body.heads
    flip = np.array([-1.0 if side == 'r' else 1.0, 1, 1])
    joint = h['upperarm_l'] * flip
    axis = unit(h['lowerarm_l'] - h['upperarm_l']) * flip
    across = np.array([0.80, rise, 0.0]) * flip
    across = unit(across - (across @ axis) * axis)
    ahead = np.array([0, 0, 1.0]) - axis[2] * axis
    return joint, axis, across, unit(ahead - (ahead @ across) * across)


def gown(o, material, ornament, *, folds=13, depth=0.017, seed=0.0, hem=None, columns=78):
    """A bell from the waist to the floor that runs out into a train, and the net of bones that moves it."""
    front, side, back = HEM

    def place(u, v):
        a = np.asarray(u, float) * TAU - np.pi
        v = np.asarray(v, float)
        c, s = np.cos(a), np.sin(a)
        top = o.torso.point(a, np.full_like(a, o.y(WAIST)), 0.012)
        ahead = np.where(c > 0, front, 0.40 + (back - 0.40) * np.clip(-c, 0, 1) ** 2.0)
        floor = np.stack([side * s, 0 * a, ahead * c], -1)
        # Close over the hips, then wider and wider; the train lies flat for its last part.
        lies = 0.20 * np.clip(-c, 0, 1) ** 2.0
        k = 0.34 * v + 0.66 * v ** 1.9
        fall = np.clip(v / (1 - lies), 0, 1)
        p = top + (floor - top * [1, 0, 1]) * k[..., None]
        p[..., 1] = mix(WAIST, 0.030, fall)
        fold = np.sin(a * folds + seed + 0.7 * np.sin(a * 3 + seed)) + 0.35 * np.sin(a * folds * 2 + 1.1)
        out = np.stack([s, 0 * a, c], -1)
        return p + out * (depth * ramp(v, 0.02, 0.45) * (0.45 + 0.75 * v) * fold)[..., None]
    skin = net(o, 'gown', 'pelvis', place, 12, 6, closed=True)
    part = sheet('gown', material, place, columns, 18, flip=True, bone=skin, crease=180, ornament=ornament, density=0.72)
    if hem:
        part.clip(hem)
    o.add(part)
    return place, skin


def over_gown(o, name, material, place, skin, inside, *, off=0.010, columns=30, rows=14, span=(0, 1, 0, 1), **options):
    """Something sewn on the gown: inside(p) > 0 keeps cloth. It moves exactly as the gown does."""
    u0, u1, v0, v1 = span

    def raised(u, v):
        u, v = mix(u0, u1, u), mix(v0, v1, v)
        p = place(u, v)
        a = u * TAU - np.pi
        return p + np.stack([np.sin(a), 0.35 + 0 * a, np.cos(a)], -1) * off
    part = sheet(name, material, raised, columns, rows, flip=True, bone=skin, crease=180, **options)
    if inside:
        part.clip(inside)
    o.add(part)
    return part


def under_gown(o):
    """Nobody sees what is under a gown but her boots and calves."""
    for part in o.parts:
        if part.name == 'trousers':
            part.faces = [f for f in part.faces if part.verts[list(f), 1].max() < 0.72]
            part.compact()


def halo(o, make, count, radius, *, half=128, middle=(0, 1.70, -0.235)):
    """Splinters that float in a half circle behind her head; two bones let them sway against each other."""
    middle = np.array(middle)
    o.body.add_bone('halo', 'spine_03', middle, middle + [0, 0.2, 0])
    o.body.add_bone('halotwin', 'spine_03', middle, middle + [0, 0.2, 0])
    for k in range(count):
        a = np.radians(mix(-half, half, k / (count - 1)))
        out = np.array([np.sin(a), np.cos(a), 0])
        o.add(make(k, a, middle + out * radius, out, 'halo' if k % 2 == 0 else 'halotwin'))


def over_back(a, height):
    """Room for the shirt over the shoulder blades."""
    return 0.012 * ramp(-np.cos(a), -0.25, 0.35) * ramp(height, 1.30, 1.42)


def low_waist(o):
    """No cloth under the plates of the waist and flanks, where a bend would push it through."""
    arm = arm_hole(o, 0.080)
    for part in o.parts:
        if part.name == 'trousers':
            hidden = part.verts[:, 1] > 1.085
        elif part.name == 'sleeves':
            hidden = (part.verts[:, 1] < 1.36) & (arm(part.verts) > 0) & (np.abs(part.verts[:, 0]) < 0.22)
        else:
            continue
        part.faces = [f for f in part.faces if not hidden[list(f)].any()]
        part.compact()


# ---------- Ice ----------

def build_ice(body):
    o = Outfit(body, 207)
    main_hand(o)
    off_hand(o)
    o.undersuit(ice.CLOTH, LEATHER)
    low_waist(o)
    o.face()
    ice_chest(o)
    ice_waist(o)
    ice_shoulders(o)
    ice.arms(o)
    o.boots(LEATHER, LEATHER, 0.34)
    under_gown(o)
    ice_head(o)
    ice_halo(o)
    ice_daggers(o)
    return o


def ice_chest(o):
    y = o.y

    def shape(angle, t):
        height = t * 0.67 + 0.95
        front = np.clip(np.cos(angle), 0, 1)
        flutes = 0.0045 * np.abs(np.sin(angle * 7)) * ramp(height, 1.16, 1.30) * ramp(height, 1.50, 1.42)
        return 0.015 + 0.010 * bell(height, 1.37, 0.10) * front ** 1.2 + 0.010 * np.exp(-np.abs(wrap(angle)) / 0.14) + flutes + over_back(angle, height)

    holes = arm_hole(o, 0.080)
    plate = o.plate('breastplate', STEEL, o.torso, (-180, 180), (y(1.125), y(1.555)), shape, 42, 13, bone=lambda p: {'spine_03': ramp(p[:, 1], 1.16, 1.24), 'spine_02': 1 - ramp(p[:, 1], 1.16, 1.24)}, ornament='ice-queen-chest', density=1.3)
    plate.clip(lambda p: np.minimum(holes(p.verts), neck_hole(p.verts, 0.096, 0.074)))
    # It ends in a long point in front, like the keel of a sledge.
    plate.clip(lambda p: p.verts[:, 1] - 1.180 + 0.055 * np.exp(-np.abs(wrap(p.param[:, 0] * TAU - np.pi)) / 0.32))
    edged(o, plate)

    # Two wings of steel sweep from the breastbone up to the shoulders.
    for k, (low, high, lift) in enumerate(((1.30, 1.425, 0.008), (1.365, 1.490, 0.015))):
        wing = o.plate(f'wing-{k}', STEEL, o.torso, (-78, 78), (y(low - 0.03), y(high + 0.05)), lambda a, t, lift=lift: shape(a, t) + lift, 30, 6, bone='spine_03', ornament='ice-petal')

        def sweep(p, low=low, high=high):
            a = np.abs(p.param[:, 0] - 0.5) * 2
            return np.minimum(p.verts[:, 1] - low - (high - low) * a ** 0.8, low + 0.052 + (high - low) * a ** 0.9 + 0.028 * np.exp(-a / 0.10) - p.verts[:, 1])
        wing.clip(sweep)
        wing.clip(lambda p: np.minimum(holes(p.verts) - 0.003, 0.985 - np.abs(p.param[:, 0] - 0.5) * 2))
        edged(o, wing, rim=0.005, width=0.005, height=0.0025)

    heart = o.torso.point(np.array(0.0), np.array(y(1.355)), 0.036)
    o.add(solid('gem', CRYSTAL, [heart + np.array(v) for v in ((0, 0.040, 0), (0.014, 0.012, 0), (-0.014, 0.012, 0), (0, -0.062, 0), (0, 0.008, 0.017))], bone='spine_03'))

    # A tall collar that opens like a cup round the throat.
    def collar(u, v):
        a = u * TAU - np.pi
        r = np.interp(v, [0, 0.35, 1], [0.112, 0.080, 0.106])
        front = np.clip(np.cos(a), 0, 1)
        top = 1.632 + 0.030 * np.abs(np.sin(a)) + 0.045 * np.clip(-np.cos(a), 0, 1) - 0.020 * front ** 2
        yy = mix(1.520 - 0.020 * front, top, v)
        return np.stack([1.02 * r * np.sin(a), yy, 0.004 + 0.012 * v + r * np.cos(a)], -1)
    part = sheet('collar', STEEL, collar, 32, 6, bone=lambda p: {'spine_03': 1 - 0.5 * ramp(p[:, 1], 1.56, 1.63), 'neck_01': 0.5 * ramp(p[:, 1], 1.56, 1.63)}, density=1.2, ornament='ice-crown')
    part.clip(lambda p: 1 - 0.18 * np.abs(np.sin(p.param[:, 0] * TAU * 4)) - p.param[:, 1])
    edged(o, part, rim=0.005, width=0.005, height=0.0025)


def ice_waist(o):
    y = o.y
    lame = o.plate('lame', STEEL, o.torso, (-180, 180), (y(1.075), y(1.205)), lambda a, t: 0.010 + 0.010 * ramp(-np.cos(a), -0.4, 0.3), 30, 2, bone='spine_01')
    edged(o, lame, rim=0.004, width=0.004, height=0.002)
    place, skin = gown(o, 'frostglass', 'ice-gown', seed=0.4, hem=lambda p: 1 - 0.035 * np.abs(np.sin(p.param[:, 0] * TAU * 9)) - p.param[:, 1])

    # A long blue panel in front, and steel lace along the hem.
    panel = over_gown(o, 'panel', ice.CLOTH, place, skin, lambda p: 0.93 - 0.10 * np.abs(2 * p.param[:, 0] - 1) - p.param[:, 1], span=(0.445, 0.555, 0.02, 1), columns=8, rows=16, ornament='ice-coat', density=1.0)
    for band in panel.trim(0.009, 0.004, EDGE, only=lambda q: q[1] < 1.0, crease=180):
        band.bone = skin
        o.add(band)

    # A girdle of small steel leaves, longest over the hips.
    count = 14
    for k in range(count):
        a0 = (k + 0.5) / count * TAU - np.pi
        long = 0.125 + 0.075 * abs(np.sin(a0)) ** 2

        def petal(u, v, a0=a0, long=long):
            half = 0.30 * np.sin(np.pi * np.clip(0.26 + 0.74 * v, 0, 1)) ** 0.8
            a = a0 + (2 * u - 1) * half
            p = place((a + np.pi) / TAU % 1.0, 0 * a + 0.0)
            q = place((a + np.pi) / TAU % 1.0, 0 * a + long * v)
            out = np.stack([np.sin(a), 0 * a, np.cos(a)], -1)
            w = p + (q - p) * [1, 0, 1] + out * (0.016 + 0.016 * v + 0.006 * np.exp(-np.abs(2 * u - 1) / 0.25))[..., None]
            w[..., 1] = 1.070 - long * v
            return w
        edged(o, sheet('petal', STEEL, petal, 5, 4, flip=True, bone='pelvis', ornament='ice-leaf', crease=30), rim=0.004, width=0.004, height=0.002)

    def girdle(a, t):
        return 0.030 + 0.003 * np.cos(a * 2)
    belt = o.plate('belt', EDGE, o.torso, (-180, 180), (y(1.050), y(1.088)), girdle, 32, 1, bone='pelvis', ornament='belt')
    edged(o, belt, rim=0.010, width=0.005, height=0.003)
    front = o.torso.point(np.array(0.0), np.array(y(1.065)), 0.036)
    o.add(solid('buckle', EDGE, [front + np.array([x * k, yy * k, z]) for k, z in ((1, 0), (0.70, 0.012)) for x, yy in ((0, 0.046), (0.036, 0.018), (0.028, -0.026), (0, -0.080), (-0.028, -0.026), (-0.036, 0.018))], bone='pelvis'))
    o.add(solid('gem', CRYSTAL, [front + np.array(v) for v in ((0, 0.024, 0.010), (0.014, 0.004, 0.010), (0, -0.050, 0.010), (-0.014, 0.004, 0.010), (0, -0.004, 0.026))], bone='pelvis'))


def ice_shoulders(o):
    joint, axis, across, ahead = shoulder_frame(o)
    # Three narrow leaves that lie close to the arm, and one crystal.
    layers = ((-0.066, 0.075, 0.090, 96, 0.008, 'pauldron_l'), (0.040, 0.120, 0.078, 86, 0.010, 'pauldron_l'), (0.090, 0.165, 0.071, 78, 0.012, 'upperarm_l'))
    for k, (s0, s1, radius, half, flare, bone) in enumerate(layers):
        def place(u, v):
            a, s = np.radians(mix(-half, half, u)), mix(s0, s1, v)
            crown = np.sqrt(np.clip(1 - np.clip(1 - v / 0.6, 0, 1) ** 2.2 * 0.92, 0.02, 1)) if k == 0 else 1.0
            r = radius * crown + flare * v ** 2 + 0.008 * np.exp(-np.abs(a) / 0.16)
            return joint + s[..., None] * axis + (r * np.cos(a))[..., None] * across + (r * 1.06 * np.sin(a))[..., None] * ahead
        part = sheet(f'pauldron-{k}', STEEL, place, 16, 6 if k == 0 else 4, bone=bone, mirror=True, ornament='ice-pauldron')
        part.clip(lambda p: 1 - p.param[:, 1] - 0.62 * np.abs(2 * p.param[:, 0] - 1) ** 0.9)
        edged(o, part, rim=0.004, width=0.004, height=0.002)

    # The high collar: a fan of steel leaves behind the neck, open in front.
    def fan(u, v):
        a = np.radians(mix(-126, 126, u)) + np.pi
        r = 0.098 + 0.105 * v ** 1.2
        lift = 0.155 + 0.050 * np.clip(-np.cos(a), 0, 1)
        return np.stack([1.10 * r * np.sin(a), 1.530 + lift * v, -0.012 - 0.018 * v + r * np.cos(a)], -1)
    part = sheet('collar-fan', STEEL, fan, 44, 5, flip=True, bone='spine_03', ornament='ice-crown', density=1.2)
    part.clip(lambda p: 0.66 + 0.34 * np.abs(np.sin(p.param[:, 0] * np.pi * 7)) ** 0.7 - p.param[:, 1])
    edged(o, part, rim=0.004, width=0.005, height=0.0025)


def ice_head(o):
    coif(o, MAIL)

    def brow(a, b):
        """A diadem of plate: a point over the nose, and long blades down the cheeks."""
        low = 15 - 13 * np.exp(-(a / 9)) + 0.10 * a
        cheek = np.where(a > 50, b - np.interp(a, [50, 58, 74, 90, 110], [-32, -40, -22, 6, 18]), -60)
        return np.maximum(b - low, np.minimum(cheek, 200)) / 60

    helm(o, STEEL, lambda a, b: 0.027 + 0.007 * np.exp(-a / 7) * ramp(b, -4, 14) + 0.008 * bell(b, 17, 7) + 0.008 * bell(a, 62, 14) * ramp(b, 5, -25), brow, lambda a: np.interp(a, [0, 40, 60, 100, 180], [-20, -44, -44, -10, 4]), columns=48, rows=16, ornament='ice-helm', trim=EDGE, rim=0.006)

    # The crown: a narrow ring of icicles that grow upwards, the longest over the brow.
    rng = np.random.default_rng(88)

    def base(u, v):
        a = u * TAU - np.pi
        p = o.head.point(a, np.radians(np.interp(v, [0, 1], [24, 40])) + 0 * a, 0.034)
        return p + np.stack([0 * a, 0.020 * v, 0 * a], -1)
    hoop = sheet('crown', STEEL, base, 48, 3, bone='head', density=1.7, ornament='ice-crown')
    hoop.clip(lambda p: 1 - 0.30 * np.abs(np.sin((p.param[:, 0] - 0.5) * np.pi * 11)) - p.param[:, 1])
    edged(o, hoop, rim=0.007, width=0.005, height=0.003)
    middle = o.head.middle
    count = 13
    for k in range(count):
        a = wrap(np.array(k / count * TAU))
        front = 0.5 + 0.5 * np.cos(a)
        foot = o.head.point(np.array(a), np.radians(np.array(36.0)), 0.026)
        tall = (0.120 + 0.275 * front ** 1.8) * (1.0 if k % 2 == 0 else 0.66)
        way = unit([0.10 * np.sin(a), 1.0, -0.10 + 0.05 * np.cos(a)])
        o.add(crystal('icicle', CRYSTAL, foot - way * 0.02, way, tall, 0.0130, depth=0.0085, shoulder=0.42, side=unit(np.cross(way, (np.sin(a), 0, np.cos(a)))), rng=rng, bone='head', density=1.2))
    gem = o.head.point(np.array(0.0), np.radians(np.array(17.0)), 0.044)
    o.add(solid('gem', CRYSTAL, [gem + np.array(v) for v in ((0, 0.022, -0.004), (0.010, 0.002, 0), (-0.010, 0.002, 0), (0, -0.030, 0.0), (0, 0, 0.012))], bone='head'))

    # The veil: strips of thin crystal from the back of the crown down to the waist.
    def veil(u, v):
        x = mix(-1, 1, np.asarray(u, float))
        v = np.asarray(v, float)
        a = np.pi + x * 1.25
        r = 0.120 + 0.030 * ramp(v, 0.0, 0.25) + 0.115 * v
        yy = mix(middle[1] + 0.075, 1.060, v)
        return np.stack([r * np.sin(a) * (1 + 0.35 * v), yy, middle[2] - 0.050 - 0.105 * ramp(v, 0.10, 0.45) + r * np.cos(a) * (1 - 0.35 * v)], -1)
    skin = net(o, 'veil', 'head', veil, 5, 5)
    strips = sheet('veil', 'frostglass', veil, 40, 12, flip=True, bone=skin, crease=180, ornament='ice-veil', density=0.8)
    strips.clip(lambda p: np.abs(np.sin(p.param[:, 0] * np.pi * 5)) - 0.10 - 0.55 * ramp(p.param[:, 1], 0.55, 1.0) - 0.30 * ramp(p.param[:, 1], 0.92, 1.0))
    o.add(strips)


def ice_halo(o):
    rng = np.random.default_rng(41)

    def make(k, a, at, out, bone):
        long = (0.205 if k % 2 == 0 else 0.120) * (1 - 0.22 * abs(a) / 2.2)
        return crystal('halo-shard', CRYSTAL, at - out * long * 0.35, out, long, 0.0215 if k % 2 == 0 else 0.016, depth=0.0095, shoulder=0.50, side=(np.cos(a), -np.sin(a), 0), rng=rng, bone=bone, density=1.2)
    halo(o, make, 15, 0.335)


def ice_daggers(o):
    def make(bone, s):
        rng = np.random.default_rng(17)
        rows = [0, 0.06, 0.16, 0.36, 0.56, 0.76, 0.90, 1]

        def outline(v):
            w = np.interp(v, [0, 0.06, 0.20, 0.44, 0.76, 0.92, 1.0], [0.011, 0.013, 0.024, 0.032, 0.020, 0.009, 0.0006])
            return mix(0.072, BLADE, v), -w, w
        yield haft(LEATHER, -0.062, 0.058, radius=0.0135, rows=6, bone=bone)
        yield blade_sheet('blade', CRYSTAL, outline, lambda v: np.interp(v, [0, 0.8, 1], [0.0085, 0.0055, 0.0004]), rows=rows, bone=bone, density=1.3)
        # A rib of steel holds the ice, open like a leaf round its stem.
        yield solid('rib', EDGE, [(x, yy, z) for yy, w in ((0.060, 0.010), (0.250, 0.0045), (0.330, 0.001)) for x in (-w, w) for z in (-0.0105, 0.0105)], bone=bone, density=1.2)
        yield solid('guard', STEEL, [(x, yy, z) for x, yy in ((-0.062, 0.092), (-0.022, 0.058), (0.022, 0.058), (0.062, 0.092), (0.018, 0.080), (-0.018, 0.080)) for z in (-0.009, 0.009)] + [(0, 0.070, 0.016), (0, 0.070, -0.016)], bone=bone)
        yield lathe('ferrule', EDGE, [(-0.078, 0.008), (-0.074, 0.017), (-0.062, 0.017), (-0.058, 0.013)], bone=bone, columns=8)
        yield crystal('pommel', CRYSTAL, (0, -0.074, 0), (0, -1, 0), 0.042, 0.013, rng=rng, bone=bone)
    both_hands(o, make)


# ---------- Volcano ----------

def build_volcano(body):
    o = Outfit(body, 223)
    main_hand(o)
    off_hand(o)
    o.undersuit(DARK, LEATHER)
    low_waist(o)
    o.face()
    volcano_chest(o)
    volcano_waist(o)
    volcano_shoulders(o)
    volcano.arms(o)
    o.boots(LEATHER, LEATHER, 0.34)
    under_gown(o)
    volcano_head(o)
    volcano_halo(o)
    volcano_daggers(o)
    return o


def volcano_chest(o):
    y = o.y

    def shape(a, t):
        height = t * 0.67 + 0.95
        return 0.014 + 0.010 * bell(height, 1.37, 0.10) * np.clip(np.cos(a), 0, 1) ** 1.2 + 0.006 * np.exp(-np.abs(wrap(a)) / 0.2) + over_back(a, height)

    holes = arm_hole(o, 0.080)
    plate = o.plate('breastplate', IRON, o.torso, (-180, 180), (y(1.115), y(1.550)), shape, 42, 12, bone=lambda p: {'spine_03': ramp(p[:, 1], 1.16, 1.24), 'spine_02': 1 - ramp(p[:, 1], 1.16, 1.24)}, ornament='volcano-queen-chest', density=1.3)
    plate.clip(lambda p: np.minimum(holes(p.verts), neck_hole(p.verts, 0.096, 0.074)))
    plate.clip(lambda p: p.verts[:, 1] - 1.130 - 0.050 * zigzag(p.param[:, 0], 231, 9))
    edged(o, plate, rim=0.007, trim=None)

    # Stone has grown over one half of it, from the right shoulder down to the left hip.
    def across(p):
        return p[:, 1] - 1.375 + 0.62 * p[:, 0] - 0.030 * np.sin(p[:, 0] * 46)

    def surface(u, v):
        a, t = mix(-np.pi, np.pi, u), mix(y(1.135), y(1.545), v)
        return o.torso.point(a, t, shape(a, t) + 0.006)
    glow = o.plate('chest-glow', LAVA, o.torso, (-180, 180), (y(1.135), y(1.545)), lambda a, t: shape(a, t) + 0.005, 30, 9, bone='spine_03')
    glow.clip(lambda p: np.minimum(np.minimum(holes(p.verts) - 0.016, neck_hole(p.verts, 0.100, 0.078) - 0.034), across(p.verts) - 0.030))
    o.add(glow)

    def keep(p, u, v):
        q = p[None]
        return holes(q)[0] > 0.010 and neck_hole(q, 0.100, 0.078)[0] > 0.006 and across(q)[0] > 0.012
    o.add(slabs('chest-slabs', ROCK, surface, (0.92, 0.41), 58, 0.015, np.random.default_rng(92), gap=0.0050, keep=keep, bone='spine_03', density=1.1))

    def cowl(u, v):
        a = u * TAU - np.pi
        r = np.interp(v, [0, 0.4, 1], [0.086, 0.100, 0.150]) + 0.006 * np.sin(v * 14 + 2 * np.cos(a))
        yy = np.interp(v, [0, 0.4, 1], [1.660, 1.605, 1.555]) - 0.030 * np.clip(np.cos(a), 0, 1) * v
        return np.stack([1.08 * r * np.sin(a), yy, 0.018 - 0.022 * v + r * 0.90 * np.cos(a)], -1)
    wrapped = sheet('cowl', volcano.CLOTH, cowl, 28, 6, flip=True, bone=lambda p: {'spine_03': 1 - ramp(p[:, 1], 1.57, 1.65), 'neck_01': ramp(p[:, 1], 1.57, 1.65)}, crease=180, ornament='volcano-hood')
    wrapped.clip(lambda p: 1 - 0.20 * zigzag(p.param[:, 0], 291, 10) - p.param[:, 1])
    o.add(wrapped)


def volcano_waist(o):
    y = o.y
    lame = o.plate('lame', IRON, o.torso, (-180, 180), (y(1.065), y(1.200)), lambda a, t: 0.010 + 0.010 * ramp(-np.cos(a), -0.4, 0.3), 30, 3, bone='spine_01')
    edged(o, lame, rim=0.005, trim=None)

    def torn(p):
        return 1 - 0.060 * zigzag(p.param[:, 0], 277, 26) - p.param[:, 1]
    place, skin = gown(o, 'embercloth', 'volcano-gown', folds=11, depth=0.021, seed=2.0, hem=torn)

    # A darker cloth over it, open in front and cut in long points, lined with iron.
    def points(p):
        u, v = p.param[:, 0], p.param[:, 1]
        return np.minimum(np.abs(u - 0.5) - 0.030 - 0.105 * v, 0.88 - 0.34 * np.abs(np.sin(u * np.pi * 7)) ** 0.8 - v)
    over = over_gown(o, 'overgown', 'charcloth', place, skin, points, span=(0, 1, 0.0, 0.86), off=0.012, columns=64, rows=12, ornament='volcano-queen-skirt', density=0.8)
    for band in over.trim(0.008, 0.004, IRON, only=lambda q: q[1] < 1.0, crease=180):
        band.bone = skin
        o.add(band)

    # A girdle that is a row of splinters, longest over the hips.
    rng = np.random.default_rng(96)
    count = 17
    for k in range(count):
        a = (k + 0.5) / count * TAU - np.pi
        long = 0.105 + 0.085 * abs(np.sin(a)) ** 2 + (0.05 if k == count // 2 else 0)
        foot = place(np.array((a + np.pi) / TAU), np.array(0.0)) + np.array([np.sin(a), 0, np.cos(a)]) * 0.022
        o.add(shard('splinter', OBSIDIAN if k % 2 == 0 else IRON, foot, unit([np.sin(a) * 0.42, -1.0, np.cos(a) * 0.42]), long, 0.027, 0.012, side=(np.cos(a), 0, -np.sin(a)), rng=rng, bone='pelvis'))
    belt = o.plate('belt', IRON, o.torso, (-180, 180), (y(1.046), y(1.086)), lambda a, t: 0.032, 30, 1, bone='pelvis', ornament='volcano-crown')
    edged(o, belt, rim=0.010, trim=None)


def volcano_shoulders(o):
    for side in 'lr':
        joint, axis, across, ahead = shoulder_frame(o, side)
        for k, (s0, s1, radius) in enumerate(((-0.066, 0.070, 0.091), (0.045, 0.118, 0.079), (0.092, 0.160, 0.071))):
            def lame(u, v):
                a, s = np.radians(mix(-100, 100, u)), mix(s0, s1, v)
                r = radius * (np.sqrt(np.clip(1 - np.clip(1 - v, 0, 1) ** 2.2 * 0.92, 0.02, 1)) if k == 0 else 1.0) + 0.010 * v
                return joint + s[..., None] * axis + (r * np.cos(a))[..., None] * across + (r * 1.05 * np.sin(a))[..., None] * ahead
            part = sheet('shoulder-iron', IRON, lame, 14, 6 if k == 0 else 3, flip=side == 'r', bone=f'pauldron_{side}' if k < 2 else f'upperarm_{side}', ornament='volcano-plate')
            part.clip(lambda p, k=k: 1 - 0.50 * np.abs(2 * p.param[:, 0] - 1) - 0.12 * zigzag(p.param[:, 0], 260 + k, 6) - p.param[:, 1])
            edged(o, part, rim=0.006, trim=None)

    # The high collar: upright splinters round the back of the neck, thin as fingers.
    rng = np.random.default_rng(95)
    for k in range(13):
        a = np.pi + np.radians(mix(-118, 118, k / 12))
        out = np.array([np.sin(a), 0, np.cos(a)])
        foot = np.array([0, 1.515, -0.020]) + out * [0.122, 0, 0.108]
        tall = (0.150 + 0.090 * max(0, -np.cos(a)) ** 1.5) * (1.0 if k % 2 == 0 else 0.80)
        o.add(shard('collar-shard', OBSIDIAN, foot, unit(out * 0.52 + [0, 1.0, 0]), tall, 0.030, 0.010, side=np.cross(out, (0, 1, 0)), rng=rng, bend=-0.05, bone='spine_03'))


def volcano_head(o):
    coif(o, DARK)

    def brow(a, b):
        low = 13 - 15 * np.exp(-(a / 8)) + 0.16 * a
        cheek = np.where(a > 40, b - np.interp(a, [40, 48, 66, 84, 110], [-22, -46, -34, -16, 0]), -60)
        return np.maximum(b - low, cheek) / 60
    helm(o, IRON, lambda a, b: 0.026 + 0.010 * np.exp(-a / 8) * ramp(b, -8, 12) + 0.010 * bell(b, 15, 6) + 0.010 * bell(a, 56, 12) * ramp(b, 5, -30), brow, lambda a: np.interp(a, [0, 40, 60, 100, 180], [-20, -50, -50, -30, -30]), columns=46, rows=15, ornament='volcano-helm', rim=0.008, crease=26)

    # The crown: thin spires of obsidian that lean on each other and close towards the top.
    middle = o.head.middle
    rng = np.random.default_rng(97)
    count = 15
    for k in range(count):
        a = k / count * TAU
        out = np.array([np.sin(a), 0, np.cos(a)])
        front = 0.5 + 0.5 * np.cos(a)
        foot = middle + out * [0.094, 0, 0.108] + np.array([0, 0.088, -0.008])
        size = (0.175 + 0.215 * front ** 1.5) * (1.0 if k % 2 == 0 else 0.62)
        way = unit(np.array([0, 1.0, -0.04]) - out * 0.10)
        o.add(shard('spire', OBSIDIAN, foot, way, size, 0.0185, 0.0110, side=unit(np.cross(out, (0, 1, 0))), rng=rng, bend=-0.03, bone='head', density=1.2))

    def ember(u, v):
        a = u * TAU
        r = np.interp(v, [0, 0.55, 1], [0.086, 0.060, 0.004])
        return middle + np.stack([np.sin(a) * r, mix(0.075, 0.170, v), np.cos(a) * r - 0.010], -1)
    o.add(sheet('ember-core', LAVA, ember, 12, 5, flip=True, bone='head', density=1.2))

    def band(u, v):
        a = u * TAU - np.pi
        return o.head.point(a, np.radians(mix(17.0, 33.0, v)) + 0 * a, 0.036 + 0.004 * np.sin(v * np.pi))
    hoop = sheet('crown', IRON, band, 36, 2, bone='head', density=1.5, ornament='volcano-crown')
    hoop.clip(lambda p: np.minimum(1 - 0.30 * zigzag(p.param[:, 0], 271, 13) - p.param[:, 1], p.param[:, 1] - 0.10 * zigzag(p.param[:, 0], 272, 9)))
    edged(o, hoop, rim=0.007, trim=None)


def volcano_halo(o):
    rng = np.random.default_rng(43)

    def make(k, a, at, out, bone):
        # Embers: glowing drops in two rows that rise like flames, not a wheel of spokes.
        far = 0.045 if k % 2 else -0.030
        long = 0.105 if k % 2 else 0.150
        way = unit(out * 0.55 + np.array([0, 0.85, 0]))
        return shard('halo-ember', LAVA if k % 2 == 0 else OBSIDIAN, at + out * far - way * long * 0.4, way, long, 0.026 if k % 2 == 0 else 0.021, 0.014, side=np.cross(way, (0, 0, 1)), rng=rng, bone=bone, density=1.2)
    halo(o, make, 19, 0.330, half=122)


def volcano_daggers(o):
    def make(bone, s):
        rng = np.random.default_rng(19)
        rows = [0, 0.08, 0.2, 0.34, 0.48, 0.62, 0.76, 0.88, 1]

        def outline(v):
            # Bent forward like a claw; the outer edge is chipped.
            bend = 0.085 * v ** 2.2 - 0.022 * np.sin(v * np.pi)
            w = np.interp(v, [0, 0.08, 0.34, 0.62, 0.88, 1.0], [0.013, 0.019, 0.027, 0.025, 0.014, 0.0006])
            return mix(0.066, BLADE, v), bend - w * (1 + 0.16 * np.sin(v * 33)), bend + w
        yield haft(LEATHER, -0.062, 0.058, radius=0.0138, rows=6, bone=bone)
        yield blade_sheet('blade', OBSIDIAN, outline, lambda v: np.interp(v, [0, 0.8, 1], [0.0100, 0.0065, 0.0005]), rows=rows, bone=bone, density=1.3)
        # A vein of fire along the back of the blade.
        yield solid('core', LAVA, [(x, yy, z) for x, yy, w in ((-0.012, 0.070, 0.006), (-0.022, 0.190, 0.005), (-0.010, 0.330, 0.002)) for z in (-0.0118, 0.0118) for x in (x - w, x + w)], bone=bone, density=1.2)
        yield solid('guard', IRON, [(x, yy, z) for x, yy in ((-0.040, 0.046), (-0.052, 0.074), (0.030, 0.084), (0.058, 0.062), (0.020, 0.048)) for z in (-0.012, 0.012)], bone=bone)
        yield shard('spur', OBSIDIAN, (0.040, 0.066, 0), (1, 0.75, 0), 0.052, 0.014, 0.010, side=(0, 0, 1), rng=rng, bone=bone)
        yield lathe('ferrule', IRON, [(-0.080, 0.009), (-0.076, 0.018), (-0.060, 0.018), (-0.056, 0.013)], bone=bone, columns=8)
        yield shard('pommel', ROCK, (0, -0.074, 0), (0.2, -1, 0), 0.050, 0.017, 0.014, side=(1, 0, 0), rng=rng, bone=bone)
    both_hands(o, make)


__all__ = ['build_ice', 'build_volcano']
