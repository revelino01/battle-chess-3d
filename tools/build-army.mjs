// Builds public/assets/army.glb from the KayKit Adventurers pack (CC0).
//
//   git clone --depth 1 https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 <dir>
//   node tools/build-army.mjs <dir>
//
// Each chess piece becomes one skinned mesh: body, weapon and our own headgear
// merged on the shared KayKit skeleton. Only the clips the game uses are kept.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SLOTS } from '../src/fights/palette.js';

const packDir = process.argv[2];
if (!packDir) throw new Error('Usage: node tools/build-army.mjs <KayKit Adventurers pack directory>');
const modelDir = join(packDir, 'addons/kaykit_character_pack_adventures/Characters/gltf');
const outFile = 'public/assets/army.glb';

const CLIPS = [
  'Idle', 'Running_A', 'Walking_A', 'Jump_Full_Short', 'Hit_A', 'Death_A', 'Death_B', 'Block', 'Block_Hit',
  '1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Slice_Horizontal',
  '1H_Melee_Attack_Stab', '2H_Melee_Attack_Chop', '2H_Melee_Attack_Slice', 'Dualwield_Melee_Attack_Slice',
  'Spellcast_Shoot', '2H_Melee_Attack_Spin', '2H_Melee_Attack_Stab', '2H_Melee_Idle', 'Block_Attack',
  'Cheer', 'Dodge_Backward', 'Dualwield_Melee_Attack_Chop', 'Dualwield_Melee_Attack_Stab', 'Hit_B',
  'Jump_Start', 'Jump_Idle', 'Spellcast_Long', 'Spellcast_Raise', 'Walking_C', 'Walking_Backwards',
];

// Which palette slot each 8x4 texture cell of the original models becomes.
const CELLS = {
  Barbarian: {
    '0,0': 'skin', '1,0': 'hairGrey', '2,0': 'eye', '3,0': 'gold', '6,0': 'accent', '7,0': 'leather',
    '0,1': 'cloth', '1,1': 'cloth', '2,1': 'cloth2', '7,1': 'leather', '3,2': 'leather', '7,2': 'cloth2',
    '3,1': 'blade', '2,2': 'accent', '0,2': 'gold', '5,1': 'wood',
  },
  Knight: {
    '0,0': 'skin', '1,0': 'hairGrey', '2,0': 'eye', '3,0': 'metal', '4,0': 'metalDark', '6,0': 'leather',
    '7,0': 'cloth', '0,1': 'accent', '1,1': 'gold', '2,1': 'gold', '7,1': 'metalDark',
    '3,1': 'blade', '5,1': 'leather', '6,1': 'accent', '2,2': 'accent',
  },
  Mage: {
    '0,0': 'skin', '1,0': 'hairDark', '2,0': 'eye', '3,0': 'gold', '4,0': 'gold', '5,0': 'leather',
    '0,1': 'cloth', '1,1': 'accent', '2,1': 'accent', '7,1': 'cloth2', '0,2': 'gold', '2,2': 'accent',
    '3,2': 'leather', '7,2': 'skin', '3,1': 'gold', '5,1': 'wood', '6,2': 'accent',
  },
  Rogue: {
    '0,0': 'skin', '1,0': 'hairBrown', '2,0': 'eye', '3,0': 'gold', '5,0': 'leather', '6,0': 'leather',
    '0,1': 'accent', '1,1': 'cloth', '7,1': 'leather', '3,2': 'leather', '5,2': 'leather',
    '2,1': 'gold', '3,1': 'blade', '6,1': 'leather',
  },
};
CELLS.Rogue_Hooded = CELLS.Rogue;

const body = (name, extra = []) =>
  ['ArmLeft', 'ArmRight', 'Body', 'LegLeft', 'LegRight', ...extra].map((part) => `${name}_${part}`);

