"""The Cinderbound: broken basalt over glowing cracks, black iron, a torn red cape and hood."""
import numpy as np

from ice import SHIELD, arm_hole, blade_sheet, cape, disc, edged, gauntlet, hilt, neck_hole, shield_back, shield_face, shield_frame, toecap
from mesh import merge, ramp, shard, sheet, slabs, solid, unit
from outfit import TAU, Outfit, dome, mix, ring_of, set_in

ROCK, IRON, LAVA, CLOTH, DARK, LEATHER, SCALE = 'rock', 'iron', 'lava', 'cloth', 'darkcloth', 'leather', 'mail'


def build(body):
    o = Outfit(body, 23)
    o.undersuit(DARK, LEATHER)
    o.face()
    chest(o)
    waist(o)
    shoulders(o)
    arms(o)
    legs(o)
    hood(o)
    cape(o, CLOTH, left=-0.265, right=0.095, top=1.505, bottom=0.52, hem=torn, ornament='volcano-cape', trim=False)
    sword(o)
    shield(o)
    return o


def zigzag(x, seed, teeth=9, sharp=1.0):
    """An uneven broken line, between 0 and 1."""
    rng = np.random.default_rng(seed)
    at = np.sort(np.concatenate([[0, 1], (np.arange(1, teeth * 2) + rng.uniform(-0.3, 0.3, teeth * 2 - 1)) / (teeth * 2)]))
    high = np.where(np.arange(len(at)) % 2, rng.uniform(0.55, 1.0, len(at)), rng.uniform(0.0, 0.35, len(at))) * sharp
    return np.interp(x, at, high)


def torn(p):
    u, v = p.param[:, 0], p.param[:, 1]
    hem = 1 - 0.26 * zigzag(u, 5, 7) - 0.10 * zigzag(u, 8, 15)
    side = np.minimum(u - 0.05 * v * zigzag(v, 2, 9), 1 - u - 0.07 * v * zigzag(v, 3, 8))
    slit = np.abs(u - 0.63 + 0.02 * np.sin(v * 9)) - 0.045 * ramp(v, 0.55, 1.0)
    return np.minimum(np.minimum(hem - v, side + 0.002), slit + (v < 0.55) * 1.0)


# ---------- Body ----------

def torso_shape(angle, t):
    height = t * 0.67 + 0.95
    front = np.clip(np.cos(angle), 0, 1)
    return 0.013 + 0.014 * np.exp(-((height - 1.40) / 0.09) ** 2) * front ** 1.5 + 0.008 * ramp(height, 1.25, 1.19)


def chest(o):
    y = o.y
    holes = arm_hole(o, 0.092)
    glow = o.plate('chest-glow', LAVA, o.torso, (-180, 180), (y(1.215), y(1.55)), torso_shape, 28, 9, bone='spine_03')
    glow.clip(lambda p: np.minimum(holes(p.verts), neck_hole(p.verts)))
    o.add(glow)

    def surface(u, v):
        a, t = mix(-np.pi, np.pi, u), mix(y(1.215), y(1.55), v)
        return o.torso.point(a, t, torso_shape(a, t))


    def keep(p, u, v):
        q = p[None]
        return holes(q)[0] > 0.012 and neck_hole(q)[0] > 0.006

    o.add(slabs('chest-slabs', ROCK, surface, (1.02, 0.335), 46, 0.020, np.random.default_rng(12), gap=0.0055, keep=keep, bone='spine_03', density=1.1))

    # Iron ribs climb from the waist and grip the stone.
    ribs = o.plate('ribs', IRON, o.torso, (-180, 180), (y(1.16), y(1.36)), lambda a, t: torso_shape(a, t) + 0.018 + 0.006 * ramp(t * 0.67 + 0.95, 1.19, 1.16), 36, 7, bone='spine_03', ornament='volcano-ribs', density=1.1)

    def claws(p):
        a = p.param[:, 0]
        top = 1.205 + 0.115 * zigzag(a, 31, 7) + 0.035 * np.exp(-((a - 0.5) / 0.03) ** 2)
        return top - p.verts[:, 1]

    ribs.clip(claws)
    edged(o, ribs, rim=0.007, trim=None)
    # Two heavy straps over the shoulders.
    for s in (-1, 1):
        def strap(u, v):
            x = s * mix(0.082, 0.132, u)
            k = mix(-0.95, 0.95, v)
            top = 1.545 - 0.012 * (u - 0.5)
            z = -0.02 + 0.128 * np.sin(k * 1.35)
            yy = top - 0.115 * (1 - np.cos(k * 1.5)) - 0.03 * np.abs(k) ** 3
            return np.stack([x, yy, z], -1)
        part = sheet('strap', IRON, strap, 2, 9, flip=s > 0, bone='spine_03')
        edged(o, part, rim=0.008, trim=None)


