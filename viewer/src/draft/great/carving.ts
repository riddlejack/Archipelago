// CARVING: the small things a sculptor adds when the masons are done. Each is made once about its own foot and set down many times:
//   carve(w, 'saint', look, F, u, y, o, size, variant?)      sets one on a wall's frame F: u along it, y up, o out; it looks out of the wall, toward the eye. `size` is in metres, of the unit told below.
//   carving(w, 'saint', look, variant?)                      gives the stamp, for w.put with a tilt or a stretch of its own.
// WHAT THERE IS, and what one unit of it is:
//   saint      a draped figure, stands on its feet at the origin, 1 = feet to crown (three of them: with a book, with a staff, a hand on the breast). On a parapet 2.2 to 3 m, in a niche 1.8 to 2.4.
//   angel      the same with wings, hands joined; 1 = feet to crown, the wings go a little over it.     trumpeter  an angel that blows a long trumpet to the right as one sees it (variant 1: to the left)
//   urn        a lidded urn on a foot, 1 high, 0.5 wide.         vase   the same with a flame out of its mouth, 1 high.          ball  on a neck and a small plinth, 1 high, 0.55 wide.
//   obelisk    on a cube with a ball on its tip, 1 high, 0.28 wide.       cone   a pine cone, 1 high.          fleuron  the Gothic flower on the tip of a gable or a pinnacle, 1 high, 0.62 wide.
//   crocket    a leaf that curls away from a slope: its back at the origin, grows along +y, stands 0.6 out of the wall (+o); tilt it by hand along a gable, or turn the frame for a spire's edge. 1 long.
//   cartouche  an oval shield in a scrolled frame, middle at the origin, 1 high, 0.86 wide, 0.2 deep.      garland  a swag between two bows, hung at y 0 from u -0.5 to 0.5, sags 0.3.
//   cherub     a child's head between two wings, 1 from tip to tip, middle at the origin.                  lion  a lion's mask, 1 high, middle at the origin.
//   keystone   a wedge that stands on y 0, 1 high, 0.62 wide above, 0.3 deep.          console  an S-shaped bracket under a slab: its top at y 0, 1 high downward, 0.62 out, 0.42 wide.          corbel  a plain one, 0.6 out, 0.6 wide.
//   latin greek orthodox      crosses that stand on y 0, 1 high.      rays  a Latin cross with a sheaf of rays about its middle.          star  a comet's star, 1 across, middle at the origin.
//   shell      the scallop in the round head of a niche: half round over y 0, 1 wide.
// And in one piece, to any measure:
//   volute(w, F, u, y, wide, high, side, front, back)   the big scroll beside the upper storey of a church front: stands on y with its upright edge at u, goes out to the right (side 1) or left (-1).
//   plate(w, F, outline, front, back)                   a flat cut-out with a thickness, for a gable's skyline. The outline runs counterclockwise as one sees it.
//   blob(w, x, y, z, rx, ry, rz, sides, rows)           an egg.            loft(w, rings)   a skin over rings of points, soft all over; the rings run from the bottom up, each from +x toward +z.
import { Face, mix, TAU, type Look, type P2, type P3, type Stamp, type Work } from './work';

export type Carved = 'saint' | 'angel' | 'trumpeter' | 'urn' | 'vase' | 'ball' | 'obelisk' | 'cone' | 'fleuron' | 'crocket' | 'cartouche' | 'garland' | 'cherub' | 'lion' | 'keystone' | 'console' | 'corbel' | 'latin' | 'greek' | 'orthodox' | 'rays' | 'star' | 'shell';
const SOUTH = new Face(0, 0, 1, 0), RAW = new Map<string, Stamp>(), DYED = new WeakMap<Work, Map<string, Stamp>>();

export function carving(w: Work, what: Carved, l: Look, variant = 0): Stamp {
  const raw = `${what}${variant % 3}${w.fine}`, key = `${raw}${l.of}${l.c}${l.size}`; let mine = DYED.get(w); if (!mine) DYED.set(w, (mine = new Map()));
  const had = mine.get(key); if (had) return had;
  let r = RAW.get(raw); if (!r) RAW.set(raw, (r = w.stamp((q) => make(q, what, variant % 3))));
  const d = w.use(l).dye(r); mine.set(key, d); return d;
}
export function carve(w: Work, what: Carved, l: Look, F: Face, u: number, y: number, o: number, size: number, variant = 0, tilt = 0): void { w.put(carving(w, what, l, variant), F, u, y, o, size, tilt); }

