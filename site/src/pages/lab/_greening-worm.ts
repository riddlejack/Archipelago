// The worm, three frozen states over the dune field (lab: /lab/greening-dunes/?worm=sign|breach|maw).
// An original creature made of the dune: only ever partly seen, dune-sized, in the middle distance.
//   sign    a crest that travels: one ridge higher than its neighbours, its ripples torn, sand ripping off it,
//           and a collapsed trench trailing behind it through the faces it crossed
//   breach  its back rolls out of the sand like a whale's: one long low arc, both ends in the sand behind the
//           nearest ridge, overlapping plates drawn with line and light, sand pouring off its whole length
//   maw     the same body with its head end lifting low out of the sand, the front an iris of nine plates
//           around a dark throat
// Not the films' design: no ring of needle teeth, no three-lobed mouth, no lettering, no names.
//
// Everything is drawn in screen space, column by column (see _greening-dunes.ts): the CPU writes, for each
// pixel column, where the body's spine is, how thick it is and how far along it the column falls; the shaders
// draw the plates, the iris and the sand from that. Shapes are fractions of the canvas (x of the width, y of
// the height from the top).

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

// ---- what each state puts in slot 2 (between the S-crested ridge and the far ridges) ----------------------

// The travelling crest: where it stands proud of the ridge in front of it, as a share of the way from that
// ridge's crest (hidden) to its own crest line.
const SWELL_LINE: Pts = [[0.27, 0.56], [0.33, 0.505], [0.40, 0.455], [0.48, 0.418], [0.56, 0.392], [0.63, 0.374], [0.68, 0.368], [0.72, 0.376], [0.76, 0.395], [0.8, 0.43], [0.84, 0.475], [0.88, 0.52]];
const SWELL_ENV = (x: number) => smooth(0.27, 0.36, x) * (1 - smooth(0.84, 0.9, x));
// the sand ripping off it, streaming back over the trench: a ribbon per column (centre, half height, strength)
const SIGN_DUST_Y: Pts = [[-0.05, 0.47], [0.1, 0.47], [0.2, 0.465], [0.3, 0.45], [0.4, 0.415], [0.5, 0.385], [0.6, 0.36], [0.68, 0.35], [0.76, 0.37], [0.84, 0.42]];
const SIGN_DUST_H: Pts = [[-0.05, 0.075], [0.2, 0.065], [0.4, 0.05], [0.6, 0.04], [0.8, 0.035]];
const SIGN_DUST_S: Pts = [[-0.05, 0.12], [0.1, 0.24], [0.25, 0.4], [0.4, 0.55], [0.55, 0.66], [0.66, 0.7], [0.75, 0.55], [0.82, 0.25], [0.88, 0.0]];
// the trench behind it: its centre line down the faces it crossed and its half-width (fractions of the height)
const TRENCH_Y: Pts = [[-0.03, 0.83], [0.03, 0.775], [0.09, 0.722], [0.16, 0.672], [0.24, 0.622], [0.30, 0.588], [0.345, 0.566]];
const TRENCH_W: Pts = [[-0.03, 0.034], [0.05, 0.026], [0.1, 0.02], [0.2, 0.013], [0.3, 0.0095], [0.345, 0.008]];

// The back (breach): far end (left, downwind, lost in its dust) to near end (right). The body is thick enough
// that its belly is always behind the S-crested ridge: no daylight under it, only the back rolling out.
const squeeze = (p: Pts, k: number): Pts => p.map(([x, y]) => [0.5 + (x - 0.5) * k, y]);
// it rolls forward to the left: the far end dives steeply into the sand there, the back runs on long and low
// to the right
const BREACH_SPINE: Pts = [[0.17, 0.88], [0.22, 0.65], [0.28, 0.5], [0.35, 0.425], [0.43, 0.4], [0.52, 0.41], [0.62, 0.45], [0.72, 0.51], [0.8, 0.59], [0.86, 0.69], [0.9, 0.82]];
const BREACH_T: Pts = [[0.17, 0.07], [0.25, 0.12], [0.4, 0.15], [0.55, 0.155], [0.7, 0.15], [0.82, 0.13], [0.9, 0.1]];
// its dust: a ribbon per column (centre, half height, strength), over its back and on downwind over its far end
const BREACH_DUST_Y: Pts = [[-0.05, 0.5], [0.05, 0.5], [0.13, 0.5], [0.2, 0.49], [0.26, 0.44], [0.33, 0.35], [0.42, 0.29], [0.52, 0.27], [0.65, 0.3]];
const BREACH_DUST_H: Pts = [[-0.05, 0.1], [0.1, 0.1], [0.2, 0.1], [0.28, 0.075], [0.4, 0.05], [0.6, 0.035], [0.75, 0.03]];
const BREACH_DUST_S: Pts = [[-0.05, 0.22], [0.05, 0.4], [0.14, 0.62], [0.21, 0.78], [0.27, 0.7], [0.34, 0.42], [0.44, 0.2], [0.6, 0.1], [0.72, 0.04], [0.85, 0.0]];

