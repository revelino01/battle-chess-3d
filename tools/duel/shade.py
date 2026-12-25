"""Procedural PBR materials, baked by Cycles into one atlas per pawn.

Every material returns the same six things: colour, metalness, roughness,
glow, height (in metres) and nothing else, so all bake passes share the code.
"""
import bpy


class Node:
    """A socket with arithmetic, to keep the materials readable."""

    def __init__(self, tree, socket):
        self.tree, self.socket = tree, socket

    def _math(self, op, *others, clamp=False):
        n = self.tree.nodes.new('ShaderNodeMath')
        n.operation = op
        n.use_clamp = clamp
        for i, v in enumerate((self, *others)):
            plug(self.tree, n.inputs[i], v)
        return Node(self.tree, n.outputs[0])

    def __add__(self, o): return self._math('ADD', o)
    def __radd__(self, o): return self._math('ADD', o)
    def __sub__(self, o): return self._math('SUBTRACT', o)
    def __rsub__(self, o): return (self * -1) + o
    def __mul__(self, o): return self._math('MULTIPLY', o)
    def __rmul__(self, o): return self._math('MULTIPLY', o)
    def __truediv__(self, o): return self._math('DIVIDE', o)
    def __pow__(self, o): return self._math('POWER', o)
    def abs(self): return self._math('ABSOLUTE')
    def sin(self): return self._math('SINE')
    def clamp(self): return self._math('ADD', 0.0, clamp=True)
    def max(self, o): return self._math('MAXIMUM', o)
    def min(self, o): return self._math('MINIMUM', o)

    def ramp(self, a, b):
        n = self.tree.nodes.new('ShaderNodeMapRange')
        n.interpolation_type = 'SMOOTHSTEP'
        plug(self.tree, n.inputs['Value'], self)
        flip = a > b
        n.inputs['From Min'].default_value, n.inputs['From Max'].default_value = (b, a) if flip else (a, b)
        out = Node(self.tree, n.outputs['Result'])
        return 1 - out if flip else out


def plug(tree, target, value):
    if isinstance(value, Node):
        tree.links.new(value.socket, target)
    elif isinstance(value, tuple) and len(value) == 3 and len(getattr(target, 'default_value', (0,))) == 4:
        target.default_value = (*value, 1)
    else:
        target.default_value = value


