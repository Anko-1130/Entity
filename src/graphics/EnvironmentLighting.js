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
 * Captures the procedural sky layers plus selected horizon meshes into a GGX-filtered PMREM.
 * This gives metallic / clearcoat surfaces a useful specular environment while
 * keeping the capture out of the per-frame render path. Call capture() after
 * major sky or sun changes; do not regenerate it every frame.
 */
export class EnvironmentLighting {
  constructor(renderer, mainScene, atmosphere, { size = 384, blur = 0.018 } = {}) {
    this.renderer = renderer;
    this.mainScene = mainScene;
    this.atmosphere = atmosphere;
    this.options = { size, blur };
    this.captureScene = new Scene();
    this.captureScene.background = new Color(0x02040a);

    this.sky = atmosphere.sky.clone();
    this.skyGrade = atmosphere.skyGrade.clone();
    this.sunGlow = atmosphere.sunGlow.clone();
    this.galaxy = atmosphere.galaxy.clone();
    this.clouds = atmosphere.clouds.clone();
    this.cloudHigh = atmosphere.cloudHigh.clone();
    this.clouds.visible = true;
    this.cloudHigh.visible = true;
    this.moon = new Mesh(
      atmosphere.moon.geometry,
      new MeshBasicMaterial({ color: 0x8292ad, toneMapped: false }),
    );
    this.sky.frustumCulled = false;
    this.skyGrade.frustumCulled = false;
    this.sunGlow.frustumCulled = false;
    this.galaxy.frustumCulled = false;
    this.clouds.frustumCulled = false;
    this.cloudHigh.frustumCulled = false;
    this.captureScene.add(this.sky, this.skyGrade, this.galaxy, this.sunGlow, this.clouds, this.cloudHigh, this.moon);
    this.reflectionObjects = [];

    this.pmrem = new PMREMGenerator(renderer);
    this.pmrem.compileCubemapShader();
    this.target = null;
    this.disposed = false;
  }

  /**
   * Add horizon silhouettes to the reflection capture without including the
   * reflective water plane itself (which would create recursive feedback).
   * Meshes share their live materials so preset color changes stay in sync.
   */
  setReflectionObjects(objects = []) {
    for (const object of this.reflectionObjects) this.captureScene.remove(object);
    this.reflectionObjects.length = 0;
    for (const source of objects) {
      if (!source?.isMesh || !source.geometry || !source.material) continue;
      const reflected = source.clone();
      reflected.castShadow = false;
      reflected.receiveShadow = false;
      reflected.frustumCulled = false;
      this.captureScene.add(reflected);
      this.reflectionObjects.push(reflected);
    }
  }

  capture() {
    if (this.disposed) throw new Error('EnvironmentLighting has been disposed.');

    // Sync the moon's orbital position. Sky and galaxy share animated uniforms
    // with the visible atmosphere, but the expensive filtered map is explicit.
    for (const layer of [this.clouds, this.cloudHigh]) {
      layer.material.uniforms.uSunDirection.value.copy(this.atmosphere.sunDirection);
      layer.material.uniforms.uTime.value = this.atmosphere.time;
    }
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
    this.reflectionObjects.length = 0;
  }
}