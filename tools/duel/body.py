"""The shared human body and skeleton, built from MakeHuman's CC0 data.

Reads only the data files of MPFB (base mesh, shape targets, rig and weights),
none of its program code. Units are metres, y up, z forward, +x is the left hand.
"""
import gzip
import json
from pathlib import Path

import numpy as np

HEIGHT = 1.86

# Shape of the pawn: young, athletic, long-legged. (target file, amount)
MACRO = 'universal-male-young-%smuscle-averageweight'
TARGETS = [
    ('macrodetails/caucasian-male-young', 0.6),
    ('macrodetails/african-male-young', 0.2),
    ('macrodetails/asian-male-young', 0.2),
    ('macrodetails/' + MACRO % 'average', 0.35),
    ('macrodetails/' + MACRO % 'max', 0.65),
    ('macrodetails/height/male-young-maxmuscle-averageweight-maxheight', 0.35),
    ('macrodetails/proportions/male-young-maxmuscle-averageweight-idealproportions', 0.9),
    ('chin/chin-width-incr', 0.25),
    ('chin/chin-bones-incr', 0.3),
    ('cheek/l-cheek-volume-decr', 0.35),
    ('cheek/r-cheek-volume-decr', 0.35),
    ('eyebrows/eyebrows-angle-down', 0.35),
]


def rotation(axis, angle):
    a = np.asarray(axis, float) / np.linalg.norm(axis)
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * (k @ k)


class Body:
    def __init__(self, data):
        data = Path(data)
        verts, uvs, faces, face_uvs, groups = [], [], [], [], []
        group = ''
        for line in (data / '3dobjs/base.obj').read_text().splitlines():
            parts = line.split()
            if not parts:
                continue
            if parts[0] == 'v':
                verts.append([float(x) for x in parts[1:4]])
            elif parts[0] == 'vt':
                uvs.append([float(x) for x in parts[1:3]])
            elif parts[0] == 'g':
                group = parts[1]
            elif parts[0] == 'f':
                corners = [c.split('/') for c in parts[1:]]
                faces.append([int(c[0]) - 1 for c in corners])
                face_uvs.append([int(c[1]) - 1 for c in corners])
                groups.append(group)
        self.verts = np.array(verts)
        self.uvs = np.array(uvs)
        for name, amount in TARGETS:
            self._target(data / f'targets/{name}.target.gz', amount)

        self.faces, self.face_uvs, self.groups = faces, face_uvs, groups
        skin = self.group_verts('body')
        low, high = self.verts[skin, 1].min(), self.verts[skin, 1].max()
        self.verts[:, 1] -= low
        self.verts *= HEIGHT / (high - low)

        self._rig(data / 'rigs/standard')

    def _target(self, path, amount):
        for line in gzip.open(path, 'rt'):
            if line.startswith('#') or not line.strip():
                continue
            i, x, y, z = line.split()
            self.verts[int(i)] += amount * np.array([float(x), float(y), float(z)])

    def group_faces(self, name):
        return [i for i, g in enumerate(self.groups) if g == name]

    def group_verts(self, name):
        return np.array(sorted({v for i in self.group_faces(name) for v in self.faces[i]}))

    def joint(self, name):
        return self.verts[self.group_verts(name)].mean(axis=0)

    def _rig(self, folder):
        rig = json.loads((folder / 'rig.game_engine.json').read_text())
        weights = json.loads((folder / 'weights.game_engine.json').read_text())
        assert weights['license'] == 'CC0'
        self.parents = {'root': None}
        self.heads = {'root': np.zeros(3)}
        self.tails = {}
        todo = [b for b in rig if b != 'Root']
        while todo:
            for bone in list(todo):
                parent = rig[bone]['parent'].replace('Root', 'root')
                if parent not in self.parents:
                    continue
                self.parents[bone] = parent
                self.heads[bone] = self.joint(rig[bone]['head']['cube_name'])
                self.tails[bone] = self.joint(rig[bone]['tail']['cube_name'])
                todo.remove(bone)
        self.bones = list(self.parents)
        self.weights = np.zeros((len(self.verts), len(self.bones)))
        for bone, pairs in weights['weights'].items():
            column = self.bones.index(bone.replace('Root', 'root'))
            for v, w in pairs:
                self.weights[v, column] = w
        total = self.weights.sum(axis=1, keepdims=True)
        self.weights = np.where(total > 0, self.weights / np.maximum(total, 1e-9), 0)

    def add_bone(self, name, parent, head, tail=None):
        self.parents[name] = parent
        self.heads[name] = np.asarray(head, float)
        self.tails[name] = np.asarray(tail if tail is not None else head, float)
        self.bones.append(name)
        self.weights = np.hstack([self.weights, np.zeros((len(self.weights), 1))])
