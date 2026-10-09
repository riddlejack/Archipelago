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
// ?trail=0 (no track) ?trail0=5 (its start, metres east of his pose) ?trailPh=0.14 (where it leaves the column) ?trailPale=1.28 ?prints=0
import { DepthTexture, FloatType, PerspectiveCamera, RenderTarget } from 'three/webgpu';
import { createWind, type Wind } from './_wyoming-room-wind';
import { loadRiverField, mountRiver, RIVER_LOOK, type River, type RiverLook } from './_wyoming-room-river';
import { mountIsland } from '../../islands/index';
import makeDef, { setPoses, setSheetsBase } from '../../islands/wyoming/def';
import { BEND_POSE } from '../../islands/wyoming/bend';
import { axes } from '../../islands/wyoming/views';

/* eslint-disable @typescript-eslint/no-explicit-any */
const RAD = Math.PI / 180;
type V3 = [number, number, number];
type State = 'loading' | 'cover' | 'down' | 'end' | 'up';
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** What a page that is not the lab page may ask of the room (added October 9 for photography/wyoming/_page.ts; every
 *  default is the lab page's). */
export interface RoomOptions {
  /** the strips' element (default #ride; a page with a part of that name gives its own) */
  rideEl?: HTMLElement;
  /** the page's height, CSS px, the strips run under (default: ?screens= windows; #page is then left alone) */
  height?: number;
  /** false: no grey boxes */
  boxes?: boolean;
  /** the photographs' column, its centre and width in CSS px. NOT READ FOR NOW (October 9 merge): the track keeps the
   *  module's own line about the window's middle until the trail is moved */
  column?: { centre: number; width: number };
  /** start past the move: the photograph off, the page free on the ground, no way back up to the photograph */
  skipMove?: boolean;
  /** page rectangles (CSS px) that are opaque over the ground (photographs): the water is not painted under them.
   *  Asked when the first strips are made and again when the page is let go (default: the grey boxes) */
  covers?: () => { x: number; y: number; w: number; h: number }[];
  /** told at each change of state */
  onState?: (state: 'loading' | 'cover' | 'down' | 'end' | 'up') => void;
  /** a strip's picture, just drawn, still on the engine's canvas (strip k, its top and height on the page in CSS px) */
  onPicture?: (k: number, top: number, height: number, canvas: HTMLCanvasElement) => void;
}

export async function startRoom(o: RoomOptions = {}): Promise<void> {
  const q = new URLSearchParams(location.search);
  const num = (k: string, d: number): number => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const SECS = num('secs', 2), DISSOLVE = num('dissolve', 400) / 1000, LEAD = num('lead', 200) / 1000, XF = num('xf', 160) / 1000;
  const TOTAL = LEAD + SECS;
  const PITCH = num('pitch', 45), ppm = num('ppm', 100), D = num('D', 400), KPOW = num('kpow', 1);
  const P = PITCH * RAD, sinP = Math.sin(P), cosP = Math.cos(P);
  const screens = num('screens', 6), ahead = num('ahead', 2), behind = num('behind', 2);
  // strips held: `first` drawn under the photograph (five screens: a scroll begun at the release has that much made);
  // `ahead` past the window's foot are made whatever the page is doing; out to `far` only while the page is still
  const FIRST = num('first', 15), FAR = Math.max(ahead, num('far', 8)), KEEP = num('keep', 0) !== 0;
  const RIDE_TRIS = num('sageTris', 6_000_000), MOVE_TRIS = num('mtris', 1_150_000), MOVE_TIER = num('mtier', 2);
  const shed = num('shed', 1) !== 0;
  const W = window.innerWidth, H = window.innerHeight;

  const host = document.getElementById('island') as HTMLElement;
  const cover = document.getElementById('cover') as HTMLImageElement;
  const rideEl = o.rideEl ?? (document.getElementById('ride') as HTMLElement);
  const page = document.getElementById('page') as HTMLElement | null;
  const hud = document.getElementById('hud') as HTMLElement | null;
  history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  let state: State = 'loading';
  let pending = false, prepping = false;
  let t0 = 0, s = 0, plays = 0, watchdog = 0, lastY = 0;
  let manual: number | null = q.has('s') ? clamp01(num('s', 0)) : null;
  const log: { t: number; what: string }[] = [];
  const note = (what: string): void => void log.push({ t: Math.round(performance.now()), what });

  // ---- the hold (the tilt spike's, unchanged in what it does) -----------------------------------------------------
  const held = (): boolean => state !== 'end';
  let begin: () => void = () => void (pending = true);
  let back: () => void = () => {};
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
  const block = (on: boolean): void => {
    if (on === blocking) return;
    blocking = on;
    if (on) { window.addEventListener('wheel', wheelHeld, { passive: false }); window.addEventListener('touchmove', touchHeld, { passive: false }); }
    else { window.removeEventListener('wheel', wheelHeld); window.removeEventListener('touchmove', touchHeld); }
  };
  block(true);
  window.addEventListener('wheel', (e) => { if (!e.ctrlKey && state === 'end' && e.deltaY < 0 && window.scrollY <= 0) back(); }, { passive: true });
  let scrollAt = -1e9;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (!held() && y !== lastY) scrollAt = performance.now();
    if (held()) {
      if (y !== 0) { window.scrollTo(0, 0); if (state === 'cover' || state === 'loading') begin(); }
    } else if (y <= 0 && lastY > 0) back();
    lastY = held() ? 0 : y;
  }, { passive: true });
  const DOWN_KEYS = new Set(['ArrowDown', 'PageDown', 'End']), UP_KEYS = new Set(['ArrowUp', 'PageUp', 'Home']);
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const down = DOWN_KEYS.has(e.code) || (e.code === 'Space' && !e.shiftKey);
    const up = UP_KEYS.has(e.code) || (e.code === 'Space' && e.shiftKey);
    if (!down && !up) return;
    if (state === 'end') { if (up && window.scrollY <= 0) { e.preventDefault(); back(); } return; }
    e.preventDefault();
    if (down && (state === 'cover' || state === 'loading')) begin();
  });
  window.addEventListener('touchstart', (e) => void (touchY = e.touches[0]?.clientY ?? 0), { passive: true });
  window.addEventListener('touchmove', (e) => { if (state === 'end' && (e.touches[0]?.clientY ?? touchY) - touchY > 8 && window.scrollY <= 0) back(); }, { passive: true });

  // ---- the island, once ---------------------------------------------------------------------------------------------
  const poses = Object.values(import.meta.glob('../../islands/wyoming/data/poses.json', { eager: true, import: 'default' }))[0];
  if (poses) setPoses(poses as any);
  setSheetsBase(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/_islands/wyoming/`);
  const sp = new URLSearchParams(location.search);
  for (const k of ['pitch', 'ppm', 'top', 'te', 'tn', 'tilt', 's']) sp.delete(k);
  if (!sp.has('lip')) sp.set('lip', '0'); // the modelled lip is for his pose: from above its cutbank is a flat slab
  sp.set('view', 'bend'); sp.set('t', '0'); sp.set('tier', '0'); sp.set('sageTris', String(RIDE_TRIS));
  const search = `?${sp.toString()}`;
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
  const cam = ctx.camera as PerspectiveCamera;
  const wy = (window as any).__wyoming;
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
  Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => (faking ? SH : innerH?.get ? innerH.get.call(window) : H) });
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
  const v0 = q.has('top') ? (z0 + num('top', -62)) * sinP - yRiver * cosP : (z0 + barDz) * sinP - yWater * cosP - (num('bar', 0.1) * H) / ppm;
  const total = Math.round(o.height ?? screens * H), N = Math.ceil(total / SH);
  // (o.column is not read for now: the track's line is the module's own, about the window's middle; October 9 merge)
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
  const vcOf = (k: number): number => v0 + ((k + 0.5) * SH) / ppm;
  const vcWin = v0 + (0.5 * H) / ppm;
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
  const A1: V3 = [xc, yBluff, (vcWin + yBluff * cosP) / sinP];
  const f0 = fwd(BEND_POSE.heading, BEND_POSE.pitch);
  const d0 = Math.min(300, Math.max(30, (A1[0] - eye0[0]) * f0[0] + (A1[1] - eye0[1]) * f0[1] + (A1[2] - eye0[2]) * f0[2]));
  const A0: V3 = [eye0[0] + f0[0] * d0, eye0[1] + f0[1] * d0, eye0[2] + f0[2] * d0];
  const focal0 = BEND_POSE.focalPx * Math.max(W / BEND_POSE.width, H / BEND_POSE.height);
  const m0 = focal0 / d0;
  const turn = ((270 - BEND_POSE.heading + 540) % 360) - 180;
  let world: any = null;
  (ctx.world.parent ?? ctx.world).traverse((o: any) => { if (o.name === 'wyoming world') world = o; });
  let skyOut = false;
  const poseAt = (v: number): { position: V3; target: V3; fov: number; roll: number; hh: number; k: number; c: number; pitch: number; eyeDist: number } => {
    const k = Math.pow(1 - v, KPOW) / d0;
    const c = Math.min(k > 0 ? 1 / k : Infinity, D);
    const hh = H / 2 / (m0 * Math.pow(ppm / m0, v));
    const pitch = BEND_POSE.pitch + (-PITCH - BEND_POSE.pitch) * v;
    const f = fwd(BEND_POSE.heading + turn * v, pitch);
    const A: V3 = [A0[0] + (A1[0] - A0[0]) * v, A0[1] + (A1[1] - A0[1]) * v, A0[2] + (A1[2] - A0[2]) * v];
    const position: V3 = [A[0] - f[0] * c, A[1] - f[1] * c, A[2] - f[2] * c];
    return { position, target: [A[0] + f[0] * 600, A[1] + f[1] * 600, A[2] + f[2] * 600], fov: (2 * Math.atan(hh / c)) / RAD, roll: BEND_POSE.roll * (1 - v), hh, k, c, pitch, eyeDist: k > 0 ? 1 / k : Infinity };
  };
  const place = (v: number): void => {
    if (v >= 1) placeRide(vcWin);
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
  ctx.onFrame(() => { if (onDrawn) { const f = onDrawn; onDrawn = null; queueMicrotask(f); } });
  const drawOnce = (): Promise<void> => new Promise((res) => { onDrawn = res; ctx.requestFrame(); window.setTimeout(res, 500); });
  const device = (ctx.renderer as any).backend?.device as { queue: { onSubmittedWorkDone: () => Promise<void> } } | undefined;
  const gpuDone = (): Promise<void> => (device ? device.queue.onSubmittedWorkDone() : new Promise((r) => requestAnimationFrame(() => r())));
  let inMove = false;
  /** The engine's resolution and the sage's budget: the move's, or the pieces' (full). One unseen frame makes it so. */
  const setMode = async (move: boolean): Promise<void> => {
    inMove = move;
    if (sage) sage.budget.triangles = move ? MOVE_TRIS : RIDE_TRIS;
    const tier = move ? MOVE_TIER : 0;
    let changed = false;
    if (gov.tier !== tier) { gov.set(tier, gov.lock, 'the room'); changed = true; }
    if (stripSize === move) { stripSize = !move; asStrip(() => window.dispatchEvent(new Event('resize'))); changed = true; }
    if (changed) { await drawOnce(); await gpuDone(); }
    if (!move) { skyOut = false; if (world) world.visible = true; }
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
  const choose = async (): Promise<void> => {
    let t = performance.now();
    if (sage) {
      ownSage = true;
      // the selection's lens: a quarter wider, and 3 m taller each way than the strip (a crown that reaches in from
      // outside is drawn; its plant is read for the trail)
      lens.projectionMatrix.copy(cam.projectionMatrix);
      lens.projectionMatrix.elements[0] /= WIDE;
      lens.projectionMatrix.elements[5] /= 1 + (6 * ppm) / SH;
      lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
      lens.matrix.copy(cam.matrixWorld);
      lens.matrixWorld.copy(cam.matrixWorld);
      lens.matrixWorldInverse.copy(cam.matrixWorldInverse);
      sage.debug.detail = 1 + (6 * ppm) / SH;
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
  if (q.has('windT')) wind.freeze(num('windT', 0));
  if (q.has('windShow')) wind.show(num('windShow', 0));
  // ---- the river (_wyoming-room-river.ts, hosted on the wind's canvases): a strip whose ground holds water is drawn
  // with the island's water surface hidden (one picture is the wind's and the river's bed), and each frame the water
  // is painted over the wind's pass on the same canvas texture; a strip that is all water has the water's pass alone.
  // Its time stands at 0 under the photograph and through the move (the island's water there is a still), and runs
  // from the release, eased in over a second.
  let river: River | null = null;
  let flowAt: number | null = null;
  const FLOW_IN = 1;
  const riverClock = (): number => { if (flowAt === null) return 0; const u = (performance.now() - flowAt) / 1000; return u < FLOW_IN ? (u * u) / (2 * FLOW_IN) : u - FLOW_IN / 2; };
  const wetOf = new Map<number, 0 | 1 | 2>();
  /** 0: no water in strip k; 1: water and ground; 2: all water */
  let wet = (_k: number): 0 | 1 | 2 => 0;
  const waterMeshes: any[] = [];
  if (num('river', 1) !== 0 && device) {
    try {
      const bend = Object.values(import.meta.glob('../../islands/wyoming/data/bend.json', { eager: true, import: 'default' }))[0] as any;
      const field = await loadRiverField(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/_islands/wyoming/bend/`, bend.water, wy.info().cut);
      const sdir = ctx.sunDirection as { x: number; y: number; z: number };
      const lookArg: Partial<RiverLook> = {};
      for (const k of Object.keys(RIVER_LOOK) as (keyof RiverLook)[]) {
        const name = k === 'sky' ? 'skyc' : k;
        if (!q.has(name)) continue;
        const v = (q.get(name) as string).split(',').map(Number);
        if (v.every(Number.isFinite)) (lookArg as any)[k] = v.length === 1 ? v[0] : v;
      }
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
      note(`river: field ${Math.round(field.ms)} ms, ${waterMeshes.length} water meshes`);
    } catch (e) { river = null; console.error('the river is left out', e); }
  }
  /** the island's own water surface out of the engine's picture (a strip that holds water); the call that puts it back */
  const hideWater = (): (() => void) => { const was = waterMeshes.map((m) => m.visible); for (const m of waterMeshes) m.visible = false; return () => waterMeshes.forEach((m, i) => { m.visible = was[i]; }); };
  const setCovers = (): void => {
    if (!river) return;
    river.setCovers(o.covers ? o.covers() : [...document.querySelectorAll<HTMLElement>('#page .ph')].map((b) => ({ x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight })));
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

  // ---- the trail (redone: _wyoming-room-wind.ts BAKE_FRAG's head). ONE horse track 0.8 to 1.3 m wide from the
  // bluff's top down the sage: it wanders (sines of unlike lengths, so no stretch repeats), mostly inside the
  // photographs' column where it shows in the gaps between rows, out to one side of the column now and then, and
  // round every tree. Only a plant whose FOOT stands on it goes, and it goes from the sage's own instances before the
  // strip is drawn: its leaves, wood and shade are simply not in the picture, the height or the bare ground, and every
  // other plant is whole (a neighbour's crown overhangs the track's edge).
  const trailOn = num('trail', 1) !== 0;
  const yTrail = ((z0 + num('trail0', 5)) * sinP - yBluff * cosP - v0) * ppm;
  const cs = column / 1320;
  /** push: the signed clear width the track keeps from the tree's foot line (0: the track does not come near) */
  const treesAt: { x: number; y0: number; y1: number; r: number; push: number }[] = [];
  const trailLine = (y: number): number => {
    const t = y - yTrail;
    // inside the column: up to 0.42 of its width from the middle; the slow last term carries it out past the column's
    // edge for a stretch about once in two screens, to one side and then the other
    const inn = 0.25 * Math.sin(t / 905 + 2.2) + 0.11 * Math.sin(t / 377 + 0.6);
    const so = Math.sin(t / 700 + num('trailPh', 0.14));
    const out = smooth(clamp01((Math.abs(so) - 0.75) / 0.22));
    return W / 2 + column * inn * (1 - out) + Math.sign(so) * out * Math.min(W / 2 - 100, column / 2 + 150 * cs);
  };
  const trailAt = (y: number): { xc: number; hw: number } => {
    let x = trailLine(y);
    // round a tree: kept its clear width to one side of it (a soft limit, so the line bends rather than kinks),
    // eased in over seven metres of page before the tree's top and out over five after its foot
    for (const T of treesAt) {
      if (!T.push) continue;
      const w = smooth(clamp01((y - (T.y0 - 700)) / 700)) * smooth(clamp01((T.y1 + 500 - y) / 500));
      if (w <= 0) continue;
      const d = Math.sign(T.push) * (x - (T.x + T.push)), soft = d > 300 ? d : 50 * Math.log(1 + Math.exp(d / 50));
      x += w * (T.x + T.push + Math.sign(T.push) * soft - x);
    }
    // the small wander last, so no stretch is a ruler line (not beside a tree, not at the window's edge)
    const t = y - yTrail;
    x = Math.max(110, Math.min(W - 110, x)) + cs * (50 * Math.sin(t / 149 + 4.1) + 24 * Math.sin(t / 263 + 1.0) + 15 * Math.sin(t / 61 + 0.4));
    return { xc: x, hw: trailOn ? (58 + 9 * Math.sin(t / 233 + 1.3) + 4.5 * Math.sin(t / 89 + 2.9)) * smooth(clamp01(t / 260)) : 0 };
  };
  /** the trees along the sage (one look with a lens over the whole stretch), and the track pushed clear of each */
  const findTrees = async (): Promise<void> => {
    if (!trailOn || !trees || total < yTrail) return;
    const mid = (yTrail + total) / 2, span = total - yTrail + 1600;
    placeRide(v0 + mid / ppm, span / ppm / 2);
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
        if (x < -400 || x > W + 400 || y < yTrail - 300 || y > total + 1500) continue;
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
      // how far the line (with the trees before this one stepped round) comes inside the tree's clear width anywhere
      // along its height on the page; it steps to the side it comes in on, or the other if that would leave the window
      const clear = r + 90;
      let sign = trailAt(y0).xc >= T.x ? 1 : -1;
      const hits = (): boolean => { for (let y = y0; y <= y1; y += 20) if (Math.abs(trailAt(y).xc - T.x) < clear) return true; return false; };
      let push = 0;
      if (hits()) {
        if (T.x + sign * clear < 100 || T.x + sign * clear > W - 100) sign = -sign;
        push = sign * clear;
      }
      treesAt.push({ x: T.x, y0, y1, r, push });
    }
    note(`trail: ${treesAt.length} trees along it, ${treesAt.filter((t) => t.push !== 0).length} stepped round`);
  };
  const h2 = (a: number, b: number): number => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
  /** After the sage is chosen for a strip: every plant whose foot stands on the track is put out of the picture (its
   *  records in the sage's instance buffers sunk far under the ground; the next choosing writes them afresh). */
  const offTrail = (k: number): number => {
    if (!trailOn || !sage || (k + 1) * SH + 600 < yTrail) return 0;
    let removed = 0;
    sage.object.updateWorldMatrix(true, false);
    const e = sage.object.matrixWorld.elements;
    sage.object.traverse((m: any) => {
      if (typeof m.name !== 'string' || !/^sage (leaves \d+|wood \d+|shade)$/.test(m.name)) return;
      const at = m.geometry?.getAttribute?.('iPos'), n = m.geometry?.instanceCount ?? 0;
      if (!at || !n) return;
      const a = at.data.array as Float32Array, st = at.data.stride as number;
      let hit = false;
      for (let p = 0; p < n; p++) {
        const o = p * st, lx = a[o], ly = a[o + 1], lz = a[o + 2];
        if (ly < -1e4) continue;
        const xw = e[0] * lx + e[4] * ly + e[8] * lz + e[12], yw = e[1] * lx + e[5] * ly + e[9] * lz + e[13], zw = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
        const fy = (zw * sinP - yw * cosP - v0) * ppm, T = trailAt(fy);
        if (T.hw < 2) continue;
        // the tread's middle three quarters always; out to its edge by the plant's own draw (a ragged verge)
        if (Math.abs(W / 2 + (xw - xc) * ppm - T.xc) > T.hw * (0.7 + 0.32 * h2(lx, lz))) continue;
        a[o + 1] = ly - 1e5;
        hit = true;
        if (m.name === 'sage shade') removed++;
      }
      if (hit) at.data.needsUpdate = true;
    });
    return removed;
  };
  const trailRows = (k: number): Float32Array | null => {
    if (!trailOn || (k + 1) * SH < yTrail) return null;
    const rows = new Float32Array(SHd * 4);
    for (let j = 0; j < SHd; j++) { const T = trailAt(k * SH + (j + 0.5) / dprE); rows[j * 4] = T.xc * dprE; rows[j * 4 + 1] = T.hw * dprE; }
    return rows;
  };
  /** From the plantless picture: the bench's own bare ground in the sun (the brighter half), and the trail's dust
   *  from it: paler, and turned a third of the way to the grey of his photographs' trail (sage/palette.ts earth:
   *  wyoming-20250811-023's trail dust, mean (147, 136, 129)) at the same lightness. */
  let pale: [number, number, number] | null = null, lumRef = 1;
  const measurePale = (): void => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 16;
    const x = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    x.drawImage(engineCanvas, 0, 0, 64, 16);
    const d = x.getImageData(0, 0, 64, 16).data, px: number[][] = [];
    for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
    px.sort((a, b) => b[0] + b[1] + b[2] - (a[0] + a[1] + a[2]));
    const top = px.slice(0, px.length / 2), m = [0, 1, 2].map((i) => top.reduce((s, p) => s + p[i], 0) / top.length / 255);
    const L = (c3: number[]): number => 0.3 * c3[0] + 0.59 * c3[1] + 0.11 * c3[2];
    const his = [147 / 255, 136 / 255, 129 / 255], f = L(m) / L(his), lift = num('trailPale', 1.28);
    lumRef = L(m);
    pale = [0, 1, 2].map((i) => Math.min(1, (m[i] * 0.62 + his[i] * f * 0.38) * lift)) as [number, number, number];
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
  let busy = false, stopped = true, idle = 0;
  const IDLE = num('idle', 160); // ms since the page last moved
  const drawn: Record<string, number>[] = [];
  /** One strip, a step a frame, each timed to the GPU's end: the picture; the plantless picture; its depth; on the
   *  trail the picture with no shade either; the planted depth, the height and the bake. */
  const drawPiece = async (p: Piece): Promise<void> => {
    busy = true;
    p.state = 'drawing';
    const log: Record<string, number> = { k: p.k, at: performance.now() };
    const step = async (name: string, f: () => void | Promise<void>): Promise<void> => {
      // one step a frame; not on a frame that is already late; and not while the page is moving unless the strip is near the window
      let last = performance.now();
      for (let i = 0; i < 90; i++) {
        await raf();
        const now = performance.now(), late = now - last > gov.period * 1.6 + 2; last = now;
        const near = p.k <= Math.floor((window.scrollY + H - 1) / SH) + ahead && p.k >= Math.floor(window.scrollY / SH) - 1;
        if (state === 'end' && i < 3 && late) { log.late = (log.late ?? 0) + 1; continue; }
        if (state === 'end' && !near && now - scrollAt < IDLE) { log.waited = (log.waited ?? 0) + 1; continue; }
        break;
      }
      const a = performance.now(); performance.mark(`strip ${p.k} ${name}`); await f(); log[name + 'Script'] = performance.now() - a; await gpuDone(); log[name] = performance.now() - a; log[name + 'At'] = a; };
    placeRide(vcOf(p.k), SH / ppm / 2);
    await choose();
    const a0 = performance.now();
    log.removed = offTrail(p.k);
    const rows = trailRows(p.k);
    log.mapMs = performance.now() - a0;
    const wk = river ? wet(p.k) : 0, waterBack = wk ? hideWater() : null;
    await step('picture', async () => { await drawOnce(); wind.setColour(engineCanvas); if (wk) river?.setBed(p.k, null, engineCanvas); else o.onPicture?.(p.k, p.k * SH, SH, engineCanvas); });
    const back = hide(false);
    await step('bare', async () => { await drawOnce(); wind.setBare(engineCanvas); if (rows && !pale) measurePale(); });
    await step('bareDepth', () => wind.setBareDepth(drawDepth(), cam.near, cam.far, depthMode));
    back();
    await step('height', () => { wind.setHeight(drawDepth(), cam.near, cam.far, depthMode); wind.bake(p.k, p.el, rows && pale ? { rows, pale, lumRef, sun: sunNE, prints: printsOn } : null); });
    waterBack?.();
    // a strip with water: the painted strip itself is what a page reads (the water over the bed), in the task it is painted in
    if (wk && o.onPicture) { const c = wind.paintNow(p.k); if (c) o.onPicture(p.k, p.k * SH, SH, c); }
    p.ms = log.ms = performance.now() - log.at;
    p.state = 'done';
    drawn.push(log);
    busy = false;
  };
  const dropPiece = (p: Piece): void => { wind.drop(p.k); river?.drop(p.k); p.state = 'empty'; };
  const want = (still = true): Piece | null => {
    const y = window.scrollY, c = (y + H / 2) / SH - 0.5;
    const foot = Math.floor((y + H - 1) / SH), lo = Math.floor(y / SH) - behind, hi = foot + (still ? FAR : ahead);
    let best: Piece | null = null, bd = 1e9;
    for (const p of pieces) {
      if (p.k < lo - 1 || p.k > foot + FAR + 1) { if (p.state === 'done' && !KEEP) dropPiece(p); continue; }
      if (p.k < lo || p.k > hi || p.state !== 'empty') continue;
      const d = Math.abs(p.k - c) - (p.k > c ? 0.75 : 0);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  const pump = (): void => {
    if (stopped) return;
    if (!busy && !inMove) {
      const p = want(performance.now() - scrollAt >= IDLE);
      if (p) { idle = 0; void drawPiece(p); }
      // at rest the scratch layers and the depth target are let go
      else if (++idle === 90) { wind.freeScratch(); depthRT?.dispose(); depthRT = null; }
    }
    requestAnimationFrame(pump);
  };
  const settled = async (): Promise<boolean> => { for (let i = 0; i < 900; i++) { if (!busy && (stopped || !want())) return true; await new Promise((r) => setTimeout(r, 30)); } return false; };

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
    pump();
  };
  const finish = (to: 'end' | 'cover'): void => {
    window.clearTimeout(watchdog);
    state = to;
    o.onState?.(state);
    s = to === 'end' ? 1 : 0;
    show(to === 'end' ? 0 : 1, to === 'end' ? 0 : 1);
    lastY = 0;
    note(to === 'end' ? 'down: done, the page free on the first piece' : 'up: done, the photograph back');
    if (to === 'end') { block(false); void toRide(); setCovers(); flowAt ??= performance.now(); if (!reduce.matches) ampTo(1, 1500, 250); }
    else { place(0); ctx.requestFrame(); }
  };
  const loop = (now: number): void => {
    requestAnimationFrame(loop);
    const dt = lastRaf ? now - lastRaf : 0;
    lastRaf = now;
    if (manual !== null) return;
    if ((state !== 'down' && state !== 'up') || prepping) return;
    // a display faster than 90 Hz: the move is drawn on every second frame (a clean 60; it costs 7 to 12 ms a frame)
    if (HALF_RATE && gov.period < 11.8 && now - lastMoveDraw < gov.period * 1.5) return;
    moveDt.push(lastMoveDraw ? now - lastMoveDraw : dt);
    lastMoveDraw = now;
    const u = (performance.now() - t0) / 1000;
    if (u >= TOTAL) return finish(state === 'down' ? 'end' : 'cover');
    const v = state === 'down' ? u : TOTAL - u; // the way up is the way down run backwards on the same clock
    s = ease(clamp01((v - LEAD) / SECS));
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
    if (dir === 'up') {
      // the engine back from the pieces to the move, unseen under the first piece; then the clock
      prepping = true;
      ampTo(0, 120);
      for (let i = 0; i < 200 && pieces.slice(0, Math.ceil(H / SH)).some((p) => p.state !== 'done'); i++) await new Promise((r) => setTimeout(r, 30));
      stopped = true;
      await settled();
      await setMode(true);
      place(1);
      await drawOnce();
      prepping = false;
    }
    moveDt.push(-1);
    lastMoveDraw = 0;
    t0 = performance.now();
    note(`${dir}: begins`);
    window.clearTimeout(watchdog);
    watchdog = window.setTimeout(() => { if (state === dir) finish(dir === 'down' ? 'end' : 'cover'); }, TOTAL * 1000 + 600);
  };
  begin = () => { if (state === 'cover') void play('down'); else if (state === 'loading') pending = true; };
  back = () => { if (state === 'end' && !o.skipMove) { block(true); void play('up'); } };

  // ---- under the photograph: the first pieces, then the move's resolution and its path once, unseen
  stopped = false;
  await setMode(false);
  await findTrees();
  setCovers();
  for (let k = 0; k < Math.min(N, Math.max(Math.ceil(H / SH), FIRST)); k++) await drawPiece(pieces[k]);
  stopped = true;
  note('first pieces drawn');
  if (!o.skipMove) await setMode(true);
  if (manual === null && !reduce.matches && !o.skipMove) {
    for (const v of [1, 0.75, 0.5, 0.25, 0]) for (let i = 0; i < (v === 0 ? 8 : 5); i++) { place(v); await drawOnce(); if (i === 0) await new Promise((r) => setTimeout(r, 200)); }
    await gpuDone();
    note('warmed');
  }
  if (o.skipMove) { state = 'cover'; finish('end'); }
  else {
    place(manual ?? 0);
    await drawOnce();
    if (manual !== null) show(0, 1);
    requestAnimationFrame(loop);
    state = 'cover';
    o.onState?.(state);
    if (pending) void play('down');
  }
  if (q.get('hud') === '1' && hud) { hud.style.display = 'block'; setInterval(() => { hud.textContent = `${state} s ${s.toFixed(3)} pieces ${pieces.map((p) => (p.state === 'done' ? '#' : p.state === 'drawing' ? '+' : '.')).join('')} y ${Math.round(scrollY)} ${ppm} px/m pitch ${PITCH} tier ${gov.tier}`; }, 250); }

  // ---- checks
  (window as any).__room = {
    get state() { return state; }, get s() { return s; }, get plays() { return plays; },
    log, pieces, drawn, moveDt, poseAt, handle, settled, wind, river, wet, setCovers, trailAt, treesAt, profile, total,
    /** the page's y (CSS px) of a point dz metres east of his pose at height y (m) */
    pageY: (dz: number, y: number) => ((z0 + dz) * sinP - y * cosP - v0) * ppm,
    info: () => ({ W, H, SH, N, ppm, PITCH, v0, barDz, yWater, z0, yRiver, yBluff, yTrail, pale, d0, m0, turn, A0, A1, tier: gov.tier, canvas: [engineCanvas.width, engineCanvas.height], states: pieces.map((p) => p.state[0] === 'd' ? (p.state === 'done' ? '#' : '+') : '.').join(''), world: !!world, skyOut, mem: wind.mem(), island: handle.info().memory, depthTarget: depthRT ? engineCanvas.width * engineCanvas.height * 8 : 0 }),
    at: async (v: number | null) => { manual = v === null ? null : clamp01(v); if (manual !== null) { place(manual); show(0, 1); } else show(state === 'end' ? 0 : 1, state === 'end' ? 0 : 1); await drawOnce(); await gpuDone(); },
    /** for the hand-over's check: the photograph off, and the live canvas (at the move's end) or the first strips under it */
    peek: async (live: boolean | null) => { if (live === null) return show(state === 'end' ? 0 : 1, state === 'end' ? 0 : 1); if (live) { place(1); await drawOnce(); await gpuDone(); } show(0, live ? 1 : 0); },
  };
  console.log('room ready', JSON.stringify({ v0, barDz, d0, m0 }));
}
