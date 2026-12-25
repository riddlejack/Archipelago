// Sand to sea island: the road to the lighthouse (the Ma-2210's last kilometre and a half, its hairpins below the
// knoll) as its own mesh, so its edges stay sharp at every distance (it was paint on the ground: extra.png's road
// channel at a metre a texel; `?road=paint` brings that back to compare).
//  - Where: road.json (pipeline/island_sand_to_sea_road.py): the measured centrelines moved onto the asphalt the
//    2024 25 cm orthophoto shows (they lay a metre off it, up to 2.5 m), a point a metre, each with its width there
//    (median 5.5 m: 5.3 on the Ma-2210's climb, 6.6 on the last hairpins, where cars park along it), and the runs
//    with a parapet past an edge. Without that file, meta.json's measured roads at 5.3 m and no parapets.
//  - Graded as a road is built (round six, Jack's October 10 review: uneven width, gaps, a surface sagging into the rocks' shape rather than graded like a road, and things poking through): road.json carries the road as one chain from the cut to
//    the car park, at one width, its centre's height a smooth long section, and the bake has cut and filled the
//    ground to it (pipeline/island_sand_to_sea_road.py). So the asphalt lies on that grade, level across but for a
//    2% camber, and reads no ground: the cross-section is a road's whatever the rock does beside it. Its depth is
//    drawn a little nearer the camera than it is, by a share of the distance (the patches far off are a coarser cut
//    of the same ground; nothing moves on the screen). Each edge hangs a skirt 0.6 m down, so an edge over a fall
//    never shows a gap under the asphalt.
//  - Without a graded road.json (an older bake), seated on the ground as drawn, as before: every vertex the highest
//    of the engine's heightAt a little along the road and inward of it, plus 4 cm, seated again as the windows load.
//  - What it looks like: asphalt, its tone against the cape's lit stone as his photograph 1242 has it. Through the
//    cape's fit and the stone's grade the orthophoto's asphalt (sRGB 142 151 153; 0.181 0.202 0.205 on the albedo
//    sheet) comes out at 0.285 0.265 0.226, 0.8 of the stone beside it (0.364 0.32 0.251): the flight's haze lifts
//    its darks. In 1242 the lit road is 0.59 0.66 0.75 of the lit limestone (linear, by channel; sRGB 158 145 127
//    against 200 174 144), so it is that share of the graded stone: 0.215 0.21 0.188. Patched lighter and darker
//    along its length as the sheet runs (its quartiles are 0.14 and 0.21 about 0.18); a dashed centre line
//    (2.0 m dashes every 7.2 m, measured on the last hairpins' orthophoto: a 7.1 m period, bright runs of 1.9 m) and
//    solid edge lines (his photographs of the hairpins, 1242 and the walk's; too fine for the 25 cm orthophoto),
//    10 cm, worn. Lit as the cape's ground is (its share of the sky, its warm bounce going with the sun).
//  - Parapets: a low wall, 0.6 m over the road and 0.4 m thick, on the drop side where road.json marks one (a pale
//    line just past the edge on the orthophoto, where the ground falls away), pale limestone (1242's parapet is 1.4
//    of the lit stone); they cast shadows.
import * as THREE from 'three/webgpu';
import {
  abs, attribute, cameraPosition, positionWorld, normalWorld, float, floor, fract, fwidth, length, max, min, mix, normalize, positionGeometry, positionLocal, saturate, sin, smoothstep, step, texture, uniform, vec2, vec3,
} from 'three/tsl';
import type { IslandContext } from '../types';
import { capeDaylight } from './cape-ground';
import { LIP_H, RAILS2_ON, createRails2, lipRun, railRun } from './rails2';
import { ROCK2_ON, rock2Wall } from './rock2';

type Runs = [number, number][];
export interface RoadDoc {
  measured?: Record<string, unknown>;
  /** the bake graded the road and cut the ground to it: each point's y is the centre's height on that grade */
  graded?: boolean;
  /** the crown's fall to each edge, metres a metre across */
  camber?: number;
  roads: {
    osmWay?: number; points: [number, number, number, number][]; parapets?: { left: Runs; right: Runs };
    /** the lighthouse's car park the road runs into (lighthouse-plan.json's terrace), its level, and the spans of its
     *  edges the road runs across, [edge, from, to] as fractions along the edge (no wall there: lighthouse.ts) */
    endsIn?: { name: string; level: number; openSpans?: [number, number, number][] };
  }[];
}

/** The spans of the lighthouse's terraces' edges the road runs across, by terrace name (for createLighthouse). */
export const roadOpenings = (doc: RoadDoc | null): Record<string, [number, number, number][]> =>
  Object.fromEntries((doc?.roads ?? []).filter((r) => r.endsIn?.openSpans?.length).map((r) => [r.endsIn!.name, r.endsIn!.openSpans!]));

