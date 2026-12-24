"""A small modelling kit: plates that follow the body, trims, crystals and rock.

A Part keeps vertices with two sets of coordinates: `uv` in metres (for the
texture atlas) and `param` in 0..1 across the part (for drawn ornaments).
"""
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import ConvexHull

UP = np.array([0.0, 1.0, 0.0])


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def ramp(x, a, b):
    k = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)


class Part:
    def __init__(self, name, material, verts, faces, uv, param=None, *, skin='rigid', bone=None,
                 crease=40, ornament=None, density=1.0, mirror=False, unwrap=False):
        self.name, self.material = name, material
        self.verts = np.asarray(verts, float)
        self.faces = [tuple(int(i) for i in f) for f in faces]
        self.uv = np.asarray(uv, float)
        self.param = self.uv.copy() if param is None else np.asarray(param, float)
        self.skin, self.bone = skin, bone  # bone: a name, or a function verts -> weights
        self.crease = crease
        self.ornament = ornament
        self.density = density
        self.mirror = mirror
        self.unwrap = unwrap
        self.weights = None

    def like(self, name, material, verts, faces, uv, param=None, **changes):
        keep = dict(skin=self.skin, bone=self.bone, crease=self.crease, density=self.density, mirror=self.mirror)
        keep.update(changes)
        return Part(name, material, verts, faces, uv, param, **keep)

    @property
    def triangles(self):
        return sum(len(f) - 2 for f in self.faces) * (2 if self.mirror else 1)

    # ---------- Topology ----------

    def weld(self):
        """Index of the first vertex at the same place, for every vertex."""
        _, first, back = np.unique(np.round(self.verts, 5), axis=0, return_index=True, return_inverse=True)
        return first[back.reshape(-1)]

    def drop_flat_faces(self):
        weld = self.weld()
        kept = []
        for f in self.faces:
            ring = [v for i, v in enumerate(f) if weld[v] != weld[f[i - 1]]]
            if len(ring) >= 3:
                kept.append(tuple(ring))
        self.faces = kept
        return self

    def clip(self, keep):
        """Cut the surface along keep == 0 and drop the negative side."""
        value = np.asarray(keep(self) if callable(keep) else keep, float).copy()
        value[np.abs(value) < 1e-4] = 1e-4
        verts, uv, param = list(self.verts), list(self.uv), list(self.param)
        cuts = {}

        def cut(a, b):
            key = (min(a, b), max(a, b))
            if key not in cuts:
                a, b = key
                k = value[a] / (value[a] - value[b])
                for data in (verts, uv, param):
                    data.append(data[a] + (data[b] - data[a]) * k)
                cuts[key] = len(verts) - 1
            return cuts[key]

        faces = []
        for f in self.faces:
            ring = []
            for i, b in enumerate(f):
                a = f[i - 1]
                if (value[a] > 0) != (value[b] > 0):
                    ring.append(cut(a, b))
                if value[b] > 0:
                    ring.append(b)
            if len(ring) >= 3:
                faces.append(tuple(ring))
        self.verts, self.uv, self.param, self.faces = np.array(verts), np.array(uv), np.array(param), faces
        return self.compact().drop_flat_faces()

    def compact(self):
        used = sorted({v for f in self.faces for v in f})
        index = {v: i for i, v in enumerate(used)}
        self.verts, self.uv, self.param = self.verts[used], self.uv[used], self.param[used]
        if self.weights is not None:
            self.weights = self.weights[used]
        self.faces = [tuple(index[v] for v in f) for f in self.faces]
        return self

    def vertex_normals(self):
        weld = self.weld()
        normals = np.zeros_like(self.verts)
        for f in self.faces:
            p = self.verts[list(f)]
            n = np.cross(p[1] - p[0], p[2] - p[0]) + (np.cross(p[2] - p[0], p[3] - p[0]) if len(f) > 3 else 0)
            for v in f:
                normals[weld[v]] += n
        return unit(normals[weld])

    def borders(self):
        """Ordered open edges, as lists of vertex indices. The flag tells if it closes."""
        weld = self.weld()
        seen = {}
        for f in self.faces:
            for i, b in enumerate(f):
                seen.setdefault(frozenset((weld[f[i - 1]], weld[b])), []).append((f[i - 1], b))
        after = {weld[a]: (a, b) for key, pairs in seen.items() if len(pairs) == 1 for a, b in pairs}
        loops = []
        while after:
            starts = set(after) - {weld[b] for _, b in after.values()}
            first = min(starts) if starts else min(after)
            loop, at = [], first
            while at in after:
                a, b = after.pop(at)
                loop.append(a)
                at = weld[b]
            closed = at == first
            if not closed:
                loop.append(b)
            loops.append((self.simplify(loop, closed), closed))
        return loops

    def simplify(self, loop, closed, slack=0.0011):
        """Leave out border points that a straight line already covers."""
        p = self.verts[loop]

        def keep(a, b):
            if b - a < 2:
                return []
            line = p[b] - p[a]
            size = np.linalg.norm(line)
            q = p[a + 1:b] - p[a]
            away = np.linalg.norm(q - np.outer(q @ line, line) / max(size ** 2, 1e-12), axis=1) if size > 1e-6 else np.linalg.norm(q, axis=1)
            worst = int(np.argmax(away))
            if away[worst] < slack and size < 0.09:
                return []
            middle = a + 1 + worst if away[worst] >= slack else (a + b) // 2
            return keep(a, middle) + [middle] + keep(middle, b)

        if closed:
            p = np.vstack([p, p[:1]])
            half = int(np.argmax(np.linalg.norm(p - p[0], axis=1)))
            chosen = [0] + keep(0, half) + [half] + keep(half, len(loop))
        else:
            chosen = [0] + keep(0, len(loop) - 1) + [len(loop) - 1]
        return [loop[i] for i in chosen]

    # ---------- Finishing ----------

    def rim(self, depth, material=None):
        """Turn the open edges inwards, so a plate reads as thick metal."""
        normals = self.vertex_normals()
        verts, uv, param, faces = [], [], [], []
        for loop, closed in self.borders():
            ring = loop + loop[:1] if closed else loop
            p = self.verts[ring]
            along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
            base = len(verts)
            for i, v in enumerate(ring):
                verts += [p[i], p[i] - normals[v] * depth]
                uv += [[along[i], 0], [along[i], depth]]
                param += [self.param[v], self.param[v]]
            for i in range(len(ring) - 1):
                a = base + i * 2
                faces.append((a + 1, a + 3, a + 2, a))
        return self.like(self.name + '-rim', material or self.material, verts, faces, uv, param, crease=50, density=self.density * 0.6)

    def trim(self, width, height, material, only=None, crease=50, lift=0.0):
        """A raised band along the open edges. `only(point)` can pick a stretch."""
        normals = self.vertex_normals()
        parts = []
        for loop, closed in self.borders():
            p, n = self.verts[loop], normals[loop]
            if only is not None:
                keep = np.array([bool(only(q)) for q in p])
                if not keep.any():
                    continue
                if not keep.all():
                    if closed:  # start in the gap so the kept stretch is in one piece
                        turn = next(i for i in range(len(keep)) if keep[i] and not keep[i - 1])
                        p, n, keep = np.roll(p, -turn, 0), np.roll(n, -turn, 0), np.roll(keep, -turn)
                    closed = False
                    runs = np.split(np.arange(len(keep)), np.where(np.diff(keep.astype(int)) != 0)[0] + 1)
                    for run in runs:
                        if keep[run[0]] and len(run) > 2:
                            parts.append(self._band(p[run], n[run], False, width, height, material, crease, lift))
                    continue
            parts.append(self._band(p, n, closed, width, height, material, crease, lift))
        return parts

    def _band(self, p, n, closed, width, height, material, crease, lift):
        profile = [(-0.12, -0.6), (0.0, 1.0), (0.78, 1.0), (1.0, -0.2)]
        profile = [(a * width, b * height + lift) for a, b in profile]
        verts, faces, uv, param = sweep(p, n, profile, closed)
        return self.like(self.name + '-trim', material, verts, faces, uv, param, crease=crease)


