// A Corinthian column as a turned shaft with a base and a capital, for the dome's drum and its lantern (dome.ts,
// dome-lantern.ts). Built standing on its own axis (x, z = 0); whoever uses it sets it down.
//
// DRAWN FROM the canon the building's own columns follow (Vignola's Corinthian, which is the rule Michelangelo's
// and della Porta's masons cut to), scaled to the levels and diameters the caller gives:
//  - the base is Attic: a square plinth, a torus, a scotia between two fillets, a smaller torus, the fillet and
//    the cove (apophyge) into the shaft;
//  - the shaft is upright for its lower third and then draws in on a curve to the upper diameter (the entasis),
//    ending in a cove, a fillet and the astragal;
//  - the capital is a bell that flares to a lip, two tiers of eight leaves standing off it with their tips rolled
//    over, a scroll under each of the abacus's four corners, a flower on each of its sides, and the abacus itself
//    with its four hollow sides and cut corners, in two courses.
// SIMPLIFIED: each leaf is one smooth tongue with a raised midrib and a rolled tip, not a cut acanthus leaf; the
// eight corner volutes are four scrolls, one wound on each diagonal, round in section, and the inner helices are
// left out; the flowers are bosses; the shaft is not fluted (the drum's and the lantern's are plain, as Jack's
// frame DSC_7194 shows).

import { Mesh, Path2, ball, box, lathe, matMul, matRotY, matScale, matTranslate, prism, skin, tube, type P2, type V3 } from './geom';

export interface ColumnSpec {
  /** levels: the plinth's foot, the shaft's foot (the top of the base), the capital's foot, the abacus's top */
  y0: number;
  shaft: number;
  capital: number;
  top: number;
  /** the shaft's diameter at its foot and under the capital */
  d: number;
  dTop: number;
  /** facets round the shaft */
  segments: number;
  /** 1 for a column seen from afar, 2 for one the eye comes close to: how finely the rounds and leaves are cut */
  detail?: 1 | 2;
  /** leave the plinth out (when the column stands on a continuous plinth course) */
  noPlinth?: boolean;
}

/** The bell's radius at t (0 at the capital's foot, 1 at its lip), for the capital of a shaft of upper radius R1. */
const bellR = (R1: number, t: number) => R1 * (1 + 0.03 * t + 0.2 * t * t * t);