const RECIPES = {
  p: [
    { from: 'Rogue_Hooded', meshes: ['Rogue_ArmLeft', 'Rogue_ArmRight', 'Rogue_Body', 'Rogue_LegLeft', 'Rogue_LegRight', 'Rogue_Head_Hooded', 'Rogue_Cape'] },
    { from: 'Knight', meshes: ['1H_Sword', 'Round_Shield'] },
  ],
  n: [
    { from: 'Knight', meshes: [...body('Knight', ['Cape']), '1H_Sword', 'Badge_Shield'] },
    { gear: horseHead, bone: 'head' },
  ],
  b: [
    { from: 'Mage', meshes: [...body('Mage', ['Head', 'Cape']), '2H_Staff'] },
    { gear: mitre, bone: 'head' },
  ],
  r: [
    { from: 'Barbarian', meshes: [...body('Barbarian'), '2H_Axe'] },
    { gear: towerHelm, bone: 'head' },
  ],
  q: [
    { from: 'Rogue', meshes: [...body('Rogue', ['Head', 'Cape']), 'Knife', 'Knife_Offhand'] },
    { gear: gown, bone: 'hips' },
    { gear: queenCrown, bone: 'head' },
  ],
  k: [
    { from: 'Knight', meshes: [...body('Knight', ['Cape']), '2H_Sword'], cells: { '3,0': 'cloth' } },
    { from: 'Barbarian', meshes: ['Barbarian_Head'] },
    { gear: kingCrown, bone: 'head' },
  ],
};

// ---------- Headgear. Coordinates are local to the bone: y up, z forward. ----------

function paint(geometry, slot, { flat = true } = {}) {
  let g = geometry;
  if (flat && g.index) g = g.toNonIndexed();
  if (flat) g.computeVertexNormals();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  const uv = new Float32Array(g.attributes.position.count * 2);
  for (let i = 0; i < uv.length / 2; i++) {
    const down = (max.y - g.attributes.position.getY(i)) / (max.y - min.y || 1);
    uv[i * 2] = (SLOTS.indexOf(slot) + 0.45) / SLOTS.length;
    uv[i * 2 + 1] = 0.05 + down * 0.8;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function box(slot, size, at, turn = [0, 0, 0], taper = [1, 1]) {
  const g = new THREE.BoxGeometry(...size);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * taper[0], p.getY(i), p.getZ(i) * taper[1]);
  }
  g.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at);
  return paint(g, slot);
}

const ball = (slot, r, at) => paint(new THREE.IcosahedronGeometry(r, 1).translate(...at), slot);

function lathe(slot, points, segments = 16) {
  return paint(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments), slot);
}

function ringOf(count, make) {
  return Array.from({ length: count }, (_, i) => make((i / count) * Math.PI * 2)).flat();
}

function crown({ y, r, flare, band, spike, count, tip }) {
  // Points lean outwards from the top of the band, each with a ball on its tip.
  const lean = flare * 1.6;
  const base = r + flare * 0.5 - 0.03;
  const tipOut = base + Math.sin(lean) * spike;
  const tipUp = y + band + Math.cos(lean) * spike;
  return [
    lathe('gold', [[r - 0.05, y], [r, y], [r + flare * 0.5, y + band], [r - 0.05 + flare * 0.5, y + band], [r - 0.05, y]], 20),
    ...ringOf(count, (a) => {
      const g = new THREE.ConeGeometry(0.15, spike, 4).scale(1, 1, 0.45);
      g.translate(0, spike / 2 - 0.03, 0).rotateX(lean).translate(0, y + band, base).rotateY(a);
      return [
        paint(g, 'gold'),
        ball(tip, 0.062, [Math.sin(a) * tipOut, tipUp, Math.cos(a) * tipOut]),
      ];
    }),
    ...ringOf(count, (a) => ball('accent', 0.05, [Math.sin(a) * (r + 0.02), y + band / 2, Math.cos(a) * (r + 0.02)])),
  ];
}

function kingCrown() {
  return [
    ...crown({ y: 0.7, r: 0.5, flare: 0.06, band: 0.17, spike: 0.24, count: 8, tip: 'gold' }),
    lathe('accent', [[0.47, 0.82], [0.44, 1.0], [0.3, 1.14], [0, 1.2]], 16),
    ball('gold', 0.09, [0, 1.24, 0]),
    box('gold', [0.09, 0.36, 0.09], [0, 1.45, 0]),
    box('gold', [0.27, 0.09, 0.09], [0, 1.49, 0]),
  ];
}

