// Sand to sea: the cast on the dune scene. mountDuneScene(host, opts) mounts the dunes (mountDunes: the photograph,
// its blowing sand, the thumper and the worm) and stands Jack's drawn figure on it.
//
// October 5 2026 (Jack's review): one authored sequence. Paul is out of the scene (his code stays: ?ride=1 on the lab
// page shows the old ride); a click on Jack is no longer his own (it plants the thumper at his feet); and the worm can
// take him. What he does through a sequence:
//   far      (the worm comes up out of reach) he hears the thumper (freezes, looks toward it, tiptoes on), stops and
//            watches the breach (a start as the head clears the sand), walks on at the dive
//   taken    (ThumperInfo.takes: the hole opens under him) he freezes and looks at the thumper, then down at the
//            sand as it trembles; he starts as it begins to sink, and rides it down: he stays on the sand's surface as
//            it goes down and in (the dunes' rideDown), tipping back, hidden from the feet up behind the hole's near
//            lip, darkening into its shade, gone before the teeth show; once the sand has healed he walks back in
//            from the left edge (CAST.backAfter)
// The older notes below describe the figures as first built:
//
//   Jack   worm-walks across the foreground slope, left to right, along JACK_PATH (the ground map); his height comes
//          from the ground map's distance at his feet, his shadow lies along the photograph's light in its shadow tint,
//          his prints and the dragged arc are pressed into the photograph's sand behind him (setMarks) and fade in 25 s.
//          He hears a thumper (freezes, looks toward it, tiptoes on), stops and watches a breach (a start as the head
//          clears the sand), walks on at the dive, turns his head when Paul rides past. A click on him is his: he starts
//          and shushes you, and no thumper is planted. The worm never comes up near him (the dunes' keepOut).
//   Paul   stands on the worm's back for the ride, tiny, cloak streaming; he rises with the back out of the sand and
//          goes under with it, veiled by its dust.
//
// Each figure has a small 2D canvas of its own (device resolution, about 0.5 and 0.03 megapixels), moved over the dune
// canvas on whole device pixels; neither takes pointer events (the dune canvas asks the cast whether a click is Jack's).
// They are drawn from the dunes' frame callback, so they do no work while the scene is off screen or the page hidden,
// and nothing is redrawn while Jack stands still.
//
// Debug parameters (with the dunes' own):
//   ?jack=0             no Jack;  ?jack=<u>  he starts at photo u (default 0.2)
//   ?jp=<state>:<p>     with a pinned scene (?t=, ?worm=..., ?ridge=) or reduced motion: his pose, walk|rest|thump|clicked
//                       at phase p 0..1 (default rest under reduced motion, walk:0.3 otherwise)
//                       (on a live scene ?jp=rest:0 stands him still for good)
//   ?jat=<u>,<v>        stand him at a ground point off his path (to see a crest hide him)
//   ?run=1              (the dunes') keep the frames coming with the scene's clock pinned: he walks on a still scene
// Hooks: window.__cast: jack (the figure), where() his place, feet() his planted feet in client px, marks(), paul.

import { mountDunes, type DunesHandle, type DunesOptions, type DunesState, type RiderInfo, type SandMark, type KeepOut } from './_sand-to-sea-dunes';
import { mountFigure, mountPaul, WALK_CM, WALK_SECONDS, type Figure, type Mark } from './_sand-to-sea-figure';
import { JACK_PATH, curveAt } from './_sand-to-sea-ground';

/** The staging's numbers. */
export const CAST = {
  feet: 6,                          // Jack's height, ft
  heightPx: [70, 150] as const,     // his height on screen is held between these, at a 2000 px window
  startU: 0.2,                      // where he is when the scene is first seen (photo u)
  lapPause: 5,                      // s out of sight before he comes round again
  markLife: 25,                     // s his tracks stay in the sand
  markSquash: 0.42,                 // the dunes' marks: a ground circle's height over its width on screen
  paulPx: [30, 40] as const,        // Paul's height on screen, at a 2000 px window: on the far dune, and in the foreground (never under 24 px)
  paulFade: 0.3,                    // s
  flinchAt: 0.42,                   // the breach's progress at which the head clears the sand
  // the worm come up close beside him but not under him (ThumperInfo.reach, in its radii: from the dunes' REACH_M, 1.75,
  // to this): as the head clears the sand he is knocked onto his backside and sits looking up at it, terrified, until
  // it dives (as Jack directed, October 29)
  knockReach: 4,
  knockDown: 0.45,                  // s from standing to sitting
  knockUpAfter: 0.7,                // s into the dive before he gets up
  knockUp: 1.4,                     // s to get up
  backAfter: 0.2,                   // s after the sand has healed before he walks back in, when the worm took him
  shadowTint: [0.54, 0.46, 0.4] as const, // the photograph's shadow over its lit sand, per channel (sRGB): the hollow's
  veil: [243, 202, 141] as const,   // the photograph's blowing sand (the haze over a far figure); 226 184 126 in the edit before November 29's
} as const;
const PHOTO_SRC = '/photos/_lab/sand-to-sea/dunes-5107-2200.jpg';
const SP = Math.sin(0.2);           // the figure's ground: cm toward the viewer to px down (its camera looks down 0.2 rad)

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const sm = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

export interface DuneSceneOptions extends DunesOptions {
  /** stand Jack on the sand (default true) and Paul on the worm (default true) */
  jack?: boolean;
  paul?: boolean;
  /** where Jack is when the scene is first seen (photo u; default CAST.startU) */
  startU?: number;
}

/** The words on the scene (the lab page and the room both show these): a prompt and the credit, no more (Jack, October 5). */
export const DUNE_WORDS = {
  todo: 'Click to plant a thumper.',
  credit: 'Inspired by Dune: Part Two (Denis Villeneuve, 2024)',
} as const;
/** Taken: he rides the sinking sand down (the dunes' rideDown); how far he goes over as his feet go from under him (rad:
 *  past flat on his back, feet first down the wall, a little turn and wobble on the way),
 *  and how dark the hole's shade makes him. */
