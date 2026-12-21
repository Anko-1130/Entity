# ENTITY — WebGL2 Game Engine / World Editor

ENTITY is a graphics-first 3D game-engine foundation built on Three.js r187. The repository contains the engine runtime, rendering pipeline, atmosphere system, lightweight ECS, and a browser-based world-editor viewport. WebGL2 is the current renderer target; WebGPU and WebGL1 backends are not implemented.

## Run locally

- Node.js 20 or newer
- A browser with WebGL2 and `EXT_color_buffer_float`

```bash
npm install
npm run dev
```

```bash
npm run check
npm run typecheck
npm test
npm run build
npm run test:browser
```

## Editor viewport

The editor deliberately opens an **empty world**. It does not ship with a decorative landscape, pedestal, water plane, pillars, or sample meshes. The initial view is an editing workspace for building a game world, not a finished scene presented as a demo.

The sky remains present independently of editor UI visibility. The viewport contains a two-scale construction grid: minor lines for placement and stronger major lines for spatial reading. The grid is a non-physical editor aid and can be toggled from the top toolbar or with `G`. Orbit, pan, zoom, and keyboard camera navigation are supported. The environment inspector exposes atmosphere, cloud, starfield, galaxy, GI, exposure and bloom controls.

## Graphics pipeline

All scene color is kept in a centralized linear-HDR pipeline:

1. Three.js scene rendering into a `HalfFloatType` target with four-cascade practical CSM and soft PCF shadows.
2. GTAO with denoising for screen-space visibility and contact occlusion.
3. Aerial perspective plus a 6-step mobile / 10-step desktop spherical-shell volumetric cloud integration using Beer-Lambert extinction, secondary sun-ray extinction and a low-order multiple-scattering approximation.
4. Multi-resolution Unreal-style Bloom with a deliberately high threshold to avoid washing out the solar disc and stars.
5. One final `OutputPass` for ACES tone mapping and sRGB conversion.

Do not add independent tone mapping or sRGB conversions to intermediate passes. Keep render-target allocations persistent and dispose them with the owning subsystem.

## Atmosphere and sky

The atmosphere uses the r187 `Sky` addon for analytic Rayleigh/Mie scattering, with a separate controlled color grade for the horizon and upper-sky transition. The sun aureole is intentionally restrained; direct solar brightness is not meant to obscure the viewport.

The star shader distributes deterministic stars over the entire celestial sphere, rather than restricting them to a single band. A warped galactic great-circle band crosses the sky and combines broad nebular gas, fine filaments, colored emission and darker dust lanes. Stars and galaxy brightness are adjustable independently. The night preset reveals the full field while daylight fades it naturally.

Clouds are rendered in the main view by a depth-aware volumetric pass. It samples procedural 3D density, applies Beer-Lambert extinction, view/sun phase lighting, secondary sun-ray attenuation and a low-order multiple-scattering approximation. It is not a high-sample spectral cloud solver and trades sample count for real-time performance.

## Global illumination

`DynamicIrradianceGrid` uses Three.js r187's `LightProbeGridWebGL` addon. The addon captures probe cubemaps, projects them to L2 spherical harmonics on the GPU, stores them in a 3D atlas, and supports additional indirect-bounce passes. The engine schedules one probe update at a time and skips updates during detected CPU frame spikes.

The stock r187 `LightProbeGridWebGL` does **not** expose directional depth moments, probe relocation, or temporal hysteresis. GTAO contributes denoised near-field screen-space visibility/contact occlusion, but it is not a substitute for directional DDGI visibility and cannot prevent all off-screen light leaks. This implementation does not claim those missing features are complete.

## Runtime and validation

The UI is plain HTML/CSS with a small vanilla TypeScript controller. Desktop uses a right-side environment inspector; narrow viewports use a touch-operated bottom sheet. The browser smoke suite starts the production build in Chromium, requests a WebGL2 context, exercises environment presets and the mobile inspector, toggles the editor grid, and fails on browser exceptions or console errors.

CI runs JavaScript syntax checks, TypeScript checks, Node regression tests, the production build, and the Chromium browser smoke suite.
