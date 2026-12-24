import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

const UP = new Vector3(0, 1, 0);
const EDGE = 0.4; // room beside a fighter for shoulders and hats

/** Moves the camera to a side view of the fight and puts it back exactly. */
export class FightCamera {
  constructor(camera) {
    this.camera = camera;
    this.home = { position: camera.position.clone(), quaternion: camera.quaternion.clone() };
    this.away = 0; // 0 = the player's view, 1 = the fight view
    this.orbit = 0;
    this.push = 0; // move closer
    this.drift = new Vector3(); // moves the point it looks at
    this.follow = 0; // look towards where the victim falls
    this.shake = 0;
    this.watched = []; // { actor, weight }: fighters that must stay in the picture
    this.time = 0;
  }

  /** `along` is the direction of the attack; the camera looks across it. */
  frame(centre, along, { halfWidth = 1.3, halfHeight = 0.86, lookHeight = 0.48 } = {}) {
    const side = new Vector3().crossVectors(UP, along).normalize();
    // Stay on the player's side of the fight so left and right never swap.
    if (side.dot(this.home.position.clone().sub(centre)) < 0) side.negate();
    const slope = Math.tan(MathUtils.degToRad((this.camera.fov ?? 45) / 2)) / (this.camera.zoom || 1);
    const aspect = this.camera.aspect ?? 1;
    this.side = side;
    this.along = along;
    this.slope = { x: slope * aspect, y: slope };
    this.distance = Math.max(halfHeight / slope, halfWidth / (slope * aspect));
    this.furthest = Math.max(this.distance, this.home.position.distanceTo(centre) * 1.15);
    this.target = centre.clone().setY(centre.y + lookHeight);
  }

  /** How far back to stand along `back` so that every watched fighter fits. */
  fit(target, back) {
    const right = new Vector3().crossVectors(UP, back).normalize();
    const up = new Vector3().crossVectors(back, right);
    let distance = 0;
    for (const { actor, weight } of this.watched) {
      for (const height of [0, actor.height]) {
        const down = height * actor.lying; // a body on the floor is long, not tall
        const offset = actor.position.clone().addScaledVector(actor.lyingTo, down).setY(actor.position.y + height - down)
          .sub(target).multiplyScalar(weight);
        const wide = (Math.abs(offset.dot(right)) + EDGE * weight) / this.slope.x;
        const tall = Math.abs(offset.dot(up)) / this.slope.y;
        distance = Math.max(distance, offset.dot(back) + Math.max(wide, tall) * 1.08);
      }
    }
    return Math.min(distance, this.furthest);
  }

  /** Swing round the fight in an arc, so the camera never cuts through the pieces. */
  swing(position, target) {
    const { camera, home, away } = this;
    const from = home.position.clone().sub(target);
    const to = position.clone().sub(target);
    const start = Math.atan2(from.x, from.z);
    const turn = Math.atan2(to.x, to.z) - start;
    const angle = start + Math.atan2(Math.sin(turn), Math.cos(turn)) * away;
    const radius = MathUtils.lerp(Math.hypot(from.x, from.z), Math.hypot(to.x, to.z), away);
    camera.position.set(Math.sin(angle) * radius, MathUtils.lerp(from.y, to.y, away), Math.cos(angle) * radius).add(target);

    // Look from the point the player was looking at to the fight.
    const seen = new Vector3(0, 0, -1).applyQuaternion(home.quaternion).multiplyScalar(from.length()).add(home.position);
    const look = (eye, at) => new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(eye, at, UP));
    const own = look(home.position, seen).invert().multiply(home.quaternion); // any roll the player's view has
    camera.quaternion.copy(look(camera.position, seen.lerp(target, away))).multiply(own.slerp(new Quaternion(), away));
  }

  update(delta) {
    this.time += delta;
    this.shake *= Math.exp(-9 * delta);
    if (!this.target) return;
    const pitch = 0.4;
    const flat = this.distance * (1 - 0.12 * this.push + 0.12 * this.follow);
    const target = this.target.clone().addScaledVector(this.along, 0.6 * this.follow).add(this.drift);
    target.y -= 0.12 * this.follow;
    const back = this.side.clone().applyAxisAngle(UP, this.orbit).multiplyScalar(Math.cos(pitch));
    back.y = Math.sin(pitch);
    const position = back.clone().multiplyScalar(Math.max(flat, this.fit(target, back))).add(target);
    this.swing(position, target);
    this.camera.position.y += Math.sin(this.time * 71) * this.shake;
    this.camera.position.x += Math.sin(this.time * 53) * this.shake * 0.6;
  }

  restore() {
    this.camera.position.copy(this.home.position);
    this.camera.quaternion.copy(this.home.quaternion);
    this.camera.updateMatrixWorld();
  }
}
