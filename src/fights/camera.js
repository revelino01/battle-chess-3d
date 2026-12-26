// The camera of a fight. It leaves the player's view, finds a side from which the fight can be
// seen, and comes back to exactly where it was.
import { PerspectiveCamera, Vector3 } from 'three';
import { View } from '../beasts/view.js';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { turnTo } from './score.js';

const deg = 180 / Math.PI;
const AWAY = 0.62; // seconds to get there
const HOME = 0.68;

/** The corners of what the camera must keep in the picture. */
const corners = ({ x, z, y, h, r }) => [
  new Vector3(x - r, y, z), new Vector3(x + r, y, z), new Vector3(x, y, z - r), new Vector3(x, y, z + r), new Vector3(x, y + h, z),
];

export class FightCamera {
  constructor(camera) {
    this.camera = camera;
    this.proxy = new PerspectiveCamera();
    this.view = new View(this.proxy);
    this.far = new View(this.proxy); // what is seen after a cut
    this.active = false;
  }

  /** scene.spots(t) for the whole fight; pieces: the others on the board, [{ x, z, h }]. */
  start(scene, pieces) {
    const { camera, proxy, view, far } = this;
    this.saved = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov };
    this.active = true;
    this.end = scene.end;
    proxy.fov = camera.fov;
    proxy.aspect = camera.aspect;
    view.tallest = Math.tan(proxy.fov / 2 / deg);
    view.widest = view.tallest * proxy.aspect;
    Object.assign(far, { tallest: view.tallest, widest: view.widest });
    const narrow = proxy.aspect < 0.8;
    // A scene that is too long for one picture may ask for one cut.
    this.split = scene.split = scene.cut?.(narrow) ?? null;
    const step = Math.max(0.12, scene.end / 26);
    const sample = () => {
      this.samples = [];
      for (let t = 0; t <= scene.end + step / 2; t += step) this.samples.push({ t, points: scene.spots(Math.min(t, scene.end)).flatMap(corners) });
    };
    sample();

    const line = scene.at0.clone().sub(scene.from0).setY(0);
    const along = Math.atan2(line.x, line.z);
    const player = Math.atan2(camera.position.x, camera.position.z);
    // On a narrow screen the camera looks more along the fight, so both stay large.
    const { turns, lifts, margin, least, side: wish, reach } = {
      turns: narrow ? [35, 50, 145, 130] : [62, 80, 100, 118], lifts: narrow ? [30, 38] : [20, 29], margin: narrow ? 0.80 : 0.70, least: 2.3, ...scene.view?.(narrow),
    };
    let best = null;
    for (const side of [1, -1]) {
      for (const a of turns) {
        for (const lift of lifts) {
          const angle = along + side * a / deg;
          const back = new Vector3(Math.sin(angle) * Math.cos(lift / deg), Math.sin(lift / deg), Math.cos(angle) * Math.cos(lift / deg));
          const hidden = this.#hiding(back, pieces).length;
          const swing = Math.abs(turnTo(player, angle, 1) - player);
          // Far out on the land stand crystals and rocks as tall as a house.
          const middle = scene.from0.clone().lerp(scene.at0, 0.5).addScaledVector(back, 8);
          const outside = reach ? Math.max(0, Math.hypot(middle.x, middle.z) - reach) : 0;
          const score = outside * 2 + hidden * 0.55 + swing * 0.75 + (lift - 20) * 0.02 + Math.abs(a - 90) * 0.004 + (wish && wish !== side ? 0.9 : 0);
          if (!best || score < best.score) best = { score, angle, lift, side, back };
        }
      }
    }
    const { angle, lift, side } = best;
    const drift = side * 9;
    if (scene.aim) { // what comes out of the sky comes from where this camera sees it best
      scene.aim(angle, narrow);
      sample();
    }
    const { split } = this;
    if (scene.tilt) {
      // A scene may say how the camera sinks and rises on the way.
      const keys = scene.tilt();
      const last = scene.end;
      view.plan(this.samples, keys.map(([t, more]) => ({ t, v: [angle * deg + drift * (1.6 * t / last - 1), lift + more] })), { margin, least });
    } else if (split === null) view.plan(this.samples, [{ t: 0, v: [angle * deg - drift, lift + 3] }, { t: scene.hit, v: [angle * deg, lift] }, { t: Math.max(scene.hit + 0.5, scene.end), v: [angle * deg + drift * 0.6, lift + 3] }], { margin, least });
    else {
      // Both pictures are taken from the same side, so what flies to the right goes on flying to the right.
      view.plan(this.samples.filter(({ t }) => t < split), [{ t: 0, v: [angle * deg - drift, lift + 3] }, { t: split, v: [angle * deg, lift] }], { margin, least });
      far.plan(this.samples.filter(({ t }) => t >= split), [{ t: split, v: [angle * deg - drift * 0.4, lift] }, { t: scene.end, v: [angle * deg + drift * 0.8, lift + 3] }], { margin, least });
    }
    this.hiders = [...new Set([...this.#hiding(best.back, pieces), ...this.#covering(scene, pieces)])];
    return this.hiders;
  }

  /** The picture that is on at t. */
  #at(t) {
    return this.split !== null && t >= this.split ? this.far : this.view;
  }

  /** Which pieces stand between the fight and a camera that looks from `back`. */
  #hiding(back, pieces) {
    const shots = this.samples.filter((_, i) => i % 5 === 2).map(({ points }) => points.reduce((a, b) => a.clone().add(b), new Vector3()).divideScalar(points.length));
    const flat = new Vector3(back.x, 0, back.z);
    const slope = back.y / flat.length();
    flat.normalize();
    return pieces.filter(({ x, z, h }) => shots.some((shot) => {
      const d = new Vector3(x - shot.x, 0, z - shot.z);
      const ahead = d.dot(flat);
      if (ahead < 0.25 || ahead > 6.5) return false;
      const beside = d.addScaledVector(flat, -ahead).length();
      return beside < 0.40 + 0.05 * ahead && h > shot.y * 0.55 + slope * ahead;
    }));
  }