class Shader:
    def __init__(self, name, ornament=None):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.tree.nodes.clear()
        self.out = self.new('ShaderNodeOutputMaterial')
        geometry = self.new('ShaderNodeNewGeometry')
        self.position = Node(self.tree, geometry.outputs['Position'])
        self.normal = Node(self.tree, geometry.outputs['Normal'])
        self.ornament = ornament
        self._cache = {}

    def new(self, kind):
        return self.tree.nodes.new(kind)

    def xyz(self, vector):
        n = self.new('ShaderNodeSeparateXYZ')
        plug(self.tree, n.inputs[0], vector)
        return [Node(self.tree, s) for s in n.outputs]

    def noise(self, scale, detail=4, rough=0.55, stretch=None, warp=0.0):
        n = self.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        n.inputs['Distortion'].default_value = warp
        plug(self.tree, n.inputs['Vector'], self.stretched(stretch) if stretch else self.position)
        return Node(self.tree, n.outputs[0])

    def stretched(self, by):
        n = self.new('ShaderNodeVectorMath')
        n.operation = 'MULTIPLY'
        plug(self.tree, n.inputs[0], self.position)
        n.inputs[1].default_value = by
        return Node(self.tree, n.outputs[0])

    def voronoi(self, scale, feature='F1', warp=0.0):
        n = self.new('ShaderNodeTexVoronoi')
        n.feature = feature
        n.inputs['Scale'].default_value = scale
        vector = self.position
        if warp:
            noise = self.new('ShaderNodeTexNoise')
            noise.inputs['Scale'].default_value = scale * 1.7
            plug(self.tree, noise.inputs['Vector'], self.position)
            add = self.new('ShaderNodeVectorMath')
            add.operation = 'MULTIPLY_ADD'
            plug(self.tree, add.inputs[0], Node(self.tree, noise.outputs[1]))
            add.inputs[1].default_value = (warp / scale,) * 3
            plug(self.tree, add.inputs[2], self.position)
            vector = Node(self.tree, add.outputs[0])
        plug(self.tree, n.inputs['Vector'], vector)
        return Node(self.tree, n.outputs['Distance'])

    def cells(self, scale):
        n = self.new('ShaderNodeTexVoronoi')
        n.inputs['Scale'].default_value = scale
        plug(self.tree, n.inputs['Vector'], self.position)
        return self.xyz(Node(self.tree, n.outputs['Color']))[0]

    def uv(self, name):
        n = self.new('ShaderNodeUVMap')
        n.uv_map = name
        return Node(self.tree, n.outputs[0])

    @property
    def param(self):
        return self.xyz(self.uv('param'))

    @property
    def ao(self):
        """1 in the open, 0 deep in a gap."""
        if 'ao' not in self._cache:
            n = self.new('ShaderNodeAmbientOcclusion')
            n.samples = 12
            n.inputs['Distance'].default_value = 0.045
            self._cache['ao'] = Node(self.tree, n.outputs['AO'])
        return self._cache['ao']

    @property
    def edge(self):
        """1 along sharp edges, where paint and polish wear off first."""
        if 'edge' not in self._cache:
            bevel = self.new('ShaderNodeBevel')
            bevel.samples = 8
            bevel.inputs['Radius'].default_value = 0.0035
            dot = self.new('ShaderNodeVectorMath')
            dot.operation = 'DOT_PRODUCT'
            plug(self.tree, dot.inputs[0], Node(self.tree, bevel.outputs[0]))
            plug(self.tree, dot.inputs[1], self.normal)
            self._cache['edge'] = Node(self.tree, dot.outputs['Value']).ramp(0.985, 0.86) * self.ao.ramp(0.25, 0.7)
        return self._cache['edge']

    def drawn(self):
        """The ornament picture: height around 0, inlay, glow."""
        if not self.ornament:
            return 0.0, 0.0, 0.0
        if 'drawn' not in self._cache:
            n = self.new('ShaderNodeTexImage')
            n.image = bpy.data.images.load(self.ornament, check_existing=True)
            n.image.colorspace_settings.name = 'Non-Color'
            n.extension = 'EXTEND'
            plug(self.tree, n.inputs[0], self.uv('param'))
            r, g, b = self.xyz(Node(self.tree, n.outputs[0]))
            self._cache['drawn'] = (r - 0.502, g, b)
        return self._cache['drawn']

    def mix(self, a, b, k):
        n = self.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        n.clamp_factor = True
        plug(self.tree, n.inputs['Factor'], k)
        colours = [i for i in n.inputs if i.type == 'RGBA']
        plug(self.tree, colours[0], a)
        plug(self.tree, colours[1], b)
        return Node(self.tree, next(o for o in n.outputs if o.type == 'RGBA'))

    def tint(self, colour, k):
        n = self.new('ShaderNodeVectorMath')
        n.operation = 'SCALE'
        if isinstance(colour, tuple):
            n.inputs[0].default_value = colour
        else:
            plug(self.tree, n.inputs[0], colour)
        plug(self.tree, n.inputs['Scale'], k)
        return Node(self.tree, n.outputs[0])

    # ---------- Bake passes ----------

    def finish(self, colour, metal, rough, glow=(0, 0, 0), height=0.0, soften=0.0025):
        tree = self.tree

        def flat(value):
            n = self.new('ShaderNodeEmission')
            plug(tree, n.inputs[0], value)
            return n.outputs[0]
        packed = self.new('ShaderNodeCombineColor')
        wide = self.new('ShaderNodeAmbientOcclusion')
        wide.samples = 12
        wide.inputs['Distance'].default_value = 0.12
        for socket, value in zip(packed.inputs, (Node(tree, wide.outputs['AO']), rough, metal)):
            plug(tree, socket, value)
        bump = self.new('ShaderNodeBump')
        bump.inputs['Distance'].default_value = 1.0
        plug(tree, bump.inputs['Height'], height)
        bevel = self.new('ShaderNodeBevel')
        bevel.samples = 8
        bevel.inputs['Radius'].default_value = soften
        tree.links.new(bevel.outputs[0], bump.inputs['Normal'])
        lit = self.new('ShaderNodeBsdfDiffuse')
        tree.links.new(bump.outputs[0], lit.inputs['Normal'])
        self.passes = {
            'color': flat(colour), 'orm': flat(Node(tree, packed.outputs[0])),
            'glow': flat(glow), 'normal': lit.outputs[0],
        }
        return self

    def use(self, name, image):
        self.tree.links.new(self.passes[name], self.out.inputs[0])
        target = self.tree.nodes.get('bake') or self.new('ShaderNodeTexImage')
        target.name = 'bake'
        target.image = image
        for n in self.tree.nodes:
            n.select = False
        target.select = True
        self.tree.nodes.active = target


