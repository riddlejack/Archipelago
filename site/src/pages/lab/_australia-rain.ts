// Rain on the lens, for the Australia room's Blue Mountains section (Jack, October 2, 2026: raindrops on the photographs too, since he had wiped his lens in nearly every frame, perhaps sparing his Blue Mountains and tree frames, the water wiped away by the cursor). Built in the lab first: /lab/australia-rain/.
//
//   const rain = mountRain(host, { skip: [fogFigure, treeFigure] });
//
// Fine drops bead on the page as on a lens in drizzle, over the ground and the photographs alike: a mist of
// tiny beads gathers over seconds, rain lands, drops grow and merge, the heavy ones run down in irregular steps
// and leave a cleared channel that mists over again. Each drop is a small lens: it shows the photograph (or the
// ground) under it upside down. Moving the pointer wipes a clean streak with a faint smear; the mist and the
// drops come back slowly behind it. Touch drags wipe too.
//
// How it is drawn: one WebGL canvas, transparent, pointer-events none, positioned in the host (so it scrolls
// with the page on the compositor and never lags it), covering a band of the host from BAND screens above the
// viewport to BAND below and moved when the viewport nears its edge. Its backing store is capped at BUDGET
// device px whatever the window and pixel ratio (rendered lower and scaled up: the water is soft enough). The
// photographs it passes over are copied once each into a LAYER x LAYER layer of a texture array (from the
// image the page already decoded), which is what the drops refract. Simulation on the CPU (_australia-rain-
// sim.ts); 30 fps at most, and no frames at all while nothing changes; nothing runs while the host is off
// screen. Reduced motion and phones (under 960 px): a still, composed scatter, no animation, no wiping.
// The photo viewer is a modal <dialog> (top layer), so it is never under the water.
//
// Options: skip, elements (figures or images) whose rectangles take no water; sources, other images or
// canvases under the glass to refract (a backdrop), besides the host's photographs; ground, the CSS colour of
// everything else; zIndex.
//
// Debug (?rain=...): heavy (a well-developed state at once, then live) · heavy-still (the same, held) ·
// wiped (heavy, then a wipe across the first photograph that takes water, held 0.6 s after it; wiped:8 holds
// it 8 s after, as the mist returns) · still (the reduced-motion state) · fresh (live from dry glass, the
// default) · off. With any of them, window.__rain holds the state.
import { FS_DROP, FS_MIST, VS_DROP, VS_FULL } from './_australia-rain-glsl';
import { CELL, GATHER, Sim, type Rect } from './_australia-rain-sim';

export interface RainOptions {
  skip?: Element[];
  sources?: (HTMLImageElement | HTMLCanvasElement)[];
  ground?: string;
  zIndex?: number;
  /** defaults to the page's ?rain= */
  debug?: string | null;
}

export interface RainState {
  mode: 'live' | 'still' | 'held' | 'off';
  T: number;
  drops: number;
  running: number;
  layers: number;
  canvas: [number, number];
  scale: number;
  band: [number, number];
  frames: number;
  drawMs: number;
}

export interface RainHandle {
  /** read the photographs' rectangles and the sources again (after a layout change the observer missed) */
  refresh(): void;
  destroy(): void;
  readonly state: RainState;
}

/** device px of canvas alive at once */
const BUDGET = 2.0e6;
/** the canvas reaches this many screens beyond the viewport, above and below */
const BAND = 0.2;
const FPS = 30;
const LAYER = 512;
const MAXL = 8;
const MAX_DROPS = 700;
const SKY: [number, number, number] = [0.74, 0.79, 0.84];
/** cells holding a bead, per grid (fine mist, small beads, larger beads) */
const DENS: [number, number, number] = [0.3, 0.34, 0.26];
const VEIL = 0.04;

interface Surface {
  el: HTMLImageElement | HTMLCanvasElement;
  r: Rect;
  layer: number;
  ready: boolean;
  stale: boolean;
  used: number;
}

