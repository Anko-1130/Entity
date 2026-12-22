import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';

/**
 * GPU-resident dynamic irradiance volume built on Three.js r187's WebGL2
 * LightProbeGrid implementation. Each probe captures a cubemap and projects it
 * to L2 SH on the GPU. Bounces use a snapshot of the previous pass. Probe work is
 * distributed over frames to avoid a single large bake hitch.
 *
 * Note: the r187 grid does not expose directional depth moments / probe relocation
 * or temporal hysteresis. GTAO is used separately for screen-space near-field
 * visibility. Do not mistake that for a full ray-traced DDGI visibility system.
 */
export class DynamicIrradianceGrid {
  constructor(renderer, scene, {
    center = [0, 4, 0],
    size = [24, 10, 24],
    resolution = [4, 2, 4],
    cubemapSize = 32,
    near = 0.1,
    far = 60,
    bounces = 1,
    probeInterval = 0.045,
    maxFrameTime = 1 / 28,
  } = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.config = { cubemapSize, near, far, bounces, probeInterval, maxFrameTime };
    this.grid = new LightProbeGridWebGL(
      size[0], size[1], size[2], resolution[0], resolution[1], resolution[2],
    );
    this.grid.position.set(...center);
    this.grid.priority = 10;
    this.grid.name = 'Entity.DynamicIrradianceGrid';
    // The 3D atlas is allocated by the first bake call. Keep this light out of
    // the scene's lighting state until that first call has initialized it.
    this.grid.visible = false;
    this.hasInitialized = false;
    this.scene.add(this.grid);

    this.probeCount = resolution[0] * resolution[1] * resolution[2];
    this.probeIndex = 0;
    this.pass = 0;
    this.elapsed = 0;
    this.completedCycles = 0;
    this.isBaking = true;
    this.enabled = true;
    this.lastError = null;
  }

  update(dt) {
    if (!this.enabled || !this.isBaking) return;
    this.elapsed += dt;
    if (this.elapsed < this.config.probeInterval) return;
    this.elapsed = 0;

    // Skip expensive cubemap work during a CPU-side frame spike. It resumes
    // automatically; the live irradiance atlas remains usable in the meantime.
    if (dt > this.config.maxFrameTime) return;

    const editorHelpers = ["Entity.Editor.Grid", "Entity.Editor.TransformGizmo"]
      .map((name) => this.scene.getObjectByName(name))
      .filter(Boolean)
      .map((object) => ({ object, visible: object.visible }));

    try {
      // Editor-only aids must never be baked into the game's irradiance field.
      for (const helper of editorHelpers) helper.object.visible = false;
      this.grid.bake(this.renderer, this.scene, {
        cubemapSize: this.config.cubemapSize,
        near: this.config.near,
        far: this.config.far,
        start: this.probeIndex,
        count: 1,
        pass: this.pass,
      });
      this.lastError = null;
      if (!this.hasInitialized) {
        this.grid.visible = true;
        this.hasInitialized = true;
      }
      this.probeIndex++;
      if (this.probeIndex >= this.probeCount) {
        this.probeIndex = 0;
        this.pass++;
        if (this.pass > this.config.bounces) {
          this.pass = 0;
          this.completedCycles++;
        }
      }
    } catch (error) {
      this.lastError = error;
      this.isBaking = false;
      console.error('[Entity] DDGI probe update failed:', error);
    } finally {
      for (const helper of editorHelpers) helper.object.visible = helper.visible;
    }
  }

  requestRefresh() {
    this.probeIndex = 0;
    this.pass = 0;
    this.elapsed = this.config.probeInterval;
    this.isBaking = true;
    this.lastError = null;
  }

  get progress() {
    return (this.pass * this.probeCount + this.probeIndex) /
      (this.probeCount * (this.config.bounces + 1));
  }

  get status() {
    if (this.lastError) return `GI ERROR · ${this.lastError.message}`;
    return `DDGI · PASS ${this.pass}/${this.config.bounces} · PROBE ${this.probeIndex + 1}/${this.probeCount} · ${this.completedCycles} CYCLES`;
  }

  dispose() {
    this.scene.remove(this.grid);
    this.grid.dispose();
  }
}