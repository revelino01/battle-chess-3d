import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ACTS } from '../../src/beasts/acts.js';
import { V } from '../../src/beasts/rig.js';

export const FOLDER = 'public/assets/beasts';
export const ARMIES = ['ice', 'volcano'];

export function open(path) {
  const file = readFileSync(path);
  const size = file.readUInt32LE(12);
  return { json: JSON.parse(file.subarray(20, 20 + size).toString()), rest: file.subarray(20 + size), bytes: file.length };
}

/** A model without its pictures, which need a browser. */
export async function scene(path) {
  const { json, rest } = open(path);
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

export async function load(piece, army, light = false) {
  const kind = ACTS[piece];
  return kind.make(army, await scene(`${FOLDER}/${piece}-${army}${light ? '-light' : ''}.glb`));
}

export const triangles = (json) => json.meshes.flatMap((m) => m.primitives).reduce((sum, p) => sum + json.accessors[p.indices].count / 3, 0);

/** Every corner of the skin as it is now, in metres; `every` skips some for speed. */
export function skin(rig, every = 1) {
  rig.write();
  rig.group.updateMatrixWorld(true);
  rig.mesh.skeleton.update();
  const undo = rig.group.matrixWorld.clone().invert();
  const out = [];
  for (let i = 0; i < rig.mesh.geometry.attributes.position.count; i += every) {
    out.push(rig.mesh.getVertexPosition(i, V()).applyMatrix4(rig.mesh.matrixWorld).applyMatrix4(undo));
  }
  return out;
}

/** The largest distance from the middle of the square, sideways and ahead. */
export const spread = (points) => Math.max(...points.map((p) => Math.max(Math.abs(p.x), Math.abs(p.z))));
