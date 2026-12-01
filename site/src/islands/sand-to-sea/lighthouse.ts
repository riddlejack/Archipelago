// Sand to sea island: the Far de Formentor (Emili Pou, lit 30 April 1863; the present lantern and lens 1971) and the
// terraces it stands on, built from the plan in lighthouse-plan.json (pipeline/island_sand_to_sea_lighthouse.py):
//  - every height from Spain's 2024 LiDAR, the 50 cm terrain and surface models (PNOA, CC BY 4.0): the terrace at
//    172.8 m, the house's cornice, roof terrace and parapet, the tower's galleries, lantern and dome as the surface
//    model sees them from above, the annexes' roofs, each terrace's level and the ground at its walls' feet;
//  - the plan of the house, the tower at its exact centre and the annexes from the Catastro's building parts,
//    moved as a whole onto the LiDAR's buildings (the cadastral drawing sits 6.3 m south of them);
//  - the finishes from photographs (Jack's frames and five on Wikimedia Commons; SOURCES.md): white render with pale
//    stone quoins, cornice and parapet; the south-west face in bare ashlar; green louvred shutters; a stone
//    balustrade on rubble terrace walls; a white tower weathered grey, two galleries, a lantern with diagonal
//    astragals under a grey dome; the annexes' Mallorcan tiles.
// What the plan does not measure is said where it is built (the tower's shaft under its first gallery, hidden from
// above, from the Commons photographs' proportions against the surface model's gallery; the stairs are left out).
//
// The published focal plane, 210 m, does not fit the structure: the surface model's tower top (the vane) is 199.3 m
// and the lantern's middle is 194.6 m; the lamp in Jack's frame, solved from its light trails on the road, is at
// 194.5 m. The model stands at the LiDAR's heights; `LIGHTHOUSE.focalPlane` is the measured one.
//
// Frame: the plan's own, x toward bearing 45 and z toward bearing 135 from OpenStreetMap's lighthouse node, which is
// where def.ts puts this group; its y origin is def.ts's terrace, 210 - LIGHTHOUSE.lampHeight (`LIGHTHOUSE.groupY`),
// and everything inside is placed at its measured height above the sea less that.
import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, cameraWorldMatrix, color, cos, cross, dot, exp, float, floor, fract, fwidth, max, mix,
  mx_noise_float, mx_worley_noise_vec2, positionLocal, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { filteredPulse, filteredPulsePeriodic } from '../tsl-helpers';
import type { TslNode } from '../types';
import plan from './lighthouse-plan.json';
import { LAMP2, exposeLighthouse, starNode } from './lamp2';
import { asphaltNodes } from './road';

/** The light's character from the seamark tags: four flashes of 0.2 s in a 20 s period. */
export const FORMENTOR_LIGHT = {
  period: 20,
  /** seconds from the period's start at which each flash begins: 0.2+(3.1), 0.2+(3.1), 0.2+(3.1), 0.2+(9.9) */
  flashes: [0, 3.3, 6.6, 9.9],
  flash: 0.2,
  /** as charted (OSM's seamark tags, the light list, the Ports de Balears sign); the structure's own is LIGHTHOUSE.focalPlane */
  focalPlaneM: 210,
  rangeNm: 21,
  source: 'OpenStreetMap node 274070169 (seamark:light:1:*; light list reference E 0296), ODbL',
};

// ---- the tower's heights (metres above the sea) -------------------------------------------------------------
// From the 50 cm surface model's top-down rings round the house's centre (lighthouse-plan.json, tower.rings): the
// second gallery's deck 192.78 (r 2.25 to 2.75), the dome 197.37 at r 1.0 and 196.41 at r 1.25 to 1.75 (a
// hemisphere of 1.75 m on a rim at 195.95), the ventilator 198.14, the vane 199.27; the first gallery 6.35 m across
// over 190 m. Below the galleries the shaft is hidden from above: its diameter and the corbels are from the
// Commons photograph from the south (the shaft 0.97 of the first gallery at the roof, 0.91 under the corbel; the
// upper stage 0.67 of it) and the sizes agree with the gallery's shadow on the 2023 orthophoto (Institut Cartogràfic i
// Geogràfic de les Illes Balears, IDEIB GOIB_Ortofoto_2023_IB, 15 cm, CC BY 4.0; credited in the islands' colophon).
const F = plan.house.floor;
const TOWER = {
  shaftFoot: 3.05, shaftRoof: 3.0, shaftTop: 2.82, corbelBottom: 189.15, deck1: 190.45, gallery1: 3.2,
  drum: 2.12, drumTop: 192.25, deck2: 192.78, gallery2: 2.5, pedestal: 1.78, glazeBottom: 193.4, glazeTop: 195.75,
  lantern: 1.65, domeRim: 195.95, dome: 1.75, ball: 198.0, vane: plan.tower.top,
};
const LAMP_Y = (TOWER.glazeBottom + TOWER.glazeTop) / 2;

export const LIGHTHOUSE = {
  /** def.ts's wiring: it puts this group at y = 210 - lampHeight and the arrival's beam at 210. 21.8 m is also the
   *  lamp's measured height over the terrace (194.6 - 172.8): only the 210 is not the structure's. */
  lampHeight: 21.8,
  /** where def.ts puts the group's origin today, metres above the sea */
  groupY: 210 - 21.8,
  /** the lantern's middle, measured (the surface model; Jack's frame solved from its light trails says 194.5) */
  focalPlane: LAMP_Y,
  /** the lamp in this group's frame (add the group's position: `lh.localToWorld(LIGHTHOUSE.lampLocal.clone())`) */
  lampLocal: new THREE.Vector3(plan.tower.cx, LAMP_Y - (210 - 21.8), plan.tower.cz),
  /** where Jack stood for the lighthouse frame, in this group's frame (eye height included), and the frame's centre
   *  as a true bearing and a pitch: from the frame's light trails on the road (the plan's `vantage`) */
  vantageLocal: new THREE.Vector3(plan.vantage.x, plan.vantage.eye - (210 - 21.8), plan.vantage.z),
  vantageLook: { bearingDeg: plan.vantage.centreBearingDeg, pitchDeg: plan.vantage.centrePitchDeg },
};
const GY = LIGHTHOUSE.groupY;

// ---- geometry: one buffer per material, in the plan's frame at true heights ---------------------------------
type V3 = [number, number, number];
type UV = [number, number];

class Builder {
  p: number[] = [];
  n: number[] = [];
  t: number[] = [];
  /** a planar quad, a b c d anticlockwise seen from the side it faces */
  quad(a: V3, b: V3, c: V3, d: V3, ta: UV, tb: UV, tc: UV, td: UV) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const [q, s] of [[a, ta], [b, tb], [c, tc], [a, ta], [c, tc], [d, td]] as [V3, UV][]) {
      this.p.push(q[0], q[1], q[2]);
      this.n.push(nx, ny, nz);
      this.t.push(s[0], s[1]);
    }
  }
  /** the same, wound so that it faces `out` whatever order the corners come in */
  quadOut(a: V3, b: V3, c: V3, d: V3, ta: UV, tb: UV, tc: UV, td: UV, out: V3) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * out[0] + ny * out[1] + nz * out[2] >= 0) this.quad(a, b, c, d, ta, tb, tc, td);
    else this.quad(a, d, c, b, ta, td, tc, tb);
  }
  triOut(a: V3, b: V3, c: V3, ta: UV, tb: UV, tc: UV, out: V3) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * out[0] + ny * out[1] + nz * out[2] >= 0) this.tri(a, b, c, ta, tb, tc);
    else this.tri(a, c, b, ta, tc, tb);
  }
  tri(a: V3, b: V3, c: V3, ta: UV, tb: UV, tc: UV, n?: V3) {
    let nn = n;
    if (!nn) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const l = Math.hypot(x, y, z) || 1;
      nn = [x / l, y / l, z / l];
    }
    for (const [q, s] of [[a, ta], [b, tb], [c, tc]] as [V3, UV][]) {
      this.p.push(q[0], q[1], q[2]);
      this.n.push(nn[0], nn[1], nn[2]);
      this.t.push(s[0], s[1]);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.computeBoundingSphere();
    return g;
  }
}

/** A frame turned about y by `deg` (a bearing offset: clockwise seen from above) and moved to (cx, cz). */
function frameAt(cx: number, cz: number, deg: number) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return (x: number, y: number, z: number): V3 => [cx + x * c - z * s, y, cz + x * s + z * c];
}
type Frame = ReturnType<typeof frameAt>;

/** A box between x0..x1, y0..y1, z0..z1 in frame T. UVs in metres: sides (along the face, height), top (x, z). */
function box(b: Builder, T: Frame, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, skip = '') {
  const P = (x: number, y: number, z: number) => T(x, y, z);
  if (!skip.includes('+x')) b.quad(P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), [-z1, y0], [-z0, y0], [-z0, y1], [-z1, y1]);
  if (!skip.includes('-x')) b.quad(P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), [z0, y0], [z1, y0], [z1, y1], [z0, y1]);
  if (!skip.includes('+z')) b.quad(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), [x0, y0], [x1, y0], [x1, y1], [x0, y1]);
  if (!skip.includes('-z')) b.quad(P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), [-x1, y0], [-x0, y0], [-x0, y1], [-x1, y1]);
  if (!skip.includes('+y')) b.quad(P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0), [x0, z1], [x1, z1], [x1, z0], [x0, z0]);
  if (!skip.includes('-y')) b.quad(P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), [x0, z0], [x1, z0], [x1, z1], [x0, z1]);
}

/** A surface of revolution about (cx, cz) through the profile [r, y] (bottom to top along the outside), `seg` sides.
 *  UVs: (metres round at that radius, y). */
function lathe(b: Builder, cx: number, cz: number, profile: [number, number][], seg = 48) {
  for (let i = 0; i + 1 < profile.length; i++) {
    const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
    if (r0 === r1 && y0 === y1) continue;
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      const P = (r: number, y: number, a: number): V3 => [cx + r * Math.cos(a), y, cz + r * Math.sin(a)];
      if (r0 < 1e-4 && r1 < 1e-4) continue;
      b.quad(P(r0, y0, a0), P(r1, y1, a0), P(r1, y1, a1), P(r0, y0, a1),
        [a0 * r0, y0], [a0 * r1, y1], [a1 * r1, y1], [a1 * r0, y0]);
    }
  }
}

/** Smooth-shaded variant for the dome and the ventilator: the profile's own normals, averaged at its points. */
function latheSmooth(b: Builder, cx: number, cz: number, profile: [number, number][], seg = 40) {
  const nrm = profile.map((_, i) => {
    const a = profile[Math.max(0, i - 1)], c = profile[Math.min(profile.length - 1, i + 1)];
    const dr = c[0] - a[0], dy = c[1] - a[1];
    const l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l];
  });
  const at = (i: number, a: number) => {
    const [r, y] = profile[i];
    return { p: [cx + r * Math.cos(a), y, cz + r * Math.sin(a)] as V3, n: [nrm[i][0] * Math.cos(a), nrm[i][1], nrm[i][0] * Math.sin(a)] as V3, a, r };
  };
  for (let i = 0; i + 1 < profile.length; i++) {
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      const A = at(i, a0), B = at(i + 1, a0), C = at(i + 1, a1), D = at(i, a1);
      for (const q of [A, B, C, A, C, D]) {
        b.p.push(...q.p);
        b.n.push(...q.n);
        b.t.push(q.a * q.r, q.p[1]);
      }
    }
  }
}

/** A strip of wall along a polyline: from y0 to y1 at each point, `thick` metres, its face on the polyline's right
 *  (looking along it, seen from above) when `faceRight`, else on its left; the body behind the face.
 *  pts: [x, z, yBottom, yTop]. UVs: (metres along, height). */
