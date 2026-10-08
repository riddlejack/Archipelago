// The lesser Scots pines of the far edge of the field (the dark trees at the right of the cover photograph),
// grown as the hero pine is made (tree-grow.ts): a stem, limbs, boughs, and pads of twig tips that carry the
// same needle shoots, at lower detail. Nothing here is a tier: the stem leans and bends, its lower half is
// bare but for dead stubs, the limbs leave it where they will and reach furthest downwind, and each one ends
// in pads with gaps between them. Pure: no three, no DOM.
import type { V3 } from './tree-trace';
import { UPV, add, at, deadSpray, dot, len, mix, mul, mulberry, norm, occlude, shoots, side, splay, sub, sweep, twig, type Grown, type Rng, type Tube, type Tuft } from './tree-grow';

export interface ScotsOptions {
  /** how tall it stands, metres */
  H: number;
  /** the unit vector the wind blows toward, in x and z */
  wind: [number, number];
  /** 1 is everything; 0.5 about half the shoots, each a little larger */
  thin?: number;
}

/** a level unit vector, any way round */
const level = (r: Rng): V3 => { const a = r() * Math.PI * 2; return [Math.cos(a), 0, Math.sin(a)]; };
/** a quadratic curve through `n` + 1 points with a wander on it: [point, share of the way] */
function bough(a: V3, ctl: V3, b: V3, n: number, wander: number, r: Rng): V3[] {
  const out: V3[] = [];
  for (let j = 0; j <= n; j++) {
    const t = j / n;
    const q = add(add(mul(a, (1 - t) ** 2), mul(ctl, 2 * t * (1 - t))), mul(b, t * t));
    out.push(add(q, mul([r() - 0.5, r() - 0.5, r() - 0.5], wander * Math.sin(Math.PI * t))));
  }
  return out;
}

