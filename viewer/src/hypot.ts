// Math.hypot, quicker. Two thousand places ask it for a distance, some of them millions of times while a world opens, and the browser's own is
// a call out of the compiled code that takes ten times as long as the sum. Here the same steps are written out as Chrome has them (scaled by
// the largest, and with three numbers what the sum loses carried along), so the answer is the same to the last bit (tests/hypot.mjs). In a
// browser that rounds in another order it is Chrome's answer from now on. Import it before anything else, in the page and in every worker.
const own = Math.hypot;

function hypot(a: number, b: number, c: number): number {
  const n = arguments.length;
  if (n === 2) {
    const p = a < 0 ? -a : a, q = b < 0 ? -b : b, m = p > q ? p : q;
    if (m === 0) return p + q + 0;
    const u = p / m, v = q / m, r = Math.sqrt(u * u + v * v) * m;
    return r === r ? r : own(a, b); // (something endless, or no number)
  }
  if (n === 3) {
    const p = a < 0 ? -a : a, q = b < 0 ? -b : b, r = c < 0 ? -c : c;
    let m = p > q ? p : q;
    if (r > m) m = r;
    if (m === 0) return p + q + r + 0;
    const u = p / m, v = q / m, w = r / m, uu = u * u, vv = v * v, two = uu + vv, lost = two - uu - vv, d = Math.sqrt(two + (w * w - lost)) * m;
    return d === d ? d : own(a, b, c);
  }
  // eslint-disable-next-line prefer-rest-params
  return own.apply(Math, arguments as unknown as number[]);
}
Math.hypot = hypot as typeof Math.hypot;
export {};
