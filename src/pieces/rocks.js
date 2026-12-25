// The bodies of the two meteors, built from numbers: a jagged dart of ice and a cracked lump of rock.
import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { seeded } from '../duel/noise.js';

const UP = new Vector3(0, 1, 0);

/** An uneven crystal that stands on its point: the point is at 0, the blunt end at `long`. */
function splinter(random, sides, wide, long) {
  const ring = (y, r, twist) => Array.from({ length: sides }, (_, i) => {
    const a = (i + 0.35 * (random() - 0.5)) / sides * Math.PI * 2 + twist;
    const k = r * (0.78 + 0.44 * random());
    return new Vector3(Math.cos(a) * k, y + (random() - 0.5) * 0.10 * long, Math.sin(a) * k);
  });
  const rings = [ring(0.34 * long, wide * 0.62, 0), ring(0.60 * long, wide, 0.12), ring(0.84 * long, wide * 0.72, 0.2)];
  const [low, high] = [new Vector3(0, 0, 0), new Vector3((random() - 0.5) * wide, long, (random() - 0.5) * wide)];
  const out = [];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    out.push(low, rings[0][i], rings[0][j]);
    for (let r = 0; r < 2; r++) out.push(rings[r][i], rings[r + 1][i], rings[r + 1][j], rings[r][i], rings[r + 1][j], rings[r][j]);
    out.push(rings[2][i], high, rings[2][j]);
  }
  return out.map((v) => v.clone());
}

function solid(points, deep) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(points.flatMap((p) => p.toArray())), 3));
  g.setAttribute('deep', new BufferAttribute(new Float32Array(deep ?? points.length), 1));
  g.computeVertexNormals(); // three corners of its own for every face, so all faces are flat
  return g;
}

/** One small crystal, 1 long. */
export const shardGeometry = () => solid(splinter(seeded(12), 6, 0.19, 1));

/** The ice meteor: a long spear with splinters that sweep back from it. Its point is at 0, it flies towards -y. */
export function dartGeometry() {
  const random = seeded(29);
  const points = splinter(random, 7, 0.235, 1.35);
  const move = new Matrix4();
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4 + random() * 0.5;
    const k = i / 12;
    const lean = 0.34 + 0.42 * random();
    const long = (0.44 + 0.36 * random()) * (0.75 + 0.4 * k);
    const out = new Vector3(Math.cos(a), 0, Math.sin(a));
    const way = UP.clone().multiplyScalar(Math.cos(lean)).addScaledVector(out, Math.sin(lean));
    move.compose(out.clone().multiplyScalar(0.06 + 0.06 * k).setY(0.24 + 0.55 * k), new Quaternion().setFromUnitVectors(UP, way), new Vector3(1, 1, 1));
    points.push(...splinter(random, 5, 0.085 + 0.05 * random(), long).map((p) => p.applyMatrix4(move)));
  }
  return solid(points);
}

/** The volcanic one: plates of black rock, pushed apart by what glows between them. Radius about 1. */
export function lumpGeometry(detail = 10, seed = 73) {
  const random = seeded(seed);
  const cells = Array.from({ length: 19 }, () => ({ at: new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), high: 0.70 + 0.46 * random() }));
  const ball = new IcosahedronGeometry(1, detail);
  const { position } = ball.attributes;
  const points = [];
  const deep = new Float32Array(position.count);
  const v = new Vector3();
  const w = new Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).normalize();
    // Crooked edges: look from a place that is a little off.
    w.set(v.x + 0.09 * Math.sin(v.y * 9 + 1), v.y + 0.09 * Math.sin(v.z * 8 + 2), v.z + 0.09 * Math.sin(v.x * 10));
    let [a, b, high] = [9, 9, 1];
    for (const cell of cells) {
      const d = w.distanceTo(cell.at);
      if (d < a) { b = a; a = d; ({ high } = cell); } else if (d < b) b = d;
    }
    const edge = Math.min(1, (b - a) * 5);
    const grain = 0.05 * Math.sin(v.x * 13 + v.y * 7) * Math.sin(v.y * 15 + v.z * 9);
    points.push(v.clone().multiplyScalar(0.72 + (high - 0.72 + grain) * Math.min(1, edge * 2.2)));
    deep[i] = edge;
  }
  ball.dispose();
  return solid(points, deep);
}
