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

1. Three.js physically based scene rendering into a `HalfFloatType` target with four-cascade practical CSM (2048² per cascade by default) and soft PCF shadows.
2. Real-time planar water reflection: a mirrored scene camera captures the full reflected view once per simulation frame, with the water plane excluded to prevent recursion.
3. GTAO with denoising for screen-space visibility and contact occlusion.
4. Aerial perspective plus an 8-step spherical-shell volumetric cloud integration using Beer-Lambert extinction, secondary sun-ray extinction and a low-order multiple-scattering approximation.
5. Multi-resolution Unreal-style Bloom.
6. One final `OutputPass` for ACES tone mapping and sRGB conversion.
7. Atmosphere-only GGX-prefiltered PMREM remains available for other metallic / clearcoat objects.

The pipeline is intentionally centralized. Do not add independent tone mapping or sRGB conversions to intermediate passes. The planar reflector is updated once per engine frame even though the composer and AO stages render the scene multiple times.

## Global illumination

`DynamicIrradianceGrid` uses Three.js r187's `LightProbeGridWebGL` addon. The addon captures probe cubemaps, projects them to L2 spherical harmonics on the GPU, stores them in a 3D atlas, and supports additional indirect-bounce passes. The engine schedules one probe update at a time and skips updates during detected CPU frame spikes.

The stock r187 `LightProbeGridWebGL` does **not** expose directional depth moments, probe relocation, or temporal hysteresis. GTAO contributes denoised near-field screen-space visibility/contact occlusion, but it is not a substitute for directional DDGI visibility and cannot prevent all off-screen light leaks. Probe updates are time-sliced and multi-bounce passes use a stable snapshot, but this is not per-probe temporal hysteresis. A full visibility-moment DDGI extension would require a custom probe bake and shader path; this implementation does not claim that feature is complete.

## Web interface

The site UI is plain HTML and CSS with a small vanilla TypeScript controller and no UI framework or runtime UI dependency. The charcoal glass HUD overlays the live canvas with a minimal FPS / frame-time readout, quick preset buttons, camera reset and UI-hide mode. Desktop uses a 320px right-side inspector; narrow viewports turn it into a touch-draggable bottom sheet. Inputs are pointer-isolated from the canvas, so sliders do not trigger camera orbit.

The atmosphere starts in **dusk** mode. Day, dusk and night presets change the actual sun vector, Rayleigh / Mie scattering, cloud settings, moon visibility, direct and hemispheric light, exposure, aerial perspective and bloom. Custom controls are available for sun height, cloud coverage, procedural cloud depth, mountain haze density, water reflection strength, GI intensity, exposure and bloom. PMREM is refreshed only when committing sky controls or switching presets; water roughness, clearcoat roughness and reflection intensity update directly while dragging. The sky remains a full-screen 3D sky dome behind the interface at all times; hiding the UI never hides or replaces the 3D viewport. Site typography is unified to high-contrast white.

The foreground sample uses a full-scene planar water reflector with an animated mirrored camera. It reflects the sky, sun, cloud shells, mountain silhouettes, scene props and moving objects from the reflected camera view, including objects outside the main camera's screen-space view. The water plane is hidden during its own reflection render to prevent recursion. Reflection capture updates once per simulation frame (not once per composer pass), at a fixed 1024px desktop / 640px mobile target, with multi-tap roughness spread, animated wave distortion and Schlick-style dielectric Fresnel. The water uses an artistic dielectric base tint rather than a full spectral water BRDF. The separate GGX PMREM remains event-driven for other reflective materials.

## ECS

`World` stores class-based components in compact maps and runs systems in priority order. Rendering objects are attached with `Renderable`, rather than being used as entity identity. Example components and a transform sync system are included.

## Atmosphere

The sky uses the r187 `Sky` addon for analytic Rayleigh/Mie scattering, with a stronger sunset color grade, solar aureole and blue-violet upper-sky transition. A separate shader adds stars and a galactic nebula band, and a moon mesh is provided.

The main camera's cloud view is now an 8-step spherical-shell volume integration in the post pass. It samples 3D procedural density, applies Beer-Lambert extinction, a sun/view phase approximation and warm twilight lighting. It is a real volume ray-march with Beer-Lambert extinction, secondary sun-ray attenuation and a low-order multiple-scattering approximation. It is not a high-sample spectral cloud solver and still trades sample count for real-time performance. The procedural two-shell cloud meshes are retained for the planar reflection and GGX environment capture.

## Design notes

- The engine never promises zero frame-time variance: GPU limits, scene complexity, browser scheduling and thermal throttling are external constraints.
- Expensive GI work is incremental and configurable; cubemap resolution, volume dimensions, bounce count and per-probe interval are exposed in `DynamicIrradianceGrid`.
- Keep render-target allocations persistent and dispose them with the owning subsystem.
- Treat intermediate color as linear HDR. Only the final output stage should perform display conversion.
