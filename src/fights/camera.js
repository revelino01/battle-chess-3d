import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

const UP = new Vector3(0, 1, 0);

/** Moves the camera to a side view of the fight and puts it back exactly. */
export class FightCamera {
  constructor(camera) {
    this.camera = camera;
    this.home = { position: camera.position.clone(), quaternion: camera.quaternion.clone() };
    this.away = 0; // 0 = the player's view, 1 = the fight view
    this.orbit = 0;
    this.push = 0; // move closer
    this.follow = 0; // look towards where the victim falls
    this.shake = 0;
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
    this.distance = Math.max(halfHeight / slope, halfWidth / (slope * aspect));
    this.target = centre.clone().setY(centre.y + lookHeight);
  }

  update(delta) {
    this.time += delta;
    this.shake *= Math.exp(-9 * delta);
    if (!this.target) return;
    const pitch = 0.4;
    const flat = this.distance * (1 - 0.12 * this.push + 0.12 * this.follow);
    const target = this.target.clone().addScaledVector(this.along, 0.42 * this.follow);
    target.y -= 0.12 * this.follow;
    const position = this.side.clone().applyAxisAngle(UP, this.orbit).multiplyScalar(Math.cos(pitch) * flat);
    position.y = Math.sin(pitch) * flat;
    position.add(target);
    const turn = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(position, target, UP));

    this.camera.position.lerpVectors(this.home.position, position, this.away);
    this.camera.quaternion.slerpQuaternions(this.home.quaternion, turn, this.away);
    this.camera.position.y += Math.sin(this.time * 71) * this.shake;
    this.camera.position.x += Math.sin(this.time * 53) * this.shake * 0.6;
  }

  restore() {
    this.camera.position.copy(this.home.position);
    this.camera.quaternion.copy(this.home.quaternion);
    this.camera.updateMatrixWorld();
  }
}
