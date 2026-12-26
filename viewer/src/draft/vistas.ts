// WHERE ONE WOULD STOP AND LOOK: the spot near by with the most to see from it, for who comes to a canyon, a coast or a mountain and not to a
// street. Viewpoints on the map come first. The rest are found by looking out from many spots, over the ground, the woods and the roofs.
import type { FallsDoc } from '../falls';
import type { ViewDoc } from '../load';
import { ASPHALT, BED, COBBLE, FOREST, PAVING, PITCH, ROOFTOP, type Grounds } from './ground';
import { RINGS, type Plot } from './plot';
import { lookout } from './proven';

const D = 180 / Math.PI, TURNS = 40, EYE = 1.62, NAMES = 'north northeast east southeast south southwest west northwest'.split(' ');
interface Look { score: number; yaw: number; pitch: number; /** how much open water lies in the middle of it, 0 to 1 */ sea: number }
interface Spot extends Look { x: number; z: number; name: string | null }

/** How much of the picture the crowns before one hide, 0 to 1. `trees`: x, z, trunk, crown and height of each near by. */
export function hidden(plot: Plot, trees: number[][], x0: number, z0: number, yaw: number, reach: number): number {
  const a = yaw / D, u = Math.sin(a), v = -Math.cos(a), y = plot.ground(x0, z0) + EYE, cut = new Uint8Array(56);
  for (const [x, z, , r, h] of trees) {
    const dx = x - x0, dz = z - z0, f = dx * u + dz * v, far = Math.hypot(dx, dz);
    if (far > reach || f < 0 || plot.ground(x, z) + h < y + f * 0.03) continue;
    const mid = Math.atan2(dz * u - dx * v, f) * D + 28, half = far < r ? 90 : Math.asin(r / far) * D;
    for (let k = Math.max(0, Math.ceil(mid - half)); k < Math.min(56, mid + half); k++) cut[k] = 1;
  }
  return cut.reduce((n, q) => n + q, 0) / 56;
}
/** The great mountains one sees from here: far off, high over the town, white or sharp against the sky. `up`: how high above the sea the middle of the draft lies. */
function summits(plot: Plot, up: number, lat: number): { x: number; z: number; y: number; worth: number }[] {
  const N = 120, y = plot.ground(0, 0) + 30, snow = Math.max(600, 5200 - Math.max(0, Math.abs(lat) - 15) * 76), top: { e: number; x: number; z: number; y: number }[] = [];
  for (let k = 0; k < N; k++) {
    const u = Math.sin((k / N) * 2 * Math.PI), v = -Math.cos((k / N) * 2 * Math.PI);
    let b = { e: -9, x: 0, z: 0, y: 0 };
    for (let d = 2600; d < 45000; d *= 1.025) { const x = u * d, z = v * d, h = plot.ground(x, z), e = Math.atan2(h - y - (d * d) / 14.7e6, d) * D; if (e > b.e) b = { e, x, z, y: h }; }
    top.push(b);
  }
  const sum = (v: number): number => Math.min(1, Math.max(0, v)), out: ReturnType<typeof summits> = [];
  top.forEach((t, k) => {
    if (Math.hypot(t.x, t.z) < 2900) return; // (the wall of the valley itself)
    // (a white one in the gap of a dark valley is no less for the ridges beside it: Interlaken's Jungfrau)
    const white = t.y + up > snow + 300;
    for (let q = -3; q <= 3; q++) { const o = top[(k + q + N) % N]; if ((o.e > t.e && (!white || o.y + up > snow + 300)) || (q < 0 && o.e === t.e)) return; }
    // (how far it stands out over the ridges to both sides of it)
    const side = (s: number): number => Math.min(...[3, 4, 5, 6].map((q) => top[(k + s * q + N) % N].e)), sharp = t.e - Math.max(side(-1), side(1));
    const worth = sum((t.e - 3) / 8) * (0.55 * sum((t.y + up - snow + 700) / 1500) + 0.45 * sum((sharp - 0.5) / 6));
    if (worth > 0.3) out.push({ x: t.x, z: t.z, y: t.y, worth });
  });
  // (a town is known by one of them)
  const way = (g: { x: number; z: number }): number => Math.atan2(g.x, -g.z) * D;
  return out.sort((a, b) => b.worth - a.worth).filter((g, i, all) => all.slice(0, i).every((o) => Math.abs(((way(g) - way(o) + 540) % 360) - 180) > 12)).slice(0, 4).map((g, i) => (i ? { ...g, worth: 0.55 * g.worth } : g));
}
/** How much of the great mountains shows from a spot, over ground, woods and roofs, and which way each stands: worth 0 to 1. Null where there are none. */
export function mountains(plot: Plot, on: Grounds, trees: number[][], up: number): { from: (x: number, z: number) => { yaw: number; worth: number }[] } | null {
  const great = summits(plot, up, plot.frame.lat);
  if (!great.length) return null;
  const n = Math.round(Math.sqrt(on.classes[0].length)), tall = new Uint8Array(512 * 512);
  for (const [x, z, , r, h] of trees) for (let j = Math.max(0, Math.floor((z - r + 512) / 2)); j <= Math.min(511, (z + r + 512) / 2); j++) for (let i = Math.max(0, Math.floor((x - r + 512) / 2)); i <= Math.min(511, (x + r + 512) / 2); i++) if (Math.hypot(i * 2 - 511 - x, j * 2 - 511 - z) < r + 0.7) tall[j * 512 + i] = Math.max(tall[j * 512 + i], Math.min(60, h * 0.92));
  const over = (x: number, z: number): number => {
    if (Math.max(Math.abs(x), Math.abs(z)) >= 512) return 0;
    return Math.max(tall[Math.floor((z + 512) / 2) * 512 + Math.floor((x + 512) / 2)], on.low[Math.floor(z + 512) * 1024 + Math.floor(x + 512)] === 255 ? 9 : 0, on.classes[0][Math.floor(((z + 512) / 1024) * n) * n + Math.floor(((x + 512) / 1024) * n)] === FOREST ? 11 : 0);
  };
  return { from: (x, z) => great.map((g) => {
    const y = plot.ground(x, z) + EYE, dx = g.x - x, dz = g.z - z, far = Math.hypot(dx, dz), yaw = (Math.atan2(dx, -dz) * D + 360) % 360, high = Math.atan2(g.y - y - (far * far) / 14.7e6, far) * D;
    let shown = 0;
    for (const turn of [-7, 0, 7]) {
      const a = (yaw + turn) / D, u = Math.sin(a), v = -Math.cos(a);
      let e = -9;
      for (let d = 3; d < far * 0.8 && e < high; d += d < 90 ? 2 : d * 0.12) { const px = x + u * d, pz = z + v * d; e = Math.max(e, Math.atan2(plot.ground(px, pz) + over(px, pz) - y - (d * d) / 14.7e6, d) * D); }
      shown += Math.min(1, Math.max(0, (high - e) / 5)) * (turn ? 0.25 : 0.5);
    }
    return { yaw, worth: g.worth ** 1.5 * shown };
  }) };
}
/** Where to stand for a view that somebody chose: there, unless a tree, a wall or a rise that the map puts elsewhere than the world does is before it, and a few steps to the side or
 *  forward it is not. (Over San Nicolás' square to the Alhambra: one stood behind the trunk of its plane tree) */
