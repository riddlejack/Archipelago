// Buildings: one mesh for the whole place, dressed by one shader from a row of facts per building.
// Windows, floors, frames, rooms behind the glass, shopfronts and roof tiles are all worked out per pixel.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, clamp, dot, float, floor, fract, fwidth, int, ivec2, length, max, min, mix, normalize, oneMinus, positionWorld, property, reflect, select, sin,
  smoothstep, step, texture, textureLoad, transformNormalToView, varying, vec2, vec3, vec4,
} from './nodes';
import type { Source, WorldDoc } from './load';
import { sampleLayer, type Layers } from './terrain';
import type { Sky } from './sky';
import { noiseTexture } from './noise';
import { lampLight } from './lamplight';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const h1 = (n: N): N => fract(sin(n.mul(127.1)).mul(43758.5453));
const h2 = (a: N, b: N): N => fract(sin(a.mul(127.1).add(b.mul(311.7))).mul(43758.5453));

/** Share of a pixel of width w that lies in [a, b], for a box edge that never shimmers. */
const cover = (x: N, a: N, b: N, w: N): N => clamp(min(x.add(w.mul(0.5)), b).sub(max(x.sub(w.mul(0.5)), a)).div(w), 0, 1);

export class Buildings {
  readonly group = new THREE.Group();
  facts!: Float32Array;
  spans!: Float32Array;
  stride = 16;

