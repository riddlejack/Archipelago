// The bowl's ground and its forest. The ground is the laser survey's bare earth (with the drawn bed under the
// lake); the forest is a second surface standing on it, the survey's first return minus its bare earth, so every
// crown is where a tree is. The rock's colours are read from the stack photograph; the meadows' and the forest's are
// grass and leaf colours measured on his photographs (light.ts, GRASS and LEAF), and their sun side and shade come
// from the light.
import * as THREE from 'three/webgpu';
import { abs, atan, attribute, cameraPosition, clamp, cos, cross, dFdx, dFdy, dot, exp, float, floor, Fn, fract, fwidth, hash, If, length, max, min, mix, normalize, positionLocal, positionWorld, pow, select, sin, smoothstep, sqrt, step, texture, vec2, vec3, vec4 } from 'three/tsl';
import { loadTexture } from '../textures';
import { normalBytes } from './normal-bytes';
import { BASE, drawnSurface, INLAY_BLEND, INLAY_STEP, MESH_STEP, meshStep, type Cut, type FineTopology, type Inlay } from './cut';
import { planedSection } from './cut-faces';
import { coverOver, GRASS, GREENUP, LEAF, leafNode, srgb, type Env } from './light';
import { hash2, hexTaps } from '../abisko/stochastic';
import { inNearField } from './near-field';
import { CLIFF, forestRise, SHEER, stoodCrowns } from './trees';

// (MESH_STEP: how many height samples to a vertex of the drawn ground, now in cut.ts beside the inlay's)
export { MESH_STEP };

function grid(cut: Cut, y: (i: number) => number, step = 1) {
  const { w, h, W, D } = cut;
  const gw = (w - 1) / step + 1, gh = (h - 1) / step + 1;
  const pos = new Float32Array(gw * gh * 3);
  for (let j = 0, o = 0; j < gh; j++) {
    const z = ((j * step) / (h - 1) - 0.5) * D;
    for (let i = 0; i < gw; i++, o++) {
      pos[o * 3] = ((i * step) / (w - 1) - 0.5) * W;
      pos[o * 3 + 1] = y(j * step * w + i * step);
      pos[o * 3 + 2] = z;
    }
  }
  return { pos, gw, gh };
}

function quads(gw: number, gh: number, keep?: (i: number, j: number) => boolean) {
  let n = 0;
  for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) if (!keep || keep(i, j)) n++;
  const idx = new Uint32Array(n * 6);
  for (let j = 0, t = 0; j < gh - 1; j++) {
    for (let i = 0; i < gw - 1; i++) {
      if (keep && !keep(i, j)) continue;
      const a = j * gw + i, b = a + 1, c = a + gw, e = c + 1;
      idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = e;
    }
  }
  return idx;
}

/** A height field's normals at the file's resolution as a texture (xyz * 0.5 + 0.5), row 0 the far edge. */
/** THE STEPS' FACING (November 7, the proxy's third walk, E1: "dashed blue-teal blotches along the school's foot"): in
 *  the town's 1 m inlay a seat's or a street's step along a line at a slant to the grid jogs a cell every few cells,
 *  and its little faces, read one by one, turned to and from the sun in a dashed line. There each slope is averaged
 *  over the two cells either side across it (weights 1 2 2 2 1), so a jogging step faces one way along its length.
 *  `?groundnormal=sharp` as before. */
const NORMAL_WIDE = typeof location === 'undefined' || new URLSearchParams(location.search).get('groundnormal') !== 'sharp';
/** The texture of a height field's normals; its bytes from normal-bytes.ts (on the page's thread, or the worker's below). */
function normalTexture(g: { w: number; h: number }, px: Uint8Array) {
  const t = new THREE.DataTexture(px, g.w, g.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** (speed build, lever 5) The normals made on a worker: 240 ms of High places' main thread in the load. The texture is
 *  handed out at once with its bytes zero; the worker's bytes are put in it when they come, and the reveal waits for
 *  them (groundNormalsReady, a hold in def.ts), so the first frame has them. ?offthread=off: on the page's thread. */
const OFF_THREAD = typeof location === 'undefined' || new URLSearchParams(location.search).get('offthread') !== 'off';
let normalWorker: Worker | null = null;
let asked = 0;
const waiting = new Map<number, (px: Uint8Array | null) => void>();
const normalsPending: Promise<unknown>[] = [];
function normalsOnWorker(g: Cut | Inlay, wide: boolean): Promise<Uint8Array | null> {
  if (!normalWorker) {
    normalWorker = new Worker(new URL('./normal-worker.ts', import.meta.url), { type: 'module' });
    normalWorker.onmessage = (e: MessageEvent<{ id: number; px?: Uint8Array; error?: string }>) => {
      const done = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.error) console.warn('high places: the normals worker failed, made here', e.data.error);
      done?.(e.data.px ?? null);
    };
  }
  const id = ++asked;
  return new Promise((res) => {
    waiting.set(id, res);
    // the heights copied (the page goes on reading its own)
    normalWorker!.postMessage({ id, w: g.w, h: g.h, W: g.W, D: g.D, ground: g.ground.slice(), wide });
  });
}
/** The normals the worker owes, all in (def.ts holds the reveal on it). */
export async function groundNormalsReady(): Promise<void> {
  // (any asked for while these were awaited, too)
  let n: number;
  do {
    n = normalsPending.length;
    await Promise.all(normalsPending);
  } while (n !== normalsPending.length);
}
function makeGroundNormal(g: Cut | Inlay): THREE.DataTexture {
  const wide = NORMAL_WIDE && 'rect' in g;
  if (!OFF_THREAD || typeof Worker === 'undefined') return normalTexture(g, normalBytes(g.w, g.h, g.W, g.D, g.ground, wide));
  const px = new Uint8Array(g.w * g.h * 4);
  const t = normalTexture(g, px);
  normalsPending.push(
    normalsOnWorker(g, wide).then((got) => {
      px.set(got ?? normalBytes(g.w, g.h, g.W, g.D, g.ground, wide));
      t.needsUpdate = true;
    }),
  );
  return t;
}

const GROUND_N = new WeakMap<Cut | Inlay, THREE.DataTexture>();
/** The bare ground's facing at the file's resolution: made once for a cut (or its inlay), used by the ground and by
 *  the forest on it. */
function groundNormal(g: Cut | Inlay) {
  let t = GROUND_N.get(g);
  if (!t) GROUND_N.set(g, (t = makeGroundNormal(g)));
  return t;
}

/** The inlay's share at a world position (TSL): 0 on its edge and outside, 1 from INLAY_BLEND metres in (as
 *  Inlay.weight on the CPU). */
export function inlayWeight(inl: Inlay, p: any) {
  const [x0, z0, x1, z1] = inl.rect;
  const d = min(min(p.x.sub(x0), float(x1).sub(p.x)), min(p.z.sub(z0), float(z1).sub(p.z)));
  return smoothstep(0.0, INLAY_BLEND, d);
}
/** A world (x, z) node to the inlay's own 0..1 (as env.slabUv is to the cut's). */
export function inlayUv(inl: Inlay, xz: any) {
  const [x0, z0] = inl.rect;
  return xz.sub(vec2(x0, z0)).div(vec2(inl.W, inl.D));
}

/** The cut's drawn mesh with the inlay's rectangle left out (its edges lie on the mesh's lattice): which quads of a
 *  grid of gw x gh vertices, every `step`-th sample, are kept. */
function outsideInlay(cut: Cut, step: number) {
  const inl = cut.inlay;
  if (!inl) return undefined;
  const q = (cut.W / (cut.w - 1)) * step;
  const [x0, z0, x1, z1] = inl.rect;
  const i0 = Math.round((x0 + cut.W / 2) / q), i1 = Math.round((x1 + cut.W / 2) / q);
  const j0 = Math.round((z0 + cut.D / 2) / q), j1 = Math.round((z1 + cut.D / 2) / q);
  return (i: number, j: number) => i < i0 || i >= i1 || j < j0 || j >= j1;
}

/** The inlay's drawn grid with a skirt: `y` its vertex heights (gw x gh, every INLAY_STEP-th sample), `extra` a second
 *  per-vertex value carried down the skirt (the canopy's lift), `keep` which quads. The skirt hangs `drop` metres
 *  under the edge, both ways round, so that no sub-pixel crack between it and the cut's mesh lets the void through. */
function inlayGeometry(inl: Inlay, y: Float32Array, o: { keep?: (i: number, j: number) => boolean; extra?: Float32Array; drop?: number; all?: boolean; skirt?: boolean; stride?: number } = {}) {
  // (`stride`: every stride-th vertex of the drawn grid each way, its quads that much larger: the canopy's hull at the
  // cut's own 4 m; the grid's edges lie on the cut's lattice, so the two still meet vertex to vertex)
  const S = o.stride ?? 1, GW = inl.drawn.gw;
  const gw = (inl.drawn.gw - 1) / S + 1, gh = (inl.drawn.gh - 1) / S + 1;
  const src = (k: number) => (S === 1 ? k : Math.floor(k / gw) * S * GW + (k % gw) * S);
  const [x0, z0] = inl.rect;
  const dx = (S * INLAY_STEP * inl.W) / (inl.w - 1), dz = (S * INLAY_STEP * inl.D) / (inl.h - 1);
  const edge: number[] = [];
  for (let i = 0; i < gw - 1; i++) edge.push(i); // far, left to right
  for (let j = 0; j < gh - 1; j++) edge.push(j * gw + gw - 1); // right, far to near
  for (let i = gw - 1; i > 0; i--) edge.push((gh - 1) * gw + i); // near, right to left
  for (let j = gh - 1; j > 0; j--) edge.push(j * gw); // left, near to far
  const n = gw * gh, m = edge.length;
  const pos = new Float32Array((n + m) * 3);
  const ex = o.extra ? new Float32Array(n + m) : null;
  for (let j = 0, k = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++, k++) {
      pos[k * 3] = x0 + i * dx;
      pos[k * 3 + 1] = y[src(k)];
      pos[k * 3 + 2] = z0 + j * dz;
      if (ex) ex[k] = o.extra![src(k)];
    }
  }
  const drop = o.drop ?? 4;
  edge.forEach((v, e) => {
    pos[(n + e) * 3] = pos[v * 3];
    pos[(n + e) * 3 + 1] = pos[v * 3 + 1] - drop;
    pos[(n + e) * 3 + 2] = pos[v * 3 + 2];
    if (ex) ex[n + e] = ex[v];
  });
  const top = quads(gw, gh, o.keep);
  const idx = new Uint32Array(top.length + m * 12);
  idx.set(top);
  let t = top.length;
  for (let e = 0; e < m; e++) {
    const a = edge[e], b = edge[(e + 1) % m], c = n + e, d = n + ((e + 1) % m);
    if (o.skirt === false) continue;
    if (o.keep && !o.all) {
      // only under kept ground (the canopy): where a quad next to this stretch of edge is drawn
      const ia = a % gw, ja = Math.floor(a / gw), ib = b % gw, jb = Math.floor(b / gw);
      const qi = Math.min(Math.min(ia, ib), gw - 2), qj = Math.min(Math.min(ja, jb), gh - 2);
      if (!o.keep(qi, qj)) continue;
    }
    idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = d;
    idx[t++] = a; idx[t++] = b; idx[t++] = c; idx[t++] = b; idx[t++] = d; idx[t++] = c;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (ex) geo.setAttribute('lift', new THREE.BufferAttribute(ex, 1));
  geo.setIndex(new THREE.BufferAttribute(idx.subarray(0, t), 1));
  geo.computeBoundingSphere();
  return geo;
}

/** The inlay's ground as the banks draw it (cut.ts THE BANKS): every 1 m sample a vertex (only those the triangles
 *  name are drawn), the triangles of the 2 m quads `keep` keeps, and the skirt hung under the whole edge as
 *  inlayGeometry's (its edge vertices every metre: on the edge the inlay is the cut's drawn ground, straight between
 *  its 4 m vertices, so the extra ones lie on the lines the 2 m ones drew). */
function fineInlayGeometry(inl: Inlay, fine: FineTopology, o: { keep?: (i: number, j: number) => boolean; skirt?: boolean } = {}) {
  const { w, h, y } = fine;
  const [x0, z0] = inl.rect;
  const dx = inl.W / (w - 1), dz = inl.D / (h - 1);
  const edge: number[] = [];
  for (let i = 0; i < w - 1; i++) edge.push(i);
  for (let j = 0; j < h - 1; j++) edge.push(j * w + w - 1);
  for (let i = w - 1; i > 0; i--) edge.push((h - 1) * w + i);
  for (let j = h - 1; j > 0; j--) edge.push(j * w);
  const n = w * h, m = edge.length;
  const pos = new Float32Array((n + m) * 3);
  for (let j = 0, k = 0; j < h; j++) {
    for (let i = 0; i < w; i++, k++) {
      pos[k * 3] = x0 + i * dx;
      pos[k * 3 + 1] = y[k];
      pos[k * 3 + 2] = z0 + j * dz;
    }
  }
  edge.forEach((v, e) => {
    pos[(n + e) * 3] = pos[v * 3];
    pos[(n + e) * 3 + 1] = pos[v * 3 + 1] - 4;
    pos[(n + e) * 3 + 2] = pos[v * 3 + 2];
  });
  const top = fine.indices(o.keep);
  const idx = new Uint32Array(top.length + (o.skirt === false ? 0 : m * 12));
  idx.set(top);
  let t = top.length;
  if (o.skirt !== false) {
    for (let e = 0; e < m; e++) {
      const a = edge[e], b = edge[(e + 1) % m], c = n + e, d = n + ((e + 1) % m);
      idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = d;
      idx[t++] = a; idx[t++] = b; idx[t++] = c; idx[t++] = b; idx[t++] = d; idx[t++] = c;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx.subarray(0, t), 1));
  geo.computeBoundingSphere();
  return geo;
}

// The shared CC0 ground sets (site/public/_islands/_textures, Poly Haven, credited in its manifest). Only their
// relief of light and dark is taken, each divided by its own mean: the colours stay the photograph's.
const SHARED = '/_islands/_textures';
const SETS = { grass: ['leafy_grass', 0.2476, 2.0], cliff: ['marble_cliff_03', 0.2392, 5.748],
  face: ['cliff_side', 0.114, 1.83], cobble: ['worn_rock_natural_01', 0.2928, 2.0], snow: ['snow_02', 0.38, 2.0] } as const;
type SetName = keyof typeof SETS;

// (loaded once for the page, not once a mount: nothing disposed these, and every remount or return to this
// island on the islands page left another copy of each on the GPU; core thread, October 8)
let SHARED_SETS: ReturnType<typeof loadShared> | null = null;
function shared() {
  return (SHARED_SETS ??= loadShared());
}
async function loadShared() {
  const out = {} as Record<SetName, (uvNode: any) => any> & { raw: Record<SetName, THREE.Texture> };
  out.raw = {} as Record<SetName, THREE.Texture>;
  await Promise.all((Object.keys(SETS) as SetName[]).map(async (k) => {
    const [name, mean, tile] = SETS[k];
    // (decoded off the main thread: an <img> is decoded inside the first frame that draws it; the core, October 8)
    const t = await loadTexture(`${SHARED}/${name}/diff.webp`, { anisotropy: 8, share: true });
    out[k] = (uvNode: any) => dot(texture(t, uvNode.div(tile)).rgb, vec3(0.2126, 0.7152, 0.0722)).div(mean);
    out.raw[k] = t;
  }));
  return out;
}

/** The meadows are parcels, each grazed, cut and manured its own way, so each has its own tone. A baked tile of them
 *  (made once for the page): a jittered grid of points, nearest wins (polygons, like parcels; a little longer one
 *  way than the other), 512 texels over FIELD_M metres, each parcel three even random numbers: R its value, G from
 *  lush green to dandelion yellow, B how late it greens. Sampled turned 23 degrees to the slab, under smooth noise
 *  of other periods, so no repeat lines up in view. A lookup, not arithmetic. */
const FIELD_M = 1400;
let FIELDS: THREE.DataTexture | null = null;
function fieldTile() {
  if (FIELDS) return FIELDS;
  const size = 512, cells = 24, cs = size / cells;
  let seed = 4280428;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const pts = new Float32Array(cells * cells * 2), val = new Uint8Array(cells * cells * 4);
  for (let i = 0; i < cells * cells; i++) {
    pts[i * 2] = 0.08 + 0.84 * rnd();
    pts[i * 2 + 1] = 0.08 + 0.84 * rnd();
    for (let c = 0; c < 4; c++) val[i * 4 + c] = Math.round(rnd() * 255);
  }
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const gy = (y + 0.5) / cs, cy = Math.floor(gy);
    for (let x = 0; x < size; x++) {
      const gx = (x + 0.5) / cs, cx = Math.floor(gx);
      let best = 1e9, k = 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const i = (cx + di + cells) % cells, j = (cy + dj + cells) % cells, q = j * cells + i;
          const dx = cx + di + pts[q * 2] - gx, dy = (cy + dj + pts[q * 2 + 1] - gy) * 1.5;
          const d2 = dx * dx + dy * dy;
          if (d2 < best) { best = d2; k = q; }
        }
      }
      px.set(val.subarray(k * 4, k * 4 + 4), (y * size + x) * 4);
    }
  }
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return (FIELDS = t);
}

/** `?probe=meadow`: the ground drawn as a mask for measuring the meadows (R grass, G 0.5 in full sun, B 1). */
const PROBE = typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('probe') ?? '';
/** THE LANE (hallstatt-fixes, November 6): beside a street in the village the yard is the raster's paving over its road's
 *  own profile, not the road's excess (?laneyard=old: the raster's whole paving, as before). */
const LANE_YARD = typeof location === 'undefined' || new URLSearchParams(location.search).get('laneyard') !== 'old';
/** How far past a street's own edge the cover's raster road runs at most, metres (pipeline/island_high_places.py
 *  ROAD_M's class widths, drawn a whole cell thick and antialiased, against roads.png's own widths). */
const RASTER_EXCESS = 1.5;
/** THE BANK'S FACE (hallstatt-fixes, November 6): ivy, tufts and earth on a town bank up close, its grass read on the
 *  face's planes (?bankface=old: one darker tone of the meadow, its grass by plan position, as before). */
