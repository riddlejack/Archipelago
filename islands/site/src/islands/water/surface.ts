// The water's surface and its look (step 3b): one grid mesh over the solver's domain, a vertex per cell, lifted
// to eta in the vertex stage, and shaded as water: what lies under it seen through a column that takes red
// first, the sky mirrored by Fresnel's rule, the sun's glint, wind ripples that ride the flow.
//
// The waterline. A dry cell holds eta == zb, so a mesh lifted to eta alone would lie on the sand as a skin and
// meet it in a sawtooth. Instead:
//   a wet vertex stands at its eta; a dry vertex beside wet cells stands at their mean level (inside the
//   ground, where the depth test hides it), so the sheet runs level into the beach and the ground itself cuts it;
//   the pixel's level is the wet vertices' own (dry ones carry no weight), and its depth is that level less the
//   ground at the pixel, read from the island's heights at their full resolution;
//   coverage fades in between 4 mm and 4 cm of that depth, so the sheet is gone before it meets the ground.
//
// The picture, per pixel (all in scene-linear light, before the tone curve):
//   out = (under * mix(1, T (1 - F), cover) + cover * (scatter + F * sky + glint)) * (1 - foam) + foam * white
//   T        exp(-(absorption + scattering) * L), per channel (Beer-Lambert over the beam attenuation: what is
//            absorbed, and what is scattered out of the bed's picture, which the column's own colour replaces).
//            L is the light's path in the water: down from
//            the sun and back up to the eye, depth * (1 / cos(sun, refracted) + 1 / cos(view, refracted)).
//            The depth is the solver's own, exact over the ground: level less the heights under the pixel.
//   scatter  deep * E * (1 - T): what the column itself sends back, building toward the deep colour as the bed
//            is lost. E is the light arriving: the sun through the swell's own slope (and its shadow: the
//            engine's map, filtered as the ground's is) plus the sky.
//   F        Fresnel for water (0.02 head on), averaged over the slopes a pixel cannot resolve
//            (Bruneton, Neyret and Holzschuch 2010, "Real-time realistic ocean lighting": their fit).
//   sky      the island's drawn sky in the mirror direction: light.ts skyTexture's upper half, in closed form.
//            Its strength follows the island's sky light as the island changes it after the first frame (a dusk
//            over a day dome): with a dome, scene.environmentIntensity against its value then; without, the
//            fill's colour times its intensity against theirs then (SKY_K below). The sun follows ctx.sun.
//   glint    the sun in a GGX lobe as wide as the slopes inside the pixel, so it never aliases.
//   foam     the foam field's white water (foam.ts), cut into sheets, lace, threads and bubbles per pixel
//            (lace.ts), laid over the light inside the light's own draw (FOLD, round six); ?foam=old (and
//            ?shore=old) draws it as before, a third draw over the other two cut from the lace texture (FOAM, below).
//            Under foam the column is milky: T falls and `scatter` runs to the milk's colour.
//
// How `under` gets there (the route). `through`: two draws of the mesh, the first multiplying what is already
// in the frame by the transmittance (blend: zero, source colour), the second adding the light. Exact per
// channel, antialiased by the pass's own MSAA, the same on both backends, and no copy of the frame.
// The foam is laid over that with ordinary coverage (its colour times its coverage, plus what is there times
// the rest): by the light's draw itself, whose blend is then premultiplied over (FOLD: what is there times 1 - a, plus
// the light times 1 - a and the foam times a), so the two draws give what the three gave.
// `copy`: one draw that reads three's copy of the frame so far (viewportSharedTexture) at a place moved by the
// surface's slope: the bed's picture bends under the ripples. See the note at ROUTE below for which is used.
//
// The sheet and what it carries (8 October 2026). The mesh carries the water's height and nothing else. What
// the picture takes from the sea (its level, whether it is wet, the swell's slope, the flow, the foam over it)
// is worked out once a frame into two small textures, a texel for every vertex of the lattice (every second
// cell: FIELD below), and read at the pixel between its four texels. So the sheet's triangles can be as large
// as the height allows: under 4x MSAA a pixel is shaded once for every triangle that touches it, and a lattice
// of 1.25 m seen from the orbit ran the whole picture about 1.7 times a pixel. The veil and the light are drawn
// with the lattice's every vertex only where the bed is shallow (the surf, the beaches, round the stacks) and
// on the slab's border (walls.ts stands on those vertices), and with steps of 2 and 4 over deeper water, where
// the swell is long (sheetIndex below; ?wmesh=full draws every vertex, for measuring against). The foam's
// draw keeps the whole lattice and its own vertex stage: it is cut to where the foam is by other means.
//
// Slopes. The swell's, from eta at the solver's resolution (central differences, a cell either side). On it, wind
// ripples from one tiling texture of slopes (a sum of sines round the wind's bearing, built here) laid at two
// scales that travel downwind at their own speeds and are carried by the water's own velocity (two phases of
// the flow, cross-faded), under gusts that pass at the wind's speed. The texture's mips average slopes, and
// what they average away comes back as roughness, so a far pixel holds a broad glitter and a near one facets.
//
// The ripple layer (ripples.ts), while it is awake: its slopes are added to the swell's at every pixel (one
// filtered read of its drawn field), so the hand's waves catch the sky and the sun wherever they are; and its
// height is added to the sheet's at every vertex where the lattice is fine enough to carry it (a block at a step
// of 1 or 2, 1.25 or 2.5 m between vertices; the steps of 4 over the deepest water keep the swell's height and
// take the ripples by their slopes alone). Asleep, neither is read.
import {
  AddEquation,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  DataTexture,
  FloatType,
  HalfFloatType,
  LightingModel,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  NearestFilter,
  NoBlending,
  NoColorSpace,
  NodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  QuadMesh,
  RGBAFormat,
  RedFormat,
  RenderTarget,
  RepeatWrapping,
  SphereGeometry,
  SrcColorFactor,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  ZeroFactor,
} from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  abs,
  atan,
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  cos,
  dFdx,
  dFdy,
  dot,
  exp,
  float,
  floor,
  int,
  ivec2,
  length,
  log,
  log2,
  max,
  min,
  mix,
  mod,
  modelWorldMatrixInverse,
  normalize,
  output,
  positionLocal,
  positionWorld,
  pow,
  reflect,
  screenCoordinate,
  screenUV,
  select,
  sin,
  smoothstep,
  sqrt,
  texture,
  uniform,
  varyingProperty,
  vec2,
  vec3,
  vec4,
  vertexIndex,
  viewportSharedTexture,
} from 'three/tsl';
import type { IslandContext, TslNode, WaterLook } from '../types';
import { sceneSize } from '../renderer';
import { FOAM_MAX, LACE, foamingOf, laceTexture, type Foam } from './foam';
import { froth, type FrothLook } from './lace';
import type { Ripples } from './ripples';
import type { Mirror } from './mirror';
import { fadeToBackdrop, farSides, landCutSides, openFadeOf, seaCutMask, seaCutOf, seaIsFar, type Backdrop, type Draw } from './backdrop';
import type { Solver } from './solver';
import type { WindSea } from './windsea';
import { FORWARD, INDEX, bedTransmittance, makeNearRipples } from './light';
import { SWELL_N, SWELL_TILE, swellLee, type Past } from './past';

/** A cell is drawn as water when it holds more than this, metres. */
const WET = 1e-3;
/** Coverage fades in between these depths, metres (?shore=old; SHORE below for the new edge). */
const FADE: [number, number] = [0.004, 0.04];
/**
 * SHORE (round six, his review 6 on the jagged edge where water meets sand). What the
 * picture reads of the sea is kept a texel a cell (not a texel every second cell), and the level there is the sheet's
 * own: a wet cell's eta, a dry one beside the water at the mean of its wet neighbours', so the level between four
 * texels needs no weighing by wetness and the edge is where that level meets the island's heights at the pixel. The
 * water is there from EDGE_DEPTH of depth (a thinner film is the sand's own wetness), its coverage cut across one pixel (the depth's own change across it, never
 * less than EDGE_SOFT), so the line is a pixel wide at any distance and follows the beach's own contour.
 * `?shore=old` draws the edge as before (a texel every second cell, the wet share's ramp, FADE).
 */
const EDGE_DEPTH = 0.004;
const EDGE_SOFT = 0.0008;
/** SHORE: the smoothing of the level the picture reads (cells, and taps either side), so that the solver's front, a
 *  cell wet and the next dry, is a curve and not the cells' stairs; how far under its wet neighbours' level a dry
 *  cell's may lie; and the mark of a cell with no level (far from the water). */
const SHORE_SIGMA = 2.5;
const SHORE_TAPS = 7;
const SHORE_DROP = 0.3;
const SHORE_DRY = 0.005;
const NO_LEVEL = -1000;
/**
 * SHORE, the swash's high-water mark (October 28, his review: pale squares stepping along the wet sand as a swash
 * drains). The film a swash leaves on the sand (sand.ts: the memory
 * over 0.86 to 0.985, its first seconds) was cut from the cells' memory, which a cell keeps at 1 while the solver holds
 * 2 mm on it (foam.ts H_WET): at the top of a run-up the solver holds 2 to 4 mm on a ragged set of cells (0.78 m on
 * Australia) for seconds, which the picture does not draw (4 mm at the pixel: EDGE_DEPTH), so wherever drained cells
 * met them the film lay in squares cut along the cells' centres (shoreAt left the covered cells out of the four and
 * weighed the rest again), and read through the four as they are it drew their outline as stairs. Now the mark says
 * where the water has just been, at the pixel, as the edge says where it is: each texel of the shore's level keeps
 * the highest it has been, falling MARK_FALL a second once the water is below it, and a pixel whose ground lies
 * under that mark and is not under the water reads as the water left it a second ago (the film whole); any other
 * pixel past the edge, as eight seconds ago at the least (no film; the band and its sheen keep the cells' memory).
 * So the film lies behind the backwash with the beach's own contour, and draws back down the beach from the swash's
 * reach at MARK_FALL over the slope (0.4 m a second at 1 in 20). ?shoremark=off for before.
 */
const MARK_FALL = 0.02;
/** SHORE, the mark: the depth under it over which a pixel goes from no film to the film whole, metres. */
const MARK_SOFT = 0.004;
/** SHORE, the swash's line: (the depth over which it fades, metres; its strength where the front has no foam, as a
 *  share of where it has; its most). */
const LINE: [number, number, number] = [0.006, 0.35, 0.85];
/** SHORE: the roughness (GGX alpha squared) of water at the edge's depth, gone by 3 cm. */
const THIN_ROUGH = 0.12;
/** SHORE: how far over its ground the sheet stands in and beside thin water on a beach, metres (sheetY below). */
const SHEET_LIFT = 0.04;
/** Water's index, and what a head-on ray gives back: ((n - 1) / (n + 1))^2. */
const F0 = 0.02;
/** The ripple texture: texels a side, and the range its 8 bits hold, in units of its own rms slope. */
const RIPPLE = 256;
const RIPPLE_RANGE = 3;
/** Seconds one phase of the flow carries the ripples before it hands over to the other. */
const FLOW_PERIOD = 2.6;
/** Cells between the lattice's vertices: the sheet's finest triangles, and the texels of what the picture reads. */
const MESH_STRIDE = 2;
/** Lattice cells along the side of a block of the sheet: a block takes one step (sheetIndex). */
const BLOCK = 8;
/** Still water shallower than the first (metres, anywhere in a block or two cells round it) keeps every vertex;
 *  shallower than the second takes steps of 2, deeper steps of 4. Measured on Australia's sea at 60 s: the
 *  height a step of 2 loses is 13 to 24 cm (mean of a block's worst) where the bed is 1 to 3 m down and bores
 *  run, 2.7 cm at 4 to 8 m; a step of 4 loses 2.6 cm at 12 to 20 m (a sixth of a pixel from the orbit). */
const DEEP: [number, number] = [4, 12];
/** A block whose bed stands this far over the still level everywhere is never wet, and has no triangles. */
const NEVER_WET = 6;
/** FAR: how far the far sea's sheet reaches from the domain, metres (the far plane cuts it; past that, the bowl). */
const FAR_REACH = 60000;
/** FAR: over how many metres past the domain the wind sea's shelter goes over to open water's. */
const FAR_OPEN = 300;
/** FAR: the band over the open sides inside the domain, metres in from a side: the far sea alone over the first, then
 *  its share falling to none over the second. The slab's sea reads brighter than open water over its last 60 m or so
 *  before an open side, seen as low as the Enter's first seconds see it (where the solver draws it toward the swell
 *  coming in), and a band fading from the side itself let that through as a bright strip with a straight inner edge;
 *  the surf at the cape's cliffs lies 100 m and more in from the sides (measured at 0.15 and 0.22 of the descent). */
const FAR_BAND: [number, number] = [60, 60];
/** The same where the far sheet takes the swell and the bed (past.ts): the two are one sea, so the sheet comes in over
 *  the sponge's own width (solver.ts: 30 m, where the solver's sea is drawn to the incoming swell). */
const FAR_BAND_PAST: [number, number] = [6, 44];
/** Metres past the domain over which the far sheet's whitecaps thin out, by their number (a pixel holds one to about
 *  a kilometre). */
const FAR_CAPS: [number, number] = [200, 1100];
/** Metres past the domain over which the far sheet's footprint goes from the slab's water's own to 0.6 of the mean of
 *  a pixel's two ways across (which grows as the distance to the 1.5, not to the 2: each tile goes out over a long way,
 *  where it went in a line across the sea); and over which its wind sea and gusts are joined by a turned reading of
 *  each, so the tiles' own square stops showing; and over which the gusts even out towards the horizon. */
const FAR_SHARP = 1200;
const FAR_TURN: [number, number] = [100, 900];
const FAR_EVEN: [number, number] = [300, 3000];
/** Foam lies on water deeper than this: it fades in between these depths, metres. */
const FOAM_FADE: [number, number] = [0.002, 0.012];
/** Foam on sand the water has just left is drawn this far over the sand, metres; ground that stands more than
 *  the second over the lowest bed beside it is a wall and carries none. */
/** The least of the foam field the foam's draw shows: under it a pixel has no white water, and a triangle whose
 *  every pixel is under it is not drawn at all (the foam's vertex stage, the end of positionNode below). */
const FOAM_SEEN = 0.012;
const FILM_LIFT = 0.06;
const FILM_WALL = 0.6;
const FILM_REACH = 3;
/** SHELF: ground this far over the level no swash of the sea that draws at HALF (Australia's) reaches, metres: the
 *  highest cell of its beach the sea wets is 1.55 over it, the highest water at the rock's sides 0.75. */
const SHELF_REACH = 2;
/** The net is drawn out along the way its water has come: the directions it is laid in (over a half turn), how
 *  many times longer than wide its drawn-out size is, the metres of travel under which the swell's own heading
 *  stands in for the water's, and how far the axis wanders from place to place, radians at the most. */
const DRAW_BINS = 8;
const DRAW = 2.6;
const DRAW_REST = 0.6;
const DRAW_WANDER = 0.6;
/** The net's sizes, coarse to fine: the strength of each one's lines. */
const NET: [number, number, number, number] = [1, 1, 0.5, 0.35];
/** The level the net is cut at, for the thinnest foam and for the thickest (a size's lines stand while the
 *  level is under its weight), and the amounts of foam those are: a line between. */
const CUT: [number, number] = [1.15, 0.08];
const CUT_AT: [number, number] = [0.12, 1.13];
/** A size's waves give way to its mean between these many texels of it a pixel (as powers of two). */
const KEPT: [number, number] = [1.2, 3.4];
/** Foam's shade in the sun: where it is thin and where it is dense (1 is the foam's own albedo). */
const BODY: [number, number] = [0.56, 0.8];
/** The amounts of foam between which its share of the water runs from none to all. */
const SHARE: [number, number] = [0.1, 1.15];
/** How much of the water a dense foam's veil of small bubbles hides between its streaks. */
const VEIL = 0.4;
/** How much of the water's own colour gives way to the milk under thick foam. */
const MILK = 0.9;
/** How far the film's clouded water is paled from the deep colour toward the milk (foam.ts FILM). */
const FILM_PALE = 0.35;
/** The surface's own polish, as a GGX alpha squared: what is left when every ripple is resolved. */
const POLISH = 0.0009;

/**
 * ROUTE. 'through', unless the address says ?water=copy (kept for looking at; WebGPU only was tried).
 * The copy route was built and measured first (4000x2400, WebGPU, tier 0, the default orbit, 8 October 2026):
 * its frame took about twice the through route's (medians 15 to 19 ms against 9 ms on a shared GPU, where no
 * water at all took 5). three's copy in the middle of a pass has to end the 4x MSAA half-float pass, resolve
 * and store it, copy the resolve, and load every sample back. It also has no scene depth to test its moved
 * sample against (the pass's depth is multisampled and cannot be read while it is drawn into), so a sample is
 * only known to be under water by the island's heights. So the bed's picture is tinted, not bent.
 */
type Route = 'through' | 'copy';
type Part = 'veil' | 'light' | 'whole' | 'foam' | 'comp';
/** How each draw composes with the frame (backdrop.ts). ('comp', HALF: never handed to the backdrop itself; the
 *  light's draw it lays on was.) */
const BLEND_OF: Record<Part, Draw> = { veil: 'multiply', light: 'add', whole: 'whole', foam: 'over', comp: 'over' };
/** HALF: the layer the light's draw is moved to, which only the half pass's camera sees (and the lights, so that the
 *  draw takes the sun's shadow there as in the scene). */
const HALF_LAYER = 30;
/** HALF: how much the read's contrast-adaptive sharpen adds after its Catmull-Rom (renderer.ts SHARPEN's). */
const HALF_SHARPEN = 0.25;
/**
 * HALF, the mark (November 6, Australia; his review 6: "the way the water hits the sand is insane rn... its a jagged
 * line", still there from his start view: at the Dell a regular sawtooth along the swash's edge, pale teeth 6 px wide
 * every 12 px; at the laptop the same a CSS pixel high). The light's draw lays nothing where its water's coverage is 0
 * (the sheet stands a few centimetres over the sand past the edge, SHEET_LIFT), so such a texel read (0, 0, 0, 1) in
 * its target, as one it never reached does, and the read's EDGES (below) took it for the sheet's outline and filled it
 * from its drawn neighbours: along every waterline on the sand the water's light came a half-resolution texel further
 * out, whole, in its blocks, and with no veil under it (pale squares stepping along a sloped line once every 1 / slope
 * texels). Now every texel the draw reaches carries this much light more, taken off again by the read, so a texel with
 * no water is still a drawn one and only the sheet's true outline is filled. (In half floats 1e-4 is a normal number;
 * on the water's own light it is under the format's step.) ?halfmark=0 as before.
 */
const HALF_MARK = 1e-4;
/** HALF, EDGES: the twelve texels round the four nearest (offsets from the first of them), read along the outline. */
const HALF_RING: readonly (readonly [number, number])[] = [
  [-1, -1], [0, -1], [1, -1], [2, -1], [-1, 0], [2, 0], [-1, 1], [2, 1], [-1, 2], [0, 2], [1, 2], [2, 2],
];

export interface WaterSurface {
  mesh: Mesh;
  /** The foam field at a world (x, z) as foam.at gives it, but its wetness memory (.y) at the pixel: 1 as far as
   *  the water's own edge at `ground` (the island's height there), and past it the memory of the cells the water has
   *  left (SHORE: the head of this file). No derivatives: a ground may read it inside a branch. */
  shoreAt: (xz: TslNode, ground: TslNode) => TslNode;
  /** SHORE: (the water's depth, its mark's height) over a ground of height `ground` at the pixel (shoreEdgeAt). */
  shoreEdgeAt: (xz: TslNode, ground: TslNode) => TslNode;
  /** The ground at a world (x, z): the island's heights at their full resolution, between their four samples (loads,
   *  no derivatives). The bed's bake (bedbake.ts) lays it into its alpha. */
  groundAt: (xz: TslNode) => TslNode;
  /** HALF: draws the light's draw into its own target from this frame's camera (nothing when `look.half` is off). The
   *  engine calls it before the scene's pass, after the frame's hooks (water/index.ts beforeScene). */
  beforeScene: () => void;
  dispose: () => void;
}

/** The look with the lab's overrides on it, for fitting a look to a photograph without editing the island:
 *  ?absorption=r,g,b (per metre), ?scattering=b (per metre), ?deep=rrggbb. Used by the surface and the cut walls. */
export function lookLab(l: WaterLook | undefined, query: URLSearchParams): WaterLook | undefined {
  const nums = (k: string): number[] | null => {
    const v = query.get(k)?.split(',').map(Number);
    return v && v.length > 0 && v.every(Number.isFinite) ? v : null;
  };
  const a = nums('absorption');
  const b = nums('scattering');
  const d = query.get('deep');
  if (!(a && a.length === 3) && !b && !(d && /^[0-9a-f]{6}$/i.test(d))) return l;
  return {
    ...l,
    ...(a && a.length === 3 ? { absorption: [a[0], a[1], a[2]] as [number, number, number] } : {}),
    ...(b ? { scattering: b[0] } : {}),
    ...(d && /^[0-9a-f]{6}$/i.test(d) ? { deep: parseInt(d, 16) } : {}),
  };
}

/** The look's numbers with their defaults (types.ts, WaterLook). */
function lookOf(l: WaterLook | undefined) {
  return {
    absorption: l?.absorption ?? [0.5, 0.16, 0.09],
    scattering: l?.scattering ?? 0,
    near: l?.near ?? (l?.scattering ?? 0) > 0,
    deep: new Color(l?.deep ?? 0x2f5b8a),
    crest: l?.crest ?? 0.3,
    slope: l?.ripple?.slope ?? 0.13,
    tiles: l?.ripple?.tiles ?? [23, 5.3],
    wind: l?.wind ?? { speed: 3, from: 0 },
    refraction: l?.refraction ?? 1,
    foam: new Color(l?.foam ?? 0xeef1ee),
    milk: new Color(l?.milk ?? 0xa9d2d0),
    lace: l?.lace?.tiles ?? ([32, 11, 3.6] as [number, number, number]),
    warp: l?.lace?.warp ?? 0.7,
    thinRough: l?.thinRough ?? THIN_ROUGH,
  };
}

