// High places' ferries (round six's touches; Jack, review 3b, 9 October 2026, asked for the ferry, common in his photographs, and its wake).
//
// Two boats, as his February frames have them (hallstatt-feb-20250224: one ferry under way while another lies at the
// quay under the church). The "Hallstatt" lies still at its berth as his cover shows it, the form built from his stack
// photograph (heroes.ts until round six: 20 m, a white hull with red lines, the saloon glazed all round, the open
// upper deck under an awning, the wheelhouse forward, mast and flag), in its own mesh, laid once. A second ferry runs
// the crossing. Its form is from his frames of the boat under way (feb-20250224-005 and the ones beside it): the same
// hull, the saloon on the main deck with an open deck aft of it, and on the saloon's roof a glazed upper cabin with a
// red edge to its roof, the mast on it, an open roof deck aft behind a rail, the flag at the stern. Both have the
// town's material (lit by the island's own light, the light's arrival raster at wherever they are) and are drawn in
// the lake's mirror as everything in the world is.
//
// The crossing is the real one: Hallstatt Markt to Hallstatt Bahnhof on the east shore and back, the course from
// OpenStreetMap (ways 649567857 and 899201205, "Hallstatt Markt - Hallstatt Bahnhof", operator Schifffahrt Hallstatt,
// duration 00:10; the terminals nodes 257093757 and 2532073900; fetched 10 October 2026 through Overpass, ODbL), put
// in the island's map by pipeline/island_high_places.py's ll_to_xy: the Markt landing at 43, 100 m east and north
// of the origin, the Bahnhof's at 878, 552, the outbound lane south of the return by about 40 m as the ways have it.
// The crossing boat lies at the Markt at the survey's landing node, off the Hallstatt's bow and parallel to it, and
// at the Bahnhof alongside the west-facing shore, bow north, as the outbound way's last bend comes in (the Bahnhof
// is on the slab, z 1,078 of the near edge's 1,200, so it never leaves through the cut).
// Speed: the timetable gives 10 minutes a crossing, berthing included, for 970 m; a lake ferry of this size makes
// 10 to 15 km/h. Here 3.2 m/s (11.5 km/h) on the straight, reached and shed over RAMP seconds by a smoothstep in
// speed (no step in the acceleration), so a leg takes about 5 minutes 40.
// The timetable is compressed: the real ferry meets the trains, about once an hour; a visitor stays a few minutes.
// So it lies DWELL_MARKT at the Markt (short: the Hallstatt has the berth his cover shows) and DWELL_BAHNHOF at the
// Bahnhof, and its clock starts START seconds into the round: the island opens on it 45 s out from the Markt, at
// cruise, its wake behind it. Everything is a function of its clock (island time plus an offset), so a held clock
// holds it; nothing is eased for Enter (the Hallstatt is the cover's ferry, and the crossing boat goes on).
// Its motion: the heading follows the course, eased from the berth's over the first and last BLEND metres (it
// walks off the quay sideways while it turns, as a twin-screw ferry does), heels outward in a turn (a displacement
// hull: HEEL radians per m/s per rad/s), trims a little bow up at speed. The flag at the stern streams down the
// apparent wind (the island's 1 m/s from 160 degrees less the ferry's own way) and flutters.
//
// The wake (WaterLook.slopes, the surface's hook for an island's own slopes): an analytic Kelvin wake laid on the
// boat's recent path. The path is a polyline of N points in uniforms, the bow now and where it was at the last
// N - 1 whole steps of STEP seconds (fixed in the water between steps, so the wake does not shimmy on the bends):
// per point its place, the clock it was there and its speed. Per pixel, the nearest point of that path gives the
// distance across the track y and the time since the bow passed; the distance behind is x = U * age at the speed it
// passed at (so the pattern runs on at the waves' own speed after the boat has stopped). By stationary phase
// (Lighthill 1978, Waves in Fluids, 3.10; Newman 1977, Marine Hydrodynamics, 6.21), with k0 = g / U^2 (transverse
// wavelength 2 pi U^2 / g, 6.6 m at 3.2 m/s), a wave whose crests make tan(theta) = t with the track stands at
// (x, y) where 2 y t^2 - x t + y = 0: two roots inside 8 y^2 < x^2 (the cusp lines at 19.47 degrees), the transverse
// t1 = 2 y / (x + sqrt(x^2 - 8 y^2)) and the divergent t2 = (x + sqrt(x^2 - 8 y^2)) / (4 y), each of phase
// k0 sqrt(1 + t^2) (x - y t) and phase gradient k0 sqrt(1 + t^2) (1, -t) along and across the track. Their
// steepness (SLOPE, the slope's peak by the boat at cruise) falls as (X0 / (X0 + x))^0.6, rises toward the cusp
// lines and is gone a little outside them, fades with age to nothing by AGE[1] and with (U / CRUISE)^2; the
// transverse system is weighted toward the track, the divergent toward the cusps (near the track its waves are
// short and low); a wave shorter than about two pixels fades out (no aliasing). The stern wash: white along the
// track behind the stern, whole for the first metres, then long streaks that wander and break, fixed in the water,
// roughening the mirror where it lies, as feb-20250224-005 shows. SLOPE is set by eye against his frames under way:
// the mirror broken behind the boat into the waves' bands, and no more (the lake's own ripples are 0.003 of rms
// slope). Per frame the bow's point, the clock and the bound are sent (a vec4, a vec3 and a float); the other points
// only at a step; nothing while the clock is held or the wake has faded (the hook then costs one test per lake pixel).
// Its cost: a pixel gets anything of the wake only inside 8 y^2 < 1.3 x^2 of its nearest point, at an age under
// AGE[1], where the boat had way on, and that is a narrow wedge of the bound's circle. So at each step the CPU lays
// the older path in fixed chunks of CHUNK segments, each by its chord, how far its points stray from it and how far
// its wake reaches from it (chordOf, segmentReach); a pixel beyond the reach of the bow's segment and of every chord
// keeps its zero after six distance tests. Inside, the nearest-point search visits only the chunks that can hold
// the nearest (no nearer than their chord less their stray, against the nearest chord plus its stray), in order as
// the plain loop, so the same segment wins; each segment's run and inverse lengths are the CPU's (S). The waves are
// made only where they have height, the stern wash's noise only where the wash is, its dashes only on a streak and
// its burst only in its first 30 m. The wash's four noises are lookups in the island's baked noise tile (light.ts,
// env.n: its four fields, one per size; mipmapped by the pixel's footprint, the derivatives taken before any
// branch) in place of four value noises of sixteen sines of large arguments a pixel: the dashes lie elsewhere,
// at the same sizes and contrast (the same lattice of uniform values, smoothstep between); its cost was the same
// within the noise (10.95 and 10.99 against 10.96 and 11.02 ms at the low view below). Its white goes to the water's
// foam, where the lace (water/lace.ts) is cut from it: under 0.03 it is dropped (eased in to 0.06), since the lace
// costs its whole pattern wherever the amount passes 0.012 and makes next to nothing of that. Drawn the same: with these tests and without them the hook differs by under
// 1e-9 at every pixel of the close view and of the low one below; against the hook before, by float rounding
// (under 1.5e-4 at all but 10 and 167 pixels).
// Its cost (GPU min of the frame, ?ferry=off against on at ?ferryt=95, headless at 4000 x 2400, under the timing
// lock, 10 October 23:40, the static build): the start view nothing (7.74 against 7.74 ms); his close view over the
// lake (1468, 30, 490) +0.17, from +1.5; from 5 m over the trail looking back along it (1350, 5, 345, heading 30.6),
// where the wedge is the whole lake, +0.96, from +1.6: there the nearest-point search 0.37, the terms the waves and
// the wash share 0.15, the waves 0.10, and the lace the water cuts from the wash's white about 0.28.
//
// ?ferry=off leaves out the crossing boat and its wake (the Hallstatt stays at its berth as on main); ?wake=off the
// wake alone (no hook: the surface's pipeline as main's); ?shadow=off the boats' shadows on the water (createShadow);
// ?ferryt=<s> starts its clock at s. window.__ferry (the clock, hold, the boat's place, the wake, the shadows) is set
// on the lab's pages only.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, abs, cameraPosition, clamp, cos, dFdx, dFdy, dot, exp, float, fwidth, int, ivec2, length, max, min, mix, normalize, positionLocal, positionWorld, pow, screenCoordinate, select, sin, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { IslandContext, TslNode } from '../types';
import type { Cut } from './cut';
import { SPAN_MIN, type Env } from './light';
import { UNDER_LAYER } from './ground';
import { Site } from './heroes';
import { Build, townMaterial } from './town-material';

