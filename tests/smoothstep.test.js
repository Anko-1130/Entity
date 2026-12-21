import test from "node:test";
import assert from "node:assert/strict";
import { smoothstepCompat } from "../src/math/smoothstep.js";

test("smoothstepCompat clamps below and above its edges", () => {
  assert.equal(smoothstepCompat(0, 1, -4), 0);
  assert.equal(smoothstepCompat(0, 1, 4), 1);
});

test("smoothstepCompat matches GLSL cubic interpolation", () => {
  assert.equal(smoothstepCompat(0, 1, 0), 0);
  assert.equal(smoothstepCompat(0, 1, 0.5), 0.5);
  assert.equal(smoothstepCompat(0, 1, 1), 1);
  assert.ok(Math.abs(smoothstepCompat(-0.24, 0.08, -0.08) - 0.5) < 1e-12);
});

test("smoothstepCompat rejects invalid numeric ranges", () => {
  assert.throws(() => smoothstepCompat(1, 1, 0.5), RangeError);
  assert.throws(() => smoothstepCompat(2, 1, 0.5), RangeError);
  assert.throws(() => smoothstepCompat(0, 1, Number.NaN), TypeError);
});
