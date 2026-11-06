// The gull: a silver gull drawn in ink and wash in the strip above Untitled-29 (the SAND group), after that
// photograph: it sits nestled in a hollow in the sand, blinks, turns its head, shuffles. As the pointer comes near it
// stands and walks off along the strip with a gull's walk (the head steady, the body rocking, each foot planted and
// never sliding), leaving the alternating, slightly pigeon-toed webbed track of the bird-tracks photograph. It
// stops, looks back, and now and then pecks, preens, stretches a wing, or gives the long call, head thrown forward
// and then up, bill open (silent). Clicked (or chased quickly) it runs a few steps and takes off: from the run until
// it has landed again it is drawn on a flight layer fixed to the viewport, above the photographs and the water, and
// climbs up and away over the sea, smaller with distance, leaving by the top or the side (_gull-flight.ts). It comes
// back later from above the top edge, descends, and lands with its wings raised, back in its strip. Left alone it
// walks to a new spot, scrapes a hollow and settles. (The swash code remains but is off: Jack, October 1.)
// It turns round as a bird does, stepping round on the spot; it never flips.
//
// Its one cameo (once a page visit): when the strip above the coast's last row (the clifftop pair, before the fog) and
// the top of that row have been in view for a moment, the bird, unseen in its own strip far up the page (or already
// away from it), becomes that strip's bird: it comes in from above the top edge over the photographs, lands, looks
// round, preens, walks a few steps and settles in a hollow. When the fog has risen (FOG_LEAVE in _gull-flight.ts) it
// finishes what it is doing and takes off, up and away over the photographs, and is gone; a click sends it off too,
// as anywhere. It never lands on that strip again: once the strip is off screen it belongs to its own strip, where
// it comes back after its usual absence. Scrolled far away before the fog, it leaves unseen. Each strip keeps its
// own tracks, hollows and seed. Reduced motion and phones: no cameo (and no strip).
//
// Everything runs on the gull's own clock; scrolling does nothing to it. Keyboard: the strip is focusable; Enter or
// Space makes it do something. Touch: a tap sends it walking. Phones and reduced motion: the gull sitting in its
// hollow at the end of a short trail of tracks.
//
// Debug: ?gull=sit | walk | walk:0.4 (walking, from that share of the strip) | fly | takeoff | land | call | preen
// | stretch | peck | look | scrape (repeating that act or state); ?gullback=seed (a visitor's click no longer wins: uneaten
// seed brings him straight back, as before November 6); &gullclock=manual (window.__gull.step(ms) advances
// time for frame captures; window.__gull.act(name), .chase(x), .state(), .flight()).
import type { LayerState } from '../../../components/room/layers';
import { clamp01, grainTile, hash, lerp, smooth, softDot, TAU } from '../abisko/_team/ink';
import { depth, drawGull, drawPrint, type FootPose, type GullPose, project, type V3, type View } from './_gull-draw';
import { ghost, glide, rest } from '../../../components/room/ghost';
import { cue } from '../../../sound/cue';
import {
  awayTime,
  bodyOnStrip,
  CAMEO_WAIT_S,
  type CameoPhase,
  cameoInView,
  departureAt,
  EDGES,
  flightView,
  FOG_LEAVE,
  fogProgress,
  GROUND_HALF_CM,
  groundZMax,
  type Mode,
  newDeparture,
  newPt,
  newReturn,
  onFlightLayer,
  planDeparture,
  planReturn,
  pressBird,
  RETURN_CM,
  returnAt,
  returnWeight,
  seedEffect,
  shadowOf,
  TIMED,
  wantsForage,
  FLIGHT_EXT,
} from './_gull-flight';
type Act = 'peck' | 'preen' | 'stretch' | 'call' | 'look' | 'shuffle' | 'eye' | 'eat' | 'flinch';
const ACT_DUR: Record<Act, number> = { peck: 1.3, preen: 2.8, stretch: 2.5, call: 3.4, look: 2.0, shuffle: 1.2, eye: 2.2, eat: 1.15, flinch: 0.7 };

interface Print {
  x: number;
  z: number;
  yaw: number;
  t: number;
  /** 0 fresh .. 1 smoothed away */
  gone: number;
}
interface Hollow {
  x: number;
  z: number;
  t: number;
  gone: number;
}
interface Fleck {
  p: V3;
  v: V3;
  age: number;
  life: number;
}
/** a chip tossed onto the sand to bring the gull back (drawn; world cm) */
interface Chip {
  p: V3;
  v: V3;
  rot: number;
  spin: number;
  landed: boolean;
  bounced: boolean;
  eaten: boolean;
  seed: number;
  /** thrown by the visitor's own click, tap or key (not the ghost's): its landing and its eating are heard */
  mine: boolean;
}
interface Swash {
  t0: number;
  reach: number; // share of the strip's height
  seed: number;
}

const ALPHA = (16 * Math.PI) / 180;
const STAND_Y = 12.8;
const SIT_Y = 3.4;
const HIP_W = 2.25;
const WALK_V = 21; // cm/s
const HURRY_V = 30;
const RUN_V = 70;
const FLY_V = 150;

const wrapPi = (a: number) => {
  let x = (a + Math.PI) % TAU;
  if (x < 0) x += TAU;
  return x - Math.PI;
};
const approach = (cur: number, tgt: number, dt: number, tau: number) => (dt <= 0 ? tgt : cur + (tgt - cur) * (1 - Math.exp(-dt / tau)));
const win = (u: number, a: number, b: number, r = 0.12) => smooth((u - a) / r) * smooth((b - u) / r);