const BANK_FACE = typeof location === 'undefined' || new URLSearchParams(location.search).get('bankface') !== 'old';
/** THE MEADOW'S TUFTS (his review of the hallstatt-town branch, H5: "probably same thing with the grass texture", low
 *  resolution beside the new paving). The blades' texture is fine (a 2 m tile at well under a millimetre a pixel) but
 *  from 20 to 60 m its blades are under a pixel and grey out, and the meadow's own patches are metres across, so a lawn
 *  read as a smooth blur between them. Within GRASS_TUFT_M of the eye the grass is now lighter and darker tuft by tuft,
 *  a hand or two across, as a cut lawn in late April is (tried: clumps half a metre to a metre across, which read as
 *  camouflage blotches). `?grass=old` as before. */
const GRASS_TUFTS = typeof location === 'undefined' || new URLSearchParams(location.search).get('grass') !== 'old';
const GRASS_TUFT_M = [45, 110] as const;
/** THE APRIL LAWN (the proxy's T2, taken for him by the orchestrator on November 7: "a warmer April green near the eye";
 *  his own photographs of 27 and 28 April 2025 read that way, the town's lawns and the meadows a fresh yellow-green,
 *  where the island's lawns by the eye, in the morning's shade, came out teal): within LAWN_M of the eye the meadow's
 *  lit colour has its red raised toward LAWN_RG of its green (never past it) and its blue cut by LAWN_B, faded out by
 *  the far end, so the island seen whole keeps its tuned light. After the light, not on the albedo: warmed albedo went
 *  mustard once the morning sun reached the town (red over green, the proxy's walk 6); the sun's own warmth already
 *  holds its red near the cap, so a sunlit lawn is left nearly as it was and a shaded one loses its teal.
 *  `?lawn=old` as before. */
const LAWN_WARM_ON = typeof location === 'undefined' || new URLSearchParams(location.search).get('lawn') !== 'old';
const LAWN_M = [60, 160] as const;
const LAWN_RG = 0.62, LAWN_B = 0.82;
/** THE BANK'S FACE: its ivy and earth patches fade out between these distances, metres. */
const FACE_PATCH: [number, number] = [35, 90];
const BANK_IVY = typeof location !== 'undefined' && new URLSearchParams(location.search).get('bankface') === 'ivy';
/** FLOOR NEAR (hallstatt-fixes, November 6): the stand's floor up close, litter and young growth, fading out between
 *  these distances, metres (?floornear=off: the stand's one leaf colour at every distance, as before). */
const FLOOR_NEAR: [number, number] = [60, 180];
const FLOOR_NEAR_ON = typeof location === 'undefined' || new URLSearchParams(location.search).get('floornear') !== 'off';
/** THE OPEN WOODS (Jack, December 2, on the photography film, Slate #470: the slope over the town "so much darker than the
 *  ground color next to it, it stands out ... fix it on the actual island too"). Wherever the survey's canopy stands over a
 *  few metres the ground was a closed stand's floor (FLOOR: half the sky's light, a quarter of the sun's, its leaves' dark
 *  colour, over a litter near black), however open the stand: at the woods' foot above the church and on the slope north of
 *  it the survey's canopy closes over 0.6 to 0.9 of the ground and the surveyed crowns cover 0.2 to 0.4 of it, so that floor
 *  lay in the open beside the meadow, dark, with the canopy raster's outline. Now, in the village inlay, the floor is
 *  closed by the surveyed crowns' cover round about (layCrowns): under OPEN.open of cover the ground goes on as the meadow
 *  beside it and steep ground keeps its own growth in the light that reaches it; from OPEN.closed up it is the floor as it
 *  was. On the open ground each tree as it is drawn (forest.ts, near-field.ts) lays its own soft shade: a pool under its
 *  crown that takes a little of the sky and most of the sun (POOL), so the trees stand on the ground. Outside the inlay
 *  nothing changes. `?ground2=0` as before. */
const OPEN_FLOOR = typeof location === 'undefined' || new URLSearchParams(location.search).get('ground2') !== '0';
const OPEN = { open: 0.4, closed: 0.55, grass: 0.6, ao: 0.95, sun: 0.6 } as const;
/** The crowns' cover is laid on a grid of `cell` metres and averaged over about 60 m (two box means of 2 * blur + 1 cells):
 *  about two trees' height to either side, how far the light reaches in under a wood's edge. */
const COVER = { cell: 4, blur: 7 } as const;
/** The pool under a crown: whole to `full` of its radius, gone by `gone` (a little past the leaves); what it takes of the
 *  sky's light and of the sun's, how much of it lies on a steep face, and how much of the survey's bare rock under the open
 *  trees is grown over. Where the surveyed cover nears OPEN.open the pools have closed over the ground anyway: they are whole
 *  from `join` on, so the closed floor takes over with no step. */
const POOL = { full: 0.7, gone: 1.35, sky: 0.17, sun: 0.85, steep: 0.5, join: 0.36, rock: 0.75 } as const;
/** `?gate=0`: the ground's kinds (rock, meadow, yard, snow, the light's two rules, the floor's shade) made everywhere, not
 *  only where they count (hp4-P), for comparing. */
/** (lab: `?stonelab=beds,thin,joints,run,blotch,skin,light` leaves those of the stone's terms out, for finding a pattern) */
const STONE_LAB = typeof location === 'undefined' ? [] : (new URLSearchParams(location.search).get('stonelab') ?? '').split(',');
const GATE = typeof location === 'undefined' ? true : new URLSearchParams(location.search).get('gate') !== '0';
/** `?rockSkin=`: the rock's skin up close (Jack, November 6, N58: "all of the cliffside, if you get close enough, it's
 *  the same texture repeating itself over and over"). `hex` (the default since November 7, his M15: "the rock's
 *  repeating texture repeats identically everywhere"): every detail set read hex-stochastically (rockSkin, hexLum), and
 *  toned by the survey's own curvature. `stone`: each detail set read twice, the second copy turned and at another
 *  scale, the two shown patch by patch (the night of November 6; at 350 m its 5.7 m tile still stood in a grid); near,
 *  the stone's own grey (ROCK_NEAR). `tiled`: one copy of each, the stack's blue-green at every distance. */
const ROCK_SKIN: 'hex' | 'stone' | 'tiled' = (() => {
  const v = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('rockSkin');
  return v === 'tiled' ? 'tiled' : v === 'stone' ? 'stone' : 'hex';
})();
/** `?understory=`: the forest floor's leaf colour. `smooth` (the default): its draws from smooth fields (light.ts,
 *  leafNode's `draws`); `banded`: a smooth field put through the crowns' fract draws, the contour rings of N59. */
const UNDERSTORY = typeof location === 'undefined' ? 'smooth' : new URLSearchParams(location.search).get('understory') === 'banded' ? 'banded' : 'smooth';
/** THE TERRACES' WALLS (November 7, the proxy's walk of 03:20: the old town's terrace and cut faces "smeared streaks, not
 *  masonry"; the pale forecourts as "soft cream blobs"): a retaining wall's face is coursed rubble read on the face
 *  itself, only where the ground as drawn stands steep (a low step of the seats is a grass edge, not a grey band), and
 *  no paving runs down a steep face. `?wallface=old`: the cobble tile over a flat grey by the fabric's mask alone, the
 *  paved forecourts down the faces and 1.22 times lighter than their street, as the first streets build had them. */
const WALL_FACE = typeof location === 'undefined' || new URLSearchParams(location.search).get('wallface') !== 'old';
/** THE WALLS' STONES (November 7, the proxy's third walk: "the masonry reads as beige rectangular courses", "its lower
 *  edge fades in a stretched smear"): a wall's face is random rubble, stones of every size and shape in rough courses
 *  (a jittered cell pattern read on the face, `rubble`), in a cooler limestone grey the morning sun does not turn to
 *  beige; the face ends in a ragged, sharp line where the ground eases off it (`edge`), not a fade down the slope, where
 *  the courses read by height ran out into long streaks. `?masonry=courses`: the coursed stones of 04:30 and their
 *  fade, as before. */
const MASONRY = typeof location === 'undefined' || new URLSearchParams(location.search).get('masonry') !== 'courses';
const MASONRY_CELLS = typeof location !== 'undefined' && new URLSearchParams(location.search).get('masonry') === 'cells';
/** WALL STONE OFF BY DEFAULT (the proxy's walk of 06:45: on the 1 m ground a wall is a 60-70 degree slope, and any
 *  stone drawn on it, coursed, in cells or plain, read from above as paving or as grey stains in the grass, "kind of
 *  everywhere", his E12): the seats' and streets' step faces are the town's garden bank (its grass on the face, ivy and
 *  earth up close) until the walls are built as meshes. `?masonry=stone` the grey stone of 06:35, `?masonry=cells` with
 *  its cells near, `?masonry=courses` as before. */
const WALL_STONE = typeof location !== 'undefined' && ['stone', 'cells', 'courses'].includes(new URLSearchParams(location.search).get('masonry') ?? '');
/** THE LANES' ASPHALT NEAR (paving's asphalt): repairs, aggregate and cracks within the near distance; `?asphalt=flat`
 *  the two-tone grey alone, as before. */
/** THE PATHS' EDGES (groundMaterial): no street surface down a steep edge; `?pathedge=old` as before. */
const PATH_EDGE = typeof location === 'undefined' || new URLSearchParams(location.search).get('pathedge') !== 'old';
const ASPHALT_NEAR = typeof location === 'undefined' || new URLSearchParams(location.search).get('asphalt') !== 'flat';
/** THE SHEER FACES (November 7, his M16: "green splotches on the side of the mountain ... this is a completely sheer
 *  cliff ... if there actually is supposed to be grass there or like moss or something, then we need to [render] it
 *  that way. But right now, it has these streaks, it's just a blur"). The survey's canopy, a raster read by plan
 *  position, laid the forest's floor over the faces under every crown it records there; on a face of 70 to 80 degrees
 *  a metre of the raster runs three to six metres down the face, so each patch hung as a streak (`?probe=cliff`: the
 *  forest floor's share over the sheer faces). Now a face steeper than SHEER (degrees, eased between the two) is the
 *  rock whatever the raster says, with shrubs in clusters on it (shrubs: dwarf pine and juniper as cushions, read on
 *  the face's own upright plane, never by the raster, which runs down the face in streaks); its light takes the
 *  facing averaged along the face (lightN). Trees stand on such faces only where a ledge holds them (trees.ts,
 *  SHEER_TREE). `?cliff=old` as before. */
/** THE FACES' OWN PLANES (November 7, M19, bead site-pyew: "an old-town step face below the path has grass stretched
 *  down it in streaks"). Every read on the ground's own faces (the blades, the banks' noise, the rock's skin) is laid on
 *  the three planes by the normal texture's facing, read by plan position and smoothed over the cells round it; on a
 *  face that turns within a cell or two that facing can be a quarter turn off the triangle drawn there, and the grass
 *  was read on a plane seen edge-on: one texel drawn out across the face (`?probe=tri` against `?probe=trigeo`, the
 *  drawn triangle's own facing). Now a plane is read only where the drawn face is turned to it. `?faceread=plan` as
 *  before. */
const FACE_READ = typeof location === 'undefined' || new URLSearchParams(location.search).get('faceread') !== 'plan';

/** Where a cap planed the ground off: the surface as the survey had it, in metres above the cap (negative below
 *  it), on the height grid; null without a cap. `capped` bakes its cap into its own heights, so its unplaned
 *  surface is the bowl's (the same grid); under `?cap=` it is the cut's own file. Null too if that cannot be read
 *  (the planed faces then fall back to cut.planed, with no depth). */
const ABOVE_CAP = new WeakMap<Cut, Promise<THREE.DataTexture | null>>();
function aboveCap(cut: Cut) {
  let t = ABOVE_CAP.get(cut);
  if (!t) ABOVE_CAP.set(cut, (t = readAboveCap(cut)));
  return t;
}
async function readAboveCap(cut: Cut): Promise<THREE.DataTexture | null> {
  if (cut.cap === null) return null;
  const src = cut.name === 'capped' ? 'bowl' : cut.name;
  try {
    const [doc, bin] = await Promise.all([
      fetch(`${BASE}/${src}/heights.json`).then((r) => r.json() as Promise<{ width: number; height: number; min_m: number; max_m: number }>),
      fetch(`${BASE}/${src}/heights.bin`).then((r) => r.arrayBuffer()),
    ]);
    if (doc.width !== cut.w || doc.height !== cut.h) return null;
    const raw = new Uint16Array(bin), k = (doc.max_m - doc.min_m) / 65535, n = cut.w * cut.h;
    const px = new Uint16Array(n);
    for (let i = 0; i < n; i++) px[i] = THREE.DataUtils.toHalfFloat(Math.max(-60, doc.min_m + raw[i] * k - cut.cap));
    const t = new THREE.DataTexture(px, cut.w, cut.h, THREE.RedFormat, THREE.HalfFloatType);
    t.colorSpace = THREE.NoColorSpace;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  } catch {
    return null;
  }
}

/** The drawn ground's tiles, across and down the slab. */
const TILES: [number, number] = [8, 5];
/** The layer of what lies wholly under the lake (the mirror leaves it out: def.ts, water.mirror.leaveOut). */
export const UNDER_LAYER = 5;

/** The bounding sphere of the vertices an index uses. */
function sphereOf(pos: Float32Array, idx: Uint32Array) {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let k = 0; k < idx.length; k++) box.expandByPoint(v.fromArray(pos, idx[k] * 3));
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  return sphere;
}

/** Quads (in steps of the drawn mesh) that lie wholly under deep enough water: every cover texel over the quad and one
 *  round it holds a depth of at least 3/255 (cover.a; groundMaterial's `under` is 1 from 0.006), so bilinear reads
 *  anywhere in the quad give `under` = 1 and the ground's colour there is the bed's alone. */
function deepQuads(cut: Cut, step: number) {
  const cov = cut.cover.image.data as Uint8Array;
  const { w, h } = cut;
  const gw = (w - 1) / step, gh = (h - 1) / step;
  const deep = new Uint8Array(gw * gh);
  for (let j = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++) {
      let ok = 1;
      for (let b = Math.max(0, j * step - 1); ok && b <= Math.min(h - 1, (j + 1) * step + 1); b++) {
        for (let a = Math.max(0, i * step - 1); a <= Math.min(w - 1, (i + 1) * step + 1); a++) {
          if (cov[(b * w + a) * 4 + 3] < 3) { ok = 0; break; }
        }
      }
      deep[j * gw + i] = ok;
    }
  }
  return (i: number, j: number) => deep[j * gw + i] === 1;
}

/** The inlay's quads (of its drawn grid) under deep enough water: its own cover and the cut's, over the quad and a
 *  texel round it, both at 3/255 or more, so that the eased mix of the two in groundMaterial gives `under` = 1. */
function deepInlayQuads(cut: Cut, inl: Inlay) {
  const ci = inl.cover.image.data as Uint8Array, cc = cut.cover.image.data as Uint8Array;
  const { gw, gh } = inl.drawn;
  const [x0, z0] = inl.rect;
  const cx = (x: number) => (x / cut.W + 0.5) * (cut.w - 1), cz = (z: number) => (z / cut.D + 0.5) * (cut.h - 1);
  const deep = new Uint8Array((gw - 1) * (gh - 1));
  for (let j = 0; j < gh - 1; j++) {
    for (let i = 0; i < gw - 1; i++) {
      let ok = 1;
      for (let b = Math.max(0, j * INLAY_STEP - 1); ok && b <= Math.min(inl.h - 1, (j + 1) * INLAY_STEP + 1); b++) {
        for (let a = Math.max(0, i * INLAY_STEP - 1); a <= Math.min(inl.w - 1, (i + 1) * INLAY_STEP + 1); a++) {
          if (ci[(b * inl.w + a) * 4 + 3] < 3) { ok = 0; break; }
        }
      }
      const xa = x0 + (i * INLAY_STEP * inl.W) / (inl.w - 1), xb = x0 + ((i + 1) * INLAY_STEP * inl.W) / (inl.w - 1);
      const za = z0 + (j * INLAY_STEP * inl.D) / (inl.h - 1), zb = z0 + ((j + 1) * INLAY_STEP * inl.D) / (inl.h - 1);
      for (let b = Math.max(0, Math.floor(cz(za)) - 1); ok && b <= Math.min(cut.h - 1, Math.ceil(cz(zb)) + 1); b++) {
        for (let a = Math.max(0, Math.floor(cx(xa)) - 1); a <= Math.min(cut.w - 1, Math.ceil(cx(xb)) + 1); a++) {
          if (cc[(b * cut.w + a) * 4 + 3] < 3) { ok = 0; break; }
        }
      }
      deep[j * (gw - 1) + i] = ok;
    }
  }
  return (i: number, j: number) => deep[j * (gw - 1) + i] === 1;
}

/** The lake bed's material: groundMaterial where `under` is 1 (deepQuads), the same expressions with the land's
 *  layers left out (they are mixed in at a weight of 0 there: the bed's colour, no meadow, no cap). */
function bedMaterial(cut: Cut, env: Env, inl: Inlay | null = null) {
  const p = positionWorld;
  const uvS = env.slabUv(p.xz);
  let normalWorld: any = texture(groundNormal(cut), uvS).xyz.mul(2).sub(1).normalize();
  let cov: any = texture(cut.cover, uvS);
  let can: any = texture(cut.light, uvS).g;
  if (inl) {
    const k = inlayWeight(inl, p), uvI = inlayUv(inl, p.xz);
    normalWorld = mix(normalWorld, texture(groundNormal(inl), uvI).xyz.mul(2).sub(1).normalize(), k).normalize();
    cov = mix(cov, texture(inl.cover, uvI), k);
    can = mix(can, texture(inl.light, uvI).g, k);
  }
  const rock = cov.r, wet = cov.a;
  const bed = mix(srgb(0x9aa58f), srgb(0x55604f), smoothstep(0.0, 0.25, wet));
  const steep = smoothstep(0.8, 0.62, normalWorld.y);
  const rockAmt = max(smoothstep(0.25, 0.7, rock), steep.mul(float(1).sub(smoothstep(0.02, 0.1, can))));
  const sunk = mix(float(1), float(0.12), smoothstep(0.0, 0.3, wet));
  const shadeUnder = smoothstep(0.045, 0.16, can).mul(float(1).sub(rockAmt.mul(0.5)));
  const inSun = env.shade(bed, normalWorld);
  const inShade = env.foliage(vec3(LEAF.floor[0], LEAF.floor[1], LEAF.floor[2]), normalWorld, { ao: 0.45, sun: env.sunlit(p.xz).mul(0.12), sheen: 0.012 });
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.colorNode = mix(inSun, inShade, shadeUnder.mul(0.85)).mul(sunk);
  return mat;
}

