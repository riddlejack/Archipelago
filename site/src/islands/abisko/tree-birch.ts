// Mountain birch in March, as it stands at the far edge of the field in the cover photograph: several crooked
// stems from one stool, bare for their lower third, forking again and again to fine dark twigs. The stems and
// branches are tubes; everything finer is a `Twig`, a line with a radius, drawn as a ribbon that keeps a
// pixel's breadth and thins by coverage with distance (tree-look.ts), so the twigs neither stipple nor sparkle.
// Pure: no three, no DOM.
import type { V3 } from './tree-trace';
import { add, mix, mul, mulberry, norm, side, splay, sub, type Rng, type Tube } from './tree-grow';

export interface Twig {
  /** x, y, z, radius per point */
  p: number[];
  /** the wind's stir at its first and last point, 0 to 1 */
  sway: [number, number];
}

export interface Birch {
  tubes: Tube[];
  twigs: Twig[];
}

/** A crooked run from A: each joint kinks and the whole turns up. Returns its points. */
function crooked(A: V3, d: V3, L: number, n: number, kink: number, up: number, r: Rng): V3[] {
  const pts: V3[] = [A];
  let p = A;
  let dd = d;
  for (let i = 1; i <= n; i++) {
    dd = norm(add(add(dd, mul(side(dd, r), kink * (0.6 + 0.8 * r()))), [0, up, 0]));
    p = add(p, mul(dd, (L / n) * (0.8 + 0.4 * r())));
    pts.push(p);
  }
  return pts;
}
const along = (pts: V3[], t: number): { p: V3; d: V3 } => {
  const f = Math.min(pts.length - 1.001, Math.max(0, t * (pts.length - 1)));
  const i = Math.floor(f);
  return { p: mix(pts[i], pts[i + 1], f - i), d: norm(sub(pts[i + 1], pts[i])) };
};

/**
 * One birch, its stool at the origin on the snow, `H` metres tall. `thin` 1 is everything; 0.5 about half
 * the twigs. A plant under a metre is a sapling: a stem or two and a few twigs.
 */
export function growBirch(seed: number, H: number, thin = 1): Birch {
  const r = mulberry(seed);
  const tubes: Tube[] = [];
  const twigs: Twig[] = [];
  const line = (pts: V3[], r0: number, r1: number, sway: [number, number]) => {
    const p: number[] = [];
    pts.forEach((q, i) => p.push(q[0], q[1], q[2], r0 + (r1 - r0) * (i / (pts.length - 1))));
    twigs.push({ p, sway });
  };
  /** the finest twigs: a few off a branchlet, each one short straight line */
  const fine = (pts: V3[], count: number, sway: number) => {
    for (let i = 0; i < count; i++) {
      if (r() > thin) continue;
      const { p, d } = along(pts, 0.2 + 0.8 * ((i + r()) / count));
      const sd = norm(add(splay(d, 0.45 + r() * 0.6, r), [0, 0.1, 0]));
      line([p, add(p, mul(sd, 0.1 + r() * 0.2))], 0.0026, 0.0012, [sway, Math.min(1, sway + 0.1)]);
    }
  };
  /** a branchlet: a thin crooked line, forking once, carrying the finest twigs */
  const branchlet = (A: V3, d: V3, L: number, sway: number, depth: number) => {
    const pts = crooked(A, d, L, 2, 0.34, 0.1, r);
    line(pts, depth === 0 ? 0.0048 : 0.0036, 0.0018, [sway, Math.min(1, sway + 0.15)]);
    fine(pts, Math.round(1.6 + L * 4.5), sway + 0.1);
    if (depth === 0 && L > 0.2 && r() < 0.6 * Math.sqrt(thin)) {
      const { p, d: dd } = along(pts, 0.35 + 0.5 * r());
      branchlet(p, norm(add(splay(dd, 0.45 + r() * 0.5, r), [0, 0.15, 0])), L * (0.5 + 0.3 * r()), sway + 0.1, 1);
    }
  };

  const sapling = H < 1;
  const stems = sapling ? 1 + Math.floor(r() * 2) : H < 1.7 ? 2 + Math.floor(r() * 3) : 4 + Math.floor(r() * 4);
  const turn = r() * 6.283;
  for (let s = 0; s < stems; s++) {
    const a = turn + (s / stems) * 6.283 + (r() - 0.5) * 1.1;
    // some stems stand, some lie out from the stool
    const out = 0.12 + r() * r() * 0.85;
    const h = H * (s === 0 ? 1 : 0.55 + 0.45 * r());
    const d = norm([Math.cos(a) * out, 1, Math.sin(a) * out]);
    const foot: V3 = [Math.cos(a) * 0.06 * H * r(), -0.3, Math.sin(a) * 0.06 * H * r()];
    const L = (h + 0.3) * Math.sqrt(1 + out * out * 0.6);
    const n = sapling || thin < 1 ? 4 : 6;
    const pts = crooked(foot, d, L, n, 0.2, 0.1, r);
    const r0 = (0.008 + 0.0085 * h) * (0.8 + 0.4 * r());
    const rad = (t: number) => r0 * (1 - t * 0.72);
    tubes.push({ p: pts.flatMap((q, i) => [q[0], q[1], q[2], rad(i / n)]), kind: 4, sway: [0, 0.4], radial: thin >= 1 && r0 > 0.02 ? 4 : 3 });

    // branches from the upper two thirds, first to one side then the other
    const nb = sapling ? 2 + Math.floor(r() * 2) : Math.max(3, Math.round(L * (1.25 + r() * 0.6)));
    for (let b = 0; b < nb; b++) {
      const t = 0.34 + 0.62 * ((b + r()) / nb);
      const { p, d: sd } = along(pts, t);
      const bd = norm(add(splay(sd, 0.55 + r() * 0.5, r), [0, 0.2, 0]));
      const l = L * (0.2 + 0.26 * r()) * (1.15 - t * 0.55);
      const rb = Math.max(0.0042, rad(t) * (0.42 + 0.14 * r()));
      const bp = crooked(p, bd, l, 3, 0.3, 0.14, r);
      const sw = 0.25 + 0.5 * t;
      if (rb > 0.0058 && thin >= 1) tubes.push({ p: bp.flatMap((q, i) => [q[0], q[1], q[2], rb * (1 - (i / 3) * 0.6)]), kind: 4, sway: [sw * 0.6, sw], radial: 3 });
      else line(bp, rb, rb * 0.45, [sw * 0.6, sw]);
      const kids = Math.max(1, Math.round((1 + l * 2.4) * thin));
      for (let k = 0; k < kids; k++) {
        const q = along(bp, 0.3 + 0.65 * ((k + r()) / kids));
        branchlet(q.p, norm(add(splay(q.d, 0.4 + r() * 0.55, r), [0, 0.18, 0])), l * (0.32 + 0.3 * r()), sw + 0.1, 0);
      }
      // its end forks
      branchlet(bp[3], norm(add(along(bp, 1).d, mul(side(sd, r), 0.3))), l * 0.4, sw + 0.15, 1);
    }
    // the stem's own end goes on as a whip of twigs
    const end = along(pts, 1);
    branchlet(end.p, end.d, L * 0.16 + 0.1, 0.9, 0);
    if (!sapling) branchlet(end.p, splay(end.d, 0.5, r), L * 0.12 + 0.08, 0.9, 1);
  }
  return { tubes, twigs };
}

/** Triangles a set of twigs makes as ribbons (tree-geo.ts builds them the same way). */
export function twigTriangles(twigs: Twig[]): number {
  let n = 0;
  for (const t of twigs) n += (t.p.length / 4 - 1) * 2;
  return n;
}
