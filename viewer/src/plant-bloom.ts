// Wild flowers, each with the leaves it is known by. Grown in metres, a small stand or one clump at a time.
import type * as THREE from 'three/webgpu';
import { mulberry } from './noise';
import { GOLDEN, Plant, UP, V, bend, dirOn, gauss, mixed, petal, scale, type C3 } from './plant-body';
import { type Grown } from './plant-bush';
import type { Bloom } from './plant-grow';
import { ARROW, BRACTS, CORYMB, DAISY, FROND, HEADS, HEATH, LANCE, LUPINE, PALMATE, PANICLE, PEA, PEAS, PETALS, RACEME, SOLID, SPIRE, TREFOIL, WOOL, onSheet } from './plant-sheet';

type P3 = THREE.Vector3;
/** how large one flower of each is, metres, where the builder says nothing sensible */
const SIZE: Record<string, number> = { lupine: 0.016, paintbrush: 0.05, balsamroot: 0.085, foxglove: 0.045, bell: 0.022, cotton: 0.038, iris: 0.085, lily: 0.095, aster: 0.030, tulip: 0.058, everlasting: 0.012, fireweed: 0.028, goldenrod: 0.007, clover: 0.022, mossy: 0.03, scabious: 0.024 };
export const FLOWERS = Object.keys(SIZE);
const GREEN: C3 = [.062, .098, .030], GREY: C3 = [.135, .150, .100], DEEP: C3 = [.040, .075, .022];

