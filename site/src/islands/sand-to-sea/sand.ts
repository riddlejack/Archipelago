// Sand to sea island: the dune sand. A node material (three.js TSL, so it runs on WebGPU and on the WebGL2 fallback).
// The bar is Jack's own dune photographs (DSC_5106, DSC_5107; sand he finds dreamlike).
//
// The sand is his. Its ripples, their wander and forks, and the grain between them come from two patches of real
// ground in DSC_5107 and DSC_5106, seen straight down at their true size (10.24 x 2.56 m each, 5 mm a texel;
// pipeline/island_sand_to_sea_exemplar.py): the shading split from the albedo, the ripples' height recovered from the
// light across them under the photograph's own sun, and the photograph's light thrown away, so the island's sun
// lights them. They are laid by example, never as a plate: a triangle grid over the ground, and at each of its
// vertices a random patch, a random place in it and a small random turn about the wind, blended across each triangle
// so the variance holds (Heitz and Neyret 2018, without the histogram lookup). Nothing is mirrored and nothing
// repeats: each vertex reads its own stretch of his sand. Each patch is turned so its ripples' lee faces the
// recorded wind (from 219 degrees at 16:43).
// With distance his ripples (17 cm) fall under a pixel and fade out by the pixel's footprint; the same sand read five
// times larger stands in for them from further off (granule ripples, the coarse ridges of an interdune; an invented
// size, `?forms=0` takes it out). Paler sand on the windward backs and crests, redder in the lees and hollows; none
// of the ripples on a slip face; the room's streamers (threads of saltating sand) racing over the near ripples.
//
// Every slow noise here (the swells, where the ripples stand, the streaks, the streamers and the gusts) is read from
// one grown tile (noise.png, pipeline/island_sand_to_sea_noise.py), not computed.
import * as THREE from 'three/webgpu';
import {
  Fn, If, cameraPosition, cos, dFdx, dFdy, dot, exp, float, floor, fract, length, max, min, mix,
  normalWorld, normalize, positionWorld, pow, property, saturate, sin, smoothstep, sqrt, step, texture,
  transformNormalToView, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { ANISO, pixelFoot } from '../footprint';

export const SAND = {
  /** linear albedo of the lit sand; with the lab's sun and tone curve it lands on the photographs' lit face */
  albedo: [0.84, 0.395, 0.083] as [number, number, number],
  /** ripples in one tile of ripples.png (the grown tile the worm's sand still reads) */
  wavesPerTile: 26,
  /** ripple spacing in metres: his (DSC_5106 and DSC_5107, 15 to 20 cm crest to crest; the exemplars are scaled to 17),
   * then the same sand read five times larger, standing in for it from further off */
  wavelengths: [0.17, 0.85] as [number, number],
};

const ROOT = `${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/sand-to-sea`;
/**
 * The exemplar sheet (exemplar-sand.json, copied here: bake again and copy again). Two patches stacked, each `cols` x
 * `rows` texels: R, G the relief's slope along columns and rows; B its height; A the albedo's log; all centred on 0.5.
 * `downwind` is each patch's downwind direction in (column, row), which on the ground is (x, z) seen from above.
 */
export const EXEMPLAR = {
  url: `${ROOT}/exemplar-sand.webp`,
  cols: 2048,
  rows: 512,
  patches: 2,
  metresPerTexel: 0.005,
  slopeRange: 0.2578,
  heightRange: 0.01096,
  albedoRange: 0.1742,
  downwind: [[0.6391, 0.7691], [0.8244, 0.566]] as [number, number][],
  /** the share of vertices that read DSC_5107's patch (the sharper: 117 to 154 source px a metre, against 68 to 91) */
  firstShare: 0.62,
};

let exemplarTexture: THREE.Texture | null = null;
let exemplarReady: Promise<void> | null = null;
/** 1 once the sheet is on the GPU. Until then three binds a black default, whose decoded slopes and heights are not
 * nothing, so the taps are skipped: the sand is plain for those frames. One uniform for every material that reads it. */
const exemplarOn = uniform(0);
/**
 * The exemplar sheet as a texture, fetched once for the page. It is handed out at once and filled when the file has
 * come (three draws a default texture until then; the sand is plain for those frames, never black). Alpha is data, so
 * it is decoded without premultiplying.
 */
export function sandExemplar(): THREE.Texture {
  if (exemplarTexture) return exemplarTexture;
  const t = new THREE.Texture();
  t.colorSpace = THREE.NoColorSpace;
  t.flipY = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; // (each vertex's reach stays inside its patch)
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = ANISO; // (8 under ?fp=old: footprint.ts)
  exemplarTexture = t;
  exemplarReady = fetch(EXEMPLAR.url)
    .then((r) => {
      if (!r.ok) throw new Error(`${EXEMPLAR.url} answered ${r.status}`);
      return r.blob();
    })
    .then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
    .then((bitmap) => {
      t.image = bitmap;
      t.needsUpdate = true;
      exemplarOn.value = 1;
    })
    .catch((e) => console.warn(`sand to sea: the sand's exemplar is not baked (${e?.message ?? e}); the ripples are left out`));
  (globalThis as any).__sandExemplarReady = exemplarReady;
  return t;
}

/** Which way the ripples lie at each point (ripple-dir.png, pipeline/island_sand_to_sea_ripple_dir.py): the record's wind
 * steered by the dunes. `on` is 1 once the sheet is on the GPU (until then the record's wind is used). */
export interface RippleDirections {
  texture: THREE.Texture;
  on: ReturnType<typeof uniform>;
  /** resolves when the sheet is on its texture (or has failed) */
  ready?: Promise<void>;
  /** the sheet's uv at a point of the ground given as a world (x, z) node */
  uv: (xz: any) => any;
}
const rippleSheets = new Map<string, { texture: THREE.Texture; on: ReturnType<typeof uniform>; ready: Promise<void> }>();
/**
 * The sheet of ripple directions at `url`, fetched once for the page and handed out at once (filled when it has come;
 * a missing sheet leaves the record's wind). Data, read without colour conversion or flipping: image row 0 is the
 * first row read.
 */
export function rippleDirectionSheet(url: string): { texture: THREE.Texture; on: ReturnType<typeof uniform>; ready: Promise<void> } {
  const had = rippleSheets.get(url);
  if (had) return had;
  const t = new THREE.Texture();
  t.colorSpace = THREE.NoColorSpace;
  t.flipY = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  const on = uniform(0);
  const ready = fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`${url} answered ${r.status}`);
      return r.blob();
    })
    .then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
    .then((bitmap) => {
      t.image = bitmap;
      t.needsUpdate = true;
      on.value = 1;
    })
    .catch((e) => console.warn(`sand to sea: the ripples' directions are not baked (${e?.message ?? e}); they follow the record's wind`));
  const out = { texture: t, on, ready };
  rippleSheets.set(url, out);
  return out;
}

