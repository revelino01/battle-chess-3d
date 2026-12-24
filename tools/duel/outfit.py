"""What both pawns wear under their own armour, and the frames everything hangs on."""
import numpy as np
from scipy.spatial import cKDTree

from mesh import Field, HeadField, Part, ramp, sheet, thin, unit

TAU = 2 * np.pi
WAIST, COLLAR = 0.95, 1.62


def mix(a, b, k):
    return a + (b - a) * k


class Outfit:
    def __init__(self, body, seed):
        self.body = body
        self.rng = np.random.default_rng(seed)
        self.parts = []
        b = body
        skin_faces = b.group_faces('body')
        face_weight = np.array([b.weights[b.faces[i]].mean(axis=0) for i in skin_faces])

        def share(*bones):
            return face_weight[:, [b.bones.index(x) for x in bones]].sum(axis=1)

        def pick(mask):
            return [f for f, keep in zip(skin_faces, mask) if keep]

        arm = share('upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r')
        torso = share('pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'clavicle_l', 'clavicle_r', 'thigh_l', 'thigh_r')
        self.torso = Field(b, pick((torso > 0.5) & (arm < 0.35)), [0, WAIST, 0.0], [0, COLLAR, -0.02], smooth=(1.6, 2.0))
        self.neck = Field(b, pick(share('neck_01', 'head', 'spine_03') > 0.5), [0, 1.53, -0.005], [0, 1.68, 0.025], smooth=(2, 4), steps=30)
        self.head = HeadField(b, pick(share('head', 'neck_01') > 0.6), [0, 1.752, 0.052])
        self.jaw = HeadField(b, pick(share('head', 'neck_01') > 0.6), [0, 1.752, 0.052], smooth=1.3, outside=True)
        h = b.heads
        self.upperarm = Field(b, pick(share('upperarm_l', 'clavicle_l', 'lowerarm_l') > 0.5), h['upperarm_l'], h['lowerarm_l'],
                              front=(0.6, 0.75, 0), smooth=(4, 5))
        self.lowerarm = Field(b, pick(share('lowerarm_l', 'hand_l', 'upperarm_l') > 0.5), h['lowerarm_l'], h['hand_l'],
                              front=(1, 0.3, -0.4), smooth=(3, 4))
        self.thigh = Field(b, pick(share('thigh_l', 'calf_l', 'pelvis') > 0.5), h['thigh_l'], h['calf_l'], smooth=(3, 4))
        self.calf = Field(b, pick(share('calf_l', 'foot_l', 'thigh_l') > 0.5), h['calf_l'], h['foot_l'], smooth=(3, 4), extend=(0.12, 0.0))

        self.hold = self.grip('l')
        used = b.group_verts('body')
        self._near = used, cKDTree(b.verts[used])
        self.skin_faces = skin_faces

    # ---------- Placement ----------

    def grip(self, side):
        """Origin, along the handle, and the way the knuckles point, for a hand at rest."""
        h, t = self.body.heads, self.body.tails
        s = f'_{side}'
        across = unit(h['index_01' + s] - h['pinky_01' + s])
        knuckles = (h['index_01' + s] + h['middle_01' + s] + h['ring_01' + s] + h['pinky_01' + s]) / 4
        ahead = unit(knuckles - h['hand' + s])
        ahead = unit(ahead - np.dot(ahead, across) * across)
        palm = np.cross(across, ahead) * (1 if side == 'l' else -1)
        curl = t['middle_02' + s] - h['middle_01' + s]
        if np.dot(palm, curl) < 0:
            palm = -palm
        return knuckles + palm * 0.03 - ahead * 0.012, across, ahead, palm

    def add(self, *parts):
        for part in parts:
            if isinstance(part, (list, tuple)):
                self.add(*part)
            elif part is not None and part.faces:
                self.parts.append(part)
        return parts[0]

    def y(self, height):
        return (np.asarray(height, float) - WAIST) / (COLLAR - WAIST)

    def near(self, verts, bones=None):
        """Weights copied from the nearest skin."""
        used, tree = self._near
        distance, index = tree.query(verts, k=6)
        w = 1 / np.maximum(distance, 1e-4) ** 2
        weights = (self.body.weights[used[index]] * w[..., None]).sum(axis=1) / w.sum(axis=1, keepdims=True)
        if bones is not None:
            keep = [i for i, name in enumerate(self.body.bones) if name not in bones]
            weights[:, keep] = 0
            weights /= np.maximum(weights.sum(axis=1, keepdims=True), 1e-9)
        return weights

    def fill_weights(self):
        """Every part ends up with a full weight table."""
        bones = self.body.bones
        for part in self.parts:
            if part.weights is None:
                part.weights = np.zeros((len(part.verts), len(bones)))
                if callable(part.bone):
                    for name, w in part.bone(part.verts).items():
                        part.weights[:, bones.index(name)] = w
                elif part.bone is None or part.bone == 'near':
                    part.weights = self.near(part.verts)
                else:
                    part.weights[:, bones.index(part.bone)] = 1
            elif part.weights.shape[1] < len(bones):
                part.weights = np.hstack([part.weights, np.zeros((len(part.weights), len(bones) - part.weights.shape[1]))])

    # ---------- Clothes cut from the body ----------

    def cloth(self, name, material, mask, puff, *, rounds=6, folds=None, **options):
        """Take the skin where mask(points) holds, loosen it, and push it out."""
        b = self.body
        chosen = [i for i in self.skin_faces if mask(b.verts[b.faces[i]].mean(axis=0))]
        index, order = {}, []
        faces, uv_faces = [], []
        for i in chosen:
            ring = []
            for v, t in zip(b.faces[i], b.face_uvs[i]):
                if (v, t) not in index:
                    index[v, t] = len(order)
                    order.append((v, t))
                ring.append(index[v, t])
            faces.append(tuple(ring))
        ids = np.array([v for v, _ in order])
        part = Part(name, material, b.verts[ids], faces, b.uvs[[t for _, t in order]] * 2.0, crease=180, **options)
        # Loosen the shape on the welded mesh so the seams stay shut.
        weld = part.weld()
        links = [set() for _ in ids]
        for f in faces:
            for i, v in enumerate(f):
                links[weld[v]].add(weld[f[i - 1]])
                links[weld[f[i - 1]]].add(weld[v])
        p = part.verts.copy()
        for _ in range(rounds):
            q = p.copy()
            for v in set(weld):
                if len(links[v]) > 2:
                    q[v] = p[v] * 0.5 + p[list(links[v])].mean(axis=0) * 0.5
            p = q[weld]
        part.verts = p
        n = part.vertex_normals()
        out = puff(p) if callable(puff) else np.full(len(p), puff)
        if folds is not None:
            out = out + folds(p, n)
        part.verts = p + n * out[:, None]
        part.weights = b.weights[ids].copy()
        return part

    def undersuit(self, cloth, glove, puff=0.011):
        h = self.body.heads
        elbow, wrist = h['lowerarm_l'], h['hand_l']
        knee = h['calf_l']
        arm_axis = unit(elbow - h['upperarm_l'])
        fore_axis = unit(wrist - elbow)

        def is_sleeve(p):
            p = np.array([abs(p[0]), p[1], p[2]])
            if p[1] > 1.44 and p[0] <= 0.12 and p[1] < 1.60:
                return True  # over the shoulders, up to the collar
            return (p[0] > 0.12 and p[1] > 1.1 and np.dot(p - h['upperarm_l'], arm_axis) > -0.09
                    and np.dot(p - elbow, fore_axis) < 0.10)

        def sleeve_folds(p, n):
            q = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
            t = (q - h['upperarm_l']) @ arm_axis
            wave = np.sin(t * 95 + 2.2 * np.sin(q[:, 2] * 38 + t * 21)) + 0.6 * np.sin(t * 51 + q[:, 2] * 60)
            return 0.0032 * wave * ramp(t, 0.02, 0.1)

        def is_leg(p):
            return p[1] < 1.12 and p[1] > 0.27 and abs(p[0]) < 0.32

        def leg_folds(p, n):
            k = np.exp(-((p[:, 1] - knee[1] - 0.07) / 0.11) ** 2) + 0.7 * np.exp(-((p[:, 1] - 0.93) / 0.08) ** 2)
            wave = np.sin(p[:, 1] * 88 + 2.4 * np.sin(p[:, 0] * 30 + p[:, 1] * 17) + 9 * p[:, 2])
            return 0.0045 * wave * (0.25 + k)

        self.add(thin(self.cloth('sleeves', cloth, is_sleeve, puff, folds=sleeve_folds), 0.62))
        self.add(thin(self.cloth('trousers', cloth, is_leg, lambda p: puff + 0.006 * ramp(p[:, 1], 0.95, 0.6), folds=leg_folds), 0.62))
        gloves = self.cloth('gloves', glove, lambda p: abs(p[0]) > 0.3 and p[1] > 1.0 and np.dot([abs(p[0]) - wrist[0], p[1] - wrist[1], p[2] - wrist[2]], fore_axis) > -0.02,
                            0.0024, rounds=1)
        self.add(thin(gloves, 0.36))

    def face(self, material='skin'):
        """The front of the head and the neck; the rest is under the helmet."""
        middle = self.head.middle

        def shows(p):
            d = p - middle
            return p[1] > 1.60 and d[2] > 0.018 and p[1] < 1.815 and abs(p[0]) < 0.075

        head = self.cloth('face', material, shows, 0.0, rounds=0, density=1.9)
        head.weights[:] = self.near(head.verts)
        head = thin(head, 0.44)
        head.ornament = 'face'
        x, y = head.verts[:, 0], head.verts[:, 1]
        if self.body.piece != 'pawn':
            # Brows and lips are drawn for the face of the pawn.
            x = x * 0.0302 / self.body.group_verts_middle('helper-l-eye')[0]
            y = y + (1.7484 + 1.7141 - self.body.group_verts_middle('helper-l-eye')[1] - self.body.joint('joint-mouth')[1]) / 2
        head.param = np.stack([x / 0.2 + 0.5, (y - 1.62) / 0.2], -1)
        self.add(head)
        b = self.body
        eyes = []
        for side in 'lr':
            ids = b.group_verts(f'helper-{side}-eye')
            index = {v: i for i, v in enumerate(ids)}
            faces = [tuple(index[v] for v in b.faces[i]) for i in b.group_faces(f'helper-{side}-eye')]
            verts = b.verts[ids]
            centre = (verts.min(axis=0) + verts.max(axis=0)) / 2
            front = verts[:, 2] > centre[2] - 0.002
            radius = (verts[:, 2].max() - verts[:, 2].min()) / 2
            uv = (verts[:, :2] - centre[:2]) / (2 * radius) + 0.5
            part = Part('eyes', 'eye', verts, [f for f in faces if all(front[v] for v in f)], uv * radius * 2, uv, bone='head', crease=180, density=1.6, ornament='eye')
            eyes.append(part.compact())
        self.add(eyes)

    # ---------- Shared shapes ----------

    def boots(self, material, sole, shaft_top=0.30, puff=0.013, toe=0.0, square=2.6):
        """A real boot: a loft along the foot, joined to a shaft up the calf."""
        b = self.body
        foot = b.verts[[v for v in b.group_verts('body') if b.verts[v][1] < 0.1 and b.verts[v][0] > 0]]
        back, front = foot[:, 2].min() - 0.012, foot[:, 2].max() + 0.014 + toe
        ahead = unit(np.array([b.heads['ball_l'][0] - b.heads['foot_l'][0], 0, b.heads['ball_l'][2] - b.heads['foot_l'][2]]))
        slices = np.linspace(back, front, 18)
        mid, half, tall = [], [], []
        for z in slices:
            near = foot[np.abs(foot[:, 2] - np.clip(z, back + 0.03, front - 0.045 - toe)) < 0.02]
            mid.append((near[:, 0].min() + near[:, 0].max()) / 2)
            half.append((near[:, 0].max() - near[:, 0].min()) / 2 + puff * 0.7)
            tall.append(near[:, 1].max() + puff)
        from scipy.ndimage import gaussian_filter1d
        mid, half, tall = (gaussian_filter1d(np.array(a), 1.4, mode='nearest') for a in (mid, half, tall))

        def place(u, v):
            z = mix(back, front, v)
            k = np.interp(v, np.linspace(0, 1, 18), np.arange(18))
            m, w, t = (np.interp(k, np.arange(18), a) for a in (mid, half, tall))
            close = np.sqrt(np.clip(1 - (np.abs(2 * v - 1)) ** 7, 0, 1))  # round off heel and toe
            a = u * TAU - np.pi / 2
            c, s = np.cos(a), np.sin(a)
            e = 2 / square
            x = np.sign(c) * np.abs(c) ** e * w * close
            y = np.where(s > 0, np.abs(s) ** e, -np.abs(s) ** 0.4) * 0.5 + 0.5
            t = np.minimum(t, 0.105) * mix(0.55, 1, close)
            return np.stack([m - x, y * t, z], axis=-1)

        def skin(p):
            k = ramp(p[:, 2], b.heads['ball_l'][2] - 0.03, b.heads['ball_l'][2] + 0.03)
            return {'foot_l': 1 - k, 'ball_l': k}

        self.add(sheet('boot', material, place, 16, 14, flip=True, bone=skin, mirror=True, crease=60))
        self.add(sheet('sole', sole, lambda u, v: _sole(place, u, v), 18, 3, flip=True, bone=skin, mirror=True, crease=35))

        def shaft(u, v):
            y = mix(0.055, shaft_top, v)
            t = (b.heads['calf_l'][1] - y) / (b.heads['calf_l'][1] - b.heads['foot_l'][1])
            c = self.calf.centre(np.clip(t, 0, 0.98))
            r = self.calf.radius(-u * TAU + np.pi, np.clip(t, 0, 0.93)) + puff + 0.004 * np.sin(y * 150 + 2 * np.sin(u * TAU)) * ramp(v, 0.1, 0.3)
            p = c + r[..., None] * self.calf.ray(-u * TAU + np.pi)
            p[..., 1] = y
            return p

        self.add(sheet('shaft', material, shaft, 14, 5, bone=lambda p: {'foot_l': 1 - ramp(p[:, 1], 0.07, 0.14), 'calf_l': ramp(p[:, 1], 0.07, 0.14)}, mirror=True, crease=180))

    def plate(self, name, material, field, angles, span, offset, columns, rows, **options):
        """A plate over a limb or the torso. angles in degrees, offset(angle, t) in metres."""
        a0, a1 = np.radians(angles)

        def place(u, v):
            angle, t = mix(a0, a1, u), mix(span[0], span[1], v)
            return field.point(angle, t, offset(angle, t) if callable(offset) else offset)

        return sheet(name, material, place, columns, rows, **options)


def _sole(place, u, v):
    """A thin slab round the outline of the boot."""
    a = -u * TAU
    q = place(np.where(np.sin(a) >= 0, 0.25, 0.75), np.clip(0.5 - 0.5 * np.cos(a), 0.004, 0.996))
    out = q * [1, 0, 1]
    centre = place(np.array(0.0), np.array(0.5)) * [1, 0, 1]
    out = centre + (out - centre) * np.interp(v, [0, 0.34, 0.67, 1], [1.02, 1.05, 1.05, 0.98])[..., None]
    out[..., 1] = np.interp(v, [0, 0.34, 0.67, 1], [0.0, 0.003, 0.02, 0.024])
    return out


def ring_of(count, start=0.0, end=TAU):
    return start + (end - start) * np.arange(count) / count


def dome(name, material, centre, out, radii, *, up=(0, 1, 0), reach=1.75, columns=20, rows=9, shape=None, **options):
    """Part of an ellipsoid that bulges towards `out`; for knees, elbows and shoulders."""
    out = unit(out)
    up = unit(np.asarray(up, float) - np.dot(up, out) * out)
    side = np.cross(up, out)
    centre = np.asarray(centre, float)

    def place(u, v):
        a, b = u * TAU, mix(1e-3, reach, v)
        x, y, z = np.cos(a) * np.sin(b), np.sin(a) * np.sin(b), np.cos(b)
        grow = shape(a, b) if shape else 1.0
        grow = np.broadcast_to(grow, a.shape)
        return centre + (x * radii[0] * grow)[..., None] * side + (y * radii[1] * grow)[..., None] * up + (z * radii[2] * grow)[..., None] * out

    return sheet(name, material, place, columns, rows, flip=True, **options)


def set_in(part, origin, along, ahead):
    """Move a part modelled around the origin (y along the blade, x to the edge) into the hand."""
    turn = np.stack([ahead, along, np.cross(ahead, along)], axis=1)
    part.verts = np.asarray(origin) + part.verts @ turn.T
    return part


def tufts(name, material, points, normals, flow, rng, *, count=3, length=0.05, width=0.009, **options):
    """Fur: many thin locks that leave the skin and then fall with their own weight."""
    verts, faces, uv, param = [], [], [], []
    for p, n, f in zip(points, normals, flow):
        lean = rng.normal(0, 0.22, 3)
        for _ in range(count):
            d = unit(n * rng.uniform(0.5, 0.9) + f * rng.uniform(0.6, 1.0) + lean + rng.normal(0, 0.20, 3))
            side = unit(np.cross(d, n + rng.normal(0, 0.5, 3)))
            size = length * rng.uniform(0.6, 1.2)
            w = width * rng.uniform(0.7, 1.2)
            at = p + rng.normal(0, 0.007, 3)
            fall = np.array([0, -1.0, 0]) * size
            curl = side * size * rng.normal(0, 0.16)
            base = len(verts)
            middle = at + d * size * 0.55 + fall * 0.10 + curl * 0.3
            verts += [at - side * w * 0.8, at + side * w * 0.8, middle - side * w * 0.62, middle + side * w * 0.62, at + d * size * 0.9 + fall * 0.42 + curl]
            u = rng.integers(0, 8) * 0.014
            uv += [[u, 0], [u + 0.012, 0], [u + 0.001, 0.03], [u + 0.011, 0.03], [u + 0.006, 0.055]]
            param += [[0, 0], [1, 0], [0.1, 0.55], [0.9, 0.55], [0.5, 1]]
            lock = [(base, base + 1, base + 3, base + 2), (base + 2, base + 3, base + 4)]
            out = np.cross(verts[base + 1] - verts[base], middle - verts[base]) @ n
            faces += lock if out > 0 else [f[::-1] for f in lock]
    part = Part(name, material, verts, faces, uv, param, crease=180, **options)
    return part
