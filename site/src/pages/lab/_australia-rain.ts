// Rain on the lens, for the Australia room's Blue Mountains section: water on the photographs it rained on, and
// nowhere else (Jack, October 3, 2026: bigger, clearer drops on the chosen photographs only, and no lens smudge elsewhere). Built in the
// lab first: /lab/australia-rain/.
//
//   const rain = mountRain(host, { wet: [fallsFigure, silkFigure] });
//
// The glass is the wet photographs' surfaces and nothing else: an include list, so a photograph added later is dry.
// On each, as it comes on screen: a mist of fine beads and drops of real size (9 to 27 px across), more rain
// landing, drops growing and merging, the heavy ones running down in irregular steps and off the photograph's
// foot, leaving a cleared channel that mists over again. Each drop is a small lens: it shows the photograph under
// it upside down, with a dark band inside the rim, the sky on its upper rim, a bright crescent inside the lower
// one and a sharp highlight, so it reads over the bright and the dark parts of a photograph alike. Moving the
// pointer over the water wipes a clean streak a fingertip wide (WIPE_HALF), pushing the drops at its edges aside;
// where there is no water it does nothing at all, and a wiped photograph is exactly the photograph. The mist comes
// back over about twenty seconds, the drops with the rain. Touch drags wipe too.
//
// How it is drawn: one WebGL canvas, transparent, pointer-events none, positioned in the host (so it scrolls with
// the page on the compositor and never lags it), covering only the wet photographs in a band round the viewport
// (BAND screens beyond it, above and below) and moved when the viewport nears its edge. Its backing store is at
// most BUDGET canvas px whatever the window, at up to MAX_SCALE canvas px per CSS px: about 2 on a 2x screen with
// one wet photograph in view, about 1.1 with the column full of them. The photographs are copied once each into a
// LAYER x LAYER layer of a texture array (resized off the main thread from the image's file), which is what the
// drops refract. Simulation on the CPU (_australia-rain-sim.ts); 30 fps at most (a wipe is drawn on the next
// frame), and no frames while nothing changes; nothing runs while no wet photograph is on screen. The places of
// the host and of the photographs are read only when the layout changes (ResizeObserver, resize, load), never per
// frame: the frame works from the scroll offset. A photograph that arrives (the room's staggered arrival) gets its
// water once it has settled, fading in over IN_MS. Reduced motion and phones (under 960 px): a still, composed
// scatter on the wet photographs, no animation, no wiping. The photo viewer is a modal <dialog> (top layer), so it
// is never under the water.
//
// The rain's clock starts when the first wet photograph is on screen: a shower for the first seconds (START),
// then steady rain (the sim's caps). Glass seen for the first time comes in already wet (at least SEED, more the
// longer it has rained: DEVELOP), with a few large drops near letting go, so it is plainly wet within a couple of
// seconds and the first runs come soon after. At the room governor's higher tiers (`tier`) less rain lands, the
// canvas is smaller and the frames fewer; at the last tier the glass holds still (glass first seen there is the
// composed state; a wipe still clears it).
//
// Options: wet, the photographs it rained on (figures or their images); scrollY, the page's scroll offset (default
// window.scrollY); tier, the room governor's tier; zIndex; enabled (default true: false mounts it dry and idle).
//
// The visitor's switch (Jack, October 3: so a visitor can view the photographs dry): setEnabled(false) fades the
// water off every photograph over OFF_MS (at once under reduced motion or with nothing on screen) and then stops
// the rain entirely: no drawing, no frames, no wiping, the drops and the mist gone. setEnabled(true) brings it back
// the way a photograph first gets it: each wet photograph is wetted afresh as it is next drawn (as far on as the
// rain's clock has come) and its water comes in over IN_MS.
//
// Debug (?rain=...): heavy (each wet photograph fully developed when it comes in, then live) · heavy-still (the
// same, held) · wiped (heavy, then a wipe across each wet photograph as it comes in, held 0.6 s after it; wiped:8
// holds it 8 s after, as the mist returns) · still (the reduced-motion state) · fresh (the default) · off. With any
// of them, window.__rain holds the state and window.__rainSim the simulation.
import { FS_DROP, FS_MIST, VS_DROP, VS_FULL } from './_australia-rain-glsl';
import { CELL, Sim, WIPE_HALF, type Pane, type Rect } from './_australia-rain-sim';

