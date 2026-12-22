// The Wyoming room's river as LIVE water over ground that was drawn once (October 9, 2026). Lab page:
// wyoming-room-river.astro. The engine draws each river piece ONCE with the island's water surface hidden (the bed's
// cobbles and sand, the banks); the piece is a page-laid WebGPU canvas on the engine's own device, and every animation
// frame the pieces in the window are painted again by ONE fragment pass each: the water. The compositor carries the
// canvases with the page; script only repaints inside them (the wind's pattern, _wyoming-room-wind.ts).
//
// THE CONTRACT
//   const field = await loadRiverField(base, bendJson.water, { e0, n0 })      once: the island's rasters -> two textures' worth
//   const river = mountRiver(device, {
//     field,                       depth, level, shore, bank, flow (see RiverField)
//     width, height,               a piece, device px (every piece the same size)
//     pxm, dpr,                    device px a metre; device px a CSS px
//     xc, v0, sinP, cosP,          the room's parallel lens: a page point (X, Y device px) is world x (north) =
//                                  xc + (X - width / 2) / pxm and v = v0 + Y / pxm, where v = z sinP - y cosP
//                                  (z east, y up, the lens looking due west pitched P below the horizon)
//     sun: [x, y, z],              toward the sun, the engine's world (x north, y up, z east)
//     still?: boolean,             reduced motion: one picture (time held), no frame loop
//     margin?: number,             CSS px round the window that is kept painted (600)
//     look?: Partial<RiverLook>,   colours and amounts (RIVER_LOOK)
//   })
//   river.setBed(k, canvas, source)   piece k (page top = k * height): `canvas` is the page-laid canvas (the module
//                                     configures it), `source` the engine's canvas holding the bed just drawn (same task)
//   river.drop(k)                     the piece's textures freed
//   river.setCovers(rects)            page rectangles (CSS px) that are opaque over the water (photographs): not painted
//   river.ring(pageX, pageY, radius?, strength?)   THE HOOK for the cast toy: a fly line's ring or a trout's rise at a
//                                     page point (CSS px), now: rings open from it at 0.3 m/s and drift with the
//                                     current for about 3 s (eight at once). A stub of a look, there to be shaped.
//   river.freeze(t | null), river.now(), river.stat, river.bench(), river.stop()
//   HOSTED (the room, _wyoming-room.ts: `host: true`): the page's canvas and the frame belong to another module (the
//   wind). setBed(k, null, source) keeps only the bed; river.over(k, view, load) paints piece k's water into that
//   module's canvas texture in the same frame: load true, over what is already there (dry pixels are left alone:
//   the wind's sage shows); load false, the whole piece (a strip that is all water). `clock` is the room's time.
// The module's own loop paints only pieces in the window (and the margin), on one clock shared by every piece; the
// ripples' phase comes from the world position, so nothing changes at a seam. The scroll moves nothing but the page.
//
// WHERE THE WATER COMES FROM. Depth at a pixel = the lidar's water surface (surface0.bin, MEASURED, 1 m) less the
// island's bed (bed.bin, 0.5 m, under the water MODELLED: Manning through the lidar's width at the discharge measured
// upstream at his minute; nothing sounded it). Direction: flow.png, the main centreline's downstream tangent
// (MODELLED from the channel's shape). Speed: Manning's depth law on the modelled depth, 1.2 m/s at the 1 m mean
// (bend.json water.manning: 1.04 to 1.29 m/s through the sections), so MODELLED, tied to the measured discharge.
//
// THE PICTURE, per pixel (second round, October 9): the bed seen through the water. In the first decimetres it is
// the engine's drawn cobbles; by 0.45 m the module's OWN bed has taken over stone by stone (the engine paints the
// channel flat below a 1 m gravel mask: that edge is never shown): one baked tile of cobbles (COB_FRAG) laid by world
// position at one of four offsets by patch, each stone a tone that differs where the tile comes round, graded by
// depth and slack water from cobbles through gravel to fine gravel and sand. Beer-Lambert on the depth, red first,
// with the depth's colour DECLARED steeper than the water's clarity (look.deepen: the modelled section is a smooth
// shelf to 1.6 m, and the eye should read it). The sky: a DECLARED share (look.skyGain 0.3 against this lens' real
// 2.5 %; less over the shallows, least on the pool's glass), swung by each face's lean. The sun's glints by Cox-Munk
// on the pixel's slope. The surface: the baked ripple field at three scales carried by the flow in two cross-faded
// half-period phases (Vlachos 2010), and over it fine long-crested wind ripples (6 to 14 cm) across the valley's
// line, which carry the glitter; rougher in standing streaks, over the shallows and on the riffle (shallow water
// well off the shore, with broken crests), glassy with slow slicks in the pool, slack inside an eddy line under a
// steep bank with foam flecks drifting on it; the waterline is the bed's own contour, breathing a few millimetres.
// FOURTH ROUND (October 9): ANY CAMERA, for the room's opening move: river.paintCamera(frame) and, with the engine's
// frame and depth gathered for it, mountRiverCamera in _wyoming-room-river-camera.ts (THE ROOM'S CALL SEQUENCE is at
// that file's head). Lab: ?tilt=1 (window.__river.tilt.at(s), ?depth=draw, ?skip=sage|plants). The slick keeps out of
// water under look.calmFloor; look.riffleFoam (0: the riffle's streaked foam off); the pool's floor one tone.
// Lab switches for the look: every key of RIVER_LOOK by its name (?skyGain=0.3 ?deepen= ?fine= ?body=r,g,b; the
// sky's colour is ?skyc=; ?sky= is the engine's own switch and is left alone); ?show=5 the own bed alone, 6 the masks.

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface RiverLook {
  /** RMS slope of the ripples at roughness 1 */
  slope: number;
  /** bed shift per metre of depth per unit slope (refraction) */
  refract: number;
  caustic: number;
  /** the sun's strength on the glints, and the narrow facet lobe's sigma (slope) */
  glint: number; facet: number;
  /** the capillary sheen's share and sigma */
  sheen: number; sheenSigma: number;
  /** the cross-fade's period, s */
  period: number;
  /** the waterline's breathing, m of level per unit ripple height */
  lap: number;
  /** damp band above the waterline, m of height; its darkening (and the drowned bed's) */
  wetBand: number; wet: [number, number, number];
  /** what comes back up out of deep water, display-linear */
  body: [number, number, number];
  /** attenuation per metre of DEPTH (the path there and back, 2.35 d, is folded in by the shader) */
  kappa: [number, number, number];
  /** the sky the surface mirrors (display-linear) and its share of the picture on open rippled water (the lens' real Fresnel: 0.025) */
  sky: [number, number, number]; skyGain: number;
  /** how far a ripple's face swings the sky's share (per unit slope away from the lens) */
  skyMod: number;
  /** the fine wind ripples: RMS slope, and the tile's size m */
  fine: number; fineTile: number;
  /** the module's own bed: the depth (m) by which it has taken over from the engine's picture and the band it does so across; its gain under water */
  bedDepth: number; bedBand: number; bedGain: number;
  /** foam flecks (the eddy line, the streaks) and the riffle's broken water */
  foam: number; riffle: number;
  /** the depth's colour drawn steeper than the water's clarity: optical depth = d + deepen d^2 (DECLARED: the channel is 1.6 m at most here) */
  deepen: number;
  /** the pool's boils (1) and the eddy line's roughness and foam (0 to 1) under a steep bank */
  boil: number; eddy: number;
  /** calm water (setCalm): the display-linear luminance where its tone starts to be held, and its ceiling (light ink at 4.5:1 needs under 0.157) */
  calmKnee: number; calmMax: number;
  /** the slick has no business in thin water: none of it under calmFloor m of depth, all of it by calmFloor + calmBand */
  calmFloor: number; calmBand: number;
  /** ANY CAMERA: the low sky a grazing ray mirrors (display-linear), and the metres over which the water goes to the flat sky's mirror at the field's ends */
  /** the riffle's streaked foam patches (fourth round: OFF by default: in motion they read as pale smears on glass, not foam; the wavelets and their broken crests stay) */
  riffleFoam: number;
  skyLow: [number, number, number]; endFade: number;
  /** ANY CAMERA: the scene's own picture mirrored by low rays: its gain (a mirror of water loses light), and how much of a ripple's lean bends it */
  mirror: number; mirrorLean: number;
}
export const RIVER_LOOK: RiverLook = {
  slope: 0.12, refract: 0.34, caustic: 0.55, glint: 4.5, facet: 0.028, sheen: 0.4, sheenSigma: 0.12, period: 2.4, lap: 0.004,
  wetBand: 0.02, wet: [0.6, 0.58, 0.54],
  body: [0.02, 0.036, 0.052], kappa: [0.42, 0.12, 0.13],
  skyMod: 2.5, fine: 0.11, fineTile: 1.7, bedDepth: 0.52, bedBand: 0.2, bedGain: 1.2, foam: 0.6, riffle: 1, deepen: 1.4,
  // skyGain: the sky's SHARE of the picture on open rippled water (0.3), a DECLARED lift over this lens' real 2.5 %
  sky: [0.36, 0.5, 0.74], skyGain: 0.3, boil: 1, eddy: 1, calmKnee: 0.07, calmMax: 0.125,
  calmFloor: 0.2, calmBand: 0.25, riffleFoam: 0, skyLow: [0.3, 0.38, 0.5], endFade: 14, mirror: 1, mirrorLean: 0.3,
};

export interface RiverField {
  /** lattice (the island's bed sheet): samples W x H at `cell` m; column i is world x = x0 + i cell (north), row j world z = z0 + j cell (east) */
  W: number; H: number; cell: number; x0: number; z0: number;
  /** the mean water level, world y */
  level0: number;
  /** rgba16float, W x H: depth m (under 0: the ground stands over the water), distance to the shore m, bank (0 a bar, 1 a steep bank within 4 m), 0 */
  a: Uint16Array;
  /** rgba16float, W x H: downstream direction (x north, z east), speed m/s, level - level0 m */
  b: Uint16Array;
  sample: (x: number, z: number) => { depth: number; level: number; speed: number; dir: [number, number]; shore: number; bank: number };
  ms: number;
}

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
const half = (v: number): number => {
  f32[0] = v;
  const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | (((m | 0x800000) >> (1 - e)) + 0x1000 >> 13);
  if (e >= 31) return s | 0x7c00;
  return (s | (e << 10) | (m >> 13)) + ((m >> 12) & 1);
};

/** The island's rasters into the river's field (see the head: what is measured and what is modelled). */
/** (r10-wymount) `cut` may be a promise: the room starts the field with its own loading, before the island's mount has
 *  given the cut (it is needed only at the end). Its work is let go of the page's thread between its steps (`gap`),
 *  so none of them is one long task (it was 190 to 250 ms in one; a scroll waited it out). `ms` counts the gaps. */