function queenCrown() {
  return [
    ...crown({ y: 0.74, r: 0.42, flare: 0.16, band: 0.13, spike: 0.36, count: 7, tip: 'accent' }),
    lathe('cloth', [[0.4, 0.8], [0.34, 0.98], [0, 1.08]], 14),
  ];
}

function mitre() {
  // Round at the brow, squeezed to a ridge at the top like a bishop's hat.
  const shape = (inflate) => {
    const pts = [[0.56, 0.56], [0.6, 0.72], [0.6, 0.92], [0.5, 1.18], [0.3, 1.45], [0.0, 1.66]];
    const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x * inflate, y)), 20);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = THREE.MathUtils.clamp((p.getY(i) - 0.72) / 0.8, 0, 1);
      p.setZ(i, p.getZ(i) * (1 - 0.55 * k));
    }
    return g;
  };
  const lean = -0.57;
  return [
    paint(shape(1), 'cloth'),
    lathe('gold', [[0.57, 0.55], [0.64, 0.56], [0.65, 0.72], [0.58, 0.73]], 20),
    box('accent', [0.11, 0.62, 0.06], [0, 1.08, 0.41], [lean, 0, 0]),
    box('accent', [0.36, 0.11, 0.06], [0, 1.16, 0.36], [lean, 0, 0]),
    box('accent', [0.11, 0.62, 0.06], [0, 1.08, -0.41], [-lean, 0, 0]),
    ball('gold', 0.075, [0, 1.69, 0]),
  ];
}

function towerHelm() {
  const r = 0.56;
  return [
    lathe('cloth2', [[0.3, 0.0], [r + 0.08, 0.0], [r + 0.08, 0.12], [r, 0.16]], 12),
    lathe('cloth', [[r, 0.14], [r - 0.03, 0.86]], 12),
    lathe('cloth2', [[r - 0.03, 0.84], [r + 0.13, 0.96], [r + 0.13, 1.08], [0, 1.08]], 12),
    ...ringOf(6, (a) => {
      const g = new THREE.BoxGeometry(0.36, 0.26, 0.17).translate(0, 1.2, r + 0.04).rotateY(a);
      return paint(g, 'cloth');
    }),
    // Stones that stand proud of the wall.
    ...[[0.95, 0.3], [2.0, 0.62], [2.9, 0.34], [3.8, 0.66], [4.7, 0.3], [5.45, 0.68], [0.85, 0.7]].map(([a, y]) =>
      paint(new THREE.BoxGeometry(0.24, 0.13, 0.08).translate(0, y, r - 0.03).rotateY(a), 'cloth2')),
    // The gate doubles as a visor with two eyes in the dark.
    box('shadow', [0.62, 0.22, 0.1], [0, 0.52, r - 0.05]),
    box('gold', [0.72, 0.06, 0.1], [0, 0.66, r - 0.02]),
    box('eyeWhite', [0.12, 0.12, 0.05], [-0.15, 0.52, r]),
    box('eyeWhite', [0.12, 0.12, 0.05], [0.15, 0.52, r]),
  ];
}