export function mountGull(slot: HTMLElement, o: { periodS: number; forceStill: boolean; cameo?: { strip: HTMLElement; fog: HTMLElement | null } | null }) {
  const cv = document.createElement('canvas');
  cv.className = 'au-gull';
  cv.style.cssText = 'position:absolute;left:0;top:0;display:block;pointer-events:none;';
  /** the strip the bird belongs to now: its own (`slot`), or during its cameo the strip above the coast's last row.
   *  The canvas and the hint live in it; everything measured is measured from it. */
  let at = slot;
  at.style.position = 'relative';
  at.appendChild(cv);
  const ctx = cv.getContext('2d')!;
  const qs = new URLSearchParams(location.search);
  const dbg = qs.get('gull');
  const dbgMode = dbg?.split(':')[0] ?? null;
  const dbgArg = dbg?.split(':')[1];
  const manual = qs.get('gullclock') === 'manual';
  // (November 6, 2026, site-4b2; Jack, October 1: "I feel like if you click him, he should fly away. There's no way to
  // get him to leave once he comes back.") Sent off by the visitor (a click on him, a swipe, the hand cornering him),
  // he keeps his usual absence, 6 to 11 s: the seed still lying on the sand does not call him straight back, and nor
  // does the pointer coming back into the strip; seed thrown after he has gone still does (its 1.4 s). ?gullback=seed:
  // as before, any uneaten seed brings him back at once and re-entering the strip tosses some.
  const seedRecalls = qs.get('gullback') === 'seed';
  const grain = grainTile();
  const grainPat = ctx.createPattern(grain, 'repeat');
  const shadowDot = softDot([108, 82, 56]);
  const wetDot = softDot([120, 96, 70]);
  const layer = document.createElement('canvas');
  const lctx = layer.getContext('2d')!;

  // keyboard and screen readers: the bird's strip is one focusable control (the cameo strip only while it is his)
  const adopt = (el: HTMLElement) => {
    el.removeAttribute('aria-hidden');
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', 'A silver gull, drawn, sitting in a hollow in the sand. Press Enter or Space and it does something.');
    el.tabIndex = 0;
  };
  const release = (el: HTMLElement) => {
    if (document.activeElement === el) el.blur();
    el.removeAttribute('role');
    el.removeAttribute('aria-label');
    el.removeAttribute('tabindex');
    el.setAttribute('aria-hidden', 'true');
  };
  adopt(slot);
  if (!document.getElementById('au-gull-style')) {
    const s = document.createElement('style');
    s.id = 'au-gull-style';
    s.textContent = `.au-gull__hint{position:absolute;top:6px;margin:0;font:var(--room-label-weight, 600) max(var(--room-label-min, 0px), 9.5px)/1.4 var(--sans,ui-sans-serif,system-ui,-apple-system,sans-serif);letter-spacing:.12em;text-transform:uppercase;color:var(--ink-muted);opacity:0;transition:opacity .6s ease;pointer-events:none}.au-gull__hint[data-on]{opacity:.9}.au-slot--gull{outline:none;border-radius:18px;transition:box-shadow .25s ease}.au-slot--gull[tabindex]{cursor:pointer}.au-slot--gull:focus-visible{box-shadow:0 0 0 2px rgba(255,250,240,.55),0 0 18px 2px rgba(120,96,60,.28)}`;
    document.head.appendChild(s);
  }

  const hint = document.createElement('p');
  hint.className = 'au-gull__hint';
  hint.textContent = 'gone \u2014 toss him some seed';
  hint.setAttribute('aria-live', 'polite');
  at.appendChild(hint);

  // ---- size ----
  let W = 0; // canvas css px
  let H = 0; // the strip's height
  let EXT = 0; // the canvas reaches this far above the strip, for the wings in flight
  let BOT = 0; // the strip's foot, canvas px
  let dpr = 1;
  let cl = 0; // the photo column's edges in canvas px
  let cr = 0;
  const view: View = { S: 2.6, ox: 0, gy: 112, alpha: ALPHA, dpr: 1 };
  const measure = () => {
    const r = at.getBoundingClientRect();
    // the photograph under the strip (under the cameo strip, the row's photographs): their outer edges
    let pl = Infinity;
    let pr = -Infinity;
    at.nextElementSibling?.querySelectorAll<HTMLElement>('.photo__stage').forEach((p) => {
      const q = p.getBoundingClientRect();
      pl = Math.min(pl, q.left);
      pr = Math.max(pr, q.right);
    });
    cl = pl < pr ? pl - r.left : 24;
    cr = pl < pr ? pr - r.left : r.width - 24;
    vw = document.documentElement.clientWidth;
    vh = window.innerHeight;
    const w = Math.round(Math.max(r.width, vw - r.left));
    const h = Math.round(r.height);
    if (w !== W || h !== H) {
      W = w;
      H = h;
      // room above the strip for the tallest pose on the ground (a flinch, the call): 33 cm above the body's centre;
      // flight is drawn on the flight layer, not here
      EXT = Math.round(h * 1.4);
      BOT = EXT + H;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = layer.width = Math.round(W * dpr);
      cv.height = layer.height = Math.round(BOT * dpr);
      cv.style.width = `${W}px`;
      cv.style.height = `${BOT}px`;
      cv.style.top = `${-EXT}px`;
      stillKey = '';
    }
    view.S = (H / 160) * 4.1;
    view.gy = EXT + H * 0.8;
    view.dpr = dpr;
    sOX = r.left;
    sOY = r.top - EXT;
    return r;
  };
  const cm = (px: number) => px / view.S;
  // he keeps to the strip's inner 80% (unless flying), and never so near an end that a stretched wing would pass the
  // photograph's edge: on the ground nothing of him is clipped, by construction
  const edgeCm = () => GROUND_HALF_CM + cm(3);
  const minX = () => Math.max(cm(cl + 0.1 * (cr - cl)) + 8, cm(cl) + edgeCm());
  const maxX = () => Math.max(minX(), Math.min(cm(cr - 0.1 * (cr - cl)) - 12, cm(cr) - edgeCm()));
  /** the nearest the viewer he may stand: his toes stay above the strip's 12 px gutter */
  const zMax = () => Math.min(18, groundZMax(view.S, 1.2));

  // ---- the flight layer: a small canvas fixed to the viewport, above the photographs and the water passage, moved by
  // a transform; it exists only after the first take-off and is hidden whenever the bird is not on it ----
  let fcv: HTMLCanvasElement | null = null;
  let fctx: CanvasRenderingContext2D | null = null;
  let fgrain: CanvasPattern | null = null;
  let fW = 0;
  let fH = 0;
  let fdpr = 0;
  let fShown = false;
  let fOrg: [number, number] = [0, 0];
  const fMat = new DOMMatrix();
  const fView: View = { S: 1, ox: 0, gy: 0, alpha: ALPHA, dpr: 1, gridX: 0, gridY: 0 };
  const fLocal: [number, number] = [0, 0];
  /** the strip canvas's top-left on the viewport, read with the strip's rectangle each frame */
  let sOX = 0;
  let sOY = 0;
  let vw = 0;
  let vh = 0;
  /** where the flight layer draws the body's centre (viewport px) and at what scale */
  const fa = newPt();
  const dep = newDeparture();
  const ret = newReturn();
  let depPlanned = false;
  let landW = 0;
  let depT0 = 0;
  let touchedDown = false;
  const reachPx = () => Math.max(FLIGHT_EXT.u, FLIGHT_EXT.d, FLIGHT_EXT.l) * view.S + FLIGHT_EXT.padPx;
  const ensureFlight = () => {
    if (!fcv) {
      fcv = document.createElement('canvas');
      fcv.className = 'au-gull-flight';
      fcv.setAttribute('aria-hidden', 'true');
      // z-index 1 at the end of the body: above the room's column (the photographs, the water passage: z-index 1, earlier
      // in the page), below the rail (2) and anything modal
      fcv.style.cssText = 'position:fixed;left:0;top:0;z-index:1;pointer-events:none;display:none;will-change:transform;';
      document.body.appendChild(fcv);
      fctx = fcv.getContext('2d');
      fgrain = fctx ? fctx.createPattern(grain, 'repeat') : null;
    }
    const w = Math.ceil((FLIGHT_EXT.l + FLIGHT_EXT.r) * view.S + 2 * FLIGHT_EXT.padPx);
    const h = Math.ceil((FLIGHT_EXT.u + FLIGHT_EXT.d) * view.S + 2 * FLIGHT_EXT.padPx);
    if (w !== fW || h !== fH || dpr !== fdpr) {
      fW = w;
      fH = h;
      fdpr = dpr;
      fcv.width = Math.round(w * dpr);
      fcv.height = Math.round(h * dpr);
      fcv.style.width = `${w}px`;
      fcv.style.height = `${h}px`;
    }
    return fctx;
  };
  const hideFlight = () => {
    if (!fShown || !fcv || !fctx) return;
    fShown = false;
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.clearRect(0, 0, fcv.width, fcv.height);
    fcv.style.display = 'none';
  };
  /** the body's centre as the strip draws it, on the viewport */
  const stripAnchor = (out: { x: number; y: number }) => {
    const b = bodyOnStrip(view, P.x, P.bodyY, P.z);
    out.x = sOX + b[0];
    out.y = sOY + b[1];
    return out;
  };
  const sa = { x: 0, y: 0 };

  // ---- the bird's state ----
  const P: GullPose = {
    x: 0,
    z: 0,
    yaw: 0,
    bodyY: SIT_Y,
    pitch: -0.04,
    roll: 0,
    neck: 0.1,
    neckFwd: 0,
    headYaw: 0.15,
    headPitch: 0.05,
    headRoll: 0,
    bill: 0,
    blink: 0,
    wings: [
      { spread: 0, dihedral: 0.2, hand: 0, stretch: 0 },
      { spread: 0, dihedral: 0.2, hand: 0, stretch: 0 },
    ],
    feet: [
      { p: [0, 0, -HIP_W], yaw: 0, curl: 0 },
      { p: [0, 0, HIP_W], yaw: 0, curl: 0 },
    ],
    tuck: 1,
    hollow: 1,
    preen: 0,
    tail: 0,
  };
  let mode: Mode = 'sit';
  let modeT = 0; // seconds in the mode
  let clock = 0;
  let placed = false;
  let target = { x: 0, z: 0 };
  let yawGoal = 0;
  let speed = 0;
  let act: { name: Act; t: number } | null = null;
  let nextAct = 2.5;
  let nextBlink = 1.5;
  let blinkT = -1;
  let nextGlance = 2;
  let headGoal = 0.15;
  let calm = 0; // seconds since the last fright
  let awayFor = 8;
  let landX = 0;
  let flapPh = 0;
  /** the flight under way (or to come back) is the visitor's doing: its wingbeats are heard */
  let flightMine = false;
  /** the return under way was brought on by the visitor's seed: it calls as it comes back in (`cawed`: it has) */
  let seedCall = false;
  let cawed = false;
  let lookSide = 1;
  const swing: { on: boolean; t: number; dur: number; from: V3; to: V3; yaw0: number; yaw1: number }[] = [
    { on: false, t: 0, dur: 0.3, from: [0, 0, 0], to: [0, 0, 0], yaw0: 0, yaw1: 0 },
    { on: false, t: 0, dur: 0.3, from: [0, 0, 0], to: [0, 0, 0], yaw0: 0, yaw1: 0 },
  ];
  let lastFoot = 1;
  const prints: Print[] = [];
  const hollows: Hollow[] = [];
  const flecks: Fleck[] = [];
  const chips: Chip[] = [];
  let tossedThisAbsence = false;
  let wary = 0; // how long a pointer has hovered close, s
  const swashes: Swash[] = [];
  let nextCrest = 3.2;
  let crestN = 0;
  /** wet sand left by the swash: per column band, a reach and the time it was wetted */
  const wet: { reach: number; t: number; seed: number }[] = [];
  let pointer: { x: number; y: number } | null = null;
  let pv = 0; // the pointer's speed, px/s, smoothed
  let lastVel: [number, number] | null = null;
  let alarmFrom: number | null = null;
  let lastPtr: { x: number; y: number; t: number } | null = null;
  let tapAt: number | null = null;
  let box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  let stillKey = '';
  let lastT = 0;
  let lastSt: LayerState | null = null;

  const fwd = (yaw: number): [number, number] => [Math.cos(yaw), Math.sin(yaw)];
  const lat = (yaw: number): [number, number] => [Math.sin(yaw), -Math.cos(yaw)]; // the bird's left, on the ground
  /** where a foot wants to stand under the hip (side +1 its left) */
  const homeOf = (side: number, x = P.x, z = P.z, yaw = P.yaw): V3 => {
    const [fx, fz] = fwd(yaw);
    const [lx, lz] = lat(yaw);
    return [x + fx * 0.6 + lx * side * HIP_W, 0, z + fz * 0.6 + lz * side * HIP_W];
  };
  const footYaw = (side: number, yaw = P.yaw) => yaw + side * 0.17; // toes turned in a little
  const plantFeet = () => {
    [1, -1].forEach((s, i) => {
      P.feet[i] = { p: homeOf(s), yaw: footYaw(s), curl: 0 };
      swing[i].on = false;
    });
  };
  /** turn the shortest way that does not face away from the viewer */
  const turnDiff = (from: number, to: number) => {
    let d = wrapPi(to - from);
    const mid = from + d / 2;
    if (Math.sin(mid) < -0.35 && Math.abs(d) > 0.8) d = d - Math.sign(d) * TAU;
    return d;
  };

  const startAct = (name0: Act) => {
    // a stretched wing reaches 4.7 cm below the ground line on the screen: only stretched where that stays above the
    // gutter (standing nearer the viewer, it preens instead)
    const name: Act = name0 === 'stretch' && P.z > groundZMax(view.S, 4.7) ? 'preen' : name0;
    act = { name, t: 0 };
    if (name === 'look') lookSide = Math.random() < 0.5 ? 1 : -1;
  };
  const log: { t: number; from: string; to: string; why: string }[] = [];
  let why = '';
  // the cameo (see the head of this file and _gull-flight.ts): its phase, logged with the modes
  const cameoStrip = o.cameo?.strip ?? null;
  const fogGap = o.cameo?.fog ?? null;
  let cameoPhase: CameoPhase = cameoStrip && !dbgMode && !manual ? 'wait' : 'done';
  /** st.now (ms) since when the cameo strip has been in view, or -1 */
  let cameoSince = -1;
  /** on the cameo strip, what it does after landing (then it settles) */
  let cameoActs: Act[] = [];
  let cameoSettle = false;
  const setPhase = (p: CameoPhase, w: string) => {
    log.push({ t: Math.round(clock * 100) / 100, from: `cameo:${cameoPhase}`, to: `cameo:${p}`, why: w });
    if (log.length > 400) log.shift();
    cameoPhase = p;
    if (p !== 'on') {
      cameoActs = [];
      cameoSettle = false;
    }
    // gone from the cameo strip: it is plain sand again (its tracks stay drawn until it is off screen)
    if (p === 'over' && at !== slot) release(at);
  };
  const setMode = (m: Mode, forced = false) => {
    if (m === mode) return;
    if (import.meta.env.DEV && !forced && !dbgMode && !EDGES[mode].includes(m)) console.warn(`gull: unlisted transition ${mode} -> ${m} (${why})`);
    if (m === 'fly') depPlanned = false;
    if (m === 'land') touchedDown = false;
    log.push({ t: Math.round(clock * 100) / 100, from: mode, to: m, why });
    if (log.length > 400) log.shift();
    // leaving the cameo strip, for whatever reason (the fog, a click, a chase): the cameo is over
    if (m === 'run' && cameoPhase === 'on') setPhase('over', why ? `took off (${why})` : 'took off');
    why = '';
    if (mode === 'sit' || mode === 'settle') {
      // the hollow stays in the sand when it gets up
      hollows.push({ x: P.x, z: P.z, t: clock, gone: 0 });
      if (hollows.length > 4) hollows.shift();
    }
    mode = m;
    modeT = 0;
    if (m === 'rise' || m === 'land') act = null;
    if (m === 'stand') nextAct = clock + 0.4;
  };
  const goTo = (x: number, z: number) => {
    target = { x: Math.min(maxX(), Math.max(minX(), x)), z: Math.min(zMax(), Math.max(-14, z)) };
  };
  const fleeFrom = (px: number) => {
    const gx = P.x * view.S;
    let dir = gx >= px ? 1 : -1;
    const room = dir > 0 ? maxX() - P.x : P.x - minX();
    if (room < 40 && mode !== 'sit' && mode !== 'rise') {
      // cornered at the end of the strip: it would rather fly than walk back past the hand
      flightMine = true;
      takeOff(px);
      return;
    }
    if (room < 40) dir = -dir;
    const dist = 70 + Math.random() * 60;
    goTo(P.x + dir * dist, lerp(-10, 14, Math.random()));
  };
  const takeOff = (awayFromPx: number | null) => {
    if (mode === 'sit' || mode === 'settle' || mode === 'scrape') {
      P.tuck = 0.4;
      P.bodyY = Math.max(P.bodyY, 9);
      plantFeet();
    }
    let dir = awayFromPx === null ? (Math.cos(P.yaw) >= 0 ? 1 : -1) : P.x * view.S >= awayFromPx ? 1 : -1;
    // it leaves by the right; with little room to its left it takes off that way, past the pointer
    if (dir < 0 && P.x * view.S - cl < 380) dir = 1;
    yawGoal = dir > 0 ? 0 : Math.PI;
    setMode('run');
  };

  // ---- pointer, touch and keys ----
  /** input counts on the bird's strip only (and not on the cameo strip once he has left it for good) */
  const strips = cameoStrip ? [slot, cameoStrip] : [slot];
  const live = (el: EventTarget | null) => el === at && !(at !== slot && cameoPhase !== 'on');
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' || !live(e.currentTarget)) return;
    const r = cv.getBoundingClientRect();
    tapAt = e.clientX - r.left;
    tapY = e.clientY - r.top;
  };
  for (const el of strips) el.addEventListener('pointerdown', onDown);
  let tapY = 0;
  /** A few chips, tossed from (px, py) in canvas px: they arc out and land on the sand near there. `mine`: the
   *  visitor's own toss (heard: sound/scenes/australia.ts), not the ghost's. */
  const toss = (px: number, py: number, mine = false) => {
    const n = 5 + Math.floor(Math.random() * 3);
    const x0 = Math.min(maxX() - 4, Math.max(minX() + 4, cm(px)));
    // the height they start from: the pointer's height above the ground line, in cm (at the middle depth)
    const y0 = 8;
    for (let i = 0; i < n; i++) {
      // the depth that puts the grain under the pointer on the ground
      const zg = (py - view.gy) / (view.S * Math.sin(ALPHA));
      const z = Math.min(zMax() - 1.5, Math.max(-12, zg)) + (Math.random() - 0.5) * 3;
      // a small scatter that lands where the pointer is
      chips.push({ p: [x0 + (Math.random() - 0.5) * 4, y0, z - 2], v: [(Math.random() - 0.5) * 22, 10 + Math.random() * 20, (Math.random() - 0.5) * 8], rot: Math.random() * TAU, spin: (Math.random() - 0.5) * 18, landed: false, bounced: false, eaten: false, seed: Math.random() * 100, mine });
    }
    if (chips.length > 14) chips.splice(0, chips.length - 14);
    calm = 6;
    chipCalmUntil = clock + 6; // the hand that tosses chips is not a threat
    tosses++;
    const fx = seedEffect(mode);
    if (fx.shortenAway) awayFor = Math.min(awayFor, modeT + awayTime(true, 0));
    // seed the visitor threw while it is gone brings it back to them: its landing is heard, and its call as it comes in
    if (fx.shortenAway && mine) flightMine = seedCall = true;
    if (fx.mode) setMode(fx.mode);
    if (fx.foraging) foraging = true;
  };
  let foraging = false;
  let ateThisPeck = false;
  let chipCalmUntil = 0;
  let tosses = 0;
  let wasInStrip = false;
  let eyed = false;
  const doSomething = () => {
    if (mode === 'away' || mode === 'fly') {
      toss(lerp(cl, cr, 0.4 + 0.3 * Math.random()), EXT + H * 0.2);
      return;
    }
    if (mode === 'sit') {
      setMode('rise');
      nextAct = clock + 1.0;
      queued = 'call';
    } else if (mode === 'stand') {
      const acts: Act[] = ['call', 'preen', 'stretch', 'peck', 'look'];
      startAct(acts[(kbN++ % acts.length + acts.length) % acts.length]);
    } else if (mode === 'walk') queued = 'look';
  };
  let kbN = 0;
  let queued: Act | null = null;
  /** a few chips just in front of the bird (or mid-strip while it is gone) */
  const tossNear = () => {
    if (mode === 'away' || mode === 'fly' || P.x * view.S > W) {
      toss(lerp(cl, cr, 0.35 + 0.3 * Math.random()), EXT + H * 0.3, true);
      return;
    }
    const q = project(view, [P.x + Math.cos(P.yaw) * 26, 0, P.z]);
    toss(Math.min(cr - 20, Math.max(cl + 20, q[0])), EXT + H * 0.25, true);
  };
  // every click, tap and Enter or Space on the strip tosses a few chips, in any state
  const onKey = (e: KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && live(e.currentTarget)) {
      e.preventDefault();
      why = 'key';
      tossNear();
    }
  };
  for (const el of strips) el.addEventListener('keydown', onKey);
  /** on the bird (its drawn box, with a little margin) */
  const onBird = (x: number, y: number) => mode !== 'away' && mode !== 'fly' && x >= box.x0 - 8 && x <= box.x1 + 8 && y >= box.y0 - 8 && y <= box.y1 + 8;
  /** click the bird: alarm, a short run, and off; click the sand: seed lands there */
  const press = (x: number, y: number, how: string) => {
    if (onBird(x, y)) {
      why = `${how}-bird`;
      const next = pressBird(mode, touchedDown);
      if (next) {
        alarmFrom = x - 1;
        if (how !== 'ghost') flightMine = true;
        setMode(next);
      }
      return;
    }
    why = how;
    toss(x, y, how !== 'ghost');
  };
  const onClick = (e: MouseEvent) => {
    if ((e as PointerEvent).pointerType === 'touch' || !live(e.currentTarget)) return;
    const r = cv.getBoundingClientRect();
    press(e.clientX - r.left, e.clientY - r.top, 'click');
  };
  for (const el of strips) el.addEventListener('click', onClick);

  // The ghost pointer (components/room/ghost.ts), once: the first time the bird's own strip is whole in the window
  // with the bird on the ground and the page at rest, a faint pointer comes up from below and clicks the sand a little
  // in front of it, so a few chips land there and the bird comes to them, as for the visitor's own click ("Click the
  // sand to feed the gull"). It does not chase the bird (the bird reads the room's own pointer, which the ghost is
  // not). Nothing is shown to a visitor who has already tossed seed, and not on the cameo strip.
  ghost({
    name: 'gull',
    el: slot,
    frame: cv,
    where: () => {
      if (o.forceStill || tosses > 0 || at !== slot || mode === 'away' || mode === 'fly' || mode === 'run' || W < 1 || innerWidth < 768) return null;
      const r = cv.getBoundingClientRect();
      const top = r.top + EXT;
      const foot = r.top + BOT;
      if (top < 0.12 * innerHeight || foot > 0.9 * innerHeight) return null;
      const q = project(view, [P.x + Math.cos(P.yaw) * 40, 0, P.z]);
      const x = r.left + Math.min(cr - 40, Math.max(cl + 40, q[0]));
      const y = top + H * 0.32;
      const pts: [number, number][] = [[x + 300, y + 220], [x + 90, y + 60], [x, y]];
      // up from below the strip, a breath over the sand, the click, the chips landing and the bird turning to them
      return rest(rest([{ x: pts[0][0], y: pts[0][1], ms: 0 }, ...glide(pts, 300, 1000)], 1700), 3200, true);
    },
    move: () => {},
    press: (x, y) => {
      const r = cv.getBoundingClientRect();
      press(x - r.left, y - r.top, 'ghost');
    },
  });

  // ---- the swash ----
  const crest = (t: number) => {
    // a crest every period; about one in three runs far enough up to reach the strip
    while (t > nextCrest) {
      crestN++;
      const h = hash(crestN * 7.31 + 2);
      if (h < 0.36 || dbgMode === 'swash') swashes.push({ t0: nextCrest, reach: 0.18 + 0.3 * hash(crestN * 3.7), seed: crestN });
      nextCrest += o.periodS;
    }
  };
  const UP = 2.4;
  const HOLD = 0.5;
  const BACK = 2.3;
  /** the sheet's leading edge at time t: share of the strip's height up from its foot */
  const swashFront = (s: Swash, t: number) => {
    const u = t - s.t0;
    if (u < 0) return 0;
    if (u < UP) return s.reach * (1 - Math.pow(1 - u / UP, 2.2));
    if (u < UP + HOLD) return s.reach;
    if (u < UP + HOLD + BACK) return s.reach * (1 - smooth((u - UP - HOLD) / BACK));
    return 0;
  };
  /** the shore-parallel wobble of the sheet's edge, px */
  const lobe = (x: number, seed: number, t: number) => 6 * Math.sin(x * 0.011 + seed * 1.7) + 4 * Math.sin(x * 0.029 + seed * 3.1 + t * 0.2) + 2.5 * Math.sin(x * 0.071 + seed);

  // ---- one step of the simulation ----
  const sim = (st: LayerState, dt: number, still: boolean) => {
    const t = clock;
    if (!placed) {
      placed = true;
      const u = dbgMode === 'walk' && dbgArg ? Number(dbgArg) : 0.62;
      P.x = lerp(minX(), maxX(), Number.isFinite(u) ? u : 0.62);
      P.z = -3;
      P.yaw = 0;
      yawGoal = 0;
      plantFeet();
      target = { x: P.x, z: P.z };
      if (still || dbgMode === 'sit' || !dbgMode) {
        // the trail it came in by: a short line of prints from the left
        for (let i = 9; i >= 1; i--) {
          const side = i % 2 ? 1 : -1;
          const [lx, lz] = lat(0);
          prints.push({ x: P.x - 27 - i * 7.6, z: P.z + 0.6 * Math.sin(i * 0.7) + lz * side * HIP_W, yaw: footYaw(side, 0), t: -100 + i, gone: 0 });
          void lx;
        }
      }
      if (dbgMode && !['sit', 'swash'].includes(dbgMode)) {
        P.tuck = 0;
        P.hollow = 0;
        P.bodyY = STAND_Y;
        P.neck = 0.55;
        mode = 'stand';
      }
      if (dbgMode === 'fly') {
        mode = 'fly';
        P.bodyY = 30;
        P.tuck = 1;
      }
    }
    if (still) return;

    // the pointer, in canvas px
    const r = cv.getBoundingClientRect();
    const ptr = st.pointer ? { x: st.pointer.x - r.left, y: st.pointer.y - r.top } : null;
    // the pointer's own speed is measured on the screen, not against the strip: scrolling the page under a still
    // pointer is not a hand moving at the bird
    const raw = st.pointer;
    if (raw && lastPtr && t > lastPtr.t) {
      const ddt = Math.max(1 / 120, t - lastPtr.t);
      const sp = Math.hypot(raw.x - lastPtr.x, raw.y - lastPtr.y) / ddt;
      pv = approach(pv, sp, dt, 0.08);
      const vx = (raw.x - lastPtr.x) / ddt;
      const vy = (raw.y - lastPtr.y) / ddt;
      lastVel = lastVel ? [approach(lastVel[0], vx, dt, 0.08), approach(lastVel[1], vy, dt, 0.08)] : [vx, vy];
    } else if (!ptr) pv = approach(pv, 0, dt, 0.2);
    lastPtr = raw ? { x: raw.x, y: raw.y, t } : null;
    pointer = ptr;
    const g = project(view, [P.x, P.bodyY, P.z]);
    const near = ptr && ptr.y > EXT - 140 && ptr.y < BOT + 120 ? Math.hypot(ptr.x - g[0], (ptr.y - g[1]) * 1.3) : Infinity;
    const grounded = mode !== 'fly' && mode !== 'away' && mode !== 'land' && mode !== 'run' && mode !== 'alarm';
    calm += dt;
    // the pointer's velocity, px/s, and whether it is coming straight at the bird
    const vel = ptr && lastVel ? lastVel : [0, 0];
    const toward = ptr && pv > 1 ? ((g[0] - ptr.x) * vel[0] + (g[1] - ptr.y) * vel[1]) / (Math.hypot(g[0] - ptr.x, g[1] - ptr.y) * Math.hypot(vel[0], vel[1]) + 1e-6) : 0;
    const inStrip = !!ptr && ptr.y > EXT - 10 && ptr.y < BOT + 10 && ptr.x > cl - 10 && ptr.x < cr + 10;
    if (!dbgMode && mode === 'away' && at === slot && inStrip && !wasInStrip && !tossedThisAbsence && ptr) {
      // back into the strip while it is gone: a few chips, to bring it back
      tossedThisAbsence = true;
      why = 'reentry';
      toss(ptr.x, ptr.y, true);
    }
    wasInStrip = inStrip;
    if (!dbgMode && grounded) {
      if (near < 140 && pv > 1100 && toward > 0.6 && (clock <= chipCalmUntil || mode === 'forage')) {
        // a swipe while it trusts the hand (chips just thrown, or eating): a flinch, wings half up, and it stays
        if (act?.name !== 'flinch') startAct('flinch');
      } else if (near < 140 && pv > 1100 && toward > 0.6 && clock > chipCalmUntil && mode !== 'forage') {
        // a fast swipe straight at it: alarm, then off
        alarmFrom = ptr!.x;
        why = 'swipe';
        flightMine = true;
        setMode('alarm');
        calm = 0;
        wary = 0;
      } else if (near < 170 && ptr && (pv > 15 || wary > 0) && mode === 'forage') {
        // eating, it only glances up at the hand between mouthfuls
        if (!eyed && act?.name !== 'eat') {
          eyed = true;
          startAct('eye');
        }
        wary += dt;
      } else if (near < 170 && ptr && (pv > 15 || wary > 0) && mode !== 'forage') {
        // ordinary hovering is safe: it stands, looks at you, sidesteps, and if you stay close, walks off a little
        calm = 0;
        wary += dt;
        if (mode === 'sit' || mode === 'settle' || mode === 'scrape') {
          why = 'hover';
          setMode('rise');
          target = { x: P.x, z: P.z };
          queued = 'eye';
        } else if ((mode === 'walk' || mode === 'stand') && !eyed && act?.name !== 'eat') {
          // the first answer to a hand nearby: it turns and looks at you (interrupting whatever it was doing)
          eyed = true;
          startAct('eye');
        } else if (mode === 'stand' && wary > 1.4 && near < 120) {
          const dir = g[0] >= ptr.x ? 1 : -1;
          const room = dir > 0 ? maxX() - P.x : P.x - minX();
          goTo(P.x + (room > 30 ? dir : -dir) * (28 + 22 * Math.random()), P.z + (Math.random() - 0.5) * 10);
          act = null;
          setMode('walk');
          wary = 0.6;
        }
      } else {
        wary = Math.max(0, wary - dt);
        if (wary === 0 && (!ptr || near > 220)) eyed = false;
      }
      if (tapAt !== null) {
        press(tapAt, tapY, 'tap');
        tapAt = null;
      }
    } else if (tapAt !== null) {
      press(tapAt, tapY, 'tap');
      tapAt = null;
    }
    // chips: they arc, land with a small bounce and lie there
    for (const c of chips) {
      if (c.landed || c.eaten) continue;
      c.v[1] -= 380 * dt;
      c.p = [c.p[0] + c.v[0] * dt, c.p[1] + c.v[1] * dt, c.p[2] + c.v[2] * dt];
      c.rot += c.spin * dt;
      if (c.p[1] <= 0.3) {
        // the visitor's corn is heard landing: a tick at the first touch, a lighter one where it settles after a bounce
        if (c.mine && !dbgMode) cue('gull-chip', { x: r.left + project(view, c.p)[0], v: -c.v[1], again: c.bounced, t0: performance.now() });
        if (!c.bounced && c.v[1] < -40) {
          c.bounced = true;
          c.p[1] = 0.3;
          c.v = [c.v[0] * 0.35, -c.v[1] * 0.28, c.v[2] * 0.35];
          c.spin *= 0.4;
        } else {
          c.p[1] = 0.3;
          c.landed = true;
        }
      }
      c.p[0] = Math.min(maxX() + 10, Math.max(minX() - 10, c.p[0]));
    }
    // a chip on the sand and the bird on the ground: it goes for it
    const food = chips.filter((c) => c.landed && !c.eaten);
    if (!dbgMode && wantsForage(mode, food.length > 0, settleAfter, foraging)) {
      why = why || 'seed';
      setMode('forage');
    }
    // ---- the modes ----
    modeT += dt;
    let wantY = STAND_Y;
    let wantTuck = 0;
    let wantHollow = 0;
    let wantNeck = calm < 3 ? 0.8 : 0.55;
    let wantPitch = 0;
    let wantV = 0;
    let wantSpread = 0;
    let wantDih = 0.15;
    let wantHand = 0;
    let flap = 0;
    switch (mode) {
      case 'sit': {
        wantY = SIT_Y;
        wantTuck = 1;
        wantHollow = 1;
        wantNeck = 0.08;
        wantPitch = 0.07;
        if (dbgMode === 'sit') break;
        // never frozen: a glance back, a shuffle, every few seconds
        if (!act && t > nextAct) {
          startAct(hash(t * 3.1) < 0.5 ? 'shuffle' : 'look');
          nextAct = t + 5 + 4 * hash(t * 1.7);
        }
        // left long enough, it may get up and go somewhere else: only now and then
        if (modeT > 40 && hash(Math.floor(t / 10) * 1.3) < 0.08) {
          setMode('rise');
          goTo(lerp(minX(), maxX(), hash(t)), lerp(-8, 12, hash(t * 2)));
        }
        break;
      }
      case 'rise': {
        wantY = STAND_Y;
        wantTuck = 0;
        wantNeck = 0.75;
        if (P.tuck > 0.85) plantFeet();
        if (modeT > TIMED.rise) setMode(Math.abs(target.x - P.x) > 8 ? 'walk' : 'stand');
        break;
      }
      case 'stand': {
        if (dbgMode === 'walk') {
          goTo(P.x < (minX() + maxX()) / 2 ? maxX() : minX(), P.z);
          setMode('walk');
          break;
        }
        if (dbgMode && ['call', 'preen', 'stretch', 'peck', 'look'].includes(dbgMode)) {
          if (!act && t > nextAct) startAct(dbgMode as Act);
          break;
        }
        if (dbgMode === 'takeoff' && modeT > 1.5) takeOff(null);
        if (dbgMode === 'scrape' && modeT > 1) setMode('scrape');
        if (dbgMode === 'land' && modeT > 2) {
          setMode('away');
          awayFor = 0.5;
        }
        if (queued && !act) {
          startAct(queued);
          queued = null;
        }
        if (cameoSettle && !act && t > nextAct && !dbgMode && calm > 3) {
          // the cameo, after its look round and its preen: a few steps to a spot of its own, a hollow, and it settles
          cameoSettle = false;
          const span = maxX() - minX();
          goTo(P.x + (P.x > (minX() + maxX()) / 2 ? -1 : 1) * span * (0.05 + 0.05 * hash(t)), lerp(-4, 8, hash(t * 0.91)));
          settleAfter = true;
          setMode('walk');
          break;
        }
        if (!act && t > nextAct && !dbgMode) {
          // first a look back where it came from (or at the pointer), then something of its own; on the cameo strip,
          // a look round and then a preen
          const r0 = hash(t * 1.7);
          const script = cameoActs.length && calm >= 4 ? cameoActs.shift()! : null;
          if (script && !cameoActs.length) cameoSettle = true;
          const pick: Act = script ?? (calm < 4 ? (wary > 0.2 ? 'eye' : 'look') : r0 < 0.24 ? 'peck' : r0 < 0.44 ? 'preen' : r0 < 0.6 ? 'stretch' : r0 < 0.78 ? 'call' : 'look');
          startAct(pick);
        }
        // left alone, it walks to a new spot to settle
        if (!dbgMode && calm > 11 && !act && modeT > 7 && !cameoSettle && !cameoActs.length) {
          const span = maxX() - minX();
          const nx = lerp(minX(), maxX(), 0.15 + 0.7 * hash(t * 0.37));
          goTo(Math.abs(nx - P.x) < span * 0.12 ? P.x + (P.x > (minX() + maxX()) / 2 ? -1 : 1) * span * 0.2 : nx, lerp(-6, 10, hash(t * 0.91)));
          settleAfter = true;
          setMode('walk');
        }
        break;
      }
      case 'walk': {
        const dx = target.x - P.x;
        const dz = target.z - P.z;
        const d = Math.hypot(dx, dz);
        if (d < 2.5) {
          if (settleAfter && !dbgMode) {
            settleAfter = false;
            setMode('scrape');
          } else {
            setMode('stand');
            nextAct = t + 0.35;
            if (!dbgMode) queued = queued ?? 'look';
          }
          break;
        }
        yawGoal = Math.atan2(dz, dx);
        if (act?.name === 'look' && speed > 4) act = null;
        const off = Math.abs(turnDiff(P.yaw, yawGoal));
        // turn on the spot first, stepping round; then walk
        wantV = off > 0.5 ? 0 : (calm < 2 ? HURRY_V : WALK_V) * smooth(d / 6) * (1 - off / 0.5);
        if (calm < 2) settleAfter = false;
        break;
      }
      case 'scrape': {
        // it lowers itself and kicks back with its feet, turning a little, to work a hollow
        wantY = lerp(STAND_Y, 8.6, smooth(modeT / 0.4));
        wantNeck = 0.3;
        wantPitch = -0.12 + 0.06 * Math.sin(modeT * 9);
        if (Math.random() < dt * 14) {
          const s = Math.random() < 0.5 ? 1 : -1;
          const [fx, fz] = fwd(P.yaw);
          const h = homeOf(s);
          for (let k = 0; k < 2; k++) flecks.push({ p: [h[0] - fx * 2, 0.4, h[2] - fz * 2], v: [-fx * (20 + Math.random() * 30) + (Math.random() - 0.5) * 12, 18 + Math.random() * 24, -fz * 20 + (Math.random() - 0.5) * 14], age: 0, life: 0.8 });
        }
        if (modeT > TIMED.scrape) setMode('settle');
        break;
      }
      case 'settle': {
        wantY = SIT_Y;
        wantTuck = 1;
        wantHollow = 1;
        wantNeck = 0.12;
        wantPitch = -0.04;
        if (modeT > TIMED.settle) setMode('sit');
        break;
      }
      case 'alarm': {
        // alarmed: a crouch, the head up on a stretched neck, a half-opened bill; then off
        wantY = STAND_Y - 1.8;
        wantNeck = 1;
        wantPitch = 0.12;
        if (modeT > TIMED.alarm) {
          takeOff(alarmFrom);
          alarmFrom = null;
        }
        break;
      }
      case 'run': {
        // two or three running steps with the wings opening and beating, then it lifts off
        wantV = RUN_V * smooth(modeT / 0.3);
        wantSpread = smooth((modeT - 0.08) / 0.2);
        flap = smooth((modeT - 0.15) / 0.15);
        wantDih = 0.1;
        wantNeck = 0.55;
        wantPitch = 0.08;
        if (modeT > TIMED.run) {
          setMode('fly');
          yawGoal = Math.cos(P.yaw) >= 0 ? 0 : Math.PI;
        }
        break;
      }
      case 'fly': {
        wantTuck = smooth((modeT - 0.25) / 0.5); // the legs trail, then tuck
        wantSpread = 1;
        flap = 1;
        wantNeck = 0.3;
        wantPitch = 0.04 + 0.1 * smooth(modeT / 0.6); // nose up a little into the climb
        if (dbgMode === 'fly') {
          wantY = 24;
          break;
        }
        wantY = Math.min(24, 14 + modeT * 18);
        wantV = FLY_V;
        // it climbs out the way it ran, up and away toward the sea (above the strip in the page), on the flight layer
        // (the path: below, after the move); a slight turn away from the viewer as it climbs, banking into it
        const dir = Math.cos(P.yaw) >= 0 ? 1 : -1;
        yawGoal = modeT > 0.25 ? (dir > 0 ? -0.3 : Math.PI + 0.3) : dir > 0 ? 0 : Math.PI;
        break;
      }
      case 'away': {
        wantY = 28;
        wantTuck = 1;
        wantSpread = 1;
        // it comes back only to a strip that is on the screen (off screen, it waits), and never to the cameo strip once
        // it has left it
        const stripOn = sOY + EXT < vh && sOY + BOT > 0;
        if (modeT > awayFor && stripOn && (at === slot || cameoPhase === 'on')) {
          setMode('land');
          const food2 = chips.filter((c) => c.landed && !c.eaten);
          const fx2 = food2.length ? food2.reduce((a2, c) => a2 + c.p[0], 0) / food2.length : lerp(minX() + 20, maxX() - 30, 0.25 + 0.6 * hash(t * 3.3));
          // it lands a little short of the chips, on the side it comes in from
          landX = Math.min(maxX(), Math.max(minX(), fx2 + (food2.length ? 22 : 0)));
          // the strip's own glide starts RETURN_CM out; on the screen it comes in from above the top edge, and the two
          // meet (returnWeight reaches 1) before the flare
          P.x = landX + RETURN_CM;
          const tz = food2.length ? Math.min(zMax(), food2[0].p[2]) : lerp(-4, Math.min(10, zMax()), hash(t));
          P.z = tz;
          P.bodyY = 30;
          P.yaw = Math.PI;
          yawGoal = Math.PI;
          speed = 95;
          P.tuck = 1;
          target = { x: landX, z: tz };
          brakeT = -1;
          landW = 0;
          planReturn(ret, sOX + bodyOnStrip(view, landX, STAND_Y, tz)[0], vw, vh, reachPx());
        }
        break;
      }
      case 'land': {
        // the glide in, descending; then wings raised, tail fanned, feet reaching; two braking beats; touch-down; the
        // wings fold and it shuffles them into place
        const dx = Math.abs(P.x - target.x);
        const k = clamp01(dx / 190);
        wantSpread = 1;
        if (P.bodyY > 0.5 + STAND_Y) {
          wantY = STAND_Y + (30 - STAND_Y) * Math.pow(k, 0.9);
          wantV = lerp(26, 95, smooth(k));
          wantTuck = dx < 60 ? 0 : 1;
          landReach = dx < 60 ? 1 : 0;
          wantDih = dx < 60 ? 1.15 : 0.12;
          wantHand = dx < 60 ? -0.5 : 0;
          wantPitch = dx < 60 ? 0.32 : 0.02;
          if (dx < 34 && brakeT < 0) brakeT = t;
          flap = brakeT >= 0 && t - brakeT < 0.62 ? 1 : 0;
          if (P.bodyY < STAND_Y + 1.2) {
            P.bodyY = STAND_Y;
            plantFeet();
            landedT = t;
            landReach = 0;
            touchedDown = true;
          }
        } else {
          wantY = STAND_Y;
          wantDih = 1.1;
          wantSpread = 1 - smooth((t - landedT - 0.3) / 0.55);
          wantHand = -0.4;
          wantV = Math.max(0, 22 - (t - landedT) * 30);
          if (t - landedT > TIMED.landFold) {
            flightMine = seedCall = false;
            setMode('stand');
            calm = 5;
            startAct('shuffle');
          }
        }
        break;
      }
      case 'forage': {
        // to the nearest chip at a trot, then eat it: a peck and a toss of the head to swallow
        const food2 = chips.filter((c) => c.landed && !c.eaten);
        if (!food2.length) {
          foraging = false;
          setMode('stand');
          calm = 6;
          break;
        }
        const hx = (c: Chip) => Math.hypot(c.p[0] - (P.x + Math.cos(P.yaw) * 9), c.p[2] - (P.z + Math.sin(P.yaw) * 9));
        const c0 = food2.reduce((a2, c) => (hx(c) < hx(a2) ? c : a2));
        const d = hx(c0);
        if (act?.name === 'eat') {
          // one grain a peck: taken into the bill as the head comes down; then lifted and swallowed
          if (act.t > ACT_DUR.eat * 0.42 && !ateThisPeck && d < 6) {
            c0.eaten = true;
            ateThisPeck = true;
            // the bill in the sand, taking a grain the visitor threw (the ghost's seed is eaten in silence)
            if (c0.mine && !dbgMode) cue('gull-peck', { x: r.left + project(view, c0.p)[0], t0: performance.now() });
          }
          break;
        }
        if (d < 3.5) {
          ateThisPeck = false;
          startAct('eat');
          break;
        }
        // aim so that the bill, not the feet, arrives at the chip
        yawGoal = Math.atan2(c0.p[2] - P.z, c0.p[0] - P.x);
        const off = Math.abs(turnDiff(P.yaw, yawGoal));
        wantV = off > 0.5 ? 0 : HURRY_V * 1.15 * smooth(d / 5) * (1 - off / 0.5);
        wantNeck = 0.7;
        break;
      }
    }

    // ---- acts, overlaid on the pose ----
    let flinchK = 0;
    let aNeck = 0;
    let aNeckFwd = 0;
    let aHeadYaw = 0;
    let aHeadPitch = 0;
    let aBill = 0;
    let aPreen = 0;
    let aStretch = 0;
    let aPitch = 0;
    let aRoll = 0;
    if (act) {
      act.t += dt;
      const u = act.t / ACT_DUR[act.name];
      if (u >= 1) {
        act = null;
        // (the cameo's look, preen and settling follow one another with shorter pauses)
        nextAct = t + (cameoActs.length || cameoSettle ? 0.6 + 0.5 * hash(t * 1.9) : 2.2 + 3.5 * hash(t * 1.9));
      } else {
        switch (act.name) {
          case 'peck': {
            const k = win(u, 0.18, 0.62, 0.14);
            aNeckFwd = k;
            aHeadPitch = -1.25 * k;
            aPitch = -0.5 * k;
            aBill = 0.25 * win(u, 0.38, 0.5, 0.05);
            break;
          }
          case 'preen': {
            aPreen = win(u, 0.1, 0.86, 0.14);
            aBill = 0.15 * aPreen * (0.5 + 0.5 * Math.sin(act.t * 18));
            aRoll = 0.04 * aPreen;
            break;
          }
          case 'stretch': {
            aStretch = win(u, 0.1, 0.82, 0.18);
            aPitch = -0.08 * aStretch;
            break;
          }
          case 'call': {
            // forward and down, the bill opening; then thrown up, the bill wide, in yelps
            const down = win(u, 0.04, 0.36, 0.1);
            const up = win(u, 0.36, 0.9, 0.08);
            aNeckFwd = down;
            aHeadPitch = -0.35 * down + 0.95 * up;
            aNeck = 0.4 * up;
            aPitch = -0.12 * down + 0.08 * up;
            aBill = 0.55 * down + up * (0.45 + 0.45 * Math.abs(Math.sin(act.t * 8.5)));
            break;
          }
          case 'look': {
            const k = win(u, 0.08, 0.8, 0.16);
            // back over its shoulder: toward the side of the strip it came from
            aHeadYaw = 2.3 * k * lookSide;
            aNeck = 0.15 * k;
            break;
          }
          case 'eye': {
            // it turns its head and looks at you
            const k = win(u, 0.06, 0.88, 0.14);
            aHeadYaw = Math.max(-1.35, Math.min(1.35, wrapPi(P.yaw - Math.PI / 2))) * 0.9 * k;
            aNeck = 0.25 * k;
            aHeadPitch = 0.08 * k;
            break;
          }
          case 'eat': {
            // the peck, then the head tossed up to swallow
            const down = win(u, 0.08, 0.45, 0.1);
            const up = win(u, 0.5, 0.86, 0.08);
            // all the way down: the body tips forward, the neck reaches out and down, the bill to the sand
            aNeckFwd = down;
            aHeadPitch = -1.25 * down + 0.85 * up;
            aPitch = -0.5 * down + 0.08 * up;
            aNeck = 0.4 * up;
            aBill = 0.35 * win(u, 0.3, 0.46, 0.04) + 0.3 * win(u, 0.56, 0.72, 0.05);
            break;
          }
          case 'flinch': {
            // a start: a dip and a half-raise of the wings, the head up
            const k = win(u, 0.0, 0.75, 0.12);
            aPitch = 0.1 * k;
            aNeck = 0.35 * k;
            flinchK = k;
            break;
          }
          case 'shuffle':
            aRoll = 0.08 * Math.sin(act.t * 14) * win(u, 0, 1, 0.2);
            break;
        }
      }
    }
    // small life while sitting: blinks, glances, a shuffle now and then
    if (t > nextBlink) {
      blinkT = t;
      nextBlink = t + 2.4 + 4 * hash(t * 0.7);
    }
    const bu = blinkT >= 0 ? (t - blinkT) / 0.22 : 2;
    P.blink = bu < 1 ? Math.sin(bu * Math.PI) : 0;
    if (t > nextGlance) {
      headGoal = mode === 'sit' ? lerp(-0.55, 0.85, hash(t * 1.3)) : lerp(-0.35, 0.35, hash(t * 1.3));
      nextGlance = t + 2.6 + 4 * hash(t * 2.1);
    }
    if (mode === 'sit' && !act && modeT > 4 && hash(Math.floor(t / 2) + 0.5) < 0.04 && !dbgMode) startAct('shuffle');

    // ---- move ----
    const k1 = (tau: number) => 1 - Math.exp(-dt / tau);
    speed = approach(speed, wantV, dt, mode === 'fly' || mode === 'land' ? 0.6 : 0.18);
    const yd = turnDiff(P.yaw, yawGoal);
    const turnRate = mode === 'fly' ? 2.6 : 3.2;
    const turnStep = Math.sign(yd) * Math.min(Math.abs(yd), turnRate * dt * smooth(Math.abs(yd) / 0.4 + 0.15));
    const grounded2 = mode !== 'fly' && mode !== 'away' && !(mode === 'land' && P.bodyY > STAND_Y + 0.5) && mode !== 'sit';
    if (mode !== 'sit' && mode !== 'settle' && mode !== 'scrape' && mode !== 'away') P.yaw += turnStep;
    const [fx, fz] = fwd(P.yaw);
    if (mode !== 'away') {
      P.x += fx * speed * dt;
      P.z = Math.max(mode === 'fly' || mode === 'run' ? -26 : -70, P.z + fz * speed * dt);
    }
    // in flight, a bank into the turn
    const bank = mode === 'fly' || mode === 'land' ? -turnStep / Math.max(dt, 1e-3) * 0.25 : 0;

    // ---- the pose's parameters follow their targets ----
    P.bodyY = mode === 'land' && P.bodyY > STAND_Y + 0.5 ? approach(P.bodyY, wantY, dt, 0.35) : approach(P.bodyY, wantY, dt, mode === 'rise' ? 0.16 : mode === 'fly' ? 0.4 : 0.22);
    P.tuck = approach(P.tuck, wantTuck, dt, mode === 'rise' || mode === 'run' ? 0.12 : 0.2);
    P.hollow = approach(P.hollow, wantHollow, dt, wantHollow ? 0.5 : 0.18);
    P.neck = approach(P.neck, clamp01(wantNeck + aNeck), dt, 0.25);
    P.neckFwd = approach(P.neckFwd, aNeckFwd, dt, 0.1);
    P.pitch = approach(P.pitch, wantPitch + aPitch, dt, 0.15);
    P.headPitch = approach(P.headPitch, (mode === 'sit' ? 0.06 : 0) + aHeadPitch, dt, 0.09);
    P.bill = approach(P.bill, clamp01(aBill), dt, 0.05);
    P.preen = approach(P.preen, aPreen, dt, 0.12);
    const looking = act?.name === 'look' || act?.name === 'eye';
    const hg = looking ? aHeadYaw : headGoal * (mode === 'walk' || mode === 'run' || mode === 'forage' || mode === 'alarm' ? 0.2 : 1);
    P.headYaw = approach(P.headYaw, hg, dt, looking ? 0.2 : 0.3);
    P.headRoll = approach(P.headRoll, mode === 'sit' ? 0.06 : 0, dt, 0.4);
    // wings
    const ph0 = flapPh;
    if (flap > 0) flapPh += dt * (mode === 'run' ? 4.2 : 3.3) * TAU * (0.4 + 0.6 * flap);
    // a wingbeat heard as each downstroke begins (the wing at its highest), while it flies from the visitor's hand
    // (their click or swipe sent it, or their seed brought it back) and on the screen; its own flights (the cameo's
    // arrival, its leaving under the fog) are silent
    const top = (ph: number) => Math.floor((ph - Math.PI / 2 - 0.25) / TAU);
    if (flap > 0.3 && flightMine && !dbgMode && top(flapPh) > top(ph0) && fa.x > -60 && fa.x < vw + 60 && fa.y > -60 && fa.y < vh + 60) {
      cue('gull-wing', { x: fa.x, k: Math.min(1, fa.k), hard: mode === 'run' || mode === 'land' || (mode === 'fly' && modeT < 0.8) ? 1 : 0, t0: performance.now() });
    }
    // (November 6, 2026; Jack: "a little caw maybe as it comes back in when you throw more grain") once a return the
    // visitor's seed brought on, its call as its glide comes into the window (`fa` is last frame's: a moment into the
    // glide, so it is the glide's)
    if (mode !== 'land') cawed = false;
    else if (seedCall && !cawed && !dbgMode && modeT > 0.1 && fa.x > 0 && fa.x < vw && fa.y > 0 && fa.y < vh) {
      cawed = true;
      cue('gull-caw', { x: fa.x, k: Math.min(1, fa.k), t0: performance.now() });
    }
    const beat = Math.sin(flapPh);
    for (let i = 0; i < 2; i++) {
      const w = P.wings[i];
      const upstroke = flap > 0 ? Math.max(0, Math.cos(flapPh)) : 0; // the wing rising: the hand folds in a little
      w.spread = approach(w.spread, Math.max(wantSpread * (1 - 0.22 * upstroke * flap), 0.45 * flinchK), dt, wantSpread > w.spread ? 0.08 : 0.22);
      const dih = wantDih + flap * (0.6 * beat + 0.28) + 0.9 * flinchK;
      w.dihedral = approach(w.dihedral, dih, dt, flap > 0 ? 0.03 : 0.15);
      w.hand = approach(w.hand, wantHand + flap * (upstroke > 0 ? -0.35 * upstroke : 0.12 * beat), dt, flap > 0 ? 0.04 : 0.15);
      // the upstroke: the wrist leads, the primaries fold back
      w.sweep = approach(w.sweep ?? 0, flap * 0.95 * upstroke, dt, 0.05);
      // the stretch: the wing on the viewer's side
      const nearSide = Math.sin(P.yaw) * (i === 0 ? 1 : -1) < 0 ? 1 : 0;
      const sideK = Math.cos(P.yaw) >= 0 ? (i === 1 ? 1 : 0) : i === 0 ? 1 : 0;
      void nearSide;
      w.stretch = approach(w.stretch, aStretch * sideK, dt, 0.14);
    }
    P.tail = approach(P.tail, aStretch * 1.2 + (mode === 'land' ? 2.2 : 0), dt, 0.2);

    // ---- feet: planted, stepping when the body has moved on (or turned) ----
    if (grounded2 && P.tuck < 0.6) {
      const [vx, vz] = [fx * speed, fz * speed];
      const dur = Math.max(0.17, 0.3 - speed * 0.0022);
      for (let i = 0; i < 2; i++) {
        const sw = swing[i];
        if (sw.on) {
          sw.t += dt;
          const u = clamp01(sw.t / sw.dur);
          const e = smooth(u);
          const p: V3 = [lerp(sw.from[0], sw.to[0], e), 1.9 * Math.sin(u * Math.PI) * (1 + speed / 60), lerp(sw.from[2], sw.to[2], e)];
          P.feet[i] = { p, yaw: lerp(sw.yaw0, sw.yaw1, e), curl: Math.sin(u * Math.PI) * 0.9 };
          if (u >= 1) {
            sw.on = false;
            P.feet[i] = { p: [sw.to[0], 0, sw.to[2]], yaw: sw.yaw1, curl: 0 };
            if (mode === 'walk' || mode === 'stand' || mode === 'land' || mode === 'run' || mode === 'rise') {
              prints.push({ x: sw.to[0], z: sw.to[2], yaw: sw.yaw1, t, gone: 0 });
              if (prints.length > 90) prints.shift();
            }
          }
        }
      }
      const other = (i: number) => swing[1 - i];
      // whichever foot is furthest from where it should be steps next, never both at once
      const need = [0, 1].map((i) => {
        const s = i === 0 ? 1 : -1;
        const home = homeOf(s, P.x + vx * dur * 0.9, P.z + vz * dur * 0.9);
        const f = P.feet[i].p;
        const dy = Math.abs(wrapPi(P.feet[i].yaw - footYaw(s)));
        return { i, s, home, d: Math.hypot(f[0] - home[0], f[2] - home[2]) + dy * 4 };
      });
      need.sort((a, b) => b.d - a.d);
      const thr = speed > 1 ? 1.2 : 1.6;
      for (const n of need) {
        if (swing[n.i].on || other(n.i).on) continue;
        if (n.d < thr) continue;
        if (speed > 1 && n.i === lastFoot && need.find((m) => m.i !== n.i)!.d > thr * 0.5) continue;
        swing[n.i] = { on: true, t: 0, dur, from: [...P.feet[n.i].p] as V3, to: n.home, yaw0: P.feet[n.i].yaw, yaw1: footYaw(n.s) };
        lastFoot = n.i;
        break;
      }
    } else if (P.tuck >= 0.6 || !grounded2) {
      // tucked, or in the air: trailing behind after take-off, reaching forward and down to land
      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? 1 : -1;
        const h = homeOf(s);
        const down = 1 - P.tuck;
        const reach = landReach;
        const back = lerp(6.5, -3.5, reach) * down + 2.5 * (1 - down);
        const drop = lerp(7.5, 10.5, reach) * down + 8.5 * (1 - down);
        P.feet[i] = { p: [h[0] - fx * back, Math.max(0, P.bodyY - drop), h[2] - fz * back], yaw: footYaw(s), curl: lerp(0.8, 0.15, reach) };
        swing[i].on = false;
      }
    }
    // the stretch: the leg on the stretching wing's side reaches back and down with it
    if (act?.name === 'stretch' && grounded2 && P.tuck < 0.6) {
      const i = Math.cos(P.yaw) >= 0 ? 1 : 0;
      const k2 = smooth(win(act.t / ACT_DUR.stretch, 0.15, 0.78, 0.15));
      if (k2 > 0.01) {
        const s2 = i === 0 ? 1 : -1;
        const h2 = homeOf(s2);
        const base = swing[i].on ? P.feet[i].p : h2;
        P.feet[i] = { p: [lerp(base[0], h2[0] - fx * 8, k2), lerp(base[1], 3.2, k2), lerp(base[2], h2[2] - fz * 8, k2)], yaw: footYaw(s2), curl: 0.6 * k2 };
        swing[i].on = false;
      }
    }
    // the body's rock over the standing foot, and its bob
    const stanceSide = swing[0].on ? -1 : swing[1].on ? 1 : 0;
    const rollT = mode === 'walk' || mode === 'run' ? stanceSide * 0.075 * Math.min(1, speed / 15) : 0;
    P.roll = approach(P.roll, rollT + aRoll + bank, dt, 0.09);
    if (mode === 'walk' && stanceSide !== 0) P.bodyY -= 0.0; // the head stays level: the bob lives in the roll
    void k1;

    // ---- where the flight layer draws it (viewport px; the strip's own position wherever the two must agree) ----
    if (mode === 'run' || (mode === 'fly' && dbgMode === 'fly')) {
      stripAnchor(sa);
      fa.x = sa.x;
      fa.y = sa.y;
      fa.k = 1;
    } else if (mode === 'fly') {
      if (!depPlanned) {
        // lift-off: the climb starts exactly where the run has brought the body this frame
        depPlanned = true;
        depT0 = modeT;
        stripAnchor(sa);
        // the exit stays over the room's column (the rail is above the flight layer): not left of the strip
        planDeparture(dep, sa.x, sa.y, Math.cos(P.yaw) >= 0 ? 1 : -1, vw, reachPx(), speed * view.S, FLY_V * view.S, sOX);
      }
      departureAt(dep, modeT - depT0, fa);
      if (fa.done) {
        why = 'gone';
        setMode('away');
        const sentOff = flightMine && !seedRecalls;
        awayFor = awayTime(!sentOff && chips.some((c) => !c.eaten), hash(t));
        tossedThisAbsence = sentOff;
        wasInStrip = true; // re-entry means leaving the strip and coming back
      }
    } else if (mode === 'land') {
      stripAnchor(sa);
      // the blend never goes back (the glide can overshoot its mark a little); once down it is the strip's position
      landW = touchedDown ? 1 : Math.max(landW, returnWeight(Math.abs(P.x - target.x)));
      returnAt(ret, sa.x, sa.y, landW, fa);
    }

    // ---- the swash ----
    void crest; // no swash in the strip (Jack, October 1: he was just resting on dry sand)
    for (let i = swashes.length - 1; i >= 0; i--) {
      const s = swashes[i];
      const u = t - s.t0;
      if (u > UP + HOLD) {
        // drawing back: smooth the prints and the hollows it covered
        const reachPx = s.reach * H;
        for (const p of prints) {
          const q = project(view, [p.x, 0, p.z]);
          if (BOT - q[1] < reachPx + lobe(q[0], s.seed, t) * 0.5 - 3) p.gone = Math.max(p.gone, smooth((u - UP - HOLD) / BACK));
        }
        for (const hl of hollows) {
          const q = project(view, [hl.x, 0, hl.z]);
          if (BOT - q[1] < reachPx - 6) hl.gone = Math.max(hl.gone, smooth((u - UP - HOLD) / BACK));
        }
      }
      if (u > UP + HOLD + BACK) {
        wet.push({ reach: s.reach, t, seed: s.seed });
        if (wet.length > 3) wet.shift();
        swashes.splice(i, 1);
      }
    }
    for (let i = prints.length - 1; i >= 0; i--) if (prints[i].gone >= 0.999) prints.splice(i, 1);
    for (let i = hollows.length - 1; i >= 0; i--) if (hollows[i].gone >= 0.999 || t - hollows[i].t > 150) hollows.splice(i, 1);
    // flecks
    for (let i = flecks.length - 1; i >= 0; i--) {
      const f = flecks[i];
      f.age += dt;
      f.v[1] -= 220 * dt;
      f.p = [f.p[0] + f.v[0] * dt, Math.max(0, f.p[1] + f.v[1] * dt), f.p[2] + f.v[2] * dt];
      if (f.p[1] <= 0) {
        f.v = [f.v[0] * 0.3, 0, f.v[2] * 0.3];
      }
      if (f.age > f.life) flecks.splice(i, 1);
    }
  };
  let settleAfter = false;
  let landedT = 0;
  let brakeT = -1;
  let landReach = 0;

  // ---- drawing ----
  const paperOf = () => [237, 219, 197];
  let lastSig = '';
  const q2 = (x: number) => Math.round(x * 20);
  /** the pose, to a fiftieth of a centimetre and a five-hundredth of a radian */
  const poseSig = () =>
    [mode, act?.name ?? '', q2(P.x), q2(P.z), q2(P.bodyY), q2(P.yaw * 10), q2(P.pitch * 10), q2(P.roll * 10), q2(P.neck), q2(P.neckFwd), q2(P.headYaw * 10), q2(P.headPitch * 10), q2(P.bill), Math.round(P.blink * 8), q2(P.tuck), q2(P.hollow), q2(P.preen), q2(P.tail), ...P.wings.map((w) => `${q2(w.spread)}/${q2(w.dihedral * 10)}/${q2(w.hand * 10)}/${q2(w.stretch)}/${q2((w.sweep ?? 0) * 10)}`), ...P.feet.map((f) => `${q2(f.p[0])}/${q2(f.p[1])}/${q2(f.p[2])}/${q2(f.curl)}`)].join('|');
  /** the bird's shadow on the sand this frame: its centre (canvas px), size and strength */
  const sh = { x: 0, y: 0, w: 0, h: 0, a: 0 };
  const shadowNow = () => {
    const air = onFlightLayer(mode);
    // the body's height over the sand, cm: on the flight layer, from where that layer draws it
    const gz = view.gy + P.z * Math.sin(ALPHA) * view.S;
    const hCm = air ? (gz - (fa.y - sOY)) / (view.S * Math.cos(ALPHA)) : P.bodyY;
    const x = air ? fa.x - sOX : project(view, [P.x, 0, P.z])[0];
    const s = shadowOf(hCm, STAND_Y);
    // the sun to the north and 53° up: the shadow falls a little toward the viewer
    const q = project(view, [(x - view.ox) / view.S, 0, P.z + Math.min(Math.max(hCm, 0), 16) * 0.3]);
    sh.x = x;
    sh.y = q[1];
    sh.w = (26 + 6 * P.wings[0].spread) * view.S * s.widthK;
    sh.h = 6.5 * view.S * s.widthK;
    sh.a = mode === 'away' ? 0 : s.alpha * (P.hollow > 0.5 ? 0.5 : 1);
  };
  const draw = (still: boolean) => {
    const t = clock;
    const inAir = onFlightLayer(mode);
    shadowNow();
    // nothing changed on the sand (and, on the ground, in the pose): nothing is drawn, the canvas holds
    const sig = [inAir || mode === 'away' ? mode : poseSig(), prints.length, Math.floor(t / 4), chips.map((c) => (c.eaten ? 'e' : c.landed ? 'l' : `${q2(c.p[0])},${q2(c.p[1])}`)).join(''), flecks.length, W, H, sh.a < 0.004 ? '0' : `${Math.round(sh.x)},${Math.round(sh.y)},${Math.round(sh.a * 200)},${Math.round(sh.w)}`].join('|');
    // the hint, while it is gone (kept up to date even when nothing is redrawn)
    const gone = mode === 'away' && modeT > 0.6 && !still && at === slot;
    if (gone !== (hint.dataset.on !== undefined)) {
      if (gone) hint.dataset.on = '';
      else delete hint.dataset.on;
    }
    hint.style.left = `${cl}px`;
    drawFlight(still);
    if (sig === lastSig) return;
    lastSig = sig;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the sand's marks never leave the photograph's edges, and keep a gutter above its top edge
    ctx.save();
    ctx.beginPath();
    ctx.rect(cl, 0, cr - cl, BOT - 12);
    ctx.clip();
    // hollows left in the sand
    for (const hl of hollows) {
      const a = (1 - hl.gone) * (1 - smooth((t - hl.t - 60) / 90));
      drawHollowMark(hl.x, hl.z, a * 0.9);
    }
    // the prints
    for (const p of prints) {
      const age = t - p.t;
      // old tracks simply fade, over two minutes
      const a = (1 - p.gone) * (1 - smooth(age / 120));
      drawPrint(ctx, view, p, a);
    }
    // the seed: a few pale grains, tumbling as they fall, lying where they land
    for (const c of chips) {
      if (c.eaten) continue;
      const q = project(view, c.p);
      if (!c.landed) {
        const sq = project(view, [c.p[0], 0, c.p[2]]);
        ctx.fillStyle = 'rgba(110,84,56,0.16)';
        ctx.beginPath();
        ctx.ellipse(sq[0], sq[1], 0.6 * view.S, 0.22 * view.S, 0, 0, TAU);
        ctx.fill();
      }
      const rx = 0.42 * view.S;
      const ry = (c.landed ? 0.26 : 0.18 + 0.2 * Math.abs(Math.sin(c.rot))) * view.S;
      const rot = c.landed ? (c.seed % 1) * 3 : c.rot;
      ctx.fillStyle = 'rgba(120,92,52,0.55)';
      ctx.beginPath();
      ctx.ellipse(q[0] + 0.15 * view.S, q[1] + 0.12 * view.S, rx, ry, rot, 0, TAU);
      ctx.fill();
      ctx.fillStyle = c.seed % 3 < 1 ? 'rgb(236,214,160)' : c.seed % 3 < 2 ? 'rgb(226,196,130)' : 'rgb(244,228,186)';
      ctx.beginPath();
      ctx.ellipse(q[0], q[1], rx, ry, rot, 0, TAU);
      ctx.fill();
    }
    // the gull's shadow on the sand: full under a standing bird, shrinking and fading as it climbs, back as it lands
    if (sh.a > 0.004) {
      ctx.globalAlpha = sh.a;
      ctx.drawImage(shadowDot, sh.x - sh.w / 2, sh.y - sh.h / 2, sh.w, sh.h);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // the gull on the ground, into its own layer (for the paper's tooth). Its walking bounds keep it inside the
    // photograph's edges, so it is not clipped there; only the gutter above the photograph is kept
    if (!inAir && mode !== 'away') {
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.clearRect(0, 0, layer.width, layer.height);
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lctx.lineCap = 'round';
      lctx.lineJoin = 'round';
      const d = drawGull(lctx, view, P, paperOf(), 11);
      box = d.box;
      // the sand's lip in front of a sitting gull, over its belly (the photograph)
      if (P.hollow > 0.02) drawLip(lctx, P.x, P.z, P.hollow, P.yaw);
      const gx0 = Math.max(0, Math.floor((box.x0 - 30) * dpr));
      const gy0 = Math.max(0, Math.floor((box.y0 - 30) * dpr));
      const gw = Math.min(layer.width, Math.ceil((box.x1 + 30) * dpr)) - gx0;
      const gh = Math.min(layer.height, Math.ceil((box.y1 + 30) * dpr)) - gy0;
      if (grainPat && gw > 0 && gh > 0) {
        lctx.setTransform(1, 0, 0, 1, 0, 0);
        grainPat.setTransform(new DOMMatrix().scale(dpr * 0.5, dpr * 0.5));
        lctx.globalCompositeOperation = 'destination-out';
        lctx.globalAlpha = 0.13;
        lctx.fillStyle = grainPat;
        lctx.fillRect(gx0, gy0, gw, gh);
        lctx.globalAlpha = 1;
        lctx.globalCompositeOperation = 'source-over';
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.beginPath();
      ctx.rect(0, 0, cv.width, Math.floor((BOT - 12) * dpr));
      ctx.clip();
      if (gw > 0 && gh > 0) ctx.drawImage(layer, gx0, gy0, gw, gh, gx0, gy0, gw, gh);
      ctx.restore();
      // the focus ring follows the bird
      at.style.setProperty('--gx0', `${(box.x0 - 8).toFixed(0)}px`);
      at.style.setProperty('--gy0', `${Math.max(2, box.y0 - EXT - 8).toFixed(0)}px`);
      at.style.setProperty('--gw', `${(box.x1 - box.x0 + 16).toFixed(0)}px`);
      at.style.setProperty('--gh', `${(Math.min(H - 2, box.y1 - EXT + 8) - Math.max(2, box.y0 - EXT - 8)).toFixed(0)}px`);
    }
    // sand kicked back
    ctx.save();
    ctx.beginPath();
    ctx.rect(cl, 0, cr - cl, BOT - 12);
    ctx.clip();
    ctx.fillStyle = 'rgba(176,146,110,0.75)';
    for (const f of flecks) {
      const q = project(view, f.p);
      ctx.beginPath();
      ctx.arc(q[0], q[1], 0.9, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  };
  /** The flight layer: the bird from the take-off run to the folded wings after landing, at `fa` (viewport px) and
   *  scale fa.k, in the strip's ink and paper; the canvas is cleared and hidden the moment the bird is not on it. */
  let lastFSig = '';
  const fBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  const drawFlight = (still: boolean) => {
    if (still || !onFlightLayer(mode)) {
      hideFlight();
      lastFSig = '';
      return;
    }
    const c = ensureFlight();
    if (!c || !fcv) return;
    // the body's centre sits at a fixed spot of the canvas; the canvas moves by whole px
    const lx = FLIGHT_EXT.l * view.S + FLIGHT_EXT.padPx;
    const ly = FLIGHT_EXT.u * view.S + FLIGHT_EXT.padPx;
    const ox = Math.round(fa.x - lx);
    const oy = Math.round(fa.y - ly);
    fLocal[0] = fa.x - ox;
    fLocal[1] = fa.y - oy;
    flightView(view, fView, P.x, P.bodyY, P.z, fLocal, fa.k);
    fView.dpr = dpr;
    // the tracing grid anchored where the strip canvas's origin is, so the hand-off frame traces identically
    fView.gridX = sOX - ox;
    fView.gridY = sOY - oy;
    const fs = `${poseSig()}|${ox},${oy}|${q2(fLocal[0])},${q2(fLocal[1])},${q2(fa.k * 50)}|${q2(sOX)},${q2(sOY)}`;
    if (fs === lastFSig && fShown) return;
    lastFSig = fs;
    if (ox !== fOrg[0] || oy !== fOrg[1] || !fShown) {
      fOrg = [ox, oy];
      fcv.style.transform = `translate3d(${ox}px,${oy}px,0)`;
    }
    if (!fShown) {
      fcv.style.display = 'block';
      fShown = true;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, fcv.width, fcv.height);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const d = drawGull(c, fView, P, paperOf(), 11);
    if (fgrain) {
      // the paper's tooth, in phase with the strip canvas's (anchored at the strip canvas's origin)
      c.setTransform(1, 0, 0, 1, 0, 0);
      fMat.a = dpr * 0.5;
      fMat.b = 0;
      fMat.c = 0;
      fMat.d = dpr * 0.5;
      fMat.e = (sOX - ox) * dpr;
      fMat.f = (sOY - oy) * dpr;
      fgrain.setTransform(fMat);
      c.globalCompositeOperation = 'destination-out';
      c.globalAlpha = 0.13;
      c.fillStyle = fgrain;
      c.fillRect(0, 0, fcv.width, fcv.height);
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
    }
    // its box in the strip canvas's px (a click on a bird that has just landed)
    fBox.x0 = d.box.x0 + ox - sOX;
    fBox.y0 = d.box.y0 + oy - sOY;
    fBox.x1 = d.box.x1 + ox - sOX;
    fBox.y1 = d.box.y1 + oy - sOY;
    box = fBox;
  };
  const drawSheetShape = (reachPx: number, seed: number, t: number, _f: (y: number) => number, fill: string | CanvasGradient, soft: boolean) => {
    ctx.beginPath();
    ctx.moveTo(0, BOT + 2);
    for (let x = 0; x <= W; x += 12) ctx.lineTo(x, BOT - reachPx - lobe(x, seed, t) * Math.min(1, reachPx / 20));
    ctx.lineTo(W, BOT + 2);
    ctx.closePath();
    ctx.fillStyle = fill;
    if (soft) {
      ctx.save();
      ctx.filter = 'blur(3px)';
      ctx.fill();
      ctx.restore();
    } else ctx.fill();
  };
  const drawSheet = (reachPx: number, seed: number, t: number, back: boolean) => {
    const g = ctx.createLinearGradient(0, BOT, 0, BOT - reachPx - 10);
    g.addColorStop(0, 'rgba(128,182,186,0.42)');
    g.addColorStop(0.7, 'rgba(160,200,198,0.3)');
    g.addColorStop(1, 'rgba(200,220,214,0.18)');
    drawSheetShape(reachPx, seed, t, (y) => y, g, false);
    // the foam line, broken into lace as it draws back
    ctx.strokeStyle = back ? 'rgba(250,250,246,0.55)' : 'rgba(252,252,248,0.85)';
    ctx.lineWidth = back ? 1.2 : 2;
    ctx.setLineDash(back ? [5, 4, 2, 6] : []);
    ctx.beginPath();
    for (let x = 0; x <= W; x += 6) {
      const y = BOT - reachPx - lobe(x, seed, t) * Math.min(1, reachPx / 20);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    // a few bubbles behind the line
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 40; i++) {
      const x = hash(seed * 13 + i) * W;
      const y = BOT - reachPx - lobe(x, seed, t) * Math.min(1, reachPx / 20) + 3 + hash(seed + i * 3.1) * 12;
      if (y > BOT) continue;
      ctx.beginPath();
      ctx.arc(x, y, 0.6 + hash(i * 1.7) * 0.9, 0, TAU);
      ctx.fill();
    }
  };
  const drawHollowMark = (x: number, z: number, a: number) => {
    if (a <= 0.01) return;
    const q = project(view, [x - 2, 0, z]);
    const w = 30 * view.S;
    const h = 7.5 * view.S;
    // the scooped sand: a shaded back wall and a lit front rim (the sun is behind, to the north)
    const g = ctx.createRadialGradient(q[0], q[1] - h * 0.15, 0, q[0], q[1] - h * 0.15, w * 0.5);
    g.addColorStop(0, `rgba(150,118,84,${(0.2 * a).toFixed(3)})`);
    g.addColorStop(0.7, `rgba(150,118,84,${(0.1 * a).toFixed(3)})`);
    g.addColorStop(1, 'rgba(150,118,84,0)');
    ctx.save();
    ctx.translate(q[0], q[1]);
    ctx.scale(1, h / w);
    ctx.translate(-q[0], -q[1]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(q[0], q[1], w * 0.5, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = `rgba(255,248,232,${(0.5 * a).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(q[0], q[1] + h * 0.1, w * 0.46, h * 0.42, 0, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  };
  /** The sand heaped up in front of the sitting bird, hiding its belly and the lower wing, as in the photograph:
   *  everything of the bird below the heap's crest is taken out of its layer (so the page's own sand shows there),
   *  and the crest itself is drawn, lit, with its grains. */
  const drawLip = (L: CanvasRenderingContext2D, x: number, z: number, k: number, yaw: number) => {
    void yaw;
    const top = 6.4 * smooth(k);
    if (top < 0.3) return;
    const pts: [number, number][] = [];
    const n = 30;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const xx = x - 25 + u * 46;
      const bump = 0.8 * Math.sin(u * 17 + 1.3) + 0.55 * Math.sin(u * 41 + 0.4) + 0.35 * Math.sin(u * 83);
      const env = Math.pow(Math.sin(u * Math.PI), 0.5);
      pts.push(project(view, [xx, (top + bump * 0.6) * env - 0.6 * (1 - env), z + 6.5 + 2 * Math.cos(u * Math.PI * 2)]));
    }
    // out of the bird's layer: everything under the crest
    L.save();
    L.globalCompositeOperation = 'destination-out';
    L.fillStyle = '#000';
    L.beginPath();
    L.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) L.lineTo(p[0], p[1]);
    L.lineTo(pts[n][0], BOT + 4);
    L.lineTo(pts[0][0], BOT + 4);
    L.closePath();
    L.fill();
    L.restore();
    // a soft shade of sand on the feathers just above the crest
    L.save();
    L.globalCompositeOperation = 'source-atop';
    L.strokeStyle = 'rgba(160,128,92,0.22)';
    L.lineWidth = 4;
    L.filter = 'blur(2px)';
    L.beginPath();
    pts.forEach((p, i) => (i ? L.lineTo(p[0], p[1] - 2) : L.moveTo(p[0], p[1] - 2)));
    L.stroke();
    L.restore();
    // the heap's body: lit at the crest, its face toward the viewer in the sand's own colour, fading into the ground
    const k2 = smooth(k);
    {
      const topY = Math.min(...pts.map((p) => p[1]));
      const botY = Math.max(...pts.map((p) => p[1])) + 9;
      const g = L.createLinearGradient(0, topY, 0, botY);
      g.addColorStop(0, `rgba(250,238,218,${(0.95 * k2).toFixed(3)})`);
      g.addColorStop(0.35, `rgba(238,220,194,${(0.85 * k2).toFixed(3)})`);
      g.addColorStop(0.75, `rgba(228,206,178,${(0.45 * k2).toFixed(3)})`);
      g.addColorStop(1, 'rgba(237,219,197,0)');
      L.fillStyle = g;
      L.beginPath();
      L.moveTo(pts[0][0], pts[0][1]);
      for (const p of pts.slice(1)) L.lineTo(p[0], p[1]);
      for (let i = n; i >= 0; i--) L.lineTo(pts[i][0], botY - 2 * Math.sin((i / n) * Math.PI));
      L.closePath();
      L.fill();
    }
    // the crest: lit grains on the top, a darker underside where the heap turns away from the sun
    L.lineCap = 'round';
    // the crest's lines fade out toward the heap's ends, where it sinks into the beach
    const along = (rgb: string, a: number) => {
      const g = L.createLinearGradient(pts[0][0], 0, pts[n][0], 0);
      g.addColorStop(0, `rgba(${rgb},0)`);
      g.addColorStop(0.25, `rgba(${rgb},${a.toFixed(3)})`);
      g.addColorStop(0.75, `rgba(${rgb},${a.toFixed(3)})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      return g;
    };
    L.strokeStyle = along('252,240,220', 0.9 * k2);
    L.lineWidth = 1.6;
    L.beginPath();
    pts.forEach((p, i) => (i ? L.lineTo(p[0], p[1] + 0.6) : L.moveTo(p[0], p[1] + 0.6)));
    L.stroke();
    L.strokeStyle = along('176,140,100', 0.3 * k2);
    L.lineWidth = 2.2;
    L.beginPath();
    pts.forEach((p, i) => (i ? L.lineTo(p[0], p[1] + 3) : L.moveTo(p[0], p[1] + 3)));
    L.stroke();
    for (let i = 0; i < 90; i++) {
      const u = 0.12 + 0.76 * hash(i * 1.37);
      const j = Math.min(n, Math.floor(u * n));
      const p = pts[j];
      const yy = p[1] + 0.5 + hash(i * 2.9) * 7;
      const lit = hash(i * 5.1) < 0.55;
      L.fillStyle = lit ? `rgba(255,246,228,${(0.8 * k2).toFixed(3)})` : `rgba(168,134,96,${(0.45 * k2).toFixed(3)})`;
      L.beginPath();
      L.arc(p[0] + (hash(i * 7.7) - 0.5) * 6, yy, 0.45 + hash(i * 3.3) * 0.8, 0, TAU);
      L.fill();
    }
  };

  // ---- the cameo: the bird changes strips only while it is away, never on the screen ----
  const marks = new Map<HTMLElement, { prints: Print[]; hollows: Hollow[]; chips: Chip[] }>();
  /** the bird now belongs to strip `el`: each strip keeps its own tracks, hollows and seed; the canvas and the hint
   *  go with the bird (so a strip is left only once it is off screen, or before anything is drawn on it) */
  const moveTo = (el: HTMLElement) => {
    if (el === at) return;
    marks.set(at, { prints: prints.splice(0), hollows: hollows.splice(0), chips: chips.splice(0) });
    const m = marks.get(el);
    if (m) {
      prints.push(...m.prints);
      hollows.push(...m.hollows);
      chips.push(...m.chips);
      marks.delete(el);
    }
    flecks.length = 0;
    swashes.length = 0;
    wet.length = 0;
    release(at);
    adopt(el);
    at = el;
    el.style.position = 'relative';
    el.appendChild(cv);
    el.appendChild(hint);
    delete hint.dataset.on;
    // re-measured, and the canvas sized and cleared, on this frame
    W = 0;
    H = 0;
    lastSig = '';
    lastFSig = '';
    wasInStrip = true;
  };
  const fogNow = (vh: number) => (fogGap ? fogProgress(fogGap.getBoundingClientRect().top, vh) : 0);
  const offScreen = (r: DOMRect, vh: number) => r.bottom < -60 || r.top > vh + 60;
  /** the cameo begins: the bird leaves its own strip unseen (or is already away from it) and comes to the cameo strip */
  const beginCameo = () => {
    why = 'cameo';
    flightMine = seedCall = false;
    const wasPlaced = placed;
    placed = true;
    if (mode !== 'away') {
      setMode('away', true);
      awayFor = 0.6; // its flight pose settles, unseen, before it comes in
    } else awayFor = Math.min(awayFor, modeT + 0.6);
    // never seen in its own strip: no hollow left there
    if (!wasPlaced) hollows.length = 0;
    act = null;
    queued = null;
    settleAfter = false;
    foraging = false;
    tossedThisAbsence = true;
    moveTo(cameoStrip!);
    cameoActs = ['look', 'preen'];
    cameoSettle = false;
    setPhase('on', 'row in view');
  };
  /** gone from the cameo strip unseen (it is off screen): away, for its usual absence */
  const leaveUnseen = (w: string) => {
    why = w;
    setMode('away', true);
    awayFor = awayTime(false, hash(clock * 1.3));
    act = null;
    queued = null;
    settleAfter = false;
    foraging = false;
    setPhase('over', `${w}, unseen`);
  };
  /** each frame, before anything else (cheap: a rectangle or two, and only while the cameo is pending or on) */
  const cameoFrame = (st: LayerState) => {
    if (!cameoStrip || cameoPhase === 'done') return;
    if (cameoPhase === 'wait') {
      const r = cameoStrip.getBoundingClientRect();
      if (!(r.height > 0 && cameoInView(r.top, r.bottom, st.vh, fogNow(st.vh)))) {
        cameoSince = -1;
        return;
      }
      if (cameoSince < 0) cameoSince = st.now;
      // it leaves its own strip only unseen (that strip far off screen) and never in the middle of a flight
      if (st.now - cameoSince >= CAMEO_WAIT_S * 1000 && !onFlightLayer(mode) && offScreen(slot.getBoundingClientRect(), st.vh)) beginCameo();
      return;
    }
    const r = cameoStrip.getBoundingClientRect();
    const gone = offScreen(r, st.vh);
    if (cameoPhase === 'on') {
      const fog = fogNow(st.vh) >= FOG_LEAVE;
      const far = r.bottom < -st.vh || r.top > 2 * st.vh;
      if (fog || far) {
        if (mode === 'away') {
          // not landed yet: it does not come
          setPhase('over', fog ? 'fog' : 'far');
        } else if (gone) {
          if (!onFlightLayer(mode)) leaveUnseen(fog ? 'fog' : 'far');
        } else if (fog && !act && (mode === 'sit' || mode === 'stand' || mode === 'walk' || mode === 'forage')) {
          // on the screen with the fog up: once it has finished what it is doing, alarm, the run, and off (the run
          // ends the cameo, in setMode)
          why = 'fog';
          alarmFrom = null;
          flightMine = seedCall = false;
          setMode('alarm');
        }
      }
    }
    // over: once that strip is off screen, the bird (away) belongs to its own strip again, and its absence is counted
    // there (on that strip's clock, which runs only while it is on the screen)
    if (cameoPhase === 'over' && gone && mode === 'away') {
      moveTo(slot);
      awayFor = modeT + awayTime(chips.some((c) => !c.eaten), hash(clock * 2.1));
      tossedThisAbsence = false;
      setPhase('done', 'home');
    }
  };

  // ---- the loop ----
  const run = (st: LayerState, dt: number) => {
    const still = o.forceStill || st.reducedMotion || st.vw < 768;
    sim(st, dt, still);
    draw(still);
  };
  const api = {
    step(ms: number) {
      if (!lastSt) return;
      measure();
      const n = Math.max(1, Math.round(ms / (1000 / 60)));
      for (let i = 0; i < n; i++) {
        clock += ms / 1000 / n;
        sim(lastSt, ms / 1000 / n, false);
      }
      draw(false);
    },
    act: (a: Act) => startAct(a),
    chase: (pxX: number) => {
      fleeFrom(pxX);
      calm = 0;
      act = null;
      if (mode === 'sit') setMode('rise', true);
      else if (mode !== 'run') setMode('walk', true);
    },
    takeoff: () => takeOff(null),
    toss: (x: number, y: number) => toss(x, y),
    log: () => log,
    tosses: () => tosses,
    chips: () => chips.map((c) => ({ x: c.p[0], y: c.p[1], landed: c.landed, eaten: c.eaten })),
    /** for captures: keep it from wandering off to settle (resets its sense of being left alone, not its alarm) */
    stay: () => {
      calm = 4;
      modeT = 0;
    },
    mode: (m: Mode) => setMode(m, true),
    flight: () => ({ x: fa.x, y: fa.y, k: fa.k, shown: fShown, origin: fOrg, strip: [sOX, sOY], landW }),
    state: () => ({ mode, modeT, x: P.x, z: P.z, yaw: P.yaw, bodyY: P.bodyY, act: act?.name ?? null, prints: prints.length, box, S: view.S, W, H, cl, cr, swashes: swashes.length, strip: at === slot ? 'own' : 'cameo' }),
    /** the cameo: its phase, how long its strip has been in view, the fog's progress */
    cameo: () => ({ phase: cameoPhase, inViewS: cameoSince < 0 || cameoPhase !== 'wait' ? 0 : (performance.now() - cameoSince) / 1000, fog: fogGap ? fogProgress(fogGap.getBoundingClientRect().top, innerHeight) : null, strip: at === slot ? 'own' : 'cameo' }),
    pointer: () => pointer,
    set: (k: string, v: number) => ((P as unknown as Record<string, number>)[k] = v),
  };
  (window as unknown as { __gull: typeof api }).__gull = api;

  return {
    frame(st: LayerState) {
      lastSt = st;
      const still = o.forceStill || st.reducedMotion || st.vw < 768;
      if (!still) cameoFrame(st);
      const r = at.getBoundingClientRect();
      // off screen it rests; but a bird in the air finishes its flight (in viewport space, over whatever is there)
      if ((r.bottom < -60 || r.top > st.vh + 60) && !onFlightLayer(mode)) {
        lastT = st.now;
        hideFlight();
        return;
      }
      measure();
      const dt = lastT ? Math.min(0.05, Math.max(0, (st.now - lastT) / 1000)) : 0;
      lastT = st.now;
      if (manual) {
        if (!placed) {
          sim(st, 0, false);
          draw(false);
        }
        return;
      }
      if (still) {
        const key = `${W}x${H}|${cl}|${cr}`;
        if (key === stillKey) return;
        stillKey = key;
        run(st, 0);
        return;
      }
      clock += dt;
      run(st, dt);
    },
    wants(st: LayerState) {
      if (onFlightLayer(mode) && !manual) return true;
      // gone from the cameo strip for good: nothing there to move (a scroll's frame takes it home)
      if (at !== slot && cameoPhase !== 'on' && mode === 'away') return false;
      const r = at.getBoundingClientRect();
      if (r.bottom > -60 && r.top < st.vh + 60) return true;
      // the cameo strip on the screen before the bird has come: the moment it has been there is timed
      if (cameoPhase === 'wait' && cameoStrip && !(o.forceStill || st.reducedMotion || st.vw < 768)) {
        const c = cameoStrip.getBoundingClientRect();
        return c.height > 0 && c.bottom > 0 && c.top < st.vh;
      }
      return false;
    },
    depthOf: () => depth(view, [P.x, P.bodyY, P.z]),
  };
}
