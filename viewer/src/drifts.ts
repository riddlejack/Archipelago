// Smooth noise over the ground for work done on the page, the same wherever it is asked.
const lattice = (i: number, j: number, s: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise over the ground, 0 to 1. */
export function drifts(x: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  return (lattice(i, j, s) * (1 - u) + lattice(i + 1, j, s) * u) * (1 - v) + (lattice(i, j + 1, s) * (1 - u) + lattice(i + 1, j + 1, s) * u) * v;
}
