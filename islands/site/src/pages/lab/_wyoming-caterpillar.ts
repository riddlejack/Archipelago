// The Wyoming room's toy: the caterpillar Jack photographed on 9 August 2025 (IMG_3289), drawn from that photograph,
// walking a twig under the river photographs. The skeleton and its gait are _wyoming-caterpillar-rig.ts, the drawing
// _wyoming-caterpillar-draw.ts; this file is the strip, his clock and what he does.
//
//   const cat = createCaterpillar(host);   // host: an empty element with the photo column's left and right edges
//   cat.state();    // where he is and what he is doing (for checks; also window.__catState())
//   cat.destroy();  // listeners, observers, the canvas and the title removed
//
// The host is given the class `wy-cat` (position: relative and a height, clamp(220px, 13vw, 280px), 264 px under
// 960 px; a page may override the height). The host's text colour is the title's ink. The canvas is transparent: the
// ground shows through. The module adds its own title (the heading and two lines, with data-announce) at the strip's
// upper left unless { title: false }.
//
// Staging. He walks one way only, the way he faces (to the left, as in the photograph), on his own clock: a wave
// from the claspers to the head, a pause, the next wave. Scrolling does nothing to him. He leaves by the far (left)
// edge and, after a pause, comes in again at the near one. He never turns round.
// - Off screen and while the page is hidden the clock is stopped and nothing is drawn. Going off screen, the frame he
//   will next be seen in is drawn first: wholly on the strip and part-way through a wave (the head start), so he is
//   there and mid-stride on the first frame however the visitor arrives.
// - The pointer near him: the wave under way runs out quickly, he lifts his front end and holds, turned toward the
//   pointer; held, nothing is redrawn. The pointer away, or still for five seconds (sooner when a leaf is waiting
//   for him): he lowers and walks on.
// - A click or tap on him: one of three acts in rotation (a rear and sway with the front legs paddling and the four
//   big knobs wagging in time; a ripple from head to tail, the knobs along his back tipping forward as it passes
//   under them; a scoot of two quick waves). An act always runs to its end; clicks during one are ignored.
// - A click or tap on the twig ahead of him: a leaf comes up there, its near edge along the path his mouth will take;
//   when he gets to it he reaches up to its tip and eats it down to the stalk, bite by bite, then walks on. Up to four
//   leaves may wait for him. A click anywhere else does nothing.
// - Reduced motion, widths under 960 px, or { still: true }: one still pose on the twig; a click on him changes the
//   pose (at rest, reared, mid-stride), a click on the twig ahead puts a half-eaten leaf in front of him. No animation.
// - Keyboard: the canvas takes focus; Enter or Space is a click on him.
//
// Debug (query parameters): ?cat=walk:0.35 (held that far through a wave), ?cat=rear, ?cat=act:1..3:0.5 (that act,
// half done), ?cat=eat:0.5 (a leaf half eaten), ?cat=still, &catx=0.3 (his head that share of the way along the twig
// from the end he enters at), &catclock=manual (window.__cat.step(ms) advances his clock; nothing else does).
import { type LeafSpec, type Pen, type Scene, drawCaterpillar, drawLeaf, drawScene, leafBox, twigThick } from './_wyoming-caterpillar-draw';
import { type Pose, type PoseIn, type Pt, BODY_LEN, PAUSE, STRIDE, WAVE, clamp, clamp01, computePose, lerp, reachPath, smooth } from './_wyoming-caterpillar-rig';
import { ghost, glide, rest } from '../../components/room/ghost';

export interface CaterpillarOptions {
  /** add the title (data-announce) at the strip's upper left; default true. 'line': only its last line, the click
   *  line in Jack's words (WORDS.fine), with no heading and no "Drawn in JavaScript" line (the room, November 6: bead
   *  site-t3z; the room's code is said once, in its colophon and standing line) */
  title?: boolean | 'line';
  /** hold the still pose whatever the device says */
  still?: boolean;
  /** the query string the debug parameters are read from; default location.search */
  search?: string;
  /** the ghost pointer shows the toy once (components/room/ghost.ts): the room asks for it, the lab page does not */
  ghost?: boolean;
}
export interface CaterpillarState {
  mode: 'walk' | 'held' | 'act' | 'eat' | 'off' | 'still';
  /** his head's foremost point and his rear tip, CSS px from the strip's left edge */
  headX: number;
  rearX: number;
  /** the same along the twig, in body units from the end he enters at */
  base: number;
  /** seconds into the wave, or -1 */
  wave: number;
  /** the front end: lifted (0 down, 1 reared), leaning (-1 forward .. 1 back), the head's tilt (radians), reaching */
  lift: number;
  lean: number;
  nod: number;
  reach: number;
  /** the act under way (1 to 3), or 0 */
  act: number;
  /** leaves on the twig: place (CSS px from the left), share left, and state */
  leaves: { x: number; left: number; state: string }[];
  visible: boolean;
  running: boolean;
  /** frames drawn, and simulated seconds, since mounting */
  draws: number;
  clock: number;
  /** what drawing a frame costs, ms: a running mean and the worst */
  drawMs: number;
  drawMax: number;
  /** the strip and the drawing's scale (CSS px per body unit) */
  width: number;
  height: number;
  scale: number;
  megapixels: number;
  /** the twig's top edge at the strip's left and right edges, CSS px from the strip's top */
  twig: [number, number];
  /** his box in the strip, CSS px (x, y, width, height), or null while he is off the strip */
  box: [number, number, number, number] | null;
}
export interface CaterpillarHandle {
  destroy(): void;
  state(): CaterpillarState;
  /** hold the still pose, or let him go (a page taking it from its quality governor); as `still` in the options */
  setStill(on: boolean): void;
}

// The words in the scene. Jack's words (2026-10-19, the wording page)
const WORDS = {
  name: 'The caterpillar',
  made: 'Drawn in JavaScript from the photograph above.',
  fine: 'Click the twig ahead of him and a leaf grows for him. Click him and he dances.',
  coarse: 'Tap the twig ahead of him and a leaf grows for him. Tap him and he dances.',
  stillFine: 'Click the twig ahead of him and a leaf grows for him. Click him and he rears.',
  stillCoarse: 'Tap the twig ahead of him and a leaf grows for him. Tap him and he rears.',
  label: 'The caterpillar on his twig, drawn from the photograph. Press Enter and he dances.',
};

