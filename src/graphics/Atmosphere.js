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
import { smoothstepCompat } from '../math/smoothstep.js';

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
  uniform float uStarIntensity;
  uniform float uGalaxyIntensity;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float valueNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash31(i);
    float b = hash31(i + vec3(1.0, 0.0, 0.0));
    float c = hash31(i + vec3(0.0, 1.0, 0.0));
    float d = hash31(i + vec3(1.0, 1.0, 0.0));
    float e = hash31(i + vec3(0.0, 0.0, 1.0));
    float f1 = hash31(i + vec3(1.0, 0.0, 1.0));
    float g = hash31(i + vec3(0.0, 1.0, 1.0));
    float h = hash31(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(a, b, f.x), mix(c, d, f.x), f.y),
      mix(mix(e, f1, f.x), mix(g, h, f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    float sum = 0.0;
    float amplitude = 0.56;
    for (int octave = 0; octave < 4; octave++) {
      sum += valueNoise(p) * amplitude;
      p = p * 2.03 + 17.17;
      amplitude *= 0.5;
    }
    return sum;
  }

  void main() {
    vec3 d = normalize(vDirection);

    // A warped great-circle plane forms a continuous Milky Way across the sky.
    vec3 galacticNormal = normalize(vec3(0.55, -0.60, 0.58));
    float latitude = asin(clamp(dot(d, galacticNormal), -1.0, 1.0));
    float warp = 0.045 * sin(d.x * 4.3 + d.z * 2.1)
               + 0.018 * sin(d.x * 11.0 - d.y * 5.0);
    float galacticBand = exp(-pow((latitude - warp) / 0.172, 2.0));

    // Multi-scale gas, filaments and opaque dust lanes create a deep, layered band.
    float broad = fbm(d * 17.0 + vec3(0.0, 2.7, 4.1));
    float clouds = fbm(d * 43.0 + vec3(5.2, 1.4, 8.1));
    float filaments = fbm(d * 91.0 - vec3(3.7, 8.2, 1.3));
    float dustNoise = fbm(d * 67.0 + vec3(9.1, 2.2, 6.4));
    float gas = smoothstep(0.255, 0.625, broad * 0.44 + clouds * 0.35 + filaments * 0.21);
    float dustLanes = smoothstep(0.47, 0.76, dustNoise);
    float nebula = galacticBand * gas * (0.48 + 0.52 * smoothstep(0.28, 0.72, clouds));
    nebula *= 1.0 - dustLanes * 0.68;

    float galacticCore = exp(-pow((latitude + 0.028) / 0.067, 2.0))
      * exp(-pow((d.x - 0.28) / 0.40, 2.0));
    float innerArm = exp(-pow((latitude - warp * 0.55) / 0.082, 2.0));
    float silverRim = innerArm * smoothstep(0.34, 0.73, filaments) * (1.0 - dustLanes);

    vec3 abyssBlue = vec3(0.006, 0.018, 0.075);
    vec3 cobaltGas = vec3(0.012, 0.075, 0.32);
    vec3 arcticCyan = vec3(0.025, 0.30, 0.70);
    vec3 silverCloud = vec3(0.20, 0.36, 0.60);
    vec3 violetGas = vec3(0.095, 0.075, 0.30);
    vec3 nebulaColor = mix(abyssBlue, cobaltGas, smoothstep(0.27, 0.66, clouds));
    nebulaColor = mix(nebulaColor, arcticCyan, smoothstep(0.43, 0.74, filaments) * 0.72);
    nebulaColor = mix(nebulaColor, silverCloud, smoothstep(0.48, 0.78, broad) * 0.38);
    nebulaColor = mix(nebulaColor, violetGas, smoothstep(0.57, 0.84, dustNoise) * 0.24);
    nebulaColor = mix(nebulaColor, vec3(0.28, 0.45, 0.70), galacticCore * 0.58);

    float galacticEmission = clamp(nebula * (0.78 + galacticCore * 0.62 + silverRim * 0.34), 0.0, 1.0);
    vec3 galaxyLight = nebulaColor * galacticEmission * uGalaxyIntensity * 1.12;
    galaxyLight += vec3(0.055, 0.22, 0.52) * silverRim * nebula * uGalaxyIntensity * 0.48;

    // Distant emission nebulae are layered away from the galactic plane so
    // the whole sky gains cinematic depth instead of one isolated bright stripe.
    float nebulaA = fbm(d * 8.5 + vec3(12.4, 3.1, 7.8));
    float nebulaB = fbm(d * 19.0 + vec3(2.8, 14.2, 5.6));
    float nebulaC = fbm(d * 36.0 - vec3(8.1, 4.7, 13.3));
    float distantCloud = smoothstep(0.48, 0.72, nebulaA * 0.48 + nebulaB * 0.34 + nebulaC * 0.18);
    float distantMask = smoothstep(0.18, 0.62, nebulaA) * (1.0 - galacticBand * 0.62);
    float emissionFilaments = smoothstep(0.48, 0.76, nebulaC) * distantCloud;
    vec3 deepIndigo = vec3(0.018, 0.035, 0.16);
    vec3 electricBlue = vec3(0.018, 0.16, 0.48);
    vec3 ionizedCyan = vec3(0.035, 0.42, 0.78);
    vec3 paleSilver = vec3(0.30, 0.48, 0.72);
    vec3 distantColor = mix(deepIndigo, electricBlue, smoothstep(0.32, 0.72, nebulaB));
    distantColor = mix(distantColor, ionizedCyan, smoothstep(0.54, 0.82, nebulaC) * 0.72);
    distantColor = mix(distantColor, paleSilver, smoothstep(0.64, 0.86, nebulaA) * 0.36);
    float distantEmission = distantCloud * distantMask * (0.22 + emissionFilaments * 0.52);
    vec3 deepNebulaLight = distantColor * distantEmission * uGalaxyIntensity * 0.72;

    // Direction-space cells cover the complete celestial sphere. A 292-cell
    // angular frequency with 6% occupancy yields approximately 60k faint stars.
    vec3 cell = d * 292.0;
    vec3 cellId = floor(cell);
    vec3 local = fract(cell) - 0.5;
    float seed = hash31(cellId);
    float magnitudeSeed = hash31(cellId + 91.7);
    vec3 jitter = vec3(
      hash31(cellId + 1.17),
      hash31(cellId + 2.31),
      hash31(cellId + 3.79)
    ) - 0.5;
    float starRadius = mix(0.18, 0.34, hash31(cellId + 11.3));
    float starDistance = length(local - jitter * 0.46);
    float starShape = 1.0 - smoothstep(starRadius * 0.58, starRadius, starDistance);
    float beaconShape = 1.0 - smoothstep(starRadius * 0.90, starRadius * 1.55, starDistance);
    float backgroundStars = step(0.925, seed) * starShape;

    // Apparent-magnitude tiers, with progressively rarer brighter stars.
    float mag4 = step(0.994, magnitudeSeed) * beaconShape;
    float mag3 = step(0.9983, magnitudeSeed) * beaconShape;
    float mag2 = step(0.99972, magnitudeSeed) * beaconShape;
    float mag1 = step(0.999975, magnitudeSeed) * beaconShape;
    float mag0 = step(0.999997, magnitudeSeed) * beaconShape;

    float twinkle = 0.91 + 0.09 * sin(uTime * (0.72 + magnitudeSeed * 2.4) + seed * 41.0);
    float temperature = hash31(cellId + 17.9);
    vec3 coolStar = vec3(0.66, 0.82, 1.0);
    vec3 whiteStar = vec3(0.92, 0.96, 1.0);
    vec3 warmStar = vec3(1.0, 0.82, 0.62);
    vec3 starTint = mix(coolStar, whiteStar, smoothstep(0.18, 0.72, temperature));
    starTint = mix(starTint, warmStar, smoothstep(0.82, 0.98, temperature) * 0.72);

    float stellarEnergy = (
      backgroundStars * 0.92 +
      mag4 * 0.52 +
      mag3 * 0.88 +
      mag2 * 1.48 +
      mag1 * 2.85 +
      mag0 * 4.35
    ) * twinkle * uStarIntensity;
    vec3 stellarLight = starTint * stellarEnergy;

    // Only first-magnitude beacons receive a visible halo and subtle diffraction.
    float brightHalo = exp(-starDistance * 5.0) * (mag1 * 0.24 + mag0 * 0.34);
    float crossX = exp(-abs(local.y - jitter.y * 0.46) * 95.0)
                 * exp(-abs(local.x - jitter.x * 0.46) * 13.0);
    float crossY = exp(-abs(local.x - jitter.x * 0.46) * 95.0)
                 * exp(-abs(local.y - jitter.y * 0.46) * 13.0);
    stellarLight += starTint * (brightHalo + (crossX + crossY) * (mag1 * 0.18 + mag0 * 0.28)) * uStarIntensity;

    vec3 color = galaxyLight + deepNebulaLight + stellarLight;
    float starAlpha = backgroundStars * 0.68 + mag4 * 0.35 + mag3 * 0.52 + mag2 * 0.72 + mag1 + mag0;
    float alpha = clamp(nebula * 0.58 + starAlpha, 0.0, 1.0) * uVisibility;
    color *= uVisibility;
    gl_FragColor = vec4(color, alpha);
  }
`;const ATMOSPHERE_OVERLAY_VERTEX = /* glsl */`
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position.z = gl_Position.w;
  }