def smooth_loop(p, closed, rounds):
    p = p.copy()
    for _ in range(rounds):
        if closed:
            p = p * 0.5 + (np.roll(p, 1, 0) + np.roll(p, -1, 0)) * 0.25
        else:
            p[1:-1] = p[1:-1] * 0.5 + (p[:-2] + p[2:]) * 0.25
    return p


def sweep(points, normals, profile, closed=False, scale=None):
    """Move a cross-section along a line. The profile is (inwards, outwards from the surface)."""
    p, n = np.asarray(points, float), unit(normals)
    keep = [i for i in range(len(p)) if i == 0 or np.linalg.norm(p[i] - p[i - 1]) > 1e-5]
    p, n = p[keep], n[keep]
    if closed and np.linalg.norm(p[0] - p[-1]) < 1e-5:
        p, n = p[:-1], n[:-1]
    if closed:
        t = unit(np.roll(p, -1, 0) - np.roll(p, 1, 0))
    else:
        t = unit(np.gradient(p, axis=0))
    side = unit(np.cross(n, t))
    n = unit(np.cross(t, side))
    ring = list(range(len(p))) + ([0] if closed else [])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p[ring], axis=0), axis=1))])
    prof = np.asarray(profile, float)
    across = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))])
    m = len(prof)
    size = np.ones(len(p)) if scale is None else np.asarray(scale, float)
    verts = np.concatenate([p[i] + size[i] * (np.outer(prof[:, 0], side[i]) + np.outer(prof[:, 1], n[i])) for i in ring])
    uv = np.array([[along[k], across[j]] for k in range(len(ring)) for j in range(m)])
    param = uv / np.maximum(uv.max(axis=0), 1e-9)
    faces = [(k * m + j, (k + 1) * m + j, (k + 1) * m + j + 1, k * m + j + 1)
             for k in range(len(ring) - 1) for j in range(m - 1)]
    return verts, faces, uv, param


