import {
  ACESFilmicToneMapping,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  PCFSoftShadowMap,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { VolumetricFogPass } from './VolumetricFogPass.js';

/** One HDR pipeline: linear scene -> GTAO -> aerial perspective -> bloom -> ACES/sRGB. */
export class GraphicsPipeline {
  constructor(canvas, scene, camera, { shadowSize = 2048, exposure = 1.0 } = {}) {
    const context = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!context) throw new Error('WebGL2 is required. This engine intentionally has no WebGL1/WebGPU fallback.');
    if (!context.getExtension('EXT_color_buffer_float')) {
      throw new Error('EXT_color_buffer_float is required for the HDR linear render pipeline on this device.');
    }
    const debugInfo = context.getExtension('WEBGL_debug_renderer_info');
    const gpuRenderer = debugInfo
      ? String(context.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL))
      : String(context.getParameter(context.RENDERER));
    this.isSoftwareRenderer = /swiftshader|llvmpipe|software renderer/i.test(gpuRenderer);
    this.maxTextureSize = context.getParameter(context.MAX_TEXTURE_SIZE);

    this.scene = scene;
    this.camera = camera;
    this.canvas = canvas;
    const viewportWidth = Math.max(1, canvas.clientWidth || window.innerWidth);
    const viewportHeight = Math.max(1, canvas.clientHeight || window.innerHeight);
    this.isCompactViewport = window.innerWidth <= 900 || viewportWidth <= 720 || this.isSoftwareRenderer || this.maxTextureSize < 4096;
    this.pixelRatioCap = this.isCompactViewport ? 1.0 : 1.65;
    this.renderer = new WebGLRenderer({ canvas, context, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.pixelRatioCap));
    this.renderer.setSize(viewportWidth, viewportHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = exposure;
    this.renderer.info.autoReset = false;

    const initialSunDirection = new Vector3(0.35, 0.72, -0.6).normalize();
    this.csm = new CSM({
      camera,
      parent: scene,
      cascades: this.isCompactViewport ? 2 : 4,
      maxFar: this.isCompactViewport ? 170 : 260,
      mode: 'practical',
      shadowMapSize: this.isCompactViewport ? Math.min(shadowSize, 1024) : shadowSize,
      shadowBias: 0.000015,
      lightDirection: initialSunDirection.clone().negate(),
      lightIntensity: 2.35,
      lightNear: 1,
      lightFar: this.isCompactViewport ? 650 : 900,
      lightMargin: 160,
    });
    this.csm.fade = true;
    this._trackedMaterials = new WeakSet();

    const size = new Vector2(viewportWidth, viewportHeight);
    const hdrTarget = new WebGLRenderTarget(size.x, size.y, {
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
    hdrTarget.texture.name = 'Entity.LinearHDR';
    hdrTarget.texture.colorSpace = LinearSRGBColorSpace;
    this.composer = new EffectComposer(this.renderer, hdrTarget);
    this.renderPass = new RenderPass(scene, camera);
    this.gtaoPass = new GTAOPass(scene, camera, size.x, size.y);
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.blendIntensity = 1.0;
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.42,
      distanceExponent: 1.18,
      thickness: 0.12,
      scale: 1.15,
      samples: this.isCompactViewport ? 8 : 16,
      screenSpaceRadius: true,
    });
    this.gtaoPass.updatePdMaterial({ lumaPhi: 8, depthPhi: 2.5, normalPhi: 3, radius: 8 });
    this.fogPass = new VolumetricFogPass(this.gtaoPass, camera);
    this.bloomPass = new UnrealBloomPass(size, 0.12, 0.48, 1.42);
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.gtaoPass);
    this.composer.addPass(this.fogPass.pass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    this._resize = this.resize.bind(this);
    window.addEventListener('resize', this._resize, { passive: true });
    this._resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => this.resize())
      : null;
    this._resizeObserver?.observe(canvas.parentElement ?? canvas);
    this._setupExistingMaterials();
  }

  trackObject(object) {
    object.traverse((node) => {
      if (!node.isMesh || !node.material) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (material.isMeshStandardMaterial || material.isMeshPhysicalMaterial) {
          if (!this._trackedMaterials.has(material)) {
            this.csm.setupMaterial(material);
            this._trackedMaterials.add(material);
          }
        }
      }
      node.castShadow = true;
      node.receiveShadow = true;
    });
  }

  _setupExistingMaterials() { this.trackObject(this.scene); }

  render(dt, sunDirection, atmosphere) {
    this.camera.updateMatrixWorld();
    this.csm.lightDirection.set(-sunDirection.x, -sunDirection.y, -sunDirection.z).normalize();
    this.csm.update();
    this.fogPass.update(dt, this.camera, sunDirection, atmosphere);
    this.composer.render(dt);
  }

  resize() {
    const width = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const height = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.isCompactViewport = window.innerWidth <= 900 || width <= 720 || this.isSoftwareRenderer || this.maxTextureSize < 4096;
    this.pixelRatioCap = this.isCompactViewport ? 1.0 : 1.65;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.pixelRatioCap));
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
    this.csm.updateFrustums();
  }

  get metrics() {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    };
  }

  dispose() {
    window.removeEventListener('resize', this._resize);
    this._resizeObserver?.disconnect();
    this.csm.remove();
    this.csm.dispose();
    this.gtaoPass.dispose();
    this.fogPass.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}