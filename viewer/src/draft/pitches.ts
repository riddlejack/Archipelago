// THE LINES OF PLAYING FIELDS: tennis courts, basketball and soccer, football by the five yards. The map has a field's outline and mostly which game it is for,
// and one without lines is a bare patch of earth or a lawn. Sizes are those of the games' own rules; a field too small for them gets its lines as much smaller.
import { told, type Plot, type Shape } from './plot';
import { GROUND } from './roads-tar';

/** as in roads-paint.ts: a line from one point to another, how broad, its color (0: white), how worn at either end, on the ground; and how far along its line it begins */
type Row = (x0: number, z0: number, x1: number, z1: number) => void;
const FAR = 500, MOST = 60, TAU = Math.PI * 2;

/** The smallest box round an outline: its middle, its long way, and its length and breadth. */
function box(p: ArrayLike<number>): { x: number; z: number; ux: number; uz: number; L: number; W: number } | null {
  let best: ReturnType<typeof box> = null;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const l = Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]);
    if (l < 2) continue;
    const ux = (p[i] - p[j]) / l, uz = (p[i + 1] - p[j + 1]) / l;
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (let k = 0; k < p.length; k += 2) { const s = p[k] * ux + p[k + 1] * uz, t = p[k + 1] * ux - p[k] * uz; a = Math.min(a, s); b = Math.max(b, s); c = Math.min(c, t); d = Math.max(d, t); }
    if (best && (b - a) * (d - c) >= best.L * best.W) continue;
    const s = (a + b) / 2, t = (c + d) / 2, x = s * ux - t * uz, z = s * uz + t * ux;
    best = b - a >= d - c ? { x, z, ux, uz, L: b - a, W: d - c } : { x, z, ux: -uz, uz: ux, L: d - c, W: b - a };
  }
  return best;
}

/** What is drawn with: lengths along the field and across it from its middle, `k` times as large as told. */
const pen = (row: Row, x: number, z: number, ux: number, uz: number, k = 1) => {
  const at = (u: number, v: number): [number, number] => [x + (ux * u - uz * v) * k, z + (uz * u + ux * v) * k];
  const line = (a: number, b: number, c: number, d: number): void => { const n = Math.max(1, Math.ceil((Math.hypot(c - a, d - b) * k) / 12)); for (let i = 0; i < n; i++) row(...at(a + ((c - a) * i) / n, b + ((d - b) * i) / n), ...at(a + ((c - a) * (i + 1)) / n, b + ((d - b) * (i + 1)) / n)); };
  const arc = (u: number, v: number, r: number, from: number, to: number): void => { const n = Math.max(3, Math.ceil(((to - from) / TAU) * Math.min(36, 12 + r * k * 3))); for (let i = 0; i < n; i++) { const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n; row(...at(u + Math.cos(a) * r, v + Math.sin(a) * r), ...at(u + Math.cos(b) * r, v + Math.sin(b) * r)); } };
  return { line, arc, frame: (l: number, w: number): void => { line(-l, -w, l, -w); line(l, -w, l, w); line(l, w, -l, w); line(-l, w, -l, -w); } };
};
type Pen = ReturnType<typeof pen>;

function tennis({ line, frame }: Pen): void {
  frame(11.885, 5.485); line(-11.885, -4.115, 11.885, -4.115); line(-11.885, 4.115, 11.885, 4.115);
  line(-6.4, -4.115, -6.4, 4.115); line(6.4, -4.115, 6.4, 4.115); line(-6.4, 0, 6.4, 0);
}
function basketball({ line, arc, frame }: Pen): void {
  frame(14, 7.5); line(0, -7.5, 0, 7.5); arc(0, 0, 1.8, 0, TAU);
  for (const e of [-1, 1]) {
    line(14 * e, -2.45, 8.2 * e, -2.45); line(8.2 * e, -2.45, 8.2 * e, 2.45); line(8.2 * e, 2.45, 14 * e, 2.45);
    const turn = e > 0 ? Math.PI : 0, half = Math.PI / 2;
    arc(8.2 * e, 0, 1.8, turn - half, turn + half); arc(12.425 * e, 0, 6.75, turn - 1.36, turn + 1.36);
    for (const f of [-1, 1]) line(14 * e, 6.6 * f, 11 * e, 6.6 * f);
  }
}
/** `l`, `w`: half of its length and breadth. Below a certain size there are no boxes before the goals, only the middle and its circle. */
function soccer({ line, arc, frame }: Pen, l: number, w: number): void {
  const k = Math.min(1, l / 50, w / 32);
  frame(l, w); line(0, -w, 0, w); arc(0, 0, 9.15 * k, 0, TAU);
  for (const e of [-1, 1]) {
    for (const [deep, half] of k > 0.55 ? [[16.5, 20.15], [5.5, 9.16]] : [[9, 11]]) { const d = (l - deep * k) * e, h = half * k; line(l * e, -h, d, -h); line(d, -h, d, h); line(d, h, l * e, h); }
    if (k > 0.55) { const turn = e > 0 ? Math.PI : 0; arc((l - 11 * k) * e, 0, 9.15 * k, turn - 0.925, turn + 0.925); }
  }
}
function gridiron({ line, frame }: Pen): void {
  frame(54.86, 24.38);
  for (let i = -10; i <= 10; i++) line(i * 4.572, -24.38, i * 4.572, 24.38);
}