# ---------- Surfaces that follow the body ----------

class Field:
    """Distance from an axis to the body, all the way round."""

    def __init__(self, body, faces, start, end, front=(0, 0, 1), turns=96, steps=80, smooth=(2.5, 2.5), extend=(0, 0), curve=None):
        bvh = BVHTree.FromPolygons([Vector(v) for v in body.verts], [body.faces[i] for i in faces])
        self.start, self.end = np.asarray(start, float), np.asarray(end, float)
        axis = self.end - self.start
        self.length = np.linalg.norm(axis)
        self.axis = axis / self.length
        self.front = unit(np.asarray(front, float) - np.dot(front, self.axis) * self.axis)
        self.side = unit(np.cross(self.axis, self.front))  # towards +x when the axis points up
        self.curve = curve
        self.turns, self.steps = turns, steps
        self.range = (-extend[0], 1 + extend[1])
        r = np.full((steps, turns), np.nan)
        for i, t in enumerate(np.linspace(*self.range, steps)):
            centre = self.centre(t)
            for j in range(turns):
                hit = bvh.ray_cast(Vector(centre), Vector(self.ray(j / turns * 2 * np.pi)))
                if hit[0] is not None:
                    r[i, j] = hit[3]
        for i in range(steps):  # fill holes from the neighbours on the same ring
            bad = np.isnan(r[i])
            if bad.any() and not bad.all():
                at = np.arange(turns)
                good = at[~bad]
                r[i, bad] = np.interp(at[bad], np.concatenate([good - turns, good, good + turns]), np.tile(r[i, good], 3))
        good = ~np.isnan(r[:, 0])
        for j in range(turns):
            r[:, j] = np.interp(np.arange(steps), np.arange(steps)[good], r[good, j])
        self.raw = r
        self.r = gaussian_filter1d(gaussian_filter1d(r, smooth[1], axis=1, mode='wrap'), smooth[0], axis=0, mode='nearest')

    def centre(self, t):
        t = np.asarray(t, float)
        c = self.start + t[..., None] * (self.end - self.start)
        if self.curve is not None:
            c = c + self.curve(t)[..., None] * self.front
        return c

    def ray(self, angle):
        a = np.asarray(angle, float)
        return np.sin(a)[..., None] * self.side + np.cos(a)[..., None] * self.front

    def radius(self, angle, t):
        a = (np.asarray(angle, float) / (2 * np.pi) % 1) * self.turns
        s = np.clip((np.asarray(t, float) - self.range[0]) / (self.range[1] - self.range[0]), 0, 1) * (self.steps - 1)
        a0, s0 = np.floor(a).astype(int), np.minimum(np.floor(s).astype(int), self.steps - 2)
        fa, fs = a - a0, s - s0
        a0, a1 = a0 % self.turns, (a0 + 1) % self.turns
        r = self.r
        return ((r[s0, a0] * (1 - fa) + r[s0, a1] * fa) * (1 - fs) + (r[s0 + 1, a0] * (1 - fa) + r[s0 + 1, a1] * fa) * fs)

    def point(self, angle, t, offset=0.0):
        r = self.radius(angle, t) + offset
        return self.centre(t) + r[..., None] * self.ray(angle)


