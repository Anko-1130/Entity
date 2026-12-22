import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("editor startup does not create a demo landscape or decorative foreground", async () => {
  const source = await read("../src/main.js");
  assert.doesNotMatch(source, /Reflector|TorusKnotGeometry|CylinderGeometry|ShapeGeometry|addMountainLayer|PointLight/);
  assert.doesNotMatch(source, /createWaterReflector|centerpiece|platform/);
  assert.match(source, /new EditorUI\(engine, controls/);
});

test("editor provides a real two-scale grid isolated to the viewport helper layer", async () => {
  const source = await read("../src/main.js");
  assert.match(source, /new PlaneGeometry\(600, 600, 1, 1\)/);
  assert.match(source, /float minor = gridLine\(worldXZ\)/);
  assert.match(source, /float major = gridLine\(worldXZ \/ 10\.0\)/);
  assert.match(source, /distanceFade = 1\.0 - smoothstep\(38\.0, 260\.0/);
  assert.match(source, /gridSurface\.layers\.set\(31\)/);
  assert.match(source, /engine\.camera\.layers\.enable\(31\)/);
  const controller = await read("../src/ui/EditorUI.ts");
  assert.match(controller, /this\.editor\.grid\.visible = !this\.editor\.grid\.visible/);
  assert.match(controller, /aria-pressed", String\(this\.editor\.grid\.visible\)/);
});

test("the editor object creation callback creates real mesh primitives", async () => {
  const source = await read("../src/main.js");
  assert.match(source, /new BoxGeometry\(1, 1, 1\)/);
  assert.match(source, /new SphereGeometry\(0\.5, 48, 32\)/);
  assert.match(source, /new PlaneGeometry\(4, 4, 1, 1\)/);
  assert.match(source, /engine\.add\(mesh\)/);
});

test("selection, transform gizmo and property inspector are connected", async () => {
  const controller = await read("../src/ui/EditorUI.ts");
  const bootstrap = await read("../src/main.js");
  assert.match(bootstrap, /raycaster\.intersectObjects\(objects, false\)/);
  assert.match(bootstrap, /ui\.selectObject\(hit\?\.object \?\? null\)/);
  assert.match(controller, /this\.editor\.transform\.attach\(object\)/);
  assert.match(controller, /setMode\(mode\)/);
  assert.match(controller, /data-transform/);
  assert.match(controller, /applyObjectTransform/);
});

test("the inspector does not include atmosphere promo cards or water showcase controls", async () => {
  const html = await read("../index.html");
  assert.doesNotMatch(html, /CURRENT ATMOSPHERE|Ember Twilight|water-reflection|water-roughness/);
  assert.match(html, /data-inspector-tab="environment"/);
  assert.match(html, /data-inspector-tab="object"/);
  assert.match(html, /data-inspector-tab="render"/);
});
