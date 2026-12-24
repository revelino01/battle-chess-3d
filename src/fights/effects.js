import { Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, Vector3 } from 'three';

const chip = new IcosahedronGeometry(1, 0);
const COLORS = { spark: 0xffd873, hit: 0xfff4e0, magic: 0x9fd8ff };

/** Small short-lived particles. They live in one group that a fight throws away. */
export class Effects {
  constructor(scene) {
    this.group = new Group();
    this.group.name = 'fight-effects';
    scene.add(this.group);
    this.bits = [];
    this.materials = Object.fromEntries(
      Object.entries(COLORS).map(([name, color]) => [name, new MeshBasicMaterial({ color })]),
    );
  }

  burst(kind, at, { count = 10, speed = 1.6, size = 0.022, life = 0.32 } = {}) {
    for (let i = 0; i < count; i++) {
      // Evenly spread directions: no randomness, so every replay looks the same.
      const y = 1 - (2 * (i + 0.5)) / count;
      const angle = i * 2.4;
      const r = Math.sqrt(1 - y * y);
      const mesh = new Mesh(chip, this.materials[kind]);
      mesh.position.copy(at);
      this.group.add(mesh);
      const pace = speed * (0.6 + 0.4 * ((i * 7) % 5) / 4);
      this.bits.push({ mesh, size, life, age: 0, velocity: new Vector3(Math.cos(angle) * r, y + 0.4, Math.sin(angle) * r).multiplyScalar(pace) });
    }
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
      bit.velocity.y -= 5 * delta;
      bit.mesh.position.addScaledVector(bit.velocity, delta);
      bit.mesh.scale.setScalar(bit.size * (1 - bit.age / bit.life));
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
