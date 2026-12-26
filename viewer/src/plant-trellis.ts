// A row of grapevines as they are trained nearly everywhere now: old stems a step apart, each tied to a wire at knee height, and over it a wall of leaves two hands thick, held upright between more wires
// and cut along its sides and its top by the tractor. One piece is LONG metres of a row, set end to end with the next: leaf by leaf near by, a few faces from far off.
import { mulberry } from './noise';
import { Plant, UP, V, dirOn, gauss, mixed, scale, type C3 } from './plant-body';
import { BARK, BERRY, LOBED, SOLID, STRIP, VINE, VINENET, VINEWALL, onSheet } from './plant-sheet';

/** metres of a row in one piece */
export const LONG = 5;
const THICK = 0.21, YELLOW: C3 = [.30, .235, .035], GREY: C3 = [.185, .165, .140]; // metres from the wires to the outer leaves; a post's old wood

export function trellised(seed: number, leaf: C3, H: number, fruit: C3 | null = null): Plant {
  const r = mulberry(seed), g = new Plant(), hx = LONG / 2, FOOT = 0.33 * H, wall = H - FOOT, p = new V(), q = new V(), k0 = seed * 1.3;
  g.clings = g.solid = g.trim = true;
  // every vine is a little fuller or thinner than the next, and where one ends the wall is thin
  const VINES = 5, full = Array.from({ length: VINES }, () => 0.82 + r() * 0.26), at = (x: number): number => { const v = ((x + hx) / LONG) * VINES - 0.5, i = Math.floor(v), t = v - i, a = full[(i + VINES) % VINES], b = full[(i + 1) % VINES]; return a + (b - a) * t * t * (3 - 2 * t); };
  const lumps = (x: number, y: number, s: number): number => Math.sin(x * 5.3 + k0 + s) * Math.sin(y * 4.7 + s * 2.1 + Math.sin(x * 2.9 + k0)) * 0.6 + Math.sin(x * 11.7 + y * 6.1 + k0 * 2 + s) * 0.4;
  // from far off: a body of leaves on its stems, a looser one round it, and the shade under them (Plant.shell has as many faces). Its sides bulge and its top waves, a hand's breadth: a board in the ground was a fence
  const bulge = [0, 1, 2, 3, 4].map((i) => (i % 4 ? (r() - 0.5) * 0.13 : 0)), wave = [0, 1, 2, 3, 4].map((i) => (i % 4 ? (r() - 0.6) * 0.14 : 0));
  const box = (rank: number, cell: number, out: number, dark: number): void => {
    g.group(rank, new V(0, FOOT, 0));
    const y0 = FOOT * (out > 1 ? 0.88 : 1.02), top = (i: number): number => H * (out > 1 ? 0.99 : 0.94) + wave[i], X = (i: number): number => -hx + (i * LONG) / 4;
    // (a drawing is a pace and a quarter of the wall and as high as that: a stretched one had leaves as long as an arm)
    const face = (c: [number, number, number][], n: InstanceType<typeof V>, w: number, t0: number, t1: number, lo: number, hi: number): void => {
      const flip = r() < 0.5 ? -1 : 1, v = c.map(([x, y, z], i) => g.vert(x, y, z, n, ...onSheet(cell, flip * (i === 1 || i === 2 ? w : -w), i < 2 ? t0 : t1), scale(leaf, dark * (0.94 + r() * 0.12)), -(i < 2 ? lo : hi)));
      g.tri(v[0], v[1], v[2], v[0], v[2], v[3]);
    };
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      const z = [i, i + 1].map((k) => s * (THICK * out + bulge[k] * (s > 0 ? 1 : -0.8)));
      face([[X(i), y0, z[0] * 0.75], [X(i + 1), y0, z[1] * 0.75], [X(i + 1), top(i + 1), z[1] * 0.85], [X(i), top(i), z[0] * 0.85]], new V((bulge[i] - bulge[i + 1]) * s, 0.4, s).normalize(), 0.96, 0.02, 0.97, 0.54, 0.94);
    }
    for (const s of [-1, 1]) { const z = THICK * out * 0.8; face([[s * hx, y0, -z], [s * hx, y0, z], [s * hx, top(0), z], [s * hx, top(0), -z]], new V(s, 0.6, 0).normalize(), 0.27, 0.02, 0.97, 0.52, 0.92); }
    for (let i = 0; i < 4; i++) { const z = THICK * out * 0.85; face([[X(i), top(i), -z], [X(i + 1), top(i + 1), -z], [X(i + 1), top(i + 1), z], [X(i), top(i), z]], UP, 0.96, 0.55, 0.80, 0.98, 0.98); }
  };
  box(-1, VINEWALL, 0.82, 1.06);
  box(-1.2, VINENET, 1.06, 1.18);
  g.group(-2, new V());
  const o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => g.vert(x * hx, 0, z * 0.62, UP, ...onSheet(STRIP, x, 0.5 + z * 0.5), [1, 1, 1], -1));
  g.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
  // sprays of leaves: those within, in the shade, and those of the outside that are the last to go
  const put = (x: number, y: number, z: number, s: number, rank: number, len: number, deep: number): void => {
    const way = new V((r() - 0.5) * 2.4, 0.9 - 1.5 * r(), s * 0.25).normalize(), n = new V((r() - 0.5) * 0.5, 0.45, s).normalize(), foot = p.set(x, Math.min(y, H - len * (0.12 + 0.36 * Math.abs(way.y))), z).addScaledVector(way, -len * 0.5).clone() /* (the tractor cuts its top level: sprays that stood out of it were cypresses) */, high = (y - FOOT) / wall;
    g.group(rank, foot);
    g.card(foot, way.clone().multiplyScalar(len), q.crossVectors(way, n).normalize().multiplyScalar(len * 0.5).clone(), VINE, n, scale(leaf, deep * 0.62, 0.04), (0.30 + 0.70 * high) * deep, scale(leaf, deep * (0.88 + r() * 0.26), (r() - 0.5) * 0.08), 0.6);
  };
  for (let i = 0; i < 90; i++) { const x = (((i * 0.618034) % 1) - 0.5) * LONG; put(x, FOOT + wall * (0.10 + 0.78 * ((i * 0.754878) % 1)), gauss(r) * 0.04, i & 1 ? 1 : -1, 0.004 + r() * 0.05, 0.36 + r() * 0.10, 0.62); }
  for (let i = 0; i < 250; i++) { const x = (((i * 0.618034 + 0.31) % 1) - 0.5) * LONG, last = i < 22 /* (these stay however far off: they are its outline) */, v = last && i % 3 ? 0.98 : (i * 0.754878 + 0.2) % 1, s = i & 1 ? 1 : -1; put(x, FOOT + wall * (0.08 + 0.86 * v), s * THICK * at(x) * (0.62 + 0.16 * lumps(x, v, s)), s, last ? 0.001 + i * 0.0001 : 0.004 + ((i * 0.569) % 1) ** 1.6 * 0.42, 0.27 + r() * 0.10, 0.80 + 0.30 * r()); }
  // and leaf by leaf, each held out from its shoot to the light
  const N = 1250;
  for (let i = 0; i < N; i++) {
    const x = (((i * 0.618034 + r() * 0.01) % 1) - 0.5) * LONG, top = i % 6 === 0, v = top ? 1 : (i * 0.754878 + 0.1) % 1, s = r() < 0.5 ? 1 : -1, bulge = lumps(x, v * 1.3, s);
    if (!top && bulge < -0.62 + 0.25 * r()) continue; // (here one sees in)
    const y = FOOT + wall * (top ? 0.95 + 0.06 * bulge + gauss(r) * 0.02 : v * 0.97) + gauss(r) * 0.015, z = top ? (r() - 0.5) * 1.5 * THICK * at(x) : s * (THICK * at(x) * (0.86 + 0.24 * bulge) * (v < 0.12 ? 0.7 + 2.5 * v : 1) + gauss(r) * 0.018);
    const out = new V((r() - 0.5) * 2.6, 0.25 - r() * 1.1, s * (0.35 + r() * 0.65)).normalize(), up = new V((r() - 0.5) * 0.6, top ? 1.1 : 0.62, s * (top ? 0.25 : 0.85)).add(dirOn(r).multiplyScalar(0.75)).normalize(), turned = r(), size = 0.118 * (0.68 + r() * 0.62) * (top ? 0.86 : 1);
    const lit = scale(turned < 0.035 ? mixed(leaf, YELLOW, 0.3 + 14 * turned) : top || r() < 0.12 ? mixed(leaf, [leaf[0] * 1.5, leaf[1] * 1.22, leaf[2]], 0.6) : leaf, 0.62 + 0.98 * r() ** 1.6, (r() - 0.5) * 0.12);
    p.set(x, y, z);
    g.group(0.05 + 0.945 * ((i * 0.38197) % 1), p);
    g.leaf(p.clone(), out, up, size, 0.5, LOBED, lit, top ? 1 : (0.30 + 0.66 * v) * (0.75 + 0.25 * r()), 0.30 + r() * 0.45, i % 3 ? 0.10 : 0.16 + r() * 0.22);
  }
  // shoots that have grown out of the top since the tractor last came by
  for (let i = 0; i < 16; i++) {
    const x = (((i * 0.618034 + 0.13) % 1) - 0.5) * LONG, l = 0.08 + 0.17 * r() ** 1.5, way = new V((r() - 0.5) * 0.7, 1, (r() - 0.5) * 0.7).normalize(), foot = new V(x, H * 0.96, (r() - 0.5) * 0.2), n = 3 + Math.round(l / 0.045), c = mixed(leaf, [leaf[0] * 1.7, leaf[1] * 1.3, leaf[2] * 1.1], 0.8);
    const held = 0.10 + r() * 0.35; // (it goes as a whole: a leaf by itself hung in the sky, and a shoot by itself was a bare rod)
    g.group(held, foot);
    g.limb([-0.1, l * 0.5, l].map((d) => foot.clone().addScaledVector(way, d)), [0.0034, 0.0026, 0.0014], 4, scale(c, 1.1), -0.95, SOLID);
    for (let j = 0; j < n; j++) { const t = (j + 1) / n, a = j * 3.1 + r(), a0 = foot.clone().addScaledVector(way, l * t); g.group(held, a0); g.leaf(a0, new V(Math.cos(a), 0.25, Math.sin(a)).normalize(), new V(-Math.cos(a) * 0.3, 1, -Math.sin(a) * 0.3).normalize(), 0.105 * (1.1 - 0.75 * t) * (0.8 + 0.35 * r()), 0.5, LOBED, scale(c, 0.85 + r() * 0.3), 1, 0.4, 0.1); }
  }
  // the old stems, their arms along the lowest wire, and canes going up into the leaves
  for (let v = 0; v < VINES; v++) {
    const x = ((v + 0.5) / VINES - 0.5) * LONG + (r() - 0.5) * 0.12, w = 0.020 + r() * 0.015, lean = (r() - 0.5) * 0.30, wood = scale([.112, .090, .072], 0.8 + r() * 0.4), tall = FOOT + 0.06, m = 7, turn = r() * 6.283, bends = 3 + 3.5 * r(), crook = 0.012 + 0.030 * r(); // (it winds; an elbow to every hand's breadth was a folded rule)
    const path = Array.from({ length: m + 1 }, (_, i) => { const t = i / m, b = Math.sin(t * Math.PI); return new V(x + lean * b + crook * b * Math.sin(t * bends + turn) + gauss(r) * 0.006 * b, -0.05 + (tall + 0.05) * t, crook * b * Math.sin(t * bends * 0.8 + turn * 2) + gauss(r) * 0.006 * b); });
    g.group(0, path[0]); // (what is left of it from a dozen paces on, three-sided and inside the other)
    g.limb([0, 2, 4, 6, m].map((i) => path[i]), [1.2, 0.8, 0.76, 1.0, 0.8].map((k) => w * k), 3, wood, -0.5, BARK);
    g.group(0.055, path[0]);
    g.limb(path, path.map((_, i) => w * [1.35, 1.0, 0.90, 1.0, 0.86, 0.96, 1.25, 0.9][i] * (0.86 + 0.28 * r())), 6, wood, -0.5, BARK, (_, j) => 0.75 + 0.45 * ((j * 0.618) % 1));
    for (const s of [-1, 1]) { const arm = [path[m], new V(x + s * 0.14, tall + 0.05, 0), new V(x + s * 0.34, tall + 0.03, 0.01), new V(x + s * 0.48, tall + 0.02, 0)]; g.group(0.03, path[m]); g.limb(arm, [w * 0.7, w * 0.6, w * 0.5, w * 0.35], 5, wood, -0.4, BARK); }
    for (let i = 0; i < 5; i++) { const a = new V(x + (r() - 0.5) * 0.9, tall + 0.03, 0), b = a.clone().add(new V((r() - 0.5) * 0.12, wall * (0.5 + r() * 0.35), (r() - 0.5) * 0.12)); g.group(0.12 + r() * 0.5, a); g.limb([a, a.clone().lerp(b, 0.5).add(new V(0.012, 0, 0.01)), b], [0.0058, 0.0048, 0.0032], 3, [.165, .120, .066], -0.35, SOLID); }
  }
  // the grapes hang where the leaves begin, a bunch or two to a shoot, half of them behind a leaf
  if (fruit) for (let i = 0; i < 18; i++) {
    const x = (((i * 0.618034 + 0.4) % 1) - 0.5) * LONG * 0.97, s = i & 1 ? 1 : -1, l = 0.10 + r() * 0.05, stalk = new V(x, FOOT + 0.03 + r() * 0.15, s * THICK * (0.75 + r() * 0.35)), ripe = scale(fruit, 0.8 + r() * 0.4, (r() - 0.5) * 0.12), first = 0.08 + 0.35 * r(), many = 78, out = new V(), a1 = new V(), a2 = new V();
    for (let k = 0; k < many; k++) { // (broad at its shoulders and pointed below, each grape pressed against the next. One is a round picture lit like a ball, turned outward)
      const t = (k + 0.5) / many, a = k * 2.39996, w = 0.036 * Math.min(1, t * 7) ** 0.5 * (1 - t) ** 0.55 * (0.9 + 0.2 * r()), e = 0.0072 * (0.88 + r() * 0.24), c = scale(ripe, 0.7 + r() * 0.6);
      out.set(Math.cos(a), t < 0.15 ? 0.8 : -0.25 - 0.5 * t, Math.sin(a)).normalize(); a1.crossVectors(UP, out).normalize(); a2.crossVectors(out, a1);
      const at = new V(stalk.x + Math.cos(a) * w, stalk.y - l * t, stalk.z + Math.sin(a) * w);
      if (k % 6 === 0) g.group(first + 0.35 * ((k * 0.618) % 1), at);
      const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, h]) => g.vert(at.x + (a1.x * u + a2.x * h) * e, at.y + (a1.y * u + a2.y * h) * e, at.z + (a1.z * u + a2.z * h) * e, out.clone().addScaledVector(a1, u * 0.7).addScaledVector(a2, h * 0.7).normalize(), ...onSheet(BERRY, u, 0.5 + h * 0.5), c, -(0.34 + 0.5 * (1 - t))));
      g.tri(v[0], v[1], v[2], v[0], v[2], v[3]);
    }
    const core = [stalk.clone().add(new V(0, 0.05, 0)), stalk.clone(), stalk.clone().add(new V(0, -l * 0.25, 0)), stalk.clone().add(new V(0, -l * 0.9, 0))];
    g.group(first, core[0]);
    g.limb(core, [0.0018, 0.012, 0.028, 0.006], 6, scale(ripe, 0.45), -0.3, SOLID); // (and dark between them)
  }
  // a post to every piece, and the wires
  const post = [new V(-hx, -0.08, 0), new V(-hx, H * 0.5, 0), new V(-hx, H * 1.01, 0)];
  g.group(0.001, post[0]);
  g.limb(post, [0.036, 0.034, 0.032], 4, scale(GREY, 0.85 + r() * 0.3), -0.7, BARK);
  for (const y of [FOOT + 0.05, FOOT + wall * 0.45, FOOT + wall * 0.8]) { g.group(0.3, new V(0, y, 0)); g.strap([new V(-hx, y, 0.03), new V(0, y - 0.012, 0.03), new V(hx, y, 0.03)], () => 0.0014, UP, () => [.30, .30, .31], () => -0.7); }
  return g.sized(H);
}
