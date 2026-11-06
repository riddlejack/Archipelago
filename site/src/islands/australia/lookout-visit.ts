// The way up to where he stood (November 6; Jack, November 5: "I do like the idea of actually having the spot
// accessible that I took the picture, if not even having myself taking it"; "having the exact spot where people
// actually take pictures here"). The lookout (lookout.ts) sits up on the clifftop 44 m behind his start view, and
// nothing told a visitor it was there. Lookout cut only.
//
// WHAT A VISITOR MEETS
//   the label   while the lookout is in view (and not hidden behind the cliff), a small chip in the site's type over
//               the spot, "Where I stood", on a short stem down to it (the key caps' white and ink: lab/islands.astro,
//               .keys kbd). A press on it, or a click on the decks near the spot (the bay at the foot of the steps,
//               the first of the boardwalk and the steps) or on him, starts the visit.
//   hovering    the decks near the spot or him: the boards round his feet warm, as if a little sun had come out on
//               them (one extra draw of the deck's own mesh, additive, only while hovered), and the pointer is a hand.
//   the offer   (?visit=offer, the default) the spot is behind the start view, so a visitor who never turns round
//               never sees the label: a few seconds after the island is theirs, the same words wait at the lower
//               right, over the islands strip, "Where I stood ->", until the first visit (or the label is on screen).
//
// THE VISIT. Every move is the rig's own flight (camera.ts beginFlight, fly, endFlight), as the descent's is:
//   1. from wherever the eye is to a stop over the steps three metres behind him and to his right, a little over
//      his eye, looking where he looks (the rig's own path: over the brink in an arc where it would meet the cliff),
//      in the descent's 3.5 s; the eye is the visitor's again if they take it (press, wheel, a fly key) on the way;
//   2. a short hold: him at the rail with his camera up, his view beyond;
//   3. a step to his eye (a flight through a path of this file's: up and forward over his right shoulder, round to a
//      hand's breadth in front of his lens, where all of him is behind the picture, and back into it, so nothing of him
//      is ever in the frame close up), landing on the cut's own
//      last frame: his photograph's crop for this window, his lens's distortion and its roll, the horizon dipped for
//      his height (engine.ts horizonDip, from the rig's frameRamp), exactly as the descent lands for the cut;
//   4. his photograph over the window (the cut's own rendition and crop), held a moment, then dissolved into the live
//      island: the stacks stay where they are, the sea starts to move. The proof that this is the spot;
//   5. the same step flown back, so the lens eases out and he comes back into the frame from the side, and the eye is
//      the visitor's at the stop, free to look round from the rail.
//   From step 2 to 5 (about six seconds) the rig is locked, as under the descent; a press, the wheel or a fly key
//   hurries it to its end (three times as fast, the photograph out at once). Escape (from the visit or from the stop)
//   flies back to where the visitor was when they clicked; R is the page's, back to the start view (page.ts home),
//   and ends any of it; Enter's descent and the About panel's match start from the camera as it is (camera.ts,
//   settleFlight) and end it. Reduced motion and the still tier: the same stops, cut to instead of flown.
//
// WHO IS THERE. The photographer session stands a figure of him with his camera at this vantage, his lens on the
// door's eye (touches/photographer.ts, not on this branch when this was written). The stop is behind and beside him and
// the step passes over his shoulder, never through him, so nothing here hides or moves him; behind him, he does not
// glance round (photographer.ts GLANCE_BEHIND). Nothing else in the scene changes.
//
// THE START VIEW is unchanged: the label stands over the spot, which is behind the camera at his start view, and the
// offer comes in OFFER_DELAY after the rig is let go (the intro's hand-over), so the film's last frame is the island's.
//
// COST. Nothing drawn until hovered (the warm boards, one draw of the deck's triangles, visible only then). A frame:
// one projection and a march of the line of sight over heightAt for the label (only while the spot is in front of
// the camera and within LABEL_FAR), and, while the pointer moves, one ray against the decks' outlines (no raycast of
// the mesh). The photograph is fetched at the click.
//
// Lab: ?visit=offer (the default) | label (the label and hover, no offer) | hover (nothing until the pointer is over
// the decks near the spot or him: then the warm boards and the label) | off. ?visitstop=<back>,<left>,<up>[,<dip>,
// <turn>] moves the stop (metres from his eye along his line of sight, to his left, up; degrees down and left). window.__visit: state(), start(), back(),
// at() (the stop, his eye, his feet), hit(x, y) (what a click there would do).
import { AdditiveBlending, Mesh, MeshBasicNodeMaterial, Vector3, type BufferGeometry } from 'three/webgpu';
import { float, length, normalLocal, positionLocal, positionWorld, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import type { EyePose, FlightPose, Vantage, Bounds } from '../camera';
import type { IslandContext } from '../types';
import { WIDTHS as SHOT_WIDTHS, shotIndex } from '../shot-width';
import { AXIS_TARGET, PHOTO, PHOTO_ROLL, VANTAGE } from './arrival';
import { maxDetail } from '../detail';
import walkFile from './lookout-walk.json';

type V2 = [number, number];
type V3 = [number, number, number];
type Mode = 'offer' | 'label' | 'hover' | 'off';
const MODES: readonly Mode[] = ['offer', 'label', 'hover', 'off'];
const DEFAULT_MODE: Mode = 'offer';

/** The words a visitor reads (the label over the spot and the offer at the lower right: one term for the one place). */
const WORDS = 'Where I stood';

/** The stop: metres from his eye back along his line of sight, to his left (negative: his right), and up; over the
 *  steps' edge, behind his right shoulder. From there he stands at the left third with his camera up (clear of the
 *  page's words at the top left), the stacks over his right shoulder and the cliff beyond (stills in the build's
 *  evidence folder, stops*.jpg: nearer, he filled the frame; to his left, the steps' handrail did). */
const STOP: V3 = [2.9, -0.7, 0.55];
/** The stop looks where his photograph's frame looks, STOP_DIP degrees lower and STOP_TURN to the left, so he is in
 *  the frame with his view. */
const STOP_DIP = 3;
const STOP_TURN = 8;
/** Leg 1: the descent's seconds, or this many from close by (within NEAR_START metres of the stop). */
const FLY_S = 3.5;
const FLY_NEAR_S = 2;
const NEAR_START = 25;
/** The hold at the stop, the step to his eye, the step back, s. */
const STAND_S = 0.7;
const STEP_S = 1.6;
const BACK_S = 1.4;
/** His photograph: in, held, dissolved into the live island, then a breath before the step back, ms. */
const PHOTO_IN_MS = 300;
const PHOTO_HOLD_MS = 900;
const PHOTO_OUT_MS = 1800;
const PHOTO_REST_MS = 250;
/** The longest the match waits for his photograph to decode, ms (then the step back without it). */
const PHOTO_WAIT_MS = 2500;
/** A hand on the locked part of the visit runs it this many times as fast. */
const HURRY = 3;
/** The label: shown from this far off and no nearer than this to his eye (at the stop he is right there), m. */
const LABEL_FAR = 1500;
const LABEL_NEAR = 9;
/** The label's stem, CSS px, and its anchor over his feet, m (a little over his head). */
const STEM_PX = 16;
const ANCHOR_UP = 1.95;
/** The offer: this long after the rig is let go, s. */
const OFFER_DELAY = 2.5;
/** A click counts on the decks within this many metres of his feet; on him within this radius, m. */
const HOT_R = 7;
const HIM_R = 0.5;
/** The warm boards: their radius about his feet (m), how fast they warm and cool (s), and their light (linear). */
const WARM_R = 2.4;
const WARM_TAU = 0.12;
const WARM_RGB: V3 = [0.56, 0.33, 0.11];
/** A press that travels farther than this is a drag, not a click, CSS px (camera.ts PICK_SLOP). */
const SLOP = 5;
/** Escape works from the stop until the eye has gone this far from it, m. */
const STOP_KEEP = 6;
/** The keys that fly the eye (camera.ts FLY_KEYS): one of them during the visit is a hand on it. */
const FLY_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyQ', 'Space', 'ShiftLeft', 'ShiftRight']);

const RAD = Math.PI / 180;

interface DeckRec {
  name: string;
  kind: 'bay' | 'walk' | 'steps';
  pts: V2[];
  y: number[];
  le: V2[];
  re: V2[];
}
const walk = walkFile as unknown as { decks: DeckRec[]; levels: Record<string, number> };

type Phase = 'idle' | 'fly' | 'stand' | 'step' | 'photo' | 'back' | 'free' | 'return';

/** Smoothstep's smoother cousin: 0 to 1 with no speed at either end. */
const ease = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
};

