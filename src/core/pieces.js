import * as THREE from 'three';

// Shared geometry cache so fallback pieces reuse geometry buffers safely.
const geometryCache = new Map();

function getCached(key, factory) {
  let geo = geometryCache.get(key);
  if (!geo) {
    geo = factory();
    geometryCache.set(key, geo);
  }
  return geo;
}

function makeLathe(points, segments = 28) {
  const vecs = points.map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(vecs, segments);
}

function createMaterial(color) {
  if (color === 'w') {
    return new THREE.MeshStandardMaterial({
      color: 0xf1e8d6,
      roughness: 0.34,
      metalness: 0.04,
    });
  }
  return new THREE.MeshStandardMaterial({
    color: 0x333844,
    roughness: 0.32,
    metalness: 0.14,
  });
}

function createAccentMaterial(color) {
  if (color === 'w') {
    return new THREE.MeshStandardMaterial({
      color: 0xd4be92,
      roughness: 0.38,
      metalness: 0.18,
    });
  }
  return new THREE.MeshStandardMaterial({
    color: 0x8f7752,
    roughness: 0.36,
    metalness: 0.32,
  });
}

function makeShadowMesh(geometry, material) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addBaseTrim(group, radius, accentMat) {
  const geo = getCached(`trim-${radius.toFixed(3)}`, () => {
    const g = new THREE.CylinderGeometry(radius, radius + 0.008, 0.028, 28);
    g.translate(0, 0.014, 0);
    return g;
  });
  group.add(makeShadowMesh(geo, accentMat));
}

function buildPawn(mat, accentMat) {
  const group = new THREE.Group();
  const bodyGeo = getCached('pawn-body', () =>
    makeLathe([
      [0.0, 0.0],
      [0.24, 0.0],
      [0.245, 0.05],
      [0.21, 0.11],
      [0.16, 0.16],
      [0.125, 0.25],
      [0.09, 0.42],
      [0.145, 0.46],
      [0.145, 0.495],
      [0.085, 0.52],
      [0.0, 0.54],
    ]),
  );
  const headGeo = getCached('pawn-head', () => {
    const g = new THREE.SphereGeometry(0.148, 24, 18);
    g.translate(0, 0.645, 0);
    return g;
  });
  group.add(makeShadowMesh(bodyGeo, mat));
  group.add(makeShadowMesh(headGeo, mat));
  addBaseTrim(group, 0.246, accentMat);
  return group;
}

function buildRook(mat, accentMat) {
  const group = new THREE.Group();
  const bodyGeo = getCached('rook-body', () =>
    makeLathe([
      [0.0, 0.0],
      [0.285, 0.0],
      [0.285, 0.06],
      [0.245, 0.13],
      [0.2, 0.19],
      [0.18, 0.42],
      [0.172, 0.66],
      [0.238, 0.72],
      [0.245, 0.85],
      [0.175, 0.85],
      [0.165, 0.78],
      [0.0, 0.78],
    ]),
  );
  const merlonGeo = getCached('rook-merlon', () => {
    const g = new THREE.BoxGeometry(0.115, 0.11, 0.095);
    g.translate(0, 0.905, 0);
    return g;
  });

  group.add(makeShadowMesh(bodyGeo, mat));
  addBaseTrim(group, 0.288, accentMat);

  const count = 6;
  const ringRadius = 0.195;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    const merlon = makeShadowMesh(merlonGeo, mat);
    merlon.position.set(Math.sin(angle) * ringRadius, 0, Math.cos(angle) * ringRadius);
    merlon.rotation.y = angle;
    group.add(merlon);
  }
  return group;
}

