// SPIKE: wind on ground that was drawn once. Each piece of the ride (_wyoming-room-ride.ts) keeps three layers as GPU
// textures on the engine's own WebGPU device: the picture, the same picture with the sage's leaves and wood hidden
// (what shows where a crown leans away), and how tall each pixel stands over the ground (metres, from two depth
// draws under the parallel lens: with the plants and without). A page-laid canvas per piece is a WebGPU canvas on
// that device; every animation frame the pieces on screen are painted again by one fragment pass each: a crown's
// pixels are carried along the wind's line on the page by their height (a foot never moves) in the island's
// own gust trains (sage/sway.ts: 14 m and 5.3 m trains riding downwind at the wind's speed, fronts bowed), plus a
// pointer's gust that springs back. The compositor still carries the canvases with the page; script only repaints
// inside them. No three in the frame loop.
//
// A displaced picture is made by looking back along the wind's line for the tallest stored pixel that lands here
// (whole pixels, so nothing is resampled and the sage keeps its 1:1 detail); where a crown has left and nothing
// arrives, the bare ground shows. The gust's phase comes from the page's place (world metres), so a gust crosses a
// seam unbroken, and a look-up that leaves the piece reads the neighbour's layers.
//
// Later light, on the same layers (not built): see the report in docs; `height` gives the shadow a crown would throw
// (march toward the sun along the page), the bare layer gives the ground it falls on.

/* eslint-disable @typescript-eslint/no-explicit-any */
const HMAX = 3; // metres the height layer holds (r8, square-root coded)
const GUSTS = 6;

