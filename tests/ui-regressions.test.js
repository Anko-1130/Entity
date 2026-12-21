import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Atmosphere imports the tested smoothstep helper before using it", async () => {
  const source = await read("../src/graphics/Atmosphere.js");
  assert.match(source, /import\s*\{\s*smoothstepCompat\s*\}\s*from\s*["']\.\.\/math\/smoothstep\.js["']/);
  assert.match(source, /smoothstepCompat\(-0\.24,\s*0\.08,\s*this\.sunDirection\.y\)/);
});

test("the wordmark has no decorative E glyph", async () => {
  const html = await read("../index.html");
  assert.doesNotMatch(html, /brand-glyph/);
  assert.match(html, /class="brand-name">ENTITY</);
});

test("static inspector IDs exist exactly once in the document", async () => {
  const html = await read("../index.html");
  const controller = await read("../src/ui/WorldInspector.ts");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, new Set(ids).size, "duplicate HTML id found");
  const required = [...controller.matchAll(/requireElement<[^>]+>\(["']([^"']+)["']\)/g)]
    .map((match) => match[1]);
  for (const id of new Set(required)) assert.ok(ids.includes(id), `missing #${id}`);
});

test("opening the mobile inspector re-enables its controls", async () => {
  const controller = await read("../src/ui/WorldInspector.ts");
  assert.match(controller, /scroll\.inert\s*=\s*!open/);
  assert.match(controller, /foot\.inert\s*=\s*!open/);
  assert.match(controller, /inspector-close[\s\S]*?toggleSheet\(false\)/);
});


test("volumetric fog initializes every vector uniform before frame updates", async () => {
  const source = await read("../src/graphics/VolumetricFogPass.js");
  assert.match(source, /import \{ Color, Vector3 \} from ["']three["']/);
  assert.match(source, /uSunDirection\.value = new Vector3\(0, 1, 0\)/);
  assert.match(source, /u\.uSunDirection\.value\.copy\(sunDirection\)/);
});


test("both procedural cloud fragment shaders close their main function", async () => {
  const source = await read("../src/graphics/Atmosphere.js");
  const low = source.match(/const CLOUD_FRAGMENT = \/\* glsl \*\/\x60([\s\S]*?)\x60;/)?.[1];
  const high = source.match(/const CLOUD_HIGH_FRAGMENT = \/\* glsl \*\/\x60([\s\S]*?)\x60;/)?.[1];
  assert.ok(low, "low cloud fragment shader must exist");
  assert.ok(high, "high cloud fragment shader must exist");
  assert.match(low, /gl_FragColor\s*=\s*vec4\([\s\S]*?\);\s*}\s*$/);
  assert.match(high, /gl_FragColor\s*=\s*vec4\([\s\S]*?\);\s*}\s*$/);
});
