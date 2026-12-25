// Real models without their pictures, for tests that run without a browser.
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BoxGeometry, Mesh, PerspectiveCamera, Scene } from 'three';
import { squareToWorld } from '../../src/core/coords.js';
import { createFightDirector } from '../../src/fights/index.js';
import { Store } from '../../src/models/store.js';

export async function parse(blob) {
  const file = blob.buffer;
  const size = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + size).toString());
  const rest = file.subarray(20 + size);
  for (const key of ['materials', 'textures', 'images', 'samplers']) delete json[key];
  for (const mesh of json.meshes) for (const primitive of mesh.primitives) delete primitive.material;
  let text = JSON.stringify(json);
  text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
  const body = Buffer.from(text);
  const head = Buffer.alloc(20);
  head.write('glTF', 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + body.length + rest.length, 8);
  head.writeUInt32LE(body.length, 12);
  head.write('JSON', 16);
  const all = Buffer.concat([head, body, rest]);
  return (await new GLTFLoader().parseAsync(all.buffer.slice(all.byteOffset, all.byteOffset + all.length), '')).scene;
}

export const read = async (url) => {
  const buffer = readFileSync(`public/${url}`);
  return { buffer, size: buffer.length };
};

export async function direct({ sound = null, ...options } = {}) {
  const scene = new Scene();
  const camera = new PerspectiveCamera(42, 1.4, 0.1, 100);
  camera.position.set(0, 10.6, 7);
  camera.lookAt(0, 0.1, 0);
  camera.updateMatrixWorld(true);
  const store = new Store({ base: '', read, parse, ...options });
  const director = createFightDirector({ scene, camera, store, sound });
  await director.load();
  return { scene, camera, store, director };
}

export const OTHER = { w: 'b', b: 'w' };

/** A small board: put pieces on squares and let one take another. */
export async function board(options) {
  const world = await direct(options);
  const { scene, director, camera } = world;
  const put = (type, color, square, simple = false) => {
    const object = simple ? new Mesh(new BoxGeometry(0.5, 0.9, 0.5)) : director.createPiece(type, color);
    const { x, z } = squareToWorld(square);
    object.position.set(x, 0, z);
    scene.add(object);
    return { type, color, square, object };
  };
  /** Frames until the promise settles; each(t) after every frame. */
  const run = async (promise, { step = 1 / 60, most = 12, each = () => {}, until = Infinity } = {}) => {
    let done = false;
    let error = null;
    promise.then(() => { done = true; }, (e) => { done = true; error = e; });
    let t = 0;
    while (!done && t < most && t < until) {
      director.update(step);
      t += step;
      for (let i = 0; i < 4; i++) await null;
      if (!done) each(t);
    }
    if (error) throw error;
    return { t, done };
  };
  const take = (attacker, victim, { to = victim.square, promotion = null } = {}) => director.playCapture({ attacker, victim, to, isEnPassant: to !== victim.square, promotion });
  const view = () => [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.fov];
  /** Everything a fight adds has to be gone again. */
  const calm = async () => { for (let i = 0; i < 50; i++) { director.update(1 / 30); await null; } };
  return { ...world, put, run, take, view, calm };
}
