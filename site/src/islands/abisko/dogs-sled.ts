// The sled behind the dogs and the two people on it, as data: a wooden basket sled about 2.7 m long on runners,
// a brush bow round its front, a packed bag in the basket with a reindeer skin over it, the musher standing on
// the runner tails behind the handlebar, and Jack sitting at the front of the basket with his camera to his eye
// (the clips from the lake show him there). True scale; no three here.
//
// The people are dressed for a night on the lake: hoods up, the face a shadow inside the hood's opening, big
// mitts, padded sleeves and trousers, boots. The musher rides as a driver does, knees bent over the runners and
// bent again at the hip to reach the bar; his headlamp sits at the brow of his hood (SLED.lamp; dogs-lamp.ts
// lights it). Jack sits on the skin with his legs out along the bag, elbows in, the camera at his eye.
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
  /** the run of the member a vertex is on (the wood's grain runs along it), a unit vector in the sled's frame */
  axis: Float32Array;
  /** what it is made of: KIND */
  kind: Float32Array;
  index: Uint16Array;
  triangles: number;
  /** where the drawn figures' triangles begin in the index (×3): the MakeHuman figures (figures.bin) replace them */
  people: number;
  /** Jack's camera at his eye, as vertices [first, end): it goes with him when his seat empties (dogs.ts) */
  camera: [number, number];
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
  /** the headlamp on the front of the musher's hood, above the ruff (the posed musher's, pipeline/abisko_figures.py) */
  lamp: [-0.771, 1.675, 0] as V3,
  /** the way his head looks, radians up from level */
  look: LOOK,
  /** Jack's eye at the viewfinder (the posed figure's right eye, 12 mm in front of the eyeball's centre) */
  eye: [0.1453, 1.3415, 0.0323] as V3,
};

/** what a vertex is made of, for the material (dogs.ts): its grain, its sheen, its roughness */
export const KIND = { cloth: 0, wood: 1, plastic: 2, rubber: 3, metal: 4, bag: 5, fur: 6, lens: 7, lamp: 8 } as const;

