"""The two queens: tall, quick and fully armoured, with a dagger in each hand.

Ice, the First Frost: a narrow fluted harness, a mail coif, a fan of long thin
ice blades over the brow and a coat that opens over the legs and trails behind.
Volcano, the Rising Plume: iron and stone on one side only, a spire of twisted
black splinters like smoke that turned to glass, and a skirt torn into ribbons.
"""
import numpy as np

import ice
import volcano
from ice import CRYSTAL, EDGE, LEATHER, MAIL, STEEL, arm_hole, bell, blade_sheet, edged, neck_hole
from kit import coif, haft, helm, lathe, main_hand, net, off_hand, skirt_shape, wrap
from mesh import crystal, ramp, shard, sheet, slabs, solid, unit
from outfit import TAU, Outfit, mix, set_in
from volcano import DARK, IRON, LAVA, ROCK, zigzag

OBSIDIAN = 'obsidian'
BLADE = 0.50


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


def leaf(o, name, material, middle, half, top, long, *, lift=0.040, flare=0.045, columns=8, rows=7, mirror=True, bone='tasset_l', ornament=None, sharp=1.25, keel=0.010):
    """A long pointed plate that hangs from the hip. middle and half in degrees, top and long along the thigh."""
    def place(u, v):
        a = np.radians(middle + half * (2 * u - 1) * (1 - 0.35 * v))
        return o.thigh.point(a, top + long * v, lift + flare * v + keel * np.exp(-np.abs(2 * u - 1) / 0.22))
    part = sheet(name, material, place, columns, rows, bone=bone, mirror=mirror, ornament=ornament, crease=30)
    part.clip(lambda p: 1 - ramp(p.param[:, 1], 0.45, 1.0) ** sharp - np.abs(2 * p.param[:, 0] - 1) - 0.0)
    return part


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
    ice.legs(o)
    ice_head(o)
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
    for k, (low, high, bone) in enumerate(((1.085, 1.205, 'spine_01'), (1.035, 1.105, 'pelvis'))):
        lame = o.plate('lame', STEEL, o.torso, (-180, 180), (y(low), y(high)), lambda a, t, k=k, low=low: 0.009 + 0.006 * k + 0.010 * ramp(-np.cos(a), -0.4, 0.3) + 0.012 * ramp(t * 0.67 + 0.95, low + 0.03, low), 30, 2, bone=bone)
        lame.clip(lambda p, low=low: p.verts[:, 1] - low - 0.012 + 0.018 * np.exp(-np.abs(wrap(p.param[:, 0] * TAU - np.pi)) / 0.4))
        edged(o, lame, rim=0.004, width=0.004, height=0.002, only=lambda q, low=low: q[1] < low + 0.03)

    # A girdle that sits low on the hips.
    def girdle(a, t):
        return 0.034 + 0.004 * np.cos(a * 2)
    belt = o.plate('belt', LEATHER, o.torso, (-180, 180), (y(0.982), y(1.040)), girdle, 32, 1, bone='pelvis', ornament='belt')
    edged(o, belt, rim=0.012, width=0.006, height=0.003)
    front = o.torso.point(np.array(0.0), np.array(y(1.005)), 0.038)
    o.add(solid('buckle', EDGE, [front + np.array([x * k, yy * k, z]) for k, z in ((1, 0), (0.70, 0.012)) for x, yy in ((0, 0.052), (0.040, 0.020), (0.030, -0.030), (0, -0.095), (-0.030, -0.030), (-0.040, 0.020))], bone='pelvis'))
    o.add(solid('gem', CRYSTAL, [front + np.array(v) for v in ((0, 0.026, 0.010), (0.015, 0.004, 0.010), (0, -0.056, 0.010), (-0.015, 0.004, 0.010), (0, -0.004, 0.026))], bone='pelvis'))

    # The coat: open over both legs, cut high in front and trailing behind.
    def low(a):
        return 0.115 + 0.50 * np.clip(np.cos(a), 0, 1) ** 1.3 + 0.05 * np.abs(np.sin(a))
    place = skirt_shape(o, 1.005, low, start=0.020, flare=0.085, folds=8, early=0.032, depth=0.014, legs=0.030)
    skin = net(o, 'skirt', 'pelvis', place, 9, 4, closed=True)
    coat = sheet('coat', ice.CLOTH, place, 54, 9, flip=True, bone=skin, crease=180, ornament='ice-coat', density=0.85)
    coat.clip(lambda p: np.abs(p.param[:, 0] - 0.5) - 0.075 - 0.040 * p.param[:, 1])
    coat.clip(lambda p: 1 - 0.12 * np.abs(np.sin(p.param[:, 0] * TAU * 7)) - p.param[:, 1])
    o.add(coat)
    for band in coat.trim(0.010, 0.004, EDGE, only=lambda q: q[1] < 0.90, crease=180):
        band.bone = skin
        o.add(band)

    # Long leaves of steel over the hips.
    for name, middle, half, top, long, lift in (('petal-back', -128, 26, 0.02, 0.56, 0.050), ('petal-side', -84, 27, 0.00, 0.74, 0.060), ('petal-front', -38, 25, 0.02, 0.56, 0.050)):
        edged(o, leaf(o, name, STEEL, middle, half, top, long, lift=lift, ornament='ice-tasset'), rim=0.005, width=0.005, height=0.0025)


