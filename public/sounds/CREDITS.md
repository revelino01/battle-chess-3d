# Sound credits

Except for the two at the end, all sound effects are recorded CC0 audio files from [Kenney](https://kenney.nl/assets), converted to mono 44.1 kHz MP3 (with silence trimming, short anti-click fades, and peak normalization) so Chrome, Firefox, and Safari all decode them reliably.

The `License.txt` inside each downloaded pack confirms **Creative Commons Zero (CC0 1.0)** (`http://creativecommons.org/publicdomain/zero/1.0/`): free to use in personal, educational, and commercial projects; credit is appreciated but not mandatory.

| Output file | Sound name | Source pack | Original file | Author | License |
|---|---|---|---|---|---|
| `step-1.mp3` | `step` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/footstep_wood_000.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `step-2.mp3` | `step` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/footstep_wood_001.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `step-3.mp3` | `step` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/footstep_wood_002.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `swing.mp3` | `swing` | [RPG Audio](https://kenney.nl/assets/rpg-audio) | `Audio/cloth2.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `clash-1.mp3` | `clash` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/impactMetal_light_000.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `clash-2.mp3` | `clash` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/impactMetal_medium_000.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `clash-3.mp3` | `clash` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/impactPlate_medium_000.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `hit-1.mp3` | `hit` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/impactPunch_medium_000.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `hit-2.mp3` | `hit` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/impactPunch_medium_001.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `hit-3.mp3` | `hit` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/impactPunch_medium_002.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `heavy.mp3` | `heavy` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/impactPunch_heavy_000.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `magic.mp3` | `magic` | [Interface Sounds (1.0)](https://kenney.nl/assets/interface-sounds) | `Audio/maximize_005.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `blast.mp3` | `blast` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/impactGlass_heavy_001.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `fall.mp3` | `fall` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/impactSoft_heavy_000.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `move.mp3` | `move` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/impactWood_light_000.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `select.mp3` | `select` | [Interface Sounds (1.0)](https://kenney.nl/assets/interface-sounds) | `Audio/select_002.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `check.mp3` | `check` | [Impact Sounds (1.0)](https://kenney.nl/assets/impact-sounds) | `Audio/impactBell_heavy_000.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `end.mp3` | `end` | [Interface Sounds (1.0)](https://kenney.nl/assets/interface-sounds) | `Audio/confirmation_001.ogg` | Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

`check.mp3` was trimmed to 1.05 s with a 0.12 s fade-out.

## Made for this game

These use no recordings. `tools/sound/meteor.py` calculates them from noise and sine waves (numpy, then ffmpeg for the MP3).
They are our own work, released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) as well.

| Output file | Sound name | What it is |
|---|---|---|
| `rumble.mp3` | `rumble` | the meteor coming down |
| `impact.mp3` | `impact` | the meteor landing |
