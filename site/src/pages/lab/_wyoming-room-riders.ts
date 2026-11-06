// His family on horseback in the Wyoming room's ride (November 6, 2026; bead site-q7y). Lab page: wyoming-riders.astro.
// Jack, of the island: "If we could have my family (my sister, my stepmom, my dad, the people who are prominently
// featured in the photographs), and then model out our horses and have us kind of walking through this area, I think
// that'd be awesome." (docs/ideation/2026-10-08-islands-review-2.verbatim.md:76); and of every page, "There's always
// something magical that we can add to any given page." (2026-11-05-launch-day-recording-and-site-review:161).
//
// WHO AND WHAT. The island's own file (islands/wyoming/riders.ts, read only here): the wrangler, his mother, his
// brother, his sister, Jack, his father, in that order (his frames of 9 August 2025, 0809-015 and -019), each horse in
// its coat and each rider dressed from his frames, the father's chestnut paint last; the Sketchfab horse with its own
// four-beat walk baked into a bone texture, the MakeHuman riders, 5.5 m apart at 1.15 m/s, the clip run on the ground
// covered so no hoof slides. riders.bin is the island's file (the same bytes, fetched once). The coats, the dress, the
// bake of the walk and the materials are COPIED from riders.ts (COATS, RIDERS, bakeWalk, dressTexture, skinner,
// makeMaterials: not exported there), with three changes: the island's light (creek.ts lightOn, its uniforms not
// reachable from the room) is its formula with the ground's default uniforms (ground.ts makeUniforms) and the room's
// sun; the descent's screen door is gone (the room has no descent); and every fragment is tested against the room's
// own sage (below). partGeometry, RIDERS_URL and SPEED are imported.
//
// WHERE. In the ride's open stretch (`open-ride`, 1.1 windows of sage with only the title), from under his photograph
// "A wrangler above the valley" (0809-006) up the page, west, toward the river and the range, as his frames from the
// saddle look (0809-015 "Riders ahead in the dust", 0809-003 "three riders toward Mount Moran"), and on under the row
// above (the bee, the hat). Seen as the room sees its ground: its parallel lens, 45 degrees down, looking west, 100 CSS
// px a metre, the page's right north and down the page east; the sun at his minute (the island's ctx.sunDirection).
// NOT ON THE TRACK, on purpose: the track lies under the rail's words (the rail is fixed at the window's left and the
// track runs under it the whole page down, which is why its plants are taken off), so a file on it would always have
// one or two riders under the rail's dark ink; in the open stretch they keep to the column, clear of the rail's x-range
// and of the title's box, and the canvas ends at the photographs' edges above and below (they pass under the photographs).
//
// ONE WORLD. They walk THROUGH the room's sage, not over it: every fragment of horse, rider and dust is tested against
// the room's own height layer for the strips under it (_wyoming-room-wind.ts: how tall each pixel stands over the bare
// ground under the parallel lens, from the strip's two depth draws), copied once per strip into a texture of this
// canvas (a pass on the engine's device). Under a parallel lens a surface's height over the bare ground along a pixel's
// ray orders it in depth, so a crown in front hides a horse's legs exactly where the island would. Their shadows: each
// part flattened onto the ground along the sun (the horse's own silhouette, its legs stepping), at the sage shade's
// strength, drawn once where parts overlap.
//
// THE CLOCK (the two-rate rule). The canvas is laid in the page (it scrolls with the strips on the compositor); what is
// in it moves on its own clock, never with the scroll. They walk while the stretch is near the window and wait while it
// is not. Arriving (the stretch within 60% of a window of the view) with no rider on the stretch, the file is put with
// its lead 62% of the way up it, so a visitor meets them there and does not wait. A pass is about 46 s, then 14 s of
// sage before the wrangler comes out again. THE TOY: the pointer near the lead (or a tap on him) halts the file (each
// horse a beat after the one ahead), the wrangler turns in the saddle and looks up toward it, and when it goes they walk
// on. Reduced motion: they stand where they are met.
//
// Switches: ?family=0 off (the page's own switch, photography/wyoming/_page.ts); ?famT=<s> hold the clock at s seconds
// of a pass (checks); ?famShadow=0; ?famOcc=0 (drawn over the sage, for comparison); ?famDust=0; ?famSun=<k> the sun's
// strength on them; ?famSky=<k> the fill's.
import {
  AnimationMixer, Color, DataTexture, DoubleSide, DynamicDrawUsage, FloatType, Group, InstancedBufferAttribute,
  InstancedBufferGeometry, LessDepth, LessEqualDepth, LinearSRGBColorSpace, NotEqualStencilFunc, ReplaceStencilOp, Mesh, MeshBasicNodeMaterial, HalfFloatType, NodeMaterial, NoToneMapping, QuadMesh, NearestFilter, NoColorSpace, OrthographicCamera, PlaneGeometry,
  Quaternion, RedFormat, RenderTarget, RGBAFormat, Scene, SkinnedMesh, UnsignedByteType, Vector3, WebGPURenderer,
  type AnimationClip, type Texture,
} from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  Discard, Fn, If, attribute, cameraPosition, clamp, cos, dot, float, floor, fract, ivec2, length, max, mix, mod, normalLocal,
  normalize, normalWorld, positionLocal, positionWorld, pow, renderOutput, screenCoordinate, screenUV, select, sin, smoothstep, step, texture, textureLoad,
  uniform, uv, vec2, vec3,
} from 'three/tsl';
import { partGeometry, RIDERS_URL, SPEED } from '../../islands/wyoming/riders';

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;
type RGB = [number, number, number];
const RAD = Math.PI / 180;

// ---- COPIED from islands/wyoming/riders.ts (the file's coats and dress, in its order; see its head for the frames)
const lin = (c: RGB): RGB => c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }) as RGB;
interface Coat { body: RGB; points: RGB; pointShare: number; paint: number; socks: [number, number, number, number]; blaze: number; mane: RGB }
const COATS: Coat[] = [
  { body: [178, 138, 88], points: [28, 22, 18], pointShare: 1, paint: 0, socks: [0, 0, 0, 0], blaze: 0, mane: [26, 21, 18] },
  { body: [104, 52, 28], points: [24, 19, 16], pointShare: 1, paint: 0, socks: [0, 0, 0, 0], blaze: 0.8, mane: [24, 19, 16] },
  { body: [126, 62, 32], points: [26, 20, 17], pointShare: 1, paint: 0, socks: [0, 0, 0, 0], blaze: 1, mane: [30, 22, 18] },
  { body: [36, 28, 24], points: [24, 20, 18], pointShare: 1, paint: 0, socks: [0.5, 0, 0, 0.6], blaze: 1, mane: [20, 17, 15] },
  { body: [150, 78, 38], points: [150, 78, 38], pointShare: 0, paint: 0, socks: [0, 0, 0, 0.8], blaze: 0.8, mane: [170, 100, 55] },
  { body: [128, 66, 34], points: [128, 66, 34], pointShare: 0, paint: 1, socks: [1, 1, 1, 0.7], blaze: 1, mane: [150, 120, 95] },
];
interface Over { kind: 'vest' | 'shirt'; colour: RGB; plaid: [RGB, number] | null }
interface Dress { skin: RGB; shirt: RGB; plaid: [RGB, number] | null; jeans: RGB; boots: RGB; hat: RGB | null; hair: RGB; tail: boolean; long: boolean; over: Over | null; glasses: boolean; short: boolean; woman: boolean }
const SKIN: RGB = [205, 152, 120], JEANS: RGB = [58, 72, 104], BOOTS: RGB = [88, 58, 38];
const NONE = { tail: false, long: false, over: null, glasses: false, short: false, plaid: null, woman: false };
const RIDERS: Dress[] = [
  { ...NONE, skin: [190, 138, 104], shirt: [214, 220, 206], plaid: [[158, 176, 158], 0.5], jeans: JEANS, boots: BOOTS, hat: [226, 220, 204], hair: [120, 92, 60], over: { kind: 'vest', colour: [22, 102, 122], plaid: null } },
  { ...NONE, skin: SKIN, shirt: [30, 30, 32], jeans: [44, 50, 70], boots: BOOTS, hat: [50, 44, 40], hair: [196, 170, 120], long: true, woman: true, over: { kind: 'shirt', colour: [134, 132, 130], plaid: [[62, 62, 66], 0.7] } },
  { ...NONE, skin: SKIN, shirt: [56, 56, 62], plaid: [[150, 150, 156], 0.6], jeans: JEANS, boots: [40, 30, 26], hat: null, hair: [74, 52, 36] },
  { ...NONE, skin: SKIN, shirt: [56, 166, 182], plaid: [[150, 212, 224], 0.45], jeans: JEANS, boots: BOOTS, hat: [204, 166, 108], hair: [176, 140, 92], tail: true, glasses: true, woman: true },
  { ...NONE, skin: SKIN, shirt: [96, 104, 88], jeans: JEANS, boots: BOOTS, hat: null, hair: [74, 56, 40] },
  { ...NONE, skin: SKIN, shirt: [30, 30, 33], jeans: JEANS, boots: [40, 30, 26], hat: [28, 27, 28], hair: [70, 55, 45], glasses: true, short: true },
];
const COUNT = RIDERS.length;
const SPACING = 5.5, PHASES = 100, CROWN = 0.66, SHEEN = 0.08;
const KEYS = ['cBody', 'cPoints', 'cSocks', 'cMane', 'rSkin', 'rShirt', 'rJeans', 'rBoots', 'rHat', 'rHair', 'flags', 'rOver', 'rPlaid', 'rOPlaid', 'flags2'] as const;
type Key = (typeof KEYS)[number];
const DRAWS: [string, string[]][] = [['horse', ['horse']], ['hair', ['hair']], ['tack', ['saddle', 'bridle']],
  ['rider', ['rider', 'hat', 'ponytail', 'over', 'long', 'glasses', 'reins', 'rider_f', 'hat_f', 'over_f', 'glasses_f']]];