/** THE OPEN WOODS: into the alpha of the inlay's light texture, which was free (and 1, a closed stand, until this fills it),
 *  so the ground reads no texture more. Up to a half it is the open ground's, the shade of the crowns over it (0 none, 1/2
 *  whole); over a half the closed floor's share. The floor's is by the surveyed crowns' areas averaged over 60 m (the cover
 *  of crowns strewn at random at that density is 1 - exp(-density)); the pools are each crown's, drawn: the forest's, which
 *  stands more than trees.bin (its fill between the tops, its broader crowns: trees.ts), and the near field's from the survey.
 *  Called when the trees stand, before the ground is first drawn. */
export async function layCrowns(cut: Cut) {
  const inl = cut.inlay;
  if (!OPEN_FLOOR || !inl) return;
  const res = await fetch(`${BASE}/trees.bin`).catch(() => null);
  if (!res?.ok) return;
  const t = new Float32Array(await res.arrayBuffer());
  const C = COVER.cell, [x0, z0] = inl.rect;
  const gw = Math.floor(inl.W / C) + 1, gh = Math.floor(inl.D / C) + 1;
  const area = new Float32Array(gw * gh);
  const smooth = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
  const { w, h, cell } = inl;
  const own: number[] = []; // (the near field's crowns, or all of them where no forest stands)
  const forest = stoodCrowns.get(cut);
  for (let i = 0; i < t.length; i += 7) {
    const [x, z] = cut.fromMap(t[i], t[i + 1]);
    const u = (x - x0) / C, v = (z - z0) / C;
    if (u < 0 || v < 0 || u >= gw - 1 || v >= gh - 1) continue;
    const a = Math.floor(u), b = Math.floor(v), fa = u - a, fb = v - b, o = b * gw + a;
    const m = (Math.PI * t[i + 4] * t[i + 4]) / (C * C);
    area[o] += m * (1 - fa) * (1 - fb);
    area[o + 1] += m * fa * (1 - fb);
    area[o + gw] += m * (1 - fa) * fb;
    area[o + gw + 1] += m * fa * fb;
    if (!forest || inNearField(t[i], t[i + 1])) own.push(x, z, t[i + 4]);
  }
  const cover = blurred(area, gw, gh, COVER.blur).map((m) => 1 - Math.exp(-m));
  // (1 minus the crowns' shade on each cell of the inlay, every crown multiplied in; not a closed stand's, the floor's)
  const light = new Float32Array(w * h).fill(1);
  const crown = (x: number, z: number, r: number) => {
    const gx = Math.floor((x - x0) / C), gz = Math.floor((z - z0) / C);
    if (gx < 0 || gz < 0 || gx >= gw || gz >= gh || cover[gz * gw + gx] > OPEN.closed + 0.05) return;
    const ci = (x - x0) / cell, cj = (z - z0) / cell, full = POOL.full * r, gone = POOL.gone * r, reach = gone / cell;
    for (let j = Math.max(0, Math.ceil(cj - reach)); j <= Math.min(h - 1, Math.floor(cj + reach)); j++) {
      for (let i = Math.max(0, Math.ceil(ci - reach)); i <= Math.min(w - 1, Math.floor(ci + reach)); i++) {
        const d2 = ((i - ci) * (i - ci) + (j - cj) * (j - cj)) * cell * cell;
        if (d2 < gone * gone) light[j * w + i] *= d2 < full * full ? 0 : smooth(full, gone, Math.sqrt(d2));
      }
    }
  };
  for (const list of [forest ?? [], own]) for (let k = 0; k < list.length; k += 3) crown(list[k], list[k + 1], list[k + 2]);
  const px = inl.light.image.data as Uint8Array;
  for (let j = 0; j < h; j++) {
    const v = Math.min(gh - 1.001, (j * cell) / C), b = Math.floor(v), fb = v - b;
    for (let i = 0; i < w; i++) {
      const u = Math.min(gw - 1.001, (i * cell) / C), a = Math.floor(u), fa = u - a, o = b * gw + a;
      const c = (cover[o] * (1 - fa) + cover[o + 1] * fa) * (1 - fb) + (cover[o + gw] * (1 - fa) + cover[o + gw + 1] * fa) * fb;
      const closed = smooth(OPEN.open, OPEN.closed, c);
      const shade = 1 - light[j * w + i] * (1 - smooth(POOL.join, OPEN.open, c));
      px[(j * w + i) * 4 + 3] = Math.round(closed > 0 ? 127.5 + 127.5 * closed : 127.5 * shade);
    }
  }
  inl.light.needsUpdate = true;
}

export async function createGround(cut: Cut, env: Env, q: URLSearchParams = new URLSearchParams()) {
  const tex = await shared();
  const step = meshStep(cut.name);
  const { pos, gw, gh } = grid(cut, (o) => cut.ground[o], step);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  // (with the village inlaid, its rectangle is left open here and drawn by the inlay's own mesh)
  // The lake's bed is drawn by a material of its own (bedMaterial): where every cover texel round a quad says the
  // water stands deeper than the bed's blend (`under` is 1 there), the ground's colour is the bed's whatever the land's
  // layers say, so the land's two dozen reads are not paid under the lake (the water is drawn over it). ?lean=0
  // draws it with the ground's own material, for comparing.
  const out = outsideInlay(cut, step);
  const deep = q.get('lean') === '0' ? null : deepQuads(cut, step);
  const lean = q.get('lean') !== '0';
  const mat = await groundMaterial(cut, env, tex, null, lean);
  const group = new THREE.Group();
  group.name = 'ground';
  // ?tiles=on: in tiles (TILES), each with its own bounds, so the window's frustum and the mirror's leave out the
  // tiles they cannot see. Not the default: from the tripod the mirror's pass lost far tiles that its window shows
  // (the wall behind the reflected trees went to sky: 5% of the frame over 20 levels), so the mirror camera's
  // culling is not to be trusted with tight bounds (CORE-REQUESTS, hp3-A3). One mesh until the core has looked.
  const [tx, tz] = lean && q.get('tiles') === 'on' ? TILES : [1, 1];
  for (let b = 0; b < tz; b++) {
    for (let a = 0; a < tx; a++) {
      const i0 = Math.floor(((gw - 1) * a) / tx), i1 = Math.floor(((gw - 1) * (a + 1)) / tx);
      const j0 = Math.floor(((gh - 1) * b) / tz), j1 = Math.floor(((gh - 1) * (b + 1)) / tz);
      const idx = quads(gw, gh, (i, j) => i >= i0 && i < i1 && j >= j0 && j < j1 && (!out || out(i, j)) && !deep?.(i, j));
      if (!idx.length) continue;
      const tile = new THREE.BufferGeometry();
      tile.setAttribute('position', geo.getAttribute('position'));
      tile.setIndex(new THREE.BufferAttribute(idx, 1));
      tile.boundingSphere = sphereOf(pos, idx);
      const mesh = new THREE.Mesh(tile, mat);
      mesh.name = 'ground';
      group.add(mesh);
    }
  }
  if (deep) {
    const bedGeo = new THREE.BufferGeometry();
    bedGeo.setAttribute('position', geo.getAttribute('position'));
    bedGeo.setIndex(new THREE.BufferAttribute(quads(gw, gh, (i, j) => (!out || out(i, j)) && deep(i, j)), 1));
    bedGeo.computeBoundingSphere();
    const bed = new THREE.Mesh(bedGeo, bedMaterial(cut, env));
    bed.name = 'ground (the lake bed)';
    // (all of it under the water: the mirror, clipped at the water's level, draws none of it, so it is kept out of
    // the mirror's pass; the tripod's frame is the same to the pixel; ?bedmirror=1 puts it back)
    if (q.get('bedmirror') !== '1') bed.layers.set(UNDER_LAYER);
    group.add(bed);
  }
  if (!cut.inlay) return { object: group as THREE.Object3D, positions: pos };
  // The village at its own detail: its 1 m heights drawn every second sample, eased into this mesh's own surface over
  // INLAY_BLEND metres inside its edge (cut.ts), and its rasters eased in over the same band (groundMaterial)
  const inl = cut.inlay;
  const deepI = deep ? deepInlayQuads(cut, inl) : null;
  // (the banks on: the fine topology, 1 m where the 2 m quads miss the survey; cut.ts THE BANKS)
  const ft = inl.drawn.fine;
  const landGeo = ft ? fineInlayGeometry(inl, ft, deepI ? { keep: (i, j) => !deepI(i, j) } : {})
    : inlayGeometry(inl, inl.drawn.y, deepI ? { keep: (i, j) => !deepI(i, j), all: true } : {});
  const fine = new THREE.Mesh(landGeo, await groundMaterial(cut, env, tex, inl, lean));
  fine.name = 'ground (the village inlaid)';
  group.add(fine);
  if (deepI) {
    const bedGeoI = ft ? fineInlayGeometry(inl, ft, { keep: deepI, skirt: false }) : inlayGeometry(inl, inl.drawn.y, { keep: deepI, skirt: false });
    const bedI = new THREE.Mesh(bedGeoI, bedMaterial(cut, env, inl));
    bedI.name = 'ground (the lake bed, inlaid)';
    if (q.get('bedmirror') !== '1') bedI.layers.set(UNDER_LAYER);
    group.add(bedI);
  }
  return { object: group as THREE.Object3D, positions: pos };
}

/**
 * The wall's rock and the forest's floor as his stack photograph has them from the tripod (round four, hp4-W,
 * 9 October; 0428-001 beside the descent's last frame at 1:1). The wall's grey streaks were this ground showing
 * between the trees: on steep ground with no surveyed canopy the cover is the rock (the pipeline's slope rule), and
 * under the canopy the floor of a closed stand. Where our rock lay, his frame has a luminous blue-green grey in the
 * shade (131,173,184 on the wall left of the church, 92,159,168 on the upper wall; ours 109,136,147 and 111,138,145)
 * and a pale green-grey in the sun (169,187,170; ours a cream 189,182,164); where our floor lay (near black,
 * 39,54,59) his is the forest's own colour. So:
 * - `rock`: the limestone a little greener and paler (`albedo`, on the stone's own mix of beds, joints and water
 *   streaks), and the sky's light on it in shade turned to his blue-green (`fill`, times the sky's own; the stack's
 *   shade is lifted and teal throughout, as the forest's is, light.ts FOLIAGE);
 * - `floor`: what shows between the trees of a stand is its own lower foliage and the young growth under it, the
 *   stand's leaf colour (leafNode, by the cover's broadleaf share) in deep shade: little of the sky (`ao`), a fleck
 *   of the sun (`sun`) and the sky off the leaves (`sheen`), not the bare litter it was.
 */
const ROCK = { albedo: [1.05, 1.2, 1.2], fill: [1.1, 1.5, 1.5] } as const;
/** The rock near (`?rockSkin=stone`). ROCK is the wall as the stack has it from the tripod, two kilometres off
 *  through the morning's air; flown up to, the same stone in his photographs is a plain grey limestone, the shade a
 *  cool grey, not teal (0427-006 and -008: the faces left of the lake). So the stone's own grey within `haze[0]`
 *  metres, ROCK's from `haze[1]` (the tripod's wall is 1.8 to 2.4 km off, so its frame is as it was), the air
 *  between. `albedo` and `fill` as ROCK's, red raised against the dome's blue (in shade 111,117,120 where ROCK gave
 *  73,126,137, a face 150 m off). */
const ROCK_NEAR = { albedo: [1.1, 1.1, 1.08], fill: [2.1, 1.45, 1.3], haze: [250, 1600] } as const;
const FLOOR = { ao: 0.5, sun: 0.25, sheen: 0.03 } as const;

/**
 * THE ROCK'S SKIN (?rockSkin=stone; Jack, November 6, N58): the relief of light and dark the shared sets give the
 * rock, a multiplier about 1. One copy of a 5.7 m tile and a 1.8 m one over every face was a lattice at every
 * distance: the 1.8 m tile 25 px a repeat from 180 m on his Dell, the 5.7 m one 15 to 20 px from 600 m to a kilometre
 * and more, and on a face turned between two axes the two projections crossed. Now each set is read twice, the
 * second copy mirrored, turned a little and at another scale (incommensurate with the first, so the pair never
 * repeats), and a field that varies on every face (`patch`) says which copy shows where, in patches about a tile
 * across, so no tile is seen beside itself. Where both show they are blended keeping their spread about 1 (the
 * relief's contrast), not averaged flat. How broken the stone is changes patch by patch too. The faces' weights are
 * sharper (the 8th power: one projection on almost any face, no cross-hatch) and a projection is read only where it
 * shows, and of each pair the copy that shows. And a set is let go as its tile shrinks toward a dozen pixels
 * (`shows`, by the pixel's own footprint, so on both his screens): a tile of a dozen pixels is a woven hatch however
 * it is laid. As the cliff set goes, it is read at four times its size in its place (`WIDE`, its own pair and
 * patches), so out to two kilometres the stone keeps a crack and block at a scale the eye takes for rock (alone, the
 * beds, joints and streaks there were smooth bands). Two sets at a point at most: the fine and the cliff near, then
 * the cliff or the wide, both only in the narrow band where one hands over.
 */
const WIDE = 4.1;
const LUM = vec3(0.2126, 0.7152, 0.0722);
/** THE ROCK'S SKIN, hex (November 7, his M15, bead site-0u06 with the night's E8, site-h22j): a set's relief of light and
 *  dark (its luminance over its mean, about 1) read hex-stochastically (Heitz and Neyret; Mikkelsen's hex-tiling, as
 *  rock-detail.ts and the sand's): the plane cut into cells about a tile across, each reading the tile shifted, turned
 *  up to 17 degrees and mirrored by its own hash, so no copy of the tile stands beside itself and no grid can be found;
 *  the three nearest cells blended with weights to the 5th (most of a cell is one read; a read under 4% is skipped)
 *  and their spread kept (a blend of two does not go flat); the lattice warped by a quarter cell, so no cell's edge
 *  runs straight (no hexagons). `uv`, `gx`, `gy` in tiles: the plane's position and its change across a pixel, so
 *  every read filters as the straight one would (no seams at the cells' edges). */
function hexLum(env: Env, t: THREE.Texture, mean: number, uv: any, gx: any, gy: any, salt: number, sharp = 5, skip = 0.04) {
  const warp = env.n(uv.mul(1.3).add(salt)).rg.sub(0.5).mul(0.55);
  const T = hexTaps(uv.add(warp));
  const w = T.w.map((x: any) => pow(max(x, 0.0), sharp));
  const sum = w[0].add(w[1]).add(w[2]).max(1e-6);
  const acc = float(0).toVar(), w2 = float(0).toVar();
  for (let i = 0; i < 3; i++) {
    const wi = w[i].div(sum).toVar();
    If(wi.greaterThan(skip), () => {
      const h = hash2(T.ids[i], salt);
      const a = h.x.sub(0.5).mul(0.6);
      const m = select(h.y.greaterThan(0.5), float(-1), float(1));
      const c = cos(a), sn = sin(a);
      const rot = (v: any) => (vec2 as any)(c.mul(v.x.mul(m)).sub(sn.mul(v.y)), sn.mul(v.x.mul(m)).add(c.mul(v.y)));
      const tap = texture(t, rot(uv).add(h.mul(7.31))).grad(rot(gx), rot(gy));
      acc.addAssign(dot(tap.rgb, LUM).div(mean).sub(1).mul(wi));
      w2.addAssign(wi.mul(wi));
    });
  }
  return acc.div(w2.max(1e-6).sqrt()).add(1);
}

/** THE SHEER FACES' SHRUBS: what grows on a sheer face where the survey says something does: dwarf pine, spruce and
 *  juniper in clusters 15 to 40 m across, most of a face bare between them. Read on the face's own upright plane (`u`
 *  along it, `v` up it, metres; the ground's material picks the plane as the rock's skin does, by the face's smooth
 *  facing, never by the drawn triangle: the proxy's walk of 13:00 found shrubs cut in straight lines where the face's
 *  sliver triangles changed plane): a shrub in some cells of 2.8 by 2.2 m, each 0.45 to 1.2 m across its height and
 *  wider than tall, its foot flat on the ledge it holds to, its edge ragged leaf by leaf, rounded like a cushion in the
 *  light, a soft shade just under it on the rock. Under about two pixels a shrub is its share of the face (no sparkle).
 *  Returns x the shrubs' cover, y their shade on the rock round them, z the shrub's own tone 0..1, w its cushion's slope
 *  across and up packed (unpackDome). */
