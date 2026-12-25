import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FOV,
  computeFramedCamera,
  getBoardFramePoints,
  projectPointsToRect,
} from '../../src/core/cameraFrame.js';
import { squareToWorld } from '../../src/core/coords.js';
import { measurePieceHeight } from '../../src/core/pieceSymbols.js';

const VIEWPORTS = [
  {
    name: 'phone portrait 390x844',
    width: 390,
    height: 844,
    insets: { top: 112, right: 8, bottom: 114, left: 8 },
  },
  {
    name: 'phone landscape 915x412',
    width: 915,
    height: 412,
    insets: { top: 8, right: 68, bottom: 8, left: 178 },
  },
  {
    name: 'phone landscape 844x390',
    width: 844,
    height: 390,
    insets: { top: 8, right: 68, bottom: 8, left: 178 },
  },
  {
    name: 'desktop 1280x800 (stage beside 328px panel)',
    width: 952,
    height: 800,
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  },
];

describe('camera framing', () => {
  for (const vp of VIEWPORTS) {
    for (const flipped of [false, true]) {
      const sideLabel = flipped ? 'Black (flipped)' : 'White';
      it(`frames full board with coordinates inside safe area at ${vp.name} for ${sideLabel}`, () => {
        const padding = 8;
        const result = computeFramedCamera({
          width: vp.width,
          height: vp.height,
          flipped,
          insets: vp.insets,
          fov: DEFAULT_FOV,
          padding,
        });

        const camera = new THREE.PerspectiveCamera(DEFAULT_FOV, vp.width / vp.height, 0.1, 140);
        camera.position.copy(result.position);
        camera.lookAt(result.target);

        const points = getBoardFramePoints({ flipped });
        const rect = projectPointsToRect(points, camera, vp.width, vp.height);

        const tolerance = 0.5;
        expect(rect.minX).toBeGreaterThanOrEqual(vp.insets.left + padding - tolerance);
        expect(rect.maxX).toBeLessThanOrEqual(vp.width - vp.insets.right - padding + tolerance);
        expect(rect.minY).toBeGreaterThanOrEqual(vp.insets.top + padding - tolerance);
        expect(rect.maxY).toBeLessThanOrEqual(vp.height - vp.insets.bottom - padding + tolerance);

        // Verify the board fills a strong share of the limiting safe dimension.
        const safeW = vp.width - vp.insets.left - vp.insets.right - padding * 2;
        const safeH = vp.height - vp.insets.top - vp.insets.bottom - padding * 2;
        const widthFill = (rect.maxX - rect.minX) / safeW;
        const heightFill = (rect.maxY - rect.minY) / safeH;
        expect(Math.max(widthFill, heightFill)).toBeGreaterThan(0.75);

        // Verify the player's own side is at the bottom of the screen.
        const a1 = squareToWorld('a1');
        const a8 = squareToWorld('a8');
        const rank1Px = projectPointsToRect([new THREE.Vector3(a1.x, 0, a1.z)], camera, vp.width, vp.height).minY;
        const rank8Px = projectPointsToRect([new THREE.Vector3(a8.x, 0, a8.z)], camera, vp.width, vp.height).minY;
        if (flipped) {
          expect(rank8Px).toBeGreaterThan(rank1Px);
        } else {
          expect(rank1Px).toBeGreaterThan(rank8Px);
        }
      });
    }
  }
});

describe('measurePieceHeight', () => {
  it('reads heights directly from piece objects rather than constants', () => {
    const shortMesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.72, 0.4));
    shortMesh.position.y = 0.36;
    const shortGroup = new THREE.Group();
    shortGroup.add(shortMesh);
    expect(measurePieceHeight(shortGroup)).toBeCloseTo(0.72, 3);

    const tallMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.35, 0.5));
    tallMesh.position.y = 1.175;
    const tallGroup = new THREE.Group();
    tallGroup.add(tallMesh);
    expect(measurePieceHeight(tallGroup)).toBeCloseTo(2.35, 3);

    // Custom boundingBox like Crowd's SkinnedMesh twin
    const skinnedLike = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1));
    skinnedLike.boundingBox = new THREE.Box3(
      new THREE.Vector3(-0.5, -0.05, -0.5),
      new THREE.Vector3(0.5, 1.88, 0.5),
    );
    const groupWithOffset = new THREE.Group();
    groupWithOffset.position.set(1.5, 0.4, -2.5);
    groupWithOffset.add(skinnedLike);
    expect(measurePieceHeight(groupWithOffset)).toBeCloseTo(1.88, 3);

    expect(measurePieceHeight(null)).toBe(0);
    expect(measurePieceHeight(new THREE.Group())).toBe(0);
  });
});
