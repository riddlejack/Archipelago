// Where Jack stood for the lighthouse frame (mallorca-20250406-013), made for his figure (touches/photographer.ts): the
// cape's limestone breaking out of the hillside in level beds, one under his feet and others under his tripod's feet,
// running along the slope's contour and thinning out into it at their ends, as bedded limestone weathers out of a
// hill. Built only when he is on this island (photographerOn), so ?photographer=off leaves the island as it was;
// `?s2sjack=slope` leaves it out (him and the tripod on the bare slope, as before November 6).
//
// Why (Jack, November 6: "I do remember being pretty close to that cliffside ... I think you're having me stand on
// pretty steep or sheer ground though ... the tripod looks like it's going to fall off the cliff"; the wis-spots
// notes have the numbers): his lens is the door's eye, the lighthouse builder's solve from the frame's light trails,
// and nowhere within the match's reach does the island's ground give level footing at the lens's height (the 0.5 m
// survey there is a slope of about 40 degrees). Real limestone on that hill breaks into beds and ledges (rock.ts; his
// frame's foreground) that a 0.5 m survey smooths into one slope. So the lens stays where the photograph puts it, and
// the beds are what he and the tripod stood on.
//
// THE SECOND LEDGE (November 6, his "reads as a block"): the first was two level oblongs, one under him and one under
// the tripod, cut square across his heading, in a stone of their own (a flat warm grey, darker down the faces): from
// 20 m a dark plinth on the hillside. Now:
//  - the beds are found from the tripod as it will stand (each leg at the Befree's first stop, 22 degrees, from its
//    hinge under the lens, to a bed just proud of the slope under its foot, or as low as the leg reaches), and his
//    feet: a bed for each level they need, beds within a few centimetres of each other one bed;
//  - each bed runs along the slope's contour (the fall line from the island's own heights), from where its level top
//    comes out of the hillside behind to a broken lip in front, wide enough round every foot on it, and tapers into
//    the slope at either end; a tall face steps out once below its lip as a thinner bed;
//  - the lip is rounded and chipped, the faces lean out a little to their foot and are broken into the layers of the
//    stone, and each bed goes down under the ground below it;
//  - and they wear the island's own ground (ground.ts, the same sheets and tiles read at the same world position, its
//    normal sheet left out so a level top is lit as level): the cape's grey limestone and its orthophoto's colour on
//    the tops, rock.ts's photographed limestone on the faces, as the hillside's own steps are drawn.
import { ShapeUtils, Vector2 } from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, normalWorld, positionWorld, smoothstep, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { photographerOn, spotOf } from '../touches/photographer';
import type { IslandContext } from '../types';

/** where his soles are, in his frame (metres from his feet along his heading, and across to his right): the figure's
 *  (photographer-sand-to-sea.glb, its vertices within 4 cm of his feet: heels 0.095 back, toes 0.264 ahead, 0.203 to
 *  either side) */
const SOLES: [number, number, number, number] = [-0.1, 0.27, -0.21, 0.21];
/** his lens over his feet as his figure is posed (pipeline/photographer_figure.py OUTFITS sand-to-sea door_laf, the
 *  file's extras lensAboveFeet, pipeline/photographer_spots.json lensAboveFeet): his bed's top is the door's eye less
 *  this, so the lens stays on the eye (November 6: 0.86 here against the figure's 0.786 put the lens 6.4 cm under it) */
const LENS_ABOVE_FEET = 0.786;
/** the level tops' tint (lab: ?ledgetint=r,g,b; 0 none, as before) */
const _lt = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('ledgetint') : null;
const LEDGE_TINT: [number, number, number] | null = _lt === '0' ? null
  : _lt && _lt.split(',').length === 3 ? (_lt.split(',').map(Number) as [number, number, number]) : [0.8, 0.76, 0.69];
/** the tripod as photographer.ts sets it (the kit's numbers, pipeline/photographer_kit.py): the column's axis behind
 *  the lens's front, its hinges under the lens's axis and out from the column, the legs' first stop from the vertical,
 *  their azimuths from his heading toward his left, and the length the beds are planned for (the Befree's full 1.23 m,
 *  less a margin) */
const COLUMN_BACK = 0.064, HINGE_BELOW_LENS = 0.1943, HINGE_R = 0.033;
const LEG_STOP = (22 * Math.PI) / 180, LEG_AZ = [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3], LEG_PLAN = 1.16;
/** a tripod foot's bed: its top this far over the slope under the foot; within this of another bed's top, that bed */
const FOOT_LIFT = 0.025, MERGE = 0.07;
/** rock round each foot to the lip (metres): his, the tripod's */
const MARGIN_HIS = 0.07, MARGIN_FOOT = 0.13;
/** a bed: how far it runs on along the contour past its outermost foot, either way (from the first to the second,
 *  by a noise: a band of the hill's rock, not a step cut for him); its natural depth from where it comes out of the
 *  slope to its lip; how far its outline goes back into the slope */
