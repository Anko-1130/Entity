import {
  AdditiveBlending,
  BackSide,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

const STAR_VERTEX = /* glsl */`
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position.z = gl_Position.w;
  }
`;

const STAR_FRAGMENT = /* glsl */`
  precision highp float;
  varying vec3 vDirection;
  uniform float uTime;
  uniform float uVisibility;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float valueNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i + vec3(0,0,0));
    float n100 = hash31(i + vec3(1,0,0));
    float n010 = hash31(i + vec3(0,1,0));
    float n110 = hash31(i + vec3(1,1,0));
    float n001 = hash31(i + vec3(0,0,1));
    float n101 = hash31(i + vec3(1,0,1));
    float n011 = hash31(i + vec3(0,1,1));
    float n111 = hash31(i + vec3(1,1,1));
    float x00 = mix(n000,n100,f.x), x10 = mix(n010,n110,f.x);
    float x01 = mix(n001,n101,f.x), x11 = mix(n011,n111,f.x);
    return mix(mix(x00,x10,f.y),mix(x01,x11,f.y),f.z);
  }

  float fbm(vec3 p) {
    float value = 0.0, amplitude = 0.55;
    for (int i = 0; i < 4; i++) {
      value += amplitude * valueNoise(p);
      p = p * 2.03 + 17.17;
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 d = normalize(vDirection);
    float band = exp(-pow((d.y + 0.12 * sin(d.x * 5.0)) * 8.5, 2.0));
    float dust = fbm(d * 12.0 + vec3(0.0, 1.7, 0.0));
    float nebula = smoothstep(0.43, 0.79, fbm(d * 5.5 + vec3(0.0, 2.0, 1.0)));
    vec3 nebulaColor = mix(vec3(0.025,0.045,0.16), vec3(0.20,0.055,0.24), dust);
    nebulaColor = mix(nebulaColor, vec3(0.035,0.22,0.31), smoothstep(0.62,0.88,dust));
    float cloud = band * nebula * (0.25 + 0.75 * dust);

    // Sparse stars use a deterministic spherical lattice, avoiding extra draw calls.
    vec3 cell = d * 620.0;
    vec3 id = floor(cell);
    vec3 local = fract(cell) - 0.5;
    float starHash = hash31(id);
    vec3 jitter = vec3(hash31(id + 1.0), hash31(id + 2.0), hash31(id + 3.0)) - 0.5;
    float starShape = 1.0 - smoothstep(0.012, 0.05, length(local - jitter * 0.5));
    float star = step(0.993, starHash) * starShape;
    float brightHash = hash31(id + 91.7);
    float bright = step(0.9994, brightHash) * starShape * 2.7;
    float twinkle = 0.88 + 0.12 * sin(uTime * (1.1 + brightHash * 3.0) + starHash * 40.0);
    vec3 starColor = mix(vec3(0.62,0.74,1.0), vec3(1.0,0.77,0.53), brightHash);
    vec3 color = nebulaColor * cloud * 0.75 + starColor * (star + bright) * twinkle;
    float alpha = clamp(cloud * 0.58 + star + bright, 0.0, 1.0) * uVisibility;
    gl_FragColor = vec4(color, alpha);
  }
`;

/** Preetham sky scattering, the r187 procedural cloud layer, and a galactic shell. */
export class Atmosphere {
  constructor(scene, { radius = 1800, turbidity = 2.2, rayleigh = 1.8 } = {}) {
    this.scene = scene;
    this.radius = radius;
    this.time = 0;
    this.sunDirection = new Vector3(0.35, 0.72, -0.6).normalize();
    this.sky = new Sky();
    this.sky.name = 'Entity.Atmosphere.Sky';
    this.sky.scale.setScalar(radius);
    this.sky.material.uniforms.turbidity.value = turbidity;
    this.sky.material.uniforms.rayleigh.value = rayleigh;
    this.sky.material.uniforms.mieCoefficient.value = 0.006;
    this.sky.material.uniforms.mieDirectionalG.value = 0.82;
    this.sky.material.uniforms.cloudCoverage.value = 0.42;
    this.sky.material.uniforms.cloudDensity.value = 0.48;
    this.sky.material.uniforms.cloudScale.value = 0.00028;
    this.sky.material.uniforms.cloudSpeed.value = 0.000012;
    this.sky.material.uniforms.cloudElevation.value = 0.62;
    this.scene.add(this.sky);

    this.galaxy = new Mesh(
      new SphereGeometry(radius * 0.985, 32, 24),
      new ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uVisibility: { value: 1 } },
        vertexShader: STAR_VERTEX,
        fragmentShader: STAR_FRAGMENT,
        side: BackSide,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: AdditiveBlending,
        toneMapped: false,
      }),
    );
    this.galaxy.name = 'Entity.Atmosphere.Galaxy';
    this.galaxy.frustumCulled = false;
    this.galaxy.renderOrder = 2;
    this.scene.add(this.galaxy);

    this.moon = new Mesh(
      new SphereGeometry(6, 48, 32),
      new MeshStandardMaterial({
        color: 0xcbd3e2,
        roughness: 0.96,
        metalness: 0,
        emissive: 0x172033,
        emissiveIntensity: 0.16,
      }),
    );
    this.moon.name = 'Entity.Atmosphere.Moon';
    this.scene.add(this.moon);
    this.setSunDirection(this.sunDirection);
  }

  update(dt) {
    this.time += Math.min(dt, 0.05);
    this.sky.material.uniforms.time.value = this.time;
    this.galaxy.material.uniforms.uTime.value = this.time;
  }

  /**
   * Named light environments are static presets; camera and world rendering
   * remain continuous while sun/sky radiometry changes in-place.
   */
  setPreset(name) {
    const presets = {
      day: {
        sun: [0.36, 0.78, -0.51],
        turbidity: 2.0, rayleigh: 1.8, mie: 0.0048,
        clouds: 0.34, cloudDensity: 0.42, moonEmissive: 0.08,
        moonVisible: false,
      },
      dusk: {
        sun: [0.65, 0.15, -0.74],
        turbidity: 5.4, rayleigh: 2.35, mie: 0.009,
        clouds: 0.47, cloudDensity: 0.58, moonEmissive: 0.18,
        moonVisible: false,
      },
      night: {
        sun: [0.45, -0.28, -0.85],
        turbidity: 2.6, rayleigh: 1.05, mie: 0.0018,
        clouds: 0.28, cloudDensity: 0.34, moonEmissive: 0.68,
        moonVisible: true,
      },
    };
    const preset = presets[name];
    if (!preset) throw new RangeError(`Unknown atmosphere preset: ${name}`);

    this.currentPreset = name;
    this.sky.material.uniforms.turbidity.value = preset.turbidity;
    this.sky.material.uniforms.rayleigh.value = preset.rayleigh;
    this.sky.material.uniforms.mieCoefficient.value = preset.mie;
    this.sky.material.uniforms.cloudCoverage.value = preset.clouds;
    this.sky.material.uniforms.cloudDensity.value = preset.cloudDensity;
    this.moon.material.emissiveIntensity = preset.moonEmissive;
    this.moon.visible = preset.moonVisible;
    this.setSunDirection(new Vector3(...preset.sun));
    return preset;
  }

  setSunHeight(height) {
    const y = Math.max(-0.999, Math.min(0.999, height));
    const horizontal = Math.hypot(this.sunDirection.x, this.sunDirection.z) || 1;
    const scale = Math.sqrt(1 - y * y) / horizontal;
    this.setSunDirection(new Vector3(
      this.sunDirection.x * scale,
      y,
      this.sunDirection.z * scale,
    ));
    const lunarFactor = Math.max(0, Math.min(1, (0.24 - y) / 0.42));
    this.moon.visible = lunarFactor > 0.38;
    this.moon.material.emissiveIntensity = 0.08 + lunarFactor * 0.62;
  }

  setCloudCoverage(amount) {
    const value = Math.max(0, Math.min(1, amount));
    this.sky.material.uniforms.cloudCoverage.value = value;
    this.sky.material.uniforms.cloudDensity.value = 0.25 + value * 0.72;
  }

  setSunDirection(direction) {
    this.sunDirection.copy(direction).normalize();
    this.galaxy.material.uniforms.uVisibility.value =
      1.0 - Math.min(1, Math.max(0, (this.sunDirection.y + 0.12) / 0.30));
    this.sky.material.uniforms.sunPosition.value.copy(this.sunDirection).multiplyScalar(1000);
    this.moon.position.copy(this.sunDirection).negate().multiplyScalar(this.radius * 0.78);
  }

  dispose() {
    this.scene.remove(this.sky, this.galaxy, this.moon);
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.galaxy.geometry.dispose();
    this.galaxy.material.dispose();
    this.moon.geometry.dispose();
    this.moon.material.dispose();
  }
}