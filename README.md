# ENTITY — 3D Game Engine and World Editor

ENTITY is a graphics-first 3D game-engine foundation using Three.js r187 and WebGL2. The browser application is a world editor, not a pre-built scenery showcase.

## Run

- Node.js 20+
- A browser with WebGL2 and `EXT_color_buffer_float`

```bash
npm install
npm run dev
```

Validation commands:

```bash
npm run check
npm run typecheck
npm test
npm run build
npm run test:browser
```

## Editor

The editor starts with an empty scene. Its workspace is organized into a scene hierarchy, a resizable 3D viewport, an inspector, and a project/console dock.

Current interactive editor functions:

- Create box, sphere and plane primitives.
- Select created meshes from the viewport or scene hierarchy.
- Translate, rotate and scale a selected object with transform gizmos and keyboard shortcuts.
- Edit object name, transform values, base color and roughness.
- Toggle the two-scale construction grid from the toolbar or with `G`.
- Adjust time of day, solar height, cloud coverage, cloud depth, stars, galactic emission, GI, exposure, atmospheric perspective and bloom.

The construction grid and transform gizmos are editor-only helpers on a separate camera layer. They do not belong to the game scene or the environment-probe capture. Render-target sizes, camera aspect and post-processing targets follow the actual viewport element rather than the browser window.

The project dock currently provides an empty asset view and a runtime console view. Full asset import, animation timelines, terrain tools, physics authoring, scripting panels, packaging and build pipelines remain future engine work and are not represented as finished features.

## Rendering

The renderer uses a centralized linear-HDR pipeline:

1. Half-float HDR scene rendering with four-cascade CSM and soft PCF shadows.
2. GTAO with denoising for screen-space visibility and contact occlusion.
3. Depth-aware aerial perspective and a low-density spherical-shell cloud integration.
4. Multi-resolution bloom.
5. One final OutputPass for ACES tone mapping and sRGB conversion.

The sky combines analytic Rayleigh/Mie scattering, a full-sphere background grade, a deterministic all-sky star distribution and a warped galactic great-circle band with nebular gas, filaments and dust lanes. Below-horizon directions retain a deep atmospheric gradient in the empty editor scene rather than exposing a black background. Default cloud coverage is intentionally sparse; cloud density and coverage remain adjustable.

## Global illumination

`DynamicIrradianceGrid` uses Three.js r187's `LightProbeGridWebGL` addon. It captures probe cubemaps, projects them to L2 spherical harmonics, stores them in a 3D atlas and supports additional indirect-bounce passes. Probe updates are time-sliced.

The stock r187 addon does not expose directional depth moments, probe relocation or temporal hysteresis. GTAO is not a substitute for directional DDGI visibility. Those limitations remain explicit.

## Compatibility

WebGL2 is currently the only renderer backend. WebGL1 and WebGPU backends are not implemented. Physical-device tests for Android 9, iOS 12, Windows 10 and macOS Mojave remain outstanding; Chromium CI success is not evidence of support on those devices.

## CI

GitHub Actions runs JavaScript syntax checks, TypeScript checks, Node regression tests, a production build, and Chromium WebGL2 browser tests for editor creation, transforms, responsive panels, environment presets and console errors. QA screenshots are retained as workflow artifacts.