export async function loadRiverField(base: string, water: any, cutAsked: { e0: number; n0: number } | Promise<{ e0: number; n0: number }>, split = true): Promise<RiverField> {
  const t0 = performance.now();
  const gap = (): Promise<void> => (split ? new Promise((r) => setTimeout(r, 0)) : Promise.resolve());
  const sheet = async (name: string): Promise<{ w: number; h: number; west: number; south: number; cell: number; d: Float32Array }> => {
    const [j, b] = await Promise.all([fetch(`${base}${name}.json`).then((r) => r.json()), fetch(`${base}${name}.bin`).then((r) => r.arrayBuffer())]);
    const r = j.rect_en_m ?? j.rect_en, q = new Uint16Array(b), d = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) d[i] = j.min_m + q[i] * j.step_m;
    return { w: j.width, h: j.height, west: r.west, south: r.south, cell: Array.isArray(j.cell_m) ? j.cell_m[0] : j.cell_m, d };
  };
  const flowPx = async (): Promise<{ w: number; h: number; px: Uint8ClampedArray }> => {
    const bmp = await createImageBitmap(await (await fetch(`${base}flow.png`)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
    g.drawImage(bmp, 0, 0);
    return { w: bmp.width, h: bmp.height, px: g.getImageData(0, 0, bmp.width, bmp.height).data };
  };
  const [bed, surf, chan, flow] = await Promise.all([sheet('bed'), sheet('surface0'), sheet('channel-bed'), flowPx()]);
  await gap();
  // ---- on the water's 1 m lattice: the level and the flow carried out from the wet cells over the banks (nearest first)
  const sw = surf.w, sh = surf.h, sn = sw * sh;
  const lvl = new Float32Array(sn), fx = new Float32Array(sn), fz = new Float32Array(sn), dep = new Float32Array(sn);
  const seen = new Uint8Array(sn), queue = new Int32Array(sn);
  let qh = 0, qt = 0, sum = 0, wet = 0;
  for (let k = 0; k < sn; k++) {
    const d = surf.d[k] - chan.d[k];
    if (d > 0.015) {
      lvl[k] = surf.d[k]; dep[k] = d; seen[k] = 1; queue[qt++] = k; sum += surf.d[k]; wet++;
      const e = (flow.px[k * 4] - 128) / 127, n = (flow.px[k * 4 + 1] - 128) / 127, l = Math.hypot(e, n) || 1;
      fx[k] = n / l; fz[k] = e / l;
    }
  }
  const level0 = sum / Math.max(wet, 1);
  while (qh < qt) {
    const k = queue[qh++], i = k % sw, j = (k - i) / sw;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= sw || jj >= sh) continue;
      const kk = jj * sw + ii;
      if (seen[kk]) continue;
      seen[kk] = 1; lvl[kk] = lvl[k]; fx[kk] = fx[k]; fz[kk] = fz[k]; dep[kk] = 0; queue[qt++] = kk;
    }
  }
  const blur = (a: Float32Array, r: number): void => {
    const t = new Float32Array(sn);
    for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) { let s = 0, n = 0; for (let d = -r; d <= r; d++) { const ii = i + d; if (ii >= 0 && ii < sw) { s += a[j * sw + ii]; n++; } } t[j * sw + i] = s / n; }
    for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) { let s = 0, n = 0; for (let d = -r; d <= r; d++) { const jj = j + d; if (jj >= 0 && jj < sh) { s += t[jj * sw + i]; n++; } } a[j * sw + i] = s / n; }
  };
  await gap();
  blur(lvl, 2); blur(fx, 2); blur(fz, 2); blur(dep, 2);
  await gap();
  // ---- on the bed's 0.5 m lattice
  const W = bed.w, H = bed.h, N = W * H, cell = bed.cell;
  const at1 = (a: Float32Array, e: number, n: number): number => {
    const u = Math.min(sw - 1.001, Math.max(0, (n - surf.south) / surf.cell)), v = Math.min(sh - 1.001, Math.max(0, (e - surf.west) / surf.cell));
    const i = Math.floor(u), j = Math.floor(v), a0 = u - i, b0 = v - j, k = j * sw + i;
    return (a[k] * (1 - a0) + a[k + 1] * a0) * (1 - b0) + (a[k + sw] * (1 - a0) + a[k + sw + 1] * a0) * b0;
  };
  const depth = new Float32Array(N), level = new Float32Array(N), speed = new Float32Array(N), dx = new Float32Array(N), dz = new Float32Array(N);
  const inside = (e: number, n: number): boolean => e >= surf.west && e <= surf.west + (sh - 1) * surf.cell && n >= surf.south && n <= surf.south + (sw - 1) * surf.cell;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, e = bed.west + j * cell, n = bed.south + i * cell;
    if (!inside(e, n)) { depth[k] = -3; level[k] = level0; dx[k] = 0; dz[k] = -1; continue; }
    level[k] = at1(lvl, e, n);
    depth[k] = Math.max(-3, Math.min(4, level[k] - bed.d[k]));
    const x = at1(fx, e, n), z = at1(fz, e, n), l = Math.hypot(x, z) || 1;
    dx[k] = x / l; dz[k] = z / l;
    // Manning: v ~ d^(2/3), 1.2 m/s at the 1 m mean depth (the depth smoothed over 2 m so the speed is a smooth field)
    speed[k] = 1.2 * Math.pow(Math.min(2.5, Math.max(0.05, at1(dep, e, n))), 2 / 3);
  }
  await gap();
  // distance to the shore (chamfer, cells), and the bank: how far the ground stands over the water within 4 m
  const dist = new Float32Array(N);
  for (let k = 0; k < N; k++) dist[k] = depth[k] > 0 ? 1e6 : 0;
  const relax = (k: number, kk: number, w: number): void => { if (dist[kk] + w < dist[k]) dist[k] = dist[kk] + w; };
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; if (!dist[k]) continue; relax(k, k - 1, 1); relax(k, k - W, 1); relax(k, k - W - 1, 1.414); relax(k, k - W + 1, 1.414); }
  for (let j = H - 2; j > 0; j--) for (let i = W - 2; i > 0; i--) { const k = j * W + i; if (!dist[k]) continue; relax(k, k + 1, 1); relax(k, k + W, 1); relax(k, k + W + 1, 1.414); relax(k, k + W - 1, 1.414); }
  const rise = new Float32Array(N), tmp = new Float32Array(N), R = Math.round(4 / cell);
  for (let k = 0; k < N; k++) rise[k] = Math.max(0, -depth[k]);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let m = 0; for (let d = -R; d <= R; d += 2) { const ii = i + d; if (ii >= 0 && ii < W) m = Math.max(m, rise[j * W + ii]); } tmp[j * W + i] = m; }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let m = 0; for (let d = -R; d <= R; d += 2) { const jj = j + d; if (jj >= 0 && jj < H) m = Math.max(m, tmp[jj * W + i]); } rise[j * W + i] = m; }
  await gap();
  const a = new Uint16Array(N * 4), b = new Uint16Array(N * 4);
  const bankOf = (k: number): number => Math.min(1, Math.max(0, (rise[k] - 0.5) / 1.5));
  for (let k = 0; k < N; k++) {
    a[k * 4] = half(depth[k]); a[k * 4 + 1] = half(Math.min(dist[k] * cell, 30)); a[k * 4 + 2] = half(bankOf(k)); a[k * 4 + 3] = 0;
    b[k * 4] = half(dx[k]); b[k * 4 + 1] = half(dz[k]); b[k * 4 + 2] = half(speed[k]); b[k * 4 + 3] = half(level[k] - level0);
  }
  const cut = await cutAsked;
  const x0 = bed.south - cut.n0, z0 = bed.west - cut.e0;
  void water;
  return {
    W, H, cell, x0, z0, level0, a, b, ms: performance.now() - t0,
    sample: (x, z) => {
      const i = Math.min(W - 1, Math.max(0, Math.round((x - x0) / cell))), j = Math.min(H - 1, Math.max(0, Math.round((z - z0) / cell))), k = j * W + i;
      return { depth: depth[k], level: level[k], speed: speed[k], dir: [dx[k], dz[k]], shore: dist[k] * cell, bank: bankOf(k) };
    },
  };
}

const VERT = /* wgsl */ `
@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const WAVES = 220, RIP = 1024, RIP2 = 512;
// the ripple field: unit-RMS slope (x, y), curvature and height of a sum of waves with whole wave vectors on the tile
const BAKE_FRAG = /* wgsl */ `
struct B { norm: vec4f /* 1 / RMS of slope, curvature, height; the texture's size */, w: array<vec4f, ${WAVES}> };
@group(0) @binding(0) var<uniform> b: B;
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy / b.norm.w;
  var s = vec2f(0.0); var c = 0.0; var h = 0.0;
  for (var i = 0; i < ${WAVES}; i++) {
    let w = b.w[i];
    let k = length(w.xy);
    let th = 6.2831853 * (dot(w.xy, uv) + w.w);
    let cs = cos(th); let sn = sin(th);
    s += w.z * (w.xy / k) * cs;
    c -= w.z * k * sn;
    h += w.z / k * sn;
  }
  return vec4f(s * b.norm.x, c * b.norm.y, h * b.norm.z) * 0.125 + 0.5;
}`;
const MIP_FRAG = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var lin: sampler;
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return textureSampleLevel(src, lin, pos.xy * 2.0 / vec2f(textureDimensions(src)), 0.0);
}`;

// THE BED, the module's own (the engine paints the channel flat below a gravel mask): one tile of river cobbles,
// COB px over COB_M m, baked once: four sizes of rounded stones laid over one another (painter's order, the large on
// top), each its own grey from the range of the bar's drawn cobbles (a few tan), a soft dome, a shadow to the
// lee of the sun. rgb: display colour; a: the stone's own number (the water pass turns it into a different tone at
// each place the tile comes round).
const COB = 2048, COB_M = 8.4;
const COB_FRAG = /* wgsl */ `
fn hh(c: vec2f, s: f32) -> vec4f {
  var p4 = fract(vec4f(c.x, c.y, s, c.x * 0.37 + c.y * 0.71 + s * 1.3) * vec4f(0.1031, 0.1030, 0.0973, 0.1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}
struct Hit { col: vec3f, id: f32, hit: f32, shade: f32 };
fn stones(pm: vec2f, cell: f32, n: f32, seed: f32, rlo: f32, rhi: f32, prob: f32) -> Hit {
  var out: Hit; out.hit = 0.0; out.shade = 1.0; out.id = 0.0; out.col = vec3f(0.0);
  var best = -1.0;
  let c0 = floor(pm / cell);
  let toSun = normalize(vec2f(-0.45, -0.89));
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { for (var k = 0; k < 2; k++) {
    let c = c0 + vec2f(f32(i), f32(j));
    let cw = c - n * floor(c / n);
    let sd = seed + f32(k) * 7.0;
    let h = hh(cw, sd); let h2 = hh(cw, sd + 3.1);
    if (h2.x > prob) { continue; }
    let ctr = (c + 0.5 + (h.xy - 0.5) * 0.9) * cell;
    let r = cell * mix(rlo, rhi, h.z * h.z);
    let asp = mix(0.62, 1.0, h.w);
    let an = h2.y * 3.14159;
    let ca = cos(an); let sa = sin(an);
    let e = pm - ctr;
    let q = vec2f(e.x * ca + e.y * sa, e.y * ca - e.x * sa) / vec2f(r, r * asp);
    let dn = length(q);
    // the shadow it throws to the lee of the sun (on whatever lies under it)
    let es = e + toSun * (r * 0.42);
    let qs = vec2f(es.x * ca + es.y * sa, es.y * ca - es.x * sa) / vec2f(r, r * asp);
    out.shade = min(out.shade, mix(0.58, 1.0, smoothstep(0.75, 1.12, length(qs))));
    if (dn < 1.0 && h2.z > best) {
      best = h2.z;
      let h3 = hh(cw, sd + 5.7);
      var tint = vec3f(0.97, 0.99, 1.04);
      if (h3.y < 0.045) { tint = vec3f(1.1, 0.93, 0.78); } else if (h3.y < 0.3) { tint = vec3f(1.03, 1.0, 0.95); }
      let lum = mix(0.27, 0.86, pow(h3.x, 0.85));
      let dome = 0.84 + 0.3 * dot(e / r, toSun) * (0.4 + 0.6 * dn) - 0.3 * pow(dn, 5.0);
      out.col = lum * tint * dome * (0.95 + 0.1 * h3.z);
      out.id = h3.w; out.hit = smoothstep(1.0, 0.93, dn);
    }
  } } }
  return out;
}
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let pm = pos.xy / ${COB}.0 * ${COB_M};
  let sp = hh(floor(pos.xy), 3.0);
  var col = vec3f(0.36, 0.355, 0.34) * (0.85 + 0.3 * sp.x);
  var id = 0.5;
  let L = array<vec4f, 4>(vec4f(0.03, 280.0, 0.15, 0.45), vec4f(0.07, 120.0, 0.2, 0.5), vec4f(0.14, 60.0, 0.22, 0.5), vec4f(0.3, 28.0, 0.2, 0.52));
  let P = array<f32, 4>(0.7, 0.85, 0.8, 0.42);
  for (var l = 0; l < 4; l++) {
    let s = stones(pm, L[l].x, L[l].y, 11.0 + f32(l) * 19.0, L[l].z, L[l].w, P[l]);
    col *= s.shade;
    col = mix(col, s.col * (0.96 + 0.08 * sp.y), s.hit);
    id = mix(id, s.id, step(0.5, s.hit));
  }
  return vec4f(col, id);
}`;