function clearest(plot: Plot, on: Grounds, wet: Uint8Array | null | undefined, trees: number[][], v: { x: number; z: number; yaw: number; pitch: number }): { x: number; z: number } {
  const n = Math.round(Math.sqrt(on.classes[0].length)), wide = wet ? Math.round(Math.sqrt(wet.length)) : 0, at = (x: number, z: number, m: number): number => Math.floor(((z + 512) / 1024) * m) * m + Math.floor(((x + 512) / 1024) * m);
  const by = trees.filter(([x, z]) => Math.hypot(x - v.x, z - v.z) < 230), roof = (x: number, z: number): boolean => on.low[at(x, z, 1024)] === 255;
  /** how many degrees too high things stand in the middle of the picture, on the whole */
  const over = (x: number, z: number): number => {
    const y = plot.ground(x, z) + EYE;
    let sum = 0;
    for (const a of [-14, -7, 0, 7, 14]) {
      const u = Math.sin((v.yaw + a) / D), w = -Math.cos((v.yaw + a) / D);
      let e = -90;
      for (let d = 2; d < 170; d *= 1.09) { const X = x + u * d, Z = z + w * d; if (Math.max(Math.abs(X), Math.abs(Z)) < 511) e = Math.max(e, Math.atan2(plot.ground(X, Z) + (roof(X, Z) ? 7.5 : 0) - y, d) * D); }
      for (const [X, Z, , r, h] of by) { const f = (X - x) * u + (Z - z) * w; if (f > -r && f < 170 && Math.abs((X - x) * w - (Z - z) * u) < r) e = Math.max(e, Math.atan2(plot.ground(X, Z) + h - y, Math.max(1, f)) * D); }
      sum += Math.min(45, Math.max(0, e - Math.max(0, v.pitch - 2)));
    }
    return sum / 5;
  };
  // (and nobody stands in the water: where a quay of the map lies a few steps from the world's, it is the nearest dry spot. The Rialto opened from the floor of the Grand Canal)
  const dry = (x: number, z: number): boolean => { for (const [a, b] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) if (Math.max(Math.abs(x + a), Math.abs(z + b)) > 510 || (wide && wet![at(x + a, z + b, wide)] === 1)) return false; return !roof(x, z); };
  if (wide && Math.max(Math.abs(v.x), Math.abs(v.z)) < 500 && wet![at(v.x, v.z, wide)] === 1) {
    let best: [number, number] | null = null; for (let r = 1; r < 40 && !best; r += 1) for (let i = 0; i < 24 && !best; i++) { const a = ((v.yaw + 180 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 15) / D), x = v.x + Math.sin(a) * r, z = v.z - Math.cos(a) * r; if (dry(x, z)) best = [x, z]; }
    if (best) v = { ...v, x: best[0], z: best[1] };
  }
  // (in the water or under a roof nobody stands at all: the Forth Bridge was seen from below the waves, Windsor from inside a cottage)
  const lost = (wide && !!wet![at(v.x, v.z, wide)]) || roof(v.x, v.z), own = lost ? 90 : over(v.x, v.z);
  let best = { x: v.x, z: v.z }, least = own - 3;
  if (own > 3) for (let r = 4; r <= (lost ? 160 : 48); r += 4) for (let k = 0, m = Math.round(r * 1.6); k < m; k++) {
    const x = v.x + r * Math.sin((k / m) * 2 * Math.PI), z = v.z + r * Math.cos((k / m) * 2 * Math.PI);
    if (Math.max(Math.abs(x), Math.abs(z)) > 508) continue;
    const c = on.classes[0][at(x, z, n)];
    if (c === BED || c === ASPHALT || c === ROOFTOP || (wide && wet![at(x, z, wide)]) || [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([p, q]) => roof(x + p, z + q)) || by.some(([X, Z]) => Math.hypot(X - x, Z - z) < 1.6)) continue;
    const e = over(x, z) + 0.06 * r;
    if (e < least) { least = e; best = { x, z }; }
  }
  return best;
}
/** The best view there is near by, null where a street is a better place to begin. `sun`: which way it stands; `walls`: how badly what stands near by spoils a view. */
export function vista(plot: Plot, on: Grounds, wet: (Uint8Array | null)[], sun: number, trees: number[][], walls: (v: Pick<ViewDoc, 'x' | 'z' | 'yaw' | 'pitch'>, lookout?: boolean) => number, rocks: ReturnType<typeof mountains> = null, deck: (x: number, z: number) => number | null = () => null): { view: ViewDoc; sea: number } | null {
  const known = lookout(plot.frame), up = known && deck(known.x, known.z); // (who stands on a bridge stands on its deck: under the Marienbrücke is a gorge)
  if (known) { if (up === null) Object.assign(known, clearest(plot, on, wet[0], trees, known)); return { sea: 0, view: { name: `Looking ${NAMES[Math.round(known.yaw / 45) % 8]}`, x: +known.x.toFixed(2), z: +known.z.toFixed(2), y: +((up ?? plot.ground(known.x, known.z)) + EYE).toFixed(2), yaw: known.yaw, pitch: known.pitch, score: 30, ...(known.lens ? { lens: known.lens } : {}) } }; }
  // (the kit's own kind is that of its region: what stands here says how much of a town this is)
  const kind = on.built > 0.2 ? 'city' : on.built > 0.07 ? 'town' : on.built > 0.008 ? 'country' : 'wild', H = RINGS[0].half, M = RINGS[1].half, reach = Math.max(rocks ? 480 : 0 /* (a few minutes up the slope the great mountain stands over the roofs) */, { wild: 500, country: 450, town: 260, city: 160 }[kind]);
  const n0 = Math.round(Math.sqrt(on.classes[0].length)), n1 = Math.round(Math.sqrt(on.classes[1].length)), tall = kind === 'city' ? 15 : 8;
  const near = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) < H, cls = (x: number, z: number): number => (near(x, z) ? on.classes[0][Math.floor(((z + H) / (2 * H)) * n0) * n0 + Math.floor(((x + H) / (2 * H)) * n0)] : Math.max(Math.abs(x), Math.abs(z)) < M ? on.classes[1][Math.floor(((z + M) / (2 * M)) * n1) * n1 + Math.floor(((x + M) / (2 * M)) * n1)] : 255);
  const roof = (x: number, z: number) => near(x, z) && on.low[Math.floor(z + H) * 1024 + Math.floor(x + H)] === 255;
  const water = (x: number, z: number): boolean => { const e = Math.max(Math.abs(x), Math.abs(z)); for (let r = 0; r < RINGS.length; r++) { const { half, n } = RINGS[r], w = wet[r]; if (e < half) return !!w && w[Math.floor(((z + half) / (2 * half)) * n) * n + Math.floor(((x + half) / (2 * half)) * n)] === 1; } return false; };
  // (the trees that stand here, by the four meters: the woods of the map leave out those of a village)
  const crowns = new Uint8Array(256 * 256);
  for (const [x, z, , r, h] of trees) for (let j = Math.floor((z - r + 512) / 4); j <= (z + r + 512) / 4; j++) for (let i = Math.floor((x - r + 512) / 4); i <= (x + r + 512) / 4; i++) if (i >= 0 && j >= 0 && i < 256 && j < 256 && Math.hypot(i * 4 - 510 - x, j * 4 - 510 - z) < r + 1) crowns[j * 256 + i] = Math.max(crowns[j * 256 + i], Math.min(60, h * 0.9));
  const crown = (x: number, z: number): number => (Math.max(Math.abs(x), Math.abs(z)) < 512 ? crowns[Math.floor((z + 512) / 4) * 256 + Math.floor((x + 512) / 4)] : 0);
  const steps: number[] = [];
  for (let d = 9; d < 32000; d *= d < 600 ? 1.2 : 1.3) steps.push(d);

  const out = (x: number, z: number, coarse: boolean): Look => {
    const y = plot.ground(x, z) + EYE, worth = new Float32Array(TURNS), mid = new Float32Array(TURNS), sea = new Float32Array(TURNS), roofs = new Float32Array(TURNS), homes = new Float32Array(TURNS), skip = coarse ? 2 : 1;
    for (let k = 0; k < TURNS; k += skip) {
      const a = (k / TURNS) * 2 * Math.PI, u = Math.sin(a), v = -Math.cos(a);
      let top = -40, gain = 0, sum = 0, far = 0, blue = 0, home = 0;
      for (const d of steps) {
        const px = x + u * d, pz = z + v * d, c = cls(px, pz), on_ = roof(px, pz), sea = !on_ && water(px, pz), leaves = Math.max(crown(px, pz), c === FOREST ? 11 : 0), e = Math.atan2(plot.ground(px, pz) + Math.max(on_ ? tall : 0, leaves) - y - (d * d) / 14.7e6, d) * D, green = leaves > (on_ ? tall + 2 : 0);
        if (e <= top) continue;
        // (a wall close by hides things, a village across the bay is what one came for; open water is wide, but one glance has it all)
        const w = (green && d < 150 ? 0.1 : on_ ? (d < 90 || kind === 'city' ? 0.1 : 1) : sea ? 0.2 : 1) * Math.min(1, Math.max(0, (d - 40) / 420)) * (green && e > 12 && rocks && kind !== 'wild' ? 0.35 : 1) /* (a wooded slope that fills half the sky says less than a skyline: Interlaken looked at one, the Jungfrau behind it) */, g = (e - top) * w;
        gain += g; sum += g * (e + top) * 0.5; far = d;
        if (d > 90 && sea) blue = Math.min(1, blue + 0.34);
        if (d > 70 && d < 520 && on_ && !green) home = Math.min(1, home + 0.34);
        top = e;
      }
      worth[k] = Math.min(34, gain) + blue * 4.5 + home * (kind === 'city' ? 2 : 9) + Math.max(0, Math.log10(Math.max(far, 1) / 400)) * 2.2 - (top > 35 ? 4 : 0) - (far < 120 ? 8 : 0);
      mid[k] = gain > 0.5 ? sum / gain : 0; sea[k] = blue; roofs[k] = home;
      if (coarse) { roofs[k + 1] = home; worth[k + 1] = worth[k]; sea[k + 1] = blue; mid[k + 1] = mid[k]; }
    }
    const seen = rocks?.from(x, z) ?? [];
    for (let k = 0; k < TURNS; k++) for (let q = -3; q <= 3; q++) homes[k] += roofs[(k + q + TURNS) % TURNS] / 7;
    let best: Look = { score: -99, yaw: 0, pitch: 0, sea: 0 };
    for (let k = 0; k < TURNS; k += skip) {
      let s = 0, p = 0, w = 0, b = 0;
      for (let q = -4; q <= 4; q++) { const o = (k + q + TURNS) % TURNS, t = 1 - Math.abs(q) * 0.13; s += worth[o] * t; p += mid[o] * t; b += sea[o] * t; w += t; }
      const yaw = (k / TURNS) * 360, off = Math.abs(((yaw - sun + 540) % 360) - 180), score = s / w - (off < 28 ? 2 : 0) + 5 * Math.min(1, Math.max(0, (b / w) * 6 - 0.4)) * Math.min(1, Math.max(0, 4 - (b / w) * 5)) // (a coast is land and sea in one picture, neither alone)
        + Math.max(0, ...seen.map((g) => 30 * g.worth * (kind === 'wild' ? 1 : 0.4 + 0.6 * Math.min(1, homes[k] * 1.6)) /* (over the roofs of its town: from a field at the edge of it it is any mountain) */ * Math.max(0, 1 - Math.abs(((g.yaw - yaw + 540) % 360) - 180) / 40)));
      if (score > best.score) best = { score, yaw, pitch: Math.max(-13, Math.min(15, p / w)), sea: b / w };
    }
    return best;
  };

  const may = (x: number, z: number): number => {
    if (!near(x, z) || roof(x, z) || water(x, z)) return -99;
    const c = cls(x, z), slope = Math.hypot(plot.ground(x + 2, z) - plot.ground(x - 2, z), plot.ground(x, z + 2) - plot.ground(x, z - 2)) / 4;
    if (c === BED || c === ROOFTOP || slope > 0.7) return -99;
    return (c === ASPHALT ? -3 : c === FOREST ? -5 : c === PAVING ? 0.5 : 0) - slope * 4 - Math.hypot(x, z) / (reach * 0.4);
  };
  const all: Spot[] = [], look = (x: number, z: number, name: string | null, more: number, coarse = true) => { const m = may(x, z); if (m < -90) return; const l = out(x, z, coarse); all.push({ ...l, score: l.score + m + more, x, z, name }); };
  // what people go to see the view from
  for (const s of plot.map.infrastructure ?? []) if (s.kind === 1 && s.props.class === 'viewpoint') { const [x, z] = s.p[0]; if (Math.hypot(x, z) < Math.max(reach, 250) * 1.2) look(x, z, String(s.props['@name'] ?? '') || null, 5); }
  // paths and lanes, and open ground between them
  const been = new Set<number>(), fresh = (x: number, z: number, c: number): boolean => { const k = Math.floor((x + 600) / c) * 1000 + Math.floor((z + 600) / c); if (been.has(k)) return false; been.add(k); return true; };
  for (const s of plot.map.segment ?? []) if (s.kind === 2 && /^(path|footway|pedestrian|track|steps|living_street|unclassified|residential)$/.test(String(s.props.class))) for (const p of s.p) for (let i = 0; i + 1 < p.length; i += 2) if (Math.hypot(p[i], p[i + 1]) < reach && fresh(p[i], p[i + 1], 26)) look(p[i], p[i + 1], null, 1.5);
  const gap = reach / 9;
  for (let z = -reach; z <= reach; z += gap) for (let x = -reach; x <= reach; x += gap) if (Math.hypot(x, z) < reach && fresh(x, z, 26)) look(x, z, null, 0);
  if (!all.length) return null;

  // the best few again, more closely, and a step or two about them
  all.sort((a, b) => b.score - a.score);
  // (over the roofs and the garden walls one may look only as far as the next of them: those count here as they stand)
  for (const q of all.slice(0, 60)) q.score -= 22 * Math.min(1.5, walls(q, true));
  all.sort((a, b) => b.score - a.score);
  const top = all.slice(0, 14);
  all.length = 0;
  for (const t of top) for (const [dx, dz] of [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]]) look(t.x + dx, t.z + dz, t.name, (t.name !== null ? 5 : 1) - (dx || dz ? 0.3 : 0), false);
  // (a third of the picture is the ground before one's feet: a wide empty pavement is the dullest there is)
  const paved = (q: Spot): number => { const u = Math.sin(q.yaw / D), v = -Math.cos(q.yaw / D); let n = 0, k = 0; for (let d = 4; d < 32; d *= 1.35) for (const t of [-0.6, -0.3, 0, 0.3, 0.6]) { const c = cls(q.x + u * d - v * d * t, q.z + v * d + u * d * t); k++; if (c === PAVING || c === ASPHALT || c === COBBLE) n++; } return n / k; };
  // (nor what the survey makes of a quay or a bank, a torn step of a few metres right under one's eyes)
  const torn = (q: Spot): number => { const u = Math.sin(q.yaw / D), v = -Math.cos(q.yaw / D); let n = 0, k = 0; for (let d = 3; d < 26; d *= 1.25) for (const t of [-0.8, -0.4, 0, 0.4, 0.8]) { const x = q.x + u * d - v * d * t, z = q.z + v * d + u * d * t; k++; if (!roof(x, z) && Math.hypot(plot.ground(x + 1, z) - plot.ground(x - 1, z), plot.ground(x, z + 1) - plot.ground(x, z - 1)) > 1.5) n++; } return n / k; };
  for (const q of all) q.score -= 2.5 * Math.max(0, paved(q) - 0.35) + (kind === 'wild' ? 0 : 30 * Math.min(0.25, Math.max(0, torn(q) - 0.04)));
  for (const q of all) q.score -= 26 * Math.max(0, hidden(plot, trees, q.x, q.z, q.yaw, 70) - 0.2) + 22 * Math.min(1.5, walls(q, true));
  // (nor a clay court or a playing field right before one, nor out from under a branch: Wengen's first view had both)
  const field = (q: Spot): number => { const u = Math.sin(q.yaw / D), v = -Math.cos(q.yaw / D); let n = 0, k = 0; for (let d = 4; d < 32; d *= 1.35) for (const t of [-0.6, -0.3, 0, 0.3, 0.6]) { k++; if (cls(q.x + u * d - v * d * t, q.z + v * d + u * d * t) === PITCH) n++; } return n / k; };
  for (const q of all) q.score -= 16 * Math.max(0, field(q) - 0.1) + 9 * hidden(plot, trees, q.x, q.z, q.yaw, 11);
  let b = all.sort((p, q) => q.score - p.score)[0];
  if (!b || b.score < { wild: 3, country: 7, town: 14, city: 22 }[kind]) return null;
  // (who has come to the end of a pier or a terrace for its view walks on to the rail, and does not stop with twenty metres of empty paving before their feet: Positano)
  if (paved(b) > 0.3) {
    const from = b, worth = (q: Spot): number => q.score - 14 * Math.max(0, paved(q) - 0.15) - 26 * Math.max(0, hidden(plot, trees, q.x, q.z, q.yaw, 70) - 0.2) - 9 * hidden(plot, trees, q.x, q.z, q.yaw, 11), eye = plot.ground(b.x, b.z);
    let most = worth(b);
    for (const turn of [-0.9, -0.45, 0, 0.45, 0.9]) for (let d = 3; d <= 33; d += 3) {
      const a = from.yaw / D + turn, x = from.x + Math.sin(a) * d, z = from.z - Math.cos(a) * d;
      if (Math.abs(plot.ground(x, z) - eye) > 0.8 + 0.06 * d || may(x, z) < -90) break; // (off the edge of it, or into a wall)
      const q: Spot = { ...from, x, z };
      if (worth(q) - 22 * Math.max(0, Math.min(1.5, walls(q, true)) - Math.min(1.5, walls(from, true))) - 0.02 * d > most) { most = worth(q) - 0.02 * d; b = q; }
    }
  }
  return { sea: b.sea, view: { name: b.name ? `From ${b.name}` : `Looking ${NAMES[Math.round(b.yaw / 45) % 8]}`, x: +b.x.toFixed(2), z: +b.z.toFixed(2), y: +(plot.ground(b.x, b.z) + EYE).toFixed(2), yaw: +b.yaw.toFixed(1), pitch: +b.pitch.toFixed(1), score: +b.score.toFixed(2) } };
}