export interface RainOptions {
  /** the photographs it rained on (figures or their images): the glass is their surfaces and nothing else */
  wet: Element[];
  scrollY?: () => number;
  tier?: () => number;
  zIndex?: number;
  /** defaults to the page's ?rain= */
  debug?: string | null;
  /** false: mounted dry and idle until setEnabled(true) (default true) */
  enabled?: boolean;
}

export interface RainState {
  mode: 'live' | 'still' | 'held' | 'off';
  T: number;
  drops: number;
  running: number;
  /** wet photographs drawn now */
  panes: number;
  canvas: [number, number];
  scale: number;
  /** the canvas's rectangle, host px: x, y, w, h */
  band: [number, number, number, number];
  frames: number;
  drawMs: number;
  tier: number;
  /** the rain's strength now (the start, the tier) */
  k: number;
}

export interface RainHandle {
  /** read the photographs' rectangles again (after a layout change the observer missed) */
  refresh(): void;
  /** the water off (faded away, then nothing runs) or back on (as a photograph first gets it) */
  setEnabled(on: boolean): void;
  destroy(): void;
  readonly state: RainState;
}

/** canvas px alive at once, at most */
const BUDGET = 2.5e6;
/** canvas px per CSS px, at most (and never more than the screen's own) */
const MAX_SCALE = 2;
/** the canvas reaches this many screens beyond the viewport, above and below */
const BAND = 0.12;
const LAYER = 512;
const MAXL = 8;
const MAX_DROPS = 900;
const SKY: [number, number, number] = [0.74, 0.79, 0.84];
/** cells holding a bead, per grid (fine mist, small beads, larger beads) */
const DENS: [number, number, number] = [0.32, 0.5, 0.5];
/** ms a wet photograph's water takes to come in; ms after its arrival starts before it may (the room's arrival
 *  moves it for 900 ms) */
const IN_MS = 700;
const SETTLE_MS = 950;
/** ms the water takes to fade off every photograph when the visitor turns it off */
const OFF_MS = 450;
/** glass seen for the first time is at least this far developed (0..1) */
const SEED = 0.65;
/** the room governor's tiers (components/room/governor.ts): frames a second (0: the glass holds still), the
 *  rain's strength (and the most drops), the canvas's pixel budget */
const TIERS = [
  { fps: 30, k: 1, budget: 1 },
  { fps: 30, k: 1, budget: 1 },
  { fps: 24, k: 0.8, budget: 0.75 },
  { fps: 15, k: 0.6, budget: 0.55 },
  { fps: 0, k: 0.6, budget: 0.55 },
];
/** the start (s on the rain's clock): it comes in over the first second, a shower three times the steady rain
 *  to about five seconds, easing into it by fourteen */
const START = (T: number) => smooth01(T) * (1 + 2 * (1 - smooth01((T - 5) / 9)));
/** how far glass seen for the first time has come (0..1) by the rain's clock: all the way in forty seconds */
const DEVELOP = (T: number) => smooth01(T / 40);
function smooth01(x: number) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

interface Surface {
  id: number;
  el: HTMLImageElement;
  /** what the room's staggered arrival moves (null: nothing) */
  arrive: HTMLElement | null;
  r: Rect;
  layer: number;
  ready: boolean;
  stale: boolean;
  used: number;
  /** a copy into its layer is on its way */
  pending: boolean;
  /** on screen (or nearly) */
  vis: boolean;
  /** ms from which its water may come in (-1: not yet known), and when it first did (-1: not yet) */
  onAt: number;
  inAt: number;
}