/** Lattice cells across noise.png (the script's default; eight texels a cell). */
export const NOISE_CELLS = 64;

/**
 * The ground's noises, read from the grown tile. `at(u, v)` takes a point in lattice cells (what mx_noise_float took)
 * and gives four independent noises about zero, each with that function's spread (standard deviation 0.27), so one
 * tap serves a use that wants two or four. A feature d metres long is u = metres / d; the tile then repeats every
 * 64 d, which for all but the finest detail is wider than the ground it lies on. `ou`, `ov` start a use somewhere
 * else on the tile (in tiles), so no two uses show one pattern.
 * The tile is read at its full size whatever the distance, as the computed noise was (a noise finer than a pixel
 * stays a grain, it is not averaged away: the scrub's mats keep their ragged edge from across the slab), so it has
 * no smaller copies, and a tap may sit anywhere: after a step from bed to bed, or in the veil's vertex stage.
 */
export function noiseTaps(tile: THREE.Texture) {
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.colorSpace = THREE.NoColorSpace;
  tile.flipY = false;
  tile.generateMipmaps = false;
  tile.minFilter = tile.magFilter = THREE.LinearFilter;
  tile.needsUpdate = true;
  const at = (u: any, v: any, ou = 0, ov = 0): any =>
    texture(tile, vec2(u, v).div(NOISE_CELLS).add(vec2(ou, ov))).level(0).mul(2).sub(1);
  /**
   * A noise of all three axes from the flat tile: `across` metres a cell on the map, `up` metres a cell in height.
   * The map's pattern turns over with height (the four channels in turn), so a cliff, which has no width on the
   * map, still changes down its face, and a slope is not combed along its fall. It comes round again every four
   * cells of height, which a ground that is one sheet can never show.
   */
  const solid = (p: any, across: number, up: number, ou = 0, ov = 0): any =>
    turning(at(p.x.div(across), p.z.div(across), ou, ov), p.y.div(up));
  return { at, solid };
}

/**
 * A noise that changes where it stands (what a walk along the computed noise's third axis did): the tap's four
 * channels taken in turn, each giving way to the next over one unit of `c`, with weights whose squares sum to one,
 * so the spread holds while the pattern turns over.
 */
export function turning(tap: any, c: any) {
  const away = fract(c.sub(vec4(0, 1, 2, 3)).mul(0.25).add(0.5)).mul(4).sub(2); // each channel's distance from its turn, -2..2
  return dot(tap, max(cos(away.mul(Math.PI / 2)), 0));
}

/**
 * The gusts: fronts some 260 m deep and 170 m wide that travel down the wind at the record's speed and slowly change.
 * A noise about zero. The sand's streamers and the veil off the crests (dust.ts) both read it, so a brink streams
 * while the streamers under it run.
 */
export function gustNoise(noise: ReturnType<typeof noiseTaps>, along: any, across: any, time: any, windMs: any) {
  return turning(noise.at(along.sub(time.mul(windMs)).div(260), across.div(170), 0.47, 0.23), time.mul(0.02));
}

/**
 * One tap of a tile, taken only where `counts` is above nothing; elsewhere the tile is not read and the tap is `idle`.
 * A tap whose weight is nothing costs as much as any other, and the dearest are ones nobody sees: a side of the
 * stone that a flat ground does not face is read edge-on, at the sampler's full anisotropy. A shader may not measure
 * a pixel's reach inside a branch, so the tap is handed it: `dx` and `dy`, how far `uv` moves over one pixel across
 * and one down. The filtering is then an ordinary tap's.
 * Two things about the reach, both found by drawing a frame with every tap taken and one with the branches and
 * taking the difference (they must agree to a level in 255):
 *  - Derive it from the ground's own reach (dFdx and dFdy of the world position, which the weights use as well),
 *    never from dFdx(uv) of a point nothing else measures. A measure used only inside the branch is moved inside it
 *    by the GPU's compiler, where it is wrong beside any pixel that does not take the branch.
 *  - It and the point are set down by assignment before the branch, not left to `toVar` for the shader's writer to
 *    place. Two taps may share them, and what is first worked out inside one tap's branch is not there for the other
 *    when the first is not taken: the stone's scrub came out wrong wherever its middle tone was skipped.
 */
