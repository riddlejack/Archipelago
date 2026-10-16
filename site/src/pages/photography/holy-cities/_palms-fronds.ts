// The palms' drawing: what was carried in St Peter's Square on 13 April 2025, as Jack's frames show it, built once
// from a seed and posed and painted every frame on 2D canvases (_palms.ts drives it).
//
// Three things, each after a frame:
//   palm   a plain date-palm frond (rome-first-20250413-002, "Folding a palm"; -006, "The crowd with palms"): a curved
//          rachis, long folded leaflets leaving it at a steep angle, longest below the middle, shortening to the tip.
//          In -002, close: each leaflet is a strap folded along its length, grey-green and matt, with a soft paler
//          streak along one side of the fold, the fold itself a fine pale line, a thin yellow margin, and the last
//          tenth of it yellowed to straw and split into fibres. Drawn so: two halves each side of the fold, the crease,
//          the streak, the yellowed end, two or three fibres past it.
//   woven  a plaited palm (rome-first-20250413-007, "The cardinals", looked at at full size): a slender spine of pale
//          bleached straw held upright; along its middle the leaflets are plaited back onto it into a thick, lumpy rope
//          three or four times the spine's width, tight herringbone low down (like a braid of hair), looser above,
//          turning as it climbs, with small four-pointed stars knotted into it, thin ribbons looping out of it and
//          back, and fine ends sticking out; over the plait a tight straight spear of unplaited leaflets, a fifth to
//          a third of the whole, fraying at its tip, with one or two long blades splayed wide from the plait's head.
//          Pale lemon-cream where the light is on it, ochre in the hollows. Not an ear of wheat: no separate grains,
//          no awns.
//   olive  an olive branch (-006, -010 "Gathering olive branches"): a thin woody twig with side twigs, narrow leaves
//          in opposite pairs, dark above and pale beneath (the pale side shows as the wind turns them).
// Colours are sampled from those frames (medians and percentiles of the regions named below).
//
// The light is the overcast's (the record: cloud 99 to 100 percent all morning): it comes from the whole sky, so a
// surface turned up is paler and one turned down deeper, and nothing has a sunny side.
//
// A frond is a tree of axes (the rachis, an olive's side twigs), each a chain bent from its base (a cantilever:
// the bend grows toward the tip), and leaves set along them. Every leaf is a tapered blade in two halves, one each
// side of its fold, toned by how each half faces the sky.

export type Kind = 'palm' | 'woven' | 'olive';

export interface Axis {
  /** Index of the axis this one grows from, -1 for the stem. */
  parent: number;
  /** Where on the parent it leaves (0 base, 1 tip), and at what angle to it (radians, clockwise positive). */
  at: number;
  angle: number;
  /** Length as a share of the frond's. */
  len: number;
  /** The axis's own curve from base to tip (radians) and how much of the wind's bend it takes. */
  arch: number;
  flex: number;
  /** Width at the base, as a share of the frond's length. */
  w: number;
}

/** A plaited palm's plait: where along the spine, how thick, how it turns; its stars and its ribbons. */
export interface Plait {
  p0: number;
  p1: number;
  /** Half-width at its fullest, as a share of the frond's length. */
  w: number;
  turns: number;
  ph: number;
  steps: number;
  /** Stars: place along the plait 0..1, side offset -1..1, size (shares of w), turn. */
  stars: Float32Array;
  /** Ribbons: from and to along the spine (0..1 of the frond), side, reach (share of the frond's length). */
  hoops: Float32Array;
  /** Fine ends: place 0..1 of the plait, side, angle to the spine, length (share of the frond's length). */
  wisps: Float32Array;
}

export interface Frond {
  kind: Kind;
  /** 0 far, 1 middle, 2 near. */
  layer: number;
  axes: Axis[];
  n: number;
  /** Per leaf: axis, place along it, side (-1, 1), angle to the axis, length and width (shares of the frond's
   *  length), droop toward its side, tremble amplitude, phase, rate, tone offset, a number 0..1 of its own. */
  lax: Uint8Array;
  lu: Float32Array;
  ls: Int8Array;
  la: Float32Array;
  ll: Float32Array;
  lw: Float32Array;
  ld: Float32Array;
  lm: Float32Array;
  lp: Float32Array;
  lo: Float32Array;
  lt: Float32Array;
  lr: Float32Array;
  /** Five tones, dark to light, and the stem's two. */
  ramp: string[];
  stem: string;
  stemLit: string;
  /** The fold's line, the yellowed ends, the streak of sheen. */
  crease: string;
  tip: string;
  sheen: string;
  plait?: Plait;
  /** its colours before the air (pack), and its colours through each haze it has been tinted to (tint) */
  raw?: { ramp: RGB[]; stem: [RGB, RGB]; crease: RGB; tip: RGB };
  tints?: Map<number, Pick<Frond, 'ramp' | 'stem' | 'stemLit' | 'crease' | 'tip' | 'sheen'>>;
}

