# Asset credits

| File | Made from | Author | License |
|---|---|---|---|
| `army.glb` | [KayKit: Adventurers Character Pack 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) | Kay Lousberg, [kaylousberg.com](https://www.kaylousberg.com) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `duel/ice.glb`, `duel/volcano.glb` | Body, skeleton and skin weights: [MakeHuman / MPFB 2](https://github.com/makehumancommunity/mpfb2) base mesh, body targets and game engine rig. Everything else: made for this project | MakeHuman community; this project | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) for the MakeHuman data |
| `beasts/rook-*.glb` | Nothing from outside: towers, dragons, skeletons, textures and movement were made for this project | This project | |
| `beasts/knight-*.glb` | The body under the rider's armour comes from MakeHuman (MPFB 2 base mesh, targets, rig, weights); horse, armour, cloth, weapons, textures and movement were made for this project | [MPFB 2](https://github.com/makehumancommunity/mpfb2) assets; the rest: this project | CC0 1.0 |
| `pieces/*.glb` | The same MakeHuman / MPFB 2 data with other body targets. Everything else: made for this project | MakeHuman community; this project | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) for the MakeHuman data |

## The chess pieces (`army.glb`)

The license was checked in the pack's own `LICENSE.txt`: "Creative Commons Zero, CC0 ...
free to use in personal, educational and commercial projects". Credit is not required.

Used from the pack: body parts, weapons, shields, the skeleton and 32 animation clips
(the dodge clips without the distance they travel, which the fights add themselves).
Made for this project: the crowns, mitre, tower helm, horse head and gown, and the
colours of both sides. `tools/build-army.mjs` rebuilds the file from the pack.

## The duel (`duel/`)

The license was checked in MPFB's own `LICENSE.md` and `LICENSE.ASSETS.md`: the program is
GPLv3, its assets are CC0. Only these assets are used (base mesh, targets, rig, weights). None
of the program's code is used or copied. The base mesh and the weight file also say CC0 themselves.

Made for this project: every piece of armour, cloth, helmet, weapon and emblem, all textures
(painted and baked by the scripts), the arena, the effects and all movement. The duel uses no
animation clips: its key poses are written in `src/duel/choreography.js`. Sounds are the game's own.

To rebuild (Python with `bpy`, `numpy`, `scipy` and `pillow`, and a copy of MPFB 2):

    python tools/duel/build.py <mpfb2>/src/mpfb/data ice
    python tools/duel/build.py <mpfb2>/src/mpfb/data volcano

## The rook and the knight (`beasts/`)

The rooks use no outside files. `tools/duel/rook.py` builds the towers and sculpts both dragons
from their own skeletons, `tools/duel/skins.py` paints them. The designs are our own: the towers
follow plain castle building and basalt columns, the animals follow the bones of lizards, bats and
birds of prey. All movement is written in `src/beasts/`; there are no animation clips.

The knights' horses are sculpted from their own skeleton in `tools/duel/steed.py`, after the anatomy
of real horses. The rider's body uses the same CC0 assets of MPFB 2 as the duel; the barding, helms,
lances, shields and the armour (`tools/duel/knight.py`) are our own. No reference pictures were used.

To rebuild (Python with `bpy`, `numpy`, `scipy` and `pillow`); add `light` for the board version:

    python tools/duel/beast.py rook ice
    python tools/duel/beast.py rook volcano light
    python tools/duel/beast.py knight ice <mpfb2>/src/mpfb/data
    python tools/duel/beast.py knight volcano <mpfb2>/src/mpfb/data light

## The higher ranks (`pieces/`)

King, queen and bishop of both armies, and light versions of all pieces for the board. The only
outside source is the CC0 MakeHuman data named above: base mesh, body and face targets, rig and
weights. Costumes, crowns, weapons, emblems, signs, textures, spells and all movement (idle, walk,
attack and death in `src/pieces/motions/`) are original work for this project. They come from the
themes of ice and volcano and from general historical armour and dress, not from any other work.
No animation clips are used.

To rebuild, with the same tools (`ice` or `volcano`; `king`, `queen` or `bishop`):

    python tools/duel/build.py <mpfb2>/src/mpfb/data ice-king
    python tools/duel/build.py <mpfb2>/src/mpfb/data ice-king-light
    python tools/duel/build.py <mpfb2>/src/mpfb/data ice-pawn-light