export function corinthianColumn(s: ColumnSpec): Mesh {
  const m = new Mesh();
  const hi = (s.detail ?? 1) === 2;
  const R = s.d / 2, R1 = s.dTop / 2, hb = s.shaft - s.y0, hc = s.top - s.capital;
  const y = (t: number) => s.y0 + t * hb;
  const nT = hi ? 6 : 4;

  // the plinth
  const pl = 1.38 * R;
  if (!s.noPlinth) m.add(box(-pl, s.y0, -pl, pl, y(0.3), pl, ['y-']));

  // the base's rounds, the shaft, the astragal and the bell: one turning
  const p = new Path2(1.2 * R, y(0.3));
  p.round(0.18 * R, 0.27 * hb, nT) // the lower torus
    .to(1.15 * R, y(0.57)).by(0, 0.03 * hb)
    .round(-0.07 * R, 0.15 * hb, nT - 1) // the scotia
    .by(0, 0.03 * hb).to(1.08 * R, y(0.78))
    .round(0.11 * R, 0.17 * hb, nT - 1) // the upper torus
    .to(1.05 * R, y(0.95)).by(0, 0.05 * hb)
    .quarter(-0.05 * R, 0.1 * hb, 'h', 2); // the cove into the shaft
  const ys0 = y(1.1), ys1 = s.capital - 0.24 * R1;
  const rings = hi ? 9 : 6;
  for (let k = 1; k <= rings; k++) {
    const t = k / rings;
    const e = t < 1 / 3 ? 0 : Math.pow((t - 1 / 3) / (2 / 3), 1.8);
    p.to(R - (R - R1) * e, ys0 + (ys1 - ys0) * t);
  }
  p.quarter(0.05 * R1, 0.06 * R1, 'v', 2).by(0, 0.04 * R1).round(0.07 * R1, 0.14 * R1, hi ? 5 : 3); // cove, fillet, astragal
  p.to(R1, s.capital);
  const hBell = 0.86 * hc;
  const nb = hi ? 7 : 5;
  for (let k = 1; k <= nb; k++) p.to(bellR(R1, k / nb), s.capital + hBell * (k / nb));
  p.by(0.035 * R1, 0.0); // the lip
  m.add(lathe(p.pts, { segments: s.segments }));

  // the abacus: four hollow sides, the corners cut, in two courses (a cove under a fillet)
  const c = 1.0 * s.d, cut = 0.09 * s.d, sag = 0.13 * s.d;
  const plan: P2[] = [];
  for (let q = 0; q < 4; q++) {
    const a = Math.PI / 4 + (q * Math.PI) / 2, a2 = a + Math.PI / 2;
    const cx = Math.cos(a), cz = Math.sin(a);
    const p0: P2 = [c * cx + cut * cz, c * cz - cut * cx], p1: P2 = [c * cx - cut * cz, c * cz + cut * cx];
    plan.push(p0, p1);
    // the hollow side to the next corner: a shallow arc
    const nx = Math.cos(a2), nz = Math.sin(a2);
    const q0: P2 = [c * nx + cut * nz, c * nz - cut * nx];
    const steps = hi ? 6 : 4;
    const mx = (p1[0] + q0[0]) / 2, mz = (p1[1] + q0[1]) / 2, ml = Math.hypot(mx, mz);
    for (let k = 1; k < steps; k++) {
      const t = k / steps, w = 4 * t * (1 - t) * sag;
      plan.push([p1[0] + (q0[0] - p1[0]) * t - (mx / ml) * w, p1[1] + (q0[1] - p1[1]) * t - (mz / ml) * w]);
    }
  }
  const ya = s.capital + hBell, ta = hc - hBell;
  const course = (k: number, y0: number, y1: number) => prism(plan.map(([a, b]) => [a * k, b * k] as P2), [0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], y0, y1, { back: true, crease: 40 });
  m.add(course(0.92, ya, ya + 0.5 * ta)).add(course(1, ya + 0.5 * ta, s.top));

  // the leaves: two tiers of eight, the upper standing between and above the lower. Each climbs the bell, leans
  // out as it climbs, and rolls its tip forward and down.
  const leaf = (az: number, f0: number, f1: number, off: number, wide: number): Mesh => {
    const na = hi ? 9 : 6, nu = hi ? 4 : 3;
    const H = (f1 - f0) * hc, yF = s.capital + f0 * hc, w0 = wide * (Math.PI / 8), rho = 0.075 * s.d;
    const g: V3[][] = [];
    for (let i = 0; i <= na; i++) {
      const sA = i / na;
      let r: number, yy: number;
      const yTop = yF + H * 0.86, rTop = bellR(R1, (yTop - s.capital) / hBell) + off + 0.055 * s.d;
      if (sA <= 0.6) {
        const q = sA / 0.6;
        yy = yF + q * (yTop - yF);
        r = bellR(R1, (yy - s.capital) / hBell) + off + 0.055 * s.d * q * q;
      } else {
        // the roll: over the top and down, a little past half a turn
        const ph = ((sA - 0.6) / 0.4) * Math.PI * 1.15;
        r = rTop + rho * (1 - Math.cos(ph)) * 0.9;
        yy = yTop + rho * 1.3 * Math.sin(ph);
      }
      const w = w0 * (sA < 0.45 ? 0.82 + 0.4 * sA : 1 - 0.85 * Math.pow((sA - 0.45) / 0.55, 1.1));
      const row: V3[] = [];
      for (let j = 0; j <= nu; j++) {
        const u = (j / nu) * 2 - 1, th = az + u * w;
        // a raised midrib, the edges turned back toward the bell
        const rr = r + 0.02 * s.d * (1 - u * u) - 0.03 * s.d * u * u * (sA < 0.6 ? 1 : 0.2);
        row.push([rr * Math.cos(th), yy, rr * Math.sin(th)]);
      }
      g.push(row);
    }
    // (its outer face is the one that looks away from the column where it climbs the bell; the roll shows its other)
    const lower = skin(g.slice(0, 3), { crease: 100 });
    const flip = lower.n[0] * Math.cos(az) + lower.n[2] * Math.sin(az) < 0;
    return skin(g, { crease: 100, flip }).backed(0.012 * s.d);
  };
  for (let q = 0; q < 8; q++) {
    m.add(leaf((q * Math.PI) / 4, 0.0, 0.4, 0.014 * s.d, 0.9));
    m.add(leaf(Math.PI / 8 + (q * Math.PI) / 4, 0.03, 0.68, 0.004 * s.d, 0.84));
  }

  // the scrolls under the abacus's corners: a stalk that rises from behind the leaves and winds in on itself; and
  // the flower on each of the abacus's sides
  const rv = 0.15 * s.d;
  for (let q = 0; q < 4; q++) {
    const a = Math.PI / 4 + (q * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a);
    const line: V3[] = [], thick: number[] = [];
    const at = (r: number, yy: number, t: number) => { line.push([ca * r, yy, sa * r]); thick.push(t); };
    const rb = bellR(R1, 0.62) + 0.03 * s.d, y0 = s.capital + 0.62 * hBell;
    const cxr = c - 1.02 * rv, cyy = ya - 0.95 * rv; // the scroll's eye, on the diagonal
    at(rb, y0, 0.04 * s.d);
    at(rb + 0.35 * (cxr - rv * 0.7 - rb), y0 + 0.5 * (cyy + rv * 0.75 - y0), 0.045 * s.d);
    const turns = hi ? 12 : 8;
    for (let k = 0; k <= turns; k++) {
      // from the top of the scroll, out over the corner, down and in: a turn and a quarter, drawing in
      const t = k / turns, ph = Math.PI * 0.75 - t * Math.PI * 2.4, rr = rv * (1 - 0.72 * t);
      at(cxr + rr * Math.cos(ph), cyy + rr * Math.sin(ph), s.d * (0.05 - 0.028 * t));
    }
    m.add(tube(line, (k) => thick[k], hi ? 7 : 5, () => [-sa, 0, ca], { crease: 100 }));
    const fa = (q * Math.PI) / 2, rf = c * Math.SQRT1_2 - sag + 0.005 * s.d;
    m.add(ball(0.09 * s.d, 0, hi ? 8 : 6, hi ? 4 : 3), matMul(matTranslate(rf * Math.cos(fa), ya + ta * 0.5, rf * Math.sin(fa)), matRotY(-fa), matScale(0.45, 1, 1)));
  }
  return m;
}

