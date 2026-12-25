"""The two kings.

Both are wide and square: a mantle that is broader than the armour, a low, broad
crown, a greatsword planted in front, and a banner on a pole behind the left shoulder.
Ice, the Eaves of Winter: tier on tier of steel that ends in icicles, a mantle of
heavy fur, a crown of short ice blocks and a greatsword with a crystal core.
Volcano, the Caldera: a yoke of stone slabs on heavy cloth, a crown shaped like a
broken crater with fire inside, and a greatsword of stacked stone blocks.
"""
import numpy as np

import ice
import volcano
from ice import CRYSTAL, EDGE, FUR, LEATHER, MAIL, STEEL, arm_hole, bell, blade_sheet, edged, neck_hole
from kit import cloak_shape, column, fur_roll, haft, helm, icicles, lathe, main_hand, mask, net, off_hand, on_head, skirt_shape, wrap
from mesh import crystal, ramp, shard, sheet, slabs, solid, unit
from outfit import TAU, Outfit, mix, ring_of, set_in
from volcano import DARK, IRON, LAVA, ROCK, zigzag

BLADE = 1.16
BASALT = 'basalt'


def banner(o, pole, metal, cloth, ornament, *, hem, tips):
    """A tall cloth on a crossbar, on a pole that is strapped to his back; it hangs beside his head."""
    foot = np.array([0.150, 1.20, -0.300])
    o.body.add_bone('banner', 'spine_03', foot, foot + [0, 0.3, 0])
    top = 0.98
    for part in (haft(pole, 0, top, 0.0150, columns=6, rows=4, wraps=0, name='banner-pole', bone='banner'),
                 haft(pole, -0.08, 0.385, 0.0125, columns=6, rows=4, wraps=0, name='banner-bar', bone='banner')):
        if part.name == 'banner-bar':
            part.verts = part.verts[:, [1, 0, 2]] * [1, -1, 1] + [0, top - 0.075, 0.018]
        part.verts = part.verts + foot
        o.add(part)
    for at, way, size in tips:
        o.add(shard('banner-tip', metal, foot + np.array(at) + [0, top, 0], way, size, 0.030, 0.020, rng=np.random.default_rng(5), bone='banner'))

    def place(u, v):
        u, v = np.asarray(u, float), np.asarray(v, float)
        x = foot[0] + mix(-0.050, 0.350, u)
        return np.stack([x, foot[1] + top - 0.075 - 0.70 * v, foot[2] + 0.018 - 0.012 * np.sin(u * 9 + 0.6) * v - 0.02 * v], -1)
    skin = net(o, 'flag', 'banner', place, 4, 4)
    flag = sheet('flag', cloth, place, 18, 18, bone=skin, crease=180, ornament=ornament, density=1.0)
    flag.clip(lambda p: hem(p.param[:, 0]) - p.param[:, 1])
    o.add(flag)
    return flag, skin


# ---------- Ice ----------

def build_ice(body):
    o = Outfit(body, 107)
    main_hand(o)
    off_hand(o)
    o.undersuit(ice.CLOTH, LEATHER)
    o.face()
    ice_chest(o)
    ice_waist(o)
    ice_shoulders(o)
    ice.arms(o)
    ice.legs(o)
    ice_head(o)
    ice_mantle(o)
    ice_banner(o)
    ice_sword(o)
    return o


def ice_chest(o):
    y = o.y

    def shape(angle, t):
        height = t * 0.67 + 0.95
        front = np.clip(np.cos(angle), 0, 1)
        flutes = 0.0035 * np.abs(np.sin(angle * 9)) * ramp(height, 1.24, 1.32)
        return 0.018 + 0.016 * bell(height, 1.40, 0.09) * front ** 1.5 + flutes + 0.012 * ramp(height, 1.235, 1.185)

    holes = arm_hole(o, 0.094)
    plate = o.plate('breastplate', STEEL, o.torso, (-180, 180), (y(1.185), y(1.555)), shape, 40, 12, bone='spine_03', ornament='ice-king-chest', density=1.2)
    plate.clip(lambda p: np.minimum(holes(p.verts), neck_hole(p.verts, 0.108, 0.082)))
    edged(o, plate)

    # Three ledges of steel, each with a hem of icicles.
    for k, (top, low, reach, drop) in enumerate(((1.47, 1.385, 58, 0.060), (1.385, 1.300, 72, 0.055), (1.300, 1.215, 88, 0.050))):
        lift = 0.018 - 0.0045 * k
        ledge = o.plate(f'ledge-{k}', STEEL, o.torso, (-reach, reach), (y(low - drop), y(top)), lambda a, t, lift=lift, top=top, low=low: shape(a, t) + 0.004 + lift * ramp(t * 0.67 + 0.95, top, low), 30, 5,
                        bone='spine_03', ornament='ice-ledge')

        def hem(p, low=low, drop=drop, k=k, reach=reach):
            a = p.param[:, 0]
            middle = 0.55 * np.exp(-((a - 0.5) / 0.055) ** 2)
            return np.minimum(p.verts[:, 1] - low + drop * np.maximum(icicles(a, 11 + 2 * k, 3 + k), middle), (0.5 - np.abs(a - 0.5)) * 0.9 - 0.004)
        ledge.clip(hem)
        ledge.clip(lambda p: holes(p.verts) - 0.004)
        edged(o, ledge, rim=0.006, width=0.005, height=0.0025, only=lambda q, low=low: q[1] < low + 0.012)

    # One tall crystal set in the breast.
    heart = o.torso.point(np.array(0.0), np.array(y(1.475)), 0.036)
    o.add(solid('gem', CRYSTAL, [heart + np.array(v) for v in ((0, 0.050, -0.004), (0.022, 0.026, -0.004), (-0.022, 0.026, -0.004), (0.017, -0.050, -0.004), (-0.017, -0.050, -0.004),
                                                               (0, -0.092, -0.004), (0.006, 0.020, 0.020), (-0.006, 0.020, 0.020), (0, -0.052, 0.017))], bone='spine_03'))
    ring = o.torso.point(np.array(0.0), np.array(y(1.475)), 0.028)
    for s in (-1, 1):
        o.add(solid('setting', EDGE, [ring + np.array([s * x, yy, z]) for x, yy, z in ((0.020, 0.060, 0), (0.036, 0.022, 0), (0.028, -0.060, 0), (0.004, 0.072, 0), (0.004, -0.108, 0), (0.026, 0.024, 0.017), (0.020, -0.050, 0.015), (0.012, 0.052, 0.012))], bone='spine_03'))


