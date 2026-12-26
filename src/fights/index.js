// The fight director: pieces for the board, ordinary moves and captures (see docs/DESIGN.md).
import { Quaternion, Vector3 } from 'three';
import { squareToWorld } from '../core/coords.js';
import { Clock, clamp01, smooth } from '../duel/tracks.js';
import { surroundings } from '../duel/arena.js';
import { LEVELS } from '../duel/quality.js';
import { ARMY, LIKELY, Store } from '../models/store.js';
import { FightCamera } from './camera.js';
import { Crowd } from './crowd.js';
import { HEIGHT, Shape, makeFighter } from './fighters.js';
import { moveOf, tallest } from './moves.js';
import { sceneFor } from './scenes.js';
import { Show } from './show.js';

/** How long the viewer watches in fast mode, in seconds. */
const FAST = { capture: 1.8, move: 0.5 };
const SINK = 0.34; // seconds for a piece in the way to go down
const DEEP = 1.75;
const LINGER = 0.5; // a piece that has just moved lets its clothes come to rest

const place = (square) => {
  const { x, z } = squareToWorld(square);
  return new Vector3(x, 0, z);
};

/** The system asks for less movement on the screen. */
const wantsCalm = () => {
  try {
    return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
};

export function createFightDirector({ scene, camera, renderer = null, sound = null, base, store: given = null, level = LEVELS[2], calm = wantsCalm }) {
  const store = given ?? new Store({ base: base ?? import.meta.env?.BASE_URL ?? '/', renderer });
  let quality = level;
  let fast = false;
  let act = null; // the move or the fight that is on
  let disposed = false;
  const solos = new Map(); // light bodies that can leave the crowd: 'wp' -> fighter
  const guests = []; // bodies that stay a moment longer in place of the piece
  const moods = {};
  const sharp = () => Math.min(quality.sharp ?? 8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
  const look = (color) => ({ sharp: sharp(), environment: renderer?.isWebGLRenderer ? (moods[color] ??= surroundings(renderer, ARMY[color] === 'volcano')) : null });

  const crowd = new Crowd(store, look);
  const show = new Show(scene, sound, quality);
  const lens = new FightCamera(camera);
  store.make = (color, type, model) => makeFighter(type, color, model, { ...look(color), shared: true });

  /** The body that everybody sees on a square, hidden while another one stands in for it. */
  const twinOf = (object) => object.children[0];

  function solo(color, type) {
    const key = color + type;
    if (!solos.has(key)) solos.set(key, makeFighter(type, color, store.light.get(key), look(color)));
    return solos.get(key);
  }

  function dismiss(guest) {
    const i = guests.indexOf(guest);
    if (i >= 0) guests.splice(i, 1);
    guest.fighter.group.removeFromParent();
    guest.fighter.restore();
    if (guest.object) twinOf(guest.object).visible = true;
  }

  /** Someone to act for a piece: { fighter, object }. */
  function borrow({ type, color, object }, detail) {
    if (!crowd.pieces.has(object)) return { fighter: new Shape(type, color, object), object: null };
    const fighter = (detail && store.detailed(color, type)) || solo(color, type);
    for (const guest of guests.filter((g) => g.fighter === fighter || g.object === object)) dismiss(guest);
    fighter.restore();
    scene.add(fighter.group);
    fighter.put(object.position.x, object.position.z, object.rotation.y);
    fighter.idle(crowd.clockOf(object));
    fighter.settle(24);
    twinOf(object).visible = false;
    return { fighter, object };
  }

  /** The piece itself is back; its stand-in may stay until its clothes hang still. */
  function giveBack({ fighter, object }, at) {
    if (!object) {
      fighter.restore();
      return;
    }
    const guest = { fighter, object, left: LINGER, at };
    guests.push(guest);
    if (!at) dismiss(guest);
  }

  function linger(delta) {
    for (const guest of [...guests]) {
      const { fighter, object, at } = guest;
      guest.left -= delta;
      if (guest.left <= 0 || !object.parent) { dismiss(guest); continue; }
      fighter.put(at.x, at.z, object.rotation.y);
      fighter.idle(crowd.clockOf(object));
      // Its clothes come to hang as those of the piece that takes over.
      fighter.follow?.(crowd.pieces.get(object).entry.fighter, clamp01(delta / guest.left));
      fighter.write(delta);
      fighter.glow?.(crowd.clock);
    }
  }

  /** Everybody on the board except `not`. */
  const others = (not) => [...crowd.pieces].filter(([object]) => object.parent && !not.includes(object)).map(([object, { type, color }]) => ({ type, color, object }));

  function finish(done = act) {
    if (!done || act !== done) return;
    act = null;
    store.busy = false;
    done.finish();
    done.resolve();
  }

  /** Runs `scene.show` on its clock until the end. rate: how much faster than written. */
  function perform({ stage, rate, bodies, finish: after, film = null }) {
    const clock = new Clock(fast ? [] : stage.slow ?? []);
    return new Promise((resolve) => {
      store.busy = true;
      act = { stage, clock, rate, bodies, film, seen: 0, last: 0, finish: after, resolve, length: clock.duration(stage.end) / rate };
      try {
        step(act, 0);
      } catch (error) {
        console.error('A scene could not start:', error);
        finish();
      }
    });
  }

  function step(now, delta) {
    const { stage, clock, bodies } = now;
    now.seen += delta;
    const before = clock.time;
    clock.advance(delta * now.rate);
    const t = Math.min(clock.time, stage.end);
    const passed = t - before;
    stage.show(t);
    const slow = clock.rateAt(t);
    for (const { fighter } of bodies) {
      if (fighter.simple) continue;
      if (fighter.type === 'b') fighter.haste = 1.4 + (stage.cast ? 9 * Math.exp(-(((t - stage.cast) / 0.45) ** 2)) : 0);
      fighter.write(Math.max(0, passed));
      fighter.glow?.(crowd.clock);
      if (stage.hit) show.follow(fighter, t);
    }
    for (const event of stage.events) if (event.t > now.last && event.t <= t) show.run(event, stage, slow);
    now.last = t;
    now.film?.(t, now, delta);
    if (clock.time >= stage.end) finish(now);
  }

  return {
    store,

    /** Light models first; the board can be drawn when this is done. onProgress(0..1). */
    async load({ onProgress } = {}) {
      const missing = await store.loadLight(onProgress);
      if (missing.length === LIKELY.length) throw new Error('No model could be loaded.');
      show.warm();
      return { missing };
    },

    /** Detailed models in the background; pairs that may meet soon come first: ['wp', 'bn', ...]. */
    expect(keys = []) {
      if (!disposed) store.want(keys);
    },

    createPiece(type, color) {
      return crowd.create(type, color);
    },

    /**
     * An ordinary move. pieces: [{ type, color, object, from, to }]; two of them when castling.
     * Core puts the pieces on their squares afterwards.
     */
    playMove({ pieces, promotion = null }) {
      finish();
      const castling = pieces.length > 1;
      const bodies = pieces.map((piece) => borrow(piece, false));
      const rest = others(pieces.map((p) => p.object));
      const parts = pieces.map((piece, i) => {
        const { fighter, object } = bodies[i];
        const [from, to] = [place(piece.from), place(piece.to)];
        return moveOf(fighter, from, to, () => (object ? crowd.clockOf(object) : 0), { above: tallest(from, to, rest), castling });
      });
      const end = Math.max(...parts.map((p) => p.end));
      const stage = {
        end, attacker: bodies[0].fighter,
        events: parts.flatMap((p, i) => p.events.map((e) => ({ ...e, body: i }))),
        show: (t) => parts.forEach((p) => p.show(Math.min(t, p.end))),
      };
      return perform({
        stage, bodies, rate: fast ? end / FAST.move : 1,
        finish() {
          bodies.forEach((body, i) => {
            const at = place(pieces[i].to);
            giveBack(body, promotion ? null : at);
          });
          if (promotion) show.crown(pieces[0].color, place(pieces[0].to));
        },
      });
    },

    playCapture({ attacker, victim, to, promotion = null }) {
      finish();
      show.calm = calm();
      const from = place(attacker.square);
      const at = place(victim.square);
      const goal = place(to);
      const one = borrow(attacker, true);
      const two = borrow(victim, true);
      const clocks = { attacker: () => crowd.clockOf(attacker.object), victim: () => crowd.clockOf(victim.object) };
      const rest = others([attacker.object, victim.object]);
      let sunk = []; // [{ object, h, clearing }]: out of the way for the whole fight, or only while it is dangerous there
      const stood = new Map(rest.map(({ object }) => [object, object.quaternion.clone()]));
      const restore = () => {
        for (const { object } of sunk) object.position.y = 0;
        for (const [object, turn] of stood) object.quaternion.copy(turn);
        lens.stop();
        show.clear();
        if (one.fighter.body) one.fighter.body.loose = null; // the ring is on the staff again
        two.fighter.restore();
        if (two.object) { // the victim is gone; core takes its piece away now
          two.fighter.group.removeFromParent();
          two.object.visible = false;
        } else victim.object.visible = false;
        giveBack(one, promotion ? null : goal);
        if (promotion) show.crown(attacker.color, goal);
      };
      try {
        const stage = sceneFor({ attacker: one.fighter, victim: two.fighter, from, at, to: goal, clocks, fast, meteor: show.meteors[one.fighter.army], quiver: show.quivers[one.fighter.army], ground: show.grounds[one.fighter.army] });
        for (const spell of show.spells) spell.calm = show.calm;
        stage.from0 = from;
        stage.at0 = at;
        one.fighter.settle(24);
        two.fighter.settle(24);
        const near = rest.map(({ type, object }) => ({ type, object, x: object.position.x, z: object.position.z, h: HEIGHT[type] }));
        const hidden = lens.start(stage, near);
        for (const piece of near) {
          if (hidden.includes(piece) || inTheWay(piece, from, at, goal, attacker.type) || stage.crosses?.(piece)) sunk.push(piece);
          else if (stage.touches?.(piece)) sunk.push(Object.assign(piece, { clearing: stage.clearing }));
        }
        const length = new Clock(fast ? [] : stage.slow).duration(stage.end) / (stage.rate ?? 1);
        const rate = (stage.rate ?? 1) * (fast ? Math.max(1, length / (stage.quick ?? FAST.capture)) : 1);
        return perform({
          stage, bodies: [one, two], rate, finish: restore,
          film(t, now, delta) {
            const left = now.length - now.seen;
            const hurry = fast ? 2.4 : 1;
            const down = Math.min(smooth(now.seen * hurry / SINK), smooth(left * hurry / SINK));
            for (const { object, h, clearing: c } of sunk) {
              const share = c ? Math.min(smooth((t - c.from) / c.down), 1 - smooth((t - c.back) / c.up)) : down;
              object.position.y = -Math.min(DEEP, h + 0.15) * share;
            }
            if (stage.tremble) {
              for (const piece of near) {
                const move = stage.tremble(piece, t);
                piece.object.quaternion.copy(stood.get(piece.object));
                if (move) piece.object.quaternion.premultiply(new Quaternion().setFromAxisAngle(new Vector3(move.way.z, 0, -move.way.x), move.tip * (show.calm ? 0.4 : 1)));
              }
            }
            lens.film(t, now.seen * hurry, left * hurry, delta, show.shake * (show.calm ? 0.25 : 1));
          },
        });
      } catch (error) {
        restore();
        return Promise.reject(error);
      }
    },

    /** Ends the fight at once. Core puts the pieces where they belong. */
    skip() {
      finish();
    },

    setFastMode(enabled) {
      fast = Boolean(enabled);
    },

    /** A level of duel/quality.js, with idle (poses a second), keep and size for models. */
    setQuality(next) {
      quality = next;
      crowd.rate = next.idle ?? 30;
      store.keep = next.keep ?? 4;
      store.setSize(next.size ?? 2048);
      show.setLevel(next);
      store.tidy();
    },

    /** Point sprites are sized in pixels. */
    resize(pixelHeight) {
      show.resize(pixelHeight);
    },

    update(delta) {
      if (disposed) return;
      crowd.update(delta);
      if (act) {
        const now = act;
        try {
          step(now, delta);
        } catch (error) {
          console.error('A scene broke off:', error);
          finish(now);
        }
      }
      linger(delta);
      show.update(delta);
    },

    /** 'wp', 'bk' … for a piece made here. */
    nameOf(object) {
      const piece = crowd.pieces.get(object);
      return piece ? piece.color + piece.type : null;
    },

    /** Models are being unpacked: frames are slower now than the device deserves. */
    get unpacking() {
      return Boolean(store.warming) && !store.busy;
    },

    get busy() {
      return Boolean(act);
    },

    /** Where the scene that is on is, in its own seconds: { t, hit, end, cast }, or null. */
    get moment() {
      return act && { t: act.last, hit: act.stage.hit, end: act.stage.end, cast: act.stage.cast };
    },

    dispose() {
      if (disposed) return;
      finish();
      disposed = true;
      for (const guest of [...guests]) dismiss(guest);
      for (const fighter of solos.values()) fighter.dispose();
      solos.clear();
      crowd.dispose();
      show.dispose();
      store.dispose();
      for (const mood of Object.values(moods)) mood.dispose();
    },
  };
}

/** Pieces that the fight itself would run into go down as well. */
function inTheWay({ x, z }, from, at, to, type) {
  const near = (a, b, room) => {
    const way = b.clone().sub(a);
    const k = clamp01(((x - a.x) * way.x + (z - a.z) * way.z) / Math.max(1e-6, way.lengthSq()));
    return Math.hypot(x - a.x - way.x * k, z - a.z - way.z * k) < room;
  };
  if (type === 'r') return false; // it flies
  return near(from, at, type === 'n' ? 0.60 : 0.42) || near(at, to, 0.42);
}
