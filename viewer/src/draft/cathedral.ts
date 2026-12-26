// THE BODY OF A GREAT GOTHIC CHURCH. The map draws one as fifty blocks, or as a single one, and tells how high each is. What was missing is all that makes a cathedral of
// them: between every two buttresses one tall window with its tracery, a pierced parapet and pinnacles along the eaves, gables with crockets and a cross. (Cologne's
// choir stood there like a row of concrete silos, Strasbourg like dark slabs, Segovia like a warehouse.)
import { ACCENT, BLANK, IRON, TRIM, type Mesh, type Pt } from './houses-mesh';
import { lancet, pinnacle } from './belfries';
import { near } from './helms';
import { westfront } from './westfront';
import { fronts } from './harmonic';
import type { Edge, House } from './houses-raise';

/** What a piece of it needs to know: from where on each of its walls can be seen, over the roofs of the pieces that stand before it, and which walls are buried altogether. */
export interface Gothic { /** for each wall, at places evenly along it */ bare: number[][]; pier: boolean; /** which wall holds the great rose, and which have the portals */ rose?: number; door?: number; /** where the portals of the west front stand, before which no buttress may (westfront.ts) */ shun?: { x: number; z: number; dx: number; dz: number; r: number }[]; /** its roof is laid with colored tiles in zigzags */ tiled?: boolean }

/** Great churches in one piece, or with flat towers, in countries where the rule does not look for them: latitude, longitude, metres round it. */
const BODIES: readonly (readonly [number, number, number])[] = [[40.95, -4.1253, 75], [42.5994, -5.5669, 70], [42.3407, -3.7044, 75], [40.9606, -5.6665, 80], [37.3858, -5.9932, 85], [39.8572, -4.0237, 85], [39.5675, 2.6483, 75], [41.3839, 2.1764, 65],
  [48.2085, 16.3731, 75]];
/** Of what stone, where the map's color is wrong or missing. */
const STONES: readonly (readonly [number, number, number, readonly [number, number, number]])[] = [[48.5818, 7.7511, 80, [0.42, 0.262, 0.2]], [40.95, -4.1253, 80, [0.5, 0.385, 0.235]], [48.2085, 16.3731, 75, [0.3, 0.275, 0.225]], [48.853, 2.35, 95, [0.49, 0.452, 0.378]],
  [37.3858, -5.9932, 95, [0.54, 0.44, 0.3]], [40.9606, -5.6665, 85, [0.53, 0.38, 0.22]], [42.3407, -3.7044, 85, [0.5, 0.47, 0.41]], [42.5994, -5.5669, 75, [0.5, 0.42, 0.31]], [39.8572, -4.0237, 90, [0.46, 0.4, 0.32]], [41.3839, 2.1764, 70, [0.36, 0.335, 0.29]]];

/** Roofs of colored tiles that everybody knows: Vienna's in zigzags of black, white, yellow and green. */
const TILED: readonly (readonly [number, number, number])[] = [[48.2085, 16.3731, 60]];
/** Those of them that stand near here. */
export const bodies = (lat: number, lon: number): Pt[] => near(BODIES, lat, lon);

export const top = (h: House): number => h.ground + h.eave;
export function within(p: number[], x: number, z: number): boolean {
  let on = false;
  for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) on = !on;
  return on;
}