def waist(o):
    y = o.y
    for k, (low, high, bone) in enumerate(((1.105, 1.185, 'spine_02'), (1.05, 1.13, 'spine_01'))):
        lame = o.plate('lame', IRON, o.torso, (-180, 180), (y(low), y(high)), lambda a, t, k=k, low=low: 0.013 + 0.003 * k + 0.007 * ramp(t * 0.67 + 0.95, low + 0.035, low), 28, 2, bone=bone)
        lame.clip(lambda p, low=low, k=k: p.verts[:, 1] - low - 0.026 * zigzag(p.param[:, 0], 40 + k, 11))
        edged(o, lame, rim=0.005, trim=None)
    belt = o.plate('belt', LEATHER, o.torso, (-180, 180), (y(1.00), y(1.062)), 0.026, 26, 1, bone='pelvis', ornament='belt')
    edged(o, belt, rim=0.012, width=0.006, height=0.003, trim=IRON)
    front = o.torso.point(np.array(0.0), np.array(y(1.03)), 0.028)
    rng = np.random.default_rng(6)
    outline = [(0.052 * np.cos(a) * rng.uniform(0.8, 1.15), 0.046 * np.sin(a) * rng.uniform(0.85, 1.2)) for a in ring_of(7, 0.3, 0.3 + TAU)]
    o.add(solid('buckle', IRON, [front + np.array([x * k, yy * k, z]) for k, z in ((1, 0), (0.7, 0.014)) for x, yy in outline], bone='pelvis'))
    o.add(solid('ember', LAVA, [front + np.array(v) for v in ((0, 0.024, 0.012), (0.014, -0.004, 0.012), (0.002, -0.026, 0.012), (-0.017, 0.002, 0.012), (0, 0, 0.024))], bone='pelvis'))

    def swing(p):
        k = 0.62 * ramp(1.02 - p[:, 1], 0.02, 0.2)
        left = ramp(p[:, 0], -0.06, 0.06)
        return {'pelvis': 1 - k, 'tasset_l': k * left, 'tasset_r': k * (1 - left)}

    def skirt(u, v, drop=0.27, wide=0.040):
        a = u * TAU - np.pi
        p = o.torso.point(a, np.full_like(u, y(1.03)), 0.016)
        fold = 0.013 * v * np.sin(a * 11 + 0.8 * np.sin(a * 3))
        p = p + o.torso.ray(a) * (0.008 + wide * v ** 1.1 + fold)[..., None]
        p[..., 1] -= drop * v
        return p

    cloth = sheet('skirt', DARK, skirt, 40, 4, flip=True, bone=swing, crease=180, ornament='volcano-skirt')
    cloth.clip(lambda p: 1 - 0.42 * zigzag(p.param[:, 0], 77, 13) - p.param[:, 1])
    o.add(cloth)

    # A torn red cloth hangs in front.
    def tabard(u, v):
        x = mix(-0.080, 0.080, u) * (1 + 0.12 * v)
        z = o.torso.point(np.arcsin(np.clip(x / 0.2, -1, 1)), np.full_like(u, y(1.03)), 0.034)[..., 2] + 0.030 * v ** 0.7 + 0.010 * v * np.sin(u * 13)
        return np.stack([x, 1.022 - 0.40 * v, z], -1)
    front_cloth = sheet('tabard', CLOTH, tabard, 10, 7, flip=True, bone=lambda p: {'pelvis': 1 - 0.55 * ramp(1.02 - p[:, 1], 0, 0.3), 'tasset_l': 0.275 * ramp(1.02 - p[:, 1], 0, 0.3), 'tasset_r': 0.275 * ramp(1.02 - p[:, 1], 0, 0.3)}, crease=180, ornament='volcano-tabard')
    front_cloth.clip(lambda p: 1 - 0.36 * zigzag(p.param[:, 0], 15, 4) - p.param[:, 1])
    o.add(front_cloth)

    # Hip plates like broken shovels: iron, with stone riding on them.
    def hip(u, v):
        a, t = np.radians(mix(-138, -8, u)), mix(-0.03, 0.34, v)
        return o.thigh.point(a, t, 0.043 + 0.034 * v)
    plate = sheet('tasset', IRON, hip, 12, 5, bone='tasset_l', mirror=True, ornament='volcano-plate')
    plate.clip(lambda p: 1 - 0.40 * zigzag(p.param[:, 0], 21, 4) - p.param[:, 1])
    edged(o, plate, rim=0.007, trim=None)
    o.add(slabs('tasset-slabs', ROCK, hip, (0.25, 0.18), 11, 0.013, np.random.default_rng(8), gap=0.007, keep=lambda p, u, v: 0.05 < u < 0.95 and v < 0.62, bone='tasset_l', mirror=True))


