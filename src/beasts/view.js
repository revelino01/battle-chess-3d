import { MathUtils, Vector3 } from 'three';
import { Track, mix } from '../duel/tracks.js';

const UP = new Vector3(0, 1, 0);

/** A camera that works out its own path, so that everything that matters stays in the picture. */
export class View {
  constructor(camera) {
    this.camera = camera;
    this.shake = 0;
    this.time = 0;
    this.target = new Vector3();
    this.path = null;
  }

  frame(aspect) {
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.8 ? 48 : 34;
    this.camera.updateProjectionMatrix();
    this.tallest = Math.tan(MathUtils.degToRad(this.camera.fov / 2));
    this.widest = this.tallest * aspect;
  }

  get narrow() {
    return this.camera.aspect < 0.8;
  }

  /**
   * samples: [{ t, points: Vector3[] }]; angles: keys [{ t, v: [side, lift] }] in degrees,
   * where side 0 looks along -z. margin: how much of the picture may be used.
   */
  plan(samples, angles, { margin = 0.88, least = 2.4 } = {}) {
    const track = new Track(angles);
    const spots = samples.map(({ t, points }) => {
      const [side, lift] = track.at(t);
      const a = MathUtils.degToRad(side);
      const b = MathUtils.degToRad(lift);
      const back = new Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b));
      const right = new Vector3().crossVectors(UP, back).normalize();
      const up = new Vector3().crossVectors(back, right);
      return { t, points, back, right, up, look: new Vector3(), far: least };
    });
    const fit = (s) => {
      let far = 0;
      for (const p of s.points) {
        const d = p.clone().sub(s.look);
        const depth = d.dot(s.back);
        far = Math.max(far, Math.abs(d.dot(s.right)) / (this.widest * margin) + depth, Math.abs(d.dot(s.up)) / (this.tallest * margin) + depth);
      }
      return Math.max(least, far);
    };
    for (const s of spots) {
      const range = (axis) => {
        const all = s.points.map((p) => p.dot(axis));
        return (Math.min(...all) + Math.max(...all)) / 2;
      };
      s.look.addScaledVector(s.right, range(s.right)).addScaledVector(s.up, range(s.up)).addScaledVector(s.back, range(s.back));
    }
    // Smooth the aim first, then keep far enough away for that aim.
    const soften = (read, width) => spots.map((s) => {
      let sum = null;
      let total = 0;
      for (const o of spots) {
        const w = Math.exp(-(((o.t - s.t) / width) ** 2));
        if (w < 0.01) continue;
        total += w;
        if (sum === null) sum = read(o) instanceof Vector3 ? read(o).clone().multiplyScalar(w) : read(o) * w;
        else if (sum instanceof Vector3) sum.addScaledVector(read(o), w);
        else sum += read(o) * w;
      }
      return sum instanceof Vector3 ? sum.divideScalar(total) : sum / total;
    });
    soften((s) => s.look, 0.35).forEach((v, i) => { spots[i].look = v; });
    // What is near looks larger, so move the aim until the picture is balanced.
    for (let round = 0; round < 4; round++) {
      const shift = spots.map((s) => {
        const far = fit(s);
        const middle = (axis) => {
          const all = s.points.map((p) => { const d = p.clone().sub(s.look); return d.dot(axis) / (far - d.dot(s.back)); });
          return (Math.min(...all) + Math.max(...all)) / 2 * far;
        };
        return s.right.clone().multiplyScalar(middle(s.right)).addScaledVector(s.up, middle(s.up));
      });
      spots.forEach((s, i) => { s.look.add(shift[i]); });
    }
    soften((s) => s.look, 0.22).forEach((v, i) => { spots[i].look = v; });
    const need = spots.map(fit);
    const held = spots.map((s) => Math.max(...need.filter((_, j) => Math.abs(spots[j].t - s.t) < 0.25)));
    held.forEach((v, i) => { spots[i].far = v; });
    soften((s) => s.far, 0.25).forEach((v, i) => { spots[i].far = Math.max(v, need[i]); });
    this.path = spots;
  }

  film(t, after = 0) {
    const { path } = this;
    let i = 0;
    while (i < path.length - 2 && path[i + 1].t <= t) i++;
    const [a, b] = [path[i], path[Math.min(i + 1, path.length - 1)]];
    const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    this.target.lerpVectors(a.look, b.look, k);
    const back = a.back.clone().lerp(b.back, k).applyAxisAngle(UP, after * 0.06).normalize();
    this.camera.position.copy(this.target).addScaledVector(back, mix(a.far, b.far, k));
    this.camera.position.y = Math.max(0.12, this.camera.position.y);
    this.camera.lookAt(this.target);
    const s = this.shake;
    this.camera.position.x += Math.sin(this.time * 61) * s * 0.7;
    this.camera.position.y += Math.sin(this.time * 83) * s;
  }

  /** Look at one piece: `size` units tall, from a little to the side of its front. */
  portrait(target, size, turn, side) {
    const far = Math.max(size / 2 / this.tallest, size * 0.44 / this.widest) * 1.14;
    const a = turn + side;
    return { target, position: target.clone().add(new Vector3(Math.sin(a) * 0.975, 0.22, Math.cos(a) * 0.975).multiplyScalar(far)) };
  }

  update(delta) {
    this.time += delta;
    this.shake *= Math.exp(-7 * delta);
  }
}
