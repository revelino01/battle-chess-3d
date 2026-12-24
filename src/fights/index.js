import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Actor } from './actor.js';
import { createArmy } from './army.js';
import { FightCamera } from './camera.js';
import { Effects } from './effects.js';
import { chooseFight } from './fights.js';
import { Stage } from './stage.js';
import { smooth, Timeline } from './timeline.js';

const ARMY_URL = `${import.meta.env?.BASE_URL ?? '/'}assets/army.glb`;
const MAX_STEP = 0.1; // a stalled tab must not jump over the whole fight

/** Board square name to world position on the playing surface. */
function squarePosition(square, y) {
  return { x: square.charCodeAt(0) - 97 - 3.5, y, z: 3.5 - (Number(square[1]) - 1) };
}

/** Shrinks our own pieces that stand between the camera and the fight. */
function clearView(characters, scene, stage, timeline) {
  const { camera, attacker, victim } = stage;
  const blockers = scene.children.filter((object) => {
    if (!characters.has(object) || object === attacker.object || object === victim.object) return false;
    const offset = object.position.clone().sub(camera.target).setY(0);
    const towards = offset.dot(camera.side);
    const along = offset.dot(stage.forward);
    const inFront = towards > 0.3 && towards < camera.distance && Math.abs(along) < 1.5;
    const inTheWay = Math.abs(towards) <= stage.clearance && Math.abs(along) < 1.5;
    return inFront || inTheWay;
  }).map((object) => ({ object, scale: object.scale.clone() }));
  const resize = (k) => blockers.forEach(({ object, scale }) => object.scale.copy(scale).multiplyScalar(Math.max(0.001, k)));
  if (blockers.length) {
    timeline.tween(0, Math.min(0.35, timeline.end * 0.25), (k) => resize(1 - k));
    timeline.tween(timeline.end - Math.min(0.35, timeline.end * 0.2), timeline.end, resize, smooth);
  }
  return () => blockers.forEach(({ object, scale }) => object.scale.copy(scale));
}

export function createFightDirector({ scene, camera, sound }) {
  const characters = new WeakMap(); // object given to core -> Character
  let army = null;
  let fast = false;
  let fight = null;

  /** Sound is an extra: without it, or when it fails, the fight goes on. */
  function play(name, options) {
    try {
      sound?.play(name, options);
    } catch (error) {
      console.warn(`Sound "${name}" failed.`, error);
    }
  }

  function start({ attacker, victim, to }) {
    const timeline = new Timeline();
    const a = new Actor(attacker, characters.get(attacker.object));
    const v = new Actor(victim, characters.get(victim.object));
    const view = new FightCamera(camera);
    const effects = new Effects(scene);
    const { x, y, z } = squarePosition(to, a.position.y);
    const destination = a.position.clone().set(x, y, z);
    let clear = () => {};
    // Everything a fight touches is undone here, whether it ended, was skipped or broke.
    const cleanUp = () => {
      clear();
      effects.dispose();
      a.restore(destination);
      v.restore();
      view.restore();
      // Core removes the victim next. Hide it so it cannot flash back up before then.
      victim.object.visible = false;
    };
    try {
      const stage = new Stage({ timeline, camera: view, effects, attacker: a, victim: v, destination, play });
      chooseFight(a, v, fast)(stage, { fast });
      clear = clearView(characters, scene, stage, timeline);
    } catch (error) {
      cleanUp();
      throw error;
    }
    return { timeline, view, effects, actors: [a, v], victimVisible: v.home.visible, cleanUp };
  }

  function finish(error) {
    const done = fight;
    if (!done) return;
    fight = null;
    done.timeline.stop();
    done.cleanUp();
    if (error) done.reject(error);
    else done.resolve();
  }

  return {
    async load() {
      try {
        army = createArmy(await new GLTFLoader().loadAsync(ARMY_URL));
      } catch (error) {
        // The game stays playable: createPiece returns null and core draws shapes.
        console.warn('Characters could not be loaded, using simple shapes.', error);
      }
    },

    createPiece(type, color) {
      const character = army?.create(type, color);
      if (!character) return null;
      characters.set(character.object, character);
      return character.object;
    },

    async playCapture(ctx) {
      finish();
      const current = start(ctx);
      fight = current;
      try {
        await new Promise((resolve, reject) => Object.assign(current, { resolve, reject }));
      } finally {
        // Still ahead of core's next step, and no frame is drawn in between, so
        // the object is handed back exactly as it came.
        ctx.victim.object.visible = current.victimVisible;
      }
    },

    skip() {
      finish();
    },

    setFastMode(enabled) {
      fast = Boolean(enabled);
    },

    update(deltaSeconds) {
      const delta = Math.max(0, deltaSeconds || 0);
      const current = fight;
      let fightDelta = delta;
      if (current) {
        try {
          fightDelta = current.timeline.advance(Math.min(delta, MAX_STEP));
          if (current === fight) { // a cue may have ended it
            current.actors.forEach((actor) => actor.apply());
            current.view.update(Math.min(delta, MAX_STEP));
            current.effects.update(fightDelta);
            if (current.timeline.finished) finish();
          }
        } catch (error) {
          finish(error);
        }
      }
      // Only pieces still on the board are animated; core drops the rest.
      for (const object of scene.children) {
        const character = characters.get(object);
        if (!character) continue;
        const fighting = current && current.actors.some((actor) => actor.object === object);
        character.update(fighting ? fightDelta : delta);
      }
    },
  };
}
