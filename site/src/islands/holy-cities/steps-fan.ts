// The fan over the steps before the basilica (levels.ts FAN: its form, its sources and where its axis lies), as his
// DSC_6834 dresses it (November 29, Jack's notes on "Rome façade: colours matched to the new edit": "the ramps are going
// vertically down the steps, but ... [in] my photo the steps are kind of going down diagonally"; "there's a marble stone
// texture on our ramp steps but in my photo there are not"; "the stone on top is kind of going outward like this").
// The parallel grass strips and slab paths that stood here from October are gone; in his frame nothing lies on the
// straight steps.
//
// THE LINES, straight and the same either side of the axis (w = out + rise·x, metres from it, x metres down), read off
// two aerial frames of the day's broadcast (looked at, none of it here) rectified by the LiDAR's fan, and off his
// DSC_6834 through the camera that the two were solved with together (the log, rome-colour-2026-11-29): the two agree to
// 10 cm over the top half and to 30 cm further down.
//  - the LANE on the axis, a worn grey stone, 1.26 m either side at the top and a little wider down (his frame, version 5:
//    1.2 to 1.35 m all the way to the foot of it), a thin pale strip
//    along each edge of it;
//  - three lawns a side: G2 along the lane from 1.3 + 0.045x to 1.6 + 0.085x, G1 from 1.45 + 0.235x to 1.75 + 0.34x, G0 from
//    1.75 + 0.51x to 1.9 + 0.665x, white stone between them and from G0 to the fan's edge; they begin on an arc 7.1 m from
//    the fan's apex, rounded, and end on one 1.25 m inside its rim.
//  - the treads' noses, level lines across all of it, about 1.1 m apart on the lane, at the straight steps' own heights:
//    each runs on into a straight step's.
//  - eleven olive bushes a side, on the lawns (those his frame has by their feet in it, the rest by the broadcast's).
//  ESTIMATED: the lip (2 to 3 cm, from the lines' thickness).
import { BufferAttribute, BufferGeometry, MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, attribute, color, float, floor, fract, fwidth, hash, max, mix, mx_noise_float, positionWorld, smoothstep, vec3 } from 'three/tsl';
import { bedAndFoot, where } from './materials';
import { FAN, FAN_TURN, PLATFORM, fanInside, fanOver, fanRay, fanSurface, platformProfile } from './levels';

/** The lane's half-width: its stone, and the pale strip along its edge (LANE_STRIP wide) to the lawn. */
export const LANE = { out: 1.26, rise: 0.015, strip: 0.22 } as const;
export const laneHalf = (x: number): number => LANE.out + LANE.rise * x;
/** The heights of the treads' noses, down from the sagrato's edge: the straight steps' own (levels.ts PLATFORM), then
 *  on by the same rise to the paving at the rim. */