function horseHead() {
  const mane = [];
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    mane.push(box('accent', [0.13, 0.27, 0.26], [0, 1.24 - t * 1.05, -0.2 - Math.sin(t * 1.9) * 0.23], [-0.5 - t * 0.35, 0, 0], [0.6, 0.7]));
  }
  return [
    // Neck, skull, muzzle and nose.
    box('cloth', [0.62, 0.95, 0.74], [0, 0.4, -0.03], [0.08, 0, 0], [0.76, 0.8]),
    box('cloth', [0.56, 0.52, 0.66], [0, 0.93, 0.12], [0.2, 0, 0], [0.8, 0.8]),
    box('cloth', [0.44, 0.6, 0.42], [0, 0.73, 0.45], [-1.02, 0, 0], [0.86, 0.86]),
    box('cloth2', [0.42, 0.24, 0.36], [0, 0.59, 0.69], [-1.02, 0, 0], [0.92, 0.9]),
    // Ears, eyes, nostrils.
    box('cloth', [0.15, 0.32, 0.12], [-0.17, 1.29, 0.0], [-0.1, 0, 0.18], [0.15, 0.3]),
    box('cloth', [0.15, 0.32, 0.12], [0.17, 1.29, 0.0], [-0.1, 0, -0.18], [0.15, 0.3]),
    ...[-1, 1].flatMap((s) => [
      ball('eyeWhite', 0.095, [s * 0.235, 0.98, 0.31]),
      ball('eye', 0.062, [s * 0.285, 0.98, 0.35]),
      ball('shadow', 0.04, [s * 0.1, 0.64, 0.83]),
    ]),
    // Bridle.
    box('gold', [0.5, 0.07, 0.47], [0, 0.77, 0.51], [-1.02, 0, 0]),
    box('gold', [0.6, 0.07, 0.62], [0, 0.78, 0.18], [-0.3, 0, 0]),
    ...mane,
    box('accent', [0.15, 0.24, 0.16], [0, 1.16, 0.26], [0.7, 0, 0], [0.5, 0.6]),
  ];
}

function gown() {
  // The hips bone sits 0.4 above the floor, so -0.37 just clears it.
  return [
    lathe('accent', [[0.33, 0.16], [0.4, 0.02], [0.47, -0.16], [0.55, -0.31]], 14),
    lathe('gold', [[0.54, -0.29], [0.57, -0.31], [0.58, -0.36], [0.53, -0.36]], 14),
  ];
}

// ---------- Reading the pack ----------

const COMPONENT = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function readGlb(file) {
  const bytes = readFileSync(file);
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8'));
  const bin = bytes.subarray(28 + jsonLength);
  const read = (index) => {
    const a = json.accessors[index];
    const view = json.bufferViews[a.bufferView];
    const width = WIDTH[a.type];
    const Type = COMPONENT[a.componentType];
    if (view.byteStride && view.byteStride !== width * Type.BYTES_PER_ELEMENT) throw new Error('Interleaved data is not supported');
    const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return new Type(new Uint8Array(bin.subarray(start, start + a.count * width * Type.BYTES_PER_ELEMENT)).buffer);
  };
  return { json, read };
}

const models = Object.fromEntries(
  Object.keys(CELLS).map((name) => [name, readGlb(join(modelDir, `${name}.glb`))]),
);

const rig = models.Knight;
const jointNames = rig.json.skins[0].joints.map((n) => rig.json.nodes[n].name);
const isRealBone = (name) => !/IK|control/.test(name);
const bones = jointNames.filter(isRealBone);
const inverseBinds = rig.read(rig.json.skins[0].inverseBindMatrices);
const inverseBind = (bone) => new THREE.Matrix4().fromArray(inverseBinds, jointNames.indexOf(bone) * 16);

function setSkin(g, joints, weights) {
  g.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4, true));
}

/** Fix geometry given in a bone's space to that bone. */
function attach(g, bone, local = new THREE.Matrix4()) {
  g.applyMatrix4(inverseBind(bone).invert().multiply(local));
  const count = g.attributes.position.count;
  const joints = new Uint8Array(count * 4);
  const weights = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    joints[i * 4] = bones.indexOf(bone);
    weights[i * 4] = 255;
  }
  setSkin(g, joints, weights);
  return g;
}