const MAN_ONLY = [0, 1, 3, 5];
const WOMAN_FROM = 7;

// ---- the room's
/** metres the strips' height layer holds (_wyoming-room-wind.ts HMAX; square-root coded in r8) */
const HMAX = 3;
/** the island's ground uniforms' defaults (islands/wyoming/ground.ts makeUniforms) */
const SUN_E: RGB = [3.6, 3.4, 3.1], SKY_E: RGB = [0.45, 0.56, 0.75], GROUND_E: RGB = [0.06, 0.05, 0.04];
/** metres beyond the visible stretch the path runs at each end (under the photographs) */
const OVER = 4.5;
/** how far the canvas runs on under the photographs above and below the stretch, CSS px */
const UNDER = 160;
/** seconds of sage between passes */
const GAP = 14;
/** the share of the stretch the lead is put at when a visitor arrives to an empty stretch */
const MEET = 0.62;
/** the planar shadow's strength (the sage shade's, measured on the strips: the dust in a crown's shade is about 0.55 of the sunlit) */
const SHADOW = 0.42;

export interface FamilyOptions {
  /** the room's hooks (lab/_wyoming-room.ts __room) */
  room: any;
  /** the page's switches */
  q?: URLSearchParams;
}
export interface Family {
  ready: Promise<void>;
  info: () => Record<string, unknown>;
  /** checks: hold the clock at t seconds of a pass (null lets go) and draw */
  hold: (t: number | null) => Promise<void>;
  /** checks: ms of GPU one frame of the riders costs (median of n, each to the queue's end) */
  bench: (n?: number) => Promise<{ ms: number; base: number; n: number }>;
  snap: () => Record<string, unknown>;
  /** checks: a red test plane through a fresh renderer (tone mapping tm; in the ride's element or the body; on the
   *  engine's device or its own; op.manual: through this module's own output pass, op.lin: a linear output) and through
   *  the module's own: covered px read back from the canvas, and from a render target (nrt) */
  selftest: (tm: number, inGround: boolean, dev: boolean, op?: { lin?: boolean; aa?: boolean; alpha?: boolean; wait?: boolean; manual?: boolean }) => Promise<Record<string, unknown>>;
  dispose: () => void;
}

let mounted: Family | null = null;

/** The ride's open stretch on the page: the column between the photographs above and below it, CSS px in the strips'
 *  frame (the room's ride element), and the title's box. Null where there is none. */
function stretch(rideEl: HTMLElement): { x0: number; x1: number; y0: number; y1: number; title: DOMRect | null; colL: number; colR: number } | null {
  const open = document.querySelector<HTMLElement>('[data-slot="open-ride"]');
  if (!open) return null;
  const base = rideEl.getBoundingClientRect();
  const r = open.getBoundingClientRect();
  if (r.height <= 0) return null;
  let y0 = r.top, y1 = r.bottom;
  // the photographs' edges: the last above the stretch's middle and the first below it (the stretch ends where they begin)
  const mid = (r.top + r.bottom) / 2;
  for (const f of document.querySelectorAll<HTMLElement>('figure.photo')) {
    const b = f.getBoundingClientRect();
    if (b.height <= 0 || b.right < r.left || b.left > r.right) continue;
    if (b.bottom <= mid) y0 = Math.max(y0, b.bottom); else if (b.top >= mid) y1 = Math.min(y1, b.top);
  }
  const t = document.querySelector<HTMLElement>('[data-wy-title]')?.getBoundingClientRect() ?? null;
  const off = (d: DOMRect | null): DOMRect | null => (d ? new DOMRect(d.left - base.left, d.top - base.top, d.width, d.height) : null);
  return { x0: r.left - base.left, x1: r.right - base.left, y0: Math.round(y0 - base.top), y1: Math.round(y1 - base.top), title: off(t), colL: r.left - base.left, colR: r.right - base.left };
}