`;

const SKY_GRADE_FRAGMENT = /* glsl */`
  precision highp float;
  varying vec3 vDirection;
  uniform vec3 uSunDirection;
  uniform float uMode;

  void main() {
    vec3 d = normalize(vDirection);
    float sunY = uSunDirection.y;
    float twilight = exp(-pow((sunY - 0.045) / 0.18, 2.0));
    float daylight = smoothstep(0.08, 0.44, sunY);
    float night = 1.0 - smoothstep(-0.16, 0.10, sunY);
    float horizon = exp(-pow((d.y - 0.025) / 0.20, 2.0));
    float upper = smoothstep(-0.22, 0.82, d.y);

    vec3 zenithNight = vec3(0.006, 0.014, 0.050);
    vec3 zenithTwilight = vec3(0.035, 0.070, 0.19);
    vec3 zenithDay = vec3(0.10, 0.36, 0.74);
    vec3 horizonNight = vec3(0.025, 0.045, 0.105);
    vec3 horizonTwilight = vec3(0.72, 0.235, 0.16);
    vec3 horizonDay = vec3(0.49, 0.74, 0.94);

    vec3 zenith = mix(zenithNight, zenithTwilight, twilight);
    zenith = mix(zenith, zenithDay, daylight);
    vec3 horizonColor = mix(horizonNight, horizonTwilight, twilight);
    horizonColor = mix(horizonColor, horizonDay, daylight);

    vec2 viewAzimuth = normalize(d.xz + vec2(1e-4));
    vec2 sunAzimuth = normalize(uSunDirection.xz + vec2(1e-4));
    float azimuthAngle = acos(clamp(dot(viewAzimuth, sunAzimuth), -1.0, 1.0));
    float solarHorizonGlow = exp(-pow(azimuthAngle / 0.72, 2.0)) * twilight;
    horizonColor = mix(horizonColor, vec3(1.0, 0.42, 0.25), solarHorizonGlow * 0.34);

    vec3 color = mix(horizonColor, zenith, upper);
    vec3 dayBlue = mix(vec3(0.47, 0.72, 0.93), vec3(0.10, 0.34, 0.72), upper);
    color = mix(color, dayBlue, daylight * 0.14);
    float twilightBand = twilight * exp(-pow((d.y - 0.15) / 0.30, 2.0));
    color += vec3(0.12, 0.065, 0.16) * twilightBand * 0.18;

    // Below the astronomical horizon there is no ground mesh in an empty
    // editor scene. Keep a continuous deep-atmosphere gradient there rather
    // than exposing the near-black Scene.background.
    vec3 belowHorizon = mix(
      vec3(0.018, 0.030, 0.075),
      vec3(0.055, 0.085, 0.16),
      twilight * 0.52
    );
    belowHorizon = mix(belowHorizon, vec3(0.12, 0.24, 0.39), daylight * 0.66);
    color = mix(belowHorizon, color, upper);
    float belowBlend = 1.0 - smoothstep(-0.28, 0.08, d.y);
    float alpha = mix(0.96, 0.20 + horizon * 0.15 + twilightBand * 0.05, upper);
    alpha = max(alpha, belowBlend * 0.88);
    alpha *= mix(0.92, 1.0, uMode);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.97));
  }