function buildKnight(mat, accentMat, color) {
  const group = new THREE.Group();
  const baseGeo = getCached('knight-base', () =>
    makeLathe([
      [0.0, 0.0],
      [0.285, 0.0],
      [0.285, 0.06],
      [0.25, 0.13],
      [0.205, 0.18],
      [0.0, 0.18],
    ]),
  );

  // Horse profile facing +x in XY plane, rotated around Y so white faces -z and black faces +z.
  const headGeo = getCached('knight-head', () => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.18, 0.17);
    shape.lineTo(0.17, 0.17);
    shape.quadraticCurveTo(0.16, 0.3, 0.08, 0.43);
    shape.quadraticCurveTo(0.11, 0.56, 0.18, 0.62);
    shape.lineTo(0.285, 0.65);
    shape.quadraticCurveTo(0.32, 0.68, 0.285, 0.745);
    shape.lineTo(0.12, 0.855);
    shape.lineTo(0.06, 0.995);
    shape.quadraticCurveTo(0.025, 1.035, -0.015, 0.95);
    shape.lineTo(-0.075, 1.025);
    shape.quadraticCurveTo(-0.115, 1.035, -0.115, 0.92);
    shape.quadraticCurveTo(-0.23, 0.78, -0.225, 0.56);
    shape.quadraticCurveTo(-0.22, 0.34, -0.18, 0.17);

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 0.21,
      bevelEnabled: true,
      bevelThickness: 0.038,
      bevelSize: 0.028,
      bevelSegments: 3,
      curveSegments: 16,
    });
    g.translate(0, 0, -0.105);
    return g;
  });

  const maneGeo = getCached('knight-mane', () => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.185, 0.24);
    shape.quadraticCurveTo(-0.265, 0.45, -0.255, 0.72);
    shape.quadraticCurveTo(-0.24, 0.84, -0.135, 0.925);
    shape.lineTo(-0.095, 0.88);
    shape.quadraticCurveTo(-0.195, 0.74, -0.185, 0.54);
    shape.quadraticCurveTo(-0.18, 0.38, -0.145, 0.24);
    shape.closePath();

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 2,
      curveSegments: 12,
    });
    g.translate(0, 0, -0.045);
    return g;
  });

  const body = new THREE.Group();
  body.add(makeShadowMesh(headGeo, mat));
  body.add(makeShadowMesh(maneGeo, accentMat));
  // Rotating +PI/2 around Y maps +x to -z (White forward); -PI/2 maps +x to +z (Black forward).
  body.rotation.y = color === 'w' ? Math.PI / 2 : -Math.PI / 2;

  group.add(makeShadowMesh(baseGeo, mat));
  group.add(body);
  addBaseTrim(group, 0.288, accentMat);
  return group;
}

function buildBishop(mat, accentMat, color) {
  const group = new THREE.Group();
  const bodyGeo = getCached('bishop-body', () =>
    makeLathe([
      [0.0, 0.0],
      [0.27, 0.0],
      [0.27, 0.055],
      [0.23, 0.125],
      [0.17, 0.19],
      [0.125, 0.44],
      [0.095, 0.62],
      [0.175, 0.665],
      [0.175, 0.705],
      [0.105, 0.73],
      [0.172, 0.85],
      [0.145, 0.96],
      [0.075, 1.07],
      [0.0, 1.115],
    ]),
  );
  const finialGeo = getCached('bishop-finial', () => {
    const g = new THREE.SphereGeometry(0.056, 18, 14);
    g.translate(0, 1.145, 0);
    return g;
  });
  const sashGeo = getCached('bishop-sash', () => {
    const g = new THREE.BoxGeometry(0.32, 0.032, 0.085);
    return g;
  });

  group.add(makeShadowMesh(bodyGeo, mat));
  group.add(makeShadowMesh(finialGeo, accentMat));
  addBaseTrim(group, 0.274, accentMat);

  const sash = makeShadowMesh(sashGeo, accentMat);
  sash.position.set(0, 0.895, color === 'w' ? -0.115 : 0.115);
  sash.rotation.z = color === 'w' ? -0.58 : 0.58;
  group.add(sash);
  return group;
}

