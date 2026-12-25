"""The board version of a fighter: the same silhouette with a tenth of the triangles.

Small parts go away, the rest is thinned, and the detailed model is baked onto
what is left, so rims, slabs and gems live on in the texture.
"""
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from mesh import thin, unit

BUDGET = 4300
# Too small to see from the board, or only there to close a gap.
DROP = ('-rim', '-trim', '-slabs', 'fingerplate', 'eyes', 'sole', 'ferrule', 'handle', 'spur', 'setting', 'splinter', 'sabaton', 'core-pin', 'rune')
WHOLE = ('ring', 'halo-shard', 'halo-ember', 'cord', 'arrow-vane', 'arrow-head', 'horn', 'hive-ember')  # thin already, and all of it shows
LOOSE = {'fur': 0.0}
# Where stone rides on a glowing layer, the layer moves out to the top of the stone.
LIFT = {'chest-glow': 0.019, 'shoulder-glow': 0.020, 'shin-glow': 0.013, 'shield-glow': 0.017, 'fur-base': 0.016, 'crater': 0.0}


def area_of(part):
    p = part.verts
    return sum(np.linalg.norm(np.cross(p[f[i]] - p[f[0]], p[f[i + 1]] - p[f[0]])) / 2 for f in part.faces for i in range(1, len(f) - 1))


def seen(part, tree, rng, rays=20):
    """The share of a part that can be seen from anywhere outside."""
    faces = part.faces if len(part.faces) < 50 else [part.faces[i] for i in rng.choice(len(part.faces), 50, replace=False)]
    free = 0
    for f in faces:
        p = part.verts[list(f)]
        n = unit(np.cross(p[1] - p[0], p[2] - p[0]))
        at = p.mean(axis=0)
        ways = unit(rng.normal(size=(rays, 3)))
        ways *= np.sign(ways @ n)[:, None]
        free += any(tree.ray_cast(Vector(at + n * 0.002), Vector(w), 3.0)[0] is None for w in ways)
    return free / len(faces)


def simplify(parts, budget=BUDGET):
    rng = np.random.default_rng(1)
    verts, faces = [], []
    for part in parts:
        for flip in ((1, -1) if part.mirror else (1,)):
            base = len(verts)
            verts += (part.verts * [flip, 1, 1]).tolist()
            faces += [[v + base for v in f] for f in part.faces]
    tree = BVHTree.FromPolygons(verts, faces)

    kept = []
    for part in parts:
        if part.name.endswith(DROP) or part.name in LOOSE:
            continue
        if seen(part, tree, rng) < 0.04:
            continue
        # A part cut from the body keeps its own weights; the others get theirs again after thinning.
        lift = LIFT.get(part.name, 0)
        if lift:
            part.verts = part.verts + part.vertex_normals() * lift
        kept.append(part)

    size = np.array([area_of(p) for p in kept])
    have = np.array([sum(len(f) - 2 for f in p.faces) for p in kept])
    twice = np.array([2 if p.mirror else 1 for p in kept])
    care = np.array([CARE.get(p.name, 1.0) for p in kept])
    least = np.where([p.name in WHOLE for p in kept], have, np.minimum(have, 6))

    def share(k):
        return np.clip(k * care * size ** 0.55 * have ** 0.18, least, have)
    low, high = 0.0, 1e5
    for _ in range(60):
        k = (low + high) / 2
        if (share(k) * twice).sum() > budget:
            high = k
        else:
            low = k
    out = []
    for part, want, now in zip(kept, share(low), have):
        slim = thin(part, want / now) if want < now * 0.97 and part.name not in WHOLE else part
        if slim.faces:
            slim.crease = max(part.crease, 50) if len(slim.faces) > 30 else part.crease
            slim.unwrap = part.unwrap
            out.append(slim)
    print(f'light: {len(parts)} parts to {len(out)}, {sum(p.triangles for p in out)} triangles')
    return out


# The head and the weapon tell the pieces apart, so they keep more.
CARE = {'face': 0.8, 'helmet': 1.5, 'crown': 1.5, 'pipe': 1.6, 'crown-column': 1.5, 'blade': 1.6, 'block': 1.5, 'guard': 1.4, 'gloves': 0.8,
        'sleeves': 0.7, 'trousers': 0.7, 'scarf': 0.5, 'boot': 0.8, 'cape': 1.2, 'coat': 1.3, 'robe': 1.5, 'mitre': 1.8, 'ring': 1.8, 'staff': 1.2, 'spire': 1.5, 'icicle': 1.5, 'gown': 1.9, 'overgown': 1.3, 'panel': 1.2, 'veil': 1.4, 'collar-fan': 1.3, 'collar-shard': 1.2,
        'flag': 1.3, 'banner-pole': 0.6, 'banner-bar': 0.6, 'fur-base': 1.3, 'mantle-slabs': 1.3,
        'stave-top': 1.6, 'stave-foot': 1.6, 'arrow-shaft': 2.0, 'prod': 2.0, 'hive': 1.4, 'stock': 1.4}
