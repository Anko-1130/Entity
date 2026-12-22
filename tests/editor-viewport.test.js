import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("the editor starts as an empty world instead of a prebuilt showcase", async () => {
  const source = await read("../src/main.js");
  assert.match(source, /import \{ GridHelper, Group, Vector3 \} from ["']three["']/);
  assert.match(source, /engine\.add\(gridGroup\)/);
  assert.doesNotMatch(source, /Reflector|TorusKnotGeometry|CylinderGeometry|ShapeGeometry|addMountainLayer|PointLight/);
  assert.doesNotMatch(source, /createWaterReflector|const centerpiece|const platform/);
});

test("the editor grid is a viewport-only aid with separate major and minor scales", async () => {
  const source = await read("../src/main.js");
  assert.match(source, /new GridHelper\(600, 600/);
  assert.match(source, /new GridHelper\(600, 60/);
  assert.match(source, /gridGroup\.add\(minorGrid, majorGrid\)/);
  assert.match(source, /gridGroup\.traverse\(\(helper\) => helper\.layers\.set\(31\)\)/);
  assert.match(source, /engine\.camera\.layers\.enable\(31\)/);
  assert.match(source, /new WorldInspector\(engine, controls, \{ grid: gridGroup \}\)/);
});

test("grid visibility has both an accessible button and a G shortcut", async () => {
  const html = await read("../index.html");
  const controller = await read("../src/ui/WorldInspector.ts");
  assert.match(html, /id="grid-toggle"[^>]*aria-pressed="true"/);
  assert.match(controller, /this\.editorView\.grid\.visible = visible/);
  assert.match(controller, /gridToggle\.setAttribute\("aria-pressed", String\(visible\)\)/);
  assert.match(controller, /event\.code === "KeyG"[\s\S]*?gridToggle\.click\(\)/);
});

test("the environment inspector exposes star and Milky Way controls, not water controls", async () => {
  const html = await read("../index.html");
  const controller = await read("../src/ui/WorldInspector.ts");
  assert.match(html, /id="star-intensity" data-setting="stars"/);
  assert.match(html, /id="galaxy-intensity" data-setting="galaxy"/);
  assert.doesNotMatch(html, /water-reflection|water-roughness|山並みの霞/);
  assert.match(controller, /setStarIntensity\(value\)/);
  assert.match(controller, /setGalaxyIntensity\(value\)/);
});

test("the Milky Way is a spherical great-circle band with all-sky stars", async () => {
  const source = await read("../src/graphics/Atmosphere.js");
  assert.match(source, /vec3 galacticNormal = normalize\(vec3\(0\.0, 0\.96, -0\.29\)\)/);
  assert.match(source, /float galacticBand = exp/);
  assert.match(source, /vec3 cell = d \* 285\.0/);
  assert.match(source, /float star = step\(0\.987, seed\)\s*\* starShape/);
  assert.match(source, /uGalaxyIntensity/);
});

test("sun aureole energy and baseline bloom are intentionally restrained", async () => {
  const atmosphere = await read("../src/graphics/Atmosphere.js");
  const renderer = await read("../src/graphics/Renderer.js");
  assert.match(atmosphere, /core = exp\([^;]+\) \* 0\.16/);
  assert.match(renderer, /new UnrealBloomPass\(size, 0\.12, 0\.48, 1\.42\)/);
});