def ice_waist(o):
    y = o.y
    for k, (low, high, bone) in enumerate(((1.130, 1.205, 'spine_02'), (1.080, 1.155, 'spine_01'))):
        lame = o.plate('lame', STEEL, o.torso, (-180, 180), (y(low), y(high)), lambda a, t, k=k, low=low: 0.013 + 0.003 * k + 0.009 * ramp(t * 0.67 + 0.95, low + 0.03, low), 30, 2, bone=bone)
        edged(o, lame, rim=0.004, width=0.005, height=0.0025, only=lambda q, low=low: q[1] < low + 0.02)
    belt = o.plate('belt', LEATHER, o.torso, (-180, 180), (y(1.018), y(1.085)), 0.030, 30, 1, bone='pelvis', ornament='belt')
    edged(o, belt, rim=0.012, width=0.007, height=0.003)
    front = o.torso.point(np.array(0.0), np.array(y(1.05)), 0.034)
    o.add(solid('buckle', EDGE, [front + np.array([x * k, yy * k, z]) for k, z in ((1, 0), (0.74, 0.014)) for x, yy in
                                 ((0.052, 0.040), (0.066, 0), (0.052, -0.040), (0, -0.068), (-0.052, -0.040), (-0.066, 0), (-0.052, 0.040), (0, 0.050))], bone='pelvis'))
    o.add(solid('gem', CRYSTAL, [front + np.array(v) for v in ((0, 0.028, 0.012), (0.024, 0.006, 0.012), (0.014, -0.034, 0.012), (-0.014, -0.034, 0.012), (-0.024, 0.006, 0.012), (0, -0.004, 0.032))], bone='pelvis'))

    # A long blue coat, open in front, under a kilt of steel.
    def low(a):
        return 0.20 + 0.16 * np.exp(-(wrap(a) / 0.55) ** 2)
    place = skirt_shape(o, 1.045, low, start=0.018, flare=0.090, folds=8, early=0.036, legs=0.03)
    skin = net(o, 'skirt', 'pelvis', place, 9, 4, closed=True)
    coat = sheet('coat', ice.CLOTH, place, 45, 8, flip=True, bone=skin, crease=180, ornament='ice-coat', density=0.8)
    coat.clip(lambda p: np.abs(p.param[:, 0] - 0.5) - 0.028 - 0.055 * p.param[:, 1])
    o.add(coat)
    for band in coat.trim(0.016, 0.006, FUR, only=lambda q: q[1] < 0.42):
        band.bone = skin
        o.add(band)

    for k, (a0, a1, low_t, high_t, lift) in enumerate(((-142, -58, 0.00, 0.50, 0.050), (-74, 18, -0.01, 0.56, 0.058))):
        for tier in range(2):
            t0, t1 = low_t + tier * 0.20, mix(low_t, high_t, 0.56) + tier * 0.23
            tasset = o.plate(f'tasset-{k}-{tier}', STEEL, o.thigh, (a0, a1), (t0, t1), lambda a, t, lift=lift, t0=t0, t1=t1, tier=tier: lift - 0.006 * tier + 0.030 * ramp(t, t0, t1) + 0.005 * np.cos((a - np.radians((a0 + a1) / 2)) * 1.6), 9, 5,
                             bone='tasset_l', mirror=True, ornament='ice-tasset')
            tasset.clip(lambda p, k=k, tier=tier: 1 - p.param[:, 1] - 0.30 * (1 - icicles(p.param[:, 0], 3, 20 + k * 3 + tier, 0.75)))
            edged(o, tasset, rim=0.006, width=0.006, height=0.003)


