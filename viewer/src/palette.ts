// A photo's palette: not only how warm it is on the whole, but which way its colours part between light and shade.
//
// Two pictures of one place hold much the same things, so their colours should be spread alike: the same middle, and the
// same directions, the main one mostly running from what is lit to what is not. This finds the least change that turns
// the world's spread into the photo's (the optimal transport between two bell curves). It never swaps one colour for
// another; it leans, turns a little and stretches. How light or dark a thing is, is left alone: only its hue moves.
type M3 = number[]; // nine numbers, row by row

// along grey, along red against green, along yellow against blue
const G = 1 / Math.sqrt(3), P = 1 / Math.SQRT2, Q = 1 / Math.sqrt(6);
const TO: M3 = [G, G, G, P, -P, 0, Q, Q, -2 * Q];

const mul = (a: M3, b: M3): M3 => a.map((_, i) => { const r = Math.floor(i / 3) * 3, c = i % 3; return a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6]; });
const flip = (a: M3): M3 => [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];

/** f of a symmetric matrix, by way of its own directions (Jacobi's turns). */
function of(m: M3, f: (x: number) => number): M3 {
  let a = [...m], v: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let k = 0; k < 24; k++) {
    const [p, q] = [[0, 1], [0, 2], [1, 2]][k % 3], x = a[p * 3 + q];
    if (Math.abs(x) < 1e-12) continue;
    const t = 0.5 * Math.atan2(2 * x, a[q * 4] - a[p * 4]), c = Math.cos(t), s = Math.sin(t), r: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    r[p * 4] = r[q * 4] = c; r[p * 3 + q] = s; r[q * 3 + p] = -s;
    a = mul(flip(r), mul(a, r)); v = mul(v, r);
  }
  return mul(v, mul([f(a[0]), 0, 0, 0, f(a[4]), 0, 0, 0, f(a[8])], flip(v)));
}

function spread(px: number[][]): { mid: number[]; cov: M3 } {
  const mid = [0, 0, 0], cov = new Array<number>(9).fill(0);
  let lab = px.map((p) => [0, 1, 2].map((r) => TO[r * 3] * p[0] + TO[r * 3 + 1] * p[1] + TO[r * 3 + 2] * p[2]));
  // a red coat or a flag stands in one of the pictures only: what is oddest in hue has no say
  const mean = [1, 2].map((c) => lab.reduce((s, p) => s + p[c], 0) / lab.length), odd = (p: number[]) => Math.hypot(p[1] - mean[0], p[2] - mean[1]);
  const most = lab.map(odd).sort((x, y) => x - y)[Math.floor((lab.length - 1) * 0.92)];
  lab = lab.filter((p) => odd(p) <= most);
  for (const p of lab) for (let c = 0; c < 3; c++) mid[c] += p[c] / lab.length;
  for (const p of lab) for (let i = 0; i < 9; i++) cov[i] += ((p[Math.floor(i / 3)] - mid[Math.floor(i / 3)]) * (p[i % 3] - mid[i % 3])) / lab.length;
  for (let i = 0; i < 9; i += 4) cov[i] += 2e-4; // what hardly varies says little of how it should
  return { mid, cov };
}

/** Red, green and blue of the new colour, each out of all three of the old and a constant. */
export function palette(world: number[][], photo: number[][]): [number, number, number, number][] {
  const w = spread(world), p = spread(photo), hold = (x: number, r: number) => Math.min(r, Math.max(-r, x));
  const half = of(w.cov, Math.sqrt), back = of(w.cov, (x) => 1 / Math.sqrt(x));
  const A = of(mul(back, mul(of(mul(half, mul(p.cov, half)), (x) => Math.sqrt(Math.max(x, 0))), back)), (x) => Math.min(2.4, Math.max(0.7, x)));
  // lightness stays, and the other two follow all three
  const T: M3 = [1, 0, 0, ...A.slice(3)], k = [0, 1, 2].map((r) => (r ? w.mid[r] + hold(p.mid[r] - w.mid[r], 0.12) - (T[r * 3] * w.mid[0] + T[r * 3 + 1] * w.mid[1] + T[r * 3 + 2] * w.mid[2]) : 0));
  const M = mul(flip(TO), mul(T, TO));
  return [0, 1, 2].map((r) => [M[r * 3], M[r * 3 + 1], M[r * 3 + 2], TO[r] * k[0] + TO[3 + r] * k[1] + TO[6 + r] * k[2]]) as [number, number, number, number][];
}