export type RGB = [number, number, number];
// rome-first-20250413-002, the frond on the man's knee: leaflets 135,153,113 at the median (5th percentile 46,55,23;
// 25th 93,108,68; 75th 164,184,151; 95th 179,201,168); rachis 179,180,135 to 216,220,169.
export const SAGE: RGB[] = [[70, 88, 54], [100, 120, 82], [135, 155, 116], [164, 184, 150], [190, 206, 174]];
// rome-first-20250413-006, the fronds over the crowd: 27,28,12 in their own shade to 68,67,51; the lit leaflets
// olive-green.
export const DEEP: RGB[] = [[40, 50, 24], [62, 74, 36], [90, 104, 54], [122, 134, 80], [158, 166, 112]];
// rome-first-20250413-007, the plaited palms: ochre 159,130,66 in the hollows through 172,152,91 and 201,187,133 to
// 211,198,147 where the sky is on them in the frame (the frame is a little under-exposed against the travertine: the
// ramp is lifted to the cream they are, its steps kept).
export const STRAW: RGB[] = [[168, 132, 54], [198, 164, 78], [222, 196, 112], [238, 220, 146], [249, 240, 190]];
// -006 and -010, the olive: upper faces 40,41,32 to 94,92,82; undersides 132,128,124 to 156,160,146.
const OLIVE: RGB[] = [[48, 58, 40], [68, 80, 56], [94, 106, 78], [142, 150, 132], [182, 188, 172]];
const STEMS: Record<Kind, [RGB, RGB]> = {
  palm: [[150, 152, 104], [206, 210, 160]],
  woven: [[196, 164, 84], [240, 224, 156]],
  olive: [[98, 88, 72], [150, 140, 122]],
};
// the yellowed end of a leaflet (-002: 196,186,120 to 170,150,84) and the fold's pale line
const TIP: RGB = [198, 186, 118];
/** The air between the viewer and a far frond: the pale sky of rome-first-20250413-009 (237,247,255), warmed. */
export const HAZE: RGB = [234, 238, 238];
export const HAZE_BY_LAYER = [0.46, 0.22, 0];

const mix = (c: RGB, d: RGB, k: number): RGB => [c[0] + (d[0] - c[0]) * k, c[1] + (d[1] - c[1]) * k, c[2] + (d[2] - c[2]) * k];
const css = (c: RGB) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Leaf { ax: number; u: number; s: number; a: number; l: number; w: number; d: number; m: number; t: number }

function pack(kind: Kind, layer: number, axes: Axis[], leaves: Leaf[], ramp: RGB[], R: () => number): Frond {
  const n = leaves.length;
  const hz = hazeFor ?? HAZE_BY_LAYER[layer];
  const raw = { ramp, stem: STEMS[kind], crease: mix(ramp[4], [236, 238, 206], 0.45), tip: kind === 'woven' ? ramp[4] : mix(TIP, ramp[2], 0.38) };
  const f: Frond = {
    kind, layer, axes, n,
    lax: new Uint8Array(n), lu: new Float32Array(n), ls: new Int8Array(n), la: new Float32Array(n), ll: new Float32Array(n),
    lw: new Float32Array(n), ld: new Float32Array(n), lm: new Float32Array(n), lp: new Float32Array(n), lo: new Float32Array(n),
    lt: new Float32Array(n), lr: new Float32Array(n),
    ...tones(raw, hz),
    raw,
  };
  leaves.forEach((q, i) => {
    f.lax[i] = q.ax; f.lu[i] = q.u; f.ls[i] = q.s; f.la[i] = q.a; f.ll[i] = q.l; f.lw[i] = q.w; f.ld[i] = q.d; f.lm[i] = q.m; f.lt[i] = q.t;
    f.lp[i] = R() * 6.2832; f.lo[i] = 4.2 + R() * 6.5; f.lr[i] = R();
  });
  return f;
}

/** A frond's colours through `hz` of the pale air. */
function tones(raw: NonNullable<Frond['raw']>, hz: number): Pick<Frond, 'ramp' | 'stem' | 'stemLit' | 'crease' | 'tip' | 'sheen'> {
  return {
    ramp: raw.ramp.map((c) => css(mix(c, HAZE, hz))),
    stem: css(mix(raw.stem[0], HAZE, hz)),
    stemLit: css(mix(raw.stem[1], HAZE, hz)),
    crease: css(mix(raw.crease, HAZE, hz)),
    tip: css(mix(raw.tip, HAZE, hz)),
    sheen: `rgba(246,250,240,${(0.3 * (1 - hz)).toFixed(3)})`,
  };
}

/** Draw a made frond through another haze from now on (0 to 1; the same numbers as makeFrond's `haze`). Each haze's
 *  colours are made once and kept on the frond: a frond tinted every picture costs a lookup, not a string. */
export function tint(f: Frond, hz: number): void {
  if (!f.raw) return;
  const key = Math.round(hz * 1000);
  f.tints ??= new Map();
  let t = f.tints.get(key);
  if (!t) f.tints.set(key, (t = tones(f.raw, key / 1000)));
  f.ramp = t.ramp; f.stem = t.stem; f.stemLit = t.stemLit; f.crease = t.crease; f.tip = t.tip; f.sheen = t.sheen;
}