def ice_shoulders(o):
    joint, axis, across, ahead = shoulder_frame(o)
    # Three leaves, one over the other; the points stand off the arm like wing feathers.
    layers = ((-0.070, 0.098, 0.105, 104, 0.020, 'pauldron_l'), (0.030, 0.145, 0.094, 92, 0.026, 'pauldron_l'), (0.085, 0.205, 0.084, 84, 0.030, 'upperarm_l'))
    for k, (s0, s1, radius, half, flare, bone) in enumerate(layers):
        def place(u, v):
            a, s = np.radians(mix(-half, half, u)), mix(s0, s1, v)
            crown = np.sqrt(np.clip(1 - np.clip(1 - v / 0.6, 0, 1) ** 2.2 * 0.92, 0.02, 1)) if k == 0 else 1.0
            r = radius * crown + flare * v ** 2 + 0.010 * np.exp(-np.abs(a) / 0.16)
            return joint + s[..., None] * axis + (r * np.cos(a))[..., None] * across + (r * 1.06 * np.sin(a))[..., None] * ahead
        part = sheet(f'pauldron-{k}', STEEL, place, 16, 6 if k == 0 else 4, bone=bone, mirror=True, ornament='ice-pauldron')
        part.clip(lambda p: 1 - p.param[:, 1] - 0.62 * np.abs(2 * p.param[:, 0] - 1) ** 0.9)
        edged(o, part, rim=0.005, width=0.005, height=0.0025)
    rng = np.random.default_rng(61)
    for s, a, tall in ((-0.040, 0.00, 0.150), (-0.004, 0.10, 0.115), (0.030, 0.02, 0.080)):
        foot = joint + s * axis + 0.096 * (np.cos(a) * across + np.sin(a) * ahead)
        o.add(crystal('spine', CRYSTAL, foot, unit(across * 0.55 + np.array([0.15, 1.0, -0.30])), tall, 0.0125, depth=0.0060, shoulder=0.45, side=axis, rng=rng, bone='pauldron_l', mirror=True))


