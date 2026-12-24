"""The Rimewarden: pale steel in overlapping shards, crystal edges, blue cloth and fur."""
import numpy as np

from mesh import crystal, merge, ramp, sheet, solid, sweep, unit
from outfit import TAU, Outfit, dome, mix, ring_of, set_in, tufts

STEEL, EDGE, CRYSTAL, CLOTH, LEATHER, FUR, MAIL = 'steel', 'frostiron', 'crystal', 'cloth', 'leather', 'fur', 'mail'


def bell(x, middle, width):
    return np.exp(-((np.asarray(x) - middle) / width) ** 2)


def build(body):
    o = Outfit(body, 7)
    h = body.heads
    rng = o.rng
    o.undersuit(CLOTH, LEATHER)
    o.face()
    chest(o)
    waist(o)
    shoulders(o)
    arms(o)
    legs(o)
    helmet(o)
    collar(o)
    cape(o)
    sword(o)
    shield(o)
    return o


def edged(o, part, *, rim=0.006, width=0.007, height=0.0035, trim=EDGE, only=None):
    """A plate, the thickness of its edge, and a raised border."""
    o.add(part, part.rim(rim))
    if trim:
        o.add(part.trim(width, height, trim, only=only))
    return part


# ---------- Body ----------

def arm_hole(o, size=0.088):
    h = o.body.heads
    axis = unit(h['lowerarm_l'] - h['upperarm_l'] + np.array([0.12, 0.05, 0]))

    def keep(p):
        q = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1) - h['upperarm_l']
        along = q @ axis
        away = np.linalg.norm(q - along[:, None] * axis, axis=1)
        return np.maximum(away - size, -0.035 - along)

    return keep


def neck_hole(p, front=0.10, back=0.075):
    z = p[:, 2] + 0.015
    return np.hypot(p[:, 0] / 1.05, z / np.where(z > 0, 1.0, 0.9)) - np.where(z > 0, front, back) + 10 * np.maximum(0, 1.47 - p[:, 1])


def chest(o):
    y = o.y

    def shape(angle, t):
        height = t * 0.67 + 0.95
        front = np.clip(np.cos(angle), 0, 1)
        a = np.angle(np.exp(1j * angle))
        return (0.017 + 0.013 * bell(height, 1.39, 0.085) * front ** 1.5
                + 0.012 * np.exp(-np.abs(a) / 0.16) * ramp(height, 1.17, 1.25) * ramp(height, 1.53, 1.46)
                + 0.012 * ramp(height, 1.235, 1.185))

    holes = arm_hole(o)
    plate = o.plate('breastplate', STEEL, o.torso, (-180, 180), (y(1.185), y(1.555)), shape, 34, 13, bone='spine_03', ornament='ice-chest', density=1.25)
    plate.clip(lambda p: np.minimum(holes(p.verts), neck_hole(p.verts)))
    edged(o, plate)

    # Two layers climb to a point at the heart, like ice that grew upwards.
    for k, (top, base, reach, lift) in enumerate(((1.425, 1.262, 118, 0.0065), (1.335, 1.215, 100, 0.0125))):
        layer = o.plate(f'petal-{k}', STEEL, o.torso, (-reach, reach), (y(1.18), y(top + 0.004)), lambda a, t, lift=lift: shape(a, t) + lift, 24, 8, bone='spine_03', ornament='ice-petal')

        def points(p, top=top, base=base, reach=reach):
            a = np.abs(p.param[:, 0] - 0.5) * 2
            edge = base + (top - base) * np.exp(-a / 0.17) + 0.045 * np.exp(-((a - 0.62) / 0.13) ** 2)
            return np.minimum(edge - p.verts[:, 1], 0.5 * (1.02 - a) - 0.012)

        layer.clip(points)
        edged(o, layer, rim=0.005, width=0.006, height=0.003, only=lambda q: q[1] > 1.20)

    heart = o.torso.point(np.array(0.0), np.array(y(1.425)), 0.034)
    gem = solid('gem', CRYSTAL, [heart + np.array([x, yy, z]) for x, yy, z in
                                 [(0, 0.052, -0.004), (0, -0.075, -0.006), (0.024, 0.008, -0.004), (-0.024, 0.008, -0.004), (0, 0.012, 0.017), (0, -0.018, 0.015)]], bone='spine_03')
    o.add(gem)
    for s in (-1, 1):  # two slim shards beside it
        at = o.torso.point(np.array(s * 0.33), np.array(y(1.43)), 0.028)
        o.add(solid('gem', CRYSTAL, [at + np.array([s * x, yy, z]) for x, yy, z in
                                     [(-0.012, -0.045, -0.004), (0.030, 0.038, -0.01), (0.002, 0.004, -0.004), (0.016, -0.004, -0.004), (0.010, 0.002, 0.008)]], bone='spine_03'))