/** A plain palm frond: full, its leaflets broad straps (near fronds carry more of them). */
function palm(R: () => number, layer: number): Frond {
  const perSide = [24, 34, 46][layer];
  const open = 0.42 + R() * 0.42; // the leaflets' angle to the rachis low on the frond: steep in -006, wider in -002
  const reach = 0.27 + R() * 0.09;
  const wide = 0.0125 + R() * 0.0045;
  const axes: Axis[] = [{ parent: -1, at: 0, angle: 0, len: 1, arch: (R() - 0.5) * (layer === 2 ? 0.7 : 0.45), flex: 1, w: 0.011 }];
  const leaves: Leaf[] = [];
  const u0 = 0.2 + R() * 0.06;
  for (let s = -1; s <= 1; s += 2) {
    for (let i = 0; i < perSide; i++) {
      const v = (i + (s > 0 ? 0.5 : 0) + (R() - 0.5) * 0.5) / perSide;
      const u = u0 + (0.985 - u0) * v;
      const prof = (0.5 + 0.5 * Math.sin((Math.PI / 2) * Math.min(1, v / 0.42))) * (1 - 0.62 * v ** 2.3);
      const bent = R() < 0.07;
      leaves.push({
        ax: 0, u, s,
        a: (open + (0.13 - open) * v ** 1.25) * (0.86 + R() * 0.28),
        l: reach * prof * (0.86 + R() * 0.26),
        w: wide * (0.8 + R() * 0.4) * (1 - 0.3 * v),
        d: bent ? 0.5 + R() * 0.5 : 0.04 + R() * 0.26,
        m: 0.035 + R() * 0.05,
        t: (R() - 0.5) * 1.1,
      });
    }
  }
  // the terminal pair
  for (let s = -1; s <= 1; s += 2) leaves.push({ ax: 0, u: 0.995, s, a: 0.05 + R() * 0.06, l: reach * 0.36, w: wide * 0.7, d: 0.05, m: 0.06, t: 0 });
  return pack('palm', layer, axes, leaves, R() < (layer === 2 ? 0.62 : 0.4) ? DEEP : SAGE, R);
}

/** A plaited palm (see the top): a spine, the plait along its middle, the spear over it, a splayed blade or two. */
function woven(R: () => number, layer: number): Frond {
  const axes: Axis[] = [{ parent: -1, at: 0, angle: 0, len: 1, arch: (R() - 0.5) * 0.22, flex: 0.5, w: 0.0075 }];
  const leaves: Leaf[] = [];
  const p0 = 0.2 + R() * 0.08;
  const p1 = 0.68 + R() * 0.1;
  // the spear: a tight bundle of straight blades from the plait's head, nearly along the spine
  const blades = 5 + Math.floor(R() * 3);
  for (let i = 0; i < blades; i++) {
    const s = i % 2 ? 1 : -1;
    leaves.push({ ax: 0, u: p1 - 0.02 + R() * 0.05, s, a: 0.006 + (i / blades) * 0.07 * (0.6 + R() * 0.8), l: (1 - p1) * (0.7 + R() * 0.36), w: 0.006 + R() * 0.004, d: R() * 0.05, m: 0.02 + R() * 0.02, t: 0.5 + R() * 0.7 });
  }
  // one or two long blades splayed wide from the plait's head (the crossed pair in the frame)
  const splay = R() < 0.75 ? 1 + Math.floor(R() * 2) : 0;
  let side = R() < 0.5 ? -1 : 1;
  for (let i = 0; i < splay; i++) {
    leaves.push({ ax: 0, u: p1 - 0.03 - R() * 0.1, s: side, a: 0.5 + R() * 0.6, l: 0.2 + R() * 0.16, w: 0.006 + R() * 0.003, d: 0.02 + R() * 0.14, m: 0.05, t: 0.6 });
    side = -side;
  }
  const f = pack('woven', layer, axes, leaves, STRAW, R);
  const nStars = [3, 5, 8][layer];
  const stars = new Float32Array(nStars * 4);
  for (let i = 0; i < nStars; i++) { stars[i * 4] = 0.38 + 0.6 * ((i + R()) / nStars); stars[i * 4 + 1] = (R() - 0.5) * 1.5; stars[i * 4 + 2] = 0.7 + R() * 0.5; stars[i * 4 + 3] = R() * 1.5; }
  const nHoops = [1, 2, 3][layer] + Math.floor(R() * 2);
  const hoops = new Float32Array(nHoops * 4);
  for (let i = 0; i < nHoops; i++) {
    const a = p0 + (p1 - p0) * (0.25 + 0.7 * R());
    hoops[i * 4] = a; hoops[i * 4 + 1] = Math.min(p1 + 0.02, a + 0.05 + R() * 0.1); hoops[i * 4 + 2] = R() < 0.5 ? -1 : 1; hoops[i * 4 + 3] = 0.012 + R() * 0.016;
  }
  const nWisps = [4, 9, 16][layer];
  const wisps = new Float32Array(nWisps * 4);
  for (let i = 0; i < nWisps; i++) { wisps[i * 4] = R(); wisps[i * 4 + 1] = R() < 0.5 ? -1 : 1; wisps[i * 4 + 2] = 0.5 + R() * 1.3; wisps[i * 4 + 3] = 0.012 + R() * 0.026; }
  f.plait = { p0, p1, w: 0.017 + R() * 0.006, turns: 1.6 + R() * 1.6, ph: R() * 6.28, steps: [14, 22, 34][layer], stars, hoops, wisps };
  return f;
}

