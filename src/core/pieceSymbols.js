import * as THREE from 'three';

const SYMBOL_GLYPHS = Object.freeze({
  k: '♔',
  q: '♕',
  r: '♖',
  b: '♗',
  n: '♘',
  p: '♙',
});

const SYMBOL_STYLE = Object.freeze({
  w: Object.freeze({
    fill: '#eaf6ff',
    ring: '#5dbbff',
    glyph: '#0e2236',
    shadow: 'rgba(10, 20, 32, 0.55)',
  }),
  b: Object.freeze({
    fill: '#1e1615',
    ring: '#ff783a',
    glyph: '#ffe7cb',
    shadow: 'rgba(0, 0, 0, 0.65)',
  }),
});

const SYMBOL_SIZE_WORLD = 0.46;
const SYMBOL_VERTICAL_GAP = 0.28;
const TEXTURE_SIZE = 128;

/**
 * Measure a piece object's height directly from its 3D bounds rather than constants.
 * Returns height above object.position.y, or 0 if no bounds can be read.
 */
export function measurePieceHeight(object) {
  if (!object) return 0;
  object.updateMatrixWorld?.(true);
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty() || !Number.isFinite(box.max.y) || !Number.isFinite(box.min.y)) {
    return 0;
  }
  const baseY = Number.isFinite(object.position?.y) ? object.position.y : 0;
  const fromBase = box.max.y - baseY;
  if (fromBase > 0.05) return fromBase;
  const span = box.max.y - box.min.y;
  return span > 0 ? span : 0;
}

function createSymbolTexture(type, color) {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext('2d');
  const style = SYMBOL_STYLE[color] ?? SYMBOL_STYLE.w;
  const glyph = SYMBOL_GLYPHS[type] ?? '';
  const half = TEXTURE_SIZE / 2;

  ctx.clearRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);

  // Soft outer shadow for separation over both light and dark tiles
  ctx.save();
  ctx.shadowColor = style.shadow;
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.beginPath();
  ctx.arc(half, half, 48, 0, Math.PI * 2);
  ctx.fillStyle = style.fill;
  ctx.fill();
  ctx.restore();

  // Crisp army-coloured ring
  ctx.beginPath();
  ctx.arc(half, half, 48, 0, Math.PI * 2);
  ctx.lineWidth = 7;
  ctx.strokeStyle = style.ring;
  ctx.stroke();

  // Outlined chess symbol drawn with fill + thin stroke so it stays crisp at phone scale
  ctx.font = '700 66px "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", "DejaVu Sans", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = style.glyph;
  ctx.strokeStyle = style.glyph;
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  ctx.strokeText(glyph, half, half + 4);
  ctx.fillText(glyph, half, half + 4);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Manages camera-facing chess symbol sprites above pieces without touching piece children.
 * Sprites live in their own group, never participate in raycasting, and dispose GPU resources cleanly.
 */
export function createPieceSymbols(scene) {
  const group = new THREE.Group();
  group.name = 'piece-symbols';
  group.visible = false;
  scene.add(group);

  let enabled = false;
  let hiddenForFight = false;
  const entries = new Map(); // piece Object3D -> { sprite, height, type, color, hiddenForMove }
  const materials = new Map(); // `${color}${type}` -> SpriteMaterial
  const textures = new Map(); // `${color}${type}` -> CanvasTexture

  function getMaterial(type, color) {
    const key = `${color}${type}`;
    let material = materials.get(key);
    if (!material) {
      const texture = createSymbolTexture(type, color);
      material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        sizeAttenuation: true,
      });
      textures.set(key, texture);
      materials.set(key, material);
    }
    return material;
  }

  function disposeGpuCache() {
    for (const material of materials.values()) {
      material.dispose();
    }
    for (const texture of textures.values()) {
      texture.dispose();
    }
    materials.clear();
    textures.clear();
  }

  function positionEntry(object, entry) {
    const y = (Number.isFinite(object.position?.y) ? object.position.y : 0) + entry.height + SYMBOL_VERTICAL_GAP;
    entry.sprite.position.set(object.position.x, y, object.position.z);
  }

  function createSpriteFor(object, type, color, knownHeight = null) {
    const measured = knownHeight ?? measurePieceHeight(object);
    const height = measured > 0 ? measured : 0;
    const sprite = new THREE.Sprite(getMaterial(type, color));
    sprite.scale.set(SYMBOL_SIZE_WORLD, SYMBOL_SIZE_WORLD, 1);
    sprite.renderOrder = 4;
    sprite.raycast = () => {};
    sprite.visible = enabled && !hiddenForFight && object.visible;
    group.add(sprite);
    const entry = { sprite, height, type, color, hiddenForMove: false };
    positionEntry(object, entry);
    return entry;
  }

  function attach(object, type, color) {
    if (!object) return;
    detach(object);
    const height = measurePieceHeight(object);
    if (!enabled) {
      entries.set(object, { sprite: null, height, type, color, hiddenForMove: false });
      return;
    }
    entries.set(object, createSpriteFor(object, type, color, height));
  }

  function detach(object) {
    const entry = entries.get(object);
    if (!entry) return;
    if (entry.sprite) {
      group.remove(entry.sprite);
    }
    entries.delete(object);
  }

  function clear() {
    for (const entry of entries.values()) {
      if (entry.sprite) group.remove(entry.sprite);
    }
    entries.clear();
  }

  function setEnabled(nextEnabled) {
    const active = Boolean(nextEnabled);
    if (active === enabled) return;
    enabled = active;
    group.visible = enabled && !hiddenForFight;

    if (enabled) {
      for (const [object, entry] of entries) {
        if (!entry.sprite) {
          const measured = entry.height > 0 ? entry.height : measurePieceHeight(object);
          entries.set(object, createSpriteFor(object, entry.type, entry.color, measured));
        }
      }
      update();
    } else {
      for (const entry of entries.values()) {
        if (entry.sprite) {
          group.remove(entry.sprite);
          entry.sprite = null;
        }
      }
      disposeGpuCache();
    }
  }

  function setHidden(hidden) {
    hiddenForFight = Boolean(hidden);
    group.visible = enabled && !hiddenForFight;
  }

  function setMoveHidden(objects, hidden) {
    for (const object of objects) {
      const entry = entries.get(object);
      if (!entry) continue;
      entry.hiddenForMove = Boolean(hidden);
      if (entry.sprite) {
        entry.sprite.visible = enabled && !hiddenForFight && !entry.hiddenForMove && object.visible;
      }
    }
  }

  function update() {
    if (!enabled || hiddenForFight) return;
    for (const [object, entry] of entries) {
      if (!entry.sprite) continue;
      if (!object.parent || !object.visible || entry.hiddenForMove) {
        entry.sprite.visible = false;
        continue;
      }
      entry.sprite.visible = true;
      positionEntry(object, entry);
    }
  }

  function dispose() {
    clear();
    disposeGpuCache();
    scene.remove(group);
  }

  return {
    attach,
    detach,
    clear,
    setEnabled,
    isEnabled: () => enabled,
    setHidden,
    setMoveHidden,
    update,
    dispose,
    count: () => entries.size,
  };
}