/** The Hallstatt's berth under the Evangelical church (the survey's moored hull: its centre in the map and its bearing). */
const BERTH = { at: [25.9, 116.3] as [number, number], bearing: 153 };
/** The crossing boat at the Markt: at the survey's landing node, off the Hallstatt's bow, parallel to it. */
const MARKT = { at: [43, 100] as [number, number], bearing: 153 };
/** The berth at the Bahnhof: alongside the west-facing shore by the landing (heights: 2 to 4 m of water). */
const BAHNHOF = { at: [864, 554] as [number, number], bearing: 5 };
/** The two lanes between them (map metres), from OSM's two ways; the berths at the ends. */
const OUT: [number, number][] = [MARKT.at, [70, 110], [840, 505], [860, 530], BAHNHOF.at];
const BACK: [number, number][] = [BAHNHOF.at, [838, 568], [62, 134], MARKT.at];
/** Fillet radius at each bend of a lane, metres. */
const BEND = 35;
const CRUISE = 3.2;
const RAMP = 40;
const BLEND = 30;
const DWELL_MARKT = 30;
const DWELL_BAHNHOF = 150;
const START = DWELL_MARKT + 45;
const HEEL = 0.3;
const TRIM = THREE.MathUtils.degToRad(0.5);
/** The wake's path: N points, STEP seconds apart; the bow is BOW metres ahead of the hull's centre. */
const N = 16;
const STEP = 8;
const BOW = 9.5;
/** The wake's steepness (peak slope) by the boat at cruise; its fall with distance (as (X0 / (X0 + x))^0.6, x metres
 *  behind the bow); its life (fade from, gone by), seconds. */
const SLOPE = 0.025;
const X0 = 30;
const AGE: [number, number] = [30, (N - 2) * STEP - 2];
const G = 9.81;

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

/** The crossing boat's form, as buildFerry's frame (metres, the bow along +x, starboard +z, the waterline at y 0):
 *  from his frames of the boat under way (feb-20250224-005): the same hull and lines, the saloon on the main deck
 *  with an open deck aft, a glazed upper cabin on the saloon's roof with a red edge to its roof, the mast on it, the
 *  roof deck aft of it behind a rail, a small pennant at the bow, the flag at the stern (to `flag`). */