export function tapWhere(t: THREE.Texture, uv: any, dx: any, dy: any, counts: any, idle: [number, number, number, number]): any {
  return Fn(() => {
    const at = property('vec2'), gx = property('vec2'), gy = property('vec2'), out = property('vec4');
    at.assign(uv);
    gx.assign(dx);
    gy.assign(dy);
    out.assign(vec4(...idle));
    If(counts.greaterThan(0), () => {
      out.assign(texture(t, at).grad(gx, gy));
    });
    return out;
  })();
}

export interface SandOptions {
  /** ripples.png: the grown tile (no longer read here; the worm's sand passes it on) */
  ripples?: THREE.Texture;
  /** noise.png: four independent noises (see noiseTaps) */
  noise: THREE.Texture;
  /** unit vector on the ground (x, z) the wind blows towards */
  windTo: [number, number];
  /** unit vector to the sun, world space (for the grains that flash) */
  sunDir: [number, number, number];
  /** the modelled wind's speed at 10 m, metres a second */
  windMs?: number;
  /** a world-space normal node to use instead of the mesh's own (a baked normal map with crisper crests) */
  macroNormal?: any;
  /** 0..1 how much of this ground is sand to the eye (left out: all of it); where it is 0 the ripples are not read */
  shows?: any;
  /** which way the ripples lie at each point (left out: the record's wind everywhere) */
  rippleDir?: RippleDirections;
  /** false: his exemplar is not fetched and its taps are left out (a slab with no sand: the cape alone) */
  exemplar?: boolean;
}

/** A small hash of a lattice point (Dave Hoskins' hash44 without sine): four numbers in 0..1. */
function hash4(v: any) {
  let p4: any = fract(vec4(v.x, v.y, v.x, v.y).mul(vec4(0.1031, 0.103, 0.0973, 0.1099)));
  p4 = p4.add(dot(p4, p4.wzxy.add(33.33)));
  return fract(p4.xxyz.add(p4.yzzw).mul(p4.zywx));
}

/**
 * His sand at one size, laid by example. `scale` multiplies the exemplar's metres (1 is true size). `edge` is the
 * triangle grid's edge in metres at true size: each vertex's reach is one edge round it, which must stay inside a
 * patch (2.56 m tall), so the edge is under 1.1 m. Returns the slope of the relief in the world (x, z), its height
 * (metres) and the albedo's log, each blended over the triangle's three vertices so their spread holds.
 */