const RINGS = 8;
const waterFrag = (P: boolean, M = false): string => /* wgsl */ `
struct U {
  origin: vec2f, size: vec2f,
  time: f32, pxm: f32, show: f32, over: f32,
  cam: vec4f,    // xc, v0, sinP, cosP
  lat: vec4f,    // field: x of column 0, z of row 0, 1 / cell, level0
  latN: vec4f,   // 1 / W, 1 / H, W, H
  sun: vec4f,    // toward the sun (x north, y up, z east); strength
  sky: vec4f,    // rgb; gain on its Fresnel share
  body: vec4f,   // rgb; refraction
  kappa: vec4f,  // rgb per metre of depth; caustic
  tune: vec4f,   // slope RMS, facet sigma, sheen share, sheen sigma
  tune2: vec4f,  // period, lap, wet band, -
  wet: vec4f,
  fine: vec4f,   // fine ripples: RMS slope, tile m, the wind's axis (x, z)
  bedT: vec4f,   // own bed: takes over by this depth, across this band; its gain; the tile's m
  surf: vec4f,   // the sky's swing with a face's slope, foam, riffle, the depth's colour drawn steeper
  rings: array<vec4f, ${RINGS}>, // world x, z, start time, strength (0: none); radius in ringR
  ringR: array<vec4f, ${RINGS / 4}>,
  calm: array<vec4f, 4>, // page rectangles (device px: x0, y0, x1, y1) of calm water
  calmP: vec4f,          // how many; the feather, device px; boils on; the eddy line's foam and roughness
  calmP2: vec4f,         // the slick's tone: knee, ceiling (display-linear luminance); the slick's floor and band of depth, m
  vp: mat4x4f,           // ANY CAMERA (waterFrag(true)): world to clip, and back
  ivp: mat4x4f,
  pp: vec4f,             // the mirrored picture's gain, the target's width and height (px), 1 where the stored depth is reversed
  pp2: vec4f,            // two clip depths on a pixel's ray, the nearer first; the field's fade at its ends, m; -
  skyH: vec4f,           // the low sky a grazing ray mirrors (display-linear); the mirror's share of a ripple's lean
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var bed: texture_2d<f32>;
@group(0) @binding(2) var bedUp: texture_2d<f32>;
@group(0) @binding(3) var bedDn: texture_2d<f32>;
@group(0) @binding(4) var fieldA: texture_2d<f32>;
@group(0) @binding(5) var fieldB: texture_2d<f32>;
@group(0) @binding(6) var rip: texture_2d<f32>;
@group(0) @binding(7) var noise: texture_2d<f32>;
@group(0) @binding(8) var lin: sampler;
@group(0) @binding(9) var rep: sampler;
@group(0) @binding(10) var cob: texture_2d<f32>;
@group(0) @binding(11) var rip2: texture_2d<f32>;
@group(0) @binding(12) var repN: sampler;
${P ? `@group(0) @binding(13) var sdepth: ${M ? 'texture_depth_multisampled_2d' : 'texture_depth_2d'};` : ''}
// device px a metre of water at this pixel (the strips: the lens' own; any camera: from the pixel's footprint), and
// how far the mips are chosen as the strips choose them (the nearest level): 1 at the ride's lens
var<private> ppm: f32;
var<private> snap: f32;
${P ? `fn rp(t: texture_2d<f32>, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(t, rep, uv, mix(lod, floor(lod + 0.5), snap)) * 8.0 - 4.0; }
fn nt(uv: vec2f, tile: f32) -> vec4f { return textureSampleLevel(noise, rep, uv, max(log2(256.0 / (ppm * tile)), 0.0) * (1.0 - snap)); }
fn cb(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(cob, rep, uv, mix(lod, floor(lod + 0.5), snap)); }`
: `fn rp(t: texture_2d<f32>, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(t, repN, uv, lod) * 8.0 - 4.0; }
fn nt(uv: vec2f, tile: f32) -> vec4f { return textureSampleLevel(noise, rep, uv, 0.0); }
fn cb(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(cob, repN, uv, lod); }`}

fn fuv(x: f32, z: f32) -> vec2f { return (vec2f(x - u.lat.x, z - u.lat.y) * u.lat.z + 0.5) * u.latN.xy; }
fn hash2(n: f32) -> vec2f { return fract(sin(vec2f(n * 12.9898, n * 78.233)) * 43758.5453); }
// the depth through a cubic B-spline of the 0.5 m sheet (four bilinear taps): the waterline is one smooth contour
fn depthSmooth(uv: vec2f) -> f32 {
  let st = uv * u.latN.zw - 0.5;
  let i = floor(st); let f = st - i;
  let w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  let w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  let w3 = f * f * f / 6.0;
  let w2 = 1.0 - w0 - w1 - w3;
  let g0 = w0 + w1; let g1 = w2 + w3;
  let h0 = (i - 0.5 + w1 / g0) * u.latN.xy;
  let h1 = (i + 1.5 + w3 / g1) * u.latN.xy;
  return g0.y * (g0.x * textureSampleLevel(fieldA, lin, vec2f(h0.x, h0.y), 0.0).r + g1.x * textureSampleLevel(fieldA, lin, vec2f(h1.x, h0.y), 0.0).r)
       + g1.y * (g0.x * textureSampleLevel(fieldA, lin, vec2f(h0.x, h1.y), 0.0).r + g1.x * textureSampleLevel(fieldA, lin, vec2f(h1.x, h1.y), 0.0).r);
}
fn bedAt(p: vec2f) -> vec3f {
  let uv = vec2f(clamp(p.x, 0.5, u.size.x - 0.5), p.y) / u.size;
  ${P ? 'return textureSampleLevel(bed, lin, clamp(p, vec2f(0.5), u.pp.yz - 0.5) / u.pp.yz, 0.0).rgb;' : `if (p.y < 0.5) { return textureSampleLevel(bedUp, lin, vec2f(uv.x, uv.y + 1.0), 0.0).rgb; }
  if (p.y > u.size.y - 0.5) { return textureSampleLevel(bedDn, lin, vec2f(uv.x, uv.y - 1.0), 0.0).rgb; }
  return textureSampleLevel(bed, lin, uv, 0.0).rgb;`}
}
// one scale of the ripple field carried by the flow: two half-period phases cross-faded, each cycle a new place on the tile
fn layer(p: vec2f, vel: vec2f, tile: f32, turn: f32, sf: f32, stag: f32, jit: f32) -> vec4f {
  let c = cos(turn); let s = sin(turn);
  let T = u.tune2.x;
  let tt = u.time / T + stag + jit;
  let ph1 = fract(tt); let ph2 = fract(tt + 0.5);
  let w = abs(ph1 * 2.0 - 1.0);
  let q1 = p - vel * (sf * (ph1 - 0.5) * T);
  let q2 = p - vel * (sf * (ph2 - 0.5) * T);
  let lod = max(log2(${RIP}.0 / (ppm * tile)), 0.0);
  let a = rp(rip, vec2f(q1.x * c - q1.y * s, q1.x * s + q1.y * c) / tile + hash2(floor(tt) + stag * 17.0), lod);
  let b = rp(rip, vec2f(q2.x * c - q2.y * s, q2.x * s + q2.y * c) / tile + hash2(floor(tt + 0.5) + stag * 17.0 + 31.7), lod);
  let m = mix(a, b, w) / sqrt(w * w + (1.0 - w) * (1.0 - w));
  return vec4f(m.x * c + m.y * s, m.y * c - m.x * s, m.z, m.w);
}

// the fine wind ripples: their own narrow-band field, crests across the wind's axis, carried by the flow and running before the wind
fn fineLayer(p: vec2f, vel: vec2f, jit: f32) -> vec4f {
  let ax = u.fine.zw; let pr = vec2f(-ax.y, ax.x); let tile = u.fine.y;
  let T = u.tune2.x;
  let tt = u.time / T + 0.21 + jit;
  let ph1 = fract(tt); let ph2 = fract(tt + 0.5);
  let w = abs(ph1 * 2.0 - 1.0);
  let own = ax * (0.23 * u.time);
  let q1 = p - vel * ((ph1 - 0.5) * T) - own;
  let q2 = p - vel * ((ph2 - 0.5) * T) - own;
  let lod = max(log2(${RIP2}.0 / (ppm * tile)), 0.0);
  let a = rp(rip2, vec2f(dot(q1, ax), dot(q1, pr)) / tile + hash2(floor(tt) + 5.0), lod);
  let b = rp(rip2, vec2f(dot(q2, ax), dot(q2, pr)) / tile + hash2(floor(tt + 0.5) + 36.7), lod);
  let m = mix(a, b, w) / sqrt(w * w + (1.0 - w) * (1.0 - w));
  return vec4f(ax * m.x + pr * m.y, m.z, m.w);
}
// the cobble tile at a place: display-linear, each stone a tone of its own that differs where the tile comes round again
fn cobTap(q: vec2f, sc: f32, off: vec2f, k: f32, blur: f32) -> vec4f {
  let uv = q * (sc / u.bedT.w) + off;
  let lod = max(log2(${COB}.0 * sc / (ppm * u.bedT.w)), 0.0) + blur;
  let t = cb(uv, lod);
  let tone = 1.0 + 0.2 * cos(6.2832 * (t.a * 2.0 + fract(dot(floor(uv), vec2f(0.371, 0.713)) + k)));
  return vec4f(pow(t.rgb, vec3f(2.2)) * tone, t.a);
}
// the tile at one of two offsets by patch; where patches meet, the stone with the higher number lies on top, so every
// edge there is a stone's own outline (third round: no stone is cut)
fn cobPatch(q: vec2f, sc: f32, w: f32, k: f32, blur: f32) -> vec3f {
  if (w < 0.38) { return cobTap(q, sc, vec2f(0.0), k, blur).rgb; }
  if (w > 0.62) { return cobTap(q, sc, vec2f(0.37, 0.61), k + 0.31, blur).rgb; }
  let a = cobTap(q, sc, vec2f(0.0), k, blur); let b = cobTap(q, sc, vec2f(0.37, 0.61), k + 0.31, blur);
  if (a.a + (0.5 - w) * 4.2 >= b.a + (w - 0.5) * 4.2) { return a.rgb; }
  return b.rgb;
}
// THE BED under the water, from depth and place: cobbles where the water is shallow and quick, gravel and patches of
// sand where it is deep or slack; the tile laid at one of four offsets by patch so no row of it comes round
fn bedOwn(q: vec2f, d: f32, nv: vec4f, gr: vec4f, slack: f32) -> vec3f {
  // (deep water scatters: the stones blur and go toward one tone, never dots)
  let hz = 1.0 - exp(-1.5 * max(d - 0.55, 0.0));
  let blur = 2.2 * hz;
  // the grade: 1 the riffle's cobbles, falling with depth and in slack water, in patches (a stone-sized dither at their edges)
  if ((u32(u.tune2.w) & 1u) != 0u) { return vec3f(0.12); }
  let g = (1.0 - 0.62 * smoothstep(0.6, 1.5, d)) * mix(0.5, 1.0, slack) + (nv.b - 0.5) * 0.7 + (gr.b - 0.5) * 0.1;
  let flat = vec3f(0.115, 0.11, 0.1);
  if (g > 0.6) { return mix(cobPatch(q, 1.0, nv.r, 0.0, blur), flat, 0.8 * hz); }
  if (g > 0.3) { return mix(cobPatch(q + 1.3, 2.3, nv.g, 0.4, blur), flat, 0.8 * hz); }
  // the pool's floor and the slack: fine gravel going to sand
  let fine = cobPatch(q + 2.9, 5.3, nv.r, 0.7, blur);
  // (fourth round: the pool's floor goes nearly to one tone: its blurred stones stood as rows of dots)
  return mix(mix(fine, vec3f(0.19, 0.175, 0.15) * (0.6 + 2.4 * fine.g), 0.45 * smoothstep(0.3, 0.1, g)), flat, min(1.25 * hz, 0.96));
}

@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let sinP = u.cam.z; let cosP = u.cam.w;
${P ? `  // ANY CAMERA: the pixel's ray (two points of it from the clip volume) against the water's plane; the footprint of
  // the pixel on the water from the neighbours' places
  let ndc = vec2f(pos.x / u.pp.y * 2.0 - 1.0, 1.0 - pos.y / u.pp.z * 2.0);
  let hA = u.ivp * vec4f(ndc, u.pp2.x, 1.0); let hB = u.ivp * vec4f(ndc, u.pp2.y, 1.0);
  let rA = hA.xyz / hA.w;
  let rd = normalize(hB.xyz / hB.w - rA);
  let down = min(rd.y, -1e-5);
  let p0 = rA.xz + rd.xz * ((u.lat.w - rA.y) / down);
  let jx = dpdx(p0); let jy = dpdy(p0);
  let ja = dot(jx, jx); let jb = dot(jy, jy); let jc = dot(jx, jy);
  let jm = 0.5 * (ja + jb); let jr = sqrt(max(0.25 * (ja - jb) * (ja - jb) + jc * jc, 0.0));
  // (the strips' lens: a pixel is 1 / pxm across and 1.414 of that along; that long axis is the measure here, so the far
  // water is filtered along its length and the ride's lens gives the strips' own number)
  let foot = clamp(max(sqrt(max(jm - jr, 0.0)), sqrt(jm + jr) * sinP), 1e-4, 50.0);
  ppm = 1.0 / foot;
  let V = -rd;
  snap = 1.0 - smoothstep(0.02, 0.16, length(V - vec3f(0.0, sinP, cosP)));
  let bed0 = textureLoad(bed, vec2i(pos.xy), 0).rgb;
  if (rd.y > -0.004) { if (u.over > 0.5) { discard; } return vec4f(bed0, 1.0); }
  let fb = textureSampleLevel(fieldB, lin, fuv(p0.x, p0.y), 0.0);
  let lvl = u.lat.w + fb.a;
  let tW = (lvl - rA.y) / rd.y;
  let x = rA.x + rd.x * tW; let z = rA.z + rd.z * tW;
  let uvf = fuv(x, z);
  // the strips' page (device px) at this place: what is laid out by page position (the calm) lies where it will
  let G = vec2f((x - u.cam.x) * u.pxm + u.size.x * 0.5, (z * sinP - lvl * cosP - u.cam.y) * u.pxm);
  if (tW < 0.0 || min(uvf.x, uvf.y) < 0.0 || max(uvf.x, uvf.y) > 1.0) { if (u.over > 0.5) { discard; } return vec4f(bed0, 1.0); }
  // what stands in front of the water: the scene's own depth at the pixel and its four neighbours, each to its world
  // point and measured along the ray (a soft edge from five hard ones)
  var vis = 0.0;
  for (var i = 0; i < 5; i++) {
    let o = vec2i(i32(i == 1) - i32(i == 2), i32(i == 3) - i32(i == 4));
    let q = clamp(vec2i(pos.xy) + o, vec2i(0), vec2i(u.pp.yz) - vec2i(1));
    let sd = textureLoad(sdepth, q, 0);
    let hS = u.ivp * vec4f(ndc + vec2f(f32(o.x) * 2.0 / u.pp.y, -f32(o.y) * 2.0 / u.pp.z), sd, 1.0);
    let far = select(sd >= 1.0, sd <= 0.0, u.pp.w > 0.5);
    let ahead = dot(hS.xyz / hS.w - rA, rd);
    vis += select(smoothstep(-0.35 - 0.012 * tW, -0.1 - 0.004 * tW, ahead - tW), 1.0, far) * select(0.15, 0.4, i == 0);
  }
  if (vis <= 0.0) { if (u.over > 0.5) { discard; } return vec4f(bed0, 1.0); }
` : `  let bed0 = textureLoad(bed, vec2i(pos.xy), 0).rgb;
  let G = pos.xy + u.origin;
  ppm = u.pxm; snap = 1.0;
  let x = u.cam.x + (G.x - u.size.x * 0.5) / u.pxm;
  let v = u.cam.y + G.y / u.pxm;
  // the water's plane: its level here (a first look at the mean level's place is within centimetres)
  let fb = textureSampleLevel(fieldB, lin, fuv(x, (v + u.lat.w * cosP) / sinP), 0.0); // (the level moves the place by centimetres: the flow read here serves)
  let z = (v + (u.lat.w + fb.a) * cosP) / sinP;
  let uvf = fuv(x, z);
  let V = vec3f(0.0, sinP, cosP);