# ---------- Shoulders and arms ----------

def shoulders(o):
    h = o.body.heads
    for side, big in (('r', True), ('l', False)):
        flip = np.array([-1.0 if side == 'r' else 1.0, 1, 1])
        joint = h['upperarm_l'] * flip
        axis = unit((h['lowerarm_l'] - h['upperarm_l'])) * flip
        out = np.array([0.8, 0.6, 0]) * flip
        across = unit(out - (out @ axis) * axis)
        ahead = np.array([0, 0, 1.0]) - axis[2] * axis
        ahead = unit(ahead - (ahead @ across) * across)
        scale = 1.13 if big else 1.0
        bone = f'pauldron_{side}'

        def cap(u, v, lift=0.0, radius=0.112):
            a = np.radians(mix(-112, 112, u))
            s = mix(-0.085, 0.085 if big else 0.070, v)
            r = scale * radius * np.sqrt(np.clip(1 - np.clip(1 - v, 0, 1) ** 2.2 * 0.92, 0.02, 1)) + lift
            return joint + s[..., None] * axis * scale + (r * np.cos(a))[..., None] * across + (r * 1.08 * np.sin(a))[..., None] * ahead

        o.add(sheet('shoulder-glow', LAVA, cap, 12, 6, flip=side == 'l' and False or side == 'r', bone=bone))
        rng = np.random.default_rng(14 if big else 18)
        stone = slabs('shoulder-slabs', ROCK, (lambda u, v: cap(u, v)) if side == 'l' else (lambda u, v: cap(1 - u, v)), (0.40, 0.19), 24 if big else 20, 0.024 if big else 0.017, rng, gap=0.0055, keep=None, bone=bone, density=1.1)
        o.add(stone)

        def lame(u, v):
            a = np.radians(mix(-100, 100, u))
            s = mix(0.075, 0.165, v)
            r = scale * 0.101 + 0.014 * v
            return joint + s[..., None] * axis + (r * np.cos(a))[..., None] * across + (r * 1.05 * np.sin(a))[..., None] * ahead
        iron = sheet('shoulder-iron', IRON, lame, 14, 3, flip=side == 'r', bone=f'upperarm_{side}', ornament='volcano-plate')
        iron.clip(lambda p: 1 - 0.55 * zigzag(p.param[:, 0], 50 + big, 5) - p.param[:, 1])
        edged(o, iron, rim=0.007, trim=None)

        # Splinters of rock. The sword side carries a whole broken ridge.
        ridge = ((-0.075, 0.10, 0.150, 0.030, 0.0), (-0.045, 0.02, 0.215, 0.036, 0.1), (-0.008, -0.04, 0.180, 0.033, 0.1), (0.030, 0.06, 0.125, 0.028, 0.1),
                 (-0.030, 0.62, 0.110, 0.026, 0.0), (-0.030, -0.60, 0.125, 0.027, 0.0), (0.010, -0.80, 0.085, 0.022, 0.0)) if big else \
                ((-0.045, 0.05, 0.095, 0.024, 0.0), (-0.010, -0.10, 0.115, 0.025, 0.0), (0.026, 0.12, 0.075, 0.021, 0.0))
        for s, a, length, width, bend in ridge:
            foot = joint + s * axis + 0.098 * scale * (np.cos(a) * across + np.sin(a) * ahead)
            way = unit(across * np.cos(a) + np.array([0, 0.55, 0]) + ahead * np.sin(a) * 0.8 - axis * 0.30 + np.array([0, 0, -0.18]))
            o.add(shard('shoulder-shard', ROCK, foot, way, length, width, width * 0.72, side=axis, rng=rng, bend=bend, bone=bone))


