// The Wyoming room, the two spikes joined (October 9, 2026). Lab page: wyoming-room.astro.
//
// ONE engine mount. His river bend photograph covers the window. Under it, before anything can move: the ride's first
// pieces are drawn (the engine paused, full pixels, a parallel lens; _wyoming-room-ride.ts is where that was worked
// out) and laid on the page; then the engine is put at the move's resolution and the move's path is run once unseen.
// The first scroll intent dissolves the photograph and plays ONE move on a clock while the page is held at its top
// (the hold is the tilt spike's, _wyoming-room-tilt.ts). The move ENDS ON THE FIRST PIECE'S CAMERA:
//
//   the camera at v (0 his pose, 1 the ride) is a point A(v) kept at the window's middle, a direction (his heading and
//   pitch easing to due west and `pitch` down, his roll to none), a scale m(v) in CSS px per metre at A, and a
//   PERSPECTIVITY k(v) = 1 / (the eye's distance from A), which runs from his lens' to 0. A point z metres beyond A
//   and x across lands at m x / (1 + k z): at k = 0 that is the ride's parallel lens exactly, with no last snap. The
//   eye is really at 1/k while that is under D (a true perspective camera, so the sky and its passes are right while
//   they are in view); past D the camera stays D back and only the projection's last row carries k.
//
// Over the move's last `xf` ms the live canvas fades out over the page-laid first piece (which lies exactly under it
// at scrollY 0), so the page is let go on the piece and nothing is drawn at the release. The move is drawn at the
// governor's tier `mtier` (default 2: half the pixels each way) with the sage at `mtris`; the piece under it is full.
// Scrolling back to the top plays the same clock backwards and the photograph returns.
//
// Switches: ?pitch=45 ?ppm=100 ?top= (page top, metres east of his pose at the river's level; default: the far bar's
// inner edge a quarter of the way down the first screen) ?bar=0.1 (that share, on the centre line; the edge runs obliquely) ?dn=0 ?screens=6 ?sageTris=6000000
// ?first=15 ?far=8 ?idle=160 ?keep=1 (strips made under the photograph; made ahead while the page is still; never let go: for the checks)
// (pieces) ?mtris=1150000 ?mtier=2 ?shed=1 (range and cumulus pass off once the horizon has left) ?rate=120 (the move on every frame of a fast display; default every second one) ?secs=2
// ?dissolve=400 ?lead=200 ?xf=160 ?kpow=1 ?D=400 ?ahead=2 ?behind=2 ?hud=1 ?s=0.5 (stand at s, photograph off)
// ?river=0 (the island's own still water in the strips) ?riverT=3 (the water's time held) ?riverShow=1..6 and every key of the river's look (_wyoming-room-river.ts)
// ?tilt=fine (the move's trees at four times the detail the island picks for half pixels: ?tdetail=4; default: as the island picks) ?sage=island (the island's sage down to the water as it is; default: the bank cleared ?bankClear=17 ?bankEdge=3 m east of the water's edge (the bar's stones are the first 5 or so), and riverbank shrubs ?bankY=600 (and the page's first px past the edge) ?bankShrubs=x,y;... ?bankHalf=2.9 ?bankVal=-1.2)
// ?trail=0 (no track) ?trail0=0.6 (its start, metres east of the water's edge on the rail's line) ?trailY=0.42 (the dust's relative luminance) ?prints=0
// ?riverMove=0 (the move shows the island's own water, as before the fifth builder; default: the room's river under the move's camera, _wyoming-room-river-camera.ts)
// ?tilt=fine (the move live, as it was: no recording of the far bank; the default records it at full pixels under the photograph, _wyoming-room-move.ts)
// ?end=1 (the water's east edge NOT pinned to the page's ask: the far bar's edge a tenth down the first screen, as before)
import { DepthTexture, FloatType, PerspectiveCamera, RenderTarget } from 'three/webgpu';
import { createWind, type Wind } from './_wyoming-room-wind';
import { getEvening, mountNight, SUN as LOW_SUN } from './_wyoming-room-night';
import { mountEnding } from './_wyoming-room-ending';
import { loadRiverField, mountRiver, RIVER_LOOK, type River, type RiverLook } from './_wyoming-room-river';
import { mountRiverCamera, type RiverCamera } from './_wyoming-room-river-camera';
import { mountMove, type Move } from './_wyoming-room-move';
import { mountSunset, type Sunset } from './_wyoming-room-sunset';
import type { Film } from './_wyoming-room-film';
import { mountIsland } from '../../islands/index';
import makeDef, { setPoses, setSheetsBase } from '../../islands/wyoming/def';
import { BEND_BAND, BEND_POSE, BEND_RECT } from '../../islands/wyoming/bend';
import { Batch } from '../../islands/wyoming/sage/batch';
import { gridIndices, shadeGrid, type Grid } from '../../islands/kit/plants/ground-shade';
import { axes } from '../../islands/wyoming/views';

/* eslint-disable @typescript-eslint/no-explicit-any */
const RAD = Math.PI / 180;
type V3 = [number, number, number];
type State = 'loading' | 'cover' | 'down' | 'end' | 'up';
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const smooth = (t: number): number => t * t * (3 - 2 * t);
/** The sage's meshes whose instance records the room rewrites (the trail, the bank, the fire's clearing in
 *  _wyoming-room-night.ts, which keeps the same two). A plant's shade is in 'sage shade' or, since the island laid the
 *  shade on the bend's slab (main 932d8da0, October 12), in 'sage shade (grid)' when it is 64 px (FINE_PX) long on screen
 *  or more: at the room's 100 px a metre, nearly every shade. Matching 'sage shade' alone left those shades on the page
 *  where their plants were taken out (r9-wyroom: the bank's blotches, the rail's, no riverbank shrubs). */
const SHADE_RE = /^sage shade( \(grid\))?$/;
const PLANT_RE = /^sage (leaves \d+|wood \d+|shade|shade \(grid\))$/;
/** A plant's record taken out of the strip's picture: sunk 100 km under the ground, and a shade's also moved 100 km
 *  aside in the plants' frame, because a shade laid on the slab (sage/lattice-ground.ts, main 932d8da0) takes its
 *  height from the slab, not from its record: sunk alone, it was still drawn where its plant had been. */
const sink = (m: any, a: Float32Array, o: number): void => { a[o + 1] -= 1e5; if (SHADE_RE.test(m.name)) a[o] += 1e5; };

/** What a page that is not the lab page may ask of the room (added October 9 for photography/wyoming/_page.ts; every
 *  default is the lab page's). */
export interface RoomOptions {
  /** the strips' element (default #ride; a page with a part of that name gives its own) */
  rideEl?: HTMLElement;
  /** the page's height, CSS px, the strips run under (default: ?screens= windows; #page is then left alone) */
  height?: number;
  /** false: no grey boxes */
  boxes?: boolean;
  /** the x-range the rail's words can stand in (the fixed rail's content box, CSS px): the track runs under it
   *  (default 28 to 312, the shell's rail at 1,440 and wider) */
  rail?: { left: number; right: number };
  /** where the river ends on the page: the water's east edge, at page x (CSS px), arrives at page y. The page's top
   *  is then put where that makes it (out on the water if the channel is longer than the rows over it); without it,
   *  the far bar's inner edge stands a tenth of the way down the first screen */
  waterEnd?: { x: number; y: number };
  /** start past the move: the photograph off, the page free on the ground, no way back up to the photograph */
  skipMove?: boolean;
  /** page rectangles (CSS px) that are opaque over the ground (photographs): the water is not painted under them.
   *  Asked when the first strips are made and again when the page is let go (default: the grey boxes) */
  covers?: () => { x: number; y: number; w: number; h: number }[];
  /** the room's river, once it is mounted (the page lays the rail's slick with river.setCalm and reads river.at for its ink) */
  onRiver?: (river: River) => void;
  /** told at each change of state. `free` (with 'end'): the page was scrolled before the scene was ready, so there was
   *  no move this time and the photograph is still on the page, scrolling with it */
  onState?: (state: 'loading' | 'cover' | 'down' | 'end' | 'up', free?: boolean) => void;
  /** the page's own photograph between its place in the layout and the whole window: asked (true) at the first scroll,
   *  the clock starting when it resolves, and (false) once the photograph is back after the way up */
  grow?: (full: boolean) => Promise<void>;
  /** the page y (CSS px) where the ordinary sage begins past the cleared bank (default: ?bankY= px past the water's edge) */
  sageLine?: number;
  /** a page rectangle (CSS px) the sage is kept out of: something drawn in the open stands there (the caterpillar's
   *  strip, where it is not on the bank, which is bare already) */
  bare?: { x0: number; y0: number; x1: number; y1: number };
  /** true when a scroll down was made before the room started (the page's arrival hold kept it): the room answers it at once */
  intent?: () => boolean;
  /** a strip's picture, just drawn, still on the engine's canvas (strip k, its top and height on the page in CSS px) */
  onPicture?: (k: number, top: number, height: number, canvas: HTMLCanvasElement) => void;
  /** (wyfilm) the move as a film (_wyoming-room-film.ts mountFilm): played on the first scroll once it is here, whether
   *  or not the engine is mounted; the live move where it is null, not yet here, or failed */
  film?: Film | null;
  /** (wyfilm) the page's top in the ground's frame, as the film's player worked it out for this window (so the strips
   *  are laid exactly where the film lands); default the room's own */
  v0?: number;
}

/** (p-wyoming; phones report B2, October 16) Whether the room's own pieces can run in this browser. They are WebGPU
 *  through and through (the wind, the night, the river, the move: WGSL on the engine's device), so they need a WebGPU
 *  ADAPTER and a DEVICE, not only `navigator.gpu`. A browser that advertises WebGPU and gives no adapter (the iOS
 *  simulator's Safari did) had the island engine fall back to WebGL2, the pieces threw (`a.createShaderModule`), and
 *  the open stretches the scenes fill stayed whole screens of plain olive. Asked once, as the engine asks
 *  (renderer.ts hasWebGPU: high-performance), the device destroyed at once; a probe that has not answered in 4 s is a
 *  no. ?webgl (the engine's WebGL2 backend): no. The page (photography/wyoming/_page.ts) starts the room only on a yes,
 *  and is a plain page of the photographs otherwise. */
let gpuProbe: Promise<boolean> | null = null;
let gpuAnswer: Promise<boolean> | null = null;
export function roomGpu(): Promise<boolean> {
  if (gpuProbe) return gpuProbe;
  const api = (navigator as any).gpu;
  if (!api || new URLSearchParams(location.search).has('webgl')) return (gpuProbe = gpuAnswer = Promise.resolve(false));
  const ask = (async (): Promise<boolean> => {
    try {
      const adapter = await api.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) return false;
      const device = await adapter.requestDevice();
      if (!device) return false;
      device.destroy?.();
      return true;
    } catch {
      return false;
    }
  })();
  // ?wygpuDelay=MS (for checks): the answer held MS ms, as a loaded Mac's GPU gives it (7.5 s at load 122)
  const hold = Number(new URLSearchParams(location.search).get('wygpuDelay') ?? 0);
  gpuAnswer = hold > 0 ? ask.then((v) => new Promise<boolean>((r) => setTimeout(() => r(v), hold))) : ask;
  return (gpuProbe = Promise.race([gpuAnswer, new Promise<boolean>((r) => setTimeout(() => r(false), 4000))]));
}

/** (site-b1ck, November 6, 2026) The probe's own answer, however late it comes. On a loaded Mac the adapter answered
 *  after 7,468 ms (load 122, 22 headless Chromes), past the 4 s cap, and the page stayed plain for good though the
 *  browser could run the room. The page (photography/wyoming/_page.ts lateYes) starts the room on a late yes while
 *  the visitor is still at the page's top. */
export function roomGpuAnswer(): Promise<boolean> {
  if (!gpuAnswer) void roomGpu();
  return gpuAnswer ?? Promise.resolve(false);
}

/** What startRoom throws when the engine came up on WebGL2 after all (a device the probe got and the engine did not):
 *  the room's pieces cannot run there, and the page goes plain without logging an error */
export const NO_WEBGPU = 'NoWebGPU';

export async function startRoom(o: RoomOptions = {}): Promise<void> {
  // (r10-wyroom) The page is held from the loading's start, so a failure anywhere in it (the room's own modules ask
  // for a WebGPU device: on the WebGL2 backend the wind's shader module throws) must let the page go, or the page
  // stays held, the photograph grown if a scroll grew it. `fail.undo` does that; the error goes on to the page.
  const fail: { undo?: () => void } = {};
  try {
    await runRoom(o, fail);
  } catch (e) {
    fail.undo?.();
    throw e;
  }
}