# ---------- Shared materials ----------

def leather(s, colour, worn, rivets=None):
    h, inlay, _ = s.drawn()
    grain = s.voronoi(260, 'DISTANCE_TO_EDGE', 0.4).ramp(0.0, 0.16)
    age = s.noise(14, 5)
    crease = s.noise(38, 3, stretch=(1, 2.6, 1)).ramp(0.35, 0.65)
    c = s.mix(s.tint(colour, age * 0.9 + 0.5), worn, (s.edge * 0.8 + age.ramp(0.56, 0.75) * 0.35).clamp())
    c = s.tint(c, s.ao.ramp(0.0, 0.7) * 0.7 + 0.3)
    return s.finish(c, 0.0, 0.66 - age.ramp(0.45, 0.7) * 0.2, height=grain * 0.0004 + crease * 0.0010 + h * 0.003)


def cloth(s, deep, light, dye, dust, dye_metal=0.0, burnt=None):
    h, inlay, _ = s.drawn()
    x, y, z = s.xyz(s.position)
    weave = ((x + z) * 1500).sin() * ((y + z * 0.4) * 1500).sin()
    soft = s.noise(9, 4)
    fold = s.noise(16, 3, stretch=(1.0, 0.35, 1.0), warp=0.6)
    c = s.mix(deep, light, (soft * 0.55 + fold.ramp(0.4, 0.75) * 0.5 + weave * 0.10).clamp())
    c = s.mix(c, dust, (s.noise(22, 6).ramp(0.52, 0.8) * 0.30 + s.edge * 0.12).clamp())
    if burnt:
        v = s.param[1]
        char = (v + s.noise(18, 5) * 0.5 - 0.25).ramp(0.52, 0.86)
        c = s.mix(c, burnt, char)
    c = s.mix(c, dye, inlay)
    c = s.tint(c, s.ao.ramp(0.0, 0.8) * 0.75 + 0.25)
    metal = inlay * dye_metal if dye_metal and s.ornament else 0.0
    rough = 0.90 - inlay * (0.45 if dye_metal else 0.05) if s.ornament else 0.90
    return s.finish(c, metal, rough, height=weave * 0.00022 + fold * 0.006 + h * 0.0025, soften=0.001)