def waist(o):
    y = o.y
    for k, (low, high, bone) in enumerate(((1.135, 1.205, 'spine_02'), (1.09, 1.158, 'spine_01'), (1.045, 1.112, 'pelvis'))):
        lame = o.plate('lame', STEEL, o.torso, (-180, 180), (y(low), y(high)),
                       lambda a, t, k=k, low=low: 0.012 + 0.002 * k + 0.008 * ramp(t * 0.67 + 0.95, low + 0.03, low), 26, 2, bone=bone)
        lame.clip(lambda p, low=low: p.verts[:, 1] - low - 0.018 * np.abs(np.sin(p.param[:, 0] * TAU * 2)) ** 1.0 + 0.016)
        edged(o, lame, rim=0.004, width=0.004, height=0.002, only=lambda q, low=low: q[1] < low + 0.03)

    belt = o.plate('belt', LEATHER, o.torso, (-180, 180), (y(1.018), y(1.062)), 0.026, 26, 1, bone='pelvis', ornament='belt')
    edged(o, belt, rim=0.012, width=0.005, height=0.002)
    front = o.torso.point(np.array(0.0), np.array(y(1.04)), 0.03)
    o.add(solid('buckle', EDGE, [front + np.array([x * k, yy * k, z]) for k, z in ((1, 0), (0.72, 0.012)) for x, yy in
                                 ((0, 0.045), (0.036, 0.022), (0.036, -0.022), (0, -0.045), (-0.036, -0.022), (-0.036, 0.022))], bone='pelvis'))
    o.add(solid('gem', CRYSTAL, [front + np.array(v) for v in ((0, 0.026, 0.01), (0.017, 0, 0.01), (0, -0.026, 0.01), (-0.017, 0, 0.01), (0, 0, 0.026))], bone='pelvis'))

    def skirt(u, v):
        a = u * TAU - np.pi
        t = np.full_like(u, y(1.035))
        p = o.torso.point(a, t, 0.018)
        drop = v * 0.20
        flare = 0.012 + 0.045 * v ** 1.2 + 0.010 * v * np.sin(a * 9)
        p = p + o.torso.ray(a) * flare[..., None]
        p[..., 1] -= drop
        return p

    def swing(p):
        k = 0.62 * ramp(1.02 - p[:, 1], 0.02, 0.2)
        left = ramp(p[:, 0], -0.06, 0.06)
        return {'pelvis': 1 - k, 'tasset_l': k * left, 'tasset_r': k * (1 - left)}

    o.add(sheet('mail-skirt', MAIL, skirt, 32, 4, flip=True, bone=swing, crease=180, density=1.2))

    # Hanging plates over the hips.
    for k, (a0, a1, low, high, lift) in enumerate(((-128, -48, -0.01, 0.37, 0.040), (-62, 26, -0.01, 0.42, 0.046))):
        tasset = o.plate(f'tasset-{k}', STEEL, o.thigh, (a0, a1), (low, high), lambda a, t, lift=lift: lift + 0.012 * t / 0.4 + 0.006 * np.cos((a - np.radians((a0 + a1) / 2)) * 1.6), 7, 6,
                         bone='tasset_l', mirror=True, ornament='ice-tasset')
        tasset.clip(lambda p: 1 - p.param[:, 1] - 0.42 * np.abs(p.param[:, 0] - 0.5) * 1.6 + 0.0)
        edged(o, tasset, rim=0.005, width=0.006, height=0.003)


# ---------- Shoulders and arms ----------

