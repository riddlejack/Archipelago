// The sled team over the Abisko room's dog rows, drawn in ink and wash. Modelled on what Jack's photographs
// and his clips from the front of the sled show: four pairs on a red gangline (the clips count four pairs
// ahead of the sled; the wheel pair both black), the dogs of the yard's portraits (the white dog with pale
// blue eyes, the grey-and-white masked dog, the tan howler, the wolf-grey, the black-and-white dog with odd
// eyes, the black dog with a white chest, the black odd-eyed dog with its tongue out, the black dog with tan
// legs in the lime X-back of IMG_1376), a basket sled with a black brush bow, Jack in the basket at the
// front with his camera up, and the musher on the runners. The drawing is in _team/.
//
// Staging: the team runs on its own clock, always left to right, always facing right; it never turns
// round and never runs backwards. It enters from off the left edge of the photo column, leaders first, and
// crosses at a brisk trot; scrolling (either way) may quicken it a little, within a narrow range, never more
// than a brief lope. When the strip comes into view (the first time, and each time it comes back after
// having been off screen) the team is already under way: its clock and its place start ahead, as if it had
// entered a couple of seconds earlier (HEAD_NOSE, headStart below), so the strip is never in view and empty,
// however fast the visitor arrives. If the visitor stops scrolling while it is
// in the middle of the column it eases to a stand there, so its dogs can be played with, and moves on when
// they scroll again or after a while. It leaves fully off the right edge and, after a pause, enters again
// from fully off the left while the section is still in view. Standing, it comes alive: tails wag, a dog shakes off
// snow, one sits, the leaders look back at the musher, one lies down if left long enough; Jack lowers his
// camera now and then. It moves on when the visitor scrolls, or ALONE_S after their last poke (hover, click or key;
// a pointer resting on a figure holds it too): never in the middle of their play (November 6, 2026). A dog's act
// under way when it moves on is brought to its end first, so no dog howls or sits into the run.
//
// The take-off from a stand (November 6, 2026; Jack, October 1: "the animation needs a real kick in the ass"), on
// its own clock (LAUNCH), as his clips and his frames of the team at the start show it: the dogs drop and dig in,
// their paws churning and throwing snow, mouths open and teeth bared, barking; the gangline snaps taut and twangs;
// then the lunge: the team bolts at a lope (about 0 to 370 px/s in under half a second on his laptop), the sled jerks
// after it, the musher kicks twice, Jack is thrown back, grabs the rail and his camera swings on its strap; then
// they settle into the trot and he brings the camera back up. The barks and yips are heard from its first frame
// (sound/scenes/abisko.ts 'team-off'), whether the visitor's scroll set it off or the stand was left alone.
// While it lasts the dogs are busy: a poke on one is absorbed (they are all barking already); one on Jack waits for
// his camera to be back up. On the run a poked dog barks, whatever its standing act.
//
// Pointer or keyboard: each dog answers with its own small act; the musher waves; Jack, drawn with his own camera
// (the Nikon D7500 and its 18-300, _team/sled.ts), turns it on you and fires, and the shutter hands you the frame he
// took from the front of that sled: a print of his clip of 23 March, 14:30 (abisko-sled-1, the room's own), flashing
// up above the team for about a second and gone (PRINT). It is drawn in the strip, which holds no photograph, so it
// never covers one. With the sound on, each dog's act has its voice and Jack's shutter clicks (November 5,
// 2026: sound/scenes/abisko.ts), from the visitor's own pokes only. Reduced motion and phones: the team standing,
// fitted to the width.
//
// Debug: ?team=0.4 (place along the crossing, 0..1), ?team=0.4:0.25 (and the gait phase, held, at a
// lope), ?team=0.4:0.25:120 (held at that speed, px/s), ?team=0.4:stand, ?team=0.4::120 (legs moving at
// that speed, in place); &poke=dog1..dog8|musher|jack (repeats every 4 s); &idle=12 (seconds standing);
// &teamclock=manual (window.__team.step(ms) advances time, for frame captures).
import { governor, TIER_MAX } from '../../../components/room/governor';
import type { LayerState } from '../../../components/room/layers';
import { COATS, Dog, type Gait, type Life } from './_team/dog';
import { type Pt, type RGBA, TAU, clamp01, grainTile, hash, lerp, parseColor, smooth, softDot } from './_team/ink';
import { Sled, type JackPose, type MusherPose } from './_team/sled';
import { cue } from '../../../sound/cue';
// the frame from the front of the sled: the room's clip of 23 March 2025, 14:30 (pipeline/clips.py's poster of IMG_1333)
import sledFrameUrl from './_media/abisko-sled-1.poster.jpg?url';

/** The print Jack's shutter hands you: s from the shutter: up from the lens by `up`, held to `hold`, gone by `end`. */
const PRINT = { up: 0.24, hold: 1.2, end: 1.55, ar: 16 / 9 };

/** Hip stations of the pairs, lead to wheel, in units (withers = 1) behind the lead dog's nose. */
const PAIR_X = [-1.34, -3.36, -5.38, -7.4];
const FAR_DX = 0.55;
const FAR_DY = -0.3;
const FAR_S = 0.93;
const SLED_X = -7.98; // the brush bow's tip
const TEAM_LEN = 12.3; // nose to the drag mat
/** The team's pace, withers per second: a brisk trot, and at most a brief lope when the visitor scrolls fast. */
const TROT = 2.5;
const LOPE_MAX = 4.6;
/**
 * The head start (Jack, October 3: a visitor scrolling fast met an empty strip, the team still waiting beyond
 * the left edge). When the strip comes into view the lead dog's nose is already this many units past the
 * column's left edge: the two lead pairs wholly in the column and the third coming in, the rest of the team,
 * the sled, Jack and the musher following in from the edge. The team is not moved there: its own entry is
 * run, unseen, from beyond the edge at the trot until the nose is here (about two seconds of its clock), so
 * the gait, the tug lines, the snow and the prints behind the dogs are what they would be had it been watched.
 */
const HEAD_NOSE = 4.6;
/** The part of the strip the team is drawn in: from this many units above the ground (the musher's head). */
const BAND_UP = 2.1;
/** Steps of the head start run in one frame while the strip is still off screen (about 120 in all), and how
 * far off, in screens, the strip is when that begins. */
const HEAD_STEPS = 40;
const HEAD_NEAR = 1.5;
/** A stand left alone this long (s), counted from its start or the visitor's last poke, moves on by itself. */
const ALONE_S = 14;
/**
 * The take-off from a stand, s from its start: dug in and barking until `dig` (the team creeping at `creep`
 * withers/s while the paws churn at `slip`), then the lunge to `peak` (a lope) at `upAcc` withers/s², held to `hold`,
 * then easing to the trot at `downAcc`; over by `end`. Jack grabs the rail from `grab` and has his camera up again
 * by about `end`; the musher kicks at `kicks`.
 */
const LAUNCH = { dig: 0.26, creep: 0.3, slip: 4.8, peak: 5.4, upAcc: 13, hold: 0.95, downAcc: 1.7, end: 2.4, grab: 0.22, kicks: [0.27, 0.85] };
const VERB: Record<string, string> = { tilt: 'tilts its head', bow: 'play-bows', howl: 'howls', shake: 'shakes off the snow', lick: 'licks its nose', bark: 'barks', pant: 'pants and wags', hop: 'hops' };
const DUR: Record<string, number> = { tilt: 1.5, bow: 1.7, howl: 2.3, shake: 1.2, lick: 1.4, bark: 1.3, pant: 2.2, hop: 1.4, wave: 1.9, jack: 1.7 };

interface Fleck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  r: number;
  age: number;
  life: number;
  rest: number;
  settled: boolean;
}
interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  life: number;
  /** the take-off's spray: a cloud of thrown snow, a shade darker so it reads on the white */
  spray?: boolean;
}
interface Print {
  x: number;
  y: number;
  t: number;
  far: boolean;
  hind: boolean;
  dir: number;
}

