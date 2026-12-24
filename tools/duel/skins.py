"""Materials for the animals and the towers, in the same style as shade.py."""
from shade import MATERIALS, heat


def plates(s, scale, warp=0.25, stretch=None):
    """Scales: a domed cell with a groove round it, and a tone for each one."""
    groove = s.voronoi(scale, 'DISTANCE_TO_EDGE', warp).ramp(0.0, 0.17)
    dome = 1 - s.voronoi(scale, 'F1', warp)
    return groove, dome


def bands(s, count):
    """Broad belly plates that cross the body; the second map coordinate runs along it."""
    k = (s.param[1] * count)._math('FRACT')
    return k.ramp(0.0, 0.10) * k.ramp(1.0, 0.72)


def hide_ice(s):
    back, along = s.param[0], s.param[1]
    belly = back.ramp(0.22, 0.10)
    big, dome = plates(s, 24)
    small, bead = plates(s, 52)
    mask = s.noise(7, 3).ramp(0.42, 0.58)
    groove = s.mix(big, small, mask)
    tone = s.cells(24)
    broad = s.noise(5, 4)
    band = bands(s, 13.0)
    top = s.mix((0.070, 0.115, 0.205), (0.20, 0.29, 0.42), (broad * 0.75 + tone * 0.35).clamp())
    side = s.mix((0.25, 0.35, 0.47), (0.52, 0.62, 0.72), (broad * 0.5 + tone * 0.4 + 0.1).clamp())
    c = s.mix(side, top, (back + broad * 0.35 - 0.17).ramp(0.50, 0.82))
    c = s.mix(c, s.mix((0.34, 0.40, 0.48), (0.72, 0.78, 0.84), broad), belly)
    rime = (s.noise(30, 8, 0.72) + back * 0.30 - 0.34).ramp(0.36, 0.52)
    c = s.mix(c, (0.80, 0.89, 0.97), rime * 0.50 * (1 - belly))
    c = s.mix(c, (0.025, 0.045, 0.085), (1 - s.xyz(groove)[0]) * 0.62 * (1 - belly))
    c = s.tint(c, (s.ao.ramp(0.0, 0.8) * 0.55 + 0.45) * (1 - (1 - band) * belly * 0.55))
    g = s.xyz(groove)[0]
    height = g * 0.0052 + dome * 0.0030
    return s.finish(c, 0.0, 0.40 + rime * 0.35 - tone * 0.10, glow=s.tint((0.02, 0.10, 0.24), (1 - g) * (1 - belly) * back.ramp(0.62, 0.95) * 0.35),
                    height=height * (1 - belly) + band * belly * 0.010 + rime * 0.0010, soften=0.002)


def hide_volcano(s):
    back, along = s.param[0], s.param[1]
    belly = back.ramp(0.24, 0.12)
    big, dome = plates(s, 15, 0.5)
    small, _ = plates(s, 40, 0.3)
    tone = s.cells(15)
    broad = s.noise(6, 5)
    grain = s.noise(48, 7, 0.68)
    band = bands(s, 9.0)
    c = s.mix((0.022, 0.019, 0.019), (0.095, 0.080, 0.074), (broad * 0.55 + tone * 0.35 + grain * 0.25 - 0.1).clamp())
    c = s.mix(c, (0.20, 0.060, 0.030), (1 - back).ramp(0.35, 0.80) * 0.40)
    c = s.mix(c, s.mix((0.10, 0.050, 0.035), (0.24, 0.13, 0.085), broad), belly * 0.85)
    c = s.mix(c, (0.26, 0.235, 0.22), (s.edge * 0.5 + s.noise(26, 8, 0.7).ramp(0.60, 0.74) * back * 0.40).clamp())
    c = s.mix(c, (0.006, 0.005, 0.005), (1 - big) * 0.75 * (1 - belly))
    c = s.tint(c, (s.ao.ramp(0.0, 0.8) * 0.55 + 0.45) * (1 - (1 - band) * belly * 0.6))
    # Heat shows in the deep seams of the back, and only in some places.
    seam = s.voronoi(15, 'DISTANCE_TO_EDGE', 0.5).ramp(0.075, 0.0) * s.noise(2.4, 3).ramp(0.55, 0.70) * back.ramp(0.45, 0.75)
    return s.finish(c, 0.0, 0.62 - tone * 0.16 + grain * 0.12, glow=heat(s, (seam * 0.80).clamp()),
                    height=(big * 0.0095 + dome * 0.0040 + small * 0.0012) * (1 - belly) + band * belly * 0.013 + grain * 0.0012, soften=0.002)


