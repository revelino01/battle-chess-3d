# Battle Chess 3D: design

## Intent
Chess on a 3D board where each capture plays a short fight. Chess rules decide
the winner; the fight is only a show. Public, free static site (Cloudflare Pages).

## First version
- Two players on one screen, or one player against the computer. Full chess rules.
- One finished fight: pawn takes pawn, a sword duel the attacker wins.
- Every other capture uses a simple generic fallback.
- Fights can be skipped, and a fast mode shortens them.

Not in this version: online play, accounts, the other fights.

## Approaches considered
- **Three.js (picked):** light, loads fast, enough for pre-made clips.
- Babylon.js: more built in, larger download.
- Unity/Godot web export: heavy downloads, weaker on phones.

## Constraints
- Static output only: `npm run build` writes `dist/`.
- Every shipped file under 25 MiB (Cloudflare Pages limit); aim for under 3 MB per model.
- Only assets whose license allows redistribution in a public repo (prefer CC0).
  Record source and license in `public/assets/CREDITS.md`. No Mixamo files.
- Plain JavaScript ES modules, Vite, Three.js, chess.js. LF line endings.

## Ownership
| Area | Owner |
|---|---|
| `src/core/**`, `src/main.js`, `index.html`, `src/style.css`, `tests/core/**` | core |
| `src/core/sound.js`, `public/sounds/**` | core |
| `src/fights/**`, `public/assets/**`, `fight-demo.html`, `tools/**`, `tests/fights/**` | fights |
| `docs/DESIGN.md`, `package.json`, `vite.config.js` | shared: change only when necessary |

## Board coordinates
- One unit per square. Board centred on the origin, playing surface at y = 0.
- File a..h maps to x = -3.5..3.5. Rank 1..8 maps to z = 3.5..-3.5.
- a1 = (-3.5, 0, 3.5), h8 = (3.5, 0, -3.5). White faces -z, black faces +z.
- Piece origin is at the centre of its base. Pieces fit in 0.8 x 0.8, at most 1.6 tall.

## Contract
`src/fights/index.js` exports `createFightDirector({ scene, camera, renderer, sound })`,
which returns:

    load(): Promise<void>
    createPiece(type, color): THREE.Object3D | null
    playCapture(ctx): Promise<void>
    skip(): void
    setFastMode(enabled): void
    update(deltaSeconds): void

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
- `skip` makes the current `playCapture` resolve promptly. It is safe when idle.

## Sound
`src/core/sound.js` exports `createSound()`, which returns:

    play(name, { volume = 1, rate = 1 } = {}): void
    setMuted(muted): void
    isMuted(): boolean

- `play` never throws, and does nothing when muted, before the first user gesture,
  or for an unknown name. Repeated plays vary slightly so they do not sound mechanical.
- Fights may use: `step`, `swing`, `clash` (metal on metal or shield), `hit` (blade lands),
  `heavy` (hammer or axe smash), `magic` (spell cast), `blast` (spell lands), `fall` (body drops).
- Core uses: `move`, `select`, `check`, `end`.
- `sound` is optional for the director; it must work without one.
- Sound files need a license that allows redistribution. Credits go in `public/sounds/CREDITS.md`.
