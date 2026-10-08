// The sled behind the dogs and the two people on it, as data: a wooden basket sled about 2.7 m long on runners,
// a brush bow round its front, a packed bag in the basket with a reindeer skin over it, the musher standing on
// the runner tails behind the handlebar, and Jack sitting at the front of the basket with his camera to his eye
// (the clips from the lake show him there). True scale; no three here.
//
// The people are dressed for a night on the lake: hoods up, the face a shadow inside the hood's opening, big
// mitts, padded sleeves and trousers, boots. The musher rides as a driver does, knees bent over the runners and
// bent again at the hip to reach the bar; his headlamp sits at the brow of his hood (SLED.lamp; dogs-lamp.ts
// lights it). Jack sits knees up, elbows out, the camera at his eye.
//
// The sled's frame: x forward, y up from the snow under the runners, z to its right, metres; the origin is under
// the middle of the basket.

type V3 = [number, number, number];
type RGB = [number, number, number];

export interface SledMesh {
  position: Float32Array;
  normal: Float32Array;
  /** linear albedo */
  color: Float32Array;
  /** the musher only: x how far a vertex sinks as his knees give (0 feet .. 1 hips and above), y how far it goes forward (the knees) */
  give: Float32Array;
  /** how much of the sky a vertex sees: 1 in the open, less inside a hood */
  shade: Float32Array;
  index: Uint16Array;
  triangles: number;
}

// the musher's head, and the way he looks (a little down, at his dogs)
const HEAD: V3 = [-0.93, 1.6, 0];
const LOOK = -0.14;

/** Where things meet the sled, for the lines, the snow and the lamp. */
export const SLED = {
  /** the runners: half their gauge, where their tails end, where they leave the snow at the front, and where the bow's tip is */
  gauge: 0.26,
  tail: -1.5,
  front: 0.86,
  bow: 1.2,
  /** the bridle's ring under the bow */
  bridle: [1.12, 0.2] as [number, number],
  /** the headlamp at the brow of the musher's hood */
  lamp: [HEAD[0] + Math.cos(LOOK) * 0.172 - Math.sin(LOOK) * 0.118, HEAD[1] + Math.sin(LOOK) * 0.172 + Math.cos(LOOK) * 0.118, 0] as V3,
};

const WOOD: RGB = [0.4, 0.27, 0.14];
const WOOD_DARK: RGB = [0.2, 0.13, 0.07];
const BLACK: RGB = [0.014, 0.014, 0.017];
const BAG: RGB = [0.05, 0.07, 0.13];
const SKIN_FUR: RGB = [0.4, 0.33, 0.25];
const SKIN_PALE: RGB = [0.66, 0.62, 0.54];
const PARKA: RGB = [0.36, 0.05, 0.035];
const PARKA_DARK: RGB = [0.1, 0.02, 0.018];
const RUFF: RGB = [0.6, 0.5, 0.36];
const RUFF_TIP: RGB = [0.82, 0.76, 0.64];
const TROUSER: RGB = [0.03, 0.034, 0.045];
const BOOT: RGB = [0.11, 0.1, 0.09];
const FACE: RGB = [0.62, 0.43, 0.34];
const GAITER: RGB = [0.05, 0.055, 0.07];
const MITT: RGB = [0.42, 0.29, 0.14];
const CUFF: RGB = [0.2, 0.13, 0.06];
const JACKET: RGB = [0.04, 0.115, 0.5];
const JACKET_DARK: RGB = [0.016, 0.03, 0.12];
const SUIT: RGB = [0.016, 0.017, 0.022];
const GLOVE: RGB = [0.03, 0.03, 0.036];
const LENS: RGB = [0.05, 0.06, 0.08];
const LAMP_BODY: RGB = [0.03, 0.03, 0.035];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mid = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

type Tone = RGB | ((ca: number, sa: number) => RGB);
interface Ring { p: V3; r: number; r2?: number; c: Tone; s?: number }