function byExample(tex: THREE.Texture, p: any, reachX: any, reachY: any, windTo: [number, number], scale: number, edge: number,
  counts: any, seed: number, dirs?: RippleDirections, bend?: any) {
  const E = EXEMPLAR;
  const texel = E.metresPerTexel * scale;
  const L = edge * scale;
  const windAngle = Math.atan2(windTo[1], windTo[0]);
  const along0 = Math.atan2(E.downwind[0][1], E.downwind[0][0]);
  const along1 = Math.atan2(E.downwind[1][1], E.downwind[1][0]);
  const turn0 = along0 - windAngle;
  const turn1 = along1 - windAngle;
  const reach = edge / E.metresPerTexel; // a vertex's reach, texels
  const margin = reach * 1.08 + 12;
  const atlas = vec2(E.cols, E.rows * E.patches);
  // All of it is behind one branch: where this size is not seen (most of the island from the orbit) none of the grid,
  // the turns or the taps is worked out. What it reads is set down before the branch, and it measures nothing in it
  // (the pixel's reach is handed in), so it is the same on either side of the branch's edge.
  const out = Fn(() => {
    const pxz = property('vec2'), rx = property('vec2'), ry = property('vec2'), k = property('float'), bd = property('float');
    const slope = property('vec2'), height = property('float'), albedo = property('float');
    pxz.assign(vec2(p.x, p.z));
    rx.assign(vec2(reachX.x, reachX.z));
    ry.assign(vec2(reachY.x, reachY.z));
    k.assign(counts);
    bd.assign(bend ?? float(0));
    slope.assign(vec2(0, 0));
    height.assign(0);
    albedo.assign(0);
    If(k.greaterThan(0), () => {
      // the triangle grid: the plane skewed so equilateral triangles of edge L are unit cells cut on a diagonal
      const g = pxz.div(L);
      const sk = vec2(g.x.sub(g.y.mul(0.57735027)), g.y.mul(1.15470054));
      const base = floor(sk);
      const f = fract(sk);
      const z = float(1).sub(f.x).sub(f.y);
      const up = step(0, z); // 1 in the lower triangle of the cell, 0 in the upper (arithmetic, no branch)
      const w = [mix(z.negate(), z, up), mix(float(1).sub(f.y), f.y, up), mix(float(1).sub(f.x), f.x, up)];
      const ids = [
        base.add(mix(vec2(1, 1), vec2(0, 0), up)),
        base.add(mix(vec2(1, 0), vec2(0, 1), up)),
        base.add(mix(vec2(0, 1), vec2(1, 0), up)),
      ];
      // sharpened weights: most of the ground is one vertex's sand whole, with short blends between; a vertex with
      // under three hundredths of the blend is not read
      const sharp = w.map((x) => pow(x.max(0), 3));
      const sum = sharp[0].add(sharp[1]).add(sharp[2]).max(1e-6);
      const wn = sharp.map((x) => x.div(sum));
      const norm = sqrt(wn[0].mul(wn[0]).add(wn[1].mul(wn[1])).add(wn[2].mul(wn[2]))).max(1e-4);
      let sl: any = vec2(0, 0), ht: any = float(0), al: any = float(0);
      for (let i = 0; i < 3; i++) {
        const h = hash4(ids[i].add(seed));
        const second = step(E.firstShare, h.x); // 0: DSC_5107's patch, 1: DSC_5106's
        // the vertex in the world, and where its sand comes from in the patch (texels)
        const vg = vec2(ids[i].x.add(ids[i].y.mul(0.5)), ids[i].y.mul(0.8660254)).mul(L);
        let c: any, s: any;
        if (dirs) {
          // the patch turned so its lee faces the wind at this vertex, as the dunes steer it (the sheet's direction,
          // read at the vertex, so each vertex's sand is one straight stretch of his and the turn bends across the
          // grid), and up to 7 degrees either way: the turn from the world to the patch is its own downwind angle
          // (with the jitter) less the wind's, as a cosine and a sine
          const dv = texture(dirs.texture, dirs.uv(vg)).level(0).xy.mul(2).sub(1);
          const d = normalize(mix(vec2(windTo[0], windTo[1]), dv, dirs.on));
          const pa = mix(float(along0), float(along1), second).add(h.y.sub(0.5).mul(2 * 0.12)).add(bd);
          const cp = cos(pa), sp = sin(pa);
          c = cp.mul(d.x).add(sp.mul(d.y));
          s = sp.mul(d.x).sub(cp.mul(d.y));
        } else {
          const theta = mix(float(turn0), float(turn1), second).add(h.y.sub(0.5).mul(2 * 0.12)).add(bd); // and up to 7 degrees either way
          c = cos(theta);
          s = sin(theta);
        }
        const rot = (v: any) => vec2(c.mul(v.x).sub(s.mul(v.y)), s.mul(v.x).add(c.mul(v.y)));
        const centre = vec2(mix(float(margin), float(E.cols - margin), h.z), mix(float(margin), float(E.rows - margin), h.w));
        const local = rot(pxz.sub(vg)).div(texel).add(centre);
        const uv = vec2(local.x, local.y.add(second.mul(E.rows))).div(atlas);
        const t = tapWhere(tex, uv, rot(rx).div(texel).div(atlas), rot(ry).div(texel).div(atlas), wn[i].sub(0.03), [0.5, 0.5, 0.5, 0.5]);
        const sp = t.xy.sub(0.5).mul(2 * E.slopeRange);
        // back to the world: the transpose of the turn
        sl = sl.add(vec2(c.mul(sp.x).add(s.mul(sp.y)), s.negate().mul(sp.x).add(c.mul(sp.y))).mul(wn[i]));
        ht = ht.add(t.z.sub(0.5).mul(2 * E.heightRange * scale).mul(wn[i]));
        al = al.add(t.w.sub(0.5).mul(2 * E.albedoRange).mul(wn[i]));
      }
      slope.assign(sl.div(norm));
      height.assign(ht.div(norm));
      albedo.assign(al.div(norm));
    });
    return vec4(slope, height, albedo);
  })();
  return { slope: out.xy, height: out.z, albedo: out.w };
}

let lastRippleDir: RippleDirections | undefined;

