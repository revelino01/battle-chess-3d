# Battle Chess 3D: design

## Intent
Chess on a 3D board where each capture plays a short fight. Chess rules decide
the winner; the fight is only a show. Public, free static site (Cloudflare Pages).

## The game
- Two players on one screen, or one player against the computer. Full chess rules.
- Ice plays White, Volcano plays Black. All designs are our own work.
- Every piece can take every other piece in a real fight (see Captures).
- Fights can be skipped, and a fast mode shortens them.

Not in this version: online play, accounts. The first, cartoon version is on the branch `cartoon-pieces`.

## Approaches considered
- **Three.js (picked):** light, loads fast, enough for pre-made clips.
- Babylon.js: more built in, larger download.
- Unity/Godot web export: heavy downloads, weaker on phones.

## Constraints
- Static output only: `npm run build` writes `dist/`.
- Every shipped file under 25 MiB (Cloudflare Pages limit); aim for under 500 kB per light model and 4 MB per detailed one.
- Only assets whose license allows redistribution in a public repo (prefer CC0).
  Record source and license in `public/assets/CREDITS.md`. No Mixamo files.
- Plain JavaScript ES modules, Vite, Three.js, chess.js. LF line endings.

## Ownership
| Area | Owner |
|---|---|
| `src/core/**`, `src/main.js`, `index.html`, `src/style.css`, `tests/core/**` | core |
| `src/core/sound.js`, `public/sounds/**` | core |
| `src/fights/**`, `src/models/**`, `public/assets/**`, `tools/**`, `tests/fights/**`, `tests/models/**` | fights |
| `src/duel/**`, `src/pieces/**`, `src/beasts/**` and their pages and tests | the models, their movement and the demo pages; the game uses them too |
| `docs/DESIGN.md`, `package.json`, `vite.config.js` | shared: change only when necessary |

## Board coordinates
- One unit per square. Board centred on the origin, playing surface at y = 0.
- File a..h maps to x = -3.5..3.5. Rank 1..8 maps to z = 3.5..-3.5.
- a1 = (-3.5, 0, 3.5), h8 = (3.5, 0, -3.5). White faces -z, black faces +z.
- Piece origin is at the centre of its base. At rest a piece stays inside its square.
- Sizes: `src/pieces/sizes.js` is the only place that sets them. The king is 1.41 squares tall and the
  others a share of him, on the board, in fights and on `pieces.html`:

  | Piece | Share of the king | Squares |
  |---|---|---|
  | king | 100 % | 1.41 |
  | queen | 94 % | 1.33 |
  | rook (the widest) | 90 % | 1.27 |
  | knight with rider | 88 % | 1.24 |
  | bishop | 82 % | 1.16 |
  | pawn | 65 % | 0.92 |

  Crowns, hoods and the dragon's head count; banners, haloes, weapons and wings do not. `HEIGHT` in
  `fighters.js` has the height with all of that, for the camera. After changing a model, measure it and
  update `STANDING`; `tests/fights/sizes.test.js` checks the result.
- Seen from far away a rank is known by its outline and by one clue in a place of its own. Keep both when
  you change a model; `tests/pieces/clues.test.js` checks the places.

  | Piece | Outline | Clue |
  |---|---|---|
  | king | wide and square, mantle, low broad crown | a banner on a pole, beside his head on his left |
  | queen | slim above a round trailing gown, tall thin crown | a half circle of floating shards or embers behind her head |
  | bishop | stooped, deep hood, short straight robe | a big rune ring over the staff, above his right hand |

## Contract
`src/fights/index.js` exports `createFightDirector({ scene, camera, renderer, sound })`,
which returns:

    load(): Promise<void>
    createPiece(type, color): THREE.Object3D | null
    playCapture(ctx): Promise<void>
    skip(): void
    setFastMode(enabled): void
    update(deltaSeconds): void

`load({ onProgress })` calls `onProgress(0..1)`, resolves with `{ missing: ['wr', ...] }` and rejects
only when no model at all could be loaded. The rest is optional; core works without it:

    playMove({ pieces, promotion }): Promise<void>   an ordinary move in the style of the piece;
        pieces: [{ type, color, object, from, to }], two of them when castling
    expect(['wp', 'bn', ...]): void     who may fight soon, so that their detailed models come first
    setQuality(level), resize(pixelHeight): void     see Quality
    unpacking: boolean                  models are being opened, so frames are slow for a moment
    dispose(): void

