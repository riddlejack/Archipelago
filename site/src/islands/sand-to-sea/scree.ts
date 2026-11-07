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
//    along its own long axis (one more draw).
//  - THE REACH. A stone is drawn while its radius is MIN_PX device pixels or more on screen (at his window a 7 cm
//    stone to about 60 m, a 40 cm block to about 300), sinking into the ground over the last quarter of that, so
//    nothing pops; none past REACH_MAX. The stones are kept in 16 m tiles, each tile's largest first: each time the
//    eye moves, the tiles in reach and in view give the prefix of their stones that can be seen from them, copied into
//    the two draws' instance buffers (at most CAP; past it the smallest go first). From the orbit nothing is drawn.
// ?scree=0: none, the island as before (main, November 7). Lab: ?screedens=<k> the counts times k, ?screepx=<px>,
// ?screecastk=<k> the shadow's reach in heights (CAST_HEIGHTS).
import * as THREE from 'three/webgpu';
import {
  attribute, cross, cameraPosition, cameraProjectionMatrix, dFdx, dFdy, dot, float, floor, fract, int, ivec2, length, max, min, mix, normalLocal, normalize, normalWorld,
  positionLocal, positionWorld, select, transformNormalToView, smoothstep, sqrt, textureLoad, uniform, uv, vec2, vec3, vertexIndex,
} from 'three/tsl';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import type { IslandContext } from '../types';
import { CAPE_BOUNCE, CAPE_SKY, STONE_GRADE, capeDaylight } from './cape-ground';
import { noiseTaps } from './sand';
import { sceneSize } from '../renderer';
import {
  CAST_HEIGHTS, GRAVEL_R, SHAPES, SHAPES_OLD, SHAPES_SMALL, STRIDE, type ScreeIn, type ScreeOut, type ShapeMesh, screeField, screeShapes,
} from './scree-core';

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
const NAMES = ['iA', 'iB', 'iC', 'iD', 'iE'];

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
    pos: tri, nrm, fresh,
    own: plane.map((pl) => Math.abs((Math.sin((pl + 1) * 12.9898 + k * 78.233) * 43758.5453) % 1)),
  }));
}

/** The shapes as a float texture, two rows a shape: the corners (w: the face's own value), then each corner's normal
 *  (w: 1 on a fresh break); the rest of a row empty triangles at the origin. And the corners each of the two meshes
 *  draws: the gravel's (the small shapes) and the rest's (scree-core's screeShapes; under ?screeshape=old the eight
 *  before them, for both). */
