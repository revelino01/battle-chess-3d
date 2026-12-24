import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseFight } from '../../src/fights/fights.js';
import { createFightDirector } from '../../src/fights/index.js';

const at = (square) => new THREE.Vector3(square.charCodeAt(0) - 100.5, 0, 4.5 - Number(square[1]));
const SOUNDS = ['step', 'swing', 'clash', 'hit', 'heavy', 'magic', 'blast', 'fall'];
const VICTIMS = ['p', 'n', 'b', 'r', 'q'];

// One capture for every scene: attacker, victim, from, to, and a sound it must make.
const SCENES = {
  pawnDuel: ['p', 'p', 'e4', 'd5', 'clash'],
  pawnAmbush: ['p', 'q', 'e4', 'd5', 'hit'],
  shieldBash: ['p', 'r', 'e4', 'd5', 'clash'],
  daggerDuel: ['q', 'q', 'd1', 'd5', 'clash'],
  joust: ['n', 'n', 'e3', 'd5', 'clash'],
  royalExecution: ['k', 'r', 'e4', 'd5', 'heavy'],
  evadeAndStrike: ['q', 'n', 'a8', 'h1', 'hit'],
  batOffBoard: ['r', 'q', 'd4', 'd5', 'heavy'],
  liftAndDrop: ['b', 'p', 'f1', 'a6', 'blast'],
  leapAttack: ['n', 'b', 'g3', 'h1', 'heavy'],
};
const scenes = Object.entries(SCENES).map(([name, plan]) => [name, ...plan]);

const bytes = readFileSync('public/assets/army.glb');
let scene;
let camera;
let director;
let sound;

async function setUp({ aspect = 1.5, player = [1, 8, 9], speaker = sound } = {}) {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 100);
  camera.position.set(...player);
  camera.lookAt(0, 0, 0);
  director = createFightDirector({ scene, camera, renderer: null, sound: speaker });
  await director.load();
}

function capture([a, v, from, to], color = 'w') {
  const piece = (type, side, square) => {
    const object = director.createPiece(type, side);
    object.position.copy(at(square));
    scene.add(object);
    return { type, color: side, square, object };
  };
  const attacker = piece(a, color, from);
  const victim = piece(v, color === 'w' ? 'b' : 'w', to);
  return { attacker, victim, to, isEnPassant: false, promotion: null };
}

async function run(ctx, { each = () => {}, until = 10 } = {}) {
  const state = { settled: false, time: 0 };
  state.done = director.playCapture(ctx).then(() => { state.settled = true; });
  while (!state.settled && state.time < until) {
    director.update(1 / 60);
    state.time += 1 / 60;
    for (let i = 0; i < 3; i++) await Promise.resolve();
    if (!state.settled) each(state.time);
  }
  return state;
}

const pose = (object) => [
  ...object.position.toArray(), ...object.quaternion.toArray(), ...object.scale.toArray(), object.visible,
];
const view = () => [...camera.position.toArray(), ...camera.quaternion.toArray()];

beforeEach(async () => {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(() => new GLTFLoader().parseAsync(buffer, ''));
  sound = { play: vi.fn() };
  await setUp();
});

afterEach(() => vi.restoreAllMocks());

describe('choosing a scene', () => {
  const side = (type, character = {}) => ({ type, character });

  it.each(scenes)('%s is for %s takes %s', (name, a, v) => {
    expect(chooseFight(side(a), side(v), false).name).toBe(name);
  });

  it('uses the signature of the attacker against everyone else', () => {
    const names = (a) => VICTIMS.map((v) => chooseFight(side(a), side(v), false).name);
    expect(names('k')).toEqual(Array(5).fill('royalExecution'));
    expect(names('r')).toEqual(Array(5).fill('batOffBoard'));
    expect(names('b')).toEqual(Array(5).fill('liftAndDrop'));
    expect(names('q')).toEqual([...Array(4).fill('evadeAndStrike'), 'daggerDuel']);
    expect(names('n')).toEqual(['leapAttack', 'joust', 'leapAttack', 'leapAttack', 'leapAttack']);
    expect(names('p')).toEqual(['pawnDuel', 'shieldBash', 'shieldBash', 'shieldBash', 'pawnAmbush']);
  });

  it('keeps the short fight for fast mode and plain shapes', () => {
    expect(chooseFight(side('q'), side('q'), true).name).toBe('singleBlow');
    expect(chooseFight(side('q', null), side('q'), false).name).toBe('singleBlow');
    expect(chooseFight(side('q'), side('q', null), false).name).toBe('singleBlow');
  });
});