const NOSES: readonly number[] = (() => {
  const out: number[] = [FAN.y0];
  for (const r of PLATFORM.runs) if (r.n && r.a0 >= FAN.a0 - 0.1) {
    if (r.y0 < out[out.length - 1] - 0.05) out.push(r.y0);
    for (let k = 1; k <= r.n; k++) out.push(r.y0 - (k * (r.y0 - r.y1)) / r.n);
  }
  while (out[out.length - 1] > 3.2) out.push(out[out.length - 1] - 0.185);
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
  const pos: number[] = [], fan: number[] = [], tread: number[] = [], idx: number[] = [], bare: boolean[] = [];
  // (none where the straight steps are what shows: slivers of it stood out of them there)
  const tri = (...q: [number, number, number, number, number, number]): void => {
    for (const v of [q.slice(0, 3), q.slice(3)]) if (!v.every((i) => bare[i])) idx.push(...v);
  };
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
    const end = at(far), rim = fanSurface(...end), tread = FAN.a0 + end[0] < PLATFORM.east ? Math.min(rim, platformProfile(FAN.a0 + end[0])) : rim;
    const r = NOSES.map((y) => {
      if (y >= FAN.y0) return near;
      if (y <= rim) return far;
      let lo = near, hi = far;
      for (let n = 0; n < 24; n++) { const m = (lo + hi) / 2; if (fanSurface(...at(m)) > y) lo = m; else hi = m; }
      // (worn: the nose wanders a couple of centimetres)
      const mid = (lo + hi) / 2, [x, w] = at(mid), e = FAN.a0 + x < PLATFORM.east ? fanOver(x, w) : 1;
      const worn = 0.03 * Math.sin(turn * 61 + y * 37) * Math.sin(turn * 23 + y * 91) + 0.04 * Math.sin(2.3 * w + y * 53) + 0.018 * Math.sin(6.7 * w + y * 31);
      // (where it has not risen out of the steps, 3 cm back under them, so they are what shows)
      return Math.max(near, Math.min(far, mid + worn * Math.min(1, 2 * e) - 0.03 * (1 - Math.min(1, 8 * e))));
    });
    // (past the last nose before its edge, the straight step's own tread: on the slope over it a corner of it stood up through the step)
    return { at, r, y: NOSES.map((y) => (y > rim ? y : tread)), far };
  });
  const lip = (j: number, k: number): number => {
    const q = rays[j];
    if (q.r[k] >= q.far - 1e-4) return 0;
    const [x, w] = q.at(q.r[k]), rise = k + 1 < K ? NOSES[k] - NOSES[k + 1] : 0.185, e = fanOver(x, w);
    return (rise + 0.012) * (1 - e) + (Math.abs(w) < laneHalf(x) ? LANE_LIP : LIP) * e;
  };
  const put = (j: number, r: number, y: number, k: number, back: number, down: number): number => {
    const [x, w] = rays[j].at(r);
    const under = FAN.a0 + x < PLATFORM.east ? 0.02 * (1 - Math.min(1, 8 * fanOver(x, w))) : 0;
    pos.push(...world(FAN.a0 + x, FAN.s + w, y - Math.max(under, 0.012 * Math.max(0, 1 - fanInside(x, w) / 0.1))));
    bare.push(FAN.a0 + x < PLATFORM.east && fanOver(x, w) < 0.03);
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
      if (m) for (let j = 0; j < N; j++) if (rays[j].r[k] < rays[j].far || rays[j + 1].r[k] < rays[j + 1].far) tri(last[j], last[j + 1], row[j], row[j], last[j + 1], row[j + 1]);
      last = row;
    }
    // the lip under this tread's nose, looking east
    if (k + 2 < K) {
      const top = rays.map((q, j) => put(j, q.r[k + 1], q.y[k + 1], k, lip(j, k + 1), 0)), foot = rays.map((q, j) => put(j, q.r[k + 1], q.y[k + 1] - lip(j, k + 1), k, lip(j, k + 1), 1));
      for (let j = 0; j < N; j++) if (lip(j, k + 1) > 0 || lip(j + 1, k + 1) > 0) tri(top[j], top[j + 1], foot[j], foot[j], top[j + 1], foot[j + 1]);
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
  const half = float(LANE.out).add(f.x.mul(LANE.rise));
  // (each noise only where what it draws is: the fan is a tenth of his frame and paid for on every pixel of it)
  const inner = half.sub(LANE.strip).sub(abs(f.y));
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
  const flank = smoothstep(0.4, 2.2, abs(f.y).sub(f.x.mul(0.665).add(2.4)));
  const white = mix(color(0xaba8a7), color(0x989491), flank).mul(wear.mul(0.16).add(tone.mul(0.05)).add(1));
  // (the lane: rough, worn into hollows, mottled, its treads' lines stronger)
  const lane = where(grey.greaterThan(0), vec3(0, 0, 0), () => {
    const rough = mx_noise_float(p.mul(vec3(2.1, 5, 2.1))).mul(0.24).add(mx_noise_float(p.mul(vec3(9, 22, 9))).mul(0.2)).add(mx_noise_float(p.mul(38)).mul(0.16));
    return mix(color(0x8b8986), color(0x656460), smoothstep(1, 8, f.x)).mul(wear.mul(0.2).add(rough).add(tone.mul(0.24)).add(1)).mul(mix(float(0.86), float(1.1), smoothstep(0, 0.45, t.y.add(mx_noise_float(p.mul(2.7)).mul(0.1))))) as unknown as ReturnType<typeof vec3>;
  });
  // (a tall face, by the fan's edge, is the straight steps' riser: their tone, the lower flight's a step greyer: materials.ts paved)
  const tall = face.mul(smoothstep(0.022, 0.04, t.y));
  const riser = where(tall.greaterThan(0), vec3(0, 0, 0), () => color(0xc9c7c3).mul(wear.mul(0.06).add(1)).mul(bedAndFoot(p, t.z)).mul(smoothstep(5.72, 5.62, p.y).mul(0.22).oneMinus()) as unknown as ReturnType<typeof vec3>);
  // (a lip's face stands to the light as a riser does: lifted to its tread's own tone, so only its worn foot is drawn)
  m.colorNode = mix(mix(white.mul(face.mul(0.45).add(1)), lane.mul(face.mul(0.12).add(1)), grey), riser, tall).mul(mix(vec3(1, 1, 1), vec3(0.62, 0.52, 0.47), max(foot.mul(grey.mul(0.3).add(0.6)), max(seam, hair.mul(0.45))).mul(float(1).sub(tall))));
  return m;
}

