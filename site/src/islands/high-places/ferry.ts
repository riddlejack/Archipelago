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
// foam, where the lace (water/lace.ts) is cut from it: under 0.12 it is dropped (eased in to 0.35), since the lace
// costs its whole pattern wherever the amount passes 0.012, so it runs only where the wash reads white. Drawn the same: with these tests and without them the hook differs by under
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
import { Fn, If, abs, cameraPosition, clamp, cos, dFdx, dFdy, dot, exp, float, fwidth, length, max, min, mix, normalize, positionLocal, positionWorld, pow, select, sin, smoothstep, sqrt, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { IslandContext, TslNode } from '../types';
import { touchOn } from '../touches/switch';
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
/** The wake's path: N points, STEP seconds apart; the bow is BOW metres ahead of the hull's centre. Its length is set
 *  by his frames of the boat under way (hallstatt-feb-20250224-001 to -006): in -005, from above and behind, the
 *  streaks and bands that break the mirror run from the stern out of the frame's edge, at least 2 boat lengths
 *  (20 m) as drawn and about 4 to 5 with the foreshortening; in -001 and -004 (the boat far off, small) none is seen
 *  past the stern. Taken as 6 boat lengths (120 m, 37 s at 3.2 m/s), not rounded up: 7 points, gone at 38 s (122 m): the
 *  wake fades from 12 s and is nought at 38 s (was 30 s and 110 s over 16 points: 350 m, 17 lengths). */
const N = 7;
const STEP = 8;
const BOW = 9.5;
/** The wake's steepness (peak slope) by the boat at cruise; its fall with distance (as (X0 / (X0 + x))^0.6, x metres
 *  behind the bow); its life (fade from, gone by), seconds. */
const SLOPE = 0.025;
const X0 = 30;
const AGE: [number, number] = [12, (N - 2) * STEP - 2];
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

/** The wake's uniforms and the surface's hook (WaterLook.slopes). */
export interface Wake {
  slopes: (xz: TslNode) => TslNode;
  /** the path's points, newest first: world x, z, the clock the bow was there, its speed */
  P: { value: THREE.Vector4 }[];
  /** per segment (P[i] to P[i + 1]): its run x, z, the inverse of its squared length, of its length */
  S: { value: THREE.Vector4 }[];
  /** per chunk of the older path (CHUNKS): its chord's start x, z and run x, z; the run's inverse squared length,
   *  how far the chunk strays from it, the square of how far its wake reaches from it (-1 for none) */
  C: { value: THREE.Vector4 }[];
  CX: { value: THREE.Vector4 }[];
  /** the square of how far the bow's segment's wake reaches (-1 for none) */
  uBowR2: { value: number };
  uNow: { value: number };
  /** the circle (x, z, radius) outside which nothing of the wake is drawn */
  uBound: { value: THREE.Vector3 };
  uOn: { value: number };
}

/** The path's older segments (1 to N - 2; 0 is the bow's) in fixed chunks of CHUNK, for the search and the wedge. */
const CHUNK = 3;
const CHUNKS: [number, number][] = [];
for (let i = 1; i < N - 1; i += CHUNK) CHUNKS.push([i, Math.min(i + CHUNK - 1, N - 2)]);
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
/** A chunk of the path (points i0 to i1) by its chord: how far its points stray from the chord, and how far its wake
 *  reaches from it (the largest of its segments' reach plus the stray; -1 for none). */
function chordOf(pts: PathPoint[], i0: number, i1: number, t0: number, t1: number) {
  let reach = -1;
  for (let i = i0; i < i1; i++) reach = Math.max(reach, segmentReach(pts[i], pts[i + 1], t0, t1));
  const ax = pts[i0].x, az = pts[i0].z, ex = pts[i1].x - ax, ez = pts[i1].z - az, l2 = ex * ex + ez * ez;
  let stray = 0;
  for (let i = i0 + 1; i < i1; i++) {
    const dx = pts[i].x - ax, dz = pts[i].z - az;
    const f = l2 > 1e-8 ? Math.min(Math.max((dx * ex + dz * ez) / l2, 0), 1) : 0;
    stray = Math.max(stray, Math.hypot(dx - ex * f, dz - ez * f));
  }
  return { ax, az, ex, ez, inv: l2 > 1e-8 ? 1 / l2 : 0, stray, reach: reach < 0 ? -1 : reach + stray + 0.5 };
}

/** The wake, made before the island's def so the surface finds its hook; null with ?ferry=off or ?wake=off. */
export function createWake(q: URLSearchParams, env: Env): Wake | null {
  if (!touchOn(q, 'ferry') || q.get('wake') === 'off') return null;
  const P = Array.from({ length: N }, () => uniform(new THREE.Vector4(0, 0, -1e4, 0)));
  const S = Array.from({ length: N - 1 }, () => uniform(new THREE.Vector4(1, 0, 1, 1)));
  const C = CHUNKS.map(() => uniform(new THREE.Vector4(0, 0, 0, 0)));
  const CX = CHUNKS.map(() => uniform(new THREE.Vector4(0, 0, -1, 0)));
  const uBowR2 = uniform(-1);
  const uNow = uniform(0);
  const uBound = uniform(new THREE.Vector3(0, 0, 0));
  const uOn = uniform(0);
  const F = (x: number): TslNode => float(x);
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
        const segment = (i: number) => {
          const d: TslNode = xz.sub(P[i].xy).toVar();
          const f: TslNode = clamp(dot(d, S[i].xy).mul(S[i].z), 0, 1).toVar();
          const lv: TslNode = d.sub(S[i].xy.mul(f)).toVar();
          const d2: TslNode = dot(lv, lv).toVar();
          const near: TslNode = d2.lessThan(bestD).toVar();
          bestD.assign(select(near, d2, bestD));
          bestT.assign(select(near, mix(P[i].z, P[i + 1].z, f), bestT));
          bestU.assign(select(near, mix(P[i].w, P[i + 1].w, f), bestU));
          bestB.assign(select(near, S[i].xy.mul(S[i].w), bestB));
          bestL.assign(select(near, lv, bestL));
        };
        // the bow's segment first, then each chunk's distance from its chord
        segment(0);
        const chord: TslNode[] = CHUNKS.map((_, k) => {
          const d: TslNode = xz.sub(C[k].xy);
          const e: TslNode = d.sub(C[k].zw.mul(clamp(dot(d, C[k].zw).mul(CX[k].x), 0, 1)));
          return dot(e, e).toVar();
        });
        // the wake's ground: within reach of the bow's segment or of a chunk's chord; nothing of the wake lies
        // outside, so a pixel there keeps the zero it would have got
        let ground: TslNode = bestD.lessThan(uBowR2);
        CHUNKS.forEach((_, k) => { ground = ground.or(chord[k].lessThan(CX[k].z)); });
        If(ground, () => {
          // the search: a chunk's segments are all within its stray of its chord, and the chord within its stray
          // of them, so the nearest lies in a chunk no farther (less its stray) than the nearest bound (plus); the
          // others are passed over. In order, as the plain loop, so the same segment wins a tie.
          const dc: TslNode[] = chord.map((c2) => sqrt(c2).toVar());
          let ub: TslNode = sqrt(bestD);
          CHUNKS.forEach((_, k) => { ub = min(ub, dc[k].add(CX[k].y)); });
          const reach: TslNode = ub.add(0.01).toVar();
          CHUNKS.forEach(([a, b], k) => {
            const lb: TslNode = dc[k].sub(CX[k].y).sub(0.01);
            If(lb.lessThanEqual(reach).and(lb.lessThanEqual(0).or(lb.mul(lb).lessThan(bestD))), () => {
              for (let i = a; i <= b; i++) segment(i);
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
          // (its faint tail is nought: white under 0.12 is dropped, eased in to 0.35. The lace that cuts foam from it
          // (water/lace.ts, froth) runs its whole pattern wherever the amount passes 0.012, so this way it runs only
          // where the wash reads white)
          const w: TslNode = clamp(wash.mul(max(dashed, burst)).mul(0.9), 0, 1).toVar();
          white.assign(w.mul(smoothstep(0.12, 0.35, w)));
          rough.assign(vec2(sin(dot(xz, vec2(1.7, 0.9)).add(uNow.mul(1.3))), cos(dot(xz, vec2(-0.8, 1.9)).sub(uNow.mul(1.1)))).mul(wash).mul(0.03));
        });
        const eL: TslNode = bestL.div(y);
        const world: TslNode = bestB.mul(local.x).add(eL.mul(local.y)).add(rough);
        out.assign(vec3(world.x, world.y, white));
        });
      });
      return out;
    })();
  return { slopes, P, S, C, CX, uBowR2, uNow, uBound, uOn };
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
  if (!touchOn(q, 'ferry')) return none;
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
      // the older segments' runs and their chunks' chords, good for this whole step
      for (let i = 1; i < N - 1; i++) setRun(wake.S[i], lastStep[i - 1], lastStep[i]);
      const pts = [lastStep[0], ...lastStep]; // pts[i] is P[i] (the bow's place is not read)
      CHUNKS.forEach(([a, b], j) => {
        const c = chordOf(pts, a, b + 1, k * STEP, (k + 1) * STEP);
        wake.C[j].value.set(c.ax, c.az, c.ex, c.ez);
        wake.CX[j].value.set(c.inv, c.stray, c.reach < 0 ? -1 : c.reach * c.reach, 0);
      });
    }
    const moving = st.speed > 0.05 || lastStep.some((p) => p.v > 0.05 && T - p.T < AGE[1]);
    if (!moving && !wakeOn) return;
    wakeOn = moving;
    wake.uOn.value = moving ? 1 : 0;
    if (!moving) return;
    const [bx, bz] = bowOf(st);
    wake.P[0].value.set(bx, bz, T, st.speed);
    let x0 = bx, x1 = bx, z0 = bz, z1 = bz;
    lastStep.forEach((p, i) => {
      wake.P[i + 1].value.set(p.x, p.z, p.T, p.v);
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
      ctx.onFrame((_dt, t) => {
        if (held !== null) { now = held; offset = held - t; }
        else now = t + offset;
        // the sun runs with the island's morning, not the ferry's clock: the Hallstatt's shadow follows it
        if (shadows) shadows.hall.set(hall.position.x, hall.position.z, hall.rotation.y);
        if (now === last) { if (shadows) shadows.crossing.set(mesh.position.x, mesh.position.z, mesh.rotation.y); return; }
        last = now;
        const st = place(now);
        feed(now, st);
        if (shadows) shadows.crossing.set(mesh.position.x, mesh.position.z, mesh.rotation.y);
      });
    },
  };
}