/** An olive branch: a twig, two to four side twigs, leaves in opposite pairs. */
function olive(R: () => number, layer: number): Frond {
  const axes: Axis[] = [{ parent: -1, at: 0, angle: 0, len: 1, arch: (R() - 0.5) * 0.7, flex: 0.85, w: 0.0062 }];
  const twigs = 2 + Math.floor(R() * 3);
  let side = R() < 0.5 ? -1 : 1;
  for (let i = 0; i < twigs; i++) {
    axes.push({ parent: 0, at: 0.24 + (i + R() * 0.7) * (0.5 / twigs), angle: side * (0.38 + R() * 0.4), len: 0.26 + R() * 0.24, arch: side * (R() - 0.3) * 0.5, flex: 1.1, w: 0.0036 });
    side = -side;
  }
  const leaves: Leaf[] = [];
  const pitch = [0.052, 0.043, 0.036][layer];
  axes.forEach((A, ax) => {
    const nodes = Math.max(3, Math.round(A.len / pitch));
    const first = ax === 0 ? 0.2 : 0.12;
    for (let i = 0; i < nodes; i++) {
      const u = first + (1 - first) * ((i + 0.5) / nodes);
      for (let s = -1; s <= 1; s += 2) {
        if (R() < 0.06) continue; // a leaf lost
        leaves.push({ ax, u: Math.min(0.99, u + (R() - 0.5) * 0.012), s, a: 0.5 + R() * 0.55, l: (0.058 + R() * 0.03) * (1 - 0.25 * u), w: 0.0115 + R() * 0.004, d: (R() - 0.35) * 0.5, m: 0.06 + R() * 0.07, t: (R() - 0.5) * 1.2 });
      }
    }
    leaves.push({ ax, u: 0.995, s: 1, a: R() * 0.2 - 0.1, l: 0.06, w: 0.012, d: 0, m: 0.08, t: 0 });
  });
  return pack('olive', layer, axes, leaves, OLIVE, R);
}

/** The haze the frond being made is drawn through (null: its layer's). */
let hazeFor: number | null = null;

/** A frond of a kind and layer (0 far, 2 near), from a seed. `haze` (0 to 1) overrides how far its colours are taken
 *  toward the pale air (HAZE): the ground's stand under the photographs is drawn paler than its layer, so the room's
 *  dark ink reads at 4.5:1 on any of its pixels. */
export function makeFrond(kind: Kind, layer: number, seed: number, haze?: number): Frond {
  const R = rng(seed);
  hazeFor = haze ?? null;
  try {
    return kind === 'palm' ? palm(R, layer) : kind === 'woven' ? woven(R, layer) : olive(R, layer);
  } finally {
    hazeFor = null;
  }
}

// --- pose and paint ---------------------------------------------------------------------------------------------

const SEG = 18;
const MAX_AXES = 6;
const MAX_LEAVES = 400;
const AX = new Float32Array(MAX_AXES * (SEG + 1) * 3);
const LF = new Float32Array(MAX_LEAVES * 8);
const BA = new Uint8Array(MAX_LEAVES);
const BB = new Uint8Array(MAX_LEAVES);
const S3 = new Float32Array(3);
/** The frond posed last: its left, right, top and bottom (px), for the caller's culling. */
export const BOX = { left: 0, right: 0, top: 0, bottom: 0 };

function sampleAxis(a: number, u: number): void {
  const x = Math.min(SEG - 0.0001, Math.max(0, u * SEG));
  const i = Math.floor(x);
  const f = x - i;
  const o = (a * (SEG + 1) + i) * 3;
  S3[0] = AX[o] + (AX[o + 3] - AX[o]) * f;
  S3[1] = AX[o + 1] + (AX[o + 4] - AX[o + 1]) * f;
  S3[2] = AX[o + 2] + (AX[o + 5] - AX[o + 2]) * f;
}

export interface Pose {
  /** Base of the stem (px), the frond's length (px), its lean from upright (radians, clockwise). */
  x: number;
  y: number;
  L: number;
  lean: number;
  /** The wind's bend at the tip (radians, clockwise positive), the push from the pointer (same), and the local
   *  gust 0..1 (the leaflets' tremble and the olive's turned leaves follow it). */
  bend: number;
  push: number;
  gust: number;
  /** Seconds on the scene's clock. */
  t: number;
  /** How strongly a surface's tone follows its facing the sky (0 flat, 1 full). */
  lk: number;
  /** The pointer, or a radius of 0. */
  px: number;
  py: number;
  pr: number;
  pk: number;
}

/** Work out the axes and every leaf for a pose; BOX takes its extent. `tips`, if given, takes every blade's tip and
 *  the stem's (x, y pairs) and the count is returned. */