def shoulders(o):
    h = o.body.heads
    joint = h['upperarm_l']
    axis = unit(h['lowerarm_l'] - joint)
    out = unit(np.array([0.80, 0.60, 0.0]))
    out = unit(out - (out @ axis) * axis * 0.4)
    ahead = np.cross(out, axis) * -1
    ahead = unit(ahead * np.sign(ahead[2]))
    across = np.cross(axis, ahead) * -1
    across = across * np.sign(across @ out)

    def lame(name, along, radius, half, flare, columns=12, rows=6, **options):
        """A bent strip round the arm; along = (start, end) down the arm."""
        def place(u, v):
            a = mix(-half, half, u)
            s = mix(along[0], along[1], v)
            r = radius(v) + flare * ramp(v, 0.62, 1.0)
            return joint + s[..., None] * axis + (r * np.cos(a) * 1.0)[..., None] * across + (r * np.sin(a) * 1.08)[..., None] * ahead
        return sheet(name, STEEL, place, columns, rows, flip=False, mirror=True, **options)

    half = np.radians(112)
    layers = [
        ('pauldron-0', (-0.075, 0.075), lambda v: 0.118 * np.sqrt(np.clip(1 - (1 - v) ** 2.4, 0.02, 1)), 0.012, 'pauldron_l'),
        ('pauldron-1', (0.040, 0.118), lambda v: 0.105 - 0.002 * v, 0.010, 'pauldron_l'),
        ('pauldron-2', (0.090, 0.165), lambda v: 0.094 - 0.004 * v, 0.010, 'upperarm_l'),
    ]
    for k, (name, along, radius, flare, bone) in enumerate(layers):
        part = lame(name, along, radius, half - 0.12 * k, flare, rows=5 if k == 0 else 3, bone=bone, ornament='ice-pauldron')
        part.clip(lambda p: 1 - p.param[:, 1] - 0.34 * (np.abs(p.param[:, 0] - 0.5) * 2) ** 1.2 + 0.0)
        edged(o, part, rim=0.005, width=0.006, height=0.003)

    # Crystal fins grow out of the top plate; the shield side is taller.
    rng = np.random.default_rng(3)
    for k, (s, a, length, width) in enumerate(((-0.036, 0.10, 0.105, 0.017), (-0.004, 0.02, 0.135, 0.020), (0.030, -0.10, 0.092, 0.016), (-0.010, -0.42, 0.074, 0.013), (-0.012, 0.50, 0.070, 0.013))):
        r = 0.100
        foot = joint + s * axis + r * np.cos(a) * across + r * np.sin(a) * ahead
        way = unit(across * np.cos(a) * 1.0 + np.array([0.0, 0.75, 0]) + ahead * (np.sin(a) * 0.8) - axis * 0.25)
        o.add(crystal('fin', CRYSTAL, foot, way, length, width, depth=width * 0.62, side=axis, rng=rng, bone='pauldron_l', mirror=True, density=0.8))


def arms(o):
    h = o.body.heads
    elbow = h['lowerarm_l']

    def bracer(a, t):
        return 0.010 + 0.010 * ramp(t, 0.30, 0.14) + 0.009 * ramp(t, 0.78, 0.97) + 0.006 * np.exp(-np.abs(np.angle(np.exp(1j * a))) / 0.22)

    plate = o.plate('bracer', STEEL, o.lowerarm, (-180, 180), (0.16, 0.97), bracer, 14, 6, bone='lowerarm_l', mirror=True, ornament='ice-bracer')
    plate.clip(lambda p: p.param[:, 1] - 0.10 + 0.11 * np.cos((p.param[:, 0] - 0.5) * TAU))
    edged(o, plate, rim=0.005)
    for k, t in enumerate((0.36, 0.55, 0.72)):
        at = o.lowerarm.point(np.array(0.0), np.array(t), 0.010)
        way = unit(o.lowerarm.ray(np.array(0.0)) * 0.5 - o.lowerarm.axis)
        o.add(crystal('spur', CRYSTAL, at, way, 0.075 - 0.012 * k, 0.012, depth=0.007, side=np.cross(way, o.lowerarm.axis), rng=o.rng, bone='lowerarm_l', mirror=True, density=0.8))

    back = unit(np.cross(unit(elbow - h['upperarm_l']), np.array([0, 0, 1.0])) * 0.2 + unit(elbow - (h['upperarm_l'] + h['hand_l']) / 2))
    cop = dome('elbow', STEEL, elbow - back * 0.004, back, (0.052, 0.052, 0.056), up=h['upperarm_l'] - elbow, reach=1.5, columns=12, rows=4,
               shape=lambda a, b: 1 + 0.35 * np.abs(np.cos(a)) ** 6 * ramp(b, 0.8, 1.5), bone='elbow_l', mirror=True)
    edged(o, cop, rim=0.004, width=0.005)
    gauntlet(o, STEEL, EDGE)


