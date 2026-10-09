// The Scots pines of the stand at the back right of the cover photograph (the dark trees along its right
// horizon), grown as the hero pine is made (tree-grow.ts): a stem, limbs, and pads of twig tips that carry the
// same needle shoots. They are subarctic pines as his frame shows them: narrow and dark, the stem bare for its
// lower third but for dead stubs and swept downwind at its foot, the crown a column of short limbs in whorls,
// widest low and drawn in to a point (or flat where the leader was lost), broken into layers with sky between,
// the limbs reaching a little further downwind. No umbrella, no tiers of cards. Pure: no three, no DOM.
import type { V3 } from './tree-trace';
import { UPV, add, at, deadSpray, dot, len, mix, mul, mulberry, norm, occlude, shoots, side, splay, sub, sweep, twig, type Grown, type Rng, type Tube, type Tuft } from './tree-grow';

export interface ScotsOptions {
  /** how tall it stands, metres */
  H: number;
  /** the unit vector the wind blows toward, in x and z */
  wind: [number, number];
  /** 1 is everything; 0.5 about half the shoots, each a little larger */
  thin?: number;
  /** wind-shorn scrub (the band at the back left): crowned to the snow, broad, its top flattened */
  scrub?: boolean;
}

/** a level unit vector, any way round */
const level = (r: Rng): V3 => { const a = r() * Math.PI * 2; return [Math.cos(a), 0, Math.sin(a)]; };
/** a quadratic curve through `n` + 1 points with a wander on it */
function bough(a: V3, ctl: V3, b: V3, n: number, wander: number, r: Rng): V3[] {
  const out: V3[] = [];
  for (let j = 0; j <= n; j++) {
    const t = j / n;
    const q = add(add(mul(a, (1 - t) ** 2), mul(ctl, 2 * t * (1 - t))), mul(b, t * t));
    out.push(add(q, mul([r() - 0.5, r() - 0.5, r() - 0.5], wander * Math.sin(Math.PI * t))));
  }
  return out;
}

/** A pad's place: the bough's end, which way it reaches, its radius in metres, the knot before the end, the twig's radius there. */
interface End { p: V3; out: V3; R: number; from: V3; rad: number }