/** A lawn: between two straight lines, each [out, rise] (metres from the axis at x metres down it: out + rise·x), on one
 *  side (+1 south). `lap` is how far its cut edges stand out over each nose, against the 2 cm of overNose (the lane's
 *  lawns, which his frame sees edge on, a little further). `from`: where it begins, if not on LAWN's arc (the northern
 *  outermost: its head shows over the two before it 1.1 m further down than the southern one's; version 5). `joins`: to how
 *  far down its inner side keeps to 0.3 m of white from the lawn beside it, less than the broadcast's plan has (his
 *  frame has no stone between the northern two to about 8 m down, where it opens: that much the nearer one's turf hides from
 *  where he stood). */
export interface Wedge { side: 1 | -1; inner: readonly [number, number]; outer: readonly [number, number]; lap: number; from?: number; joins?: number; met?: number }
export const WEDGES: readonly Wedge[] = ([1, -1] as const).flatMap((side) => [
  { side, inner: [LANE.out, LANE.rise], outer: [1.56, 0.07], lap: 1.8, ...(side < 0 ? { met: 8.4 } : {}) },
  { side, inner: [1.45, 0.235], outer: [1.8, 0.352], lap: 1.2, ...(side < 0 ? { joins: 8.4 } : {}) },
  { side, inner: [1.85, 0.522], outer: [1.9, 0.665], lap: 1, ...(side < 0 ? { from: 8.3 } : {}) },
] as const);
/** Where the lawns begin (metres from the fan's apex) and end (from the rim's centre). */
const LAWN = { from: 7.1, to: 9.95, round: 0.3 } as const;
/** Where a line of slope [o, k] leaves the arc the lawns begin on and meets the one they end on. */
const lineEnds = (o: number, k: number, from: number): [number, number] => {
  const root = (c: number, r: number): number => { const A = 1 + k * k, B = o * k - c, C = c * c + o * o - r * r; return (-B + Math.sqrt(Math.max(0, B * B - A * C))) / A; };
  return [root(-FAN.apex, from), root(FAN.centre, LAWN.to)];
};
/** A lawn's inner side, x metres down: its line, or drawn in toward the lawn beside it (`joins`, eased over 3 m). */
const innerAt = (g: Wedge, x: number): number => {
  const line = g.inner[0] + g.inner[1] * x;
  if (!g.joins) return line;
  const beside = WEDGES[0].outer[0] + WEDGES[0].outer[1] * x + 0.3, t = Math.min(1, Math.max(0, (x - g.joins) / 3));
  return Math.min(line, beside + (line - beside) * t * t * (3 - 2 * t));
};
/** Whether a lawn's inner side (j 0) or outer one (j COLS) runs along the lawn beside it at x (version 6; `joins` on the one,
 *  `met` on the other): its side there is turf like its top, not the dark cut edge, which drew a line between the northern
 *  two that his frame does not have. */
