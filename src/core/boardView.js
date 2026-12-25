import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  BOARD_SIZE,
  FILES,
  HALF_BOARD,
  RANKS,
  squareToWorld,
  worldToSquare,
} from './coords.js';
import { BORDER, Land } from './land.js';
import { Picture } from './quality.js';
import { createFallbackPiece, disposeFallbackPiece } from './pieces.js';

const DRAG_THRESHOLD_PX = 6;
const MAX_FRAME_DELTA = 0.05;

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function createCoordinateStripTexture({ labels, horizontal, flipLabels, maxAnisotropy }) {
  const longPx = 1024;
  const shortPx = 96;
  const canvas = document.createElement('canvas');
  canvas.width = horizontal ? longPx : shortPx;
  canvas.height = horizontal ? shortPx : longPx;

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f3e6c8';
  ctx.font = '700 54px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const step = longPx / labels.length;
  for (let i = 0; i < labels.length; i += 1) {
    const cx = horizontal ? (i + 0.5) * step : shortPx / 2;
    const cy = horizontal ? shortPx / 2 : (i + 0.5) * step;
    ctx.save();
    ctx.translate(cx, cy);
    if (flipLabels) {
      ctx.rotate(Math.PI);
    }
    ctx.fillText(labels[i], 0, 2);
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(maxAnisotropy || 1, 8);
  return texture;
}

function createSquareFrameGeometry(outer, inner) {
  const shape = new THREE.Shape();
  shape.moveTo(-outer, -outer);
  shape.lineTo(outer, -outer);
  shape.lineTo(outer, outer);
  shape.lineTo(-outer, outer);
  shape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(-inner, -inner);
  hole.lineTo(-inner, inner);
  hole.lineTo(inner, inner);
  hole.lineTo(inner, -inner);
  hole.closePath();
  shape.holes.push(hole);

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function getDefaultCameraPosition(flipped, aspect) {
  const zoomScale = aspect < 1 ? Math.min(1.8, 1.08 / Math.max(aspect, 0.56)) : 1;
  const zSign = flipped ? -1 : 1;
  return new THREE.Vector3(0, 10.6 * zoomScale, 7.0 * zoomScale * zSign);
}

export function createBoardView({ canvas, onSquareClick, graphics = 'auto' }) {
  const scene = new THREE.Scene();

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 140);
  camera.position.copy(getDefaultCameraPosition(false, 1));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 5.0;
  controls.maxDistance = 24.0;
  controls.minPolarAngle = 0.18;
  controls.maxPolarAngle = Math.PI / 2 - 0.09;
  controls.target.set(0, 0.1, 0);
  controls.update();

  const disposables = [];
  const track = (item) => {
    disposables.push(item);
    return item;
  };

  const land = new Land(scene, renderer);

  const boardGroup = new THREE.Group();
  boardGroup.name = 'board';
  scene.add(boardGroup);

  // Coordinate strips on all 4 borders
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const stripY = -0.010;
  const stripOffset = HALF_BOARD + BORDER / 2;

  const southTex = track(
    createCoordinateStripTexture({
      labels: FILES,
      horizontal: true,
      flipLabels: false,
      maxAnisotropy: maxAniso,
    }),
  );
  const northTex = track(
    createCoordinateStripTexture({
      labels: FILES,
      horizontal: true,
      flipLabels: true,
      maxAnisotropy: maxAniso,
    }),
  );
  const westTex = track(
    createCoordinateStripTexture({
      labels: [...RANKS].reverse(),
      horizontal: false,
      flipLabels: false,
      maxAnisotropy: maxAniso,
    }),
  );
  const eastTex = track(
    createCoordinateStripTexture({
      labels: [...RANKS].reverse(),
      horizontal: false,
      flipLabels: true,
      maxAnisotropy: maxAniso,
    }),
  );

  const horizStripGeo = track(new THREE.PlaneGeometry(BOARD_SIZE, BORDER - 0.08));
  horizStripGeo.rotateX(-Math.PI / 2);
  const vertStripGeo = track(new THREE.PlaneGeometry(BORDER - 0.08, BOARD_SIZE));
  vertStripGeo.rotateX(-Math.PI / 2);

  const addStrip = (geo, tex, x, z) => {
    const mat = track(
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, stripY, z);
    boardGroup.add(mesh);
  };

  addStrip(horizStripGeo, southTex, 0, stripOffset);
  addStrip(horizStripGeo, northTex, 0, -stripOffset);
  addStrip(vertStripGeo, westTex, -stripOffset, 0);
  addStrip(vertStripGeo, eastTex, stripOffset, 0);

  // Invisible picking plane flush with y = 0
  const pickPlaneGeo = track(new THREE.PlaneGeometry(BOARD_SIZE, BOARD_SIZE));
  pickPlaneGeo.rotateX(-Math.PI / 2);
  const pickPlaneMat = track(new THREE.MeshBasicMaterial({ visible: false }));
  const pickPlane = new THREE.Mesh(pickPlaneGeo, pickPlaneMat);
  boardGroup.add(pickPlane);

  // Highlight overlays
  const highlightGroup = new THREE.Group();
  highlightGroup.name = 'highlights';
  scene.add(highlightGroup);

  // A marker is also faintly visible through whatever stands in front of it.
  const alsoThrough = (mesh, strength = 0.42) => {
    const material = mesh.material.userData.through ??= track(mesh.material.clone());
    material.userData = {};
    material.depthFunc = THREE.GreaterDepth;
    material.opacity = mesh.material.opacity * strength;
    const ghost = new THREE.Mesh(mesh.geometry, material);
    ghost.renderOrder = 3;
    mesh.add(ghost);
  };

  const makeFillMesh = (hex, opacity) => {
    const geo = track(new THREE.PlaneGeometry(0.98, 0.98));
    geo.rotateX(-Math.PI / 2);
    const mat = track(
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    highlightGroup.add(mesh);
    return mesh;
  };

  const lastFromMesh = makeFillMesh(0xffc14a, 0.34);
  const lastToMesh = makeFillMesh(0xffc14a, 0.46);

  const selectedFill = makeFillMesh(0x3fe0c0, 0.34);
  const selectedFrameGeo = track(createSquareFrameGeometry(0.49, 0.415));
  const selectedFrameMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x62e0c8,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }),
  );
  const selectedFrame = new THREE.Mesh(selectedFrameGeo, selectedFrameMat);
  selectedFrame.visible = false;
  highlightGroup.add(selectedFrame);
  alsoThrough(selectedFrame);

  const checkRingGeo = track(new THREE.RingGeometry(0.26, 0.48, 32));
  checkRingGeo.rotateX(-Math.PI / 2);
  const checkRingMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff3b3b,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
  );
  const checkRing = new THREE.Mesh(checkRingGeo, checkRingMat);
  checkRing.visible = false;
  highlightGroup.add(checkRing);
  alsoThrough(checkRing, 0.6);

  const legalDotGeo = track(new THREE.CircleGeometry(0.155, 24));
  legalDotGeo.rotateX(-Math.PI / 2);
  const legalDotMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x4ff0d0,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }),
  );
  const legalCaptureGeo = track(new THREE.RingGeometry(0.35, 0.45, 32));
  legalCaptureGeo.rotateX(-Math.PI / 2);
  const legalCaptureMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff5a46,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  );

  // Pool enough markers for any single piece's maximum legal moves (27 for a queen)
  const dotPool = Array.from({ length: 32 }, () => {
    const m = new THREE.Mesh(legalDotGeo, legalDotMat);
    m.visible = false;
    highlightGroup.add(m);
    alsoThrough(m);
    return m;
  });
  const captureRingPool = Array.from({ length: 16 }, () => {
    const m = new THREE.Mesh(legalCaptureGeo, legalCaptureMat);
    m.visible = false;
    highlightGroup.add(m);
    alsoThrough(m, 0.6);
    return m;
  });

  // Piece tracking (pieces are direct children of `scene` per docs/DESIGN.md contract)
  const piecesBySquare = new Map();
  const pieceMeta = new WeakMap();
  const objectToSquare = new WeakMap();
  let director = null;
  let frameCallback = null;

  function placeObjectOnSquare(object, square) {
    const pos = squareToWorld(square);
    object.position.set(pos.x, pos.y, pos.z);
  }

  function spawnPiece(type, color, square) {
    const fromDirector = director?.createPiece ? director.createPiece(type, color) : null;
    const isFallback = !fromDirector;
    const object = fromDirector || createFallbackPiece(type, color);
    placeObjectOnSquare(object, square);

    pieceMeta.set(object, {
      isFallback,
      baseScale: object.scale.clone(),
      baseQuaternion: object.quaternion.clone(),
    });
    objectToSquare.set(object, square);
    piecesBySquare.set(square, object);
    scene.add(object);
    return object;
  }

  function removePieceObject(object) {
    if (!object) return;
    if (object.parent) {
      object.parent.remove(object);
    }
    const meta = pieceMeta.get(object);
    if (meta?.isFallback) {
      disposeFallbackPiece(object);
    }
    objectToSquare.delete(object);
  }

  function clearPieces() {
    for (const object of piecesBySquare.values()) {
      removePieceObject(object);
    }
    piecesBySquare.clear();
  }

  function resetPieceTransform(object, square) {
    const meta = pieceMeta.get(object);
    if (object.parent !== scene) {
      scene.add(object);
    }
    object.visible = true;
    placeObjectOnSquare(object, square);
    if (meta) {
      object.quaternion.copy(meta.baseQuaternion);
      object.scale.copy(meta.baseScale);
    }
  }

  function syncFromBoard(board) {
    clearPieces();
    for (let r = 0; r < board.length; r += 1) {
      for (let c = 0; c < board[r].length; c += 1) {
        const cell = board[r][c];
        if (!cell) continue;
        spawnPiece(cell.type, cell.color, cell.square);
      }
    }
  }

  function getPieceObject(square) {
    return piecesBySquare.get(square) ?? null;
  }

  function setHighlights({ selected = null, legalMoves = [], lastMove = null, checkSquare = null } = {}) {
    if (lastMove) {
      const pFrom = squareToWorld(lastMove.from);
      const pTo = squareToWorld(lastMove.to);
      lastFromMesh.position.set(pFrom.x, 0.004, pFrom.z);
      lastFromMesh.visible = true;
      lastToMesh.position.set(pTo.x, 0.004, pTo.z);
      lastToMesh.visible = true;
    } else {
      lastFromMesh.visible = false;
      lastToMesh.visible = false;
    }

    if (selected) {
      const p = squareToWorld(selected);
      selectedFill.position.set(p.x, 0.006, p.z);
      selectedFill.visible = true;
      selectedFrame.position.set(p.x, 0.008, p.z);
      selectedFrame.visible = true;
    } else {
      selectedFill.visible = false;
      selectedFrame.visible = false;
    }

    if (checkSquare) {
      const p = squareToWorld(checkSquare);
      checkRing.position.set(p.x, 0.009, p.z);
      checkRing.visible = true;
    } else {
      checkRing.visible = false;
    }

    for (const m of dotPool) m.visible = false;
    for (const m of captureRingPool) m.visible = false;

    const seenTargets = new Set();
    let dotIdx = 0;
    let ringIdx = 0;
    for (const move of legalMoves) {
      if (seenTargets.has(move.to)) continue;
      seenTargets.add(move.to);
      const p = squareToWorld(move.to);
      if (move.captured) {
        if (ringIdx < captureRingPool.length) {
          const ring = captureRingPool[ringIdx++];
          ring.position.set(p.x, 0.01, p.z);
          ring.visible = true;
        }
      } else if (dotIdx < dotPool.length) {
        const dot = dotPool[dotIdx++];
        dot.position.set(p.x, 0.01, p.z);
        dot.visible = true;
      }
    }
  }

  // Camera flip animation state
  let flipped = false;
  let cameraFlipTween = null;
  let activeMoveTweens = [];
  let inputLocked = false;
  let captureActive = false;

  function setFlipped(nextFlipped, { instant = false } = {}) {
    flipped = Boolean(nextFlipped);
    const aspect = camera.aspect || 1;
    const goalPos = getDefaultCameraPosition(flipped, aspect);
    const goalTarget = new THREE.Vector3(0, 0.1, 0);

    if (instant) {
      cameraFlipTween = null;
      camera.position.copy(goalPos);
      controls.target.copy(goalTarget);
      controls.update();
      return;
    }

    const startOffset = camera.position.clone().sub(controls.target);
    const startTarget = controls.target.clone();
    const startRadius = Math.hypot(startOffset.x, startOffset.z);
    const endRadius = Math.hypot(goalPos.x, goalPos.z);
    const startAngle = Math.atan2(startOffset.x, startOffset.z);
    const endAngle = Math.atan2(goalPos.x, goalPos.z);
    let deltaAngle = endAngle - startAngle;
    while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
    while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
    if (Math.abs(Math.abs(deltaAngle) - Math.PI) < 1e-3) {
      deltaAngle = Math.PI;
    }

    cameraFlipTween = {
      elapsed: 0,
      duration: 0.48,
      startAngle,
      deltaAngle,
      startRadius,
      endRadius,
      startY: startOffset.y,
      endY: goalPos.y,
      startTarget,
      goalTarget,
    };
  }

  function animatePieceTween({ object, from, to, hopHeight, duration }) {
    return new Promise((resolve) => {
      const startPos = squareToWorld(from);
      const endPos = squareToWorld(to);
      activeMoveTweens.push({
        object,
        startPos,
        endPos,
        hopHeight,
        elapsed: 0,
        duration,
        resolve,
      });
    });
  }

  /** Let the director show the move in the style of the piece. False when it cannot. */
  async function directMove(move, object) {
    if (!director?.playMove) return false;
    const pieces = [{ type: move.piece, color: move.color, object, from: move.from, to: move.to }];
    if (move.castle) {
      const { rookFrom, rookTo } = move.castle;
      const rook = piecesBySquare.get(rookFrom);
      if (rook) pieces.push({ type: 'r', color: move.color, object: rook, from: rookFrom, to: rookTo });
    }
    try {
      await director.playMove({ pieces, promotion: move.promotion });
      return true;
    } catch (err) {
      console.error('Fight director playMove failed:', err);
      return false;
    }
  }

  async function animateNonCaptureMove(move, { fastMode = false } = {}) {
    const pieceObj = piecesBySquare.get(move.from);
    if (!pieceObj) return;

    const scale = fastMode ? 0.45 : 1;
    piecesBySquare.delete(move.from);
    piecesBySquare.set(move.to, pieceObj);
    objectToSquare.set(pieceObj, move.to);

    const directed = await directMove(move, pieceObj);
    const tasks = [];
    if (directed) {
      if (move.castle) {
        const rookObj = piecesBySquare.get(move.castle.rookFrom);
        if (rookObj) {
          piecesBySquare.delete(move.castle.rookFrom);
          piecesBySquare.set(move.castle.rookTo, rookObj);
          objectToSquare.set(rookObj, move.castle.rookTo);
        }
      }
    } else if (move.castle) {
      const rookObj = piecesBySquare.get(move.castle.rookFrom);
      tasks.push(
        animatePieceTween({
          object: pieceObj,
          from: move.from,
          to: move.to,
          hopHeight: 0.04,
          duration: 0.4 * scale,
        }),
      );
      if (rookObj) {
        piecesBySquare.delete(move.castle.rookFrom);
        piecesBySquare.set(move.castle.rookTo, rookObj);
        objectToSquare.set(rookObj, move.castle.rookTo);
        tasks.push(
          animatePieceTween({
            object: rookObj,
            from: move.castle.rookFrom,
            to: move.castle.rookTo,
            hopHeight: 0.56,
            duration: 0.44 * scale,
          }),
        );
      }
    } else if (move.piece === 'n') {
      tasks.push(
        animatePieceTween({
          object: pieceObj,
          from: move.from,
          to: move.to,
          hopHeight: 0.88,
          duration: 0.36 * scale,
        }),
      );
    } else {
      tasks.push(
        animatePieceTween({
          object: pieceObj,
          from: move.from,
          to: move.to,
          hopHeight: 0.06,
          duration: 0.26 * scale,
        }),
      );
    }

    await Promise.all(tasks);

    resetPieceTransform(pieceObj, move.to);
    if (move.castle) {
      const rookObj = piecesBySquare.get(move.castle.rookTo);
      if (rookObj) resetPieceTransform(rookObj, move.castle.rookTo);
    }

    if (move.promotion) {
      removePieceObject(pieceObj);
      piecesBySquare.delete(move.to);
      spawnPiece(move.promotion, move.color, move.to);
    }
  }

  function snapshotCamera() {
    return {
      position: camera.position.clone(),
      quaternion: camera.quaternion.clone(),
      fov: camera.fov,
      target: controls.target.clone(),
    };
  }

  function restoreCamera(snap) {
    if (!snap) return;
    camera.position.copy(snap.position);
    camera.quaternion.copy(snap.quaternion);
    if (camera.fov !== snap.fov) {
      camera.fov = snap.fov;
      camera.updateProjectionMatrix();
    }
    controls.target.copy(snap.target);
  }

  function beginCapture() {
    captureActive = true;
    inputLocked = true;
    cameraFlipTween = null;
    controls.enabled = false;
  }

  function finalizeCapture(move, victimObj, cameraSnapshot, { failed = false } = {}) {
    try {
      // Remove victim from scene & piece map
      const trackedVictim = piecesBySquare.get(move.capturedSquare);
      if (trackedVictim === victimObj || !trackedVictim) {
        piecesBySquare.delete(move.capturedSquare);
      }
      removePieceObject(victimObj);

      // Update attacker map & snap cleanly to final destination (or promote)
      const attackerObj = piecesBySquare.get(move.from);
      piecesBySquare.delete(move.from);
      if (attackerObj) {
        if (move.promotion) {
          removePieceObject(attackerObj);
          spawnPiece(move.promotion, move.color, move.to);
        } else {
          resetPieceTransform(attackerObj, move.to);
          piecesBySquare.set(move.to, attackerObj);
          objectToSquare.set(attackerObj, move.to);
        }
      }

      if (failed) {
        restoreCamera(cameraSnapshot);
      }
    } finally {
      captureActive = false;
      inputLocked = false;
      controls.enabled = true;
      controls.update();
    }
  }

  function setInputLocked(locked) {
    inputLocked = Boolean(locked);
  }

  // Pointer click vs orbit drag detection
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const activePointers = new Set();
  let pointerState = null;

  function pickSquare(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);

    const targets = [...piecesBySquare.values(), pickPlane];
    const hits = raycaster.intersectObjects(targets, true);
    if (hits.length === 0) return null;

    for (const hit of hits) {
      if (hit.object === pickPlane) {
        return worldToSquare(hit.point.x, hit.point.z);
      }
      let cur = hit.object;
      while (cur) {
        const sq = objectToSquare.get(cur);
        if (sq) return sq;
        cur = cur.parent;
      }
    }
    return null;
  }

  // Square whose centre is under the pointer on the board surface, ignoring pieces.
  // Lets a move hint stay clickable when the selected piece stands in front of it.
  function pickGroundSquare() {
    const [hit] = raycaster.intersectObject(pickPlane);
    const square = hit && worldToSquare(hit.point.x, hit.point.z);
    if (!square) return null;
    const centre = squareToWorld(square);
    return Math.hypot(hit.point.x - centre.x, hit.point.z - centre.z) <= 0.32 ? square : null;
  }

  function onPointerDown(event) {
    activePointers.add(event.pointerId);
    if (activePointers.size > 1) {
      if (pointerState) pointerState.cancelled = true;
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      pointerState = null;
      return;
    }
    pointerState = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      maxDist: 0,
      cancelled: false,
    };
  }

  function onPointerMove(event) {
    if (!pointerState || pointerState.pointerId !== event.pointerId) return;
    const dist = Math.hypot(event.clientX - pointerState.startX, event.clientY - pointerState.startY);
    if (dist > pointerState.maxDist) {
      pointerState.maxDist = dist;
    }
  }

  function onPointerUp(event) {
    activePointers.delete(event.pointerId);
    const state = pointerState;
    if (!state || state.pointerId !== event.pointerId) return;
    pointerState = null;

    if (inputLocked || state.cancelled) return;
    const endDist = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
    if (Math.max(state.maxDist, endDist) > DRAG_THRESHOLD_PX) return;

    const square = pickSquare(event.clientX, event.clientY);
    if (square && onSquareClick) {
      onSquareClick(square, pickGroundSquare());
    }
  }

  function onPointerCancel(event) {
    activePointers.delete(event.pointerId);
    if (pointerState && pointerState.pointerId === event.pointerId) {
      pointerState = null;
    }
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', onPointerCancel);

  // Stop any flip tween if the user manually orbits
  function onControlsStart() {
    cameraFlipTween = null;
  }
  controls.addEventListener('start', onControlsStart);

  // Responsive resizing
  let sizedOnce = false;
  let onLevel = null;
  const picture = new Picture({
    renderer,
    scene,
    camera,
    setting: graphics,
    device: {
      cores: navigator.hardwareConcurrency,
      memory: navigator.deviceMemory,
      touch: window.matchMedia?.('(pointer: coarse)').matches,
    },
    onLevel(level) {
      land.setLevel(level);
      onLevel?.(level);
    },
  });

  function resize() {
    const parent = canvas.parentElement;
    const width = parent ? parent.clientWidth : canvas.clientWidth;
    const height = parent ? parent.clientHeight : canvas.clientHeight;
    if (width <= 0 || height <= 0) return;

    const prevAspect = camera.aspect;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    picture.resize(width, height);
    director?.resize?.(picture.pixelHeight);

    // On initial mount or significant portrait/landscape flip, keep whole board comfortably framed.
    if (!sizedOnce || (prevAspect < 1) !== (camera.aspect < 1)) {
      if (!captureActive) {
        setFlipped(flipped, { instant: true });
      }
      sizedOnce = true;
    }
  }

  const resizeObserver = new ResizeObserver(resize);
  if (canvas.parentElement) {
    resizeObserver.observe(canvas.parentElement);
  }
  window.addEventListener('resize', resize);
  resize();

  // Render loop
  let rafId = null;
  let lastTime = performance.now();
  let disposed = false;

  function tick(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    const real = Math.max((now - lastTime) / 1000, 0);
    const dt = Math.min(real, MAX_FRAME_DELTA);
    lastTime = now;

    // Advance piece move tweens
    if (activeMoveTweens.length > 0) {
      const remaining = [];
      for (const tw of activeMoveTweens) {
        tw.elapsed += dt;
        const rawT = tw.duration > 0 ? Math.min(tw.elapsed / tw.duration, 1) : 1;
        const eased = easeInOutCubic(rawT);
        const x = tw.startPos.x + (tw.endPos.x - tw.startPos.x) * eased;
        const z = tw.startPos.z + (tw.endPos.z - tw.startPos.z) * eased;
        const y = 4 * tw.hopHeight * rawT * (1 - rawT);
        tw.object.position.set(x, y, z);
        if (rawT >= 1) {
          tw.resolve();
        } else {
          remaining.push(tw);
        }
      }
      activeMoveTweens = remaining;
    }

    // Advance smooth camera flip tween
    if (cameraFlipTween && !captureActive) {
      const tw = cameraFlipTween;
      tw.elapsed += dt;
      const rawT = Math.min(tw.elapsed / tw.duration, 1);
      const eased = easeInOutCubic(rawT);
      const angle = tw.startAngle + tw.deltaAngle * eased;
      const radius = tw.startRadius + (tw.endRadius - tw.startRadius) * eased;
      const y = tw.startY + (tw.endY - tw.startY) * eased;
      controls.target.lerpVectors(tw.startTarget, tw.goalTarget, eased);
      camera.position.set(
        controls.target.x + Math.sin(angle) * radius,
        controls.target.y + y,
        controls.target.z + Math.cos(angle) * radius,
      );
      if (rawT >= 1) {
        cameraFlipTween = null;
      }
    }

    if (checkRing.visible) {
      const pulse = 0.65 + Math.sin(now * 0.006) * 0.22;
      checkRingMat.opacity = pulse;
    }

    if (frameCallback) {
      frameCallback(dt);
    }

    if (!captureActive) {
      controls.update();
    }

    land.update(now / 1000, camera);
    picture.excuse(Boolean(director?.unpacking), real);
    picture.draw(real);
  }

  rafId = requestAnimationFrame(tick);

  function setDirector(nextDirector) {
    director = nextDirector;
    onLevel = (level) => {
      director.setQuality?.(level);
      director.resize?.(picture.pixelHeight);
    };
    onLevel(picture.level);
  }

  function setOnFrame(cb) {
    frameCallback = cb;
  }

  function dispose() {
    disposed = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
    resizeObserver.disconnect();
    window.removeEventListener('resize', resize);
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('pointermove', onPointerMove);
    renderer.domElement.removeEventListener('pointerup', onPointerUp);
    renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
    controls.removeEventListener('start', onControlsStart);
    controls.dispose();
    clearPieces();
    director?.dispose?.();
    picture.dispose();
    land.dispose();
    for (const item of disposables) {
      item.dispose?.();
    }
    renderer.dispose();
  }

  return {
    scene,
    camera,
    renderer,
    setDirector,
    setOnFrame,
    syncFromBoard,
    getPieceObject,
    setHighlights,
    setFlipped,
    isFlipped: () => flipped,
    animateNonCaptureMove,
    snapshotCamera,
    restoreCamera,
    beginCapture,
    finalizeCapture,
    setInputLocked,
    setGraphics: (setting) => picture.choose(setting),
    forgive: () => picture.forgive(),
    graphicsLevel: () => picture.level.name,
    resize,
    dispose,
  };
}