function wallAlong(b: Builder, pts: [number, number, number, number][], thick: number, faceRight = true) {
  let s = 0;
  const n = pts.length;
  for (let i = 0; i + 1 < n; i++) {
    const [x0, z0, b0, t0] = pts[i], [x1, z1, b1, t1] = pts[i + 1];
    const L = Math.hypot(x1 - x0, z1 - z0);
    if (L < 1e-3) continue;
    const dx = (x1 - x0) / L, dz = (z1 - z0) / L;
    // the right of travel in the plan's frame (z is x turned clockwise seen from above)
    const sg = faceRight ? 1 : -1;
    const fx = -dz * sg, fz = dx * sg;
    const back = (q: V3): V3 => [q[0] - fx * thick, q[1], q[2] - fz * thick];
    const A: V3 = [x0, b0, z0], Bq: V3 = [x1, b1, z1], At: V3 = [x0, t0, z0], Bt: V3 = [x1, t1, z1];
    const A2 = back(A), B2 = back(Bq), At2 = back(At), Bt2 = back(Bt);
    b.quadOut(A, Bq, Bt, At, [s, b0], [s + L, b1], [s + L, t1], [s, t0], [fx, 0, fz]);
    b.quadOut(At, Bt, Bt2, At2, [s, 0], [s + L, 0], [s + L, thick], [s, thick], [0, 1, 0]);
    b.quadOut(A2, B2, Bt2, At2, [s, b0], [s + L, b1], [s + L, t1], [s, t0], [-fx, 0, -fz]);
    if (i === 0) b.quadOut(A, A2, At2, At, [0, b0], [thick, b0], [thick, t0], [0, t0], [-dx, 0, -dz]);
    if (i + 2 === n) b.quadOut(Bq, B2, Bt2, Bt, [0, b1], [thick, b1], [thick, t1], [0, t1], [dx, 0, dz]);
    s += L;
  }
}

/** A prism: the cross-section `prof` ([z, y], in frame T) carried along x from x0 to x1, closed at both ends. */
function prism(b: Builder, T: Frame, prof: [number, number][], x0: number, x1: number) {
  const n = prof.length;
  const cz = prof.reduce((a, p) => a + p[0], 0) / n, cy = prof.reduce((a, p) => a + p[1], 0) / n;
  const C0 = T(x0, cy, cz), C1 = T(x1, cy, cz);
  const ax: V3 = [C1[0] - C0[0], 0, C1[2] - C0[2]];
  const al = Math.hypot(ax[0], ax[2]) || 1;
  ax[0] /= al; ax[2] /= al;
  let run = 0;
  for (let i = 0; i < n; i++) {
    const [za, ya] = prof[i], [zb, yb] = prof[(i + 1) % n];
    const mz = (za + zb) / 2, my = (ya + yb) / 2;
    const M = T(x0, my, mz), Cc = T(x0, cy, cz);
    const out: V3 = [M[0] - Cc[0], M[1] - Cc[1], M[2] - Cc[2]];
    const len = Math.hypot(zb - za, yb - ya);
    const horiz = Math.abs(yb - ya) < 0.25 * len;     // a top or a bottom: uv (x, along); a wall: uv (x, height)
    b.quadOut(T(x0, ya, za), T(x1, ya, za), T(x1, yb, zb), T(x0, yb, zb),
      [x0, horiz ? run : ya], [x1, horiz ? run : ya], [x1, horiz ? run + len : yb], [x0, horiz ? run + len : yb], out);
    run += len;
  }
  const contour = prof.map(([z, y]) => new THREE.Vector2(z, y));
  for (const [a, c, d] of THREE.ShapeUtils.triangulateShape(contour, [])) {
    for (const [x, sgn] of [[x0, -1], [x1, 1]] as [number, number][]) {
      const P = (k: number) => T(x, prof[k][1], prof[k][0]);
      b.triOut(P(a), P(c), P(d), [prof[a][0], prof[a][1]], [prof[c][0], prof[c][1]], [prof[d][0], prof[d][1]], [ax[0] * sgn, 0, ax[2] * sgn]);
    }
  }
}

// ---- materials ------------------------------------------------------------------------------------------------
// Every pattern is in metres (the geometry's uv: along the face, height above the sea) and falls to its mean as it
// passes under a pixel (filteredPulsePeriodic), so nothing shimmers from the orbit.
const hash = (p: TslNode) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const st = () => uv();

/** Ashlar: honey sandstone weathered grey, in courses 0.45 m high, blocks 0.7 to 1.2 m long, each its own tone, joints
 *  a shade darker, weathered at the foot and under the cornices. Its value is his frame's: at dusk the south-west face
 *  reads 146 144 139 where the white tower reads 212 211 219, so the stone sends back 0.44 of what the tower's render
 *  does (an albedo of about 0.33 to the render's 0.75); by day the Commons photographs show it honey to tan. */
function ashlarMaterial(tint = 0xa89d86) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.86 });
  const c = st();
  const row = floor(c.y.div(0.45));
  const u = c.x.add(hash(vec2(row, 3.1)).mul(1.7));
  const len = mix(float(0.75), float(1.2), hash(vec2(row, 7.7)));
  const id = vec2(floor(u.div(len)), row);
  const tone = hash(id);
  const hj = filteredPulsePeriodic(0, 0.018, c.y, 0.45);
  const vj = filteredPulsePeriodic(0, 0.014, u, len);
  const joint = max(hj, vj);
  const weather = mx_noise_float(vec3(c.x.mul(0.6), c.y.mul(1.4), 0)).mul(0.5).add(0.5);
  const base = mix(color(tint).mul(0.9), color(tint).mul(1.06), tone);
  m.colorNode = mix(base, color(tint).mul(0.72), joint.mul(0.7)).mul(mix(float(0.86), float(1.02), weather));
  return m;
}

/** Lime render, white weathered grey; `courses` shows the masonry's blocks faintly through it (the tower). */
function renderMaterial(tint = 0xe9e5dc, courses = false) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 });
  const c = st();
  const n1 = mx_noise_float(vec3(c.x.mul(0.35), c.y.mul(0.9), 1.7)).mul(0.5).add(0.5);
  const n2 = mx_noise_float(vec3(c.x.mul(2.2), c.y.mul(0.35), 4.1)).mul(0.5).add(0.5);   // streaks down the wall
  let col: TslNode = color(tint).mul(mix(float(0.84), float(1.0), n1)).mul(mix(float(0.9), float(1.0), smoothstep(0.25, 0.65, n2)));
  if (courses) {
    const row = floor(c.y.div(0.5));
    const u = c.x.add(hash(vec2(row, 1.3)).mul(2.0));
    const joint = max(filteredPulsePeriodic(0, 0.03, c.y, 0.5), filteredPulsePeriodic(0, 0.025, u, 0.95));
    col = mix(col, col.mul(0.86), joint.mul(0.55));
  }
  m.colorNode = col;
  return m;
}

/** Rubble masonry: tan limestone stones of 0.2 to 0.5 m in pale lime mortar (the terrace and road walls; tan in the
 *  Commons photographs, and in his frame at the house's own value: 147 140 131 against the wall's 146 144 139). */
function rubbleMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
  const c = st();
  const w = mx_worley_noise_vec2(vec2(c.x.div(0.4), c.y.div(0.2)));
  const edge = w.y.sub(w.x);                                        // small at the stones' edges
  const px = fwidth(c.y.div(0.2)).add(fwidth(c.x.div(0.4)));
  const mortar = smoothstep(0.12, 0.02, edge).mul(smoothstep(0.9, 0.3, px));   // gone where a stone is under a pixel
  const tone = mx_noise_float(vec3(c.x.div(0.4).floor(), c.y.div(0.2).floor(), 2.0)).mul(0.5).add(0.5);
  const big = mx_noise_float(vec3(c.x.mul(0.3), c.y.mul(0.5), 9.0)).mul(0.5).add(0.5);
  const stone = mix(color(0x8f7f66), color(0xbba785), tone.mul(0.6).add(big.mul(0.4)));
  m.colorNode = mix(stone.mul(mix(float(0.8), float(1.0), smoothstep(0.0, 0.25, w.x))), color(0xb3a68f), mortar.mul(0.6));
  return m;
}

/** Stone flags (the terraces): rows 0.45 m wide of slabs 0.4 to 0.8 m, pale and worn. */
function flagsMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.82 });
  const c = st();
  const row = floor(c.y.div(0.45));
  const u = c.x.add(hash(vec2(row, 5.3)).mul(1.3));
  const len = mix(float(0.4), float(0.8), hash(vec2(row, 2.9)));
  const tone = hash(vec2(floor(u.div(len)), row));
  const joint = max(filteredPulsePeriodic(0, 0.012, c.y, 0.45), filteredPulsePeriodic(0, 0.012, u, len));
  const dirt = mx_noise_float(vec3(c.x.mul(0.4), c.y.mul(0.4), 3.3)).mul(0.5).add(0.5);
  m.colorNode = mix(mix(color(0xcfc6b4), color(0xe0d8c6), tone), color(0x8d8576), joint.mul(0.6)).mul(mix(float(0.82), float(1.0), dirt));
  return m;
}

/** `?gravel=old` the garden's gravel as one mottled tone, as before (the proxy walk, night of November 6-7: "flat grey") */
const GRAVEL_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('gravel') === 'old';

/** `?gravel=worley` the garden's gravel as round four's first try: Worley cells, which read as crazy paving or crackle
 *  glaze up close and cost about 2 ms at his window (the proxy walk, night of November 6-7) */
const GRAVEL_WORLEY = typeof location !== 'undefined' && new URLSearchParams(location.search).get('gravel') === 'worley';

/** The gravel's stones, drawn once on the CPU into a tile GRAVEL_TILE_M across that repeats seamlessly (1024 px, about
 *  0.9 mm a pixel): loose rounded pebbles 1 to 3 cm long, pale limestone cream, grey and tan, a few darker, scattered over each other with a soft
 *  contact shadow under each and dark fines showing between; each lit at its crown and darker at its rim (light from
 *  above, so the sun's side does not matter). Stored as each channel's multiplier of the tile's mean (0.5 is 1x), so the
 *  material keeps its own tone and mottle; far off the mipmaps take it to the mean, so nothing shimmers. */
const GRAVEL_TILE_M = 0.9, GRAVEL_TILE_PX = 1024;
let gravelTileTex: THREE.DataTexture | null = null;
function gravelTile() {
  if (gravelTileTex) return gravelTileTex;
  const N = GRAVEL_TILE_PX, cv = new OffscreenCanvas(N, N), g = cv.getContext('2d')!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pxPerM = N / GRAVEL_TILE_M;
  // the fines between the stones
  g.fillStyle = 'rgb(98,90,78)';
  g.fillRect(0, 0, N, N);
  const PAL: [number, number, number][] = [[216, 207, 189], [205, 196, 178], [183, 178, 168], [201, 182, 148], [226, 220, 206], [158, 151, 139], [190, 170, 140]];
  const W = [0.26, 0.2, 0.16, 0.12, 0.12, 0.08, 0.06];
  const pick = () => { let u = rnd(), k = 0; while (k < W.length - 1 && (u -= W[k]) > 0) k++; return PAL[k]; };
  const COUNT = Math.round(4300 * (GRAVEL_TILE_M / 0.6) ** 2);
  for (let i = 0; i < COUNT; i++) {
    // (sizes skewed small: many pea-sized, fewer big; aspect 0.55 to 0.95; some with a flat side)
    const len = (0.010 + 0.022 * rnd() ** 1.6) * pxPerM, ar = 0.55 + 0.4 * rnd();
    const rx = len / 2, ry = (len / 2) * ar, rot = rnd() * Math.PI, x = rnd() * N, y = rnd() * N;
    const [r, gg, bb] = pick(), t = 0.86 + 0.24 * rnd();
    const c = (k: number, a = 1) => `rgba(${Math.min(255, Math.round(r * t * k))},${Math.min(255, Math.round(gg * t * k))},${Math.min(255, Math.round(bb * t * k))},${a})`;
    const sq = 0.75 + 0.25 * rnd();
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      const X = x + ox, Y = y + oy;
      if (X + rx * 1.3 < 0 || X - rx * 1.3 > N || Y + rx * 1.3 < 0 || Y - rx * 1.3 > N) continue;
      g.save();
      g.translate(X, Y);
      g.rotate(rot);
      // a soft contact shadow, a little larger and below
      const sh = g.createRadialGradient(0, ry * 0.15, 0, 0, ry * 0.15, rx * 1.25);
      sh.addColorStop(0.6, 'rgba(30,26,20,0.32)');
      sh.addColorStop(1, 'rgba(30,26,20,0)');
      g.fillStyle = sh;
      g.beginPath();
      g.ellipse(0, ry * 0.15, rx * 1.25, ry * 1.3, 0, 0, Math.PI * 2);
      g.fill();
      // the stone, domed: lit at its crown, darker toward its rim
      const gr = g.createRadialGradient(-rx * 0.15, -ry * 0.2, 0, 0, 0, rx);
      gr.addColorStop(0, c(1.12));
      gr.addColorStop(0.55, c(1.0));
      gr.addColorStop(1, c(0.76));
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      if (sq < 0.85) { g.save(); g.clip(); g.fillRect(-rx, -ry, rx * 2, ry * (1 + sq)); g.restore(); }
      else g.fill();
      g.restore();
    }
  }
  const px = g.getImageData(0, 0, N, N).data;
  const lin = new Float32Array(N * N * 3), L = new Float32Array(256);
  for (let k = 0; k < 256; k++) { const v = k / 255; L[k] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }
  const mean = [0, 0, 0];
  for (let k = 0; k < N * N; k++) for (let ch = 0; ch < 3; ch++) { const v = L[px[k * 4 + ch]]; lin[k * 3 + ch] = v; mean[ch] += v; }
  for (let ch = 0; ch < 3; ch++) mean[ch] /= N * N;
  const data = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    for (let ch = 0; ch < 3; ch++) data[k * 4 + ch] = Math.min(255, Math.round((255 * 0.5 * lin[k * 3 + ch]) / mean[ch]));
    data[k * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return (gravelTileTex = t);
}

