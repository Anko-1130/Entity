# Entity Engine — WebGL2 / Three.js r187

A personal, graphics-first 3D engine base. WebGL2 is the only renderer target; there is deliberately no WebGL1/WebGPU compatibility layer.

## Run

- Node.js 20 or newer
- A browser with WebGL2 and `EXT_color_buffer_float`

```bash
npm install
npm run dev
```

```bash
npm run build
npm run check
```

## Graphics pipeline

The engine has one linear-HDR pipeline:

1. Three.js physically based scene rendering into a `HalfFloatType` target.
2. Four-cascade practical CSM (2048² per cascade by default; configurable) with cascade fade and soft PCF shadows.
3. GTAO with denoising for screen-space visibility and contact occlusion.
4. Short depth-aware height-fog integration for aerial perspective.
5. Multi-resolution Unreal-style Bloom.
6. One final `OutputPass` for ACES tone mapping and sRGB conversion.
7. Atmosphere-only GGX-prefiltered PMREM, captured once for stable metal / clearcoat reflections; call `engine.refreshEnvironment()` after major sun or sky changes.

The pipeline is intentionally centralized. Do not add independent tone mapping or sRGB conversions to intermediate passes.

## Global illumination

`DynamicIrradianceGrid` uses Three.js r187's `LightProbeGridWebGL` addon. The addon captures probe cubemaps, projects them to L2 spherical harmonics on the GPU, stores them in a 3D atlas, and supports additional indirect-bounce passes. The engine schedules one probe update at a time and skips updates during detected CPU frame spikes.

The stock r187 `LightProbeGridWebGL` does **not** expose directional depth moments, probe relocation, or temporal hysteresis. GTAO contributes denoised near-field screen-space visibility/contact occlusion, but it is not a substitute for directional DDGI visibility and cannot prevent all off-screen light leaks. Probe updates are time-sliced and multi-bounce passes use a stable snapshot, but this is not per-probe temporal hysteresis. A full visibility-moment DDGI extension would require a custom probe bake and shader path; this implementation does not claim that feature is complete.

## Web interface

The site UI is plain HTML and CSS with a small vanilla TypeScript controller and no UI framework or runtime UI dependency. The charcoal glass HUD overlays the live canvas with a minimal FPS / frame-time readout, quick preset buttons, camera reset and UI-hide mode. Desktop uses a 320px right-side inspector; narrow viewports turn it into a touch-draggable bottom sheet. Inputs are pointer-isolated from the canvas, so sliders do not trigger camera orbit.

The atmosphere starts in **dusk** mode. Day, dusk and night presets change the actual sun vector, Rayleigh / Mie scattering, cloud settings, moon visibility, direct and hemispheric light, exposure, aerial perspective and bloom. Custom controls are available for sun height, cloud coverage, procedural cloud depth, mountain haze density, water reflection strength, GI intensity, exposure and bloom. PMREM is refreshed only when committing sky controls or switching presets; water roughness, clearcoat roughness and reflection intensity update directly while dragging. The sky remains a full-screen 3D sky dome throughout every preset.

The foreground sample uses a clear-coated water surface (IOR 1.333) with animated multi-frequency vertex displacement / normal gradients, physically based dielectric and clearcoat Fresnel, and adjustable GGX reflection strength / roughness. The reflection capture includes the sky grade, solar aureole, both cloud shells, moon, galaxy and cloned mountain silhouettes; the reflective water plane is deliberately excluded to avoid recursive feedback. Captures use a 384px cube input and are refreshed after preset or committed sky changes, not every frame. The dusk / night palette intentionally balances physically based lighting with more designed, illustration-like color composition.

## ECS

`World` stores class-based components in compact maps and runs systems in priority order. Rendering objects are attached with `Renderable`, rather than being used as entity identity. Example components and a transform sync system are included.

## Atmosphere

The sky uses the r187 `Sky` addon for analytic Rayleigh/Mie scattering and its procedural cloud layer. A separate low-cost procedural shader adds stars and a galactic nebula band. A directional sun vector drives the sky and CSM, and a moon mesh is provided.

The fog pass is a fixed-step, depth-aware height fog / aerial perspective effect. It is not a full-resolution physically simulated cloud-volume solver.

## Design notes

- The engine never promises zero frame-time variance: GPU limits, scene complexity, browser scheduling and thermal throttling are external constraints.
- Expensive GI work is incremental and configurable; cubemap resolution, volume dimensions, bounce count and per-probe interval are exposed in `DynamicIrradianceGrid`.
- Keep render-target allocations persistent and dispose them with the owning subsystem.
- Treat intermediate color as linear HDR. Only the final output stage should perform display conversion.