def skin(s, tone, flush, hair, cold, soot=None):
    h, dark, lips = s.drawn()
    x, y, z = s.xyz(s.position)
    mottled = s.noise(90, 5)
    pores = s.voronoi(900, 'F1')
    c = s.mix(tone, flush, (s.noise(24, 3).ramp(0.45, 0.75) * 0.35 + mottled * 0.15).clamp())
    # Warmer nose and cheeks, cooler jaw.
    c = s.mix(c, flush, z.ramp(0.150, 0.180) * 0.45)
    c = s.mix(c, cold, y.ramp(1.70, 1.64) * 0.30)
    if soot:
        around = ((y - 1.752).abs() * 1.0).ramp(0.036, 0.008)
        c = s.mix(c, soot, (around * (0.45 + s.noise(60, 4).ramp(0.35, 0.65) * 0.5)).clamp())
        c = s.mix(c, soot, s.noise(38, 6).ramp(0.55, 0.72) * 0.5)
    c = s.mix(c, flush, lips * 0.7)
    c = s.mix(c, hair, (dark * 0.92).clamp())
    c = s.tint(c, s.ao.ramp(0.0, 0.75) * 0.6 + 0.4)
    return s.finish(c, 0.0, 0.52 - z.ramp(0.150, 0.180) * 0.10 - lips * 0.12 + mottled * 0.08, height=pores * -0.00022 + mottled * 0.0004 + h * 0.0012, soften=0.0005)


def eye(s, iris, rim, shine):
    fibre, ring, pupil = s.drawn()
    white = s.mix((0.62, 0.58, 0.55), (0.45, 0.22, 0.18), s.noise(160, 4).ramp(0.58, 0.78) * 0.4)
    colour = s.mix(rim, iris, (fibre * 2.2 + 0.75).clamp())
    c = s.mix(white, colour, ring)
    c = s.mix(c, (0.004, 0.004, 0.004), pupil)
    c = s.tint(c, s.ao.ramp(0.05, 0.8) * 0.7 + 0.3)
    return s.finish(c, 0.0, 0.08, glow=s.tint(iris, ring * (1 - pupil) * shine), soften=0.0003)


# ---------- Ice ----------

def steel(s, base=(0.40, 0.49, 0.60), dark=(0.10, 0.155, 0.24), frost=1.0, inlay_colour=(0.035, 0.105, 0.26)):
    h, inlay, _ = s.drawn()
    x, y, up = s.xyz(s.normal)
    scratches = s.noise(70, 3, stretch=(1, 9, 1)).ramp(0.60, 0.70)
    broad = s.noise(11, 4)
    dents = s.noise(34, 2)
    c = s.mix(dark, base, (s.ao.ramp(0.15, 0.85) * 0.75 + broad * 0.45).clamp())
    c = s.mix(c, (0.86, 0.91, 0.96), (s.edge * 0.75).clamp())
    c = s.mix(c, inlay_colour, inlay * 0.95)
    # Frost gathers in corners and on whatever faces the sky.
    bloom = s.noise(46, 8, 0.72)
    rime = (s.ao.ramp(0.80, 0.25) * 0.55 + up.ramp(0.45, 1.0) * 0.26 + bloom - 0.62).ramp(0.12, 0.34) * frost
    c = s.mix(c, (0.80, 0.90, 0.98), rime * 0.85)
    rough = 0.32 + broad * 0.20 + scratches * 0.10 + inlay * 0.12 + rime * 0.42
    return s.finish(c, (1 - rime * 0.85).clamp(), rough, glow=s.tint((0.02, 0.10, 0.26), inlay * 0.9),
                    height=h * 0.0045 + dents * 0.0011 + rime * bloom * 0.0022 - scratches * 0.00012)


def crystal(s):
    along = s.param[1]
    facets = s.voronoi(55, 'F1', 0.5)
    veins = s.voronoi(48, 'DISTANCE_TO_EDGE', 1.2).ramp(0.05, 0.0)
    cloud = s.noise(40, 5)
    c = s.mix((0.02, 0.12, 0.34), (0.26, 0.60, 0.88), (along * 0.55 + cloud * 0.6 + s.edge * 0.6 - 0.1).clamp())
    c = s.mix(c, (0.80, 0.93, 1.0), (veins * 0.45 + s.edge * 0.45).clamp())
    glow = s.mix((0.015, 0.10, 0.36), (0.22, 0.66, 1.0), (cloud.ramp(0.35, 0.75) * 0.5 + veins * 0.5 + s.edge * 0.5).clamp())
    return s.finish(c, 0.0, 0.10 + cloud * 0.14, glow=s.tint(glow, 0.45 + (1 - along) * 0.75), height=facets * 0.0045 + veins * 0.0012, soften=0.0012)


