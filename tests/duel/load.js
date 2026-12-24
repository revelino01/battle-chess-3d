import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Pawn } from '../../src/duel/pawn.js';

export const FOLDER = 'public/assets/duel';
export const ARMIES = ['ice', 'volcano'];

export function open(army) {
  const file = readFileSync(`${FOLDER}/${army}.glb`);
  const size = file.readUInt32LE(12);
  return { json: JSON.parse(file.subarray(20, 20 + size).toString()), rest: file.subarray(20 + size) };
}

/** The model without its pictures, which need a browser. */
export async function load(army) {
  const { json, rest } = open(army);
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
  const gltf = await new GLTFLoader().parseAsync(all.buffer.slice(all.byteOffset, all.byteOffset + all.length), '');
  return new Pawn(army, gltf.scene);
}
