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

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float valueNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i), n100 = hash31(i + vec3(1,0,0));
    float n010 = hash31(i + vec3(0,1,0)), n110 = hash31(i + vec3(1,1,0));
    float n001 = hash31(i + vec3(0,0,1)), n101 = hash31(i + vec3(1,0,1));
    float n011 = hash31(i + vec3(0,1,1)), n111 = hash31(i + vec3(1,1,1));
    return mix(mix(mix(n000,n100,f.x),mix(n010,n110,f.x),f.y),
               mix(mix(n001,n101,f.x),mix(n011,n111,f.x),f.y),f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0, a = 0.55;
    for (int i=0;i<4;i++) { v += a*valueNoise(p); p=p*2.03+17.17; a*=0.5; }
    return v;
  }
  void main() {
    vec3 d = normalize(vDirection);
    float band = exp(-pow((d.y + 0.12*sin(d.x*5.0))*8.5,2.0));
    float dust = fbm(d*12.0+vec3(0.0,1.7,0.0));
    float nebula = smoothstep(0.43,0.79,fbm(d*5.5+vec3(0.0,2.0,1.0)));
    vec3 nebulaColor = mix(vec3(0.025,0.045,0.16),vec3(0.20,0.055,0.24),dust);
    nebulaColor = mix(nebulaColor,vec3(0.035,0.22,0.31),smoothstep(0.62,0.88,dust));
    float cloud = band*nebula*(0.25+0.75*dust);
    vec3 cell = d*620.0, id=floor(cell), local=fract(cell)-0.5;
    float starHash=hash31(id);
    vec3 jitter=vec3(hash31(id+1.0),hash31(id+2.0),hash31(id+3.0))-0.5;
    float starShape=1.0-smoothstep(0.012,0.05,length(local-jitter*0.5));
    float star=step(0.993,starHash)*starShape;
    float brightHash=hash31(id+91.7);
    float bright=step(0.9994,brightHash)*starShape*2.7;
    float twinkle=0.88+0.12*sin(uTime*(1.1+brightHash*3.0)+starHash*40.0);
    vec3 starColor=mix(vec3(0.62,0.74,1.0),vec3(1.0,0.77,0.53),brightHash);
    vec3 color=nebulaColor*cloud*0.75+starColor*(star+bright)*twinkle;
    float alpha=clamp(cloud*0.58+star+bright,0.0,1.0)*uVisibility;
    gl_FragColor=vec4(color,alpha);
  }
`;


const ATMOSPHERE_OVERLAY_VERTEX = /* glsl */`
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
    float twilight = exp(-pow((sunY - 0.055) / 0.24, 2.0));
    float daylight = smoothstep(0.10, 0.48, sunY);
    float night = 1.0 - smoothstep(-0.12, 0.12, sunY);
    float horizon = exp(-pow((d.y - 0.055) / 0.23, 2.0));
    float upper = smoothstep(0.04, 0.92, d.y);

    vec3 zenithNight = vec3(0.018, 0.030, 0.105);
    vec3 zenithTwilight = vec3(0.145, 0.105, 0.36);
    vec3 zenithDay = vec3(0.115, 0.31, 0.62);
    vec3 horizonNight = vec3(0.075, 0.105, 0.22);
    vec3 horizonTwilight = vec3(1.0, 0.245, 0.115);
    vec3 horizonDay = vec3(0.64, 0.76, 0.88);

    vec3 zenith = mix(zenithNight, zenithTwilight, twilight);
    zenith = mix(zenith, zenithDay, daylight);
    vec3 horizonColor = mix(horizonNight, horizonTwilight, twilight);
    horizonColor = mix(horizonColor, horizonDay, daylight);
    vec2 viewAzimuth = normalize(d.xz + vec2(1e-4));
    vec2 sunAzimuth = normalize(uSunDirection.xz + vec2(1e-4));
    float azimuthAngle = acos(clamp(dot(viewAzimuth, sunAzimuth), -1.0, 1.0));
    float solarHorizonGlow = exp(-pow(azimuthAngle / 0.92, 2.0)) * twilight;
    horizonColor = mix(horizonColor, vec3(1.0, 0.29, 0.12), solarHorizonGlow * 0.76);
    vec3 color = mix(horizonColor, zenith, upper * 0.92);
    float twilightBand = twilight * exp(-pow((d.y - 0.18) / 0.25, 2.0));
    color += vec3(0.54, 0.12, 0.23) * twilightBand * 0.26;
    float alpha = (0.14 + horizon * 0.34 + twilightBand * 0.14) * (1.0 - night * 0.22);
    alpha *= mix(0.72, 1.0, uMode);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.46));
  }
`;

const SUN_GLOW_FRAGMENT = /* glsl */`
  precision highp float;
  varying vec3 vDirection;
  uniform vec3 uSunDirection;
  uniform float uSunVisibility;

  void main() {
    vec3 d = normalize(vDirection);
    float cosine = clamp(dot(d, normalize(uSunDirection)), -1.0, 1.0);
    float angle = acos(cosine);
    float core = exp(-pow(angle / 0.010, 2.0));
    float innerHalo = exp(-angle * 30.0) * 0.58;
    float outerHalo = exp(-angle * 7.2) * 0.19;
    float horizonBloom = exp(-angle * 2.4) * 0.055;
    float visibility = uSunVisibility;
    float twilight = 1.0 - smoothstep(0.08, 0.48, uSunDirection.y);
    vec3 warm = vec3(1.0, 0.31, 0.12);
    vec3 daylight = vec3(0.72, 0.84, 1.0);
    vec3 tint = mix(warm, daylight, 1.0 - twilight * 0.86);
    float glow = (core * 1.7 + innerHalo + outerHalo + horizonBloom) * visibility;
    gl_FragColor = vec4(tint * glow, clamp(glow * 0.8, 0.0, 0.92));
  }
`;

const CLOUD_VERTEX = /* glsl */`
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
            uCoverage: { value: 0.47 },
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
        uniforms:{uTime:{value:0},uVisibility:{value:1}},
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
    this.setCloudCoverage(0.47);
  }

  update(dt) {
    this.time+=Math.min(dt,0.05);
    for (const layer of this.cloudLayers) layer.material.uniforms.uTime.value=this.time;
    this.galaxy.material.uniforms.uTime.value=this.time;
  }

  setPreset(name) {
    const presets={
      day:{sun:[0.36,0.78,-0.51],turbidity:2.0,rayleigh:2.0,mie:0.0048,clouds:0.34,depth:0.9,moonEmissive:0.08,moonVisible:false},
      dusk:{sun:[0.66,0.075,-0.74],turbidity:6.2,rayleigh:2.75,mie:0.012,clouds:0.58,depth:1.38,moonEmissive:0.18,moonVisible:false},
      night:{sun:[0.45,-0.28,-0.85],turbidity:2.6,rayleigh:1.15,mie:0.0018,clouds:0.28,depth:0.72,moonEmissive:0.68,moonVisible:true},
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

  setSunDirection(direction) {
    this.sunDirection.copy(direction).normalize();
    this.galaxy.material.uniforms.uVisibility.value=1.0-Math.min(1,Math.max(0,(this.sunDirection.y+0.12)/0.30));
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
