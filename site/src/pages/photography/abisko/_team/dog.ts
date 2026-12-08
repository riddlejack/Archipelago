// One sled dog: an Alaskan husky as the dog yard's were, lean and leggy, a deep chest to the elbow and a
// tucked waist, a wedge head with a stop and big pricked ears, a brush of a tail. Built on a skeleton:
// a spine from the hip joint to the withers that pitches and flexes, a neck and a head that move on their
// own, forelegs of shoulder, elbow, wrist and pastern, hind legs of hip, stifle, hock and metatarsus,
// solved by two-bone IK from where the paw is. The paws are planted: in stance a paw moves back exactly as
// far as the team moves forward, so nothing slides. The tail is a chain of springs, so it follows through.
//
// Units: the withers are 1 above the ground; x runs forward (the way the team faces), y down. The dog's
// station (its hip joint standing) is x = 0.

import { type Pt, type RGBA, TAU, brush, clamp01, contour, css, flicks, hash, ik, lerp, limbOutline, noise, smooth, smoothPath, spline } from './ink';

export type Action = 'tilt' | 'bow' | 'howl' | 'shake' | 'lick' | 'bark' | 'pant' | 'hop';

export interface Coat {
  key: string;
  label: string;
  /** body colour, a darker saddle over the back (or null), the underside and lower legs */
  base: RGBA;
  saddle: RGBA | null;
  belly: RGBA;
  /** the saddle runs this far down the body's depth (0 the back, 1 the belly) */
  saddleTo: number;
  /** below this height the legs take the belly colour */
  legTo: number;
  /** the head: a cap and mask (or null: one colour) and the muzzle and cheeks */
  head: RGBA;
  cap: RGBA | null;
  muzzle: RGBA;
  /** the ruff of the throat and chest */
  throat: RGBA;
  /** tan points on the cheeks, brows and lower legs */
  points: RGBA | null;
  eyeNear: RGBA;
  eyeFar: RGBA;
  tailTip: RGBA | null;
  paws: RGBA | null;
  /** an ink mass: a paper rim parts the near legs from the body instead of a contour */
  dark: boolean;
  harness: RGBA;
  /** the tongue out at a lope */
  tongue: number;
  /** carriage: tail curl standing (0 low, 1 curled over the back), head height */
  curl: number;
  headUp: number;
  size: number;
  action: Action;
}

const INK: RGBA = [22, 26, 34, 0.94];
const PINK: RGBA = [214, 112, 122, 0.95];
const MOUTH: RGBA = [64, 30, 36, 0.95];
const SHADOW: RGBA = [96, 124, 172, 0.34];

export const COATS: Coat[] = [
  {
    key: 'white',
    label: 'the white dog with pale blue eyes',
    base: [246, 247, 249, 1],
    saddle: null,
    belly: [232, 236, 242, 1],
    saddleTo: 0.5,
    legTo: 0.4,
    head: [246, 247, 249, 1],
    cap: null,
    muzzle: [244, 245, 247, 1],
    throat: [244, 245, 247, 1],
    points: null,
    eyeNear: [132, 186, 228, 1],
    eyeFar: [132, 186, 228, 1],
    tailTip: null,
    paws: null,
    dark: false,
    harness: [44, 58, 96, 0.95],
    tongue: 0.4,
    curl: 1,
    headUp: 0.6,
    size: 1,
    action: 'tilt',
  },
  {
    key: 'masked',
    label: 'the gray and white dog with a mask and blue eyes',
    base: [196, 200, 207, 1],
    saddle: [64, 68, 77, 1],
    belly: [243, 244, 246, 1],
    saddleTo: 0.5,
    legTo: 0.62,
    head: [240, 241, 244, 1],
    cap: [58, 62, 72, 1],
    muzzle: [243, 244, 246, 1],
    throat: [243, 244, 246, 1],
    points: null,
    eyeNear: [140, 190, 230, 1],
    eyeFar: [140, 190, 230, 1],
    tailTip: [240, 241, 244, 1],
    paws: null,
    dark: false,
    harness: [44, 58, 96, 0.95],
    tongue: 0.7,
    curl: 0.85,
    headUp: 0.8,
    size: 0.98,
    action: 'bow',
  },
  {
    key: 'tan',
    label: 'the tan and gray dog who howls',
    base: [178, 152, 118, 1],
    saddle: [122, 108, 90, 1],
    belly: [222, 206, 178, 1],
    saddleTo: 0.42,
    legTo: 0.5,
    head: [182, 156, 120, 1],
    cap: [134, 116, 94, 1],
    muzzle: [214, 196, 162, 1],
    throat: [222, 206, 178, 1],
    points: null,
    eyeNear: [150, 104, 52, 1],
    eyeFar: [150, 104, 52, 1],
    tailTip: [96, 84, 70, 1],
    paws: null,
    dark: false,
    harness: [44, 58, 96, 0.95],
    tongue: 0.2,
    curl: 0.5,
    headUp: 0.4,
    size: 1.03,
    action: 'howl',
  },
  {
    key: 'wolf',
    label: 'the wolf-grey dog with amber eyes',
    base: [118, 116, 114, 1],
    saddle: [54, 56, 62, 1],
    belly: [204, 194, 178, 1],
    saddleTo: 0.55,
    legTo: 0.5,
    head: [98, 96, 96, 1],
    cap: [50, 52, 58, 1],
    muzzle: [190, 180, 164, 1],
    throat: [190, 182, 168, 1],
    points: null,
    eyeNear: [196, 134, 58, 1],
    eyeFar: [196, 134, 58, 1],
    tailTip: [40, 42, 48, 1],
    paws: null,
    dark: false,
    harness: [168, 52, 44, 0.95],
    tongue: 0.3,
    curl: 0.35,
    headUp: 0.5,
    size: 1.04,
    action: 'shake',
  },
  {
    key: 'licker',
    label: 'the black and white dog with one blue eye and one brown',
    base: [34, 36, 42, 1],
    saddle: [28, 30, 36, 1],
    belly: [242, 243, 246, 1],
    saddleTo: 0.6,
    legTo: 0.66,
    head: [242, 243, 246, 1],
    cap: [30, 32, 38, 1],
    muzzle: [242, 243, 246, 1],
    throat: [242, 243, 246, 1],
    points: null,
    eyeNear: [150, 96, 52, 1],
    eyeFar: [140, 190, 230, 1],
    tailTip: [242, 243, 246, 1],
    paws: null,
    dark: false,
    harness: [44, 58, 96, 0.95],
    tongue: 0.5,
    curl: 0.9,
    headUp: 0.7,
    size: 0.97,
    action: 'lick',
  },
  {
    key: 'barker',
    label: 'the black dog with a white chest who barks',
    base: [34, 34, 40, 1],
    saddle: null,
    belly: [44, 42, 46, 1],
    saddleTo: 0.6,
    legTo: 0.18,
    head: [34, 34, 40, 1],
    cap: null,
    muzzle: [52, 46, 46, 1],
    throat: [234, 232, 228, 1],
    points: [150, 108, 70, 1],
    eyeNear: [120, 80, 44, 1],
    eyeFar: [120, 80, 44, 1],
    tailTip: null,
    paws: [226, 222, 216, 1],
    dark: true,
    harness: [176, 198, 72, 0.95],
    tongue: 0.6,
    curl: 0.6,
    headUp: 0.5,
    size: 1.0,
    action: 'bark',
  },
  {
    key: 'oddeye',
    label: 'the black dog with one blue eye and one amber, tongue out',
    base: [26, 28, 33, 1],
    saddle: null,
    belly: [30, 32, 37, 1],
    saddleTo: 0.6,
    legTo: 0.1,
    head: [26, 28, 33, 1],
    cap: null,
    muzzle: [30, 32, 37, 1],
    throat: [30, 32, 37, 1],
    points: null,
    eyeNear: [150, 200, 236, 1],
    eyeFar: [210, 160, 70, 1],
    tailTip: null,
    paws: null,
    dark: true,
    harness: [176, 198, 72, 0.95],
    tongue: 1,
    curl: 0.75,
    headUp: 0.55,
    size: 1.05,
    action: 'pant',
  },
  {
    key: 'runner',
    label: 'the black dog with tan legs and a pale eye',
    base: [30, 31, 36, 1],
    saddle: null,
    belly: [40, 38, 40, 1],
    saddleTo: 0.6,
    legTo: 0.36,
    head: [30, 31, 36, 1],
    cap: null,
    muzzle: [44, 40, 40, 1],
    throat: [36, 36, 40, 1],
    points: [176, 128, 80, 1],
    eyeNear: [178, 206, 226, 1],
    eyeFar: [178, 206, 226, 1],
    tailTip: [236, 234, 230, 1],
    paws: [236, 232, 226, 1],
    dark: true,
    harness: [176, 198, 72, 0.95],
    tongue: 0.8,
    curl: 0.45,
    headUp: 0.45,
    size: 1.01,
    action: 'hop',
  },
];