/** Finds its west front: which wall in the middle of it has room for a rose, as in France and Spain, and where the portals are. */
function fronted(mine: House[], roses: boolean): void {
  const long = (h: House): number => h.area * (h.roof === 'gabled' ? 3 : 1) * (top(h) + h.rise - h.base) ** 1.5, nave = mine.filter((h) => h.gothic && h.area > 250 && h.edges.length >= 4).sort((p, q) => long(q) - long(p))[0]; // (the highest long roof; a transept's is lower or shorter)
  if (!nave) return;
  let e = nave.edges[0];
  for (const o of nave.edges) if (o.L > e.L) e = o;
  const s = e.dx > 0.25 || (Math.abs(e.dx) <= 0.25 && e.dz < 0) ? -1 : 1, ax = e.dx * s, az = e.dz * s; // (along the nave to the west)
  const walls = mine.flatMap((h) => (h.gothic ? h.edges.map((o, i) => { const x = o.x + (o.dx * o.L) / 2 - nave.x, z = o.z + (o.dz * o.L) / 2 - nave.z; return { h, i, L: o.L, face: -o.dz * ax + o.dx * az, far: x * ax + z * az, side: -x * az + z * ax, low: Math.min(...h.gothic!.bare[i]), foot: h.hung || Math.min(...h.gothic!.bare[i]) > Math.max(o.ga, o.gb) + 2 ? 0 : 1, top: top(h) }; }) : [])).filter((w) => w.face > 0.9 && w.L > 3.6 && w.far > 10);
  const best = (list: typeof walls): (typeof walls)[number] | undefined => list.sort((p, q) => q.far + q.L * 0.4 - (p.far + p.L * 0.4))[0];
  const doors = walls.filter((w) => w.foot), mid = best(doors.filter((w) => Math.abs(w.side) < 5)), eye = best(walls.filter((w) => Math.abs(w.side) < 5 && w.L > 6 && w.top - w.low > 14));
  if (mid) { mid.h.gothic!.door = mid.i; for (const t of [-1, 1]) { const o = best(doors.filter((w) => w.side * t > 6 && w.side * t < 27 && Math.abs(w.far - mid.far) < 9)); if (o && o.h !== mid.h) o.h.gothic!.door = o.i; } }
  if (eye && roses) eye.h.gothic!.rose = eye.i;
}
/** The ends of its transept: on either side of the nave the highest wall that comes down to the street. It has a portal and a wheel of its own, and no row of windows. */
function crossed(mine: House[]): void {
  const some = mine.filter((h) => h.gothic && !h.belfry), all = some.reduce((s, h) => s + h.area, 0), high = Math.max(...some.filter((h) => h.area > 300).map(top));
  if (some.length < 6 || all < 2500 || some.some((h) => h.west)) return;
  const x = some.reduce((s, h) => s + h.x * h.area, 0) / all, z = some.reduce((s, h) => s + h.z * h.area, 0) / all, sum = (f: (e: Edge) => number): number => some.reduce((s, h) => s + h.edges.reduce((q, e) => q + f(e), 0), 0);
  let a = 0.5 * Math.atan2(sum((e) => 2 * e.dx * e.dz * e.L), sum((e) => (e.dx * e.dx - e.dz * e.dz) * e.L)); // (most of its walls run along the nave)
  if (Math.abs(Math.cos(a)) < 0.6) a += Math.PI / 2; // (and that lies east and west)
  const ax = Math.cos(a), az = Math.sin(a);
  for (const s of [-1, 1]) {
    const w = some.flatMap((h) => h.edges.map((e, i) => { const mx = e.x + (e.dx * e.L) / 2 - x, mz = e.z + (e.dz * e.L) / 2 - z; return { h, i, L: e.L, face: s * (e.dz * az + e.dx * ax), far: s * (-mx * az + mz * ax), at: mx * ax + mz * az, along: Math.abs(mx * ax + mz * az), low: Math.min(...h.gothic!.bare[i]) - Math.max(e.ga, e.gb), top: top(h) }; }))
      .filter((o) => o.face > 0.9 && o.L > 8 && o.L < 24 && !o.h.hung && o.top - o.h.ground > 0.6 * (high - o.h.ground) && o.far > 12 && o.along < 45 && o.h.gothic!.door === undefined).sort((p, q) => q.top + q.far * 0.4 - (p.top + p.far * 0.4))[0];
    if (!w) continue;
    if (w.low < 1.5) { w.h.gothic!.door = w.i; w.h.gothic!.rose = w.i; continue; }
    // (where lower pieces stand before it: its front goes up from the street as one, before all of them)
    const far = Math.max(...some.flatMap((h) => (h.hung ? [] : h.edges.map((e, i) => { const mx = e.x + (e.dx * e.L) / 2 - x, mz = e.z + (e.dz * e.L) / 2 - z; return s * (e.dz * az + e.dx * ax) > 0.9 && Math.abs(mx * ax + mz * az - w.at) < e.L / 2 - 2 && Math.min(...h.gothic!.bare[i]) - Math.max(e.ga, e.gb) < 1.5 ? s * (-mx * az + mz * ax) : 0; }))), 0);
    if (far < w.far - 6 || far > w.far + 16) continue;
    const m = Math.max(far, w.far) + 0.4; w.h.cross = { x: x + ax * w.at - az * m * s, z: z + az * w.at + ax * m * s, nx: -az * s, nz: ax * s, half: Math.min(9.5, w.L / 2), top: w.top, deep: Math.abs(far - w.far) + 1 };
    for (const h of some) (h.gothic!.shun ??= []).push({ x: w.h.cross.x, z: w.h.cross.z, dx: w.h.cross.nz, dz: -w.h.cross.nx, r: w.h.cross.half + 1.6 });
  }
}
/** Does one of its walls run through here? */
const flush = (h: House, x: number, z: number): boolean => h.edges.some((e) => { const u = (x - e.x) * e.dx + (z - e.z) * e.dz; return u > -0.3 && u < e.L + 0.3 && Math.abs((x - e.x) * e.dz - (z - e.z) * e.dx) < 0.35; });