/** The garden's gravel: its tone mottled at 10 cm and 2 m, and up close the stones themselves (gravelTile): one read
 *  of the tile, turned 37 degrees off the terraces' lines so its 0.9 m repeat does not run along a wall (round five's two
 *  reads, blended where the 2 m mottle said, left seams through the pebbles and, from the corner, a network of curved
 *  borders metres across: the proxy walk). */
function gravelMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.97 });
  const c = st();
  const g = mx_noise_float(vec3(c.x.mul(9), c.y.mul(9), 0.5)).mul(0.5).add(0.5);
  const b = mx_noise_float(vec3(c.x.mul(0.5), c.y.mul(0.5), 6.5)).mul(0.5).add(0.5);
  const base = mix(color(0xa69c88), color(0xcfc5b0), g.mul(0.5).add(b.mul(0.5)));
  if (GRAVEL_OLD) {
    m.colorNode = base;
    return m;
  }
  if (GRAVEL_WORLEY) {
    const P = 27;
    const w = mx_worley_noise_vec2(vec3(c.x.mul(P), c.y.mul(P), 0.0));
    const grit = mx_worley_noise_vec2(vec3(c.x.mul(P * 2.3), c.y.mul(P * 2.3), 3.0));
    const gap = smoothstep(0.02, 0.32, w.y.sub(w.x)).mul(0.7).add(smoothstep(0.0, 0.25, grit.y.sub(grit.x)).mul(0.3));
    const crown = smoothstep(0.9, 0.0, w.x);
    const tone = mx_noise_float(vec3(c.x.mul(P * 0.55), c.y.mul(P * 0.55), 2.5)).mul(0.5).add(0.5);
    const near = smoothstep(0.035, 0.014, fwidth(c.x).add(fwidth(c.y)));
    const stones = base.mul(mix(float(0.7), float(1.03), gap)).mul(mix(float(0.84), float(1.12), crown)).mul(mix(float(0.8), float(1.18), tone));
    m.colorNode = mix(base.mul(0.96), stones, near);
    return m;
  }
  const tile = gravelTile();
  const ca = Math.cos(0.65), sa = Math.sin(0.65), k = 1 / GRAVEL_TILE_M;
  const t1 = texture(tile, vec2(c.x.mul(ca).sub(c.y.mul(sa)).mul(k), c.x.mul(sa).add(c.y.mul(ca)).mul(k))).rgb;
  m.colorNode = base.mul(t1.mul(2));
  return m;
}

/** A bed's soil: dark loam with a little leaf litter, mottled at 15 cm and 1 m. */
function soilMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  const c = st();
  const a = mx_noise_float(vec3(c.x.mul(7), c.y.mul(7), 1.7)).mul(0.5).add(0.5);
  const b = mx_noise_float(vec3(c.x.mul(1.1), c.y.mul(1.1), 4.1)).mul(0.5).add(0.5);
  m.colorNode = mix(color(0x3e3226), color(0x6a5843), a.mul(0.6).add(b.mul(0.4)));
  return m;
}

/** The car park: the road's own asphalt (road.ts asphaltNodes), so the road runs into it as one surface (round six:
 *  its darker grey of its own, 0x55534f to 0x6f6c66, read as a second slab beside the road's: Jack, October 10, called the lighthouse's base and its road broken). */
function asphaltMaterial() {
  const m = new THREE.MeshStandardNodeMaterial();
  const a = asphaltNodes(st());
  m.colorNode = a.color;
  m.roughnessNode = a.roughness;
  m.aoNode = a.ao;
  m.emissiveNode = a.emissive;
  return m;
}

/** Where the car park's asphalt stops (the plan's x): west of it the lane up the terraces' west side, the parking
 *  and the road's end, all asphalt on the 2024 orthophoto; east of it the band along the south-east walls a metre over
 *  the road, pale paving on the orthophoto, paved here as the terraces are. */
const CAR_PARK_ASPHALT_TO_X = -5;

/** A polygon cut by the line x = at (Sutherland and Hodgman against one plane): the part with x < at (`west`) or
 *  the part with x > at. */
function clipX(poly: number[][], at: number, west: boolean): number[][] {
  const inside = (p: number[]) => (west ? p[0] <= at : p[0] >= at);
  const out: number[][] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if (inside(a)) out.push(a);
    if (inside(a) !== inside(b)) {
      const t = (at - a[0]) / (b[0] - a[0]);
      out.push([at, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** The house's flat roof: terracotta tiles of 0.3 m (red on the 2024 orthophoto). */
function roofRedMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 });
  const c = st();
  const joint = max(filteredPulsePeriodic(0, 0.012, c.x, 0.3), filteredPulsePeriodic(0, 0.012, c.y, 0.3));
  const tone = hash(vec2(floor(c.x.div(0.3)), floor(c.y.div(0.3))));
  const stain = mx_noise_float(vec3(c.x.mul(0.25), c.y.mul(0.25), 8.0)).mul(0.5).add(0.5);
  m.colorNode = mix(mix(color(0xae7766), color(0xc08a78), tone), color(0x8a7e76), joint.mul(0.5)).mul(mix(float(0.84), float(1.0), stain));
  return m;
}

/** Mallorcan pantiles (the annexes): channels 0.2 m apart down the slope, courses 0.36 m, orange weathered to buff. */
function tilesMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8 });
  const c = st();
  const across = fract(c.x.div(0.2));
  const fw = fwidth(c.x.div(0.2));
  const roll = mix(sin(across.mul(Math.PI)), float(0.64), smoothstep(0.25, 0.7, fw));
  const course = filteredPulsePeriodic(0, 0.05, c.y, 0.36);
  const tone = hash(vec2(floor(c.x.div(0.2)), floor(c.y.div(0.36))));
  const lichen = smoothstep(0.4, 0.8, mx_noise_float(vec3(c.x.mul(0.8), c.y.mul(0.8), 1.2)).mul(0.5).add(0.5));
  const base = mix(color(0xb07a5a), color(0xcaa184), tone);
  m.colorNode = mix(base, color(0xc9bda6), lichen.mul(0.7)).mul(mix(float(0.62), float(1.0), roll)).mul(mix(float(1), float(0.8), course));
  return m;
}

/** Green louvred shutters (slats every 6 cm). */
function shutterMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 });
  const slat = filteredPulsePeriodic(0, 0.018, uv().y, 0.06);
  m.colorNode = mix(color(0x2a5a46), color(0x163528), slat.mul(0.8));
  return m;
}

/** The keeper's door on the south-west face: pale blue, and lit from inside at dusk as in his frame (172 182 192 there,
 *  brighter than the wall round it); `glow` 0 by day, 1 in the blue hour. */
function doorMaterial(glow: TslNode) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.45 });
  const c = st();
  // two leaves, each with a glazed upper panel over a solid lower one (the glass is what the light comes through)
  // (uv: metres across the door from its middle, and height above the sea; the house's floor is F)
  const glass = filteredPulse(0.1, 0.62, c.x.abs()).mul(smoothstep(F + 1.15, F + 1.25, c.y)).mul(smoothstep(F + 2.62, F + 2.52, c.y));
  m.colorNode = mix(color(0x8fa6b8), color(0xb9c9d6), glass.mul(0.6));
  m.emissiveNode = vec3(0.55, 0.68, 0.86).mul(glow).mul(mix(float(0.9), float(2.4), glass));
  return m;
}

/** The lantern's glazing: diagonal astragals crossing (as in the 1971 lantern) over the glass; the glass glows with
 *  `lamp` (0 by day, 1 at the top of a flash). */
function glassMaterial(lamp: TslNode) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0.0 });
  const c = st();
  const a = c.x.add(c.y.mul(0.9)), b = c.x.sub(c.y.mul(0.9));
  const bars = max(filteredPulsePeriodic(0, 0.045, a, 0.62), filteredPulsePeriodic(0, 0.045, b, 0.62));
  m.colorNode = mix(mix(color(0x6d7f86), color(0xfff1c8), lamp), color(0x2b2e30), bars);
  m.emissiveNode = vec3(1.0, 0.86, 0.55).mul(lamp).mul(float(14)).mul(float(1).sub(bars));
  return m;
}

// ---- the build ----------------------------------------------------------------------------------------------
/** What is left of a terrace's edge `i`, as [from, to] fractions along it, once the road's crossings ([edge, from, to])
 *  are taken out. */
const uncrossed = (cuts: [number, number, number][], i: number): [number, number][] => {
  const out: [number, number][] = [];
  let at = 0;
  for (const [, a, b] of cuts.filter((c) => c[0] === i).sort((p, q) => p[1] - q[1])) {
    if (a > at) out.push([at, a]);
    at = Math.max(at, b);
  }
  if (at < 1) out.push([at, 1]);
  return out;
};

/** `footDepth` is def.ts's and is not used: the terraces' walls go down to the ground the plan measured. `open`: by
 *  terrace name, the spans of its edges the road runs across, [edge, from, to] as fractions along the edge (road.json,
 *  pipeline/island_sand_to_sea_road.py): no wall or parapet is built on them, so the road runs into the car park at
 *  its level instead of into a wall; an edge beside the road keeps its wall (round six). */
/** E14 (night of November 6-7): `?deckcut=old` keeps or drops a deck's triangles whole by their centroid, as before;
 *  `?deckcut=strip` the first fix, without the band along the edges left to a higher terrace. */
const _lq = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const DECK_CUT_OLD = _lq.get('deckcut') === 'old';
const DECK_CUT_STRIP = _lq.get('deckcut') === 'strip';
/** lab: `?deckdbg` draws in red the deck from the triangles the old cut dropped */
const DECK_DEBUG = _lq.has('deckdbg');
/** no deck this near a terrace's own edge that a higher terrace's wall stands on (metres) */
const BARE_EDGE_M = 1.0;
/** lab: `?deckband=back` that band only on what the old cut dropped (the west wall's shelf stays, as on main) */
const DECK_BAND_KEPT = _lq.get('deckband') === 'back';
/** lab: `?deckplants=pave` the restored decks paved over the survey's plants too (the first round two) */
const DECK_PAVE_PLANTS = _lq.get('deckplants') === 'pave';
/** E14 round four (night of November 6-7): `?deckcut=band` round three's cut, where a lower terrace's deck stopped at a
 *  higher terrace's outline even where that terrace's own deck was cut back, and the band took a metre round each end of
 *  an edge as well (the sawtooth and the slivers of rock at the walk's wall feet, the proxy walk), and a bed was left
 *  round every crown of the survey's, its ground metres down or its plant not drawn (the hole under the balcony's corner) */
const DECK_CUT_BAND = _lq.get('deckcut') === 'band';
/** a bed in the paving only where the ground under the crown is within this of the deck (metres): below it the plant
 *  stood on the slope before the terrace was built, and it is paved over */