const SERIF = "var(--serif, ui-serif, 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif)";
const CSS = `
.wy-cat { position: relative; height: clamp(220px, 13vw, 280px); }
.wy-cat__canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: pan-y; outline-offset: -2px; -webkit-tap-highlight-color: transparent; }
.wy-cat__title { position: absolute; left: 0; top: 0; z-index: 1; margin: 0; pointer-events: none; user-select: none; -webkit-user-select: none; }
.wy-cat__name { margin: 0 0 8px; font: 400 38px/1 ${SERIF}; letter-spacing: -0.01em; }
.wy-cat__say { margin: 0; font: 400 16px/1.42 ${SERIF}; white-space: nowrap; }
@media (max-width: 1100px) { .wy-cat__name { font-size: 32px; } .wy-cat__say { font-size: 15px; } }
@media (max-width: 959px) { .wy-cat { height: 264px; } .wy-cat__name { font-size: 30px; margin-bottom: 6px; } .wy-cat__say { white-space: normal; max-width: 34em; } }
`;

/** The twig climbs this much to the right, per unit of width. */
const SLOPE = 0.026;
/** His length as a share of the strip's width, and its limits in CSS px. */
const LEN_SHARE = 0.145;
const LEN_MIN = 118;
const LEN_MAX = 240;
/** Where his head is when the strip is first seen: this share of the way along the twig from the end he enters at. */
const HEAD_START = 0.52;
/** The pointer holds him inside NEAR units of his body and lets go beyond FAR. */
const NEAR = 26;
const FAR = 34;
/** A pointer that has not moved holds him this long (less when a leaf is waiting), then he walks on. */
const HOLD_MAX = 5;
const HOLD_LEAF = 1.6;
const OFF_PAUSE = 2.4;
/** A leaf's foot is this far short of where the foremost point of his head will stop, and its blade begins at this
 * much reach; its half-width. */
const LEAF_FOOT = 4.4;
const LEAF_R0 = 0.16;
const LEAF_HALF = 4.3;
const LEAF_AHEAD = 2;
const LEAF_EDGE = 19;
const LEAF_APART = 13;
const LEAVES_MAX = 4;
const BITES = 13;
const BITE_T = 0.36;
const GROW_T = 1.15;
const ACT_DUR = [0, 2.9, 1.7, 2.2];

interface Leaf {
  /** its foot on the twig, units along */
  x: number;
  /** where his rear tip is when he stands at it */
  stop: number;
  grow: number;
  /** the share of its rib left */
  left: number;
  bites: { c: Pt; r: number }[];
  state: 'growing' | 'grown' | 'eating' | 'stalk';
  spec: LeafSpec;
  /** points along the rib and their share of its length, for finding where the mouth is on it */
  ribPts: Pt[];
  ribT: number[];
}
interface Spring {
  x: number;
  v: number;
}
/** A critically damped follow: starts gently, never rings, and comes to rest exactly (so a held pose is one frame). */
function follow(s: Spring, target: number, w: number, dt: number) {
  const d = s.x - target;
  const e = Math.exp(-w * dt);
  const c = s.v + w * d;
  s.x = target + (d + c * dt) * e;
  s.v = (s.v - w * c * dt) * e;
  if (Math.abs(s.x - target) < 3e-4 && Math.abs(s.v) < 3e-3) {
    s.x = target;
    s.v = 0;
  }
}