/** A skin over rings of as many points each, from the bottom up, every ring from +x toward +z. */
export function loft(w: Work, rings: readonly (readonly P3[])[], lid = true, closed = true): void {
  const n = rings[0].length, m = rings.length, nrm: P3[][] = rings.map((r) => r.map((): P3 => [0, 0, 0])), last = closed ? n : n - 1;
  const add = (i: number, j: number, v: P3): void => { const a = nrm[i][j]; nrm[i][j] = [a[0] + v[0], a[1] + v[1], a[2] + v[2]]; };
  for (let i = 0; i + 1 < m; i++) for (let j = 0; j < last; j++) { const k = (j + 1) % n, a = rings[i][j], b = rings[i][k], c = rings[i + 1][k], d = rings[i + 1][j], p = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], q = [d[0] - b[0], d[1] - b[1], d[2] - b[2]], v: P3 = [q[1] * p[2] - q[2] * p[1], q[2] * p[0] - q[0] * p[2], q[0] * p[1] - q[1] * p[0]]; add(i, j, v); add(i, k, v); add(i + 1, j, v); add(i + 1, k, v); }
  const id = rings.map((r, i) => r.map((p, j) => { const v = nrm[i][j], l = Math.hypot(v[0], v[1], v[2]) || 1; return w.v(p[0], p[1], p[2], v[0] / l, v[1] / l, v[2] / l); }));
  for (let i = 0; i + 1 < m; i++) for (let j = 0; j < last; j++) { const k = (j + 1) % n; w.tri(id[i][k], id[i][j], id[i + 1][j]); w.tri(id[i][k], id[i + 1][j], id[i + 1][k]); }
  if (lid && closed) w.flat([...rings[m - 1]].reverse());
}
export function blob(w: Work, x: number, y: number, z: number, rx: number, ry: number, rz: number, sides = 8, rows = 4): void {
  loft(w, Array.from({ length: rows + 1 }, (_, i) => { const b = -Math.PI / 2 + (Math.PI * i) / rows, c = Math.max(0.02, Math.cos(b)); return Array.from({ length: sides }, (_, j): P3 => { const a = (TAU * j) / sides; return [x + rx * c * Math.cos(a), y + ry * Math.sin(b), z + rz * c * Math.sin(a)]; }); }), false);
}
/** A flat cut-out with a thickness: its face at `front`, its edge back to `back`, and its back if one can get behind it. */
export function plate(w: Work, F: Face, out: readonly P2[], front: number, back: number, behind = false): void {
  w.wall(F, out, [], front); w.reveal(F, out, front, back, 0, true);
  if (behind) w.wall(new Face(F.x, F.z, -F.ux, -F.uz, F.y), out.map(([u, y]): P2 => [-u, y]), [], -back);
}
const limb = (w: Work, line: readonly P3[], r0: number, r1: number, n = 6): void => { // an arm, a tongue of flame: a tube that gets thinner
  const m = line.length; loft(w, line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(m - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l], h = Math.abs(d[2]) > 0.8 ? [1, 0, 0] : [0, 0, 1], k = h[0] * d[0] + h[1] * d[1] + h[2] * d[2], s = [h[0] - d[0] * k, h[1] - d[1] * k, h[2] - d[2] * k], sl = Math.hypot(s[0], s[1], s[2]) || 1, u = s.map((v) => v / sl), t = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], r = mix(r0, r1, i / (m - 1)); return Array.from({ length: n }, (_, j): P3 => { const e = -(TAU * j) / n, c = Math.cos(e) * r, q = Math.sin(e) * r; return [p[0] + u[0] * c + t[0] * q, p[1] + u[1] * c + t[1] * q, p[2] + u[2] * c + t[2] * q]; }); }));
};

