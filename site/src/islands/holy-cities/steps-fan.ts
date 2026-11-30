// The fan over the steps before the basilica (levels.ts FAN: its form, its sources and where its axis lies), as his
// DSC_6834 dresses it (November 29, Jack's notes on "Rome façade: colours matched to the new edit": "the ramps are going
// vertically down the steps, but ... [in] my photo the steps are kind of going down diagonally"; "there's a marble stone
// texture on our ramp steps but in my photo there are not"; "the stone on top is kind of going outward like this").
// The parallel grass strips and slab paths that stood here from October are gone; in his frame nothing lies on the
// straight steps.
//
// THE LINES, each read off his frame and laid on the fan's surface through the fitted camera (w = out + rise·x, metres
// from the fan's axis; they hold to 2 to 10 cm, and all spread from about its apex):
//  - the LANE on the axis, 1.0 m either side at the top and 0.1 m wider for each metre down, grey worn stone, a thin
//    white strip along each edge of it;
//  - grass G2 from the lane out to 1.31 + 0.24x; white W2; grass G1 from 1.10 + 0.42x to 1.90 + 0.58x; white W1 (the
//    path that runs at him), to 2.09 + 0.81x; grass G0 to 2.61 + 0.85x; white again to the fan's edge.
//  - the treads' noses, level lines across all of it: read off W1 and off the lane they fall 0.13 to 0.20 m apart, at
//    the straight steps' own heights (0.1625 m) to the fit's 5 cm, as his straight steps' lines run on into it.
//  North of the axis his frame sees it edge on: G2, G1 and a sliver of W2 as the south's, the outer grass wider (its
//  outer edge 3.07 + 1.18x, the fan's own edge): so there G0 runs out to the edge.
//  ESTIMATED: the lip (2 to 3 cm, from the lines' thickness), the treads below his frame's foot (x over 9 m), the bushes there and on the north half.
import { BufferAttribute, BufferGeometry, MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, attribute, color, float, floor, fract, fwidth, hash, max, mix, mx_noise_float, positionWorld, smoothstep, vec3 } from 'three/tsl';
import { bedAndFoot, where } from './materials';
import { FAN, FAN_LENGTH, FAN_TURN, PLATFORM, fanAxis, fanHalf, fanInside, fanRay, fanSurface } from './levels';

/** The lane's half-width. */
export const laneHalf = (x: number): number => 1.0 + 0.1 * x;
/** The heights of the treads' noses, down from the sagrato's edge: the straight steps' own (levels.ts PLATFORM), then
 *  on by the same rise to the paving at the rim. */
const NOSES: readonly number[] = (() => {
  const out: number[] = [FAN.y0];
  for (const r of PLATFORM.runs) if (r.n && r.a0 >= FAN.a0 - 0.1) {
    if (r.y0 < out[out.length - 1] - 0.05) out.push(r.y0);
    for (let k = 1; k <= r.n; k++) out.push(r.y0 - (k * (r.y0 - r.y1)) / r.n);
  }
  while (out[out.length - 1] > 3.2) out.push(out[out.length - 1] - 0.16);
  return out;
})();
/** A lip of the middle's treads (two to four pixels in his frame), and the lane's. */
const LIP = 0.014, LANE_LIP = 0.028;

type P3 = [number, number, number];
/** Site (x, w) on the fan to the world, at height y. */
type ToWorld = (a: number, s: number, y: number) => P3;

/** The fan's stone, laid out along its rays. Every nose is level, at a straight step's height; a tread's back lies a lip
 *  under the nose above it and it slopes down to its own. Over the middle the lip is 2 cm, so the tread takes nearly the
 *  whole fall; toward the fan's edge it grows to the whole riser, so there the tread is level and is the straight step
 *  itself (his frame: the scalloped diagonal where the one becomes the other). `fan` carries (x, w), `tread` the tread's
 *  number, metres from its back, and -1; on a lip's face its height and how far down it (0 to 1). */
