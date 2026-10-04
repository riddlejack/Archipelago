// Sand to sea, lab: DSC_5107 as living ground. One WebGL2 canvas at device resolution draws the photograph (cover fit),
// the sand that really moves in it, and a sandworm breaching on the big far dune (after Villeneuve's Dune: Part Two).
//
// Debug parameters:
//   ?worm=breach:<0..1>  how far the worm has risen (default WORM_DEFAULT.breach); ?worm=0 hides it
//   ?at=<u>,<v>          where it breaks the sand, photo UV (default WORM_DEFAULT.at)
//   ?t=<seconds>         pin the clock (renders one frame)
//   ?veil=0              no blowing sand (veil and streamers)
//   ?body=0, ?dust=0     the worm's body, or its dust and falling sand, off (to judge the rest)
//   ?zoom=<u>,<v>,<k>    show the photograph magnified k times about photo uv (u, v): a 2x crop on a 1x screen
//   ?matte=1             the worm's visible body white on black, nothing else (to judge the silhouette); ?matte=2 the maw's opening
//   ?perf=1              frame and GPU time in the corner

import { VS, FS } from './_sand-to-sea-glsl';
import { bakeGround, groundAt, MAP_FT, PHOTO } from './_sand-to-sea-ground';

/** The wind, to be wired to the record: ERA5 at the dunes, 4 pm April 3 2025. Direction on screen comes from the photograph. */
export const WIND = { mph: 18, gustMph: 31, source: 'ERA5, Erg Chebbi, 2025-04-03 16:00 local (to be wired)' } as const;

/** The pinned still: the worm on the big far dune, its foot behind the mid ridge's crest. */
export const WORM_DEFAULT = { breach: 1, at: [0.445, 0.462] as [number, number] } as const;

const RENDITIONS = [
  { w: 2200, src: '/photos/_lab/sand-to-sea/dunes-5107-2200.jpg' },
  { w: 4400, src: '/photos/_lab/sand-to-sea/dunes-5107-4400.jpg' },
];

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.sqrt(dot(a, a));
const norm = (a: V3): V3 => mul(a, 1 / len(a));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rayDir = (u: number, v: number): V3 => norm([(u * PHOTO.w - PHOTO.w / 2) / PHOTO.fPx, (PHOTO.h / 2 - v * PHOTO.h) / PHOTO.fPx, 1]);
const toUv = (p: V3): [number, number] => [(p[0] / p[2] * PHOTO.fPx + PHOTO.w / 2) / PHOTO.w, (PHOTO.h / 2 - p[1] / p[2] * PHOTO.fPx) / PHOTO.h];

interface Debug { zoom: [number, number, number] | null; worm: boolean; breach: number; at: [number, number]; t: number | null; veil: boolean; perf: boolean; body: boolean; dust: boolean; matte: number }
function readDebug(): Debug {
  const q = new URLSearchParams(location.search);
  const w = q.get('worm');
  let worm = true, breach: number = WORM_DEFAULT.breach;
  if (w === '0' || w === 'off') worm = false;
  else if (w?.startsWith('breach:')) breach = Math.min(1, Math.max(0, Number(w.slice(7)) || 0));
  let at: [number, number] = [...WORM_DEFAULT.at];
  const a = q.get('at')?.split(',').map(Number);
  if (a && a.length === 2 && a.every(Number.isFinite)) at = [a[0], a[1]];
  const t = q.get('t');
  const z = q.get('zoom')?.split(',').map(Number);
  const zoom: [number, number, number] | null = z && z.length === 3 && z.every(Number.isFinite) ? [z[0], z[1], Math.max(1, z[2])] : null;
  return { zoom, worm, breach, at, t: t != null && Number.isFinite(Number(t)) ? Number(t) : null, veil: q.get('veil') !== '0', perf: q.get('perf') === '1', body: q.get('body') !== '0', dust: q.get('dust') !== '0', matte: Number(q.get('matte')) || 0 };
}