def ice_shoulders(o):
    h = o.body.heads
    joint = h['upperarm_l']
    axis = unit(h['lowerarm_l'] - joint)
    across = np.array([0.80, 0.60, 0.0])
    across = unit(across - (across @ axis) * axis)
    ahead = np.cross(axis, across)
    ahead = unit(ahead * np.sign(ahead[2]))
    layers = [
        ('pauldron-0', (-0.090, 0.090), lambda v: 0.142 * np.sqrt(np.clip(1 - (1 - v) ** 2.4, 0.02, 1)), 0.026, 118, 13, 'pauldron_l'),
        ('pauldron-1', (0.050, 0.150), lambda v: 0.128 - 0.004 * v, 0.030, 108, 11, 'pauldron_l'),
        ('pauldron-2', (0.112, 0.212), lambda v: 0.108 - 0.006 * v, 0.028, 100, 9, 'upperarm_l'),
    ]
    for k, (name, along, radius, flare, half, points, bone) in enumerate(layers):
        half = np.radians(half)

        def place(u, v):
            a, s = mix(-half, half, u), mix(*along, v)
            r = radius(v) + flare * ramp(v, 0.45, 1.0)
            return joint + s[..., None] * axis + (r * np.cos(a))[..., None] * across + (r * 1.08 * np.sin(a))[..., None] * ahead
        part = sheet(name, STEEL, place, 2 * points, 6 if k == 0 else 4, bone=bone, mirror=True, ornament='ice-pauldron')
        part.clip(lambda p, k=k, points=points: 1 - p.param[:, 1] - 0.44 * (1 - icicles(p.param[:, 0], points, 30 + k, 0.45)))
        edged(o, part, rim=0.006, width=0.005, height=0.003)


def ice_head(o):
    def opening(a, b):
        brow = 13 - 6 * np.exp(-(a / 8) ** 2) + 0.05 * a
        side = np.interp(b, [-60, -38, -20, 0, 15], [30, 34, 40, 42, 38])
        return np.maximum((b - brow) / 60, (a - side) / 60)

    def shell(a, b):
        back = ramp(a, 70, 150)
        return 0.024 + 0.055 * back * ramp(b, -2, -42) ** 1.3 + 0.010 * bell(a, 50, 25) * ramp(b, 0, -30) + 0.008 * np.exp(-((b - 14) / 8) ** 2) * ramp(a, 60, 20)

    helm(o, STEEL, shell, opening, lambda a: np.interp(a, [0, 30, 60, 90, 130, 180], [-46, -46, -42, -36, -36, -42]), ornament='ice-helm', trim=EDGE)
    # The lower face is behind a plate with a sharp keel.
    mask(o, STEEL, lambda a, b: 0.010 + 0.016 * np.exp(-a / 10) * ramp(b, 4, -16) + 0.006 * ramp(b, -38, -52) + 0.004 * bell(a, 40, 14),
         lambda a: np.interp(a, [0, 7, 16, 28, 42, 84], [-2, -5, -13, -14, -11, -4]), half=62, ornament='ice-mask', trim=EDGE)

    # The crown: short, thick blocks of ice that lean out of a steel gallery.
    def gallery(u, v):
        a, b = u * TAU - np.pi, v
        foot, _ = o.head.point(a, np.full_like(a, np.radians(20.0)), 0.030), None
        top = o.head.middle + np.stack([np.sin(a) * 0.160, np.full_like(a, 0.150), np.cos(a) * 0.170 - 0.012], -1)
        p = mix(foot, top, b[..., None] ** 0.9)
        p[..., 1] += 0.024 * np.abs(np.sin(a * 5.5)) * b + 0.020 * np.cos(a) * b
        return p
    band = sheet('crown', STEEL, gallery, 66, 4, bone='head', flip=False, density=1.6, ornament='ice-crown', crease=50)
    edged(o, band, rim=0.007, width=0.006, height=0.003)
    rng = np.random.default_rng(41)
    for k in range(10):
        a = (k / 10) * TAU
        tall = 0.145 + (0.026 if k % 2 == 0 else -0.012) + 0.012 * np.cos(a)
        foot = o.head.middle + np.array([np.sin(a) * 0.126, 0.080, np.cos(a) * 0.136 - 0.012])
        way = unit([np.sin(a) * 0.46, 1, np.cos(a) * 0.42 - 0.02])
        o.add(crystal('pipe', CRYSTAL, foot, way, tall, 0.040, depth=0.026, shoulder=0.80, side=(np.cos(a), 0, -np.sin(a)), rng=rng, bone='head', density=1.1))


