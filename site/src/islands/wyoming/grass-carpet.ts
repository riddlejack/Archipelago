// Wyoming island, the river bend: THE GRASS CARPET (E16/E17, Jack's night review, November 6: "more grass
// everywhere"; "Grass doesn't really look like grass, especially next to the more detailed stone").
//
// The sage module (sage/) draws the bunchgrass as tufts where its placement put them, at most 6 a square metre and
// in the meadow far fewer (its keep follows NAIP's grass mask, low on the floodplain), so the meadow behind the bar
// and under the cottonwoods was paint with a tuft here and there. Here the ground itself grows a sward of blades
// about the eye, wherever the bake's meadow or grass is: 128 blades a square metre within ~14 m, 64 out to ~46 m,
// 14 (wider) out to ~100 m, each a bent strap of three triangles rooted on the bed.
//
//   WHERE. Three rings of square chunks about the camera (2 m of 0.25 m cells, 4 m of 0.5 m, 8 m of 1 m), each
//   cell a few blades whose roots, height, lean and tone come from a hash of the cell's own world index, so a blade
//   stands still in the world as the chunks follow the eye. The CPU keeps only the chunks in the view, within reach
//   and over any grass (the masks at nine points), nearest last. A blade's share of the meadow (its density) and the
//   rings' fades thin it by its own hash against them; a blade narrower than a device pixel is drawn a pixel wide and
//   thinned by as much (as sage/materials.ts FAR GRASS does), so the far sward never sparkles.
//   HOW IT IS DRAWN. Opaque in colour but writing no depth, after everything opaque and before the sage's and trees'
//   shade (renderOrder -11 against their -10 and -9): the stones, shrubs, logs and trees in front of a blade still
//   hide it, and the shade the plants lay on the ground darkens the blades standing in it as it darkens the ground
//   (to the blade's height in parallax, a few decimetres). The drift wood's sun shadow and contact shade (drift-shade.ts)
//   are read at the blade's root.
//   ITS COLOUR. The ground's own sward and meadow green under it (TONE, the bend's MEADOW) through a dark root and
//   paler tip, so its mean is the paint it stands on and where the carpet thins out nothing changes but the texture.
//
// ?carpet=0: none (as before). Lab: ?carpetreach=<far end, m; 100>, ?carpetk= blade-count factor (0.25..2), ?carpetdbg=1.
import { BufferAttribute, DynamicDrawUsage, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Box3, Frustum, Matrix4, Mesh, MeshBasicNodeMaterial, Vector3, Vector4, type Camera, type Texture } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { lightOn, latUv, type Lattice, type Light, type PlaceTextures } from './creek';
import { driftShadeAt, type DriftShade } from './drift-shade';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { attribute, clamp, cos, dFdx, dFdy, dot, float, floor, fract, max, min, mix, normalize, pow, sin, smoothstep, step, texture, uniform, vec2, vec3 } = TSL as any;
type N = any;

/** One ring of chunks: `cell` metres a cell, `per` blades a cell, 8 x 8 cells a chunk; blades `width` metres wide; its
 *  `band` of distance from the eye (m): in from band[0] to band[1], out from band[2] to band[3] (the next ring's in). */
interface Ring { cell: number; per: number; width: number; band: [number, number, number, number] }
const RINGS: Ring[] = [
  { cell: 0.25, per: 8, width: 0.009, band: [-2, -1, 10, 14] },
  { cell: 0.5, per: 16, width: 0.02, band: [10, 14, 34, 46] },
  { cell: 1, per: 14, width: 0.045, band: [34, 46, 80, 100] },
];
const SIDE = 8;
/** blades under a device pixel wide are drawn this wide and thinned by as much */
const MIN_PX = 0.9;

export interface CarpetOptions {
  T: PlaceTextures;
  lat: Lattice;
  L: Light;
  noise: Texture;
  e0: number;
  n0: number;
  /** the bed's height (real, m) on the CPU, for the chunks' boxes */
  heightAt: (e: number, n: number) => number;
  /** 0..1 how much carpet stands here (the masks), on the CPU, for the chunks' cull */
  density: (e: number, n: number) => number;
  /** the meadow's green over the ground's colour (bend.ts MEADOW) */
  meadow: readonly [number, number, number];
  /** the floodplain's straw and green sward, linear (creek.ts TONE.straw, TONE.strawGreen) */
  straw: readonly [number, number, number];
  strawGreen: readonly [number, number, number];
  wind: { east: number; north: number; speed: number };
  drift?: DriftShade | null;
  /** lab: the carpet's far end (m; the rings' bands scaled to it) */
  reach?: number;
  /** blades a cell, times */
  k?: number;
  /** lab: blades in flat magenta, to see where they stand */
  debug?: boolean;
}