function packPart(from, meshName, overrides) {
  const { json, read } = models[from];
  const nodeIndex = json.nodes.findIndex((n) => n.name === meshName && n.mesh !== undefined);
  if (nodeIndex < 0) throw new Error(`${from} has no mesh ${meshName}`);
  const node = json.nodes[nodeIndex];
  const [primitive] = json.meshes[node.mesh].primitives;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(read(primitive.attributes.POSITION), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(read(primitive.attributes.NORMAL), 3));
  g.setIndex(new THREE.BufferAttribute(read(primitive.indices), 1));

  const uv = read(primitive.attributes.TEXCOORD_0);
  for (let i = 0; i < uv.length; i += 2) {
    const u = (uv[i] - Math.floor(uv[i])) * 8;
    const v = (uv[i + 1] - Math.floor(uv[i + 1])) * 4;
    const cell = `${Math.floor(u)},${Math.floor(v)}`;
    const slot = overrides[cell] ?? CELLS[from][cell];
    if (!slot) throw new Error(`${from}/${meshName}: no colour for cell ${cell}`);
    uv[i] = (SLOTS.indexOf(slot) + THREE.MathUtils.clamp(u % 1, 0.06, 0.94)) / SLOTS.length;
    uv[i + 1] = THREE.MathUtils.clamp(v % 1, 0.02, 0.98);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

  if (node.skin === undefined) {
    const parent = json.nodes.find((n) => n.children?.includes(nodeIndex));
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...(node.translation ?? [0, 0, 0])),
      new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
      new THREE.Vector3(...(node.scale ?? [1, 1, 1])),
    );
    return attach(g, parent.name, local);
  }

  const joints = read(primitive.attributes.JOINTS_0);
  const weights = read(primitive.attributes.WEIGHTS_0);
  const max = weights instanceof Float32Array ? 1 : weights instanceof Uint16Array ? 65535 : 255;
  const outJoints = new Uint8Array(joints.length);
  const outWeights = new Uint8Array(joints.length);
  for (let v = 0; v < joints.length; v += 4) {
    let sum = 0;
    for (let k = v; k < v + 4; k++) {
      outWeights[k] = Math.round((weights[k] / max) * 255);
      if (!outWeights[k]) continue;
      sum += outWeights[k];
      const bone = bones.indexOf(jointNames[joints[k]]);
      if (bone < 0) throw new Error(`${meshName} uses control bone ${jointNames[joints[k]]}`);
      outJoints[k] = bone;
    }
    outWeights[v + [0, 1, 2, 3].reduce((a, b) => (outWeights[v + b] > outWeights[v + a] ? b : a))] += 255 - sum;
  }
  setSkin(g, outJoints, outWeights);
  return g;
}

function buildPiece(recipe) {
  const parts = recipe.flatMap((item) =>
    item.gear
      ? item.gear().map((g) => attach(g, item.bone))
      : item.meshes.map((name) => packPart(item.from, name, item.cells ?? {})),
  );
  return mergeGeometries(parts.map((g) => {
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    return g;
  }));
}

// ---------- Writing the .glb ----------

const chunks = [];
let offset = 0;
const out = {
  asset: { version: '2.0', generator: 'battle-chess-3d tools/build-army.mjs' },
  scene: 0,
  scenes: [{ nodes: [] }],
  nodes: [], meshes: [], skins: [], animations: [], accessors: [], bufferViews: [], buffers: [],
  materials: [{ name: 'army', doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.65 } }],
};

function accessor(array, type, extra = {}) {
  const componentType = { Int16Array: 5122, Uint8Array: 5121, Uint16Array: 5123, Float32Array: 5126 }[array.constructor.name];
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
  const pad = (4 - (bytes.length % 4)) % 4;
  const { target, ...rest } = extra;
  out.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target && { target }) });
  chunks.push(bytes, Buffer.alloc(pad));
  offset += bytes.length + pad;
  out.accessors.push({ bufferView: out.bufferViews.length - 1, componentType, count: array.length / WIDTH[type], type, ...rest });
  return out.accessors.length - 1;
}

function bounds(array, width) {
  const min = Array(width).fill(Infinity);
  const max = Array(width).fill(-Infinity);
  array.forEach((value, i) => {
    min[i % width] = Math.min(min[i % width], value);
    max[i % width] = Math.max(max[i % width], value);
  });
  return { min, max };
}

// Skeleton: the armature node plus real bones, in the pack's hierarchy.
const nodeOf = new Map();
function addBone(sourceIndex) {
  const { name, translation, rotation, scale, children = [] } = rig.json.nodes[sourceIndex];
  const node = { name, translation, rotation, scale };
  const index = out.nodes.push(node) - 1;
  nodeOf.set(name, index);
  const kept = children.filter((c) => rig.json.nodes[c].mesh === undefined && isRealBone(rig.json.nodes[c].name));
  if (kept.length) node.children = kept.map(addBone);
  return index;
}
const rigRoot = addBone(rig.json.nodes.findIndex((n) => n.name === 'Rig'));

