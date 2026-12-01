// Sand to sea island: the cape's scree as stones (M9, his morning review of November 7, bead site-brvn: "If we could
// improve the scree, that would be great"; the night's flat stones painted into the ground read as "flat confetti").
//
// Where they lie and what each one is: scree-core.ts (in a worker, from the cape's half-metre window, its cover sheet
// and its tones, once the window lands). Here they are drawn:
//  - THE STONES. Sixteen angular shapes of broken limestone (scree-core.ts screeShapes, site-tnw2: blocks broken by
//    large fractures, their faces in facets, most of the larger notched; 20 to 64 triangles, sharp-edged), in two
//    draws: the gravel's six small shapes and the cobbles' and blocks' ten. The shapes' corners are a small float
//    texture and each instance reads its own shape's by the vertex's index (padded with empty triangles to the largest
//    of its draw). Under ?screeshape=old the first eight shapes (oldShapes) in both. Each stone is
//    turned, sized (three half-sizes) and seated on the ground's slope a quarter to two fifths of its height under it,
//    in the island's own light: the engine's sun with its shadow (the stones take the maquis' shade, and cast out to 80
//    radii into the maps fine enough for them, each shadow held to CAST_HEIGHTS of its height down the sun's way over
//    the ground: ?screeshadow=old as before), the cape's share of the sky and its warm bounce (cape-ground.ts), their feet shut
//    from the sky (darker toward the ground), a mottle over their faces, orange lichen on the tops of some larger ones;
//    in the cliffs' own limestone (scree-core.ts LIME_HUE; ?screetone=old the blue-grey with cream breaks before it).
//  - THE CONTACT. Under each stone a soft shade on the ground, darkest at its foot and gone a third of its size out,
//    along its own long axis (one more draw); on the grit (round four, ?screetone2=old without) a tight darker band
//    round its foot as well, to a quarter of its size out.
//  - THE REACH. A stone is drawn while its radius is MIN_PX device pixels or more on screen (at his window a 7 cm
//    stone to about 60 m, a 40 cm block to about 300), sinking into the ground over the last quarter of that, so
//    nothing pops; none past REACH_MAX. The stones are kept in 16 m tiles, each tile's largest first: each time the
//    eye moves, the tiles in reach and in view give the prefix of their stones that can be seen from them, copied into
//    the two draws' instance buffers (at most CAP; past it the smallest go first). From the orbit nothing is drawn.
// ?scree=0: none, the island as before (main, November 7). Lab: ?screedens=<k> the counts times k, ?screepx=<px>,
// ?screecastk=<k> the shadow's reach in heights (CAST_HEIGHTS).
import * as THREE from 'three/webgpu';
import {
  abs, attribute, cross, cameraPosition, cameraProjectionMatrix, dFdx, dFdy, dot, float, floor, fract, int, ivec2, length, max, min, mix, normalLocal, normalize, normalWorld,
  pow, positionLocal, positionWorld, select, texture, transformNormalToView, smoothstep, sqrt, textureLoad, uniform, uv, vec2, vec3, vertexIndex,
} from 'three/tsl';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import type { IslandContext } from '../types';
import { CAPE_BOUNCE, CAPE_SKY, KARST, SCREE_GRIT, SCREE_GROUND, STONE_GRADE, type ScreeGrit, capeDaylight, karstOrToday } from './cape-ground';
import { ROCK2_ACNE, ROCK2_ON, ROCK2_TILE, duskOn, rock2Stone } from './rock2';
import { type GritPixels, gritOver, gritPixels, gritWeight } from './scree-grit';
import { noiseTaps } from './sand';
import { sceneSize } from '../renderer';
import {
  BED_CELL, CAST_HEIGHTS, CHIP_SHAPES, GRAVEL_R, SHAPES_SMALL, STRIDE, type ScreeExtra, type ScreeIn, type ScreeOut, type ShapeMesh, bedSize, chipShapes, screeField, screeShapes,
} from './scree-core';
import { LIME_HUE, SHAPES_OLD, STONE_WARM, windowGround } from './scree-core';
import { loadTexture } from '../textures';

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

/** A stone stands while its radius is this many device px on screen (by the governor's tier) */
const MIN_PX = [2.4, 3.2, 4.4, 6.5, 9];
/** No stone past this many metres */
const REACH_MAX = 320;
/** Stones cast into the shadow maps out to CAST_RADII times their radius from the eye (a 10 cm stone 8 m, a 40 cm
 *  block 32 m), and no further than CAST_REACH m: at the evening's low sun a stone's shadow over ground that lies along
 *  the rays runs on for metres, and from further off it reads as a dark streak with no stone at its head */
const CAST_RADII = 80;
const CAST_REACH = 45;
/** The most drawn at once */
const CAP = 60000;
/** The chips (round two): made in CHIP_TILE m tiles within CHIP_RING m of the eye, CHIP_DENS a square metre where the
 *  aprons lie whole (the bed's density: scree-core.ts), drawn to CHIP_REACH m (sinking from three quarters of it), at
 *  most CHIP_CAP at once, the nearest tiles first */
const CHIP_CAP = 24000;
const CHIP_TILE = 4;
const CHIP_RING = 9.5;
const CHIP_REACH = 7.5;
const CHIP_DENS = 200;
/** The photographed limestone's tile on a stone, metres (in the stone's own frame), and its relief's strength: the
 *  cliff's jointed set on a fresh break, the worn rock's pits and grit on the weathered skin (their RMS slopes 0.85 and
 *  0.21: stone.json) */
const STONE_TILE_M = 0.7;
const CLIFF_K = 0.4;
const WORN_K = 1.15;
const ROOT = `${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/sand-to-sea`;
const NAMES = ['iA', 'iB', 'iC', 'iD', 'iE'];
/** a chip on the grit (TONE2): the grit's colour over a middling bare ground (the cape's sheet's median, about 0.23) */
const GRIT_CHIP = gritOver([0.23 * STONE_GRADE[0] * 0.9, 0.23 * STONE_GRADE[1] * 0.85, 0.23 * STONE_GRADE[2] * 0.8]).map((v, c) => v * STONE_WARM[c]);
/** the orange lichen on his 009's brink (216 144 74 lit), as the goats' ledge's blocks take it (goats-ledge.ts LICHEN) */
const LICHEN_009: [number, number, number] = [0.7, 0.29, 0.06];

export interface ScreeOptions {
  ctx: IslandContext;
  /** the detail window's name (the cape's heights) */
  window: string;
  /** the layout's folder (cape-cover.png, cape-tones.png) */
  dir: string;
  /** the cape's sheets' rectangle and the tones' cell (cape.json) */
  sheet: ScreeIn['sheet'];
  toneCell: number;
  L: number;
  W: number;
  road: number[][][];
  noise: THREE.Texture;
  /** circles no stone lies in */
  keepOut: [number, number, number][];
  /** false where a stone may not lie (a building, a terrace's paving, a parked car), world x, z and its radius */
  keep: (x: number, z: number, r: number) => boolean;
  q: URLSearchParams;
  /** the cape ground's gravel bed (cape-ground.ts screeBed), written once the field is made */
  bed?: THREE.DataTexture | null;
  /** the cape ground's grit tile (cape-ground.ts screeGrit, round four), written once the field is made */
  grit?: ScreeGrit | null;
  /** stones the caller lays itself (scree-core.ts ScreeExtra: the goats' brink and the slope toward his tripod,
   *  goats-ledge.ts), each casting to its own reach and with its own lichen (the instance's last two floats) */
  extra?: ScreeExtra[];
  /** the ground's own stone pair (def.ts: stone.webp and stone-tone.webp, or the karst pair under ?karst=1), read as
   *  stored (no flip); left out, the stones load the pair themselves as before (flipped by textures.ts) */
  stoneTiles?: { stone: THREE.Texture; tone: THREE.Texture } | null;
}

/** The shapes as they were before site-tnw2 (?screeshape=old; read at 3 m as "smooth bevelled blocks ... soap bars /
 *  dice": scree-core.ts screeShapes now). (site-1ust, the proxy of November 7: the first eight, hulls of a dozen loose points, read as "low-poly
 *  gems"). Limestone breaks along its beds and its joints, so a fragment is a block: two bed faces near parallel, its
 *  joint faces near square to them, and then broken: a corner or two knocked off, an edge spalled, sometimes the whole
 *  block split across at a slant. Here each is a box (its three sizes unequal) cut by four to seven planes, as the
 *  intersection of their half-spaces, fitted to the unit cube. The box's own faces are its weathered skin (flag 0 in
 *  the normal row's w), the cuts its fresh breaks (flag 1). Each corner's normal leans a fifth of the way to the mean of
 *  the faces that meet there, so a face darkens a little toward its edges instead of every face holding one flat value:
 *  the edges read worn, not cut. */