class HeadField:
    """The same idea around the middle of the head: angle round, and height angle."""

    def __init__(self, body, faces, centre, turns=96, steps=64, smooth=4.0, outside=False):
        bvh = BVHTree.FromPolygons([Vector(v) for v in body.verts], [body.faces[i] for i in faces])
        self.middle = np.asarray(centre, float)
        self.turns, self.steps = turns, steps
        self.low, self.high = np.radians(-75), np.radians(90)
        r = np.full((steps, turns), np.nan)
        for i, lift in enumerate(np.linspace(self.low, self.high, steps)):
            for j in range(turns):
                way = self.ray(j / turns * 2 * np.pi, lift)
                if outside:  # from outside, so the inside of the mouth does not count
                    hit = bvh.ray_cast(Vector(self.middle + way * 0.3), Vector(-way))
                else:
                    hit = bvh.ray_cast(Vector(self.middle), Vector(way))
                if hit[0] is not None:
                    r[i, j] = 0.3 - hit[3] if outside else hit[3]
        for j in range(turns):
            good = ~np.isnan(r[:, j])
            r[:, j] = np.interp(np.arange(steps), np.arange(steps)[good], r[good, j])
        self.r = gaussian_filter1d(gaussian_filter1d(r, smooth, axis=1, mode='wrap'), smooth, axis=0, mode='nearest')

    def ray(self, angle, lift):
        a, b = np.asarray(angle, float), np.asarray(lift, float)
        return np.stack([np.sin(a) * np.cos(b), np.sin(b), np.cos(a) * np.cos(b)], axis=-1)

    def radius(self, angle, lift):
        a = (np.asarray(angle, float) / (2 * np.pi) % 1) * self.turns
        s = np.clip((np.asarray(lift, float) - self.low) / (self.high - self.low), 0, 1) * (self.steps - 1)
        a0, s0 = np.floor(a).astype(int), np.minimum(np.floor(s).astype(int), self.steps - 2)
        fa, fs = a - a0, s - s0
        a0, a1 = a0 % self.turns, (a0 + 1) % self.turns
        r = self.r
        return ((r[s0, a0] * (1 - fa) + r[s0, a1] * fa) * (1 - fs) + (r[s0 + 1, a0] * (1 - fa) + r[s0 + 1, a1] * fa) * fs)

    def point(self, angle, lift, offset=0.0):
        return self.middle + (self.radius(angle, lift) + offset)[..., None] * self.ray(angle, lift)


