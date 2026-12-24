import {
  BoxGeometry, DoubleSide, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, RingGeometry, Vector3,
} from 'three';

const chip = new IcosahedronGeometry(1, 0);
const hoop = new RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);
const bar = new BoxGeometry(1, 1, 1);
const COLORS = { spark: 0xffd873, hit: 0xfff4e0, magic: 0x9fd8ff, dust: 0xcdb894 };

/** Small short-lived particles. They live in one group that a fight throws away. */
export class Effects {
  constructor(scene) {
    this.group = new Group();
    this.group.name = 'fight-effects';
    scene.add(this.group);
    this.bits = []; // { mesh, life, age, step(delta, k) }
    this.materials = Object.fromEntries(
      Object.entries(COLORS).map(([name, color]) => [name, new MeshBasicMaterial({ color, side: DoubleSide })]),
    );
  }

  add(geometry, kind, life, step) {
    const mesh = new Mesh(geometry, this.materials[kind]);
    mesh.scale.setScalar(0.001);
    this.group.add(mesh);
    this.bits.push({ mesh, life, age: 0, step });
    return mesh;
  }

  burst(kind, at, { count = 10, speed = 1.6, size = 0.022, life = 0.32 } = {}) {
    for (let i = 0; i < count; i++) {
      // Evenly spread directions: no randomness, so every replay looks the same.
      const y = 1 - (2 * (i + 0.5)) / count;
      const angle = i * 2.4;
      const r = Math.sqrt(1 - y * y);
      const pace = speed * (0.6 + 0.4 * ((i * 7) % 5) / 4);
      const velocity = new Vector3(Math.cos(angle) * r, y + 0.4, Math.sin(angle) * r).multiplyScalar(pace);
      const mesh = this.add(chip, kind, life, (delta, k) => {
        velocity.y -= 5 * delta;
        mesh.position.addScaledVector(velocity, delta);
        mesh.scale.setScalar(size * (1 - k));
      });
      mesh.position.copy(at);
    }
  }

  /** A flat ring that runs outwards over the board, with dust or sparks. */
  shockwave(kind, at, { size = 1, life = 0.4 } = {}) {
    const ring = this.add(hoop, kind, life, (delta, k) => {
      const wide = size * (1 - (1 - k) ** 2);
      ring.scale.set(wide, 1, wide);
      ring.position.y = at.y + 0.02 - 0.02 * k;
    });
    ring.position.copy(at);
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      const puff = this.add(chip, kind, life * 1.3, (delta, k) => {
        const out = size * 0.9 * (1 - (1 - k) ** 2);
        puff.position.set(at.x + Math.cos(angle) * out, at.y + 0.05 + 0.12 * Math.sin(Math.PI * k), at.z + Math.sin(angle) * out);
        puff.scale.setScalar(0.05 * (1 - k));
      });
    }
  }

  /** Lights that circle a moving point, closing in as they go. */
  swirl(point, { life, count = 12, wide = 0.42, tall = 0.9 }) {
    for (let i = 0; i < count; i++) {
      const mote = this.add(chip, 'magic', life, (delta, k) => {
        const t = k * life;
        const angle = i * 2.4 + t * 6;
        const rise = (i / count + t * 0.55) % 1;
        mote.position.copy(point());
        mote.position.x += Math.cos(angle) * wide;
        mote.position.z += Math.sin(angle) * wide;
        mote.position.y += rise * tall;
        mote.scale.setScalar(0.035 * Math.sin(Math.PI * rise) * Math.min(1, t * 5, (life - t) * 8));
      });
    }
  }

  /** An exclamation mark that pops up over a head. */
  alert(point, life = 0.55) {
    const part = (width, height, lift) => {
      const mesh = this.add(bar, 'spark', life, (delta, k) => {
        const size = Math.min(1, k * 7) * Math.min(1, (1 - k) * 7) || 0.001;
        mesh.position.copy(point());
        mesh.position.y += lift * size;
        mesh.scale.set(width * size, height * size, width * size);
      });
    };
    part(0.065, 0.065, 0.1);
    part(0.075, 0.2, 0.27);
  }

  orb() {
    const mesh = new Mesh(chip, this.materials.magic);
    mesh.scale.setScalar(0.07);
    this.group.add(mesh);
    return mesh;
  }

  update(delta) {
    this.bits = this.bits.filter((bit) => {
      bit.age += delta;
      if (bit.age >= bit.life) {
        this.group.remove(bit.mesh);
        return false;
      }
      bit.step(delta, bit.age / bit.life);
      return true;
    });
  }

  dispose() {
    this.group.removeFromParent();
    this.group.clear();
    this.bits = [];
    Object.values(this.materials).forEach((material) => material.dispose());
  }
}
