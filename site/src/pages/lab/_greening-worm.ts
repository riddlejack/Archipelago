// The worm, three frozen states over the dune field (lab: /lab/greening-dunes/?worm=sign|breach|maw).
// An original creature made of the dune, never seen standing clear: only what it does to the sand.
//   sign    a crest that travels: one ridge higher than its neighbours, its ripples torn, sand ripping off it,
//           and a collapsed trench trailing behind it through the faces it crossed
//   breach  the instant the sign's swell bursts: its crest splits along its length and a low plated back rolls
//           through the gap (nine large bands, each a lit edge over a dark gap), most of it lost in its own dust
//           and in the sheets of sand sliding off both sides. The trench still leads to it.
//   maw     no body: the near face itself opens. A sinkhole foreshortened by the slope, an iris of large plates
//           of sand turning in to a dark throat, sand pouring in over the rim from every side, the ripples round
//           it dragged inward, dust rising out of it downwind. The sign's trench runs into it.
// Not the films' design: no ring of needle teeth, no three-lobed mouth, no lettering, no names.
//
// Everything is drawn in screen space, column by column (see _greening-dunes.ts): the CPU writes, per pixel
// column, what each state needs into rows of the profile texture; the shaders (_greening-worm-glsl.ts) draw
// from that. Shapes are fractions of the canvas (x of the width, y of the height from the top).

export type WormState = 'off' | 'sign' | 'breach' | 'maw';
export const WORM_STATES: WormState[] = ['off', 'sign', 'breach', 'maw'];
export const KIND: Record<WormState, number> = { off: 0, sign: 1, breach: 2, maw: 3 };

export type Pts = [number, number][];

// Monotone cubic through control points (Fritsch-Carlson): no overshoot, flat at every peak and hollow.
export function curve(pts: Pts): (x: number) => number {
  const n = pts.length;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  if (n === 1) return () => ys[0];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = new Array<number>(n);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0] + m[0] * (x - xs[0]);
    if (x >= xs[n - 1]) return ys[n - 1] + m[n - 1] * (x - xs[n - 1]);
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

// 1D value noise for crest irregularity (deterministic)
function hash1(p: number) { p = (p * 0.1031) % 1; if (p < 0) p += 1; p *= p + 33.33; p *= p + p; return p - Math.floor(p); }
export function noise1(x: number) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash1(i) + (hash1(i + 1) - hash1(i)) * u; }
export const fbm1 = (x: number) => 0.6 * noise1(x) + 0.28 * noise1(x * 2.13 + 5.1) + 0.12 * noise1(x * 4.37 + 9.7) - 0.5;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- sign: the travelling crest (slot 2, between the S-crested ridge and the far ridges) -----------------

// where it stands proud of the ridge in front of it, as a share of the way from that ridge's crest (hidden) to
// its own crest line
const SWELL_LINE: Pts = [[0.27, 0.56], [0.33, 0.505], [0.40, 0.455], [0.48, 0.418], [0.56, 0.392], [0.63, 0.374], [0.68, 0.368], [0.72, 0.376], [0.76, 0.395], [0.8, 0.43], [0.84, 0.475], [0.88, 0.52]];
const SWELL_ENV = (x: number) => smooth(0.27, 0.36, x) * (1 - smooth(0.84, 0.9, x));
// the sand ripping off it, streaming back over the trench: a ribbon per column (centre, half height, strength)
const SIGN_DUST_Y: Pts = [[-0.05, 0.47], [0.1, 0.47], [0.2, 0.465], [0.3, 0.45], [0.4, 0.415], [0.5, 0.385], [0.6, 0.36], [0.68, 0.35], [0.76, 0.37], [0.84, 0.42]];
const SIGN_DUST_H: Pts = [[-0.05, 0.075], [0.2, 0.065], [0.4, 0.05], [0.6, 0.04], [0.8, 0.035]];
const SIGN_DUST_S: Pts = [[-0.05, 0.12], [0.1, 0.24], [0.25, 0.4], [0.4, 0.55], [0.55, 0.66], [0.66, 0.7], [0.75, 0.55], [0.82, 0.25], [0.88, 0.0]];
// the trench behind it: its centre line down the faces it crossed and its half-width (fractions of the height)
const TRENCH_Y: Pts = [[-0.03, 0.83], [0.03, 0.775], [0.09, 0.722], [0.16, 0.672], [0.24, 0.622], [0.30, 0.588], [0.345, 0.566]];
const TRENCH_W: Pts = [[-0.03, 0.034], [0.05, 0.026], [0.1, 0.02], [0.2, 0.013], [0.3, 0.0095], [0.345, 0.008]];

