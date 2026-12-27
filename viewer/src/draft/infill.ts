// THE HOUSES NOBODY HAS MAPPED: in the old quarters of many cities the map has the lanes, but of the houses only some, and scraps of others
// that a machine saw from space, where in truth one house leans on the next. There the lanes are lined with houses from wall to wall, and the
// blocks behind them filled. The receipt says how many are made up. That something stands there is measured, on a picture of heights taken from
// space (rise.ts); without such a picture nothing is added. Made up on the look of the map alone, they filled the yards of two Thai towns until
// four houses in five were invented, and seven tenths of a view were house where the photos had a quarter; while old Cairo and Jaisalmer, where
// they are missing, went without.
import { dice, roadClass, told, turn, type Plot, type Shape } from './plot';
import type { Risen } from './rise';
import { fill } from './roads-field';

const HALF = 460, N = HALF * 2;
const ROOM: Record<string, number> = { motorway: 9, trunk: 8, primary: 7.5, secondary: 6.5, tertiary: 5.2, residential: 3.6, unclassified: 3.2, living_street: 2.7, service: 2.3, unknown: 2.3, pedestrian: 2.1, footway: 1.4, steps: 1.3, path: 1.3, track: 1.6 };
/** How far back from its street a mapped house may stand and still have the ground before it to itself. */
const YARD = 12;
/** Metres from which a point of the picture of heights is a building, and how much of a made-up house must lie on such points. */
const BUILT = 2.2, UNDER = 0.7;
/** The share of what is built there that must be missing from the map before anything is made up: it is 43 % in old Cairo, 29 % in Jaisalmer, at most 20 % in 36 towns drawn by lot. */
const MISSED = 0.25;
const OPEN = /^(park|garden|grass|pitch|playground|cemetery|grave_yard|plaza|pedestrian|marketplace|square|parking|school|university|college|hospital|stadium|track|orchard|farmland|meadow|forest|wood|scrub|beach|sand|recreation_ground|construction|railway|military|water|protected|archaeological_site|golf_course|swimming_pool|allotments|vineyard|village_green|zoo)$/;