// varnished ash, as the stanchions and rails behind his team are in his frame of 24 March (abisko-20250324-015)
const ASH: RGB = [0.52, 0.36, 0.19];
const ASH_END: RGB = [0.36, 0.23, 0.11];
const LASH: RGB = [0.13, 0.085, 0.045];
const SHOE: RGB = [0.62, 0.64, 0.66];
const BOW_TUBE: RGB = [0.018, 0.019, 0.022];
const TAPE: RGB = [0.02, 0.02, 0.022];
const ALU: RGB = [0.55, 0.56, 0.58];
const STEEL: RGB = [0.3, 0.3, 0.31];
const MAT: RGB = [0.025, 0.025, 0.027];
const BAG_SIDE: RGB = [0.04, 0.042, 0.048];
const BAG_SEAM: RGB = [0.28, 0.035, 0.025];
const STRAP: RGB = [0.045, 0.045, 0.05];
const BLACK: RGB = [0.014, 0.014, 0.017];
const BAG: RGB = [0.05, 0.053, 0.06];
const SKIN_FUR: RGB = [0.15, 0.115, 0.08];
const SKIN_PALE: RGB = [0.42, 0.38, 0.31];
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
  const pos: number[] = [], col: number[] = [], give: number[] = [], shade: number[] = [], idx: number[] = [], axes: number[] = [], kinds: number[] = [];
  /** set while the musher is being built */
  let giving = false;
  /** what is being built: its material and the run of its grain */
  let kind: number = KIND.cloth;
  let grain: V3 = [0, 1, 0];
  const vert = (p: V3, c: RGB, s = 1) => {
    pos.push(p[0], p[1], p[2]);
    col.push(c[0], c[1], c[2]);
    shade.push(s);
    axes.push(grain[0], grain[1], grain[2]);
    kinds.push(kind);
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
  // A Nordic basket sled of the kind the tour kennels run, at true scale: ash runners on white plastic shoes,
  // curled up at the front to a black plastic brush bow; four ash stanchions a side lashed to the runners and
  // carrying a bed of five long slats on cross bridges and a top rail that sweeps down to the bow; the
  // handlebar's uprights leaning back from the runners, braced to the basket, the driving bow taped where the
  // hands go; rubber-topped footboards on the runner tails; a claw brake hinged under the bed's back with its
  // two steel claws under the musher's feet; a drag mat on a cord between the runners; and a packed sled bag
  // in the basket, piped at its seams and strapped down, a reindeer skin over it where Jack sits.
  // Members are swept along their paths with a rounded square section (a superellipse) and smooth normals, so
  // their edges catch the light as a turned and sanded edge does.
  const G = SLED.gauge;
  type Paint = RGB | ((p: V3, t: number, ca: number, sa: number) => RGB);
  const paint = (c: Paint, p: V3, t: number, ca: number, sa: number): RGB => (typeof c === 'function' ? c(p, t, ca, sa) : c);
  const line = (a: V3, b: V3, n = 1): V3[] => Array.from({ length: n + 1 }, (_, i) => mid(a, b, i / n));
  const bez = (a: V3, b: V3, c: V3, d: V3, n: number): V3[] => Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t, A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, D = t * t * t;
    return [A * a[0] + B * b[0] + C * c[0] + D * d[0], A * a[1] + B * b[1] + C * c[1] + D * d[1], A * a[2] + B * b[2] + C * c[2] + D * d[2]] as V3;
  });
  /**
   * A member swept along a path: w across (the side of `up`) and h deep (toward `up`), a superellipse of power
   * `sq` (2 round, 4 a square with eased corners), its ends closed. `size(t)` scales the section along the run.
   */
  const sweep = (path: V3[], w: number, h: number, c: Paint, k: number, up: V3 = [0, 1, 0], o: { sides?: number; sq?: number; size?: (t: number) => number; ends?: boolean } = {}) => {
    const sides = o.sides ?? 12, e = 2 / (o.sq ?? 4);
    kind = k;
    grain = unit(sub(path[path.length - 1], path[0]));
    const first = pos.length / 3, n = path.length;
    const frames: { ax: V3; u: V3; s: V3 }[] = [];
    for (let i = 0; i < n; i++) {
      const ax = unit(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
      let s = cross(ax, up);
      if (Math.hypot(...s) < 1e-3) s = cross(ax, [1, 0, 0]);
      s = unit(s);
      frames.push({ ax, u: unit(cross(s, ax)), s });
    }
    path.forEach((p, i) => {
      const f = frames[i], t = n > 1 ? i / (n - 1) : 0, z = o.size ? o.size(t) : 1;
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const ru = Math.sign(ca) * Math.abs(ca) ** e * h * 0.5 * z, rs = Math.sign(sa) * Math.abs(sa) ** e * w * 0.5 * z;
        vert([p[0] + f.u[0] * ru + f.s[0] * rs, p[1] + f.u[1] * ru + f.s[1] * rs, p[2] + f.u[2] * ru + f.s[2] * rs], paint(c, p, t, ca, sa));
      }
    });
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) {
      const a = first + i * sides + j, b = first + i * sides + ((j + 1) % sides);
      idx.push(a, b, a + sides, b, b + sides, a + sides);
    }
    if (o.ends === false) return;
    for (const [i, flip] of [[0, true], [n - 1, false]] as [number, boolean][]) {
      const f = frames[i], p = path[i], out = (flip ? -1 : 1) * Math.min(w, h) * 0.12;
      const cv = vert([p[0] + f.ax[0] * out, p[1] + f.ax[1] * out, p[2] + f.ax[2] * out], paint(c, p, flip ? 0 : 1, 1, 0));
      for (let j = 0; j < sides; j++) {
        const a = first + i * sides + j, b = first + i * sides + ((j + 1) % sides);
        if (flip) idx.push(cv, b, a); else idx.push(cv, a, b);
      }
    }
  };
  /** the varnished ash, a little darker on its end grain and where hands and boots wear it */
  const ash: Paint = (_p, t) => (t < 0.02 || t > 0.98 ? ASH_END : ASH);
  /** rawhide lashing wound round a joint: a short fat sleeve, ridged */
  const lash = (at: V3, dir: V3, r: number, len = 0.026) => {
    const d = unit(dir);
    const path = line([at[0] - d[0] * len * 0.5, at[1] - d[1] * len * 0.5, at[2] - d[2] * len * 0.5], [at[0] + d[0] * len * 0.5, at[1] + d[1] * len * 0.5, at[2] + d[2] * len * 0.5], 6);
    sweep(path, r, r, LASH, KIND.rubber, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], { sides: 10, sq: 3, size: (t) => 1 + 0.08 * Math.abs(Math.sin(t * Math.PI * 6)) });
  };

  const STAN = [-0.6, -0.15, 0.3, 0.72];
  const railY = (x: number) => (x < 0.72 ? 0.465 - (x + 0.6) * 0.04 : 0.412 - (x - 0.72) * 0.6);
  for (const s of [-1, 1]) {
    const z = s * G;
    // the shoe: white plastic under the whole runner, curling up with it
    sweep([...line([SLED.tail, 0.006, z], [0.72, 0.006, z], 8), ...bez([0.72, 0.006, z], [0.95, 0.006, z], [1.05, 0.035, z], [1.1, 0.115, z], 8).slice(1)], 0.046, 0.012, SHOE, KIND.plastic, [0, 1, 0], { sq: 6 });
    // the ash runner on it, curled in a long arc up to the brush bow
    sweep([...line([SLED.tail, 0.03, z], [0.72, 0.03, z], 8), ...bez([0.72, 0.03, z], [0.98, 0.03, z], [1.1, 0.1, z], [1.13, 0.245, z * 0.97], 10).slice(1)], 0.024, 0.036, ash, KIND.wood);
    // the footboard on the runner's tail, rubber-topped and ribbed
    sweep(line([-1.47, 0.054, z], [-0.95, 0.054, z]), 0.1, 0.012, TAPE, KIND.rubber, [0, 1, 0], { sq: 8 });
    for (let x = -1.43; x < -0.97; x += 0.045) sweep(line([x, 0.061, z - 0.045], [x, 0.061, z + 0.045]), 0.012, 0.006, TAPE, KIND.rubber, [0, 1, 0], { sides: 6, sq: 3 });
    // the stanchions, lashed to the runner at the foot and to the bridge under the bed
    for (const x of STAN) {
      const top: V3 = [x + (x > 0.6 ? 0.03 : 0), railY(x), z * 0.955];
      sweep(line([x, 0.048, z], top, 3), 0.026, 0.026, ash, KIND.wood, [1, 0, 0]);
      lash([x, 0.06, z], sub(top, [x, 0.048, z]), 0.034);
      lash([x, 0.19, z * 0.99], [0, 0, 1], 0.034, 0.03);
    }
    // the top rail, from the handlebar's brace forward and down in a sweep to the bow
    sweep([...line([-0.66, railY(-0.6), z * 0.955], [0.72, railY(0.72), z * 0.955], 8), ...bez([0.72, railY(0.72), z * 0.955], [0.92, 0.36, z * 0.95], [1.06, 0.29, z * 0.95], [1.13, 0.255, z * 0.96], 8).slice(1)], 0.022, 0.03, ash, KIND.wood);
    // the handlebar's upright, leaning back from the runner, and its brace to the basket
    sweep(line([-0.74, 0.048, z], [-0.865, 0.955, z * 0.92], 6), 0.03, 0.034, ash, KIND.wood, [1, 0, 0]);
    lash([-0.74, 0.07, z], [-0.13, 0.9, 0], 0.04, 0.035);
    sweep(line([-0.6, railY(-0.6) - 0.01, z * 0.955], [-0.8, 0.72, z * 0.93], 2), 0.02, 0.024, ash, KIND.wood);
    lash([-0.8, 0.715, z * 0.93], [-0.13, 0.9, 0], 0.04, 0.03);
  }
  // the driving bow over the uprights, taped black where the musher's hands hold it
  sweep(bez([-0.865, 0.955, -G * 0.92], [-0.9, 1.12, -G * 0.92], [-0.9, 1.12, G * 0.92], [-0.865, 0.955, G * 0.92], 20), 0.03, 0.032,
    (p) => (Math.abs(p[2]) > 0.13 && Math.abs(p[2]) < 0.235 ? TAPE : ASH), KIND.wood, [1, 0, 0], { ends: false });
  // the bridges under the bed, and its five long slats
  for (const x of STAN) sweep(line([x, 0.19, -G * 0.99], [x, 0.19, G * 0.99]), 0.032, 0.024, ash, KIND.wood, [0, 1, 0]);
  for (let i = -2; i <= 2; i++) sweep(line([-0.66, 0.209, i * 0.098], [0.8, 0.209, i * 0.098], 4), 0.07, 0.012, ash, KIND.wood, [0, 1, 0], { sq: 5 });
  // the brush bow: a black plastic tube round the front, from one runner's curl to the other's
  sweep(bez([1.13, 0.25, -G * 0.96], [1.27, 0.26, -G * 0.85], [1.27, 0.26, G * 0.85], [1.13, 0.25, G * 0.96], 18), 0.028, 0.028, BOW_TUBE, KIND.plastic, [0, 1, 0], { sq: 2, sides: 10 });
  lash([1.13, 0.25, -G * 0.96], [0.8, 0, 0.6], 0.036, 0.03);
  lash([1.13, 0.25, G * 0.96], [0.8, 0, -0.6], 0.036, 0.03);
  // the bridle's loop under the bow, where the gangline is clipped
  sweep(bez([1.06, 0.12, -0.06], [1.16, 0.2, -0.05], [1.16, 0.2, 0.05], [1.06, 0.12, 0.06], 10), 0.012, 0.012, [0.5, 0.09, 0.03], KIND.rubber, [0, 1, 0], { sq: 2, sides: 6 });

  // the claw brake: a hinge bar across the back bridge, the aluminium bar back under his feet with its
  // rubber pad, and two steel claws under it held clear of the snow by its bungee
  sweep(line([-0.62, 0.155, -0.2], [-0.62, 0.155, 0.2]), 0.022, 0.022, STEEL, KIND.metal, [0, 1, 0], { sq: 2, sides: 8 });
  sweep(line([-0.62, 0.15, 0], [-1.1, 0.11, 0], 3), 0.06, 0.022, ALU, KIND.metal, [0, 1, 0], { sq: 6 });
  sweep(line([-1.08, 0.126, 0], [-0.93, 0.138, 0]), 0.066, 0.01, TAPE, KIND.rubber, [0, 1, 0], { sq: 8 });
  for (const s of [-1, 1]) sweep(bez([-1.04, 0.1, s * 0.022], [-1.06, 0.06, s * 0.024], [-1.1, 0.04, s * 0.024], [-1.13, 0.022, s * 0.026], 6), 0.012, 0.016, STEEL, KIND.metal, [0, 0, 1], { size: (t) => 1 - t * 0.6 });
  sweep(line([-0.98, 0.115, 0], [-0.8, 0.205, 0], 2), 0.01, 0.01, BLACK, KIND.rubber, [0, 1, 0], { sq: 2, sides: 6 });
  // the drag mat on the snow between the runners, a length of track rubber with its lugs, on a cord
  sweep(line([-1.44, 0.01, 0], [-1.0, 0.01, 0]), 0.3, 0.01, MAT, KIND.rubber, [0, 1, 0], { sq: 8 });
  for (let x = -1.41; x < -1.02; x += 0.055) sweep(line([x, 0.018, -0.13], [x, 0.018, 0.13]), 0.016, 0.01, MAT, KIND.rubber, [0, 1, 0], { sides: 6, sq: 4 });
  sweep(bez([-1.0, 0.015, 0], [-0.9, 0.02, 0], [-0.75, 0.1, 0], [-0.64, 0.15, 0], 6), 0.008, 0.008, BLACK, KIND.rubber, [0, 0, 1], { sq: 2, sides: 5 });

  // the packed sled bag, filling the basket and standing a little proud of the rails; piped red at its seams
  {
    const X0 = -0.6, X1 = 0.8, n = 22;
    const path: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const x = X0 + (X1 - X0) * i / n;
      const sag = 0.025 * Math.exp(-(((x - 0.25) / 0.22) ** 2));
      path.push([x, 0.355 - sag * 0.5 + 0.006 * Math.sin(x * 23), 0]);
    }
    const size = (t: number) => { const a = Math.min(t, 1 - t) * (X1 - X0); return 0.62 + 0.38 * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, a / 0.05)) ** 2)); };
    sweep(path, 0.47, 0.29, (_p, _t, ca, sa) => (Math.abs(Math.abs(ca) - 0.707) < 0.12 && ca > 0 && Math.abs(Math.abs(sa) - 0.707) < 0.12 ? BAG_SEAM : ca > 0.3 ? BAG : BAG_SIDE), KIND.bag, [0, 1, 0], { sides: 24, sq: 5, size });
    // two straps round it
    for (const x of [-0.32, 0.5]) sweep(line([x - 0.02, 0.355, 0], [x + 0.02, 0.355, 0]), 0.478, 0.298, STRAP, KIND.rubber, [0, 1, 0], { sides: 24, sq: 5, ends: false });
    // the reindeer skin over it where Jack sits, its edges paler and hanging over the bag's sides
    sweep(line([-0.22, 0.497, 0], [0.62, 0.487, 0], 6), 0.5, 0.03, (_p, t, _ca, sa) => (Math.abs(sa) > 0.85 || t < 0.05 || t > 0.95 ? SKIN_PALE : SKIN_FUR), KIND.fur, [0, 1, 0], { sides: 16, sq: 3 });
  }
  grain = [0, 1, 0];
  kind = KIND.cloth;

  // Jack's camera at his right eye, as the MakeHuman figure holds it: a mid-size DSLR body with its prism and
  // grip, the eyecup, and a standard zoom with its ribbed ring, its hood and the dark glass in it
  const camFrom = pos.length / 3;
  {
    const [ex, ey, ez] = SLED.eye;
    const CAM: RGB = [0.022, 0.022, 0.025];
    const ly = ey - 0.042;
    sweep(line([ex + 0.022, ey - 0.036, ez], [ex + 0.096, ey - 0.036, ez]), 0.135, 0.098, CAM, KIND.plastic, [0, 1, 0], { sq: 5 });
    sweep(line([ex + 0.03, ey - 0.046, ez + 0.058], [ex + 0.118, ey - 0.046, ez + 0.058]), 0.042, 0.09, BLACK, KIND.rubber, [0, 1, 0], { sq: 3 });
    sweep(line([ex + 0.034, ey + 0.016, ez], [ex + 0.084, ey + 0.012, ez]), 0.062, 0.042, CAM, KIND.plastic, [0, 1, 0], { sq: 4 });
    sweep(line([ex + 0.004, ey, ez], [ex + 0.024, ey, ez]), 0.036, 0.03, BLACK, KIND.rubber, [0, 1, 0], { sq: 3 });
    sweep(line([ex + 0.094, ly, ez], [ex + 0.104, ly, ez]), 0.066, 0.066, STEEL, KIND.metal, [0, 1, 0], { sq: 2, sides: 16 });
    sweep(line([ex + 0.104, ly, ez], [ex + 0.19, ly, ez], 8), 0.072, 0.072, (_p, t) => (t > 0.3 && t < 0.75 && Math.floor(t * 40) % 2 ? BLACK : CAM), KIND.rubber, [0, 1, 0], { sq: 2, sides: 16 });
    sweep(line([ex + 0.19, ly, ez], [ex + 0.236, ly, ez], 3), 0.084, 0.084, CAM, KIND.plastic, [0, 1, 0], { sq: 2, sides: 16, size: (t) => 1 + 0.12 * t, ends: false });
    sweep(line([ex + 0.2, ly, ez], [ex + 0.203, ly, ez]), 0.07, 0.07, LENS, KIND.lens, [0, 1, 0], { sq: 2, sides: 16 });
  }
  const camTo = pos.length / 3;
  // the musher's headlamp on the front of his hood above the ruff (the posed musher's head: centre, up, forward
  // from pipeline/abisko_figures.py): a small black housing on its tilt bracket, the lens at its front, and the
  // elastic band round the hood; it sinks with his knees as his head does
  {
    const C: V3 = [-0.9333, 1.6271, 0], U: V3 = [0.1395, 0.9902, 0], F: V3 = [0.9902, -0.1395, 0];
    const at = (f: number, u: number, z: number): V3 => [C[0] + F[0] * f + U[0] * u, C[1] + F[1] * f + U[1] * u, z];
    giving = true;
    const L = SLED.lamp;
    const back = (d: number): V3 => [L[0] - F[0] * d, L[1] - F[1] * d, 0];
    sweep(line(back(0.042), back(0.006)), 0.058, 0.036, LAMP_BODY, KIND.plastic, U, { sq: 5 });
    sweep(line(back(0.05), back(0.036)), 0.03, 0.03, LAMP_BODY, KIND.plastic, U, { sq: 3 });
    sweep(line(back(0.008), back(0.002)), 0.03, 0.03, STEEL, KIND.metal, U, { sq: 2, sides: 14 });
    sweep(line(back(0.003), back(0.0)), 0.025, 0.025, LENS, KIND.lamp, U, { sq: 2, sides: 14 });
    // the band: round the hood a little above the brow, under the lamp at the front
    const band: V3[] = [];
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      band.push(at(Math.cos(a) * 0.118, 0.07 - 0.02 * Math.max(0, -Math.cos(a)), Math.sin(a) * 0.127));
    }
    sweep(band, 0.004, 0.026, BLACK, KIND.rubber, U, { sides: 6, sq: 4, ends: false });
    giving = false;
  }
  grain = [0, 1, 0];
  kind = KIND.cloth;
  const people = idx.length;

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
    const lx = HEAD[0] + Math.cos(LOOK) * 0.172 - Math.sin(LOOK) * 0.118, ly = HEAD[1] + Math.sin(LOOK) * 0.172 + Math.cos(LOOK) * 0.118;
    const c = Math.cos(LOOK), s = Math.sin(LOOK);
    beam([lx - c * 0.05, ly - s * 0.05, 0], [lx - c * 0.004, ly - s * 0.004, 0], 0.062, 0.046, LAMP_BODY);
  }
  giving = false;

  // Jack: in a long sit on the skin, as the garmented figure sits (pipeline/abisko_figures.py): his seat on the
  // skin, his legs out along the bag, knees a little up, heels on the bag before its front, the camera at his eye
  // (the legs are six-sided, so a thigh's flat underside lies 0.87 of its radius below the hip: 0.597 sets it in the fur)
  person({
    foot: (s) => [0.755, 0.64, s * 0.15],
    toe: [0.8, 0.6, 0],
    knee: (s) => [0.35, 0.765, s * 0.14],
    hip: (s) => [-0.045, 0.597, s * 0.1],
    pelvis: [-0.045, 0.603, 0], chest: [0.0, 1.043, 0], neck: [0.03, 1.142, 0], head: [0.055, 1.272, 0], look: -0.03,
    shoulder: 0.2,
    elbow: (s) => [s > 0 ? 0.2 : 0.22, 0.872, s * 0.27],
    hand: (s) => (s > 0 ? [0.195, 1.142, 0.135] : [0.255, 1.127, -0.06]),
    coat: JACKET, fold: JACKET_DARK, band: SUIT, legs: SUIT, mitt: GLOVE, cuff: SUIT, hem: 0.14, bulk: 1, gaiter: FACE,
  });
  // the camera: its body against his brow, the prism's hump, the grip, the lens out in front with its hood
  beam([0.17, 1.277, 0.005], [0.225, 1.277, 0.005], 0.15, 0.1, BLACK);
  beam([0.175, 1.339, 0], [0.215, 1.339, 0], 0.062, 0.034, BLACK);
  beam([0.18, 1.272, 0.078], [0.24, 1.272, 0.078], 0.03, 0.105, BLACK);
  limb([
    { p: [0.22, 1.272, 0], r: 0.04, c: BLACK },
    { p: [0.31, 1.27, 0], r: 0.043, c: SUIT },
    { p: [0.325, 1.27, 0], r: 0.05, c: BLACK },
    { p: [0.385, 1.269, 0], r: 0.052, c: BLACK },
    { p: [0.375, 1.269, 0], r: 0.04, c: LENS, s: 0.6 },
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
  return {
    position, normal, color: new Float32Array(col), give: new Float32Array(give), shade: new Float32Array(shade),
    axis: new Float32Array(axes), kind: new Float32Array(kinds), index: new Uint16Array(idx), triangles: idx.length / 3, people,
    camera: [camFrom, camTo],
  };
}