`}  let fa = textureSampleLevel(fieldA, lin, uvf, 0.0);
  var d = fa.r;
  let band = u.tune2.z;
  if (d < -0.25) { return vec4f(bed0, 1.0); }
  if (abs(d) < 0.14) { d = mix(depthSmooth(uvf), d, smoothstep(0.07, 0.14, abs(d))); }
  let p = vec2f(x, z);
  var dir = fb.xy / max(length(fb.xy), 0.2);
  // slack water and a slow return inside the eddy line under a steep bank
  let nz = nt(p / 37.0, 37.0);
  let nv = nt(p / 11.3 + 0.21, 11.3);
  var eddyAt = 2.1;
  if (fa.b > 0.01) { eddyAt = 1.3 + 1.6 * nt(vec2f(dot(p, dir) / 23.0, 0.37), 23.0).b; }
  let main = mix(1.0, smoothstep(eddyAt - 0.45, eddyAt + 0.45, fa.g), fa.b);
  let seam = fa.b * exp(-pow((fa.g - eddyAt) / 0.3, 2.0));
  let vel = dir * fb.z * mix(-0.12, 1.0, main);
  // rough and smooth water: standing streaks along the flow, the riffle over the shallows, the pool's glass and its slow slicks
  let st = nt(vec2f(dot(p, vec2f(-dir.y, dir.x)) / 2.3, dot(p, dir) / 19.0), 2.3).g;
  let shallow = 1.0 - smoothstep(0.12, 0.6, d);
  let pool = smoothstep(1.25, 1.5, d);
  let film = smoothstep(0.0, 0.06, d);
  // the riffle: quick broken water over the shallows well off the shore, in bands along the flow
  let rif = u.surf.z * smoothstep(0.05, 0.18, d) * (1.0 - smoothstep(0.32, 0.62, d)) * smoothstep(0.7, 2.2, fa.g) * smoothstep(0.3, 0.62, st * 0.5 + nz.g * 0.6);
  var boil = 0.0;
  if (pool > 0.0 && u.calmP.z > 0.5) {
    let b1 = nt(p / 6.1 + u.time * vec2f(0.011, 0.004), 6.1).b;
    let b2 = nt(p / 4.3 - u.time * vec2f(0.006, -0.009) + 0.37, 4.3).a;
    boil = smoothstep(0.24, 0.38, b1 * b2) * pool;
  }
  // CALM (third round): the glassy tongue under the rail's words
  var calm = 0.0;
  for (var i = 0; i < i32(u.calmP.x); i++) {
    let r = u.calm[i]; let F = u.calmP.y;
    let sd = max(max(r.x - G.x, G.x - r.z), max(r.y - G.y, G.y - r.w));
    if (sd < 1.6 * F) {
      // (its edge: two sizes of noise riding the current, so it is never the rectangle's)
      let cq = p - dir * (0.3 * u.time);
      let en = 0.62 * nt(cq / 4.7, 4.7).r + 0.38 * nt(cq / 1.3 + 0.4, 1.3).g;
      calm = max(calm, 1.0 - smoothstep(0.0, F, sd - en * 0.75 * F));
    }
  }
  // (fourth round) the slick is water behaving: none of it over the bar or in the thin shallows
  calm *= smoothstep(u.calmP2.z, u.calmP2.z + u.calmP2.w, d);
  // its slow swirls: streaks along the current, bent by a larger slow field, turning over in half a minute
  var swirl = 0.0;
  if (calm > 0.0) {
    let cq = p - dir * (0.22 * u.time);
    let wv = nt(cq / 6.3 + u.time * vec2f(0.004, -0.003), 6.3).rg - 0.5;
    let pe2 = vec2f(-dir.y, dir.x);
    let a1 = nt(vec2f(dot(cq, pe2) / 1.9, dot(cq, dir) / 5.5) + wv * 0.9, 1.9).b;
    let a2 = nt(vec2f(dot(cq, pe2) / 0.7, dot(cq, dir) / 2.6) - wv * 0.6 + u.time * 0.006, 0.7).a;
    swirl = smoothstep(0.1, 0.9, a1 * 0.65 + a2 * 0.35);
  }
  // the shallows' clear water (third round): the first decimetres are glass over the cobbles
  let clr = 1.0 - smoothstep(0.08, 0.5, d);
  var rough = 0.72 + 0.5 * (st - 0.5) + 0.5 * (nz.r - 0.5);
  rough = rough * mix(1.0, 0.5, pool) * (1.0 - 0.65 * boil) * mix(0.45, 1.0, main) + shallow * (0.2 + 0.3 * nz.g) + seam * 0.7 * u.calmP.w + rif * 0.8;
  rough = max(rough, 0.08) * film * (1.0 - (0.8 - 0.25 * swirl) * calm);
  let jit = nz.a * 0.5;
  let l0 = layer(p, vel, 8.0, 0.0, 1.0, 0.0, jit);
  let cut = u32(u.tune2.w);
  var l1 = vec4f(0.0); var l2 = vec4f(0.0); var l3 = vec4f(0.0);
  if ((cut & 32u) == 0u) { l1 = layer(p, vel, 3.1, 2.1, 1.12, 0.33, jit); }
  if ((cut & 8u) == 0u) { let c2 = cos(4.0); let s2 = sin(4.0); let q = p - u.fine.zw * (0.8 * u.time); let m = rp(rip, vec2f(q.x * c2 - q.y * s2, q.x * s2 + q.y * c2) / 19.0, max(log2(${RIP}.0 / (ppm * 19.0)), 0.0)); l2 = vec4f(m.x * c2 + m.y * s2, m.y * c2 - m.x * s2, m.z, m.w); }
  if ((cut & 2u) == 0u) { l3 = fineLayer(p, vel, jit); }
  let wF = 0.7 + 0.7 * shallow + 0.5 * seam;
  let wS = 0.5 + 0.6 * pool;
  var slopeB = (l0.xy + l1.xy * wF + l2.xy * wS) * (rough * u.tune.x);
  // THE HOOK: rings from a point (a fly line's touch, a rise), carried by the current
  for (var i = 0; i < ${RINGS}; i++) {
    let r = u.rings[i];
    if (r.w <= 0.0) { continue; }
    let age = u.time - r.z;
    if (age <= 0.0 || age > 3.5) { continue; }
    let rel = p - (r.xy + vel * age);
    let dist = length(rel);
    let front = u.ringR[i / 4][i % 4] + 0.3 * age;
    let e = (dist - front) / 0.16;
    slopeB += rel / max(dist, 0.01) * (sin((dist - front) * 52.0) * exp(-e * e) * exp(-age * 1.1) * 0.35 * r.w);
  }
  let fineA = u.fine.x * clamp(0.35 + 0.75 * rough, 0.0, 1.5) * film * (1.0 - calm);
  var slope = slopeB + l3.xy * fineA;
  // the riffle's standing wavelets (they hold their place over the stones) and its foam, streaked downstream, thinning as it deepens
  var rfoam = 0.0;
  let rifW = u.surf.z * smoothstep(0.05, 0.18, d) * (1.0 - smoothstep(0.45, 1.0, d)) * smoothstep(0.7, 2.2, fa.g) * smoothstep(0.3, 0.62, st * 0.5 + nz.g * 0.6) * (1.0 - calm);
  if (rifW > 0.01) {
    let pe = vec2f(-dir.y, dir.x);
    let m = rp(rip2, vec2f(dot(p, dir), dot(p, pe)) / 0.8, max(log2(${RIP2}.0 / (ppm * 0.8)), 0.0));
    slope += (dir * m.x + pe * m.y) * (0.2 * rif);
    // (patches of flecks a hand wide inside soft streaks a few metres long, both riding downstream)
    let sk = nt(vec2f(dot(p, pe) / 5.0, dot(p, dir) / 31.0 - u.time * 0.02), 5.0);
    let fk = nt(vec2f(dot(p, pe) / 1.1, dot(p, dir) / 1.5 - u.time * 0.4), 1.1);
    let thr = mix(0.6, 0.95, smoothstep(0.15, 0.9, d));
    rfoam = rifW * smoothstep(thr, thr + 0.2, sk.a) * smoothstep(0.6, 0.8, fk.g * 0.6 + fk.b * 0.4) * 0.6;
  }
  // the waterline breathes with the long ripples; a damp band stands over it
  let dL = d + u.tune2.y * (l2.w + 0.6 * l0.w) * film;
  let gr = nt(p / 0.9, 0.9);
  let grain = gr.r - 0.5;
  let damp = smoothstep(0.0, band * 0.35, d + band * (1.0 + 0.7 * grain));
  if (damp <= 0.0 && u.show < 0.5) { if (u.over > 0.5) { discard; } return vec4f(bed0, 1.0); }
  let wa = smoothstep(0.0, 0.012, dL);
  let dW = max(dL, 0.0);
  // the bed seen through the moving surface: the engine's picture in the first decimetres, then the module's own,
  // taking over stone by stone (a fine dither, never a line)
  // (the shift held to a calm surface's where the water is rough: broken water would smear the stones to dough)
  let refW = (slopeB * min(1.0, 0.8 / max(rough, 0.01)) + l3.xy * (fineA * 0.15)) * (u.body.a * min(dW, 0.8));
  let ownW = smoothstep(0.0, 1.0, ((dW - u.bedT.x) / u.bedT.y + 1.0 - gr.g * 0.75) / 0.25);
  var bl = vec3f(0.0);
  ${P ? `var shiftPx = vec2f(0.0);
  if (ownW < 1.0) { let c0 = u.vp * vec4f(x, lvl, z, 1.0); let c1 = u.vp * vec4f(x + refW.x, lvl, z + refW.y, 1.0); shiftPx = (c1.xy / c1.w - c0.xy / c0.w) * vec2f(0.5, -0.5) * u.pp.yz; }` : 'let shiftPx = refW * u.pxm * vec2f(1.0, sinP);'}
  if (ownW < 1.0) { bl = pow(bedAt(pos.xy + shiftPx), vec3f(2.2)) * mix(vec3f(1.0), mix(u.wet.rgb, vec3f(u.bedT.z), smoothstep(0.02, 0.25, dW)), damp); }
  if (ownW > 0.0) { bl = mix(bl, bedOwn(p + refW, dW, nv, gr, main) * u.bedT.z, ownW); }
  bl = mix(bl, vec3f(0.13, 0.13, 0.125), calm / 6.0);
  // foam flecks carried by the flow (two half-period phases, as the ripples)
  let T = u.tune2.x;
  let tt = u.time / T + jit;
  let ph1 = fract(tt); let ph2 = fract(tt + 0.5);
  let wf = abs(ph1 * 2.0 - 1.0);
  var fl = 0.0;
  if (seam > 0.02 && (u32(u.tune2.w) & 4u) == 0u) {
    let fq1 = (p - vel * ((ph1 - 0.5) * T)) + hash2(floor(tt) + 3.0) * 7.0;
    let fq2 = (p - vel * ((ph2 - 0.5) * T)) + hash2(floor(tt + 0.5) + 9.0) * 7.0;
    let f1 = nt(fq1 / 0.31, 0.31).a * nt(fq1 / 2.9, 2.9).r;
    let f2 = nt(fq2 / 0.31, 0.31).a * nt(fq2 / 2.9, 2.9).r;
    fl = mix(smoothstep(0.42, 0.5, f1), smoothstep(0.42, 0.5, f2), wf);
  }
  let brk = rif * smoothstep(1.3, 2.4, -(l1.z + 0.7 * l3.z));
  let foam = clamp(u.surf.y * (seam * fl * u.calmP.w + brk * 0.8 + rfoam * 1.2 * u.wet.a), 0.0, 0.8) * film * (1.0 - calm);
  if (u.show > 0.5) {
    if (u.show < 1.5) { return vec4f(vec3f(d / 2.0), 1.0); }
    if (u.show < 2.5) { return vec4f(dir * 0.5 + 0.5, fb.z / 2.0, 1.0); }
    if (u.show < 3.5) { return vec4f(slope * 2.0 + 0.5, rough * 0.5, 1.0); }
    if (u.show < 4.5) { return vec4f(fa.g / 20.0, fa.b, seam, 1.0); }
    if (u.show < 5.5) { return vec4f(pow(bedOwn(p, dW, nv, gr, main), vec3f(1.0 / 2.2)), 1.0); }
    return vec4f(rif, foam, ownW, 1.0);
  }
  // the sun's caustic net on the bed (the ripples' curvature focusing through the depth), fading with depth
  let curv = (l0.z + 1.3 * l1.z * wF) * rough;
  let caust = clamp(1.0 + u.kappa.a * curv * smoothstep(0.0, 0.2, dL) * (0.2 + 0.8 * exp(-dL / 0.55)), 0.55, 2.4);
  ${P ? `// (the path there and back: the sun's way down and the lens' way up after the surface bends it; 2.35 at the strips' lens)
  let path = 2.35 + inverseSqrt(1.0 - (1.0 - V.y * V.y) / 1.769) - inverseSqrt(1.0 - cosP * cosP / 1.769);` : 'let path = 2.35;'}
  let tr = exp(-u.kappa.rgb * ((dW + u.surf.w * dW * dW) * path));
  // (the light in the water's body gathers and thins under the ripples too, gently)
  let under = bl * caust * tr + u.body.rgb * (1.0 - tr) * (1.0 + 0.42 * clamp(curv, -1.8, 1.8));
  let n = normalize(vec3f(-slope.x, 1.0, -slope.y));
  // the sky on the water: a DECLARED lift over this lens' real 2.5 % (less over the shallows and on the pool's glass,
  // which mirrors the deep sky overhead), swung by each face's lean away from the lens
  // (a face leaning away mirrors the low bright sky, one leaning toward it lets the bed through)
  let share = u.sky.a * mix(0.5, 1.0, smoothstep(0.1, 0.8, d)) * (1.0 - 0.8 * pool * mix(1.0, 0.6, rough)) * (1.0 - 0.8 * clr) * (1.0 - 0.6 * calm);
${P ? `  // ANY CAMERA: the true Fresnel share of the flat surface at this pixel's angle OVER its value at the strips' lens
  // takes the picture over from the declared share (which is all of it at the strips' angle): mostly sky when low
  let fAt = 0.02 + 0.98 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0); let f45 = 0.02 + 0.98 * pow(1.0 - sinP, 5.0);
  let fx = clamp((fAt - f45) / (1.0 - f45), 0.0, 1.0);
  let hv = V.xz / max(length(V.xz), 1e-3);
  let fres = clamp((fx + share * (1.0 - fx)) * (1.0 + u.surf.x * (1.0 - fx) * (dot(slopeB, hv) + 0.5 * dot(l3.xy, hv) * fineA)), 0.02, mix(0.9, 0.985, fx)) * film;
  let low = clamp((sinP - V.y) / sinP, 0.0, 1.0);
  var skyB = mix(u.sky.rgb, u.skyH.rgb, low * low);
  // what a low ray really mirrors: the scene's own picture where the mirrored direction (taken as far away) is in
  // the frame (his sky and its clouds, the range, the tree line over the bar), its lean with the ripples kept small
  let mr = reflect(rd, normalize(vec3f(-slopeB.x * u.skyH.a, 1.0, -slopeB.y * u.skyH.a)));
  let cm = u.vp * vec4f(mr, 0.0);
  if (cm.w > 1e-6 && low > 0.1) {
    let sm = cm.xy / cm.w * vec2f(0.5, -0.5) + 0.5;
    let on = smoothstep(-0.02, 0.1, min(sm.x, 1.0 - sm.x)) * smoothstep(-0.05, 0.3, sm.y) * step(sm.y, 1.0) * smoothstep(0.1, 0.7, low);
    if (on > 0.0) { skyB = mix(skyB, pow(textureSampleLevel(bed, lin, clamp(sm, vec2f(0.004), vec2f(0.996)), 0.0).rgb, vec3f(2.2)) * u.pp.x, on); }
  }
  let vy = max(V.y, 0.06);` : `  let fres = clamp(share * (1.0 + u.surf.x * (slopeB.y + 0.5 * l3.y * fineA)), 0.02, 0.9) * film;
  let skyB = u.sky.rgb; let vy = sinP;`}
  let R = reflect(-V, n);
  let L = normalize(u.sun.xyz);
  // (brighter toward the sun's side of the sky, deeper overhead: a ripple's two faces mirror different sky)
  let skyC = skyB * clamp(1.0 + 3.2 * (dot(R, L) - dot(reflect(-V, vec3f(0.0, 1.0, 0.0)), L)), 0.35, 2.4);
  // the sun's glints (Cox-Munk): the pixel's facets round its slope that turn the sun into the lens
  let Hh = normalize(V + L);
  let ds = -Hh.xz / max(Hh.y, 0.05) - slope;
  let dd = dot(ds, ds);
${P ? `  // the ripples a far pixel holds whole: what the mips took out of the slope comes back as the facets' spread, so the
  // sun's glitter goes from sparks to a sheen with distance instead of going out
  let w2 = 2.0 / ppm;
  let lost = vec4f(log(w2 / 0.04) / log(50.0), log(w2 / 0.015) / log(52.0), log(w2 / 0.095) / log(50.0), log(w2 / 0.06) / log(2.33));
  let lc = clamp(lost, vec4f(0.0), vec4f(1.0));
  let ra = rough * u.tune.x;
  let ev = (1.0 - snap) * 0.5 * (ra * ra * (lc.x + wF * wF * lc.y + wS * wS * lc.z) + fineA * fineA * lc.w);` : '  let ev = 0.0;'}
  let s1 = u.tune.y * u.tune.y + ev; let s2 = u.tune.w * u.tune.w * rough * rough + 1e-4 + ev;
  let shn = u.tune.z * (1.0 - 0.85 * clr);
  let pdf = (1.0 - shn) * exp(-dd / (2.0 * s1)) / (6.2832 * s1) + shn * exp(-dd / (2.0 * s2)) / (6.2832 * s2);
  let fh = 0.02 + 0.98 * pow(1.0 - max(dot(V, Hh), 0.0), 5.0);
  let glint = min(u.sun.w * fh * pdf / (4.0 * vy * pow(max(Hh.y, 0.05), 4.0)), ${P ? 'mix(6.0, 0.28, (1.0 - snap) * smoothstep(0.0, 0.45, lc.x))' : '6.0'}) * film * step(0.0, L.y) * (1.0 - calm);
  var col = under * (1.0 - fres) + skyC * fres + vec3f(1.0, 0.97, 0.9) * glint;
  col = mix(col, vec3f(0.8, 0.84, 0.86), foam);
  // (a slick mirrors less sky and shows the water's depth: its tone held under what light ink needs, a soft knee)
  let Y = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  if (calm > 0.0 && Y > u.calmP2.x) { col *= mix(1.0, min(u.calmP2.x + (Y - u.calmP2.x) * 0.3, u.calmP2.y) / Y, calm); }
  // (the swirls only ever darken: the ceiling stands)
  col *= 1.0 - 0.26 * calm * swirl;
${P ? `  // the field's ends (the river runs off the cut): the water goes to the flat mirror of the sky there, never a line
  let endM = min(min(uvf.x, 1.0 - uvf.x) * u.latN.z, min(uvf.y, 1.0 - uvf.y) * u.latN.w) / u.lat.z;
  col = mix(skyB * (0.35 + 0.65 * fx), col, smoothstep(0.0, u.pp2.z, endM));
  return vec4f(mix(bed0, pow(mix(bl, col, wa), vec3f(1.0 / 2.2)), vis), 1.0);` : '  return vec4f(pow(mix(bl, col, wa), vec3f(1.0 / 2.2)), 1.0);'}
}`;
const WATER_FRAG = waterFrag(false);