/**
 * Slopes of a wind-ruffled surface that tiles: 104 sines whose wave vectors are whole numbers of cycles a tile
 * (4 to 36), within about half a radian of the wind's heading, each with its own share of the slope's variance.
 * R and G hold d/dx and d/dz in units of the pattern's rms slope (0.5 is level), B its height.
 */
function rippleTexture(heading: [number, number]): DataTexture {
  const N = RIPPLE;
  const sx = new Float32Array(N * N);
  const sz = new Float32Array(N * N);
  const hh = new Float32Array(N * N);
  let seed = 20260317;
  const rnd = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const wind = Math.atan2(heading[1], heading[0]);
  for (let c = 0; c < 104; c++) {
    // more of the variance in the longer waves, a tail of short ones
    const cycles = 4 * Math.pow(9, Math.pow(rnd(), 1.5));
    // about half a radian either side of the wind (three uniforms make a bell)
    const off = (rnd() + rnd() + rnd() - 1.5) * 1.1;
    // no two components alike: a Rayleigh-like share each
    const share = Math.sqrt(-Math.log(1 - 0.98 * rnd()));
    const kx = Math.round(cycles * Math.cos(wind + off));
    const kz = Math.round(cycles * Math.sin(wind + off));
    const k = Math.hypot(kx, kz);
    const phase = rnd() * 2 * Math.PI;
    if (k < 1) continue;
    const step = (2 * Math.PI * kx) / N;
    const cs = Math.cos(step);
    const sn = Math.sin(step);
    for (let j = 0; j < N; j++) {
      const p0 = (2 * Math.PI * kz * j) / N + phase;
      let co = Math.cos(p0);
      let si = Math.sin(p0);
      const row = j * N;
      for (let i = 0; i < N; i++) {
        sx[row + i] += ((share * kx) / k) * co;
        sz[row + i] += ((share * kz) / k) * co;
        hh[row + i] += (share * si) / k;
        const c2 = co * cs - si * sn;
        si = si * cs + co * sn;
        co = c2;
      }
    }
  }
  let m2 = 0;
  let h2 = 0;
  for (let q = 0; q < N * N; q++) {
    m2 += sx[q] * sx[q] + sz[q] * sz[q];
    h2 += hh[q] * hh[q];
  }
  const ks = 1 / Math.sqrt(m2 / (N * N));
  const kh = 1 / Math.sqrt(h2 / (N * N));
  const data = new Uint8Array(N * N * 4);
  const pack = (v: number): number => Math.max(0, Math.min(255, Math.round((0.5 + v / (2 * RIPPLE_RANGE)) * 255)));
  for (let q = 0; q < N * N; q++) {
    data[4 * q] = pack(sx[q] * ks);
    data[4 * q + 1] = pack(sz[q] * ks);
    data[4 * q + 2] = pack(hh[q] * kh);
    data[4 * q + 3] = 255;
  }
  const t = new DataTexture(data, N, N, RGBAFormat, UnsignedByteType);
  t.name = 'water ripples';
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** The lighting model of a material that only wants the sun's shadow from the engine's lights: the picture is `shade(sun)`. */
class WaterLight extends LightingModel {
  private readonly lit: TslNode;
  constructor(private readonly shade: (sun: TslNode) => TslNode) {
    super();
    this.lit = float(1).toVar('waterSun');
  }
  direct(input: Parameters<LightingModel['direct']>[0]): void {
    const shadow = (input as unknown as { lightNode: { shadowNode: TslNode | null } }).lightNode.shadowNode;
    if (shadow !== null) this.lit.mulAssign(shadow);
  }
  finish(input: Parameters<LightingModel['finish']>[0]): void {
    (input as unknown as { context: { outgoingLight: TslNode } }).context.outgoingLight.rgb.assign(this.shade(this.lit));
  }
}

/**
 * The veil's and the light's triangles over a lattice of mx by my vertices: per block of BLOCK cells a step
 * (`step`: 0 none, 1 every vertex, 2 or 4), as slab.ts groundIndex does it for the ground. A cell of a block
 * that meets one with a shorter step is a fan from its middle vertex to every vertex the neighbour has on the
 * shared side: no T-junction. A stepped block is never on the border, so it has four neighbours.
 */
function sheetIndex(mx: number, my: number, step: Uint8Array): Uint32Array {
  const cx = mx - 1;
  const cz = my - 1;
  const bx = Math.ceil(cx / BLOCK);
  const bz = Math.ceil(cz / BLOCK);
  const idx = new Uint32Array(cx * cz * 6);
  let o = 0;
  // (the split of the whole lattice's cells, so a block at step 1 is the sheet it was)
  const quad = (a: number, b: number, c: number, d: number): void => {
    idx[o++] = a; idx[o++] = c; idx[o++] = b;
    idx[o++] = b; idx[o++] = c; idx[o++] = d;
  };
  const ring: number[] = [];
  for (let q = 0; q < bz; q++) {
    for (let p = 0; p < bx; p++) {
      const s = step[q * bx + p];
      if (s === 0) continue;
      const i0 = p * BLOCK;
      const j0 = q * BLOCK;
      if (s === 1) {
        const i1 = Math.min(cx, i0 + BLOCK);
        const j1 = Math.min(cz, j0 + BLOCK);
        for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) quad(j * mx + i, j * mx + i + 1, (j + 1) * mx + i, (j + 1) * mx + i + 1);
        continue;
      }
      // (a neighbour with no triangles asks nothing of the shared side)
      const side = (n: number): number => Math.min(s, step[n] || s);
      const west = side(q * bx + p - 1);
      const east = side(q * bx + p + 1);
      const north = side((q - 1) * bx + p);
      const south = side((q + 1) * bx + p);
      for (let v = 0; v < BLOCK; v += s) {
        for (let u = 0; u < BLOCK; u += s) {
          const i = i0 + u;
          const j = j0 + v;
          const eW = u === 0 ? west : s;
          const eE = u + s === BLOCK ? east : s;
          const eN = v === 0 ? north : s;
          const eS = v + s === BLOCK ? south : s;
          if (eW === s && eE === s && eN === s && eS === s) {
            quad(j * mx + i, j * mx + i + s, (j + s) * mx + i, (j + s) * mx + i + s);
            continue;
          }
          // round the cell the way its two triangles go: down the west side, along the south, up the east, back along the north
          ring.length = 0;
          for (let t = 0; t < s; t += eW) ring.push((j + t) * mx + i);
          for (let t = 0; t < s; t += eS) ring.push((j + s) * mx + i + t);
          for (let t = 0; t < s; t += eE) ring.push((j + s - t) * mx + i + s);
          for (let t = 0; t < s; t += eN) ring.push(j * mx + i + s - t);
          const middle = (j + s / 2) * mx + i + s / 2;
          for (let k = 0; k < ring.length; k++) {
            idx[o++] = middle; idx[o++] = ring[k]; idx[o++] = ring[(k + 1) % ring.length];
          }
        }
      }
    }
  }
  return idx.slice(0, o);
}

