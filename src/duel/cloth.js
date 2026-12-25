import { Vector3 } from 'three';
import { turnBetween } from './ik.js';
import { clamp01 } from './tracks.js';

const line = new Vector3();
const near = new Vector3();
const move = new Vector3();
const middle = new Vector3();
const push = new Vector3();
const home = new Vector3();
const along0 = new Vector3();
const along = new Vector3();
const side0 = new Vector3();
const side = new Vector3();

/** What hanging cloth must not pass through: from bone, to bone, radius. */
const BODIES = [
  ['pelvis', 'spine_03', 0.165], ['spine_03', 'neck_01', 0.150], ['thigh_l', 'calf_l', 0.115], ['thigh_r', 'calf_r', 0.115],
  ['calf_l', 'foot_l', 0.095], ['calf_r', 'foot_r', 0.095],
];
const DEFAULTS = { bodies: BODIES, wind: 0.6, pull: 0.5, memory: 0, weave: 0.8, dense: false, drag: 0.965, round: 0, floor: 0.025 };

/** Names of the nets in a skeleton: bones called <net>_<column>_<row>. */
export function netsIn(names) {
  const nets = {};
  for (const name of names) {
    const found = /^([a-z]+)_(\d+)_(\d+)$/.exec(name);
    if (!found) continue;
    const net = (nets[found[1]] ??= { columns: 0, rows: 0 });
    net.columns = Math.max(net.columns, +found[2] + 1);
    net.rows = Math.max(net.rows, +found[3] + 1);
  }
  return nets;
}

/**
 * A net of bones that hangs like cloth from one bone of the fighter. Works in the
 * fighter's own space. Options: bodies, wind, pull (a steady draught from the front),
 * memory (0..1, how much it keeps the shape it was cut in), weave (sideways strength), drag (of the air),
 * dense (also keep the cloth between its bones out of the body), round (for a ring of chains, as in a
 * gown: it always goes round both legs, at least this far from them, however fast she moves), floor (how low it may hang).
 */
export class Cloth {
  constructor(fighter, name, { columns, rows }, options = {}) {
    Object.assign(this, DEFAULTS, options);
    this.fighter = fighter;
    this.name = name;
    this.columns = columns;
    this.rows = rows;
    const { rest, tail, bones } = fighter;
    this.anchor = bones[`${name}_0_0`].parent.name;
    this.chains = [];
    for (let c = 0; c < columns; c++) {
      const chain = [];
      for (let r = 0; r <= rows; r++) {
        const bone = r < rows ? `${name}_${c}_${r}` : null;
        const at = bone ? rest[bone].clone() : rest[`${name}_${c}_${rows - 1}`].clone().add(tail[`${name}_${c}_${rows - 1}`]);
        chain.push({ name: bone, rest: at, now: at.clone(), before: at.clone(), pinned: r === 0 });
      }
      this.chains.push(chain);
    }
    // A ring of chains, as in a skirt, has its last column next to its first.
    const gap = (a, b) => this.chains[a][0].rest.distanceTo(this.chains[b][0].rest);
    this.closed = columns > 3 && gap(columns - 1, 0) < gap(0, 1) * 1.8;
    this.links = [];
    const link = (a, b, stiff) => { if (!(a.pinned && b.pinned)) this.links.push({ a, b, length: a.rest.distanceTo(b.rest), stiff }); };
    for (let c = 0; c < columns; c++) {
      const next = c < columns - 1 ? c + 1 : this.closed ? 0 : -1;
      for (let r = 0; r <= rows; r++) {
        if (r < rows) link(this.chains[c][r], this.chains[c][r + 1], 1);
        if (next >= 0) link(this.chains[c][r], this.chains[next][r], this.weave);
        if (r < rows - 1) link(this.chains[c][r], this.chains[c][r + 2], 0.25);
      }
    }
    this.time = 0;
  }