const RUN_ON = [0.7, 1.5], DEPTH = 0.13, BURY_BACK = 0.14;
/** the lip: the top's edge worn over this much; the faces' lean out per metre down; how far under the ground a face
 *  goes; the faces' joints, about this far apart along the lip, each block standing a little out or in */
const ARRIS = 0.022, BATTER = 0.2, BURY = 0.12, JOINT = 0.26;
/** a face taller than this steps out once below its lip, as a thinner bed */
const STEP_FACE = 0.3;
/** the stone's light kept down a face (the island's ground is lit as open ground: under a lip and toward its foot in
 *  the slope a face sees less of the sky and the sun), from the top to its foot */
const SHADE = { top: 1, lip: 0.94, upper: 0.8, lower: 0.68, foot: 0.55 };
/** points along each edge of a bed's outline */
const N = 44;

export interface JackLedge {
  mesh: THREE.Mesh;
  /** his bed's top (his feet), and the tripod's beds' tops, world y */
  top: number;
  beds: number[];
}

/** a small hash, for the beds' broken outlines */
const hash = (i: number, k: number): number => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s) - 0.5;
};
/** a smooth noise along a line, -0.5..0.5 */
const wave = (x: number, seed: number): number => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return hash(i, seed) * (1 - u) + hash(i + 1, seed) * u;
};

/** The ledge's own stone, where the island's ground material is not to hand (the cape painted): a warm limestone grey
 *  read off the hillside round it, lighter on the weathered tops, a little darker and streaked down the faces. */
function ownStone(top: number): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.93, metalness: 0 });
  const p = positionWorld;
  const big = mx_noise_float(p.mul(0.9)), mid = mx_noise_float(p.mul(3.1)), fine = mx_noise_float(p.mul(11.0));
  const streak = mx_noise_float(vec3(p.x.mul(5.0), p.y.mul(0.6), p.z.mul(5.0)));
  const up = smoothstep(0.55, 0.85, normalWorld.y);
  const base = mix(vec3(0.3, 0.27, 0.22).mul(float(1).add(streak.mul(0.18))), vec3(0.34, 0.31, 0.26), up);
  const foot = mix(float(0.75), float(1), smoothstep(top - 1.1, top - 0.05, p.y)).max(up);
  m.colorNode = base.mul(foot).mul(float(1).add(big.mul(0.14)).add(mid.mul(0.1)).add(fine.mul(0.07)));
  m.name = 'jack ledge stone';
  return m;
}

interface Point { s: number; t: number; m: number }
interface Bed { y: number; points: Point[]; sub?: boolean; t0?: number; t1?: number; front?: number }