export function makeSurface(ctx: IslandContext, solver: Solver, foam: Foam, foaming = true, ripples: Ripples | null = null, windsea: WindSea | null = null, reflection: Mirror['colour'] | null = null, backdrop: Backdrop | null = null, past: Past | null = null): WaterSurface {
  const { nx, ny, dx } = solver;
  // the solver's domain (the whole slab unless `water.domain`): its size and its -x, -z corner
  const W = nx * dx;
  const D = ny * dx;
  const [OX, OZ] = solver.origin;
  const SW = ctx.slab.width;
  const SD = ctx.slab.depth;
  // the ground's grid under the water: the heights', or with the sea past the slab (past.ts) those padded by its seabed
  const GW = past ? past.bed.width : SW;
  const GD = past ? past.bed.depth : SD;
  const wide = past?.spec.wide ?? null;
  const look = lookOf(lookLab(ctx.def.water?.look, ctx.query));
  const ownSlopes = ctx.def.water?.look?.slopes ?? null;
  const route: Route = ctx.query.get('water') === 'copy' ? 'copy' : 'through';
  const shoreOld = ctx.query.get('shore') === 'old';
  // FOLD (round six): the foam drawn per pixel (lace.ts) inside the light's draw, so there is no third draw; ?shore=old
  // (today's sea whole) and ?foam=old (the new edge, the old foam: its own draw and the lace texture) keep the old
  const foamOld = shoreOld || ctx.query.get('foam') === 'old';
  const fold = foaming && !foamOld;
  // HALF (the head of this file): the light's draw at a share of the scene pass's pixels along each side, in a target
  // of its own (`look.half`; only with the foam folded in and the `through` route)
  const halfAt = fold && route === 'through' ? Math.min(1, Math.max(0, ctx.def.water?.look?.half ?? 0)) : 0;
  const half = halfAt > 0 && halfAt < 1;
  // HALF_MARK (lab: ?halfmark=0, the light's texels with no water read as never drawn, as before)
  const halfMark = half && ctx.query.get('halfmark') !== '0';
  // AB (lab, ?auwater=ab on Australia): the light's draw both ways, and the wind sea's lean reads behind a uniform, so
  // one page can be timed both ways by turns (window.__auwater.set; the shared GPU's load drifts between page loads)
  const ab = half && ctx.query.get('auwater') === 'ab';
  const uLeanAB = uniform(1);
  const debugDraw = ctx.query.get('waterdebug');
  /** (lab: ?waterterm=bed|column|mirror|glint|none draws one term of the picture alone, the foam left out, for
   *  measuring what each sends: bed = the frame under the water times the veil, the light adding nothing) */
  const term = ctx.query.get('waterterm');
  const F = (x: number): TslNode => float(x);

  // ---- the lattice: a vertex at the centre of every `stride`-th cell (and of the last), the outermost ring moved
  // out to the slab's edge. Slopes are still the solver's own, cell to cell; only the sheet's facets are wider.
  const stride = MESH_STRIDE;
  const mx = Math.ceil((nx - 1) / stride) + 1;
  const my = Math.ceil((ny - 1) / stride) + 1;
  // what the picture reads (SHORE): a texel a cell, or (?shore=old) a texel a lattice vertex
  const fstride = shoreOld ? stride : 1;
  const fmx = Math.ceil((nx - 1) / fstride) + 1;
  const fmy = Math.ceil((ny - 1) / fstride) + 1;
  const pos = new Float32Array(mx * my * 3);
  for (let jm = 0; jm < my; jm++) {
    const j = Math.min(jm * stride, ny - 1);
    const z = j === 0 ? OZ : j === ny - 1 ? OZ + D : (j + 0.5) * dx + OZ;
    for (let im = 0; im < mx; im++) {
      const i = Math.min(im * stride, nx - 1);
      const k = 3 * (jm * mx + im);
      pos[k] = i === 0 ? OX : i === nx - 1 ? OX + W : (i + 0.5) * dx + OX;
      pos[k + 2] = z;
    }
  }
  const idx = new Uint32Array((mx - 1) * (my - 1) * 6);
  let o = 0;
  for (let j = 0; j < my - 1; j++) {
    for (let i = 0; i < mx - 1; i++) {
      const a = j * mx + i;
      idx[o++] = a;
      idx[o++] = a + mx;
      idx[o++] = a + 1;
      idx[o++] = a + 1;
      idx[o++] = a + mx;
      idx[o++] = a + mx + 1;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(pos, 3));
  geometry.setIndex(new BufferAttribute(idx, 1));
  // how much of the ripple layer's height a vertex takes: all of it unless a block it belongs to is drawn at a
  // step of 4 (or has no triangles); set from the steps below
  const fineness = new Float32Array(mx * my).fill(1);
  const fineAttr = new BufferAttribute(fineness, 1);
  geometry.setAttribute('rippleFine', fineAttr);
  // the veil's and the light's triangles (the head of this file; sheetIndex): a step for every block, by its bed
  let lean = geometry;
  if (ctx.query.get('wmesh') !== 'full') {
    const bx = Math.ceil((mx - 1) / BLOCK);
    const bz = Math.ceil((my - 1) / BLOCK);
    const step = new Uint8Array(bx * bz);
    for (let q = 0; q < bz; q++) {
      for (let p = 0; p < bx; p++) {
        let top = -Infinity;
        let low = Infinity;
        const i1 = Math.min(nx - 1, (p + 1) * BLOCK * stride + 2);
        const j1 = Math.min(ny - 1, (q + 1) * BLOCK * stride + 2);
        for (let j = Math.max(0, q * BLOCK * stride - 2); j <= j1; j++) {
          for (let i = Math.max(0, p * BLOCK * stride - 2); i <= i1; i++) {
            const b = solver.bed[j * nx + i];
            if (b > top) top = b;
            if (b < low) low = b;
          }
        }
        const border = p === 0 || q === 0 || p === bx - 1 || q === bz - 1;
        const still = solver.level - top;
        step[q * bx + p] = low > solver.level + NEVER_WET ? 0 : border || still < DEEP[0] ? 1 : still < DEEP[1] ? 2 : 4;
      }
    }
    lean = new BufferGeometry();
    lean.setAttribute('position', geometry.getAttribute('position'));
    lean.setIndex(new BufferAttribute(sheetIndex(mx, my, step), 1));
    for (let jm = 0; jm < my; jm++) {
      for (let im = 0; im < mx; im++) {
        let w = 1;
        for (let q = Math.max(0, Math.floor((jm - 1) / BLOCK)); q <= Math.min(bz - 1, Math.floor(jm / BLOCK)); q++) {
          for (let p = Math.max(0, Math.floor((im - 1) / BLOCK)); p <= Math.min(bx - 1, Math.floor(im / BLOCK)); p++) {
            const st = step[q * bx + p];
            if (st === 0 || st > 2) w = 0;
          }
        }
        fineness[jm * mx + im] = w;
      }
    }
    lean.setAttribute('rippleFine', fineAttr);
  }

  // ---- the ground under the pixel: the island's heights as they are (the solver's bed is coarser)
  const hf = ctx.heightfield;
  const fw = past ? past.bed.nx : hf ? hf.nx : nx + 1;
  const fh = past ? past.bed.nz : hf ? hf.nz : ny + 1;
  let fine: Float32Array;
  if (past) fine = past.bed.y;
  else if (hf) fine = hf.y;
  else {
    fine = new Float32Array(fw * fh);
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) fine[j * fw + i] = ctx.heightAt((i / (fw - 1) - 0.5) * SW, (j / (fh - 1) - 0.5) * SD);
  }
  const fineTex = new DataTexture(fine, fw, fh, RedFormat, FloatType);
  fineTex.name = 'water ground';
  fineTex.minFilter = fineTex.magFilter = NearestFilter;
  fineTex.generateMipmaps = false;
  fineTex.needsUpdate = true;
  const G: TslNode = texture(fineTex);
  /** The ground at a world (x, z): the heights between their four samples. */
  const groundAt = (xz: TslNode): TslNode => {
    const u: TslNode = clamp(xz.x.div(GW).add(0.5).mul(fw - 1), 0, fw - 1).toVar();
    const v: TslNode = clamp(xz.y.div(GD).add(0.5).mul(fh - 1), 0, fh - 1).toVar();
    const i0: TslNode = clamp(floor(u), 0, fw - 2).toVar();
    const j0: TslNode = clamp(floor(v), 0, fh - 2).toVar();
    const fx = u.sub(i0);
    const fy = v.sub(j0);
    const a: TslNode = ivec2(int(i0), int(j0)).toVar();
    const g00 = G.load(a).r;
    const g10 = G.load(a.add(ivec2(1, 0))).r;
    const g01 = G.load(a.add(ivec2(0, 1))).r;
    const g11 = G.load(a.add(ivec2(1, 1))).r;
    return mix(mix(g00, g10, fx), mix(g01, g11, fx), fy);
  };

  // ---- the wind and the ripples
  // The slab's -z faces `up`; a bearing b is the direction (sin(b - up), -cos(b - up)) in (x, z).
  const up = ctx.def.heights?.meta.up_bearing_deg ?? ctx.def.extent?.upBearingDeg ?? 0;
  const toward = ((look.wind.from + 180 - up) * Math.PI) / 180;
  const heading: [number, number] = [Math.sin(toward), -Math.cos(toward)];
  const rippleTex = rippleTexture(heading);
  // the near ripples and the light they focus on the bed (light.ts): where the look asks for them (look.near: by default
  // a sea that scatters, whose bed shows through clear shallows: Australia; ?near=on anywhere) and there is a wind sea,
  // whose residual and finest tile they hold; not with ?shore=old (today's sea whole), ?light=old (the sea before round
  // six's light) or ?near=off. Jack approved them on Australia's shallows (October 12); on Sand to sea's deep blue the
  // caustic net read as a web drawn over opaque water, and High places' lake built them at almost no amplitude.
  // (lab: ?nearwater=off leaves the near ripples out and keeps the engine's near shadow maps, which ?near=off also drops)
  const nearAsked = (ctx.query.get('near') === 'on' || (look.near && ctx.query.get('near') !== 'off')) && ctx.query.get('nearwater') !== 'off';
  const near =
    windsea && nearAsked && !shoreOld && ctx.query.get('light') !== 'old' ? makeNearRipples(heading, [windsea.residual, windsea.mss[windsea.mss.length - 1] ?? 0]) : null;
  const caustics = near !== null && ctx.query.get('caustics') !== 'off';
  /** FORWARD times the look's scattering (light.ts): not with ?shore=old, ?light=old or ?forward=off */
  const forward = shoreOld || ctx.query.get('light') === 'old' || ctx.query.get('forward') === 'off' ? 0 : FORWARD * look.scattering;
  const RIP: TslNode = texture(rippleTex);
  const laceTex = laceTexture();
  const LAC: TslNode = texture(laceTex);
  const plainFoam = ctx.query.get('lace') === 'off';
  const [tileA, tileB] = look.tiles;
  // the second scale is the first turned, so the two never line up
  const turn = 0.31;
  const cB = Math.cos(turn);
  const sB = Math.sin(turn);
  // each scale travels downwind at about the speed of its own middle wavelength, sqrt(g L / 2 pi), a tenth of a tile
  const speedA = Math.sqrt((9.81 * tileA * 0.1) / (2 * Math.PI));
  const speedB = Math.sqrt((9.81 * tileB * 0.1) / (2 * Math.PI));
  const gustTile = 190;
  // the swell's heading, as an axis at twice its angle (for the foam's drawing out)
  const swellFrom = ctx.def.water?.swell?.from;
  const going = swellFrom === undefined ? toward : ((swellFrom + 180 - up) * Math.PI) / 180;
  const travel2: [number, number] = [Math.sin(going) ** 2 - Math.cos(going) ** 2, -2 * Math.sin(going) * Math.cos(going)];

  // ---- what changes frame by frame
  const uSun = uniform(new Vector3(1, 1, 1));
  const uSunDir = uniform(new Vector3(0, 1, 0));
  const uSunPath = uniform(1.2);
  const uDriftA = uniform(new Vector2());
  const uDriftB = uniform(new Vector2());
  const uDriftG = uniform(new Vector2());
  /** (seconds into phase 0, seconds into phase 1, both about their middles; weight of phase 0; spare). */
  const uFlow = uniform(new Vector4(0, 0, 1, 0));
  /** 1 while the fine scale is laid, and while the bed's picture is bent (tiers shed them). */
  const uFine = uniform(1);
  const uBend = uniform(1);
  /** 1 while the lace's finest scale is cut (tiers shed it; the foam itself stays). */
  const uLaceFine = uniform(1);
  const sunColour = new Color();
  /** SKY_K: the sky's strength against the island's own at its first frame, per channel (1 until then). */
  const uSkyK = uniform(new Vector3(1, 1, 1));
  /** PAST: the fill's light on level ground, and the share of the sky's the ground is lit with, as the drawn bed has them */
  const uBedFill = uniform(new Vector3(0, 0, 0));
  const uBedSky = uniform(1);
  const domed = ctx.sky.shown !== null;
  /** (lab: ?skyfollow=off holds the sky at its strength as mounted, as before round three's dusk) */
  const skyHeld = ctx.query.get('skyfollow') === 'off';
  let skyRef: [number, number, number] | null = null;
  const skyNow = (): [number, number, number] => {
    if (domed) {
      const e = ctx.scene.environmentIntensity;
      return [e, e, e];
    }
    const f = ctx.fill;
    return [f.color.r * f.intensity, f.color.g * f.intensity, f.color.b * f.intensity];
  };
  const wrap = (v: number): number => v - Math.floor(v);
  const perFrame = (): void => {
    const t = solver.time;
    sunColour.copy(ctx.sun.color).multiplyScalar(ctx.sun.intensity);
    uSun.value.set(sunColour.r, sunColour.g, sunColour.b);
    if (past) {
      uBedFill.value.set(ctx.fill.color.r, ctx.fill.color.g, ctx.fill.color.b).multiplyScalar(ctx.fill.intensity / Math.PI);
      uBedSky.value = skyRef ? skyRef[0] : ctx.scene.environmentIntensity;
    }
    uSunDir.value.copy(ctx.sunDirection).normalize();
    // the sun's path down to a metre of depth, after Snell: 1 / cos of the refracted ray; never more than 2.5 m
    const sinT = Math.sqrt(Math.max(0, 1 - uSunDir.value.y * uSunDir.value.y)) / INDEX;
    uSunPath.value = Math.min(2.5, 1 / Math.sqrt(1 - sinT * sinT));
    uDriftA.value.set(wrap((heading[0] * speedA * t) / tileA), wrap((heading[1] * speedA * t) / tileA));
    // the fine scale lies in its own turned frame
    const bx = (cB * heading[0] - sB * heading[1]) * speedB * t;
    const bz = (sB * heading[0] + cB * heading[1]) * speedB * t;
    uDriftB.value.set(wrap(bx / tileB), wrap(bz / tileB));
    uDriftG.value.set(wrap((heading[0] * look.wind.speed * t) / gustTile), wrap((heading[1] * look.wind.speed * t) / gustTile));
    const p0 = wrap(t / FLOW_PERIOD);
    const p1 = wrap(t / FLOW_PERIOD + 0.5);
    uFlow.value.set((p0 - 0.5) * FLOW_PERIOD, (p1 - 0.5) * FLOW_PERIOD, 1 - Math.abs(2 * p0 - 1), 0);
    near?.update(t);
  };
  perFrame();
  const stopFrame = ctx.onFrame(() => {
    // the reference is taken on the first drawn frame, after the island's build has set its light
    const now = skyNow();
    if (!skyRef) skyRef = now;
    if (skyHeld) return void perFrame();
    const k = (i: number): number => (skyRef![i] > 1e-6 ? now[i] / skyRef![i] : 1);
    uSkyK.value.set(k(0), k(1), k(2));
    perFrame();
  });
  // The two tiling textures' anisotropy is the mount's tier's and stays (as ground.ts's maps): three takes a
  // sampler's new anisotropy only with the texture's new version, which uploads it again and makes its mips, a
  // stutter at every step of the governor (core3-load, 8 October 2026). Set before either is first drawn.
  rippleTex.anisotropy = ctx.governor.tier >= 2 ? 1 : 8;
  laceTex.anisotropy = ctx.governor.tier >= 2 ? 2 : 8;
  const setTier = (tier: number): void => {
    uBend.value = tier >= 1 ? 0 : 1;
    uFine.value = tier >= 1 ? 0 : 1;
    uLaceFine.value = tier >= 1 ? 0 : 1;
    if (near) (near.on as unknown as { value: number }).value = tier >= 2 ? 0 : 1;
  };
  if (ctx.governor.tier !== 0) setTier(ctx.governor.tier);
  // (lab: ?nearon=0 keeps the near ripples' shader text but runs none of it, for timing the code's presence alone)
  if (near && ctx.query.get('nearon') === '0') (near.on as unknown as { value: number }).value = 0;
  const stopTier = ctx.governor.onChange((tier) => setTier(tier));

  // ---- the sky the water mirrors. With a dome (sky.ts: `def.sky`, or the lab's ?sky=<name>), the dome itself in
  // the mirror direction (ctx.sky.at), and the light it lays on the water its own mean over the upper half,
  // weighed by the cosine (SKY_MEAN, a pass of one texel a frame, so it follows the sun's glow). Without one,
  // light.ts skyTexture's upper half in closed form (the island's own colours, or its fill's), as before.
  const domeSky = ctx.sky.shown !== null;
  const skySpec = ctx.def.light?.sky;
  const fillSky = new Color(ctx.def.light?.fill?.sky ?? 0xbdd3f2);
  const zenith = new Color(skySpec ? (skySpec.zenith ?? 0x5473a3) : fillSky);
  const horizon = new Color(skySpec ? (skySpec.horizon ?? 0x94a3b5) : fillSky);
  const skyK = skySpec ? (skySpec.intensity ?? 1) : (ctx.def.light?.fill?.intensity ?? 1.25) / Math.PI;
  const glow = skySpec ? (skySpec.glow ?? 0.6) : 0;
  const zen = vec3(zenith.r * skyK, zenith.g * skyK, zenith.b * skyK);
  const hor = vec3(horizon.r * skyK, horizon.g * skyK, horizon.b * skyK);
  const drawnSky = (dir: TslNode): TslNode => {
    const base = mix(zen, hor, pow(F(1).sub(clamp(dir.y, 0, 1)), 2.6));
    const toSun: TslNode = max(dot(dir, uSunDir), 0).toVar();
    const t2 = toSun.mul(toSun);
    const t6 = t2.mul(t2).mul(t2);
    return base.mul(F(1).add(F(glow).mul(t6.add(pow(toSun, 40).mul(0.6)))));
  };
  // (an island that draws its own sky over the dome gives the water that sky to mirror, `ctx.water.mirrorSky`: read
  // when the material is compiled, as the backdrop is, so it is set in `build`; December 7, Mallorca's Enter, where the
  // sea mirrored the day's dome under the dusk's and was handed over to a flat colour early to hide it)
  // (the far sea's own air, ctx.sky.haze, at the share the island leaves of it: `ctx.water.farAir`, backdrop.ts)
  const airShare: TslNode | null = backdrop ? (backdrop.air as unknown as TslNode) : null;
  const skyIn = (dir: TslNode): TslNode => {
    const day: TslNode = (domeSky ? ctx.sky.at(dir) : drawnSky(dir)).mul(uSkyK);
    const b = backdrop;
    return b ? Fn(() => (b.mirror ? b.mirror(day, dir) : day))() : day;
  };
  /** What the whole sky lays on a level surface, as a radiance (the cosine-weighted mean of the above, near enough). */
  const drawnMean = vec3(
    (zenith.r * 0.62 + horizon.r * 0.38) * skyK,
    (zenith.g * 0.62 + horizon.g * 0.38) * skyK,
    (zenith.b * 0.62 + horizon.b * 0.38) * skyK,
  );
  // SKY_MEAN: E / pi of the dome over a level surface, from SKY_N directions stratified for a cosine's weight
  // (the mean of the radiance over directions drawn with density cos / pi is E / pi)
  const SKY_N: [number, number] = [8, 16];
  const meanTarget = new RenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
  meanTarget.texture.name = 'water sky mean';
  let meanPass: QuadMesh | null = null;
  if (domeSky) {
    const m = new NodeMaterial();
    m.name = 'water sky mean pass';
    m.fragmentNode = Fn(() => {
      const sum: TslNode = vec3(0, 0, 0).toVar();
      Loop({ start: 0, end: SKY_N[0] * SKY_N[1], type: 'int' }, ({ i }: { i: TslNode }) => {
        const a: TslNode = float(i.div(int(SKY_N[1]))).add(0.5).div(SKY_N[0]);
        const b: TslNode = float(i.mod(int(SKY_N[1]))).add(0.5).div(SKY_N[1]).mul(2 * Math.PI);
        const r: TslNode = sqrt(a);
        sum.addAssign(ctx.sky.at(vec3(r.mul(cos(b)), sqrt(F(1).sub(a)), r.mul(sin(b)))));
      });
      return vec4(sum.div(SKY_N[0] * SKY_N[1]), 1);
    })();
    m.blending = NoBlending;
    m.depthTest = false;
    m.depthWrite = false;
    m.toneMapped = false;
    meanPass = new QuadMesh(m);
  }
  const skyMean: TslNode = (domeSky ? texture(meanTarget.texture).load(ivec2(0, 0)).rgb : drawnMean).mul(uSkyK);
  // the beam attenuation: absorption, and the scattering that takes light out of the bed's picture (types.ts WaterLook)
  const absorb = vec3(look.absorption[0] + look.scattering, look.absorption[1] + look.scattering, look.absorption[2] + look.scattering);
  const deep = vec3(look.deep.r, look.deep.g, look.deep.b);
  const foamColour = vec3(look.foam.r, look.foam.g, look.foam.b);
  const milkColour = vec3(look.milk.r, look.milk.g, look.milk.b);
  // ---- PAST (past.ts): the seabed's light where there is no ground to draw it, and how much of the bed under a pixel
  // is drawn that way: none inside the slab, all of it from the slab's edge on the sides the domain runs past, over
  // PAST_BLEND metres between (so the drawn bed's own grain goes out over them, and no line stands where it ends)
  const blendLab = ctx.query.get('pastblend')?.split(',').map(Number);
  const PAST_BLEND: [number, number] = blendLab && blendLab.length === 2 ? [blendLab[0]!, blendLab[1]!] : [4, 56];
  const bedColour = past ? (() => { const c = new Color(past.spec.bed); return vec3(c.r, c.g, c.b); })() : null;
  /** (what lights it beside the sun: the ground's own lights, so it follows them into the dusk) */
  const bedSky: TslNode = skyMean.mul(uBedSky).add(uBedFill);
  // (and where the eye is low, the light straight through a pixel passes the slab's edge before it meets the bed, and
  // would bring in the dome behind: `q`, where it does meet it, counts too, on every side)
  const RAY_BLEND: [number, number] = [0, 24];
  const pastShare = (xz: TslNode, V: TslNode, h: TslNode): TslNode => {
    let d: TslNode = F(1e6);
    if (wide && wide[0] > 0) d = min(d, xz.x.add(SW / 2));
    if (wide && wide[1] > 0) d = min(d, F(SW / 2).sub(xz.x));
    if (wide && wide[2] > 0) d = min(d, xz.y.add(SD / 2));
    if (wide && wide[3] > 0) d = min(d, F(SD / 2).sub(xz.y));
    const q: TslNode = xz.sub(V.xz.mul(h.div(max(V.y, 0.04))));
    const dq: TslNode = min(F(SW / 2).sub(q.x.abs()), F(SD / 2).sub(q.y.abs()));
    const ray: TslNode = F(1).sub(smoothstep(RAY_BLEND[0], RAY_BLEND[1], dq));
    return wide ? max(F(1).sub(smoothstep(PAST_BLEND[0], PAST_BLEND[1], d)), ray) : ray;
  };
  /** (the cape's shadow on the level, FAR's: set where that is made, before any light's draw is built) */
  let shadeNode: ((xz: TslNode) => TslNode) | null = null;

  // The foam field for the foam draw's vertex stage, as a node of its own that follows the field's ping-pong
  // from the mesh's onBeforeRender. (three r186, WebGL2: one texture node loaded in both stages of one
  // material asks the geometry for a `uv` it does not have, and warns.)
  const foamAtVertex: TslNode = texture(foam.T.value);

  /** A cell and its eight neighbours, as the sheet's vertex stage and the picture's textures both take them:
   *  where the sheet stands there (a wet cell at its eta; a dry one beside the water at the water's level; one
   *  far from it tucked under the ground), whether the cell is wet, its eta, the swell's slope (d eta / dx and
   *  d eta / dz by central differences), its bed, and (if asked) the lowest bed of the nine. */
  const column = (i: TslNode, j: TslNode, withLowest = false): { y: TslNode; wet: TslNode; eta: TslNode; slope: TslNode; zC: TslNode; lowest: TslNode; ext: TslNode; count: TslNode } => {
    const eta: TslNode[] = [];
    const wet: TslNode[] = [];
    const bed: TslNode[] = [];
    let zC: TslNode = F(0);
    let lowest: TslNode = F(1e6);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const at = ivec2(i.add(int(di)).clamp(int(0), int(nx - 1)), j.add(int(dj)).clamp(int(0), int(ny - 1)));
        const Hk: TslNode = solver.H.load(at).toVar();
        const zk: TslNode = solver.B.load(at).r.toVar();
        eta.push(Hk.x);
        bed.push(zk);
        wet.push(select(Hk.x.sub(zk).greaterThan(WET), F(1), F(0)).toVar());
        if (di === 0 && dj === 0) zC = zk;
        if (withLowest) lowest = min(lowest, zk);
      }
    }
    let wsum: TslNode = F(0);
    let esum: TslNode = F(0);
    for (let n = 0; n < 9; n++) {
      wsum = wsum.add(wet[n]);
      esum = esum.add(wet[n].mul(eta[n]));
    }
    const count: TslNode = wsum.toVar();
    const wetC = wet[4].greaterThan(0.5);
    const y: TslNode = select(wetC, eta[4], select(count.greaterThan(0.5), esum.div(max(count, 1)), zC.sub(0.5))).toVar();
    const lvl = (n: number): TslNode => select(wet[n].greaterThan(0.5), eta[n], y);
    const slope: TslNode = vec2(lvl(5).sub(lvl(3)), lvl(7).sub(lvl(1))).div(2 * dx);
    // SHORE: the level the picture reads (the head of this file). A dry cell beside the water takes its wet neighbours'
    // mean level, so that the edge between them is where that level meets the island's heights at the pixel (a still
    // or slow water's own contour, under the cell); but never higher than SHORE_DRY under its own ground, which the
    // solver says is dry (a front still running up the sand), and never more than SHORE_DROP under its neighbours'
    const mean: TslNode = esum.div(max(count, 1));
    const ext: TslNode = select(wetC, eta[4], max(min(mean, zC.sub(SHORE_DRY)), mean.sub(SHORE_DROP)));
    return { y, wet: wet[4], eta: eta[4], slope, zC, lowest, ext, count };
  };

  // STILL SHEET (November 6, his review, N57 on High places: "jagged triangles of water, kind of poking up out of
  // nowhere ... pyramids of water"). A dry vertex stood at its ground (or half a metre under it), which on a beach is
  // the water's own level to a few centimetres; on a steep bank it is metres over it. The lake's cells are 6.25 m, so
  // the lattice's step is 12.5 m, and where the bank rises 9 m in 8 m from the water (below Gosaumuehlstrasse) the
  // triangle from a wet vertex at the level to a dry one up the bank stood up to 4.6 m over the lake; the picture finds
  // the lake under that triangle (its depth is the level less the ground at the pixel), so it drew the slanted triangle
  // as water standing out of the lake. On still water (no swell, not a river) the level is one plane, so no dry
  // vertex need stand over it: each stands no higher than the highest wet cell near it (the level itself while the
  // lake is still; a stone's swash a few centimetres more). The sheet then meets the bank where the level does, cut
  // there by the drawn ground and the picture alike. A sea's swash runs up its beaches over the still level, so a sea
  // keeps the lift. ?stillsheet=lifted for before.
  const stillSheet = !ctx.def.water?.swell && !solver.R && ctx.query.get('stillsheet') !== 'lifted';
  // SHELF (December 3, Slate #486: "jagged edges of water" on the flat top of the rock at the foot of Australia's thin
  // stack, 2.45 m over the sea's level). A dry vertex within a lattice step of the water stood at its ground, and one
  // with foam in reach FILM_LIFT over it, though the ground was a rock's top and the water metres under it: along the
  // top's edge the sheet's triangles lay on the rock. They draw nothing there themselves (no water at the pixel), but
  // HALF's read (the 'comp' draw) lays at their pixels whatever its target holds, and that target has no depth: seen
  // from the land side, the light and the foam of the sea behind the rock, in patches cut by the lattice's triangles
  // (gone with ?auwater=full; not there from above, where no sea lies behind). So with HALF (Australia alone has it) a
  // dry vertex on ground more than SHELF_REACH over the level keeps half a metre under it. ?shelf2=0 for before.
  const shelf = half && !solver.R && ctx.query.get('shelf2') !== '0';
  /** SHORE, the sheet's vertex (veil and light): where it stands. As `column`'s y, but no vertex within a lattice step
   *  of the water is tucked under the ground, and on a beach (ground a swash can reach, no wall) a vertex in or beside
   *  thin water stands at least SHEET_LIFT over its ground: the triangles between the lattice's vertices must never
   *  hide water the picture finds at the pixel, so the picture, not the depth test, draws the edge. */
  const sheetY = (i: TslNode, j: TslNode, c: ReturnType<typeof column>): TslNode => {
    const near: TslNode = F(0).toVar();
    const low: TslNode = F(1e6).toVar();
    const top: TslNode | null = stillSheet ? F(solver.level).toVar() : null;
    for (const [di, dj] of [[-2, -2], [0, -2], [2, -2], [-2, 0], [2, 0], [-2, 2], [0, 2], [2, 2], [-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
      const at = ivec2(i.add(int(di)).clamp(int(0), int(nx - 1)), j.add(int(dj)).clamp(int(0), int(ny - 1)));
      const zk: TslNode = solver.B.load(at).r;
      const hk: TslNode = solver.H.load(at).x;
      const w: TslNode = hk.sub(zk).greaterThan(WET);
      near.assign(max(near, select(w, F(1), F(0))));
      low.assign(min(low, select(w, zk, F(1e6))));
      if (top) top.assign(max(top, select(w, hk, F(-1e6))));
    }
    const reach: TslNode | number = solver.R ? solver.stillAt(ivec2(i, j)).add(FILM_REACH) : solver.level + FILM_REACH;
    const beach: TslNode = near.greaterThan(0.5).and(c.zC.lessThan(reach)).and(c.zC.sub(low).lessThan(FILM_WALL));
    // a dry vertex a lattice step from the water with no wet cell beside it: at its ground, as the beach's own
    // (SHELF: not where no swash reaches: there it keeps under its ground)
    const swashed: TslNode = shelf ? c.zC.lessThan(solver.level + SHELF_REACH) : c.zC.lessThan(reach);
    const base: TslNode = select(shelf ? c.count.lessThan(0.5).and(near.greaterThan(0.5)).and(swashed) : c.count.lessThan(0.5).and(near.greaterThan(0.5)), c.zC, c.y);
    // (STILL SHEET: a dry vertex no higher than the water near it)
    const held = (y: TslNode): TslNode => (top ? select(c.wet.greaterThan(0.5), y, min(y, top)) : y);
    if (!fold) return held(select(beach, max(base, c.zC.add(SHEET_LIFT)), base));
    // FOLD: the foam a swash leaves on the sand is drawn by this sheet now (there is no foam draw with its own), so a
    // dry vertex of a beach with foam in reach stands FILM_LIFT over its ground, as the foam's sheet stood (reach: every
    // cell a pixel of a triangle at this vertex can read through the B-spline, `stride` cells to the next vertex and
    // its support's visible half, a cell and a half, past it). Only such vertices read the foam.
    const foamy: TslNode = F(0).toVar();
    If(near.lessThan(0.5).and(swashed).and(c.zC.sub(c.lowest).lessThan(FILM_WALL)), () => {
      const R = stride + 1;
      for (let dj = -R; dj <= R; dj++) {
        for (let di = -R; di <= R; di++) {
          foamy.assign(max(foamy, foamAtVertex.load(ivec2(i.add(int(di)).clamp(int(0), int(nx - 1)), j.add(int(dj)).clamp(int(0), int(ny - 1)))).x));
        }
      }
    });
    return held(select(beach, max(base, c.zC.add(SHEET_LIFT)), select(foamy.greaterThan(FOAM_SEEN), max(base, c.zC.add(FILM_LIFT)), base)));
  };

  // ---- what the picture reads of the sea (the head of this file): two textures, a texel a lattice vertex,
  // written after the frame's steps (the engine steps the sea before its frame hooks) and read between four
  // texels by the sampler: half floats, which every backend filters (eight loads a pixel of float32 in each
  // draw cost the default view 0.55 ms, as much as the wider triangles saved). The level is kept from the still
  // level, so a half float holds it to half a millimetre within a metre of it and a millimetre within two.
  const fieldTarget = (name: string): RenderTarget => {
    const t = new RenderTarget(fmx, fmy, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    t.texture.name = name;
    return t;
  };
  const levelTarget = fieldTarget('water sheet level');
  const flowTarget = fieldTarget('water sheet flow');
  const filmTarget = fieldTarget('water sheet film');
  // SHORE: the level smoothed over the cells that have one (a Gaussian of SHORE_SIGMA cells, along x then z), and
  // the weight that came with it: (sum of w level, sum of w). Read as the one over the other, between four texels.
  const blurXTarget = shoreOld ? null : fieldTarget('water shore level x');
  const shoreTarget = shoreOld ? null : fieldTarget('water shore level');
  // SHORE, the mark (MARK_FALL): the highest the level has been at each texel, over the still level, falling since;
  // kept in float32 (a half float cannot take a third of a millimetre a frame off a metre), two in turn, and handed to
  // the picture as the shore level's fourth number (its second blur pass writes it), so a ground reads it in the
  // same filtered read as the level: no texture, sampler or load more
  const markTargets = shoreOld
    ? null
    : [0, 1].map(() => {
        const t = new RenderTarget(fmx, fmy, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
        t.texture.name = 'water shore mark';
        return t;
      });
  let markCur = 0;
  let markTime = solver.time;
  const MK: TslNode | null = markTargets ? texture(markTargets[0].texture) : null;
  /** How far the mark falls this frame, metres. */
  const uMarkFall = uniform(0);
  /** The mark now, from the level at a texel now (NO_LEVEL for none) and the mark it had. */
  const markOf = (level: TslNode, was: TslNode): TslNode => max(level, max(was.sub(uMarkFall), F(NO_LEVEL)));
  /** The level at a texel of the shore's level, or a read of it between four: NO_LEVEL where no cell near has one. */
  const shoreLevelOf = (t: TslNode): TslNode => select(t.y.greaterThan(0.02), t.x.div(max(t.y, 1e-4)), F(NO_LEVEL));
  const FMT: TslNode = texture(filmTarget.texture);
  const blurPass = (name: string, src: RenderTarget, along: [number, number], first: boolean): QuadMesh => {
    const S: TslNode = texture(src.texture);
    return fieldPass(
      name,
      Fn(() => {
        const ij: TslNode = ivec2(screenCoordinate.xy).toVar();
        let acc: TslNode = F(0);
        let sum: TslNode = F(0);
        for (let k = -SHORE_TAPS; k <= SHORE_TAPS; k++) {
          const w = Math.exp((-k * k) / (2 * SHORE_SIGMA * SHORE_SIGMA));
          const t: TslNode = S.load(ivec2(ij.x.add(int(k * along[0])).clamp(int(0), int(fmx - 1)), ij.y.add(int(k * along[1])).clamp(int(0), int(fmy - 1)))).toVar();
          if (first) {
            const v: TslNode = select(t.x.greaterThan(NO_LEVEL * 0.5), F(w), F(0));
            acc = acc.add(v.mul(t.x));
            sum = sum.add(v);
          } else {
            acc = acc.add(t.x.mul(w));
            sum = sum.add(t.y.mul(w));
          }
        }
        // (the second pass carries the film at its own texel too, so the picture reads one texture for both: on WebGL2
        // the light's draw is at the backend's 16 texture units, and the shore's own texture took it over; and the mark)
        if (first) return vec4(acc, sum, 0, 0);
        return vec4(acc, sum, FMT.load(ij).x, markOf(shoreLevelOf(vec2(acc, sum)), MK!.load(ij).x));
      })(),
    );
  };
  const fieldMaterials: NodeMaterial[] = [];
  const fieldPass = (name: string, node: TslNode): QuadMesh => {
    const m = new NodeMaterial();
    fieldMaterials.push(m);
    m.name = name;
    m.fragmentNode = node;
    m.blending = NoBlending;
    m.depthTest = false;
    m.depthWrite = false;
    m.toneMapped = false;
    return new QuadMesh(m);
  };
  const texelCell = (): { i: TslNode; j: TslNode } => {
    const ij: TslNode = ivec2(screenCoordinate.xy).toVar();
    return { i: ij.x.mul(int(fstride)).clamp(int(0), int(nx - 1)).toVar(), j: ij.y.mul(int(fstride)).clamp(int(0), int(ny - 1)).toVar() };
  };
  // (eta over the still level where wet, wet, the swell's slope): a dry texel carries no weight in the level between four
  const levelPass = fieldPass(
    'water sheet level pass',
    Fn(() => {
      const { i, j } = texelCell();
      const c = column(i, j);
      // (SHORE: the sheet's own level, wet or not; ?shore=old: eta over the still level where wet, 0 where dry)
      // (SHORE: far from the water, NO_LEVEL: no level at all, so the smoothing below takes none from it)
      return vec4(shoreOld ? c.wet.mul(c.eta.sub(solver.level)) : select(c.count.greaterThan(0.5), c.ext.sub(solver.level), F(NO_LEVEL)), c.wet, c.slope.x, c.slope.y);
    })(),
  );
  // (the cell's own velocity, its east and south faces', the foam over it, for the milk, and the wave envelope, for
  // the wind sea's fade: all where wet)
  const flowPass = fieldPass(
    'water sheet flow pass',
    Fn(() => {
      const { i, j } = texelCell();
      const at: TslNode = ivec2(i, j).toVar();
      const Hc: TslNode = solver.H.load(at).toVar();
      const wet: TslNode = select(Hc.x.sub(solver.B.load(at).r).greaterThan(WET), F(1), F(0)).toVar();
      return vec4(solver.V.load(at).xy.mul(wet), foam.T.load(at).x.mul(wet), Hc.y.mul(wet));
    })(),
  );
  // (the milky film over it, where wet: foam.ts FILM)
  const filmPass = fieldPass(
    'water sheet film pass',
    Fn(() => {
      const { i, j } = texelCell();
      const at: TslNode = ivec2(i, j).toVar();
      const wet: TslNode = select(solver.H.load(at).x.sub(solver.B.load(at).r).greaterThan(WET), F(1), F(0));
      return vec4(foam.M.load(at).x.mul(wet), 0, 0, 0);
    })(),
  );
  // FOLD: the foam field as it stands (foam, wet, ox, oz), a texel a cell in half floats, so that the picture can read
  // it through a cubic B-spline (foamField below): four filtered reads, smooth to its second derivative. The field is
  // the solver's own float32 texture, which not every backend can filter. Wet or not: foam a swash has left lies on
  // the sand.
  const foamTarget = fold ? fieldTarget('water sheet foam') : null;
  const foamPass = foamTarget
    ? fieldPass(
        'water sheet foam pass',
        Fn(() => {
          const { i, j } = texelCell();
          return foam.T.load(ivec2(i, j));
        })(),
      )
    : null;
  const blurX = blurXTarget ? blurPass('water shore level pass x', levelTarget, [1, 0], true) : null;
  const blurZ = blurXTarget ? blurPass('water shore level pass z', blurXTarget, [0, 1], false) : null;
  // the mark kept (in float32, from the level the shore's texture now holds) for the next frame, and its first state
  const SHM: TslNode | null = shoreTarget ? texture(shoreTarget.texture) : null;
  const markPass = SHM
    ? fieldPass(
        'water shore mark pass',
        Fn(() => {
          const ij: TslNode = ivec2(screenCoordinate.xy).toVar();
          return vec4(markOf(shoreLevelOf(SHM.load(ij)), MK!.load(ij).x), 0, 0, 0);
        })(),
      )
    : null;
  if (markTargets) {
    const was = ctx.renderer.getRenderTarget();
    const first = fieldPass('water shore mark first', vec4(NO_LEVEL, 0, 0, 0));
    for (const t of markTargets) {
      ctx.renderer.setRenderTarget(t);
      first.render(ctx.renderer);
    }
    ctx.renderer.setRenderTarget(was);
  }
  /** PAST: the far sheet's swell, drawn with the fields (set where it is made) */
  let swellPass: (() => void) | null = null;
  const writeFields = (): void => {
    const was = ctx.renderer.getRenderTarget();
    // (the mark falls by the sea's own time: not while it is paused)
    uMarkFall.value = MARK_FALL * Math.min(0.25, Math.max(0, solver.time - markTime));
    markTime = solver.time;
    ctx.renderer.setRenderTarget(levelTarget);
    levelPass.render(ctx.renderer);
    ctx.renderer.setRenderTarget(flowTarget);
    flowPass.render(ctx.renderer);
    ctx.renderer.setRenderTarget(filmTarget);
    filmPass.render(ctx.renderer);
    if (foamPass && foamTarget) {
      ctx.renderer.setRenderTarget(foamTarget);
      foamPass.render(ctx.renderer);
    }
    if (blurX && blurZ && blurXTarget && shoreTarget) {
      ctx.renderer.setRenderTarget(blurXTarget);
      blurX.render(ctx.renderer);
      ctx.renderer.setRenderTarget(shoreTarget);
      blurZ.render(ctx.renderer);
      if (markPass && markTargets && MK) {
        ctx.renderer.setRenderTarget(markTargets[1 - markCur]);
        markPass.render(ctx.renderer);
        markCur = 1 - markCur;
        MK.value = markTargets[markCur].texture;
      }
    }
    if (meanPass) {
      ctx.renderer.setRenderTarget(meanTarget);
      meanPass.render(ctx.renderer);
    }
    ctx.renderer.setRenderTarget(was);
    swellPass?.();
  };
  writeFields();
  const stopFields = ctx.onFrame(writeFields);
  const LV: TslNode = texture(levelTarget.texture);
  const FL: TslNode = texture(flowTarget.texture);
  const FM: TslNode = texture(filmTarget.texture);
  const SH: TslNode | null = shoreTarget ? texture(shoreTarget.texture) : null;
  const FF: TslNode | null = foamTarget ? texture(foamTarget.texture) : null;
  /** FOLD: the foam field at a world (x, z) through a cubic B-spline over the cells round it (Sigg and Hadwiger 2005,
   *  "Fast third-order texture filtering": four bilinear reads at moved places). It does not pass through the cells'
   *  own values (a lone cell's foam is spread over its neighbours) but it has no crease anywhere, so no contour of the
   *  amount, and no line the pattern is cut along, shows the cells. Implicit derivatives: read it outside any branch. */
  const foamField = (xz: TslNode): TslNode => {
    const g: TslNode = vec2(xz.x.sub(OX).div(dx).sub(0.5), xz.y.sub(OZ).div(dx).sub(0.5)).toVar();
    const i: TslNode = floor(g).toVar();
    const f: TslNode = g.sub(i).toVar();
    const f2: TslNode = f.mul(f).toVar();
    const f3: TslNode = f2.mul(f).toVar();
    const w0: TslNode = F(1).sub(f).mul(F(1).sub(f)).mul(F(1).sub(f)).div(6);
    const w1: TslNode = f3.mul(3).sub(f2.mul(6)).add(4).div(6).toVar();
    const w2: TslNode = f.mul(3).add(f2.mul(3)).sub(f3.mul(3)).add(1).div(6);
    const w3: TslNode = f3.div(6).toVar();
    const g0: TslNode = w0.add(w1).toVar();
    const g1: TslNode = w2.add(w3).toVar();
    const size = vec2(fmx, fmy);
    const h0: TslNode = i.sub(0.5).add(w1.div(g0)).div(size).toVar();
    const h1: TslNode = i.add(1.5).add(w3.div(g1)).div(size).toVar();
    const a: TslNode = FF!.sample(h0);
    const b: TslNode = FF!.sample(vec2(h1.x, h0.y));
    const c: TslNode = FF!.sample(vec2(h0.x, h1.y));
    const d: TslNode = FF!.sample(h1);
    return a.mul(g0.x).add(b.mul(g1.x)).mul(g0.y).add(c.mul(g0.x).add(d.mul(g1.x)).mul(g1.y));
  };
  /** SHORE: the level at a world (x, z), over the still level (the smoothed level; NO_LEVEL where no cell near has one). */
  const shoreLevelAt = (xz: TslNode): TslNode => shoreLevelOf(SH!.sample(latticeAt(xz)).toVar());
  const CLOUD = foamingOf(ctx.def.water?.look).film.cloud;
  /** Where a world (x, z) lies on the lattice, as the place in those textures: a vertex is its texel's middle.
   *  The outermost vertices stand on the slab's edge, so the first and the last steps have their own lengths. */
  const latticeAt = (xz: TslNode): TslNode => {
    const along = (x: TslNode, n: number, m: number, size: number, o: number): TslNode => {
      const first = (fstride + 0.5) * dx;
      const last = (Math.min((m - 2) * fstride, n - 1) + 0.5) * dx;
      const s: TslNode = x.sub(o).toVar();
      const inner = s.div(dx).sub(0.5).div(fstride);
      return clamp(select(s.lessThan(first), s.div(first), select(s.greaterThan(last), s.sub(last).div(size - last).add(m - 2), inner)), 0, m - 1);
    };
    return vec2(along(xz.x, nx, fmx, W, OX).add(0.5).div(fmx), along(xz.y, ny, fmy, D, OZ).add(0.5).div(fmy));
  };

  /** SHORE: the water's coverage from its depth at the pixel, cut across one pixel (the head of this file). */
  const edgeCover = (depth: TslNode): TslNode => {
    const across: TslNode = max(dFdx(depth).abs().add(dFdy(depth).abs()), EDGE_SOFT);
    return clamp(depth.sub(EDGE_DEPTH).div(across).add(0.5), 0, 1);
  };

  /** The memory a cell holds while the water covers it (foam.ts: it climbs to 1 in 0.4 s and falls from 1 after). */
  const COVERED = 0.999;
  /** The four cells' field between them, and the memory of those the water has left (shoreAt). */
  const shoreParts = (xz: TslNode): { all: TslNode; left: TslNode } => {
    const u: TslNode = clamp(xz.x.sub(OX).div(dx).sub(0.5), 0, nx - 1).toVar();
    const v: TslNode = clamp(xz.y.sub(OZ).div(dx).sub(0.5), 0, ny - 1).toVar();
    const i0: TslNode = clamp(floor(u), 0, nx - 2).toVar();
    const j0: TslNode = clamp(floor(v), 0, ny - 2).toVar();
    const fx: TslNode = u.sub(i0).toVar();
    const fy: TslNode = v.sub(j0).toVar();
    const a: TslNode = ivec2(int(i0), int(j0)).toVar();
    const p00: TslNode = foam.T.load(a).toVar();
    const p10: TslNode = foam.T.load(a.add(ivec2(1, 0))).toVar();
    const p01: TslNode = foam.T.load(a.add(ivec2(0, 1))).toVar();
    const p11: TslNode = foam.T.load(a.add(ivec2(1, 1))).toVar();
    const all: TslNode = mix(mix(p00, p10, fx), mix(p01, p11, fx), fy).toVar();
    // the memory of the cells the water has left, weighed as the four are, without the ones it covers
    const w = [F(1).sub(fx).mul(F(1).sub(fy)), fx.mul(F(1).sub(fy)), F(1).sub(fx).mul(fy), fx.mul(fy)];
    const ps = [p00, p10, p01, p11];
    let ms: TslNode = F(0);
    let ws: TslNode = F(0);
    for (let k = 0; k < 4; k++) {
      const dry: TslNode = select(ps[k].y.lessThan(COVERED), w[k], F(0));
      ms = ms.add(dry.mul(ps[k].y));
      ws = ws.add(dry);
    }
    const left: TslNode = select(ws.greaterThan(1e-4), ms.div(max(ws, 1e-4)), F(1));
    return { all, left };
  };
  /** The memory at the pixel, given the water's depth there (its own level less the ground): covered from EDGE_DEPTH,
   *  over the next few millimetres, and past the edge the memory of the cells the water has left. */
  const memoryAt = (xz: TslNode, depth: TslNode, left: TslNode = shoreParts(xz).left): TslNode => max(smoothstep(EDGE_DEPTH, EDGE_DEPTH + 0.004, depth), left);
  /** The mark's two memories (MARK_FALL): a pixel under it reads as left a second ago, any other as eight at the least. */
  const drying = foamingOf(ctx.def.water?.look).drying;
  const MARK_JUST = Math.exp(-1 / drying);
  const MARK_BEFORE = Math.exp(-8 / drying);
  const markOff = ctx.query.get('shoremark') === 'off';
  const shoreAt = (xz: TslNode, ground: TslNode): TslNode => {
    if (shoreOld) return foam.at(xz);
    const { all, left } = shoreParts(xz);
    // the water at the pixel, from its own level there, and the mark, from the same read
    const t: TslNode = SH!.sample(latticeAt(xz)).toVar();
    const depth: TslNode = shoreLevelOf(t).add(solver.level).sub(ground);
    if (markOff) return vec4(all.x, memoryAt(xz, depth, left), all.z, all.w);
    const marked: TslNode = smoothstep(0, MARK_SOFT, t.w.add(solver.level).sub(ground));
    const memory: TslNode = max(smoothstep(EDGE_DEPTH, EDGE_DEPTH + 0.004, depth), mix(min(all.y, MARK_BEFORE), F(MARK_JUST), marked));
    return vec4(all.x, memory, all.z, all.w);
  };

  /** SHORE: the two edges shoreAt's memory is cut from, at the pixel of a ground of height `ground`: (the water's depth
   *  there, the height of its high-water mark over the ground), metres; very negative far from any water. One read and
   *  no derivatives, for a ground that averages the two edges over its pixel itself, with their own derivatives taken
   *  outside any branch (australia/sand.ts, FILM_AA: the film's strip between them, from his start view, lay in single
   *  bright pixels along the swash's edge). ?shoremark=off: the mark is the water's own level. */
  const shoreEdgeAt = (xz: TslNode, ground: TslNode): TslNode => {
    if (shoreOld) return vec2(-1, -1);
    const t: TslNode = SH!.sample(latticeAt(xz)).toVar();
    const depth: TslNode = shoreLevelOf(t).add(solver.level).sub(ground).toVar();
    return vec2(depth, markOff ? depth : t.w.add(solver.level).sub(ground));
  };

  /** The open sides' fade (backdrop.ts, the open sides; lab: ?openfade=off). */
  const openFade = openFadeOf(ctx, solver, backdrop);

  /**
   * One material of the surface. `part`: 'veil' multiplies the frame by the water's transmittance, 'light'
   * adds what the water sends back (the two draws of the `through` route); 'whole' is the copy route's one draw;
   * 'foam' lays the white water over whichever went before (FOAM below).
   */
  /** FOLD: the pattern's numbers, the old lace's (FOAM below), for lace.ts. */
  const frothLook: FrothLook = {
    tiles: look.lace,
    warp: look.warp,
    travel2,
    NET,
    CUT,
    CUT_AT,
    BODY,
    SHARE,
    VEIL,
    FOAM_MAX,
    FOAM_SEEN,
    DRAW_BINS,
    DRAW,
    DRAW_REST,
    DRAW_WANDER,
  };

  // HALF: the light's draw lands here (premultiplied: rgb the light and the foam it lays, a what it leaves of the frame
  // under them, from a clear of 0, 0, 0, 1), and the 'comp' draw lays it over the scene's frame
  const halfTarget = half
    ? new RenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false })
    : null;
  if (halfTarget) halfTarget.texture.name = 'water half light';
  /** HALF: the target's size, texels (for the read's Catmull-Rom) */
  const uHalfSize = uniform(new Vector2(1, 1));
  /** HALF: the read's sharpen (HALF_SHARPEN; none when the target is the scene pass's size: beforeScene, FLOORED) */
  const uHalfSharpen = uniform(HALF_SHARPEN);

  const make = (part: Part, halfDraw = half): NodeMaterial => {
    // FOLD: the light's draw lays the foam over what it adds; the picture leaves here the foam's coverage and the
    // water's, for the output stage (the air, the blend)
    let foldA: TslNode | null = null;
    let foldCover: TslNode | null = null;
    // (the foam's draw only: its own vertex stage carries what its picture reads)
    const vWet: TslNode = varyingProperty('float', 'waterWet');
    const vEta: TslNode = varyingProperty('float', 'waterEta');
    const vSlope: TslNode = varyingProperty('vec2', 'waterSlope');
    const vDead: TslNode = varyingProperty('float', 'waterNoFoam');

    const material = new NodeMaterial();
    material.name = `water ${part}`;
    material.transparent = true;
    material.depthWrite = false;
    material.lights = part !== 'veil' && part !== 'comp';

    material.positionNode = Fn(() => {
      const k: TslNode = int(vertexIndex).toVar();
      const jm: TslNode = k.div(int(mx)).toVar();
      const im: TslNode = k.sub(jm.mul(int(mx)));
      const i: TslNode = im.mul(int(stride)).clamp(int(0), int(nx - 1)).toVar();
      const j: TslNode = jm.mul(int(stride)).clamp(int(0), int(ny - 1)).toVar();
      const c = column(i, j, part === 'foam' || fold);
      let y: TslNode = shoreOld || part === 'foam' ? c.y : sheetY(i, j, c);
      if (ripples) {
        // the ripple layer's height where the vertex is wet and its blocks are fine enough (the head of this file)
        const lift: TslNode = F(0).toVar();
        If(ripples.awake.greaterThan(0.5), () => {
          lift.assign(ripples.atCell(i, j).x.mul(c.wet).mul(attribute('rippleFine', 'float')));
        });
        y = y.add(lift);
      }
      // the wind sea's height (windsea.ts lift: its first tile, faded where the swell breaks and over shallows) on the
      // blocks fine enough to carry it, as the ripples'
      if (windsea) y = y.add(windsea.lift(i, j, c.wet.mul(attribute('rippleFine', 'float'))));
      if (part !== 'foam') return vec3(positionLocal.x, y, positionLocal.z);
      vSlope.assign(c.slope);
      vWet.assign(c.wet);
      vEta.assign(c.wet.mul(c.eta));
      const zC = c.zC;
      const lowest = c.lowest;
      // the film: ground a swash can reach (no more than FILM_REACH over the still level, and no wall) carries
      // the foam's sheet on itself, so that what a swash leaves is drawn where it lies (`lace` draws it only
      // where the wetness memory says the water has just been). The height is the solver's own bed under the
      // vertex: on a beach it is the ground to a centimetre or two.
      // (a river: over its still surface at the cell, solver.ts the river)
      const film = zC.lessThan(solver.R ? solver.stillAt(ivec2(i, j)).add(FILM_REACH) : solver.level + FILM_REACH).and(zC.sub(lowest).lessThan(FILM_WALL));
      const at: TslNode = vec3(positionLocal.x, select(film, max(y, zC.add(FILM_LIFT)), y), positionLocal.z).toVar();
      // Most of the sea has no foam, and a triangle of it still cost this draw its pixels (the heights and the
      // field read, the shadow, the blend; under 4x MSAA once for each triangle touching a pixel): 1.7 ms of
      // the default view's frame for a few bands of surf. So the foam's sheet is drawn only where there is
      // foam. A vertex with none in reach is moved out along its own line of sight, four times as far: from
      // the orbit that is beyond the far plane, and from nearer it is behind the bed. A triangle of three such
      // vertices is clipped or hidden whole; one with one or two keeps its place on the screen, and `lace`
      // draws nothing in it (it had nothing to draw: reach is every cell a pixel of a triangle at this vertex
      // can read, `stride` cells to the next vertex and one more for the read between four cell centres).
      const reach = stride + 1;
      const most: TslNode = F(0).toVar();
      for (let dj = -reach; dj <= reach; dj++) {
        for (let di = -reach; di <= reach; di++) {
          most.assign(max(most, foamAtVertex.load(ivec2(i.add(int(di)).clamp(int(0), int(nx - 1)), j.add(int(dj)).clamp(int(0), int(ny - 1)))).x));
        }
      }
      vDead.assign(F(0));
      If(most.lessThanEqual(FOAM_SEEN), () => {
        const eye: TslNode = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
        at.assign(eye.add(at.sub(eye).mul(4)));
        vDead.assign(F(1));
      });
      return at;
    })();

    if (part === 'comp' && halfTarget) {
      // HALF: the light's draw as it landed in its own target, read at this pixel between its four texels, laid on as
      // that draw lays itself (what is there times what it left, plus its light): the frame comes out as the light's
      // own draw in this pass would leave it, at the target's resolution. The sheet's own vertices (the light's), so
      // the land in front of the water hides it at this pass's samples. No air (the light's draw had it), no light.
      // The read: as the frame's own upscale reads a smaller scene pass (renderer.ts, UPSCALE): Catmull-Rom over the
      // 4x4 texels round the pixel in nine bilinear reads, clamped to the four nearest so an edge cannot ring, then
      // sharpened by its difference from those four's mean where they agree (HALF_SHARPEN), clamped again; so the
      // foam's lines keep more of their edge than a bilinear read leaves them. (lab: ?auwaterup=bilinear, one read)
      const HT: TslNode = texture(halfTarget.texture);
      const bilinear = ctx.query.get('auwaterup') === 'bilinear';
      const edges = ctx.query.get('halfedges') !== '0';
      material.fog = false;
      material.fragmentNode = Fn(() => {
        const t: TslNode = HT.sample(screenUV).toVar();
        if (!bilinear) {
          const inv: TslNode = vec2(1, 1).div(uHalfSize);
          const p: TslNode = screenUV.mul(uHalfSize);
          const t1: TslNode = floor(p.sub(0.5)).add(0.5).toVar();
          const f: TslNode = p.sub(t1).toVar();
          const w0: TslNode = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5));
          const w1: TslNode = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1);
          const w2: TslNode = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5));
          const w3: TslNode = f.mul(f).mul(f.mul(0.5).sub(0.5));
          const w12: TslNode = w1.add(w2).toVar();
          const at = [t1.sub(1).mul(inv), t1.add(w2.div(w12)).mul(inv), t1.add(2).mul(inv)];
          const wt = [w0, w12, w3];
          let acc: TslNode | null = null;
          for (let j = 0; j < 3; j++) {
            for (let i = 0; i < 3; i++) {
              const tap: TslNode = HT.sample(vec2(at[i].x, at[j].y)).level(0).mul(wt[i].x.mul(wt[j].y));
              acc = acc ? acc.add(tap) : tap;
            }
          }
          const a: TslNode = HT.sample(t1.mul(inv)).level(0);
          const b: TslNode = HT.sample(t1.add(vec2(1, 0)).mul(inv)).level(0);
          const d: TslNode = HT.sample(t1.add(vec2(0, 1)).mul(inv)).level(0);
          const e: TslNode = HT.sample(t1.add(vec2(1, 1)).mul(inv)).level(0);
          const lo: TslNode = min(min(a, b), min(d, e)).toVar();
          const hi: TslNode = max(max(a, b), max(d, e)).toVar();
          const cr: TslNode = vec4(acc).clamp(lo, hi).toVar();
          const mean: TslNode = a.add(b).add(d).add(e).mul(0.25);
          // the gain: full where the four agree, none where the brightest is twice the darkest or more
          const spread: TslNode = hi.rgb.sub(lo.rgb).div(hi.rgb.add(lo.rgb).add(1e-4));
          const gain: TslNode = F(1).sub(max(max(spread.x, spread.y), spread.z).mul(3)).clamp(0, 1).mul(uHalfSharpen);
          t.assign(cr.add(cr.sub(mean).mul(gain)).clamp(lo, hi));
          // EDGES (October 29, Australia from his low view: a thin dark dashed line along the slab's seaward edge, the
          // swell's crests in it). This draw covers the sheet at this pass's samples; the target holds the light's
          // draw at its own, fewer, so along the sheet's outline against what lies past it (the crests on the open
          // side, against the dome's sea) a pixel here can have no texel of the light's draw under it: the clear,
          // (0, 0, 0, 1), which adds nothing and leaves the frame. The veil's draw (full resolution) has multiplied the
          // frame there by its transmission, and under the open sides' fade by nothing (backdrop.ts: the light's draw
          // brings the backdrop back), so the crests' tops went black. Now a texel the light's draw never reached is
          // left out of the read: with one to three of the four nearest drawn, their mean; with none, the mean of the
          // drawn ones in the ring of twelve round them (only along the outline: elsewhere all four are drawn and the
          // read is as above). The light's draw always lays some light (the sky's mirror), so drawn means rgb over 0.
          // (lab: ?halfedges=0, as before)
          if (edges) {
            const drawn = (s: TslNode): TslNode => select(s.r.add(s.g).add(s.b).greaterThan(1e-6), F(1), F(0));
            const ca: TslNode = drawn(a);
            const cb: TslNode = drawn(b);
            const cd: TslNode = drawn(d);
            const ce: TslNode = drawn(e);
            const n: TslNode = ca.add(cb).add(cd).add(ce).toVar();
            If(n.lessThan(3.5), () => {
              const sum: TslNode = vec4(a.mul(ca).add(b.mul(cb)).add(d.mul(cd)).add(e.mul(ce))).toVar();
              const k: TslNode = n.toVar();
              If(k.lessThan(0.5), () => {
                for (const [ox, oy] of HALF_RING) {
                  const s: TslNode = HT.sample(t1.add(vec2(ox, oy)).mul(inv)).level(0);
                  const c: TslNode = drawn(s);
                  sum.addAssign(s.mul(c));
                  k.addAssign(c);
                }
              });
              t.assign(select(k.greaterThan(0.5), sum.div(max(k, 1)), t));
            });
          }
        }
        // (HALF_MARK: the light the draw added to mark its texels, taken off)
        if (halfMark) return vec4(max(t.rgb.sub(HALF_MARK), vec3(0, 0, 0)), F(1).sub(t.a));
        return vec4(t.rgb, F(1).sub(t.a));
      })();
      material.blending = CustomBlending;
      material.blendEquation = AddEquation;
      material.blendSrc = OneFactor;
      material.blendDst = OneMinusSrcAlphaFactor;
      material.blendSrcAlpha = ZeroFactor;
      material.blendDstAlpha = OneFactor;
      return material;
    }

    /**
     * FOAM: (coverage, shade) of the white water at the pixel, for the 'foam' draw. The foam field gives an
     * amount and the place the water came from (foam.ts); the foam is a net cut from one tiling texture of four
     * ranked noise fields (foam.ts laceTexture) read at that place, at four sizes (a hole is half a wave):
     *   a broad read (72 m a tile, holes 1.4 to 6 m) that bends the place a little, makes the amount patchy,
     *     turns the axis the next is drawn out along, and gives the net its widest holes
     *   a drawn-out read (32 m, holes 0.6 to 2.7 m across and DRAW times that along the way the water has come)
     *   two finer reads (11 m and 3.6 m, the last at tier 0 only): the small holes of a thick sheet, and the
     *     net from close by
     * The white is each field's ridge, the lines where it passes its middle: lines that run on and join, round
     * dark rounded holes, so the white is the connected part. The ridges are joined (a cube root of summed
     * cubes) and cut at one level that falls as the amount rises: thin foam is lengths of the coarse lines
     * lying along the water's way, more is a net with holes metres across, and where the level falls under the
     * fine sizes' strength their nets close the holes until a sheet is left with a few small ones. So a band
     * is as dense as its foam is fresh. Round the lines lies a veil of bubbles too small to draw, and the shade
     * runs from grey where foam is thin to its own white where it is dense, with lumps. The cut is as wide as
     * the pixel (its footprint on the pattern, by each ridge's slope), and a size whose waves pass under the
     * pixel draws no lines and whitens the share of the ground they held: from far off the foam is its amount.
     * Nothing here moves by itself: the pattern is fixed to the water, and on sand the water has left (the
     * film: positionNode above) to the sand.
     * Credit: cutting lace from noise contours (threads where 1 - |2n - 1| nears 1; threads broken where foam
     * is thin), in place of even Voronoi cells, follows `laceLayer` and `lace` in shaders.js of reality-js
     * (aiimpl/reality-js, MIT, copyright (c) 2026 ai_impl). Its noise is computed per pixel and re-forms on a
     * clock; this one is a texture read at the water's own material coordinates and does not.
     */
    const lace = Fn(() => {
      const wetW: TslNode = max(vWet, 1e-4);
      const here: TslNode = positionWorld.xz;
      const depth: TslNode = shoreOld ? vEta.div(wetW).sub(groundAt(here)) : shoreLevelAt(here).add(solver.level).sub(groundAt(here)).toVar();
      const field: TslNode = foam.at(here).toVar();
      // on the water, and on sand the water has just left (the film; never a wall, which has no memory); SHORE: on the
      // water as far as the water's own edge at the pixel
      const onWater: TslNode = shoreOld ? smoothstep(FOAM_FADE[0], FOAM_FADE[1], depth).mul(smoothstep(0, 0.12, vWet)) : edgeCover(depth);
      const cover: TslNode = max(onWater, smoothstep(0.55, 0.95, shoreOld ? field.y : shoreAt(here, groundAt(here)).y)).toVar();
      const q: TslNode = here.add(field.zw).toVar();
      const gx: TslNode = dFdx(q).toVar();
      const gy: TslNode = dFdy(q).toVar();
      const out: TslNode = vec2(0, 1).toVar();
      if (plainFoam) {
        const plain: TslNode = smoothstep(0.1, 0.5, field.x).mul(cover);
        out.assign(vec2(plain, 1));
        return out;
      }
      const [TA, TB, TC] = look.lace;
      const T0 = 72;
      // the pattern's metres under a pixel (the short way across it, or an eighth of the long way)
      const lx: TslNode = length(gx);
      const ly: TslNode = length(gy);
      const foot: TslNode = max(min(lx, ly), max(lx, ly).div(8)).toVar();
      /** One read of the noise at `tile` metres a repeat, turned by `turn` radians; never in the pixel's own
       *  derivatives (the read sits in a branch), so they are handed over. */
      const tap = (at: TslNode, tile: number, turn: number): TslNode => {
        const c = Math.cos(turn) / tile;
        const sn = Math.sin(turn) / tile;
        const r = (v: TslNode): TslNode => vec2(v.x.mul(c).sub(v.y.mul(sn)), v.x.mul(sn).add(v.y.mul(c)));
        return LAC.sample(r(at)).grad(r(gx), r(gy));
      };
      /** 1 while a size's waves (10 to 43 texels) are wider than the pixel, 0 once they are under it. */
      const kept = (tile: number): TslNode => F(1).sub(smoothstep(KEPT[0], KEPT[1], log2(max(foot.mul(LACE / tile), 1e-6))));
      /** v over t, the cut as wide as `a` either side. */
      const over = (v: TslNode, t: TslNode, a: TslNode): TslNode => smoothstep(t.sub(a), t.add(a), v);
      /** How near a ranked field is to its middle contour: 1 on it, 0 at the field's hills and hollows. */
      const ridge = (n: TslNode): TslNode => F(1).sub(n.mul(2).sub(1).abs());
      If(field.x.mul(cover).greaterThan(FOAM_SEEN).and(vDead.lessThan(1e-7)), () => {
        const k0: TslNode = kept(T0).toVar();
        const kA: TslNode = kept(TA).toVar();
        const kB: TslNode = kept(TB).toVar();
        const S0: TslNode = tap(q, T0, 0).toVar();
        const cov: TslNode = clamp(field.x.mul(S0.b.mul(1.1).add(0.45)), 0, FOAM_MAX).toVar();
        const qw: TslNode = q.add(S0.rg.sub(0.5).mul(look.warp)).toVar();
        // ---- the axis the net is drawn out along: the way its water has come (the offset; an axis has no
        // sign, so it is summed at twice its angle, and water going out and back keeps one axis), or the
        // swell's heading where the water has hardly moved; and it wanders from place to place with the broad
        // read (DRAW_WANDER), as the water's own eddies turn it. The noise is read in two of DRAW_BINS fixed
        // frames, the ones either side of that axis, each DRAW times longer along it than across: a read in a
        // fixed frame cannot swim when the axis turns; the two change places by their weights.
        const o: TslNode = field.zw;
        const axis: TslNode = vec2(o.x.mul(o.x).sub(o.y.mul(o.y)), o.x.mul(o.y).mul(2))
          .div(max(length(o), 1e-3))
          .add(vec2(travel2[0] * DRAW_REST + 1e-5, travel2[1] * DRAW_REST))
          .toVar();
        const bin: TslNode = atan(axis.y, axis.x)
          .mul(DRAW_BINS / (2 * Math.PI))
          .add(DRAW_BINS)
          .add(S0.r.add(S0.g).sub(1).mul((DRAW_WANDER * DRAW_BINS) / Math.PI))
          .toVar();
        const b0: TslNode = floor(bin).toVar();
        const wb: TslNode = smoothstep(0.2, 0.8, bin.sub(b0)).toVar();
        const th0: TslNode = mod(b0, DRAW_BINS).mul(Math.PI / DRAW_BINS).toVar();
        const th1: TslNode = mod(b0.add(1), DRAW_BINS).mul(Math.PI / DRAW_BINS).toVar();
        const c0: TslNode = cos(th0).toVar();
        const s0: TslNode = sin(th0).toVar();
        const c1: TslNode = cos(th1).toVar();
        const s1: TslNode = sin(th1).toVar();
        // two ranked fields mixed keep their spread
        const spread: TslNode = sqrt(wb.mul(wb).add(F(1).sub(wb).mul(F(1).sub(wb)))).toVar();
        const drawn = (at: TslNode, tile: number, ratio: number): TslNode => {
          const one = (c: TslNode, sn: TslNode, th: TslNode): TslNode => {
            const r = (v: TslNode): TslNode => vec2(v.x.mul(c).add(v.y.mul(sn)).div(tile * ratio), v.y.mul(c).sub(v.x.mul(sn)).div(tile));
            return LAC.sample(r(at).add(vec2(th.mul(0.61), th.mul(0.37)))).grad(r(gx), r(gy));
          };
          return mix(one(c0, s0, th0), one(c1, s1, th1), wb).sub(0.5).div(spread).add(0.5);
        };
        const A: TslNode = drawn(qw, TA, DRAW).toVar();
        const B: TslNode = tap(qw, TB, 1.1).toVar();
        // (the finest size, tier 0 only)
        const vC: TslNode = F(0).toVar();
        const kC: TslNode = F(0).toVar();
        const lump: TslNode = A.g.sub(0.5).mul(kA).mul(0.2).add(B.g.sub(0.5).mul(kB).mul(0.2)).toVar();
        If(uLaceFine.greaterThan(0.5), () => {
          const C: TslNode = tap(qw, TC, 2.3).toVar();
          kC.assign(kept(TC));
          vC.assign(max(ridge(C.r), 0).mul(kC).mul(NET[3]));
          lump.addAssign(C.g.sub(0.5).mul(kC).mul(0.16));
        });
        // ---- the net. Each size's ridge is its field's middle contour: a line that wanders on without an end
        // and closes round the field's hills and hollows, so what it leaves dark are rounded holes. The broad
        // one is bent by the drawn-out one and that by the next, so a line is ragged at every size under it,
        // and each is stronger in some places than others (by a field of another size), so that as the foam
        // thins its lines break into lengths, here before there.
        const s: TslNode = smoothstep(SHARE[0], SHARE[1], cov).toVar();
        const [w0, wA, wB, wC] = NET;
        const v0: TslNode = max(ridge(S0.a.add(A.b.sub(0.5).mul(0.3))), 0).mul(k0).mul(A.a.mul(0.36).add(0.82)).mul(w0).toVar();
        const vA: TslNode = max(ridge(A.r.add(B.b.sub(0.5).mul(0.25))), 0).mul(kA).mul(S0.g.mul(0.36).add(0.82)).mul(wA).toVar();
        const vB: TslNode = max(ridge(B.r), 0).mul(kB).mul(wB).toVar();
        // The sizes are joined as a cube root of summed cubes: each line stands by its own strength (a net
        // stays joined however thin), and two that meet fill the corner between them (a hole is round).
        const cubes: TslNode = v0.mul(v0).mul(v0).add(vA.mul(vA).mul(vA)).add(vB.mul(vB).mul(vB)).add(vC.mul(vC).mul(vC));
        const net: TslNode = pow(max(cubes, 1e-6), 1 / 3).toVar();
        // The level the net is cut at falls as the foam thickens: over the two coarse sizes' strength there
        // are only lengths of line, wisps; under it a net whose lines widen and whose holes close; under the
        // fine sizes' strength their nets fill the holes, and a sheet is left with a few small ones.
        const level: TslNode = mix(F(CUT[0]), F(CUT[1]), clamp(cov.sub(CUT_AT[0]).div(CUT_AT[1] - CUT_AT[0]), 0, 1)).toVar();
        // the cut, as wide as the pixel: a ranked field's slope is about 0.1 a texel and a ridge's twice that
        const slope = (tile: number): number => (0.2 * LACE) / tile;
        const lean = (v: TslNode): TslNode => v.div(net).mul(v.div(net));
        const steep: TslNode = lean(v0).mul(w0 * slope(T0)).add(lean(vA).mul(wA * slope(TA))).add(lean(vB).mul(wB * slope(TB))).add(lean(vC).mul(wC * slope(TC)));
        const cut: TslNode = over(net, level, max(foot.mul(steep).mul(0.55), 0.012));
        // a size whose waves are under the pixel draws no lines: it whitens the share of the ground they held
        const held = (k: TslNode, w: number): TslNode => F(1).sub(F(1).sub(k).mul(clamp(F(1).sub(level.div(w)), 0, 1)));
        const white: TslNode = F(1).sub(F(1).sub(cut).mul(held(k0, w0)).mul(held(kA, wA)).mul(held(kB, wB)).mul(held(kC, wC))).toVar();
        // round the lines a veil of bubbles too small to draw, thinning into the holes: a hole's middle is water
        const dens: TslNode = s;
        const veil: TslNode = dens.mul(dens).mul(VEIL).mul(smoothstep(level.mul(0.4), level, net));
        const alpha: TslNode = mix(veil, F(1), white.mul(mix(F(0.8), F(0.98), dens))).mul(smoothstep(0.02, 0.1, cov)).mul(cover);
        // thin foam is grey with the water under it, a thick sheet is the foam's own white
        const shade: TslNode = mix(F(BODY[0]), F(BODY[1]), dens).mul(lump.add(1));
        out.assign(vec2(alpha, clamp(shade, 0.3, 1.15)));
      });
      return out;
    });

    /** The water's coverage at a world (x, z), as the picture forms it (its `cover`). */
    const coverAt = (here: TslNode): TslNode => {
      const sea: TslNode = LV.sample(latticeAt(here)).toVar();
      if (!shoreOld) return edgeCover(shoreLevelAt(here).add(solver.level).sub(groundAt(here)));
      const depth: TslNode = sea.x.div(max(sea.y, 1e-4)).add(solver.level).sub(groundAt(here));
      return smoothstep(FADE[0], FADE[1], depth).mul(smoothstep(0, 0.12, sea.y));
    };
    /** The near ripples' amplitude: none on water a centimetre deep, none under foam (light.ts). */
    const nearAmp = (h: TslNode, foamOn: TslNode): TslNode => smoothstep(0.01, 0.08, h).mul(F(1).sub(smoothstep(0.05, 0.6, foamOn)));
    const picture = (sunLit: TslNode | null): TslNode => {
      const here: TslNode = positionWorld.xz;
      // the sea at the pixel, between the lattice's four vertices round it
      const lattice: TslNode = latticeAt(here).toVar();
      const sea: TslNode = LV.sample(lattice).toVar();
      const afloat: TslNode = FL.sample(lattice).toVar();
      const wetW: TslNode = max(sea.y, 1e-4);
      const level: TslNode = (shoreOld ? sea.x.div(wetW) : shoreLevelAt(here)).add(solver.level).toVar();
      // the still surface under the pixel: a river's at the cell there (solver.ts, the river), else the level
      const still0: TslNode | number = solver.R
        ? solver.stillAt(ivec2(clamp(floor(here.sub(vec2(OX, OZ)).div(dx)), vec2(0, 0), vec2(nx - 1, ny - 1)))).toVar()
        : solver.level;
      // the pixel's level is the wet vertices' (a dry vertex carries no weight), its depth that level over the ground
      const depth: TslNode = level.sub(groundAt(here)).toVar();
      const cover: TslNode = (shoreOld ? smoothstep(FADE[0], FADE[1], depth).mul(smoothstep(0, 0.12, sea.y)) : edgeCover(depth)).toVar();
      const h: TslNode = max(depth, 0).toVar();
      const toEye: TslNode = cameraPosition.sub(positionWorld).toVar();
      const range: TslNode = length(toEye).toVar();
      const V: TslNode = toEye.div(range).toVar();
      // the ripple layer while it is awake, one filtered read: (h, dh/dx, dh/dz). Its slope rides on the swell's;
      // its height lifts the crests' light and ruffle as the swell's own does (not the column's depth)
      const rip: TslNode = ripples
        ? Fn(() => {
            const r: TslNode = vec3(0, 0, 0).toVar();
            If(ripples.awake.greaterThan(0.5), () => {
              r.assign(ripples.at(here).xyz);
            });
            return r;
          })().toVar()
        : vec3(0, 0, 0);
      const swell: TslNode = sea.zw.add(rip.yz).toVar();
      const lifted: TslNode = level.add(rip.x);

      // ---- the path through the water, by the level surface (a ripple must not flicker the colour)
      // (the bed's light through the column, its forward-scattered share kept (light.ts FORWARD); the column's own
      // colour builds against the beam alone. ?light=old and ?forward=off: the beam alone for both.)
      const T: TslNode = bedTransmittance(absorb, h, V.y, uSunPath, forward).toVar();
      const Tcol: TslNode = forward > 0 ? bedTransmittance(absorb, h, V.y, uSunPath).toVar() : T;
      // the milk: water that foam has just left, or lies on, is full of bubbles; they send the light back
      // before the column can colour it. None in water too thin to hold any.
      // And the film (foam.ts FILM): water the surf has clouded with bubbles and sand between the bores. It hides
      // the bed (up to CLOUD of it), and what the column sends back there is the water's own deep colour paled
      // FILM_PALE of the way to the milk: stirred water reads as deep water, a little milky, not as the bed.
      const thick: TslNode = F(1).sub(exp(h.mul(-3))).toVar();
      // (over open water outside the surf, as foam.ts reads it, the foam is a whitecap's few metres: read on the
      // lattice, a vertex every second cell, any trace of it would be a round glow twice its size, so there the milk
      // starts where the foam itself is drawn)
      const stillD: TslNode = max(depth.sub(level.sub(still0)), 0.05);
      const zoneS: TslNode = smoothstep(solver.gate[0] * 0.5, solver.gate[1], afloat.w.div(wetW).div(stillD));
      const openS: TslNode = smoothstep(1.5, 5, h).mul(F(1).sub(zoneS));
      const fromFoam: TslNode = smoothstep(mix(F(0.02), F(0.45), openS), mix(F(0.6), F(0.95), openS), afloat.z.div(wetW)).mul(MILK).mul(thick).toVar();
      const filmed: TslNode = (SH ? SH.sample(lattice).z : FM.sample(lattice).x).div(wetW).mul(CLOUD).mul(thick).toVar();
      const milk: TslNode = F(1).sub(F(1).sub(fromFoam).mul(F(1).sub(filmed))).toVar();
      // SHORE, the swash's line: a thin white edge where the water runs out on the sand, a few millimetres of the
      // water's own depth wide (so a hand's breadth on a beach), brighter where the swash's front carries foam;
      // its alpha kept to what a pixel can hold once it is narrower than one (the depth's change across the pixel)
      const edgeLine: TslNode = shoreOld
        ? F(0)
        : Fn(() => {
            const over: TslNode = max(depth.sub(EDGE_DEPTH), 0);
            const across: TslNode = max(dFdx(depth).abs().add(dFdy(depth).abs()), 1e-5);
            const front: TslNode = mix(F(LINE[1]), F(1), smoothstep(0.05, 0.4, afloat.z.div(wetW)));
            return exp(over.div(-LINE[0])).mul(front).mul(LINE[2]).mul(clamp(F(LINE[0]).div(across).mul(0.5), 0, 1)).mul(cover);
          })().toVar();

      // (lab: ?waterdebug=depth, the veil black and the light depth over 5 cm in red, cover in green, the milk in blue)
      if (debugDraw === 'depth') {
        if (part === 'veil') return vec3(0, 0, 0);
        return vec3(clamp(depth.div(0.05), 0, 1), cover, milk);
      }
      if (debugDraw === 'shore' && SH) {
        if (part === 'veil') return vec3(0, 0, 0);
        const t: TslNode = SH.sample(latticeAt(here));
        const raw: TslNode = LV.sample(latticeAt(here));
        return vec3(t.y.div(40), raw.x.add(solver.level).sub(groundAt(here)).mul(20).clamp(0, 1), depth.mul(20).clamp(0, 1));
      }
      // (lab: ?waterdebug=depthm, the depth in metres: red = depth / 8, green = fract(depth), blue = cover)
      if (debugDraw === 'depthm') {
        if (part === 'veil') return vec3(0, 0, 0);
        return vec3(clamp(depth.div(8), 0, 1), depth.fract(), cover);
      }
      // (lab: ?waterdebug=bins, the depth by bins as colour codes that survive the tone curve: 2-6 cm red, 6-15 green,
      // 15-30 blue, 30-50 yellow, 50-80 magenta, 80-120 cyan, 120-200 white, else black)
      if (debugDraw === 'bins') {
        if (part === 'veil') return vec3(0, 0, 0);
        const inBin = (a: number, b: number): TslNode => select(depth.greaterThanEqual(a).and(depth.lessThan(b)), F(1), F(0));
        const b1 = inBin(0.02, 0.06), b2 = inBin(0.06, 0.15), b3 = inBin(0.15, 0.3), b4 = inBin(0.3, 0.5);
        const b5 = inBin(0.5, 0.8), b6 = inBin(0.8, 1.2), b7 = inBin(1.2, 2);
        return vec3(b1.add(b4).add(b5).add(b7), b2.add(b4).add(b6).add(b7), b3.add(b5).add(b6).add(b7)).mul(4).mul(cover);
      }
      if (debugDraw === 'level') {
        if (part === 'veil') return vec3(0, 0, 0);
        const g: TslNode = groundAt(here);
        return vec3(level.mul(50).fract(), g.mul(50).fract(), select(depth.greaterThan(0), F(1), F(0)));
      }
      if (part === 'veil' && term && term !== 'bed') return vec3(0, 0, 0);
      if (part === 'veil') {
        // Fresnel by the swell's slope, every ripple inside the mean
        const Ns: TslNode = normalize(vec3(swell.x.negate(), 1, swell.y.negate()));
        const mu: TslNode = clamp(dot(Ns, V), 0, 1);
        const sigma = look.slope * Math.SQRT1_2;
        const Fm = pow(F(1).sub(mu), 5 * Math.exp(-2.69 * sigma)).div(1 + 22.7 * Math.pow(sigma, 1.5));
        const Fr = F(F0).add(Fm.mul(1 - F0));
        // CAUSTICS (light.ts): the sun the near ripples focus on the bed, on the sun's share of the bed's light
        let lightOnBed: TslNode = F(1);
        if (caustics && near) {
          const fx: TslNode = dFdx(here);
          const fy: TslNode = dFdy(here);
          const lx: TslNode = length(fx);
          const ly: TslNode = length(fy);
          const footV: TslNode = max(min(lx, ly), max(lx, ly).div(8));
          // (all of it in a branch: nothing is worked out where the bed cannot be seen, or its net would be blurred away,
          // the sun's width over a path of 8 m and more)
          lightOnBed = Fn(() => {
            const k: TslNode = F(1).toVar();
            If(T.y.greaterThan(0.004).and(h.mul(uSunPath).lessThan(8)).and(footV.lessThan(0.06)), () => {
              const ampN: TslNode = nearAmp(h, afloat.z.div(wetW));
              const longV: TslNode = windsea ? F(1).sub(windsea.fade(depth.sub(level.sub(still0)), afloat.w.div(wetW))) : F(0);
              const I: TslNode = near.caustic(here, footV, h.mul(uSunPath), ampN, longV);
              const lum = (c: TslNode): TslNode => dot(c, vec3(0.2126, 0.7152, 0.0722));
              const sunE: TslNode = lum(uSun).mul(max(uSunDir.y, 0));
              const share: TslNode = sunE.div(max(sunE.add(lum(skyMean).mul(Math.PI)), 1e-6));
              k.assign(F(1).add(share.mul(I.sub(1))));
            });
            return k;
          })();
        }
        const veil: TslNode = mix(vec3(1, 1, 1), T.mul(F(1).sub(Fr)).mul(F(1).sub(milk)).mul(lightOnBed), cover).mul(F(1).sub(edgeLine));
        return past ? veil.mul(F(1).sub(pastShare(here, V, h).mul(cover))) : veil;
      }

      // ---- ripples: a pixel's footprint on the water, metres (the short way across it, or an eighth of the long way)
      const ddx: TslNode = dFdx(here);
      const ddy: TslNode = dFdy(here);
      const lx: TslNode = length(ddx);
      const ly: TslNode = length(ddy);
      const foot: TslNode = max(min(lx, ly), max(lx, ly).div(8)).toVar();
      const flow: TslNode = afloat.xy.div(wetW).toVar();
      // the gusts: slow patches of ruffled water with slicks between them, at two sizes, passing at the wind's
      // speed; and the swell's own hand in it: a crest stands up into the wind, a trough lies in its lee
      const gust: TslNode = RIP.sample(here.div(gustTile).sub(uDriftG)).b;
      const gust3: TslNode = RIP.sample(here.div(gustTile / 3).sub(uDriftG.mul(3)).add(0.37)).b;
      const patch: TslNode = smoothstep(0.22, 0.78, gust.mul(0.6).add(gust3.mul(0.4))).mul(1.3).add(0.3);
      const stood: TslNode = clamp(lifted.sub(still0).mul(0.5), -0.4, 0.5).add(1);
      // thin water carries none; a breaking front is all foam
      const ruffle: TslNode = F(look.slope).mul(patch).mul(stood).mul(smoothstep(0.02, 0.5, h)).toVar();
      const two = (uv: TslNode, carried: TslNode): TslNode => {
        const a = RIP.sample(uv.sub(carried.mul(uFlow.x))).rg;
        const b = RIP.sample(uv.sub(carried.mul(uFlow.y))).rg;
        return mix(b, a, uFlow.z).sub(0.5).mul(2 * RIPPLE_RANGE);
      };
      const sA: TslNode = two(here.div(tileA).sub(uDriftA), flow.div(tileA));
      const hereB: TslNode = vec2(here.x.mul(cB).sub(here.y.mul(sB)), here.x.mul(sB).add(here.y.mul(cB)));
      const flowB: TslNode = vec2(flow.x.mul(cB).sub(flow.y.mul(sB)), flow.x.mul(sB).add(flow.y.mul(cB)));
      // the fine scale is not read at all once a tier has shed it
      const gB: TslNode = Fn(() => {
        const g: TslNode = vec2(0, 0).toVar();
        If(uFine.greaterThan(0.5), () => {
          g.assign(two(hereB.div(tileB).sub(uDriftB), flowB.div(tileB)));
        });
        return g;
      })().toVar();
      const sBw: TslNode = vec2(gB.x.mul(cB).add(gB.y.mul(sB)), gB.y.mul(cB).sub(gB.x.mul(sB)));
      // each scale holds half the variance; the texture's waves are 8 to 64 texels long, and a mip of footprint f
      // has averaged away those shorter than about 2 f
      const kept = (tile: number): TslNode => F(1).sub(smoothstep(1.5, 5, log2(max(foot.mul(RIPPLE / tile), 1e-6))));
      const lostA: TslNode = F(1).sub(kept(tileA));
      const lostB: TslNode = mix(F(1), F(1).sub(kept(tileB)), uFine);
      let ripple: TslNode = sA.add(sBw).mul(Math.SQRT1_2).mul(ruffle).toVar();
      let lost: TslNode = ruffle.mul(ruffle).mul(lostA.add(lostB).mul(0.5));
      let amplitude: TslNode | null = null;
      if (windsea) {
        // the wind sea in place of the tiling ripples (windsea.ts; ?windsea=off for the old): its slopes under the
        // same gusts and the same crests' roughening, faded where the swell breaks, over shallows and under foam;
        // what its tiles cannot show at this footprint, and what no tile holds, as roughness
        const still: TslNode = depth.sub(level.sub(still0));
        const calm: TslNode = windsea
          .fade(still, afloat.w.div(wetW))
          .mul(F(1).sub(smoothstep(0.05, 0.6, afloat.z.div(wetW))))
          .mul(smoothstep(0.02, 0.5, h));
        const amp: TslNode = patch.mul(stood).mul(calm).toVar();
        amplitude = amp;
        const ws = windsea.pixel(here, flow, foot, ab ? uLeanAB : ctx.def.water?.look?.lean === true);
        ripple = ws.slope.mul(amp).toVar();
        lost = ws.lost.mul(amp.mul(amp));
      }
      if (near) {
        // the near ripples (light.ts) over the wind sea: the long band where the wind sea has faded; they take the wind
        // sea's residual over (it was roughness at every pixel), and hand back as roughness what the pixel cannot hold
        const ampN: TslNode = nearAmp(h, afloat.z.div(wetW)).mul(patch).mul(stood).toVar();
        const longN: TslNode = F(1).sub(windsea!.fade(depth.sub(level.sub(still0)), afloat.w.div(wetW)));
        const ns = near.slope(here, foot, longN, ddx, ddy, ampN);
        ripple = ripple.add(ns.slope.mul(ampN)).toVar();
        const ampW: TslNode = amplitude ?? F(0);
        lost = max(lost.sub(ampW.mul(ampW).mul(windsea!.residual)), 0).add(ns.lost.mul(ampN.mul(ampN)));
      }
      // the island's own slopes (WaterLook.slopes: a boat's wake) join here, so everything below sees them; absent,
      // no node at all is made, so the shaders' text is the same as without the hook
      const own: TslNode | null = ownSlopes ? vec3(ownSlopes(here)).toVar() : null;
      const slope: TslNode = (own ? swell.add(ripple).add(own.xy) : swell.add(ripple)).toVar();
      const N: TslNode = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
      // GGX alpha squared: the polish, the slopes the mips took (alpha^2 = the mean square slope), and the change
      // of the resolved slope across the pixel (Kaplanyan and others' specular antialiasing: half the squared
      // derivative, capped)
      const sdx: TslNode = dFdx(slope);
      const sdy: TslNode = dFdy(slope);
      const across: TslNode = min(dot(sdx, sdx).add(dot(sdy, sdy)).mul(0.5), 0.09);
      // (SHORE: water a few millimetres deep lies over the sand's own grains and is no mirror: rough until a few
      // centimetres, so a swash's film seen low is a sheen, not a sheet of sky)
      const grains: TslNode = shoreOld || look.thinRough <= 0 ? F(0) : F(look.thinRough).mul(F(1).sub(smoothstep(EDGE_DEPTH, 0.03, h)));
      const a2: TslNode = clamp(F(POLISH).add(lost).add(across).add(grains), POLISH, 0.25).toVar();

      // ---- the mirror: mean Fresnel over the slopes inside the pixel (Bruneton's fit), the sky where the mirror points
      const mu: TslNode = clamp(dot(N, V), 0, 1).toVar();
      const sigma: TslNode = sqrt(a2.mul(0.5));
      const Fm: TslNode = pow(F(1).sub(mu), exp(sigma.mul(-2.69)).mul(5)).div(F(1).add(pow(sigma, 1.5).mul(22.7)));
      const Fr: TslNode = F(F0).add(Fm.mul(1 - F0)).toVar();
      const R: TslNode = reflect(V.negate(), N).toVar();
      // a facet that mirrors downward shows other water, which shows the sky lower down: fold it up
      const Rup: TslNode = normalize(vec3(R.x, R.y.abs().add(sqrt(a2).mul(0.5)), R.z));
      // MIRROR (mirror.ts, `water.mirror`): the scene's reflection over the sky's, through the same slopes
      const mirror: TslNode = (reflection ? reflection(skyIn(Rup), Rup, a2) : skyIn(Rup)).mul(Fr);

      // ---- the sun's glint
      // (PAST: the engine's shadow map covers the slab; out of it the cape's shadow is FAR's)
      const pastK: TslNode | null = past ? pastShare(here, V, h).toVar() : null;
      const lit: TslNode =
        wide && shadeNode
          ? mix(sunLit ?? F(1), shadeNode(here), smoothstep(-2, 2, max(here.x.abs().sub(SW / 2), here.y.abs().sub(SD / 2)))).toVar()
          : (sunLit ?? F(1));
      const L: TslNode = uSunDir;
      const Hv: TslNode = normalize(L.add(V)).toVar();
      const nh: TslNode = clamp(dot(N, Hv), 0, 1);
      const nl: TslNode = clamp(dot(N, L), 0, 1);
      const vh: TslNode = clamp(dot(V, Hv), 0.05, 1);
      const dd: TslNode = nh.mul(nh).mul(a2.sub(1)).add(1);
      const Dggx: TslNode = a2.div(dd.mul(dd).mul(Math.PI));
      const Fh: TslNode = F(F0).add(pow(F(1).sub(vh), 5).mul(1 - F0));
      // Kelemen's visibility, 1 / (4 (v.h)^2)
      const glint: TslNode = uSun.mul(lit).mul(nl).mul(Dggx).mul(Fh).div(vh.mul(vh).mul(4));

      // ---- the column's own light
      const Ns: TslNode = normalize(vec3(swell.x.negate(), 1, swell.y.negate()));
      const crest: TslNode = F(1).add(clamp(lifted.sub(solver.R ? still0 : (ctx.def.water?.level ?? 0)), -1, 1.5).mul(look.crest));
      const arriving: TslNode = uSun.mul(lit).mul(max(dot(Ns, L), 0)).div(Math.PI).add(skyMean).toVar();
      const scatter: TslNode = deep.mul(arriving).mul(F(1).sub(Tcol)).mul(F(1).sub(Fr)).mul(crest);
      const clouded: TslNode = mix(scatter, mix(deep, milkColour, FILM_PALE).mul(arriving).mul(F(1).sub(Fr)).mul(crest), filmed);
      const milky: TslNode = mix(clouded, milkColour.mul(arriving).mul(F(1).sub(Fr)), fromFoam);
      // (the swash's line, lit as the foam is: the sun on the swell's slope and the sky)
      const lineLit: TslNode = foamColour.mul(uSun.mul(lit).mul(max(dot(Ns, L), 0)).mul(BODY[1]).div(Math.PI).add(skyMean)).mul(edgeLine);
      // (PAST: the bed's light, where no ground is drawn under the water)
      const body: TslNode =
        pastK && bedColour ? milky.add(bedColour.mul(uSun.mul(lit).mul(max(L.y, 0)).div(Math.PI).add(bedSky)).mul(T).mul(F(1).sub(Fr)).mul(F(1).sub(milk)).mul(pastK)) : milky;
      const sent: TslNode = body.add(mirror).add(glint).mul(cover).mul(F(1).sub(edgeLine)).add(lineLit);
      if (debugDraw === 'ripple' && part === 'light') return vec3(amplitude ?? ruffle, length(ripple).mul(4), a2.mul(10));
      if (term && part === 'light') {
        const only: Record<string, TslNode> = { column: milky, mirror, glint };
        return (only[term] ?? vec3(0, 0, 0)).mul(cover);
      }
      if (part === 'light' && fold) {
        // FOLD: the white water over the light, as the foam's own draw laid it (out = what is there * (1 - a) + a *
        // white): this draw's blend is premultiplied over, and the veil's product is under it, so the frame comes out
        // (under * veil + sent) * (1 - a) + a * white, the three draws' result in two.
        // (lab: ?foamfield=bilinear reads the field between its four cells, as the old foam did)
        const fz: TslNode = (ctx.query.get('foamfield') === 'bilinear' ? foam.at(here) : foamField(here)).toVar();
        const q: TslNode = here.add(fz.zw).toVar();
        // (derivatives here, where they are defined: the pattern is worked out in a branch)
        const gxq: TslNode = dFdx(q).toVar();
        const gyq: TslNode = dFdy(q).toVar();
        // the island's own white (WaterLook.slopes' z: a boat's wash) taken as foam, so the lace is cut from it as
        // from the sea's own; absent, the field's amount as it was
        const amt: TslNode = own ? max(fz.x, own.z).toVar() : fz.x;
        const amountD: TslNode = vec2(dFdx(amt), dFdy(amt)).toVar();
        // on the water, and on sand the water has just left (the memory: shoreAt)
        // (the memory through the B-spline too: one texture fewer than shoreAt's four loads of the field, for WebGL2's 16)
        const coverF: TslNode = max(cover, smoothstep(0.55, 0.95, max(smoothstep(EDGE_DEPTH, EDGE_DEPTH + 0.004, depth), fz.y))).toVar();
        const plainA: TslNode = smoothstep(0.1, 0.5, amt).mul(coverF);
        // where the island's own white, not the sea's foam, is what is white (a boat's wash), its lace is drawn without
        // the finest size and the bubbles: the wash costs by the area it whitens (High places' ferry, the trail's low
        // view: its froth about 0.24 ms). ?islandwhite=lace draws them there too.
        const fineHere: TslNode = own && ctx.query.get('islandwhite') !== 'lace' ? uLaceFine.mul(select(fz.x.greaterThanEqual(own.z), float(1), float(0))) : uLaceFine;
        const white: TslNode = (
          plainFoam
            ? vec2(plainA, 1)
            : froth(frothLook, { amount: amt, amountD, q, gx: gxq, gy: gyq, offset: fz.zw, cover: coverF, fine: fineHere })
        ).toVar();
        const a: TslNode = white.x.toVar();
        // lit as a matt white thing lying on the swell: the sun (and its shadow) and the sky, times its own lumps
        const foamLit: TslNode = foamColour.mul(uSun.mul(lit).mul(max(dot(Ns, L), 0)).mul(white.y).div(Math.PI).add(skyMean));
        foldA = a;
        foldCover = cover;
        return sent.mul(F(1).sub(a)).add(foamLit.mul(a));
      }
      if (part === 'light') return sent;

      // ---- the copy route: the frame so far, read where the bent ray lands. A ray through a surface of slope s
      // turns by about (1 - 1 / n) s, so the bed's picture moves depth * (1 - 1 / n) * s; never more than half
      // the depth, and not at all if the place it would be read from is dry.
      const move: TslNode = ripple.add(swell).mul(h).mul((1 - 1 / INDEX) * look.refraction).mul(uBend).toVar();
      const far: TslNode = length(move);
      const capped: TslNode = move.mul(min(F(1), h.mul(0.5).div(max(far, 1e-5)))).toVar();
      const wetThere: TslNode = smoothstep(0.02, 0.2, level.sub(groundAt(here.add(capped))));
      const moved: TslNode = capped.mul(wetThere);
      const VP: TslNode = cameraProjectionMatrix.mul(cameraViewMatrix);
      const c0: TslNode = VP.mul(vec4(positionWorld, 1)).toVar();
      const c1: TslNode = VP.mul(vec4(positionWorld.x.add(moved.x), positionWorld.y, positionWorld.z.add(moved.y), 1)).toVar();
      const shift: TslNode = c1.xy.div(c1.w).sub(c0.xy.div(c0.w)).mul(vec2(0.5, -0.5));
      const under: TslNode = viewportSharedTexture(screenUV.add(shift)).rgb;
      return under.mul(mix(vec3(1, 1, 1), T.mul(F(1).sub(Fr)).mul(F(1).sub(milk)), cover)).add(sent);
    };

    if (part === 'foam') {
      const white: TslNode = lace().toVar();
      material.opacityNode = white.x;
      // lit as a matt white thing lying on the swell: the sun (and its shadow) and the sky, times its own lumps
      const lit = (sun: TslNode): TslNode => {
        const Ns: TslNode = normalize(vec3(vSlope.x.negate(), 1, vSlope.y.negate()));
        // its lumps shade themselves: a hollow has the sky's light and little of the sun's
        const arriving: TslNode = uSun.mul(sun).mul(max(dot(Ns, uSunDir), 0)).mul(white.y).div(Math.PI).add(skyMean);
        return foamColour.mul(arriving).mul(white.x);
      };
      material.setupLightingModel = () => new WaterLight(lit) as unknown as ReturnType<NodeMaterial['setupLightingModel']>;
      // The air (the scene's fogNode, sky.ts THE AIR) over white water whose colour comes already multiplied by its
      // coverage. The fog node gives rgb * t + haze, the haze whole whatever the alpha, and this draw lays its
      // colour over a frame that already holds the water's own haze (rgb + what is there * (1 - alpha)): so on
      // every triangle the draw kept (all the foam's lattice triangles near any foam at all) it added the
      // haze a second time, at full strength, where its foam was nothing. From his straight-down view at 420 m
      // that is about 5% of the dome's colour: pale squares with the lattice's stepped edges round every
      // pointer's trail and every whitecap (screenshot 01 of his second review; 8 October 2026). The fog is
      // given the foam's own colour (unmultiplied) and its result multiplied back by the coverage, so the haze
      // is the foam's share of it and none where there is no foam.
      material.setupOutput = function (this: NodeMaterial, builder: { fogNode?: TslNode | null }, outputNode: TslNode): TslNode {
        const fogNode = this.fog === true ? builder.fogNode : null;
        if (!fogNode) return outputNode;
        const a: TslNode = outputNode.a;
        output.assign(vec4(outputNode.rgb.div(max(a, 1e-4)), a));
        return vec4(vec4(fogNode).rgb.mul(a), a);
      } as unknown as NodeMaterial['setupOutput'];
      // over what is there: the colour comes already multiplied by the coverage
      material.blending = CustomBlending;
      material.blendEquation = AddEquation;
      material.blendSrc = OneFactor;
      material.blendDst = OneMinusSrcAlphaFactor;
      material.blendSrcAlpha = ZeroFactor;
      material.blendDstAlpha = OneFactor;
    } else if (part === 'veil') {
      material.colorNode = picture(null);
      material.blending = CustomBlending;
      material.blendEquation = AddEquation;
      material.blendSrc = ZeroFactor;
      material.blendDst = SrcColorFactor;
      material.blendSrcAlpha = ZeroFactor;
      material.blendDstAlpha = OneFactor;
    } else {
      material.setupLightingModel = () => new WaterLight(picture) as unknown as ReturnType<NodeMaterial['setupLightingModel']>;
      if (part === 'light') {
        // The air over the light this draw adds. The fog node gives rgb * t + haze, the haze whole whatever the
        // water's coverage, and the frame under this draw already holds the ground's haze (the veil keeps all of it
        // where the coverage is 0): so wherever the sheet stands over its drawn ground and the water is not there,
        // the haze came twice. At coarse cells the dry sheet (half a metre under the solver's bed) stands over the
        // island's finer ground in hollows and along streams: High places' bowl-village at 6.25 m cells and 20 km
        // of air showed blue patches with the lattice's edges 50 to 100 m above the town (hp3-A; none at
        // 1,000 km, none with this draw hidden). The haze is given the coverage's share, as the foam's below.
        material.setupOutput = function (this: NodeMaterial, builder: { fogNode?: TslNode | null }, outputNode: TslNode): TslNode {
          const fogNode = this.fog === true ? builder.fogNode : null;
          if (fold) {
            // FOLD: the foam's coverage is the output's alpha (the blend is premultiplied over), and the air is given
            // the share of the water and the foam together: the water's cover where there is no foam, all of it under
            // a sheet (the light's c and the foam's own a, as the two draws gave it)
            const a: TslNode = foldA ?? F(0);
            if (!fogNode) return vec4(outputNode.rgb, a);
            const c: TslNode = foldCover ?? coverAt(positionWorld.xz);
            const k: TslNode = c.mul(F(1).sub(a)).add(a).toVar();
            output.assign(vec4(outputNode.rgb.div(max(k, 1e-4)), a));
            return vec4(vec4(fogNode).rgb.mul(k), a);
          }
          if (!fogNode) return outputNode;
          const c: TslNode = coverAt(positionWorld.xz).toVar();
          output.assign(vec4(outputNode.rgb.div(max(c, 1e-4)), outputNode.a));
          return vec4(vec4(fogNode).rgb.mul(c), outputNode.a);
        } as unknown as NodeMaterial['setupOutput'];
        material.blending = CustomBlending;
        material.blendEquation = AddEquation;
        material.blendSrc = OneFactor;
        material.blendDst = fold ? OneMinusSrcAlphaFactor : OneFactor;
        material.blendSrcAlpha = ZeroFactor;
        // (HALF: in its own target the alpha keeps what the foam leaves of the frame under it, from 1, for 'comp')
        material.blendDstAlpha = halfDraw ? OneMinusSrcAlphaFactor : OneFactor;
      }
    }
    // the hand-over to what stands behind the slab (backdrop.ts; `ctx.water.toBackdrop`)
    if (backdrop) fadeToBackdrop(ctx, material, BLEND_OF[part], backdrop, () => smoothstep(solver.level, solver.level + 0.05, groundAt(positionWorld.xz)), openFade);
    if (backdrop && fold && part === 'light') {
      // FOLD: the light's draw now carries the foam: as the backdrop comes in (backdrop.ts adds it to this draw's
      // light) the foam's coverage goes with the foam's own share, as its draw's 'over' faded it. Exact at either end;
      // between, the foam lies a * t * (1 - t) of the light-to-backdrop difference off the three draws' result
      const inner = material.setupOutput;
      const amount = backdrop.amount as unknown as TslNode;
      material.setupOutput = function (this: NodeMaterial, builder: unknown, outputNode: TslNode): TslNode {
        const out: TslNode = vec4((inner as (this: NodeMaterial, ...a: unknown[]) => TslNode).call(this, builder, outputNode)).toVar();
        const t: TslNode = openFade ? max(amount, openFade()) : amount;
        return vec4(out.rgb, out.a.mul(F(1).sub(t)));
      } as unknown as NodeMaterial['setupOutput'];
    }
    if (halfDraw && part === 'light' && halfMark) {
      // HALF, the mark: every texel this draw reaches is drawn, water or none (HALF_MARK; 'comp' takes it off)
      const marked = material.setupOutput;
      material.setupOutput = function (this: NodeMaterial, builder: unknown, outputNode: TslNode): TslNode {
        const out: TslNode = vec4((marked as (this: NodeMaterial, ...a: unknown[]) => TslNode).call(this, builder, outputNode)).toVar();
        return vec4(out.rgb.add(HALF_MARK), out.a);
      } as unknown as NodeMaterial['setupOutput'];
    }
    return material;
  };

  const materials: NodeMaterial[] = [];
  const sheet = (part: Part, order: number, halfDraw = half): Mesh => {
    const material = make(part, halfDraw);
    materials.push(material);
    const m = new Mesh(part === 'foam' ? geometry : lean, material);
    m.name = material.name;
    m.renderOrder = order;
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = part !== 'veil' && part !== 'comp';
    // HALF: the light's draw is drawn by the half pass's camera alone (beforeScene below)
    if (halfDraw && part === 'light') m.layers.set(HALF_LAYER);
    if (part === 'foam' || fold) {
      m.onBeforeRender = () => {
        foamAtVertex.value = foam.T.value;
      };
    }
    return m;
  };
  let mesh: Mesh;
  let halfOn = true;
  if (route === 'copy') mesh = sheet('whole', ctx.order.water);
  else {
    mesh = sheet('veil', ctx.order.water);
    // the second draw rides on the first (the engine adds and frees one object)
    const lightMesh = sheet('light', ctx.order.water + 0.5);
    mesh.add(lightMesh);
    if (half) {
      const comp = sheet('comp', ctx.order.water + 0.5);
      mesh.add(comp);
      if (ab) {
        // AB: the light's draw as the scene's pass draws it by default, beside the half one; set() shows one or the other
        const full = sheet('light', ctx.order.water + 0.5, false);
        mesh.add(full);
        (window as unknown as { __auwater?: unknown }).__auwater = {
          set: (o: { half: boolean; lean: boolean }): void => {
            halfOn = o.half;
            lightMesh.visible = comp.visible = o.half;
            full.visible = !o.half;
            uLeanAB.value = o.lean ? 1 : 0;
          },
        };
      }
    }
  }
  if (foaming && foamOld) mesh.add(sheet('foam', ctx.order.water + 0.75));
  mesh.name = 'water surface';

  // ---- FAR (October 29; `water.far`, the manual, WATER, the open sides). From Sand to sea's start view and through
  // the Enter's first seconds its sea was a box: a blue slab with a ruled edge and a corner against the sky, the day
  // dome's air under the horizon all round it. The sea past the slab is drawn here in this file's own terms for open
  // deep water: the wind sea's slopes under the gusts (the shelter going over to open water's past the slab), the
  // mirror of the sky by Fresnel's rule, the sun's glint, the column's own light and the air. (The slab's own sea seen
  // from outside its edge is deep water already: what made the box bright was its cut walls, which are not drawn on an
  // open side now (walls.ts); a bed carried on from the slab's edge drew the shelf's pale sand as a bright band.)
  // Three draws of the one picture: a sheet at the still level from the domain's edge out to FAR_REACH, opaque, so
  // nothing under the still level shows past the slab; the same over the open sides' last metres inside the domain,
  // laid over the slab's sea (FAR_BAND); and past the far plane, along each ray to where it meets the still level, so
  // the sea runs to the horizon with no rim (the same picture, so no seam where the sheet ends). It goes over to the
  // backdrop with the slab's sea (`toBackdrop`, backdrop.ts). ?farsea=0 for before.
  const far = seaIsFar(ctx);
  const farMaterials: NodeMaterial[] = [];
  const farGeometries: BufferGeometry[] = [];
  const farTargets: RenderTarget[] = [];
  const farTextures: DataTexture[] = [];
  let stopShade: (() => void) | null = null;
  if (far) {
    const level = solver.level;
    // (the open sides the far sea lies past: with `?seacut=line` not those the land is cut on, backdrop.ts)
    const E = farSides(ctx, solver);
    const cutMode = seaCutOf(ctx);
    const cuts = landCutSides(ctx, solver);

    // ---- the cape's shadow on the far sea (Jack's evening review, October 29: from high over the cape, the earlier rendered area cast a shadow on the sea, a sharp square reaching the island's edge). Sand to
    // sea's hour is a low sun (19:09, 8 degrees up), and the cape's shadow runs some 1.6 km out over the sea: the
    // slab's water took it from the engine's shadow map and the far sea took none, so it stopped on the slab's square.
    // Here the island's heights are swept toward the sun from each texel of the region the shadow can fall on at the
    // still level (the heights' rectangle and that rectangle carried down-sun as far as the highest ground throws its
    // shadow, at most SHADE_REACH), SHADE_N texels a side: how far the ground stands over the ray to the sun, metres.
    // Drawn again when the sun moves (a descent's), at most every third frame.
    const SHADE_N = 768;
    const SHADE_STEPS = 160;
    const SHADE_REACH = 6000;
    /** (metres of ground over the ray across which the shadow comes in: its penumbra) */
    const SHADE_SOFT = 1.5;
    let hMax = level;
    for (let k = 0; k < fine.length; k++) hMax = Math.max(hMax, fine[k]!);
    const shadeTarget = new RenderTarget(SHADE_N, SHADE_N, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    shadeTarget.texture.name = 'water far shade';
    farTargets.push(shadeTarget);
    /** (x0, z0, width, depth): the region, world metres */
    const uShadeAt = uniform(new Vector4(0, 0, 1, 1));
    /** (toward the sun along the level: x, z; the ray's rise a metre; how far it goes before it is over the highest ground) */
    const uShadeSun = uniform(new Vector4(1, 0, 1, 0));
    const shadePass = fieldPass(
      'water far shade pass',
      Fn(() => {
        const P: TslNode = vec2(uShadeAt.x, uShadeAt.y).add(screenCoordinate.xy.div(SHADE_N).mul(vec2(uShadeAt.z, uShadeAt.w))).toVar();
        const d: TslNode = vec2(uShadeSun.x, uShadeSun.y).toVar();
        // (where the ray crosses the heights' rectangle, short of where it is over the highest ground)
        const dd: TslNode = vec2(select(d.x.lessThan(0), F(-1), F(1)).mul(max(abs(d.x), 1e-6)), select(d.y.lessThan(0), F(-1), F(1)).mul(max(abs(d.y), 1e-6)));
        const ta: TslNode = vec2(-SW / 2, -SD / 2).sub(P).div(dd);
        const tb: TslNode = vec2(SW / 2, SD / 2).sub(P).div(dd);
        const t0: TslNode = max(max(min(ta.x, tb.x), min(ta.y, tb.y)), 0).toVar();
        const t1: TslNode = min(min(max(ta.x, tb.x), max(ta.y, tb.y)), uShadeSun.w).toVar();
        const over: TslNode = F(-100).toVar();
        If(t0.lessThan(t1), () => {
          const step: TslNode = t1.sub(t0).div(SHADE_STEPS).toVar();
          Loop({ start: 0, end: SHADE_STEPS, type: 'int' }, ({ i }: { i: TslNode }) => {
            const t: TslNode = t0.add(float(i).add(0.5).mul(step)).toVar();
            const q: TslNode = P.add(d.mul(t));
            const ci: TslNode = int(clamp(q.x.div(GW).add(0.5).mul(fw - 1).add(0.5), 0, fw - 1));
            const cj: TslNode = int(clamp(q.y.div(GD).add(0.5).mul(fh - 1).add(0.5), 0, fh - 1));
            over.assign(max(over, G.load(ivec2(ci, cj)).r.sub(t.mul(uShadeSun.z).add(level))));
          });
        });
        return vec4(over, 0, 0, 0);
      })(),
    );
    const shadeDir = new Vector3(Number.NaN, 0, 0);
    let shadeWait = 0;
    const drawShade = (): void => {
      const sd = uSunDir.value;
      const across = Math.hypot(sd.x, sd.z);
      const tx = across > 1e-6 ? sd.x / across : 1;
      const tz = across > 1e-6 ? sd.z / across : 0;
      // (a sun at the horizon or under it throws its shadow as one a degree up would: the light goes out first)
      const rise = Math.max(sd.y, 0.0175) / Math.max(across, 1e-6);
      const top = (hMax - level) / rise;
      const reach = Math.min(SHADE_REACH, top);
      const x0 = Math.min(-SW / 2, -SW / 2 - tx * reach);
      const x1 = Math.max(SW / 2, SW / 2 - tx * reach);
      const z0 = Math.min(-SD / 2, -SD / 2 - tz * reach);
      const z1 = Math.max(SD / 2, SD / 2 - tz * reach);
      uShadeAt.value.set(x0, z0, x1 - x0, z1 - z0);
      uShadeSun.value.set(tx, tz, rise, top);
      const was = ctx.renderer.getRenderTarget();
      ctx.renderer.setRenderTarget(shadeTarget);
      shadePass.render(ctx.renderer);
      ctx.renderer.setRenderTarget(was);
      shadeDir.copy(sd);
    };
    drawShade();
    stopShade = ctx.onFrame(() => {
      if (uSunDir.value.angleTo(shadeDir) < 2e-4) return;
      if (shadeWait > 0) {
        shadeWait--;
        return;
      }
      shadeWait = 2;
      drawShade();
    });
    const SHT: TslNode = texture(shadeTarget.texture);
    /** The cape's shadow at a world (x, z) on the level: 0 in it, 1 out of it. */
    const shadeAt = (xz: TslNode): TslNode => {
      const uv: TslNode = xz.sub(vec2(uShadeAt.x, uShadeAt.y)).div(vec2(uShadeAt.z, uShadeAt.w)).toVar();
      const inside: TslNode = uv.x.greaterThan(0).and(uv.x.lessThan(1)).and(uv.y.greaterThan(0)).and(uv.y.lessThan(1));
      return select(inside, F(1).sub(smoothstep(-SHADE_SOFT, SHADE_SOFT, SHT.sample(clamp(uv, 0, 1)).level(0).r)), F(1));
    };
    shadeNode = shadeAt;

    // ---- PAST: the swell on the far sheet (past.ts). The components the solver's open edges are forced with, summed
    // into one tile that repeats (their wavenumbers are whole cycles of it: solver.ts swellTile), once a frame: the
    // height and the two slopes; and the lee of the island's land, where the sweep of each component's way is stopped.
    const swellOn = past !== null && past.spec.swell;
    const farLab = ctx.query.get('farwhite')?.split(',').map(Number);
    const farWhite = farLab?.length === 3 ? (farLab as [number, number, number]) : undefined;
    const capsFar = swellOn && foaming && ctx.query.get('farcaps') !== 'off';
    let SWL: TslNode | null = null;
    let LEE: TslNode | null = null;
    let leeAt: [number, number] = [1, 1];
    let swellMss = 0;
    if (swellOn && past) {
      const target = new RenderTarget(SWELL_N, SWELL_N, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
      target.texture.name = 'water far swell';
      target.texture.wrapS = target.texture.wrapT = RepeatWrapping;
      farTargets.push(target);
      const pass = fieldPass(
        'water far swell pass',
        Fn(() => {
          const p: TslNode = screenCoordinate.xy.mul(SWELL_TILE / SWELL_N).toVar();
          const acc: TslNode = vec3(0, 0, 0).toVar();
          for (const s of solver.swellNow) {
            const ph: TslNode = s.y.mul(p.x).add(s.z.mul(p.y)).add(s.w).toVar();
            const a: TslNode = s.x.mul(sin(ph)).toVar();
            acc.addAssign(vec3(s.x.mul(cos(ph)), a.mul(s.y).negate(), a.mul(s.z).negate()));
          }
          return vec4(acc, 1);
        })(),
      );
      swellPass = () => {
        const was = ctx.renderer.getRenderTarget();
        ctx.renderer.setRenderTarget(target);
        pass.render(ctx.renderer);
        ctx.renderer.setRenderTarget(was);
      };
      swellPass();
      SWL = texture(target.texture);
      const lee = swellLee(past.bed, level, past.components, 480);
      farTextures.push(lee.texture);
      LEE = texture(lee.texture);
      leeAt = [lee.width, lee.depth];
      const c2 = 9.81 * past.spec.deepest;
      for (const c of past.components) swellMss += 0.5 * c.amp * c.amp * ((2 * Math.PI) / c.period) ** 2 / c2;
    }
    /** The far sea's picture at a world point (its x and z; the still level), scene-linear, after the air. */
    const farPicture = (at: TslNode): TslNode => {
      const here: TslNode = vec2(at.x, at.z).toVar();
      const P: TslNode = vec3(here.x, level, here.y);
      const V: TslNode = normalize(cameraPosition.sub(P)).toVar();
      const lx: TslNode = length(dFdx(here));
      const ly: TslNode = length(dFdy(here));
      // (the footprint by the pixel's long way across, a half of it: out here the eye looks along the water, and a tile
      // kept for the short way, read at its finest, drew the waves' aliasing as rays to the vanishing point)
      const past0: TslNode = swellOn ? length(here.sub(clamp(here, vec2(OX, OZ), vec2(OX + W, OZ + D)))).toVar() : null;
      // (PAST: at the domain's edge the footprint is the slab's water's own, so the waves are drawn as sharp either side)
      const foot: TslNode = (swellOn ? exp(mix(log(max(min(lx, ly), max(lx, ly).div(8))), log(max(min(lx, ly), sqrt(lx.mul(ly)).mul(0.6))), smoothstep(0, FAR_SHARP, past0))) : max(lx, ly).mul(0.5)).toVar();
      let shelteredFar: TslNode | null = null;
      // (PAST: the swell here (its height, its slopes), in the lee of the land, as far as the pixel can hold it)
      let sw: TslNode | null = null;
      let swLost: TslNode = F(0);
      if (SWL && LEE) {
        const held: TslNode = F(1).sub(smoothstep(7, 26, max(lx, ly).mul(0.5))).toVar();
        const lee: TslNode = LEE.sample(clamp(here.div(vec2(leeAt[0], leeAt[1])).add(0.5), 0, 1)).level(0).r.toVar();
        const at0: TslNode = vec2(here.x, here.y.sub(solver.zRef)).div(SWELL_TILE);
        sw = SWL.sample(at0).level(0).xyz.mul(lee.mul(held)).toVar();
        swLost = lee.mul(lee).mul(F(1).sub(held.mul(held))).mul(swellMss);
      }
      // the gusts, as on the slab's water
      const gust: TslNode = RIP.sample(here.div(gustTile).sub(uDriftG)).b;
      const gust3: TslNode = RIP.sample(here.div(gustTile / 3).sub(uDriftG.mul(3)).add(0.37)).b;
      const turned: TslNode = swellOn ? smoothstep(FAR_TURN[0], FAR_TURN[1], past0).toVar() : F(0);
      const turn = (p: TslNode, c: number, s: number): TslNode => vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)));
      let gusts: TslNode = gust.mul(0.6).add(gust3.mul(0.4));
      if (swellOn) {
        const broad: TslNode = RIP.sample(turn(here, 0.825, 0.565).div(gustTile * 2.7)).b.mul(0.5).add(RIP.sample(turn(here, 0.622, -0.783).div(gustTile * 7.3)).b.mul(0.5));
        gusts = mix(gusts, broad, turned);
      }
      const gusty: TslNode = smoothstep(0.22, 0.78, gusts).mul(1.3).add(0.3);
      // (PAST: and they go out towards the horizon, where their own repeats would stand as rays)
      const patch: TslNode = (swellOn ? mix(gusty, F(0.95), smoothstep(FAR_EVEN[0], FAR_EVEN[1], past0).mul(0.85)) : gusty).toVar();
      let slope: TslNode;
      let lost: TslNode;
      if (windsea) {
        // (the shelter: the slab's own at the domain's edge, going over to open water's in FAR_OPEN metres past it;
        // read out there it holds the edge's values, which ran out as streaks, and as calm where the edge is in a lee)
        const out: TslNode = swellOn ? past0 : length(here.sub(clamp(here, vec2(OX, OZ), vec2(OX + W, OZ + D))));
        const sheltered: TslNode = shelteredFar = mix(windsea.shelterNode(clamp(here, vec2(OX, OZ), vec2(OX + W, OZ + D))), vec4(1, 1, 1, 1), smoothstep(0, FAR_OPEN, out));
        // (PAST: by the gusts, so where a wave length falls under the pixel is a patchy ground and no line across the sea)
        const footW: TslNode = swellOn ? foot.mul(pow(F(2), max(F(0.7).sub(gusts), 0).mul(1.2).mul(smoothstep(0, 400, past0)))).toVar() : foot;
        // (lean: a tile the footprint keeps none of is not read; out here most pixels keep only the longest)
        const soft: TslNode | undefined = swellOn ? smoothstep(0, 600, past0).toVar() : undefined;
        const ws = windsea.pixel(here, vec2(0, 0), footW, true, sheltered, soft);
        const amp: TslNode = sw ? patch.mul(clamp(sw.x.mul(0.5), -0.4, 0.5).add(1)).toVar() : patch;
        let wind: TslNode = ws.slope;
        if (swellOn) {
          const k: TslNode = turned.mul(0.5);
          const other: TslNode = Fn(() => {
            const r: TslNode = vec2(0, 0).toVar();
            If(turned.greaterThan(0), () => {
              r.assign(windsea.pixel(turn(here, 0.913, 0.408), vec2(0, 0), footW, true, sheltered, soft).slope);
            });
            return r;
          })().toVar();
          wind = wind.mul(sqrt(F(1).sub(k))).add(turn(other, 0.913, -0.408).mul(sqrt(k)));
        }
        slope = wind.mul(amp);
        lost = ws.lost.mul(amp.mul(amp));
      } else {
        const ruffle: TslNode = F(look.slope).mul(patch);
        const sA: TslNode = RIP.sample(here.div(tileA).sub(uDriftA)).rg.sub(0.5).mul(2 * RIPPLE_RANGE);
        const hB: TslNode = vec2(here.x.mul(cB).sub(here.y.mul(sB)), here.x.mul(sB).add(here.y.mul(cB)));
        const gB: TslNode = RIP.sample(hB.div(tileB).sub(uDriftB)).rg.sub(0.5).mul(2 * RIPPLE_RANGE);
        const sBw: TslNode = vec2(gB.x.mul(cB).add(gB.y.mul(sB)), gB.y.mul(cB).sub(gB.x.mul(sB)));
        const kept = (tile: number): TslNode => F(1).sub(smoothstep(1.5, 5, log2(max(foot.mul(RIPPLE / tile), 1e-6))));
        slope = sA.add(sBw).mul(Math.SQRT1_2).mul(ruffle);
        lost = ruffle.mul(ruffle).mul(F(2).sub(kept(tileA)).sub(kept(tileB)).mul(0.5));
      }
      if (sw) {
        slope = slope.add(sw.yz);
        lost = lost.add(swLost);
      }
      const s2: TslNode = vec2(slope).toVar();
      const N: TslNode = normalize(vec3(s2.x.negate(), 1, s2.y.negate())).toVar();
      const sdx: TslNode = dFdx(s2);
      const sdy: TslNode = dFdy(s2);
      const across: TslNode = min(dot(sdx, sdx).add(dot(sdy, sdy)).mul(0.5), 0.09);
      const a2: TslNode = clamp(F(POLISH).add(lost).add(across), POLISH, 0.25).toVar();
      // the mirror (Bruneton's mean Fresnel), the glint and the column, as the slab's water has them
      const mu: TslNode = clamp(dot(N, V), 0, 1);
      const sigma: TslNode = sqrt(a2.mul(0.5));
      const Fm: TslNode = pow(F(1).sub(mu), exp(sigma.mul(-2.69)).mul(5)).div(F(1).add(pow(sigma, 1.5).mul(22.7)));
      const Fr: TslNode = F(F0).add(Fm.mul(1 - F0)).toVar();
      const R: TslNode = reflect(V.negate(), N);
      const Rup: TslNode = normalize(vec3(R.x, R.y.abs().add(sqrt(a2).mul(0.5)), R.z));
      const mirror: TslNode = skyIn(Rup).mul(Fr);
      const Hv: TslNode = normalize(uSunDir.add(V)).toVar();
      const nh: TslNode = clamp(dot(N, Hv), 0, 1);
      const nl: TslNode = clamp(dot(N, uSunDir), 0, 1);
      const vh: TslNode = clamp(dot(V, Hv), 0.05, 1);
      const dd: TslNode = nh.mul(nh).mul(a2.sub(1)).add(1);
      const Dggx: TslNode = a2.div(dd.mul(dd).mul(Math.PI));
      const Fh: TslNode = F(F0).add(pow(F(1).sub(vh), 5).mul(1 - F0));
      // (the sun's share, out of the cape's shadow)
      const sunlit: TslNode = uSun.mul(shadeAt(here)).toVar();
      const glint: TslNode = sunlit.mul(nl).mul(Dggx).mul(Fh).div(vh.mul(vh).mul(4));
      let column: TslNode;
      if (sw && bedColour) {
        // (PAST: the column over the bed carried on from the slab's, and the crests' light, as the slab's water has them)
        const Ns: TslNode = normalize(vec3(sw.y.negate(), 1, sw.z.negate()));
        const arriving: TslNode = sunlit.mul(max(dot(Ns, uSunDir), 0)).div(Math.PI).add(skyMean).toVar();
        const crest: TslNode = F(1).add(clamp(sw.x, -1, 1.5).mul(look.crest));
        const bedOf: TslNode = Fn(() => {
          const r: TslNode = vec4(deep.mul(arriving).mul(crest), 0).toVar();
          If(here.x.abs().lessThan(GW / 2).and(here.y.abs().lessThan(GD / 2)), () => {
            // (past the land's cut, -x, not read across it: the land's height is no part of the sea's bed there)
            const cut: number = -SW / 2;
            const off: TslNode = vec2(here.x.lessThan(cut).select(min(here.x, F(cut - GW / (fw - 1))), here.x), here.y);
            const h: TslNode = max(sw!.x.add(level).sub(groundAt(off)), 0).toVar();
            const T: TslNode = bedTransmittance(absorb, h, V.y, uSunPath, forward).toVar();
            const Tcol: TslNode = forward > 0 ? bedTransmittance(absorb, h, V.y, uSunPath) : T;
            const onBed: TslNode = sunlit.mul(max(uSunDir.y, 0)).div(Math.PI).add(bedSky);
            r.assign(vec4(deep.mul(arriving).mul(crest).mul(F(1).sub(Tcol)).add(bedColour.mul(onBed).mul(T)), 0));
          });
          return r.rgb;
        })();
        column = bedOf.mul(F(1).sub(Fr));
      } else {
        const arriving: TslNode = sunlit.mul(max(uSunDir.y, 0)).div(Math.PI).add(skyMean);
        column = deep.mul(arriving).mul(F(1).sub(Fr));
      }
      let lit: TslNode = column.add(mirror).add(glint);
      if (sw && windsea && capsFar && shelteredFar) {
        // (PAST: the whitecaps on the far sheet: the field's own events, thinned out by their number over FAR_CAPS
        // metres past the domain, so none is cut off anywhere; the lace they draw is the field's)
        const near: TslNode = F(1).sub(smoothstep(FAR_CAPS[0], FAR_CAPS[1], past0)).toVar();
        const amt: TslNode = windsea
          .whiteFar(here, shelteredFar, (mid) => {
            const d: TslNode = length(mid.sub(clamp(mid, vec2(OX, OZ), vec2(OX + W, OZ + D))));
            return F(1).sub(smoothstep(FAR_CAPS[0], FAR_CAPS[1], d));
          }, farWhite)
          .toVar();
        const amountD: TslNode = vec2(dFdx(amt), dFdy(amt)).toVar();
        const gx: TslNode = dFdx(here).toVar();
        const gy: TslNode = dFdy(here).toVar();
        const still: TslNode = vec2(0, 0);
        const white: TslNode = froth(frothLook, { amount: amt, amountD, q: here, gx, gy, offset: still, cover: near.greaterThan(0).select(F(1), F(0)), fine: uLaceFine }).toVar();
        const Ns: TslNode = normalize(vec3(sw.y.negate(), 1, sw.z.negate()));
        const foamLit: TslNode = foamColour.mul(sunlit.mul(max(dot(Ns, uSunDir), 0)).mul(white.y).div(Math.PI).add(skyMean));
        lit = mix(lit, foamLit, white.x);
      }
      const air: TslNode = ctx.sky.haze(P);
      return airShare ? mix(lit, lit.mul(air.a).add(air.rgb), airShare) : lit.mul(air.a).add(air.rgb);
    };
    const farMaterial = (name: string, opacity: TslNode | null, gone: (() => TslNode) | null = null): MeshBasicNodeMaterial => {
      const m = new MeshBasicNodeMaterial({ fog: false, transparent: opacity !== null, depthWrite: opacity === null, side: DoubleSide });
      m.name = name;
      m.lights = false;
      // (PAST: worked out in a function of its own, where a value made in a branch is not taken for one made outside it)
      m.colorNode = swellOn ? Fn(() => farPicture(positionWorld))() : farPicture(positionWorld);
      if (opacity) m.opacityNode = opacity;
      farMaterials.push(m);
      // (the hand-over, as the slab's own draws have it: built with the material, so a backdrop the island sets in its
      // build is the one it goes over to)
      if (backdrop) fadeToBackdrop(ctx, m, 'whole', backdrop, undefined, null, gone);
      return m;
    };
    // the sheet: a ring from a rectangle (the domain) out to FAR_REACH, the
    // rectangle's corners among its spokes so its sides are straight
    const ring = (x0: number, z0: number, x1: number, z1: number): BufferGeometry => {
      const mx0 = (x0 + x1) / 2;
      const mz0 = (z0 + z1) / 2;
      const at: number[] = [];
      for (let k = 0; k < 256; k++) at.push((k / 256) * 2 * Math.PI);
      for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) at.push((Math.atan2(z - mz0, x - mx0) + 2 * Math.PI) % (2 * Math.PI));
      at.sort((a, b) => a - b);
      const pos: number[] = [];
      for (const a of at) {
        const c = Math.cos(a);
        const sn = Math.sin(a);
        const t = Math.min(Math.abs(c) > 1e-9 ? ((c > 0 ? x1 : x0) - mx0) / c : Infinity, Math.abs(sn) > 1e-9 ? ((sn > 0 ? z1 : z0) - mz0) / sn : Infinity);
        pos.push(mx0 + c * t, level, mz0 + sn * t, mx0 + c * FAR_REACH, level, mz0 + sn * FAR_REACH);
      }
      const idx: number[] = [];
      const n = at.length;
      for (let k = 0; k < n; k++) {
        const a = 2 * k;
        const b = 2 * ((k + 1) % n);
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.setIndex(idx);
      farGeometries.push(g);
      return g;
    };
    const bandOf = past?.spec.swell ? FAR_BAND_PAST : FAR_BAND;
    const inset = (open: boolean): number => (open ? bandOf[0] + bandOf[1] : 0);
    // (`?seacut=line`: the sheet cut on each land cut's line, carried on both ways, so its edge is the geometry's own
    // and the frame's antialiasing takes it; the sides the cut leaves keep their box, walls.ts)
    const keep: [number, number, number][] = []; // a x + b z + c >= 0
    if (cutMode === 'line') {
      if (cuts.mx) keep.push([1, 0, -OX]);
      if (cuts.px) keep.push([-1, 0, OX + W]);
      if (cuts.mz) keep.push([0, 1, -OZ]);
      if (cuts.pz) keep.push([0, -1, OZ + D]);
    }
    const kept = (g: BufferGeometry): BufferGeometry => {
      if (keep.length === 0) return g;
      const p = g.getAttribute('position');
      const ix = g.getIndex()!;
      const out: number[] = [];
      for (let k = 0; k < ix.count; k += 3) {
        let poly: [number, number][] = [0, 1, 2].map((m) => [p.getX(ix.getX(k + m)), p.getZ(ix.getX(k + m))]);
        for (const [a, b, c] of keep) {
          const next: [number, number][] = [];
          for (let m = 0; m < poly.length; m++) {
            const u = poly[m]!;
            const v = poly[(m + 1) % poly.length]!;
            const su = a * u[0] + b * u[1] + c;
            const sv = a * v[0] + b * v[1] + c;
            if (su >= 0) next.push(u);
            if (su >= 0 !== sv >= 0) {
              const t = su / (su - sv);
              next.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]);
            }
          }
          poly = next;
        }
        for (let m = 1; m + 1 < poly.length; m++) for (const q of [poly[0]!, poly[m]!, poly[m + 1]!]) out.push(q[0], level, q[1]);
      }
      const h = new BufferGeometry();
      h.setAttribute('position', new BufferAttribute(new Float32Array(out), 3));
      farGeometries.push(h);
      return h;
    };
    // (`?seacut=fade`: the sheet going over past each land cut's line to what stands behind it along the ray, the
    // backdrop's hand-over (backdrop.ts), opaque: drawn see-through, the slab's earth under the still level showed
    // through it as a dark block under the cut)
    const outside = new Mesh(
      kept(ring(OX, OZ, OX + W, OZ + D)),
      farMaterial('water far sea', null, cutMode === 'fade' ? () => F(1).sub(seaCutMask(ctx, solver, positionWorld.xz)) : null),
    );
    // the band over the open sides' last metres: its share by the distance in from the nearest open side
    const pw: TslNode = positionWorld;
    let dOpen: TslNode = F(1e6);
    if (E.px) dOpen = min(dOpen, F(OX + W).sub(pw.x));
    if (E.mx) dOpen = min(dOpen, pw.x.sub(OX));
    if (E.pz) dOpen = min(dOpen, F(OZ + D).sub(pw.z));
    if (E.mz) dOpen = min(dOpen, pw.z.sub(OZ));
    const bandGeometry = new BufferGeometry();
    {
      // the band's own ring: from the inset rectangle to the domain's edge
      const x0 = OX + inset(E.mx);
      const x1 = OX + W - inset(E.px);
      const z0 = OZ + inset(E.mz);
      const z1 = OZ + D - inset(E.pz);
      const pos = [x0, level, z0, x1, level, z0, x1, level, z1, x0, level, z1, OX, level, OZ, OX + W, level, OZ, OX + W, level, OZ + D, OX, level, OZ + D];
      const idx: number[] = [];
      for (let k = 0; k < 4; k++) {
        const a = k;
        const b = (k + 1) % 4;
        idx.push(a, 4 + a, b, b, 4 + a, 4 + b);
      }
      bandGeometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      bandGeometry.setIndex(idx);
      farGeometries.push(bandGeometry);
    }
    const band = new Mesh(bandGeometry, farMaterial('water far sea band', F(1).sub(smoothstep(bandOf[0], bandOf[0] + bandOf[1], dOpen))));
    // past the far plane: a bowl round the eye under its horizon, each pixel the picture where its ray meets the level
    const uFarR = uniform(1);
    const uFarCut = uniform(1);
    const bowlGeometry = new SphereGeometry(1, 96, 24, 0, 2 * Math.PI, Math.PI / 2, Math.PI / 2);
    farGeometries.push(bowlGeometry);
    const ray: TslNode = normalize(positionWorld.sub(cameraPosition)).toVar();
    const reach: TslNode = clamp(cameraPosition.y.sub(level).div(max(ray.y.negate(), 1e-6)), 0, FAR_REACH * 4).toVar();
    const hit: TslNode = cameraPosition.add(ray.mul(reach));
    const bowlMaterial = new MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: BackSide });
    bowlMaterial.name = 'water far sea past the far plane';
    bowlMaterial.lights = false;
    bowlMaterial.positionNode = positionLocal.mul(uFarR).add(cameraPosition);
    bowlMaterial.colorNode = swellOn ? Fn(() => farPicture(hit))() : farPicture(hit);
    // (under the horizon, the eye over the level, and past where the sheet is drawn)
    // (and where `?seacut=` leaves the far sea: the line's width a pixel there)
    const hitXZ: TslNode = vec2(hit.x, hit.z).toVar();
    const across: TslNode = max(length(dFdx(hitXZ)), length(dFdy(hitXZ)));
    bowlMaterial.opacityNode = smoothstep(-2e-5, -1e-5, ray.y.negate())
      .mul(select(cameraPosition.y.greaterThan(level), F(1), F(0)))
      .mul(smoothstep(uFarCut.mul(0.97), uFarCut, reach))
      .mul(seaCutMask(ctx, solver, hitXZ, across));
    farMaterials.push(bowlMaterial);
    if (backdrop) fadeToBackdrop(ctx, bowlMaterial, 'whole', backdrop);
    const bowl = new Mesh(bowlGeometry, bowlMaterial);
    bowl.onBeforeRender = (_r: unknown, _s: unknown, camera: PerspectiveCamera) => {
      uFarR.value = camera.far * 0.9;
      uFarCut.value = camera.far * 0.8;
    };
    // (`?seacut=line`: the far sea's own section along each cut's line past the slab's corners, as the box's walls
    // show the slab's: the column's light, less of it and bluer the deeper (walls.ts), from the still level down to the
    // slab's base, lit by the sun as the face turns to it and half the sky)
    const sections: Mesh[] = [];
    if (cutMode === 'line') {
      const base = ctx.def.slab?.baseDepth ?? 40;
      const keeps = (x: number, z: number): boolean => keep.every(([a, b, c]) => a * x + b * z + c >= -1e-6);
      const faces: { n: [number, number]; runs: [number, number, number, number][] }[] = [];
      if (cuts.mx) faces.push({ n: [-1, 0], runs: [[OX, OZ - FAR_REACH, OX, OZ], [OX, OZ + D, OX, OZ + D + FAR_REACH]] });
      if (cuts.px) faces.push({ n: [1, 0], runs: [[OX + W, OZ - FAR_REACH, OX + W, OZ], [OX + W, OZ + D, OX + W, OZ + D + FAR_REACH]] });
      if (cuts.mz) faces.push({ n: [0, -1], runs: [[OX - FAR_REACH, OZ, OX, OZ], [OX + W, OZ, OX + W + FAR_REACH, OZ]] });
      if (cuts.pz) faces.push({ n: [0, 1], runs: [[OX - FAR_REACH, OZ + D, OX, OZ + D], [OX + W, OZ + D, OX + W + FAR_REACH, OZ + D]] });
      for (const f of faces) {
        const pos: number[] = [];
        for (const [x0, z0, x1, z1] of f.runs) {
          if (!keeps((x0 + x1) / 2, (z0 + z1) / 2)) continue;
          pos.push(x0, level, z0, x1, level, z1, x1, level - base, z1, x0, level, z0, x1, level - base, z1, x0, level - base, z0);
        }
        if (pos.length === 0) continue;
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
        farGeometries.push(g);
        const m = new MeshBasicNodeMaterial({ fog: false, side: DoubleSide });
        m.name = 'water far sea section';
        m.lights = false;
        const P: TslNode = positionWorld;
        const down: TslNode = max(F(level).sub(P.y), 0);
        const facing: TslNode = max(dot(vec3(f.n[0], 0, f.n[1]), uSunDir), 0);
        const light: TslNode = uSun.mul(facing).mul(shadeAt(P.xz)).div(Math.PI).add(skyMean.mul(0.5));
        const air: TslNode = ctx.sky.haze(P);
        const seen: TslNode = deep.mul(light).mul(exp(absorb.mul(down).mul(-0.8)));
        m.colorNode = airShare ? mix(seen, seen.mul(air.a).add(air.rgb), airShare) : seen.mul(air.a).add(air.rgb);
        farMaterials.push(m);
        if (backdrop) fadeToBackdrop(ctx, m, 'whole', backdrop);
        const section = new Mesh(g, m);
        section.name = 'water far sea section';
        section.renderOrder = ctx.order.water;
        sections.push(section);
      }
    }
    outside.renderOrder = ctx.order.water;
    band.renderOrder = ctx.order.water + 0.9;
    bowl.renderOrder = -9;
    for (const m of [outside, band, bowl, ...sections]) {
      m.frustumCulled = false;
      m.castShadow = false;
      m.receiveShadow = false;
      mesh.add(m);
    }
    outside.name = 'water far sea';
    band.name = 'water far sea band';
    bowl.name = 'water far sea past the far plane';
  }

  // ---- HALF: the light's draw from this frame's camera into its target, before the scene's pass (the engine calls
  // this after the frame's hooks, where the sea's textures for the frame are written, as it does the mirror's)
  const halfCam = half ? new PerspectiveCamera() : null;
  if (halfCam) {
    halfCam.name = 'water half camera';
    halfCam.matrixAutoUpdate = false;
    halfCam.matrixWorldAutoUpdate = false;
    halfCam.layers.set(HALF_LAYER);
  }
  const halfSize = new Vector2();
  const deviceSize = new Vector2();
  // FLOORED (October 29, his evening review: Australia's sea from his low view coarse and blocky,
  // the plants beside it sharp, while four film builders loaded his Mac). The share was taken of the scene pass, which
  // the governor draws smaller under load: at tier 2 (0.5) the light's draw stood at a quarter of the device's pixels
  // along each side, upscaled twice (here, then the scene's own upscale), while the land stood at half; the foam's
  // lines went to stepped streaks and crawled as the swell moved. Now the draw keeps the pixels it has at the scene's
  // full scale (the share of the device's) while the scene pass is smaller, up to the scene pass's own: from tier 0 to
  // tier 2 the sea is drawn at the same size, and from there it goes down with the land. At 1:1 the read is the target
  // itself (the Catmull-Rom's weights at a texel's centre), so the sharpen is left out there. ?halffloor=0: as before.
  const floored = ctx.query.get('halffloor') !== '0';
  const clearWas = new Color();
  let halfFrames = 0;
  const beforeScene = (): void => {
    if (!halfTarget || !halfCam || !halfOn) return;
    const { renderer, scene } = ctx;
    // the scene pass's picture (the governor's render scale draws it smaller: renderer.ts), times the share
    sceneSize(renderer, halfSize);
    renderer.getDrawingBufferSize(deviceSize);
    const share = floored ? Math.min(1, Math.max(halfAt, (halfAt * deviceSize.x) / Math.max(1, halfSize.x))) : halfAt;
    const w = Math.max(1, Math.round(halfSize.x * share));
    const h = Math.max(1, Math.round(halfSize.y * share));
    if (w !== halfTarget.width || h !== halfTarget.height) {
      halfTarget.setSize(w, h);
      uHalfSize.value.set(w, h);
      uHalfSharpen.value = w >= halfSize.x ? 0 : HALF_SHARPEN;
    }
    const camera = ctx.camera as PerspectiveCamera;
    camera.updateMatrixWorld();
    halfCam.matrixWorld.copy(camera.matrixWorld);
    halfCam.matrixWorldInverse.copy(camera.matrixWorldInverse);
    halfCam.projectionMatrix.copy(camera.projectionMatrix);
    halfCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    halfCam.near = camera.near;
    halfCam.far = camera.far;
    (halfCam as unknown as { _reversedDepth: boolean })._reversedDepth = (camera as unknown as { _reversedDepth: boolean })._reversedDepth;
    halfCam.coordinateSystem = camera.coordinateSystem;
    // the lights on the half pass's layer too (three takes a light only where the camera's layers see it); looked for
    // again now and then, for a light an island adds later
    if (halfFrames++ % 120 === 0) {
      scene.traverse((o) => {
        if ((o as { isLight?: boolean }).isLight) o.layers.enable(HALF_LAYER);
      });
    }
    const wasTarget = renderer.getRenderTarget();
    const wasBackgroundNode = scene.backgroundNode;
    const wasBackground = scene.background;
    const wasAlpha = renderer.getClearAlpha();
    const wasAuto = renderer.autoClear;
    renderer.getClearColor(clearWas);
    scene.backgroundNode = null;
    scene.background = null;
    renderer.setClearColor(0x000000, 1);
    renderer.autoClear = true;
    try {
      renderer.setRenderTarget(halfTarget);
      renderer.render(scene, halfCam);
    } finally {
      renderer.setRenderTarget(wasTarget);
      renderer.setClearColor(clearWas, wasAlpha);
      renderer.autoClear = wasAuto;
      scene.backgroundNode = wasBackgroundNode;
      scene.background = wasBackground;
    }
  };

  return {
    mesh,
    shoreAt,
    shoreEdgeAt,
    groundAt,
    beforeScene,
    dispose: () => {
      stopFrame();
      stopFields();
      stopTier();
      levelTarget.dispose();
      flowTarget.dispose();
      filmTarget.dispose();
      foamTarget?.dispose();
      blurXTarget?.dispose();
      shoreTarget?.dispose();
      for (const t of markTargets ?? []) t.dispose();
      meanTarget.dispose();
      halfTarget?.dispose();
      (meanPass?.material as NodeMaterial | undefined)?.dispose();
      for (const m of fieldMaterials) m.dispose();
      stopShade?.();
      for (const m of farMaterials) m.dispose();
      for (const g of farGeometries) g.dispose();
      for (const t of farTargets) t.dispose();
      for (const t of farTextures) t.dispose();
      fineTex.dispose();
      rippleTex.dispose();
      laceTex.dispose();
    },
  };
}
