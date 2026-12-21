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
const floor = new Mesh(
  new PlaneGeometry(160, 160),
  new MeshPhysicalMaterial({ color: 0x38566b, roughness: 0.22, metalness: 0.38, clearcoat: 0.95, clearcoatRoughness: 0.12, envMapIntensity: 1.3 }),
);
floor.rotation.x = -Math.PI / 2;

floor.position.y = -0.08;
engine.add(floor);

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

// Day / dusk / night alter the actual sun direction, sky spectrum, cloud layer,
// atmosphere, direct lighting, exposure and fog rather than swapping a backdrop.
const presetSettings = {
  day: {
    title: 'Daylight', description: '澄んだ青空と、柔らかな自然光。',
    sunIntensity: 3.0, ambient: 0.12, hemi: 0.55,
    exposure: 1.12, fog: 0.00026, fogColor: 0x789bb8, bloom: 0.22,
    warm: 72, cool: 92, mountains: [0x8095a6, 0x5c7186, 0x344b5d],
  },
  dusk: {
    title: 'Golden hour', description: '沈みゆく太陽と、薄明の空。',
    sunIntensity: 3.3, ambient: 0.075, hemi: 0.34,
    exposure: 1.18, fog: 0.00055, fogColor: 0x9a6274, bloom: 0.40,
    warm: 185, cool: 155, mountains: [0x70627c, 0x4e405f, 0x263449],
  },
  night: {
    title: 'Blue hour', description: '深い藍色の空と、静かな星の光。',
    sunIntensity: 0.42, ambient: 0.035, hemi: 0.13,
    exposure: 1.04, fog: 0.00029, fogColor: 0x263b61, bloom: 0.56,
    warm: 118, cool: 145, mountains: [0x29314e, 0x1e2944, 0x121d31],
  },
};

const inspector = document.querySelector('#inspector');
const sheetHandle = document.querySelector('#sheet-handle');
const toast = document.querySelector('#toast');
const presetName = document.querySelector('#preset-name');
const presetDescription = document.querySelector('#preset-description');
const giStatus = document.querySelector('#gi-status');
const uiToggle = document.querySelector('#toggle-ui');
let activePreset = 'dusk';
let toastTimer = 0;
let lastStatusUpdate = 0;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 1800);
}