/** Adds them to the map, and says how many they are. */
export function infill(plot: Plot, risen: Risen | null): number {
  if (!risen) return 0;
  const houses = plot.map.building ?? [];
  if (plot.living !== 'city' || houses.filter((s) => s.kind === 3 && Math.max(Math.abs(s.p[0][0]), Math.abs(s.p[0][1])) < HALF).length < 60) return 0;

  const high = (x: number, z: number): number => { const c = (2 * risen.half) / risen.n; return risen.h[Math.floor((z + risen.half) / c) * risen.n + Math.floor((x + risen.half) / c)] ?? 0; };

  // ---- what is taken, metre by metre: 1 a house, 2 a street or what is open on purpose
  const grid = new Uint8Array(N * N), put = (rings: ArrayLike<number>[], v: number): void => fill(rings, HALF, N, (j, a, b) => { for (let o = j * N + a, e = j * N + b; o <= e; o++) if (grid[o] !== 2) grid[o] = v; });
  for (const l of ['land_use', 'land', 'water', 'infrastructure']) for (const s of plot.map[l] ?? []) if (s.kind === 3 && (l === 'water' || OPEN.test(String(s.props.class ?? '')) || OPEN.test(String(s.props.subtype ?? '')))) put(s.p, 2);
  const lanes: { id: string; p: ArrayLike<number>; room: number }[] = [];
  for (const s of plot.map.segment ?? []) {
    const c = roadClass(s), room = ROOM[c];
    if (s.kind !== 2 || (s.props.subtype === 'road' ? !room : s.props.subtype !== 'rail') || /sidewalk|crosswalk/.test(String(s.props.subclass ?? ''))) continue;
    if (told<{ values?: string[] }[]>(s.props, 'road_flags')?.some((f) => f.values?.includes('is_tunnel') || f.values?.includes('is_indoor'))) continue;
    const r = room ?? 5;
    s.p.forEach((p, k) => {
      if (room && !['motorway', 'trunk'].includes(c)) lanes.push({ id: `${s.id}/${k}`, p, room: r });
      for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz) || 1, ox = (-dz / L) * r, oz = (dx / L) * r, e = r * 0.6, ex = (dx / L) * e, ez = (dz / L) * e;
        put([[p[i] + ox - ex, p[i + 1] + oz - ez, p[i + 2] + ox + ex, p[i + 3] + oz + ez, p[i + 2] - ox + ex, p[i + 3] - oz + ez, p[i] - ox - ex, p[i + 1] - oz - ez]], 2);
      }
    });
  }
  for (const s of houses) if (s.kind === 3) put(s.p, 1);
  // Is much built that the map has not? (The picture blurs by a point or so round each house, which is no other house.)
  let there = 0, missed = 0;
  const point = (2 * risen.half) / risen.n;
  for (let z = -HALF + 8; z < HALF - 8; z += point) for (let x = -HALF + 8; x < HALF - 8; x += point) {
    if (high(x, z) < BUILT) continue;
    there++;
    let beside = false;
    for (let b = -6; b <= 6 && !beside; b += 2) for (let a = -6; a <= 6 && !beside; a += 2) beside = grid[Math.floor(z + b + HALF) * N + Math.floor(x + a + HALF)] === 1;
    if (!beside) missed++;
  }
  if (missed < MISSED * there) return 0;
  // (what lies between a mapped house and its street is its yard, its porch or a broad sidewalk: nobody built there. In Nanticoke, Pennsylvania, a row of made-up houses stood at the curb
  // before the ones the map has, and the visitor in one of them)
  for (const { p, room } of lanes) for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz);
    for (let s = 0; s < L; s += 0.7) for (const side of [1, -1]) {
      const cell = (d: number): number => { const a = Math.floor(p[i] + (dx * s - dz * side * d) / L + HALF), b = Math.floor(p[i + 1] + (dz * s + dx * side * d) / L + HALF); return a < 0 || b < 0 || a >= N || b >= N ? -1 : b * N + a; };
      let d = room;
      while (d < room + YARD && cell(d) >= 0 && grid[cell(d)] !== 1) d += 0.7;
      if (d < room + YARD && cell(d) >= 0) for (let e = room; e < d; e += 0.7) if (!grid[cell(e)]) grid[cell(e)] = 2;
    }
  }

  // ---- how broad and how deep such houses are there
  const own = plot.kit.houses.filter((k) => k.row && k.use !== 'shed' && k.wide > 3.5 && k.wide < 16).sort((a, b) => a.wide - b.wide), usual = own.length ? own[own.length >> 1] : null, wide = Math.min(9, Math.max(5, usual?.wide ?? 7)), deep = Math.min(13, Math.max(7.5, usual?.deep ?? 10));
  let n = 0;
  /** A house on such a square of ground, if it is free; `lean` is how much of it may be somebody else's already. */
  const build = (id: string, x: number, z: number, ux: number, uz: number, w: number, d: number, round = 4): boolean => { // x, z: the near corner; ux, uz: along the lane; the house lies to the right of that
    const vx = -uz, vz = ux;
    let free = 0, tried = 0, under = 0;
    for (let a = 0.5; a < w; a++) for (let b = 0.5; b < d; b++) {
      const i = Math.floor(x + ux * a + vx * b + HALF), j = Math.floor(z + uz * a + vz * b + HALF);
      if (i < 0 || j < 0 || i >= N || j >= N) return false;
      const g = grid[j * N + i];
      if (g === 2 && b > 1 && a > 1 && a < w - 1) return false; // (the raster is a metre coarse at its edges)
      tried++; if (!g) free++; if (high(i - HALF + 0.5, j - HALF + 0.5) >= BUILT) under++;
    }
    if (free < 0.9 * tried || under < UNDER * tried) return false;
    // somebody lives near: what lies beyond the last houses stays as it is
    let near = 0;
    for (let k = 0; k < 8; k++) for (let r = 12; r < 46; r += 11) { const i = Math.floor(x + Math.cos(k * 0.785) * r + HALF), j = Math.floor(z + Math.sin(k * 0.785) * r + HALF); if (i >= 0 && j >= 0 && i < N && j < N && grid[j * N + i] === 1) { near++; break; } }
    if (near < round) return false;
    const p = Float64Array.from([x, z, x + ux * w, z + uz * w, x + ux * w + vx * d, z + uz * w + vz * d, x + vx * d, z + vz * d]);
    if (turn(p) < 0) return false;
    const s: Shape = { layer: 'building', kind: 3, p: [p], props: { id: `infill/${id}` }, id: `building/infill/${id}` };
    put(s.p, 1); houses.push(s); n++;
    return true;
  };
  for (const { id, p, room } of lanes) for (const side of [1, -1]) {
    let k = 0, rest = 0;
    for (let q = 0; q + 3 < p.length; q += 2) {
      // to the right of the line one way, and then the other
      const i = side > 0 ? q : p.length - 4 - q, [ax, az, bx, bz] = side > 0 ? [p[i], p[i + 1], p[i + 2], p[i + 3]] : [p[i + 2], p[i + 3], p[i], p[i + 1]], L = Math.hypot(bx - ax, bz - az);
      if (L < 4 || Math.max(Math.abs(ax), Math.abs(az)) > HALF + L) { rest = 0; continue; }
      const ux = (bx - ax) / L, uz = (bz - az) / L;
      for (let s = rest; s < L - 3;) {
        const u = dice(id, side, k), v = dice(id, side, k, 'deep'), w = Math.min(wide * (0.72 + 0.62 * u), L - s + 2), d = deep * (0.8 + 0.4 * v), x = ax + ux * s - uz * room, z = az + uz * s + ux * room;
        k++;
        const got = [d, d * 0.72, 5].find((e) => build(`${id}/${side}/${k}`, x, z, ux, uz, w, e));
        if (!got) { s += 1.5; continue; }
        // and behind it another, over a yard or against its back
        for (let back = got, m = 0; m < 3; m++) { back += dice(id, side, k, m) < 0.45 ? 3 + 2.5 * dice(id, k, m) : 0; const e = deep * (0.75 + 0.35 * dice(id, side, k, m, 'd')); if (!build(`${id}/${side}/${k}/${m}`, x - uz * back, z + ux * back, ux, uz, w, e)) break; back += e; }
        s += w;
      }
      rest = 0;
    }
  }
  // ---- and what is left between them: yards here and there, but mostly more houses, square to those they stand among
  const ways = new Map<number, [number, number, number]>(), C = 12, side = Math.ceil((2 * HALF) / C);
  for (const s of houses) { const p = s.p[0]; for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz), a = Math.floor(((p[i] + p[i + 2]) / 2 + HALF) / C), b = Math.floor(((p[i + 1] + p[i + 3]) / 2 + HALF) / C); if (L > 4 && a >= 0 && b >= 0 && a < side && b < side && L > (ways.get(b * side + a)?.[2] ?? 0)) ways.set(b * side + a, [dx / L, dz / L, L]); } }
  const [ex, ez] = plot.frame.corner, STEP = 3, reach = HALF - 20;
  for (let j = Math.ceil((-reach - ez) / STEP); j * STEP + ez < reach; j++) for (let i = Math.ceil((-reach - ex) / STEP); i * STEP + ex < reach; i++) {
    const x = i * STEP + ex, z = j * STEP + ez;
    if (grid[Math.floor(z + HALF) * N + Math.floor(x + HALF)]) continue;
    const a = Math.floor((x + HALF) / C), b = Math.floor((z + HALF) / C);
    let way: [number, number, number] | undefined;
    for (const [da, db] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if ((way = ways.get((b + db) * side + a + da))) break;
    if (!way) continue;
    const u = dice('yard', i, j), w = wide * (0.8 + 0.5 * u), d = deep * (0.7 + 0.4 * dice('yard', j, i));
    for (const [s, t] of [[w, d], [d * 0.75, w * 0.8], [4.6, 5]]) if (build(`${i}/${j}`, x - way[0] * s * 0.5 + way[1] * t * 0.5, z - way[1] * s * 0.5 - way[0] * t * 0.5, way[0], way[1], s, t, 6)) break;
  }
  return n;
}