/** What the map tells wrongly of such a church, mended before its towers are looked for: the height of the whole on its smallest scraps, and a spire cut into slices. */
export function mended(all: House[], some: House[]): void {
  const high = Math.max(0, ...some.map(top));
  for (const h of some) if (!h.hung && h.eave > 40 && h.eave > 12 * Math.sqrt(h.area) && h.rise < 2 * Math.sqrt(h.area) && top(h) > high - 6) { h.eave = Math.min(9, 3 + Math.sqrt(h.area)); h.roof = 'flat'; h.rise = 0; }
  const gone = new Set<House>();
  // a rod in the air over a tower is what its roof ends in: the roof goes up to it (Utrecht's Dom had a gray box over its lantern)
  for (const h of some) if (h.hung && h.roof === 'flat' && h.area < 8 && top(h) - h.foot > 2.5) {
    const b = some.filter((o) => o !== h && o.area > 5 * h.area && o.area < 700 && h.foot - top(o) > 1.5 && h.foot - top(o) < 1.2 * Math.sqrt(o.area) && Math.hypot(o.x - h.x, o.z - h.z) < 2).sort((p, q) => top(q) - top(p))[0];
    if (b && !some.some((o) => o !== h && o !== b && o.foot < h.foot && top(o) > top(b) + 1 && within(o.rings[0], h.x, h.z))) { b.rise = Math.max(b.rise, top(h) - top(b)); b.roof = 'pyramidal'; gone.add(h); }
  }
  for (const b of [...some].sort((p, q) => q.area - p.area)) if (b.area > 30 && b.area < 330 && !gone.has(b)) {
    let last = b, n = 0;
    const on: House[] = [];
    for (;;) { // (each slice thinner than the one it lies on, no higher than a room or two)
      const next = some.filter((o) => o !== last && !on.includes(o) && o.hung && o.area < last.area * 0.82 && o.foot - top(last) > -1.6 && o.foot - top(last) < (last.area < 0.2 * b.area ? 9 : 1.6) && o.eave + o.ground - o.foot < 8 && Math.hypot(o.x - b.x, o.z - b.z) < 2).sort((p, q) => q.area - p.area)[0];
      if (!next) break;
      on.push(next); last = next; n++;
    }
    if (n < 4 || last.area > b.area * 0.2) continue;
    // (and where the map leaves out what bears it, it goes down to the roof below: Strasbourg's octagon was eight turrets round nothing)
    if (b.hung) { const under = Math.max(b.ground, ...some.filter((o) => o !== b && !gone.has(o) && !on.includes(o) && o.area > b.area && top(o) < b.foot + 1 && within(o.rings[0], b.x, b.z)).map(top)); if (under < b.foot - 2) b.foot = under; }
    b.rise = top(last) + last.rise - top(b) + 1.5; b.roof = 'pyramidal';
    for (const o of on) gone.add(o);
    for (const o of all) if (o !== b && o.hung && o.foot > top(b) + 0.5 * b.rise && o.area < 12 && Math.hypot(o.x - b.x, o.z - b.z) < 3) gone.add(o); // (and the ball on its tip)
    for (const o of some) if (o !== b && o.hung && o.foot > top(b) - 8 && top(o) <= top(b) + 1 && Math.hypot(o.x - b.x, o.z - b.z) < 2) gone.add(o); // (and the slab laid round its foot)
  }
  for (const h of some) if (h.hung && h.roof === 'flat' && h.area < 9 && top(h) - h.foot > 14) { h.roof = 'pyramidal'; h.rise = 1.9 * Math.sqrt(h.area); } // (a stair turret ends in a point)
  if (gone.size) { all.splice(0, all.length, ...all.filter((h) => !gone.has(h))); some.splice(0, some.length, ...some.filter((h) => !gone.has(h))); }
}