export interface Carpet {
  object: Group;
  /** each frame: the camera, the pass's device pixels a radian, and the pass's scale against the canvas (1 whole) */
  update(camera: Camera, pxPerRad: number, passScale: number, time: number): void;
  stats(): { chunks: number[]; blades: number; triangles: number; on: number };
  dispose(): void;
}

const c3 = (c: readonly number[]): N => vec3(c[0], c[1], c[2]);

/** Two numbers 0..1 for a cell (Hoskins' hash without sine; wrapped at 1024 so its inputs stay small), as earth.ts. */
const hash = (cell: N, ox: number, oy: number): N => {
  const p = cell.sub(floor(cell.div(1024)).mul(1024)).add(vec2(ox, oy));
  const p3 = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const q = p3.add(dot(p3, vec3(p3.y, p3.z, p3.x).add(33.33)));
  return fract(vec2(q.x.add(q.y), q.x.add(q.z)).mul(vec2(q.z, q.y)));
};

/** A chunk's blades: position = (cell x, cell y, blade in its cell), `bv` = (along 0..1, across -1..1). */
function chunkGeometry(per: number): { pos: BufferAttribute; bv: BufferAttribute; index: BufferAttribute; tris: number } {
  const blades = SIDE * SIDE * per;
  const pos = new Float32Array(blades * 5 * 3), bv = new Float32Array(blades * 5 * 2), idx = new Uint32Array(blades * 9);
  const rows: [number, number][] = [[0, -1], [0, 1], [0.5, -1], [0.5, 1], [1, 0]];
  let b = 0;
  for (let cy = 0; cy < SIDE; cy++) for (let cx = 0; cx < SIDE; cx++) for (let k = 0; k < per; k++, b++) {
    rows.forEach(([t, s], v) => {
      const o = b * 5 + v;
      pos.set([cx, cy, k], o * 3);
      bv.set([t, s], o * 2);
    });
    const o = b * 5;
    idx.set([o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4], b * 9);
  }
  return { pos: new BufferAttribute(pos, 3), bv: new BufferAttribute(bv, 2), index: new BufferAttribute(idx, 1), tris: blades * 3 };
}