function shrubs(env: Env, u: any, v: any, dens: any, perPx: any) {
  const CU = 2.8, CV = 2.2;
  const q = vec2(u.div(CU), v.div(CV));
  const base = q.sub(fract(q));
  const rag = env.n(vec2(u, v).mul(2.3)).r.sub(0.5).mul(0.42).add(env.n(vec2(u, v).mul(6.1).add(3.3)).g.sub(0.5).mul(0.22));
  const cov = float(0).toVar(), shade = float(0).toVar(), tone = float(0).toVar(), dome = float(0).toVar();
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const c = base.add(vec2(di, dj));
      const h = cellHash(c);
      // (in clusters 15 to 40 m across: a shrub grows where its cell's spot on the face lies in one)
      const clump = smoothstep(0.52, 0.72, env.n(c.mul(vec2(CU * 0.035, CV * 0.05)).add(7.3)).g);
      const on = step(h, dens.mul(clump));
      const ctr = c.add(vec2(fract(h.mul(13.7)), fract(h.mul(71.3))).mul(0.6).add(0.2));
      const r = float(0.45).add(fract(h.mul(5.9)).mul(0.75));
      const d = q.sub(ctr).mul(vec2(CU, CV));
      const ex = d.x.div(r.mul(1.35)), ey = d.y.div(r).mul(select(d.y.lessThan(0.0), float(1.3), float(1.0)));
      const dist = length(vec2(ex, ey)).add(rag);
      const aa = perPx.div(r).mul(1.2).add(0.02);
      const inside = float(1).sub(smoothstep(float(1).sub(aa), float(1).add(aa), dist)).mul(on);
      const sh = float(1).sub(smoothstep(0.75, 1.05, length(vec2(ex.mul(1.05), d.y.add(r.mul(0.2)).div(r.mul(0.95)))).add(rag.mul(0.4)))).mul(on);
      const wins = inside.greaterThan(cov);
      tone.assign(select(wins, fract(h.mul(3.7)), tone));
      const pk = floor(clamp(ex, -1, 1).mul(0.5).add(0.5).mul(63).add(0.5)).mul(64).add(floor(clamp(ey, -1, 1).mul(0.5).add(0.5).mul(63).add(0.5)));
      dome.assign(select(wins, pk, dome));
      cov.assign(max(cov, inside));
      shade.assign(max(shade, sh));
    }
  }
  // (far, a shrub under two pixels: the cover and shade they average to)
  const far = smoothstep(0.3, 0.6, perPx);
  const meanClump = smoothstep(0.52, 0.72, env.n(q.mul(vec2(CU * 0.035, CV * 0.05)).add(7.3)).g);
  return vec4(mix(cov, dens.mul(meanClump).mul(0.3), far), mix(shade.mul(float(1).sub(cov)), dens.mul(meanClump).mul(0.1), far), tone, mix(dome, float(32 * 64 + 40), far));
}
/** THE SHEER FACES' SHRUBS: a cushion's slope across (x) and up (y), -1..1, from shrubs' packed w */
function unpackDome(w: any) {
  const a = floor(w.div(64));
  return vec2(a.div(63).mul(2).sub(1), w.sub(a.mul(64)).div(63).mul(2).sub(1));
}

/** The three planes' weights for a read on the ground's faces (x: the zy plane, y: the plan, z: the xy plane): by the
 *  normal texture's facing to the power `k`, and with THE FACES' OWN PLANES a plane left out where the drawn triangle
 *  (`geo`, its own facing from the position's derivatives) is turned edge-on to it, under about 7 to 19 degrees. */
function planeWeights(nTex: any, geo: any, k: number) {
  const nK = nTex.abs().pow(vec3(k, k, k));
  const w = FACE_READ ? nK.mul(smoothstep(0.12, 0.32, geo.abs())).add(geo.abs().pow(vec3(k, k, k)).mul(0.002)) : nK;
  return w.div(w.x.add(w.y).add(w.z));
}
function rockSkin(env: Env, tex: Awaited<ReturnType<typeof loadShared>>, g: { p: any; normalWorld: any; geoN: any; dpx: any; dpy: any; curv: any; midV: any; closeV: any; rockAmt: any; pin: (n: any) => any; gated: (w: any, read: () => any, neutral: any) => any }) {
  const { p, normalWorld, geoN, dpx, dpy, curv, midV, closeV, rockAmt, pin, gated } = g;
  const HEX = ROCK_SKIN === 'hex';
  const tri8 = pin(planeWeights(normalWorld, geoN, 8));
  // the metres a pixel spans here (fwidth of the position is about 1.4 of it on a face square to the eye, more on one
  // seen aslant, where the tile is squeezed the same way), and how far each set shows by its tile's size in pixels
  const perPx = pin(length(fwidth(p)).mul(0.71).max(1e-4));
  const shows = (tile: number, lo = 12, hi = 28) => smoothstep(lo, hi, float(tile).div(perPx));
  const showF = pin(shows(SETS.face[2]).mul(closeV));
  // (the cliff set hands over to its wide read between 22 px a tile and 16, so few points read both)
  const handC = pin(shows(SETS.cliff[2], 16, 22));
  const showC = pin(handC.mul(midV));
  const showW = pin(shows(SETS.cliff[2] * WIDE).mul(midV).mul(float(1).sub(max(showF, handC))));
  // (the plan's x and z with the height folded in along a third line: on a sheer face as on level ground it varies
  // both ways across the face)
  const q3 = pin(vec2(p.x.add(p.y.mul(0.71)), p.z.sub(p.y.mul(0.53))));
  // (the second copy mirrored, turned a little and scaled: its cracks and beds keep their lie, level and plumb; turned
  // 37 degrees, its fine cracks crossed every face in straight diagonal scratches)
  const turn = (uv: any, a: number, k: number, o: readonly [number, number]) => {
    const c = Math.cos(a) * k, s = Math.sin(a) * k;
    return vec2(uv.x.mul(-c).sub(uv.y.mul(s)).add(o[0]), uv.x.mul(-s).add(uv.y.mul(c)).add(o[1]));
  };
  /** a set's relief at one projection's uv: its first copy, and where `m` (0..1) says its second (mirrored, turned
   *  `a`, scaled `k`, shifted `o` metres), the pair's spread kept; each copy read only where it shows */
  const pair = (t: (uv: any) => any, uv: any, m: any, a: number, k: number, o: readonly [number, number]) => {
    const A = gated(m.lessThan(0.998), () => t(uv), 1);
    return gated(m.greaterThan(0.002), () => {
      const wa = float(1).sub(m);
      return A.sub(1).mul(wa).add(t(turn(uv, a, k, o)).sub(1).mul(m)).div(wa.mul(wa).add(m.mul(m)).sqrt()).add(1);
    }, A);
  };
  /** the three projections, each read only where it shows; `top` false leaves the level one out (as 1) */
  const faces = (f: (uv: any) => any, top = true) => {
    const fx = gated(tri8.x.greaterThan(0.003), () => f(p.zy).mul(tri8.x), tri8.x);
    const fy = top ? gated(tri8.y.greaterThan(0.003), () => f(p.xz).mul(tri8.y), tri8.y) : tri8.y;
    const fz = gated(tri8.z.greaterThan(0.003), () => f(p.xy).mul(tri8.z), tri8.z);
    return fx.add(fy).add(fz);
  };
  /** (hex) the planes a face is read on: upright planes every 45 degrees round (each a fixed turn of the world's x and
   *  z, so nothing swims), the face's two nearest blended over a narrow band, and the level plane by how level the face
   *  is. With only x and z a face turned 45 degrees between them was read on both, each stretched half again and
   *  blended half and half: the proxy's walk of 13:00 found it "soft, stretched vertical smears" at his M16b view. No
   *  face is now more than 22.5 degrees off the plane it is read on. Each plane's position's change across the pixel
   *  goes with it. */
  const az = pin(atan(normalWorld.z, normalWorld.x).div(Math.PI / 4).add(8.0).mod(4.0));
  const k0 = pin(floor(az)), fB = pin(smoothstep(0.38, 0.62, fract(az)));
  const ny8 = pow(abs(normalWorld.y), 8), nh8 = pow(length(normalWorld.xz), 8);
  const wY = pin(ny8.div(ny8.add(nh8).max(1e-6)));
  const facesH = (f: (uv: any, gx: any, gy: any) => any, top = true) => {
    const upright = (k: any) => {
      const a = k.mul(Math.PI / 4), c = cos(a), sn = sin(a);
      const along = (v: any) => vec2(v.z.mul(c).sub(v.x.mul(sn)), v.y);
      return f(along(p), along(dpx), along(dpy));
    };
    const wA = float(1).sub(wY).mul(float(1).sub(fB)), wB = float(1).sub(wY).mul(fB);
    // (a plane under 3% of the blend is left at its mean: its share of the relief is lost in the others')
    const fa = gated(wA.greaterThan(0.03), () => upright(k0).mul(wA), wA);
    const fb = gated(wB.greaterThan(0.03), () => upright(k0.add(1).mod(4.0)).mul(wB), wB);
    const fy = top ? gated(wY.greaterThan(0.03), () => f(p.xz, dpx.xz, dpy.xz).mul(wY), wY) : wY;
    return fa.add(fb).add(fy);
  };
  /** (hex) a set at `scale` times its own tile, read hex-stochastically on a plane */
  const hset = (k: SetName, scale: number, salt: number, sharp = 5, skip = 0.04) => {
    const tile = SETS[k][2] * scale;
    return (uv: any, gx: any, gy: any) => hexLum(env, tex.raw[k], SETS[k][1], uv.div(tile), gx.div(tile), gy.div(tile), salt, sharp, skip);
  };
  if (HEX) {
    // how broken the stone is, patch by patch and by the mountain's own shape: more on a rib, less in a gully's
    // smoothed and water-worn floor
    const rough = pin(mix(0.55, 1.3, smoothstep(0.25, 0.75, env.n(q3.div(9.0)).b)).mul(mix(1.15, 0.8, smoothstep(-0.2, 0.7, curv))));
    const cliffH = gated(showC.greaterThan(0).and(rockAmt.greaterThan(0)), () => {
      const k = min(showC.mul(0.75).mul(rough), 0.97);
      const faceK = gated(showF.greaterThan(0), () => mix(float(1), facesH(hset('face', 1, 23), false), showF.mul(0.45).mul(rough)), 1);
      return mix(float(1), facesH(hset('cliff', 1, 11)), k).mul(faceK);
    }, 1);
    const wideH = gated(showW.greaterThan(0).and(rockAmt.greaterThan(0)), () => {
      const k = min(showW.mul(0.6).mul(rough), 0.95);
      // (far: the cells' blend sharper, so most of a cell is one read)
      return mix(float(1), facesH(hset('cliff', WIDE, 37, 8, 0.07)), k);
    }, 1);
    return cliffH.mul(wideH);
  }
  const cliffK = gated(showC.greaterThan(0).and(rockAmt.greaterThan(0)), () => {
    // which copy where (cells of 9 m), and how broken the stone is, patch by patch
    const patch = env.n(q3.div(9.0));
    const rough = pin(mix(0.55, 1.3, smoothstep(0.25, 0.75, patch.b)));
    const mC = smoothstep(0.38, 0.62, patch.r);
    const k = min(showC.mul(0.75).mul(rough), 0.97);
    // (the fine set's strata lie level: its second copy turned less; its patches smaller)
    const faceK = gated(showF.greaterThan(0), () => {
      const mF = smoothstep(0.38, 0.62, env.n(q3.div(3.3).add(7.7)).g);
      return mix(float(1), faces((uv) => pair(tex.face, uv, mF, 0.07, 0.76, [0.7, 1.3]), false), showF.mul(0.45).mul(rough));
    }, 1);
    return mix(float(1), faces((uv) => pair(tex.cliff, uv, mC, 0.14, 0.73, [2.3, 4.1])), k).mul(faceK);
  }, 1);
  const wideK = gated(showW.greaterThan(0).and(rockAmt.greaterThan(0)), () => {
    const patch = env.n(q3.div(37.0).add(3.3));
    const mW = smoothstep(0.38, 0.62, patch.r);
    const k = min(showW.mul(0.6).mul(mix(0.6, 1.25, smoothstep(0.25, 0.75, patch.b))), 0.95);
    return mix(float(1), faces((uv) => pair((w: any) => tex.cliff(w.div(WIDE)), uv, mW, -0.1, 0.69, [9.1, 17.3])), k);
  }, 1);
  return cliffK.mul(wideK);
}

/** THE STREETS' MATERIALS (his E3): the kind's share (cut.ts PAVING_KIND: 0 setts, 1 slabs, 2 asphalt, 3 gravel, 4 earth;
 *  between two samples of different kinds the kinds between them in that order, over a metre at most) */
const kindShare = (kind: any, k: number) => max(float(1).sub(abs(kind.sub(k))), 0.0);

/** THE STREETS' MATERIALS: the paved ground beside a street (a house's forecourt, a drive) this much lighter than the
 *  street's own paving (THE TERRACES' WALLS: a little darker, worn and in the houses' shade, so the street reads as one;
 *  1.22 under `?wallface=old`, which read as cream blobs) */
const APRON_LIGHT = WALL_FACE ? 0.88 : 1.22;

/** THE TERRACES' WALLS: a retaining wall of the town's grey limestone rubble, on the face itself: rough courses of
 *  stones of every length, each stone's top and bottom and its ends set off a little from its neighbours' (rubble, not
 *  brick), narrow shadowed joints, each stone its own grey, lichen and water's runs over the face. `p` world position,
 *  `nrm` the ground's facing (its horizontal part says which way the face looks). The face's own horizontal is the
 *  nearest of four directions 45 degrees apart, the next blended in over a narrow band between them (one plane per
 *  face, not three read through each other). Fades to the stone's mean where a stone is under a few pixels. */
function masonry(env: Env, p: any, nrm: any) {
  return MASONRY ? rubble(env, p, nrm) : courses(env, p, nrm);
}

/** Random rubble on a wall's face (MASONRY): each stone the cell of the nearest of a jittered lattice's points (about
 *  0.5 by 0.3 m, so they lie in rough courses), read on the face's own plane as `courses` reads its rows. */
function rubble(env: Env, p: any, nrm: any) {
  const a = atan(nrm.z, nrm.x).div(Math.PI / 4).add(8.0).mod(4.0);
  const k0 = floor(a), f = fract(a);
  const dark = srgb(0x3a3f41), light = srgb(0x6d7374);
  // (long flat stones in rough courses, as a dry-laid limestone wall: equal cells read as crazy paving on a face seen
  // from above, the proxy's second walk)
  const S = vec2(0.46, 0.15);
  const stoneAt = (k: any) => {
    const t = k.mul(Math.PI / 4);
    const u = p.z.mul(cos(t)).sub(p.x.mul(sin(t)));
    const q = vec2(u, p.y).div(S);
    const cell = floor(q), fr = fract(q);
    const d1 = float(9).toVar(), d2 = float(9).toVar(), id = vec2(0, 0).toVar();
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const c = cell.add(vec2(i, j));
        const h1 = cellHash(c.add(k.mul(53)));
        const h2 = fract(h1.mul(13.73));
        // (a point jittered within its cell, more along the course than across it)
        const o = vec2(i + 0.5, j + 0.5).add(vec2(h1.sub(0.5).mul(0.9), h2.sub(0.5).mul(0.18)));
        const d = length(o.sub(fr).mul(S));
        If(d.lessThan(d1), () => {
          d2.assign(d1);
          d1.assign(d);
          id.assign(c);
        }).ElseIf(d.lessThan(d2), () => {
          d2.assign(d);
        });
      }
    }
    // the joint's half width from the two nearest points' gap (metres), a recess in shade
    const gap = d2.sub(d1).mul(0.5);
    const fw = max(fwidth(u), fwidth(p.y));
    const sharp = float(1).sub(smoothstep(0.04, 0.12, fw));
    const joint = smoothstep(0.014, max(fw.mul(1.5), 0.008).add(0.034), gap);
    const sh = cellHash(id.add(k.mul(17)));
    const tone = fract(sh.mul(17.9));
    // each stone its own grey, a few a little ochre or bluer (the limestone's own), lighter toward its middle
    const tint = fract(sh.mul(5.3)).sub(0.5).mul(0.1);
    const stone = mix(dark, light, tone.mul(0.8).add(0.1))
      .mul(vec3(float(1).add(tint), 1, float(1).sub(tint.mul(0.6))))
      .mul(mix(0.88, 1.05, smoothstep(0.0, 0.09, gap)));
    const mean = mix(dark, light, 0.42);
    // water's runs down the face and lichen in patches, as on the coursed wall
    const run = env.n(vec2(u.mul(0.35), p.y.mul(0.05))).b;
    const blot = env.n(vec2(u, p.y).mul(0.9).add(3.3)).g;
    const age = mix(1.0, 0.78, smoothstep(0.5, 0.8, run)).mul(mix(1.0, 0.82, smoothstep(0.55, 0.78, blot)));
    // (the joints a soft shade, not a drawn net: at a hard black they read as a crazy-paved terrace on a face seen from
    // above, the 1 m ground drawing a wall as a slope)
    // (the stones only within about 20 m: farther, seen from above, any pattern of cells on a face the 1 m ground draws
    // as a slope read as paving lying on the grass, the proxy's walks of 05:35 and 06:00; there the face is a darker,
    // more overgrown stone, as a wall's face in its own shade reads)
    // (nor from above: a face the 1 m ground draws as a 60-70 degree slope, looked down on from over the old town, read
    // as crazy paving even at 10 m, his E12, the proxy's walk of 06:20; its stones show only to an eye looking at it
    // from the side)
    const toEye = cameraPosition.sub(p);
    // (and by default none at all: drawn on the 1 m ground's slope the cells read as paving from every height the proxy
    // tried; `?masonry=cells` shows them within 20 m to an eye looking from the side)
    const nearK = MASONRY_CELLS ? float(1).sub(smoothstep(12.0, 26.0, length(toEye))).mul(smoothstep(0.42, 0.25, toEye.normalize().y)) : float(0);
    const face = mix(mean.mul(0.74), mix(mean.mul(0.62), stone, joint), min(sharp, nearK)).mul(age);
    // moss and ivy over an old garden wall, in patches a metre or two across, thicker toward its foot and from afar
    const moss = smoothstep(mix(float(0.42), float(0.52), nearK), 0.7, env.n(vec2(u.mul(0.45), p.y.mul(0.6)).add(7.1)).r.add(blot.sub(0.5).mul(0.3)));
    return mix(face, srgb(0x4d5a2e).mul(mix(0.8, 1.1, blot)), moss.mul(0.85));
  };
  return mix(stoneAt(k0), stoneAt(k0.add(1).mod(4.0)), smoothstep(0.42, 0.58, f));
}