def gauntlet(o, metal, trim, pointed=True):
    """A plate over the back of the hand and one on each first finger joint."""
    b = o.body
    h, t = b.heads, b.tails
    for side in 'lr':
        origin, across, ahead, palm = o.grip(side)
        s = f'_{side}'
        wrist = h['hand' + s]
        width = np.linalg.norm(h['index_01' + s] - h['pinky_01' + s])
        middle = (h['index_01' + s] + h['pinky_01' + s]) / 2
        length = (middle - wrist) @ ahead
        c = wrist + across * ((middle - wrist) @ across) * 0.5

        def place(u, v):
            k = mix(-1, 1, u)
            wide = mix(width * 0.66, width * 0.86, v)
            bow = 0.026 - 0.018 * np.abs(k) ** 2.4 + 0.004 * np.sin(v * np.pi)
            tip = mix(-0.005, length + 0.006 - 0.012 * np.abs(k) ** 2, v)
            return c + (k * wide)[..., None] * across + tip[..., None] * ahead - bow[..., None] * palm

        part = sheet('handplate', metal, place, 6, 3, flip=side == 'r', bone='hand' + s)
        o.add(part, part.rim(0.004), part.trim(0.004, 0.002, trim))
        for finger in ('index', 'middle', 'ring', 'pinky'):
            a, e = h[f'{finger}_01{s}'], t[f'{finger}_01{s}']
            d = unit(e - a)
            up = unit(-palm - (-palm @ d) * d)
            w = np.cross(d, up)
            r = 0.0125 if finger != 'pinky' else 0.011
            pts = [a + d * k * np.linalg.norm(e - a) + w * r * x + up * r * z for k in (0.08, 0.92) for x, z in ((-1, 0.2), (1, 0.2), (0.62, 1.05), (-0.62, 1.05))]
            o.add(solid('fingerplate', metal, pts, bone=f'{finger}_01{s}', density=0.7))


# ---------- Legs ----------

def legs(o):
    h = o.body.heads
    o.boots(LEATHER, LEATHER, shaft_top=0.33)

    def greave(a, t):
        return 0.017 + 0.010 * np.exp(-np.abs(np.angle(np.exp(1j * a))) / 0.2) + 0.010 * ramp(t, 0.16, 0.04) + 0.012 * ramp(t, 0.80, 0.90)

    plate = o.plate('greave', STEEL, o.calf, (-128, 128), (0.02, 0.88), greave, 14, 7, bone='calf_l', mirror=True, ornament='ice-greave')
    plate.clip(lambda p: np.minimum(p.param[:, 1] - 0.09 + 0.10 * np.cos((p.param[:, 0] - 0.5) * 5), 1.0 - p.param[:, 1] - 0.09 * np.abs(p.param[:, 0] - 0.5) * 2 + 0.001))
    edged(o, plate)

    knee = h['calf_l'] + np.array([0, 0.004, 0.004])
    cop = dome('knee', STEEL, knee, (0.05, 0.05, 1), (0.062, 0.070, 0.066), reach=1.45, columns=14, rows=4,
               shape=lambda a, b: 1 + 0.45 * np.clip(np.cos(a), 0, 1) ** 8 * ramp(b, 0.7, 1.4) + 0.10 * np.abs(np.sin(a)) ** 10, bone='knee_l', mirror=True)
    edged(o, cop, rim=0.005)
    o.add(solid('gem', CRYSTAL, [knee + np.array(v) for v in ((0, 0.036, 0.062), (0.016, 0.0, 0.062), (0, -0.040, 0.060), (-0.016, 0.0, 0.062), (0.004, 0.004, 0.082))], bone='knee_l', mirror=True))

    cuisse = o.plate('cuisse', STEEL, o.thigh, (-82, 82), (0.50, 0.90), lambda a, t: 0.022 + 0.006 * np.cos(a) + 0.006 * ramp(t, 0.60, 0.5), 9, 5, bone='thigh_l', mirror=True, ornament='ice-tasset')
    cuisse.clip(lambda p: p.param[:, 1] - 0.36 * np.abs(p.param[:, 0] - 0.5) * 2 + 0.0)
    edged(o, cuisse, rim=0.005)
    toecap(o, STEEL)


def toecap(o, metal, start=0.52):
    """Three overlapping plates over the front of the boot."""
    boot = next(p for p in o.parts if p.name == 'boot')
    grid = boot.verts.reshape(15, 17, 3)
    from scipy.interpolate import RegularGridInterpolator
    lines = np.linspace(0, 1, 15), np.linspace(0, 1, 17)
    at = RegularGridInterpolator(lines, grid)
    normal = RegularGridInterpolator(lines, boot.vertex_normals().reshape(15, 17, 3))
    for k, (a, b) in enumerate(((0.80, 0.985), (0.62, 0.84), (0.44, 0.66))):
        def place(u, v):
            q = np.stack([mix(a, b, v), mix(0.17, 0.83, u)], -1)
            lift = 0.004 + 0.005 * ramp(v, 0.6, 1.0) * (k > 0) + 0.002 * k
            return at(q) + unit(normal(q)) * np.asarray(lift)[..., None]
        bone = 'ball_l' if k == 0 else 'foot_l'
        part = sheet('sabaton', metal, place, 8, 2, flip=True, bone=bone, mirror=True)
        o.add(part, part.rim(0.003))


