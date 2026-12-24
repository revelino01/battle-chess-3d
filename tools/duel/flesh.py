"""Sculpting for animals: muscles as soft shapes that melt together, then one skin.

Works beside mesh.py. A Sculpture is a list of simple solids with a softness;
`skin` turns it into a Part with weights taken from the bones of those solids.
"""
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

from mesh import Part, thin, unit


class Creature:
    """Bones and parts of one model; the same interface build.py expects of a body."""

    def __init__(self):
        self.bones, self.parents, self.heads, self.tails, self.parts = [], {}, {}, {}, []
        self.bone('root', None, (0, 0, 0))

    def bone(self, name, parent, head, tail=None):
        self.bones.append(name)
        self.parents[name] = parent
        self.heads[name] = np.asarray(head, float)
        if tail is not None:
            self.tails[name] = np.asarray(tail, float)

    def pair(self, name, parent, head, tail=None):
        """A left bone and its mirror image. `parent` ends in _l when it has two sides."""
        flip = np.array([-1.0, 1, 1])
        self.bone(name + '_l', parent, head, tail)
        self.bone(name + '_r', parent[:-2] + '_r' if parent.endswith('_l') else parent, np.asarray(head) * flip, None if tail is None else np.asarray(tail) * flip)

    def add(self, *parts):
        for part in parts:
            if isinstance(part, (list, tuple)):
                self.add(*part)
            elif part is not None and part.faces:
                self.parts.append(part)
        return parts[0]

    def fill_weights(self):
        for part in self.parts:
            if part.weights is not None and part.weights.shape[1] < len(self.bones):
                part.weights = np.hstack([part.weights, np.zeros((len(part.weights), len(self.bones) - part.weights.shape[1]))])
            if part.weights is None:
                part.weights = self.table(part.bone(part.verts) if callable(part.bone) else {part.bone: 1.0}, len(part.verts))

    def table(self, shares, count):
        w = np.zeros((count, len(self.bones)))
        for name, k in shares.items():
            w[:, self.bones.index(name)] += k
        return w

    def move(self, names, parts, offset):
        for n in names:
            self.heads[n] = self.heads[n] + offset
            if n in self.tails:
                self.tails[n] = self.tails[n] + offset
        for p in parts:
            p.verts = p.verts + offset

    @property
    def triangles(self):
        return sum(p.triangles for p in self.parts)


def chain(names, at, axis):
    """Weights that flow from bone to bone. `at` holds the joints along `axis`, plus the end."""
    at = np.asarray(at, float)
    middle = (at[1:] + at[:-1]) / 2

    def share(p):
        x = p @ np.asarray(axis, float)
        order = np.argsort(middle)
        k = np.interp(x, middle[order], np.arange(len(names))[order])
        low = np.clip(np.floor(k).astype(int), 0, len(names) - 1)
        high = np.minimum(low + 1, len(names) - 1)
        f = k - low
        out = {n: np.zeros(len(p)) for n in names}
        for i, n in enumerate(names):
            out[n] += np.where(low == i, 1 - f, 0) + np.where(high == i, f, 0)
        return out

    return share


