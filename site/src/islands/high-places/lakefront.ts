// The lakefront row: the houses the tripod's view is made of, with their windows, shutters, galleries and dormers
// built, not painted. town.ts leaves the painted windows off every building this module says it models
// (`?row=painted` puts the paint back and this module off).
//
// Each modelled house keeps its fitted walls and roof (town.ts draws them). Over every wall goes a skin a hand
// and a half proud of it, in the house's own colour, with the openings cut through it: the window sits in the
// depth between the skin and the fitted wall, so it has a real reveal and nothing lies in the wall's own plane.
// A wall's plane, extent and top are read from its triangles; a window is only cut where the wall wholly covers
// it, the ground is under its sill and there is open air in front of it (rays against the fitted town).
// Who is who, and in what colours: lakefront-houses.ts.
import * as THREE from 'three/webgpu';
import { BASE, type Cut } from './cut';
import type { Env } from './light';
import { townMaterial } from './town-material';
import { lowerTowers } from './town';
import { area, band, BOARDS, C, clip, covered, Out, PLAIN, ROOF, Solid, topAt, WALL, type Frame, type P2, type V3 } from './lakefront-geom';
import { MODELLED, SPLITS, styleFor, type Style } from './lakefront-houses';

/** Is this building (by its OpenStreetMap way id) modelled here? */
export function isModelled(osm: number): boolean {
  return MODELLED.has(osm);
}

const T = 0.14; // the skin stands this far out of the fitted wall
const G = 0.035; // the glass, out of the fitted wall
const DEPTH = 1.1; // a gallery's depth
const LAKE = 80; // the bearing the lake lies on, seen from the row
const rad = THREE.MathUtils.degToRad;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

interface Block { name: string; items: number; offset: number; count: number }
interface B {
  i: number; osm: number; centroid: [number, number]; ground: number; eave: number; ridge: number; area: number;
  first_index: number; index_count: number; seed: number; part4?: boolean;
}
interface Hole { u0: number; u1: number; z0: number; z1: number; kind: 'window' | 'shop' | 'door'; shutters: boolean; seed: number }
interface End { k: number; ret: [number, number] | null }
interface Gallery { z: number; a: number; b: number; top: number; lowest: boolean; wide: boolean }
interface Unit {
  f: Frame; bearing: number; u0: number; u1: number; tris: P2[][]; parts: number[];
  zmin: number; eave: number; line: number; apexU: number; apexZ: number; gabled: boolean;
  endL: End | null; endR: End | null;
  style: Style; base: number; storeys: number; sh: number; lake: number;
  holes: Hole[]; galleries: Gallery[]; tanP?: number; bays: number[];
}

