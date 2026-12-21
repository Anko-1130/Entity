import { Color } from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const shader = {
  name: 'EntityVolumetricHeightFog',
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uInverseProjection: { value: null },
    uCameraWorld: { value: null },
    uCameraPosition: { value: null },
    uSunDirection: { value: null },
    uFogColor: { value: null },
    uDensity: { value: 0.00042 },
    uHeightFalloff: { value: 0.035 },
    uBaseHeight: { value: 0.0 },
    uTime: { value: 0 },
    uEnabled: { value: 1 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform mat4 uInverseProjection;
    uniform mat4 uCameraWorld;
    uniform vec3 uCameraPosition;
    uniform vec3 uSunDirection;
    uniform vec3 uFogColor;
    uniform float uDensity;
    uniform float uHeightFalloff;
    uniform float uBaseHeight;
    uniform float uTime;
    uniform float uEnabled;

    float hash31(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    void main() {
      vec4 source = texture2D(tDiffuse, vUv);
      if (uEnabled < 0.5) { gl_FragColor = source; return; }
      float depth = texture2D(tDepth, vUv).x;
      if (depth >= 0.999999) { gl_FragColor = source; return; }

      vec4 clip = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      vec4 viewPosition = uInverseProjection * clip;
      viewPosition.xyz /= max(viewPosition.w, 1e-6);
      vec3 worldEnd = (uCameraWorld * vec4(viewPosition.xyz, 1.0)).xyz;
      vec3 ray = worldEnd - uCameraPosition;
      float rayLength = length(ray);
      vec3 rayDir = ray / max(rayLength, 1e-5);

      // Fixed-step integration keeps the cost predictable.
      const int STEPS = 12;
      float stepLength = rayLength / float(STEPS);
      float opticalDepth = 0.0;
      float sunScatter = 0.0;
      for (int i = 0; i < STEPS; i++) {
        float t = (float(i) + 0.5) / float(STEPS);
        vec3 p = uCameraPosition + ray * t;
        float heightDensity = exp(-max(p.y - uBaseHeight, -24.0) * uHeightFalloff);
        float noise = 0.92 + 0.08 * hash31(floor(p * 0.035 + uTime * 0.11));
        float density = uDensity * heightDensity * noise;
        opticalDepth += density * stepLength;
        sunScatter += density * exp(-opticalDepth * 0.55);
      }

      float transmittance = exp(-opticalDepth);
      float cosTheta = clamp(dot(rayDir, normalize(uSunDirection)), -1.0, 1.0);
      float g = 0.72;
      float phase = (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * cosTheta, 0.025), 1.5);
      float inScatter = (1.0 - transmittance);
      vec3 skyScatter = uFogColor * (0.72 + 0.28 * max(rayDir.y, 0.0));
      vec3 solarScatter = vec3(1.0, 0.78, 0.52) * min(sunScatter * phase * 0.045, 0.32);
      vec3 result = source.rgb * transmittance + skyScatter * inScatter + solarScatter * inScatter;
      gl_FragColor = vec4(result, source.a);
    }
  `,
};

/** Depth-aware short ray-march for height fog and aerial perspective. */
export class VolumetricFogPass {
  constructor(gtaoPass, camera) {
    this.camera = camera;
    this.pass = new ShaderPass(shader);
    this.pass.uniforms.tDepth.value = gtaoPass.depthTexture;
    this.pass.uniforms.uInverseProjection.value = camera.projectionMatrixInverse;
    this.pass.uniforms.uCameraWorld.value = camera.matrixWorld;
    this.pass.uniforms.uCameraPosition.value = camera.position;
    this.pass.uniforms.uFogColor.value = new Color(0x557fa8);
    this.enabled = true;
    this.density = 0.00042;
    this.heightFalloff = 0.035;
    this.time = 0;
  }

  update(dt, camera, sunDirection) {
    this.time += Math.min(dt, 0.05);
    const u = this.pass.uniforms;
    u.uInverseProjection.value.copy(camera.projectionMatrixInverse);
    u.uCameraWorld.value.copy(camera.matrixWorld);
    u.uCameraPosition.value.copy(camera.position);
    u.uSunDirection.value.copy(sunDirection);
    u.uTime.value = this.time;
    u.uDensity.value = this.density;
    u.uHeightFalloff.value = this.heightFalloff;
    u.uEnabled.value = this.enabled ? 1 : 0;
  }

  dispose() { this.pass.material.dispose(); }
}