const VERT = /* wgsl */ `
@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// ---- the height layer: the bare ground's depth less the planted one, along a ray pitched P below the horizon
const HEIGHT_FRAG = /* wgsl */ `
struct HU { near: f32, far: f32, mode: f32, sinP: f32, hmax: f32, p0: f32, p1: f32, p2: f32 };
@group(0) @binding(0) var<uniform> u: HU;
@group(0) @binding(1) var dFull: texture_depth_multisampled_2d;
@group(0) @binding(2) var dBare: texture_2d<f32>;
// metres along the line of sight for a stored depth: 0 linear, 1 reversed linear, 2 logarithmic
fn dist(d: f32) -> f32 {
  if (u.mode > 1.5) { return u.near * pow(u.far / u.near, d); }
  if (u.mode > 0.5) { return u.near + (1.0 - d) * (u.far - u.near); }
  return u.near + d * (u.far - u.near);
}
fn tall(p: vec2i, s: i32) -> f32 {
  return max(textureLoad(dBare, p, 0).r - dist(textureLoad(dFull, p, s)), 0.0) * u.sinP;
}
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let m = vec2i(textureDimensions(dFull)) - vec2i(1);
  // the tallest of the pixel's four samples and of its four neighbours: the picture's antialiased rim rides with its crown
  var h = max(max(tall(p, 0), tall(p, 1)), max(tall(p, 2), tall(p, 3)));
  h = max(h, tall(clamp(p + vec2i(1, 0), vec2i(0), m), 0));
  h = max(h, tall(clamp(p - vec2i(1, 0), vec2i(0), m), 1));
  h = max(h, tall(clamp(p + vec2i(0, 1), vec2i(0), m), 2));
  h = max(h, tall(clamp(p - vec2i(0, 1), vec2i(0), m), 3));
  // under 3 cm is the ground's own depth noise and litter: still
  h = select(h, 0.0, h < 0.03);
  return vec4f(sqrt(clamp(h / u.hmax, 0.0, 1.0)), 0.0, 0.0, 1.0);
}`;

// the bare ground's distance, kept between the two depth draws (one multisampled target serves both)
const BARE_FRAG = /* wgsl */ `
struct HU { near: f32, far: f32, mode: f32, sinP: f32, hmax: f32, p0: f32, p1: f32, p2: f32 };
@group(0) @binding(0) var<uniform> u: HU;
@group(0) @binding(1) var dFull: texture_depth_multisampled_2d;
fn dist(d: f32) -> f32 {
  if (u.mode > 1.5) { return u.near * pow(u.far / u.near, d); }
  if (u.mode > 0.5) { return u.near + (1.0 - d) * (u.far - u.near); }
  return u.near + d * (u.far - u.near);
}
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  // the nearest of the four samples: a plant must stand clear of every one of them to count as tall
  let d = min(min(dist(textureLoad(dFull, p, 0)), dist(textureLoad(dFull, p, 1))), min(dist(textureLoad(dFull, p, 2)), dist(textureLoad(dFull, p, 3))));
  return vec4f(d, 0.0, 0.0, 1.0);
}`;

// the crown as one body: each plant pixel's height becomes the mean of the plant pixels round it (a Gaussian, sigma
// px, in two passes), so neighbouring leaves are carried together and the picture is not scrambled leaf by leaf;
// ground stays exactly 0 (the raw layer is the mask), so a crown's edge stays an edge
const BLUR_FRAG = /* wgsl */ `
struct BU { step: vec2f, sigma: f32, last: f32 };
@group(0) @binding(0) var<uniform> u: BU;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var raw: texture_2d<f32>;
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let m = vec2i(textureDimensions(src)) - vec2i(1);
  var sum = 0.0; var wsum = 0.0;
  for (var i = -7; i <= 7; i++) {
    let o = f32(i) * u.sigma * 0.36;
    let q = clamp(p + vec2i(round(u.step * o)), vec2i(0), m);
    let w = exp(-0.5 * (o * o) / (u.sigma * u.sigma));
    let t = textureLoad(src, q, 0);
    if (u.last < 0.5) { let on = step(0.001, t.r); sum += t.r * t.r * w * on; wsum += w * on; } // first pass: raw (square-root coded) in
    else { sum += t.r * w; wsum += t.g * w; }
  }
  if (u.last < 0.5) { return vec4f(sum, wsum, 0.0, 1.0); }
  let r = textureLoad(raw, p, 0).r;
  if (r <= 0.0 || wsum <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  return vec4f(max(sqrt(clamp(sum / wsum, 0.0, 1.0)), 1.0 / 255.0), 0.0, 0.0, 1.0);
}`;

const WIND_FRAG = /* wgsl */ `
struct U {
  origin: vec2f,   // this piece's top left on the page, device px
  size: vec2f,     // the piece, device px
  band: vec2f,     // rows of the piece to paint with wind (the window and a margin); the rest is the still picture
  time: f32, amp: f32,
  dir: vec2f,      // the wind's direction of travel: east, north
  speed: f32, pxm: f32,   // m/s; device px a metre
  sinP: f32, cosP: f32, v0: f32, gain: f32,
  shimmer: f32, marks: f32, dpr: f32, show: f32,
  hover: vec4f,    // metres of lean at 1 m, radius m, front's speed m/s, -
  gusts: array<vec4f, ${GUSTS}>, // page x, y (device px), start time, strength 0..1
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var col: texture_2d<f32>;
@group(0) @binding(2) var bare: texture_2d<f32>;
@group(0) @binding(3) var hgt: texture_2d<f32>;
@group(0) @binding(4) var colUp: texture_2d<f32>;
@group(0) @binding(5) var hgtUp: texture_2d<f32>;
@group(0) @binding(6) var colDn: texture_2d<f32>;
@group(0) @binding(7) var hgtDn: texture_2d<f32>;

const HMAX: f32 = ${HMAX}.0;
const HTOP: f32 = 1.2; // metres: taller than this leans no further (trees are not in the layer; this bounds the search)

fn tallAt(s: vec2i) -> f32 {
  let H = i32(u.size.y);
  let x = clamp(s.x, 0, i32(u.size.x) - 1);
  var v: f32;
  if (s.y < 0) { v = textureLoad(hgtUp, vec2i(x, max(s.y + H, 0)), 0).r; }
  else if (s.y >= H) { v = textureLoad(hgtDn, vec2i(x, min(s.y - H, H - 1)), 0).r; }
  else { v = textureLoad(hgt, vec2i(x, s.y), 0).r; }
  return v * v * HMAX;
}
fn colAt(s: vec2i) -> vec3f {
  let H = i32(u.size.y);
  let x = clamp(s.x, 0, i32(u.size.x) - 1);
  if (s.y < 0) { return textureLoad(colUp, vec2i(x, max(s.y + H, 0)), 0).rgb; }
  if (s.y >= H) { return textureLoad(colDn, vec2i(x, min(s.y - H, H - 1)), 0).rgb; }
  return textureLoad(col, vec2i(x, s.y), 0).rgb;
}
// how far a point h metres up is carried, for 1 at a metre: the island's top moves with the plant's height; a foot never moves
fn reach(h: f32) -> f32 { return min(h, HTOP) * smoothstep(0.0, 0.3, h); }
fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453); }