const meets = (g: Wedge, x: number, j: number): boolean => { const to = j === 0 ? g.joins : j === COLS ? g.met : undefined; return to !== undefined && x < to + 0.6; };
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
const COLS = 8, ROW = 0.13;
/** `edge` on the turf's cut sides: inside the mask, so they are whole. */
const SIDE = 0.07;
/** A lawn's lines across it, each from its own start to its end: `f` 0 at the inner side, 1 at the outer, closer together
 *  by the sides; the corners rounded. */
interface Line { f: number; o: number; k: number; x0: number; x1: number }
const lawnLines = (g: Wedge): Line[] => Array.from({ length: COLS + 1 }, (_, j) => {
  const f = (1 - Math.cos((Math.PI * j) / COLS)) / 2, o = g.inner[0] + (g.outer[0] - g.inner[0]) * f, k = g.inner[1] + (g.outer[1] - g.inner[1]) * f;
  const [x0, x1] = lineEnds(o, k, g.from ?? LAWN.from);
  const corner = (x: number): number => {
    const wide = g.outer[0] - g.inner[0] + (g.outer[1] - g.inner[1]) * x, r = Math.min(LAWN.round, wide / 2), d = r - Math.min(f, 1 - f) * wide;
    return d > 0 ? r - Math.sqrt(Math.max(0, r * r - d * d)) : 0;
  };
  return { f, o, k, x0: x0 + corner(x0), x1: x1 - corner(x1) };
});
/** The lawns as a sheet `lift` over the fan (one, or a stack of `layers` up to `height` over it: the lawn's shells),
 *  each vertex with its distance inside its lawn's edge (`edge`) and, stacked, its share of the height (`shell`); the
 *  plate with a skirt round it (the turf's cut edge, dark in his frame: `shell` 2 at its top to 4 at its foot). `rim` metres wider each side than the
 *  lawn, for the ragged mask. */