/** The team's gait this frame, shared by every dog. */
export interface Gait {
  /** units per second along the ground */
  speed: number;
  /** strides per second */
  f: number;
  /** share of the cycle a paw is down */
  beta: number;
  /** phase offsets per leg: near hind, near fore, far hind, far fore */
  offs: number[];
  trotK: number;
  lopeK: number;
  /** 0 standing still .. 1 moving */
  moveK: number;
  /** a held phase (debug) or null */
  held: number | null;
  /** team acceleration, units/s² */
  acc: number;
  /** the take-off from a stand (_team.ts LAUNCH), 0..1 each: dug in (low, leaning into the harness, the neck out, the
   *  paws churning at `slip` units/s whatever the team's speed) and barking (the jaw snapping open, teeth bared) */
  dig?: number;
  slip?: number;
  bark?: number;
}

/** The standing life of a dog: weights 0..1, eased by the team. */
export interface Life {
  sit: number;
  lie: number;
  look: number;
  shake: number;
  wag: number;
  pant: number;
  /** an action under way: its kind and progress 0..1 */
  act: Action | null;
  actT: number;
}

export interface FootEvent {
  x: number;
  hind: boolean;
  down: boolean;
}

interface Foot {
  x: number;
  y: number;
  stance: boolean;
  sx: number;
}

const HIND_FEMUR = 0.27;
const HIND_TIBIA = 0.3;
const META = 0.18;
const FORE_HUM = 0.27;
const FORE_RAD = 0.32;
const PASTERN = 0.09;

const fr = (x: number) => x - Math.floor(x);

export class Dog {
  coat: Coat;
  seed: number;
  phase: number;
  jit: number;
  feet: Foot[];
  tail: { a: number[]; v: number[] };
  ear = { a: 0, v: 0 };
  headTurn = 1;
  events: FootEvent[] = [];
  /** last frame's outline, for the pointer (local units) and its bounds */
  hit: Path2D | null = null;
  box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  mouth: Pt = [0, 0];
  private prevHipY = 0;
  private hipVy = 0;
  private settled = false;

  constructor(coat: Coat, seed: number) {
    this.coat = coat;
    this.seed = seed;
    this.phase = hash(seed * 3.7);
    this.jit = (hash(seed * 5.1) - 0.5) * 0.1;
    this.feet = [0, 1, 2, 3].map((i) => ({ x: i % 2 ? 0.75 : 0.03, y: 0, stance: true, sx: 0 }));
    this.tail = { a: [], v: [] };
  }

