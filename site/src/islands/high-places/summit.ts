// The place at the top of the Salzbergbahn, 340 m over the town: the Rudolfsturm, the Welterbeblick skywalk below
// it and the Panoramabrücke that carries the visitors from the top station's lift to them. Jack's note of November 6:
// "We need the outpost at the top ... there is kind of half of an outpost or something up there, but there isn't
// the classic Hallstatt viewing platform." What stood there was the town's fitted box for the Rudolfsturm (town.ts),
// its Z-shaped OSM ring under one roof; it is built here by hand instead, and the town leaves it out.
//
// The Rudolfsturm (OSM way 131561797; the tower of 1284, a listed building, now the restaurant): its ring is two
// rectangles on a bearing of 41.8 degrees, the house (16.4 by 11.7 m) and the tower at its north-east end (9.6 by
// 9.8 m), with a small wing in the corner between them; heights the survey's (town fit: the house's eaves at 353.0
// and its ridge at 357.4 m over the lake, the tower's eaves at 357.2 and its peak at 363.7, the wing's ridge 356.3),
// the forms from the photographs (Commons: the south front, the tower's steep pyramid over a hipped house, white
// render, dark roofs; the terrace on its stone wall over the skywalk, the yellow umbrellas, closed at this hour).
//
// The skywalk (OSM way 441601222 "Aussichtsplattform Welterbeblick", the viewpoint node 7570123878 at its tip, the
// footbridge 809633784 its axis): a steel wedge 12 m out over the drop (Salzwelten: "ragt 12 Meter in den Abgrund"),
// 4.4 m wide at the cliff, coming to a point toward the lake, its deck at 340.3 m (the survey's surface over it; the
// bare ground falls 13 m under its tip), railings leaning out with wire mesh between them, the mast at the tip.
//
// The Panoramabrücke (OSM ways 513616813 and 35382464, the lift node 414947153): a steel walkway from the hillside
// path past the top station to the lift and on to the Rudolfsturm, 342 to 346 m, flown 15 m over the gully.
//
// `?summit=off`: the fitted box back, no skywalk, no bridge.
import * as THREE from 'three/webgpu';
import type { Cut } from './cut';
import type { Env } from './light';
import { meshInfillMaterial, PART, steelMaterial } from './funicular-material';
import { SteelKit, Y, type V3 } from './funicular-kit';
import { Build, townMaterial } from './town-material';
import { inFunicularClearing } from './funicular';
import { buildSteps, createSummitGround, summitGroundOn } from './summit-ground';

export function summitOn(q?: URLSearchParams): boolean {
  const v = (q ?? new URLSearchParams(typeof location === 'undefined' ? '' : location.search)).get('summit');
  return v !== 'off' && v !== '0';
}
let addressOn: boolean | null = null;
/** The fitted buildings built here by hand: the Rudolfsturm. */
export const SUMMIT_OSM = new Set([131561797]);

type M2 = [number, number];
/** the Rudolfsturm's frame: its ring's west corner, the long axis (41.8 degrees) and the axis square to it */
const RT_O: M2 = [-483.19, -127.97];
const RT_A: M2 = [Math.sin(THREE.MathUtils.degToRad(41.8)), Math.cos(THREE.MathUtils.degToRad(41.8))];
const RT_B: M2 = [Math.sin(THREE.MathUtils.degToRad(131.8)), Math.cos(THREE.MathUtils.degToRad(131.8))];
const rt = (al: number, ac: number): M2 => [RT_O[0] + RT_A[0] * al + RT_B[0] * ac, RT_O[1] + RT_A[1] * al + RT_B[1] * ac];
const rtOf = (e: number, n: number): M2 => { const d = [e - RT_O[0], n - RT_O[1]]; return [d[0] * RT_A[0] + d[1] * RT_A[1], d[0] * RT_B[0] + d[1] * RT_B[1]]; };
/** the skywalk: its root on the path, its tip (map), its deck's height */
const SKY = { root: [-438.4, -111.9] as M2, tip: [-426.1, -113.2] as M2, deck: 340.3, rootW: 4.4, tipW: 0.35 };
/** the Panoramabrücke: the hillside path's end, the lift, the Rudolfsturm's end; the deck's height at each */
const BRIDGE = { pts: [[-505.2, -207.9], [-482.7, -177.0], [-479.2, -137.2]] as M2[], deck: [342.8, 342.2, 345.9], width: 2.0 };