class Sculpture:
    def __init__(self, voxel=0.012):
        self.voxel = voxel
        self.solids = []

    def _add(self, distance, low, high, soft, bone, cut=False):
        self.solids.append((distance, np.asarray(low, float), np.asarray(high, float), soft, bone, cut))
        return self

    def cone(self, a, b, ra, rb, *, bone=None, soft=0.04, flat=None, cut=False, both=False):
        """A limb or muscle from a to b. flat=(axis, factor) squeezes it along an axis."""
        if both:
            m = np.array([-1.0, 1, 1])
            other = bone[:-2] + '_r' if isinstance(bone, str) and bone.endswith('_l') else bone
            side = None if flat is None else (np.asarray(flat[0], float) * m, flat[1])
            self.cone(np.asarray(a) * m, np.asarray(b) * m, ra, rb, bone=other, soft=soft, flat=side, cut=cut)
        a, b = np.asarray(a, float), np.asarray(b, float)
        squeeze = np.eye(3)
        if flat is not None:
            n = unit(flat[0])
            squeeze = np.eye(3) + (1 / flat[1] - 1) * np.outer(n, n)
        qa, qb = a @ squeeze, b @ squeeze
        line = qb - qa
        size = max(line @ line, 1e-12)
        scale = min(1.0, flat[1]) if flat else 1.0

        def distance(p):
            q = p @ squeeze
            t = np.clip((q - qa) @ line / size, 0, 1)
            return (np.linalg.norm(q - qa - t[..., None] * line, axis=-1) - (ra + (rb - ra) * t)) * scale

        r = max(ra, rb) * max(1.0, flat[1] if flat else 1.0)
        return self._add(distance, np.minimum(a, b) - r, np.maximum(a, b) + r, soft, bone, cut)

    def ball(self, at, radii, *, bone=None, soft=0.04, cut=False, both=False, turn=None):
        """An ellipsoid; turn is a matrix whose rows are its axes."""
        if both:
            m = np.array([-1.0, 1, 1])
            other = bone[:-2] + '_r' if isinstance(bone, str) and bone.endswith('_l') else bone
            self.ball(np.asarray(at) * m, radii, bone=other, soft=soft, cut=cut, turn=None if turn is None else np.asarray(turn) * m)
        at, r = np.asarray(at, float), np.broadcast_to(np.asarray(radii, float), 3)
        turn_ = np.eye(3) if turn is None else np.array([unit(x) for x in turn])

        def distance(p):
            q = (p - at) @ turn_.T
            k0 = np.linalg.norm(q / r, axis=-1)
            k1 = np.maximum(np.linalg.norm(q / r ** 2, axis=-1), 1e-9)
            return k0 * (k0 - 1) / k1

        return self._add(distance, at - r.max(), at + r.max(), soft, bone, cut)

    def loft(self, z, x, up, down, y=0.0, *, bone=None, soft=0.04, power=2.0):
        """A trunk along z with its own width, height and depth at each station."""
        z = np.asarray(z, float)
        keys = [np.broadcast_to(np.asarray(k, float), z.shape) for k in (x, up, down, y)]
        from scipy.interpolate import PchipInterpolator
        curves = [PchipInterpolator(z, k) for k in keys]

        def distance(p):
            s = np.clip(p[..., 2], z[0], z[-1])
            w, u, d, c = (f(s) for f in curves)
            dy = p[..., 1] - c
            h = np.where(dy > 0, u, d)
            k = (np.abs(p[..., 0] / w) ** power + np.abs(dy / h) ** power) ** (1 / power)
            side = (k - 1) * np.minimum(w, h)
            over = np.abs(p[..., 2] - s)
            return np.where(over > 0, np.hypot(np.maximum(side, 0), over) + np.minimum(side, 0), side)

        w, u, d, c = keys
        return self._add(distance, [-w.max(), (c - d).min(), z[0]], [w.max(), (c + u).max(), z[-1]], soft, bone)

    def distance(self, p):
        value = np.full(p.shape[:-1], 1.0)
        for d, _, _, soft, _, cut in self.solids:
            value = blend(value, d(p), soft, cut)
        return value

    def surface(self):
        h = self.voxel
        solid = [s for s in self.solids if not s[5]]
        low = np.min([s[1] for s in solid], axis=0) - 4 * h
        high = np.max([s[2] for s in solid], axis=0) + 4 * h
        count = np.ceil((high - low) / h).astype(int) + 1
        value = np.full(count, 1.0, np.float32)
        for d, a, b, soft, _, cut in self.solids:
            i0 = np.clip(np.floor((a - soft - 3 * h - low) / h).astype(int), 0, count - 1)
            i1 = np.clip(np.ceil((b + soft + 3 * h - low) / h).astype(int) + 1, 1, count)
            if (i1 <= i0).any():
                continue
            axes = [low[k] + h * np.arange(i0[k], i1[k]) for k in range(3)]
            box = tuple(slice(i0[k], i1[k]) for k in range(3))
            p = np.stack(np.meshgrid(*axes, indexing='ij'), axis=-1)
            value[box] = blend(value[box], d(p), soft, cut)
        verts, faces = nets(value)
        # Pull the points onto the true surface.
        grad = np.gradient(value)
        for _ in range(3):
            v = map_coordinates(value, verts.T, order=1)
            g = np.stack([map_coordinates(x, verts.T, order=1) for x in grad], -1)
            verts = verts - np.clip(v / np.maximum((g ** 2).sum(-1), (0.3 * h) ** 2), -0.7, 0.7)[:, None] * g
        return low + verts * h, faces

    def shares(self, p, creature, reach=0.035):
        """Every point follows the bones of the shapes it lies closest to."""
        out = np.zeros((len(p), len(creature.bones)))
        near, tables = [], []
        for d, _, _, _, bone, cut in self.solids:
            if cut or bone is None:
                continue
            near.append(d(p))
            tables.append(creature.table(bone(p) if callable(bone) else {bone: 1.0}, len(p)))
        near = np.array(near)
        w = np.exp(-(near - near.min(axis=0)) / reach)
        for k, t in zip(w, tables):
            out += k[:, None] * t
        return out / out.sum(axis=1, keepdims=True)

    def skin(self, name, material, creature, triangles, param, *, reach=0.035, smooth=2, **options):
        verts, faces = self.surface()
        part = Part(name, material, verts, faces, np.zeros((len(verts), 2)), crease=180, unwrap=True, **options)
        ratio = min(1.0, triangles / part.triangles)
        if ratio < 1:
            part = thin(part, ratio)
            part.unwrap = True
        part.uv = np.zeros((len(part.verts), 2))
        part.param = param(part.verts, part.vertex_normals())
        w = self.shares(part.verts, creature, reach)
        links = [set() for _ in part.verts]
        for f in part.faces:
            for i, v in enumerate(f):
                links[v].add(f[i - 1])
                links[f[i - 1]].add(v)
        for _ in range(smooth):  # soften the joints
            w = 0.5 * w + 0.5 * np.array([w[list(n)].mean(axis=0) if n else w[i] for i, n in enumerate(links)])
        # Four bones is all a vertex gets, so choose them before anything is lost.
        part.weights = w
        return part