/** Where one stands before a waterfall: down by its foot, far enough off to have all of it, with nothing in between. */
export function below(plot: Plot, on: Grounds, wet: Uint8Array | null, falls: FallsDoc | undefined, walls: (v: { x: number; z: number; y: number; yaw: number; pitch: number }) => number): ViewDoc | null {
  const H = RINGS[0].half, n = Math.round(Math.sqrt(on.classes[0].length)), inside = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) < H - 2, cell = (x: number, z: number): number => Math.floor(z + H) * 1024 + Math.floor(x + H);
  const cls = (x: number, z: number): number => on.classes[0][Math.floor(((z + H) / (2 * H)) * n) * n + Math.floor(((x + H) / (2 * H)) * n)];
  let best: ViewDoc | null = null, most = 0;
  for (const f of falls?.each ?? []) {
    const [fx, fy, fz] = f.foot, away = Math.hypot(fx, fz), tall = Math.min(f.high, 250);
    if (f.high < 7 || away > 480) continue;
    for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]) for (const off of [0.75, 1, 1.3, 1.7, 2.2]) {
      const c = Math.cos(turn), s = Math.sin(turn), u = f.way[0] * c - f.way[1] * s, v = f.way[0] * s + f.way[1] * c, d = 8 + off * tall, x = fx + u * d, z = fz + v * d;
      if (!inside(x, z) || on.low[cell(x, z)] === 255 || wet?.[cell(x, z)]) continue;
      const c0 = cls(x, z), y = plot.ground(x, z) + EYE, slope = Math.hypot(plot.ground(x + 2, z) - plot.ground(x - 2, z), plot.ground(x, z + 2) - plot.ground(x, z - 2)) / 4;
      if (c0 === BED || c0 === ROOFTOP || slope > 0.8) continue;
      let seen = 0;
      for (const part of [0.1, 0.35, 0.65, 0.95]) {
        let clear = true;
        for (let t = 3; t < d - 4 && clear; t += 2) { const px = x - u * t, pz = z - v * t; clear = plot.ground(px, pz) + (on.low[cell(px, pz)] === 255 ? 7 : cls(px, pz) === FOREST ? 8 : 0) < y + ((fy + part * f.high - y) * t) / d - 0.2; }
        if (clear) seen++;
      }
      const score = (seen / 4) * (6 + Math.min(12, f.high / 6)) + (f.name ? 6 : 0) - away / 60 - slope * 4 - Math.abs(off - 1.3) * 2 - Math.abs(Math.abs(turn) - 0.35) * 2 - (c0 === FOREST ? 3 : c0 === ASPHALT ? 1 : 0);
      if (seen < 2 || score <= most) continue;
      // (nor from under somebody's eaves)
      const yaw = +((Math.atan2(-u, v) * D + 360) % 360).toFixed(1), left = score - 14 * walls({ x, z, y, yaw, pitch: 4 });
      if (left <= most) continue;
      most = left;
      best = { name: f.name ? `Below ${f.name}` : 'Below the falls', x: +x.toFixed(2), z: +z.toFixed(2), y: +y.toFixed(2), yaw, pitch: +Math.max(-5, Math.min(24, 0.8 * Math.atan2(fy + f.high / 2 - y, d) * D)).toFixed(1), score: +left.toFixed(2) };
    }
  }
  return best;
}