/** The robe, the head, two arms. `v` which of the three. */
function figure(w: Work, v: number, wings: boolean, blow = 0): void {
  const n = [6, 9, 12][w.fine], m = v === 1 ? -1 : 1;
  // height, half width, half depth, shifted sidewise and forward, depth of the folds: weight on one leg, the other knee forward, the hips out and the shoulders back
  const R: number[][] = [[0, 0.16, 0.13, 0, 0.01, 0.034], [0.1, 0.142, 0.115, 0.004, 0.01, 0.034], [0.27, 0.132, 0.112, 0.012, 0.016, 0.03], [0.42, 0.138, 0.104, 0.02, 0.008, 0.022], [0.54, 0.128, 0.09, 0.018, 0, 0.014], [0.63, 0.115, 0.08, 0.008, 0, 0.008], [0.73, 0.133, 0.088, -0.004, 0.006, 0.006], [0.795, 0.128, 0.076, -0.008, 0, 0.003], [0.825, 0.07, 0.052, -0.008, 0, 0], [0.86, 0.034, 0.036, -0.006, 0.006, 0]];
  const rows = w.fine ? R : R.filter((_, i) => i % 2 === 0 || i === 9);
  loft(w, rows.map(([y, rx, rz, cx, cz, f]) => Array.from({ length: n }, (_, j): P3 => { const a = (TAU * j) / n + y * 0.35, knee = Math.exp(-(((y - 0.3) / 0.14) ** 2) - ((a - 1.15) / 0.5) ** 2) * 0.05, k = 1 + ((j % 2 ? -1 : 1) * f) / rx; return [cx * m + Math.cos(a) * rx * k, y, cz + Math.sin(a) * rz * k + knee]; })));
  // the mantle, thrown over one shoulder and gathered at the hip
  if (w.fine) limb(w, [[-0.115 * m, 0.79, 0.02], [-0.06 * m, 0.7, 0.088], [0.03 * m, 0.6, 0.1], [0.125 * m, 0.52, 0.06], [0.15 * m, 0.4, 0.03], [0.145 * m, 0.24, 0.04]], 0.034, 0.03, 6);
  blob(w, -0.006 * m, 0.925, 0.012, 0.05, 0.068, 0.058, w.fine ? 8 : 6, w.fine ? 5 : 3); blob(w, -0.006 * m, 0.945, -0.008, 0.06, 0.06, 0.062, w.fine ? 8 : 5, 3); if (v !== 2 && !wings) blob(w, -0.006 * m, 0.868, 0.045, 0.03, 0.05, 0.028, 6, 3);
  const arm = (s: number, elbow: P3, hand: P3): void => { limb(w, [[s * 0.112 - 0.006 * m, 0.775, 0], elbow, hand], 0.056, 0.032, w.fine > 1 ? 6 : 5); blob(w, hand[0], hand[1], hand[2], 0.026, 0.026, 0.026, 5, 2); };
  if (blow) { const s = blow; limb(w, [[0, 0.89, 0.07], [s * 0.2, 0.93, 0.17], [s * 0.42, 0.98, 0.27]], 0.011, 0.013, 5); limb(w, [[s * 0.42, 0.98, 0.27], [s * 0.47, 0.99, 0.294], [s * 0.5, 0.997, 0.308]], 0.016, 0.05, 7); arm(s, [s * 0.19, 0.73, 0.1], [s * 0.2, 0.925, 0.165]); arm(-s, [-s * 0.2, 0.63, 0.03], [-s * 0.1, 0.55, 0.13]); }
  else if (wings) { arm(1, [0.17, 0.64, 0.05], [0.018, 0.73, 0.135]); arm(-1, [-0.17, 0.64, 0.05], [-0.018, 0.735, 0.135]); }
  else if (v === 0) { arm(-1, [-0.18, 0.62, 0.02], [-0.1, 0.6, 0.13]); w.block(new Face(-0.09, 0.1, 1, 0.25), -0.035, 0.05, 0.55, 0.69, 0.06, 0.02); arm(1, [0.2, 0.66, 0.07], [0.2, 0.83, 0.16]); } // a book, and a hand lifted to speak
  else if (v === 1) { arm(-1, [-0.19, 0.65, 0.03], [-0.215, 0.69, 0.15]); w.tube([[-0.23, 0, 0.13], [-0.215, 1.12, 0.15]], 0.012, 5); blob(w, -0.214, 1.14, 0.15, 0.032, 0.04, 0.032, 5, 3); arm(1, [0.18, 0.62, 0.02], [0.08, 0.54, 0.12]); } // a staff
  else { arm(-1, [-0.18, 0.63, 0.04], [0.01, 0.7, 0.115]); arm(1, [0.2, 0.63, -0.01], [0.215, 0.49, 0.08]); } // a hand on the breast
  if (wings) for (const s of [-1, 1]) { // three tiers of feathers, each a leaf that overlaps the next
    const F = new Face(s * 0.05, -0.075, 1, s * 0.42), L: P2[] = [[0, 0.62], [0.1, 0.5], [0.2, 0.32], [0.3, 0.18], [0.36, 0.3], [0.38, 0.55], [0.35, 0.82], [0.27, 1.02], [0.17, 1.0], [0.08, 0.86], [0, 0.78]], q = L.map(([u, y]): P2 => [u * s, y]); if (s < 0) q.reverse();
    plate(w, F, q, 0.012, -0.012, true);
    if (w.fine > 1) for (let k = 0; k < 6; k++) { const t = k / 5; w.tube([F.at(s * mix(0.09, 0.3, t), mix(0.9, 0.97, t) - 0.1 * t * t, 0.012), F.at(s * mix(0.13, 0.355, t), mix(0.52, 0.33, t), 0.02)], 0.012, 4, false); }
  }
}
const turned = (w: Work, line: readonly P2[], n = [6, 8, 12][w.fine]): void => w.lathe(0, 0, 0, line, n, { flat: false }), plinth = (w: Work, r: number, h: number): void => w.prism([[-r, r], [r, r], [r, -r], [-r, -r]], 0, h);
const bars = (w: Work, all: readonly (readonly [number, number, number, number])[], d: number): void => { for (const [u0, u1, y0, y1] of all) { const p: P2[] = [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]; plate(w, SOUTH, p, d / 2, -d / 2, true); } };

