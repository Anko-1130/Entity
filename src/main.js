import '../style.css';
import {
  BoxGeometry,
  CylinderGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  TorusKnotGeometry,
  Vector3,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Engine } from './Engine.js';
import { WorldInspector } from './ui/WorldInspector.ts';

const canvas = document.querySelector('#viewport');
let engine;
try {
  engine = new Engine(canvas);
} catch (error) {
  const panel = document.createElement('pre');
  panel.textContent = `ENTITY ENGINE INITIALIZATION FAILED\n\n${error.message}`;
  Object.assign(panel.style, {
    position: 'fixed', inset: '24px', padding: '24px', color: '#f0d5d5',
    background: '#130d15', border: '1px solid #814d5d', whiteSpace: 'pre-wrap',
    font: '13px/1.6 ui-monospace, monospace', zIndex: '20',
  });
  document.body.appendChild(panel);
  throw error;
}

const controls = new OrbitControls(engine.camera, canvas);
controls.target.set(0, 3, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.enablePan = false;
controls.rotateSpeed = 0.48;
controls.zoomSpeed = 0.72;
controls.minDistance = 5;
controls.maxDistance = 90;
controls.maxPolarAngle = Math.PI * 0.49;

// The world is a permanent sky-dome: UI panels float above this canvas only.
let waterTimeUniform = null;
const waterMaterial = new MeshPhysicalMaterial({
  color: 0x496c82, roughness: 0.17, metalness: 0.0,
  ior: 1.333,
  clearcoat: 1.0, clearcoatRoughness: 0.12, envMapIntensity: 2.65,
});
const applyWaterRippleShader = (shader) => {
  shader.uniforms.uEntityWaterTime = { value: 0 };
  waterTimeUniform = shader.uniforms.uEntityWaterTime;
  shader.vertexShader = shader.vertexShader.replace(
    '#include <common>',
    '#include <common>\nuniform float uEntityWaterTime;',
  );
  shader.vertexShader = shader.vertexShader.replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
      float entityWaveA = sin(position.x * 0.115 + uEntityWaterTime * 0.72);
      float entityWaveB = cos(position.y * 0.087 - uEntityWaterTime * 0.51);
      float entityWaveC = sin((position.x + position.y) * 0.19 + uEntityWaterTime * 0.34);
      transformed.z += entityWaveA * 0.045 + entityWaveB * 0.035 + entityWaveC * 0.018;`,
  );
  shader.vertexShader = shader.vertexShader.replace(
    '#include <beginnormal_vertex>',
    `#include <beginnormal_vertex>
      float entitySlopeX = 0.045 * 0.115 * cos(position.x * 0.115 + uEntityWaterTime * 0.72)
        + 0.018 * 0.19 * cos((position.x + position.y) * 0.19 + uEntityWaterTime * 0.34);
      float entitySlopeY = -0.035 * 0.087 * sin(position.y * 0.087 - uEntityWaterTime * 0.51)
        + 0.018 * 0.19 * cos((position.x + position.y) * 0.19 + uEntityWaterTime * 0.34);
      objectNormal = normalize(vec3(-entitySlopeX, -entitySlopeY, 1.0));`,
  );
};
waterMaterial.customProgramCacheKey = () => 'entity-water-ripple-v1';
const floor = new Mesh(new PlaneGeometry(160, 160, 96, 96), waterMaterial);
floor.rotation.x = -Math.PI / 2;

floor.position.y = -0.08;
engine.add(floor);
engine.graphics.ssrPass.selects = [floor];

// CSM.setupMaterial installs its own shader hook. Compose our water-normal
// modification after that hook so cascaded shadows and ripples both survive.
const csmWaterCompile = waterMaterial.onBeforeCompile;
waterMaterial.onBeforeCompile = function (shader, renderer) {
  csmWaterCompile.call(this, shader, renderer);
  applyWaterRippleShader(shader);
};

// Layered distant ridgelines give the sky a readable horizon: painterly colour
// planes sit behind physically lit foreground forms, balancing anime and realism.
function addMountainLayer(z, baseY, peaks, material) {
  const shape = new Shape();
  shape.moveTo(-180, -70);
  shape.lineTo(-180, baseY);
  for (const [x, y] of peaks) shape.lineTo(x, y);
  shape.lineTo(180, baseY);
  shape.lineTo(180, -70);
  shape.closePath();
  const mesh = new Mesh(
    new ShapeGeometry(shape),
    new MeshBasicMaterial({ color: material, side: DoubleSide, fog: true, toneMapped: true }),
  );
  mesh.position.set(0, 0, z);
  engine.add(mesh);
  return mesh;
}
const mountainFar = addMountainLayer(-148, -18, [
  [-160, -5], [-130, 2], [-104, -4], [-76, 12], [-50, 0], [-22, 8],
  [8, -1], [36, 14], [63, 1], [91, 8], [122, -3], [150, 5],
], 0x685b76);
const mountainMid = addMountainLayer(-112, -15, [
  [-160, -3], [-133, 8], [-108, 1], [-78, 17], [-54, 4], [-29, 11],
  [0, 0], [27, 14], [51, 2], [81, 17], [108, 1], [137, 9], [160, 2],
], 0x493e58);
const mountainNear = addMountainLayer(-82, -12, [
  [-160, -2], [-132, 5], [-105, -1], [-77, 13], [-54, 1], [-31, 8],
  [-3, -2], [24, 10], [48, 1], [73, 12], [98, 0], [126, 7], [160, -1],
], 0x263344);
const mountainMaterials = [mountainFar.material, mountainMid.material, mountainNear.material];
engine.environmentLighting.setReflectionObjects([mountainFar, mountainMid, mountainNear]);

const waterlineRingMaterial = new MeshStandardMaterial({
  color: 0x24516b, emissive: 0x1e7195, emissiveIntensity: 0.72,
  metalness: 0.58, roughness: 0.28,
});
for (const radius of [7.3, 8.05]) {
  const waterline = new Mesh(new TorusGeometry(radius, 0.035, 8, 160), waterlineRingMaterial);
  waterline.rotation.x = Math.PI / 2;
  waterline.position.y = 0.46;
  engine.add(waterline);
}

const platformMaterial = new MeshStandardMaterial({ color: 0x151e31, roughness: 0.52, metalness: 0.34 });
const platform = new Mesh(new CylinderGeometry(8.6, 9.2, 0.52, 96), platformMaterial);
platform.position.y = 0.18;
engine.add(platform);

const warmMetal = new MeshPhysicalMaterial({
  color: 0xc68b51, metalness: 0.78, roughness: 0.24, clearcoat: 0.42, clearcoatRoughness: 0.18,
});
const coolMetal = new MeshPhysicalMaterial({
  color: 0x547caa, metalness: 0.82, roughness: 0.2, clearcoat: 0.65, clearcoatRoughness: 0.14,
});
const ceramic = new MeshPhysicalMaterial({
  color: 0xc8d1df, metalness: 0.08, roughness: 0.26, clearcoat: 0.8, clearcoatRoughness: 0.16,
});
const darkStone = new MeshStandardMaterial({ color: 0x222c3e, roughness: 0.72, metalness: 0.18 });

const centerpiece = new Mesh(new TorusKnotGeometry(2.5, 0.62, 240, 32, 2, 5), warmMetal);
centerpiece.position.set(0, 4.1, 0);
centerpiece.rotation.x = 0.42;
engine.add(centerpiece);

const orbPositions = [
  [-5.1, 2.0, -3.5], [-2.7, 2.5, -5.8], [2.8, 2.2, -5.5], [5.2, 2.6, -2.7],
  [5.0, 2.1, 3.4], [2.2, 2.6, 5.4], [-2.8, 2.2, 5.3], [-5.3, 2.7, 2.4],
];
orbPositions.forEach((position, index) => {
  const mesh = new Mesh(new SphereGeometry(index % 2 ? 0.95 : 0.72, 64, 48), index % 3 === 0 ? ceramic : coolMetal);
  mesh.position.set(...position);
  engine.add(mesh);
});

const ecsSample = new Mesh(new BoxGeometry(1.1, 1.1, 1.1), darkStone);
ecsSample.position.set(0, 1.0, -8.4);
engine.createRenderableEntity(ecsSample);

for (let i = 0; i < 12; i++) {
  const angle = (i / 12) * Math.PI * 2;
  const radius = 12.5;
  const height = 3.0 + (i % 3) * 1.15;
  const pillar = new Mesh(new CylinderGeometry(0.62, 0.88, height, 32, 1), darkStone);
  pillar.position.set(Math.cos(angle) * radius, height * 0.5, Math.sin(angle) * radius);
  engine.add(pillar);
  const cap = new Mesh(new CylinderGeometry(0.77, 0.77, 0.18, 32), warmMetal);
  cap.position.set(pillar.position.x, height + 0.08, pillar.position.z);
  engine.add(cap);
}

const emissiveMaterial = new MeshStandardMaterial({
  color: 0x17243b,
  emissive: 0x67a7ff,
  emissiveIntensity: 5.8,
  roughness: 0.34,
  metalness: 0.14,
});
for (let i = 0; i < 4; i++) {
  const ring = new Mesh(new TorusKnotGeometry(0.9, 0.12, 120, 12, 2, 3), emissiveMaterial);
  ring.position.set((i - 1.5) * 3.2, 0.85, -10.8);
  ring.scale.set(1.0, 0.55, 1.0);
  engine.add(ring);
}

const warmPoint = new PointLight(0xffa55e, 185, 34, 2);
warmPoint.position.set(-7, 8, 1);
engine.add(warmPoint);
const coolPoint = new PointLight(0x65a8ff, 155, 30, 2);
coolPoint.position.set(7, 5, -4);
engine.add(coolPoint);

const worldInspector = new WorldInspector(engine, controls, {
  warmPoint,
  coolPoint,
  mountainMaterials,
  waterMaterial,
});

// OrbitControls receives pointer input only from the canvas. Glass UI surfaces
// sit above it with normal pointer handling, so sliders never fight camera drag.
const keyState = new Set();
window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  keyState.add(event.code);
});
window.addEventListener('keyup', (event) => keyState.delete(event.code));
window.addEventListener('blur', () => keyState.clear());

engine.setFrameHook((dt, elapsed) => {
  controls.update();
  centerpiece.rotation.y += dt * 0.12;
  centerpiece.rotation.z = 0.42 + Math.sin(elapsed * 0.18) * 0.035;
  const move = new Vector3();
  if (keyState.has('KeyW')) move.z -= 1;
  if (keyState.has('KeyS')) move.z += 1;
  if (keyState.has('KeyA')) move.x -= 1;
  if (keyState.has('KeyD')) move.x += 1;
  if (keyState.has('KeyE')) move.y += 1;
  if (keyState.has('KeyQ')) move.y -= 1;
  if (move.lengthSq() > 0) {
    move.normalize().multiplyScalar(dt * (keyState.has('ShiftLeft') ? 24 : 10));
    engine.camera.position.add(move);
    controls.target.add(move);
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
}