def ice_head(o):
    coif(o, MAIL)

    def brow(a, b):
        """A diadem of plate: a point over the nose, and long blades down the cheeks."""
        low = 15 - 13 * np.exp(-(a / 9)) + 0.10 * a
        cheek = np.where(a > 50, b - np.interp(a, [50, 58, 74, 90, 110], [-32, -40, -22, 6, 18]), -60)
        return np.maximum(b - low, np.minimum(cheek, 200)) / 60

    helm(o, STEEL, lambda a, b: 0.027 + 0.007 * np.exp(-a / 7) * ramp(b, -4, 14) + 0.008 * bell(b, 17, 7) + 0.008 * bell(a, 62, 14) * ramp(b, 5, -25), brow, lambda a: np.interp(a, [0, 40, 60, 100, 180], [-20, -44, -44, -10, 4]), columns=48, rows=16, ornament='ice-helm', trim=EDGE, rim=0.006)

    # The fan: thin blades of ice side by side, tallest over the brow.
    rng = np.random.default_rng(88)
    def base(u, v):
        a = np.radians(mix(-84, 84, u))
        p = o.head.point(a, np.radians(np.interp(v, [0, 1], [22, 36])) + 0 * a, 0.036)
        return p + np.stack([0 * a, 0.022 * v * np.cos(a) + 0.014 * v, 0.012 * v], -1)
    hoop = sheet('crown', STEEL, base, 40, 3, bone='head', density=1.7, ornament='ice-crown')
    hoop.clip(lambda p: 1 - 0.30 * np.abs(np.sin((p.param[:, 0] - 0.5) * np.pi * 9)) - p.param[:, 1])
    edged(o, hoop, rim=0.008, width=0.005, height=0.003)
    for k in range(-5, 6):
        a = np.radians(15.5 * k)
        foot = o.head.point(np.array(a), np.radians(np.array(26.0)), 0.034)
        tall = 0.345 * np.cos(a * 0.86) ** 1.15 * (1.0 if k % 2 == 0 else 0.80) + 0.030
        way = unit([np.sin(a) * 0.80, 1.0 - 0.10 * abs(np.sin(a)), -0.16 + 0.05 * np.cos(a)])
        o.add(crystal('fan', CRYSTAL, foot - way * 0.02, way, tall, 0.0165, depth=0.0062, shoulder=0.60, side=unit(np.cross(way, (0, 0, 1.0))), rng=rng, bone='head', density=1.2))
    gem = o.head.point(np.array(0.0), np.radians(np.array(17.0)), 0.044)
    o.add(solid('gem', CRYSTAL, [gem + np.array(v) for v in ((0, 0.022, -0.004), (0.010, 0.002, 0), (-0.010, 0.002, 0), (0, -0.030, 0.0), (0, 0, 0.012))], bone='head'))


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
    volcano.legs(o)
    volcano_head(o)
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
    lame = o.plate('lame', IRON, o.torso, (-180, 180), (y(1.035), y(1.200)), lambda a, t: 0.008 + 0.010 * ramp(-np.cos(a), -0.4, 0.3) + 0.016 * ramp(t * 0.67 + 0.95, 1.10, 1.035), 30, 4, bone='spine_01')
    lame.clip(lambda p: p.verts[:, 1] - 1.035 - 0.030 * zigzag(p.param[:, 0], 240, 11))
    edged(o, lame, rim=0.005, trim=None)

    # Two belts, both slung low, that cross on the right hip.
    for k, (tilt, off) in enumerate(((0.16, 0.030), (-0.12, 0.038))):
        def slung(u, v):
            a = u * TAU - np.pi
            p = o.torso.point(a, np.full_like(a, y(1.005)), off)
            p[..., 1] = 1.004 + tilt * p[..., 0] + 0.046 * (v - 0.5)
            return p
        belt = sheet('belt', LEATHER, slung, 30, 1, bone='pelvis', ornament='belt')
        edged(o, belt, rim=0.010, width=0.005, height=0.003, trim=IRON)
    front = o.torso.point(np.array(-0.45), np.array(y(1.005)), 0.044)
    o.add(shard('buckle', OBSIDIAN, front + np.array([0, 0.040, -0.006]), (0.12, -1, 0.12), 0.130, 0.030, 0.018, rng=np.random.default_rng(5), bone='pelvis'))

    # The skirt runs from the left knee down to the right heel, in ribbons.
    def low(a):
        return 0.36 + 0.20 * np.sin(a - 0.25) + 0.12 * np.clip(np.cos(a), 0, 1) ** 2
    place = skirt_shape(o, 1.000, low, start=0.020, flare=0.095, folds=7, early=0.032, seed=2.0, legs=0.030)
    skin = net(o, 'skirt', 'pelvis', place, 9, 4, closed=True)
    cloth = sheet('coat', volcano.CLOTH, place, 66, 10, flip=True, bone=skin, crease=180, ornament='volcano-queen-skirt', density=0.9)

    def ribbons(p):
        u, v = p.param[:, 0], p.param[:, 1]
        out = 1 - 0.30 * zigzag(u, 277, 11) - v
        for at, start, wide in ((0.41, 0.0, 0.070), (0.585, 0.10, 0.045), (0.16, 0.45, 0.024), (0.28, 0.38, 0.022), (0.72, 0.42, 0.024), (0.86, 0.50, 0.026)):
            out = np.minimum(out, np.abs(u - at + 0.010 * np.sin(v * 11 + at * 30)) - wide * ramp(v, start - 0.02, 0.95) - (0.030 if start == 0 else 0) + (v < start) * 1.0)
        return out
    cloth.clip(ribbons)
    o.add(cloth)

    # Iron on the hips: three broken blades on the right, one short one on the left.
    for side, plates in (('r', ((-120, 28, 0.62), (-72, 28, 0.78), (-28, 24, 0.52))), ('l', ((-84, 34, 0.42),))):
        for k, (middle, half, long) in enumerate(plates):
            part = leaf(o, 'tasset', IRON, middle, half, 0.0, long, lift=0.050 + 0.007 * (k % 2), flare=0.048, mirror=False, bone=f'tasset_{side}', ornament='volcano-plate', sharp=0.9)
            part.clip(lambda p, k=k: 1 - 0.22 * zigzag(p.param[:, 1], 250 + k, 5) - np.abs(2 * p.param[:, 0] - 1))
            if side == 'r':
                part.verts = part.verts * [-1, 1, 1]
                part.faces = [f[::-1] for f in part.faces]
            edged(o, part, rim=0.008, trim=None)
    o.add(shard('tasset-shard', OBSIDIAN, o.thigh.point(np.radians(np.array(-84.0)), np.array(0.05), 0.070), (0.42, -1, 0.0), 0.19, 0.036, 0.016, side=(0, 0, 1), rng=np.random.default_rng(6), bone='tasset_l'))