export function pose(f: Frond, P: Pose, tips?: Float32Array): number {
  const axes = f.axes;
  let left = 1e9, right = -1e9, top = 1e9, bottom = -1e9, nt = 0;
  for (let a = 0; a < axes.length; a++) {
    const A = axes[a];
    let x = P.x, y = P.y, th0 = P.lean;
    if (A.parent >= 0) {
      sampleAxis(A.parent, A.at);
      x = S3[0]; y = S3[1]; th0 = S3[2] + A.angle;
    }
    const ds = (A.len * P.L) / SEG;
    const o = a * (SEG + 1) * 3;
    for (let k = 0; k <= SEG; k++) {
      const u = k / SEG;
      const th = th0 + A.arch * u + P.bend * A.flex * u * Math.sqrt(u) + P.push * u;
      AX[o + k * 3] = x; AX[o + k * 3 + 1] = y; AX[o + k * 3 + 2] = th;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      if (tips && k > SEG / 3 && (k & 1) === 0) { tips[nt++] = x; tips[nt++] = y; }
      x += Math.sin(th) * ds; y -= Math.cos(th) * ds;
    }
  }
  const isOlive = f.kind === 'olive';
  const lively = 0.35 + 1.5 * P.gust;
  const sweep = P.bend * 0.55; // the leaflets are swept the way the frond bends
  const minW = f.layer === 0 ? 1.1 : 1.4;
  for (let i = 0; i < f.n; i++) {
    sampleAxis(f.lax[i], f.lu[i]);
    const bx = S3[0], by = S3[1];
    const s = f.ls[i];
    let phi = S3[2] + s * f.la[i] + f.lm[i] * lively * Math.sin(f.lo[i] * P.t + f.lp[i]);
    phi += sweep * Math.cos(phi - S3[2]) * (0.6 + 0.8 * f.lr[i]);
    const len = f.ll[i] * P.L;
    if (P.pr > 0) {
      const mx = bx + Math.sin(phi) * len * 0.5 - P.px, my = by - Math.cos(phi) * len * 0.5 - P.py;
      const d = Math.hypot(mx, my);
      if (d < P.pr) {
        const fall = (1 - d / P.pr) ** 2;
        // turn the blade away from the pointer
        const c = Math.sin(phi) * -my - -Math.cos(phi) * -mx;
        phi -= (c > 0 ? 1 : -1) * fall * 0.85 * P.pk;
      }
    }
    const dx = Math.sin(phi), dy = -Math.cos(phi);
    const pt = phi + s * f.ld[i];
    const tx = bx + Math.sin(pt) * len, ty = by - Math.cos(pt) * len;
    const cx = bx + dx * len * 0.5, cy = by + dy * len * 0.5;
    let nx = -(ty - by), ny = tx - bx;
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl; ny /= nl;
    const w = Math.max(minW, f.lw[i] * P.L);
    const o = i * 8;
    LF[o] = bx; LF[o + 1] = by; LF[o + 2] = cx; LF[o + 3] = cy; LF[o + 4] = tx; LF[o + 5] = ty; LF[o + 6] = nx * w; LF[o + 7] = ny * w;
    // the whole sky lights it: the half whose face is turned up (its normal points up the screen) is the paler
    const up = -ny * P.lk;
    if (isOlive) {
      // the pale underside shows on some leaves at rest and on more as a gust turns them
      if (f.lr[i] < 0.2 + 0.55 * P.gust) { BA[i] = up > 0 ? 4 : 3; BB[i] = 3; }
      else { const b = Math.max(0, Math.min(2, Math.round(1 + f.lt[i] * 0.8 + up * 1.2))); BA[i] = b; BB[i] = Math.max(0, b - 1); }
    } else {
      const base = 2.2 + f.lt[i];
      BA[i] = Math.max(0, Math.min(4, Math.round(base + up * 1.5)));
      BB[i] = Math.max(0, Math.min(4, Math.round(base - up * 1.5 - 0.3)));
      if (BA[i] === BB[i]) { if (up >= 0) BB[i] = Math.max(0, BB[i] - 1); else BA[i] = Math.max(0, BA[i] - 1); }
    }
    if (tx < left) left = tx;
    if (tx > right) right = tx;
    if (ty < top) top = ty;
    if (ty > bottom) bottom = ty;
    if (tips) { tips[nt++] = tx; tips[nt++] = ty; }
  }
  const pl = f.plait;
  if (pl) { const m = pl.w * P.L * 1.5; left -= m; right += m; }
  BOX.left = left; BOX.right = right; BOX.top = top; BOX.bottom = bottom;
  return nt;
}

function axisPath(ctx: CanvasRenderingContext2D, a: number, w0: number, taper: number): void {
  const o = a * (SEG + 1) * 3;
  for (let k = 0; k <= SEG; k++) {
    const th = AX[o + k * 3 + 2];
    const w = Math.max(0.5, w0 * (1 - taper * (k / SEG))) * 0.5;
    const x = AX[o + k * 3] - Math.cos(th) * w, y = AX[o + k * 3 + 1] - Math.sin(th) * w;
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let k = SEG; k >= 0; k--) {
    const th = AX[o + k * 3 + 2];
    const w = Math.max(0.5, w0 * (1 - taper * (k / SEG))) * 0.5;
    ctx.lineTo(AX[o + k * 3] + Math.cos(th) * w, AX[o + k * 3 + 1] + Math.sin(th) * w);
  }
  ctx.closePath();
}

/** Paint the frond posed last: leaves tone by tone (each blade's two halves), their detail, then its stem and twigs
 *  (an olive's go under its leaves); a plaited palm's plait over its spine. `fine`: canvas px to a CSS px, so the
 *  hairlines stay hairlines. */