/**
 * The worm's pose in camera space (metres; x right, y up, z into the scene). After the worms of Dune: Part Two: a
 * thick blunt column (no neck), leaning a little downwind, its front end bent toward the camera so the maw faces us
 * as a wide ellipse; a low hump of its back breaks the face two body-widths upwind. The body is a tube round a spine
 * of three pieces: a straight column, an arc that tips the head toward the camera, a short straight head ending in
 * the cut of the maw. Breach slides the whole body up along the column and tips the head over as it rears.
 */
export const WORM_SHAPE = {
  R: 9.5,                // body radius, m (Erg Chebbi scale: the column about 19 m across)
  colLen: 11.5,            // column above the sand at full breach, m
  arcR: 13.3,            // bend radius at full breach, m
  tilt: 55,              // the head tipped toward the camera, degrees from the column
  headLen: 3.3,          // straight head after the bend, m
  lean: 24,              // the column leans downwind (left), degrees from vertical
  hump: { du: 0.115, dv: -0.024, ring: 0.9, peak: 1.05, tube: 0.4, yaw: 50 }, // the back: photo-uv offset of its ground point; ring radius, peak height and tube radius (x R); its turn toward the camera, degrees
} as const;

function wormFrame(at: [number, number], breach: number) {
  const g = groundAt(at[0], at[1]);
  const ft = Number.isFinite(g.ft) ? g.ft : 1500;
  const dist = ft * 0.3048;
  const B = mul(rayDir(at[0], at[1]), dist);
  const W = WORM_SHAPE;
  const R = W.R;
  const U: V3 = [0, 1, 0];
  const Fc = norm([-B[0], 0, -B[2]]);           // level, toward the camera
  const S = cross(Fc, U);                       // screen right
  const lean = (W.lean * Math.PI) / 180;
  const Dc = norm(sub(mul(U, Math.cos(lean)), mul(S, Math.sin(lean))));
  const Nb = Fc;                                // the bend's direction (perpendicular to Dc: Dc has no Fc part)
  const Bn = cross(Dc, Nb);
  const tiltMax = (W.tilt * Math.PI) / 180;
  const arcLen = W.arcR * tiltMax;
  // breach: the head tips over further as it rears
  const sm = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  // (already tipped toward the camera as it breaks the sand, so the rim comes up as a ring facing us, not a slab)
  const tilt = tiltMax * (0.72 + 0.28 * sm(0.45, 1, breach));
  const Rb = arcLen / tilt;
  const GN = norm([0.1, 0.72, -0.69]);          // the far dune's face, toward the camera
  // the pose at full height
  let P1 = add(B, mul(Dc, W.colLen));                       // top of the column, start of the bend
  let Cb = add(P1, mul(Nb, Rb));
  let P2 = add(Cb, add(mul(Nb, -Rb * Math.cos(tilt)), mul(Dc, Rb * Math.sin(tilt))));
  const Dh = norm(add(mul(Dc, Math.cos(tilt)), mul(Nb, Math.sin(tilt))));
  let M = add(P2, mul(Dh, W.headLen));                       // centre of the maw
  // 0 .. 0.26 the sand swells; then the head comes up out of the face (along its normal, so the bent head never
  // pokes out of the slope in front), the rim ring first; the column follows
  const x = Math.min(1, Math.max(0, (breach - 0.28) / 0.72));
  const rise = x < 0.35 ? 0.62 * x / 0.35 * (0.6 + 0.4 * x / 0.35) : 0.62 + 0.38 * sm(0.35, 1, x);
  const nh: V3 = sub(mul(Nb, Math.cos(tilt)), mul(Dc, Math.sin(tilt)));
  let hTop = -1e9;
  let pTop: V3 = M;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 2 * Math.PI;
    for (const c of [M, P2]) {
      const q = add(c, add(mul(Bn, Math.cos(a) * 1.3 * R), mul(nh, Math.sin(a) * 1.3 * R)));
      const h = dot(sub(q, B), GN);
      if (h > hTop) { hTop = h; pTop = q; }
    }
  }
  // it comes up mostly along its own column, with as much along the face's normal as keeps the bent head under the
  // sand until it breaks it
  const kc = 0.7 * (W.colLen + arcLen + W.headLen + 0.6 * R);
  const kn = Math.max(0, hTop - kc * dot(Dc, GN) + 0.2 * R);
  const sink = mul(add(mul(Dc, kc), mul(GN, kn)), -(1 - rise));
  const Mfull = M;
  P1 = add(P1, sink); Cb = add(Cb, sink); P2 = add(P2, sink); M = add(M, sink);
  const P0 = sub(P1, mul(Dc, W.colLen + 4 * R + (kc + kn) * (1 - rise) * 1.6));   // the column's foot, well under the sand
  const L = norm([0.8, 0.45, 0.35]);            // the sun: right, about 25 degrees up, a little behind the dunes
  // the hump: a ring of the back, centred under the face, arching along it
  const hu = at[0] + W.hump.du, hv = at[1] + W.hump.dv;
  const hd = rayDir(hu, hv);
  const Hg = mul(hd, dot(B, GN) / dot(hd, GN));
  // the loop stands upright out of the slope (a ring in the plane of the face's normal would be seen from above as a
  // dome) and is turned on its axis, so it is seen three-quarter on, diving toward us at one end and away at the other
  const yaw = (W.hump.yaw * Math.PI) / 180;
  const Hx = norm(add(mul(S, Math.cos(yaw)), mul(Fc, Math.sin(yaw))));
  const Rh = W.hump.ring * R, Rt = W.hump.tube * R;
  const peak = W.hump.peak * R * sm(0.35, 0.95, breach);
  const Hy = norm(sub(U, mul(Hx, dot(U, Hx))));
  // placed so its highest point stands 'peak' above the face (the face falls away toward the camera, so the turned
  // loop's near side would otherwise come up first); its plates stand proud of the tube: buried deeper until it rises
  const ringTop = (c: V3) => { let m = -1e9; for (let i = 0; i < 64; i++) { const a = (i / 64) * 2 * Math.PI; m = Math.max(m, dot(sub(add(c, mul(add(mul(Hx, Math.sin(a)), mul(Hy, Math.cos(a))), Rh)), B), GN) + Rt); } return m; };
  const HC0 = sub(Hg, mul(Hy, Rh + Rt));
  const HC = sub(HC0, mul(Hy, (ringTop(HC0) - (peak - 0.3 * Rt * (1 - sm(0.35, 0.95, breach)))) / dot(Hy, GN)));
  // where the back goes under the sand at each end (for the dust there), its top, and what bounds it
  const ringAt = (a: number, r: number): V3 => add(HC, mul(add(mul(Hx, Math.sin(a)), mul(Hy, Math.cos(a))), r));
  const hAt = (p: V3) => dot(sub(p, B), GN);
  let humpTop: V3 = ringAt(0, Rh + Rt), topH = -1e9;
  const humpPts: V3[] = [];
  const humpEnds: [V3, V3] = [Hg, Hg];
  let prevH = hAt(ringAt(-Math.PI, Rh));
  for (let i = 1; i <= 96; i++) {
    const a = -Math.PI + (i / 96) * 2 * Math.PI;
    const c = ringAt(a, Rh);
    const h = hAt(c);
    if (prevH < 0 && h >= 0) humpEnds[0] = c;
    if (prevH >= 0 && h < 0) humpEnds[1] = c;
    prevH = h;
    const o = ringAt(a, Rh + Rt);
    if (hAt(o) > topH) { topH = hAt(o); humpTop = o; }
    if (h > -Rt) humpPts.push(o, ringAt(a, Rh - Rt));
  }
  if (!humpPts.length) humpPts.push(Hg);
  // bounding spheres: the column and head; the back
  const sphere = (pts: V3[], pad: number): [number, number, number, number] => {
    let mid: V3 = [0, 0, 0];
    for (const p of pts) mid = add(mid, mul(p, 1 / pts.length));
    let rad = 0;
    for (const p of pts) rad = Math.max(rad, len(sub(p, mid)));
    return [...mid, rad + pad];
  };
  const bodyPts: V3[] = [B, P1, M, add(M, mul(U, R * 1.2))];
  const bound = sphere(bodyPts, 1.4 * R);
  const boundH = sphere(humpPts, 0.4 * R);
  const pts: V3[] = [...bodyPts, ...humpPts];
  // the sand swells where the head is about to break through (the maw's centre's path meets the face), then heaps
  // round the column
  // (where the head's highest point first reaches the surface)
  const sv = add(mul(Dc, kc), mul(GN, kn));
  // (centred a body-width up the slope from there, so the swell shows above the nearer ridge)
  const upSlope = norm(sub(U, mul(GN, dot(U, GN))));
  const mC = add(sub(pTop, mul(sv, hTop / Math.max(1e-3, dot(sv, GN)))), mul(upSlope, 1.1 * R));
  const moundC = add(mul(mC, 1 - sm(0.45, 0.9, breach)), mul(B, sm(0.45, 0.9, breach)));
  const moundH = R * (1.1 * sm(0.0, 0.3, breach) * (1 - 0.6 * sm(0.3, 0.6, breach)) + 0.1 * sm(0.5, 1, breach));
  const rimH = R * 0.42 * sm(0.35, 0.85, breach);
  // where anything of it can show: the points' projection, widened for dust (left, downwind) and the falling sand
  const uvs = pts.map(toUv);
  const mppU = dist / PHOTO.fPx;                // metres per full-size px at the worm
  const pu = (m: number) => m / mppU / PHOTO.w, pv = (m: number) => m / mppU / PHOTO.h;
  const box: [number, number, number, number] = [
    Math.min(...uvs.map((q) => q[0])) - pu(4.2 * R), Math.min(...uvs.map((q) => q[1])) - pv(0.9 * R),
    Math.max(...uvs.map((q) => q[0])) + pu(1.2 * R), Math.max(...uvs.map((q) => q[1])) + pv(1.2 * R),
  ];
  // the thumper: up the face to the right, upwind
  const tu = at[0] + 0.075, tv = at[1] - 0.028;
  const td = rayDir(tu, tv);
  const tt = dot(B, GN) / dot(td, GN);
  const TA = mul(td, tt);
  const TB = add(TA, [0, 2.2, 0]);
  return {
    ft, B, R, P0, P1, Cb, P2, M, Dc, Nb, Bn, Dh, Rb, tilt, headLen: W.headLen, colLen: len(sub(P1, P0)),
    HC, Hx, Hy, Rh, Rt, L, GN, bound, boundH, box, TA, TB, mound: [...moundC, moundH] as [number, number, number, number], rimH, humpEnds, humpTop, rise,
    headUv: toUv(M), baseUv: toUv(B), moundUv: toUv(moundC),
  };
}

