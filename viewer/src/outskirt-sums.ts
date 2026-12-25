// The streets of a town past its near ring, from their lines (photocopy/outskirts.py): how far every spot lies from the nearest carriageway's edge.
// One byte every two metres; between those it runs straight, so an edge is a clean line at any angle.

/** what a town's second ring says of its streets: `runs`, how many corners each has and its width; `corners`, x and z of each from the ring's middle; both in steps of `step` metres */
export interface StreetsDoc { step: number; runs: string; corners: string; /** a byte each: 0 both ways, 1 along the line, 2 against it, 3 (WALK) a path between the houses, and four for every step from a back street to a motorway */ uses?: string }

/** how many squares of the sheet go into one of the ring's, each way */
export const TIMES = 4;
/** metres that one step of a byte stands for, and the byte right at the edge: less is on the tar */
export const FINE = 0.125, EDGE = 104;
/** metres past the edge from which on nobody asks how far */
export const ASKED = 6;
/** how wide a sidewalk is where only the streets' lines are known, metres */
export const SIDEWALK = 2.8;
/** what `uses` says of a line that is walked and not driven */
export const WALK = 3;

/** `n` squares each way over `half` metres to each side of the middle; 255: no street near. A path lies as far from tar as makes all of it, and no more, a sidewalk. */
export function streetSheet({ runs, corners, uses, step, n, half }: { runs: Uint16Array; corners: Int16Array; uses?: Uint8Array | null; step: number; n: number; half: number }): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(n * n).fill(255), cell = (2 * half) / n, k = step / cell, far = (ASKED + 2 * cell) / cell;
  for (let r = 0, at = 0; r + 1 < runs.length; at += runs[r], r += 2) {
    const w = (runs[r + 1] * k) / 2 - (uses?.[r / 2] === WALK ? SIDEWALK / cell : 0), reach = w + far, scale = cell / FINE;
    for (let q = at; q + 1 < at + runs[r]; q++) {
      const ax = (corners[2 * q] * step + half) / cell - 0.5, ay = (corners[2 * q + 1] * step + half) / cell - 0.5;
      const ux = (corners[2 * q + 2] - corners[2 * q]) * k, uy = (corners[2 * q + 3] - corners[2 * q + 1]) * k, long2 = ux * ux + uy * uy;
      if (long2 < 1e-9) continue;
      const long = Math.sqrt(long2);
      for (let j = Math.max(0, Math.ceil(Math.min(ay, ay + uy) - reach)), j1 = Math.min(n - 1, Math.floor(Math.max(ay, ay + uy) + reach)); j <= j1; j++) {
        // of a row, only what lies within reach of the line, and not the whole box round a street that runs aslant
        const y = j - ay;
        let lo = Math.min(ax, ax + ux) - reach, hi = Math.max(ax, ax + ux) + reach;
        if (Math.abs(uy) > 1e-6) {
          const mid = ax + (y / uy) * ux, side = (reach * long) / Math.abs(uy);
          lo = Math.max(lo, mid - side); hi = Math.min(hi, mid + side);
        }
        for (let i = Math.max(0, Math.ceil(lo)), i1 = Math.min(n - 1, Math.floor(hi)); i <= i1; i++) {
          const x = i - ax, t = Math.min(1, Math.max(0, (x * ux + y * uy) / long2)), dx = x - t * ux, dy = y - t * uy;
          const v = Math.round((Math.sqrt(dx * dx + dy * dy) - w) * scale) + EDGE, o = j * n + i;
          if (v < out[o]) out[o] = v < 0 ? 0 : v;
        }
      }
    }
  }
  return out;
}
