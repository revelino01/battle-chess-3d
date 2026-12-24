"""Builds the fighters: public/assets/duel/<army>.glb and public/assets/pieces/*.glb.

    pip install bpy numpy scipy pillow            (Blender as a Python module)
    git clone --depth 1 https://github.com/makehumancommunity/mpfb2 <dir>
    python tools/duel/build.py <dir>/src/mpfb/data ice [size]
    python tools/duel/build.py <dir>/src/mpfb/data volcano [size]
    python tools/duel/build.py <dir>/src/mpfb/data ice-king [size]       (or -queen, -bishop)
    python tools/duel/build.py <dir>/src/mpfb/data ice-king-light [size] (or -pawn-light)

Geometry, skin weights and textures all come from this folder and the CC0 body.
"""
import importlib
import json
import struct
import sys
import tempfile
import time
from io import BytesIO
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from PIL import Image, ImageFilter  # noqa: E402

import ornaments  # noqa: E402
from body import Body  # noqa: E402
from light import simplify  # noqa: E402
from mesh import corner_normals  # noqa: E402
from preview import reset, to_blender  # noqa: E402
from rig import helper_bones  # noqa: E402
from shade import MATERIALS, Shader  # noqa: E402

OUT = HERE.parent.parent / 'public/assets'


def flatten(parts):
    """All parts as one list of triangles with data for each corner."""
    keys = ('position', 'normal', 'uv', 'param', 'weights')
    data = {k: [] for k in keys}
    owner = []
    for index, part in enumerate(parts):
        normals = corner_normals(part)
        for f, rows in zip(part.faces, normals):
            for i in range(1, len(f) - 1):
                for c in (0, i, i + 1):
                    v = f[c]
                    data['position'].append(part.verts[v])
                    data['normal'].append(rows[c])
                    data['uv'].append(part.uv[v])
                    data['param'].append(part.param[v])
                    data['weights'].append(part.weights[v])
                owner.append(index)
    data, owner = {k: np.array(v) for k, v in data.items()}, np.array(owner)
    # Slivers with two corners in one place confuse Blender, and nobody sees them.
    p = np.round(data['position'], 5).reshape(-1, 3, 3)
    good = ~((p[:, 0] == p[:, 1]).all(1) | (p[:, 1] == p[:, 2]).all(1) | (p[:, 2] == p[:, 0]).all(1))
    return {k: v[np.repeat(good, 3)] for k, v in data.items()}, owner[good]


def to_mesh(name, data, slots, owner, flip=False):
    position = data['position'] * [-1, 1, 1] if flip else data['position']
    count = len(position)
    order = np.arange(count).reshape(-1, 3)
    if flip:
        order = order[:, ::-1]
    # Shared points, so that edge wear and rounded edges see connected faces.
    _, first, shared = np.unique(np.round(position, 5), axis=0, return_index=True, return_inverse=True)
    shared = shared.reshape(-1)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(to_blender(position[first]).tolist(), [], shared[order].tolist())
    corner = order.reshape(-1)
    for layer in ('atlas', 'param', 'metric'):
        uv = mesh.uv_layers.new(name=layer)
        uv.data.foreach_set('uv', data['param' if layer == 'param' else 'uv'][corner].astype(np.float32).reshape(-1))
    mesh.polygons.foreach_set('material_index', slots[owner])
    normals = data['normal'] * ([-1, 1, 1] if flip else [1, 1, 1])
    mesh.normals_split_custom_set(to_blender(normals[corner]).tolist())
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def lay_out(obj, parts, owner, margin):
    """Give every surface its own place in the atlas, at an even level of detail."""
    mesh = obj.data
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mesh.uv_layers.active = mesh.uv_layers['atlas']
    loose = np.array([p.unwrap for p in parts])[owner]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='FACE')
    bpy.ops.object.mode_set(mode='OBJECT')
    mesh.polygons.foreach_set('select', loose)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.smart_project(angle_limit=np.radians(50), island_margin=0)
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    layer = mesh.uv_layers['atlas']
    uv = np.zeros(len(mesh.loops) * 2, np.float32)
    layer.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2) * np.repeat(np.array([p.density for p in parts])[owner], 3)[:, None]
    layer.data.foreach_set('uv', uv.reshape(-1).astype(np.float32))
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=margin, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    out = np.zeros(len(mesh.loops) * 2, np.float32)
    mesh.uv_layers['atlas'].data.foreach_get('uv', out)
    return out.reshape(-1, 2)


