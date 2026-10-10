// The ferry "Hallstatt" under way (round six's touches; Jack, review 3b, 9 October 2026, asked for the ferry, common in his photographs, and its wake). Its form is the one built from his stack photograph (heroes.ts until round six: 20 m,
// a white hull with red lines, the saloon glazed all round, the open upper deck under an awning, the wheelhouse
// forward, mast and flag), now its own mesh with the town's material (lit by the island's own light, the light's
// arrival raster at wherever it is), drawn in the lake's mirror as everything in the world is.
//
// The crossing is the real one: Hallstatt Markt to Hallstatt Bahnhof on the east shore and back, the course from
// OpenStreetMap (ways 649567857 and 899201205, "Hallstatt Markt - Hallstatt Bahnhof", operator Schifffahrt Hallstatt,
// duration 00:10; the terminals nodes 257093757 and 2532073900; fetched 10 October 2026 through Overpass, ODbL), put
// in the island's map by pipeline/island_high_places.py's ll_to_xy: the Markt landing at 43, 100 m east and north
// of the origin, the Bahnhof's at 878, 552, the outbound lane south of the return by about 40 m as the ways have it.
// The Bahnhof lies on the slab (z 1,078 of the near edge's 1,200), so the ferry never leaves through the cut: it
// berths there, alongside the west-facing shore, bow north, as the outbound way's last bend comes in.
// Speed: the timetable gives 10 minutes a crossing, berthing included, for 970 m; a lake ferry of this size makes
// 10 to 15 km/h. Here 3.2 m/s (11.5 km/h) on the straight, reached and shed over RAMP seconds by a smoothstep in
// speed (no step in the acceleration), so a leg takes about 5 minutes 40.
// The timetable is compressed: the real ferry meets the trains, about once an hour; a visitor stays a few minutes.
// So the ferry lies DWELL_MARKT at the Markt and DWELL_BAHNHOF at the Bahnhof, one round in about 13 minutes, and
// its clock starts START seconds before a departure: it pulls off the Markt 15 s after the island opens and is at
// full speed by the first minute. Everything is a function of the ferry's clock (island time plus an offset), so a
// held clock holds the ferry.
// Its motion: the heading follows the course, eased from the berth's over the first and last BLEND metres (the
// ferry walks off the quay sideways while it turns, as a twin-screw ferry does), heels outward in a turn (a
// displacement hull: HEEL radians per m/s per rad/s), trims a little bow up at speed. The flag at the stern streams
// down the apparent wind (the island's 1 m/s from 160 degrees less the ferry's own way) and flutters.
// The wake is the engine's (ctx.water.push, one piece of the hull's path a frame), only where the still water is
// deeper than DEEP metres within REACH of the hull (the ripple layer, not the solver) and only while the ferry is in
// or near the window, so the layer sleeps at the quays and off screen. See the report: on this slab the push
// cannot make a boat's Kelvin wake (its ripple cells are the solver's 6.25 m and its splashes the pointer's).
// Enter: the descent eases the ferry's clock to its berth over the first ARRIVE_BY of the flight, as def.ts eases
// the morning's light to the stack's minute (the island runs to the photograph's moment), and holds it there; on
// the ascend the clock runs on from where it was held.
// ?ferry=off leaves it out; ?ferry=still lays it at its berth as on main; ?ferryt=<s> starts its clock at s.
import * as THREE from 'three/webgpu';
import { float, positionLocal, sin, vec3 } from 'three/tsl';
import type { IslandContext } from '../types';
import type { Cut } from './cut';
import type { Env } from './light';
import { Site } from './heroes';
import { Build, townMaterial } from './town-material';

