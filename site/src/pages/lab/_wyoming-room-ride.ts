// SPIKE: the Wyoming room's ride, drawn once. The island's engine (site/src/islands, not edited) draws each screen of
// the bend's ground ONE time, a little ahead of the scroll, and the frame is copied into a page-laid canvas. The
// compositor carries the pieces with the page; no script places anything while the page scrolls.
//
// The ride's picture: a PARALLEL projection looking along his heading (west), pitched `pitch` degrees below the
// horizon. World (the bend): x = north - 1430, y up, z = east + 1780. A point's place on the page:
//   pageX = W/2 + (x - xc) * ppm          pageY = (z sinP - y cosP - v0) * ppm
// so every point moves at the page's rate whatever its height, and adjacent pieces are tiles of one picture.
//
// Switches: ?ppm=80 ?pitch=60 ?proj=ortho|persp ?D=400 (camera's distance, m) ?dn=0 (line shifted north, m)
// ?top=-62 (page top: metres east of his pose, at the river's level) ?screens=6 ?route=draw|bitmap ?ahead=2 ?behind=1
// ?wind=0 (the pieces a still picture, as the first spike) ?gain=2 ?shimmer=0.06 ?hover=0.035 (m of lean at 1 m)
// ?windT= (the wind held at a time, s) ?windShow=1|2|3 (the height layer, the bare ground, the gust field)
// ?marks=1 (registration marks stamped into the pieces beside page-laid ones) ?sageTris= ?frames=1 ?show=1 (engine
// canvas shown, for looking at what it draws)
import { DepthTexture, FloatType, Matrix4, PerspectiveCamera, RenderTarget } from 'three/webgpu';
import { createWind, type Wind } from './_wyoming-room-wind';
import { mountIsland } from '../../islands/index';
import makeDef, { setPoses, setSheetsBase } from '../../islands/wyoming/def';
import { BEND_POSE } from '../../islands/wyoming/bend';

/* eslint-disable @typescript-eslint/no-explicit-any */
const RAD = Math.PI / 180;