def volcano_shoulders(o):
    # The right shoulder carries a wing of long splinters, swept up and back.
    joint, axis, across, ahead = shoulder_frame(o, 'r')

    def cap(u, v):
        a, s = np.radians(mix(-108, 108, u)), mix(-0.080, 0.080, v)
        r = 0.103 * np.sqrt(np.clip(1 - np.clip(1 - v, 0, 1) ** 2.2 * 0.92, 0.02, 1))
        return joint + s[..., None] * axis + (r * np.cos(a))[..., None] * across + (r * 1.06 * np.sin(a))[..., None] * ahead
    o.add(sheet('shoulder-glow', LAVA, cap, 12, 6, flip=True, bone='pauldron_r'))
    o.add(slabs('shoulder-slabs', ROCK, lambda u, v: cap(1 - u, v), (0.38, 0.18), 22, 0.017, np.random.default_rng(94), gap=0.0055, bone='pauldron_r', density=1.1))
    rng = np.random.default_rng(95)
    for s, a, tall, width in ((-0.060, 0.10, 0.180, 0.026), (-0.030, -0.12, 0.270, 0.031), (0.004, -0.26, 0.225, 0.028), (0.036, -0.40, 0.160, 0.024), (-0.030, -0.80, 0.150, 0.023)):
        foot = joint + s * axis + 0.098 * (np.cos(a) * across + np.sin(a) * ahead)
        o.add(shard('wing-shard', OBSIDIAN, foot, unit(across * 0.55 + np.array([-0.10, 0.90, -0.62])), tall, width, width * 0.45, side=axis, rng=rng, bend=0.10, bone='pauldron_r'))

    # The left has only plain lames, so that arm is free.
    for side, spans in (('l', ((-0.070, 0.075, 0.098), (0.045, 0.125, 0.086), (0.095, 0.175, 0.078))), ('r', ((0.070, 0.160, 0.086),))):
        joint, axis, across, ahead = shoulder_frame(o, side)
        for k, (s0, s1, radius) in enumerate(spans):
            first = side == 'l' and k == 0

            def lame(u, v):
                a, s = np.radians(mix(-100, 100, u)), mix(s0, s1, v)
                r = radius * (np.sqrt(np.clip(1 - np.clip(1 - v, 0, 1) ** 2.2 * 0.92, 0.02, 1)) if first else 1.0) + 0.013 * v
                return joint + s[..., None] * axis + (r * np.cos(a))[..., None] * across + (r * 1.05 * np.sin(a))[..., None] * ahead
            part = sheet('shoulder-iron', IRON, lame, 14, 6 if first else 3, flip=side == 'r', bone=f'pauldron_{side}' if first or (side, k) == ('l', 1) else f'upperarm_{side}', ornament='volcano-plate')
            part.clip(lambda p, k=k: 1 - 0.40 * zigzag(p.param[:, 0], 260 + k, 4) - p.param[:, 1])
            edged(o, part, rim=0.007, trim=None)