function courses(env: Env, p: any, nrm: any) {
  const SV = 0.24; // a course's height, metres
  // (a face and the one looking the other way share their plane: the direction folded to [0, 180) degrees, so the
  // stones run on across the fold)
  const a = atan(nrm.z, nrm.x).div(Math.PI / 4).add(8.0).mod(4.0);
  const k0 = floor(a), f = fract(a);
  const dark = srgb(0x50514f), light = srgb(0x7c7d79);
  const stoneAt = (k: any) => {
    const t = k.mul(Math.PI / 4);
    // (along the face: square to its facing)
    const u = p.z.mul(cos(t)).sub(p.x.mul(sin(t)));
    const v = p.y.div(SV), row = floor(v);
    const rh = cellHash(vec2(row, k.mul(17)));
    // the course's stones: on average 0.35 to 0.75 m long, each joint moved by up to a third of that
    const L = mix(0.26, 0.6, fract(rh.mul(7.3)));
    const sU = u.div(L).add(rh.mul(5.1)), c = floor(sU), tU = fract(sU);
    const jit = (cc: any) => fract(cellHash(vec2(cc, row.add(977))).mul(31.7)).sub(0.5).mul(0.66);
    const jc = jit(c), jn = jit(c.add(1));
    const id0 = select(tU.lessThan(jc), c.sub(1), select(tU.greaterThan(jn.add(1)), c.add(1), c));
    const du = min(abs(tU.sub(jc)), abs(tU.sub(jn).sub(1))).mul(L);
    // (its top and bottom joints lifted or dropped a little, stone by stone)
    const sh = cellHash(vec2(id0, row.add(311)));
    const vj = v.add(sh.sub(0.5).mul(0.4));
    const dv = min(fract(vj), float(1).sub(fract(vj))).mul(SV);
    const fw = max(fwidth(u), fwidth(p.y));
    const sharp = float(1).sub(smoothstep(0.03, 0.1, fw));
    // (the joint a narrow shadowed recess, the mortar the stones' own grey in shade, not a drawn outline)
    const joint = smoothstep(0.008, max(fw.mul(1.5), 0.008).add(0.024), min(du, dv));
    // each stone its own grey, a little warmer or bluer, lighter toward its middle (its face stands proud of the joint)
    const tone = fract(sh.mul(17.9));
    const warm = fract(sh.mul(5.3)).sub(0.5).mul(0.08);
    const stone = mix(dark, light, tone).mul(vec3(float(1).add(warm), 1, float(1).sub(warm)))
      .mul(mix(0.92, 1.04, smoothstep(0.0, 0.08, min(du, dv))));
    const mean = mix(dark, light, 0.5);
    // water's runs down the face, a metre or two wide; lichen and old damp in patches a hand to a metre across
    const run = env.n(vec2(u.mul(0.35), p.y.mul(0.05))).b;
    const blot = env.n(vec2(u, p.y).mul(0.9).add(3.3)).g;
    const age = mix(1.0, 0.8, smoothstep(0.5, 0.8, run)).mul(mix(1.0, 0.84, smoothstep(0.55, 0.78, blot)));
    return mix(mean, mix(mean.mul(0.55), stone, joint), sharp).mul(age);
  };
  return mix(stoneAt(k0), stoneAt(k0.add(1).mod(4.0)), smoothstep(0.42, 0.58, f));
}

/** A per-cell number in [0, 1) for integer cell coordinates (world cells; any sign) */
const cellHash = (c: any) => hash(floor(hash(c.x.add(40000)).mul(1e6)).add(c.y.add(40000)));

/** The streets' paving by kind (THE STREETS' MATERIALS): asphalt dark and smooth, aged in patches, about half the old
 *  yard's luminance (his "bland patches of gravel" were the road barely darker than the gravel round it); granite
 *  setts, each its own stone in a mortar joint (a jittered cell pattern, so it needs no direction); stone slabs in
 *  staggered courses (the stairs' treads and the old town's footways); fine gravel (the old yard's set, now only where
 *  the way is gravel); earth. The patterns fade to their mean where a stone is under a few pixels. */
export function paving(env: Env, p: any, kind: any, closeV: any, gated: (w: any, read: () => any, neutral: any) => any) {
  const none = vec3(0, 0, 0);
  const blot = env.n(p.xz.mul(0.13).add(7.7));
  const asphalt = gated(kindShare(kind, 2).greaterThan(0), () => {
    const base = mix(srgb(0x5b5c5a), srgb(0x71706b), smoothstep(0.3, 0.75, blot.r)).mul(mix(0.94, 1.05, blot.g));
    if (!ASPHALT_NEAR) return base;
    // THE LANES' ASPHALT NEAR (November 7, the proxy's third walk: "the street at 10 m is flat grey"): within the near
    // distance an old village lane's surface, repairs relaid darker in blobs a metre or three across with a crisp edge,
    // its pale aggregate showing in chips a few centimetres across (gone as they shrink under a pixel), and hairline
    // cracks wandering through it here and there. `?asphalt=flat` as before.
    return gated(closeV.greaterThan(0), () => {
      const rep = env.n(p.xz.mul(0.31).add(21.7));
      const rpw = max(fwidth(rep.r).mul(1.2), 0.004);
      // (the repairs only within about 60 m: farther, their blobs read as puddles along the lakeside road)
      const repair = smoothstep(0.66, rpw.add(0.66), rep.r).mul(float(1).sub(smoothstep(25.0, 60.0, length(cameraPosition.sub(p)))));
      const fw = length(fwidth(p.xz));
      const chipK = float(1).sub(smoothstep(0.015, 0.05, fw));
      // (a round chip in some of the 3 cm cells, at a jittered spot in it)
      const cq = p.xz.mul(30.0), ch = cellHash(floor(cq));
      const cd = length(fract(cq).sub(vec2(fract(ch.mul(13.7)), fract(ch.mul(71.3))).mul(0.5).add(0.25)));
      const chip = smoothstep(0.3, 0.18, cd).mul(smoothstep(0.55, 0.6, fract(ch.mul(5.9)))).mul(chipK);
      const cn = env.n(p.xz.mul(0.62).add(13.3)).g;
      const crack = float(1).sub(smoothstep(0.003, max(fwidth(cn).mul(1.5), 0.002).add(0.006), abs(cn.sub(0.5))))
        .mul(smoothstep(0.55, 0.75, rep.b)).mul(float(1).sub(repair));
      // (the repairs and cracks drew as blurry blobs and thick wiggles, "cartoonish", the proxy's third walk: left out;
      // the aggregate and a fine grain remain)
      void repair; void crack;
      const near = base.mul(mix(float(1), float(1.16), chip)).mul(mix(0.95, 1.04, env.n(p.xz.mul(1.7).add(3.1)).b));
      return mix(base, near, closeV);
    }, base);
  }, none);
  const setts = gated(kindShare(kind, 0).greaterThan(0), () => {
    const S = 0.13;
    const q = p.xz.div(S);
    const base = floor(q);
    const d1 = float(9).toVar(), d2 = float(9).toVar(), id = float(0).toVar();
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const c = base.add(vec2(dx, dz));
      const h = cellHash(c);
      const j = vec2(fract(h.mul(13.7)), fract(h.mul(71.3))).mul(0.5).add(0.25);
      const d = length(c.add(j).sub(q));
      id.assign(select(d.lessThan(d1), h, id));
      d2.assign(min(d2, max(d1, d)));
      d1.assign(min(d1, d));
    }
    const fw = max(fwidth(q.x), fwidth(q.y));
    const sharp = float(1).sub(smoothstep(0.18, 0.5, fw));
    const joint = smoothstep(0.03, 0.12, d2.sub(d1));
    const stone = mix(srgb(0x88857e), srgb(0xa6a196), id).mul(mix(0.96, 1.03, blot.b));
    const mean = mix(srgb(0x88857e), srgb(0xa6a196), 0.5).mul(0.93);
    return mix(mean, mix(srgb(0x67645d), stone, joint), sharp);
  }, none);
  const slabs = gated(kindShare(kind, 1).greaterThan(0), () => {
    const v = p.z.div(0.42), row = floor(v);
    const u = p.x.div(0.62).add(row.mul(0.5)), col = floor(u);
    const ju = min(fract(u), float(1).sub(fract(u))).mul(0.62), jv = min(fract(v), float(1).sub(fract(v))).mul(0.42);
    const fw = max(fwidth(u), fwidth(v));
    const sharp = float(1).sub(smoothstep(0.08, 0.25, fw));
    const joint = smoothstep(0.006, 0.02, min(ju, jv));
    const tone = cellHash(vec2(col, row));
    const stone = mix(srgb(0x99948a), srgb(0xb2ac9f), tone).mul(mix(0.95, 1.03, blot.b));
    const mean = mix(srgb(0x99948a), srgb(0xb2ac9f), 0.5).mul(0.96);
    return mix(mean, mix(srgb(0x726e66), stone, joint), sharp);
  }, none);
  const gravel = gated(kindShare(kind, 3).greaterThan(0), () => {
    const grit = env.n(p.xz.mul(3.1)).b;
    return mix(srgb(0x8f8a7c), srgb(0xb3ac9c), grit).mul(mix(0.85, 1.0, blot.r));
  }, none);
  const earth = gated(kindShare(kind, 4).greaterThan(0), () => mix(srgb(0x6c5f4c), srgb(0x857562), env.n(p.xz.mul(2.2)).g).mul(mix(0.88, 1.04, blot.r)), none);
  void closeV;
  return setts.mul(kindShare(kind, 0)).add(slabs.mul(kindShare(kind, 1))).add(asphalt.mul(kindShare(kind, 2)))
    .add(gravel.mul(kindShare(kind, 3))).add(earth.mul(kindShare(kind, 4)));
}

/** THE SETTS IN ROWS (the orchestrator's pick for Jack, November 7: a gutter's and a joint's setts as Hallstatt's small
 *  square setts laid in rows, not the squares' irregular stones): granite setts 10 cm square (Kleinpflaster) in rows
 *  along a line, `u` metres along it and `v` metres out from it (street-mesh.ts: an edge's gutter, a joint's band), each
 *  row's joints half a stone on from the last, each stone its own shade in a mortar joint a centimetre wide, grey to
 *  the stones' mean as a stone comes under a pixel or two. The period `u` wraps at is a whole number of stones. */
export const SETT_M = 0.1;
export function settRows(env: Env, u: any, v: any, p: any) {
  const S = SETT_M;
  const vr = v.div(S), row = floor(vr);
  const a = u.div(S).add(row.mul(0.5)), col = floor(a);
  const fa = fract(a), fv = fract(vr);
  const ja = min(fa, float(1).sub(fa)).mul(S), jv = min(fv, float(1).sub(fv)).mul(S);
  const fw = max(fwidth(a), fwidth(vr));
  const sharp = float(1).sub(smoothstep(0.22, 0.55, fw));
  const joint = smoothstep(0.003, 0.009, min(ja, jv));
  const id = cellHash(vec2(col, row));
  // (each stone a little domed: its middle lighter than its arrises)
  const dome = mix(float(0.93), float(1.03), smoothstep(0.0, 0.035, min(ja, jv)));
  const blot = env.n(p.xz.mul(0.13).add(7.7));
  const stone = mix(srgb(0x86837c), srgb(0xa8a398), id).mul(mix(0.96, 1.03, blot.b)).mul(dome);
  const mean = mix(srgb(0x86837c), srgb(0xa8a398), 0.5).mul(0.92);
  return mix(mean, mix(srgb(0x64615a), stone, joint), sharp);
}

/** THE SETTS IN ARCS (his H8: "make the roads feel cohesive and maybe hopefully model them after the actual roads"; the
 *  proxy's pick, taken by the orchestrator for him on November 7: the Commons photographs of the Marktplatz and its lanes,
 *  2007 to 2019, show small grey granite setts laid in segmental arcs, Bogenpflaster): setts of SETT_M in rows bowed
 *  into arcs ARC_W wide, the arcs side by side across x and their rows on along z (world), each row half a sett off the
 *  last; the same stone and mortar as the gutters' rows (settRows), greyed to their mean once a sett is under a pixel. */
const ARC_W = 1.8, ARC_R = 1.45;
export function settArcs(env: Env, p: any) {
  const S = SETT_M;
  const xc = fract(p.x.div(ARC_W)).sub(0.5).mul(ARC_W), colA = floor(p.x.div(ARC_W));
  // (the row's bow: the arc's sagitta at this x; the place along the arc by its length from the arc's middle)
  const sag = float(ARC_R).sub(sqrt(float(ARC_R * ARC_R).sub(xc.mul(xc))));
  const vr = p.z.add(sag).div(S), row = floor(vr);
  const along = atan(xc, sqrt(float(ARC_R * ARC_R).sub(xc.mul(xc)))).mul(ARC_R);
  const a = along.div(S).add(row.mul(0.5)), col = floor(a);
  const fa = fract(a), fv = fract(vr);
  const ja = min(fa, float(1).sub(fa)).mul(S), jv = min(fv, float(1).sub(fv)).mul(S);
  // (where two arcs meet: the seam, a mortar line of its own)
  const js = min(fract(p.x.div(ARC_W)), float(1).sub(fract(p.x.div(ARC_W)))).mul(ARC_W);
  const fw = max(fwidth(a), fwidth(vr));
  const sharp = float(1).sub(smoothstep(0.22, 0.55, fw));
  const joint = smoothstep(0.003, 0.009, min(min(ja, jv), js));
  const id = cellHash(vec2(col.add(colA.mul(97.0)), row));
  const dome = mix(float(0.93), float(1.03), smoothstep(0.0, 0.035, min(ja, jv)));
  const blot = env.n(p.xz.mul(0.13).add(7.7));
  const stone = mix(srgb(0x86837c), srgb(0xa8a398), id).mul(mix(0.96, 1.03, blot.b)).mul(dome);
  const mean = mix(srgb(0x86837c), srgb(0xa8a398), 0.5).mul(0.92);
  return mix(mean, mix(srgb(0x64615a), stone, joint), sharp);
}

/** The paving's detail up close (THE STREETS' MATERIALS): asphalt's fine grain, the gravel's and earth's stones, the
 *  slabs' and setts' own stone a little; never the meadow's blades (the old road read them) */
function pavingDetail(env: Env, tex: Awaited<ReturnType<typeof loadShared>>, p: any, kind: any, closeV: any) {
  const grain = mix(0.9, 1.06, env.n(p.xz.mul(2.3)).r);
  const stones = tex.cobble(p.xz);
  const loose = kindShare(kind, 3).add(kindShare(kind, 4).mul(0.6));
  const hard = kindShare(kind, 0).add(kindShare(kind, 1)).mul(0.25);
  const d = mix(float(1), grain, kindShare(kind, 2).mul(0.6)).mul(mix(float(1), stones, loose.mul(0.8).add(hard)));
  return mix(float(1), d, closeV);
}