/** Which pieces are of a Gothic body. `great` are the great towers. */
export function gothic(all: House[], great: House[], lat: number, lon: number, roses: boolean, tiles: boolean): void {
  const k = 111195 * Math.cos((lat * Math.PI) / 180), at = (h: House, list: typeof BODIES): boolean => list.some(([a, b, r]) => Math.hypot((b - lon) * k - h.x, (lat - a) * 111195 - h.z) < r);
  const own = all.filter((h) => h.use === 'church' && !h.fort && !h.marble && h.far < 2 && h.rings.length > 0), domed = all.filter((h) => h.use === 'church' && h.far < 2).filter((h) => /^(dome|onion)$/.test(h.roof) && h.area > 60 && !great.some((t) => Math.hypot(t.x - h.x, t.z - h.z) < 130 && top(h) + h.rise - h.base < 0.72 * (top(t) + t.rise - t.base))); // (the round end of a choir, told as an onion, is no dome: Notre-Dame)
  for (const h of own) if (h.roof === 'onion' && !domed.includes(h) && h.area > 60 && h.area < 400) { h.roof = 'pyramidal'; h.rise = Math.min(h.rise, 1.1 * Math.sqrt(h.area)); }
  const mine = own.filter((h) => (at(h, BODIES) || (!domed.some((d) => Math.hypot(d.x - h.x, d.z - h.z) < 70) && great.some((t) => t.area > 12 && Math.hypot(t.x - h.x, t.z - h.z) < 105))));
  if (mine.length > 420) return;
  for (const h of mine) {
    const s = STONES.find(([a, b, r]) => Math.hypot((b - lon) * k - h.x, (lat - a) * 111195 - h.z) < r);
    if (s) { s[3].forEach((v, i) => { h.facts[i] = v; h.facts[8 + i] = Math.min(0.62, v * 1.12); if (!/^(dome|onion)$/.test(h.roof)) h.facts[16 + i] = [0.075, 0.048, 0.032][i]; else if (h.area < 60) h.facts[16 + i] = v; /* (a dome wears this color, a door as well) */ if (h.area < 60 && h.roof !== 'flat') h.facts[4 + i] = v; }); h.facts[3] = 19; if (h.area < 60 && h.roof !== 'flat') h.facts[7] = 18; /* (its needles are of stone as well) */ }
    else { // (one church is of one stone, whatever color the map gives a scrap of it)
      const t = [...great].sort((p, q) => Math.hypot(p.x - h.x, p.z - h.z) - Math.hypot(q.x - h.x, q.z - h.z))[0];
      if (t && t !== h && !h.belfry && (t.facts[3] === 19 || t.facts[3] === 16)) for (const i of [0, 1, 2, 3, 8, 9, 10]) h.facts[i] = t.facts[i];
    }
    const f = h.facts;
    if (h.roof === 'flat') { f[4] = 0.2; f[5] = 0.198; f[6] = 0.195; f[7] = 14; } // (lead or stone flags, never red tiles)
    else if (!tiles && f[4] > 1.45 * f[6]) { f[4] = 0.105; f[5] = 0.112; f[6] = 0.122; f[7] = 21; } // (north of the Alps a cathedral's roof is of lead, copper or slate, whatever the houses round it have)
    if (h.belfry || h.open) continue;
    h.dome = ''; // (its towers are on the map)
    const y1 = top(h);
    h.gothic = { pier: h.area < 48 && Math.max(...h.edges.map((e) => e.L)) < 0.3 * (y1 - h.foot) && Math.min(...h.edges.map((e) => e.L)) > 1.6 && y1 - h.foot > 1.6 * Math.sqrt(h.area), bare: h.edges.map((e) => {
      const n = Math.min(40, Math.max(1, Math.round(e.L / 3.2))), from = h.hung ? h.foot : Math.max(e.ga, e.gb);
      return Array.from({ length: n }, (_, i) => {
        const u = (e.L * (i + 0.5)) / n, x = e.x + e.dx * u, z = e.z + e.dz * u;
        let y = from;
        for (const o of mine) {
          if (o === h || o.foot > y + 2 || Math.abs(o.x - x) > 90 || Math.abs(o.z - z) > 90) continue;
          if (within(o.rings[0], x - e.dz * 0.9, z + e.dx * 0.9)) y = Math.max(y, top(o) + (o.roof === 'flat' ? 0.4 : Math.min(o.rise, 9) * 0.55));
          else if (within(o.rings[0], x + e.dz * 0.5, z - e.dx * 0.5) && (top(o) < y1 - 0.5 || (top(o) < y1 + 0.5 && mine.indexOf(o) < mine.indexOf(h))) && within(o.rings[0], x + e.dz * 0.2, z - e.dx * 0.2) && flush(o, x, z)) y = Math.max(y, top(o)); // (two pieces with one wall: the lower dresses its own part of it)
        }
        return y;
      });
    }) };
    if (h.roof === 'gabled' && h.area > 500 && h.edges.length === 4 && at(h, TILED)) { h.gothic.tiled = true; [h.facts[16], h.facts[17], h.facts[18]] = [0.44, 0.36, 0.1]; }
    h.towered = true; h.facts[23] = 3;

    if (h.roof !== 'flat' && h.facts[7] !== 20 && h.facts[7] !== 22 && h.facts[7] !== 18) { h.facts[7] = 21; if (h.facts[4] > 0.2) { h.facts[4] = 0.12; h.facts[5] = 0.122; h.facts[6] = 0.128; } } // (its roof is of slate, not of plaster)
  }
  // (a city has more than one: Paris' great front went to a church across the river that is longer than Notre-Dame)
  const left = new Set(great), sets: House[][] = [];
  for (const t of great) if (left.delete(t)) { const g = [t]; for (let i = 0; i < g.length; i++) for (const o of left) if (Math.hypot(o.x - g[i].x, o.z - g[i].z) < 75) { left.delete(o); g.push(o); } sets.push(g); }
  const told = fronts(lat, lon);
  crossed(mine.filter((h) => at(h, BODIES) && all.includes(h)));
  for (const g of sets) { const near = mine.filter((h) => all.includes(h) && g.some((t) => Math.hypot(t.x - h.x, t.z - h.z) < 110)); if (near.length && !westfront(all, near, g, roses, told)) fronted(near, roses); }
}

/** A pointed arch over an opening 2w wide, as a band of stone `t` broad; `k` pieces to a side. */
export function arched(M: Mesh, p: (u: number, o: number) => Pt, mid: number, w: number, foot: number, t: number, o: number, k: number): void {
  const [a, b] = [p(0, 0), p(1, 0)], ux = b[0] - a[0], uz = b[1] - a[1], g = (u: number, y: number): [number, number, number] => { const c = p(mid + u, o); return [c[0], y, c[1]]; };
  for (const s of [-1, 1]) for (let i = 0; i < k; i++) {
    const q = (e: number, d: number): [number, number] => { const v = (e / k) * (Math.PI / 3); return [s * ((2 * w + d) * Math.cos(v) - w), foot + (2 * w + d) * Math.sin(v)]; }, Q = [q(i, 0), q(i, t), q(i + 1, t), q(i + 1, 0)].map(([u, y]) => g(u, y));
    M.flat4(s > 0 ? [Q[0], Q[1], Q[2], Q[3]] : [Q[1], Q[0], Q[3], Q[2]], -uz, 0, ux, TRIM);
  }
}