function oldShapes(): ShapeMesh[] {
  let s = 917;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  const shapes: { tri: number[]; nrm: number[]; fresh: number[]; plane: number[] }[] = [];
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (let k = 0; k < SHAPES_OLD; k++) {
    const ex = [1, 0.55 + 0.4 * rnd(), 0.7 + 0.3 * rnd()];
    // the planes: n . x <= d (the box's six, then the cuts)
    const planes: { n: THREE.Vector3; d: number; fresh: boolean }[] = [];
    for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) {
      // (the joints not quite square: a few degrees off each)
      const n = V(0, 0, 0);
      n.setComponent(a, sg);
      n.setComponent((a + 1) % 3, (rnd() - 0.5) * 0.16);
      n.setComponent((a + 2) % 3, (rnd() - 0.5) * 0.16);
      planes.push({ n: n.normalize(), d: ex[a], fresh: false });
    }
    const cuts = 4 + Math.floor(rnd() * 4);
    for (let c = 0; c < cuts; c++) {
      const roll = rnd();
      const sx = rnd() < 0.5 ? -1 : 1, sy = rnd() < 0.5 ? -1 : 1, sz = rnd() < 0.5 ? -1 : 1;
      let dir: THREE.Vector3, reach: number;
      if (roll < 0.5) {
        // a corner knocked off: from the corner's direction, a tenth to a half of the way in
        dir = V(sx * ex[0], sy * ex[1], sz * ex[2]);
        reach = dir.length();
        dir.normalize();
        dir.add(V((rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5)).normalize();
        reach = V(sx * ex[0], sy * ex[1], sz * ex[2]).dot(dir) * (0.9 - 0.4 * rnd());
      } else if (roll < 0.85) {
        // an edge spalled
        const a = Math.floor(rnd() * 3);
        const e = [sx * ex[0], sy * ex[1], sz * ex[2]];
        e[a] = 0;
        dir = V(e[0], e[1], e[2]).normalize().add(V((rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.4)).normalize();
        reach = V(sx * ex[0], sy * ex[1], sz * ex[2]).dot(dir) * (0.92 - 0.3 * rnd());
      } else {
        // split across at a slant
        dir = V(sx * (0.6 + rnd()), sy * rnd() * 0.5, sz * rnd()).normalize();
        reach = 0.35 + 0.35 * rnd();
      }
      planes.push({ n: dir, d: reach, fresh: true });
    }
    // the corners: every three planes' meeting point inside all of them
    const pts: THREE.Vector3[] = [];
    const m = new THREE.Matrix3();
    for (let a = 0; a < planes.length; a++) for (let b = a + 1; b < planes.length; b++) for (let c = b + 1; c < planes.length; c++) {
      const A = planes[a], B = planes[b], C = planes[c];
      m.set(A.n.x, A.n.y, A.n.z, B.n.x, B.n.y, B.n.z, C.n.x, C.n.y, C.n.z);
      if (Math.abs(m.determinant()) < 1e-6) continue;
      const p = V(A.d, B.d, C.d).applyMatrix3(m.invert());
      if (planes.every((P) => P.n.dot(p) <= P.d + 1e-5)) pts.push(p);
    }
    const hull = new ConvexHull().setFromPoints(pts as never);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let a = 0; a < 3; a++) { const v = p.getComponent(a); lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); }
    const fit = (p: THREE.Vector3) => [0, 1, 2].map((a) => (p.getComponent(a) - (lo[a] + hi[a]) / 2) / ((hi[a] - lo[a]) / 2));
    // each triangle, with the plane it lies on (the nearest normal)
    const faces: { p: THREE.Vector3[]; n: THREE.Vector3; fresh: boolean; pi: number }[] = [];
    for (const f of hull.faces as any[]) {
      const loop: THREE.Vector3[] = [];
      let e = f.edge;
      do { loop.push(e.head().point); e = e.next; } while (e !== f.edge);
      const fn = (f.normal as THREE.Vector3).clone();
      let pi = 0, bd = -2;
      planes.forEach((P, i) => { const d = P.n.dot(fn); if (d > bd) { bd = d; pi = i; } });
      for (let i = 1; i < loop.length - 1; i++) faces.push({ p: [loop[0], loop[i], loop[i + 1]], n: fn, fresh: planes[pi].fresh, pi });
    }
    // the mean of the face normals at each corner (by position), for the lean
    const key = (p: THREE.Vector3) => `${p.x.toFixed(5)},${p.y.toFixed(5)},${p.z.toFixed(5)}`;
    const meet = new Map<string, THREE.Vector3[]>();
    for (const f of faces) for (const p of f.p) {
      const l = meet.get(key(p)) ?? [];
      // (each plane once: a face split in triangles counts as one)
      if (!l.some((n) => n.dot(f.n) > 0.999)) l.push(f.n);
      meet.set(key(p), l);
    }
    const mean = new Map([...meet].map(([kk, l]) => [kk, l.reduce((a, n) => a.add(n), V(0, 0, 0))]));
    const tri: number[] = [], nrm: number[] = [], fresh: number[] = [], plane: number[] = [];
    const scale = V(2 / (hi[0] - lo[0]), 2 / (hi[1] - lo[1]), 2 / (hi[2] - lo[2]));
    for (const f of faces) for (const p of f.p) {
      tri.push(...fit(p));
      const mn = mean.get(key(p))!.clone().normalize();
      // (normals in the fitted frame: divided by its scale, as the shader divides by the stone's sizes)
      const n = f.n.clone().multiplyScalar(0.8).add(mn.multiplyScalar(0.2)).divide(scale).normalize();
      nrm.push(n.x, n.y, n.z);
      fresh.push(f.fresh ? 1 : 0);
      plane.push(f.pi);
    }
    shapes.push({ tri, nrm, fresh, plane });
  }
  return shapes.map(({ tri, nrm, fresh, plane }, k) => ({
    pos: tri, nrm, fresh, snrm: nrm,
    own: plane.map((pl) => Math.abs((Math.sin((pl + 1) * 12.9898 + k * 78.233) * 43758.5453) % 1)),
  }));
}

/** The shapes as a float texture, three rows a shape: the corners (w: the face's own value), each corner's normal
 *  (w: 1 on a fresh break) and the mean of the normals that meet at it; the rest of a row empty triangles at the origin.
 *  The stones' shapes (scree-core.ts screeShapes, round two by default; ?screeshape=r1 round one's, ?screeshape=old the
 *  eight before them, oldShapes), then the chips' (chipShapes, from `chipBase`). And the corners each draw takes: the
 *  gravel's (the small shapes), the rest's and the chips'. */
function makeShapes(variant: 'old' | 'r1' | 'r2'): { tex: THREE.DataTexture; small: number; big: number; chip: number; chipBase: number } {
  const main = variant === 'old' ? oldShapes() : screeShapes(variant);
  const meshes = [...main, ...chipShapes()];
  const vertsOf = (a: number, b: number) => Math.max(...meshes.slice(a, b).map((t) => t.pos.length / 3));
  const verts = vertsOf(0, meshes.length);
  const data = new Float32Array(verts * meshes.length * 3 * 4);
  meshes.forEach(({ pos, nrm, own, fresh, snrm }, k) => {
    for (let v = 0; v < pos.length / 3; v++) {
      data.set([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], own[v]], ((k * 3) * verts + v) * 4);
      data.set([nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2], fresh[v]], ((k * 3 + 1) * verts + v) * 4);
      data.set([snrm[v * 3], snrm[v * 3 + 1], snrm[v * 3 + 2], 0], ((k * 3 + 2) * verts + v) * 4);
    }
  });
  const tex = new THREE.DataTexture(data, verts, meshes.length * 3, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  tex.name = 'cape scree shapes';
  const chipBase = main.length, chip = vertsOf(chipBase, meshes.length);
  return variant === 'old' ? { tex, small: vertsOf(0, chipBase), big: vertsOf(0, chipBase), chip, chipBase }
    : { tex, small: vertsOf(0, SHAPES_SMALL), big: vertsOf(SHAPES_SMALL, chipBase), chip, chipBase };
}

