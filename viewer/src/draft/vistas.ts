// WHERE ONE WOULD STOP AND LOOK: the spot near by with the most to see from it, for who comes to a canyon, a coast or a mountain and not to a
// street. Viewpoints on the map come first. The rest are found by looking out from many spots, over the ground, the woods and the roofs.
import type { ViewDoc } from '../load';
import { ASPHALT, BED, FOREST, PAVING, ROOFTOP, type Grounds } from './ground';
import { RINGS, type Plot } from './plot';

const D = 180 / Math.PI, TURNS = 40, EYE = 1.62, NAMES = 'north northeast east southeast south southwest west northwest'.split(' ');
interface Look { score: number; yaw: number; pitch: number }
interface Spot extends Look { x: number; z: number; name: string | null }

/** The best view there is near by, null where a street is a better place to begin. `sun`: which way it stands. */
export function vista(plot: Plot, on: Grounds, wet: (Uint8Array | null)[], sun: number): ViewDoc | null {
  // (the kit's own kind is that of its region: what stands here says how much of a town this is)
  const kind = on.built > 0.2 ? 'city' : on.built > 0.07 ? 'town' : on.built > 0.008 ? 'country' : 'wild', H = RINGS[0].half, M = RINGS[1].half, reach = { wild: 500, country: 450, town: 260, city: 160 }[kind];
  const n0 = Math.round(Math.sqrt(on.classes[0].length)), n1 = Math.round(Math.sqrt(on.classes[1].length)), tall = kind === 'city' ? 15 : 8;
  const near = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) < H, cls = (x: number, z: number): number => (near(x, z) ? on.classes[0][Math.floor(((z + H) / (2 * H)) * n0) * n0 + Math.floor(((x + H) / (2 * H)) * n0)] : Math.max(Math.abs(x), Math.abs(z)) < M ? on.classes[1][Math.floor(((z + M) / (2 * M)) * n1) * n1 + Math.floor(((x + M) / (2 * M)) * n1)] : 255);
  const roof = (x: number, z: number) => near(x, z) && on.low[Math.floor(z + H) * 1024 + Math.floor(x + H)] === 255;
  const water = (x: number, z: number): boolean => { const e = Math.max(Math.abs(x), Math.abs(z)); for (let r = 0; r < RINGS.length; r++) { const { half, n } = RINGS[r], w = wet[r]; if (e < half) return !!w && w[Math.floor(((z + half) / (2 * half)) * n) * n + Math.floor(((x + half) / (2 * half)) * n)] === 1; } return false; };
  const steps: number[] = [];
  for (let d = 9; d < 32000; d *= d < 600 ? 1.2 : 1.3) steps.push(d);

  const out = (x: number, z: number, coarse: boolean): Look => {
    const y = plot.ground(x, z) + EYE, worth = new Float32Array(TURNS), mid = new Float32Array(TURNS), skip = coarse ? 2 : 1;
    for (let k = 0; k < TURNS; k += skip) {
      const a = (k / TURNS) * 2 * Math.PI, u = Math.sin(a), v = -Math.cos(a);
      let top = -40, gain = 0, sum = 0, far = 0, blue = 0, home = 0;
      for (const d of steps) {
        const px = x + u * d, pz = z + v * d, c = cls(px, pz), on_ = roof(px, pz), sea = !on_ && water(px, pz), e = Math.atan2(plot.ground(px, pz) + (on_ ? tall : c === FOREST ? 11 : 0) - y - (d * d) / 14.7e6, d) * D;
        if (e <= top) continue;
        // (a wall close by hides things, a village across the bay is what one came for; open water is wide, but one glance has it all)
        const w = (on_ ? (d < 90 || kind === 'city' ? 0.1 : 1) : c === FOREST && d < 150 ? 0.1 : sea ? 0.2 : 1) * Math.min(1, Math.max(0, (d - 40) / 420)), g = (e - top) * w;
        gain += g; sum += g * (e + top) * 0.5; far = d;
        if (d > 90 && sea) blue = Math.min(1, blue + 0.34);
        if (d > 70 && d < 520 && on_) home = Math.min(1, home + 0.34);
        top = e;
      }
      worth[k] = Math.min(34, gain) + blue * 4.5 + home * (kind === 'city' ? 2 : 9) + Math.max(0, Math.log10(Math.max(far, 1) / 400)) * 2.2 - (top > 35 ? 4 : 0) - (far < 120 ? 8 : 0);
      mid[k] = gain > 0.5 ? sum / gain : 0;
      if (coarse) { worth[k + 1] = worth[k]; mid[k + 1] = mid[k]; }
    }
    let best: Look = { score: -99, yaw: 0, pitch: 0 };
    for (let k = 0; k < TURNS; k += skip) {
      let s = 0, p = 0, w = 0;
      for (let q = -4; q <= 4; q++) { const o = (k + q + TURNS) % TURNS, t = 1 - Math.abs(q) * 0.13; s += worth[o] * t; p += mid[o] * t; w += t; }
      const yaw = (k / TURNS) * 360, off = Math.abs(((yaw - sun + 540) % 360) - 180), score = s / w - (off < 28 ? 2 : 0);
      if (score > best.score) best = { score, yaw, pitch: Math.max(-13, Math.min(15, p / w)) };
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
  const top = all.slice(0, 5);
  all.length = 0;
  for (const t of top) for (const [dx, dz] of [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]]) look(t.x + dx, t.z + dz, t.name, (t.name !== null ? 5 : 1) - (dx || dz ? 0.3 : 0), false);
  const b = all.sort((p, q) => q.score - p.score)[0];
  if (!b || b.score < { wild: 3, country: 7, town: 14, city: 22 }[kind]) return null;
  return { name: b.name ? `From ${b.name}` : `Looking ${NAMES[Math.round(b.yaw / 45) % 8]}`, x: +b.x.toFixed(2), z: +b.z.toFixed(2), y: +(plot.ground(b.x, b.z) + EYE).toFixed(2), yaw: +b.yaw.toFixed(1), pitch: +b.pitch.toFixed(1), score: +b.score.toFixed(2) };
}