def blend(a, b, soft, cut):
    if cut:
        k = np.clip(0.5 - 0.5 * (a + b) / soft, 0, 1)
        return a * (1 - k) - b * k + soft * k * (1 - k)
    k = np.clip(0.5 + 0.5 * (a - b) / soft, 0, 1)
    return a * (1 - k) + b * k - soft * k * (1 - k)


def nets(value):
    """Naive surface nets: one point in every cell the surface runs through."""
    inside = value < 0
    n = np.array(value.shape) - 1
    corners = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    count = sum(inside[i:n[0] + i, j:n[1] + j, k:n[2] + k].astype(np.int8) for i, j, k in corners)
    cells = np.argwhere((count > 0) & (count < 8))
    index = np.full(n, -1)
    index[tuple(cells.T)] = np.arange(len(cells))
    total, hits = np.zeros((len(cells), 3)), np.zeros(len(cells))
    for a in corners:
        for axis in range(3):
            if a[axis]:
                continue
            b = tuple(1 if x == axis else a[x] for x in range(3))
            va, vb = value[tuple((cells + a).T)], value[tuple((cells + b).T)]
            cross = (va < 0) != (vb < 0)
            t = np.where(cross, va / np.where(cross, va - vb, 1), 0)
            at = np.array(a, float) + t[:, None] * (np.array(b) - np.array(a))
            total += at * cross[:, None]
            hits += cross
    verts = cells + total / hits[:, None]
    faces = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        lo = [slice(None)] * 3
        hi = [slice(None)] * 3
        lo[axis], hi[axis] = slice(0, -1), slice(1, None)
        change = inside[tuple(lo)] != inside[tuple(hi)]
        at = np.argwhere(change)
        at = at[(at[:, u] > 0) & (at[:, v] > 0) & (at[:, u] < n[u]) & (at[:, v] < n[v])]
        eu, ev = np.eye(3, dtype=int)[u], np.eye(3, dtype=int)[v]
        quad = np.stack([index[tuple((at - eu - ev).T)], index[tuple((at - ev).T)], index[tuple(at.T)], index[tuple((at - eu).T)]], 1)
        flip = ~inside[tuple(at.T)]
        quad[flip] = quad[flip][:, ::-1]
        faces.append(quad[(quad >= 0).all(1)])
    return verts, np.concatenate(faces)


# ---------- Shapes for horns, bones and wings ----------

def line_at(points, k):
    """A smooth curve through points, at k in 0..1 by length."""
    from scipy.interpolate import PchipInterpolator
    p = np.asarray(points, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    if len(p) > 2:
        from scipy.interpolate import CubicSpline
        return CubicSpline(s / s[-1], p)(np.asarray(k, float))
    return PchipInterpolator(s / s[-1], p)(np.asarray(k, float))


def tube(name, material, points, radii, *, sides=8, steps=10, flat=1.0, hint=(0, 1, 0), tip=True, crease=60, **options):
    """A round bar along a curve; radii are spread evenly over its length."""
    k = np.linspace(0, 1, steps + 1)
    p = line_at(points, k)
    r = np.interp(k, np.linspace(0, 1, len(radii)), radii)
    t = unit(np.gradient(p, axis=0))
    h = np.asarray(hint, float)
    n = unit(h - (t @ h)[:, None] * t)
    s = np.cross(t, n)
    a = np.arange(sides + 1) / sides * 2 * np.pi
    verts = p[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * n[:, None] * flat + np.sin(a)[None, :, None] * s[:, None])
    m = sides + 1
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    uv = np.stack(np.broadcast_arrays(a[None] / (2 * np.pi) * r.mean() * 6.3, length[:, None]), -1).reshape(-1, 2)
    param = np.stack(np.broadcast_arrays(a[None] / (2 * np.pi), k[:, None]), -1).reshape(-1, 2)
    faces = [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(steps) for j in range(sides)]
    faces = [f[::-1] for f in faces]
    part = Part(name, material, verts.reshape(-1, 3), faces, uv, param, crease=crease, **options)
    return outward(part.drop_flat_faces())


def outward(part):
    """Turn a closed part right side out."""
    p = part.verts
    volume = sum(np.dot(p[f[0]], np.cross(p[f[i]], p[f[i + 1]])) for f in part.faces for i in range(1, len(f) - 1))
    if volume < 0:
        part.faces = [f[::-1] for f in part.faces]
    return part


def follow(part, other, count=3):
    """Copy the weights of the nearest points of another part."""
    distance, near = cKDTree(other.verts).query(part.verts, k=count)
    distance, near = distance.reshape(len(part.verts), count), near.reshape(len(part.verts), count)
    w = 1 / np.maximum(distance, 1e-4)
    part.weights = (other.weights[near] * w[..., None]).sum(axis=1) / w.sum(axis=1, keepdims=True)
    return part