`;const SUN_GLOW_FRAGMENT = /* glsl */`
  precision highp float;
  varying vec3 vDirection;
  uniform vec3 uSunDirection;
  uniform float uSunVisibility;

  void main() {
    vec3 d = normalize(vDirection);
    float cosine = clamp(dot(d, normalize(uSunDirection)), -1.0, 1.0);
    float angle = acos(cosine);
    float core = exp(-pow(angle / 0.012, 2.0)) * 0.16;
    float innerHalo = exp(-angle * 25.0) * 0.050;
    float outerHalo = exp(-angle * 7.0) * 0.018;
    float horizonBloom = exp(-angle * 2.8) * 0.008;
    float twilight = 1.0 - smoothstep(0.08, 0.48, uSunDirection.y);
    vec3 warm = vec3(1.0, 0.48, 0.30);
    vec3 daylight = vec3(0.78, 0.88, 1.0);
    vec3 tint = mix(warm, daylight, 1.0 - twilight * 0.82);
    float glow = (core + innerHalo + outerHalo + horizonBloom) * uSunVisibility;
    gl_FragColor = vec4(tint * glow, clamp(glow * 0.42, 0.0, 0.12));
  }
`;const CLOUD_VERTEX = /* glsl */`
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
    gl_Position.z = gl_Position.w;
  }