export function createJackLedge(
  ctx: IslandContext,
  door: { position: [number, number, number]; target: [number, number, number]; eye?: number },
  /** the island's ground material made afresh for a mesh of its own (def.ts), or null for the ledge's own stone */
  groundMaterial: (() => THREE.Material) | null = null,
): JackLedge | null {
  if (!photographerOn(ctx.query, 'sand-to-sea') || ctx.query.get('s2sjack') === 'slope') return null;
  const spot = spotOf('sand-to-sea', door);
  if (!spot) return null;
  const fx = Math.sin(spot.yaw), fz = Math.cos(spot.yaw);
  // his frame: a along his heading, c to his right
  const world = (a: number, c: number): [number, number] => [spot.x + fx * a - fz * c, spot.z + fz * a + fx * c];
  const ground = (a: number, c: number): number => ctx.heightAt(...world(a, c));
  const dx = door.position[0] - spot.x, dz = door.position[2] - spot.z;
  const lensA = dx * fx + dz * fz, lensC = -dx * fz + dz * fx;
  const eyeY = door.eye !== undefined ? ctx.heightAt(door.position[0], door.position[2]) + door.eye : door.position[1];
  const colA = lensA - COLUMN_BACK, colC = lensC;

  // ---- the slope's fall line, about the tripod (the heights' gradient over a metre), and its contour
  let ga = (ground(colA + 0.5, colC) - ground(colA - 0.5, colC)), gc = (ground(colA, colC + 0.5) - ground(colA, colC - 0.5));
  if (Math.hypot(ga, gc) < 1e-3) { ga = -1; gc = 0; }
  const gl = Math.hypot(ga, gc);
  // s: downhill; t: along the contour, to the downhill's left as one faces down it
  const sA = -ga / gl, sC = -gc / gl, tA = -sC, tC = sA;
  const toS = (a: number, c: number): Point => ({ s: a * sA + c * sC, t: a * tA + c * tC, m: 0 });
  const fromS = (s: number, t: number): [number, number] => [s * sA + t * tA, s * sC + t * tC];
  const gst = (s: number, t: number): number => ground(...fromS(s, t));

  // ---- his bed: its top where his pose puts his feet under the door's eye
  let soles = -Infinity;
  for (let a = SOLES[0]; a <= SOLES[1] + 1e-6; a += 0.04) for (let c = SOLES[2]; c <= SOLES[3] + 1e-6; c += 0.04) soles = Math.max(soles, ground(a, c));
  // (where the ground under his soles is higher than that, the bed is raised to it, less the centimetre a sole may
  // press into: his lens then stands that much over the door's eye, which the door's fade hides from the end view)
  const top = Math.max(eyeY - LENS_ABOVE_FEET, soles - 0.01);
  // (the tripod's hinges under his lens as it then stands)
  const hingeY = top + LENS_ABOVE_FEET - HINGE_BELOW_LENS;
  const beds: Bed[] = [{ y: top, points: [] }];
  for (const [a, c] of [[SOLES[0], SOLES[2]], [SOLES[0], SOLES[3]], [SOLES[1], SOLES[2]], [SOLES[1], SOLES[3]], [0, 0]]) beds[0].points.push({ ...toS(a, c), m: MARGIN_HIS });

  // ---- the tripod's feet: each leg at the stop, its foot on a bed just proud of the slope under it, or as low as the
  // leg reaches (planned with the column down); a bed within MERGE of another's top is that one
  const footAt = (k: number, y: number): [number, number] => {
    const r = HINGE_R + Math.max(0, hingeY - y) * Math.tan(LEG_STOP);
    // (azimuth from his heading toward his left: his left is -c)
    return [colA + Math.cos(LEG_AZ[k]) * r, colC - Math.sin(LEG_AZ[k]) * r];
  };
  const lowest = hingeY - LEG_PLAN * Math.cos(LEG_STOP);
  for (let k = 0; k < 3; k++) {
    let y = ground(colA, colC);
    for (let i = 0; i < 8; i++) y = Math.min(top, Math.max(lowest, ground(...footAt(k, y)) + FOOT_LIFT));
    const bed = beds.find((b) => Math.abs(b.y - y) < MERGE && b.y >= y - 1e-6) ?? beds.find((b) => Math.abs(b.y - y) < MERGE);
    if (bed) {
      // (raised to the bed's top, the foot lands a little nearer the column: taken there)
      bed.points.push({ ...toS(...footAt(k, bed.y)), m: MARGIN_FOOT });
    } else beds.push({ y, points: [{ ...toS(...footAt(k, y)), m: MARGIN_FOOT }] });
  }

  // ---- where a bed's level top comes out of the slope behind, along the fall line at t
  const backAt = (y: number, t: number): number => {
    let lo = -3, hi = 3;
    if (gst(lo, t) < y) return lo;
    if (gst(hi, t) > y) return hi;
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2;
      if (gst(m, t) > y) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  };

  // ---- the outline of a bed in (s, t): its lip in front, its back in the slope; a tall face steps out below its lip
  const pos: number[] = [];
  const shade: number[] = [];
  const index: number[] = [];
  const subs: Bed[] = [];
  let seed = 3;
  const buildBed = (bed: Bed): void => {
    seed += 7;
    const ts = bed.points.map((p) => p.t);
    const t0 = bed.t0 ?? Math.min(...ts) - RUN_ON[0] - (0.5 + wave(seed, 1)) * (RUN_ON[1] - RUN_ON[0]);
    const t1 = bed.t1 ?? Math.max(...ts) + RUN_ON[0] + (0.5 + wave(seed, 2)) * (RUN_ON[1] - RUN_ON[0]);
    const front: [number, number][] = [], back: [number, number][] = [];
    let tallest = 0, tallestT = 0;
    for (let i = 0; i <= N; i++) {
      const u = i / N, t = t0 + (t1 - t0) * u;
      const sb = backAt(bed.y, t);
      // its own depth: fullest in the middle, none at the ends, broken at two sizes
      const shape = Math.pow(Math.sin(Math.PI * u), 0.6);
      let sf = sb + Math.max(0, shape * (DEPTH * (bed.sub ? 0.6 : 1) + wave(t * 3 + seed, 3) * 0.12 + wave(t * 11 + seed, 4) * 0.05));
      if (bed.front !== undefined) sf = Math.max(sf, sb + shape * Math.max(0, bed.front - sb) * (0.8 + wave(t * 5 + seed, 5) * 0.3));
      // round every foot on it: the lip a margin past it, falling off either side of it
      for (const p of bed.points) {
        const off = Math.max(0, Math.abs(t - p.t) - p.m);
        sf = Math.max(sf, p.s + p.m - off * off * 6 - off * 0.4);
      }
      sf = Math.max(sf, sb + 0.01);
      front.push([sf, t]);
      back.push([Math.min(sb, sf) - BURY_BACK * (0.6 + 0.4 * shape), t]);
      const h = bed.y - gst(sf, t);
      if (h > tallest) { tallest = h; tallestT = t; }
    }
    // the outline, counter-clockwise in (s, t) seen from above: the lip from t0 to t1, then the back from t1 to t0
    const ring: [number, number][] = [...front, ...back.slice().reverse()];
    // a tall face: a thinner bed below the lip, stepping out a little past it, over part of its length
    if (!bed.sub && tallest > STEP_FACE) {
      const half = (t1 - t0) * (0.18 + 0.08 * (0.5 + wave(seed, 6)));
      const mid = Math.max(t0 + half, Math.min(t1 - half, tallestT + wave(seed, 7) * 0.2));
      const lipAt = (t: number): number => {
        let best = front[0][0], d = Infinity;
        for (const [s, tt] of front) if (Math.abs(tt - t) < d) { d = Math.abs(tt - t); best = s; }
        return best;
      };
      subs.push({ y: bed.y - tallest * (0.5 + 0.1 * wave(seed, 8)), points: [], sub: true, t0: mid - half, t1: mid + half, front: lipAt(mid) + 0.05 + 0.07 * (0.5 + wave(seed, 9)) });
    }
    mesh(ring, bed);
  };

  // ---- a bed's mesh: the top, the worn lip, the face down under the ground in blocks, from its outline
  const near = (s: number, t: number, bed: Bed): number => Math.min(Infinity, ...bed.points.map((p) => Math.hypot(s - p.s, t - p.t) - p.m));
  /** a direction in (s, t) as a world one */
  const dirW = (ds: number, dt: number): [number, number] => {
    const [a, c] = fromS(ds, dt);
    return [fx * a - fz * c, fz * a + fx * c];
  };
  const mesh = (ring: [number, number][], bed: Bed): void => {
    const M = ring.length;
    // outward normals in plan
    const nrm = ring.map((_, i) => {
      const [s0, t0] = ring[(i - 1 + M) % M], [s1, t1] = ring[(i + 1) % M];
      const ds = s1 - s0, dt = t1 - t0, l = Math.hypot(ds, dt) || 1;
      return [dt / l, -ds / l] as [number, number];
    });
    // (which way out is: the side away from the ring's middle)
    const cs = ring.reduce((a, p) => a + p[0], 0) / M, ct = ring.reduce((a, p) => a + p[1], 0) / M;
    const flip = ring.reduce((a, p, i) => a + (p[0] - cs) * nrm[i][0] + (p[1] - ct) * nrm[i][1], 0) < 0 ? -1 : 1;
    const out = nrm.map(([a, b]) => [a * flip, b * flip] as [number, number]);
    const outW = out.map(([a, b]) => dirW(a, b));
    const base = pos.length / 3;
    const put = (s_: number, t: number, y: number, k: number): void => {
      const [a, c] = fromS(s_, t);
      const [x, z] = world(a, c);
      pos.push(x, y, z);
      shade.push(k);
    };
    // the joints: blocks along the lip, each standing a little out or in down the face
    const arc: number[] = [0];
    for (let i = 1; i < M; i++) arc.push(arc[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
    const block = (i: number, k: number): number => hash(Math.floor(arc[i] / JOINT + 0.5 + wave(seed, 13)), seed * 3 + k);
    // (worn and chipped where no foot is near)
    const chip = ring.map(([s_, t], i) => (near(s_, t, bed) > 0.12 ? Math.max(0, wave(arc[i] * 3.5 + seed, 10) + 0.12) * 0.045 : 0));
    const footY = ring.map(([s_, t], i) => {
      const [o0, o1] = out[i];
      const h = Math.max(0.05, bed.y - gst(s_, t));
      return Math.min(bed.y - 0.05, gst(s_ + o0 * BATTER * h, t + o1 * BATTER * h) - BURY);
    });
    const down = (i: number, f: number): number => bed.y - ARRIS - (bed.y - ARRIS - footY[i]) * f;
    const rings: { y: (i: number) => number; o: (i: number) => number; k: number }[] = [
      // the top's edge, for the top (level, its own normal), and again for the lip below it
      { y: () => bed.y, o: () => -ARRIS, k: SHADE.top },
      { y: () => bed.y, o: () => -ARRIS, k: SHADE.top },
      // (the lip's outline worn smooth, its blocks showing only lower down the face: a joint opens below the lip)
      { y: (i) => bed.y - ARRIS - chip[i], o: (i) => -chip[i] * 0.5 + wave(arc[i] * 6 + seed, 14) * 0.012, k: SHADE.lip },
      { y: (i) => down(i, 0.34), o: (i) => BATTER * (bed.y - down(i, 0.34)) + block(i, 2) * 0.025 + wave(arc[i] * 5 + seed, 11) * 0.015, k: SHADE.upper },
      { y: (i) => down(i, 0.68), o: (i) => BATTER * (bed.y - down(i, 0.68)) + block(i, 3) * 0.06 + wave(arc[i] * 4 + seed, 12) * 0.02, k: SHADE.lower },
      { y: (i) => footY[i], o: (i) => BATTER * (bed.y - footY[i]) + block(i, 3) * 0.06, k: SHADE.foot },
    ];
    for (const r of rings) for (let i = 0; i < M; i++) {
      const [s_, t] = ring[i], o = r.o(i);
      put(s_ + out[i][0] * o, t + out[i][1] * o, r.y(i), r.k);
    }
    // each triangle wound to face the way it should (the top up, the faces out)
    const tri = (a: number, b: number, c: number, ex: number, ey: number, ez: number): void => {
      const P = (v: number) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
      const [p, q, r] = [P(a), P(b), P(c)];
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * ex + ny * ey + nz * ez >= 0) index.push(a, b, c);
      else index.push(a, c, b);
    };
    // the top: the inset ring's polygon
    const contour = ring.map(([s_, t], i) => new Vector2(s_ - out[i][0] * ARRIS, t - out[i][1] * ARRIS));
    for (const [p, q, r] of ShapeUtils.triangulateShape(contour, [])) tri(base + p, base + q, base + r, 0, 1, 0);
    // the bands between the rings, from the lip's
    for (let k = 1; k + 1 < rings.length; k++) for (let i = 0; i < M; i++) {
      const j = (i + 1) % M;
      const a = base + k * M + i, b = base + k * M + j, c = base + (k + 1) * M + i, d = base + (k + 1) * M + j;
      const ex = outW[i][0] + outW[j][0], ez = outW[i][1] + outW[j][1], ey = k === 1 ? 0.8 : 0;
      tri(a, c, b, ex, ey, ez);
      tri(b, c, d, ex, ey, ez);
    }
  };

  beds.forEach(buildBed);
  // (a step's own step is not wanted: the thinner beds are built as they are)
  for (const s of subs) buildBed(s);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('jackShade', new THREE.Float32BufferAttribute(shade, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const material = groundMaterial?.() ?? ownStone(top);
  // (the light a face keeps, from the top to its foot: SHADE)
  const m_ = material as THREE.Material & { colorNode?: unknown };
  if (m_.colorNode) m_.colorNode = (m_.colorNode as ReturnType<typeof vec3>).mul(attribute('jackShade', 'float'));
  // (night of November 6-7, the proxy's walk: the beds read as cream slabs laid on the hillside's brown, their lit faces
  // the cliffs' fresh limestone; here they take the slope's weathered stone, a shade down and warmer. ?ledgetint=0 as
  // before)
  if (m_.colorNode && LEDGE_TINT) m_.colorNode = (m_.colorNode as ReturnType<typeof vec3>).mul(vec3(...LEDGE_TINT));
  const mesh_ = new THREE.Mesh(g, material);
  mesh_.name = 'jack ledge';
  mesh_.userData.stand = true;
  mesh_.castShadow = mesh_.receiveShadow = true;
  mesh_.renderOrder = ctx.order.ground;
  ctx.onDispose(() => { g.dispose(); material.dispose(); });
  const made = { mesh: mesh_, top, beds: beds.map((b) => b.y) };
  // (for the checks: the beds' tops and their feet, in his frame's downhill and contour metres)
  (globalThis as unknown as { __jackLedge?: unknown }).__jackLedge = {
    top, raised: +(top - (eyeY - LENS_ABOVE_FEET)).toFixed(3), hingeY, lowest, fall: [sA, sC], beds: [...beds, ...subs].map((b) => ({ y: +(b.y - top).toFixed(3), sub: !!b.sub, points: b.points.map((p) => [+p.s.toFixed(2), +p.t.toFixed(2), p.m]) })),
  };
  return made;
}