function buildQueen(mat, accentMat) {
  const group = new THREE.Group();
  const bodyGeo = getCached('queen-body', () =>
    makeLathe([
      [0.0, 0.0],
      [0.3, 0.0],
      [0.3, 0.06],
      [0.26, 0.135],
      [0.195, 0.21],
      [0.145, 0.48],
      [0.105, 0.78],
      [0.19, 0.83],
      [0.19, 0.875],
      [0.115, 0.9],
      [0.175, 1.05],
      [0.23, 1.175],
      [0.165, 1.215],
      [0.0, 1.24],
    ]),
  );
  const collarGeo = getCached('queen-collar', () => {
    const g = new THREE.TorusGeometry(0.185, 0.022, 10, 28);
    g.rotateX(Math.PI / 2);
    g.translate(0, 1.155, 0);
    return g;
  });
  const pearlGeo = getCached('queen-pearl', () => new THREE.SphereGeometry(0.036, 12, 10));
  const finialGeo = getCached('queen-finial', () => {
    const g = new THREE.SphereGeometry(0.062, 18, 14);
    g.translate(0, 1.305, 0);
    return g;
  });

  group.add(makeShadowMesh(bodyGeo, mat));
  group.add(makeShadowMesh(collarGeo, accentMat));
  group.add(makeShadowMesh(finialGeo, accentMat));
  addBaseTrim(group, 0.304, accentMat);

  const count = 8;
  const ringRadius = 0.21;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    const pearl = makeShadowMesh(pearlGeo, accentMat);
    pearl.position.set(Math.sin(angle) * ringRadius, 1.215, Math.cos(angle) * ringRadius);
    group.add(pearl);
  }
  return group;
}

function buildKing(mat, accentMat) {
  const group = new THREE.Group();
  const bodyGeo = getCached('king-body', () =>
    makeLathe([
      [0.0, 0.0],
      [0.315, 0.0],
      [0.315, 0.065],
      [0.27, 0.145],
      [0.205, 0.22],
      [0.155, 0.52],
      [0.115, 0.85],
      [0.205, 0.905],
      [0.205, 0.95],
      [0.125, 0.98],
      [0.185, 1.14],
      [0.225, 1.265],
      [0.175, 1.305],
      [0.095, 1.33],
      [0.0, 1.34],
    ]),
  );
  const collarGeo = getCached('king-collar', () => {
    const g = new THREE.TorusGeometry(0.195, 0.024, 10, 28);
    g.rotateX(Math.PI / 2);
    g.translate(0, 1.245, 0);
    return g;
  });
  const crossVGeo = getCached('king-cross-v', () => {
    const g = new THREE.BoxGeometry(0.058, 0.21, 0.058);
    g.translate(0, 1.435, 0);
    return g;
  });
  const crossHGeo = getCached('king-cross-h', () => {
    const g = new THREE.BoxGeometry(0.165, 0.055, 0.058);
    g.translate(0, 1.46, 0);
    return g;
  });

  group.add(makeShadowMesh(bodyGeo, mat));
  group.add(makeShadowMesh(collarGeo, accentMat));
  group.add(makeShadowMesh(crossVGeo, accentMat));
  group.add(makeShadowMesh(crossHGeo, accentMat));
  addBaseTrim(group, 0.318, accentMat);
  return group;
}

/**
 * Create a simple, recognisable Staunton-style fallback piece.
 * Origin is at the centre of the base (y = 0); fits in 0.8 x 0.8 x 1.6.
 * White faces -z, black faces +z.
 */
export function createFallbackPiece(type, color) {
  const mat = createMaterial(color);
  const accentMat = createAccentMaterial(color);

  let group;
  switch (type) {
    case 'p':
      group = buildPawn(mat, accentMat);
      break;
    case 'r':
      group = buildRook(mat, accentMat);
      break;
    case 'n':
      group = buildKnight(mat, accentMat, color);
      break;
    case 'b':
      group = buildBishop(mat, accentMat, color);
      break;
    case 'q':
      group = buildQueen(mat, accentMat);
      break;
    case 'k':
      group = buildKing(mat, accentMat);
      break;
    default:
      throw new RangeError(`Unknown piece type: ${String(type)}`);
  }

  group.name = `fallback-${color}-${type}`;
  group.userData.isFallback = true;
  group.userData.pieceMaterials = [mat, accentMat];
  return group;
}

export function disposeFallbackPiece(object) {
  if (!object?.userData?.isFallback) return;
  const mats = object.userData.pieceMaterials;
  if (Array.isArray(mats)) {
    for (const mat of mats) {
      mat.dispose();
    }
  }
}