def sheet(name, material, place, columns, rows, flip=False, **options):
    """A grid of quads. place(u, v) gives points for u, v arrays in 0..1."""
    cu = np.linspace(0, 1, columns + 1) if np.isscalar(columns) else np.asarray(columns, float)
    cv = np.linspace(0, 1, rows + 1) if np.isscalar(rows) else np.asarray(rows, float)
    v, u = np.meshgrid(cv, cu, indexing='ij')
    p = place(u, v)
    n, m = p.shape[:2]
    across = np.linalg.norm(np.diff(p, axis=1), axis=2).mean(axis=0)
    down = np.linalg.norm(np.diff(p, axis=0), axis=2).mean(axis=1)
    mu, mv = np.concatenate([[0], np.cumsum(across)]), np.concatenate([[0], np.cumsum(down)])
    uv = np.stack(np.broadcast_arrays(mu[None, :], mv[:, None]), axis=-1).reshape(-1, 2)
    faces = [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(n - 1) for j in range(m - 1)]
    if flip:
        faces = [f[::-1] for f in faces]
    part = Part(name, material, p.reshape(-1, 3), faces, uv, np.stack([u, v], -1).reshape(-1, 2), **options)
    return part.drop_flat_faces()


# ---------- Free shapes ----------

def frame(direction, side=(1, 0, 0)):
    d = unit(direction)
    s = np.asarray(side, float)
    if abs(np.dot(d, unit(s))) > 0.95:
        s = np.array([0.0, 0.0, 1.0])
    s = unit(s - np.dot(s, d) * d)
    return s, d, np.cross(s, d)


def solid(name, material, points, crease=20, axis=None, **options):
    """The convex hull of some points, with flat facets."""
    points = np.asarray(points, float)
    hull = ConvexHull(points)
    # Merge the triangles that lie in one plane, so bevels and facets stay clean.
    groups = {}
    for simplex, equation in zip(hull.simplices, hull.equations):
        groups.setdefault(tuple(np.round(equation, 3)), []).append(simplex)
    faces = []
    for equation, simplices in groups.items():
        ids = sorted({int(i) for s in simplices for i in s})
        n = unit(np.array(equation[:3]))
        s, _, t = frame(n)
        middle = points[ids].mean(axis=0)
        q = points[ids] - middle
        order = np.argsort(np.arctan2(q @ t, q @ s))
        ring = [ids[i] for i in order]
        a, b, c = points[ring[0]], points[ring[1]], points[ring[2]]
        if np.dot(np.cross(b - a, c - a), n) < 0:
            ring = ring[::-1]
        faces.append(ring)
    along = np.zeros(len(points))
    if axis is not None:  # 0 at the root and 1 at the tip, so materials can fade
        along = np.clip((points - axis[0]) @ axis[1] / axis[2], 0, 1)
    return Part(name, material, points, faces, np.zeros((len(points), 2)), np.stack([along * 0, along], -1), crease=crease, unwrap=True, **options).compact()


def crystal(name, material, base, direction, length, width, *, depth=None, sides=6, shoulder=0.62, side=(1, 0, 0), rng=None, lean=0.0, **options):
    """A long crystal: a prism that ends in an uneven point."""
    rng = rng or np.random.default_rng(1)
    s, d, t = frame(direction, side)
    depth = depth or width
    points = []
    for i in range(sides):
        a = (i + 0.5) / sides * 2 * np.pi + rng.uniform(-0.12, 0.12)
        out = np.cos(a) * width * s + np.sin(a) * depth * t
        points.append(np.asarray(base) + out * 0.72)
        points.append(np.asarray(base) + d * length * (shoulder + rng.uniform(-0.09, 0.09)) + out)
    points.append(np.asarray(base) + d * length + s * lean * width)
    return solid(name, material, points, axis=(np.asarray(base), d, length), **options)