`;

const CLOUD_FRAGMENT = /* glsl */`
  precision highp float;
  varying vec3 vDirection;
  uniform float uTime;
  uniform float uCoverage;
  uniform float uDepth;
  uniform float uLayer;
  uniform vec3 uSunDirection;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash31(i);
    float b = hash31(i + vec3(1.0, 0.0, 0.0));
    float c = hash31(i + vec3(0.0, 1.0, 0.0));
    float d = hash31(i + vec3(1.0, 1.0, 0.0));
    float e = hash31(i + vec3(0.0, 0.0, 1.0));
    float f1 = hash31(i + vec3(1.0, 0.0, 1.0));
    float g = hash31(i + vec3(0.0, 1.0, 1.0));
    float h = hash31(i + vec3(1.0, 1.0, 1.0));
    return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),
               mix(mix(e,f1,f.x),mix(g,h,f.x),f.y),f.z);
  }
  float fbm(vec3 p) {
    float sum = 0.0;
    float amplitude = 0.55;
    for (int i = 0; i < 4; i++) {
      sum += amplitude * noise3(p);
      p = p * 2.02 + 13.17;
      amplitude *= 0.5;
    }
    return sum;
  }

  void main() {
    vec3 d = normalize(vDirection);
    vec3 sun = normalize(uSunDirection);
    float depth = max(0.35, uDepth);
    float upperLayer = step(0.5, uLayer);
    float scale = mix(5.4, 9.8, upperLayer) + depth * mix(2.4, 4.2, upperLayer);
    vec3 drift = vec3(uTime * 0.007, uTime * 0.0016, -uTime * 0.0045);
    vec3 p = d * scale * depth + drift * mix(1.0, 1.65, upperLayer);

    vec3 warp = vec3(
      noise3(p * 0.62 + vec3(2.1, 0.0, 0.0)),
      noise3(p * 0.62 + vec3(0.0, 3.7, 0.0)),
      noise3(p * 0.62 + vec3(0.0, 0.0, 5.3))
    ) - 0.5;
    float body = fbm(p + warp * mix(1.35, 0.7, upperLayer));
    float detail = noise3(p * mix(3.2, 5.8, upperLayer) - drift);
    float erosion = noise3(p * mix(6.0, 9.0, upperLayer) + drift * 1.8);
    float field = body * 0.78 + detail * 0.16 + erosion * 0.06;

    float threshold = mix(0.585, 0.665, upperLayer) - uCoverage * mix(0.30, 0.20, upperLayer);
    float density = smoothstep(threshold, threshold + mix(0.18, 0.13, upperLayer), field);
    float edge = smoothstep(0.03, 0.34, density) * (1.0 - smoothstep(0.78, 1.0, density) * 0.16);
    float horizonFade = smoothstep(-0.23, -0.005, d.y);
    float zenithFade = 1.0 - smoothstep(0.72, 0.99, d.y) * 0.42;
    float layerOpacity = mix(0.74, 0.30, upperLayer);
    float alpha = density * edge * horizonFade * zenithFade * layerOpacity;
    alpha *= 0.18 + uCoverage * mix(0.78, 0.36, upperLayer);

    // A cheap directional density probe approximates self-shadowing without a volume ray march.
    float sunProbe = noise3(p - sun * (0.22 + 0.10 * depth));
    float cloudBody = smoothstep(threshold + 0.03, threshold + 0.22, field);
    float selfShadow = smoothstep(0.26, 0.72, sunProbe) * cloudBody;
    float viewSun = max(dot(d, sun), 0.0);
    float forwardScatter = pow(viewSun, mix(7.0, 11.0, upperLayer));
    float rim = pow(1.0 - density, 2.2) * forwardScatter;
    float sunset = smoothstep(-0.08, 0.18, sun.y) * (1.0 - smoothstep(0.18, 0.42, sun.y));
    vec3 deepShadow = mix(vec3(0.075, 0.105, 0.17), vec3(0.16, 0.105, 0.16), sunset);
    vec3 cloudBase = mix(vec3(0.32, 0.40, 0.52), vec3(0.45, 0.25, 0.25), sunset);
    vec3 sunlit = mix(vec3(0.90, 0.94, 1.0), vec3(1.0, 0.54, 0.34), sunset);
    float diffuse = clamp(0.18 + selfShadow * 0.62 + forwardScatter * 0.14, 0.0, 1.0);
    vec3 color = mix(deepShadow, cloudBase, diffuse);
    color = mix(color, sunlit, clamp(rim * 1.65, 0.0, 0.86));
    color *= mix(0.92, 1.06, detail);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, mix(0.80, 0.38, upperLayer)));
  }