/** The ground's material: the cut's rasters, and inside the inlay (`inl`) its own, eased in from its edge. */
async function groundMaterial(cut: Cut, env: Env, tex: Awaited<ReturnType<typeof loadShared>>, inl: Inlay | null, lean = true) {
  // the town's own ground (cut.ts, fabric.png in the inlay's light texture's blue): 0 outside the town
  let fab: any = float(0);
  let shut: any = null, crownShade: any = null; // THE OPEN WOODS: the floor's closed share (1 outside the inlay), the crowns' shade
  let roadSd: any = null, roadSdK: any = null;
  // THE STREETS' MATERIALS (cut.ts materialOn, his E3): the surface texture's B the paving's kind, A the paved ground
  // beside the streets (the aprons between a house and its street, the drives, the squares) as a signed distance
  let surfTex: any = null;
  const PAVE = !!inl?.paving;
  const p = positionWorld;
  const uvS = env.slabUv(p.xz);
  // the ground's facing, from the survey at its own resolution (the mesh under it is coarser)
  let normalWorld: any = texture(groundNormal(cut), uvS).xyz.mul(2).sub(1).normalize();
  let cov: any = texture(cut.cover, uvS);
  let can: any = texture(cut.light, uvS).g; // canopy height / 64 m
  if (inl) {
    const k = inlayWeight(inl, p), uvI = inlayUv(inl, p.xz);
    normalWorld = mix(normalWorld, texture(groundNormal(inl), uvI).xyz.mul(2).sub(1).normalize(), k).normalize();
    cov = mix(cov, texture(inl.cover, uvI), k);
    const lit = texture(inl.light, uvI);
    can = mix(can, lit.g, k);
    fab = lit.b.mul(k);
    if (OPEN_FLOOR) {
      shut = mix(float(1), max(lit.a.mul(2).sub(1), 0), k);
      crownShade = min(lit.a.mul(2), 1).mul(k);
    }
    // the streets' signed distance (cut.ts surface, G; THE BANKS), and how much of the inlay's say it has here
    if (inl.surface) {
      surfTex = texture(inl.surface, uvI);
      roadSd = surfTex.g;
      roadSdK = k;
    }
  }
  // the cap's reads (async), before the body
  let capPre: { above: any; section: any } | null = null;
  if (cut.cap !== null && !inl) {
    const capT = await aboveCap(cut);
    const above = capT ? texture(capT, uvS).r : texture(cut.planed!, uvS).r.mul(8).sub(4);
    const d = capT ? max(above, 0.0) : float(0);
    // the same section as the cut faces (cut-faces.ts): the rind, the loose deposits and the rock of the cut's geology,
    // as they lay at this depth under the surface the survey had; darker toward the heart of the mountain
    const section = (await planedSection(cut, env, d)).mul(mix(float(1), float(0.72), smoothstep(0.0, 450.0, d)));
    capPre = { above, section };
  }
  const mat = new THREE.MeshBasicNodeMaterial();
  const body = (): any => {
  // (lean: a read or a layer is made only where its weight in the colour is not 0: the reads that count only at
  // middle distance (`mid`) or near (`close`), the detail sets on their own kind of ground (hp3-A3), and the rock's
  // skin, the meadow, the yard, the old snow, the light's two rules and the floor's shade on theirs (hp4-P). Where a
  // layer is skipped its weight is exactly 0, and the gate's edge lies where the weight already is, so the values are
  // the same. Every value a gate shares with the rest is pinned (`pin`) before the first gate reads it, so it is made
  // outside every branch.)
  const pin = (n: any) => (lean ? n.toVar() : n);
  const gated = (w: any, read: () => any, neutral: any) => {
    if (!lean) return read();
    const v = (typeof neutral === 'number' ? float(neutral) : neutral).toVar();
    If(w, () => { v.assign(read()); });
    return v;
  };
  // (the kinds' gates, hp4-P; ?gate=0 makes them everywhere, for comparing)
  const layer = (w: any, read: () => any, neutral: any) => (GATE ? gated(w, read, neutral) : read());
  const none = vec3(0, 0, 0);
  normalWorld = pin(normalWorld);
  cov = pin(cov);
  can = pin(can);
  const rock = cov.r, paved = cov.b, wet = cov.a;
  const away = cameraPosition.sub(p).length();
  const closeV = pin(float(1).sub(smoothstep(140.0, 520.0, away)));
  const midV = pin(float(1).sub(smoothstep(700.0, 2200.0, away)));
  const wide = pin(env.n(p.xz.mul(0.011)));
  // how much of the ground here each kind is (the mixes below)
  // THE TOWN'S GROUND (November 6, Jack's N55, "the mountain is eating the town"): among the houses steep ground is a
  // garden bank or a wall, not the mountain's bare rock (pipeline/island_high_places_fabric.py). `bank` 1 in the town's
  // fabric, `wallK` 1 on a retaining wall's face; `?fabric=0` the rock rule everywhere as before.
  fab = pin(fab);
  const bank = pin(min(fab.mul(255 / 128), 1));
  const steepAll = pin(smoothstep(0.8, 0.62, normalWorld.y));
  // (THE FACES' OWN PLANES: the drawn triangle's own facing, made here, outside every branch, as derivatives must be)
  const dpx = pin(dFdx(p)), dpy = pin(dFdy(p));
  const geoN = pin(cross(dpx, dpy).normalize());
  // (the metres a pixel spans here: fwidth of the position is about 1.4 of it on a face square to the eye)
  const perPx = pin(length(fwidth(p)).mul(0.71).max(1e-4));
  // THE SHEER FACES: how sheer the face is (outside the town's fabric, where steep ground is a bank or a wall), and the
  // survey's canopy as the ground reads it: none on a sheer face (its growth is the ledges', below)
  const canRaw = can;
  const sheer = CLIFF ? pin(smoothstep(Math.cos((SHEER[0] * Math.PI) / 180), Math.cos((SHEER[1] * Math.PI) / 180), normalWorld.y).mul(float(1).sub(bank))) : float(0);
  if (CLIFF) can = pin(can.mul(float(1).sub(sheer)));
  // THE SHEER FACES' LIGHT (the proxy's walk of 13:00: a face turned between the axes "shades in soft, stretched vertical
  // smears"): the facing, read by plan position, varies along a sheer face metre by metre and each value runs down the
  // whole face; there the light takes the facing averaged 2.5 m either way along the face (its level line), so the
  // face is lit as the face it is, its detail the rock's skin's
  const nAt = (xz: any) => {
    let nn: any = texture(groundNormal(cut), env.slabUv(xz)).xyz.mul(2).sub(1);
    if (inl) nn = mix(nn, texture(groundNormal(inl), inlayUv(inl, xz)).xyz.mul(2).sub(1), inlayWeight(inl, vec3(xz.x, 0, xz.y)));
    return nn;
  };
  // (within 1.2 km: farther the metre-wide stripes are under a pixel, and the wall from the tripod is as it was)
  const strikeK = CLIFF ? pin(sheer.mul(float(1).sub(smoothstep(900.0, 1200.0, cameraPosition.sub(p).length())))) : float(0);
  const lightN = CLIFF ? pin(layer(strikeK.greaterThan(0.02), () => {
    const t = normalize(vec2(normalWorld.z.negate(), normalWorld.x).add(vec2(1e-4, 0)));
    const avg = normalize(nAt(p.xz.add(t.mul(2.5))).add(nAt(p.xz.sub(t.mul(2.5)))).add(normalWorld));
    return normalize(mix(normalWorld, avg, strikeK));
  }, normalWorld)) : normalWorld;
  // (THE TERRACES' WALLS: the fabric's mask whole where the ground as drawn stands steeper than about 50 degrees, as the
  // 1 m survey smears an upright wall, and nothing on a low step or a bank: the seats mark every step over 0.4 m, and on
  // the 1 m grid a half-metre step drew a grey band zigzagging along a house's foot, his E1; a 40 degree slope in stone
  // read as crazy paving; the bake writes the broad steep zones among the houses at 0.3 at most, a garden bank here, not
  // a wall: the proxy's second walk, "whole hillsides between houses clad in wall")
  const wallMask = max(fab.sub(128 / 255).mul(255 / 127), 0);
  // (THE WALLS' STONES: stone only where the face as drawn stands near upright, steeper than about 60 degrees: on the
  // 40-55 degree slopes the 1 m ground makes of a smeared wall the stones read as paving lying on the grass, the
  // proxy's third walk; there the face is the bank's)
  const wallK0 = !WALL_STONE ? float(0) : WALL_FACE ? smoothstep(0.35, 0.6, wallMask).mul(MASONRY ? smoothstep(0.56, 0.46, normalWorld.y) : smoothstep(0.68, 0.52, normalWorld.y)) : wallMask;
  // (and the face ends in a ragged sharp line, eaten into its own edge, never reaching past it: a notch hung under the
  // churchyard's balustrade at E5 where it reached)
  const wallK = pin(WALL_FACE && MASONRY
    ? gated(wallK0.greaterThan(0), () => smoothstep(0.4, 0.62, wallK0.sub(env.n(vec2(p.x.add(p.z), p.y).mul(5.3).add(p.xz.mul(0.71))).g.mul(0.16))), 0)
    : wallK0);
  const steep = pin(steepAll.mul(float(1).sub(bank)));
  // THE OPEN WOODS: how open the stand stands here, and of that the ground the meadow can go on over (not the steep, the
  // rock's: its litter goes, its growth stays, in the open's light: inShade). The survey's bare rock under those trees is
  // grown over (its pale streaks lay in the dark floor, and would lie in the open now).
  const openAll = shut ? pin(float(1).sub(shut)) : null;
  const rockHere = pin(openAll ? rock.mul(float(1).sub(bank)).mul(float(1).sub(openAll.mul(max(smoothstep(0.02, 0.12, can), crownShade)).mul(POOL.rock))) : rock.mul(float(1).sub(bank)));
  const stoneK = pin(max(smoothstep(0.25, 0.7, rockHere), steep)); // the rock's skin under the soil
  const openK = openAll ? pin(openAll.mul(float(1).sub(stoneK))) : null;
  // (the pool under the crowns: POOL; less on a steep face, where a plan's circle runs down it in a streak)
  const pool = openAll ? pin(crownShade.mul(openAll).mul(mix(float(1), float(POOL.steep), steep))) : null;
  const canK = pin(openAll ? smoothstep(0.02, 0.12, can).mul(float(1).sub(openAll)) : smoothstep(0.02, 0.12, can));
  const rockAmt = pin(max(smoothstep(0.25, 0.7, rockHere), steep.mul(float(1).sub(smoothstep(0.02, 0.1, can)))));
  // (no gravel on a garden bank: the yard is the flat ground round a house)
  let yardAmt = pin(smoothstep(0.2, 0.5, paved).mul(float(1).sub(steepAll.mul(bank))));
  // (nor a road down a bank: the survey's road raster is the OSM line at its width, and where the lane runs along the
  // top of a bank (Gosaumühlstraße over his stair) it ran 3 to 5 m down the bank's face as a grey slope)
  let roadK = pin(smoothstep(0.72, 0.92, paved).mul(float(1).sub(steepAll.mul(bank))));
  // (the surface texture read once: the streets' distance, and with the materials their kind and the paved ground's)
  const surf = surfTex ? pin(surfTex) : null;
  if (surf) roadSd = surf.g;
  // (the paved ground beside a street that is not the street: a little lighter, so the street reads as one)
  let apronOnly: any = float(0);
  if (roadSd) {
    // THE BANKS: in the village each street at its own width with a crisp edge (its signed distance read between the
    // samples is exact to a few centimetres, where the raster's 1 m edge was a metre's grey blur), and never down a
    // bank (the bake leaves it off ground over 45 degrees, so the lane's edge is the bank's top)
    const sd = pin(roadSd);
    const aa = max(fwidth(sd).mul(0.75), float(0.02));
    const crisp = float(1).sub(smoothstep(aa.negate(), aa, sd)).mul(float(1).sub(steepAll.mul(bank).mul(0.5)));
    roadK = pin(mix(roadK, crisp, roadSdK.mul(smoothstep(60.0, 40.0, sd))));
    // (and no yard where the raster's road ran past the street: the raster draws each street at its class's width with
    // a metre of blur, a metre or more past the street's own edge each side, and with the road at its own width that
    // excess was left as the yard's gravel, ending in the raster's metre of blur, the lane's soft house side over his
    // stair. Beside a street the yard is what the raster holds over its road's profile there; ?laneyard=old for before.)
    if (PAVE && surf) {
      // THE STREETS' MATERIALS: no gravel yard round every house (the gravel sea of his E3); the paved ground is the
      // street, the apron between a house and its street, the drives and the squares, each its own crisp edge, and
      // the rest of a house's ground is its garden
      const psd = pin(surf.a);
      const paa = max(fwidth(psd).mul(0.75), float(0.02));
      // (THE TERRACES' WALLS: none down a steep face, a wall's or a bank's: there it was a cream smear down the face)
      const apron = float(1).sub(smoothstep(paa.negate(), paa, psd)).mul(WALL_FACE ? float(1).sub(steepAll).mul(float(1).sub(wallK)) : float(1).sub(steepAll.mul(bank).mul(0.5)));
      yardAmt = pin(yardAmt.mul(float(1).sub(roadSdK)));
      apronOnly = pin(apron.mul(roadSdK).mul(float(1).sub(roadK)));
      roadK = pin(max(roadK, apron.mul(roadSdK)));
      if (WALL_FACE) roadK = pin(roadK.mul(float(1).sub(wallK)));
      // (THE PATHS' EDGES, the proxy's third walk: "a brown smeared track down the steep edge": a lane's surface is
      // level across, so none of it on ground drawn steeper than about 45 degrees, where its raster ran down the bank)
      // (paths only, not the asphalt lanes: along Gosaumühlstraße the cut followed the 1 m ground's steepness in a zigzag
      // against the grass, the proxy's walk of 06:00)
      if (PATH_EDGE) roadK = pin(roadK.mul(float(1).sub(smoothstep(0.76, 0.64, normalWorld.y).mul(float(1).sub(kindShare(surf.b, 2))))));
    } else if (LANE_YARD && inl?.surface) {
      // Within the excess the yard is the one just past it (the paving round the houses, at most 150/255: a raster
      // road there reads as no more), found a metre past the excess along the street's distance; past the excess the
      // raster's own. So a square paved to its street keeps its paving, and a garden its grass, to the street's edge.
      const band = pin(roadSdK.mul(smoothstep(60.0, 40.0, sd)).mul(smoothstep(aa.negate(), aa, sd)).mul(smoothstep(RASTER_EXCESS + 0.6, RASTER_EXCESS + 0.4, sd)));
      const beside = gated(band.greaterThan(0), () => {
        const sdAt = (dx: number, dz: number) => texture(inl.surface!, inlayUv(inl, p.xz.add(vec2(dx, dz)))).g;
        const g = vec2(sdAt(0.5, 0).sub(sdAt(-0.5, 0)), sdAt(0, 0.5).sub(sdAt(0, -0.5)));
        const out = p.xz.add(g.div(max(length(g), 1e-4)).mul(float(RASTER_EXCESS + 1).sub(sd)));
        const past = min(texture(inl.cover, inlayUv(inl, out)).b, 150 / 255);
        return smoothstep(0.2, 0.5, past).mul(float(1).sub(steepAll.mul(bank)));
      }, 0);
      yardAmt = pin(mix(yardAmt, beside, band));
    }
  }
  const under = pin(smoothstep(0.0, 0.006, wet));
  const drift = wide.b;
  const snow = pin(smoothstep(980.0, 1250.0, p.y.add(drift.mul(260.0))).mul(smoothstep(0.62, 0.86, normalWorld.y)).mul(float(1).sub(rock.mul(0.6))));
  // how much of the ground here is the meadow's grass (what the ground's mixes below leave of it)
  const grassShare = pin(float(1).sub(stoneK).mul(float(1).sub(canK))
    .mul(float(1).sub(rockAmt)).mul(float(1).sub(yardAmt)).mul(float(1).sub(roadK))
    .mul(float(1).sub(under)).mul(float(1).sub(snow)));
  let planedK: any = float(0);
  if (capPre) {
    const aa = max(fwidth(capPre.above), float(0.02));
    planedK = pin(smoothstep(aa.negate(), aa, capPre.above));
  }
  // under the forest the ground is in the trees' shade: the floor of a closed stand, lit by what sky gets down
  // between the crowns and by a fleck or two of sun (the same rule as the leaves over it)
  const underTrees = smoothstep(0.045, 0.16, can).mul(float(1).sub(rockAmt.mul(0.5))).mul(float(1).sub(planedK));
  const shadeUnder = pin(openK ? underTrees.mul(float(1).sub(openK)) : underTrees);
  // Dachstein limestone: pale, in thick beds that lie nearly level, cut by joints, streaked dark where water
  // runs down it and stained warm on the faces that weather. Its detail goes down to a hand's width.
  const across = pin(p.x.add(p.z.mul(0.62)));
  const bedY = pin(p.y.add(wide.r.mul(18.0).sub(9.0)).add(p.x.mul(0.06)));
  // THE SHEER FACES' SHRUBS: x their share of the face here, y their shadow on the rock, z a shrub's own tone, w how
  // high in its shrub (shrubs, read on the face's two upright planes)
  const ledge = CLIFF ? layer(sheer.greaterThan(0.01), () => {
    // (how many cells hold a shrub: the same on every sheer face, the clusters the noise's. Not by the survey's canopy:
    // read by plan position it runs down the face in streaks, and a shrub was cut along its contour in a straight
    // vertical line, the proxy's second look at 14:20)
    const dens = float(0.34);
    // (the face's two nearest upright planes, every 45 degrees round, by its smooth facing; as the rock's skin)
    const az = atan(lightN.z, lightN.x).div(Math.PI / 4).add(8.0).mod(4.0);
    const k0 = az.sub(fract(az)), fB = smoothstep(0.38, 0.62, fract(az));
    const on = (k: any, salt: number) => {
      const a = k.mul(Math.PI / 4);
      return shrubs(env, p.z.mul(cos(a)).sub(p.x.mul(sin(a))).add(salt), bedY, dens, perPx);
    };
    // (far, where a shrub is under two pixels, only the shrubs' mean, without the nine cells: the opening's wall)
    const near = perPx.lessThan(0.45);
    const sa = gated(near.and(fB.lessThan(0.97)), () => on(k0, 0), vec4(0, 0, 0, 0));
    const sb = gated(near.and(fB.greaterThan(0.03)), () => on(k0.add(1).mod(4.0), 517), vec4(0, 0, 0, 0));
    const sh = mix(sa, sb, fB) as any;
    // (the tone and cushion of whichever plane's shrub is the more there)
    const pick = select(sb.x.mul(fB).greaterThan(sa.x.mul(float(1).sub(fB))), sb, sa) as any;
    const farMean = gated(near.not(), () => {
      const clump = smoothstep(0.52, 0.72, env.n(vec2(p.x.add(p.z).mul(0.035), bedY.mul(0.05)).add(7.3)).g);
      return vec4(dens.mul(clump).mul(0.3), dens.mul(clump).mul(0.1), 0.5, float(32 * 64 + 40));
    }, vec4(0, 0, 0, 0)) as any;
    const all = select(near, vec4(sh.x, sh.y, pick.z, pick.w), farMean) as any;
    return (vec4 as any)(all.x.mul(sheer), all.y.mul(sheer), all.z, all.w);
  }, vec4(0, 0, 0, 0)) : vec4(0, 0, 0, 0);
  // the rock's colour: the stone's own grey near, the stack's blue-green through the air (ROCK_NEAR)
  const SKIN = ROCK_SKIN !== 'tiled';
  // THE ROCK'S SKIN, hex: the mountain's own shape where the stone shows: + in a hollow (a gully, a couloir), - on a rib,
  // from the bare ground's facing 4 m either way (the divergence of its level part, about minus the curvature), so
  // the water's runs gather in the gullies and the ribs weather pale, as the survey has them, nowhere twice
  const curv = ROCK_SKIN === 'hex' ? layer(stoneK.greaterThan(0).and(rockAmt.greaterThan(0.02)), () => {
    // (two reads: each 4 m on against the facing here, read once already for the ground)
    const nAt = (dx: number, dz: number) => texture(groundNormal(cut), env.slabUv(p.xz.add(vec2(dx, dz)))).xyz.mul(2).sub(1);
    const n0 = texture(groundNormal(cut), uvS).xyz.mul(2).sub(1);
    const div = nAt(4, 0).x.sub(n0.x).add(nAt(0, 4).z.sub(n0.z)).div(4);
    return clamp(div.mul(-6), -1, 1);
  }, 0) : float(0);
  const hazeK = SKIN ? pin(smoothstep(ROCK_NEAR.haze[0], ROCK_NEAR.haze[1], away)) : float(1);
  const rockAlb = SKIN ? pin(mix(vec3(...ROCK_NEAR.albedo), vec3(...ROCK.albedo), hazeK)) : vec3(...ROCK.albedo);
  const rockFill = SKIN ? pin(mix(vec3(...ROCK_NEAR.fill), vec3(...ROCK.fill), hazeK)) : vec3(...ROCK.fill);
  const stone = layer(stoneK.greaterThan(0), () => {
    // (hex: the beds and joints are value noise stretched six times along the strata, and its lattice lines, flat across,
    // ruled the wall in a plaid of straight lines 6 m and 4.5 m apart from the tripod: the beds now each its own
    // thickness (their height warped, two scales blended) and the joints wander as they climb)
    const HX = ROCK_SKIN === 'hex';
    const bedV = HX ? bedY.mul(0.16).add(env.n(vec2(across.mul(0.004), bedY.mul(0.031)).add(2.2)).r.sub(0.5).mul(1.6)) : bedY.mul(0.16);
    const beds = HX ? mix(env.n(vec2(across.mul(0.006), bedV)).g, env.n(vec2(across.mul(0.0047).add(13.1), bedV.mul(1.37).add(5.5))).b, 0.45)
      : env.n(vec2(across.mul(0.006), bedY.mul(0.16))).g;
    const jAcross = HX ? across.add(env.n(vec2(across.mul(0.02), p.y.mul(0.013)).add(8.8)).g.sub(0.5).mul(9.0)) : across;
    const blotch = env.n(p.xz.mul(0.007).add(11.3)).g;
    // (hex: the water's runs gather in the gullies and thin out on the ribs, by the survey's own curvature)
    const runAt = env.n(vec2(across.mul(0.07), p.y.mul(0.008))).b;
    const run = ROCK_SKIN === 'hex' ? smoothstep(mix(0.62, 0.42, smoothstep(-0.3, 0.6, curv)), 0.82, runAt) : smoothstep(0.52, 0.8, runAt);
    const thin = gated(midV.greaterThan(0), () => env.n(vec2(across.mul(0.03), bedY.mul(1.1))).b, 0);
    const joints = gated(midV.greaterThan(0), () => env.n(vec2(jAcross.mul(0.22), p.y.mul(0.035))).a, 0);
    const fine = gated(closeV.greaterThan(0), () => env.n(vec2(across.mul(1.6), p.y.mul(1.6).add(p.z))).r, 0);
    const L = (k: string) => !STONE_LAB.includes(k);
    return mix(srgb(0x858d89), srgb(0xbfb8aa), smoothstep(0.25, 0.8, L('blotch') ? blotch : float(0.5)))
      .mul(L('beds') ? mix(0.8, 1.04, smoothstep(0.25, 0.7, beds)) : float(0.92))
      .mul(L('thin') ? mix(float(1), mix(0.86, 1.04, thin), midV) : float(1))
      .mul(L('joints') ? mix(float(1), mix(0.74, 1.0, smoothstep(0.22, 0.4, joints)), midV) : float(1))
      .mul(mix(float(1), mix(0.9, 1.06, fine), closeV))
      .mul(L('run') ? mix(float(1), float(0.6), run.mul(0.7)) : float(1))
      // (hex: a gully's floor damp and a little greener, a rib weathered paler)
      .mul(ROCK_SKIN === 'hex' ? mix(vec3(1.05, 1.05, 1.04), vec3(0.88, 0.92, 0.9), smoothstep(-0.5, 0.8, curv)) : vec3(1, 1, 1))
      .mul(rockAlb);
  }, none);
  // Meadow and verge: the grass of the end of April (light.ts, GRASS), parcel by parcel (fieldTile), new green in
  // the valley, greener or yellower field by field and damp or dry patch by patch, and last year's straw higher up
  // where the new growth has not come yet (GREENUP); old snow lying in the hollows of the high ground (drawn: by
  // height and slope, not surveyed). Its sun side and shade are the light's, as the forest's (below).
  const blot = layer(grassShare.greaterThan(0).or(shadeUnder.greaterThan(0)), () => env.n(p.xz.mul(0.083).add(5.1)), vec4(0, 0, 0, 0));
  const tuft = layer(PAVE ? grassShare.greaterThan(0) : grassShare.greaterThan(0).or(roadK.greaterThan(0)), () => env.n(p.xz.mul(0.9)).a, 0);
  const v3 = (c: readonly number[]) => vec3(c[0], c[1], c[2]);
  const meadow = layer(grassShare.greaterThan(0), () => {
    const field = texture(fieldTile(), vec2(p.x.mul(0.9205).sub(p.z.mul(0.3907)), p.x.mul(0.3907).add(p.z.mul(0.9205))).div(FIELD_M));
    const kindK = field.g.mul(0.7).add(blot.g.mul(0.3));
    const blade = mix(mix(v3(GRASS.lush), v3(GRASS.spring), smoothstep(0.12, 0.5, kindK)), v3(GRASS.flush), smoothstep(0.6, 0.95, kindK).mul(0.5));
    const late = field.b.sub(0.5).mul(GREENUP.jitter).add(wide.r.sub(0.5).mul(90.0));
    const green = float(1).sub(smoothstep(GREENUP.band[0], GREENUP.band[1], p.y.add(late)));
    return mix(v3(GRASS.straw), blade, green)
      .mul(exp(field.r.sub(0.5).mul(0.32).add(blot.r.sub(0.5).mul(0.18))))
      .mul(mix(0.88, 1.07, tuft));
  }, none);
  const grass = mix(meadow, vec3(0.86, 0.9, 0.94), snow);
  const floor = srgb(0x3a4424); // under the trees
  // the streets: one grey (as before, and outside the inlay), or with THE STREETS' MATERIALS each its own (paving below)
  const kindK = PAVE && surf ? pin(surf.b) : null;
  const road = kindK ? layer(roadK.greaterThan(0), () => paving(env, p, kindK, closeV, gated).mul(mix(float(1), float(APRON_LIGHT), apronOnly)), none)
    : mix(srgb(0x7d7a73), srgb(0x979389), tuft);
  const yard = layer(yardAmt.greaterThan(0), () => {
    const patch = wide.g.mul(0.4).add(env.n(p.xz.mul(0.05).add(3.7)).r.mul(0.6));
    const grit = env.n(p.xz.mul(3.1)).b;
    return mix(srgb(0x8f8a7c), srgb(0xb3ac9c), grit).mul(mix(0.85, 1.0, patch));
  }, none);
  const bed = mix(srgb(0x9aa58f), srgb(0x55604f), smoothstep(0.0, 0.25, wet)); // pale silt, darker with depth
  // (on steep or rocky ground the trees stand in scree and the rock's own skin, not in a ring of meadow: a lime ring
  // round every tree on the cliffs showed at 1:1 from the tripod)
  const soil = mix(mix(grass, stone.mul(0.72), stoneK), floor, canK);
  const lot = mix(mix(soil, stone, rockAmt), yard, yardAmt);
  // a bank in the town: the meadow darkened toward its scrub, ivy and bushes (his 0428-002: the bank by his tripod);
  // a wall's face: the town's grey rubble limestone
  // (THE TERRACES' WALLS: a seat's or a street's low step, too gentle for a wall's face, is the meadow's own grass, not
  // the bank's ivy and earth: on the E1 school's apron edge those drew a dashed row of blue-teal blotches)
  const scrub = pin(!WALL_STONE ? steepAll.mul(bank) : steepAll.mul(bank).mul(float(1).sub(wallK)).mul(WALL_FACE ? float(1).sub(smoothstep(0.35, 0.6, wallMask).mul(float(1).sub(wallK))) : float(1)));
  // detail to a hand's width, from the shared sets: blades and leaf litter, cobble and gravel, the cliff's own
  // fracture read on whichever of its three faces the ground turns to
  const tri = pin(planeWeights(normalWorld, geoN, 4));
  // THE BANK'S FACE (hallstatt-fixes, November 6; the proxy's "banks flat featureless teal up close"): a bank in the
  // town was its meadow darkened by one tone, and its patterns, read by plan position, ran down the face as streaks.
  // Up close it is now ivy and bramble in patches a metre or two across, the meadow's grass between them lighter or
  // darker tuft by tuft, and bare earth where the slope is steepest, all read on the face itself (the three planes,
  // as the rock's). Gone by the middle distance, so the opening and the descent's far views are as they were;
  // ?bankface=old for before.
  const lotP = pin(lot);
  // (the noise on the ground's own face, its three planes' reads blended with their spread kept: an even blend of two
  // halves the spread, and patches went to a flat middle on every face between two planes)
  const face = (s: number) => {
    const spread = float(1).div(sqrt(dot(tri, tri)));
    return env.n(p.zy.mul(s)).mul(tri.x).add(env.n(p.xz.mul(s)).mul(tri.y)).add(env.n(p.xy.mul(s)).mul(tri.z)).sub(0.5).mul(spread).add(0.5);
  };
  const scrubbed = BANK_FACE
    ? layer(scrub.greaterThan(0), () => {
        const big = face(0.6), mid = face(1.5), small = face(3.4);
        // (THE TERRACES' WALLS: on a face steeper than about 45 degrees the meadow's own colour, read by plan position, ran
        // down it in vertical stripes; there its grass is one colour of the meadow's, varied on the face itself)
        const faceGrass = mix(v3(GRASS.lush), v3(GRASS.spring), smoothstep(0.25, 0.75, big.g)).mul(mix(0.9, 1.06, mid.r));
        const flat = (WALL_FACE ? mix(lotP, faceGrass, smoothstep(0.75, 0.6, normalWorld.y)) : lotP).mul(vec3(0.62, 0.7, 0.55));
        // the grass itself, tuft by tuft lighter or darker and drier or greener (a hand's breadth to a metre)
        const tone = mix(0.86, 1.1, smoothstep(0.15, 0.85, mid.a)).mul(mix(0.93, 1.06, small.r));
        const dry = smoothstep(0.55, 0.85, mid.b.add(small.g.sub(0.5).mul(0.3))).mul(0.45);
        const grassy = mix(flat, flat.mul(vec3(1.12, 1.06, 0.82)), dry).mul(tone);
        // ivy and bramble in soft patches, a deeper and less blue green of their own with their leaves' grain, and
        // bare earth where the face is steepest; these patches go by FACE_PATCH (at 30 to 80 m their blotches read
        // as camouflage, the proxy's walk 1), the tufts by the middle distance
        const patchK = float(1).sub(smoothstep(FACE_PATCH[0], FACE_PATCH[1], away));
        // (?bankface=ivy: the ivy darker and its edges harder, the earth whole, for Jack to weigh against the quiet one)
        const ivy = (BANK_IVY ? smoothstep(0.48, 0.62, big.g.add(small.b.sub(0.5).mul(0.35))) : smoothstep(0.5, 0.78, big.g.add(small.b.sub(0.5).mul(0.35))).mul(0.85)).mul(patchK);
        const leaves = flat.mul(BANK_IVY ? vec3(0.5, 0.66, 0.44) : vec3(0.6, 0.74, 0.52)).mul(mix(0.82, 1.08, smoothstep(0.2, 0.8, small.a)));
        const earth = smoothstep(0.58, 0.74, big.b.add(mid.r.sub(0.5).mul(0.3))).mul(smoothstep(0.62, 0.42, normalWorld.y)).mul(float(1).sub(ivy)).mul(BANK_IVY ? 1 : 0.8).mul(patchK);
        const bare = mix(flat, srgb(0x6a5e45), 0.55).mul(mix(0.85, 1.05, small.r));
        const near = mix(mix(grassy, leaves, ivy), bare, earth);
        return mix(flat, near, closeV);
      }, none)
    : lotP.mul(vec3(0.62, 0.7, 0.55));
  // (THE TERRACES' WALLS: the face's own coursed stone, whole; before, a flat grey over 90 % with the cobble tile)
  const wallAlb = WALL_FACE ? layer(wallK.greaterThan(0), () => gated(closeV.greaterThan(0), () => mix(srgb(0x666764), masonry(env, p, normalWorld), closeV), srgb(0x666764)), none) : srgb(0x8c8a80);
  const land = mix(mix(mix(lotP, scrubbed, scrub.mul(0.75)), road, roadK), wallAlb, WALL_FACE ? wallK : wallK.mul(0.9));
  // a 2 m tile seen from two kilometres is a woven hatch, not stone: the fine sets fade out with distance and the
  // beds, joints and streaks (which are metres across) carry the far rock
  const rockD = SKIN ? rockSkin(env, tex, { p, normalWorld, geoN, dpx, dpy, curv, midV, closeV, rockAmt, pin, gated })
    : gated(midV.greaterThan(0).and(rockAmt.greaterThan(0)), () => mix(float(1), tex.cliff(p.zy).mul(tri.x).add(tex.cliff(p.xz).mul(tri.y)).add(tex.cliff(p.xy).mul(tri.z)), midV.mul(0.75)), 1)
      .mul(gated(closeV.greaterThan(0).and(rockAmt.greaterThan(0)), () => mix(float(1), tex.face(p.zy).mul(tri.x).add(tex.face(p.xy).mul(tri.z)).add(tri.y), closeV.mul(0.45)), 1));
  // (on steep ground the blades are read on the face's own planes, not by plan position: down a bank they were streaks)
  const grassAt = BANK_FACE
    ? () => {
        const three = (plan: any) => tex.grass(p.zy).mul(tri.x).add(plan.mul(tri.y)).add(tex.grass(p.xy).mul(tri.z));
        if (!lean) return three(tex.grass(p.xz));
        const flatRead = tex.grass(p.xz).toVar();
        If(tri.y.lessThan(0.97), () => { flatRead.assign(three(flatRead)); });
        return flatRead;
      }
    : () => tex.grass(p.xz);
  const grassD = gated(closeV.greaterThan(0).and(rockAmt.lessThan(1)).and(yardAmt.lessThan(1)).and(kindK ? roadK.lessThan(1) : true), () => {
    const blades = mix(float(1), grassAt(), closeV.mul(0.7));
    if (!GRASS_TUFTS) return blades;
    // (THE MEADOW'S TUFTS: on the meadow's flat ground only, by the eye; a steep bank keeps its own faces' reads)
    const tuftK = float(1).sub(smoothstep(GRASS_TUFT_M[0], GRASS_TUFT_M[1], away)).mul(smoothstep(0.8, 0.92, normalWorld.y));
    return gated(tuftK.greaterThan(0), () => {
      const tuft = env.n(p.xz.mul(16.0).add(17.1)), hand = env.n(p.xz.mul(37.0).add(5.3));
      const k = mix(float(0.91), float(1.08), smoothstep(0.25, 0.75, tuft.r)).mul(mix(float(0.94), float(1.05), smoothstep(0.3, 0.7, hand.g)));
      return blades.mul(mix(float(1), k, tuftK));
    }, blades);
  }, 1);
  const yardD = gated(closeV.greaterThan(0).and(yardAmt.greaterThan(0)), () => mix(float(1), tex.cobble(p.xz), closeV.mul(0.8)), 1);
  const wallD = WALL_FACE ? float(1) : gated(closeV.greaterThan(0).and(wallK.greaterThan(0)), () => mix(float(1), tex.cobble(p.zy).mul(tri.x).add(tex.cobble(p.xy).mul(tri.z)).add(tri.y), closeV.mul(0.85)), 1);
  // (with the streets' materials a street's detail is its own paving's, no longer the meadow's blades)
  const pavedD = kindK ? gated(closeV.greaterThan(0).and(roadK.greaterThan(0)), () => pavingDetail(env, tex, p, kindK, closeV), 1) : null;
  const detail = pavedD ? mix(mix(mix(mix(grassD, rockD, rockAmt), yardD, yardAmt), pavedD, roadK), wallD, wallK)
    : mix(mix(mix(grassD, rockD, rockAmt), yardD, yardAmt), wallD, wallK);
  const snowK = pin(snow.mul(float(1).sub(rockAmt)));
  const snowD = layer(snowK.greaterThan(0), () => tex.snow(p.xz), 0);
  const surface = mix(land.mul(mix(detail, snowD, snowK)), bed, under);
  // Where a cap planed the ground off, the top is a section through the mountain like the slab's sides (cut-faces.ts):
  // no ground cover, snow or forest on it; its edge is where the survey's own surface crossed the cap (a smooth
  // contour, not the height grid's cells); under that edge the rind of what lay on top there and the loose deposits,
  // then the rock, its beds where the structure carries them, so they meet the faces' beds at the slab's edge.
  let albedo: any = pin(surface);
  if (capPre) {
    const { section } = capPre;
    if (lean) {
      const k = planedK;
      If(k.greaterThan(0), () => { albedo.assign(mix(albedo, section, k)); });
    } else albedo = mix(surface, section, planedK);
  }
  // what light gets down through the water: none of it deep
  const sunk = mix(float(1), float(0.12), smoothstep(0.0, 0.3, wet));
  // The meadows are lit by the forest's rule (light.ts, foliage): the sun's colour through the morning's air by the
  // facing, and as their blades stand up the low sun comes a long way round (wrap); the sky's fill in shade, and a
  // little of the sky given back off the blades, most seen along the ground. That is what makes a meadow in shade at
  // dawn a cool, muted green. The rest of the ground by the plain rule.
  const grassK = pin(grassShare.mul(float(1).sub(planedK)));
  // (THE OPEN WOODS: what the pool takes of the sky's light and the sun's)
  const poolAo = pool ? pin(float(1).sub(pool.mul(POOL.sky))) : null, poolSun = pool ? pin(float(1).sub(pool.mul(POOL.sun))) : null;
  const plainLit = layer(grassK.lessThan(1), () => env.shade(albedo, lightN, poolAo ?? float(1), p.xz, mix(vec3(1, 1, 1), rockFill, rockAmt)), none);
  const plain = poolSun ? plainLit.mul(mix(float(1), poolSun, 0.85)) : plainLit;
  const leafyLit = layer(grassK.greaterThan(0), () => env.foliage(albedo, lightN, { wrap: 0.5, sheen: 0.025, ...(poolAo ? { ao: poolAo, sun: env.sunlit(p.xz).mul(poolSun) } : {}) }), none);
  const leafy = LAWN_WARM_ON
    ? mix(leafyLit, vec3(max(leafyLit.x, min(leafyLit.y.mul(LAWN_RG), leafyLit.x.mul(1.7))), leafyLit.y, leafyLit.z.mul(LAWN_B)),
      float(1).sub(smoothstep(LAWN_M[0], LAWN_M[1], away)))
    : leafyLit;
  const inSun = mix(plain, leafy, grassK);
  // (the stand's own leaves in deep shade, not the litter: FLOOR)
  const inShade = layer(shadeUnder.greaterThan(0), () => {
    // (no crowns of its own here: its draws from the blots' smooth fields, not a smooth field through the crowns'
    // fract draws, which drew N59's rings)
    const understory = pin(leafNode(cov.g, blot.a, p.y, normalWorld.y, p.xz, UNDERSTORY === 'smooth' ? blot : undefined));
    // FLOOR NEAR (hallstatt-fixes, November 6; the proxy's "flat olive floor behind the cars at the loop"): that one
    // leaf colour is the stand seen from across the lake; walked into (the funicular's loop, 20 to 60 m off) it was a
    // flat olive sheet. Within FLOOR_NEAR the floor is the young growth in patches over last year's litter, with the
    // litter's own detail, read on the slope's face; from the tripod and the lake it is as it was. ?floornear=off.
    const under = FLOOR_NEAR_ON
      ? (() => {
          const nearK = float(1).sub(smoothstep(FLOOR_NEAR[0], FLOOR_NEAR[1], away));
          return gated(nearK.greaterThan(0), () => {
            const big = face(0.5), small = face(2.2);
            const litterK = smoothstep(0.42, 0.62, big.r.add(small.g.sub(0.5).mul(0.35)));
            const litter = mix(understory, srgb(0x5b4a31), 0.62).mul(mix(0.78, 1.12, smoothstep(0.2, 0.8, small.b)));
            const growth = understory.mul(mix(0.8, 1.12, smoothstep(0.25, 0.75, small.a))).mul(mix(0.9, 1.05, big.g));
            const near = mix(growth, litter, litterK).mul(mix(float(1), grassAt(), 0.75));
            return mix(understory, near, nearK);
          }, understory);
        })()
      : understory;
    // (THE OPEN WOODS: steep ground under scattered trees: the meadow's grass through its growth, most of the sky, more sun)
    if (openAll) return env.foliage(mix(under, v3(GRASS.lush), openAll.mul(OPEN.grass)), lightN, { ao: mix(float(FLOOR.ao), float(OPEN.ao), openAll).mul(poolAo), sun: env.sunlit(p.xz).mul(mix(float(FLOOR.sun), float(OPEN.sun), openAll)).mul(poolSun), sheen: FLOOR.sheen });
    return env.foliage(under, lightN, { ao: FLOOR.ao, sun: env.sunlit(p.xz).mul(FLOOR.sun), sheen: FLOOR.sheen });
  }, none);
  // (?probe=sun: R the sun's arrival here, G its facing, B the rock's share)
  // (?probe=road: R the road's share, G the yard's, B the meadow's)
  if (PROBE === 'road') return vec3(roadK, yardAmt, grassShare);
  // (?probe=paving: R the paving's kind / 4 (0 setts, 0.25 slabs, 0.5 asphalt, 0.75 gravel, 1 earth), G the forecourt's
  // share, B the street's)
  if (PROBE === 'paving') return vec3(kindK ? kindK.div(4) : float(0), apronOnly, roadK);
  // (?probe=wall: R a wall's face (THE TERRACES' WALLS), G steep ground, B the forecourt's share)
  if (PROBE === 'wall') return vec3(wallK, steepAll, apronOnly);
  // (?probe=bank: R the town's bank, G steep ground, B the bank's scrub)
  if (PROBE === 'bank') return vec3(bank, steepAll, scrub);
  // (?probe=cliff: R the forest floor's share (the canopy raster, read in plan), G how sheer the face is (58 to 68
  // degrees), B the rock's share)
  if (PROBE === 'cliff') return vec3(canK, smoothstep(0.53, 0.375, normalWorld.y), rockAmt);
  // (?probe=open: R how open the woods are here, G the pools under the crowns, B the litter's share; `?ground2=0` none)
  if (PROBE === 'open') return vec3(openK ?? float(0), pool ?? float(0), canK);
  // (?probe=tri: the three planes' weights by the normal texture; ?probe=trigeo: by the drawn triangle's own facing)
  if (PROBE === 'tri') return tri;
  if (PROBE === 'trigeo') {
    const g = cross(dFdx(p), dFdy(p)).normalize().abs().pow(vec3(4, 4, 4));
    return g.div(g.x.add(g.y).add(g.z));
  }
  if (PROBE === 'sun') return vec3(env.sunlit(p.xz), max(dot(normalWorld, env.uSun as any), 0.0), rockAmt);
  if (PROBE === 'meadow') return vec3(grassK.mul(float(1).sub(shadeUnder)), env.sunlit(p.xz).mul(smoothstep(0.04, 0.06, dot(normalWorld, env.uSun as any))).mul(0.5), 1);
  let shaded: any = mix(inSun, inShade, shadeUnder.mul(0.85)).mul(sunk);
  if (CLIFF) {
    // THE SHEER FACES' SHRUBS: each in its own leaf colour of the stand's (light.ts, leafNode, a shrub's tone its seed),
    // darker toward its foot, its leaves on the face up close, lit as foliage turned half up to the sky; under each its
    // shadow on the rock
    const grown = layer(ledge.x.greaterThan(0), () => {
      // (dwarf pine, spruce and juniper, now and then a tuft of grass: no beech's or larch's spring yellow on a face)
      const kindT = ledge.z;
      const dm = unpackDome(ledge.w);
      const rim = length(dm);
      const leaf = mix(v3(LEAF.spruce), v3(GRASS.lush).mul(0.8), smoothstep(0.8, 0.95, kindT).mul(0.7))
        .mul(mix(0.78, 1.12, fract(kindT.mul(7.3)))).mul(mix(0.55, 1.0, dm.y.mul(0.5).add(0.5))).mul(mix(1.0, 0.55, smoothstep(0.45, 1.0, rim)));
      // (its leaves in clumps a hand to a forearm across, lit and shaded, read on the face like the rock's own noise)
      const q3s = vec2(p.x.add(p.y.mul(0.71)), p.z.sub(p.y.mul(0.53)));
      const clumps = mix(0.55, 1.22, smoothstep(0.3, 0.7, env.n(q3s.mul(3.1).add(1.7)).b)).mul(mix(0.75, 1.1, env.n(q3s.mul(9.3)).r));
      const near = gated(closeV.greaterThan(0), () => mix(float(1), grassAt().mul(clumps), closeV), 1);
      // (a cushion: its facing turned out from the face by its own curve, so the sun lights one side of it)
      const upF = normalize(vec3(0, 1, 0).sub(lightN.mul(lightN.y)).add(vec3(1e-4, 0, 0)));
      const cushion = normalize(lightN.add(cross(upF, lightN).mul(dm.x.mul(0.75))).add(upF.mul(dm.y.mul(0.75))).add(vec3(0, 0.35, 0)));
      return env.foliage(leaf.mul(near), cushion, { ao: mix(0.45, 0.85, dm.y.mul(0.5).add(0.5)), sun: env.sunlit(p.xz).mul(0.85), wrap: 0.4, sheen: 0.02 });
    }, none);
    shaded = mix(shaded.mul(float(1).sub(ledge.y.mul(0.35))), grown, ledge.x);
  }
  // (?probe=ledge: R the shrubs' share, G their shadow, B how sheer)
  if (PROBE === 'ledge') return vec3(ledge.x, ledge.y, sheer);
  // (THE WALLS' STONES: a wall's grey stays grey in whatever light it stands: in the mountain's shadow the teal sky alone
  // lit it to a saturated blue rubble, his E5, the faces behind the houses under Maria am Berg; in the morning sun it
  // went beige. Its shaded colour is taken most of the way to its own brightness)
  if (WALL_FACE && MASONRY) return mix(shaded, vec3(0.97, 1.0, 1.03).mul(dot(shaded as any, vec3(0.2126, 0.7152, 0.0722)) as any), wallK.mul(0.7));
  return shaded;
  };
  // (lean: built inside a function, so each pinned value is made on its stack before any gate reads it)
  mat.colorNode = lean ? Fn(body)() : body();
  return mat;
}