def arms(o):
    h = o.body.heads
    elbow = h['lowerarm_l']

    def tube(a, t):
        return 0.011 + 0.012 * ramp(t, 0.30, 0.12) + 0.008 * ramp(t, 0.80, 0.98)

    plate = o.plate('bracer', IRON, o.lowerarm, (-180, 180), (0.14, 0.97), tube, 16, 5, bone='lowerarm_l', mirror=True, ornament='volcano-plate')
    plate.clip(lambda p: np.minimum(p.param[:, 1] - 0.20 * zigzag(p.param[:, 0], 61, 5), 1 - 0.10 * zigzag(p.param[:, 0], 62, 6) - p.param[:, 1]))
    edged(o, plate, rim=0.006, trim=None)

    def top(u, v):
        a, t = np.radians(mix(-70, 70, u)), mix(0.20, 0.88, v)
        return o.lowerarm.point(a, t, tube(a, t) + 0.003)
    o.add(slabs('bracer-slabs', ROCK, top, (0.13, 0.17), 9, 0.012, np.random.default_rng(4), gap=0.0055, bone='lowerarm_l', mirror=True))
    back = unit(elbow - (h['upperarm_l'] + h['hand_l']) / 2)
    cop = dome('elbow', IRON, elbow - back * 0.004, back, (0.050, 0.050, 0.054), up=h['upperarm_l'] - elbow, reach=1.45, columns=10, rows=3, bone='elbow_l', mirror=True, crease=25)
    edged(o, cop, rim=0.005, trim=None)
    o.add(shard('elbow-spike', ROCK, elbow + back * 0.040, back + np.array([0, 0.35, 0]), 0.085, 0.022, 0.018, rng=o.rng, bone='elbow_l', mirror=True))
    gauntlet(o, IRON, IRON)


# ---------- Legs ----------

def legs(o):
    h = o.body.heads
    o.boots(LEATHER, LEATHER, shaft_top=0.36, puff=0.015)

    def front(a, t):
        return 0.018 + 0.012 * np.exp(-np.abs(np.angle(np.exp(1j * a))) / 0.3) + 0.012 * ramp(t, 0.80, 0.92)

    plate = o.plate('greave', IRON, o.calf, (-120, 120), (0.0, 0.90), front, 14, 6, bone='calf_l', mirror=True, ornament='volcano-plate')
    plate.clip(lambda p: np.minimum(p.param[:, 1] - 0.16 * zigzag(p.param[:, 0], 71, 4), 1 - 0.12 * zigzag(p.param[:, 0], 72, 5) - p.param[:, 1]))
    edged(o, plate, rim=0.007, trim=None)

    def shin(u, v):
        a, t = np.radians(mix(-62, 62, u)), mix(0.14, 0.80, v)
        return o.calf.point(a, t, front(a, t) + 0.002)
    o.add(sheet('shin-glow', LAVA, shin, 5, 5, bone='calf_l', mirror=True))
    o.add(slabs('shin-slabs', ROCK, shin, (0.14, 0.30), 13, 0.014, np.random.default_rng(9), gap=0.0055, bone='calf_l', mirror=True))

    knee = h['calf_l'] + np.array([0, 0.004, 0.002])
    rng = np.random.default_rng(2)
    points = [knee + np.array([0.060 * np.cos(a) * rng.uniform(0.85, 1.1), 0.068 * np.sin(a) * rng.uniform(0.85, 1.1), 0.030]) for a in ring_of(9)]
    points += [knee + np.array([0.040 * np.cos(a) * rng.uniform(0.8, 1.1), 0.046 * np.sin(a) * rng.uniform(0.8, 1.1), 0.070]) for a in ring_of(6, 0.4, 0.4 + TAU)]
    o.add(solid('knee', ROCK, points, bone='knee_l', mirror=True))
    o.add(shard('knee-spike', ROCK, knee + np.array([0, 0.016, 0.060]), (0.1, 0.75, 0.75), 0.070, 0.020, 0.016, rng=rng, bone='knee_l', mirror=True))
    band = o.plate('knee-band', IRON, o.calf, (-150, 150), (-0.10, 0.06), 0.022, 12, 1, bone='knee_l', mirror=True)
    edged(o, band, rim=0.006, trim=None)

    cuisse = o.plate('cuisse', IRON, o.thigh, (-80, 80), (0.52, 0.90), lambda a, t: 0.024 + 0.006 * np.cos(a), 10, 4, bone='thigh_l', mirror=True, ornament='volcano-plate')
    cuisse.clip(lambda p: np.minimum(p.param[:, 1] - 0.42 * zigzag(p.param[:, 0], 81, 3), 1.001 - p.param[:, 1]))
    edged(o, cuisse, rim=0.007, trim=None)
    toecap(o, IRON)


