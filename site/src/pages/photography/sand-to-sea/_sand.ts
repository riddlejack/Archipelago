// The desert's living ground: sand that drifts on the wind behind the desert and Atlas photographs, takes a furrow
// from the pointer, and grows its first tufts on the way over the Atlas. Mounted by _Sand.astro.
//
// One WebGL canvas, anchored to the page in the room (beside the ground layer, under the rail and the column, so it is
// never over a photograph or a word) and moved to where the window is; it is drawn only where sand shows: every frame
// the window's ground is cut into the boxes the photographs leave (scissor), so a screen of photographs costs the
// rail's strip and the gutters. It draws light and shade over the room's own ground (_sand-glsl.ts), so the colour
// at every height is still _ground.ts's and the canvas is transparent wherever the sand's strength is nought:
//   the desert   from the night sky's horizon (the drawn dunes hand the ground over there) to the dune scene's lead,
//                where the ground pales to the photograph's sky and the ripples go with it;
//   the Atlas    from where the dune scene begins to dim (nothing is drawn while the scene is whole) to the greening's
//                top, where the ripples lie down as the greening's own come up (the same train of crests: the
//                ripples are laid out in the greening's frame).
// The wind is the record's (_sand-record.ts: modelled, 4 pm GMT on 3 April 2025 at the dunes): the veil travels the way
// it blew with north up, the gusts run faster by the record's gust over its mean.
// The furrow: the pointer's path is kept as a map of depth (half a texel per CSS px, anchored to the page, moved by
// whole texels as the page scrolls) that the clock takes down in FURROW.life seconds; a press leaves a dimple.
// The tufts: the greening's own blades (its BAKE_VS/FS, a smaller tile), at the cover the Atlas pass's greenness from
// orbit gives (GREENING's 0.22 through the greening's coverOf; GROW is the level that measured that cover here).
// Pixel ratio: one canvas pixel per CSS pixel at 2000 x 1200 (2.5 megapixels at most; sharper in smaller windows, up
// to 1.5): the ripples are 21 px crest to crest and soft, and the canvas is a wash over a painted ground.
// Reduced motion, phones and the governor's last tier: still sand (no veil, no furrow). Nothing is drawn while no
// sand is in the window or the page is hidden.
// Debug: ?sand=off, ?sandt=<s> pins the clock, ?sandpx=<ratio>, ?sanddebug=<n> (7 the cover mask, 8 the strength,
// 3 no veil, 4 no grass, 9 the veil and the gusts), ?sandgrow=<level>, ?sanddemo=0 (no furrow of its own), ?tier=<0..4>.
import { governor } from '../../../components/room/governor';
import { BAKE_FS, BAKE_SEG, BAKE_VS } from '../../lab/_sand-to-sea-greening-glsl';
import { FOOT_VH } from './_night-sky-field';
import { FADE_FROM, GROUND_FROM, LEAD, TAIL } from './_dunes-field';
import { FURROW, FUR_STAMP_FS, FUR_STEP_FS, FUR_VS, SAND_GRASS, sandFragmentShader } from './_sand-glsl';
import { SAND_WIND, windOnPage } from './_sand-record';
import { deepAt, deepOn, desertPhotos, rowSpans } from './_desert-field';
import { railStick, type RailStick } from './_rail-stick';

/** The growth level that gives the Atlas pass's cover (coverOf(0.22) = 0.175 of the open ground), measured on the
 *  drawn frames with ?sanddebug=7 (window.__sand.cover()). */
const GROW = 0.87;
const MARGIN = 0.06;
const MAX_PX = 2.5e6;
/** In the desert's stretch (above the dune scene) the canvas may hold more: its ripples are DSC_5106's, 12 device px
 *  crest to crest on the laptop, and want a canvas pixel to every 1.33 device px or better (site-6bh). The desert's
 *  shader has no grass; the pinned dune scene covers the window where the size changes, so the change is never seen. */
const MAX_PX_DESERT = 6.2e6;
const FUR_CELL = 2;
const TIERS = [
  { scale: 1, fps: 0 },
  { scale: 0.85, fps: 0 },
  { scale: 0.7, fps: 0 },
  { scale: 0.7, fps: 30 },
  { scale: 0.7, fps: 0 },
];

// the greening's noise, bit for bit (lab/_sand-to-sea-greening.ts bakeNoise): the ripples are laid out on it
const NOISE = 512;
function* bakeNoise(out: Float32Array): Generator<void, void, void> {
  let s = 0x9e3779b9;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const N = NOISE, a = new Float32Array(N * N), b = new Float32Array(N * N);
  const R = 6, sig = 2.0, ker: number[] = [];
  for (let k = -R; k <= R; k++) ker.push(Math.exp(-(k * k) / (2 * sig * sig)));
  const ks = ker.reduce((x, y) => x + y, 0);
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < N * N; i++) a[i] = rnd();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0;
      for (let k = -R; k <= R; k++) v += a[y * N + ((x + k + N) % N)] * ker[k + R];
      b[y * N + x] = v / ks;
    }
    yield;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0;
      for (let k = -R; k <= R; k++) v += b[((y + k + N) % N) * N + x] * ker[k + R];
      a[y * N + x] = v / ks;
    }
    let m = 0, m2 = 0;
    for (let i = 0; i < N * N; i++) { m += a[i]; m2 += a[i] * a[i]; }
    m /= N * N;
    const sd = Math.sqrt(m2 / (N * N) - m * m);
    for (let i = 0; i < N * N; i++) out[i * 4 + c] = Math.min(1, Math.max(0, 0.5 + ((a[i] - m) / sd) * 0.17));
    yield;
  }
}

