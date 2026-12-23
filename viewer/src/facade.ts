// Buildings: one mesh for the whole place, dressed by one shader from a table of walls and a record per building.
// Windows set back in their walls, frames, rooms behind the glass, doors, garages, shopfronts and roof tiles are all
// worked out per pixel. photocopy/buildings.py writes the tables and says what each number is.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, clamp, dot, float, floor, fract, fwidth, int, ivec2, length, max, min, mix, mod, normalize, oneMinus, positionWorld, property, select, sin,
  smoothstep, sqrt, step, texture, textureLoad, transformNormalToView, varying, vec2, vec3, vec4,
} from './nodes';
import type { Source, WorldDoc } from './load';
import { sampleLayer, type Layers } from './terrain';
import type { Sky } from './sky';
import { noiseTexture } from './noise';
import { indoors, lampLight } from './lamplight';
import { lotNode } from './openings';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const h1 = (n: N): N => fract(sin(n.mul(127.1)).mul(43758.5453));
const h2 = (a: N, b: N): N => fract(sin(a.mul(127.1).add(b.mul(311.7))).mul(43758.5453));

/** Share of a pixel of width w that lies in [a, b], for a box edge that never shimmers. */
const cover = (x: N, a: N, b: N, w: N): N => clamp(min(x.add(w.mul(0.5)), b).sub(max(x.sub(w.mul(0.5)), a)).div(w), 0, 1);
/** The same for a thin line of half width h at zero. */
const line = (x: N, h: number, w: N): N => clamp(min(x.add(w.mul(0.5)), h).sub(max(x.sub(w.mul(0.5)), -h)).div(w), 0, 1);

/** numbers in a wall's row, in a building's record, and how many of each go side by side in their textures */
export const ROW = 16, FACTS = 40;
const ROWS_WIDE = 256, FACTS_WIDE = 100;

function table(data: Float32Array, each: number, wide: number): THREE.DataTexture {
  const lines = Math.max(1, Math.ceil(data.length / each / wide)), padded = new Float32Array(lines * wide * each);
  padded.set(data);
  const t = new THREE.DataTexture(padded, (wide * each) / 4, lines, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

export class Buildings {
  readonly group = new THREE.Group();
  /** a record per building, a row per wall, and per building: first index, count, low corner, high corner */
  facts!: Float32Array;
  rows!: Float32Array;
  spans!: Float32Array;
  stride = FACTS;

  static async load(src: Source, doc: WorldDoc, layers: Layers, sky: Sky): Promise<Buildings> {
    const out = new Buildings(), b = doc.buildings;
    if (!b?.rows) return out;
    const [pos, org, nor, uv, kind, idx, bid, row, rows, facts, spans] = await Promise.all([b.position, b.origin, b.normal, b.uv, b.kind, b.index, b.building, b.row, b.rows, b.facts, b.spans].map((f) => src.bin(f)));
    out.facts = new Float32Array(facts);
    out.rows = new Float32Array(rows);
    out.spans = new Float32Array(spans);
    out.stride = b.stride;
    const n = b.vertices, q = new Uint16Array(pos), o = new Float32Array(org), id = new Uint16Array(bid), P3 = new Float32Array(n * 3), n8 = new Int8Array(nor), k8 = new Uint8Array(kind), nk = new Int8Array(n * 4);
    const h = new Uint16Array(uv), ri = new Uint32Array(row), wall = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const k = id[i] * 4, s = o[k + 3];
      for (let c = 0; c < 3; c++) P3[i * 3 + c] = o[k + c] + q[c * n + i] * s;
      nk[i * 4] = n8[i * 3]; nk[i * 4 + 1] = n8[i * 3 + 1]; nk[i * 4 + 2] = n8[i * 3 + 2]; nk[i * 4 + 3] = k8[i];
      wall[i * 4] = h[i] / 100; wall[i * 4 + 1] = h[n + i] / 100; wall[i * 4 + 2] = ri[i]; wall[i * 4 + 3] = id[i];
    }
    const P = new THREE.BufferAttribute(P3, 3), NK = new THREE.BufferAttribute(nk, 4, true), WL = new THREE.BufferAttribute(wall, 4), index = new Uint32Array(idx);
    const mat = facadeMaterial(table(out.facts, FACTS, FACTS_WIDE), table(out.rows, ROW, ROWS_WIDE), layers, sky);

    // tiles of the plan, so that what is off screen costs nothing
    const cells = new Map<string, number[]>(), S = out.spans, T = 8;
    for (let i = 0; i < b.count; i++) {
      const cx = (S[i * T + 2] + S[i * T + 5]) / 2, cz = (S[i * T + 4] + S[i * T + 7]) / 2;
      const s = Math.hypot(cx, cz) > 1200 ? 1600 : 260, key = `${s}:${Math.floor(cx / s)}:${Math.floor(cz / s)}`;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = []));
      c.push(i);
    }
    for (const list of cells.values()) {
      let k = 0;
      for (const i of list) k += S[i * T + 1];
      const ix = new Uint32Array(k), box = new THREE.Box3();
      k = 0;
      for (const i of list) {
        const a = S[i * T], c = S[i * T + 1];
        ix.set(index.subarray(a, a + c), k);
        k += c;
        box.expandByPoint(new THREE.Vector3(S[i * T + 2], S[i * T + 3], S[i * T + 4])).expandByPoint(new THREE.Vector3(S[i * T + 5], S[i * T + 6], S[i * T + 7]));
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', P);
      g.setAttribute('nk', NK);
      g.setAttribute('wall', WL);
      g.setIndex(new THREE.BufferAttribute(ix, 1));
      g.boundingBox = box;
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, mat);
      m.castShadow = m.receiveShadow = true;
      out.group.add(m);
    }
    return out;
  }
}

