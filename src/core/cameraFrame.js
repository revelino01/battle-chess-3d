import * as THREE from 'three';
import { HALF_BOARD } from './coords.js';

export const DEFAULT_FOV = 42;
export const DEFAULT_BOARD_BORDER = 0.66;
export const DEFAULT_CAMERA_DIRECTION = Object.freeze({ x: 0, y: 10.6, z: 7.0 });
export const DEFAULT_CAMERA_TARGET = Object.freeze({ x: 0, y: 0.1, z: 0 });
const DEFAULT_HEADROOM_Y = 1.6;
const DEFAULT_RIM_BOTTOM_Y = -0.02;

function normalizeInsets(insets = {}) {
  const top = Number.isFinite(insets.top) ? Math.max(0, insets.top) : 0;
  const right = Number.isFinite(insets.right) ? Math.max(0, insets.right) : 0;
  const bottom = Number.isFinite(insets.bottom) ? Math.max(0, insets.bottom) : 0;
  const left = Number.isFinite(insets.left) ? Math.max(0, insets.left) : 0;
  return { top, right, bottom, left };
}

/**
 * World-space points that must stay inside the unobstructed viewport area:
 * all four corners of the board including the coordinate border strips,
 * plus headroom above the far-rank pieces so tall pieces do not clip behind controls.
 */
export function getBoardFramePoints({
  flipped = false,
  border = DEFAULT_BOARD_BORDER,
  headroomY = DEFAULT_HEADROOM_Y,
} = {}) {
  const outer = HALF_BOARD + border;
  const farZ = flipped ? 3.5 : -3.5;
  const points = [
    new THREE.Vector3(-outer, 0, -outer),
    new THREE.Vector3(outer, 0, -outer),
    new THREE.Vector3(-outer, 0, outer),
    new THREE.Vector3(outer, 0, outer),
    new THREE.Vector3(-outer, DEFAULT_RIM_BOTTOM_Y, -outer),
    new THREE.Vector3(outer, DEFAULT_RIM_BOTTOM_Y, -outer),
    new THREE.Vector3(-outer, DEFAULT_RIM_BOTTOM_Y, outer),
    new THREE.Vector3(outer, DEFAULT_RIM_BOTTOM_Y, outer),
  ];
  if (headroomY > 0) {
    points.push(
      new THREE.Vector3(-3.5, headroomY, farZ),
      new THREE.Vector3(0, headroomY, farZ),
      new THREE.Vector3(3.5, headroomY, farZ),
    );
  }
  return points;
}

/**
 * Project a set of world points into CSS pixel coordinates inside [0..width] x [0..height].
 */
export function projectPointsToRect(points, camera, width, height) {
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const ndc = new THREE.Vector3();

  for (const point of points) {
    ndc.copy(point).project(camera);
    const px = (ndc.x + 1) * 0.5 * width;
    const py = (1 - ndc.y) * 0.5 * height;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }

  return { minX, maxX, minY, maxY };
}

function pointsFitSafeRect(points, camera, width, height, safe) {
  camera.updateMatrixWorld(true);
  const ndc = new THREE.Vector3();

  for (const point of points) {
    ndc.copy(point).project(camera);
    if (!Number.isFinite(ndc.x) || !Number.isFinite(ndc.y) || ndc.z < -1 || ndc.z > 1) {
      return false;
    }
    const px = (ndc.x + 1) * 0.5 * width;
    const py = (1 - ndc.y) * 0.5 * height;
    if (px < safe.left || px > safe.right || py < safe.top || py > safe.bottom) {
      return false;
    }
  }
  return true;
}

/**
 * Compute the closest default camera position looking at DEFAULT_CAMERA_TARGET
 * that frames the entire board + coordinate border inside the unobstructed area.
 */
export function computeFramedCamera({
  width,
  height,
  flipped = false,
  insets = {},
  fov = DEFAULT_FOV,
  border = DEFAULT_BOARD_BORDER,
  headroomY = DEFAULT_HEADROOM_Y,
  padding = 0,
  minDistance = 8,
  maxDistance = 60,
} = {}) {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 1;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 1;
  const cleanInsets = normalizeInsets(insets);

  let safeLeft = cleanInsets.left + padding;
  let safeRight = safeWidth - cleanInsets.right - padding;
  let safeTop = cleanInsets.top + padding;
  let safeBottom = safeHeight - cleanInsets.bottom - padding;

  // Guard against degenerate insets larger than the viewport.
  if (safeRight <= safeLeft + 4) {
    safeLeft = Math.min(padding, safeWidth * 0.05);
    safeRight = Math.max(safeLeft + 4, safeWidth - safeLeft);
  }
  if (safeBottom <= safeTop + 4) {
    safeTop = Math.min(padding, safeHeight * 0.05);
    safeBottom = Math.max(safeTop + 4, safeHeight - safeTop);
  }

  const safe = { left: safeLeft, right: safeRight, top: safeTop, bottom: safeBottom };
  const target = new THREE.Vector3(
    DEFAULT_CAMERA_TARGET.x,
    DEFAULT_CAMERA_TARGET.y,
    DEFAULT_CAMERA_TARGET.z,
  );
  const zSign = flipped ? -1 : 1;
  const direction = new THREE.Vector3(
    DEFAULT_CAMERA_DIRECTION.x,
    DEFAULT_CAMERA_DIRECTION.y,
    DEFAULT_CAMERA_DIRECTION.z * zSign,
  ).normalize();

  const points = getBoardFramePoints({ flipped, border, headroomY });
  const camera = new THREE.PerspectiveCamera(fov, safeWidth / safeHeight, 0.1, 140);

  let lo = minDistance;
  let hi = maxDistance;
  camera.position.copy(target).addScaledVector(direction, hi);
  camera.lookAt(target);
  if (pointsFitSafeRect(points, camera, safeWidth, safeHeight, safe)) {
    for (let i = 0; i < 32; i += 1) {
      const mid = (lo + hi) * 0.5;
      camera.position.copy(target).addScaledVector(direction, mid);
      camera.lookAt(target);
      if (pointsFitSafeRect(points, camera, safeWidth, safeHeight, safe)) {
        hi = mid;
      } else {
        lo = mid;
      }
    }
  }

  const distance = hi;
  const position = target.clone().addScaledVector(direction, distance);
  return { position, target, distance, safe };
}