// The head (maw): the same body coming out of the sand on the left and lifting low (about 24 degrees on
// screen) toward the head on the right; the head's end faces up, right and toward the lens, into the low sun.
const MAW_SPINE: Pts = [[0.18, 0.9], [0.25, 0.73], [0.34, 0.615], [0.44, 0.535], [0.54, 0.47], [0.62, 0.425], [0.7, 0.38]];
const MAW_T: Pts = [[0.18, 0.08], [0.28, 0.11], [0.42, 0.13], [0.56, 0.142], [0.66, 0.148], [0.72, 0.15]];
const MAW_HEAD_X = 0.61;
const MAW_DUST_Y: Pts = [[-0.05, 0.57], [0.1, 0.56], [0.2, 0.545], [0.3, 0.52], [0.4, 0.47], [0.5, 0.42], [0.57, 0.4], [0.63, 0.42], [0.7, 0.45]];
const MAW_DUST_H: Pts = [[-0.05, 0.085], [0.2, 0.075], [0.4, 0.055], [0.6, 0.045], [0.72, 0.04]];
const MAW_DUST_S: Pts = [[-0.05, 0.22], [0.08, 0.42], [0.18, 0.56], [0.28, 0.54], [0.38, 0.32], [0.48, 0.2], [0.55, 0.26], [0.6, 0.34], [0.66, 0.16], [0.72, 0.0]];

export interface WormBuild {
  kind: number;
  // per column, 4 floats each (written into the profile texture's rows by the caller)
  slotA: Float32Array | null;   // slot 2, row A
  slotB: Float32Array | null;   // slot 2, row B
  row14: Float32Array | null;   // sign: the trench; body: dust off its back, curtains, -, -
  row15: Float32Array | null;   // body: its dust cloud (centre, half height, strength, -)
  // crest edits on the ground layers (the trench's notches), in px, added to the crest
  notch: (slot: number, x: number) => number;
  uniforms: { plateLen: number; bow: number; headU: number; iris: number[]; irisAx: number[] };
}