interface Box { x0: number; y0: number; x1: number; y1: number }

const qs = new URLSearchParams(location.search);
/** the room's sand beside the photographs is yellow (_ground.ts: ?sidesand=honey, the default, or gold), not pale */
const SIDE_YELLOW = qs.get('sidesand') !== 'pale';
const room = document.querySelector<HTMLElement>('.room[data-room="sand-to-sea"]');
const morocco = room?.querySelector<HTMLElement>('section#morocco') ?? null;

if (room && morocco && qs.get('sand') !== 'off') mount(room, morocco);

function mount(room: HTMLElement, morocco: HTMLElement) {
  const dbg = {
    t: qs.get('sandt') != null ? parseFloat(qs.get('sandt')!) : null,
    px: parseFloat(qs.get('sandpx') || '0'),
    debug: parseFloat(qs.get('sanddebug') || '0'),
    grow: parseFloat(qs.get('sandgrow') || '0') || GROW,
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.className = 'sts-sand';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;top:0;left:0;z-index:0;display:block;pointer-events:none;will-change:transform;visibility:hidden';
  canvas.width = canvas.height = 1;
  const glx = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!glx) return; // no WebGL: the room's own ground
  const gl: WebGL2RenderingContext = glx;
  const ground = room.querySelector('.sts-ground');
  if (ground) ground.after(canvas);
  else (room.querySelector('.room-rise') ?? room.firstElementChild)?.after(canvas);

  const gov = governor();
  let tier = gov.tier;
  let dead = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; canvas.style.visibility = 'hidden'; });

  // ---- programs
  const compile = (vsSrc: string, fsSrc: string) => {
    const vs = gl.createShader(gl.VERTEX_SHADER)!;
    gl.shaderSource(vs, vsSrc);
    gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(fs);
    const pr = gl.createProgram()!;
    gl.attachShader(pr, vs);
    gl.attachShader(pr, fs);
    gl.bindAttribLocation(pr, 0, 'aPos');
    gl.linkProgram(pr);
    return { pr, vs, fs };
  };
  const main = compile(FUR_VS, sandFragmentShader());
  const step = compile(FUR_VS, FUR_STEP_FS);
  const stamp = compile(FUR_VS, FUR_STAMP_FS);
  const bakeP = compile(BAKE_VS, BAKE_FS);
  let linked: boolean | null = null;
  const checkLinked = () => {
    if (linked !== null) return linked;
    linked = true;
    for (const p of [main, step, stamp, bakeP]) {
      if (!gl.getProgramParameter(p.pr, gl.LINK_STATUS)) {
        linked = false;
        console.error('sand: shader', gl.getProgramInfoLog(p.pr), gl.getShaderInfoLog(p.fs), gl.getShaderInfoLog(p.vs));
      }
    }
    if (!linked) canvas.style.visibility = 'hidden';
    return linked;
  };
  const locs = new Map<string, WebGLUniformLocation | null>();
  const U = (p: WebGLProgram, n: string) => {
    const k = `${p === main.pr ? 'm' : p === step.pr ? 's' : p === stamp.pr ? 't' : 'b'}:${n}`;
    if (!locs.has(k)) locs.set(k, gl.getUniformLocation(p, n));
    return locs.get(k)!;
  };
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // ---- the noise (on idle time; the first frame that needs it finishes it)
  const noiseData = new Float32Array(NOISE * NOISE * 4);
  let bake: Generator<void, void, void> | null = bakeNoise(noiseData);
  let noiseTex: WebGLTexture | null = null;
  const finishNoise = (until: number) => {
    while (bake) {
      if (bake.next().done) bake = null;
      else if (performance.now() > until) return false;
    }
    if (!noiseTex) {
      noiseTex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, noiseTex);
      const bytes = Uint8Array.from(noiseData, (v) => Math.round(v * 255));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, NOISE, NOISE, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      // the dawn's near dune draws the desert's ripples on the same noise (_night-sky.ts), so its lines run on into
      // the ground's at the horizon
      (window as unknown as { __stsNoise?: Uint8Array }).__stsNoise = bytes;
      window.dispatchEvent(new Event('sts-noise'));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    }
    return true;
  };

  // ---- the grass tile (the greening's blades, a smaller tile), baked on idle time in chunks
  const TN = SAND_GRASS.tile * SAND_GRASS.tx;
  const CHUNKS = Math.ceil(SAND_GRASS.blades / SAND_GRASS.chunk);
  let grassA: WebGLTexture | null = null, grassB: WebGLTexture | null = null, grassStep = 0;
  let bakeFb: WebGLFramebuffer | null = null, bakeDepth: WebGLRenderbuffer | null = null;
  const bakeTex = () => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, Math.log2(TN) + 1, gl.RGBA8, TN, TN);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return t;
  };
  const bakeChunk = () => {
    if (grassStep >= 2 * CHUNKS) return true;
    const pass = grassStep < CHUNKS ? 0 : 1, chunk = grassStep % CHUNKS;
    if (!bakeFb) {
      grassA = bakeTex();
      grassB = bakeTex();
      bakeFb = gl.createFramebuffer()!;
      bakeDepth = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, bakeDepth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, TN, TN);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, bakeFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pass ? grassB : grassA, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, bakeDepth);
    gl.viewport(0, 0, TN, TN);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    if (chunk === 0) {
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.useProgram(bakeP.pr);
    gl.uniform1f(U(bakeP.pr, 'uN'), TN);
    gl.uniform1f(U(bakeP.pr, 'uTx'), SAND_GRASS.tx);
    gl.uniform1i(U(bakeP.pr, 'uNC'), SAND_GRASS.clumped);
    gl.uniform1i(U(bakeP.pr, 'uBase'), chunk * SAND_GRASS.chunk);
    gl.uniform1i(U(bakeP.pr, 'uPass'), pass);
    const n = Math.min(SAND_GRASS.chunk, SAND_GRASS.blades - chunk * SAND_GRASS.chunk);
    gl.disableVertexAttribArray(0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (BAKE_SEG + 1), n * 9);
    gl.enableVertexAttribArray(0);
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    grassStep++;
    if (chunk === CHUNKS - 1) {
      gl.bindTexture(gl.TEXTURE_2D, pass ? grassB : grassA);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    if (grassStep >= 2 * CHUNKS) {
      gl.deleteFramebuffer(bakeFb);
      gl.deleteRenderbuffer(bakeDepth);
      return true;
    }
    return false;
  };
  const finishGrass = () => { while (!bakeChunk()); };
  type Idle = (f: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number;
  const ric: Idle = (window as unknown as { requestIdleCallback?: Idle }).requestIdleCallback?.bind(window) ?? ((f) => window.setTimeout(() => f({ timeRemaining: () => 6 }), 1));
  const pump = () => {
    if (dead) return;
    if (bake) ric((d) => { finishNoise(performance.now() + Math.max(3, Math.min(10, d.timeRemaining()))); pump(); }, { timeout: 400 });
    else if (grassStep < 2 * CHUNKS) ric(() => { if (!dead && checkLinked()) bakeChunk(); pump(); }, { timeout: 600 });
  };
  pump();

  // ---- the layout: measured on layout changes only, never on scroll
  let W = 1, VH = 1, CH = 1, roomTop = 0, scale = 1;
  let A: [number, number, number, number] = [0, 0, 0, 0];
  let B: [number, number, number, number] = [0, 0, 0, 0];
  let GR: [number, number, number, number] = [0, 0, 0, 0];
  let ripY = 0;
  let horizonY = 0;
  let spans: [number, number][] = [];
  const fineA = deepOn();
  let photos: Box[] = [];
  let pageCalm: Box[] = [];
  let railCalm: { box: Box; sticky: boolean }[] = [];
  // (the sticky rail's boxes are where its words stood at the layout; this moves them to where they are: _rail-stick.ts)
  let railAt: RailStick = () => 0;
  let call: { box: Box; natTop: number; stick: number; max: number; right: number } | null = null;
  /** how far the sand's words have travelled down their gap at this scroll position (px) */
  const callShift = (y: number) => (call ? Math.min(call.max, Math.max(0, y + call.stick - call.natTop)) : 0);
  let desk = true;
  /** the window is in the desert's stretch (above the middle of the dune scene) */
  let inDesert = true;
  const isStill = () => reduced || !desk || tier >= 4;
  const size = () => {
    const cap = fineA && inDesert ? MAX_PX_DESERT : MAX_PX;
    const base = dbg.px > 0 ? dbg.px : Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(cap / (W * CH)));
    scale = base * (dbg.px > 0 ? 1 : TIERS[Math.min(4, Math.max(0, tier))].scale);
    const cw = Math.max(1, Math.round(W * scale)), ch = Math.max(1, Math.round(CH * scale));
    canvas.style.width = `${W}px`;
    canvas.style.height = `${CH}px`;
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    scale = cw / W;
  };
  const measure = () => {
    const Y = window.scrollY;
    const doc = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { x0: r.left, y0: r.top + Y, x1: r.right, y1: r.bottom + Y };
    };
    const text = (el: Element): Box => {
      const rg = document.createRange();
      rg.selectNodeContents(el);
      const r = rg.getBoundingClientRect();
      return { x0: r.left, y0: r.top + Y, x1: r.right, y1: r.bottom + Y };
    };
    desk = window.matchMedia('(min-width: 960px)').matches;
    W = document.documentElement.clientWidth;
    VH = window.innerHeight;
    CH = Math.round(VH * (1 + 2 * MARGIN));
    roomTop = doc(room).y0;
    const mo = doc(morocco);
    const dunes = room.querySelector('[data-sts-slot="dunes"]');
    const du = dunes ? doc(dunes) : null;
    const mall = room.querySelector('section#mallorca');
    const greenGap = mall?.previousElementSibling?.matches('.ground-gap') ? mall.previousElementSibling : null;
    const gTop = greenGap ? doc(greenGap).y0 : mo.y1;
    const horizon = mo.y0 - FOOT_VH * VH;
    const dTop = du ? du.y0 : mo.y1;
    const dBot = du ? du.y1 : mo.y1;
    // the desert: up from the horizon under the drawn dunes, gone as the ground pales to the dune scene's sky
    // (the ground turns to the sky tone from GROUND_FROM to the scene's track's top, at LEAD, beside DSC_5106)
    // (with the desert's own ripples the sand is whole from just under the horizon, where the dawn's near dune hands
    // its ripples over (_night-sky.ts DUNE_FS draws the same field and fades out from 16 to 48 px under the horizon):
    // it came up over a quarter screen, so the ground under the dune's foot read as a band with no lines, November 6)
    A = fineA
      ? [horizon - 2, horizon + 30, dTop + (GROUND_FROM - 0.04) * VH, dTop + (LEAD - 0.01) * VH]
      : [horizon + 12, horizon + 12 + 0.24 * VH, dTop + (GROUND_FROM - 0.04) * VH, dTop + (LEAD - 0.01) * VH];
    // the Atlas: from where the dune scene begins to dim, to the greening's top
    // (whole to the greening's top and a little under it, where the greening's own canvas covers it: one train of crests)
    B = du ? [dBot - FADE_FROM * VH, dBot - (FADE_FROM - 0.24) * VH, gTop + 0.05 * VH, gTop + 0.1 * VH] : [0, 0, 0, 0];
    ripY = gTop;
    const atlas = morocco.querySelector(':scope > .visit__label--sub');
    const aTop = atlas ? doc(atlas).y0 : dBot;
    // the tufts: the first under the foot of the dune scene's track (TAIL under the slot's foot: the last of the page the
    // pinned scene stands over while it dims, so no tuft is ever seen through it), at the Atlas's cover
    // from about a third of the way down, thinning out before the greening's dry sand (the greening begins without grass)
    const span = Math.max(1, gTop - aTop);
    GR = [dBot + TAIL * VH, aTop + 0.42 * span, gTop - 0.75 * VH, gTop - 0.3 * VH];
    // (a photograph that has not arrived yet stands 28 px low until it does, by a transform: Room.astro's
    // [data-arrive]; its box is taken where it will stand, or a strip of bare ground is left under every row)
    photos = desertPhotos(morocco);
    // the desert's deep sand: by its distance from the rows of photographs (_desert-field.ts, as the ground has it)
    spans = rowSpans(photos);
    horizonY = horizon;
    pageCalm = [...morocco.querySelectorAll(':scope > .visit__label')].map(text).filter((b) => b.y1 > b.y0);
    // the sand's own words: they stay in the window while their gap passes (sticky, _Sand.astro), so their calm goes
    // with them: their text's box where it stands unstuck, and how far it may travel
    call = null;
    const callIn = morocco.querySelector<HTMLElement>('[data-sts-sand-in]');
    const cont = callIn?.parentElement;
    if (callIn && cont) {
      const cs = getComputedStyle(callIn);
      const cr = cont.getBoundingClientRect(), ir = callIn.getBoundingClientRect();
      const mt = parseFloat(cs.marginTop) || 0;
      const sticky = cs.position === 'sticky';
      const natTop = sticky ? cr.top + Y + mt : ir.top + Y;
      const now = ir.top + Y - natTop;
      // (the lines' own extent: the union of the text nodes' line boxes, not the blocks')
      const tb: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      const tw = document.createTreeWalker(callIn, NodeFilter.SHOW_TEXT);
      const rg = document.createRange();
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (!n.nodeValue?.trim()) continue;
        rg.selectNodeContents(n);
        for (const r of rg.getClientRects()) {
          if (r.width < 1) continue;
          tb.x0 = Math.min(tb.x0, r.left); tb.x1 = Math.max(tb.x1, r.right);
          tb.y0 = Math.min(tb.y0, r.top + Y); tb.y1 = Math.max(tb.y1, r.bottom + Y);
        }
      }
      if (tb.y1 > tb.y0)
        call = {
          box: { x0: tb.x0, y0: tb.y0 - now, x1: tb.x1, y1: tb.y1 - now },
          natTop,
          stick: sticky ? parseFloat(cs.top) || 0 : 0,
          max: sticky ? Math.max(0, cr.height - mt - ir.height) : 0,
          right: mo.x1 - 24,
        };
    }
    railCalm = [...room.querySelectorAll<HTMLElement>('.rail .rail__out, .rail .rail__title, .rail .rail__now, .rail [data-sts-ink]')]
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { box: desk ? { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom } : doc(el), sticky: desk };
      })
      .filter((c) => c.box.y1 - c.box.y0 > 1);
    railAt = desk ? railStick(room) : () => 0;
    size();
  };

  // ---- the furrow's map
  let FW = 1, FH = 1;
  let furTex: [WebGLTexture, WebGLTexture] | null = null;
  let furFb: [WebGLFramebuffer, WebGLFramebuffer] | null = null;
  let furCur = 0, furTop = 0, furUntil = 0, furDecAcc = 0, furLast = 0;
  const strokes: { ax: number; ay: number; bx: number; by: number; kind: number }[] = [];
  const furAlloc = () => {
    const fw = Math.ceil(W / FUR_CELL), fh = Math.ceil(CH / FUR_CELL) + 2;
    if (furTex && fw === FW && fh === FH) return;
    FW = fw;
    FH = fh;
    if (furTex) { furTex.forEach((t) => gl.deleteTexture(t)); furFb!.forEach((f) => gl.deleteFramebuffer(f)); }
    const mk = () => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, FW, FH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const f = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.clearColor(0, 0, 0, 0);
      gl.disable(gl.SCISSOR_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return [t, f] as const;
    };
    const a = mk(), b = mk();
    furTex = [a[0], b[0]];
    furFb = [a[1], b[1]];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    furUntil = 0;
  };
  /** the map a step on: moved to the window's place, taken down by the clock, the new strokes pressed in */
  const furStep = (now: number, pan: number) => {
    const alive = now < furUntil;
    if (!alive && !strokes.length) return false;
    furAlloc();
    const top = Math.floor(pan / FUR_CELL) * FUR_CELL - FUR_CELL;
    if (!alive) {
      // a fresh map
      for (const f of furFb!) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
      furTop = top;
      furLast = now;
      furDecAcc = 0;
    }
    const shift = (top - furTop) / FUR_CELL;
    furTop = top;
    // the clock: one level of 255 every life / 255 seconds
    furDecAcc += Math.min(0.25, (now - furLast) / 1000) / (FURROW.life / 255);
    furLast = now;
    const levels = Math.floor(furDecAcc);
    furDecAcc -= levels;
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, FW, FH);
    if (shift !== 0 || levels > 0) {
      const dst = 1 - furCur;
      gl.bindFramebuffer(gl.FRAMEBUFFER, furFb![dst]);
      gl.useProgram(step.pr);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, furTex![furCur]);
      gl.uniform1i(U(step.pr, 'uOld'), 0);
      gl.uniform2i(U(step.pr, 'uShift'), 0, shift);
      gl.uniform1f(U(step.pr, 'uDec'), levels / 255);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      furCur = dst;
    }
    if (strokes.length) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, furFb![furCur]);
      gl.useProgram(stamp.pr);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.enable(gl.SCISSOR_TEST);
      gl.uniform1f(U(stamp.pr, 'uCell'), FUR_CELL);
      for (const s of strokes) {
        const R = s.kind ? FURROW.dimple : FURROW.r;
        const ay = s.ay - furTop, by = s.by - furTop;
        const x0 = Math.floor((Math.min(s.ax, s.bx) - R) / FUR_CELL) - 1, x1 = Math.ceil((Math.max(s.ax, s.bx) + R) / FUR_CELL) + 1;
        const y0 = Math.floor((Math.min(ay, by) - R) / FUR_CELL) - 1, y1 = Math.ceil((Math.max(ay, by) + R) / FUR_CELL) + 1;
        const sx = Math.max(0, x0), sy = Math.max(0, y0), ex = Math.min(FW, x1), ey = Math.min(FH, y1);
        if (ex <= sx || ey <= sy) continue;
        gl.scissor(sx, sy, ex - sx, ey - sy);
        gl.uniform4f(U(stamp.pr, 'uSeg'), s.ax, ay, s.bx, by);
        gl.uniform1f(U(stamp.pr, 'uR'), R);
        gl.uniform1f(U(stamp.pr, 'uKind'), s.kind);
        gl.uniform1f(U(stamp.pr, 'uK'), 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.disable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.disable(gl.SCISSOR_TEST);
      strokes.length = 0;
      furUntil = now + (FURROW.life + 0.3) * 1000;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  };

  // ---- the pointer: a furrow where it moves over the sand (never over a photograph, a link or a control)
  const BLOCK = '.photo__frame, figcaption, [data-room-photo], a, button, summary, input, select, textarea, video, dialog, .sts-dunes__stage, .sts-dunes__words';
  let lastPt: { x: number; y: number; at: number } | null = null;
  let ptr = { x: 0, y: 0, k: 0, at: 0, on: false };
  const onSand = (y: number) => (y > A[0] && y < A[3]) || (y > B[0] && y < B[3]);
  const overSand = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || isStill() || dead) return null;
    const tg = e.target as Element | null;
    if (!tg || !room.contains(tg) || tg.closest?.(BLOCK)) return null;
    const y = e.clientY + window.scrollY;
    return onSand(y) ? { x: e.clientX, y } : null;
  };
  const onMove = (e: PointerEvent) => {
    if (!e.isTrusted) return; // (the dune scene hands the window's moves on to its own canvas: those are not the pointer)
    const pt = overSand(e);
    const now = performance.now();
    if (!pt) { lastPt = null; ptr.on = false; return; }
    ptr = { x: pt.x, y: pt.y, k: ptr.k, at: now, on: true };
    if (lastPt && now - lastPt.at < 900 && Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y) < 420) {
      if (Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y) < 2) return;
      if (strokes.length < 96) strokes.push({ ax: lastPt.x, ay: lastPt.y, bx: pt.x, by: pt.y, kind: 0 });
    }
    // (the first touch of the sand, as when the pointer crosses a gutter: a mark where it lands)
    else if (strokes.length < 96) strokes.push({ ax: pt.x, ay: pt.y, bx: pt.x, by: pt.y, kind: 0 });
    lastPt = { ...pt, at: now };
    kick();
  };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isTrusted) return;
    const pt = overSand(e);
    if (!pt) return;
    strokes.push({ ax: pt.x, ay: pt.y, bx: pt.x, by: pt.y, kind: 1 });
    kick();
  };
  // The pointer does nothing to the sand (Jack, October 5: a toy without purpose that made the dunes look like Zen-garden sand).
  // The furrow's code stays for a later breeze; to bring the drawing back, listen again:
  //   window.addEventListener('pointermove', onMove, { passive: true });
  //   window.addEventListener('pointerdown', onDown, { passive: true });
  void onMove; void onDown;
  document.documentElement.addEventListener('pointerleave', () => { lastPt = null; ptr.on = false; });

  // ---- the sand shows what to do: each time its words come into the window a furrow draws itself beside them, once
  // (the pointer's own strokes, pressed by the clock instead; it fills as any furrow does). ?sanddemo=0: none.
  const DEMO_S = 1.5;
  const demo = { armed: qs.get('sanddemo') !== '0', at: -1, u: 0 };
  const demoPt = (u: number): [number, number] => {
    const c = call!;
    const x0 = Math.max(c.box.x1 + 70, c.box.x0 + 0.5 * (c.right - c.box.x0)), x1 = c.right - 0.05 * (c.right - c.box.x0);
    const e = u * u * (3 - 2 * u);
    return [x0 + (x1 - x0) * e, c.natTop + 0.3 * VH + 0.05 * VH * Math.sin(e * Math.PI * 2.3 + 0.4) - 0.04 * VH * e];
  };
  const demoStep = (now: number, y: number, still: boolean) => {
    if (!call || still || qs.get('sanddemo') === '0') return;
    const c = call;
    if (y < c.natTop - 1.15 * VH || y > c.natTop + c.max + 0.75 * VH) { demo.armed = true; demo.at = -1; return; }
    const drawing = lastPt !== null && now - lastPt.at < 1500;
    if (drawing) { demo.armed = false; demo.at = -1; return; }
    // (its line lies 0.3 of a screen under the words' first place: begun once that is well inside the window)
    if (demo.armed && demo.at < 0 && y > c.natTop - 0.55 * VH && y < c.natTop + 0.12 * VH && c.right - c.box.x1 > 260) { demo.armed = false; demo.at = now; demo.u = 0; }
    if (demo.at < 0) return;
    const u1 = Math.min(1, (now - demo.at) / (DEMO_S * 1000));
    const n = Math.max(1, Math.ceil((u1 - demo.u) * 60));
    for (let i = 1; i <= n && strokes.length < 96; i++) {
      const a = demoPt(demo.u + ((u1 - demo.u) * (i - 1)) / n), b = demoPt(demo.u + ((u1 - demo.u) * i) / n);
      strokes.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], kind: 0 });
    }
    demo.u = u1;
    if (u1 >= 1) demo.at = -1;
  };

  // ---- the frame
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let query: WebGLQuery | null = null;
  let gpuMs = 0, jsMs = 0, drawn = 0, boxes = 0;
  let t = dbg.t ?? 20;
  let raf = 0, last = 0, lastDraw = 0, lastKey = '', lastTy = NaN, shown = false;
  const calmData = new Float32Array(48);
  const deepData = new Float32Array(33);
  const rects: number[] = [];

  /** the window's open ground: the canvas's rows from y0 to y1 (page px) less the photographs, as boxes */
  const openGround = (y0: number, y1: number) => {
    rects.length = 0;
    const ph = photos.filter((b) => b.y1 > y0 && b.y0 < y1);
    const ys = [y0, y1];
    for (const b of ph) { if (b.y0 + 1 > y0 && b.y0 + 1 < y1) ys.push(b.y0 + 1); if (b.y1 - 1 > y0 && b.y1 - 1 < y1) ys.push(b.y1 - 1); }
    ys.sort((a, b) => a - b);
    for (let i = 0; i + 1 < ys.length; i++) {
      const ya = ys[i], yb = ys[i + 1];
      if (yb - ya < 0.01) continue;
      const row = ph.filter((b) => b.y0 + 1 <= ya && b.y1 - 1 >= yb).sort((a, b) => a.x0 - b.x0);
      let x = 0;
      for (const b of row) {
        if (b.x0 + 1 > x) rects.push(x, ya, b.x0 + 1, yb);
        x = Math.max(x, b.x1 - 1);
      }
      if (x < W) rects.push(x, ya, W, yb);
    }
  };

  const render = (clock: number, pan: number, now: number, still: boolean) => {
    const t0 = performance.now();
    const fur = still ? false : furStep(now, pan);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const p = main.pr;
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    gl.uniform1i(U(p, 'uNoise'), 0);
    const grass = grassStep >= 2 * CHUNKS;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, grass ? grassA : noiseTex);
    gl.uniform1i(U(p, 'uBladeA'), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, grass ? grassB : noiseTex);
    gl.uniform1i(U(p, 'uBladeB'), 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, fur && furTex ? furTex[furCur] : noiseTex);
    gl.uniform1i(U(p, 'uFur'), 3);
    gl.uniform1f(U(p, 'uFurOn'), fur ? 1 : 0);
    gl.uniform4f(U(p, 'uFurBox'), furTop, FUR_CELL, FW, FH);
    gl.uniform1f(U(p, 'uGrassOn'), grass ? 1 : 0);
    gl.uniform1f(U(p, 'uBladeLod'), Math.max(0, Math.log2(SAND_GRASS.tx / scale) - 0.25));
    gl.uniform2f(U(p, 'uRes'), canvas.width, canvas.height);
    gl.uniform1f(U(p, 'uScale'), scale);
    gl.uniform1f(U(p, 'uPan'), pan);
    gl.uniform1f(U(p, 'uVH'), VH);
    gl.uniform1f(U(p, 'uT'), clock);
    const w = windOnPage();
    gl.uniform2f(U(p, 'uWind'), w[0], w[1]);
    gl.uniform1f(U(p, 'uGust'), SAND_WIND.gustMph / Math.max(1, SAND_WIND.mph));
    gl.uniform1f(U(p, 'uVeil'), still ? 0 : 1);
    gl.uniform1f(U(p, 'uRipY'), ripY);
    gl.uniform4f(U(p, 'uA'), A[0], A[1], A[2], A[3]);
    gl.uniform4f(U(p, 'uB'), B[0], B[1], B[2], B[3]);
    gl.uniform4f(U(p, 'uGrass'), GR[0], GR[1], GR[2], GR[3]);
    gl.uniform1f(U(p, 'uGrow'), dbg.grow);
    gl.uniform1f(U(p, 'uDebug'), dbg.debug);
    gl.uniform1f(U(p, 'uFineA'), fineA ? 1 : 0);
    gl.uniform1f(U(p, 'uSide'), SIDE_YELLOW ? 1 : 0);
    gl.uniform1f(U(p, 'uHorizon'), horizonY);
    for (let i = 0; i <= 32; i++) deepData[i] = fineA ? deepAt(pan + (i / 32) * CH, spans, horizonY, A[3], VH) : 0;
    gl.uniform1fv(U(p, 'uDeepW[0]'), deepData);
    // text on the sand, in this window
    let n = 0;
    const put = (b: Box) => {
      if (n >= 12 || b.y1 < pan - 60 || b.y0 > pan + CH + 60) return;
      calmData.set([b.x0, b.y0, b.x1, b.y1], n * 4);
      n++;
    };
    if (dbg.debug !== 7) {
      const rs = scrollNow + railAt(scrollNow);
      for (const c of railCalm) put(c.sticky ? { x0: c.box.x0, y0: c.box.y0 + rs, x1: c.box.x1, y1: c.box.y1 + rs } : c.box);
      for (const b of pageCalm) put(b);
      if (call) { const sh = callShift(scrollNow); put({ x0: call.box.x0, y0: call.box.y0 + sh, x1: call.box.x1, y1: call.box.y1 + sh }); }
    }
    gl.uniform4fv(U(p, 'uCalm[0]'), calmData);
    gl.uniform1i(U(p, 'uCalmN'), n);
    const pk = ptr.k;
    gl.uniform3f(U(p, 'uPtr'), ptr.x, ptr.y, pk);
    // the open ground, box by box
    const y0 = Math.max(pan, Math.min(A[0], B[0] || A[0])), y1 = Math.min(pan + CH, Math.max(A[3], B[3]));
    openGround(y0, y1);
    gl.enable(gl.SCISSOR_TEST);
    boxes = rects.length / 4;
    for (let i = 0; i < rects.length; i += 4) {
      // (sand in the gap between the two stretches is nought: skip a box wholly inside it)
      if (rects[i + 1] >= A[3] && rects[i + 3] <= B[0]) continue;
      const sx = Math.floor(rects[i] * scale), ex = Math.ceil(rects[i + 2] * scale);
      const syT = Math.floor((rects[i + 1] - pan) * scale), eyT = Math.ceil((rects[i + 3] - pan) * scale);
      gl.scissor(sx, canvas.height - eyT, Math.max(0, ex - sx), Math.max(0, eyT - syT));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.SCISSOR_TEST);
    drawn++;
    jsMs = jsMs * 0.9 + (performance.now() - t0) * 0.1;
  };

  let scrollNow = 0;
  function frame(now: number) {
    raf = 0;
    if (dead || document.hidden) { last = 0; return; }
    if (!checkLinked()) return;
    scrollNow = window.scrollY;
    const top = scrollNow, bot = scrollNow + VH;
    const m = MARGIN * VH;
    const onScreen = (bot + m > A[0] && top - m < A[3]) || (bot + m > B[0] && top - m < B[3]);
    if (!onScreen) {
      if (shown) { shown = false; canvas.style.visibility = 'hidden'; }
      last = 0;
      lastKey = '';
      lastPt = null;
      return;
    }
    if (!finishNoise(Infinity)) return;
    const desertNow = top + 0.5 * VH < 0.5 * (A[3] + B[0]);
    if (desertNow !== inDesert) { inDesert = desertNow; size(); lastKey = ''; }
    // the grass is needed only where the tufts are
    if (grassStep < 2 * CHUNKS && bot + VH > GR[0] && top - VH < GR[3]) finishGrass();
    const still = isStill();
    demoStep(now, scrollNow, still);
    const pan = Math.round(Math.max(roomTop, scrollNow - m)) - roomTop;
    if (pan !== lastTy) { lastTy = pan; canvas.style.transform = `translate3d(0, ${pan}px, 0)`; }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    const running = !still && dbg.t == null;
    if (running) t += dt;
    if (running && gov.forced === null && dt < 0.1) gov.frame(dt * 1000, now);
    // the tufts' lean from the pointer: comes on as it moves, lets go when it leaves or rests
    const want = ptr.on && now - ptr.at < 1500 ? 1 : 0;
    ptr.k += (want - ptr.k) * Math.min(1, dt * (want ? 9 : 2.5));
    if (ptr.k < 0.004 && !want) ptr.k = 0;
    const fps = TIERS[Math.min(4, tier)].fps;
    const due = !fps || now - lastDraw >= 1000 / fps - 3;
    const key = `${pan}|${canvas.width}x${canvas.height}|${still}`;
    const live = running || (dbg.t != null && !still && (now < furUntil || strokes.length > 0 || ptr.k > 0 || demo.at >= 0));
    if (due && (live || key !== lastKey)) {
      if (timer && !query) { query = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, query!); }
      render(dbg.t ?? t, pan + roomTop, now, still);
      lastDraw = now;
      lastKey = key;
      if (timer && query) {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        const qq = query;
        const poll = () => {
          if (gl.getQueryParameter(qq, gl.QUERY_RESULT_AVAILABLE)) { gpuMs = gl.getQueryParameter(qq, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(qq); query = null; }
          else setTimeout(poll, 4);
        };
        setTimeout(poll, 4);
      }
    }
    if (!shown) { shown = true; canvas.style.visibility = 'visible'; }
    if (live || !due) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };

  measure();
  let rz = 0;
  const again = () => { clearTimeout(rz); rz = window.setTimeout(() => { measure(); lastKey = ''; kick(); }, 60); };
  if ('ResizeObserver' in window) new ResizeObserver(again).observe(room);
  window.addEventListener('resize', again);
  window.addEventListener('load', again);
  document.fonts?.ready.then(again);
  window.addEventListener('scroll', kick, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
  gov.onChange((tr) => { if (dead) return; tier = tr; size(); lastKey = ''; kick(); });
  kick();

  (window as unknown as { __sand: unknown }).__sand = {
    state: () => ({ t, tier, scale, size: [canvas.width, canvas.height], gpuMs, jsMs, drawn, boxes, shown, A, B, GR, ripY, grass: grassStep >= 2 * CHUNKS, fur: performance.now() < furUntil, wind: SAND_WIND, call, demo: { ...demo }, photos }),
    /** the furrow map's depth (0..1; the groove, or the dimple if deeper) at page points, as the next frame will draw it */
    furAt: (pts: [number, number][]) => {
      const now = performance.now();
      if (!furStep(now, (lastTy || 0) + roomTop) || !furFb) return pts.map(() => 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, furFb[furCur]);
      const px = new Uint8Array(4);
      const out = pts.map(([x, y]) => {
        const i = Math.floor(x / FUR_CELL), j = Math.floor((y - furTop) / FUR_CELL);
        if (i < 0 || j < 0 || i >= FW || j >= FH) return 0;
        gl.readPixels(i, j, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return Math.max(px[0], px[1]) / 255;
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return out;
    },
    /** the tufts' share of the open ground between two page heights (with ?sanddebug=7), from the frame as drawn */
    cover: (ya: number, yb: number) => {
      const pan = (lastTy || 0) + roomTop;
      const y0 = Math.max(0, Math.round((ya - pan) * scale)), y1 = Math.min(canvas.height, Math.round((yb - pan) * scale));
      render(dbg.t ?? t, pan, performance.now(), true);
      let g = 0, n = 0;
      openGround(Math.max(pan, ya), Math.min(pan + CH, yb));
      for (let i = 0; i < rects.length; i += 4) {
        const sx = Math.floor(rects[i] * scale), ex = Math.ceil(rects[i + 2] * scale);
        const sy = Math.max(y0, Math.floor((rects[i + 1] - pan) * scale)), ey = Math.min(y1, Math.ceil((rects[i + 3] - pan) * scale));
        const w = ex - sx, h = ey - sy;
        if (w <= 0 || h <= 0) continue;
        const px = new Uint8Array(w * h * 4);
        gl.readPixels(sx, canvas.height - ey, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        for (let k = 0; k < px.length; k += 4) { g += px[k]; n += 255; }
      }
      return n ? g / n : -1;
    },
  };
}