def ice_mantle(o):
    def scarf(u, v):
        a = u * TAU - np.pi
        yy = mix(1.50, 1.63, v) - 0.012 * np.cos(a) * v + 0.035 * np.clip(-np.cos(a), 0, 1) * v
        r = mix(0.150, 0.096, ramp(v, 0, 0.75)) + 0.006 * np.sin(v * 19 + 1.5 * np.sin(a * 2))
        return np.stack([r * np.sin(a), yy, 0.004 + 0.02 * v + r * np.cos(a) * 0.98], -1)
    o.add(sheet('scarf', ice.CLOTH, scarf, 20, 5, bone=lambda p: {'spine_03': 1 - ramp(p[:, 1], 1.53, 1.6), 'neck_01': ramp(p[:, 1], 1.53, 1.6)}, crease=180))

    def middle(a):
        way = np.stack([np.sin(a), 0 * a, np.cos(a)], -1)
        side = np.abs(np.sin(a))
        rx, rz = 0.300, 0.185
        return np.stack([rx * np.sin(a), 1.585 - 0.055 * side ** 2 - 0.075 * np.clip(np.cos(a), 0, 1) ** 1.2 + 0.018 * np.clip(-np.cos(a), 0, 1), -0.022 + rz * np.cos(a)], -1), way
    fur_roll(o, FUR, middle, 'spine_03', np.random.default_rng(51), rows=(2.6, 1.9, 1.2, 0.5, -0.2), around=(34, 5), thick=0.078, length=0.110, width=0.0135, count=2)

    place = cloak_shape(0.355, 1.545, lambda u: 0.060 + 0.02 * np.cos(np.asarray(u) * TAU * 3), back=0.030, wide=0.25, wrap_at=0.24, wrap_by=0.24, folds=4, depth=0.026)
    skin = net(o, 'cape', 'spine_03', place, 6, 5)
    cloak = sheet('cape', ice.CLOTH, place, 32, 14, bone=skin, crease=180, ornament='ice-cape', density=0.75)
    o.add(cloak)
    for band in cloak.trim(0.052, 0.022, FUR, only=lambda q: q[1] < 1.40):
        band.bone = skin
        o.add(band)


def ice_banner(o):
    flag, skin = banner(o, STEEL, CRYSTAL, ice.CLOTH, 'ice-banner', hem=lambda u: 1 - 0.30 * np.abs(u * 2 - 1),
                        tips=[((0, -0.01, 0), (0, 1, 0), 0.085), ((-0.08, -0.075, 0.018), (-1, 0, 0), 0.04), ((0.385, -0.075, 0.018), (1, 0, 0), 0.04)])
    for band in flag.trim(0.022, 0.006, EDGE):
        band.name, band.bone = 'flag-band', skin
        o.add(band)


def ice_sword(o):
    origin, across, ahead = main_hand(o)
    parts = [haft(LEATHER, -0.285, 0.070)]
    rows = [0, 0.05, 0.12, 0.3, 0.5, 0.7, 0.84, 0.93, 1]

    def half(s):
        def outline(v):
            yy = mix(0.105, BLADE, v)
            outer = np.interp(v, [0, 0.05, 0.12, 0.55, 0.82, 0.93, 1.0], [0.040, 0.066, 0.056, 0.064, 0.060, 0.040, 0.002])
            inner = np.interp(v, [0, 0.12, 0.70, 0.86, 1.0], [0.006, 0.014, 0.014, 0.004, 0.0])
            return (yy, inner, outer) if s > 0 else (yy, -outer, -inner)
        return outline
    for s in (-1, 1):
        parts.append(blade_sheet('blade', STEEL, half(s), lambda v: np.interp(v, [0, 0.85, 1], [0.0090, 0.0065, 0.0005]), rows=rows, bone='weapon', density=1.1, ornament='ice-tine'))
    core = [np.array([x, yy, z]) for yy, w in ((0.09, 0.013), (0.50, 0.015), (0.84, 0.012)) for x, z in ((-w, 0), (w, 0), (0, 0.0115), (0, -0.0115))] + [np.array([0, 0.98, 0])]
    parts.append(solid('core', CRYSTAL, core, bone='weapon', density=1.2))
    parts.append(solid('guard', EDGE, [(x, yy, z) for x, yy in ((-0.150, 0.128), (-0.060, 0.070), (0.060, 0.070), (0.150, 0.128), (0.050, 0.118), (-0.050, 0.118)) for z in (-0.014, 0.014)] + [(0, 0.092, 0.026), (0, 0.092, -0.026)], bone='weapon'))
    rng = np.random.default_rng(14)
    for s in (-1, 1):
        parts.append(crystal('quillon', CRYSTAL, (s * 0.128, 0.116, 0), (s, 0.70, 0), 0.085, 0.013, depth=0.011, side=(0, 0, 1), rng=rng, bone='weapon'))
        parts.append(crystal('quillon', CRYSTAL, (s * 0.072, 0.108, 0), (s * 0.55, 1, 0), 0.085, 0.011, depth=0.010, side=(0, 0, 1), rng=rng, bone='weapon'))
    parts.append(lathe('ferrule', EDGE, [(-0.300, 0.012), (-0.296, 0.024), (-0.276, 0.024), (-0.270, 0.016)]))
    parts.append(crystal('pommel', CRYSTAL, (0, -0.292, 0), (0, -1, 0), 0.072, 0.022, rng=rng, bone='weapon'))
    o.add([set_in(p, origin, across, ahead) for p in parts])


