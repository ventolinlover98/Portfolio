export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function clamp(value, min = 0, max = 1) {
  return Math.max(min, Math.min(value, max));
}

export function smoothstep(value) {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
}