/** One court end to end, or as many as lie side by side, all played the same way. */
function tennisCourts({ x, z, ux, uz, L, W }: NonNullable<ReturnType<typeof box>>): { x: number; z: number; ux: number; uz: number; k: number }[] {
  const beside = L >= 30 && W >= 28 ? Math.max(1, Math.round(L / 17.5)) : 0, n = Math.min(8, beside || Math.max(1, Math.floor(W / 15))), k = Math.min(1, (beside ? W : L) / 27, (beside ? L : W) / n / 12.4);
  return Array.from({ length: n }, (_, i) => { const s = ((i + 0.5) / n - 0.5) * (beside ? L : W); return beside ? { x: x + ux * s, z: z + uz * s, ux: -uz, uz: ux, k } : { x: x - uz * s, z: z + ux * s, ux, uz, k }; });
}
/** The ground of one court in a field of several, for those who play on it: their net stands where its lines are. */
export function oneCourt(p: ArrayLike<number>, which: number): number[] | null {
  const b = box(p);
  if (!b || b.W < 13 || b.L < 26) return null;
  const all = tennisCourts(b), { x, z, ux, uz, k } = all[Math.floor(which * all.length) % all.length];
  return [[-15.6, -7.4], [15.6, -7.4], [15.6, 7.4], [-15.6, 7.4]].flatMap(([u, v]) => [x + (ux * u - uz * v) * k, z + (uz * u + ux * v) * k]);
}

/** Paint for the fields close enough to be walked to, in the rows that the roads' own is told in. */
export function pitches(plot: Plot, inside: (x: number, z: number) => boolean): number[] {
  const rows: number[] = [], done: { x: number; z: number; r: number }[] = [];
  const near = (plot.map.land_use ?? []).filter((q: Shape) => q.kind === 3 && q.props.class === 'pitch').map((q) => ({ q, b: box(q.p[0]) })).filter((f) => f.b && Math.max(Math.abs(f.b.x), Math.abs(f.b.z)) + f.b.L / 2 < FAR).sort((a, b) => Math.hypot(a.b!.x, a.b!.z) - Math.hypot(b.b!.x, b.b!.z));
  let left = MOST;
  for (const { q, b } of near) {
    const { x, z, ux, uz, L, W } = b!, game = String(told<Record<string, string>>(q.props, 'source_tags')?.sport ?? '');
    // (on a green for all games nobody has painted any; and one outline that is no box holds more than a field)
    let area = 0;
    for (let p = q.p[0], i = 0, j = p.length - 2; i < p.length; j = i, i += 2) area += p[j] * p[i + 1] - p[i] * p[j + 1];
    if (Math.abs(area) / 2 < 0.72 * L * W || done.some((d) => Math.hypot(d.x - x, d.z - z) < Math.min(d.r, W / 2)) || inside(x, z)) continue;
    const put = (broad: number, worn: number, x0: number, z0: number, x1: number, z1: number): void => { rows.push(x0, z0, x1, z1, broad, broad, 0, worn, worn, GROUND, GROUND, 0.01); };
    const with_ = (broad: number, worn: number): Row => (x0, z0, x1, z1) => put(broad, worn, x0, z0, x1, z1);
    if (/^tennis/.test(game) && W >= 13 && L >= 26) {
      for (const c of tennisCourts(b!)) { if (left-- <= 0) break; tennis(pen(with_(0.07, 0.25), c.x, c.z, c.ux, c.uz, c.k)); }
    } else if (/^basketball/.test(game) && W > 8 && L > 12) { const k = Math.min(1, (L - 1) / 28, (W - 1) / 15); if (k * 28 > 0.5 * L) basketball(pen(with_(0.06, 0.4), x, z, ux, uz, k)); left--; }
    else if (/^(soccer|futsal|five-a-side)/.test(game) && W > 14 && L > 24) { const rim = Math.min(4, W * 0.06); soccer(pen(with_(W > 40 ? 0.12 : 0.09, 0.35), x, z, ux, uz), Math.min(55, L / 2 - rim), Math.min(36, W / 2 - rim)); left--; }
    else if (/^american_football/.test(game) && L > 95 && W > 44) { gridiron(pen(with_(0.12, 0.35), x, z, ux, uz, Math.min(1, L / 112, W / 50))); left--; }
    else continue;
    done.push({ x, z, r: W / 2 });
    if (left <= 0) break;
  }
  return rows;
}