export function mountFamily(o: FamilyOptions): Family | null {
  if (mounted) return mounted;
  const q = o.q ?? new URLSearchParams(location.search);
  if (q.get('family') === '0') return null;
  const room = o.room;
  const ctx = room?.handle?.ctx;
  const device = (ctx?.renderer as any)?.backend?.device;
  const rideEl = room?.pieces?.[0]?.el?.parentElement as HTMLElement | undefined;
  if (!ctx || !device || !rideEl || !room.wind?.pieces) return null;
  const S = stretch(rideEl);
  if (!S || S.y1 - S.y0 < 200) return null;
  const num = (k: string, d: number): number => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
  const info0 = room.info();
  const ppm: number = info0.ppm, P = info0.PITCH * RAD, sinP = Math.sin(P), cosP = Math.cos(P);
  const SH: number = info0.SH;
  const W = window.innerWidth;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const HOLD = q.has('famT') ? num('famT', 0) : null;
  const OCC = num('famOcc', 1) !== 0, SHADOWS = num('famShadow', 1) !== 0, DUST = num('famDust', 1) !== 0;

  // ---- the path, page px in the strips' frame: up the column from under the photograph below to under the row above,
  // a gentle bend west-north-west; clear of the title's box by a horse's width
  const colW = S.colR - S.colL;
  const narrow = W < 960;
  let xA = S.colL + colW * (narrow ? 0.42 : 0.13), xB = S.colL + colW * (narrow ? 0.62 : 0.27);
  if (S.title) {
    const tMid = S.title.top + S.title.height / 2, f = (S.y1 - tMid) / (S.y1 - S.y0);
    const need = S.title.right + 75, at = xA + (xB - xA) * f;
    if (at < need && !narrow) { xA += need - at; xB += need - at; }
  }
  const yA = S.y1 + OVER * ppm * sinP, yB = S.y0 - OVER * ppm * sinP;
  // the canvas: the stretch between the photographs, from a horse's width left of the path to its shadow's reach right
  const cx0 = Math.max(Math.floor(S.colL), Math.floor(Math.min(xA, xB) - 170)), cx1 = Math.min(Math.ceil(S.colR), Math.ceil(Math.max(xA, xB) + 300));
  // (rooms-fixes-a-2) and on under the photographs by UNDER px either side: the rows were measured mid-arrival, still
  // risen (room-client.ts's staggered arrival), so the canvas ended ~28 px short of the photograph above and the lead
  // was cut along a straight line in the open sage; under the photographs (above the ground in the page's order) the
  // file now goes on and is hidden by them, wherever their edges settle
  const cy0 = S.y0 - UNDER, cy1 = S.y1 + UNDER;
  const cw = cx1 - cx0, ch = cy1 - cy0;
  // the ground frame: x north, y up, z east, metres, origin the canvas's top left on the ground (y = 0)
  const toGround = (px: number, py: number): [number, number] => [(px - cx0) / ppm, (py - cy0) / (ppm * sinP)];
  const NP = 64;
  const path: [number, number][] = [];
  for (let i = 0; i <= NP; i++) {
    const u = i / NP, e = u * u * (3 - 2 * u);
    const px = xA + (xB - xA) * (0.35 * u + 0.65 * e) + Math.sin(u * Math.PI * 1.6) * 0.18 * ppm;
    path.push(toGround(px, yA + (yB - yA) * u));
  }
  const S0 = new Float64Array(path.length);
  for (let i = 1; i < path.length; i++) S0[i] = S0[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  const LP = S0[path.length - 1];
  const at = (s: number, out: [number, number]): [number, number] => {
    const c = Math.min(Math.max(s, 0), LP);
    let lo = 0, hi = path.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S0[m] <= c) lo = m; else hi = m; }
    const f = (c - S0[lo]) / Math.max(1e-6, S0[hi] - S0[lo]);
    out[0] = path[lo][0] + (path[hi][0] - path[lo][0]) * f; out[1] = path[lo][1] + (path[hi][1] - path[lo][1]) * f;
    return out;
  };
  // the share of the path on the stretch (between the photographs' edges)
  const sIn = OVER * 1.0, sOut = LP - OVER;
  const CYCLE = (LP + 2.5 + SPACING * (COUNT - 1)) / SPEED + GAP;

  // ---- the canvas, in the strips' frame, over them
  const canvas = document.createElement('canvas');
  canvas.dataset.family = '';
  canvas.style.cssText = `position:absolute;left:${cx0}px;top:${cy0}px;width:${cw}px;height:${ch}px;pointer-events:none;z-index:1`;
  rideEl.appendChild(canvas);
  const BW = Math.round(cw * dpr), BH = Math.round(ch * dpr);

  const src = ctx.renderer as any;
  const renderer = new WebGPURenderer(q.get('famOwn') === '1' ? { canvas, alpha: true, antialias: true } : { canvas, device, alpha: true, antialias: true } as any);
  renderer.setPixelRatio(dpr);
  renderer.setSize(cw, ch, false);
  renderer.toneMappingExposure = src.toneMappingExposure;
  renderer.setClearColor(new Color(0, 0, 0), 0);
  // THE OUTPUT PASS BY HAND (rooms-fixes-a-2, November 6). In the room, three's own output pass (the scene drawn into
  // its framebuffer target, then tone-mapped and sRGB-encoded onto the canvas) left the canvas empty, for ANY
  // WebGPURenderer on the page, on its own device or the engine's: a test plane drew 0 px through it, 28,400 px into a
  // render target and 28,400 px straight onto the canvas with a linear output, while on a bare page all three drew.
  // So the renderer writes linear (no framebuffer target), the scene goes into a target of this module's own, and a
  // quad of its own tone-maps and encodes that target onto the canvas: three's pass (NodeManager.getOutputNode), the
  // same arithmetic, by hand. ?famOut=three: three's own pass, for comparison.
  const OWN_OUT = q.get('famOut') !== 'three';
  const outRT = OWN_OUT ? new RenderTarget(BW, BH, { type: HalfFloatType, samples: 4, stencilBuffer: true, generateMipmaps: false }) : null;
  const outQuad = outRT ? new QuadMesh(new NodeMaterial()) : null;
  if (outRT && outQuad) {
    (outQuad.material as NodeMaterial).fragmentNode = renderOutput(texture(outRT.texture, screenUV), src.toneMapping, src.outputColorSpace);
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = LinearSRGBColorSpace;
  } else {
    renderer.toneMapping = src.toneMapping;
    renderer.outputColorSpace = src.outputColorSpace;
  }
  const present = (sc: Scene = scene, k: OrthographicCamera = cam): void => {
    if (!outRT || !outQuad) { renderer.render(sc, k); return; }
    renderer.setRenderTarget(outRT);
    renderer.render(sc, k);
    renderer.setRenderTarget(null);
    outQuad.render(renderer);
  };
  const scene = new Scene();
  const cam = new OrthographicCamera(0, cw / ppm, 0, -ch / ppm, 0.1, 400);
  cam.position.set(0, 100 * sinP, 100 * cosP);
  cam.up.set(0, cosP, -sinP);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();

  // the sun at his minute (the island's): from the ground toward it, in this frame (the island's world axes)
  const sd = ctx.sunDirection as Vector3;
  const sun = new Vector3(sd.x, Math.max(0.15, sd.y), sd.z).normalize();
  const sunReal = vec3(sun.z, sun.x, sun.y); // (east, north, up), as the materials' normals are
  const U = {
    sunE: uniform(new Vector3(...SUN_E).multiplyScalar(num('famSun', 1))),
    skyE: uniform(new Vector3(...SKY_E).multiplyScalar(num('famSky', 1))),
    groundE: uniform(new Vector3(...GROUND_E)),
  };
  /** creek.ts lightOn's formula, the deck's share left out (the room's ground is drawn in the clear) */
  const light = (nReal: N, lit: N): N => {
    const nl = max(dot(nReal, sunReal), 0);
    const lean = normalize(vec3(sunReal.xy.mul(-0.45), 1));
    const hemi = mix(U.groundE, U.skyE, dot(nReal, lean).mul(0.5).add(0.5));
    return U.sunE.mul(nl.mul(lit)).add(hemi).mul(1 / Math.PI);
  };

  // ---- the sage's heights under the canvas: the strips' height layers copied into one texture of the canvas's pixels
  const occRT = new RenderTarget(BW, BH, { format: RedFormat, type: UnsignedByteType, depthBuffer: false, generateMipmaps: false });
  occRT.texture.minFilter = occRT.texture.magFilter = NearestFilter;
  const occTex = occRT.texture;
  const kTop = Math.floor(cy0 / SH), kBot = Math.floor((cy1 - 1) / SH);
  const copied = new Map<number, any>();
  let occPipe: any = null, occBuf: any = null, occReady = false;
  const OCC_WGSL = /* wgsl */ `
struct U { off: vec2f, lim: vec2f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var hgt: texture_2d<f32>;
@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy) + vec2i(u.off);
  let d = vec2i(textureDimensions(hgt));
  if (p.x < 0 || p.y < 0 || p.x >= d.x || p.y >= d.y) { return vec4f(1.0); }
  return vec4f(textureLoad(hgt, p, 0).r, 0.0, 0.0, 1.0);
}`;
  /** copy what has changed: each strip under the canvas whose height layer is new (or gone: its rows say "hidden") */
  const syncOcc = (): boolean => {
    const target = (renderer.backend as any).get(occTex)?.texture;
    if (!target) return false;
    const G = (globalThis as any).GPUBufferUsage;
    if (!occPipe) {
      const mod = device.createShaderModule({ code: OCC_WGSL });
      occPipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'v' }, fragment: { module: mod, entryPoint: 'f', targets: [{ format: 'r8unorm' }] }, primitive: { topology: 'triangle-list' } });
      occBuf = device.createBuffer({ size: 256 * (kBot - kTop + 1), usage: G.UNIFORM | G.COPY_DST });
    }
    let changed = false;
    const todo: { k: number; t: any }[] = [];
    for (let k = kTop; k <= kBot; k++) {
      const L = room.wind.pieces.get(k), p = room.pieces[k];
      const t = L && L.hgt && p?.state === 'done' ? L.hgt : null;
      const key = t ? `${L.readyAt}` : null;
      const was = copied.get(k);
      if (was && was.t === t && was.key === key) continue;
      copied.set(k, { t, key });
      todo.push({ k, t });
      changed = true;
    }
    if (!changed) return occReady;
    const enc = device.createCommandEncoder();
    const view = target.createView();
    // (the first copy clears to "hidden": where no strip is drawn yet nothing of them shows)
    if (!occReady) { const pass = enc.beginRenderPass({ colorAttachments: [{ view, clearValue: { r: 1, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }] }); pass.end(); }
    for (const { k, t } of todo) {
      const r0 = Math.max(0, Math.round((k * SH - cy0) * dpr)), r1 = Math.min(BH, Math.round(((k + 1) * SH - cy0) * dpr));
      if (r1 <= r0) continue;
      const pass = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }] });
      pass.setScissorRect(0, r0, BW, r1 - r0);
      if (t) {
        const slot = (k - kTop) * 256; // (a uniform binding's offset: 256-aligned)
        device.queue.writeBuffer(occBuf, slot, new Float32Array([Math.round(cx0 * dpr), Math.round((cy0 - k * SH) * dpr), 0, 0]));
        const bind = device.createBindGroup({ layout: occPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: occBuf, offset: slot, size: 16 } }, { binding: 1, resource: t.createView() }] });
        pass.setPipeline(occPipe); pass.setBindGroup(0, bind); pass.draw(3);
      }
      pass.end();
    }
    // (a strip not drawn: its rows cleared to hidden)
    for (const { k, t } of todo) {
      if (t) continue;
      const r0 = Math.max(0, Math.round((k * SH - cy0) * dpr)), r1 = Math.min(BH, Math.round(((k + 1) * SH - cy0) * dpr));
      if (r1 <= r0) continue;
      const pass = enc.beginRenderPass({ colorAttachments: [{ view, clearValue: { r: 1, g: 0, b: 0, a: 1 }, loadOp: 'load', storeOp: 'store' }] });
      pass.setScissorRect(0, r0, BW, r1 - r0);
      pass.end();
    }
    device.queue.submit([enc.finish()]);
    occReady = true;
    return true;
  };
  /** the fragment dropped where the room's sage stands taller along its ray than the fragment does over the ground */
  const occlude = (colour: N, lift = 0.04): N => Fn(() => {
    if (OCC) {
      const o = (textureLoad(occTex, ivec2(screenCoordinate.xy)) as N).x;
      If(o.mul(o).mul(HMAX).greaterThan(positionWorld.y.add(lift)), () => { Discard(); });
    }
    return colour;
  })();

  // ---- the file: instances (iA: x, y, z, heading; iB: slope, the clip's phase, rider index, the look's share)
  const iA = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage);
  const iB = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage);
  const look = { yaw: uniform(0), pitch: uniform(0), pivot: uniform(new Vector3()) };
  const meshes: Mesh[] = [], geos: InstancedBufferGeometry[] = [], mats: MeshBasicNodeMaterial[] = [], texs: Texture[] = [];
  let stride = 0.91, triangles = 0, ready = false;
  const group = new Group();
  scene.add(group);

  // ---- the dust: soft puffs from the hooves, drifting east on the wind from the west, gone in about 3 s
  const PUFFS = 96;
  const dA = new InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4).setUsage(DynamicDrawUsage); // x, y, z, size
  const dB = new InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4).setUsage(DynamicDrawUsage); // opacity
  const puffs = Array.from({ length: PUFFS }, () => ({ live: false, x: 0, z: 0, t: 0, life: 3, s: 0.3, k: 0.1, vx: 0, vz: 0 }));
  let puffNext = 0;
  const dustGeo = new InstancedBufferGeometry();
  {
    const g = new PlaneGeometry(1, 1);
    dustGeo.index = g.index; dustGeo.setAttribute('position', g.attributes.position); dustGeo.setAttribute('uv', g.attributes.uv);
    dustGeo.setAttribute('dA', dA); dustGeo.setAttribute('dB', dB); dustGeo.instanceCount = 0;
  }
  const dustMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  {
    // a puff faces the lens: its quad in the lens' plane (right = north, up = the lens' up), at its place
    const right = vec3(1, 0, 0), up = vec3(0, cosP, -sinP);
    const lay = Fn(() => {
      const a = attribute('dA', 'vec4') as N, pl = positionLocal.toVar() as N;
      positionLocal.assign(a.xyz.add(right.mul(pl.x.mul(a.w))).add(up.mul(pl.y.mul(a.w))));
    }, 'void') as unknown as () => void;
    const mm = dustMat as unknown as { setupPosition: (b: unknown) => unknown };
    const setup = mm.setupPosition.bind(dustMat);
    mm.setupPosition = (b: unknown) => { lay(); return setup(b); };
    const d = length(uv().sub(0.5).mul(2)) as N;
    // the bench's dust in the sun (the track's pale earth, _wyoming-room.ts `pale`, about this)
    const dustC = vec3(...lin([196, 178, 146]));
    dustMat.colorNode = occlude(dustC.mul(light(vec3(0, 0, 1), float(1)).mul(0.9).add(0.1)), 0);
    dustMat.opacityNode = float(1).sub(smoothstep(0.15, 1.0, d)).mul((attribute('dB', 'vec4') as N).x);
  }
  if (q.get('famDebug') === '1') {
    const b = new Mesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new MeshBasicNodeMaterial({ color: 0xff0000 }));
    b.position.set(cw / ppm / 2, 0, ch / ppm / sinP / 2);
    scene.add(b);
  }
  const dust = new Mesh(dustGeo, dustMat);
  dust.frustumCulled = false; dust.renderOrder = 3; dust.visible = false;
  scene.add(dust);

  const loaded = (async () => {
    await renderer.init();
    renderer.initRenderTarget(occRT);
    const buf = await (await fetch(RIDERS_URL)).arrayBuffer();
    const gltf = await new GLTFLoader().parseAsync(buf, '/_islands/wyoming/');
    const ex = (gltf.asset?.extras ?? {}) as { unit_m?: number; stride_m_per_clip_s?: number; triangles?: number };
    const unit = ex.unit_m ?? 0.0879;
    stride = ex.stride_m_per_clip_s ?? stride;
    triangles = ex.triangles ?? 0;
    const srcM: Record<string, SkinnedMesh> = {};
    gltf.scene.traverse((m) => { if ((m as SkinnedMesh).isSkinnedMesh) srcM[m.name] = m as SkinnedMesh; });
    const bones = bakeWalk(gltf.scene, gltf.animations[0] as AnimationClip, unit, srcM.horse, srcM.rider);
    const dressT = dressTexture();
    texs.push(bones, dressT);
    // the wrangler's neck, in the bind's frame: where his head turns (the rider's vertices 0.62 to 0.66 m over the seat)
    {
      const r = srcM.rider, c = r.geometry.attributes.color, pos = r.geometry.attributes.position;
      const v = new Vector3(), sum = new Vector3();
      let n = 0;
      for (let i = 0; i < pos.count; i++) { const g = c.getY(i); if (g > 0.86 && g < 0.93) { v.fromBufferAttribute(pos, i).applyMatrix4(r.bindMatrix); sum.add(v); n++; } }
      if (n) look.pivot.value.copy(sum.divideScalar(n));
    }
    const made = makeMaterials(srcM, bones, dressT, light, occlude, look, sunReal, U.sunE);
    const shade = shadowMaterial(bones, dressT, srcM, sun);
    for (const [name, parts] of DRAWS) {
      const g = partGeometry(parts.filter((p) => srcM[p]).map((p) => srcM[p]), iA, iB);
      geos.push(g);
      const m = new Mesh(g, made[name]);
      m.frustumCulled = false; m.renderOrder = 1; m.visible = false;
      group.add(m); meshes.push(m); mats.push(made[name]);
      if (SHADOWS) {
        const s = new Mesh(g, name === 'rider' ? shade.rider : shade.horse);
        s.frustumCulled = false; s.renderOrder = 2; s.visible = false;
        group.add(s); meshes.push(s);
      }
    }
    mats.push(shade.horse, shade.rider);
    for (const sm of Object.values(srcM)) { sm.geometry.dispose(); (sm.material as { dispose?: () => void }).dispose?.(); }
    ready = true;
  })();

  // ---- the clock: each horse's own distance along the path, its speed easing to the lead's halt a beat after the one ahead
  const st = Array.from({ length: COUNT }, (_, i) => ({ s: -i * SPACING, v: SPEED, on: false, x: 0, z: 0, yaw: 0, clip: (i * 0.37) % 1, lastClip: 0 }));
  let halt = 0; // 0 walking, 1 halted (the lead's); rider i follows it 0.3 s later
  let haltAt = -1e9, goAt = -1e9, lookV = 0;
  const p0: [number, number] = [0, 0], p1: [number, number] = [0, 0];
  /** the file with its lead t seconds' walk from the path's start (under the photograph below) */
  const putPass = (t: number): void => { for (let i = 0; i < COUNT; i++) { st[i].s = SPEED * t - i * SPACING; st[i].v = SPEED; } };
  // first arrival: the lead well up the stretch
  const meetT = (sIn + (sOut - sIn) * MEET) / SPEED;
  putPass(HOLD ?? meetT);
  const anyOn = (): boolean => st.some((r) => r.s > sIn - 1 && r.s < sOut + 1);

  let now = performance.now() / 1000;
  let goneAt = -1;
  /** the walk: rider i takes the lead's halt (and its going on) 0.3 s after rider i - 1; each speed eases (tau 0.35 s) */
  const step = (dt: number): void => {
    const t = now;
    for (let i = 0; i < COUNT; i++) {
      const r = st[i];
      const halted = haltAt > goAt ? t - haltAt >= 0.3 * i : t - goAt < 0.3 * i && goAt > 0;
      r.v += ((halted ? 0 : SPEED) - r.v) * Math.min(1, dt / 0.35);
      r.s += r.v * dt;
    }
    // the last rider under the row above: the stretch is sage for GAP s, then the wrangler comes out from under the photograph again
    if (st[COUNT - 1].s > LP + 2.5) { if (goneAt < 0) goneAt = t; else if (t - goneAt > GAP) { putPass(0); goneAt = -1; } }
  };
  const place = (): number => {
    let n = 0;
    const A = iA.array as Float32Array, B = iB.array as Float32Array;
    for (let i = 0; i < COUNT; i++) {
      const r = st[i];
      r.on = r.s > -2.5 && r.s < LP + 2.5;
      if (!r.on) continue;
      at(r.s, p0); at(r.s + 1.1, p1);
      r.x = p0[0]; r.z = p0[1];
      r.yaw = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      r.lastClip = r.clip;
      r.clip = (((r.s / stride + ((i * 0.37) % 1)) % 1) + 1) % 1;
      A[n * 4] = r.x; A[n * 4 + 1] = 0; A[n * 4 + 2] = r.z; A[n * 4 + 3] = r.yaw;
      B[n * 4] = 0; B[n * 4 + 1] = r.clip; B[n * 4 + 2] = i; B[n * 4 + 3] = i === 0 ? lookV : 0;
      n++;
    }
    iA.needsUpdate = true; iB.needsUpdate = true;
    for (const m of meshes) { (m.geometry as InstancedBufferGeometry).instanceCount = n; m.visible = n > 0; }
    return n;
  };
  // the dust: a puff where a hoof leaves the ground (the walk's lift-offs: each hoof's landing plus 0.57 of the cycle)
  const LIFT = [0.85, 0.10, 0.35, 0.60].map((d) => (d + 0.57) % 1);
  const HOOF: [number, number][] = [[-0.62, 0.16], [0.62, 0.16], [-0.62, -0.16], [0.62, -0.16]]; // (near hind, near fore, off hind, off fore): along, across
  const kick = (dt: number): void => {
    if (!DUST) return;
    for (let i = 0; i < COUNT; i++) {
      const r = st[i];
      if (!r.on || r.v < 0.2) continue;
      for (let h = 0; h < 4; h++) {
        const a = r.lastClip, b = r.clip, l = LIFT[h];
        const passed = a <= b ? l > a && l <= b : l > a || l <= b;
        if (!passed) continue;
        const [al, ac] = HOOF[h], fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
        const p = puffs[puffNext]; puffNext = (puffNext + 1) % PUFFS;
        p.live = true; p.t = 0; p.life = 2.4 + Math.random() * 1.4;
        p.x = r.x + fx * al + fz * ac; p.z = r.z + fz * al - fx * ac;
        p.s = 0.22 + Math.random() * 0.12; p.k = 0.07 + Math.random() * 0.05;
        // the wind from the west carries it east (down the page), a little north
        p.vx = 0.05 + Math.random() * 0.06; p.vz = 0.35 + Math.random() * 0.2;
      }
    }
    const A = dA.array as Float32Array, B = dB.array as Float32Array;
    let n = 0;
    for (const p of puffs) {
      if (!p.live) continue;
      p.t += dt;
      if (p.t > p.life) { p.live = false; continue; }
      const u = p.t / p.life;
      A[n * 4] = p.x + p.vx * p.t; A[n * 4 + 1] = 0.1 + 0.5 * Math.sqrt(u); A[n * 4 + 2] = p.z + p.vz * p.t; A[n * 4 + 3] = p.s * (1 + 3.2 * Math.sqrt(u));
      B[n * 4] = p.k * Math.min(1, p.t / 0.25) * (1 - u) * (1 - u);
      n++;
    }
    dustGeo.instanceCount = n; dust.visible = n > 0;
    dA.needsUpdate = true; dB.needsUpdate = true;
  };

  // ---- the pointer: near the lead's picture (or a tap on him) the file halts and he looks up toward it
  let pointer: [number, number] | null = null, pointerAt = -1e9;
  const onPointer = (e: PointerEvent): void => {
    const b = canvas.getBoundingClientRect();
    const px = e.clientX - b.left, py = e.clientY - b.top;
    if (px < -200 || py < -200 || px > b.width + 200 || py > b.height + 200) { pointer = null; return; }
    pointer = [px, py]; pointerAt = now;
    wake();
  };
  const near = (): boolean => {
    const r = st[0];
    if (!pointer || !r.on || r.s < sIn || r.s > sOut) return false;
    // the lead's picture: his station on the page, up the page by his height
    const sx = r.x * ppm, sy = r.z * sinP * ppm - 1.3 * cosP * ppm;
    return Math.hypot(pointer[0] - sx, (pointer[1] - sy) * 0.8) < 1.7 * ppm;
  };
  const toy = (dt: number): void => {
    const t = now, isNear = near() && t - pointerAt < 4;
    // one sequence: halt, look, and on; a halt not again for 3 s after they go on (circles over him do not stutter it)
    if (isNear && halt === 0 && t - goAt > 3) { halt = 1; haltAt = t; }
    if (halt === 1 && !isNear && t - haltAt > 2.2 && t - pointerAt > 1.0) { halt = 0; goAt = t; }
    // the look: on half a second after the halt, off as they go (eased, tau 0.18 s)
    const want = halt === 1 && t - haltAt > 0.5 ? 1 : 0;
    lookV += (want - lookV) * Math.min(1, dt / 0.18);
    if (pointer && halt === 1) {
      const r = st[0];
      const dx = pointer[0] / ppm - r.x, dz = pointer[1] / (ppm * sinP) - r.z;
      let a = Math.atan2(dx, dz) - r.yaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      look.yaw.value = Math.max(-70, Math.min(70, (a * 180) / Math.PI)) * RAD;
      look.pitch.value = 22 * RAD;
    }
  };
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('pointerdown', onPointer, { passive: true });

  // ---- the loop: only while the stretch is near the window
  let visible = false, running = false, raf = 0, frames = 0, drawMs = 0;
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      const was = visible;
      visible = e.isIntersecting;
      // arriving to an empty stretch: the file is put with its lead well up it (unseen: the stretch is not yet in view)
      if (visible && !was && HOLD === null && !anyOn() && halt === 0) putPass(meetT - 6);
    }
    if (visible) wake();
  }, { rootMargin: '60% 0px 60% 0px' });
  io.observe(canvas);
  const draw = (): void => {
    if (!ready) return;
    syncOcc();
    const n = place();
    const a = performance.now();
    present();
    drawMs += performance.now() - a; frames++;
    void n;
  };
  const tick = (): void => {
    raf = 0;
    if (!visible || !ready) { running = false; return; }
    const t = performance.now() / 1000, dt = Math.min(0.1, t - now);
    now = t;
    if (HOLD === null && !reduce) { toy(dt); step(dt); kick(dt); }
    draw();
    raf = requestAnimationFrame(tick);
  };
  function wake(): void { if (!running && visible && ready) { running = true; now = performance.now() / 1000; raf = requestAnimationFrame(tick); } }
  const readyP = loaded.then(() => { place(); draw(); wake(); }).catch((e) => { console.warn('wyoming room: the family did not load', e); canvas.remove(); });

  const fam: Family = {
    ready: readyP,
    info: () => ({
      canvas: [cw, ch, BW, BH], at: [cx0, cy0], path: { m: Math.round(LP * 10) / 10, from: [Math.round(xA), Math.round(yA)], to: [Math.round(xB), Math.round(yB)] },
      strips: [kTop, kBot], copied: [...copied.entries()].map(([k, v]) => [k, !!v.t]), ready, visible, running, frames,
      drawMs: frames ? Math.round((drawMs / frames) * 100) / 100 : 0, triangles: triangles * st.filter((r) => r.on).length,
      on: st.map((r) => (r.on ? Math.round(r.s * 10) / 10 : null)), halt, look: Math.round(lookV * 100) / 100, cycle: Math.round(CYCLE),
      sun: [sun.x, sun.y, sun.z].map((v) => Math.round(v * 1000) / 1000), puffs: dustGeo.instanceCount,
      // the lead's picture in the window (CSS px), where the pointer halts the file
      lead: (() => { const b = canvas.getBoundingClientRect(), r = st[0]; return r.on ? [Math.round(b.left + r.x * ppm), Math.round(b.top + r.z * sinP * ppm - 1.3 * cosP * ppm)] : null; })(),
    }),
    hold: async (t) => {
      await loaded;
      // (three seconds walked up to t, so the dust behind them is as it would be)
      if (t !== null) { putPass(t - 3); for (let i = 0; i < 60; i++) { now += 0.05; step(0.05); place(); kick(0.05); } }
      place(); draw();
      await device.queue.onSubmittedWorkDone();
    },
    bench: async (n = 60) => {
      await loaded;
      const run = async (with_: boolean): Promise<number> => {
        const v = group.visible, dv = dust.visible;
        group.visible = with_; dust.visible = with_ && dv;
        const xs: number[] = [];
        for (let i = 0; i < n; i++) {
          await device.queue.onSubmittedWorkDone();
          const a = performance.now();
          present();
          await device.queue.onSubmittedWorkDone();
          xs.push(performance.now() - a);
        }
        group.visible = v; dust.visible = dv;
        xs.sort((a, b) => a - b);
        return xs[Math.floor(n / 2)];
      };
      const ms = await run(true), base = await run(false);
      return { ms: Math.round(ms * 1000) / 1000, base: Math.round(base * 1000) / 1000, n };
    },
    selftest: async (tm: number, inGround: boolean, dev: boolean, op: { lin?: boolean; aa?: boolean; alpha?: boolean; wait?: boolean; manual?: boolean } = {}) => {
      const c = document.createElement('canvas');
      c.style.cssText = 'position:absolute;left:0;top:0;width:400px;height:600px';
      (inGround ? rideEl : document.body).appendChild(c);
      const base = { canvas: c, alpha: op.alpha ?? true, antialias: op.aa ?? true };
      const r = new WebGPURenderer((dev ? { ...base, device } : base) as any);
      r.setPixelRatio(1); r.setSize(400, 600, false); r.toneMapping = tm as any; r.setClearColor(new Color(0, 0, 0), op.alpha === false ? 1 : 0);
      if (op.lin) r.outputColorSpace = 'srgb-linear' as any;
      const sc = new Scene();
      const k = new OrthographicCamera(0, 4, 0, -6, 0.1, 400);
      k.position.set(0, 100 * sinP, 100 * cosP); k.up.set(0, cosP, -sinP); k.lookAt(0, 0, 0);
      const b = new Mesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new MeshBasicNodeMaterial({ color: 0xff0000 }));
      b.position.set(2, 0, 4); sc.add(b);
      await r.init();
      if (op.manual) {
        r.toneMapping = 0 as any; r.outputColorSpace = 'srgb-linear' as any;
        const mrt = new RenderTarget(400, 600, { type: HalfFloatType, samples: 4 });
        const qm = new QuadMesh(new NodeMaterial()); (qm.material as any).fragmentNode = renderOutput(texture(mrt.texture, screenUV), tm as any, 'srgb' as any);
        r.setRenderTarget(mrt); r.render(sc, k); r.setRenderTarget(null); qm.render(r);
      } else r.render(sc, k);
      if (op.wait) await ((r as any).backend.device as GPUDevice).queue.onSubmittedWorkDone();
      const c2 = document.createElement('canvas'); c2.width = 400; c2.height = 600; const g = c2.getContext('2d')!; g.drawImage(c, 0, 0);
      const d = g.getImageData(0, 0, 400, 600).data; let n = 0, rgb = 0; for (let i = 3; i < d.length; i += 4) { if (d[i] > 8) n++; if (d[i - 3] + d[i - 2] + d[i - 1] > 8) rgb++; }
      const inf = { calls: (r as any).info?.render?.drawCalls, tris: (r as any).info?.render?.triangles, frame: (r as any).info?.render?.frame, calls2: (r as any).info?.render?.calls };
      const rt = new RenderTarget(400, 600); r.setRenderTarget(rt); r.render(sc, k); r.setRenderTarget(null);
      const px = await r.readRenderTargetPixelsAsync(rt, 0, 0, 400, 600) as Uint8Array; let nrt = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 8 || px[i - 3] > 8) nrt++;
      const cam = { mw: [...k.matrixWorld.elements].map((v) => Math.round(v * 100) / 100), pm: [...k.projectionMatrix.elements].map((v) => Math.round(v * 1000) / 1000), bmw: [...b.matrixWorld.elements].map((v) => Math.round(v * 100) / 100) };
      // and the module's own renderer on that scene
      present(sc, k);
      const g2 = document.createElement('canvas').getContext('2d')!; g2.canvas.width = BW; g2.canvas.height = BH; g2.drawImage(canvas, 0, 0);
      const d2 = g2.getImageData(0, 0, BW, BH).data; let n2 = 0; for (let i = 3; i < d2.length; i += 4) if (d2[i] > 8) n2++;
      r.dispose(); c.remove();
      return { fresh: n, rgb, inf, nrt, cam, mine: n2, mineTM: renderer.toneMapping, minePR: renderer.getPixelRatio(), mineSize: [canvas.width, canvas.height], rt: (renderer as any).getRenderTarget?.() ? 'set' : 'null' };
    },
    /** checks: draw now and count the canvas's covered pixels in the same task (and their mean colour) */
    snap: () => {
      place(); present();
      const c2 = document.createElement('canvas'); c2.width = BW; c2.height = BH;
      const g = c2.getContext('2d')!; g.drawImage(canvas, 0, 0);
      const d = g.getImageData(0, 0, BW, BH).data;
      let n = 0, r = 0, gg = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 8) { n++; r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
      return { covered: n, mean: n ? [r / n, gg / n, b / n].map(Math.round) : null, ctx: !!(renderer as any).backend?.context, size: [canvas.width, canvas.height] };
    },
    dispose: () => {
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
      dustGeo.dispose(); dustMat.dispose(); occRT.dispose(); outRT?.dispose(); outQuad?.material.dispose();
      renderer.dispose();
      canvas.remove();
      mounted = null;
    },
  };
  mounted = fam;
  (window as any).__family = fam;
  return fam;
}