/** A traceried window: slim upright lights in pairs, each pair under an arch of its own, and in the head circles over them. `p` as in `lancet`. */
export function traceried(M: Mesh, p: (u: number, o: number) => Pt, mid: number, half: number, y0: number, y1: number, fine: boolean): void {
  const spring = y1 - 1.73 * half, [a, b] = [p(0, 0), p(1, 0)], ux = b[0] - a[0], uz = b[1] - a[1], n = half > 3 ? 8 : half > 1.3 ? 4 : half > 0.75 ? 2 : 1;
  const g = (u: number, y: number, o: number): [number, number, number] => { const c = p(mid + u, o); return [c[0], y, c[1]]; };
  const band = (c: number, w: number, foot: number, t: number, o: number, k: number): void => arched(M, p, mid + c, w, foot, t, o, k);
  const ring = (c: number, y: number, r0: number, r1: number, o: number, m: number): void => { for (let i = 0; i < m; i++) { const q = (r: number, e: number): [number, number, number] => g(c + r * Math.cos((e * 2 * Math.PI) / m), y + r * Math.sin((e * 2 * Math.PI) / m), o); M.flat4([q(r0, i), q(r1, i), q(r1, i + 1), q(r0, i + 1)], -uz, 0, ux, TRIM); } };
  const k = fine ? (half > 1.3 ? 8 : 5) : 3, over = (u: number): number => spring + Math.sqrt(Math.max(0, 4 * half * half - (half + Math.abs(u)) ** 2)), m = 2 * k;
  for (let i = 0; i < m; i++) { const u = -half * Math.cos((i * Math.PI) / m), v = -half * Math.cos(((i + 1) * Math.PI) / m), A = p(mid + u, 0.02), B = p(mid + v, 0.02); M.upright(A[0], A[1], B[0], B[1], y0, over(u), over(v), M.glass); }
  const rim = Math.min(0.42, half * 0.3); band(0, half, spring, rim, 0.24, k);
  for (const s of [-1, 1]) { const c = p(mid + s * (half + rim / 2), 0.1); M.box(c[0], c[1], ux, uz, rim / 2, 0.14, y0 - 0.1, spring + 0.02, TRIM); }
  const sill = p(mid, 0.14); M.box(sill[0], sill[1], ux, uz, half + rim + 0.08, 0.22, y0 - 0.34, y0, TRIM);
  if (n < 2) return;
  const w = half / n, thin = Math.min(0.09, w * 0.16), low = spring - (n > 2 ? half * 0.35 : 0);
  for (let i = 1; i < n; i++) { const c = p(mid - half + 2 * w * i, 0.08), t = i % 2 ? thin : thin * 1.6; M.box(c[0], c[1], ux, uz, t, i % 2 ? 0.06 : 0.09, y0, i * 2 === n ? spring : low, TRIM); }
  const t = thin * 1.5, few = fine ? 4 : 2;
  if (n === 2) { for (const s of [-1, 1]) band(s * w, w, spring - w * 0.4, t, 0.12, few); ring(0, spring + half * 0.82, half * 0.26, half * 0.36, 0.13, fine ? 12 : 8); return; }
  for (let i = 0; i < n; i++) band(-half + w * (2 * i + 1), w, low - w * 0.3, t, 0.12, few);
  const pairs = n / 2, W = half / pairs; for (let i = 0; i < pairs; i++) { const c = -half + W * (2 * i + 1); band(c, W, low, t * 1.4, 0.14, few + 1); if (fine) ring(c, low + W * 0.98, W * 0.26, W * 0.36, 0.14, 10); }
  if (n > 4) for (const s of [-1, 1]) { band(s * half * 0.5, half / 2, low + W * 0.6, t * 1.7, 0.16, few + 2); if (fine) ring(s * half * 0.5, low + half * 0.72, half * 0.15, half * 0.2, 0.15, 14); }
  const R = half * (n > 4 ? 0.33 : 0.36), y = spring + half * 0.78; ring(0, y, R * 0.86, R, 0.17, fine ? 20 : 10); // the great circle, and six smaller ones within it
  if (fine) for (let i = 0; i < 6; i++) { const e = (i * Math.PI) / 3 + Math.PI / 6; ring(R * 0.55 * Math.cos(e), y + R * 0.55 * Math.sin(e), R * 0.2, R * 0.28, 0.15, 8); }
  if (y1 - y0 > 11 * half) for (let v = y0 + 5.5 * half; v < low - 3 * half; v += 5.5 * half) { const c = p(mid, 0.07); M.box(c[0], c[1], ux, uz, half, 0.07, v, v + 0.24, TRIM); } // (only in the very tall ones a bar of stone across)
}