export function paint(ctx: CanvasRenderingContext2D, f: Frond, P: Pose, fine = 1): void {
  const n = f.n;
  if (f.kind === 'olive') paintAxes(ctx, f, P);
  for (let b = 0; b < 5; b++) {
    let any = false;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const o = i * 8;
      if (BA[i] === b) {
        any = true;
        ctx.moveTo(LF[o], LF[o + 1]);
        ctx.quadraticCurveTo(LF[o + 2] + LF[o + 6], LF[o + 3] + LF[o + 7], LF[o + 4], LF[o + 5]);
        ctx.quadraticCurveTo(LF[o + 2], LF[o + 3], LF[o], LF[o + 1]);
      }
      if (BB[i] === b) {
        any = true;
        ctx.moveTo(LF[o], LF[o + 1]);
        ctx.quadraticCurveTo(LF[o + 2] - LF[o + 6], LF[o + 3] - LF[o + 7], LF[o + 4], LF[o + 5]);
        ctx.quadraticCurveTo(LF[o + 2], LF[o + 3], LF[o], LF[o + 1]);
      }
    }
    if (any) { ctx.fillStyle = f.ramp[b]; ctx.fill(); }
  }
  if (f.kind !== 'olive') leafDetail(ctx, f, P, fine);
  if (f.kind === 'palm') paintAxes(ctx, f, P);
  else if (f.kind === 'woven') paintPlait(ctx, f, P, fine);
}

/** What the close frame shows on each leaflet: the streak of sheen along the paler half, the yellowed end, the fold's
 *  pale line, and the fibres the end splits into. */