# ---------- Head ----------

def hood(o):
    head = o.head
    deg = np.degrees

    def shell(angle, lift):
        a, b = np.abs(deg(angle)), deg(lift)
        sag = 0.030 * ramp(a, 90, 180) * np.exp(-((b - 32) / 30) ** 2)
        folds = 0.0045 * np.sin(b * 0.16 + 1.8 * np.cos(angle * 2)) * ramp(a, 50, 90) + 0.004 * np.sin(angle * 7 + b * 0.05) * ramp(a, 60, 100)
        edge = 0.014 * np.exp(-((a - 50) / 16) ** 2) + 0.012 * np.exp(-((b - 36) / 14) ** 2) * ramp(a, 60, 20)
        return 0.032 + sag + folds + edge + 0.012 * ramp(b, 55, 90)

    def place(u, v):
        angle, lift = mix(-np.pi, np.pi, u), mix(np.radians(-58), np.pi / 2, v)
        return head.point(angle, lift, shell(angle, lift))

    cloth = sheet('hood', CLOTH, place, 34, 15, bone='head', density=1.4, crease=180, ornament='volcano-hood')

    def keep(p):
        a, b = np.abs(deg(mix(-np.pi, np.pi, p.param[:, 0]))), mix(-58, 90, p.param[:, 1])
        side = np.interp(b, [-60, -30, 0, 20, 32], [44, 47, 50, 48, 40])
        return np.maximum((b - (31 - 0.006 * a ** 2)) / 60, (a - side) / 60)

    cloth.clip(keep)
    o.add(cloth, cloth.rim(0.012))
    o.add(cloth.trim(0.012, 0.004, CLOTH, only=lambda q: q[2] > 0.06, crease=180))

    def cowl(u, v):
        a = u * TAU - np.pi
        r = np.interp(v, [0, 0.25, 0.6, 1], [0.092, 0.120, 0.172, 0.205]) + 0.007 * np.sin(v * 15 + 2 * np.cos(a)) + 0.006 * np.sin(a * 6 + v * 5) * v
        yy = np.interp(v, [0, 0.25, 0.6, 1], [1.665, 1.615, 1.575, 1.515]) - 0.045 * np.clip(np.cos(a), 0, 1) ** 1.5 * v
        return np.stack([1.10 * r * np.sin(a), yy, 0.018 - 0.028 * v + r * 0.86 * np.cos(a)], -1)
    wrap = sheet('cowl', CLOTH, cowl, 30, 8, flip=True, bone=lambda p: {'spine_03': 1 - ramp(p[:, 1], 1.57, 1.65), 'neck_01': ramp(p[:, 1], 1.57, 1.65)}, crease=180, density=1.0, ornament='volcano-hood')
    wrap.clip(lambda p: 1 - 0.22 * zigzag(p.param[:, 0], 91, 12) - p.param[:, 1])
    o.add(wrap)

    # An iron jaw guard. It leaves only the eyes in the open.
    def guard(angle, lift):
        a, b = np.abs(deg(angle)), deg(lift)
        keel = 0.013 * np.exp(-(a / 13)) * ramp(b, 6, -12)
        flat = 0.006 * np.exp(-((a - 34) / 14) ** 2)
        return 0.011 + keel + flat + 0.006 * ramp(b, -40, -52)

    def mask(u, v):
        angle, lift = np.radians(mix(-88, 88, u)), np.radians(mix(-53, 9, v))
        return o.jaw.point(angle, lift, guard(angle, lift))
    jaw = sheet('jaw', IRON, mask, 26, 9, bone='head', density=1.9, crease=28, ornament='volcano-jaw')

    def upper(p):
        a, b = np.abs(mix(-88, 88, p.param[:, 0])), mix(-53, 9, p.param[:, 1])
        top = np.interp(a, [0, 5, 14, 26, 40, 60, 88], [3, 1, -10, -13, -9, 2, 8])
        return (top - b) / 60
    jaw.clip(upper)
    edged(o, jaw, rim=0.009, width=0.006, height=0.003, trim=IRON)

    # The broken crown: an iron band and a ring of basalt splinters.
    def band(u, v):
        angle, lift = np.radians(mix(-128, 128, u)), np.radians(mix(13, 33, v))
        return head.point(angle, lift, shell(angle, lift) + 0.007)
    crown = sheet('crown', IRON, band, 34, 4, bone='head', density=1.8, ornament='volcano-crown')

    def rough(p):
        a, b = np.abs(mix(-128, 128, p.param[:, 0])), mix(13, 33, p.param[:, 1])
        low = 17 - 8 * np.exp(-(a / 9)) + 0.0004 * a ** 2 - 4 * ramp(a, 60, 110)
        high = 24 + 8 * zigzag(p.param[:, 0], 95, 9)
        return np.minimum(b - low, high - b) / 60
    crown.clip(rough)
    edged(o, crown, rim=0.008, trim=None)
    rng = np.random.default_rng(33)
    for a, b, length, width, up, bend in ((0, 27, 0.075, 0.017, 1.2, 0), (17, 27, 0.055, 0.015, 1.2, 0), (-19, 27, 0.066, 0.016, 1.1, 0), (39, 26, 0.105, 0.020, 1.1, 0), (-41, 26, 0.092, 0.020, 1.0, 0),
                                         (63, 24, 0.150, 0.023, 0.95, 0), (-64, 24, 0.170, 0.024, 0.95, 0), (88, 22, 0.110, 0.020, 0.8, 0), (-90, 22, 0.085, 0.019, 0.8, 0), (112, 21, 0.070, 0.017, 0.6, 0), (-114, 21, 0.078, 0.017, 0.6, 0)):
        angle, lift = np.radians(np.array(float(a))), np.radians(np.array(float(b)))
        normal = head.ray(angle, lift)
        foot = head.point(angle, lift, shell(angle, lift) + 0.002)
        way = unit(normal * [1, 0.2, 1] * 0.55 + np.array([0, up, -0.28]))
        o.add(shard('crown-shard', ROCK, foot, way, length, width, width * 0.7, side=np.cross(normal, way), rng=rng, bend=bend, bone='head', density=1.2))


