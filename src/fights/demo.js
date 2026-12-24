// Standalone page for judging the fights. It plays the part of core: it owns the
// scene and follows the contract in docs/DESIGN.md.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createFightDirector } from './index.js';

const NAMES = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
const BACK_RANK = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
const $ = (id) => document.getElementById(id);

const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2b3242);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
const controls = new OrbitControls(camera, canvas);
controls.maxPolarAngle = 1.45;
controls.minDistance = 3;
controls.maxDistance = 22;

scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x6a5a4c, 2.1));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.8);
sun.position.set(5, 9, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, far: 25 });
scene.add(sun);

const tile = new THREE.BoxGeometry(1, 0.2, 1);
const tileMaterials = [0x7d5a44, 0xe3cfae].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
const board = new THREE.Group();
for (let file = 0; file < 8; file++) {
  for (let rank = 0; rank < 8; rank++) {
    const square = new THREE.Mesh(tile, tileMaterials[(file + rank) % 2]);
    square.position.set(file - 3.5, -0.1, 3.5 - rank);
    square.receiveShadow = true;
    board.add(square);
  }
}
const frame = new THREE.Mesh(new THREE.BoxGeometry(8.7, 0.3, 8.7), new THREE.MeshStandardMaterial({ color: 0x43302a, roughness: 0.7 }));
frame.position.y = -0.17;
frame.receiveShadow = true;
board.add(frame);
scene.add(board);

// Core owns the sounds. The glob is empty, and the demo silent, when they are not there.
const [loadSound] = Object.values(import.meta.glob('../core/sound.js'));
const sound = loadSound ? (await loadSound()).createSound?.() : undefined;
const director = createFightDirector({ scene, camera, renderer, sound });
let pieces = [];
let playing = false;
let again = 0;

function plainShape(type, color) {
  const height = { p: 0.7, n: 0.9, b: 1, r: 0.85, q: 1.2, k: 1.3 }[type];
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.32, height, 20).translate(0, height / 2, 0),
    new THREE.MeshStandardMaterial({ color: color === 'w' ? 0xf4ead6 : 0x35313d }),
  );
  mesh.castShadow = true;
  return mesh;
}

function place(type, color, square) {
  const object = ($('shapes').checked ? null : director.createPiece(type, color)) ?? plainShape(type, color);
  object.position.set(square.charCodeAt(0) - 97 - 3.5, 0, 3.5 - (Number(square[1]) - 1));
  scene.add(object);
  const piece = { type, color, square, object };
  pieces.push(piece);
  return piece;
}

/** Both armies on their home ranks, with the two fighters in the middle. */
function setUp() {
  pieces.forEach(({ object }) => scene.remove(object));
  pieces = [];
  const side = $('side').value;
  const other = side === 'w' ? 'b' : 'w';
  for (const [color, back, front] of [['w', 1, 2], ['b', 8, 7]]) {
    BACK_RANK.forEach((type, i) => {
      const file = 'abcdefgh'[i];
      place(type, color, `${file}${back}`);
      // The two files the fighters came from stay empty.
      if (file !== 'd' && file !== 'e') place('p', color, `${file}${front}`);
    });
  }
  const type = $('attacker').value;
  const to = side === 'w' ? 'd5' : 'e4';
  const knightFrom = side === 'w' ? 'e3' : 'd6';
  const straightFrom = side === 'w' ? 'd3' : 'e6';
  const from = type === 'n' ? knightFrom : type === 'r' ? straightFrom : side === 'w' ? 'e4' : 'd5';
  return { attacker: place(type, side, from), victim: place($('victim').value, other, to), to, isEnPassant: false, promotion: null };
}

async function play() {
  if (playing) return;
  playing = true;
  again = 0;
  controls.enabled = false;
  const ctx = setUp();
  const began = performance.now();
  $('status').textContent = 'Fighting';
  try {
    await director.playCapture(ctx);
    $('status').textContent = `Done in ${((performance.now() - began) / 1000).toFixed(1)} s`;
  } catch (error) {
    console.error(error);
    $('status').textContent = 'The fight failed, see the console';
  }
  scene.remove(ctx.victim.object);
  controls.enabled = true;
  playing = false;
  again = $('loop').checked ? 1.2 : 0;
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}

function advance(delta) {
  if (!playing) controls.update();
  director.update(delta);
  if (again > 0 && (again -= delta) <= 0) play();
  renderer.render(scene, camera);
}

for (const id of ['attacker', 'victim']) {
  for (const [type, name] of Object.entries(NAMES)) $(id).add(new Option(name, type));
}
for (const id of ['attacker', 'victim', 'side', 'shapes']) {
  $(id).addEventListener('change', () => {
    director.skip();
    again = 0;
    setTimeout(play);
  });
}
$('panel').addEventListener('submit', (event) => {
  event.preventDefault();
  director.skip();
  setTimeout(play);
});
$('skip').addEventListener('click', () => director.skip());
$('loop').addEventListener('change', () => { again = $('loop').checked && !playing ? 0.1 : 0; });
$('fast').addEventListener('change', () => director.setFastMode($('fast').checked));
addEventListener('resize', resize);

resize();
camera.position.set(0, 7.5, 9.5);
controls.target.set(0, 0, 0.4);
controls.update();
await director.load();

if (new URLSearchParams(location.search).has('manual')) {
  // For automated checks: the page only moves when told to.
  $('loop').checked = false;
  setUp();
  Object.assign(window, { fightDemo: { advance, play, scene, camera, director, setUp } });
  $('status').textContent = 'Manual';
} else {
  const timer = new THREE.Timer();
  timer.connect(document);
  renderer.setAnimationLoop(() => {
    timer.update();
    advance(Math.min(timer.getDelta(), 0.1) * ($('slow').checked ? 0.25 : 1));
  });
  play();
}