/** A box mean of radius r cells, twice (near enough a Gaussian), by running sums. */
function blurred(a: Float32Array, w: number, h: number, r: number) {
  let src = a;
  for (let pass = 0; pass < 2; pass++) {
    const row = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let j = 0; j < h; j++) {
      let acc = 0;
      for (let i = -r; i < w; i++) {
        if (i + r < w) acc += src[j * w + i + r];
        if (i - r - 1 >= 0) acc -= src[j * w + i - r - 1];
        if (i >= 0) row[j * w + i] = acc / (Math.min(w - 1, i + r) - Math.max(0, i - r) + 1);
      }
    }
    for (let i = 0; i < w; i++) {
      let acc = 0;
      for (let j = -r; j < h; j++) {
        if (j + r < h) acc += row[(j + r) * w + i];
        if (j - r - 1 >= 0) acc -= row[(j - r - 1) * w + i];
        if (j >= 0) out[j * w + i] = acc / (Math.min(h - 1, j + r) - Math.max(0, j - r) + 1);
      }
    }
    src = out;
  }
  return src;
}

/** The forest. Its shape is the survey's canopy (the surface model less the terrain model) as a hull, smoothed
 *  over about nine metres: crown by crown a height field is a field of spikes when seen from the side. Its trees
 *  are in the shading: every surveyed crown stamped at its place and height (the crown sheets), beech or spruce
 *  (drawn), each with its own lit side under the low sun and the dark between it and its neighbours.
 *  That is the forest from high above. Seen from the side a hull is melted wax, so there the trees themselves
 *  stand (trees.ts) and this surface sinks nearly to the ground and darkens: it is then what shows
 *  between the crowns, the forest's inside (`forestRise`, 0 from above to 1 from the side).
 *  `skip(east, north)`: map points where something else draws the trees (the near field), left open. */