  static async load(src: Source, doc: WorldDoc, layers: Layers, sky: Sky): Promise<Buildings> {
    const out = new Buildings(), b = doc.buildings;
    if (!b) return out;
    const [pos, nor, uv, kind, idx, bid, facts, spans] = await Promise.all([b.position, b.normal, b.uv, b.kind, b.index, b.building, b.facts, b.spans].map((f) => src.bin(f)));
    out.facts = new Float32Array(facts);
    out.spans = new Float32Array(spans);
    out.stride = b.stride;
    const P = new THREE.BufferAttribute(new Float32Array(pos), 3), n8 = new Int8Array(nor), k8 = new Uint8Array(kind);
    const nk = new Int8Array(b.vertices * 4);
    for (let i = 0; i < b.vertices; i++) {
      nk[i * 4] = n8[i * 3]; nk[i * 4 + 1] = n8[i * 3 + 1]; nk[i * 4 + 2] = n8[i * 3 + 2]; nk[i * 4 + 3] = k8[i];
    }
    const h = new Uint16Array(uv), id = new Uint16Array(bid), wall = new Float32Array(b.vertices * 4);
    for (let i = 0; i < b.vertices; i++) {
      wall[i * 4] = THREE.DataUtils.fromHalfFloat(h[i * 3]); wall[i * 4 + 1] = THREE.DataUtils.fromHalfFloat(h[i * 3 + 1]); wall[i * 4 + 2] = THREE.DataUtils.fromHalfFloat(h[i * 3 + 2]);
      wall[i * 4 + 3] = id[i];
    }
    const NK = new THREE.BufferAttribute(nk, 4, true), WL = new THREE.BufferAttribute(wall, 4), index = new Uint32Array(idx);
    // 256 buildings a row: some devices stop at 8192 texels a side
    const rows = Math.ceil(b.count / 256), padded = new Float32Array(rows * 256 * 16);
    padded.set(out.facts);
    const ft = new THREE.DataTexture(padded, 1024, rows, THREE.RGBAFormat, THREE.FloatType);
    ft.needsUpdate = true;
    const mat = facadeMaterial(ft, layers, sky);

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

function facadeMaterial(facts: THREE.DataTexture, L: Layers, sky: Sky): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const wallA = attribute('wall', 'vec4') as N, nk = attribute('nk', 'vec4') as N;
  const which = int(wallA.w.add(0.5));
  const row = (c: number) => varying(textureLoad(facts, ivec2(which.mod(256).mul(4).add(c), which.div(256)), int(0))) as N;
  const f0 = row(0), f1 = row(1), f2 = row(2), f3 = row(3);
  const uv = varying(wallA.xyz) as N, gn = varying(nk.xyz) as N, kindV = varying(nk.w.mul(127)) as N;
  const pN = property('vec3', 'bN'), pR = property('float', 'bR'), pM = property('float', 'bM'), pE = property('vec3', 'bE'), pA = property('float', 'bA');

  mat.colorNode = Fn(() => {
    const p = positionWorld.toVar(), dist = length(p.sub(cameraPosition)).toVar(), n = normalize(gn).toVar();
    const view = normalize(p.sub(cameraPosition)).toVar();
    const wall = f0.rgb.toVar(), style = floor(f0.w.add(0.5)).toVar(), roof = f1.rgb, seed = f1.w.toVar();
    const fh = f2.x.toVar(), ground = f2.y, topY = f2.z, shop = f2.w, base = f3.y;
    const kind = floor(kindV.add(0.5)).toVar();
    const col = vec3(wall).toVar(), N0 = n.toVar(), rough = float(0.88).toVar(), metal = float(0).toVar(), emit = vec3(0).toVar(), ao = float(1).toVar();
    const near = smoothstep(260, 40, dist).toVar();
    const T = normalize(vec3(n.z, 0, n.x.negate()).add(vec3(1e-5, 0, 0))).toVar();
    const grime = texture(noiseTexture(), vec2(uv.x.div(19), p.y.div(31))).r;

    If(kind.lessThan(0.5), () => { // ------------------------------------------------ a wall
      const u = uv.x, y = p.y.sub(ground).toVar(), len = max(uv.z, 0.5), H = max(topY.sub(ground), 2.2);
      const duv = vec2(fwidth(u), fwidth(p.y)).max(1e-4).toVar();

      // skin
      const skin = select(style.lessThan(0.5), select(seed.lessThan(0.55), float(17), select(seed.lessThan(0.8), float(18), float(16))),
        select(style.lessThan(1.5), select(wall.r.greaterThan(wall.b.mul(1.7)), float(16), select(seed.lessThan(0.5), float(18), float(19))),
          select(style.lessThan(3.5), float(23), select(style.lessThan(4.5), select(seed.lessThan(0.6), float(22), float(23)),
            select(style.lessThan(5.5), select(seed.lessThan(0.8), float(18), float(19)), select(style.lessThan(6.5), float(19), float(23))))))).toVar();
      const s = sampleLayer(L, vec2(u, p.y.negate()).div(2), int(skin));
      const amt = near.mul(0.9);
      col.assign(wall.mul(mix(vec3(1), s.tint, amt)));
      const rel = s.relief.xy.mul(amt).toVar();
      rough.assign(mix(float(0.88), s.relief.z, near));
      // rain and years: darker under edges and near the pavement, streaks between
      const streak = texture(noiseTexture(), vec2(u.div(2.3), p.y.div(40))).b;
      col.mulAssign(mix(float(0.86), float(1.07), grime).mul(mix(float(1), streak.mul(0.3).add(0.82), 0.5)));
      col.mulAssign(mix(float(0.70), float(1), smoothstep(-0.1, 1.6, y)));

      // the grid of openings: whole bays along the wall, whole floors up it
      const glassy = step(1.5, style).mul(step(style, 2.5)), office = step(2.5, style).mul(step(style, 3.5)), shed = step(3.5, style).mul(step(style, 4.5));
      const house = step(style, 0.5), stone = step(4.5, style).mul(step(style, 5.5)), civic = step(5.5, style).mul(step(style, 6.5)), tower = step(6.5, style);
      const bayN = mix(mix(float(2.9), float(3.6), seed), float(1.5), glassy).add(office.mul(-0.9)).add(shed.mul(3.4)).add(civic.mul(1.2)).add(stone.mul(0.1));
      const bays = max(floor(len.div(bayN).add(0.35)), 1).toVar(), bw = len.div(bays).toVar();
      const shopH = mix(float(0), float(4.1), step(0.5, shop).mul(step(3.0, len)).mul(step(5.5, H)));
      const y1 = y.sub(shopH).toVar();
      const floors = max(floor(H.sub(shopH).sub(0.5).div(fh).add(0.25)), 1).toVar(), fhh = max(H.sub(shopH).sub(0.45), 2).div(floors).toVar();
      const cu = u.div(bw).toVar(), cv = y1.div(fhh).toVar(), iu = floor(cu).toVar(), iv = floor(cv).toVar();
      const fu = cu.sub(iu).mul(bw).toVar(), fv = cv.sub(iv).mul(fhh).toVar();
      const rnd = h2(iu.add(seed.mul(91)), iv.add(seed.mul(37))).toVar();
      const inGrid = step(0, y1).mul(step(cv, floors)).mul(step(1.7, len)).toVar();

      // each style's window: width and height as shares of the bay, sill height
      const ww = bw.mul(mix(float(0.36), float(0.44), h1(seed.add(3))).add(glassy.mul(0.52)).add(office.mul(0.42)).add(tower.mul(0.22)).add(shed.mul(0.2)).sub(stone.mul(0.05))).min(bw.sub(0.1)).toVar();
      const wh = fhh.mul(mix(float(0.50), float(0.62), h1(seed.add(5))).add(glassy.mul(0.38)).add(office.mul(-0.04)).add(civic.mul(0.1)).sub(shed.mul(0.32))).min(fhh.sub(0.08)).toVar();
      const sill = mix(fhh.sub(wh).mul(0.46), fhh.sub(wh).mul(0.5), glassy).add(shed.mul(fhh.mul(0.22))).toVar();
      const x0 = bw.sub(ww).mul(0.5), x1 = x0.add(ww), v0 = sill, v1 = sill.add(wh);
      const keep = step(shed.mul(0.45).add(house.mul(0.10)), h2(iu.add(7), seed.mul(53).add(iv.mul(shed)))).toVar();
      const win = cover(fu, x0, x1, duv.x).mul(cover(fv, v0, v1, duv.y)).mul(inGrid).mul(keep).toVar();
      // frame, sill and lintel stand proud of the wall
      const trimW = mix(float(0.11), float(0.045), glassy.add(office).min(1));
      const outer = cover(fu, x0.sub(trimW), x1.add(trimW), duv.x).mul(cover(fv, v0.sub(trimW.mul(1.5)), v1.add(trimW.mul(1.3)), duv.y)).mul(inGrid).mul(keep).toVar();
      const mull = max(oneMinus(cover(abs(fu.sub(bw.mul(0.5))), float(0.03), float(9), duv.x)).mul(step(0.9, ww)),
        oneMinus(cover(abs(fv.sub(v0.add(wh.mul(0.52)))), float(0.028), float(9), duv.y)).mul(oneMinus(glassy))).mul(win).toVar();
      const rim = win.sub(cover(fu, x0.add(0.055), x1.sub(0.055), duv.x).mul(cover(fv, v0.add(0.055), v1.sub(0.055), duv.y)).mul(inGrid).mul(keep)).max(0);
      const lum = dot(wall, vec3(0.3, 0.6, 0.1));
      const trim = mix(mix(vec3(0.70, 0.69, 0.65), wall.mul(0.45), step(0.34, lum).mul(step(0.5, h1(seed.add(11))))), vec3(0.10, 0.105, 0.11), glassy.add(office.mul(0.8)).min(1)).toVar();
      col.assign(mix(col, trim, outer.sub(win).max(0).mul(oneMinus(shed)).mul(0.92)));
      // the reveal's own shadow on the glass
      const shade = smoothstep(0.0, 0.32, v1.sub(fv)).mul(smoothstep(0.0, 0.16, fu.sub(x0))).toVar();

      // --- a room behind each pane
      const V = vec3(dot(view, T), view.y, dot(view, n).negate().max(0.04)).toVar();
      const room = vec3(bw, fhh, mix(float(3.6), float(6), h1(rnd.add(1)))).toVar();
      const q = vec3(fu, fv, 0).toVar();
      const tx = select(V.x.greaterThan(0), room.x.sub(q.x), q.x.negate()).div(select(abs(V.x).lessThan(1e-3), float(1e-3), V.x));
      const ty = select(V.y.greaterThan(0), room.y.sub(q.y), q.y.negate()).div(select(abs(V.y).lessThan(1e-3), float(1e-3), V.y));
      const tz = room.z.div(V.z);
      const tt = min(tx, min(ty, tz)).toVar(), hit = q.add(V.mul(tt)).toVar();
      const paint = mix(vec3(0.62, 0.57, 0.48), mix(vec3(0.50, 0.55, 0.58), vec3(0.60, 0.46, 0.36), h1(rnd.add(2))), h1(rnd.add(4))).toVar();
      const surf = select(tt.equal(tz), paint.mul(0.8), select(tt.equal(ty), select(V.y.greaterThan(0), vec3(0.72), vec3(0.24, 0.16, 0.10)), paint)).toVar();
      const furn = step(hit.y, h1(floor(hit.x.mul(1.3)).add(rnd.mul(17))).mul(1.5).add(0.2)).mul(step(room.z.mul(0.55), hit.z));
      surf.assign(mix(surf, surf.mul(vec3(0.32, 0.28, 0.26)), furn));
      const depthFade = float(1).div(hit.z.mul(0.55).add(1).pow(1.5));
      const dark = sky.darkness, lampOn = step(rnd, mix(float(0.42), float(0.62), office)).toVar();
      const warm = mix(vec3(1.0, 0.62, 0.30), vec3(0.95, 0.90, 0.80), h1(rnd.add(8)).mul(0.6).add(office.mul(0.4)));
      const daylit = float(sky.day).mul(0.052);
      const inside = surf.mul(depthFade.mul(daylit)).add(surf.mul(warm).mul(lampOn).mul(dark.mul(0.30).add(0.004)).mul(oneMinus(hit.z.div(room.z).mul(0.45)))).toVar();
      // blinds and curtains
      const cl = h1(rnd.add(6)), drop = v1.sub(fv).div(wh), blind = step(drop, cl.mul(1.25).sub(0.45)).mul(oneMinus(glassy.mul(0.6)));
      const drape = step(min(fu.sub(x0), x1.sub(fu)).div(ww), h1(rnd.add(9)).mul(0.34).sub(0.06)).mul(oneMinus(blind)).mul(oneMinus(office).mul(oneMinus(glassy)));
      const cloth = mix(vec3(0.74, 0.71, 0.64), vec3(0.55, 0.50, 0.45), h1(rnd.add(12)));
      const lit = cloth.mul(float(sky.day).mul(0.085).add(warm.mul(lampOn).mul(dark).mul(0.32)));
      inside.assign(mix(inside, lit, max(blind, drape)));

      const wb = h2(iu.mul(3.1).add(seed), iv.mul(1.7)).sub(0.5).mul(0.010), wc = h2(iv.mul(2.3), iu.add(seed.mul(9))).sub(0.5).mul(0.010);
      const gn_ = normalize(n.add(T.mul(wb)).add(vec3(0, 1, 0).mul(wc))).toVar();
      const glass = win.mul(oneMinus(mull)).mul(oneMinus(rim.div(win.max(1e-3)).mul(0.9))).toVar();
      const coat = mix(vec3(1), wall.mul(2.6).clamp(0, 1.4), glassy);
      // far off, a pane is the average of its reflections and its room
      const fres = float(1).sub(max(dot(view.negate(), n), 0)).pow(5).mul(0.94).add(mix(float(0.05), float(0.24), glassy)).toVar();
      emit.addAssign(inside.mul(coat).mul(shade.mul(0.6).add(0.4)).mul(oneMinus(fres)).mul(glass));
      col.assign(mix(col, trim, win.mul(max(mull, rim)).mul(0.9)));
      col.assign(mix(col, coat.mul(fres), glass));
      rough.assign(mix(rough, float(0.045), glass));
      metal.assign(mix(metal, float(1), glass));
      N0.assign(normalize(mix(n.add(T.mul(rel.x)).sub(vec3(0, 1, 0).mul(rel.y)), gn_, glass)));
      ao.mulAssign(mix(float(1), shade.mul(0.35).add(0.65), win));

      // floor lines, cornice, base course
      const band = cover(fv, float(0), float(0.16), duv.y).mul(inGrid).mul(step(0.6, h1(seed.add(21)))).mul(oneMinus(glassy).mul(oneMinus(house)).mul(oneMinus(shed)));
      col.assign(mix(col, trim.mul(0.9), band.mul(oneMinus(outer)).mul(0.6)));
      const toTop = topY.sub(p.y), corn = cover(toTop, float(-1), float(0.55), duv.y).mul(step(1.5, floors)).mul(f3.w).mul(oneMinus(glassy)).mul(oneMinus(shed));
      col.assign(mix(col, trim.mul(0.95), corn.mul(0.75)));
      col.mulAssign(oneMinus(cover(toTop, float(0.55), float(0.85), duv.y).mul(corn.oneMinus()).mul(step(1.5, floors)).mul(f3.w).mul(0.35)));

      // --- shopfronts: a sign, an awning's shade, plate glass and a lit room
      If(shopH.greaterThan(1).and(y.lessThan(shopH)).and(y.greaterThan(-0.5)), () => {
        const sw = len.div(max(floor(len.div(5.4).add(0.5)), 1)).toVar(), si = floor(u.div(sw)).toVar(), sx = u.sub(si.mul(sw)).toVar();
        const sr = h2(si.add(3), seed.mul(77)).toVar();
        const hue = select(sr.lessThan(0.2), vec3(0.03, 0.10, 0.07), select(sr.lessThan(0.4), vec3(0.25, 0.03, 0.025), select(sr.lessThan(0.6), vec3(0.025, 0.05, 0.13), select(sr.lessThan(0.8), vec3(0.03, 0.03, 0.032), vec3(0.42, 0.36, 0.25))))).toVar();
        const sign_ = cover(y, float(3.15), float(3.85), duv.y), pane = cover(sx, float(0.22), sw.sub(0.22), duv.x).mul(cover(y, float(0.45), float(2.95), duv.y)).toVar();
        const door = cover(sx, sw.mul(0.5).sub(0.55), sw.mul(0.5).add(0.55), duv.x).mul(cover(y, float(0.05), float(2.35), duv.y));
        const bars = max(oneMinus(cover(abs(sx.sub(sw.mul(0.5)).abs().sub(0.58)), float(0.035), float(9), duv.x)), oneMinus(cover(abs(y.sub(2.4)), float(0.035), float(9), duv.y)));
        const g2 = max(pane, door).mul(oneMinus(bars.mul(0.95))).toVar();
        // letters nobody can read, because nobody wrote them down
        const lx = floor(sx.sub(sw.mul(0.5)).div(0.26)), word = step(abs(sx.sub(sw.mul(0.5))), sw.mul(h1(sr.add(2)).mul(0.2).add(0.14)));
        const glyph = step(0.32, h2(lx.add(sr.mul(50)), floor(y.mul(9)))).mul(cover(y, float(3.34), float(3.66), duv.y)).mul(step(0.05, fract(sx.sub(sw.mul(0.5)).div(0.26)))).mul(word).mul(near);
        const face = mix(hue, mix(vec3(0.72, 0.68, 0.58), vec3(0.75, 0.55, 0.2), step(0.5, h1(sr.add(7)))), glyph.mul(0.85)).toVar();
        const skinC = mix(hue.mul(1.25).add(0.01), face, sign_).toVar();
        const depth = max(V.z, 0.08), sh = y.add(V.y.div(depth).mul(2.2)), shx = sx.add(V.x.div(depth).mul(2.2));
        const goods = h2(floor(shx.mul(2.6)).add(sr.mul(31)), floor(sh.mul(2.8))).toVar();
        const stock = mix(vec3(0.55, 0.42, 0.30), mix(vec3(0.5, 0.12, 0.08), vec3(0.15, 0.3, 0.38), h1(goods.add(4))), h1(goods.add(2))).mul(goods.mul(0.8).add(0.2)).mul(step(sh, 2.3)).add(vec3(0.42, 0.36, 0.28).mul(step(2.3, sh)));
        const shopLight = stock.mul(vec3(1, 0.86, 0.66)).mul(dark.mul(0.55).add(float(sky.day).mul(0.040)).add(0.02));
        const f = float(1).sub(max(dot(view.negate(), n), 0)).pow(5).mul(0.95).add(0.05);
        col.assign(mix(skinC, vec3(f), g2));
        rough.assign(mix(float(0.55), float(0.04), g2));
        metal.assign(g2);
        emit.assign(shopLight.mul(oneMinus(f)).mul(g2).add(face.mul(sign_).mul(glyph.mul(0.8).add(0.05)).mul(dark).mul(0.5)));
        N0.assign(n);
        ao.assign(smoothstep(3.0, 1.6, y).mul(0.25).add(0.75));
      }).Else(() => {
        // a way in, on the longest walls of buildings without a shop
        const di = floor(bays.mul(h1(seed.add(15)))), isDoor = step(abs(iu.sub(di)), 0.5).mul(step(iv, 0.5)).mul(step(5, len)).mul(step(y, 2.25)).mul(step(shopH, 0.5)).mul(oneMinus(glassy));
        const dw = cover(fu, bw.mul(0.5).sub(0.5), bw.mul(0.5).add(0.5), duv.x).mul(isDoor), fr = cover(fu, bw.mul(0.5).sub(0.64), bw.mul(0.5).add(0.64), duv.x).mul(isDoor);
        const dc = mix(vec3(0.05, 0.07, 0.09), mix(vec3(0.22, 0.05, 0.04), vec3(0.16, 0.09, 0.045), h1(seed.add(17))), h1(seed.add(16)));
        const panel = step(0.12, fract(y.mul(1.6))).mul(step(0.12, fract(fu.mul(2)))).mul(0.25).add(0.85);
        col.assign(mix(col, trim, fr));
        col.assign(mix(col, dc.mul(panel), dw));
        emit.mulAssign(oneMinus(fr));
        metal.mulAssign(oneMinus(fr));
        rough.assign(mix(rough, float(0.5), fr));
        N0.assign(normalize(mix(N0, n, fr)));
      });
      ao.mulAssign(smoothstep(-0.6, 3.5, y).mul(0.32).add(0.68));
    }).Else(() => { // ------------------------------------------------------------ roofs, blank walls, trim
      const pitched = step(0.5, kind).mul(step(kind, 1.5)), flat = step(1.5, kind).mul(step(kind, 2.5)), blank = step(2.5, kind).mul(step(kind, 3.5));
      const warmRoof = step(1.55, roof.r.div(roof.b.max(0.01)));
      const lay = select(pitched.greaterThan(0.5), select(warmRoof.greaterThan(0.5), float(20), float(21)), select(blank.greaterThan(0.5), float(18), float(14)));
      const s = sampleLayer(L, select(pitched.greaterThan(0.5), uv.xy.div(vec2(1.7, 2.2)), select(blank.greaterThan(0.5), vec2(dot(p, T), p.y.negate()).div(2), p.xz.div(5))), int(lay));
      const amt = near.mul(pitched.mul(0.35).add(0.6));
      const tone = texture(noiseTexture(), p.xz.div(17)).r.mul(0.35).add(0.82);
      col.assign(mix(mix(roof, wall, blank), wall.mul(0.6).add(0.12), step(3.5, kind)).mul(tone).mul(mix(vec3(1), s.tint, amt)));
      // water stands and dries on a flat roof
      col.mulAssign(mix(float(1), smoothstep(0.25, 0.75, texture(noiseTexture(), p.xz.div(9).add(seed)).g).mul(0.35).add(0.72), flat));
      rough.assign(mix(float(0.9), s.relief.z, near));
      const across = normalize(mix(vec3(1, 0, 0), T, step(0.02, abs(n.x).add(abs(n.z))))), down = normalize(vec3(n.x.mul(n.y), n.y.mul(n.y).sub(1), n.z.mul(n.y)).add(vec3(0, 0, 1e-4)));
      N0.assign(normalize(n.add(across.mul(s.relief.x)).add(down.mul(s.relief.y)).mul(1)));
      N0.assign(normalize(mix(n, N0, amt)));
    });
    pN.assign(N0);
    pR.assign(rough);
    pM.assign(metal);
    pE.assign(emit.add(col.mul(lampLight(p.add(n.mul(1.2)), p.y.sub(ground)))));
    pA.assign(ao);
    void base; void reflect; void vec4;
    return vec4(max(col, vec3(0)), 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.metalnessNode = pM;
  mat.emissiveNode = pE;
  mat.aoNode = pA;
  return mat;
}