function buildCrosser(s: Site, flag: Site) {
  const white = col(0xf2f2ee), glass = col(0x1d2a33), red = col(0xb5332a), deck = col(0xc9cdcb);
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
  const rail = (a0: number, a1: number, across: number, y0: number, step = 1.1) => {
    for (const y of [y0 + 0.42, y0 + 0.92]) box((a0 + a1) / 2, across, (a1 - a0) / 2, 0.02, y, y + 0.04, white);
    for (let x = a0; x <= a1 + 1e-3; x += step) box(x, across, 0.02, 0.02, y0, y0 + 0.96, white);
  };
  hull(-0.4, 0.2, red, 0.0);
  hull(0.2, 1.42, white, 0.02);
  hull(1.42, 1.52, red, 0.05);
  hull(1.52, 1.62, white, 0.03, deck);
  // the saloon on the main deck, its windows dark (the boat's own shade inside), the open deck aft of it
  const S0 = -6.2, S1 = 6.6, SW = 2.3;
  box((S0 + S1) / 2, 0, (S1 - S0) / 2, SW, 1.62, 3.42, white);
  const bays = 9, bay = (S1 - S0 - 0.6) / bays;
  for (let i = 0; i < bays; i++) box(S0 + 0.3 + bay * (i + 0.5), 0, bay / 2 - 0.08, SW + 0.03, 2.0, 3.12, glass);
  for (const off of [-1.2, 0, 1.2]) box(S1, off, 0.03, 0.48, 2.0, 3.12, glass);
  box(S0, 0, 0.03, 0.5, 1.62, 3.0, glass); // the saloon's aft door
  box((S0 + S1) / 2 + 0.1, 0, (S1 - S0) / 2 + 0.25, SW + 0.12, 3.42, 3.52, white, deck);
  // the open deck aft: a rail round it at the gunwale
  rail(-9.9, S0 - 0.1, -2.38, 1.62);
  rail(-9.9, S0 - 0.1, 2.38, 1.62);
  box(-9.95, 0, 0.02, 2.36, 2.04, 2.08, white);
  box(-9.95, 0, 0.02, 2.36, 2.54, 2.58, white);
  // the upper cabin on the saloon's roof: glazed all round, a red edge to its roof
  const U0 = -0.4, U1 = 4.4, UW = 1.75;
  box((U0 + U1) / 2, 0, (U1 - U0) / 2, UW, 3.52, 5.3, white);
  for (const x of [0.4, 1.6, 2.8, 3.8]) box(x, 0, 0.5, UW + 0.03, 4.25, 5.05, glass);
  for (const off of [-1.0, 0, 1.0]) box(U1, off, 0.03, 0.44, 4.25, 5.05, glass);
  box((U0 + U1) / 2, 0, (U1 - U0) / 2 + 0.15, UW + 0.15, 5.3, 5.38, red);
  box((U0 + U1) / 2, 0, (U1 - U0) / 2 + 0.12, UW + 0.12, 5.38, 5.48, white);
  // the roof deck aft of it behind a rail
  rail(S0 + 0.1, U0, -2.32, 3.52);
  rail(S0 + 0.1, U0, 2.32, 3.52);
  box(S0 + 0.1, 0, 0.02, 2.3, 3.94, 3.98, white);
  box(S0 + 0.1, 0, 0.02, 2.3, 4.44, 4.48, white);
  // the mast on the cabin, a yard and a lamp; the bow's staff and pennant (still: it is small)
  box(2.0, 0, 0.05, 0.05, 5.48, 7.6, white);
  box(2.0, 0, 0.03, 0.75, 6.8, 6.86, white);
  box(2.0, 0, 0.09, 0.09, 7.6, 7.78, white);
  box(9.7, 0, 0.02, 0.02, 1.62, 2.9, white);
  s.face([[...at(9.68), 2.88], [...at(9.0), 2.72], [...at(9.68), 2.56]], PLAIN, red, [...at(9.3, 30), 2.7]);
  s.face([[...at(9.68), 2.88], [...at(9.0), 2.72], [...at(9.68), 2.56]], PLAIN, red, [...at(9.3, -30), 2.7]);
  // the stern's staff and its flag (red, white, red), about the staff: its own mesh, so it can stream and flutter
  box(-10.0, 0, 0.03, 0.03, 1.62, 4.1, white);
  const stripe = (y0: number, y1: number, k: THREE.Color) => {
    const p0 = at(-10.04), p1 = at(-11.4);
    flag.face([[...p0, y0], [...p1, y0 - 0.3], [...p1, y1 - 0.3], [...p0, y1]], PLAIN, k, [...at(-10.7, 30), y0]);
    flag.face([[...p0, y0], [...p1, y0 - 0.3], [...p1, y1 - 0.3], [...p0, y1]], PLAIN, k, [...at(-10.7, -30), y0]);
  };
  stripe(3.78, 4.06, red); stripe(3.5, 3.78, white); stripe(3.22, 3.5, red);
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

/** The wake's uniforms, the older path's field and the surface's hook (WaterLook.slopes). */
export interface Wake {
  slopes: (xz: TslNode) => TslNode;
  /** the path's points, newest first: world x, z, the clock the bow was there, its speed (P[0] and P[1] are read
   *  by the hook; the rest are the field's, through the table) */
  P: { value: THREE.Vector4 }[];
  /** per segment (P[i] to P[i + 1]): its run x, z, the inverse of its squared length, of its length (S[0] read by
   *  the hook; the rest through the table) */
  S: { value: THREE.Vector4 }[];
  /** the square of how far the bow's segment's wake reaches (-1 for none) */
  uBowR2: { value: number };
  uNow: { value: number };
  /** the circle (x, z, radius) outside which nothing of the wake is drawn */
  uBound: { value: THREE.Vector3 };
  uOn: { value: number };
  /** the field's rectangle: from world (x0, z0), at least to (x1, z1), in cells of CELL metres */
  area(x0: number, z0: number, x1: number, z1: number): void;
  /** the older path for a step: P[1 .. N - 1] and S[1 .. N - 2] as set, each older segment's reach (-1 for none);
   *  into the table, and the field is laid at the next bake */
  path(reach: number[]): void;
  /** lays the field if the path has changed since it was last laid; true if it did */
  bake(renderer: THREE.WebGPURenderer): boolean;
  /** for the checks: the field's target and rectangle */
  field: { target: THREE.RenderTarget; x0: number; z0: number; nx: number; nz: number };
  dispose(): void;
}

/** The older path's field: a world grid of CELL metres over the crossing (createWake); per cell up to SLOTS
 *  segments that can be the nearest of the older path somewhere in the cell, in order. */
const CELL = 2;
const SLOTS = 4;
/** The farthest any segment's wake reaches (segmentReach at cruise and the oldest age), metres. */
const REACH_MAX = 0.41 * CRUISE * AGE[1] + 0.5;
type PathPoint = { x: number; z: number; T: number; v: number };
/** How far from segment a to b its wake can reach, for any clock from t0 to t1, or -1 if it has none. A pixel gets
 *  anything of the wake only inside 8 y^2 / x^2 < 1.3 of its nearest point (the steepness is gone there, and the
 *  stern wash lies well inside it), at an age under AGE[1] and where the boat had way on; so round the segment it
 *  lies within 0.41 max(U, 0.4) age (U and age the segment's largest under AGE[1]; x is at least 0.5). */
function segmentReach(a: PathPoint, b: PathPoint, t0: number, t1: number): number {
  const v = Math.max(a.v, b.v);
  const young = t0 - Math.max(a.T, b.T);
  if (!(v > 0) || young >= AGE[1]) return -1;
  const old = Math.min(t1 - Math.min(a.T, b.T), AGE[1]);
  return 0.41 * Math.max(Math.max(v, 0.4) * old, 0.5) + 0.5;
}

/** The wake, made before the island's def so the surface finds its hook; null with ?ferry=off or ?wake=off. */
export function createWake(q: URLSearchParams, env: Env): Wake | null {
  if (q.get('ferry') === 'off' || q.get('wake') === 'off') return null;
  const P = Array.from({ length: N }, () => uniform(new THREE.Vector4(0, 0, -1e4, 0)));
  const S = Array.from({ length: N - 1 }, () => uniform(new THREE.Vector4(1, 0, 1, 1)));
  const uBowR2 = uniform(-1);
  const uNow = uniform(0);
  const uBound = uniform(new THREE.Vector3(0, 0, 0));
  const uOn = uniform(0);
  const F = (x: number): TslNode => float(x);

  // the older path's table: row 0 its points (P), row 1 its segments' runs (S), row 2 per segment its reach (-1
  // for none) and 1 if it has no length (sent once a step: 768 bytes)
  const tableData = new Float32Array(N * 3 * 4);
  const table = new THREE.DataTexture(tableData, N, 3, THREE.RGBAFormat, THREE.FloatType);
  table.name = 'ferry wake path';
  table.minFilter = table.magFilter = THREE.NearestFilter;
  table.generateMipmaps = false;
  table.needsUpdate = true;
  const T: TslNode = texture(table);
  // the field: per cell (r, g, b, a) the candidates' numbers (0 for none), in order; r + 16 where the older path's
  // wake can reach the cell, a + 16 where more than SLOTS were candidates (for the checks)
  const target = new THREE.RenderTarget(32, 1, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
  target.texture.name = 'ferry wake field';
  const fieldTex: TslNode = texture(target.texture);
  // (x0, z0, nx, nz)
  const uArea = uniform(new THREE.Vector4(0, 0, 0, 0));
  const field = { target, x0: 0, z0: 0, nx: 0, nz: 0 };

  // the pass that lays it: per cell, from its centre c, each older segment's distance d and the way u out from it
  // to c, the nearest's dmin and u0. A segment's distance is convex and within d(c) + u.e + e^2 / 2 d(c) at c + e,
  // so at any point of the cell (|e| <= h, the cell's half diagonal) it is nearer than the nearest at c only if
  // d(c) - dmin(c) <= |u - u0| h + h^2 / 2 dmin (and never if over 2 h, each being within h of its value at c):
  // those are the cell's candidates. Far out from the path the ways to its segments all but agree, so the band of
  // cells with two is about a cell wide along each edge between segments. Its wake can reach the cell only if
  // d(c) - h < its reach. A segment without length is passed over: the one before it ends at its point and wins
  // any tie with it (the plain loop's order).
  const H = CELL * Math.SQRT1_2;
  const layNode = Fn(() => {
    const c: TslNode = uArea.xy.add(screenCoordinate.xy.floor().add(0.5).mul(CELL)).toVar();
    const d: TslNode[] = [];
    const u: TslNode[] = [];
    const X: TslNode[] = [];
    const dmin: TslNode = float(1e9).toVar();
    const u0: TslNode = vec2(0, 0).toVar();
    for (let j = 1; j <= N - 2; j++) {
      const A: TslNode = T.load(ivec2(j, 0));
      const Sj: TslNode = T.load(ivec2(j, 1)).toVar();
      const e: TslNode = c.sub(A.xy).toVar();
      const lv: TslNode = e.sub(Sj.xy.mul(clamp(dot(e, Sj.xy).mul(Sj.z), 0, 1))).toVar();
      const dj: TslNode = sqrt(dot(lv, lv)).toVar();
      d.push(dj);
      u.push(lv.div(max(dj, 1e-6)).toVar());
      X.push(T.load(ivec2(j, 2)).toVar());
      u0.assign(select(dj.lessThan(dmin), u[j - 1], u0));
      dmin.assign(min(dmin, dj));
    }
    const ground: TslNode = float(0).toVar();
    const slot: TslNode[] = Array.from({ length: SLOTS }, () => float(0).toVar());
    const n: TslNode = float(0).toVar();
    const bend: TslNode = F((H * H) / 2).div(max(dmin, 1e-3)).add(0.02).toVar();
    for (let j = 1; j <= N - 2; j++) {
      const k = j - 1;
      ground.assign(select(X[k].x.greaterThanEqual(0).and(d[k].sub(H + 0.02).lessThan(X[k].x)), F(1), ground));
      const slack: TslNode = min(length(u[k].sub(u0)).mul(H).add(bend), 2 * H + 0.02);
      const take: TslNode = X[k].y.lessThan(0.5).and(d[k].sub(dmin).lessThanEqual(slack)).toVar();
      for (let s = 0; s < SLOTS; s++) slot[s].assign(select(take.and(n.equal(s)), F(j), slot[s]));
      n.assign(n.add(select(take, F(1), F(0))));
    }
    return vec4(slot[0].add(ground.mul(16)), slot[1], slot[2], slot[3].add(select(n.greaterThan(SLOTS), F(16), F(0))));
  });
  const layMat = new THREE.NodeMaterial();
  layMat.name = 'ferry wake field pass';
  layMat.fragmentNode = layNode();
  layMat.blending = THREE.NoBlending;
  layMat.depthTest = false;
  layMat.depthWrite = false;
  layMat.toneMapped = false;
  const lay = new THREE.QuadMesh(layMat);
  let dirty = false;

  const slopes = (xz: TslNode): TslNode =>
    Fn(() => {
      // the pixel's footprint on the water, metres (taken here, before the If: derivatives want uniform flow)
      const fw: TslNode = fwidth(xz);
      const foot: TslNode = max(max(fw.x, fw.y), 1e-3).toVar();
      const ddx: TslNode = dFdx(xz).toVar();
      const ddy: TslNode = dFdy(xz).toVar();
      // the island's noise tile at a cell of s metres (light.ts: four smooth fields, 0 to 1, one lattice cell a unit,
      // 32 cells to its period; one lookup), its mip from the pixel's own footprint (the derivatives taken here)
      const tile = (s: number): TslNode => (env.n(xz.div(s)) as TslNode).grad(ddx.div(s * 32), ddy.div(s * 32));
      const out: TslNode = vec3(0, 0, 0).toVar();
      const inBound: TslNode = uOn.greaterThan(0.5).and(length(xz.sub(uBound.xy)).lessThan(uBound.z));
      If(inBound, () => {
        // the nearest point of the path: its distance, the clock and speed the bow passed it at, the way back
        // along the path there and the way out across it (each segment's run, its length's inverse square and
        // inverse are the CPU's, S)
        const bestD: TslNode = float(1e12).toVar();
        const bestT: TslNode = float(-1e4).toVar();
        const bestU: TslNode = float(0).toVar();
        const bestB: TslNode = vec2(1, 0).toVar();
        const bestL: TslNode = vec2(0, 1).toVar();
        const segment = (A: TslNode, B: TslNode, Sv: TslNode) => {
          const d: TslNode = xz.sub(A.xy).toVar();
          const f: TslNode = clamp(dot(d, Sv.xy).mul(Sv.z), 0, 1).toVar();
          const lv: TslNode = d.sub(Sv.xy.mul(f)).toVar();
          const d2: TslNode = dot(lv, lv).toVar();
          const near: TslNode = d2.lessThan(bestD).toVar();
          bestD.assign(select(near, d2, bestD));
          bestT.assign(select(near, mix(A.z, B.z, f), bestT));
          bestU.assign(select(near, mix(A.w, B.w, f), bestU));
          bestB.assign(select(near, Sv.xy.mul(Sv.w), bestB));
          bestL.assign(select(near, lv, bestL));
        };
        // the older segment numbered j, from the table
        const older = (j: TslNode) => {
          const i: TslNode = int(j).toVar();
          segment(T.load(ivec2(i, 0)), T.load(ivec2(i.add(1), 0)), T.load(ivec2(i, 1)));
        };
        // the bow's segment first, analytic (it moves with the bow), then the older path's cell in the field: its
        // candidates in order, as the plain loop over every segment, so the same segment wins (a cell off the
        // field has none, and nothing of the older path's wake)
        segment(P[0], P[1], S[0]);
        const g: TslNode = xz.sub(uArea.xy).div(CELL).floor().toVar();
        const on: TslNode = g.x.greaterThanEqual(0).and(g.y.greaterThanEqual(0)).and(g.x.lessThan(uArea.z)).and(g.y.lessThan(uArea.w));
        const cell: TslNode = select(on, fieldTex.load(ivec2(clamp(g, vec2(0, 0), uArea.zw.sub(1)))), vec4(0, 0, 0, 0)).toVar();
        const reached: TslNode = cell.r.greaterThan(15.5).toVar();
        // the wake's ground: within reach of the bow's segment or the older path's; nothing of the wake lies
        // outside, so a pixel there keeps the zero it would have got
        If(bestD.lessThan(uBowR2).or(reached), () => {
          // (a cell with more candidates than SLOTS, a few by the berths where the boat's last points crowd, takes
          // every older segment in order)
          If(cell.a.greaterThan(15.5), () => {
            Loop({ start: int(1), end: int(N - 1), type: 'int', condition: '<' }, ({ i }: { i: TslNode }) => older(i));
          }).Else(() => {
            const c0: TslNode = cell.r.sub(select(reached, F(16), F(0)));
            If(c0.greaterThan(0.5), () => {
              older(c0);
              If(cell.g.greaterThan(0.5), () => {
                older(cell.g);
                If(cell.b.greaterThan(0.5), () => {
                  older(cell.b);
                  If(cell.a.greaterThan(0.5), () => older(cell.a));
                });
              });
            });
          });
        const y: TslNode = max(sqrt(bestD), 0.05).toVar();
        const age: TslNode = uNow.sub(bestT).toVar();
        const Uc: TslNode = max(bestU, 0.4).toVar();
        const x: TslNode = max(Uc.mul(age), 0.5).toVar();
        const k0: TslNode = F(G).div(Uc.mul(Uc)).toVar();
        const q8: TslNode = y.mul(y).mul(8).div(x.mul(x)).toVar();
        const sD: TslNode = sqrt(max(x.mul(x).sub(y.mul(y).mul(8)), 0)).toVar();
        const run: TslNode = min(bestU.div(CRUISE), 1.2).toVar();
        const life: TslNode = F(1).sub(smoothstep(AGE[0], AGE[1], age)).toVar();
        // the waves' steepness (their slope's peak): falling with distance, fading with age, gone under the hull
        // and a little outside the cusp lines, raised along them
        const steep: TslNode = F(SLOPE)
          .mul(run.mul(run))
          .mul(pow(F(X0).div(x.add(X0)), 0.6))
          .mul(life)
          .mul(smoothstep(4, 16, x))
          .mul(F(1).sub(smoothstep(0.92, 1.3, q8)))
          .mul(F(1).add(smoothstep(0.7, 1.0, q8).mul(1.5)))
          .toVar();
        // one wave system: crests at tan = t to the track; its slope along (behind) and across (outward), the
        // phase's gradient being k0 sqrt(1 + t^2) (1, -t); a wave under about two pixels fades out
        const wave = (t: TslNode, w: TslNode): TslNode => {
          const r: TslNode = sqrt(t.mul(t).add(1));
          const kk: TslNode = k0.mul(r).toVar();
          const phase: TslNode = kk.mul(x.sub(y.mul(t)));
          const a: TslNode = steep.mul(w).mul(F(1).sub(smoothstep(0.8, 2.0, kk.mul(r).mul(foot))));
          const g: TslNode = a.mul(sin(phase)).div(r).negate().toVar();
          return vec2(g, g.mul(t).negate());
        };
        const t1: TslNode = y.mul(2).div(x.add(sD)).toVar();
        const t2: TslNode = min(x.add(sD).div(y.mul(4)), 12).toVar();
        // the transverse waves strongest along the track, the divergent ones toward the cusp lines (near the track
        // they are short and low)
        const wT: TslNode = F(0.6).sub(smoothstep(0.6, 1.0, q8).mul(0.3));
        const wD: TslNode = F(0.15).add(smoothstep(0.25, 0.95, q8).mul(0.85));
        const local: TslNode = vec2(0, 0).toVar();
        If(steep.greaterThan(0), () => {
          local.assign(wave(t1, wT).add(wave(t2, wD)));
        });
        // the stern wash: white along the track behind the stern, whole for the first metres, then long streaks
        // that wander and break, fixed in the water (value noise of the world's x, z)
        const behind: TslNode = x.sub(BOW + 10).toVar();
        const wide: TslNode = F(1.6).add(max(behind, 0).mul(0.03));
        const band: TslNode = F(1).sub(smoothstep(wide.mul(0.5), wide.mul(1.4), y));
        const fresh: TslNode = smoothstep(-3, 2, behind).mul(exp(max(behind, 0).div(-90)));
        const wash: TslNode = band.mul(fresh).mul(run).toVar();
        // (only where there is any: elsewhere its white and its roughening are nought)
        const white: TslNode = float(0).toVar();
        const rough: TslNode = vec2(0, 0).toVar();
        If(wash.greaterThan(0), () => {
          const wander: TslNode = tile(30).r.sub(0.5).mul(2.4);
          const streak: TslNode = smoothstep(0.45, 0.95, sin(y.add(wander).mul(2.2)).mul(0.5).add(0.5)).toVar();
          // (the dashes only on a streak, the burst only in its first 30 m: elsewhere each is nought)
          const dashed: TslNode = float(0).toVar();
          If(streak.greaterThan(0), () => {
            dashed.assign(streak.mul(smoothstep(0.38, 0.72, tile(9).g.mul(0.65).add(tile(3.5).b.mul(0.35)))));
          });
          const burst: TslNode = float(0).toVar();
          If(behind.lessThan(30), () => {
            burst.assign(F(1).sub(smoothstep(4, 30, behind)).mul(tile(1.8).a.mul(0.6).add(0.4)));
          });
          // (white under 0.03 is dropped and eased in to 0.06: the lace that cuts foam from it (water/lace.ts, froth)
          // runs wherever the amount passes 0.012, at the cost of its whole pattern, and makes next to nothing of these)
          const w: TslNode = clamp(wash.mul(max(dashed, burst)).mul(0.9), 0, 1).toVar();
          white.assign(w.mul(smoothstep(0.03, 0.06, w)));
          rough.assign(vec2(sin(dot(xz, vec2(1.7, 0.9)).add(uNow.mul(1.3))), cos(dot(xz, vec2(-0.8, 1.9)).sub(uNow.mul(1.1)))).mul(wash).mul(0.03));
        });
        const eL: TslNode = bestL.div(y);
        const world: TslNode = bestB.mul(local.x).add(eL.mul(local.y)).add(rough);
        out.assign(vec3(world.x, world.y, white));
        });
      });
      return out;
    })();

  return {
    slopes, P, S, uBowR2, uNow, uBound, uOn, field,
    area(x0, z0, x1, z1) {
      // a whole number of 32 cells across, so a row is a whole number of 256 bytes (the readback's pitch)
      const nx = Math.ceil((x1 - x0) / CELL / 32) * 32, nz = Math.ceil((z1 - z0) / CELL);
      Object.assign(field, { x0, z0, nx, nz });
      uArea.value.set(x0, z0, nx, nz);
      target.setSize(nx, nz);
      dirty = true;
    },
    path(reach) {
      for (let j = 0; j < N; j++) tableData.set(P[j].value.toArray(), j * 4);
      for (let j = 0; j < N - 1; j++) {
        const a = P[j].value, b = P[j + 1].value;
        tableData.set(S[j].value.toArray(), (N + j) * 4);
        tableData.set([j >= 1 ? reach[j] : -1, a.x === b.x && a.y === b.y ? 1 : 0, 0, 0], (2 * N + j) * 4);
      }
      table.needsUpdate = true;
      dirty = true;
    },
    bake(renderer) {
      if (!dirty || field.nx === 0) return false;
      dirty = false;
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      lay.render(renderer);
      renderer.setRenderTarget(was);
      return true;
    },
    dispose() { target.dispose(); table.dispose(); layMat.dispose(); },
  };
}

/** A boat's shadow on the lake (round six's touches). The lake lies in the ridges' shade until the light raster says
 *  the sun has cleared them (light.png; on the crossing from minute 95, 07:35, at the Markt to minute 149 two thirds
 *  of the way over, and never east of that before 08:30; the island's morning runs 06:00 to 08:30 and back): from
 *  then the boat stands in sun and throws its shadow on the water away from it. Each part of the boat (hull, saloon,
 *  upper cabin or wheelhouse, awning) is a rounded slab at a height h; a slab at h lands h * (-sun.xz / sun.y) from
 *  its foot, so the shadow is the parts' footprints swept down the sun's line, soft at its edge (SHADOW_SOFT: the
 *  sun's half degree over the 5 to 15 m from the caster, and the water's own blur). It lies on a quad just over the
 *  still level, kept out of the mirror (UNDER_LAYER), drawn after the water's sheets and before the mist, and
 *  multiplied into what is drawn under it where the sun reaches both the water there and the boat (env.sunlit).
 *  How dark: a shadow takes the sun's part of the light the water sends back, as the ridge's shade does, and no more
 *  (the reflected sky is not shadowed). Measured on this water (10 October, headless at 2x, ?shadow=off, the same
 *  water at minute 98 in shade and 108 in sun, linear): seen from straight above the sun is 12 % of the green it
 *  sends and 2.4 % of the blue; from 22 m up at 70 m (the view 73 degrees off the vertical) 5.2 % and 0.8 %. The
 *  share goes as S (1 - F) / ((1 - F) + F RHO), F Schlick's Fresnel for water (F0 0.02) at the view and RHO the sky's
 *  picture against the water's own light, fitted to those two views per channel (SHADOW_S, SHADOW_RHO). So the
 *  shadow shows looking down on the lake and hardly from its shore, as on a clear lake. Hidden while the boat is in
 *  shade (the raster read on the CPU), so it costs nothing then; drawn in the reveal's compile (ctx.forCompile). */
const SHADOW_S: [number, number, number] = [0.14, 0.14, 0.03];
const SHADOW_RHO: [number, number, number] = [7.3, 7.3, 12.1];
const SHADOW_SOFT = 0.35;
/** [centre along the keel, half length, half width, height] in the boat's frame (metres): buildFerry's and buildCrosser's boxes. */
type Slab = [number, number, number, number];
const HULL: Slab[] = [[0.1, 10.0, 2.35, 1.2]];
const HALLSTATT_SHADOW: Slab[] = [...HULL, [-1.1, 6.3, 2.3, 1.9], [-1.1, 6.3, 2.3, 2.7], [-1.75, 7.6, 2.62, 3.55],
  [3.7, 1.5, 1.55, 4.2], [3.7, 1.5, 1.55, 4.9], [-3.6, 5.4, 2.5, 5.45]];
const CROSSER_SHADOW: Slab[] = [...HULL, [0.2, 6.4, 2.3, 1.9], [0.2, 6.4, 2.3, 2.7], [0.2, 6.4, 2.3, 3.45],
  [2.0, 2.4, 1.75, 4.1], [2.0, 2.4, 1.75, 4.8], [2.0, 2.4, 1.75, 5.4]];
/** the sun no lower than this (sin of the elevation) in the sweep, so a grazing sun's run stays finite */
const SUN_LOW = 0.1;

function createShadow(cut: Cut, env: Env, slabs: Slab[], name: string) {
  const uBoat = uniform(new THREE.Vector4(0, 0, 1, 0)); // world x, z of the boat's centre; cos and sin of its yaw
  const m = new THREE.MeshBasicNodeMaterial();
  m.name = name;
  m.transparent = true;
  m.depthWrite = false;
  m.fog = false;
  m.toneMapped = false;
  // dst * src: the colour is the share of the light left
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.ZeroFactor;
  m.blendDst = THREE.SrcColorFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  m.colorNode = Fn(() => {
    const d = positionWorld.xz.sub(vec2(uBoat.x, uBoat.y));
    // into the boat's frame (+x the bow, +z starboard), the inverse of a turn about y by the yaw
    const c = uBoat.z, s = uBoat.w;
    const p = vec2(d.x.mul(c).sub(d.y.mul(s)), d.x.mul(s).add(d.y.mul(c))).toVar();
    const sun = env.uSun as unknown as TslNode;
    const run = vec2(sun.x, sun.z).negate().div(max(sun.y, SUN_LOW));
    const r = vec2(run.x.mul(c).sub(run.y.mul(s)), run.x.mul(s).add(run.y.mul(c))).toVar();
    let cover: TslNode = float(0);
    for (const [along, hl, hw, h] of slabs) {
      // a rounded rectangle's signed distance (corner radius 1 m), the slab's footprint moved down the sun's line
      const q = abs(p.sub(r.mul(h)).sub(vec2(along, 0))).sub(vec2(hl - 1, hw - 1));
      const sd = length(max(q, 0)).add(min(max(q.x, q.y), 0)).sub(1);
      cover = max(cover, smoothstep(SHADOW_SOFT, -SHADOW_SOFT, sd));
    }
    const lit = env.sunlit(positionWorld.xz).mul(env.sunlit(vec2(uBoat.x, uBoat.y)));
    // the sun's share of what the water sends toward the eye (the head of createShadow)
    const mu = max(normalize(cameraPosition.sub(positionWorld)).y, 0.01);
    const F = float(0.02).add(float(0.98).mul(pow(float(1).sub(mu), 5)));
    const t = float(1).sub(F);
    const share = vec3(...SHADOW_S).mul(t).div(vec3(t).add(F.mul(vec3(...SHADOW_RHO))));
    return vec3(1).sub(share.mul(cover.mul(lit)));
  })();
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = name;
  mesh.layers.set(UNDER_LAYER);
  mesh.frustumCulled = true;
  mesh.visible = false;
  mesh.matrixAutoUpdate = false;
  const img = cut.light.image as unknown as { data: ArrayLike<number>; width: number; height: number };
  /** the minute the sun reaches world (x, z) (light.png's R; Infinity for never), as light.ts's sunlit reads it */
  const arrival = (x: number, z: number) => {
    const i = Math.min(img.width - 1, Math.max(0, Math.floor((x / cut.W + 0.5) * img.width)));
    const j = Math.min(img.height - 1, Math.max(0, Math.floor((z / cut.D + 0.5) * img.height)));
    const v = img.data[(j * img.width + i) * 4];
    return v >= 255 ? Infinity : (v * SPAN_MIN) / 254;
  };
  const reach = Math.max(...slabs.map(([a, hl]) => Math.abs(a) + hl)) + 1.5;
  const top = Math.max(...slabs.map((sl) => sl[3]));
  let at = Number.NaN;
  let x = Number.NaN, z = 0, yaw = 0, minute = Number.NaN;
  return {
    mesh,
    /** for the reveal's compile: drawn whatever the sun, then as it was */
    compile() { const was = mesh.visible; mesh.visible = true; return () => { mesh.visible = was; }; },
    /** the boat's centre and yaw (world); re-laid only when they or the sun's minute change */
    set(bx: number, bz: number, byaw: number) {
      const mu = (env.uMinute as unknown as { value: number }).value;
      if (bx === x && bz === z && byaw === yaw && mu === minute) return;
      if (bx !== x || bz !== z) at = arrival(bx, bz);
      x = bx; z = bz; yaw = byaw; minute = mu;
      // in sun once the disc has begun to clear the ridge (light.ts: smoothstep(at - 1.5, at + 3, minute))
      mesh.visible = mu > at - 1.5;
      if (!mesh.visible) return;
      (uBoat.value as THREE.Vector4).set(bx, bz, Math.cos(byaw), Math.sin(byaw));
      // the quad: the boat's footprint and its shadow's run at this sun, centred between them
      const sun = (env.uSun as unknown as { value: THREE.Vector3 }).value;
      const k = top / Math.max(sun.y, SUN_LOW);
      const ox = -sun.x * k, oz = -sun.z * k;
      const half = reach + SHADOW_SOFT + Math.hypot(ox, oz) / 2;
      mesh.position.set(bx + ox / 2, 0.06, bz + oz / 2);
      mesh.scale.set(2 * half, 1, 2 * half);
      mesh.updateMatrix();
    },
  };
}

export interface Ferries {
  object: THREE.Object3D;
  /** the crossing boat's frame hook: its clock, its place and the wake's path */
  mount(ctx: IslandContext): void;
}

export function createFerries(cut: Cut, env: Env, q: URLSearchParams, wake: Wake | null): Ferries {
  const group = new THREE.Group();
  group.name = 'ferries';
  const local = { fromMap: (e: number, n: number) => [e, -n] } as unknown as Cut;
  const mat = townMaterial(env);
  const yawOf = (bearing: number) => { const [bx, bz] = cut.bearing(bearing); return Math.atan2(-bz, bx); };

  // the Hallstatt, still at its berth as his cover shows it (its flag with it, as on main)
  const hallB = new Build();
  const hallSite = new Site(local, hallB);
  buildFerry(hallSite, hallSite);
  const hall = new THREE.Mesh(hallB.geometry(), mat);
  hall.name = 'ferry Hallstatt';
  const [hx, hz] = cut.fromMap(...BERTH.at);
  hall.position.set(hx, 0, hz);
  hall.rotation.y = yawOf(BERTH.bearing);
  hall.matrixAutoUpdate = false;
  hall.updateMatrix();
  group.add(hall);
  const none: Ferries = { object: group, mount: () => {} };
  if (q.get('ferry') === 'off') return none;
  // the shadows on the water once the sun reaches the boats (createShadow; ?shadow=off without)
  const shadows = q.get('shadow') === 'off' ? null : { hall: createShadow(cut, env, HALLSTATT_SHADOW, 'ferry Hallstatt shadow'), crossing: createShadow(cut, env, CROSSER_SHADOW, 'ferry crossing shadow') };
  if (shadows) group.add(shadows.hall.mesh, shadows.crossing.mesh);

  // the crossing boat
  const hullB = new Build(), flagB = new Build();
  buildCrosser(new Site(local, hullB), new Site(local, flagB));
  const mesh = new THREE.Mesh(hullB.geometry(), mat);
  mesh.name = 'ferry crossing';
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
  group.add(mesh);

  const legs: Lane[] = [lane(OUT), lane(BACK)];
  const legT = legs.map((l) => l.L / CRUISE + RAMP);
  // the round: at the Markt [0, DWELL_MARKT), out, at the Bahnhof, back
  const marks = [0, DWELL_MARKT, DWELL_MARKT + legT[0], DWELL_MARKT + legT[0] + DWELL_BAHNHOF];
  const period = marks[3] + legT[1];
  const berthBearing = [MARKT.bearing, BAHNHOF.bearing];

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
    if (c < marks[1]) return { e: MARKT.at[0], n: MARKT.at[1], bearing: MARKT.bearing, speed: 0, leg: -1 };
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
  /** the bow's world (x, z) at a state */
  const bowOf = (st: FerryState): [number, number] => {
    const [x, z] = cut.fromMap(st.e, st.n);
    const [bx, bz] = cut.bearing(st.bearing);
    return [x + bx * BOW, z + bz * BOW];
  };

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
    mesh.rotation.y = yawOf(st.bearing);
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
  place(now);

  // the wake's path: the bow now, and where it was at the last N - 1 whole steps (fixed between steps)
  let stepK = Number.NaN;
  let wakeOn = false;
  const lastStep: PathPoint[] = [];
  /** a segment's run, the inverse of its squared length and of its length (the shader's S) */
  const setRun = (u: { value: THREE.Vector4 }, a: PathPoint, b: PathPoint) => {
    const ex = b.x - a.x, ez = b.z - a.z, l2 = Math.max(ex * ex + ez * ez, 1e-4);
    u.value.set(ex, ez, 1 / l2, 1 / Math.sqrt(l2));
  };
  const feed = (T: number, st: FerryState) => {
    if (!wake) return;
    const k = Math.floor(T / STEP);
    if (k !== stepK) {
      stepK = k;
      lastStep.length = 0;
      for (let i = 1; i < N; i++) {
        const Ti = (k - i + 1) * STEP;
        const si = stateAt(Ti);
        const [x, z] = bowOf(si);
        lastStep.push({ x, z, T: Ti, v: si.speed });
      }
      // the older path, good for this whole step: its points, its segments' runs and how far each one's wake can
      // reach over the step, into the table; the field is laid from it before the next frame is drawn (wake.bake)
      lastStep.forEach((p, i) => wake.P[i + 1].value.set(p.x, p.z, p.T, p.v));
      const reach = [-1];
      for (let i = 1; i < N - 1; i++) {
        setRun(wake.S[i], lastStep[i - 1], lastStep[i]);
        reach.push(segmentReach(lastStep[i - 1], lastStep[i], k * STEP, (k + 1) * STEP));
      }
      wake.path(reach);
    }
    const moving = st.speed > 0.05 || lastStep.some((p) => p.v > 0.05 && T - p.T < AGE[1]);
    if (!moving && !wakeOn) return;
    wakeOn = moving;
    wake.uOn.value = moving ? 1 : 0;
    if (!moving) return;
    const [bx, bz] = bowOf(st);
    wake.P[0].value.set(bx, bz, T, st.speed);
    let x0 = bx, x1 = bx, z0 = bz, z1 = bz;
    lastStep.forEach((p) => {
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
    });
    wake.uNow.value = T;
    // the bow's segment and its wake's reach, now
    const bow: PathPoint = { x: bx, z: bz, T, v: st.speed };
    setRun(wake.S[0], bow, lastStep[0]);
    const r = segmentReach(bow, lastStep[0], T, T);
    wake.uBowR2.value = r < 0 ? -1 : r * r;
    // round the path, as far as the wake can spread from it (19.47 degrees of the path behind the bow)
    const spread = 0.36 * CRUISE * AGE[1] + 10;
    wake.uBound.value.set((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + spread);
  };
  // the field's rectangle: every place the bow comes to on the round (a second apart, under 3.2 m), and as far as
  // any wake reaches from there
  if (wake) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let T = 0; T <= period; T += 1) {
      const [x, z] = bowOf(stateAt(T));
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const m = REACH_MAX + 2 * CELL + 4;
    wake.area(x0 - m, z0 - m, x1 + m, z1 + m);
  }
  feed(now, stateAt(now));

  return {
    object: group,
    mount(ctx: IslandContext) {
      let last = Number.NaN;
      // for the checks, on the lab's pages only (not the site's): the clock, the crossing boat's state and world
      // place, the wake's uniforms, the shadows
      if (typeof location !== 'undefined' && location.pathname.startsWith('/lab/')) {
        (globalThis as any).__ferry = {
          clock: () => now,
          hold: (T: number | null) => { held = T; },
          stateAt,
          period,
          world: () => mesh.position.toArray(),
          wake: () => (wake ? { on: wake.uOn.value, bound: wake.uBound.value.toArray(), P: wake.P.map((p) => p.value.toArray()) } : null),
          // the field over a whole round: each step laid and read back; per cell where the wake can be (the older
          // path's reach, or within 45 m of the bow's segment's older end, more than it can reach) how many
          // candidates (count[SLOTS] includes those over), and the cells over SLOTS there, which take every
          // segment (then the field is put back as it was)
          fieldCheck: async () => {
            if (!wake) return null;
            const { target, nx, nz, x0, z0 } = wake.field;
            const count = [0, 0, 0, 0, 0], over: unknown[] = [];
            let reached = 0, steps = 0, overflow = 0;
            for (let k = 0; k * STEP < period; k++) {
              stepK = Number.NaN;
              feed(k * STEP + 0.5, stateAt(k * STEP + 0.5));
              wake.bake(ctx.renderer);
              const raw = (await ctx.renderer.readRenderTargetPixelsAsync(target, 0, 0, nx, nz)) as unknown as Uint16Array;
              const h = (i: number) => THREE.DataUtils.fromHalfFloat(raw[i]);
              const p1 = wake.P[1].value;
              for (let c = 0; c < nx * nz; c++) {
                const r = h(4 * c), a = h(4 * c + 3);
                const cx = x0 + ((c % nx) + 0.5) * CELL, cz = z0 + (Math.floor(c / nx) + 0.5) * CELL;
                if (!(r > 15.5) && Math.hypot(cx - p1.x, cz - p1.y) > 45) continue;
                const n = [r % 16, h(4 * c + 1), h(4 * c + 2), a % 16].filter((v) => v > 0.5).length;
                count[n]++;
                if (r > 15.5) reached++;
                if (a > 15.5) { overflow++; if (over.length < 6) over.push([k, Math.round(cx), Math.round(cz)]); }
              }
              steps++;
            }
            stepK = Number.NaN;
            feed(now, stateAt(now));
            wake.bake(ctx.renderer);
            return { steps, nx, nz, count, reached, overflow, over };
          },
          shadows: () => (shadows ? { hall: shadows.hall.mesh.visible, crossing: shadows.crossing.mesh.visible } : null),
        };
      }
      if (shadows) {
        // over the water's every sheet (its light at water + 0.5, its foam at + 0.75), under the mist (afterWater)
        shadows.hall.mesh.renderOrder = shadows.crossing.mesh.renderOrder = ctx.order.water + 0.9;
        // both shadows are in the reveal's compile whatever the sun, so the first one seen makes nothing
        ctx.forCompile(() => { const a = shadows.hall.compile(), b = shadows.crossing.compile(); return () => { a(); b(); }; });
        shadows.hall.set(hall.position.x, hall.position.z, hall.rotation.y);
        shadows.crossing.set(mesh.position.x, mesh.position.z, mesh.rotation.y);
      }
      // the older path's field laid now (unseen, before the reveal, so its pass's pipeline is made there), then
      // at each step (wake.bake, after feed)
      if (wake) { wake.bake(ctx.renderer); ctx.onDispose(() => wake.dispose()); }
      ctx.onFrame((_dt, t) => {
        if (held !== null) { now = held; offset = held - t; }
        else now = t + offset;
        // the sun runs with the island's morning, not the ferry's clock: the Hallstatt's shadow follows it
        if (shadows) shadows.hall.set(hall.position.x, hall.position.z, hall.rotation.y);
        if (now === last) { if (shadows) shadows.crossing.set(mesh.position.x, mesh.position.z, mesh.rotation.y); return; }
        last = now;
        const st = place(now);
        feed(now, st);
        if (wake) wake.bake(ctx.renderer);
        if (shadows) shadows.crossing.set(mesh.position.x, mesh.position.z, mesh.rotation.y);
      });
    },
  };
}