def volcano_head(o):
    coif(o, DARK)

    def brow(a, b):
        low = 13 - 15 * np.exp(-(a / 8)) + 0.16 * a
        cheek = np.where(a > 40, b - np.interp(a, [40, 48, 66, 84, 110], [-22, -46, -34, -16, 0]), -60)
        return np.maximum(b - low, cheek) / 60
    helm(o, IRON, lambda a, b: 0.026 + 0.010 * np.exp(-a / 8) * ramp(b, -8, 12) + 0.010 * bell(b, 15, 6) + 0.010 * bell(a, 56, 12) * ramp(b, 5, -30), brow, lambda a: np.interp(a, [0, 40, 60, 100, 180], [-20, -50, -50, -30, -30]), columns=46, rows=15, ornament='volcano-helm', rim=0.008, crease=26)

    # The plume: splinters that turn round each other as they rise, like smoke that
    # became glass. Each stands free; the longest is behind on the left.
    middle = o.head.middle
    rng = np.random.default_rng(97)
    count = 10
    for k in range(count):
        a = k / count * TAU + 0.25
        out, along = np.array([np.sin(a), 0, np.cos(a)]), np.array([np.cos(a), 0, -np.sin(a)])
        foot = middle + out * [0.104, 0, 0.116] + np.array([0, 0.082, -0.010])
        high = np.exp(-(wrap(a - 2.7) / 1.25) ** 2)
        size = (0.155 + 0.300 * high) * (1.0 if k % 2 else 0.80)
        way = unit(np.array([0, 1.0, -0.16]) + along * 0.34 - out * (0.10 + 0.16 * high))
        o.add(shard('spire', OBSIDIAN, foot, way, size, 0.027 + 0.008 * high, 0.013, side=unit(along - (along @ way) * way), rng=rng, bend=-0.16, bone='head', density=1.2))

    def ember(u, v):
        a = u * TAU
        r = np.interp(v, [0, 0.55, 1], [0.090, 0.066, 0.004])
        return middle + np.stack([np.sin(a) * r, mix(0.075, 0.155, v), np.cos(a) * r - 0.010 - 0.02 * v], -1)
    o.add(sheet('ember-core', LAVA, ember, 12, 5, flip=True, bone='head', density=1.2))

    def band(u, v):
        a = u * TAU - np.pi
        return o.head.point(a, np.radians(mix(17.0, 33.0, v)) + 0 * a, 0.036 + 0.004 * np.sin(v * np.pi))
    hoop = sheet('crown', IRON, band, 36, 2, bone='head', density=1.5, ornament='volcano-crown')
    hoop.clip(lambda p: np.minimum(1 - 0.30 * zigzag(p.param[:, 0], 271, 13) - p.param[:, 1], p.param[:, 1] - 0.10 * zigzag(p.param[:, 0], 272, 9)))
    edged(o, hoop, rim=0.009, trim=None)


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