# ---------- Volcano ----------

def build_volcano(body):
    o = Outfit(body, 123)
    main_hand(o)
    off_hand(o)
    o.undersuit(DARK, LEATHER)
    o.face()
    volcano.chest(o)
    fissure(o)
    volcano_waist(o)
    volcano_shoulders(o)
    volcano.arms(o)
    volcano.legs(o)
    volcano_head(o)
    volcano_cloak(o)
    volcano_banner(o)
    volcano_sword(o)
    return o


def fissure(o):
    """An iron gate over the breast, split by a seam of fire."""
    y = o.y
    for s in (-1, 1):
        def at(a, t):
            return volcano.torso_shape(a, t) + 0.030
        half = o.plate('gate', IRON, o.torso, (4, 40) if s > 0 else (-40, -4), (y(1.18), y(1.53)), at, 8, 9, bone='spine_03', ornament='volcano-plate')

        def cut(p, s=s):
            a = p.param[:, 0] if s > 0 else 1 - p.param[:, 0]
            v = (p.verts[:, 1] - 1.20) / 0.31
            seam = a - 0.02 - 0.26 * zigzag(v, 60 + s, 5)
            edge = 0.98 - 0.10 * zigzag(v, 64 + s, 5) - a - 0.45 * ramp(v, 0.55, 1.0) * 0.5
            return np.minimum(np.minimum(seam, edge), np.minimum(p.verts[:, 1] - 1.205 - 0.05 * a, 1.505 - 0.05 * zigzag(a, 70, 3) - p.verts[:, 1]))
        half.clip(cut)
        edged(o, half, rim=0.012, trim=None)
    glow = o.plate('gate-glow', LAVA, o.torso, (-20, 20), (y(1.21), y(1.49)), lambda a, t: volcano.torso_shape(a, t) + 0.018, 5, 8, bone='spine_03')
    o.add(glow)


def volcano_waist(o):
    y = o.y
    for k, (low, high, bone) in enumerate(((1.105, 1.185, 'spine_02'), (1.05, 1.13, 'spine_01'))):
        lame = o.plate('lame', IRON, o.torso, (-180, 180), (y(low), y(high)), lambda a, t, k=k, low=low: 0.016 + 0.003 * k + 0.008 * ramp(t * 0.67 + 0.95, low + 0.035, low), 28, 2, bone=bone)
        lame.clip(lambda p, low=low, k=k: p.verts[:, 1] - low - 0.026 * zigzag(p.param[:, 0], 40 + k, 11))
        edged(o, lame, rim=0.006, trim=None)
    belt = o.plate('belt', LEATHER, o.torso, (-180, 180), (y(1.00), y(1.075)), 0.029, 28, 1, bone='pelvis', ornament='belt')
    edged(o, belt, rim=0.012, width=0.007, height=0.004, trim=IRON)
    front = o.torso.point(np.array(0.0), np.array(y(1.035)), 0.032)
    rng = np.random.default_rng(16)
    for x, yy, w, tall in ((0, 0, 0.034, 0.050), (0.050, 0.012, 0.028, 0.036), (-0.052, 0.006, 0.029, 0.042), (0.028, -0.044, 0.025, 0.030), (-0.026, -0.046, 0.026, 0.026)):
        o.add(column('buckle', ROCK, front + np.array([x, yy, -0.012 - abs(x) * 0.3]), (x * 2, 0, 1), tall, w, rng, bone='pelvis'))

    # A heavy leather-dark skirt, torn, longer behind.
    def low(a):
        return 0.36 - 0.10 * np.clip(-np.cos(a), 0, 1) + 0.10 * np.exp(-(wrap(a) / 0.5) ** 2)
    place = skirt_shape(o, 1.030, low, start=0.016, flare=0.095, folds=7, early=0.034, seed=1.0, legs=0.03)
    skin = net(o, 'skirt', 'pelvis', place, 9, 4, closed=True)
    cloth = sheet('coat', DARK, place, 54, 8, flip=True, bone=skin, crease=180, ornament='volcano-skirt', density=0.8)
    cloth.clip(lambda p: 1 - 0.34 * zigzag(p.param[:, 0], 177, 15) - p.param[:, 1])
    o.add(cloth)

    def apron(u, v):
        x = mix(-0.105, 0.105, u) * (1 + 0.18 * v)
        q = place(np.arctan2(x, 0.16) / TAU + 0.5, np.asarray(v) * 0.86)
        return np.stack([x, q[..., 1], q[..., 2] + 0.012 + 0.010 * v * np.sin(u * 11)], -1)
    front_cloth = sheet('tabard', volcano.CLOTH, apron, 10, 8, flip=True, bone=skin, crease=180, ornament='volcano-tabard')
    front_cloth.clip(lambda p: 1 - 0.30 * zigzag(p.param[:, 0], 115, 5) - p.param[:, 1])
    o.add(front_cloth)

    # Hip plates of iron with blocks of stone on them, larger on the sword side.
    for side, drop in (('l', 0.42), ('r', 0.50)):
        flip = np.array([1.0 if side == 'l' else -1.0, 1, 1])

        def hip(u, v):
            a, t = np.radians(mix(-150, -18, u)), mix(-0.03, drop, v)
            return o.thigh.point(a, t, 0.052 + 0.050 * v) * flip
        plate = sheet('tasset', IRON, hip, 12, 6, flip=side == 'r', bone=f'tasset_{side}', ornament='volcano-plate')
        plate.clip(lambda p: 1 - 0.34 * zigzag(p.param[:, 0], 121 if side == 'l' else 122, 4) - p.param[:, 1])
        edged(o, plate, rim=0.009, trim=None)
        rng = np.random.default_rng(8 if side == 'l' else 9)
        place_stone = hip if side == 'l' else (lambda u, v: hip(1 - u, v))
        o.add(slabs('tasset-slabs', ROCK, place_stone, (0.31, 0.25), 13, 0.019, rng, gap=0.008, keep=lambda p, u, v: 0.05 < u < 0.95 and v < 0.62, bone=f'tasset_{side}'))