`;

const CLOUD_HIGH_FRAGMENT = /* glsl */`
  precision highp float;
  varying vec3 vDirection;
  uniform float uTime;
  uniform float uCoverage;
  uniform float uDepth;
  uniform vec3 uSunDirection;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash31(i), b = hash31(i + vec3(1.0,0.0,0.0));
    float c = hash31(i + vec3(0.0,1.0,0.0)), d = hash31(i + vec3(1.0,1.0,0.0));
    float e = hash31(i + vec3(0.0,0.0,1.0)), f1 = hash31(i + vec3(1.0,0.0,1.0));
    float g = hash31(i + vec3(0.0,1.0,1.0)), h = hash31(i + vec3(1.0,1.0,1.0));
    return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),
               mix(mix(e,f1,f.x),mix(g,h,f.x),f.y),f.z);
  }
  float fbm(vec3 p) {
    float sum = 0.0, amplitude = 0.58;
    for (int i=0;i<3;i++) { sum += amplitude * noise3(p); p=p*2.03+11.7; amplitude*=0.5; }
    return sum;
  }
  void main() {
    vec3 d = normalize(vDirection);
    vec3 sun = normalize(uSunDirection);
    vec3 drift = vec3(uTime*0.009, uTime*0.002, -uTime*0.006);
    vec3 p = d * (10.5 + uDepth*4.5) + drift;
    float broad = fbm(p);
    float wisps = noise3(d*(31.0 + uDepth*9.0) - drift*1.8);
    float field = broad*0.78 + wisps*0.22;
    float threshold = 0.55 - uCoverage*0.18;
    float density = smoothstep(threshold, threshold+0.20, field);
    float horizonFade = smoothstep(-0.16, 0.025, d.y);
    float alpha = density * horizonFade * (1.0-smoothstep(0.80,0.98,d.y)) * 0.24;
    float forward = pow(max(dot(d,sun),0.0),12.0);
    float twilight = smoothstep(-0.08,0.18,sun.y) * (1.0-smoothstep(0.18,0.42,sun.y));
    vec3 shade = mix(vec3(0.22,0.31,0.46),vec3(0.26,0.19,0.25),twilight);
    vec3 light = mix(vec3(0.76,0.86,1.0),vec3(1.0,0.62,0.44),twilight);
    vec3 color = mix(shade,light,clamp(0.32+forward*1.5+density*0.12,0.0,1.0));
    gl_FragColor = vec4(color, clamp(alpha,0.0,0.30));
  }
