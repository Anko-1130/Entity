import '../style.css';
import { GridHelper, Group, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Engine } from './Engine.js';
import { WorldInspector } from './ui/WorldInspector.ts';

const canvas = document.querySelector('#viewport');
let engine;

try {
  engine = new Engine(canvas);
} catch (error) {
  const panel = document.createElement('section');
  panel.className = 'fatal-error';
  panel.setAttribute('role', 'alert');
  const card = document.createElement('div');
  card.className = 'fatal-error-card';
  const kicker = document.createElement('p');
  kicker.className = 'fatal-error-kicker';
  kicker.textContent = 'ENTITY · STARTUP DIAGNOSTICS';
  const title = document.createElement('h1');
  title.textContent = 'ワールドを起動できませんでした';
  const copy = document.createElement('p');
  copy.className = 'fatal-error-copy';
  copy.textContent = '初期化中に問題が発生しました。診断情報を確認し、修正後に再読み込みしてください。';
  const detail = document.createElement('pre');
  detail.className = 'fatal-error-detail';
  detail.textContent = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const retry = document.createElement('button');
  retry.className = 'fatal-error-retry';
  retry.type = 'button';
  retry.textContent = '再読み込み';
  retry.addEventListener('click', () => window.location.reload());
  card.append(kicker, title, copy, detail, retry);
  panel.append(card);
  document.body.appendChild(panel);
  throw error;
}

// The viewport is an editor workspace, not a pre-built showcase scene.
// Users start with atmosphere, an optional construction grid and an empty world.
const controls = new OrbitControls(engine.camera, canvas);
controls.target.set(0, 1.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.enablePan = true;
controls.screenSpacePanning = true;
controls.rotateSpeed = 0.48;
controls.panSpeed = 0.75;
controls.zoomSpeed = 0.82;
controls.minDistance = 1.5;
controls.maxDistance = 900;
controls.maxPolarAngle = Math.PI * 0.495;

// A two-scale, transparent editor grid. It is a viewport aid only: no ground
// mesh, water plane, mountain silhouettes or sample geometry are put in World.
const gridGroup = new Group();
gridGroup.name = 'Entity.Editor.ConstructionGrid';

const minorGrid = new GridHelper(600, 600, 0x5caacb, 0x536579);
minorGrid.name = 'Entity.Editor.MinorGrid';
minorGrid.position.y = -0.015;
minorGrid.material.transparent = true;
minorGrid.material.opacity = 0.18;
minorGrid.material.depthWrite = false;
minorGrid.material.toneMapped = false;

const majorGrid = new GridHelper(600, 60, 0x58c7ed, 0x43596f);
majorGrid.name = 'Entity.Editor.MajorGrid';
majorGrid.position.y = -0.008;
majorGrid.material.transparent = true;
majorGrid.material.opacity = 0.36;
majorGrid.material.depthWrite = false;
majorGrid.material.toneMapped = false;

gridGroup.add(minorGrid, majorGrid);
// Editor helpers render in a dedicated camera layer. Probe captures and game
// cameras that only use layer 0 never bake the construction grid into the world.
gridGroup.traverse((helper) => helper.layers.set(31));
engine.camera.layers.enable(31);
engine.add(gridGroup);

const worldInspector = new WorldInspector(engine, controls, { grid: gridGroup });

// OrbitControls owns pointer / touch camera gestures. Keyboard navigation is
// deliberately separate from UI events so sliders and text inputs never move
// the editor camera.
const keyState = new Set();
window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight'].includes(event.code)) {
    keyState.add(event.code);
  }
});
window.addEventListener('keyup', (event) => keyState.delete(event.code));
window.addEventListener('blur', () => keyState.clear());

engine.setFrameHook((dt, elapsed) => {
  controls.update();
  const movement = new Vector3();
  if (keyState.has('KeyW')) movement.z -= 1;
  if (keyState.has('KeyS')) movement.z += 1;
  if (keyState.has('KeyA')) movement.x -= 1;
  if (keyState.has('KeyD')) movement.x += 1;
  if (keyState.has('KeyE')) movement.y += 1;
  if (keyState.has('KeyQ')) movement.y -= 1;

  if (movement.lengthSq() > 0) {
    const speed = keyState.has('ShiftLeft') || keyState.has('ShiftRight') ? 48 : 16;
    movement.normalize().multiplyScalar(dt * speed);
    engine.camera.position.add(movement);
    controls.target.add(movement);
  }
  worldInspector.update(elapsed);
});

window.addEventListener('beforeunload', () => {
  worldInspector.dispose();
  controls.dispose();
  engine.dispose();
}, { once: true });

engine.start();

if (import.meta.env.DEV) {
  window.entityEngine = engine;
  window.entityControls = controls;
  window.entityEditor = { grid: gridGroup };
}