/** One frame of the river for ANY camera (river.paintCamera). Everything is the size of the target. */
export interface RiverCameraFrame {
  /** the target's view (the preferred canvas format) and its size, px */
  view: any; width: number; height: number;
  /** the scene's picture for this camera WITHOUT the island's water, as shown (a GPUTexture, display-encoded): the
   *  bed seen through the shallows, and what is written where there is no water (load false) */
  colour: any;
  /** the scene's depth for this camera (a GPUTexture with a depth aspect; one sample, or several: the first is read): what stands in front of the water */
  depth: any;
  /** projection x view, and its inverse (three's column-major elements; world: x north, y up, z east) */
  viewProj: ArrayLike<number>; invViewProj: ArrayLike<number>;
  /** the stored depth is reversed (three's reversedDepthBuffer) */
  reversed: boolean;
  /** true: the target already holds the scene's picture, and only pixels with water are written */
  load?: boolean;
  /** the water's time, s (default the river's own clock) */
  time?: number;
}

export interface RiverOptions {
  field: RiverField;
  width: number; height: number; pxm: number; dpr: number;
  xc: number; v0: number; sinP: number; cosP: number;
  sun: [number, number, number];
  still?: boolean; margin?: number; look?: Partial<RiverLook>;
  /** hosted: no canvas of its own and no loop (see the head) */
  host?: boolean;
  /** the calm rectangles' feather, CSS px (80) */
  calmFeather?: number;
  /** seconds; the default is this module's own clock from its mount */
  clock?: () => number;
}
interface Piece { k: number; canvas: HTMLCanvasElement | null; ctx: any | null; bed: any; ubuf: any; bind: any | null; stale: boolean }
type Rect = { x: number; y: number; w: number; h: number };

