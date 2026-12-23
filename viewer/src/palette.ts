// Taking the edit off a photo. A photo is a camera's taste and often somebody's: blacks lifted, greens pushed to yellow, the
// whole leant to orange. The world drawn from the same spot, in the light of the same hour, shows what the place itself would
// have given, so what lies between the two pictures is the edit.
//
// No pixel is asked for its twin, because things stand a little out of place and some are missing. Two pictures of one place
// hold much the same things, so their light and their colours should be spread alike: first the same steps from dark to bright,
// then the same middle and the same directions of colour. This finds the least change that turns the one spread into the other
// (the optimal transport between two bell curves). It never swaps one colour for another; it leans, turns a little and
// stretches, so grey stays near grey and no house turns mint because a tree stood there in the world.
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
function palette(world: number[][], photo: number[][]): [number, number, number, number][] {
  const w = spread(world), p = spread(photo), hold = (x: number, r: number) => Math.min(r, Math.max(-r, x));
  const half = of(w.cov, Math.sqrt), back = of(w.cov, (x) => 1 / Math.sqrt(x));
  const A = of(mul(back, mul(of(mul(half, mul(p.cov, half)), (x) => Math.sqrt(Math.max(x, 0))), back)), (x) => Math.min(1.5, Math.max(0.5, x)));
  // lightness stays, and the other two follow all three
  const T: M3 = [1, 0, 0, ...A.slice(3)], k = [0, 1, 2].map((r) => (r ? w.mid[r] + hold(p.mid[r] - w.mid[r], 0.12) - (T[r * 3] * w.mid[0] + T[r * 3 + 1] * w.mid[1] + T[r * 3 + 2] * w.mid[2]) : 0));
  const M = mul(flip(TO), mul(T, TO));
  return [0, 1, 2].map((r) => [M[r * 3], M[r * 3 + 1], M[r * 3 + 2], TO[r] * k[0] + TO[3 + r] * k[1] + TO[6 + r] * k[2]]) as [number, number, number, number][];
}

const bright = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const BANDS = 12;
/** Round the wheel of hues, from 0 at orange-red, and how strong a colour is: both read from what it has over grey. */
const wheel = (c: number[]): [number, number] => { const a = (c[0] - c[1]) * P, b = (c[0] + c[1] - 2 * c[2]) * Q; return [Math.atan2(b, a), Math.hypot(a, b)]; };
/** How much of each band of hues there is in a colour: only ever two neighbours. */
const bands = (h: number): [number, number, number] => { const x = ((h / (2 * Math.PI)) * BANDS + BANDS * 2) % BANDS, i = Math.floor(x); return [i % BANDS, (i + 1) % BANDS, x - i]; };

/**
 * What turns the photo's colours into the place's, from pixels of both, 0 to 1, that show the same sorts of things. With `locked` the
 * photo lies on the world line for line, and an editor's work on single hues can be found too: these leaves are yellow in the photo, and
 * in the place they are green.
 */
export function plain(photo: number[][], place: number[][], locked = false): (c: number[]) => number[] {
  if (photo.length < 200) return (c) => [...c];
  const [u, v] = [photo, place].map((px) => px.map(bright).sort((x, y) => x - y)), at = (a: number[], f: number) => a[Math.round((a.length - 1) * f)];
  // a step of the curve is never steeper than two nor flatter than a half, whatever the pictures say: no edit goes further and keeps a picture
  const from = [0], to = [0], hold = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
  for (const f of [0.03, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 0.96]) {
    const x = at(u, f), d = x - from[from.length - 1];
    if (d < 0.02) continue;
    to.push(hold(at(v, f), to[to.length - 1] + 0.5 * d, to[to.length - 1] + 2 * d)); from.push(x);
  }
  from.push(Math.max(1, from[from.length - 1] + 0.02)); to.push(Math.max(1, to[to.length - 1]));
  const curve = (y: number) => { let i = 1; while (i < from.length - 1 && from[i] < y) i++; return to[i - 1] + ((y - from[i - 1]) / (from[i] - from[i - 1])) * (to[i] - to[i - 1]); };
  const tone = (c: number[]) => { const y = bright(c) + 0.004, k = Math.min(3, curve(y) / y); return c.map((x) => x * k); };
  const M = palette(photo.map(tone), place);
  const whole = (c: number[]) => {
    const t = tone(c), y = bright(t), lean = Math.min(1, y / 0.12); // black stays black
    return M.map((m, i) => t[i] + (m[0] * t[0] + m[1] * t[1] + m[2] * t[2] + m[3] - t[i]) * lean);
  };
  // hue by hue: which way a band as a whole has to turn, and how much stronger or paler it is
  const sums = Array.from({ length: BANDS }, () => [0, 0, 0, 0, 0]);
  if (locked) photo.forEach((p, i) => {
    const [h, s] = wheel(whole(p)), [k, l] = wheel(place[i]);
    if (s < 0.03) return;
    const [a, b, f] = bands(h), off = k - h;
    for (const [band, w] of [[a, 1 - f], [b, f]]) { const q = sums[band]; q[0] += w; q[1] += w * s; q[2] += w * l * Math.cos(off); q[3] += w * l * Math.sin(off); }
  });
  const few = photo.length * 0.02, turns = sums.map(([n, s, x, y]) => {
    if (n < 1) return [0, 1];
    const sure = n / (n + few), to = Math.atan2(y, x), one = Math.hypot(x, y) / s; // how much they agree in where they turn
    return [hold(to, -0.8, 0.8) * sure * hold(one * 2, 0, 1), 1 + (hold(one, 0.65, 1.3) - 1) * sure];
  });
  return (c) => {
    const n = whole(c), [h, s] = wheel(n), [a, b, f] = bands(h), y = bright(n);
    const by = turns[a][0] * (1 - f) + turns[b][0] * f, k = (turns[a][1] * (1 - f) + turns[b][1] * f) * s, g = h + by;
    // back from the wheel to red, green and blue, as bright as before
    const u = k * Math.cos(g), v = k * Math.sin(g), out = [u * P + v * Q, -u * P + v * Q, -2 * Q * v], lift = y - bright(out);
    return out.map((x) => hold(x + lift, 0, 1));
  };
}