def volcano_shoulders(o):
    h = o.body.heads
    for side, big in (('r', False), ('l', True)):
        flip = np.array([-1.0 if side == 'r' else 1.0, 1, 1])
        joint = h['upperarm_l'] * flip
        axis = unit(h['lowerarm_l'] - h['upperarm_l']) * flip
        out = np.array([0.8, 0.6, 0]) * flip
        across = unit(out - (out @ axis) * axis)
        ahead = np.array([0, 0, 1.0]) - axis[2] * axis
        ahead = unit(ahead - (ahead @ across) * across)
        bone = f'pauldron_{side}'

        def cap(u, v, radius=0.113):
            a, s = np.radians(mix(-116, 116, u)), mix(-0.090, 0.090, v)
            r = radius * np.sqrt(np.clip(1 - np.clip(1 - v, 0, 1) ** 2.2 * 0.92, 0.02, 1))
            return joint + s[..., None] * axis * 1.1 + (r * np.cos(a))[..., None] * across + (r * 1.10 * np.sin(a))[..., None] * ahead
        o.add(sheet('shoulder-glow', LAVA, cap, 14, 6, flip=side == 'r', bone=bone))

        # Steps of columns: high against the neck, low over the arm.
        rng = np.random.default_rng(44 if big else 47)
        for row, (s, count, reach) in enumerate(((-0.084, 4, 62), (-0.018, 5, 86), (0.054, 7, 104))):
            for k in range(count):
                a = np.radians(mix(-reach, reach, (k + 0.5) / count) + rng.uniform(-4, 4))
                r = 0.108 - 0.018 * (row == 0)
                foot = joint + s * axis * 1.1 + r * np.cos(a) * across + r * 1.10 * np.sin(a) * ahead
                up = np.array([0, 1.0, 0])
                way = unit(across * np.cos(a) * 0.8 + ahead * np.sin(a) * 0.9 + up * 1.0 * np.cos(a) - axis * 0.25 * (row == 0))
                tall = (0.190 if big else 0.105) * max(np.cos(a), 0) ** 0.8 * (1 - 0.34 * row) * rng.uniform(0.70, 1.25) + 0.034
                o.add(column('shoulder-column', BASALT, foot - way * 0.016, way, tall, (0.0470 - 0.0035 * row) * rng.uniform(0.86, 1.08), rng, slant=0.5, taper=0.88, side=axis, bone=bone))

        def lame(u, v):
            a, s = np.radians(mix(-104, 104, u)), mix(0.085, 0.200, v)
            r = 0.112 + 0.026 * v
            return joint + s[..., None] * axis + (r * np.cos(a))[..., None] * across + (r * 1.05 * np.sin(a))[..., None] * ahead
        iron = sheet('shoulder-iron', IRON, lame, 14, 3, flip=side == 'r', bone=f'upperarm_{side}', ornament='volcano-plate')
        iron.clip(lambda p: 1 - 0.45 * zigzag(p.param[:, 0], 150 + big, 5) - p.param[:, 1])
        edged(o, iron, rim=0.009, trim=None)