export function mountRiver(dev: any, o: RiverOptions) {
  const g = globalThis as any, TU = g.GPUTextureUsage, BU = g.GPUBufferUsage;
  const format: string = (navigator as any).gpu.getPreferredCanvasFormat();
  const W = o.width, H = o.height, F = o.field;
  const look: RiverLook = { ...RIVER_LOOK, ...(o.look ?? {}) };
  const mod = (code: string): any => dev.createShaderModule({ code });
  const vert = mod(VERT);
  const pipe = (frag: string, fmt: string): any => dev.createRenderPipeline({ layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, fragment: { module: mod(frag), entryPoint: 'f', targets: [{ format: fmt }] }, primitive: { topology: 'triangle-list' } });
  const lin = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const rep = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
  const repN = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'nearest', addressModeU: 'repeat', addressModeV: 'repeat' });
  const quad = (p: any, bind: any, view: any): void => {
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    pass.setPipeline(p); pass.setBindGroup(0, bind); pass.draw(3); pass.end();
    dev.queue.submit([enc.finish()]);
  };
  // ---- the field's two sheets
  const sheet = (data: Uint16Array): any => {
    const t = dev.createTexture({ size: [F.W, F.H], format: 'rgba16float', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
    dev.queue.writeTexture({ texture: t }, data, { bytesPerRow: F.W * 8, rowsPerImage: F.H }, [F.W, F.H]);
    return t;
  };
  const fieldA = sheet(F.a), fieldB = sheet(F.b);
  // ---- the ripple field, baked on the GPU once, with its mips
  const levels = Math.log2(RIP) + 1;
  const mipOf: Record<string, any> = {};
  const mips = (tex: any, fmt: string, levels: number): void => {
    const mip = (mipOf[fmt] ??= pipe(MIP_FRAG, fmt));
    for (let l = 1; l < levels; l++) {
      quad(mip, dev.createBindGroup({ layout: mip.getBindGroupLayout(0), entries: [{ binding: 0, resource: tex.createView({ baseMipLevel: l - 1, mipLevelCount: 1 }) }, { binding: 1, resource: lin }] }), tex.createView({ baseMipLevel: l, mipLevelCount: 1 }));
    }
  };
  const bake = pipe(BAKE_FRAG, 'rgba8unorm');
  /** a ripple field of WAVES waves with whole wave vectors on the tile, `pick` giving each its (mx, my, amplitude) */
  const ripples = (res: number, seed0: number, pick: (rnd: () => number) => [number, number, number] | null): any => {
    const lv = Math.log2(res) + 1;
    const tex = dev.createTexture({ size: [res, res], format: 'rgba8unorm', mipLevelCount: lv, usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
    let seed = seed0;
    const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const wv = new Float32Array(4 + WAVES * 4), used = new Set<string>();
    let n = 0, s2 = 0, c2 = 0, h2 = 0;
    while (n < WAVES) {
      const w = pick(rnd);
      if (!w) continue;
      const [mx, my, amp] = w, key = `${mx},${my}`, k = Math.hypot(mx, my);
      if (used.has(key)) continue;
      used.add(key);
      wv.set([mx, my, amp, rnd()], 4 + n * 4);
      s2 += amp * amp / 2; c2 += amp * amp * k * k / 2; h2 += amp * amp / (k * k) / 2;
      n++;
    }
    wv.set([1 / Math.sqrt(s2), 1 / Math.sqrt(c2), 1 / Math.sqrt(h2), res], 0);
    const buf = dev.createBuffer({ size: wv.byteLength, usage: BU.UNIFORM | BU.COPY_DST });
    dev.queue.writeBuffer(buf, 0, wv);
    quad(bake, dev.createBindGroup({ layout: bake.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: buf } }] }), tex.createView({ baseMipLevel: 0, mipLevelCount: 1 }));
    mips(tex, 'rgba8unorm', lv);
    return tex;
  };
  // wavelengths from 4 cm to 2 m on the 8 m tile; the slope's amplitude falling gently with the wave number
  const ripT = ripples(RIP, 977, (rnd) => {
    const m = 4 * Math.pow(50, rnd()), th = rnd() * Math.PI * 2;
    const mx = Math.round(m * Math.cos(th)), my = Math.round(m * Math.sin(th)), k = Math.hypot(mx, my);
    return k < 3 || k > 205 ? null : [mx, my, Math.pow(k, -0.35) * (0.5 + rnd())];
  });
  // the fine wind ripples: 6 to 14 cm on their tile (look.fineTile, 1.7 m), long-crested (within some 12 degrees of the wind's axis)
  const rip2T = ripples(RIP2, 5519, (rnd) => {
    const m = 12 * Math.pow(2.3, rnd()), th = (rnd() + rnd() + rnd() - 1.5) * 0.3 + (rnd() < 0.5 ? Math.PI : 0);
    const mx = Math.round(m * Math.cos(th)), my = Math.round(m * Math.sin(th));
    return mx === 0 && my === 0 ? null : [mx, my, 0.6 + 0.8 * rnd()];
  });
  // the bed's cobbles
  const cobLv = Math.log2(COB) + 1;
  const cobT = dev.createTexture({ size: [COB, COB], format: 'rgba8unorm', mipLevelCount: cobLv, usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
  {
    const cp = pipe(COB_FRAG, 'rgba8unorm');
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: cobT.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    pass.setPipeline(cp); pass.draw(3); pass.end();
    dev.queue.submit([enc.finish()]);
    mips(cobT, 'rgba8unorm', cobLv);
  }
  // the wind's axis: the mean downstream direction of the wet field (the valley's line)
  const wind: [number, number] = [0, 0];
  for (let j = 0; j < F.H; j += 6) for (let i = 0; i < F.W; i += 6) {
    const q = F.sample(F.x0 + i * F.cell, F.z0 + j * F.cell);
    if (q.depth > 0.3) { wind[0] += q.dir[0]; wind[1] += q.dir[1]; }
  }
  { const l = Math.hypot(wind[0], wind[1]) || 1; wind[0] /= l; wind[1] /= l; if (l === 1) wind[0] = 1; }
  // ---- four sheets of smooth tiling noise (256 x 256, three octaves each)
  const noiseT = dev.createTexture({ size: [256, 256], format: 'rgba8unorm', mipLevelCount: 9, usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT });
  {
    let seed = 4411;
    const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const px = new Uint8Array(256 * 256 * 4);
    for (let ch = 0; ch < 4; ch++) {
      const acc = new Float32Array(256 * 256);
      for (const [n, amp] of [[8, 0.55], [16, 0.3], [32, 0.15]] as [number, number][]) {
        const lat = new Float32Array(n * n).map(() => rnd());
        const sm = (t: number): number => t * t * (3 - 2 * t);
        for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
          const u = (i / 256) * n, v = (j / 256) * n, i0 = Math.floor(u), j0 = Math.floor(v), a = sm(u - i0), b = sm(v - j0), i1 = (i0 + 1) % n, j1 = (j0 + 1) % n;
          acc[j * 256 + i] += amp * ((lat[j0 * n + i0] * (1 - a) + lat[j0 * n + i1] * a) * (1 - b) + (lat[j1 * n + i0] * (1 - a) + lat[j1 * n + i1] * a) * b);
        }
      }
      // stretched to the whole range (the sum of octaves crowds the middle)
      for (let k = 0; k < 256 * 256; k++) px[k * 4 + ch] = Math.round(255 * Math.min(1, Math.max(0, (acc[k] - 0.5) * 1.9 + 0.5)));
    }
    dev.queue.writeTexture({ texture: noiseT }, px, { bytesPerRow: 1024, rowsPerImage: 256 }, [256, 256]);
    mips(noiseT, 'rgba8unorm', 9); // (the strips read level 0 alone; the camera's pass the level its footprint asks)
  }
  const water = pipe(WATER_FRAG, format);
  const none = dev.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT });

  const UN = 60 + RINGS * 4 + RINGS + 24 + 44;
  const data = new Float32Array(UN);
  const pieces = new Map<number, Piece>();
  const rings: { x: number; z: number; t: number; s: number; r: number }[] = [];
  let covers: Rect[] = [], calm: Rect[] = [];
  const t00 = performance.now();
  let frozen: number | null = o.still ? 0 : null;
  let show = 0, cutMask = 0;
  const now = (): number => frozen ?? (o.clock ? o.clock() : (performance.now() - t00) / 1000);
  const margin = o.margin ?? 600;

  const setBed = (k: number, canvas: HTMLCanvasElement | null, source: HTMLCanvasElement): void => {
    let P = pieces.get(k);
    if (!P) {
      let ctx: any = null;
      if (canvas && !o.host) {
        canvas.width = W; canvas.height = H;
        ctx = (canvas as any).getContext('webgpu');
        ctx.configure({ device: dev, format, alphaMode: 'opaque' });
      }
      P = { k, canvas, ctx, bed: dev.createTexture({ size: [W, H], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT }), ubuf: dev.createBuffer({ size: UN * 4, usage: BU.UNIFORM | BU.COPY_DST }), bind: null, stale: true };
      pieces.set(k, P);
    }
    dev.queue.copyExternalImageToTexture({ source }, { texture: P.bed }, [W, H]);
    for (const n of [k - 1, k, k + 1]) { const q = pieces.get(n); if (q) { q.stale = true; if (q.ctx) paint(q, now(), null); } }
  };
  const drop = (k: number): void => {
    const P = pieces.get(k);
    if (!P) return;
    pieces.delete(k);
    try { P.ctx?.unconfigure(); } catch { /* gone */ }
    P.bed.destroy(); P.ubuf.destroy();
    for (const n of [k - 1, k + 1]) { const q = pieces.get(n); if (q) q.stale = true; }
  };
  const bindFor = (P: Piece): any => {
    if (P.stale || !P.bind) {
      const up = pieces.get(P.k - 1), dn = pieces.get(P.k + 1);
      // (a neighbour not yet drawn: this piece's own edge rows stand in, the sampler clamps)
      P.bind = dev.createBindGroup({ layout: water.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: P.ubuf } },
        { binding: 1, resource: P.bed.createView() }, { binding: 2, resource: (up ?? P).bed.createView() }, { binding: 3, resource: (dn ?? P).bed.createView() },
        { binding: 4, resource: fieldA.createView() }, { binding: 5, resource: fieldB.createView() }, { binding: 6, resource: ripT.createView() }, { binding: 7, resource: noiseT.createView() },
        { binding: 8, resource: lin }, { binding: 9, resource: rep }, { binding: 10, resource: cobT.createView() }, { binding: 11, resource: rip2T.createView() }, { binding: 12, resource: repN },
      ] });
      P.stale = false;
    }
    return P.bind;
  };
  void none;
  /** The piece's rows [y0, y1) less the covers, as scissor rectangles (device px in the piece). */
  const open = (P: Piece, y0: number, y1: number): Rect[] => {
    const top = P.k * H;
    const holes = covers.map((c) => ({ x0: Math.ceil(c.x * o.dpr), x1: Math.floor((c.x + c.w) * o.dpr), y0: Math.ceil(c.y * o.dpr) - top, y1: Math.floor((c.y + c.h) * o.dpr) - top })).filter((h) => h.y1 > y0 && h.y0 < y1 && h.x1 > h.x0);
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h.y0, h.y1]).filter((y) => y > y0 && y < y1)])].sort((a, b) => a - b);
    const out: Rect[] = [];
    for (let i = 0; i + 1 < ys.length; i++) {
      const a = ys[i], b = ys[i + 1];
      const hs = holes.filter((h) => h.y0 <= a && h.y1 >= b).sort((p, q) => p.x0 - q.x0);
      let x = 0;
      for (const h of hs) { if (h.x0 > x) out.push({ x, y: a, w: Math.min(h.x0, W) - x, h: b - a }); x = Math.max(x, Math.min(h.x1, W)); }
      if (x < W) out.push({ x, y: a, w: W - x, h: b - a });
    }
    return out;
  };
  const fill = (top: number, t: number, load: boolean): Float32Array => {
    const d = data;
    d[0] = 0; d[1] = top; d[2] = W; d[3] = H;
    d[4] = t; d[5] = o.pxm; d[6] = show; d[7] = load ? 1 : 0;
    d[8] = o.xc; d[9] = o.v0; d[10] = o.sinP; d[11] = o.cosP;
    d[12] = F.x0; d[13] = F.z0; d[14] = 1 / F.cell; d[15] = F.level0;
    d[16] = 1 / F.W; d[17] = 1 / F.H; d[18] = F.W; d[19] = F.H;
    d[20] = o.sun[0]; d[21] = o.sun[1]; d[22] = o.sun[2]; d[23] = look.glint;
    d.set(look.sky, 24); d[27] = look.skyGain;
    d.set(look.body, 28); d[31] = look.refract;
    d.set(look.kappa, 32); d[35] = look.caustic;
    d[36] = look.slope; d[37] = look.facet; d[38] = look.sheen; d[39] = look.sheenSigma;
    d[40] = look.period; d[41] = look.lap; d[42] = look.wetBand; d[43] = cutMask;
    d.set(look.wet, 44); d[47] = look.riffleFoam;
    d[48] = look.fine; d[49] = look.fineTile; d[50] = wind[0]; d[51] = wind[1];
    d[52] = look.bedDepth; d[53] = look.bedBand; d[54] = look.bedGain; d[55] = COB_M;
    d[56] = look.skyMod; d[57] = look.foam; d[58] = look.riffle; d[59] = look.deepen;
    for (let i = 0; i < RINGS; i++) { const q = rings[i], j = 60 + i * 4; if (q) { d[j] = q.x; d[j + 1] = q.z; d[j + 2] = q.t; d[j + 3] = q.s; d[60 + RINGS * 4 + i] = q.r; } else d[j + 3] = 0; }
    const c0 = 60 + RINGS * 4 + RINGS, sy = window.scrollY;
    for (let i = 0; i < 4; i++) { const r = calm[i]; if (r) { d[c0 + i * 4] = r.x * o.dpr; d[c0 + i * 4 + 1] = (r.y + sy) * o.dpr; d[c0 + i * 4 + 2] = (r.x + r.w) * o.dpr; d[c0 + i * 4 + 3] = (r.y + r.h + sy) * o.dpr; } }
    d[c0 + 16] = Math.min(calm.length, 4); d[c0 + 17] = (o.calmFeather ?? 80) * o.dpr; d[c0 + 18] = look.boil ? 1 : 0; d[c0 + 19] = look.eddy;
    d[c0 + 20] = look.calmKnee; d[c0 + 21] = look.calmMax; d[c0 + 22] = look.calmFloor; d[c0 + 23] = look.calmBand;
    return d;
  };
  const paint = (P: Piece, t: number, band: [number, number] | null, view: any = null, load = false): number => {
    dev.queue.writeBuffer(P.ubuf, 0, fill(P.k * H, t, load));
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: view ?? P.ctx.getCurrentTexture().createView(), loadOp: load ? 'load' : 'clear', storeOp: 'store', clearValue: [0.3, 0.33, 0.33, 1] }] });
    pass.setPipeline(water); pass.setBindGroup(0, bindFor(P));
    let px = 0;
    const rects = band ? open(P, Math.max(0, Math.floor(band[0])), Math.min(H, Math.ceil(band[1]))) : [{ x: 0, y: 0, w: W, h: H }];
    for (const r of rects) { if (r.w <= 0 || r.h <= 0) continue; pass.setScissorRect(r.x, r.y, r.w, r.h); pass.draw(3); px += r.w * r.h; }
    pass.end();
    dev.queue.submit([enc.finish()]);
    return px;
  };

  // ---- ANY CAMERA (the room's opening move): the same water for a camera given by its matrices, the whole target
  const camPipes: any[] = [null, null];
  let camBuf: any = null, camBind: any = null, camKey: unknown[] = [];
  const paintCamera = (f: RiverCameraFrame): void => {
    // (a depth with several samples a pixel, the engine's own frame under MSAA: its first sample is read)
    const ms = (f.depth.sampleCount ?? 1) > 1 ? 1 : 0;
    const camPipe = (camPipes[ms] ??= pipe(waterFrag(true, ms === 1), format));
    camBuf ??= dev.createBuffer({ size: UN * 4, usage: BU.UNIFORM | BU.COPY_DST });
    const d = fill(0, f.time ?? now(), !!f.load), c1 = 60 + RINGS * 4 + RINGS + 24;
    d.set(f.viewProj, c1); d.set(f.invViewProj, c1 + 16);
    d[c1 + 32] = look.mirror; d[c1 + 33] = f.width; d[c1 + 34] = f.height; d[c1 + 35] = f.reversed ? 1 : 0;
    // two clip depths on every pixel's ray: the near plane, and the depth of a point some 150 m down the middle ray
    // (an orthographic lens stores depth evenly to a far plane that may lie under the ground; a perspective one crowds it at the near)
    const iv = f.invViewProj, m = f.viewProj, zn = f.reversed ? 1 : 0, zf = 1 - zn;
    const un = (z: number): [number, number, number] => { const w = iv[11] * z + iv[15]; return [(iv[8] * z + iv[12]) / w, (iv[9] * z + iv[13]) / w, (iv[10] * z + iv[14]) / w]; };
    const a = un(zn), b = un(zf * 0.999 + zn * 0.001), len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = Math.min(150, len / 2) / len;
    const qx = a[0] + (b[0] - a[0]) * g, qy = a[1] + (b[1] - a[1]) * g, qz = a[2] + (b[2] - a[2]) * g;
    d[c1 + 36] = zn; d[c1 + 37] = (m[2] * qx + m[6] * qy + m[10] * qz + m[14]) / (m[3] * qx + m[7] * qy + m[11] * qz + m[15]);
    d[c1 + 38] = look.endFade; d[c1 + 39] = 0;
    d.set(look.skyLow, c1 + 40); d[c1 + 43] = look.mirrorLean;
    dev.queue.writeBuffer(camBuf, 0, d);
    if (camKey[0] !== f.colour || camKey[1] !== f.depth) {
      camKey = [f.colour, f.depth];
      camBind = dev.createBindGroup({ layout: camPipe.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: camBuf } }, { binding: 1, resource: f.colour.createView() },
        { binding: 4, resource: fieldA.createView() }, { binding: 5, resource: fieldB.createView() }, { binding: 6, resource: ripT.createView() }, { binding: 7, resource: noiseT.createView() },
        { binding: 8, resource: lin }, { binding: 9, resource: rep }, { binding: 10, resource: cobT.createView() }, { binding: 11, resource: rip2T.createView() },
        { binding: 13, resource: f.depth.createView({ aspect: 'depth-only' }) },
      ] });
    }
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: f.view, loadOp: f.load ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    pass.setPipeline(camPipe); pass.setBindGroup(0, camBind); pass.draw(3); pass.end();
    dev.queue.submit([enc.finish()]);
  };

  // ---- the loop: the pieces in the window (and the margin), each its rows there less the covers
  const stat = { frames: 0, scriptMs: 0, worstMs: 0, painted: 0, px: 0, passes: 0 };
  let running = true, was = new Set<number>();
  const visible = (): { P: Piece; band: [number, number] }[] => {
    const y0 = (window.scrollY - margin) * o.dpr, y1 = (window.scrollY + window.innerHeight + margin) * o.dpr;
    const out: { P: Piece; band: [number, number] }[] = [];
    for (const P of pieces.values()) { const top = P.k * H; if (top + H > y0 && top < y1) out.push({ P, band: [y0 - top, y1 - top] }); }
    return out;
  };
  const frame = (): void => {
    if (!running) return;
    requestAnimationFrame(frame);
    if (frozen !== null && !dirty) return;
    dirty = false;
    const a0 = performance.now(), t = now(), vis = visible(), seen = new Set<number>();
    while (rings.length && t - rings[0].t > 4) rings.shift();
    let px = 0;
    for (const { P, band } of vis) { px += paint(P, t, band); seen.add(P.k); }
    // a piece that has left the margin is left whole (nothing cleared behind a cover's old place)
    for (const k of was) if (!seen.has(k)) { const P = pieces.get(k); if (P) paint(P, t, null); }
    was = seen;
    const ms = performance.now() - a0;
    stat.frames++; stat.scriptMs += ms; stat.painted = vis.length; stat.px = px;
    if (ms > stat.worstMs) stat.worstMs = ms;
  };
  let dirty = true;
  if (!o.host) requestAnimationFrame(frame);
  // held time (reduced motion, a check): the picture still follows the scroll's margin
  window.addEventListener('scroll', () => { dirty = true; }, { passive: true });

  return {
    setBed, drop, pieces, stat, look, now, device: dev, format,
    /** ANY CAMERA: this river for a camera given by its matrices, into a whole target (see RiverCameraFrame; the
     *  room's call sequence is at the head of _wyoming-room-river-camera.ts, which makes the two textures). */
    paintCamera,
    /** HOSTED: piece k's water into the host's canvas texture (its whole height less the covers), this frame. */
    over: (k: number, view: any, load: boolean): number => {
      const P = pieces.get(k);
      if (!P) return 0;
      const a0 = performance.now(), px = paint(P, now(), [0, H], view, load), ms = performance.now() - a0;
      stat.scriptMs += ms; stat.px += px; stat.passes++;
      return px;
    },
    has: (k: number): boolean => pieces.has(k),
    setCovers: (r: Rect[]): void => { covers = r; dirty = true; },
    /** CALM WATER: up to four WINDOW rectangles (CSS px; the rail's text block) inside which the surface is a glassy
     *  slick (no glints, low ripple slope, the bed's contrast down a sixth, its tone held under look.calmMax, slow
     *  swirls that only darken it), feathered over calmFeather CSS px with an edge that drifts with the flow. Fourth
     *  round: NONE of it in water under look.calmFloor (0.2 m), all of it by calmFloor + calmBand (0.45 m): over the
     *  bar and the thin shallows the rectangle shows the river as it is, and the room's ink must be dark there.
     *  Call on resize; the scroll is read each paint. */
    setCalm: (r: Rect[]): void => { calm = r.slice(0, 4); dirty = true; },
    /** THE HOOK (see the head): rings from a page point (CSS px), now. */
    ring: (pageX: number, pageY: number, radius = 0.05, strength = 1): void => {
      const x = o.xc + (pageX * o.dpr - W / 2) / o.pxm, v = o.v0 + (pageY * o.dpr) / o.pxm;
      rings.push({ x, z: (v + F.level0 * o.cosP) / o.sinP, t: now(), s: strength, r: radius });
      while (rings.length > RINGS) rings.shift();
    },
    /** The world point of the water under a page point (CSS px), and the field there. */
    at: (pageX: number, pageY: number) => {
      const x = o.xc + (pageX * o.dpr - W / 2) / o.pxm, v = o.v0 + (pageY * o.dpr) / o.pxm, z = (v + F.level0 * o.cosP) / o.sinP;
      return { x, z, ...F.sample(x, z) };
    },
    freeze: (t: number | null): void => { frozen = t; dirty = true; },
    show: (n: number): void => { show = n; dirty = true; },
    /** a check's switch: terms of the picture off by bits (1 the own bed's tile, 2 the fine ripples, 4 foam, 8 the long ripples, 32 the short) */
    cut: (n: number): void => { cutMask = n; dirty = true; },
    repaint: (): void => { const t = now(); for (const { P, band } of visible()) paint(P, t, band); },
    /** GPU ms one frame of water costs: the window's pieces painted n times in a frame, timed to the GPU's end, against once. */
    bench: async (n = 8, rounds = 6): Promise<{ one: number; many: number; perFrameMs: number; pieces: number; px: number }> => {
      let px = 0;
      const run = async (m: number): Promise<number> => {
        let best = 1e9;
        for (let r = 0; r < rounds; r++) {
          await new Promise((res) => requestAnimationFrame(() => res(null)));
          await dev.queue.onSubmittedWorkDone();
          const a0 = performance.now(), t = now();
          for (let i = 0; i < m; i++) { px = 0; for (const { P, band } of visible()) px += paint(P, t + i * 0.01, band); }
          await dev.queue.onSubmittedWorkDone();
          best = Math.min(best, performance.now() - a0);
        }
        return best;
      };
      const one = await run(1), many = await run(n);
      return { one, many, perFrameMs: (many - one) / (n - 1), pieces: visible().length, px };
    },
    stop: (): void => { running = false; },
  };
}
export type River = ReturnType<typeof mountRiver>;