const css = (c: string): [number, number, number] => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const x = cv.getContext('2d')!;
  x.fillStyle = c;
  x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return [d[0] / 255, d[1] / 255, d[2] / 255];
};

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('rain shader: ' + gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('rain program: ' + gl.getProgramInfoLog(p));
  const u = new Map<string, WebGLUniformLocation | null>();
  return { p, u: (n: string) => (u.has(n) ? u.get(n)! : (u.set(n, gl.getUniformLocation(p, n)), u.get(n)!)) };
}

export function mountRain(host: HTMLElement, opts: RainOptions = {}): RainHandle {
  const debug = opts.debug !== undefined ? opts.debug : new URLSearchParams(location.search).get('rain');
  const [dmode, darg] = (debug ?? '').split(':');
  const state: RainState = { mode: 'off', T: 0, drops: 0, running: 0, layers: 0, canvas: [0, 0], scale: 0, band: [0, 0], frames: 0, drawMs: 0 };
  const noop: RainHandle = { refresh() {}, destroy() {}, state };
  if (dmode === 'off') return noop;

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'absolute', left: '0', top: '0', margin: '0', display: 'block',
    pointerEvents: 'none', zIndex: String(opts.zIndex ?? 3), visibility: 'hidden',
  });
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return noop;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.appendChild(canvas);

  // --- GL ------------------------------------------------------------------------------------------------
  let mist: ReturnType<typeof program>;
  let drops: ReturnType<typeof program>;
  let layers: WebGLTexture;
  let fieldTex: WebGLTexture;
  let vaoMist: WebGLVertexArrayObject;
  let vaoDrop: WebGLVertexArrayObject;
  let inst: WebGLBuffer;
  const instData = new Float32Array(MAX_DROPS * 8);
  let fieldW = 0;
  let fieldH = 0;
  let fieldBuf = new Uint8Array(0);
  const initGL = () => {
    mist = program(gl, VS_FULL, FS_MIST);
    drops = program(gl, VS_DROP, FS_DROP);
    layers = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, layers);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(LAYER) + 1, gl.RGBA8, LAYER, LAYER, MAXL);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    fieldTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, fieldTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    fieldW = fieldH = 0;
    vaoMist = gl.createVertexArray()!;
    vaoDrop = gl.createVertexArray()!;
    gl.bindVertexArray(vaoDrop);
    const quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aC = gl.getAttribLocation(drops.p, 'aCorner');
    gl.enableVertexAttribArray(aC);
    gl.vertexAttribPointer(aC, 2, gl.FLOAT, false, 0, 0);
    inst = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);
    for (const [name, off] of [
      ['aA', 0],
      ['aB', 16],
    ] as const) {
      const loc = gl.getAttribLocation(drops.p, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, off);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    for (const s of surfaces) {
      s.layer = -1;
      s.stale = true;
    }
  };
  const surfaces: Surface[] = [];
  initGL();

  // --- what is under the glass -----------------------------------------------------------------------------
  const ground = css(opts.ground ?? 'rgb(13, 22, 34)');
  const skipEls = opts.skip ?? [];
  const skipBox = (el: Element) => el.querySelector('img') ?? el;
  const collect = () => {
    const els: (HTMLImageElement | HTMLCanvasElement)[] = [
      ...[...host.querySelectorAll<HTMLImageElement>('figure[data-photo] img')].filter((im) => !skipEls.some((s) => s === im || s.contains(im))),
      ...(opts.sources ?? []),
    ];
    for (const el of els) {
      if (surfaces.some((s) => s.el === el)) continue;
      const s: Surface = { el, r: { x: 0, y: 0, w: 0, h: 0 }, layer: -1, ready: false, stale: true, used: 0 };
      if (el instanceof HTMLImageElement) {
        s.ready = el.complete && el.naturalWidth > 0;
        el.addEventListener('load', () => {
          s.ready = true;
          s.stale = true;
          wake();
        });
      } else s.ready = true;
      surfaces.push(s);
    }
  };
  collect();
  const scratch = document.createElement('canvas');
  scratch.width = scratch.height = LAYER;
  const sctx = scratch.getContext('2d')!;
  /** give the surfaces in the band layers, copying at most one new image per frame */
  const assignLayers = (y0: number, y1: number, now: number) => {
    const want = surfaces.filter((s) => s.ready && s.r.w > 2 && s.r.y + s.r.h > y0 && s.r.y < y1);
    let uploaded = false;
    for (const s of want) {
      s.used = now;
      if (s.layer >= 0 && !s.stale) continue;
      if (uploaded) continue;
      if (s.layer < 0) {
        const taken = new Set(surfaces.filter((o) => o.layer >= 0).map((o) => o.layer));
        let free = -1;
        for (let l = 0; l < MAXL && free < 0; l++) if (!taken.has(l)) free = l;
        if (free < 0) {
          const old = surfaces.filter((o) => o.layer >= 0 && !want.includes(o)).sort((a, b) => a.used - b.used)[0];
          if (!old) continue;
          free = old.layer;
          old.layer = -1;
        }
        s.layer = free;
      }
      try {
        sctx.drawImage(s.el, 0, 0, LAYER, LAYER);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, layers);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, s.layer, LAYER, LAYER, 1, gl.RGBA, gl.UNSIGNED_BYTE, scratch);
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
        s.stale = false;
        uploaded = true;
        sim.changed = true;
      } catch {
        s.ready = false;
        s.layer = -1;
      }
    }
    return want.filter((s) => s.layer >= 0 && !s.stale);
  };

  // --- the simulation ----------------------------------------------------------------------------------------
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 959px)');
  const heavy = dmode === 'heavy' || dmode === 'heavy-still' || dmode === 'wiped';
  let still = dmode === 'still' || reduce.matches || phone.matches;
  const held = dmode === 'heavy-still' || dmode === 'wiped';
  let W = host.clientWidth;
  let H = host.clientHeight;
  const sim = new Sim(W, H, heavy || still ? GATHER * 4 : 0, 20260319);
  /** the glass the visitor has seen: rows of SEEN px, each filled with a composed state on first sight */
  const SEEN = 400;
  let seen = new Uint8Array(Math.ceil(H / SEEN) + 1);
  let seeded = false;
  const measure = () => {
    const hr = host.getBoundingClientRect();
    const ox = hr.left + host.clientLeft;
    const oy = hr.top + host.clientTop;
    for (const s of surfaces) {
      const r = s.el.getBoundingClientRect();
      s.r = { x: r.left - ox, y: r.top - oy, w: r.width, h: r.height };
    }
    const sk = skipEls.map((e) => {
      const r = skipBox(e).getBoundingClientRect();
      return { x: r.left - ox, y: r.top - oy, w: r.width, h: r.height };
    });
    const key = sk.map((r) => `${r.x | 0},${r.y | 0},${r.w | 0},${r.h | 0}`).join(';');
    if (key !== skipKey) {
      skipKey = key;
      sim.setAvoid(sk);
    }
    return hr;
  };
  let skipKey = '';
  const sizeHost = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (w === W && h === H) return;
    W = w;
    H = h;
    sim.resize(W, H);
    const s2 = new Uint8Array(Math.ceil(H / SEEN) + 1);
    s2.set(seen.subarray(0, Math.min(seen.length, s2.length)));
    seen = s2;
    skipKey = '';
    bandH = -1;
  };
  /** fill glass seen for the first time with what the rain would have made of it by now */
  const develop = (y0: number, y1: number) => {
    const T = sim.T;
    const dev = heavy || still ? 1 : Math.min(1, Math.max(0, (T - 4) / (GATHER * 2.2)));
    for (let k = Math.max(0, Math.floor(y0 / SEEN)); k <= Math.min(seen.length - 1, Math.floor(y1 / SEEN)); k++) {
      if (seen[k]) continue;
      seen[k] = 1;
      if (dev > 0.02) sim.scatter(0, k * SEEN, W, Math.min(H, (k + 1) * SEEN), dev * (still && !heavy ? 0.85 : 1));
    }
  };

  // --- the band the canvas covers -------------------------------------------------------------------------------
  let bandTop = 0;
  let bandH = -1;
  let cw = 0;
  let ch = 0;
  let scale = 1;
  /** keep the band round the viewport; returns true when it moved or changed size */
  const placeBand = (vTop: number) => {
    const vh = innerHeight;
    const want = Math.min(H, Math.ceil(vh * (1 + 2 * BAND)));
    const margin = vh * BAND * 0.35;
    // what must be covered: the viewport and a margin, within the host
    const lo = Math.max(0, vTop - margin);
    const hi = Math.min(H, vTop + vh + margin);
    if (want === bandH && bandTop <= lo && bandTop + bandH >= hi) return false;
    const top = Math.max(0, Math.min(H - want, Math.round(vTop - (want - vh) / 2)));
    if (want === bandH && top === bandTop) return false;
    bandH = want;
    bandTop = top;
    const dpr = devicePixelRatio || 1;
    scale = Math.min(dpr, Math.sqrt(BUDGET / Math.max(1, W * bandH)));
    const nw = Math.max(1, Math.round(W * scale));
    const nh = Math.max(1, Math.round(bandH * scale));
    if (nw !== cw || nh !== ch) {
      cw = canvas.width = nw;
      ch = canvas.height = nh;
    }
    canvas.style.width = `${W}px`;
    canvas.style.height = `${bandH}px`;
    canvas.style.transform = `translate3d(0, ${bandTop}px, 0)`;
    return true;
  };

  // --- drawing -----------------------------------------------------------------------------------------------------
  const common = (pr: ReturnType<typeof program>, live: Surface[]) => {
    gl.useProgram(pr.p);
    gl.uniform2f(pr.u('uRes'), cw, ch);
    gl.uniform1f(pr.u('uScale'), cw / W);
    gl.uniform2f(pr.u('uOrigin'), 0, bandTop);
    gl.uniform1i(pr.u('uLayers'), 0);
    gl.uniform1f(pr.u('uLayerPx'), LAYER);
    gl.uniform3f(pr.u('uGround'), ...ground);
    gl.uniform3f(pr.u('uSky'), ...SKY);
    const rects = new Float32Array(32);
    const lay = new Float32Array(8);
    const photo = new Float32Array(8);
    live.slice(0, 8).forEach((s, i) => {
      rects.set([s.r.x, s.r.y, s.r.w, s.r.h], i * 4);
      lay[i] = s.layer;
      photo[i] = s.el instanceof HTMLImageElement ? 1 : 0;
    });
    gl.uniform4fv(pr.u('uRect'), rects);
    gl.uniform1fv(pr.u('uLay'), lay);
    gl.uniform1fv(pr.u('uPhoto'), photo);
    gl.uniform1i(pr.u('uNL'), Math.min(8, live.length));
  };
  const draw = (live: Surface[]) => {
    const t0 = performance.now();
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, layers);
    // the field rows under the band
    const j0 = Math.floor(bandTop / CELL) - 1;
    const rows = Math.ceil(bandH / CELL) + 3;
    const cols = sim.field.cols;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, fieldTex);
    if (cols !== fieldW || rows !== fieldH) {
      fieldW = cols;
      fieldH = rows;
      fieldBuf = new Uint8Array(cols * rows * 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    const busy = sim.field.fill(fieldBuf, j0, rows, sim.T);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, fieldBuf);
    // the mist
    common(mist, live);
    gl.uniform1i(mist.u('uField'), 1);
    gl.uniform2f(mist.u('uFieldSize'), cols, rows);
    gl.uniform1f(mist.u('uFieldJ0'), j0);
    gl.uniform1f(mist.u('uCell'), CELL);
    gl.uniform3f(mist.u('uDens'), ...DENS);
    gl.uniform1f(mist.u('uVeil'), VEIL);
    gl.bindVertexArray(vaoMist);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // the drops, smallest first
    const ds = sim.drops.filter((d) => d.a > 0.002 && d.y + d.r * 3 > bandTop && d.y - d.r * 3 < bandTop + bandH).sort((a, b) => a.r - b.r);
    const n = Math.min(MAX_DROPS, ds.length);
    for (let i = 0; i < n; i++) {
      const d = ds[ds.length - n + i];
      const K = 4.6 - 1.2 * Math.min(1, Math.max(0, (d.r - 2) / 9));
      instData.set([d.x, d.y, d.r, d.a, d.st, d.wob, d.ph, K], i * 8);
    }
    if (n) {
      common(drops, live);
      gl.bindVertexArray(vaoDrop);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData, 0, n * 8);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    gl.bindVertexArray(null);
    state.frames++;
    state.drawMs = state.drawMs * 0.9 + (performance.now() - t0) * 0.1;
    return busy;
  };

  // --- the pointer ------------------------------------------------------------------------------------------------
  let last: { x: number; y: number } | null = null;
  const toHost = (cx: number, cy: number) => {
    const hr = host.getBoundingClientRect();
    return { x: cx - hr.left - host.clientLeft, y: cy - hr.top - host.clientTop };
  };
  const wipeTo = (cx: number, cy: number) => {
    if (still || held || !visible || lost) {
      last = null;
      return;
    }
    // both ends at the page's current scroll: the wipe follows the hand across the screen, and a scroll
    // with the pointer at rest wipes nothing
    const b = toHost(cx, cy);
    const a = last ? toHost(last.x, last.y) : b;
    last = { x: cx, y: cy };
    if (b.x < -40 || b.y < -40 || b.x > W + 40 || b.y > H + 40) return;
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.5) return;
    // the live loop is running (wiping is live only) and draws it on its next frame, at most 30 a second
    sim.wipe(a.x, a.y, b.x, b.y);
  };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    wipeTo(e.clientX, e.clientY);
  };
  const onTouch = (e: TouchEvent) => {
    const t = e.touches[0];
    if (t) wipeTo(t.clientX, t.clientY);
  };
  const onLeave = () => (last = null);
  addEventListener('pointermove', onPointer, { passive: true });
  addEventListener('touchmove', onTouch, { passive: true });
  addEventListener('touchstart', onLeave, { passive: true });
  document.addEventListener('pointerleave', onLeave);

  // --- the loop ---------------------------------------------------------------------------------------------------
  let visible = false;
  let lost = false;
  let raf = 0;
  let lastStep = 0;
  let lastDraw = 0;
  let busy = true;
  let need = true;
  const wake = () => {
    need = true;
    if (visible && !raf && !lost) raf = requestAnimationFrame(frame);
  };
  const frame = (now: number) => {
    raf = 0;
    if (!visible || lost) return;
    const hr = host.getBoundingClientRect();
    const vTop = -hr.top - host.clientTop;
    sizeHost();
    const moved = placeBand(vTop);
    const live = !still && !held;
    const due = now - lastDraw >= 1000 / FPS - 2;
    if (moved || need || (live && due)) {
      const dt = lastStep ? Math.min(0.1, (now - lastStep) / 1000) : 0;
      lastStep = now;
      measure();
      if (!seeded) {
        seeded = true;
        if (heavy || still) develop(0, H);
        if (dmode === 'wiped') pinWipe();
        // ?rain=heavy: the heaviest drops in view let go one after another, so the runs show at once
        if (dmode === 'heavy')
          sim.drops
            .filter((d) => d.r > 6 && d.y > vTop && d.y < vTop + innerHeight * 0.6)
            .sort((a, b) => b.r - a.r)
            .slice(0, 3)
            .forEach((d, i) => Object.assign(d, { run: true, hold: 0.6 + i * 1.5, pin: d.rTo * 0.95 }));
      }
      develop(vTop - innerHeight * 0.5, vTop + innerHeight * 1.5);
      if (live) {
        sim.T += dt;
        sim.land(0, Math.max(0, bandTop), W, Math.min(H, bandTop + bandH), dt);
        sim.step(dt, bandTop - 40, bandTop + bandH + 40);
      }
      const shown = assignLayers(bandTop, bandTop + bandH, now);
      // draw when anything changed; while only the mist is returning, ten times a second is enough
      const fieldDue = busy && now - lastDraw >= 95;
      if (moved || need || sim.changed || fieldDue) {
        busy = draw(shown);
        lastDraw = now;
        sim.changed = false;
        if (canvas.style.visibility !== 'visible') canvas.style.visibility = 'visible';
      }
      need = surfaces.some((s) => s.ready && s.stale && s.r.y + s.r.h > bandTop && s.r.y < bandTop + bandH);
      state.T = sim.T;
      state.drops = sim.drops.length;
      state.running = sim.drops.filter((d) => d.run).length;
      state.layers = shown.length;
      state.canvas = [cw, ch];
      state.scale = scale;
      state.band = [bandTop, bandH];
      state.mode = still ? 'still' : held ? 'held' : 'live';
    }
    // live: keep stepping; still or held: only when the viewport nears the band's edge (on scroll)
    if (live || need) raf = requestAnimationFrame(frame);
  };
  const onScroll = () => {
    if (visible && !raf) raf = requestAnimationFrame(frame);
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll, { passive: true });
  const io = new IntersectionObserver(
    (es) => {
      for (const e of es) visible = e.isIntersecting;
      if (visible) {
        lastStep = 0;
        wake();
      } else {
        cancelAnimationFrame(raf);
        raf = 0;
        last = null;
        canvas.style.visibility = 'hidden';
      }
    },
    { rootMargin: '0px' },
  );
  io.observe(host);
  const ro = new ResizeObserver(() => {
    skipKey = '';
    wake();
  });
  ro.observe(host);
  const modeChange = () => {
    still = dmode === 'still' || reduce.matches || phone.matches;
    if (still) {
      sim.drops = [];
      seen.fill(0);
      sim.T = Math.max(sim.T, GATHER * 4);
    }
    wake();
  };
  reduce.addEventListener('change', modeChange);
  phone.addEventListener('change', modeChange);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    canvas.style.visibility = 'hidden';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    initGL();
    wake();
  });

  /** ?rain=wiped: a wipe across the first photograph that takes water, darg seconds ago */
  function pinWipe() {
    measure();
    const s = surfaces.find((o) => o.el instanceof HTMLImageElement && o.r.w > 0);
    if (!s) return;
    const ago = Number.isFinite(Number(darg)) && darg ? Number(darg) : 0.6;
    const T = sim.T;
    sim.T = T - ago;
    // a hand's arc: from the ground above the photograph, down into it and across its middle
    const { x, y, w, h } = s.r;
    const at = (t: number) => ({ x: x + w * (0.85 - 0.6 * t), y: y - 140 + (h * 0.58 + 140) * Math.sin((t * Math.PI) / 2) });
    let p = at(0);
    for (let i = 1; i <= 32; i++) {
      const q = at(i / 32);
      sim.wipe(p.x, p.y, q.x, q.y);
      p = q;
    }
    sim.T = T;
    for (const d of sim.drops) if (d.aTo === 0) d.dead = true;
    sim.drops = sim.drops.filter((d) => !d.dead);
  }

  if (debug !== null) Object.assign(window, { __rain: state, __rainSim: sim });

  return {
    state,
    refresh() {
      collect();
      for (const s of surfaces) if (s.el instanceof HTMLCanvasElement) s.stale = true;
      skipKey = '';
      wake();
    },
    destroy() {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      removeEventListener('pointermove', onPointer);
      removeEventListener('touchmove', onTouch);
      removeEventListener('touchstart', onLeave);
      document.removeEventListener('pointerleave', onLeave);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onScroll);
      reduce.removeEventListener('change', modeChange);
      phone.removeEventListener('change', modeChange);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      state.mode = 'off';
    },
  };
}
