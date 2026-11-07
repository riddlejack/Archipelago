// Sand to sea island: the cape's scree as stones (M9, his morning review of November 7, bead site-brvn: "If we could
// improve the scree, that would be great"; the night's flat stones painted into the ground read as "flat confetti").
//
// Where they lie and what each one is: scree-core.ts (in a worker, from the cape's half-metre window, its cover sheet
// and its tones, once the window lands). Here they are drawn:
//  - THE STONES. Eight angular shapes of broken limestone (each the hull of a jittered block with some of its corners
//    knocked off, 12 to 40 flat faces), all eight in one draw: the shapes' corners are a small float texture and each
//    instance reads its own shape's by the vertex's index (padded with empty triangles to the largest). Each stone is
//    turned, sized (three half-sizes) and seated on the ground's slope a quarter to two fifths of its height under it,
//    in the island's own light: the engine's sun with its shadow (the stones cast into the near maps out to 80 radii
//    and take the maquis' shade), the cape's share of the sky and its warm bounce (cape-ground.ts), their feet shut
//    from the sky (darker toward the ground), a mottle over their faces, orange lichen on the tops of some larger ones.
//  - THE CONTACT. Under each stone a soft shade on the ground, darkest at its foot and gone a third of its size out,
//    along its own long axis (one more draw).
//  - THE REACH. A stone is drawn while its radius is MIN_PX device pixels or more on screen (at his window a 7 cm
//    stone to about 60 m, a 40 cm block to about 300), sinking into the ground over the last quarter of that, so
//    nothing pops; none past REACH_MAX. The stones are kept in 16 m tiles, each tile's largest first: each time the
//    eye moves, the tiles in reach and in view give the prefix of their stones that can be seen from them, copied into
//    one instance buffer (at most CAP; past it the smallest go first). From the orbit nothing is drawn.
// ?scree=0: none, the island as before (main, November 7). Lab: ?screedens=<k> the counts times k, ?screepx=<px>.
import * as THREE from 'three/webgpu';
import {
  attribute, cross, cameraPosition, dFdx, dFdy, dot, float, floor, fract, int, ivec2, length, max, min, mix, normalLocal, normalize, normalWorld,
  positionLocal, positionWorld, select, transformNormalToView, smoothstep, sqrt, textureLoad, uniform, uv, vec2, vec3, vertexIndex,
} from 'three/tsl';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import type { IslandContext } from '../types';
import { CAPE_BOUNCE, CAPE_SKY, STONE_GRADE, capeDaylight } from './cape-ground';
import { noiseTaps } from './sand';
import { sceneSize } from '../renderer';
import { SHAPES, STRIDE, type ScreeIn, type ScreeOut, screeField } from './scree-core';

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
const NAMES = ['iA', 'iB', 'iC', 'iD'];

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
}

/** The shapes: eight hulls of a few points about a flattened block (one on or near each of its six faces, four toward
 *  its corners, a couple loose inside it), so each is a different angular fragment of 10 to 16 flat faces, unequal in
 *  size, each fitted to the unit cube. */
function makeShapes(): { tex: THREE.DataTexture; verts: number } {
  let s = 917;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  const shapes: number[][] = [];
  for (let k = 0; k < SHAPES; k++) {
    const pts: THREE.Vector3[] = [];
    const ex = [1, 0.5 + 0.35 * rnd(), 0.65 + 0.35 * rnd()];
    // a point on each face, somewhere across it
    for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
      const p = [(rnd() - 0.5) * 1.3 * ex[0], (rnd() - 0.5) * 1.3 * ex[1], (rnd() - 0.5) * 1.3 * ex[2]];
      p[ax] = sg * ex[ax] * (0.8 + 0.2 * rnd());
      pts.push(new THREE.Vector3(p[0], p[1], p[2]));
    }
    // four toward corners (a different four each time), pulled in by different amounts
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].sort(() => rnd() - 0.5).slice(0, 4 + Math.floor(rnd() * 2));
    for (const c of corners) {
      const f = () => 0.55 + 0.4 * rnd();
      pts.push(new THREE.Vector3((c & 1 ? 1 : -1) * ex[0] * f(), (c & 2 ? 1 : -1) * ex[1] * f(), (c & 4 ? 1 : -1) * ex[2] * f()));
    }
    const hull = new ConvexHull().setFromPoints(pts as never);
    const tri: number[] = [];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let a = 0; a < 3; a++) { const v = [p.x, p.y, p.z][a]; lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); }
    for (const f of hull.faces as any[]) {
      const loop: THREE.Vector3[] = [];
      let e = f.edge;
      do { loop.push(e.head().point); e = e.next; } while (e !== f.edge);
      for (let i = 1; i < loop.length - 1; i++) for (const p of [loop[0], loop[i], loop[i + 1]]) {
        // fitted to [-1, 1] each way, about its box's centre
        tri.push(...[p.x, p.y, p.z].map((v, a) => ((v - (lo[a] + hi[a]) / 2) / ((hi[a] - lo[a]) / 2))));
      }
    }
    shapes.push(tri);
  }
  const verts = Math.max(...shapes.map((t) => t.length / 3));
  // two rows a shape: the corners, then each corner's face normal
  const data = new Float32Array(verts * SHAPES * 2 * 4);
  shapes.forEach((t, k) => {
    for (let v = 0; v < verts; v++) {
      const f = Math.floor(v / 3) * 9;
      if (f + 9 > t.length) continue; // padding: an empty triangle at the origin
      const P = [t[v * 3], t[v * 3 + 1], t[v * 3 + 2]];
      const A = new THREE.Vector3(t[f], t[f + 1], t[f + 2]), B = new THREE.Vector3(t[f + 3], t[f + 4], t[f + 5]), C = new THREE.Vector3(t[f + 6], t[f + 7], t[f + 8]);
      const n = B.sub(A).cross(C.sub(A)).normalize();
      data.set([P[0], P[1], P[2], 1], ((k * 2) * verts + v) * 4);
      data.set([n.x, n.y, n.z, 0], ((k * 2 + 1) * verts + v) * 4);
    }
  });
  const tex = new THREE.DataTexture(data, verts, SHAPES * 2, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  tex.name = 'cape scree shapes';
  return { tex, verts };
}