/** The berth under the Evangelical church (the survey's moored hull: its centre in the map and its bearing). */
const BERTH = { at: [25.9, 116.3] as [number, number], bearing: 153 };
/** The berth at the Bahnhof: alongside the west-facing shore by the landing (heights: 2 to 4 m of water). */
const BAHNHOF = { at: [864, 554] as [number, number], bearing: 5 };
/** The two lanes between them (map metres), from OSM's two ways; the berths at the ends. */
const OUT: [number, number][] = [BERTH.at, [70, 110], [840, 505], [860, 530], BAHNHOF.at];
const BACK: [number, number][] = [BAHNHOF.at, [838, 568], [62, 134], BERTH.at];
/** Fillet radius at each bend of a lane, metres. */
const BEND = 35;
const CRUISE = 3.2;
const RAMP = 40;
const BLEND = 30;
const DWELL_MARKT = 60;
const DWELL_BAHNHOF = 40;
const START = DWELL_MARKT - 15;
const HEEL = 0.3;
const TRIM = THREE.MathUtils.degToRad(0.5);
const DEEP = 4;
const REACH = 90;
const ARRIVE_BY = 0.75;
/** The ripple layer's splash height at cruise, metres (the push's speed argument is scaled to give it). */
const WAKE_HEIGHT = 0.15;

const col = (hex: number) => new THREE.Color(hex);

/** The ferry's form in its own frame: metres, the bow along +x, starboard +z, the waterline at y 0. The flag's
 *  stripes go to `flag`, about the staff at x = -10. (heroes.ts's ferry, as it was, built at a bearing of 90.) */