# ---------- Head ----------

def helmet(o):
    head = o.head
    deg = np.degrees

    def opening(angle, lift):
        """Positive on the helmet, negative where the face looks out."""
        a = np.abs(deg(angle))
        b = deg(lift)
        brow = 15 - 9 * np.exp(-(a / 7) ** 2) + 0.10 * a - 0.0020 * a ** 2  # with a short point over the nose
        side = np.interp(b, [-60, -38, -20, 0, 15], [20, 27, 37, 42, 38])
        return np.maximum((b - brow) / 60, (a - side) / 60)

    def hem(angle):
        a = np.abs(deg(angle))
        return np.interp(a, [0, 30, 60, 90, 130, 180], [-46, -46, -40, -30, -30, -36])

    def shell(angle, lift):
        a, b = np.abs(deg(angle)), deg(lift)
        back = ramp(a, 70, 150)
        tail = 0.050 * back * ramp(b, -2, -40) ** 1.3
        ridge = 0.010 * np.exp(-(a / 5) ** 2) * ramp(b, 20, 40) + 0.010 * np.exp(-((180 - a) / 5) ** 2) * ramp(b, -20, 10)
        cheek = 0.012 * bell(a, 50, 25) * ramp(b, 0, -30)
        return 0.021 + tail + ridge + cheek + 0.006 * ramp(b, 70, 90)

    def place(u, v):
        angle = mix(-np.pi, np.pi, u)
        lift = mix(np.radians(hem(angle)), np.pi / 2, v)
        return head.point(angle, lift, shell(angle, lift))

    helm = sheet('helmet', STEEL, place, 40, 17, bone='head', density=1.7, ornament='ice-helm')

    def keep(p):
        angle = mix(-np.pi, np.pi, p.param[:, 0])
        lift = mix(np.radians(hem(angle)), np.pi / 2, p.param[:, 1])
        return opening(angle, lift)

    helm.clip(keep)
    edged(o, helm, rim=0.009, width=0.008, height=0.004)

    # A brow plate and two cheek petals lie over the shell.
    def over(name, a0, a1, low, high, lift_by, columns, rows, cut):
        def spot(u, v):
            angle = np.radians(mix(a0, a1, u))
            lift = np.radians(mix(low, high, v))
            return head.point(angle, lift, shell(angle, lift) + lift_by)
        part = sheet(name, STEEL, spot, columns, rows, bone='head', density=1.7)
        part.clip(lambda p: cut(mix(a0, a1, p.param[:, 0]), mix(low, high, p.param[:, 1])))
        edged(o, part, rim=0.006, width=0.005, height=0.0025)

    over('brow', -96, 96, 0, 62, 0.007, 28, 8,
         lambda a, b: np.minimum((b - (17.5 - 9 * np.exp(-(a / 7) ** 2) + 0.10 * np.abs(a) - 0.0020 * a ** 2)) / 60,
                                 (21 + 34 * np.exp(-(np.abs(a) / 13)) + 10 * np.exp(-((np.abs(a) - 62) / 14) ** 2) - b) / 60))

    # The crest: crystals that lean back along the middle of the helmet.
    rng = np.random.default_rng(11)
    for k, (b, length, width) in enumerate(((44, 0.060, 0.012), (60, 0.092, 0.015), (78, 0.122, 0.017), (97, 0.128, 0.017), (116, 0.108, 0.015), (134, 0.080, 0.013))):
        angle, lift = (0.0, b) if b <= 90 else (np.pi, 180 - b)
        foot = head.point(np.array(angle), np.array(np.radians(lift)), 0.018)
        normal = head.ray(np.array(angle), np.array(np.radians(lift)))
        way = unit(normal * 0.62 + np.array([0, 0.30, -0.80]))
        o.add(crystal('crest', CRYSTAL, foot, way, length, width * 0.7, depth=width * 1.5, side=(1, 0, 0), rng=rng, bone='head', density=1.0))
    for s in (-1, 1):  # swept shards at the temples
        for k, (a, b, length) in enumerate(((84, 14, 0.135), (93, 3, 0.105), (101, -7, 0.075))):
            foot = head.point(np.radians(np.array(s * a)), np.radians(np.array(b)), 0.022)
            way = unit([s * 0.24, 0.62 - 0.16 * k, -0.80])
            o.add(crystal('crest', CRYSTAL, foot, way, length, 0.013, depth=0.006, side=(0, 1, 0), rng=rng, bone='head', density=1.0))