/** The sand as nodes (colour, world normal, flash), for a ground that is sand in one place and rock in another. */
export function sandSurface(o: SandOptions) {
  const tex = o.exemplar === false ? null : sandExemplar();
  const q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);

  const u = {
    wind: uniform(new THREE.Vector2(o.windTo[0], o.windTo[1])),
    sun: uniform(new THREE.Vector3(...o.sunDir)),
    albedo: uniform(new THREE.Color().setRGB(...SAND.albedo, THREE.LinearSRGBColorSpace)),
    ripple: uniform(1.0), // strength of his ripples' relief (1: as recovered, a ripple index of 15)
    forms: uniform(Number(q.get('forms') ?? 1)), // the larger stand-in from further off
    swell: uniform(Number(q.get('swell') ?? 1)), // the low swells on a dune's back, to the light (`?swell=0` for looking)
    sparkle: uniform(1.0),
    time: uniform(0), // seconds; the stage sets it each frame (and can hold it)
    blow: uniform(1.0), // how much sand is in the air along the ground: 0 a still day, 1 the modelled afternoon
    windMs: uniform(o.windMs ?? 8), // metres a second at 10 m (the record's)
  };

  // (`?exemplar=0` leaves his sand out, for measuring what it costs)
  const useExemplar = tex !== null && q.get('exemplar') !== '0';
  // (`?ripdir=0` lays them all along the record's wind, as before the dunes steered them)
  // (a sand laid without a sheet of its own, the worm's patch over the same ground, takes the last one the ground was
  // given, so its ripples run on across the patch's edge)
  if (o.rippleDir) lastRippleDir = o.rippleDir;
  const dirs = q.get('ripdir') === '0' ? undefined : (o.rippleDir ?? lastRippleDir);
  // The sand is worked out only where it shows (round three, B4: from the orbit it was read over the whole slab).
  // Everything it reads from outside is set down before the branch, the pixel's reach included (tapWhere's rule), and
  // what it gives back is read with `gate` in the sum, so it is read after the branch.
  const inMacro = property('vec3'), inShows = property('float'), rX = property('vec3'), rY = property('vec3');
  const outColor = property('vec3'), outN = property('vec3'), outE = property('vec3'), outRelief = property('float');
  const gate = Fn(() => {
    rX.assign(dFdx(positionWorld));
    rY.assign(dFdy(positionWorld));
    inMacro.assign(o.macroNormal ?? normalWorld);
    inShows.assign(o.shows ?? float(1));
    outColor.assign(vec3(0));
    outN.assign(normalize(inMacro));
    outE.assign(vec3(0));
    outRelief.assign(0);
    If(inShows.greaterThan(0), () => {
      const noise = noiseTaps(o.noise);
      const p = positionWorld;
      const N0 = normalize(inMacro);
      const along = p.x.mul(u.wind.x).add(p.z.mul(u.wind.y)); // metres downwind
      const across = p.z.mul(u.wind.x).sub(p.x.mul(u.wind.y)); // metres across it
      // A dune's back is never one clean curve: low swells a few metres to a few tens of metres long ride on it, lying
      // across the wind, and they are what the light pools in. They are given to the light only, not to the mesh.
      // (noise.json's `anchors` say where each still noise starts on the tile; bake the tile again and copy them again.)
      const wind3 = vec3(u.wind.x, 0, u.wind.y);
      const side3 = vec3(u.wind.y.negate(), 0, u.wind.x);
      const swellA = noise.at(along.div(34), across.div(85), 0.9062, 0.625).y.mul(0.2)
        .add(noise.at(along.div(9.5), across.div(27), 0.3457, 0.3672).x.mul(0.085));
      const swellB = noise.at(along.div(70), across.div(46), 0.0566, 0.4844).w.mul(0.1);
      const gentle = smoothstep(0.82, 0.93, N0.y); // none on a slip face
      // The ripples bend over the rolls the light shows (the swells above, given to the light only, so the ripples cannot
      // drape over them): a roll's cross-wind tilt turns them, about 20 degrees either way at a typical flank (swellB's
      // spread is 0.027) and 35 at the most, the same for a pixel's three vertices, so each patch turns about its own
      // vertex and the turn sweeps smoothly across the grid. `?bend=0` leaves it out; the dunes' own rolls are in the
      // baked sheet (ripple-dir.png).
      const bend = q.get('bend') === '0' ? float(0) : swellB.div(0.027).mul(0.35).add(swellA.mul(2.0)).clamp(-0.6, 0.6);
      // the pixel's reach on the ground, across and down; the metres of ground one pixel covers are the larger of the two
      const reachX = rX, reachY = rY;
      const footprint = pixelFoot(reachX, reachY).max(1e-4); // (Wyoming's footprint; the long axis under ?fp=old: footprint.ts)
      const footLong = max(length(reachX), length(reachY)).max(1e-4); // (the grains' hash is point-sampled: on the short axis it crawled)
      // (a lens among the dunes: near ground within a few tens of metres. It was read from the pixel's footprint, which at
      // device pixels is under 10 cm a pixel from 230 m straight down as well, so from above the swells were drawn at 2.4
      // times and lay as dark blotches over the beach, 06's "tiger stripe"; now from the distance to the lens)
      const among = float(1).sub(smoothstep(25, 90, length(cameraPosition.sub(p)))).mul(float(1).sub(smoothstep(0.1, 0.55, footprint)));
      const N = normalize(N0.add(wind3.mul(swellA).add(side3.mul(swellB)).mul(gentle).mul(u.swell).mul(mix(float(1), float(2.4), among))));

      // where there are ripples: not on a slip face (steep and facing downwind), thinner on anything steep
      const lee = saturate(dot(N, wind3).mul(3.0));
      const steep = smoothstep(0.90, 0.845, N.y); // 26 to 32 degrees
      const slip = steep.mul(lee);
      // (his low dunes' lees, the faces turned to his lens, carry ripples right up under the brink: only a face at
      // repose, or one turned well down the wind, is smooth)
      // and not everywhere alike: in his frames the ripples stand up in some stretches and lie low in others
      const stand = smoothstep(-0.55, 0.35, noise.at(p.x.div(46), p.z.div(46), 0.7656, 0.5312).w);
      const standNear = noise.at(along.div(7), across.div(13), 0.1133, 0.3027).y.mul(0.5).add(0.5);
      // (nor in the wind's shadow just over a sharp brink: a face turned downwind by 17 degrees or more is smooth; the
      // first version smoothed anything turned downwind by four, which took the ripples off every lee he photographed)
      // (round three, B5: his lee in DSC_5106, turned some 20 degrees down the wind and in shade, is rippled all across;
      // smooth only from about 25 degrees on, which is where the wind leaves the brink; `?shade=b3` the old 14 to 24)
      const sheltered = oldShade ? smoothstep(0.24, 0.4, dot(N0, wind3)) : smoothstep(0.42, 0.56, dot(N0, wind3));
      const rippled = float(1).sub(slip).mul(float(1).sub(sheltered)).mul(mix(0.35, 1.0, stand)).mul(mix(0.6, 1.0, standNear));

      // his ripples show once they are a few pixels apart, and give way to the larger stand-in as they fall under that
      const [l0, l1] = SAND.wavelengths;
      const seen = (lambda: number) => smoothstep(1.3, 3.2, float(lambda).div(footprint));
      const w0 = seen(l0);
      const w1 = smoothstep(2.6, 4.6, float(l1).div(footprint)).mul(float(1).sub(smoothstep(2.0, 5.0, float(l0).div(footprint)))).mul(0.45).mul(u.forms);
      const shows = inShows;
      const none = { slope: vec2(0, 0), height: float(0), albedo: float(0) };
      const near0 = useExemplar ? byExample(tex!, p, reachX, reachY, o.windTo, 1, 0.75, w0.mul(rippled).mul(shows).mul(exemplarOn), 0.37, dirs, bend) : none;
      const far1 = useExemplar ? byExample(tex!, p, reachX, reachY, o.windTo, 5, 0.75, w1.mul(rippled).mul(shows).mul(exemplarOn), 17.21, dirs, bend) : none;
      // (his ripples beside his frame stand out more than the relief recovered from it: the recovery from the photograph's
      // own shading flattens them, and so does the blend across the grid; the near ones are drawn 1.6 times as deep, the
      // 85 cm stand-in as before)
      const slopeW = near0.slope.mul(w0).mul(oldShade ? 1 : NEAR_RELIEF).add(far1.slope.mul(w1)).mul(u.ripple).mul(rippled);
      // height as a share of a ripple's (for the tone near the lens), and the albedo's log
      const rippleHeight = near0.height.mul(w0).add(far1.height.mul(w1).div(5)).div(SAND.wavelengths[0] / 15).mul(rippled);
      const albedoLog = near0.albedo.mul(w0).add(far1.albedo.mul(w1).mul(0.6));

      // the ripples' slopes on the dune's own surface: the world's x and z laid along it
      const Tx = normalize(vec3(1, 0, 0).sub(N.mul(N.x)));
      const Tz = normalize(vec3(0, 0, 1).sub(N.mul(N.z)));
      const n = normalize(N.sub(Tx.mul(slopeW.x)).sub(Tz.mul(slopeW.y)));

      // tone: slow patches, troughs a touch darker than crests, slid sand a touch paler (the pale streaks combed down the
      // wind are gone: from above they were fixed stripes, 06's "tiger stripe")
      const patch = noise.at(p.x.div(70), p.z.div(70), 0.4922, 0.7285).w;
      // (a lens low over the sand looks into each ripple's lee, which a flat sheet with a normal map cannot show it; so
      // near the lens a trough is a little darker than its crests, by its height)
      const tone = float(1).add(patch.mul(0.05)).add(rippleHeight.mul(mix(float(0.05), float(0.16), among))).add(slip.mul(0.05));
      // Paler on the windward backs and the crests (the wind's fine sand, scoured), redder in the lees and the hollows
      // under them, where the coarser, iron-stained grains lie; the slow patches lean the same way.
      const facing = dot(N0, wind3);
      const pale = saturate(facing.negate().mul(5)).mul(gentle).mul(0.7).add(saturate(patch.mul(1.8)).mul(0.3));
      // (round three, B5: a lee only a little redder than the lit back, as his is; the shade's own light, below, does the
      // rest. It was three times as red, which with the warm bounce made his soft brown lee a rust blob)
      const red = saturate(facing.mul(4)).mul(oldShade ? 0.75 : 0.3).add(saturate(patch.negate().mul(1.8)).mul(oldShade ? 0.25 : 0.1));
      const hue = mix(vec3(1), vec3(1.07, 1.055, 1.03), pale).mul(mix(vec3(1), vec3(0.99, 0.91, 0.8), red));
      // his sand's own speckle (darker grains are redder: the blue goes first)
      const grain = exp(vec3(0.9, 1.05, 1.35).mul(albedoLog));
      // And the grains themselves, close and low (his 05: not convincing as sand): sand a few metres off is a
      // speckle of single grains, pale quartz and darker iron-stained ones, finer than his exemplar's 5 mm texels. A
      // hash on a grid fixed in the world, a cell one and a half pixels across, the two sizes either side of the pixel's
      // own blended by how far between them it is, so it neither crawls nor pops as the lens moves; gone by 5 cm a pixel
      // (`?grains=0` leaves it out).
      const cellHash = (c: any) => fract(sin(dot(floor(p.div(c)), vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
      const lodG = footLong.mul(1.5).max(0.0005).log2();
      const cG = pow(float(2), floor(lodG));
      const speck = mix(cellHash(cG), cellHash(cG.mul(2)), fract(lodG)).sub(0.5);
      const grainsK = q.get('grains') === '0' ? float(0) : float(1).sub(smoothstep(0.012, 0.05, footLong)).mul(0.3);
      const grains = vec3(1).add(vec3(0.85, 1.0, 1.25).mul(speck).mul(grainsK));

      // Sand on the move, two ways, both down the wind in gusts that travel with it.
      // Near the lens: the room's streamers, threads of saltating sand racing over the ripples (_sand-to-sea-glsl.ts,
      // streamers), here in metres on the ground. They are threads where a noise crosses nothing, never thinner than a
      // pixel and a bit (their width follows the noise's own footprint, so they grey out instead of flickering), in
      // patches that come and go with the gusts, grainy along their length.
      const gustN = gustNoise(noise, along, across, u.time, u.windMs);
      const exposed = saturate(float(1).sub(lee.mul(steep).mul(1.4))).mul(smoothstep(-0.25, 0.1, dot(N, wind3).negate().add(0.12)));
      const nearLens = float(1).sub(smoothstep(0.03, 0.09, footprint));
      // (the threads' four taps are read only near the lens and where a patch of them is: two branches, with everything
      // they read set down before them and the width worked out from the pixel's footprint, not fwidth, which may not be
      // taken inside a branch)
      const threads = Fn(() => {
        const fp = property('float'), ex = property('float'), al = property('float'), acr = property('float'), g = property('float');
        const out = property('float');
        fp.assign(footprint); ex.assign(exposed.mul(nearLens).mul(u.blow)); al.assign(along); acr.assign(across); g.assign(gustN);
        out.assign(0);
        If(ex.greaterThan(0.002), () => {
          const gw = smoothstep(-0.3, 0.6, g).mul(0.7).add(0.65); // 0.65 at a lull, 1.35 in a 31 mph gust
          const aa = al.sub(u.time.mul(u.windMs).mul(0.33).mul(gw)); // the grain cloud: a third of the 10 m wind
          // the patches the threads run in, first: where there are none, nothing more is read
          const patchy = smoothstep(-0.2, 0.45, noise.at(aa.mul(0.045), acr.mul(0.09), 0.61, 0.43).z.mul(2.6).add(gw.sub(1).mul(0.9)));
          If(patchy.greaterThan(0.002), () => {
            const bb = acr.add(sin(aa.mul(0.5).add(sin(acr.mul(1.7)).mul(2.1))).mul(0.45))
              .add(turning(noise.at(aa.mul(0.1), acr.mul(0.3), 0.73, 0.29), u.time.mul(0.12)).mul(2.2));
            // (a noise of these frequencies changes by about 1.3 a metre across the threads and 0.15 along them)
            const n1 = turning(noise.at(aa.mul(0.03), bb.mul(0.32), 0.21, 0.83), u.time.mul(0.08)).mul(2.6);
            const k1 = max(fp.mul(1.7), 0.11);
            const line1 = exp(n1.div(k1).pow(2).negate()).mul(min(float(1), float(0.16).div(k1)));
            // (the finer threads and the grains are the same tap's other channels, read at the finer scale's place)
            const n2 = turning(noise.at(aa.mul(0.045), bb.mul(0.7), 0.47, 0.09), u.time.mul(0.1).add(3));
            const k2 = max(fp.mul(3.6), 0.08);
            const line2 = exp(n2.mul(2.6).div(k2).pow(2).negate()).mul(min(float(1), float(0.12).div(k2))).mul(0.6);
            const grain = fract(sin(dot(vec2(floor(aa.div(fp.mul(1.6).max(0.004))), floor(bb.mul(2))), vec2(12.9898, 78.233))).mul(43758.5453));
            out.assign(max(line1, line2).mul(patchy).mul(mix(0.6, 1.0, smoothstep(0.25, 0.75, grain))).mul(0.5).mul(ex));
          });
        });
        return out;
      })();
      // From the air: long pale snakes a few metres wide (what the threads are from a hundred metres up), which melt
      // into the tone from very far.
      const run = along.sub(u.time.mul(u.windMs).mul(0.5));
      const meander = turning(noise.at(along.div(55), across.div(40), 0.31, 0.77), u.time.mul(0.05)).mul(9);
      const snakeA = float(1).sub(turning(noise.at(run.div(42), across.add(meander).div(3.6), 0.05, 0.37), u.time.mul(0.11)).abs());
      const snakeB = float(1).sub(turning(noise.at(run.div(19), across.add(meander).div(1.7), 0.61, 0.13), u.time.mul(0.17).add(4)).abs());
      const gust = smoothstep(-0.25, 0.55, gustN);
      const fromAir = float(1).sub(smoothstep(6, 26, footprint)).mul(smoothstep(0.07, 0.3, footprint));
      // (off by default since round three: from above they read as wood grain, not sand on the move; `?snakes=1`)
      const snakesOn = q.get('snakes') === '1' ? 1 : 0;
      const streamers: any = !snakesOn ? float(0) : pow(snakeA, 7).mul(0.75).add(pow(snakeB, 9).mul(0.45)).mul(gust).mul(exposed).mul(u.blow).mul(fromAir).mul(snakesOn);

      // grains that flash: sparse cells whose own facet happens to mirror the sun; cell size follows the pixel so they
      // neither crawl nor vanish with distance
      const lod = floor(footprint.log2());
      const cell = pow(float(2), lod).mul(1.6);
      const gp = vec3(p.x, p.y, p.z).div(cell);
      const gi = floor(gp);
      const rnd = fract(sin(dot(gi, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
      const rnd2 = fract(sin(dot(gi, vec3(269.5, 183.3, 246.1))).mul(43758.5453));
      const V = normalize(cameraPosition.sub(p));
      const H = normalize(V.add(u.sun));
      const facet = normalize(n.add(vec3(rnd.sub(0.5), 0, rnd2.sub(0.5)).mul(0.9)));
      // (a sunlit dune glitters: about a quarter of the cells are grains whose facet can mirror the sun, and a facet does
      // so only within a few degrees, so a fraction of a degree of the lens does not flip them)
      const flash = pow(saturate(dot(facet, H)), 150).mul(smoothstep(0.72, 1.0, rnd)).mul(saturate(dot(N, u.sun).mul(4)))
        .mul(float(1).sub(smoothstep(0.08, 0.4, footprint))); // only near: from across the slab they would be specks

      const sandColour = u.albedo.mul(tone).mul(hue).mul(grain).mul(grains);
      // A steep face turned from the sun (a slip face, a lee under a brink) looks out at the lit interdune and the next
      // dune's lit back, and takes far more of their light than a hollow's floor does: its own warm bounce, coming in as
      // the face turns from the sun, so the shade is a gradient lifted from the brink down, not a dark stroke.
      const awayFromSun = smoothstep(0.12, -0.25, dot(N0, u.sun));
      const facesLitSand = smoothstep(0.96, 0.82, N0.y);
      // (round three, B5: from the air the slip faces under the brinks read as dark Z-shaped strokes, the faces in the
      // first degrees past the sun, where the terminator has cut the direct light and this bounce had not yet come in.
      // Now it comes in from the sun's own grazing, 11 degrees to 1 before the face turns away, on faces of 21 to 31
      // degrees, and in the lit sand's hue, not rust; his lee at 1:1, gentler, keeps its own soft shade)
      const slipBounce = oldShade
        ? sandColour.mul(vec3(0.15, 0.068, 0.013)).mul(awayFromSun.mul(facesLitSand))
        : sandColour.mul(vec3(0.12, 0.1, 0.07)).mul(smoothstep(0.2, 0.02, dot(N0, u.sun))).mul(smoothstep(0.93, 0.86, N0.y));
      // And the shade's light from the sky (round three, B5). His lee in DSC_5106 is the lit sand's hue a step darker,
      // rippled all across, darkest where it turns furthest from the bright, dusty sky over the sun: it is lit by that sky,
      // which comes in from above and toward the sun and so falls on each ripple's faces unevenly. A light of the sand's
      // own colour from 50 degrees down toward the sun's bearing, on the rippled normal (sharpened a little, as the sky
      // is brightest near the sun), in place of most of the old flat bounce, which lit a lee evenly in rust and showed
      // none of its ripples. On the lit sand it adds a little to the faces turned to the sun.
      const sunFlat = normalize(vec3(u.sun.x, 0, u.sun.z).add(vec3(1e-4, 0, 0)));
      const skyDir = normalize(vec3(0, Math.cos((50 * Math.PI) / 180), 0).add(sunFlat.mul(Math.sin((50 * Math.PI) / 180))));
      const skyShade = oldShade ? vec3(0) : sandColour.mul(vec3(0.26, 0.225, 0.17)).mul(pow(saturate(dot(n, skyDir)), 1.4));
      outColor.assign(mix(mix(sandColour, vec3(0.93, 0.74, 0.47), saturate(streamers.mul(0.55))), u.albedo.mul(1.22), saturate(threads)));
      outN.assign(n);
      outE.assign(vec3(1.0, 0.93, 0.8).mul(flash).mul(u.sparkle).mul(3.0).add(slipBounce).add(skyShade));
      outRelief.assign(near0.height.mul(w0).mul(rippled));
    });
    return float(0);
  })();
  return {
    uniforms: u,
    // a streamer is sand in the air, lit: paler and a little cooler than the packed surface under it (the room's
    // threads are its lit sand, 209 155 82, a fifth brighter)
    color: outColor.add(gate),
    /** world space, unit */
    normal: outN.add(gate),
    emissive: outE.add(gate),
    roughness: 0.94,
    sheen: 0.3,
    /** metres of his ripples' relief, for the engine's `surface.relief` when it takes one from an island's own ground */
    relief: outRelief.add(gate),
  };
}

/** A material that is sand everywhere (the lab bench). */
export function createSandMaterial(o: SandOptions) {
  const sfc = sandSurface(o);
  const m = new THREE.MeshPhysicalNodeMaterial();
  m.colorNode = sfc.color;
  m.normalNode = transformNormalToView(sfc.normal);
  m.roughness = sfc.roughness;
  m.metalness = 0;
  m.specularIntensity = 0.22;
  m.sheen = sfc.sheen;
  m.sheenRoughness = 0.55;
  m.sheenColor = new THREE.Color().setRGB(...SHEEN, THREE.LinearSRGBColorSpace);
  m.aoNode = float(SAND_SKY_SHARE);
  m.emissiveNode = sfc.emissive.add(sfc.color.mul(vec3(...SAND_BOUNCE)));
  return Object.assign(m, { sandUniforms: sfc.uniforms });
}

/** `?shade=b3`: the shade as round three's B3 left it (the rust bounce, the redder lees, the smooth lees, the flatter
 * near ripples), for looking. */
const oldShade = typeof location !== 'undefined' && new URLSearchParams(location.search).get('shade') === 'b3';
/** how much deeper his near ripples are drawn than the relief recovered from his photograph (round three, B5) */
const NEAR_RELIEF = 1.6;

/** The sand's glancing sheen, linear. */
export const SHEEN: [number, number, number] = [1.0, 0.72, 0.38];

/** How much of the scene's sky fill the sand takes (the rest of its shade is its own bounce, below). It was 0.14, and
 * with the bounce at a twentieth of today's a face turned from the sun went to 25 12 9 from the orbit: black strokes
 * along every slip face (the director, October 8, on the Tinfou cut). Since round three's B5 the shade's light is mostly
 * the sky's on the rippled normal (sandSurface's `skyShade`), and the open fill's near-white share is less (0.18). */
export const SAND_SKY_SHARE = oldShade ? 0.3 : 0.18;
/** The light a shaded sand face gets from the lit sand round it (lit sand throws a great deal of light into its own
 * shadows), as a multiplier of its own colour, linear: the lit sand's colour at about a sixth of its strength, so
 * the light is warm and the shade goes the deep saturated brown of the photographs (84 49 18 is the darkest tenth of
 * DSC_5106's sand, 186 131 67 its middle), never grey or black. Round three's B5 halved it and took the red out of
 * it: at 0.135 0.062 0.012 the lee beside his frame was a rust blob (darkest tenth 117 58 22 against his 92 53 17). */
export const SAND_BOUNCE: [number, number, number] = oldShade ? [0.135, 0.062, 0.012] : [0.07, 0.04, 0.013];
