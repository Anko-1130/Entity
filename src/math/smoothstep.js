/** GLSL-compatible smoothstep for CPU-side atmosphere controls. */
export function smoothstepCompat(edge0, edge1, value) {
  if (![edge0, edge1, value].every(Number.isFinite)) {
    throw new TypeError("smoothstepCompat expects finite numeric arguments");
  }
  if (edge0 >= edge1) {
    throw new RangeError("smoothstepCompat requires edge0 < edge1");
  }
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