def volcano_head(o):
    def opening(a, b):
        brow = 11 + 0.10 * a
        side = np.interp(b, [-60, -30, -12, 4, 16], [26, 30, 40, 44, 40])
        return np.maximum((b - brow) / 60, (a - side) / 60)

    def shell(a, b):
        return 0.026 + 0.040 * ramp(a, 80, 150) * ramp(b, 0, -42) ** 1.2 + 0.014 * np.exp(-((b - 12) / 7) ** 2) * ramp(a, 70, 20) + 0.004 * np.sign(np.sin(a * 0.12))

    helm(o, IRON, shell, opening, lambda a: np.interp(a, [0, 60, 100, 180], [-48, -46, -40, -44]), columns=30, rows=12, ornament='volcano-helm', crease=24)
    mask(o, IRON, lambda a, b: 0.012 + 0.012 * ramp(a, 26, 14) * ramp(b, 0, -14) + 0.010 * ramp(b, -34, -52) + 0.004 * bell(a, 46, 12),
         lambda a: np.interp(a, [0, 8, 12, 24, 40, 84], [2, 0, -10, -13, -8, 4]), half=66, ornament='volcano-grille')

    # The crown is a crater: columns that lean together like the flank of a mountain,
    # burst open over the brow, with the fire showing through every gap.
    middle = o.head.middle + np.array([0, 0, -0.012])

    def cone(u, v):
        a = u * TAU
        gap = np.exp(-(wrap(a - 0.40) / 0.36) ** 2)
        r = np.interp(v, [0, 0.62, 0.70, 1.0], [0.136, 0.128, 0.110, 0.003])
        yy = np.interp(v, [0, 0.62, 0.70, 1.0], [0.070, 0.185, 0.165, 0.130]) - 0.070 * gap * ramp(v, 0.2, 0.62)
        return middle + np.stack([np.sin(a) * r, yy, np.cos(a) * r * 1.06], -1)
    o.add(sheet('crater', LAVA, cone, 24, 8, flip=True, bone='head', density=1.3))
    rng = np.random.default_rng(63)
    count = 11
    for k in range(count):
        a = (k + 0.18) / count * TAU
        gap = np.exp(-(wrap(a - 0.40) / 0.40) ** 2)
        peak = np.exp(-(wrap(a + 2.3) / 0.9) ** 2)  # highest behind, on the right
        tall = (0.150 + 0.045 * peak) * (1 - 0.50 * gap) * rng.uniform(0.86, 1.12)
        foot = middle + np.array([np.sin(a) * 0.138, 0.070, np.cos(a) * 0.146])
        way = unit([np.sin(a) * 0.22, 1, np.cos(a) * 0.22])
        o.add(column('crown-column', BASALT, foot, way, tall, 0.0440 * rng.uniform(0.86, 1.10), rng, slant=0.80, taper=0.84, bone='head', density=1.1))
        foot = foot + np.array([np.sin(a + 0.28) * 0.016, 0.004, np.cos(a + 0.28) * 0.016])
        o.add(column('crown-column', BASALT, foot, way, tall * rng.uniform(0.30, 0.62), 0.026, rng, slant=0.6, taper=0.85, bone='head', density=1.1))

    def band(u, v):
        a = u * TAU - np.pi
        p = o.head.point(a, np.radians(mix(13.0, 27.0, v)) + 0 * a, 0.046 + 0.004 * np.sin(v * np.pi))
        return p
    hoop = sheet('crown', IRON, band, 36, 2, bone='head', density=1.5, ornament='volcano-crown')
    edged(o, hoop, rim=0.010, trim=None)


def volcano_cloak(o):
    def cowl(u, v):
        a = u * TAU - np.pi
        r = np.interp(v, [0, 0.25, 0.6, 1], [0.100, 0.140, 0.235, 0.335]) + 0.008 * np.sin(v * 15 + 2 * np.cos(a)) + 0.006 * np.sin(a * 6 + v * 5) * v
        yy = np.interp(v, [0, 0.25, 0.6, 1], [1.665, 1.625, 1.590, 1.455]) - 0.050 * np.clip(np.cos(a), 0, 1) ** 1.5 * v
        return np.stack([1.10 * r * np.sin(a), yy, 0.014 - 0.034 * v + r * 0.84 * np.cos(a)], -1)
    wrapped = sheet('cowl', volcano.CLOTH, cowl, 30, 7, flip=True, bone=lambda p: {'spine_03': 1 - ramp(p[:, 1], 1.57, 1.65), 'neck_01': ramp(p[:, 1], 1.57, 1.65)}, crease=180, ornament='volcano-hood')
    wrapped.clip(lambda p: 1 - 0.20 * zigzag(p.param[:, 0], 191, 12) - p.param[:, 1])
    o.add(wrapped)

    # Slabs of stone lie on it like a yoke, over the back and both shoulders.
    rng = np.random.default_rng(81)

    def yoke(u, v):
        return cowl(1 - np.asarray(u), mix(0.42, 0.97, v))
    o.add(slabs('mantle-slabs', ROCK, yoke, (1.55, 0.24), 30, 0.040, rng, gap=0.014, keep=lambda p, u, v: abs(u - 0.5) > 0.12, bone='spine_03'))

    place = cloak_shape(0.385, 1.520, 0.060, back=0.045, wide=0.36, wrap_at=0.24, wrap_by=0.24, folds=3.6, depth=0.030)
    skin = net(o, 'cape', 'spine_03', place, 6, 5)
    cloak = sheet('cape', volcano.CLOTH, place, 32, 16, bone=skin, crease=180, ornament='volcano-cape', density=0.8)

    def torn(p):
        u, v = p.param[:, 0], p.param[:, 1]
        hem = 1 - 0.20 * zigzag(u, 205, 9) - 0.08 * zigzag(u, 208, 19)
        side = np.minimum(u - 0.045 * v * zigzag(v, 202, 9), 1 - u - 0.05 * v * zigzag(v, 203, 8))
        out = np.minimum(hem - v, side + 0.002)
        for at, start, wide in ((0.30, 0.55, 0.035), (0.71, 0.42, 0.045)):
            out = np.minimum(out, np.abs(u - at + 0.02 * np.sin(v * 9)) - wide * ramp(v, start, 1.0) + (v < start) * 1.0)
        return out
    cloak.clip(torn)
    o.add(cloak)