/** Whether (x, z) lies in a polygon (even-odd). */
function inside(poly: V2[], x: number, z: number): boolean {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) on = !on;
  }
  return on;
}

/** The heading (radians, camera.ts's: 0 toward -z, positive to the left) and pitch from p toward t. */
function facing(p: Vector3, t: Vector3): [number, number] {
  const dx = t.x - p.x;
  const dy = t.y - p.y;
  const dz = t.z - p.z;
  return [Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))];
}
/** The unit line of sight for a heading and pitch (radians). */
function sight(h: number, p: number, out = new Vector3()): Vector3 {
  const c = Math.cos(p);
  return out.set(-Math.sin(h) * c, Math.sin(p), -Math.cos(h) * c);
}

export function buildVisit(ctx: IslandContext): void {
  const q = ctx.query;
  const asked = q.get('visit');
  // Never in a recorded picture unless asked for: the recorders (tools/ship/flight-capture.mjs, fallback-capture.mjs)
  // load the live engine (live=1) or max detail and show every element under #island, so the label and the offer
  // would be in the intro film, the poster and the loops (the photographer's rule, touches/photographer.ts).
  const recording = q.get('live') === '1' || maxDetail(q);
  const mode: Mode = MODES.includes(asked as Mode) ? (asked as Mode) : asked === '0' || recording ? 'off' : DEFAULT_MODE;
  if (mode === 'off') return;
  const deck = ctx.world.getObjectByName('lookout deck') as Mesh | undefined;
  const door = ctx.def.descent;
  const canvas = ctx.renderer.domElement as HTMLCanvasElement;
  if (!deck || !door) return;
  /** the island's host, the canvas's parent: the engine puts the canvas in it after the build, so the label, the offer
   *  and the photograph go in on the first drawn frame (mountDom) */
  let host: HTMLElement | null = null;
  const rig = ctx.rig;
  const camera = ctx.camera;

  // ---- where everything is
  const eye = new Vector3(...VANTAGE);
  const axisAt = new Vector3(...AXIS_TARGET);
  const [axisH, axisP] = facing(eye, axisAt);
  const fwd = new Vector3(-Math.sin(axisH), 0, -Math.cos(axisH));
  const left = new Vector3(-fwd.z, 0, fwd.x).negate(); // right is (cos h, 0, -sin h); left its opposite
  const deckY = walk.levels.bay1 ?? eye.y - 1.32;
  const feet = new Vector3(eye.x, deckY, eye.z);
  const stopAsk = (q.get('visitstop') ?? '').split(',').map(Number);
  const asked3 = stopAsk.length >= 3 && stopAsk.every(Number.isFinite);
  const [sb, sl, su] = asked3 ? stopAsk : STOP;
  const stopDip = asked3 && stopAsk.length >= 4 ? stopAsk[3] : STOP_DIP;
  const stopTurn = asked3 && stopAsk.length >= 5 ? stopAsk[4] : STOP_TURN;
  const stop = eye.clone().addScaledVector(fwd, -sb).addScaledVector(left, sl).add(new Vector3(0, su, 0));
  // the decks near the spot a click counts on (the bay at the steps' foot, the first of the boardwalk, the steps)
  const near = walk.decks
    .filter((d) => d.le.length > 1)
    .map((d) => ({ name: d.name, poly: [...d.le, ...[...d.re].reverse()] as V2[], y: d.y.reduce((a, b) => Math.min(a, b), Infinity) }));

  /** His photograph's crop for a window of this aspect as tangents about his principal point (engine.ts cutFrame,
   *  for the def's own photograph at object-position 50% 50%). */
  const [pw, ph] = PHOTO.size;
  const crop = (a: number): Bounds => {
    let w = pw;
    let h = ph;
    if (pw / ph > a) w = ph * a;
    else h = pw / a;
    const x0 = (pw - w) * 0.5;
    const y0 = (ph - h) * 0.5;
    const [cx, cy] = PHOTO.centre;
    return [(x0 - cx) / PHOTO.k, (x0 + w - cx) / PHOTO.k, (cy - y0 - h) / PHOTO.k, (cy - y0) / PHOTO.k];
  };
  // his lens on the last frame, as the engine's cut draws it (engine.ts lensK1: ?lens=off, ?k1=, and only where the
  // arrival is the cut, for which the engine made the lens's pass at the mount)
  const k1Asked = Number(q.get('k1'));
  const cutArrival = q.get('arrival') !== 'cover' && (door.arrival ?? 'cut') === 'cut';
  const k1 = !cutArrival || q.get('lens') === 'off' ? 0 : Number.isFinite(k1Asked) && q.get('k1') !== null ? k1Asked : (PHOTO.k1 ?? 0);
  const doorFov = door.fov ?? 29.3;

  /** The stop's view: where his photograph's frame looks at this window's aspect (its centre's ray about his axis),
   *  STOP_DIP lower. */
  const stopView = (): [number, number] => {
    const b = crop(Math.max(0.2, (canvas.clientWidth || 16) / (canvas.clientHeight || 10)));
    const tx = (b[0] + b[1]) / 2;
    const ty = (b[2] + b[3]) / 2;
    return [axisH - Math.atan(tx) + stopTurn * RAD, axisP + Math.atan(ty) - stopDip * RAD];
  };

  // ---- the step: over his shoulder and round in front of his lens, then back into it
  /** The step's path, a cubic from the stop to his eye: up and forward past his shoulder (his raised elbow is 0.3 to
   *  0.4 m out from his head: a first path at the lens's height 0.6 m to his side cut through his arm, and the near
   *  plane sliced his hand, stills step*.jpg), round to a hand's breadth in front of his lens, where all of him is
   *  behind the picture, and back into the lens. Control points in his frame: metres along his line of sight, to his
   *  left (the stop's side), up. */
  const side = Math.sign(sl || 1);
  const inHisFrame = (f: number, l: number, u: number): Vector3 => eye.clone().addScaledVector(fwd, f).addScaledVector(left, l).add(new Vector3(0, u, 0));
  const c1 = inHisFrame(-1.0, side * Math.max(0.9, Math.abs(sl)), Math.max(0.85, su + 0.3));
  const c2 = inHisFrame(0.35, side * 0.25, 0.15);
  const beside = c2;
  const stepPath = (from: [number, number]) => (p: number): FlightPose => {
    const e = ease(p);
    const u = 1 - e;
    const at = new Vector3()
      .addScaledVector(stop, u * u * u)
      .addScaledVector(c1, 3 * u * u * e)
      .addScaledVector(c2, 3 * u * e * e)
      .addScaledVector(eye, e * e * e);
    // the view eased from the stop's to his axis (the rig puts the frame's crop and lens on it)
    const h = from[0] + (axisH - from[0]) * e;
    const pt = from[1] + (axisP - from[1]) * e;
    const t = sight(h, pt).multiplyScalar(300).add(at);
    return { position: at.toArray() as V3, target: t.toArray() as V3 };
  };
  const stepVantage = (): Vantage => ({
    position: eye.toArray() as V3,
    target: axisAt.toArray() as V3,
    fov: doorFov,
    roll: cutArrival ? PHOTO_ROLL : 0,
    frame: (aspect: number) => crop(aspect),
    k1,
    path: stepPath(stopView()),
  });

  // ---- what the visitor sees: the label, the offer, his photograph, the warm boards
  const style = document.createElement('style');
  style.textContent = `
.visit-label{position:absolute;left:0;top:0;z-index:2;display:flex;flex-direction:column;align-items:center;pointer-events:none;opacity:0;transition:opacity 260ms ease;will-change:transform}
.visit-label[data-on]{opacity:1}
.visit-label[data-on] .visit-chip{pointer-events:auto}
.visit-chip{appearance:none;margin:0;padding:6px 11px 7px;border:1px solid rgb(0 0 0 / 0.16);border-radius:999px;background:var(--over-ink,#fbfaf7);box-shadow:0 1px 2px rgb(0 0 0 / 0.38);color:var(--g12,#1d1c1a);font:500 var(--t-label,13px)/1 var(--sans,ui-sans-serif,system-ui,sans-serif);letter-spacing:0.01em;white-space:nowrap;cursor:pointer;transition:transform 180ms ease,box-shadow 180ms ease}
.visit-chip:focus-visible{outline:2px solid var(--g12,#1d1c1a);outline-offset:2px}
.visit-label[data-hot] .visit-chip,.visit-chip:hover{transform:translateY(-2px);box-shadow:0 3px 8px rgb(0 0 0 / 0.34)}
.visit-stem{width:1.5px;height:${STEM_PX}px;background:var(--over-ink,#fbfaf7);box-shadow:0 0 1.5px rgb(0 0 0 / 0.55)}
.visit-offer{position:absolute;right:32px;z-index:2;opacity:0;pointer-events:none;transition:opacity 600ms ease}
.visit-offer[data-on]{opacity:1;pointer-events:auto}
.visit-offer .visit-chip{padding:8px 13px 9px}
.visit-photo{position:fixed;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 50%;pointer-events:none;opacity:0;z-index:1;will-change:opacity}
`;
  const label = document.createElement('div');
  label.className = 'visit-label';
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'visit-chip';
  chip.textContent = WORDS;
  chip.setAttribute('aria-label', 'Where I stood for the photograph: go there');
  const stem = document.createElement('div');
  stem.className = 'visit-stem';
  label.append(chip, stem);
  const offer = document.createElement('div');
  offer.className = 'visit-offer';
  const offerChip = document.createElement('button');
  offerChip.type = 'button';
  offerChip.className = 'visit-chip';
  offerChip.textContent = `${WORDS} →`;
  offerChip.setAttribute('aria-label', 'Where I stood for the photograph: go there');
  offer.appendChild(offerChip);
  const mountDom = (): boolean => {
    if (host) return true;
    host = canvas.parentElement;
    if (!host) return false;
    host.append(style, label);
    if (mode === 'offer') host.appendChild(offer);
    return true;
  };

  // the warm boards: the deck's own mesh again, lifted a centimetre, adding a warm light that falls off from his feet
  // over WARM_R, on the tops of the boards only
  const warm = uniform(0);
  const warmMat = new MeshBasicNodeMaterial();
  warmMat.name = 'lookout visit warm boards';
  warmMat.transparent = true;
  warmMat.depthWrite = false;
  warmMat.blending = AdditiveBlending;
  warmMat.fog = false;
  warmMat.positionNode = positionLocal.add(vec3(0, 0.012, 0));
  const fall = smoothstep(float(WARM_R), float(WARM_R * 0.2), length(positionWorld.xz.sub(vec2(feet.x, feet.z))));
  warmMat.colorNode = vec3(...WARM_RGB).mul(fall).mul(smoothstep(float(0.6), float(0.9), normalLocal.y)).mul(warm);
  const warmMesh = new Mesh(deck.geometry as BufferGeometry, warmMat);
  warmMesh.name = 'lookout visit warm boards';
  warmMesh.renderOrder = (deck.renderOrder ?? 0) + 1;
  warmMesh.frustumCulled = deck.frustumCulled;
  warmMesh.castShadow = false;
  warmMesh.receiveShadow = false;
  warmMesh.visible = false;
  (deck.parent ?? ctx.world).add(warmMesh);
  ctx.onDispose(() => warmMat.dispose());

  // ---- state
  let phase: Phase = 'idle';
  let t = 0;
  let speed = 1;
  let legS = FLY_S;
  let pre: EyePose | null = null;
  let iLocked = false;
  let visited = false;
  let unlockedFor = 0;
  let hot = 0;
  let hotWanted = false;
  let labelShown = false;
  let photo: { img: HTMLImageElement; ready: Promise<boolean>; decoded: boolean; laid: boolean; out: boolean } | null = null;
  let pointer: { x: number; y: number } | null = null;
  /** the checks' stepped clock (null: the drawn frames' own) */
  let stepped: number | null = null;
  let chipHover = false;
  let cursorOurs = false;
  /** Escape during the locked part: the step back first, then home */
  let backAfter = false;
  let press: { id: number; x: number; y: number } | null = null;
  const reduced = (): boolean => ctx.governor.spec.still || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cuts = false;

  const lock = (on: boolean): void => {
    if (on && !rig.locked) {
      rig.locked = true;
      iLocked = true;
    } else if (!on && iLocked) {
      iLocked = false;
      if (ctx.descent === 0) rig.locked = false;
    }
  };

  /** His photograph, the cut's own rendition: the least width that covers the window's device pixels. */
  const loadPhoto = (): void => {
    if (photo || !host) return;
    const img = document.createElement('img');
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.decoding = 'async';
    img.className = 'visit-photo';
    const cssW = canvas.clientWidth || window.innerWidth;
    const cssH = canvas.clientHeight || window.innerHeight;
    const need = cssW * Math.min(window.devicePixelRatio || 1, 2) * Math.max(1, pw / ph / (cssW / cssH));
    let listed: number[] | undefined;
    try {
      listed = (JSON.parse(document.querySelector('[data-photo-widths]')?.textContent || '{}') as Record<string, number[]>)[PHOTO.id];
    } catch {
      listed = undefined;
    }
    const widths = listed?.length ? [...listed].sort((a, b) => a - b) : [...SHOT_WIDTHS];
    const base = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
    const one = { img, ready: Promise.resolve(false), decoded: false, laid: false, out: false };
    one.ready = new Promise<boolean>((done) => {
      const at = (j: number): void => {
        img.src = `${base}/photos/${PHOTO.id}/${widths[j]}.webp`;
        img.decode().then(
          () => {
            one.decoded = true;
            done(true);
          },
          () => (j > 0 && photo === one ? at(j - 1) : done(false)),
        );
      };
      at(shotIndex(widths, need));
    });
    host.appendChild(img);
    photo = one;
  };
  const dropPhoto = (ms: number): void => {
    const p = photo;
    photo = null;
    if (!p) return;
    if (!ms || !p.laid) {
      p.img.remove();
      return;
    }
    p.img.style.transition = `opacity ${ms}ms ease`;
    p.img.style.opacity = '0';
    setTimeout(() => p.img.remove(), ms + 60);
  };

  const poseAt = (at: Vector3, view: [number, number], fov: number): EyePose => ({
    eye: at.toArray() as V3,
    heading: view[0] / RAD,
    pitch: view[1] / RAD,
    fov,
  });
  const stopFov = (): number => pre?.fov ?? rig.pose().fov;
  const stopPose = (): EyePose => poseAt(stop, stopView(), stopFov());

  /** Start the visit from wherever the eye is. */
  const start = (): boolean => {
    if (phase !== 'idle' && phase !== 'free') return false;
    if (rig.locked || ctx.descent > 0) return false;
    const now = rig.pose();
    if (phase === 'idle' || !pre) pre = now;
    visited = true;
    cuts = reduced();
    speed = 1;
    t = 0;
    loadPhoto();
    setHot(false);
    const here = new Vector3(...now.eye);
    const far = here.distanceTo(stop);
    if (far < 0.3) {
      rig.setPose(stopPose());
      phase = 'stand';
    } else if (cuts) {
      rig.setPose(stopPose());
      phase = 'stand';
    } else {
      legS = far < NEAR_START ? FLY_NEAR_S : (door.seconds ?? FLY_S);
      const [h, p] = stopView();
      rig.beginFlight({ position: stop.toArray() as V3, target: sight(h, p).multiplyScalar(300).add(stop).toArray() as V3, fov: stopFov() }, legS, ctx.heightAt);
      phase = 'fly';
    }
    ctx.requestFrame();
    return true;
  };

  /** Back to where the visitor was when they clicked (Escape). */
  const goBack = (): boolean => {
    if (!pre || phase === 'idle' || phase === 'return') return false;
    if (phase === 'step' || phase === 'photo' || phase === 'back') {
      // the step first, fast, so the lens eases out and the eye is the stop's; then home
      speed = HURRY;
      backAfter = true;
      return true;
    }
    if (phase === 'fly' || phase === 'stand') rig.setPose(rig.pose());
    flyHome();
    return true;
  };
  const flyHome = (): void => {
    const p = pre;
    if (!p) {
      phase = 'idle';
      return;
    }
    const at = new Vector3(...p.eye);
    const here = new Vector3(...rig.pose().eye);
    if (cuts || here.distanceTo(at) < 0.3) {
      rig.setPose(p);
      end();
      return;
    }
    const tgt = sight(p.heading * RAD, p.pitch * RAD).multiplyScalar(Math.max(50, at.distanceTo(eye))).add(at);
    legS = here.distanceTo(at) < NEAR_START ? FLY_NEAR_S : (door.seconds ?? FLY_S);
    rig.beginFlight({ position: p.eye, target: tgt.toArray() as V3, fov: p.fov }, legS, ctx.heightAt);
    phase = 'return';
    t = 0;
    speed = 1;
  };
  const end = (): void => {
    phase = 'idle';
    pre = null;
    backAfter = false;
    lock(false);
    dropPhoto(250);
  };
  /** Someone else took the camera (R's setPose, the descent, the About panel's match): forget the visit, touch
   *  nothing of the rig's but the lock this took. */
  const abort = (): void => {
    if (ctx.descent > 0 || (rig.locked && !iLocked)) iLocked = false;
    phase = 'idle';
    pre = null;
    backAfter = false;
    lock(false);
    dropPhoto(0);
  };

  // ---- the hand during the visit (before the rig sees it: capture on the window)
  const hand = (): void => {
    if (phase === 'fly' || phase === 'stand' || phase === 'return') {
      // the eye is theirs where it is (a flight's last frame on this leg has no photograph's crop: the pose is exact)
      if (rig.flying) rig.setPose(rig.pose());
      end();
    } else if (phase === 'step' || phase === 'photo' || phase === 'back') {
      speed = HURRY;
    }
  };
  const visiting = (): boolean => phase !== 'idle' && phase !== 'free';
  const onDownCapture = (e: PointerEvent): void => {
    if (!visiting() || e.target !== canvas) return;
    hand();
  };
  const onWheelCapture = (e: WheelEvent): void => {
    if (!visiting() || e.target !== canvas) return;
    hand();
  };
  const onKeyCapture = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') return;
    if (visiting() && (FLY_CODES.has(e.code) || (rig.arrows && /^Arrow(Up|Down)$/.test(e.code)))) hand();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (phase === 'idle' || phase === 'return') return;
    if (phase === 'free' && new Vector3(...rig.pose().eye).distanceTo(stop) > STOP_KEEP) return;
    if (goBack()) e.preventDefault();
  };
  window.addEventListener('pointerdown', onDownCapture, true);
  window.addEventListener('wheel', onWheelCapture, { capture: true, passive: true });
  window.addEventListener('keydown', onKeyCapture, true);
  window.addEventListener('keydown', onKey);

  // ---- hover and click on the island
  const ray = { o: new Vector3(), d: new Vector3() };
  /** The line of sight through a client point. */
  const rayAt = (cx: number, cy: number): void => {
    const r = canvas.getBoundingClientRect();
    ray.o.setFromMatrixPosition(camera.matrixWorld);
    ray.d.set(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2, 0.5).unproject(camera).sub(ray.o).normalize();
  };
  /** Whether the ground stands in front of the point at distance s along the ray (a march over heightAt). */
  const groundFirst = (o: Vector3, d: Vector3, s: number): boolean => {
    const n = Math.min(48, Math.max(8, Math.ceil(s / 6)));
    for (let k = 1; k < n; k++) {
      const u = (s * k) / n;
      if (s - u < 1.5) break;
      const y = o.y + d.y * u;
      if (ctx.heightAt(o.x + d.x * u, o.z + d.z * u) > y + 0.2) return true;
    }
    return false;
  };
  /** What a pointer at a client point is over: him, the decks near the spot, or nothing. */
  const hitAt = (cx: number, cy: number): 'him' | 'deck' | null => {
    rayAt(cx, cy);
    const { o, d } = ray;
    // him: a ray against an upright cylinder about his feet, from the deck to over his head
    const ox = o.x - feet.x;
    const oz = o.z - feet.z;
    const a = d.x * d.x + d.z * d.z;
    const b = 2 * (ox * d.x + oz * d.z);
    const c = ox * ox + oz * oz - HIM_R * HIM_R;
    const disc = b * b - 4 * a * c;
    if (a > 1e-9 && disc >= 0) {
      const s = (-b - Math.sqrt(disc)) / (2 * a);
      const y = o.y + d.y * s;
      if (s > 0 && y > feet.y - 0.1 && y < eye.y + 0.35 && !groundFirst(o, d, s)) return 'him';
    }
    // the decks: the ray at each deck's level, inside its outline, within HOT_R of his feet
    if (Math.abs(d.y) < 1e-6) return null;
    for (const k of near) {
      const s = (k.y - o.y) / d.y;
      if (s <= 0) continue;
      const x = o.x + d.x * s;
      const z = o.z + d.z * s;
      if (Math.hypot(x - feet.x, z - feet.z) > HOT_R) continue;
      if (!inside(k.poly, x, z)) continue;
      if (!groundFirst(o, d, s)) return 'deck';
    }
    return null;
  };
  const onMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' || e.buttons !== 0) {
      pointer = null;
      return;
    }
    pointer = { x: e.clientX, y: e.clientY };
  };
  const onLeave = (): void => {
    pointer = null;
  };
  const onDown = (e: PointerEvent): void => {
    if (e.button !== 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onUp = (e: PointerEvent): void => {
    const p = press;
    press = null;
    if (!p || p.id !== e.pointerId || Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP) return;
    if (phase !== 'idle' && phase !== 'free') return;
    if (rig.locked || ctx.descent > 0) return;
    if (hitAt(e.clientX, e.clientY)) start();
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  const onChip = (e: MouseEvent): void => {
    e.preventDefault();
    start();
  };
  chip.addEventListener('click', onChip);
  offerChip.addEventListener('click', onChip);
  chip.addEventListener('pointerenter', () => (chipHover = true));
  chip.addEventListener('pointerleave', () => (chipHover = false));
  const setHot = (on: boolean): void => {
    hotWanted = on;
    if (on !== cursorOurs) {
      cursorOurs = on;
      canvas.style.cursor = on ? 'pointer' : '';
    }
  };

  ctx.onDispose(() => {
    window.removeEventListener('pointerdown', onDownCapture, true);
    window.removeEventListener('wheel', onWheelCapture, { capture: true } as EventListenerOptions);
    window.removeEventListener('keydown', onKeyCapture, true);
    window.removeEventListener('keydown', onKey);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerleave', onLeave);
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointerup', onUp);
    if (cursorOurs) canvas.style.cursor = '';
    label.remove();
    offer.remove();
    style.remove();
    photo?.img.remove();
    photo = null;
  });

  // ---- the label's place
  const anchor = new Vector3(feet.x, feet.y + ANCHOR_UP, feet.z);
  const ndc = new Vector3();
  const toSpot = new Vector3();
  /** Where the label stands this frame (CSS px), or null: not in view, too near or far, behind the cliff. */
  const labelAt = (): [number, number] | null => {
    const camAt = camera.position;
    const dist = camAt.distanceTo(anchor);
    if (dist < LABEL_NEAR || dist > LABEL_FAR) return null;
    toSpot.subVectors(anchor, camAt).divideScalar(dist);
    ndc.copy(anchor).project(camera);
    if (ndc.z < -1 || ndc.z > 1 || Math.abs(ndc.x) > 0.96 || Math.abs(ndc.y) > 0.96) return null;
    const r = canvas.getBoundingClientRect();
    const x = (ndc.x * 0.5 + 0.5) * r.width;
    const y = (0.5 - ndc.y * 0.5) * r.height;
    // under the page's band of words, or over its strip at the foot: not shown
    if (y - STEM_PX - 30 < ctx.frame.top) return null;
    if (y > footTop() - 8) return null;
    if (groundFirst(camAt, toSpot, dist)) return null;
    return [x, y];
  };
  /** The top of the page's strip at the foot of the window (CSS px; the islands page's [data-strip] or its foot). */
  let footAt = { ms: -1e9, y: 0 };
  const footTop = (): number => {
    const now = performance.now();
    if (now - footAt.ms < 500) return footAt.y;
    let y = canvas.getBoundingClientRect().bottom;
    for (const el of document.querySelectorAll<HTMLElement>('[data-strip], .frame-foot')) {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.top > window.innerHeight * 0.5) y = Math.min(y, r.top);
    }
    footAt = { ms: now, y };
    return y;
  };

  // ---- every drawn frame
  ctx.onFrame((frameDt) => {
    // (the checks' stepped clock: __visit.step(s) advances the visit by s on the next drawn frame, and nothing else does)
    const dt = stepped === null ? frameDt : stepped;
    if (stepped !== null) stepped = 0;
    if (!mountDom()) return;
    if (rig.locked && !iLocked) unlockedFor = 0;
    else unlockedFor += dt;

    // someone else took the camera
    if (visiting()) {
      const flyingNow = phase === 'fly' || phase === 'step' || phase === 'photo' || phase === 'back' || phase === 'return';
      if (ctx.descent > 0 || (rig.locked && !iLocked) || (flyingNow && !rig.flying)) abort();
      else if (phase === 'stand' && new Vector3(...rig.pose().eye).distanceTo(stop) > 0.05) abort();
    }

    // the visit
    if (visiting()) {
      ctx.requestFrame();
      t += dt * speed;
      if (phase === 'fly') {
        const p = Math.min(1, t / legS);
        rig.fly(p);
        if (p >= 1) {
          rig.setPose(stopPose());
          phase = 'stand';
          t = 0;
        }
      } else if (phase === 'stand') {
        if (t >= STAND_S) {
          lock(true);
          rig.beginFlight(stepVantage(), STEP_S);
          if (cuts) rig.fly(1);
          phase = 'step';
          t = 0;
        }
      } else if (phase === 'step') {
        const p = cuts ? 1 : Math.min(1, t / STEP_S);
        rig.fly(p);
        if (p >= 1) {
          phase = 'photo';
          t = 0;
        }
      } else if (phase === 'photo') {
        // held on his frame (again each frame: a resize changes the window's crop)
        rig.fly(1);
        const ms = t * 1000;
        const ph_ = photo;
        if (!ph_) {
          if (ms > PHOTO_REST_MS) {
            phase = 'back';
            t = 0;
          }
        } else if (!ph_.laid) {
          if (ph_.decoded) {
            ph_.laid = true;
            t = 0;
          } else if (ms > PHOTO_WAIT_MS) dropPhoto(0);
        }
        if (photo?.laid) {
          // in, held, dissolved into the live island (the opacity is this clock's, so a hand hurries it)
          const k = t * 1000;
          const o = cuts
            ? k < PHOTO_IN_MS + PHOTO_HOLD_MS + PHOTO_OUT_MS / 2 ? 1 : 0
            : k < PHOTO_IN_MS ? ease(k / PHOTO_IN_MS)
              : k < PHOTO_IN_MS + PHOTO_HOLD_MS ? 1
                : 1 - ease((k - PHOTO_IN_MS - PHOTO_HOLD_MS) / PHOTO_OUT_MS);
          photo.out = k > PHOTO_IN_MS + PHOTO_HOLD_MS;
          photo.img.style.opacity = o.toFixed(4);
          if (k > PHOTO_IN_MS + PHOTO_HOLD_MS + PHOTO_OUT_MS + PHOTO_REST_MS) {
            dropPhoto(0);
            phase = 'back';
            t = 0;
          }
        }
      } else if (phase === 'back') {
        const p = cuts ? 0 : Math.max(0, 1 - t / BACK_S);
        rig.fly(p);
        if (p <= 0) {
          rig.endFlight();
          lock(false);
          if (backAfter) {
            backAfter = false;
            flyHome();
          } else {
            phase = 'free';
            t = 0;
            speed = 1;
          }
        }
      } else if (phase === 'return') {
        const p = Math.min(1, t / legS);
        rig.fly(p);
        if (p >= 1) {
          if (pre) rig.setPose(pre);
          end();
        }
      }
    } else if (phase === 'free' && new Vector3(...rig.pose().eye).distanceTo(stop) > STOP_KEEP) {
      // gone from the stop by the hand: Escape is no longer a way back
      phase = 'idle';
      pre = null;
    }

    // the pointer over the decks or him (once a frame, only while it moves or the view does)
    const can = !visiting() && !rig.locked && ctx.descent === 0;
    let over = false;
    if (can && pointer) over = hitAt(pointer.x, pointer.y) !== null;
    setHot(can && (over || chipHover));
    hot += ((hotWanted ? 1 : 0) - hot) * (1 - Math.exp(-Math.min(0.1, dt) / WARM_TAU));
    if (!hotWanted && hot < 0.002) hot = 0;
    warm.value = hot;
    warmMesh.visible = hot > 0;
    if (hot > 0 && hot < 1) ctx.requestFrame();

    // the label
    const at = can && (mode !== 'hover' || hotWanted || hot > 0.05) ? labelAt() : null;
    if (at) {
      label.style.transform = `translate3d(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px, 0) translate(-50%, -100%)`;
      if (!labelShown) {
        labelShown = true;
        label.dataset.on = '';
      }
    } else if (labelShown) {
      labelShown = false;
      delete label.dataset.on;
    }
    if (hotWanted) label.dataset.hot = '';
    else delete label.dataset.hot;

    // the offer
    if (mode === 'offer') {
      const show = can && !visited && phase === 'idle' && unlockedFor > OFFER_DELAY && !labelShown;
      if (show) offer.style.bottom = `${Math.max(16, window.innerHeight - footTop() + 16)}px`;
      if (show !== offer.hasAttribute('data-on')) {
        if (show) offer.dataset.on = '';
        else delete offer.dataset.on;
      }
    }
  });

  // checks
  (window as unknown as { __visit?: unknown }).__visit = {
    state: () => ({ mode, phase, t, speed, pre, hot, label: labelShown, offer: offer.hasAttribute('data-on'), photo: photo ? { laid: photo.laid, out: photo.out, decoded: photo.decoded, opacity: getComputedStyle(photo.img).opacity } : null, locked: rig.locked, iLocked, pose: rig.pose() }),
    start,
    back: goBack,
    at: () => ({ stop: stop.toArray(), eye: eye.toArray(), feet: feet.toArray(), beside: beside.toArray(), stopPose: stopPose() }),
    hit: (x: number, y: number) => hitAt(x, y),
    /** The checks' stepped clock: on, the visit (and the warm boards, the offer's delay) move only by step(s). */
    stepped: (on: boolean) => {
      stepped = on ? 0 : null;
    },
    step: (s: number) => {
      stepped = (stepped ?? 0) + s;
      ctx.requestFrame();
    },
  };
}
