import { Matrix4, Quaternion, Vector3 } from 'three';

const m = new Matrix4();
const m2 = new Matrix4();
const x = new Vector3();
const y = new Vector3();
const z = new Vector3();

function basis(out, along, hint) {
  y.copy(along).normalize();
  x.copy(hint).addScaledVector(y, -hint.dot(y));
  if (x.lengthSq() < 1e-10) x.set(y.y, y.z, y.x).cross(y);
  x.normalize();
  z.crossVectors(x, y);
  return out.makeBasis(x, y, z);
}

/** The rotation that takes the pair (along0, hint0) to (along1, hint1). */
export function turnBetween(along0, hint0, along1, hint1, out = new Quaternion()) {
  basis(m, along0, hint0).transpose();
  basis(m2, along1, hint1);
  return out.setFromRotationMatrix(m2.multiply(m));
}

const line = new Vector3();
const side = new Vector3();

/**
 * Bend a two-part limb so its end reaches `target`. Writes the middle joint and
 * the end it can really reach. `pole` is the way the elbow or knee points.
 */
export function reach(root, target, pole, upper, lower, middle, end) {
  line.subVectors(target, root);
  const longest = (upper + lower) * 0.9985;
  const shortest = Math.abs(upper - lower) * 1.02 + 0.02;
  const far = line.length() || 1e-6;
  line.divideScalar(far);
  const d = Math.min(longest, Math.max(shortest, far));
  side.copy(pole).addScaledVector(line, -pole.dot(line));
  if (side.lengthSq() < 1e-8) side.set(0, 0, 1).addScaledVector(line, -line.z);
  side.normalize();
  const along = (d * d + upper * upper - lower * lower) / (2 * d);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  middle.copy(root).addScaledVector(line, along).addScaledVector(side, out);
  end.copy(root).addScaledVector(line, d);
  return far <= longest;
}
