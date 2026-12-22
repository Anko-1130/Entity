import '../style.css';
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Raycaster,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { Engine } from './Engine.js';
import { EditorUI } from './ui/EditorUI.ts';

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
  const title = document.createElement('h1');
  title.textContent = 'ENTITYを起動できませんでした';
  const detail = document.createElement('pre');
  detail.className = 'fatal-error-detail';
  detail.textContent = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  card.append(title, detail);
  panel.append(card);
  document.body.append(panel);
  throw error;
}

// The viewport is an editor, never a pre-built demo scene.
const controls = new OrbitControls(engine.camera, canvas);
controls.target.set(0, 1.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.enablePan = true;
controls.screenSpacePanning = true;
controls.rotateSpeed = 0.48;
controls.panSpeed = 0.78;
controls.zoomSpeed = 0.82;
controls.minDistance = 1.5;
controls.maxDistance = 900;
controls.maxPolarAngle = Math.PI * 0.495;

const grid = new Group();
grid.name = 'Entity.Editor.Grid';

const gridMaterial = new ShaderMaterial({
  name: 'Entity.Editor.ConstructionGrid',
  uniforms: {},
  vertexShader: /* glsl */`
    varying vec3 vWorldPosition;
    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldPosition = worldPosition.xyz;
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `,
  fragmentShader: /* glsl */`
    precision highp float;
    varying vec3 vWorldPosition;

    float gridLine(vec2 coordinate) {
      vec2 derivative = max(fwidth(coordinate), vec2(0.0001));
      vec2 distanceToLine = abs(fract(coordinate - 0.5) - 0.5) / derivative;
      return 1.0 - min(min(distanceToLine.x, distanceToLine.y), 1.0);
    }

    void main() {
      vec2 worldXZ = vWorldPosition.xz;
      float minor = gridLine(worldXZ);
      float major = gridLine(worldXZ / 10.0);

      float distanceToCamera = length(cameraPosition.xz - worldXZ);
      float distanceFade = 1.0 - smoothstep(38.0, 260.0, distanceToCamera);
      float minorAlpha = minor * 0.17;
      float majorAlpha = major * 0.46;
      float alpha = max(minorAlpha, majorAlpha) * distanceFade;

      vec3 minorColor = vec3(0.20, 0.34, 0.47);
      vec3 majorColor = vec3(0.30, 0.70, 0.83);
      vec3 color = mix(minorColor, majorColor, clamp(majorAlpha * 2.2, 0.0, 1.0));
      gl_FragColor = vec4(color, alpha);
    }
  `,
  transparent: true,
  depthWrite: false,
  depthTest: true,
  toneMapped: false,
});

const gridSurface = new Mesh(new PlaneGeometry(600, 600, 1, 1), gridMaterial);
gridSurface.name = 'Construction Grid · 1m / 10m';
gridSurface.rotation.x = -Math.PI / 2;
gridSurface.position.y = -0.012;
gridSurface.frustumCulled = false;
gridSurface.castShadow = false;
gridSurface.receiveShadow = false;
gridSurface.layers.set(31);
grid.add(gridSurface);
grid.layers.set(31);
engine.camera.layers.enable(31);
engine.scene.add(grid);

const transform = new TransformControls(engine.camera, canvas);
transform.setMode('translate');
transform.setSize(window.innerWidth <= 900 ? 0.72 : 0.9);
const transformHelper = transform.getHelper();
transformHelper.name = 'Entity.Editor.TransformGizmo';
transformHelper.traverse((node) => node.layers.set(31));
engine.scene.add(transformHelper);
transform.addEventListener('dragging-changed', (event) => {
  controls.enabled = !event.value;
});

const objects = [];
const objectSerial = { box: 0, sphere: 0, plane: 0 };

function createPrimitive(kind) {
  let geometry;
  let name;
  let y = 0.5;

  if (kind === 'box') {
    geometry = new BoxGeometry(1, 1, 1);
    name = 'Cube';
    objectSerial.box += 1;
    name = `${name} ${String(objectSerial.box).padStart(2, '0')}`;
  } else if (kind === 'sphere') {
    geometry = new SphereGeometry(0.5, 48, 32);
    name = 'Sphere';
    objectSerial.sphere += 1;
    name = `${name} ${String(objectSerial.sphere).padStart(2, '0')}`;
  } else {
    geometry = new PlaneGeometry(4, 4, 1, 1);
    geometry.rotateX(-Math.PI / 2);
    name = 'Plane';
    objectSerial.plane += 1;
    name = `${name} ${String(objectSerial.plane).padStart(2, '0')}`;
    y = 0;
  }

  const mesh = new Mesh(geometry, new MeshStandardMaterial({
    color: 0x7896ae,
    roughness: 0.55,
    metalness: 0.04,
  }));
  mesh.name = name;
  mesh.position.set(0, y, 0);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  engine.add(mesh);
  return mesh;
}

const ui = new EditorUI(engine, controls, {
  grid,
  objects,
  transform,
  create: createPrimitive,
});

const raycaster = new Raycaster();
const pointer = new Vector2();
let pointerStart = null;
canvas.addEventListener('pointerdown', (event) => {
  pointerStart = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener('pointerup', (event) => {
  if (!pointerStart || transform.dragging) { pointerStart = null; return; }
  const distance = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  pointerStart = null;
  if (distance > 5 || transform.axis) return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
  raycaster.setFromCamera(pointer, engine.camera);
  const hit = raycaster.intersectObjects(objects, false)[0];
  ui.selectObject(hit?.object ?? null);
});
canvas.addEventListener('pointercancel', () => { pointerStart = null; });

// OrbitControls and TransformControls own camera and gizmo gestures; editor
// selection only reacts to a short, unclaimed click on the canvas.
const keyState = new Set();
window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement
    || event.target instanceof HTMLTextAreaElement
    || event.target instanceof HTMLSelectElement) return;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight'].includes(event.code)) {
    keyState.add(event.code);
  }
});
window.addEventListener('keyup', (event) => keyState.delete(event.code));
window.addEventListener('blur', () => keyState.clear());

engine.setFrameHook((dt, elapsed) => {
  controls.update();
  if (keyState.size > 0) {
    const speed = keyState.has('ShiftLeft') || keyState.has('ShiftRight') ? 42 : 14;
    const forward = engine.camera.getWorldDirection(new Vector3());
    const right = forward.clone().cross(engine.camera.up).normalize();
    const movement = forward.multiplyScalar(
      Number(keyState.has('KeyW')) - Number(keyState.has('KeyS')),
    );
    movement.add(right.multiplyScalar(
      Number(keyState.has('KeyD')) - Number(keyState.has('KeyA')),
    ));
    movement.y += Number(keyState.has('KeyE')) - Number(keyState.has('KeyQ'));
    if (movement.lengthSq() > 0) {
      movement.normalize().multiplyScalar(dt * speed);
      engine.camera.position.add(movement);
      controls.target.add(movement);
    }
  }
  ui.update(elapsed);
});

window.addEventListener('beforeunload', () => {
  ui.dispose();
  transform.dispose();
  controls.dispose();
  engine.scene.remove(transformHelper);
  engine.dispose();
}, { once: true });

engine.start();

if (import.meta.env.DEV) {
  window.entityEngine = engine;
  window.entityControls = controls;
  window.entityEditor = { grid, objects, transform, ui };
}