export interface Scree {
  meshes: THREE.Mesh[];
  update: (camera: THREE.PerspectiveCamera, force?: boolean) => void;
  info: () => Record<string, unknown>;
}

export function createScree(o: ScreeOptions): Scree {
  const { ctx } = o;
  const q = o.q;
  const SHADOW_OLD = q.get('screeshadow') === 'old';
  const castK = Number(q.get('screecastk') ?? CAST_HEIGHTS);
  const SHAPE_VARIANT = (['old', 'r1'].includes(q.get('screeshape') ?? '') ? q.get('screeshape') : 'r2') as 'old' | 'r1' | 'r2';
  const SHAPE_OLD = SHAPE_VARIANT === 'old';
  const TONE_OLD = q.get('screetone') === 'old';
  /** round two (the proxy's third walk of November 7, "the rocks look like clay"): the cliffs' own photographed
   *  limestone on every stone; ?screemat=old the plain faces of round one */
  const MAT_OLD = q.get('screemat') === 'old';
  /** round two: the chips between the stones near the eye (?screechips=0 none) */
  const CHIPS = q.get('screechips') !== '0';
  /** round three: a stone's faces turned from the sky and to the ground take the light the sunlit ground about it throws
   *  back (?screebounce=old without it: on his rock view's lit knob a crest stone's shaded side read near black) */
  const BOUNCE = q.get('screebounce') !== 'old' && !MAT_OLD;
  /** round three: a stone a few px across at the bare ground's own value (?screefar=old at its own) */
  const FAR = q.get('screefar') !== 'old';
  /** round four (the proxy's fourth walk of November 7: on the pale grit the stones read darker than their own ground,
   *  charcoal chunks on cool grey, and stood on it, not in it): the stones where the grit lies a little over its value
   *  and the chips a little under it (scree-core.ts GRIT_STONE, here GRIT_CHIP), their fresh breaks warmer, and the
   *  ground darkened in a tight band round each stone's foot. Only on the grit (cape-ground.ts SCREE_GROUND);
   *  ?screetone2=old as round three */
  const TONE2 = q.get('screetone2') !== 'old' && SCREE_GROUND === 'grit';
  const shapes = makeShapes(SHAPE_VARIANT);
  const uEye = uniform(new THREE.Vector3());
  /** metres of reach a metre of radius: device px a radian over MIN_PX */
  const uK = uniform(1000);
  const uReachMax = uniform(ctx.detailMax ? 700 : REACH_MAX);
  /** device px a radian (the drawn picture's) */
  const uPx = uniform(2000);
  /** unit vector to the sun (ctx.sunDirection, each frame), and 1 while it is the sun the field was made under */
  const uSun = uniform(new THREE.Vector3(0, 1, 0));
  const uSunAsMade = uniform(0);
  /** the sun's light (its colour times its intensity), for the lit ground's bounce */
  const uSunLight = uniform(new THREE.Color(1, 1, 1));
  const sunMade = new THREE.Vector3(0, 1, 0);
  const noise = noiseTaps(o.noise);

  // two instance buffers, each shared by its stones and their shade: the cobbles' and blocks' (0) and the gravel's (1),
  // each tile's prefix split between them where its radii (largest first) pass under GRAVEL_R
  const sets = [0, 1, 2].map((k) => {
    const data = new Float32Array((k === 2 ? CHIP_CAP : CAP) * STRIDE);
    const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
    buffer.setUsage(THREE.DynamicDrawUsage);
    return { data, buffer, n: 0 };
  });
  const attach = (g: THREE.InstancedBufferGeometry, buffer: THREE.InstancedInterleavedBuffer) => NAMES.forEach((n, k) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));

  // the cliffs' own photographed limestone (round two): rock.ts's sets, stone.webp (R,G the cliff's normal, B,A the worn
  // rock's) and stone-tone.webp (R the cliff's tone, G the worn rock's, B and A their occlusion), bound now and filled
  // when they land (they are the ground's own files: one decode, textures.ts)
  // (November 19, the Mallorca ground lane: the pair was fetched, decoded and uploaded a second time here, beside the
  // ground's own load in def.ts. Now the ground's textures themselves are read. Those are decoded as stored and this
  // load's were flipped, so the stones read them at (u, -v): with the tile repeating, the same texels at the same
  // weights. Their sampler is the ground's, anisotropy 8 where this one asked 4.)
  const SHARED = !!o.stoneTiles;
  const stoneTex = o.stoneTiles?.stone ?? new THREE.Texture(), toneTex = o.stoneTiles?.tone ?? new THREE.Texture();
  if (!MAT_OLD && !SHARED) for (const [t, file] of [[stoneTex, 'stone.webp'], [toneTex, 'stone-tone.webp']] as const) {
    t.name = `cape scree ${file}`;
    loadTexture(`${ROOT}/${file}`, { colorSpace: THREE.NoColorSpace, preview: false, anisotropy: 4 }).then((l) => {
      t.image = l.image;
      t.flipY = l.flipY;
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = 4;
      t.needsUpdate = true;
      ctx.requestFrame();
    }).catch(() => undefined);
  }
  if (!SHARED) ctx.onDispose(() => { stoneTex.dispose(); toneTex.dispose(); });

  // ---- the stone
  const iA: N = attribute('iA', 'vec4'), iB: N = attribute('iB', 'vec4'), iC: N = attribute('iC', 'vec4'), iD: N = attribute('iD', 'vec4'), iE: N = attribute('iE', 'vec4');
  const shapeRow: N = int(floor(iD.w)).mul(3);
  const vi: N = int(vertexIndex);
  const cornerT: N = textureLoad(shapes.tex, ivec2(vi, shapeRow));
  const normalT: N = textureLoad(shapes.tex, ivec2(vi, shapeRow.add(1)));
  const corner: N = cornerT.xyz;
  // (round two: each face leant a quarter of the way to the corners' mean normals, so a lit face is not one flat value
  // edge to edge; the photographed limestone's own relief keeps its edges and faces broken)
  const faceN: N = MAT_OLD ? normalT.xyz : mix(normalT.xyz, textureLoad(shapes.tex, ivec2(vi, shapeRow.add(2))).xyz, 0.25);
  const rot = (v: N): N => v.add(cross(iB.xyz, cross(iB.xyz, v).add(v.mul(iB.w))).mul(2));
  const nG: N = vec3(iA.w, sqrt(max(float(1).sub(iA.w.mul(iA.w)).sub(iC.w.mul(iC.w)), 0)), iC.w);
  const centre: N = iA.xyz;
  const dist: N = length(centre.sub(uEye));
  // (a chip's reach its own, iE.y: CHIP_REACH)
  const reach: N = min(min(iC.x.mul(uK), uReachMax), select(iE.y.greaterThan(0), iE.y, float(1e9)));
  /** 1 standing, 0 sunk into the ground (over the last quarter of its reach) */
  const fade: N = smoothstep(reach, reach.mul(0.75), dist);
  const local: N = rot(corner.mul(iC.xyz));
  const world: N = centre.add(local).sub(nG.mul(iC.y.mul(2.3).mul(float(1).sub(fade))));
  const nrm: N = normalize(rot(faceN.div(iC.xyz)));

  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0 });
  m.name = 'cape scree';
  {
    const placeWith = (mat: THREE.Material, place: () => void) => {
      const mm = mat as unknown as { setupPosition: (b: unknown) => unknown };
      const setup = mm.setupPosition.bind(mat);
      mm.setupPosition = (b: unknown) => { place(); return setup(b); };
    };
    placeWith(m, () => {
      positionLocal.assign(world);
      normalLocal.assign(nrm);
    });
  }
  /** how far its centre stands over the ground, in its half-heights */
  const lift: N = fract(iD.w);
  // (the shadow pass: a stone casts out to CAST_RADII times its radius from the eye, CAST_REACH at most)
  // (a caller's stone to its own reach where that is further, iE.z: the goats' brink's rubble from his 009's 66 m)
  const castNear: N = dist.lessThan(max(min(iC.x.mul(CAST_RADII), CAST_REACH), iE.z));
  if (SHADOW_OLD) m.castShadowPositionNode = select(castNear, world, vec3(0, -1e5, 0));
  else {
    // (site-vrd5, the proxy's second walk of November 7: two broad dark streaks down the lit knob at his rock view, the
    // shadows of stones on and behind its crest run on down the face the evening sun grazes, with no stone at their head)
    // Its shadow held round it: the caster pressed toward its foot along the ground's normal, to the share of its height
    // the core found casts no further than CAST_HEIGHTS heights down the sun's way over the ground (iE.x, for the sun as
    // the field was made); under another sun (the descent's), to what keeps it within that on its own ground. Pressed to
    // nothing it casts nothing.
    const sinA: N = dot(uSun, nG);
    const tanA: N = sinA.div(max(sqrt(max(float(1).sub(sinA.mul(sinA)), 0)), 0.02));
    const own: N = min(max(tanA, 0).mul(castK), 1);
    const press: N = select(uSunAsMade.greaterThan(0.5), min(iE.x, own), own);
    const foot: N = centre.sub(nG.mul(iC.y.mul(lift)));
    const off: N = world.sub(foot);
    const h: N = dot(off, nG);
    // (and what lies under the ground is lifted to its plane: under the ground a stone shades only what the ground there
    // shades, but the map loses the ground's own shadow where the sun grazes it, and a stone behind a crest shaded the
    // face beyond it from under the crest's line)
    const pressed: N = foot.add(off.sub(nG.mul(h))).add(nG.mul(max(h, 0).mul(press)));
    // and only into a map fine enough for it (two of its texels at least across its radius): in the slab's map, a third
    // of a metre a texel and more, its shadow was a blur metres long down any slope the sun grazes, and many of them
    // together the dark shapes over his rock's lit knob. (The map's metres a texel from its projection: an orthographic
    // camera's first term is 2 over its width; NEAR_SIZE texels across, light.ts)
    const texel: N = float(2).div(max((cameraProjectionMatrix as N).element(0).element(0), 1e-6)).div(2048);
    const fine: N = iC.x.greaterThanEqual(texel.mul(2));
    m.castShadowPositionNode = select(castNear.and(fine).and(press.greaterThan(0.02)), pressed, vec3(0, -1e5, 0));
  }
  // how high over the ground a point of the stone stands, in its half-heights (the centre stands fract(iD.w) over it)
  // (round three: a stone whose ground falls away about it, iE.z negative, shows its foot open, as if it stood a share
  // of its height higher)
  const up: N = dot(local, nG).div(iC.y).add(lift).add(max(iE.z.negate(), 0).mul(0.9)).toVarying('vScreeUp');
  // (round three: a stone a few px across at the bare ground's own value, iE.y negative, FAR_OVER in scree-core.ts)
  const farV: N = max(iE.y.negate(), 0);
  const tintNear: N = iD.xyz;
  const tint0: N = FAR ? mix(select(farV.greaterThan(0), vec3(...LIME_HUE).mul(farV), tintNear), tintNear,
    smoothstep(4, 12, iC.x.mul(uPx).div(max(dist, 0.1)))) : tintNear;
  // (?karst=1: the stones in his neutral grey, the instance's value kept and most of its yellow let go)
  const tint: N = (KARST ? karstOrToday(mix(vec3(dot(tint0, vec3(0.2126, 0.7152, 0.0722))), tint0, 0.25).mul(vec3(1.04, 1.03, 1.02)), tint0) : tint0).toVarying('vScreeTint');
  const seed: N = fract(iA.x.mul(7.31).add(iA.z.mul(3.17))).toVarying('vScreeSeed');
  const size: N = iC.x.toVarying('vScreeR');
  // each flat face its own light or dark (a break, a weathered side): from its normal in the stone's own frame
  // (each face's own value from the shape, turned by the stone's seed; and whether it is a fresh break or the weathered skin)
  const facet: N = fract(cornerT.w.add(iD.w.mul(3.17))).toVarying('vScreeFacet');
  const fresh: N = normalT.w.toVarying('vScreeFresh');
  const p: N = positionWorld;
  // its faces: a mottle of a few centimetres, a finer grain and dark pits, the fine ones let go before they crawl
  const reachPx: N = max(length(dFdx(p)), length(dFdy(p)));
  const fine: N = smoothstep(0.03, 0.008, reachPx);
  // (a stone a few px across keeps to its mean, a little darker: its lit facets alone read as pale flecks from afar)
  const onScreen: N = smoothstep(2.5, 8, size.mul(uPx).div(max(length(positionWorld.sub(uEye)), 0.1)));
  // orange lichen on the tops of some of the larger (009); and on a caller's stone as much as it asks (iE.w: the
  // lichened stones of the goats' brink and the slope toward his tripod, the smaller too), in his 009's orange
  const lichenK: N = iE.w.toVarying('vScreeLichen');
  const lichenOn: N = max(smoothstep(0.12, 0.3, size).mul(smoothstep(0.62, 0.7, fract(seed.mul(7.13)))), lichenK.mul(smoothstep(0.03, 0.09, size)));
  // (?rock2=1: none on a block of more than about 0.6 m: the 7 cm lichen read from 250 m as rows of orange dots, the
  // "striped" blocks of round six's first sheets)
  const lichen0: N = lichenOn.mul(smoothstep(0.3, 0.75, normalWorld.y)).mul(smoothstep(0.05, 0.35, noise.solid(p, 0.07, 0.06, 0.41, 0.83).add(0.1)));
  const lichen: N = ROCK2_ON ? lichen0.mul(float(1).sub(smoothstep(0.45, 0.6, size))) : lichen0;
  const lichenHue: N = mix(tint.mul(vec3(1.25, 0.8, 0.42)), vec3(...LICHEN_009), lichenK);
  // its foot shut from the sky, from about half its height down to the ground
  const ao: N = mix(float(0.3), float(1), smoothstep(0.0, 0.95, up));
  // (site-tnw2: a stone a few px across shades as much like the ground it lies on as like its facets: its one facet
  // turned to the low sun alone read from afar as a cream fleck or sliver; ?screetone=old as before)
  // (round three, FAR: more so, so a small cobble from the first view lies as the ground lies; ?screefar=old as before)
  const facets0: N = TONE_OLD ? float(1) : mix(float(FAR ? 0.15 : 0.35), float(1), smoothstep(3, FAR ? 12 : 10, size.mul(uPx).div(max(length(positionWorld.sub(uEye)), 0.1))));
  // (TONE2: a chip, its reach its own, iE.y, lies more as the grit lies: at the grit's value its faces turned to the
  // evening's low sun, over the ground it grazes, read as cream confetti)
  const facets: N = TONE2 ? min(facets0, mix(float(1), float(0.45), select(iE.y.greaterThan(0), float(1), float(0)).toVarying('vScreeChip'))) : facets0;
  const groundN: N = nG.toVarying('vScreeGround');
  let albedo: N, shadeN: N;
  if (MAT_OLD) {
    // (site-1ust: a mottle of 9 cm at a fifth read as blotches on the larger faces; now a broad one, faint, and the grain
    // and the pits of the weathered skin, which a fresh break has little of)
    const mot: N = noise.solid(p, 0.3, 0.26, 0.27, 0.61);
    const grain: N = noise.solid(p, 0.022, 0.02, 0.73, 0.19).mul(fine);
    const pits: N = smoothstep(0.55, 0.8, noise.solid(p, 0.025, 0.025, 0.13, 0.37)).mul(fine).mul(float(1).sub(fresh.mul(0.7)));
    // (site-tnw2: the fresh breaks less above the skin than they were, 1 to 0.88 and warmer: on the low sun's side of a thin
    // stone they read as cream slivers; ?screetone=old as before)
    const skin: N = float(TONE_OLD ? 0.88 : 0.95).add(facet.mul(0.08)).add(mot.mul(0.06)).add(grain.mul(0.09)).mul(float(1).sub(pits.mul(0.22)));
    const broken: N = float(1.0).add(facet.mul(0.06)).add(mot.mul(0.04)).add(grain.mul(0.05)).mul(float(1).sub(pits.mul(0.22)));
    const face: N = mix(float(TONE_OLD ? 0.92 : 0.95), mix(skin, broken, fresh), onScreen);
    // (the skin a little greyer, the breaks a little warmer; lichen only on the skin. Since site-tnw2 the skin the cliffs'
    // grey as it is, not bluer, and a break a fifth of the way to their cream, FACE_CREAM)
    const hue: N = TONE_OLD ? mix(vec3(0.97, 0.99, 1.02), vec3(1.03, 1.0, 0.95), fresh) : mix(vec3(1), vec3(1.05, 1.035, 1.0), fresh);
    albedo = mix(tint.mul(face).mul(hue), lichenHue, lichen.mul(mix(float(0.7), float(0.9), lichenK)).mul(float(1).sub(fresh)));
    // the breaks are not planes: their faces undulate a little, more on the larger stones and only near at hand
    const b1: N = noise.solid(p, 0.11, 0.1, 0.51, 0.23), b2: N = noise.solid(p, 0.035, 0.03, 0.19, 0.67);
    const bump: N = vec3(b1.sub(b2.mul(0.6)), b2.mul(0.4), b2.sub(b1.mul(0.7))).mul(smoothstep(0.06, 0.25, size).mul(0.12)).mul(smoothstep(0.04, 0.012, reachPx));
    shadeN = normalize(normalWorld.add(bump));
  } else {
    // Round two (the proxy's third walk of November 7: "the rocks look like clay. They don't look like rock"; faceted lumps
    // with smooth untextured faces, flat grey in shade and flat cream where lit). Each stone wears the cliffs' own
    // photographed limestone, laid from three sides in the stone's own frame and from its own place in the tile (no two
    // stones, and no stone and the face behind it, show the same patch): a fresh break the cliff's jointed stone, the
    // weathered skin the worn rock's pits and grit, each with its tone and its crevices' occlusion. Its foot darker
    // where it beds into the ground (dust and the shade between stones), as well as shut from the sky.
    const qV: N = iB.toVarying('vScreeQ');
    const rotF = (v: N): N => v.add(cross(qV.xyz, cross(qV.xyz, v).add(v.mul(qV.w))).mul(2));
    const off3: N = vec3(fract(iA.x.mul(0.917).add(iA.z.mul(0.373))), fract(iA.z.mul(0.611).add(iA.y.mul(0.29))), fract(iA.x.mul(0.137).sub(iA.z.mul(0.853)))).mul(9);
    const locP: N = corner.mul(iC.xyz).add(off3).toVarying('vScreeLoc');
    const locN: N = normalize(faceN.div(iC.xyz)).toVarying('vScreeLocN');
    const nl: N = normalize(locN);
    const wv: N = pow(abs(nl), vec3(4));
    const w3: N = wv.div(wv.x.add(wv.y).add(wv.z));
    const flipV: N = SHARED ? vec2(1, -1) : vec2(1, 1);
    // (?rock2=1: a block's tile grows with it, rock2.ts ROCK2_TILE)
    const tileM: N = ROCK2_TILE > 0 ? max(float(STONE_TILE_M), size.mul(ROCK2_TILE)) : float(STONE_TILE_M);
    const uvX: N = locP.zy.div(tileM).mul(flipV), uvY: N = locP.xz.div(tileM).mul(flipV), uvZ: N = locP.xy.div(tileM).mul(flipV);
    const sX: N = texture(stoneTex, uvX), sY: N = texture(stoneTex, uvY), sZ: N = texture(stoneTex, uvZ);
    const tX: N = texture(toneTex, uvX), tY: N = texture(toneTex, uvY), tZ: N = texture(toneTex, uvZ);
    const slopeOf = (t: N): N => mix(t.zw.mul(2).sub(1).mul(WORN_K), t.xy.mul(2).sub(1).mul(CLIFF_K), fresh);
    const gX: N = slopeOf(sX), gY: N = slopeOf(sY), gZ: N = slopeOf(sZ);
    const gradL: N = vec3(0, gX.y, gX.x).mul(w3.x).add(vec3(gY.x, 0, gY.y).mul(w3.y)).add(vec3(gZ.x, gZ.y, 0).mul(w3.z));
    const gradW: N = rotF(gradL).mul(onScreen);
    // (?karst=1: the tone pair's B is the brink's lichen, not the fresh set's occlusion, which its R already holds)
    const toneOf = (t: N): N => mix(t.y.mul(mix(float(1), t.w.div(0.9632), 0.7)), KARST ? t.x : t.x.mul(mix(float(1), t.z.div(0.8111), 0.7)), fresh);
    const toneV: N = toneOf(tX).mul(w3.x).add(toneOf(tY).mul(w3.y)).add(toneOf(tZ).mul(w3.z)).mul(2);
    // (the tone's spread is a tenth: at its own a face read as one value; half again, and the skin's pits darker)
    const toneK: N = float(1).add(toneV.sub(1).mul(mix(float(1.5), float(1.2), fresh))).max(0.45);
    const face: N = mix(float(0.95), float(0.93).add(facet.mul(0.07)).add(fresh.mul(0.03)), onScreen).mul(mix(float(1), toneK, onScreen));
    // (TONE2: the breaks warmer, as his limestone's fresh faces are cream against its grey skin)
    const hue: N = mix(vec3(1), TONE2 ? vec3(1.08, 1.04, 0.95) : vec3(1.04, 1.03, 1.0), fresh);
    const foot: N = mix(float(0.6), float(1), smoothstep(0.05, 0.75, up));
    albedo = mix(tint.mul(face).mul(hue), lichenHue, lichen.mul(mix(float(0.7), float(0.9), lichenK)).mul(float(1).sub(fresh))).mul(foot);
    const n0: N = normalize(normalWorld);
    shadeN = normalize(n0.sub(gradW.sub(n0.mul(dot(n0, gradW)))));
  }
  // (?rock2=1: by night a little brighter, as the ground's stone: rock2.ts)
  const shadeMix: N = normalize(mix(groundN, shadeN, facets) as N);
  m.colorNode = ROCK2_ON ? albedo.mul(rock2Stone()).mul(duskOn(shadeMix)) : albedo;
  // (?rock2=1: the stones' own shadow read a little toward the sun, as the ground's (def.ts, grazebias): the blocks of a
  // metre and more shaded themselves in fine parallel lines, the near map's acne on their faces; rock2.ts ROCK2_ACNE)
  if (ROCK2_ACNE > 0) (m as any).receivedShadowPositionNode = positionWorld.add(uSun.mul(smoothstep(0.3, 0.06, dot(normalWorld, uSun)).mul(ROCK2_ACNE).add(ROCK2_ACNE * 0.5)));
  m.normalNode = transformNormalToView(shadeMix);
  m.aoNode = ao.mul(CAPE_SKY);
  // (half the ground's warm bounce: a stone's shaded side sees the sky as much as the ground, and at the whole of it
  // the larger blocks' shaded faces read rust-orange beside the cliffs' grey shade)
  m.emissiveNode = albedo.mul(vec3(...CAPE_BOUNCE)).mul(capeDaylight).mul(ao).mul(0.5);
  if (BOUNCE) {
    // (the sunlit ground's light on the faces that see it: the ground's value times the sun's light on it, over pi, for
    // the half of the ground a face looks at; not shut by the foot's occlusion, since the foot sees the most ground)
    const nS: N = normalize(normalWorld);
    const sees: N = float(1).sub(dot(nS, groundN)).mul(0.5);
    const lit: N = max(dot(groundN, uSun), 0);
    m.emissiveNode = (m.emissiveNode as N).add(albedo.mul(tint.mul(0.8)).mul(vec3(uSunLight as N)).mul(lit.mul(sees).mul(2.2 / Math.PI)));
  }

  const geos = sets.map((set, k) => {
    const verts = k === 0 ? shapes.big : k === 1 ? shapes.small : shapes.chip;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(verts * 3), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(verts * 3), 3));
    attach(g, set.buffer);
    g.instanceCount = 0;
    return g;
  });
  const stones = geos.map((g, k) => {
    const st = new THREE.Mesh(g, m);
    st.name = k === 0 ? 'cape scree' : k === 1 ? 'cape scree gravel' : 'cape scree chips';
    st.frustumCulled = false;
    st.receiveShadow = q.get('screerecv') !== '0';
    // (the chips cast nothing: a 3 cm chip's shadow is under the near map's texel)
    st.castShadow = q.get('screecast') !== '0' && k < 2;
    st.renderOrder = ctx.order.ground;
    st.visible = false;
    return st;
  });

  // ---- the shade under each: in the ground's plane, along the stone's long axis, a third of its size out
  const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  sm.name = 'cape scree contact';
  const quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const sgeos = sets.slice(0, 2).map((set) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(quad.index);
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    attach(g, set.buffer);
    g.instanceCount = 0;
    return g;
  });
  {
    const ax: N = rot(vec3(1, 0, 0));
    const long0: N = ax.sub(nG.mul(dot(ax, nG)));
    const long: N = select(length(long0).greaterThan(0.05), normalize(long0), normalize(cross(nG, vec3(0, 0, 1))));
    const short: N = cross(nG, long);
    const lp: N = uv().sub(0.5).mul(2);
    // the ground under its centre: as far down the normal as the core lifted it
    const foot: N = centre.sub(nG.mul(iC.y.mul(fract(iD.w))));
    const at: N = foot.add(long.mul(lp.x.mul(iC.x.mul(1.35)))).add(short.mul(lp.y.mul(iC.z.mul(1.45)))).add(nG.mul(0.012));
    const toCam: N = cameraPosition.sub(at);
    const placed: N = at.add(normalize(toCam).mul(float(0.02).add(length(toCam).mul(0.0008))));
    const mm = sm as unknown as { setupPosition: (b: unknown) => unknown };
    const setup = mm.setupPosition.bind(sm);
    mm.setupPosition = (b: unknown) => { positionLocal.assign(select(fade.greaterThan(0.001), placed, vec3(0, -1e5, 0))); return setup(b); };
    const rr: N = length(lp);
    sm.colorNode = vec3(0, 0, 0);
    // (let go as the stone comes under about ten px across: from further off a ring of shade reads as a dark dot)
    const rPx: N = iC.x.mul(uPx).div(max(dist, 0.1));
    // (round two a little darker at the foot: where a stone beds into the ground)
    const soft: N = float(1).sub(smoothstep(MAT_OLD ? 0.42 : 0.3, 1.0, rr)).mul(MAT_OLD ? 0.45 : 0.58);
    // (TONE2: and a tight band round its foot, from its outline (the shape's box, rounded: a superellipse through its
    // half-sizes) to a quarter of its size out, so it sits in the ground and not on it)
    const outline: N = pow(pow(abs(lp.x).mul(1.35), float(4)).add(pow(abs(lp.y).mul(1.45), float(4))), float(0.25));
    const band: N = smoothstep(1.25, 0.97, outline).mul(0.4);
    sm.opacityNode = (TONE2 ? max(soft, band) : soft).mul(fade).mul(smoothstep(3, 8, rPx));
  }
  const shades = sgeos.map((g) => {
    const sh = new THREE.Mesh(g, sm);
    sh.name = 'cape scree contact';
    sh.frustumCulled = false;
    sh.castShadow = sh.receiveShadow = false;
    sh.renderOrder = ctx.order.ground + 2;
    sh.visible = false;
    return sh;
  });
  const all = [...stones, ...shades];
  const show = (on: boolean) => {
    for (let k = 0; k < 2; k++) stones[k].visible = shades[k].visible = on && sets[k].n > 0;
    stones[2].visible = on && sets[2].n > 0;
  };
  ctx.onDispose(() => { for (const g of [...geos, ...sgeos]) g.dispose(); quad.dispose(); m.dispose(); sm.dispose(); shapes.tex.dispose(); });

  // ---- the field: from the worker once the window lands
  let field: ScreeOut | null = null;
  let state = 'waiting', buildMs = 0, filtered = 0, error = '', gritMs = 0;
  let busy = false;
  const t0 = performance.now();
  const take = (out: ScreeOut) => {
    // the stones the island keeps out (its buildings, its terraces' paving, its parked cars), tile by tile
    const d = out.data;
    let w = 0;
    for (let t = 0; t < out.tiles.length / 2; t++) {
      const s = out.tiles[t * 2], n = out.tiles[t * 2 + 1];
      out.tiles[t * 2] = w;
      let kept = 0;
      for (let i = s; i < s + n; i++) {
        const o2 = i * STRIDE;
        if (!o.keep(d[o2], d[o2 + 2], d[o2 + 8])) { filtered++; continue; }
        if (w !== i) d.copyWithin(w * STRIDE, o2, o2 + STRIDE);
        w++;
        kept++;
      }
      out.tiles[t * 2 + 1] = kept;
    }
    const bedPx = o.bed?.image.data as Uint8Array | undefined;
    if (o.bed && bedPx && out.bed?.length === bedPx.length) {
      bedPx.set(out.bed);
      o.bed.needsUpdate = true;
    } else if (o.bed && bedPx && out.bed?.length * 4 === bedPx.length) {
      // (round four, the grit: each texel with its neighbours over and across, cape-ground.ts screeBed)
      const bw = o.bed.image.width, bh = o.bed.image.height, B = out.bed;
      for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
        const i1 = Math.min(i + 1, bw - 1), j1 = Math.min(j + 1, bh - 1), k = (j * bw + i) * 4;
        bedPx[k] = B[j * bw + i]; bedPx[k + 1] = B[j * bw + i1]; bedPx[k + 2] = B[j1 * bw + i]; bedPx[k + 3] = B[j1 * bw + i1];
      }
      o.bed.needsUpdate = true;
    }
    field = out;
    state = 'made';
    buildMs = performance.now() - t0;
    last.k = -1;
    ctx.requestFrame();
  };
  const start = () => {
    const w = ctx.heightfield?.windows.find((x) => x.name === o.window);
    if (!w) return;
    chipGround = windowGround(w.y, w.nx, w.nz, w.rect as [number, number, number, number]);
    busy = true;
    state = 'working';
    const msg = {
      y: w.y, nx: w.nx, nz: w.nz, rect: w.rect as [number, number, number, number],
      sheet: o.sheet, toneCell: o.toneCell, L: o.L, W: o.W, road: o.road, grade: STONE_GRADE, keepOut: o.keepOut,
      extra: o.extra ?? [],
      density: Number(q.get('screedens') ?? 1), dry: 1.5, sun: ctx.sunDirection.toArray() as [number, number, number], castMargin: Number(q.get('screecastm') ?? 0.05), oldShapes: SHAPE_OLD, oldTones: TONE_OLD,
      oldBig: q.get('screebig') === 'old', oldFar: q.get('screefar') === 'old', oldBounce: q.get('screebounce') === 'old',
      grit: !!o.grit && SCREE_GRIT, tone2: TONE2,
    };
    sunMade.copy(ctx.sunDirection);
    const coverUrl = new URL(`${o.dir}/cape-cover.png`, location.href).href, tonesUrl = new URL(`${o.dir}/cape-tones.png`, location.href).href;
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('./scree.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      worker = null;
    }
    /** the grit's tile into the ground's (cape-ground.ts screeGrit), with its means */
    const takeGrit = (g: GritPixels) => {
      if (!o.grit || g.data.length !== (o.grit.tex.image.data as Uint8Array).length) return;
      (o.grit.tex.image.data as Uint8Array).set(g.data);
      o.grit.tex.needsUpdate = true;
      o.grit.valueMean.value = g.valueMean;
      o.grit.visMean.value = g.visMean;
      gritMs = g.ms;
      ctx.requestFrame();
    };
    const fallback = async () => {
      // (no worker: the same on this thread)
      const px = async (url: string) => {
        const bmp = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        const c = new OffscreenCanvas(bmp.width, bmp.height);
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(bmp, 0, 0);
        const im = g.getImageData(0, 0, bmp.width, bmp.height);
        return { data: im.data, w: im.width, h: im.height };
      };
      const [cover, tones] = await Promise.all([px(coverUrl), px(tonesUrl)]);
      take(screeField({ ...msg, y: w.y.slice(), cover, tones }));
      if (msg.grit) setTimeout(() => takeGrit(gritPixels(msg.sun)), 0);
    };
    if (!worker) { fallback().catch((e) => { state = 'failed'; error = String(e); }); return; }
    const wk = worker;
    // (the field, then the grit's tile on its own when it is asked for)
    let waits = msg.grit ? 2 : 1;
    wk.onmessage = (ev: MessageEvent<ScreeOut & { error?: string; grit?: GritPixels }>) => {
      if (ev.data.error) { wk.terminate(); error = ev.data.error; fallback().catch((e) => { state = 'failed'; error += ' / ' + String(e); }); return; }
      if (--waits <= 0) wk.terminate();
      if (ev.data.grit && !ev.data.data) takeGrit(ev.data.grit);
      else take(ev.data);
    };
    wk.onerror = (e) => { wk.terminate(); error = String(e.message ?? e); fallback().catch((e2) => { state = 'failed'; error += ' / ' + String(e2); }); };
    wk.postMessage({ ...msg, y: w.y.slice(), coverUrl, tonesUrl });
  };

  // ---- the chips (round two, the proxy's third walk: "nothing between them", the slope under the stones smooth earth):
  // many small broken flakes, 0.8 to 2.6 cm and the most of them the smallest, where the bed's density says the stones
  // lie (scree-core.ts: the aprons whole, the bare ground's loose stones a little; none on the maquis, the walls or the
  // road), made tile by tile near the eye from the window's heights, a few tiles a frame, and drawn to CHIP_REACH m
  let chipGround: ((x: number, z: number) => number) | null = null;
  const chipTiles = new Map<number, Float32Array>();
  let chipsMade = 0, chipsPending = 0;
  const bedAt = (x: number, z: number): number => {
    const B = field?.bed;
    if (!B) return 0;
    const sh = o.sheet;
    const [bnx, bnz] = bedSize(sh);
    const u = (x + o.L / 2 - sh.x0) / BED_CELL, v = (o.W / 2 - z - sh.z0) / BED_CELL;
    if (u < 0 || v < 0 || u > bnx - 1.001 || v > bnz - 1.001) return 0;
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const at = (a: number, b: number) => B[(j + b) * bnx + i + a];
    return ((at(0, 0) * (1 - fu) + at(1, 0) * fu) * (1 - fv) + (at(0, 1) * (1 - fu) + at(1, 1) * fu) * fv) / 255;
  };
  const hash = (i: number, j: number, k: number) => {
    let h = (Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(k | 0, 0x9e3779b9)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const makeChipTile = (ti: number, tj: number): Float32Array => {
    const g = chipGround!;
    const out: number[] = [];
    for (let cj = 0; cj < CHIP_TILE; cj++) for (let ci = 0; ci < CHIP_TILE; ci++) {
      const cx0 = ti * CHIP_TILE + ci, cz0 = tj * CHIP_TILE + cj;
      const b = bedAt(cx0 + 0.5, cz0 + 0.5);
      const k = Math.min(Math.max((b - 0.12) / 0.6, 0), 1);
      const n = Math.floor(CHIP_DENS * k * k * (3 - 2 * k) + hash(cx0, cz0, 7));
      for (let c = 0; c < n; c++) {
        const x = cx0 + hash(cx0, cz0, 100 + c * 5), z = cz0 + hash(cx0, cz0, 101 + c * 5);
        const u1 = hash(cx0, cz0, 102 + c * 5), u2 = hash(cx0, cz0, 103 + c * 5), u3 = hash(cx0, cz0, 104 + c * 5);
        // a size between 0.8 and 2.6 cm, its density as r^-2.6
        const e = -1.6, r = Math.pow(Math.pow(0.008, e) + u1 * (Math.pow(0.026, e) - Math.pow(0.008, e)), 1 / e);
        if (o.keepOut.some(([kx, kz, kr]) => (x - kx) ** 2 + (z - kz) ** 2 < (kr + r) ** 2) || !o.keep(x, z, r)) continue;
        const g0 = g(x, z);
        if (g0 <= 1.5) continue;
        const d = 0.25, gx = (g(x + d, z) - g(x - d, z)) / (2 * d), gz = (g(x, z + d) - g(x, z - d)) / (2 * d);
        let nX = -gx, nY = 1, nZ = -gz;
        const nl = Math.hypot(nX, nY, nZ);
        nX /= nl; nY /= nl; nZ /= nl;
        if (nY < 0.62) continue;
        const sx = r, sz = r * (0.6 + 0.4 * u2), sy = r * (0.32 + 0.25 * u3);
        // its turn: any yaw, a little tilt, then onto the slope
        const yaw = u2 * 37.7 % (Math.PI * 2), tilt = (u3 - 0.5) * 0.5;
        const qa = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], qt = [Math.sin(tilt / 2), 0, 0, Math.cos(tilt / 2)];
        const mul = (a: number[], b: number[]) => [
          a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
          a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
        ];
        const ax = nZ, az = -nX, sa = Math.hypot(ax, az), an = Math.acos(Math.min(1, nY)) / 2;
        const align = sa > 1e-5 ? [(ax / sa) * Math.sin(an), 0, (az / sa) * Math.sin(an), Math.cos(an)] : [0, 0, 0, 1];
        const qq = mul(align, mul(qa, qt));
        // sunk a third of its height
        const lift = sy * 0.36;
        const dark = hash(cx0, cz0, 105 + c * 5) < 0.15;
        const value = 0.3 + 0.1 * u1 * u2 + (dark ? -0.06 : 0);
        const shape = Math.min(CHIP_SHAPES - 1, Math.floor(u3 * 7.3 % 1 * CHIP_SHAPES));
        // (TONE2: where the grit lies, at four fifths of its value and a little more or less each, a sixth of them darker:
        // at its whole value their faces turned to the low sun read as cream confetti)
        const gw = TONE2 ? gritWeight(b) : 0, gv = (dark ? 0.72 : 0.8 + 0.2 * u1 * u2);
        const tint = [0, 1, 2].map((ch) => LIME_HUE[ch] * value + (GRIT_CHIP[ch] * gv - LIME_HUE[ch] * value) * gw);
        out.push(x + nX * lift, g0 + nY * lift, z + nZ * lift, nX, qq[0], qq[1], qq[2], qq[3], sx, sy, sz, nZ,
          tint[0], tint[1], tint[2], shapes.chipBase + shape + Math.min(0.999, lift / sy), 0, CHIP_REACH, 0, 0);
      }
    }
    chipsMade += out.length / STRIDE;
    return new Float32Array(out);
  };
  const chipFrustum = new THREE.Frustum();
  /** the tiles last copied in, in order (the buffer is written again only when they change) */
  let chipKeys = '';
  /** the chips in reach and in view into their buffer, the nearest tiles first; a few missing tiles made a call */
  const updateChips = (e: THREE.Vector3) => {
    const set = sets[2];
    if (!CHIPS || !chipGround || !field) { set.n = 0; return; }
    const t0c = Math.floor((e.x - CHIP_RING) / CHIP_TILE), t1c = Math.floor((e.x + CHIP_RING) / CHIP_TILE);
    const u0c = Math.floor((e.z - CHIP_RING) / CHIP_TILE), u1c = Math.floor((e.z + CHIP_RING) / CHIP_TILE);
    const near: { key: number; ti: number; tj: number; dist: number }[] = [];
    for (let tj = u0c; tj <= u1c; tj++) for (let ti = t0c; ti <= t1c; ti++) {
      const x0 = ti * CHIP_TILE, z0 = tj * CHIP_TILE;
      // (each tile a step in its distance, so the order holds while the eye moves within a tile)
      const dx = Math.max(x0 - e.x, 0, e.x - x0 - CHIP_TILE), dz = Math.max(z0 - e.z, 0, e.z - z0 - CHIP_TILE);
      const dist = Math.hypot(dx, dz);
      if (dist > CHIP_RING) continue;
      const cx = x0 + CHIP_TILE / 2, cz = z0 + CHIP_TILE / 2, cy = chipGround(cx, cz);
      let inside = true;
      for (const pl of chipFrustum.planes) if (pl.normal.x * cx + pl.normal.y * cy + pl.normal.z * cz + pl.constant < -(CHIP_TILE + 3)) { inside = false; break; }
      if (inside) near.push({ key: (ti + 32768) * 65536 + (tj + 32768), ti, tj, dist: Math.floor(dist / CHIP_TILE) });
    }
    near.sort((a, b) => a.dist - b.dist || a.key - b.key);
    // (a tile or two made a call, within about two milliseconds: a moving eye must not wait on them)
    const tm = performance.now();
    chipsPending = 0;
    const keys = near.map((t) => t.key).join(',');
    if (keys === chipKeys && near.every((t) => chipTiles.has(t.key))) { set.n = geos[2].instanceCount; return; }
    set.n = 0;
    for (const t of near) {
      let tile = chipTiles.get(t.key);
      if (!tile) {
        if (performance.now() - tm > 2) { chipsPending++; continue; }
        tile = makeChipTile(t.ti, t.tj);
        chipTiles.set(t.key, tile);
      }
      const c = Math.min(tile.length / STRIDE, CHIP_CAP - set.n);
      if (c <= 0) break;
      set.data.set(tile.subarray(0, c * STRIDE), set.n * STRIDE);
      set.n += c;
    }
    // (tiles well out of the ring let go)
    if (chipTiles.size > 400) for (const [key] of chipTiles) {
      const ti = Math.floor(key / 65536) - 32768, tj = (key % 65536) - 32768;
      if (Math.hypot(ti * CHIP_TILE + 2 - e.x, tj * CHIP_TILE + 2 - e.z) > CHIP_RING + 24) chipTiles.delete(key);
    }
    geos[2].instanceCount = set.n;
    if (set.n > 0) {
      set.buffer.clearUpdateRanges();
      set.buffer.addUpdateRange(0, set.n * STRIDE);
      set.buffer.needsUpdate = true;
    }
    chipKeys = chipsPending > 0 ? '' : keys;
    if (chipsPending > 0) { last.k = -1; ctx.requestFrame(); }
  };

  // ---- each frame: the stones in reach and in view
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4();
  const drawn = new THREE.Vector2();
  const last = { x: NaN, y: NaN, z: NaN, qx: 0, qy: 0, qz: 0, qw: 0, k: -1 };
  let count = 0, tilesIn = 0, hidden = false, updates = 0, lastMs = 0;
  const tierPx = () => (ctx.detailMax ? 1.6 : MIN_PX[Math.min(MIN_PX.length - 1, Math.max(0, ctx.governor.tier))]) * (q.has('screepx') ? Number(q.get('screepx')) / MIN_PX[0] : 1);
  const update = (camera: THREE.PerspectiveCamera, force = false) => {
    if (!field && !busy) start();
    uEye.value.copy(camera.position);
    uSun.value.copy(ctx.sunDirection);
    uSunLight.value.copy(ctx.sun.color).multiplyScalar(ctx.sun.intensity);
    uSunAsMade.value = field && !SHADOW_OLD && castK === CAST_HEIGHTS && ctx.sunDirection.dot(sunMade) > 0.9998 ? 1 : 0;
    if (!field || hidden) { show(false); return; }
    sceneSize(ctx.renderer, drawn);
    const pxPerRad = drawn.y / 2 / Math.tan((camera.fov * Math.PI) / 360);
    let K = pxPerRad / tierPx();
    const e = camera.position, cq = camera.quaternion;
    const turned = Math.abs(cq.x - last.qx) + Math.abs(cq.y - last.qy) + Math.abs(cq.z - last.qz) + Math.abs(cq.w - last.qw);
    if (!force && Math.abs(K - last.k) < 0.02 * K && Math.hypot(e.x - last.x, e.y - last.y, e.z - last.z) < 0.4 && turned < 0.01) return;
    const t1 = performance.now();
    last.x = e.x; last.y = e.y; last.z = e.z; last.qx = cq.x; last.qy = cq.y; last.qz = cq.z; last.qw = cq.w; last.k = K;
    camera.updateMatrixWorld();
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv, camera.coordinateSystem);
    const F = field, g = F.grid, d = F.data;
    const near: { t: number; dist: number }[] = [];
    for (let t = 0; t < F.tiles.length / 2; t++) {
      if (!F.tiles[t * 2 + 1]) continue;
      const ti = t % g.nx, tj = Math.floor(t / g.nx);
      const x0 = g.x0 + ti * g.size, z0 = g.z0 + tj * g.size, y0 = F.box[t * 3], y1 = F.box[t * 3 + 1], rmax = F.box[t * 3 + 2];
      const dx = Math.max(x0 - e.x, 0, e.x - x0 - g.size), dz = Math.max(z0 - e.z, 0, e.z - z0 - g.size), dy = Math.max(y0 - e.y, 0, e.y - y1);
      const dist = Math.hypot(dx, dy, dz);
      if (dist > Math.min(rmax * K, uReachMax.value)) continue;
      // in view (the tile's sphere, a few metres wider so a turn never shows one coming in)
      const cx = x0 + g.size / 2, cz = z0 + g.size / 2, cy = (y0 + y1) / 2;
      const rad = Math.hypot(g.size / 2, g.size / 2, (y1 - y0) / 2) + 4;
      let inside = true;
      for (const pl of frustum.planes) if (pl.normal.x * cx + pl.normal.y * cy + pl.normal.z * cz + pl.constant < -rad) { inside = false; break; }
      if (inside) near.push({ t, dist });
    }
    /** how many of a tile's stones (largest first) reach `dist` */
    const prefix = (t: number, dist: number, k: number) => {
      const s = F.tiles[t * 2], n = F.tiles[t * 2 + 1];
      const rMin = dist / k;
      let lo = 0, hi = n;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (d[(s + mid) * STRIDE + 8] >= rMin) lo = mid + 1; else hi = mid; }
      return lo;
    };
    let total = 0;
    for (let pass = 0; pass < 3; pass++) {
      total = 0;
      for (const { t, dist } of near) total += prefix(t, dist, K);
      if (total <= CAP) break;
      K *= Math.sqrt(CAP / total) * 0.97;
    }
    uK.value = K;
    uPx.value = pxPerRad;
    sets[0].n = sets[1].n = 0;
    for (const { t, dist } of near) {
      const c = Math.min(prefix(t, dist, K), CAP - sets[0].n - sets[1].n);
      if (c <= 0) continue;
      const s = F.tiles[t * 2];
      // (the first b of them the cobbles and blocks, the rest gravel)
      let lo = 0, hi = c;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (d[(s + mid) * STRIDE + 8] >= GRAVEL_R) lo = mid + 1; else hi = mid; }
      const b = lo;
      sets[0].data.set(d.subarray(s * STRIDE, (s + b) * STRIDE), sets[0].n * STRIDE);
      sets[1].data.set(d.subarray((s + b) * STRIDE, (s + c) * STRIDE), sets[1].n * STRIDE);
      sets[0].n += b;
      sets[1].n += c - b;
    }
    count = sets[0].n + sets[1].n;
    tilesIn = near.length;
    chipFrustum.copy(frustum);
    updateChips(e);
    sets.slice(0, 2).forEach((set, k) => {
      geos[k].instanceCount = sgeos[k].instanceCount = set.n;
      if (set.n > 0) {
        set.buffer.clearUpdateRanges();
        set.buffer.addUpdateRange(0, set.n * STRIDE);
        set.buffer.needsUpdate = true;
      }
    });
    show(true);
    updates++;
    lastMs = performance.now() - t1;
  };
  ctx.onDispose(ctx.governor.onFloor((on) => { hidden = on; last.k = -1; ctx.requestFrame(); }));
  ctx.onDispose(ctx.governor.onChange(() => { last.k = -1; }));
  // (the reveal's compile builds the stones' and their shade's pipelines: one stone at the eye's feet, unseen)
  ctx.onDispose(ctx.forCompile(() => {
    const was = all.map((x) => x.visible), counts = geos.map((g) => g.instanceCount);
    sets.forEach((set, k) => {
      if (geos[k].instanceCount > 0) return;
      set.data.set([0, -1e4, 0, 0, 0, 0, 0, 1, 0.1, 0.05, 0.1, 0, 0.3, 0.3, 0.3, k === 0 ? SHAPES_SMALL : k === 2 ? shapes.chipBase : 0, 0, 0, 0, 0], 0);
      set.buffer.clearUpdateRanges();
      set.buffer.addUpdateRange(0, STRIDE);
      set.buffer.needsUpdate = true;
      geos[k].instanceCount = 1;
      if (sgeos[k]) sgeos[k].instanceCount = 1;
    });
    for (const x of all) x.visible = true;
    return () => {
      all.forEach((x, k) => { x.visible = was[k]; });
      geos.forEach((g, k) => { g.instanceCount = counts[k]; if (sgeos[k]) sgeos[k].instanceCount = counts[k]; });
    };
  }));
  ctx.onDispose(ctx.pending(() => (state === 'waiting' && ctx.heightfield?.windows.some((x) => x.name === o.window)) || state === 'working' ? 1 : 0));
  const info = () => ({
    state, error, buildMs: Math.round(buildMs), gritMs, stats: field?.stats ?? null, filtered, drawn: count, tiles: tilesIn, updates,
    blocks: sets[0].n, gravel: sets[1].n, chips: sets[2].n, chipsMade, chipTiles: chipTiles.size, chipsPending, lastMs: Math.round(lastMs * 100) / 100,
    triangles: sets[0].n * (shapes.big / 3 + 2) + sets[1].n * (shapes.small / 3 + 2) + sets[2].n * (shapes.chip / 3),
    shapeTriangles: [shapes.big / 3, shapes.small / 3, shapes.chip / 3], K: Math.round(uK.value),
  });
  return { meshes: all, update, info };
}