// =====================================================================================================================
// THE LAB PAGE: the river stretch at the room's lens (copied from _wyoming-room.ts: the parallel lens, the pieces),
// with no cover and no tilt. Switches: ?pitch=45 ?ppm=100 ?bar=0.3 (the far bar's edge that share down the first
// screen) ?screens=4 ?boxes=0 (no grey boxes) ?covers=0 (paint under the boxes too) ?t=3.2 (time held) ?show=1..4
// (depth, flow, slope and roughness, shore and bank) ?water=0 (the bed alone) ?sky=1 ?slope= ?glint= ?sheen= ?hud=1
import { PerspectiveCamera } from 'three/webgpu';
import { mountIsland } from '../../islands/index';
import makeDef, { setPoses, setSheetsBase } from '../../islands/wyoming/def';
import { BEND_POSE } from '../../islands/wyoming/bend';
import { axes } from '../../islands/wyoming/views';
import { mountRiverCamera } from './_wyoming-room-river-camera';

export async function startRiverLab(): Promise<void> {
  const RAD = Math.PI / 180;
  const q = new URLSearchParams(location.search);
  const num = (k: string, d: number): number => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches || q.get('still') === '1';
  const PITCH = num('pitch', 45), ppm = num('ppm', 100), D = num('D', 400);
  const P = PITCH * RAD, sinP = Math.sin(P), cosP = Math.cos(P);
  const screens = num('screens', 4.5), ahead = num('ahead', 2), behind = num('behind', 1);
  const W = window.innerWidth, H = window.innerHeight;
  const host = document.getElementById('island') as HTMLElement;
  const rideEl = document.getElementById('ride') as HTMLElement;
  const page = document.getElementById('page') as HTMLElement;
  const hud = document.getElementById('hud') as HTMLElement;
  history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  const poses = Object.values(import.meta.glob('../../islands/wyoming/data/poses.json', { eager: true, import: 'default' }))[0];
  if (poses) setPoses(poses as any);
  const bend = Object.values(import.meta.glob('../../islands/wyoming/data/bend.json', { eager: true, import: 'default' }))[0] as any;
  const base = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/_islands/wyoming/`;
  setSheetsBase(base);
  const sp = new URLSearchParams();
  sp.set('view', 'bend'); sp.set('t', '0'); sp.set('tier', '0'); sp.set('sageTris', String(num('sageTris', 6_000_000)));
  // ?tilt=1: the room's opening move's cameras (copied from _wyoming-room.ts: its path, its lens, its page top) with
  // this river painted for them (_wyoming-room-river-camera.ts); window.__river.tilt
  const tiltOn = q.get('tilt') === '1';
  if (tiltOn) sp.set('lip', q.get('lip') ?? '0');
  const search = `?${sp.toString()}`;
  const handle = await mountIsland(host, makeDef(search), { search });
  const ctx = handle.ctx;
  ctx.rig.locked = true;
  handle.pause();
  const cam = ctx.camera as PerspectiveCamera;
  const wy = (window as any).__wyoming;
  const sage = wy.sage, trees = wy.trees;
  const engineCanvas = ctx.renderer.domElement as HTMLCanvasElement;
  const device = (ctx.renderer as any).backend?.device;
  if (!device) throw new Error('the river needs the engine on WebGPU');

  // the island's water surface (the stand-in and its faces at the cut) off: the pieces hold the bed
  const hidden: string[] = [], waterMeshes: any[] = [];
  (ctx.scene as any).traverse((m: any) => { if (typeof m.name === 'string' && /^wyoming bend water/.test(m.name)) { m.visible = false; hidden.push(m.name); waterMeshes.push(m); } });

  const pj = { hh: H / ppm / 2, k: 0, c: D };
  cam.updateProjectionMatrix = (): void => {
    const hw = pj.hh * cam.aspect;
    cam.projectionMatrix.makeOrthographic(-hw, hw, pj.hh, -pj.hh, cam.near, cam.far, cam.coordinateSystem, (cam as any).reversedDepth);
    if (pj.k > 0) {
      // (the room's lens: the perspectivity k in the last row; _wyoming-room.ts)
      const e = cam.projectionMatrix.elements, n = cam.near, f = cam.far, k = pj.k, al = 1 - k * pj.c;
      const N = -e[10] * n + e[14], F = -e[10] * f + e[14];
      const A = (N * (al + k * n) - F * (al + k * f)) / (f - n);
      e[14] = N * (al + k * n) + A * n; e[10] = A; e[11] = -k; e[15] = al;
    }
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  };
  const dsc = ctx.def.descent as { position: [number, number, number] };
  const x0 = dsc.position[0], z0 = dsc.position[2];
  const xc = x0 + num('dn', 0);
  const profile: [number, number][] = [];
  for (let dz = -140; dz <= 200; dz += 0.5) profile.push([dz, ctx.heightAt(xc, z0 + dz)]);
  const yBluff = ctx.heightAt(x0, z0);
  const yWater = dsc.position[1] - 13.68; // bend.json pose.eye_over_water_m
  let barDz = -62, footDz = -10;
  {
    const wet = (y: number): boolean => y <= yWater + 0.15;
    let i = profile.findIndex((p) => p[0] >= 0);
    while (i > 0 && !wet(profile[i][1])) i--;
    footDz = profile[i][0];
    while (i > 0 && wet(profile[i][1])) i--;
    barDz = profile[i][0];
  }
  const v0 = (z0 + barDz) * sinP - yWater * cosP - (num('bar', tiltOn ? 0.1 : 0.3) * H) / ppm;
  const total = Math.round(screens * H), N = Math.ceil(total / H);
  rideEl.style.height = page.style.height = `${total}px`;
  const boxes: Rect[] = [];
  if (q.get('boxes') !== '0') {
    const col = Math.min(1320, W * 0.66), gap = 24;
    let y = H * 0.8, first = true;
    while (y + col / 1.5 < total - H * 0.2) {
      const w = first ? col : (col - gap) / 2;
      for (let i = 0; i < (first ? 1 : 2); i++) {
        const b = document.createElement('div');
        const r = { x: Math.round((W - col) / 2 + i * (w + gap)), y: Math.round(y), w: Math.round(w), h: Math.round(w / 1.5) };
        b.className = 'ph';
        b.style.cssText = `top:${r.y}px;left:${r.x}px;width:${r.w}px;height:${r.h}px`;
        page.appendChild(b);
        boxes.push(r);
      }
      y += w / 1.5 + H * (first ? 0.55 : 0.75);
      first = false;
    }
  }
  const vcOf = (k: number): number => v0 + ((k + 0.5) * H) / ppm;
  const fovRide = (2 * Math.atan(H / ppm / 2 / D)) / RAD;
  const placeRide = (vc: number): void => {
    const ty = yBluff, tz = (vc + ty * cosP) / sinP;
    pj.k = 0; pj.c = D;
    handle.setCamera({ position: [xc, ty + D * sinP, tz + D * cosP], target: [xc, ty, tz], fov: fovRide });
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  };

  let onDrawn: (() => void) | null = null;
  ctx.onFrame(() => { if (onDrawn) { const f = onDrawn; onDrawn = null; queueMicrotask(f); } });
  const drawOnce = (): Promise<void> => new Promise((res) => { onDrawn = res; ctx.requestFrame(); });
  const gpuDone = (): Promise<void> => device.queue.onSubmittedWorkDone();
  const lens = new PerspectiveCamera();
  lens.matrixAutoUpdate = false;
  const WIDE = 1.25;
  const slot = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  const choose = async (): Promise<void> => {
    let t = performance.now();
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
        sage.update(0, 0, lens);
        if (sage.stats().pending === 0 && i > 0) break;
        if (performance.now() - t > 4) { await slot(); t = performance.now(); }
      }
    }
    if (trees) for (let i = 0; i < 400; i++) {
      trees.update(0, 0, cam, engineCanvas.height);
      if (trees.stats().pending === 0) break;
      if (performance.now() - t > 4) { await slot(); t = performance.now(); }
    }
  };

  // ---- the river
  const cut = wy.info().cut as { e0: number; n0: number };
  const field = await loadRiverField(`${base}bend/`, bend.water, cut);
  const sd = ctx.sunDirection as { x: number; y: number; z: number };
  const dprDev = engineCanvas.height / H;
  const lookArg: Partial<RiverLook> = {};
  // every key of the look from the query: a number, or three with commas (?body=0.03,0.1,0.12); ?skyc= is the sky's colour (the engine reads ?sky= itself)
  for (const k of Object.keys(RIVER_LOOK) as (keyof RiverLook)[]) {
    const name = k === 'sky' ? 'skyc' : k;
    if (!q.has(name)) continue;
    const v = (q.get(name) as string).split(',').map(Number);
    if (v.every(Number.isFinite)) (lookArg as any)[k] = v.length === 1 ? v[0] : v;
  }
  const live = q.get('water') !== '0';
  const river = mountRiver(device, {
    field, width: engineCanvas.width, height: engineCanvas.height, pxm: ppm * dprDev, dpr: dprDev, xc, v0, sinP, cosP,
    sun: [sd.x, sd.y, sd.z], still: reduce, look: lookArg, margin: num('margin', 200),
  });
  if (q.get('calm') === '1') river.setCalm([{ x: 22, y: 20, w: 308, h: 580 }]);
  if (q.get('rail') === '1') {
    const r = document.createElement('div');
    r.style.cssText = 'position:fixed;left:22px;top:20px;width:308px;height:580px;color:#f4f1e8;font:13px/1.5 Inter,system-ui,sans-serif;z-index:3;pointer-events:none';
    r.innerHTML = '<div style="font-size:20px">Wyoming</div><div style="font-size:11px;margin:10px 0 22px">Snake River, 8 August, 2:41 pm</div>' + Array.from({ length: 9 }, (_, i) => `<p style="margin:0 0 14px">A caption in light ink, line ${i + 1}: the bar, the cutbank, the riffle off the point, the pool below it.</p>`).join('');
    document.body.appendChild(r);
  }
  if (q.has('t')) river.freeze(num('t', 0));
  if (q.has('show')) river.show(num('show', 0));
  if (q.get('covers') !== '0') river.setCovers(boxes);
  // the engine's ground against the field's (the bed sheet is the island's heightfield: this should be 0)
  const yCheck = [-50, -40, -30, -20].map((dz) => +(ctx.heightAt(xc, z0 + dz) - (field.sample(xc, z0 + dz).level - field.sample(xc, z0 + dz).depth)).toFixed(3));

  interface Piece { k: number; el: HTMLCanvasElement; state: 'empty' | 'drawing' | 'done'; ms: number }
  const pieces: Piece[] = [];
  const mk = (k: number): HTMLCanvasElement => {
    const el = document.createElement('canvas');
    el.style.cssText = `top:${k * H}px;width:${W}px;height:${H}px`;
    el.width = 0; el.height = 0;
    return el;
  };
  for (let k = 0; k < N; k++) { const el = mk(k); rideEl.appendChild(el); pieces.push({ k, el, state: 'empty', ms: 0 }); }
  let busy = false;
  const drawn: { k: number; ms: number }[] = [];
  const drawPiece = async (p: Piece): Promise<void> => {
    busy = true;
    p.state = 'drawing';
    const a = performance.now();
    placeRide(vcOf(p.k));
    await choose();
    await drawOnce();
    if (live) river.setBed(p.k, p.el, engineCanvas);
    else { p.el.width = engineCanvas.width; p.el.height = engineCanvas.height; (p.el.getContext('2d') as CanvasRenderingContext2D).drawImage(engineCanvas, 0, 0); }
    await gpuDone();
    p.ms = performance.now() - a;
    p.state = 'done';
    drawn.push({ k: p.k, ms: Math.round(p.ms) });
    busy = false;
  };
  const want = (): Piece | null => {
    const y = window.scrollY, c = (y + H / 2) / H - 0.5;
    const lo = Math.floor(y / H) - behind, hi = Math.floor((y + H - 1) / H) + ahead;
    let best: Piece | null = null, bd = 1e9;
    for (const p of pieces) {
      if (p.k < lo - 1 || p.k > hi + 1) {
        if (p.state === 'done') {
          // a canvas keeps its context for life: a dropped piece gets a new element
          river.drop(p.k);
          const el = mk(p.k); p.el.replaceWith(el); p.el = el; p.state = 'empty';
        }
        continue;
      }
      if (p.k < lo || p.k > hi || p.state !== 'empty') continue;
      const d = Math.abs(p.k - c) - (p.k > c ? 0.25 : 0);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  let hold = false; // the tilt's poses have the engine: no piece is drawn
  const pump = (): void => {
    if (!busy && !hold) { const p = want(); if (p) void drawPiece(p); }
    requestAnimationFrame(pump);
  };
  const settled = async (): Promise<boolean> => { for (let i = 0; i < 900; i++) { if (!busy && !want()) return true; await new Promise((r) => setTimeout(r, 30)); } return false; };
  pump();
  // a click on open water: the hook's ring
  window.addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest?.('.ph')) river.ring(e.pageX, e.pageY); });
  if (q.get('hud') === '1') { hud.style.display = 'block'; setInterval(() => { const s = river.stat; hud.textContent = `pieces ${pieces.map((p) => (p.state === 'done' ? '#' : p.state === 'drawing' ? '+' : '.')).join('')} y ${Math.round(scrollY)} painted ${s.painted} (${(s.px / 1e6).toFixed(1)} Mpx) script ${(s.scriptMs / Math.max(s.frames, 1)).toFixed(2)} ms`; }, 250); }
  // ---- ?tilt=1: the move's cameras (the room's poseAt, copied) and the river for them
  type V3 = [number, number, number];
  let tilt: any = null;
  if (tiltOn) {
    const gov = ctx.governor as any;
    const vcWin = v0 + (0.5 * H) / ppm;
    const eye0: V3 = [x0, dsc.position[1], z0];
    const fwd = (heading: number, pitch: number): V3 => { const f = axes(heading, pitch, 0).fwd; return [f[1], f[2], f[0]]; };
    const A1: V3 = [xc, yBluff, (vcWin + yBluff * cosP) / sinP];
    const f0 = fwd(BEND_POSE.heading, BEND_POSE.pitch);
    const d0 = Math.min(300, Math.max(30, (A1[0] - eye0[0]) * f0[0] + (A1[1] - eye0[1]) * f0[1] + (A1[2] - eye0[2]) * f0[2]));
    const A0: V3 = [eye0[0] + f0[0] * d0, eye0[1] + f0[1] * d0, eye0[2] + f0[2] * d0];
    const focal0 = BEND_POSE.focalPx * Math.max(W / BEND_POSE.width, H / BEND_POSE.height);
    const m0 = focal0 / d0;
    const turn = ((270 - BEND_POSE.heading + 540) % 360) - 180;
    const KPOW = num('kpow', 1);
    const poseAt = (v: number) => {
      const k = Math.pow(1 - v, KPOW) / d0;
      const c = Math.min(k > 0 ? 1 / k : Infinity, D);
      const hh = H / 2 / (m0 * Math.pow(ppm / m0, v));
      const pitch = BEND_POSE.pitch + (-PITCH - BEND_POSE.pitch) * v;
      const f = fwd(BEND_POSE.heading + turn * v, pitch);
      const A: V3 = [A0[0] + (A1[0] - A0[0]) * v, A0[1] + (A1[1] - A0[1]) * v, A0[2] + (A1[2] - A0[2]) * v];
      const position: V3 = [A[0] - f[0] * c, A[1] - f[1] * c, A[2] - f[2] * c];
      return { position, target: [A[0] + f[0] * 600, A[1] + f[1] * 600, A[2] + f[2] * 600] as V3, fov: (2 * Math.atan(hh / c)) / RAD, roll: BEND_POSE.roll * (1 - v), hh, k, c, pitch };
    };
    const place = (v: number): void => {
      if (v >= 1) { placeRide(vcWin); return; }
      const p = poseAt(v);
      pj.hh = p.hh; pj.k = p.k; pj.c = p.c;
      handle.setCamera({ position: p.position, target: p.target, fov: p.fov, roll: p.roll });
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
    };
    // ?skip=sage|plants: those meshes left out of the depth draw (its cost against what then fails to cover the water)
    const skipRe = q.get('skip') === 'sage' ? /^sage / : q.get('skip') === 'plants' ? /^(sage .*)?$/ : null; // (the trees' meshes carry no name)
    const names = new Map<string, number>();
    (ctx.scene as any).traverse((m: any) => { if (m.isMesh || m.isInstancedMesh) names.set(m.name, (names.get(m.name) ?? 0) + 1); });
    const skipList = (): any[] => { const out: any[] = []; if (skipRe) (ctx.scene as any).traverse((m: any) => { if ((m.isMesh || m.isInstancedMesh) && skipRe.test(m.name) && m.visible) out.push(m); }); return out; };
    const rc = mountRiverCamera(river, ctx as any, { skip: skipRe ? skipList : undefined, depth: q.get('depth') === 'draw' ? 'draw' : 'frame' });
    const tc = rc.canvas as HTMLCanvasElement;
    tc.style.zIndex = '4'; tc.style.visibility = 'hidden';
    document.body.appendChild(tc);
    const shot = (c: HTMLCanvasElement, scale: number, rect: [number, number, number, number] | null, type: string): string => {
      const [rx, ry, rw, rh] = rect ?? [0, 0, c.width, c.height];
      const o = document.createElement('canvas');
      o.width = Math.round(rw * scale); o.height = Math.round(rh * scale);
      const g = o.getContext('2d') as CanvasRenderingContext2D;
      g.imageSmoothingQuality = 'high';
      g.drawImage(c, rx, ry, rw, rh, 0, 0, o.width, o.height);
      return o.toDataURL(type, 0.93);
    };
    let island = '';
    tilt = {
      rc, poseAt, place, canvas: tc, names: () => [...names.entries()], info: () => ({ d0, m0, turn, A0, A1, tier: gov.tier, size: [engineCanvas.width, engineCanvas.height], pose: BEND_POSE }),
      /** Stand at s (0 his pose, 1 the ride) at the governor's `tier` (2: the move's half pixels), the sage at
       *  `tris`, and paint the river for that camera. `keep`: also keep the island's own frame (islandShot). */
      at: async (s: number, tier = 2, tris = 1_150_000, keep = false, water = false): Promise<void> => {
        hold = true;
        while (busy) await new Promise((r) => setTimeout(r, 30));
        tc.style.visibility = 'visible';
        if (sage) sage.budget.triangles = tier ? tris : num('sageTris', 6_000_000);
        if (gov.tier !== tier) { gov.set(tier, gov.lock, 'the river lab'); await drawOnce(); await gpuDone(); }
        for (const m of waterMeshes) m.visible = water;
        place(s);
        await choose();
        await new Promise<void>((res) => { onDrawn = () => { if (!water) rc.draw(); if (keep || water) island = shot(engineCanvas, 1, null, 'image/png'); res(); }; ctx.requestFrame(); });
        await gpuDone();
      },
      /** back to the pieces */
      leave: async (): Promise<void> => {
        tc.style.visibility = 'hidden';
        if (sage) sage.budget.triangles = num('sageTris', 6_000_000);
        for (const m of waterMeshes) m.visible = false;
        if (gov.tier !== 0) { gov.set(0, gov.lock, 'the river lab'); await drawOnce(); await gpuDone(); }
        hold = false;
      },
      /** the camera's picture as painted at time t (null: now): a data URL of the device-px rectangle, scaled */
      grab: (t: number | null, rect: [number, number, number, number] | null = null, scale = 1, type = 'image/jpeg'): string => {
        if (t !== null) river.freeze(t);
        rc.repaint();
        return shot(tc, scale, rect, type);
      },
      islandShot: (): string => island,
      /** his photograph as the room's cover lays it (object-fit: cover), at the window's device px times scale */
      photo: async (scale = 1): Promise<string> => {
        const img = new Image();
        img.src = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/photos/${BEND_POSE.photo}/3200.webp`;
        await img.decode();
        const o = document.createElement('canvas');
        o.width = Math.round(W * dprDev * scale); o.height = Math.round(H * dprDev * scale);
        const g = o.getContext('2d') as CanvasRenderingContext2D, k = Math.max(o.width / img.naturalWidth, o.height / img.naturalHeight);
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, (o.width - img.naturalWidth * k) / 2, (o.height - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
        return o.toDataURL('image/jpeg', 0.93);
      },
    };
  }
  (window as any).__river = {
    river, pieces, drawn, settled, field, tilt,
    /** The window at page y (CSS px) as painted at time t (null: now): a JPEG data URL of the device-px rectangle
     *  [x, y, w, h] of the window, scaled by `scale`. Read from the pieces' canvases in the task that painted them. */
    grab: async (pageY: number, t: number | null, rect: [number, number, number, number] | null = null, scale = 1, type = 'image/jpeg'): Promise<string> => {
      if (Math.abs(window.scrollY - pageY) > 0.5) { window.scrollTo(0, pageY); await settled(); await new Promise((r) => requestAnimationFrame(() => r(null))); }
      if (t !== null) river.freeze(t);
      const [rx, ry, rw, rh] = rect ?? [0, 0, engineCanvas.width, engineCanvas.height];
      const c = document.createElement('canvas');
      c.width = Math.round(rw * scale); c.height = Math.round(rh * scale);
      const g = c.getContext('2d') as CanvasRenderingContext2D;
      g.imageSmoothingQuality = 'high';
      river.repaint();
      const top = Math.round(pageY * dprDev);
      for (const p of pieces) if (p.state === 'done') g.drawImage(p.el, (0 - rx) * scale, (p.k * engineCanvas.height - top - ry) * scale, engineCanvas.width * scale, engineCanvas.height * scale);
      return c.toDataURL(type, 0.93);
    },
    info: () => ({ W, H, ppm, PITCH, v0, barDz, footDz, yWater, level0: field.level0, yCheck, fieldMs: Math.round(field.ms), hidden, sun: [sd.x, sd.y, sd.z], canvas: [engineCanvas.width, engineCanvas.height], states: pieces.map((p) => p.state), boxes, reduce,
      // the page y (CSS px) of the bar's edge and the cutbank's foot on the centre line
      barY: ((z0 + barDz) * sinP - yWater * cosP - v0) * ppm, footY: ((z0 + footDz) * sinP - yWater * cosP - v0) * ppm }),
  };
  console.log('river ready');
}