  #home(node, out) {
    const { rest, p, q } = this.fighter;
    return out.copy(node.rest).sub(rest[this.anchor]).applyQuaternion(q[this.anchor]).add(p[this.anchor]);
  }

  /** Let the cloth hang from where the body is now. */
  reset(rounds = 40) {
    for (const chain of this.chains) {
      for (const node of chain) {
        this.#home(node, node.now);
        node.now.y = Math.max(node.now.y, 0.03);
        node.before.copy(node.now);
      }
    }
    for (let i = 0; i < rounds; i++) this.#step(1 / 60, 0.8);
  }

  /** The fighter's space has moved under the cloth, which stays where it was. */
  carry(matrix) {
    for (const chain of this.chains) {
      for (const node of chain) {
        node.now.applyMatrix4(matrix);
        node.before.applyMatrix4(matrix);
      }
    }
  }

  #step(dt, drag = this.drag) {
    this.time += dt;
    const gust = Math.sin(this.time * 1.7) * 0.5 + Math.sin(this.time * 3.1 + 1) * 0.3;
    for (const [c, chain] of this.chains.entries()) {
      for (const [r, node] of chain.entries()) {
        if (r === 0) {
          node.before.copy(node.now);
          this.#home(node, node.now);
          continue;
        }
        move.subVectors(node.now, node.before).multiplyScalar(drag).clampLength(0, 0.12);
        node.before.copy(node.now);
        node.now.add(move);
        node.now.y -= 9.8 * dt * dt;
        node.now.z -= (this.pull + gust * this.wind + 0.2 * Math.sin(c * 2 + this.time * 2.3)) * dt * dt;
        if (this.memory) node.now.lerp(this.#home(node, home), Math.min(1, (this.memory * dt * 60) / r));
      }
    }
    for (let round = 0; round < 4; round++) {
      for (const { a, b, length, stiff } of this.links) {
        line.subVectors(b.now, a.now);
        const d = line.length() || 1e-6;
        const fix = ((d - length) / d) * stiff;
        if (a.pinned) b.now.addScaledVector(line, -fix);
        else if (b.pinned) a.now.addScaledVector(line, fix);
        else {
          a.now.addScaledVector(line, fix * 0.5);
          b.now.addScaledVector(line, -fix * 0.5);
        }
      }
      if (this.dense) {
        for (const { a, b, stiff } of this.links) {
          if (stiff < 0.5) continue;
          middle.addVectors(a.now, b.now).multiplyScalar(0.5);
          if (!this.#push(middle, push)) continue;
          if (!a.pinned) a.now.add(push);
          if (!b.pinned) b.now.add(push);
        }
      }
      for (const chain of this.chains) {
        for (let r = 1; r < chain.length; r++) {
          const { now } = chain[r];
          this.#push(now, push);
          now.y = Math.max(now.y, this.floor);
        }
      }
      if (this.round && this.closed) this.#enclose();
    }
  }

  /**
   * Legs that move fast can get through a wall of cloth between two steps, and then they would stay
   * outside. So every row of a gown is kept round them: each node on its own side of both legs.
   */
  #enclose() {
    const { p, rest } = this.fighter;
    if (p[this.anchor].y < 0.62) return; // whoever sits or lies has the cloth over the legs, not round them
    const { chains, columns, rows } = this;
    for (let r = rows > 4 ? 2 : 1; r <= rows; r++) {
      let height = 0;
      for (const chain of chains) height += chain[r].now.y / columns;
      // Where the legs are at this height.
      const legs = [];
      for (const s of ['l', 'r']) {
        const [hip, knee, foot, ball] = [p[`thigh_${s}`], p[`calf_${s}`], p[`foot_${s}`], p[`ball_${s}`]];
        const [a, b] = height > knee.y ? [hip, knee] : [knee, foot];
        const k = clamp01((a.y - height) / Math.max(0.05, a.y - b.y));
        legs.push([a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k]);
        if (height < foot.y + 0.16) legs.push([ball.x + (ball.x - foot.x) * 0.5, ball.z + (ball.z - foot.z) * 0.5]);
      }
      const cx = legs.reduce((sum, l) => sum + l[0], 0) / legs.length;
      const cz = legs.reduce((sum, l) => sum + l[1], 0) / legs.length;
      // How far this row has turned from where it was cut: in a spin the hem comes after the waist.
      let [c, s] = [0, 0];
      const middle = rest[this.anchor];
      for (const chain of chains) {
        const [hx, hz] = [chain[r].rest.x - middle.x, chain[r].rest.z - middle.z];
        const [nx, nz] = [chain[r].now.x - cx, chain[r].now.z - cz];
        const size = Math.hypot(hx, hz) * Math.max(0.05, Math.hypot(nx, nz));
        c += (hx * nx + hz * nz) / size;
        s += (hz * nx - hx * nz) / size;
      }
      const long = Math.hypot(c, s);
      if (long < 1e-6) continue;
      c /= long;
      s /= long;
      for (const chain of chains) {
        const { now } = chain[r];
        const [hx, hz] = [chain[r].rest.x - middle.x, chain[r].rest.z - middle.z];
        const far = Math.hypot(hx, hz);
        const [dx, dz] = [(hx * c + hz * s) / far, (hz * c - hx * s) / far];
        let least = -Infinity;
        for (const [x, z] of legs) least = Math.max(least, x * dx + z * dz);
        const short = least + this.round - (now.x * dx + now.z * dz);
        if (short > 0) {
          now.x += dx * short;
          now.z += dz * short;
        }
      }
    }
  }

  /** Move a point out of the body. `moved` becomes how far it went. */
  #push(at, moved) {
    const { p } = this.fighter;
    let hit = false;
    moved.copy(at);
    for (const [from, to, radius] of this.bodies) {
      line.subVectors(p[to], p[from]);
      const k = clamp01(near.subVectors(at, p[from]).dot(line) / line.lengthSq());
      near.copy(p[from]).addScaledVector(line, k).sub(at).negate();
      const d = near.length();
      if (d < radius && d > 1e-5) {
        at.addScaledVector(near, (radius - d) / d);
        hit = true;
      }
    }
    moved.subVectors(at, moved);
    return hit;
  }

  /** Move the cloth on. place(name, turn, at) hands each bone to the skeleton. */
  update(delta, place) {
    const steps = Math.min(4, Math.ceil(delta * 90));
    for (let i = 0; i < steps; i++) this.#step(Math.min(delta / steps, 1 / 60));
    const { columns, rows, chains } = this;
    for (let c = 0; c < columns; c++) {
      const other = c < columns - 1 ? c + 1 : this.closed ? 0 : c - 1;
      const sign = other === c - 1 ? -1 : 1;
      for (let r = 0; r < rows; r++) {
        const a = chains[c][r];
        const b = chains[c][r + 1];
        const beside = chains[other][r + 1];
        along0.subVectors(b.rest, a.rest);
        along.subVectors(b.now, a.now);
        side0.subVectors(beside.rest, b.rest).multiplyScalar(sign);
        side.subVectors(beside.now, b.now).multiplyScalar(sign);
        place(a.name, turnBetween(along0, side0, along, side), a.now);
      }
    }
  }
}