export function sledMesh(): SledMesh {
  const pos: number[] = [], col: number[] = [], give: number[] = [], shade: number[] = [], idx: number[] = [];
  /** set while the musher is being built */
  let giving = false;
  const vert = (p: V3, c: RGB, s = 1) => {
    pos.push(p[0], p[1], p[2]);
    col.push(c[0], c[1], c[2]);
    shade.push(s);
    if (giving) {
      const t = Math.min(1, Math.max(0, (p[1] - 0.06) / 0.84));
      give.push(t * t * (3 - 2 * t), Math.exp(-(((p[1] - 0.5) / 0.24) ** 2)));
    } else give.push(0, 0);
    return pos.length / 3 - 1;
  };
  /** a squared timber from a to b, w wide (across `side`) and h deep; faces flat */
  const beam = (a: V3, b: V3, w: number, h: number, c: RGB, side: V3 = [0, 0, 1]) => {
    const ax = unit(sub(b, a));
    let u = unit(cross(side, ax));
    if (!Number.isFinite(u[0]) || Math.hypot(...u) < 0.5) u = [0, 1, 0];
    const s = unit(cross(ax, u));
    const corner = (p: V3, i: number, j: number): V3 => [p[0] + s[0] * w * i + u[0] * h * j, p[1] + s[1] * w * i + u[1] * h * j, p[2] + s[2] * w * i + u[2] * h * j];
    const q = (p0: V3, p1: V3, p2: V3, p3: V3) => { const v = [p0, p1, p2, p3].map((p) => vert(p, c)); idx.push(v[0], v[1], v[2], v[0], v[2], v[3]); };
    const A = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([i, j]) => corner(a, i, j));
    const B = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([i, j]) => corner(b, i, j));
    for (let k = 0; k < 4; k++) { const k1 = (k + 1) % 4; q(A[k], B[k], B[k1], A[k1]); }
    q(A[0], A[1], A[2], A[3]);
    q(B[3], B[2], B[1], B[0]);
  };
  const tone = (c: Tone, ca: number, sa: number): RGB => (typeof c === 'function' ? c(ca, sa) : c);
  /**
   * A round skin through rings. With `frame` every ring lies in that one frame (so a skin may turn back inside
   * itself, as a hood's rim does); without, each ring is square to the limb's own run. A ring's radius is `r`
   * across and `r2` along `up`; its colour may go by the angle round it (cosine toward `up`, sine across).
   */
  const limb = (rings: Ring[], sides: number, up: V3 = [0, 0, 1], capIn: number | null = 0.02, capOut: number | null = 0.02, frame?: { ax: V3; u: V3; s: V3 }) => {
    const first = pos.length / 3;
    const n = rings.length;
    const frames: { ax: V3; u: V3; s: V3 }[] = [];
    for (let i = 0; i < n; i++) {
      if (frame) { frames.push(frame); continue; }
      const a = rings[Math.max(0, i - 1)].p, b = rings[Math.min(n - 1, i + 1)].p;
      const ax = unit(sub(b, a));
      const s = unit(cross(ax, up));
      const u = unit(cross(s, ax));
      frames.push({ ax, u, s });
    }
    rings.forEach((r, i) => {
      const f = frames[i];
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const ru = (r.r2 ?? r.r) * ca, rs = r.r * sa;
        vert([r.p[0] + f.u[0] * ru + f.s[0] * rs, r.p[1] + f.u[1] * ru + f.s[1] * rs, r.p[2] + f.u[2] * ru + f.s[2] * rs], tone(r.c, ca, sa), r.s ?? 1);
      }
    });
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
      const a = first + i * sides + k, b = first + i * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
      idx.push(a, b, c, b, d, c);
    }
    const cap = (i: number, out: number, flip: boolean) => {
      const r = rings[i], f = frames[i];
      const cv = vert([r.p[0] + f.ax[0] * out, r.p[1] + f.ax[1] * out, r.p[2] + f.ax[2] * out], tone(r.c, 1, 0), r.s ?? 1);
      for (let k = 0; k < sides; k++) {
        const a = first + i * sides + k, b = first + i * sides + ((k + 1) % sides);
        if (flip) idx.push(cv, b, a); else idx.push(cv, a, b);
      }
    };
    if (capIn !== null) cap(0, -capIn, true);
    if (capOut !== null) cap(n - 1, capOut, false);
  };

  // ---- the sled ----
  const G = SLED.gauge;
  for (const s of [-1, 1]) {
    const z = s * G;
    // runner: long and thin, curling up at the front to the bow
    beam([SLED.tail, 0.016, z], [SLED.front, 0.016, z], 0.05, 0.032, WOOD_DARK);
    beam([0.85, 0.016, z], [1.03, 0.07, z], 0.045, 0.03, WOOD_DARK);
    beam([1.02, 0.065, z], [1.11, 0.215, z * 0.96], 0.04, 0.03, WOOD_DARK);
    // the foot pad on the runner's tail
    beam([-1.42, 0.04, z], [-0.98, 0.04, z], 0.085, 0.016, BLACK);
    // stanchions up to the rail, and the rail sweeping down to the bow
    const rail = (x: number) => (x < 0.45 ? 0.66 - (x + 0.76) * 0.125 : 0.5 - (x - 0.45) * 0.52);
    for (const x of [-0.1, 0.5]) beam([x, 0.03, z], [x, rail(x), z * 0.94], 0.03, 0.035, WOOD);
    beam([-0.76, 0.66, z * 0.92], [0.45, rail(0.45), z * 0.94], 0.03, 0.036, WOOD);
    beam([0.45, rail(0.45), z * 0.94], [0.9, rail(0.9), z * 0.94], 0.03, 0.034, WOOD);
    beam([0.9, rail(0.9), z * 0.94], [1.11, 0.22, z * 0.9], 0.03, 0.032, WOOD);
    // the handlebar's upright, leaning back
    beam([-0.72, 0.03, z], [-0.86, 1.05, z * 0.9], 0.032, 0.04, WOOD);
  }
  // the driving bow across the uprights, the bed, the cross pieces
  beam([-0.86, 1.05, -G * 0.92], [-0.86, 1.05, G * 0.92], 0.036, 0.036, WOOD, [1, 0, 0]);
  beam([-0.76, 0.2, 0], [0.88, 0.2, 0], 0.5, 0.03, WOOD);
  // the brush bow: a black bar round the front
  beam([1.1, 0.215, -G * 0.92], [1.2, 0.225, -0.1], 0.04, 0.05, BLACK, [1, 0, 0]);
  beam([1.2, 0.225, -0.1], [1.2, 0.225, 0.1], 0.04, 0.05, BLACK, [1, 0, 0]);
  beam([1.2, 0.225, 0.1], [1.1, 0.215, G * 0.92], 0.04, 0.05, BLACK, [1, 0, 0]);
  // the bag packed in the basket, and the reindeer skin over it where he sits
  beam([-0.7, 0.35, 0], [0.84, 0.33, 0], 0.45, 0.27, BAG);
  beam([-0.42, 0.505, 0], [0.5, 0.49, 0], 0.5, 0.035, SKIN_FUR);
  beam([-0.46, 0.5, 0], [-0.42, 0.5, 0], 0.54, 0.03, SKIN_PALE);
  beam([0.5, 0.485, 0], [0.56, 0.47, 0], 0.54, 0.03, SKIN_PALE);

  // ---- people ----
  interface Person {
    /** per side (-1 left, 1 right): ankle, knee, hip; the way the foot points */
    foot: (s: number) => V3; knee: (s: number) => V3; hip: (s: number) => V3; toe: V3;
    pelvis: V3; chest: V3; neck: V3; head: V3;
    /** radians the face is turned up from straight ahead */
    look: number;
    elbow: (s: number) => V3; hand: (s: number) => V3; shoulder: number;
    /** the coat, its shaded folds, a band across the chest; trousers; the hood's lining; a fur ruff round its rim */
    coat: RGB; fold: RGB; band?: RGB; legs: RGB; ruff?: RGB; mitt: RGB; cuff: RGB;
    /** how far below the hips the coat hangs (as a share of the back's length), and how padded he is */
    hem: number; bulk: number;
    /** what covers the lower face */
    gaiter: RGB;
  }
  const person = (o: Person) => {
    const B = o.bulk;
    for (const s of [-1, 1]) {
      const f = o.foot(s), k = o.knee(s), h = o.hip(s);
      const t = unit(o.toe);
      // a winter boot: a thick sole from the heel to a round toe, the shaft up over the ankle
      limb([
        { p: [f[0] - t[0] * 0.085, f[1] - t[1] * 0.085 - 0.055, f[2]], r: 0.05, r2: 0.04, c: BOOT },
        { p: [f[0] + t[0] * 0.02, f[1] + t[1] * 0.02 - 0.05, f[2]], r: 0.06, r2: 0.055, c: BOOT },
        { p: [f[0] + t[0] * 0.13, f[1] + t[1] * 0.13 - 0.058, f[2]], r: 0.06, r2: 0.048, c: BOOT },
        { p: [f[0] + t[0] * 0.21, f[1] + t[1] * 0.21 - 0.066, f[2]], r: 0.048, r2: 0.036, c: BLACK },
      ], 6, [0, 1, 0], 0.03, 0.035);
      // the leg: padded trousers, fullest at the thigh, gathered into the boot
      limb([
        { p: [f[0], f[1] - 0.03, f[2]], r: 0.064 * B, c: BOOT },
        { p: mid(f, k, 0.3), r: 0.07 * B, c: BOOT },
        { p: mid(f, k, 0.42), r: 0.078 * B, c: o.legs },
        { p: mid(f, k, 0.85), r: 0.08 * B, c: o.legs },
        { p: k, r: 0.086 * B, c: o.legs },
        { p: mid(k, h, 0.5), r: 0.1 * B, c: o.legs },
        { p: h, r: 0.108 * B, c: o.legs },
      ], 6, [0, 0, 1], 0.02, 0.03);
    }
    // the coat from its hem to the collar: full at the hem, drawn in at the waist, square at the shoulders
    const sp = (t: number): V3 => [o.pelvis[0] + (o.chest[0] - o.pelvis[0]) * t, o.pelvis[1] + (o.chest[1] - o.pelvis[1]) * t, 0];
    // its front and back catch more than its sides hold: a fold's worth of shade down each flank
    const cloth = (t: number): Tone => (ca, sa) => {
      const base = o.band && t > 0.34 && t < 0.62 ? o.band : o.coat;
      const w = Math.abs(sa) > 0.8 ? 0.45 : 0;
      void ca;
      return [base[0] + (o.fold[0] - base[0]) * w, base[1] + (o.fold[1] - base[1]) * w, base[2] + (o.fold[2] - base[2]) * w];
    };
    limb([
      { p: sp(-o.hem), r: 0.215 * B, r2: 0.165 * B, c: o.fold },
      { p: sp(-o.hem * 0.6), r: 0.21 * B, r2: 0.16 * B, c: cloth(-0.2) },
      { p: sp(0.12), r: 0.185 * B, r2: 0.145 * B, c: cloth(0.12) },
      { p: sp(0.42), r: 0.18 * B, r2: 0.14 * B, c: cloth(0.42) },
      { p: sp(0.74), r: 0.2 * B, r2: 0.15 * B, c: cloth(0.74) },
      { p: sp(0.98), r: 0.215 * B, r2: 0.135 * B, c: cloth(0.98) },
      { p: mid(o.chest, o.neck, 0.5), r: 0.15 * B, r2: 0.115 * B, c: o.coat },
      { p: o.neck, r: 0.1, r2: 0.095, c: o.fold },
    ], 10, [1, 0, 0], 0.03, 0.02);
    // arms: padded sleeves, a mitt's gauntlet over each cuff, the mitt broad and flat
    for (const s of [-1, 1]) {
      const sh: V3 = [o.chest[0], o.chest[1] - 0.05, s * o.shoulder];
      const e = o.elbow(s), hd = o.hand(s);
      const fore = unit(sub(hd, e));
      const past = (d: number): V3 => [hd[0] + fore[0] * d, hd[1] + fore[1] * d, hd[2] + fore[2] * d];
      limb([
        { p: sh, r: 0.088 * B, c: o.coat },
        { p: mid(sh, e, 0.5), r: 0.08 * B, c: o.coat },
        { p: e, r: 0.072 * B, c: o.fold },
        { p: mid(e, hd, 0.5), r: 0.066 * B, c: o.coat },
        { p: past(-0.075), r: 0.06 * B, c: o.coat },
        { p: past(-0.07), r: 0.076, c: o.cuff },
        { p: past(-0.005), r: 0.066, c: o.cuff },
        { p: past(0.015), r: 0.072, r2: 0.05, c: o.mitt },
        { p: past(0.085), r: 0.068, r2: 0.046, c: o.mitt },
        { p: past(0.135), r: 0.045, r2: 0.034, c: o.mitt },
      ], 6, [0, 1, 0], 0.035, 0.03);
    }
    // the hood: a shell about the head, its rim turned in on itself round the face (a fur ruff, or the cloth's
    // own edge), and inside the opening the face, set back where the hood's shadow holds it
    const fw: V3 = [Math.cos(o.look), Math.sin(o.look), 0];
    const frame = { ax: fw, u: [-Math.sin(o.look), Math.cos(o.look), 0] as V3, s: [0, 0, 1] as V3 };
    const at = (t: number, lift = 0): V3 => [o.head[0] + fw[0] * t + frame.u[0] * lift, o.head[1] + fw[1] * t + frame.u[1] * lift, o.head[2]];
    const rim = o.ruff ?? o.fold;
    const tip = o.ruff ? RUFF_TIP : o.coat;
    const face: Tone = (ca) => (ca < -0.15 ? o.gaiter : FACE);
    limb([
      { p: at(-0.15, 0.01), r: 0.06, r2: 0.066, c: o.fold },
      { p: at(-0.115, 0.012), r: 0.118, r2: 0.128, c: o.coat },
      { p: at(-0.04, 0.012), r: 0.146, r2: 0.158, c: o.coat },
      { p: at(0.04, 0.008), r: 0.15, r2: 0.162, c: o.coat },
      { p: at(0.098), r: 0.142, r2: 0.154, c: o.coat },
      { p: at(0.122), r: o.ruff ? 0.162 : 0.146, r2: o.ruff ? 0.176 : 0.158, c: rim },
      { p: at(0.15), r: o.ruff ? 0.15 : 0.138, r2: o.ruff ? 0.164 : 0.15, c: tip },
      { p: at(0.148), r: 0.124, r2: 0.136, c: rim, s: 0.7 },
      { p: at(0.11), r: 0.108, r2: 0.12, c: o.fold, s: 0.3 },
      { p: at(0.078, -0.004), r: 0.094, r2: 0.108, c: GAITER, s: 0.22 },
      { p: at(0.09, -0.006), r: 0.074, r2: 0.09, c: face, s: 0.5 },
      { p: at(0.108, -0.01), r: 0.04, r2: 0.05, c: face, s: 0.72 },
    ], 10, [0, 1, 0], 0.03, 0.012, frame);
  };

  // the musher: on the runner tails, knees bent over them and bent again at the hip to the bar, hood up
  giving = true;
  person({
    foot: (s) => [-1.21, 0.15, s * G],
    toe: [1, -0.04, 0],
    knee: (s) => [-1.02, 0.55, s * 0.22],
    hip: (s) => [-1.27, 0.93, s * 0.1],
    pelvis: [-1.28, 0.97, 0], chest: [-1.04, 1.38, 0], neck: [-0.99, 1.48, 0], head: HEAD, look: LOOK,
    shoulder: 0.215,
    elbow: (s) => [-1.13, 1.09, s * 0.35],
    hand: (s) => [-0.935, 1.085, s * 0.2],
    coat: PARKA, fold: PARKA_DARK, legs: TROUSER, ruff: RUFF, mitt: MITT, cuff: CUFF, hem: 0.34, bulk: 1.08, gaiter: GAITER,
  });
  // his headlamp: a small housing on a band at the hood's brow
  {
    const [lx, ly] = SLED.lamp;
    const c = Math.cos(LOOK), s = Math.sin(LOOK);
    beam([lx - c * 0.05, ly - s * 0.05, 0], [lx - c * 0.004, ly - s * 0.004, 0], 0.062, 0.046, LAMP_BODY);
  }
  giving = false;

  // Jack: on the skin at the front of the basket, knees up, the camera at his eye
  person({
    foot: (s) => [0.87, 0.6, s * 0.11],
    toe: [0.5, 0.86, 0],
    knee: (s) => [0.5, 0.83, s * 0.14],
    hip: (s) => [0.11, 0.63, s * 0.1],
    pelvis: [0.07, 0.65, 0], chest: [0.03, 1.1, 0], neck: [0.05, 1.2, 0], head: [0.075, 1.33, 0], look: -0.03,
    shoulder: 0.2,
    elbow: (s) => [s > 0 ? 0.22 : 0.24, 0.93, s * 0.27],
    hand: (s) => (s > 0 ? [0.215, 1.2, 0.135] : [0.275, 1.185, -0.06]),
    coat: JACKET, fold: JACKET_DARK, band: SUIT, legs: SUIT, mitt: GLOVE, cuff: SUIT, hem: 0.14, bulk: 1, gaiter: FACE,
  });
  // the camera: its body against his brow, the prism's hump, the grip, the lens out in front with its hood
  beam([0.19, 1.335, 0.005], [0.245, 1.335, 0.005], 0.15, 0.1, BLACK);
  beam([0.195, 1.397, 0], [0.235, 1.397, 0], 0.062, 0.034, BLACK);
  beam([0.2, 1.33, 0.078], [0.26, 1.33, 0.078], 0.03, 0.105, BLACK);
  limb([
    { p: [0.24, 1.33, 0], r: 0.04, c: BLACK },
    { p: [0.33, 1.328, 0], r: 0.043, c: SUIT },
    { p: [0.345, 1.328, 0], r: 0.05, c: BLACK },
    { p: [0.405, 1.327, 0], r: 0.052, c: BLACK },
    { p: [0.395, 1.327, 0], r: 0.04, c: LENS, s: 0.6 },
  ], 8, [0, 1, 0], 0, 0.0, { ax: [1, 0, 0], u: [0, 1, 0], s: [0, 0, 1] });

  // normals: flat for the timbers (their vertices are their own), smooth for the limbs
  const position = new Float32Array(pos);
  const normal = new Float32Array(position.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2];
    const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) { normal[o] += nx; normal[o + 1] += ny; normal[o + 2] += nz; }
  }
  for (let i = 0; i < normal.length; i += 3) {
    const l = Math.hypot(normal[i], normal[i + 1], normal[i + 2]) || 1;
    normal[i] /= l; normal[i + 1] /= l; normal[i + 2] /= l;
  }
  return { position, normal, color: new Float32Array(col), give: new Float32Array(give), shade: new Float32Array(shade), index: new Uint16Array(idx), triangles: idx.length / 3 };
}