def collar(o):
    """Thick white fur round the neck, and a scarf that fills the gap above it."""
    def scarf(u, v):
        a = u * TAU - np.pi
        y = mix(1.50, 1.625, v) - 0.018 * np.cos(a) * v + 0.035 * np.clip(-np.cos(a), 0, 1) * v
        r = mix(0.135, 0.083, ramp(v, 0, 0.75)) + 0.006 * np.sin(v * 19 + 1.5 * np.sin(a * 2)) + 0.004 * np.sin(a * 5 + v * 6)
        return np.stack([r * np.sin(a), y, 0.004 + 0.02 * v + r * np.cos(a) * 0.98], -1)
    o.add(sheet('scarf', CLOTH, scarf, 22, 7, bone=lambda p: {'spine_03': 1 - ramp(p[:, 1], 1.53, 1.6), 'neck_01': ramp(p[:, 1], 1.53, 1.6)}, crease=180))

    def roll(a, b):
        r = 0.142 + 0.036 * np.cos(b)
        y = 1.556 + 0.032 * np.sin(b) - 0.042 * np.clip(np.cos(a), 0, 1) ** 1.2 * 0.9
        return np.stack([1.12 * r * np.sin(a), y, -0.008 + r * np.cos(a) * 0.92], -1)

    rng = np.random.default_rng(5)
    points, normals, flow = [], [], []
    for row, b in enumerate((2.35, 1.75, 1.15, 0.55, 0.0, -0.45)):  # rows over the roll, from the neck outwards
        count = 26 + 3 * row
        for k in range(count):
            a = (k + 0.5 * (row % 2) + rng.uniform(-0.25, 0.25)) / count * TAU
            c = b + rng.uniform(-0.2, 0.2)
            way = np.array([np.sin(a), 0, np.cos(a)])
            points.append(roll(np.array(a), np.array(c)))
            normals.append(unit(way * np.cos(c) + [0, np.sin(c), 0]))
            flow.append(unit(way * max(np.sin(c), 0.25) + [0, -max(np.cos(c), -0.2), 0]))
    o.add(tufts('fur', FUR, np.array(points), np.array(normals), np.array(flow), rng, count=4, length=0.052, width=0.0056, bone='spine_03', density=0.8))

    def base(u, v):
        return roll(u * TAU - np.pi, mix(-0.5, 2.6, v))
    o.add(sheet('fur-base', FUR, base, 22, 4, bone='spine_03', crease=180, density=0.6))


# ---------- Cape ----------

def cape(o, material=CLOTH, left=-0.075, right=0.265, top=1.505, bottom=0.60, hem=None, ornament='ice-cape', trim=True):
    place = cape_shape(left, right, top, bottom)
    part = sheet('cape', material, place, 20, 13, bone=cape_skin(o, place), crease=180, ornament=ornament, density=0.8)
    if hem:
        part.clip(hem)
    o.add(part)
    if trim:
        for band in part.trim(0.012, 0.005, FUR, only=lambda q: q[1] < bottom + 0.06):
            band.bone = part.bone
            o.add(band)
    return part


def cape_shape(left, right, top, bottom):
    def place(u, v):
        x = mix(left, right, u)
        wide = 1 + 0.16 * v
        middle = (left + right) / 2
        x = (x - middle) * wide + middle
        y = mix(top, bottom, v) - 0.05 * ramp(u, 0.75, 1.0) * (1 - v) - 0.035 * v * np.cos(u * 9)
        z = -0.150 - 0.055 * ramp(v, 0.0, 0.5) - 0.03 * v
        z = z + 0.075 * ramp(np.abs(x) , 0.17, 0.30) * (1 - 0.4 * v)
        fold = np.sin(u * TAU * 2.6 + 0.7 + 0.8 * np.sin(v * 3)) + 0.45 * np.sin(u * TAU * 5.3 + 2.0)
        z = z - 0.020 * fold * (0.25 + 0.9 * v)
        z = z + 0.035 * ramp(v, 0.10, 0.0)
        return np.stack([x, y, z], -1)
    return place


COLUMNS, ROWS = 3, 4


def cape_bones(body, place):
    """A small net of bones that the page moves like cloth."""
    for c in range(COLUMNS):
        for r in range(ROWS):
            at = place(np.array((c + 0.5) / COLUMNS), np.array(r / ROWS))
            end = place(np.array((c + 0.5) / COLUMNS), np.array((r + 1) / ROWS))
            body.add_bone(f'cape_{c}_{r}', 'spine_03' if r == 0 else f'cape_{c}_{r - 1}', at, end)