// ---- breach: the same swell, burst ---------------------------------------------------------------------
// the split runs along the crest from x 0.40 to 0.82; its near lip slumps a little toward the lens
const SPLIT = (x: number) => smooth(0.4, 0.46, x) * (1 - smooth(0.77, 0.82, x));
// how far the back stands over the swell's crest (fraction of the height): low and long, its highest a little
// right of the middle, the head end (right) going down more steeply than the tail
const BACK_H: Pts = [[0.395, 0], [0.43, 0.028], [0.48, 0.05], [0.55, 0.066], [0.62, 0.075], [0.68, 0.072], [0.73, 0.058], [0.77, 0.035], [0.8, 0.012], [0.82, 0]];
// the bands' edges along it (x), a little narrower toward the head
const BACK_EDGES = [0.392, 0.452, 0.508, 0.561, 0.611, 0.657, 0.7, 0.741, 0.78, 0.826];
const BACK_R = 0.085;                       // the radius of its cross-section (fraction of the height)
// its dust: as strong as the sign's plume over its tail half, thinning toward the head, so the head end's
// bands are the part seen clearly
const BACK_DUST_S: Pts = [[0.36, 0.7], [0.44, 0.86], [0.52, 0.86], [0.6, 0.74], [0.66, 0.6], [0.72, 0.56], [0.78, 0.6], [0.84, 0.5], [0.9, 0.2]];
// the billows boiling off it: thick over the tail, thinning toward the head, kicked up again where the head goes
// down into the sand
const BACK_CLOUD: Pts = [[0.38, 0.85], [0.48, 0.92], [0.56, 0.86], [0.62, 0.66], [0.67, 0.44], [0.71, 0.38], [0.75, 0.55], [0.79, 0.85], [0.83, 0.9], [0.87, 0.6]];

// ---- maw: the sinkhole in the near face ------------------------------------------------------------------
// centre and semi-axes (cx, a of the width; cy, b of the height): about a third of the width, foreshortened by
// the slope; just under the near face's crest on its left half, where that face runs on into the ridge behind
const SINK = { cx: 0.34, cy: 0.78, a: 0.165, b: 0.095 };
// its throat: centre in units of the semi-axes (pushed toward the lens: we look into it over the near rim),
// radius, and how far the plates turn on their way in (radians)
const SINK_THROAT = [0.05, 0.3, 0.45, 1.5];
// the trench runs in from the lower left, as the sign's does, and ends at the hole's left tip
const TRENCH_Y_MAW: Pts = [[-0.03, 0.858], [0.03, 0.82], [0.09, 0.797], [0.14, 0.786], [0.19, 0.781], [0.24, 0.78]];
const TRENCH_W_MAW: Pts = [[-0.03, 0.034], [0.05, 0.027], [0.12, 0.021], [0.19, 0.017], [0.24, 0.016]];

export interface WormBuild {
  kind: number;
  slotA: Float32Array | null;   // slot 2, row A (sign, breach: the swell's crest, slope, lit sliver, slip)
  slotB: Float32Array | null;   // slot 2, row B
  // extra profile rows, 4 floats per column: 14 the trench; 15 the creature's dust ribbon; 18, 19 the back
  rows: Record<number, Float32Array>;
  // crest edits on the ground layers (the trench's notches), in px, added to the crest
  notch: (slot: number, x: number) => number;
  slot2Mean: number;            // slot 2's mean crest, px (its ripples)
  uniforms: { band: number[]; sink: number[]; sink2: number[] };
}