function makeShapes(old: boolean): { tex: THREE.DataTexture; small: number; big: number } {
  const meshes = old ? oldShapes() : screeShapes();
  const vertsOf = (a: number, b: number) => Math.max(...meshes.slice(a, b).map((t) => t.pos.length / 3));
  const verts = vertsOf(0, meshes.length);
  const data = new Float32Array(verts * meshes.length * 2 * 4);
  meshes.forEach(({ pos, nrm, own, fresh }, k) => {
    for (let v = 0; v < pos.length / 3; v++) {
      data.set([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], own[v]], ((k * 2) * verts + v) * 4);
      data.set([nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2], fresh[v]], ((k * 2 + 1) * verts + v) * 4);
    }
  });
  const tex = new THREE.DataTexture(data, verts, meshes.length * 2, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  tex.name = 'cape scree shapes';
  return old ? { tex, small: verts, big: verts } : { tex, small: vertsOf(0, SHAPES_SMALL), big: vertsOf(SHAPES_SMALL, SHAPES) };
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
  const SHAPE_OLD = q.get('screeshape') === 'old';
  const TONE_OLD = q.get('screetone') === 'old';
  const shapes = makeShapes(SHAPE_OLD);
  const uEye = uniform(new THREE.Vector3());
  /** metres of reach a metre of radius: device px a radian over MIN_PX */
  const uK = uniform(1000);
  const uReachMax = uniform(ctx.detailMax ? 700 : REACH_MAX);
  /** device px a radian (the drawn picture's) */
  const uPx = uniform(2000);
  /** unit vector to the sun (ctx.sunDirection, each frame), and 1 while it is the sun the field was made under */
  const uSun = uniform(new THREE.Vector3(0, 1, 0));
  const uSunAsMade = uniform(0);
  const sunMade = new THREE.Vector3(0, 1, 0);
  const noise = noiseTaps(o.noise);

  // two instance buffers, each shared by its stones and their shade: the cobbles' and blocks' (0) and the gravel's (1),
  // each tile's prefix split between them where its radii (largest first) pass under GRAVEL_R
  const sets = [0, 1].map(() => {
    const data = new Float32Array(CAP * STRIDE);
    const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
    buffer.setUsage(THREE.DynamicDrawUsage);
    return { data, buffer, n: 0 };
  });
  const attach = (g: THREE.InstancedBufferGeometry, buffer: THREE.InstancedInterleavedBuffer) => NAMES.forEach((n, k) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));

  // ---- the stone
  const iA: N = attribute('iA', 'vec4'), iB: N = attribute('iB', 'vec4'), iC: N = attribute('iC', 'vec4'), iD: N = attribute('iD', 'vec4'), iE: N = attribute('iE', 'vec4');
  const shapeRow: N = int(floor(iD.w)).mul(2);
  const vi: N = int(vertexIndex);
  const cornerT: N = textureLoad(shapes.tex, ivec2(vi, shapeRow));
  const normalT: N = textureLoad(shapes.tex, ivec2(vi, shapeRow.add(1)));
  const corner: N = cornerT.xyz;
  const faceN: N = normalT.xyz;
  const rot = (v: N): N => v.add(cross(iB.xyz, cross(iB.xyz, v).add(v.mul(iB.w))).mul(2));
  const nG: N = vec3(iA.w, sqrt(max(float(1).sub(iA.w.mul(iA.w)).sub(iC.w.mul(iC.w)), 0)), iC.w);
  const centre: N = iA.xyz;
  const dist: N = length(centre.sub(uEye));
  const reach: N = min(iC.x.mul(uK), uReachMax);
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
  const castNear: N = dist.lessThan(min(iC.x.mul(CAST_RADII), CAST_REACH));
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
  const up: N = dot(local, nG).div(iC.y).add(lift).toVarying('vScreeUp');
  const tint: N = iD.xyz.toVarying('vScreeTint');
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
  // (site-1ust: a mottle of 9 cm at a fifth read as blotches on the larger faces; now a broad one, faint, and the grain
  // and the pits of the weathered skin, which a fresh break has little of)
  const mot: N = noise.solid(p, 0.3, 0.26, 0.27, 0.61);
  const grain: N = noise.solid(p, 0.022, 0.02, 0.73, 0.19).mul(fine);
  const pits: N = smoothstep(0.55, 0.8, noise.solid(p, 0.025, 0.025, 0.13, 0.37)).mul(fine).mul(float(1).sub(fresh.mul(0.7)));
  // (a stone a few px across keeps to its mean, a little darker: its lit facets alone read as pale flecks from afar)
  const onScreen: N = smoothstep(2.5, 8, size.mul(uPx).div(max(length(positionWorld.sub(uEye)), 0.1)));
  // (site-tnw2: the fresh breaks less above the skin than they were, 1 to 0.88 and warmer: on the low sun's side of a thin
  // stone they read as cream slivers; ?screetone=old as before)
  const skin: N = float(TONE_OLD ? 0.88 : 0.95).add(facet.mul(0.08)).add(mot.mul(0.06)).add(grain.mul(0.09)).mul(float(1).sub(pits.mul(0.22)));
  const broken: N = float(1.0).add(facet.mul(0.06)).add(mot.mul(0.04)).add(grain.mul(0.05)).mul(float(1).sub(pits.mul(0.22)));
  const face: N = mix(float(TONE_OLD ? 0.92 : 0.95), mix(skin, broken, fresh), onScreen);
  // orange lichen on the tops of some of the larger (009)
  const lichenOn: N = smoothstep(0.12, 0.3, size).mul(smoothstep(0.62, 0.7, fract(seed.mul(7.13))));
  const lichen: N = lichenOn.mul(smoothstep(0.3, 0.75, normalWorld.y)).mul(smoothstep(0.05, 0.35, noise.solid(p, 0.07, 0.06, 0.41, 0.83).add(0.1)));
  // (the skin a little greyer, the breaks a little warmer; lichen only on the skin. Since site-tnw2 the skin the cliffs'
  // grey as it is, not bluer, and a break a fifth of the way to their cream, FACE_CREAM)
  const hue: N = TONE_OLD ? mix(vec3(0.97, 0.99, 1.02), vec3(1.03, 1.0, 0.95), fresh) : mix(vec3(1), vec3(1.05, 1.035, 1.0), fresh);
  const albedo: N = mix(tint.mul(face).mul(hue), tint.mul(vec3(1.25, 0.8, 0.42)), lichen.mul(0.7).mul(float(1).sub(fresh)));
  // its foot shut from the sky, from about half its height down to the ground
  const ao: N = mix(float(0.3), float(1), smoothstep(0.0, 0.95, up));
  m.colorNode = albedo;
  // the breaks are not planes: their faces undulate a little, more on the larger stones and only near at hand
  const b1: N = noise.solid(p, 0.11, 0.1, 0.51, 0.23), b2: N = noise.solid(p, 0.035, 0.03, 0.19, 0.67);
  const bump: N = vec3(b1.sub(b2.mul(0.6)), b2.mul(0.4), b2.sub(b1.mul(0.7))).mul(smoothstep(0.06, 0.25, size).mul(0.12)).mul(smoothstep(0.04, 0.012, reachPx));
  // (site-tnw2: a stone a few px across shades as much like the ground it lies on as like its facets: its one facet
  // turned to the low sun alone read from afar as a cream fleck or sliver; ?screetone=old as before)
  const facets: N = TONE_OLD ? float(1) : mix(float(0.35), float(1), smoothstep(3, 10, size.mul(uPx).div(max(length(positionWorld.sub(uEye)), 0.1))));
  m.normalNode = transformNormalToView(normalize(mix(nG.toVarying('vScreeGround'), normalize(normalWorld.add(bump)), facets)));
  m.aoNode = ao.mul(CAPE_SKY);
  // (half the ground's warm bounce: a stone's shaded side sees the sky as much as the ground, and at the whole of it
  // the larger blocks' shaded faces read rust-orange beside the cliffs' grey shade)
  m.emissiveNode = albedo.mul(vec3(...CAPE_BOUNCE)).mul(capeDaylight).mul(ao).mul(0.5);

  const geos = sets.map((set, k) => {
    const verts = k === 0 ? shapes.big : shapes.small;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(verts * 3), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(verts * 3), 3));
    attach(g, set.buffer);
    g.instanceCount = 0;
    return g;
  });
  const stones = geos.map((g, k) => {
    const st = new THREE.Mesh(g, m);
    st.name = k === 0 ? 'cape scree' : 'cape scree gravel';
    st.frustumCulled = false;
    st.receiveShadow = q.get('screerecv') !== '0';
    st.castShadow = q.get('screecast') !== '0';
    st.renderOrder = ctx.order.ground;
    st.visible = false;
    return st;
  });

  // ---- the shade under each: in the ground's plane, along the stone's long axis, a third of its size out
  const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  sm.name = 'cape scree contact';
  const quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const sgeos = sets.map((set) => {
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
    sm.opacityNode = float(1).sub(smoothstep(0.42, 1.0, rr)).mul(0.45).mul(fade).mul(smoothstep(3, 8, rPx));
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
  const show = (on: boolean) => { for (let k = 0; k < 2; k++) stones[k].visible = shades[k].visible = on && sets[k].n > 0; };
  ctx.onDispose(() => { for (const g of [...geos, ...sgeos]) g.dispose(); quad.dispose(); m.dispose(); sm.dispose(); shapes.tex.dispose(); });

  // ---- the field: from the worker once the window lands
  let field: ScreeOut | null = null;
  let state = 'waiting', buildMs = 0, filtered = 0, error = '';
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
    if (o.bed && out.bed?.length === (o.bed.image.data as Uint8Array).length) {
      (o.bed.image.data as Uint8Array).set(out.bed);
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
    busy = true;
    state = 'working';
    const msg = {
      y: w.y, nx: w.nx, nz: w.nz, rect: w.rect as [number, number, number, number],
      sheet: o.sheet, toneCell: o.toneCell, L: o.L, W: o.W, road: o.road, grade: STONE_GRADE, keepOut: o.keepOut,
      density: Number(q.get('screedens') ?? 1), dry: 1.5, sun: ctx.sunDirection.toArray() as [number, number, number], castMargin: Number(q.get('screecastm') ?? 0.05), oldShapes: SHAPE_OLD, oldTones: TONE_OLD,
    };
    sunMade.copy(ctx.sunDirection);
    const coverUrl = new URL(`${o.dir}/cape-cover.png`, location.href).href, tonesUrl = new URL(`${o.dir}/cape-tones.png`, location.href).href;
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('./scree.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      worker = null;
    }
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
    };
    if (!worker) { fallback().catch((e) => { state = 'failed'; error = String(e); }); return; }
    const wk = worker;
    wk.onmessage = (ev: MessageEvent<ScreeOut & { error?: string }>) => {
      wk.terminate();
      if (ev.data.error) { error = ev.data.error; fallback().catch((e) => { state = 'failed'; error += ' / ' + String(e); }); return; }
      take(ev.data);
    };
    wk.onerror = (e) => { wk.terminate(); error = String(e.message ?? e); fallback().catch((e2) => { state = 'failed'; error += ' / ' + String(e2); }); };
    wk.postMessage({ ...msg, y: w.y.slice(), coverUrl, tonesUrl });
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
    sets.forEach((set, k) => {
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
      set.data.set([0, -1e4, 0, 0, 0, 0, 0, 1, 0.1, 0.05, 0.1, 0, 0.3, 0.3, 0.3, k === 0 ? SHAPES_SMALL : 0, 0, 0, 0, 0], 0);
      set.buffer.clearUpdateRanges();
      set.buffer.addUpdateRange(0, STRIDE);
      set.buffer.needsUpdate = true;
      geos[k].instanceCount = sgeos[k].instanceCount = 1;
    });
    for (const x of all) x.visible = true;
    return () => {
      all.forEach((x, k) => { x.visible = was[k]; });
      geos.forEach((g, k) => { g.instanceCount = sgeos[k].instanceCount = counts[k]; });
    };
  }));
  ctx.onDispose(ctx.pending(() => (state === 'waiting' && ctx.heightfield?.windows.some((x) => x.name === o.window)) || state === 'working' ? 1 : 0));
  const info = () => ({
    state, error, buildMs: Math.round(buildMs), stats: field?.stats ?? null, filtered, drawn: count, tiles: tilesIn, updates,
    blocks: sets[0].n, gravel: sets[1].n, lastMs: Math.round(lastMs * 100) / 100,
    triangles: sets[0].n * (shapes.big / 3 + 2) + sets[1].n * (shapes.small / 3 + 2), shapeTriangles: [shapes.big / 3, shapes.small / 3], K: Math.round(uK.value),
  });
  return { meshes: all, update, info };
}