function facadeMaterial(facts: THREE.DataTexture, rows: THREE.DataTexture, L: Layers, sky: Sky): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, shadowSide: THREE.BackSide }); // the sun's map holds the far walls, so the near ones never streak themselves
  const wallA = varying(attribute('wall', 'vec4')) as N, nkV = varying(attribute('nk', 'vec4')) as N;
  const pN = property('vec3', 'bN'), pR = property('float', 'bR'), pM = property('float', 'bM'), pE = property('vec3', 'bE'), pA = property('float', 'bA'), pS = property('float', 'bS');

  mat.colorNode = Fn(() => {
    const which = int(wallA.w.add(0.5)).toVar(), rowId = int(wallA.z.add(0.5)).toVar();
    const rec = (c: number): N => textureLoad(facts, ivec2(which.mod(FACTS_WIDE).mul(FACTS / 4).add(c), which.div(FACTS_WIDE)), int(0));
    const rowAt = (r: N, c: number): N => textureLoad(rows, ivec2(r.mod(ROWS_WIDE).mul(ROW / 4).add(c), r.div(ROWS_WIDE)), int(0));
    const f0 = rec(0).toVar(), f2 = rec(2).toVar(), f8 = rec(8).toVar(), f9 = rec(9).toVar();
    const wall = f0.rgb, trimC = f2.rgb, seed = f9.w;
    const p = positionWorld.toVar(), dist = length(p.sub(cameraPosition)).toVar(), n = normalize(nkV.xyz).toVar();
    const view = normalize(p.sub(cameraPosition)).toVar();
    const kind = floor(nkV.w.mul(127).add(0.5)).toVar();
    const col = vec3(wall).toVar(), N0 = n.toVar(), rough = float(0.88).toVar(), metal = float(0).toVar(), emit = vec3(0).toVar(), ao = float(1).toVar(), sunny = float(1).toVar();
    const near = smoothstep(260, 40, dist).toVar();
    // along the wall, left to right for someone looking at it
    const T = normalize(vec3(n.z, 0, n.x.negate()).add(vec3(1e-5, 0, 0))).toVar();
    const grime = texture(noiseTexture(), vec2(wallA.x.add(seed.mul(400)).div(19), p.y.div(31))).r;
    const u = wallA.x, du = fwidth(u).max(1e-4).toVar(), dv = fwidth(p.y).max(1e-4).toVar();
    const dark = sky.darkness, lamps = indoors;

    If(kind.lessThan(0.5).or(kind.equal(3)), () => { // -------------------------------- the skin of a wall, with openings or without
      const y = p.y.sub(f8.x);
      const s = sampleLayer(L, vec2(u.add(seed.mul(64)), p.y.negate()).div(2), int(f0.w.add(0.5)));
      const amt = near.mul(0.9);
      col.assign(wall.mul(mix(vec3(1), s.tint, amt)));
      const rel = s.relief.xy.mul(amt).mul(select(abs(f0.w.sub(18)).lessThan(0.5), float(0.35), float(1))).toVar(); // render is smooth to anyone not touching it
      rough.assign(mix(float(0.88), s.relief.z, near));
      // rain and years: darker under edges and near the pavement, streaks between
      const streak = texture(noiseTexture(), vec2(u.div(2.3).add(seed), p.y.div(40))).b;
      col.mulAssign(mix(float(0.86), float(1.07), grime).mul(mix(float(1), streak.mul(0.3).add(0.82), 0.5)));
      col.mulAssign(mix(float(0.72), float(1), smoothstep(-0.1, 1.4, y)));
      const flatN = normalize(n.add(T.mul(rel.x)).sub(vec3(0, 1, 0).mul(rel.y))).toVar();
      N0.assign(flatN);
      ao.assign(smoothstep(-0.6, 3.5, y).mul(0.32).add(0.68));

      If(kind.lessThan(0.5), () => {
        const r0 = rowAt(rowId, 0).toVar(), r1 = rowAt(rowId, 1).toVar(), r2 = rowAt(rowId, 2).toVar();
        const f3 = rec(3).toVar(), f4 = rec(4).toVar(), f5 = rec(5).toVar(), f6 = rec(6).toVar(), f7 = rec(7).toVar();
        const len = max(r0.y, 0.3), ground = r0.z, first = r0.w, storey = max(r1.x, 1), floors = r1.y, bays = r1.z, code = r1.w.toVar();
        const face = mod(code, 4).toVar(), low = floor(mod(code.div(4), 4)).toVar(), attic = floor(mod(code.div(16), 2)), units = floor(code.div(32)).toVar();
        const type = f3.w, curtain = step(0.5, type).mul(step(type, 1.5)).toVar(), shed = step(1.5, type).mul(step(type, 2.5)).toVar(), church = step(2.5, type).mul(step(type, 3.5)).toVar(), classical = step(3.5, type).toVar();
        const sash = f3.rgb, accent = f4.rgb;
        // a landmark's wall brings its own windows, packed below zero where others keep their shops: width, height, foot, arch
        const own = step(r2.w, -0.5).toVar(), pack = max(r2.w.negate(), 0).toVar();
        f5.assign(mix(f5, vec4(mod(pack, 512).mul(0.05), mod(floor(pack.div(512)), 512).mul(0.05), mod(floor(pack.div(262144)), 16).mul(0.25), floor(pack.div(4194304))), own));
        const yg = p.y.sub(ground).toVar(), under = step(p.y, first).mul(step(0.5, first.sub(ground))).toVar();
        const stoop = floor(mod(r2.y.div(8), 2)).toVar(), lift = stoop.mul(1.05).toVar();

        const V = vec3(dot(view, T), view.y, dot(view, n).negate().max(0.04)).toVar();
        const S = vec3(dot(sky.sunDir, T), sky.sunDir.y, dot(sky.sunDir, n).max(0.02)).toVar();

        // the grid of openings: whole bays along the wall, whole floors up it
        const bw = len.div(max(bays, 1)).toVar(), cu = u.div(bw).toVar(), iu = floor(cu).toVar(), fu = cu.sub(iu).mul(bw).toVar();
        const cv = p.y.sub(first).div(storey).toVar(), iv = select(under.greaterThan(0.5), float(-1), floor(cv)).toVar();
        const ch = select(under.greaterThan(0.5), first.sub(ground), storey).toVar();
        const fv = select(under.greaterThan(0.5), yg, cv.sub(floor(cv)).mul(storey)).toVar();
        const inGrid = step(ground, p.y).mul(step(cv, floors)).mul(step(0.5, bays)).toVar();
        const rnd = h2(iu.add(seed.mul(91)), iv.add(seed.mul(37)).add(max(r2.w, 0).mul(0.01))).toVar();
        const shopZone = under.mul(step(0.5, low)).toVar(); // the ground floor is drawn by other rules
        const isDoor = under.mul(step(abs(iu.sub(r2.x)), 0.5)).mul(oneMinus(step(0.5, low).mul(oneMinus(step(1.5, low).mul(step(low, 2.5)))))).toVar();
        inGrid.mulAssign(oneMinus(shopZone)).mulAssign(oneMinus(isDoor));

        const ww = min(f5.x.mul(mix(float(1), float(0.86), step(face, 1.5))), bw.sub(mix(float(0.36), float(0.05), curtain))).max(0.3).toVar();
        const wh = min(f5.y, ch.sub(f5.z).sub(mix(float(0.28), float(0.02), curtain))).max(0.4).toVar();
        const sill = min(f5.z.add(under.mul(lift)), ch.sub(wh).sub(0.1)).max(0.05).toVar();
        const x0 = bw.sub(ww).mul(0.5).toVar(), x1 = x0.add(ww).toVar(), v0 = sill, v1 = sill.add(wh).toVar();
        const arch = f5.w;
        const crown = (x: N): N => { // how far the head of the opening drops at x
          const k = clamp(x.sub(x0.add(x1).mul(0.5)).div(ww.mul(0.5)), -1, 1), k2 = k.mul(k);
          return select(arch.lessThan(0.5), float(0), select(arch.lessThan(1.5), k2.mul(ww).mul(0.10), select(arch.lessThan(2.5), oneMinus(sqrt(max(oneMinus(k2), 0))).mul(ww).mul(0.5), abs(k).pow(1.61).mul(ww).mul(0.72))));
        };
        const open = (x: N, v: N, grow: N, du_: N, dv_: N): N => cover(x, x0.sub(grow), x1.add(grow), du_).mul(cover(v, v0.sub(grow), v1.add(grow).sub(crown(x)), dv_));
        // openings.ts asks the same question, for what hangs round the windows
        const keep = step(lotNode(iu, float(90), rowId), oneMinus(shed.mul(0.45))).mul(step(float(0.06).mul(step(face, 2.5)), lotNode(iu, iv, rowId))).toVar();
        const win = open(fu, fv, float(0), du, dv).mul(inGrid).mul(keep).toVar();

        // --- what is drawn round it, on the face of the wall
        const sur = f6.w, framed = step(0.5, sur).mul(oneMinus(step(1.5, sur).mul(step(sur, 2.5)))), hooded = step(1.5, sur);
        const ring = open(fu, fv, float(0.12), du, dv).mul(framed);
        const lintel = cover(fu, x0.sub(0.14), x1.add(0.14), du).mul(cover(fv, v1.sub(crown(fu)), v1.add(0.24).sub(crown(fu).mul(0.6)), dv)).mul(hooded);
        const shelf = cover(fu, x0.sub(0.12), x1.add(0.12), du).mul(cover(fv, v0.sub(0.12), v0, dv)).mul(step(0.5, sur));
        const outer = max(ring, max(lintel, shelf)).mul(inGrid).mul(keep).mul(mix(float(0.6), float(1), step(1.5, face))).toVar();
        const lines = cover(fv, float(0), float(0.2), dv).mul(step(0, cv)).mul(step(cv, floors.add(0.1))).mul(f7.y).mul(step(f7.y, 1.5)).mul(oneMinus(own)).mul(step(1.5, face));
        // the upper floors of an Alpine house boarded in dark wood: a band of 2 or more says from which floor up
        const boards = step(1.5, f7.y).mul(step(first.add(storey.mul(f7.y.sub(2))).sub(0.25), p.y)).toVar();
        const gapB = line(abs(fract(u.div(0.17)).sub(0.5)).sub(0.5).mul(0.17), 0.012, du).mul(near), plank = h2(floor(u.div(0.17)), seed.mul(31));
        col.assign(mix(col, vec3(0.125, 0.066, 0.032).mul(plank.mul(0.5).add(0.75)).mul(mix(float(0.8), float(1.15), grime)).mul(oneMinus(gapB.mul(0.65))), boards));
        rough.assign(mix(rough, float(0.8), boards));
        // a dressed ground floor: courses cut deep, a paler stone
        const course = fract(yg.div(0.46)), groove = under.mul(f7.z).mul(step(0.5, face)).mul(oneMinus(shopZone));
        const cut = line(course.sub(0.5).abs().sub(0.5), 0.045, fwidth(yg).div(0.46).max(1e-4)).mul(groove).mul(near);
        col.assign(mix(col, mix(wall, trimC, 0.6).mul(mix(float(0.9), float(1.05), grime)), groove.mul(0.55)));
        col.mulAssign(oneMinus(cut.mul(0.45)));
        // half columns between the bays of a grand front
        const pil = classical.mul(oneMinus(own)).mul(step(1.5, face)).mul(step(1.5, bays)).toVar(), pu = min(fu, bw.sub(fu)).toVar(), shaft = cover(pu, float(-1), float(0.36), du).mul(pil).toVar();
        col.assign(mix(col, trimC.mul(mix(float(0.88), float(1.04), grime)), max(outer.sub(win).max(0).mul(oneMinus(shed)), max(lines, shaft)).mul(0.94)));
        const bulge = select(fu.lessThan(bw.mul(0.5)), fu, fu.sub(bw)).div(0.36).clamp(-1, 1);
        N0.assign(normalize(mix(N0, n.add(T.mul(bulge.mul(0.9))), shaft)));
        // shutters folded back against the wall
        const sh = f4.w.mul(oneMinus(under.mul(step(0.5, f7.z)))).toVar(), sw = min(ww.mul(0.5), bw.sub(ww).mul(0.5).sub(0.05)).max(0).toVar();
        const edge = max(x0.sub(fu), fu.sub(x1)).toVar(), leaf = cover(edge, float(0.02), sw, du).mul(cover(fv, v0.sub(0.03), v1.add(0.03), dv)).mul(inGrid).mul(keep).mul(sh).mul(step(0.22, sw)).toVar();
        const slat = fract(fv.div(0.075)), rail = max(line(fv.sub(v0.add(v1).mul(0.5)), 0.05, dv), max(cover(edge, float(0), float(0.07), du), cover(edge, sw.sub(0.05), float(9), du)));
        col.assign(mix(col, accent.mul(mix(slat.mul(0.55).add(0.55), float(1), max(rail, oneMinus(near)))), leaf));
        rough.assign(mix(rough, float(0.55), leaf));
        // the shadow a sill, a lintel or a frame lays on the wall below it
        const soft = smoothstep(0.42, 0.0, v0.sub(0.12).sub(fv)).mul(step(fv, v0.sub(0.12))).mul(cover(fu, x0.sub(0.1), x1.add(0.1), du)).mul(step(0.5, sur)).mul(inGrid).mul(keep);
        col.mulAssign(oneMinus(soft.mul(0.22)));

        // --- through the opening: the reveal, then the glass set back in it
        const D = f6.z.mul(select(face.lessThan(1.5), float(0.8), float(1))).toVar();
        const qx = fu.add(V.x.div(V.z).mul(D)).toVar(), qy = fv.add(V.y.div(V.z).mul(D)).toVar();
        const pane = win.mul(open(qx, qy, float(0), du, dv)).toVar(), jamb = win.sub(pane).max(0).toVar();
        const hitX = fu.add(S.x.div(S.z).mul(D)), sunQx = qx.add(S.x.div(S.z).mul(D)), sunQy = qy.add(S.y.div(S.z).mul(D));
        const sunPane = open(sunQx, sunQy, float(0.0), du.add(0.02), dv.add(0.02)).toVar();
        void hitX;

        // panes, sash bars and the frame round them
        const cols = max(f6.x, 1), rowsN = max(f6.y, 1), gx = qx.sub(x0).div(ww).mul(cols), gy = qy.sub(v0).div(wh).mul(rowsN);
        const bar = max(line(abs(fract(gx).sub(0.5)).sub(0.5).mul(ww.div(cols)), 0.022, du), line(abs(fract(gy).sub(0.5)).sub(0.5).mul(wh.div(rowsN)), 0.022, dv)).toVar();
        const rim = oneMinus(cover(qx, x0.add(0.06), x1.sub(0.06), du).mul(cover(qy, v0.add(0.07), v1.sub(0.06).sub(crown(qx)), dv)));
        const frame = max(bar, rim).mul(mix(float(1), float(0.0), curtain)).toVar();

        // --- a room behind each pane, found by carrying the ray on
        const room = vec3(bw, ch, mix(float(3.6), float(6), h1(rnd.add(1)))).toVar(), q = vec3(qx, qy, 0).toVar();
        const tx = select(V.x.greaterThan(0), room.x.sub(q.x), q.x.negate()).div(select(abs(V.x).lessThan(1e-3), float(1e-3), V.x));
        const ty = select(V.y.greaterThan(0), room.y.sub(q.y), q.y.negate()).div(select(abs(V.y).lessThan(1e-3), float(1e-3), V.y));
        const tz = room.z.div(V.z), tt = min(tx, min(ty, tz)).toVar(), hit = q.add(V.mul(tt)).toVar();
        const paint = mix(vec3(0.62, 0.57, 0.48), mix(vec3(0.50, 0.55, 0.58), vec3(0.60, 0.46, 0.36), h1(rnd.add(2))), h1(rnd.add(4))).toVar();
        const surf = select(tt.equal(tz), paint.mul(0.8), select(tt.equal(ty), select(V.y.greaterThan(0), vec3(0.72), vec3(0.24, 0.16, 0.10)), paint)).toVar();
        // a picture on the back wall, furniture against it, a lamp under the ceiling
        const pic = step(abs(hit.x.sub(room.x.mul(h1(rnd.add(21)).mul(0.4).add(0.3)))), h1(rnd.add(22)).mul(0.4).add(0.15)).mul(step(abs(hit.y.sub(1.65)), 0.32)).mul(step(room.z.sub(0.05), hit.z));
        surf.assign(mix(surf, mix(vec3(0.10, 0.16, 0.20), vec3(0.42, 0.18, 0.10), h1(rnd.add(23))), pic));
        const furn = step(hit.y, h1(floor(hit.x.mul(1.3)).add(rnd.mul(17))).mul(1.5).add(0.2)).mul(step(room.z.mul(0.55), hit.z));
        surf.assign(mix(surf, surf.mul(vec3(0.32, 0.28, 0.26)), furn));
        const depthFade = float(1).div(hit.z.mul(0.55).add(1).pow(1.5));
        const work = max(curtain, step(3.55, storey).mul(step(1.6, ww))).toVar();
        const lampOn = step(h1(rnd.add(31)), mix(float(0.40), float(0.55), work)).toVar();
        const warm = mix(vec3(1.0, 0.60, 0.28), vec3(0.95, 0.88, 0.76), h1(rnd.add(8)).mul(0.6).add(work.mul(0.4)));
        const level = h1(rnd.add(33)).mul(0.9).add(0.35);
        const inside = surf.mul(depthFade.mul(float(sky.day).mul(0.052))).add(surf.mul(warm).mul(lampOn).mul(level).mul(lamps.add(0.004)).mul(oneMinus(hit.z.div(room.z).mul(0.45)))).toVar();
        // blinds and curtains
        const cl = h1(rnd.add(6)), drop = v1.sub(qy).div(wh), blind = step(drop, cl.mul(1.25).sub(0.5)).mul(oneMinus(curtain.mul(0.6)));
        const drape = step(min(qx.sub(x0), x1.sub(qx)).div(ww), h1(rnd.add(9)).mul(0.34).sub(0.06)).mul(oneMinus(blind)).mul(oneMinus(work));
        const cloth = mix(vec3(0.74, 0.71, 0.64), vec3(0.55, 0.50, 0.45), h1(rnd.add(12))).mul(mix(float(1), sin(qx.mul(70)).mul(0.12).add(0.9), drape.mul(near)));
        inside.assign(mix(inside, cloth.mul(float(sky.day).mul(0.085).add(warm.mul(lampOn).mul(level).mul(lamps).mul(0.8))), max(blind, drape).mul(oneMinus(church))));
        // coloured glass, dull from outside by day and glowing from within at night
        const gem = h2(floor(qx.mul(5)), floor(qy.mul(4).add(floor(qx.mul(5)).mul(0.5)))), lead = max(line(abs(fract(qx.mul(5)).sub(0.5)).sub(0.5), 0.05, du.mul(5)), line(abs(fract(qy.mul(4)).sub(0.5)).sub(0.5), 0.05, dv.mul(4)));
        const jewel = mix(mix(vec3(0.04, 0.09, 0.42), vec3(0.45, 0.03, 0.03), step(0.35, gem)), mix(vec3(0.50, 0.32, 0.04), vec3(0.03, 0.26, 0.10), step(0.82, gem)), step(0.62, gem)).mul(oneMinus(lead.mul(0.9)));
        inside.assign(mix(inside, jewel.mul(lamps.mul(1.3).add(float(sky.day).mul(0.012))), church));

        const wb = h2(iu.mul(3.1).add(seed), iv.mul(1.7)).sub(0.5).mul(0.012), wc = h2(iv.mul(2.3), iu.add(seed.mul(9))).sub(0.5).mul(0.012);
        const gN = normalize(n.add(T.mul(wb)).add(vec3(0, 1, 0).mul(wc))).toVar();
        const glass = pane.mul(oneMinus(frame)).toVar();
        const coat = mix(vec3(1), wall.mul(2.6).clamp(0, 1.4), curtain).toVar();
        const facing = float(1).sub(max(dot(view.negate(), n), 0)).pow(5);
        const fres = facing.mul(0.94).add(mix(float(0.055), float(0.24), curtain)).toVar();
        const shade = smoothstep(0.0, 0.32, v1.sub(qy)).mul(0.5).add(0.5);
        emit.addAssign(inside.mul(coat).mul(shade).mul(oneMinus(fres)).mul(glass));
        const stuff = mix(wall, trimC, step(0.5, sur).mul(0.7));
        col.assign(mix(col, stuff.mul(0.82), jamb));
        N0.assign(normalize(mix(N0, select(abs(qx.sub(clamp(qx, x0, x1))).greaterThan(abs(qy.sub(clamp(qy, v0, v1)))), T.mul(select(qx.greaterThan(x1), float(-1), float(1))), vec3(0, select(qy.greaterThan(v1), float(-1), float(1)), 0)), jamb.mul(0.85))));
        col.assign(mix(col, sash.mul(mix(float(0.75), float(1), shade)), pane.mul(frame)));
        rough.assign(mix(rough, float(0.5), pane.mul(frame)));
        col.assign(mix(col, coat.mul(fres), glass));
        rough.assign(mix(rough, mix(float(0.045), float(0.22), church), glass));
        metal.assign(mix(metal, float(1), glass));
        N0.assign(normalize(mix(N0, gN, glass)));
        sunny.assign(mix(sunny, sunPane, pane));
        ao.mulAssign(mix(float(1), shade.mul(0.5).add(0.45), pane)).mulAssign(oneMinus(jamb.mul(0.35)));

        // a glass wall is glass all over: bars between the panes, a darker panel at each floor's edge
        const gridded = curtain.mul(inGrid).toVar(), spandrel = gridded.mul(oneMinus(cover(fv, v0, v1, dv))).toVar();
        const bars = max(line(min(fu, bw.sub(fu)), 0.035, du), max(line(fv.sub(v0), 0.03, dv), line(min(fv, ch.sub(fv)), 0.03, dv))).mul(gridded).toVar();
        col.assign(mix(col, coat.mul(fres.mul(0.75)), spandrel));
        rough.assign(mix(rough, float(0.12), spandrel));
        metal.assign(mix(metal, float(1), spandrel));
        N0.assign(normalize(mix(N0, gN, spandrel)));
        col.assign(mix(col, trimC, bars));
        metal.assign(mix(metal, float(0.4), bars));
        rough.assign(mix(rough, float(0.4), bars));
        emit.mulAssign(oneMinus(bars));

        // --- the way in
        const dw = min(mix(float(0.52), float(0.78), step(3.5, type).add(step(2.5, type)).min(1)), bw.mul(0.42)), dc = fu.sub(bw.mul(0.5)).toVar(), dh = min(mix(float(2.15), float(3.0), step(2.5, type)), first.sub(ground).sub(lift).sub(0.35)).toVar();
        const dq = dc.add(V.x.div(V.z).mul(0.22)).toVar(), dy = yg.sub(lift).add(V.y.div(V.z).mul(0.22)).toVar();
        const hole = cover(dc, dw.negate(), dw, du).mul(cover(yg.sub(lift), float(-0.02), dh.add(0.42), dv)).mul(isDoor).toVar(), about = cover(dc, dw.negate().sub(0.16), dw.add(0.16), du).mul(cover(yg.sub(lift), float(-0.02), dh.add(0.62), dv)).mul(isDoor);
        const slab = cover(dq, dw.negate(), dw, du).mul(cover(dy, float(-0.05), dh, dv)).toVar(), transom = cover(dq, dw.negate().add(0.04), dw.sub(0.04), du).mul(cover(dy, dh.add(0.07), dh.add(0.38), dv));
        const px = abs(dq).div(dw), panel = cover(px.sub(0.5).abs(), float(-1), float(0.30), du.div(dw)).mul(cover(fract(dy.div(dh).mul(2.6)).sub(0.5).abs(), float(-1), float(0.38), dv.div(dh).mul(2.6)));
        col.assign(mix(col, trimC, about.mul(oneMinus(hole))));
        col.assign(mix(col, mix(trimC.mul(0.45), accent.mul(panel.mul(0.25).add(0.8)), slab), hole));
        col.assign(mix(col, vec3(0.06), hole.mul(transom)));
        emit.assign(mix(emit, vec3(0), about));
        emit.addAssign(vec3(1, 0.62, 0.3).mul(hole).mul(transom).mul(lamps).mul(0.5));
        metal.mulAssign(oneMinus(about));
        rough.assign(mix(rough, mix(float(0.45), float(0.08), transom), hole));
        N0.assign(normalize(mix(N0, n, about)));
        sunny.mulAssign(oneMinus(hole.mul(0.7)));
        ao.mulAssign(oneMinus(hole.mul(0.3)));

        // a small window under a gable's peak
        const gu = u.sub(len.mul(0.5)), gyA = p.y.sub(first.add(floors.mul(storey))).sub(0.55), aw = cover(gu, float(-0.42), float(0.42), du).mul(cover(gyA, float(0), float(1.05), dv)).mul(attic).toVar();
        const aring = cover(gu, float(-0.54), float(0.54), du).mul(cover(gyA, float(-0.12), float(1.17), dv)).mul(attic), abar = max(line(gu, 0.025, du), line(gyA.sub(0.52), 0.025, dv));
        col.assign(mix(col, trimC, aring));
        col.assign(mix(col, mix(vec3(fres), sash, abar), aw));
        metal.assign(mix(metal, oneMinus(abar), aw));
        rough.assign(mix(rough, float(0.06), aw));

        // --- a garage beside the door, a lobby, or shops
        If(shopZone.greaterThan(0.5), () => {
          const zone = first.sub(ground).toVar();
          If(low.greaterThan(1.5).and(low.lessThan(2.5)), () => {
            const left = step(0.5, r2.x), room_ = len.sub(bw), at = mix(bw.add(room_.mul(0.5)), room_.mul(0.5), left), hw = min(room_.mul(0.42), 1.35).max(0.9);
            const g0 = u.sub(at).toVar(), gq = g0.add(V.x.div(V.z).mul(0.28)).toVar(), yq = yg.add(V.y.div(V.z).mul(0.28)).toVar(), gh = min(zone.sub(0.45), 2.25);
            const hole2 = cover(g0, hw.negate(), hw, du).mul(cover(yg, float(-1), gh, dv)).toVar(), lid = cover(gq, hw.negate(), hw, du).mul(cover(yq, float(-1), gh, dv)), rib = max(line(fract(yq.div(0.52)).sub(0.5), 0.03, dv.div(0.52)), line(fract(gq.div(0.68).add(0.5)).sub(0.5), 0.025, du.div(0.68)).mul(0.6));
            const tone = mix(mix(trimC, vec3(0.62, 0.60, 0.55), 0.4), accent.mul(1.4).add(0.02), step(0.62, h1(seed.add(41))));
            const round = cover(g0, hw.negate().sub(0.13), hw.add(0.13), du).mul(cover(yg, float(-1), gh.add(0.15), dv));
            col.assign(mix(col, trimC, round));
            col.assign(mix(col, mix(trimC.mul(0.35), tone.mul(oneMinus(rib.mul(0.35).mul(near))), lid), hole2));
            rough.assign(mix(rough, float(0.55), hole2));
            sunny.mulAssign(oneMinus(hole2.mul(0.55)));
            ao.mulAssign(oneMinus(hole2.mul(0.25)));
            N0.assign(normalize(mix(N0, n, round)));
          }).Else(() => {
            // plate glass between piers, a stall riser under it, a fascia over it, a lit room full of goods
            const lobby = step(2.5, low).toVar(), many = select(lobby.greaterThan(0.5), max(floor(len.div(4.2).add(0.5)), 1), max(units, 1)).toVar();
            const w_ = len.div(many).toVar(), si = floor(u.div(w_)).clamp(0, many.sub(1)).toVar(), sx = u.sub(si.mul(w_)).toVar(), sr = h2(si.add(3), seed.mul(77)).toVar();
            const shop = rowAt(int(r2.w.add(si).add(0.5)), 0).toVar(), hue = mix(shop.rgb, trimC.mul(0.35), lobby).toVar(), sort = shop.w;
            const headY = zone.sub(mix(float(0.95), float(0.7), lobby)).toVar(), riser = mix(select(sort.lessThan(3.5), float(0.5), float(0.3)), float(0.06), lobby);
            const gq = sx.add(V.x.div(V.z).mul(0.18)).toVar(), yq = yg.add(V.y.div(V.z).mul(0.18)).toVar();
            const mid = w_.mul(0.5).add(select(sr.lessThan(0.33), w_.mul(-0.28), select(sr.lessThan(0.66), w_.mul(0.28), float(0)))).toVar();
            const span = cover(sx, float(0.2), w_.sub(0.2), du).mul(cover(yg, float(0), headY, dv)).toVar(), behind = cover(gq, float(0.2), w_.sub(0.2), du).mul(cover(yq, float(-1), headY, dv));
            const dr = cover(gq, mid.sub(0.52), mid.add(0.52), du).toVar(), plate = cover(yq, riser, headY.sub(0.06), dv).mul(oneMinus(dr)).add(dr.mul(cover(yq, float(0.12), float(2.2), dv))).toVar();
            const cellW = w_.div(max(floor(w_.div(1.7)), 1));
            const mull = max(line(abs(fract(gq.div(cellW)).sub(0.5)).sub(0.5).mul(cellW), 0.03, du), max(line(abs(gq.sub(mid)).sub(0.54), 0.045, du), line(yq.sub(2.3), 0.035, dv))).toVar();
            const g2 = span.mul(behind).mul(plate).mul(oneMinus(mull)).toVar();
            const skinC = mix(hue.mul(1.1).add(0.006), wall.mul(0.9), lobby.mul(0.6)).toVar();
            // goods on shelves for a shop, tables and lamps for somewhere to eat, a pale empty hall for a lobby
            const depth = max(V.z, 0.08), back = mix(float(2.6), float(6.5), lobby), sy = yq.add(V.y.div(depth).mul(back)).toVar(), sX = gq.add(V.x.div(depth).mul(back)).toVar(), eat = step(sort, 2.5).mul(oneMinus(lobby)).toVar();
            // shelves of things of many widths and heights, a few to a row in one colour, darker toward the back of each shelf
            const rowN = floor(sy.div(0.42)), gx2 = sX.mul(mix(float(3), float(7), h1(rowN.add(sr.mul(13))))), id2 = floor(gx2), one = h2(id2.add(sr.mul(31)), rowN).toVar(), up = fract(sy.div(0.42));
            const thing = step(up, one.mul(0.45).add(0.35)).mul(step(0.12, fract(gx2).mul(oneMinus(fract(gx2))).mul(4))).mul(step(0.12, one)), brand = h2(floor(id2.div(3)), rowN.add(sr.mul(7))).toVar();
            const ware = mix(mix(vec3(0.62, 0.54, 0.42), vec3(0.20, 0.15, 0.11), step(0.4, brand)), mix(vec3(0.40, 0.13, 0.08), vec3(0.16, 0.24, 0.27), step(0.85, brand)), step(0.7, brand)).mul(one.mul(0.5).add(0.6));
            const board2 = step(0.93, up), wallC = mix(vec3(0.50, 0.44, 0.35), vec3(0.30, 0.25, 0.21), h1(sr.add(17)));
            const stock = select(sy.greaterThan(2.1), wallC, mix(wallC.mul(0.42).mul(up.mul(0.6).add(0.55)), mix(ware, wallC.mul(1.15), board2), max(thing, board2))).mul(mix(float(0.75), float(1.15), smoothstep(0, 2.4, sy)));
            const hall = mix(mix(vec3(0.34, 0.20, 0.12), vec3(0.50, 0.42, 0.32), h1(sr.add(5))), vec3(0.62, 0.58, 0.50), lobby).mul(mix(float(0.35), float(1), smoothstep(0.6, 1.4, sy)));
            const bulb = smoothstep(0.16, 0.05, length(vec2(fract(sX.div(1.4)).sub(0.5).mul(1.4), sy.sub(2.35)))).mul(eat);
            const lit = mix(stock, hall, max(eat, lobby)).mul(vec3(1, 0.84, 0.62)).mul(lamps.mul(mix(float(1.25), float(0.9), lobby)).add(float(sky.day).mul(0.040)).add(0.02)).add(vec3(1, 0.7, 0.35).mul(bulb).mul(lamps.mul(3).add(0.12)));
            const shut = step(0.88, h1(sr.add(9))).mul(dark).mul(oneMinus(lobby));
            const f = facing.mul(0.95).add(0.055);
            const board = cover(yg, headY.add(0.08), zone.sub(0.08), dv).mul(cover(sx, float(0.06), w_.sub(0.06), du)).mul(oneMinus(lobby));
            const body = mix(skinC, mix(skinC, hue, 0.7), board).mul(mix(float(0.85), float(1), grime)).toVar();
            col.assign(mix(mix(body, body.mul(0.5), span.mul(oneMinus(behind))), vec3(f), g2));
            col.assign(mix(col, mix(vec3(0.05), hue, 0.35), span.mul(behind).mul(plate).mul(mull)));
            rough.assign(mix(float(0.5), float(0.04), g2));
            metal.assign(g2);
            emit.assign(lit.mul(oneMinus(shut.mul(0.85))).mul(oneMinus(f)).mul(g2));
            N0.assign(n);
            sunny.assign(oneMinus(span.mul(0.45)));
            ao.assign(smoothstep(headY.add(0.4), headY.sub(1.4), yg).mul(0.25).add(0.72));
          });
        });
      });
    }).Else(() => { // ------------------------------------------------------------ roofs, trim, ironwork, timber
      const f1 = rec(1).toVar(), roof = f1.rgb;
      const pitched = step(0.5, kind).mul(step(kind, 1.5)).toVar(), flat = step(1.5, kind).mul(step(kind, 2.5)).toVar();
      const tr = step(3.5, kind).mul(step(kind, 4.5)), iron = step(4.5, kind).mul(step(kind, 5.5)).toVar(), acc = step(5.5, kind).mul(step(kind, 6.5)), wood = step(6.5, kind).mul(step(kind, 7.5)).toVar();
      const lay = select(pitched.greaterThan(0.5), f1.w, select(wood.greaterThan(0.5), float(15), float(14)));
      const s = sampleLayer(L, select(pitched.greaterThan(0.5), wallA.xy.div(vec2(1.7, 2.2)), select(wood.greaterThan(0.5), vec2(p.y, dot(p, T)).div(1.6), p.xz.div(5))), int(lay.add(0.5)));
      const amt = near.mul(select(pitched.add(wood).greaterThan(0.5), float(0.95), select(flat.greaterThan(0.5), float(0.6), float(0.15)))).toVar();
      const tone = texture(noiseTexture(), p.xz.div(17)).r.mul(0.35).add(0.82);
      const base = mix(mix(roof, trimC, tr), mix(mix(vec3(0.045, 0.047, 0.05), rec(4).rgb.mul(1.3).add(0.01), acc), vec3(0.17, 0.10, 0.055), wood), max(iron, max(acc, wood)));
      col.assign(base.mul(tone).mul(mix(vec3(1), s.tint, amt)));
      // water stands and dries on a flat roof
      col.mulAssign(mix(float(1), smoothstep(0.25, 0.75, texture(noiseTexture(), p.xz.div(9).add(seed)).g).mul(0.35).add(0.72), flat));
      col.mulAssign(mix(float(1), grime.mul(0.3).add(0.82), tr));
      rough.assign(mix(float(0.86), s.relief.z, amt));
      const along = normalize(mix(vec3(1, 0, 0), T, step(0.02, abs(n.x).add(abs(n.z))))), fall = normalize(vec3(n.x.mul(n.y), n.y.mul(n.y).sub(1), n.z.mul(n.y)).add(vec3(0, 0, 1e-4)));
      N0.assign(normalize(mix(n, normalize(n.add(along.mul(s.relief.x)).add(fall.mul(s.relief.y))), amt)));
      // what landmarks add: 8 domes and spires in sheet metal, 9 gilding, 10 a lighthouse's lit glass, 11 glass, 12 brick chimneys
      If(kind.greaterThan(7.5), () => {
        const is = (k: number): N => step(abs(kind.sub(k)), 0.5), old = texture(noiseTexture(), vec2(dot(p, T).div(7).add(p.y.div(13)), p.y.div(23))).r;
        const seam = line(abs(fract(wallA.x.div(0.62)).sub(0.5)).sub(0.5).mul(0.62), 0.02, fwidth(wallA.x).max(1e-3)).mul(near), pale = rec(4).rgb;
        const mirror = float(1).sub(abs(dot(view, n))).pow(5).mul(0.94).add(0.07).clamp(0, 1).toVar(), lamp = is(10), glazing = max(is(11), lamp);
        const course2 = line(abs(fract(p.y.div(0.075)).sub(0.5)).sub(0.5).mul(0.075), 0.006, dv).mul(near);
        col.assign(pale.mul(old.mul(0.5).add(0.72)).mul(oneMinus(seam.mul(0.35))).mul(is(8)).add(vec3(0.95, 0.60, 0.18).mul(old.mul(0.25).add(0.8)).mul(is(9))).add(vec3(mirror).mul(glazing)).add(vec3(0.21, 0.075, 0.045).mul(old.mul(0.5).add(0.7)).mul(oneMinus(course2.mul(0.3))).mul(is(12))));
        rough.assign(float(0.52).mul(is(8)).add(float(0.28).mul(is(9))).add(float(0.06).mul(glazing)).add(float(0.9).mul(is(12))));
        metal.assign(float(0.12).mul(is(8)).add(is(9)).add(glazing));
        emit.assign(vec3(0.03, 0.036, 0.036).mul(float(sky.day)).mul(is(11)).mul(oneMinus(mirror)).add(vec3(1, 0.82, 0.5).mul(lamps.mul(6).add(float(sky.day).mul(0.25))).mul(lamp)));
        N0.assign(n);
      });
    });
    pN.assign(N0);
    pR.assign(rough);
    pM.assign(metal);
    pE.assign(emit.add(col.mul(oneMinus(metal)).mul(lampLight(p.add(n.mul(1.2)), p.y.sub(f8.x)))));
    pA.assign(ao);
    pS.assign(sunny);
    return vec4(max(col, vec3(0)), 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.metalnessNode = pM;
  mat.emissiveNode = pE;
  mat.aoNode = pA;
  mat.receivedShadowNode = ((shade: N) => shade.mul(pS)) as never;
  return mat;
}