function make(w: Work, what: Carved, v: number): void {
  const F = SOUTH, fine = w.fine, n = [6, 8, 12][fine];
  switch (what) {
    case 'saint': figure(w, v, false); break;
    case 'angel': figure(w, v, true); break;
    case 'trumpeter': figure(w, 0, true, v === 1 ? -1 : 1); break;
    case 'urn': case 'vase': {
      plinth(w, 0.15, 0.06); turned(w, [[0.13, 0.06], [0.13, 0.09], [0.06, 0.14], [0.055, 0.19], [0.09, 0.22], [0.2, 0.33], [0.245, 0.45], [0.24, 0.54], [0.17, 0.6], [0.15, 0.64], [0.21, 0.68], [0.21, 0.71], ...(what === 'urn' ? [[0.17, 0.74], [0.1, 0.83], [0.045, 0.87], [0.06, 0.92], [0.035, 0.97], [0, 1]] : [[0.12, 0.7]]) as P2[]]);
      if (what === 'vase') { limb(w, [[0, 0.68, 0], [0.03, 0.8, 0.02], [-0.025, 0.9, 0], [0.02, 1, 0]], 0.11, 0.008, 6); if (fine) for (let k = 0; k < 5; k++) { const a = (TAU * k) / 5, c = Math.cos(a), s = Math.sin(a); limb(w, [[c * 0.06, 0.68, s * 0.06], [c * 0.13, 0.76, s * 0.13], [c * 0.09, 0.83, s * 0.09], [c * 0.12, 0.9, s * 0.12]], 0.06, 0.006, 5); } }
      if (fine > 1) for (let k = 0; k < 8; k++) { const a = (TAU * k) / 8, c = Math.cos(a), s = Math.sin(a); w.tube([[c * 0.1, 0.225, s * 0.1], [c * 0.205, 0.33, s * 0.205], [c * 0.25, 0.44, s * 0.25]], 0.022, 5); }
      break; }
    case 'ball': plinth(w, 0.2, 0.12); turned(w, [[0.17, 0.12], [0.17, 0.17], [0.09, 0.24], [0.075, 0.4], [0.1, 0.42], [0.1, 0.45], ...Array.from({ length: 8 }, (_, i): P2 => { const b = -1.25 + (i * 2.82) / 7; return [Math.max(0, 0.275 * Math.cos(b)), 0.725 + 0.275 * Math.sin(b)]; })]); break;
    case 'obelisk': { plinth(w, 0.14, 0.05); w.prism([[-0.115, 0.115], [0.115, 0.115], [0.115, -0.115], [-0.115, -0.115]], 0.05, 0.2, false); w.course([[-0.115, 0.115], [0.115, 0.115], [0.115, -0.115], [-0.115, -0.115]], 0.2, [[0, 0], [0.025, 0.012], [0.025, 0.03], [-0.115, 0.03]]);
      for (const x of [-0.06, 0.06]) for (const z of [-0.06, 0.06]) blob(w, x, 0.25, z, 0.024, 0.024, 0.024, 5, 2); w.taper([[-0.085, 0.085], [0.085, 0.085], [0.085, -0.085], [-0.085, -0.085]], 0.265, [[-0.03, 0.03], [0.03, 0.03], [0.03, -0.03], [-0.03, -0.03]], 0.88); w.lid([[[-0.085, 0.085], [0.085, 0.085], [0.085, -0.085], [-0.085, -0.085]]], 0.265, false); w.taper([[-0.03, 0.03], [0.03, 0.03], [0.03, -0.03], [-0.03, -0.03]], 0.88, [0, 0], 0.91); blob(w, 0, 0.95, 0, 0.05, 0.05, 0.05, n, 4); break; }
    case 'cone': turned(w, [[0.17, 0], [0.17, 0.06], [0.08, 0.11], [0.08, 0.17], [0.2, 0.22], [0.27, 0.36], [0.27, 0.5], [0.22, 0.7], [0.13, 0.88], [0, 1]]); if (fine > 1) for (let i = 0; i < 4; i++) for (let k = 0; k < 9; k++) { const a = (TAU * (k + (i % 2) / 2)) / 9, r = [0.255, 0.275, 0.24, 0.17][i], y = 0.32 + i * 0.15; blob(w, Math.cos(a) * r, y, Math.sin(a) * r, 0.05, 0.06, 0.05, 4, 2); } break;
    case 'fleuron': { turned(w, [[0.075, 0], [0.06, 0.3], [0.1, 0.33], [0.1, 0.37], [0.055, 0.42], [0.05, 0.6], [0.09, 0.72], [0.1, 0.8], [0.05, 0.93], [0, 1]], fine > 1 ? 8 : 5);
      for (let k = 0; k < (fine ? 8 : 4); k++) { const lower = k < 4, a = (TAU * (k % 4)) / 4 + (lower ? 0 : 0) + TAU / 8, c = Math.cos(a), s = Math.sin(a), y = lower ? 0.42 : 0.64, r = lower ? 0.3 : 0.2; limb(w, [[c * 0.04, y - 0.04, s * 0.04], [c * r * 0.6, y + 0.02, s * r * 0.6], [c * r, y + 0.1, s * r], [c * r * 0.98, y + 0.17, s * r * 0.98], [c * r * 0.72, y + 0.16, s * r * 0.72]], 0.07, 0.045, 5); } break; }
    case 'crocket': limb(w, [[0, 0.02, -0.06], [0, 0.2, 0.12], [0, 0.42, 0.34], [0, 0.68, 0.46], [0, 0.86, 0.38], [0, 0.8, 0.26]], 0.17, 0.12, fine > 1 ? 6 : 4); if (fine > 1) for (const s of [-1, 1]) limb(w, [[s * 0.05, 0.1, 0.02], [s * 0.2, 0.32, 0.18], [s * 0.29, 0.5, 0.24], [s * 0.24, 0.58, 0.16]], 0.1, 0.05, 5); break;
    case 'cartouche': { const N = [10, 16, 24][fine], ring = (rx: number, ry: number, z: number): P3[] => Array.from({ length: N }, (_, j): P3 => { const a = (TAU * j) / N; return [rx * Math.cos(a), ry * Math.sin(a), z]; }), rows = [ring(0.33, 0.4, 0.05), ring(0.26, 0.32, 0.12), ring(0.15, 0.19, 0.17), ring(0.02, 0.03, 0.19)]; loft(w, rows.map((r) => [...r].reverse())); 
      const L = Array.from({ length: N }, (_, j): P2 => { const a = -(TAU * j) / N; return [0.33 * Math.cos(a), 0.4 * Math.sin(a)]; }); w.sweep(F, L, [[0.09, 0], [0.095, 0.07], [0.05, 0.13], [0, 0.11], [-0.02, 0.05]], true);
      if (fine) for (const s of [-1, 1]) { for (const [x, y, d] of [[0.3, 0.38, 1], [0.38, -0.12, -1], [0.17, -0.43, -1]]) limb(w, Array.from({ length: 7 }, (_, i): P3 => { const a = i * 0.85, r = 0.105 - i * 0.012; return [s * (x + r * Math.cos(a) - 0.03), y + d * r * Math.sin(a), 0.07 + i * 0.012]; }), 0.045, 0.03, 5); } 
      if (fine) for (let k = -2; k <= 2; k++) limb(w, [[k * 0.03, 0.4, 0.06], [k * 0.07, 0.49 - Math.abs(k) * 0.015, 0.12], [k * 0.095, 0.54 - Math.abs(k) * 0.03, 0.09]], 0.035, 0.015, 5); break; }
    case 'garland': { const N = [6, 10, 16][fine]; loft(w, Array.from({ length: N + 1 }, (_, i) => { const t = i / N, u = -0.5 + t, y = -0.3 * (1 - (2 * t - 1) ** 2), r = (0.032 + 0.05 * Math.sin(Math.PI * t)) * (i % 2 ? 1.18 : 0.88), sl = 0.3 * 4 * (2 * t - 1), l = Math.hypot(1, sl), k = fine ? 7 : 5; return Array.from({ length: k }, (_, j): P3 => { const a = (TAU * j) / k; const c = Math.cos(a) * r, q = Math.sin(a) * r; return [u - (sl / l) * c, y + c / l, 0.03 + q * 0.9]; }); }).reverse());
      if (fine > 1) for (let i = 1; i < 12; i++) { const t = i / 12, r = 0.05 + 0.05 * Math.sin(Math.PI * t); blob(w, -0.5 + t, -0.3 * (1 - (2 * t - 1) ** 2) + (i % 2 ? 0.02 : -0.03), r, 0.035, 0.035, 0.03, 5, 2); }
      for (const s of [-1, 1]) { blob(w, s * 0.5, 0, 0.04, 0.05, 0.05, 0.04, 6, 3); limb(w, [[s * 0.5, 0, 0.03], [s * 0.525, -0.16, 0.04], [s * 0.505, -0.34, 0.02]], 0.035, 0.028, 5); if (fine) for (const q of [-1, 1]) blob(w, s * 0.5 + q * 0.06, 0.035, 0.03, 0.045, 0.028, 0.02, 5, 2); } break; }
    case 'cherub': { blob(w, 0, 0.02, 0.12, 0.13, 0.16, 0.13, n, fine > 1 ? 6 : 4); if (fine) { for (const s of [-1, 1]) { blob(w, s * 0.055, -0.02, 0.215, 0.045, 0.04, 0.035, 5, 3); blob(w, s * 0.09, 0.12, 0.13, 0.07, 0.06, 0.09, 6, 3); } blob(w, 0, 0.165, 0.13, 0.08, 0.05, 0.1, 6, 3); blob(w, 0, 0.0, 0.25, 0.02, 0.025, 0.02, 5, 2); }
      for (const s of [-1, 1]) for (let k = 0; k < (fine ? 3 : 1); k++) { const q = [[0.08, 0.06 - k * 0.07], [0.3, 0.16 - k * 0.1], [0.5 - k * 0.1, 0.1 - k * 0.13], [0.34, -0.03 - k * 0.09], [0.1, -0.06 - k * 0.06]].map(([u, y]): P2 => [s * u, y]); plate(w, F, s > 0 ? q.reverse() : q, 0.09 - k * 0.025, 0); } break; }
    case 'lion': { loft(w, [[0.4, 0], [0.48, 0.05], [0.42, 0.14], [0.28, 0.2]].map(([r, z]) => Array.from({ length: fine ? 14 : 8 }, (_, j): P3 => { const a = -(TAU * j) / (fine ? 14 : 8), k = j % 2 ? 0.88 : 1.05; return [r * k * Math.cos(a), r * k * 1.05 * Math.sin(a), z]; }))); blob(w, 0, 0.06, 0.2, 0.22, 0.24, 0.12, n, 4); blob(w, 0, -0.08, 0.31, 0.12, 0.1, 0.12, 7, 3); blob(w, 0, 0.03, 0.34, 0.06, 0.12, 0.07, 6, 3); if (fine) for (const s of [-1, 1]) { blob(w, s * 0.11, 0.14, 0.29, 0.065, 0.035, 0.04, 5, 2); blob(w, s * 0.24, 0.3, 0.16, 0.07, 0.08, 0.05, 5, 3); } blob(w, 0, -0.24, 0.24, 0.09, 0.05, 0.08, 6, 2); break; }
    case 'keystone': { const p = (y: number, o: number, k: number): P3[] => { const h = mix(0.2, 0.31, y) * k; return [[-h, y, o], [h, y, o]]; }, line: [number, number][] = [[0, 0.12], [0.08, 0.2], [0.22, 0.17], [0.6, 0.2], [0.8, 0.27], [0.92, 0.3], [1, 0.3]]; for (let i = 0; i + 1 < line.length; i++) { const [a, b] = p(line[i][0], line[i][1], 1), [d, c] = p(line[i + 1][0], line[i + 1][1], 1); w.flat([a, b, c, d]); w.flat([[a[0], a[1], 0], a, d, [d[0], d[1], 0]]); w.flat([b, [b[0], b[1], 0], [c[0], c[1], 0], c]); } w.flat([[-0.2, 0, 0], [0.2, 0, 0], [0.2, 0, 0.12], [-0.2, 0, 0.12]]); w.flat([[-0.31, 1, 0.3], [0.31, 1, 0.3], [0.31, 1, 0], [-0.31, 1, 0]]); if (fine > 1) w.tube([[0, 0.12, 0.17], [0, 0.6, 0.2], [0, 0.85, 0.28]], 0.05, 5); break; }
    case 'console': case 'corbel': { const c = what === 'console', h = c ? 0.17 : 0.3; // told as a side view: how far out, how high
      const line: P2[] = c ? [[0, -1], [0.1, -0.99], [0.2, -0.93], [0.23, -0.83], [0.2, -0.74], [0.2, -0.62], [0.26, -0.5], [0.4, -0.42], [0.53, -0.33], [0.58, -0.22], [0.55, -0.12], [0.54, -0.1]] : [[0, -1], [0.18, -0.92], [0.36, -0.7], [0.46, -0.42], [0.5, -0.12]];
      const k = c ? -0.1 : -0.12; loft(w, line.map(([o, y]): P3[] => [[h, y, o], [-h, y, o]]), false, false); for (const s of [-1, 1]) { const q = [...line, [0, k] as P2].map(([o, y]): P3 => [s * h, y, o]); w.cap(s > 0 ? q.reverse() : q); if (c && fine > 1) for (const [o, y, r] of [[0.4, -0.23, 0.13], [0.115, -0.84, 0.085]]) for (const e of [1, 0.45]) loft(w, [[r * e, 0], [r * e * 0.72, 0.03 + 0.02 * (1 - e)]].map(([q, d]) => Array.from({ length: 9 }, (_, j): P3 => { const a = s * (TAU * j) / 9; return [s * (h + d), y + Math.sin(a) * q, o + Math.cos(a) * q]; }))); }
      w.block(F, -h - 0.04, h + 0.04, k, 0, c ? 0.62 : 0.6); break; }
    case 'latin': bars(w, [[-0.055, 0.055, 0, 1], [-0.32, -0.055, 0.6, 0.71], [0.055, 0.32, 0.6, 0.71]], 0.09); if (fine) for (const [x, y] of [[-0.33, 0.655], [0.33, 0.655], [0, 1]]) blob(w, x, y, 0, 0.075, 0.075, 0.06, 6, 3); break;
    case 'greek': bars(w, [[-0.09, 0.09, 0, 1], [-0.5, -0.09, 0.41, 0.59], [0.09, 0.5, 0.41, 0.59]], 0.12); break;
    case 'orthodox': bars(w, [[-0.035, 0.035, 0, 1], [-0.29, 0.29, 0.62, 0.69], [-0.14, 0.14, 0.8, 0.86]], 0.05); plate(w, F, [[-0.18, 0.36], [0.18, 0.24], [0.18, 0.305], [-0.18, 0.425]], 0.025, -0.025, true); break;
    case 'rays': bars(w, [[-0.045, 0.045, 0, 1], [-0.3, 0.3, 0.6, 0.69]], 0.07); for (let k = 0; k < (fine ? 20 : 8); k++) { const a = (TAU * (k + 0.5)) / (fine ? 20 : 8), r = k % 2 ? 0.24 : 0.33; const c = Math.cos(a), s = Math.sin(a), q = 0.02; plate(w, F, [[c * 0.05 - s * -q, 0.645 + s * 0.05 + c * -q], [c * r, 0.645 + s * r], [c * 0.05 + s * -q, 0.645 + s * 0.05 - c * -q]], 0.012, -0.012, true); } break;
    case 'star': plate(w, F, Array.from({ length: 16 }, (_, j): P2 => { const a = Math.PI / 2 + (TAU * j) / 16, r = j % 2 ? 0.17 : j % 4 ? 0.36 : 0.5; return [r * Math.cos(a), r * Math.sin(a)]; }), 0.04, -0.04, true); break;
    case 'shell': { const N = fine ? 9 : 5; for (let k = 0; k < N; k++) { const a0 = (Math.PI * k) / N, a1 = (Math.PI * (k + 1)) / N, am = (a0 + a1) / 2, p = (a: number, r: number, o: number): P3 => [Math.cos(a) * r, Math.sin(a) * r, o]; for (const [r0, o0, r1, o1] of [[0.05, 0.02, 0.3, 0], [0.3, 0, 0.5, 0.05]]) { w.flat([p(a0, r0, o0), p(a0, r1, o1), p(am, r1, o1 + 0.05), p(am, r0, o0 + 0.01)]); w.flat([p(am, r0, o0 + 0.01), p(am, r1, o1 + 0.05), p(a1, r1, o1), p(a1, r0, o0)]); } } blob(w, 0, 0.02, 0.05, 0.07, 0.06, 0.05, 6, 3); break; }
  }
}