def cape_skin(o, place):
    if 'cape_0_0' not in o.body.bones:
        cape_bones(o.body, place)
    grid = np.linspace(0, 1, 41)
    u, v = np.meshgrid(grid, grid)
    from scipy.spatial import cKDTree
    tree = cKDTree(place(u, v).reshape(-1, 3))

    def weights(p):
        _, i = tree.query(p)
        a, b = u.reshape(-1)[i] * COLUMNS - 0.5, v.reshape(-1)[i] * ROWS
        out = {}
        for c in range(COLUMNS):
            wc = np.clip(1 - np.abs(np.clip(a, 0, COLUMNS - 1) - c), 0, 1)
            for r in range(ROWS):
                # Bone r carries the cloth from its own row down to the next.
                wr = np.clip(1 - np.abs(np.clip(b - 0.5, 0, ROWS - 1) - r), 0, 1)
                out[f'cape_{c}_{r}'] = wc * wr
        return out
    return weights


# ---------- Sword and shield. Modelled upright at the origin: y along the blade. ----------

def blade_sheet(name, material, outline, thick, core=None, rows=16, **options):
    """A blade with a diamond section. outline(v) -> (y, back edge x, front edge x)."""
    ring = [(-1, 0), (-0.34, 1), (0.34, 1), (1, 0), (0.34, -1), (-0.34, -1), (-1, 0)]

    def place(u, v):
        k = np.clip((u * 6).round().astype(int), 0, 6)
        y, x0, x1 = outline(v)
        a = np.array([r[0] for r in ring])[k]
        b = np.array([r[1] for r in ring])[k]
        x = mix(x0, x1, a * 0.5 + 0.5)
        return np.stack([x, y, b * thick(v)], -1)

    return sheet(name, material, place, 6, rows, crease=18, **options)


def hilt(o, leather, metal, ornament=None):
    def grip(u, v):
        a = u * TAU
        r = 0.0145 + 0.0025 * np.sin(v * np.pi) + 0.0011 * np.abs(np.sin(v * 24))
        return np.stack([r * 1.15 * np.cos(a), mix(-0.055, 0.055, v), r * np.sin(a)], -1)
    return sheet('grip', leather, grip, 8, 6, flip=True, bone='weapon', crease=180)


def sword(o):
    origin, across, ahead, palm = o.grip('r')
    o.body.add_bone('weapon', 'hand_r', origin, origin + across)

    def outline(v):
        y = mix(0.085, 0.90, v)
        w = np.interp(v, [0, 0.04, 0.12, 0.55, 0.80, 1.0], [0.020, 0.031, 0.026, 0.030, 0.026, 0.0005])
        return y, -w, w

    parts = [
        blade_sheet('blade', STEEL, outline, lambda v: np.interp(v, [0, 0.8, 1], [0.0055, 0.0042, 0.0004]), rows=[0, 0.04, 0.08, 0.12, 0.3, 0.45, 0.55, 0.68, 0.8, 0.9, 1], flip=False, bone='weapon', density=1.3, ornament='ice-blade'),
        hilt(o, LEATHER, EDGE),
    ]
    core = [np.array([x, y, z]) for y, w in ((0.09, 0.008), (0.40, 0.0095), (0.62, 0.007)) for x, z in ((-w, 0), (w, 0), (0, 0.0078), (0, -0.0078))] + [np.array([0, 0.72, 0])]
    parts.append(solid('core', CRYSTAL, core, bone='weapon'))
    parts.append(solid('guard', EDGE, [(x, y, z) for x, y in ((-0.034, 0.055), (0.034, 0.055), (0.026, 0.095), (-0.026, 0.095)) for z in (-0.013, 0.013)] + [(0, 0.115, 0), (0, 0.050, 0.016), (0, 0.050, -0.016)], bone='weapon'))
    rng = np.random.default_rng(4)
    for s in (-1, 1):
        parts.append(crystal('quillon', CRYSTAL, (s * 0.022, 0.070, 0), (s, 0.34, 0), 0.085, 0.011, depth=0.009, side=(0, 0, 1), rng=rng, bone='weapon'))
        parts.append(crystal('quillon', CRYSTAL, (s * 0.018, 0.078, 0), (s * 0.8, 0.9, 0), 0.050, 0.008, depth=0.007, side=(0, 0, 1), rng=rng, bone='weapon'))
    parts.append(crystal('pommel', CRYSTAL, (0, -0.055, 0), (0, -1, 0), 0.050, 0.015, side=(1, 0, 0), rng=rng, bone='weapon'))
    parts.append(solid('ferrule', EDGE, [(0.019 * np.cos(a), y, 0.019 * np.sin(a)) for a in ring_of(8) for y in (-0.063, -0.050)], bone='weapon'))
    o.add([set_in(p, origin, across, ahead) for p in parts])


SHIELD = 0.305