`type` is p, n, b, r, q or k. `color` is w or b.
`createPiece` returns null when there is no model; core then draws a simple shape.
An object it returns already faces the correct way for its colour.

`ctx` for `playCapture`:

    attacker: { type, color, square, object }
    victim:   { type, color, square, object }
    to:       destination square, e.g. "d5"
    isEnPassant: boolean   (victim.square differs from `to`)
    promotion: null | "q" | "r" | "b" | "n"

Rules:
- Core calls `update` every frame, always awaits `playCapture`, and blocks board
  input and orbit controls until it settles.
- `attacker.object` and `victim.object` are direct children of `scene`, and may be
  simple shapes with no animations. The director must handle that.
- The director may move the camera, and restores it before resolving.
- Afterwards core removes the victim, snaps the attacker to `to`, and applies
  promotion. Core does this even if the promise rejects, so a broken fight never
  breaks the game.
- `playMove` follows the same rules: core awaits it, then puts the pieces on their squares.
- `skip` makes the current `playCapture` or `playMove` resolve promptly. It is safe when idle.

## Captures
A scene (`src/fights/scenes.js`) serves one kind of attacker against all victims; each victim
knows how to stand, be hit and die (`fighters.js`). Before a fight the scene works out how high and how
far away the victim is, and fits the blow to it, so a pawn's thrust lands on the breast of anyone, tall or small.

| Attacker | Scene | Seconds |
|---|---|---|
| pawn takes pawn | sword duel | 5.2 |
| pawn takes a bigger piece | ducks behind the shield, leaps, thrusts upwards | 2.4 to 3.3 |
| knight | lance charge | 3.8 |
| bishop | his ring opens a circle in the sky and a meteor falls through it | 4.8 to 5.9, longer from far away |
| rook | the dragon drops its tower | 4.8 to 5.2 |
| queen of ice | one arrow from a longbow, after a long still draw; the victim freezes and breaks | 4.4 to 5.8 |
| queen of the volcano | six burning bolts in one sweeping half-turn; the victim burns to ash | 4.2 to 5.9 |
| king of ice | a rising cut from the floor; a colossal icicle shoots up round the victim, stands silent, cracks and comes down | 5.2 |
| king of the volcano | his glowing sword tears a rift across the board; a tower of lava swallows the victim | 5.2 |

Fast mode plays all of them in 1.8 seconds, those of bishops, queens and kings in about 2, and moves in 0.5. Ordinary moves take 0.6 to 1.3.
Pieces that stand in the way of the fight or the camera sink into the board and come back up.

### The bishop's meteor
`src/fights/summon.js` is the scene, `src/pieces/meteor.js` the circle, the meteor and what they leave;
`pieces.html` shows the same one. `TIMES` holds every step, in seconds after the staff hits the ground:

| Step | Full | Fast |
|---|---|---|
| the ring leaves the staff and rises | 0.04 to 0.80 | 0.02 to 0.24 |
| the circle draws itself, its mark appears on the square, the victim looks up | 0.62 to 1.12 | 0.12 to 0.30 |
| the meteor breaks through | 1.18 | 0.34 |
| impact, after a short slow moment | 1.80 | 0.62 |
| the frozen or burnt victim breaks apart | 2.24 | 0.76 |
| the ring is back on the staff | 2.92 | 1.02 |

- Ice: a jagged crystal with threads of frost; a crown of spikes, the victim freezes and bursts. Volcano: a
  tumbling rock with fire and smoke; it blows apart, the victim turns to ash and crumbles, cracks cool down.
- `Meteor.show(t)` draws any moment from the time alone, so a fight can stop anywhere: `stop()` hides it all.
- It comes from beyond the victim, at 54 or 58 degrees, and never over the bishop. A scene may have `view(narrow)`
  and `aim(angle, narrow)`: the camera picks a side first, then the sky opens where that side sees it best.
- Pieces next to the square shiver (`tremble`) and stand exactly as before when it is over.
- Shapes, signs and effects are made by our own code. The signs are those of the ring on the staffs.
- Both meteors are built once. After loading and after a change of quality they are drawn for three frames far
  below the board, so that the first real one does not stall. Low draws about a third of the particles and no light.
- When the system asks for reduced motion, all fights shake a quarter as much and the meteor lights less.

### The queens' shots
`src/fights/volley.js` is the scene, `src/pieces/quiver.js` draws what flies and what it leaves, and
`src/pieces/motions/longbow.js` and `crossbow.js` hold the movement. `pieces.html` shows both against a stone post.

