// Buildings: one mesh for the whole place, dressed by one shader from a table of walls and a record per building.
// Windows set back in their walls, frames, rooms behind the glass, doors, garages, shopfronts and roof tiles are all
// worked out per pixel. photocopy/buildings.py writes the tables and says what each number is.
import * as THREE from 'three/webgpu';
import {
  Break, Fn, If, Loop, abs, attribute, cameraPosition, clamp, dot, float, floor, fract, fwidth, int, ivec2, length, max, min, mix, mod, normalize, oneMinus, positionWorld, pow, property, select, sign, sin,
  smoothstep, sqrt, step, texture, textureLoad, transformNormalToView, uniform, varying, vec2, vec3, vec4,
} from './nodes';
import { solid, stands } from './casters';
import { madeOf, type Stretch } from './houses-seen';
import { FOR_KEPT, FOR_LIVE, type SunMaps } from './sun-maps';
import type { Source, WorldDoc } from './load';
import { sampleLayer, type Layers } from './terrain';
import type { Sky } from './sky';
import { noiseTexture } from './noise';
import { soiled } from './soiled';
import { dressed } from './skylights';
import { footlights } from './floodlight';
import { hollowed, inShops, indoors, lampLight, mirrored, openSky, thrownLight } from './lamplight';
import { BARE, HOME, ROUND, ROUND_SHARE, SHOP_HIGH, SHUT, fronts, greeted, lotNode, rollers } from './openings';
import { face as facing, ways } from './facing';
import { seesBeyond } from './temporal';
import { Surfaces } from './materials';
import { cityLight, cityShare, paneShare } from './probe';
import { goodsFor, shelved, type Goods } from './goods';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const h1 = (n: N): N => fract(sin(n.mul(127.1)).mul(43758.5453));
const h2 = (a: N, b: N): N => fract(sin(a.mul(127.1).add(b.mul(311.7))).mul(43758.5453));

/** Share of a pixel of width w that lies in [a, b], for a box edge that never shimmers. */
const cover = (x: N, a: N, b: N, w: N): N => clamp(min(x.add(w.mul(0.5)), b).sub(max(x.sub(w.mul(0.5)), a)).div(w), 0, 1);
/** The same for a thin line of half width h at zero. */
const line = (x: N, h: N | number, w: N): N => clamp(min(x.add(w.mul(0.5)), h).sub(max(x.sub(w.mul(0.5)), typeof h === 'number' ? -h : h.negate())).div(w), 0, 1);

/**
 * A wall can have windows with rooms behind them, a door, shutters, a balcony, soot, boards, a grille, and most of it is none of these. What a
 * pixel does not show is not worked out: by what holds for a whole wall or a whole bay (its record, its row), or for a box a little larger than the
 * thing itself, so that the four pixels a card works on together go the same way and their differences stay right. Whatever asks how a number
 * changes from pixel to pixel (fwidth, a texture read without `grad`) is asked outside, or where all of a wall goes.
 * `?walls=whole` works out everything everywhere, as it was before.
 */
const SPARE = typeof location === 'undefined' || new URLSearchParams(location.search).get('walls') !== 'whole';
/** How the goods on the shelves of a room are met, and in how many steps down the look at the most: `?shelves=two` guesses twice, as it did until 2026-12-26. */
const SHELVES = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('shelves'), STEPS = 24;
const where = (there: N, what: () => void): void => { if (SPARE) If(there, what); else what(); };
/** The grain of things, `across` and `down` being how much of the texture one pixel is. */
const grain = (at: N, across: N, down: N): N => { const t = texture(noiseTexture(), at) as N; return SPARE ? t.grad(vec2(across, 0), vec2(0, down)) : t; };

/** numbers in a wall's row, in a building's record, and how many of each go side by side in their textures */
export const ROW = 16, FACTS = 72;
const ROWS_WIDE = 256, FACTS_WIDE = 100;

/** Records as they came, each filled up with noughts to the length the shader reads: older worlds have shorter ones. */
function widened(data: Float32Array, was: number): Float32Array {
  if (was === FACTS) return data;
  const n = data.length / was, out = new Float32Array(n * FACTS);
  // a world of 64 to a record has its materials where four numbers have come in since: what somebody told of the house
  const cut = was === 64 ? 52 : was;
  for (let i = 0; i < n; i++) {
    out.set(data.subarray(i * was, i * was + cut), i * FACTS);
    if (cut < was) out.set(data.subarray(i * was + cut, i * was + was), i * FACTS + 56);
    if (was <= 64) out[i * FACTS + 52] = -1;
  }
  return out;
}

function table(data: Float32Array, each: number, wide: number): THREE.DataTexture {
  const lines = Math.max(1, Math.ceil(data.length / each / wide)), padded = new Float32Array(lines * wide * each);
  padded.set(data);
  const t = new THREE.DataTexture(padded, (wide * each) / 4, lines, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

export class Buildings {
  /** what all of them are drawn with */
  walls: Walls | null = null;
  readonly group = new THREE.Group();
  /** a record per building, a row per wall, and per building: first index, count, low corner, high corner */
  facts!: Float32Array;
  rows!: Float32Array;
  spans!: Float32Array;
  stride = FACTS;
  /** What throws the houses' shadows. Near by, where the sun's maps are drawn in every frame (sun-maps.ts), the houses are cut into squares a fifth as wide as those that are seen:
   *  one basilica is a quarter of a million triangles, and a map 50 m wide would draw them all for one of its corners. */
  readonly casters = stands(new THREE.Group());
  /** those squares by the large one they were cut from. Midtown Manhattan has four thousand of them, and every picture taken of the world, from the eye or
   *  from the sun, would ask each whether it is in it. */
  private readonly near: { group: THREE.Group; ball: THREE.Sphere }[] = [];
  /** Which of them the sun's near maps are to be shown: called when it is settled where those lie, before they are drawn. */
  shade(maps: SunMaps): void { for (const { group, ball: { center: c, radius } } of this.near) group.visible = (maps.touches(c.x, c.y, c.z, radius) & 3) > 0; }

  static async load(src: Source, doc: WorldDoc, layers: Layers, sky: Sky, lent: Surfaces | null, walls: Walls | null = null): Promise<Buildings> {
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
    // what each shop sells goes beside its colour, where a wall has its storeys
    const goods = goodsFor(b.shops, doc.era ?? new Date(doc.time.utc).getUTCFullYear());
    if (goods) b.shops.forEach((s, i) => out.rows.set(goods.of(s, i), (b.shop_row + i) * ROW + 4));
    const own = walls?.as === Walls.as(lent, doc, !!goods) ? walls : new Walls(layers, sky, lent, doc, !!goods), mat = (out.walls = own).mat;
    own.fit(table(widened(out.facts, b.stride), FACTS, FACTS_WIDE), table(out.rows, ROW, ROWS_WIDE), doc, goods);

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
      m.receiveShadow = true;
      out.group.add(m);
      if (WHOLE) { m.castShadow = true; continue; }
      out.casters.add(caster(g, mat, FOR_KEPT));
      const near = new THREE.Group();
      if (list.length < 2 && k < 9000 || Math.hypot(box.getCenter(new THREE.Vector3()).x, box.getCenter(new THREE.Vector3()).z) > 1200) near.add(caster(g, mat, FOR_LIVE));
      else {
        const parts = finer(g, P3, index, list.map((i) => S.subarray(i * T, i * T + T)));
        const c = caster(g, mat, FOR_LIVE);
        near.add(c);
        madeOf(m, parts);
        madeOf(c, parts);
      }
      out.near.push({ group: near, ball: g.boundingSphere });
      out.casters.add(near);
    }
    return out;
  }
}

/** `?houseshadow=whole`: the houses throw their shadows by the same large squares that are seen. */
const WHOLE = new URLSearchParams(globalThis.location?.search ?? '').get('houseshadow') === 'whole';
/** metres across a square of what throws shadows near by */
const FINE = 50;

function caster(g: THREE.BufferGeometry, mat: THREE.Material, layer: number): THREE.Mesh {
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.layers.set(layer);
  return m;
}

/** A square of houses, cut into finer ones: a small house goes whole into the one it stands in, a great one is divided by its triangles.
 *  They are stretches of the square's own list of corners, which is put in their order, so they take no room on the graphics card. */
function finer(g: THREE.BufferGeometry, P: Float32Array, index: Uint32Array, spans: Float32Array[]): Stretch[] {
  const cells = new Map<number, { runs: Uint32Array[]; loose: number[]; box: THREE.Box3 }>(), v = new THREE.Vector3();
  const cell = (x: number, z: number) => {
    const key = Math.floor(x / FINE) * 4096 + Math.floor(z / FINE);
    let c = cells.get(key);
    if (!c) cells.set(key, (c = { runs: [], loose: [], box: new THREE.Box3() }));
    return c;
  };
  for (const s of spans) {
    const run = index.subarray(s[0], s[0] + s[1]);
    if (Math.max(s[5] - s[2], s[7] - s[4]) < FINE * 0.8) {
      const c = cell((s[2] + s[5]) / 2, (s[4] + s[7]) / 2);
      c.runs.push(run);
      c.box.expandByPoint(v.set(s[2], s[3], s[4])).expandByPoint(v.set(s[5], s[6], s[7]));
    } else for (let i = 0; i < run.length; i += 3) {
      const a = run[i] * 3, b = run[i + 1] * 3, d = run[i + 2] * 3, c = cell((P[a] + P[b] + P[d]) / 3, (P[a + 2] + P[b + 2] + P[d + 2]) / 3);
      c.loose.push(run[i], run[i + 1], run[i + 2]);
      for (const q of [a, b, d]) c.box.expandByPoint(v.set(P[q], P[q + 1], P[q + 2]));
    }
  }
  const ix = g.index!.array as Uint32Array;
  let k = 0;
  return [...cells.values()].map(({ runs, loose, box }) => {
    const from = k;
    for (const r of runs) { ix.set(r, k); k += r.length; }
    ix.set(loose, k);
    k += loose.length;
    return { start: from, count: k - from, box };
  });
}

/** THE WALLS OF ALL HOUSES ARE ONE MATERIAL, the longest shader there is, and it hangs on the kit alone: how people build there, and how they keep shop. So it can be made while the houses are
 *  still being told (App.dawn); what is known of each house, `fit` hangs in later. */
export class Walls {
  readonly mat: THREE.MeshStandardNodeMaterial;
  readonly as: string;
  private readonly facts = texture(table(new Float32Array(FACTS), FACTS, FACTS_WIDE)) as N;
  private readonly rows = texture(table(new Float32Array(ROW), ROW, ROWS_WIDE)) as N;
  private readonly sheet: N | null;
  private readonly rolled = uniform(0) as N;
  private readonly eye = uniform(new THREE.Vector3(0, 0, -1)) as N;
  private readonly written = uniform(1) as N;
  /** is this one of the old centers (WorldDoc.old)? */
  private readonly old = uniform(0) as N;
  /** do windows there open like doors, in two leaves (CASEMENTS)? */
  private readonly leaves = uniform(0) as N;
  /** `fronts`, each added to those before it: an old center has other shares than its country, and that must not cost it another shader */
  private readonly shares = uniform(new THREE.Vector4()) as N;
  constructor(layers: Layers, sky: Sky, lent: Surfaces | null, doc: Pick<WorldDoc, 'anchor' | 'place' | 'time'>, stocked: boolean) {
    this.as = Walls.as(lent, doc, stocked);
    this.sheet = stocked ? texture(shelved(new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1))) : null;
    const [, , ...kept] = rollers(doc as WorldDoc);
    this.mat = facadeMaterial(this.facts, this.rows, layers, sky, lent, [this.rolled, this.written, ...kept, this.eye], fronts({ place: doc.place } as WorldDoc), this.shares, this.old, this.leaves, this.sheet);
  }
  /** What the shader itself hangs on. */
  static as(lent: Surfaces | null, doc: Pick<WorldDoc, 'anchor' | 'place' | 'time'>, stocked: boolean): string { return JSON.stringify([lent?.id ?? null, rollers(doc as WorldDoc).slice(2), fronts({ place: doc.place } as WorldDoc), stocked]); }
  /** One triangle of nothing with this on it, for whoever wants its shaders made before there are houses. */
  blind(): THREE.Group {
    const g = new THREE.BufferGeometry(), out = new THREE.Group();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    g.setAttribute('nk', new THREE.BufferAttribute(new Int8Array(12), 4, true));
    g.setAttribute('wall', new THREE.BufferAttribute(new Float32Array(12), 4));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(3), 1));
    const seen = new THREE.Mesh(g, this.mat);
    seen.receiveShadow = true;
    out.add(seen, caster(g, this.mat, FOR_KEPT), caster(g, this.mat, FOR_LIVE));
    for (const m of out.children) { m.frustumCulled = false; m.renderOrder = -1000; }
    return out;
  }
  fit(facts: THREE.DataTexture, rows: THREE.DataTexture, doc: WorldDoc, goods: Goods | null): void {
    this.facts.value = facts; this.rows.value = rows; [this.rolled.value, this.written.value] = rollers(doc).map((q) => 1 - q); this.old.value = doc.old ? 1 : 0; this.eye.value.set(...greeted(doc)); this.leaves.value = CASEMENTS.test(String((doc.place as { cc?: string } | undefined)?.cc ?? '')) ? 1 : 0;
    const [open, walled, small, sliding] = fronts(doc);
    this.shares.value.set(open, open + walled, open + walled + small, open + walled + small + sliding);
    if (this.sheet && goods) this.sheet.value = goods.sheet;
  }
}