export async function startRide(): Promise<void> {
  const q = new URLSearchParams(location.search);
  const num = (k: string, d: number): number => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
  const ppm = num('ppm', 80);
  const P = num('pitch', 60) * RAD;
  const ortho = (q.get('proj') ?? 'ortho') === 'ortho';
  const D = num('D', ortho ? 400 : 4000);
  const route = q.get('route') ?? 'draw';
  const screens = num('screens', 6);
  const ahead = num('ahead', 2);
  const behind = num('behind', 1);
  const marks = q.get('marks') === '1';
  const framesPer = num('frames', 1);
  const W = window.innerWidth;
  const H = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const sinP = Math.sin(P), cosP = Math.cos(P);

  const poses = Object.values(import.meta.glob('../../islands/wyoming/data/poses.json', { eager: true, import: 'default' }))[0];
  if (poses) setPoses(poses as any);
  setSheetsBase(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/_islands/wyoming/`);
  const host = document.getElementById('island') as HTMLElement;
  if (q.get('show') === '1') { host.style.visibility = 'visible'; host.style.zIndex = '4'; }
  const search = `?view=down&e=${BEND_POSE.east}&n=${BEND_POSE.north}&ppm=${ppm}&t=0&tier=0&sageTris=${num('sageTris', 6_000_000)}${q.has('treeTris') ? `&treeTris=${num('treeTris', 600000)}` : ''}`;
  const tMount = performance.now();
  const handle = await mountIsland(host, makeDef(search), { search });
  const mountMs = performance.now() - tMount;
  const ctx = handle.ctx;
  ctx.rig.locked = true;
  handle.pause();
  const cam = ctx.camera as PerspectiveCamera;
  const wy = (window as any).__wyoming;
  const sage = wy.sage, trees = wy.trees;
  const engineCanvas = ctx.renderer.domElement as HTMLCanvasElement;

  // ---- the parallel lens: three's PerspectiveCamera, its projection written as an orthographic one (the engine's rig
  // calls updateProjectionMatrix when the lens changes; the instance's method is replaced here, the engine untouched)
  const hh = H / ppm / 2;
  const persp = cam.updateProjectionMatrix.bind(cam);
  cam.updateProjectionMatrix = (): void => {
    if (!ortho) return persp();
    const hw = hh * cam.aspect;
    cam.projectionMatrix.makeOrthographic(-hw, hw, hh, -hh, cam.near, cam.far, cam.coordinateSystem, (cam as any).reversedDepth);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  };
  const fov = (2 * Math.atan(hh / D)) / RAD;

  // ---- the line: his pose in world, the river's level, the page's top
  const x0 = BEND_POSE.north - 1430, z0 = BEND_POSE.east + 1780;
  const xc = x0 + num('dn', 0);
  const profile: [number, number][] = [];
  for (let dz = -90; dz <= 200; dz += 2) profile.push([dz, Math.round(ctx.heightAt(xc, z0 + dz) * 100) / 100]);
  const yRiver = Math.min(...profile.filter((p) => p[0] < 0).map((p) => p[1]));
  const yBluff = ctx.heightAt(x0, z0);
  const v0 = (z0 + num('top', -62)) * sinP - yRiver * cosP;
  const total = screens * H;
  const N = Math.ceil(total / H);

  const rideEl = document.getElementById('ride') as HTMLElement;
  rideEl.style.height = `${total}px`;
  const page = document.getElementById('page') as HTMLElement;
  page.style.height = `${total}px`;
  for (let y = 700; y + 600 < total; y += 1500) {
    const b = document.createElement('div');
    b.className = 'ph';
    b.style.top = `${y}px`;
    page.appendChild(b);
  }
  if (marks) for (let y = 100; y < total; y += 200) { const m = document.createElement('div'); m.className = 'mk'; m.style.top = `${y}px`; page.appendChild(m); }

  const place = (vc: number): void => {
    // a point on the centre line of the piece (any height on it serves), and the camera D back along the line of sight
    const ty = yBluff, tz = (vc + ty * cosP) / sinP;
    handle.setCamera({ position: [xc, ty + D * sinP, tz + D * cosP], target: [xc, ty, tz], fov });
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  };

  // ---- the plants chosen for this camera now (the island's own driver waits for the camera to rest 160 ms and then
  // works over several drawn frames): the same wide lens, called until nothing is pending, in slots of a few ms
  const lens = new PerspectiveCamera();
  lens.matrixAutoUpdate = false;
  const WIDE = 1.25;
  const slot = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  const choose = async (log: Record<string, number>): Promise<void> => {
    const px = engineCanvas.height;
    let calls = 0, ms = 0, t0 = performance.now();
    if (sage) {
      lens.projectionMatrix.copy(cam.projectionMatrix);
      lens.projectionMatrix.elements[0] /= WIDE;
      lens.projectionMatrix.elements[5] /= WIDE;
      lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
      lens.matrix.copy(cam.matrixWorld);
      lens.matrixWorld.copy(cam.matrixWorld);
      lens.matrixWorldInverse.copy(cam.matrixWorldInverse);
      sage.debug.detail = WIDE;
      for (let i = 0; i < 400; i++) {
        const a = performance.now();
        sage.update(0, 0, lens);
        calls++;
        const b = performance.now();
        ms += b - a;
        if (sage.stats().pending === 0 && i > 0) break;
        if (b - t0 > 4) { await slot(); t0 = performance.now(); }
      }
    }
    log.sageCalls = calls; log.sageMs = ms;
    calls = 0; ms = 0;
    if (trees) {
      for (let i = 0; i < 400; i++) {
        const a = performance.now();
        trees.update(0, 0, cam, px);
        calls++;
        const b = performance.now();
        ms += b - a;
        if (trees.stats().pending === 0) break;
        if (b - t0 > 4) { await slot(); t0 = performance.now(); }
      }
    }
    log.treeCalls = calls; log.treeMs = ms;
  };

  // ---- one frame drawn, and copied in the same task (a microtask queued from a frame hook runs when the engine's
  // tick returns, while the canvas still holds the frame)
  let onDrawn: (() => void) | null = null;
  let hookAt = 0, renderMs = 0;
  ctx.onFrame(() => { if (onDrawn) { const f = onDrawn; onDrawn = null; hookAt = performance.now(); queueMicrotask(() => { renderMs = performance.now() - hookAt; f(); }); } });
  const drawOnce = (): Promise<void> => new Promise((res) => { onDrawn = res; ctx.requestFrame(); });

  const device = (ctx.renderer as any).backend?.device as { queue: { onSubmittedWorkDone: () => Promise<void> } } | undefined;
  const gpuDone = (): Promise<void> => (device ? device.queue.onSubmittedWorkDone() : new Promise((r) => requestAnimationFrame(() => r())));
  // ---- the wind (_wyoming-room-wind.ts): the pieces are WebGPU canvases on the engine's device, repainted from layers
  const backend = (ctx.renderer as any).backend;
  const windInfo = wy.info?.().wind ?? { speed: 2.93, fromDeg: 316 };
  let wind: Wind | null = null;
  if (q.get('wind') !== '0' && device && ortho && route === 'draw' && (navigator as any).gpu) {
    wind = createWind({
      device, width: engineCanvas.width, height: engineCanvas.height, pxm: (ppm * engineCanvas.height) / H, dpr: engineCanvas.height / H,
      sinP, cosP, v0, wind: windInfo, gain: num('gain', 2), shimmer: num('shimmer', 0.06), marks, margin: num('margin', 400), smooth: num('smooth', 6),
      hover: { lean: num('hover', 0.035), radius: num('hoverR', 2.2), front: num('hoverV', 7) },
    });
    if (q.has('windT')) wind.freeze(num('windT', 0));
    if (q.has('windShow')) wind.show(num('windShow', 0));
  }
  // the plants' leaves and wood (their ground shade stays): hidden for the bare picture and the bare depth
  const plantMeshes: any[] = [];
  sage?.object?.traverse?.((m: any) => { if (typeof m.name === 'string' && /^sage (leaves|wood|far cards)/.test(m.name)) plantMeshes.push(m); });
  const hidePlants = (): (() => void) => {
    plantMeshes.length = 0;
    sage?.object?.traverse?.((m: any) => { if (typeof m.name === 'string' && /^sage (leaves|wood|far cards)/.test(m.name)) plantMeshes.push(m); });
    const was = plantMeshes.map((m) => m.visible);
    for (const m of plantMeshes) m.visible = false;
    return () => plantMeshes.forEach((m, i) => { m.visible = was[i]; });
  };
  let depthRT: RenderTarget | null = null;
  const depthMode: 0 | 1 | 2 = (ctx.renderer as any).logarithmicDepthBuffer === true ? 2 : (ctx.renderer as any).reversedDepthBuffer === true ? 1 : 0;
  /** The scene's depth as the lens sees it now, into a multisampled target of the pieces' size; the GPU's texture. */
  const drawDepth = (): any => {
    if (!depthRT) {
      depthRT = new RenderTarget(engineCanvas.width, engineCanvas.height, { samples: 4, depthBuffer: true });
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
    return d.msaaTexture ?? d.texture;
  };

  interface Piece { k: number; el: HTMLCanvasElement; state: 'empty' | 'drawing' | 'done'; log: Record<string, number> }
  const pieces: Piece[] = [];
  for (let k = 0; k < N; k++) {
    const el = document.createElement('canvas');
    el.style.top = `${k * H}px`;
    el.style.width = `${W}px`;
    el.style.height = `${H}px`;
    el.width = 0; el.height = 0;
    rideEl.appendChild(el);
    pieces.push({ k, el, state: 'empty', log: {} });
  }
  const contexts = new WeakMap<HTMLCanvasElement, any>();
  const copyInto = (el: HTMLCanvasElement, log: Record<string, number>): void | Promise<void> => {
    const a = performance.now();
    if (el.width !== engineCanvas.width) { el.width = engineCanvas.width; el.height = engineCanvas.height; }
    if (route === 'bitmap') {
      let c = contexts.get(el);
      if (!c) contexts.set(el, (c = el.getContext('bitmaprenderer')));
      return createImageBitmap(engineCanvas).then((bm) => { c.transferFromImageBitmap(bm); log.copyMs = performance.now() - a; });
    }
    let c = contexts.get(el);
    if (!c) contexts.set(el, (c = el.getContext('2d', { alpha: false })));
    c.drawImage(engineCanvas, 0, 0);
    log.copyMs = performance.now() - a;
  };
  const vcOf = (k: number): number => v0 + ((k + 0.5) * H) / ppm;
  let busy = false;
  let firstGround = 0;
  const drawn: Record<string, number>[] = [];
  const drawPiece = async (p: Piece): Promise<void> => {
    busy = true;
    p.state = 'drawing';
    const log: Record<string, number> = { k: p.k, at: performance.now() };
    const t0 = performance.now();
    place(vcOf(p.k));
    log.placeMs = performance.now() - t0;
    await choose(log);
    for (let i = 0; i < framesPer; i++) {
      const a = performance.now();
      await drawOnce();
      log.renderMs = renderMs; // script inside the engine's tick from the frame hooks to its end (the draw calls submitted)
      log.frameMs = performance.now() - a; // from the request to the end of the engine's tick (waits for the next animation frame)
    }
    if (wind) {
      const a = performance.now();
      wind.setColour(p.k, p.el, engineCanvas); // shown at once, still; the wind eases in when the other layers are made
      log.copyMs = performance.now() - a;
      await gpuDone();
      log.gpuMs = performance.now() - t0;
      const b = performance.now();
      const show = hidePlants();
      await drawOnce();
      wind.setBare(p.k, engineCanvas);
      log.bareMs = performance.now() - b;
      const c = performance.now();
      wind.setBareDepth(drawDepth(), cam.near, cam.far, depthMode);
      show();
      wind.setHeight(p.k, drawDepth(), cam.near, cam.far, depthMode);
      log.depthScriptMs = performance.now() - c;
      await gpuDone();
      log.depthMs = performance.now() - c;
      log.layersMs = performance.now() - b; // the bare picture, two depth draws and the height pass, to the GPU's end
    } else {
      await copyInto(p.el, log);
      await gpuDone();
      log.gpuMs = performance.now() - t0; // the piece whole: from the camera placed to the GPU having finished the frame and the copy
    }
    if (marks && route !== 'bitmap' && !wind) {
      const c = contexts.get(p.el);
      c.fillStyle = '#ff00ff';
      for (let y = 100; y < total; y += 200) if (y >= p.k * H && y + 8 <= (p.k + 1) * H) c.fillRect(300 * dpr, (y - p.k * H) * dpr, 8 * dpr, 8 * dpr);
    }
    log.wallMs = performance.now() - t0;
    log.sageTris = sage?.stats().triangles.total ?? 0;
    log.g = sage?.stats().g ?? 0;
    p.log = log;
    p.state = 'done';
    drawn.push(log);
    if (!firstGround) firstGround = performance.now();
    busy = false;
  };
  const drop = (p: Piece): void => { wind?.drop(p.k); p.el.width = 0; p.el.height = 0; contexts.delete(p.el); p.state = 'empty'; };

  // ---- the scheduler: nearest wanted piece first, one at a time; pieces far behind are dropped
  let stopped = false;
  const want = (): Piece | null => {
    const y = window.scrollY;
    const c = (y + H / 2) / H - 0.5;
    const lo = Math.floor(y / H) - behind, hi = Math.floor((y + H - 1) / H) + ahead;
    let best: Piece | null = null, bd = 1e9;
    for (const p of pieces) {
      if (p.k < lo - 1 || p.k > hi + 1) { if (p.state === 'done') drop(p); continue; }
      if (p.k < lo || p.k > hi || p.state !== 'empty') continue;
      const d = Math.abs(p.k - c) - (p.k > c ? 0.25 : 0);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  const hud = document.getElementById('hud') as HTMLElement;
  const pump = (): void => {
    if (stopped) return;
    if (!busy) { const p = want(); if (p) void drawPiece(p); }
    requestAnimationFrame(pump);
  };
  pump();
  setInterval(() => { hud.textContent = `pieces ${pieces.map((p) => (p.state === 'done' ? '#' : p.state === 'drawing' ? '+' : '.')).join('')}  y ${Math.round(scrollY)}  ${ortho ? 'ortho' : 'persp D ' + D}  ${ppm} px/m`; }, 250);
  if (q.get('hud') === '0') hud.style.display = 'none';

  // ---- checks
  const grab = (el: HTMLCanvasElement, y: number, h: number): Uint8ClampedArray => {
    const t = document.createElement('canvas');
    t.width = el.width; t.height = h;
    const c = t.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    c.drawImage(el, 0, -y);
    return c.getImageData(0, 0, t.width, h).data;
  };
  (window as any).__ride = {
    handle, pieces, drawn, profile, cam, wind, windInfo, depthMode,
    info: () => ({ W, H, dpr, ppm, pitch: P / RAD, ortho, D, fov, route, xc, x0, z0, yRiver, yBluff, v0, mountMs, firstGroundMs: firstGround, N, canvas: [engineCanvas.width, engineCanvas.height], states: pieces.map((p) => p.state), heldMP: pieces.reduce((s, p) => s + (p.el.width * p.el.height) / 1e6, 0), island: handle.info() }),
    stop: () => { stopped = true; },
    settled: async () => { for (let i = 0; i < 600; i++) { if (!busy && !want()) return true; await new Promise((r) => setTimeout(r, 50)); } return false; },
    /** The seam between pieces k and k+1: a frame drawn centred ON the seam, set against the two pieces' halves.
     *  Returns mean and worst absolute difference (0..255) in bands by the seam, the best whole-pixel shift, and the
     *  step across the seam against the step between ordinary neighbouring rows. */
    seam: async (k: number, band = 96) => {
      stopped = true;
      while (busy) await new Promise((r) => setTimeout(r, 20));
      const A = pieces[k], B = pieces[k + 1];
      if (A.state !== 'done' || B.state !== 'done') return { error: 'pieces not drawn' };
      const S = document.createElement('canvas');
      place(v0 + ((k + 1) * H) / ppm);
      await choose({});
      await drawOnce();
      await copyInto(S, {});
      await gpuDone();
      const h = S.height, w = S.width;
      const sA = grab(S, h / 2 - band, band), a = grab(A.el, h - band, band);
      const sB = grab(S, h / 2, band), b = grab(B.el, 0, band);
      const diff = (p: Uint8ClampedArray, r: Uint8ClampedArray, dx: number, dy: number): { mean: number; max: number; over: number } => {
        let s = 0, n = 0, mx = 0, over = 0;
        for (let y = 8; y < band - 8; y++) for (let x = 8; x < w - 8; x += 2) {
          const i = (y * w + x) * 4, j = ((y + dy) * w + x + dx) * 4;
          const d = (Math.abs(p[i] - r[j]) + Math.abs(p[i + 1] - r[j + 1]) + Math.abs(p[i + 2] - r[j + 2])) / 3;
          s += d; n++; if (d > mx) mx = d; if (d > 24) over++;
        }
        return { mean: s / n, max: mx, over: over / n };
      };
      const best = (p: Uint8ClampedArray, r: Uint8ClampedArray): { dx: number; dy: number; mean: number } => {
        let o = { dx: 0, dy: 0, mean: 1e9 };
        for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const m = diff(p, r, dx, dy).mean; if (m < o.mean) o = { dx, dy, mean: m }; }
        return o;
      };
      // the step across the seam itself: A's last row against B's first, beside A's last two rows
      const rowA2 = grab(A.el, h - 2, 2), rowB = grab(B.el, 0, 1);
      let across = 0, within = 0;
      for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { across += Math.abs(rowA2[(w + x) * 4 + c] - rowB[x * 4 + c]); within += Math.abs(rowA2[(w + x) * 4 + c] - rowA2[x * 4 + c]); }
      stopped = false; pump();
      return { above: diff(sA, a, 0, 0), below: diff(sB, b, 0, 0), shiftAbove: best(sA, a), shiftBelow: best(sB, b), stepAcross: across / (w * 3), stepWithin: within / (w * 3) };
    },
  };
  console.log('ride ready', JSON.stringify({ mountMs, yRiver, yBluff, v0 }));
}