| Step, seconds into the scene | Ice: longbow | Volcano: crossbow |
|---|---|---|
| ready | the arrow is on the string at 0.60, both hands over her head at 1.02 | turned away, weapon at her shoulder, 0.5 |
| tension | drawn at 1.72, then complete stillness | none |
| shots | one, at 2.30 | 0.80, then every 0.16; the last after 0.26 |
| end of the victim | ice grows from the wound outwards, breaks 0.86 after the hit | flames from the last bolt, gone after 1.30 |

- She shoots from her own square, 1 to 7 squares far, then glides to the captured one. When the enemy is next
  to her she steps back 0.2 squares first. `clip = shot({ far, high, back })` or `volley(...)` fits the pose to the
  target, so the arrow starts exactly where hands, bow and string are.
- The longbow follows the old Japanese way of shooting (tall, held below the middle, raised over the head, drawn
  on the way down). Its form and the crossbow's are our own.
- `src/duel/bow.js`: the string has a fixed length, so how far it is drawn decides how far both limbs bend.
  Channels in `clip.js`: `pull`, `arrow`, `twist` for the bow, `fore`, `slide` for the crossbow.
- Far shots get one camera cut: `cut(narrow)` names the moment, `spots(t)` then tells about one side at a time.
- `Quiver.show(t)` draws any moment from the time alone; `stop()` hides it all. Built once, warmed like the meteor.

### The kings' ground
`src/fights/sunder.js` is the scene, `src/pieces/fissure.js` and `icicle.js` draw what comes out of the ground, and
`src/pieces/motions/king.js` holds both blows (`fell`, `rise`). `pieces.html` shows them against a stone post.

| Step, seconds after the sword meets the ground | Volcano, `SPLIT` | Ice, `SPIRE` |
|---|---|---|
| the rift has run to its end, or the frost reaches the victim | 0.42 | 0.10 |
| the ground stands open, or the icicle stands | 0.66 | 0.30 |
| lava bursts out, or the ice begins to crack | 0.82 | 1.06 |
| the lava falls back, or the ice bursts | 1.62 | 1.62 |
| nothing is left | closed at 2.34, cold at 2.95 | 3.05 |

| Size, in squares | Volcano | Ice |
|---|---|---|
| on the ground | a rift 4.6 to 5 long (`BEYOND` 3.7 past the victim), about 1.2 wide there (`MOUTH`), six side cracks | 2.3 wide at the foot (`WIDE`), spikes out to 1.62 (`REACH`) |
| height | 3.6, or 2.6 kings (`TOWER`) | 4.7, or 3.3 kings (`HIGH`) |

- A king takes only neighbours. He steps back until he stands 1.6 (volcano) or 1.8 squares (ice) from the victim, and
  the sword lands between the two. He is never inside the ice, the lava or the rift; there are no spikes on his side.
- Who stands in the way: `touches(piece)` says whether somebody would stand in the effect. They sink away just before
  the blow and come back when the ground is whole (`clearing`), in the same way as those who hide the fight from the
  camera (`crosses`, and `FightCamera`), who stay away for all of it. Everybody else stays, and `tremble` tips them a little.
- `src/pieces/drape.js` is a thin sheet in the shape of the squares, the frame, its foot and the land. The rift and the
  frost are drawn on it, so at an edge they run down the side and on over the ground. Slabs never lie over a step.
  `pieces.html` has a round one (`dais`).
- The board itself is never changed. The shader of the rift looks down into a trench that is not there; slabs and
  rocks are one instanced mesh in the colours of the squares.
- The camera: `tilt()` moves it down to look up at the peak and back up again, `reach` keeps it away from the great
  crystals on the land. The spots include the whole height, so it fits every screen.
- Weight: a slow wind-up, a fast blow, a hit-stop (an entry of `slow` with a very small `ease`), short strong shaking,
  dust or frost that rolls outwards, `light(t)` on the king, and `Pawn.gust`, which throws the cloth back.
- `pawn.forge(k)` heats the volcano king's blade while he raises it; the edges are brightest, so it can be read against the dark.
- Reduced motion: a quarter of the shaking and about a third of the light (`calm`). Low: no light, fewer rocks, shards and particles.
- Same interface as the meteor: `start`, `show(t)`, `stop`, `warm`, `resize`, `dispose`, `particles`.