/** Where a window's two leaves swing inward; the British, the Dutch and those who learned from them slide a sash. */
const CASEMENTS = /^(FR|ES|PT|IT|DE|AT|CH|LU|MC|AD|SI|HR|CZ|SK|PL|HU|RO|BG|GR|RS|BA|ME|AL|MK|EE|LV|LT|MA|TN|DZ|MX|GT|CO|EC|PE|BO|CL|AR|UY|CU|BR)$/;
function facadeMaterial(facts: N, rows: N, L: Layers, sky: Sky, lent: Surfaces | null, [rolled, written, shutAt, nights, stood]: [N, N, number, number, N], [, , smallBy, slideBy]: [number, number, number, number], shares: N, old: N, leaves: N, store: N | null): THREE.MeshStandardNodeMaterial {
  const mat = solid(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, shadowSide: THREE.BackSide })); // the sun's map holds the far walls, so the near ones never streak themselves
  const wallA = varying(attribute('wall', 'vec4')) as N, nkV = varying(attribute('nk', 'vec4')) as N;
  const pN = property('vec3', 'bN'), pR = property('float', 'bR'), pM = property('float', 'bM'), pE = property('vec3', 'bE'), pA = property('float', 'bA'), pS = property('float', 'bS'), pW = property('vec4', 'bW'), pZ = property('float', 'bZ');

  mat.colorNode = Fn(() => {
    const which = int(wallA.w.add(0.5)).toVar(), rowId = int(wallA.z.add(0.5)).toVar();
    const rec = (c: number): N => textureLoad(facts, ivec2(which.mod(FACTS_WIDE).mul(FACTS / 4).add(c), which.div(FACTS_WIDE)), int(0));
    const rowAt = (r: N, c: number): N => textureLoad(rows, ivec2(r.mod(ROWS_WIDE).mul(ROW / 4).add(c), r.div(ROWS_WIDE)), int(0));
    const f0 = rec(0).toVar(), f2 = rec(2).toVar(), f8 = rec(8).toVar(), f9 = rec(9).toVar();
    const trimC = f2.rgb, seed = f9.w;
    const p = positionWorld.toVar(), dist = length(p.sub(cameraPosition)).toVar(), n = normalize(nkV.xyz).toVar();
    const view = normalize(p.sub(cameraPosition)).toVar();
    const kind = floor(nkV.w.mul(127).add(0.5)).toVar();
    // what somebody told of the house (photocopy/houses.py): its top in a colour of its own, whether a cornice or a bare strip of wall
    const f13 = rec(13).toVar(), tallTop = mod(floor(rec(7).x.div(100)), 1000).mul(0.01).toVar(); // the wall stands above the roof by a parapet (buildings.stand)
    const topped = step(0, f13.x).mul(step(f8.y.add(mix(float(0.45), float(0.9), step(0.455, tallTop))).sub(tallTop).sub(0.04), p.y)).toVar();
    const said = max(f13.w, 0).toVar(), brickTop = step(float(0.4), oneMinus(f13.z.div(max(f13.x, 0.01)))), bareTop = topped.mul(step(mod(rec(7).x, 100), 0.5)).mul(step(kind, 0.5)).toVar();
    const wall = mix(f0.rgb, f13.rgb, bareTop).toVar();
    const col = vec3(wall).toVar(), N0 = n.toVar(), rough = float(0.88).toVar(), metal = float(0).toVar(), emit = vec3(0).toVar(), ao = float(1).toVar(), sunny = float(1).toVar(), cheek = float(0).toVar();
    const near = smoothstep(260, 40, dist).toVar();
    // how many times farther off than the wall it is what one sees here, for whoever follows it from picture to picture (motion.ts); `z`: metres behind the wall
    pZ.assign(1);
    const lies = (z: N, V: N): N => z.div(max(V.z, 0.06)).div(max(dist, 0.3)).add(1);
    // along the wall, left to right for someone looking at it
    const T = normalize(vec3(n.z, 0, n.x.negate()).add(vec3(1e-5, 0, 0))).toVar();
    const grime = texture(noiseTexture(), vec2(wallA.x.add(seed.mul(400)).div(19), p.y.div(31))).r;
    const u = wallA.x, du = fwidth(u).max(1e-4).toVar(), dv = fwidth(p.y).max(1e-4).toVar();
    // where on its skin a point lies: along the wall and down it, and on the top of a wall simply where it is in the world (or the stones run out into stripes)
    const skinAt = select(abs(n.y).greaterThan(0.7), p.xz, vec2(u.add(floor(seed.mul(64)).mul(0.731)), p.y.negate())).toVar();
    const dark = sky.darkness, lamps = indoors;

    If(kind.lessThan(0.5).or(kind.equal(3)), () => { // -------------------------------- the skin of a wall, with openings or without
      const y = p.y.sub(f8.x), f3 = rec(3).toVar(), f12 = rec(12).toVar(), r0 = rowAt(rowId, 0).toVar(), r1 = rowAt(rowId, 1).toVar(), f14 = lent ? rec(14).toVar() : vec4(0), f17 = lent ? rec(17).toVar() : vec4(0);
      const plain = bareTop.mul(oneMinus(brickTop)).toVar(); // rendered over, and painted
      const laid = lent ? step(0.5, f14.x).mul(oneMinus(plain)).toVar() : float(0);
      const s = sampleLayer(L, skinAt.div(select(f0.w.greaterThan(24.5), float(3.2), float(2))), int(f0.w.add(0.5)));
      const timber = step(abs(f0.w.sub(15)), 0.5).toVar(); // boards keep their grain's mean from afar: with the bare color a village of dark chalets was orange across the valley
      const amt = max(near, timber).mul(0.9).mul(laid.oneMinus()).mul(oneMinus(plain.mul(0.85)));
      col.assign(wall.mul(mix(vec3(1), s.tint, amt)));
      const rel = s.relief.xy.mul(min(amt, near)).mul(select(abs(f0.w.sub(18)).lessThan(0.5), float(0.16), float(1))).toVar(); // render is smooth to anyone not touching it
      rough.assign(mix(float(0.88), s.relief.z, near));
      // rain and years: darker under edges and near the pavement, streaks between
      // (only on some stretches, never dead straight, and broad: even stripes from eaves to pavement made a church of planks)
      const wet0 = texture(noiseTexture(), vec2(u.div(15.7).add(seed.mul(5)), p.y.div(12.3))).toVar(), streak = mix(float(0.5), texture(noiseTexture(), vec2(u.add(wet0.g.sub(0.5).mul(1.1)).div(6.1).add(seed), p.y.div(34))).b, smoothstep(0.44, 0.74, wet0.r).mul(0.9).add(0.14)).toVar();
      // (most plaster is one even color: painted every ten or twenty years, it is dirty under its sills, its gutter and at its foot and nowhere else. One house in six has not been
      // done for a generation, nearly half of them where it rains on lime all winter. With clouds on every wall Clifden was a gray town)
      const kept = step(abs(f0.w.sub(18)), 0.5).mul(step(h1(seed.add(91)), mix(mix(float(0.83), float(0.58), smoothstep(0.22, 0.34, f12.x)), float(0.95), smoothstep(0.58, 0.70, dot(f0.xyz, vec3(0.30, 0.59, 0.11)))) /* (white is lime, laid on anew each spring: a gray one in Cusco's plaza was a shed of concrete) */)).mul(step(0.5, abs(kind.sub(3)))).toVar();
      // (the bare wall a tall house turns to the lower one beside it is seldom painted with the front: the coat it got when it was built, gray and in patches. Clean and white it looked like paper. Brussels)
      const turned = step(abs(kind.sub(3)), 0.5).mul(step(abs(f0.w.sub(18)), 0.5)).mul(smoothstep(8, 9, f8.y.sub(f8.x))).mul(step(h1(seed.add(41)), 0.8)).toVar();
      col.assign(mix(col, mix(col, vec3(1.07, 1, 0.87).mul(dot(col, vec3(0.30, 0.59, 0.11))), 0.5).mul(texture(noiseTexture(), vec2(u.div(17).add(seed.mul(3)), p.y.div(11))).b.mul(0.20).add(0.58)), turned));
      kept.assign(max(kept, turned.mul(0.7))); // (dull, but of one coat: with every cloud of an old front laid over it as well it looked smoked. Lucca, Rouen)
      col.mulAssign(mix(mix(float(0.91), float(1.05), grime), float(0.99), kept.mul(0.65)).mul(mix(float(1), mix(streak.mul(0.3).add(0.82), float(0.97), kept.mul(0.8)), laid.mul(-0.38).add(0.5).add(step(2.5, f3.w).mul(0.5)))));
      col.mulAssign(mix(float(0.72), float(1), smoothstep(-0.1, 1.4, y)));
      if (lent) { // a great old front of cut stone: black where a ledge kept the rain off, in tongues that hang down from it, and paler where it runs
       where(step(0.5, f14.x).mul(max(step(abs(f0.w.sub(24.5)), 0.6), max(step(f17.y, -0.01).mul(step(0.5, f17.x)), step(1.5, f12.x)))).greaterThan(0.5), () => {
        const rubble2 = laid.mul(step(abs(f0.w.sub(24.5)), 0.6)).toVar(), old1 = max(laid.mul(step(f17.y, -0.01)).mul(step(0.5, f17.x)), rubble2.mul(0.8)), hang = texture(noiseTexture(), vec2(u.div(5.3).add(seed.mul(3)), p.y.div(90))).g, blot1 = texture(noiseTexture(), vec2(u.div(2.6), p.y.div(26)).add(seed)).b; // (rain runs down: dirt lies in tongues narrower than a window's bay, never in clouds over three floors)
        const under1 = smoothstep(float(1.2).add(hang.mul(7)), 0.0, f8.y.sub(p.y));
        // a river's wall (embank.py): the same crust, rain running down it from every joint of its coping, a dark band as high as the floods stand, and green slime where it is always wet
        const quay1 = laid.mul(step(1.5, f12.x)).toVar(), wet1 = p.y.sub(rec(6).z).toVar();
        col.mulAssign(mix(vec3(1), vec3(0.60, 0.56, 0.52), max(under1.mul(0.75), smoothstep(0.55, 0.85, blot1.mul(0.6).add(hang.mul(0.4))).mul(0.55)).mul(max(old1, quay1.mul(0.9)))));
        col.mulAssign(mix(vec3(1), vec3(0.58, 0.57, 0.53), smoothstep(hang.mul(2.2).add(0.9), hang.mul(1.2).add(0.1), y).mul(rubble2).mul(0.75))); // damp from the ground, and moss in it
        // a castle's wall on its crag (landmarks.py gives it a stain of 1): weather has blackened half of it, in clouds that run down, and one still counts its courses from across the valley
        const ward1 = rubble2.mul(step(0.95, f12.x)).mul(oneMinus(quay1)).toVar();
        where(ward1.greaterThan(0.5), () => {
          const bed2 = floor(p.y.div(0.52)), one2 = h2(floor(u.div(1.15).add(h1(bed2.add(seed.mul(7))))), bed2.add(seed.mul(41))), told2 = smoothstep(0.55, 0.16, max(du, dv));
          const crust2 = smoothstep(0.40, 0.62, texture(noiseTexture(), vec2(u.div(17).add(seed.mul(9)), p.y.div(21))).r.mul(0.5).add(texture(noiseTexture(), vec2(u.div(3.7).add(seed), p.y.div(11))).b.mul(0.35)).add(hang.mul(0.15)));
          col.mulAssign(mix(vec3(1), mix(vec3(1), vec3(0.76, 0.75, 0.74), crust2).mul(mix(float(1), one2.mul(0.10).add(h1(bed2.add(seed.mul(23))).mul(0.24)).add(0.82), told2)), ward1));
        });
        where(step(1.5, f12.x).greaterThan(0.5), () => {
          const run1 = texture(noiseTexture(), vec2(u.div(1.9).add(seed), p.y.div(60))).r, high1 = hang.mul(0.9).add(run1.mul(0.7)).toVar();
          col.mulAssign(mix(vec3(1), vec3(0.62, 0.60, 0.56), smoothstep(high1.add(1.7), high1.add(0.5), wet1).mul(quay1)));
          col.mulAssign(mix(vec3(1), vec3(0.42, 0.50, 0.30), smoothstep(high1.mul(0.7).add(0.35), high1.mul(0.4).add(-0.05), wet1).mul(quay1)));
        });
       });
      }
      // a cathedral black with soot is no one gray: masons of six centuries put pale blocks among the black ones, whole stretches were cleaned, and rain washes what it reaches
      // (and a pale one is no plaster either: one still counts its courses from across the square, a stretch renewed is lighter, and gray stays where rain never comes)
      If(step(abs(f0.w.sub(19)), 0.5).mul(step(abs(f3.w.sub(3)), 0.5)).mul(step(18, f8.y.sub(f8.x))).greaterThan(0.5), () => {
        const black3 = step(dot(wall, vec3(0.21, 0.72, 0.07)), 0.1);
        const bed3 = floor(p.y.div(0.62)).toVar(), one3 = h2(floor(u.div(1.1).add(h1(bed3.add(seed.mul(7))))), bed3.add(seed.mul(41))), told3 = smoothstep(0.7, 0.2, max(du, dv)).mul(smoothstep(0.003, 0.014, max(du, dv))); // (up close the stone brings its own joints)
        const wash3 = texture(noiseTexture(), vec2(u.div(mix(float(11), float(4.7), black3)).add(seed), p.y.div(31))).b.mul(0.55).add(texture(noiseTexture(), vec2(u.div(13).add(seed.mul(5)), p.y.div(17))).r.mul(0.45)).toVar();
        const pale3 = mix(float(0.35), step(float(0.94).sub(smoothstep(0.45, 0.62, wash3).mul(0.3)), one3), told3);
        const seam3 = smoothstep(0.42, 0.5, abs(fract(p.y.div(0.62)).sub(0.5))).mul(told3), clean3 = smoothstep(0.36, 0.64, wash3).toVar();
        col.mulAssign(mix(mix(vec3(0.86, 0.85, 0.84), vec3(1.05, 1.04, 1.02), clean3), mix(vec3(0.62, 0.61, 0.62), vec3(1.5, 1.46, 1.36), clean3), black3)
          .mul(mix(float(1), one3.mul(mix(float(0.2), float(0.34), black3)).add(mix(float(0.9), float(0.83), black3)), told3)).mul(pale3.mul(black3).mul(0.75).add(1)).mul(oneMinus(seam3.mul(0.14))));
      });
      const flatN = normalize(n.add(T.mul(rel.x)).sub(vec3(0, 1, 0).mul(rel.y))).toVar();
      N0.assign(flatN);
      ao.assign(smoothstep(-0.6, 3.5, y).mul(0.32).add(0.68));
      const smooth = ao.toVar(), even = rough.toVar(), clear = sunny.toVar(); // the wall without its joints, for what is set into it
      // the walls of a concrete warehouse were poured in lifts: a level joint at every half metre, straight over the piers, and little else to see
      const lifts1 = step(abs(f0.w.sub(23)), 0.5).mul(step(3.55, r1.x)).mul(step(4.5, r1.y)).mul(oneMinus(plain)).toVar();
      // an old church or a castle knows how far under a ledge each place on its walls lies (soot.py)
      If(wallA.y.greaterThan(99.5), () => {
        const dirt = soiled(u, p.y, mod(wallA.y, 100).sub(1).max(0), n.y, float(0), mix(float(0.62), float(0.3), step(199.5, wallA.y)).mul(oneMinus(step(abs(f0.w.sub(18)), 0.5).mul(0.72)))); col.mulAssign(dirt.tint); // (plaster is painted over every thirty years: on it the tongues are a shade, or a yellow hall looks like planks)
      });
      // what was built since the war and stands three floors high is as often hung with slabs of stone or concrete as rendered: a hand's breadth of shade between them, and no two of one tone
      const young1 = oneMinus(step(0.1, f12.x)).toVar();
      const hung1 = young1.mul(max(step(abs(f0.w.sub(18)), 0.5), step(abs(f0.w.sub(23)), 0.5))).mul(oneMinus(lifts1)).mul(oneMinus(plain)).mul(step(8, f8.y.sub(f8.x))).mul(max(step(h1(seed.add(77)), 0.55), step(dot(wall, vec3(0.21, 0.72, 0.07)), 0.16))).toVar(); // (nobody renders a big wall in charcoal)
      If(hung1.greaterThan(0.5), () => {
        const broad1 = mix(float(0.9), float(1.45), h1(seed.add(78))), high2 = mix(float(0.52), float(0.74), h1(seed.add(79))), cu = u.div(broad1), cv = p.y.sub(f8.x).div(high2);
        const one1 = h2(floor(cu).add(seed.mul(13)), floor(cv)), gap1 = max(line(abs(fract(cu).sub(0.5)).sub(0.5).mul(broad1), 0.005, du), line(abs(fract(cv).sub(0.5)).sub(0.5).mul(high2), 0.005, dv));
        col.mulAssign(oneMinus(gap1.mul(0.62)).mul(one1.mul(0.11).add(0.945)));
        rough.assign(mix(rough, float(0.62), 0.5));
      });
      if (lent) If(laid.greaterThan(0.5), () => {
        const a = f14, b = rec(15).toVar(), sun = sky.sunDir;
        const q = facing(lent, { layer: a.x, metres: a.y, depth: a.z, level: a.w, grit: b.x, gritMetres: b.y }, skinAt, vec3(dot(sun, T), sun.y, dot(sun, n)));
        // across a street the joints of a wall hardly tell any more, only that one brick is not the next
        // (the blocks of a great old front, cut from many quarries and patched since, do)
        const great1 = step(f17.y, -0.01).toVar();
        // a wall's colour is told with its joints in it. The bricks alone are redder than that, and beside each other in the shade they would glow like paint
        const clay = step(abs(f0.w.sub(16)), 0.5), told1 = max(q.tint, vec3(0.02)).toVar(), pale1 = smoothstep(0.30, 0.52, dot(wall, vec3(0.2126, 0.7152, 0.0722))).mul(oneMinus(great1)).toVar(), even1 = mix(told1, vec3(dot(told1, vec3(0.2126, 0.7152, 0.0722))), max(clay.mul(0.45), pale1.mul(0.9))).toVar();
        // (a white wall is painted, one coat over bricks and joints alike: of what one brick differs from the next only a shade is left, or it is a bathroom's tiles)
        // the walls of a shed are sheets out of a mill, painted there: every rib alike, a line where one sheet laps the next, and no clouds on them
        const sheet1 = step(abs(f0.w.sub(22)), 0.5).toVar(), rib1 = abs(fract(u.div(0.25)).sub(0.5)).mul(0.25), ribbed1 = smoothstep(0.05, 0.015, fwidth(u));
        // (blocks of white stone are cut so true that a joint is a hair, hardly darker than they are. Arequipa's stood behind a net of black cracks)
        const hewn1 = step(abs(f0.w.sub(19)), 0.5).mul(pale1).toVar(); even1.assign(mix(even1, max(even1, vec3(0.86)), hewn1));
        col.mulAssign(mix(vec3(1), pow(even1, vec3(great1.mul(-0.40).add(1).mul(oneMinus(sheet1.mul(0.7))).mul(oneMinus(lifts1.mul(0.6))).mul(oneMinus(kept.mul(0.6))).mul(oneMinus(pale1.mul(0.72))))), mix(mix(float(0.55), float(0.72), great1), float(1), max(timber, smoothstep(42, 6, dist)))));
        // years of it: cleaner where somebody pointed or mended the wall, in whole bricks; dull and uneven elsewhere
        const block1 = step(abs(f0.w.sub(19)), 0.5), old = smoothstep(0.10, 0.17, f12.x).mul(step(0.5, abs(f0.w.sub(18)))).mul(oneMinus(block1.mul(0.75))).mul(oneMinus(smoothstep(0.26, 0.5, dot(wall, vec3(0.21, 0.72, 0.07))).mul(0.62))).mul(oneMinus(sheet1)).toVar(), whole = vec2(floor(u.div(0.215)).mul(0.215), floor(p.y.div(0.075)).mul(0.075)).toVar(); // not on plaster, and hardly on pale brick, where every patch would show
        const where1 = texture(noiseTexture(), whole.div(vec2(23, 17)).add(seed.mul(3))).level(0).r, where2 = texture(noiseTexture(), whole.div(vec2(5.3, 7.9)).add(seed.mul(5))).level(0).g;
        // (a mason works from a scaffold: a stretch of a few windows by a floor or two, its edge a brick this way or that. By a cloud's outline it was lichen on a tower's wall)
        const lift1 = floor(whole.y.add(where2.mul(0.5)).div(4.9)).toVar(), stretch1 = floor(whole.x.add(where2.mul(0.7)).div(6.3).add(h1(lift1.add(seed.mul(17))).mul(3))), high0 = smoothstep(26, 44, f8.y.sub(f8.x)).toVar();
        const mended = step(h2(stretch1.add(seed.mul(29)), lift1.mul(1.7)), 0.17), blot = texture(noiseTexture(), vec2(u.div(7.1).add(seed), p.y.div(4.3))).b;
        col.mulAssign(mix(vec3(1), mix(vec3(0.90, 0.89, 0.88), vec3(1.07, 1.05, 1.03), mended).mul(blot.mul(0.34).add(0.83)), old.mul(0.8)));
        // old brick up close is never one red. A brick in fifty lay next to the fire and is dark, another was hardly baked; soot stays where no rain comes, under the eaves above all;
        // and a pale haze lies in clouds: salt that came out of the wall, or the last of a paint that somebody once gave the ground floor
        If(clay.mul(old).greaterThan(0.05), () => {
          const bed1 = floor(p.y.div(0.075)), one1 = h2(floor(u.div(0.215).add(mod(bed1, 2).mul(0.5))), bed1.add(seed.mul(53))).toVar(), apart1 = smoothstep(0.24, 0.10, max(du, dv)).toVar();
          const fire1 = mix(float(0.97), mix(mix(float(1), float(0.62), step(one1, 0.018)), float(1.18), step(0.975, one1)), apart1);
          const black1 = texture(noiseTexture(), vec2(u.div(6.1).add(seed.mul(7)), p.y.div(38))).g.toVar(), high1 = f8.y.sub(p.y).toVar();
          const soot1 = max(smoothstep(float(0.8).add(black1.mul(4.5)), 0.0, high1), smoothstep(0.52, 0.80, black1.mul(0.55).add(where2.mul(0.45))).mul(0.85).mul(oneMinus(smoothstep(32, 60, f8.y.sub(f8.x)).mul(0.65))) /* (a tower is washed by every rain) */).toVar();
          const once1 = step(h1(seed.add(61)), 0.45).mul(smoothstep(4.6, 3.4, y.add(where2.mul(2).sub(1)))).mul(smoothstep(0.48, 0.72, where1.mul(0.7).add(blot.mul(0.3)))).mul(0.55), salt1 = smoothstep(0.62, 0.80, where2.mul(0.6).add(blot.mul(0.4))).mul(0.30).mul(oneMinus(high0)).toVar();
          const share1 = max(once1, salt1).mul(oneMinus(soot1.mul(0.6))).toVar(), speck1 = texture(noiseTexture(), vec2(u.div(0.43).add(seed), p.y.div(0.31))).r;
          const crust1 = share1.mul(speck1.mul(0.5).add(0.6)).mul(mix(float(1), h1(one1.mul(971)).mul(0.5).add(0.75), apart1)).toVar(); // (a haze that wanders over the bricks, never spots on single ones)
          const by1 = clay.mul(old).toVar();
          col.mulAssign(mix(vec3(1), vec3(fire1).mul(mix(vec3(1), vec3(0.50, 0.47, 0.46), soot1)), by1));
          col.assign(mix(col, vec3(0.50, 0.45, 0.40).mul(speck1.mul(0.5).add(0.75)), crust1.mul(by1).mul(0.42)));
        });
        col.mulAssign(mix(float(1), smoothstep(0.022, 0.03, rib1).mul(0.16).add(0.86).mul(line(fract(u.div(3)).sub(0.5).mul(3), 0.006, du).mul(-0.25).add(1)), sheet1.mul(ribbed1)));
        // limewash by the sea: bleached here, damp there, gone over in patches with a bucket that never quite matched, and flaked down to gray render low on the wall
        const washed = step(abs(f0.w.sub(18)), 0.5).mul(smoothstep(0.14, 0.30, f12.x)).mul(oneMinus(kept.mul(0.8))).toVar();
        If(washed.greaterThan(0.01), () => {
          const slow1 = texture(noiseTexture(), vec2(u.div(13).add(seed.mul(3)), p.y.div(9.5))).rgb.toVar(), quick1 = texture(noiseTexture(), vec2(u.div(3.1).add(seed.mul(11)), p.y.div(2.3))).rgb.toVar();
          const again = smoothstep(0.70, 0.73, slow1.b.mul(0.7).add(quick1.r.mul(0.3))), weak = max(smoothstep(3.4, 0.2, y), max(smoothstep(1.2, 0.1, min(u, select(kind.lessThan(0.5), r0.y.sub(u), float(99)))).mul(0.62), smoothstep(1.3, 0.1, f8.y.sub(p.y)).mul(0.5))) /* it comes off where water gets in: at the foot, down a corner, under the eaves */, spared = step(h1(seed.add(dot(n.xz, vec2(3.1, 7.7)))), 0.62) /* and two walls of three are sound */, gray2 = dot(col, vec3(0.30, 0.59, 0.11));
          col.mulAssign(mix(float(1), slow1.r.sub(0.53).mul(0.55).add(quick1.b.sub(0.5).mul(0.10)).add(1).clamp(0.78, 1.15), washed));
          col.assign(mix(col, mix(col, vec3(gray2), 0.16).mul(1.09), again.mul(washed).mul(0.8)));
          // the coat is a finger thick and breaks in flakes: under it the gray first coat, and where that has gone too the bricks. Its upper lip throws a line of shade, the lower one catches the light
          const loose1 = slow1.b.mul(0.45).add(quick1.r.mul(0.55)).sub(0.14).add(weak.mul(mix(float(0.27), float(0.16), spared))).toVar(); // (hardly ever in the middle of a wall: there it looked stamped on)
          If(loose1.greaterThan(0.74), () => {
            const flake = (up: number): N => { const at = vec2(u, p.y.add(up)); return loose1.add(texture(noiseTexture(), at.div(vec2(0.83, 0.61)).add(seed)).r.sub(0.5).mul(0.11)).add(texture(noiseTexture(), at.div(vec2(0.17, 0.13)).add(seed.mul(7))).g.sub(0.5).mul(0.045)); };
            const soft1 = fwidth(p.y).mul(0.35).add(0.002).min(0.02), gone = (f: N): N => smoothstep(float(0.82).sub(soft1), float(0.82).add(soft1), f), here1 = flake(0).toVar(), bare = gone(here1).toVar(), over1 = gone(flake(0.022)).toVar(), nigh = smoothstep(0.020, 0.006, max(du, dv)).toVar();
            const row1 = floor(p.y.div(0.075)), stone1 = vec2(fract(u.div(0.215).add(mod(row1, 2).mul(0.5))).sub(0.5).abs().mul(0.215), fract(p.y.div(0.075)).sub(0.5).abs().mul(0.075)), joint1 = max(smoothstep(0.099, 0.104, stone1.x), smoothstep(0.029, 0.034, stone1.y)).mul(nigh);
            const clay1 = mix(vec3(0.30, 0.150, 0.095), vec3(0.37, 0.215, 0.140), h2(floor(u.div(0.215).add(mod(row1, 2).mul(0.5))), row1.add(seed.mul(31)))), first1 = mix(vec3(0.36, 0.33, 0.29), vec3(0.42, 0.35, 0.26), h1(seed.add(97))).mul(quick1.r.mul(0.5).add(0.75));
            const under1 = mix(first1, mix(clay1, vec3(0.33, 0.30, 0.26), joint1), smoothstep(0.855, 0.868, here1).mul(0.9));
            col.assign(mix(col, under1, bare.mul(washed).mul(0.9)));
            col.mulAssign(mix(float(1), float(0.50), bare.mul(oneMinus(over1)).mul(nigh).mul(washed)).mul(mix(float(1), float(1.16), over1.mul(oneMinus(bare)).mul(nigh).mul(washed))));
          });
        });
        // any plaster that has stood a few winters: the street splashed up its foot, damp gray-green with a ragged upper edge, and clouds where it dries slowly
        // (where the ground falls away the wall goes down with it, and is no wetter for that: Manarola's houses had stood in five metres of tide mark)
        const coat6 = step(abs(f0.w.sub(18)), 0.5).mul(oneMinus(young1)).toVar();
        If(coat6.greaterThan(0.5), () => {
          const many6 = smoothstep(0.08, 0.30, rec(12).x).toVar(), a6 = texture(noiseTexture(), vec2(u.div(2.7).add(seed.mul(11)), p.y.div(3.1))).rgb.toVar(), b6 = texture(noiseTexture(), vec2(u.div(0.71).add(seed.mul(3)), p.y.div(1.9))).r;
          const wet6 = smoothstep(0.62, 0.0, y.sub(a6.r.mul(1.5).sub(0.45)).add(b6.sub(0.5).mul(0.5))).mul(smoothstep(-2.4, -0.7, y.add(a6.b))).mul(many6.mul(0.6).add(0.35)).toVar();
          col.mulAssign(mix(vec3(1), vec3(0.60, 0.585, 0.52), wet6.mul(b6.mul(0.6).add(0.62))));
          col.mulAssign(texture(noiseTexture(), vec2(u.div(5.7).add(seed.mul(7)), p.y.div(8.3))).g.sub(0.5).mul(many6.mul(0.26).add(0.08)).add(a6.g.sub(0.5).mul(many6.mul(0.10).add(0.03))).mul(oneMinus(kept.mul(0.7))).add(1)); // (broad clouds: small ones looked dabbed on with a sponge)
        });
        rough.assign(q.rough);
        // plaster is flat: what tells its years is stain and worn paint, not dents. Old lime plaster (the only one 2.2 m wide, and 14 mm deep in the pack) may be told to be flatter still
        const lime = abs(f0.w.sub(18)).lessThan(0.5), told = select(lime.and(abs(a.y.sub(2.2)).lessThan(0.01)), a.z.div(0.0139).clamp(0, 1), float(1)), dented = select(lime, min(told, 0.32), hewn1.mul(-0.65).add(1)).toVar();
        N0.assign(normalize(n.sub(T.mul(q.slope.x).add(vec3(0, 1, 0).mul(q.slope.y)).mul(dented))));
        ao.mulAssign(mix(float(1), q.open, dented));
        sunny.mulAssign(mix(float(1), q.lit, dented));
      });

      If(lifts1.greaterThan(0.5), () => {
        const at1 = fract(p.y.sub(f8.x).div(0.55)).sub(0.5).mul(0.55).toVar(), cut1 = cover(at1, float(-0.016), float(0.016), dv).toVar();
        col.mulAssign(oneMinus(cut1.mul(0.42))); ao.mulAssign(oneMinus(cut1.mul(0.4)));
        N0.assign(normalize(N0.add(vec3(0, 1, 0).mul(at1.div(0.016).clamp(-1, 1).mul(cut1).mul(-0.7)).mul(near)))); // (its upper lip looks down, its lower one catches the light)
      });

      // render on a parapet: rain gets behind it. Dark under the coping, patched with whatever was left in the bucket, cracked
      If(plain.greaterThan(0.5), () => {
        const big = texture(noiseTexture(), vec2(u.div(4.1).add(seed), p.y.div(3.3))).r, mid = texture(noiseTexture(), vec2(u.div(0.83).add(seed), p.y.div(0.71))).g, hung = texture(noiseTexture(), vec2(u.div(1.9).add(seed.mul(5)), p.y.div(9))).b;
        const down = f8.y.add(mix(float(0.45), float(0.9), step(0.455, tallTop))).sub(p.y).toVar(), damp = smoothstep(1.3, 0.0, down).mul(smoothstep(0.30, 0.75, hung));
        const mend = smoothstep(0.60, 0.62, texture(noiseTexture(), vec2(floor(u.div(0.9).add(mid.mul(0.12))).mul(0.37).add(seed), floor(p.y.div(0.7).add(big.mul(0.2))).mul(0.21))).level(0).b);
        const crack = smoothstep(0.012, 0.003, abs(texture(noiseTexture(), vec2(u.div(2.7).add(seed.mul(9)), p.y.div(2.2))).g.sub(0.5))).mul(near);
        col.assign(wall.mul(big.mul(0.22).add(mid.mul(0.10)).add(0.84)).mul(oneMinus(damp.mul(0.22))).mul(mix(vec3(1), vec3(0.90, 0.89, 0.88), mend)).mul(oneMinus(crack.mul(0.25))));
        rough.assign(0.93);
      });

      // string courses of one darker brick, now and then two
      where(mod(said, 16).greaterThan(7.4), () => {
        const course5 = floor(p.y.div(0.375)), striped = step(7.5, mod(said, 16)).mul(oneMinus(bareTop)).mul(max(cover(mod(p.y, 0.375), float(0.075), float(0.15), dv), cover(mod(p.y, 0.375), float(0.225), float(0.30), dv).mul(step(mod(course5, 4), 0.5)))).toVar();
        col.assign(mix(col, vec3(0.13, 0.047, 0.033).mul(col.div(max(wall, vec3(0.02))).clamp(0.4, 1.4)), striped));
      });

      const boarded = (boards: N): void => { // dark planks over a wall of stone, as in the Alps
        const gapB = line(abs(fract(u.div(0.17)).sub(0.5)).sub(0.5).mul(0.17), 0.012, du).mul(near), plank = h2(floor(u.div(0.17)), seed.mul(31));
        const larch = mix(mix(vec3(0.125, 0.066, 0.032), vec3(0.205, 0.185, 0.158), clamp(f12.w, 0, 1)), vec3(0.27, 0.15, 0.065), clamp(f12.w.sub(1), 0, 1));
        col.assign(mix(col, larch.mul(plank.mul(0.5).add(0.75)).mul(mix(float(0.8), float(1.15), grime)).mul(oneMinus(gapB.mul(0.65))), boards));
        rough.assign(mix(rough, float(0.8), boards));
      };
      const footAt = f8.x.toVar(), f3b = f3.w;
      If(kind.lessThan(0.5), () => {
        footAt.assign(r0.z);
        const r2 = rowAt(rowId, 2).toVar();
        const f4 = rec(4).toVar(), f5 = rec(5).toVar(), f6 = rec(6).toVar(), f7 = rec(7).toVar();
        const len = max(r0.y, 0.3), ground = r0.z, first = r0.w, storey = max(r1.x, 1), floors = r1.y, bays = r1.z, code = r1.w.toVar();
        const face = mod(code, 4).toVar(), low = floor(mod(code.div(4), 4)).toVar(), attic = floor(mod(code.div(16), 2)), units = floor(code.div(32)).toVar();
        const type = f3.w, curtain = step(0.5, type).mul(step(type, 1.5)).toVar(), shed = step(1.5, type).mul(step(type, 2.5)).toVar(), church = step(2.5, type).mul(step(type, 3.5)).toVar(), classical = step(3.5, type).toVar();
        const sash = f3.rgb, accent = f4.rgb;
        // a landmark's wall brings its own windows, packed below zero where others keep their shops: width, height, foot, arch
        const told2 = step(r2.w, -0.5).toVar(), own = told2.mul(step(first.sub(ground), 0.01)).toVar() /* a house whose fronts differ has them too, and stays a house: it has a floor at the street */, pack = max(r2.w.negate(), 0).toVar();
        f5.assign(mix(f5, vec4(mod(pack, 512).mul(0.05), mod(floor(pack.div(512)), 512).mul(0.05), mod(floor(pack.div(262144)), 16).mul(0.25), floor(pack.div(4194304))), told2));
        const yg = p.y.sub(ground).toVar(), under = step(p.y, first).mul(step(0.5, first.sub(ground))).toVar();
        const stoop = floor(mod(r2.y.div(8), 2)).toVar(), lift = stoop.mul(1.05).toVar();

        const V = vec3(dot(view, T), view.y, dot(view, n).negate().max(0.04)).toVar();
        const S = vec3(dot(sky.sunDir, T), sky.sunDir.y, dot(sky.sunDir, n).max(0.02)).toVar();

        const f10 = rec(10).toVar(), f11 = rec(11).toVar();
        const bw = len.div(max(bays, 1)).toVar();
        // a tall building's frame, its piers and the edges of its floors, stands out from what fills it: this wall is the
        // face of the frame, and between it the eye goes on to the wall behind, or meets the side of a pier or a slab on the way
        const uu = float(u).toVar(), py = float(p.y).toVar(), face1 = float(0).toVar(), lip = float(0).toVar(), lipN = vec3(0, 1, 0).toVar(), lit1 = float(1).toVar(), deep1 = float(1).toVar();
        const slabbed = step(0.01, f10.z).toVar(), piered = step(0.005, f10.w).toVar();
        // (the piers of a brick warehouse stand on the pavement; under a row of shops they are iron and glass)
        const stood = piered.mul(oneMinus(slabbed)).mul(step(abs(f0.w.sub(16)), 0.5)).mul(step(r2.w, 0.5)).toVar(), from0 = mix(first, ground, stood).toVar();
        If(f10.y.greaterThan(0.005).and(bays.greaterThan(0.5)).and(p.y.greaterThan(from0)).and(p.y.lessThan(first.add(floors.mul(storey)))), () => {
          const E = f10.y, pb = bw.mul(max(f11.w, 1)).toVar(), k0 = floor(u.div(pb)).mul(pb).toVar(), fl = floor(p.y.sub(first).div(storey)).toVar();
          const a0 = select(piered.greaterThan(0.5), k0.add(f10.w), float(-9)).toVar(), a1 = select(piered.greaterThan(0.5), min(k0.add(pb), len).sub(f10.w), len.add(9)).toVar();
          const b0 = select(slabbed.greaterThan(0.5), first.add(fl.mul(storey)).add(f10.z), from0).toVar(), b1 = first.add(select(slabbed.greaterThan(0.5), fl.add(1), floors).mul(storey)).toVar();
          face1.assign(oneMinus(cover(u, a0, a1, du).mul(cover(p.y, b0, b1, dv))));
          const ex = u.add(V.x.div(V.z).mul(E)).toVar(), ey = p.y.add(V.y.div(V.z).mul(E)).toVar(), outX = step(ex, a0).add(step(a1, ex)).min(1).toVar(), outY = step(ey, b0).add(step(b1, ey)).min(1).toVar();
          lip.assign(max(outX, outY).mul(step(face1, 0.5)));
          lipN.assign(select(outX.greaterThan(0.5), T.mul(select(V.x.greaterThan(0), float(-1), float(1))), vec3(0, select(V.y.greaterThan(0), float(-1), float(1)), 0)));
          If(face1.lessThan(0.5), () => { uu.assign(clamp(ex, max(a0, 0), min(a1, len))); py.assign(clamp(ey, b0.add(0.001), b1.sub(0.001))); });
          lit1.assign(mix(cover(uu.add(S.x.div(S.z).mul(E)), a0, a1, du.add(0.02)).mul(cover(py.add(S.y.div(S.z).mul(E)), b0, b1, dv.add(0.02))), float(1), max(face1, lip)));
          const rimmed = min(min(uu.sub(a0), a1.sub(uu)), min(py.sub(b0), b1.sub(py)));
          deep1.assign(mix(smoothstep(0, E.mul(1.8).add(0.15), rimmed).mul(0.42).add(0.58), float(1), face1));
        });

        // the grid of openings: whole bays along the wall, whole floors up it
        const cu = uu.div(bw).toVar(), iu = floor(cu).toVar(), fu = cu.sub(iu).mul(bw).toVar();
        const cv = py.sub(first).div(storey).toVar(), iv = select(under.greaterThan(0.5), float(-1), floor(cv)).toVar();
        const ch = select(under.greaterThan(0.5), first.sub(ground), storey).toVar();
        const fv = select(under.greaterThan(0.5), yg, cv.sub(floor(cv)).mul(storey)).toVar();
        const inGrid = step(ground, p.y).mul(step(cv, floors)).mul(step(0.5, bays)).toVar();
        const rnd = h2(iu.add(seed.mul(91)), iv.add(seed.mul(37)).add(max(r2.w, 0).mul(0.01))).toVar();
        const shopFloor = under.mul(step(0.5, low)).toVar(), shopHigh = min(first.sub(ground), mix(float(SHOP_HIGH), float(99), step(1.5, low))).toVar(), shopZone = shopFloor.mul(step(yg, shopHigh)).mul(step(-0.01, yg)).toVar(); // the ground floor is drawn by other rules, down to its own floor: where the street falls away the wall goes on
        const isDoor = under.mul(step(abs(iu.sub(r2.x)), 0.5)).mul(oneMinus(step(0.5, low).mul(oneMinus(step(1.5, low).mul(step(low, 2.5)))))).toVar();
        inGrid.mulAssign(oneMinus(shopFloor)).mulAssign(oneMinus(isDoor)).mulAssign(oneMinus(face1)).mulAssign(oneMinus(lip));
        // what fills the frame, and the frame: the wall's own stuff, or concrete where floors show
        const bare = trimC.mul(mix(float(0.86), float(1.06), grime)).mul(streak.mul(0.2).add(0.9)), framing = max(max(face1, lip).mul(max(slabbed, curtain)), float(0)).toVar();
        If(f10.y.greaterThan(0.005), () => {
          const above = step(first, p.y).mul(step(p.y, first.add(floors.mul(storey)))).mul(step(0.5, bays));
          col.assign(mix(mix(col, col.mul(f11.rgb).div(max(wall, vec3(0.01))), above.mul(oneMinus(max(face1, lip)))), bare, framing.mul(above)));
          N0.assign(normalize(mix(N0, lipN, lip.mul(0.9))));
          ao.mulAssign(mix(deep1, float(0.72), lip));
        });

        const ww = min(f5.x.mul(mix(float(1), float(0.86), step(face, 1.5))), bw.sub(mix(float(0.36), float(0.05), curtain))).max(0.3).toVar();
        const wh = min(f5.y, ch.sub(f5.z).sub(mix(float(0.28), float(0.02), curtain))).max(0.4).toVar();
        const sill = min(f5.z.add(under.mul(lift)), ch.sub(wh).sub(0.1)).max(0.05).toVar();
        const x0 = bw.sub(ww).mul(0.5).toVar(), x1 = x0.add(ww).toVar(), D = min(f6.z.mul(select(face.lessThan(1.5), float(0.8), float(1))), ww.mul(church.mul(0.09).add(0.13)).max(0.07)).toVar(); // (deeper than that, a slender window along a lane shows nothing but its own cheek, like a niche: a thumb deep in timber, a hand in stone; a church's are deeper)
        // how windows share a tall wall, and its balconies; openings.ts has the same sums
        const rhythm = mod(f10.x, 8).toVar(), sleeve = floor(f10.x.div(8)).toVar(), sym = min(iu, bays.sub(1).sub(iu)).toVar(), each = mod(f12.y, 16), guard = floor(f12.y.div(256)).toVar();
        const cutIn = step(0.5, each).mul(step(0.5, iv)).mul(step(2.2, bw)).mul(step(1.5, bays)).mul(step(mod(sym.add(mod(floor(f12.y.div(16)), 16)), max(each, 1)), 0.5)).toVar(), inset = cutIn.mul(step(guard, 2.5)).toVar();
        If(rhythm.greaterThan(0.5).or(cutIn.greaterThan(0.5)), () => {
          const up1 = oneMinus(under), last = step(bays.sub(1.5), iu).toVar(), start = step(iu, 0.5).toVar(), side = bw.sub(ww).mul(0.5).toVar(), is = (k: number): N => step(abs(rhythm.sub(k)), 0.5).mul(up1);
          const move = max(side.sub(0.2), 0).mul(is(1)).mul(select(mod(iu, 2).lessThan(0.5), oneMinus(last), float(-1))), small = is(2).mul(step(0.5, mod(sym, 2))).mul(step(2.5, bays)).toVar();
          const strip = is(3), round = is(4).mul(step(2.5, bays));
          x0.assign(mix(mix(mix(x0.add(move), x0.add(ww.mul(0.24)), small), start.mul(0.45), strip), float(0.05), round.mul(start)));
          x1.assign(mix(mix(mix(x1.add(move), x1.sub(ww.mul(0.24)), small), bw.sub(last.mul(0.45)), strip), bw.sub(0.05), round.mul(last)));
          sill.addAssign(wh.mul(0.3).mul(small)); wh.mulAssign(oneMinus(small.mul(0.3)));
          If(cutIn.greaterThan(0.5), () => {
            x0.assign(0.12); x1.assign(bw.sub(0.12));
            sill.assign(max(f10.z.mul(step(0.005, f10.y)).add(0.02), 0.03)); wh.assign(ch.sub(sill).sub(mix(float(0.42), float(0.2), inset)));
            f6.x.assign(3); f6.y.assign(1);
            // some have been glazed in by whoever lives there
            D.assign(mix(D, mix(float(1.3), float(0.1), step(h1(rnd.add(71)), 0.16).mul(step(guard, 0.5))), inset));
          });
          ww.assign(x1.sub(x0));
        });
        const v0 = sill, v1 = sill.add(wh).toVar();
        const arched1 = mod(floor(said.div(16)), 8).toVar(), vaulted = step(0.5, arched1).mul(step(abs(floors.sub(arched1).sub(iv)), 0.5)).toVar();
        const arch = mix(f5.w, float(2), vaulted).toVar();
        // a window bricked up long ago, told by every so many from the right
        const each1 = mod(said, 8), blank1 = step(0.5, each1).mul(step(1.5, face)).mul(oneMinus(under)).mul(step(abs(mod(bays.sub(1).sub(iu), max(each1, 1)).sub(each1.sub(1))), 0.5)).toVar(), bricked = col.toVar(), brickedN = N0.toVar();
        const crown = (x: N): N => { // how far the head of the opening drops at x
          const k = clamp(x.sub(x0.add(x1).mul(0.5)).div(ww.mul(0.5)), -1, 1), k2 = k.mul(k);
          return select(arch.lessThan(0.5), float(0), select(arch.lessThan(1.5), k2.mul(ww).mul(0.10), select(arch.lessThan(2.5), oneMinus(sqrt(max(oneMinus(k2), 0))).mul(ww).mul(0.5), abs(k).pow(1.61).mul(ww).mul(0.72))));
        };
        const open = (x: N, v: N, grow: N, du_: N, dv_: N): N => cover(x, x0.sub(grow), x1.add(grow), du_).mul(cover(v, v0.sub(grow), v1.add(grow).sub(crown(x)), dv_));
        // openings.ts asks the same question, for what hangs round the windows
        const keep = step(lotNode(iu, float(90), rowId), oneMinus(shed.mul(0.45))).mul(step(float(0.06).mul(step(face, 2.5)).mul(step(bays, 4.5)), lotNode(iu, iv, rowId))).toVar();
        const win = open(fu, fv, float(0), du, dv).mul(inGrid).mul(keep).toVar();
        // over round heads in a wall of two bricks: a pale ring, a dark one and a thin label, sprung from a dark belt
        If(vaulted.greaterThan(0.5).and(mod(said, 16).greaterThan(7.5)), () => {
          const half = ww.mul(0.5), dx = fu.sub(x0.add(x1).mul(0.5)).toVar(), dy = fv.sub(v1.sub(half)).toVar(), r = length(vec2(dx, dy)).sub(half).toVar(), dr1 = max(du, dv).toVar(), up1 = step(0, dy).mul(inGrid);
          const wide1 = min(bw.sub(ww).mul(0.5), float(0.56)).toVar(), turn1 = dx.atan(dy.max(1e-3)), dark1 = vec3(0.115, 0.055, 0.048);
          const brick = mix(float(1), step(0.10, fract(turn1.mul(half.add(0.3)).div(0.075))).mul(0.3).add(0.72).mul(h1(floor(turn1.mul(half.add(0.3)).div(0.075)).add(iu.mul(41))).mul(0.4).add(0.8)), near);
          const pale1 = cover(r, float(0.05), wide1.mul(0.48), dr1).mul(up1), deep = cover(r, wide1.mul(0.48), wide1.mul(0.90), dr1).mul(up1), label = cover(r, wide1.mul(0.90), wide1, dr1).mul(up1), bead = cover(r, float(-0.02), float(0.05), dr1).mul(up1);
          const belt = cover(dy, float(-0.24), float(0), dv).mul(oneMinus(cover(fu, x0.sub(0.05), x1.add(0.05), du))).mul(inGrid), stud = step(abs(fract(u.div(0.15)).sub(0.5)), 0.3).mul(near), lozenge = step(abs(abs(dx).sub(bw.mul(0.5))).add(abs(dy.add(0.52))), 0.13).mul(inGrid);
          const plainWall = wall.mul(mix(float(0.8), float(1.05), grime)).toVar();
          col.assign(mix(col, plainWall, max(max(cover(r, float(0), wide1, dr1).mul(up1), belt), 0)));
          col.assign(mix(col, plainWall.mul(brick), pale1));
          col.assign(mix(col, dark1.mul(brick), max(deep, belt.mul(stud.mul(0.4).add(0.6)))));
          col.assign(mix(col, dark1.mul(0.55), max(label, lozenge.mul(0.8))));
          col.assign(mix(col, trimC.mul(1.1), bead));
          N0.assign(normalize(N0.add(T.mul(dx).add(vec3(0, 1, 0).mul(dy)).div(r.add(half).max(0.05)).mul(label.sub(cover(r, float(0.0), float(0.05), dr1).mul(up1).mul(0.5))).mul(0.8))));
          // the label stands out and keeps a line of shade under it
          col.mulAssign(oneMinus(smoothstep(0.06, 0.0, abs(r.sub(wide1.mul(0.90)))).mul(up1).mul(0.35)));
        });

        // --- what is drawn round it, on the face of the wall
        const sur = f6.w, framed = step(0.5, sur).mul(oneMinus(step(1.5, sur).mul(max(step(sur, 2.5), step(abs(f0.w.sub(16)), 0.5))))), hooded = step(1.5, sur);
        const bareSill = step(sur, 0.5).mul(step(abs(f0.w.sub(16)), 0.5)).mul(oneMinus(curtain)).mul(oneMinus(shed)).mul(oneMinus(own)); // the plainest brick front has a slab of bluestone under each window
        const ring = open(fu, fv, float(0.12), du, dv).mul(framed);
        const lintel = cover(fu, x0.sub(0.14), x1.add(0.14), du).mul(cover(fv, v1.sub(crown(fu)), v1.add(0.24).sub(crown(fu).mul(0.6)), dv)).mul(hooded);
        const shelf = cover(fu, x0.sub(0.12), x1.add(0.12), du).mul(cover(fv, v0.sub(0.12), v0, dv)).mul(max(step(0.5, sur), bareSill));
        const outer = max(ring, max(lintel, shelf)).mul(inGrid).mul(keep).toVar();
        // over a plain arched opening in brick, two rings of bricks on edge: level courses can't carry themselves across a gap
        const hoop = bareSill.mul(max(step(0.5, arch), old)) /* (in an old center the flat ones have theirs too, as in Delft: a course of bricks on end) */.mul(step(arch, 2.5)).mul(oneMinus(vaulted.mul(step(7.5, mod(said, 16))))).mul(inGrid).mul(keep).toVar();
        If(hoop.greaterThan(0.5), () => {
          const half = ww.mul(0.5), dx = fu.sub(x0.add(x1).mul(0.5)).toVar(), dy = fv.sub(v1.sub(half)).toVar(), turned = step(1.5, arch);
          const over2 = mix(fv.sub(v1.sub(crown(fu))), length(vec2(dx, dy)).sub(half), turned).toVar(), row2 = floor(over2.div(0.115)).toVar();
          const way = mix(dx.sub(dx.mul(over2).div(ww).mul(0.5)), dx.atan(dy.max(1e-3)).mul(half.add(0.12)), turned).div(0.075).add(row2.mul(0.5)).toVar(), fine = smoothstep(0.045, 0.015, max(du, dv));
          const there = cover(over2, float(0), float(0.23), dv).mul(max(turned.mul(step(0, dy)), cover(fu, x0.sub(0.03), x1.add(0.03), du).mul(oneMinus(turned))));
          const joint = max(line(fract(way).sub(0.5).abs().sub(0.5).mul(0.075), 0.005, du), line(fract(over2.div(0.115)).sub(0.5).abs().sub(0.5).mul(0.115), 0.005, dv)).mul(fine);
          const fired = wall.mul(mix(float(0.92), h1(floor(way).add(row2.mul(17)).add(iu.mul(31)).add(iv.mul(7))).mul(0.42).add(0.70), fine)).mul(mix(float(0.88), float(1.06), grime)).mul(vec3(0.90, 0.82, 0.80));
          col.assign(mix(col, mix(fired, mix(wall, vec3(0.30, 0.27, 0.24), 0.5), joint.mul(0.75)), there));
        });
        const lines = cover(fv, float(0), float(0.2), dv).mul(step(0, cv)).mul(step(cv, floors.add(0.1))).mul(f7.y).mul(step(f7.y, 1.5)).mul(oneMinus(own)).mul(step(1.5, face));
        // the upper floors of an Alpine house boarded in dark wood: a band of 2 or more says from which floor up
        where(f7.y.greaterThan(1.4), () => {
          const boards = step(1.5, f7.y).mul(step(first.add(storey.mul(min(f7.y.sub(2), floors))).sub(0.25), p.y) /* (over a single floor the gable at least) */).toVar();
          boarded(boards);
        });
        // a dressed ground floor: courses cut deep, a paler stone
        const dressed = mod(f7.z, 10).toVar(), dado = floor(f7.z.div(10)).mul(0.1).toVar(); // tens: how high the wall is painted in the trim's colour, in tenths of a metre
        where(dressed.greaterThan(0.01), () => {
          const course = fract(yg.div(0.46)), groove = under.mul(dressed).mul(step(0.5, face)).mul(oneMinus(shopZone));
          const cut = line(course.sub(0.5).abs().sub(0.5), 0.045, fwidth(yg).div(0.46).max(1e-4)).mul(groove).mul(near);
          col.assign(mix(col, mix(wall, trimC, 0.6).mul(mix(float(0.9), float(1.05), grime)), groove.mul(0.55)));
          col.mulAssign(oneMinus(cut.mul(0.45)));
        });
        where(dado.greaterThan(0.04), () => {
          const cased = step(6, dado).toVar(), brushed = dado.add(sin(u.mul(1.7).add(seed)).mul(0.03).add(sin(u.mul(7.3)).mul(0.012)).mul(oneMinus(cased))); // by hand
          // over two floors high it is no paint but the stone that an old tower's foot is cased in, in blocks (oldtowers.py)
          const bed = yg.div(0.58).toVar(), lay = u.div(1.24).add(floor(bed).mul(0.5)).toVar(), joint = max(line(fract(bed).sub(0.5).abs().sub(0.5), 0.022, fwidth(yg).div(0.58).max(1e-4)), line(fract(lay).sub(0.5).abs().sub(0.5), 0.010, fwidth(u).div(1.24).max(1e-4)));
          const stone = trimC.mul(mix(float(0.84), float(1.04), grime)).mul(mix(float(1), h2(floor(bed).add(floor(lay).mul(17)), seed.mul(13)).mul(0.16).add(0.92).mul(oneMinus(joint.mul(near).mul(0.45))), cased)).toVar(), clad = oneMinus(step(brushed, yg)).mul(step(0.05, dado)).mul(oneMinus(shopZone)).toVar();
          // (and where the trim is of dark stone, not of paint, it is a wall older than the house: big blocks without mortar, each cushioned, no two beds alike. Cusco)
          const lumT = trimC.dot(vec3(0.21, 0.72, 0.07)), hewn = oneMinus(cased).mul(step(0.85, dado)).mul(step(lumT, 0.26)).mul(step(trimC.b.mul(1.15), trimC.r)).mul(step(trimC.r, trimC.b.mul(2.6))).toVar();
          // each joint stands off its place by up to a third of a block, so that one is three times as long as the next
          const shifted = (x: N, by: (i: N) => N): [off: N, way: N, who: N] => { const i = floor(x).toVar(), f = fract(x).toVar(), a = by(i).toVar(), b = by(i.add(1)).add(1).toVar(), lo = select(f.lessThan(a), by(i.sub(1)).sub(1), select(f.greaterThan(b), b, a)).toVar(), hi = select(f.lessThan(a), a, select(f.greaterThan(b), by(i.add(2)).add(2), b)).toVar(); return [min(f.sub(lo), hi.sub(f)).toVar(), sign(f.sub(lo.add(hi).mul(0.5))).toVar() /* (toward which joint the face bends) */, i.add(floor(lo.add(0.5)))]; };
          const [vH, wayV, rowN] = shifted(yg.div(0.40), (i) => h2(i, seed.mul(41)).sub(0.5).mul(0.42)), longH = h2(rowN, seed.mul(31)).mul(0.2).add(0.5).toVar(), colH = u.div(longH).add(h2(rowN.add(9), seed.mul(17)).mul(7)).toVar(), offH = (i: N): N => h2(i.add(rowN.mul(7)), seed.mul(23)).sub(0.5).mul(0.62);
          const [uH, wayU, colN] = shifted(colH, offH), eu = uH.mul(longH).toVar(), ev = vH.mul(0.40).toVar(), edgeB = min(eu, ev).toVar(), seam = smoothstep(0.008, 0.002, edgeB).mul(near), bent = smoothstep(0.05, 0.0, edgeB).mul(0.34).toVar(), sides_ = step(eu, ev);
          const andesite = mix(trimC, vec3(0.97, 1.0, 0.98).mul(lumT.mul(1.35)), 0.65);
          const block = andesite.mul(h2(rowN.add(colN.mul(13)), seed.mul(19)).mul(0.34).add(0.83)).mul(s.tint).mul(mix(float(0.88), float(1.06), grime)).mul(oneMinus(seam.mul(0.5)));
          col.assign(mix(col, mix(stone, block, hewn), clad));
          N0.assign(normalize(mix(N0, n, clad.mul(max(cased, hewn.mul(0.1))).mul(0.85)).add(T.mul(wayU.mul(sides_)).add(vec3(0, wayV.mul(oneMinus(sides_)), 0)).mul(bent).mul(clad.mul(hewn).mul(near)))));
        });
        // half columns between the bays of a grand front
        const pil = classical.mul(oneMinus(own)).mul(step(1.5, face)).mul(step(1.5, bays)).toVar(), pu = min(fu, bw.sub(fu)).toVar(), shaft = cover(pu, float(-1), float(0.36), du).mul(pil).toVar();
        // (a side or a back is painted plainer, and as solid: no boards show through)
        col.assign(mix(col, mix(mix(mix(wall, trimC, 0.7), trimC, step(1.5, face)), vec3(0.235, 0.225, 0.21), bareSill.mul(shelf)).mul(mix(float(0.88), float(1.04), grime)), max(outer.sub(win).max(0).mul(oneMinus(shed)), max(lines, shaft)).mul(0.97).max(bareSill.mul(shelf).mul(oneMinus(win)).mul(inGrid).mul(keep))));
        const cut2 = bareSill.mul(shelf).mul(oneMinus(win)).mul(inGrid).mul(keep).max(outer.sub(win).max(0).mul(oneMinus(shed)).mul(0.9)).toVar(); // sawn stone: no joint of the wall behind it darkens it, nor throws a shade on it
        ao.assign(mix(ao, smooth, cut2)); sunny.assign(mix(sunny, clear, cut2));
        N0.assign(mix(N0, n, max(outer.sub(win).max(0).mul(oneMinus(shed)), max(lines, shaft)).mul(0.9).max(bareSill.mul(shelf).mul(oneMinus(win)).mul(inGrid).mul(keep)))); // dressed smooth, whatever the wall is laid in
        // a warehouse stands on its cellar: under the windows of its raised ground floor lie low barred ones, just over the pavement
        const cellar = under.mul(stoop).mul(step(3.55, storey)).mul(step(4.5, floors)).mul(oneMinus(isDoor)).mul(inGrid).mul(keep).toVar();
        If(cellar.greaterThan(0.5), () => {
          const cu = fu.sub(x0.add(x1).mul(0.5)).toVar(), cw = ww.mul(0.36).toVar(), hole2 = cover(cu, cw.negate(), cw, du).mul(cover(yg, float(0.24), float(0.94), dv)).toVar(), pane2 = cover(cu, cw.sub(0.07).negate(), cw.sub(0.07), du).mul(cover(yg, float(0.33), float(0.85), dv));
          const iron2 = max(line(fract(cu.div(0.13)).sub(0.5).mul(0.13), 0.011, du), line(yg.sub(0.60), 0.016, dv)), slab2 = cover(cu, cw.add(0.1).negate(), cw.add(0.1), du).mul(cover(yg, float(0.94), float(1.10), dv));
          col.assign(mix(col, vec3(0.235, 0.225, 0.21).mul(mix(float(0.88), float(1.04), grime)), slab2));
          col.assign(mix(col, mix(mix(sash.mul(0.7), vec3(0.018), pane2), vec3(0.03), iron2).mul(smoothstep(0.96, 0.72, yg).mul(0.4).add(0.6)), hole2));
          rough.assign(mix(rough, mix(float(0.55), float(0.12), pane2.mul(oneMinus(iron2))), hole2));
          const set2 = max(hole2, slab2); N0.assign(mix(N0, n, set2)); ao.assign(mix(ao, smooth, set2)); sunny.assign(mix(sunny, clear, set2));
        });
        where(pil.greaterThan(0.5), () => {
          const bulge = select(fu.lessThan(bw.mul(0.5)), fu, fu.sub(bw)).div(0.36).clamp(-1, 1);
          N0.assign(normalize(mix(N0, n.add(T.mul(bulge.mul(0.9))), shaft)));
        });
        // shutters folded back against the wall
        const closed = float(0).toVar(), paint1 = vec3(0).toVar();
        where(f4.w.greaterThan(0.001), () => {
          const who1 = lotNode(iu.add(211), iv, rowId).toVar(), sh = f4.w.mul(oneMinus(under.mul(step(0.5, dressed)))).mul(shutAt < 0 ? 1 : step(who1, BARE)).toVar(), sw = min(ww.mul(0.5), bw.sub(ww).mul(0.5).sub(0.05)).max(0).toVar();
          const edge = max(x0.sub(fu), fu.sub(x1)).toVar(), leaf = cover(edge, float(0.02), sw, du).mul(cover(fv, v0.sub(0.03), v1.add(0.03), dv)).mul(inGrid).mul(keep).mul(sh).mul(step(0.22, sw)).toVar();
          const slat = fract(fv.div(0.075)), rail = max(line(fv.sub(v0.add(v1).mul(0.5)), 0.05, dv), max(cover(edge, float(0), float(0.07), du), cover(edge, sw.sub(0.05), float(9), du)));
          // whoever lives behind a window has it as they like: most fold them back, some have shut them against the sun, or one of the two, and paint fades by its own years
          const shut1 = step(0.02, sh).mul(step(0.22, sw)).mul(oneMinus(isDoor)).mul(oneMinus(cutIn)).toVar(), mid1 = x0.add(x1).mul(0.5), leftS = step(fu, mid1);
          closed.assign(shut1.mul(max(step(who1, uniform(shutAt)), step(who1, uniform(shutAt + 0.09)).mul(leftS), step(abs(who1.sub(uniform(shutAt + 0.13))), 0.04).mul(oneMinus(leftS)))).mul(win));
          leaf.mulAssign(oneMinus(shut1.mul(max(step(who1, uniform(shutAt)), step(who1, uniform(shutAt + 0.09)).mul(leftS), step(abs(who1.sub(uniform(shutAt + 0.13))), 0.04).mul(oneMinus(leftS))))));
          const aged1 = lotNode(iu.add(223), iv, rowId).mul(0.5).add(lotNode(float(5), float(91), rowId).mul(0.5)).toVar();
          paint1.assign(mix(accent, vec3(0.42, 0.44, 0.40), aged1.mul(aged1).mul(0.34)).mul(aged1.mul(0.5).add(0.85)));
          col.assign(mix(col, paint1.mul(mix(slat.mul(0.55).add(0.55), float(1), max(rail, oneMinus(near)))), leaf));
          rough.assign(mix(rough, float(0.55), leaf));
        });
        // the shadow a sill, a lintel or a frame lays on the wall below it
        const soft = smoothstep(0.42, 0.0, v0.sub(0.12).sub(fv)).mul(step(fv, v0.sub(0.12))).mul(cover(fu, x0.sub(0.1), x1.add(0.1), du)).mul(step(0.5, sur)).mul(inGrid).mul(keep);
        col.mulAssign(oneMinus(soft.mul(0.22)));
        // rain runs off every sill and slab and leaves its dirt under them
        where(f12.x.greaterThan(0.001), () => {
          const clump = texture(noiseTexture(), vec2(uu.div(8.3).add(seed.mul(5)), py.div(210))).rg.toVar(), reach = clump.y.mul(3.4).sub(0.5).max(0.25); // in patches, each as long as its own gutter leaked
          const drip = texture(noiseTexture(), vec2(uu.div(mix(float(1.9), float(3.7), step(0.5, fract(seed.mul(13))))).add(seed.mul(7)), py.div(34).add(clump.x.mul(0.05)))).b, wept = smoothstep(1.3, 0.0, v0.sub(fv)).mul(step(fv, v0)).mul(cover(fu, x0.sub(0.05), x1.add(0.05), du)).mul(inGrid).mul(0.6).add(face1.mul(slabbed).mul(0.55)).add(smoothstep(reach, float(0), first.add(floors.mul(storey)).sub(p.y)).mul(0.5)).add(0.05); // from sills, slabs and the edge of the roof; hardly any on open wall
          const slow = texture(noiseTexture(), vec2(uu.div(29).add(seed), py.div(47))).g; // (a tall front has streaks under its sills, and no clouds from bay to bay)
          // (dirt shows on pale plaster as it never does on brick; and from a sill it runs down at both its ends, where the drip gives out)
          const show6 = mix(float(1), float(1.25), step(abs(f0.w.sub(18)), 0.5)).toVar(), end6 = min(abs(fu.sub(x0.sub(0.07))), abs(fu.sub(x1.add(0.07)))).toVar(), low6 = v0.sub(fv).toVar();
          const tongue6 = smoothstep(0.085, 0.015, end6.add(low6.mul(0.022))).mul(smoothstep(clump.x.mul(1.5).add(0.25), 0.05, low6)).mul(step(0.0, low6)).mul(inGrid).mul(keep).mul(smoothstep(0.03, 0.01, du)).mul(step(1.2, show6));
          col.mulAssign(mix(vec3(1), vec3(0.62, 0.60, 0.56), tongue6.mul(smoothstep(0.08, 0.34, f12.x)).mul(0.75)));
          col.mulAssign(oneMinus(f12.x.mul(show6).mul(smoothstep(mix(float(0.72), float(0.40), smoothstep(0.35, 0.65, clump.x)), float(0.92), drip).mul(wept).mul(0.62).add(smoothstep(0.35, 0.9, slow).mul(mix(float(0.24), float(0.06), smoothstep(6, 12, floors))).mul(oneMinus(kept.mul(0.8))))).clamp(0, 0.7)));
        });
        // iron bolted to a wall bleeds rust down it: under the ends of each platform of a fire escape
        const esc = mod(floor(r2.y.div(32)), 16).sub(1).toVar();
        where(esc.greaterThan(-0.5), () => {
          const runs = floor(r2.y.div(512)), rusty = step(-0.5, esc).mul(oneMinus(under)).mul(step(cv, floors)).mul(cover(uu.div(bw), esc, esc.add(max(runs, 2)), du.div(bw))).toVar();
          const below = fract(cv.sub(max(sill.sub(0.34), 0.06).div(storey))).oneMinus().mul(storey).toVar(), bolts = smoothstep(0.55, 0.85, texture(noiseTexture(), vec2(uu.div(0.9).add(seed.mul(3)), floor(cv).mul(0.37).add(py.div(90)))).g);
          col.mulAssign(mix(vec3(1), vec3(0.72, 0.50, 0.36), rusty.mul(bolts).mul(smoothstep(1.5, 0.05, below)).mul(oneMinus(win)).mul(0.75)));
        });
        // where a warehouse's floor beams end, an iron plate on the pier holds the wall to them, a lozenge or a round one by the house (here and there a beam needs none)
        where(stood.greaterThan(0.5).and(f10.y.greaterThan(0.04)), () => {
          const pb1 = bw.mul(max(f11.w, 1)), tieX = u.sub(floor(u.div(pb1).add(0.5)).mul(pb1)).mul(1.3).toVar(), tieY = p.y.sub(first).add(0.16).toVar(), tieAt = tieY.sub(floor(tieY.div(storey).add(0.5)).mul(storey)).mul(1.3).toVar();
          const lozenge = step(0.45, h1(seed.mul(17).add(3))).toVar(), tieR = mix(length(vec2(tieX, tieAt)).div(0.20), abs(tieX).div(0.25).add(abs(tieAt).div(0.21)), lozenge).toVar(), tieW = du.mul(6).add(0.03).toVar();
          const tied = stood.mul(step(0.04, f10.y)).mul(step(h2(floor(u.div(pb1).add(0.5)).mul(0.173).add(seed.mul(9)), floor(tieY.div(storey).add(0.5)).mul(0.311)), 0.78)).mul(face1).mul(step(first.sub(0.5), p.y)).mul(step(p.y, first.add(floors.sub(0.5).mul(storey)))).mul(smoothstep(0.2, 0.06, du)).toVar(), tie = smoothstep(tieW.add(1), oneMinus(tieW), tieR).mul(tied).toVar(), rimT = smoothstep(0.80, 0.98, tieR).toVar(), nutT = smoothstep(0.24, 0.18, tieR).toVar();
          col.assign(mix(col, mix(vec3(0.030, 0.029, 0.029), vec3(0.055, 0.036, 0.026), smoothstep(0.45, 0.62, texture(noiseTexture(), vec2(uu.div(0.5), p.y.div(0.7))).r)), tie));
          N0.assign(normalize(mix(N0, n.add(T.mul(tieX).add(vec3(0, 1, 0).mul(tieAt)).mul(max(rimT.mul(2.4), nutT.mul(9)))), tie))); sunny.assign(mix(sunny, clear, tie)); ao.assign(mix(ao.mul(oneMinus(smoothstep(1.9, 1.0, tieR).mul(step(tieAt, 0)).mul(tied).mul(0.25))), float(1), tie)); // flat, its edge rounded, a nut in the middle, its shade on the brick under it
        });
        // a grille through the wall for the room's air conditioner
        where(sleeve.greaterThan(0.5), () => {
          const mid0 = x0.add(x1).mul(0.5), grille = cover(fu, mid0.sub(0.34), mid0.add(0.34), du).mul(cover(fv, v0.sub(0.62), v0.sub(0.2), dv)).mul(inGrid).mul(keep).mul(sleeve).mul(oneMinus(cutIn)).mul(step(0.5, iv.add(1))).toVar();
          const slits = clamp(float(0.5).sub(abs(fract(fv.div(0.055)).sub(0.5))).mul(2), 0, 1);
          col.assign(mix(col, mix(vec3(0.26, 0.255, 0.24), vec3(0.05), mix(float(0.55), step(0.55, slits), near)), grille));
        });

        // --- through the opening: the reveal, then the glass set back in it
        const fres = vec3(0).toVar(), skin2 = vec3(1).toVar(), gN = vec3(n).toVar(), gridded = curtain.mul(inGrid).toVar();
        const beside = step(x0.sub(du.mul(3)), fu).mul(step(fu, x1.add(du.mul(3)))).mul(step(v0.sub(dv.mul(3)), fv)).mul(step(fv, v1.add(dv.mul(3)))).mul(inGrid).mul(keep).toVar();
        const works = step(3.55, storey).mul(step(4.5, floors)).mul(step(abs(f0.w.sub(19.5)), 3.6)).mul(oneMinus(church)).toVar();
        const dw = min(mix(mix(float(0.52), float(0.78), step(3.5, type).add(step(2.5, type)).min(1)), float(1.08), works), bw.mul(0.42)).toVar(), dc = fu.sub(bw.mul(0.5)).toVar(), dh = min(mix(mix(float(2.15), float(3.0), step(2.5, type)), float(2.5), works), first.sub(ground).sub(lift).sub(0.35)).toVar();
        const doorAt = isDoor.mul(step(abs(dc), dw.add(0.16).add(du.mul(3)))).mul(step(yg.sub(lift), dh.add(0.62).add(dv.mul(3)))).toVar();
        // (one window under the peak; a broad tall gable of plaster has a row to every floor of its loft, one fewer to each. Rothenburg)
        const loft = p.y.sub(first.add(floors.mul(storey))).toVar(), tall9 = max(f8.y.sub(first.add(floors.mul(storey))), 0.1).toVar(), many9 = step(0.5, f6.w).mul(step(7.5, len)).mul(step(3.4, tall9)).toVar();
        const row9 = floor(clamp(loft.sub(0.2).div(2.6), 0, 5)).mul(many9).toVar(), n9 = max(floor(len.mul(oneMinus(row9.mul(2.6).add(2.0).div(tall9))).sub(0.5).div(2.3)), 0).toVar(), shift9 = mod(n9.add(1), 2).mul(1.15).toVar();
        const mid9 = floor(u.sub(len.mul(0.5)).add(shift9).div(2.3).add(0.5)).mul(2.3).sub(shift9).mul(many9).toVar(), attics = attic.mul(mix(float(1), step(abs(mid9), n9.sub(1).mul(1.15).add(0.05)).mul(step(0.5, n9)), many9)).toVar();
        const gu = u.sub(len.mul(0.5)).sub(mid9).toVar(), gyA = loft.sub(row9.mul(2.6)).sub(0.55).toVar(), atticAt = attics.mul(step(abs(gu), du.mul(3).add(0.54))).mul(step(dv.mul(-3).sub(0.12), gyA)).mul(step(gyA, dv.mul(3).add(1.17))).toVar();
        const facing = float(1).sub(max(dot(view.negate(), n), 0)).pow(5).toVar();
        const acrossBy = fwidth(uu.add(V.x.div(V.z).mul(14))).toVar(), looksBy = fwidth(yg.add(view.y.div(max(length(view.xz), 0.05)).mul(13))).toVar();
        sunny.mulAssign(lit1);
        where(max(max(beside, gridded), max(max(doorAt, atticAt), inset)).greaterThan(0.5), () => {
          const qx = fu.add(V.x.div(V.z).mul(D)).toVar(), qy = fv.add(V.y.div(V.z).mul(D)).toVar();
          const cols = max(f6.x, 1), rowsN = max(f6.y, 1), pane = win.mul(open(qx, qy, float(0), du, dv)).toVar(), jamb = win.sub(pane).max(0).toVar(), sunPane = float(0).toVar(), frame = float(0).toVar(), glass = float(0).toVar();
          const work = max(curtain, step(3.55, storey).mul(step(1.6, ww))).mul(oneMinus(church)).toVar();
          const inside = vec3(0).toVar(), cloth = vec3(0).toVar(), hung = float(0).toVar();
          const tinted = wall.mul(2.6).clamp(0, 1.4), coat = mix(vec3(1), mix(vec3(dot(tinted, vec3(0.3, 0.6, 0.1))), tinted, 0.36), curtain).toVar(); // (a tint in glass is a gray with a lean, never the color of a paint)
          where(beside.greaterThan(0.5), () => {
            const sunQx = qx.add(S.x.div(S.z).mul(D)), sunQy = qy.add(S.y.div(S.z).mul(D));
            sunPane.assign(open(sunQx, sunQy, float(0.0), du.add(0.02), dv.add(0.02)));

            // panes, sash bars and the frame round them
            const gx = qx.sub(x0).div(ww).mul(cols), gy = qy.sub(v0).div(wh).mul(rowsN);
            // (the bars between small panes are as thin as a thumb; one down the middle of a window is the edge of two sashes)
            const thin = mix(float(0.022), float(0.014), step(3.5, max(cols, rowsN))), bar = max(line(abs(fract(gx).sub(0.5)).sub(0.5).mul(ww.div(cols)), thin, du), line(abs(fract(gy).sub(0.5)).sub(0.5).mul(wh.div(rowsN)), thin, dv)).toVar();
            // (where windows open like doors the edges of the two leaves meet in the middle, three times as broad as the bars across them: without that a French window was a British sash. Dijon)
            bar.assign(max(bar, leaves.mul(step(abs(cols.sub(2)), 0.5)).mul(step(1.5, rowsN)).mul(step(ww, 1.38)).mul(oneMinus(curtain)).mul(line(gx.sub(1).mul(ww.mul(0.5)), float(0.05), du))));
            // a broad opening of many small panes holds two sashes side by side, a post between them and a rail where the halves of each meet
            const paired = step(3.5, cols).mul(step(mod(cols, 2), 0.5)).mul(step(1.45, ww)).mul(oneMinus(curtain)).toVar();
            const twoUp = step(abs(cols.sub(2)).add(abs(rowsN.sub(2))), 0.5).mul(step(1.38, ww)).mul(step(3.55, storey)).mul(oneMinus(curtain)).toVar(); // and so do the tall windows of a warehouse: one pane over one, twice
            bar.assign(max(bar, max(paired, twoUp).mul(max(line(gx.sub(cols.mul(0.5)).mul(ww.div(cols)), mix(float(0.075), float(0.085), step(3.5, cols)), du), line(gy.sub(rowsN.mul(0.5)).mul(wh.div(rowsN)), mix(float(0.04), float(0.028), step(3.5, cols)), dv)))));
            // two or three lights side by side under one round arch, thin shafts between them and stone over their heads: a palace of the Middle Ages in Tuscany
            const lancets = step(rowsN, 1.5).mul(step(1.5, cols)).mul(step(1.5, arch)).mul(oneMinus(curtain)).toVar(), light6 = ww.div(cols).mul(0.5).toVar(), at6 = fract(gx).mul(2).sub(1).toVar();
            bar.assign(max(bar, lancets.mul(max(line(abs(fract(gx).sub(0.5)).sub(0.5).mul(ww.div(cols)), 0.075, du), smoothstep(dv.negate(), dv, qy.sub(v1.sub(ww.mul(0.5))).sub(light6.mul(1.15).mul(sqrt(max(oneMinus(at6.mul(at6)), 0))).sub(0.1)))))));
            const rim = oneMinus(cover(qx, x0.add(0.06), x1.sub(0.06), du).mul(cover(qy, v0.add(0.07), v1.sub(0.06).sub(crown(qx)), dv)));
            frame.assign(max(bar, rim).mul(mix(float(1), float(0.0), curtain)).mul(oneMinus(blank1)));
            glass.assign(pane.mul(oneMinus(frame)).mul(oneMinus(blank1)));
          });

          where(glass.greaterThan(0), () => {
            // --- a room behind each pane, found by carrying the ray on
            // In an office tower that is a floor without walls between the bays, let in stretches that have their lights on or off as one, and
            // what one sees of it from the street is its ceiling, with the lights in rows. At home it is a room with one lamp in it.
            const many1 = floor(h2(iv.mul(1.3).add(seed.mul(71)), seed.mul(13)).mul(6)).add(3).toVar(), nth1 = floor(iu.add(floor(h1(iv.add(seed.mul(19))).mul(many1))).div(many1)).toVar(), let1 = h2(nth1.add(seed.mul(83)), iv.mul(2.1).add(seed.mul(5))).toVar();
            const from1 = nth1.mul(many1).sub(floor(h1(iv.add(seed.mul(19))).mul(many1))).sub(iu).mul(bw), left1 = mix(float(0), from1, work).toVar(), right1 = mix(bw, from1.add(many1.mul(bw)), work).toVar();
            const room = vec3(bw, ch, mix(mix(float(3.6), float(6), h1(rnd.add(1))), h1(let1.add(1)).mul(5).add(6.5), work)).toVar(), q = vec3(qx, qy, 0).toVar();
            // (a ray all but level goes on the way it leans: handed to the other side it met the floor behind the eye, the root of what is below nought is no
            // number, and a black line ran over every front in town at the height of the eye)
            const leans = (v: N): N => select(v.greaterThan(0), max(v, 1e-3), min(v, -1e-3));
            const tx = select(V.x.greaterThan(0), right1.sub(q.x), left1.sub(q.x)).div(leans(V.x));
            const ty = select(V.y.greaterThan(0), room.y.sub(q.y), q.y.negate()).div(leans(V.y));
            const tz = room.z.div(V.z), tt = min(tx, min(ty, tz)).max(0).toVar(), hit = q.add(V.mul(tt)).toVar(), hx = hit.x.add(iu.mul(bw)).toVar(), back1 = tt.equal(tz), level1 = tt.equal(ty), top1a = level1.and(V.y.greaterThan(0));
            const paint = mix(mix(vec3(0.62, 0.57, 0.48), mix(vec3(0.50, 0.55, 0.58), vec3(0.60, 0.46, 0.36), h1(rnd.add(2))), h1(rnd.add(4))), mix(vec3(0.58, 0.58, 0.56), vec3(0.46, 0.40, 0.32), step(0.7, h1(let1.add(3)))), work).toVar();
            const surf = select(back1, paint.mul(0.8), select(level1, select(V.y.greaterThan(0), vec3(0.72), mix(vec3(0.24, 0.16, 0.10), vec3(0.13, 0.14, 0.16), work)), paint)).toVar();
            // a picture on the back wall, furniture against it, a lamp under the ceiling; at work doors and cupboards, and desks before them
            const pic = step(abs(hit.x.sub(room.x.mul(h1(rnd.add(21)).mul(0.4).add(0.3)))), h1(rnd.add(22)).mul(0.4).add(0.15)).mul(step(abs(hit.y.sub(1.65)), 0.32)).mul(step(room.z.sub(0.05), hit.z)).mul(oneMinus(work));
            surf.assign(mix(surf, mix(vec3(0.10, 0.16, 0.20), vec3(0.42, 0.18, 0.10), h1(rnd.add(23))), pic));
            const unit1 = floor(hx.div(1.4)), fitted = step(0.45, h2(unit1, let1.mul(61))).mul(step(hit.y, 2.2)).mul(step(room.z.sub(0.05), hit.z)).mul(work);
            surf.assign(mix(surf, surf.mul(mix(vec3(0.25, 0.2, 0.16), vec3(0.6, 0.65, 0.7), h1(unit1.mul(3.3).add(let1)))), fitted));
            const furn = step(hit.y, mix(h1(floor(hit.x.mul(1.3)).add(rnd.mul(17))).mul(1.5).add(0.2), h1(floor(hx.mul(0.7)).add(let1.mul(17))).mul(0.6).add(0.7), work)).mul(step(room.z.mul(0.55), hit.z));
            surf.assign(mix(surf, surf.mul(vec3(0.32, 0.28, 0.26)), furn));
            const depthFade = float(1).div(hit.z.mul(0.55).add(1).pow(1.5));
            const busy1 = h2(iv.mul(3.7).add(seed.mul(29)), seed.mul(3)).mul(0.55).add(0.2), lampOn = mix(step(h1(rnd.add(31)), 0.40), step(let1, busy1).mul(step(h1(rnd.add(31)), 0.94)), work).toVar();
            const telly = step(0.93, h1(rnd.add(35))).mul(oneMinus(work)), white1 = h1(seed.add(let1.mul(1.7)).add(7));
            const warm = mix(mix(vec3(1.0, 0.56, 0.24), vec3(1, 0.80, 0.56), h1(rnd.add(8))), mix(vec3(1.0, 0.84, 0.64), vec3(0.86, 0.95, 1.0), white1), work).toVar();
            warm.assign(mix(warm, vec3(0.35, 0.55, 1.0), telly));
            // at home the light falls off from the lamp; at work it is much the same everywhere, but the lights themselves stand out in the ceiling
            const lampAt1 = vec3(room.x.mul(h1(rnd.add(36)).mul(0.6).add(0.2)), mix(float(1.35), room.y.sub(0.35), step(0.5, h1(rnd.add(37)))), room.z.mul(h1(rnd.add(38)).mul(0.5).add(0.25))), off1 = hit.sub(lampAt1), fall = float(1.5).div(dot(off1, off1).add(0.6)).add(0.10).min(1.9);
            const level = mix(h1(rnd.add(33)).pow(1.7).mul(0.95).add(0.10).mul(mix(fall, float(0.35), telly)), h1(let1.mul(5).add(33)).mul(0.75).add(0.35), work);
            const own2 = let1.mul(37).add(seed), grid1 = mix(float(2.1), float(3.3), h1(own2.add(43))) /* (every tenant hangs its own lights) */, rows1 = step(0.55, h1(own2.add(47))), az = dv.mul(V.z).div(max(abs(V.y), 0.05)).toVar(), wx = abs(fract(hx.div(grid1).add(h1(own2))).sub(0.5)).mul(grid1), wz = abs(fract(hit.z.div(grid1).add(0.3)).sub(0.5)).mul(grid1);
            const tube = cover(wx, float(-1), mix(float(0.6), float(9), rows1), du).mul(cover(wz, float(-1), mix(float(0.3), float(0.07), rows1), az)), blurred = smoothstep(grid1.mul(0.35), grid1.mul(0.9), max(du, az));
            const tubes = mix(tube, mix(float(0.12), float(0.05), rows1), blurred).mul(select(top1a, float(1), float(0))).mul(work).mul(mix(float(7), float(13), rows1)).toVar();
            inside.assign(surf.mul(depthFade.mul(float(sky.day).mul(mix(float(0.13), float(0.14), curtain)))).add(surf.mul(level).mul(oneMinus(hit.z.div(room.z).mul(0.35))).add(tubes).mul(warm).mul(lampOn).mul(lamps.add(0.004))));
            // blinds and curtains
            // (whoever has a stretch of an office floor has the blinds of it at one height, or up, but for a desk here and there that the sun fell on: each
            // window with its own made a chequerboard of a tower)
            const office1 = select(h1(rnd.add(13)).lessThan(0.05), floor(h1(rnd.add(7)).mul(4)).mul(0.17).add(0.12), step(0.46, h1(let1.add(9))).mul(floor(h1(let1.add(15)).mul(3)).mul(0.12).add(0.10)));
            const cl = h1(rnd.add(6)), drop = v1.sub(qy).div(wh), seen1 = floor(said.div(32768)), blind = step(drop, select(seen1.greaterThan(0.5), select(cl.mul(6).lessThan(seen1.sub(1)), floor(h1(rnd.add(7)).mul(7)).mul(0.1).add(0.34), float(-1)), mix(cl.mul(1.15).sub(0.5), office1, work)));
            const drape = step(min(qx.sub(x0), x1.sub(qx)).div(ww), h1(rnd.add(9)).mul(0.26).add(0.10).mul(step(0.5, h1(rnd.add(27)))).sub(0.01)).mul(oneMinus(blind)).mul(oneMinus(work));
            cloth.assign(mix(vec3(0.74, 0.71, 0.64), vec3(0.55, 0.50, 0.45), mix(h1(rnd.add(12)), h1(seed.add(12)).mul(0.6).add(h1(rnd.add(12)).mul(0.15)), work)).mul(mix(float(1), sin(qx.mul(70)).mul(0.12).add(0.9), drape.mul(near))));
            // and what people stand on the sill: a plant in its pot, a pile of books or boxes. In one window of six, one in fifteen of them green, and never where a shop or a tower's glass runs to the floor
            const own1 = h1(rnd.add(51)).toVar(), over1 = qy.sub(v0).sub(0.05).toVar(), side1 = qx.sub(x0.add(ww.mul(h1(rnd.add(52)).mul(0.56).add(0.22)))).toVar(), big1 = h1(rnd.add(53)).toVar();
            const there1 = step(own1, 0.17).mul(oneMinus(curtain)).mul(oneMinus(church)).mul(step(0.8, ww)).mul(oneMinus(smoothstep(0.06, 0.16, max(du, dv)))).toVar(), ball1 = big1.mul(0.13).add(0.13).toVar();
            const bush1 = step(length(vec2(side1, over1.sub(0.13).sub(ball1).mul(0.8))), ball1.mul(texture(noiseTexture(), vec2(qx, qy).mul(1.9).add(rnd.mul(0.37))).level(0).r.mul(1.5).add(0.32))), pot1 = step(abs(side1), over1.mul(0.12).add(0.07)).mul(step(over1, 0.15)), green1 = step(own1, 0.065);
            const box1 = step(abs(side1.add(step(big1.mul(0.24).add(0.10), over1).mul(0.05))), big1.mul(0.13).add(0.09)).mul(step(over1, big1.mul(0.30).add(0.16))), sat1 = there1.mul(mix(box1, max(bush1, pot1), green1)).toVar();
            cloth.assign(mix(cloth, mix(mix(vec3(0.42, 0.34, 0.24), vec3(0.20, 0.23, 0.28), step(0.5, big1)).mul(mix(float(0.6), float(1), step(0.12, fract(over1.div(0.11))))), mix(vec3(0.34, 0.16, 0.09), vec3(0.055, 0.12, 0.035), bush1), green1), sat1));
            hung.assign(max(sat1, max(blind, drape).mul(oneMinus(church)))); // it hangs just behind the pane and takes the light of the street
            inside.assign(mix(inside, cloth.mul(warm).mul(lampOn).mul(mix(h1(rnd.add(33)).pow(1.7).mul(0.7).add(0.08), level.mul(0.5), work)).mul(lamps).mul(smoothstep(v0.sub(0.4), v1, qy).mul(0.5).add(0.6)), hung));
            // coloured glass, dull from outside by day and glowing from within at night
            const gem = h2(floor(qx.mul(5)), floor(qy.mul(4).add(floor(qx.mul(5)).mul(0.5)))), lead = max(line(abs(fract(qx.mul(5)).sub(0.5)).sub(0.5), 0.05, du.mul(5)), line(abs(fract(qy.mul(4)).sub(0.5)).sub(0.5), 0.05, dv.mul(4)));
            const jewel = mix(mix(vec3(0.04, 0.09, 0.42), vec3(0.45, 0.03, 0.03), step(0.35, gem)), mix(vec3(0.50, 0.32, 0.04), vec3(0.03, 0.26, 0.10), step(0.82, gem)), step(0.62, gem)).mul(oneMinus(lead.mul(0.9)));
            inside.assign(mix(inside, jewel.mul(lamps.mul(1.3).add(float(sky.day).mul(0.012))), church));
            // (behind a dark pane one sees nothing, but in it the other side of the street)
            pZ.assign(select(glass.greaterThan(0.5), lies(mix(select(lampOn.greaterThan(0.5), tt.mul(V.z), float(14)), float(0.1), max(hung, church)), V), float(1)));
          });

          where(max(max(glass, gridded), max(max(doorAt, atticAt), inset)).greaterThan(0), () => {
            const wb = h2(iu.mul(3.1).add(seed), iv.mul(1.7)).sub(0.5).mul(0.012), wc = h2(iv.mul(2.3), iu.add(seed.mul(9))).sub(0.5).mul(0.012);
            gN.assign(normalize(n.add(T.mul(wb)).add(vec3(0, 1, 0).mul(wc))));
            // (dark glass is dark for what lies behind it; its face mirrors the sky nearly as well as clear glass does, and aslant quite as well)
            skin2.assign(mix(coat.max(vec3(0.76, 0.79, 0.82).mul(curtain)), vec3(1), smoothstep(0.02, 0.35, facing)));
            // low down in a street a window mirrors the houses across it, dim and warm, and only further up the sky
            const roofline = first.sub(ground).add(floors.mul(storey)).min(24), looks = yg.add(view.y.div(max(length(view.xz), 0.05)).mul(13)).toVar();
            const sees = smoothstep(roofline.mul(0.62), roofline.mul(1.15).add(1), looks).toVar();
            // the houses it mirrors: each with its colour, their own dark windows, bright where the sun is on them; old panes bend it, and the
            // two sashes never hang quite in one plane, so the picture is broken from pane to pane. (near the eye the map in lamplight.ts knows which are sunlit)
            const jog = wb.mul(170).add(step(0.5, fract(qy.sub(v0).div(wh).mul(rowsN).mul(0.5))).mul(0.9)), leaf1 = step(0.5, fract(qy.sub(v0).div(wh).mul(rowsN).mul(0.5))), hang1 = vec2(h1(rnd.add(leaf1.mul(7)).add(61)), h1(rnd.add(leaf1.mul(7)).add(67))).sub(0.5), old1 = mix(float(1), float(0.15), curtain);
            // (an old pane leans a little and bows: what it mirrors slants and bends along its height, but never closes into rings)
            const warp = vec2(qy.sub(v0).mul(hang1.x).mul(0.75).add(sin(qy.mul(2.3).add(rnd.mul(31))).mul(0.20)), qx.sub(x0).mul(hang1.y).mul(0.6).add(sin(qx.mul(3.1).add(rnd.mul(17))).mul(0.16))).mul(old1).toVar();
            const across = uu.add(V.x.div(V.z).mul(14)).add(jog).add(warp.x).toVar(), wideR = (SPARE ? max(acrossBy, looksBy).add(max(du, dv).mul(old1).mul(0.35)) : max(fwidth(across), fwidth(looks))).toVar();
            looks.addAssign(warp.y);
            const share = paneShare(p, n, p.y.sub(f8.x), view.sub(n.mul(dot(view, n).mul(2)))).toVar(), housesR = vec3(0).toVar();
            where(max(max(sees, share), curtain).lessThan(1), () => { // (where nothing but the sky or a glass wall's own gray is seen in it, none of that is asked)
              const hutR = h1(floor(across.div(7.4)).add(seed.mul(53))).toVar(), paneR = step(abs(fract(across.div(2.15)).sub(0.5)), 0.23).mul(step(abs(fract(looks.div(3.2)).sub(0.52)), 0.29)).toVar();
              const sunR = step(0, dot(sky.sunDir, n).negate()).mul(oneMinus(cityShare(p))).mul(smoothstep(roofline.mul(0.25), roofline.mul(0.45), looks.add(sin(across.mul(0.9)).mul(1.2)))).toVar();
              const wallR = mix(mix(vec3(0.24, 0.12, 0.08), vec3(0.34, 0.27, 0.18), step(0.45, hutR)), vec3(0.42, 0.40, 0.36), step(0.78, hutR)).mul(sunR.mul(1.5).add(mix(float(0.55), float(0.26), cityShare(p))));
              housesR.assign(mix(mix(wallR, vec3(0.05, 0.055, 0.06), paneR), wallR.mul(0.73), smoothstep(0.5, 1.8, wideR)));
            });
            const slant1 = facing.mul(0.96).add(0.04), fresN = mix(slant1.mul(1.94).div(slant1.add(1)), facing.mul(0.72), curtain).add(max(mix(float(0.004), mix(float(0.09), float(0.24), smoothstep(4, 9, p.y.sub(f8.x))), curtain) /* at the pavement a glass wall is clear */, work.mul(step(24, f8.y.sub(f8.x))).mul(mix(float(0.17), float(0.27), curtain)))).mul(mix(mix(housesR, vec3(0.62, 0.58, 0.54), curtain), vec3(1, 0.97, 0.92), max(sees, share))).mul(mix(vec3(1), vec3(0.50, 0.43, 0.34), classical));
            fres.assign(fresN); // (a great old front's panes stand deep in their stone, under the dust of an age)
            // and where the sun lies on the fronts across the way, they burn in the panes of the shaded side, bent as the glass is bent
            where(share.lessThan(1).and(church.lessThan(1)), () => {
              const bent = grain(vec2(uu.add(jog), qy.add(rnd.mul(9))).div(1.6), du.div(1.6), dv.div(1.6)).rg.sub(0.5).mul(mix(float(0.045), float(0.03), curtain)).toVar(), gB = normalize(gN.add(T.mul(bent.x)).add(vec3(0, 1, 0).mul(bent.y))).toVar();
              const across1 = mirrored(p, view.sub(gB.mul(dot(view, gB).mul(2))), n, p.y.sub(f8.x)).toVar(), burn = across1.w.mul(oneMinus(church)).mul(oneMinus(share)).toVar();
              // (old panes bow, and hold only scraps of the front they mirror)
              const scraps = mix(h1(rnd.add(leaf1.mul(5)).add(71)).mul(0.45).add(0.55), float(0.9), curtain); // each sash catches it in its own way
              where(burn.mul(glass).greaterThan(0), () => {
                // its windows, dark behind pale frames, with a sill and a head of stone, and the courses of its brick, where the pane is near enough to show them
                const uR = fract(across.div(2.15)).sub(0.5).mul(2.15).toVar(), vR = fract(looks.div(3.2)).sub(0.52).mul(3.2).toVar(), soft1 = wideR.mul(0.7).add(0.012).toVar(), inR = max(abs(uR).sub(0.46), abs(vR).sub(0.90)).toVar();
                const holeR = smoothstep(soft1, soft1.negate(), inR), casing = smoothstep(soft1, soft1.negate(), abs(inR.sub(0.045)).sub(0.05)), stoneR = smoothstep(soft1, soft1.negate(), abs(uR).sub(0.66)).mul(max(smoothstep(soft1, soft1.negate(), abs(vR.sub(1.10)).sub(0.12)), smoothstep(soft1, soft1.negate(), abs(vR.add(1.03)).sub(0.07)))), meet = smoothstep(soft1, soft1.negate(), abs(vR).sub(0.03)).mul(holeR);
                const laidR = mix(float(1), grain(vec2(across.div(6.4), looks.div(1.9)), wideR.div(6.4), wideR.div(1.9)).b.mul(0.7).add(0.65).mul(mix(float(1), step(0.16, fract(looks.div(0.075))).mul(0.3).add(0.74), smoothstep(0.014, 0.006, wideR))), smoothstep(0.9, 0.2, wideR));
                const strips = mix(float(0.8), mix(laidR.mul(oneMinus(holeR.mul(0.88))), float(1.55), max(max(casing, stoneR), meet).mul(0.85)), smoothstep(1.6, 0.5, wideR)).mul(scraps).toVar();
                const richR = max(across1.rgb.sub(dot(across1.rgb, vec3(0.3, 0.6, 0.1))).mul(mix(float(1.12), float(1), max(casing, max(stoneR, meet)).mul(smoothstep(1.6, 0.5, wideR)))).add(dot(across1.rgb, vec3(0.3, 0.6, 0.1))), 0);
                // (a pane has two faces and each gives back its share: seen aslant, as one sees most of a street, twice what one face does; a little of it is lost in dust)
                const facet1 = facing.mul(0.96).add(0.04), both1 = facet1.mul(2).div(facet1.add(1)).mul(0.95);
                emit.addAssign(richR.mul(strips).mul(mix(both1, facing.mul(0.85).add(0.13), curtain)).mul(burn).mul(glass));
              });
              fres.mulAssign(oneMinus(burn.mul(0.8)));
            });
          });
          where(win.greaterThan(0), () => {
            const shade = smoothstep(0.0, 0.32, v1.sub(qy)).mul(0.5).add(0.5);
            emit.addAssign(inside.mul(coat).mul(shade).mul(oneMinus(fres.g)).mul(glass));
            const stuff = mix(wall, trimC, framed.mul(0.7));
            // the side of the opening is laid in what the wall is laid in, and sees half as much of the sky (a lintel and a sill alone lend it no color: seen along the street, pale slabs stood where windows were)
            col.assign(mix(col, mix(col, stuff, mix(float(0.15), float(0.75), framed)).mul(0.93), jamb));
            col.assign(mix(col, vec3(0.235, 0.225, 0.21).mul(mix(float(0.88), float(1.04), grime)), jamb.mul(bareSill).mul(step(qy, v0)))); // the slab under it goes in as deep as the window
            N0.assign(mix(N0, n, win));
            ao.assign(mix(ao, smooth, win));
            rough.assign(mix(rough, even, win));
            sunny.assign(mix(sunny, clear.mul(lit1), jamb)); cheek.assign(jamb);
            const headQ = v1.sub(crown(qx)).toVar(); // the head of the opening over that spot, curved or straight
            N0.assign(normalize(mix(N0, select(abs(qx.sub(clamp(qx, x0, x1))).greaterThan(abs(qy.sub(clamp(qy, v0, headQ)))), T.mul(select(qx.greaterThan(x1), float(-1), float(1))), vec3(0, select(qy.greaterThan(headQ), float(-1), float(1)), 0)), jamb.mul(0.85))));
            col.assign(mix(col, sash.mul(mix(float(0.75), float(1), shade)), pane.mul(frame)));
            rough.assign(mix(rough, float(0.5), pane.mul(frame)));
            // a blind takes the light of the street through the pane and sends it back through it; what the pane mirrors lies over that all the same
            const veil = coat.mul(mix(vec3(1), coat.min(1), curtain)).mul(cloth) /* in through the tint, and out through it */.mul(mix(float(0.36), float(0.30), curtain)).mul(hung).add(vec3(0.021, 0.021, 0.020).mul(grime.mul(0.7).add(0.6)).mul(oneMinus(curtain)).mul(oneMinus(church))).toVar(), gloss = skin2.mul(fres).toVar();
            col.assign(mix(col, veil.add(gloss), glass));
            rough.assign(mix(rough, mix(float(0.045), float(0.22), church), glass));
            metal.assign(mix(metal, gloss.g.div(veil.g.add(gloss.g).max(1e-4)), glass));
            col.assign(mix(col, bricked.mul(vec3(0.92, 0.8, 0.68)), pane.mul(blank1))); // filled later, with bricks that never quite match
            N0.assign(normalize(mix(mix(N0, gN, glass), brickedN, pane.mul(blank1))));
            sunny.assign(mix(sunny, sunPane.mul(lit1), pane));
            ao.mulAssign(mix(float(1), shade.mul(0.5).add(0.45), pane.mul(oneMinus(blank1.mul(0.7))))).mulAssign(oneMinus(jamb.mul(0.28))).mulAssign(oneMinus(pane.mul(inset).mul(0.4)));
            where(closed.greaterThan(0), () => {
              pZ.assign(1);
              const mid1 = x0.add(x1).mul(0.5), slat = fract(fv.div(0.075)), seam1 = max(line(fu.sub(mid1), 0.012, du), max(line(fract(fv.sub(v0).div(wh).mul(2)).sub(0.5).abs().sub(0.5).mul(wh.mul(0.5)), 0.05, dv), max(cover(fu, x0, x0.add(0.06), du), cover(fu, x1.sub(0.06), x1, du)))), cut1 = line(fu.sub(mid1), 0.012, du).mul(near);
              col.assign(mix(col, paint1.mul(mix(slat.mul(0.55).add(0.55), float(1), max(seam1, oneMinus(near)))).mul(oneMinus(cut1.mul(0.7))), closed));
              rough.assign(mix(rough, float(0.6), closed)); metal.mulAssign(oneMinus(closed)); emit.mulAssign(oneMinus(closed.mul(0.985)));
              N0.assign(normalize(mix(N0, n, closed))); sunny.assign(mix(sunny, clear, closed)); ao.assign(mix(ao, smooth.mul(0.9), closed));
            });
          });
        });
        // the front of a balcony cut into the wall: a parapet, glass or bars
        If(inset.greaterThan(0.5), () => {
          const zone1 = cover(fu, float(0), bw, du).mul(cover(fv, float(0), float(1.05), dv)).mul(inGrid).toVar(), top1 = cover(fv, float(0.99), float(1.05), dv);
          const wires = max(line(abs(fract(fu.div(0.115)).sub(0.5)).sub(0.5).mul(0.115), 0.009, du), max(top1, cover(fv, float(0.08), float(0.12), dv)));
          const solid1 = step(guard, 0.5), pane1 = step(0.5, guard).mul(step(guard, 1.5)), over = zone1.mul(max(solid1, max(pane1.mul(max(top1, fres.g.add(0.22).min(1))), step(1.5, guard).mul(wires)))).toVar();
          const own1 = h1(seed.add(51)), tone1 = mix(mix(wall, trimC, step(0.4, own1)), mix(wall, accent.mul(1.5).add(0.03), 0.7), step(0.82, own1)).mul(mix(float(0.86), float(1.05), grime));
          col.assign(mix(col, mix(mix(tone1, vec3(0.20, 0.27, 0.27), pane1), vec3(0.05), step(1.5, guard)), over));
          rough.assign(mix(rough, mix(float(0.85), float(0.12), pane1), over));
          metal.mulAssign(oneMinus(over));
          emit.mulAssign(oneMinus(over));
          N0.assign(normalize(mix(N0, flatN, over)));
          sunny.assign(mix(sunny, lit1, over));
          ao.assign(mix(ao, float(0.95), over));
        });

        // a glass wall is glass all over: bars between the panes, a darker panel at each floor's edge
        where(gridded.greaterThan(0.5), () => {
          const spandrel = gridded.mul(oneMinus(cover(fv, v0, v1, dv))).toVar();
          const bars = max(line(min(fu, bw.sub(fu)), 0.035, du), max(line(fv.sub(v0), 0.03, dv), line(min(fv, ch.sub(fv)), 0.03, dv))).mul(gridded).toVar();
          col.assign(mix(col, skin2.mul(fres.mul(0.75)), spandrel));
          rough.assign(mix(rough, float(0.12), spandrel));
          metal.assign(mix(metal, float(1), spandrel));
          N0.assign(normalize(mix(N0, gN, spandrel)));
          col.assign(mix(col, trimC, bars));
          metal.assign(mix(metal, float(0.4), bars));
          rough.assign(mix(rough, float(0.4), bars));
          emit.mulAssign(oneMinus(bars));
        });

        // --- the way in
        // a warehouse or a block of offices is entered by two broad leaves of glass in iron, not by a front door with a letter box
        where(doorAt.greaterThan(0.5), () => {
          const dq = dc.add(V.x.div(V.z).mul(0.14).clamp(dw.mul(-0.6), dw.mul(0.6)) /* (from along the street the better part of the leaf still shows past the cheek of its hole) */).toVar(), dy = yg.sub(lift).add(V.y.div(V.z).mul(0.14)).toVar();
          // (in an old center many a door framed in stone ends in a round arch, with a fanlight or a boarded half circle under it)
          const roundD = old.mul(step(0.5, sur)).mul(oneMinus(works)).mul(oneMinus(church)).mul(step(lotNode(float(ROUND), float(0), rowId), ROUND_SHARE)).toVar(), spring = yg.sub(lift).sub(dh.add(0.42).sub(dw)).toVar(), arcD = (more: number): N => { const R = dw.add(more); return roundD.mul(R.sub(sqrt(max(R.mul(R).sub(dc.mul(dc)), 0)))); };
          const hole = cover(dc, dw.negate(), dw, du).mul(cover(yg.sub(lift), float(-0.02), dh.add(0.42).sub(arcD(0)), dv)).mul(isDoor).toVar(), about = cover(dc, dw.negate().sub(0.16), dw.add(0.16), du).mul(cover(yg.sub(lift), float(-0.02), dh.add(mix(float(0.62), float(0.58), roundD)).sub(arcD(0.16)), dv)).mul(isDoor);
          const slab = cover(dq, dw.negate(), dw, du).mul(cover(dy, float(-0.05), dh, dv)).toVar(), transom = cover(dq, dw.negate().add(0.04), dw.sub(0.04), du).mul(cover(dy, dh.add(0.07), dh.add(0.38), dv));
          // the leaf, or two where the way in is broad: panels set in a frame, some glazed above, some of boards; a knob, a flap for letters, a plate where boots knock
          const pairD = step(0.62, dw), leafD = dw.mul(oneMinus(pairD.mul(0.5))).toVar(), lx = mix(dq, abs(dq).sub(leafD), pairD).toVar(), yD = dy.div(dh).mul(2.15).toVar(), fineD = smoothstep(0.03, 0.006, du).toVar();
          const how1 = h1(seed.mul(1.7).add(43)).toVar(), glazedD = max(step(0.62, how1).mul(oneMinus(church)), works).toVar(), boardD = step(abs(f0.w.sub(24)), 0.5).mul(step(how1, 0.62)).toVar(), tallG = mix(float(0.49), float(0.86), works), midG = mix(float(1.51), float(1.16), works);
          const upper1 = step(0.935, yD), upper2 = step(1.605, yD), cyD = mix(mix(float(0.535), float(1.285), upper1), float(1.83), upper2), hhD = mix(mix(float(0.315), float(0.265), upper1), float(0.17), upper2);
          const inD = leafD.sub(0.11), ccD = inD.add(0.045).mul(0.5), sxD = abs(lx).sub(ccD).toVar(), pxD = abs(sxD).sub(inD.sub(0.045).mul(0.5)).toVar(), syD = yD.sub(cyD).toVar(), pyD = abs(syD).sub(hhD).toVar(), sdD = max(pxD, pyD).toVar();
          const paneX = abs(lx).sub(inD), paneY = abs(yD.sub(midG)).sub(tallG), sdG = max(paneX, paneY).toVar(), glassD = glazedD.mul(step(sdG, 0)).mul(step(0.012, abs(yD.sub(mix(float(1.51), float(1.02), works))))).toVar();
          const lowD = mix(float(1), step(yD, 0.935), glazedD).mul(oneMinus(boardD)).mul(oneMinus(works)), sideD = step(pyD, pxD), bandD = (a: number, b: number): N => step(a, sdD).mul(step(sdD, b)), slopeD = bandD(-0.075, -0.045).mul(0.55).sub(bandD(-0.014, 0).mul(1.3)).mul(lowD).toVar();
          const frameG = glazedD.mul(step(-0.016, abs(sdG).negate())).toVar(), grain2 = grain(vec2(lx.div(0.07).add(seed.mul(31)), yD.div(2.6)), du.div(0.07), dv.div(2.6)).r, boardX = abs(fract(dq.div(0.125)).sub(0.5)).toVar();
          const seamD = max(pairD.mul(step(abs(dq), 0.004)), boardD.mul(step(0.47, boardX))).mul(slab), paintD = mix(accent, sash.mul(0.8), works).mul(grain2.mul(0.30).add(0.72)).mul(oneMinus(smoothstep(0.5, 0.0, yD).mul(0.28))).mul(oneMinus(bandD(-0.045, -0.014).mul(lowD).mul(0.35))).mul(oneMinus(seamD.mul(0.8))).mul(oneMinus(frameG.mul(0.3)));
          const knobX = lx.sub(mix(leafD.sub(0.075).mul(select(h1(seed.add(47)).lessThan(0.5), float(-1), float(1))), leafD.sub(0.075).negate(), pairD)), knobR = length(vec2(knobX, yD.sub(1.02))).toVar(), knob = step(knobR, 0.03).mul(fineD).toVar(), flap = step(abs(lx), 0.125).mul(step(abs(yD.sub(0.935)), 0.022)).mul(step(h1(seed.add(53)), 0.4)).mul(oneMinus(works)).mul(fineD);
          const boot = step(yD, 0.20).mul(step(0.03, yD)).mul(step(abs(lx), leafD.sub(0.03))).mul(step(h1(seed.add(59)), 0.35)).mul(oneMinus(boardD)).toVar(), brass = mix(vec3(0.42, 0.30, 0.12), vec3(0.34, 0.34, 0.33), step(0.55, h1(seed.add(61))));
          const metalD = max(max(knob, flap), boot).mul(slab).toVar(), panesD = max(glassD.mul(slab), transom).toVar(), glossD = skin2.mul(fres.max(vec3(0.045))), dimD = vec3(0.022, 0.021, 0.020).add(vec3(1, 0.62, 0.3).mul(lamps).mul(0.02));
          // the frame of the way in: a stone or a board with a fillet at its inner edge, a roll at its outer, joints, and its own shade on the wall
          const topF = yg.sub(lift).sub(dh.add(0.42)), overF = step(abs(dc).sub(dw), topF).mul(oneMinus(roundD)).toVar(), archF = roundD.mul(step(0, spring)).toVar(), awayF = vec2(dc, spring), eF = mix(max(abs(dc).sub(dw), mix(topF, float(-9), roundD)), length(awayF).sub(dw), archF).toVar(), dirF = mix(mix(T.mul(sign(dc)), vec3(0, 1, 0), overF), T.mul(dc).add(vec3(0, 1, 0).mul(spring)).div(length(awayF).max(0.05)), archF), bandF = (a: number, b: number): N => step(a, eF).mul(step(eF, b));
          const worn = grain(vec2(dc.div(0.55).add(seed.mul(23)), p.y.div(0.9)), du.div(0.55), dv.div(0.9)).r, jointF = mix(line(fract(yg.sub(lift).div(0.62)).sub(0.5).mul(0.62), 0.006, dv), line(abs(dc).sub(dw.mul(0.42)), 0.006, du), overF).mul(step(1.5, sur)).mul(fineD);
          const frameC = mix(trimC, vec3(0.27, 0.26, 0.24), works.mul(step(sur, 0.5))).mul(worn.mul(0.34).add(0.80)).mul(oneMinus(smoothstep(0.45, 0.0, yg.sub(lift)).mul(0.30))).mul(oneMinus(jointF.mul(0.4))).mul(oneMinus(bandF(0.030, 0.038).mul(0.35).mul(fineD)));
          col.assign(mix(col, frameC, about.mul(oneMinus(hole))));
          col.assign(mix(col, mix(frameC.mul(0.45), paintD, slab), hole));
          col.assign(mix(col, brass.mul(mix(float(1), float(0.62), boot)), hole.mul(metalD)));
          col.assign(mix(col, dimD.add(glossD), hole.mul(panesD)));
          emit.assign(mix(emit, vec3(0), about));
          emit.addAssign(vec3(1, 0.62, 0.3).mul(hole).mul(panesD).mul(lamps).mul(0.5));
          metal.assign(mix(metal, float(0), about)); metal.assign(mix(metal, max(metalD.mul(0.9), panesD.mul(glossD.g.div(dimD.g.add(glossD.g).max(1e-4)))), hole));
          rough.assign(mix(rough, float(0.72), about)); rough.assign(mix(rough, mix(mix(float(0.42), mix(float(0.24), float(0.42), boot), metalD), float(0.06), panesD), hole));
          N0.assign(normalize(mix(N0, n.add(dirF.mul(bandF(0.105, 0.135).mul(-0.5).add(bandF(0.135, 0.17).mul(0.9)).sub(bandF(0.012, 0.030).mul(0.7))).mul(fineD)), about)));
          N0.assign(normalize(mix(N0, mix(n.add(mix(vec3(0, 1, 0).mul(sign(syD)), T.mul(sign(sxD).mul(sign(lx))), sideD).mul(slopeD).mul(fineD)), n.add(T.mul(knobX.mul(26)).add(vec3(0, 1, 0).mul(yD.sub(1.02).mul(26)))), knob), hole.mul(slab).mul(oneMinus(panesD)))));
          ao.assign(mix(ao, smooth, about)); sunny.assign(mix(sunny, clear, about));
          sunny.mulAssign(oneMinus(hole.mul(0.7)));
          ao.mulAssign(oneMinus(hole.mul(0.3))).mulAssign(oneMinus(hole.mul(smoothstep(0.10, 0.0, dw.sub(abs(dq)))).mul(0.35)));
        });

        // a small window under a gable's peak
        where(atticAt.greaterThan(0.5), () => {
          const aw = cover(gu, float(-0.42), float(0.42), du).mul(cover(gyA, float(0), float(1.05), dv)).mul(attics).toVar();
          const aring = cover(gu, float(-0.54), float(0.54), du).mul(cover(gyA, float(-0.12), float(1.17), dv)).mul(attics), abar = max(line(gu, 0.025, du), line(gyA.sub(0.52), 0.025, dv));
          col.assign(mix(col, trimC, aring));
          ao.assign(mix(ao, smooth, aring)); sunny.assign(mix(sunny, clear, aring)); N0.assign(normalize(mix(N0, mix(n, gN, aw.mul(oneMinus(abar))), aring)));
          col.assign(mix(col, mix(vec3(fres), sash, abar), aw));
          metal.assign(mix(metal, oneMinus(abar), aw));
          rough.assign(mix(rough, float(0.06), aw));
        });
        if (SPARE) N0.assign(normalize(N0));

        // --- a garage beside the door, a lobby, or shops
        If(shopZone.greaterThan(0.5), () => {
          const zone = shopHigh;
          If(low.greaterThan(1.5).and(low.lessThan(2.5)), () => {
            // (a wall with no other door is all the garage's: for one car, or two side by side)
            const alone = step(r2.x, -0.5), left = step(0.5, r2.x), room_ = mix(len.sub(bw), len, alone), at = mix(mix(bw.add(room_.mul(0.5)), room_.mul(0.5), left), len.mul(0.5), alone), hw = mix(min(room_.mul(0.42), 1.35).max(0.9), mix(min(len.mul(0.42), 1.3), min(len.mul(0.5).sub(0.3), 2.45), step(4.6, len)), alone);
            const g0 = u.sub(at).toVar(), gq = g0.add(V.x.div(V.z).mul(0.28)).toVar(), yq = yg.add(V.y.div(V.z).mul(0.28)).toVar(), gh = min(zone.sub(0.45), 2.25), leaf = gh.mul(0.25); // (four leaves, one over the other)
            const hole2 = cover(g0, hw.negate(), hw, du).mul(cover(yg, float(-1), gh, dv)).toVar(), lid = cover(gq, hw.negate(), hw, du).mul(cover(yq, float(-1), gh, dv)), rib = max(line(fract(yq.div(leaf).add(0.5)).sub(0.5), 0.03, dv.div(0.52)), line(fract(gq.div(0.68).add(0.5)).sub(0.5), 0.025, du.div(0.68)).mul(oneMinus(alone).mul(0.6)));
            const tone = mix(mix(trimC, vec3(0.62, 0.60, 0.55), 0.4), accent.mul(1.4).add(0.02), step(mix(float(0.62), float(0.97), alone), h1(seed.add(41)))); // (a broad one is white or the wall's own pale colour)
            const round = cover(g0, hw.negate().sub(0.13), hw.add(0.13), du).mul(cover(yg, float(-1), gh.add(0.15), dv));
            col.assign(mix(col, trimC, round));
            col.assign(mix(col, mix(trimC.mul(0.35), tone.mul(oneMinus(rib.mul(0.35).mul(near))), lid), hole2));
            // each of its fields is pressed out and catches the light at its rim; on some the top row is glass
            const fieldX = abs(fract(gq.div(0.68)).sub(0.5)).mul(0.68), fieldY = abs(fract(yq.div(leaf)).sub(0.5)).mul(leaf), press = lid.mul(hole2).mul(alone).mul(near).toVar(), inX = cover(fieldX, float(-1), float(0.27), du), inY = cover(fieldY, float(-1), float(0.19), dv);
            const lites = press.mul(step(h1(seed.add(43)), 0.38)).mul(step(leaf.mul(3), yq)).mul(inX).mul(inY).toVar(), rimF = press.mul(inX.mul(inY)).mul(oneMinus(cover(fieldX, float(-1), float(0.245), du).mul(cover(fieldY, float(-1), float(0.165), dv)))).mul(oneMinus(lites));
            col.mulAssign(oneMinus(rimF.mul(0.16)));
            col.assign(mix(col, vec3(0.035, 0.04, 0.045).mul(oneMinus(lamps.mul(0.5))), lites.mul(oneMinus(line(fract(gq.div(0.34)).sub(0.5).mul(0.34), 0.012, du)))));
            // (the wall's boards or bricks end at the frame: their shade and their dents had run on across the door)
            rough.assign(mix(rough, even, round)); ao.assign(mix(ao, smooth, round)); sunny.assign(mix(sunny, clear, round));
            rough.assign(mix(mix(rough, float(0.55), hole2), float(0.1), lites));
            sunny.mulAssign(oneMinus(hole2.mul(0.55)));
            ao.mulAssign(oneMinus(hole2.mul(0.25)));
            N0.assign(normalize(mix(N0, n, round)));
          }).Else(() => {
            // plate glass between piers, a stall riser under it, a fascia over it, a lit room full of goods
            const lobby = step(2.5, low).toVar(), many = select(lobby.greaterThan(0.5), max(floor(len.div(4.2).add(0.5)), 1), max(units, 1)).toVar();
            const w_ = len.div(many).toVar(), si = floor(u.div(w_)).clamp(0, many.sub(1)).toVar(), sx = u.sub(si.mul(w_)).toVar(), sr = h2(si.add(3), seed.mul(77)).toVar();
            const shop = rowAt(int(r2.w.add(si).add(0.5)), 0).toVar(), hue = mix(shop.rgb, trimC.mul(0.35), lobby).toVar(), sort = shop.w;
            const headY = zone.sub(mix(float(0.95), float(0.7), lobby)).toVar(), riser = mix(select(h1(sr.add(35)).lessThan(0.22), float(0.08), select(sort.lessThan(3.5), float(0.5), float(0.34))), float(0.06), lobby).toVar();
            const gq = sx.add(V.x.div(V.z).mul(0.18)).toVar(), yq = yg.add(V.y.div(V.z).mul(0.18)).toVar();
            const mid = w_.mul(0.5).add(select(sr.lessThan(0.33), w_.mul(-0.28), select(sr.lessThan(0.66), w_.mul(0.28), float(0))).mul(oneMinus(lobby))).toVar();
            // which kind of front it has goes by country (openings.ts `fronts`)
            const sortF = h1(sr.add(95)).toVar(), pick4 = (a: N, b: N): N => step(a, sortF).mul(step(sortF, b.sub(1e-5))).mul(oneMinus(lobby)).toVar(); // (told, not written: a town's habits would each make another shader of the longest there is)
            const openF = pick4(float(-1e-3), shares.x), walledF = pick4(shares.x, shares.y), smallF = pick4(shares.y, shares.z), slideF = pick4(shares.z, shares.w);
            // (where most fronts are the wall itself, a broad one always is: nobody spans eight metres of an old house with one shutter. Trastevere)
            // (nor has one without a name a front of painted boards, and a blank one over it: its window is in the wall. A draft says so by a quarter over its trade's number)
            const nameless = step(0.2, fract(sort.add(0.05))).mul(oneMinus(lobby)).toVar(), broad = step(0.5, shares.y.sub(shares.x)).mul(step(7.2, w_)).mul(oneMinus(lobby)).max(nameless).toVar();
            walledF.assign(max(walledF, broad)); for (const f of [openF, smallF, slideF]) f.mulAssign(oneMinus(broad));
            // (and no bank or hotel is a stall with its shutter up. Arequipa)
            const clerks = openF.mul(step(7.5, sort)).toVar(); openF.subAssign(clerks); walledF.assign(max(walledF, clerks));
            // (a wall of stone has to carry the house: openings of two to three metres, and wall between them. A broad shop has two or three of them, a pier of 0.8 m and more after each)
            const cells = mix(float(1), max(floor(w_.div(3.5).add(0.35)), 1), walledF).toVar(), pw = w_.div(cells).toVar(), pierF = walledF.mul(select(cells.greaterThan(1.5), mix(pw.mul(0.16).clamp(0.2, 0.55), pw.mul(0.13).clamp(0.2, 0.5), old), w_.sub(mix(float(2.9), float(3.1), old)).mul(0.5).clamp(0.25, 1.5))).add(0.2).toVar();
            // (where nearly every shop is a room behind a door, in a wall a yard thick, the hole is a door's: 1.6 m. Cusco)
            pierF.assign(mix(pierF, max(pierF, pw.sub(1.65).mul(0.5)), walledF.mul(step(0.7, shares.y.sub(shares.x)))));
            headY.assign(mix(headY, min(headY, 2.95), walledF.mul(old))); // (the openings of an old house end where a mason can reach. Siena)
            const cellM = floor(mid.div(pw)).clamp(0, cells.sub(1)).mul(pw).toVar();
            mid.assign(mix(mid, cellM.add(mid.sub(cellM).clamp(pierF.add(0.62), max(pw.sub(pierF).sub(0.62), pierF.add(0.63)))), walledF));
            const sxP = sx.sub(floor(sx.div(pw)).clamp(0, cells.sub(1)).mul(pw)).toVar(), span = cover(sxP, pierF, pw.sub(pierF), du).mul(cover(yg, float(0), headY, dv)).toVar(), behind = cover(gq, float(0.2), w_.sub(0.2), du).mul(cover(yq, float(-1), headY, dv));
            // (nobody leaves a bare hole in the plaster: a frame of wood in the shop's paint goes round it, or a border of stone, and what stands under the glass is of the same)
            const framed = cover(sxP, pierF.sub(0.16), pw.sub(pierF).add(0.16), du).mul(cover(yg, float(-2), headY.add(0.16), dv)).mul(walledF).mul(old).toVar(), paintedF = step(h1(sr.add(77)), 0.6).mul(oneMinus(nameless));
            const dr = cover(gq, mid.sub(0.52), mid.add(0.52), du).toVar(), plate = cover(yq, riser, headY.sub(0.06), dv).mul(oneMinus(dr)).add(dr.mul(max(max(cover(yq, float(0.12), float(2.2), dv), openF), cover(yq, float(2.36), headY.sub(0.06), dv)))).toVar();
            const cellW = w_.div(mix(max(floor(w_.div(1.7)), 1), floor(w_.div(2).sub(0.05)).add(1), old)); // (no pane in an old center is broader than two metres)
            const mull = max(line(abs(fract(gq.div(cellW)).sub(0.5)).sub(0.5).mul(cellW), 0.03, du).mul(oneMinus(step(abs(gq.sub(mid)), 0.53).mul(step(yq, 2.3)))), max(line(abs(gq.sub(mid)).sub(0.54), 0.045, du), line(yq.sub(2.3), 0.035, dv))).mul(oneMinus(openF)).toVar();
            const offDoor = oneMinus(step(abs(gq.sub(mid)), 0.56).mul(step(yq, 2.3)));
            if (smallBy > 0) mull.assign(max(mull, max(line(abs(fract(gq.div(0.42)).sub(0.5)).sub(0.5).mul(0.42), 0.014, du), line(abs(fract(yq.sub(riser).div(0.46)).sub(0.5)).sub(0.5).mul(0.46), 0.014, dv)).mul(smallF).mul(offDoor)));
            if (slideBy > 0) mull.assign(max(mull, max(line(abs(fract(gq.div(0.88)).sub(0.5)).sub(0.5).mul(0.88), 0.032, du), max(line(yq.sub(0.92), 0.03, dv), line(abs(fract(gq.div(0.11)).sub(0.5)).sub(0.5).mul(0.11), 0.011, du).mul(step(yq, 0.92)).mul(step(sort, 2.5)))).mul(slideF).mul(step(yq, 2.3))));
            const g2 = span.mul(behind).mul(plate).mul(oneMinus(mull)).toVar();
            // the leaf of the door: a frame of its own round the glass, of wood in the shop's paint, of bronze or of bare aluminium
            const dx = gq.sub(mid).toVar(), woody = step(h1(sr.add(45)), 0.45).mul(oneMinus(lobby)).toVar(), stile = mix(float(0.075), float(0.115), woody), low2 = mix(float(0.24), select(h1(sr.add(43)).lessThan(0.5), float(0.72), float(0.34)), woody), high2 = mix(float(2.13), float(2.09), woody);
            const leafIn = cover(dx, float(-0.483), float(0.483), du).mul(cover(yq, float(0.02), float(2.235), dv)).mul(span).mul(behind).mul(oneMinus(max(openF, slideF))).toVar(), pane2 = cover(dx, stile.sub(0.483), oneMinus(stile).sub(0.517), du).mul(cover(yq, low2, high2, dv)).toVar();
            const leaf2 = leafIn.mul(oneMinus(pane2)).toVar(), ajar = max(oneMinus(leafIn).mul(cover(dx, float(-0.497), float(0.497), du)).mul(cover(yq, float(0.005), float(2.262), dv)).mul(span).mul(behind).mul(oneMinus(max(openF, slideF))), 0).toVar(), sillD = cover(dx, float(-0.60), float(0.60), du).mul(cover(yq, float(-2), float(0.005), dv)).mul(span).toVar();
            g2.mulAssign(oneMinus(max(leaf2, max(ajar, sillD))));
            // where the foot of the house is painted, the brush went over the piers between the shops too (Chefchaouen)
            const dadoS = floor(f7.z.div(10)).mul(0.1), footed = step(yg, dadoS.add(sin(u.mul(1.7).add(seed)).mul(0.03))).mul(step(0.05, dadoS)).mul(oneMinus(step(6, dadoS))).toVar();
            const skinC = mix(mix(hue.mul(1.1).add(0.006), wall.mul(0.9), lobby.mul(0.6)), mix(bricked /* (the very wall that goes on over the shop: laid anew here, the bricks of Siena were twice as big round every window) */, trimC.mul(s.tint), footed), max(walledF, openF.mul(0.8))).toVar();
            skinC.assign(mix(skinC, mix(trimC.mul(s.tint).mul(0.92), hue.mul(1.1).add(0.006), paintedF), framed));
            // (in most old streets of lime and plaster the foot of a wall is painted against the splashes, in a gray or a darker shade of the wall's own color, up to the knee or the hip)
            const footO = old.mul(step(0.5, shares.y.sub(shares.x))).mul(oneMinus(lobby)).mul(step(dadoS, 0.05)).mul(step(abs(f0.w.sub(18)), 0.5)).mul(step(h1(seed.mul(31).add(7)), 0.72)).mul(oneMinus(smoothstep(-0.012, 0.012, yg.sub(h1(seed.mul(17).add(3)).mul(0.45).add(0.5)).add(sin(u.mul(2.1).add(seed)).mul(0.012))))).toVar();
            const shoeC = mix(wall.mul(vec3(0.60, 0.57, 0.54)), vec3(0.27, 0.255, 0.235), step(0.55, h1(seed.mul(41).add(5))).mul(0.8)).mul(mix(float(0.86), float(1.06), grime)).toVar();
            skinC.assign(mix(skinC, shoeC, footO.mul(max(walledF, openF.mul(0.8)))));
            // (an old opening has jambs and a lintel of cut stone, two of three do: bare plaster round modern glass was a wall somebody had sawn open. Trastevere)
            const jambF = walledF.mul(old).mul(step(nameless, 0.5)).mul(step(h1(sr.add(123)), 0.66)).mul(cover(sxP, pierF.sub(0.17), pw.sub(pierF).add(0.17), du).mul(cover(yg, float(-1), headY.add(0.2), dv)).sub(span).max(0)).toVar();
            skinC.assign(mix(skinC, mix(trimC, vec3(0.50, 0.46, 0.38), 0.55).mul(s.tint).mul(h2(floor(yg.div(0.62)), sr.mul(57)).mul(0.14).add(0.9)), jambF));
            // the room behind the glass, seen by carrying the ray on: things in the window, tables or racks in the middle of
            // the floor, then shelves along the walls and at the back, under a ceiling with its lamps
            const day = float(sky.day), go = vec2(V.x, V.y).div(max(V.z, 0.06)).toVar(), kindIs = (k: number): N => step(abs(sort.sub(k)), 0.5).mul(oneMinus(lobby)), eat = step(sort, 2.5).mul(oneMinus(lobby)).toVar(), cloth4 = kindIs(4).toVar(), grocer = kindIs(3).toVar();
            const inW = w_.sub(0.4).toVar(), deepR = mix(sr.mul(3).add(5), float(9), lobby).toVar(), tallR = headY.sub(0.05).max(2.2).toVar(), warmth = mix(vec3(1.0, 0.74, 0.46), vec3(1.0, 0.93, 0.82), max(step(2.5, sort), lobby).mul(h1(sr.add(3)).mul(0.5).add(0.5)));
            // daylight gives out within a few steps of the glass; the lamps are always on
            // (an eye in the street is set for the street: a step behind the glass it is dusk, whatever burns there, and only what stands in the window itself is seen well)
            const glow = (z: N): N => vec3(day.mul(z.mul(mix(float(-1.1), float(-0.55), openF)).exp().mul(openF.mul(0.33).add(0.42)).add(0.012))).add(warmth.mul(mix(inShops, lamps, lobby).mul(h1(sr.add(51)).mul(0.20).add(0.14)).add(day.mul(select(sort.greaterThan(2.5), float(0.12), float(0.065)))))); // tubes over goods, dim lamps over tables
            const at = (z: N): N => vec2(gq.sub(0.2), yq).add(go.mul(z));
            const tR = min(deepR, min(select(go.x.greaterThan(0), inW.sub(gq).add(0.2), gq.sub(0.2)).div(max(abs(go.x), 1e-3)), select(go.y.greaterThan(0), tallR.sub(yq), yq).div(max(abs(go.y), 1e-3)))).max(0.05).toVar();
            const R = at(tR).toVar(), onBack = step(deepR.sub(0.01), tR).toVar(), onLevel = step(R.y, 0.02).add(step(tallR.sub(0.02), R.y)).min(1).mul(oneMinus(onBack)).toVar(), onFloor = step(R.y, 1).mul(onLevel);
            const wallS = mix(tR, R.x, onBack).toVar(), hang = h1(sr.add(17)).toVar(), wallC = mix(mix(vec3(0.62, 0.58, 0.50), vec3(0.34, 0.28, 0.23), step(0.55, hang)), mix(vec3(0.24, 0.33, 0.30), hue.mul(0.8).add(0.12), step(0.86, hang)), step(0.72, hang)).toVar();
            wallC.assign(mix(wallC, vec3(0.74, 0.74, 0.70), kindIs(6))); // a chemist's is white all round
            // shelves of things of many widths and heights, a few to a row in one colour
            const rowH = mix(float(0.40), float(0.95), cloth4), rowN = floor(R.y.div(rowH)), up = fract(R.y.div(rowH)), gx2 = wallS.mul(mix(mix(float(1.6), float(4.6), h1(rowN.add(sr.mul(13)))), float(11), cloth4)), id2 = floor(gx2), one = h2(id2.add(sr.mul(31)), rowN).toVar();
            const brand = h2(floor(id2.div(3)), rowN.add(sr.mul(7))).toVar(), thing = mix(step(up, one.mul(0.66).add(0.16)), step(one.mul(0.32).add(0.14), up), cloth4).mul(step(brand.mul(0.3).add(0.08), fract(gx2).mul(oneMinus(fract(gx2))).mul(4))).mul(step(0.13, one));
            const ware = mix(mix(mix(vec3(0.62, 0.58, 0.50), vec3(0.36, 0.26, 0.17), step(0.38, brand)), vec3(0.45, 0.13, 0.08), step(0.66, brand)), mix(vec3(0.17, 0.25, 0.30), vec3(0.58, 0.44, 0.16), step(0.90, brand)), step(0.78, brand)).mul(one.mul(0.5).add(0.6)).toVar();
            // a chemist's or a barber's shelves are white and pale: boxes and bottles
            ware.assign(mix(ware, mix(vec3(0.66, 0.66, 0.63), mix(vec3(0.34, 0.50, 0.56), mix(vec3(0.60, 0.36, 0.34), vec3(0.40, 0.52, 0.36), step(0.9, brand)), step(0.8, brand)), step(0.6, brand)).mul(one.mul(0.25).add(0.8)), max(kindIs(5), kindIs(6))));
            // every packet has its label, a band across it with the maker's colour or a pale one; bottles and tins are round
            const across = fract(gx2).sub(0.5), round2 = step(0.55, h1(one.mul(41))), tallW = one.mul(0.66).add(0.16), onIt = up.div(max(tallW, 0.05));
            const label2 = step(0.30, onIt).mul(step(onIt, h1(one.mul(17)).mul(0.25).add(0.5))).mul(oneMinus(cloth4)).toVar(), lines3 = R.y.mul(38), print = step(0.42, fract(lines3)).mul(step(0.30, h2(floor(wallS.mul(95)), floor(lines3)))).mul(step(abs(across), h1(floor(lines3).add(one.mul(19))).mul(0.3).add(0.12)));
            ware.mulAssign(mix(float(1), sqrt(max(oneMinus(across.mul(across).mul(3.4)), 0.05)).mul(0.75).add(0.4), round2));
            ware.assign(mix(ware, mix(vec3(0.66, 0.64, 0.58), vec3(0.09, 0.09, 0.12), step(0.7, brand)).mul(oneMinus(print.mul(0.55))), label2.mul(0.8)));
            const shelf2 = step(0.94, up), stock = mix(wallC.mul(0.55).mul(up.mul(0.5).add(0.6)), mix(ware, wallC.mul(1.1), shelf2), max(thing, shelf2)), served = max(kindIs(5), max(kindIs(6), kindIs(8))).toVar(), stocked = step(R.y, 2.05).mul(step(0.12, R.y)).mul(oneMinus(eat)).mul(oneMinus(lobby)).mul(oneMinus(kindIs(8))).mul(oneMinus(served.mul(max(oneMinus(onBack).mul(oneMinus(kindIs(6))), onBack.mul(step(R.y, 0.95)))))).toVar();
            // where people eat: boards to the elbow, plaster or bare brick over them, and on it a slate with the day's dishes, a looking glass or a bill; a bar is dark wood, and its bottles stand in rows before a warm light
            const pub = kindIs(2).toVar(), frameN = floor(wallS.div(1.5)), nthP = h1(frameN.add(sr.mul(9))).toVar(), halfP = vec2(nthP.mul(0.24).add(0.20), fract(nthP.mul(5)).mul(0.22).add(0.24)).toVar(), offP = vec2(abs(fract(wallS.div(1.5)).sub(0.5)).mul(1.5), R.y.sub(fract(nthP.mul(3)).mul(0.25).add(1.6))).toVar();
            const inP = max(offP.x.div(halfP.x), abs(offP.y).div(halfP.y)).toVar(), sortP = fract(nthP.mul(7)).toVar(), chalk = step(0.45, fract(offP.y.mul(15))).mul(step(0.38, h2(floor(wallS.mul(34)), floor(offP.y.mul(15)).add(nthP.mul(40))))).mul(step(inP, 0.78)).mul(0.34);
            // (a bill: hills or a skyline before a sky, a tall shape, seldom a disc. A red one on white hung in cafés of four countries, and was taken for Japan's flag)
            const billN = fract(nthP.mul(29)).toVar(), billC = mix(mix(vec3(0.07, 0.15, 0.22), vec3(0.10, 0.20, 0.12), step(0.4, billN)), mix(vec3(0.34, 0.20, 0.07), vec3(0.36, 0.10, 0.06), step(0.88, billN)), step(0.66, billN));
            const billR = select(billN.lessThan(0.72), offP.y.sub(offP.x.mul(billN.mul(14).add(5)).add(nthP.mul(60)).sin().mul(0.05)).sub(billN.mul(0.16).sub(0.08)), length(vec2(offP.x.mul(1.5), offP.y.sub(0.03).mul(0.62))).sub(halfP.x.mul(0.5)));
            const picC = select(inP.greaterThan(0.90), mix(vec3(0.05, 0.04, 0.035), vec3(0.30, 0.20, 0.09), step(0.6, fract(nthP.mul(13)))), select(sortP.lessThan(0.4), vec3(0.030, 0.034, 0.032).add(chalk), select(sortP.lessThan(0.66), vec3(0.30, 0.27, 0.22).mul(offP.x.sub(offP.y).mul(0.9).add(0.8)), mix(mix(hue.mul(1.2).add(0.05), vec3(0.62, 0.56, 0.42), step(0.5, fract(nthP.mul(17)))), billC, smoothstep(0.02, 0, billR)))));
            const bedW = floor(R.y.div(0.075)), brickW = vec2(wallS.div(0.215).add(mod(bedW, 2).mul(0.5)), R.y.div(0.075)).toVar(), bare = step(0.52, h1(sr.add(91))).mul(oneMinus(pub)), brickC = mix(vec3(0.44, 0.40, 0.35), vec3(0.34, 0.145, 0.085).mul(h2(floor(brickW.x), bedW).mul(0.7).add(0.65)), step(0.03, fract(brickW.x)).mul(step(0.10, fract(brickW.y))));
            const wood1 = mix(vec3(0.17, 0.090, 0.048), vec3(0.075, 0.085, 0.080), step(0.6, hang)).mul(h1(floor(wallS.div(0.14)).add(sr.mul(7))).mul(0.4).add(0.8));
            const dining = mix(mix(mix(mix(wallC, brickC, bare), wood1, pub), mix(wallC.mul(0.45), wood1, max(pub, step(0.4, hang))), step(R.y, 1.0)), picC, step(inP, 1).mul(step(nthP, 0.82))).toVar();
            const rowG = floor(R.y.sub(1.02).div(0.36)), upG = fract(R.y.sub(1.02).div(0.36)).toVar(), offG = abs(fract(wallS.mul(10.5)).sub(0.5)).toVar(), idG = h2(floor(wallS.mul(10.5)), rowG.add(sr.mul(19))).toVar(), shelvesG = pub.mul(step(1.02, R.y)).mul(step(R.y, 2.46)).mul(oneMinus(onLevel)).mul(step(0.24, h1(floor(wallS.div(2.6)).add(sr.mul(29))))).toVar();
            const bottle = step(0.24, idG).mul(max(step(offG, fract(idG.mul(37)).mul(0.17).add(0.22)).mul(step(upG, idG.mul(0.16).add(0.44))), step(offG, 0.13).mul(step(upG, idG.mul(0.16).add(0.70))))).mul(step(0.05, upG)).toVar(), glassG = mix(mix(vec3(0.42, 0.17, 0.030), vec3(0.035, 0.11, 0.045), step(0.52, idG)), mix(vec3(0.55, 0.50, 0.42), vec3(0.16, 0.02, 0.02), step(0.9, idG)), step(0.72, idG));
            const lightG = mix(vec3(1.0, 0.60, 0.27).mul(oneMinus(upG).mul(0.55).add(0.35)), glassG.mul(oneMinus(offG.mul(offG).mul(3.2)).add(step(abs(offG.sub(0.12)), 0.03).mul(0.7))), bottle).mul(step(0.05, upG)).mul(oneMinus(step(0.485, abs(fract(wallS.div(1.3)).sub(0.5))))).mul(shelvesG).toVar();
            dining.assign(mix(dining, vec3(0.05, 0.03, 0.02), shelvesG));
            const lamps2 = smoothstep(0.17, 0.12, max(abs(fract(R.x.div(1.6)).sub(0.5)).mul(1.6).sub(mix(float(0), float(0.35), step(2.5, sort))), abs(fract(tR.div(1.9)).sub(0.5)).mul(1.9))).mul(oneMinus(onFloor)).mul(onLevel).toVar();
            const boards3 = h1(sr.add(5)), tile3 = vec2(R.x, tR).div(1.2).toVar(), floorC = mix(mix(mix(vec3(0.30, 0.19, 0.11), vec3(0.42, 0.38, 0.32), step(0.45, boards3)), select(mod(floor(R.x.mul(2)).add(floor(tR.mul(2))), 2).lessThan(0.5), vec3(0.45), vec3(0.09)), step(0.86, boards3)), mix(vec3(0.46, 0.44, 0.40), vec3(0.24, 0.225, 0.205), step(0.6, boards3)).mul(h2(floor(tile3.x), floor(tile3.y)).mul(0.16).add(0.88)).mul(oneMinus(max(step(0.494, abs(fract(tile3.x).sub(0.5))), step(0.494, abs(fract(tile3.y).sub(0.5)))).mul(0.45))), lobby);
            // how far in the tables or racks stand, and which of them this is
            const zB = mix(float(1.7), float(2.6), h1(sr.add(23))).toVar(), B = at(zB).toVar(), cellB = floor(B.x.div(1.45)), bx = fract(B.x.div(1.45)).sub(0.5).mul(1.45).toVar(), idB = h2(cellB, sr.mul(53)).toVar(), inB = step(zB, tR);
            // real goods, where it is known what the shop sells (goods.ts): photographs of shelves and of what stands in a window, each a layer
            const sold = store ? rowAt(int(r2.w.add(si).add(0.5)), 1).toVar() : vec4(0), has = store ? step(0.5, sold.x).mul(oneMinus(lobby)).toVar() : float(0), shelves = store ? int(sold.x.sub(0.5)).toVar() : int(0), row1 = store ? int(max(sold.z.sub(0.5), 0)).toVar() : int(0), row2 = store ? int(max(sold.w.sub(0.5), 0)).toVar() : int(0), shows = step(0.5, sold.z).toVar();
            const real = (uv: N, wide: N, high: N, of: N): N => { const c = (texture as N)(store, uv).depth(of).grad(vec2(wide, 0), vec2(0, high)).toVar(); return vec4(c.rgb.mul(c.rgb), c.a); };
            // a pixel is so much larger on what lies z metres behind the glass
            const farther = (z: N): N => z.div(max(dist.mul(V.z), 0.3)).add(1);
            const deeperB = float(0).toVar(), tallZ = float(0.42).toVar(), boardsN = vec4(0).toVar(), rackN = vec4(0).toVar(), tallN = vec4(0).toVar(), lowN = vec4(0).toVar();
            if (store) If(has.greaterThan(0.5).and(g2.greaterThan(0.002)), () => {
              const WALL = vec2(3.0, 2.25), shift = sr.mul(3), dU = du.mul(farther(tR)).div(mix(max(abs(go.x), 0.15), float(1), onBack)), dV = dv.mul(farther(tR));
              // the shelves have depth: the eye goes on past their edge to what stands behind it
              const slope = mix(vec2(1, go.y).div(max(abs(go.x), 0.4)), go, onBack).clamp(-1.6, 1.6).toVar(), on = vec2(wallS.add(shift), R.y).toVar();
              const look = (q: N): N => real(vec2(q.x.div(WALL.x), oneMinus(q.y.div(WALL.y))), dU.div(WALL.x), dV.div(WALL.y), shelves);
              // Down along the look to where it first meets them, in steps no longer than an upright is wide (or than a pixel), and halved between the last two. (Two guesses, the second at where the
              // first came out, do for a shelf seen from before it. Aslant, by a window at arm's length, a guess landed on another thing at every other pixel: a rack of clothes was strings, and an
              // upright stood there four times, however still one stood; and with eight steps five times. The MacBook and GitHub's Mac, Times Square, 2026-12-26. `?shelves=two`: as before)
              const down = (t: N): N => look(on.add(slope.mul(t))).a.oneMinus().mul(0.5).min(0.42), deep1 = float(0.42).toVar();
              if (SHELVES === 'two') { const first1 = down(float(0)).toVar(), then1 = down(first1).toVar(); deep1.assign(min(first1.add(then1).mul(0.5), 0.42)); }
              else {
                const many = length(slope).mul(0.42).div(max(dU, 0.028)).ceil().clamp(2, STEPS).toVar(), before = float(0).toVar();
                Loop({ start: int(0), end: int(many), type: 'int', condition: '<' } as N, (({ i }: N) => {
                  const t = float(i).mul(0.42).div(many).toVar();
                  If(t.greaterThanEqual(down(t).sub(0.002)), () => { deep1.assign(t); Break(); });
                  before.assign(t);
                }) as N);
                If(deep1.greaterThan(0), () => { for (let i = 0; i < 4; i++) { const t = before.add(deep1).mul(0.5).toVar(); If(t.greaterThanEqual(down(t)), () => { deep1.assign(t); }).Else(() => { before.assign(t); }); } });
              }
              boardsN.assign(look(on.add(slope.mul(deep1))));
              // (so much aslant that the look is not followed any farther, a thing lies on the shelves' front and goes with that)
              deeperB.assign(deep1.mul(mix(slope.x.mul(step(0.625, abs(go.x))), step(abs(go.x), 1.6), onBack)));
              boardsN.a.assign(step(R.y, WALL.y.sub(0.02)).mul(step(0.02, R.y)).mul(oneMinus(onLevel)).mul(max(onBack, oneMinus(eat))));
              // one bay of the same shelves stands in the middle of the floor, with a board on top
              const rackH = abs(sold.y), bay = floor(idB.mul(select(sold.y.lessThan(0), float(2), float(2.999)))), zU = du.mul(farther(zB)), zV = dv.mul(farther(zB));
              rackN.assign(real(vec2(bay.add(bx).add(0.5).div(3), oneMinus(B.y.div(WALL.y))), zU.div(WALL.x), zV.div(WALL.y), shelves));
              rackN.a.assign(step(abs(bx), 0.5).mul(step(B.y, rackH)).mul(step(0.22, idB)).mul(oneMinus(eat)).mul(oneMinus(served)).mul(inB));
              // the window: figures as tall as people, or low things before tall ones. Nothing stands where the door opens, and no figure is cut in two
              const figures = step(sold.y, -0.01).toVar(), zT = mix(float(0.46), float(0.34), figures).toVar(), zL = float(0.17), Q = at(zT).toVar(), Q2 = at(zL).toVar(), hT = Q.y.sub(riser).toVar(), hL = Q2.y.sub(riser).toVar();
              tallZ.assign(zT);
              const many1 = max(floor(inW.div(0.6)), 1), spare = inW.sub(many1.mul(0.6)).mul(0.5), own1 = Q.x.sub(spare), mid1 = floor(own1.div(0.6)).add(0.5).mul(0.6).add(spare).add(0.2);
              const freeT = mix(step(0.60, abs(Q.x.add(0.2).sub(mid))), step(0.82, abs(mid1.sub(mid))).mul(step(0, own1)).mul(step(own1, many1.mul(0.6))), figures), freeL = step(0.60, abs(Q2.x.add(0.2).sub(mid)));
              const uT = mix(Q.x.add(sr.mul(2.4)), own1.add(floor(sr.mul(4)).mul(0.6)), figures).div(2.4).toVar(), vT = mix(oneMinus(hT.div(1.2)).mul(2 / 3), oneMinus(hT.div(1.8)), figures), sT = 1.8;
              tallN.assign(real(vec2(uT, vT), du.mul(farther(zT)).div(2.4), dv.mul(farther(zT)).div(sT), select(mod(floor(uT), 2).lessThan(0.5), row1, row2))); // (a wide window shows the one and the other in turn)
              tallN.a.mulAssign(step(0, hT).mul(step(hT, mix(float(1.19), float(1.79), figures))).mul(step(zT, tR)).mul(freeT).mul(shows));
              // (a board closes the row on both sides of the door)
              const cheek = step(abs(abs(Q.x.add(0.2).sub(mid)).sub(0.612)), 0.014).mul(step(hT, 1.2)).mul(step(0, hT)).mul(step(zT, tR)).mul(oneMinus(figures)).mul(shows);
              tallN.assign(mix(tallN, vec4(0.40, 0.36, 0.30, 1), cheek));
              const uL = Q2.x.add(sr.mul(9.7)).div(2.4).toVar();
              lowN.assign(real(vec2(uL, oneMinus(hL.div(0.6)).div(3).add(2 / 3)), du.mul(farther(zL)).div(2.4), dv.mul(farther(zL)).div(1.8), select(mod(floor(uL), 2).lessThan(0.5), row1, row2)));
              lowN.a.mulAssign(step(0, hL).mul(step(hL, 0.59)).mul(step(zL, tR)).mul(freeL).mul(oneMinus(figures)).mul(shows));
            });
            const back0 = mix(mix(dining, stock, stocked.mul(oneMinus(has))), mix(wallC, vec3(0.58, 0.54, 0.46), lobby), max(lobby, step(2.05, R.y).mul(oneMinus(eat)))).toVar();
            // a hall's far wall: two lifts in a stone front, boards of walnut, or one big picture
            If(lobby.mul(onBack).greaterThan(0.5), () => {
              const sortL = h1(sr.add(73)), xL = R.x.sub(inW.mul(0.5)).toVar(), dxL = abs(abs(xL).sub(0.95)).toVar(), lift = step(dxL, 0.55).mul(step(R.y, 2.12)), caseL = step(dxL, 0.63).mul(step(R.y, 2.2)).sub(lift).max(0);
              const slab1 = vec3(0.46, 0.43, 0.38).mul(h2(floor(R.x.div(1.2)), floor(R.y.div(0.8)).add(sr.mul(9))).mul(0.14).add(0.9)), seamS = max(step(abs(fract(R.x.div(1.2)).sub(0.5)), 0.496).oneMinus(), step(abs(fract(R.y.div(0.8)).sub(0.5)), 0.494).oneMinus());
              const lifts = mix(mix(slab1.mul(oneMinus(seamS.mul(0.4))), vec3(0.40, 0.40, 0.39).mul(oneMinus(step(dxL, 0.012).mul(0.8))), lift), vec3(0.16, 0.15, 0.14), caseL);
              const boards = vec3(0.20, 0.115, 0.06).mul(h1(floor(R.x.div(0.45)).add(sr.mul(31))).mul(0.4).add(0.8)).mul(oneMinus(step(abs(fract(R.x.div(0.45)).sub(0.5)), 0.485).oneMinus().mul(0.7)));
              const inP = step(abs(xL), inW.mul(0.26)).mul(step(abs(R.y.sub(1.75)), 0.72)), blot = texture(noiseTexture(), R.xy.mul(0.33).add(sr.mul(7))).rg, art = mix(mix(vec3(0.60, 0.56, 0.48), hue.mul(1.6).add(0.12), smoothstep(0.42, 0.56, blot.r)), vec3(0.09, 0.13, 0.20), smoothstep(0.62, 0.74, blot.g));
              back0.assign(select(sortL.lessThan(0.42), lifts, select(sortL.lessThan(0.72), boards, mix(back0, art, inP))));
            });
            back0.assign(mix(back0, boardsN.rgb, boardsN.a));
            const seen2 = mix(back0, mix(vec3(0.55, 0.53, 0.49), floorC, onFloor), onLevel).mul(glow(tR)).add(warmth.mul(lamps2).mul(lamps.mul(2.6).add(day.mul(0.9)))).toVar();
            If(eat.greaterThan(0.5), () => { seen2.addAssign(lightG.mul(lamps.mul(0.75).add(day.mul(0.24)))); });
            // whoever is there: some on their feet farther in, some at the tables
            const whose = (seed1: N): { cloth: N; skin: N; hair: N } => ({ cloth: mix(mix(vec3(0.045, 0.05, 0.065), vec3(0.42, 0.40, 0.36), step(0.45, fract(seed1.mul(7)))), mix(vec3(0.17, 0.055, 0.045), vec3(0.07, 0.12, 0.17), step(0.5, fract(seed1.mul(23)))), step(0.68, fract(seed1.mul(11)))), skin: mix(vec3(0.46, 0.27, 0.18), vec3(0.14, 0.075, 0.045), step(0.6, fract(seed1.mul(31)))), hair: mix(vec3(0.025, 0.018, 0.014), vec3(0.20, 0.12, 0.06), step(0.6, fract(seed1.mul(41)))) });
            const faceOf = (q: N, y: N, w: { cloth: N; skin: N; hair: N }): N => mix(w.cloth, mix(w.skin, w.hair, step(0.035, y.add(abs(q).mul(0.35)))), step(-0.13, y)).mul(oneMinus(q.div(mix(float(0.20), float(0.09), step(-0.13, y))).pow2().mul(0.62)).max(0.3)).mul(smoothstep(-1.1, 0.1, y).mul(0.45).add(0.55));
            // head, neck and shoulders that slope; close to the glass a drawn figure fools nobody, and the seats stay empty
            const shape1 = (q: N, y: N): N => max(step(length(vec2(q.div(0.078), y.div(0.108))), 1), max(step(abs(q), 0.05).mul(step(-0.24, y)).mul(step(y, 0)), step(abs(q), oneMinus(smoothstep(-0.29, -0.15, y)).mul(0.205).sub(oneMinus(smoothstep(-0.7, -0.3, y)).mul(0.045))).mul(step(y, -0.15))));
            const notNear = smoothstep(9, 14, dist).toVar();
            If(eat.greaterThan(0.5), () => {
              const zC = zB.add(1.5).toVar(), C = at(zC).toVar(), cellC = floor(C.x.div(0.85)), idC = h2(cellC, sr.mul(97)).toVar(), qC = fract(C.x.div(0.85)).sub(0.5).mul(0.85).sub(idC.sub(0.5).mul(0.3)).toVar(), tall1 = fract(idC.mul(13)).mul(0.16).add(1.56).toVar(), yC = C.y.sub(tall1).toVar();
              const body = max(shape1(qC, yC).mul(step(0.9, C.y)), step(abs(abs(qC).sub(0.075)), 0.068).mul(step(C.y, 0.9))).mul(notNear);
              seen2.assign(mix(seen2, faceOf(qC, yC, whose(idC)).mul(glow(zC)).mul(1.2), body.mul(step(zC, tR)).mul(step(mix(float(0.72), float(0.42), max(pub, lamps.mul(0.6))), idC))));
            });
            // the middle of the floor
            const table = max(step(abs(bx), 0.38).mul(step(abs(B.y.sub(0.74)), 0.025)), step(abs(bx), 0.03).mul(step(B.y, 0.74)));
            const seat = max(step(abs(abs(bx).sub(0.52)), 0.17).mul(step(abs(B.y.sub(0.45)), 0.022)), max(step(abs(abs(bx).sub(0.67)), 0.02).mul(step(B.y, 0.88)), step(abs(abs(bx).sub(0.37)), 0.015).mul(step(B.y, 0.45)))), cup = step(abs(bx.sub(0.12)), 0.04).mul(step(abs(B.y.sub(0.80)), 0.05));
            const lampB = smoothstep(0.17, 0.13, length(vec2(bx, B.y.sub(2.02)).mul(vec2(1, 1.5)))).mul(step(0.35, h1(sr.add(29)))), cord = step(abs(bx), 0.008).mul(step(2.05, B.y)).mul(step(0.35, h1(sr.add(29))));
            const rowB = floor(B.y.div(0.36)), bU = B.x.mul(h1(rowB.add(idB.mul(5))).mul(2).add(1.8)), boxB = h2(floor(bU), rowB.add(sr.mul(11))).toVar(), toneB = h1(boxB.mul(23)).toVar();
            const rackT = idB.mul(0.5).add(0.95), rack = step(abs(bx), 0.62).mul(step(B.y, rackT)).mul(step(0.22, idB)), pile = step(fract(B.y.div(0.36)), boxB.mul(0.55).add(0.3)).mul(step(0.05, fract(bU))), goods = mix(mix(vec3(0.60, 0.56, 0.48), vec3(0.40, 0.29, 0.18), step(0.45, toneB)), mix(vec3(0.42, 0.13, 0.09), vec3(0.16, 0.24, 0.28), step(0.86, toneB)), step(0.74, toneB));
            const deskX = abs(B.x.sub(inW.mul(sr.mul(0.3).add(0.35)))).toVar(), desk = step(deskX, inW.mul(0.27)).mul(step(B.y, 1.06)), deskTop = step(1.01, B.y), deskC = mix(mix(vec3(0.52, 0.50, 0.46), mix(vec3(0.26, 0.15, 0.08), hue.mul(0.8).add(0.05), step(0.7, idB)), step(0.4, h1(sr.add(67)))), vec3(0.62, 0.60, 0.56), deskTop);
            const mid2 = mix(mix(mix(vec3(0.10, 0.07, 0.05), goods, pile), deskC, max(served, lobby)), vec3(0.24, 0.14, 0.075), eat).toVar(), hasB = mix(mix(rack.mul(oneMinus(has)), desk, max(served, lobby.mul(step(0.45, h1(sr.add(77)))))), max(max(table, seat), max(cup, cord)), eat).mul(max(oneMinus(lobby), step(0.45, h1(sr.add(77))))).mul(inB).toVar();
            mid2.assign(mix(mid2, rackN.rgb, rackN.a)); hasB.assign(max(hasB, rackN.a));
            If(eat.greaterThan(0.5), () => {
              const idS = h2(cellB.mul(2).add(step(0, bx)), sr.mul(83)).toVar(), qS = abs(bx).sub(0.52).toVar(), yS = B.y.sub(1.22).toVar();
              const sits = shape1(qS, yS).mul(step(-0.77, yS)).mul(notNear).mul(step(mix(float(0.66), float(0.36), lamps.min(1)), idS)).mul(inB).mul(oneMinus(table)).toVar();
              mid2.assign(mix(mid2, faceOf(qS, yS, whose(idS)).mul(1.15), sits)); hasB.assign(max(hasB, sits));
            });
            seen2.assign(mix(seen2, mix(mid2, vec3(0.6), cup.mul(eat)).mul(glow(zB)), hasB));
            seen2.addAssign(vec3(1, 0.66, 0.32).mul(lampB).mul(eat).mul(inB).mul(lamps.mul(2.6).add(day.mul(0.55))));
            // the window itself: figures in clothes, crates of fruit, plants, a few fine things on a step
            const zA = float(0.42), A = at(zA).toVar(), pitchA = mix(mix(float(0.62), float(0.78), cloth4), float(0.5), grocer), cellA = floor(A.x.div(pitchA)), ax1 = abs(fract(A.x.div(pitchA)).sub(0.5)).mul(pitchA).toVar(), idA = h2(cellA, sr.mul(71)).toVar(), hA = A.y.sub(riser).toVar(), inA = step(zA, tR).mul(oneMinus(dr)).mul(step(0, hA)).toVar();
            const frock = step(0.45, idA), waist = mix(mix(float(0.085), smoothstep(0.95, 1.38, hA).mul(0.07).add(0.115), step(0.85, hA)), float(0.13).add(float(0.95).sub(hA).max(0).mul(0.30)), frock.mul(step(0.45, hA)).mul(step(hA, 0.95))), figure = step(ax1, select(hA.greaterThan(1.42), float(0.04), waist)).mul(step(hA, 1.5)).mul(oneMinus(step(hA, 0.8).mul(step(ax1, 0.018)).mul(oneMinus(frock.mul(step(0.45, hA))))));
            const head = step(length(vec2(ax1, hA.sub(1.58)).mul(vec2(1, 0.78))), 0.085), dressed = mix(mix(vec3(0.62, 0.58, 0.50), vec3(0.05, 0.05, 0.06), step(0.35, h1(idA.mul(9)))), mix(vec3(0.42, 0.06, 0.05), vec3(0.10, 0.17, 0.30), step(0.8, h1(idA.mul(9)))), step(0.6, h1(idA.mul(9)))), figC = mix(vec3(0.62, 0.59, 0.54), dressed, step(hA, 1.42).mul(step(mix(float(0.02), float(0.45), frock), hA)));
            const fruit = vec2(fract(A.x.mul(11)).sub(0.5), fract(hA.mul(11)).sub(0.5)), fruitC = mix(mix(vec3(0.55, 0.06, 0.03), vec3(0.70, 0.30, 0.03), step(0.3, idA)), mix(vec3(0.16, 0.32, 0.05), vec3(0.68, 0.52, 0.07), step(0.78, idA)), step(0.52, idA)), crate = step(hA, 0.62).mul(step(ax1, 0.235)), inCrate = crate.mul(step(0.22, fract(hA.div(0.31)))).mul(step(length(fruit), 0.52));
            const small2 = step(hA, idA.mul(0.42).add(0.10)).mul(step(ax1, idA.mul(0.10).add(0.09))).mul(step(0.25, idA)), smallC = mix(mix(vec3(0.60, 0.50, 0.34), vec3(0.09, 0.09, 0.10), step(0.45, idA)), mix(hue.mul(1.5).add(0.06), vec3(0.55, 0.53, 0.48), step(0.85, idA)), step(0.65, idA)).toVar();
            // what stands in the window has a face to it: a panel, a line or two of print, a lid
            const tallA = idA.mul(0.42).add(0.10), widA = idA.mul(0.10).add(0.09), atA = vec2(ax1.div(widA), hA.div(tallA)).toVar(), panelA = step(atA.x, 0.74).mul(step(abs(atA.y.sub(h1(idA.mul(13)).mul(0.24).add(0.42))), h1(idA.mul(15)).mul(0.14).add(0.14)));
            const printA = step(0.5, fract(hA.mul(34))).mul(step(0.35, h2(floor(A.x.mul(70)), floor(hA.mul(34))))).mul(step(atA.x, 0.58));
            smallC.assign(mix(smallC, mix(vec3(0.62, 0.60, 0.54), hue.add(0.10), step(0.6, h1(idA.mul(21)))), panelA)); smallC.mulAssign(oneMinus(printA.mul(panelA).mul(0.6)).mul(oneMinus(smoothstep(0.82, 1.0, atA.x).mul(0.35))).mul(step(0.93, atA.y).mul(0.3).add(0.92)));
            const green = step(0.55, idA).mul(step(0.62, h1(sr.add(61)))); // some keep plants in the window, most do not
            // long leaves that spring from the pot and bend over, each its own length and shade
            const ax2 = fract(A.x.div(pitchA)).sub(0.5).mul(pitchA), leafQ = vec2(ax2.div(0.29), hA.sub(0.24).div(idA.mul(0.5).add(0.45))).toVar(), leafR = length(leafQ).toVar(), leafT = leafQ.x.atan(leafQ.y).mul(oneMinus(leafR.mul(0.30))).mul(5.2).toVar(), leafN = floor(leafT);
            const leafL = h2(leafN, idA.mul(57)).mul(0.45).add(0.55).toVar(), midA = abs(fract(leafT).sub(0.5)).toVar(), frond = step(midA, oneMinus(leafR.div(leafL)).max(0).sqrt().mul(leafR.mul(2.6).min(1)).mul(0.46)).mul(step(leafR, leafL)).mul(green).toVar();
            const potA = step(ax1, hA.mul(0.16).add(0.085)).mul(step(hA, 0.26)).mul(green), leafS = h2(leafN, idA.mul(91)).mul(0.7).add(0.55).mul(leafR.mul(0.7).add(0.45)).mul(oneMinus(step(midA, 0.05).mul(0.25)));
            const show = mix(mix(small2, max(frond, potA), max(eat, lobby)), mix(max(figure, head).mul(step(0.28, h1(idA.mul(5)))), crate, grocer), max(cloth4, grocer)).mul(inA).mul(oneMinus(has.mul(max(shows, oneMinus(eat))))).toVar();
            const showC = mix(mix(smallC, mix(vec3(0.055, 0.115, 0.03).mul(leafS), mix(vec3(0.40, 0.20, 0.11), vec3(0.30, 0.29, 0.27), lobby).mul(oneMinus(ax1.div(0.13).pow(2).mul(0.6))).mul(oneMinus(step(0.235, hA).mul(0.25))), potA), max(eat, lobby)), mix(figC, mix(vec3(0.30, 0.19, 0.10), fruitC, inCrate), grocer), max(cloth4, grocer));
            seen2.assign(mix(seen2, showC.mul(glow(zA)).mul(1.25), show));
            // and the boards all of it stands on
            const downA = riser.sub(yq).div(go.y.min(-1e-3)).toVar(), bedA = step(go.y, -1e-3).mul(step(0, downA)).mul(step(downA, 0.78)).mul(step(downA, tR)).mul(oneMinus(dr)).mul(oneMinus(max(eat, lobby))).mul(oneMinus(show.mul(step(zA, downA)))).toVar();
            const woodA = mix(vec3(0.42, 0.33, 0.23), vec3(0.62, 0.60, 0.55), step(0.45, h1(sr.add(83)))).mul(texture(noiseTexture(), vec2(gq.div(1.9), downA.mul(0.8))).b.mul(0.3).add(0.8)).mul(oneMinus(smoothstep(0.10, 0.0, abs(downA.sub(0.42))).mul(max(small2, crate.mul(grocer))).mul(0.35)));
            seen2.assign(mix(seen2, woodA.mul(glow(downA.max(0))), bedA)); // (seen from under the shop's floor, on a hill, the way down to it is endless and negative)
            // (whatever stands on them is nearer than the boards beyond it)
            const realA = max(tallN.a, lowN.a).toVar(), realC = mix(tallN.rgb, lowN.rgb, lowN.a).toVar();
            seen2.assign(mix(mix(seen2, tallN.rgb.mul(glow(zA)).mul(1.25), tallN.a), lowN.rgb.mul(glow(float(0.17))).mul(1.25), lowN.a));
            // a sheet or two stuck to the glass (on it, a hand behind the face of the wall: laid on the wall, it slid along the glass), and the hours by the door
            const spots = floor(gq.div(1.7)), pr = h2(spots.add(sr.mul(17)), seed.mul(29)).toVar(), pu = fract(gq.div(1.7)).sub(0.5).mul(1.7).sub(pr.sub(0.5).mul(0.7)).toVar(), pv = yq.sub(pr.mul(0.45).add(1.25)).toVar(), big1 = h1(pr.mul(97)).mul(0.65).add(0.42).toVar(), sheet1 = cover(pu, big1.mul(-0.24), big1.mul(0.24), du).mul(cover(pv, big1.mul(-0.34), big1.mul(0.34), dv)).mul(step(pr, 0.13)).mul(oneMinus(lobby)).toVar();
            const tone2 = h1(pr.mul(31)).toVar(), tone3 = h1(pr.mul(53)).toVar(), dyed = mix(mix(vec3(0.42, 0.09, 0.07), vec3(0.10, 0.20, 0.34), step(0.4, tone3)), mix(vec3(0.12, 0.27, 0.19), vec3(0.56, 0.47, 0.28), step(0.85, tone3)), step(0.7, tone3));
            // (white paper more often than not, its picture or its heading at any height: the same yellow one in every window gave it away)
            const sheetC = mix(mix(vec3(0.62, 0.60, 0.55), dyed, step(0.66, tone2)), mix(vec3(0.06, 0.07, 0.10), dyed.mul(0.8).add(0.06), step(tone2, 0.3)), max(step(abs(pv.div(big1).sub(tone3.mul(0.34).sub(0.12))), tone2.mul(0.13).add(0.035)).mul(step(abs(pu.div(big1)), tone3.mul(0.07).add(0.12))), step(0.5, fract(pv.mul(17))).mul(step(0.45, tone3)).mul(step(pv, 0)).mul(step(abs(pu.div(big1)), h1(floor(pv.mul(17)).add(pr.mul(9))).mul(0.12).add(0.05))).mul(0.6)));
            const hours = cover(gq.sub(mid), float(0.60), float(0.80), du).mul(cover(yq, float(1.35), float(1.62), dv)).mul(oneMinus(lobby)).mul(step(h1(sr.add(51)), 0.3)) /* (on every door of a street it was one hand's mark) */, stuck = max(sheet1, hours).mul(g2).mul(oneMinus(openF)).toVar();
            // a few are shut behind a roller by day, more by night
            const wallAt = rowAt(rowId, 3).toVar(), nap = lotNode(si.add(SHUT), float(0), rowId), shut = max(step(rolled, nap).mul(oneMinus(step(0.05, fract(sort)).mul(step(fract(sort), 0.15)))) /* (whom the map knows is open by day: two steel shutters in a blank wall were all the shop there was at the eye. Stratford) */, step(uniform(1 - nights), nap).mul(step(0.5, dark))).mul(oneMinus(lobby)).mul(step(stood.z, length(wallAt.xy.add(wallAt.zw.mul(si.add(0.5).mul(w_))).sub(stood.xy)))) /* (nor any where one arrives) */.toVar(), roll = span.mul(shut).toVar(), rib2 = fract(yg.div(0.085));
            // one to every arm's reach of roller, where writers come by
            const reachT = w_.sub(0.4).div(max(floor(w_.sub(0.4).div(1.9)), 1)).toVar(), nth = floor(sx.sub(0.2).div(reachT)).toVar(), st = h2(nth.add(5), sr.mul(131)).toVar();
            const tagC = vec2(sx.sub(0.2).sub(nth.add(h1(st.add(57)).mul(0.2).add(0.4)).mul(reachT)), yg.sub(h1(st.add(59)).mul(0.45).add(1.1))).toVar(), sizeT = h1(st.add(53)).toVar(), piece = step(0.72, sizeT), tagged = step(written, h1(st.add(61)));
            const patch = oneMinus(length(tagC.div(mix(vec2(0.62, 0.24), vec2(1.0, 0.62), piece)))).toVar(), slant = tagC.x.add(tagC.y.mul(0.35)).toVar();
            // letters: strokes that lean one way, their feet and heads swinging
            const swing = texture(noiseTexture(), vec2(slant.div(mix(float(0.9), float(3.2), piece)).add(st.mul(7)), tagC.y.div(mix(float(2.2), float(7), piece)).add(st))).r.toVar();
            const ink = smoothstep(0.045, 0.020, abs(swing.sub(0.5))).mul(oneMinus(piece)).mul(smoothstep(0.0, 0.12, patch)), letter = floor(tagC.x.add(1.05).div(0.42)).toVar();
            // or a filled piece: five fat letters leaning on one another, outlined, some with an eye in them
            const lr = h2(letter.add(3), st.mul(57)).toVar(), lq = vec2(fract(tagC.x.add(1.05).div(0.42)).sub(0.5).mul(0.42).add(tagC.y.mul(lr.sub(0.5)).mul(0.35)), tagC.y.sub(h1(lr.add(3)).sub(0.5).mul(0.14))).toVar();
            const fat = length(max(abs(lq).sub(vec2(0.085, 0.24)), 0)).sub(float(0.125).add(texture(noiseTexture(), tagC.div(1.7).add(st.mul(9))).g.sub(0.5).mul(0.05))).toVar(), eye = length(vec2(lq.x, lq.y.sub(lr.sub(0.5).mul(0.22))).div(vec2(0.035, 0.085))).sub(1).mul(0.05);
            const cut4 = max(fat, eye.negate().sub(step(0.6, h1(lr.add(9))))).toVar(), inside4 = step(0, letter).mul(step(letter, 4.5)).mul(piece);
            const body4 = smoothstep(0.012, -0.004, cut4).mul(inside4).toVar(), rim4 = body4.mul(smoothstep(-0.040, -0.028, cut4));
            const hueT = h1(st.add(63)), fill4 = mix(mix(vec3(0.60, 0.61, 0.62), vec3(0.62, 0.60, 0.20), step(0.4, hueT)), mix(vec3(0.15, 0.40, 0.50), vec3(0.60, 0.20, 0.32), step(0.8, hueT)), step(0.6, hueT)), paintC = mix(mix(vec3(0.03, 0.03, 0.05), vec3(0.45, 0.05, 0.05), step(0.7, hueT).mul(oneMinus(piece))), fill4, body4.mul(oneMinus(rim4))), painted = max(ink, body4).mul(tagged).toVar();
            // (a shop's window is two panes with air between: four faces, a seventh of the street head-on, where one face alone gives back a twentieth)
            // (how far the picture of the street taken at the eye can be trusted here: not where the eye stands close to this very wall, and there the sky came in for it, like milk)
            const backS = view.sub(n.mul(dot(view, n).mul(2))).toVar(), shareS = paneShare(p, n, yg.max(0), backS).toVar();
            const f = facing.mul(0.86).add(0.14).mul(mix(oneMinus(day.mul(0.62)).mul(0.24), float(1), max(smoothstep(0.12, 0.62, view.y), shareS))).mul(oneMinus(openF)).toVar(); // across the street stand houses, not sky, and by day they are told below
            const board = cover(yg, headY.add(0.08), zone.sub(0.08), dv).mul(cover(sx, mix(float(0.06), pierF.sub(0.3).max(0.06), walledF), w_.sub(mix(float(0.06), pierF.sub(0.3).max(0.06), walledF)), du)).mul(oneMinus(lobby)).mul(oneMinus(nameless)).mul(mix(float(1), smoothstep(110, 150, dist), old)); // (in an old center the board is no longer than its name, trimmings-lay.ts, and there is plain wall beside it. On a wall with openings no wider than the opening, a hand over at each end)
            const body = mix(skinC, mix(skinC, hue, 0.7), board).mul(mix(float(0.85), float(1), grime)).toVar();
            // under the glass: panelled wood, glazed tiles, brick or stone
            const under2 = span.mul(behind).mul(oneMinus(dr)).mul(cover(yq, float(-1), riser, dv)).mul(oneMinus(lobby)).toVar(), sortU = h1(sr.add(37)), pX = abs(fract(sx.div(0.85)).sub(0.5)).mul(0.85), frameU = cover(pX, float(-1), float(0.34), du).mul(cover(yg, float(0.09), riser.sub(0.09), dv));
            const tileU = max(line(abs(fract(sx.div(0.15)).sub(0.5)).sub(0.5).mul(0.15), 0.004, du), line(abs(fract(yg.div(0.075)).sub(0.5)).sub(0.5).mul(0.075), 0.004, dv)), glazed = mix(vec3(0.05, 0.16, 0.11), mix(vec3(0.55, 0.53, 0.47), vec3(0.05, 0.10, 0.20), step(0.7, h1(sr.add(39)))), step(0.35, h1(sr.add(39))));
            const footC = mix(body.mul(mix(float(1), float(0.72), frameU)), mix(glazed.mul(oneMinus(tileU.mul(0.4))), mix(wall.mul(s.tint), trimC, step(0.86, sortU)), step(0.68, sortU)), step(0.42, sortU));
            col.assign(mix(mix(body, body.mul(0.5), span.mul(oneMinus(behind))), vec3(f), g2));
            col.assign(mix(col, footC, under2));
            // bars, and on the door a long handle and a plate at its foot
            const post2 = mix(vec3(0.05), hue, 0.35), grip = mix(cover(dx, float(-0.42), float(0.42), du).mul(cover(yq, float(1.00), float(1.036), dv)), cover(dx, float(0.408), float(0.434), du).mul(cover(yq, float(0.92), float(1.20), dv)), woody).mul(leafIn).toVar(), kick = leaf2.mul(cover(dx, float(-0.45), float(0.45), du)).mul(cover(yq, float(0.05), low2.sub(0.04).min(0.27), dv)).mul(step(0.4, h1(sr.add(43)))).mul(woody);
            // its rails catch the light along their upper edges and lie dark under the glass; a deep one has a sunk panel
            const inX = abs(dx).sub(oneMinus(stile).sub(0.517)), edge2 = max(line(inX.sub(0.004), 0.004, du).mul(cover(yq, low2.sub(0.01), high2.add(0.01), dv)), max(line(yq.sub(low2.sub(0.004)), 0.004, dv), line(yq.sub(high2.add(0.004)), 0.004, dv)).mul(cover(dx, stile.sub(0.49), oneMinus(stile).sub(0.51), du))).toVar();
            const sunk2 = woody.mul(step(0.5, low2)), panel2 = max(line(abs(dx).sub(0.32), 0.006, du).mul(cover(yq, float(0.17), float(0.61), dv)), max(line(yq.sub(0.17), 0.006, dv), line(yq.sub(0.61), 0.006, dv)).mul(cover(dx, float(-0.32), float(0.32), du))).mul(sunk2);
            const leafC = mix(select(h1(sr.add(44)).lessThan(0.55), vec3(0.34, 0.34, 0.33), vec3(0.052, 0.043, 0.036)), hue.mul(0.92).add(0.012), woody).mul(grime.mul(0.22).add(0.84)).mul(smoothstep(-0.1, 0.5, yq).mul(0.25).add(0.75));
            col.assign(mix(col, vec3(0.012), ajar)); col.assign(mix(col, vec3(0.25, 0.24, 0.22).mul(grime.mul(0.4).add(0.75)), sillD));
            col.assign(mix(col, leafC.mul(oneMinus(max(edge2, panel2).mul(0.55))), leaf2));
            const lockD = leaf2.mul(step(length(vec2(dx.sub(0.42), yq.sub(1.30)).mul(1)), 0.017)).mul(woody);
            col.assign(mix(col, post2, span.mul(behind).mul(plate).mul(mull)));
            const boxF = span.mul(openF).mul(step(headY.sub(0.3), yg)).toVar(); // over an open front hangs the roller that shuts it at night
            col.assign(mix(col, mix(vec3(0.30, 0.30, 0.29), hue.add(0.04), step(0.55, h1(sr.add(47)))).mul(fract(yg.div(0.085)).mul(0.35).add(0.55)), boxF));
            const steelD = max(grip, max(kick, lockD)).toVar();
            col.assign(mix(col, mix(vec3(0.55, 0.54, 0.52), vec3(0.46, 0.34, 0.15), woody), steelD));
            const hq = gq.sub(mid).sub(0.70).div(0.10).toVar(), hy = yq.sub(1.35).toVar(), rowH2 = floor(hy.div(0.026)), wordH = h2(rowH2, sr.mul(19)).mul(0.35);
            const saidH = max(step(0.205, hy).mul(step(hy, 0.245)).mul(step(abs(hq), 0.62)), step(0.42, fract(hy.div(0.026))).mul(step(0.02, hy)).mul(step(hy, 0.185)).mul(max(step(-0.82, hq).mul(step(hq, wordH.sub(0.50))), step(0.16, hq).mul(step(hq, 0.80)))));
            col.assign(mix(col, mix(sheetC, mix(vec3(0.60, 0.585, 0.54), mix(vec3(0.05, 0.05, 0.06), mix(vec3(0.42, 0.04, 0.03), mix(vec3(0.04, 0.10, 0.26), vec3(0.05, 0.05, 0.06), step(0.8, h1(sr.add(51)).mul(3.3))), step(0.35, h1(sr.add(51)).mul(3.3))), step(0.2, hy)), saidH.mul(0.8)), hours.mul(oneMinus(sheet1))), stuck));
            rough.assign(mix(mix(mix(float(0.5), float(0.16), under2.mul(step(0.42, sortU)).mul(step(sortU, 0.68))), mix(float(0.04), float(0.95), openF), g2), float(0.32), steelD));
            rough.assign(mix(rough, float(0.7), stuck));
            metal.assign(max(g2.mul(oneMinus(openF)), steelD).mul(oneMinus(stuck)));
            g2.mulAssign(oneMinus(boxF)); metal.mulAssign(oneMinus(boxF));
            emit.assign(seen2.mul(oneMinus(f)).mul(g2).mul(oneMinus(steelD)).mul(oneMinus(stuck)));
            // where the sun comes in through the glass and falls on the goods, the counter and the floor; its light is the wall's own, so what shades the front shades this
            const sunW = vec3(dot(sky.sunDir, T), sky.sunDir.y, dot(sky.sunDir, n)).toVar(), zS = mix(mix(mix(mix(tR, zB, hasB), zA, show), downA, bedA), mix(tallZ, float(0.17), lowN.a), realA).toVar(), inAt = at(zS).add(sunW.xy.mul(zS.div(max(sunW.z, 0.08)))).toVar();
            // (or the sky and the street in the pane, where they are the brighter)
            // (the one or the other for the whole of a rack, by how light things are that far in and not by what is seen: asked of every thread by itself, a checked cloth went with the
            // street in its dark squares and with the shop in its light ones, and was torn to strings as one walked by. What is in the shop has the edges, the street in a pane is soft: so the shop
            // unless the pane is all but a mirror. Jack's MacBook, 2026-12-26)
            const boardsSeen = boardsN.a.mul(oneMinus(hasB)).mul(oneMinus(show)).mul(oneMinus(bedA)).mul(oneMinus(realA));
            // (glass, door and frames stand a hand behind the face of the wall, and what is stuck to them with them: at a step's distance that is a fifth of the way. Told as the wall's own,
            // the hours on a door left torn copies of themselves along its frame)
            pZ.assign(select(g2.mul(oneMinus(steelD)).mul(oneMinus(stuck)).mul(oneMinus(roll)).greaterThan(0.5), lies(select(f.mul(day.mul(0.5).add(0.02)).greaterThan(dot(glow(zS), vec3(0.3, 0.6, 0.1)).mul(oneMinus(f))), float(60), zS.add(deeperB.mul(boardsSeen)).add(0.18)), V), lies(span.mul(oneMinus(max(boxF, max(under2, roll)))).mul(select(behind.greaterThan(0.5), float(0.18), float(0.09))), V)));
            const reached = smoothstep(0.0, 0.05, min(min(inAt.x, inW.sub(inAt.x)), min(inAt.y.sub(mix(riser, float(0.1), dr)), headY.sub(0.1).sub(inAt.y)))).mul(step(0.08, sunW.z)).mul(g2).mul(oneMinus(steelD)).mul(oneMinus(stuck)).mul(oneMinus(shut)).toVar();
            const slantS = mix(mix(mix(abs(sunW.x), float(1).mul(sunW.z), onBack), sunW.y.mul(onFloor), onLevel), mix(sunW.z, sunW.y, bedA.mul(oneMinus(realA))), max(max(max(hasB, show), bedA), realA)).div(max(sunW.z, 0.08)).min(2.5);
            const thingC = mix(mix(mix(mix(back0, floorC, onLevel), mid2, hasB), showC, show), woodA, bedA).toVar();
            thingC.assign(mix(thingC, realC, realA));
            col.assign(mix(col, thingC.mul(slantS).mul(0.8), reached)); metal.mulAssign(oneMinus(reached));
            // and over it all what the glass mirrors: the houses across the street, their shops and windows, cars at the kerb and the road
            const farS = sx.add(V.x.div(V.z).mul(14)).add(sin(yg.mul(2.3).add(sr.mul(40))).mul(0.06)).toVar(), highS = yg.add(view.y.div(max(length(view.xz), 0.05)).mul(13)).toVar(), wideS = max(fwidth(farS), fwidth(highS)).toVar();
            const houseS = h1(floor(farS.div(7.4)).add(seed.mul(53))).toVar(), litS = step(0, dot(sky.sunDir, n).negate()).mul(smoothstep(3.5, 6.5, highS.add(sin(farS.mul(0.9)).mul(1.2)))).mul(1.4).add(0.8);
            const paneS = step(abs(fract(farS.div(2.15)).sub(0.5)), 0.23).mul(step(abs(fract(highS.sub(3.9).div(3.2)).sub(0.52)), 0.29)), wallS2 = mix(mix(vec3(0.24, 0.12, 0.08), vec3(0.34, 0.27, 0.18), step(0.45, houseS)), vec3(0.42, 0.40, 0.36), step(0.78, houseS)).mul(litS);
            const upS = mix(mix(wallS2, vec3(0.05, 0.055, 0.06), paneS), wallS2.mul(0.73), smoothstep(0.5, 1.8, wideS)), lowS = mix(vec3(0.05, 0.055, 0.06), mix(vec3(0.24, 0.10, 0.07), vec3(0.32, 0.31, 0.27), step(0.5, houseS)), step(2.7, highS));
            const carS = farS.div(5.7).add(h1(seed.add(3))), carN = floor(carS), carX = fract(carS).sub(0.5).mul(5.7).toVar(), carT = select(abs(carX.add(0.2)).lessThan(1.35), float(1.42), float(0.92)), isCar = step(abs(carX), 2.15).mul(step(0.22, highS)).mul(step(highS, carT)).mul(step(0.25, h1(carN.add(seed.mul(19)))));
            const carC = mix(mix(vec3(0.05, 0.055, 0.065), vec3(0.42, 0.42, 0.41), step(0.5, h1(carN.mul(7.3)))), vec3(0.22, 0.04, 0.03), step(0.82, h1(carN.mul(7.3)))), streetS = mix(vec3(0.10, 0.10, 0.10), mix(lowS, upS, step(3.5, highS)), step(0, highS));
            const madeUp = mix(streetS, mix(carC, vec3(0.04, 0.045, 0.05), step(0.95, highS)), isCar).mul(oneMinus(smoothstep(11, 19, highS))).mul(day).mul(oneMinus(shareS));
            // (near the eye the map in lamplight.ts knows which fronts across the way the sun is on, and their colors)
            const real1 = mirrored(p, backS, n, yg).toVar(), bays = mix(mix(float(1), float(0.10), paneS), float(0.78), smoothstep(0.5, 1.8, wideS)), known1 = real1.w.mul(day);
            emit.addAssign(mix(madeUp, real1.rgb.mul(bays).mul(oneMinus(shareS)) /* (near the eye the probe mirrors them already: twice was milk) */, known1).mul(facing.mul(0.9).add(0.13)).mul(g2).mul(oneMinus(openF)).mul(oneMinus(steelD)).mul(oneMinus(stuck)));
            // no roller is wider than one person can pull: a broad front shuts with several, side by side between posts
            const rollW = w_.sub(0.4).div(max(floor(w_.sub(0.4).div(3.4).add(0.6)), 1)).toVar(), toPost = abs(abs(fract(sx.sub(0.2).div(rollW)).sub(0.5)).sub(0.5)).mul(rollW).toVar(), postR = smoothstep(0.055, 0.045, toPost), besideR = smoothstep(0.10, 0.05, toPost).mul(oneMinus(postR));
            const steel2 = mix(mix(vec3(0.30, 0.30, 0.29), hue.add(0.04), step(0.55, h1(sr.add(47)))).mul(grime.mul(0.5).add(0.68)), paintC, painted.mul(0.94)).mul(rib2.mul(0.35).add(0.72)).mul(smoothstep(-0.15, 0.9, yg.add(grime.mul(0.5))).mul(0.4).add(0.6)).mul(oneMinus(besideR.mul(0.45))).toVar();
            steel2.assign(mix(steel2, vec3(0.36, 0.36, 0.35), postR));
            col.assign(mix(col, steel2, roll)); rough.assign(mix(rough, float(0.55), roll)); metal.mulAssign(oneMinus(roll)); emit.mulAssign(oneMinus(roll));
            N0.assign(normalize(n.add(vec3(0, 1, 0).mul(rib2.sub(0.5)).mul(roll).mul(near).mul(0.7))));
            sunny.assign(oneMinus(span.mul(0.45)));
            ao.assign(smoothstep(headY.add(0.4), headY.sub(1.4), yg).mul(0.25).add(0.72));
            N0.assign(normalize(mix(N0, vec3(0, 1, 0), roll.mul(near).mul(sin(rib2.mul(6.283)).mul(0.18)))));
            // what is no shop among the shops of an old street: the house's own door or a gate for carts, in a frame of stone, and a window with bars or shut
            // boards beside it (a draft says so by a half over the trade's number: shops.ts NO_SHOP)
            const homely = step(0.4, fract(sort)).mul(oneMinus(lobby)).toVar();
            If(homely.greaterThan(0.5), () => {
              pZ.assign(1);
              const two = step(3.2, w_).toVar(), own = (k: number): N => lotNode(si.add(HOME), float(k), rowId) /* (whole numbers: trimmings-lay.ts frames the same door and window in relief) */, gate = step(0.66, own(61)).mul(two).toVar(), half = mix(float(0.52), float(1.02), gate).toVar(), side = step(own(62), 0.5), at = mix(w_.mul(0.5), mix(w_.mul(0.3), w_.mul(0.7), side), two).toVar();
              const inward = vec2(V.x, V.y).div(V.z).mul(0.12).toVar(), dx = sx.sub(at).toVar(), dp = dx.add(inward.x.clamp(half.mul(-0.6), half.mul(0.6))).toVar(), yp = yg.add(inward.y).toVar(), high = min(mix(float(2.2), float(2.85), gate), zone.sub(0.3)).toVar(), over = (x: N): N => high.sub(x.mul(x).mul(gate).mul(0.42));
              const hole = line(dx, half, du).mul(cover(yg, float(-1), over(dx), dv)).toVar(), casing = line(dx, half.add(0.15), du).mul(cover(yg, float(-1), over(dx).add(0.16), dv)).toVar(), leaf = line(dp, half, du).mul(cover(yp, float(-1), over(dp), dv)).toVar();
              const wood = mix(accent, vec3(0.115, 0.058, 0.028), step(0.45, h1(sr.add(64)))).toVar(), px = abs(abs(dp).sub(half.mul(mix(float(0), float(0.5), gate)))).toVar(), panelW = half.mul(mix(float(0.74), float(0.36), gate)), row1 = abs(fract(yp.sub(0.12).div(0.68)).sub(0.5)).mul(0.68).toVar();
              const panel = cover(px, float(-1), panelW, du).mul(cover(row1, float(-1), float(0.27), dv)).toVar(), rim = panel.mul(oneMinus(cover(px, float(-1), panelW.sub(0.025), du).mul(cover(row1, float(-1), float(0.245), dv)))).toVar(), slit = max(line(dp, 0.008, du).mul(gate), oneMinus(leaf));
              // the window
              const wx = sx.sub(w_.sub(at)).toVar(), wp = wx.add(inward.x).toVar(), pane = line(wx, float(0.46), du).mul(cover(yg, float(1.05), float(2.3), dv)).mul(two).toVar(), sillS = line(wx, float(0.58), du).mul(cover(yg, float(0.95), float(2.42), dv)).mul(two).toVar();
              const boarded = step(0.66, own(63)).toVar(), slat = smoothstep(0.2, 0.8, abs(fract(yp.div(0.062)).sub(0.5)).mul(2)), back = line(wp, float(0.42), du).mul(cover(yp, float(1.1), float(2.25), dv)).mul(oneMinus(line(wp, 0.02, du))).mul(oneMinus(line(yp.sub(1.72), 0.015, dv))).toVar();
              const bars = max(line(abs(fract(wx.div(0.125)).sub(0.5)).sub(0.5).mul(0.125), 0.0085, du), line(abs(fract(yg.sub(1.05).div(0.42)).sub(0.5)).sub(0.5).mul(0.42), 0.012, dv)).toVar();
              const lit3 = mix(mix(sash, vec3(0.022, 0.026, 0.03), back), mix(wood, sash, 0.5).mul(mix(float(0.62), float(1.06), slat)), boarded), glass3 = pane.mul(back).mul(oneMinus(boarded)).toVar(), barred = pane.mul(bars).mul(oneMinus(boarded)).toVar();
              const stone3 = mix(trimC, wall, 0.25).mul(mix(float(0.86), float(1.04), grime));
              const plain3 = step(abs(f0.w.sub(18)), 0.5).max(step(abs(f0.w.sub(19)), 0.5).mul(smoothstep(0.30, 0.52, dot(wall, vec3(0.21, 0.72, 0.07)))).mul(0.8)).toVar(); // (plaster is one coat over the whole house: by the pattern of its grain this one stretch stood speckled among smooth ones. Quito)
              col.assign(mix(skinC.mul(mix(float(0.88), float(1.04), grime)), wall.mul(mix(float(0.95), float(1.02), grime)), plain3));
              // (one coat over a whole wall is a sheet of paper to whoever stands before it: rain runs from the sill, hands have mended it, and its foot is splashed or painted. Cuenca)
              const mended = texture(noiseTexture(), vec2(u.div(5.3).add(seed.mul(3)), yg.div(4.1))).r, wet = texture(noiseTexture(), vec2(u.div(0.9).add(seed), yg.div(9))).g, under3 = line(wx, float(0.5), du).mul(two).mul(cover(yg, float(0.1), float(0.95), dv));
              col.mulAssign(mix(float(0.90), float(1.03), smoothstep(0.35, 0.62, mended)).mul(oneMinus(wet.mul(under3).mul(0.16))));
              col.assign(mix(col, shoeC, footO));
              col.assign(mix(col, stone3, max(casing, sillS)));
              col.assign(mix(col, mix(wood.mul(mix(float(0.86), float(1.05), panel)).mul(oneMinus(rim.mul(0.45))), mix(stone3.mul(0.5), vec3(0.012), leaf), slit), hole)); // (past the leaf one sees the side of the opening, in the shade)
              col.assign(mix(col, lit3, pane)); col.assign(mix(col, vec3(0.018, 0.018, 0.02), barred));
              rough.assign(mix(mix(float(0.92), float(0.6), max(hole, pane)), float(0.09), glass3.mul(oneMinus(barred)))); metal.assign(0); emit.assign(vec3(0)); sunny.assign(oneMinus(max(hole, pane).mul(0.5)));
              N0.assign(normalize(n.add(vec3(0, 1, 0).mul(slat.sub(0.5)).mul(pane).mul(boarded).mul(near).mul(0.5))));
              ao.assign(mix(float(1), float(0.7), max(hole.mul(oneMinus(leaf)), pane.mul(0.3))).mul(smoothstep(-0.1, 0.5, yg).mul(0.15).add(0.85)));
            });
          });
        });
      });
      // (a wall with no window has no floors told: its house's ground floor and the usual height of the next, and always its gable. In Zermatt a white one stood up between two roofs)
      If(kind.equal(3), () => {
        const f7 = rec(7).toVar();
        If(f7.y.greaterThan(1.5), () => boarded(step(min(f8.x.add(f7.w).add(f7.y.sub(2).mul(2.55)), f8.y.sub(2.2)).sub(0.25), p.y)));
      });
      const young0 = oneMinus(step(0.1, rec(12).x)).toVar();
      // a house on a slope stands on a foot of rough stone, up to its lowest floor; only what has walls of stone all the way down goes without
      const foot1 = footAt.sub(p.y).add(texture(noiseTexture(), vec2(u.div(3.1).add(seed), 0.37)).r.mul(young0.mul(-0.10).add(0.10))).toVar();
      If(foot1.greaterThan(0).and(f8.x.sub(f8.z).greaterThan(1.3)).and(f3b.lessThan(0.5).or(f3b.greaterThan(2.5))), () => {
        const in2 = smoothstep(0, 0.03, foot1).mul(max(laid.oneMinus(), step(abs(f0.w.sub(18)), 0.5))).toVar(), q2 = sampleLayer(L, skinAt.div(2.6), int(24));
        const age2 = texture(noiseTexture(), vec2(u.div(6.7).add(seed), p.y.div(5.1))).r, tint2 = vec3(q2.tint).toVar(), way2 = n.add(T.mul(q2.relief.x.mul(near))).sub(vec3(0, 1, 0).mul(q2.relief.y.mul(near))).toVar(), open2 = float(1).toVar(), lit2 = float(1).toVar();
        const held2 = lent?.footing ? lent.at(lent.footing) : -1;
        if (lent && held2 >= 0) If(in2.greaterThan(0.01), () => { // field stones as they were photographed
          const of = (v: number[]): N => float(v[held2]), sun = sky.sunDir, great2 = mix(float(1), float(2.6), step(7, f8.x.sub(f8.z))); // (a Japanese castle's keep stands on stones a metre across)
          const r2 = facing(lent, { layer: float(held2 + 1 + 0.9 * 0.95), metres: of(lent.metres).mul(great2), depth: of(lent.depth).mul(great2), level: of(lent.level), grit: float(0), gritMetres: float(1) }, skinAt, vec3(dot(sun, T), sun.y, dot(sun, n)));
          tint2.assign(r2.tint); open2.assign(r2.open); lit2.assign(r2.lit);
          way2.assign(n.sub(T.mul(r2.slope.x).add(vec3(0, 1, 0).mul(r2.slope.y)).mul(oneMinus(young1)))); open2.assign(mix(open2, float(1), young1)); lit2.assign(mix(lit2, float(1), young1));
        });
        const stone2 = mix(mix(vec3(0.33, 0.30, 0.255), vec3(0.24, 0.225, 0.20), h1(seed.add(12))).mul(held2 >= 0 ? tint2 : mix(vec3(1), tint2, near.mul(0.95).add(0.05))), vec3(0), young1).mul(age2.mul(0.5).add(0.70)).add(col.mul(mix(vec3(0.56), vec3(0.34, 0.335, 0.325).div(max(wall, vec3(0.05))).min(1), step(0.55, h1(seed.add(12))))).mul(age2.mul(0.3).add(0.85)).mul(young1)); // (a new house stands on what its walls are of, painted darker or left as gray render)
        col.assign(mix(col, stone2, in2)); rough.assign(mix(rough, float(0.94), in2)); metal.mulAssign(oneMinus(in2)); emit.mulAssign(oneMinus(in2));
        N0.assign(normalize(mix(N0, way2, in2.mul(oneMinus(young1)))));
        ao.mulAssign(mix(float(1), open2, in2)); sunny.mulAssign(mix(float(1), lit2, in2));
        ao.mulAssign(mix(float(1), smoothstep(0, 0.25, foot1).mul(0.35).add(0.65), in2.mul(smoothstep(0.3, 0.0, foot1))));
      });
    }).Else(() => { // ------------------------------------------------------------ roofs, trim, ironwork, timber
      const f1 = rec(1).toVar(), roof = f1.rgb;
      const pitched = step(0.5, kind).mul(step(kind, 1.5)).toVar(), flat = step(1.5, kind).mul(step(kind, 2.5)).toVar();
      const tr = step(3.5, kind).mul(step(kind, 4.5)), iron = step(4.5, kind).mul(step(kind, 5.5)).toVar(), acc = step(5.5, kind).mul(step(kind, 6.5)), wood = step(6.5, kind).mul(step(kind, 7.5)).toVar();
      const lay = select(pitched.greaterThan(0.5), f1.w, select(wood.greaterThan(0.5), float(15), float(14)));
      const s = sampleLayer(L, select(pitched.greaterThan(0.5), wallA.xy.div(vec2(1.7, 2.2)), select(wood.greaterThan(0.5), vec2(p.y, dot(p, T)).div(1.6), p.xz.div(5))), int(lay.add(0.5)));
      const laid = lent ? step(0.5, rec(15).z).mul(max(pitched, flat)).toVar() : float(0);
      const amt = laid.oneMinus().mul(near).mul(select(pitched.add(wood).greaterThan(0.5), float(0.95), select(flat.greaterThan(0.5), float(0.6), float(0.15)))).toVar();
      const tone = texture(noiseTexture(), p.xz.div(17)).r.mul(0.35).add(0.82);
      const ofWall = step(389.9, wallA.x).mul(step(wallA.x, 390.1)).mul(step(wallA.y, 0.02)).add(step(390.9, wallA.x).mul(step(wallA.x, 391.1)).mul(step(wallA.y, 0.02)).mul(0.5)).add(step(599.9, wallA.x).mul(step(0.5, wallA.y))).mul(tr).toVar(); // mouldings of the wall's own stone, or half of it (buildings.OWN)
      const base = mix(mix(roof, mix(mix(trimC, wall, ofWall), f13.rgb, topped), tr), mix(mix(vec3(0.045, 0.047, 0.05), rec(4).rgb.mul(1.3).add(0.01), acc), mix(mix(vec3(0.17, 0.10, 0.055), vec3(0.24, 0.225, 0.20), clamp(rec(12).w, 0, 1)), vec3(0.33, 0.19, 0.085), clamp(rec(12).w.sub(1), 0, 1)), wood), max(iron, max(acc, wood)));
      // the glazed yellow of an emperor's palace, which no clay comes near: glass keeps its colour, sheds soot and shines
      const glaze = smoothstep(4.5, 8, roof.g.div(roof.b.max(0.004))).mul(pitched).mul(step(abs(f1.w.sub(20)), 0.5)).toVar();
      col.assign(base.mul(tone).mul(mix(vec3(1), s.tint, amt.mul(glaze.mul(-0.9).add(1)))));
      // the timbers of a carpenter's frame (draft/houses-fronts.ts, `timbers`): each of its own tone, rubbed and weathered along its length
      const beam1 = tr.mul(step(699.9, wallA.x)).mul(step(wallA.x, 800.1)).mul(step(wallA.y, 0.25)).toVar(), worn1 = texture(noiseTexture(), vec2(dot(p, T).add(wallA.x), p.y).div(vec2(1.1, 1.3))).r.mul(0.5).add(texture(noiseTexture(), vec2(dot(p, T), p.y.add(wallA.x)).div(0.31)).g.mul(near).mul(0.5));
      col.mulAssign(mix(vec3(1), mix(vec3(0.62, 0.62, 0.64), vec3(1.55, 1.46, 1.38), wallA.x.sub(700).div(100).mul(0.62).add(worn1.sub(0.3).mul(0.75)).clamp(0, 1)), beam1));
      // a small column beside a door, of gray marble with its streaks running round and down it (ornament.column, `marble`)
      const marble = tr.mul(step(399.9, wallA.x)).mul(step(wallA.x, 599.9)).mul(step(299.9, wallA.y)).toVar();
      If(marble.greaterThan(0.5), () => {
        const w1 = texture(noiseTexture(), vec2(wallA.x.div(3.1), p.y.div(4.3))).rg, lie1 = wallA.x.div(1.9).add(p.y.mul(0.22)).add(w1.x.mul(0.16)); // broad soft clouds, and thin veins that all run one way
        const cloud1 = texture(noiseTexture(), vec2(lie1.mul(0.6), p.y.div(9))).b, vein1 = texture(noiseTexture(), vec2(lie1.mul(1.3), p.y.div(11).add(w1.y.mul(0.10)))).r, thin1 = smoothstep(0.045, 0.0, abs(vein1.sub(0.5))).mul(smoothstep(0.35, 0.75, cloud1).mul(0.75).add(0.25));
        col.assign(mix(mix(vec3(0.33, 0.33, 0.335), vec3(0.53, 0.52, 0.495), smoothstep(0.30, 0.66, cloud1)), vec3(0.20, 0.20, 0.21), thin1.mul(0.75)));
      });
      // the cornice of an old house is pressed iron: soot in its folds, and rust where the paint has let go
      const iron1 = topped.mul(tr).mul(step(0.155, rec(12).x)).toVar(), at1 = vec2(p.x.add(p.z), p.y).toVar();
      const white1 = smoothstep(0.12, 0.5, col.g).toVar(); // (pale paint is laid on thicker and oftener than black, and shows every streak)
      const gone1 = texture(noiseTexture(), at1.div(vec2(2.3, 1.7)).add(seed.mul(3))).r.mul(0.6).add(texture(noiseTexture(), at1.div(vec2(0.37, 1.1)).add(seed)).g.mul(0.4)), wet1 = texture(noiseTexture(), at1.div(vec2(1.3, 6)).add(seed.mul(7))).b;
      col.mulAssign(mix(vec3(1), mix(mix(vec3(0.62, 0.58, 0.54), vec3(0.86, 0.85, 0.83), white1), vec3(1.08, 1.04, 1.0), smoothstep(0.25, 0.75, wet1)), iron1));
      col.assign(mix(col, mix(vec3(0.050, 0.024, 0.013), vec3(0.13, 0.062, 0.026), smoothstep(0.68, 0.80, gone1)), smoothstep(0.62, 0.86, gone1).mul(iron1).mul(wet1.mul(-0.6).add(0.75).clamp(0, 1)).mul(mix(float(0.30), float(0.05), white1))));
      // a pitched roof ages in its own way: rows of tiles from different kilns, soot washed down the fall, lichen on the damp side
      const shone = float(0).toVar(); // how much of a roof's tiles is glass
      const round = vec3(0).toVar(); // the lie of round tiles: across the fall, down it, and how plainly it is seen
      If(pitched.greaterThan(0.5), () => {
        const clay = smoothstep(1.3, 2.2, roof.r.div(roof.b.max(0.01))).mul(glaze.oneMinus()), tiled = step(abs(f1.w.sub(20)), 0.5).mul(laid.oneMinus()), broad1 = mix(float(0.235), float(0.32), glaze).toVar(), tu = wallA.x.div(broad1).toVar(), row1 = floor(tu), tv = wallA.y.div(0.37).add(h1(row1.add(seed.mul(53))).mul(glaze.oneMinus().mul(0.21).add(0.01))).toVar(); // (a palace's are broader, and their ends lie in one line)
        const seen1 = smoothstep(0.9, 0.3, max(fwidth(wallA.x).div(broad1), fwidth(wallA.y).div(0.37).mul(mix(float(1), float(0.3), glaze)))).toVar(), lapSeen1 = mix(float(1), smoothstep(0.7, 0.25, fwidth(wallA.y).div(0.37)), glaze).toVar(), own2 = h2(row1, floor(tv).add(floor(seed.mul(37))));
        // rows of them running down the roof, each lapped over the next one below, with a dark channel between the rows
        const a1 = fract(tu).sub(0.5), lap1 = fract(tv), hump = smoothstep(0.5, 0.2, abs(a1)), under = smoothstep(0.0, 0.16, lap1);
        round.assign(vec3(sin(a1.mul(6.2832)).mul(0.85), lap1.sub(0.5).mul(0.12), tiled.mul(seen1)));
        col.assign(mix(col, base.mul(tone).mul(mix(float(0.80), mix(hump.mul(0.62).add(0.38), hump.mul(0.62).add(0.42), glaze).mul(mix(float(0.92), under.mul(mix(float(0.42), float(0.12), glaze)).add(mix(float(0.58), float(0.88), glaze)), lapSeen1)), seen1)), tiled)); // (glazed ones lie close: one sees ribs, not grains of corn)
        const wash = texture(noiseTexture(), vec2(wallA.x.div(5.1), wallA.y.div(31)).add(seed)).r, sheet = step(abs(f1.w.sub(22)), 0.5).toVar(), blot = texture(noiseTexture(), wallA.xy.div(mix(vec2(7.3, 9.1), vec2(1.3, 7.5), sheet)).add(seed.mul(5))).g, spot = texture(noiseTexture(), wallA.xy.div(1.9).add(seed.mul(9))).b;
        col.mulAssign(mix(float(1), mix(float(0.66), float(1.28), own2), seen1.mul(0.8).mul(clay)));
        const dull = glaze.mul(-0.65).add(1); // (how much of the soot stays)
        col.mulAssign(oneMinus(smoothstep(0.42, 0.85, wash).mul(0.42).mul(dull))).mulAssign(oneMinus(smoothstep(0.55, 0.9, blot).mul(0.30).mul(dull)));
        col.assign(mix(col, vec3(1.06, 0.98, 0.84).mul(dot(col, vec3(0.30, 0.59, 0.11))), glaze.mul(0.30))); // a skin of dust on the glaze
        // glazed tiles laid in figures, as over Vienna's cathedral (zigzags) and in Burgundy and Budapest (lozenges): landmarks.glazed
        const told2 = f1.w.sub(21).toVar(), figured = step(0.15, told2).mul(step(told2, 0.49)).mul(step(0.35, n.y)).toVar();
        If(figured.greaterThan(0.5), () => {
          const down2 = p.y.div(oneMinus(n.y.mul(n.y)).max(0.05).sqrt()).negate(), at2 = vec2(floor(dot(p, T).div(0.21)).add(0.5).mul(0.21), floor(down2.div(0.2)).add(0.5).mul(0.2)).toVar();
          const own3 = h2(floor(dot(p, T).div(0.21)), floor(down2.div(0.2))), black2 = vec3(0.022, 0.020, 0.018), gold2 = vec3(0.47, 0.30, 0.055), white2 = vec3(0.60, 0.56, 0.45), green2 = vec3(0.050, 0.125, 0.060), rust2 = vec3(0.20, 0.052, 0.024);
          const step2 = floor(fract(at2.y.add(abs(fract(at2.x.div(7.56)).sub(0.5)).mul(15.0)).div(12.6)).mul(14)).toVar(); // fourteen narrow bands to a zigzag, steep ones, more white than anything
          const is2 = (a: number, b = a) => step(float(a - 0.5), step2).mul(step(step2, b + 0.5));
          const zig = black2.mul(is2(0, 1).add(is2(5)).add(is2(8, 9))).add(white2.mul(is2(2, 4).add(is2(10, 11)).add(is2(13)))).add(green2.mul(is2(6, 7))).add(gold2.mul(is2(12)));
          const q2 = vec2(at2.x.div(3.4).add(at2.y.div(5)), at2.x.div(3.4).sub(at2.y.div(5))).toVar(), in2 = abs(fract(q2).sub(0.5)).toVar(), rim2 = max(in2.x, in2.y).toVar(), odd2 = mod(floor(q2.x).add(floor(q2.y)), 2).abs();
          const loz = mix(mix(mix(gold2, mix(rust2, green2, step(0.5, odd2)), step(0.10, rim2)), black2, step(0.36, rim2)), gold2, step(0.42, rim2));
          const fig2 = mix(zig, loz, step(0.32, told2)), much2 = mix(float(0.86), float(0.70), smoothstep(0.45, 0.85, wash)); // (rain, soot and lost glaze)
          col.assign(mix(col, fig2.mul(mix(float(1), own3.mul(0.6).add(0.7), seen1)).mul(tone), much2));
          shone.assign(0.75);
        });
        const lichen = smoothstep(0.58, 0.78, spot.mul(0.55).add(blot.mul(0.45))).mul(h1(seed.add(73))).mul(clay).mul(0.55);
        col.assign(mix(col, vec3(0.20, 0.19, 0.13), lichen));
        // copper: what the rain has washed green, with the brown of the sheet left in long runs down the fall, never in blots
        const copper = smoothstep(1.03, 1.16, roof.g.div(roof.r.max(0.004))).mul(sheet), runs = texture(noiseTexture(), vec2(wallA.x.div(0.8), wallA.y.div(5.5)).add(seed.mul(11))).b.mul(0.7).add(wash.mul(0.3));
        col.assign(mix(col, vec3(0.13, 0.115, 0.09), smoothstep(0.52, 0.72, runs).mul(copper).mul(0.45)));
      });
      // a flat roof: rolls of felt, silver paint, gravel, white sheet, tiles, bare screed, paint, limewash or stonecrop, by kind
      const cover0 = rec(12).z.toVar(), rx = wallA.x.toVar(), ry = wallA.y.toVar(), wet = float(0).toVar(), rolled = vec3(0, 1, 0).toVar(), shine = float(0.9).toVar();
      If(flat.greaterThan(0.5).and(cover0.greaterThan(0.5)), () => {
        const is = (k: number): N => step(abs(cover0.sub(k)), 0.5), wx = fwidth(rx).max(1e-3).toVar(), wy = fwidth(ry).max(1e-3).toVar(), felt = is(1), silver = is(2), gravel = is(3), sheet = is(4), tiles = is(5), screed = is(6), paint = is(7), lime = is(8), sedum = is(9);
        const big = texture(noiseTexture(), p.xz.div(23).add(seed.mul(3))).rg, mid3 = texture(noiseTexture(), p.xz.div(6.3).add(seed)).rg, fine = texture(noiseTexture(), p.xz.div(1.7)).rgb;
        const tint = vec3(1).toVar(), joints = (x: N, each: number, h: number, w: N): N => line(abs(fract(x.div(each)).sub(0.5)).sub(0.5).mul(each), h, w);
        // rolls a metre wide, lapped, each its own age; ends staggered
        const strips = max(felt, silver), wide = select(sheet.greaterThan(0.5), float(1.9), float(0.98)), si2 = floor(ry.div(wide)), so = h1(si2.add(seed.mul(61))), lap = line(abs(fract(ry.div(wide)).sub(0.5)).sub(0.5).mul(wide), 0.028, wy), end = line(abs(fract(rx.div(9.5).add(so)).sub(0.5)).sub(0.5).mul(9.5), 0.03, wx);
        tint.mulAssign(mix(float(1), so.mul(0.24).add(0.88), strips.add(sheet.mul(0.35))));
        tint.mulAssign(mix(vec3(1), vec3(0.55), max(lap, end).mul(felt)).mul(mix(float(1), float(0.62), max(lap, end).mul(silver))).mul(mix(float(1), float(1.12), lap.mul(sheet))));
        // silver paint wears off and the tar shows through; so does screed through paint
        tint.mulAssign(mix(vec3(1), vec3(0.30, 0.29, 0.28), silver.mul(smoothstep(0.52, 0.95, mid3.y.mul(0.4).add(fine.y.mul(0.35)).add(big.y.mul(0.25))).mul(0.85))));
        tint.assign(mix(tint, mix(vec3(0.30, 0.28, 0.25), roof, 0.45).div(max(roof, vec3(0.02))), paint.mul(smoothstep(0.50, 0.95, mid3.y.mul(0.35).add(fine.y.mul(0.35)).add(big.y.mul(0.3)))).mul(0.75)));
        // patches, newer or darker than the rest, in the corners of a loose grid
        const cx = floor(rx.div(4.3)), cy = floor(ry.div(3.7)), pick1 = h2(cx.add(seed.mul(83)), cy), px1 = fract(rx.div(4.3)).mul(4.3).sub(h1(pick1.add(1)).mul(1.8).add(1)), py1 = fract(ry.div(3.7)).mul(3.7).sub(h1(pick1.add(2)).mul(1.4).add(0.9));
        const hx = h1(pick1.add(3)).mul(0.8).add(0.25), hy = h1(pick1.add(4)).mul(0.5).add(0.2), patch = cover(px1, hx.negate(), hx, wx).mul(cover(py1, hy.negate(), hy, wy)).mul(step(0.80, pick1)).mul(max(max(strips, screed), max(sheet, paint).mul(0.6)));
        tint.mulAssign(mix(vec3(1), mix(vec3(0.42), vec3(1.35), step(0.93, pick1)), patch));
        // tiles, and cracks in what is poured
        const grout = max(joints(rx, 0.33, 0.007, wx), joints(ry, 0.33, 0.007, wy)), own = h2(floor(rx.div(0.33)), floor(ry.div(0.33)));
        tint.mulAssign(mix(vec3(1), vec3(own.mul(0.34).add(0.83)).mul(oneMinus(grout.mul(0.45))), tiles));
        const bays2 = max(joints(rx, 4.2, 0.012, wx), joints(ry, 4.2, 0.012, wy)), crack = smoothstep(0.045, 0.0, abs(big.y.sub(0.5)).add(fine.r.sub(0.5).mul(0.08))).mul(smoothstep(0.12, 0.02, wx));
        tint.mulAssign(oneMinus(max(bays2, crack.mul(0.8)).mul(max(screed, lime.mul(0.4))).mul(0.5)));
        const stones2 = sampleLayer(L, p.xz.div(0.33), int(7));
        tint.mulAssign(mix(vec3(1), mix(vec3(1), stones2.tint, smoothstep(34, 6, dist).mul(laid.oneMinus())).mul(big.x.mul(0.24).add(mid3.y.mul(0.10)).add(fine.y.mul(0.08)).add(0.79)), gravel));
        // slabs are laid across the gravel where those who look after the machines walk
        const across2 = (x: N, each: number, k: number): N => x.div(each).add(h1(seed.add(k))).fract().sub(0.5).abs().mul(each), path2 = max(cover(across2(ry, 14.7, 71), float(-1), float(0.60), wy), cover(across2(rx, 23.1, 79), float(-1), float(0.60), wx)).mul(gravel).toVar();
        const slab2 = max(joints(rx, 0.60, 0.012, wx), joints(ry, 0.60, 0.012, wy)), ownS = h2(floor(rx.div(0.60)), floor(ry.div(0.60)));
        tint.assign(mix(tint, vec3(0.34, 0.33, 0.31).mul(ownS.mul(0.24).add(0.88)).mul(oneMinus(slab2.mul(0.5))).div(max(roof, vec3(0.02))), path2));
        // stonecrop in low cushions: green, gone yellow in flower, red where it is dry, thin over its gravel here and there
        const cushion = fine.y.mul(0.5).add(mid3.x.mul(0.5)).toVar(), crop = mix(mix(vec3(0.085, 0.115, 0.032), vec3(0.20, 0.18, 0.055), smoothstep(0.42, 0.66, mid3.y)), vec3(0.17, 0.075, 0.045), smoothstep(0.52, 0.74, big.x)).mul(cushion.mul(0.9).add(0.55));
        tint.assign(mix(tint, mix(crop, vec3(0.19, 0.17, 0.145), smoothstep(0.60, 0.72, fine.r.mul(0.6).add(big.y.mul(0.4)))).div(max(roof, vec3(0.02))), sedum));
        // rain stands in the hollows, dries, and leaves rings of dirt
        const pond = big.x.mul(0.72).add(mid3.x.mul(0.28)), stain1 = smoothstep(0.60, 0.68, pond).toVar(), ring1 = smoothstep(0.03, 0.0, abs(pond.sub(0.605))).toVar();
        tint.mulAssign(oneMinus(stain1.mul(mix(float(0.20), float(0.09), gravel)))).mulAssign(oneMinus(ring1.mul(0.22).mul(oneMinus(gravel)))).mulAssign(mid3.y.mul(0.22).add(0.88));
        wet.assign(smoothstep(0.76, 0.80, pond).mul(oneMinus(max(gravel, sedum))).mul(0.8));
        tint.mulAssign(oneMinus(wet.mul(0.45)));
        col.assign(roof.mul(tint).mul(mix(vec3(1), s.tint, amt.mul(0.6))));
        shine.assign(mix(mix(float(0.92), float(0.6), max(silver, sheet.mul(0.7)).add(paint.mul(0.5))), float(0.12), wet));
        const r2 = mix(vec2(0), stones2.relief.xy, gravel.mul(oneMinus(path2)).mul(smoothstep(30, 5, dist)).mul(laid.oneMinus()));
        rolled.assign(normalize(vec3(r2.x, 1, r2.y)));
      }).Else(() => { col.mulAssign(mix(float(1), smoothstep(0.25, 0.75, texture(noiseTexture(), p.xz.div(9).add(seed)).g).mul(0.35).add(0.72), flat)); });
      col.mulAssign(mix(float(1), grime.mul(0.3).add(0.82), tr));
      rough.assign(mix(float(0.86), s.relief.z, amt)); rough.assign(mix(rough, float(0.22), marble)); rough.assign(mix(rough, float(0.34), glaze)); rough.assign(mix(rough, float(0.36), shone)); // (polished, and without a pore)
      const along = normalize(mix(vec3(1, 0, 0), T, step(0.02, abs(n.x).add(abs(n.z))))), fall = normalize(vec3(n.x.mul(n.y), n.y.mul(n.y).sub(1), n.z.mul(n.y)).add(vec3(0, 0, 1e-4)));
      N0.assign(normalize(mix(n, normalize(n.add(along.mul(s.relief.x)).add(fall.mul(s.relief.y))), amt)));
      N0.assign(normalize(mix(N0, n.add(along.mul(round.x)).add(fall.mul(round.y)), round.z)));
      If(flat.greaterThan(0.5).and(cover0.greaterThan(0.5)), () => { rough.assign(shine); N0.assign(rolled); });
      if (lent) If(laid.greaterThan(0.5).and(kind.lessThan(2.5)), () => {
        const a = rec(15).toVar(), b = rec(16).toVar(), sun = sky.sunDir, w = ways(p, n, wallA.xy);
        const q = facing(lent, { layer: a.z, metres: a.w, depth: b.x, level: b.y, grit: b.z, gritMetres: b.w }, wallA.xy.add(vec2(floor(seed.mul(64)).mul(0.731), 0)), vec3(dot(sun, w.along), dot(sun, w.down).negate(), dot(sun, n)));
        // (what the picture tells of single tiles was told of burnt clay: beside gray or brown the same differences would be mint and violet)
        const even5 = dot(q.tint, vec3(0.2126, 0.7152, 0.0722)).max(0.02).toVar(), fired5 = smoothstep(1.6, 3.0, roof.r.div(roof.b.max(0.01)));
        const one5 = mix(mix(vec3(even5), q.tint, mix(float(0.30), float(0.85), fired5)).mul(pow(even5, mix(float(-0.38), float(-0.12), fired5))), q.tint, flat).toVar();
        col.mulAssign(one5);
        rough.assign(min(q.rough, shine));
        N0.assign(normalize(mix(n, N0, flat.mul(0.5)).sub(w.along.mul(q.slope.x)).add(w.down.mul(q.slope.y))));
        ao.mulAssign(q.open);
        sunny.mulAssign(q.lit);
      });
      // columns and mouldings, in the stone of the walls or with a grain of their own; laid from three sides, as they have no place of their own
      if (lent) If(tr.mul(step(0.5, rec(17).x)).mul(oneMinus(marble)).greaterThan(0.5), () => {
        const c = rec(17).toVar(), a = abs(n).toVar(), top1 = step(0.75, a.y).toVar(), sideX = step(a.z, a.x).mul(oneMinus(top1)).toVar(), sun = sky.sunDir;
        const X = mix(vec3(1, 0, 0), vec3(0, 0, 1), sideX).toVar(), Y = mix(vec3(0, 1, 0), vec3(0, 0, 1), top1).toVar();
        const X1 = normalize(X.sub(n.mul(dot(X, n)))).toVar(), Y1 = normalize(Y.sub(n.mul(dot(Y, n)))).toVar();
        const carved = step(599.9, wallA.x).toVar(), day1 = wallA.x.sub(600).div(40).clamp(0, 1).toVar(), round1 = step(399.9, wallA.x).mul(step(a.y, 0.95)).mul(oneMinus(carved)).toVar(); // what is turned (ornament.lathe) has its stone wrapped round it
        X1.assign(normalize(mix(X1, vec3(n.z.negate(), 0, n.x).add(vec3(1e-5, 0, 0)), round1))); Y1.assign(normalize(mix(Y1, X1.cross(n), round1)));
        // a shaft is of drums as broad as it is, or of one piece, never of blocks side by side: where the uncut stone was sent along (facing.py), it is of that
        const high1 = p.y.add(wallA.y).toVar(), whole = round1.mul(step(c.y, 0)).toVar(), drum = floor(high1.div(2.3)).toVar(), own1 = h2(drum, floor(seed.mul(64)).add(floor(wallA.x.sub(400).div(40)))).toVar();
        const cutAt = mix(vec2(dot(p, X), dot(p, Y).negate()), vec2(wallA.x, high1.negate()), round1).add(vec2(floor(seed.mul(64)).mul(0.731), 0)).toVar();
        const q = facing(lent, { layer: c.x.add(whole), metres: mix(abs(c.y), float(1.7), whole), depth: mix(c.z, c.z.mul(0.5), whole), level: c.w, grit: float(0), gritMetres: float(1) }, cutAt.add(vec2(own1.mul(1.31), own1.mul(3.7)).mul(whole)), vec3(dot(sun, X1), dot(sun, Y1), dot(sun, n)));
        const seamD = line(abs(fract(high1.div(2.3)).sub(0.5)).sub(0.5).mul(2.3), 0.005, dv).mul(smoothstep(0.36, 0.60, texture(noiseTexture(), vec2(wallA.x.div(3.1), drum.mul(0.37))).b)).mul(whole).toVar(); // filled for most of its length
        col.mulAssign(mix(float(1), own1.mul(0.24).add(0.87), whole).mul(oneMinus(seamD.mul(0.5))));
        // the blocks of a column hardly tell apart across a square; what is carved is of one piece, dark where rain never washes it
        const great1 = step(c.y, -0.01).mul(ofWall).toVar(); // but the wall's own blocks do, and in a great old front they come from many quarries
        const tint1 = max(q.tint, vec3(0.02)).toVar(), gray1 = dot(tint1, vec3(0.30, 0.59, 0.11)); // (a pale shaft was cut from the quarry's evenest beds: its layers show, but hardly in color)
        col.mulAssign(mix(vec3(1), pow(mix(tint1, vec3(gray1), whole.mul(0.55)), vec3(great1.mul(-0.40).add(1))), mix(mix(float(0.42), float(0.9), smoothstep(70, 8, dist)).mul(oneMinus(carved.mul(0.75))).mul(oneMinus(whole.mul(0.25))).mul(oneMinus(ofWall.mul(0.45))), float(0.72), great1)));
        col.mulAssign(mix(vec3(1), mix(vec3(0.40, 0.375, 0.34), vec3(1.04), smoothstep(0.0, 0.52, day1)), carved));
        // its mouldings likewise: what looks down is black, what looks up is washed, and the upright faces are streaked
        const run1 = texture(noiseTexture(), vec2(dot(p, mix(vec3(1, 0, 0), vec3(0, 0, 1), sideX)).div(0.9), p.y.div(19))).g, crust = max(smoothstep(0.15, 0.8, n.y.negate()).mul(0.8), smoothstep(0.50, 0.85, run1).mul(oneMinus(top1)).mul(0.24)).mul(great1.add(whole.mul(0.5)).min(1)).mul(oneMinus(carved)).toVar();
        col.mulAssign(mix(vec3(1), vec3(0.46, 0.42, 0.38), crust)).mulAssign(smoothstep(0.4, 0.95, n.y).mul(0.10).mul(great1).add(1));
        rough.assign(q.rough);
        N0.assign(normalize(n.sub(X1.mul(q.slope.x).add(Y1.mul(q.slope.y)).mul(oneMinus(carved.mul(0.85))).mul(step(0.5, abs(c.y)).mul(0.6).add(0.4)).mul(oneMinus(ofWall.mul(0.5)))))); // a sill or a lintel was rubbed smooth: it has the grain of its stone, not the lumps
        ao.mulAssign(mix(q.open, smoothstep(0.02, 0.62, day1).mul(0.78).add(0.22), carved)); // a deep room falls to black beside a front in the sun
        sunny.mulAssign(mix(q.lit, float(1), carved));
      });
      // what landmarks add: 8 domes and spires in sheet metal, 9 gilding, 10 a lighthouse's lit glass, 11 glass, 12 brick chimneys
      If(kind.greaterThan(18.5).and(wallA.y.greaterThan(639)), () => { // a niche: half a cylinder under a quarter of a ball (ornament.opening, `hollow`)
        const s1 = floor(wallA.x.div(20)).toVar(), form1 = mod(s1, 4), w1 = floor(s1.div(4)).mul(0.3).add(0.6).toVar(), h0 = w1.mul(select(form1.lessThan(0.5), float(1.6), select(form1.lessThan(1.5), float(2.0), select(form1.lessThan(2.5), float(2.4), float(2.9))))).toVar();
        const R1 = w1.mul(0.5).toVar(), up1 = h0.sub(R1).toVar(), X1 = mod(wallA.x, 20).div(10).sub(0.5).mul(w1).toVar(), Y1 = wallA.y.sub(641).div(10).mul(h0).toVar();
        const go1 = vec3(dot(view, T), view.y, dot(view, n).negate().max(0.03)).toVar(), sun1 = vec3(dot(sky.sunDir, T), sky.sunDir.y, dot(sky.sunDir, n)).toVar();
        const a1 = go1.x.mul(go1.x).add(go1.z.mul(go1.z)).max(1e-4), b1 = X1.mul(go1.x), t1 = b1.negate().add(sqrt(b1.mul(b1).sub(a1.mul(X1.mul(X1).sub(R1.mul(R1)))).max(0))).div(a1).toVar();
        const e1 = Y1.sub(up1).toVar(), b2 = X1.mul(go1.x).add(e1.mul(go1.y)), t2 = b2.negate().add(sqrt(b2.mul(b2).sub(X1.mul(X1).add(e1.mul(e1)).sub(R1.mul(R1))).max(0))).toVar();
        const ball = step(up1, Y1.add(go1.y.mul(t1))).toVar(), t3 = Y1.negate().div(min(go1.y, -1e-3)).toVar(), wallT = mix(t1, t2, ball).toVar(), floor1 = step(t3, wallT).mul(step(go1.y, -1e-3)).toVar(), t4 = mix(wallT, t3, floor1).toVar();
        const Q = vec3(X1.add(go1.x.mul(t4)), Y1.add(go1.y.mul(t4)), go1.z.mul(t4)).toVar();
        const in1 = normalize(vec3(Q.x.negate(), up1.sub(Q.y).mul(ball), Q.z)).toVar(), way1 = mix(in1, vec3(0, 1, 0), floor1).toVar();
        N0.assign(normalize(T.mul(way1.x).add(vec3(0, 1, 0).mul(way1.y)).add(n.mul(way1.z))));
        // the sun comes in by the mouth: where the way to it leaves the wall's plane it must be inside the arch
        const m1 = Q.xy.add(sun1.xy.div(sun1.z.max(0.02)).mul(Q.z)).toVar(), mouth = min(R1.sub(select(m1.y.greaterThan(up1), length(vec2(m1.x, m1.y.sub(up1))), abs(m1.x))), m1.y);
        const blocks1 = texture(noiseTexture(), vec2(Q.x.add(Q.z), Q.y).div(1.7)).rg, joint1 = line(abs(fract(Q.y.div(0.62)).sub(0.5)).sub(0.5).mul(0.62), 0.006, dv).mul(near).mul(oneMinus(floor1)).mul(oneMinus(ball));
        const soot1 = smoothstep(0.2, 0.0, Q.y.div(h0)).mul(0.25).add(ball.mul(0.12));
        col.assign(wall.mul(blocks1.x.mul(0.30).add(0.80)).mul(oneMinus(joint1.mul(0.4))).mul(oneMinus(soot1))); rough.assign(0.9); metal.assign(0); emit.assign(vec3(0));
        sunny.assign(smoothstep(-0.03, 0.03, mouth).mul(step(0.02, sun1.z)));
        ao.assign(mix(float(0.95), float(0.42), smoothstep(0, 1, Q.z.div(R1))).mul(mix(float(1), float(0.75), ball)));
        // (a wide one stands in a wall that holds a slope up, and is filled in with that wall's rough stone, damp in the middle: plain, it was a sheet of gray card)
        const rubble1 = step(2.3, w1).mul(oneMinus(floor1)).toVar(), row1 = floor(Q.y.div(0.26).add(texture(noiseTexture(), vec2(Q.x, Q.y).div(3.1)).b)).toVar(), along1 = Q.x.add(Q.z.mul(0.6)).div(0.44).add(row1.mul(0.37)).toVar();
        const each1 = fract(sin(row1.mul(12.9898).add(floor(along1).mul(78.233))).mul(43758.5453)), rim1 = smoothstep(0.42, 0.5, abs(fract(along1).sub(0.5))).max(smoothstep(0.40, 0.5, abs(fract(Q.y.div(0.26).add(texture(noiseTexture(), vec2(Q.x, Q.y).div(3.1)).b)).sub(0.5))));
        col.mulAssign(mix(float(1), each1.mul(0.5).add(0.6).mul(oneMinus(rim1.mul(0.45))).mul(blocks1.y.mul(0.5).add(0.62)), rubble1));
      }).ElseIf(kind.greaterThan(18.5), () => { // an opening with nothing in it: its own thickness, then a porch or a dark window behind (ornament.opening says how wide and high it is)
        const w1 = floor(wallA.x.div(20)).mul(0.25).max(0.25).toVar(), h0 = floor(wallA.y.div(32)).max(1).toVar(), at1 = vec2(mod(wallA.x, 20), mod(wallA.y, 32)).toVar(), tall = step(4.6, h0).toVar();
        const go1 = vec3(dot(view, T), view.y, dot(view, n).negate().max(0.03)).toVar(), sun1 = vec3(dot(sky.sunDir, T), sky.sunDir.y, dot(sky.sunDir, n)).toVar();
        const leave = (o: N, lo: N, hi: N): N => min(select(go1.x.greaterThan(0), hi.x.sub(o.x), o.x.sub(lo.x)).div(abs(go1.x).max(1e-3)), select(go1.y.greaterThan(0), hi.y.sub(o.y), o.y.sub(lo.y)).div(abs(go1.y).max(1e-3))); // how far till a side is met
        const thick = mix(float(0.42), min(w1.mul(0.4), 1.5), tall).toVar(), t1 = leave(at1, vec2(0), vec2(w1, h0)).toVar(), t2 = thick.div(go1.z).toVar(), through = step(t2, t1).toVar();
        const lit2 = (q: N): N => { const e = q.xy.add(sun1.xy.div(sun1.z.max(0.02)).mul(q.z)); return smoothstep(-0.06, 0.06, min(min(e.x, w1.sub(e.x)), min(e.y, h0.sub(e.y)))).mul(step(0.02, sun1.z)); };
        // its cheeks, head and floor
        const J = at1.add(go1.xy.mul(t1)).toVar(), zJ = go1.z.mul(t1).toVar(), side1 = step(min(J.x, w1.sub(J.x)), min(J.y, h0.sub(J.y))).toVar();
        const grain = texture(noiseTexture(), vec2(zJ.add(J.x), J.y).div(3.1)).r;
        const run1 = select(side1.greaterThan(0.5), zJ, J.x), courseJ = J.y.div(0.62), cutJ = max(line(abs(fract(courseJ).sub(0.5)).sub(0.5).mul(0.62), 0.007, dv.mul(1.5)), line(abs(fract(run1.div(0.95).add(floor(courseJ).mul(0.5))).sub(0.5)).sub(0.5).mul(0.95), 0.007, du.mul(1.5))).mul(near).mul(side1), ownJ = h2(floor(run1.div(0.95).add(floor(courseJ).mul(0.5))), floor(courseJ).add(seed.mul(31)));
        const veins = texture(noiseTexture(), vec2(run1.div(2.3).add(ownJ.mul(7)), J.y.div(0.23))).g;
        col.assign(trimC.mul(grain.mul(0.12).add(0.90)).mul(ownJ.mul(0.12).add(veins.mul(0.14)).add(0.84)).mul(oneMinus(cutJ.mul(0.45)))); rough.assign(0.85); metal.assign(0);
        N0.assign(normalize(mix(vec3(0, select(go1.y.greaterThan(0), float(-1), float(1)), 0), T.mul(select(go1.x.greaterThan(0), float(-1), float(1))), side1).add(n.mul(0.15))));
        sunny.assign(lit2(vec3(J, zJ))); ao.assign(zJ.div(w1).mul(-0.55).exp().mul(0.8));
        if (lent) If(rec(17).x.greaterThan(1).and(side1.greaterThan(0.5)).and(near.greaterThan(0.01)), () => { // the reveal is cut from the same blocks as what frames it
          const c = rec(17).toVar(), q = facing(lent, { layer: c.x, metres: abs(c.y), depth: c.z, level: c.w, grit: float(0), gritMetres: float(1) }, vec2(run1.add(floor(seed.mul(64)).mul(0.731)), J.y.negate()), vec3(0, 0, 0));
          col.assign(mix(col, trimC.mul(q.tint).mul(grain.mul(0.12).add(0.92)), near)); rough.assign(q.rough);
          N0.assign(normalize(N0.add(n.mul(q.slope.x)).sub(vec3(0, 1, 0).mul(q.slope.y)))); ao.mulAssign(q.open);
        });
        If(through.greaterThan(0.5), () => {
          const C1 = at1.add(go1.xy.mul(t2)).toVar();
          If(tall.lessThan(0.5), () => { // a window: panes in a wooden frame, nothing to see behind; one wider than high, under a palace's roof or between its floors, has no glass at all
            const bare1 = step(h0.add(0.01), w1).toVar();
            const fr = max(line(min(C1.x, w1.sub(C1.x)), 0.10, du), max(line(min(C1.y, h0.sub(C1.y)), 0.10, dv), max(line(C1.x.sub(w1.mul(0.5)), 0.05, du), line(abs(C1.y.sub(h0.mul(0.5))), 0.035, dv)))).mul(oneMinus(bare1)).toVar(), up1 = float(1).sub(go1.z.clamp(0, 1)).pow(4).mul(0.5).add(0.05).mul(oneMinus(bare1));
            col.assign(mix(vec3(0.018, 0.021, 0.025).add(vec3(0.16, 0.20, 0.26).mul(up1)), vec3(0.17, 0.145, 0.115), fr)); rough.assign(mix(mix(float(0.12), float(0.95), bare1), float(0.7), fr));
            N0.assign(n); sunny.assign(lit2(vec3(C1, thick)).mul(fr.mul(0.7).add(0.3))); ao.assign(0.5);
          }).Else(() => { // a porch: a paved floor the day lies on for a few steps, a wall at the back with great doors in it
            const lo = vec2(w1.negate(), 0), hi = vec2(w1.mul(2), h0.mul(1.18)), deep1 = min(w1.mul(2.2), 10).add(3).toVar(), t3 = min(leave(C1, lo, hi), deep1.div(go1.z)).toVar(), Q = C1.add(go1.xy.mul(t3)).toVar(), zQ = thick.add(go1.z.mul(t3)).toVar();
            const back1 = step(deep1.sub(0.01), go1.z.mul(t3)).toVar(), floor1 = step(Q.y, 0.01).mul(oneMinus(back1)).toVar(), out1 = length(vec2(max(abs(Q.x.sub(w1.mul(0.5))).sub(w1.mul(0.5)), 0), zQ.sub(thick))).toVar();
            const tiles = step(0.5, abs(mod(floor(Q.x.div(0.9)).add(floor(zQ.div(0.9))), 2))), dx1 = abs(Q.x.sub(w1.mul(0.5))).toVar(), leafW = min(w1.mul(0.42), 2.1), doorway = step(dx1, leafW).mul(step(Q.y, h0.mul(0.66))).mul(back1).toVar();
            const square = max(step(0.40, abs(fract(dx1.div(leafW).mul(1.02)).sub(0.5))), step(0.42, abs(fract(Q.y.div(h0.mul(0.11))).sub(0.5)))), rim1 = step(dx1, leafW.add(0.35)).mul(step(Q.y, h0.mul(0.66).add(0.35))).mul(back1).sub(doorway).max(0);
            // flat pilasters along its walls, a cornice over the doors; the day comes in off the floor
            const alongB = select(back1.greaterThan(0.5), abs(Q.x.sub(w1.mul(0.5))), zQ).toVar(), pf = fract(alongB.div(2.6).add(0.06)).toVar(), pier1 = step(0.72, pf).mul(oneMinus(floor1)), sill1 = cover(Q.y, h0.mul(0.74), h0.mul(0.79), dv.mul(3)).mul(oneMinus(floor1));
            col.assign(mix(mix(wall.mul(0.9), trimC, max(pier1.mul(0.7), sill1)), mix(vec3(0.34, 0.31, 0.27), vec3(0.16, 0.13, 0.12), tiles), floor1));
            // a sunk panel between each two, every edge with its light and its shade, and the clouds and veins of marble over all of it
            const soft = (d: N): N => smoothstep(0.05, 0.0, abs(d)), py = Q.y.div(h0.mul(0.74)), sunk = min(min(pf.sub(0.10), float(0.62).sub(pf)).mul(2.6), min(py.sub(0.12), float(0.92).sub(py)).mul(h0.mul(0.74))).toVar();
            const edgeP = soft(sunk).mul(select(pf.greaterThan(0.36), float(0.35), float(-0.55))).add(soft(pf.sub(0.735).mul(2.6)).mul(0.30)).sub(soft(pf.sub(0.70).mul(2.6)).mul(0.6)).mul(oneMinus(step(h0.mul(0.74), Q.y))).add(soft(Q.y.sub(h0.mul(0.725))).mul(-0.6)).add(soft(Q.y.sub(h0.mul(0.79))).mul(0.3));
            const m1 = texture(noiseTexture(), vec2(alongB, Q.y).div(3.7)).rg.toVar(), m2 = texture(noiseTexture(), vec2(alongB.add(m1.x.mul(1.4)), Q.y.mul(0.6).add(m1.y.mul(1.8))).div(1.3)).b;
            const vein = smoothstep(0.045, 0.0, abs(m2.sub(0.5))).mul(m1.x), stone1 = m1.y.sub(0.5).mul(0.35).add(1).sub(vein.mul(0.35)).toVar();
            col.mulAssign(mix(edgeP.add(1).mul(stone1).mul(mix(float(1), float(0.82), step(0, sunk))), float(1), floor1));
            const f1 = texture(noiseTexture(), vec2(Q.x, zQ).div(1.9)).rg, f2 = texture(noiseTexture(), vec2(Q.x.add(f1.x), zQ.add(f1.y)).div(0.8)).b;
            const seam1 = max(smoothstep(0.012, 0.0, abs(fract(Q.x.div(0.9)).sub(0.5)).sub(0.5).abs().mul(0.9)), smoothstep(0.012, 0.0, abs(fract(zQ.div(0.9)).sub(0.5)).sub(0.5).abs().mul(0.9))).mul(near);
            col.mulAssign(mix(float(1), f1.y.sub(0.5).mul(0.4).add(1).sub(smoothstep(0.05, 0.0, abs(f2.sub(0.5))).mul(0.3)).mul(oneMinus(seam1.mul(0.5))), floor1));
            col.assign(mix(mix(col, trimC, rim1), mix(vec3(0.085, 0.066, 0.042), vec3(0.030, 0.026, 0.020), square), doorway));
            rough.assign(mix(float(0.9), float(0.45), max(floor1, doorway)));
            N0.assign(normalize(mix(n, vec3(0, 1, 0), floor1.mul(0.8))));
            sunny.assign(lit2(vec3(Q, zQ))); ao.assign(out1.div(w1.mul(0.8).add(1.5)).negate().exp().mul(mix(float(0.16), float(0.60), floor1)).add(0.02)); // (beside a front in the sun a room that deep is all but black, except where the day lies on its floor)
            // what is wider than a door can be is a way through: a vault, and at its far end the day in a court
            If(w1.greaterThan(5.1).and(h0.greaterThan(7.5)), () => {
              const deepV = float(15), t4 = min(leave(C1, vec2(0), vec2(w1, h0)), deepV.div(go1.z)).toVar(), V1 = C1.add(go1.xy.mul(t4)).toVar(), zV = go1.z.mul(t4).toVar(), end = step(deepV.sub(0.01), zV).toVar(), floorV = step(V1.y, 0.01).mul(oneMinus(end));
              const half1 = w1.mul(0.5), dxV = abs(V1.x.sub(half1)).toVar(), topV = h0.sub(half1).toVar(), gate = step(dxV, half1.mul(0.8)).mul(step(V1.y, topV.add(sqrt(max(half1.mul(0.8).pow(2).sub(dxV.pow(2)), 0))))).mul(end).toVar();
              const court = select(V1.y.greaterThan(h0.mul(0.74)), vec3(0.30, 0.42, 0.62), select(V1.y.lessThan(h0.mul(0.12)), vec3(0.20, 0.19, 0.17), wall.mul(0.62).mul(step(0.62, fract(V1.x.div(1.9))).mul(step(0.45, fract(V1.y.div(3.1)))).mul(-0.6).add(1))));
              col.assign(mix(mix(wall.mul(0.8), vec3(0.17, 0.16, 0.145), floorV), court, gate));
              N0.assign(normalize(mix(n, vec3(0, 1, 0), floorV.mul(0.8)))); rough.assign(0.9);
              sunny.assign(lit2(vec3(V1, thick.add(zV))).mul(oneMinus(gate)));
              ao.assign(mix(max(zV.div(w1.mul(0.6)).negate().exp().mul(0.6), deepV.sub(zV).div(w1.mul(0.4)).negate().exp().mul(0.30)).add(0.04), float(0.85), gate));
            });
          });
        });
      }).ElseIf(kind.greaterThan(14.5), () => { // the deck of a bridge: 15 tar, 16 its paint, 17 paving stones, 18 boards; metres along it and across it
        const is = (k: number): N => step(abs(kind.sub(k)), 0.5), q = wallA.xy, qx = fwidth(q.x).max(1e-3).toVar(), qy = fwidth(q.y).max(1e-3).toVar(), wide1 = texture(noiseTexture(), p.xz.div(13)).b.toVar(), mid1 = texture(noiseTexture(), p.xz.div(2.9)).b.toVar(), chip1 = texture(noiseTexture(), p.xz.div(0.31)).b;
        const rock1 = sampleLayer(L, q.div(1.1), int(3)), fine1 = sampleLayer(L, q.div(1.7), int(23)), wood1 = sampleLayer(L, vec2(q.y, q.x).div(1.6), int(15));
        const each = (x: N, size: number, gap: number, w: N): N => line(abs(fract(x.div(size)).sub(0.5)).sub(0.5).mul(size), gap, w);
        const row1 = floor(q.y.div(0.6)), long1 = q.x.div(0.9).add(row1.mul(0.5)), slab2 = h2(floor(long1), row1), joint1 = max(each(long1.mul(0.9), 0.9, 0.008, qx), each(q.y, 0.6, 0.008, qy)).mul(near);
        const board1 = h1(floor(q.x.div(0.14))), gap1 = each(q.x, 0.14, 0.012, qx);
        const tar1 = vec3(0.085, 0.085, 0.087).mul(rock1.tint).mul(wide1.sub(0.5).mul(0.5).add(mid1.sub(0.5).mul(0.25)).add(1));
        const paint1 = mix(vec3(0.60, 0.595, 0.57), vec3(0.60, 0.36, 0.035), step(0.5, wallA.x)), keep1 = smoothstep(0.2, 0.5, mid1.mul(0.55).add(chip1.mul(0.45))).mul(0.6).add(0.3);
        const flags1 = roof.mul(slab2.sub(0.5).mul(0.24).add(1)).mul(oneMinus(joint1.mul(0.5))).mul(mix(vec3(1), fine1.tint, 0.7)).mul(wide1.sub(0.5).mul(0.4).add(1));
        const planks1 = mix(vec3(0.19, 0.145, 0.10), vec3(0.24, 0.225, 0.20), wide1.mul(0.6).add(board1.mul(0.4))).mul(board1.mul(0.35).add(0.8)).mul(oneMinus(gap1.mul(0.75))).mul(mix(vec3(1), wood1.tint, 0.8));
        col.assign(tar1.mul(is(15)).add(mix(tar1, paint1, keep1).mul(is(16))).add(flags1.mul(is(17))).add(planks1.mul(is(18))));
        const rel1 = rock1.relief.xy.mul(is(15)).add(fine1.relief.xy.mul(is(17))).add(wood1.relief.yx.mul(is(18))).mul(smoothstep(60, 6, dist)).mul(0.7);
        N0.assign(normalize(n.add(vec3(rel1.x, 0, rel1.y))));
        rough.assign(float(0.9).sub(is(16).mul(0.18))); metal.assign(0); emit.assign(vec3(0));
      }).ElseIf(kind.greaterThan(12.5), () => { // the front of a balcony, or the slats a machine breathes through
        const h = wallA.y.mul(1.25).sub(0.19).toVar(), w2 = fwidth(h).max(1e-3).toVar(), pickR = h1(seed.add(61)).toVar(), solidR = step(pickR, 0.46), paneR = step(0.46, pickR).mul(step(pickR, 0.7)), barsR = step(0.7, pickR), slats = step(13.5, kind);
        const wires = max(line(abs(fract(u.div(0.115)).sub(0.5)).sub(0.5).mul(0.115), 0.009, du), max(cover(h, float(0.99), float(1.1), w2), cover(h, float(0.08), float(0.12), w2)));
        const own1 = h1(seed.add(51)), wall1 = mix(mix(wall, trimC, step(0.4, own1)), mix(wall, rec(4).rgb.mul(1.5).add(0.03), 0.7), step(0.82, own1)), edge1 = max(cover(h, float(-1), float(0.01), w2), cover(h, float(1.0), float(1.1), w2).mul(paneR));
        const slab1 = trimC.mul(mix(float(0.8), float(1.04), grime)), dim1 = wall.mul(0.22).add(0.012);
        const front2 = wall1.mul(mix(float(0.84), float(1.05), grime)).mul(solidR).add(vec3(0.15, 0.20, 0.20).mul(paneR)).add(mix(dim1, vec3(0.05), wires).mul(barsR));
        const slot = fract(p.y.div(0.09)), louvred = mix(mix(vec3(0.40, 0.40, 0.385), vec3(0.36, 0.325, 0.27), step(0.6, h1(seed.add(67)))), vec3(0.11, 0.11, 0.108), step(0.62, slot).mul(near).add(oneMinus(near).mul(0.3)));
        col.assign(mix(mix(front2, slab1, edge1), louvred, slats));
        rough.assign(mix(mix(float(0.86), float(0.10), paneR.mul(oneMinus(edge1))), float(0.6), slats)); metal.assign(0);
        emit.assign(vec3(0)); N0.assign(n);
      }).ElseIf(kind.greaterThan(7.5), () => {
        const is = (k: number): N => step(abs(kind.sub(k)), 0.5), old = texture(noiseTexture(), vec2(dot(p, T).div(7).add(p.y.div(13)), p.y.div(23))).r;
        const seam = line(abs(fract(wallA.x.div(0.62)).sub(0.5)).sub(0.5).mul(0.62), 0.02, fwidth(wallA.x).max(1e-3)).mul(near), pale = rec(4).rgb, washed = texture(noiseTexture(), vec2(wallA.x.div(5.3).add(seed), p.y.div(61))).b.sub(0.5).mul(0.7).toVar(); // rain draws pale and dark lines down old lead
        const mirror = float(1).sub(abs(dot(view, n))).pow(5).mul(0.94).add(0.07).clamp(0, 1).toVar(), lamp = is(10), glazing = max(is(11), lamp);
        // the Greek way of laying bricks: joints of mortar as broad as the brick, each brick from another corner of the kiln (churches.BROAD tells it by how far along the wall lies)
        const broad1 = is(12).mul(step(639, wallA.x)).toVar(), row1 = p.y.div(0.085).toVar(), brick1 = h2(floor(wallA.x.div(0.31).add(floor(row1).mul(0.5))), floor(row1)).toVar();
        const laid1 = mix(vec3(0.33, 0.215, 0.165), mix(vec3(0.40, 0.335, 0.275), mix(vec3(0.20, 0.080, 0.052), vec3(0.33, 0.165, 0.10), brick1), smoothstep(0.32, 0.26, abs(fract(row1).sub(0.5)))), near);
        const course2 = line(abs(fract(p.y.div(0.075)).sub(0.5)).sub(0.5).mul(0.075), 0.006, dv).mul(near);
        // (a dome of clay or potter's blue, as in Spain and its Americas, is laid with small tiles: the lead's seams and rain lines made varnished wood of it)
        const tiled1 = is(8).mul(max(step(pale.g.mul(2), pale.r).mul(step(pale.r, pale.g.mul(6))).mul(step(pale.b.mul(3), pale.r)).mul(step(0.12, pale.r)), step(pale.g.mul(1.35), pale.b).mul(step(pale.b.mul(0.17), pale.r)))).toVar();
        const rowT = wallA.y.div(0.17).toVar(), alongT = wallA.x.div(0.21).add(floor(rowT).mul(0.5)).toVar(), ownT = h2(floor(alongT).add(seed.mul(17)), floor(rowT)).toVar(), nearT = smoothstep(0.75, 0.25, fwidth(rowT).max(fwidth(alongT))).toVar();
        const lapT = max(smoothstep(0.26, 0.02, fract(rowT)), smoothstep(0.40, 0.49, abs(fract(alongT).sub(0.5))).mul(0.7)).mul(nearT);
        const clayT = pale.mul(ownT.sub(0.5).mul(nearT.mul(0.5)).add(1)).mul(oneMinus(lapT.mul(0.5))).mul(texture(noiseTexture(), vec2(wallA.x.div(9).add(seed), wallA.y.div(7))).b.mul(0.44).add(0.74)).mul(oneMinus(step(0.985, ownT).mul(nearT).mul(0.45)));
        col.assign(mix(pale.mul(old.mul(0.5).add(0.72)).mul(oneMinus(seam.mul(0.35))).mul(washed.add(1)), clayT, tiled1).mul(is(8)).add(vec3(0.95, 0.60, 0.18).mul(old.mul(0.25).add(0.8)).mul(is(9))).add(vec3(mirror).mul(glazing)).add(vec3(0.21, 0.075, 0.045).mul(old.mul(0.5).add(0.7)).mul(oneMinus(course2.mul(0.3))).mul(is(12)).mul(oneMinus(broad1))).add(laid1.mul(old.mul(0.5).add(0.72)).mul(broad1)));
        // the panes of an old church or palace: small, set in lead, pale with dust and with what light the blinds behind them throw back. One differs from the next by a shade, whole stretches by more: a checkerboard would look like large pixels
        const leaded = is(11).mul(step(3.5, rec(3).w)).toVar(), leads = max(line(abs(fract(wallA.x.div(0.19)).sub(0.5)).sub(0.5).mul(0.19), 0.012, fwidth(wallA.x).max(1e-3)), line(abs(fract(wallA.y.div(0.24)).sub(0.5)).sub(0.5).mul(0.24), 0.012, fwidth(wallA.y).max(1e-3)));
        const each1 = h2(floor(wallA.x.div(0.19)), floor(wallA.y.div(0.24)));
        // every 0.7 m an iron bar holds the lead up, and each sheet between two of them hangs a little otherwise, was mended in another century and is dirty in its own way: from across a square that is what tells a window from a gray board
        const bars1 = line(abs(fract(wallA.y.div(0.72)).sub(0.5)).sub(0.5).mul(0.72), 0.028, fwidth(wallA.y).max(1e-3)).mul(leaded), sheet1 = h2(floor(wallA.x.div(0.57)).add(seed.mul(7)), floor(wallA.y.div(0.72))).toVar();
        col.assign(mix(col, vec3(0.215, 0.23, 0.245).mul(vec3(1.06, 1, 0.94).sub(1).mul(each1.mul(2).sub(1)).mul(near).add(1)).mul(each1.mul(0.13).mul(near).add(0.70)).mul(old.mul(0.5).add(0.75)).mul(oneMinus(leads.mul(0.62))).mul(sheet1.mul(0.62).add(0.64)).mul(mix(vec3(1), mix(vec3(0.86, 0.97, 1.10), vec3(1.10, 1.02, 0.84), h1(sheet1.mul(41))), 0.8)).mul(oneMinus(bars1.mul(0.72))), leaded));
        rough.assign(mix(float(0.68), ownT.mul(0.16).add(0.36), tiled1).mul(is(8)).add(float(0.28).mul(is(9))).add(float(0.06).mul(glazing)).add(float(0.9).mul(is(12))));
        metal.assign(float(0.05).mul(is(8)).add(is(9)).add(glazing));
        metal.assign(mix(metal, float(0.12), leaded)); rough.assign(mix(rough, each1.mul(0.25).mul(near).add(sheet1.mul(0.2)).add(0.2).add(bars1.mul(0.3)), leaded));
        emit.assign(vec3(0.03, 0.036, 0.036).mul(float(sky.day)).mul(is(11)).mul(oneMinus(leaded)).mul(oneMinus(mirror)).add(vec3(1, 0.82, 0.5).mul(lamps.mul(6).add(float(sky.day).mul(0.25))).mul(lamp)));
        // the painted beams of a palace (ornament.painted): bay by bay a long panel between two short ones, blue by turns with green, white and gold along every rim
        If(is(8).mul(step(639, wallA.y)).mul(step(wallA.y, 651.5)).greaterThan(0.5), () => {
          const bay2 = wallA.x.div(10).toVar(), at2 = abs(fract(bay2).sub(0.5)).toVar(), up2 = wallA.y.sub(641).div(10).toVar(), du2 = fwidth(bay2).max(1e-4).toVar(), dv2 = fwidth(up2).max(1e-4).toVar();
          const turn2 = step(0.5, fract(floor(bay2).mul(0.5))), blue2 = vec3(0.022, 0.066, 0.21), green2 = vec3(0.022, 0.125, 0.082), gold2 = vec3(0.62, 0.38, 0.10);
          const slant = at2.sub(abs(up2.sub(0.5)).mul(0.05)).toVar(), mid2 = step(slant, 0.24), post2 = step(0.43, at2); // the long panel ends in a point
          const ground2 = mix(blue2, green2, abs(mid2.sub(turn2)).max(post2.mul(turn2.oneMinus())));
          const scrolls = texture(noiseTexture(), vec2(bay2.mul(3.7), up2.mul(0.85))).rg.toVar(), figure = mix(float(0.13), smoothstep(0.075, 0.03, abs(scrolls.x.sub(0.5))), smoothstep(0.05, 0.012, dv2)).mul(smoothstep(0.34, 0.20, abs(up2.sub(0.5)))).mul(mid2.mul(0.35).add(0.20)); // (from across a court the dragons are a calm gold bloom: drawn sharp they were a sound wave)
          const rim2 = (q: N, w: number, d: N): N => smoothstep(d.mul(0.7).add(w), float(w).sub(d.mul(0.7)).max(0), abs(q)).mul(min(float(w).mul(2).div(d), 1));
          const gilt = max(max(rim2(slant.sub(0.24), 0.007, du2), rim2(at2.sub(0.43), 0.007, du2)), max(rim2(up2.sub(0.06), 0.03, dv2), rim2(up2.sub(0.94), 0.03, dv2))).toVar(), white2 = max(rim2(slant.sub(0.262), 0.006, du2), rim2(at2.sub(0.41), 0.006, du2));
          col.assign(mix(mix(mix(ground2, gold2, figure), vec3(0.62, 0.60, 0.54), white2.mul(0.85)), gold2, gilt.mul(0.9)).mul(old.mul(0.35).add(0.75)));
          rough.assign(0.62); metal.assign(0);
        });
        N0.assign(n);
        // the marble of a palace's terraces (ornament.marble): steps that tell one from the next by the dirt at their foot, walls in blocks with gray runs under the spouts, slabs carved with clouds
        If(is(8).mul(step(651.5, wallA.y)).greaterThan(0.5), () => {
          const up3 = wallA.y.sub(652).toVar(), carved3 = step(3, up3).toVar(), wall3 = step(1.5, up3).mul(oneMinus(carved3)).toVar(), stair3 = step(up3, 1.5).toVar(), along3 = wallA.x.toVar();
          const dy3 = fwidth(p.y).max(1e-4).toVar(), da3 = fwidth(along3).max(1e-4).toVar(), dt3 = fwidth(up3).max(1e-3).toVar();
          const fine3 = texture(noiseTexture(), vec2(along3.div(1.9), p.y.div(1.7))).rgb.toVar(), wide3 = texture(noiseTexture(), vec2(along3.div(7.3), p.y.div(23))).rgb.toVar();
          // blocks of a yard and a half, each course slid along
          const row3 = floor(p.y.div(0.48)).toVar(), at3 = along3.div(1.5).add(h1(row3)).toVar(), own3 = h2(floor(at3), row3).toVar();
          const bed3 = max(line(abs(fract(p.y.div(0.48)).sub(0.5)).sub(0.5).mul(0.48), 0.007, dy3), line(abs(fract(at3).sub(0.5)).sub(0.5).mul(1.5), 0.006, da3)).toVar();
          const runs3 = smoothstep(0.40, 0.72, texture(noiseTexture(), vec2(along3.div(1.3), p.y.div(17))).g.mul(0.62).add(wide3.b.mul(0.38))).toVar();
          const block3 = own3.mul(0.20).add(0.86).mul(oneMinus(bed3.mul(0.48))).mul(oneMinus(runs3.mul(0.42))).mul(fine3.r.mul(0.14).add(0.93));
          // a step: its edge trodden pale, dark where rain and dust lie at its foot; every one a little lighter or darker than the last
          const step3 = h1(floor(p.y.add(0.02).div(0.12))).mul(0.16).add(0.90), foot3 = cover(up3, float(-0.2), float(0.17).add(fine3.g.mul(0.14)), dt3), edge3 = cover(up3, float(0.84), float(1.2), dt3);
          const tread3 = step3.mul(oneMinus(foot3.mul(0.50))).mul(edge3.mul(0.10).add(1)).mul(oneMinus(line(abs(fract(at3).sub(0.5)).sub(0.5).mul(1.5), 0.006, da3).mul(0.45))).mul(fine3.b.mul(0.18).add(0.88)).mul(oneMinus(runs3.mul(0.15)));
          // clouds cut in low relief: raised curls with dark round them
          const curl3 = (q: N): N => smoothstep(0.10, 0.02, abs(texture(noiseTexture(), q.div(4.6)).r.sub(0.5))).max(smoothstep(0.09, 0.02, abs(texture(noiseTexture(), q.div(2.9).add(0.37)).g.sub(0.5))).mul(0.8));
          const lay3 = vec2(along3, p.y.mul(2.2)).toVar(), high3 = curl3(lay3).toVar(), lean3 = vec2(curl3(lay3.add(vec2(0.03, 0))).sub(high3), curl3(lay3.add(vec2(0, 0.03))).sub(high3)).toVar(), seen3 = smoothstep(0.10, 0.02, da3).toVar();
          const relief3 = mix(float(0.74), high3.mul(0.46).add(0.56), seen3).mul(fine3.r.mul(0.12).add(0.92));
          col.assign(trimC.mul(tread3.mul(stair3).add(block3.mul(wall3)).add(relief3.mul(carved3))));
          col.mulAssign(mix(vec3(1), vec3(0.95, 0.985, 1.0), runs3.mul(wall3)));
          const side3 = normalize(vec3(n.z.negate(), 0, n.x).add(vec3(1e-5, 0, 0))).toVar(), rise3 = normalize(side3.cross(n)).toVar();
          N0.assign(normalize(n.sub(side3.mul(lean3.x).add(rise3.mul(lean3.y).mul(sign(rise3.y))).mul(carved3.mul(seen3).mul(1.1)))));
          ao.mulAssign(mix(float(1), high3.mul(0.35).add(0.65), carved3.mul(seen3)));
          rough.assign(0.82); metal.assign(0);
        });
      });
    });
    // towers over 75 metres put on lights after dark (skylights.ts); a church's tower has none of that
    If(dark.greaterThan(0.05).and(kind.lessThan(0.5)).and(f8.y.sub(f8.x).greaterThan(75)).and(abs(n.y).lessThan(0.4)).and(rec(3).w.lessThan(2.5)), () => {
      emit.addAssign(dressed(u, rowAt(rowId, 0).y, p.y.sub(f8.x), f8.y.sub(f8.x), seed, du, dv).mul(lamps));
    });
    pN.assign(N0);
    pR.assign(rough);
    pM.assign(metal);
    pE.assign(emit.add(col.mul(oneMinus(metal)).mul(lampLight(p.add(n.mul(1.2)), p.y.sub(f8.x)).add(thrownLight(p, N0, p.y.sub(f8.x)).mul(ao)))));
    // a church or a castle that its town lights from below (floodlight.py)
    If(f8.w.greaterThan(1.5).and(lamps.greaterThan(0)), () => {
      pE.addAssign(col.mul(oneMinus(metal)).mul(ao).mul(footlights(p, n, N0, p.y.sub(f8.x), f8.y.sub(f8.x))));
    });
    // (what a pane mirrors has the houses across the street in it already)
    // (and what of the sky the houses hide is hollow.ts's to say where it is asked; said twice, a street's shaded walls went black)
    // (the side of a window looks along its own wall, which hides nothing from it: it sees out of the opening, as the wall does. Asked along the wall it was black, a dark slab beside every pane of a steep street)
    pA.assign(mix(ao.mul(mix(openSky(p, normalize(mix(N0, n, cheek)), p.y.sub(f8.x)).mul(0.72).add(0.28), float(1), hollowed)), ao, metal.mul(cityShare(p))));
    pW.assign(vec4(n, max(p.y.sub(f8.x), 0)));
    pS.assign(sunny);
    return vec4(max(col, vec3(0)), 1);
  })();
  seesBeyond(mat, pZ);
  mat.normalNode = transformNormalToView(pN);
  mat.userData.faced = true;
  mat.roughnessNode = pR;
  mat.metalnessNode = pM;
  mat.emissiveNode = pE;
  mat.aoNode = pA;
  mat.envNode = cityLight(() => ({ p: positionWorld, n: pW.xyz, above: pW.w }), sky.sunDir);
  mat.receivedShadowNode = ((shade: N) => shade.mul(pS)) as never;
  return mat;
}