function setPresetButtons(name) {
  document.querySelectorAll('[data-preset]').forEach((button) => {
    const selected = button.dataset.preset === name;
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}

function setRangeValue(id, value, formatted) {
  const input = document.getElementById(id);
  const output = document.getElementById(`${id}-value`);
  if (!input) return;
  input.value = String(value);
  const min = Number(input.min);
  const max = Number(input.max);
  const ratio = ((Number(value) - min) / (max - min)) * 100;
  input.style.setProperty('--range-progress', `${Math.max(0, Math.min(100, ratio))}%`);
  if (output) output.value = formatted;
}

function applyPreset(name, { capture = true, notify = false } = {}) {
  const settings = presetSettings[name];
  if (!settings) return;
  const skyPreset = engine.atmosphere.setPreset(name);
  activePreset = name;

  engine.graphics.csm.lights.forEach((light) => { light.intensity = settings.sunIntensity; });
  engine.ambient.intensity = settings.ambient;
  engine.hemi.intensity = settings.hemi;
  engine.graphics.renderer.toneMappingExposure = settings.exposure;
  engine.graphics.fogPass.density = settings.fog;
  engine.graphics.fogPass.pass.uniforms.uFogColor.value.setHex(settings.fogColor);
  engine.graphics.bloomPass.strength = settings.bloom;
  warmPoint.intensity = settings.warm;
  coolPoint.intensity = settings.cool;
  mountainMaterials.forEach((material, index) => material.color.setHex(settings.mountains[index]));

  if (engine.gi) engine.gi.grid.intensity = 1.0;
  presetName.textContent = settings.title;
  presetDescription.textContent = settings.description;

  setPresetButtons(name);
  setRangeValue('sun-height', skyPreset.sun[1], Number(skyPreset.sun[1]).toFixed(2));
  setRangeValue('cloud-amount', skyPreset.clouds, `${Math.round(skyPreset.clouds * 100)}%`);
  setRangeValue('fog-density', settings.fog, settings.fog.toFixed(5));
  setRangeValue('gi-intensity', 1, '100%');
  setRangeValue('exposure', settings.exposure, settings.exposure.toFixed(2));
  setRangeValue('bloom-strength', settings.bloom, settings.bloom.toFixed(2));

  if (capture) engine.refreshEnvironment();
  if (notify) showToast(`${settings.title} · Atmosphere updated`);
}

applyPreset('dusk', { capture: false });

// One filtered atmosphere capture supplies physically based reflections to PBR materials.
engine.refreshEnvironment();

const settingInputs = [...document.querySelectorAll('[data-setting]')];
for (const input of settingInputs) {
  input.addEventListener('input', () => {
    const value = Number(input.value);
    const id = input.id;
    const formatted = {
      sunHeight: value.toFixed(2),
      clouds: `${Math.round(value * 100)}%`,
      fog: value.toFixed(5),
      gi: `${Math.round(value * 100)}%`,
      exposure: value.toFixed(2),
      bloom: value.toFixed(2),
    }[input.dataset.setting];
    setRangeValue(id, value, formatted);

    activePreset = 'custom';
    setPresetButtons('custom');
    presetName.textContent = 'Custom atmosphere';
    presetDescription.textContent = '光と大気をリアルタイムに調整中。';

    switch (input.dataset.setting) {
      case 'sunHeight':
        engine.atmosphere.setSunHeight(value);
        break;
      case 'clouds':
        engine.atmosphere.setCloudCoverage(value);
        break;
      case 'fog':
        engine.graphics.fogPass.density = value;
        break;
      case 'gi':
        if (engine.gi) engine.gi.grid.intensity = value;
        break;
      case 'exposure':
        engine.graphics.renderer.toneMappingExposure = value;
        break;
      case 'bloom':
        engine.graphics.bloomPass.strength = value;
        break;
    }
  });

  // Costly environment filtering happens on release, never on every pointer move.
  if (input.dataset.setting === 'sunHeight' || input.dataset.setting === 'clouds') {
    input.addEventListener('change', () => {
      engine.refreshEnvironment();
      showToast('Atmosphere reflections refreshed');
    });
  }
}

document.querySelectorAll('[data-preset]').forEach((button) => {
  button.addEventListener('click', () => applyPreset(button.dataset.preset, { notify: true }));
});

document.querySelector('#camera-reset').addEventListener('click', () => {
  engine.camera.position.set(18, 13, 28);
  controls.target.set(0, 3, 0);
  controls.update();
  showToast('Camera view reset');
});

canvas.addEventListener('pointerdown', (event) => {
  if (!document.body.classList.contains('ui-hidden')) return;
  document.body.classList.remove('ui-hidden');
  uiToggle.setAttribute('aria-pressed', 'false');
  uiToggle.querySelector('span').textContent = 'UI非表示';
  event.preventDefault();
  event.stopImmediatePropagation();
}, { capture: true });

uiToggle.addEventListener('click', () => {
  const hidden = document.body.classList.toggle('ui-hidden');
  uiToggle.setAttribute('aria-pressed', String(hidden));
  uiToggle.querySelector('span').textContent = hidden ? 'UI表示' : 'UI非表示';
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Escape' && document.body.classList.contains('ui-hidden')) {
    document.body.classList.remove('ui-hidden');
    uiToggle.setAttribute('aria-pressed', 'false');
    uiToggle.querySelector('span').textContent = 'UI非表示';
  }
});

document.querySelector('#inspector-close').addEventListener('click', () => {
  inspector.classList.remove('is-open');
});

document.querySelector('#refresh-gi').addEventListener('click', () => {
  if (!engine.gi) return showToast('GI is disabled');
  engine.gi.requestRefresh();
  showToast('GI probe refresh queued');
});

const mobileSheet = window.matchMedia('(max-width: 900px)');
function toggleSheet(force) {
  if (!mobileSheet.matches) return;
  const open = typeof force === 'boolean' ? force : !inspector.classList.contains('is-open');
  inspector.classList.toggle('is-open', open);
  inspector.querySelector('.inspector-scroll').inert = !open;
  inspector.querySelector('.inspector-foot').inert = !open;
  sheetHandle.setAttribute('aria-expanded', String(open));
}
sheetHandle.addEventListener('keydown', (event) => {
  if (event.code !== 'Enter' && event.code !== 'Space') return;
  event.preventDefault();
  toggleSheet();
});
sheetHandle.addEventListener('pointerdown', (event) => {
  sheetHandle.dataset.startY = String(event.clientY);
  sheetHandle.dataset.pointerId = String(event.pointerId);
  sheetHandle.setPointerCapture(event.pointerId);
});
sheetHandle.addEventListener('pointerup', (event) => {
  const startY = Number(sheetHandle.dataset.startY || event.clientY);
  const delta = event.clientY - startY;
  if (Math.abs(delta) > 18) toggleSheet(delta < 0);
  else toggleSheet();
  sheetHandle.dataset.startY = '';
});
sheetHandle.addEventListener('pointercancel', () => { sheetHandle.dataset.startY = ''; });
mobileSheet.addEventListener('change', () => {
  inspector.classList.remove('is-open');
  inspector.querySelector('.inspector-scroll').inert = mobileSheet.matches;
  inspector.querySelector('.inspector-foot').inert = mobileSheet.matches;
  sheetHandle.setAttribute('aria-expanded', 'false');
});
if (mobileSheet.matches) {
  inspector.querySelector('.inspector-scroll').inert = true;
  inspector.querySelector('.inspector-foot').inert = true;
}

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

  if (elapsed - lastStatusUpdate > 0.45) {
    const status = engine.gi?.status ?? 'GI · DISABLED';
    giStatus.textContent = status.length > 34 ? status.slice(0, 31) + '…' : status;
    lastStatusUpdate = elapsed;
  }
});

window.addEventListener('beforeunload', () => {
  controls.dispose();
  engine.dispose();
}, { once: true });

engine.start();

if (import.meta.env.DEV) {
  window.entityEngine = engine;
  window.entityControls = controls;
}