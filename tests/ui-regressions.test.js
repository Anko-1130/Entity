import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("the page is an editor workspace, not an atmosphere showcase", async () => {
  const html = await read("../index.html");
  assert.match(html, /class="workspace"/);
  assert.match(html, /id="scene-panel"/);
  assert.match(html, /id="viewport-host"/);
  assert.match(html, /id="inspector-panel"/);
  assert.match(html, /id="asset-dock"/);
  assert.match(html, /id="scene-mode-enter"/);
  assert.match(html, /id="scene-settings-toggle"/);
  assert.match(html, /id="scene-editor-return"/);
  assert.doesNotMatch(html, /CURRENT ATMOSPHERE|Ember Twilight|Golden hour/);
});

test("all editor controller element references exist exactly once", async () => {
  const html = await read("../index.html");
  const controller = await read("../src/ui/EditorUI.ts");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, new Set(ids).size, "duplicate HTML id found");
  const required = [...controller.matchAll(/element<[^>]+>\(["']([^"']+)["']\)/g)]
    .map((match) => match[1]);
  for (const id of new Set(required)) assert.ok(ids.includes(id), `missing #${id}`);
});

test("the editor exposes real creation and transform tools", async () => {
  const html = await read("../index.html");
  const controller = await read("../src/ui/EditorUI.ts");
  const source = await read("../src/main.js");
  for (const id of ["create-box", "create-sphere", "create-plane"]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /data-tool="translate"/);
  assert.match(html, /data-tool="rotate"/);
  assert.match(html, /data-tool="scale"/);
  assert.match(controller, /this\.editor\.transform\.attach\(object\)/);
  assert.match(source, /raycaster\.intersectObjects\(objects, false\)/);
  assert.match(source, /ui\.selectObject\(hit\?\.object \?\? null\)/);
  assert.match(source, /new TransformControls\(engine\.camera, canvas\)/);
});

test("time-of-day cloud ratios and continuous sky remain intentional", async () => {
  const atmosphere = await read("../src/graphics/Atmosphere.js");
  const volume = await read("../src/graphics/VolumetricFogPass.js");
  assert.match(atmosphere, /day:\{[^}]*clouds:0\.18/);
  assert.match(atmosphere, /dusk:\{[^}]*clouds:0\.12/);
  assert.match(atmosphere, /night:\{[^}]*clouds:0\.02/);
  assert.match(volume, /uCloudDensity: \{ value: 0\.00055 \}/);
  assert.match(volume, /float threshold = 0\.78 - uCloudCoverage \* 0\.18/);
  assert.match(atmosphere, /Below the astronomical horizon there is no ground mesh/);
  assert.match(atmosphere, /clamp\(alpha, 0\.0, 0\.97\)/);
});

test("night sky renders a dense magnitude-tier starfield and saturated blue-silver galaxy", async () => {
  const source = await read("../src/graphics/Atmosphere.js");
  assert.match(source, /vec3 galacticNormal = normalize\(vec3\(0\.55, -0\.60, 0\.58\)\)/);
  assert.match(source, /float galacticBand = exp/);
  assert.match(source, /vec3 cell = d \* 292\.0/);
  assert.match(source, /approximately 60k faint stars/);
  assert.match(source, /float backgroundStars = step\(0\.925, seed\)/);
  assert.match(source, /float distantEmission = distantCloud \* distantMask/);
  assert.match(source, /vec3 ionizedCyan = vec3\(0\.035, 0\.42, 0\.78\)/);
  assert.match(source, /vec3 paleSilver = vec3\(0\.30, 0\.48, 0\.72\)/);
  assert.match(source, /float mag4 = step\(0\.994, magnitudeSeed\)/);
  assert.match(source, /float mag3 = step\(0\.9983, magnitudeSeed\)/);
  assert.match(source, /float mag2 = step\(0\.99972, magnitudeSeed\)/);
  assert.match(source, /float mag1 = step\(0\.999975, magnitudeSeed\)/);
  assert.match(source, /float mag0 = step\(0\.999997, magnitudeSeed\)/);
  assert.match(source, /arcticCyan = vec3\(0\.025, 0\.30, 0\.70\)/);
  assert.match(source, /silverCloud = vec3\(0\.20, 0\.36, 0\.60\)/);
  assert.match(source, /galacticEmission = clamp/);
  assert.match(source, /uGalaxyIntensity/);
});

test("renderer follows the central viewport element, not full-window dimensions", async () => {
  const renderer = await read("../src/graphics/Renderer.js");
  const engine = await read("../src/Engine.js");
  assert.match(renderer, /canvas\.clientWidth/);
  assert.match(renderer, /new ResizeObserver/);
  assert.match(renderer, /this\._resizeObserver\?\.observe\(canvas\.parentElement \?\? canvas\)/);
  assert.match(engine, /canvas\.clientWidth/);
});

test("solar and bloom defaults stay restrained", async () => {
  const atmosphere = await read("../src/graphics/Atmosphere.js");
  const renderer = await read("../src/graphics/Renderer.js");
  assert.match(atmosphere, /core = exp\([^;]+\) \* 0\.16/);
  assert.match(renderer, /new UnrealBloomPass\(size, 0\.12, 0\.48, 1\.42\)/);
});