/** One pine, its foot at the origin on the snow. Its shape is the seed's; the wind sets which side its crown is on. */
export function growScots(seed: number, o: ScotsOptions): Grown {
  const r = mulberry(seed);
  const H = o.H;
  const thin = o.thin ?? 1;
  const tubes: Tube[] = [];
  const tufts: Tuft[] = [];
  const W: V3 = [o.wind[0], 0, o.wind[1]];

  // ---- the stem: a lean, a long bow, a shorter one across it, and a kink where an old leader was lost ----
  const la = (r() - 0.5) * 2.2;
  const leanDir: V3 = [W[0] * Math.cos(la) - W[2] * Math.sin(la), 0, W[0] * Math.sin(la) + W[2] * Math.cos(la)];
  const lean = 0.05 + r() * 0.14;
  const bowDir = level(r), bow = (0.02 + r() * 0.045) * H;
  const bow2Dir = level(r), bow2 = (0.008 + r() * 0.016) * H, ph = r() * 6.28;
  const sk = 0.46 + r() * 0.3;
  const kinkDir = norm(add(mul(W, 0.7), level(r))), kink = (0.03 + r() * 0.11) * H;
  const stem = (s: number): V3 => {
    const k = Math.max(0, (s - sk) / (1 - sk)) ** 1.25 * kink;
    const l = lean * H * Math.pow(Math.max(0, s), 1.3);
    const b1 = bow * Math.sin(Math.PI * s), b2 = bow2 * Math.sin(2 * Math.PI * s + ph) * Math.min(1, s * 4);
    return [leanDir[0] * l + bowDir[0] * b1 + bow2Dir[0] * b2 + kinkDir[0] * k, s * H * 0.93, leanDir[2] * l + bowDir[2] * b1 + bow2Dir[2] * b2 + kinkDir[2] * k];
  };
  const r0 = 0.036 + 0.0125 * H;
  const radius = (s: number) => r0 * Math.pow(1 - 0.84 * Math.min(1, Math.max(0, s)), 1.1) * (1 + 0.4 * Math.max(0, 1 - s / 0.07) ** 2) + 0.011;
  {
    const k: number[][] = [];
    const foot = stem(0);
    k.push([foot[0], -0.45, foot[2], radius(0)]);
    for (const s of [0, 0.03, 0.08, 0.15, 0.24, 0.33, 0.42, 0.51, 0.6, 0.68, 0.76, 0.84, 0.92, 1]) { const q = stem(s); k.push([q[0], q[1], q[2], radius(s)]); }
    tubes.push({ p: sweep(k, (rad) => Math.max(0.2, rad * 2.2) / Math.sqrt(thin)), kind: 0, sway: [0, 0.22], radial: thin < 1 ? 6 : 8 });
  }

  // ---- the limbs: where they leave the stem, which way, how far ----
  const scale = Math.pow(H / 6, 0.45);
  const base = 0.4 + r() * 0.17;
  const nL = Math.max(5, Math.round(4.6 + r() * 2.4 + (H - 5) * 0.7));
  const big = Math.floor(r() * Math.min(3, nL));
  const poor = 1 + Math.floor(r() * (nL - 1));
  interface End { p: V3; out: V3; size: number; from: V3; rad: number }
  const ends: End[] = [];
  let a = r() * 6.283;
  for (let j = 0; j < nL; j++) {
    const s = base + (0.97 - base) * Math.pow((j + 0.1 + 0.8 * r()) / nL, 0.92);
    const u = (s - base) / (1 - base);
    a += 2.1 + r() * 1.3;
    // drawn downwind: the limbs that grew into the wind are few and short
    const d0 = norm(add([Math.cos(a), 0, Math.sin(a)], mul(W, 0.5 + r() * 0.55)));
    const lee = dot(d0, W);
    let L = H * (0.17 + 0.2 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.95))) * (0.72 + 0.5 * r()) * (1 + 0.42 * lee);
    if (j === big) L *= 1.32;
    if (j === poor && j !== big) L *= 0.52;
    const rise = -0.16 + 0.95 * Math.pow(u, 1.25) + (r() - 0.5) * 0.4;
    const A = stem(s);
    const dir = norm([d0[0], rise, d0[2]]);
    // out and a little down under its own weight, drifting downwind, its end turned up
    const B = add(add(add(A, mul(dir, L)), mul(W, 0.13 * L)), [0, 0.2 * L, 0]);
    const ctl = add(add(mix(A, B, 0.5), [0, -0.3 * L - 0.04 * L * r(), 0]), mul(side(dir, r), 0.14 * L));
    const pts = bough(A, ctl, B, 7, 0.07 * L, r);
    const ra = Math.min(0.075, radius(s) * (0.36 + 0.2 * r()) * Math.min(1.15, Math.sqrt(L / (0.26 * H))));
    tubes.push({ p: sweep(pts.map((q, i) => [q[0], q[1], q[2], ra * (1 - (i / 7) * 0.8) + 0.004]), (rad) => Math.max(0.3, rad * 6) / thin), kind: 1, sway: [0.05, 0.55], radial: thin < 1 ? 3 : ra > 0.045 ? 5 : 4 });

    // a limb the wind has killed back ends bare; the rest end in needles
    const bare = j !== big && r() < 0.14;
    const endDir = norm(sub(pts[7], pts[5]));
    if (bare) deadSpray(tubes, pts[7], norm(add(endDir, [0, -0.2, 0])), 0.5 + r() * 0.5, 0.7, r, 0.009);
    else ends.push({ p: pts[7], out: endDir, size: 1.1, from: pts[6], rad: ra * 0.22 });

    // its side boughs, each to a pad of its own
    const nS = (L > 0.22 * H ? 2 : 1) + (j === big ? 1 : 0) + (r() < 0.45 ? 1 : 0);
    for (let q = 0; q < nS; q++) {
      const t = 0.3 + 0.58 * ((q + r()) / nS);
      const f = Math.min(6.999, t * 7);
      const P = mix(pts[Math.floor(f)], pts[Math.floor(f) + 1], f % 1);
      const along = norm(sub(pts[Math.floor(f) + 1], pts[Math.floor(f)]));
      const flat = norm([along[0], 0, along[2]]);
      const turn = (q % 2 ? 1 : -1) * (0.7 + r() * 0.75) * (r() < 0.15 ? -1 : 1);
      const sd: V3 = [flat[0] * Math.cos(turn) - flat[2] * Math.sin(turn), 0.18 + r() * 0.5, flat[0] * Math.sin(turn) + flat[2] * Math.cos(turn)];
      const l = L * (0.26 + 0.3 * r()) * (1.1 - t * 0.45);
      const E = add(add(P, mul(norm(sd), l)), mul(W, 0.1 * l));
      const c2 = add(mix(P, E, 0.5), [(r() - 0.5) * 0.2 * l, -0.2 * l, (r() - 0.5) * 0.2 * l]);
      const sp = bough(P, c2, E, 4, 0.05 * l, r);
      const rs = Math.max(0.009, ra * (1 - t * 0.6) * 0.5);
      tubes.push({ p: sp.flatMap((v, i) => [v[0], v[1], v[2], rs * (1 - (i / 4) * 0.6)]), kind: rs > 0.016 ? 1 : 3, sway: [0.2, 0.75], radial: rs > 0.016 ? 4 : 3 });
      ends.push({ p: E, out: norm(sub(sp[4], sp[2])), size: 0.78 + 0.3 * r(), from: sp[3], rad: rs * 0.4 });
    }
  }
  // the stem's own end, bent over downwind
  {
    const T = stem(1);
    ends.push({ p: add(T, [0, 0.12, 0]), out: norm(add(sub(T, stem(0.9)), mul(W, 0.6))), size: 1.05, from: stem(0.97), rad: 0.012 });
  }
  // short boughs straight off the upper stem, which fill the crown's heart
  const inner = 2 + Math.floor(r() * 2.6);
  for (let i = 0; i < inner; i++) {
    const s = base + (1 - base) * (0.3 + 0.66 * ((i + r()) / inner));
    const A = stem(s);
    const d = norm(add(add(level(r), mul(W, 0.45)), [0, 0.45 + r() * 0.7, 0]));
    const l = (0.35 + r() * 0.5) * scale;
    const E = add(A, mul(d, l));
    const sp = bough(A, add(mix(A, E, 0.5), [0, -0.12 * l, 0]), E, 3, 0.04 * l, r);
    tubes.push({ p: sp.flatMap((v, k) => [v[0], v[1], v[2], 0.016 * (1 - (k / 3) * 0.55)]), kind: 3, sway: [0.15, 0.6], radial: 3 });
    ends.push({ p: E, out: d, size: 0.72 + 0.25 * r(), from: sp[2], rad: 0.006 });
  }

  // dead stubs and a bare spray or two on the stem below the crown
  const stubs = 2 + Math.floor(r() * 3);
  for (let i = 0; i < stubs; i++) {
    const s = base * (0.36 + 0.6 * r());
    const A = stem(s);
    const d = norm(add(add(level(r), mul(W, 0.3)), [0, -0.1 + r() * 0.3, 0]));
    const l = 0.15 + r() * r() * 0.75;
    if (l > 0.5 && r() < 0.6) deadSpray(tubes, add(A, mul(d, radius(s) * 0.5)), norm(add(d, [0, -0.25, 0])), l + 0.3, 0.4, r, 0.012);
    else tubes.push({ p: twig(add(A, mul(d, radius(s) * 0.4)), add(A, mul(d, radius(s) + l)), [(r() - 0.5) * 0.06, -0.04 * r(), (r() - 0.5) * 0.06], 0.016, 0.005), kind: 2, sway: [0, 0.25], radial: 4 });
  }

  // ---- the pads: twig tips in a low dome over each bough's end, no two nearer than a shoot's breadth ----
  const gap = 0.182 / Math.sqrt(thin);
  const shootLen = 0.215 / Math.pow(thin, 0.4);
  const bucket = new Map<number, V3[]>();
  const bkey = (p: V3) => (Math.floor(p[0] / gap) + 512) * 1048576 + (Math.floor(p[1] / gap) + 512) * 1024 + (Math.floor(p[2] / gap) + 512);
  const crowded = (p: V3) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const q = bucket.get(bkey([p[0] + i * gap, p[1] + j * gap, p[2] + k * gap]));
      if (q) for (const t of q) if (len(sub(t, p)) < gap) return true;
    }
    return false;
  };
  for (const e of ends) {
    const R = (0.4 + 0.3 * r()) * e.size * scale;
    const flat = norm([e.out[0], 0, e.out[2]]);
    const across: V3 = [-flat[2], 0, flat[0]];
    const c = add(add(e.p, mul(flat, R * 0.3)), [0, 0.06, 0]);
    const dome = 0.16 + 0.42 * R;
    const tilt = (r() - 0.5) * 0.3;
    const tips: V3[] = [];
    const tries = Math.round(175 * R * R * thin + 12);
    for (let n = 0; n < tries; n++) {
      const rho = Math.sqrt(r()), th = r() * 6.283;
      // ragged at its rim: the pad is not a disc
      const rim = 1 + 0.28 * Math.sin(th * 3 + seed) + 0.16 * Math.sin(th * 5 + 2 * seed);
      const x = Math.cos(th) * rho * R * 1.22 * rim, z = Math.sin(th) * rho * R * rim;
      const y = dome * (1 - rho * rho) * (0.7 + 0.5 * r()) + tilt * x - (r() < 0.2 ? 0.14 * r() : 0);
      const p = add(add(add(c, mul(flat, x)), mul(across, z)), [0, y, 0]);
      if (crowded(p)) continue;
      const bk = bkey(p);
      if (!bucket.has(bk)) bucket.set(bk, []);
      bucket.get(bk)!.push(p);
      tips.push(p);
    }
    if (tips.length < 3) continue;
    const hub = e.p;
    // boughs to the pad's far reaches, as the hero's pads have them
    const boughs: number[][] = [];
    const nb = Math.max(2, Math.min(thin < 1 ? 3 : 4, Math.round(tips.length / 7)));
    const targets: V3[] = [];
    for (let i = 0; i < nb; i++) {
      let best = tips[0], bd = -1;
      for (const t of tips) { const d = Math.min(len(sub(t, hub)), ...targets.map((q) => len(sub(q, t)))); if (d > bd) { bd = d; best = t; } }
      targets.push(best);
    }
    for (const T of targets) {
      const l = len(sub(T, hub));
      const ctl = add(mix(hub, T, 0.5), [(r() - 0.5) * 0.2 * l, -0.18 * l, (r() - 0.5) * 0.2 * l]);
      const kk: number[] = [];
      for (let j = 0; j <= 1; j++) {
        const t = j * 0.86;
        const q = add(add(mul(hub, (1 - t) ** 2), mul(ctl, 2 * t * (1 - t))), mul(T, t * t));
        kk.push(q[0], q[1], q[2], Math.max(0.0045, e.rad + 0.004) * (1 - t * 0.5));
      }
      boughs.push(kk);
      tubes.push({ p: kk, kind: 3, sway: [0.5, 0.85], radial: 3 });
    }
    const low: V3 = [hub[0], hub[1] - 0.7, hub[2]];
    for (const T of tips) {
      let B: V3 = hub, bd = Infinity;
      for (const b of boughs) for (let i = 1; i < b.length / 4; i++) { const q = at(b, i); const d = len(sub(q, T)); if (d < bd) { bd = d; B = q; } }
      const out = norm(sub(T, low));
      const bowv: V3 = [(r() - 0.5) * 0.1 * bd, -0.14 * bd, (r() - 0.5) * 0.1 * bd];
      const tw = twig(B, T, bowv, 0.0055, 0.0036);
      if (bd > 0.5 && thin >= 1) tubes.push({ p: [tw[0], tw[1], tw[2], tw[3], tw[8], tw[9], tw[10], tw[11]], kind: 3, sway: [0.7, 1], radial: 3 });
      const mid: V3 = [tw[4], tw[5], tw[6]];
      const lead = norm(add(add(mul(norm(sub(T, mid)), 0.8), mul(out, 0.55)), [0, 0.4, 0]));
      const n = norm(add(out, [0, 0.5, 0]));
      shoots(tufts, T, lead, n, shootLen, 1, r, 2);
      if (bd > 0.22 && r() < 0.45) tufts.push({ p: add(mix(B, T, 0.6 + r() * 0.15), mul(bowv, 0.9)), dir: splay(lead, 0.8 + r() * 0.5, r), n, len: shootLen * 0.8, sway: 0.9, lamp: 0, sky: 1 });
    }
    // the pad's heart: a few larger shoots under the dome, in its shade, so the sky does not show through it
    const fill = Math.round((1.5 + 5 * R * R) * Math.sqrt(thin));
    for (let i = 0; i < fill; i++) {
      const rho = Math.sqrt(r()) * 0.6, th = r() * 6.283;
      const p = add(add(add(c, mul(flat, Math.cos(th) * rho * R * 1.2)), mul(across, Math.sin(th) * rho * R)), [0, dome * (0.15 + 0.3 * r()) - 0.05, 0]);
      const d = norm([(r() - 0.5) * 0.9, 1, (r() - 0.5) * 0.9]);
      tufts.push({ p, dir: d, n: norm(add(norm(sub(p, low)), [0, 0.5, 0])), len: shootLen * (1.45 + 0.4 * r()), sway: 0.9, lamp: 0, sky: 1 });
    }
    // a dead grey branchlet hangs under some of the lower pads
    if (e.p[1] < H * (base + 0.25) && r() < 0.35 * Math.sqrt(thin)) {
      const d = norm(add(add(mul(flat, 0.5), [0, -0.8, 0]), mul(side(UPV, r), 0.3)));
      deadSpray(tubes, e.from, d, 0.4 + r() * 0.5, 0.8, r);
    }
  }

  occlude(tufts, null);
  for (const t of tufts) t.lamp = 0;
  return { tubes, tufts };
}