def shard(name, material, base, direction, length, width, depth, side=(1, 0, 0), rng=None, bend=0.0, **options):
    """A broken splinter of rock: a rough wedge, thick at the base."""
    rng = rng or np.random.default_rng(1)
    s, d, t = frame(direction, side)
    points = []
    for level, size in ((0, 1.0), (0.38, 0.82), (0.74, 0.42)):
        for i in range(5):
            a = (i + rng.uniform(-0.25, 0.25)) / 5 * 2 * np.pi
            k = size * rng.uniform(0.78, 1.12)
            points.append(np.asarray(base) + d * length * (level + rng.uniform(-0.05, 0.05))
                          + s * (np.cos(a) * width * k + bend * level ** 2 * length) + t * np.sin(a) * depth * k)
    points.append(np.asarray(base) + d * length + s * bend * length)
    points.append(np.asarray(base) + d * length * 0.95 + s * (bend * length + width * 0.18))
    return solid(name, material, points, axis=(np.asarray(base), d, length), **options)


def merge(name, material, parts, **options):
    """One part from several with the same material and skin."""
    verts, faces, uv, param, base = [], [], [], [], 0
    for part in parts:
        verts.append(part.verts)
        uv.append(part.uv)
        param.append(part.param)
        faces += [tuple(i + base for i in f) for f in part.faces]
        base += len(part.verts)
    first = parts[0]
    keep = dict(skin=first.skin, bone=first.bone, crease=first.crease, density=first.density, mirror=first.mirror, unwrap=first.unwrap)
    keep.update(options)
    return Part(name, material, np.concatenate(verts), faces, np.concatenate(uv), np.concatenate(param), **keep)


def corner_normals(part):
    """A normal for each corner of each face, split at sharp edges."""
    weld = part.weld()
    limit = np.cos(np.radians(part.crease))
    flat, area, at = [], [], {}
    for k, f in enumerate(part.faces):
        p = part.verts[list(f)]
        n = np.zeros(3)
        for i in range(1, len(f) - 1):
            n += np.cross(p[i] - p[0], p[i + 1] - p[0])
        size = np.linalg.norm(n)
        flat.append(n / max(size, 1e-12))
        area.append(size)
        for v in f:
            at.setdefault(weld[v], []).append(k)
    flat, area = np.array(flat), np.array(area)
    out = []
    for k, f in enumerate(part.faces):
        row = []
        for v in f:
            near = np.array(at[weld[v]])
            near = near[flat[near] @ flat[k] > limit]
            n = (flat[near] * area[near, None]).sum(axis=0) if len(near) else flat[k]
            size = np.linalg.norm(n)
            row.append(n / size if size > 1e-9 else flat[k])
        out.append(row)
    return out


def thin(part, ratio):
    """Fewer triangles for a part cut from the body, with Blender's decimator."""
    import bpy
    from scipy.spatial import cKDTree
    weld = part.weld()
    ids = sorted(set(weld))
    index = {v: i for i, v in enumerate(ids)}
    faces = [f for f in part.faces if len({weld[v] for v in f}) == len(f)]
    mesh = bpy.data.meshes.new('thin')
    mesh.from_pydata(part.verts[ids].tolist(), [], [[index[weld[v]] for v in f] for f in faces])
    layer = mesh.uv_layers.new(name='uv')
    corners = [v for f in faces for v in f]
    layer.data.foreach_set('uv', part.uv[corners].reshape(-1))
    obj = bpy.data.objects.new('thin', mesh)
    bpy.context.scene.collection.objects.link(obj)
    change = obj.modifiers.new('thin', 'DECIMATE')
    change.ratio = ratio
    change.use_collapse_triangulate = True
    done = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    places = np.array([v.co[:] for v in done.vertices])
    seen, verts, uv, out = {}, [], [], []
    for poly in done.polygons:
        ring = []
        for c in poly.loop_indices:
            v = done.loops[c].vertex_index
            t = tuple(np.round(done.uv_layers[0].data[c].uv[:], 6))
            if (v, t) not in seen:
                seen[v, t] = len(verts)
                verts.append(places[v])
                uv.append(t)
            ring.append(seen[v, t])
        out.append(tuple(ring))
    slim = part.like(part.name, part.material, verts, out, uv, ornament=part.ornament)
    if part.weights is not None:
        distance, near = cKDTree(part.verts).query(slim.verts, k=4)
        w = 1 / np.maximum(distance, 1e-5)
        slim.weights = (part.weights[near] * w[..., None]).sum(axis=1) / w.sum(axis=1, keepdims=True)
    bpy.data.objects.remove(obj)
    return slim


