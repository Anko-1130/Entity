import { Color, Vector3 } from 'three';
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
    uCloudCoverage: { value: 0.025 },
    uCloudTime: { value: 0 },
    uCloudInnerRadius: { value: 1404 },
    uCloudOuterRadius: { value: 1620 },
    uCloudDensity: { value: 0.00055 },
    uCloudSteps: { value: 10 },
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
    uniform float uCloudCoverage;
    uniform float uCloudTime;
    uniform float uCloudInnerRadius;
    uniform float uCloudOuterRadius;
    uniform float uCloudDensity;
    uniform float uCloudSteps;

    float hash31(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    float cloudHash3(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.zyx + 31.32);
      return fract((p.x + p.y) * p.z);
    }
    float cloudNoise3(vec3 p) {
      vec3 cell = floor(p);
      vec3 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = cloudHash3(cell);
      float b = cloudHash3(cell + vec3(1.0, 0.0, 0.0));
      float c = cloudHash3(cell + vec3(0.0, 1.0, 0.0));
      float d = cloudHash3(cell + vec3(1.0, 1.0, 0.0));
      float e = cloudHash3(cell + vec3(0.0, 0.0, 1.0));
      float g = cloudHash3(cell + vec3(1.0, 0.0, 1.0));
      float h = cloudHash3(cell + vec3(0.0, 1.0, 1.0));
      float j = cloudHash3(cell + vec3(1.0, 1.0, 1.0));
      return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),
                 mix(mix(e,g,f.x),mix(h,j,f.x),f.y),f.z);
    }

    void main() {
      vec4 source = texture2D(tDiffuse, vUv);
      if (uEnabled < 0.5) { gl_FragColor = source; return; }
      float depth = texture2D(tDepth, vUv).x;
      bool backgroundPixel = depth >= 0.999999;
      float reconstructDepth = backgroundPixel ? 0.999998 : depth;
      vec4 clip = vec4(vUv * 2.0 - 1.0, reconstructDepth * 2.0 - 1.0, 1.0);
      vec4 viewPosition = uInverseProjection * clip;
      viewPosition.xyz /= max(viewPosition.w, 1e-6);
      vec3 worldEnd = (uCameraWorld * vec4(viewPosition.xyz, 1.0)).xyz;
      vec3 ray = worldEnd - uCameraPosition;
      float rayLength = length(ray);
      vec3 rayDir = ray / max(rayLength, 1e-5);

      // The cloud layer is a spherical participating-media shell. March only
      // the segment between its inner and outer radii, not the empty sky ray.
      float cloudB = dot(uCameraPosition, rayDir);
      float cloudC = dot(uCameraPosition, uCameraPosition);
      float innerDisc = cloudB * cloudB - cloudC + uCloudInnerRadius * uCloudInnerRadius;
      float outerDisc = cloudB * cloudB - cloudC + uCloudOuterRadius * uCloudOuterRadius;
      float cloudStart = -1.0;
      float cloudEnd = -1.0;
      if (innerDisc > 0.0 && outerDisc > 0.0) {
        cloudStart = -cloudB + sqrt(innerDisc);
        cloudEnd = -cloudB + sqrt(outerDisc);
      }

      // Fixed-step integration keeps the cost predictable.
      const int STEPS = 16;
      float stepLength = rayLength / float(STEPS);
      float viewHorizon = pow(1.0 - max(rayDir.y, 0.0), 1.35);
      float densityBoost = 1.0 + viewHorizon * 0.32;
      float opticalDepth = 0.0;
      float sunScatter = 0.0;
      if (!backgroundPixel) {
        for (int i = 0; i < STEPS; i++) {
          float t = (float(i) + 0.5) / float(STEPS);
          vec3 p = uCameraPosition + ray * t;
          float heightDensity = exp(-max(p.y - uBaseHeight, -18.0) * uHeightFalloff);
          float noise = 0.94 + 0.06 * hash31(floor(p * 0.022 + uTime * 0.035));
          float density = uDensity * densityBoost * heightDensity * noise;
          opticalDepth += density * stepLength;
          sunScatter += density * exp(-opticalDepth * 0.55);
        }
      }

      float transmittance = exp(-opticalDepth);
      float cosTheta = clamp(dot(rayDir, normalize(uSunDirection)), -1.0, 1.0);
      float g = 0.76;
      float miePhase = (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * cosTheta, 0.02), 1.5);
      float rayleighPhase = 0.75 * (1.0 + cosTheta * cosTheta);
      float inScatter = pow(1.0 - transmittance, 0.92);
      float horizon = pow(1.0 - max(rayDir.y, 0.0), 1.65);
      float twilight = exp(-pow((uSunDirection.y - 0.045) / 0.22, 2.0));
      float nightFactor = 1.0 - smoothstep(-0.28, -0.08, uSunDirection.y);
      vec3 sunTint = mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 0.52, 0.32), twilight);
      sunTint = mix(sunTint, vec3(0.34, 0.46, 0.78), nightFactor);
      vec3 skyScatter = uFogColor * (0.66 + 0.34 * max(rayDir.y, 0.0));
      skyScatter = mix(skyScatter, sunTint * 0.72 + uFogColor * 0.28, horizon * twilight * 0.42);
      vec3 phaseScatter = sunTint * min(sunScatter * (miePhase * 0.032 + rayleighPhase * 0.012), 0.44);
      vec3 result = source.rgb * transmittance + (skyScatter + phaseScatter) * inScatter;

      float cloudTransmittance = 1.0;
      vec3 cloudRadiance = vec3(0.0);
      float visibleCloudEnd = min(cloudEnd, rayLength);
      if (uCloudCoverage > 0.001 && cloudStart >= 0.0 &&
          visibleCloudEnd > cloudStart && rayDir.y > -0.10) {
        const int CLOUD_STEPS = 10;
        float cloudStep = (visibleCloudEnd - cloudStart) / max(uCloudSteps, 1.0);
        float sunsetCloud = exp(-pow((uSunDirection.y - 0.055) / 0.22, 2.0));
        float nightCloud = 1.0 - smoothstep(-0.28, -0.08, uSunDirection.y);
        vec3 sunColor = mix(vec3(0.78, 0.86, 1.0), vec3(1.0, 0.48, 0.27), sunsetCloud);
        sunColor = mix(sunColor, vec3(0.28, 0.36, 0.62), nightCloud);
        float sunCosine = clamp(dot(rayDir, normalize(uSunDirection)), -1.0, 1.0);
        float phaseG = 0.62;
        float phase = (1.0 - phaseG * phaseG) /
          pow(max(1.0 + phaseG * phaseG - 2.0 * phaseG * sunCosine, 0.035), 1.5);
        vec3 drift = vec3(uCloudTime * 0.012, uCloudTime * 0.003, -uCloudTime * 0.008);
        for (int i = 0; i < CLOUD_STEPS; i++) {
          if (float(i) >= uCloudSteps) break;
          float t = cloudStart + (float(i) + 0.5) * cloudStep;
          vec3 worldP = uCameraPosition + rayDir * t;
          float shellHeight = clamp((length(worldP) - uCloudInnerRadius) /
            max(uCloudOuterRadius - uCloudInnerRadius, 1.0), 0.0, 1.0);
          float verticalProfile = smoothstep(0.015, 0.18, shellHeight) *
            (1.0 - smoothstep(0.76, 0.99, shellHeight));
          vec3 noiseP = worldP * 0.046 + drift;
          float broad = cloudNoise3(noiseP);
          float detail = cloudNoise3(noiseP * 2.8 + vec3(4.1, 1.7, 8.3));
          float erosion = cloudNoise3(noiseP * 5.4 - drift * 1.4);
          float field = broad * 0.68 + detail * 0.24 + erosion * 0.08;
          float threshold = 0.78 - uCloudCoverage * 0.18;
          float shape = smoothstep(threshold, threshold + 0.20, field) * verticalProfile;
          float density = shape * uCloudDensity;
          float sampleOptical = density * cloudStep;
          float alpha = 1.0 - exp(-sampleOptical);
          // Short secondary light march estimates direct-sun extinction
          // through the cloud body; a low-order ambient term approximates
          // energy returned by unresolved multiple scattering.
          float sunOpticalDepth = 0.0;
          vec3 sunDir = normalize(uSunDirection);
          for (int lightStep = 0; lightStep < 3; lightStep++) {
            vec3 lightP = worldP + sunDir * (24.0 + float(lightStep) * 34.0);
            vec3 lightNoiseP = lightP * 0.014 + drift;
            float lightField = cloudNoise3(lightNoiseP) * 0.76 +
              cloudNoise3(lightNoiseP * 2.1 + vec3(2.0, 5.0, 1.0)) * 0.24;
            float lightShape = smoothstep(threshold, threshold + 0.18, lightField);
            sunOpticalDepth += lightShape * uCloudDensity * 22.0;
          }
          float sunTransmittance = exp(-sunOpticalDepth);
          float silverLining = pow(max(dot(-rayDir, sunDir), 0.0), 5.0);
          float multipleScatter = (1.0 - sunTransmittance) * 0.18;
          float lighting = 0.16 + sunTransmittance * (0.54 + phase * 0.035) +
            multipleScatter + silverLining * phase * 0.045;
          vec3 sampleColor = sunColor * lighting;
          cloudRadiance += cloudTransmittance * alpha * sampleColor;
          cloudTransmittance *= exp(-sampleOptical);
        }
      }
      result = result * cloudTransmittance + cloudRadiance;
      gl_FragColor = vec4(result, source.a);
    }
  `,
};

/** Depth-aware aerial perspective plus an 8-step spherical volumetric cloud ray march. */
export class VolumetricFogPass {
  constructor(gtaoPass, camera) {
    this.camera = camera;
    this.pass = new ShaderPass(shader);
    this.pass.uniforms.tDepth.value = gtaoPass.depthTexture;
    this.pass.uniforms.uInverseProjection.value = camera.projectionMatrixInverse;
    this.pass.uniforms.uCameraWorld.value = camera.matrixWorld;
    this.pass.uniforms.uCameraPosition.value = camera.position;
    this.pass.uniforms.uSunDirection.value = new Vector3(0, 1, 0);
    this.pass.uniforms.uFogColor.value = new Color(0x557fa8);
    this.enabled = true;
    this.density = 0.00042;
    this.heightFalloff = 0.035;
    this.time = 0;
  }

  update(dt, camera, sunDirection, atmosphere = null) {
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
    if (atmosphere) {
      u.uCloudCoverage.value = atmosphere.cloudCoverage ?? 0.025;
      u.uCloudTime.value = atmosphere.time;
      u.uCloudInnerRadius.value = atmosphere.radius * 0.78;
      u.uCloudOuterRadius.value = atmosphere.radius * 0.90;
      u.uCloudSteps.value = window.innerWidth <= 900 ? 6 : 10;
    }
  }

  dispose() { this.pass.material.dispose(); }
}