On the board all pieces of one kind share one skeleton in one of a few rhythms (`crowd.js`). Whoever moves
or fights is replaced by a body of its own for that time: the detailed model if it is in memory, else the
light one. The camera returns to exactly where it was.

## Loading
1. Twelve light models (4.3 MB). The board appears when they are there; missing ones become simple shapes.
2. Detailed models (38 MB) in the background, first the ones that `expect` names. Only two to four are
   kept unpacked, the others are freed. Nothing of this happens when the browser asks to save data.

`src/models/fetch.js` gives up a download that is silent for 12 seconds and tries again, a few times.
After that the player sees a message with a reload button. The demo pages use the same code.

## Quality
`src/core/quality.js` has three levels: pixel ratio, glow, shadows, texture size, idle poses a second and
models in memory. Auto guesses a level from the device, goes down when frames are slow for more than a
second, and up once if there is time to spare. High and Low are fixed. The choice is remembered.

## Sound
`src/core/sound.js` exports `createSound()`, which returns:

    play(name, { volume = 1, rate = 1 } = {}): void
    stop(name): void
    setMuted(muted): void
    isMuted(): boolean

Optional controls used by core (fights never need to call them):

    setSoundVolume(0..1), getSoundVolume()
    setMusicEnabled(enabled), isMusicEnabled()
    setMusicVolume(0..1), getMusicVolume()
    setGameReady(): void          allows lazy music loading once models finish
    setFightActive(active): void  ducks music softly during captures

- `play` never throws, and does nothing when muted, before the first user gesture,
  while the tab is hidden, or for an unknown name. Repeated plays vary slightly so they do not sound mechanical.
- `stop` ends what still sounds under that name, for example when a fight is skipped. It never throws.
- Output passes through a gentle `DynamicsCompressor` limiter when supported, plus a subtle zero-latency
  parallel stereo room reflection send and slight random panning for combat effects.
- Fights may use: `step`, `swing`, `clash` (metal on metal or shield), `hit` (blade lands),
  `heavy` (hammer or axe smash), `magic` (spell cast), `blast` (spell lands), `fall` (body drops),
  `rumble` (the sky opens and something comes down), `impact` (it lands). The bishop's ring also uses `select`.
- `step`, `swing`, `clash`, `hit`, and `heavy` have 4 variants each; `bolt` has 3 variants tuned to stay crisp at 5-7 shots/s.
- Core uses: `move`, `select`, `check`, `end`.
- `sound` is optional for the director; it must work without one.
- Sound files need a license that allows redistribution. Total SFX budget is under 900 KB (mono 44.1 kHz MP3).
  Credits go in `public/sounds/CREDITS.md`.
- Build scripts live in `tools/sound/` (`build_sfx.py`, `music.py`, `check.py`), with CC0 source clips in `tools/sound/sources/`.

### Sounds for the bows and the greatswords
Fights may also use these names. An unknown name is silent, so fights and sounds can be built apart.

| Name | Moment | Length |
|---|---|---|
| `draw` | a longbow is drawn slowly to full tension | about 1 s |
| `loose` | the string is released, one strong shot | short |
| `bolt` | one quick crossbow shot; played several times in a row | very short |
| `pierce` | an arrow or bolt lands | short |
| `cleave` | a greatsword cuts the air, slow and heavy | about 0.5 s |
| `quake` | the ground splits open | about 1.5 s |
| `erupt` | lava bursts from the ground | about 1 s |
| `freeze` | ice grows fast into a tall spike | about 0.8 s |
| `shatter` | a large block of ice breaks | about 1 s |

### Background music
- `public/music/ambient.mp3` (mono 32 kHz MPEG-1 Layer III, under 1.5 MB) is an original 115.2 s dark-fantasy ambient loop rendered by `tools/sound/music.py`.
- Frame-aligned cyclic padding (0.36 s copied from end/start) lets Web Audio loop seamlessly between `loopStart = 0.36` and `loopEnd = 115.56` even when a decoder keeps LAME encoder delay/padding.
- Core loads it lazily only after `setGameReady()`, after a user gesture, and only while music is enabled. It fades in/out smoothly, ducks during fights, pauses when the tab is hidden, and never throws or affects gameplay if loading fails.
- Music is separate from sound effects: separate toggle and volume slider (both on by default, music quiet), stored in `localStorage` with validation while preserving `battle-chess-3d.soundMuted`. Fights never touch music directly.