// metres a point 1 m up its plant is carried along the wind, about where the still picture has it (sway.ts's trains
// with their mean taken out: the picture was drawn already leaning)
fn field(G: vec2f) -> f32 {
  let north = G.x / u.pxm;
  let east = (G.y / u.pxm + u.v0) / u.sinP;
  let along = east * u.dir.x + north * u.dir.y;
  let across = north * u.dir.x - east * u.dir.y;
  let bow = sin(across * 0.31) * 1.3 + sin(across * 0.83 + 1.7) * 0.5;
  let gust = sin((along - u.time * u.speed) * (6.2832 / 14.0) + bow) * 0.5;
  let second = sin((along - u.time * u.speed * 1.25) * (6.2832 / 5.3) + bow * 1.7) * 0.3;
  var g = (gust * 0.6 + second) * u.speed * u.speed * 0.0026 * u.gain;
  for (var i = 0; i < ${GUSTS}; i++) {
    let q = u.gusts[i];
    if (q.w <= 0.0) { continue; }
    let dm = distance(G, q.xy) / u.pxm;
    let tt = u.time - q.z - dm / u.hover.z;
    if (tt <= 0.0 || tt > 2.5 || dm > u.hover.y * 3.0) { continue; }
    // a push and a spring back: out in a fifth of a second, home through a small rebound, still by about a second
    let spring = exp(-tt * 3.4) * sin(tt * 7.2) * 1.9;
    g += u.hover.x * q.w * exp(-dm * dm / (2.0 * u.hover.y * u.hover.y)) * spring;
  }
  return g * u.amp;
}