export function createCarpet(o: CarpetOptions): Carpet {
  const scaleR = o.reach && o.reach > 5 ? o.reach / RINGS[RINGS.length - 1].band[3] : 1;
  const bands = RINGS.map((r) => r.band.map((v, i) => (i < 1 && v < 0 ? v : v * scaleR)) as [number, number, number, number]);
  const kAsk = Math.min(2, Math.max(0.25, o.k ?? 1));
  const U = o.L.U;
  const uTime = uniform(0);
  const uPx = uniform(1000);
  const windE = o.wind.east, windN = o.wind.north;
  const group = new Group();
  group.name = 'wyoming bend grass carpet';
  const meshes: { mesh: Mesh; geo: InstancedBufferGeometry; data: Float32Array; buf: InstancedInterleavedBuffer; cap: number; ring: Ring; tris: number; count: number; band: N }[] = [];

  RINGS.forEach((ring0, ri) => {
    const ring: Ring = { ...ring0, band: bands[ri], per: Math.max(1, Math.round(ring0.per * kAsk)), width: ring0.width / Math.sqrt(Math.max(0.25, kAsk)) };
    const uBand = uniform(new Vector4(...ring.band));
    const g = chunkGeometry(ring.per);
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', g.pos);
    geo.setAttribute('bv', g.bv);
    geo.setIndex(g.index);
    const cap = 1024;
    const data = new Float32Array(cap * 4);
    const buf = new InstancedInterleavedBuffer(data, 4, 1);
    buf.setUsage(DynamicDrawUsage);
    geo.setAttribute('iChunk', new InterleavedBufferAttribute(buf, 4, 0));
    geo.instanceCount = 0;

    // ---- the blade, in real (east, north, up)
    const cellXY = attribute('position', 'vec3');
    const along = attribute('bv', 'vec2').x, across = attribute('bv', 'vec2').y;
    const chunk = attribute('iChunk', 'vec4');
    const wc = chunk.xy.div(ring.cell).add(cellXY.xy).add(0.5).floor(); // the cell's world index
    const k = cellXY.z;
    // (each blade of a cell its own: the hash's inputs a long way apart, blade from blade)
    const h1 = hash(wc, k.mul(37.13).add(ri * 113.3), k.mul(-19.71).add(3.3)), h2 = hash(wc, k.mul(-53.9).add(511.1), k.mul(41.07).add(ri * 77.7 + 200));
    const h3 = hash(wc, k.mul(29.71).add(301.3), k.mul(67.37).add(612.9));
    const rootEN = wc.add(h1).mul(ring.cell);
    const uv = latUv(rootEN, o.lat);
    const A = texture(o.T.a, uv).level(0), B = texture(o.T.b, uv).level(0);
    const meadow = B.b, grassM = A.g;
    // how much carpet stands here: the meadow whole, the dry grass among the brush a little thinner; none on the bar's
    // gravel, a trail's tread, wet ground or the shore's stones
    const dens = smoothstep(0.04, 0.4, max(meadow, grassM.mul(0.75)))
      .mul(float(1).sub(smoothstep(0.2, 0.55, A.b)))
      .mul(float(1).sub(smoothstep(0.35, 0.7, A.a)))
      .mul(float(1).sub(smoothstep(0.3, 0.65, B.r)))
      .mul(step(0.5, B.a));
    // patches a few metres across, taller and greener or shorter and drier (the noise tile, as the ground's own)
    const pn = texture(o.noise, rootEN.div(4.3).add(vec2(0.17, 0.61))).level(0);
    const pn2 = texture(o.noise, rootEN.div(1.3).add(vec2(0.73, 0.29))).level(0);
    const bed = texture(o.T.bed, uv).level(0).r.add(o.T.bedMin);
    const root = vec3(rootEN, bed.sub(0.035));
    const toEye = U.camReal.sub(root);
    const dist = max(toEye.length(), 0.3);
    // the rings' share of this blade by its distance
    const ringShare = smoothstep(uBand.x, uBand.y, dist).mul(float(1).sub(smoothstep(uBand.z, uBand.w, dist)));
    // a blade narrower than MIN_PX device pixels drawn that wide, and that much fewer of them
    const wBase = float(ring.width).mul(mix(float(0.7), float(1.3), h2.y));
    const px = wBase.mul(uPx).div(dist);
    const widen = max(float(1), float(MIN_PX).div(max(px, 0.05)));
    // (site-6ya6) none under a drift log or in the crevice at its foot: the drift shade's contact share at the root
    let underLog: N = float(0);
    if (o.drift) {
      const D = o.drift;
      let uvD: N = vec2(0, 0), anyD: N = float(0);
      D.tiles.forEach(([oe, on], i) => {
        const l = rootEN.sub(vec2(oe, on)).div(D.side);
        const inside = step(0, l.x).mul(step(l.x, 1)).mul(step(0, l.y)).mul(step(l.y, 1));
        uvD = mix(uvD, vec2(l.x.add(i).div(D.cols), l.y), inside);
        anyD = max(anyD, inside);
      });
      underLog = texture(D.tex, clamp(uvD, 0, 1)).level(0).g.mul(anyD);
    }
    const keep = dens.mul(ringShare).div(widen).mul(mix(float(0.75), float(1.15), pn.r)).mul(float(1).sub(smoothstep(0.18, 0.34, underLog)));
    // (a blade comes and goes by growing from its root and sinking back over the last eighth of its share, not by
    // popping: the rings' fades and the widening move every blade's share as the eye moves)
    const shown = clamp(keep.sub(h3.x).div(0.12), 0, 1);
    const tall = mix(float(0.13), float(0.36), meadow).mul(mix(float(0.55), float(1.25), h2.x)).mul(mix(float(0.7), float(1.25), pn.g));
    // its lie: facing a random bearing, leaning off it by its own amount and with the wind, bowing as it rises
    const turn = h1.y.mul(6.2832);
    const faceX = cos(turn), faceY = sin(turn);
    const leanAmt = mix(float(0.06), float(0.38), h3.y).mul(tall);
    const sway = sin(uTime.mul(mix(float(1.4), float(2.2), h2.y)).add(rootEN.x.mul(windE).add(rootEN.y.mul(windN)).mul(0.7)).add(h1.x.mul(6.28))).mul(0.5).add(0.6);
    const windK = float(Math.min(0.5, 0.06 * o.wind.speed)).mul(tall).mul(sway);
    const t2 = along.mul(along);
    const off = vec2(faceY.negate(), faceX).mul(leanAmt.mul(t2)).add(vec2(windE, windN).mul(windK.mul(t2)));
    const halfW = wBase.mul(widen).mul(0.5).mul(pow(float(1).sub(along), 0.7)).mul(1.3);
    const up = tall.mul(along).mul(float(1).sub(t2.mul(0.18)));
    const P = vec3(root.x.add(off.x).add(faceX.mul(across).mul(halfW)), root.y.add(off.y).add(faceY.mul(across).mul(halfW)), root.z.add(up));
    const Pk = mix(root, P, shown).sub(vec3(0, 0, float(1).sub(step(0.001, shown)).mul(0.5)));
    // (local, as the slab: x north, y up, z east, about the cut's origin)
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    mat.name = `wyoming grass carpet ${ri}`;
    mat.positionNode = vec3(Pk.y.sub(o.n0), Pk.z, Pk.x.sub(o.e0));
    // ---- its colour: the ground's sward under it (the near earth's sward as a whole, TONE) in the meadow's green,
    // a dark root among the others, a paler tip; each blade a little lighter or darker, some drier
    const swardC = mix(c3(o.straw), c3(o.strawGreen), clamp(grassM.mul(0.25).add(pn.b.mul(0.5)).add(0.2), 0, 1));
    const ground = swardC.mul(mix(vec3(1), c3(o.meadow), clamp(meadow, 0, 1)));
    const dry = step(0.86, h2.x.mul(0.6).add(pn2.r.mul(0.4)));
    const tone = mix(float(0.78), float(1.22), h3.x).mul(mix(float(1), float(1.25), dry));
    const albedo = mix(ground, ground.mul(vec3(1.35, 1.15, 0.8)), dry.mul(0.6)).mul(tone);
    const grad = mix(float(0.75), float(1.4), pow(along, 0.8));
    const faceN = vec3(faceY.negate(), faceX, 0);
    const bladeN = normalize(vec3(0, 0, 1).add(faceN.mul(0.2)));
    const vAlb = albedo.mul(grad).toVarying('wyCarpetAlb');
    const vRoot = root.toVarying('wyCarpetRoot');
    const vN = bladeN.toVarying('wyCarpetN');
    // (the drift wood's shade at the blade's root, with the root's own spread on the screen)
    let sun: N = float(1);
    let sky: N = float(1);
    if (o.drift) {
      const ds = driftShadeAt(o.drift, vRoot.xy, dFdx(vRoot.xy), dFdy(vRoot.xy));
      sun = ds.x;
      sky = ds.y;
    }
    const n = normalize(vN);
    // lit as the ground is (creek.ts lightOn), the sun's share stopped by the drift wood, the sky's by its foot
    mat.colorNode = o.debug ? vec3(1, 0, 1) : vAlb.mul(lightOn(o.L, vRoot, n, sun)).mul(mix(float(1), sky, 0.85));
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -11;
    mesh.name = `wyoming bend grass carpet ${ri}`;
    group.add(mesh);
    meshes.push({ mesh, geo, data, buf, cap, ring, tris: g.tris, count: 0, band: uBand });
  });

  // ---- each frame: the chunks in view, in reach and over grass, farthest first
  const frustum = new Frustum(), pv = new Matrix4(), box = new Box3(), cam = new Vector3();
  const lastKey = { x: NaN, y: NaN, z: NaN, q: [0, 0, 0, 0] as number[], px: 0, s: -1 };
  let on = 1;
  const order: { d: number; e: number; n: number }[] = [];
  function fill(ri: number, outer: number): void {
    const M = meshes[ri];
    const S = M.ring.cell * SIDE;
    const camE = cam.z + o.e0, camN = cam.x + o.n0, camH = cam.y;
    const inner = Math.max(0, M.ring.band[0]);
    const flat = outer;
    order.length = 0;
    if (flat > 0 && on > 0) {
      const i0 = Math.floor((camE - flat) / S), i1 = Math.floor((camE + flat) / S);
      const j0 = Math.floor((camN - flat) / S), j1 = Math.floor((camN + flat) / S);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const e = i * S, n = j * S;
        // nearest and farthest of the chunk from the eye, in the ground's plane plus the eye's height
        const ne = Math.max(e, Math.min(camE, e + S)), nn = Math.max(n, Math.min(camN, n + S));
        if (Math.hypot(ne - camE, nn - camN) > outer) continue;
        // (the eye's height over the chunk's own ground, its slope's reach either way, so a rise or a hollow is not cut)
        const h = o.heightAt(e + S / 2, n + S / 2);
        const upNear = Math.max(0, Math.abs(camH - h) - S * 0.6 - 0.6), upFar = Math.abs(camH - h) + S * 0.6 + 0.6;
        if (Math.hypot(ne - camE, nn - camN, upNear) > outer) continue;
        const fe = Math.max(Math.abs(e - camE), Math.abs(e + S - camE)), fn = Math.max(Math.abs(n - camN), Math.abs(n + S - camN));
        if (Math.hypot(fe, fn, upFar) < inner) continue;
        // any grass: the masks at nine points of it
        let dens = 0;
        for (let b = 0; b <= 2 && dens < 0.02; b++) for (let a = 0; a <= 2 && dens < 0.02; a++) dens = Math.max(dens, o.density(e + (a * S) / 2, n + (b * S) / 2));
        if (dens < 0.02) continue;
        box.min.set(n - o.n0, h - S * 0.6 - 0.3, e - o.e0);
        box.max.set(n + S - o.n0, h + S * 0.6 + 0.6, e + S - o.e0);
        if (!frustum.intersectsBox(box)) continue;
        order.push({ d: Math.hypot(e + S / 2 - camE, n + S / 2 - camN), e, n });
      }
      order.sort((a, b) => b.d - a.d);
    }
    if (order.length > M.cap) {
      while (M.cap < order.length) M.cap *= 2;
      M.data = new Float32Array(M.cap * 4);
      M.buf = new InstancedInterleavedBuffer(M.data, 4, 1);
      M.buf.setUsage(DynamicDrawUsage);
      M.geo.setAttribute('iChunk', new InterleavedBufferAttribute(M.buf, 4, 0));
    }
    for (let c = 0; c < order.length; c++) M.data.set([order[c].e, order[c].n, 0, 0], c * 4);
    M.count = order.length;
    M.geo.instanceCount = order.length;
    M.buf.needsUpdate = true;
    M.mesh.visible = order.length > 0;
  }

  return {
    object: group,
    update(camera, pxPerRad, passScale, time) {
      uTime.value = time;
      uPx.value = pxPerRad;
      // a governor step's smaller pass (STEPPED DOWN) draws the carpet less far, down to the near ring alone at 0.62 of
      // the canvas and below (site-s0w0; the proxy's site-mkcc: a tier-2 laptop kept no grass at all), none under 0.35
      const s = Math.min(1, Math.max(0, (passScale - 0.62) / (0.8 - 0.62)));
      on = passScale < 0.35 ? 0 : 1;
      const end0 = RINGS[0].band[3] * scaleR, endAll = RINGS[RINGS.length - 1].band[3] * scaleR;
      const endNow = end0 + (endAll - end0) * s * s * (3 - 2 * s);
      camera.updateMatrixWorld();
      cam.setFromMatrixPosition(camera.matrixWorld);
      const q = camera.quaternion;
      const moved = Math.abs(cam.x - lastKey.x) + Math.abs(cam.y - lastKey.y) + Math.abs(cam.z - lastKey.z) > 0.05 || Math.abs(q.x - lastKey.q[0]) + Math.abs(q.y - lastKey.q[1]) + Math.abs(q.z - lastKey.q[2]) + Math.abs(q.w - lastKey.q[3]) > 0.002 || Math.abs(endNow - lastKey.s) > 0.01;
      if (!moved) return;
      lastKey.x = cam.x; lastKey.y = cam.y; lastKey.z = cam.z; lastKey.q = [q.x, q.y, q.z, q.w]; lastKey.s = endNow;
      pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(pv);
      meshes.forEach((M, ri) => {
        const b = M.ring.band;
        if (b[0] >= endNow - 1) {
          M.count = 0; M.geo.instanceCount = 0; M.mesh.visible = false;
          return;
        }
        const w = Math.min(b[3], endNow), z = Math.min(b[2], w - (b[3] - b[2]));
        M.band.value.set(b[0], b[1], z, w);
        fill(ri, w);
      });
    },
    stats() {
      const chunks = meshes.map((m) => m.count);
      const blades = meshes.reduce((a, m) => a + m.count * SIDE * SIDE * m.ring.per, 0);
      return { chunks, blades, triangles: blades * 3, on };
    },
    dispose() {
      for (const m of meshes) {
        m.geo.dispose();
        (m.mesh.material as MeshBasicNodeMaterial).dispose();
      }
    },
  };
}