function buildFerry(s: Site, flag: Site) {
  // (the saloon's panes are pale in his frame: they give back the bright lake; the wheelhouse's are dark)
  const white = col(0xf2f2ee), offWhite = col(0xdfe2e0), glass = col(0x1f2f3a), pane = col(0x7f969b), red = col(0xb5332a), deck = col(0xc9cdcb);
  const c: [number, number] = [0, 0];
  const b = 90;
  const rad = THREE.MathUtils.degToRad(b);
  const a = [Math.sin(rad), Math.cos(rad)], n = [Math.cos(rad), -Math.sin(rad)];
  const at = (along: number, across = 0): [number, number] => [c[0] + a[0] * along + n[0] * across, c[1] + a[1] * along + n[1] * across];
  const PLAIN = 6;
  const rect = (cx: number, cy: number, bearing: number, hl: number, hw: number): [number, number][] => {
    const bb = THREE.MathUtils.degToRad(bearing);
    const u = [Math.sin(bb), Math.cos(bb)], v = [Math.cos(bb), -Math.sin(bb)];
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [cx + u[0] * hl * p + v[0] * hw * q, cy + u[1] * hl * p + v[1] * hw * q] as [number, number]);
  };
  const box = (along: number, across: number, hl: number, hw: number, y0: number, y1: number, k: THREE.Color, lid = k) => {
    const r = rect(...at(along, across), b, hl, hw);
    s.prism(r, y0, y1, PLAIN, k);
    s.face(r.map(([e, nn]) => [e, nn, y1] as [number, number, number]), PLAIN, lid, [...at(along, across), y0]);
    s.face(r.map(([e, nn]) => [e, nn, y0] as [number, number, number]), PLAIN, k, [...at(along, across), y1]);
  };
  const hull = (y0: number, y1: number, k: THREE.Color, grow: number, lid?: THREE.Color) => {
    const ring: [number, number][] = [
      at(-10, -2.45 - grow), at(4.6, -2.6 - grow), at(7.6, -1.9 - grow), at(9.4, -0.9 - grow * 0.5), at(10.2 + grow, 0),
      at(9.4, 0.9 + grow * 0.5), at(7.6, 1.9 + grow), at(4.6, 2.6 + grow), at(-10, 2.45 + grow),
    ];
    s.prism(ring, y0, y1, PLAIN, k);
    if (lid) s.face(ring.map(([e, nn]) => [e, nn, y1] as [number, number, number]), PLAIN, lid, [c[0], c[1], y0]);
  };
  hull(-0.4, 0.2, red, 0.0);
  hull(0.2, 1.42, white, 0.02);
  hull(1.42, 1.52, red, 0.05);
  hull(1.52, 1.62, white, 0.03, deck);
  const S0 = -7.4, S1 = 5.2, SW = 2.3;
  box((S0 + S1) / 2, 0, (S1 - S0) / 2, SW, 1.62, 3.5, white);
  const bays = 10, bay = (S1 - S0 - 0.5) / bays;
  for (let i = 0; i < bays; i++) box(S0 + 0.25 + bay * (i + 0.5), 0, bay / 2 - 0.06, SW + 0.03, 1.98, 3.24, pane);
  for (const off of [-1.15, 0, 1.15]) box(S1, off, 0.03, 0.5, 1.98, 3.24, pane);
  box(-1.75, 0, 7.6, 2.62, 3.5, 3.6, white, deck);
  const rail = (a0: number, a1: number, across: number) => {
    for (const y of [4.02, 4.52]) box((a0 + a1) / 2, across, (a1 - a0) / 2, 0.02, y, y + 0.04, white);
    for (let x = a0; x <= a1 + 1e-3; x += 1.1) box(x, across, 0.02, 0.02, 3.6, 4.56, white);
  };
  rail(-9.3, 2.2, -2.56);
  rail(-9.3, 2.2, 2.56);
  for (const y of [4.02, 4.52]) box(-9.3, 0, 0.02, 2.56, y, y + 0.04, white);
  box(3.7, 0, 1.5, 1.55, 3.6, 5.5, white);
  for (const x of [2.75, 3.7, 4.65]) box(x, 0, 0.4, 1.58, 4.35, 5.2, glass);
  for (const off of [-0.95, 0, 0.95]) box(5.2, off, 0.03, 0.42, 4.35, 5.2, glass);
  box(3.7, 0, 1.85, 1.85, 5.5, 5.6, white);
  box(-3.6, 0, 5.4, 2.5, 5.42, 5.5, offWhite);
  for (const x of [-8.8, -6.2, -3.6, -1.0, 1.6]) for (const off of [-2.42, 2.42]) box(x, off, 0.03, 0.03, 3.6, 5.42, white);
  box(3.2, 0, 0.04, 0.04, 5.6, 7.9, white);
  box(3.2, 0, 0.03, 0.7, 6.7, 6.76, white);
  for (const off of [-2.3, 2.3]) box(-8.7, off, 1.25, 0.02, 2.5, 2.54, white);
  box(-9.95, 0, 0.02, 2.3, 2.5, 2.54, white);
  for (const x of [-9.95, -8.7, -7.5]) for (const off of [-2.3, 2.3]) box(x, off, 0.02, 0.02, 1.62, 2.54, white);
  box(-10.0, 0, 0.03, 0.03, 1.62, 4.3, white);
  // the flag (red, white, red), about the staff: its own mesh, so it can stream and flutter
  const stripe = (y0: number, y1: number, k: THREE.Color) => {
    const p0 = at(-10.04), p1 = at(-11.4);
    flag.face([[...p0, y0], [...p1, y0 - 0.3], [...p1, y1 - 0.3], [...p0, y1]], PLAIN, k, [...at(-10.7, 30), y0]);
    flag.face([[...p0, y0], [...p1, y0 - 0.3], [...p1, y1 - 0.3], [...p0, y1]], PLAIN, k, [...at(-10.7, -30), y0]);
  };
  stripe(3.98, 4.26, red); stripe(3.7, 3.98, white); stripe(3.42, 3.7, red);
}