`;

/** Physically scattered sky plus a layered, depth-shaped procedural cloud shell. */
export class Atmosphere {
  constructor(scene, { radius = 1800, turbidity = 2.2, rayleigh = 1.8 } = {}) {
    this.scene=scene; this.radius=radius; this.time=0;
    this.sunDirection=new Vector3(0.35,0.72,-0.6).normalize();
    this.sky=new Sky();
    this.sky.name='Entity.Atmosphere.Sky';
    this.sky.scale.setScalar(radius);
    this.sky.material.uniforms.turbidity.value=turbidity;
    this.sky.material.uniforms.rayleigh.value=rayleigh;
    this.sky.material.uniforms.mieCoefficient.value=0.006;
    this.sky.material.uniforms.mieDirectionalG.value=0.82;
    this.scene.add(this.sky);

    this.skyGrade = new Mesh(
      new SphereGeometry(radius * 0.999, 32, 24),
      new ShaderMaterial({
        uniforms: {
          uSunDirection: { value: this.sunDirection.clone() },
          uMode: { value: 1.0 },
        },
        vertexShader: ATMOSPHERE_OVERLAY_VERTEX,
        fragmentShader: SKY_GRADE_FRAGMENT,
        side: BackSide,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
      }),
    );
    this.skyGrade.name = 'Entity.Atmosphere.SkyColorGrade';
    this.skyGrade.frustumCulled = false;
    this.skyGrade.renderOrder = 1;
    this.scene.add(this.skyGrade);

    this.sunGlow = new Mesh(
      new SphereGeometry(radius * 0.998, 32, 24),
      new ShaderMaterial({
        uniforms: {
          uSunDirection: { value: this.sunDirection.clone() },
          uSunVisibility: { value: 1.0 },
        },
        vertexShader: ATMOSPHERE_OVERLAY_VERTEX,
        fragmentShader: SUN_GLOW_FRAGMENT,
        side: BackSide,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: AdditiveBlending,
        toneMapped: false,
      }),
    );
    this.sunGlow.name = 'Entity.Atmosphere.SolarAureole';
    this.sunGlow.frustumCulled = false;
    this.sunGlow.renderOrder = 3;
    this.scene.add(this.sunGlow);

    const makeCloudLayer = (layer, shellRadius, order) => {
      const mesh = new Mesh(
        new SphereGeometry(shellRadius, 64, 48),
        new ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uCoverage: { value: 0.08 },
            uDepth: { value: layer === 0 ? 1.2 : 0.9 },
            uLayer: { value: layer },
            uSunDirection: { value: this.sunDirection.clone() },
          },
          vertexShader: CLOUD_VERTEX,
          fragmentShader: layer === 0 ? CLOUD_FRAGMENT : CLOUD_HIGH_FRAGMENT,
          side: BackSide,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          toneMapped: false,
        }),
      );
      mesh.name = layer === 0 ? 'Entity.Atmosphere.Cloud.Low' : 'Entity.Atmosphere.Cloud.High';
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.scene.add(mesh);
      return mesh;
    };

    // Render the farther high veil first, then composite the closer cloud bodies.
    this.clouds = makeCloudLayer(0.0, radius * 0.972, 5);
    this.cloudHigh = makeCloudLayer(1.0, radius * 0.978, 4);
    this.cloudLayers = [this.clouds, this.cloudHigh];
    // Main-view clouds are rendered by the depth-aware volume ray marcher.
    // Keep these procedural shells available for filtered environment capture.
    this.clouds.visible = false;
    this.cloudHigh.visible = false;
    this.cloudCoverage = 0.47;

    this.galaxy=new Mesh(
      new SphereGeometry(radius*0.985,32,24),
      new ShaderMaterial({
        uniforms:{
          uTime:{value:0},
          uVisibility:{value:1},
          uStarIntensity:{value:1.0},
          uGalaxyIntensity:{value:1.0},
        },
        vertexShader:STAR_VERTEX,fragmentShader:STAR_FRAGMENT,
        side:BackSide,transparent:true,depthWrite:false,depthTest:true,
        blending:AdditiveBlending,toneMapped:false,
      }),
    );
    this.galaxy.name='Entity.Atmosphere.Galaxy';
    this.galaxy.frustumCulled=false;
    this.galaxy.renderOrder=2;
    this.scene.add(this.galaxy);

    this.moon=new Mesh(new SphereGeometry(6,48,32),new MeshStandardMaterial({
      color:0xcbd3e2,roughness:0.96,metalness:0,emissive:0x172033,emissiveIntensity:0.16,
    }));
    this.moon.name='Entity.Atmosphere.Moon';
    this.scene.add(this.moon);
    this.setSunDirection(this.sunDirection);
    this.setCloudCoverage(0.025);
  }

  update(dt) {
    this.time+=Math.min(dt,0.05);
    for (const layer of this.cloudLayers) layer.material.uniforms.uTime.value=this.time;
    this.galaxy.material.uniforms.uTime.value=this.time;
  }

  setPreset(name) {
    const presets={
      day:{sun:[0.36,0.78,-0.51],turbidity:2.0,rayleigh:2.25,mie:0.0038,clouds:0.18,depth:1.02,moonEmissive:0.08,moonVisible:false},
      dusk:{sun:[0.66,0.075,-0.74],turbidity:2.8,rayleigh:2.5,mie:0.0062,clouds:0.12,depth:1.0,moonEmissive:0.18,moonVisible:false},
      night:{sun:[0.45,-0.28,-0.85],turbidity:1.8,rayleigh:1.25,mie:0.0012,clouds:0.02,depth:0.82,moonEmissive:0.68,moonVisible:true},
    };
    const preset=presets[name];
    if(!preset) throw new RangeError(`Unknown atmosphere preset: ${name}`);
    this.currentPreset=name;
    this.sky.material.uniforms.turbidity.value=preset.turbidity;
    this.sky.material.uniforms.rayleigh.value=preset.rayleigh;
    this.sky.material.uniforms.mieCoefficient.value=preset.mie;
    this.setCloudCoverage(preset.clouds);
    this.setCloudDepth(preset.depth);
    this.moon.material.emissiveIntensity=preset.moonEmissive;
    this.moon.visible=preset.moonVisible;
    this.setSunDirection(new Vector3(...preset.sun));
    return preset;
  }

  setSunHeight(height) {
    const y=Math.max(-0.999,Math.min(0.999,height));
    const horizontal=Math.hypot(this.sunDirection.x,this.sunDirection.z)||1;
    const scale=Math.sqrt(1-y*y)/horizontal;
    this.setSunDirection(new Vector3(this.sunDirection.x*scale,y,this.sunDirection.z*scale));
    const lunarFactor=Math.max(0,Math.min(1,(0.24-y)/0.42));
    this.moon.visible=lunarFactor>0.38;
    this.moon.material.emissiveIntensity=0.08+lunarFactor*0.62;
  }

  setCloudCoverage(amount) {
    const value=Math.max(0,Math.min(1,amount));
    this.cloudCoverage = value;
    for (const layer of this.cloudLayers) layer.material.uniforms.uCoverage.value=value;
  }

  setCloudDepth(amount) {
    const value = Math.max(0.35, Math.min(2.0, amount));
    this.clouds.material.uniforms.uDepth.value = value;
    this.cloudHigh.material.uniforms.uDepth.value = Math.max(0.35, Math.min(2.0, value * 0.78));
  }


  setStarIntensity(amount) {
    const value = Math.max(0, Math.min(2, amount));
    this.galaxy.material.uniforms.uStarIntensity.value = value;
  }

  setGalaxyIntensity(amount) {
    const value = Math.max(0, Math.min(2, amount));
    this.galaxy.material.uniforms.uGalaxyIntensity.value = value;
  }

  setSunDirection(direction) {
    this.sunDirection.copy(direction).normalize();
    this.galaxy.material.uniforms.uVisibility.value = 1.0 - smoothstepCompat(-0.16, 0.10, this.sunDirection.y);
    for (const layer of this.cloudLayers) layer.material.uniforms.uSunDirection.value.copy(this.sunDirection);
    this.skyGrade.material.uniforms.uSunDirection.value.copy(this.sunDirection);
    this.sunGlow.material.uniforms.uSunDirection.value.copy(this.sunDirection);
    this.sunGlow.material.uniforms.uSunVisibility.value = smoothstepCompat(-0.24, 0.08, this.sunDirection.y);
    this.sky.material.uniforms.sunPosition.value.copy(this.sunDirection).multiplyScalar(1000);
    this.moon.position.copy(this.sunDirection).negate().multiplyScalar(this.radius*0.78);
  }

  dispose() {
    this.scene.remove(this.sky, this.skyGrade, this.sunGlow, this.clouds, this.cloudHigh, this.galaxy, this.moon);
    this.sky.geometry.dispose(); this.sky.material.dispose();
    this.skyGrade.geometry.dispose(); this.skyGrade.material.dispose();
    this.sunGlow.geometry.dispose(); this.sunGlow.material.dispose();
    for (const layer of this.cloudLayers) { layer.geometry.dispose(); layer.material.dispose(); }
    this.galaxy.geometry.dispose(); this.galaxy.material.dispose();
    this.moon.geometry.dispose(); this.moon.material.dispose();
  }
}