def volcano_banner(o):
    banner(o, IRON, ROCK, volcano.CLOTH, 'volcano-banner', hem=lambda u: 1 - 0.13 * np.floor(np.abs(np.asarray(u) * 5 - 2.5)) - 0.05 * zigzag(u, 211, 9),
           tips=[((x, -0.02, 0), (x * 6, 1, 0), size) for x, size in ((0, 0.09), (-0.026, 0.055), (0.026, 0.065))] + [((0.385, -0.075, 0.018), (1, 0.2, 0), 0.045)])


def volcano_sword(o):
    origin, across, ahead = main_hand(o)
    parts = [haft(LEATHER, -0.285, 0.070)]
    core = [(x, yy, z) for yy, w in ((0.09, 0.024), (0.70, 0.030), (0.98, 0.018)) for x, z in ((-w, 0), (w, 0), (0, 0.0100), (0, -0.0100))] + [(0.006, 1.08, 0)]
    parts.append(solid('core', LAVA, core, bone='weapon'))
    # Blocks of stone, stacked and shifted like courses of a wall.
    rng = np.random.default_rng(73)
    levels = [0.100, 0.245, 0.375, 0.520, 0.655, 0.790, 0.915]
    for k, (y0, y1) in enumerate(zip(levels, levels[1:])):
        w = 0.074 + 0.010 * np.sin(k * 1.1) + 0.004 * k * (k < 4)
        shift = 0.013 * (-1) ** k
        slope = 0.020 * (-1) ** k
        points = []
        for x, yy in ((-w, y0 + 0.016), (-w * 0.80, y0 + 0.004), (w * 0.80, y0 + 0.004 + slope), (w, y0 + 0.020 + slope), (w * rng.uniform(0.94, 1.05), y1 - 0.024 + slope), (w * 0.84, y1 - 0.006 + slope), (-w * 0.84, y1 - 0.006), (-w * rng.uniform(0.94, 1.05), y1 - 0.022)):
            edge = abs(x) > w * 0.9
            points += [(x + shift, yy, 0)] if edge else [(x + shift, yy, 0.0165), (x + shift, yy, -0.0165)]
            if edge:
                points += [(x * 0.66 + shift, yy, 0.0185), (x * 0.66 + shift, yy, -0.0185)]
        parts.append(solid('block', 'obsidian' if k % 2 else BASALT, points, bone='weapon', density=1.2))
    tip = [(x, yy, z) for x, yy in ((-0.078, 0.925), (0.070, 0.945), (0.074, 1.020), (-0.066, 0.985)) for z in (0,)] + \
          [(x, yy, z) for x, yy in ((-0.045, 0.920), (0.045, 0.940), (0.040, 1.040), (-0.030, 0.990)) for z in (-0.016, 0.016)] + [(0.030, BLADE, 0)]
    parts.append(solid('block', ROCK, tip, bone='weapon', density=1.2))
    guard = [(x, yy, z) for x, yy in ((-0.165, 0.052), (-0.150, 0.108), (0.120, 0.112), (0.140, 0.060), (-0.030, 0.046), (0.040, 0.046)) for z in (-0.018, 0.018)] + [(0, 0.080, 0.034), (0, 0.080, -0.034)]
    parts.append(solid('guard', IRON, guard, bone='weapon'))
    for x, way, tall in ((-0.140, (-0.5, 1, 0), 0.060), (0.112, (0.35, 1, 0), 0.075), (-0.150, (-1, -0.6, 0), 0.050)):
        parts.append(column('guard-column', ROCK, np.array([x, 0.085, 0.0]), way, tall, 0.019, rng, bone='weapon'))
    parts.append(lathe('ferrule', IRON, [(-0.296, 0.014), (-0.292, 0.025), (-0.268, 0.025), (-0.262, 0.016)]))
    parts.append(column('pommel', ROCK, np.array([0, -0.285, 0]), (0, -1, 0), 0.066, 0.033, rng, bone='weapon'))
    o.add([set_in(p, origin, across, ahead) for p in parts])


__all__ = ['build_ice', 'build_volcano', 'TAU', 'MAIL', 'ring_of', 'shard']