/** an element's place on the page by its layout (offsets: no transforms, so a photograph still arriving is
 *  where it will be) */
function pagePos(el: HTMLElement) {
  let x = 0;
  let y = 0;
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) {
    x += e.offsetLeft + (e !== el ? e.clientLeft : 0);
    y += e.offsetTop + (e !== el ? e.clientTop : 0);
  }
  return { x, y };
}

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

export function mountRain(host: HTMLElement, opts: RainOptions): RainHandle {
  const debug = opts.debug !== undefined ? opts.debug : new URLSearchParams(location.search).get('rain');
  const [dmode, darg] = (debug ?? '').split(':');
  const state: RainState = { mode: 'off', T: 0, drops: 0, running: 0, panes: 0, canvas: [0, 0], scale: 0, band: [0, 0, 0, 0], frames: 0, drawMs: 0, tier: 0, k: 0 };
  const noop: RainHandle = { refresh() {}, setEnabled() {}, destroy() {}, state };
  if (dmode === 'off') return noop;
  const imgs = [...new Set(opts.wet.map((e) => (e instanceof HTMLImageElement ? e : e.querySelector('img'))).filter((e): e is HTMLImageElement => !!e))];
  if (!imgs.length) return noop;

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

  // --- the photographs under the glass -------------------------------------------------------------------------
  let dirty = true;
  const surfaces: Surface[] = imgs.map((el, id) => {
    const s: Surface = {
      id, el, arrive: el.closest<HTMLElement>('[data-arrive-target]'), r: { x: 0, y: 0, w: 0, h: 0 },
      layer: -1, ready: el.complete && el.naturalWidth > 0, stale: true, used: 0, pending: false, vis: false, onAt: -1, inAt: -1,
    };
    el.addEventListener('load', () => {
      s.ready = true;
      s.stale = true;
      dirty = true;
      wake();
    });
    return s;
  });

  // --- GL ------------------------------------------------------------------------------------------------
  let mist: ReturnType<typeof program>;
  let drops: ReturnType<typeof program>;
  let layers: WebGLTexture;
  let fieldTex: WebGLTexture;
  let vaoMist: WebGLVertexArrayObject;
  let vaoDrop: WebGLVertexArrayObject;
  let inst: WebGLBuffer;
  const STRIDE = 9;
  const instData = new Float32Array(MAX_DROPS * STRIDE);
  let fieldW = 0;
  let fieldH = 0;
  let fieldBuf = new Uint8Array(0);
  /** the GL context's generation (a lost and restored context starts a new one) */
  let glGen = 0;
  const initGL = () => {
    glGen++;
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
    for (const [name, size, off] of [
      ['aA', 4, 0],
      ['aB', 4, 16],
      ['aC', 1, 32],
    ] as const) {
      const loc = gl.getAttribLocation(drops.p, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, off);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    for (const s of surfaces) {
      s.layer = -1;
      s.stale = true;
    }
  };
  initGL();

  /** copy a photograph into its layer, resized off the main thread from its file (the browser's cache; decoding
   *  the element itself would decode the full image on the main thread) and uploaded when it is ready */
  let copying = 0;
  const fit = { resizeWidth: LAYER, resizeHeight: LAYER, resizeQuality: 'medium' } as const;
  const copy = (s: Surface) => {
    const layer = s.layer;
    const gen = glGen;
    s.pending = true;
    copying++;
    fetch(s.el.currentSrc || s.el.src)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b, fit))
      .then((bm) => {
        if (gen === glGen && !lost && s.layer === layer) {
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, layers);
          gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, LAYER, LAYER, 1, gl.RGBA, gl.UNSIGNED_BYTE, bm);
          gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
          s.stale = false;
          sim.changed = true;
          poke();
        }
        bm.close();
      })
      .catch(() => {
        s.ready = false;
        s.layer = -1;
      })
      .finally(() => {
        s.pending = false;
        copying--;
      });
  };
  /** give the photographs in the band layers, one copy at a time; returns those ready to draw */
  const assignLayers = (y0: number, y1: number, now: number) => {
    const want = surfaces.filter((s) => s.ready && s.r.w > 2 && s.r.y + s.r.h > y0 && s.r.y < y1);
    for (const s of want) {
      s.used = now;
      if (s.layer >= 0 && !s.stale) continue;
      if (copying || s.pending) continue;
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
        s.stale = true;
      }
      copy(s);
    }
    return want.filter((s) => s.layer >= 0 && !s.stale);
  };

  // --- the simulation ----------------------------------------------------------------------------------------
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 959px)');
  const heavy = dmode === 'heavy' || dmode === 'heavy-still' || dmode === 'wiped';
  let still = dmode === 'still' || reduce.matches || phone.matches;
  const held = dmode === 'heavy-still' || dmode === 'wiped';
  /** the visitor's switch; while off, when the water began to fade away (ms, -1: gone or not fading) */
  let enabled = opts.enabled ?? true;
  let offAt = -1;
  /** every photograph's water together: 1, or fading to nothing once the switch is off */
  const master = (now: number) => (enabled ? 1 : offAt < 0 ? 0 : 1 - smooth01((now - offAt) / OFF_MS));
  let W = host.clientWidth;
  let H = host.clientHeight;
  // (its field starts dry everywhere: a pane is wetted when it is first seen, sim.scatter)
  const sim = new Sim(W, H, 0, 20260319);
  // --- the layout: read when it changes (dirty), never per frame ---
  /** the host's top left on the page (its border box's inside), the viewport's size */
  let hostX = 0;
  let hostY = 0;
  let vpH = innerHeight;
  const scrollY = opts.scrollY ?? (() => window.scrollY);
  let paneKey = '';
  const measure = () => {
    dirty = false;
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (w !== W || h !== H) {
      W = w;
      H = h;
      sim.resize(W, H);
    }
    const hp = pagePos(host);
    hostX = hp.x + host.clientLeft;
    hostY = hp.y + host.clientTop;
    vpH = innerHeight;
    for (const s of surfaces) {
      const p = pagePos(s.el);
      s.r = { x: p.x - hostX, y: p.y - hostY, w: s.el.offsetWidth, h: s.el.offsetHeight };
    }
    const key = surfaces.map((s) => `${s.r.x},${s.r.y},${s.r.w},${s.r.h}`).join(';');
    if (key !== paneKey) {
      paneKey = key;
      sim.setPanes(surfaces.filter((s) => s.r.w > 2 && s.r.h > 2).map((s) => ({ id: s.id, ...s.r })));
      // (a pane already seen that moved or changed size: its drops went with it; its mist is laid again in full)
      for (const s of surfaces) {
        const p = sim.pane(s.id);
        if (p && s.inAt >= 0) sim.field.setWet(p, 1, sim.T);
      }
      bandKey = '';
    }
  };

  // --- the canvas's rectangle: the wet photographs in a band round the viewport --------------------------------
  let bx = 0;
  let by = 0;
  let bw = 0;
  let bh = 0;
  let bandKey = '';
  let cw = 0;
  let ch = 0;
  let scale = 1;
  /** keep the canvas over the wet photographs round the viewport; returns true when it moved or changed size */
  const placeBand = (vTop: number, budget: number, on: Surface[]) => {
    const bbox = (y0: number, y1: number) => {
      let x0 = Infinity;
      let x1 = -Infinity;
      let t = Infinity;
      let b = -Infinity;
      for (const s of on) {
        if (s.r.y + s.r.h <= y0 || s.r.y >= y1) continue;
        x0 = Math.min(x0, s.r.x);
        x1 = Math.max(x1, s.r.x + s.r.w);
        t = Math.min(t, Math.max(y0, s.r.y));
        b = Math.max(b, Math.min(y1, s.r.y + s.r.h));
      }
      return x1 > x0 && b > t ? { x0: Math.floor(x0), x1: Math.ceil(x1), y0: Math.floor(t), y1: Math.ceil(b) } : null;
    };
    const m = vpH * BAND;
    // what must be covered now: the wet photographs in the viewport and a margin
    const need = bbox(vTop - m * 0.35, vTop + vpH + m * 0.35);
    const key = on.map((s) => s.id).join(',') + ':' + budget;
    if (!need) return false;
    if (key === bandKey && need.x0 >= bx && need.x1 <= bx + bw && need.y0 >= by && need.y1 <= by + bh) return false;
    const r = bbox(vTop - m, vTop + vpH + m)!;
    bandKey = key;
    bx = r.x0;
    by = r.y0;
    bw = r.x1 - r.x0;
    bh = r.y1 - r.y0;
    const dpr = devicePixelRatio || 1;
    scale = Math.min(dpr, MAX_SCALE, Math.sqrt((BUDGET * budget) / Math.max(1, bw * bh)));
    const nw = Math.max(1, Math.round(bw * scale));
    const nh = Math.max(1, Math.round(bh * scale));
    if (nw !== cw || nh !== ch) {
      cw = canvas.width = nw;
      ch = canvas.height = nh;
    }
    canvas.style.width = `${bw}px`;
    canvas.style.height = `${bh}px`;
    canvas.style.transform = `translate3d(${bx}px, ${by}px, 0)`;
    return true;
  };

  // --- drawing -----------------------------------------------------------------------------------------------------
  const paneA = (s: Surface, now: number) => (s.inAt < 0 ? 0 : reduce.matches || heavy ? 1 : smooth01((now - s.inAt) / IN_MS));
  const common = (pr: ReturnType<typeof program>, live: Surface[], now: number) => {
    gl.useProgram(pr.p);
    gl.uniform2f(pr.u('uRes'), cw, ch);
    gl.uniform1f(pr.u('uScale'), cw / bw);
    gl.uniform2f(pr.u('uOrigin'), bx, by);
    gl.uniform1i(pr.u('uLayers'), 0);
    gl.uniform1f(pr.u('uLayerPx'), LAYER);
    gl.uniform3f(pr.u('uSky'), ...SKY);
    const rects = new Float32Array(32);
    const lay = new Float32Array(8);
    const alpha = new Float32Array(8);
    const all = master(now);
    live.slice(0, 8).forEach((s, i) => {
      rects.set([s.r.x, s.r.y, s.r.w, s.r.h], i * 4);
      lay[i] = s.layer;
      alpha[i] = paneA(s, now) * all;
    });
    gl.uniform4fv(pr.u('uRect'), rects);
    gl.uniform1fv(pr.u('uLay'), lay);
    gl.uniform1fv(pr.u('uPaneA'), alpha);
    gl.uniform1i(pr.u('uNL'), Math.min(8, live.length));
  };
  const draw = (live: Surface[], now: number) => {
    const t0 = performance.now();
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!live.length) return false;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, layers);
    // the field's patches under the canvas
    const i0 = Math.floor(bx / CELL) - 1;
    const j0 = Math.floor(by / CELL) - 1;
    const cols = Math.ceil(bw / CELL) + 3;
    const rows = Math.ceil(bh / CELL) + 3;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, fieldTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (cols !== fieldW || rows !== fieldH) {
      fieldW = cols;
      fieldH = rows;
      fieldBuf = new Uint8Array(cols * rows);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, cols, rows, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    }
    const busy = sim.field.fill(fieldBuf, i0, j0, cols, rows, sim.T);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RED, gl.UNSIGNED_BYTE, fieldBuf);
    // the mist
    common(mist, live, now);
    gl.uniform1i(mist.u('uField'), 1);
    gl.uniform2f(mist.u('uFieldSize'), cols, rows);
    gl.uniform2f(mist.u('uFieldIJ0'), i0, j0);
    gl.uniform1f(mist.u('uCell'), CELL);
    gl.uniform3f(mist.u('uDens'), ...DENS);
    gl.bindVertexArray(vaoMist);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // the drops on the photographs drawn, smallest first
    const idx = new Map(live.slice(0, 8).map((s, i) => [s.id, i]));
    const ds = sim.drops.filter((d) => d.a > 0.002 && idx.has(d.g) && d.y + d.r * 3 > by && d.y - d.r * 3 < by + bh && d.x + d.r * 3 > bx && d.x - d.r * 3 < bx + bw).sort((a, b) => a.r - b.r);
    const n = Math.min(MAX_DROPS, ds.length);
    for (let i = 0; i < n; i++) {
      const d = ds[ds.length - n + i];
      const K = 4.2 - 1.4 * Math.min(1, Math.max(0, (d.r - 3) / 10));
      instData.set([d.x, d.y, d.r, d.a, d.st, d.wob, d.ph, K, idx.get(d.g)!], i * STRIDE);
    }
    if (n) {
      common(drops, live, now);
      gl.bindVertexArray(vaoDrop);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData, 0, n * STRIDE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    gl.bindVertexArray(null);
    state.frames++;
    state.drawMs = state.drawMs * 0.9 + (performance.now() - t0) * 0.1;
    return busy;
  };

  // --- the pointer ------------------------------------------------------------------------------------------------
  let last: { x: number; y: number } | null = null;
  let wiped = false;
  const toHost = (cx: number, cy: number) => ({ x: cx - hostX, y: cy + scrollY() - hostY });
  const wipeTo = (cx: number, cy: number) => {
    if (!enabled || still || held || !visible || lost) {
      last = null;
      return;
    }
    // both ends at the page's current scroll: the wipe follows the hand across the screen, and a scroll with the
    // pointer at rest wipes nothing
    const b = toHost(cx, cy);
    const a = last ? toHost(last.x, last.y) : b;
    last = { x: cx, y: cy };
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.5) return;
    // only over water: a stroke that comes nowhere near a wet photograph's glass does nothing
    const m = WIPE_HALF;
    const near = sim.panes.some((p) => Math.max(a.x, b.x) > p.x - m && Math.min(a.x, b.x) < p.x + p.w + m && Math.max(a.y, b.y) > p.y - m && Math.min(a.y, b.y) < p.y + p.h + m);
    if (!near) return;
    if (sim.wipe(a.x, a.y, b.x, b.y)) {
      // drawn on the next frame, whatever the frame rate (and the held glass at the last tier wakes for it)
      wiped = true;
      poke();
    }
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
  /** a frame soon, without forcing a redraw */
  const poke = () => {
    if (visible && !raf && !lost && (enabled || offAt >= 0)) raf = requestAnimationFrame(frame);
  };
  /** the photographs drawn last (what fades when the switch goes off) */
  let lastShown: Surface[] = [];
  /** no water anywhere and nothing running: the canvas hidden, the drops and the mist gone, and every photograph
   *  to be wetted afresh when the rain comes back */
  const dry = () => {
    offAt = -1;
    cancelAnimationFrame(raf);
    raf = 0;
    canvas.style.visibility = 'hidden';
    sim.drops = [];
    sim.field.clr.fill(1e9);
    for (const s of surfaces) s.inAt = -1;
    lastShown = [];
    last = null;
    bandKey = '';
    Object.assign(state, { mode: 'off', drops: 0, running: 0, panes: 0 });
  };
  const wake = () => {
    need = true;
    poke();
  };
  /** a wet photograph seen for the first time: wet it, with what the rain would have made of it by now */
  const seed = (s: Surface, frozen: boolean) => {
    const p = sim.pane(s.id);
    if (!p) return;
    const dev = heavy ? 1 : still || frozen ? 0.85 : Math.max(SEED, DEVELOP(sim.T));
    sim.scatter(p, dev);
    if (dmode === 'wiped') pinWipe(p);
    // ?rain=heavy: its heaviest drops let go one after another, so the runs show at once
    if (dmode === 'heavy')
      sim.drops
        .filter((d) => d.g === s.id && d.rTo > 10 && !d.bead)
        .sort((a, b) => b.r - a.r)
        .slice(0, 2)
        .forEach((d, i) => Object.assign(d, { run: true, hold: 0.6 + i * 1.5, pin: d.rTo * 0.95 }));
  };
  const frame = (now: number) => {
    raf = 0;
    if (!visible || lost) return;
    if (!enabled) {
      // switched off: the last photographs drawn, their water fading together; then nothing at all
      if (offAt >= 0 && now - offAt < OFF_MS && lastShown.length) {
        draw(lastShown, now);
        raf = requestAnimationFrame(frame);
      } else dry();
      return;
    }
    if (dirty) measure();
    // the viewport's top in host px, from the scroll offset (no layout read)
    const vTop = scrollY() - hostY;
    const tier = Math.min(TIERS.length - 1, Math.max(0, Math.round(opts.tier?.() ?? 0)));
    const tl = TIERS[tier];
    const frozen = held || tl.fps === 0;
    const m = vpH * BAND;
    const inView = (s: Surface, mm: number) => s.r.y + s.r.h > vTop - mm && s.r.y < vTop + vpH + mm;
    // the photographs round the viewport whose water may come in: once the room's arrival has settled them (a
    // photograph still held back for its arrival waits for the scroll that brings it, which pokes this loop)
    let waiting = false;
    for (const s of surfaces) {
      if (!inView(s, m)) continue;
      if (s.onAt < 0) {
        const st = s.arrive?.dataset.arrive;
        if (st !== 'pending') s.onAt = st === 'in' && !reduce.matches ? now + (parseFloat(s.arrive!.style.transitionDelay) || 0) + SETTLE_MS : now;
      }
      if (s.onAt >= 0 && now < s.onAt) waiting = true;
    }
    const on = surfaces.filter((s) => s.onAt >= 0 && now >= s.onAt && s.r.w > 2);
    // the rain runs while a wet photograph whose water has come in is on screen
    const live = !still && !frozen && on.some((s) => inView(s, 0));
    const due = now - lastDraw >= 1000 / (tl.fps || 15) - 2;
    const moved = placeBand(vTop, tl.budget, on);
    // their layers are copied ahead, from half a screen away
    const ready = assignLayers(vTop - vpH * 0.5, vTop + vpH * 1.5, now);
    if (moved || need || wiped || (live && due) || (!live && sim.changed && due)) {
      const dt = lastStep ? Math.min(0.1, (now - lastStep) / 1000) : 0;
      lastStep = live ? now : 0;
      const shown = bw > 0 ? ready.filter((s) => on.includes(s) && s.r.y + s.r.h > by && s.r.y < by + bh) : [];
      // a photograph drawn for the first time is wetted now, and its water comes in from here
      for (const s of shown) {
        if (s.inAt >= 0) continue;
        s.inAt = now;
        seed(s, frozen);
      }
      let k = 0;
      if (live) {
        sim.T += dt;
        k = START(sim.T) * tl.k;
        for (const s of shown) {
          const p = sim.pane(s.id);
          if (p) sim.land(p, by, by + bh, dt, k);
        }
        sim.step(dt, by - 60, by + bh + 60);
      }
      // draw when anything changed; while only the mist is returning, ten times a second is enough
      const fading = shown.some((s) => paneA(s, now) < 1);
      const fieldDue = live && busy && now - lastDraw >= 95;
      if (moved || need || wiped || sim.changed || fieldDue || fading) {
        busy = draw(shown, now);
        lastShown = shown;
        lastDraw = now;
        sim.changed = false;
        wiped = false;
        const vis = shown.length ? 'visible' : 'hidden';
        if (canvas.style.visibility !== vis) canvas.style.visibility = vis;
      }
      need = fading || surfaces.some((s) => s.ready && s.stale && s.r.y + s.r.h > by && s.r.y < by + bh);
      state.T = sim.T;
      state.drops = sim.drops.length;
      state.running = sim.drops.filter((d) => d.run).length;
      state.panes = shown.length;
      state.canvas = [cw, ch];
      state.scale = scale;
      state.band = [bx, by, bw, bh];
      state.tier = tier;
      state.k = k;
      state.mode = still ? 'still' : held || frozen ? 'held' : 'live';
    }
    // live: keep stepping; still or held: only when the viewport nears the band's edge (on scroll), a wipe, a
    // photograph's water coming in or a copied photograph waiting to be drawn
    if (live || need || waiting || sim.changed) raf = requestAnimationFrame(frame);
  };
  const onScroll = () => poke();
  const onResize = () => {
    dirty = true;
    poke();
  };
  const onLoad = () => {
    dirty = true;
    wake();
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onResize, { passive: true });
  addEventListener('load', onLoad);
  // running only while a wet photograph is on screen
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      const s = surfaces.find((o) => o.el === e.target);
      if (s) s.vis = e.isIntersecting;
    }
    const was = visible;
    visible = surfaces.some((s) => s.vis);
    if (visible && !was) {
      lastStep = 0;
      wake();
    } else if (!visible && was) {
      cancelAnimationFrame(raf);
      raf = 0;
      last = null;
      canvas.style.visibility = 'hidden';
      bandKey = '';
      // (switched off while the water was still fading: it has gone with the photographs)
      if (!enabled && offAt >= 0) dry();
    }
  });
  for (const s of surfaces) io.observe(s.el);
  // the layout: the host's size, and anything above it that moves it (the page's height changes with it)
  const ro = new ResizeObserver(() => {
    dirty = true;
    wake();
  });
  ro.observe(host);
  ro.observe(document.documentElement);
  const modeChange = () => {
    still = dmode === 'still' || reduce.matches || phone.matches;
    if (still) {
      // the composed state again, as each photograph is next drawn
      sim.drops = [];
      sim.field.clr.fill(1e9);
      for (const s of surfaces) s.inAt = -1;
    }
    dirty = true;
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
    bandKey = '';
    wake();
  });

  /** ?rain=wiped: a wipe across a pane, darg seconds ago: a hand's arc from above its right side, down into it
   *  and across its middle */
  function pinWipe(p: Pane) {
    const ago = Number.isFinite(Number(darg)) && darg ? Number(darg) : 0.6;
    const T = sim.T;
    sim.T = T - ago;
    const { x, y, w, h } = p;
    const at = (t: number) => ({ x: x + w * (0.85 - 0.6 * t), y: y - 60 + (h * 0.55 + 60) * Math.sin((t * Math.PI) / 2) });
    let a = at(0);
    for (let i = 1; i <= 40; i++) {
      const b = at(i / 40);
      sim.wipe(a.x, a.y, b.x, b.y);
      a = b;
    }
    sim.T = T;
    for (const d of sim.drops) if (d.aTo === 0) d.dead = true;
    sim.drops = sim.drops.filter((d) => !d.dead);
  }

  if (debug !== null) Object.assign(window, { __rain: state, __rainSim: sim });

  return {
    state,
    refresh() {
      dirty = true;
      wake();
    },
    setEnabled(on: boolean) {
      if (on === enabled) return;
      enabled = on;
      last = null;
      if (!on) {
        // fade what is on screen; with nothing drawn (or under reduced motion) it is simply gone
        if (visible && !lost && !reduce.matches && canvas.style.visibility === 'visible' && lastShown.length) {
          offAt = performance.now();
          poke();
        } else dry();
        return;
      }
      offAt = -1;
      // as a photograph first gets it: wetted afresh when next drawn, its water coming in over IN_MS
      sim.drops = [];
      sim.field.clr.fill(1e9);
      for (const s of surfaces) s.inAt = -1;
      bandKey = '';
      lastStep = 0;
      dirty = true;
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
      removeEventListener('resize', onResize);
      removeEventListener('load', onLoad);
      reduce.removeEventListener('change', modeChange);
      phone.removeEventListener('change', modeChange);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      state.mode = 'off';
    },
  };
}