export interface DunesHandle { destroy(): void }

export function mountDunes(host: HTMLElement): DunesHandle {
  const dbg = readDebug();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pinned = dbg.t != null || reduced;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  host.appendChild(canvas);
  const win = window as unknown as { __dunes?: Record<string, unknown>; __dunesShot?: () => string };
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  const fallback = (src: string) => { host.style.background = `center / cover no-repeat url(${src})`; };
  if (!gl) { fallback(RENDITIONS[1].src); return { destroy() { canvas.remove(); } }; }

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  };
  const link = (fs: string) => {
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(p));
    return p;
  };
  // two passes: the worm (its body, the dust clinging to it, its shadow) into its own target, at half the canvas's
  // resolution on a dense screen; then everything, taking the worm from that target with a small blur
  const progMain = link(FS);
  const progWorm = link(FS.replace('#version 300 es', '#version 300 es\n#define WORM_PASS'));
  let prog = progMain;
  const U = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>([[progMain, new Map()], [progWorm, new Map()]]);
  const u = (n: string) => { const m = U.get(prog)!; if (!m.has(n)) m.set(n, gl.getUniformLocation(prog, n)); return m.get(n)!; };

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const tex = (unit: number) => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  // the ground map, baked once
  const t0 = performance.now();
  const MW = 2048, MH = Math.round(2048 * PHOTO.h / PHOTO.w);
  const baked = bakeGround(MW, MH);
  const bakeMs = performance.now() - t0;
  tex(1);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, MW, MH, 0, gl.RGBA, gl.UNSIGNED_BYTE, baked.map);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  tex(2);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, baked.cw, 1, 0, gl.RGBA, gl.FLOAT, baked.crests);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  // the worm pass's targets
  const wormTex = [tex(3), tex(4)];
  for (const t of wormTex) {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
  const fbo = gl.createFramebuffer();
  let wormSize = [0, 0];
  const photoTex = tex(0);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const wf = wormFrame(dbg.at, dbg.breach);
  const timer = dbg.perf ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
  let perfEl: HTMLElement | null = null;
  if (dbg.perf) {
    perfEl = document.createElement('div');
    perfEl.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9;font:11px ui-monospace,monospace;color:#000;background:#fff8;padding:2px 6px;';
    document.body.appendChild(perfEl);
  }

  let photoW = 0;
  let loading = '';
  let ready = false;
  let dead = false;
  let raf = 0;
  let shown = true;
  let frameNo = 0;
  const frameTimes: number[] = [];
  let gpuMs = 0;
  let query: WebGLQuery | null = null;
  const start = performance.now();
  let last = 0;

  function size() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.max(1, Math.round(host.clientWidth * dpr)), ch = Math.max(1, Math.round(host.clientHeight * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const s = Math.max(cw / PHOTO.w, ch / PHOTO.h);
    const shownPx = PHOTO.w * s;                 // canvas px across the whole photograph
    const zk = dbg.zoom ? dbg.zoom[2] : 1;
    const want = RENDITIONS.find((r) => r.w >= shownPx * zk * 0.97) ?? RENDITIONS[RENDITIONS.length - 1];
    if (want.w > photoW && loading !== want.src) load(want);
    return { cw, ch, fx: cw / (PHOTO.w * s) / zk, fy: ch / (PHOTO.h * s) / zk, shownPx };
  }
  function load(r: { w: number; src: string }) {
    loading = r.src;
    const img = new Image();
    img.decoding = 'async';
    img.src = r.src;
    img.decode().then(() => {
      if (dead || r.w < photoW) return;
      gl!.activeTexture(gl!.TEXTURE0);
      gl!.bindTexture(gl!.TEXTURE_2D, photoTex);
      gl!.pixelStorei(gl!.UNPACK_FLIP_Y_WEBGL, false);
      gl!.pixelStorei(gl!.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGB8, gl!.RGB, gl!.UNSIGNED_BYTE, img);
      photoW = r.w;
      ready = true;
      kick(true);
    }).catch(() => fallback(r.src));
  }

  function uniforms(s: ReturnType<typeof size>, t: number, w: number, h: number) {
    gl!.uniform1i(u('uPhoto'), 0);
    gl!.uniform1i(u('uMap'), 1);
    gl!.uniform1i(u('uCrest'), 2);
    gl!.uniform2f(u('uRes'), w, h);
    gl!.uniform2f(u('uShown'), s.fx, s.fy);
    gl!.uniform2f(u('uCen'), dbg.zoom ? dbg.zoom[0] : 0.5, dbg.zoom ? dbg.zoom[1] : 0.5);
    gl!.uniform1f(u('uTexPerPx'), (photoW * s.fx) / s.cw);
    gl!.uniform1f(u('uT'), t);
    gl!.uniform3f(u('uWind'), WIND.mph, WIND.gustMph, 0);
    gl!.uniform2f(u('uMapFt'), MAP_FT[0], MAP_FT[1]);
    gl!.uniform1f(u('uVeilOn'), dbg.veil ? 1 : 0);
    gl!.uniform1f(u('uWormOn'), dbg.worm ? 1 : 0);
    gl!.uniform1f(u('uBodyOn'), dbg.body ? 1 : 0);
    gl!.uniform1f(u('uDustOn'), dbg.dust ? 1 : 0);
    gl!.uniform3fv(u('uB'), wf.B);
    gl!.uniform3fv(u('uP0'), wf.P0);
    gl!.uniform3fv(u('uP1'), wf.P1);
    gl!.uniform3fv(u('uCb'), wf.Cb);
    gl!.uniform3fv(u('uP2'), wf.P2);
    gl!.uniform3fv(u('uM'), wf.M);
    gl!.uniform3fv(u('uDc'), wf.Dc);
    gl!.uniform3fv(u('uNb'), wf.Nb);
    gl!.uniform3fv(u('uBn'), wf.Bn);
    gl!.uniform3fv(u('uDh'), wf.Dh);
    gl!.uniform4f(u('uSpine'), wf.Rb, wf.tilt, wf.headLen, wf.colLen);
    gl!.uniform3fv(u('uHC'), wf.HC);
    gl!.uniform3fv(u('uHx'), wf.Hx);
    gl!.uniform3fv(u('uHy'), wf.Hy);
    gl!.uniform2f(u('uHump'), wf.Rh, wf.Rt);
    gl!.uniform3fv(u('uGN'), wf.GN);
    gl!.uniform3fv(u('uL'), wf.L);
    gl!.uniform1f(u('uR'), wf.R);
    gl!.uniform1f(u('uMatte'), dbg.matte);
    gl!.uniform1f(u('uWormFt'), wf.ft);
    gl!.uniform1f(u('uBreach'), dbg.breach);
    gl!.uniform4fv(u('uBound'), wf.bound);
    gl!.uniform4fv(u('uBoundH'), wf.boundH);
    gl!.uniform4fv(u('uMound'), wf.mound);
    gl!.uniform1f(u('uRimH'), wf.rimH);
    gl!.uniform3fv(u('uHumpE0'), wf.humpEnds[0]);
    gl!.uniform3fv(u('uHumpE1'), wf.humpEnds[1]);
    gl!.uniform3fv(u('uHumpTop'), wf.humpTop);
    gl!.uniform4fv(u('uBox'), wf.box);
    gl!.uniform3fv(u('uThumpA'), wf.TA);
    gl!.uniform3fv(u('uThumpB'), wf.TB);
  }

  function render(t: number) {
    const s = size();
    if (!ready) return;
    // the worm pass: half resolution where the canvas has more than about one pixel per 1.6 of the photograph's
    const fpp = (PHOTO.w * s.fx) / s.cw;
    const k = fpp < 1.6 ? 0.5 : 1;
    const aw = Math.max(1, Math.ceil(s.cw * k)), ah = Math.max(1, Math.ceil(s.ch * k));
    if (timer && !query) { query = gl!.createQuery(); gl!.beginQuery(timer.TIME_ELAPSED_EXT, query!); }
    if (aw !== wormSize[0] || ah !== wormSize[1]) {
      wormSize = [aw, ah];
      for (const [i, tx] of wormTex.entries()) {
        gl!.activeTexture(gl!.TEXTURE3 + i);
        gl!.bindTexture(gl!.TEXTURE_2D, tx);
        gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, aw, ah, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
      }
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbo);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, wormTex[0], 0);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT1, gl!.TEXTURE_2D, wormTex[1], 0);
      gl!.drawBuffers([gl!.COLOR_ATTACHMENT0, gl!.COLOR_ATTACHMENT1]);
    }
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbo);
    gl!.viewport(0, 0, aw, ah);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    // only where anything of the worm can show
    const cen = dbg.zoom ? [dbg.zoom[0], dbg.zoom[1]] : [0.5, 0.5];
    const toPx = (uvx: number, uvy: number) => [((uvx - cen[0]) / s.fx + 0.5) * aw, (1 - ((uvy - cen[1]) / s.fy + 0.5)) * ah];
    const a = toPx(wf.box[0], wf.box[3]), b = toPx(wf.box[2], wf.box[1]);
    const x0 = Math.max(0, Math.floor(a[0]) - 1), y0 = Math.max(0, Math.floor(a[1]) - 1);
    const x1 = Math.min(aw, Math.ceil(b[0]) + 1), y1 = Math.min(ah, Math.ceil(b[1]) + 1);
    if (dbg.worm && x1 > x0 && y1 > y0) {
      gl!.enable(gl!.SCISSOR_TEST);
      gl!.scissor(x0, y0, x1 - x0, y1 - y0);
      prog = progWorm;
      gl!.useProgram(prog);
      uniforms(s, t, aw, ah);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      gl!.disable(gl!.SCISSOR_TEST);
    }
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, s.cw, s.ch);
    prog = progMain;
    gl!.useProgram(prog);
    uniforms(s, t, s.cw, s.ch);
    gl!.uniform1i(u('uWormA'), 3);
    gl!.uniform1i(u('uWormAux'), 4);
    gl!.uniform2f(u('uResA'), aw, ah);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    if (timer && query) {
      gl!.endQuery(timer.TIME_ELAPSED_EXT);
      const q = query;
      const poll = () => {
        if (dead) return;
        if (gl!.getQueryParameter(q, gl!.QUERY_RESULT_AVAILABLE)) { gpuMs = gl!.getQueryParameter(q, gl!.QUERY_RESULT) / 1e6; gl!.deleteQuery(q); query = null; }
        else setTimeout(poll, 4);
      };
      setTimeout(poll, 4);
    }
    frameNo++;
    win.__dunes = { ready: true, t, frame: frameNo, size: [s.cw, s.ch], photoW, gpuMs, avgMs: frameTimes.length ? frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length : 0, bakeMs, worm: { ft: wf.ft, headUv: wf.headUv, baseUv: wf.baseUv, moundUv: wf.moundUv, box: wf.box } };
  }

  function frame(now: number) {
    raf = 0;
    if (dead || !shown || document.hidden) return;
    if (last) { frameTimes.push(now - last); if (frameTimes.length > 90) frameTimes.shift(); }
    last = now;
    const t = pinned ? (dbg.t ?? 0) : (now - start) / 1000;
    render(t);
    if (perfEl && frameNo % 20 === 0) {
      const avg = frameTimes.reduce((a, b) => a + b, 0) / Math.max(1, frameTimes.length);
      perfEl.textContent = `frame ${avg.toFixed(1)} ms · gpu ${gpuMs.toFixed(2)} ms · ${canvas.width}x${canvas.height} · photo ${photoW}`;
    }
    if (!pinned || timer) raf = requestAnimationFrame(frame);
  }
  function kick(force = false) {
    if (force) last = 0;
    if (!raf && !dead && shown && !document.hidden) raf = requestAnimationFrame(frame);
  }
  win.__dunesShot = () => {
    render(pinned ? (dbg.t ?? 0) : (performance.now() - start) / 1000);
    return canvas.toDataURL('image/png');
  };

  // debug: n synchronous frames, each waited for on the GPU; ms per frame
  (win as unknown as { __dunesBench?: (n: number) => number }).__dunesBench = (n: number) => {
    const px = new Uint8Array(4);
    render(1); gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, px);
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { render(1 + i / 60); gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, px); }
    return (performance.now() - t0) / n;
  };
  const io = new IntersectionObserver(([e]) => { shown = e.isIntersecting; if (shown) kick(true); });
  io.observe(canvas);
  const onVis = () => { if (!document.hidden) kick(true); };
  const onResize = () => kick(true);
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('resize', onResize);
  size();
  kick();
  return {
    destroy() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', onResize);
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      perfEl?.remove();
    },
  };
}