/** A lane as a smooth curve: straight runs joined by circular fillets, sampled every metre (map metres). */
function lane(pts: [number, number][]) {
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, q, r] = [pts[i - 1], pts[i], pts[i + 1]];
    const d0 = [q[0] - p[0], q[1] - p[1]], d1 = [r[0] - q[0], r[1] - q[1]];
    const l0 = Math.hypot(d0[0], d0[1]), l1 = Math.hypot(d1[0], d1[1]);
    const u0 = [d0[0] / l0, d0[1] / l0], u1 = [d1[0] / l1, d1[1] / l1];
    const turn = Math.acos(Math.min(1, Math.max(-1, u0[0] * u1[0] + u0[1] * u1[1])));
    if (turn < 1e-3) { out.push(q); continue; }
    const t = Math.min(BEND * Math.tan(turn / 2), 0.45 * Math.min(l0, l1));
    const R = t / Math.tan(turn / 2);
    const a: [number, number] = [q[0] - u0[0] * t, q[1] - u0[1] * t];
    const side = Math.sign(u0[0] * u1[1] - u0[1] * u1[0]); // which way the bend goes
    const nrm = [-u0[1] * side, u0[0] * side];
    const ctr = [a[0] + nrm[0] * R, a[1] + nrm[1] * R];
    const a0 = Math.atan2(a[1] - ctr[1], a[0] - ctr[0]);
    const steps = Math.max(4, Math.ceil(turn * R));
    for (let k = 0; k <= steps; k++) {
      const ang = a0 + side * turn * (k / steps);
      out.push([ctr[0] + Math.cos(ang) * R, ctr[1] + Math.sin(ang) * R]);
    }
  }
  out.push(pts[pts.length - 1]);
  // resample by arc length, a metre apart
  const cum = [0];
  for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  const L = cum[cum.length - 1];
  const n = Math.ceil(L);
  const e = new Float64Array(n + 1), nn = new Float64Array(n + 1);
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const s = (k / n) * L;
    while (j < out.length - 2 && cum[j + 1] < s) j++;
    const f = (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
    e[k] = out[j][0] + (out[j + 1][0] - out[j][0]) * f;
    nn[k] = out[j][1] + (out[j + 1][1] - out[j][1]) * f;
  }
  return { L, n, e, nn };
}
type Lane = ReturnType<typeof lane>;

const wrapDeg = (d: number) => ((d % 360) + 540) % 360 - 180;
const smooth01 = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

/** Metres along a leg of length L at tau seconds after leaving, and the speed: a smoothstep ramp over RAMP s. */
function along(L: number, T: number, tau: number): [number, number] {
  const ramp = (u: number) => CRUISE * RAMP * (u ** 3 - u ** 4 / 2);
  if (tau <= 0) return [0, 0];
  if (tau >= T) return [L, 0];
  if (tau < RAMP) { const u = tau / RAMP; return [ramp(u), CRUISE * u * u * (3 - 2 * u)]; }
  if (tau > T - RAMP) { const w = (T - tau) / RAMP; return [L - ramp(w), CRUISE * w * w * (3 - 2 * w)]; }
  return [(CRUISE * RAMP) / 2 + CRUISE * (tau - RAMP), CRUISE];
}

export interface FerryState { e: number; n: number; bearing: number; speed: number; leg: number }

export interface Ferry {
  object: THREE.Object3D;
  /** the ferry's clock now (seconds) */
  clock(): number;
  /** where the ferry is at a clock */
  stateAt(T: number): FerryState;
  /** hold the ferry's clock at T (null lets it run on from there) */
  hold(T: number | null): void;
  period: number;
  /** its frame hook: the clock, the descent's ease and the wake */
  mount(ctx: IslandContext): void;
}