export function wildflower(b: Bloom, seed: number): Grown {
  const r = mulberry(seed), g = new Plant(), H = Math.max(0.05, b.h[0] + (b.h[1] - b.h[0]) * 0.6), usual = SIZE[b.form], S = Math.min(usual * 1.8, Math.max(usual * 0.6, b.size || usual));
  const hue = petal(b.colour);
  const flat = (a: number) => new V(Math.cos(a), 0, Math.sin(a)), tint = (c: C3, k = 0.18) => scale(c, 1 - k + r() * 2 * k, (r() - 0.5) * 0.12);
  let wide = 0.1;
  const spot = (i: number, n: number, R: number) => { const a = i * GOLDEN + r() * 0.8, q = n > 1 ? Math.sqrt((i + 0.4) / n) * R : 0; wide = Math.max(wide, q); return new V(Math.cos(a) * q, -0.01, Math.sin(a) * q); };
  const stem = (foot: P3, top: P3, thick: number, c: C3, rank: number, kink = 0.02): P3[] => { const p = bend(r, foot, top, 4, kink * foot.distanceTo(top)); g.group(rank, foot); g.limb(p, [1, 0.95, 0.88, 0.8, 0.7].map((k) => thick * k), 3, scale(c, 1.7), -0.95, SOLID); return p; }; // round and thin, so lit through more than its colour says
  const along = (p: P3[], t: number) => { const k = Math.min(p.length - 1.001, Math.max(0, t * (p.length - 1))); return p[Math.floor(k)].clone().lerp(p[Math.floor(k) + 1], k % 1); };
  /** a leaf on an arched path */
  const leaf = (at: P3, a: number, len: number, half: number, rise: number, droop: number, c: C3, rank: number, cell = LANCE, segs = 2) => {
    const d = flat(a), path = Array.from({ length: segs + 1 }, (_, i) => { const t = i / segs; return at.clone().addScaledVector(d, len * t * Math.cos(rise)).add(new V(0, len * (t * Math.sin(rise) - droop * t * t), 0)); });
    g.group(rank, at);
    g.strap(path, () => half, new V(-d.z, (r() - 0.5) * 0.3, d.x).normalize(), (t) => scale(c, 0.78 + 0.32 * t), (t) => 0.5 + 0.5 * t, cell);
    wide = Math.max(wide, Math.hypot(path[segs].x, path[segs].z) * 0.8);
  };
  /** a drawing on two or three crossed cards along an axis */
  const crossed = (at: P3, ax: P3, half: number, cell: number, c: C3, n: number, rank: number, foot = c, base = 0.8) => {
    const x = new V(1, 0.1, 0).cross(ax).normalize(), z = ax.clone().normalize().cross(x), a0 = r() * 3.14;
    for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 3.1416, w = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)); g.group(rank + i * 0.12, at); g.card(at, ax, w.multiplyScalar(half), cell, w.clone().cross(ax).normalize().add(dirOn(r).multiplyScalar(0.3)).addScaledVector(UP, 0.4).normalize(), foot, 0.95, c, base); }
  };
  /** a flower seen face on: rays about an eye, tipped to `up` */
  const daisy = (c: P3, up: P3, rad: number, n: number, col: C3, eye: C3, rank: number) => {
    const x = new V(1, 0, 0.01).cross(up).normalize(), z = up.clone().cross(x);
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + (r() - 0.5) * 0.12, d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), l = rad * (0.9 + r() * 0.15), sag = (r() - 0.6) * 0.22; g.group(rank, c); g.card(c.clone().addScaledVector(d, rad * 0.16), d.clone().addScaledVector(up, sag).multiplyScalar(l * 0.86), up.clone().cross(d).multiplyScalar(l * 0.34), LANCE, up.clone().addScaledVector(d, -0.2).normalize(), scale(col, 0.72), 0.95, tint(col, 0.10), 1); }
    g.group(rank, c);
    g.card(c.clone().addScaledVector(x, -rad * 0.26).addScaledVector(up, rad * 0.07), x.clone().multiplyScalar(rad * 0.52), z.clone().multiplyScalar(rad * 0.26), HEADS, up, eye, 0.95, eye, 1);
  };
  /** a bell on a bent stalk, open below and flared at its lip */
  const bell = (at: P3, way: P3, len: number, rad: number, c: C3, rank: number, sides = 6) => {
    const x = new V(0.3, 0.1, 1).cross(way).normalize(), z = way.clone().cross(x);
    g.group(rank, at);
    let last: number[] | null = null;
    for (const [t, q, k] of [[0, 0.30, 0.8], [0.18, 0.72, 0.95], [0.72, 0.86, 1], [1, 1.18, 1.2]]) {
      const row: number[] = Array.from({ length: sides }, (_, s) => { const a = (s / sides) * 6.283, n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), p = at.clone().addScaledVector(way, len * (t + (t === 1 ? (s & 1) * 0.10 : 0))).addScaledVector(n, rad * q); return g.vert(p.x, p.y, p.z, n.clone().addScaledVector(UP, 0.35).normalize(), ...onSheet(SOLID, 0, 0.5), scale(c, k), 0.75); });
      if (last) for (let s = 0; s < sides; s++) { const e = (s + 1) % sides; g.tri(last[s], last[e], row[s], last[e], row[e], row[s]); }
      last = row;
    }
  };
  /** the bell of a foxglove on its short stalk: `d` is away from the stem, `nod` how far it hangs below the level. Open ones show their pale throat */
  const glove = (at: P3, d: P3, len: number, rad: number, nod: number, c: C3, open: boolean, rank: number) => {
    const side = new V(-d.z, 0, d.x), sides = open ? 8 : 5, N = open ? [[0, 0.34, 0.80], [0.16, 0.62, 1.12], [0.48, 1.0, 1.0], [0.84, 1.02, 0.94], [1, 1.32, 1.16]] : [[0, 0.4, 0.7], [0.45, 1, 1], [1, 0.35, 1.05]], q = at.clone(), way = new V(), up = new V(), last: number[][] = [];
    const ring = (p: P3, R: number, col: C3, mouth: number, occ: number, inward = 1) => Array.from({ length: sides }, (_, s) => {
      const a = (s / sides) * 6.283, x = Math.cos(a), y = Math.sin(a), nn = side.clone().multiplyScalar(x).addScaledVector(up, y), v = p.clone().addScaledVector(nn, R).addScaledVector(way, mouth * len * (0.09 * Math.max(0, -y) ** 2 - 0.05 * Math.max(0, y) + 0.035 * Math.cos(a * 4)));
      return g.vert(v.x, v.y, v.z, nn.multiplyScalar(inward).addScaledVector(UP, 0.25).normalize(), ...onSheet(SOLID, 0, 0.5), scale(col, 1 + 0.16 * y - (inward < 0 ? 0.1 : 0)), occ);
    });
    const join = (A: number[], B: number[]) => { for (let s = 0; s < sides; s++) { const e = (s + 1) % sides; g.tri(A[s], A[e], B[s], A[e], B[e], B[s]); } };
    g.group(rank, at);
    N.forEach(([t, R, k], i) => {
      const e = nod * (0.45 + 0.75 * t), step = i ? (t - N[i - 1][0]) * len : 0;
      way.copy(d).multiplyScalar(Math.cos(e)).addScaledVector(UP, -Math.sin(e)); up.copy(d).multiplyScalar(Math.sin(e)).addScaledVector(UP, Math.cos(e));
      q.addScaledVector(way, step);
      last.push(ring(q, rad * R, i ? scale(c, k) : mixed(GREEN, c, 0.25), t === 1 && open ? 1 : 0, 0.8));
      if (i) join(last[i - 1], last[i]);
    });
    if (!open) return;
    const pale = mixed(c, [.66, .58, .62], 0.62), lip = ring(q, rad * 1.27, pale, 1, 0.7, -1), waist = ring(q.clone().addScaledVector(way, -len * 0.17), rad * 0.93, scale(pale, 0.85), 0, 0.45, -1), throat = ring(q.clone().addScaledVector(way, -len * 0.45), rad * 0.72, scale(mixed(c, [.10, .02, .06], 0.55), 0.6), 0, 0.15, -1);
    join(throat, waist); join(waist, lip);
  };
  /** petals of a cup or a trumpet: `n` straps that go up by `rise` and turn out at their ends by `curl` */
  const petals = (c: P3, up: P3, n: number, len: number, half: number, rise: number, curl: number, col: C3, rank: number, turn = 0, inner = scale(col, 0.7)) => {
    const x = new V(1, 0, 0.01).cross(up).normalize(), z = up.clone().cross(x);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + turn, d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), side = up.clone().cross(d), path = [c.clone()];
      for (let k = 1; k <= 4; k++) { const e = rise - curl * (k / 4) ** 1.6; path.push(path[k - 1].clone().addScaledVector(d, (Math.cos(e) * len) / 4).addScaledVector(up, (Math.sin(e) * len) / 4)); }
      g.group(rank, c);
      g.strap(path, () => half, side, (t) => mixed(inner, tint(col, 0.06), Math.min(1, t * 1.6)), () => 0.9, LANCE);
    }
  };

  switch (b.form) {
    case 'lupine': { // a thick mound of wheels of leaflets, and spires over it, each at its own stage: pods below, flowers, green buds at the tip
      const n = Math.round((7 + r() * 4) * (b.closed ? 1.9 : 1)), R = b.closed ? Math.min(0.46, H * 0.66) : Math.min(0.30, H * 0.42), wheels = b.closed ? 190 : 104, over = (b.late ?? 0) >= 1, POD: C3 = over ? [.27, .205, .115] : [.135, .165, .072], BUD: C3 = [.115, .150, .080], stalk: C3 = over ? [.24, .185, .10] : GREEN;
      for (let i = 0; i < n; i++) {
        const f = spot(i, n, R * (b.closed ? 0.85 : 0.6)), L = Math.min(0.26, Math.max(0.10, H * 0.27)) * (0.72 + r() * 0.5), top = f.clone().multiplyScalar(b.closed ? 1.15 : 1.6).setY(H * (0.62 + 0.38 * Math.sqrt(r()))), way = top.clone().sub(f).normalize().add(new V(0, 0.4, 0)).normalize(), base = top.clone().addScaledVector(way, -L);
        const last = 0.005 + (i / n) * 0.42; // a spire goes as a whole, or its flowers would hang in the air
        stem(f, base, 0.0032, stalk, last * 0.96);
        const gone = Math.min(1.1, Math.max(-0.25, (b.late ?? 0.4) * (over ? 1.6 : 1.45) - 0.25 + gauss(r) * (over ? 0 : 0.30))), own = scale(mixed(tint(hue), [.42, .38, .56], 0.18), 1.12), ax = way.clone(), some = Math.min(1, Math.max(0, 1 - gone)), all = mixed(POD, own, 0.15 + 0.75 * some);
        stem(base, base.clone().addScaledVector(ax, L * 0.97), 0.0022, over ? stalk : mixed(GREEN, hue, 0.25), last * 0.96, 0);
        if (some > 0.4) crossed(base, ax.clone().multiplyScalar(L), L * 0.155, SPIRE, scale(mixed(mixed(own, [.40, .35, .50], 0.66), POD, Math.max(0, gone) * 0.8), 0.70 + r() * 0.34, (r() - 0.5) * 0.10), 2, last * 0.98, undefined, 0.75);
        else crossed(base, ax.clone().multiplyScalar(L), L * 0.17, LUPINE, scale(mixed(all, BUD, 0.35 * some), 0.80), 2, last * 0.98, scale(all, 0.85), 0.7); // what is behind them, and all there is of them from far away
        const x = new V(1, 0, 0.01).cross(ax).normalize(), z = ax.clone().cross(x), rings = Math.max(6, Math.round(L / 0.020));
        for (let q = 0; q < rings; q++) {
          const t = q / (rings - 1), u = t - gone, pod = u < 0, open = pod ? 0 : Math.min(1, Math.max(0, (0.92 - u) * 2.4)), m = pod ? 4 : 6, at = base.clone().addScaledVector(ax, L * (0.02 + 0.95 * t ** 0.92));
          for (let k = 0; k < m; k++) {
            const a = ((k + (q % 2) * 0.5 + r() * 0.4) / m) * 6.283, d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), l = S * (pod ? 1.7 : 0.55 + 0.75 * open) * (0.85 + r() * 0.3) * (1 - 0.25 * t);
            if (pod && r() < 0.25) continue; // not every flower sets
            const out = d.clone().addScaledVector(ax, pod ? 0.9 + r() * 0.5 : 0.35 + (1 - open) * 1.8 + r() * 0.2).normalize(), face = ax.clone().addScaledVector(out, -ax.dot(out)).addScaledVector(d, 0.2).normalize(), side = out.clone().cross(face).normalize(), c = pod ? scale(POD, 0.75 + r() * 0.5) : mixed(BUD, scale(own, 0.78 + r() * 0.5, (r() - 0.5) * 0.16), open);
            g.group(last + (0.85 - last) * (0.05 + 0.95 * ((k * 0.37 + q * 0.61) % 1)), at);
            if (!pod && open > 0.25) { // it stands out from the stem and looks away from it: its banner up, pale, and its wings below, deep
              const up = ax.clone().addScaledVector(d, 0.55 + gauss(r) * 0.2).normalize(), w = up.clone().cross(d).normalize(), lip = scale(mixed(own, [own[0] * 0.42, own[1] * 0.36, own[2]], 0.75), 0.62 + r() * 0.3, (r() - 0.5) * 0.16), pale = mixed(own, [.74, .70, .80], (r() < 0.45 ? 0.80 : 0.30 + r() * 0.25) * open * (0.35 + 0.65 * some)); // (two in five have a banner that is nearly white)
              g.card(at.clone().addScaledVector(d, S * 0.40 * open).addScaledVector(up, -l * 0.62), up.multiplyScalar(l * 1.24), w.multiplyScalar(l * 0.56), PEA, d.clone().addScaledVector(ax, 0.45).normalize(), lip, 0.95, pale, 0.7);
              continue;
            }
            g.card(at.clone().addScaledVector(d, S * 0.06), out.multiplyScalar(l), side.multiplyScalar(l * (pod ? 0.20 : 0.46)), pod ? LANCE : PEA, face.addScaledVector(d, 0.8).normalize(), scale(c, 0.8), 0.95, c, 0.75);
          }
        }
      }
      for (let i = 0; i < wheels; i++) { const f = spot(i, wheels, R), out = f.length() / R, y = H * (0.08 + r() * ((b.closed ? 0.64 : 0.74) - (b.closed ? 0.14 : 0.38) * out)), a = Math.atan2(f.z, f.x) + gauss(r) * 0.6, e = f.clone().multiplyScalar(1.2).setY(y), n0 = flat(a).multiplyScalar(0.55).addScaledVector(UP, 0.8).normalize(), x = new V(-Math.sin(a), 0, Math.cos(a)), z = n0.clone().cross(x), l = Math.min(0.062, H * 0.085) * (0.75 + r() * 0.5); stem(f.multiplyScalar(0.5), e, 0.0014, stalk, 0.3 + r() * 0.4); g.group(0.004 + ((i * 0.618) % 1) ** 1.7 * 0.9, e); g.card(e.clone().addScaledVector(z, -l), z.multiplyScalar(2 * l), x.multiplyScalar(l), PALMATE, n0, tint(over && b.leaf ? b.leaf : b.leaf ? mixed(b.leaf, [.090, .124, .050], 0.5) : [.090, .124, .050], 0.34), 0.35 + 0.65 * Math.min(1, y / (H * 0.6)), undefined, 1); }
      break;
    }
    case 'paintbrush': {
      const n = 6;
      for (let i = 0; i < n; i++) { const f = spot(i, n, 0.13), top = f.clone().add(new V(gauss(r) * 0.05, H * (0.68 + r() * 0.32), gauss(r) * 0.05)), p = stem(f, top, 0.0022, [.13, .075, .045], i * 0.06), L = S * 1.95 * (0.8 + r() * 0.35); for (let k = 0; k < 9; k++) leaf(along(p, 0.08 + k * 0.09), k * GOLDEN, 0.055 + r() * 0.025, 0.0062, 1.0, 0.15, tint([.085, .095, .050]), 0.2 + r() * 0.7); const ax = p[4].clone().sub(p[3]).normalize(); {
        const own = tint(hue, 0.16), foot = top.clone().addScaledVector(ax, -L * 0.55), leafy: C3 = [.10, .11, .04];
        crossed(foot, ax.clone().multiplyScalar(L * 1.05), L * 0.22, BRACTS, scale(own, 0.7), 2, i * 0.02, mixed(scale(own, 0.6), leafy, 0.45), 0.6);
        for (let k = 0; k < 30; k++) { // each flower sits behind a bract, green at its foot and dipped in the colour, split at its end
          const t = k / 30, a = k * GOLDEN, d = flat(a), at = foot.clone().addScaledVector(ax, L * t * 0.82), l = L * (0.40 - t * 0.12) * (0.85 + r() * 0.3), e = 1.05 + t * 0.35, c = scale(own, 0.75 + r() * 0.5);
          const way = d.clone().multiplyScalar(Math.cos(e)).addScaledVector(ax, Math.sin(e)).normalize(), side = new V(-d.z, 0, d.x);
          for (const s of k % 3 ? [0] : [-0.35, 0.35]) { const w = way.clone().addScaledVector(side, s).normalize(); g.group(0.03 + ((k * 0.37) % 1) * 0.5, at); g.strap([0, 0.55, 1].map((q) => at.clone().addScaledVector(w, l * q).addScaledVector(d, l * 0.16 * q * q)), () => l * 0.125, side, (q) => mixed(leafy, c, Math.min(1, q * 1.7)), (q) => 0.55 + 0.45 * q, LANCE); }
        }
      } }
      break;
    }
    case 'balsamroot': { // arrowhead leaves a foot long, silver-green, all from the root; suns on bare stalks above them
      if (H > 0.9) { // taller than a knee it is a sunflower: rough heart-shaped leaves all the way up its stalks, and a sun at the end of every branch
        for (let i = 0; i < 3; i++) {
          const a0 = i * 2.1 + r(), f = flat(a0).multiplyScalar(0.05 + r() * 0.08), top = f.clone().multiplyScalar(2.2).setY(H * (0.74 + r() * 0.26)), p = stem(f, top, 0.007, GREEN, i * 0.04), sun = (at: P3, a: number, k: number) => daisy(at, flat(a).multiplyScalar(0.75).addScaledVector(UP, 0.6).normalize(), S * 0.5 * k, 17, hue, [.045, .028, .012], 0.005 + i * 0.03);
          for (let q = 0; q < 12; q++) { const t = 0.10 + q * 0.07, len = (0.21 - 0.12 * t) * (0.8 + r() * 0.35); leaf(along(p, t), q * GOLDEN + a0, len, len * 0.36, 0.55, 0.55 + r() * 0.3, tint([.075, .105, .042]), 0.1 + r() * 0.75, ARROW, 3); }
          sun(top, a0 + gauss(r) * 0.6, 1);
          for (let q = 0; q < 4; q++) { const at = along(p, 0.62 + q * 0.09), a = q * GOLDEN + a0 + 1, e = at.clone().addScaledVector(flat(a), H * 0.10).add(new V(0, H * (0.09 + r() * 0.05), 0)); stem(at, e, 0.0036, GREEN, 0.2 + q * 0.1); sun(e, a, 0.7 + r() * 0.25); }
        }
        break;
      }
      for (let i = 0; i < 17; i++) { const a = i * GOLDEN + r() * 0.4, q = i / 17, len = H * (0.86 - q * 0.10) * (0.8 + r() * 0.3); leaf(flat(a).multiplyScalar(0.03), a, len, len * 0.30, 1.32 - q * 0.85, 0.10 + r() * 0.12, tint(GREY), (r() * 0.9) * 0.8, ARROW, 3); }
      for (let i = 0; i < 8; i++) { const a = i * GOLDEN + 1, f = flat(a).multiplyScalar(0.03), q = 0.08 + Math.sqrt(i / 8) * 0.20, top = flat(a).multiplyScalar(q).setY(H * (0.78 + r() * 0.22)); stem(f, top, 0.0028, GREY, 0.03 * i); daisy(top, flat(a + gauss(r)).multiplyScalar(0.55).addScaledVector(UP, 0.8).normalize(), S * 0.5 * (0.85 + r() * 0.25), 15, hue, [.34, .20, .015], 0.005 + i * 0.03); }
      break;
    }
    case 'foxglove': { // one leafy spire; its bells hang all to one side, the lowest open first
      const a0 = r() * 6.283, top = new V(gauss(r) * 0.06, H, gauss(r) * 0.06), p = stem(new V(0, -0.01, 0), top, 0.0046, [.10, .125, .055], 0, 0.01), n = 40, low = along(p, 0.45).addScaledVector(flat(a0), S * 0.30), PALE: C3 = [.60, .50, .56];
      crossed(low, top.clone().sub(low).multiplyScalar(0.86), S * 0.85, LUPINE, mixed(scale(hue, 0.95), PALE, 0.12), 2, 0, scale(hue, 0.85), 0.6); // the bells behind the bells, and all there is of them from far away
      for (let i = 0; i < 11; i++) leaf(new V(0, 0.01, 0), i * GOLDEN, H * (0.17 + r() * 0.07), H * 0.034, 0.55 + r() * 0.35, 0.25, tint([.070, .098, .042]), 0.1 + r() * 0.6);
      for (let i = 0; i < 9; i++) leaf(along(p, 0.08 + i * 0.04), i * GOLDEN + 1, H * 0.12 * (1.1 - i * 0.07), H * 0.022, 0.7, 0.3, tint([.070, .098, .042]), 0.2 + r() * 0.7);
      const own = mixed(tint(hue, 0.08), PALE, 0.10 + r() * 0.12);
      for (let i = 0; i < n; i++) {
        const q = i / n, t = 0.44 + 0.55 * (1 - (1 - q) ** 1.35), k = Math.min(1, (1.0 - q) * 2.3), a = a0 + [-1.75, 0.05, 1.8, -0.85, 0.95][i % 5] + gauss(r) * 0.2, d = flat(a), at = along(p, t).addScaledVector(d, 0.010 * k + 0.003);
        // a finger of a glove, not a tube: narrow at its neck, full below, bent over by its own weight, its mouth open with the lower lip longest, pale inside
        glove(at, d, S * (0.20 + 0.98 * k), S * 0.30 * (0.30 + 0.70 * k), 0.15 + 0.75 * k + gauss(r) * 0.12, k < 0.30 ? mixed(own, GREEN, 0.80) : k < 0.5 ? mixed(own, [.42, .44, .30], 0.45) : tint(own, 0.10), k > 0.55, 0.01 + r() * 0.35);
      }
      break;
    }
    case 'bell': { // stalks no thicker than a thread, nodding; or, tall enough, a bluebell's arch hung along one side
      const blue = /bluebell|Christmas bells|copihue/i.test(b.name ?? 'bluebell') && H > 0.12, n = blue ? 5 : 6;
      for (let i = 0; i < n; i++) {
        const f = spot(i, n, 0.12), a = r() * 6.283, d = flat(a), h = H * (0.72 + r() * 0.28), at = (t: number) => f.clone().addScaledVector(d, h * 0.30 * t ** 3).add(new V(0, h * (t - 0.10 * t ** 5), 0)), p = [0, 0.3, 0.6, 0.82, 1].map(at), many = blue ? 6 : 3;
        g.group(i * 0.06, f); g.limb(p, [0.0018, 0.0017, 0.0015, 0.0012, 0.0008], 3, [.085, .10, .05], -0.8, SOLID);
        for (let k = 0; k < many; k++) { const t = blue ? 0.62 + (k / many) * 0.38 : 0.74 + k * 0.13, q = at(t), w = a + gauss(r) * (blue ? 0.7 : 1.6), e = q.clone().addScaledVector(flat(w), S * 0.5); if (!blue) { g.group(i * 0.06, q); g.strap([q, e], () => 0.0006, UP, () => GREEN, () => -0.8); } bell(blue ? q : e, flat(w).multiplyScalar(0.35).addScaledVector(UP, -1).normalize(), S * (blue ? 0.95 : 1), S * (blue ? 0.25 : 0.46), tint(hue, 0.12), 0.01 + r() * 0.3); }
        for (let k = 0; k < (blue ? 4 : 5); k++) leaf(f, r() * 6.283, h * (blue ? 0.75 : 0.35) * (0.7 + r() * 0.4), blue ? 0.006 : 0.0018, 1.1, 0.35, tint(blue ? DEEP : GREEN), 0.2 + r() * 0.7);
      }
      break;
    }
    case 'cotton': {
      const n = 11;
      for (let i = 0; i < n; i++) { const f = spot(i, n, 0.17), d = flat(r() * 6.283), h = H * (0.66 + r() * 0.34), top = f.clone().addScaledVector(d, h * 0.13).setY(h), p = stem(f, top, 0.0019, [.11, .10, .045], i * 0.04); const heads = r() < 0.4 ? 1 : 3; for (let k = 0; k < heads; k++) { const at = p[4].clone().addScaledVector(flat(k * 2.1 + i), k ? S * 0.45 : 0).add(new V(0, k ? -S * 0.35 : 0, 0)); crossed(at.clone().add(new V(0, -S * 0.42, 0)), new V(gauss(r) * 0.2, 1, gauss(r) * 0.2).normalize().multiplyScalar(S * 1.25), S * 0.62, WOOL, scale(b.colour, 0.85 + r() * 0.2), 3, 0.005 + i * 0.02, scale(b.colour, 0.72), 1); } }
      for (let i = 0; i < 34; i++) leaf(spot(i, 34, 0.18), r() * 6.283, H * (0.4 + r() * 0.45), 0.0016, 1.25, 0.25, r() < 0.4 ? [.22, .125, .05] : tint([.085, .105, .040]), 0.25 + r() * 0.7, SOLID);
      break;
    }
    case 'iris': {
      const n = 3;
      for (let i = 0; i < 15; i++) { const f = spot(i, 15, 0.09); leaf(f, Math.atan2(f.z, f.x) + gauss(r) * 0.5, H * (0.72 + r() * 0.3), 0.013, 1.42 - r() * 0.22, 0.05 + r() * 0.12, tint([.070, .112, .052]), r() * 0.8, LANCE, 3); }
      for (let i = 0; i < n; i++) { const f = spot(i, n, 0.05), top = f.clone().add(new V(gauss(r) * 0.06, H * (0.82 + r() * 0.18) - S * 0.4, gauss(r) * 0.06)), t = r() * 2; stem(f, top, 0.0032, GREEN, i * 0.04); petals(top, UP, 3, S * 0.95, S * 0.30, 0.75, 2.1, hue, 0.01 + i * 0.03, t, [.62, .46, .05]); petals(top, UP, 3, S * 0.72, S * 0.24, 1.32, -0.35, scale(hue, 1.2), 0.02 + i * 0.03, t + 1.05); }
      break;
    }
    case 'lily': { // one stem in whorls of leaves, a few great flowers with their petals thrown back
      const p = stem(new V(0, -0.01, 0), new V(gauss(r) * 0.05, H * 0.86, gauss(r) * 0.05), 0.0045, GREEN, 0, 0.01), n = 4;
      for (let k = 0; k < 4; k++) for (let i = 0; i < 6; i++) leaf(along(p, 0.2 + k * 0.17), i * 1.047 + k * 0.5, 0.10 * (1.1 - k * 0.12), 0.013, 0.55, 0.3, tint(GREEN), 0.1 + r() * 0.75);
      for (let i = 0; i < n; i++) { const a = i * GOLDEN, d = flat(a), at = along(p, 0.90 + i * 0.033), e = at.clone().addScaledVector(d, 0.05 + r() * 0.03).add(new V(0, H * 0.06 + i * 0.012, 0)), way = d.clone().multiplyScalar(0.95).addScaledVector(UP, -0.15 + r() * 0.35).normalize(); stem(at, e, 0.0022, GREEN, 0.02 * i, 0); petals(e, way, 6, S * 0.92, S * 0.17, 1.18, 1.9, hue, 0.01 + i * 0.04, r()); for (let k = 0; k < 6; k++) { const s = way.clone().add(dirOn(r).multiplyScalar(0.35)).normalize(); g.group(0.2 + r() * 0.3, e); g.strap([e, e.clone().addScaledVector(s, S * 0.62)], () => 0.0011, new V(0, 1, 0), (t) => (t > 0.5 ? [.30, .10, .02] : [.30, .32, .12]), () => 0.9); } }
      break;
    }
    case 'aster': { // a bushy plant, many-headed
      const flatTop = S < 0.026 && hue[2] < 0.1, n = flatTop ? 72 : 34, R = flatTop ? Math.min(0.17, H * 0.3) : H * 0.42, m = flatTop ? 6 : 9, dome = flatTop ? 0.12 : 0.34, main = Array.from({ length: m }, (_, i) => { const e = spot(i, m, R * 0.72); e.y = H * ((flatTop ? 0.86 : 0.66) - (Math.hypot(e.x, e.z) / R) ** 2 * 0.2) * (0.86 + r() * 0.14); return stem(new V(e.x * 0.12, -0.01, e.z * 0.12), e, flatTop ? 0.0034 : 0.0024, flatTop ? [.095, .070, .042] : [.085, .098, .045], 0.05 + (i / m) * 0.6, 0.05); });
      for (let i = 0; i < n; i++) {
        const e = spot(i, n, R);
        if (flatTop) { const q = main[i % m][4], a = i * GOLDEN, w = Math.sqrt(((i / m) | 0) + 0.5) / Math.sqrt(n / m) * R * 0.62; e.set(q.x + Math.cos(a) * w, 0, q.z + Math.sin(a) * w); } // (its heads sit close together at the top of each stem, and no long wire holds one up by itself)
        e.y = H * (0.98 - (Math.hypot(e.x, e.z) / R) ** 2 * dome) * (flatTop ? 0.93 + r() * 0.07 : 0.86 + r() * 0.14);
        const p = flatTop ? main[i % m] : main.reduce((a, c) => (Math.hypot(c[4].x - e.x, c[4].z - e.z) < Math.hypot(a[4].x - e.x, a[4].z - e.z) ? c : a)), q0 = along(p, flatTop ? 0.78 + r() * 0.20 : 0.55 + r() * 0.44), up = new V(e.x * 1.6, H * 0.8, e.z * 1.6).add(dirOn(r).multiplyScalar(H * 0.4)).normalize(), x = new V(1, 0, 0.01).cross(up).normalize(), z = up.clone().cross(x), k = S * 0.62 * (0.85 + r() * 0.3), c = tint(hue, 0.14), age = r();
        stem(q0, e, 0.0011, [.085, .098, .045], 0.05 + (i / n) * 0.7, 0.05);
        g.group((i / n) * 0.4, e);
        if (age < 0.17 || age > 0.84) { // one in six is still in bud, and as many are over and gone brown
          const bud = age < 0.17, l = k * (bud ? 0.55 : 0.75), own: C3 = bud ? mixed(hue, [.10, .13, .04], 0.55) : mixed(hue, [.17, .115, .065], 0.86);
          for (const w of [x, z]) g.card(e.clone().addScaledVector(up, -l * 0.7), up.clone().multiplyScalar(l * 1.4), w.clone().multiplyScalar(l * 0.55), HEADS, up.clone().addScaledVector(w, 0.4).normalize(), scale(own, 0.8), 0.9, own, 1);
          continue;
        }
        g.card(e.clone().addScaledVector(x, -k), x.clone().multiplyScalar(2 * k), z.clone().multiplyScalar(k), DAISY, up, c, 0.95, c, 1);
        g.card(e.clone().addScaledVector(x, -k * 0.27).addScaledVector(up, k * 0.12), x.clone().multiplyScalar(k * 0.54), z.clone().multiplyScalar(k * 0.27), HEADS, up, scale(b.eye[0] > 0.02 ? b.eye : [.5, .3, .02], 0.9), 0.95, undefined, 1);
      }
      if (flatTop) for (let i = 0; i < 120; i++) { // ragwort is leafy all the way up: ragged leaves as long as a hand, cut to the rib, smaller toward the heads
        const t = 0.04 + ((i * 0.618) % 1) * 0.9, l = Math.min(0.16, H * 0.24) * (1.1 - 0.62 * t) * (0.8 + r() * 0.4);
        leaf(along(main[i % m], t), i * GOLDEN, l, l * 0.24, 0.75 - 0.3 * t, 0.45, tint([.050, .088, .030]), 0.02 + r() * 0.7, FROND);
      } else for (let i = 0; i < 110; i++) leaf(along(main[i % m], 0.10 + r() * 0.87), i * GOLDEN, Math.min(0.10, H * 0.13) * (0.7 + r() * 0.5), 0.0085, 0.6, 0.2, tint(GREEN), 0.1 + r() * 0.8);
      break;
    }
    case 'tulip': {
      const n = 4;
      for (let i = 0; i < n; i++) { const f = spot(i, n, 0.12), top = f.clone().add(new V(gauss(r) * 0.03, H * (0.74 + r() * 0.26) - S, gauss(r) * 0.03)), t = r(), shut = 0.55 + r() * 0.25, c = tint(hue, 0.10), up = new V(gauss(r) * 0.15, 1, gauss(r) * 0.15).normalize(); stem(f, top, 0.0030, [.085, .125, .060], i * 0.05, 0.01); petals(top, up, 3, S * 1.18, S * 0.36, 0.62, -1.15 * shut, scale(c, 0.9), 0.01 + i * 0.03, t, [.10, .07, .02]); petals(top, up, 3, S * 1.10, S * 0.36, 0.70, -1.15 * shut, c, 0.02 + i * 0.03, t + 1.05, [.10, .07, .02]); for (let k = 0; k < 3; k++) leaf(f, t * 6 + k * 2.3, H * (0.62 + r() * 0.2), 0.020, 1.15, 0.28, tint([.088, .128, .072]), 0.1 + k * 0.25, LANCE, 3); }
      break;
    }
    case 'everlasting': { // a felt of small grey leaves, and papery heads on short stalks
      g.trim = true; // (a head that grew to stand for its neighbors would be a yellow plate on the ground)
      for (let i = 0; i < 46; i++) { const f = spot(i, 46, 0.13); leaf(f, r() * 6.283, 0.022 + r() * 0.014, 0.0042, 0.7, 0.2, tint([.20, .215, .165]), r() * 0.85); }
      for (let i = 0; i < 13; i++) { const f = spot(i, 13, 0.11), e = f.clone().add(new V(gauss(r) * 0.02, H * (0.7 + r() * 0.3), gauss(r) * 0.02)), k = S * 1.25, c = tint(hue, 0.10); stem(f, e, 0.0011, [.21, .22, .17], 0.1 + r() * 0.5); crossed(e.clone().add(new V(0, -k * 1.5, 0)), new V(0, k * 2.1, 0), k * 1.1, CORYMB, c, 2, 0.01 + i * 0.03, [.21, .22, .17]); g.group(0.02 + i * 0.03, e); g.card(e.clone().add(new V(-k, k * 0.2, 0)), new V(2 * k, 0, 0), new V(0, 0, k), HEADS, UP, c, 0.95, c, 1); }
      break;
    }
    case 'fireweed': { // tall, one stem to a foot, willow leaves in a spiral up it, a loose spire of magenta
      const n = 5;
      for (let i = 0; i < n; i++) { const f = spot(i, n, 0.26), h = H * (0.74 + r() * 0.30), top = f.clone().add(new V(gauss(r) * 0.06, h, gauss(r) * 0.06)), p = stem(f, top, 0.0030, [.088, .058, .034], i * 0.06, 0.012), L = h * 0.36, ax = p[4].clone().sub(p[3]).normalize(), base = top.clone().addScaledVector(ax, -L); {
        const own = tint(hue, 0.16), x = new V(1, 0, 0.01).cross(ax).normalize(), z = ax.clone().cross(x);
        crossed(base.clone().addScaledVector(ax, L * 0.5), ax.clone().multiplyScalar(L * 0.54), Math.min(L * 0.14, S), RACEME, scale(own, 0.8), 2, 0.005 + i * 0.03, scale(own, 0.7));
        for (let k = 0; k < 34; k++) { // four petals to a flower on a stalk of its own; above them the buds hang, below them the pods stand off
          const t = k / 34, a = k * GOLDEN + i, d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), at = base.clone().addScaledVector(ax, L * t), out = d.clone().addScaledVector(ax, t > 0.72 ? -0.5 : 0.25).normalize(), e = at.clone().addScaledVector(out, S * (1.25 - t * 0.75));
          g.group(0.02 + ((k * 0.37) % 1) * 0.4, at); g.strap([at, e], () => 0.0009, new V(-d.z, 0, d.x).normalize(), () => scale(own, 0.55), () => -0.8);
          if (t > 0.72) { g.card(e, out.clone().multiplyScalar(S * 0.5), x.clone().cross(out).normalize().multiplyScalar(S * 0.13), LANCE, d, scale(own, 0.5), 0.9, scale(own, 0.65), 1); continue; }
          const u = new V(0, 1, 0.01).cross(out).normalize(), v = out.clone().cross(u);
          for (let q = 0; q < 4; q++) { const b2 = 0.6 + q * 1.571 + (r() - 0.5) * 0.3, w = u.clone().multiplyScalar(Math.cos(b2)).addScaledVector(v, Math.sin(b2)); g.group(0.02 + ((k * 0.37) % 1) * 0.4, e); g.card(e, w.clone().addScaledVector(out, 0.25).multiplyScalar(S * 0.52), out.clone().cross(w).normalize().multiplyScalar(S * 0.26), LANCE, out.clone().addScaledVector(UP, 0.3).normalize(), scale(own, 0.75), 0.95, tint(own, 0.1), 1); }
        }
      } for (let k = 0; k < 44; k++) { const t = 0.03 + (k / 44) * 0.64; leaf(along(p, t), k * GOLDEN + i, h * (0.150 - Math.abs(t - 0.36) * 0.13), 0.0118, 0.55 + t * 0.35, 0.40, r() < 0.06 ? [.26, .08, .03] : tint([.080, .135, .042]), 0.03 + ((k * 0.618) % 1) * 0.55); } }
      break;
    }
    case 'goldenrod': {
      const n = 4;
      for (let i = 0; i < n; i++) { const f = spot(i, n, 0.14), h = H * (0.76 + r() * 0.24), top = f.clone().add(new V(gauss(r) * 0.06, h, gauss(r) * 0.06)), p = stem(f, top, 0.0028, [.105, .10, .045], i * 0.06, 0.012); for (let k = 0; k < 22; k++) leaf(along(p, 0.06 + (k / 22) * 0.64), k * GOLDEN, h * 0.085, 0.0068, 0.6, 0.3, tint(GREEN), 0.2 + r() * 0.75); crossed(along(p, 0.64), top.clone().sub(along(p, 0.64)).multiplyScalar(1.03), h * 0.085, PANICLE, tint(hue, 0.12), 2, i * 0.02, scale(hue, 0.8)); for (let k = 0; k < 15; k++) { const t = 0.68 + (k / 15) * 0.31, at = along(p, t), l = h * 0.19 * (1.08 - (t - 0.68) * 2.7), a = k * GOLDEN; leaf(at, a, l, l * 0.30, 0.95, 0.42, tint(hue, 0.14), 0.01 + r() * 0.4, PANICLE, 3); g.group(0.02 + r() * 0.5, at); const e = at.clone().addScaledVector(flat(a), l * 0.36).add(new V(0, l * 0.40, 0)), w = l * 0.30; g.card(e.clone().addScaledVector(flat(a), -w), flat(a).multiplyScalar(2 * w).add(new V(0, -w * 0.4, 0)), flat(a + 1.57).multiplyScalar(w * 0.62), HEADS, UP, scale(hue, 0.9 + r() * 0.3), 0.95, undefined, 1); } }
      break;
    }
    case 'scabious': { // a thin stem to each round head, forking once or twice near its top; the leaves lie at the foot
      const n = 4, oval = /burnet/.test(b.name ?? '') ? 1.7 : 0.85;
      const head = (at: P3, up: P3, k: number, rank: number) => { // a dome of small florets, their threads standing out of it
        const x = new V(1, 0, 0.01).cross(up).normalize(), z = up.clone().cross(x), R = S * 0.5 * k, own = tint(hue, 0.14);
        for (let q = 0; q < 34; q++) {
          const t = (q + 0.5) / 34, y = 1 - 1.5 * t, w = Math.sqrt(1 - y * y), a = q * GOLDEN, d = x.clone().multiplyScalar(Math.cos(a) * w).addScaledVector(z, Math.sin(a) * w).addScaledVector(up, y), e = at.clone().addScaledVector(up, R * oval).addScaledVector(d, R * 0.72).addScaledVector(up, y * R * 0.72 * (oval - 1)), u = new V(0.1, 1, 0.02).cross(d).normalize(), v = d.clone().cross(u), l = R * (0.46 + r() * 0.14);
          g.group(rank + ((q * 0.618) % 1) * 0.35, at);
          g.card(e.clone().addScaledVector(u, -l), u.clone().multiplyScalar(2 * l).addScaledVector(d, l * 0.5), v.clone().multiplyScalar(l), HEADS, d, scale(own, 0.62 + 0.3 * Math.max(0, y)), 0.9, scale(own, 0.95 + r() * 0.3), 1);
        }
        wide = Math.max(wide, Math.hypot(at.x, at.z));
      };
      for (let i = 0; i < n; i++) {
        const f = spot(i, n, 0.12), top = f.clone().add(new V(gauss(r) * 0.05, H * (0.70 + r() * 0.30), gauss(r) * 0.05)), p = stem(f, top, 0.0014, [.072, .092, .036], i * 0.05, 0.03);
        head(top, p[4].clone().sub(p[3]).normalize(), 1, 0.01 + i * 0.03);
        for (let k = 0; k < (r() < 0.6 ? 2 : 1); k++) { const a = r() * 6.283, q = along(p, 0.62 + r() * 0.12), e = q.clone().addScaledVector(flat(a), H * 0.10).add(new V(0, H * (0.13 + r() * 0.09), 0)), arm = stem(q, e, 0.0010, [.072, .092, .036], 0.04 + i * 0.05, 0.04); head(e, arm[4].clone().sub(arm[3]).normalize(), 0.55 + r() * 0.35, 0.06 + i * 0.03); }
        for (let k = 0; k < 6; k++) leaf(f, r() * 6.283, 0.07 + r() * 0.05, 0.010, 0.55, 0.45, tint(GREEN), 0.1 + r() * 0.7);
        for (const t of [0.34, 0.62]) for (const s of [0, 3.14]) leaf(along(p, t), i * 1.7 + t * 5 + s, 0.045 * (1.3 - t), 0.0045, 0.6, 0.3, tint(GREEN), 0.2 + r() * 0.5);
      }
      break;
    }
    case 'mossy': { // a cushion as low as moss, and its flowers sitting on it side by side: moss campion, thyme, saxifrage
      const R = Math.min(0.16, H * 3.2), on = (q: number, a: number) => new V(Math.cos(a) * q, H * (1 - (q / R) ** 2) * 0.86, Math.sin(a) * q), out = (e: P3) => new V(e.x * 0.9, R, e.z * 0.9).add(dirOn(r).multiplyScalar(R * 0.35)).normalize();
      wide = R;
      for (let i = 0; i < 80; i++) { const e = on(Math.sqrt((i + 0.5) / 80) * R, i * GOLDEN), up = out(e), x = new V(1, 0, 0.01).cross(up).normalize().applyAxisAngle(up, r() * 6.283), k = 0.013 + r() * 0.008; g.group(((i * 0.618) % 1) * 0.6, e); g.card(e.clone().addScaledVector(x, -k).add(new V(0, -k * 0.5, 0)), x.clone().multiplyScalar(2 * k).addScaledVector(up, k * 0.5), up.clone().cross(x).multiplyScalar(k), HEATH, up, tint(b.leaf ?? [.072, .110, .036], 0.2), 0.55 + 0.45 * (1 - i / 80)); }
      for (let i = 0; i < 46; i++) { const e = on(Math.sqrt((i + 0.5) / 46) * R * 0.94, i * GOLDEN + 1).add(new V(0, 0.004, 0)), up = out(e), x = new V(1, 0, 0.01).cross(up).normalize().applyAxisAngle(up, r() * 6.283), k = S * (0.55 + r() * 0.25), c = tint(hue, 0.16); g.group(0.01 + ((i * 0.618) % 1) * 0.5, e); g.card(e.clone().addScaledVector(x, -k), x.clone().multiplyScalar(2 * k), up.clone().cross(x).multiplyScalar(k), PETALS, up, c, 0.95, c, 1); }
      break;
    }
    default: { // clover: three-part leaves held level just over the ground, round heads among them
      for (let i = 0; i < 30; i++) { const f = spot(i, 30, 0.15), e = f.clone().multiplyScalar(1.1).setY(H * (0.35 + r() * 0.4)), n0 = dirOn(r).multiplyScalar(0.35).add(UP).normalize(), a = r() * 6.283, x = flat(a).addScaledVector(n0, -flat(a).dot(n0)).normalize(), z = n0.clone().cross(x), l = 0.013 + r() * 0.006; stem(f, e, 0.0007, GREEN, 0.4 + r() * 0.5); g.group(0.1 + r() * 0.8, e); g.card(e.clone().addScaledVector(z, -l), z.multiplyScalar(2 * l), x.multiplyScalar(l), TREFOIL, n0, tint(DEEP), 0.8, undefined, 1); }
      for (let i = 0; i < 6; i++) { const f = spot(i, 6, 0.12), e = f.clone().setY(H * (0.78 + r() * 0.22)), k = S * 0.55, c = tint(hue, 0.12); stem(f, e, 0.0010, GREEN, 0.05 + i * 0.06); crossed(e.clone().add(new V(0, -k, 0)), new V(0, 2 * k, 0), k * 1.05, PEAS, c, 2, 0.01 + i * 0.03, scale(c, 0.8)); g.group(0.02 + i * 0.03, e); g.card(e.clone().add(new V(-k, k * 0.25, 0)), new V(2 * k, 0, 0), new V(0, 0, k), PEAS, UP, c, 0.95, c, 1); }
    }
  }
  return { plant: g.sized(H), radius: Math.max(0.15, wide / H), tall: 0 };
}