# ---------- Sword and shield ----------

def sword(o):
    origin, across, ahead, palm = o.grip('r')
    o.body.add_bone('weapon', 'hand_r', origin, origin + across)
    parts = [hilt(o, LEATHER, IRON)]
    # A molten core with broken plates of black stone on both edges.
    core = [(x, y, z) for y, w in ((0.09, 0.016), (0.50, 0.017), (0.70, 0.012)) for x, z in ((-w, 0), (w, 0), (0, 0.0068), (0, -0.0068))] + [(0, 0.80, 0)]
    parts.append(solid('core', LAVA, core, bone='weapon'))
    front = [(0.085, 0.235, 0.050, 0.040), (0.222, 0.385, 0.056, 0.043), (0.372, 0.545, 0.055, 0.047), (0.532, 0.700, 0.052, 0.036), (0.688, 0.868, 0.040, -0.004)]
    rear = [(0.085, 0.180, 0.034, 0.042), (0.190, 0.330, 0.030, 0.040), (0.322, 0.470, 0.036, 0.030), (0.480, 0.640, 0.030, 0.034), (0.632, 0.800, 0.031, 0.004)]
    for sign, plates in ((1, front), (-1, rear)):
        for y0, y1, w0, w1 in plates:
            inner0, inner1 = 0.0055, 0.0045 if w1 > 0.01 else -0.002
            points = []
            for y, w, inner in ((y0, w0 * 0.86, inner0), (y0 + 0.022, w0, inner0), (y1 - 0.02, w1, inner1), (y1, w1 * 0.55, inner1)):
                points += [(sign * w, y, 0)] + [(sign * mix(inner, max(w, inner + 0.001), k), y, z) for k, z in ((0.0, 0.0085), (0.0, -0.0085), (0.42, 0.0095), (0.42, -0.0095))]
            parts.append(solid('blade', ROCK if sign < 0 else 'obsidian', points, bone='weapon', density=1.3))
    guard = [(x, y, z) for x, y in ((-0.075, 0.074), (-0.030, 0.052), (0.034, 0.052), (0.092, 0.088), (0.040, 0.100), (-0.036, 0.098)) for z in (-0.011, 0.011)] + [(0, 0.075, 0.021), (0, 0.075, -0.021)]
    parts.append(solid('guard', IRON, guard, bone='weapon'))
    rng = np.random.default_rng(3)
    parts.append(shard('guard-spike', ROCK, (0.070, 0.085, 0), (0.75, 0.75, 0), 0.055, 0.013, 0.010, side=(0, 0, 1), rng=rng, bone='weapon'))
    parts.append(shard('guard-spike', ROCK, (-0.062, 0.070, 0), (-0.9, -0.35, 0), 0.045, 0.012, 0.010, side=(0, 0, 1), rng=rng, bone='weapon'))
    parts.append(solid('pommel', ROCK, [np.array([0, -0.076, 0]) + unit(rng.normal(size=3)) * 0.026 for _ in range(16)], bone='weapon'))
    o.add([set_in(p, origin, across, ahead) for p in parts])