/** A rose window: a wheel of twelve or sixteen lights. */
export function wheel(M: Mesh, p: (u: number, o: number) => Pt, mid: number, y: number, R: number, fine: boolean): void {
  const m = fine ? 32 : 20, [a, b] = [p(0, 0), p(1, 0)], ux = b[0] - a[0], uz = b[1] - a[1];
  const at = (q: number, t: number, o: number, c = 0, s = 0): [number, number, number] => { const k = p(mid + c + q * Math.cos(t), o); return [k[0], y + s + q * Math.sin(t), k[1]]; };
  const ring = (r0: number, r1: number, o: number, kind: number, c = 0, s = 0, n = m): void => { for (let i = 0; i < n; i++) { const t = (i * 2 * Math.PI) / n, w = ((i + 1) * 2 * Math.PI) / n; M.flat4([at(r0, t, o, c, s), at(r1, t, o, c, s), at(r1, w, o, c, s), at(r0, w, o, c, s)], -uz, 0, ux, kind); } };
  const bar = (r0: number, r1: number, t: number, w: number, o: number): void => { const c = -Math.sin(t) * w, s = Math.cos(t) * w; M.flat4([at(r0, t, o, c, s), at(r0, t, o, -c, -s), at(r1, t, o, -c, -s), at(r1, t, o, c, s)], -uz, 0, ux, TRIM); };
  ring(0, R * 0.9, 0.03, M.glass); ring(R * 0.88, R, 0.3, TRIM); ring(R, R * 1.07, 0.18, BLANK); ring(R * 0.17, R * 0.22, 0.14, TRIM, 0, 0, 14); ring(R * 0.6, R * 0.635, 0.12, TRIM);
  const n = R > 3.6 ? 16 : 12;
  for (let i = 0; i < n; i++) { const t = (i * 2 * Math.PI) / n; bar(R * 0.21, R * 0.62, t, R * 0.018, 0.13); if (fine) { const q = R * Math.sin(Math.PI / n) * 0.7, w = t + Math.PI / n; ring(q * 0.78, q, 0.15, TRIM, Math.cos(w) * R * 0.75, Math.sin(w) * R * 0.75, 10); } else bar(R * 0.62, R * 0.9, t + Math.PI / n, R * 0.018, 0.13); }
}
/** The great rose of a west front: a wheel in a square of blind arches, and over it a gallery. */
export function rose(M: Mesh, p: (u: number, o: number) => Pt, L: number, y0: number, y1: number, peak: number, fine: boolean): void {
  const H = y1 - y0, R = Math.min(6.7, L * 0.43, H * 0.3), y = y0 + Math.max(R * 1.25, Math.min(H * 0.52, H - R * 1.6)), mid = L / 2, [a, b] = [p(0, 0), p(1, 0)], ux = b[0] - a[0], uz = b[1] - a[1];
  wheel(M, p, mid, y, R, fine);
  for (const s of [-1, 1]) for (const v of [y - R * 1.12, y + R * 1.12]) { const c = p(mid, 0.12); if (s > 0) M.box(c[0], c[1], ux, uz, R * 1.12, 0.14, v - 0.15, v + 0.15, TRIM); else { const k = p(mid + (v > y ? 1 : -1) * R * 1.12, 0.12); M.box(k[0], k[1], ux, uz, 0.15, 0.14, y - R * 1.12, y + R * 1.12, TRIM); } }
  // a gallery of narrow arches over it, and under it where there is room
  const row = (v0: number, v1: number): void => { const k = Math.max(3, Math.round(L / 1.7)), W = L / k; if (v1 - v0 > 2.4) for (let i = 0; i < k; i++) lancet(M, p, W * (i + 0.5), Math.min(W * 0.3, (v1 - v0) * 0.2), v0, v1, false, false); };
  const wide = L > 3.4 * R;
  const S = 7.6, up = y1 - 0.8 - (y + R * 1.12 + 0.7), down = y - R * 1.12 - 0.7 - (y0 + 1), a_ = Math.max(1, Math.round(up / S)), b_ = Math.max(1, Math.round(down / S));
  for (let k = 0; k < a_; k++) row(y + R * 1.12 + 0.7 + (up * k) / a_ + (k ? 0.8 : 0), y + R * 1.12 + 0.7 + (up * (k + 1)) / a_);
  if (!wide) for (let k = 0; k < b_; k++) row(y0 + 1 + (down * k) / b_ + 0.4, y0 + 1 + (down * (k + 1)) / b_);
  if (wide) for (const s of [-1, 1]) for (const k of L > 6 * R ? [0.32, 0.68] : [0.5]) { const from = mid + s * R * 1.3, to = s < 0 ? 1 : L - 1, h = Math.min(2, Math.abs(to - from) * (L > 6 * R ? 0.14 : 0.26)); traceried(M, p, from + (to - from) * k, h, y - R * 1.1, y + R * 1.25, fine); } // (before each of the towers a pair of tall windows)
}