const rnd = (seed: number, k: number) => {
  let x = (seed ^ (k * 0x9e3779b9)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const angle = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

export async function createLakefront(cut: Cut, env: Env, _q: URLSearchParams): Promise<{ object: THREE.Object3D } | null> {
  const [jr, br] = await Promise.all([fetch(`${BASE}/buildings.json`), fetch(`${BASE}/buildings.bin`)]);
  if (!jr.ok || !br.ok) return null;
  const doc = (await jr.json()) as { layout: { blocks: Block[] }; buildings: B[] };
  const buf = await br.arrayBuffer();
  const block = (n: string) => doc.layout.blocks.find((b) => b.name === n)!;
  const f32 = (n: string) => new Float32Array(buf, block(n).offset, block(n).count * block(n).items);
  const P = f32('position'), N = f32('normal'), UV = f32('uv');
  const PT = new Uint8Array(buf, block('part').offset, block('part').count);
  const I = new Uint32Array(buf, block('index').offset, block('index').count);
  // (THE TOWERS ON A BANK, town.ts: a row house the survey showed no roof for stood as a tower over its bank)
  await lowerTowers(cut, P, I, doc.buildings);

  const mine = doc.buildings.filter((b) => {
    if (!MODELLED.has(b.osm)) return false;
    const [x, z] = cut.fromMap(b.centroid[0], b.centroid[1]);
    return Math.abs(x) < cut.W / 2 - 6 && Math.abs(z) < cut.D / 2 - 6; // town.ts's own test
  });
  if (!mine.length) return null;

  // the fitted town round the row, to cast rays against
  const solid = new Solid();
  for (const b of doc.buildings) {
    if (b.centroid[0] < -110 || b.centroid[0] > 130 || b.centroid[1] < -70 || b.centroid[1] > 270) continue;
    const t = new Float32Array(b.index_count * 3), kind = new Uint8Array(b.index_count / 3);
    for (let k = 0; k < b.index_count; k++) {
      const v = I[b.first_index + k];
      t[k * 3] = P[v * 3]; t[k * 3 + 1] = P[v * 3 + 1]; t[k * 3 + 2] = P[v * 3 + 2];
      if (k % 3 === 0) kind[k / 3] = PT[v] === 3 ? 3 : PT[v] === 2 ? 2 : 0;
    }
    solid.add(t, kind);
  }
  const groundAt = (e: number, n: number) => { const [x, z] = cut.fromMap(e, n); return cut.heightAt(x, z); };

  const out = new Out(cut);
  for (const b of mine) house(b);

  function house(b: B) {
    // ---- the walls: coplanar runs of wall triangles, each run split where two roofs meet over it
    interface Group { nx: number; ny: number; d: number; tris: { p: P2[]; part: number }[] }
    const groups: Group[] = [];
    for (let k = 0; k < b.index_count; k += 3) {
      const v = [I[b.first_index + k], I[b.first_index + k + 1], I[b.first_index + k + 2]];
      const part = PT[v[0]];
      if (part !== 0 && part !== 1) continue;
      let nx = N[v[0] * 3], ny = N[v[0] * 3 + 1];
      if (Math.abs(N[v[0] * 3 + 2]) > 0.1) continue;
      const l = Math.hypot(nx, ny); nx /= l; ny /= l;
      const d = nx * P[v[0] * 3] + ny * P[v[0] * 3 + 1];
      let g = groups.find((q) => q.nx * nx + q.ny * ny > 0.9995 && Math.abs(q.d - d) < 0.03);
      if (!g) groups.push((g = { nx, ny, d, tris: [] }));
      g.tris.push({ p: v.map((w) => [-g!.ny * P[w * 3] + g!.nx * P[w * 3 + 1], P[w * 3 + 2]] as P2), part });
    }
    interface Seg { g: Group; u0: number; u1: number; tris: { p: P2[]; part: number }[]; f: Frame }
    const segs: Seg[] = [];
    for (const g of groups) {
      const sorted = [...g.tris].sort((a, c) => Math.min(...a.p.map((q) => q[0])) - Math.min(...c.p.map((q) => q[0])));
      let cur: Seg | null = null;
      for (const t of sorted) {
        const lo = Math.min(...t.p.map((q) => q[0])), hi = Math.max(...t.p.map((q) => q[0]));
        if (cur && lo < cur.u1 + 0.05) { cur.u1 = Math.max(cur.u1, hi); cur.tris.push(t); }
        else segs.push((cur = { g, u0: lo, u1: hi, tris: [t], f: { ox: g.nx * g.d, oy: g.ny * g.d, ux: -g.ny, uy: g.nx, nx: g.nx, ny: g.ny } }));
      }
    }
    const corner = (s: Seg, right: boolean): [number, number] => { const u = right ? s.u1 : s.u0; return [s.f.ox + s.f.ux * u, s.f.oy + s.f.uy * u]; };
    const segTop = (s: Seg, right: boolean) => topAt(s.tris.map((t) => t.p), right ? s.u1 - 0.01 : s.u0 + 0.01);
    /** how a wall's skin ends: mitred to the neighbour round the corner, or returned to the wall */
    const endOf = (s: Seg, right: boolean): End => {
      const c = corner(s, right), myTop = segTop(s, right), zmin = Math.min(...s.tris.flatMap((t) => t.p.map((q) => q[1])));
      for (const o of segs) {
        if (o === s || o.g.nx * s.g.nx + o.g.ny * s.g.ny > 0.98) continue;
        for (const r of [false, true]) {
          const q = corner(o, r);
          if (Math.hypot(q[0] - c[0], q[1] - c[1]) > 0.08) continue;
          const cos = o.g.nx * s.g.nx + o.g.ny * s.g.ny;
          const tan = Math.min(2, Math.sqrt((1 - cos) / Math.max(1e-4, 1 + cos)));
          const side = o.g.nx * s.f.ux + o.g.ny * s.f.uy; // the neighbour faces right (+) or left (-) of this wall
          const convex = right ? side > 0 : side < 0;
          const oTop = segTop(o, r);
          return { k: convex ? tan : -tan, ret: convex && myTop - oTop > 0.3 ? [oTop, myTop] : null };
        }
      }
      return { k: 0, ret: [zmin, myTop] };
    };

    const units: Unit[] = [];
    for (const s of segs) {
      if (s.u1 - s.u0 < 0.6) continue;
      const polys = s.tris.map((t) => t.p);
      // the wall's top, sampled: peaks with a fall of 0.8 m between them are separate gables
      const n = Math.max(2, Math.round((s.u1 - s.u0) / 0.25));
      const us = Array.from({ length: n + 1 }, (_, i) => s.u0 + 0.03 + ((s.u1 - s.u0 - 0.06) * i) / n);
      const zs = us.map((u) => topAt(polys, u));
      const cuts: number[] = [];
      let dir = 1, hi = zs[0], lo = zs[0], loI = 0, peaks = 0;
      for (let i = 1; i <= n; i++) {
        if (dir > 0) { if (zs[i] > hi) hi = zs[i]; else if (zs[i] < hi - 0.8) { peaks++; dir = -1; lo = zs[i]; loI = i; } }
        else if (zs[i] < lo) { lo = zs[i]; loI = i; } else if (zs[i] > lo + 0.8) { if (peaks) cuts.push(us[loI]); dir = 1; hi = zs[i]; }
      }
      // and where two houses meet under one footprint (lakefront-houses.ts, SPLITS)
      const facing = (THREE.MathUtils.radToDeg(Math.atan2(s.g.nx, s.g.ny)) + 360) % 360;
      for (const f of SPLITS[b.osm] ?? []) {
        if (angle(f.bearing, facing) > 12 || Math.abs(s.f.uy) < 0.2) continue;
        const u = (f.north - s.f.oy) / s.f.uy;
        if (u > s.u0 + 1 && u < s.u1 - 1 && !cuts.some((c) => Math.abs(c - u) < 1)) cuts.push(u);
      }
      cuts.sort((a, c) => a - c);
      const edges = [s.u0, ...cuts, s.u1];
      for (let j = 0; j < edges.length - 1; j++) {
        const ua = edges[j], ub = edges[j + 1];
        if (ub - ua < 0.6) continue;
        const tris: P2[][] = [], parts: number[] = [];
        for (const t of s.tris) { const p = edges.length > 2 ? band(t.p, 0, ua, ub) : t.p; if (p.length >= 3 && area(p) > 1e-4) { tris.push(p); parts.push(t.part); } }
        if (!tris.length) continue;
        const pts = tris.flat();
        const zmin = Math.min(...pts.map((q) => q[1]));
        const apex = pts.reduce((a, q) => (q[1] > a[1] ? q : a), pts[0]);
        const tl = topAt(tris, ua + 0.05), tr = topAt(tris, ub - 0.05);
        const eave = Math.min(tl, tr);
        const mid: [number, number] = [s.f.ox + s.f.ux * (ua + ub) / 2, s.f.oy + s.f.uy * (ua + ub) / 2];
        const bearing = (THREE.MathUtils.radToDeg(Math.atan2(s.g.nx, s.g.ny)) + 360) % 360;
        const style = styleFor(b.osm, b.seed, b.area, b.eave - b.ground, mid[1]);
        const base = b.ground + 0.25;
        const line = style.mansard ? b.eave - 0.25 : eave;
        const span = line - (style.mansard ?? 0) - base - 0.1;
        let storeys = style.storeys ?? Math.max(1, Math.round((span - 0.05) / 2.85));
        if (!style.storeys) { if (span / storeys > 3.5) storeys++; else if (span / storeys < 2.35 && storeys > 1) storeys--; }
        units.push({
          f: s.f, bearing, u0: ua, u1: ub, tris, parts, zmin, eave, line, apexU: apex[0], apexZ: apex[1],
          gabled: apex[1] - Math.max(tl, tr) > 0.8 && apex[0] > ua + 0.8 && apex[0] < ub - 0.8,
          endL: j === 0 ? endOf(s, false) : null, endR: j === edges.length - 2 ? endOf(s, true) : null,
          style, base, storeys, sh: Math.max(2.3, span / storeys), lake: Math.cos(rad(bearing - LAKE)),
          holes: [], galleries: [], bays: [],
        });
      }
    }
    if (!units.length) return;

    const at = (u: Unit, uu: number, d: number): [number, number] => [u.f.ox + u.f.ux * uu + u.f.nx * d, u.f.oy + u.f.uy * uu + u.f.ny * d];
    const clear = (u: Unit, uu: number, z: number, reach: number) => solid.ray([...at(u, uu, 0.3), z], [u.f.nx, u.f.ny, 0], reach) === Infinity;
    const ground = (u: Unit, uu: number, d = 0.5) => groundAt(...at(u, uu, d));
    const floorZ = (u: Unit, k: number) => (k <= u.storeys ? u.base + k * u.sh : u.base + u.storeys * u.sh + (k - u.storeys) * 2.6);

    // ---- galleries: where the house's notes put them, or along the front that faces the lake
    for (const u of units) {
      const len = u.u1 - u.u0;
      let wants: { floors: number[]; from: number; to: number; centred?: number }[] = [];
      if (Array.isArray(u.style.galleries)) {
        wants = u.style.galleries.filter((s) => angle(s.bearing, u.bearing) < 25 && len >= (s.minLen ?? 4)).map((s) => ({ floors: s.floors, from: s.from ?? 0, to: s.to ?? 1, centred: s.centred }));
      } else if (u.style.galleries === 'front') {
        const score = (q: Unit) => (q.style === u.style && q.storeys >= 2 ? (q.u1 - q.u0) * Math.max(0, q.lake) : 0);
        const best = units.reduce((a, q) => (score(q) > score(a) ? q : a), units[0]);
        if (best === u && score(u) > 3.5 && len >= 4.5) wants = [{ floors: u.storeys >= 3 ? [1, 2] : [1], from: 0, to: 1 }];
      }
      for (const w of wants) {
        for (const k of w.floors) {
          if (k > u.storeys || (k === u.storeys && !u.gabled && !u.style.mansard)) continue;
          const z = floorZ(u, k);
          let a = w.centred ? u.apexU - w.centred / 2 : u.u0 + 0.2 + w.from * (len - 0.4);
          let c = w.centred ? u.apexU + w.centred / 2 : u.u0 + 0.2 + w.to * (len - 0.4);
          // the longest stretch with wall behind it, air in front of it and the ground well under it
          let bestA = 0, bestB = -1, runA = NaN;
          const step = 0.4, m = Math.floor((c - a) / step);
          for (let i = 0; i <= m + 1; i++) {
            const uu = a + i * step;
            const ok = i <= m && covered(u.tris, uu - 0.2, uu + 0.2, z - 0.2, z + 1.9) > 0.985 && clear(u, uu, z + 0.6, 1.7) && clear(u, uu, z - 0.1, 1.7) && ground(u, uu, 0.9) < z - 2.0;
            if (ok && Number.isNaN(runA)) runA = uu;
            if (!ok && !Number.isNaN(runA)) { if (uu - step - runA > bestB - bestA) { bestA = runA; bestB = uu - step; } runA = NaN; }
          }
          a = bestA; c = bestB;
          if (c - a < 2.2) continue;
          u.galleries.push({ z, a, b: c, top: 0, lowest: false, wide: c - a > 0.75 * len });
        }
      }
      u.galleries.sort((p, q) => p.z - q.z);
      u.galleries.forEach((g, i) => {
        const above = u.galleries[i + 1];
        g.lowest = i === 0;
        if (above && above.z - g.z < 3.8 && above.a <= g.a + 0.3 && above.b >= g.b - 0.3) g.top = above.z - 0.16;
        else {
          // up to the soffit if the roof stands over it
          const hit = solid.ray([...at(u, (g.a + g.b) / 2, T + DEPTH - 0.08), g.z + 1.1], [0, 0, 1], 3.6);
          g.top = hit === Infinity ? g.z + 1.02 : g.z + 1.1 + hit;
        }
      });
    }

    // ---- openings, floor by floor and bay by bay
    let door = false;
    for (const u of units) {
      const st = u.style, len = u.u1 - u.u0;
      if (len < 1.5) continue;
      const mid = (u.u0 + u.u1) / 2;
      const centre = u.gabled && Math.abs(u.apexU - mid) < 0.2 * len ? u.apexU : mid;
      const zM = st.mansard ? u.line - st.mansard : Infinity;
      for (let k = 0; k < u.storeys + 3; k++) {
        const attic = k >= u.storeys;
        if (attic && (!u.gabled || st.mansard)) break;
        const zf = floorZ(u, k);
        if (zf + 1.9 > u.apexZ) break;
        const shop = k === 0 && !!st.shop && u.lake > 0.2;
        let w = attic ? st.win * 0.88 : st.win;
        const h = shop ? Math.min(u.sh - 1.0, 2.0) : attic ? 1.05 : clamp(u.sh - 1.45, 1.0, 1.5);
        const sill = zf + (shop ? 0.5 : attic ? 0.75 : 0.9);
        const usable = len - 1.6;
        let count = usable < w ? (len >= w + 1.0 ? 1 : 0) : Math.max(1, Math.round(usable / st.bay));
        if (!count) continue;
        let bw = Math.max(usable, w) / count;
        while (count > 1 && bw < w + 0.55) { count--; bw = usable / count; }
        if (shop) w = clamp(bw - 0.9, w, 2.1);
        if (k === 1 || (k === 0 && !u.bays.length)) u.bays = Array.from({ length: count }, (_, i) => centre + (i - (count - 1) / 2) * bw);
        for (let i = 0; i < count; i++) {
          const c = centre + (i - (count - 1) / 2) * bw;
          const seed = Math.floor(rnd(b.seed, 100 + units.indexOf(u) * 97 + k * 13 + i) * 1e6);
          // one door a house, on a front toward the lake
          if (k === 0 && !door && u.lake > 0.1 && !shop && i === Math.floor(count / 2)) {
            const gz = ground(u, c) + 0.06;
            if (Math.abs(gz - zf) < 1.3 && covered(u.tris, c - 0.85, c + 0.85, gz - 0.05, gz + 2.5) > 0.999 && clear(u, c, gz + 1.2, 1.4)) {
              u.holes.push({ u0: c - 0.55, u1: c + 0.55, z0: gz, z1: gz + 2.12, kind: 'door', shutters: false, seed });
              door = true;
              continue;
            }
          }
          if (sill + h > zM - 0.25) continue;
          if (covered(u.tris, c - w / 2 - 0.3, c + w / 2 + 0.3, sill - 0.3, sill + h + 0.4) < 0.999) continue;
          if (sill < ground(u, c) + 0.7) continue;
          if (!clear(u, c, sill + h / 2, 1.4) || !clear(u, c - w / 2, sill + 0.1, 1.4) || !clear(u, c + w / 2, sill + 0.1, 1.4) || !clear(u, c, sill + h - 0.05, 1.4)) continue;
          const shutters = !shop && st.shutter !== null && !st.timberWalls && bw > 2 * w + 0.45 && !(st.upper && k > 0) &&
            covered(u.tris, c - w - 0.15, c + w + 0.15, sill - 0.1, sill + h + 0.1) > 0.999;
          u.holes.push({ u0: c - w / 2, u1: c + w / 2, z0: sill, z1: sill + h, kind: shop ? 'shop' : 'window', shutters, seed });
        }
      }
    }

    for (const u of units) {
      skin(u);
      for (const h of u.holes) opening(u.f, h, T, G, u.style, wallOf(u, (h.z0 + h.z1) / 2, h.z0 > u.eave ? 1 : 0));
      for (const g of u.galleries) gallery(u, g);
      if (u.style.upper || u.style.timberWalls) {
        for (let k = 1; k <= u.storeys; k++) {
          const z = floorZ(u, k) - 0.12;
          if (covered(u.tris, u.u0 + 0.05, u.u1 - 0.05, z - 0.12, z + 0.12) > 0.995) out.box(u.f, u.u0 - Math.max(0, u.endL?.k ?? 0) * T, u.u1 + Math.max(0, u.endR?.k ?? 0) * T, z - 0.09, z + 0.09, T, T + 0.03, PLAIN, C(u.style.barge ?? u.style.timber, 0.7), { under: 0.7 });
        }
      }
      timbers(u);
      if (u.style.mansard) mansardDormers(u);
      if (u.style.banners !== undefined && angle(u.style.banners, u.bearing) < 25 && u.u1 - u.u0 > 6 && !u.gabled) {
        for (const t of [0.3, 0.56]) {
          const c = u.u0 + (u.u1 - u.u0) * t;
          if (clear(u, c, u.eave - 2, 1.2)) out.box(u.f, c - 0.36, c + 0.36, u.eave - 3.5, u.eave - 0.9, T + 0.07, T + 0.1, PLAIN, C(0xb3261e), { no: 'k' });
        }
      }
    }
    roofDormers();
    chimneys();
    roofSkin();

    /** what the wall is made of at a height: [part, colour] */
    function wallOf(u: Unit, z: number, srcPart: number): [number, THREE.Color] {
      const st = u.style;
      if (st.mansard && z > u.line - st.mansard) return [ROOF, C(st.roof ?? 0x5c7c93)];
      if (st.timberWalls) return [BOARDS, C(st.wall)];
      if (srcPart === 1 && z > u.eave - 0.02) return st.gable === 'boards' ? [BOARDS, C(st.upper ?? st.timber, 0.95)] : [WALL, C(st.wall)];
      if (st.upper && z > u.base + u.sh - 0.12) return [BOARDS, C(st.upper)];
      return [WALL, C(st.wall)];
    }

    /** the wall's skin: its triangles again, T out, cut into bands round the openings */
    function skin(u: Unit) {
      const st = u.style, f = u.f;
      const zM = st.mansard ? u.line - st.mansard : Infinity;
      const flare = 0.42;
      const level = Math.abs(topAt(u.tris, u.u0 + 0.05) - topAt(u.tris, u.u1 - 0.05)) < 0.4;
      const eaveShade = !u.gabled && level && !st.mansard;
      const wide = u.galleries.filter((g) => g.wide);
      const zc = new Set<number>([-1e9, 1e9, u.zmin + 0.5 + 1.19, u.eave]);
      for (const h of u.holes) { zc.add(h.z0); zc.add(h.z1); }
      if (st.upper) zc.add(u.base + u.sh - 0.12);
      if (st.mansard) zc.add(zM);
      if (eaveShade) zc.add(u.eave - 0.7);
      for (const g of wide) { zc.add(g.z - 0.16); zc.add(g.z - 1.1); if (g.top > g.z + 1.6) zc.add(g.top); }
      const cuts = [...zc].sort((a, c) => a - c).filter((z, i, a) => i === 0 || z - a[i - 1] > 1e-3);
      const kL = u.endL?.k ?? 0, kR = u.endR?.k ?? 0;
      const dAt = (z: number, above: boolean) => (above ? T + flare * clamp(1 - (z - zM) / st.mansard!, 0, 1) : T);
      const emit = (p: P2[], srcPart: number) => {
        if (p.length < 3 || area(p) < 1e-5) return;
        const cz = p.reduce((a, q) => a + q[1], 0) / p.length;
        const above = cz > zM;
        const [part, col] = wallOf(u, cz, srcPart);
        const pts = p.map(([uu, z]): V3 => {
          const d = dAt(z, above);
          return [uu + (Math.abs(uu - u.u0) < 0.02 ? -kL * d : Math.abs(uu - u.u1) < 0.02 ? kR * d : 0), z, d];
        });
        const cols = p.map(([, z]) => {
          let k = 1;
          if (eaveShade && cz > u.eave - 0.7) k *= 1 - 0.24 * clamp((z - (u.eave - 0.7)) / 0.7, 0, 1);
          for (const g of wide) {
            if (cz < g.z - 0.16 && cz > g.z - 1.1) k *= 1 - 0.22 * clamp((z - (g.z - 1.1)) / 0.94, 0, 1);
            else if (g.top > g.z + 1.6 && cz > g.z - 0.16 && cz < g.top) k *= 0.72;
          }
          return k === 1 ? col : col.clone().multiplyScalar(k);
        });
        const a = Math.atan(flare / (st.mansard ?? 1));
        out.poly(f, pts, above ? [0, Math.sin(a), Math.cos(a)] : [0, 0, 1], part, cols, part === WALL ? (q) => [q[0], clamp(q[1] - u.zmin - 0.5, 0, 1.19)] : undefined);
      };
      u.tris.forEach((t, ti) => {
        for (let i = 0; i < cuts.length - 1; i++) {
          const za = cuts[i], zb = cuts[i + 1];
          const p = band(t, 1, za, zb);
          if (p.length < 3) continue;
          const hs = u.holes.filter((h) => h.z0 <= za + 1e-3 && h.z1 >= zb - 1e-3).sort((a, c) => a.u0 - c.u0);
          if (!hs.length) { emit(p, u.parts[ti]); continue; }
          let left = -1e9;
          for (const h of hs) { emit(band(p, 0, left, h.u0), u.parts[ti]); left = h.u1; }
          emit(clip(p, 0, left, true), u.parts[ti]);
        }
      });
      // where the skin has no neighbour to meet, it turns back to the wall
      const ret = (e: End | null, uu: number, sign: number) => {
        if (!e?.ret) return;
        const [z0, z1] = e.ret, x = uu + sign * e.k * T;
        const [part, col] = wallOf(u, (z0 + z1) / 2, 0);
        out.poly(f, [[x, z0, 0], [x, z0, T], [x, z1, T], [x, z1, 0]], [sign, 0, 0], part === ROOF ? PLAIN : part, col, part === WALL ? () => [0, 1.19] : undefined);
      };
      ret(u.endL, u.u0, -1);
      ret(u.endR, u.u1, 1);
      // the mansard's foot: a pale cornice under the slate
      if (st.mansard) out.box(f, u.u0 - Math.max(0, kL) * (T + 0.5), u.u1 + Math.max(0, kR) * (T + 0.5), zM - 0.24, zM + 0.03, T, T + 0.5, PLAIN, C(0xefe9da), { under: 0.7 });
    }

    /** a window, a shop window or a door: reveal, sill, frame, bars, glass, shutters. `dw` the wall's face, `dg` the glass. */
    function opening(f: Frame, h: Hole, dw: number, dg: number, st: Style, wall: [number, THREE.Color]) {
      const { u0, u1, z0, z1 } = h, w = u1 - u0, ht = z1 - z0;
      const timberWall = wall[0] !== WALL;
      const jamb = timberWall ? C(st.frame, 0.8) : wall[1].clone().multiplyScalar(0.66);
      out.poly(f, [[u0, z0, dw], [u0, z0, dg], [u0, z1, dg], [u0, z1, dw]], [1, 0, 0], PLAIN, jamb);
      out.poly(f, [[u1, z0, dg], [u1, z0, dw], [u1, z1, dw], [u1, z1, dg]], [-1, 0, 0], PLAIN, jamb);
      out.poly(f, [[u0, z1, dg], [u1, z1, dg], [u1, z1, dw], [u0, z1, dw]], [0, -1, 0], PLAIN, jamb);
      const frame = C(st.frame), fd = dg + 0.03, fw = h.kind === 'window' ? 0.065 : 0.09;
      const strip = (a: number, c: number, e: number, g: number, d: number, col: THREE.Color) => out.poly(f, [[a, e, d], [c, e, d], [c, g, d], [a, g, d]], [0, 0, 1], PLAIN, col);
      if (h.kind === 'door') {
        out.poly(f, [[u0, z0, dg], [u1, z0, dg], [u1, z1, dg], [u0, z1, dg]], [0, 0, 1], BOARDS, C(st.timberWalls ? 0x4a3628 : st.timber, 0.8));
        strip(u0, u0 + fw, z0, z1, fd, frame); strip(u1 - fw, u1, z0, z1, fd, frame); strip(u0, u1, z1 - fw, z1, fd, frame);
        out.box(f, u0 - 0.15, u1 + 0.15, z0 - 0.3, z0, dw, dw + 0.38, 5, C(0xb9b4a8), { no: 'kb' });
        return;
      }
      out.poly(f, [[u0, z0, dw], [u1, z0, dw], [u1, z0 + 0.03, dg], [u0, z0 + 0.03, dg]], [0, 1, 0.25], PLAIN, timberWall ? C(st.frame, 0.9) : C(0xd9d5cb));
      // the glass: dark, a little of the sky toward its head; some rooms have a net curtain drawn
      const r = rnd(h.seed, 1);
      const dark = C(0x1c242c), sky = C(0x6f8296, 0.62), net = C(0x9a988f, 0.8);
      const zs = z0 + ht * (0.38 + 0.2 * rnd(h.seed, 2));
      const lower = r < 0.3 && h.kind === 'window' ? net : dark;
      const mix = dark.clone().lerp(sky, (zs - z0) / ht);
      out.poly(f, [[u0, z0, dg], [u1, z0, dg], [u1, zs, dg], [u0, zs, dg]], [0, 0, 1], PLAIN, lower === net ? net : [dark, dark, mix, mix]);
      out.poly(f, [[u0, zs, dg], [u1, zs, dg], [u1, z1, dg], [u0, z1, dg]], [0, 0, 1], PLAIN, [mix, mix, sky, sky]);
      strip(u0, u0 + fw, z0, z1, fd, frame); strip(u1 - fw, u1, z0, z1, fd, frame);
      strip(u0 + fw, u1 - fw, z1 - fw, z1, fd, frame); strip(u0 + fw, u1 - fw, z0, z0 + fw, fd, frame);
      const bar = 0.05, bd = dg + 0.02;
      if (h.kind === 'shop') {
        const n = w > 1.7 ? 2 : 1;
        for (let i = 1; i <= n; i++) strip(u0 + (w * i) / (n + 1) - bar / 2, u0 + (w * i) / (n + 1) + bar / 2, z0 + fw, z1 - fw, bd, frame);
        strip(u0 + fw, u1 - fw, z0 + ht * 0.74, z0 + ht * 0.74 + bar, bd, frame);
      } else {
        strip((u0 + u1 - bar) / 2, (u0 + u1 + bar) / 2, z0 + fw, z1 - fw, bd, frame);
        if (ht > 1.15) strip(u0 + fw, u1 - fw, z0 + ht * 0.66, z0 + ht * 0.66 + bar * 0.9, bd, frame);
        if (w > 0.95 && ht > 1.15) strip(u0 + fw, u1 - fw, z0 + ht * 0.33, z0 + ht * 0.33 + bar * 0.6, bd, frame);
      }
      // the sill board, and on the coloured houses a pale band round the opening
      out.box(f, u0 - 0.08, u1 + 0.08, z0 - 0.07, z0, dw, dw + 0.07, PLAIN, timberWall ? C(st.frame, 0.92) : C(0xdcd8ce), { under: 0.6 });
      if (st.surround && !timberWall) {
        const s = 0.13, d = dw + 0.012, pale = C(0xf3f0e8);
        strip(u0 - s, u0, z0 - 0.07, z1 + s, d, pale); strip(u1, u1 + s, z0 - 0.07, z1 + s, d, pale); strip(u0, u1, z1, z1 + s, d, pale);
      } else if (timberWall) {
        const s = 0.09, d = dw + 0.015;
        strip(u0 - s, u0, z0 - 0.07, z1 + s, d, frame); strip(u1, u1 + s, z0 - 0.07, z1 + s, d, frame); strip(u0, u1, z1, z1 + s, d, frame);
      }
      if (h.shutters && st.shutter !== null) {
        const sw = w / 2 - 0.01, col = C(st.shutter);
        out.box(f, u0 - 0.03 - sw, u0 - 0.03, z0, z1, dw, dw + 0.04, BOARDS, col, { across: true });
        out.box(f, u1 + 0.03, u1 + 0.03 + sw, z0, z1, dw, dw + 0.04, BOARDS, col, { across: true });
      }
    }

    /** a timber gallery: its floor on beams, posts, rails, a front of flat balusters or boards */
    function gallery(u: Unit, g: Gallery) {
      const f = u.f, st = u.style, t = C(st.timber), dark = C(st.timber, 0.78);
      const d0 = T, d1 = T + DEPTH, { z, a } = g, e = g.b;
      out.box(f, a, e, z - 0.16, z - 0.03, d0, d1, BOARDS, C(st.timber, 0.92), { across: true, under: 0.55 });
      const n = Math.max(1, Math.round((e - a) / 2.5));
      for (let i = 0; i <= n; i++) {
        const x = a + 0.07 + ((e - a - 0.14) * i) / n;
        out.box(f, x - 0.06, x + 0.06, z - 0.3, z - 0.16, d0, d1 + 0.06, PLAIN, dark, { no: 'kt', under: 0.7 });
        out.box(f, x - 0.06, x + 0.06, z - 0.03, g.top, d1 - 0.14, d1 - 0.02, PLAIN, t, { no: 'tb' });
        if (g.lowest && ground(u, x, 0.6) < z - 1.6) out.beam(f, [x, z - 1.05, d0], [x, z - 0.3, d1 - 0.25], 0.09, 0.1, PLAIN, dark);
        if (g.top > z + 1.6) for (const s of [-1, 1]) { const x2 = x + s * 0.5; if (x2 > a && x2 < e) out.sheet(f, [[x, g.top - 0.55, d1 - 0.08], [x2, g.top - 0.02, d1 - 0.08], [x2, g.top - 0.12, d1 - 0.08], [x, g.top - 0.68, d1 - 0.08]], [0, 0, 1], PLAIN, dark); }
      }
      // rails round the three open sides
      for (const [r0, r1, w] of [[z + 0.97, z + 1.05, 0.13], [z + 0.1, z + 0.16, 0.07]] as const) {
        out.box(f, a, e, r0, r1, d1 - 0.08 - w / 2, d1 - 0.08 + w / 2, PLAIN, dark, { no: '', under: 0.75 });
        out.box(f, a, a + 0.07, r0, r1, d0, d1 - 0.08, PLAIN, dark, { no: 'kf', under: 0.75 });
        out.box(f, e - 0.07, e, r0, r1, d0, d1 - 0.08, PLAIN, dark, { no: 'kf', under: 0.75 });
      }
      const zb = z + 0.16, zt = z + 0.97, df = d1 - 0.08;
      if (st.front === 'boards') {
        out.sheet(f, [[a, zb, df], [e, zb, df], [e, zt, df], [a, zt, df]], [0, 0, 1], BOARDS, t);
        for (const x of [a + 0.035, e - 0.035]) out.sheet(f, [[x, zb, d0], [x, zb, df], [x, zt, df], [x, zt, d0]], [x < (a + e) / 2 ? -1 : 1, 0, 0], BOARDS, t, (p) => [p[2], p[1]]);
      } else {
        const pitch = 0.145, wv = 0.1;
        const m = Math.floor((e - a - 0.2) / pitch);
        const x0 = (a + e) / 2 - (m * pitch) / 2;
        for (let i = 0; i <= m; i++) {
          const x = x0 + i * pitch, c = C(st.timber, 0.86 + 0.2 * rnd(b.seed, 500 + i));
          out.sheet(f, [[x - wv / 2, zb, df], [x + wv / 2, zb, df], [x + wv / 2, zt, df], [x - wv / 2, zt, df]], [0, 0, 1], PLAIN, c);
        }
        const ms = Math.floor((DEPTH - 0.25) / pitch);
        for (const x of [a + 0.035, e - 0.035]) for (let i = 0; i <= ms; i++) {
          const d = d0 + 0.1 + i * pitch;
          out.sheet(f, [[x, zb, d - wv / 2], [x, zb, d + wv / 2], [x, zt, d + wv / 2], [x, zt, d - wv / 2]], [x < (a + e) / 2 ? -1 : 1, 0, 0], PLAIN, t);
        }
      }
    }

    /** bargeboards and purlin ends on a gable's verges; rafter ends under an eave */
    function timbers(u: Unit) {
      const f = u.f, st = u.style, col = C(st.barge ?? st.timber, st.barge ? 1 : 0.8);
      const done = new Set<number>();
      const purlin = (x: number, z: number) => {
        const key = Math.round(x / 0.35);
        if (done.has(key)) return;
        done.add(key);
        out.box(f, x - 0.08, x + 0.08, z - 0.22, z - 0.01, T, 0.49, PLAIN, col, { no: 'kt', under: 0.7 });
      };
      for (let ti = 0; ti < u.tris.length; ti++) {
        const p = u.tris[ti];
        for (let i = 0; i < p.length; i++) {
          let lo = p[i], hi = p[(i + 1) % p.length];
          if (lo[1] > hi[1]) [lo, hi] = [hi, lo];
          const du = hi[0] - lo[0], dz = hi[1] - lo[1];
          if (Math.abs(du) < 0.5 || dz / Math.abs(du) < 0.2 || dz / Math.abs(du) > 2.6) continue;
          const mu = (lo[0] + hi[0]) / 2, mz = (lo[1] + hi[1]) / 2;
          if (topAt(u.tris, mu) > mz + 0.03) continue; // not the wall's top edge
          // a verge: the roof's slab just over the wall and half a metre out, open sky beyond it
          if (solid.ray([...at(u, mu, 0.3), mz - 0.1], [0, 0, 1], 0.6) === Infinity) continue;
          if (solid.ray([...at(u, mu, 0.85), mz - 0.3], [0, 0, 1], 3) !== Infinity) continue;
          const slope = dz / du; // signed: z per u
          const free = lo[0] < u.u0 + 0.05 ? !!u.endL : lo[0] > u.u1 - 0.05 ? !!u.endR : false;
          const ext = free ? 0.74 * Math.sign(-du) : 0;
          const a: P2 = [lo[0] + ext, lo[1] + ext * slope], c: P2 = hi;
          const d = 0.5 + 0.045;
          out.sheet(f, [[a[0], a[1] - 0.12, d], [c[0], c[1] - 0.12, d], [c[0], c[1] + 0.29, d], [a[0], a[1] + 0.29, d]], [0, 0, 1], PLAIN, col);
          const s = Math.sign(du);
          purlin(hi[0] - s * 0.1, hi[1] - 0.1 * Math.abs(slope));
          purlin(lo[0] + s * 0.14, lo[1] + 0.14 * Math.abs(slope));
          if (Math.abs(du) > 4.2) purlin(mu, mz);
        }
      }
      // rafter ends, and the roof's pitch over this wall
      if (u.gabled || u.u1 - u.u0 < 2.4 || st.mansard) return;
      const um = (u.u0 + u.u1) / 2;
      const hit = solid.ray([...at(u, um, 0.45), u.eave - 0.95], [0, 0, 1], 1.3, 3);
      if (hit === Infinity) return;
      const tanP = (topAt(u.tris, um) - (u.eave - 0.95 + hit)) / 0.45;
      if (tanP < -0.05 || tanP > 1.7) return;
      u.tanP = tanP;
      const n = Math.max(1, Math.round((u.u1 - u.u0 - 0.5) / 0.85));
      for (let i = 0; i <= n; i++) {
        const x = u.u0 + 0.25 + ((u.u1 - u.u0 - 0.5) * i) / n;
        const zt = topAt(u.tris, x);
        if (solid.ray([...at(u, x, 0.45), zt - 0.95], [0, 0, 1], 1.3, 3) === Infinity) continue;
        out.beam(f, [x, zt - T * tanP - 0.005, T], [x, zt - 0.66 * tanP - 0.005, 0.66], 0.09, 0.13, PLAIN, col);
      }
    }

    /** a gabled dormer: its front with a window at d = dF, cheeks and roof back to where `back(z)` says the roof is */
    function dormer(f: Frame, c: number, w: number, zb: number, zt: number, dF: number, back: (z: number) => number, st: Style, front: [number, THREE.Color], roof: THREE.Color, seed: number) {
      const u0 = c - w / 2, u1 = c + w / 2, rise = 0.62 * (w / 2 + 0.14), zr = zt + rise;
      const two = w > 2.4;
      const ww = two ? 0.85 : Math.min(0.95, w - 0.5), wh = Math.min(1.15, zt - zb - 0.5), ws = zb + 0.32;
      const holes: Hole[] = (two ? [c - w / 4, c + w / 4] : [c]).map((x, i) => ({ u0: x - ww / 2, u1: x + ww / 2, z0: ws, z1: ws + wh, kind: 'window' as const, shutters: false, seed: seed + i }));
      const face = (a: number, e: number, z0: number, z1: number) => out.poly(f, [[a, z0, dF], [e, z0, dF], [e, z1, dF], [a, z1, dF]], [0, 0, 1], front[0], front[1], front[0] === WALL ? () => [0, 1.19] : undefined);
      face(u0, u1, zb - 0.2, ws); face(u0, u1, ws + wh, zt);
      let left = u0;
      for (const h of holes) { face(left, h.u0, ws, ws + wh); left = h.u1; opening(f, h, dF, dF - 0.1, st, front); }
      face(left, u1, ws, ws + wh);
      out.poly(f, [[u0, zt, dF], [u1, zt, dF], [c, zr - 0.04, dF]], [0, 0, 1], front[0], front[1], front[0] === WALL ? () => [0, 1.19] : undefined);
      for (const [x, s] of [[u0, -1], [u1, 1]] as const) out.poly(f, [[x, zb - 0.2, dF], [x, zt, dF], [x, zt, back(zt)], [x, zb - 0.2, back(zb - 0.2)]], [s, 0, 0], front[0], front[1].clone().multiplyScalar(0.9), front[0] === WALL ? () => [0, 1.19] : (p) => [p[2], p[1]]);
      const ze = zt - 0.1, over = 0.16, sl = Math.hypot(rise + 0.1, w / 2 + over);
      for (const s of [-1, 1]) {
        const x = c + s * (w / 2 + over);
        out.sheet(f, [[x, ze, dF + over], [c, zr, dF + over], [c, zr, back(zr)], [x, ze, back(ze)]], [(s * (rise + 0.1)) / sl, (w / 2 + over) / sl, 0], ROOF, roof, (p) => [p[2], Math.hypot(p[0] - x, p[1] - ze)]);
        // the verge board on its front
        out.sheet(f, [[x, ze - 0.02, dF + over + 0.01], [c, zr - 0.02, dF + over + 0.01], [c, zr - 0.2, dF + over + 0.01], [x, ze - 0.2, dF + over + 0.01]], [0, 0, 1], PLAIN, C(st.barge ?? st.timber, 0.85));
      }
    }

    function mansardDormers(u: Unit) {
      const st = u.style, zM = u.line - st.mansard!;
      const len = u.u1 - u.u0, count = Math.max(1, Math.round((len - 2.4) / 3.4));
      for (let i = 0; i < count; i++) {
        const c = (u.u0 + u.u1) / 2 + (i - (count - 1) / 2) * ((len - 2.4) / count);
        if (covered(u.tris, c - 1, c + 1, zM + 0.3, zM + 3.4) < 0.999 || !clear(u, c, zM + 1.6, 1.6)) continue;
        dormer(u.f, c, 1.5, zM + 0.75, zM + 2.35, T + 0.66, () => T, st, [WALL, C(0xf0ecdf)], C(st.roof ?? 0x5c7c93, 0.9), i * 7 + Math.round(u.bearing));
      }
    }

    function roofDormers() {
      for (const u of units) {
        const st = u.style, len = u.u1 - u.u0;
        if (st.dormers === undefined || u.tanP === undefined || u.tanP < 0.4 || u.tanP > 1.5 || len < 5 || angle(st.dormers, u.bearing) > 60) continue;
        const tanP = u.tanP, w = 2.9, count = clamp(Math.floor(len / 6.5), 1, 2);
        const roofZ = (d: number) => u.eave + 0.25 - d * tanP;
        for (let i = 0; i < count; i++) {
          const c = (u.u0 + u.u1) / 2 + (i - (count - 1) / 2) * (len / count);
          const dF = -0.7, zb = roofZ(dF), zt = zb + 1.5, zr = zt + 0.62 * (w / 2 + 0.14);
          const back = (z: number) => -(z - u.eave - 0.25) / tanP;
          if (zr > b.ridge - 0.25) continue;
          const hit = solid.ray([...at(u, c, back(zr) - 0.15), zr + 3], [0, 0, -1], 6, 2);
          if (hit === Infinity || Math.abs(zr + 3 - hit - roofZ(back(zr) - 0.15)) > 0.4) continue;
          dormer(u.f, c, w, zb, zt, dF, back, st, [BOARDS, C(st.timber)], C(st.roof ?? 0x3d454a, 0.95), i * 5);
        }
      }
    }

    function chimneys() {
      const cands = units.filter((u) => u.tanP !== undefined && u.tanP > 0.25 && u.u1 - u.u0 > 4).sort((a, c) => c.u1 - c.u0 - (a.u1 - a.u0));
      const u = cands[0];
      if (!u) return;
      const n = u.style.chimneys ?? 1;
      for (let i = 0; i < n; i++) {
        const x = u.u0 + (u.u1 - u.u0) * (n === 1 ? 0.34 : 0.26 + 0.5 * i);
        // walk up the slope to the ridge
        let best = -Infinity, dR = 0;
        for (let d = -0.8; d > -14; d -= 0.4) {
          const h = solid.ray([...at(u, x, d), u.eave + 14], [0, 0, -1], 16, 2);
          const z = h === Infinity ? -Infinity : u.eave + 14 - h;
          if (z > best + 0.02) { best = z; dR = d; } else if (z < best - 0.3) break;
        }
        if (best < u.eave + 0.8 || dR > -1.6) continue;
        const d = dR + 0.95;
        const down = solid.ray([...at(u, x, d), best + 3], [0, 0, -1], 8, 2);
        if (down === Infinity || best + 3 - down < best - 1.4) continue;
        const zr = best + 3 - down, top = Math.max(zr + 1.25, best + 0.5);
        const col = C(0xd8d3c7);
        out.box(u.f, x - 0.36, x + 0.36, zr - 0.5, top, d - 0.28, d + 0.28, PLAIN, col, { no: 'b' });
        out.box(u.f, x - 0.43, x + 0.43, top, top + 0.08, d - 0.35, d + 0.35, PLAIN, C(0x4a4a48), { no: '' });
      }
    }

    /** the roof's own colour, where the photograph gives it: the fitted roof's top again, a thumb above it */
    function roofSkin() {
      for (let k = 0; k < b.index_count; k += 3) {
        const v = [I[b.first_index + k], I[b.first_index + k + 1], I[b.first_index + k + 2]];
        if (PT[v[0]] !== 2) continue;
        const n = [N[v[0] * 3], N[v[0] * 3 + 1], N[v[0] * 3 + 2]];
        const north = (P[v[0] * 3 + 1] + P[v[1] * 3 + 1] + P[v[2] * 3 + 1]) / 3;
        const roof = styleFor(b.osm, b.seed, b.area, b.eave - b.ground, north).roof;
        if (roof === undefined) continue;
        out.mapTri(v.map((w) => [P[w * 3] + n[0] * 0.05, P[w * 3 + 1] + n[1] * 0.05, P[w * 3 + 2] + n[2] * 0.05]), n, v.map((w) => [UV[w * 2], UV[w * 2 + 1]]), ROOF, C(roof));
      }
    }
  }

  if (!out.triangles) return null;
  const mat = townMaterial(env, THREE.FrontSide); // one-sided, as the fitted town (every polygon is wound to its normal)
  // from the orbit the depth buffer cannot tell the skin from the fitted wall behind it: the skin is drawn a
  // step nearer, so it is always the one seen
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = 0;
  mat.polygonOffsetUnits = -2;
  const mesh = new THREE.Mesh(out.b.geometry(), mat);
  mesh.name = 'lakefront';
  mesh.userData.triangles = out.triangles;
  return { object: mesh };
}
