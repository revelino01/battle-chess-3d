"""Builds public/assets/beasts/<piece>-<army>.glb and its light version.

    python tools/duel/beast.py rook ice [size]            the rook with its dragon
    python tools/duel/beast.py rook ice light [size]      the same for the board
    python tools/duel/beast.py knight ice <mpfb2>/src/mpfb/data [light] [size]

Uses the same steps as build.py: flatten, lay out, bake, export.
"""
import importlib
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import build  # noqa: E402
import numpy as np  # noqa: E402
import ornaments  # noqa: E402
from preview import reset  # noqa: E402
from shade import Shader  # noqa: E402
from skins import ALL  # noqa: E402

OUT = HERE.parent.parent / 'public/assets/beasts'


def main():
    piece, army, *rest = sys.argv[1:]
    light = 'light' in rest
    size = next((int(r) for r in rest if r.isdigit()), 448 if light else 2048)
    data_dir = next((r for r in rest if '/' in r), None)
    reset()
    model = importlib.import_module(piece).build(army, light=light, data=data_dir)
    model.fill_weights()
    parts = model.parts
    print(f'{piece} {army}: {sum(p.triangles for p in parts)} triangles, {len(model.bones)} bones', flush=True)
    for name in sorted({p.name for p in parts}):
        print(f'   {name}: {sum(p.triangles for p in parts if p.name == name)}')
    data, owner = build.flatten(parts)
    with tempfile.TemporaryDirectory() as folder:
        looks = sorted({(p.material, p.ornament) for p in parts}, key=str)
        shaders = [ALL[army][m](Shader(f'{m}-{o}', ornaments.draw(o, folder) if o else None)) for m, o in looks]
        slots = np.array([looks.index((p.material, p.ornament)) for p in parts])
        obj = build.to_mesh(piece, data, slots, owner)
        half = np.array([p.mirror for p in parts])[owner]
        shade = build.to_mesh('other-half', {k: v[np.repeat(half, 3)] for k, v in data.items()}, slots, owner[half], flip=True) if half.any() else None
        for o in (obj, shade):
            for shader in shaders if o else ():
                o.data.materials.append(shader.material)
        atlas = build.lay_out(obj, parts, owner, 3 / size)
        pictures = build.bake(obj, shaders, size, 16)
    data['uv'] = atlas
    if half.any():
        other = build.mirrored(data, owner, parts, model.bones)
        data = {k: np.concatenate([v, other[k]]) for k, v in data.items()}
    name = f'{piece}-{army}' + ('-light' if light else '')
    path = OUT / f'{name}.glb'
    build.export(path, model, data, pictures, name, (68, 72, 74, 70) if light else (82, 86, 88, 84))


if __name__ == '__main__':
    main()