/** The big scroll beside the upper storey of a front: stands on y, its upright edge at u, out to the right (side 1) or to the left (-1). Between front and back, so many metres from the wall. */
export function volute(w: Work, F: Face, u: number, y: number, wide: number, high: number, side: number, front: number, back: number): void {
  const least = Math.min(wide, high), r1 = Math.min(least * 0.27, wide * 0.36), r2 = Math.min(least * 0.13, wide * 0.17), N = [5, 8, 14][w.fine], c1: P2 = [wide - r1, r1 * 1.12], c2: P2 = [r2 * 1.05, high - r2 * 1.1], on = (c: P2, r: number, a: number): P2 => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
  // the hollow sweep: straight down from the small roll above, level out to the big one below
  const A = on(c2, r2, -0.2), B = on(c1, r1, Math.PI * 0.62), sweep = Array.from({ length: N + 1 }, (_, i): P2 => { const t = i / N, s = 1 - t, P: P2 = [A[0] - 0.02 * wide, mix(A[1], B[1], 0.62)], Q: P2 = [mix(A[0], B[0], 0.45), B[1] - r1 * 0.34]; return [s * s * s * A[0] + 3 * s * s * t * P[0] + 3 * s * t * t * Q[0] + t * t * t * B[0], s * s * s * A[1] + 3 * s * s * t * P[1] + 3 * s * t * t * Q[1] + t * t * t * B[1]]; });
  const big = Array.from({ length: N }, (_, i): P2 => on(c1, r1, Math.PI * (0.62 - (1.12 * (i + 1)) / N))), small = Array.from({ length: Math.ceil(N / 2) + 1 }, (_, i): P2 => on(c2, r2, Math.PI * 0.75 - (i * (Math.PI * 0.75 + 0.2)) / (Math.ceil(N / 2) + 1)));
  const M = (l: readonly P2[]): P2[] => l.map(([a, b]): P2 => [u + side * a, y + b]), top: P2[] = [[0, high - r2 * 0.6], ...small, ...sweep, ...big], outline: P2[] = [[0, 0], ...top, [wide - r1 * 0.6, 0]], q = M(outline); if (side > 0) q.reverse();
  plate(w, F, q, front, back, true);
  // the band that runs along its edge and rolls up at both ends
  const roll = (c: P2, r: number, a: number, d: number, turns: number): P2[] => Array.from({ length: N * 2 }, (_, i): P2 => { const t = i / (N * 2 - 1); return on(c, r * mix(1, 0.18, t), a + d * t * turns * TAU); }), e = Math.max(0.05, least * 0.05), h = Math.max(0.04, least * 0.035);
  const line = M([...roll([c2[0], c2[1]], r2 - e * 0.6, -0.2, 1, 1.25).reverse(), ...sweep.slice(1, -1).map(([a, b], i): P2 => { const p = sweep[i], s = sweep[i + 2], l = Math.hypot(s[0] - p[0], s[1] - p[1]) || 1; return [a + ((s[1] - p[1]) / l) * e * 0.6, b - ((s[0] - p[0]) / l) * e * 0.6]; }), ...roll(c1, r1 - e * 0.6, Math.PI * 0.62, -1, 1.7)]);
  const G = F.move(0, 0, front); w.sweep(G, line, [[e / 2, 0], [e / 2, h], [-e / 2, h], [-e / 2, 0]]);
  for (const [c, r] of [[c1, r1 * 0.2], [c2, r2 * 0.25]] as [P2, number][]) { const p = G.at(u + side * c[0], y + c[1], h * 0.6); blob(w, p[0], p[1], p[2], r, r, r, 7, 3); }
}