def frostglass(s):
    """Thin ice: clear and blue near the waist, white with frost towards the floor."""
    h, drawn, _ = s.drawn()
    down = s.param[1]
    cloud = s.noise(7, 5, warp=0.6)
    streak = s.noise(26, 4, stretch=(1.0, 0.12, 1.0))
    sparkle = s.voronoi(240, 'F1').ramp(0.16, 0.02)
    frost = (down * 0.55 + cloud * 0.70 + drawn * 0.75 - 0.42).ramp(0.0, 0.85)
    c = s.mix((0.045, 0.135, 0.285), (0.250, 0.455, 0.660), (streak * 0.9 + down * 0.25 - 0.15).clamp())
    c = s.mix(c, (0.760, 0.875, 0.960), (frost * 0.86).clamp())
    c = s.tint(c, s.ao.ramp(0.0, 0.8) * 0.60 + 0.40)
    glow = s.tint((0.050, 0.170, 0.330), 0.10 + drawn * 0.45 + frost * 0.12)
    return s.finish(c, 0.0, 0.16 + frost * 0.42 - sparkle * 0.10, glow=glow, height=streak * 0.0024 + frost * cloud * 0.0014 + sparkle * 0.0006 + h * 0.0016, soften=0.001)


def mail(s):
    x, y, _ = s.xyz(s.uv('metric'))
    def rings(dx, dy):
        n = 118.0
        a = (x * n + dx)._math('FRACT') - 0.5
        b = (y * n * 1.15 + dy)._math('FRACT') - 0.5
        r = (a * a + b * b) ** 0.5
        return (r - 0.36).abs().ramp(0.17, 0.0) * (0.75 + a * 0.5)
    wire = rings(0.0, 0.0).max(rings(0.5, 0.5))
    age = s.noise(20, 5)
    c = s.mix((0.022, 0.028, 0.040), (0.44, 0.49, 0.56), wire * (0.55 + age * 0.55))
    return s.finish(s.tint(c, s.ao.ramp(0.0, 0.8) * 0.8 + 0.2), wire.ramp(0.1, 0.5), 0.52 - wire * 0.16, height=wire * 0.0021, soften=0.0008)


def fur(s):
    v = s.param[1]
    streak = s.noise(420, 3)
    c = s.mix((0.10, 0.13, 0.18), (0.66, 0.74, 0.84), (v * 0.80 + streak * 0.6 - 0.14).clamp())
    return s.finish(s.tint(c, s.ao.ramp(0.0, 0.75) * 0.65 + 0.35), 0.0, 0.92, height=streak * 0.0008, soften=0.0005)


# ---------- Volcano ----------

HOT, WARM, DEEP = (1.0, 0.44, 0.08), (1.0, 0.16, 0.012), (0.30, 0.018, 0.002)


def heat(s, k):
    return s.mix(s.mix((0, 0, 0), DEEP, k.ramp(0.0, 0.35)), s.mix(WARM, HOT, k.ramp(0.62, 1.0)), k.ramp(0.28, 0.70))