/** Dresses one of its walls, laid blank before, from where it can be seen up to `y1`, or up to its gable (`rim`). */
export function dressed(M: Mesh, h: House, i: number, y1: number, rim: (u: number) => number, front: boolean): void {
  const e: Edge = h.edges[i], g = h.gothic!, L = e.L, seen = g.bare[i], base = (a: number, b: number): number => { let y = -1e9; for (let s = Math.floor((a / L) * seen.length + 0.01); s < Math.max(1, Math.ceil((b / L) * seen.length - 0.01)); s++) y = Math.max(y, seen[Math.min(seen.length - 1, Math.max(0, s))]); return y; }, v0 = Math.min(...seen), H = y1 - v0, fine = h.far === 0, low = v0 < Math.max(e.ga, e.gb) + 1 && !h.hung, peak = rim(L / 2);
  if (L < 1.3 || Math.max(y1, peak) - v0 < 2.5 || e.beside > y1 - 2) return;
  const at = (u: number, o: number): Pt => [e.x + e.dx * u - e.dz * o, e.z + e.dz * u + e.dx * o];
  const gabled = peak > y1 + 1.2;
  if (g.pier) { // a pier, or a piece hardly broader than one: mouldings where it steps back, a blind panel, and a pinnacle on it
    if (L >= 5 && H > 7) for (let q = 0, n = Math.round(L / 2.9), W = L / n; q < n; q++) for (let s = 0, m = Math.max(1, Math.round(H / 13)), S = H / m; s < m; s++) { // (its long sides: blind arches in two rows)
      const a = v0 + S * s + S * 0.14, b = v0 + S * (s + 1) - Math.min(2, S * 0.14), c = W * (q + 0.5), w = W * 0.36, up = b - w * 1.73;
      for (const k of [-1, 1]) { const t = at(c + k * w, 0.06); M.box(t[0], t[1], e.dx, e.dz, 0.11, 0.08, a, up, TRIM); for (const [f, g_] of [[0, 0.55], [0.55, 1]] as const) { const A = at(c + k * w * (1 - f) , 0.13), B = at(c + k * w * (1 - g_), 0.13), yf = up + Math.sqrt(4 - (2 - f) ** 2) * w, yg = up + Math.sqrt(4 - (2 - g_) ** 2) * w, [P, Q, yp, yq] = k < 0 ? [A, B, yf, yg] : [B, A, yg, yf]; M.upright(P[0], P[1], Q[0], Q[1], yp - 0.12, yp + 0.16, yq + 0.16, TRIM, 0, 0, yq - 0.12); } }
      const t = at(c, 0.05); M.box(t[0], t[1], e.dx, e.dz, 0.07, 0.06, a, up + w, TRIM);
    }
    if (L > 1.6 && L < 5 && H > 7) for (let y = v0 + H * 0.3; y < y1 - 5; y += Math.max(7, H * 0.33)) { const w = L * 0.24, c = at(L / 2, 0.05); M.box(c[0], c[1], e.dx, e.dz, 0.07, 0.06, y, y + 4.2, TRIM); for (const s of [-1, 1]) { const q = at(L / 2 + s * w, 0.05); M.box(q[0], q[1], e.dx, e.dz, 0.08, 0.06, y, y + 4.4, TRIM); } }
    for (let y = v0 + Math.max(4, H * 0.27); y < y1 - 1; y += Math.max(6, H * 0.33)) M.ledge(at(0, 0), at(L, 0), y - 0.35, y, 0.18);
    M.ledge(at(0, 0), at(L, 0), y1 - 0.4, y1, 0.22);
    if (gabled || i === 0) { const c = at(gabled ? L / 2 : 0.5, -0.6); pinnacle(M, c[0], c[1], e.dx, e.dz, Math.min(0.62, 0.2 + H * 0.014), Math.max(y1, gabled ? peak - 0.4 : y1), Math.min(7, 2.4 + H * 0.12)); }
    return;
  }
  if (g.rose === i) { rose(M, at, L, v0, y1, gabled ? peak : y1, fine); M.ledge(at(0, 0), at(L, 0), y1 - 0.45, y1 - 0.1, 0.28); if (!gabled) return; }
  const one = gabled && L > 6 && L < 22, n = one ? 1 : L < 3.6 ? 1 : Math.max(1, Math.round(L / (H > 16 ? 6.4 : 5.2))), W = L / n, half = one ? Math.min(3.8, L * 0.27) : Math.min(2, W * (n > 1 || L > 4 ? 0.27 : 0.2));
  const foot0 = v0 + (front ? H * 0.42 : low ? Math.max(2.2, H * 0.2) : Math.min(2.4, H * 0.14)), y2 = y1 - Math.max(0.7, Math.min(2, H * 0.07)) + (one ? Math.min(peak - y1, half) * 0.6 : 0);
  if (H > 3.6 && g.rose !== i) for (let b = 0; b < n; b++) {
    const mid = W * (b + 0.5), w0 = base(mid - half, mid + half), y0 = w0 > v0 + 1 ? w0 + Math.min(2.4, (y1 - w0) * 0.14) : foot0, tall = y2 - y0; // (a chapel or a tower may stand before some of its bays and not before others)
    if (tall < 3 * half) continue;
    // (a window hardly ever is more than nine times as high as half its breadth: over that there are two, one above the other)
    if (tall > 13 * half + 3) { const cut = y0 + tall * 0.46; traceried(M, at, mid, half, y0, cut, fine); traceried(M, at, mid, half, cut + 1.3, y2, fine); M.ledge(at(W * b + 0.5, 0), at(W * (b + 1) - 0.5, 0), cut + 0.45, cut + 0.75, 0.2); } else traceried(M, at, mid, half, y0, y2, fine);
  }
  // ---- the buttresses, with their weathering and what stands on them
  const deep = Math.min(low ? 1.5 : 0.8, W * 0.2, low ? Math.max(0, e.room - 0.5) : 9), wide = Math.min(0.62, W * 0.1), spire = Math.min(6.5, 2 + H * 0.13);
  if (H > 6 && deep > 0.25 && L > 3.6) for (let b = 0; b <= n; b++) {
    const u = Math.min(L - wide, Math.max(wide, W * b)), v0 = base(Math.max(0, u - 0.8), Math.min(L, u + 0.8)), H = y1 - v0; // (where on the wall it stands)
    if (H < 5 || (low && g.shun?.some((s) => { const [x, z] = at(u, 0.5); return Math.hypot(x - s.x, z - s.z) < 7 && Math.abs((x - s.x) * s.dx + (z - s.z) * s.dz) < s.r; }))) continue;
    const foot = low && v0 < Math.max(e.ga, e.gb) + 1 ? Math.min(e.ga, e.gb) - 0.3 : v0 - 1.5, step = v0 + H * 0.55, c = at(u, deep / 2), d = at(u, deep * 0.32);
    M.box(c[0], c[1], e.dx, e.dz, wide, deep / 2, foot, step, BLANK, TRIM); M.box(d[0], d[1], e.dx, e.dz, wide * 0.86, deep * 0.32, step, y1 - 0.2, BLANK, TRIM);
    if (b < n || n < 3 || h.edges.length > 24) { const q = at(u, deep * 0.2); pinnacle(M, q[0], q[1], e.dx, e.dz, wide * 0.72, y1 - 0.1, spire); }
  }
  M.ledge(at(0, 0), at(L, 0), y1 - 0.45, y1 - 0.1, 0.28);
  if (low && H > 8) M.ledge(at(0, 0), at(L, 0), foot0 - 0.75, foot0 - 0.45, 0.2);
  if (!gabled) { // ---- the pierced parapet
    const c = at(L / 2, 0.02), posts = Math.max(1, Math.round(L / (fine ? 0.8 : 2)));
    if (L > 2) { M.box(c[0], c[1], e.dx, e.dz, L / 2, 0.12, y1 - 0.1, y1 + 0.18, TRIM); M.box(c[0], c[1], e.dx, e.dz, L / 2, 0.12, y1 + 1, y1 + 1.2, TRIM); for (let s = 0; s < posts; s++) { const q = at((L * (s + 0.5)) / posts, 0.02); M.box(q[0], q[1], e.dx, e.dz, 0.12, 0.09, y1 + 0.16, y1 + 1.02, TRIM); } }
    return;
  }
  // ---- a gable: its coping with crockets, a circle in it, a cross on it, and a pinnacle at either end
  const steps = Math.max(4, Math.round((peak - y1) / 1.1));
  for (const s of [0, 1]) {
    const from = (t: number): number => (s ? L - (L / 2) * t : (L / 2) * t);
    for (let q = 0; q < steps; q++) { const u = from((q + 0.5) / steps), y = rim(u), c = at(u, 0.05); if (y > y1 + 0.2) M.box(c[0], c[1], e.dx, e.dz, (L / steps) * 0.27, 0.2, y - 0.25, y + 0.3, TRIM); const k = at(from((q + 1) / steps - 0.02), 0.05), v = rim(from((q + 1) / steps - 0.02)); if (fine) M.turned(k[0], k[1], [[0, v + 0.15], [0.26, v + 0.5], [0, v + 0.8]], 4, TRIM); }
    const c = at(from(0.02), -0.3); pinnacle(M, c[0], c[1], e.dx, e.dz, Math.min(0.7, L * 0.045), y1, spire * 1.2);
  }
  const up = peak - y1, r = Math.min(up * 0.18, L * 0.12);
  if (r > 0.5) { const y = y1 + up * (one ? 0.52 : 0.34), m = 16; for (const [r0, r1, o, kind] of [[0, r, 0.03, M.glass], [r, r * 1.22, 0.16, TRIM]] as const) for (let s = 0; s < m; s++) { const q = (d: number, t: number): [number, number, number] => { const c = at(L / 2 + d * Math.cos(t), o); return [c[0], y + d * Math.sin(t), c[1]]; }, a = (s * 2 * Math.PI) / m, b = ((s + 1) * 2 * Math.PI) / m; M.flat4([q(r0, a), q(r1, a), q(r1, b), q(r0, b)], -e.dz, 0, e.dx, kind); } }
  const c = at(L / 2, -0.15), s = Math.min(1.5, 0.5 + up * 0.09);
  cross(M, c[0], c[1], e.dx, e.dz, peak, s);
}