  /** Which pieces cover a fighter in the pictures that the camera will really take. */
  #covering(scene, pieces) {
    const { proxy, view } = this;
    const found = new Set();
    const v = new Vector3();
    // Left, right, bottom and top in the picture, and how far away.
    const frame = ({ x, z, y = 0, h, r }) => {
      const away = v.set(x, y + h / 2, z).applyMatrix4(proxy.matrixWorldInverse).z * -1;
      if (away < 0.15) return null;
      const tall = 1 / (away * view.tallest);
      const cx = v.x / (away * view.widest);
      const cy = v.y * tall;
      const wide = r / (away * view.widest);
      return { left: cx - wide, right: cx + wide, low: cy - h / 2 * tall, high: cy + h / 2 * tall, away };
    };
    const looks = scene.tilt ? 22 : 10; // a camera that travels has to be asked more often
    for (let i = 1; i < looks; i++) {
      const t = scene.end * i / looks;
      this.#at(t).film(t);
      proxy.updateMatrixWorld(true);
      proxy.matrixWorldInverse.copy(proxy.matrixWorld).invert();
      const fighters = scene.spots(t).map(frame).filter(Boolean);
      for (const piece of pieces) {
        if (found.has(piece)) continue;
        const p = frame({ x: piece.x, z: piece.z, h: piece.h, r: 0.24 });
        if (!p) continue;
        // In a scene with a wide view, nobody may stand large in front of the lens.
        if (scene.view && p.high - p.low > 1.15 && p.left < 1 && p.right > -1) { found.add(piece); continue; }
        for (const f of fighters) {
          const w = Math.min(p.right, f.right) - Math.max(p.left, f.left);
          const h = Math.min(p.high, f.high) - Math.max(p.low, f.low);
          if (p.away < f.away - 0.1 && w > 0 && h > 0 && w * h > 0.10 * (f.right - f.left) * (f.high - f.low)) found.add(piece);
        }
      }
    }
    return found;
  }

  /** seen: seconds since the start for the viewer; left: seconds until the end for the viewer. */
  film(t, seen, left, delta, shake) {
    const { camera, saved, proxy } = this;
    const view = this.#at(t);
    view.film(t);
    const out = smooth(seen / AWAY);
    const back = 1 - smooth(clamp01(left / HOME));
    const k = Math.min(out, 1 - back);
    if (k >= 1) {
      camera.position.copy(proxy.position);
      camera.quaternion.copy(proxy.quaternion);
    } else {
      // Round the fight rather than through it.
      const target = view.target;
      const a = saved.position.clone().sub(target);
      const b = proxy.position.clone().sub(target);
      const [ra, rb] = [Math.hypot(a.x, a.z), Math.hypot(b.x, b.z)];
      const angle = turnTo(Math.atan2(a.x, a.z), Math.atan2(b.x, b.z), k);
      const r = mix(ra, rb, k);
      camera.position.set(target.x + Math.sin(angle) * r, target.y + mix(a.y, b.y, k), target.z + Math.cos(angle) * r);
      camera.position.lerp(saved.position, (1 - k) ** 3);
      camera.quaternion.copy(saved.quaternion).slerp(proxy.quaternion, k);
    }
    this.time = (this.time ?? 0) + delta;
    camera.position.x += Math.sin(this.time * 61) * shake * 0.7 * k;
    camera.position.y += Math.sin(this.time * 83) * shake * k;
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    const { camera, saved } = this;
    camera.position.copy(saved.position);
    camera.quaternion.copy(saved.quaternion);
    if (camera.fov !== saved.fov) {
      camera.fov = saved.fov;
      camera.updateProjectionMatrix();
    }
  }
}
