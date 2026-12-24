import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFightDirector } from '../../src/fights/index.js';

const at = (square) => new THREE.Vector3(square.charCodeAt(0) - 100.5, 0, 4.5 - Number(square[1]));
const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];

let scene;
let camera;
let director;

/** Serve the real army.glb, which holds no images and so parses without a browser. */
function useRealArmy() {
  const bytes = readFileSync('public/assets/army.glb');
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(() => new GLTFLoader().parseAsync(buffer, ''));
}

function piece(type, color, square, plain = false) {
  const object = plain ? new THREE.Mesh(new THREE.BoxGeometry()) : director.createPiece(type, color);
  object.position.copy(at(square));
  scene.add(object);
  return { type, color, square, object };
}

function capture(attacker, victim, extra = {}) {
  return { attacker, victim, to: victim.square, isEnPassant: false, promotion: null, ...extra };
}

/** Runs the clock until the capture settles and returns the seconds it took. */
async function run(ctx, { step = 1 / 60, each = () => {}, limit = 12 } = {}) {
  let settled = false;
  let failure;
  director.playCapture(ctx).then(() => { settled = true; }, (error) => { settled = true; failure = error; });
  let time = 0;
  while (!settled && time < limit) {
    director.update(step);
    time += step;
    each(time);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  }
  if (failure) throw failure;
  expect(settled).toBe(true);
  return time;
}

const pose = (object) => [
  ...object.position.toArray(), ...object.quaternion.toArray(), ...object.scale.toArray(), object.visible,
];

beforeEach(async () => {
  useRealArmy();
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, 1.5, 0.1, 100);
  camera.position.set(1, 8, 9);
  camera.lookAt(0, 0, 0);
  director = createFightDirector({ scene, camera, renderer: null });
  await director.load();
});

afterEach(() => vi.restoreAllMocks());

describe('pieces', () => {
  it('makes all twelve, each with its own skeleton and within the size limit', () => {
    const skeletons = new Set();
    for (const color of ['w', 'b']) {
      for (const type of TYPES) {
        const object = director.createPiece(type, color);
        object.updateMatrixWorld(true);
        object.traverse((node) => node.isSkinnedMesh && skeletons.add(node.skeleton));
        const box = new THREE.Box3().setFromObject(object, true);
        expect(box.max.y).toBeLessThanOrEqual(1.6);
        expect(Math.abs(box.min.y)).toBeLessThan(0.03);
        const size = box.getSize(new THREE.Vector3());
        expect(size.x).toBeLessThanOrEqual(0.8);
        expect(size.z).toBeLessThanOrEqual(0.8);
      }
    }
    expect(skeletons.size).toBe(12);
  });

  it('faces white towards -z and black towards +z', () => {
    for (const [color, sign] of [['w', -1], ['b', 1]]) {
      const object = director.createPiece('p', color);
      object.updateMatrixWorld(true);
      const forward = new THREE.Vector3(0, 0, 1).transformDirection(object.getObjectByName('Rig').matrixWorld);
      expect(forward.z).toBeCloseTo(sign);
    }
  });

  it('returns null for an unknown type, and when the models cannot be loaded', async () => {
    expect(director.createPiece('x', 'w')).toBeNull();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    GLTFLoader.prototype.loadAsync.mockRejectedValue(new Error('offline'));
    const bare = createFightDirector({ scene, camera, renderer: null });
    expect(bare.createPiece('p', 'w')).toBeNull();
    await bare.load();
    expect(bare.createPiece('p', 'w')).toBeNull();
  });
});

