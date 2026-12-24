import {
  AnimationMixer, Euler, Group, LoopOnce, LoopRepeat, Matrix4, MeshStandardMaterial, Quaternion,
  QuaternionKeyframeTrack, Sphere, Vector3, VectorKeyframeTrack, DoubleSide,
} from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { createPalette } from './palette.js';

export const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];

const SCALE = { p: 0.46, n: 0.48, b: 0.5, r: 0.52, q: 0.52, k: 0.53 };

// From the grip to the end of the weapon, in model units.
const WEAPON_LENGTH = { p: 1.44, n: 1.44, b: 1.25, r: 1.36, q: 0.98, k: 2 };

// How a piece carries its weapons while it waits on its square. The pack's idle
// points them forwards, which would reach into the next square.
// tilt is [forwards, sideways] from upright; lift slides the grip along the shaft.
const CARRY = {
  p: { 'handslot.r': { tilt: [0.22, 0.1] } },
  n: { 'handslot.r': { tilt: [0.22, 0.1] } },
  b: { 'handslot.r': { tilt: [0.04, 0.06], lift: 0.32 } },
  r: { 'handslot.r': { tilt: [0.1, 0.12], turn: Math.PI / 2 } },
  q: { 'handslot.r': { tilt: [0.7, 0.2] }, 'handslot.l': { tilt: [0.7, -0.2] } },
  k: { 'handslot.r': { tilt: [0.08, 0.04], turn: Math.PI / 2 } },
};

const trackName = (bone) => bone.replace('.', '');

/** The idle clip with the weapon hands turned so the weapons stand upright. */
function makeRestClip(type, root, idle) {
  const mixer = new AnimationMixer(root);
  mixer.clipAction(idle).play();
  mixer.setTime(0);
  root.updateMatrixWorld(true);
  const rest = idle.clone();
  rest.name = 'Rest';
  for (const [bone, { tilt, turn = 0, lift = 0 }] of Object.entries(CARRY[type])) {
    const node = root.getObjectByName(trackName(bone));
    const wanted = new Matrix4().makeRotationFromEuler(new Euler(tilt[0], turn, tilt[1], 'XZY'));
    const parent = new Matrix4().extractRotation(node.parent.matrixWorld);
    const local = new Quaternion().setFromRotationMatrix(parent.invert().multiply(wanted));
    const shift = new Vector3(0, lift, 0).applyQuaternion(local).add(node.position);
    rest.tracks = rest.tracks.filter((track) => !track.name.startsWith(`${node.name}.`));
    rest.tracks.push(
      new QuaternionKeyframeTrack(`${node.name}.quaternion`, [0], local.toArray()),
      new VectorKeyframeTrack(`${node.name}.position`, [0], shift.toArray()),
    );
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
  return rest;
}

/** One animated character on the board. */
class Character {
  constructor(type, object, clips) {
    this.type = type;
    this.object = object;
    this.scale = SCALE[type];
    this.clips = clips;
    this.mixer = new AnimationMixer(object);
    this.current = null;
    this.rest();
  }

  /** Cross-fade to a clip. A one-off clip holds its last pose. */
  play(name, { fade = 0.12, rate = 1, from = 0, loop = false } = {}) {
    const next = this.mixer.clipAction(this.clips.get(name));
    next.reset();
    next.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = true;
    next.timeScale = rate;
    next.time = from;
    next.play();
    if (this.current && this.current !== next) {
      if (fade > 0) next.crossFadeFrom(this.current, fade, false);
      else this.current.stop();
    }
    this.current = next;
  }

  /** The weapon is stopped by a block and springs back the way it came. */
  rebound() {
    if (this.current) this.current.timeScale = -0.45;
  }

  /** Back to standing on the board, dropping whatever was playing. */
  rest(phase = 0) {
    this.mixer.stopAllAction();
    this.current = null;
    this.play('Rest', { fade: 0, from: phase, loop: true, rate: 0.7 });
    this.mixer.update(0);
  }

  bonePosition(bone, target = new Vector3()) {
    this.object.updateWorldMatrix(true, true);
    return this.object.getObjectByName(trackName(bone)).getWorldPosition(target);
  }

  /** A point on the weapon: 0 is the grip, 1 the tip. */
  weaponPoint(along = 0.6, hand = 'r') {
    this.object.updateWorldMatrix(true, true);
    const grip = this.object.getObjectByName(`handslot${hand}`);
    return grip.localToWorld(new Vector3(0, WEAPON_LENGTH[this.type] * along, 0));
  }

  update(delta) {
    this.mixer.update(delta);
  }
}

/** Turns the loaded army.glb into a factory for independent pieces. */
export function createArmy(gltf) {
  const clips = new Map(gltf.animations.map((clip) => [clip.name, clip]));
  const materials = Object.fromEntries(['w', 'b'].map((color) => [
    color,
    new MeshStandardMaterial({ name: `army-${color}`, map: createPalette(color), roughness: 0.62, metalness: 0, side: DoubleSide }),
  ]));

  const templates = new Map(TYPES.map((type) => {
    const root = cloneSkinned(gltf.scene);
    root.children.filter((child) => child.name.startsWith('piece-') && child.name !== `piece-${type}`)
      .forEach((child) => root.remove(child));
    return [type, { root, clips: new Map(clips).set('Rest', makeRestClip(type, root, clips.get('Idle'))) }];
  }));

  let made = 0;
  return {
    create(type, color) {
      const template = templates.get(type);
      if (!template || !materials[color]) return null;
      const model = cloneSkinned(template.root); // own skeleton, shared geometry
      model.traverse((node) => {
        if (!node.isSkinnedMesh) return;
        node.material = materials[color];
        node.castShadow = true;
        node.receiveShadow = true;
        // Big enough for every pose, so a falling piece is never culled.
        node.boundingSphere = new Sphere(new Vector3(0, 1.2, 0), 3.2);
      });
      model.scale.setScalar(SCALE[type]);
      model.rotation.y = color === 'w' ? Math.PI : 0;
      const object = new Group();
      object.name = `${color}${type}`;
      object.add(model);
      const character = new Character(type, object, template.clips);
      character.rest((made++ * 0.37) % 1); // so the ranks do not breathe in step
      return character;
    },
  };
}
