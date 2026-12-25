# Sound and music credits

All audio files are shipped as mono MP3 (44.1 kHz for sound effects, 32 kHz MPEG-1 Layer III for ambient music) so Chrome, Firefox, and Safari decode them reliably.

Recorded source clips are preserved in `tools/sound/sources/` and come from [Kenney](https://kenney.nl/assets) under **Creative Commons Zero (CC0 1.0)** (`http://creativecommons.org/publicdomain/zero/1.0/`). The `License.txt` inside each downloaded Kenney pack confirmed CC0 1.0 when those clips were added to this repository. No audio is taken from any game, film, or existing music.

`tools/sound/build_sfx.py` builds every sound effect in `public/sounds/` by layering those CC0 recordings with original synthesis (modal steel resonances, stone/armour foley, air sweeps, bow/crossbow mechanics, quake, lava, ice, and short stone-hall reflections) and normalizing loudness with MP3 overshoot headroom.

`tools/sound/music.py` composes and renders `public/music/ambient.mp3` entirely from scratch in Python (numpy + scipy).

## Sound effects (`public/sounds/`)

| Output file(s) | Sound name | Source & processing | Author | License |
|---|---|---|---|---|
| `step-1.mp3` .. `step-4.mp3` | `step` | Layered Kenney `Impact Sounds (1.0)` `Audio/footstep_wood_000..002.ogg` + original synthesized stone heel thud, grit crunch, greave/chainmail clink, and short stone room tail | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `swing-1.mp3` .. `swing-4.mp3` | `swing` | Layered Kenney `RPG Audio` `Audio/cloth2.ogg` + original synthesized Doppler air sweep, blade-edge whistle, and arm rush | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `clash-1.mp3` .. `clash-4.mp3` | `clash` | Layered Kenney `Impact Sounds (1.0)` `Audio/impactMetal_light_000.ogg`, `impactMetal_medium_000.ogg`, `impactPlate_medium_000.ogg` + original synthesized inharmonic steel modal bank, spark transient, blade scrape, and room tail | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `hit-1.mp3` .. `hit-4.mp3` | `hit` | Layered Kenney `Impact Sounds (1.0)` `Audio/impactPunch_medium_000..002.ogg` + original synthesized body thump, armour bite, crunch, and brief plate ring | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `heavy-1.mp3` .. `heavy-4.mp3` | `heavy` | Layered Kenney `Impact Sounds (1.0)` `Audio/impactPunch_heavy_000.ogg` + original synthesized sub slam, crunch, forged-iron clang, grit chips, and vaulted room tail | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `magic.mp3` | `magic` | Layered Kenney `Interface Sounds (1.0)` `Audio/maximize_005.ogg` + original synthesized open-fifth swell, airy mist, and rune chimes | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `blast.mp3` | `blast` | Layered Kenney `Impact Sounds (1.0)` `Audio/impactGlass_heavy_001.ogg` + original synthesized concussive boom, snap transient, air burst, and shard sparkles | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `fall.mp3` | `fall` | Layered Kenney `Impact Sounds (1.0)` `Audio/impactSoft_heavy_000.ogg` + original synthesized armoured torso drop, secondary bounce, and plate/chain clatter | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `move.mp3` | `move` | Layered Kenney `Impact Sounds (1.0)` `Audio/impactWood_light_000.ogg` + original synthesized stone piece thock and marble click | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `select.mp3` | `select` | Layered Kenney `Interface Sounds (1.0)` `Audio/select_002.ogg` + original synthesized soft crystalline tick | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `check.mp3` | `check` | Layered Kenney `Impact Sounds (1.0)` `Audio/impactBell_heavy_000.ogg` + original synthesized deep bronze war-bell partial stack | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `end.mp3` | `end` | Layered Kenney `Interface Sounds (1.0)` `Audio/confirmation_001.ogg` + original synthesized solemn dual-bell cadence | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `rumble.mp3` | `rumble` | Original synthesis only (`tools/sound/build_sfx.py`, evolved from `tools/sound/meteor.py`) | Battle Chess 3D | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `impact.mp3` | `impact` | Original synthesis only (`tools/sound/build_sfx.py`, evolved from `tools/sound/meteor.py`) | Battle Chess 3D | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `draw.mp3` | `draw` | Original synthesis only (`tools/sound/build_sfx.py`): wood stave creak, bowstring stretch, leather pull, tension hum | Battle Chess 3D | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `loose.mp3` | `loose` | Original synthesis only (`tools/sound/build_sfx.py`): taut string twang, riser thump, arrow air whip | Battle Chess 3D | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `bolt-1.mp3` .. `bolt-3.mp3` | `bolt` | Original synthesis only (`tools/sound/build_sfx.py`): mechanical latch click, crisp steel-prod snap, tight air zip | Battle Chess 3D | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `pierce.mp3` | `pierce` | Original synthesis only (`tools/sound/build_sfx.py`): steel tip entry, thwack, quivering arrow shaft buzz, armour chip | Battle Chess 3D | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `cleave.mp3` | `cleave` | Original synthesis only (`tools/sound/build_sfx.py`): deep greatsword wind shear and resonant steel blade hum | Battle Chess 3D | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `quake.mp3` | `quake` | Original synthesis only (`tools/sound/build_sfx.py`): tectonic rumble, rock-shear cracks, grinding plates, falling stones | Battle Chess 3D | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `erupt.mp3` | `erupt` | Original synthesis only (`tools/sound/build_sfx.py`): pressurized magma boom, roaring steam/ash jet, viscous lava bubbles | Battle Chess 3D | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `freeze.mp3` | `freeze` | Original synthesis only (`tools/sound/build_sfx.py`): rising crystalline crackle, harmonic ice bloom, frost snap | Battle Chess 3D | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `shatter.mp3` | `shatter` | Layered Kenney `Impact Sounds (1.0)` `Audio/impactGlass_heavy_001.ogg` + original synthesized brittle fracture crack, sub drop, glittering ice shard cascade, and frost mist | Kenney + Battle Chess 3D (original synthesis) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

## Background music (`public/music/`)

| Output file | Description | Source | Author | License |
|---|---|---|---|---|
| `ambient.mp3` | Original 115.2 s seamless dark-fantasy ambient loop (low harmonic drone, slow bowed pads, sparse darkened plucked notes, distant veiled bells, circular vaulted-hall reverb; wrapped with 0.36 s frame-aligned lead/trail padding for gapless Web Audio looping) | Original composition synthesized from scratch in `tools/sound/music.py` | Battle Chess 3D | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