def iron(s, base=(0.115, 0.108, 0.105), bright=(0.50, 0.47, 0.44)):
    h, inlay, glow = s.drawn()
    hammer = s.voronoi(62, 'F1', 0.3)
    broad = s.noise(13, 5)
    ash = s.noise(42, 7, 0.7)
    rust = s.noise(26, 6).ramp(0.55, 0.75) * s.ao.ramp(0.95, 0.5)
    c = s.tint(base, broad * 1.1 + 0.55)
    c = s.mix(c, bright, (s.edge * 0.85 + ash.ramp(0.66, 0.8) * 0.10).clamp())
    c = s.mix(c, (0.105, 0.034, 0.012), rust * 0.65)
    c = s.tint(c, s.ao.ramp(0.0, 0.8) * 0.7 + 0.3)
    hot = (glow + (glow * 0)) if s.ornament else 0.0
    light = heat(s, (glow * 1.15 + s.noise(70, 3) * glow * 0.5 - 0.05).clamp()) if s.ornament else (0, 0, 0)
    del hot
    return s.finish(c, 1 - rust * 0.7, 0.36 + hammer * 0.35 + rust * 0.3 + broad * 0.12 - s.edge * 0.10, glow=light,
                    height=hammer * 0.0045 + ash * 0.0010 + h * 0.0055)


def rock(s, base=(0.030, 0.028, 0.029), pale=(0.135, 0.125, 0.120), rough=0.80, ember=True, seams=1.0):
    grain = s.noise(34, 9, 0.68)
    chips = s.voronoi(44, 'F1', 0.9)
    fine = s.voronoi(120, 'DISTANCE_TO_EDGE', 0.8).ramp(0.05, 0.0)
    layers = s.noise(16, 4, stretch=(0.6, 3.6, 0.6), warp=0.5)
    c = s.mix(base, pale, (grain.ramp(0.35, 0.80) * 0.55 + layers.ramp(0.5, 0.7) * 0.25).clamp())
    c = s.mix(c, (0.30, 0.275, 0.26), s.edge * 0.62)
    c = s.mix(c, (0.006, 0.005, 0.005), fine * 0.7)
    c = s.tint(c, s.ao.ramp(0.0, 0.8) * 0.65 + 0.35)
    # Heat creeps up from the gaps, and a few hairlines still glow.
    creep = (s.ao.ramp(0.46, 0.08) * (0.35 + grain * 0.9)).clamp()
    if seams != 1.0:
        creep = creep * seams
    line = s.voronoi(30, 'DISTANCE_TO_EDGE', 1.1).ramp(0.030, 0.0) * s.noise(9, 3).ramp(0.56, 0.68)
    light = heat(s, (creep * 0.55 + line * 0.80).clamp()) if ember else (0, 0, 0)
    return s.finish(c, 0.0, (rough - s.edge * 0.22 + grain * 0.14).max(0.22), glow=light, height=grain * 0.0050 + chips * 0.0050 + layers * 0.0024 - fine * 0.0010 - line * 0.0016)


def obsidian(s):
    return rock(s, (0.012, 0.012, 0.015), (0.050, 0.048, 0.055), 0.30)


def basalt(s):
    """Dark, close-grained stone for columns: cooler and heavier than loose rock."""
    return rock(s, (0.013, 0.013, 0.016), (0.058, 0.056, 0.060), 0.56, seams=0.35)


def lava(s):
    crust = s.voronoi(36, 'DISTANCE_TO_EDGE', 1.3)
    flow = s.noise(24, 5, warp=1.2)
    # Open spots cool to a dark crust; deep in the gaps it stays bright.
    k = (s.ao.ramp(1.0, 0.35) * 0.55 + crust.ramp(0.16, 0.0) * 0.55 + flow * 0.55 - 0.12).clamp()
    c = s.mix((0.020, 0.014, 0.012), (0.22, 0.04, 0.01), k)
    return s.finish(c, 0.0, 0.85, glow=heat(s, k), height=crust.ramp(0.0, 0.25) * 0.004 + flow * 0.002)