describe('captures', () => {
  it('plays the pawn duel in 4 to 6 seconds and about 1.5 in fast mode', async () => {
    const normal = await run(capture(piece('p', 'w', 'e4'), piece('p', 'b', 'd5')));
    expect(normal).toBeGreaterThan(4);
    expect(normal).toBeLessThan(6);
    director.setFastMode(true);
    const fast = await run(capture(piece('p', 'w', 'e4'), piece('p', 'b', 'd5')));
    expect(fast).toBeGreaterThan(1);
    expect(fast).toBeLessThan(1.8);
  });

  it('keeps the duellists face to face, on the board, and drops only the victim', async () => {
    const attacker = piece('p', 'w', 'e4');
    const victim = piece('p', 'b', 'd5');
    const headHeight = ({ object }) => {
      object.updateWorldMatrix(true, true);
      return object.getObjectByName('head').getWorldPosition(new THREE.Vector3()).y;
    };
    await run(capture(attacker, victim), {
      each(time) {
        if (time < 0.7 || time > 4.6) return;
        scene.updateMatrixWorld(true);
        const forward = ({ object }) => new THREE.Vector3(0, 0, 1).transformDirection(object.getObjectByName('Rig').matrixWorld);
        expect(forward(attacker).dot(forward(victim))).toBeLessThan(-0.75);
        expect(attacker.object.position.y).toBeCloseTo(0);
        expect(headHeight(attacker)).toBeGreaterThan(0.45);
        if (time < 3.7) expect(headHeight(victim)).toBeGreaterThan(0.45);
        if (time > 4.55) expect(headHeight(victim)).toBeLessThan(0.3);
      },
    });
  });

  it.each(TYPES.flatMap((a) => TYPES.slice(0, 5).map((v) => [a, v])))('%s takes %s', async (a, v) => {
    const time = await run(capture(piece(a, 'b', 'e6'), piece(v, 'w', 'd4')));
    expect(time).toBeLessThan(6);
  });

  it.each([[true, true], [true, false], [false, true]])('handles plain shapes (attacker %s, victim %s)', async (a, v) => {
    const attacker = piece('p', 'w', 'e4', a);
    const victim = piece('p', 'b', 'd5', v);
    const before = pose(victim.object);
    await run(capture(attacker, victim));
    expect(attacker.object.position.distanceTo(at('d5'))).toBeCloseTo(0);
    expect(pose(victim.object)).toEqual(before);
  });

  it('ends en passant on the destination, not on the victim', async () => {
    const attacker = piece('p', 'w', 'e5');
    await run(capture(attacker, piece('p', 'b', 'd5'), { to: 'd6', isEnPassant: true }));
    expect(attacker.object.position.distanceTo(at('d6'))).toBeCloseTo(0);
  });

  it('survives stalled frames', async () => {
    await run(capture(piece('p', 'w', 'e4'), piece('p', 'b', 'd5')), { step: 0.7, limit: 80 });
    director.update(NaN);
  });
});

describe('clean state', () => {
  const snapshot = () => ({
    camera: [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.fov, camera.zoom],
    children: [...scene.children],
  });

  it('restores the camera, the bystanders and the scene after a fight', async () => {
    const crowd = ['c4', 'e5', 'd4', 'd6', 'f4', 'c5'].map((square) => piece('p', 'w', square));
    const ctx = capture(piece('q', 'w', 'h1'), piece('n', 'b', 'd5'));
    const before = { ...snapshot(), crowd: crowd.map(({ object }) => pose(object)) };
    let moved = 0;
    let made = false;
    await run(ctx, {
      each() {
        moved = Math.max(moved, camera.position.distanceTo(new THREE.Vector3(1, 8, 9)));
        made ||= crowd.some(({ object }) => object.scale.x < 0.1);
      },
    });
    expect(moved).toBeGreaterThan(2);
    expect(made).toBe(true);
    expect({ ...snapshot(), crowd: crowd.map(({ object }) => pose(object)) }).toEqual(before);
  });

  it.each([0, 0.3, 1.06, 2, 3.8, 4.4, 5])('skips cleanly %s s into the duel', async (moment) => {
    const attacker = piece('p', 'w', 'e4');
    const victim = piece('p', 'b', 'd5');
    const bystander = piece('p', 'w', 'e5');
    const before = snapshot();
    const poses = [attacker, victim, bystander].map(({ object }) => pose(object));
    let settled = false;
    const done = director.playCapture(capture(attacker, victim)).then(() => { settled = true; });
    for (let t = 0; t < moment; t += 1 / 60) director.update(1 / 60);
    expect(settled).toBe(false);
    director.skip();
    expect(victim.object.visible).toBe(false); // cannot flash up before core removes it
    await done;
    poses[0].splice(0, 3, ...at('d5').toArray());
    expect([attacker, victim, bystander].map(({ object }) => pose(object))).toEqual(poses);
    expect(snapshot()).toEqual(before);

    // The mixers are back to standing: same pose as a piece that never fought.
    const head = (object) => object.getObjectByName('head').getWorldPosition(new THREE.Vector3()).y;
    director.update(1 / 60);
    scene.updateMatrixWorld(true);
    expect(head(attacker.object)).toBeCloseTo(head(bystander.object), 1);
    expect(head(victim.object)).toBeCloseTo(head(bystander.object), 1);
  });

  it('is safe to skip when idle and to fight again after a skip', async () => {
    expect(() => director.skip()).not.toThrow();
    const attacker = piece('p', 'w', 'e4');
    const victim = piece('p', 'b', 'd5');
    const first = director.playCapture(capture(attacker, victim));
    director.update(0.05);
    director.skip();
    await first;
    attacker.object.position.copy(at('e4'));
    expect(await run(capture(attacker, victim))).toBeGreaterThan(4);
  });

  it('rejects but still cleans up when a fight breaks', async () => {
    const attacker = piece('p', 'w', 'e4');
    const victim = piece('p', 'b', 'd5');
    const before = snapshot();
    const done = director.playCapture(capture(attacker, victim));
    for (let i = 0; i < 30; i++) director.update(1 / 60);
    const broken = vi.spyOn(camera.position, 'lerpVectors').mockImplementation(() => { throw new Error('broken'); });
    director.update(1 / 60);
    await expect(done).rejects.toThrow('broken');
    broken.mockRestore();
    expect(snapshot()).toEqual(before);
    expect(victim.object.visible).toBe(true);
  });
});