const BED_DEEP_M = 0.45;
/** `?bedrim=0` the beds as round four left them: a hole in the paving cut by the old cut's triangles, no kerb, no soil */
const BED_RIM_OLD = _lq.get('bedrim') === '0';
/** E11's findings (night of November 6-7): `?wallfoot=old` the terrace walls' feet capped at 4.5 m down, as before;
 *  `?stairtop=old` the stairs' top step in the upper deck's plane, as before. */
const WALL_FOOT_OLD = _lq.get('wallfoot') === 'old';
/** `?wallfoot=plan` the walls' feet at the plan's own drop only (E11's first fix), not under a lower deck beside them */
const WALL_FOOT_PLAN = _lq.get('wallfoot') === 'plan';
/** An annex whose door goes on an end, not the middle of its long face: the block under the car park's edge (part9)
 *  stands in the slope with its long face 0.8 to 1.4 m out of the ground (the window's heights along it: 166.0 to
 *  167.3 against its top's 168.0), so a door there was half buried (E11's check, night of November 6-7: 2 m deep);
 *  its +x end, toward the road's loop, has the ground at 164.5. `sill` in the survey's metres. ?annexdoor=old as before */
const DOOR_ON_END: Record<string, { end: 1 | -1; sill: number }> = { part9: { end: 1, sill: 164.45 } };
const ANNEX_DOOR_OLD = _lq.get('annexdoor') === 'old';
const STAIR_TOP_OLD = _lq.get('stairtop') === 'old';

/** `crowns`: the survey's crowns near the complex in the plan's frame, [x, z, radius, the ground's height under it in the
 *  survey's metres (or NaN)], those the trees will draw (none in a building).
 */