def bake(obj, shaders, size, samples, sources=()):
    """Bake the materials of obj, or those of the detailed `sources` onto a simple obj."""
    scene = bpy.context.scene
    if sources:
        scene.render.bake.use_selected_to_active = True
        scene.render.bake.cage_extrusion = 0.030
        scene.render.bake.max_ray_distance = 0.075
    scene.cycles.samples = samples
    scene.render.bake.margin = max(3, size // 256)
    scene.render.bake.use_clear = True
    pictures = {}
    for name in ('color', 'orm', 'glow', 'normal'):
        begin = time.time()
        image = bpy.data.images.new(name, size, size, float_buffer=False, is_data=name != 'color')
        if name in ('color', 'glow'):
            image.colorspace_settings.name = 'sRGB'
        else:
            image.colorspace_settings.name = 'Non-Color'
        if name == 'normal':
            image.generated_color = (0.5, 0.5, 1, 1)
        for shader in shaders:
            shader.use(name, image)
        bpy.context.view_layer.objects.active = obj
        for o in bpy.context.selected_objects:
            o.select_set(False)
        obj.select_set(True)
        for source in sources:
            source.select_set(True)
        if name == 'normal':
            bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', uv_layer='atlas')
        else:
            bpy.ops.object.bake(type='EMIT', uv_layer='atlas')
        pixels = np.zeros(size * size * 4, np.float32)
        image.pixels.foreach_get(pixels)
        rgb = np.clip(pixels.reshape(size, size, 4)[::-1, :, :3], 0, 1)
        pictures[name] = Image.fromarray((rgb * 255 + 0.5).astype(np.uint8), 'RGB')
        print(f'  {name}: {time.time() - begin:.0f} s', flush=True)
    return pictures


# ---------- glTF ----------

class Glb:
    TYPES = {np.dtype('float32'): 5126, np.dtype('uint16'): 5123, np.dtype('uint32'): 5125, np.dtype('uint8'): 5121, np.dtype('int16'): 5122, np.dtype('int8'): 5120}

    def __init__(self):
        self.blob = bytearray()
        self.json = {'asset': {'version': '2.0', 'generator': 'battle-chess-3d tools/duel/build.py'}, 'scene': 0, 'scenes': [{'nodes': []}],
                     'nodes': [], 'meshes': [], 'skins': [], 'accessors': [], 'bufferViews': [], 'materials': [], 'textures': [], 'images': [],
                     'samplers': [{'magFilter': 9729, 'minFilter': 9987}], 'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp']}

    def view(self, data, **extra):
        self.blob += b'\0' * (-len(self.blob) % 4)
        self.json['bufferViews'].append({'buffer': 0, 'byteOffset': len(self.blob), 'byteLength': len(data), **extra})
        self.blob += data
        return len(self.json['bufferViews']) - 1

    def accessor(self, array, kind, target=None, normalized=False, limits=False):
        array = np.ascontiguousarray(array)
        flat = array.reshape(len(array), -1)
        entry = {'componentType': self.TYPES[array.dtype], 'count': len(array), 'type': kind}
        stride = flat.shape[1] * array.dtype.itemsize
        extra = {'target': target} if target else {}
        if target == 34962 and stride % 4:
            flat = np.hstack([flat, np.zeros((len(flat), (4 - stride % 4) // array.dtype.itemsize), array.dtype)])
            extra['byteStride'] = stride + 4 - stride % 4
        entry['bufferView'] = self.view(np.ascontiguousarray(flat).tobytes(), **extra)
        if normalized:
            entry['normalized'] = True
        if limits:
            entry['min'], entry['max'] = array.min(axis=0).tolist(), array.max(axis=0).tolist()
        self.json['accessors'].append(entry)
        return len(self.json['accessors']) - 1

    def texture(self, picture, quality):
        out = BytesIO()
        picture.save(out, 'WEBP', quality=quality, method=6)
        self.json['images'].append({'mimeType': 'image/webp', 'bufferView': self.view(out.getvalue())})
        self.json['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(self.json['images']) - 1}}})
        print(f'  texture {picture.size[0]}: {len(out.getvalue()) / 1024:.0f} KiB')
        return {'index': len(self.json['textures']) - 1}

    def save(self, path):
        self.json['buffers'] = [{'byteLength': len(self.blob)}]
        text = json.dumps(self.json, separators=(',', ':')).encode()
        text += b' ' * (-len(text) % 4)
        self.blob += b'\0' * (-len(self.blob) % 4)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(self.blob)) + struct.pack('<I4s', len(text), b'JSON') + text
                         + struct.pack('<I4s', len(self.blob), b'BIN\0') + self.blob)


def export(path, body, data, pictures, name, quality=(82, 86, 88, 84)):
    glb = Glb()
    out = glb.json
    index = {b: i + 1 for i, b in enumerate(body.bones)}
    out['nodes'].append({'name': name, 'mesh': 0, 'skin': 0})
    for bone in body.bones:
        parent = body.parents[bone]
        at = body.heads[bone] - (body.heads[parent] if parent else 0)
        node = {'name': bone, 'translation': [round(float(x), 6) for x in at]}
        kids = [index[b] for b in body.bones if body.parents[b] == bone]
        if kids:
            node['children'] = kids
        if bone in body.tails:
            node['extras'] = {'tail': [round(float(x), 6) for x in body.tails[bone] - body.heads[bone]]}
        if bone in getattr(body, 'extras', {}):
            node.setdefault('extras', {}).update(body.extras[bone])
        out['nodes'].append(node)
    out['scenes'][0]['nodes'] = [0, index['root']]
    inverse = np.tile(np.eye(4, dtype=np.float32), (len(body.bones), 1, 1))
    for i, bone in enumerate(body.bones):
        inverse[i, 3, :3] = -body.heads[bone]  # column-major
    out['skins'].append({'joints': [index[b] for b in body.bones], 'skeleton': index['root'],
                         'inverseBindMatrices': glb.accessor(inverse.reshape(-1, 16), 'MAT4')})

    # Four bones for each vertex.
    weights = data['weights']
    joints = np.argsort(-weights, axis=1)[:, :4]
    w = np.take_along_axis(weights, joints, axis=1)
    w = w / w.sum(axis=1, keepdims=True)
    w8 = np.round(w * 255).astype(int)
    w8[:, 0] += 255 - w8.sum(axis=1)
    joints[w8 == 0] = 0
    uv = data['uv'].copy()
    uv[:, 1] = 1 - uv[:, 1]
    table = np.hstack([np.round(data['position'], 5), np.round(data['normal'], 3), np.round(uv, 5), joints, w8])
    _, first, triangles = np.unique(table, axis=0, return_index=True, return_inverse=True)
    triangles = triangles.reshape(-1)
    order = np.full(len(first), -1)  # keep the order of first use, which suits the vertex cache
    rank = 0
    for t in triangles:
        if order[t] < 0:
            order[t] = rank
            rank += 1
    pick = np.empty(len(first), int)
    pick[order] = first
    triangles = order[triangles]
    normal = np.round(data['normal'][pick] * 127).astype(np.int8)
    out['meshes'].append({'name': name, 'primitives': [{
        'material': 0, 'indices': glb.accessor(triangles.astype(np.uint16 if len(pick) < 65536 else np.uint32), 'SCALAR', 34963),
        'attributes': {
            'POSITION': glb.accessor(data['position'][pick].astype(np.float32), 'VEC3', 34962, limits=True),
            'NORMAL': glb.accessor(normal, 'VEC3', 34962, normalized=True),
            'TEXCOORD_0': glb.accessor(np.round(np.clip(uv[pick], 0, 1) * 65535).astype(np.uint16), 'VEC2', 34962, normalized=True),
            'JOINTS_0': glb.accessor(joints[pick].astype(np.uint8), 'VEC4', 34962),
            'WEIGHTS_0': glb.accessor(w8[pick].astype(np.uint8), 'VEC4', 34962, normalized=True),
        }}]})
    if 'KHR_mesh_quantization' not in out['extensionsUsed']:
        out['extensionsUsed'].append('KHR_mesh_quantization')
        out['extensionsRequired'].append('KHR_mesh_quantization')
    orm = glb.texture(pictures['orm'], quality[0])
    out['materials'].append({
        'name': name, 'doubleSided': True,
        'pbrMetallicRoughness': {'baseColorTexture': glb.texture(pictures['color'], quality[1]), 'metallicRoughnessTexture': orm},
        'occlusionTexture': orm, 'normalTexture': glb.texture(pictures['normal'], quality[2]),
        'emissiveTexture': glb.texture(pictures['glow'], quality[3]), 'emissiveFactor': [1, 1, 1],
    })
    glb.save(path)
    print(f'{path.name}: {len(triangles) // 3} triangles, {len(pick)} vertices, {path.stat().st_size / 1024:.0f} KiB')


def mirrored(data, owner, parts, bones):
    """The other half: same texture, bones of the other side."""
    mask = np.array([p.mirror for p in parts])[owner]
    corner = np.repeat(mask, 3)
    other = {}
    for key, value in data.items():
        v = value[corner].reshape(-1, 3, value.shape[1])[:, ::-1].reshape(-1, value.shape[1]).copy()
        other[key] = v
    other['position'][:, 0] *= -1
    other['normal'][:, 0] *= -1
    swap = [bones.index(b[:-2] + ('_r' if b.endswith('_l') else '_l')) if b[-2:] in ('_l', '_r') else i for i, b in enumerate(bones)]
    other['weights'] = other['weights'][:, swap]
    return other


def dress(army, piece, body):
    if piece == 'pawn':
        return importlib.import_module(army).build(body)
    return getattr(importlib.import_module(piece), f'build_{army}')(body)


def paint(parts, army, folder):
    """One shader for each material and ornament, and which part uses which."""
    looks = sorted({(p.material, p.ornament) for p in parts}, key=str)
    shaders = []
    for material, ornament in looks:
        picture = ornaments.draw(ornament, folder) if ornament else None
        shaders.append(MATERIALS[army][material](Shader(f'{material}-{ornament}', picture)))
    return shaders, np.array([looks.index((p.material, p.ornament)) for p in parts])


def both_halves(name, parts, shaders, slots, data, owner):
    """The modelled half, which gets the texture, and its mirror image."""
    obj = to_mesh(name, data, slots, owner)
    half = np.array([p.mirror for p in parts])[owner]
    keep = np.repeat(half, 3)
    shade = to_mesh('other-half', {k: v[keep] for k, v in data.items()}, slots, owner[half], flip=True)
    for o in (obj, shade):
        for shader in shaders:
            o.data.materials.append(shader.material)
    return obj, shade


def main():
    data_dir, name = sys.argv[1], sys.argv[2]
    army, *rest = name.split('-')
    light = 'light' in rest
    piece = next((r for r in rest if r != 'light'), 'pawn')
    size = int(sys.argv[3]) if len(sys.argv) > 3 else (512 if light else 2048)
    samples = 16 if size >= 2048 or light else 6
    reset()
    body = Body(data_dir, piece)
    helper_bones(body)
    outfit = dress(army, piece, body)
    outfit.fill_weights()
    parts = outfit.parts
    data, owner = flatten(parts)

    with tempfile.TemporaryDirectory() as folder:
        shaders, slots = paint(parts, army, folder)
        obj, shade = both_halves('pawn', parts, shaders, slots, data, owner)
        if light:
            detailed = (obj, shade)
            parts = simplify(parts)
            data, owner = flatten(parts)
            plain = Shader('plain')
            plain.finish((0, 0, 0), 0.0, 1.0)
            obj = to_mesh('light', data, np.zeros(len(parts), int), owner)
            obj.data.materials.append(plain.material)
            atlas = lay_out(obj, parts, owner, 2.5 / size)
            pictures = bake(obj, [plain, *shaders], size, samples, detailed)
        else:
            atlas = lay_out(obj, parts, owner, 3 / size)
            pictures = bake(obj, shaders, size, samples)

    data['uv'] = atlas
    other = mirrored(data, owner, parts, body.bones)
    data = {k: np.concatenate([v, other[k]]) for k, v in data.items()}
    path = OUT / (f'duel/{name}.glb' if name == army else f'pieces/{name}.glb')
    export(path, body, data, pictures, name, (44, 56, 54, 56) if light else (82, 86, 88, 84))


if __name__ == '__main__':
    main()