async function runRoom(o: RoomOptions, fail: { undo?: () => void }): Promise<void> {
  const q = new URLSearchParams(location.search);
  const num = (k: string, d: number): number => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const SECS = num('secs', 2), DISSOLVE = num('dissolve', 400) / 1000, LEAD = num('lead', 200) / 1000, XF = num('xf', 160) / 1000;
  const TOTAL = LEAD + SECS;
  const PITCH = num('pitch', 45), ppm = num('ppm', 100), D = num('D', 400), KPOW = num('kpow', 1);
  const P = PITCH * RAD, sinP = Math.sin(P), cosP = Math.cos(P);
  // (wyseam, October 29; the orchestrator, after Jack saw the earlier ground with a hard edge on a loaded Mac: a strip must be
  // ready before it comes into view) `ahead` 4 past the window's foot while the page moves (was 2), `far` 12 at rest
  // (was 8), and a strip kept `keepBehind` 9 above the window's top before it is let go (was 3), so the way back up
  // meets strips, not the sketch. ?ahead=2&far=8&keepBehind=2: as before.
  const screens = num('screens', 6), ahead = num('ahead', 4), behind = num('behind', 2), keepBehind = Math.max(behind, num('keepBehind', 9));
  // strips held: `first` drawn under the photograph (five screens: a scroll begun at the release has that much made);
  // `ahead` past the window's foot are made whatever the page is doing; out to `far` only while the page is still
  const FIRST = num('first', 3), MORE = num('more', 15), FAR = Math.max(ahead, num('far', 12)), KEEP = num('keep', 0) !== 0;
  const RIDE_TRIS = num('sageTris', 6_000_000), MOVE_TRIS = num('mtris', 1_150_000), MOVE_TIER = num('mtier', 2);
  const shed = num('shed', 1) !== 0;
  // the far bank's trees in the move (October 9, the trees builder). The island's trees choose their blades by their
  // size on screen in device px; drawn at half the pixels a tree keeps a quarter of them, each twice the size (the
  // spruce as a few dark shards, too cartoon-like for him). ?tilt=fine: through the move the trees' own detail
  // factor (trees.debug.detail) is `tdetail`, and the island is given a budget for it (treeTris). Without it: as it was.
  const TILT_FINE = q.get('tilt') !== 'coarse';
  const TREE_DETAIL = TILT_FINE ? num('tdetail', 4) : 1;
  const W = window.innerWidth, H = window.innerHeight;
  // (wyfilm) the recorder's reference window (tools/ship/wyfilm-capture.mjs): with ?filmW= ?filmH= (and ?v0=, the page's
  // top in the ground's frame) the move's PATH is that window's, and the canvas, the whole viewport, holds it in its
  // middle with the rest as overscan (the lens's scale is the path's, so a bigger viewport only sees further round it)
  const FW = num('filmW', W), FH = num('filmH', H);

  const host = document.getElementById('island') as HTMLElement;
  const cover = document.getElementById('cover') as HTMLImageElement;
  const rideEl = o.rideEl ?? (document.getElementById('ride') as HTMLElement);
  const page = document.getElementById('page') as HTMLElement | null;
  const hud = document.getElementById('hud') as HTMLElement | null;
  history.scrollRestoration = 'manual';
  // (November 5, Jack: "the hash only exists so a copied link lands there") an address that names a place below the
  // first screen (the chapter card's /photography/wyoming/#fire) is kept: the page stays where the browser put it, and
  // the room starts free (no move this time, the photograph in its place at the top), as a scroll before the scene is
  // ready does; back at the top it re-arms to 'cover' (rearm). Any other arrival starts at the cover.
  const hashed = location.hash.length > 1 && !!document.getElementById(decodeURIComponent(location.hash.slice(1))) && window.scrollY > 0;
  if (!hashed) window.scrollTo(0, 0);

  let state: State = 'loading';
  let pending = false, prepping = false;
  // (seventh builder) The page is NOT held while the scene loads. A scroll before the scene is ready sets `free`: no
  // move this time, the photograph scrolls away with the page, the strips come in as they are drawn. The hold and the
  // clocked move are only for a first scroll that finds the scene ready (state 'cover').
  // (tenth builder) Free mode ENDS: whenever the scene is ready and the page is back at its top, the room re-arms to
  // 'cover' (`rearm`), so the next scroll from the top grows the photograph and plays the move. And a scroll that comes
  // when the scene is nearly ready (`nearly`: the last steps of the warming, well under a second) does not go free:
  // the photograph begins to grow at once and the move starts as soon as the scene is ready.
  // (r10-wyroom; Jack, review 10, saw photographs appear with no transition, the free page above)
  // `nearly` now begins with the room's loading (`EARLY`, ?nearly=start, the default): from the first moment the page
  // is held, and a scroll grows the photograph at once (its answer to the scroll) and the move starts as soon as the
  // scene is ready, the rest HURRIED once a scroll waits (the warming one frame a pose and no rests: 1.6 s to 0.1 s).
  // Headless, 2000x1200 at 2: the scene is ready 3.0 to 3.4 s after the loading starts (the island's mount 2.4 s, of it
  // one long task of 1.1 s; the first strips 0.5 to 0.8 s), so the longest wait, a scroll at the very start, is 3.2 to
  // 3.9 s from the scroll to the move, and a scroll during that long task is answered (the grow begins) only when it
  // ends; a scroll after the mount waits 0.55 to 0.7 s (the grow is 0.5 s of it). No scroll goes free while loading. ?nearly=mount: held from the island's mount (a scroll during the mount goes free, as before);
  // ?nearly=late: as the tenth builder left it (held from the warming's last steps, no hurrying).
  const NEARLY = q.get('nearly') === 'late' ? 'late' : q.get('nearly') === 'mount' ? 'mount' : 'start';
  const EARLY = NEARLY !== 'late';
  let free = hashed, nearly = false, looping = false;
  let growing: Promise<void> | null = null, riding: Promise<void> | null = null;
  const CALM = q.get('calm') === '1'; // the dark slick under the rail's words over the river (he objected to it): off unless asked for
  // the engine's window is shown for the move only (opacity as well: Chrome goes on presenting a fixed WebGPU canvas
  // that is drawn to under a hidden parent)
  host.style.visibility = 'hidden'; host.style.opacity = '0';
  let t0 = 0, s = 0, plays = 0, watchdog = 0, lastY = 0;
  let manual: number | null = q.has('s') ? clamp01(num('s', 0)) : null;
  const log: { t: number; what: string }[] = [];
  const note = (what: string): void => void log.push({ t: Math.round(performance.now()), what });

  // ---- the hold (the tilt spike's, unchanged in what it does) -----------------------------------------------------
  const held = (): boolean => state !== 'end' && state !== 'loading';
  // (before the island is mounted: a scroll while held grows the photograph; the move waits for the scene)
  let begin: () => void = () => {
    if (filmFirst()) return;
    pending = true;
    if (nearly && !free && !growing && !reduce.matches) { note('scrolled while loading: the photograph grows now'); growing = o.grow?.(true) ?? null; }
  };
  let back: () => void = () => {};
  // ---- (wyfilm) THE MOVE FROM THE FILM (_wyoming-room-film.ts). A first scroll (here, while loading, or at 'cover')
  // plays the film once it is all here: the photograph grows (the page's grow), then the film on the compositor with
  // the photograph dissolving over it. Its end: if the room is ready (the first window's strips laid under it) the page
  // is let go on them as after the live move (finish 'end', the film's last XF ms already faded over them); if the
  // island is still mounting, the film's last frame is laid on the page (it scrolls away with the first screen) and
  // the page is let go at once, and when the first strips are laid the room finishes under it and it fades. The
  // state stays 'loading' or 'cover' while it plays (`filming`; the live clock is not run). The way back up is the
  // live move's, as before; the next first scroll plays the film again.
  const film = o.film ?? null;
  let filming = false, filmed = false;
  // (wyfilm3, October 28) THE FILM PLAYS ALONE. Jack, October 28: the Wyoming transition still stuttered. A first scroll made while the room loads (his: he scrolls within the island's mount, some 2.4 s) played the
  // film over the mount and the first strips: the mount's long tasks (one of 0.68 s) held its start 1.3 s, and the
  // strips' and the sketch's draws (25 to 45 ms of GPU each) took the GPU from the compositor, so 17 to 35 of its 133
  // frames were dropped (presented p95 32 to 67 ms, gaps to 0.19 s). From the scroll on, every draw of the room waits
  // (`quiet`: a strip, a sketch block, the trees' survey, more strips under the photograph) until it has landed; the film
  // waits for the room to come to its first step after the mount (`rested`; at most REST ms after the grow) and for the
  // GPU to finish what the mount gave it (`gpuIdle`: up to 0.12 s of it after 'mounted'). The room waits before a whole
  // piece of work, never inside one (October 29): a strip held between its steps took its picture before the film and
  // its plantless layers after the landing had put the engine back on the window's ride (toRide), so its plants were
  // cut and their shades left behind (Jack saw an odd texture and plants sliced in half). The piece in
  // hand finishes in the film's lead (0.2 s of its first frame). ?wyhush=0: as before.
  const HUSH = q.get('wyhush') !== '0', REST = num('wyrest', 2500);
  let hush: Promise<void> | null = null, atRest: (() => void) | null = null, gpuIdle: (() => Promise<void>) | null = null;
  const rested = new Promise<void>((r) => (atRest = r));
  /** before each piece of the room's work: the film, if it is playing, to its end (and the first: the mount is done) */
  const quiet = async (): Promise<void> => { if (atRest) { atRest(); atRest = null; note('at rest: the first step after the mount'); } while (hush) await hush; };
  /** what the film's end does: until the room's finish exists (the island mounting, the first strips not laid) the
   *  stand-in: the film's last frame laid on the page and the page let go; reset once the room can finish under it */
  const filmStand = (): void => { film?.stand(); block(false); o.onState?.('end'); note('the film landed before the room: its last frame on the page'); };
  let filmLanded: () => void = () => filmStand();
  const filmPlay = async (): Promise<void> => {
    if (!film || filming || filmed) return;
    filming = true; pending = false;
    const at = state;
    note(`the move: the film (${at})`);
    o.onState?.('down');
    if (reduce.matches) await film.cut(cover);
    else {
      let end: () => void = () => undefined;
      if (HUSH) hush = new Promise<void>((r) => (end = r));
      const g = growing ?? o.grow?.(true);
      growing = null;
      await g;
      if (HUSH) {
        const a = performance.now(), wait = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));
        try {
          await Promise.race([rested, wait(REST)]);
          const ran = atRest !== null;
          if (gpuIdle) await Promise.race([gpuIdle(), wait(400)]);
          note(`the film: the room at rest ${Math.round(performance.now() - a)} ms after the grow${ran ? ' (not: the wait ran out)' : ''}`);
          await film.play(cover, state === 'cover');
        } finally { hush = null; end(); }
      } else await film.play(cover, state === 'cover');
    }
    filming = false; filmed = true;
    note('the film: done');
    filmLanded();
  };
  /** a first scroll that the film answers (it is here and nothing else is moving): true when it did */
  const filmFirst = (): boolean => {
    if (!film || filming || filmed || free || manual !== null || o.skipMove || !film.ready()) return filming;
    if (state !== 'cover' && state !== 'loading') return false;
    void filmPlay();
    return true;
  };
  // a scroll that came before the film was here, while the island still mounts: the film when it comes
  film?.onReady(() => { if (pending && nearly && !free && state === 'loading' && !filming && !filmed) void filmPlay(); });
  // The wheel and the touch are BLOCKING listeners only while the page is held (they must cancel the scroll). Once
  // the page is free they are taken off and passive ones watch for the way back, so no scroll waits on this thread
  // (a strip being made must never delay the page's own move).
  const wheelHeld = (e: WheelEvent): void => {
    if (e.ctrlKey || state === 'end') return;
    if (e.cancelable) e.preventDefault();
    if ((state === 'cover' || state === 'loading') && e.deltaY > 0) begin();
  };
  let touchY = 0;
  const touchHeld = (e: TouchEvent): void => {
    if (state === 'end') return;
    if (e.cancelable) e.preventDefault();
    if ((e.touches[0]?.clientY ?? touchY) - touchY < -8 && (state === 'cover' || state === 'loading')) begin();
  };
  let blocking = false;
  /** a chapter card's glide waiting for the page to be let go (below) */
  let glideOn: (() => void) | null = null;
  const block = (on: boolean): void => {
    if (on === blocking) return;
    blocking = on;
    if (on) { window.addEventListener('wheel', wheelHeld, { passive: false }); window.addEventListener('touchmove', touchHeld, { passive: false }); }
    else {
      window.removeEventListener('wheel', wheelHeld); window.removeEventListener('touchmove', touchHeld);
      if (glideOn) { const go = glideOn; glideOn = null; requestAnimationFrame(() => go()); }
    }
  };
  // A click on the chapter card (components/room/chapter-rail.ts asks the window before it glides) while the page is
  // held: the click is the visitor's first scroll, so the move plays as a wheel's would, and the glide goes on from
  // where the move lets the page go (block(false)). On the way back up it waits for the photograph, then plays the
  // move (finish). Before the hold is on, or once the page is free, the glide goes at once as in any room.
  addEventListener('chapterglide', (e) => {
    const d = (e as CustomEvent<{ phase?: string; go?: () => void }>).detail;
    if (d?.phase !== 'ask' || !d.go || !blocking) return;
    e.preventDefault();
    glideOn = d.go;
    if (state === 'cover' || state === 'loading') begin();
  });
  window.addEventListener('wheel', (e) => { if (!e.ctrlKey && state === 'end' && e.deltaY < 0 && window.scrollY <= 0) back(); }, { passive: true });
  let scrollAt = -1e9;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (state === 'loading' && filmed) { lastY = y; return; } // (wyfilm) the film has landed: the page is free while the room loads
    if (state === 'loading') { if (y > 0) { if (nearly && !free) { window.scrollTo(0, 0); begin(); } else free = true; } lastY = nearly && !free ? 0 : y; return; }
    if (!held() && y !== lastY) scrollAt = performance.now();
    if (held()) {
      if (y !== 0) { window.scrollTo(0, 0); if (state === 'cover') begin(); }
    } else if (y <= 0 && lastY > 0) back();
    lastY = held() ? 0 : y;
  }, { passive: true });
  const DOWN_KEYS = new Set(['ArrowDown', 'PageDown', 'End']), UP_KEYS = new Set(['ArrowUp', 'PageUp', 'Home']);
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const down = DOWN_KEYS.has(e.code) || (e.code === 'Space' && !e.shiftKey);
    const up = UP_KEYS.has(e.code) || (e.code === 'Space' && e.shiftKey);
    if (!down && !up) return;
    if (state === 'loading') { if (nearly && !free && !filmed) { e.preventDefault(); if (down) begin(); } return; }
    if (state === 'end') { if (up && window.scrollY <= 0) { e.preventDefault(); back(); } return; }
    e.preventDefault();
    if (down && state === 'cover') begin();
  });
  window.addEventListener('touchstart', (e) => void (touchY = e.touches[0]?.clientY ?? 0), { passive: true });
  window.addEventListener('touchmove', (e) => { if (state === 'end' && (e.touches[0]?.clientY ?? touchY) - touchY > 8 && window.scrollY <= 0) back(); }, { passive: true });

  // held from the start (EARLY 'start'): the blocking listeners on before the first await, so no scroll gets between
  // the page's arrival hold (photography/wyoming/_page.ts) and this one
  const beNearly = (): void => { if (nearly) return; nearly = true; block(true); note('nearly ready'); document.documentElement.dataset.wyNearly = '1'; };
  // (no hold where the room cannot run: a browser without WebGPU, or ?webgl, the engine's WebGL2 backend; the room's
  // pieces need the WebGPU device, so there the photograph is the first screen of a plain page that scrolls)
  const gpu = 'gpu' in navigator && !q.has('webgl');
  const mayHold = (): boolean => EARLY && gpu && manual === null && !reduce.matches && !o.skipMove && !free;
  fail.undo = () => {
    window.clearTimeout(watchdog);
    block(false);
    nearly = false; pending = false; free = true;
    state = 'end';
    delete document.documentElement.dataset.wyNearly;
    const g = growing as Promise<void> | null; // (set by a scroll's listener, which the narrowing does not see)
    growing = null;
    if (g) void g.then(() => o.grow?.(false));
    note('failed: the page let go');
  };
  if (NEARLY === 'start' && mayHold()) beNearly();
  // (r10-wyfast) a scroll made while the arrival's overlay was up (photography/wyoming/_page.ts held the page and kept
  // it): answered now, as a scroll in the loading is (the photograph grows, the move starts once the scene is ready).
  // Before, it was cancelled and lost: the room came ready some 6 s after the Enter and waited for another scroll.
  if (o.intent?.() && nearly && !free) { note('scrolled during the arrival'); begin(); }

  // ---- the island, once ---------------------------------------------------------------------------------------------
  const poses = Object.values(import.meta.glob('../../islands/wyoming/data/poses.json', { eager: true, import: 'default' }))[0];
  if (poses) setPoses(poses as any);
  setSheetsBase(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/_islands/wyoming/`);
  const sp = new URLSearchParams(location.search);
  for (const k of ['pitch', 'ppm', 'top', 'te', 'tn', 'tilt', 's']) sp.delete(k);
  if (sp.get('sage') === 'big' || sp.get('sage') === 'island') sp.delete('sage'); // the room's own switch (the island's is sage=0)
  if (TILT_FINE && !sp.has('treeTris')) sp.set('treeTris', '2000000');
  if (!sp.has('lip')) sp.set('lip', '0'); // the modelled lip is for his pose: from above its cutbank is a flat slab
  sp.set('view', 'bend'); sp.set('t', '0'); sp.set('tier', '0'); sp.set('sageTris', String(RIDE_TRIS));
  // (wyseam, October 29) the islands' detail rungs (governor.ts) held at none: they change the sage and the trees as a
  // visit goes on, and the room's ground is drawn once, strip by strip, so every strip is drawn at one quality
  if (!sp.has('detailrung') && sp.get('detail') !== 'max') sp.set('detailrung', '0');
  // the island's living touches (bend.ts: on by default since October 12) are left out of the room's mount whatever
  // the address says: the ground is drawn once into strips, so a rider or an elk would be frozen mid-stride in the
  // page or cut at a strip's seam. The island's own switches (touches/switch.ts), so off builds and fetches nothing.
  sp.set('riders', 'off'); sp.set('elk', 'off');
  // (October 30) the island's grass past the eye (bend.ts &grassReach, sage/materials.ts FAR GRASS) is left out of the
  // room's mount: from above at the room's 100 px a metre every tuft was handed to the far level and not drawn, and the
  // room's ground is kept as he approved it that day. ?grassReach=1 draws them.
  if (!sp.has('grassReach')) sp.set('grassReach', '0');
  // (E19, November 7) the island draws his sky by default now (islands/wyoming/bend.ts); the room keeps the 8 August
  // cumulus with its hand-over's cross-fade, as its arrival films were recorded. ?bendsky=his the island's way.
  if (!sp.has('bendsky')) sp.set('bendsky', 'cumulus');
  const search = `?${sp.toString()}`;
  // (r10-wymount) The river's field (_wyoming-room-river.ts loadRiverField: three sheets and the flow fetched, the
  // level and flow carried over the banks, the bed's lattice) is started with the loading, beside the island's mount
  // (its fetches and its steps fill the mount's waits), not after it: it was 0.25 s between the mount and the first
  // strips. The cut it needs only at its end is given once the island is mounted. ?wymount=old: after the mount.
  const MOUNT_FAST = q.get('wymount') !== 'old';
  let cutGiven: (c: { e0: number; n0: number }) => void = () => undefined;
  const riverBase = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/_islands/wyoming/bend/`;
  const bendData = Object.values(import.meta.glob('../../islands/wyoming/data/bend.json', { eager: true, import: 'default' }))[0] as any;
  const fieldEarly = MOUNT_FAST && num('river', 1) !== 0 && gpu ? loadRiverField(riverBase, bendData.water, new Promise((r) => (cutGiven = r))) : null;
  fieldEarly?.catch(() => undefined); // (awaited, and its failure met, where the river is made)
  let handle: Awaited<ReturnType<typeof mountIsland>>;
  try {
    handle = await mountIsland(host, makeDef(search), { search });
  } catch (e) {
    cover.style.position = 'absolute'; // no island: the photograph is the page's first screen and the page scrolls
    state = 'end';
    throw e;
  }
  const ctx = handle.ctx;
  ctx.rig.locked = true;
  handle.pause();
  note('mounted');
  // (p-wyoming) the engine on WebGL2: the room's pieces would throw at their first shader module; say so plainly
  if (!(ctx.renderer as any).backend?.device) {
    cover.style.position = 'absolute';
    state = 'end';
    void handle.dispose().catch(() => undefined);
    throw Object.assign(new Error('the Wyoming room needs a WebGPU device; the island engine is on WebGL2'), { name: NO_WEBGPU });
  }
  const cam = ctx.camera as PerspectiveCamera;
  const wy = (window as any).__wyoming;
  cutGiven(wy.info().cut);
  const sage = wy.sage, trees = wy.trees;
  const engineCanvas = ctx.renderer.domElement as HTMLCanvasElement;
  const gov = ctx.governor as any;
  // a strip: a third of the window, whole device px. The engine sizes itself from the window's inner size, so for
  // the strips it is told the window is a strip tall (and the truth again for the move).
  const dprE = Math.min(window.devicePixelRatio || 1, 2);
  const SHd = Math.round((H * dprE) / num('strips', 3)), SH = SHd / dprE;
  // window.innerHeight answers a strip's height ONLY inside asStrip (the engine's own frame, its resize listeners, the
  // sage's choosing: each one synchronous call); to the page, the shell and every check it is the window's.
  const innerH = Object.getOwnPropertyDescriptor(window, 'innerHeight') ?? Object.getOwnPropertyDescriptor(Window.prototype, 'innerHeight');
  let stripSize = false, faking = false;
  // (r10-wyfast) the sketch's size: inside asStrip, while `sketchSize`, the window is a sketch block tall (SKH) at the
  // sketch's pixel ratio (SKETCH device px a CSS px), so the engine's canvas is the block at that resolution
  const LOAD_FAST = q.get('wyfast') !== 'old';
  // (r10-wypolish) ?wypolish=old: the sketch and the ending's way up as r10-wyfast left them
  const POLISH = q.get('wypolish') !== 'old';
  const SKETCH = q.get('wyfast') === 'old' || q.get('wrap') === 'old' ? 0 : Math.max(0, Math.min(1, num('sketch', 0.5)));
  const SK_K = Math.max(1, Math.round(num('sketchK', 4))), SKH = SK_K * SH;
  let sketchSize = false;
  Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => (faking ? (sketchSize ? SKH : SH) : innerH?.get ? innerH.get.call(window) : H) });
  if (SKETCH > 0) {
    const dprD = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio') ?? Object.getOwnPropertyDescriptor(Window.prototype, 'devicePixelRatio');
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => (faking && sketchSize ? SKETCH : dprD?.get ? dprD.get.call(window) : dprE) });
  }
  const asStrip = <T>(f: () => T): T => { const was = faking; faking = stripSize; try { return f(); } finally { faking = was; } };
  {
    // the engine's frame (it sizes its canvas from the window's inner size there) runs inside asStrip
    const r = ctx.renderer as any, set = r.setAnimationLoop.bind(r);
    const wrap = (f: any): any => (typeof f === 'function' ? (...a: unknown[]) => asStrip(() => f(...a)) : f);
    r.setAnimationLoop = (f: any) => set(wrap(f));
    const cur = r.getAnimationLoop?.();
    if (cur) void set(wrap(cur));
  }

  // ---- the lens: an orthographic matrix whose last row carries the perspectivity k (0: the ride's parallel lens)
  const pj = { hh: H / ppm / 2, k: 0, c: D };
  cam.updateProjectionMatrix = (): void => {
    const hw = pj.hh * cam.aspect;
    cam.projectionMatrix.makeOrthographic(-hw, hw, pj.hh, -pj.hh, cam.near, cam.far, cam.coordinateSystem, (cam as any).reversedDepth);
    if (pj.k > 0) {
      const e = cam.projectionMatrix.elements, n = cam.near, f = cam.far, k = pj.k, al = 1 - k * pj.c;
      const N = -e[10] * n + e[14], F = -e[10] * f + e[14];
      const A = (N * (al + k * n) - F * (al + k * f)) / (f - n);
      e[14] = N * (al + k * n) + A * n; e[10] = A; e[11] = -k; e[15] = al;
    }
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  };

  // ---- the ride's line (world: x = north - n0, y up, z = east - e0)
  const dsc = ctx.def.descent as { position: V3 };
  const x0 = dsc.position[0], z0 = dsc.position[2];
  const xc = x0 + num('dn', 0);
  const profile: [number, number][] = [];
  for (let dz = -140; dz <= 200; dz += 0.5) profile.push([dz, ctx.heightAt(xc, z0 + dz)]);
  const yRiver = Math.min(...profile.filter((p) => p[0] < 0).map((p) => p[1]));
  const yBluff = ctx.heightAt(x0, z0);
  const yWater = dsc.position[1] - 13.68; // bend.json pose.eye_over_water_m
  // the far bar's inner edge: west of the pose the first water, then the first ground standing out of it
  let barDz = -62;
  {
    const wet = (y: number): boolean => y <= yWater + 0.15;
    let i = profile.findIndex((p) => p[0] >= 0);
    while (i > 0 && !wet(profile[i][1])) i--;
    while (i > 0 && wet(profile[i][1])) i--;
    barDz = profile[i][0];
  }
  /** the water's east edge on the line north metres from the ride's (dz, metres east of his pose): from the pose west, the first water */
  const eastEdge = (north: number): number => {
    for (let dz = 30; dz >= -140; dz -= 0.1) if (ctx.heightAt(xc + north, z0 + dz) <= yWater + 0.15) return dz;
    return -18;
  };
  const pinned = !!o.waterEnd && !q.has('top') && num('end', 0) === 0;
  const v0 = o.v0 !== undefined ? o.v0 : q.has('v0') ? num('v0', 0) : q.has('top') ? (z0 + num('top', -62)) * sinP - yRiver * cosP
    : pinned && o.waterEnd ? (z0 + eastEdge((o.waterEnd.x - W / 2) / ppm)) * sinP - yWater * cosP - o.waterEnd.y / ppm
    : (z0 + barDz) * sinP - yWater * cosP - (num('bar', 0.1) * H) / ppm;
  const total = Math.round(o.height ?? screens * H), N = Math.ceil(total / SH);
  const column = Math.min(1320, W * 0.66), fulls: [number, number][] = [];
  rideEl.style.height = `${total}px`;
  if (page && o.height === undefined) page.style.height = `${total}px`;
  if (page && o.boxes !== false) {
    // grey 3:2 boxes in a centre column standing in for photographs: one the column's width, then pairs
    const col = column, gap = 12;
    let y = H * 1.3, first = true;
    while (y + col / 1.5 < total - H * 0.2) {
      const w = first ? col : (col - gap) / 2;
      for (let i = 0; i < (first ? 1 : 2); i++) {
        const b = document.createElement('div');
        b.className = 'ph';
        b.style.cssText = `top:${Math.round(y)}px;left:${Math.round((W - col) / 2 + i * (w + gap))}px;width:${Math.round(w)}px;height:${Math.round(w / 1.5)}px`;
        page.appendChild(b);
      }
      if (first) fulls.push([y, y + col / 1.5]);
      y += w / 1.5 + H * (first ? 0.55 : 0.75);
      first = false;
    }
  }
  // THE GROUND'S EAST EDGE (the fire builder, October 9; r9-wyroom, October 15). The page runs on past the bend's
  // ground, so the strips past `edgeK` are drawn from ground before it. The SAGE ends at the cut's east edge (its
  // bounds 0.6 m inside BEND_RECT: 199.4 m east of his pose), though the island's coarser ground runs on to about
  // 218 m, where the fire builder measured the edge: so from 17,000 to 18,300 px the page showed bare earth, and the
  // last `wrapN` strips it repeated were that earth with one band of sage, cut hard at 18,000 and 19,200 (his review 9,
  // screenshots 3 and 4). Now edgeK is the last strip boundary above the sage's end where the ground stands highest
  // across the page (`edgeDz`, default a metre inside the bounds), and every strip past it is the ground `total -
  // edgeK * SH` px back up the page, ONE translation, not a cycle: one seam (at edgeK, under the fire's first row of
  // photographs on this page) and none in the open, and the page's last window is exactly the window above edgeK, the
  // one the ending's live camera starts from (setPath), so the ending's hand-over is unchanged in kind. The track,
  // the wind and the evening are laid by the page's place; the trail's and the fire's taking-out read the page's place
  // (stripShift). ?wrap=old the old cycle (edgeDz 218, wrapN 3); ?wrap=0 no wrap.
  const WRAP_OLD = q.get('wrap') === 'old', WRAP_N = num('wrapN', 3);
  const sageEast = BEND_RECT.east - 0.6 - BEND_POSE.east;
  const edgeDz = num('edgeDz', WRAP_OLD ? 218 : sageEast - 1);
  let edgeHigh = ctx.heightAt(xc, z0 + 200);
  if (!WRAP_OLD) for (let i = -10; i <= 10; i++) edgeHigh = Math.max(edgeHigh, ctx.heightAt(xc + (i * W) / 20 / ppm, z0 + edgeDz));
  const edgeK = q.get('wrap') !== '0' ? Math.floor((((z0 + edgeDz) * sinP - edgeHigh * cosP - v0) * ppm) / SH) : 1e9;
  // (wyseam, October 29) THE SEAM LAID FROM THE PAGE. edgeK is where the ground runs out, a place on the terrain, and
  // the seam stood there: hidden under a row of photographs by hand, until the page above it grew (the gate's range
  // panel and more: 663 px over the fire at 2000 x 1200) and it came out into the open, through the fire's clearing
  // (Jack, October 29: a hard seam ran across the campfire, and he asked whether rearranging the site would break it all). The ground past the seam keeps the terrain's shift (total - edgeK * SH: the page's foot is the
  // ground's last window, so the ending's films and the fire's ground stay what they were), but the seam itself is now
  // the last strip boundary at or above edgeK that lies under a whole row of photographs (their boxes as laid out,
  // covering the column SEAM_PX above and below it), with sage on both sides of it (the first strip past it is ground
  // from below the sage's start and a window). None: edgeK, as before. ?seam=terrain: edgeK.
  // (November 30: on a page SHORTER than the terrain too. Jack's shorter order ended before the terrain did, so the foot
  // stood on other ground than the endings were recorded on (2 m up the page at 1920 x 1080, 25 m on a phone) and the
  // closing tilt fell to another window's film. The ground past the seam then skips ahead instead of back.)
  const SEAM_PX = num('seamPx', 32), wrapPx = edgeK > 9e8 || WRAP_OLD ? 0 : q.get('wrapshort') === '0' ? Math.max(0, total - edgeK * SH) : total - edgeK * SH;
  const seamK = ((): number => {
    if (wrapPx === 0 || (wrapPx > 0 && edgeK >= N) || WRAP_OLD || q.get('seam') === 'terrain' || !o.covers) return edgeK;
    const boxes = o.covers();
    if (!boxes.length) return edgeK;
    const colL = Math.min(...boxes.map((b) => b.x)), colR = Math.max(...boxes.map((b) => b.x + b.w));
    /** the share of the column the photographs cover along page row y */
    const covered = (y: number): number => {
      const xs = boxes.filter((b) => y >= b.y && y < b.y + b.h).map((b) => [Math.max(colL, b.x), Math.min(colR, b.x + b.w)] as const).sort((a, b) => a[0] - b[0]);
      let sum = 0, end = colL;
      for (const [a, b] of xs) { if (b <= end) continue; sum += b - Math.max(a, end); end = b; }
      return sum / (colR - colL);
    };
    const floor = (o.sageLine ?? 0) + H;
    for (let k = Math.min(edgeK, N - 1); k > 0; k--) {
      const y = k * SH;
      if (y - Math.max(0, wrapPx) < floor) break;
      if ([y - SEAM_PX, y, y + SEAM_PX].every((r) => covered(r) >= 0.95)) return k;
    }
    return edgeK;
  })();
  note(`seam: strip ${seamK}${seamK === edgeK ? " (the terrain's)" : ` (under photographs; the terrain's ${edgeK})`}`);
  const srcK = (k: number): number => (k < edgeK || edgeK < WRAP_N ? k : edgeK - WRAP_N + ((k - edgeK) % WRAP_N));
  /** how far back up the page (CSS px) strip k's ground is drawn from */
  const shiftOf = (k: number): number => (WRAP_OLD ? (k - srcK(k)) * SH : k < seamK ? 0 : wrapPx);
  const vcOf = (k: number): number => v0 + ((k + 0.5) * SH - shiftOf(k)) / ppm;
  /** the strip being drawn's shiftOf: its plants' page y is their ground's plus this */
  let stripShift = 0;
  const vcWin = v0 + (0.5 * FH) / ppm;
  const placeRide = (vc: number, hh = H / ppm / 2): void => {
    const ty = yBluff, tz = (vc + ty * cosP) / sinP;
    pj.hh = hh; pj.k = 0; pj.c = D;
    handle.setCamera({ position: [xc, ty + D * sinP, tz + D * cosP], target: [xc, ty, tz], fov: (2 * Math.atan(hh / D)) / RAD });
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  };

  // ---- the move's path
  const eye0: V3 = [x0, dsc.position[1], z0];
  const fwd = (heading: number, pitch: number): V3 => { const f = axes(heading, pitch, 0).fwd; return [f[1], f[2], f[0]]; };
  let A1: V3 = [xc, yBluff, (vcWin + yBluff * cosP) / sinP];
  const f0 = fwd(BEND_POSE.heading, BEND_POSE.pitch);
  let d0 = Math.min(300, Math.max(30, (A1[0] - eye0[0]) * f0[0] + (A1[1] - eye0[1]) * f0[1] + (A1[2] - eye0[2]) * f0[2]));
  let A0: V3 = [eye0[0] + f0[0] * d0, eye0[1] + f0[1] * d0, eye0[2] + f0[2] * d0];
  // (November 30: the lens that fills the window with the photograph's 16:9 band, the films' lens, as it was while the
  // cover was that band. With his whole 3:2 frame the live lens was wider than every recorded ending, and the sundown
  // endings no longer held the window at 2000 x 1200.)
  const focal0 = BEND_POSE.focalPx * Math.max(FW / BEND_BAND.width, FH / BEND_BAND.height);
  let m0 = focal0 / d0;
  // (the ending, _wyoming-room-ending.ts: the same move on a second path, from the ride's lens over the page's last
  // window to his pose's heading and lens from an eye east of the page's foot)
  let vcEnd = vcWin, rollK = 1;
  // (r10-wypolish) THE BLANK IN THE TILT. The island's own sage (it chooses the plants for the live camera) holds
  // none past about 115 m of ground from the eye, so the ending's first stretch, with the eye held at D = 400 m (and
  // then 30 / (1 - v) m) from the window's middle, drew the bare ground for about 0.3 s ("there's nothing in that...
  // It's kind of just blank"). On the foot's path the eye is held at endD = 100 m instead (the ground's scale in
  // the window is the lens's, unchanged; the strips' own camera, v = 1, is unchanged). ?endD=400 / ?wypolish=old: as before
  let Dc = D;
  const pathTop = { A0, A1, d0, m0, vc: vcWin };
  /** the foot's path for this window (or, ?footVc=, for the ground's place `vc` of a recorded film's reference window:
   *  tools/ship/wyfilm-capture.mjs --ending; wyfilm2) */
  const footOf = (): { A0: V3; A1: V3; d0: number; m0: number; vc: number } => {
    // (the ground's last row, whichever way the seam shifts it; with no seam, the page's own)
    const vc = q.has('footVc') ? num('footVc', 0) : v0 + ((WRAP_OLD ? Math.min(total, edgeK * SH) : total - shiftOf(N - 1)) - H / 2) / ppm, a1: V3 = [xc, yBluff, (vc + yBluff * cosP) / sinP];
    // (r9-wyroom) the eye stands on the sage: at most 2 m inside its east end (sageEast), so the last view's lower half
    // is the sage field, not the coarse bare ground past the cut that 45 m east of the foot stood on (the ending's
    // "flat dark lower half"); ?endBack=45 the old eye (and the default under ?wrap=old)
    const back = q.has('endBack') || WRAP_OLD ? num('endBack', 45) : Math.max(4, Math.min(45, z0 + sageEast - 2 - a1[2]));
    const ze = a1[2] + back, eye: V3 = [xc, ctx.heightAt(xc, ze) + num('endUp', 5), ze];
    const d = Math.min(300, Math.max(30, (a1[0] - eye[0]) * f0[0] + (a1[1] - eye[1]) * f0[1] + (a1[2] - eye[2]) * f0[2]));
    return { A0: [eye[0] + f0[0] * d, eye[1] + f0[1] * d, eye[2] + f0[2] * d], A1: a1, d0: d, m0: focal0 / d, vc };
  };
  const setPath = (foot: boolean): void => {
    onFoot = foot;
    Dc = foot && POLISH ? num('endD', 100) : D;
    if (!foot) { ({ A0, A1, d0, m0 } = pathTop); vcEnd = pathTop.vc; rollK = 1; return; }
    const p = footOf();
    A1 = p.A1; d0 = p.d0; A0 = p.A0; m0 = p.m0; vcEnd = p.vc; rollK = 0;
  };
  const turn = ((270 - BEND_POSE.heading + 540) % 360) - 180;
  let world: any = null;
  (ctx.world.parent ?? ctx.world).traverse((o: any) => { if (o.name === 'wyoming world') world = o; });
  let skyOut = false;
  const poseAt = (v: number): { position: V3; target: V3; fov: number; roll: number; hh: number; k: number; c: number; pitch: number; eyeDist: number } => {
    const k = Math.pow(1 - v, KPOW) / d0;
    const c = Math.min(k > 0 ? 1 / k : Infinity, Dc);
    const hh = H / 2 / (m0 * Math.pow(ppm / m0, v));
    const pitch = BEND_POSE.pitch + (-PITCH - BEND_POSE.pitch) * v;
    const f = fwd(BEND_POSE.heading + turn * v, pitch);
    const A: V3 = [A0[0] + (A1[0] - A0[0]) * v, A0[1] + (A1[1] - A0[1]) * v, A0[2] + (A1[2] - A0[2]) * v];
    const position: V3 = [A[0] - f[0] * c, A[1] - f[1] * c, A[2] - f[2] * c];
    return { position, target: [A[0] + f[0] * 600, A[1] + f[1] * 600, A[2] + f[2] * 600], fov: (2 * Math.atan(hh / c)) / RAD, roll: BEND_POSE.roll * (1 - v) * rollK, hh, k, c, pitch, eyeDist: k > 0 ? 1 / k : Infinity };
  };
  // HIS SKY OVER THE MOVE (N47, November 6; Jack: "keep the island clouds the way that they are and then transition even
  // if the clouds don't match up one to one"). His photograph's sky is his edit's, the island's the 8 August cumulus. The
  // island draws his sky at infinity behind its world (islands/wyoming/his-sky.ts, by __wyoming.hisSky), so the
  // photograph dissolves into a 3D frame with the same sky, and then, as the tilt takes the sky out of the window, his
  // sky cross-fades to the island's on the move's clock: whole at his pose, gone by the time the window's top edge
  // comes down to SKY_GONE degrees over the horizon (the range's skyline is 2 to 6). The way up is the same clock run
  // backwards, so the same in reverse. A function of the camera's progress only (the film's recorder draws __room.at(v)
  // frames). The closing turn's path (the foot) never shows it. ?skyfade=0 the plain hand-over.
  // (site-kx36, proxy-6's F1) WHEN: on the move's PROGRESS, from SKY_FROM (the camera under way) to the sky's leaving,
  // not on its clock from the start. The clock version faded half of his sky (1 -> 0.54) while the progress went 0 ->
  // 0.04, about 0.33 s with the camera all but still and the sky a third of the window, so the cumulus' grey rims came
  // up as ghost outlines over his still streaks. The sky's share of the window falls about evenly with the progress
  // (measured, his sky against the cumulus frame by frame, laptop: 29% of the window at 0, 25% at 0.05, 20% at 0.1, 13%
  // at 0.15, 6% at 0.2, gone at 0.25), so the fade now rides the tilt: whole until 0.04, half at about 0.15, gone on
  // the frame the last sky leaves (SKY_GONE 3 degrees, was 2: the laptop's last sky at about 0.25, the fade's end
  // 0.253, was 0.266; the Dell's 0.233 and 0.235, was 0.249). ?skyfade=clock the clock version (with ?skyGone=2 as
  // it was); ?skyFrom= where it starts.
  const SKY_FADE = q.get('skyfade') !== '0', SKY_CLOCK = q.get('skyfade') === 'clock';
  const SKY_GONE = num('skyGone', 3), SKY_FROM = num('skyFrom', 0.04);
  const easeInv = (y: number): number => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (ease(m) < y) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };
  let skyGoneT = 0, skyGoneV = 1;
  const hisSkyAt = (v: number): void => {
    const hs = wy.hisSky;
    if (!hs || !SKY_FADE) return;
    if (onFoot || v >= 1) { hs.set(0); return; }
    if (!skyGoneT) {
      // the clock's time at which the window's top corner is SKY_GONE degrees over the horizon (poseAt: pitch and roll)
      let vg = 1;
      for (let k = 1; k <= 1000; k++) { const p = poseAt(k / 1000); if (p.pitch + Math.atan(p.hh / p.c) / RAD + Math.abs(p.roll) < SKY_GONE) { vg = k / 1000; break; } }
      skyGoneV = vg;
      skyGoneT = Math.max(0.05, easeInv(vg));
      note(`his sky: out of the window at progress ${vg.toFixed(3)}, ${(skyGoneT * SECS).toFixed(2)} s into the tilt; the fade from progress ${Math.min(SKY_FROM, vg / 2).toFixed(3)}${SKY_CLOCK ? ' (the clock version)' : ''}`);
    }
    if (SKY_CLOCK) { hs.set(1 - smooth(clamp01(easeInv(v) / skyGoneT))); return; }
    const from = Math.min(SKY_FROM, skyGoneV / 2);
    hs.set(1 - smooth(clamp01((v - from) / (skyGoneV - from))));
  };
  const place = (v: number): void => {
    hisSkyAt(v);
    if (v >= 1) placeRide(vcEnd);
    else {
      const p = poseAt(v);
      pj.hh = p.hh; pj.k = p.k; pj.c = p.c;
      handle.setCamera({ position: p.position, target: p.target, fov: p.fov, roll: p.roll });
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
    }
    // the horizon out of the window (3 degrees to spare): the range and the cumulus' pass are not drawn
    const p = v >= 1 ? null : poseAt(v);
    skyOut = shed && inMove && (!p || -p.pitch - Math.atan(p.hh / p.c) / RAD - Math.abs(p.roll) > 3);
    if (world) world.visible = !skyOut;
  };
  // (the cumulus' own pass is asked for from the island's frame hook whatever is in view: left out here, the engine
  // untouched, by passing over the one render call whose scene holds its mesh)
  {
    const r = ctx.renderer as any, render = r.render.bind(r), isCu = new WeakMap<object, boolean>();
    r.render = (scene: any, c: any): unknown => {
      if (skyOut) {
        let cu = isCu.get(scene);
        if (cu === undefined) { cu = false; scene.traverse((o: any) => { if (o.name === 'wyoming cumulus') cu = true; }); isCu.set(scene, cu); }
        if (cu) return undefined;
      }
      return render(scene, c);
    };
  }

  // ---- frames by hand (the engine stays paused: its time stands at ?t=0, so a live frame and a piece are one picture)
  let onDrawn: (() => void) | null = null;
  // the room's river for the move's camera: painted over the engine's frame, in the frame's own task (rc.draw first, then whoever waits on the frame)
  let rc: RiverCamera | null = null;
  let mv: Move | null = null; // the far bank recorded at full pixels (_wyoming-room-move.ts)
  // (sundown, November 6; bead site-r5l) ?sunset=1: the closing turn's sky, sun and rays laid over the river camera's
  // frame on the foot's path, in the same task (_wyoming-room-sunset.ts; the recorder's --sunset, with &sun= for the land)
  let sunset: Sunset | null = null, onFoot = false;
  ctx.onFrame(() => { if (rc && inMove) { const c = rc; queueMicrotask(() => { if (mv) mv.frame(c); else c.draw(); if (onFoot && q.get('sunset') === '1') (sunset ??= mountSunset((river as any).device, (river as any).format, q, { renderer: ctx.renderer, clouds: () => wy.clouds?.() })).paint(c); }); } if (onDrawn) { const f = onDrawn; onDrawn = null; queueMicrotask(f); } });
  const drawOnce = (): Promise<void> => new Promise((res) => { onDrawn = res; ctx.requestFrame(); window.setTimeout(res, 500); });
  const device = (ctx.renderer as any).backend?.device as { queue: { onSubmittedWorkDone: () => Promise<void> } } | undefined;
  const gpuDone = (): Promise<void> => (device ? device.queue.onSubmittedWorkDone() : new Promise((r) => requestAnimationFrame(() => r())));
  gpuIdle = gpuDone;
  let inMove = false;
  /** The engine's resolution and the sage's budget: the move's, or the pieces' (full). One unseen frame makes it so. */
  const setMode = async (move: boolean): Promise<void> => {
    inMove = move;
    if (sage) sage.budget.triangles = move ? MOVE_TRIS : RIDE_TRIS;
    // the move: the island's own water out of the engine's picture, the room's river over it (the strips' river, so the landing changes no water)
    if (rc) { for (const m of waterMeshes) m.visible = !move; if (rc.canvas) rc.canvas.style.visibility = move ? 'visible' : 'hidden'; }
    if (trees) trees.debug.detail = move ? TREE_DETAIL : 1;
    mv?.mode(move);
    const tier = move ? MOVE_TIER : 0;
    let changed = false;
    if (gov.tier !== tier) { gov.set(tier, gov.lock, 'the room'); changed = true; }
    if (stripSize === move || sketchSize) { stripSize = !move; sketchSize = false; asStrip(() => window.dispatchEvent(new Event('resize'))); changed = true; }
    if (changed) { await drawOnce(); await gpuDone(); }
    if (!move) { skyOut = false; if (world) world.visible = true; rc?.free(); }
  };

  // ---- the strips (the ride spike's scheme, a third of the window each; the layers are _wyoming-room-wind.ts's)
  const lens = new PerspectiveCamera();
  lens.matrixAutoUpdate = false;
  const WIDE = 1.25;
  const slot = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  const raf = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));
  // While strips are made the sage is chosen HERE only (the island's own driver would choose again for the engine's
  // camera in the middle of a strip and put back the plants taken off the trail).
  let ownSage = false;
  if (sage) { const up = sage.update; sage.update = (...a: unknown[]): void => { if (inMove) up(...a); else if (ownSage) asStrip(() => up(...a)); }; }
  const LENS_M = q.get('sage') !== 'island' && q.get('sage') !== '0' ? 16 : 6; // metres of ground past the strip, both ways together, the selection takes in
  /** `lod`: a factor on every plant's size on screen as the sage and the trees see it (r10-wypolish: the sketch's blocks
   *  ask for the strips' own levels, dprE / SKETCH, so a block holds the plants a strip holds, not the far level's cards) */
  const choose = async (hPx = SH, lod = 1): Promise<void> => {
    let t = performance.now();
    if (sage) {
      ownSage = true;
      // the selection's lens: a quarter wider, and 3 m taller each way than the strip (a crown that reaches in from
      // outside is drawn; its plant is read for the trail)
      lens.projectionMatrix.copy(cam.projectionMatrix);
      lens.projectionMatrix.elements[0] /= WIDE;
      lens.projectionMatrix.elements[5] /= 1 + (LENS_M * ppm) / hPx;
      lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
      lens.matrix.copy(cam.matrixWorld);
      lens.matrixWorld.copy(cam.matrixWorld);
      lens.matrixWorldInverse.copy(cam.matrixWorldInverse);
      sage.debug.detail = (1 + (LENS_M * ppm) / hPx) * lod;
      for (let i = 0; i < 400; i++) {
        sage.update(0, 0, lens);
        if (sage.stats().pending === 0 && i > 0) break;
        if (performance.now() - t > 4) { await slot(); t = performance.now(); }
      }
      sage.debug.detail = WIDE;
      ownSage = false;
    }
    if (trees) for (let i = 0; i < 400; i++) {
      trees.update(0, 0, cam, engineCanvas.height);
      if (trees.stats().pending === 0) break;
      if (performance.now() - t > 4) { await slot(); t = performance.now(); }
    }
  };
  const windInfo = wy.info?.().wind ?? { speed: 2.93, fromDeg: 316 };
  const backend = (ctx.renderer as any).backend;
  const wind: Wind = createWind({
    device, width: Math.round(W * dprE), height: SHd, winH: H, pxm: ppm * dprE, dpr: dprE, sinP, cosP, v0, wind: windInfo,
    gain: num('gain', 2), shimmer: num('shimmer', 0.06), marks: false, margin: num('margin', 120), smooth: num('smooth', 6),
    hover: { lean: num('hover', 0.035), radius: num('hoverR', 2.2), front: num('hoverV', 7) },
  });
  wind.live.amp = 0;
  // the evening, the night and the fire: a pass after the wind's on the strips they reach (_wyoming-room-night.ts)
  const night = mountNight({ device, wind, W, SH, dpr: dprE, ppm, sinP, cosP, q });
  if (q.has('windT')) wind.freeze(num('windT', 0));
  if (q.has('windShow')) wind.show(num('windShow', 0));
  // ---- the river (_wyoming-room-river.ts, hosted on the wind's canvases): a strip whose ground holds water is drawn
  // with the island's water surface hidden (one picture is the wind's and the river's bed), and each frame the water
  // is painted over the wind's pass on the same canvas texture; a strip that is all water has the water's pass alone.
  // Its time stands at 0 under the photograph and through the move (the island's water there is a still), and runs
  // from the release, eased in over a second.
  let river: River | null = null;
  let slickFloor = 0.2;
  let flowAt: number | null = null;
  const FLOW_IN = 1;
  const riverClock = (): number => { if (flowAt === null) return 0; const u = (performance.now() - flowAt) / 1000; return u < FLOW_IN ? (u * u) / (2 * FLOW_IN) : u - FLOW_IN / 2; };
  const wetOf = new Map<number, 0 | 1 | 2>();
  /** 0: no water in strip k; 1: water and ground; 2: all water */
  let wet = (_k: number): 0 | 1 | 2 => 0;
  const waterMeshes: any[] = [];
  if (num('river', 1) !== 0 && device) {
    try {
      const field = await (fieldEarly ?? loadRiverField(riverBase, bendData.water, wy.info().cut, MOUNT_FAST));
      const sdir = ctx.sunDirection as { x: number; y: number; z: number };
      const lookArg: Partial<RiverLook> = {};
      for (const k of Object.keys(RIVER_LOOK) as (keyof RiverLook)[]) {
        const name = k === 'sky' ? 'skyc' : k;
        if (!q.has(name)) continue;
        const v = (q.get(name) as string).split(',').map(Number);
        if (v.every(Number.isFinite)) (lookArg as any)[k] = v.length === 1 ? v[0] : v;
      }
      // (fifth builder) the rail's slick reaches into the thin water too: the stones under the shallows are as light as
      // the bar's, and light ink has to hold on every wet pixel under the words (?calmFloor= ?calmBand= put it back)
      if (lookArg.calmFloor === undefined) lookArg.calmFloor = 0.02;
      if (lookArg.calmBand === undefined) lookArg.calmBand = 0.08;
      river = mountRiver(device, {
        field, width: Math.round(W * dprE), height: SHd, pxm: ppm * dprE, dpr: dprE, xc, v0, sinP, cosP,
        sun: [sdir.x, sdir.y, sdir.z], still: reduce.matches, look: lookArg, host: true, clock: riverClock,
      });
      if (q.has('riverT')) river.freeze(num('riverT', 0));
      if (q.has('riverShow')) river.show(num('riverShow', 0));
      (ctx.scene as any).traverse((m: any) => { if (typeof m.name === 'string' && /^wyoming bend water/.test(m.name)) waterMeshes.push(m); });
      wet = (k: number): 0 | 1 | 2 => {
        let w = wetOf.get(k);
        if (w !== undefined) return w;
        // the strip's ground on the field's lattice (and a quarter metre round it)
        let any = false, all = true;
        for (let Y = k * SH - 25; Y <= (k + 1) * SH + 25; Y += 25) {
          const z = (v0 + Y / ppm + field.level0 * cosP) / sinP;
          for (let X = -25; X <= W + 25; X += 25) { const d = field.sample(xc + (X - W / 2) / ppm, z).depth; if (d > -0.12) any = true; if (d < 0.12) all = false; }
        }
        w = !any ? 0 : all ? 2 : 1;
        wetOf.set(k, w);
        return w;
      };
      const rv = river;
      wind.setOver({ has: (k) => rv.has(k), whole: (k) => wet(k) === 2, paint: (k, view, load) => void rv.over(k, view, load) });
      if (num('riverMove', 1) !== 0) {
        rc = mountRiverCamera(river, ctx as any);
        const c = rc.canvas as HTMLCanvasElement;
        c.style.position = 'absolute'; c.style.visibility = 'hidden';
        host.appendChild(c);
      }
      slickFloor = river.look.calmFloor;
      if (!o.skipMove || !CALM) river.look.calmFloor = 9;
      o.onRiver?.(river);
      note(`river: field ${Math.round(field.ms)} ms, ${waterMeshes.length} water meshes`);
    } catch (e) { river = null; rc = null; console.error('the river is left out', e); }
  }
  /** the island's own water surface out of the engine's picture (a strip that holds water); the call that puts it back */
  const hideWater = (): (() => void) => { const was = waterMeshes.map((m) => m.visible); for (const m of waterMeshes) m.visible = false; return () => waterMeshes.forEach((m, i) => { m.visible = was[i]; }); };
  const setCovers = (): void => {
    if (!river) return;
    river.setCovers(o.covers ? o.covers() : [...document.querySelectorAll<HTMLElement>('#page .ph')].map((b) => ({ x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight })));
  };
  // the rail's slick (river.setCalm, laid by page position) is not there under the photograph or during the move (it
  // would be a dark rectangle out on the river as the camera comes over): it comes in from the deep water once the
  // page is let go, by its depth floor running down from over the channel's deepest to the look's own
  let slickRun = 0;
  const slick = (on: boolean, ms: number): void => {
    if (!river) return;
    const id = ++slickRun, lk = river.look, from = Math.min(lk.calmFloor, 2.2), to = on ? slickFloor : 2.2, a = performance.now();
    const f = (): void => { if (id !== slickRun) return; const u = ms > 0 ? clamp01((performance.now() - a) / ms) : 1; lk.calmFloor = u >= 1 && !on ? 9 : from + (to - from) * smooth(u); if (u < 1) requestAnimationFrame(f); };
    f();
  };
  let ampRun = 0;
  const ampTo = (to: number, ms: number, wait = 0): void => {
    const id = ++ampRun, from = wind.live.amp, a = performance.now() + wait;
    const f = (): void => { if (id !== ampRun) return; const u = clamp01((performance.now() - a) / ms); wind.live.amp = from + (to - from) * smooth(u); if (u < 1) requestAnimationFrame(f); };
    f();
  };
  // the plants' leaves and wood, and (all) their shade on the ground: hidden for the bare pictures and the bare depth
  const hide = (all: boolean): (() => void) => {
    const ms: any[] = [];
    sage?.object?.traverse?.((m: any) => { if (typeof m.name === 'string' && (/^sage (leaves|wood|far cards)/.test(m.name) || (all && /^sage .*shade/.test(m.name)))) ms.push(m); });
    const was = ms.map((m) => m.visible);
    for (const m of ms) m.visible = false;
    return () => ms.forEach((m, i) => { m.visible = was[i]; });
  };
  let depthRT: RenderTarget | null = null;
  const depthMode: 0 | 1 | 2 = (ctx.renderer as any).logarithmicDepthBuffer === true ? 2 : (ctx.renderer as any).reversedDepthBuffer === true ? 1 : 0;
  /** The scene's depth as the lens sees it now, into a one-sample target of the strip's size; the GPU's texture. */
  const drawDepth = (): any => {
    if (!depthRT) {
      depthRT = new RenderTarget(engineCanvas.width, engineCanvas.height, { samples: 0, depthBuffer: true });
      const dt = new DepthTexture(engineCanvas.width, engineCanvas.height);
      dt.type = FloatType;
      depthRT.depthTexture = dt;
    }
    const r = ctx.renderer as any;
    const was = r.getRenderTarget();
    r.setRenderTarget(depthRT);
    r.render(ctx.scene, cam);
    r.setRenderTarget(was);
    const d = backend.get(depthRT.depthTexture);
    return d.texture ?? d.msaaTexture;
  };

  // ---- the trail (October 9, fourth builder: under the rail). ONE worn band about 3 m wide whose line runs down
  // the page under the rail's words, from the foot of the cutbank on the rail's line to the page's foot: the rail is
  // fixed at the window's left, so the band's middle is a straight line on the page and only its two shoulders wander
  // (sines of unlike lengths: no stretch repeats). The photographs lie beside it. Dark ink must hold on it under every
  // line of the rail, so a plant goes (from the sage's own instances, before the strip is drawn: leaves, wood and
  // shade together) when its crown, or the shade it throws, would reach the words' range; every other plant is whole
  // and its crown overhangs the shoulder. The earth itself is worn in the bake (_wyoming-room-wind.ts BAKE_FRAG).
  const trailOn = num('trail', 1) !== 0 && W >= 960;
  const rail = o.rail ?? { left: 28, right: 312 };
  const railNorth = ((rail.left + rail.right) / 2 - W / 2) / ppm;
  // its start: the first dry ground east of the water on the rail's own line, and `trail0` metres on
  const yShore = ((z0 + eastEdge(railNorth)) * sinP - yWater * cosP - v0) * ppm;
  const yTrail = ((z0 + eastEdge(railNorth) + num('trail0', 0.6)) * sinP - yWater * cosP - v0) * ppm;
  /** trees: every one along the page (x, the page's y of its top and foot, its crown's half width, all CSS px), and
   *  whether it stands on the track's line */
  const treesAt: { x: number; y0: number; y1: number; r: number; tall: number; on: boolean }[] = [];
  /** the track at page y: its two edges (CSS px) and how much of it is there (0 above its start, 1 from 2 m on) */
  // (site-dnt, November 6, 2026) A TRAIL, NOT A SIDEBAR. Jack: "I think you're right about the band kind of reading
  // more like a tan sidebar than a trail. ... We should fix it" (2026-10-09-wyoming-room-review:31). The band's two
  // shoulders wandered 10 px about lines 22 px outside the words, so it ran down the page as one even stripe the
  // rail's width, its right edge parallel to the photographs' column. The words' range (and 12 px either side) stays
  // worn earth, where the dark ink holds; the right shoulder now swings out into the field and back, up to about 210 px
  // past the rail over a few hundred to a couple of thousand px of page (sines of unlike lengths: no stretch repeats),
  // and the left one a little off the window's edge, so in the open stretches, where the field is seen whole, the band
  // reads as a track worn through the sage, wider where the riders spread, the sage standing on its shoulders (a plant
  // is still taken out only where its crown or shade would reach the words). Under the photographs' rows it is unseen.
  // ?trailwander=0: the even band, as before.
  const WANDER = num('trailwander', 1);
  const trailAt = (y: number): { xl: number; xr: number; on: number } => {
    const t = y - yTrail;
    const on = trailOn ? smooth(clamp01(t / 200)) : 0;
    const wl = 5 * Math.sin(t / 173 + 4.1) + 3 * Math.sin(t / 61 + 0.4) + 2 * Math.sin(t / 397 + 1.9);
    const wr = 5 * Math.sin(t / 211 + 1.0) + 3 * Math.sin(t / 79 + 2.9) + 2 * Math.sin(t / 467 + 0.3);
    const out = WANDER * Math.max(0, 120 * Math.sin(t / 1270 + 0.7) + 70 * Math.sin(t / 523 + 2.2) + 30 * Math.sin(t / 211 + 5.1) - 10);
    const back = WANDER * Math.max(0, 20 * Math.sin(t / 911 + 1.3) + 8 * Math.sin(t / 287 + 0.2));
    return { xl: Math.min(rail.left - 12, rail.left - 22 + wl - back), xr: Math.max(rail.right + 12, rail.right + 22 + wr + out), on };
  };
  /** the trees along the page (one look with a lens over the whole stretch): none is moved or cut; one that stands
   *  on the track's line is reported (__room.treesAt, `on`) */
  const findTrees = async (): Promise<void> => {
    if (!trees) return;
    const mid = total / 2, span = total + 3000;
    placeRide(v0 + mid / ppm, span / ppm / 2);
    await quiet();
    for (let i = 0; i < 400; i++) { trees.update(0, 0, cam, engineCanvas.height); if (trees.stats().pending === 0 && i > 0) break; if (i % 8 === 7) await slot(); }
    const seen = new Map<string, { x: number; y: number; tall: number }>();
    trees.object.traverse((m: any) => {
      const at = m.geometry?.getAttribute?.('iPos'), n = m.geometry?.instanceCount ?? 0;
      if (!at || !n) return;
      const a = at.data.array as Float32Array, st = at.data.stride as number, e = m.matrixWorld.elements;
      for (let p = 0; p < n; p++) {
        const o = p * st, lx = a[o], ly = a[o + 1], lz = a[o + 2];
        const xw = e[0] * lx + e[4] * ly + e[8] * lz + e[12], yw = e[1] * lx + e[5] * ly + e[9] * lz + e[13], zw = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
        const x = W / 2 + (xw - xc) * ppm, y = (zw * sinP - yw * cosP - v0) * ppm;
        if (x < -600 || x > W + 600 || y < -300 || y > total + 3000) continue;
        const key = `${Math.round(x / 20)},${Math.round(y / 20)}`, tall = a[o + 11] > 2 && a[o + 11] < 45 ? a[o + 11] : 0;
        const was = seen.get(key);
        if (!was) seen.set(key, { x, y, tall }); else if (tall > was.tall) was.tall = tall;
      }
    });
    // (a tree is in several of its meshes, a few px apart: one entry each, the tallest reading)
    const list: { x: number; y: number; tall: number }[] = [];
    for (const T of seen.values()) { const o = list.find((q) => Math.hypot(q.x - T.x, q.y - T.y) < 80); if (!o) list.push(T); else o.tall = Math.max(o.tall, T.tall); }
    list.sort((a, b) => a.y - b.y);
    for (const T of list) {
      const tall = T.tall || 9, r = Math.min(3.2, Math.max(1.3, tall * 0.2)) * ppm, y0 = T.y - tall * cosP * ppm - r, y1 = T.y + r * 0.6;
      let on = false;
      if (trailOn && y1 > yTrail) for (let y = Math.max(y0, yTrail); y <= y1; y += 20) { const E = trailAt(y); if (T.x + r > E.xl && T.x - r < E.xr) { on = true; break; } }
      treesAt.push({ x: T.x, y0, y1, r, tall, on });
    }
    note(`trees: ${treesAt.length} along the page, ${treesAt.filter((t) => t.on).length} on the track's line`);
  };
  // how far (m) to the page's right a plant's shade is taken to fall past its crown
  const SHADE = num('shadeReach', 0.45), CROWN = num('crownK', 0.45), radii: number[] = [];
  /** After the sage is chosen for a strip: every plant whose crown, or whose shade (the sun is in the south-west: it
   *  falls to the page's right), would reach the words' range is put out of the picture (its records in the sage's
   *  instance buffers sunk far under the ground; the next choosing writes them afresh). A plant's half width is its
   *  shade's (the sage's own record); with none, 0.6 m. */
  const offTrail = (k: number): number => {
    if (!trailOn || !sage || (k + 1) * SH + 600 < yTrail) return 0;
    let removed = 0;
    sage.object.updateWorldMatrix(true, false);
    const e = sage.object.matrixWorld.elements;
    const key = (lx: number, lz: number): string => `${Math.round(lx * 40)},${Math.round(lz * 40)}`;
    const radius = new Map<string, number>();
    const each = (re: RegExp, f: (m: any, a: Float32Array, o: number) => boolean): void => {
      sage.object.traverse((m: any) => {
        if (typeof m.name !== 'string' || !re.test(m.name)) return;
        const at = m.geometry?.getAttribute?.('iPos'), n = m.geometry?.instanceCount ?? 0;
        if (!at || !n) return;
        const a = at.data.array as Float32Array, st = at.data.stride as number;
        let hit = false;
        for (let p = 0; p < n; p++) { const o = p * st; if (a[o + 1] < -1e4) continue; if (f(m, a, o)) hit = true; }
        if (hit) at.data.needsUpdate = true;
      });
    };
    each(SHADE_RE, (_m, a, o) => { radius.set(key(a[o], a[o + 2]), a[o + 7]); return false; });
    each(PLANT_RE, (m, a, o) => {
      const lx = a[o], ly = a[o + 1], lz = a[o + 2];
      const xw = e[0] * lx + e[4] * ly + e[8] * lz + e[12], yw = e[1] * lx + e[5] * ly + e[9] * lz + e[13], zw = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
      const fy = (zw * sinP - yw * cosP - v0) * ppm + stripShift, T = trailAt(fy);
      if (T.on < 0.02) return false;
      const rr = radius.get(key(lx, lz)); if (rr !== undefined) radii.push(rr);
      const fx = W / 2 + (xw - xc) * ppm, r = Math.min(1.2, Math.max(0.25, (rr ?? 0.6) * CROWN)) * ppm;
      // the words' range and a hand's width; up the track's first two metres the range opens from nothing
      const half = ((rail.right - rail.left) / 2 + 8) * T.on, mid = (rail.left + rail.right) / 2;
      if (fx - r > mid + half || fx + r + SHADE * ppm < mid - half) return false;
      sink(m, a, o);
      if (SHADE_RE.test(m.name)) removed++;
      return true;
    });
    return removed;
  };
  // ---- the riverbank (October 9, the trees builder; his ask: shrubs reaching the river's edge, then: two or
  // three large shrubs by the river, the sage beyond them as it is). The island's files untouched: after the sage is
  // chosen for a strip, its instance records are rewritten here. Every plant within `bankClear` metres east of the
  // water's edge (on its own line across the page) goes: leaves, wood and shade; over the next `bankEdge` metres the
  // stand comes in by a hash of each plant's place (the same plant has the same fate in every strip that sees it).
  // At each of `bankShrubs` (the page's x, and y from the water's edge on the middle line, CSS px; ; between) the widest
  // plant within 2.2 m stays as a riverbank shrub: drawn so its shade is `bankHalf` metres a side (about three times
  // the sage's size; iLod.w, iTint.w, iFoot.yzw), its tint the greenest and darkest the sage's material has, no
  // flowering stalks. A STAND-IN for willow, from the sage's own model. ?sage=island: the island's stand as it is.
  const SAGE_BIG = q.get('sage') !== 'island' && q.get('sage') !== '0' && !!sage;
  const BANK_CLEAR = num('bankClear', 17), BANK_EDGE = num('bankEdge', 3), BANK_HALF = num('bankHalf', 2.9);
  const BANK_SHRUBS: [number, number][] = (q.get('bankShrubs') ?? '1520,525;600,500;1000,150').split(';').map((t) => t.split(',').map(Number) as [number, number]).filter((t) => Number.isFinite(t[0]) && Number.isFinite(t[1]));
  const sageFrom = ((z0 + eastEdge(0)) * sinP - yWater * cosP - v0) * ppm;
  // (seventh builder) where the ordinary sage begins, px down the page from the water's edge on the middle line: the
  // page's ask (under its caterpillar photograph, so no small sage shares the open band with the big shrubs), or 600
  const BANK_Y = q.has('bankY') || o.sageLine === undefined ? num('bankY', 600) : o.sageLine - sageFrom;
  const edgeAt = new Map<number, number>();
  /** metres east of the water's edge, for a point `north` metres north of the page's middle at dz east of his pose */
  const pastEdge = (north: number, dz: number): number => { const i = Math.round(north); let v = edgeAt.get(i); if (v === undefined) { v = eastEdge(i); edgeAt.set(i, v); } return dz - v; };
  const bigStats = { kept: 0, gone: 0, half: [] as number[], shrubs: [] as number[][] };
  // (October 30; Jack: a shadow that looked cut off, and the sage under the picture looking wrong)
  // THE BANK SHRUBS' SHADE ON A FINER GRID. A shrub's shade is a strip along the sun's bearing laid on the ground at its
  // grid's vertices (kit/plants/ground-shade.ts SHRUB_GRID: 2 across, 6 along) and straight between them. The bank's
  // shrubs are the sage drawn about three times its size, so their strips' cells were metres wide, and where the bank
  // dips between two vertices the strip ran under the ground and the depth test cut it on the grid's lines: a shadow
  // with straight edges, apart from its shrub (?shadegrid=8,24 for every shrub took them away; ?shadekeep=0 did not).
  // Their shade records go to a batch of their own on BANK_GRID, drawn with the sage's own shade material, and the
  // originals are sunk: 16 across and 32 along (8 x 24 still left a lit notch on the bank's crest beside the upper
  // shrub; 16 x 32 and 32 x 32 none; three shrubs, about a thousand triangles each). ?bankGrid=2,6: as before.
  const BANK_GRID: Grid = ((v: number[]): Grid => (v.length === 2 && v.every((x) => Number.isInteger(x) && x >= 1 && x <= 64) ? [v[0], v[1]] : [16, 32]))((q.get('bankGrid') ?? '').split(',').filter(Boolean).map(Number));
  const BANK_OWN = BANK_GRID[0] !== 2 || BANK_GRID[1] !== 6;
  let bankShade: Batch | null = null;
  const hash01 = (a: number, b: number): number => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
  const bigSage = (k: number): number => {
    if (bankShade) { bankShade.count = 0; bankShade.done(); }
    // (the bank's last metre is some 2,000 px below the water's edge on the page at most: the edge runs obliquely)
    if (!SAGE_BIG || k * SH > sageFrom + Math.max(BANK_Y + 600, (BANK_CLEAR + BANK_EDGE + 30) * sinP * ppm)) return 0;
    sage.object.updateWorldMatrix(true, false);
    const e = sage.object.matrixWorld.elements;
    const key = (lx: number, lz: number): string => `${Math.round(lx * 40)},${Math.round(lz * 40)}`;
    const each = (re: RegExp, f: (m: any, a: Float32Array, o: number) => boolean): void => {
      sage.object.traverse((m: any) => {
        if (typeof m.name !== 'string' || !re.test(m.name)) return;
        const at = m.geometry?.getAttribute?.('iPos'), n = m.geometry?.instanceCount ?? 0;
        if (!at || !n) return;
        const a = at.data.array as Float32Array, st = at.data.stride as number;
        let hit = false;
        for (let p = 0; p < n; p++) { const o = p * st; if (a[o + 1] < -1e4) continue; if (f(m, a, o)) hit = true; }
        if (hit) at.data.needsUpdate = true;
      });
    };
    /** a plant's place: metres north of the page's middle, metres east of his pose, and its foot on the page (CSS px; y from the water's edge on the middle line) */
    const where = (a: Float32Array, o: number): [number, number, number, number] => {
      const lx = a[o], ly = a[o + 1], lz = a[o + 2];
      const xw = e[0] * lx + e[4] * ly + e[8] * lz + e[12], yw = e[1] * lx + e[5] * ly + e[9] * lz + e[13], zw = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
      return [xw - xc, zw - z0, W / 2 + (xw - xc) * ppm, (zw * sinP - yw * cosP - v0) * ppm - sageFrom];
    };
    // the shrubs: for each spot the nearest plant that throws a shade (a shrub, not a tuft of grass)
    const pickAt = BANK_SHRUBS.map(() => ({ key: '', half: 0 }));
    each(SHADE_RE, (_m, a, o) => {
      const [, , fx, fy] = where(a, o);
      BANK_SHRUBS.forEach((t, i) => { if (Math.hypot(fx - t[0], fy - t[1]) < 2.2 * ppm && a[o + 5] + hash01(a[o], a[o + 2]) * 1e-3 > pickAt[i].half) pickAt[i] = { key: key(a[o], a[o + 2]), half: a[o + 5] + hash01(a[o], a[o + 2]) * 1e-3 }; });
      return false;
    });
    const shrub = new Map<string, number>();
    for (const t of pickAt) if (t.key) shrub.set(t.key, BANK_HALF / Math.max(0.3, t.half));
    let gone = 0;
    each(PLANT_RE, (m, a, o) => {
      const [n, dz, , fy] = where(a, o);
      // (the bank: `bankClear` metres from the water, and the page's first `bankY` px past the water's edge whatever the edge's slant)
      const past = Math.min(pastEdge(n, dz), BANK_CLEAR + ((fy - BANK_Y) / (sinP * ppm)));
      if (past > BANK_CLEAR + BANK_EDGE) return false;
      const isShade = SHADE_RE.test(m.name), f = shrub.get(key(a[o], a[o + 2]));
      if (f === undefined) {
        if (past > BANK_CLEAR && hash01(a[o] * 1.37, a[o + 2] * 0.71) < smooth((past - BANK_CLEAR) / BANK_EDGE)) return false;
        sink(m, a, o);
        if (isShade) gone++;
        return true;
      }
      if (isShade) {
        bigStats.half.push(a[o + 5]); bigStats.shrubs.push([+n.toFixed(1), +past.toFixed(1), +f.toFixed(2)]); a[o + 5] *= f; a[o + 6] *= f; a[o + 7] *= f; bigStats.kept++;
        if (BANK_OWN) {
          if (!bankShade) {
            bankShade = new Batch(shadeGrid(BANK_GRID), gridIndices(BANK_GRID), m.material, ['iPos', 'iFoot', 'iSlope'], 8);
            bankShade.mesh.renderOrder = m.renderOrder;
            bankShade.mesh.name = 'sage bank shade';
            sage.object.add(bankShade.mesh);
          }
          const w = bankShade.next(); // (first: it may grow `data`)
          bankShade.data.set(a.subarray(o, o + 12), w);
          sink(m, a, o);
        }
      }
      else { a[o + 7] *= f; a[o + 11] *= f; if (/^sage leaves/.test(m.name)) { a[o + 8] = 1.6; a[o + 9] = num('bankVal', -1.2); a[o + 10] = 0; } }
      return true;
    });
    bigStats.gone += gone;
    bankShade?.done();
    return gone;
  };
  /** (November 30) After the sage is chosen for a strip: the plants in the page's bare rectangle put out of the picture, by
   *  the foot and half the crown; over BARE_EDGE px past it they come in by a hash of each plant's place, the same in
   *  every strip that sees it. */
  const BARE_EDGE = 130;
  const bareBand = (k: number): number => {
    const b = o.bare;
    if (!b || !sage || (k + 1) * SH < b.y0 - BARE_EDGE - 200 || k * SH > b.y1 + BARE_EDGE + 200) return 0;
    sage.object.updateWorldMatrix(true, false);
    const e = sage.object.matrixWorld.elements;
    const key = (lx: number, lz: number): string => `${Math.round(lx * 40)},${Math.round(lz * 40)}`;
    const half = new Map<string, number>();
    const each = (re: RegExp, f: (m: any, a: Float32Array, i: number) => boolean): void => {
      sage.object.traverse((m: any) => {
        if (typeof m.name !== 'string' || !re.test(m.name)) return;
        const at = m.geometry?.getAttribute?.('iPos'), n = m.geometry?.instanceCount ?? 0;
        if (!at || !n) return;
        const a = at.data.array as Float32Array, st = at.data.stride as number;
        let hit = false;
        for (let p = 0; p < n; p++) { const i = p * st; if (a[i + 1] < -1e4) continue; if (f(m, a, i)) hit = true; }
        if (hit) at.data.needsUpdate = true;
      });
    };
    each(SHADE_RE, (_m, a, i) => { half.set(key(a[i], a[i + 2]), a[i + 5]); return false; });
    let gone = 0;
    each(PLANT_RE, (m, a, i) => {
      const lx = a[i], ly = a[i + 1], lz = a[i + 2];
      const xw = e[0] * lx + e[4] * ly + e[8] * lz + e[12], yw = e[1] * lx + e[5] * ly + e[9] * lz + e[13], zw = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
      const fx = W / 2 + (xw - xc) * ppm, fy = (zw * sinP - yw * cosP - v0) * ppm + stripShift;
      const past = Math.hypot(Math.max(b.x0 - fx, 0, fx - b.x1), Math.max(b.y0 - fy, 0, fy - b.y1)) - 0.5 * Math.min(1.2, half.get(key(lx, lz)) ?? 0.3) * ppm;
      if (past > 0 && hash01(lx * 1.37, lz * 0.71) < smooth(clamp01(past / BARE_EDGE))) return false;
      sink(m, a, i);
      if (SHADE_RE.test(m.name)) gone++;
      return true;
    });
    return gone;
  };
  const trailRows = (k: number): Float32Array | null => {
    if (!trailOn || (k + 1) * SH < yTrail) return null;
    const rows = new Float32Array(SHd * 4);
    for (let j = 0; j < SHd; j++) { const T = trailAt(k * SH + (j + 0.5) / dprE); rows[j * 4] = T.xl * dprE; rows[j * 4 + 1] = T.xr * dprE; rows[j * 4 + 2] = T.on; }
    return rows;
  };
  /** The trail's dust: the bench's own bare earth (the island's sage ground in the sun, about (124, 118, 95)) turned
   *  a fifth of the way to the grey of his photographs' trail (wyoming-20250811-023's dust, mean (147, 136, 129)), then
   *  set to ONE lightness: sunlit dust pale enough that the rail's dark ink keeps 4.5:1 on it (relative luminance
   *  `trailY`; the ink needs 0.216). Fixed numbers, so the first strip drawn (cobbles, by the water) does not colour it. */
  let pale: [number, number, number] | null = null, lumRef = 1;
  const measurePale = (): void => {
    const m = [124 / 255, 118 / 255, 95 / 255], his = [147 / 255, 136 / 255, 129 / 255];
    const L = (c3: number[]): number => 0.3 * c3[0] + 0.59 * c3[1] + 0.11 * c3[2];
    lumRef = L(m);
    const f = L(m) / L(his), mix = [0, 1, 2].map((i) => m[i] * 0.8 + his[i] * f * 0.2);
    const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const Y = (c3: number[]): number => 0.2126 * lin(c3[0]) + 0.7152 * lin(c3[1]) + 0.0722 * lin(c3[2]);
    const want = num('trailY', 0.42);
    let g = 1;
    for (let i = 0; i < 24; i++) g *= Math.pow(want / Math.max(1e-4, Y(mix.map((c) => Math.min(1, c * g)))), 0.4);
    pale = mix.map((c) => Math.min(1, c * g)) as [number, number, number];
  };
  const sd = ctx.sunDirection as { x: number; z: number } | undefined;
  const sunL = Math.hypot(sd?.x ?? 0, sd?.z ?? 1) || 1;
  const sunNE: [number, number] = [(sd?.x ?? 0) / sunL, (sd?.z ?? 1) / sunL];
  const printsOn = num('prints', 1) !== 0;

  interface Piece { k: number; el: HTMLCanvasElement; state: 'empty' | 'drawing' | 'done'; ms: number }
  const pieces: Piece[] = [];
  for (let k = 0; k < N; k++) {
    const el = document.createElement('canvas');
    el.style.cssText = `top:${k * SH}px;width:${W}px;height:${SH}px`;
    el.width = 0; el.height = 0;
    rideEl.appendChild(el);
    pieces.push({ k, el, state: 'empty', ms: 0 });
  }
  // ---- (r10-wyfast) THE SKETCH. Jack found in review 10 that a fast scroll got ahead of the drawing, photographs and background alike. A strip costs some 100 to 135 ms (four
  // engine draws, a frame each; headless 2000x1200 at 2), and a fast scroll crosses one (400 px) in 30 to 50 ms: the
  // page showed its flat olive for up to 1.8 s of a 10,000 px/s scroll. Under the strips, the same ground drawn
  // cheaply: blocks of SK_K strips (1,600 px), each ONE engine draw at SKETCH device px a CSS px (0.5: a quarter of
  // the strips' each way), the trail, the bank and the fire's clearing taken out as for a strip, the island's own
  // still water where the room's river will be; kept for the visit on page-laid 2D canvases (the whole page some
  // 40 MB). They are drawn once, while he looks at the photograph (more) or, if he scrolled at once, first thing
  // after the move (pump), nearest the window first. And every strip, once made, is copied into its block as it
  // was painted (the river, the dust, the evening: `exact`), so ground once drawn never goes blank again. The live
  // strips are drawn over the sketch as before. ?sketch=0 (or ?wyfast=old): none; ?sketch=0.25..1 its resolution;
  // ?sketchK=4 strips a block.
  interface Block { k0: number; k1: number; el: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null; done: boolean }
  const blocks: Block[] = [];
  const exact = new Set<number>();
  if (SKETCH > 0) {
    if (POLISH) (wind as any).warmSketch?.();
    const starts: number[] = [];
    for (let k = 0; k < Math.min(N, seamK); k += SK_K) starts.push(k);
    for (let k = seamK; k < N; k += SK_K) starts.push(k);
    for (const k0 of starts) {
      const el = document.createElement('canvas');
      el.style.cssText = `top:${k0 * SH}px;width:${W}px;height:${SKH}px`;
      el.width = Math.round(W * SKETCH); el.height = Math.round(SKH * SKETCH);
      el.dataset.sketch = String(k0);
      rideEl.insertBefore(el, pieces[0]?.el ?? null); // under every strip; a later block over an earlier one
      blocks.push({ k0, k1: Math.min(N, k0 + SK_K, k0 < seamK ? seamK : N), el, ctx: null, done: false });
    }
  }
  const blockOf = (k: number): Block | undefined => blocks.find((b) => k >= b.k0 && k < b.k1);
  /** strip k as painted (its canvas, in the task it was painted in) into its block */
  const still = (k: number, c: HTMLCanvasElement | null): void => {
    const b = blockOf(k);
    if (!b || !c || !c.width) return;
    b.ctx ??= b.el.getContext('2d');
    b.ctx?.drawImage(c, 0, 0, c.width, c.height, 0, Math.round((k - b.k0) * SH * SKETCH), b.el.width, Math.round(SH * SKETCH));
    exact.add(k);
  };
  const sketchStat = { blocks: 0, ms: 0, worst: 0, tris: [] as number[], cards: [] as number[], gpu: [] as number[], paint: [] as number[], crowns: [] as number[] };
  /** The evening's light (_wyoming-room-night.ts, LIGHT_FRAG, the sunset hold: the page's default) on a sketch's rows,
   *  as a multiply by the page's place, so the last screens' sketch is not the day's colour under evening strips. Its
   *  low sun's long shade is not drawn (a sketch has no heights). */
  const evening = (c: CanvasRenderingContext2D, y0: number, h: number, page0: number): void => {
    const band = 4;
    let on = false;
    for (let y = y0; y < y0 + h; y += band) {
      const st = night.stageAt(page0 + (y - y0 + band / 2) / SKETCH);
      if (st <= 0.005) continue;
      const a = clamp01(st), b2 = clamp01(st - 1);
      const m = [1 + 0.05 * a, 1 - 0.1 * a, 1 - 0.3 * a].map((v, i) => v + ([1.04, 0.76, 0.5][i] - v) * b2);
      if (!on) { c.globalCompositeOperation = 'multiply'; on = true; }
      c.fillStyle = `rgb(${m.map((v) => Math.round(255 * Math.min(1, v))).join(',')})`;
      c.fillRect(0, y, c.canvas.width, Math.min(band, y0 + h - y));
    }
    if (on) c.globalCompositeOperation = 'source-over';
  };
  // (r10-wypolish) THE SKETCH'S PAINT (_wyoming-room-wind.ts, BAKE_FRAG fs). jack-review, r10: at 1:1 the sketch was
  // blocky and scaly (its plants were the far level's cards: a block is four strips under one draw, so every plant was
  // a quarter of its strip size to the level of detail; `choose`'s lod now asks for the strips' own levels), about 16%
  // more saturated than the strips, drew sage under the rail where the strips draw the trail's dust, and had none of
  // the evening's long shade. The picture now goes through one GPU pass: SK_OFF (sRGB units; the strips' fine shade the
  // sketch's pixels average away, measured at 1:1 at y 4,600 to 14,200: R and G 4 levels high, B 1), the trail's dust by
  // the bake's own ground() on ground only, and the evening with its low sun's shade from a mask drawn here from the
  // sage's shade records (each crown an ellipse on the page; its long shade the crown swept down the page away from the
  // low sun, as far as the night pass's march would find it). ?skOff=r,g,b (sRGB levels) ?skShade=0
  const offArg = (k: string, d: string): [number, number, number] => ((q.get(k) ?? d).split(',').map(Number).map((v) => (Number.isFinite(v) ? v / 255 : 0)).concat([0, 0, 0]).slice(0, 3)) as [number, number, number];
  const SK_OFF = offArg('skOff', '-9.5,-10,0'), SK_OFF_C = offArg('skOffC', '-7,-7,-3.5'), SK_DEBUG = q.get('skDebug') === '1';
  const SK_SHADE = num('skShade', 1) !== 0;
  // the dust a little darker: the strips' prints, stones and tufts (left out of the sketch: they are under its pixels)
  // darken their dust by about 5% on the whole (measured at 1:1, y 9,400 and 14,200, under the rail) ?skDust=
  const SK_DUST = num('skDust', 0.946);
  const skMaskCv = document.createElement('canvas'), skShadeCv = document.createElement('canvas');
  let inkScratch: HTMLCanvasElement | null = null;
  const SK_BLUR = num('skBlur', 1.5);
  const SK_CROWN = num('skCrown', 0.75);
  const sunNEp: [number, number] = [Math.cos(LOW_SUN.az * RAD), Math.sin(LOW_SUN.az * RAD)];
  const tanLow = Math.tan(LOW_SUN.alt * RAD);
  /** the night pass's ray (_wyoming-room-night.ts, the bake: tanE) at stage s, under the sunset hold */
  const tanAt = (s: number): number => (0.5 + (tanLow - 0.5) * clamp01(s)) * (1 - 0.1 * clamp01(s - 1));
  /** block b's mask at the sketch's pixels (bw x bh), RGBA: red a crown, green the low sun's long shade */
  const sketchMask = (b: Block, bw: number, bh: number, shift: number, evening: boolean): Uint8ClampedArray => {
    if (skMaskCv.width !== bw || skMaskCv.height !== bh) { skMaskCv.width = bw; skMaskCv.height = bh; }
    const c = skMaskCv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#000'; c.fillRect(0, 0, bw, bh);
    const S = ppm * SKETCH, top = b.k0 * SH;
    const crowns: number[] = []; // x, y (the crown's middle), rx, ry, tall, the foot's page y
    if (sage) {
      // each plant's crown from its leaves' record (its foot and its height, a[11]); its half width from its shade's
      // record (a[5], the foot's half width, keyed by place as offTrail does): a shade record alone is no crown
      sage.object.updateWorldMatrix(true, false);
      const e = sage.object.matrixWorld.elements;
      const key = (lx: number, lz: number): string => `${Math.round(lx * 40)},${Math.round(lz * 40)}`;
      const halfOf = new Map<string, number>();
      const recs = (re: RegExp, f: (a: Float32Array, o2: number) => void): void => sage.object.traverse((m: any) => {
        if (typeof m.name !== 'string' || !re.test(m.name)) return;
        const at = m.geometry?.getAttribute?.('iPos'), n = m.geometry?.instanceCount ?? 0;
        if (!at || !n) return;
        const a = at.data.array as Float32Array, st = at.data.stride as number;
        for (let i = 0; i < n; i++) if (a[i * st + 1] > -1e4) f(a, i * st);
      });
      recs(SHADE_RE, (a, o2) => halfOf.set(key(a[o2], a[o2 + 2]), a[o2 + 5]));
      recs(/^sage leaves \d+$/, (a, o2) => {
        const lx = a[o2], ly = a[o2 + 1], lz = a[o2 + 2];
        const xw = e[0] * lx + e[4] * ly + e[8] * lz + e[12], yw = e[1] * lx + e[5] * ly + e[9] * lz + e[13], zw = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
        const fx = W / 2 + (xw - xc) * ppm, fy = (zw * sinP - yw * cosP - v0) * ppm + shift;
        const tall = a[o2 + 11], half = halfOf.get(key(lx, lz)) ?? 0.4 * tall;
        const X = (fx * S) / ppm, Y = ((fy - top) * S) / ppm;
        const rx = half * S, ry = (half * sinP + 0.5 * tall * cosP) * S, cy = Y - 0.5 * tall * cosP * S;
        if (X + rx < -2 || X - rx > bw + 2 || cy - ry > bh + 2 || Y + 7 * S < -2) return;
        crowns.push(X, cy, rx, ry, tall, fy);
      });
    }
    if (evening && SK_SHADE) {
      // the night pass's march (_wyoming-room-night.ts, shade(): looks toward the low sun a step apart that grows with
      // the way, a look shaded where the crown there stands over the ray): so a crown's long shade is the part of it
      // that stands over the ray at each distance, moved down the page by it. Drawn on their
      // own canvas and laid on the mask through a small blur (the march's smoothstep and the strips' 1:1 crowns give a
      // soft edge; hard ellipses read as ovals). A tuft under 0.25 m throws none.
      if (skShadeCv.width !== bw || skShadeCv.height !== bh) { skShadeCv.width = bw; skShadeCv.height = bh; }
      const g = skShadeCv.getContext('2d') as CanvasRenderingContext2D;
      g.fillStyle = '#000'; g.fillRect(0, 0, bw, bh);
      g.fillStyle = 'rgb(0,255,0)';
      for (let i = 0; i < crowns.length; i += 6) {
        const h = crowns[i + 4];
        if (h < 0.25) continue;
        const s = night.stageAt(crowns[i + 5]);
        if (s <= 0.05) continue;
        const tE = tanAt(s), vx = -sunNEp[0] * S, vy = (-sunNEp[1] * sinP + tE * cosP) * S;
        const R = crowns[i + 2], X = crowns[i], Yf = crowns[i + 1] + 0.5 * h * cosP * S; // the foot
        // (wy-fire, November 6) the march is now unbroken (steps 0.08 + 0.05 d from 0.06 m; the strips' copies of a crown
        // apart from it are gone), so the sketch's shade is the crown swept the whole way: ellipses no further apart
        // than the crown's half width, at most a dozen
        const dEnd = Math.min(7, (h * 0.98 - 0.08) / tE), Rm = R / S;
        for (let d = 0.06; d <= dEnd; d += Math.max(Math.min(Math.max(0.08 + 0.05 * d, dEnd / 12), Rm), 0.04)) {
          const z = d * tE + 0.08;
          if (z >= h * 0.98) break;
          const f = Math.sqrt(1 - (z / h) * (z / h));
          g.beginPath(); g.ellipse(X + vx * d, Yf - ((h + z) / 2) * cosP * S + vy * d, R * f, R * f * sinP + ((h - z) / 2) * cosP * S, 0, 0, Math.PI * 2); g.fill();
        }
      }
      // each crown is lit but for its rim away from the low sun (its own far side, in the strips' march)
      g.fillStyle = '#000';
      for (let i = 0; i < crowns.length; i += 6) {
        if (crowns[i + 4] < 0.35 || night.stageAt(crowns[i + 5]) <= 0.05) continue;
        g.beginPath(); g.ellipse(crowns[i] + sunNEp[0] * crowns[i + 2] * 0.15, crowns[i + 1] - crowns[i + 3] * 0.22, crowns[i + 2] * 0.88, crowns[i + 3] * 0.82, 0, 0, Math.PI * 2); g.fill();
      }
      c.filter = `blur(${SK_BLUR}px)`;
      c.drawImage(skShadeCv, 0, 0);
      c.filter = 'none';
    }
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = 'rgb(255,0,0)';
    // (the crown's width from its shade's foot is about a third over its leaves': at the trail's edge the overshoot
    // kept the trail off a disc of bare ground beside the plant; the crown is taken in to SK_CROWN of that width)
    for (let i = 0; i < crowns.length; i += 6) { const rx = crowns[i + 2]; c.beginPath(); c.ellipse(crowns[i], crowns[i + 1], rx * SK_CROWN, crowns[i + 3] - (1 - SK_CROWN) * rx * sinP, 0, 0, Math.PI * 2); c.fill(); }
    c.globalCompositeOperation = 'source-over';
    sketchStat.crowns.push(crowns.length / 6);
    return c.getImageData(0, 0, bw, bh).data;
  };
  /** the trail's rows for block b at the sketch's pixels (bh rows from the block's top), or none above its start */
  const sketchTrail = (b: Block, bh: number): Float32Array | null => {
    if (!trailOn || b.k0 * SH + SKH < yTrail) return null;
    const rows = new Float32Array(bh * 4);
    for (let j = 0; j < bh; j++) { const T = trailAt(b.k0 * SH + (j + 0.5) / SKETCH); rows[j * 4] = T.xl * SKETCH; rows[j * 4 + 1] = T.xr * SKETCH; rows[j * 4 + 2] = T.on; }
    return rows;
  };
  /** one block: the sage chosen for its lens, the pieces' takings-out, one draw, copied where no strip is yet */
  const drawBlock = async (b: Block, go?: () => boolean): Promise<void> => {
    await quiet();
    const a = performance.now();
    const shift = shiftOf(b.k0);
    stripShift = shift;
    placeRide(v0 + (b.k0 * SH + SKH / 2 - shift) / ppm, SKH / ppm / 2);
    // (r10-wypolish) the trees at the strips' level of detail too, for the block's choosing and its draw (the engine's
    // own frame chooses the trees again from the canvas it draws, so the factor stands until the draw is done)
    const lod = POLISH ? dprE / SKETCH : 1, tdWas = trees?.debug?.detail;
    if (trees && POLISH) trees.debug.detail = lod;
    await choose(SKH, lod);
    bigSage(b.k0);
    offTrail(b.k1 - 1);
    for (let k = b.k0; k < b.k1; k++) night.clear(k, sage, (xw, yw, zw) => [W / 2 + (xw - xc) * ppm, (zw * sinP - yw * cosP - v0) * ppm + stripShift]);
    for (let k = b.k0; k < b.k1; k++) bareBand(k);
    await raf();
    // (r10-wypolish) a scroll came while the block was chosen: it is left for later before its draw (a block's draw at
    // the strips' level of detail is 35 to 45 ms of GPU; the move waits on the block in hand)
    if (POLISH && go && !go()) { if (trees) trees.debug.detail = tdWas; return; }
    performance.mark(`sketch ${b.k0}`);
    { const st = sage?.stats?.(); if (st) { sketchStat.tris.push(st.triangles?.total ?? 0); sketchStat.cards.push(st.far?.cards ?? 0); } }
    const g0 = performance.now();
    await drawOnce();
    await gpuDone();
    sketchStat.gpu.push(Math.round(performance.now() - g0));
    b.ctx ??= b.el.getContext('2d');
    const w = b.el.width, h = Math.round(SH * SKETCH);
    let src: HTMLCanvasElement = engineCanvas;
    if (POLISH && (wind as any).sketchPaint) {
      const a1 = performance.now();
      const bw = engineCanvas.width, bh = engineCanvas.height;
      const evAll = getEvening();
      const eve = !!evAll && night.stageAt(b.k1 * SH) > 0.005;
      const trail = sketchTrail(b, bh);
      if (trail && !pale) measurePale();
      const mask = sketchMask(b, bw, bh, shift, eve);
      src = wind.sketchPaint(engineCanvas, bw, bh, {
        originY: b.k0 * SH * SKETCH, pxm: ppm * SKETCH, mask, off: SK_OFF, offC: SK_OFF_C, debug: SK_DEBUG,
        trail: trail && pale ? { rows: trail, pale: pale.map((v) => v * SK_DUST) as [number, number, number], lumRef, sun: sunNE, prints: false } : null,
        ev: eve && evAll ? { stops: evAll.stops.map((v) => v * SKETCH), full: !!evAll.full } : null,
      });
      sketchStat.paint.push(Math.round(performance.now() - a1));
    }
    for (let k = b.k0; k < b.k0 + SK_K; k++) {
      if (exact.has(k) || (k >= b.k1 && blockOf(k))) continue;
      const y = Math.round((k - b.k0) * SH * SKETCH);
      b.ctx?.drawImage(src, 0, y, w, h, 0, y, w, h);
      if (b.ctx && src === engineCanvas) evening(b.ctx, y, h, k * SH);
      // (r10-wypolish) the rail's inks read the sketch too, until the strip is made (after a fast scroll the rail kept
      // the light ink it had over the sketch's rows, then turned dark as the strip came: a flip of every line)
      if (POLISH && src !== engineCanvas && o.onPicture && k < N) {
        inkScratch ??= document.createElement('canvas');
        if (inkScratch.width !== Math.round(W * dprE) || inkScratch.height !== SHd) { inkScratch.width = Math.round(W * dprE); inkScratch.height = SHd; }
        const ic = inkScratch.getContext('2d');
        if (ic) { ic.drawImage(src, 0, y, w, h, 0, 0, inkScratch.width, SHd); o.onPicture(k, k * SH, SH, inkScratch); }
      }
    }
    if (trees && POLISH && tdWas !== undefined) trees.debug.detail = tdWas;
    b.done = true;
    const ms = performance.now() - a;
    sketchStat.blocks++; sketchStat.ms += ms; sketchStat.worst = Math.max(sketchStat.worst, ms);
    if (POLISH) for (let k = b.k0 - 1; k <= b.k1; k++) edges(k);
  };
  // (r10-wypolish) THE SEAM. A made strip beside one not yet made stood over the sketch with a straight edge (a sharp
  // picture, then the sketch's softer one, along a horizontal line). Each such edge of a strip is FEATHER px of a
  // gradient mask (the sketch under it shows through), and goes to none on FADE_MS as the strip beside it comes in on
  // its own fade; a strip with both neighbours made has no mask at all. ?stripFade=150 (ms; 0: the cut, as before)
  // ?feather=40 (CSS px; 0: none)
  // (wyseam, October 29) the feather where a strip meets the sketch 96 px (was 40): a strip that comes late reads as
  // the same ground coming into focus, not a line across it. ?feather=40: as before
  const FADE_MS = num('stripFade', 150), FEATHER = num('feather', 96);
  const MASK = 'linear-gradient(to bottom, transparent 0px, #000 var(--wy-ft), #000 calc(100% - var(--wy-fb)), transparent 100%)';
  let maskReg = false;
  const featherOff = new Map<number, number>();
  /** strip k's rows are under the sketch (its block drawn, or the strip's own copy in it) */
  const sketched = (k: number): boolean => k >= 0 && k < N && (exact.has(k) || !!blockOf(k)?.done);
  /** strip k's two edges, feathered toward a neighbour that is not made over rows the sketch holds */
  const edges = (k: number): void => {
    if (FEATHER <= 0 || k < 0 || k >= N) return;
    const p = pieces[k], st = p.el.style;
    const up = p.state === 'done' && k > 0 && pieces[k - 1].state !== 'done' && sketched(k - 1);
    const dn = p.state === 'done' && k < N - 1 && pieces[k + 1].state !== 'done' && sketched(k + 1);
    if (up || dn) {
      if (!maskReg) {
        maskReg = true;
        for (const name of ['--wy-ft', '--wy-fb']) try { (CSS as any).registerProperty({ name, syntax: '<length>', inherits: false, initialValue: '0px' }); } catch { /* registered */ }
      }
      window.clearTimeout(featherOff.get(k));
      if (!st.maskImage) { st.setProperty('--wy-ft', '0px'); st.setProperty('--wy-fb', '0px'); st.transition = `--wy-ft ${FADE_MS}ms linear, --wy-fb ${FADE_MS}ms linear`; st.maskImage = MASK; st.setProperty('-webkit-mask-image', MASK); }
    }
    if (!st.maskImage) return;
    st.setProperty('--wy-ft', up ? `${FEATHER}px` : '0px');
    st.setProperty('--wy-fb', dn ? `${FEATHER}px` : '0px');
    if (!up && !dn) featherOff.set(k, window.setTimeout(() => { if (st.getPropertyValue('--wy-ft') === '0px' && st.getPropertyValue('--wy-fb') === '0px') { st.maskImage = ''; st.removeProperty('-webkit-mask-image'); } }, FADE_MS + 60));
  };
  /** the blocks not yet drawn, nearest the window first (ahead of the way the page last moved before behind it) */
  const sketchNext = (): Block | null => {
    const y = window.scrollY;
    let best: Block | null = null, bd = Infinity;
    for (const b of blocks) {
      if (b.done) continue;
      if (b.k0 < b.k1 && [...Array(b.k1 - b.k0).keys()].every((i) => exact.has(b.k0 + i))) { b.done = true; continue; }
      const top = b.k0 * SH, bot = b.k1 * SH;
      const d = bot < y ? (y - bot) * (sketchDir > 0 ? 2 : 1) : top > y + H ? (top - y - H) * (sketchDir < 0 ? 2 : 1) : 0;
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  };
  let sketchDir = 1, sketchY = 0;
  window.addEventListener('scroll', () => { const y = window.scrollY; if (y !== sketchY) sketchDir = y > sketchY ? 1 : -1; sketchY = y; }, { passive: true });
  /** every block left, while `go()`; the engine at the sketch's size meanwhile, and back to the pieces' after */
  const sketchAll = async (go: () => boolean): Promise<void> => {
    await quiet();
    if (!blocks.length || !sketchNext() || !go()) return;
    const a = performance.now();
    await setMode(false);
    sketchSize = true;
    asStrip(() => window.dispatchEvent(new Event('resize')));
    try {
      await drawOnce(); await gpuDone();
      for (let b = sketchNext(); b && go(); b = sketchNext()) await drawBlock(b, go);
    } finally {
      if (sketchSize) { sketchSize = false; asStrip(() => window.dispatchEvent(new Event('resize'))); await drawOnce(); await gpuDone(); }
    }
    note(`sketch: ${blocks.filter((b) => b.done).length}/${blocks.length} blocks, ${Math.round(performance.now() - a)} ms`);
  };
  let busy = false, stopped = true, idle = 0;
  /** a piece's steps under way (past its wait: busy is also set while a piece waits its turn) */
  let working = false;
  const IDLE = num('idle', 160); // ms since the page last moved
  const drawn: Record<string, number>[] = [];
  /** One strip, a step a frame, each timed to the GPU's end: the picture; the plantless picture; its depth; on the
   *  trail the picture with no shade either; the planted depth, the height and the bake. */
  const drawPiece = async (p: Piece): Promise<void> => {
    // (October 30) the strip is taken before the first await: two pumps in one frame (or one while this waited) took
    // the same strip and drew it twice at once, the two draws' cameras interleaved, and one band of the ground was
    // another place's (strip 7, under the caterpillar's twig, with the island's 3D stones on: its steps timed twice)
    busy = true;
    p.state = 'drawing';
    await quiet();
    working = true;
    const log: Record<string, number> = { k: p.k, at: performance.now() };
    const step = async (name: string, f: () => void | Promise<void>): Promise<void> => {
      // one step a frame; not on a frame that is already late; and not while the page is moving unless the strip is near the window
      // (r10-wyfast: while loading, the page held under the photograph, no frame of its own: a step's draw waits for
      // the engine's frame anyway, so the first screen's strips take half the frames)
      let last = performance.now();
      for (let i = 0; i < 90 && !(state === 'loading' && LOAD_FAST); i++) {
        await raf();
        const now = performance.now(), late = now - last > gov.period * 1.6 + 2; last = now;
        const near = p.k <= Math.floor((window.scrollY + H - 1) / SH) + ahead && p.k >= Math.floor(window.scrollY / SH) - 1;
        if (state === 'end' && i < 3 && late) { log.late = (log.late ?? 0) + 1; continue; }
        if (state === 'end' && !near && now - scrollAt < IDLE) { log.waited = (log.waited ?? 0) + 1; continue; }
        break;
      }
      const a = performance.now(); performance.mark(`strip ${p.k} ${name}`); await f(); log[name + 'Script'] = performance.now() - a; await gpuDone(); log[name] = performance.now() - a; log[name + 'At'] = a; };
    stripShift = WRAP_OLD ? 0 : shiftOf(p.k);
    placeRide(vcOf(p.k), SH / ppm / 2);
    await choose();
    const a0 = performance.now();
    log.big = bigSage(p.k);
    log.removed = offTrail(p.k);
    log.cleared = night.clear(p.k, sage, (xw, yw, zw) => [W / 2 + (xw - xc) * ppm, (zw * sinP - yw * cosP - v0) * ppm + stripShift]);
    log.bared = bareBand(p.k);
    const rows = trailRows(p.k);
    log.mapMs = performance.now() - a0;
    const wk = river ? wet(p.k) : 0, waterBack = wk ? hideWater() : null;
    await step('picture', async () => { await drawOnce(); wind.setColour(engineCanvas); if (wk && !rows) river?.setBed(p.k, null, engineCanvas); else if (!wk && !rows) o.onPicture?.(p.k, p.k * SH, SH, engineCanvas); });
    const back = hide(false);
    await step('bare', async () => { await drawOnce(); wind.setBare(engineCanvas); if (rows && !pale) measurePale(); });
    await step('bareDepth', () => wind.setBareDepth(drawDepth(), cam.near, cam.far, depthMode));
    back();
    // (r10-wypolish) over the sketch, near the window, with the page free: the strip comes in on a short fade. Its
    // canvas is first painted by the bake, so it is held at 0 from before the bake to the fade's start (one frame of
    // the whole strip showed, then the fade from 0); its copy into the sketch waits for the fade's end (copied at
    // once, the sketch under the fading strip was changed in one frame)
    const fading = POLISH && blocks.length > 0 && state === 'end' && FADE_MS > 0 && sketched(p.k) && !exact.has(p.k) && p.k * SH < window.scrollY + H + 120 && (p.k + 1) * SH > window.scrollY - 120;
    if (fading) p.el.style.opacity = '0';
    await step('height', () => { wind.setHeight(drawDepth(), cam.near, cam.far, depthMode); wind.bake(p.k, p.el, rows && pale ? { rows, pale, lumRef, sun: sunNE, prints: printsOn } : null); });
    waterBack?.();
    // a strip with water AND the track: the river's bed is the baked picture (the worn earth in it), from the strip's own canvas
    if (wk && rows) { const c = wind.stillNow(p.k); if (c) river?.setBed(p.k, null, c); }
    // a strip with water, or with the track: the painted strip itself is what a page reads (the water over the bed;
    // the worn earth), in the task it is painted in
    if (fading) { log.fade = 1; p.el.style.opacity = ''; p.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'linear' }); }
    let painted: HTMLCanvasElement | null = null;
    if ((wk || rows) && o.onPicture) { const c = painted = wind.paintNow(p.k); if (c) o.onPicture(p.k, p.k * SH, SH, c); }
    if (blocks.length && !fading) still(p.k, painted ?? wind.paintNow(p.k));
    else if (fading) window.setTimeout(() => { if (p.state === 'done' && !exact.has(p.k)) still(p.k, wind.paintNow(p.k)); }, FADE_MS + 30);
    p.ms = log.ms = performance.now() - log.at;
    p.state = 'done';
    if (POLISH && blocks.length) { edges(p.k); edges(p.k - 1); edges(p.k + 1); }
    drawn.push(log);
    working = false;
    busy = false;
  };
  const dropPiece = (p: Piece): void => { wind.drop(p.k); river?.drop(p.k); p.state = 'empty'; p.el.style.opacity = ''; if (POLISH && blocks.length) { edges(p.k); edges(p.k - 1); edges(p.k + 1); } };
  const want = (still = true): Piece | null => {
    const y = window.scrollY, c = (y + H / 2) / SH - 0.5;
    const foot = Math.floor((y + H - 1) / SH), lo = Math.floor(y / SH) - behind, hi = foot + (still ? FAR : ahead);
    let best: Piece | null = null, bd = 1e9;
    for (const p of pieces) {
      if (p.k < Math.floor(y / SH) - keepBehind - 1 || p.k > foot + FAR + 1) { if (p.state === 'done' && !KEEP) dropPiece(p); continue; }
      if (p.k < lo || p.k > hi || p.state !== 'empty') continue;
      const d = Math.abs(p.k - c) - (p.k > c ? 0.75 : 0);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  /** one pump at a time: a resume (toRide, the ending's) within the frame its stop came in started a second */
  let pumping = false;
  const startPump = (): void => { if (!pumping) { pumping = true; requestAnimationFrame(pump); } };
  const pump = (): void => {
    if (stopped) { pumping = false; return; }
    // (r10-wyfast) the sketch's blocks left (he scrolled at once: none was drawn under the photograph) before the
    // strips, except that a page at rest with a strip of the window, or of the `ahead` past its foot, unmade gets those
    // strips first (after the move, or a dash ended: the window sharp at once and the next strips made, the sketch after)
    const winNeeds = (): boolean => { const y = window.scrollY; for (let k = Math.max(0, Math.floor(y / SH)); k <= Math.min(N - 1, Math.floor((y + H - 1) / SH) + ahead); k++) if (pieces[k].state === 'empty') return true; return false; };
    const restNeeds = (): boolean => performance.now() - scrollAt >= IDLE && winNeeds();
    if (!busy && !inMove && blocks.length && !restNeeds() && sketchNext()) {
      busy = true;
      void sketchAll(() => !stopped && state === 'end' && !restNeeds()).finally(() => { busy = false; });
    } else if (!busy && !inMove) {
      const p = want(performance.now() - scrollAt >= IDLE);
      if (p) { idle = 0; void drawPiece(p); }
      // at rest the scratch layers and the depth target are let go
      else if (++idle === 90) { wind.freeScratch(); depthRT?.dispose(); depthRT = null; }
    }
    requestAnimationFrame(pump);
  };
  const settled = async (): Promise<boolean> => { for (let i = 0; i < 900; i++) { if (!busy && (stopped || !want())) return true; await new Promise((r) => setTimeout(r, 30)); } return false; };

  if (rc && river && device && TILT_FINE && q.get('tilt') !== 'fine' && !reduce.matches && !o.skipMove && manual === null && !film) {
    try { mv = mountMove({ device, river, rc, host, engineCanvas, camera: cam, trees, sage, gov, tier: MOVE_TIER, place: (v) => place(v), drawOnce, gpuDone, ease, secs: SECS, width: Math.round(W * dprE), height: Math.round(H * dprE), note }); }
    catch (e) { mv = null; console.error('the move is not recorded', e); }
  }

  // ---- the clock
  const show = (photo: number, live: number): void => {
    cover.style.opacity = photo >= 1 ? '' : String(photo);
    cover.style.visibility = photo <= 0 ? 'hidden' : '';
    host.style.opacity = live >= 1 ? '' : String(live);
    host.style.visibility = live <= 0 ? 'hidden' : '';
  };
  const moveDt: number[] = [];
  let lastRaf = 0;
  let lastMoveDraw = 0;
  const HALF_RATE = q.get('rate') !== '120';
  const toRide = async (): Promise<void> => {
    await setMode(false);
    if (state !== 'end') return;
    stopped = false;
    startPump();
  };
  const finish = (to: 'end' | 'cover'): void => {
    window.clearTimeout(watchdog);
    state = to;
    o.onState?.(state);
    s = to === 'end' ? 1 : 0;
    show(to === 'end' ? 0 : 1, to === 'end' ? 0 : 1);
    lastY = 0;
    note(to === 'end' ? 'down: done, the page free on the first piece' : 'up: done, the photograph back');
    if (to === 'end') { block(false); void toRide(); setCovers(); flowAt ??= performance.now(); if (CALM) slick(true, reduce.matches ? 0 : 900); if (!reduce.matches) ampTo(1, 1500, 250); }
    else { filmed = false; place(0); ctx.requestFrame(); host.style.visibility = 'hidden'; host.style.opacity = '0'; block(true); void o.grow?.(false); void mv?.record(); } // (the photograph covers the window: the engine's window goes before the photograph returns to its place)
    if (to === 'cover' && glideOn) begin(); // a chapter clicked on the way up: down again, then the glide
  };
  const loop = (now: number): void => {
    requestAnimationFrame(loop);
    const dt = lastRaf ? now - lastRaf : 0;
    lastRaf = now;
    if (manual !== null) return;
    if ((state !== 'down' && state !== 'up') || prepping || backing) return; // (the film's way up has no live clock)
    // a display faster than 90 Hz: the move is drawn on every second frame (a clean 60; it costs 7 to 12 ms a frame)
    if (HALF_RATE && gov.period < 11.8 && now - lastMoveDraw < gov.period * 1.5) return;
    moveDt.push(lastMoveDraw ? now - lastMoveDraw : dt);
    lastMoveDraw = now;
    const u = (performance.now() - t0) / 1000;
    if (u >= TOTAL) return finish(state === 'down' ? 'end' : 'cover');
    const v = state === 'down' ? u : TOTAL - u; // the way up is the way down run backwards on the same clock
    s = mv?.snap(v - LEAD) ?? ease(clamp01((v - LEAD) / SECS));
    place(s);
    show(1 - clamp01(v / DISSOLVE), 1 - smooth(clamp01((v - (TOTAL - XF)) / XF)));
    ctx.requestFrame();
  };
  const play = async (dir: 'down' | 'up'): Promise<void> => {
    if (reduce.matches) {
      note(`${dir}: reduced motion, a cut`);
      state = dir;
      if (dir === 'up') { stopped = true; await settled(); await setMode(true); await drawOnce(); }
      return finish(dir === 'down' ? 'end' : 'cover');
    }
    state = dir;
    o.onState?.(state);
    plays += 1;
    if (dir === 'down' && (o.grow || extra)) {
      // the photograph grows to the whole window (the page's, on the compositor) while a strip in the making is
      // finished and the engine is put back to the move's size; then the clock
      prepping = true;
      const g = growing ?? o.grow?.(true);
      growing = null;
      await extra; extra = null;
      await g;
      prepping = false;
    }
    if (dir === 'up') {
      // the engine back from the pieces to the move, unseen under the first piece; then the clock
      prepping = true;
      ampTo(0, 120);
      slick(false, 150);
      for (let i = 0; i < 200 && pieces.slice(0, Math.ceil(H / SH)).some((p) => p.state !== 'done'); i++) await new Promise((r) => setTimeout(r, 30));
      stopped = true;
      await settled();
      await setMode(true);
      place(1);
      await drawOnce();
      prepping = false;
    }
    if (mv?.busy) { prepping = true; await mv.stop(); prepping = false; }
    moveDt.push(-1);
    lastMoveDraw = 0;
    t0 = performance.now();
    note(`${dir}: begins`);
    window.clearTimeout(watchdog);
    watchdog = window.setTimeout(() => { if (state === dir) finish(dir === 'down' ? 'end' : 'cover'); }, TOTAL * 1000 + 600);
  };
  begin = () => {
    if (filmFirst()) return;
    if (state === 'cover') void play('down');
    else if (state === 'loading') { pending = true; if (nearly && !free && !growing && !reduce.matches) { note('scrolled when nearly ready: the photograph grows now'); growing = o.grow?.(true) ?? null; } }
  };
  // (wyfilm-max, October 29) THE WAY UP FROM THE FILM: its reversed file, once here (Film.back), in place of the live
  // move run backwards (Jack: scrolling up plainly ran live, slowing and stuttering): the page held at its top, the room's work waiting as on the way down, the film from the first piece
  // back to his pose with the photograph dissolving in over its last 0.4 s, then the photograph back in the column as
  // after the live way up (finish 'cover'). Not here yet, reduced motion, or ?wyfilm=0: the live way up as before.
  let backing = false;
  const filmBack = async (): Promise<void> => {
    if (!film) return;
    backing = true;
    state = 'up';
    o.onState?.(state);
    block(true);
    note('up: the film backwards');
    let end: () => void = () => undefined;
    if (HUSH) hush = new Promise<void>((r) => (end = r));
    // (October 30) the piece in hand finished before the film starts (at most 0.4 s; the window is the reversed film's
    // first frame meanwhile, so the wait is not seen): a strip's step (an engine frame of 50 to 60 ms) landing in its
    // first frames cost the film two frames in 3 of 5 visits
    if (HUSH) for (const t0 = performance.now(); working && performance.now() - t0 < 400; ) await raf();
    try { await film.back(cover); } finally { hush = null; end(); backing = false; }
    finish('cover');
    film.done(0);
  };
  back = () => {
    if (state !== 'end' || o.skipMove) return;
    if (free) return rearm();
    block(true);
    if (film?.canBack() && !reduce.matches && manual === null) void filmBack();
    else void play('up');
  };

  // ---- under the photograph: the first screen's pieces, then the move's resolution and its path once, unseen. Then
  // the scene is ready ('cover': the first scroll plays the move) and more pieces are made while he looks.
  let extra: Promise<void> | null = null;
  const more = async (): Promise<void> => {
    await quiet();
    await setMode(false);
    await sketchAll(() => state === 'cover'); // (r10-wyfast) the whole page's sketch first, then the strips
    for (let k = 0; k < Math.min(N, MORE) && state === 'cover'; k++) if (pieces[k].state === 'empty') await drawPiece(pieces[k]);
    if (state === 'end' || filmServes()) return;
    await setMode(true);
    place(0);
    await drawOnce();
  };
  /** the page was scrolled before the scene was ready: no move this time; the photograph stays on the page */
  const goFree = (): void => {
    free = true; state = 'end'; s = 1; lastY = window.scrollY; scrollAt = performance.now();
    block(false);
    host.style.visibility = 'hidden'; host.style.opacity = '0';
    note('free: scrolled before the scene was ready, no move this time');
    o.onState?.(state, true);
    riding = toRide(); setCovers(); flowAt ??= performance.now(); if (CALM) slick(true, 0); if (!reduce.matches) ampTo(1, 1500, 250);
    if (window.scrollY <= 0) rearm();
  };
  /** free, and the page is at its top again (the photograph in its place): the room is 'cover' again at once (the
   *  next scroll is the move's), and the engine is put back to the move under the photograph. A scroll that comes
   *  while that is being done grows the photograph and the move's clock waits for it (play: `await extra`). */
  let warmed = false;
  const startLoop = (): void => { if (!looping) { looping = true; requestAnimationFrame(loop); } };
  const rearm = (): void => {
    if (!free || state !== 'end' || o.skipMove || manual !== null || window.scrollY > 0 || (ending as any).phase !== 'off') return;
    free = false; state = 'cover'; s = 0; lastY = 0;
    block(true);
    note('re-armed: at the top with the scene ready, the next scroll plays the move');
    o.onState?.(state);
    startLoop();
    const was = riding; riding = null;
    extra = (async () => {
      await was;
      ampTo(0, 120); slick(false, 150);
      stopped = true;
      await settled();
      // the first window's strips, if the page left them unmade (they are what the move lands on)
      if (pieces.slice(0, Math.max(Math.ceil(H / SH), FIRST)).some((p) => p.state === 'empty')) {
        await setMode(false);
        for (let k = 0; k < Math.min(N, Math.max(Math.ceil(H / SH), FIRST)); k++) if (pieces[k].state === 'empty') await drawPiece(pieces[k]);
      }
      await setMode(true);
      if (!warmed && !reduce.matches) {
        warm2: for (const v of [1, 0.5, 0]) for (let i = 0; i < 4; i++) { if (state !== 'cover') break warm2; place(v); await drawOnce(); }
        await gpuDone(); warmed = true;
      }
      place(0);
      await drawOnce();
      note('re-armed: the move is ready');
    })();
    const mine = extra;
    void mine.then(() => { if (state === 'cover' && extra === mine) { extra = null; void mv?.record(); } });
  };
  const scrolled = (): boolean => free || (!nearly && window.scrollY > 0);
  /** (wyfilm) the down move is the film's: the live move need not be made ready (the way up makes it ready itself) */
  function filmServes(): boolean { return !!film && (filming || filmed || film.ready()); }
  // (the hand-over, November 6, 2026; the proxy's F1 of c7cc34d7) THE GROUND AS THE PAGE SHOWS IT, for the ending's
  // film to begin and end on: the rows y0..y1 (the ground's CSS px) at the strips' device px, each strip in them painted
  // now (the wind, the river, the evening: the same passes as every frame) and copied in this task, over its sketch
  // block where a strip is not drawn yet. The trail, the evening's light and its long shade are the strips' alone (the
  // recorder draws the foot's path, which has none of them), so only the page can give its own last window.
  // `into`: the canvas to draw into (sized here), else one of the room's own
  let picCv: HTMLCanvasElement | null = null;
  const picture = (y0: number, y1: number, into?: HTMLCanvasElement): HTMLCanvasElement | null => {
    const w = Math.round(W * dprE), h = Math.round((y1 - y0) * dprE);
    if (w <= 0 || h <= 0) return null;
    const cvs = into ?? (picCv ??= document.createElement('canvas'));
    if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; }
    const c = cvs.getContext('2d');
    if (!c) return null;
    c.clearRect(0, 0, w, h);
    const k0 = Math.max(0, Math.floor(y0 / SH)), k1 = Math.min(N - 1, Math.ceil(y1 / SH) - 1);
    let n = 0;
    for (let k = k0; k <= k1; k++) {
      const top = Math.round((k * SH - y0) * dprE), sh = Math.round(SH * dprE);
      const p = pieces[k];
      const cv = p?.state === 'done' ? wind.paintNow(k) : null;
      if (cv && cv.width) { c.drawImage(cv, 0, 0, cv.width, cv.height, 0, top, w, sh); n++; continue; }
      const b = blockOf(k);
      if (b?.done) { const sy = Math.round((k - b.k0) * SH * SKETCH); c.drawImage(b.el, 0, sy, b.el.width, Math.round(SH * SKETCH), 0, top, w, sh); }
    }
    return n ? cvs : null;
  };
  const ending = mountEnding({
    host, q, setPath, setMode, place, drawOnce, ready: () => state === 'end' && !prepping, foot: footOf, picture,
    // (endings) the ground's foot: the page goes on under it (the room's colophon), so the ending's window is the ground's
    end: () => total,
    pause: async () => { stopped = true; await settled(); },
    resume: async () => { await setMode(false); if (state === 'end') { stopped = false; startPump(); } },
  });
  stopped = false;
  await setMode(false);
  await findTrees();
  setCovers();
  if (NEARLY === 'mount' && mayHold() && !scrolled()) beNearly();
  for (let k = 0; k < Math.min(N, Math.max(Math.ceil(H / SH), FIRST)) && !(scrolled() && !o.skipMove); k++) await drawPiece(pieces[k]);
  stopped = true;
  note('first pieces drawn');
  // (r10-wyfast) the sketch now, under the photograph, unless a scroll is waiting (one comes during it: the block in
  // hand is finished and the rest is left for after the move), so a scroll begun the moment the move lands meets it
  if (!o.skipMove && !scrolled() && !(pending && nearly)) await sketchAll(() => !scrolled() && !(pending && nearly));
  if (!o.skipMove && !scrolled() && !filmServes()) await setMode(true);
  if (manual === null && !reduce.matches && !o.skipMove && !filmServes()) {
    // (a scroll is waiting, the photograph growing: each pose once and no rests, `hurried`)
    let hurried = false;
    warm: for (const v of [1, 0.75, 0.5, 0.25, 0]) for (let i = 0; i < (v === 0 ? 8 : 5); i++) { if (scrolled()) break warm; if (EARLY && pending && nearly && i > 0) { hurried = true; break; } if (v === 0.25 && i === 0) beNearly(); place(v); await drawOnce(); if (i === 0 && !(EARLY && pending && nearly)) await new Promise((r) => setTimeout(r, 200)); }
    if (hurried) note('warming hurried: a scroll is waiting');
    await gpuDone();
    warmed = !scrolled();
    note('warmed');
  }
  // (wyfilm) the film's end from here on: the room finishes under it (it has faded over the strips, or fades now)
  filmLanded = () => {
    if (state !== 'cover') { filmStand(); return; }
    finish('end');
    film?.done(XF * 1000);
  };
  if (o.skipMove) { state = 'cover'; finish('end'); }
  else if (filmed) { state = 'cover'; finish('end'); film?.done(250); note('ready under the film\'s last frame'); }
  else if (scrolled()) goFree();
  else {
    place(manual ?? 0);
    await drawOnce();
    if (manual !== null) show(0, 1);
    startLoop();
    if (scrolled()) goFree();
    else {
      state = 'cover';
      block(true);
      note('ready');
      if (!filming) o.onState?.(state); // (a film playing has said 'down'; its end finishes)
      if (pending && nearly) { pending = false; void play('down'); } // he scrolled in the last moments of the loading: the photograph is already growing
      else if (manual === null && !reduce.matches) { extra = more(); void Promise.resolve(extra).then(() => mv?.record()); } else void mv?.record();
    }
  }
  if (q.get('hud') === '1' && hud) { hud.style.display = 'block'; setInterval(() => { hud.textContent = `${state} s ${s.toFixed(3)} pieces ${pieces.map((p) => (p.state === 'done' ? '#' : p.state === 'drawing' ? '+' : '.')).join('')} y ${Math.round(scrollY)} ${ppm} px/m pitch ${PITCH} tier ${gov.tier}`; }, 250); }

  // ---- checks
  (window as any).__room = {
    get state() { return state; }, get s() { return s; }, get plays() { return plays; },
    get filming() { return filming; }, get filmed() { return filmed; }, filmInfo: () => film?.info() ?? null,
    log, pieces, drawn, radii, sketch: { blocks, exact, stat: sketchStat, scale: SKETCH }, bigStats, night, ending, edgeK, seamK, sageFrom, moveDt, poseAt, handle, settled, wind, river, get rc() { return rc; }, get mv() { return mv; }, wet, setCovers, trailAt, treesAt, profile, total,
    /** the page's y (CSS px) of a point dz metres east of his pose at height y (m) */
    pageY: (dz: number, y: number) => ((z0 + dz) * sinP - y * cosP - v0) * ppm,
    eastEdge, rail,
    info: () => ({ W, H, SH, N, ppm, PITCH, v0, barDz, yWater, z0, yRiver, yBluff, yTrail, yShore, pinned, pale, d0, m0, turn, A0, A1, tier: gov.tier, canvas: [engineCanvas.width, engineCanvas.height], states: pieces.map((p) => p.state[0] === 'd' ? (p.state === 'done' ? '#' : '+') : '.').join(''), world: !!world, skyOut, mem: wind.mem(), island: handle.info().memory, depthTarget: depthRT ? engineCanvas.width * engineCanvas.height * 8 : 0 }),
    at: async (v: number | null) => { manual = v === null ? null : clamp01(v); if (manual !== null) { place(manual); show(0, 1); } else show(state === 'end' ? 0 : 1, state === 'end' ? 0 : 1); await drawOnce(); await gpuDone(); },
    /** for the hand-over's check: the photograph off, and the live canvas (at the move's end) or the first strips under it */
    /** (wyfilm) for the recorder (tools/ship/wyfilm-capture.mjs): the path's constants, from which the film's player
     *  (_wyoming-room-film.ts, pathOf) works out any window's path, and the camera as it stands (world and projection) */
    film: {
      geo: () => {
        const edge: number[] = [];
        for (let n = -40; n <= 40; n += 0.25) edge.push(+eastEdge(n).toFixed(2));
        return { x0, z0, xc, eyeY: dsc.position[1], yBluff, yWater, barDz, ppm, pitch: PITCH, D, kpow: KPOW, turn, edge: { from: -40, step: 0.25, dz: edge },
          pose: { heading: BEND_POSE.heading, pitch: BEND_POSE.pitch, roll: BEND_POSE.roll, focalPx: BEND_POSE.focalPx, width: BEND_BAND.width, height: BEND_BAND.height },
          secs: SECS, lead: LEAD, dissolve: DISSOLVE, xf: XF, v0, W: FW, H: FH, A0, A1, d0, m0 };
      },
      cam: () => ({ world: Array.from(cam.matrixWorld.elements as ArrayLike<number>), proj: Array.from(cam.projectionMatrix.elements as ArrayLike<number>) }),
      /** (wyfilm2) the ending's path for this window (the foot's), and the room's path set to it (true) or back (false):
       *  for the ending's recorder (then __room.at(v) draws the tilt at v) and its player */
      foot: () => ({ ...footOf(), endD: POLISH ? num('endD', 100) : D, secs: num('endSecs', 2), fade: 0.35 }),
      setFoot: (on: boolean) => setPath(on),
    },
    peek: async (live: boolean | null) => { if (live === null) return show(state === 'end' ? 0 : 1, state === 'end' ? 0 : 1); if (live) { place(1); await drawOnce(); await gpuDone(); } show(0, live ? 1 : 0); },
  };
  console.log('room ready', JSON.stringify({ v0, barDz, d0, m0 }));
}