export function createCaterpillar(host: HTMLElement, opts: CaterpillarOptions = {}): CaterpillarHandle {
  const qs = new URLSearchParams(opts.search ?? location.search);
  const pinQ = qs.get('cat');
  const manual = qs.get('catclock') === 'manual';
  const catx = qs.has('catx') ? clamp01(Number(qs.get('catx'))) : null;
  const pin = pinQ ? pinQ.split(':') : null;

  if (!document.getElementById('wy-cat-style')) {
    const st = document.createElement('style');
    st.id = 'wy-cat-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  host.classList.add('wy-cat');
  const cv = document.createElement('canvas');
  cv.className = 'wy-cat__canvas';
  cv.tabIndex = 0;
  cv.setAttribute('role', 'button');
  cv.setAttribute('aria-label', WORDS.label);
  host.appendChild(cv);
  const ctx = cv.getContext('2d')!;
  const back = document.createElement('canvas'); // the twig and its leaves, drawn once a size
  const bctx = back.getContext('2d')!;
  let titleEl: HTMLElement | null = null;
  let sayEl: HTMLElement | null = null;
  if (opts.title !== false) {
    titleEl = document.createElement('div');
    titleEl.className = 'wy-cat__title';
    titleEl.setAttribute('data-announce', '');
    const p = document.createElement('p');
    p.className = 'wy-cat__say';
    sayEl = document.createElement('span');
    if (opts.title === 'line') {
      titleEl.dataset.line = '';
      p.append(sayEl);
      titleEl.append(p);
    } else {
      const h = document.createElement('h2');
      h.className = 'wy-cat__name';
      h.textContent = WORDS.name;
      p.append(WORDS.made, document.createElement('br'), sayEl);
      titleEl.append(h, p);
    }
    host.appendChild(titleEl);
  }

  // ---- the strip's geometry ----
  let W = 0;
  let H = 0;
  let dpr = 1;
  let k = 2; // CSS px per unit
  let len = 100; // the twig across the strip, units
  let O: Pt = [0, 0]; // the twig's top edge at the end he enters at (the right), CSS px
  let F: Pt = [-1, 0]; // the way he walks
  let Nn: Pt = [0, -1]; // up from the twig
  let scene: Scene = { len: 100, above: [40, 40], below: [10, 10] };
  const pen: Pen = { px: 0.5 };
  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  const mqCoarse = matchMedia('(hover: none) and (pointer: coarse)');
  let still = false;
  const isStill = () => !!opts.still || pin?.[0] === 'still' || mqReduce.matches || window.innerWidth < 960;

  const toLocal = (cx: number, cy: number): Pt => {
    const vx = (cx - O[0]) / k;
    const vy = (cy - O[1]) / k;
    return [vx * F[0] + vy * F[1], vx * Nn[0] + vy * Nn[1]];
  };
  const toCss = (x: number, y: number): Pt => [O[0] + (F[0] * x + Nn[0] * y) * k, O[1] + (F[1] * x + Nn[1] * y) * k];
  const setFrame = (g: CanvasRenderingContext2D) => g.setTransform(F[0] * k * dpr, F[1] * k * dpr, Nn[0] * k * dpr, Nn[1] * k * dpr, O[0] * dpr, O[1] * dpr);

  // ---- his state ----
  const PATH = reachPath(30); // the mouth's way up, from the foremost point of the head at rest
  let clock = 0;
  let base = 0; // the rear tip along the twig, at the start of the wave under way
  let wave: { t: number; stride: number; rate: number; vigor?: number } | null = null;
  let paddle: number | null = null;
  let paddleAmp = 1;
  let pauseT = 0;
  let phase: 'on' | 'off' = 'on';
  let offT = 0;
  const lift: Spring = { x: 0, v: 0 };
  const lean: Spring = { x: 0, v: 0 };
  const nod: Spring = { x: 0, v: 0 };
  const reach: Spring = { x: 0, v: 0 };
  let ripple: number | null = null;
  const hover = { on: false, held: false, bored: false, x: 0, y: 0, restT: 0, bx: 0, by: 0 };
  let act: { n: number; t: number; waves: number } | null = null;
  let actNext = 1;
  let eat: { leaf: Leaf; stage: 'reach' | 'bite' | 'down'; i: number; t: number; taken: boolean } | null = null;
  let leaves: Leaf[] = [];
  let stillPose = 0;
  let draws = 0;
  let drawMs = 0; // a running mean of what a frame's drawing costs, ms
  let drawMax = 0;
  let visible = false;
  let raf = 0;
  let lastNow = 0;
  let lastKey = '';
  let prevRect: [number, number, number, number] | null = null;
  const dirty: Leaf[] = [];
  let fullNext = true; // the whole strip is redrawn next frame
  let frozen = false; // a pinned debug state: the clock does not run by itself

  const headFront = () => base + BODY_LEN;
  /** The leaf he is making for: the nearest one ahead that is not yet a stalk. */
  const nextLeaf = () => {
    let best: Leaf | null = null;
    for (const l of leaves) if (l.state !== 'stalk' && l.stop >= base - 0.05 && (!best || l.stop < best.stop)) best = l;
    return best;
  };
  /** The stride for a wave starting now: the walk's, or what is left to the next leaf, shared evenly at the end. */
  const planStride = () => {
    const l = nextLeaf();
    if (!l) return STRIDE;
    const left = l.stop - base;
    if (left <= 0.05) return 0;
    if (left <= STRIDE * 1.25) return left;
    if (left < STRIDE * 2) return left / 2;
    return STRIDE;
  };
  const poseIn = (): PoseIn => ({ wave: wave ? wave.t : -1, stride: wave ? wave.stride : STRIDE, lift: lift.x, lean: lean.x, nod: nod.x, reach: reach.x, ripple, vigor: wave?.vigor ?? 1, paddle, paddleAmp });

  const makeLeaf = (x: number, grown: boolean): Leaf => {
    const stopHead = x + LEAF_FOOT;
    // The blade's near edge is the path his mouth takes as he reaches; the rib stands off it by the blade's
    // half-width, so his head is beside the leaf, never over it, and a bite is taken from its edge.
    const rib: Pt[] = [[x, -0.4]];
    const n = PATH.length;
    for (let j = 2; j < n; j += 2) {
      const r = j / (n - 1);
      const u = clamp01((r - LEAF_R0) / (1 - LEAF_R0));
      const hw = LEAF_HALF * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.74)), 0.82);
      const a = PATH[Math.max(0, j - 1)];
      const b = PATH[Math.min(n - 1, j + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const off = hw + 0.45;
      rib.push([stopHead + PATH[j][0] + ((b[1] - a[1]) / l) * off, PATH[j][1] - ((b[0] - a[0]) / l) * off]);
    }
    const tip = PATH[n - 1];
    const tb = PATH[n - 3];
    const tl = Math.hypot(tip[0] - tb[0], tip[1] - tb[1]) || 1;
    rib.push([stopHead + tip[0] + ((tip[0] - tb[0]) / tl) * 1.5 + 0.3, tip[1] + ((tip[1] - tb[1]) / tl) * 1.5]);
    // the rib sampled, for finding the mouth's place on it
    const dense: Pt[] = [];
    for (let i = 0; i < rib.length - 1; i++) for (let j = 0; j < 6; j++) dense.push([lerp(rib[i][0], rib[i + 1][0], j / 6), lerp(rib[i][1], rib[i + 1][1], j / 6)]);
    dense.push(rib[rib.length - 1]);
    const acc = [0];
    for (let i = 1; i < dense.length; i++) acc.push(acc[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
    const total = acc[acc.length - 1];
    const ribT = acc.map((v) => v / total);
    // the stalk: the share of the rib below where the blade begins
    const j0 = Math.round(LEAF_R0 * (n - 1));
    const p0: Pt = [stopHead + PATH[j0][0], PATH[j0][1]];
    let stalk = 0.12;
    {
      let bd = Infinity;
      for (let i = 0; i < dense.length; i++) {
        const d = (dense[i][0] - p0[0]) ** 2 + (dense[i][1] - p0[1]) ** 2;
        if (d < bd) {
          bd = d;
          stalk = ribT[i];
        }
      }
    }
    const spec: LeafSpec = { rib, stalk, half: LEAF_HALF, grow: grown ? 1 : 0, lit: -1, seed: Math.round(x * 7), bites: [], left: 1 };
    return { x, stop: stopHead - BODY_LEN, grow: grown ? 1 : 0, left: 1, bites: [], state: grown ? 'grown' : 'growing', spec, ribPts: dense, ribT };
  };
  const shareAt = (l: Leaf, p: Pt) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < l.ribPts.length; i++) {
      const d = (l.ribPts[i][0] - p[0]) ** 2 + (l.ribPts[i][1] - p[1]) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return l.ribT[best];
  };
  const touch = (l: Leaf) => {
    l.spec.grow = l.grow;
    l.spec.left = l.left;
    l.spec.bites = l.bites;
    if (!dirty.includes(l)) dirty.push(l);
  };

  /** The head start: on the strip, his head HEAD_START of the way along (or where ?catx says), part-way through a wave. */
  const place = () => {
    phase = 'on';
    offT = 0;
    base = (catx ?? HEAD_START) * len - BODY_LEN;
    pauseT = 0;
    wave = { t: 0.34 * WAVE, stride: STRIDE, rate: 1 };
    // a leaf he would now be past goes (unseen); one close ahead, and he is standing, about to step to it
    const n = leaves.length;
    leaves = leaves.filter((l) => l.state === 'stalk' || l.stop >= base);
    if (leaves.length !== n) fullNext = true;
    const l = nextLeaf();
    if (l && l.stop - base < STRIDE) wave = null;
  };
  const settle = () => {
    for (const s of [lift, lean, nod, reach]) {
      s.x = 0;
      s.v = 0;
    }
    ripple = null;
    paddle = null;
    act = null;
    hover.on = hover.held = hover.bored = false;
  };

  // ---- one step of his clock ----
  const startAct = () => {
    if (act) return;
    let n = actNext;
    // no room to scoot (a leaf at his nose): the next act instead
    if (n === 3) {
      const l = nextLeaf();
      if ((l && l.stop - base < 6) || eat) n = 1;
    }
    act = { n, t: 0, waves: 0 };
    actNext = (n % 3) + 1;
    hover.restT = 0;
    if (n === 3 && wave) {
      wave.rate = 2.35;
      wave.vigor = 1.3;
    }
  };
  /** Held by the pointer: how far he leans (forward and low for a pointer in front, arched back for one above or
   * behind) and how his head is turned to it. A function of where the pointer is and nothing else, and continuous
   * in it: a pointer moved a little moves him a little, wherever it is (on his own back included). */
  const heldPose = () => {
    const at = base + (wave ? wave.stride : 0);
    const pivot: Pt = [at + 61, 17];
    const a = (Math.atan2(hover.y - pivot[1], hover.x - pivot[0]) * 180) / Math.PI; // 0 ahead, 90 above, ±180 behind
    const dir = a >= 0 ? clamp((a - 52) / 52, -1, 1) : a >= -90 ? -1 : lerp(1, -1, (a + 180) / 90);
    // a pointer right on him says little about which way to lean: there he stands easy
    const l = lerp(0.15, dir, smooth(Math.hypot(hover.x - pivot[0], hover.y - pivot[1]) / 16));
    const T = computePose({ wave: -1, stride: STRIDE, lift: 1, lean: l, nod: 0, reach: 0, ripple: null });
    const hx = hover.x - (at + T.head.c[0]);
    const hy = hover.y - T.head.c[1];
    // up for a pointer above the way he faces, down for one below, level for one dead ahead, dead behind, or on his head
    return { lean: l, nod: 0.5 * Math.sin(Math.atan2(hy, hx) - T.head.ang) * smooth(Math.hypot(hx, hy) / 9) };
  };
  const step = (dt: number) => {
    clock += dt;
    // leaves come up
    for (const l of leaves) {
      if (l.state === 'growing') {
        l.grow = Math.min(1, l.grow + dt / GROW_T);
        if (l.grow >= 1) l.state = 'grown';
        touch(l);
      } else if (l.state !== 'stalk' && l !== eat?.leaf && l.stop < base - 0.5) {
        // a leaf he has got past without eating (a resize can do it) is done with: nothing waits for him behind
        l.state = 'stalk';
        l.left = l.spec.stalk;
        touch(l);
      }
    }
    if (phase === 'off') {
      offT -= dt;
      if (offT <= 0) {
        phase = 'on';
        base = -BODY_LEN - 3;
        wave = null;
        pauseT = 0;
      }
      return;
    }
    // the pointer's hold
    if (hover.on && !hover.bored) {
      hover.restT += dt;
      if (hover.restT > (nextLeaf() ? HOLD_LEAF : HOLD_MAX)) {
        hover.bored = true;
        hover.bx = hover.x;
        hover.by = hover.y;
      }
    }
    hover.held = hover.on && !hover.bored;

    let liftT = 0;
    let leanT = 0;
    let nodT = 0;
    let reachT = 0;
    let wLift = 9;
    let wReach = 10;
    let mayWalk = true;
    let rate = 1;

    if (act) {
      act.t += dt;
      mayWalk = false;
      if (act.n === 1) {
        // the rear and sway: up tall, a slow rock forward and back, twice, the front legs paddling, and down
        const end = ACT_DUR[1];
        const env = smooth(act.t / 0.5) * smooth((end - act.t) / 0.5);
        liftT = act.t < end - 0.45 ? 1.1 : hover.held ? 1 : 0;
        const ph = (act.t - 0.45) / 1.0;
        // forward and low, then up and back: a bow and a rear, not a wobble
        leanT = env * (-0.35 + 1.25 * Math.sin(Math.PI * 2 * ph));
        nodT = env * 0.34 * Math.sin(Math.PI * 2 * ph + 1.2);
        paddle = act.t * 11;
        paddleAmp = env; // in and out gently: nothing snaps when the act ends with the pointer still on him
        if (act.t >= end) {
          act = null;
          paddle = null;
          hover.restT = 0;
        }
      } else if (act.n === 2) {
        // the ripple: a swell from the head to the tail, where he stands and as he stands
        const h = hover.held ? heldPose() : null;
        liftT = h ? 1 : 0;
        leanT = h ? h.lean : 0;
        const p = clamp01((act.t - 0.1) / (ACT_DUR[2] - 0.35));
        ripple = lerp(1.32, -0.32, p);
        nodT = (h ? h.nod : 0) + 0.3 * Math.sin(Math.PI * clamp01(act.t / 0.45));
        if (act.t >= ACT_DUR[2]) {
          act = null;
          ripple = null;
          hover.restT = 0;
        }
      } else {
        // the scoot: down, and two quick waves
        liftT = 0;
        rate = 2.35;
        if (lift.x < 0.06 && !wave && act.waves < 2 && pauseT <= 0) {
          const s = planStride();
          if (s > 0.5) {
            wave = { t: 0, stride: s, rate, vigor: 1.3 };
            act.waves++;
          } else act.waves = 2;
        }
        if (act.waves >= 2 && !wave) {
          act = null;
          hover.restT = 0;
        }
      }
    } else if (hover.held) {
      // held by the pointer: the front end up, turned toward it
      mayWalk = false;
      liftT = 1;
      const h = heldPose();
      leanT = h.lean;
      nodT = h.nod;
    } else if (eat) {
      mayWalk = false;
      const l = eat.leaf;
      if (eat.stage === 'reach') {
        reachT = 1;
        if (reach.x > 0.985) {
          eat.stage = 'bite';
          eat.i = 0;
          eat.t = 0;
          eat.taken = false;
          l.state = 'eating';
        }
      } else if (eat.stage === 'bite') {
        wReach = 17;
        const q = 1 - ((eat.i + 1) / BITES) * 0.9;
        reachT = q;
        // not timed until he is back at the leaf (the pointer may have called him away)
        if (Math.abs(reach.x - q) < 0.12 && lift.x < 0.04) eat.t += dt;
        nodT = -0.26 * Math.sin(Math.PI * clamp01(eat.t / 0.24));
        if (!eat.taken && eat.t >= 0.17) {
          eat.taken = true;
          const P = computePose(poseIn());
          const m: Pt = [base + P.mouth[0], P.mouth[1]];
          const sgn = eat.i % 2 ? 1 : -1; // bites alternate a little deeper and shallower
          l.bites.push({ c: [m[0] + 0.5 + sgn * 0.5, m[1] - 0.2 + sgn * 0.35], r: 3.3 + sgn * 0.3 });
          l.left = Math.min(l.left, shareAt(l, m) + 0.03);
          touch(l);
        }
        if (eat.t >= BITE_T) {
          eat.i++;
          eat.t = 0;
          eat.taken = false;
          if (eat.i >= BITES) {
            eat.stage = 'down';
            l.left = l.spec.stalk;
            l.state = 'stalk';
            touch(l);
          }
        }
      } else {
        reachT = 0;
        if (reach.x < 0.02) {
          eat = null;
          pauseT = 0.3;
          // old stalks go when there are many
          const stalks = leaves.filter((x) => x.state === 'stalk');
          if (stalks.length > 6) {
            leaves = leaves.filter((x) => x !== stalks[0]);
            fullNext = true;
          }
        }
      }
    }

    // the gait: a wave once begun always runs out; held or called to act it runs out quickly
    if (wave) {
      const r = !mayWalk && !(act && act.n === 3) ? Math.max(wave.rate, 2.4) : wave.rate;
      wave.t += dt * r;
      if (wave.t >= WAVE) {
        base += wave.stride;
        pauseT = (PAUSE / wave.rate) * (act && act.n === 3 ? 0.35 : 1);
        wave = null;
      }
    } else if (pauseT > 0) pauseT -= dt;
    else if (mayWalk && lift.x < 0.05 && reach.x < 0.05) {
      const l = nextLeaf();
      const s = planStride();
      if (s > 0.05) wave = { t: 0, stride: s, rate: 1 };
      else if (l && l.grow >= 1 && !eat) eat = { leaf: l, stage: 'reach', i: 0, t: 0, taken: false };
    }

    follow(lift, liftT, wLift, dt);
    follow(lean, leanT, act ? 11 : 7, dt);
    follow(nod, nodT, act || eat ? 22 : 8, dt);
    follow(reach, reachT, wReach, dt);

    // off the far end: a pause, then in again at the near one
    if (base > len + 3 && !wave) {
      phase = 'off';
      offT = OFF_PAUSE;
      settle();
    }
  };

  // ---- drawing ----
  const key = () =>
    `${base.toFixed(3)}|${wave ? wave.t.toFixed(4) + ':' + wave.stride.toFixed(2) : '-'}|${lift.x.toFixed(4)}|${lean.x.toFixed(4)}|${nod.x.toFixed(4)}|${reach.x.toFixed(4)}|${ripple === null ? '-' : ripple.toFixed(3)}|${paddle === null ? '-' : paddle.toFixed(2)}|${phase}|${leaves.map((l) => l.grow.toFixed(3) + l.left.toFixed(3) + l.bites.length + l.state[0]).join(',')}`;
  const rectOf = (b: { x0: number; y0: number; x1: number; y1: number }, pad = 3): [number, number, number, number] => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y] of [
      [b.x0, b.y0],
      [b.x1, b.y0],
      [b.x0, b.y1],
      [b.x1, b.y1],
    ]) {
      const c = toCss(x, y);
      x0 = Math.min(x0, c[0]);
      x1 = Math.max(x1, c[0]);
      y0 = Math.min(y0, c[1]);
      y1 = Math.max(y1, c[1]);
    }
    return [Math.floor((x0 - pad) * dpr), Math.floor((y0 - pad) * dpr), Math.ceil((x1 + pad) * dpr), Math.ceil((y1 + pad) * dpr)];
  };
  const union = (a: [number, number, number, number] | null, b: [number, number, number, number]): [number, number, number, number] =>
    a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b;
  let lastPose: Pose | null = null;
  const render = (force = false) => {
    if (!(W > 0 && H > 0)) return;
    const kk = key();
    if (!force && !fullNext && kk === lastKey) return;
    const t0 = performance.now();
    lastKey = kk;
    const P = computePose(poseIn());
    lastPose = P;
    const here = phase === 'on' ? rectOf({ x0: P.box.x0 + base, y0: P.box.y0, x1: P.box.x1 + base, y1: P.box.y1 }) : null;
    let r: [number, number, number, number] | null = null;
    if (fullNext || force) r = [0, 0, cv.width, cv.height];
    else {
      if (here) r = union(r, here);
      if (prevRect) r = union(r, prevRect);
      for (const l of dirty) r = union(r, rectOf(leafBox(l.spec)));
    }
    dirty.length = 0;
    prevRect = here;
    fullNext = false;
    if (!r) return;
    const x0 = Math.max(0, r[0]);
    const y0 = Math.max(0, r[1]);
    const x1 = Math.min(cv.width, r[2]);
    const y1 = Math.min(cv.height, r[3]);
    if (x1 <= x0 || y1 <= y0) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    ctx.drawImage(back, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
    setFrame(ctx);
    // his leaves stand behind him: his head is beside the blade, and passes in front of its stalk
    for (const l of leaves) {
      const b = rectOf(leafBox(l.spec));
      if (b[2] > x0 && b[0] < x1 && b[3] > y0 && b[1] < y1) drawLeaf(ctx, l.spec, pen);
    }
    if (phase === 'on') {
      ctx.save();
      ctx.translate(base, 0);
      drawCaterpillar(ctx, P, pen);
      ctx.restore();
    }
    ctx.restore();
    draws++;
    const ms = performance.now() - t0;
    drawMs += (ms - drawMs) * 0.1;
    drawMax = Math.max(drawMax, ms);
  };

  const measure = () => {
    const w = Math.round(host.clientWidth);
    const h = Math.round(host.clientHeight);
    const wasStill = still;
    still = isStill();
    if (sayEl) {
      const say = still ? (mqCoarse.matches ? WORDS.stillCoarse : WORDS.stillFine) : mqCoarse.matches ? WORDS.coarse : WORDS.fine;
      // ('line': his two sentences on two lines, at the cue's larger size)
      sayEl.textContent = titleEl?.dataset.line !== undefined ? say.replace('. ', '.\n') : say;
    }
    if (w === W && h === H && wasStill === still && back.width > 0) return false;
    if (!(w > 0 && h > 0)) return false;
    const share = len > 0 && W > 0 ? (base + BODY_LEN) / len : null;
    const oldLen = len;
    W = w;
    H = h;
    dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(2.4e6 / (W * H)));
    cv.width = back.width = Math.round(W * dpr);
    cv.height = back.height = Math.round(H * dpr);
    const L = clamp(W * LEN_SHARE, LEN_MIN, LEN_MAX);
    k = L / BODY_LEN;
    pen.px = 1 / k;
    // the twig: low at the left, climbing to the right; he walks down it, toward the title
    const yL = H - (4.6 * k + 12);
    const yR = yL - SLOPE * W;
    const span = Math.hypot(W, yL - yR);
    O = [W, yR];
    F = [-W / span, (yL - yR) / span];
    Nn = [-F[1], F[0]];
    len = span / k;
    scene = { len, above: [yR / k, yL / k], below: [(H - yR - 5) / k, (H - yL - 5) / k] };
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, back.width, back.height);
    setFrame(bctx);
    drawScene(bctx, scene, pen);
    // keep his place, and his leaves', as shares of the twig
    if (share !== null && oldLen > 0) {
      base = share * len - BODY_LEN;
      const eating = eat?.leaf ?? null;
      eat = null;
      leaves = leaves.map((l) => {
        const n = makeLeaf((l.x / oldLen) * len, true);
        n.grow = l.grow;
        n.left = l.left;
        n.state = l.state === 'eating' ? 'grown' : l.state;
        n.spec.grow = l.grow;
        n.spec.left = l.left;
        // the leaf he was at: he is at it still, and takes it up again from the top
        if (l === eating) {
          base = n.stop;
          wave = null;
          reach.x = reach.v = 0;
        }
        return n;
      });
    }
    fullNext = true;
    prevRect = null;
    return true;
  };

  // ---- pinned states, for captures ----
  const run = (seconds: number, until?: () => boolean) => {
    const h = 1 / 60;
    for (let t = 0; t < seconds; t += h) {
      step(h);
      if (until && until()) break;
    }
  };
  const applyPin = () => {
    place();
    settle();
    leaves = [];
    eat = null;
    if (!pin) return;
    frozen = true;
    const p = pin[2] !== undefined ? Number(pin[2]) : pin[1] !== undefined ? Number(pin[1]) : 0.5;
    if (pin[0] === 'walk') wave = { t: clamp01(Number(pin[1] ?? 0.35)) * WAVE, stride: STRIDE, rate: 1 };
    else if (pin[0] === 'rear') {
      wave = null;
      hover.on = true;
      hover.restT = -1e6;
      hover.x = headFront() + 9;
      hover.y = 44;
      run(3);
    } else if (pin[0] === 'act') {
      wave = null;
      actNext = clamp(Math.round(Number(pin[1] ?? 1)), 1, 3);
      startAct();
      const n = actNext === 1 ? 3 : actNext - 1;
      run(ACT_DUR[n] * clamp01(p));
    } else if (pin[0] === 'eat') {
      wave = null;
      const l = makeLeaf(headFront() - LEAF_FOOT, true);
      leaves.push(l);
      touch(l);
      const want = Math.round(clamp01(p) * BITES);
      run(30, () => (eat ? (eat.stage === 'bite' && eat.i >= want && eat.t > 0.2) || eat.stage === 'down' : false));
    } else if (pin[0] === 'still') {
      wave = null;
      frozen = false;
    }
  };

  // ---- the still pose (reduced motion, phones) ----
  const stillSet = () => {
    settle();
    wave = null;
    if (stillPose === 1) {
      lift.x = 1;
      lean.x = 0.1;
      nod.x = 0.12;
    } else if (stillPose === 2) wave = { t: 0.52 * WAVE, stride: STRIDE, rate: 1 };
  };

  // ---- the pointer ----
  /** How far a point (in the twig's frame) is from his body: 0 on him. His segments are taken as fat bones. */
  const bodyDist = (x: number, y: number) => {
    const P = lastPose;
    if (!P || phase !== 'on') return Infinity;
    const px = x - base;
    let best = Math.hypot(px - P.head.c[0], y - P.head.c[1]) - P.head.r;
    for (let i = 0; i < P.C.length - 1; i++) {
      const a = P.C[i];
      const b = P.C[i + 1];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const t = clamp01(((px - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1));
      // (the hunched thorax is all back: under and in front of it there is less of him than a round bone)
      best = Math.min(best, Math.hypot(px - a[0] - dx * t, y - a[1] - dy * t) - P.R[i] * (i >= 10 ? 0.82 : 0.95));
    }
    // under the abdomen, among the legs, counts as him
    if (px > P.C[0][0] && px < P.C[9][0] && y > -2.5 && y < P.C[4][1]) best = Math.min(best, 0);
    return Math.max(0, best);
  };
  /** On him: his body, his legs, or within a knob's height of his back. */
  const onHim = (x: number, y: number) => bodyDist(x, y) < 1.4 || (bodyDist(x, y - 5) < 0.5 && y > 8);
  /** A click here grows a leaf: on the twig (within reach of it), ahead of his head, short of the far end. */
  const leafSpot = (x: number, y: number): number | null => {
    if (phase !== 'on' || x < 0) return null;
    const th = twigThick(scene, x);
    if (y > 6.5 || y < -th - 6.5) return null;
    const hf = headFront() + (wave ? wave.stride : 0);
    const nose = lastPose ? base + lastPose.head.c[0] + lastPose.head.r : headFront();
    if (x < Math.min(nose, headFront()) + 0.5) return null;
    const at = Math.max(x, hf + LEAF_AHEAD);
    if (at > len - LEAF_EDGE) return x <= len && hf + LEAF_AHEAD <= len - LEAF_EDGE ? len - LEAF_EDGE : null;
    return at;
  };
  const local = (e: PointerEvent | MouseEvent): Pt => {
    const r = cv.getBoundingClientRect();
    return toLocal(e.clientX - r.left, e.clientY - r.top);
  };
  let cursor = '';
  const setCursor = (c: string) => {
    if (c !== cursor) cv.style.cursor = cursor = c;
  };
  const onMove = (e: PointerEvent) => {
    const [x, y] = local(e);
    setCursor(onHim(x, y) || leafSpot(x, y) !== null ? 'pointer' : '');
    if (still || e.pointerType === 'touch') return;
    const d = bodyDist(x, y);
    const moved = Math.hypot(x - hover.x, y - hover.y);
    if (hover.bored && Math.hypot(x - hover.bx, y - hover.by) > 7) hover.bored = false;
    if (moved > 1.2) hover.restT = 0;
    hover.x = x;
    hover.y = y;
    if (!hover.on && d < NEAR) {
      hover.on = true;
      hover.restT = 0;
    } else if (hover.on && d > FAR) hover.on = false;
    wake();
  };
  const onLeave = () => {
    hover.on = false;
    hover.bored = false;
    setCursor('');
  };
  const click = (x: number, y: number) => {
    if (onHim(x, y)) {
      if (still) {
        stillPose = (stillPose + 1) % 3;
        stillSet();
        render(true);
        return;
      }
      hover.restT = 0;
      startAct();
      wake();
      return;
    }
    const at = leafSpot(x, y);
    if (at === null) return;
    if (leaves.some((l) => l.state !== 'stalk' && Math.abs(l.x - at) < LEAF_APART)) return;
    if (leaves.filter((l) => l.state !== 'stalk').length >= LEAVES_MAX) return;
    if (still) {
      // a finished change: he is at the leaf, and it is half eaten
      settle();
      stillPose = 0;
      leaves = leaves.filter((l) => l.state === 'stalk');
      const l = makeLeaf(at, true);
      leaves.push(l);
      base = l.stop;
      wave = null;
      pauseT = 0;
      run(30, () => (eat ? eat.stage === 'bite' && eat.i >= BITES / 2 && eat.t > 0.2 : false));
      fullNext = true;
      render(true);
      return;
    }
    const l = makeLeaf(at, false);
    leaves.push(l);
    touch(l);
    hover.restT = Math.min(hover.restT, 0);
    wake();
  };
  const onClick = (e: MouseEvent) => {
    const [x, y] = local(e);
    click(x, y);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (phase !== 'on') return;
    click(base + BODY_LEN * 0.5, 12);
  };

  // ---- the clock ----
  const tick = (now: number) => {
    raf = 0;
    if (!visible || document.hidden || still || manual) return;
    const dt = lastNow ? Math.min(0.05, Math.max(0, (now - lastNow) / 1000)) : 0;
    lastNow = now;
    if (!frozen && dt > 0) step(dt);
    render();
    if (!frozen) raf = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (!raf && visible && !document.hidden && !still && !manual && !frozen) {
      lastNow = 0;
      raf = requestAnimationFrame(tick);
    }
  };
  /** Out of sight: the frame he will be seen in next is made now, and the clock stops. */
  const park = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastNow = 0;
    if (still || frozen || manual) return;
    const wasEating = !!eat;
    hover.on = hover.held = hover.bored = false;
    act = null;
    ripple = null;
    paddle = null;
    for (const s of [lift, lean, nod]) {
      s.x = 0;
      s.v = 0;
    }
    const onStrip = phase === 'on' && base >= 0.5 && headFront() <= len - 1;
    if (!onStrip) {
      eat = null;
      reach.x = reach.v = 0;
      place();
    } else if (!wasEating && !wave) {
      const s = planStride();
      if (s > 0.05) wave = { t: 0.34 * WAVE, stride: s, rate: 1 };
    }
    render(true);
  };
  const io = new IntersectionObserver(
    (es) => {
      const v = es[es.length - 1].isIntersecting;
      if (v === visible) return;
      visible = v;
      if (v) wake();
      else park();
    },
    { rootMargin: '60px 0px' },
  );
  const onVis = () => {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      lastNow = 0;
    } else wake();
  };
  // He is put on the twig once the strip has a size (a host that is not laid out yet is waited for).
  let ready = false;
  const init = () => {
    ready = true;
    applyPin();
    if (still) {
      place();
      stillSet();
    }
  };
  const refresh = () => {
    const was = still;
    if (!measure()) return;
    if (!ready) init();
    else if (still) {
      if (!was) {
        place();
        stillPose = 0;
        leaves = [];
        eat = null;
      }
      stillSet();
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    } else if (was) {
      settle();
      place();
    }
    render(true);
    wake();
  };
  const ro = new ResizeObserver(refresh);
  const onMq = () => refresh();

  if (measure()) init();
  render(true);
  io.observe(host);
  ro.observe(host);
  mqReduce.addEventListener('change', onMq);
  mqCoarse.addEventListener('change', onMq);
  window.addEventListener('resize', onMq);
  document.addEventListener('visibilitychange', onVis);
  cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerleave', onLeave);
  cv.addEventListener('click', onClick);
  cv.addEventListener('keydown', onKey);

  // The ghost pointer (components/room/ghost.ts), once, in the room (not on the lab page, which gives no `ghost`): the
  // first time the strip is whole in the window with him walking and the page at rest, a faint pointer comes up to the
  // twig a little ahead of him and clicks, so a leaf comes up there and he goes on to it and eats it, as for the
  // visitor's own click. Nothing is shown to a visitor who has put a leaf down already.
  const unghost = opts.ghost
    ? ghost({
        name: 'caterpillar',
        el: host,
        frame: cv,
        where: () => {
          if (still || !visible || phase !== 'on' || act || eat || leaves.length) return null;
          const r = cv.getBoundingClientRect();
          if (r.top < 0.15 * innerHeight || r.bottom > 0.92 * innerHeight) return null;
          const lx = Math.min(len - LEAF_EDGE - 1, headFront() + LEAF_AHEAD + 16);
          if (leafSpot(lx, 2) === null) return null;
          const [cx, cy] = toCss(lx, 2);
          const x = r.left + cx;
          const y = r.top + cy;
          const pts: [number, number][] = [[x + 200, y + 150], [x + 50, y + 40], [x, y]];
          // up to the twig ahead of him, a breath, the click, the leaf coming up
          return rest(rest([{ x: pts[0][0], y: pts[0][1], ms: 0 }, ...glide(pts, 300, 900)], 1550), 2800, true);
        },
        move: () => {},
        press: (x, y) => {
          const r = cv.getBoundingClientRect();
          const [lx, ly] = toLocal(x - r.left, y - r.top);
          click(lx, ly);
        },
      })
    : () => {};

  const state = (): CaterpillarState => {
    const hx = toCss(headFront() + (wave ? wave.stride * 0 : 0), 0)[0];
    const rx = toCss(base, 0)[0];
    return {
      mode: still ? 'still' : phase === 'off' ? 'off' : act ? 'act' : hover.held ? 'held' : eat ? 'eat' : 'walk',
      headX: Math.round(hx * 10) / 10,
      rearX: Math.round(rx * 10) / 10,
      base: Math.round(base * 1000) / 1000,
      wave: wave ? Math.round(wave.t * 1000) / 1000 : -1,
      lift: Math.round(lift.x * 1e4) / 1e4,
      lean: Math.round(lean.x * 1e4) / 1e4,
      nod: Math.round(nod.x * 1e4) / 1e4,
      reach: Math.round(reach.x * 1e4) / 1e4,
      act: act ? act.n : 0,
      leaves: leaves.map((l) => ({ x: Math.round(toCss(l.x, 0)[0]), left: Math.round(l.left * 100) / 100, state: l.state })),
      visible,
      running: !!raf,
      draws,
      clock: Math.round(clock * 1000) / 1000,
      drawMs: Math.round(drawMs * 100) / 100,
      drawMax: Math.round(drawMax * 100) / 100,
      width: W,
      height: H,
      scale: Math.round(k * 1000) / 1000,
      megapixels: Math.round((cv.width * cv.height) / 1e4) / 100,
      twig: [Math.round(toCss(len, 0)[1] * 10) / 10, Math.round(O[1] * 10) / 10],
      box: (() => {
        if (!lastPose || phase !== 'on') return null;
        const r = rectOf({ x0: lastPose.box.x0 + base + 8, y0: lastPose.box.y0, x1: lastPose.box.x1 + base - 6, y1: lastPose.box.y1 - 6 }, 0);
        return [r[0] / dpr, r[1] / dpr, (r[2] - r[0]) / dpr, (r[3] - r[1]) / dpr] as [number, number, number, number];
      })(),
    };
  };
  if (manual || pin) {
    (window as unknown as { __cat: unknown }).__cat = {
      /** advance his clock by ms (in sixtieths of a second) and draw */
      step(ms: number) {
        const n = Math.max(1, Math.round(ms / (1000 / 60)));
        frozen = false;
        for (let i = 0; i < n; i++) step(ms / 1000 / n);
        frozen = !!pin && !manual;
        render();
      },
      state,
      /** the strip's box of him, CSS px, for crops */
      box() {
        if (!lastPose) return null;
        const r = rectOf({ x0: lastPose.box.x0 + base, y0: lastPose.box.y0, x1: lastPose.box.x1 + base, y1: lastPose.box.y1 }, 0);
        return { x: r[0] / dpr, y: r[1] / dpr, w: (r[2] - r[0]) / dpr, h: (r[3] - r[1]) / dpr };
      },
    };
  }
  (window as unknown as { __catState: () => CaterpillarState }).__catState = state;

  return {
    destroy() {
      if (raf) cancelAnimationFrame(raf);
      unghost();
      io.disconnect();
      ro.disconnect();
      mqReduce.removeEventListener('change', onMq);
      mqCoarse.removeEventListener('change', onMq);
      window.removeEventListener('resize', onMq);
      document.removeEventListener('visibilitychange', onVis);
      cv.remove();
      titleEl?.remove();
      host.classList.remove('wy-cat');
    },
    state,
    setStill(on) {
      if (!!opts.still === on) return;
      opts.still = on;
      refresh();
    },
  };
}
