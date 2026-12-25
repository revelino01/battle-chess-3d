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
    this.active = false;
  }

  /** scene.spots(t) for the whole fight; pieces: the others on the board, [{ x, z, h }]. */
  start(scene, pieces) {
    const { camera, proxy, view } = this;
    this.saved = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov };
    this.active = true;
    this.end = scene.end;
    proxy.fov = camera.fov;
    proxy.aspect = camera.aspect;
    view.tallest = Math.tan(proxy.fov / 2 / deg);
    view.widest = view.tallest * proxy.aspect;
    const samples = [];
    const step = Math.max(0.12, scene.end / 26);
    for (let t = 0; t <= scene.end + step / 2; t += step) samples.push({ t, points: scene.spots(Math.min(t, scene.end)).flatMap(corners) });
    this.samples = samples;

    const line = scene.at0.clone().sub(scene.from0).setY(0);
    const along = Math.atan2(line.x, line.z);
    const player = Math.atan2(camera.position.x, camera.position.z);
    const narrow = proxy.aspect < 0.8;
    // On a narrow screen the camera looks more along the fight, so both stay large.
    const turns = narrow ? [35, 50, 145, 130] : [62, 80, 100, 118];
    let best = null;
    for (const side of [1, -1]) {
      for (const a of turns) {
        for (const lift of narrow ? [30, 38] : [20, 29]) {
          const angle = along + side * a / deg;
          const back = new Vector3(Math.sin(angle) * Math.cos(lift / deg), Math.sin(lift / deg), Math.cos(angle) * Math.cos(lift / deg));
          const hidden = this.#hiding(back, pieces).length;
          const swing = Math.abs(turnTo(player, angle, 1) - player);
          const score = hidden * 0.55 + swing * 0.75 + (lift - 20) * 0.02 + Math.abs(a - 90) * 0.004;
          if (!best || score < best.score) best = { score, angle, lift, side, back };
        }
      }
    }
    const { angle, lift, side } = best;
    const drift = side * 9;
    view.plan(samples, [{ t: 0, v: [angle * deg - drift, lift + 3] }, { t: scene.hit, v: [angle * deg, lift] }, { t: Math.max(scene.hit + 0.5, scene.end), v: [angle * deg + drift * 0.6, lift + 3] }], { margin: narrow ? 0.80 : 0.70, least: 2.3 });
    this.hiders = this.#hiding(best.back, pieces);
    return this.hiders;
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

  /** seen: seconds since the start for the viewer; left: seconds until the end for the viewer. */
  film(t, seen, left, delta, shake) {
    const { camera, view, saved, proxy } = this;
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