// crestOf(slot, x) gives a ground layer's crest as a fraction of the height (before edits)
export function buildWorm(state: WormState, cw: number, ch: number, crestOf: (slot: number, x: number) => number): WormBuild {
  const kind = KIND[state];
  const out: WormBuild = { kind, slotA: null, slotB: null, row14: null, row15: null, notch: () => 0, uniforms: { plateLen: 1.5, bow: 0.3, headU: 1e6, iris: [0, 0, 0, 0], irisAx: [1, 0, 0, 1] } };
  const X = (ix: number) => (ix + 0.5) / cw;

  if (kind === 1) {
    // slot 2 is a ground layer: hidden behind the S-crested ridge except where it rides up
    const line = curve(SWELL_LINE);
    const A = new Float32Array(cw * 4), B = new Float32Array(cw * 4), E = new Float32Array(cw * 4);
    const ty = curve(TRENCH_Y), tw = curve(TRENCH_W);
    for (let ix = 0; ix < cw; ix++) {
      const x = X(ix);
      const hidden = crestOf(1, x) + 0.03;
      const env = SWELL_ENV(x);
      // the crest is torn: small breaks along it
      const torn = 0.0022 * fbm1(x * 140 + 3) + 0.0014 * fbm1(x * 420 + 8);
      const y = hidden + (line(x) + torn - hidden) * env;
      A[ix * 4] = y * ch;
      A[ix * 4 + 2] = (0.004 + 0.008 * smooth(0.55, 0.74, x)) * ch * env;              // lit sliver, widest at the bow
      A[ix * 4 + 3] = 0.035 * ch * smooth(0.3, 0.42, x) * (1 - smooth(0.55, 0.66, x)); // shade under its trailing crest
      B[ix * 4] = env > 0.05 ? smooth(0.05, 0.4, env) : 0;                               // sand ripping off it
      B[ix * 4 + 2] = 0.04 * smooth(0.6, 0.74, x);                                       // the bow lit a little more
      B[ix * 4 + 3] = env;                                                               // disturbance
      // the trench
      if (x < 0.36) {
        E[ix * 4] = ty(x) * ch;
        E[ix * 4 + 2] = tw(x) * ch;
        E[ix * 4 + 3] = 1 - smooth(0.335, 0.36, x);
      }
    }
    for (let ix = 0; ix < cw; ix++) {
      const a = Math.max(0, ix - 1), b = Math.min(cw - 1, ix + 1);
      A[ix * 4 + 1] = (A[b * 4] - A[a * 4]) / (b - a);
      E[ix * 4 + 1] = (E[b * 4] - E[a * 4]) / (b - a);
    }
    const dY = curve(SIGN_DUST_Y), dH = curve(SIGN_DUST_H), dS = curve(SIGN_DUST_S);
    const D = new Float32Array(cw * 4);
    for (let ix = 0; ix < cw; ix++) { const x = X(ix); D[ix * 4] = dY(x) * ch; D[ix * 4 + 1] = dH(x) * ch; D[ix * 4 + 2] = Math.max(0, dS(x)); }
    out.slotA = A; out.slotB = B; out.row14 = E; out.row15 = D;
    // notches where the trench crossed the crests: the S-crested ridge at 0.345 and the near face at 0.095
    out.notch = (slot, x) => {
      if (slot === 1) return (0.016 * Math.exp(-(((x - 0.343) / 0.014) ** 2)) + 0.004 * Math.exp(-(((x - 0.33) / 0.03) ** 2))) * ch;
      if (slot === 0) return 0.014 * Math.exp(-(((x - 0.094) / 0.022) ** 2)) * ch;
      return 0;
    };
    return out;
  }

  if (kind === 2 || kind === 3) {
    const breach = kind === 2;
    const spine = curve(breach ? BREACH_SPINE : MAW_SPINE);
    const thick = curve(breach ? BREACH_T : MAW_T);
    const x0 = (breach ? BREACH_SPINE : MAW_SPINE)[0][0];
    const x1 = breach ? BREACH_SPINE[BREACH_SPINE.length - 1][0] : MAW_HEAD_X + 0.08;
    const dY = curve(breach ? BREACH_DUST_Y : MAW_DUST_Y), dH = curve(breach ? BREACH_DUST_H : MAW_DUST_H), dS = curve(breach ? BREACH_DUST_S : MAW_DUST_S);
    const A = new Float32Array(cw * 4), B = new Float32Array(cw * 4), E = new Float32Array(cw * 4), D = new Float32Array(cw * 4);
    // the spine: past the head it runs straight on, so the band is defined where the end plane cuts it
    const headSlope = (spine(MAW_HEAD_X + 0.002) - spine(MAW_HEAD_X - 0.002)) / 0.004;
    const sy = (x: number) => (breach || x <= MAW_HEAD_X ? spine(x) : spine(MAW_HEAD_X) + headSlope * (x - MAW_HEAD_X));
    const st = (x: number) => (breach || x <= MAW_HEAD_X ? thick(x) : thick(MAW_HEAD_X));
    let u = 0;
    for (let ix = 0; ix < cw; ix++) {
      const x = X(ix);
      const y = sy(x) * ch, T = st(x) * ch;
      const slope = ((sy(x + 0.5 / cw) - sy(x - 0.5 / cw)) * ch);   // px per px
      const on = x >= x0 && x <= x1;
      A[ix * 4] = y; A[ix * 4 + 1] = slope; A[ix * 4 + 2] = on ? T : 0; A[ix * 4 + 3] = u;
      if (on) u += Math.sqrt(1 + slope * slope) / T;                  // arc length in body radii
      B[ix * 4] = on ? 1 : 0;
      // sand off its back and pouring off its underside: everywhere along it, thinning at the ends
      const along = (x - x0) / (x1 - x0);
      // sand off its back (only where its back shows over the ridge in front) and down its flanks
      const topY = y - T * Math.sqrt(1 + slope * slope);
      const shows = smooth(0, 0.03 * ch, crestOf(1, x) * ch - topY);
      const ends = smooth(0.0, 0.12, along) * (1 - smooth(breach ? 0.85 : 0.8, breach ? 0.97 : 0.92, along));
      E[ix * 4] = on ? (breach ? 0.5 + 0.4 * smooth(0.0, 0.6, 1 - along) : 0.4 + 0.35 * smooth(0.2, 0.7, along)) * shows * ends : 0;
      E[ix * 4 + 1] = on ? (breach ? 0.9 : 0.75) * ends : 0;
      D[ix * 4] = dY(x) * ch; D[ix * 4 + 1] = dH(x) * ch; D[ix * 4 + 2] = Math.max(0, dS(x));
    }
    out.slotA = A; out.slotB = B; out.row14 = E; out.row15 = D;
    out.uniforms.plateLen = breach ? 0.34 : 0.34;
    out.uniforms.bow = breach ? 0.14 : 0.16;
    if (!breach) {
      // the head: the end plane at MAW_HEAD_X; the iris sits in the rounded head's front, a little past it,
      // its long axis across the body, its short axis along it (it faces up, right and toward the lens)
      const hx = MAW_HEAD_X;
      const ixh = Math.min(cw - 1, Math.max(0, Math.round(hx * cw - 0.5)));
      const T = thick(hx) * ch;
      const s = headSlope * ch / cw;                                 // px per px
      const n = Math.hypot(1, s);
      const e2 = [1 / n, s / n];                                     // along the body, toward the head (x, y-down)
      const e1 = [s / n, -1 / n];                                    // across it, toward its back (up on screen)
      const fwd = 0.3 * T;
      const cx = hx * cw + e2[0] * fwd, cy = spine(hx) * ch + e2[1] * fwd;
      out.uniforms.headU = A[ixh * 4 + 3];
      out.uniforms.iris = [cx, cy, T * 0.86, T * 0.5];
      out.uniforms.irisAx = [e1[0], e1[1], e2[0], e2[1]];
    }
    return out;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------
// GLSL for the field pass. Uses P(row, ix), pulse(), gnoise(), hash12(), uK, uLight, uTone[] and
// rippleTone() from _greening-dunes-glsl.ts.
// ---------------------------------------------------------------------------------------------------
export const WORM_FIELD = /* glsl */ `
uniform float uPlateLen;   // plate length, in body radii
uniform float uBow;        // how far each plate's edge bows toward the tail at the middle of the flank (radii)
uniform float uHeadU;      // the maw's end plane, as the body's u
uniform vec4 uIris;        // centre x, centre y (from the top), long radius, short radius (px)
uniform vec4 uIrisAx;      // across (x, y-down), along toward the head (x, y-down)

// ---- the body: coverage and its own coordinates -------------------------------------------------
// v: -1 at its back (top edge) to +1 at its belly; u: along it, in body radii; T: radius px; s: slope
struct Body { float cov; float v; float u; float T; float s; float face; vec2 fq; };

Body bodyAt(float x, float yd, int ix) {
  Body b; b.cov = 0.0; b.v = 0.0; b.u = 0.0; b.T = 1.0; b.s = 0.0; b.face = 0.0; b.fq = vec2(9.0);
  vec4 A = P(4, ix);
  float T = A.z;
  if (T <= 0.5) return b;
  float s = A.y, inv = inversesqrt(1.0 + s * s);
  float off = yd - A.x;
  float dist = off * inv;
  float v = dist / T;
  float u = A.w + off * s * inv / T;
  // plates stand proud of the next at their back edges: the outline steps along the back
  float nz = sqrt(max(1.0 - v * v, 0.0));
  float q = (u - uBow * nz) / uPlateLen;
  float f = fract(q);
  float lip = 1.0 + 0.035 * smoothstep(0.15, 0.97, f) * step(v, 0.0);
  float cov = clamp(T * lip - abs(dist) + 0.5, 0.0, 1.0);
  b.v = v; b.u = u; b.T = T; b.s = s;
  if (uKind == 3) {
    // the body ends at uHead; beyond it a rounded head, the iris set in its front
    cov *= clamp((uHeadU - u) * T + 0.5, 0.0, 1.0);
    const float CAP = 0.55;
    float uc = (u - uHeadU) / CAP;
    float rc = length(vec2(max(uc, 0.0), v));
    float capCov = clamp((1.0 - rc) * T * 0.55 + 0.5, 0.0, 1.0) * step(-0.05, uc);
    vec2 d = vec2(x, yd) - uIris.xy;
    b.fq = vec2(dot(d, uIrisAx.xy) / uIris.z, dot(d, uIrisAx.zw) / uIris.w);
    if (capCov > cov) b.face = 1.0;
    cov = max(cov, capCov);
  }
  b.cov = cov;
  return b;
}

// the body, drawn like the dunes it came out of: a lit back and a flank in the slip faces' shade with a brink
// line between them, wind ripples across every plate, and the plates' edges as the strong lines (a lit lip
// over a dark crevice); sand caked on its back
vec3 shadeBody(Body b, float x, float yd) {
  float v = clamp(b.v, -1.0, 1.0);
  float nz = sqrt(max(1.0 - v * v, 0.0));
  float inv = inversesqrt(1.0 + b.s * b.s);
  vec2 upN = vec2(b.s, 1.0) * inv;               // across the body toward its back, y up
  float lit = uTone[2].x, shade = uTone[2].y;
  // how the back faces the sun here (it turns away on the left of the arc)
  vec3 nBack = normalize(vec3(upN * 0.8, 0.6));
  float lamB = max(dot(nBack, uLight), 0.0);
  float sTop = shade + (lit - shade) * smoothstep(0.05, 0.75, lamB);
  float lamF = max(dot(normalize(vec3(upN * 0.15, 1.0)), uLight), 0.0);
  float sFlank = shade + 0.08 + 0.25 * (lamF - 0.15) + 0.06 * smoothstep(-0.3, 0.6, b.s);
  // the brink: crisp on its lit side, opening softly into the shade
  float bv = -0.42 + 0.07 * gnoise(vec2(b.u * 0.3, 1.0));
  float pxv = b.T;                               // px per unit of v
  float onTop = 1.0 - smoothstep(bv - 0.8 * uK / pxv, bv + 0.12, v);
  float s = mix(sFlank, sTop, onTop);
  s += 0.05 * onTop * smoothstep(bv - 0.25, bv, v);                // the brightest just above the brink
  s += 0.03 * (1.0 - onTop) * smoothstep(-1.0, -0.6, -v) * 0.0;

  // the plates: rings of overlapping plates, each one's back edge a lit lip over a dark crevice and a lesser
  // overlap halfway along it; the lines heaviest on its back, light on the flank
  float Lp = uPlateLen;
  float q0 = (b.u - uBow * nz) / Lp;
  float q = q0 + 0.05 * gnoise(vec2(v * 2.3, floor(q0) * 1.7));
  float k = floor(q), f = fract(q);
  float Lpx = Lp * b.T;
  float fw = 1.3 / Lpx;
  float onPlates = 1.0;
  float lipW = 2.4 * uK / Lpx, crevW = 3.0 * uK / Lpx;
  // every third plate's lip is a heavy one: the rhythm of the hide
  float major = step(2.5, mod(k + 0.5, 3.0) + 0.5) ;
  float wt = mix(0.55, 1.0, major);
  float lip = pulse(q - 1.0 + lipW, lipW, fw) * wt;
  float crev = pulse(q, crevW, fw) * mix(0.6, 1.0, major);
  float under = exp(-f * Lpx / (9.0 * uK)) * (1.0 - crev) * major;
  float mW = 1.0 * uK / Lpx;
  float mlip = 0.0;
  float mcrev = pulse(q - 0.5, 1.2 * uK / Lpx, fw) * 0.5;
  s += 0.03 * (hash12(vec2(k, 3.0)) - 0.5);
  s += 0.05 * (f - 0.5) * onTop;
  s -= (0.1 + 0.2 * onTop) * crev;
  s -= 0.06 * under * onTop;
  s += (0.26 * onTop + 0.06 * (1.0 - onTop)) * lip;
  s += (0.12 * onTop + 0.02 * (1.0 - onTop)) * mlip;
  s -= (0.04 + 0.1 * onTop) * mcrev;
  // wind ripples: across the plates with their edges; on the flank, along it like the dunes' faces
  float rs = Lpx / (6.5 * uK);
  float rqP = q * rs + 0.8 * gnoise(vec2(b.u * 0.45, v * 2.5) + 7.0) + 0.3 * gnoise(vec2(b.u * 1.3, v * 6.0));
  float rsF = b.T / (6.0 * uK);
  float rqF = v * rsF * 1.2 + 1.2 * gnoise(vec2(b.u * 0.8, v * 1.5) + 2.0) + 0.4 * gnoise(vec2(b.u * 2.5, v * 4.0));
  float rq = mix(rqF, rqP, onPlates);
  float rf = mix(1.3 / (6.0 * uK) * 1.2, fw * rs, onPlates);
  float rip = -0.45 * (pulse(rq, 0.34, rf) - 0.34) - 0.7 * (pulse(rq, 0.12, rf) - 0.12) + 0.5 * (pulse(rq - 0.72, 0.2, rf) - 0.2);
  float ripVis = 0.13 * onTop + 0.07 * (1.0 - onTop);
  s += ripVis * rip * (1.0 - crev) * mix(1.0, smoothstep(0.08, 0.25, f), onPlates);
  // sand drifted onto its back, piled against each lip
  float back = smoothstep(-0.4, -0.85, v);
  float cover = back * smoothstep(-0.2, 0.45, gnoise(vec2(b.u * 0.45, v * 1.5) + 3.0) + 0.6 * (f - 0.35));
  s = mix(s, max(s, lit - 0.03), 0.6 * cover * (1.0 - crev));
  return palette(s);
}

// the iris: nine overlapping plates turning in to a nine-sided opening, a heavy rim, a ribbed dark throat
vec3 shadeIris(Body b) {
  vec2 e = b.fq;
  float r = length(e);
  float th = atan(e.y, e.x);
  float a = uIris.z;
  float pxR = min(uIris.z, uIris.w);           // px per unit radius, at worst
  float fw = 1.3 / pxR;
  if (r > 1.0) {
    // the head round the iris: the iris plates run on outward as seams over it, fading back to the body;
    // shaded like the body, its front turned up toward the sun
    float v = clamp(b.v, -1.0, 1.0);
    float uc = clamp((b.u - uHeadU) / 0.55, 0.0, 1.0);
    float inv = inversesqrt(1.0 + b.s * b.s);
    vec2 upN = vec2(b.s, 1.0) * inv;
    vec2 fwd = vec2(1.0, -b.s) * inv;             // along the body toward the head, y up
    vec3 n = normalize(vec3(upN * (-v) + fwd * uc * 1.2, sqrt(max(1.0 - v * v, 0.05))));
    float lam = max(dot(n, uLight), 0.0);
    float lit = uTone[2].x, shade = uTone[2].y;
    float s = shade + (lit - shade) * smoothstep(0.05, 0.8, lam);
    float sp = (th + 0.9) * 9.0 / 6.2831853;
    float pxC = max(r * pxR * 6.2831853 / 9.0, 1.0);
    float fade = exp(-(r - 1.0) * 2.2);
    s -= 0.24 * pulse(sp, 2.0 * uK / pxC, 1.3 / pxC) * fade;
    s += 0.14 * pulse(sp - 1.0 + 2.0 * uK / pxC, 2.0 * uK / pxC, 1.3 / pxC) * fade * smoothstep(-0.1, 0.5, lam);
    // the rim of the iris seen from outside: a lit lip
    s += 0.18 * exp(-pow((r - 1.0) * pxR / (2.2 * uK), 2.0));
    return palette(s);
  }
  // screen direction of this point from the centre (y down), and toward the light on screen
  vec2 rd = normalize(e.x * uIrisAx.xy * uIris.z + e.y * uIrisAx.zw * uIris.w + 1e-4);
  vec2 L2 = normalize(vec2(uLight.x, -uLight.y));
  float lit = uTone[2].x, shade = uTone[2].y;
  // the face turned up and right, toward the sun
  float faceLam = 0.78;
  const float NB = 9.0;
  float k = 6.2831853 / NB;
  float ang = mod(th + 0.25, k) - 0.5 * k;
  float ap = 0.40 / cos(ang);                   // the opening's edge (a regular nine-sided polygon)
  float s;
  if (r < ap) {
    // the throat: dark, deeper toward its far side, ribs as faint lit lines receding
    float depth = r / ap;
    vec2 off = e + 0.35 * (1.0 - depth) * vec2(-0.2, -0.6);
    float rr = length(off) / ap;
    float ribs = pulse(rr * 5.0, 0.12, fw * 5.0 / ap) ;
    s = 0.02 + 0.10 * smoothstep(0.15, 1.0, depth) + 0.05 * ribs * smoothstep(0.2, 0.9, depth);
    s -= 0.06 * (1.0 - smoothstep(0.0, 0.6, depth));
    // the opening's own edge: each plate's tip lit
    float edgeD = (ap - r) * pxR;
    s += 0.30 * exp(-edgeD / (1.6 * uK)) * smoothstep(-0.2, 0.6, dot(-rd, L2));
    return palette(s);
  }
  // the plates: spiral seams from the opening out to the rim
  float tw = 0.9;
  float sp = (th + tw * r) * NB / 6.2831853;
  float f = fract(sp);
  float pxC = max(r * pxR * 6.2831853 / NB, 1.0);   // a plate's width here, px
  float sfw = 1.3 / pxC;
  float seam = pulse(sp, 1.6 * uK / pxC, sfw);
  float edge = pulse(sp - 1.0 + 1.8 * uK / pxC, 1.8 * uK / pxC, sfw);
  // inward-sloping plates: the ones on the far side of the opening face the light
  float inward = dot(-rd, L2);
  s = shade + (lit - shade) * (0.55 + 0.35 * inward) * faceLam;
  s += 0.07 * (f - 0.5);                        // each plate pales toward its leading edge
  s -= 0.30 * seam;
  s += 0.20 * edge * smoothstep(-0.4, 0.5, inward);
  // growth lines round each plate
  float gl = pulse(r * 16.0, 0.12, fw * 16.0) - 0.12;
  s -= 0.06 * gl;
  // the opening's rim drawn heavier: a dark line just outside the plates' tips
  float od = (r - ap) * pxR;
  s -= 0.18 * exp(-od / (2.2 * uK));
  // the outer rim: a heavy lip, lit on the light side, a dark line inside it
  float rim = smoothstep(0.84, 0.88, r);
  float rimLam = dot(rd, L2);
  s = mix(s, shade + (lit - shade) * (0.55 + 0.5 * rimLam), rim);
  float rimIn = (r - 0.86) * pxR;
  s -= 0.22 * exp(-pow(rimIn / (1.8 * uK), 2.0));
  s += 0.16 * exp(-pow((r - 0.95) * pxR / (1.6 * uK), 2.0)) * smoothstep(-0.3, 0.6, rimLam);
  return palette(s);
}

// ---- the sign: the trench through the faces it crossed ---------------------------------------------
// returns the tone; ripMul takes the ripples out of the trench
float trenchTone(float x, float yd, int ix, float s, float shadeT, inout float ripMul) {
  vec4 E = P(14, ix);
  if (E.w <= 0.0 || E.z <= 0.5) return s;
  float inv = inversesqrt(1.0 + E.y * E.y);
  float a = (yd - E.x) * inv / E.z;
  // the collapsed edges are ragged
  float rag = 0.14 * gnoise(vec2(x / (E.z * 2.2), 3.0)) + 0.04 * gnoise(vec2(x / (E.z * 0.8), 7.0));
  float ar = a + rag;
  if (abs(ar) > 1.8) return s;
  float px = E.z;                               // px per unit across
  float w = E.w;
  float t = s;
  // the far wall faces the lens and away from the sun: in shade; the near wall faces up: lit
  float upperWall = smoothstep(-1.05, -0.92, ar) * (1.0 - smoothstep(-0.25, -0.05, ar));
  float floorZ = smoothstep(-0.25, -0.05, ar) * (1.0 - smoothstep(0.25, 0.42, ar));
  float lowerWall = smoothstep(0.25, 0.42, ar) * (1.0 - smoothstep(0.92, 1.04, ar));
  // slump tongues down the shaded wall
  float slump = smoothstep(0.1, 0.5, gnoise(vec2(x / (px * 0.45), 1.3)));
  t = mix(t, shadeT + 0.03 + 0.05 * slump * smoothstep(-0.7, -0.2, ar), upperWall * w);
  t = mix(t, shadeT + 0.12 + 0.05 * gnoise(vec2(x, yd) / (px * 0.5)), floorZ * w);
  t = mix(t, s + 0.07, lowerWall * w);
  // levees of pushed sand: lit crests, a fine dark line on their outer side
  float lu = exp(-pow((ar + 1.06) * px / (1.5 * uK), 2.0));
  float ll = exp(-pow((ar - 1.05) * px / (1.7 * uK), 2.0));
  float ou = exp(-pow((ar + 1.25) * px / (1.8 * uK), 2.0));
  float ol = exp(-pow((ar - 1.28) * px / (2.0 * uK), 2.0));
  float floorLine = exp(-pow((ar + 0.12) * px / (1.4 * uK), 2.0));
  t += w * (0.12 * lu + 0.13 * ll - 0.09 * ou - 0.10 * ol - 0.08 * floorLine);
  ripMul *= 1.0 - w * (1.0 - smoothstep(1.0, 1.5, abs(ar)));
  return t;
}

// ---- the sign: the travelling crest's own face ---------------------------------------------------
// avalanche streaks down from its torn crest, tension cracks along it
float swellTone(float x, float yd, float d, float s, float dist) {
  float H = uRes.y;
  float fall = exp(-d / (0.05 * H));
  float sN = gnoise(vec2(x / (5.5 * uK), d / (70.0 * uK))) + 0.5 * gnoise(vec2(x / (2.4 * uK), d / (30.0 * uK)) + 4.0);
  s += dist * fall * (0.07 * smoothstep(0.3, 0.75, sN) - 0.08 * smoothstep(0.3, 0.75, -sN));
  // two broken cracks running along the face just under the crest: dark hairline over a lit edge
  for (int c = 0; c < 2; c++) {
    float dc = (c == 0 ? 0.012 : 0.026) * H + 6.0 * uK * gnoise(vec2(x / (90.0 * uK), float(c) * 5.0));
    float on = smoothstep(0.0, 0.35, gnoise(vec2(x / (60.0 * uK), float(c) * 9.0 + 2.0)));
    float l = exp(-pow((d - dc) / (1.1 * uK), 2.0));
    float l2 = exp(-pow((d - dc - 2.0 * uK) / (1.2 * uK), 2.0));
    s += dist * on * (-0.16 * l + 0.08 * l2);
  }
  return s;
}
`;

// ---------------------------------------------------------------------------------------------------
// GLSL for the composite pass (every frame): the sand off the body. Uses P(), gnoise(), uT, uK, uVeilC.
// ---------------------------------------------------------------------------------------------------
export const WORM_SAND = /* glsl */ `
float streakN(vec2 q) { return 0.55 * gnoise(q) + 0.3 * gnoise(q * vec2(2.3, 1.9) + 3.7) + 0.15 * gnoise(q * vec2(5.1, 3.7) + 9.1); }

// the creature's dust: a ribbon per column (row 15: centre, half height, strength), billowing downwind
vec3 dustRibbon(vec3 col, float x, float yd, int ix, float t, float w, float speed) {
  vec4 D = P(15, ix);
  if (D.z <= 0.0 || D.y <= 0.5) return col;
  float z = (yd - D.x) / D.y;
  float env = exp(-z * z);
  if (env < 0.002) return col;
  vec2 q = vec2((x + 0.8 * speed * t) / (170.0 * uK), (yd + 0.12 * (x + 0.8 * speed * t)) / (30.0 * uK));
  q += 0.6 * vec2(gnoise(q * vec2(0.3, 0.5) + vec2(3.0, t * 0.08)), gnoise(q * vec2(0.3, 0.5) + vec2(8.0, -t * 0.07)));
  float n = streakN(q) + 0.35 * gnoise(vec2(q.x * 0.5, q.y * 3.0) + 11.0);
  float billow = 0.35 + 0.85 * smoothstep(-0.45, 0.55, n);
  float dens = D.z * env * billow;
  vec3 dc = mix(mix(uVeilSky, uVeilC, 0.35), uVeilC, smoothstep(0.0, 0.6, n) * 0.6);
  return mix(col, dc, clamp(dens, 0.0, 1.0) * 0.8 * w);
}

// w: how much of the body's depth nearer things leave visible; cov: the body's own coverage here
vec3 wormSand(vec3 col, float x, float yd, int ix, float t, float w, float cov, float speed) {
  vec4 A = P(4, ix);
  vec4 E = P(14, ix);
  vec3 lightSand = mix(uVeilC, vec3(0.87, 0.68, 0.44), 0.6);
  if (A.z > 0.5) {
    float sl = A.y, inv = inversesqrt(1.0 + sl * sl);
    float T = A.z;
    float v = (yd - A.x) * inv / T;
    float u = A.w + (yd - A.x) * sl * inv / T;
    // 1. sand pouring off its back down its flank and on below it to the ridge in front, in sheets that part
    //    and rejoin, drifting downwind: only its back keeps a clean outline
    if (E.y > 0.0 && v > -0.6) {
      float vp = -0.4 + 0.12 * gnoise(vec2(u * 0.7, 2.0));
      float f = (v - vp) * T;
      if (f > 0.0) {
        float xs = x + 0.2 * f;
        float sheet = smoothstep(-0.3, 0.25, gnoise(vec2(u * 0.55, 0.5 + t * 0.03)) + 0.25 * gnoise(vec2(u * 1.7, 3.0)) + 0.2);
        float ph = sqrt(f / (4.0 * uK)) - 1.6 * t;
        float strand = 0.65 * gnoise(vec2(xs / (5.0 * uK), ph * 0.6)) + 0.35 * gnoise(vec2(xs / (1.9 * uK), ph * 1.3) + 3.0);
        float grow = 1.0 - exp(-f / (16.0 * uK));
        float dens = E.y * sheet * (0.5 + 0.55 * smoothstep(-0.45, 0.45, strand)) * grow * exp(-max(f - 1.2 * T, 0.0) / (2.5 * T));
        vec3 sc = mix(lightSand, uVeilC, 0.35 * smoothstep(0.0, 0.6, -strand));
        col = mix(col, sc, clamp(dens, 0.0, 1.0) * 0.86 * w);
      }
    }
    // 2. sand streaming off its back: the outline smokes, carried downwind
    float h = (-1.0 - v) * T;                    // px above its back
    if (h > -0.35 * T && h < 1.5 * T && E.x > 0.0) {
      vec2 q = vec2((x + speed * t) / (150.0 * uK), (yd + 0.2 * (x + speed * t)) / (26.0 * uK));
      q += 0.5 * vec2(gnoise(q * 0.5 + vec2(0.0, t * 0.1)), gnoise(q * 0.5 + vec2(4.0, -t * 0.1)));
      float n = streakN(q);
      float env = h > 0.0 ? exp(-h / (0.22 * T)) : exp(h / (0.08 * T));
      // it leaves the back where the back faces downwind (the outline falling to the left)
      float downwind = smoothstep(-0.2, 0.6, -sl);
      float dens = E.x * env * downwind * (0.3 + 0.7 * smoothstep(-0.4, 0.5, n));
      col = mix(col, mix(uVeilSky, uVeilC, 0.45), clamp(dens, 0.0, 1.0) * 0.72 * w);
    }
  }
  // 3. its dust, carried downwind over its far end
  col = dustRibbon(col, x, yd, ix, t, w, speed);
  return col;
}
`;