/** One pine, its foot at the origin on the snow. Its shape is the seed's; the wind sets its lean and which side its limbs reach. */
export function growScots(seed: number, o: ScotsOptions): Grown {
  const r = mulberry(seed);
  const H = o.H;
  const thin = o.thin ?? 1;
  const tubes: Tube[] = [];
  const tufts: Tuft[] = [];
  const W: V3 = [o.wind[0], 0, o.wind[1]];
  const turnW = (a: number): V3 => [W[0] * Math.cos(a) - W[2] * Math.sin(a), 0, W[0] * Math.sin(a) + W[2] * Math.cos(a)];

  // ---- the stem: swept downwind at its foot (the snow's creep and the wind on a sapling), then nearly upright,
  // with a slow wander; a third of them lost their leader and carry a flatter, bent-over top ----
  const leanDir = turnW((r() - 0.5) * 0.9);
  const sweepAmt = (0.05 + r() * 0.08) * H;
  const sweepK = 0.4 + r() * 0.25;
  const wanderDir = level(r), wander = (0.008 + r() * 0.016) * H, ph = r() * 6.28;
  const scrubby = !!o.scrub;
  const lost = r() < (scrubby ? 0.6 : 0.3);
  const kinkDir = norm(add(mul(W, 0.8), level(r)));
  const kink = lost ? (0.04 + r() * 0.05) * H : 0;
  const sk = 0.78 + r() * 0.1;
  const stem = (s: number): V3 => {
    const q = Math.min(1, Math.max(0, s) / sweepK);
    const sw = sweepAmt * (1 - (1 - q) * (1 - q));
    const w = wander * Math.sin(Math.PI * 1.5 * s + ph) * s;
    const k = kink * Math.max(0, (s - sk) / (1 - sk)) ** 1.2;
    return [leanDir[0] * sw + wanderDir[0] * w + kinkDir[0] * k, s * H * 0.95, leanDir[2] * sw + wanderDir[2] * w + kinkDir[2] * k];
  };
  const r0 = 0.03 + 0.011 * H;
  const radius = (s: number) => r0 * Math.pow(1 - 0.86 * Math.min(1, Math.max(0, s)), 1.05) * (1 + 0.35 * Math.max(0, 1 - s / 0.06) ** 2) + 0.008;
  {
    const k: number[][] = [];
    const foot = stem(0);
    k.push([foot[0], -0.45, foot[2], radius(0)]);
    for (const s of [0, 0.03, 0.07, 0.12, 0.18, 0.25, 0.33, 0.42, 0.51, 0.6, 0.68, 0.76, 0.84, 0.92, 1]) { const q = stem(s); k.push([q[0], q[1], q[2], radius(s)]); }
    tubes.push({ p: sweep(k, (rad) => Math.max(0.18, rad * 2.2) / Math.sqrt(thin)), kind: 0, sway: [0, 0.2], radial: thin < 1 ? 5 : 7 });
  }

  // ---- the crown: whorls of short limbs up the stem, some whorls lost (the layers), widest low ----
  const cb = scrubby ? 0.03 + r() * 0.1 : 0.3 + r() * 0.15;
  const Rmax = H * (scrubby ? 0.3 + r() * 0.12 : 0.15 + r() * 0.06);
  // the stand's pines are small for their age (the cover's angles put them at 2 to 3.5 m on the slab): their pads
  // and shoots are drawn to their size, so each reads as a grown pine seen further off and not as a bush
  const k = Math.min(1.1, Math.max(0.45, H / 5));
  const topS = lost ? 0.92 : 0.975;
  const ends: End[] = [];
  /** the crown's reach at u (0 its foot, 1 its top), a share of Rmax: a short skirt, widest a fifth of the way up, drawn in to the top */
  const reach = (u: number) => Math.min(1, 0.6 + 2.5 * u) * Math.pow(Math.max(0, 1 - u), lost ? 0.6 : 1.05);
  // a season's growth between whorls, shorter high on a stunted tree
  const step0 = (0.17 + r() * 0.07) * Math.pow(H / 4.5, 0.6);
  let a = r() * 6.283;
  let vigour = 1;
  for (let s = cb; s < topS; ) {
    const u = (s - cb) / (1 - cb);
    // layers: a run of strong whorls, then a weak or lost one
    vigour = 0.55 * vigour + 0.45 * (0.6 + 0.8 * r());
    const lostWhorl = u < 0.85 && r() < 0.2;
    if (!lostWhorl) {
      const n = u > 0.8 ? 2 : 3 + Math.floor(r() * 2);
      for (let j = 0; j < n; j++) {
        a += 2.2 + r() * 1.1;
        const A = stem(s + (r() - 0.5) * 0.015);
        // drawn downwind
        const d0 = norm(add([Math.cos(a), 0, Math.sin(a)], mul(W, 0.3 + r() * 0.3)));
        const lee = dot(d0, W);
        const L = Rmax * reach(u) * vigour * (0.7 + 0.5 * r()) * (1 + 0.3 * lee);
        if (L < 0.1) continue;
        // low limbs droop, high ones rise
        const rise = -0.18 + 0.75 * Math.pow(u, 1.3) + (r() - 0.5) * 0.25;
        const dir = norm([d0[0], rise, d0[2]]);
        // out, sagging under its own weight, its end turned up
        const B = add(add(A, mul(dir, L)), [0, 0.1 * L, 0]);
        const ctl = add(add(mix(A, B, 0.5), [0, -0.16 * L, 0]), mul(side(dir, r), 0.08 * L));
        const pts = bough(A, ctl, B, 5, 0.06 * L, r);
        const ra = Math.min(0.04, radius(s) * (0.3 + 0.15 * r())) * Math.min(1, 0.5 + L / Rmax * 0.6);
        tubes.push({ p: sweep(pts.map((q, i) => [q[0], q[1], q[2], ra * (1 - (i / 5) * 0.75) + 0.003]), (rad) => Math.max(0.22, rad * 6) / thin), kind: ra > 0.016 ? 1 : 3, sway: [0.05, 0.6], radial: ra > 0.025 ? 4 : 3 });
        // a limb the wind has killed back ends bare (more of them low and on the windward side)
        if (r() < 0.08 + 0.12 * (1 - u) * (0.5 - 0.5 * lee)) {
          deadSpray(tubes, pts[5], norm(add(sub(pts[5], pts[4]), [0, -0.2, 0])), 0.3 + r() * 0.35, 0.7, r, 0.007);
          continue;
        }
        const endDir = norm(sub(pts[5], pts[3]));
        const Re = k * (0.17 + 0.27 * Math.min(1, L / (Rmax * 0.9))) * (0.85 + 0.3 * r());
        ends.push({ p: pts[5], out: endDir, R: Re, from: pts[4], rad: ra * 0.25 });
        // foliage along the limb's outer half too, as a pine carries it: a smaller pad part way out
        if (L > 0.22 * k) ends.push({ p: add(pts[3], [0, 0.03 * k, 0]), out: norm(sub(pts[4], pts[2])), R: Re * (0.6 + 0.15 * r()), from: pts[2], rad: ra * 0.4 });
        // a longer limb carries a second pad off its side, part way out
        if (L > 0.35 * k && r() < 0.7) {
          const P = pts[3];
          const sd = norm(add(mul(norm([dir[0], 0, dir[2]]), 0.6), mul(side(UPV, r), 0.8)));
          const l = L * (0.25 + 0.2 * r());
          const E = add(P, add(mul(sd, l), [0, 0.06, 0]));
          const sp = bough(P, add(mix(P, E, 0.5), [0, -0.05 * l, 0]), E, 3, 0.04 * l, r);
          tubes.push({ p: sp.flatMap((v, i) => [v[0], v[1], v[2], Math.max(0.006, ra * 0.5) * (1 - (i / 3) * 0.5)]), kind: 3, sway: [0.3, 0.75], radial: 3 });
          ends.push({ p: E, out: norm(sub(sp[3], sp[1])), R: k * (0.13 + 0.08 * r()), from: sp[2], rad: 0.004 });
        }
      }
    }
    s += (step0 * (0.8 + 0.4 * r()) * (1 - 0.35 * u)) / H;
  }
  // the leader: small pads stacked up its last half metre, so the top comes to a point (or a bent tuft where it was lost)
  {
    const T = stem(1);
    ends.push({ p: add(T, [0, 0.05, 0]), out: norm(add(sub(T, stem(0.95)), mul(W, lost ? 0.8 : 0.15))), R: k * (lost ? 0.22 : 0.1), from: stem(0.98), rad: 0.01 });
    for (const [ds, R] of [[0.04, 0.12], [0.08, 0.15], [0.12, 0.17]] as const) {
      const P = stem(1 - ds);
      const d = norm(add(level(r), [0, 1.0, 0]));
      ends.push({ p: add(P, mul(d, 0.06 * k)), out: d, R: k * R * (lost ? 1.3 : 1), from: P, rad: 0.008 });
    }
  }

  // dead stubs and a bare spray or two on the stem below the crown
  const stubs = 3 + Math.floor(r() * 4);
  for (let i = 0; i < stubs; i++) {
    const s = cb * (0.3 + 0.68 * r());
    const A = stem(s);
    const d = norm(add(add(level(r), mul(W, 0.3)), [0, -0.1 + r() * 0.3, 0]));
    const l = 0.1 + r() * r() * 0.55;
    if (l > 0.35 && r() < 0.6) deadSpray(tubes, add(A, mul(d, radius(s) * 0.5)), norm(add(d, [0, -0.25, 0])), l + 0.2, 0.4, r, 0.01);
    else tubes.push({ p: twig(add(A, mul(d, radius(s) * 0.4)), add(A, mul(d, radius(s) + l)), [(r() - 0.5) * 0.05, -0.03 * r(), (r() - 0.5) * 0.05], 0.013, 0.004), kind: 2, sway: [0, 0.25], radial: 3 });
  }

  // ---- the pads: twig tips in a low dome over each bough's end, no two nearer than a shoot's breadth ----
  const gap = (0.182 * Math.pow(k, 0.6)) / Math.sqrt(thin);
  const shootLen = (0.2 * Math.pow(k, 0.6)) / Math.pow(thin, 0.4);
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
    const R = e.R;
    const flat = norm([e.out[0], 0, e.out[2]]);
    const across: V3 = [-flat[2], 0, flat[0]];
    const c = add(add(e.p, mul(flat, R * 0.25)), [0, 0.04, 0]);
    // a low plate: the layers read as layers
    const dome = 0.04 * k + 0.32 * R;
    const tilt = (r() - 0.5) * 0.3;
    const tips: V3[] = [];
    const tries = Math.round(6.3 * (R / gap) ** 2 + 8);
    for (let n = 0; n < tries; n++) {
      const rho = Math.sqrt(r()), th = r() * 6.283;
      // ragged at its rim: the pad is not a disc
      const rim = 1 + 0.28 * Math.sin(th * 3 + seed) + 0.16 * Math.sin(th * 5 + 2 * seed);
      const x = Math.cos(th) * rho * R * 1.2 * rim, z = Math.sin(th) * rho * R * rim;
      const y = dome * (1 - rho * rho) * (0.7 + 0.5 * r()) + tilt * x - (r() < 0.2 ? 0.12 * r() : 0);
      const p = add(add(add(c, mul(flat, x)), mul(across, z)), [0, y, 0]);
      if (crowded(p)) continue;
      const bk = bkey(p);
      if (!bucket.has(bk)) bucket.set(bk, []);
      bucket.get(bk)!.push(p);
      tips.push(p);
    }
    if (tips.length < 3) {
      // too small a pad for a plate: a whorl of shoots at the bough's end (the leader's own tip among them)
      const lead = norm(add(e.out, [0, 0.9, 0]));
      shoots(tufts, add(e.p, mul(lead, shootLen * 0.4)), lead, norm(add(e.out, [0, 1, 0])), shootLen, 1, r, 4);
      continue;
    }
    const hub = e.p;
    // boughs to the pad's far reaches, as the hero's pads have them
    const boughs: number[][] = [];
    const nb = Math.max(2, Math.min(3, Math.round(tips.length / 8)));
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
    const low: V3 = [hub[0], hub[1] - 0.6 * k, hub[2]];
    for (const T of tips) {
      let B: V3 = hub, bd = Infinity;
      for (const b of boughs) for (let i = 1; i < b.length / 4; i++) { const q = at(b, i); const d = len(sub(q, T)); if (d < bd) { bd = d; B = q; } }
      const out = norm(sub(T, low));
      const bowv: V3 = [(r() - 0.5) * 0.1 * bd, -0.14 * bd, (r() - 0.5) * 0.1 * bd];
      const tw = twig(B, T, bowv, 0.005, 0.0034);
      if (bd > 0.4 && thin >= 1) tubes.push({ p: [tw[0], tw[1], tw[2], tw[3], tw[8], tw[9], tw[10], tw[11]], kind: 3, sway: [0.7, 1], radial: 3 });
      const mid: V3 = [tw[4], tw[5], tw[6]];
      const lead = norm(add(add(mul(norm(sub(T, mid)), 0.8), mul(out, 0.55)), [0, 0.4, 0]));
      const n = norm(add(out, [0, 0.5, 0]));
      shoots(tufts, T, lead, n, shootLen, 1, r, 2);
      if (bd > 0.2 && r() < 0.4) tufts.push({ p: add(mix(B, T, 0.6 + r() * 0.15), mul(bowv, 0.9)), dir: splay(lead, 0.8 + r() * 0.5, r), n, len: shootLen * 0.8, sway: 0.9, lamp: 0, sky: 1 });
    }
    // the pad's heart: a few larger shoots under the plate, in its shade, so the sky does not show through it
    const fill = Math.round((1.5 + 5 * R * R) * Math.sqrt(thin));
    for (let i = 0; i < fill; i++) {
      const rho = Math.sqrt(r()) * 0.6, th = r() * 6.283;
      const p = add(add(add(c, mul(flat, Math.cos(th) * rho * R * 1.2)), mul(across, Math.sin(th) * rho * R)), [0, dome * (0.15 + 0.3 * r()) - 0.04, 0]);
      const d = norm([(r() - 0.5) * 0.9, 1, (r() - 0.5) * 0.9]);
      tufts.push({ p, dir: d, n: norm(add(norm(sub(p, low)), [0, 0.5, 0])), len: shootLen * (1.45 + 0.4 * r()), sway: 0.9, lamp: 0, sky: 1 });
    }
  }

  occlude(tufts, null);
  // a stand seen against the aurora is near black (his frame: sRGB 1, 1, 1 in the crowns); its needles take little of the sky
  for (const t of tufts) { t.lamp = 0; t.sky *= 0.6; }
  return { tubes, tufts };
}