def embercloth(s):
    """Charred cloth: black above, and still burning where it touches the floor."""
    h, drawn, hot = s.drawn()
    down = s.param[1]
    soft = s.noise(9, 4)
    fold = s.noise(16, 3, stretch=(1.0, 0.35, 1.0), warp=0.6)
    lick = s.noise(15, 5, stretch=(1.0, 0.45, 1.0), warp=0.9)
    thread = s.voronoi(34, 'DISTANCE_TO_EDGE', 1.0).ramp(0.050, 0.0)
    burn = (down + lick * 0.42 - 1.02).ramp(0.0, 0.34)
    line = thread * (down + lick * 0.30 - 0.80).ramp(0.0, 0.35)
    k = (burn * 0.62 + line * 0.55 + hot * 0.80).clamp()
    c = s.mix((0.0075, 0.0065, 0.0080), (0.034, 0.028, 0.030), (soft * 0.6 + fold.ramp(0.4, 0.75) * 0.5).clamp())
    c = s.mix(c, (0.170, 0.030, 0.010), (down.ramp(0.45, 1.0) * 0.45 + drawn * 0.6).clamp())
    c = s.tint(c, s.ao.ramp(0.0, 0.8) * 0.70 + 0.30)
    return s.finish(c, 0.0, 0.86, glow=heat(s, k), height=fold * 0.005 - thread * down * 0.0010 + h * 0.002, soften=0.001)


def wood(s):
    grain = s.noise(26, 6, stretch=(6, 0.7, 6))
    x, y, z = s.xyz(s.uv('metric'))
    c = s.mix((0.030, 0.018, 0.012), (0.115, 0.070, 0.042), grain)
    return s.finish(s.tint(c, s.ao.ramp(0.0, 0.8) * 0.7 + 0.3), 0.0, 0.78, height=grain * 0.0028)


MATERIALS = {
    'ice': {
        'steel': steel,
        'frostiron': lambda s: steel(s, (0.24, 0.34, 0.47), (0.055, 0.09, 0.16), 0.55),
        'crystal': crystal, 'frostglass': frostglass, 'mail': mail, 'fur': fur,
        'cloth': lambda s: cloth(s, (0.009, 0.016, 0.038), (0.030, 0.052, 0.110), (0.62, 0.70, 0.80), (0.16, 0.24, 0.40), 0.8),
        'leather': lambda s: leather(s, (0.050, 0.047, 0.056), (0.19, 0.18, 0.19)),
        'skin': lambda s: skin(s, (0.50, 0.365, 0.31), (0.52, 0.27, 0.235), (0.075, 0.050, 0.035), (0.40, 0.33, 0.34)),
        'eye': lambda s: eye(s, (0.16, 0.42, 0.72), (0.02, 0.07, 0.16), 0.35),
    },
    'volcano': {
        'iron': iron, 'rock': rock, 'basalt': basalt, 'obsidian': obsidian, 'lava': lava, 'wood': wood, 'embercloth': embercloth,
        'cloth': lambda s: cloth(s, (0.050, 0.0045, 0.0035), (0.185, 0.014, 0.009), (0.42, 0.20, 0.075), (0.105, 0.060, 0.048), 0.7,
                                 burnt=(0.012, 0.008, 0.007) if s.ornament and ('cape' in s.ornament or 'tabard' in s.ornament) else None),
        'slate': lambda s: rock(s, (0.014, 0.014, 0.017), (0.075, 0.072, 0.076), 0.62, ember=False),
        'charcloth': lambda s: cloth(s, (0.0070, 0.0066, 0.0080), (0.027, 0.025, 0.028), (0.34, 0.085, 0.022), (0.070, 0.066, 0.068), 0.0),
        'darkcloth': lambda s: cloth(s, (0.014, 0.010, 0.010), (0.050, 0.034, 0.030), (0.24, 0.10, 0.04), (0.085, 0.065, 0.055), 0.0),
        'leather': lambda s: leather(s, (0.060, 0.034, 0.022), (0.21, 0.125, 0.075)),
        'skin': lambda s: skin(s, (0.34, 0.19, 0.125), (0.40, 0.14, 0.09), (0.014, 0.010, 0.009), (0.22, 0.145, 0.115), soot=(0.022, 0.016, 0.014)),
        'eye': lambda s: eye(s, (0.95, 0.34, 0.05), (0.30, 0.05, 0.005), 1.1),
    },
}