describe.each(scenes)('%s', (name, a, v, from, to, signatureSound) => {
  const plan = [a, v, from, to];

  it('takes 3 to 6 seconds, with sounds from the contract, and leaves no trace', async () => {
    const ctx = capture(plan);
    const before = { view: view(), children: [...scene.children], victim: pose(ctx.victim.object), attacker: pose(ctx.attacker.object) };
    const { settled, time } = await run(ctx);
    expect(settled).toBe(true);
    expect(time).toBeGreaterThan(3);
    expect(time).toBeLessThan(6);
    const heard = sound.play.mock.calls.map(([sample]) => sample);
    expect(SOUNDS).toEqual(expect.arrayContaining([...new Set(heard)]));
    expect(heard).toContain(signatureSound);
    expect(heard).toContain('fall');
    before.attacker.splice(0, 3, ...at(to).toArray());
    expect(pose(ctx.attacker.object)).toEqual(before.attacker);
    expect(pose(ctx.victim.object)).toEqual(before.victim);
    expect(view()).toEqual(before.view);
    expect(scene.children).toEqual(before.children);
  });

  it.each([0.1, 0.9, 1.7, 2.3, 2.9])('skips cleanly after %s s, and then stays silent', async (moment) => {
    const ctx = capture(plan, 'b');
    const before = { view: view(), children: [...scene.children], victim: pose(ctx.victim.object), attacker: pose(ctx.attacker.object) };
    const state = await run(ctx, { until: moment });
    expect(state.settled).toBe(false);
    director.skip();
    await state.done;
    before.attacker.splice(0, 3, ...at(to).toArray());
    expect(pose(ctx.attacker.object)).toEqual(before.attacker);
    expect(pose(ctx.victim.object)).toEqual(before.victim);
    expect(view()).toEqual(before.view);
    expect(scene.children).toEqual(before.children);
    sound.play.mockClear();
    for (let i = 0; i < 120; i++) director.update(1 / 30);
    expect(sound.play).not.toHaveBeenCalled();
  });

  it('keeps both fighters in a portrait phone picture, apart, and on the floor', async () => {
    await setUp({ aspect: 390 / 844, player: [0, 17, 19] });
    const ctx = capture(plan);
    const bone = ({ object }, part) => object.getObjectByName(part).getWorldPosition(new THREE.Vector3());
    await run(ctx, {
      each(time) {
        // Leave out the ways there and back, and a victim that is already sinking.
        if (time < 1 || ctx.victim.object.scale.x < 1) return;
        scene.updateMatrixWorld(true);
        camera.updateMatrixWorld(true);
        for (const fighter of [ctx.attacker, ctx.victim]) {
          for (const part of ['head', 'hips']) {
            const { x, y } = bone(fighter, part).project(camera);
            expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(1);
          }
          expect(fighter.object.position.y).toBeGreaterThan(-0.001);
        }
        expect(bone(ctx.attacker, 'hips').distanceTo(bone(ctx.victim, 'hips'))).toBeGreaterThan(0.4);
      },
    });
  });
});

describe('sound', () => {
  it('is optional, and a broken one never stops a fight', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = { play: () => { throw new Error('no audio'); } };
    for (const speaker of [undefined, {}, broken]) {
      await setUp({ speaker });
      expect((await run(capture(SCENES.royalExecution))).settled).toBe(true);
    }
  });

  it('plays nothing more when a sound itself leads to a skip', async () => {
    sound.play.mockImplementation(() => director.skip());
    const ctx = capture(SCENES.pawnDuel);
    const done = director.playCapture(ctx);
    for (let i = 0; i < 90; i++) director.update(0.1);
    await done;
    expect(sound.play).toHaveBeenCalledTimes(1);
    expect(ctx.attacker.object.position.distanceTo(at('d5'))).toBeCloseTo(0);
  });

  it('plays the impact in fast mode too', async () => {
    director.setFastMode(true);
    const { time } = await run(capture(SCENES.liftAndDrop));
    expect(time).toBeLessThan(1.8);
    const heard = sound.play.mock.calls.map(([sample]) => sample);
    expect(heard).toEqual(expect.arrayContaining(['magic', 'blast', 'fall']));
  });
});