export function createCanopy(cut: Cut, env: Env, o: { skip?: (e: number, n: number) => boolean } = {}) {
  const { w, h } = cut;
  const step = meshStep(cut.name);
  const hull = blurred(cut.canopy, w, h, Math.max(1, Math.round(4.5 / cut.doc.cell_m[0])));
  const { pos, gw, gh } = grid(cut, (i) => cut.ground[i] + hull[i] * 0.86, step);
  const lift = new Float32Array(gw * gh);
  for (let j = 0, k = 0; j < gh; j++) for (let i = 0; i < gw; i++, k++) lift[k] = hull[j * step * w + i * step];
  const X = (i: number) => ((i * step) / (w - 1) - 0.5) * cut.W, Z = (j: number) => ((j * step) / (h - 1) - 0.5) * cut.D;
  const has = (i: number, j: number) => hull[j * step * w + i * step] > 0.6;
  const open = (i: number, j: number) => !!o.skip && o.skip(...cut.toMap(X(i), Z(j)));
  // and open where a cap planed the ground off (the hull is blurred: it would hang over the planed face's edge)
  const planedPx = cut.planed ? (cut.planed.image.data as Uint8Array) : null;
  const planed = (i: number, j: number) => !!planedPx && planedPx[(j * step * w + i * step) * 4] > 127;
  const bare = (i: number, j: number) => planed(i, j) || planed(i + 1, j) || planed(i, j + 1) || planed(i + 1, j + 1);
  const out = outsideInlay(cut, step);
  const idx = quads(gw, gh, (i, j) => (has(i, j) || has(i + 1, j) || has(i, j + 1) || has(i + 1, j + 1)) && !open(i, j) && !bare(i, j) && (!out || out(i, j)));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('lift', new THREE.BufferAttribute(lift, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, canopyMaterial(cut, env, null));
  mesh.name = 'canopy';
  const inl = cut.inlay;
  if (!inl) return { object: mesh as THREE.Object3D };
  // The village's forest at its own detail: its hull from its 1 m canopy, eased into the cut's hull (and the drawn
  // ground under it into the cut's) over INLAY_BLEND metres inside the edge, so the two sheets meet edge to edge
  const fh = blurred(inl.canopy, inl.w, inl.h, Math.max(1, Math.round(4.5 / inl.cell)));
  const cw = (w - 1) / step + 1, ch = (h - 1) / step + 1;
  const coarseLift = drawnSurface(cw, ch, -cut.W / 2, -cut.D / 2, cut.W, cut.D, (i, j) => lift[j * gw + i]);
  const { gw: fw, gh: fhh, y: ground } = inl.drawn;
  const [x0, z0] = inl.rect;
  const dx = (INLAY_STEP * inl.W) / (inl.w - 1), dz = (INLAY_STEP * inl.D) / (inl.h - 1);
  const fy = new Float32Array(fw * fhh), fl = new Float32Array(fw * fhh);
  for (let j = 0, k = 0; j < fhh; j++) {
    for (let i = 0; i < fw; i++, k++) {
      const x = x0 + i * dx, z = z0 + j * dz, wk = inl.weight(x, z);
      const own = fh[j * INLAY_STEP * inl.w + i * INLAY_STEP];
      fl[k] = wk >= 1 ? own : coarseLift(x, z) * (1 - wk) + own * wk;
      fy[k] = ground[k] + fl[k] * 0.86;
    }
  }
  const fhas = (i: number, j: number) => fl[j * fw + i] > 0.6;
  const fopen = (i: number, j: number) => !!o.skip && o.skip(...cut.toMap(x0 + i * dx, z0 + j * dz));
  // (THE TOWN'S OWN DETAIL, November 7: the hull, blurred over 4.5 m, drawn at the cut's 4 m, not every 2 m: over the whole
  // town's inlay, mostly forest, it was 0.9 M triangles against main's 0.08 M; `?canopystep=2` as before)
  const CS = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('canopystep') === '2') || (fw - 1) % 2 !== 0 || (fhh - 1) % 2 !== 0 ? 1 : 2;
  const keepC = (i: number, j: number) => (fhas(i, j) || fhas(i + 1, j) || fhas(i, j + 1) || fhas(i + 1, j + 1)) && !fopen(i, j);
  const fine = new THREE.Mesh(
    inlayGeometry(inl, fy, { extra: fl, drop: 3, stride: CS, keep: CS === 1 ? keepC : (i, j) => keepC(2 * i, 2 * j) || keepC(2 * i + 1, 2 * j) || keepC(2 * i, 2 * j + 1) || keepC(2 * i + 1, 2 * j + 1) }),
    canopyMaterial(cut, env, inl),
  );
  fine.name = 'canopy (the village inlaid)';
  const group = new THREE.Group();
  group.name = 'canopy';
  group.add(mesh, fine);
  return { object: group as THREE.Object3D };
}

/** The canopy's material: the cut's crowns and rasters, and inside the inlay (`inl`) its own, eased in from its edge. */
function canopyMaterial(cut: Cut, env: Env, inl: Inlay | null) {
  const p = positionWorld;
  const uvS = env.slabUv(p.xz);
  const kI = inl ? inlayWeight(inl, p) : null, uvI = inl ? inlayUv(inl, p.xz) : null;
  /** a raster read from the cut's sheet, and inside the inlay from its own, eased in from its edge */
  const both = (a: THREE.Texture, b: THREE.Texture | undefined | null) => (inl && b ? mix(texture(a, uvS), texture(b, uvI!), kI!) : texture(a, uvS));
  const cov = both(cut.cover, inl?.cover);
  const gn = both(groundNormal(cut), inl ? groundNormal(inl) : null).xyz.mul(2).sub(1);
  const groundSlope = gn.xz.div(max(gn.y, 0.2));
  const leafN = env.n(p.xz.mul(1.7));
  // the ground's rise per metre, for the stand's own shade (env.sunDepth, as the standing trees have it)
  const grad = gn.xz.negate().div(max(gn.y, 0.2));
  const hullM = attribute('lift', 'float');
  let albedo: any, n: any, depthIn: any, below: any;
  if (cut.crown) {
    const cn = both(cut.crown.normal, inl?.crown?.normal).xyz.mul(2).sub(1);
    const ck = both(cut.crown.kind, inl?.crown?.kind);
    const crownSlope = cn.xz.div(max(cn.y, 0.3)).mul(0.8);
    // the slope carries the crowns: each takes the low sun on one side. A leaf's own facing breaks it a little.
    const slope = groundSlope.add(crownSlope).add(vec2(leafN.r.sub(0.5), leafN.g.sub(0.5)).mul(0.35));
    n = mix(vec3(slope.x, 1, slope.y).normalize(), vec3(0, 1, 0), 0.18).normalize();
    // dark where a crown falls away to the gap beside it
    // (gently: a hard rim round every crown reads as scales, not trees)
    depthIn = mix(float(0.66), float(1.0), smoothstep(0.35, 0.9, cn.y));
    // each crown its own leaf colour, by kind, by its seed (the same seed the standing tree has, so a crown keeps
    // its colour through the fold) and by height (light.ts, leafNode); a leaf's grain over it
    albedo = leafNode(ck.r, ck.g, p.y, gn.y, p.xz).mul(mix(0.92, 1.06, leafN.b));
    // how far under the stand's top this point of the crowns lies (the crowns' sheet against the hull)
    below = max(hullM.mul(1.05).sub(ck.b.mul(64.0)), 0.0);
  } else {
    // the whole lake: no crowns at this scale; stands of beech and spruce, soft-edged, the tallest leaning spruce
    const tall = texture(cut.light, uvS).g.mul(64.0);
    const cell = env.n(p.xz.mul(0.16));
    const kind = smoothstep(-0.3, 0.3, cov.g.sub(0.5).mul(1.6).add(cell.r.sub(0.5).mul(0.5)).sub(smoothstep(24.0, 36.0, tall).mul(0.3)));
    const slope = groundSlope.add(vec2(leafN.r.sub(0.5), leafN.g.sub(0.5)).mul(0.5));
    n = mix(vec3(slope.x, 1, slope.y).normalize(), vec3(0, 1, 0), 0.3).normalize();
    depthIn = mix(float(0.7), float(1.0), cell.b);
    albedo = leafNode(kind, cell.a, p.y, gn.y, p.xz).mul(mix(0.92, 1.06, leafN.b));
    below = mix(float(0.0), float(5.0), cell.g);
  }
  const mat = new THREE.MeshBasicNodeMaterial();
  // The stand's own shade, as the standing trees have it (trees.ts) but averaged over the crowns seen from above:
  // the tops take the low sun as far down as it gets between them, the gaps not.
  const stand = max(smoothstep(below.sub(4.0), below.add(3.0), env.sunDepth(grad, 7.0)), 0.15);
  const arrived = env.sunlit(p.xz);
  const above = env.foliage(albedo, n, { ao: depthIn, sun: arrived.mul(stand), wrap: 0.5 }).mul(mix(0.82, 1.0, depthIn));
  // Under standing trees this surface is the foliage lower in the canopy, between and behind the crowns that
  // stand out of it: the same crowns' colours, little of the sky and a fleck of the sun on them.
  const inside = env.foliage(albedo, n, { ao: depthIn.mul(0.42), sun: arrived.mul(0.18), sheen: 0.015 }).mul(mix(0.6, 1.0, depthIn));
  mat.colorNode = mix(above, inside, forestRise);
  // (0.86 of the canopy's height from above; under standing trees it lies down near the ground, a skin with no
  // folds of its own to show against the slope: seen from the side the hull's smooth folds are the melted wax)
  mat.positionNode = positionLocal.sub(vec3(0, attribute('lift', 'float').mul(0.8).sub(0.5).mul(forestRise), 0));
  // The hull is the canopy smoothed over nine metres: it spreads a sheet over rock where single trees stand. From
  // above nobody can tell; from the side that sheet is a skin on the cliff. As the trees rise it is let go, first
  // where the survey's own canopy (2 m cells) is thin and at the last everywhere: under standing trees what
  // shows between them is the ground in their shade (createGround), and the rock where they stand on rock.
  const canopyM = both(cut.light, inl?.light).g.mul(64.0);
  const need = mix(float(-2.0), float(70.0), forestRise.mul(forestRise)); // (the sheet holds heights to 64 m)
  mat.opacityNode = smoothstep(need.sub(1.5), need.add(1.5), canopyM).mul(cut.planed ? smoothstep(0.6, 0.2, texture(cut.planed, uvS).r) : float(1));
  mat.alphaTest = 0.5;
  mat.alphaToCoverage = true;
  coverOver(mat);
  return mat;
}