export function fanGrass(world: ToWorld, o: { lift: number; rim: number; layers?: number; height?: number; skirt?: number }): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], edge: number[] = [], shell: number[] = [], idx: number[] = [];
  const at = (g: Wedge, x: number, w: number, lift: number, e: number, sh: number, n: P3 = [0, 1, 0]): number => {
    pos.push(...world(FAN.a0 + x, FAN.s + g.side * w, fanSurface(x, g.side * w) + lift));
    nor.push(...n);
    edge.push(e);
    shell.push(sh);
    return pos.length / 3 - 1;
  };
  for (const g of WEDGES) {
    const lines = lawnLines(g), m = Math.ceil(Math.max(...lines.map((q) => q.x1 - q.x0)) / ROW);
    // a point of line j, row r; out: past the side by the nose's lap, and by `rim`
    const point = (j: number, r: number, rim: number): [number, number] => {
      const q = lines[j], x = q.x0 + ((q.x1 - q.x0) * r) / m, w = q.o + q.k * x - (1 - q.f) * (g.inner[0] + g.inner[1] * x - innerAt(g, x)), side = j === 0 ? -1 : j === COLS ? 1 : 0;
      return [x, w + side * (g.lap * overNose(x, g.side * w) + rim)];
    };
    const n = o.layers ?? 1;
    for (let l = 1; l <= n; l++) {
      const lift = o.lift + ((o.height ?? 0) * l) / n;
      let last: number[] | null = null;
      for (let r = 0; r <= m; r++) {
        const row = lines.map((q, j) => {
          const [x, w] = point(j, r, o.rim), i = innerAt(g, x), u = g.outer[0] + g.outer[1] * x;
          const along = Math.min(r, m - r) * ((q.x1 - q.x0) / m) * 0.8 + 0.04;
          const side = j === 0 || j === COLS, turf = (k: number): number => (meets(g, x, k) ? 0.12 : 0);
          return at(g, x, w, lift, side && !meets(g, x, j) ? -o.rim : Math.min(turf(0) + w - i, turf(COLS) + u - w, along), l / n);
        });
        if (last) for (let j = 0; j < COLS; j++) {
          const q = g.side > 0 ? [last[j], last[j + 1], row[j], row[j], last[j + 1], row[j + 1]] : [last[j], row[j], last[j + 1], row[j], row[j + 1], last[j + 1]];
          idx.push(...q);
        }
        last = row;
      }
    }
    if (o.skirt) {
      // round the lawn: down its inner side, across its foot, up its outer side, across its head
      const loop: [number, number, P3, boolean][] = [];
      const go = (j: number, r: number, n3: P3): void => { const [x, w] = point(j, r, 0), turf = meets(g, x, j); loop.push([x, w, turf ? [0, 1, 0] : n3, turf]); };
      for (let r = 0; r <= m; r++) go(0, r, [g.side * 0.8, 0.6, 0]);
      for (let j = 1; j < COLS; j++) go(j, m, [0, 0.6, 0.8]);
      for (let r = m; r >= 0; r--) go(COLS, r, [-g.side * 0.8, 0.6, 0]);
      for (let j = COLS - 1; j >= 0; j--) go(j, 0, [0, 0.6, -0.8]);
      let last: [number, number] | null = null;
      for (const [x, w, n3, turf] of loop) {
        // (its top a centimetre over the plate, which is flat between its columns: level with it, the stone showed through as dots)
        const now: [number, number] = [at(g, x, w, o.lift + 0.012, turf ? 0.2 : SIDE, turf ? 1 : 2, n3), at(g, x, w, o.lift - o.skirt, turf ? 0.2 : SIDE, turf ? 1 : 4, n3)];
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

/** The bushes on it (olive branches with palm in them, about a metre): [x, w, height], the same eleven either side, three
 *  on G0, four on G1, four along the lane's edge of G2. The first nine are his frame's (their heights read in it). */
export const FAN_BUSHES: readonly (readonly [number, number, number])[] = (() => {
  const all: [number, number, number][] = [
    [5.6, 5.4, 1.1], [8.6, 7.1, 1.1], [12.4, 9.0, 1.05],
    [4.9, 3.1, 0.8], [8.2, 4.0, 1.15], [12.8, 5.3, 1.0], [17.2, 6.6, 1.0],
    [6.7, 1.8, 1.0], [11.4, 2.2, 1.1], [15.8, 2.6, 1.0], [19.5, 3.0, 1.05],
  ];
  // (the nine in his frame stand on its own rays, and 0.67 to 0.95 m tall. Version 5, with his lens at its solved height and the
  // fan's surface at the LiDAR's: five of the seven southern ones come out within 0.1 to 0.45 m of the plan the broadcast gives by
  // themselves; the two northern, feet behind the lawns, stand on the lawn their rays cross)
  const his: [number, number, number][] = [[5.48, 5.36, 0.97], [9.2, 7.42, 1.0], [4.47, 2.93, 0.71], [8.36, 3.99, 0.87], [6.64, 1.6, 0.82], [13.0, 5.31, 0.93], [11.9, 2.25, 1.0], [4.75, -4.58, 0.97], [4.2, -4.45, 0.86]];
  const south = [0, 1, 3, 4, 7, 5, 8], north = [7, 3], mirror = ([x, w, h]: [number, number, number]): [number, number, number] => [x, -w, h];
  const rest = (seen: number[]): [number, number, number][] => all.filter((_, k) => !seen.includes(k));
  // (and none on the north side where his frame shows bare grass: the outermost's foot and the second's would stand at its
  // right edge, so the outermost is left out and the second stands a step further out; version 5)
  return [...his, ...rest(south), ...rest(north).filter((b) => b !== all[0]).map((b) => mirror(b === all[4] ? [b[0], b[1] + 0.6, b[2]] : b))];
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