out.skins.push({
  joints: bones.map((b) => nodeOf.get(b)),
  inverseBindMatrices: accessor(new Float32Array(bones.flatMap((b) => inverseBind(b).elements)), 'MAT4'),
});

const meshNodes = Object.entries(RECIPES).map(([type, recipe]) => {
  const g = buildPiece(recipe);
  const a = g.attributes;
  const vertexData = { target: 34962 };
  const uv = Uint16Array.from(a.uv.array, (x) => Math.round(x * 65535));
  out.meshes.push({
    name: type,
    primitives: [{
      material: 0,
      indices: accessor(Uint16Array.from(g.index.array), 'SCALAR', { target: 34963 }),
      attributes: {
        POSITION: accessor(a.position.array, 'VEC3', { ...vertexData, ...bounds(a.position.array, 3) }),
        NORMAL: accessor(a.normal.array, 'VEC3', vertexData),
        TEXCOORD_0: accessor(uv, 'VEC2', { ...vertexData, normalized: true }),
        JOINTS_0: accessor(a.skinIndex.array, 'VEC4', vertexData),
        WEIGHTS_0: accessor(a.skinWeight.array, 'VEC4', { ...vertexData, normalized: true }),
      },
    }],
  });
  console.log(type, a.position.count, 'vertices', g.index.count / 3, 'triangles');
  return out.nodes.push({ name: `piece-${type}`, mesh: out.meshes.length - 1, skin: 0 }) - 1;
});
out.scenes[0].nodes = [rigRoot, ...meshNodes];

for (const clipName of CLIPS) {
  const source = rig.json.animations.find((a) => a.name === clipName);
  if (!source) throw new Error(`No clip ${clipName}`);
  const animation = { name: clipName, channels: [], samplers: [] };
  const times = new Map();
  for (const { sampler, target } of source.channels) {
    const bone = rig.json.nodes[target.node].name;
    if (!nodeOf.has(bone) || target.path === 'scale') continue;
    const s = source.samplers[sampler];
    if (s.interpolation && s.interpolation !== 'LINEAR') throw new Error(`Unexpected ${s.interpolation}`);
    if (!times.has(s.input)) {
      const t = rig.read(s.input);
      times.set(s.input, accessor(t, 'SCALAR', bounds(t, 1)));
    }
    const values = rig.read(s.output);
    // Dodges travel inside the clip. The fight moves the piece itself, so keep only the lean.
    if (clipName.startsWith('Dodge_') && target.path === 'translation' && bone === 'root') {
      for (let i = 0; i < values.length; i += 3) {
        values[i] = values[0];
        values[i + 2] = values[2];
      }
    }
    const output = target.path === 'rotation'
      ? accessor(Int16Array.from(values, (x) => Math.round(x * 32767)), 'VEC4', { normalized: true })
      : accessor(values, 'VEC3');
    animation.samplers.push({ input: times.get(s.input), output });
    animation.channels.push({ sampler: animation.samplers.length - 1, target: { node: nodeOf.get(bone), path: target.path } });
  }
  out.animations.push(animation);
}

out.buffers.push({ byteLength: offset });
let json = Buffer.from(JSON.stringify(out));
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, ' ')]);
const header = (length, type) => {
  const b = Buffer.alloc(8);
  b.writeUInt32LE(length, 0);
  b.writeUInt32LE(type, 4);
  return b;
};
const start = Buffer.alloc(12);
start.write('glTF', 0);
start.writeUInt32LE(2, 4);
start.writeUInt32LE(12 + 8 + json.length + 8 + offset, 8);
mkdirSync('public/assets', { recursive: true });
writeFileSync(outFile, Buffer.concat([start, header(json.length, 0x4e4f534a), json, header(offset, 0x004e4942), ...chunks]));
console.log(outFile, ((20 + json.length + 8 + offset) / 1024).toFixed(0), 'KiB');