def membrane(s, deep, thin, vein, glow, power, edge):
    """Wing skin: u crosses from bone to bone and v runs out to the edge."""
    u, v = s.param[0], s.param[1]
    n = s.noise(5, 5)
    lines = s.voronoi(7.5, 'DISTANCE_TO_EDGE', 1.5).ramp(0.050, 0.0)
    fine = s.voronoi(19, 'DISTANCE_TO_EDGE', 1.2).ramp(0.060, 0.0)
    middle = (u - 0.5).abs().ramp(0.5, 0.12)
    c = s.mix(deep, thin, (middle * 0.55 + n * 0.6 - 0.2 + v * 0.15).clamp())
    c = s.mix(c, vein, (lines * 0.62 + fine * 0.25).clamp())
    c = s.mix(c, edge, (v + n * 0.30).ramp(0.93, 1.12) * 0.8)
    wrinkle = s.noise(16, 4, stretch=(1, 1, 0.35), warp=0.8)
    return s.finish(c, 0.0, 0.62 + n * 0.12, glow=s.tint(glow, (middle * 0.55 + lines * 0.55 + n * 0.3 - 0.25).clamp() * power),
                    height=lines * 0.0040 + fine * 0.0014 + wrinkle * 0.0060, soften=0.0008)


def horn(s, dark, light):
    along = s.param[1]
    ring = (along * 46 + s.noise(20, 3) * 2.4).sin() * 0.5 + 0.5
    fibre = s.noise(60, 4, stretch=(1, 0.25, 1))
    c = s.mix(dark, light, (along * 0.9 + fibre * 0.4 - 0.25).clamp())
    c = s.tint(c, (0.72 + ring * 0.28) * (s.ao.ramp(0.0, 0.8) * 0.6 + 0.4))
    return s.finish(c, 0.0, 0.42 + fibre * 0.2, height=ring * 0.0022 + fibre * 0.0010)


def tooth(s, tone):
    return s.finish(s.tint(tone, s.param[1] * 0.6 + 0.4), 0.0, 0.30, height=0.0)


def mouth(s, colour, glow):
    n = s.noise(40, 4)
    return s.finish(s.tint(colour, n * 0.6 + 0.6), 0.0, 0.35, glow=glow, height=n * 0.002)


def orb(s, iris, rim, shine):
    """An animal's eye with an upright slit; the first map runs over its front."""
    u, v = s.param[0], s.param[1]
    x, y = u - 0.5, v - 0.5
    r = (x * x + y * y) ** 0.5
    slit = ((x * x * 14 + y * y * 0.8) ** 0.5).ramp(0.17, 0.13)
    c = s.mix(iris, rim, r.ramp(0.16, 0.42))
    c = s.mix(c, (0.003, 0.003, 0.003), slit)
    return s.finish(c, 0.0, 0.06, glow=s.tint(iris, (1 - slit) * r.ramp(0.46, 0.20) * shine), soften=0.0003)


def masonry(s):
    """Dressed pale stone, chiselled, with frost on its ledges."""
    x, y, up = s.xyz(s.normal)
    grain = s.noise(26, 9, 0.66)
    broad = s.noise(4.5, 4)
    tone = s.noise(1.9, 2)
    chisel = s.noise(60, 2, stretch=(1, 1, 0.22))
    crack = s.voronoi(5.2, 'DISTANCE_TO_EDGE', 1.6).ramp(0.018, 0.0) * s.noise(3.0, 2).ramp(0.50, 0.62)
    c = s.mix((0.155, 0.195, 0.255), (0.40, 0.46, 0.54), (broad * 0.55 + grain * 0.40 + tone * 0.4 - 0.22).clamp())
    c = s.mix(c, (0.66, 0.74, 0.82), s.edge * 0.55)
    c = s.mix(c, (0.045, 0.075, 0.125), crack * 0.8)
    rime = (up.ramp(0.35, 0.95) * 0.40 + s.ao.ramp(0.75, 0.25) * 0.35 + s.noise(22, 8, 0.72) - 0.56).ramp(0.10, 0.30)
    c = s.mix(c, (0.80, 0.89, 0.97), rime * 0.82)
    c = s.tint(c, s.ao.ramp(0.0, 0.8) * 0.65 + 0.35)
    return s.finish(c, 0.0, 0.72 + rime * 0.12 - s.edge * 0.15, glow=s.tint((0.03, 0.16, 0.42), crack * 0.7),
                    height=grain * 0.0060 + chisel * 0.0030 + rime * 0.0030 - crack * 0.006, soften=0.006)