/** What a Gothic gable or spire ends in: a stem, and leaves that open to four sides, twice. */
export function cross(M: Mesh, x: number, z: number, dx: number, dz: number, y: number, s: number): void {
  M.box(x, z, dx, dz, s * 0.09, s * 0.09, y - 0.2, y + s * 2.1, TRIM);
  for (const [v, l] of [[0.75, 0.62], [1.45, 0.42]]) { M.box(x, z, dx, dz, s * l, s * 0.13, y + s * v, y + s * (v + 0.24), TRIM); M.box(x, z, dx, dz, s * 0.13, s * l, y + s * v, y + s * (v + 0.24), TRIM); }
  M.turned(x, z, [[0, y + s * 1.95], [s * 0.17, y + s * 2.15], [0, y + s * 2.5]], 5, TRIM);
}

/** Zigzags of colored tiles on the two slopes of a gabled roof, `top` where its walls end and `peak` its ridge. */
export function zigzag(M: Mesh, h: House, top: number, peak: number): void {
  const long = Math.max(...h.edges.map((e) => e.L));
  h.edges.forEach((e, i) => {
    if (e.L < long - 1.5) return;
    const D = h.edges[(i + 1) % 4].L / 2, H = peak - top, S = Math.hypot(D, H), n = Math.max(4, Math.round(e.L / 4.2)), W = e.L / n, ny = D / S, nr = H / S, nx = -e.dz * nr, nz = e.dx * nr, rows = Math.floor((S - 6) / 1.15);
    const at = (u: number, t: number): [number, number, number] => { const q = (t / S) * D; return [e.x + e.dx * u + e.dz * q + nx * 0.07, top + (t / S) * H + ny * 0.07, e.z + e.dz * u - e.dx * q + nz * 0.07]; };
    for (let r = 0; r < rows; r++) {
      const kind = [IRON, ACCENT, TRIM, ACCENT, IRON, -1][r % 6];
      if (kind < 0) continue; // (the slates themselves)
      for (let k = 0; k < 2 * n; k++) { const u = (k * W) / 2, a = 2 + r * 1.15 + (k % 2 ? 2.4 : 0), b = 2 + r * 1.15 + (k % 2 ? 0 : 2.4); M.flat4([at(u, a), at(u + W / 2, b), at(u + W / 2, b + 0.8), at(u, a + 0.8)], nx, ny, nz, kind); }
    }
  });
}