/** The base's mouldings as a profile (out, up) for a pilaster or a pier of the same order: the same rounds as the
 *  column's, standing `out` from the face at the foot. `R` is half the width the base belongs to. */
export function atticBaseProfile(R: number, y0: number, hb: number, n = 4): P2[] {
  const y = (t: number) => y0 + t * hb;
  return new Path2(0.38 * R, y0).to(0.38 * R, y(0.3)).to(0.2 * R, y(0.3))
    .round(0.18 * R, 0.27 * hb, n)
    .to(0.15 * R, y(0.57)).by(0, 0.03 * hb)
    .round(-0.07 * R, 0.15 * hb, n)
    .by(0, 0.03 * hb).to(0.08 * R, y(0.78))
    .round(0.11 * R, 0.17 * hb, n)
    .to(0.05 * R, y(0.95)).by(0, 0.05 * hb)
    .quarter(-0.05 * R, 0.1 * hb, 'h', 3).pts;
}

/** A pilaster's capital as a profile (out, up): the bell with its two tiers of leaves drawn as two rolled bands,
 *  the scrolls as a third, and the abacus. Simplified: the leaves are not cut apart. */
export function pilasterCapitalProfile(d: number, y0: number, hc: number, n = 3): P2[] {
  const hBell = 0.86 * hc;
  const p = new Path2(0, y0);
  p.by(0.035 * d, 0).by(0, 0.05 * hc); // the astragal's stand-in
  p.to(0.012 * d, y0 + 0.06 * hc);
  p.quarter(0.05 * d, 0.24 * hc, 'v', n).round(0.035 * d, 0.07 * hc, n).to(0.03 * d, y0 + 0.38 * hc); // lower leaves and their rolled tips
  p.quarter(0.06 * d, 0.16 * hc, 'v', n).round(0.035 * d, 0.07 * hc, n).to(0.07 * d, y0 + 0.62 * hc); // upper leaves
  p.quarter(0.1 * d, 0.14 * hc, 'v', n).round(0.04 * d, 0.09 * hc, n); // the scrolls
  p.to(0.2 * d, y0 + hBell).quarter(0.05 * d, 0.55 * (hc - hBell), 'v', 2).to(0.29 * d, y0 + hBell + 0.55 * (hc - hBell)).to(0.29 * d, y0 + hc);
  return p.pts;
}