@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let G = vec2f(p) + vec2f(0.5) + u.origin;
  if (u.marks > 0.5) {
    let c = G / u.dpr;
    let my = (c.y - 100.0) - floor((c.y - 100.0) / 200.0) * 200.0;
    if (c.x >= 300.0 && c.x < 308.0 && my >= 0.0 && my < 8.0 && c.y >= 100.0) { return vec4f(1.0, 0.0, 1.0, 1.0); }
  }
  if (pos.y < u.band.x || pos.y >= u.band.y) { return vec4f(textureLoad(col, p, 0).rgb, 1.0); }
  if (u.show > 0.5) {
    let h = tallAt(p);
    if (u.show < 1.5) { return vec4f(vec3f(h / 1.5), 1.0); }
    if (u.show < 2.5) { return vec4f(textureLoad(bare, p, 0).rgb, 1.0); }
    let gg = field(G) * 20.0;
    return vec4f(max(gg, 0.0), abs(gg) * 0.3, max(-gg, 0.0), 1.0);
  }
  // the wind's line on the page: north is page right, east is page down foreshortened by the pitch
  let line = vec2f(u.dir.y, u.dir.x * u.sinP);
  let ll = max(length(line), 1e-4);
  let k = field(G) * u.pxm * ll; // device px a point 1 m up moves along the line, signed
  let ak = abs(k);
  let stepv = line / ll * sign(k);
  let J = min(i32(ceil(ak * HTOP)), 12);
  var bestH = -1.0; var bestS = p;
  var nearE = 1e9; var nearH = 0.0; var nearS = p;
  for (var j = 0; j <= J; j++) {
    let s = p - vec2i(round(stepv * f32(j)));
    let h = tallAt(s);
    let e = abs(ak * reach(h) - f32(j));
    if (e <= 0.6 && h > bestH) { bestH = h; bestS = s; }
    if (e < nearE) { nearE = e; nearH = h; nearS = s; }
  }
  var rgb: vec3f;
  if (bestH < 0.0) {
    if (nearE <= 1.5) { bestH = nearH; bestS = nearS; rgb = colAt(bestS); }
    else { bestH = 0.0; rgb = textureLoad(bare, p, 0).rgb; }
  } else { rgb = colAt(bestS); }
  // leaves turning: a small flicker of light that rides with the leaf, more in a gust
  if (u.shimmer > 0.0 && bestH > 0.05) {
    let cell = floor((vec2f(bestS) + u.origin) / 3.0);
    let r = hash(cell);
    let tremble = sin(u.time * (5.5 + r * 3.0) + hash(cell + 7.3) * 6.2832);
    let m = clamp(bestH * 2.5, 0.0, 1.0) * (0.35 + min(ak * 0.25, 0.65)) * u.amp;
    rgb *= 1.0 + u.shimmer * tremble * m;
  }
  return vec4f(rgb, 1.0);
}`;

export interface WindOptions {
  device: any; // GPUDevice (the engine's)
  /** piece size, device px */
  width: number; height: number;
  /** device px a metre; device px a CSS px */
  pxm: number; dpr: number;
  sinP: number; cosP: number; v0: number;
  /** m/s and the compass bearing the wind blows FROM */
  wind: { speed: number; fromDeg: number };
  gain: number; shimmer: number; marks: boolean; margin: number;
  /** px (device): the height layer's smoothing within a plant; 0 keeps each pixel's own height */
  smooth: number;
  hover: { lean: number; radius: number; front: number };
}
interface Layers { k: number; canvas: HTMLCanvasElement; ctx: any; col: any; bare: any | null; hgt: any | null; ubuf: any; bind: any | null; bindKey: string; readyAt: number; stale: boolean }

export function createWind(o: WindOptions) {
  const dev = o.device;
  const g = (globalThis as any);
  const TU = g.GPUTextureUsage, BU = g.GPUBufferUsage;
  const format: string = (navigator as any).gpu.getPreferredCanvasFormat();
  const W = o.width, H = o.height;
  const mod = (code: string): any => dev.createShaderModule({ code });
  const vert = mod(VERT);
  const windPipe = dev.createRenderPipeline({ layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, fragment: { module: mod(WIND_FRAG), entryPoint: 'f', targets: [{ format }] }, primitive: { topology: 'triangle-list' } });
  const heightPipe = dev.createRenderPipeline({ layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, fragment: { module: mod(HEIGHT_FRAG), entryPoint: 'f', targets: [{ format: 'r8unorm' }] }, primitive: { topology: 'triangle-list' } });
  const barePipe = dev.createRenderPipeline({ layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, fragment: { module: mod(BARE_FRAG), entryPoint: 'f', targets: [{ format: 'r32float' }] }, primitive: { topology: 'triangle-list' } });
  const blurPipe = (fmt: string): any => dev.createRenderPipeline({ layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, fragment: { module: mod(BLUR_FRAG), entryPoint: 'f', targets: [{ format: fmt }] }, primitive: { topology: 'triangle-list' } });
  const blurA = blurPipe('rg16float'), blurB = blurPipe('r8unorm');
  const bbufA = dev.createBuffer({ size: 16, usage: BU.UNIFORM | BU.COPY_DST }), bbufB = dev.createBuffer({ size: 16, usage: BU.UNIFORM | BU.COPY_DST });
  const tex = (fmt: string, w = W, h = H): any => dev.createTexture({ size: [w, h], format: fmt, usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT });
  const none = tex('rgba8unorm', 1, 1), noneH = tex('r8unorm', 1, 1); // stand-ins: a piece with no neighbour, a layer not yet made
  const hbuf = dev.createBuffer({ size: 32, usage: BU.UNIFORM | BU.COPY_DST });
  const from = (o.wind.fromDeg * Math.PI) / 180;
  const dirE = -Math.sin(from), dirN = -Math.cos(from);
  const UN = 20 + 4 + GUSTS * 4;
  const data = new Float32Array(UN);
  const gusts: { x: number; y: number; t: number; s: number }[] = [];
  const pieces = new Map<number, Layers>();
  const t00 = performance.now();
  let frozen: number | null = null;
  let show = 0;
  const now = (): number => frozen ?? (performance.now() - t00) / 1000;
  const live = { gain: o.gain, shimmer: o.shimmer, on: true };

  const attach = (k: number, canvas: HTMLCanvasElement): Layers => {
    let L = pieces.get(k);
    if (L) return L;
    canvas.width = W; canvas.height = H;
    const ctx = (canvas as any).getContext('webgpu');
    ctx.configure({ device: dev, format, alphaMode: 'opaque' });
    L = { k, canvas, ctx, col: tex('rgba8unorm'), bare: null, hgt: null, ubuf: dev.createBuffer({ size: UN * 4, usage: BU.UNIFORM | BU.COPY_DST }), bind: null, bindKey: '', readyAt: 0, stale: true };
    pieces.set(k, L);
    return L;
  };
  /** The engine's canvas, just drawn, into a layer (same task as the draw). */
  const copyFrom = (source: HTMLCanvasElement, into: any): void => {
    dev.queue.copyExternalImageToTexture({ source }, { texture: into }, [W, H]);
  };
  const setColour = (k: number, canvas: HTMLCanvasElement, source: HTMLCanvasElement): void => {
    const L = attach(k, canvas);
    copyFrom(source, L.col);
    L.stale = true;
    paint(L, now(), true);
  };
  const setBare = (k: number, source: HTMLCanvasElement): void => {
    const L = pieces.get(k);
    if (!L) return;
    L.bare ??= tex('rgba8unorm');
    copyFrom(source, L.bare);
  };
  /** The height layer from two draws' multisampled depth (GPUTexture): first the scene without the plants
   *  (setBareDepth), then with them (setHeight). mode: 0 linear depth, 1 reversed, 2 logarithmic. */
  let bareDist: any = null, rawH: any = null, blurT: any = null;
  const quad = (pipe: any, bind: any, target: any): void => {
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    pass.setPipeline(pipe); pass.setBindGroup(0, bind); pass.draw(3); pass.end();
    dev.queue.submit([enc.finish()]);
  };
  const setBareDepth = (depth: any, near: number, far: number, mode: 0 | 1 | 2): void => {
    bareDist ??= tex('r32float');
    dev.queue.writeBuffer(hbuf, 0, new Float32Array([near, far, mode, o.sinP, HMAX, 0, 0, 0]));
    quad(barePipe, dev.createBindGroup({ layout: barePipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: hbuf } }, { binding: 1, resource: depth.createView() }] }), bareDist);
  };
  const setHeight = (k: number, depth: any, near: number, far: number, mode: 0 | 1 | 2): void => {
    const L = pieces.get(k);
    if (!L || !bareDist) return;
    L.hgt ??= tex('r8unorm');
    dev.queue.writeBuffer(hbuf, 0, new Float32Array([near, far, mode, o.sinP, HMAX, 0, 0, 0]));
    const sigma = o.smooth;
    rawH ??= tex('r8unorm');
    quad(heightPipe, dev.createBindGroup({ layout: heightPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: hbuf } }, { binding: 1, resource: depth.createView() }, { binding: 2, resource: bareDist.createView() }] }), sigma > 0 ? rawH : L.hgt);
    if (sigma > 0) {
      blurT ??= tex('rg16float');
      dev.queue.writeBuffer(bbufA, 0, new Float32Array([1, 0, sigma, 0]));
      dev.queue.writeBuffer(bbufB, 0, new Float32Array([0, 1, sigma, 1]));
      const bg = (pipe: any, buf: any, src: any): any => dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: buf } }, { binding: 1, resource: src.createView() }, { binding: 2, resource: rawH.createView() }] });
      quad(blurA, bg(blurA, bbufA, rawH), blurT);
      quad(blurB, bg(blurB, bbufB, blurT), L.hgt);
    }
    L.readyAt = now();
    L.stale = true;
    for (const n of [k - 1, k + 1]) { const q = pieces.get(n); if (q) q.stale = true; }
  };
  const drop = (k: number): void => {
    const L = pieces.get(k);
    if (!L) return;
    pieces.delete(k);
    try { L.ctx.unconfigure(); } catch { /* gone */ }
    L.col.destroy(); L.bare?.destroy(); L.hgt?.destroy(); L.ubuf.destroy();
    for (const n of [k - 1, k + 1]) { const q = pieces.get(n); if (q) q.stale = true; }
  };

  const bindFor = (L: Layers): any => {
    const up = pieces.get(L.k - 1), dn = pieces.get(L.k + 1);
    const full = (q: Layers | undefined): q is Layers => !!q && !!q.hgt;
    if (L.stale || !L.bind) {
      const v = (t: any): any => t.createView();
      L.bind = dev.createBindGroup({ layout: windPipe.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: L.ubuf } },
        { binding: 1, resource: v(L.col) }, { binding: 2, resource: v(L.bare ?? L.col) }, { binding: 3, resource: v(L.hgt ?? noneH) },
        // a neighbour without its height yet stands in as this piece's own edge rows (flat ground would tear a crown at the seam)
        { binding: 4, resource: v(full(up) ? up.col : none) }, { binding: 5, resource: v(full(up) ? up.hgt : noneH) },
        { binding: 6, resource: v(full(dn) ? dn.col : none) }, { binding: 7, resource: v(full(dn) ? dn.hgt : noneH) },
      ] });
      L.stale = false;
    }
    return L.bind;
  };
  const paint = (L: Layers, t: number, still = false, band: [number, number] = [0, H], enc0?: any): void => {
    const d = data;
    const ramp = L.hgt && L.bare && live.on && !still ? Math.min(1, Math.max(0, (t - L.readyAt) / 0.6)) : 0;
    d[0] = 0; d[1] = L.k * H; d[2] = W; d[3] = H; d[4] = band[0]; d[5] = band[1];
    d[6] = t; d[7] = frozen !== null && L.hgt && L.bare && live.on ? 1 : ramp * ramp * (3 - 2 * ramp);
    d[8] = dirE; d[9] = dirN; d[10] = o.wind.speed; d[11] = o.pxm;
    d[12] = o.sinP; d[13] = o.cosP; d[14] = o.v0; d[15] = live.gain;
    d[16] = live.shimmer; d[17] = o.marks ? 1 : 0; d[18] = o.dpr; d[19] = show;
    d[20] = o.hover.lean; d[21] = o.hover.radius; d[22] = o.hover.front; d[23] = 0;
    for (let i = 0; i < GUSTS; i++) { const q = gusts[i]; const j = 24 + i * 4; if (q) { d[j] = q.x; d[j + 1] = q.y; d[j + 2] = q.t; d[j + 3] = q.s; } else d[j + 3] = 0; }
    dev.queue.writeBuffer(L.ubuf, 0, d);
    const enc = enc0 ?? dev.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: L.ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    pass.setPipeline(windPipe); pass.setBindGroup(0, bindFor(L)); pass.draw(3); pass.end();
    if (!enc0) dev.queue.submit([enc.finish()]);
  };

  // ---- the frame loop: only pieces in the window (and a margin) are painted; the rest hold their last picture
  const stat = { frames: 0, scriptMs: 0, worstMs: 0, painted: 0, last: 0 };
  let running = true;
  let wasVisible = new Set<number>();
  const visible = (): { L: Layers; band: [number, number] }[] => {
    const y0 = (window.scrollY - o.margin) * o.dpr, y1 = (window.scrollY + window.innerHeight + o.margin) * o.dpr;
    const out: { L: Layers; band: [number, number] }[] = [];
    for (const L of pieces.values()) {
      const top = L.k * H;
      if (top + H <= y0 || top >= y1) continue;
      out.push({ L, band: [Math.max(0, y0 - top), Math.min(H, y1 - top)] });
    }
    return out;
  };
  const frame = (): void => {
    if (!running) return;
    const a0 = performance.now();
    const t = now();
    while (gusts.length && t - gusts[0].t > 3) gusts.shift();
    const vis = visible();
    const seen = new Set<number>();
    for (const { L, band } of vis) { paint(L, t, false, band); seen.add(L.k); }
    // a piece that has just left the margin is left as the still picture whole (no line where the painted band ended)
    for (const k of wasVisible) if (!seen.has(k)) { const L = pieces.get(k); if (L) paint(L, t, true); }
    wasVisible = seen;
    const ms = performance.now() - a0;
    stat.frames++; stat.scriptMs += ms; stat.last = ms; stat.painted = vis.length;
    if (ms > stat.worstMs) stat.worstMs = ms;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // ---- the pointer's gust: over open ground only (never over a photograph's box), one as the pointer arrives and
  // another each 90 px it travels, a few alive at once
  let lastX = -1e9, lastY = -1e9, lastT = -1e9;
  const gustAt = (pageX: number, pageY: number, s = 1): void => {
    gusts.push({ x: pageX * o.dpr, y: pageY * o.dpr, t: now(), s });
    while (gusts.length > GUSTS) gusts.shift();
  };
  const onMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    const el = e.target as Element | null;
    if (el && el.closest && el.closest('.ph, [data-wind-none]')) { lastX = -1e9; return; }
    const d = Math.hypot(e.pageX - lastX, e.pageY - lastY), t = now();
    if (d < 90 || t - lastT < 0.12) return;
    lastX = e.pageX; lastY = e.pageY; lastT = t;
    gustAt(e.pageX, e.pageY, d > 1e6 ? 1 : 0.8);
  };
  window.addEventListener('pointermove', onMove, { passive: true });

  return {
    attach, setColour, setBare, setBareDepth, setHeight, drop, gustAt, live, stat, pieces,
    gustCount: (): number => gusts.length,
    freeze: (t: number | null): void => { frozen = t; },
    show: (n: number): void => { show = n; },
    now,
    /** ms of GPU a wind frame costs: the window's pieces painted n times in one frame, timed to the GPU's end, against once. */
    bench: async (n = 8, rounds = 6): Promise<{ one: number; many: number; perPassMs: number; pieces: number }> => {
      const run = async (m: number): Promise<number> => {
        let best = 1e9;
        for (let r = 0; r < rounds; r++) {
          await new Promise((res) => requestAnimationFrame(() => res(null)));
          await dev.queue.onSubmittedWorkDone();
          const a0 = performance.now();
          const t = now();
          for (let i = 0; i < m; i++) for (const { L, band } of visible()) paint(L, t + i * 0.01, false, band);
          await dev.queue.onSubmittedWorkDone();
          best = Math.min(best, performance.now() - a0);
        }
        return best;
      };
      const one = await run(1), many = await run(n);
      return { one, many, perPassMs: (many - one) / (n - 1), pieces: visible().length };
    },
    stop: (): void => { running = false; window.removeEventListener('pointermove', onMove); },
  };
}
export type Wind = ReturnType<typeof createWind>;