export function createFerry(cut: Cut, env: Env, q: URLSearchParams): Ferry | null {
  const mode = q.get('ferry');
  if (mode === 'off') return null;
  const local = { fromMap: (e: number, n: number) => [e, -n] } as unknown as Cut;
  const hullB = new Build(), flagB = new Build();
  buildFerry(new Site(local, hullB), new Site(local, flagB));
  const mat = townMaterial(env);
  const mesh = new THREE.Mesh(hullB.geometry(), mat);
  mesh.name = 'ferry';
  const flagGeo = flagB.geometry();
  flagGeo.translate(10, 0, 0); // the staff at the flag's origin
  const flagMat = townMaterial(env);
  // the flutter: a travelling wave out along the fly, growing from the staff (the stripes lie in the x-y plane)
  const d = positionLocal.x.negate().max(0);
  flagMat.positionNode = vec3(positionLocal.x, positionLocal.y, positionLocal.z.add(d.mul(0.07).mul(sin(d.mul(5.0).sub((env.uTime as any).mul(7.5))))));
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.name = 'ferry flag';
  flag.position.set(-10, 0, 0);
  mesh.add(flag);
  mesh.rotation.order = 'YXZ';

  const legs: Lane[] = [lane(OUT), lane(BACK)];
  const legT = legs.map((l) => l.L / CRUISE + RAMP);
  // the cycle: at the Markt [0, DWELL_MARKT), out, at the Bahnhof, back
  const marks = [0, DWELL_MARKT, DWELL_MARKT + legT[0], DWELL_MARKT + legT[0] + DWELL_BAHNHOF];
  const period = marks[3] + legT[1];
  const berthBearing = [BERTH.bearing, BAHNHOF.bearing];

  /** the course's bearing at metre k of a lane (map: 0 north, 90 east) */
  const laneBearing = (l: Lane, s: number) => {
    const k = Math.min(l.n - 1, Math.max(0, Math.floor(s)));
    return (Math.atan2(l.e[k + 1] - l.e[k], l.nn[k + 1] - l.nn[k]) * 180) / Math.PI;
  };
  const laneAt = (l: Lane, s: number): [number, number] => {
    const x = Math.min(l.n, Math.max(0, s));
    const k = Math.min(l.n - 1, Math.floor(x)), f = x - k;
    return [l.e[k] + (l.e[k + 1] - l.e[k]) * f, l.nn[k] + (l.nn[k + 1] - l.nn[k]) * f];
  };
  const stateAt = (T: number): FerryState => {
    const c = ((T % period) + period) % period;
    if (c < marks[1]) return { e: BERTH.at[0], n: BERTH.at[1], bearing: BERTH.bearing, speed: 0, leg: -1 };
    if (c >= marks[2] && c < marks[3]) return { e: BAHNHOF.at[0], n: BAHNHOF.at[1], bearing: BAHNHOF.bearing, speed: 0, leg: -2 };
    const leg = c < marks[2] ? 0 : 1;
    const l = legs[leg];
    const [s, v] = along(l.L, legT[leg], c - marks[leg === 0 ? 1 : 3]);
    const [e, n] = laneAt(l, s);
    const from = berthBearing[leg], to = berthBearing[1 - leg];
    let b = laneBearing(l, s);
    b = b + wrapDeg(from - b) * (1 - smooth01(s / BLEND));
    b = b + wrapDeg(to - b) * (1 - smooth01((l.L - s) / BLEND));
    return { e, n, bearing: b, speed: v, leg };
  };

  // where the still water is deep enough all round for the push to go to the ripple layer alone (DEEP within REACH)
  const deepAlong = legs.map((l) => {
    const ok = new Uint8Array(l.n + 1);
    for (let k = 0; k <= l.n; k += 4) {
      const [x, z] = cut.fromMap(l.e[k], l.nn[k]);
      let deep = true;
      for (let dx = -REACH; dx <= REACH && deep; dx += 15) for (let dz = -REACH; dz <= REACH && deep; dz += 15) {
        if (dx * dx + dz * dz > REACH * REACH) continue;
        if (cut.heightAt(x + dx, z + dz) > -DEEP) deep = false;
      }
      for (let m = k; m < Math.min(l.n + 1, k + 4); m++) ok[m] = deep ? 1 : 0;
    }
    return ok;
  });

  let offset = q.has('ferryt') ? Number(q.get('ferryt')) : START;
  let held: number | null = null;
  let now = offset;
  const place = (T: number) => {
    const st = stateAt(T);
    const [x, z] = cut.fromMap(st.e, st.n);
    // the yaw rate and the heel from it (finite differences of the clock's own functions)
    const a = stateAt(T - 0.25), b2 = stateAt(T + 0.25);
    const yawRate = THREE.MathUtils.degToRad(wrapDeg(b2.bearing - a.bearing)) / 0.5; // + to starboard
    const accel = (b2.speed - a.speed) / 0.5;
    mesh.position.set(x, 0.015 * Math.sin(T * 1.9) + 0.01 * Math.sin(T * 3.1 + 1), z);
    // local +x onto the bearing's world direction (a turn about y by phi takes +x to (cos phi, -sin phi))
    const [bx, bz] = cut.bearing(st.bearing);
    mesh.rotation.y = Math.atan2(-bz, bx);
    mesh.rotation.x = -HEEL * st.speed * yawRate + 0.004 * Math.sin(T * 1.3);
    mesh.rotation.z = TRIM * (st.speed / CRUISE) ** 2 + 0.02 * accel;
    // the flag down the apparent wind, in the ferry's frame (the island's 1 m/s from 160 degrees)
    const wb = THREE.MathUtils.degToRad(160 + 180), br = THREE.MathUtils.degToRad(st.bearing);
    const ae = Math.sin(wb) * 1 - Math.sin(br) * st.speed, an = Math.cos(wb) * 1 - Math.cos(br) * st.speed;
    const fwd = ae * Math.sin(br) + an * Math.cos(br);
    const stbd = ae * Math.sin(br + Math.PI / 2) + an * Math.cos(br + Math.PI / 2);
    flag.rotation.y = Math.atan2(stbd, -fwd);
    return st;
  };
  if (mode === 'still') {
    place(0);
    mesh.rotation.x = mesh.rotation.z = 0;
    mesh.position.y = 0;
    flag.rotation.y = 0;
  } else place(now);

  const ferry: Ferry = {
    object: mesh,
    clock: () => now,
    stateAt,
    hold(T) {
      if (T === null) { held = null; return; }
      held = T;
    },
    period,
    mount: () => {},
  };
  if (mode === 'still') return ferry;

  ferry.mount = (ctx: IslandContext) => {
    const frustum = new THREE.Frustum();
    const m4 = new THREE.Matrix4();
    const sphere = new THREE.Sphere(new THREE.Vector3(), 250);
    const wakeSigma = Math.max(cut.W / 225, 2 * (ctx.water?.cell ?? 6.25));
    const fullDepth = 0.3 * 1.4 * wakeSigma * 1.6; // the chain's splash at a full push (water/index.ts, ripples.ts)
    const wakeFull = cut.W / 12;
    let prev: [number, number] | null = null;
    let pushes = 0;
    let from: number | null = null;
    let target = 0;
    let lastP = 0;
    let leaving = false;
    /** the clock nearest T at which the ferry lies at the Markt with 10 s or more before it leaves */
    const nearestBerth = (T: number) => {
      const c = ((T % period) + period) % period;
      const base = T - c;
      if (c <= DWELL_MARKT - 10) return T;
      const back = base + DWELL_MARKT - 10, fwd = base + period;
      return T - back <= fwd - T ? back : fwd;
    };
    // for the checks: the clock and the ferry's world place
    (globalThis as any).__ferry = { pushes: () => pushes, clock: () => now, hold: ferry.hold, stateAt, period, world: () => mesh.position.toArray() };
    ctx.onFrame((_dt, t) => {
      const p = ctx.descent;
      if (p < lastP) leaving = true;
      if (p === 0) leaving = false;
      lastP = p;
      let pushing = true;
      if (held !== null) { now = held; offset = held - t; pushing = false; }
      else if (p > 0 && !leaving) {
        if (from === null) { from = t + offset; target = nearestBerth(from); }
        now = from + (target - from) * smooth01(p / ARRIVE_BY);
        offset = now - t;
        pushing = false;
      } else {
        from = null;
        now = t + offset;
      }
      const st = place(now);
      const [x, z] = [mesh.position.x, mesh.position.z];
      const w = ctx.water;
      if (w && pushing && st.leg >= 0 && prev) {
        const l = legs[st.leg];
        // the metre along the lane nearest the ferry: from the leg's clock
        const c = ((now % period) + period) % period;
        const [s] = along(l.L, legT[st.leg], c - marks[st.leg === 0 ? 1 : 3]);
        m4.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(m4);
        sphere.center.set(x, 0, z);
        if (deepAlong[st.leg][Math.round(s)] && frustum.intersectsSphere(sphere) && st.speed > 0.2) {
          const want = WAKE_HEIGHT * (st.speed / CRUISE) ** 2;
          w.push(prev[0], prev[1], x, z, wakeFull * Math.min(1, want / fullDepth));
          pushes++;
        }
      }
      prev = [x, z];
    });
  };
  return ferry;
}