  /** The skeleton for this frame (also moves the paws and the tail). */
  pose(g: Gait, life: Life, t: number, dt: number) {
    const c = this.coat;
    this.events.length = 0;
    // --- the cycle ---
    const fEff = g.f * (1 + this.jit);
    if (g.held !== null) this.phase = fr(g.held + hash(this.seed) * 0.5);
    else if (!(g.speed < 0.04 && this.settled)) this.phase = fr(this.phase + Math.max(g.speed < 0.04 ? 1.1 : 0, fEff) * dt);
    const ph = this.phase;
    const { trotK, lopeK, moveK } = g;
    const walkK = (1 - trotK) * (1 - lopeK);
    const trK = trotK * (1 - lopeK);
    // --- the body over the cycle ---
    const dyWalk = 0.012 * Math.cos(TAU * 2 * (ph - 0.1));
    const dyTrot = 0.032 * Math.cos(TAU * 2 * (ph - g.beta / 2));
    const dyLope = 0.03 * Math.cos(TAU * 2 * (ph - 0.16)) - 0.045 * Math.cos(TAU * (ph - 0.9));
    let dy = (walkK * dyWalk + trK * dyTrot + lopeK * dyLope) * moveK;
    let pitch = lopeK * 0.1 * Math.sin(TAU * (ph - 0.64)) * moveK;
    let flex = lopeK * Math.cos(TAU * (ph - 0.92)) * moveK;
    // leaning into the pull: the body lower and longer at speed
    const crouch = 0.06 * lopeK * moveK + 0.012 * trK * moveK;
    let hip: Pt = [0.02 * flex - 0.02 * lopeK, -0.7 * c.size + crouch + dy];
    // dug in at a take-off: down on the haunches and stretched forward into the harness, the front a little lower
    const dig = g.dig ?? 0;
    if (dig > 0) {
      hip = [hip[0] - 0.035 * dig, hip[1] + 0.09 * dig * c.size];
      pitch -= 0.07 * dig;
    }
    // --- the standing life ---
    const still = 1 - moveK;
    const sit = life.sit * still;
    const lie = life.lie * still;
    const act = life.act;
    const at = life.actT;
    const env = act ? smooth(at / 0.15) * smooth((1 - at) / 0.2) : 0;
    const bow = act === 'bow' ? env * still : 0;
    const hop = act === 'hop' ? Math.max(0, Math.sin(Math.PI * clamp01((at - 0.1) / 0.32))) + Math.max(0, Math.sin(Math.PI * clamp01((at - 0.48) / 0.32))) * 0.7 : 0;
    const shake = Math.max(life.shake, act === 'shake' ? env : 0);
    // sit: the hips drop to the ground and the front rises; lie: everything down
    hip = [lerp(hip[0], -0.04, Math.max(sit, lie)), lerp(lerp(hip[1], -0.3, sit), -0.25, lie)];
    pitch = lerp(lerp(pitch, 0.6, sit), 0.06, lie);
    flex = lerp(lerp(flex, 0.35, sit), 0.1, lie);
    // the play bow: front down on the elbows, rear up
    hip[1] = lerp(hip[1], -0.74, bow);
    pitch = lerp(pitch, -0.42, bow);
    hip[1] -= hop * 0.22;
    pitch += hop * 0.12;
    // --- the frame of the body ---
    const ca = Math.cos(-pitch);
    const sa = Math.sin(-pitch);
    const sz = c.size;
    const shakeT = t * TAU * 8.5;
    const F = (u: number, w: number): Pt => {
      const u2 = u - 0.09 * flex * smooth((u - 0.15) / 0.5);
      const arch = 0.045 * flex * Math.sin(Math.PI * clamp01((u + 0.1) / 0.8)) * (w < 0 ? 1 : 0.5);
      let w2 = w - arch;
      if (shake > 0) w2 += shake * 0.03 * Math.sin(shakeT + u * 9) * (w < 0 ? 1 : -1);
      const x = u2 * sz;
      const y = w2 * sz;
      return [hip[0] + x * ca - y * sa, hip[1] + x * sa + y * ca];
    };
    const withers = F(0.6, -0.3);
    const shoulderJ = F(0.73, 0.06);
    const hipJ = F(0, 0);
    // vertical velocity of the hips, for the tail's bounce
    if (dt > 0) {
      const vy = (hip[1] - this.prevHipY) / dt;
      this.hipVy = vy;
    }
    this.prevHipY = hip[1];

    // --- the paws ---
    // (dug in, the paws churn at the slip speed and slide back under a body that has hardly moved: digging)
    const speed = Math.max(g.speed, g.slip ?? 0);
    const stanceLen = fEff > 0 ? (speed * g.beta) / Math.max(0.8, fEff) : 0;
    const liftH = (0.07 * walkK + 0.13 * trK + 0.2 * lopeK) * Math.max(0.35, moveK);
    const fold = 0.5 * walkK + 0.85 * trK + 1.15 * lopeK;
    let settled = true;
    const legs: { paw: Pt; ang: number; hind: boolean; far: boolean }[] = [];
    for (let i = 0; i < 4; i++) {
      const hind = i % 2 === 0;
      const far = i >= 2;
      const ft = this.feet[i];
      const phi = fr(ph + g.offs[i]);
      const inStance = phi < g.beta;
      const neutral = hind ? hipJ[0] + 0.02 - 0.05 * lopeK - 0.06 * dig : shoulderJ[0] + 0.03 + 0.1 * lopeK + 0.08 * dig;
      let ang: number;
      if (g.held !== null) {
        if (inStance) {
          const p = phi / g.beta;
          ft.x = neutral + stanceLen / 2 - stanceLen * p;
          ft.y = 0;
        } else {
          const s = (phi - g.beta) / (1 - g.beta);
          ft.x = lerp(neutral - stanceLen / 2, neutral + stanceLen / 2, swingX(s, hind, lopeK));
          ft.y = -liftH * Math.pow(Math.sin(Math.PI * s), 0.8) * (hind ? 0.85 : 1);
        }
        ft.stance = inStance;
      } else if (inStance) {
        if (!ft.stance) {
          ft.stance = true;
          ft.y = 0;
          this.events.push({ x: ft.x, hind, down: true });
        }
        ft.x -= speed * dt;
        ft.y = 0;
      } else {
        const s = (phi - g.beta) / (1 - g.beta);
        if (ft.stance) {
          ft.stance = false;
          ft.sx = ft.x;
          this.events.push({ x: ft.x, hind, down: false });
        }
        ft.x = lerp(ft.sx, neutral + stanceLen / 2, swingX(s, hind, lopeK));
        ft.y = -liftH * Math.pow(Math.sin(Math.PI * s), 0.8) * (hind ? 0.85 : 1);
      }
      if (!(ft.stance && Math.abs(ft.x - neutral) < 0.06)) settled = false;
      // the distal segment's angle (radians from straight down; positive: the paw ahead of the wrist,
      // or the hock behind the paw)
      if (ft.stance) {
        const p = clamp01(g.held !== null ? phi / g.beta : (neutral + stanceLen / 2 - ft.x) / Math.max(0.05, stanceLen));
        ang = hind ? lerp(0.3, -0.5 * Math.min(1, speed / 3), p) : lerp(0.1 + 0.12 * Math.min(1, speed / 2), -0.6 * Math.min(1, speed / 3), p * p);
      } else {
        const s = (phi - g.beta) / (1 - g.beta);
        const sf = Math.sin(Math.PI * Math.min(1, s / 0.8));
        ang = hind ? lerp(-0.5, 0.36, smooth(s)) - 1.0 * fold * sf : lerp(-0.6, 0.4, smooth(s)) - 2.0 * fold * Math.pow(sf, 1.3);
      }
      let paw: Pt = [ft.x, ft.y];
      // standing poses override the gait's paws
      if (sit > 0) {
        const tp: Pt = hind ? [hipJ[0] + 0.3, 0] : [shoulderJ[0] + 0.02, 0];
        paw = [lerp(paw[0], tp[0], sit), lerp(paw[1], tp[1], sit)];
        ang = lerp(ang, hind ? 1.5 : 0.15, sit);
      }
      if (lie > 0) {
        const tp: Pt = hind ? [hipJ[0] + 0.3, 0] : [shoulderJ[0] + 0.42, 0];
        paw = [lerp(paw[0], tp[0], lie), lerp(paw[1], tp[1], lie)];
        ang = lerp(ang, hind ? 1.5 : 1.45, lie);
      }
      if (bow > 0 && !hind) {
        paw = [lerp(paw[0], shoulderJ[0] + 0.3, bow), lerp(paw[1], 0, bow)];
        ang = lerp(ang, 1.4, bow);
      }
      if (hop > 0) {
        paw = [paw[0], paw[1] - hop * (hind ? 0.12 : 0.2)];
        ang -= hop * (hind ? 0.6 : 1.4);
      }
      legs.push({ paw, ang, hind, far });
    }
    this.settled = settled;

    // --- neck and head ---
    const run = lopeK * moveK;
    const tr = trK * moveK;
    const bobCounter = -dy * 2.2;
    let neckA = lerp(-0.85 - c.headUp * 0.2, -0.38, run) + tr * 0.2 + bobCounter + pitch * -0.5;
    let headA = lerp(0.3, 0.12, run) - c.headUp * 0.05 + (run > 0 ? 0.05 * Math.sin(TAU * (ph - 0.5)) * run : 0);
    let jaw = (0.16 * run + 0.06 * tr) * (0.6 + 0.4 * c.tongue);
    let tongue = run * c.tongue + tr * c.tongue * 0.4;
    let earBack = 0.3 * run + 0.15 * tr;
    let earPerk = 1;
    let turn = 1;
    // standing: the head up, a slow look round
    if (still > 0) {
      neckA = lerp(neckA, -0.9 - c.headUp * 0.22 + 0.06 * noise(t * 0.4 + this.seed), still);
      headA = lerp(headA, 0.32 + 0.1 * noise(t * 0.3 + this.seed * 2), still);
      neckA = lerp(neckA, -0.75, lie * 0.6);
    }
    neckA = lerp(neckA, -0.6, bow);
    headA = lerp(headA, -0.1, bow);
    // look back at the musher: the head comes round over the shoulder
    turn = lerp(1, -1, smooth(life.look));
    if (life.look > 0) neckA = lerp(neckA, -1.45, smooth(life.look) * 0.8);
    // panting
    const pant = Math.max(life.pant, act === 'pant' ? env : 0);
    if (pant > 0) {
      jaw = Math.max(jaw, (0.3 + 0.06 * Math.sin(t * TAU * 3.2)) * pant);
      tongue = Math.max(tongue, pant);
      earBack = lerp(earBack, 0.35, pant);
    }
    let howlK = 0;
    let barkK = 0;
    let lickK = 0;
    if (act === 'howl') {
      howlK = env;
      neckA = lerp(neckA, -1.55, howlK);
      headA = lerp(headA, -1.2 + 0.05 * Math.sin(t * 9), howlK);
      jaw = lerp(jaw, 0.32, smooth((at - 0.15) / 0.15) * smooth((0.9 - at) / 0.1));
      tongue = lerp(tongue, 0, howlK);
      earBack = lerp(earBack, 0.7, howlK);
    } else if (act === 'tilt') {
      const k = env;
      const wob = Math.sin(clamp01((at - 0.1) / 0.8) * Math.PI * 2.2);
      headA = lerp(headA, -0.42 + 0.2 * wob, k);
      neckA = lerp(neckA, -1.3, k * 0.6);
      earPerk = 1 + 0.22 * k;
      earBack = lerp(earBack, -0.25, k);
    } else if (act === 'bark') {
      barkK = env;
      const snap = Math.max(0, Math.sin(clamp01((at - 0.12) / 0.66) * Math.PI * 3)) * barkK;
      jaw = Math.max(jaw, 0.42 * snap);
      headA += 0.12 * snap;
      neckA = lerp(neckA, -0.85, barkK) - 0.08 * snap;
      earBack = lerp(earBack, -0.1, barkK);
    } else if (act === 'lick') {
      lickK = env;
      jaw = Math.max(jaw, 0.12 * lickK);
      headA = lerp(headA, 0.15, lickK);
    } else if (act === 'bow') {
      jaw = Math.max(jaw, 0.22 * env);
      tongue = Math.max(tongue, 0.8 * env);
    } else if (act === 'hop') {
      neckA -= 0.3 * env;
      jaw = Math.max(jaw, 0.2 * env);
      tongue = Math.max(tongue, env);
    }
    // the take-off: the neck out level and the head low into the pull, ears back; and the barking, every dog at its own
    // rate, the jaw snapping open over bared teeth (his frames of the team at the start, IMG_1376 and the head-on four),
    // the hand's marks by the muzzle on a few of them
    let bare = 0;
    if (dig > 0) {
      neckA = lerp(neckA, -0.26, dig);
      headA = lerp(headA, 0.06, dig);
      earBack = lerp(earBack, 0.8, dig);
    }
    const barkL = g.bark ?? 0;
    if (barkL > 0) {
      const bp = t * TAU * (3.0 + 0.9 * hash(this.seed * 1.7)) + this.seed * 2.1;
      const snap = Math.max(0, Math.sin(bp));
      jaw = Math.max(jaw, (0.2 + 0.26 * snap) * barkL);
      headA -= 0.06 * snap * barkL;
      tongue = Math.min(tongue, 0.35);
      bare = barkL;
      if (hash(this.seed * 2.3) < 0.5) barkK = Math.max(barkK, barkL * (0.35 + 0.65 * snap));
    }
    if (shake > 0) {
      headA += shake * 0.18 * Math.sin(shakeT * 1.1);
      jaw = Math.max(jaw, 0.08 * shake);
    }
    // the ears follow the head with a spring (and flap in a shake)
    const earTarget = earBack + (shake > 0 ? shake * 0.7 * Math.sin(shakeT * 1.1 + 1) : 0);
    if (dt > 0) {
      const k = 260;
      const cdamp = 14;
      this.ear.v += (k * (earTarget - this.ear.a) - cdamp * this.ear.v + this.hipVy * 6) * dt;
      this.ear.a += this.ear.v * dt;
    } else this.ear.a = earTarget;
    // the head's turn eases (snaps through the middle quickly)
    this.headTurn = dt > 0 ? lerp(this.headTurn, turn, 1 - Math.exp(-dt / 0.07)) : turn;

    // --- the tail: a chain of springs ---
    const TN = 7;
    const curl = c.curl;
    const wagA = Math.max(life.wag, act === 'pant' || act === 'hop' || act === 'bow' || act === 'tilt' ? env : 0);
    const wagF = act === 'pant' || act === 'hop' ? 4.2 : 3;
    const standBase = lerp(-2.4, -1.75, curl);
    const standCurve = lerp(0.12, 0.42, curl);
    let base = lerp(standBase, lerp(-2.55, -2.9, run), moveK);
    let curve = lerp(standCurve, lerp(0.2, 0.06, run), moveK);
    if (sit > 0) {
      base = lerp(base, 2.7, sit);
      curve = lerp(curve, -0.1, sit);
    }
    if (lie > 0) {
      base = lerp(base, 2.9, lie);
      curve = lerp(curve, -0.08, lie);
    }
    if (bow > 0) base = lerp(base, -1.6, bow);
    base += -pitch + wagA * 0.42 * Math.sin(t * TAU * wagF + this.seed) + (shake > 0 ? shake * 0.5 * Math.sin(shakeT + 2) : 0);
    if (moveK > 0.5 && run < 0.5) base += 0.04 * Math.sin(TAU * 2 * ph);
    if (this.tail.a.length === 0 || dt === 0) {
      this.tail.a = [];
      this.tail.v = [];
      for (let i = 0; i < TN; i++) {
        this.tail.a.push(base + curve * i);
        this.tail.v.push(0);
      }
    } else {
      const steps = Math.ceil(dt / (1 / 240));
      const h = dt / steps;
      for (let st = 0; st < steps; st++) {
        for (let i = 0; i < TN; i++) {
          const target = i === 0 ? base : this.tail.a[i - 1] + curve;
          const k = lerp(520, 150, i / (TN - 1));
          const damp = 2 * Math.sqrt(k) * 0.55;
          const acc = k * angDiff(target, this.tail.a[i]) - damp * this.tail.v[i] + this.hipVy * 2.5 * Math.cos(this.tail.a[i]);
          this.tail.v[i] += acc * h;
        }
        for (let i = 0; i < TN; i++) this.tail.a[i] += this.tail.v[i] * h;
      }
    }

    return {
      F,
      hip,
      pitch,
      withers,
      shoulderJ,
      hipJ,
      legs,
      neckA,
      headA,
      jaw,
      tongue,
      earAng: this.ear.a,
      earPerk,
      turn: this.headTurn,
      howlK,
      barkK,
      bare,
      lickK,
      lickT: at,
      shake,
      sit,
      lie,
    };
  }