def shield(o):
    settle = shield_frame(o)
    parts = shield_back(LEATHER, 'wood', IRON)
    parts.append(disc('shield-glow', LAVA, 0.03, SHIELD - 0.02, 0.002, 4, crease=60))
    rng = np.random.default_rng(29)

    def square(u, v):
        x, yy = (u - 0.5) * 0.68, (v - 0.5) * 0.68
        r = np.hypot(x, yy)
        return np.stack([x, yy, 0.03 + 0.002 + shield_face(np.minimum(r, SHIELD - 0.002)) - 0.10 * np.maximum(r - SHIELD + 0.02, 0)], -1)

    parts.append(slabs('shield-slabs', ROCK, square, (0.68, 0.68), 44, 0.019, rng, gap=0.007, keep=lambda p, u, v: 0.035 < np.hypot(p[0], p[1]) < 0.284, bone='shield', density=1.1))
    # A rim of iron with pieces missing.
    for a0, a1 in ((0.12, 1.55), (1.80, 3.35), (3.62, 4.70), (4.92, 6.18)):
        rim = disc('shield-rim', IRON, SHIELD - 0.034, SHIELD + 0.008, lambda r, a: shield_face(np.minimum(r, SHIELD - 1e-4)) + 0.022 - 0.03 * ramp(r, SHIELD - 0.008, SHIELD + 0.008), 3, columns=9, a0=a0, a1=a1, crease=50, ornament='volcano-rim')
        parts += [rim, rim.rim(0.016)]
    for a, length in ((0.0, 0.080), (1.68, 0.095), (3.48, 0.105), (4.81, 0.085)):
        d = np.array([np.sin(a), np.cos(a), 0])
        parts.append(shard('shield-spike', ROCK, d * 0.268 + [0, 0, 0.045], d + [0, 0, 0.18], length, 0.027, 0.018, side=(0, 0, 1), rng=rng, bone='shield'))
    points = [(r * np.cos(a) * rng.uniform(0.88, 1.1), r * np.sin(a) * rng.uniform(0.88, 1.1), z) for r, z, n in ((0.072, 0.098, 8), (0.056, 0.132, 7)) for a in ring_of(n)] + [(0.01, 0.005, 0.158)]
    parts.append(solid('boss', IRON, points, bone='shield'))
    for k in range(3):
        a = k / 3 * TAU + 0.5
        parts.append(shard('boss-spike', ROCK, (0.026 * np.cos(a), 0.026 * np.sin(a), 0.132), (np.cos(a) * 0.35, np.sin(a) * 0.35, 1), 0.075, 0.017, 0.014, rng=rng, bone='shield'))
    o.add([settle(p) for p in parts])