export function fanStone(world: ToWorld): BufferGeometry {
  const pos: number[] = [], fan: number[] = [], tread: number[] = [], idx: number[] = [];
  // rays, a little closer together toward the edges
  const N = 56, turns = Array.from({ length: N + 1 }, (_, j) => {
    const u = (j / N) * 2 - 1;
    return FAN_TURN * 0.9995 * (u * 1.25 - 0.25 * u * u * u);
  });
  const K = NOSES.length;
  // where each ray meets each nose's height (held at the rim once the paving is reached)
  const rays = turns.map((turn) => {
    const { near, far } = fanRay(turn), c = Math.cos(turn), sn = Math.sin(turn);
    const at = (r: number): [number, number] => [r * c - FAN.apex, r * sn];
    const rim = fanSurface(...at(far));
    const r = NOSES.map((y) => {
      if (y >= FAN.y0) return near;
      if (y <= rim) return far;
      let lo = near, hi = far;
      for (let n = 0; n < 24; n++) { const m = (lo + hi) / 2; if (fanSurface(...at(m)) > y) lo = m; else hi = m; }
      // (worn: the nose wanders a couple of centimetres)
      return Math.max(near, Math.min(far, (lo + hi) / 2 + 0.03 * Math.sin(turn * 61 + y * 37) * Math.sin(turn * 23 + y * 91) + 0.04 * Math.sin(2.3 * at((lo + hi) / 2)[1] + y * 53) + 0.018 * Math.sin(6.7 * at((lo + hi) / 2)[1] + y * 31)));
    });
    return { at, r, y: NOSES.map((y) => Math.max(y, rim)), far };
  });
  const lip = (j: number, k: number): number => {
    const q = rays[j];
    if (q.r[k] >= q.far - 1e-4) return 0;
    const [x, w] = q.at(q.r[k]), rise = k + 1 < K ? NOSES[k] - NOSES[k + 1] : 0.16, t = Math.min(1, fanInside(x, w) / 1.0), e = t * t * (3 - 2 * t);
    return (rise + 0.012) * (1 - e) + (Math.abs(w) < laneHalf(x) ? LANE_LIP : LIP) * e;
  };
  const put = (j: number, r: number, y: number, k: number, back: number, down: number): number => {
    const [x, w] = rays[j].at(r);
    pos.push(...world(FAN.a0 + x, fanAxis(x) + w, y - 0.012 * Math.max(0, 1 - fanInside(x, w) / 0.1)));
    fan.push(x, w);
    tread.push(k, back, down);
    return pos.length / 3 - 1;
  };
  const ROWS = 3;
  for (let k = 0; k + 1 < K; k++) {
    let last: number[] = [];
    for (let m = 0; m <= ROWS; m++) {
      const f = m / ROWS;
      const row = rays.map((q, j) => put(j, q.r[k] + (q.r[k + 1] - q.r[k]) * f, (q.y[k] - lip(j, k)) * (1 - f) + q.y[k + 1] * f, k, (q.r[k + 1] - q.r[k]) * f, -1));
      // (the turn grows south, world -x; r grows east, world +z: up-facing as (last j, last j+1, row j))
      if (m) for (let j = 0; j < N; j++) if (rays[j].r[k] < rays[j].far || rays[j + 1].r[k] < rays[j + 1].far) idx.push(last[j], last[j + 1], row[j], row[j], last[j + 1], row[j + 1]);
      last = row;
    }
    // the lip under this tread's nose, looking east
    if (k + 2 < K) {
      const top = rays.map((q, j) => put(j, q.r[k + 1], q.y[k + 1], k, lip(j, k + 1), 0)), foot = rays.map((q, j) => put(j, q.r[k + 1], q.y[k + 1] - lip(j, k + 1), k, lip(j, k + 1), 1));
      for (let j = 0; j < N; j++) if (lip(j, k + 1) > 0 || lip(j + 1, k + 1) > 0) idx.push(top[j], top[j + 1], foot[j], foot[j], top[j + 1], foot[j + 1]);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('fan', new BufferAttribute(new Float32Array(fan), 2));
  geo.setAttribute('tread', new BufferAttribute(new Float32Array(tread), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Plain worn travertine, near white (his W1 224,223,224 and 215,213,214, his flank 211,211,212; the straight steps
 *  beside it 203,199,196), no slabs: a thin warm line, broken and worn, under each lip, a hairline across a tread here
 *  and there (two on W1 in his frame), soft wear. The lane's stone grey (161,158,156 at the top, 115 to 136 further
 *  down), rougher, its edges ragged against a thin strip of the white. */
export function fanMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0 });
  const p = positionWorld;
  type F1 = ReturnType<typeof float>;
  const f = attribute('fan', 'vec2') as never as { x: F1; y: F1 }, t = attribute('tread', 'vec3') as never as { x: F1; y: F1; z: F1 };
  const half = float(1.0).add(f.x.mul(0.1));
  // (each noise only where what it draws is: the fan is a tenth of his frame and paid for on every pixel of it)
  const inner = half.sub(0.13).sub(abs(f.y));
  const ragged = where(abs(inner).lessThan(0.2), float(0), () => mx_noise_float(vec3(f.x.mul(1.3), f.y.mul(0.2), 2.5)).mul(0.07).add(mx_noise_float(vec3(f.x.mul(6), f.y, 7.1)).mul(0.03)));
  const grey = smoothstep(0.0, 0.03, inner.add(ragged));
  const wear = mx_noise_float(p.mul(0.6)).mul(0.5).add(mx_noise_float(p.mul(3.7)).mul(0.25)).add(mx_noise_float(p.mul(17)).mul(0.12));
  const k = floor(t.x.add(0.5)), tone = hash(k.mul(13.7).add(floor(grey.add(0.5)).mul(91))).sub(0.5);
  // down a lip's face: lit at its nose, a worn dark line along its foot, wandering, gone here and there
  const face = smoothstep(-0.5, -0.4, t.z);
  const wander = where(face.greaterThan(0).or(t.y.lessThan(0.03)), float(0), () => mx_noise_float(vec3(f.y.mul(2.1), k.mul(3.7), 0.4)).mul(0.35).add(mx_noise_float(vec3(f.y.mul(9), k, 5.5)).mul(0.2)));
  const gone = smoothstep(-0.12, 0.22, wander);
  const up = float(1).sub(t.z).mul(t.y);
  const foot = face.mul(smoothstep(0.018, 0.008, up.add(wander.mul(0.008)))).mul(gone);
  const seam = float(1).sub(face).mul(smoothstep(0.03, 0.005, t.y)).mul(gone).mul(0.5);
  const run = f.y.div(2.6).add(hash(k.mul(7.31).add(0.7)));
  const hair = float(1).sub(face).mul(smoothstep(0.985, 0.997, abs(fract(run).sub(0.5)).mul(2))).mul(float(1).sub(smoothstep(0.004, 0.012, fwidth(run))));
  // (toward its edge a little greyer, weathered as the straight steps are)
  const flank = smoothstep(0.4, 2.2, abs(f.y).sub(f.x.mul(0.83).add(2.35)));
  const white = mix(color(0xb0adad), color(0x9c9996), flank).mul(wear.mul(0.16).add(tone.mul(0.05)).add(1));
  // (the lane: rough, worn into hollows, mottled, its treads' lines stronger)
  const lane = where(grey.greaterThan(0), vec3(0, 0, 0), () => {
    const rough = mx_noise_float(p.mul(vec3(2.1, 5, 2.1))).mul(0.24).add(mx_noise_float(p.mul(vec3(9, 22, 9))).mul(0.2)).add(mx_noise_float(p.mul(38)).mul(0.16));
    return mix(color(0x848281), color(0x5f5f5c), smoothstep(1, 8, f.x)).mul(wear.mul(0.2).add(rough).add(tone.mul(0.24)).add(1)).mul(mix(float(0.86), float(1.1), smoothstep(0, 0.45, t.y.add(mx_noise_float(p.mul(2.7)).mul(0.1))))) as unknown as ReturnType<typeof vec3>;
  });
  // (a tall face, by the fan's edge, is the straight steps' riser: their tone)
  const tall = face.mul(smoothstep(0.022, 0.04, t.y));
  const riser = where(tall.greaterThan(0), vec3(0, 0, 0), () => color(0xc9c7c3).mul(wear.mul(0.06).add(1)).mul(bedAndFoot(p, t.z)) as unknown as ReturnType<typeof vec3>);
  // (a lip's face stands to the light as a riser does: lifted to its tread's own tone, so only its worn foot is drawn)
  m.colorNode = mix(mix(white.mul(face.mul(0.45).add(1)), lane.mul(face.mul(0.12).add(1)), grey), riser, tall).mul(mix(vec3(1, 1, 1), vec3(0.62, 0.52, 0.47), max(foot.mul(grey.mul(0.3).add(0.6)), max(seam, hair.mul(0.45))).mul(float(1).sub(tall))));
  return m;
}

/** A wedge of grass: between two lines (metres from the axis at x metres down it), on one side (+1 south), from x0. */
export interface Wedge { side: 1 | -1; x0: number; x1?: number; inner: (x: number) => number; outer: (x: number) => number }
const g2 = (x: number): number => 1.31 + 0.238 * x;
const g1 = (x: number): number => 1.1 + 0.422 * x, g1out = (x: number): number => 1.9 + 0.577 * x;
/** (W2 has its point at x 1.3 south of the axis. North of it his frame, edge on, shows the three lawns as one, from a point
 *  by the lane at x 1.4: W2 and W1 have theirs at 4.4, where his first sliver of white shows, and above that one wedge
 *  covers all three's beginnings) */
const W2_FROM = { south: 1.3, north: 4.4 };
const g0 = (x: number): number => 2.09 + 0.809 * x;
export const WEDGES: readonly Wedge[] = [
  { side: 1, x0: 0.85, x1: W2_FROM.south + 0.5, inner: laneHalf, outer: g1out },
  { side: 1, x0: W2_FROM.south, inner: laneHalf, outer: g2 },
  { side: 1, x0: W2_FROM.south, inner: g1, outer: g1out },
  { side: 1, x0: 0.85, inner: g0, outer: (x) => 2.61 + 0.85 * x },
  { side: -1, x0: 1.4, x1: W2_FROM.north + 0.5, inner: (x) => laneHalf(x) + 0.4 * Math.max(0, 1 - (x - 1.4) / 1.2), outer: (x) => laneHalf(x) + 0.5 + (2.5 + x - laneHalf(x)) * Math.min(1, (x - 1.4) / 1.3) },
  { side: -1, x0: W2_FROM.north, inner: laneHalf, outer: g2 },
  { side: -1, x0: W2_FROM.north, inner: (x) => g1(x) - (g1(x) - g2(x)) * Math.max(0, 1 - (x - W2_FROM.north) / 2), outer: g1out },
  { side: -1, x0: W2_FROM.north, inner: (x) => g0(x) - (g0(x) - g1out(x)) * Math.max(0, 1 - (x - W2_FROM.north) / 2), outer: (x) => 3.0 + 1.0 * x },
];
/** How far down its tread a point of the fan is: 0 under the nose above it to 1 at its own; and which tread. */
const treadAt = (x: number, w: number): [number, number] => {
  const y = fanSurface(x, w);
  let k = 0;
  while (k + 2 < NOSES.length && NOSES[k + 1] >= y) k++;
  return [Math.min(1, Math.max(0, (NOSES[k] - y) / (NOSES[k] - NOSES[k + 1]))), k];
};
/** The turf's cut edge: a straight line down each tread, and a little out where it is bent over a nose (Jack, November 29,
 *  on version 2's, which wandered a hand either way: "the grass doesn't jut out this much. It only slightly goes out to
 *  the side when it's going up or down a step"; his frame: two to five pixels of 4000 at each nose, about 2 cm), each
 *  nose's its own by a few millimetres. */
const overNose = (x: number, w: number): number => {
  const [t, k] = treadAt(x, w), s = (a: number, b: number): number => { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
  return (0.018 + 0.008 * Math.sin(k * 4.7 + (w > 0 ? 1.3 : 0) + Math.abs(w))) * Math.max(s(0.45, 0.95), 1 - s(0.02, 0.3));
};
/** A wedge's sides at x: its two lines (the lane's and W2's, which his frame sees edge on, step out further), ending a hand inside the fan's rim. */
const wedgeEdges = (g: Wedge, x: number): [number, number] => {
  const rim = fanHalf(x) - 0.25, at = (f: (x: number) => number, out: number): number => { const w = f(x); return Math.min(w + out * (f === laneHalf || f === g2 || f === g1 ? 2.5 : 1) * overNose(x, g.side * w), rim); };
  return [at(g.inner, -1), at(g.outer, 1)];
};
const ROW = 0.13, COLS = 4;
/** `edge` on the turf's cut sides: inside the mask, so they are whole. */
const SIDE = 0.07;
/** The wedges as a sheet `lift` over the fan (one, or a stack of `layers` up to `height` over it: the lawn's shells),
 *  each vertex with its distance inside its wedge's edge (`edge`) and, stacked, its share of the height (`shell`); the
 *  plate with a skirt down its sides (the turf's cut edge, dark in his frame). `rim` metres wider each side than the
 *  wedge, for the ragged mask. */
export function fanGrass(world: ToWorld, o: { lift: number; rim: number; layers?: number; height?: number; skirt?: number }): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], edge: number[] = [], shell: number[] = [], idx: number[] = [];
  const at = (g: Wedge, x: number, w: number, lift: number, e: number, sh: number, n: P3 = [0, 1, 0]): number => {
    const s = fanAxis(x) + g.side * w;
    pos.push(...world(FAN.a0 + x, s, fanSurface(x, g.side * w) + lift));
    nor.push(...n);
    edge.push(e);
    shell.push(sh);
    return pos.length / 3 - 1;
  };
  for (const g of WEDGES) {
    const xs: number[] = [];
    for (let x = g.x0; x < (g.x1 ?? FAN_LENGTH - 0.4); x += ROW) {
      const [i, u] = wedgeEdges(g, x);
      if (u - i < 0.08) { if (xs.length > 3) break; else continue; }
      xs.push(x);
    }
    const n = o.layers ?? 1;
    for (let l = 1; l <= n; l++) {
      const lift = o.lift + (g.x1 ? 0.004 : 0) + ((o.height ?? 0) * l) / n;
      let last: number[] | null = null;
      for (const x of xs) {
        const [i, u] = wedgeEdges(g, x), w0 = i - o.rim, w1 = u + o.rim, end = x - xs[0];
        const row = Array.from({ length: COLS + 1 }, (_, j) => {
          const w = w0 + ((w1 - w0) * j) / COLS;
          return at(g, x, w, lift, Math.min(w - i, u - w, end * 0.8 + 0.04, g.x1 ? 9 : (xs[xs.length - 1] - x) * 0.8 + 0.04), l / n);
        });
        if (last) for (let j = 0; j < COLS; j++) {
          const q = g.side > 0 ? [last[j], last[j + 1], row[j], row[j], last[j + 1], row[j + 1]] : [last[j], row[j], last[j + 1], row[j], row[j + 1], last[j + 1]];
          idx.push(...q);
        }
        last = row;
      }
    }
    if (o.skirt) for (const which of [0, 1] as const) {
      let last: [number, number] | null = null;
      for (const x of xs) {
        const w = wedgeEdges(g, x)[which], out = which ? 1 : -1, nrm: P3 = [-g.side * out * 0.8, 0.6, 0];
        // (its top a centimetre over the plate, which is flat between its columns: level with it, the stone showed through as dots)
        const now: [number, number] = [at(g, x, w, o.lift + 0.012, SIDE, 1, nrm), at(g, x, w, o.lift - o.skirt, SIDE, 1, nrm)];
        if (last) {
          // (both faces: the plate's material is single sided and the edge is seen from either way along it)
          idx.push(last[0], last[1], now[0], now[0], last[1], now[1], last[0], now[0], last[1], now[0], now[1], last[1]);
        }
        last = now;
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  geo.setAttribute('edge', new BufferAttribute(new Float32Array(edge), 1));
  geo.setAttribute('shell', new BufferAttribute(new Float32Array(shell), 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

/** The bushes on it (olive branches with palm in them, about a metre): [x, w, height]. The first nine stand where his
 *  frame has them, each by its foot; the rest fill the wedges down to the rim and across the axis as his do (ESTIMATED). */
export const FAN_BUSHES: readonly (readonly [number, number, number])[] = (() => {
  const out: [number, number, number][] = [
    [3.72, 5.65, 1.1], [5.25, 7.3, 1.1], [2.97, 3.11, 0.8], [5.96, 4.41, 1.15], [4.78, 1.85, 1.0],
    [7.7, 4.4, 1.0], [8.74, 2.28, 1.1], [4.65, -3.5, 1.0], [2.7, -5.3, 0.9],
  ];
  const r = (k: number): number => Math.abs(Math.sin(k * 12.9898 + 4.1) * 43758.5453) % 1;
  let n = 0;
  for (const g of WEDGES) if (!g.x1) for (let x = g.side > 0 ? 12.6 : 8.6; x < FAN_LENGTH - 2; x += 4.2) {
    const [i, u] = wedgeEdges(g, x);
    n++;
    if (u - i < 0.5) continue;
    out.push([x + (r(n) - 0.5) * 0.8, g.side * (i + (u - i) * (0.35 + 0.3 * r(n + 50))), 0.85 + 0.35 * r(n + 99)]);
  }
  return out;
})();
/** A bush: olive stems set close, a ring of short ones sunk at its foot and a tall one in the middle of them, so it is
 *  pointed and leafy to its foot (his: a cone about 0.8 m across there): what to set down for one of height h, as [kind,
 *  east, south, up, height, turn]. The ones past his frame's nine stand below it, among the rails, and are two young
 *  olives each. */
const IN_FRAME = 9;
export const bushParts = (h: number, k: number): readonly (readonly ['bush' | 'sapling', number, number, number, number, number])[] => {
  const t = k * 2.399, out: ['bush' | 'sapling', number, number, number, number, number][] = [];
  if (k < IN_FRAME || k >= 50) {
    out.push(['bush', 0, 0, -0.16 * h, 0.97 * h, t + 1]);
    for (let j = 0; j < 4; j++) {
      const a = t + j * 1.5708, rr = (0.23 + 0.035 * ((k + j * 3) % 3)) * h, bh = h * (0.48 + 0.07 * ((k * 5 + j * 7) % 3));
      out.push(['bush', rr * Math.cos(a), rr * Math.sin(a), -0.36 * bh, bh, a * 2.3]);
    }
  } else for (let j = 0; j < 2; j++) {
    const a = t + j * 3.14, bh = h * (0.8 + 0.1 * ((k * 7 + j * 5) % 3));
    out.push(['sapling', 0.12 * h * Math.cos(a), 0.12 * h * Math.sin(a), -0.2 * bh, bh, a * 1.7]);
  }
  return out;
};