function leafDetail(ctx: CanvasRenderingContext2D, f: Frond, P: Pose, fine: number): void {
  const n = f.n;
  const palm = f.kind === 'palm';
  const hair = Math.max(0.6, 1 / fine);
  // the sheen: a narrow lozenge along the middle of the half that faces the sky
  if (palm) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const o = i * 8;
      const wx = LF[o + 6], wy = LF[o + 7];
      if (wx * wx + wy * wy < 9) continue; // too narrow a blade to carry one
      const sgn = BA[i] >= BB[i] ? 1 : -1;
      const bx = LF[o], by = LF[o + 1], tx = LF[o + 4], ty = LF[o + 5];
      const cx = LF[o + 2] + sgn * wx * 0.5, cy = LF[o + 3] + sgn * wy * 0.5;
      // the half's own midline, from 0.14 to 0.74 of its length
      const a = 0.14, b = 0.74;
      const ax = (1 - a) * (1 - a) * bx + 2 * a * (1 - a) * cx + a * a * tx, ay = (1 - a) * (1 - a) * by + 2 * a * (1 - a) * cy + a * a * ty;
      const ex = (1 - b) * (1 - b) * bx + 2 * b * (1 - b) * cx + b * b * tx, ey = (1 - b) * (1 - b) * by + 2 * b * (1 - b) * cy + b * b * ty;
      const m = 0.44;
      const mx = (1 - m) * (1 - m) * bx + 2 * m * (1 - m) * cx + m * m * tx, my = (1 - m) * (1 - m) * by + 2 * m * (1 - m) * cy + m * m * ty;
      // control points either side of the midline's middle (a quadratic through a, m, e is controlled at 2m - (a+e)/2)
      const qx = 2 * mx - (ax + ex) / 2, qy = 2 * my - (ay + ey) / 2;
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(qx + sgn * wx * 0.2, qy + sgn * wy * 0.2, ex, ey);
      ctx.quadraticCurveTo(qx - sgn * wx * 0.16, qy - sgn * wy * 0.16, ax, ay);
    }
    ctx.fillStyle = f.sheen;
    ctx.fill();
  }
  // the yellowed end: the last tenth or so of the blade, the yellow running a little way back along the fold (a
  // notch, not a cut across)
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    if (palm && f.lr[i] < 0.42) continue; // some ends are still green
    const o = i * 8;
    const t0 = palm ? 0.97 - 0.13 * f.lr[i] : 0.9;
    const u0 = 1 - t0;
    const bx = LF[o], by = LF[o + 1], tx = LF[o + 4], ty = LF[o + 5];
    const c1x = LF[o + 2] + LF[o + 6], c1y = LF[o + 3] + LF[o + 7], c2x = LF[o + 2] - LF[o + 6], c2y = LF[o + 3] - LF[o + 7];
    const p1x = u0 * u0 * bx + 2 * t0 * u0 * c1x + t0 * t0 * tx, p1y = u0 * u0 * by + 2 * t0 * u0 * c1y + t0 * t0 * ty;
    const p2x = u0 * u0 * bx + 2 * t0 * u0 * c2x + t0 * t0 * tx, p2y = u0 * u0 * by + 2 * t0 * u0 * c2y + t0 * t0 * ty;
    const tb = t0 - 0.09, ub = 1 - tb;
    const mx = ub * ub * bx + 2 * tb * ub * LF[o + 2] + tb * tb * tx, my = ub * ub * by + 2 * tb * ub * LF[o + 3] + tb * tb * ty;
    ctx.moveTo(mx, my);
    ctx.lineTo(p1x, p1y);
    ctx.quadraticCurveTo(u0 * c1x + t0 * tx, u0 * c1y + t0 * ty, tx, ty);
    ctx.quadraticCurveTo(u0 * c2x + t0 * tx, u0 * c2y + t0 * ty, p2x, p2y);
    ctx.closePath();
  }
  ctx.fillStyle = f.tip;
  ctx.fill();
  // the fold, and the fibres past the end
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const o = i * 8;
    const wx = LF[o + 6], wy = LF[o + 7];
    if (wx * wx + wy * wy < 5) continue;
    const bx = LF[o], by = LF[o + 1], tx = LF[o + 4], ty = LF[o + 5], cx = LF[o + 2], cy = LF[o + 3];
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(cx, cy, tx, ty);
    if (f.layer > 0 && f.lr[i] > 0.25) {
      // the end's direction, and two or three fibres fanned from it
      let ex = tx - cx, ey = ty - cy;
      const el = Math.hypot(ex, ey) || 1;
      ex /= el; ey /= el;
      const fl = (0.045 + 0.06 * f.lr[i]) * f.ll[i] * P.L;
      const fan = 0.3 * (f.lr[i] - 0.4);
      const back = fl * 0.6;
      for (let k = -1; k <= 1; k += 2) {
        const a = fan + k * 0.2, ca = Math.cos(a), sa = Math.sin(a);
        ctx.moveTo(tx - ex * back, ty - ey * back);
        ctx.lineTo(tx + (ex * ca - ey * sa) * fl, ty + (ex * sa + ey * ca) * fl);
      }
    }
  }
  ctx.strokeStyle = f.crease;
  ctx.lineWidth = hair;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function paintAxes(ctx: CanvasRenderingContext2D, f: Frond, P: Pose): void {
  ctx.beginPath();
  for (let a = 0; a < f.axes.length; a++) axisPath(ctx, a, Math.max(1.2, f.axes[a].w * P.L), 0.82);
  ctx.fillStyle = f.stem;
  ctx.fill();
  // the stem's upper side takes the sky: a paler line along it, on the side turned up
  ctx.beginPath();
  for (let a = 0; a < f.axes.length; a++) {
    const w0 = Math.max(1.2, f.axes[a].w * P.L);
    if (w0 < 2.2) continue;
    const o = a * (SEG + 1) * 3;
    const side = Math.sin(AX[o + (SEG >> 1) * 3 + 2]) > 0 ? -1 : 1;
    for (let k = 0; k <= SEG - 2; k++) {
      const th = AX[o + k * 3 + 2];
      const w = w0 * (1 - 0.82 * (k / SEG)) * 0.2 * side;
      const x = AX[o + k * 3] + Math.cos(th) * w, y = AX[o + k * 3 + 1] + Math.sin(th) * w;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
  }
  ctx.strokeStyle = f.stemLit;
  ctx.lineWidth = Math.max(0.8, f.axes[0].w * P.L * 0.3);
  ctx.lineCap = 'round';
  ctx.stroke();
}

const PX = new Float32Array(64 * 5); // the plait's samples: x, y, direction (sin, cos), half-width

/** The plait of a plaited palm, over its spine: the rope's body in the hollows' ochre, the strands crossing it in a
 *  herringbone (tight below, looser above), the stars knotted into its upper half, ribbons looping out and back,
 *  fine ends. */
function paintPlait(ctx: CanvasRenderingContext2D, f: Frond, P: Pose, fine: number): void {
  const pl = f.plait!;
  const L = P.L;
  const hair = Math.max(0.7, 1 / fine);
  // the spine, bare below the plait
  ctx.beginPath();
  axisPath(ctx, 0, Math.max(1.4, f.axes[0].w * L), 0.6);
  ctx.fillStyle = f.ramp[2];
  ctx.fill();
  const M = pl.steps;
  const W0 = Math.max(2.2, pl.w * L);
  for (let i = 0; i <= M; i++) {
    const v = i / M;
    sampleAxis(0, pl.p0 + (pl.p1 - pl.p0) * v);
    // fullest a third of the way up, tapering to the hand and to the spear; lumpy, and turning as it climbs
    const prof = Math.min(1, 0.35 + 2.4 * v) * Math.min(1, 0.3 + 2.2 * (1 - v));
    const lump = 0.8 + 0.2 * Math.sin(v * pl.turns * 6.283 + pl.ph) + 0.1 * Math.sin(v * 23 + pl.ph * 3);
    const o = i * 5;
    PX[o] = S3[0]; PX[o + 1] = S3[1]; PX[o + 2] = Math.sin(S3[2]); PX[o + 3] = Math.cos(S3[2]); PX[o + 4] = W0 * prof * lump;
  }
  // the turning carries the rope a little off the spine, first to one side then the other
  const off = (i: number) => 0.3 * PX[i * 5 + 4] * Math.sin((i / M) * pl.turns * 6.283 + pl.ph + 1.2);
  const ex = (i: number, k: number) => PX[i * 5] + PX[i * 5 + 3] * (off(i) + k * PX[i * 5 + 4]);
  const ey = (i: number, k: number) => PX[i * 5 + 1] + PX[i * 5 + 2] * (off(i) + k * PX[i * 5 + 4]);
  // ribbons behind the rope: out from the spine and back
  const hoop = (lw: number, style: string) => {
    ctx.beginPath();
    for (let h = 0; h < pl.hoops.length; h += 4) {
      sampleAxis(0, pl.hoops[h]);
      const ax = S3[0], ay = S3[1], th = S3[2];
      sampleAxis(0, pl.hoops[h + 1]);
      const s = pl.hoops[h + 2], r = pl.hoops[h + 3] * L * (1 + 0.25 * Math.sin(P.t * 1.7 + h) * (0.3 + P.gust));
      const mx = (ax + S3[0]) / 2 + Math.cos(th) * s * r * 2, my = (ay + S3[1]) / 2 + Math.sin(th) * s * r * 2;
      ctx.moveTo(ax, ay);
      ctx.bezierCurveTo(ax + Math.cos(th) * s * r * 1.5 - Math.sin(th) * r * 0.6, ay + Math.sin(th) * s * r * 1.5 + Math.cos(th) * r * 0.6, mx + Math.sin(th) * r, my - Math.cos(th) * r, S3[0], S3[1]);
    }
    ctx.strokeStyle = style;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.stroke();
  };
  const ribbon = Math.max(1.1, 0.0026 * L);
  hoop(ribbon, f.ramp[1]);
  hoop(ribbon * 0.55, f.ramp[3]);
  // the body: the hollows' ochre
  ctx.beginPath();
  for (let i = 0; i <= M; i++) { const x = ex(i, -1), y = ey(i, -1); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
  for (let i = M; i >= 0; i--) ctx.lineTo(ex(i, 1), ey(i, 1));
  ctx.closePath();
  ctx.fillStyle = f.ramp[2];
  ctx.fill();
  // the loops: each strand comes out of the middle, rounds the edge and goes back in under the next, alternately
  // left and right; lumpy, no two the same size; looser above the middle. 
  const loops = (grow: number) => {
    ctx.beginPath();
    for (let i = 0; i < M; i++) {
      const v = i / M;
      const loose = v > 0.55 ? (v - 0.55) / 0.45 : 0;
      for (let s = -1; s <= 1; s += 2) {
        const h = ((i * 7 + (s > 0 ? 3 : 0) + f.n) * 2654435761) >>> 0;
        const r = (h % 1000) / 1000;
        const o = i * 5;
        const w = PX[o + 4] * (0.82 + 0.4 * r) * (1 + 0.25 * loose * r);
        // the loop's middle, off the spine to its side (the right-hand loops half a step above the left: a braid);
        // its long axis climbs outward
        const c = off(i) + s * w * 0.42;
        const hx = s > 0 ? (PX[o + 5] - PX[o]) * 0.5 : 0, hy = s > 0 ? (PX[o + 6] - PX[o + 1]) * 0.5 : 0;
        const cx = PX[o] + hx + PX[o + 3] * c, cy = PX[o + 1] + hy + PX[o + 2] * c;
        const th = Math.atan2(PX[o + 2], PX[o + 3]) + s * (0.62 + 0.3 * r);
        ctx.moveTo(cx + Math.sin(th) * w * 0.78 * grow, cy - Math.cos(th) * w * 0.78 * grow);
        ctx.ellipse(cx, cy, w * 0.78 * grow, w * 0.4 * grow, th - Math.PI / 2, 0, 6.2832);
      }
    }
  };
  // each loop is a ribbon: a pale band round an open middle, the hollow showing through it (lace, not beads); a
  // fine line of the hollows' ochre along its outer edge where it turns under
  loops(1.04);
  ctx.strokeStyle = f.ramp[1];
  ctx.lineWidth = Math.max(hair * 2.4, W0 * 0.36);
  ctx.stroke();
  loops(1);
  ctx.strokeStyle = f.ramp[4];
  ctx.lineWidth = Math.max(hair * 1.6, W0 * 0.26);
  ctx.stroke();
  // fine ends sticking out of the rope
  ctx.beginPath();
  for (let q = 0; q < pl.wisps.length; q += 4) {
    const i = Math.min(M - 1, Math.floor(pl.wisps[q] * M));
    const s = pl.wisps[q + 1];
    const x = ex(i, s * 0.8), y = ey(i, s * 0.8);
    const a = Math.atan2(PX[i * 5 + 2], PX[i * 5 + 3]) + s * pl.wisps[q + 2] + 0.12 * Math.sin(P.t * 2.3 + q) * (0.4 + P.gust);
    const l = pl.wisps[q + 3] * L;
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.sin(a) * l * 0.6, y - Math.cos(a) * l * 0.6, x + Math.sin(a + s * 0.5) * l, y - Math.cos(a + s * 0.5) * l);
  }
  ctx.strokeStyle = f.ramp[3];
  ctx.lineWidth = Math.max(hair, 0.0012 * L);
  ctx.stroke();
  // the stars: four points, knotted flat against the rope
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    for (let q = 0; q < pl.stars.length; q += 4) {
      const i = Math.min(M, Math.round(pl.stars[q] * M));
      const w = PX[i * 5 + 4];
      const cx = ex(i, pl.stars[q + 1] * 0.7), cy = ey(i, pl.stars[q + 1] * 0.7);
      const R1 = Math.max(2.6, w * pl.stars[q + 2] * 0.95) * (pass ? 0.74 : 1), R0 = R1 * 0.3;
      const a0 = pl.stars[q + 3] + Math.atan2(PX[i * 5 + 2], PX[i * 5 + 3]);
      for (let k = 0; k < 8; k++) {
        const a = a0 + (k * Math.PI) / 4, r = k & 1 ? R0 : R1;
        const x = cx + Math.sin(a) * r, y = cy - Math.cos(a) * r;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    ctx.fillStyle = pass ? f.ramp[4] : f.ramp[1];
    ctx.fill();
  }
}
