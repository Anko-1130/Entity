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