export function createLighthouse(_footDepth = 3, open: Record<string, [number, number, number][]> = {}, crowns: [number, number, number, number?][] = []) {
  const g = new THREE.Group();
  g.name = 'Far de Formentor';
  const lamp = uniform(0);
  const doorGlow = uniform(0);
  const B: Record<string, Builder> = {};
  const bucket = (k: string) => (B[k] ??= new Builder());
  const mats: Record<string, THREE.Material> = {
    ...(DECK_DEBUG ? { debugDeck: new THREE.MeshBasicNodeMaterial({ color: 0xff2020 }) } : {}),
    render: renderMaterial(),
    tower: renderMaterial(0xe6e2d8, true),
    ashlar: ashlarMaterial(),
    stone: new THREE.MeshStandardNodeMaterial({ color: 0xd8cfba, roughness: 0.85 }),
    rubble: rubbleMaterial(),
    flags: flagsMaterial(),
    gravel: gravelMaterial(),
    soil: soilMaterial(),
    asphalt: asphaltMaterial(),
    roof: roofRedMaterial(),
    tiles: tilesMaterial(),
    shutter: shutterMaterial(),
    wood: new THREE.MeshStandardNodeMaterial({ color: 0x5a3a24, roughness: 0.6 }),
    // (the dark materials kept off pure black: in deep shade at tier 2 a darker metal and the panels went to 0, 0, 0)
    metal: new THREE.MeshStandardNodeMaterial({ color: 0x3b3f42, roughness: 0.55, metalness: 0.2 }),
    dome: new THREE.MeshStandardNodeMaterial({ color: 0xc3c7c8, roughness: 0.42, metalness: 0.25 }),
    panel: new THREE.MeshStandardNodeMaterial({ color: 0x27314a, roughness: 0.28, metalness: 0.0 }),
    alu: new THREE.MeshStandardNodeMaterial({ color: 0xa4a8ab, roughness: 0.4, metalness: 0.3 }),
    door: doorMaterial(doorGlow),
    cream: new THREE.MeshStandardNodeMaterial({ color: 0xd9c9a0, roughness: 0.8 }),
    glass: glassMaterial(lamp),
  };
  // (`?lamp2=1`: the walls lit by his long exposure at night, lamp2.ts)
  const exposed = LAMP2 ? exposeLighthouse(mats) : null;

  // --- the keeper's house: a 19.7 m square of one storey (Catastro), terrace 172.77, cornice top 177.81, roof
  // terrace 178.00, parapet 178.57 (the surface model)
  const H = plan.house;
  const hw = 9.85;                                 // the Catastro's 19.7 m
  const T = frameAt(H.cx, H.cz, H.bearingOffsetDeg);
  const cornTop = H.corniceTop, cornBot = cornTop - 0.4, roofY = H.roof, parTop = Math.max(H.parapetTop, roofY + 0.55);
  // walls: the south-west face (-x) bare ashlar, the others rendered
  box(bucket('ashlar'), T, -hw, -hw + 0.6, F - 0.4, cornBot, -hw, hw, '+x+y-y+z-z');
  box(bucket('render'), T, -hw, hw, F - 0.4, cornBot, -hw, hw, '-x+y-y');
  // quoins on the rendered corners: alternate long and short blocks 0.45 m high, 3 cm proud
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    for (let y = F, k = 0; y < cornBot - 0.2; y += 0.45, k++) {
      const long = k % 2 === 0 ? 0.62 : 0.34, short = k % 2 === 0 ? 0.34 : 0.62;
      const y1 = Math.min(y + 0.43, cornBot);
      // along x (on the ±z face) and along z (on the ±x face), from the corner
      const xa = sx > 0 ? hw - long : -hw, xb = sx > 0 ? hw : -hw + long;
      const za = sz > 0 ? hw - short : -hw, zb = sz > 0 ? hw : -hw + short;
      box(bucket('ashlar'), T, xa, xb, y, y1, sz > 0 ? hw : -hw - 0.03, sz > 0 ? hw + 0.03 : -hw, sz > 0 ? '-z' : '+z');
      box(bucket('ashlar'), T, sx > 0 ? hw : -hw - 0.03, sx > 0 ? hw + 0.03 : -hw, y, y1, za, zb, sx > 0 ? '-x' : '+x');
    }
  }
  // socle: a stone band at the foot, 0.4 m
  box(bucket('ashlar'), T, -hw - 0.04, hw + 0.04, F - 0.3, F + 0.4, -hw - 0.04, hw + 0.04, '+y-y');
  // the cornice, projecting 0.42 m in two steps (the surface model sees it to about half a metre beyond the walls)
  box(bucket('stone'), T, -hw - 0.16, hw + 0.16, cornBot, cornBot + 0.18, -hw - 0.16, hw + 0.16, '');
  box(bucket('stone'), T, -hw - 0.42, hw + 0.42, cornBot + 0.18, cornTop, -hw - 0.42, hw + 0.42, '+y');
  // a frieze band under it
  box(bucket('ashlar'), T, -hw - 0.035, hw + 0.035, cornBot - 0.45, cornBot, -hw - 0.035, hw + 0.035, '+y-y');
  // the cornice's top as a ring round the parapet
  {
    const r = bucket('ashlar');
    const o = hw + 0.42, i = hw;
    box(r, T, -o, o, cornTop - 0.001, cornTop, -o, -i, '+x-x+z-z-y');
    box(r, T, -o, o, cornTop - 0.001, cornTop, i, o, '+x-x+z-z-y');
    box(r, T, -o, -i, cornTop - 0.001, cornTop, -i, i, '+x-x+z-z-y');
    box(r, T, i, o, cornTop - 0.001, cornTop, -i, i, '+x-x+z-z-y');
  }
  // the parapet: large blocks flush with the wall, 0.5 m thick, a coping 6 cm proud
  {
    const r = bucket('ashlar');
    const o = hw, i = hw - 0.5;
    box(r, T, -o, o, cornTop, parTop - 0.08, -o, -i, '-y');
    box(r, T, -o, o, cornTop, parTop - 0.08, i, o, '-y');
    box(r, T, -o, -i, cornTop, parTop - 0.08, -i, i, '-y+z-z');
    box(r, T, i, o, cornTop, parTop - 0.08, -i, i, '-y+z-z');
    const s = bucket('stone');
    box(s, T, -o - 0.06, o + 0.06, parTop - 0.08, parTop, -o - 0.06, -i + 0.04, '');
    box(s, T, -o - 0.06, o + 0.06, parTop - 0.08, parTop, i - 0.04, o + 0.06, '');
    box(s, T, -o - 0.06, -i + 0.04, parTop - 0.08, parTop, -i + 0.04, i - 0.04, '+z-z');
    box(s, T, i - 0.04, o + 0.06, parTop - 0.08, parTop, -i + 0.04, i - 0.04, '+z-z');
  }
  // the roof terrace (red tiles), skylights and the solar panels on its south-east side (his frames, the photographs)
  box(bucket('roof'), T, -hw + 0.5, hw - 0.5, roofY - 0.3, roofY, -hw + 0.5, hw - 0.5, '+x-x+z-z-y');
  for (const [x, z] of [[-5.5, 4.8], [4.6, -5.2], [-4.8, -5.0]]) box(bucket('stone'), T, x - 0.55, x + 0.55, roofY, roofY + 0.35, z - 0.55, z + 0.55);
  // the solar panels by the tower: two arrays on frames just south-east of it, facing south and tilted 30 degrees, as
  // his frame shows them (two dark panels in light frames right of the tower's foot, their tops about 1.2 m over the
  // cornice from his hill) and the Commons photographs (on the roof by the tower)
  {
    const tilt = (30 * Math.PI) / 180, faceSouth = ((180 - (45 + H.bearingOffsetDeg)) * Math.PI) / 180;
    // the panel's own axes in the house's frame: `a` along its width (level), `s` up its slope (toward the north)
    const cs = Math.cos(faceSouth), sn = Math.sin(faceSouth);       // south in the house's frame: (cos, sin) of (x, z)
    const southX = cs, southZ = sn, ax = -southZ, az = southX;
    for (const [cx, cz] of [[0.2, 4.6], [2.7, 6.9]]) {
      const w2 = 1.35, len = 1.7, y0 = roofY + 0.45;
      const corner = (u: number, v: number): V3 => {
        const h = v * Math.sin(tilt), back = v * Math.cos(tilt);
        return T(cx + ax * u - southX * back, y0 + h, cz + az * u - southZ * back);
      };
      bucket('panel').quadOut(corner(-w2, 0), corner(w2, 0), corner(w2, len), corner(-w2, len), [0, 0], [2 * w2, 0], [2 * w2, len], [0, len], [southX, 1, southZ]);
      bucket('alu').quadOut(corner(-w2, 0), corner(w2, 0), corner(w2, len), corner(-w2, len), [0, 0], [2 * w2, 0], [2 * w2, len], [0, len], [-southX, -1, -southZ]);
      // the frame round the glass, a little proud, and the legs
      for (const [u0, u1, v0, v1] of [[-w2 - 0.04, w2 + 0.04, -0.04, 0.03], [-w2 - 0.04, w2 + 0.04, len - 0.03, len + 0.04],
        [-w2 - 0.04, -w2 + 0.03, 0, len], [w2 - 0.03, w2 + 0.04, 0, len], [-0.02, 0.02, 0, len]] as [number, number, number, number][]) {
        const lift = (q: V3): V3 => [q[0], q[1] + 0.02, q[2]];
        bucket('alu').quadOut(lift(corner(u0, v0)), lift(corner(u1, v0)), lift(corner(u1, v1)), lift(corner(u0, v1)), [0, 0], [1, 0], [1, 1], [0, 1], [southX, 1, southZ]);
      }
      for (const [u, v] of [[-w2 + 0.1, len - 0.1], [w2 - 0.1, len - 0.1]]) {
        const top = corner(u, v);
        const F2 = frameAt(top[0], top[2], 0);
        box(bucket('alu'), F2, -0.03, 0.03, roofY, top[1], -0.03, 0.03, '-y');
      }
    }
  }
  // openings: five bays a face, stone architraves 3 cm proud, sills, green louvred shutters (closed), and the doors
  // (south-west face: the middle bay; south-east face: the cafe's door by the south corner, its shutters open)
  const bays = [-7.4, -3.7, 0, 3.7, 7.4];
  const opening = (face: '+x' | '-x' | '+z' | '-z', t: number, door: boolean) => {
    const w = door ? 1.5 : 1.15, h = door ? 2.75 : 2.05, y0 = door ? F + 0.05 : F + 1.05, y1 = y0 + h;
    // map (along t, out o) on the face to the house's frame
    const at = (tt: number, o: number): [number, number] => face === '+x' ? [hw + o, -tt] : face === '-x' ? [-hw - o, tt] : face === '+z' ? [tt, hw + o] : [-tt, -hw - o];
    const slab = (bk: string, t0: number, t1: number, ya: number, yb: number, o0: number, o1: number) => {
      const [ax, az] = at(t0, o0), [bx, bz] = at(t1, o1);
      box(bucket(bk), T, Math.min(ax, bx), Math.max(ax, bx), ya, yb, Math.min(az, bz), Math.max(az, bz));
    };
    const fr = 0.17;
    slab('stone', t - w / 2 - fr, t - w / 2, y0 - (door ? 0 : 0.05), y1 + fr, 0, 0.04);
    slab('stone', t + w / 2, t + w / 2 + fr, y0 - (door ? 0 : 0.05), y1 + fr, 0, 0.04);
    slab('stone', t - w / 2 - fr, t + w / 2 + fr, y1, y1 + fr, 0, 0.05);
    if (!door) slab('stone', t - w / 2 - fr - 0.05, t + w / 2 + fr + 0.05, y0 - 0.14, y0, 0, 0.12);
    if (door) {
      slab(face === '-x' ? 'door' : 'wood', t - w / 2, t + w / 2, y0, y1, 0, 0.02);
      slab('shutter', t - w / 2 - fr - 0.78, t - w / 2 - fr - 0.02, y0, y1, 0, 0.03);
      slab('shutter', t + w / 2 + fr + 0.02, t + w / 2 + fr + 0.78, y0, y1, 0, 0.03);
    } else slab('shutter', t - w / 2, t + w / 2, y0, y1, 0, 0.025);
  };
  for (const t of bays) {
    opening('-x', t, t === 0);
    opening('+z', t, t === -7.4);
    opening('+x', t, false);
    opening('-z', t, false);
  }
  // the cafe's sign over its door (dark wood, as in the photographs)
  {
    const t = -7.4, y = F + 3.25;
    box(bucket('wood'), T, t - 0.75, t + 0.75, y, y + 0.55, hw, hw + 0.05);
  }

  // --- the tower, at the house's centre
  const tx = plan.tower.cx, tz = plan.tower.cz;
  latheSmooth(bucket('tower'), tx, tz, [
    [TOWER.shaftFoot, F - 0.3], [TOWER.shaftRoof, roofY], [(TOWER.shaftRoof + TOWER.shaftTop) / 2, (roofY + TOWER.corbelBottom) / 2], [TOWER.shaftTop, TOWER.corbelBottom],
  ], 56);
  const corbel: [number, number][] = [
    [TOWER.shaftTop, TOWER.corbelBottom], [2.9, TOWER.corbelBottom + 0.25], [3.05, TOWER.corbelBottom + 0.6], [TOWER.gallery1, TOWER.deck1 - 0.3],
    [TOWER.gallery1, TOWER.deck1], [TOWER.drum, TOWER.deck1],
  ];
  if (LAMP2) {
    // (his frame: the corbel white with the shaft, the gallery's stone a thin plain band over it)
    latheSmooth(bucket('tower'), tx, tz, corbel.slice(0, 3), 56);
    lathe(bucket('stone'), tx, tz, corbel.slice(2), 64);
  } else lathe(bucket('ashlar'), tx, tz, corbel);
  latheSmooth(bucket('tower'), tx, tz, [[TOWER.drum, TOWER.deck1], [TOWER.drum, (TOWER.deck1 + TOWER.drumTop) / 2], [TOWER.drum, TOWER.drumTop]], 48);
  lathe(bucket('ashlar'), tx, tz, [
    [TOWER.drum, TOWER.drumTop], [2.3, TOWER.drumTop + 0.18], [TOWER.gallery2, TOWER.deck2 - 0.22], [TOWER.gallery2, TOWER.deck2], [TOWER.pedestal, TOWER.deck2],
  ]);
  lathe(bucket('cream'), tx, tz, [[TOWER.pedestal, TOWER.deck2], [TOWER.pedestal, TOWER.glazeBottom - 0.05], [TOWER.lantern, TOWER.glazeBottom]]);
  lathe(bucket('glass'), tx, tz, [[TOWER.lantern, TOWER.glazeBottom], [TOWER.lantern, TOWER.glazeTop]], 32);
  // the lantern's roof rim, grey like the dome (the photograph from the south)
  lathe(bucket('dome'), tx, tz, [
    [TOWER.lantern, TOWER.glazeTop], [1.9, TOWER.glazeTop + 0.04], [1.9, TOWER.domeRim], [TOWER.dome, TOWER.domeRim],
  ], 40);
  {
    const prof: [number, number][] = [];
    for (let k = 0; k <= 10; k++) {
      const a = (k / 10) * (Math.PI / 2);
      prof.push([TOWER.dome * Math.cos(a), TOWER.domeRim + TOWER.dome * Math.sin(a)]);
    }
    latheSmooth(bucket('dome'), tx, tz, prof);
    const ball: [number, number][] = [];
    for (let k = 0; k <= 8; k++) {
      const a = -Math.PI / 2 + (k / 8) * Math.PI;
      ball.push([0.24 * Math.cos(a), TOWER.ball + 0.24 * Math.sin(a)]);
    }
    latheSmooth(bucket('metal'), tx, tz, ball, 16);
    lathe(bucket('metal'), tx, tz, [[0.035, TOWER.ball + 0.2], [0.035, TOWER.vane], [0, TOWER.vane]], 8);
    // the vane: a flat arrow 0.9 m long a little under the rod's tip
    const v = bucket('metal'), y = TOWER.vane - 0.45;
    box(v, frameAt(tx, tz, 20), -0.45, 0.45, y, y + 0.03, -0.015, 0.015);
    box(v, frameAt(tx, tz, 20), 0.3, 0.45, y - 0.12, y + 0.15, -0.012, 0.012);
  }
  // the two galleries' railings: posts and two rails each
  for (const [r, deck] of [[TOWER.gallery1 - 0.1, TOWER.deck1], [TOWER.gallery2 - 0.08, TOWER.deck2]]) {
    const n = Math.round((2 * Math.PI * r) / 0.9);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const P = frameAt(tx + r * Math.cos(a), tz + r * Math.sin(a), 0);
      box(bucket('metal'), P, -0.025, 0.025, deck, deck + 1.0, -0.025, 0.025, '-y');
    }
    lathe(bucket('metal'), tx, tz, [[r - 0.03, deck + 0.96], [r + 0.03, deck + 0.96], [r + 0.03, deck + 1.02], [r - 0.03, deck + 1.02], [r - 0.03, deck + 0.96]], 48);
    lathe(bucket('metal'), tx, tz, [[r - 0.015, deck + 0.5], [r + 0.015, deck + 0.5], [r + 0.015, deck + 0.53], [r - 0.015, deck + 0.53], [r - 0.015, deck + 0.5]], 48);
  }
  // a door onto the upper gallery (south-west) and a small window low on the shaft's south-west side
  {
    const a = Math.PI + (H.bearingOffsetDeg * Math.PI) / 180;    // toward -x of the house: south-west
    const P = frameAt(tx + (TOWER.drum + 0.01) * Math.cos(a), tz + (TOWER.drum + 0.01) * Math.sin(a), H.bearingOffsetDeg);
    if (LAMP2) { // (his frame: a white panel a metre wide with a thin grey edge, its top 3 m under the lamp)
      box(bucket('dome'), P, -0.02, 0.1, TOWER.deck1 + 0.05, 191.62, -0.54, 0.54);
      box(bucket('tower'), P, -0.035, -0.02, TOWER.deck1 + 0.05, 191.56, -0.49, 0.49);
    } else box(bucket('wood'), P, -0.04, 0.02, TOWER.deck1 + 0.05, TOWER.deck1 + 1.75, -0.4, 0.4);
    const rw = LAMP2 ? 2.99 : 2.9; // the shaft's radius there
    const Q = frameAt(tx + (rw + 0.01) * Math.cos(a), tz + (rw + 0.01) * Math.sin(a), H.bearingOffsetDeg);
    // (and the window just over the house's parapet: 253 px under the lamp in his frame, 179.3 m)
    box(bucket('shutter'), Q, -0.04, 0.02, LAMP2 ? 178.9 : 183.4, LAMP2 ? 179.75 : 184.3, -0.22, 0.22);
  }

  const later: (() => void)[] = [];
  // --- the annexes (Catastro's parts on the surface model's roofs)
  for (const an of plan.annexes) {
    const A = frameAt(an.cx, an.cz, an.longBearingOffsetDeg);          // x along the long side
    const L2 = an.long / 2, S2 = an.short / 2;
    const base = an.groundLow - 0.4;
    const ax = an as any;
    if (ax.roof === 'mono') {
      // the long annex: a lean-to of Mallorcan tiles, low toward the house, high on the cliff side; at its south-east
      // end a lower block where the ground falls (its roof 1.9 m lower: the surface model's long profile)
      const a = (an.longBearingOffsetDeg * Math.PI) / 180;
      const zx = -Math.sin(a), zz = Math.cos(a);                       // the annex frame's +z in the plan's frame
      const highSign = ax.highToward[0] * zx + ax.highToward[1] * zz > 0 ? 1 : -1;
      const longSign = ax.longToward[0] * Math.cos(a) + ax.longToward[1] * Math.sin(a) > 0 ? 1 : -1;
      const prof = (ax.longProfile ?? []) as number[][];
      const drop = prof.findIndex((p, i) => i > 0 && prof[i - 1][1] - p[1] > 0.8);
      const split = drop > 0 ? (prof[drop][0] + prof[drop - 1][0]) / 2 : L2;
      for (const [s0, s1, lower] of [[-L2, split, 0], [split, L2, 1.9]] as [number, number, number][]) {
        if (s1 - s0 < 0.5) continue;
        const x0 = longSign > 0 ? s0 : -s1, x1 = longSign > 0 ? s1 : -s0;
        const eaves = ax.eaves - lower, high = ax.high - lower;
        const zLow = -highSign * S2, zHigh = highSign * S2;
        const yAt = (z: number) => eaves + ((z - zLow) / (zHigh - zLow)) * (high - eaves);
        prism(bucket('render'), A, [[zLow, base], [zHigh, base], [zHigh, high], [zLow, eaves]], x0, x1);
        // the roof: tiles from 0.35 m beyond the low wall up over the high wall; uv x along the eaves, y up the slope
        const zL = zLow - highSign * 0.35, zH = zHigh + highSign * 0.1;
        const yL = yAt(zL) + 0.1, yH = yAt(zH) + 0.1;
        const slope = Math.hypot(zH - zL, yH - yL);
        const up: V3 = [0, 1, 0];
        bucket('tiles').quadOut(A(x0 - 0.2, yL, zL), A(x1 + 0.2, yL, zL), A(x1 + 0.2, yH, zH), A(x0 - 0.2, yH, zH),
          [x0, 0], [x1, 0], [x1, slope], [x0, slope], up);
        // its underside and the edge of the overhang
        const dn: V3 = [0, -1, 0];
        bucket('render').quadOut(A(x0 - 0.2, yL - 0.1, zL), A(x1 + 0.2, yL - 0.1, zL), A(x1 + 0.2, yAt(zLow), zLow), A(x0 - 0.2, yAt(zLow), zLow),
          [x0, 0], [x1, 0], [x1, 0.4], [x0, 0.4], dn);
        const zo = A(0, 0, 1), z0p = A(0, 0, 0);
        const outv: V3 = [(zo[0] - z0p[0]) * -highSign, 0, (zo[2] - z0p[2]) * -highSign];
        bucket('tiles').quadOut(A(x0 - 0.2, yL - 0.1, zL), A(x1 + 0.2, yL - 0.1, zL), A(x1 + 0.2, yL, zL), A(x0 - 0.2, yL, zL),
          [x0, -0.1], [x1, -0.1], [x1, 0], [x0, 0], outv);
        // doors and small windows on the courtyard side (the low side), green
        if (lower === 0) {
          for (let s = s0 + 2.5; s < s1 - 1.5; s += 4.2) {
            const xx = longSign > 0 ? s : -s;
            const zc = zLow - highSign * 0.025;
            box(bucket('shutter'), A, xx - 0.5, xx + 0.5, eaves - 2.7, eaves - 0.5, Math.min(zc, zLow), Math.max(zc, zLow));
          }
        }
      }
    } else {
      // flat-roofed blocks: white, a stone coping; the kiosk (part1) taller, with a cornice, a door and its mast
      const top = ax.top ?? an.roofMedian;
      const kiosk = an.name === 'part1';
      const foot = kiosk ? an.groundMid - 0.3 : base;
      box(bucket('render'), A, -L2, L2, foot, top - (kiosk ? 0.45 : 0.12), -S2, S2, '-y');
      box(bucket('stone'), A, -L2 - 0.06, L2 + 0.06, top - (kiosk ? 0.45 : 0.12), top, -S2 - 0.06, S2 + 0.06);
      if (kiosk) {
        box(bucket('stone'), A, -L2 - 0.14, L2 + 0.14, top - 0.3, top - 0.12, -S2 - 0.14, S2 + 0.14);
        box(bucket('metal'), A, -0.45, 0.45, an.groundMid + 0.05, an.groundMid + 2.1, S2, S2 + 0.03);
        box(bucket('shutter'), A, -0.3, 0.3, top - 1.5, top - 1.0, S2, S2 + 0.03);
        box(bucket('stone'), A, -0.5, 0.5, an.groundMid + 2.5, an.groundMid + 3.1, S2, S2 + 0.03);
        lathe(bucket('metal'), an.cx, an.cz, [[0.04, top], [0.03, top + 3.2], [0, top + 3.2]], 8);
      } else if (DOOR_ON_END[an.name] && !ANNEX_DOOR_OLD) {
        const d = DOOR_ON_END[an.name];
        const x0 = d.end > 0 ? L2 : -L2 - 0.03;
        box(bucket('shutter'), A, x0, x0 + 0.03, d.sill, Math.min(d.sill + 2.1, top - 0.4), -0.5, 0.5);
      } else {
        box(bucket('shutter'), A, -0.5, 0.5, foot + 0.4 + Math.max(0, top - foot - 2.6), top - 0.4, S2, S2 + 0.03);
      }
      if (ax.balustrade) later.push(() => {
        // its roof is a terrace at the car park's level: a balustrade along its outer long side and its ends
        const P = (x: number, z: number) => { const q = A(x, 0, z); return [q[0], q[2]] as [number, number]; };
        const sides: [number, number, number, number][] = [[-L2, S2, L2, S2], [L2, S2, L2, -S2], [-L2, -S2, -L2, S2]];
        for (const [xa, za, xb, zb] of sides) {
          const [p0x, p0z] = P(xa, za), [p1x, p1z] = P(xb, zb);
          const mxz = P((xa + xb) / 2, (za + zb) / 2), c0 = P(0, 0);
          const ox = mxz[0] - c0[0], oz = mxz[1] - c0[1], ol = Math.hypot(ox, oz) || 1;
          const Lr = Math.hypot(p1x - p0x, p1z - p0z);
          const rx = -(p1z - p0z) / Lr, rz = (p1x - p0x) / Lr;
          balustrade(p0x, p0z, p1x, p1z, top, ox / ol, oz / ol, rx * ox + rz * oz > 0, true);
        }
      });
    }
  }

  // --- the terraces: each a block of rubble masonry from its deck down to the ground at its walls' feet (no more
  // than 4.5 m: past that the rock itself is the face), the deck paved; on its walls a stone balustrade, or over a
  // cliff a solid parapet. A wall another, higher terrace already stands on is left to that one.
  const polys = plan.terraces.map((t) => t.poly as number[][]);
  const inside = (poly: number[][], x: number, z: number) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  const balusters: THREE.Matrix4[] = [];
  /** the kerbed beds, [x, z, the crown's radius] in the plan's frame: the parked cars keep off them (life.ts) */
  const kerbedBeds: [number, number, number][] = [];
  // where the decks are hard paving (asphalt, flags), on a half-metre grid of the plan's frame: no shrub of the survey's
  // grows up through them (E14, night of November 6-7: what the old cut dropped came back over the maquis it had
  // left showing, and their flowers stood up through the car park's asphalt)
  const PAVED_R = 48, PAVED_STEP = 0.5, PAVED_N = Math.round((2 * PAVED_R) / PAVED_STEP);
  const paved = new Uint8Array(PAVED_N * PAVED_N);
  const pave = (pa: number[], pb: number[], pc: number[]) => {
    const x0 = Math.min(pa[0], pb[0], pc[0]), x1 = Math.max(pa[0], pb[0], pc[0]), z0 = Math.min(pa[1], pb[1], pc[1]), z1 = Math.max(pa[1], pb[1], pc[1]);
    const i0 = Math.max(0, Math.ceil((x0 + PAVED_R) / PAVED_STEP - 0.5)), i1 = Math.min(PAVED_N - 1, Math.floor((x1 + PAVED_R) / PAVED_STEP - 0.5));
    const j0 = Math.max(0, Math.ceil((z0 + PAVED_R) / PAVED_STEP - 0.5)), j1 = Math.min(PAVED_N - 1, Math.floor((z1 + PAVED_R) / PAVED_STEP - 0.5));
    const side = (ax: number, az: number, bx: number, bz: number, x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = (i + 0.5) * PAVED_STEP - PAVED_R, z = (j + 0.5) * PAVED_STEP - PAVED_R;
      const a = side(pa[0], pa[1], pb[0], pb[1], x, z), b = side(pb[0], pb[1], pc[0], pc[1], x, z), c = side(pc[0], pc[1], pa[0], pa[1], x, z);
      if ((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0)) paved[j * PAVED_N + i] = 1;
    }
  };
  /** a plan point on hard paving (a deck of asphalt or flags) */
  const pavedAt = (x: number, z: number) => {
    const i = Math.floor((x + PAVED_R) / PAVED_STEP), j = Math.floor((z + PAVED_R) / PAVED_STEP);
    return i >= 0 && j >= 0 && i < PAVED_N && j < PAVED_N && paved[j * PAVED_N + i] === 1;
  };
  /** A stone balustrade on the edge x0,z0 to x1,z1 at `level`, its outside toward (ox, oz): plinth, balusters every
   *  0.24 m, a handrail; a pier at the start when `pier`. */
  const balustrade = (x0: number, z0: number, x1: number, z1: number, level: number, ox: number, oz: number, right: boolean, pier: boolean) => {
    const L = Math.hypot(x1 - x0, z1 - z0);
    wallAlong(bucket('stone'), [[x0, z0, level - 0.02, level + 0.16], [x1, z1, level - 0.02, level + 0.16]], 0.3, right);
    wallAlong(bucket('stone'), [[x0 + ox * 0.03, z0 + oz * 0.03, level + 0.82, level + 0.97], [x1 + ox * 0.03, z1 + oz * 0.03, level + 0.82, level + 0.97]], 0.36, right);
    const ix = -ox * 0.15, iz = -oz * 0.15;
    const k = Math.max(1, Math.round(L / 0.24));
    for (let j = 0; j < k; j++) {
      const f = (j + 0.5) / k;
      balusters.push(new THREE.Matrix4().makeTranslation(x0 + (x1 - x0) * f + ix, level + 0.16, z0 + (z1 - z0) * f + iz));
    }
    if (pier) box(bucket('stone'), frameAt(x0 + ix, z0 + iz, (Math.atan2(z1 - z0, x1 - x0) * 180) / Math.PI), -0.2, 0.2, level - 0.02, level + 1.06, -0.2, 0.2);
  };
  /** A solid parapet of rubble with a stone coping (over the cliff, along the car park and the road). */
  const parapet = (x0: number, z0: number, x1: number, z1: number, level: number, ox: number, oz: number, right: boolean) => {
    wallAlong(bucket('rubble'), [[x0, z0, level - 0.02, level + 0.78], [x1, z1, level - 0.02, level + 0.78]], 0.45, right);
    wallAlong(bucket('stone'), [[x0 + ox * 0.04, z0 + oz * 0.04, level + 0.78, level + 0.88], [x1 + ox * 0.04, z1 + oz * 0.04, level + 0.78, level + 0.88]], 0.53, right);
  };
  // each terrace's outline against the higher ones, first for all of them: a lower terrace's deck needs to know where a
  // higher one's own deck is cut back (E14 round four)
  const tinfo = plan.terraces.map((t, tk) => {
    const poly = polys[tk];
    const level = t.level;
    const higher = plan.terraces.map((u, k) => (u.level > level + 0.3 ? k : -1)).filter((k) => k >= 0);
    const underHigher = (x: number, z: number) => higher.some((k) => inside(polys[k], x, z));
    // the polygon's orientation in the plan's frame (the walls' faces go outward), and which of its edges get no wall
    // of their own because a higher terrace already stands on them
    const n = poly.length;
    let area = 0;
    for (let i = 0; i < n; i++) {
      const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % n];
      area += x0 * z1 - x1 * z0;
    }
    const outSign = area < 0 ? 1 : -1;
    const leftToHigher = (i: number) => {
      const [ex0, ez0] = poly[i], [ex1, ez1] = poly[(i + 1) % n];
      const L = Math.hypot(ex1 - ex0, ez1 - ez0) || 1;
      const ox = (-(ez1 - ez0) / L) * outSign, oz = ((ex1 - ex0) / L) * outSign;
      const mx = (ex0 + ex1) / 2, mz = (ez0 + ez1) / 2;
      return underHigher(mx + ox * 0.8, mz + oz * 0.8) || underHigher(mx - ox * 0.3, mz - oz * 0.3);
    };
    const bare = t.edges.map((_e, i) => leftToHigher(i));
    /** within BARE_EDGE_M of an edge left to a higher terrace (round three's band, with a metre round each end) */
    const nearBare = (x: number, z: number) => {
      for (let i = 0; i < n; i++) {
        if (!bare[i]) continue;
        const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % n];
        const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz;
        if (L2 < 0.0025) continue;
        const f = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / L2));
        if (Math.hypot(x - x0 - f * dx, z - z0 - f * dz) < BARE_EDGE_M) return true;
      }
      return false;
    };
    /** the strip between an edge left to a higher terrace and that terrace's own outline, a metre or less apart: within
     *  BARE_EDGE_M of the edge with the higher terrace just past the point, away from the edge. Only there would a deck
     *  stand in the air (the walk's flags past the upper terrace's wall); in front of a higher wall it stays. */
    const sliver = (x: number, z: number) => {
      for (let i = 0; i < n; i++) {
        if (!bare[i]) continue;
        const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % n];
        const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz;
        if (L2 < 0.0025) continue;
        const f = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / L2));
        const cx = x0 + f * dx, cz = z0 + f * dz, d = Math.hypot(x - cx, z - cz);
        if (d >= BARE_EDGE_M) continue;
        // away from the edge: from its nearest point through this one (the edge's inward normal on it)
        const L = Math.sqrt(L2);
        const ux = d > 0.02 ? (x - cx) / d : (dz / L) * outSign, uz = d > 0.02 ? (z - cz) / d : (-dx / L) * outSign;
        for (const s of [0.15, 0.4, 0.7, 1.0]) if (s + d <= BARE_EDGE_M + 0.35 && underHigher(x + ux * s, z + uz * s)) return true;
      }
      return false;
    };
    return { higher, underHigher, outSign, leftToHigher, bare, nearBare, sliver };
  });
  plan.terraces.forEach((t, tk) => {
    const poly = t.poly as number[][];
    const level = t.level;
    const { higher, underHigher, outSign, leftToHigher, nearBare, sliver } = tinfo[tk];
    const n = poly.length;
    /** under a higher terrace's deck as drawn: in its outline and not in the strip it leaves past its own edge (there
     *  this terrace's deck goes on to the higher wall's foot, where round three left a sawtooth gap of rock) */
    const covered = (x: number, z: number) => higher.some((k) => inside(polys[k], x, z) && !tinfo[k].sliver(x, z));
    // the deck: the polygon, triangulated (the car park in two: its asphalt west of CAR_PARK_ASPHALT_TO_X, flags east)
    const decks: [number[][], string][] = t.paving === 'asphalt'
      ? [[clipX(poly, CAR_PARK_ASPHALT_TO_X, true), 'asphalt'], [clipX(poly, CAR_PARK_ASPHALT_TO_X, false), 'flags']]
      : [[poly, t.paving === 'gravel' ? 'gravel' : 'flags']];
    for (const [dp, paving] of decks) {
      if (dp.length < 3) continue;
      const tris = THREE.ShapeUtils.triangulateShape(dp.map(([x, z]) => new THREE.Vector2(x, z)), []);
      const deck = bucket(paving);
      // keep the deck's triangles that are not under a higher terrace (they would only be hidden in it). A triangle
      // that is partly under one is cut in four until its pieces are under 0.6 m or wholly in or out (night of
      // November 6-7, E14: the polygon's long slivers were kept or dropped whole by their centroid, and a dropped one
      // left a hole in the south-east garden's gravel two metres deep, under the stair's foot; ?deckcut=old as before).
      // And no deck within a metre of the terrace's own edges left to a higher terrace's wall: there, between two
      // terraces' outlines drawn a metre apart, it stood in the air with no wall under it (a grey blade across the
      // upper terrace's wall, a strip of paving past the walk's wall, a shelf on the west wall over the sea;
      // ?deckcut=strip the pit filled without this, as it came first).
      const keep = (pa: number[], pb: number[], pc: number[], depth: number, out: (x: number, z: number) => boolean, back: boolean) => {
        const mx = (pa[0] + pb[0] + pc[0]) / 3, mz = (pa[1] + pb[1] + pc[1]) / 3;
        const inC = out(mx, mz);
        const straddles = !DECK_CUT_OLD
          && (out(pa[0], pa[1]) !== inC || out(pb[0], pb[1]) !== inC || out(pc[0], pc[1]) !== inC
            || out((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2) !== inC || out((pb[0] + pc[0]) / 2, (pb[1] + pc[1]) / 2) !== inC
            || out((pc[0] + pa[0]) / 2, (pc[1] + pa[1]) / 2) !== inC
            || (!inC && out === backOutPlants && touchesBed(pa, pb, pc))
            || (out === outRim && crossesRing(pa, pb, pc)));
        // (a piece across a bed's kerb line is cut finer, to 0.14 m, and kept or dropped by its middle: the kerb covers
        // the edge it leaves)
        const fine = out === outRim && crossesRing(pa, pb, pc);
        const big = depth < (fine ? 11 : 7) && Math.max(Math.hypot(pb[0] - pa[0], pb[1] - pa[1]), Math.hypot(pc[0] - pb[0], pc[1] - pb[1]), Math.hypot(pa[0] - pc[0], pa[1] - pc[1])) > (fine ? 0.14 : 0.6);
        // (a piece still across the higher terrace's edge at the smallest size is kept: it runs under that terrace's
        // wall, out of sight, where a dropped one left a notch of ground beside the wall)
        if (straddles && big) {
          const ab = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2], bc = [(pb[0] + pc[0]) / 2, (pb[1] + pc[1]) / 2], ca = [(pc[0] + pa[0]) / 2, (pc[1] + pa[1]) / 2];
          keep(pa, ab, ca, depth + 1, out, back);
          keep(ab, pb, bc, depth + 1, out, back);
          keep(ca, bc, pc, depth + 1, out, back);
          keep(ab, bc, ca, depth + 1, out, back);
          return;
        }
        if (inC && (!straddles || fine)) return;
        const A: V3 = [pa[0], level, pa[1]], Bv: V3 = [pb[0], level, pb[1]], C: V3 = [pc[0], level, pc[1]];
        (DECK_DEBUG && back ? bucket('debugDeck') : deck).triOut(A, Bv, C, [pa[0], pa[1]], [pb[0], pb[1]], [pc[0], pc[1]], [0, 1, 0]);
        if (paving !== 'gravel') pave(pa, pb, pc);
      };
      const backOut = DECK_CUT_BAND
        ? (x: number, z: number) => underHigher(x, z) || nearBare(x, z)
        : (x: number, z: number) => covered(x, z) || sliver(x, z);
      // (round four: a bed only round a crown whose ground is at the deck, give or take; one metres down stood on the
      // slope under where the terrace was built, and a bed there was a pit of rock: the hole under the balcony's corner)
      const beds = DECK_CUT_BAND ? crowns : crowns.filter((c) => !((c[3] ?? NaN) < level - BED_DEEP_M));
      if (DECK_DEBUG) {
        const inDeck = (cs: typeof crowns) => cs.filter(([x, z]) => inside(dp, x, z) && !underHigher(x, z)).length;
        ((globalThis as any).__deckBeds ??= []).push(`${t.name} ${paving}: crowns ${inDeck(crowns)}, beds ${inDeck(beds)}`);
      }
      // (and what it dropped stays out round the survey's plants: their ground is a bed in the paving, as on the 2024
      // orthophoto, where main's holes showed them; within three quarters of a crown's radius, under its leaves)
      const bed = (r: number) => 0.75 * r + 0.15;
      const nearCrown = (x: number, z: number) => beds.some(([cx, cz, r]) => (x - cx) ** 2 + (z - cz) ** 2 < bed(r) ** 2);
      /** a bed's circle touches the triangle (its samples can miss a small one) */
      const touchesBed = (pa: number[], pb: number[], pc: number[]) => beds.some((cr) => touchesOne(cr, pa, pb, pc));
      /** one crown's bed circle touches the triangle */
      function touchesOne([cx, cz, r]: readonly [number, number, number, number?], pa: number[], pb: number[], pc: number[]) {
        const rr = bed(r);
        const sd = (ax: number, az: number, bx: number, bz: number) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
        const s0 = sd(pa[0], pa[1], pb[0], pb[1]), s1 = sd(pb[0], pb[1], pc[0], pc[1]), s2 = sd(pc[0], pc[1], pa[0], pa[1]);
        if ((s0 >= 0 && s1 >= 0 && s2 >= 0) || (s0 <= 0 && s1 <= 0 && s2 <= 0)) return true;
        const seg = (a: number[], b: number[]) => {
          const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
          const f = Math.max(0, Math.min(1, ((cx - a[0]) * dx + (cz - a[1]) * dz) / L2));
          return Math.hypot(cx - a[0] - f * dx, cz - a[1] - f * dz);
        };
        return Math.min(seg(pa, pb), seg(pb, pc), seg(pc, pa)) < rr;
      }
      const backOutPlants = (x: number, z: number) => backOut(x, z) || nearCrown(x, z);
      // (round four, the proxy's realism note "the tree and bush rise straight out of the tiles": a bed is the whole
      // circle round a crown whose bed reached into what the old cut dropped, in whichever triangle, edged with a
      // stone kerb and with soil in it; ?bedrim=0 as round four)
      const rims = !BED_RIM_OLD && !DECK_CUT_BAND && !DECK_CUT_OLD && !DECK_CUT_STRIP && !DECK_PAVE_PLANTS && !DECK_BAND_KEPT;
      const inTri = (pa: number[], pb: number[], pc: number[], x: number, z: number) => {
        const sd = (ax: number, az: number, bx: number, bz: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
        const s0 = sd(pa[0], pa[1], pb[0], pb[1]), s1 = sd(pb[0], pb[1], pc[0], pc[1]), s2 = sd(pc[0], pc[1], pa[0], pa[1]);
        return (s0 >= 0 && s1 >= 0 && s2 >= 0) || (s0 <= 0 && s1 <= 0 && s2 <= 0);
      };
      // (a crown in the deck, not under a higher one, whose bed reaches into what the old cut dropped: round three's bed
      // was the part of the circle in those triangles)
      const bedsHere = !rims ? [] : beds.filter((cr) => {
        if (!inside(dp, cr[0], cr[1]) || backOut(cr[0], cr[1])) return false;
        return tris.some(([a, b, c]) => {
          const pa = dp[a], pb = dp[b], pc = dp[c];
          return underHigher((pa[0] + pb[0] + pc[0]) / 3, (pa[1] + pb[1] + pc[1]) / 3) && touchesOne(cr, pa, pb, pc);
        });
      });
      const inRim = (x: number, z: number) => bedsHere.some(([cx, cz, r]) => (x - cx) ** 2 + (z - cz) ** 2 < bed(r) ** 2);
      const outRim = (x: number, z: number) => backOut(x, z) || inRim(x, z);
      /** a bed's kerb line runs through the triangle */
      const crossesRing = (pa: number[], pb: number[], pc: number[]) => bedsHere.some(([cx, cz, r]) => {
        const rr = bed(r);
        const far = Math.max(Math.hypot(pa[0] - cx, pa[1] - cz), Math.hypot(pb[0] - cx, pb[1] - cz), Math.hypot(pc[0] - cx, pc[1] - cz));
        if (far < rr) return false;
        if (inTri(pa, pb, pc, cx, cz)) return true;
        const seg = (a: number[], b: number[]) => {
          const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
          const f = Math.max(0, Math.min(1, ((cx - a[0]) * dx + (cz - a[1]) * dz) / L2));
          return Math.hypot(cx - a[0] - f * dx, cz - a[1] - f * dz);
        };
        return Math.min(seg(pa, pb), seg(pb, pc), seg(pc, pa)) < rr;
      });
      for (const [a, b, c] of tris) {
        const pa = dp[a], pb = dp[b], pc = dp[c];
        const dropped = underHigher((pa[0] + pb[0] + pc[0]) / 3, (pa[1] + pb[1] + pc[1]) / 3);
        keep(pa, pb, pc, 0, rims ? outRim : DECK_CUT_OLD || DECK_CUT_STRIP || (!dropped && DECK_BAND_KEPT) ? underHigher : dropped && !DECK_PAVE_PLANTS ? backOutPlants : backOut, dropped);
      }
      // each bed's kerb, stones 0.18 m wide standing 0.1 m over the deck, in lengths of about 0.22 m round the circle where
      // the deck is (not under a higher terrace, not inside another bed), and its soil 3 cm under the deck
      for (const [cx, cz, r] of bedsHere) {
        const rr = bed(r), N = Math.max(14, Math.ceil((2 * Math.PI * rr) / 0.22));
        const ring: [number, number][] = [];
        for (let k = 0; k <= N; k++) ring.push([cx + rr * Math.cos((k / N) * 2 * Math.PI), cz + rr * Math.sin((k / N) * 2 * Math.PI)]);
        for (let k = 0; k < N; k++) {
          const [x0, z0] = ring[k], [x1, z1] = ring[k + 1];
          const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
          if (backOut(mx, mz) || !inside(dp, mx, mz)) continue;
          if (bedsHere.some(([ox, oz, or]) => (ox !== cx || oz !== cz) && (mx - ox) ** 2 + (mz - oz) ** 2 < bed(or) ** 2)) continue;
          const len = Math.hypot(x1 - x0, z1 - z0) + 0.025;
          box(bucket('stone'), frameAt(mx, mz, (Math.atan2(z1 - z0, x1 - x0) * 180) / Math.PI), -len / 2, len / 2, level - 0.05, level + 0.1, -0.09, 0.09);
          const s0: V3 = [cx, level - 0.03, cz], s1: V3 = [cx + (x0 - cx) * 0.93, level - 0.03, cz + (z0 - cz) * 0.93], s2: V3 = [cx + (x1 - cx) * 0.93, level - 0.03, cz + (z1 - cz) * 0.93];
          bucket('soil').triOut(s0, s1, s2, [s0[0], s0[2]], [s1[0], s1[2]], [s2[0], s2[2]], [0, 1, 0]);
        }
      }
      for (const [cx, cz, r] of bedsHere) kerbedBeds.push([cx, cz, r]);
      if (DECK_DEBUG && rims) ((globalThis as any).__deckBeds ??= []).push(`${t.name} ${paving}: kerbed beds ${bedsHere.length}`);
    }
    // the walls and what stands on them, edge by edge
    t.edges.forEach((e, i) => {
      const [ex0, ez0] = poly[i], [ex1, ez1] = poly[(i + 1) % n];
      const L = Math.hypot(ex1 - ex0, ez1 - ez0);
      if (L < 0.05) return;
      // outward normal: for a polygon anticlockwise in (x, z) seen from above (area < 0 in this frame, where z is x
      // turned clockwise) the outside is on the right of travel
      const rx = -(ez1 - ez0) / L, rz = (ex1 - ex0) / L;
      const ox = rx * outSign, oz = rz * outSign;
      if (leftToHigher(i)) return;
      const wall = e.drop > 0.5;
      // (night of November 6-7, E11's collision check: capped at 4.5 m the walls over the sea cliff stood with their feet
      // 5 to 7.6 m over the rock, a gap under each seen from the sea and from the walk; now down to the ground the plan
      // measured, to 12 m. ?wallfoot=old as before)
      let depth = wall ? Math.min(e.drop + 0.5, WALL_FOOT_OLD ? 4.5 : 12) : 0.8;
      // (and at least 0.3 m under the lowest deck of a lower terrace just outside it: the plan measured some drops to the
      // survey's ground, over the deck seated below, and the upper terrace's balcony wall stood 0.11 m over the walk's
      // flags, a slot under it to the rock six metres down inside the terrace; E14 round four, ?wallfoot=plan as round
      // three)
      if (!WALL_FOOT_OLD && !WALL_FOOT_PLAN) {
        let lowest = Infinity;
        for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) {
          const sx = ex0 + (ex1 - ex0) * f + ox * 0.35, sz = ez0 + (ez1 - ez0) * f + oz * 0.35;
          let top = -Infinity;
          plan.terraces.forEach((u, k) => { if (u.level < level - 0.05 && u.level > top && inside(polys[k], sx, sz)) top = u.level; });
          if (top > -Infinity) lowest = Math.min(lowest, top);
        }
        if (lowest < Infinity) depth = Math.min(12, Math.max(depth, level - lowest + 0.3));
      }
      const cliff = e.drop > 6;
      // a pier where the wall turns
      const [px, pz] = poly[(i + n - 1) % n];
      const turn = Math.abs(Math.atan2((ex0 - px) * (ez1 - ez0) - (ez0 - pz) * (ex1 - ex0), (ex0 - px) * (ex1 - ex0) + (ez0 - pz) * (ez1 - ez0)));
      // the wall stands on what the road leaves of the edge (none where it runs across: the road is the way in)
      for (const [u0, u1] of uncrossed(open[t.name] ?? [], i)) {
        const x0 = ex0 + (ex1 - ex0) * u0, z0 = ez0 + (ez1 - ez0) * u0, x1 = ex0 + (ex1 - ex0) * u1, z1 = ez0 + (ez1 - ez0) * u1;
        const l = L * (u1 - u0);
        if (l < 1 && l < L) continue;                      // (no stub of wall left beside the road)
        wallAlong(bucket('rubble'), [[x0, z0, level - depth, level - 0.02], [x1, z1, level - depth, level - 0.02]], 0.5, outSign > 0);
        if (!wall || e.capAbove < 0.55 || l < 0.8) continue;
        if (t.cap === 'balustrade' && !cliff) balustrade(x0, z0, x1, z1, level, ox, oz, outSign > 0, u0 === 0 && turn > 0.45);
        else parapet(x0, z0, x1, z1, level, ox, oz, outSign > 0);
      }
    });
  });

  later.forEach((f) => f());

  // --- the stairs between the terraces (OpenStreetMap's steps at the 50 cm terrain's levels): steps of about 17 cm
  // on a solid flight, a stone stringer each side
  for (const sw of (plan as any).stairs ?? []) {
    const [ax0, az0, ay0] = sw.from as number[], [ax1, az1, ay1] = sw.to as number[];
    const lowFirst = ay0 <= ay1;
    const [lx, lz, ly] = lowFirst ? [ax0, az0, ay0] : [ax1, az1, ay1];
    const [hx, hz, hy] = lowFirst ? [ax1, az1, ay1] : [ax0, az0, ay0];
    const run = Math.hypot(hx - lx, hz - lz);
    if (run < 0.5) continue;
    const S = frameAt(lx, lz, (Math.atan2(hz - lz, hx - lx) * 180) / Math.PI);   // x up the flight
    const steps = Math.max(2, Math.round((hy - ly) / 0.17));
    const tread = run / steps, rise = (hy - ly) / steps, w2 = (sw.width ?? 2.2) / 2;
    for (let k = 0; k < steps; k++) {
      // (the top step's 0.3 m past the flight lay in the upper deck's own plane and flickered against it, E11's check:
      // now a centimetre under it; ?stairtop=old as before)
      const top = k === steps - 1 && !STAIR_TOP_OLD ? 0.01 : 0;
      box(bucket('stone'), S, k * tread, run + 0.3, ly - 0.6, ly + (k + 1) * rise - top, -w2, w2, k === 0 ? '' : '-x');
    }
    for (const side of [-1, 1]) {
      const zz = side * (w2 + 0.12);
      const p0 = S(-0.2, 0, zz), p1 = S(run + 0.3, 0, zz);
      wallAlong(bucket('stone'), [[p0[0], p0[2], ly - 0.6, ly + 0.3], [p1[0], p1[2], hy - 0.6, hy + 0.3]], 0.2, side > 0);
    }
  }

  // --- the road's retaining walls below the complex, with their parapets (OpenStreetMap's lines, the 50 cm
  // terrain's road and foot)
  for (const w of plan.roadWalls) {
    const pts = w.pts as number[][];
    if (pts.length < 2) continue;
    const faceRight = w.roadOn === 'left';               // the face is on the side away from the road
    wallAlong(bucket('rubble'), pts.map(([x, z, top, foot]) => [x, z, Math.min(foot, top - 0.6) - 0.4, top + 0.75] as [number, number, number, number]), 0.5, faceRight);
    wallAlong(bucket('stone'), pts.map(([x, z, top]) => [x, z, top + 0.75, top + 0.85] as [number, number, number, number]), 0.56, faceRight);
  }

  // --- meshes
  for (const [k, b] of Object.entries(B)) {
    if (!b.p.length) continue;
    const mesh = new THREE.Mesh(b.geometry(), mats[k]);
    mesh.name = `lighthouse ${k}`;
    mesh.position.y = -GY;
    mesh.castShadow = k !== 'glass' && k !== 'door';
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  if (balusters.length) {
    // a turned baluster, 0.66 m: foot, belly, neck, cap (six sides: under a few pixels from anywhere but close by)
    const prof: THREE.Vector2[] = [[0.065, 0], [0.045, 0.09], [0.07, 0.25], [0.04, 0.5], [0.065, 0.6], [0.065, 0.66]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const geo = new THREE.LatheGeometry(prof, 6);
    const inst = new THREE.InstancedMesh(geo, mats.stone, balusters.length);
    balusters.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.position.y = -GY;
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.name = 'lighthouse balusters';
    g.add(inst);
  }
  return Object.assign(g, { lamp, doorGlow, exposed, pavedAt, beds: kerbedBeds, lampHeight: LIGHTHOUSE.lampHeight, light: FORMENTOR_LIGHT, lampLocal: LIGHTHOUSE.lampLocal.clone() });
}

/**
 * The light in the air, for the seam (arrival.ts drives it): the optic's four beams, 59.4 degrees apart (3.3 s of a
 * 20 s turn, which is what makes Fl(4) 20 s out of one lamp), as soft shafts, and the lantern's flare for the eye a
 * beam points at. World space: add it to the island's world, not to the lighthouse's group. Additive, reads depth,
 * writes none. `angle` is the first beam's heading (radians from +x towards +z), `power` the shafts'
 * brightness, `flare` the flare's (the caller works out when a beam is on the eye).
 */
export function createBeam(lamp: THREE.Vector3) {
  const U = { angle: uniform(0), power: uniform(0), flare: uniform(0), lamp: uniform(lamp.clone()) };
  const g = new THREE.Group();
  g.name = 'lighthouse beam';

  // four ribbons, each turned about its own axis to face the eye; their vertices are placed in the vertex stage
  const BEAMS = 4, SEG = 28, REACH = 1500, SPACING = (3.3 / FORMENTOR_LIGHT.period) * Math.PI * 2;
  const along: number[] = [], idx: number[] = [], pos: number[] = [];
  for (let b = 0; b < BEAMS; b++) {
    for (let i = 0; i <= SEG; i++) {
      const r = 1.2 + REACH * Math.pow(i / SEG, 2.2);
      for (const side of [-1, 1]) { along.push(b * SPACING, r, side); pos.push(0, 0, 0); }
      if (i < SEG) {
        const k = (b * (SEG + 1) + i) * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('beam', new THREE.Float32BufferAttribute(along, 3));
  geo.setIndex(idx);
  const shaft = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const B = attribute('beam', 'vec3');
  const theta = U.angle.add(B.x);
  const axis = vec3(cos(theta), float(-0.012), sin(theta)).normalize(); // trimmed a hair under level, to the sea horizon
  const centre = U.lamp.add(axis.mul(B.y));
  const toEye = cameraPosition.sub(centre);
  const across = cross(axis, toEye).normalize();
  const half = float(0.9).add(B.y.mul(0.03)); // the beam is about 3.6 degrees wide (a 0.2 s flash of an 18 degree a second turn)
  shaft.positionNode = centre.add(across.mul(half).mul(B.z));
  const s = varying(B.z);
  const r = varying(B.y);
  const eye = varying(toEye.normalize());
  const near = varying(smoothstep(40.0, 280.0, toEye.length())); // a shaft that passes over the eye is not a wall of light
  const ax = varying(axis);
  // seen from the side a shaft is thin air; towards the eye it is a long column of lit air (and scatters forward)
  const cosE = dot(ax, eye.normalize());
  const sinE = max(float(1).sub(cosE.mul(cosE)), 0).sqrt();
  const g1 = 0.25;
  const forward = float(1 - g1 * g1).div(float(1 + g1 * g1).sub(cosE.mul(2 * g1)).pow(1.5));
  const column = float(1).div(max(sinE, 0.45)).mul(smoothstep(0.03, 0.2, sinE)); // end-on the ribbon is nothing: the flare is the light
  const profile = exp(s.mul(s).mul(-3.5)).mul(float(1).sub(s.mul(s)).pow(2));
  const reach = exp(r.mul(-1 / 380)).mul(smoothstep(0.0, 9.0, r)).mul(smoothstep(REACH, REACH * 0.55, r));
  shaft.colorNode = vec3(1.0, 0.9, 0.72).mul(U.power).mul(profile).mul(reach).mul(forward).mul(column).mul(near);
  const shafts = new THREE.Mesh(geo, shaft);
  shafts.frustumCulled = false;
  g.add(shafts);

  // the flare: a card facing the eye, a little in front of the lantern (so the gallery and the cupola do not cut it;
  // the ground between still hides it), of constant size in the eye's angle
  const glare = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const out = cameraPosition.sub(U.lamp);
  const far = out.length();
  const at = U.lamp.add(out.div(far).mul(6));
  const right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz;
  const up = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz;
  glare.positionNode = at.add(right.mul(positionLocal.x).add(up.mul(positionLocal.y)).mul(far.mul(0.085)));
  const d = uv().sub(0.5).length().mul(2);
  const core = exp(d.mul(d).mul(-1 / (0.045 * 0.045))).mul(6);
  const bloom = exp(d.mul(d).mul(-1 / (0.16 * 0.16))).mul(0.9);
  const halo = float(0.16).div(d.div(0.11).pow(2).add(1));
  glare.colorNode = vec3(1.0, 0.92, 0.76).mul(core.add(bloom).add(halo)).mul(smoothstep(1.0, 0.45, d)).mul(U.flare);
  if (LAMP2) glare.colorNode = starNode(U.flare); // the lamp a star, as in his frame
  const card = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glare);
  card.frustumCulled = false;
  g.add(card);

  /** How much of the light is on an eye at `eye`, 0..1: a beam's passage is a flash of about 0.2 s. */
  const onEye = (eyePos: THREE.Vector3, angle: number) => {
    const to = Math.atan2(eyePos.z - lamp.z, eyePos.x - lamp.x);
    let sum = 0;
    for (let b = 0; b < BEAMS; b++) {
      let dlt = (angle + b * SPACING - to) % (Math.PI * 2);
      if (dlt > Math.PI) dlt -= Math.PI * 2;
      if (dlt < -Math.PI) dlt += Math.PI * 2;
      sum += Math.exp(-((dlt / 0.0377) ** 2)); // 3.6 degrees across at half its height
    }
    return Math.min(1, sum);
  };
  /** Radians a second: one turn in the light's period. */
  const turn = (Math.PI * 2) / FORMENTOR_LIGHT.period;
  return Object.assign(g, { beamUniforms: U, onEye, turn, shafts });
}
