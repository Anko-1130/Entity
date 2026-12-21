import {
  Color,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  Scene,
} from 'three';

/**
 * Static atmospheric image-based lighting.
 *
 * Captures only the procedural sky, galaxy and moon into a GGX-filtered PMREM.
 * This gives metallic / clearcoat surfaces a useful specular environment while
 * keeping the capture out of the per-frame render path. Call capture() after
 * major sky or sun changes; do not regenerate it every frame.
 */
export class EnvironmentLighting {
  constructor(renderer, mainScene, atmosphere, { size = 256, blur = 0.018 } = {}) {
    this.renderer = renderer;
    this.mainScene = mainScene;
    this.atmosphere = atmosphere;
    this.options = { size, blur };
    this.captureScene = new Scene();
    this.captureScene.background = new Color(0x02040a);

    this.sky = atmosphere.sky.clone();
    this.galaxy = atmosphere.galaxy.clone();
    this.clouds = atmosphere.clouds.clone();
    this.moon = new Mesh(
      atmosphere.moon.geometry,
      new MeshBasicMaterial({ color: 0x8292ad, toneMapped: false }),
    );
    this.sky.frustumCulled = false;
    this.galaxy.frustumCulled = false;
    this.clouds.frustumCulled = false;
    this.captureScene.add(this.sky, this.clouds, this.galaxy, this.moon);

    this.pmrem = new PMREMGenerator(renderer);
    this.pmrem.compileCubemapShader();
    this.target = null;
    this.disposed = false;
  }

  capture() {
    if (this.disposed) throw new Error('EnvironmentLighting has been disposed.');

    // Sync the moon's orbital position. Sky and galaxy share animated uniforms
    // with the visible atmosphere, but the expensive filtered map is explicit.
    this.clouds.material.uniforms.uSunDirection.value.copy(this.atmosphere.sunDirection);
    this.clouds.material.uniforms.uTime.value = this.atmosphere.time;
    this.moon.position.copy(this.atmosphere.moon.position);
    this.moon.quaternion.copy(this.atmosphere.moon.quaternion);
    this.moon.scale.copy(this.atmosphere.moon.scale);
    this.moon.visible = this.atmosphere.moon.visible;
    this.moon.material.color.setScalar(0.2 + this.atmosphere.moon.material.emissiveIntensity * 0.72);

    const renderer = this.renderer;
    const oldToneMapping = renderer.toneMapping;
    const oldExposure = renderer.toneMappingExposure;
    let nextTarget;
    try {
      // Keep radiance linear and unclipped during environment capture.
      renderer.toneMapping = 0; // NoToneMapping
      renderer.toneMappingExposure = 1;
      nextTarget = this.pmrem.fromScene(
        this.captureScene,
        this.options.blur,
        0.1,
        this.atmosphere.radius * 1.35,
        { size: this.options.size },
      );
    } finally {
      renderer.toneMapping = oldToneMapping;
      renderer.toneMappingExposure = oldExposure;
    }

    const previous = this.target;
    this.target = nextTarget;
    this.mainScene.environment = nextTarget.texture;
    previous?.dispose();
    return nextTarget.texture;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.mainScene.environment === this.target?.texture) this.mainScene.environment = null;
    this.target?.dispose();
    this.pmrem.dispose();
    this.moon.material.dispose();
    this.captureScene.clear();
  }
}