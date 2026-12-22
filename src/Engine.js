import {
  AmbientLight,
  Color,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
} from 'three';
import { World, Renderable, TransformSyncSystem } from './core/World.js';
import { GraphicsPipeline } from './graphics/Renderer.js';
import { DynamicIrradianceGrid } from './graphics/DDGI.js';
import { Atmosphere } from './graphics/Atmosphere.js';
import { EnvironmentLighting } from './graphics/EnvironmentLighting.js';

export class Engine {
  constructor(canvas, { enableGI = true } = {}) {
    this.canvas = canvas;
    const viewportWidth = Math.max(1, canvas.clientWidth || window.innerWidth);
    const viewportHeight = Math.max(1, canvas.clientHeight || window.innerHeight);
    this.scene = new Scene();
    this.scene.background = new Color(0x030611);
    this.camera = new PerspectiveCamera(58, viewportWidth / viewportHeight, 0.1, 2200);
    this.camera.position.set(18, 24, 22);
    this.camera.lookAt(0, 0, 0);
    this.world = new World();
    this.world.addSystem(new TransformSyncSystem(), 0);

    this.atmosphere = new Atmosphere(this.scene);
    this.atmosphere.setPreset('dusk');
    this.ambient = new AmbientLight(0x7185b2, 0.08);
    this.hemi = new HemisphereLight(0x9dbbe8, 0x24212a, 0.38);
    this.scene.add(this.ambient, this.hemi);

    this.graphics = new GraphicsPipeline(canvas, this.scene, this.camera);
    this.environmentLighting = new EnvironmentLighting(
      this.graphics.renderer, this.scene, this.atmosphere,
    );
    const compactViewport = window.innerWidth <= 900 || viewportWidth <= 720;
    this.gi = enableGI
      ? new DynamicIrradianceGrid(this.graphics.renderer, this.scene, compactViewport ? {
        center: [0, 3, 0],
        size: [32, 12, 32],
        resolution: [3, 1, 3],
        cubemapSize: 16,
        bounces: 0,
        probeInterval: 0.12,
        maxFrameTime: 1 / 24,
      } : {})
      : null;
    this.running = false;
    this.lastFrame = 0;
    this.elapsed = 0;
    this.fps = 0;
    this.frameMs = 0;
    this.frameHook = null;
    this.hud = { metrics: document.querySelector('#hud-metrics') };
    this.lastHudUpdate = 0;
    this._onVisibility = () => { this.lastFrame = 0; };
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  add(object) {
    this.scene.add(object);
    this.graphics.trackObject(object);
    return object;
  }

  createRenderableEntity(object3D, transform = null) {
    const entity = this.world.createEntity();
    this.world.add(entity, new Renderable(object3D));
    if (transform) this.world.add(entity, transform);
    this.add(object3D);
    return entity;
  }

  destroyEntity(entity) {
    const renderable = this.world.get(entity, Renderable);
    if (renderable?.object3D?.parent === this.scene) this.scene.remove(renderable.object3D);
    return this.world.destroyEntity(entity);
  }

  /** Rebuild the static GGX IBL after a major environment / sun change. */
  refreshEnvironment() {
    return this.environmentLighting.capture();
  }

  setFrameHook(callback) { this.frameHook = callback; }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastFrame = 0;
    this._raf = requestAnimationFrame((now) => this.#frame(now));
  }

  stop() {
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
  }

  #frame(now) {
    if (!this.running) return;
    const rawDt = this.lastFrame === 0 ? 1 / 60 : (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    this.frameMs = rawDt * 1000;
    this.elapsed += dt;
    this.fps = this.fps === 0
      ? 1 / Math.max(dt, 0.001)
      : this.fps * 0.92 + (1 / Math.max(dt, 0.001)) * 0.08;

    this.frameHook?.(dt, this.elapsed);
    this.world.update(dt);
    this.atmosphere.update(dt);
    this.graphics.render(dt, this.atmosphere.sunDirection, this.atmosphere);
    this.gi?.update(dt);
    if (now - this.lastHudUpdate >= 160) {
      this.#updateHud();
      this.lastHudUpdate = now;
    }
    this.graphics.renderer.info.reset();
    this._raf = requestAnimationFrame((time) => this.#frame(time));
  }

  #updateHud() {
    if (this.hud.metrics) {
      this.hud.metrics.textContent = `${this.fps.toFixed(0)} FPS · ${this.frameMs.toFixed(1)} MS`;
    }
  }

  dispose() {
    this.stop();
    document.removeEventListener('visibilitychange', this._onVisibility);
    this.gi?.dispose();
    this.environmentLighting.dispose();
    this.atmosphere.dispose();
    this.graphics.dispose();
    this.world.clear();
  }
}