def column(s):
    """Basalt columns: flat faces, cross cracks and heat in the joints."""
    x, y, up = s.xyz(s.normal)
    grain = s.noise(30, 9, 0.68)
    broad = s.noise(4, 4)
    joint = s.noise(9, 3, stretch=(0.25, 0.25, 2.6)).ramp(0.60, 0.68)
    c = s.mix((0.026, 0.024, 0.026), (0.125, 0.112, 0.108), (broad * 0.7 + grain * 0.45 - 0.22).clamp())
    c = s.mix(c, (0.30, 0.27, 0.25), s.edge * 0.55)
    ash = (up.ramp(0.5, 1.0) * 0.45 + s.noise(20, 8, 0.7) - 0.50).ramp(0.20, 0.36)
    c = s.mix(c, (0.21, 0.195, 0.19), ash * 0.65)
    c = s.tint(c, (s.ao.ramp(0.0, 0.8) * 0.65 + 0.35) * (1 - joint * 0.35))
    line = s.voronoi(4.6, 'DISTANCE_TO_EDGE', 1.3).ramp(0.016, 0.0) * s.noise(1.9, 3).ramp(0.58, 0.68) * (1 - ash)
    creep = s.ao.ramp(0.42, 0.06) * (0.25 + grain * 0.7)
    return s.finish(c, 0.0, 0.80 - s.edge * 0.2 + grain * 0.12, glow=heat(s, (line * 0.95 + creep * 0.34).clamp()),
                    height=grain * 0.0075 + broad * 0.006 - joint * 0.004 - line * 0.006, soften=0.006)


def coat(s, dark, light, sheen, dapple=0.0):
    """A horse's short coat."""
    broad = s.noise(4, 4)
    hair = s.noise(260, 3, stretch=(1, 1, 0.3))
    spots = s.voronoi(15, 'F1', 0.6).ramp(0.55, 0.20) * dapple
    c = s.mix(dark, light, (broad * 0.6 + hair * 0.25 + spots * 0.5 + s.param[0] * 0.25 - 0.22).clamp())
    c = s.tint(c, s.ao.ramp(0.0, 0.75) * 0.6 + 0.4)
    return s.finish(c, 0.0, sheen + hair * 0.15, height=hair * 0.0007 + broad * 0.001, soften=0.001)


def hair(s, dark, light, glow=None):
    v = s.param[1]
    streak = s.noise(330, 3, stretch=(1, 0.25, 1))
    c = s.mix(dark, light, (v * 0.55 + streak * 0.75 - 0.25).clamp())
    shine = heat(s, (v.ramp(0.55, 1.05) * (0.35 + streak * 0.8)).clamp()) if glow else (0, 0, 0)
    return s.finish(s.tint(c, s.ao.ramp(0.0, 0.75) * 0.6 + 0.4), 0.0, 0.72, glow=shine, height=streak * 0.0016, soften=0.0005)


ALL = {
    'ice': {
        **MATERIALS['ice'],
        'hide': hide_ice, 'masonry': masonry,
        'membrane': lambda s: membrane(s, (0.030, 0.060, 0.135), (0.115, 0.205, 0.36), (0.33, 0.46, 0.60), (0.03, 0.14, 0.36), 0.22, (0.55, 0.68, 0.80)),
        'horn': lambda s: horn(s, (0.12, 0.16, 0.22), (0.70, 0.78, 0.86)),
        'tooth': lambda s: tooth(s, (0.78, 0.82, 0.84)),
        'mouth': lambda s: mouth(s, (0.10, 0.06, 0.11), (0.02, 0.07, 0.16)),
        'orb': lambda s: orb(s, (0.22, 0.70, 1.0), (0.03, 0.12, 0.30), 1.3),
        'hoof': lambda s: horn(s, (0.10, 0.11, 0.13), (0.22, 0.24, 0.28)),
        'coat': lambda s: coat(s, (0.30, 0.33, 0.37), (0.66, 0.69, 0.72), 0.55, 0.8),
        'hair': lambda s: hair(s, (0.32, 0.38, 0.46), (0.84, 0.89, 0.94)),
        'muzzle': lambda s: mouth(s, (0.10, 0.095, 0.105), (0, 0, 0)),
    },
    'volcano': {
        **MATERIALS['volcano'],
        'hide': hide_volcano, 'column': column,
        'membrane': lambda s: membrane(s, (0.045, 0.012, 0.010), (0.200, 0.040, 0.022), (0.020, 0.009, 0.008), (0.85, 0.12, 0.012), 0.10, (0.018, 0.012, 0.011)),
        'horn': lambda s: horn(s, (0.028, 0.025, 0.025), (0.115, 0.100, 0.092)),
        'tooth': lambda s: tooth(s, (0.58, 0.50, 0.40)),
        'mouth': lambda s: mouth(s, (0.20, 0.03, 0.015), (0.85, 0.13, 0.012)),
        'orb': lambda s: orb(s, (1.0, 0.42, 0.05), (0.35, 0.05, 0.005), 2.0),
        'hoof': lambda s: horn(s, (0.020, 0.018, 0.018), (0.060, 0.052, 0.050)),
        'coat': lambda s: coat(s, (0.012, 0.009, 0.009), (0.060, 0.038, 0.030), 0.42),
        'hair': lambda s: hair(s, (0.012, 0.008, 0.008), (0.070, 0.026, 0.018), True),
        'muzzle': lambda s: mouth(s, (0.030, 0.022, 0.020), (0, 0, 0)),
    },
}