// ---- COPIED from islands/wyoming/riders.ts bakeWalk (round eight's horse; the ?walk=old branch left out)
function bakeWalk(scene: Group, clip: AnimationClip, unit: number, horse: SkinnedMesh, rider: SkinnedMesh | undefined): DataTexture {
  const root = new Group();
  root.add(scene);
  scene.scale.setScalar(unit);
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(clip).play();
  const sk = horse.skeleton, nb = sk.bones.length;
  const data = new Float32Array(nb * 16 * PHASES);
  let seat = 0;
  if (rider) {
    const tot = new Float64Array(nb), si = rider.geometry.attributes.skinIndex, sw = rider.geometry.attributes.skinWeight;
    for (let i = 0; i < si.count; i++) for (let j = 0; j < 4; j++) tot[si.getComponent(i, j)] += sw.getComponent(i, j);
    seat = tot.indexOf(Math.max(...tot));
  }
  const seatQ: Quaternion[] = [];
  const pv = new Vector3(), sv = new Vector3();
  for (let k = 0; k < PHASES; k++) {
    mixer.setTime(k / PHASES);
    root.updateMatrixWorld(true);
    sk.update();
    data.set(sk.boneMatrices!.subarray(0, nb * 16), k * nb * 16);
    const qq = new Quaternion();
    sk.bones[seat].matrixWorld.decompose(pv, qq, sv);
    seatQ.push(qq);
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  const mean = new Quaternion(0, 0, 0, 0);
  for (const qq of seatQ) { const g = mean.dot(qq) < 0 ? -1 : 1; mean.set(mean.x + g * qq.x, mean.y + g * qq.y, mean.z + g * qq.z, mean.w + g * qq.w); }
  mean.normalize().invert();
  for (let k = 0; k < PHASES; k++) {
    const d = seatQ[k].clone().multiply(mean);
    if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
    const sn = Math.sqrt(Math.max(1e-12, 1 - d.w * d.w)), a = (2 * Math.acos(Math.min(1, d.w))) / sn;
    const dx = d.z * a * CROWN, dz = -d.x * a * CROWN;
    for (let b = 0; b < nb; b++) { const o = (k * nb + b) * 16; data[o + 3] = dx; data[o + 7] = 0; data[o + 11] = dz; }
  }
  const tex = new DataTexture(data, nb * 4, PHASES, RGBAFormat, FloatType);
  tex.minFilter = tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ---- COPIED from islands/wyoming/riders.ts dressTexture
function dressTexture(): DataTexture {
  const Wd = KEYS.length;
  const data = new Float32Array(Wd * COUNT * 4);
  RIDERS.forEach((d, i) => {
    const c = COATS[i % COATS.length];
    const v = (rgb: RGB, w = 0): number[] => [...lin(rgb), w];
    const row: Record<Key, number[]> = {
      cBody: v(c.body, c.paint), cPoints: v(c.points, c.pointShare), cSocks: [...c.socks], cMane: v(c.mane, c.blaze),
      rSkin: v(d.skin), rShirt: v(d.shirt), rJeans: v(d.jeans), rBoots: v(d.boots), rHat: v(d.hat ?? [0, 0, 0]), rHair: v(d.hair),
      flags: [d.hat ? 1 : 0, d.tail ? 1 : 0, d.long ? 1 : 0, d.glasses ? 1 : 0],
      rOver: v(d.over?.colour ?? [0, 0, 0], d.over ? (d.over.kind === 'vest' ? 1 : 2) : 0),
      rPlaid: v(d.plaid?.[0] ?? [0, 0, 0], d.plaid?.[1] ?? 0), rOPlaid: v(d.over?.plaid?.[0] ?? [0, 0, 0], d.over?.plaid?.[1] ?? 0),
      flags2: [d.short ? 1 : 0, d.woman ? 1 : 0, 0, 0],
    };
    KEYS.forEach((k, j) => data.set(row[k], (i * Wd + j) * 4));
  });
  const tex = new DataTexture(data, Wd, COUNT, RGBAFormat, FloatType);
  tex.minFilter = tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

interface Look { yaw: N; pitch: N; pivot: N }

/** COPIED from islands/wyoming/riders.ts skinner, with the wrangler's look (the rider's head and hat, by COLOR_0.g over
 *  0.88, turned about his neck in the bind's frame before the skin: yaw toward the pointer, pitch up) and, for the
 *  shadows, every part laid on the ground along the sun. */
function skinner(bones: DataTexture, dress: DataTexture, fold: boolean, lk: Look | null, flat: Vector3 | null): () => void {
  return Fn(() => {
    const A = attribute('iA', 'vec4') as N, B = attribute('iB', 'vec4') as N;
    const f = (B.y as N).mul(PHASES).toVar() as N;
    const r0 = floor(f).toVar() as N, w = f.sub(r0).toVar() as N, r1 = mod(r0.add(1), PHASES).toVar() as N;
    const J = attribute('aJoint', 'vec4') as N, Wt = attribute('aWeight', 'vec4') as N;
    let p = positionLocal.toVar() as N, n = normalLocal.toVar() as N;
    if (fold && lk) {
      // the look: about the neck, the head's share by its height over the seat; yaw about up, then pitch back
      const g = (attribute('color', 'vec4') as N).y;
      const k = smoothstep(0.86, 0.97, g).mul(B.w);
      const ya = lk.yaw.mul(k), pa = lk.pitch.mul(k);
      const rel = p.sub(lk.pivot);
      const cy = cos(ya), sy = sin(ya), cp = cos(pa), sp = sin(pa);
      const r1v = vec3(rel.x.mul(cy).add(rel.z.mul(sy)), rel.y, rel.x.negate().mul(sy).add(rel.z.mul(cy)));
      const fwd = vec3(sy, 0, cy), side = vec3(cy, 0, sy.negate());
      // pitch about the head's own side axis (after the yaw)
      const along = dot(r1v, fwd), upv = r1v.y, acr = dot(r1v, side);
      const r2 = side.mul(acr).add(fwd.mul(along.mul(cp).sub(upv.mul(sp)))).add(vec3(0, along.mul(sp).add(upv.mul(cp)), 0));
      p = lk.pivot.add(r2).toVar();
      const nn = vec3(n.x.mul(cy).add(n.z.mul(sy)), n.y, n.x.negate().mul(sy).add(n.z.mul(cy)));
      n = mix(n, nn, k).toVar();
    }
    const P0 = vec3(0).toVar() as N, P1 = vec3(0).toVar() as N, Nn = vec3(0).toVar() as N;
    const col = (j: N, kk: number, r: N): N => textureLoad(bones, ivec2(vec2(j.add(kk + 0.25), r.add(0.25)))) as N;
    let sway: N = null;
    for (const c of ['x', 'y', 'z', 'w']) {
      const j = (J[c] as N).mul(4).toVar() as N, wt = Wt[c] as N;
      const a0 = col(j, 0, r0), a1 = col(j, 1, r0), a2 = col(j, 2, r0), a3 = col(j, 3, r0);
      const b0 = col(j, 0, r1), b1 = col(j, 1, r1), b2 = col(j, 2, r1), b3 = col(j, 3, r1);
      if (fold && c === 'x') sway = mix(vec3(a0.w, a1.w, a2.w), vec3(b0.w, b1.w, b2.w), w);
      P0.addAssign(a0.xyz.mul(p.x).add(a1.xyz.mul(p.y)).add(a2.xyz.mul(p.z)).add(a3.xyz).mul(wt));
      P1.addAssign(b0.xyz.mul(p.x).add(b1.xyz.mul(p.y)).add(b2.xyz.mul(p.z)).add(b3.xyz).mul(wt));
      Nn.addAssign(mix(a0.xyz, b0.xyz, w).mul(n.x).add(mix(a1.xyz, b1.xyz, w).mul(n.y)).add(mix(a2.xyz, b2.xyz, w).mul(n.z)).mul(wt));
    }
    let sp = mix(P0, P1, w) as N;
    if (fold) {
      sp = sp.add(sway.mul((attribute('color', 'vec4') as N).y));
      const row = (B.z as N).add(0.25);
      const flags = textureLoad(dress, ivec2(vec2(float(KEYS.indexOf('flags') + 0.25), row))) as N;
      const over = textureLoad(dress, ivec2(vec2(float(KEYS.indexOf('rOver') + 0.25), row))) as N;
      const part = (attribute('color', 'vec4') as N).w;
      const keep = select(part.lessThan(0.5), float(1), select(part.lessThan(1.5), flags.x, select(part.lessThan(2.5), flags.y,
        select(part.lessThan(3.5), step(0.5, over.w), select(part.lessThan(4.5), flags.z, select(part.lessThan(5.5), flags.w, float(1)))))));
      sp = sp.mul(keep);
    }
    const ca = cos((B.x as N).negate()), sa = sin((B.x as N).negate()), cyw = cos(A.w), syw = sin(A.w);
    const rot = (v: N): N => {
      const y1 = v.y.mul(ca).sub(v.z.mul(sa)), z1 = v.y.mul(sa).add(v.z.mul(ca));
      return vec3(v.x.mul(cyw).add(z1.mul(syw)), y1, v.x.negate().mul(syw).add(z1.mul(cyw)));
    };
    let out = rot(sp).add(A.xyz) as N;
    if (flat) {
      // laid on the ground along the sun (2 cm up; a folded part stays a point)
      const s = vec3(flat.x, flat.y, flat.z);
      out = out.sub(s.mul(out.y.sub(0.02).div(flat.y))).toVar();
    }
    positionLocal.assign(out);
    normalLocal.assign(normalize(rot(Nn)));
  }, 'void') as unknown as () => void;
}

/** The shadows: every part flattened on the ground along the sun, dark at the sage shade's strength, each pixel once.
 *  (rooms-fixes-a-2) Once by the stencil, not the depth: all at one depth on paper, the flattened triangles fought in
 *  the depth test, and the second fragments that passed darkened the shadow twice in a mottled pattern (it read as
 *  sage leaves inside a horse's shadow on bare dirt, phone, November 6). The first fragment marks the pixel, any
 *  other is refused. */
function shadowMaterial(bones: DataTexture, dressT: DataTexture, srcM: Record<string, SkinnedMesh>, sun: Vector3): { horse: MeshBasicNodeMaterial; rider: MeshBasicNodeMaterial } {
  const twoBodies = !!srcM.rider_f;
  const make = (fold: boolean): MeshBasicNodeMaterial => {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    m.depthFunc = LessEqualDepth;
    m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = NotEqualStencilFunc; m.stencilZPass = ReplaceStencilOp;
    m.colorNode = vec3(0, 0, 0);
    m.opacityNode = float(SHADOW);
    const place = skinner(bones, dressT, fold, null, sun);
    const mm = m as unknown as { setupPosition: (b: unknown) => unknown };
    const setup = mm.setupPosition.bind(m);
    mm.setupPosition = (b: unknown) => { place(); if (fold && twoBodies) bodyFold(dressT)(); return setup(b); };
    return m;
  };
  return { horse: make(false), rider: make(true) };
}

const per = (dressTex: DataTexture, k: Key): N => {
  const rid = (attribute('iB', 'vec4') as N).z;
  return textureLoad(dressTex, ivec2(vec2(float(KEYS.indexOf(k) + 0.25), rid.add(0.25))));
};
/** COPIED from riders.ts makeMaterials' bodyFold: the parts of the body a rider does not have folded to a point */
const bodyFold = (dressTex: DataTexture): (() => void) => Fn(() => {
  const part = (attribute('color', 'vec4') as N).w;
  const woman = (per(dressTex, 'flags2') as N).y, flags = per(dressTex, 'flags') as N, over = per(dressTex, 'rOver') as N;
  const isMan = MAN_ONLY.map((k) => part.sub(k).abs().lessThan(0.5)).reduce((a: N, b: N) => a.or(b));
  const own = select(part.lessThan(WOMAN_FROM + 0.5), float(1), select(part.lessThan(WOMAN_FROM + 1.5), flags.x,
    select(part.lessThan(WOMAN_FROM + 2.5), step(0.5, over.w), flags.w)));
  const keep = select(part.lessThan(WOMAN_FROM - 0.5), select(isMan, float(1).sub(woman), float(1)), woman.mul(own));
  positionLocal.assign(positionLocal.mul(keep));
}, 'void') as unknown as () => void;

/** COPIED from islands/wyoming/riders.ts makeMaterials (the coat, the mane and tail, the tack, the riders), lit by
 *  `light` and tested against the room's sage (`occlude`); the plaid and the face held at a near look (the lens is
 *  parallel: its 100 px a metre is a camera about 7 m off) */
function makeMaterials(src: Record<string, SkinnedMesh>, bones: DataTexture, dressTex: DataTexture, light: (n: N, lit: N) => N, occlude: (c: N) => N, lk: Look, sunR: N, sunE: N): Record<string, MeshBasicNodeMaterial> {
  const pr = (k: Key): N => per(dressTex, k);
  const nW = normalize(normalWorld) as N;
  const nReal = vec3(nW.z, nW.x, nW.y);
  const lit = (albedo: N): N => occlude(albedo.mul(light(nReal, float(1))));
  const mapOf = (name: string, raw: boolean): Texture | null => {
    const t = (src[name]?.material as { map?: Texture } | undefined)?.map ?? null;
    if (t && raw) { t.colorSpace = NoColorSpace; t.needsUpdate = true; }
    if (t) t.anisotropy = 4;
    return t;
  };
  const twoBodies = !!src.rider_f;
  const skinned = (m: MeshBasicNodeMaterial, fold: boolean): void => {
    const place = skinner(bones, dressTex, fold, fold ? lk : null, null);
    const mm = m as unknown as { setupPosition: (b: unknown) => unknown };
    const setup = mm.setupPosition.bind(m);
    mm.setupPosition = (b: unknown) => { place(); if (fold && twoBodies) bodyFold(dressTex)(); return setup(b); };
  };
  const out: Record<string, MeshBasicNodeMaterial> = {};
  const EYE = 7; // metres: the parallel lens' scale as a near camera's distance (the plaid kept, the face's features eased)
  {
    const m = new MeshBasicNodeMaterial();
    const tex = mapOf('horse', true);
    const T = (tex ? texture(tex, uv()) : vec3(0.5, 0, 0)) as N;
    const detail = clamp(T.x.mul(2), 0.35, 1.6);
    const white = T.y, pink = T.z;
    const col = attribute('color', 'vec4') as N;
    const down = col.x, legId = col.y, face = col.z;
    const cBody = pr('cBody'), cPoints = pr('cPoints'), cSocks = pr('cSocks'), cMane = pr('cMane');
    const WHITE = vec3(0.62, 0.6, 0.56);
    let a: N = cBody.xyz;
    a = mix(a, WHITE, white.mul(cBody.w));
    a = mix(a, vec3(0.55, 0.3, 0.28), pink.mul(cBody.w));
    a = mix(a, cPoints.xyz, smoothstep(0.0, 0.25, down).mul(cPoints.w));
    const sock = select(legId.lessThan(0.25), cSocks.x, select(legId.lessThan(0.5), cSocks.y, select(legId.lessThan(0.75), cSocks.z, cSocks.w)));
    a = mix(a, WHITE, smoothstep(float(1).sub(sock).sub(0.05), float(1).sub(sock).add(0.05), down).mul(step(0.01, legId)).mul(step(0.01, sock)));
    a = mix(a, WHITE, smoothstep(0.3, 0.6, face).mul(cMane.w));
    a = mix(a, vec3(0.05, 0.045, 0.04), smoothstep(0.88, 0.95, down));
    // a summer coat's sheen: a soft highlight of the sun on the hair, where the coat faces half way between the sun and the eye
    const vW = normalize(cameraPosition.sub(positionWorld)) as N;
    const hR = normalize(vec3(vW.z, vW.x, vW.y).add(sunR));
    const sheen = pow(max(dot(nReal, hR), 0), 10).mul(max(dot(nReal, sunR), 0)).mul(SHEEN);
    m.colorNode = occlude(max(a.mul(detail), vec3(0.01)).mul(light(nReal, float(1))).add(sunE.mul(sheen)));
    skinned(m, false);
    out.horse = m;
  }
  {
    const m = new MeshBasicNodeMaterial({ side: DoubleSide, alphaTest: 0.35 });
    const tex = mapOf('hair', true);
    const strand = (tex ? (texture(tex, uv()) as N).x : float(1)) as N;
    m.colorNode = lit((pr('cMane') as N).xyz.mul(float(0.65).add(strand.mul(0.5))));
    m.opacityNode = strand;
    skinned(m, false);
    out.hair = m;
  }
  {
    const m = new MeshBasicNodeMaterial();
    const leather = (name: string): N => { const tex = mapOf(name, false); return tex ? (texture(tex, uv()) as N).xyz : vec3(0.2, 0.1, 0.05); };
    m.colorNode = lit(select((attribute('aPart', 'float') as N).lessThan(0.5), leather('saddle'), leather('bridle')));
    skinned(m, false);
    out.tack = m;
  }
  {
    const C = attribute('color', 'vec4') as N;
    const kind = C.x.mul(16).round();
    const rSkin = pr('rSkin'), rShirt = pr('rShirt'), rJeans = pr('rJeans'), rBoots = pr('rBoots'), rHat = pr('rHat'), rHair = pr('rHair');
    const rOver = pr('rOver'), rPlaid = pr('rPlaid'), rOPlaid = pr('rOPlaid'), flags = pr('flags'), flags2 = pr('flags2');
    const dist = float(EYE);
    const q = uv().div(0.065);
    const band = (x: N): N => smoothstep(0.27, 0.33, fract(x).sub(0.5).abs());
    const check = mix(band(q.x).add(band(q.y)).mul(0.5), float(0.38), smoothstep(5, 12, dist));
    const shirtC = mix(rShirt.xyz, rPlaid.xyz, check.mul(rPlaid.w));
    const overC = mix(rOver.xyz, rOPlaid.xyz, check.mul(rOPlaid.w));
    const sleeveC = select(rOver.w.greaterThan(1.5), overC, shirtC);
    const forearmC = select(flags2.x.greaterThan(0.5), rSkin.xyz, sleeveC);
    const feat = smoothstep(9, 22, dist);
    const eyeC = mix(vec3(0.012, 0.01, 0.009), rSkin.xyz, feat);
    const browC = mix(rHair.xyz.mul(0.5), rSkin.xyz, feat);
    const lipC = mix(rSkin.xyz.mul(vec3(0.72, 0.5, 0.48)), rSkin.xyz, feat);
    const whiteC = mix(vec3(0.62, 0.6, 0.56), rSkin.xyz, feat);
    const cols: N[] = [rSkin.xyz, shirtC, rJeans.xyz, rBoots.xyz, rHat.xyz, rHair.xyz, overC, sleeveC, forearmC, eyeC, browC, lipC,
      vec3(0.01, 0.01, 0.012), vec3(0.06, 0.028, 0.012), rHat.xyz.mul(0.3), whiteC];
    let dressC: N = cols[cols.length - 1];
    for (let k = cols.length - 2; k >= 0; k--) dressC = select(kind.lessThan(k + 0.5), cols[k], dressC);
    const sunShare = mix(float(1), C.z, flags.x);
    const m = new MeshBasicNodeMaterial();
    m.colorNode = occlude(dressC.mul(light(nReal, sunShare)));
    skinned(m, true);
    out.rider = m;
  }
  return out;
}