/** road.json beside the layout's bake, or null where it is not baked */
export const fetchRoadDoc = (dir: string): Promise<RoadDoc | null> =>
  fetch(`${dir}/road.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const triple = (name: string, d: [number, number, number]) => (q.has(name) ? (q.get(name)!.split(',').map(Number) as [number, number, number]) : d);
/** the asphalt (linear albedo; header) */
const ASPHALT = triple('asphalt', [0.215, 0.21, 0.188]);
/** road paint, a little worn */
const PAINT = triple('roadpaint', [0.6, 0.59, 0.55]);
/** the parapets' limestone (the cape's bare stone through its grade, lifted for the whitewashed tops) */
const WALL = triple('roadwall', [0.48, 0.44, 0.36]);
/** the cape's share of the sky's light and its warm bounce (cape-ground.ts, CAPE_SKY and CAPE_BOUNCE) */
const SKY_SHARE = 0.7, BOUNCE: [number, number, number] = [0.1, 0.075, 0.04];
const LIFT = 0.04, SKIRT = 0.6, WALL_H = 0.6, WALL_T = 0.4;
/** on a graded road, the asphalt this far over its grade (the bake holds the ground 5 cm under it) */
const GRADED_LIFT = 0.01;
/** the depth drawn nearer the camera: metres, plus a share of the distance */
const NEAR = [0.03, Number(q.get('roadnear') ?? 0.0012)] as const;
const SHADOW_LIFT = Number(q.get('roadshadow') ?? 0);

interface Line { x: number[]; z: number[]; w: number[]; y: number[]; s: number[]; left: Runs; right: Runs }

const hash = (x: any) => fract(sin(x.mul(12.9898)).mul(43758.5453));
const valueNoise = (x: any) => { const i = floor(x), f = fract(x); return mix(hash(i), hash(i.add(1)), f.mul(f).mul(float(3).sub(f.mul(2)))); };
/** value noise in two dimensions, smoothly interpolated: no cell ever shows as a square */
const noise2 = (x: any, y: any) => {
  const ix = floor(x), iy = floor(y), fx = fract(x), fy = fract(y);
  const h = (a: any, b: any) => hash(a.mul(7.31).add(b.mul(3.17)).add(0.5));
  const sx = fx.mul(fx).mul(float(3).sub(fx.mul(2))), sy = fy.mul(fy).mul(float(3).sub(fy.mul(2)));
  return mix(mix(h(ix, iy), h(ix.add(1), iy), sx), mix(h(ix, iy.add(1)), h(ix.add(1), iy.add(1)), sx), sy);
};

// ---- the aggregate (round six, r6-fin-asphalt): the asphalt's own grain, so that close to it is a road's surface
// and not an even grey plate (his review 5: blurry and dated at every distance).
// A road's surface course here is limestone chippings, 4 to 10 mm, in a dark binder, worn so their tops show: each
// stone its own grey, paler to its worn middle, a few plucked out (dark pits), a sand of fines over all, and at a few
// metres the clumps where the mix ran richer or leaner. His photographs of the hairpins (1242, by day) are 14 cm a
// pixel at the nearest bend: they show the tone, the lines and the parapet's blocks, not the grain, so the grain is a
// road's (no patches or crack-seals: his frames do not show any).
//  - Baked once for the page into a 1024-texel tile of 0.6 m (0.6 mm a texel; asphaltTile), as high-places/
//    cut-faces.ts bakes its clasts (in slices of rows off the frame loop's way): worked out per pixel instead it cost
//    1.9 ms a frame with the road filling the window, and
//    a tile's mipmaps and anisotropic filtering fade it as the pixel's footprint grows, to its exact mean, so far off
//    it is the plain tone and nothing shimmers, while a road seen low keeps its grain across the line of sight.
//  - The stones: a jittered grid of 66 x 66 cells (9 mm), nearest point wins; a stone is its cell short of the seam,
//    cut by a disc of its own radius (0.25 to 0.62 of a cell), so a big stone is angular where the seam cuts it and a
//    small one round; one cell in five holds none, so they stand apart; their outlines broken by the fines. Between
//    them the same again at 4 mm, darker: the chips, in a binder with the sand in it. R the stones, chips and binder
//    as a factor of the tone, their tops worn flat with a narrow dark rim; G the rounding they had (the lanes give a
//    little of it back), B the fines (5.5 mm value noise), A the clumps (4 cm). All periodic in the tile.
//  - Laid twice, turned against each other and at scales 1 and 1.37 (the stones from the first, the fines and clumps
//    from the second), so no repeat lines up; read at the world's own coordinate in tiles (under 1000 anywhere on the
//    island, so a texel's place is good to 0.06 of it; read wrapped with the unwrapped gradients it cost a third
//    more). Every channel's mean is measured on the bake and taken off: zero-mean, so the band's tone far off is as
//    road.ts measured it.
//  - The lanes: the wheel tracks a touch darker and smoother, a faint drip line down each lane's middle, the last half
//    metre to each edge lighter and dustier (the grain half filled); their mean across the width is the old wheel
//    paths'. The paint lies in the grain: its edges as rough as the sand under them, the stones' tops wearing through
//    it, thinner in places along its length. `?roadsurface=plain` the surface as it was; `?roadgrain=` the grain's
//    strength (1 as built).
const SURFACE_R6 = q.get('roadsurface') !== 'plain';
/** the tile: texels a side, metres a side, and cells a side of the stones (9 mm), the chips between them (4 mm), the
 *  fines (5.5 mm) and the clumps (4 cm) */
const TILE = { size: 1024, m: 0.6, stones: 66, chips: 150, fines: 110, clumps: 15 } as const;
/** the stones against the binder: their contrast, of what the bake gives; and `?roadgrain=` over that */
const GRAIN_K = 0.6, GRAIN = Number(q.get('roadgrain') ?? 1);
/** R's code: a factor of the tone less one, stored as (v + 0.6) / 2.4 */
const R_LO = -0.6, R_SPAN = 2.4;
/** how much of the stones' rounding the tyres leave: in the wheel tracks, between them (and the car park), on the
 *  dusty edges (`?roaddome=a,b,c`; 1,1,1 is the domed look before round six's review) */
const DOME = (q.get('roaddome') ?? '0.1,0.3,0.45').split(',').map(Number);
/** the tile's anisotropic filtering (`?roadaniso=`) */
const ANISO = Number(q.get('roadaniso') ?? 4);

interface Tile { tex: THREE.DataTexture; mean: any[]; ms: number; worst: number; done: boolean }
let TILE_TEX: Tile | null = null;
/** The aggregate's tile (made once for the page; header). It starts even (each channel at the mean it is read
 *  against: the plain asphalt) and is baked in slices of rows off the frame loop's way, then sent up whole with its
 *  mipmaps and its channels' measured means: the grain comes in a few frames after the island does. */
function asphaltTile() {
  if (TILE_TEX) return TILE_TEX;
  const { size, stones: n, chips: nk, fines: nf, clumps: nc } = TILE;
  const data = new Uint8Array(size * size * 4);
  const even = [64, 0, 128, 128]; // (R 64: a factor of 0.0024, the tone)
  for (let o = 0; o < size * size; o++) data.set(even, o * 4);
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = ANISO;
  tex.needsUpdate = true;
  const mean = even.map((v) => uniform(v / 255));
  const tile: Tile = { tex, mean, ms: 0, worst: 0, done: false };
  TILE_TEX = tile;

  let seed = 20250405;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  /** a jittered grid of c x c cells: each its point, its grey's draw, its radius, whether it holds a stone */
  const grid = (c: number, r0: number, r1: number, keep: number) => {
    const g = { c, px: new Float32Array(c * c), pz: new Float32Array(c * c), t: new Float32Array(c * c), r: new Float32Array(c * c), has: new Uint8Array(c * c) };
    for (let i = 0; i < c * c; i++) { g.px[i] = 0.1 + 0.8 * rnd(); g.pz[i] = 0.1 + 0.8 * rnd(); g.t[i] = rnd(); g.r[i] = r0 + r1 * rnd(); g.has[i] = rnd() < keep ? 1 : 0; }
    return g;
  };
  const big = grid(n, 0.25, 0.37, 0.8), chip = grid(nk, 0.22, 0.25, 0.6);
  const hf = new Float32Array(nf * nf), hc = new Float32Array(nc * nc);
  for (let i = 0; i < nf * nf; i++) hf[i] = rnd();
  for (let i = 0; i < nc * nc; i++) hc[i] = rnd();
  const ss = (e0: number, e1: number, x: number) => { const k = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return k * k * (3 - 2 * k); };
  /** periodic value noise over `c` cells a side at tile fraction (u, v) */
  const value = (h: Float32Array, c: number, u: number, v: number) => {
    const gx = u * c, gy = v * c, ix = Math.floor(gx), iy = Math.floor(gy);
    let fx = gx - ix, fy = gy - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = ix % c, x1 = (ix + 1) % c, y0 = (iy % c) * c, y1 = ((iy + 1) % c) * c;
    const a = h[y0 + x0] + (h[y0 + x1] - h[y0 + x0]) * fx, b = h[y1 + x0] + (h[y1 + x1] - h[y1 + x0]) * fx;
    return a + (b - a) * fy;
  };
  /** a grid's stone at (gx, gy) in its cells: its mask (its cell short of the seam, cut by its own outline: a square
   *  turned its own way, blended with a disc, so it is angular as a crushed chip is), its grey's draw, how far out
   *  from its middle (0 to 1 at its edge: the dark rim) and how far in (the dome, which the tracks wear flat) */
  const out = { m: 0, t: 0, dome: 0, e: 0 };
  const stoneAt = (g: ReturnType<typeof grid>, gx: number, gy: number) => {
    const c = g.c, cx = Math.floor(gx), cy = Math.floor(gy);
    let d1 = 81, d2 = 81, k = 0, kx = 0, kz = 0;
    for (let dj = -1; dj <= 1; dj++) {
      const j = (((cy + dj) % c) + c) % c;
      for (let di = -1; di <= 1; di++) {
        const i = (((cx + di) % c) + c) % c, qq = j * c + i;
        const dx = cx + di + g.px[qq] - gx, dz = cy + dj + g.pz[qq] - gy;
        const d = dx * dx + dz * dz; // (squared: the order is the same)
        if (d < d1) { d2 = d1; d1 = d; k = qq; kx = dx; kz = dz; } else if (d < d2) d2 = d;
      }
    }
    d1 = Math.sqrt(d1); d2 = Math.sqrt(d2);
    const r = g.r[k], a = g.t[k] * 44, ca = Math.cos(a), sa = Math.sin(a);
    // (the square's half side 1.13 of its distance, so it covers what the disc did)
    const sq = Math.max(Math.abs(kx * ca - kz * sa), Math.abs(kx * sa + kz * ca)) * 1.13, da = d1 + (sq - d1) * 0.6;
    out.m = g.has[k] * ss(0.06, 0.16, d2 - d1) * ss(r + 0.04, r - 0.04, da);
    out.t = g.t[k];
    out.e = Math.min(1, da / r);
    out.dome = 1 - out.e;
    return out;
  };
  const grain = new Float32Array(size * size), relief = new Float32Array(size * size), fin = new Float32Array(size * size), clu = new Float32Array(size * size);
  // baked in slices of 16 rows on idle time, then the bytes in slices of 128 rows, so no one task holds a frame
  let gsum = 0, gmean = 1, row = 0, ms = 0;
  const sum = [0, 0, 0, 0];
  const spent = (t0: number) => { const d = performance.now() - t0; ms += d; tile.worst = Math.max(tile.worst, d); };
  const slice = () => {
    const t0 = performance.now();
    for (const end = Math.min(size, row + 16); row < end; row++) {
      const v = (row + 0.5) / size;
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size, o = row * size + x;
        const f = value(hf, nf, u, v) - 0.5;
        // the big stones (their outlines broken by the fines): each its own grey, most mid, a few pale, one in
        // twenty-five plucked out; between them the chips, darker, in a binder with the sand in it
        // their tops worn flat, a narrow dark rim where each falls away into the binder (R); the dome they had, apart
        // (G), for the lanes to give back a little of where the tyres wear less
        const s = stoneAt(big, u * n + f * 0.3, v * n + f * 0.3);
        const m = s.m, t = s.t, sd = s.dome;
        const base = t < 0.04 ? 0.42 : 0.8 + 0.6 * Math.pow((t - 0.04) / 0.96, 1.4);
        const grey = base * (1 - 0.2 * ss(0.72, 1, s.e));
        const k = stoneAt(chip, u * nk + f * 0.2, v * nk + f * 0.2);
        const chipBase = 0.7 + 0.45 * k.t, chipGrey = chipBase * (1 - 0.14 * ss(0.7, 1, k.e));
        const between = k.m * chipGrey * (1 + 0.2 * f) + (1 - k.m) * 0.48 * (1 + 0.6 * f);
        const g = m * grey * (1 + 0.25 * f) + (1 - m) * between;
        relief[o] = m * base * 0.35 * (sd - 1 / 3) + (1 - m) * k.m * chipBase * 0.2 * (k.dome - 1 / 3);
        grain[o] = g; gsum += g;
        fin[o] = f + 0.5;
        clu[o] = value(hc, nc, u, v);
      }
    }
    spent(t0);
    if (row < size) { later(slice); return; }
    gmean = gsum / (size * size); row = 0;
    later(bytes);
  };
  // every channel's bytes and their mean (R the grain over its own mean, less one)
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  const bytes = () => {
    const t0 = performance.now();
    for (let o = row * size, end = Math.min(size, row + 128) * size; o < end; o++) {
      const r = byte((grain[o] / gmean - 1 - R_LO) / R_SPAN), g = byte(0.5 + relief[o] / gmean), b = byte(fin[o]), a = byte(clu[o]);
      data[o * 4] = r; data[o * 4 + 1] = g; data[o * 4 + 2] = b; data[o * 4 + 3] = a;
      sum[0] += r; sum[1] += g; sum[2] += b; sum[3] += a;
    }
    row = Math.min(size, row + 128);
    spent(t0);
    if (row < size) { later(bytes); return; }
    sum.forEach((v, c) => { mean[c].value = v / (size * size) / 255; });
    tex.needsUpdate = true;
    tile.ms = ms;
    tile.done = true;
  };
  const later = (fn: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 100 }) : setTimeout(fn, 0));
  later(slice);
  return tile;
}

/** `p` turned by `a` radians and counted in cells of `cell` metres */
const cells = (p: any, a: number, cell: number) =>
  vec2(p.x.mul(Math.cos(a)).sub(p.y.mul(Math.sin(a))), p.x.mul(Math.sin(a)).add(p.y.mul(Math.cos(a)))).div(cell);

/** The aggregate at `p` (vec2, metres on the surface): `tone` the albedo's factor less one, `rough` the roughness's
 *  offset, `top` the pale stones' tops (about zero-mean), `fines` the sand less its mean (zero-mean); `tone(dome)` gives
 *  back `dome` of the stones' rounding (zero-mean too, so the tone far off is the same for any) */
function aggregate(p: any) {
  const { tex, mean } = asphaltTile();
  const look = (a: number, scale: number) => texture(tex, cells(p, a, TILE.m / scale));
  // (`?roadlooks=1` reads the tile once, the fines and clumps from the same look: 0.1 ms less, the tile's repeat plainer)
  const A = look(0.61, 1), B = q.get('roadlooks') === '1' ? A : look(2.17, 1.37);
  const grain = A.r.sub(mean[0]).mul(R_SPAN * GRAIN_K * GRAIN);
  const relief = A.g.sub(mean[1]).mul(GRAIN_K * GRAIN);
  const fines = B.b.sub(mean[2]);
  /** the tone with `dome` of the stones' rounding given back (0 worn flat, 1 as they were before round six's review) */
  const tone = (dome: any) => grain.add(relief.mul(dome)).add(fines.mul(0.2)).add(B.a.sub(mean[3]).mul(0.25));
  // the pale stones' tops, where the paint wears through (less about their share of the road)
  const top = saturate(grain.mul(2.5).sub(0.6)).sub(0.08);
  // the stones' flat tops smoother, the binder between them rougher
  const rough = grain.mul(-0.06);
  return { tone, grain, rough, top, fines };
}

/** The road's asphalt on a flat surface in its own metres `p` (vec2): the lighthouse's car park (lighthouse.ts) wears
 *  it, so where the road runs into the car park the two are one asphalt (round six; it was a darker grey of its own,
 *  which read as a second slab beside the road's). Its tone, patches and grain are the road's, unpainted. */
export function asphaltNodes(p: any) {
  const fine = max(max(fwidth(p.x), fwidth(p.y)), float(1e-4));
  const patch = noise2(p.x.div(19), p.y.div(19)).mul(0.6).add(noise2(p.x.div(5.3).add(17), p.y.div(5.3)).mul(0.4));
  if (!SURFACE_R6) {
    const grain = noise2(p.x.div(0.35), p.y.div(0.35)).sub(0.5).mul(smoothstep(0.2, 0.06, fine))
      .add(noise2(p.x.div(0.08).add(31), p.y.div(0.08)).sub(0.5).mul(0.6).mul(smoothstep(0.05, 0.015, fine)));
    const albedo = vec3(...ASPHALT).mul(float(0.85).add(patch.mul(0.34)).add(grain.mul(0.1)));
    return { color: albedo, roughness: float(0.86), ao: float(SKY_SHARE), emissive: albedo.mul(vec3(...BOUNCE)).mul(capeDaylight) };
  }
  const agg = aggregate(p);
  const stain = noise2(p.x.div(0.35), p.y.div(0.35)).sub(0.5).mul(smoothstep(0.2, 0.06, fine));
  const albedo = vec3(...ASPHALT).mul(float(0.85).add(patch.mul(0.34)).add(stain.mul(0.15))).mul(agg.tone(DOME[1]).add(1));
  return { color: albedo, roughness: float(0.86).add(agg.rough), ao: float(SKY_SHARE), emissive: albedo.mul(vec3(...BOUNCE)).mul(capeDaylight) };
}

/** The lines in the slab's metres, from road.json or the bake's measured roads. */
function linesOf(doc: RoadDoc | null, metaRoads: { measured?: boolean; points: [number, number, number][] }[]): Line[] {
  const src = doc?.roads.map((r) => ({ pts: r.points, left: r.parapets?.left ?? [], right: r.parapets?.right ?? [] }))
    ?? metaRoads.filter((r) => r.measured).map((r) => ({ pts: r.points.map(([x, z, y]) => [x, z, 5.3, y] as [number, number, number, number]), left: [] as Runs, right: [] as Runs }));
  // (each step halved on a Catmull-Rom curve through the points, so a hairpin's edge is a curve at 10 m, not a fan of
  // metre-long chords; the parapets' runs are counted on the halved steps)
  return src.filter((r) => r.pts.length >= 2).map((r) => {
    const l: Line = { x: [], z: [], w: [], y: [], s: [], left: r.left.map(([a, b]) => [a * 2, b * 2]), right: r.right.map(([a, b]) => [a * 2, b * 2]) };
    const P = r.pts, n = P.length;
    const push = (x: number, z: number, w: number, y: number) => {
      const i = l.x.length;
      l.s.push(i ? l.s[i - 1] + Math.hypot(x - l.x[i - 1], z - l.z[i - 1]) : 0);
      l.x.push(x); l.z.push(z); l.w.push(w); l.y.push(y);
    };
    for (let i = 0; i < n; i++) {
      push(P[i][0], P[i][1], P[i][2], P[i][3]);
      if (i === n - 1) break;
      const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n - 1, i + 2)];
      const cr = (k: number) => (-a[k] + 9 * b[k] + 9 * c[k] - d[k]) / 16; // the curve at t = 0.5
      push(cr(0), cr(1), (b[2] + c[2]) / 2, (b[3] + c[3]) / 2);
    }
    return l;
  });
}

export function createRoad(o: {
  ctx: IslandContext;
  doc: RoadDoc | null;
  metaRoads: { measured?: boolean; points: [number, number, number][] }[];
  toWorld: (xs: number, zs: number) => [number, number];
}) {
  const { ctx, toWorld } = o;
  const lines = linesOf(o.doc, o.metaRoads);
  const graded = !!o.doc?.graded;
  const camber = o.doc?.camber ?? 0;

  // ---- the stations kept: every 2 m on the straights, every metre where the road turns, and a run's ends
  // Each vertex is kept as where it stands in the slab (x, z), the way inward (for the seat's look along and in), its
  // across offset u (+ left), the station's run s and half width h, and what it is (0 the asphalt, 1 a skirt).
  const V: { x: number; z: number; ix: number; iz: number; tx: number; tz: number; u: number; s: number; h: number; skirt: number; y: number }[] = [];
  const idx: number[] = [];
  const W: { a: number; b: number; c: number; d: number }[] = []; // parapet quads' corners, by vertex record below
  const wallV: { x: number; z: number; ox: number; oz: number; ex: number; ez: number; corner: number; y: number; hgt: number }[] = [];
  for (const l of lines) {
    const n = l.x.length;
    const tan = (i: number) => {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      const dx = l.x[b] - l.x[a], dz = l.z[b] - l.z[a], m = Math.hypot(dx, dz) || 1;
      return [dx / m, dz / m];
    };
    const heading = (i: number) => { const [tx, tz] = tan(i); return Math.atan2(tz, tx); };
    const turn = (a: number, b: number) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
    const edgesOf = (runs: Runs) => runs.flatMap(([a, b]) => [a, b]);
    const must = new Set([0, n - 1, ...edgesOf(l.left), ...edgesOf(l.right)]);
    const kept: number[] = [0];
    for (let i = 1; i < n; i++) {
      const last = kept[kept.length - 1];
      if (must.has(i) || l.s[i] - l.s[last] >= 2 - 1e-6 || Math.abs(turn(heading(last), heading(i))) > (2 * Math.PI) / 180) kept.push(i);
    }
    const base = V.length;
    const per = 5; // skirt, edge, centre, edge, skirt
    const lastWall: Record<number, number> = { 1: -1, [-1]: -1 }; // each side's corners at the station before
    kept.forEach((i, k) => {
      const [tx, tz] = tan(i);
      const nx = -tz, nz = tx; // the left of the way (the slab's x and z turn as east and north do)
      // the bend's radius (from the heading over 2 m either side): the inner edge never folds past the bend's centre
      const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4);
      const k_ = turn(heading(a), heading(b)) / Math.max(1e-3, l.s[b] - l.s[a]);
      const h = l.w[i] / 2, r = Math.abs(k_) > 1e-4 ? 1 / Math.abs(k_) : 1e9;
      const hl = k_ > 0 ? Math.min(h, 0.85 * r) : h, hr = k_ < 0 ? Math.min(h, 0.85 * r) : h;
      for (const [u, skirt] of [[-hr - 0.03, 1], [-hr, 0], [0, 0], [hl, 0], [hl + 0.03, 1]] as [number, number][]) {
        // (graded: the surface's height here, the crown falling `camber` to the edge; the skirt hangs from the edge)
        const y = l.y[i] - camber * Math.min(Math.abs(u), u >= 0 ? hl : hr);
        V.push({ x: l.x[i] + nx * u, z: l.z[i] + nz * u, ix: -Math.sign(u) * nx, iz: -Math.sign(u) * nz, tx, tz, u, s: l.s[i], h: u >= 0 ? hl : hr, skirt, y });
      }
      if (k) {
        const p = base + (k - 1) * per, c = base + k * per;
        // asphalt (edge-centre-edge) and the two skirts, each quad wound to face up / out
        for (const j of [1, 2]) idx.push(p + j, c + j, p + j + 1, p + j + 1, c + j, c + j + 1);
        idx.push(p, c, p + 1, p + 1, c, c + 1);
        idx.push(p + 3, c + 3, p + 4, p + 4, c + 3, c + 4);
      }
      // parapets: a wall's section at this station on each side it stands (inner foot, inner top, outer top, outer foot)
      for (const [side, runs, hh] of [[1, l.left, hl], [-1, l.right, hr]] as [number, Runs, number][]) {
        const run = runs.findIndex(([a_, b_]) => i >= a_ && i <= b_);
        if (run < 0) { lastWall[side] = -1; continue; }
        // (?trails2=1: in his frame the hairpins' parapets are guard rails, and the retaining wall's a low lip, rails2.ts)
        const keep = RAILS2_ON ? railRun(side, runs[run][0] / 2, runs[run][1] / 2) : 'wall';
        // (with ?rock2=1 the retaining wall stands whole, cap and all: rock2-wall.ts)
        if (keep === 'none' || (ROCK2_ON && lipRun(side, runs[run][0] / 2, runs[run][1] / 2))) { lastWall[side] = -1; continue; }
        const ex = l.x[i] + nx * side * hh, ez = l.z[i] + nz * side * hh;
        for (let corner = 0; corner < 4; corner++) {
          const out = corner < 2 ? 0.02 : 0.02 + WALL_T;
          wallV.push({ x: ex + nx * side * out, z: ez + nz * side * out, ox: nx * side, oz: nz * side, ex, ez, corner, y: l.y[i] - camber * hh, hgt: keep === 'lip' ? LIP_H : WALL_H });
        }
        const c = wallV.length - 4, p = lastWall[side];
        const prevKept = kept[k - 1];
        lastWall[side] = c;
        if (k && p >= 0 && prevKept >= runs[run][0]) {
          // three faces: inner (0-1), top (1-2), outer (2-3); W holds quads by their four corners
          for (let f = 0; f < 3; f++) W.push(side > 0 ? { a: p + f, b: c + f, c: c + f + 1, d: p + f + 1 } : { a: p + f, b: p + f + 1, c: c + f + 1, d: c + f });
        }
      }
    });
  }

  // ---- the asphalt's geometry
  const pos = new Float32Array(V.length * 3);
  const roadAttr = new Float32Array(V.length * 3);
  V.forEach((v, i) => { roadAttr.set([v.u, v.s, v.h], i * 3); });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('road', new THREE.BufferAttribute(roadAttr, 3));
  geo.setIndex(idx);

  // ---- the parapets' geometry: flat faces, non-indexed (each quad two triangles of its own)
  const wallPos = new Float32Array(W.length * 6 * 3);
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.BufferAttribute(wallPos, 3));

  /** the ground as drawn under (x, z) in the slab, the highest of a few looks along and inward */
  const ground = (x: number, z: number, tx: number, tz: number, ix: number, iz: number) => {
    let y = -Infinity;
    // (an edge looks a metre either way along it: where a cut bank stands at the edge, its 0.5 m ground between two
    // stations must not rise through the asphalt's straight edge)
    const along = ix || iz ? [0, 0.5, -0.5, 1, -1] : [0, 0.5, -0.5];
    for (const [a, b] of along.flatMap((a) => [[a, 0], [a, 0.6]])) {
      const [wx, wz] = toWorld(x + tx * a + ix * b, z + tz * a + iz * b);
      y = Math.max(y, ctx.heightAt(wx, wz));
    }
    return y;
  };
  /** front faces up and out whichever way the layout lies on the engine's slab (its world may mirror the slab's) */
  let flipped = false;
  const seat = () => {
    V.forEach((v, i) => {
      const [wx, wz] = toWorld(v.x, v.z);
      const g = graded ? v.y + GRADED_LIFT - LIFT
        : v.skirt ? ground(v.x + v.ix * 0.03, v.z + v.iz * 0.03, v.tx, v.tz, v.ix, v.iz) : ground(v.x, v.z, v.tx, v.tz, v.ix, v.iz);
      pos[i * 3] = wx; pos[i * 3 + 1] = g + LIFT - (v.skirt ? SKIRT : 0); pos[i * 3 + 2] = wz;
    });
    geo.attributes.position.needsUpdate = true;
    if (!flipped) {
      // (a mirrored layout winds every face the other way: turned once, here, by the first seat's normals)
      flipped = true;
      geo.computeVertexNormals();
      const ny = geo.attributes.normal.array as Float32Array;
      let up = 0;
      for (let i = 1; i < ny.length; i += 3) up += ny[i];
      if (up < 0) {
        const ix = geo.index!.array as Uint32Array | Uint16Array;
        for (let t = 0; t < ix.length; t += 3) { const a = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = a; }
        geo.index!.needsUpdate = true;
        for (const f of W) { const b = f.b; f.b = f.d; f.d = b; }
      }
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    // the walls stand on the asphalt's edge as seated (their own look at it), their outer face down past the ground
    const corner = wallV.map((c) => {
      const e = graded ? c.y + GRADED_LIFT : ground(c.ex, c.ez, 0, 0, -c.ox, -c.oz) + LIFT;
      const [wx, wz] = toWorld(c.x, c.z);
      const foot = Math.min(e, ctx.heightAt(wx, wz)) - 0.3;
      return [wx, c.corner === 0 ? e - 0.3 : c.corner === 3 ? Math.min(foot, e - 0.3) : e + c.hgt, wz];
    });
    W.forEach((f, k) => {
      const [a, b, c, d] = [corner[f.a], corner[f.b], corner[f.c], corner[f.d]];
      wallPos.set([...a, ...b, ...c, ...a, ...c, ...d], k * 18);
    });
    wallGeo.attributes.position.needsUpdate = true;
    wallGeo.computeVertexNormals();
    wallGeo.computeBoundingSphere();
  };
  seat();

  // ---- the asphalt's material
  const r = attribute('road', 'vec3'); // u across (+ left), s along, h the half width on that side
  const u = r.x, s = r.y, h = r.z;
  // a painted line's share of the pixel: its band [-half, half] against the pixel's own reach `aa` (a box filter)
  const cover = (d: any, half: number, aa: any) => saturate(min(d.add(aa.mul(0.5)), float(half)).sub(max(d.sub(aa.mul(0.5)), float(-half))).div(aa));
  const aaU = max(fwidth(u), float(1e-4)), aaS = max(fwidth(s), float(1e-4));
  /** the asphalt's material: as built (`r6`) or as it was (`?roadsurface=plain`; `=both` makes both, the mesh's
   *  userData.surfaces, for timing one against the other on one page) */
  const surface = (r6: boolean) => {
    // (the aggregate in the world's metres, as the mesh was laid: the depth's pull toward the camera below must not
    // slide it; the world's group is at the origin. Not in the road's own u and s: those squeeze a hairpin's inner side)
    const agg = r6 ? aggregate(positionGeometry.xz) : null;
    // the paint's edges as rough as the sand under them (2.5 mm either way at most; far off the tile's mean, none)
    const bite = agg ? agg.fines.mul(0.005) : float(0);
    const edgeLine = cover(abs(u).sub(h.sub(0.2)).add(bite), 0.05, aaU);
    const dashPhase = fract(s.div(7.2)).mul(7.2).add(bite); // dash over [0, 2)
    const dash = cover(dashPhase.sub(1.0), 1.0, aaS).add(cover(dashPhase.sub(8.2), 1.0, aaS)); // (and the next period's, for the wrap)
    const centreLine = cover(u.add(bite), 0.05, aaU).mul(saturate(dash));
    // the asphalt's own variation: patches along its length (the albedo sheet's quartiles, 0.14 to 0.21 about 0.18),
    // the wheel paths a little lighter, and a fine grain faded out before it would shimmer
    const patch = valueNoise(s.div(19)).mul(0.6).add(valueNoise(s.div(5.3).add(17)).mul(0.4));
    const lane = abs(abs(u).sub(h.mul(0.5)));
    const fine = max(aaU, aaS);
    const stain = noise2(s.div(0.35), u.div(0.35)).sub(0.5).mul(smoothstep(0.2, 0.06, fine));
    let tone: any, paint: any, rough: any, paintTone: any = float(1);
    const inside = smoothstep(0.02, -0.02, abs(u).sub(h));
    if (!agg) {
      const wheel = smoothstep(0.9, 0.5, abs(lane.sub(0.85)));
      const grain = stain.add(noise2(s.div(0.08).add(31), u.div(0.08)).sub(0.5).mul(0.6).mul(smoothstep(0.05, 0.015, fine)));
      tone = float(0.82).add(patch.mul(0.34)).add(wheel.mul(0.06)).add(grain.mul(0.1));
      paint = saturate(edgeLine.add(centreLine)).mul(0.85).mul(inside);
      rough = float(0.86);
    } else {
      // the lanes (a side 2.75 m: the tracks soft bands 0.2 to 1 m wide about 0.8 m either side of the lane's middle,
      // 44% of the width; the edge's last half metre 13%; the drip line 13%), only a touch, or a hairpin wears rings:
      // their mean across the width is the old wheel paths' (0.0534), the roughness's is 0.86's
      const wheel = smoothstep(0.5, 0.1, abs(lane.sub(0.8)));
      const edge = smoothstep(h.sub(0.6), h.sub(0.12), abs(u));
      const drip = smoothstep(0.3, 0.05, lane);
      const lanes = float(0.0564).sub(wheel.mul(0.025)).add(edge.mul(0.07)).sub(drip.mul(0.01));
      // the dust at the edges half fills the grain; the skirts (|u| past h) have none: a skirt is upright, and the
      // grain is laid by the world's x and z, which hardly change down it (it drew stones a hand across there)
      // the stones worn flattest in the wheel tracks, a little of their rounding left between them and more on the
      // dusty edges, where few tyres run
      const dome = mix(mix(float(DOME[1]), float(DOME[0]), wheel), float(DOME[2]), edge);
      const grain = agg.tone(dome).mul(float(1).sub(edge.mul(0.45))).mul(step(abs(u).sub(h), 0.0005));
      tone = float(0.82).add(patch.mul(0.34)).add(lanes).add(stain.mul(0.15)).mul(grain.add(1));
      // (and the flats polished in the tracks: the shine is on the stones' worn tops)
      rough = float(0.86).add(agg.rough.mul(step(abs(u).sub(h), 0.0005))).add(float(0.0079).sub(wheel.mul(0.03)).add(edge.mul(0.04)))
        .sub(saturate(agg.grain.mul(3)).mul(wheel).mul(0.04));
      // worn: the chippings' tops through it, thinner in places along its length (zero-mean, so far off it is 0.85)
      const wear = agg.top.mul(-0.6).add(stain.mul(0.5));
      paint = saturate(edgeLine.add(centreLine)).mul(saturate(float(0.85).add(wear))).mul(inside);
      paintTone = agg.fines.mul(0.25).add(1);
    }
    const albedo = mix(vec3(...ASPHALT).mul(tone), vec3(...PAINT).mul(paintTone), paint);
    const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.FrontSide });
    mat.colorNode = albedo;
    mat.roughnessNode = mix(rough, float(0.62), paint);
    mat.metalness = 0;
    mat.aoNode = float(SKY_SHARE);
    mat.emissiveNode = albedo.mul(vec3(...BOUNCE)).mul(capeDaylight);
    // (the sun's map holds the ground at its 2 m level, cdlod.ts; `?roadshadow=` metres reads it from above the road,
    // for looking: at 0 and 0.3 the hairpin below the knoll showed no difference, so it reads it as the ground does)
    mat.receivedShadowPositionNode = positionWorld.add(normalWorld.mul(SHADOW_LIFT));
    // drawn a little nearer than it stands: along the ray to the camera, so nothing moves on the screen (the world's
    // group is at the origin: local is world)
    const toCam = cameraPosition.sub(positionLocal);
    mat.positionNode = positionLocal.add(normalize(toCam).mul(float(NEAR[0]).add(length(toCam).mul(NEAR[1]))));
    return mat;
  };
  const mat = surface(SURFACE_R6);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sand to sea road';
  mesh.receiveShadow = true;
  mesh.castShadow = false; // (a sheet on the ground: the ground casts its shadow already)
  mesh.renderOrder = ctx.order.ground;
  if (q.get('roadsurface') === 'both') mesh.userData.surfaces = { r6: mat, plain: surface(false) };
  mesh.userData.asphaltTile = () => TILE_TEX && { ms: TILE_TEX.ms, worst: TILE_TEX.worst, done: TILE_TEX.done }; // (the bake's time, for the checks)

  const wallMat = new THREE.MeshStandardNodeMaterial({ side: THREE.FrontSide });
  // (?rock2=1: by night as the stone round it, rock2.ts: their outer faces went navy, a hard-ended dark bar along the lit road)
  wallMat.colorNode = ROCK2_ON ? vec3(...WALL).mul(rock2Wall()) : vec3(...WALL);
  wallMat.roughness = 0.9;
  wallMat.aoNode = float(SKY_SHARE);
  wallMat.emissiveNode = vec3(...WALL).mul(vec3(...BOUNCE)).mul(capeDaylight);
  const walls = new THREE.Mesh(wallGeo, wallMat);
  walls.name = 'sand to sea road parapets';
  walls.castShadow = walls.receiveShadow = true;
  walls.renderOrder = ctx.order.ground;

  const group = new THREE.Group();
  group.name = 'sand to sea road';
  group.add(mesh);
  if (W.length) group.add(walls);
  if (RAILS2_ON && graded && lines[0]) { const r2 = createRails2({ ctx, line: lines[0], camber, toWorld }); if (r2) group.add(r2); }

  // seated again when the engine's loaded windows change (the 0.5 m window comes and goes with the camera)
  let key = '';
  const keyOf = () => (ctx.heightfield?.windows ?? []).map((w) => w.name).join('|');
  key = keyOf();
  ctx.onFrame(() => {
    const k = keyOf();
    if (k === key) return;
    key = k;
    seat();
    ctx.shadows.invalidate();
    ctx.requestFrame();
  });

  /** the descent's light trails' lines (descent-seam.ts): the road's own centre in world metres, on its grade (or, from
   *  an older bake, at the mapped line's heights, as meta.json's roads were handed over before) */
  const trails = lines.map((l) => l.x.map((x, i) => {
    const [wx, wz] = toWorld(x, l.z[i]);
    return [wx, l.y[i], wz] as [number, number, number];
  }));
  return {
    group, trails, seat,
    stats: { triangles: idx.length / 3 + W.length * 2, vertices: V.length + W.length * 6, parapetQuads: W.length, graded, asphaltTile: () => TILE_TEX && { ms: TILE_TEX.ms, worst: TILE_TEX.worst, done: TILE_TEX.done } },
  };
}