def shield_face(r, bulge=0.075):
    return bulge * (1 - (r / SHIELD) ** 2) ** 0.8


def shield_frame(o):
    origin, across, ahead, palm = o.grip('l')
    if 'shield' not in o.body.bones:
        o.body.add_bone('shield', 'hand_l', origin, origin + ahead)

    def settle(part):
        # Modelled flat: z is the outward side, y is up.
        turn = np.stack([np.cross(across, ahead), across, ahead], axis=1)
        part.verts = origin + part.verts @ turn.T
        return part
    return settle


def disc(name, material, r0, r1, lift, rings, columns=36, a0=0.0, a1=TAU, flip=False, **options):
    def place(u, v):
        a, r = mix(a0, a1, u), mix(r0, r1, v)
        z = lift(r, a) if callable(lift) else shield_face(r) + lift
        return np.stack([r * np.sin(a), r * np.cos(a), z + 0.03], -1)
    return sheet(name, material, place, columns, rings, flip=flip, bone='shield', **options)


def shield_back(leather, wood, metal):
    parts = [disc('shield-back', wood, 0.0005, SHIELD - 0.004, lambda r, a: shield_face(np.minimum(r, SHIELD - 0.001)) - 0.014, 3, columns=24, flip=True, crease=60, density=0.6)]
    parts.append(solid('handle', leather, [(x, y, z) for x in (-0.013, 0.013) for y in (-0.085, 0.085) for z in (-0.012, 0.012)], bone='shield', density=0.7))
    for s in (-1, 1):
        parts.append(solid('handle', metal, [(x, s * 0.085 + y, z) for x in (-0.016, 0.016) for y in (-0.012, 0.012) for z in (-0.014, 0.088)], bone='shield', density=0.5))
    return parts


def shield(o):
    settle = shield_frame(o)
    parts = shield_back(LEATHER, LEATHER, EDGE)
    parts.append(disc('shield-face', STEEL, 0.05, SHIELD, 0.0, 4, ornament='ice-shield', crease=60, density=1.1))
    rim = disc('shield-rim', EDGE, SHIELD - 0.026, SHIELD + 0.006, lambda r, a: shield_face(np.minimum(r, SHIELD - 1e-4)) + 0.007 - 0.02 * ramp(r, SHIELD - 0.004, SHIELD + 0.006), 3, crease=60)
    parts += [rim, rim.rim(0.012)]
    # Six long petals of steel in two layers, with crystal between them.
    for layer, (count, turn, reach, wide, lift) in enumerate(((6, 0.5, 0.235, 0.30, 0.006), (6, 0.0, 0.272, 0.21, 0.013))):
        for k in range(count):
            mid = (k + turn) / count * TAU

            def place(u, v):
                r = mix(0.045, reach, v)
                half = wide * np.interp(v, [0, 0.45, 1], [0.55, 1.0, 0.02]) * 0.17
                x = mix(-half, half, u)
                ridge = 0.007 * (1 - np.abs(2 * u - 1)) * np.sin(np.pi * np.clip(v * 0.9 + 0.1, 0, 1))
                rr = np.hypot(r, x)
                a = mid + np.arctan2(x, r)
                return np.stack([rr * np.sin(a), rr * np.cos(a), 0.03 + shield_face(np.minimum(rr, SHIELD - 0.001)) + lift + ridge], -1)

            leaf = sheet('leaf', STEEL if layer else EDGE, place, 4, 4, bone='shield', crease=25, ornament='ice-leaf')
            parts += [leaf, leaf.rim(0.006)]
    rng = np.random.default_rng(9)
    for k in range(6):
        a = (k + 0.5) / 6 * TAU
        d = np.array([np.sin(a), np.cos(a), 0])
        parts.append(crystal('shield-crystal', CRYSTAL, d * 0.232 + [0, 0, 0.062], d + [0, 0, 0.10], 0.115, 0.015, depth=0.012, side=(0, 0, 1), rng=rng, bone='shield'))
    boss = [(0.052 * np.cos(a), 0.052 * np.sin(a), 0.105) for a in ring_of(6, 0.26, 0.26 + TAU)] + [(0.036 * np.cos(a), 0.036 * np.sin(a), 0.138) for a in ring_of(6, 0.0, TAU)] + [(0.004, 0.0, 0.165)]
    parts.append(solid('boss', CRYSTAL, boss, bone='shield'))
    parts.append(solid('boss-seat', EDGE, [(r * np.cos(a), r * np.sin(a), z) for a in ring_of(12) for r, z in ((0.068, 0.098), (0.058, 0.115))], bone='shield'))
    o.add([settle(p) for p in parts])