type FigureId = 'dog1' | 'dog2' | 'dog3' | 'dog4' | 'dog5' | 'dog6' | 'dog7' | 'dog8' | 'musher' | 'jack';

export function mountTeam(room: HTMLElement, forceStill: boolean) {
  const strip = room.querySelector<HTMLElement>('[data-team]');
  const cv = strip?.querySelector<HTMLCanvasElement>('canvas');
  if (!strip || !cv) return null;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  const layer = document.createElement('canvas');
  const lctx = layer.getContext('2d')!;
  const probe = document.createElement('canvas').getContext('2d')!;
  const qs = new URLSearchParams(location.search);
  const q = qs.get('team');
  const dbg = q
    ? (() => {
        const [pos, ph, sp] = q.split(':');
        return {
          pos: Number(pos),
          stand: ph === 'stand',
          phase: ph && ph !== 'stand' ? Number(ph) : null,
          v: sp !== undefined && sp !== '' ? Number(sp) : null,
        };
      })()
    : null;
  const pokeQ = qs.get('poke') as FigureId | null;
  const idleQ = qs.has('idle') ? Number(qs.get('idle')) : null;
  const manual = qs.get('teamclock') === 'manual';

  let paperCss0: string | null = null;
  const grain = grainTile();
  const grainPat = lctx.createPattern(grain, 'repeat');
  const puffImg = softDot([236, 242, 250]);
  const sprayImg = softDot([196, 211, 232]);
  const shadowImg = softDot([92, 116, 160]);

  // the cast, lead pair to wheel pair, near dog then far dog
  const dogs = COATS.map((c, i) => new Dog(c, 11 + i * 17));
  const sled = new Sled();
  const ids: FigureId[] = ['dog1', 'dog2', 'dog3', 'dog4', 'dog5', 'dog6', 'dog7', 'dog8', 'musher', 'jack'];
  const lives: Life[] = dogs.map(() => ({ sit: 0, lie: 0, look: 0, shake: 0, wag: 0, pant: 0, act: null, actT: 0 }));
  const pokes = new Map<FigureId, number>(); // figure → start time (s)

  // --- keyboard and screen reader: a button over each figure ---
  const interactive = !forceStill;
  const keys = new Map<FigureId, HTMLButtonElement>();
  let focusId: FigureId | null = null;
  let hoverId: FigureId | null = null;
  const labelOf = (id: FigureId) =>
    id === 'musher' ? 'The musher on the runners: wave' : id === 'jack' ? 'Jack in the sled with his camera: take a picture' : `Sled dog, ${COATS[Number(id.slice(3)) - 1].label}: ${VERB[COATS[Number(id.slice(3)) - 1].action]}`;
  let keysBox: HTMLDivElement | null = null;
  /** the frame from the sled, fetched once the team is live (the print, PRINT) */
  let printImg: HTMLImageElement | null = null;
  const ensureKeys = () => {
    if (keysBox) return;
    printImg = new Image();
    printImg.decoding = 'async';
    printImg.src = sledFrameUrl;
    if (!document.getElementById('team-keys-style')) {
      const s = document.createElement('style');
      s.id = 'team-keys-style';
      s.textContent =
        '.team__keys{position:absolute;inset:0;pointer-events:none}.team__key{position:absolute;left:0;top:0;padding:0;margin:0;border:0;background:none;color:transparent;font-size:1px;border-radius:10px;pointer-events:none}.team__key:focus{outline:none}.team__key:focus-visible{outline:1.5px solid rgba(40,52,72,.45);outline-offset:2px}';
      document.head.appendChild(s);
    }
    strip.removeAttribute('aria-hidden');
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', 'The sled team, drawn: eight dogs, Jack in the sled with his camera, and the musher');
    keysBox = document.createElement('div');
    keysBox.className = 'team__keys';
    for (const id of ids) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'team__key';
      b.setAttribute('aria-label', labelOf(id));
      b.tabIndex = -1;
      b.addEventListener('focus', () => (focusId = id));
      b.addEventListener('blur', () => focusId === id && (focusId = null));
      b.addEventListener('click', () => { if (poke(id)) voice(id, keyX(id)); });
      keys.set(id, b);
      keysBox.appendChild(b);
    }
    strip.appendChild(keysBox);
  };

  // --- state ---
  let W = 0; // strip css px
  let H = 0;
  let dpr = 1;
  let U = 60; // px per unit (the withers' height)
  let gy = 0; // the near ground, strip px
  let cl = 0; // the photo column's edges, strip px
  let cr = 0;
  let C = NaN; // the team's centre, strip px
  let v = 0; // px/s
  let acc = 0;
  const facing = 1; // always: the team only ever runs left to right
  const flipT = -1;
  // its own clock: off (waiting beyond the left edge), running, or standing in the middle
  let phase: 'off' | 'run' | 'stand' = 'off';
  let pauseT = 0.4;
  // the strip has been out of view (or never seen): the next time it is seen the team is already under way
  let ahead = true;
  // ...and, while the strip is near but not yet seen, that head start has been run and drawn: the team waits
  // in the canvas, its clock stopped, so the strip is not empty even if the page is shown a frame ahead of this
  let ready = false;
  // ...or is part-way through being run (a few steps a frame, so no frame pays for all of it)
  let heading = false;
  let headMs = 0; // what the last head start cost, ms (window.__teamState)
  let standT = 0;
  /** seconds standing since the stand began or the visitor's last poke (ALONE_S) */
  let aloneT = 0;
  let stood = false;
  /** the run under way was set off from a stand, and is heard (sound/scenes/abisko.ts 'team-off') */
  let runHeard = false;
  /** the take-off from a stand (LAUNCH): when it began on the team's clock, or −1 */
  let launchAt = -1;
  /** Jack poked during it: his shot waits for his camera to be back up */
  let jackWaits = false;
  let kicked = 0;
  let sinceScroll = 99;
  let scrollV = 0;
  let lastScrollY = NaN;
  let travel = 0; // units run, for the sled's bumps
  let idle = 0;
  let lastT = 0;
  let clock = 0; // seconds
  let stillKey = '';
  let lastSt: LayerState | null = null;
  const flecks: Fleck[] = [];
  const puffs: Puff[] = [];
  const prints: Print[] = [];
  const tracks: { x: number; t: number; dir: number }[] = [];
  let pedalT = -1;
  let nextPedal = 2;
  let camDownT = -1;
  let nextCamDown = 7;
  const musher: MusherPose = { lean: 0.3, bob: 0, pedal: -1, wave: -1, up: 0, shift: 0, look: 0 };
  const jack: JackPose = { cam: 1, pan: 0, turn: 0, shutter: -1 };
  /** the print (PRINT): when the shutter fired (the team's clock; −1 none), from where (the lens) to where, strip px */
  const print = { at: -1, x0: 0, y0: 0, x: 0, y: 0, w: 0, h: 0, want: false };
  const mats = new Map<FigureId, DOMMatrix>();
  const hitPaths = new Map<FigureId, Path2D>();
  const boxes = new Map<FigureId, { x0: number; y0: number; x1: number; y1: number }>();

  /** a dog poked while the team runs barks, whatever its standing act */
  const runAct = new Set<FigureId>();
  const launching = () => launchAt >= 0 && clock - launchAt < LAUNCH.end;
  const poke = (id: FigureId): boolean => {
    const now = clock;
    // the take-off: the dogs are dug in and barking already; Jack is holding on, his shot taken once the camera is up
    if (launching() && !dbg) {
      if (id === 'jack' && clock - launchAt < LAUNCH.end - 0.5) jackWaits = true;
      if (id !== 'jack' || clock - launchAt < LAUNCH.end - 0.5) return false;
    }
    const prev = pokes.get(id);
    if (prev !== undefined && now - prev < 0.6 * (DUR[actOf(id)] ?? 1.5)) return false;
    pokes.set(id, now);
    if (id.startsWith('dog') && phase === 'run' && Math.abs(v) > 0.3 * U) runAct.add(id);
    else runAct.delete(id);
    // the visitor is playing: the stand's own clock starts again
    aloneT = 0;
    return true;
  };
  /** The team moves on from a stand: each act under way is brought to its end (its last 15%, the envelope's fall), so
   *  a dog that was howling, sitting up or bowing is back in its harness before the run starts (the proxy, November
   *  6: the howler kept howling, head up, about 2 s into the trot). */
  const endActs = () => {
    for (const [id, p0] of pokes) {
      const d = DUR[actOf(id)] ?? 1.5;
      if ((clock - p0) / d < 0.85) pokes.set(id, clock - 0.85 * d);
    }
  };
  /** The visitor's own poke (hover, click, key), voiced (sound/scenes/abisko.ts: a dog's voice for its act, Jack's
   *  shutter as his camera's blades close; the musher is silent). Only these listeners call it: `?poke=`'s repeats
   *  stay silent. `x` is where on the screen (px), for the sound's side. */
  const voice = (id: FigureId, x: number) => {
    if (id === 'musher') return;
    if (id === 'jack') cue('team-jack', { x, t0: performance.now() });
    else cue('team-dog', { act: actNow(id), dog: id, x, t0: performance.now() });
  };
  const keyX = (id: FigureId) => {
    const r = keys.get(id)?.getBoundingClientRect();
    return r ? r.left + r.width / 2 : innerWidth / 2;
  };
  const actOf = (id: FigureId): string => (id === 'musher' ? 'wave' : id === 'jack' ? 'jack' : COATS[Number(id.slice(3)) - 1].action);
  /** the act a poke plays now: a dog's own, or a bark on the run */
  const actNow = (id: FigureId): string => (runAct.has(id) ? 'bark' : actOf(id));

  const measure = () => {
    const r = strip.getBoundingClientRect();
    const row = strip.nextElementSibling as HTMLElement | null;
    const cells = row ? (Array.from(row.children) as HTMLElement[]) : [];
    if (cells.length) {
      const a = cells[0].getBoundingClientRect();
      const b = cells[cells.length - 1].getBoundingClientRect();
      cl = a.left - r.left;
      cr = b.right - r.left;
    } else {
      cl = 0;
      cr = r.width;
    }
    const w = Math.round(r.width);
    const h = Math.round(r.height);
    if (w !== W || h !== H) {
      W = w;
      H = h;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = layer.width = Math.round(W * dpr);
      cv.height = layer.height = Math.round(H * dpr);
      stillKey = '';
    }
    return r;
  };

  const placeOf = (st: LayerState, top: number) => {
    const u = dbg && Number.isFinite(dbg.pos) ? clamp01(dbg.pos) : clamp01((st.vh * 0.95 - top) / (st.vh * 1.05));
    return lerp(cl - (TEAM_LEN / 2) * U - 0.25 * U, cr + (TEAM_LEN / 2) * U + 0.25 * U, u);
  };

  /** Team space (units, nose at 0, x forward) to strip px. */
  const tx = (x: number) => C + facing * (x + TEAM_LEN / 2) * U;

  // --- pointer ---
  const figureAt = (px: number, py: number): FigureId | null => {
    const order: FigureId[] = ['musher', 'jack', 'dog1', 'dog3', 'dog5', 'dog7', 'dog2', 'dog4', 'dog6', 'dog8'];
    if (px < cl || px > cr) return null;
    for (const id of order) {
      const m = mats.get(id);
      const p = hitPaths.get(id);
      if (!m || !p) continue;
      const inv = m.inverse();
      const d = inv.transformPoint(new DOMPoint(px * dpr, py * dpr));
      probe.setTransform(1, 0, 0, 1, 0, 0);
      if (probe.isPointInPath(p, d.x, d.y)) return id;
    }
    return null;
  };
  if (interactive) {
    cv.addEventListener('pointermove', (e) => {
      const r = cv.getBoundingClientRect();
      const id = figureAt(e.clientX - r.left, e.clientY - r.top);
      if (id !== hoverId) {
        hoverId = id;
        cv.style.cursor = id ? 'pointer' : '';
        if (id && e.pointerType === 'mouse' && poke(id)) voice(id, e.clientX);
      }
    });
    cv.addEventListener('pointerleave', () => {
      hoverId = null;
      cv.style.cursor = '';
    });
    cv.addEventListener('click', (e) => {
      const r = cv.getBoundingClientRect();
      const id = figureAt(e.clientX - r.left, e.clientY - r.top);
      if (id) {
        if (!launching()) pokes.delete(id);
        if (poke(id)) voice(id, e.clientX);
      }
    });
  }

  // --- the gait from the speed (units/s) ---
  const gaitOf = (s0: number, held: number | null, lx: { dig: number; slip: number; bark: number } | null = null): Gait => {
    // (dug in at a take-off, the legs go at the slip's pace in a scramble, whatever the team's own speed)
    const s = Math.max(s0, lx?.slip ?? 0);
    const trotK = smooth((s - 1.4) / 0.9);
    const lopeK = Math.max(smooth((s - 4.4) / 1.3), 0.85 * (lx?.dig ?? 0));
    const moveK = smooth(s / 0.25);
    const f = s < 0.04 ? 0 : Math.min(2.8, Math.max(1.0, 0.95 + 0.3 * s));
    const beta = lerp(lerp(0.66, 0.46, trotK), 0.3, lopeK);
    const walk = [0, 0.25, 0.5, 0.75];
    const trot = [0, 0.5, 0.5, 0.02];
    const lope = [0, 0.52, 0.08, 0.42];
    const offs = walk.map((w, i) => lerp(lerp(w, trot[i], trotK), lope[i], lopeK));
    return { speed: s0, f, beta, offs, trotK, lopeK, moveK, held, acc: acc / U, dig: lx?.dig ?? 0, slip: lx?.slip ?? 0, bark: lx?.bark ?? 0 };
  };

  // --- the standing life, scheduled per dog (seconds standing) ---
  const win = (t: number, a: number, b: number, ramp = 0.3) => smooth((t - a) / ramp) * smooth((b - t) / ramp);
  const lifeTargets = (i: number, t: number) => {
    const L = { sit: 0, lie: 0, look: 0, shake: 0, wag: 0, pant: 0 };
    if (t <= 0) return L;
    const cyc = (x: number, p: number) => x % p;
    switch (i) {
      case 0: // white leader: looks back at the musher, wags slowly
        L.look = win(cyc(t, 16), 1.4, 3.2, 0.2);
        L.wag = 0.25;
        break;
      case 1: // masked leader: wags, sits after a while
        L.wag = 0.35;
        L.sit = smooth((t - 7) / 0.4);
        L.look = win(cyc(t, 16), 9, 10.4, 0.2);
        break;
      case 2: // the tan dog sits
        L.sit = smooth((t - 3) / 0.4);
        L.wag = 0.1;
        break;
      case 3: // the wolf-grey shakes off the snow
        L.shake = win(cyc(t, 14), 2.0, 2.9, 0.12);
        L.wag = 0.15;
        break;
      case 4: // the black-and-white dog looks back
        L.look = win(cyc(t, 13), 4.8, 6.4, 0.2);
        L.wag = 0.4;
        break;
      case 5: // the barker lies down if left long enough
        L.lie = smooth((t - 9) / 0.6);
        break;
      case 6: // the odd-eyed wheel dog pants, tail going
        L.pant = smooth((t - 1) / 0.5);
        L.wag = 0.5;
        break;
      case 7: // the tan-legged wheel dog: a burst of wagging, a look back
        L.wag = 0.3 + 0.6 * win(t, 0.4, 3, 0.4);
        L.look = win(cyc(t, 15), 8, 9.4, 0.2);
        break;
    }
    return L;
  };

  // --- particles ---
  const kick = (x: number, y: number, dir: number, n: number, strength: number, puff: boolean, big = 1) => {
    for (let j = 0; j < n; j++) {
      const r = Math.random();
      flecks.push({
        x: x + (Math.random() - 0.5) * 0.1 * U,
        y: y - 0.02 * U,
        vx: -dir * (0.4 + Math.random() * 1.6) * U * strength,
        vy: -(0.8 + Math.random() * 1.8) * U * strength,
        g: 9 * U,
        r: (0.012 + r * 0.02) * U * big,
        age: 0,
        life: (0.5 + Math.random() * 0.5) * (big > 1 ? 1.3 : 1),
        rest: y + (Math.random() - 0.3) * 0.04 * U,
        settled: false,
      });
    }
    if (puff && puffs.length < 120)
      puffs.push({ x, y: y - 0.06 * U, vx: -dir * (0.3 + Math.random() * 0.6) * U * strength * (big > 1 ? 1.6 : 1), vy: -(0.15 + Math.random() * 0.3) * U * (big > 1 ? 2 : 1), r: (0.1 + Math.random() * 0.08) * U * (big > 1 ? 1.5 : 1), age: 0, life: 0.7 + Math.random() * 0.5, spray: big > 1 });
  };

  /** Whether any of the team's band of the strip is on screen (the moving team's scale: the strip's height). */
  const seenAt = (st: LayerState, r: DOMRect) => r.bottom > 0 && r.top + r.height * (1 - (0.16 + BAND_UP) * 0.245) < st.vh;
  /** The strip has gone out of view: the team is back beyond the left edge, and due a head start. */
  const gone = () => {
    if (runHeard) cue('team-away');
    runHeard = false;
    launchAt = -1;
    jackWaits = false;
    phase = 'off';
    pauseT = 0.5;
    ahead = true;
    ready = false;
    heading = false;
    // only scrolling seen with the team counts toward its pace
    lastScrollY = NaN;
    scrollV = 0;
  };
  /**
   * The head start: the team's own entry, run unseen. From beyond the left edge at its entering pace, at the
   * trot (no scroll quickens it), a sixtieth of a second at a time on its own clock, until the lead dog's nose
   * is HEAD_NOSE units into the column; nothing is drawn, everything else happens (the paws, the tails, the
   * prints, the kicked snow, the musher's pedalling). At most `steps` of it in one call (it is spread over a
   * few frames while the strip is still off screen, and finished at once if the strip is seen first); true
   * once it is done.
   */
  const headStart = (st: LayerState, r: DOMRect, steps = 600) => {
    ahead = false;
    if (!(W > 0)) return true;
    const t0 = performance.now();
    const u = H * 0.245;
    if (!heading) {
      heading = true;
      headMs = 0;
      phase = 'run';
      stood = false;
      C = cl - (TEAM_LEN / 2) * u - 0.4 * u;
      v = TROT * u * 0.8;
      acc = 0;
      prints.length = tracks.length = flecks.length = puffs.length = 0;
    }
    const h = 1 / 60;
    const there = () => C + (TEAM_LEN / 2) * u >= cl + HEAD_NOSE * u;
    for (let i = 0; i < steps && !there(); i++) {
      clock += h;
      run(st, h, r, true);
    }
    headMs += performance.now() - t0;
    if (there()) heading = false;
    return !heading;
  };
  const wantsHead = (st: LayerState, r: DOMRect) =>
    (ahead || heading) && !dbg && !(forceStill || st.reducedMotion || st.vw < 768 || governor().tier >= TIER_MAX) && seenAt(st, r);

  // --- one frame of simulation and drawing (`pre`: a step of the head start, simulated and not drawn) ---
  const run = (st: LayerState, dt: number, r: DOMRect, pre = false) => {
    const paint = !pre;
    const still = forceStill || st.reducedMotion || st.vw < 768 || governor().tier >= TIER_MAX;
    if (!still) ensureKeys();
    // the day ground is fixed for the room: read once, not every frame (a style read forces a recalc)
    const paperCss = (paperCss0 ??= getComputedStyle(room).getPropertyValue('--day-ground').trim() || '#f2f5f8');
    const paper: RGBA = parseColor(paperCss, [242, 245, 248, 1]);
    // scale: the strip's height sets it; fitted to the column when still
    U = Math.min(H * 0.245, still ? ((cr - cl) * 0.94) / (TEAM_LEN + 0.6) : Infinity);
    gy = H - 0.16 * U;

    // --- where the team is, and how fast ---
    const startX = cl - (TEAM_LEN / 2) * U - 0.4 * U;
    const endX = cr + (TEAM_LEN / 2) * U + 0.4 * U;
    if (still) {
      C = (cl + cr) / 2 + 0.3 * U;
      v = 0;
      acc = 0;
    } else if (dbg) {
      C = placeOf(st, r.top);
      v = 0;
      acc = 0;
    } else if (dt > 0 && pre) {
      // a step of the head start: the entry at the trot, whatever the scroll is doing
      const dv = TROT * U - v;
      const nv = v + Math.max(-2.0 * U * dt, Math.min(2.2 * U * dt, dv));
      acc = (nv - v) / dt;
      v = nv;
      C += v * dt;
    } else if (dt > 0) {
      // the scroll only nudges the pace: how fast, never which way
      const dy = Number.isFinite(lastScrollY) ? st.scrollY - lastScrollY : 0;
      lastScrollY = st.scrollY;
      sinceScroll = Math.abs(dy) > 0.5 ? 0 : sinceScroll + dt;
      scrollV += (Math.abs(dy) / dt - scrollV) * (1 - Math.exp(-dt / 0.5));
      const inView = seenAt(st, r);
      if (!Number.isFinite(C)) C = startX;
      // out of sight: back to the start; seen again, it is already under way (headStart, before this frame)
      if (!inView) gone();
      if (phase === 'off') {
        C = startX;
        v = 0;
        // come round after leaving on the right: from fully off the left, after its pause, as it always did
        if (inView && (pauseT -= dt) <= 0) {
          phase = 'run';
          stood = false;
          v = TROT * U * 0.8;
        }
      }
      let want = 0;
      const lt = launchAt >= 0 ? clock - launchAt : -1;
      if (lt >= LAUNCH.end) launchAt = -1;
      if (phase === 'run') {
        want = (TROT + (LOPE_MAX - TROT) * clamp01(scrollV / 2600)) * U;
        // the take-off's own program: dug in, the lunge to a lope, then the trot
        if (launchAt >= 0) want = (lt < LAUNCH.dig ? LAUNCH.creep : lt < LAUNCH.hold ? LAUNCH.peak : TROT) * U;
        const third = (cr - cl) / 3;
        if (!stood && sinceScroll > 0.9 && C > cl + third * 1.05 && C < cl + third * 1.8) {
          phase = 'stand';
          standT = 0;
          aloneT = 0;
        }
        if (C - (TEAM_LEN / 2) * U > cr + 0.3 * U || C > endX) {
          runHeard = false;
          phase = 'off';
          pauseT = 2.6;
          C = startX;
          v = 0;
        }
      }
      if (phase === 'stand') {
        want = 0;
        if (v < 0.05 * U) {
          standT += dt;
          // the visitor's hand resting on a figure (or the keyboard's focus on one) holds it as a poke does
          aloneT = hoverId || focusId ? 0 : aloneT + dt;
        }
        if ((sinceScroll < 0.15 && standT > 0.6) || aloneT > ALONE_S) {
          // (November 6, 2026) the take-off (LAUNCH): the dogs' barks and yips from the first frame as they drop and
          // dig in, then the runners and paws across the strip, gone as the team leaves the column; heard whether the
          // visitor's scroll set it off or the stand was left alone (the drawing barks either way). `dur`: about how
          // long the crossing takes, the lunge's lope then the trot.
          if (!pre) {
            const out = cr + (TEAM_LEN / 4) * U;
            const dur = Math.max(0, out - C - 1.6 * U) / (TROT * U) + 1.2;
            runHeard = true;
            cue('team-off', { x: r.left + C, x1: r.left + Math.min(cr, out), dur, t0: performance.now() });
          }
          endActs();
          if (v < 0.05 * U && !pre) {
            launchAt = clock;
            jackWaits = false;
            kicked = 0;
          }
          phase = 'run';
          stood = true;
        }
      }
      if (phase !== 'off') {
        const dv = want - v;
        const inLaunch = launchAt >= 0 && lt >= 0;
        const amax = (inLaunch ? (dv > 0 ? (lt < LAUNCH.dig ? 3 : LAUNCH.upAcc) : LAUNCH.downAcc) : dv > 0 ? 2.2 : 2.0) * U;
        const nv = Math.max(0, v + Math.max(-amax * dt, Math.min(amax * dt, dv)));
        acc = (nv - v) / dt;
        v = nv;
        if (want === 0 && v < 0.04 * U) v = 0;
        C += v * dt;
      }
    }
    let speed = Math.abs(v) / U;
    let held: number | null = null;
    if (dbg) {
      if (dbg.stand) speed = 0;
      else if (dbg.v !== null) speed = dbg.v / U;
      else if (dbg.phase !== null) speed = 7;
      if (dbg.phase !== null && Number.isFinite(dbg.phase)) held = dbg.phase;
    }
    travel += speed * dt;
    idle = speed < 0.05 ? idle + dt : 0;
    if (still || dbg?.stand) idle = Math.max(idle, idleQ ?? (still ? 3.5 : 4));
    if (idleQ !== null && speed < 0.05) idle = Math.max(idle, idleQ);
    // the take-off's envelopes (LAUNCH), from its clock: dug in, barking, the line snapped taut and its twang, the sled's
    // jerk after the dogs, Jack's grab and jolt and the camera's swing
    const lt = launchAt >= 0 ? clock - launchAt : -1;
    const lx = lt >= 0 && !still && !dbg
      ? {
          dig: smooth(lt / 0.07) * (1 - smooth((lt - 0.5) / 0.55)),
          slip: LAUNCH.slip * smooth(lt / 0.07) * (1 - smooth((lt - LAUNCH.dig) / 0.35)),
          bark: smooth(lt / 0.05) * (1 - smooth((lt - 0.95) / 0.5)),
        }
      : null;
    const tautL = lt >= 0 ? smooth(lt / 0.09) : 0;
    const twang = lt > 0.05 ? Math.exp(-(lt - 0.05) / 0.12) * Math.sin(TAU * 15 * (lt - 0.05)) : 0;
    const lag = lt >= 0 ? -0.1 * Math.sin(Math.PI * clamp01((lt - LAUNCH.dig) / 0.3)) + 0.035 * Math.sin(Math.PI * clamp01((lt - LAUNCH.dig - 0.3) / 0.3)) : 0;
    const jolt = lt >= 0 ? Math.sin(Math.PI * clamp01((lt - LAUNCH.dig + 0.02) / 0.5)) : 0;
    const grabK = lt >= 0 ? smooth((lt - LAUNCH.grab) / 0.1) * (1 - smooth((lt - (LAUNCH.end - 0.75)) / 0.45)) : 0;
    // (the camera on its strap swings out ahead of his chest as the sled jerks, and back, dying away)
    const swing = lt > LAUNCH.grab ? smooth((lt - LAUNCH.grab) / 0.12) * (0.42 + 0.62 * Math.exp(-(lt - LAUNCH.grab) / 0.65) * Math.sin(TAU * 1.5 * (lt - LAUNCH.grab) + 0.4)) : 0;
    const g = gaitOf(speed, held, lx);
    const t = clock;

    // --- the dogs' lives and acts ---
    dogs.forEach((d, i) => {
      const L = lives[i];
      const T = lifeTargets(i, idle);
      const id = ids[i];
      const k = still || dt === 0 ? 1 : 1 - Math.exp(-dt / (lx ? 0.07 : 0.25));
      L.sit = lerp(L.sit, T.sit * (1 - g.moveK), k);
      L.lie = lerp(L.lie, T.lie * (1 - g.moveK), still || dt === 0 ? 1 : 1 - Math.exp(-dt / (lx ? 0.09 : 0.5)));
      L.look = still ? (i === 0 ? 1 : 0) : lerp(L.look, T.look * (1 - g.moveK), k);
      L.shake = still ? 0 : lerp(L.shake, T.shake * (1 - g.moveK), still ? 1 : 1 - Math.exp(-dt / 0.08));
      L.wag = lerp(L.wag, T.wag * (1 - g.moveK), k);
      L.pant = lerp(L.pant, Math.max(T.pant * (1 - g.moveK), COATS[i].tongue > 0.9 ? g.lopeK : 0), k);
      if (still) {
        L.sit = i === 2 ? 1 : 0;
        L.lie = 0;
        L.wag = 0;
      }
      const p0 = pokes.get(id);
      const a = runAct.has(id) ? 'bark' : COATS[i].action;
      const dur = DUR[a];
      if (p0 !== undefined && t - p0 < dur) {
        L.act = a as Life['act'];
        L.actT = (t - p0) / dur;
      } else {
        L.act = null;
        if (p0 !== undefined) pokes.delete(id);
        runAct.delete(id);
      }
    });

    // --- musher and Jack ---
    const now = t;
    musher.lean = lerp(musher.lean, clamp01(0.2 + 0.45 * g.lopeK + 0.2 * g.trotK + Math.max(0, acc / U) * 0.06 + 0.35 * (lx?.dig ?? 0)), dt > 0 ? 1 - Math.exp(-dt / (lx ? 0.12 : 0.3)) : 1);
    musher.up = lerp(musher.up, idle > 0.8 ? 1 : 0, dt > 0 ? 1 - Math.exp(-dt / 0.5) : 1);
    musher.bob = (0.012 * Math.sin(travel * 2.3) + 0.01 * Math.sin(travel * 5.1 + 1)) * g.moveK;
    musher.shift = Math.sin(now * 1.1) * 0.6 * g.moveK + Math.sin(now * 0.4) * 0.3 * (1 - g.moveK);
    if (!still && !dbg && speed > 0.8 && speed < 4.6 && pedalT < 0 && now > nextPedal && lt < 0) pedalT = now;
    // the take-off: two quick kicks off the snow, at the lunge and as it lopes
    if (lt >= 0 && kicked < LAUNCH.kicks.length && lt >= LAUNCH.kicks[kicked]) {
      kicked++;
      pedalT = now;
    }
    musher.pedal = -1;
    if (pedalT >= 0) {
      const p = (now - pedalT) / (lt >= 0 ? 0.52 : 0.8);
      if (p >= 1) {
        pedalT = -1;
        nextPedal = now + 2.2 + hash(now) * 2.5;
      } else musher.pedal = p;
    }
    if (dbg && held !== null && speed > 0.8 && speed < 4.6) musher.pedal = held;
    const pw = pokes.get('musher');
    musher.wave = pw !== undefined && now - pw < DUR.wave ? (now - pw) / DUR.wave : -1;
    if (musher.wave < 0 && pw !== undefined) pokes.delete('musher');
    musher.look = musher.wave >= 0 ? smooth(musher.wave / 0.12) * smooth((1 - musher.wave) / 0.12) : 0;
    // Jack: the camera up; lowered now and then (and for a while when the team stands); panning
    if (!still && camDownT < 0 && now > nextCamDown) camDownT = now;
    let camWant = 1;
    if (camDownT >= 0) {
      const p = now - camDownT;
      if (p > 2.4) {
        camDownT = -1;
        nextCamDown = now + 6 + hash(now * 1.3) * 6;
      } else camWant = 0;
    }
    if (!still && idle > 2.2 && idle < 5.5) camWant = 0;
    const pj = pokes.get('jack');
    const jt = pj !== undefined && now - pj < DUR.jack ? (now - pj) / DUR.jack : -1;
    if (jt < 0 && pj !== undefined) pokes.delete('jack');
    if (jt >= 0) camWant = 1;
    if (jackWaits && lt >= LAUNCH.end - 0.5) {
      // poked while holding on: the camera is back up, and he takes the shot (heard, as it was the visitor's)
      jackWaits = false;
      if (poke('jack')) voice('jack', keyX('jack'));
    }
    jack.cam = still || dt === 0 ? camWant : lerp(jack.cam, camWant, 1 - Math.exp(-dt / 0.18));
    jack.pan = Math.sin(now * 0.7) * 0.8 * jack.cam;
    jack.turn = jt >= 0 ? smooth(jt / 0.15) * smooth((1 - jt) / 0.15) : 0;
    const wasShut = jack.shutter;
    jack.shutter = jt >= 0 && jt * DUR.jack > 0.5 ? jt * DUR.jack - 0.5 : -1;
    // the shutter fires: the print comes up from the lens (placed below, once the sled is drawn this frame)
    if (jack.shutter >= 0 && wasShut < 0 && !still && paint) print.want = true;
    jack.grab = grabK;
    jack.swing = swing;
    jack.jolt = jolt;
    musher.bob += -0.035 * jolt;

    // --- draw (a step of the head start draws nothing: `paint`) ---
    const L = lctx;
    if (paint) {
      L.setTransform(1, 0, 0, 1, 0, 0);
      L.clearRect(0, 0, layer.width, layer.height);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.beginPath();
      ctx.rect(cl, 0, cr - cl, H);
      ctx.clip();
    }

    // the trail: runner tracks and paw prints, fading on the white
    for (let i = prints.length - 1; i >= 0; i--) if (now - prints[i].t > 7 || prints.length > 500) prints.splice(i, 1);
    for (let i = tracks.length - 1; i >= 0; i--) if (now - tracks[i].t > 10) tracks.splice(i, 1);
    ctx.lineCap = 'round';
    for (let i = 1; paint && i < tracks.length; i++) {
      const a = tracks[i - 1];
      const b = tracks[i];
      if (Math.abs(a.x - b.x) > 40 || a.dir !== b.dir) continue;
      const al = 0.28 * (1 - (now - b.t) / 10);
      ctx.strokeStyle = `rgba(118,140,172,${al.toFixed(3)})`;
      ctx.lineWidth = Math.max(0.8, 0.03 * U);
      for (const dy of [0.0, -0.08]) {
        ctx.beginPath();
        ctx.moveTo(a.x, gy + (dy + 0.02) * U);
        ctx.lineTo(b.x, gy + (dy + 0.02) * U);
        ctx.stroke();
      }
    }
    if (paint) for (const p of prints) drawPrint(ctx, p, U, 0.42 * (1 - (now - p.t) / 7));

    // soft shadows on the snow under the dogs, the sled and the musher
    const shadow = (x: number, y: number, w: number, h: number, a: number) => {
      if (!paint) return;
      ctx.globalAlpha = a;
      ctx.drawImage(shadowImg, x - w / 2, y - h / 2, w, h);
      ctx.globalAlpha = 1;
    };
    PAIR_X.forEach((px) => {
      shadow(tx(px + FAR_DX + 0.35), gy + FAR_DY * U, 1.3 * U, 0.12 * U, 0.16);
      shadow(tx(px + 0.35), gy + 0.02 * U, 1.35 * U, 0.14 * U, 0.2);
    });
    shadow(tx(SLED_X - 1.9 + lag), gy, 4.2 * U, 0.2 * U, 0.2);

    // --- the dogs' skeletons for this frame (this also moves the paws and the tails) ---
    const poses = dogs.map((d, i) => d.pose(g, lives[i], t + i * 0.37, dt));
    // --- the team, into its own layer: far dogs, gangline, sled, near dogs ---
    if (paint) {
      L.lineCap = 'round';
      L.lineJoin = 'round';
      const base = new DOMMatrix().scale(dpr, dpr).translate(C, 0).scale(facing, 1).translate((TEAM_LEN / 2) * U, 0);
      const lw = Math.max(0.022, 1.0 / U);
      const lift = (id: FigureId) => (id === hoverId || id === focusId ? -0.035 : 0);
      const dogMat = (i: number) => {
        const pair = i >> 1;
        const far = i % 2 === 1;
        const x = PAIR_X[pair] + (far ? FAR_DX : 0);
        const s = far ? FAR_S : 1;
        return base
          .translate(x * U, gy + (far ? FAR_DY * U : 0) + lift(ids[i]) * U)
          .scale(U * s, U * s);
      };
      // far dogs
      for (const i of [1, 3, 5, 7]) {
        const m = dogMat(i);
        L.setTransform(m);
        dogs[i].draw(L, poses[i], paper, lives[i].act || ids[i] === hoverId || ids[i] === focusId ? 0.06 : 0.24, lw * 0.9);
        mats.set(ids[i], m);
        if (dogs[i].hit) hitPaths.set(ids[i], dogs[i].hit!);
      }
      // the gangline and the tug lines: taut on the pull, slack standing
      // (the take-off snaps it taut at once, and it twangs)
      const taut = Math.max(smooth(speed / 1.2), tautL);
      L.setTransform(base.scale(U, U).translate(0, gy / U));
      const red = `rgba(196,64,48,${(0.88).toFixed(2)})`;
      const gl: Pt[] = [];
      const sagY = (a: Pt, b: Pt, k: number): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + ((1 - taut) * 0.09 + 0.045 * twang) * k];
      const bridle: Pt = [SLED_X + 0.12 + lag, -0.2];
      gl.push(bridle);
      for (let p = 3; p >= 0; p--) {
        const tug: Pt = [PAIR_X[p] - 0.42, -0.5 + FAR_DY * 0.4];
        gl.push(sagY(gl[gl.length - 1], tug, 1), tug);
        const neck: Pt = [PAIR_X[p] + 0.85, -0.62];
        gl.push(sagY(tug, neck, 0.6), neck);
      }
      L.strokeStyle = red;
      L.lineWidth = lw * 1.25;
      L.beginPath();
      L.moveTo(gl[0][0], gl[0][1]);
      for (let i = 1; i < gl.length - 1; i += 2) L.quadraticCurveTo(gl[i][0], gl[i][1], gl[i + 1][0], gl[i + 1][1]);
      L.stroke();
      // far tugs, from each far dog's harness at the tail to the gangline
      const tugLine = (i: number) => {
        const pair = i >> 1;
        const far = i % 2 === 1;
        const P = poses[i];
        const s = far ? FAR_S : 1;
        const hx = PAIR_X[pair] + (far ? FAR_DX : 0);
        const a = P.F(-0.16, -0.2);
        const A: Pt = [hx + a[0] * s, (far ? FAR_DY : 0) + a[1] * s];
        const B: Pt = [PAIR_X[pair] - 0.42, -0.5 + FAR_DY * 0.4];
        L.beginPath();
        L.moveTo(A[0], A[1]);
        L.quadraticCurveTo((A[0] + B[0]) / 2, (A[1] + B[1]) / 2 + (1 - taut) * 0.07 + 0.03 * twang, B[0], B[1]);
        L.stroke();
      };
      L.lineWidth = lw * 0.9;
      L.strokeStyle = 'rgba(196,64,48,0.6)';
      [1, 3, 5, 7].forEach(tugLine);
      // the sled, Jack and the musher
      const sm = base.translate((SLED_X + lag) * U, gy + lift('musher') * 0 * U).scale(U, U);
      L.setTransform(sm);
      sled.draw(L, musher, jack, paper, lw, t);
      mats.set('musher', sm);
      mats.set('jack', sm);
      if (sled.musherHit) hitPaths.set('musher', sled.musherHit);
      if (sled.jackHit) hitPaths.set('jack', sled.jackHit);
      if (print.want) {
        // from the lens, to a place above the team (clear of every head) and inside the column
        print.want = false;
        const p = sm.transformPoint(new DOMPoint(sled.lens[0], sled.lens[1]));
        print.x0 = p.x / dpr;
        print.y0 = p.y / dpr;
        print.h = Math.max(54, Math.min(H * 0.38, 1.5 * U));
        print.w = print.h * PRINT.ar;
        const b = Math.max(3, print.w * 0.035);
        // (its left edge just behind the lens: ahead of him, clear of the musher behind)
        print.x = Math.min(cr - print.w / 2 - b - 8, Math.max(cl + print.w / 2 + b + 8, print.x0 + print.w / 2 - 0.25 * U));
        print.y = Math.max(print.h / 2 + b + 6, gy - 2.2 * U - print.h / 2 - b);
        print.at = now;
      }
      // near dogs, and their tugs over them
      for (const i of [6, 4, 2, 0]) {
        const m = dogMat(i);
        L.setTransform(m);
        dogs[i].draw(L, poses[i], paper, 0, lw);
        mats.set(ids[i], m);
        if (dogs[i].hit) hitPaths.set(ids[i], dogs[i].hit!);
      }
      L.setTransform(base.scale(U, U).translate(0, gy / U));
      L.lineWidth = lw * 1.0;
      L.strokeStyle = red;
      [6, 4, 2, 0].forEach(tugLine);
      // the howl, the bark: a few marks of the hand by the muzzle
      dogs.forEach((d, i) => {
        const P = poses[i];
        if (P.howlK > 0.3 || P.barkK > 0.3) {
          const m = dogMat(i);
          L.setTransform(m);
          const [mx, my] = d.mouth;
          L.strokeStyle = `rgba(22,26,34,${(0.5 * Math.max(P.howlK, P.barkK)).toFixed(3)})`;
          L.lineWidth = lw * 0.6;
          const n = P.howlK > 0.3 ? 3 : 2;
          for (let k = 0; k < n; k++) {
            const rr = 0.08 + k * 0.07 + ((t * 0.25) % 0.07);
            L.beginPath();
            if (P.howlK > 0.3) L.arc(mx, my, rr, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
            else L.arc(mx, my, rr, -0.6, 0.6);
            L.stroke();
          }
        }
      });

      // the paper's tooth, knocked out of the ink
      if (grainPat) {
        L.setTransform(1, 0, 0, 1, 0, 0);
        grainPat.setTransform(new DOMMatrix().translate(Math.round(C * dpr), 0).scale(dpr * 0.5, dpr * 0.5));
        L.globalCompositeOperation = 'destination-out';
        L.globalAlpha = 0.16;
        L.fillStyle = grainPat;
        L.fillRect(0, 0, layer.width, layer.height);
        L.globalAlpha = 1;
        L.globalCompositeOperation = 'source-over';
      }
      // the turn: a quick dip of the ink
      const dip = flipT >= 0 ? Math.abs(flipT - 0.16) / 0.16 : 1;
      ctx.globalAlpha = smooth(dip);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(layer, 0, 0);
      ctx.globalAlpha = 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // --- snow kicked up: paws lifting at a trot and faster, the runners, a shake ---
    if (!still && dt > 0) {
      const sp = speed;
      dogs.forEach((d, i) => {
        const pair = i >> 1;
        const far = i % 2 === 1;
        const s = far ? FAR_S : 1;
        const hx = PAIR_X[pair] + (far ? FAR_DX : 0);
        const yg = gy + (far ? FAR_DY * U : 0);
        for (const e of d.events) {
          const wx = tx(hx + e.x * s);
          if (e.down && sp > 0.3 && !dbg) prints.push({ x: wx + facing * 0.02 * U, y: yg + 0.025 * U, t: now, far, hind: e.hind, dir: facing });
          if (!e.down && lx && lx.dig > 0.2) {
            // dug in: every paw that comes up throws snow back, the leaders most
            const lead = pair === 0;
            kick(wx, yg, facing, lead ? 8 : 3, (lead ? 1.55 : 1.15) * (0.6 + 0.4 * lx.dig), Math.random() < (lead ? 0.9 : 0.45), lead ? 1.9 : 1.5);
          } else if (!e.down && sp > 1.3 && Math.random() < 0.6) kick(wx, yg, facing, sp > 4.4 ? 2 : 1, Math.min(1.3, sp / 5), sp > 3 && Math.random() < 0.5);
        }
        const P = poses[i];
        if (P.shake > 0.4 && Math.random() < dt * 40) {
          const a = P.F(0.2 + Math.random() * 0.5, -0.2);
          const wx = tx(hx + a[0] * s);
          const wy = yg + a[1] * s * U;
          const dir = Math.random() < 0.5 ? 1 : -1;
          flecks.push({ x: wx, y: wy, vx: dir * (0.5 + Math.random()) * U, vy: -(0.6 + Math.random() * 1.2) * U, g: 7 * U, r: (0.012 + Math.random() * 0.016) * U, age: 0, life: 0.7, rest: yg + 0.02 * U, settled: false });
        }
      });
      const tail = tx(SLED_X - 3.6);
      if (sp > 0.2 && !dbg) {
        const last = tracks[tracks.length - 1];
        if (!last || Math.abs(last.x - tail) > 4) tracks.push({ x: tail, t: now, dir: facing });
      }
      if (sp > 2.2 && Math.random() < dt * (6 + sp * 2)) kick(tx(SLED_X - 3.2 - Math.random() * 0.5), gy, facing, 1, Math.min(1.2, sp / 6), Math.random() < 0.4);
      if (sp > 3.5 && Math.random() < dt * 6) kick(tx(SLED_X - 0.6), gy, facing, 1, 0.6, true);
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.age += dt;
      if (p.age > p.life) {
        puffs.splice(i, 1);
        continue;
      }
      p.vx *= Math.exp(-dt * 2.2);
      p.vy *= Math.exp(-dt * 2.2);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (!paint) continue;
      const k = p.age / p.life;
      const rr = p.r * (1 + k * 1.6);
      ctx.globalAlpha = (p.spray ? 0.6 : 0.45) * (1 - k) * smooth(k / 0.1);
      ctx.drawImage(p.spray ? sprayImg : puffImg, p.x - rr, p.y - rr, rr * 2, rr * 2);
    }
    ctx.globalAlpha = 1;
    for (let i = flecks.length - 1; i >= 0; i--) {
      const f = flecks[i];
      f.age += dt;
      if (!f.settled) {
        f.vy += f.g * dt;
        f.vx *= Math.exp(-dt * 1.5);
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.vy > 0 && f.y >= f.rest) {
          f.y = f.rest;
          f.settled = true;
          f.age = 0;
          f.life = 1.6;
        }
      }
      if (f.age > f.life || flecks.length > 600) {
        flecks.splice(i, 1);
        continue;
      }
      if (!paint) continue;
      const a = f.settled ? 0.4 * (1 - f.age / f.life) : 0.68;
      ctx.fillStyle = `rgba(128,152,188,${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, TAU);
      ctx.fill();
    }
    if (!paint) return;
    // the print his shutter hands you (PRINT): out of the lens with a flash, up above the team, held, and gone
    const tp = print.at >= 0 ? now - print.at : -1;
    if (tp >= PRINT.end || still) print.at = -1;
    else if (tp >= 0) {
      const e = clamp01(tp / PRINT.up);
      const go = 1 - (1 - e) ** 3;
      const pop = e < 1 ? 1 + 0.08 * Math.sin(Math.PI * e) : 1;
      const out = smooth((tp - PRINT.hold) / (PRINT.end - PRINT.hold));
      const s = lerp(0.12, 1, go) * pop * (1 - 0.04 * out);
      const x = lerp(print.x0, print.x, go);
      const y = lerp(print.y0, print.y, go) - 2 * smooth((tp - PRINT.up) / 0.9) - 9 * out;
      const a = smooth(tp / 0.05) * (1 - out);
      // the flash at the lens
      if (tp < 0.14) {
        const k = tp / 0.14;
        ctx.globalAlpha = 0.85 * (1 - k);
        const rr = (0.16 + 0.3 * k) * U;
        ctx.drawImage(puffImg, print.x0 - rr, print.y0 - rr, rr * 2, rr * 2);
        ctx.globalAlpha = 1;
      }
      const b = Math.max(3, print.w * 0.035);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(lerp(-0.22, -0.045, go) + 0.01 * out);
      ctx.scale(s, s);
      ctx.globalAlpha = a;
      ctx.shadowColor = 'rgba(36,52,86,0.3)';
      ctx.shadowBlur = 12 * dpr * s;
      ctx.shadowOffsetY = 3 * dpr * s;
      ctx.fillStyle = '#f8f6f1';
      ctx.fillRect(-print.w / 2 - b, -print.h / 2 - b, print.w + 2 * b, print.h + 2 * b);
      ctx.shadowColor = 'transparent';
      if (printImg?.complete && printImg.naturalWidth) ctx.drawImage(printImg, -print.w / 2, -print.h / 2, print.w, print.h);
      else {
        ctx.fillStyle = '#c9d4e4';
        ctx.fillRect(-print.w / 2, -print.h / 2, print.w, print.h);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // --- the keys follow their figures ---
    if (keysBox) {
      const vis = (b: { x0: number; y0: number; x1: number; y1: number }, m: DOMMatrix) => {
        const pts = [new DOMPoint(b.x0, b.y0), new DOMPoint(b.x1, b.y0), new DOMPoint(b.x0, b.y1), new DOMPoint(b.x1, b.y1)].map((p) => m.transformPoint(p));
        const xs = pts.map((p) => p.x / dpr);
        const ys = pts.map((p) => p.y / dpr);
        return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      };
      ids.forEach((id, i) => {
        const btn = keys.get(id)!;
        const m = mats.get(id);
        if (!m) return;
        const b0 = i < 8 ? dogs[i].box : id === 'musher' ? sled.musherBox : sled.jackBox;
        const b = vis(b0, m);
        boxes.set(id, b);
        const x0 = Math.max(cl, b.x0);
        const x1 = Math.min(cr, b.x1);
        const show = x1 - x0 > 0.25 * (b.x1 - b.x0) && x1 > x0;
        const ti = show ? 0 : -1;
        if (btn.tabIndex !== ti) btn.tabIndex = ti;
        if (show) {
          btn.style.transform = `translate(${x0.toFixed(1)}px,${b.y0.toFixed(1)}px)`;
          btn.style.width = `${(x1 - x0).toFixed(1)}px`;
          btn.style.height = `${(b.y1 - b.y0).toFixed(1)}px`;
        }
      });
    }
  };

  const api = {
    step(ms: number) {
      if (!lastSt) return;
      const n = Math.max(1, Math.round(ms / (1000 / 60)));
      const r = measure();
      if (wantsHead(lastSt, r)) headStart(lastSt, r);
      for (let i = 0; i < n; i++) {
        clock += ms / 1000 / n;
        run(lastSt, ms / 1000 / n, r);
      }
    },
    poke: (id: FigureId) => poke(id),
    scrollRender() {
      if (!lastSt) return;
      run({ ...lastSt, vh: window.innerHeight, vw: window.innerWidth }, 0, measure());
    },
    state: () => ({ C, v, facing, speed: Math.abs(v) / U, idle, U, cl, cr, clock, ready, prints: prints.length, pokes: [...pokes.keys()], headMs, launch: launchAt >= 0 ? clock - launchAt : -1, flecks: flecks.length, print: print.at >= 0 ? { t: clock - print.at, x: print.x, y: print.y, w: print.w, h: print.h, H } : null }),
  };
  if (manual) (window as unknown as { __team: typeof api }).__team = api;
  // for checking the motion from outside (the captures read it): place, speed, facing
  (window as unknown as { __teamState: () => unknown }).__teamState = () => ({ ...api.state(), phase });

  let nextPoke = 0.8;
  return (st: LayerState) => {
    lastSt = st;
    const r = strip.getBoundingClientRect();
    const still = forceStill || st.reducedMotion || st.vw < 768 || governor().tier >= TIER_MAX;
    const moving = !still && !dbg && !manual;
    // off screen: nothing to draw; but the moving team is made ready from a screen and a half away (below)
    if ((r.bottom < -40 || r.top > st.vh + 40) && !(moving && r.bottom > -st.vh * HEAD_NEAR && r.top < st.vh * (1 + HEAD_NEAR))) {
      lastT = st.now;
      gone();
      return;
    }
    if (moving && !seenAt(st, r)) {
      // Near, not yet seen. The team is made ready once: its head start run (over three or four frames) and
      // that frame drawn, then held with its clock stopped until its band of the strip is on screen (a fast
      // scroll can show the page a frame or two before this code sees it there: the canvas must not be empty
      // then).
      lastT = st.now;
      if (ready && Math.round(r.width) === W && Math.round(r.height) === H) return;
      if (!heading) gone();
      const rr = measure();
      if (!headStart(st, rr, HEAD_STEPS)) return;
      stillKey = '';
      run(st, 0, rr);
      ready = true;
      return;
    }
    const rr = measure();
    const dt = lastT ? Math.min(0.05, Math.max(0, (st.now - lastT) / 1000)) : 0;
    lastT = st.now;
    if (manual) return;
    if (still) {
      // a still: drawn once per size and ground colour
      const key = `${W}x${H}|${cl}|${cr}|${getComputedStyle(room).getPropertyValue('--day-ground')}`;
      if (key === stillKey) return;
      stillKey = key;
      clock = 0;
      run(st, 0, rr);
      return;
    }
    // (November 5) a moving frame draws over the still: the next still (the governor back at 4) is drawn again
    stillKey = '';
    clock += dt;
    if (pokeQ && ids.includes(pokeQ) && clock > nextPoke) {
      pokes.delete(pokeQ);
      poke(pokeQ);
      nextPoke = clock + 4;
    }
    // into view: the team is already under way (its entry run unseen, on its own clock) before it is drawn;
    // made ready on the way here, it simply runs on from that frame
    if (wantsHead(st, rr)) headStart(st, rr);
    ready = false;
    run(st, dt, rr);
  };
}

/** A paw print: a heel pad and four toes ahead of it, the way the team went. */
function drawPrint(ctx: CanvasRenderingContext2D, p: Print, U: number, al: number) {
  if (al <= 0) return;
  const sc = (p.hind ? 0.85 : 1) * U * 0.026 * (p.far ? 0.9 : 1);
  ctx.fillStyle = `rgba(104,124,156,${(al * (p.far ? 0.7 : 1)).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, 1.2 * sc, 0.55 * sc, 0, 0, TAU);
  ctx.fill();
  for (const [dx, dy] of [
    [1.75, -0.8],
    [2.3, -0.28],
    [2.3, 0.28],
    [1.75, 0.8],
  ]) {
    ctx.beginPath();
    ctx.ellipse(p.x + dx * sc * p.dir, p.y + dy * sc * 0.5, 0.42 * sc, 0.26 * sc, 0, 0, TAU);
    ctx.fill();
  }
}
