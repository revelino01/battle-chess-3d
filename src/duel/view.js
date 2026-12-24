import { MathUtils, Vector3 } from 'three';
import { Track } from './tracks.js';

// Camera moves in fight time. side: round the fight in degrees (0 looks across
// it, positive is behind the one who falls), lift in degrees, far in metres,
// then the point looked at: along the fight (towards the loser) and height.
const SHOT = new Track([
  { t: 0.0, v: [-34, 7, 6.6, 0, 1.05] },
  { t: 1.5, v: [-10, 5, 4.9, 0, 1.12] },
  { t: 2.3, v: [10, 3, 4.1, 0.05, 1.18] },
  { t: 3.1, v: [22, 4, 3.9, 0.0, 1.18] },
  { t: 3.95, v: [4, 0, 3.7, 0.05, 1.28] },
  { t: 4.66, v: [-14, 3, 3.6, 0.15, 1.18] },
  { t: 5.2, v: [-27, 2, 3.1, 0.25, 1.20] },
  { t: 5.42, v: [-31, 2, 2.75, 0.42, 1.22] },
  { t: 5.75, v: [-35, 4, 2.7, 0.52, 1.16] },
  { t: 6.4, v: [-24, 6, 3.9, 0.35, 0.92] },
  { t: 7.1, v: [-10, 10, 4.7, 0.30, 0.74] },
  { t: 8.2, v: [6, 10, 4.9, 0.28, 0.78] },
]);

export class View {
  constructor(camera) {
    this.camera = camera;
    this.shake = 0;
    this.time = 0;
    this.target = new Vector3();
  }

  /** A tall phone screen has to stand further back to keep both in the picture. */
  frame(aspect) {
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.8 ? 46 : 34;
    this.camera.updateProjectionMatrix();
    const wide = Math.tan(MathUtils.degToRad(this.camera.fov / 2)) * aspect;
    this.room = Math.max(1, 0.40 / wide) * (aspect < 0.8 ? 1.16 : 1);
    this.tall = Math.tan(MathUtils.degToRad(17)) / Math.tan(MathUtils.degToRad(this.camera.fov / 2));
  }

  #place(side, lift, far, x, y) {
    const a = MathUtils.degToRad(side);
    const b = MathUtils.degToRad(lift);
    this.target.set(x, y, 0);
    this.camera.position.set(x + Math.sin(a) * Math.cos(b) * far, Math.max(0.25, y + Math.sin(b) * far), Math.cos(a) * Math.cos(b) * far);
    const k = this.shake;
    this.camera.position.x += Math.sin(this.time * 61) * k * 0.7;
    this.camera.position.y += Math.sin(this.time * 83) * k;
    this.camera.lookAt(this.target);
  }

  /** The film. `way` is 1 when the winner stands on the left. */
  film(t, way, after = 0) {
    const [side, lift, far, x, y] = SHOT.at(t);
    this.#place((side + after * 5) * way, lift, far * this.tall * this.room, x * way, y);
  }

  /** Where to look at one pawn from. */
  portrait(pawn, near) {
    const turn = pawn.group.rotation.y;
    const ahead = new Vector3(Math.sin(turn), 0, Math.cos(turn));
    const middle = pawn.p.pelvis.clone().applyMatrix4(pawn.group.matrixWorld);
    const target = middle.clone().setY(near ? 1.60 : 0.98);
    const spot = ahead.clone().applyAxisAngle(new Vector3(0, 1, 0), pawn.army === 'ice' ? -0.42 : 0.42);
    const fit = near ? 1.55 : 4.0;
    const far = fit * this.tall * Math.max(1, (near ? 0.34 : 0.30) / (Math.tan(MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect));
    return { target, position: target.clone().addScaledVector(spot, far).setY(target.y + (near ? 0.03 : 0.25)) };
  }

  update(delta) {
    this.time += delta;
    this.shake *= Math.exp(-8 * delta);
  }
}
