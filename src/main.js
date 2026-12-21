import '../style.css';
import {
  BoxGeometry,
  CylinderGeometry,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  SphereGeometry,
  TorusKnotGeometry,
  Vector3,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Engine } from './Engine.js';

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
controls.minDistance = 5;
controls.maxDistance = 90;
controls.maxPolarAngle = Math.PI * 0.49;

const floor = new Mesh(
  new PlaneGeometry(160, 160),
  new MeshStandardMaterial({ color: 0x343b4b, roughness: 0.88, metalness: 0.08 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.08;
engine.add(floor);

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

// Sculptural centerpiece makes specular and indirect-light changes easy to inspect.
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

// An ECS-managed sample object demonstrates that scene identity is not the mesh itself.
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

const keyState = new Set();
window.addEventListener('keydown', (event) => keyState.add(event.code));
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
  const sunAngle = 0.72 + Math.sin(elapsed * 0.012) * 0.22;
  const sunDirection = new Vector3(Math.cos(elapsed * 0.012) * 0.35, sunAngle, -0.6).normalize();
  engine.atmosphere.setSunDirection(sunDirection);
});

window.addEventListener('beforeunload', () => {
  controls.dispose();
  engine.dispose();
}, { once: true });

// Build the atmosphere's GGX-prefiltered reflection map once at load time.\n// Call engine.refreshEnvironment() after major sun / sky changes.\nengine.refreshEnvironment();\n\nengine.start();

if (import.meta.env.DEV) {
  window.entityEngine = engine;
  window.entityControls = controls;
}