const TAKEN = { tip: 1.85, dark: 0.82 } as const;
export interface DuneSceneHandle extends DunesHandle {
  readonly jack: Figure | null;
  /** the photograph's mean colour under a client rect (null until it has loaded), and an ink that reads on it */
  colourUnder(r: { left: number; top: number; right: number; bottom: number }): [number, number, number] | null;
  inkOn(rgb: [number, number, number]): string;
  /** called once the photograph's colours can be read */
  whenColours(cb: () => void): void;
}

/** An ink for text over a colour of the photograph: its own hue taken nearly to black, or a warm white, whichever reads better. */
export function inkOn(rgb: [number, number, number]): string {
  const lum = (c: number[]) => { const f = (x: number) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const L = lum(rgb);
  let dark = rgb.map((c) => Math.round(c * 0.15));
  const light = [255, 251, 243];
  const cr = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  if (cr(L, lum(dark)) < 7 && cr(L, lum(dark)) >= cr(L, lum(light))) dark = rgb.map((c) => Math.round(c * 0.08));
  const pick = cr(L, lum(dark)) >= cr(L, lum(light)) ? dark : light;
  return `rgb(${pick[0]},${pick[1]},${pick[2]})`;
}

export function mountDuneScene(host: HTMLElement, opts: DuneSceneOptions = {}): DuneSceneHandle {
  const q = new URLSearchParams(location.search);
  const jackOn = (opts.jack ?? true) && q.get('jack') !== '0';
  const paulOn = (opts.paul ?? true) && q.get('ride') === '1';
  const startU = Number.isFinite(Number(q.get('jack'))) && q.get('jack') ? Number(q.get('jack')) : opts.startU ?? CAST.startU;
  const jat = q.get('jat')?.split(',').map(Number);
  const jp = /^(walk|rest|thump|clicked):([\d.]+)$/.exec(q.get('jp') ?? '');

  // ---- the layer over the dune canvas
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
  const mk = () => { const c = document.createElement('canvas'); c.style.cssText = 'position:absolute;left:0;top:0;display:none;pointer-events:none;will-change:transform;'; layer.appendChild(c); return c; };
  const jc = mk(), pc = mk();
  const jx = jc.getContext('2d')!, px = pc.getContext('2d')!;

  // ---- the photograph's colours (for his shadow, and for the ink of words over the scene)
  let photo: { w: number; h: number; d: Uint8ClampedArray } | null = null;
  const colourCbs: (() => void)[] = [];
  {
    const img = new Image();
    img.decoding = 'async';
    img.src = opts.renditions?.[0]?.src ?? PHOTO_SRC;
    img.decode().then(() => {
      const c = document.createElement('canvas');
      c.width = 384; c.height = 216;
      const x = c.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(img, 0, 0, 384, 216);
      photo = { w: 384, h: 216, d: x.getImageData(0, 0, 384, 216).data };
      for (const f of colourCbs) f();
      shadeAt = -1;
    }).catch(() => {});
  }
  function meanUv(u0: number, v0: number, u1: number, v1: number): [number, number, number] | null {
    if (!photo) return null;
    const x0 = clamp(Math.floor(u0 * photo.w), 0, photo.w - 1), x1 = clamp(Math.ceil(u1 * photo.w), x0 + 1, photo.w);
    const y0 = clamp(Math.floor(v0 * photo.h), 0, photo.h - 1), y1 = clamp(Math.ceil(v1 * photo.h), y0 + 1, photo.h);
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * photo.w + x) * 4; r += photo.d[o]; g += photo.d[o + 1]; b += photo.d[o + 2]; n++; }
    return [r / n, g / n, b / n];
  }

  // ---- the dunes
  let dunes: DunesHandle;
  let fig: Figure | null = null;
  const figOpts = { x: 0, y: 0, height: 120, facing: 1 as const, walk: 3 * WALK_SECONDS, shadow: true, shadowColor: 'rgba(92,54,20,0.34)', haze: 0, hazeColor: `rgb(${CAST.veil.join(',')})`, paint: true };
  // a click on him plants the thumper at his feet
  const aim = (cx: number, cy: number): [number, number] | null => {
    const o = opts.aim?.(cx, cy);
    if (o) return o;
    if (!fig || !onStage || taken) return null;
    if (!fig.hitTest(cx - rect.left, cy - rect.top)) return null;
    return [rect.left + here.X, rect.top + here.Y];
  };
  const keepOut = (): KeepOut | null => {
    const o = opts.keepOut?.();
    if (o) return o;
    if (!fig || !onStage || taken) return null;
    const b = fig.bounds();
    if (!b) return null;
    // (where he stands, head to feet, and how fast he walks on: the dunes allow for where he will be)
    return { x0: rect.left + here.X - 0.3 * here.h, x1: rect.left + here.X + 0.3 * here.h, y0: rect.top + here.Y - here.h, y1: rect.top + here.Y, layer: here.layer, walk: (WALK_CM / WALK_SECONDS) * here.s };
  };
  dunes = mountDunes(host, { ...opts, aim, keepOut, victim: keepOut });
  host.appendChild(layer);
  const still = dunes.still;

  // ---- his path on this window: a table over screen x of the ground under it and his size there
  let rect = host.getBoundingClientRect();
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  let K = 1;                       // this window's scale against a 2000 px one
  type Row = { X: number; Y: number; s: number; cm: number; layer: number; ft: number; u: number; v: number };
  let table: Row[] = [];
  let hMax: number = CAST.heightPx[1];
  let dirty = true;
  const here = { X: 0, Y: 0, s: 0.7, k: 0, h: 120, layer: 4, ft: 120, u: 0, v: 0 };
  function build() {
    rect = host.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const c0 = dunes.toClient(0, 0), c1 = dunes.toClient(1, 1);
    const ax = c1[0] - c0[0], ay = c1[1] - c0[1];
    K = ax / 2133.3;
    hMax = CAST.heightPx[1] * K;
    const hMin = CAST.heightPx[0] * K;
    const x0 = -0.8 * hMax, x1 = rect.width + 1.7 * hMax, step = 3;
    const rows: Row[] = [];
    for (let X = x0; X <= x1 + step; X += step) {
      const u = (X + rect.left - c0[0]) / ax;
      const v = curveAt(JACK_PATH, u);
      const g = dunes.project(clamp(u, 0, 1), v);
      rows.push({ X, Y: c0[1] - rect.top + v * ay, s: clamp(CAST.feet * g.pxPerFt, hMin, hMax) / 180, cm: 0, layer: g.layer, ft: g.ft, u, v });
    }
    // (his size eased over 150 px of path, so the clamp's corners do not jerk his scale)
    const sm0 = rows.map((r) => r.s), R = 25;
    for (let i = 0; i < rows.length; i++) { let a = 0, n = 0; for (let j = Math.max(0, i - R); j <= Math.min(rows.length - 1, i + R); j++) { a += sm0[j]; n++; } rows[i].s = a / n; }
    for (let i = 1; i < rows.length; i++) rows[i].cm = rows[i - 1].cm + step * 2 / (rows[i].s + rows[i - 1].s);
    table = rows;
    // the canvases: Jack's holds him at his largest, his shadow to the lower left, a hop; Paul's his cloak's tails
    const size = (c: HTMLCanvasElement, w: number, h: number) => { const W = Math.ceil(w * dpr), H = Math.ceil(h * dpr); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } c.style.width = `${W / dpr}px`; c.style.height = `${H / dpr}px`; };
    size(jc, 3.0 * hMax, 1.95 * hMax);
    size(pc, 4.4 * Math.max(24, CAST.paulPx[1] * K), 2.6 * Math.max(24, CAST.paulPx[1] * K));
    dirty = false;
    shadeAt = -1;
    drawn = false;
  }
  /** the path at a distance along it (cm): screen point, px per cm, slope */
  function lookup(cm: number) {
    const t = table;
    let lo = 0, hi = t.length - 1;
    if (cm <= t[0].cm) hi = 1; else if (cm >= t[hi].cm) lo = hi - 1;
    else while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t[mid].cm <= cm) lo = mid; else hi = mid; }
    const a = t[lo], b = t[hi], f = clamp((cm - a.cm) / (b.cm - a.cm), 0, 1);
    // the slope from the rows either side, eased across this one (so it turns smoothly)
    const sl = (i: number) => { const p = t[Math.max(0, i - 1)], n = t[Math.min(t.length - 1, i + 1)]; return (n.Y - p.Y) / (n.X - p.X); };
    return { X: a.X + (b.X - a.X) * f, Y: a.Y + (b.Y - a.Y) * f, s: a.s + (b.s - a.s) * f, k: sl(lo) + (sl(hi) - sl(lo)) * f, layer: a.layer, ft: a.ft + (b.ft - a.ft) * f, u: a.u + (b.u - a.u) * f, v: a.v + (b.v - a.v) * f };
  }
  const cmAtU = (u: number) => { let best = table[0]; for (const r of table) if (Math.abs(r.u - u) < Math.abs(best.u - u)) best = r; return best.cm; };

  // ---- Jack
  let jt = 0;                       // his clock, s (stops while he is out of sight between laps)
  let xp = 0;                       // cm along his own line where his hips are
  let offset = 0;                   // path cm = xp + offset
  let pause = 0;
  let onStage = false;
  let drawn = false;
  let shadeAt = -1;
  let want: 'walk' | 'watch' = 'walk';
  let flinched = false;
  // the diving head is coming down on or beside him: under it he crouches and is taken; beside it he is thrown clear
  // by the sand it throws up, lands, and is buried as it falls back (tt: seconds since the maw met the sand)
  let dv: { mode: 'under' | 'thrown'; way: 1 | -1; tt: number; dx: number; dy: number; ang: number; bury: number; r: number } | null = null;
  let dvStart = false;              // he has jumped at this dive's impact
  const jfall = q.get('jfall')?.split(',').map(Number) ?? null;   // ?jfall=<way>,<f>[,<cower>[,<aghast>[,<up>]]]: he holds a falling pose (to look at them)
  let near = false;                 // this sequence's worm comes up close beside him (CAST.knockReach)
  let knock: { t: number; upAt: number } | null = null;   // knocked down by it: seconds since, and when he starts to get up
  let wormOver = false;             // the worm's column stands in front of him: he is redrawn every frame
  let held = false;                 // ?jp=rest:0 on a live scene: he stands and stays (to check he is still)
  // the worm is coming up under him: where its middle is (host px), its progress, and whether he has gone under
  let taken: { cx: number; cy: number; thumpAt: [number, number]; since: number; k: number; gone: boolean; healedFor: number; ride: import('./_sand-to-sea-dunes').Ride | null } | null = null;
  let lastState = 'idle';
  let wormAt: [number, number] | null = null;   // host px of what he watches
  let rider: RiderInfo | null = null;
  let paulShown = 0;
  type Laid = { m: SandMark; born: number };
  let laid: Laid[] = [];
  let dragRun: Mark[] = [];
  let free: { X: number; Y: number; s: number; layer: number; u: number; v: number } | null = null;

  /** a point of his ground (cm along his line, cm toward the viewer) on the screen, host px, by the path (not by where he is now) */
  function groundPx(x: number, z: number): [number, number, number, number] {
    if (free) return [free.X + free.s * (x - xp), free.Y + free.s * z * SP, free.s, 0];
    const L = lookup(x + offset);
    return [L.X, L.Y + L.s * z * SP, L.s, L.k];
  }
  /** a print or a piece of groove, pressed into the photograph where the path puts that point of his ground */
  function sandMark(kind: SandMark['kind'], x: number, z: number, yaw: number, lenCm: number, depth: number): SandMark | null {
    const [X, Y, s, k] = groundPx(x, z);
    // the way it points on the screen, then over the dunes' ground (0 to screen right, PI/2 away from us)
    const dx = Math.cos(yaw), dy = Math.sin(yaw) * SP + k * Math.cos(yaw);
    const angle = Math.atan2(-dy / CAST.markSquash, dx);
    const uv = dunes.toUv(rect.left + X, rect.top + Y);
    const g = dunes.project(clamp(uv[0], 0, 1), uv[1]);
    if (uv[0] < -0.02 || uv[0] > 1.02 || !g.layer) return null;
    // its length on the ground (ft) that shows as lenCm of his own scale on the screen
    const shown = Math.hypot(Math.cos(angle), Math.sin(angle) * CAST.markSquash);
    const length = (lenCm * s * Math.hypot(dx, dy)) / Math.max(1e-3, g.pxPerFt * shown);
    return { u: uv[0], v: uv[1], kind, angle, length, depth: 0.55 + 0.45 * depth, life: CAST.markLife };
  }
  function toSand(m: Mark): SandMark | null {
    if (m.kind === 'drag' && m.path) {
      const [a, b] = [m.path[0], m.path[m.path.length - 1]];
      return sandMark('drag', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(b[1] - a[1], b[0] - a[0]), Math.hypot(b[0] - a[0], b[1] - a[1]) + 3, m.depth);
    }
    return sandMark(m.kind, m.x, m.z, m.angle, m.kind === 'toe' ? 11 : 26, m.depth);
  }
  /** his marks as he makes them: the groove's short pieces are joined three at a time (the dunes hold 96 marks) */
  function onMark(m: Mark, born: number, out: Laid[]) {
    if (m.kind === 'drag' && m.path) {
      dragRun.push(m);
      if (dragRun.length < 3) return;
    }
    if (dragRun.length) {
      const a = dragRun[0], b = dragRun[dragRun.length - 1];
      const s = toSand({ ...b, path: [a.path![0], b.path![b.path!.length - 1]] });
      if (s) out.push({ m: s, born });
      dragRun = [];
      if (m.kind === 'drag') return;
    }
    const s = toSand(m);
    if (s) out.push({ m: s, born });
  }
  function pushMarks() {
    const now = dunes.clock();
    laid = laid.filter((l) => now - l.born < CAST.markLife).slice(-96);
    dunes.setMarks(laid.map((l) => ({ ...l.m, age: now - l.born })), CAST.markLife);
  }
  /** the trail he would have left behind him by walk clock w (he has been walking a while when first seen) */
  function layTrail(w: number) {
    if (!fig) return;
    const now = dunes.clock();
    dragRun = [];
    const out: Laid[] = [];
    for (const m of fig.marksBetween(Math.max(0, w - CAST.markLife), w)) onMark(m, now - (w - m.t), out);
    dragRun = [];
    laid = out;
    pushMarks();
  }

  function place(L: { X: number; Y: number; s: number; k: number; layer: number; ft: number; u: number; v: number }) {
    Object.assign(here, L, { h: L.s * 180 });
    fig!.setScale(here.h);
    fig!.setPosition(L.X - L.s * xp, L.Y);
    fig!.setSlope(L.k, L.X);
  }
  /** his shadow's colour (the photograph's sand under him, in its shadow tint) and the haze over him, from where he is */
  function shade() {
    shadeAt = jt;
    figOpts.haze = 0.2 * sm(90, 1400, here.ft);
    const S = meanUv(here.u - 0.012, here.v - 0.006, here.u + 0.012, here.v + 0.012);
    if (!S) return;
    // laid on at 0.7: the colour that leaves the sand times the tint under it
    const a = 0.7;
    const c = S.map((x, i) => Math.round(clamp((x * CAST.shadowTint[i] - x * (1 - a)) / a, 0, 255)));
    figOpts.shadowColor = `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  }
  let jcAt = [NaN, NaN];
  function drawJack() {
    if (!fig) return;
    // the canvas, on whole device pixels, round where he stands
    const X0 = Math.round((here.X - 2.05 * hMax) * dpr) / dpr, Y0 = Math.round((here.Y - 1.45 * hMax) * dpr) / dpr;
    if (X0 !== jcAt[0] || Y0 !== jcAt[1]) { jc.style.transform = `translate(${X0}px,${Y0}px)`; jcAt = [X0, Y0]; }
    jx.setTransform(1, 0, 0, 1, 0, 0);
    jx.clearRect(0, 0, jc.width, jc.height);
    jx.setTransform(dpr, 0, 0, dpr, -jcAt[0] * dpr, -jcAt[1] * dpr);
    const ride = taken?.ride ?? null;
    if (ride && ride.k > 0) {
      // riding the sand down: he is where the sunken surface under him is. The falling is drawn (the figure's fall
      // poses); the canvas only lays him to the slope as it steepens under him, and over the lip at the end
      const rx = ride.x - rect.left, ry = ride.y - rect.top;
      const sgn = ride.lip.cx - rect.left >= here.X - 1 ? 1 : -1;
      const over = sm(0.4, 0.72, ride.k);
      const stagger = 0.05 * Math.sin(jt * 11) * sm(0.04, 0.2, ride.k) * (1 - over);
      const ang = -sgn * (0.3 * sm(0.38, 0.62, ride.k) + 0.6 * sm(0.72, 0.95, ride.k)) + stagger;
      jx.translate(rx, ry);
      jx.rotate(ang);
      jx.translate(-here.X, -here.Y);
    } else if (dv && (dv.dx || dv.dy || dv.ang)) {
      jx.translate(here.X + dv.dx, here.Y + dv.dy - 0.25 * here.h * Math.abs(Math.sin(dv.ang)));
      jx.rotate(dv.ang);
      jx.translate(-here.X, -here.Y);
    }
    fig.draw(jt);
    if (ride && ride.k > 0) {
      jx.setTransform(dpr, 0, 0, dpr, -jcAt[0] * dpr, -jcAt[1] * dpr);
      // the hole's shade on him
      if (ride.shade > 0.01) {
        jx.save();
        jx.globalCompositeOperation = 'source-atop';
        jx.fillStyle = `rgba(38,24,12,${(TAKEN.dark * ride.shade).toFixed(3)})`;
        jx.fillRect(X0 - 20, Y0 - 20, jc.width / dpr + 40, jc.height / dpr + 40);
        jx.restore();
      }
      // what is below the near arc of the hole's rim is behind its lip
      if (ride.depthPx > 0.5) {
        const L = ride.lip, cx = L.cx - rect.left, cy = L.cy - rect.top;
        jx.save();
        jx.globalCompositeOperation = 'destination-out';
        jx.filter = `blur(${(1.2 * dpr).toFixed(1)}px)`;
        jx.beginPath();
        const N = 40;
        for (let i = 0; i <= N; i++) {
          const x = cx - L.rx + (2 * L.rx * i) / N;
          const y = cy + L.ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / L.rx) ** 2));
          if (i === 0) jx.moveTo(x, y); else jx.lineTo(x, y);
        }
        jx.lineTo(cx + L.rx, cy + 6 * hMax); jx.lineTo(cx - L.rx, cy + 6 * hMax); jx.closePath();
        jx.fill();
        jx.restore();
      }
    }
    // behind a nearer crest: cut away below its line, soft over a few pixels as the photograph's crests are
    if (here.layer < 4) {
      const w = jc.width / dpr, hgt = jc.height / dpr;
      jx.save();
      jx.globalCompositeOperation = 'destination-out';
      jx.filter = `blur(${(1.2 * dpr).toFixed(1)}px)`;
      jx.beginPath();
      let any = false;
      for (let x = X0 - 8; x <= X0 + w + 8; x += 6) {
        const y = dunes.hideBelow(here.u, here.v, rect.left + x) - rect.top + 1.5;
        const yy = Number.isFinite(y) ? y : Y0 + hgt + 40;
        if (Number.isFinite(y)) any = true;
        if (x === X0 - 8) jx.moveTo(x, yy); else jx.lineTo(x, yy);
      }
      jx.lineTo(X0 + w + 8, Y0 + hgt + 40); jx.lineTo(X0 - 8, Y0 + hgt + 40); jx.closePath();
      if (any) jx.fill();
      jx.restore();
    }
    // the worm's shadow on him, and the sand in the air round him
    {
      const fx = rect.left + here.X + (dv?.dx ?? 0), fy = rect.top + here.Y;
      const sh = taken ? null : dunes.shadeOn(fx, fy);
      const bury = dv?.bury ?? 0;
      if ((sh && (sh.shadow > 0.02 || sh.dust > 0.02)) || bury > 0) {
        jx.setTransform(1, 0, 0, 1, 0, 0);
        jx.save();
        jx.globalCompositeOperation = 'source-atop';
        if (sh && sh.shadow > 0.02) { jx.fillStyle = `rgba(40,26,14,${(0.5 * sh.shadow).toFixed(3)})`; jx.fillRect(0, 0, jc.width, jc.height); }
        const dust = Math.max(sh?.dust ?? 0, bury);
        if (dust > 0.02) { jx.fillStyle = `rgba(${CAST.veil.join(',')},${Math.min(0.92, 0.62 * dust + 0.4 * bury).toFixed(3)})`; jx.fillRect(0, 0, jc.width, jc.height); }
        jx.restore();
      }
      const op = bury > 0 ? (1 - bury * bury).toFixed(3) : '';
      if (jc.style.opacity !== op) jc.style.opacity = op;
    }
    // the worm between us and him hides what of him is behind it: every part of it, sorted by depth against where he
    // stands (its column, its head coming over, the arch of its dive, its tail)
    {
      const ws = taken ? null : dunes.wormShape(rect.left + here.X + (dv?.dx ?? 0), rect.top + here.Y);
      if (ws) {
        jx.setTransform(dpr, 0, 0, dpr, -jcAt[0] * dpr, -jcAt[1] * dpr);
        jx.save();
        jx.globalCompositeOperation = 'destination-out';
        jx.filter = `blur(${(1.5 * dpr).toFixed(1)}px)`;
        jx.beginPath();
        // (each run as discs at its points joined by quads: sound however the spine lies on screen, end-on included)
        for (const run of ws.runs) {
          for (let i = 0; i < run.length; i++) {
            const x = run[i][0] - rect.left, y = run[i][1] - rect.top, r = run[i][2];
            // (the first point of the run that begins at the maw has the head's ellipse instead)
            if (!(i === 0 && ws.head && Math.abs(run[0][0] - ws.head.x) < 0.5 && Math.abs(run[0][1] - ws.head.y) < 0.5)) { jx.moveTo(x + r, y); jx.arc(x, y, r, 0, 2 * Math.PI); }
            if (i + 1 < run.length) {
              const x1 = run[i + 1][0] - rect.left, y1 = run[i + 1][1] - rect.top, r1 = run[i + 1][2];
              const dl = Math.hypot(x1 - x, y1 - y);
              if (dl > 0.5) {
                const nx = -(y1 - y) / dl, ny = (x1 - x) / dl;
                jx.moveTo(x + nx * r, y + ny * r); jx.lineTo(x1 + nx * r1, y1 + ny * r1); jx.lineTo(x1 - nx * r1, y1 - ny * r1); jx.lineTo(x - nx * r, y - ny * r); jx.closePath();
              }
            }
          }
        }
        if (ws.head) { const h = ws.head, x = h.x - rect.left, y = h.y - rect.top; jx.moveTo(x + h.r * h.k * Math.cos(h.ang), y + h.r * h.k * Math.sin(h.ang)); jx.ellipse(x, y, h.r * h.k, h.r, h.ang, 0, 2 * Math.PI); }
        jx.fill('nonzero');
        jx.restore();
        wormOver = true;
      } else wormOver = false;
    }
    if (jc.style.display !== 'block') jc.style.display = 'block';
    drawn = true;
  }
  /** the way from him to a host point, as the figure's look takes it (0 ahead, + toward the viewer, - the far side) */
  const dirTo = (X: number, Y: number) => Math.atan2((Y - (here.Y - 0.5 * here.h)) / CAST.markSquash, X - here.X);

  function stepJack(dt: number) {
    if (!fig) return;
    if (free) {
      if (!drawn) { place({ ...free, k: 0, ft: 400 }); shade(); drawJack(); }
      return;
    }
    if (taken) {
      if (!taken.gone) {
        jt += dt;
        taken.since += dt;
        {
          // (read every frame: where the sand under his feet is now)
          const st = dunes.state();
          const r = st.state === 'approach' ? null : dunes.rideDown(rect.left + here.X, rect.top + here.Y);
          taken.ride = r;
          const k = r ? r.k : 0;
          // (the sand going from under him: off balance as the dish forms, down as the funnel takes his feet, over as he goes in)
          if (r && k > 0.02) fig.fall(r.lip.cx - rect.left >= here.X - 1 ? 1 : -1, sm(0.04, 0.3, k) + sm(0.36, 0.6, k) + sm(0.74, 0.93, k));
          taken.k = Math.max(taken.k, r?.gone || (st.state !== 'approach' && st.state !== 'sink') ? 1 : Math.min(k, 0.99));
        }
        if (taken.since > 1.2) fig.look(dirTo(taken.cx, taken.cy + 0.3 * here.h));
        else fig.look(dirTo(taken.thumpAt[0], taken.thumpAt[1]));
        figOpts.shadowColor = figOpts.shadowColor.replace(/[\d.]+\)$/, `${(0.7 * (1 - sm(0.1, 0.55, taken.k))).toFixed(3)})`);
        if (taken.k >= 1) { taken.gone = true; onStage = false; jc.style.display = 'none'; drawn = false; fig.look(null); return; }
        drawJack();
        return;
      }
      // under: he comes back once the sand has healed
      if (lastState === 'idle') {
        taken.healedFor += dt;
        if (taken.healedFor >= CAST.backAfter) { taken = null; want = 'walk'; fig.setState('walk'); shadeAt = -1; pause = 1e-3; }
      }
      return;
    }
    if (pause > 0) {
      pause -= dt;
      if (pause > 0) return;
      // round again from beyond the left edge (just beyond it: he is in sight within a second)
      const from = table.find((r) => r.X >= -0.12 * hMax) ?? table[0];
      offset = from.cm - xp;
    }
    if (jfall && !still) { jt += dt; place(lookup(xp + offset)); fig.fall(jfall[0] < 0 ? -1 : 1, jfall[1] ?? 0, jfall[2] ?? 0, { aghast: jfall[3] ?? 0, up: jfall[4] ?? 0 }); onStage = true; drawJack(); return; }
    // the worm come up close beside him: down on his backside (whichever side it is: the ground heaving takes his feet
    // from under him), looking up at it; once it has dived, up again and on
    if (knock && !still) {
      jt += dt;
      knock.t += dt;
      place(lookup(xp + offset));
      const t = knock.t, g = knock.upAt < 0 ? 0 : sm(knock.upAt, knock.upAt + CAST.knockUp, t);
      fig.fall(1, 2 * Math.min(1, t / CAST.knockDown), 0, { aghast: sm(0.6 * CAST.knockDown, CAST.knockDown + 0.35, t) * (1 - sm(0, 0.3, g)), up: g });
      if (wormAt) fig.look(dirTo(wormAt[0], wormAt[1]));
      onStage = true;
      if (g >= 1) { knock = null; want = 'walk'; wormAt = null; fig.look(null); fig.setState('walk'); }
      drawJack();
      return;
    }
    // the head coming down in the dive: on him, he crouches under it and is taken; beside him, the sand it throws up
    // throws him clear, he lands, and is buried as it falls back
    if (!still) {
      const ds = dunes.diveSpot();
      if (ds && onStage && !dv && ds.layer === here.layer && ds.dive > ds.hit - 0.2 && ds.dive < ds.hit + 0.02) {
        const hx = rect.left + here.X, hy = rect.top + here.Y;
        const e = Math.hypot((hx - ds.x) / ds.r, (hy - ds.y) / ds.ry);
        if (e < 2.4) dv = { mode: e < 1.15 ? 'under' : 'thrown', way: ds.x >= hx ? 1 : -1, tt: 0, dx: 0, dy: 0, ang: 0, bury: 0, r: ds.r };
        // (further off, it only makes him jump: once, as the maw meets the sand)
        else if (e < 5 && ds.dive >= ds.hit - 0.01 && !dvStart) { dvStart = true; fig.flinch(); }
      }
      if (!ds) dvStart = false;
      if (dv) {
        jt += dt;
        const gone = () => {
          taken = { cx: here.X, cy: here.Y, thumpAt: [here.X, here.Y], since: 9, k: 1, gone: true, healedFor: 0, ride: null };
          onStage = false; jc.style.display = 'none'; jc.style.opacity = ''; drawn = false; fig!.look(null); dv = null;
        };
        const d = ds ? ds.dive : 1, hit = ds ? ds.hit : 0;
        if (dv.tt === 0 && d < hit - 0.015) {
          // it is coming down: he looks up at it and goes into a crouch, arms over his head
          fig.fall(dv.way, 0, sm(hit - 0.2, hit - 0.08, d));
          fig.look(null);
          drawJack();
          return;
        }
        if (dv.mode === 'under') { gone(); return; }
        dv.tt += dt;
        const tt = dv.tt, T1 = 0.62;
        const a = Math.min(tt / T1, 1);
        dv.dx = -dv.way * 0.8 * dv.r * (1 - (1 - a) * (1 - a));
        dv.dy = -0.7 * here.h * 4 * a * (1 - a) + 0.18 * here.h * sm(1.0, 2.0, tt);
        dv.ang = -dv.way * (1.1 * Math.sin(Math.PI * Math.min(1, tt / (T1 + 0.12))) + 0.12 * sm(T1, T1 + 0.2, tt));
        fig.fall(dv.way, tt < T1 ? 3 * sm(0, 0.22, tt) : 3 - sm(T1 - 0.06, T1 + 0.22, tt), 1 - sm(0, 0.1, tt));
        dv.bury = sm(1.0, 2.0, tt);
        if (tt > 2.05) { gone(); return; }
        drawJack();
        return;
      }
    }
    jt += dt;
    const pc = xp + offset;
    if (pc > table[table.length - 1].cm) {
      onStage = false; pause = CAST.lapPause;
      jc.style.display = 'none'; drawn = false;
      fig.look(null);
      return;
    }
    onStage = true;
    place(lookup(pc));
    if (shadeAt < 0 || jt - shadeAt > 0.25) shade();
    // what he is doing
    if (want === 'walk' && fig.state === 'rest') fig.setState('walk');
    if (want === 'watch' && wormAt) fig.look(dirTo(wormAt[0], wormAt[1]));
    else if (rider?.visible && paulShown > 0.2) fig.look(dirTo(rider.x, rider.y));
    else fig.look(null);
    // (standing still: the canvas is left exactly as it is)
    if (drawn && !still && !fig.moving() && !wormOver && !dunes.wormShape()) { fig.update(jt); return; }
    drawJack();
    xp = fig.travel();
  }

  // ---- Paul
  const paul = paulOn ? mountPaul(px, { x: 0, y: 0, height: 24 }) : null;
  let pt = 0;
  function stepPaul(dt: number) {
    if (!paul) return;
    pt += dt;
    const vis = rider?.visible ? 1 : 0;
    paulShown = still ? vis : clamp(paulShown + (vis ? 1 : -1) * dt / CAST.paulFade, 0, 1);
    if (!rider || paulShown <= 0) { if (pc.style.display !== 'none') pc.style.display = 'none'; return; }
    // (a man on the worm's back at its true scale is 15 to 26 px here and does not read: drawn larger than life, by distance)
    const h = Math.max(24 * Math.min(1, K * 1.2), (CAST.paulPx[0] + (CAST.paulPx[1] - CAST.paulPx[0]) * (1 - sm(Math.log(150), Math.log(1500), Math.log(Math.max(riderFt, 1))))) * K);
    const w = pc.width / dpr, hh = pc.height / dpr;
    // (his cloak streams behind him: the canvas reaches further that way)
    const X0 = Math.round((rider.x - (rider.facing > 0 ? 0.68 : 0.32) * w) * dpr) / dpr, Y0 = Math.round((rider.y - 0.72 * hh) * dpr) / dpr;
    pc.style.transform = `translate(${X0}px,${Y0}px)`;
    px.setTransform(1, 0, 0, 1, 0, 0);
    px.clearRect(0, 0, pc.width, pc.height);
    px.setTransform(dpr, 0, 0, dpr, -X0 * dpr, -Y0 * dpr);
    paul.setPosition(rider.x, rider.y + 0.04 * h);
    paul.setScale(h);
    paul.setFacing(rider.facing);
    paul.setTilt(clamp(rider.rise, -0.5, 0.5));
    paul.draw(still ? 1.2 : pt);
    // the worm's dust between us and him: he takes its colour, and thins with it
    // (and gusts of it pass in front of him: he is half veiled now and then, never gone while the back is up)
    const gust = still ? 0.15 : 0.5 * sm(0.15, 0.85, 0.5 + 0.5 * Math.sin(pt * 1.9 + 1.3 * Math.sin(pt * 0.83)) * (0.6 + 0.4 * Math.sin(pt * 3.1 + 2)));
    const dust = clamp(Math.max(rider.dust, 0), 0, 1);
    const hz = Math.max(0.25 * dust, 0.12 * sm(90, 1400, riderFt), gust);
    px.setTransform(1, 0, 0, 1, 0, 0);
    px.globalCompositeOperation = 'source-atop';
    px.globalAlpha = clamp(hz + 0.35 * dust, 0, 0.72);
    px.fillStyle = `rgb(${CAST.veil.join(',')})`;
    px.fillRect(0, 0, pc.width, pc.height);
    px.globalAlpha = 1;
    px.globalCompositeOperation = 'source-over';
    pc.style.opacity = (paulShown * (1 - dust) * (1 - 0.3 * gust)).toFixed(3);
    if (pc.style.display !== 'block') pc.style.display = 'block';
  }
  let riderFt = 400;

  // ---- the scene's events
  dunes.onRider((r) => { rider = r; });
  dunes.onThumper((t) => {
    near = false;
    if (!fig || !onStage || still) return;
    const c = dunes.toClient(t.u, t.v);
    const at: [number, number] = [c[0] - rect.left, c[1] - rect.top];
    if (t.takes) {
      const w = dunes.toClient(t.wormU, t.wormV);
      taken = { cx: w[0] - rect.left, cy: w[1] - rect.top, thumpAt: at, since: 0, k: 0, gone: false, healedFor: 0, ride: null };
      // (a thumper at his own feet: he looks down at it)
      if (Math.hypot(at[0] - here.X, at[1] - here.Y) < 0.3 * here.h) taken.thumpAt = [here.X + 0.2 * here.h, here.Y + 0.6 * here.h];
      fig.setState('rest', { now: true });
      fig.flinch();
      return;
    }
    near = t.reach != null && t.reach < CAST.knockReach;
    fig.setState('thump', { dir: dirTo(at[0], at[1]) });
  });
  function onState(s: DunesState) {
    if (s.thumper) riderFt = s.thumper.distanceFt;
    if (!fig || still) { lastState = s.state; return; }
    if (taken) { lastState = s.state; return; }
    const up = s.state === 'sink' || s.state === 'breach' || s.state === 'hold';
    if (up && want !== 'watch' && onStage) {
      want = 'watch';
      flinched = false;
      const c = s.thumper ? dunes.toClient(s.thumper.u, s.thumper.v) : null;
      wormAt = c ? [c[0] - rect.left, c[1] - rect.top - 0.12 * rect.height] : null;
      fig.setState('rest', { now: true });
    }
    if (up && !flinched && s.state !== 'sink' && s.breach >= CAST.flinchAt && onStage) {
      flinched = true;
      if (near) knock = { t: 0, upAt: -1 };
      else fig.flinch();
    }
    if (knock) { if (!up && knock.upAt < 0) knock.upAt = knock.t + CAST.knockUpAfter; }
    else if (!up && want === 'watch' && !held) { want = 'walk'; wormAt = null; fig.setState('walk'); }
    lastState = s.state;
  }
  dunes.onState(onState);

  // ---- frames
  let first = true;
  function init() {
    build();
    if (jackOn) {
      const W0 = figOpts.walk;
      fig = mountFigure(jx, figOpts);
      fig.onFootprint((m) => { const n = laid.length; onMark(m, dunes.clock(), laid); if (laid.length !== n) pushMarks(); });
      if (jat && jat.length === 2 && jat.every(Number.isFinite)) {
        const g = dunes.project(jat[0], jat[1]);
        const c = dunes.toClient(g.u, g.v);
        free = { X: c[0] - rect.left, Y: c[1] - rect.top, s: clamp(CAST.feet * g.pxPerFt, CAST.heightPx[0] * K, hMax) / 180, layer: g.layer, u: g.u, v: g.v };
      }
      if (still || free) {
        const st = (jp?.[1] ?? (matchMedia('(prefers-reduced-motion: reduce)').matches || opts.still || free ? 'rest' : 'walk')) as 'walk' | 'rest' | 'thump' | 'clicked';
        const ph = jp ? Number(jp[2]) : st === 'walk' ? 0.3 : 0;
        fig.pin(st, ph, { walk: W0 });
        fig.update(0);
        xp = fig.travel();
        offset = cmAtU(startU) - xp;
        if (!free) layTrail(st === 'walk' ? W0 + ph * WALK_SECONDS : W0);
      } else {
        fig.update(0);
        xp = fig.travel();
        offset = cmAtU(startU) - xp;
        layTrail(W0);
        if (jp?.[1] === 'rest') { held = true; want = 'watch'; fig.setState('rest', { now: true }); }
      }
      onStage = true;
    }
    w.__cast = { jack: fig, paul, where: () => ({ ...here, onStage, pause, xp, offset, want, K, taken: taken && { ...taken } }), marks: () => laid, rect: () => rect, feet, rider: () => rider && { ...rider, shown: paulShown } };
  }
  /** his feet on the screen (client px) and whether each is planted: for measuring slip */
  function feet() {
    const sk = fig?.skeleton();
    if (!sk || !fig) return null;
    return [0, 1].map((i) => {
      const f = sk.pose.feet[i];
      const vw = fig!.view;
      const X = vw.ox + vw.s * f.x, Y = vw.oy + vw.s * f.z * SP + here.k * (X - here.X);
      return { x: rect.left + X, y: rect.top + Y, planted: f.lift < 0.05 && f.air < 0.05, wx: f.x, wz: f.z };
    });
  }
  const w = window as unknown as { __cast?: unknown };
  dunes.onFrame((dt) => {
    if (first) { first = false; init(); }
    if (dirty) {
      // the window changed: the same place on the photograph
      const u = here.u;
      build();
      if (fig && !free) { offset = cmAtU(u) - xp; if (still) drawn = false; }
    }
    // (the host moves with the page: where it is now, for everything asked of the scene in client px)
    rect = host.getBoundingClientRect();
    stepJack(dt);
    stepPaul(dt);
  });
  const ro = new ResizeObserver(() => { dirty = true; });
  ro.observe(host);
  // the pointer over him: his to click
  const dune = host.querySelector('canvas');
  const onMove = (e: PointerEvent) => {
    if (!dune || !fig || e.pointerType !== 'mouse') return;
    void e;
  };
  host.addEventListener('pointermove', onMove, { passive: true });

  return {
    ...dunes,
    get jack() { return fig; },
    colourUnder(r) {
      const a = dunes.toUv(r.left, r.top), b = dunes.toUv(r.right, r.bottom);
      return meanUv(a[0], a[1], b[0], b[1]);
    },
    inkOn,
    whenColours(cb) { if (photo) cb(); else colourCbs.push(cb); },
    destroy() {
      ro.disconnect();
      host.removeEventListener('pointermove', onMove);
      layer.remove();
      dunes.destroy();
    },
  };
}