function segDist(p: M2, a: M2, b: M2): number {
  const d = [b[0] - a[0], b[1] - a[1]], l2 = d[0] * d[0] + d[1] * d[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2));
  return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t);
}
/** Would a tree `hgt` metres tall at this map point stand in the tower, on its terrace, over the skywalk or the
 *  bridge? (Its crown kept 1 m off them; the crown's reach as funicular.ts has it.) */
export function inSummitClearing(e: number, n: number, hgt = 20): boolean {
  if (addressOn === null) addressOn = summitOn();
  if (!addressOn) return false;
  const reach = 1 + 1.85 + 0.17 * Math.max(0, hgt);
  const [al, ac] = rtOf(e, n);
  if (al > -2 - reach && al < 26 + reach && ac > -1 - reach && ac < 21 + reach * 0.5) return true;
  if (segDist([e, n], SKY.root, SKY.tip) < SKY.rootW / 2 + reach) return true;
  for (let i = 0; i + 1 < BRIDGE.pts.length; i++) if (segDist([e, n], BRIDGE.pts[i], BRIDGE.pts[i + 1]) < BRIDGE.width / 2 + reach) return true;
  return false;
}

const col = (hex: number) => new THREE.Color(hex);

export async function createSummit(cut: Cut, env: Env, q: URLSearchParams): Promise<{ object: THREE.Object3D } | null> {
  if (!summitOn(q)) return null;
  const [cx, cz] = cut.fromMap(-470, -124);
  if (Math.abs(cx) > cut.W / 2 - 60 || Math.abs(cz) > cut.D / 2 - 60) return null;
  const P = (e: number, n: number, y: number): V3 => { const [x, z] = cut.fromMap(e, n); return new THREE.Vector3(x, y, z); };
  const ground = (e: number, n: number) => { const [x, z] = cut.fromMap(e, n); return cut.drawnAt(x, z); };
  const group = new THREE.Group();
  group.name = 'the summit: Rudolfsturm, skywalk, Panoramabrücke';

  // ---- the Rudolfsturm, in the town's own material (rendered walls with their windows, slate, stone)
  const b = new Build();
  const WALL = 0, ROOF = 2, EDGE = 3, STONE = 5, PLAIN = 6;
  const white = col(0xe8e4da), slate = col(0x4b4e51), stone = col(0xa29d92), pave = col(0xb7b0a3), soffit = col(0x6b625a);
  /** a face from points in the tower's frame [along, across, height], turned away from `inside` */
  const face = (pts: [number, number, number][], part: number, c: THREE.Color, inside: [number, number, number]) => {
    let v = pts.map(([al, ac, y]) => P(...rt(al, ac), y));
    const nrm = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
    const centre = v.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / v.length);
    if (nrm.dot(centre.sub(P(...rt(inside[0], inside[1]), inside[2]))) < 0) v = v.reverse();
    const lowest = v.reduce((s, p) => (p.y < s.y - 1e-4 ? p : s), v[0]);
    b.face(v, part, c, undefined, lowest);
  };
  const footOf = (al: number, ac: number) => ground(...rt(al, ac)) - 0.6;
  /** walls round a rectangle in the frame from the ground to `eave` */
  const walls = (a0: number, a1: number, c0: number, c1: number, eave: number, part = WALL, k = white, skip?: (i: number) => boolean) => {
    const ring: M2[] = [[a0, c0], [a1, c0], [a1, c1], [a0, c1]];
    const mid: [number, number, number] = [(a0 + a1) / 2, (c0 + c1) / 2, eave - 3];
    for (let i = 0; i < 4; i++) {
      if (skip?.(i)) continue;
      const p = ring[i], q2 = ring[(i + 1) % 4];
      face([[p[0], p[1], footOf(...p)], [q2[0], q2[1], footOf(...q2)], [q2[0], q2[1], eave], [p[0], p[1], eave]], part, k, mid);
    }
  };
  /** a hipped roof over a rectangle (a pyramid when square enough), `over` metres of eave beyond the walls */
  const hipped = (a0: number, a1: number, c0: number, c1: number, eave: number, ridge: number, over: number) => {
    const la = a1 - a0, lc = c1 - c0, half = Math.min(la, lc) / 2;
    const slope = (ridge - eave) / half;
    const lo = eave - slope * over;
    const A0 = a0 - over, A1 = a1 + over, C0 = c0 - over, C1 = c1 + over;
    const mc = (c0 + c1) / 2, ma = (a0 + a1) / 2;
    const r0 = la >= lc ? ma - (la - lc) / 2 : ma, r1 = la >= lc ? ma + (la - lc) / 2 : ma;
    const q0 = la >= lc ? mc : mc - (lc - la) / 2, q1 = la >= lc ? mc : mc + (lc - la) / 2;
    const under: [number, number, number] = [ma, mc, eave - 2];
    const E = [[A0, C0], [A1, C0], [A1, C1], [A0, C1]] as M2[];
    const R: [number, number, number][] = [[r0, q0, ridge], [r1, q0, ridge], [r1, q1, ridge], [r0, q1, ridge]];
    // (corner i's two ridge ends: the side from E[i] to E[i+1] rises to R[i] and R[i+1])
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const pts: [number, number, number][] = [[E[i][0], E[i][1], lo], [E[j][0], E[j][1], lo], R[j], R[i]];
      const same = Math.abs(R[i][0] - R[j][0]) < 1e-6 && Math.abs(R[i][1] - R[j][1]) < 1e-6;
      face(same ? pts.slice(0, 3) : pts, ROOF, slate, under);
    }
    // the soffit
    face(E.map(([a, c]) => [a, c, lo] as [number, number, number]), EDGE, soffit, [ma, mc, ridge]);
  };
  // the house, its hipped roof; the tower and its pyramid, its finial; the wing in the corner under a gable
  walls(0, 16.4, 0, 11.7, 353.0);
  hipped(0, 16.4, 0, 11.7, 353.0, 357.4, 0.55);
  walls(16.4, 26.0, 5.7, 15.5, 357.15);
  hipped(16.4, 26.0, 5.7, 15.5, 357.15, 363.7, 0.5);
  // the tower's stone foot (a metre and a half of its old masonry left bare, as the south front shows)
  for (const [p, q2] of [[[16.4, 15.5], [26.0, 15.5]], [[26.0, 15.5], [26.0, 5.7]]] as [M2, M2][]) {
    const fp = footOf(...p), fq = footOf(...q2), top = Math.max(fp, fq) + 1.5;
    const o: M2 = [p[0] + (p[1] === 15.5 && q2[1] === 15.5 ? 0 : 0.06), p[1] + (p[1] === 15.5 && q2[1] === 15.5 ? 0.06 : 0)];
    const o2: M2 = [q2[0] + (o[0] - p[0]), q2[1] + (o[1] - p[1])];
    face([[o[0], o[1], fp], [o2[0], o2[1], fq], [o2[0], o2[1], top], [o[0], o[1], top]], STONE, stone, [21, 10, top - 1]);
  }
  /** a closed box in the frame (for the small pieces: the finial, the umbrellas' poles) */
  const piece = (a0: number, a1: number, c0: number, c1: number, y0: number, y1: number, k: THREE.Color) => {
    const ring: M2[] = [[a0, c0], [a1, c0], [a1, c1], [a0, c1]];
    const mid: [number, number, number] = [(a0 + a1) / 2, (c0 + c1) / 2, (y0 + y1) / 2];
    for (let i = 0; i < 4; i++) {
      const p = ring[i], q2 = ring[(i + 1) % 4];
      face([[p[0], p[1], y0], [q2[0], q2[1], y0], [q2[0], q2[1], y1], [p[0], p[1], y1]], PLAIN, k, mid);
    }
    face(ring.map(([a, c]) => [a, c, y1] as [number, number, number]), PLAIN, k, mid);
  };
  // the tower's finial: a dark spike over the pyramid's point, a ball on it
  piece(21.11, 21.29, 10.51, 10.69, 363.3, 365.3, col(0x2f3235));
  piece(21.0, 21.4, 10.4, 10.8, 364.6, 364.95, col(0xbfa35a));
  walls(9.7, 16.4, 11.7, 15.5, 353.4, WALL, white, (i) => i === 3);
  {
    // the wing's gable roof: its ridge across (bearing 131.8), the gable to the south-east
    const a0 = 9.7, a1 = 16.4, c0 = 11.7, c1 = 15.5, eave = 353.4, ridge = 356.3, ma = (a0 + a1) / 2, over = 0.4;
    const slope = (ridge - eave) / ((a1 - a0) / 2), lo = eave - slope * over;
    const under: [number, number, number] = [ma, (c0 + c1) / 2, eave - 2];
    face([[a0 - over, c0, lo], [a0 - over, c1 + over, lo], [ma, c1 + over, ridge], [ma, c0, ridge]], ROOF, slate, under);
    face([[a1 + over, c0, lo], [a1 + over, c1 + over, lo], [ma, c1 + over, ridge], [ma, c0, ridge]], ROOF, slate, under);
    face([[a0, c1, eave], [a1, c1, eave], [ma, c1, ridge]], WALL, white, under);
  }
  // the terrace on its stone wall to the south-east, paved, a rail round it, four umbrellas furled for the night
  // (its paving 10 cm over the house's seated floor, pipeline/island_high_places_seat.py HAND: 345.3 since the proxy's walk
  // of 06:00, 344.6 before)
  const T = { a0: 6, a1: 26, c0: 15.5, c1: 20.5, top: 345.3 };
  {
    const ring: M2[] = [[T.a0, 11.7], [T.a0, T.c1], [T.a1, T.c1], [T.a1, T.c0]];
    const mid: [number, number, number] = [(T.a0 + T.a1) / 2, (T.c0 + T.c1) / 2, T.top - 2];
    for (let i = 0; i < 3; i++) {
      const p = ring[i], q2 = ring[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(q2[0] - p[0], q2[1] - p[1]) / 2));
      for (let k = 0; k < n; k++) {
        const pa: M2 = [p[0] + ((q2[0] - p[0]) * k) / n, p[1] + ((q2[1] - p[1]) * k) / n];
        const pb: M2 = [p[0] + ((q2[0] - p[0]) * (k + 1)) / n, p[1] + ((q2[1] - p[1]) * (k + 1)) / n];
        const fa = footOf(...pa), fb = footOf(...pb);
        if (Math.max(fa, fb) > T.top + 0.2) continue;
        face([[pa[0], pa[1], Math.min(fa, T.top - 0.3)], [pb[0], pb[1], Math.min(fb, T.top - 0.3)], [pb[0], pb[1], T.top + 0.35], [pa[0], pa[1], T.top + 0.35]], STONE, stone, mid);
      }
    }
    face([[T.a0, T.c0, T.top], [T.a0, T.c1, T.top], [T.a1, T.c1, T.top], [T.a1, T.c0, T.top]], PLAIN, pave, [16, 18, T.top - 1]);
    face([[T.a0, 11.7, T.top], [T.a0, T.c0, T.top], [9.7, T.c0, T.top], [9.7, 11.7, T.top]], PLAIN, pave, [8, 13, T.top - 1]);
    // the umbrellas: a pole, the furled canopy a slim yellow cone
    const yellow = col(0xe5b92c), pole = col(0x6a645c);
    for (const [al, ac] of [[11, 18.2], [15.5, 18.2], [20, 18.2], [24, 18.6]] as M2[]) {
      piece(al - 0.03, al + 0.03, ac - 0.03, ac + 0.03, T.top, T.top + 2.4, pole);
      const ring: M2[] = Array.from({ length: 6 }, (_, k) => [al + Math.cos((k / 6) * Math.PI * 2) * 0.16, ac + Math.sin((k / 6) * Math.PI * 2) * 0.16]);
      for (let k = 0; k < 6; k++) {
        const p = ring[k], q2 = ring[(k + 1) % 6];
        face([[p[0], p[1], T.top + 1.0], [q2[0], q2[1], T.top + 1.0], [al, ac, T.top + 2.55]], PLAIN, yellow, [al, ac, T.top + 1.5]);
      }
    }
  }
  const tower = new THREE.Mesh(b.geometry(), townMaterial(env));
  tower.name = 'Rudolfsturm';
  tower.userData.seat = { name: 'Rudolfsturm' }; // the collision check (tools/page-checks/collide.mjs)
  group.add(tower);

  // ---- the steelwork: the skywalk and the Panoramabrücke
  const kit = new SteelKit();
  const infill = new SteelKit();
  const steel = col(0x737a7e), plate = col(0xc6c8c5), galv = col(0xb4b9bb), dark = col(0x3d4245), concrete = col(0xaeaca5);
  {
    const [r, t] = [SKY.root, SKY.tip];
    const L = Math.hypot(t[0] - r[0], t[1] - r[1]);
    const ua: M2 = [(t[0] - r[0]) / L, (t[1] - r[1]) / L], ur: M2 = [ua[1], -ua[0]];
    const S = (al: number, ac: number, y: number) => P(r[0] + ua[0] * al + ur[0] * ac, r[1] + ua[1] * al + ur[1] * ac, y);
    const half = (al: number) => (SKY.rootW / 2) * (1 - al / L) + (SKY.tipW / 2) * (al / L);
    const depth = (al: number) => 1.0 * (1 - al / L) + 0.22 * (al / L);
    const AX = S(1, 0, 0).sub(S(0, 0, 0)).normalize(), RX = S(0, 1, 0).sub(S(0, 0, 0)).normalize();
    const D = SKY.deck;
    // the deck from a metre back on the rock to the point, the girder under it narrowing to a keel
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = -1 + ((L + 1) * i) / n, c = -1 + ((L + 1) * (i + 1)) / n;
      const ha = half(Math.max(0, a)), hc = half(Math.max(0, c));
      kit.face([S(a, -ha, D), S(c, -hc, D), S(c, hc, D), S(a, ha, D)], PART.PLATE, plate, Y, AX);
      for (const sgn of [-1, 1]) {
        const out = RX.clone().multiplyScalar(sgn);
        kit.face([S(a, sgn * ha, D), S(c, sgn * hc, D), S(c, sgn * hc * 0.45, D - depth(Math.max(0, c))), S(a, sgn * ha * 0.45, D - depth(Math.max(0, a)))], PART.STEEL, steel, out.clone().add(Y.clone().multiplyScalar(-0.3)), AX);
        // the deck's edge plate
        kit.face([S(a, sgn * ha, D), S(c, sgn * hc, D), S(c, sgn * hc, D + 0.12), S(a, sgn * ha, D + 0.12)], PART.STEEL, steel, out, AX);
      }
      kit.face([S(a, -ha * 0.45, D - depth(Math.max(0, a))), S(c, -hc * 0.45, D - depth(Math.max(0, c))), S(c, hc * 0.45, D - depth(Math.max(0, c))), S(a, ha * 0.45, D - depth(Math.max(0, a)))], PART.DARK, dark, Y.clone().negate(), AX);
    }
    // the root's abutment on the rock
    const g = Math.min(ground(...r), ground(r[0] + ua[0] * 1.5, r[1] + ua[1] * 1.5));
    kit.box(S(-0.6, 0, (g - 0.6 + D - 1.0) / 2), AX, Y, RX, 1.2, Math.max(0.1, (D - 1.0 - g + 0.6) / 2), SKY.rootW / 2 + 0.2, PART.CONCRETE, concrete);
    // railings: posts leaning out 12 degrees every 1.3 m, a top rail on them, a foot rail, the mesh between
    const lean = Math.tan(THREE.MathUtils.degToRad(12)), H = 1.15;
    for (const sgn of [-1, 1]) {
      const top = (al: number) => S(al, sgn * (half(al) + lean * H), D + H);
      const foot = (al: number) => S(al, sgn * half(al), D + 0.12);
      for (let al = 0.2; al < L - 0.3; al += 1.3) kit.beam(foot(al), top(al), 0.05, 0.05, PART.STEEL, galv, AX);
      const k = 10;
      for (let i = 0; i < k; i++) {
        const a = (L * i) / k - (i === 0 ? 1 : 0), c = (L * (i + 1)) / k;
        const aa = Math.max(0, a);
        kit.beam(top(aa), top(c), 0.065, 0.065, PART.STEEL, galv, AX);
        kit.beam(foot(aa).setY(D + 0.16), foot(c).setY(D + 0.16), 0.04, 0.04, PART.STEEL, galv, AX);
        infill.face([foot(aa), foot(c), top(c), top(aa)], PART.STEEL, galv, RX.clone().multiplyScalar(sgn), AX);
      }
    }
    // the mast at the point
    const m = S(L - 0.5, 0, D);
    kit.box(m.clone().setY(D + 4.2), AX, Y, RX, 0.06, 4.2, 0.06, PART.STEEL, galv);
  }
  {
    // the Panoramabrücke: a box girder with dark steel parapets, on columns where it stands clear, and the lift
    const pts = BRIDGE.pts, ys = BRIDGE.deck, hw = BRIDGE.width / 2;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], c = pts[i + 1];
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const ua: M2 = [(c[0] - a[0]) / L, (c[1] - a[1]) / L], ur: M2 = [ua[1], -ua[0]];
      const S = (al: number, ac: number, y: number) => P(a[0] + ua[0] * al + ur[0] * ac, a[1] + ua[1] * al + ur[1] * ac, y);
      const yAt = (al: number) => ys[i] + ((ys[i + 1] - ys[i]) * al) / L;
      const AX = S(1, 0, 0).sub(S(0, 0, 0)).normalize(), RX = S(0, 1, 0).sub(S(0, 0, 0)).normalize();
      const n = Math.ceil(L / 4);
      for (let k = 0; k < n; k++) {
        const p = (L * k) / n, q2 = (L * (k + 1)) / n;
        kit.face([S(p, -hw, yAt(p)), S(q2, -hw, yAt(q2)), S(q2, hw, yAt(q2)), S(p, hw, yAt(p))], PART.GRATE, col(0x8a8f91), Y, AX);
        kit.face([S(p, -hw, yAt(p) - 0.85), S(q2, -hw, yAt(q2) - 0.85), S(q2, hw, yAt(q2) - 0.85), S(p, hw, yAt(p) - 0.85)], PART.DARK, dark, Y.clone().negate(), AX);
        for (const sgn of [-1, 1]) {
          const out = RX.clone().multiplyScalar(sgn);
          kit.face([S(p, sgn * hw, yAt(p) - 0.85), S(q2, sgn * hw, yAt(q2) - 0.85), S(q2, sgn * hw, yAt(q2) + 1.1), S(p, sgn * hw, yAt(p) + 1.1)], PART.PAINT, dark, out, AX);
          kit.face([S(p, sgn * (hw - 0.08), yAt(p)), S(q2, sgn * (hw - 0.08), yAt(q2)), S(q2, sgn * (hw - 0.08), yAt(q2) + 1.1), S(p, sgn * (hw - 0.08), yAt(p) + 1.1)], PART.PAINT, dark, out.clone().negate(), AX);
          kit.face([S(p, sgn * (hw - 0.08), yAt(p) + 1.1), S(q2, sgn * (hw - 0.08), yAt(q2) + 1.1), S(q2, sgn * hw, yAt(q2) + 1.1), S(p, sgn * hw, yAt(p) + 1.1)], PART.STEEL, galv, Y, AX);
        }
      }
      // columns about every 10 m where the ground falls away under the deck
      const nc = Math.max(1, Math.round(L / 10));
      for (let k = 1; k < nc + (i + 1 === pts.length - 1 ? 0 : 0); k++) {
        const al = (L * k) / nc;
        const [e, nn] = [a[0] + ua[0] * al, a[1] + ua[1] * al];
        const g = ground(e, nn);
        const top = yAt(al) - 0.85;
        if (top - g < 1.5) continue;
        kit.box(P(e, nn, (g - 0.5 + top) / 2), AX, Y, RX, 0.22, (top - g + 0.5) / 2, 0.22, PART.STEEL, steel);
      }
    }
    // the lift: a glazed shaft from the station's level to over the bridge, at the lift's node
    const [le, ln] = pts[1];
    const g = ground(le, ln);
    const top = ys[1] + 3.4;
    const AX = P(le + 1, ln, 0).sub(P(le, ln, 0)).normalize(), RX = P(le, ln - 1, 0).sub(P(le, ln, 0)).normalize();
    for (const [sa, sc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const out = AX.clone().multiplyScalar(sa).add(RX.clone().multiplyScalar(sc));
      const o = P(le, ln, 0).addScaledVector(AX, sa * 1.5).addScaledVector(RX, sc * 1.5);
      const along = sa !== 0 ? RX : AX;
      const c0 = o.clone().addScaledVector(along, -1.5), c1 = o.clone().addScaledVector(along, 1.5);
      kit.face([c0.clone().setY(g - 0.5), c1.clone().setY(g - 0.5), c1.clone().setY(top), c0.clone().setY(top)], PART.GLASS, col(0x10161b), out, along);
    }
    for (const [sa, sc] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const o = P(le, ln, 0).addScaledVector(AX, sa * 1.5).addScaledVector(RX, sc * 1.5);
      kit.box(o.setY((g - 0.5 + top) / 2), AX, Y, RX, 0.12, (top - g + 0.5) / 2, 0.12, PART.PAINT, dark);
    }
    kit.box(P(le, ln, top + 0.15), AX, Y, RX, 1.75, 0.15, 1.75, PART.PAINT, dark);
  }
  // the stepped paths up the knoll and its fences, the walk's railing (summit-ground.ts; with the kept ground)
  const steps = summitGroundOn(q) ? buildSteps(cut, kit) : { treads: 0, posts: 0 };
  const steelMesh = new THREE.Mesh(kit.geometry(), steelMaterial(env));
  steelMesh.name = 'skywalk and Panoramabrücke';
  steelMesh.userData.seat = { name: 'skywalk and Panoramabrücke', float: true }; // (cantilevered: a gap under it is built)
  group.add(steelMesh);
  const mesh = new THREE.Mesh(infill.geometry(), meshInfillMaterial(env));
  mesh.name = 'skywalk wire mesh';
  mesh.renderOrder = 2;
  group.add(mesh);
  // the kept ground round it all (summit-ground.ts; ?summitground=0)
  const kept = await createSummitGround(cut, env, q, (e, n, h) => inSummitClearing(e, n, h) || inFunicularClearing(e, n, h));
  if (kept) group.add(kept);
  group.userData.counts = { tower: b.pos.length / 9, steel: kit.triangles, mesh: infill.triangles, ground: kept?.userData.triangles ?? 0, ...steps };
  if (typeof location !== 'undefined' && location.pathname.startsWith('/lab/')) (globalThis as any).__summit = { counts: () => group.userData.counts, rt, rtOf };
  return { object: group };
}