def slabs(name, material, place, size, count, height, rng, *, gap=0.006, keep=None, tilt=0.5, **options):
    """Cracked stone: loose slabs over a surface, with gaps where the glow shows.

    place(u, v) gives the surface; size is its width and height in metres;
    keep(centre point, u, v) says whether a slab stays, so edges come out broken.
    """
    size = np.asarray(size, float)
    seeds = rng.uniform(0, 1, (count, 2)) * size
    space = np.sqrt(size.prod() / count)
    for _ in range(12):  # spread them out a little, but keep it irregular
        away = seeds[:, None] - seeds[None]
        d = np.linalg.norm(away, axis=2) + np.eye(count) * 9
        push = (away / d[..., None] * (0.18 * np.clip(space * 0.85 - d, 0, None))[..., None]).sum(axis=1)
        seeds = np.clip(seeds + push, size * 0.02, size * 0.98)

    def surface(q):
        u, v = q[:, 0] / size[0], q[:, 1] / size[1]
        p = place(u, v)
        e = 1e-3
        du = place(np.clip(u + e, 0, 1), v) - place(np.clip(u - e, 0, 1), v)
        dv = place(u, np.clip(v + e, 0, 1)) - place(u, np.clip(v - e, 0, 1))
        return p, unit(np.cross(du, dv))

    parts = []
    for i, s in enumerate(seeds):
        ring = np.array([[0, 0], [size[0], 0], size, [0, size[1]]], float)
        for j, other in enumerate(seeds):
            if i == j or np.linalg.norm(other - s) > 0.4:
                continue
            n = unit(other - s)
            limit = (s + other) @ n / 2 - gap / 2 * rng.uniform(0.6, 1.5)
            value = limit - ring @ n
            out = []
            for k in range(len(ring)):
                a, b = value[k - 1], value[k]
                if (a > 0) != (b > 0):
                    out.append(ring[k - 1] + (ring[k] - ring[k - 1]) * a / (a - b))
                if b > 0:
                    out.append(ring[k])
            ring = np.array(out)
            if len(ring) < 3:
                break
        if len(ring) < 3:
            continue
        # Drop tiny edges and split long ones, so slabs hug the curve below.
        points = []
        for k in range(len(ring)):
            a, b = ring[k - 1], ring[k]
            length = np.linalg.norm(b - a)
            if length < 0.006:
                continue
            steps = int(np.ceil(length / 0.055))
            points += [a + (b - a) * (m + 1) / steps for m in range(steps)]
        ring = np.array(points)
        if len(ring) < 3:
            continue
        middle = ring.mean(axis=0)
        centre, normal = surface(middle[None])
        if keep is not None and not keep(centre[0], middle[0] / size[0], middle[1] / size[1]):
            continue
        p, n = surface(ring)
        h = height * rng.uniform(0.65, 1.35)
        lean = (ring - middle) @ rng.normal(0, tilt, 2) * 0.35
        lean = np.clip(lean, -h * 0.45, h * 0.6)
        inset = unit(middle - ring)
        reach = np.linalg.norm(middle - ring, axis=1)
        q, m = surface(ring + inset * np.minimum(0.0055, reach * 0.3)[:, None])
        top = q + m * (h + lean)[:, None]
        sides = p + n * (h * 0.68 + lean)[:, None]
        k = len(ring)
        verts = np.vstack([p - n * 0.003, sides, top, centre + normal * h * rng.uniform(1.0, 1.35)])
        faces = []
        for a in range(k):
            b = (a + 1) % k
            faces += [(a, b, k + b, k + a), (k + a, k + b, 2 * k + b, 2 * k + a), (2 * k + a, 2 * k + b, 3 * k)]
        flat = np.vstack([ring, ring, ring, middle])
        parts.append(Part(name, material, verts, faces, flat, flat / size, crease=16, unwrap=True, **options))
    return merge(name, material, parts, crease=16)