  /**
   * Draw the dog under the current transform (units). `fade` mixes every colour towards the paper (the
   * far dog of a pair), `lw` is the line's weight in units.
   */
  draw(ctx: CanvasRenderingContext2D, P: ReturnType<Dog['pose']>, paper: RGBA, fade: number, lw: number) {
    const c = this.coat;
    const C = (col: RGBA, a = 1) => css(col, paper, fade, a);
    const ink = C(INK);
    const sz = c.size;
    const { F } = P;
    const parts: Pt[][] = [];

    // ---- geometry ----
    const torso: Pt[] = [
      F(-0.17, -0.19),
      F(-0.05, -0.255),
      F(0.18, -0.25),
      F(0.4, -0.258),
      F(0.6, -0.305),
      F(0.7, -0.29),
      F(0.83, -0.08),
      F(0.875, 0.03),
      F(0.83, 0.16),
      F(0.69, 0.245),
      F(0.52, 0.24),
      F(0.36, 0.17),
      F(0.21, 0.075),
      F(0.07, 0.08),
      F(-0.15, 0.06),
      F(-0.225, -0.06),
    ];
    const neckBase = F(0.71, -0.15);
    const nd: Pt = [Math.cos(P.neckA), Math.sin(P.neckA)];
    const atlas: Pt = [neckBase[0] + nd[0] * 0.25 * sz, neckBase[1] + nd[1] * 0.25 * sz];
    const hs = 1.32 * sz;
    const turn = P.turn;
    const ha = P.headA;
    const hc = Math.cos(ha);
    const hsn = Math.sin(ha);
    // head local → units; `turn` mirrors the head about the atlas to look back, squeezing through the
    // middle of the turn
    const hm = 0.25 + 0.75 * Math.abs(turn);
    const Hd = (x: number, y: number): Pt => {
      const xx = x * hs * hm;
      const yy = y * hs;
      let dx = xx * hc - yy * hsn;
      const dy = xx * hsn + yy * hc;
      if (turn < 0) dx = -dx;
      return [atlas[0] + dx, atlas[1] + dy];
    };
    const npx = -nd[1];
    const npy = nd[0];
    const neck: Pt[] = [
      F(0.48, -0.285),
      [lerp(F(0.5, -0.3)[0], atlas[0], 0.5) - npx * 0.075 * sz, lerp(F(0.5, -0.3)[1], atlas[1], 0.5) - npy * 0.075 * sz],
      Hd(-0.05, -0.03),
      Hd(0.06, 0.1),
      [lerp(F(0.88, 0.02)[0], atlas[0], 0.5) + npx * 0.11 * sz, lerp(F(0.88, 0.02)[1], atlas[1], 0.5) + npy * 0.11 * sz],
      F(0.875, 0.04),
      F(0.7, 0.0),
    ];
    const headPts: Pt[] = [
      [-0.05, -0.02],
      [0.02, -0.085],
      [0.1, -0.106],
      [0.17, -0.088],
      [0.215, -0.06],
      [0.29, -0.043],
      [0.345, -0.03],
      [0.367, -0.006],
      [0.356, 0.021],
      [0.3, 0.034],
      [0.2, 0.044],
      [0.14, 0.05],
      [0.08, 0.078],
      [0.0, 0.088],
      [-0.055, 0.045],
    ];
    const head = headPts.map(([x, y]) => Hd(x, y));
    // the lower jaw, opening about the corner of the mouth
    const jc: Pt = [0.13, 0.048];
    const J = (x: number, y: number): Pt => {
      const a = P.jaw;
      const dx = x - jc[0];
      const dy = y - jc[1];
      return Hd(jc[0] + dx * Math.cos(a) - dy * Math.sin(a), jc[1] + dx * Math.sin(a) + dy * Math.cos(a));
    };
    const jawPts: Pt[] = [J(0.12, 0.04), J(0.3, 0.034), J(0.315, 0.052), J(0.25, 0.075), J(0.14, 0.098), J(0.06, 0.098)];
    this.mouth = Hd(0.36, 0.02);

    const ear = (far: boolean): Pt[] => {
      const off = far ? 0.045 : 0;
      const b0: Pt = [0.0 + off, -0.072];
      const b1: Pt = [0.095 + off, -0.098];
      const bc: Pt = [(b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2];
      const a = -P.earAng * 0.9 + (far ? 0.12 : 0);
      const per = P.earPerk * (far ? 0.94 : 1);
      const R = (x: number, y: number): Pt => {
        const dx = (x - bc[0]) * per;
        const dy = (y - bc[1]) * per;
        return Hd(bc[0] + dx * Math.cos(a) - dy * Math.sin(a), bc[1] + dx * Math.sin(a) + dy * Math.cos(a));
      };
      return [R(b0[0], b0[1]), R(-0.008 + off, -0.16), R(0.022 + off, -0.236), R(0.066 + off, -0.175), R(b1[0], b1[1])];
    };

    // legs: the whole limb (the thigh or the upper arm merges into the body) and its lower part, whose
    // edges are drawn where it crosses the body and the far legs
    const legGeo = P.legs.map((L) => {
      if (L.hind) {
        const hipJ = L.far ? F(-0.02, -0.02) : F(0.0, 0.0);
        const paw = L.paw;
        const hock: Pt = [paw[0] - Math.sin(L.ang) * META * sz, paw[1] - 0.05 * sz - Math.cos(L.ang) * META * sz];
        const ankle: Pt = [paw[0] - 0.012 * sz, paw[1] - 0.05 * sz];
        const stifle = ik(hipJ, hock, HIND_FEMUR * sz, HIND_TIBIA * sz, -1);
        const gas: Pt = [lerp(stifle[0], hock[0], 0.42), lerp(stifle[1], hock[1], 0.42)];
        const toe: Pt = [paw[0] + 0.06 * sz, paw[1] - 0.012 * sz];
        const j = [F(-0.1, -0.15), hipJ, stifle, gas, hock, ankle, toe];
        const fw = [0.1, 0.14, 0.075, 0.05, 0.034, 0.036, 0.026].map((w) => w * sz);
        const bw = [0.1, 0.18, 0.1, 0.075, 0.036, 0.034, 0.022].map((w) => w * sz);
        const out = limbOutline(j, fw, bw);
        const low = limbOutline(j.slice(2), fw.slice(2), bw.slice(2)).slice(1);
        return { L, out, low, joints: [hipJ, stifle, hock, ankle, paw] as Pt[], top: hipJ };
      }
      const sh = L.far ? F(0.7, 0.04) : F(0.73, 0.06);
      const paw = L.paw;
      const wrist: Pt = [paw[0] - Math.sin(L.ang) * PASTERN * sz, paw[1] - 0.04 * sz - Math.cos(L.ang) * PASTERN * sz];
      const elbow = ik(sh, wrist, FORE_HUM * sz, FORE_RAD * sz, 1);
      const fore: Pt = [lerp(elbow[0], wrist[0], 0.45), lerp(elbow[1], wrist[1], 0.45)];
      const toe: Pt = [paw[0] + 0.065 * sz, paw[1] - 0.01 * sz];
      const j = [F(0.6, -0.2), sh, elbow, fore, wrist, [paw[0] - 0.005, paw[1] - 0.034 * sz] as Pt, toe];
      const fw = [0.12, 0.09, 0.055, 0.046, 0.036, 0.037, 0.025].map((w) => w * sz);
      const bw = [0.09, 0.075, 0.068, 0.045, 0.034, 0.032, 0.02].map((w) => w * sz);
      const out = limbOutline(j, fw, bw);
      const low = limbOutline(j.slice(2), fw.slice(2), bw.slice(2)).slice(1);
      return { L, out, low, joints: [sh, elbow, wrist, paw] as Pt[], top: sh };
    });

    // tail centreline
    const tailBase = F(-0.16, -0.2);
    const tl = 0.6 * sz;
    const tailPts: Pt[] = [tailBase];
    for (let i = 0; i < this.tail.a.length; i++) {
      const a = this.tail.a[i];
      const p = tailPts[i];
      tailPts.push([p[0] + Math.cos(a) * (tl / this.tail.a.length), p[1] + Math.sin(a) * (tl / this.tail.a.length)]);
    }
    const tn = tailPts.length;
    const tw = tailPts.map((_, i) => {
      const t = i / (tn - 1);
      return (0.035 + 0.07 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.05)), 0.7)) * sz * (t > 0.9 ? 0.5 : 1);
    });
    const tailOut = limbOutline(tailPts, tw, tw);

    // ---- painting ----
    const fillGrad = (a: Pt, b: Pt, stops: [number, RGBA][]) => {
      const g = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
      for (const [o, col] of stops) g.addColorStop(clamp01(o), C(col));
      return g;
    };
    const legFill = (top: Pt, far: boolean) => {
      const topCol = c.saddle && c.saddleTo > 0.55 ? c.saddle : c.base;
      const lowCol = c.points ?? c.belly;
      const g = ctx.createLinearGradient(0, top[1], 0, 0);
      g.addColorStop(0, C(shade(topCol, far ? 0.82 : 1)));
      g.addColorStop(clamp01(1 - c.legTo / Math.max(0.2, -top[1]) - 0.06), C(shade(topCol, far ? 0.82 : 1)));
      g.addColorStop(clamp01(1 - c.legTo / Math.max(0.2, -top[1]) + 0.08), C(shade(lowCol, far ? 0.85 : 1)));
      g.addColorStop(c.paws ? 0.9 : 1, C(shade(lowCol, far ? 0.85 : 1)));
      if (c.paws) {
        g.addColorStop(0.93, C(shade(c.paws, far ? 0.85 : 1)));
        g.addColorStop(1, C(shade(c.paws, far ? 0.85 : 1)));
      }
      return g;
    };
    const lineW = lw;
    const legWash = (lg: (typeof legGeo)[number], path: Path2D) => {
      // a cold wash down the back of the leg, the side away from the light
      ctx.save();
      ctx.clip(path);
      ctx.fillStyle = C(SHADOW, lg.L.far ? 1.3 : 0.75);
      const j = lg.joints;
      ctx.beginPath();
      ctx.moveTo(j[0][0] - 0.12, j[0][1]);
      for (let i = 1; i < j.length; i++) ctx.lineTo(j[i][0] - 0.012, j[i][1]);
      for (let i = j.length - 1; i >= 0; i--) ctx.lineTo(j[i][0] - 0.2, j[i][1]);
      ctx.fill();
      ctx.restore();
    };
    /** The lower leg's edges, an open stroke round it (paper for a dark dog, ink for a light one). */
    const legEdge = (lg: (typeof legGeo)[number], w: number, col: string) => {
      ctx.fillStyle = col;
      brush(ctx, lg.low, (t, _nx, ny) => w * (ny > 0 ? 1.25 : 0.8) * (0.55 + 0.45 * Math.sin(Math.PI * t)), { seed: this.seed + (lg.L.hind ? 3 : 5), tin: 0.12, tout: 0.12, tremor: 0.3, step: 0.025 });
    };
    const drawFarLeg = (lg: (typeof legGeo)[number]) => {
      const path = smoothPath(lg.out);
      if (!c.dark) {
        ctx.fillStyle = ink;
        contour(ctx, spline(lg.out, true, 0.04), lineW * 0.85, this.seed + (lg.L.hind ? 14 : 16), { top: 0.7, bottom: 1.25, breaks: 0.15 });
      }
      ctx.fillStyle = legFill(lg.top, true);
      ctx.fill(path);
      if (!c.dark) legWash(lg, path);
      parts.push(lg.out);
    };

    const farLegs = legGeo.filter((l) => l.L.far);
    const nearLegs = legGeo.filter((l) => !l.L.far);
    farLegs.forEach(drawFarLeg);

    // the far ear behind the head
    const farEar = ear(true);
    ctx.fillStyle = C(shade(c.cap ?? c.head, 0.75));
    ctx.fill(smoothPath(farEar));

    // the tail
    const tailCol = c.saddle ?? c.base;
    {
      const path = smoothPath(tailOut);
      if (!c.dark) {
        ctx.fillStyle = ink;
        contour(ctx, spline(tailOut, true, 0.04), lineW * 0.9, this.seed + 21, { top: 0.6, bottom: 1.2, breaks: 0.35 });
      }
      const g = ctx.createLinearGradient(tailPts[0][0], tailPts[0][1], tailPts[tn - 1][0], tailPts[tn - 1][1]);
      g.addColorStop(0, C(tailCol));
      g.addColorStop(0.72, C(tailCol));
      g.addColorStop(0.86, C(c.tailTip ?? tailCol));
      g.addColorStop(1, C(c.tailTip ?? tailCol));
      ctx.fillStyle = g;
      ctx.fill(path);
      // the brush: flicks off both edges, swept to the tip
      const fb: Pt[] = [];
      const fd: Pt[] = [];
      for (let i = 2; i < tn; i++) {
        const a = tailPts[i - 1];
        const b = tailPts[i];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l = Math.hypot(dx, dy) || 1;
        for (const sgn of [1, -1]) {
          const nx = (-dy / l) * sgn;
          const ny = (dx / l) * sgn;
          fb.push([b[0] + nx * tw[i] * 0.7, b[1] + ny * tw[i] * 0.7]);
          fd.push([(dx / l) * 0.75 + nx * 0.65, (dy / l) * 0.75 + ny * 0.65]);
        }
      }
      ctx.fillStyle = c.dark ? C(tailCol) : C(INK, 0.55);
      flicks(ctx, fb, fd, 0.07 * sz, c.dark ? 0.012 : 0.006, this.seed + 40);
      if (c.tailTip && c.dark) {
        ctx.fillStyle = C(c.tailTip);
        const tip = tailPts[tn - 1];
        const pre = tailPts[tn - 2];
        flicks(ctx, [pre, pre], [norm(tip[0] - pre[0], tip[1] - pre[1] - 0.2), norm(tip[0] - pre[0], tip[1] - pre[1] + 0.2)], 0.1 * sz, 0.014, this.seed + 47);
      }
    }

    // ---- the body: contour under, fills over, so only the union's outer edge shows ----
    const bodyParts = [torso, neck, head];
    if (P.jaw > 0.04) bodyParts.push(jawPts);
    if (!c.dark) {
      ctx.fillStyle = ink;
      contour(ctx, spline(torso, true, 0.035), lineW * 1.05, this.seed + 1, { top: 0.55, bottom: 1.5, breaks: 0.45 });
      contour(ctx, spline(neck, true, 0.035), lineW, this.seed + 2, { top: 0.5, bottom: 1.3, breaks: 0.5 });
      contour(ctx, spline(head, true, 0.025), lineW * 0.9, this.seed + 3, { top: 0.75, bottom: 1.2, breaks: 0.2 });
      if (P.jaw > 0.04) contour(ctx, spline(jawPts, true, 0.02), lineW * 0.8, this.seed + 4, { top: 0.9, bottom: 1.1, breaks: 0 });
      for (const lg of nearLegs) contour(ctx, spline(lg.out, true, 0.04), lineW, this.seed + (lg.L.hind ? 3 : 5), { top: 0.6, bottom: 1.3, breaks: 0.3 });
    } else {
      // dry-brush fur on the silhouette of a dark dog: the ruff, the pants, the belly
      ctx.fillStyle = C(c.base);
      flicks(ctx, [F(0.86, -0.02), F(0.83, 0.1), F(0.76, 0.2), F(0.55, 0.24), F(0.3, 0.14), F(-0.2, 0.0), F(-0.13, 0.06)], [
        [0.8, 0.2],
        [0.7, 0.5],
        [0.3, 0.9],
        [-0.1, 1],
        [-0.3, 0.9],
        [-0.8, 0.5],
        [-0.6, 0.8],
      ], 0.06 * sz, 0.014, this.seed + 60);
    }
    // the open mouth behind the jaw
    if (P.jaw > 0.04) {
      ctx.fillStyle = C(MOUTH);
      ctx.fill(smoothPath([Hd(0.13, 0.045), Hd(0.33, 0.03), J(0.31, 0.04), J(0.13, 0.06)]));
      // bared: the gums along the upper jaw and the canines, upper and lower, white in the open mouth (drawn behind the
      // head and the jaw, so only what shows below the lip and above the jaw's edge is seen)
      if (P.bare > 0.15 && P.jaw > 0.1) {
        ctx.fillStyle = C([176, 70, 84, 0.9]);
        ctx.fill(smoothPath([Hd(0.17, 0.04), Hd(0.32, 0.028), Hd(0.315, 0.046), Hd(0.17, 0.056)]));
        ctx.fillStyle = C([250, 247, 238, 1]);
        ctx.fill(smoothPath([Hd(0.276, 0.03), Hd(0.302, 0.028), Hd(0.293, 0.068)]));
        ctx.fill(smoothPath([Hd(0.21, 0.04), Hd(0.228, 0.039), Hd(0.222, 0.06)]));
        ctx.fill(smoothPath([J(0.262, 0.038), J(0.286, 0.036), J(0.277, 0.006)]));
      }
      if (P.tongue > 0.05) {
        ctx.fillStyle = C(PINK);
        const tg = P.tongue;
        const tip = J(0.27 + 0.03 * tg, 0.06 + 0.13 * tg);
        ctx.fill(smoothPath([J(0.15, 0.05), J(0.29, 0.045), [tip[0] + 0.02, tip[1]], [tip[0] - 0.02, tip[1] + 0.005], J(0.2, 0.08)]));
      }
    }
    // fills
    const torsoPath = smoothPath(torso);
    const neckPath = smoothPath(neck);
    const headPath = smoothPath(head);
    const top = F(0.35, -0.3);
    const bot = F(0.35, 0.22);
    const sad = c.saddle ?? c.base;
    ctx.fillStyle = fillGrad(top, bot, [
      [0, sad],
      [c.saddleTo - 0.1, sad],
      [c.saddleTo + 0.12, c.base],
      [0.72, c.base],
      [0.95, c.belly],
    ]);
    ctx.fill(torsoPath);
    ctx.fillStyle = fillGrad(F(0.5, -0.3), F(0.88, 0.04), [
      [0, sad],
      [0.42, sad],
      [0.62, c.throat],
      [1, c.throat],
    ]);
    ctx.fill(neckPath);
    if (P.jaw > 0.04) {
      ctx.fillStyle = C(c.muzzle);
      ctx.fill(smoothPath(jawPts));
    }
    ctx.fillStyle = C(c.head);
    ctx.fill(headPath);
    // the mask: a dark cap and a line down the bridge, the spectacles and the cheeks left pale
    if (c.cap) {
      ctx.save();
      ctx.clip(headPath);
      ctx.fillStyle = C(c.cap);
      const cap = [
        [-0.08, 0.06],
        [-0.06, -0.06],
        [0.02, -0.1],
        [0.1, -0.12],
        [0.18, -0.1],
        [0.22, -0.07],
        [0.3, -0.05],
        [0.36, -0.04],
        [0.31, -0.026],
        [0.235, -0.04],
        [0.2, -0.066],
        [0.155, -0.072],
        [0.12, -0.05],
        [0.1, -0.02],
        [0.07, 0.02],
        [0.03, 0.06],
      ].map(([x, y]) => Hd(x, y));
      ctx.fill(smoothPath(cap));
      ctx.restore();
    }
    if (c.points) {
      // tan brows and cheeks
      ctx.save();
      ctx.clip(headPath);
      ctx.fillStyle = C(c.points, 0.85);
      ctx.beginPath();
      const b = Hd(0.175, -0.072);
      ctx.ellipse(b[0], b[1], 0.016 * hs, 0.01 * hs, ha, 0, TAU);
      ctx.fill();
      ctx.fill(smoothPath([Hd(0.12, 0.03), Hd(0.24, 0.02), Hd(0.3, 0.035), Hd(0.2, 0.05), Hd(0.12, 0.06)]));
      ctx.restore();
    }
    if (!c.dark) {
      // washes: the cold shadow under the body and the jaw, the side away from the sky
      ctx.save();
      ctx.clip(torsoPath);
      const g = ctx.createLinearGradient(top[0], top[1], bot[0], bot[1]);
      g.addColorStop(0, C(SHADOW, 0));
      g.addColorStop(0.55, C(SHADOW, 0));
      g.addColorStop(1, C(SHADOW, 1.1));
      ctx.fillStyle = g;
      ctx.fill(torsoPath);
      ctx.restore();
      ctx.save();
      ctx.clip(neckPath);
      const g2 = ctx.createLinearGradient(F(0.55, -0.3)[0], F(0.55, -0.3)[1], F(0.9, 0.05)[0], F(0.9, 0.05)[1]);
      g2.addColorStop(0, C(SHADOW, 0));
      g2.addColorStop(0.6, C(SHADOW, 0));
      g2.addColorStop(1, C(SHADOW, 0.8));
      ctx.fillStyle = g2;
      ctx.fill(neckPath);
      ctx.restore();
      // interior lines: the thigh's edge and the shoulder, light and broken
      ctx.fillStyle = C(INK, 0.55);
      brush(ctx, [F(-0.13, -0.18), F(0.06, -0.12), F(0.13, 0.0), F(0.1, 0.08)], lineW * 0.6, { seed: this.seed + 30, tin: 0.4, tout: 0.4 });
      brush(ctx, [F(0.62, -0.25), F(0.7, -0.1), F(0.73, 0.04)], lineW * 0.5, { seed: this.seed + 31, tin: 0.5, tout: 0.4 });
      // the cheek ruff
      brush(ctx, [Hd(0.0, -0.02), Hd(0.04, 0.03), Hd(0.03, 0.075)], lineW * 0.5, { seed: this.seed + 32, tin: 0.4, tout: 0.5 });
    } else {
      // a little sky light along the back of a dark dog
      ctx.save();
      ctx.clip(torsoPath);
      const g = ctx.createLinearGradient(top[0], top[1], bot[0], bot[1]);
      g.addColorStop(0, `rgba(150,170,200,${(0.22 * (1 - fade * 0.5)).toFixed(3)})`);
      g.addColorStop(0.22, 'rgba(150,170,200,0)');
      ctx.fillStyle = g;
      ctx.fill(torsoPath);
      ctx.restore();
    }
    parts.push(torso, neck, head);

    // the harness: the X-back's neck and breast strap, the girth behind the elbow, the side strap and the
    // loop at the tail
    {
      ctx.fillStyle = C(c.harness);
      const hw = 0.013 * sz;
      brush(ctx, [lerp2(neck[1], neck[5], 0.25), lerp2(neck[1], neck[5], 0.55), F(0.86, 0.04)], hw, { seed: this.seed + 70, tin: 0.05, tout: 0.05, tremor: 0.15 });
      brush(ctx, [F(0.86, 0.04), F(0.78, 0.18), F(0.66, 0.24)], hw, { seed: this.seed + 71, tin: 0.05, tout: 0.05, tremor: 0.15 });
      brush(ctx, [F(0.84, -0.02), F(0.5, 0.02), F(0.18, -0.1), F(-0.1, -0.2), F(-0.17, -0.21)], hw * 0.95, { seed: this.seed + 73, tin: 0.05, tout: 0.05, tremor: 0.15 });
    }

    for (const lg of nearLegs) {
      const path = smoothPath(lg.out);
      if (c.dark) legEdge(lg, lineW * 0.9, C(paper));
      ctx.fillStyle = legFill(lg.top, false);
      ctx.fill(path);
      if (!c.dark) {
        legWash(lg, path);
        legEdge(lg, lineW * 0.55, ink);
      }
      parts.push(lg.out);
    }

    // the near ear, the eye, the nose
    const nearEar = ear(false);
    const earPath = smoothPath(nearEar);
    if (c.dark) {
      ctx.strokeStyle = C(paper, 0.9);
      ctx.lineWidth = lineW * 0.9;
      ctx.stroke(earPath);
    } else {
      ctx.fillStyle = ink;
      contour(ctx, spline(nearEar, true, 0.02), lineW * 0.85, this.seed + 8, { top: 0.9, bottom: 1.1, breaks: 0 });
    }
    ctx.fillStyle = C(c.cap ?? c.head);
    ctx.fill(earPath);
    // the ear's inner fur, paler
    ctx.fillStyle = c.dark ? C([96, 92, 96, 1]) : C([214, 204, 200, 1]);
    const ie = [lerp2(nearEar[0], nearEar[4], 0.25), lerp2(nearEar[1], nearEar[2], 0.4), lerp2(nearEar[2], nearEar[4], 0.15), lerp2(nearEar[0], nearEar[4], 0.8)];
    ctx.fill(smoothPath(ie));

    // the eye: an almond, dark-rimmed, its iris the dog's own colour
    if (Math.abs(turn) > 0.3) {
      const e = Hd(0.178, -0.05);
      ctx.save();
      ctx.translate(e[0], e[1]);
      ctx.rotate(turn >= 0 ? ha - 0.15 : Math.PI - ha + 0.15);
      ctx.scale(hm, 1);
      ctx.fillStyle = c.dark || c.cap ? C([14, 16, 20, 1]) : C([40, 44, 52, 1]);
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.027 * hs, 0.015 * hs, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = C(c.eyeNear);
      ctx.beginPath();
      ctx.ellipse(0.003 * hs, 0, 0.016 * hs, 0.011 * hs, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = C([10, 10, 12, 1]);
      ctx.beginPath();
      ctx.arc(0.004 * hs, 0, 0.006 * hs, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    // the nose
    {
      const n = Hd(0.352, -0.008);
      ctx.fillStyle = C([16, 18, 22, 1]);
      ctx.beginPath();
      ctx.ellipse(n[0], n[1], 0.026 * hs * hm, 0.021 * hs, turn >= 0 ? ha : -ha, 0, TAU);
      ctx.fill();
    }
    // the mouth line when it is closed
    if (P.jaw <= 0.04) {
      ctx.fillStyle = C(INK, c.dark ? 0 : 0.7);
      if (!c.dark) brush(ctx, [Hd(0.33, 0.03), Hd(0.24, 0.042), Hd(0.15, 0.05)], lineW * 0.55, { seed: this.seed + 9, tin: 0.2, tout: 0.6 });
    }
    // a lick: the tongue curls up over the nose, twice
    if (P.lickK > 0) {
      const k = Math.max(0, Math.sin(clamp01((P.lickT - 0.12) / 0.7) * Math.PI * 2));
      if (k > 0.05) {
        ctx.fillStyle = C(PINK);
        ctx.fill(smoothPath([Hd(0.3, 0.04), Hd(0.36, 0.045), Hd(0.4 + 0.03 * k, 0.0 - 0.03 * k), Hd(0.37, -0.045 * k - 0.01), Hd(0.33, -0.02), Hd(0.3, 0.02)]));
      }
    }

    // bounds, and a path for the pointer
    const hit = new Path2D();
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const pts of [...parts, tailOut, nearEar]) {
      hit.addPath(smoothPath(pts));
      for (const [x, y] of pts) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
    }
    this.hit = hit;
    this.box = { x0, y0, x1, y1 };
  }
}

/** How far through its swing forward a paw is: at a lope the foreleg stays folded back, then reaches. */
function swingX(s: number, hind: boolean, lopeK: number) {
  const a = smooth(s);
  const b = hind ? smooth(Math.pow(s, 0.8)) : smooth((s - 0.3) / 0.7);
  return a + (b - a) * lopeK;
}

function shade(c: RGBA, k: number): RGBA {
  return [c[0] * k, c[1] * k, c[2] * k, c[3]];
}
function lerp2(a: Pt, b: Pt, k: number): Pt {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}
function norm(x: number, y: number): Pt {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}
function angDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}
