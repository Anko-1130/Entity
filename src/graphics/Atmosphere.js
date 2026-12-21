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
  uniform vec3 uSunDirection;

  float hash31(vec3 p) {
    p=fract(p*0.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z);
  }
  float noise3(vec3 p) {
    vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    float a=hash31(i), b=hash31(i+vec3(1,0,0));
    float c=hash31(i+vec3(0,1,0)), d=hash31(i+vec3(1,1,0));
    float e=hash31(i+vec3(0,0,1)), f1=hash31(i+vec3(1,0,1));
    float g=hash31(i+vec3(0,1,1)), h=hash31(i+vec3(1,1,1));
    return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),
               mix(mix(e,f1,f.x),mix(g,h,f.x),f.y),f.z);
  }
  float fbm(vec3 p) {
    float n=0.0, a=0.52;
    for(int i=0;i<5;i++){ n+=a*noise3(p); p=p*2.02+13.1; a*=0.5; }
    return n;
  }
  void main() {
    vec3 d=normalize(vDirection);
    float depth=max(0.35,uDepth);
    vec3 drift=vec3(uTime*0.010, uTime*0.0018, -uTime*0.006);
    float broad=fbm(d*(5.0+depth*3.0)+drift);
    float detail=fbm(d*(18.0+depth*12.0)-drift*1.7);
    float wisps=fbm(d*34.0+drift*2.3);
    float field=broad*0.62+detail*0.27+wisps*0.11;
    float threshold=0.79-uCoverage*0.42;
    float body=smoothstep(threshold,threshold+0.13,field);
    float edge=smoothstep(threshold-0.04,threshold+0.20,field);
    float horizonFade=smoothstep(-0.22,-0.015,d.y)*0.82+0.18;
    float verticalFade=1.0-smoothstep(0.72,0.98,d.y)*0.34;
    float alpha=body*edge*horizonFade*verticalFade*(0.24+uCoverage*0.72);
    vec3 sun=normalize(uSunDirection);
    float forward=max(dot(normalize(d+sun*0.28),sun),0.0);
    float silver=pow(forward,5.0);
    float sunset=1.0-smoothstep(-0.12,0.32,sun.y);
    vec3 shadowColor=mix(vec3(0.19,0.27,0.39),vec3(0.18,0.16,0.27),sunset);
    vec3 lightColor=mix(vec3(0.78,0.86,0.96),vec3(1.0,0.48,0.30),sunset);
    vec3 color=mix(shadowColor,lightColor,clamp(0.18+silver*1.6+max(d.y,0.0)*0.18,0.0,1.0));
    color*=0.92+detail*0.18;
    gl_FragColor=vec4(color,clamp(alpha,0.0,0.78));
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

    this.clouds=new Mesh(
      new SphereGeometry(radius*0.972,64,48),
      new ShaderMaterial({
        uniforms:{
          uTime:{value:0}, uCoverage:{value:0.47}, uDepth:{value:1.0},
          uSunDirection:{value:this.sunDirection.clone()},
        },
        vertexShader:CLOUD_VERTEX, fragmentShader:CLOUD_FRAGMENT,
        side:BackSide, transparent:true, depthWrite:false, depthTest:true,
        toneMapped:false,
      }),
    );
    this.clouds.name='Entity.Atmosphere.CloudLayers';
    this.clouds.frustumCulled=false;
    this.clouds.renderOrder=1;
    this.scene.add(this.clouds);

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
    this.sky.material.uniforms.time.value=this.time;
    this.clouds.material.uniforms.uTime.value=this.time;
    this.galaxy.material.uniforms.uTime.value=this.time;
  }

  setPreset(name) {
    const presets={
      day:{sun:[0.36,0.78,-0.51],turbidity:2.0,rayleigh:2.0,mie:0.0048,clouds:0.34,depth:0.9,moonEmissive:0.08,moonVisible:false},
      dusk:{sun:[0.65,0.15,-0.74],turbidity:5.4,rayleigh:2.55,mie:0.009,clouds:0.47,depth:1.2,moonEmissive:0.18,moonVisible:false},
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
    this.clouds.material.uniforms.uCoverage.value=value;
  }

  setCloudDepth(amount) {
    this.clouds.material.uniforms.uDepth.value=Math.max(0.35,Math.min(2.0,amount));
  }

  setSunDirection(direction) {
    this.sunDirection.copy(direction).normalize();
    this.galaxy.material.uniforms.uVisibility.value=1.0-Math.min(1,Math.max(0,(this.sunDirection.y+0.12)/0.30));
    this.clouds.material.uniforms.uSunDirection.value.copy(this.sunDirection);
    this.sky.material.uniforms.sunPosition.value.copy(this.sunDirection).multiplyScalar(1000);
    this.moon.position.copy(this.sunDirection).negate().multiplyScalar(this.radius*0.78);
  }

  dispose() {
    this.scene.remove(this.sky,this.clouds,this.galaxy,this.moon);
    this.sky.geometry.dispose(); this.sky.material.dispose();
    this.clouds.geometry.dispose(); this.clouds.material.dispose();
    this.galaxy.geometry.dispose(); this.galaxy.material.dispose();
    this.moon.geometry.dispose(); this.moon.material.dispose();
  }
}