export interface Scree {
  meshes: THREE.Mesh[];
  update: (camera: THREE.PerspectiveCamera, force?: boolean) => void;
  info: () => Record<string, unknown>;
}

export function createScree(o: ScreeOptions): Scree {
  const { ctx } = o;
  const q = o.q;
  const shapes = makeShapes();
  const uEye = uniform(new THREE.Vector3());
  /** metres of reach a metre of radius: device px a radian over MIN_PX */
  const uK = uniform(1000);
  const uReachMax = uniform(ctx.detailMax ? 700 : REACH_MAX);
  /** device px a radian (the drawn picture's) */
  const uPx = uniform(2000);
  const noise = noiseTaps(o.noise);

  // the instance buffer, shared by the stones and their shade
  const data = new Float32Array(CAP * STRIDE);
  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
  buffer.setUsage(THREE.DynamicDrawUsage);
  const attach = (g: THREE.InstancedBufferGeometry) => NAMES.forEach((n, k) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));

  // ---- the stone
  const iA: N = attribute('iA', 'vec4'), iB: N = attribute('iB', 'vec4'), iC: N = attribute('iC', 'vec4'), iD: N = attribute('iD', 'vec4');
  const shapeRow: N = int(floor(iD.w)).mul(2);
  const vi: N = int(vertexIndex);
  const corner: N = textureLoad(shapes.tex, ivec2(vi, shapeRow)).xyz;
  const faceN: N = textureLoad(shapes.tex, ivec2(vi, shapeRow.add(1))).xyz;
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
  // (the shadow pass: a stone casts out to CAST_RADII times its radius from the eye, CAST_REACH at most)
  m.castShadowPositionNode = select(dist.lessThan(min(iC.x.mul(CAST_RADII), CAST_REACH)), world, vec3(0, -1e5, 0));
  // how high over the ground a point of the stone stands, in its half-heights (the centre stands fract(iD.w) over it)
  const lift: N = fract(iD.w);
  const up: N = dot(local, nG).div(iC.y).add(lift).toVarying('vScreeUp');
  const tint: N = iD.xyz.toVarying('vScreeTint');
  const seed: N = fract(iA.x.mul(7.31).add(iA.z.mul(3.17))).toVarying('vScreeSeed');
  const size: N = iC.x.toVarying('vScreeR');
  // each flat face its own light or dark (a break, a weathered side): from its normal in the stone's own frame
  const facet: N = fract(dot(faceN, vec3(12.9898, 78.233, 37.719)).add(iD.w.mul(3.17)).sin().mul(43758.5453)).toVarying('vScreeFacet');
  const p: N = positionWorld;
  // its faces: a mottle of a few centimetres, a finer grain and dark pits, the fine ones let go before they crawl
  const reachPx: N = max(length(dFdx(p)), length(dFdy(p)));
  const fine: N = smoothstep(0.03, 0.008, reachPx);
  const mot: N = noise.solid(p, 0.09, 0.08, 0.27, 0.61);
  const grain: N = noise.solid(p, 0.028, 0.025, 0.73, 0.19).mul(fine);
  const pits: N = smoothstep(0.62, 0.85, noise.solid(p, 0.03, 0.03, 0.13, 0.37)).mul(fine);
  // (a stone a few px across keeps to its mean, a little darker: its lit facets alone read as pale flecks from afar)
  const onScreen: N = smoothstep(2.5, 8, size.mul(uPx).div(max(length(positionWorld.sub(uEye)), 0.1)));
  const face: N = mix(float(0.92), float(0.86).add(facet.mul(0.26)).add(mot.mul(0.2)).add(grain.mul(0.1)).mul(float(1).sub(pits.mul(0.18))), onScreen);
  // orange lichen on the tops of some of the larger (009)
  const lichenOn: N = smoothstep(0.12, 0.3, size).mul(smoothstep(0.62, 0.7, fract(seed.mul(7.13))));
  const lichen: N = lichenOn.mul(smoothstep(0.3, 0.75, normalWorld.y)).mul(smoothstep(0.05, 0.35, noise.solid(p, 0.07, 0.06, 0.41, 0.83).add(0.1)));
  const albedo: N = mix(tint.mul(face), tint.mul(vec3(1.25, 0.8, 0.42)), lichen.mul(0.7));
  // its foot shut from the sky, from about half its height down to the ground
  const ao: N = mix(float(0.3), float(1), smoothstep(0.0, 0.95, up));
  m.colorNode = albedo;
  // the breaks are not planes: their faces undulate a little, more on the larger stones and only near at hand
  const b1: N = noise.solid(p, 0.16, 0.14, 0.51, 0.23), b2: N = noise.solid(p, 0.06, 0.05, 0.19, 0.67);
  const bump: N = vec3(b1.sub(b2.mul(0.6)), b2.mul(0.4), b2.sub(b1.mul(0.7))).mul(smoothstep(0.06, 0.25, size).mul(0.28)).mul(smoothstep(0.06, 0.02, reachPx));
  m.normalNode = transformNormalToView(normalize(normalWorld.add(bump)));
  m.aoNode = ao.mul(CAPE_SKY);
  m.emissiveNode = albedo.mul(vec3(...CAPE_BOUNCE)).mul(capeDaylight).mul(ao);

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(shapes.verts * 3), 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(shapes.verts * 3), 3));
  attach(geo);
  geo.instanceCount = 0;
  const stones = new THREE.Mesh(geo, m);
  stones.name = 'cape scree';
  stones.frustumCulled = false;
  stones.castShadow = true;
  stones.receiveShadow = q.get('screerecv') !== '0';
  stones.castShadow = q.get('screecast') !== '0';
  stones.renderOrder = ctx.order.ground;
  stones.visible = false;

  // ---- the shade under each: in the ground's plane, along the stone's long axis, a third of its size out
  const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  sm.name = 'cape scree contact';
  const sgeo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  sgeo.setIndex(quad.index);
  sgeo.setAttribute('position', quad.getAttribute('position'));
  sgeo.setAttribute('uv', quad.getAttribute('uv'));
  attach(sgeo);
  sgeo.instanceCount = 0;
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
  const shade = new THREE.Mesh(sgeo, sm);
  shade.name = 'cape scree contact';
  shade.frustumCulled = false;
  shade.castShadow = shade.receiveShadow = false;
  shade.renderOrder = ctx.order.ground + 2;
  shade.visible = false;
  ctx.onDispose(() => { geo.dispose(); sgeo.dispose(); quad.dispose(); m.dispose(); sm.dispose(); shapes.tex.dispose(); });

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
      density: Number(q.get('screedens') ?? 1), dry: 1.5,
    };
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
    if (!field || hidden) { stones.visible = shade.visible = false; return; }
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
    let n = 0;
    for (const { t, dist } of near) {
      const c = Math.min(prefix(t, dist, K), CAP - n);
      if (c <= 0) continue;
      const s = F.tiles[t * 2];
      data.set(d.subarray(s * STRIDE, (s + c) * STRIDE), n * STRIDE);
      n += c;
    }
    count = n;
    tilesIn = near.length;
    geo.instanceCount = sgeo.instanceCount = n;
    stones.visible = shade.visible = n > 0;
    if (n > 0) {
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, n * STRIDE);
      buffer.needsUpdate = true;
    }
    updates++;
    lastMs = performance.now() - t1;
  };
  ctx.onDispose(ctx.governor.onFloor((on) => { hidden = on; last.k = -1; ctx.requestFrame(); }));
  ctx.onDispose(ctx.governor.onChange(() => { last.k = -1; }));
  // (the reveal's compile builds the stones' and their shade's pipelines: one stone at the eye's feet, unseen)
  ctx.onDispose(ctx.forCompile(() => {
    const was = [stones.visible, shade.visible, geo.instanceCount];
    if (geo.instanceCount === 0) {
      data.set([0, -1e4, 0, 0, 0, 0, 0, 1, 0.1, 0.05, 0.1, 0, 0.3, 0.3, 0.3, 0], 0);
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, STRIDE);
      buffer.needsUpdate = true;
      geo.instanceCount = sgeo.instanceCount = 1;
    }
    stones.visible = shade.visible = true;
    return () => {
      stones.visible = was[0] as boolean;
      shade.visible = was[1] as boolean;
      geo.instanceCount = sgeo.instanceCount = was[2] as number;
    };
  }));
  ctx.onDispose(ctx.pending(() => (state === 'waiting' && ctx.heightfield?.windows.some((x) => x.name === o.window)) || state === 'working' ? 1 : 0));
  const info = () => ({
    state, error, buildMs: Math.round(buildMs), stats: field?.stats ?? null, filtered, drawn: count, tiles: tilesIn, updates,
    lastMs: Math.round(lastMs * 100) / 100, triangles: count * (shapes.verts / 3 + 2), shapeTriangles: shapes.verts / 3, K: Math.round(uK.value),
  });
  return { meshes: [stones, shade], update, info };
}
