import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Actor } from '../../src/pieces/actor.js';
import { fileOf } from '../../src/pieces/roster.js';

export const pathOf = (army, rank, light) => `public/${fileOf(army, rank, light)}`;

export function open(path) {
  const file = readFileSync(path);
  const size = file.readUInt32LE(12);
  return { json: JSON.parse(file.subarray(20, 20 + size).toString()), rest: file.subarray(20 + size), bytes: file.length };
}

export const triangles = ({ json }) => json.meshes.flatMap((m) => m.primitives).reduce((sum, p) => sum + json.accessors[p.indices].count / 3, 0);
export const bonesOf = ({ json }) => json.skins[0].joints.map((i) => json.nodes[i].name);

/** The model without its pictures, which need a browser. */
export async function load(army, rank, light = true) {
  const { json, rest } = open(pathOf(army, rank, light));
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
  return new Actor(army, rank, gltf.scene);
}

/** Plays a movement from its start and calls `look(t)` after every step. */
export function play(actor, action, seconds, look, step = 1 / 60) {
  actor.home = { x: 0, z: 0, yaw: 0 };
  actor.reset();
  actor.play(action);
  actor.from = null;
  for (let t = step; t <= seconds; t += step) {
    actor.update(step);
    if (actor.action !== action) break;
    look(t);
  }
}

const LEGS = [['thigh_l', 'calf_l', 0.070], ['thigh_r', 'calf_r', 0.070], ['calf_l', 'foot_l', 0.050], ['calf_r', 'foot_r', 0.050]];

/** How deep the cloth goes into the flesh of the legs anywhere, also between its bones. */
export function depth({ body }) {
  let worst = 0;
  for (const { chains, closed } of body.cloths) {
    for (let c = 0; c < chains.length; c++) {
      const next = chains[c + 1] ?? (closed ? chains[0] : null);
      for (let r = 1; r < chains[c].length; r++) {
        const nodes = [chains[c][r].now, chains[c][r].now.clone().lerp(chains[c][r - 1].now, 0.5)];
        if (next) nodes.push(chains[c][r].now.clone().lerp(next[r].now, 0.5));
        for (const at of nodes) {
          for (const [from, to, radius] of LEGS) {
            const line = body.p[to].clone().sub(body.p[from]);
            const k = Math.min(1, Math.max(0, at.clone().sub(body.p[from]).dot(line) / line.lengthSq()));
            worst = Math.max(worst, radius - at.distanceTo(body.p[from].clone().addScaledVector(line, k)));
          }
        }
      }
    }
  }
  return worst;
}
