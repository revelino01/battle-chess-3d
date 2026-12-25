// Real models without their pictures, for tests that run without a browser.
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PerspectiveCamera, Scene } from 'three';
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

export async function direct(options = {}) {
  const scene = new Scene();
  const camera = new PerspectiveCamera(42, 1.4, 0.1, 100);
  camera.position.set(0, 10.6, 7);
  camera.lookAt(0, 0.1, 0);
  camera.updateMatrixWorld(true);
  const store = new Store({ base: '', read, parse, ...options });
  const director = createFightDirector({ scene, camera, store });
  await director.load();
  return { scene, camera, store, director };
}
