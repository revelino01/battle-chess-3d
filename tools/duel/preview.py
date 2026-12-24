"""Quick Cycles pictures of plain meshes, only for looking at work in progress."""
import math

import bpy
import numpy as np


def to_blender(v):
    v = np.asarray(v)
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], axis=1)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import addon_utils
    addon_utils.enable('cycles', default_set=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    return scene


def add_mesh(name, verts, faces, smooth=True, material=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(to_blender(verts).tolist(), [], [list(map(int, f)) for f in faces])
    if smooth:
        mesh.shade_smooth()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if material:
        mesh.materials.append(material)
    return obj


def shoot(path, views, size=(500, 900), samples=24, strength=1.0):
    """views: list of (target xyz, distance, yaw degrees, pitch degrees, lens)."""
    from PIL import Image
    scene = bpy.context.scene
    if 'cam' not in bpy.data.objects:
        world = bpy.data.worlds.new('w')
        scene.world = world
        world.use_nodes = True
        world.node_tree.nodes['Background'].inputs[0].default_value = (0.35, 0.4, 0.5, 1)
        world.node_tree.nodes['Background'].inputs[1].default_value = 0.6
        for name, energy, at in (('key', 260, (-2.5, -3, 3.6)), ('rim', 320, (2.5, 3, 3.0)), ('fill', 60, (3, -3, 1.0))):
            light = bpy.data.lights.new(name, 'AREA')
            light.energy = energy * strength
            light.size = 1.6
            o = bpy.data.objects.new(name, light)
            o.location = at
            scene.collection.objects.link(o)
            c = o.constraints.new('TRACK_TO')
            empty = bpy.data.objects.get('mid') or bpy.data.objects.new('mid', None)
            empty.location = (0, 0, 1)
            if empty.name not in scene.collection.objects:
                scene.collection.objects.link(empty)
            c.target = empty
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
        scene.collection.objects.link(cam)
        scene.camera = cam
    cam = bpy.data.objects['cam']
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'Standard'
    shots = []
    for i, (target, distance, yaw, pitch, lens) in enumerate(views):
        y, p = math.radians(yaw), math.radians(pitch)
        t = np.array([target[0], -target[2], target[1]])
        d = np.array([math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p)])
        cam.location = t + d * distance
        cam.rotation_euler = (math.pi / 2 - p, 0, y)
        cam.data.lens = lens
        scene.render.filepath = f'{path}.{i}.png'
        bpy.ops.render.render(write_still=True)
        shots.append(Image.open(scene.render.filepath).convert('RGB'))
    sheet = Image.new('RGB', (sum(s.width for s in shots), size[1]))
    x = 0
    for s in shots:
        sheet.paste(s, (x, 0))
        x += s.width
    sheet.save(path)