// crestOf(slot, x) gives a ground layer's crest as a fraction of the height (before edits)
export function buildWorm(state: WormState, cw: number, ch: number, crestOf: (slot: number, x: number) => number): WormBuild {
  const kind = KIND[state];
  const out: WormBuild = { kind, slotA: null, slotB: null, rows: {}, notch: () => 0, slot2Mean: 2 * ch, uniforms: { band: new Array(10).fill(-1), sink: [0, 0, 1, 1], sink2: [0, 0, 0.3, 0] } };
  const X = (ix: number) => (ix + 0.5) / cw;
  const slope = (a: Float32Array, o: number) => {
    for (let ix = 0; ix < cw; ix++) {
      const p = Math.max(0, ix - 1), q = Math.min(cw - 1, ix + 1);
      a[ix * 4 + o + 1] = (a[q * 4 + o] - a[p * 4 + o]) / (q - p);
    }
  };

  if (kind === 1 || kind === 2) {
    const breach = kind === 2;
    // slot 2 is a ground layer: hidden behind the S-crested ridge except where it rides up
    const line = curve(SWELL_LINE);
    const A = new Float32Array(cw * 4), B = new Float32Array(cw * 4), E = new Float32Array(cw * 4);
    const crest = new Float32Array(cw);       // the swell's crest before the split and without its tears (px)
    const ty = curve(TRENCH_Y), tw = curve(TRENCH_W);
    let mean = 0;
    for (let ix = 0; ix < cw; ix++) {
      const x = X(ix);
      const hidden = crestOf(1, x) + 0.03;
      const env = SWELL_ENV(x);
      // the crest is torn: small breaks along it
      const torn = 0.0022 * fbm1(x * 140 + 3) + 0.0014 * fbm1(x * 420 + 8);
      const y = hidden + (line(x) + torn - hidden) * env;
      crest[ix] = (hidden + (line(x) - hidden) * env) * ch;
      A[ix * 4] = y * ch;
      A[ix * 4 + 2] = (0.004 + 0.008 * smooth(0.55, 0.74, x)) * ch * env;              // lit sliver, widest at the bow
      A[ix * 4 + 3] = 0.035 * ch * smooth(0.3, 0.42, x) * (1 - smooth(0.55, 0.66, x)); // shade under its trailing crest
      B[ix * 4] = env > 0.05 ? smooth(0.05, 0.4, env) : 0;                               // sand ripping off it
      B[ix * 4 + 2] = 0.04 * smooth(0.6, 0.74, x);                                       // the bow lit a little more
      B[ix * 4 + 3] = env;                                                               // disturbance
      if (breach) {
        // the split: the near lip slumps toward the lens, ragged, a raw shaded wall under its broken edge
        const sp = SPLIT(x);
        A[ix * 4] += sp * (0.013 + 0.007 * fbm1(x * 70 + 2) + 0.003 * fbm1(x * 330 + 6)) * ch;
        A[ix * 4 + 2] = A[ix * 4 + 2] * (1 - sp) + sp * 0.003 * ch;
        A[ix * 4 + 3] = Math.max(A[ix * 4 + 3], sp * 0.022 * ch);
      }
      mean += A[ix * 4];
      // the trench
      if (x < 0.36) {
        E[ix * 4] = ty(x) * ch;
        E[ix * 4 + 2] = tw(x) * ch;
        E[ix * 4 + 3] = 1 - smooth(0.335, 0.36, x);
      }
    }
    slope(A, 0); slope(E, 0);
    out.slot2Mean = mean / cw;
    const dY = curve(SIGN_DUST_Y), dH = curve(SIGN_DUST_H), dS = curve(SIGN_DUST_S);
    const D = new Float32Array(cw * 4);
    for (let ix = 0; ix < cw; ix++) { const x = X(ix); D[ix * 4] = dY(x) * ch; D[ix * 4 + 1] = dH(x) * ch; D[ix * 4 + 2] = Math.max(0, dS(x)); }
    out.slotA = A; out.slotB = B; out.rows[14] = E; out.rows[15] = D;
    // notches where the trench crossed the crests: the S-crested ridge at 0.345 and the near face at 0.095
    out.notch = (slot, x) => {
      if (slot === 1) return (0.016 * Math.exp(-(((x - 0.343) / 0.014) ** 2)) + 0.004 * Math.exp(-(((x - 0.33) / 0.03) ** 2))) * ch;
      if (slot === 0) return 0.014 * Math.exp(-(((x - 0.094) / 0.022) ** 2)) * ch;
      return 0;
    };
    if (!breach) return out;

    // the back, rolling through the split: per column its top, the top's slope, the near lip, its radius; then
    // how high it stands over the crest, the sheets off its near side, the sand off its far side, its billows
    const bh = curve(BACK_H), bs = curve(BACK_DUST_S), bc = curve(BACK_CLOUD);
    const K = new Float32Array(cw * 4), Kx = new Float32Array(cw * 4);
    for (let ix = 0; ix < cw; ix++) {
      const x = X(ix);
      const on = x > 0.39 && x < 0.825;
      const near = x > 0.3 && x < 0.9;                                // its sand and dust reach past its ends
      const h = on ? Math.max(0, bh(x)) * ch : 0;
      K[ix * 4] = crest[ix] - h;                                     // continuous: outside, no radius, no cover
      K[ix * 4 + 2] = A[ix * 4];
      K[ix * 4 + 3] = near ? BACK_R * ch : 0;
      const sp = SPLIT(x);
      Kx[ix * 4] = h;
      Kx[ix * 4 + 1] = on ? 0.85 * smooth(0.0, 0.03 * ch, h) : 0;
      Kx[ix * 4 + 2] = on ? (0.8 + 0.25 * smooth(0.66, 0.8, x)) * smooth(0.0, 0.015 * ch, h) : 0;
      Kx[ix * 4 + 3] = near ? Math.max(0, bc(x)) * smooth(0.3, 0.4, x) * (1 - smooth(0.83, 0.89, x)) : 0;
      // its dust over its tail half and on downwind, thinner over its head end
      const inBack = smooth(0.34, 0.44, x) * (1 - smooth(0.8, 0.88, x));
      const top = on ? K[ix * 4] : crest[ix];
      const vis = Math.max(A[ix * 4] - top, 0);                      // how much of it stands over the near lip
      D[ix * 4] = D[ix * 4] * (1 - inBack) + (top + 0.12 * vis - 0.006 * ch) * inBack;
      D[ix * 4 + 1] = D[ix * 4 + 1] * (1 - inBack) + (0.5 * vis + (0.04 + 0.03 * smooth(0.66, 0.8, x)) * ch) * inBack;
      D[ix * 4 + 2] = Math.min(1, D[ix * 4 + 2] * 1.15) * (1 - inBack) + Math.max(0, bs(x)) * inBack;
    }
    slope(K, 0);
    out.rows[18] = K; out.rows[19] = Kx;
    out.uniforms.band = BACK_EDGES.map((e) => e * cw);
    return out;
  }

  if (kind === 3) {
    // the trench, ending in the hole's left tip
    const E = new Float32Array(cw * 4);
    const ty = curve(TRENCH_Y_MAW), tw = curve(TRENCH_W_MAW);
    for (let ix = 0; ix < cw; ix++) {
      const x = X(ix);
      if (x < 0.25) {
        E[ix * 4] = ty(x) * ch;
        E[ix * 4 + 2] = tw(x) * ch;
        E[ix * 4 + 3] = 1 - smooth(0.23, 0.25, x);
      }
    }
    slope(E, 0);
    out.rows[14] = E;
    out.uniforms.sink = [SINK.cx * cw, SINK.cy * ch, SINK.a * cw, SINK.b * ch];
    out.uniforms.sink2 = SINK_THROAT.slice();
    return out;
  }
  return out;
}
