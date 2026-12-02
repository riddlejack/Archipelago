// The shallow-water scheme of reference.ts on the GPU: its velocityPass and heightPass as two fragment passes
// over two RGBA float32 render targets, ping-ponged. The scheme, its limits and its credits are the head of
// reference.ts; this file is that file's two functions in TSL, with the same channels, the same constants and
// the same order of operations. No compute shader and no storage texture: it runs on both backends.
//
// What is here and not in reference.ts (all of it outside the two passes):
//   the write pass   createSim's first state and setSurface as one fragment pass (mode 1: eta = max(zb, level +
//                    tilt x + a Gaussian hump), env = |eta - level|), and a dropped disturbance (mode 0: the hump
//                    is added to wet cells only, and env is raised to |eta - level| as the porting rule asks)
//   the stone pass   a hand's stone, on T_h: water moved outward from a point through the cells' faces (the
//                    displacement A r exp(-r2 / 2 sigma2) along r, whose divergence is a dip 2A deep that comes
//                    back to the old level at r = sigma sqrt 2 under a raised rim), so what one cell loses its
//                    neighbour gains and no water is made. A face carries nothing where either cell is dry
//                    (fading in over the first 0.4 m of depth) and a cell gives at most 0.8 of its depth (each
//                    face's flux is scaled by its giving cell's limit), so no depth goes under zero. env is
//                    raised to |eta - level| as in the write pass.
//   the wake pass    a hand's push, on T_v: along a straight piece of path, a velocity added to the faces' u and
//                    v (and the discharges set from them as the velocity pass sets them: q = u x fluxDepth):
//                    along the path's direction, and away from the path on both sides, under a Gaussian across
//                    it and a weight along it (the difference of two sigmoids at the piece's ends) that sums to
//                    one over pieces laid end to end, so a path drawn a frame at a time is one smooth push
//                    whatever the pointer's speed. Only velocity is written: the height pass still moves water
//                    through faces alone. No face is pushed past `cap` (or past the speed it already has).
//   the ramp down    setForcing(false) fades the swell out over rampSeconds the way it faded in
//   the routing      with a ripple layer (ripples.ts), the stone, wake and disturbance passes give the solver only
//                    the shallow water's share of what the hand does: each face (or cell) is weighted by
//                    1 - smoothstep(route[0], route[1], still depth), the still depth over its sill (or its bed),
//                    and the ripple layer takes the rest. Without one the weight is exactly 1.
//   open edges       (round three) any of the four sides may be open sea (`edges`; reference.ts builds only the
//                    +z one, the south face of the last row). The swell is one field of plane waves over the
//                    whole domain, eta_in(x, z, t) = sum a cos(kx x + kz (z - zRef) - omega t + phase), with k
//                    from omega and the shallow water's own speed sqrt(g h) in the open edges' mean still depth;
//                    each open face takes the characteristic condition below with that field at its own place
//                    and, per component, the obliquity share (1 + cos alpha) / 2 of an incoming wave (alpha the
//                    angle between the component's travel and the edge's inward normal; a component that leaves
//                    by that edge gives it nothing, so a lee edge is a plain radiating one). The +x and +z faces
//                    are stored (the east face of the last column, the south face of the last row); the -x and -z
//                    faces (the west face of column 0, the north face of row 0) are not in the textures, so both
//                    passes work them out from T_h(n) where they need them: the height pass for the discharge
//                    through them, the velocity pass leaves them out of its momentum terms as a wall's.
//   the sponge       (round three) inside `sponge.width` metres of an open edge, eta and the faces' velocities
//                    are drawn toward the incoming field (the components that come in by that edge, at their
//                    whole height; still water for the rest) at up to `sponge.rate` a second, falling with the
//                    square of the distance in: what the islands and the cliffs send back, and what leaves at a
//                    slant the characteristic condition passes only in part, dies there rather than returning.
//                    Nothing changes in still water (the field is the level exactly), and none of it acts while
//                    the edges are closed.
//   the river        (round three; `river`, filled by setRiver) a fourth texture RIVER: (r) the still surface of
//                    each cell, in place of the one `level` wherever the scheme measures from the still water (the
//                    gate's still depth over a sill, the envelope |eta - still|, the first state, the stone's and the
//                    wake's envelope and depth), so that a sloping river is not taken for a sea standing off its
//                    level; (g) on the inflow side's cells, the discharge in through that side's face, m2/s (a
//                    fixed flux: what comes in is exactly the sum of g dx a second); (b) on the outflow side's cells,
//                    a rating c, the face's discharge out q = min(c h^(5/3), h ucap) from the cell's own depth (normal
//                    depth, q = h^(5/3) sqrt(S) / n, when c = sqrt(S) / n). A stored face (+x, +z) is set in the
//                    velocity pass, an unstored one (-x, -z) in the height pass, as the open edges are. Elsewhere the
//                    sides are walls. Compiled only for a river: every other sea's passes are as they were, word for
//                    word. Friction is the scheme's own (Manning, implicit), so still water stays still (|u| = 0).
//   the memory       (round three) reference.ts THE BREAKING MEMORY, as written there, in T_h's .w on a sea (a river
//                    keeps its surface offset there and has no memory: its gate is open anyway). The write and stone
//                    passes carry it through; the first state is 0.
//   guards           max(h, hDry) under three divisions that the reference only reaches behind an `if`, so that
//                    a flattened branch cannot make an infinity; each is the identity where its branch is taken.
//                    The convex scale is 1 / max(sum, 1): 1 exactly where the reference does not scale.
//   the gate is always on (Params.gate = null and advection = false are the reference's test switches).
//
// Rows: texel (i, j) is cell (i, j), row 0 at -z, on both backends (three turns WebGL's rows over in
// screenCoordinate and in every load from a render target; readback() turns them back).
import {
  DataTexture,
  FloatType,
  NearestFilter,
  NoBlending,
  NodeMaterial,
  QuadMesh,
  RGBAFormat,
  RedFormat,
  RenderTarget,
  Vector4,
  type WebGPURenderer,
} from 'three/webgpu';
import { Fn, If, abs, clamp, cos, exp, float, int, ivec2, max, min, pow, screenCoordinate, select, smoothstep, sqrt, tanh, texture, uniform, vec2, vec4 } from 'three/tsl';
import type { TslNode } from '../types';
import { warmDraw } from '../warm-pipelines';

export const GRAVITY = 9.81;
/** Below this depth the breaking measure divides by this depth instead, metres (reference.ts). */
export const BREAK_FLOOR = 0.05;

export interface SwellComponent {
  /** Amplitude in metres (half the component's height). */
  amp: number;
  /** Period in seconds. */
  period: number;
  /** Direction of travel, degrees off the -z axis, positive toward -x. */
  dirDeg: number;
  /** Phase at t = 0, x = 0, radians. */
  phase: number;
}

export type RiverSide = '+x' | '-x' | '+z' | '-z';

export interface SolverOptions {
  nx: number;
  ny: number;
  /** Cell side, metres. */
  dx: number;
  /** Bed height at every cell centre, row-major, row 0 at -z, in the metres `level` is in. */
  bed: Float32Array;
  level: number;
  /** Fixed step, seconds. */
  dt: number;
  seaEdge: 'wall' | 'open';
  /** The domain's -x, -z corner in world metres (default: the grid centred on the origin). */
  origin?: [number, number];
  /** Which sides are open sea while `seaEdge` is 'open' (default: +z alone). */
  edges?: { px?: boolean; mx?: boolean; pz?: boolean; mz?: boolean };
  /** The band along the open edges where the sea is drawn toward the incoming field (metres, and the rate at the
   *  edge, per second). Default: none along +z alone (round two's edge, unchanged), else 30 m at 1.5 a second. */
  sponge?: { width: number; rate: number };
  swell: SwellComponent[];
  /** Metres: the swell's wavenumbers taken to the nearest of a square this wide that repeats (surface.ts FAR draws the
   *  same swell from one such tile). 0 or left out: as they are. */
  swellTile?: number;
  forcing: boolean;
  /** A river (the head of this file): its still surface per cell and its discharge sides, whose data setRiver gives.
   *  Until then the still surface is far under every bed (a dry domain). */
  river?: { inflow: RiverSide | null; outflow: RiverSide | null; bore?: boolean };
  /** The reference's defaults unless given. */
  manning?: number;
  hDry?: number;
  cflCap?: number;
  rampSeconds?: number;
  gate?: [number, number];
  envSeconds?: number;
  upwind?: number;
  /** The breaking memory (reference.ts THE BREAKING MEMORY): `hold`, the seconds it fades over (0 off), and
   *  `holdBreak`. Default 0 (off; 2 where an island asks) and [0.03, 0.06]. In T_h's spare channel, so not compiled for a river (which carries its
   *  surface offset there, and whose gate is open anyway). */
  hold?: number;
  holdBreak?: [number, number];
}

export interface Solver {
  readonly nx: number;
  readonly ny: number;
  readonly dx: number;
  readonly dt: number;
  readonly level: number;
  readonly bed: Float32Array;
  /** The domain's -x, -z corner, world metres: cell (i, j) has its centre at origin + ((i + 0.5) dx, (j + 0.5) dx). */
  readonly origin: [number, number];
  /** The open sides (while seaEdge is 'open'). */
  readonly edges: { px: boolean; mx: boolean; pz: boolean; mz: boolean };
  /** T_h now (eta, env, brk, spare), T_v now (u, v, qx, qy) and BED (r): texture nodes that follow the
   *  ping-pong. Read a cell with `.load(ivec2(i, j))`. */
  readonly H: TslNode;
  readonly V: TslNode;
  readonly B: TslNode;
  /** A river's sides (null for a sea), RIVER as a texture node (null for a sea; the head of this file), and its
   *  still surface per cell as setRiver gave it (null before). */
  readonly river: { inflow: RiverSide | null; outflow: RiverSide | null } | null;
  readonly R: TslNode | null;
  readonly rest: Float32Array | null;
  /** The still surface at a cell (an ivec2 node): RIVER's r for a river, else the level. */
  stillAt: (at: TslNode) => TslNode;
  /** A river's data, row-major as the bed: the still surface, the inflow's discharge in (m2/s, on its side's
   *  cells), the outflow's rating (on its side's cells). Then reset() lays the first state on it. */
  setRiver: (rest: Float32Array, inflow: Float32Array, rating: Float32Array, flow?: Float32Array) => void;
  /** Simulated seconds and steps since the last reset. */
  readonly time: number;
  readonly steps: number;
  /** n steps; k: each k fixed steps long (2: the floor's half rate, water/index.ts THE FLOOR; the uniforms go back
   *  to the fixed step after). The scheme's ceiling is cflCap dx / (k dt): reference.ts, TIME STEP. */
  step: (n?: number, k?: number) => void;
  /** Back to the first state: the still level over the bed, nothing moving, time 0. With `surface`, the level
   *  is tilted (metres per metre of x) under a Gaussian hump (the reference's setSurface). */
  reset: (surface?: { tilt?: number; x?: number; z?: number; sigma?: number; amp?: number }) => void;
  /** Add a Gaussian hump (sigma = radius) to the wet cells, and raise the envelope with it. */
  disturb: (x: number, z: number, radius: number, amplitude: number) => void;
  /** The stone pass: a dip `depth` deep at (x, z) that comes back to the old level at `radius`, its water
   *  moved out into a rim round it. */
  stone: (x: number, z: number, radius: number, depth: number) => void;
  /** The wake pass: along the piece of path from (x0, z0) to (x1, z1), `along` m/s added in its direction and
   *  `apart` m/s away from it on both sides (at one `sigma` off the path), no face past `cap` m/s. */
  wake: (x0: number, z0: number, x1: number, z1: number, sigma: number, along: number, apart: number, cap: number) => void;
  /** The routing (the head of this file): the still depths, metres, over which the stone, wake and disturbance
   *  passes hand the hand's push from the solver to a ripple layer; null gives the solver all of it. */
  setRoute: (band: [number, number] | null) => void;
  setForcing: (on: boolean) => void;
  readonly forcing: boolean;
  setSeaEdge: (edge: 'wall' | 'open') => void;
  readonly seaEdge: 'wall' | 'open';
  /** The swell as the open edges are forced with it now, a component each (amplitude, wavenumber x and z, phase at
   *  x = 0, z = zRef): uniform nodes, for a far sheet that draws the same swell (surface.ts FAR). */
  readonly swellNow: TslNode[];
  readonly zRef: number;
  /** The breaking gate (e0, e1): reference.ts THE GATE (options.gate, default [0.25, 0.45]). */
  readonly gate: [number, number];
  /** The breaking memory's fade in seconds (0 off): reference.ts THE BREAKING MEMORY. Its value is T_h's .w on a sea. */
  readonly hold: number;
  /** Both state textures as they stand, rows in cell order. */
  readback: () => Promise<{ H: Float32Array; V: Float32Array }>;
  /** The warm start (warm.ts): T_h and T_v laid from rows in cell order (readback's layout) in place of the first
   *  state, the clock set to `time` seconds (the swell's phases follow it) with the forcing's ramp full. */
  restore: (H: Float32Array, V: Float32Array, time: number) => void;
  /** Ask for the pipelines of the passes a step draws, ahead and without drawing them (warm-pipelines.ts: the
   *  reveal's compile, so the sea's first step before the first frame makes none on the page's thread). */
  warm: () => void;
  /** Resolves when the GPU has done every step asked of it so far (one texel read back). */
  flush: () => Promise<void>;
  dispose: () => void;
}

/** The most swell components the open edge sums (index.ts: five fixed ones, or a spectrum of 24 to 48). Each is a
 *  uniform and a cosine in the velocity pass, evaluated on the last row's cells only. */
export const SWELL_LIMIT = 64;

export function createSolver(renderer: WebGPURenderer, backend: 'webgpu' | 'webgl2', o: SolverOptions): Solver {
  const { nx, ny, dx, bed, dt } = o;
  if (bed.length !== nx * ny) throw new Error(`water: ${bed.length} bed cells for ${nx} x ${ny}`);
  if (o.swell.length > SWELL_LIMIT) throw new Error(`water: ${o.swell.length} swell components, ${SWELL_LIMIT} at most`);
  // the uniforms the velocity pass sums: as many as the island's swell has (at least one, so the pass compiles)
  const SWELL_MAX = Math.max(1, o.swell.length);
  const manning = o.manning ?? 0.025;
  const hDryM = o.hDry ?? 1e-4;
  const cflCap = o.cflCap ?? 0.2;
  const rampSeconds = o.rampSeconds ?? 20;
  const gateE = o.gate ?? [0.25, 0.45];
  const envSeconds = o.envSeconds ?? 20;
  const holdK = o.river ? 0 : Math.max(0, o.hold ?? 0);
  const holdB = o.holdBreak ?? [0.03, 0.06];
  const origin: [number, number] = o.origin ?? [-0.5 * nx * dx, -0.5 * ny * dx];
  const edges = { px: !!o.edges?.px, mx: !!o.edges?.mx, pz: o.edges ? !!o.edges.pz : true, mz: !!o.edges?.mz };
  const onlyNear = edges.pz && !edges.px && !edges.mx && !edges.mz;
  const sponge = o.sponge ?? (onlyNear ? { width: 0, rate: 0 } : { width: 30, rate: 1.5 });

  // ---- textures
  const bedTex = new DataTexture(bed, nx, ny, RedFormat, FloatType);
  bedTex.name = 'water bed';
  bedTex.minFilter = bedTex.magFilter = NearestFilter;
  bedTex.generateMipmaps = false;
  bedTex.needsUpdate = true;
  const target = (name: string): RenderTarget => {
    const t = new RenderTarget(nx, ny, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    t.texture.name = name;
    return t;
  };
  const Ht = [target('water T_h 0'), target('water T_h 1')];
  const Vt = [target('water T_v 0'), target('water T_v 1')];
  let h = 0;
  let v = 0;
  const H: TslNode = texture(Ht[0].texture);
  const V: TslNode = texture(Vt[0].texture);
  const B: TslNode = texture(bedTex);
  // the river (the head of this file): RIVER, compiled in only for a river; dry until setRiver
  const river = o.river ? { inflow: o.river.inflow, outflow: o.river.outflow } : null;
  const riverData = river ? new Float32Array(4 * nx * ny).fill(0) : null;
  if (riverData) for (let k = 0; k < nx * ny; k++) riverData[4 * k] = -1e6;
  const riverTex = riverData ? new DataTexture(riverData, nx, ny, RGBAFormat, FloatType) : null;
  if (riverTex) {
    riverTex.name = 'water river';
    riverTex.minFilter = riverTex.magFilter = NearestFilter;
    riverTex.generateMipmaps = false;
    riverTex.needsUpdate = true;
  }
  const R: TslNode | null = riverTex ? texture(riverTex) : null;
  // a river's first flow (u, v, qx, qy a cell, setRiver's `flow`): what reset() lays in T_v in place of rest
  const flowData = river ? new Float32Array(4 * nx * ny) : null;
  const flowTex = flowData ? new DataTexture(flowData, nx, ny, RGBAFormat, FloatType) : null;
  if (flowTex) {
    flowTex.name = 'water river first flow';
    flowTex.minFilter = flowTex.magFilter = NearestFilter;
    flowTex.generateMipmaps = false;
    flowTex.needsUpdate = true;
  }
  const FLOW0: TslNode | null = flowTex ? texture(flowTex) : null;
  let rest: Float32Array | null = null;

  // ---- uniforms (createSim's, all float32 once they reach the GPU)
  const U = {
    dt4: uniform(4 * dt),
    dtdx: uniform(dt / dx),
    gdtdx: uniform((GRAVITY * dt) / dx),
    dx: uniform(dx),
    g: uniform(GRAVITY),
    gn2: uniform(GRAVITY * manning * manning),
    hDry: uniform(hDryM),
    ucap: uniform((cflCap * dx) / dt),
    level: uniform(o.level),
    open: uniform(o.seaEdge === 'open' ? 1 : 0),
    oPX: uniform(edges.px ? 1 : 0),
    oMX: uniform(edges.mx ? 1 : 0),
    oPZ: uniform(edges.pz ? 1 : 0),
    oMZ: uniform(edges.mz ? 1 : 0),
    spongeW: uniform(Math.max(sponge.width, 1e-3)),
    spongeR: uniform(sponge.width > 0 ? sponge.rate : 0),
    zRef: uniform(origin[1] + ny * dx),
    gate0: uniform(gateE[0]),
    gateInv: uniform(1 / (gateE[1] - gateE[0])),
    envKeep: uniform(1 - dt / envSeconds),
    memKeep: uniform(holdK > 0 ? 1 - dt / holdK : 0),
    hold0: uniform(holdB[0]),
    holdInv: uniform(1 / (holdB[1] - holdB[0])),
    upwind: uniform(o.upwind ?? 1),
    x0: uniform(origin[0] + 0.5 * dx),
    z0: uniform(origin[1] + 0.5 * dx),
    /** Per component: amplitude x ramp, the wavenumber along x and along z, the phase now (at x = 0, z = zRef). */
    swell: Array.from({ length: SWELL_MAX }, () => uniform(new Vector4())),
    // the write pass
    wMode: uniform(1),
    wTilt: uniform(0),
    wX: uniform(0),
    wZ: uniform(0),
    wInv: uniform(1),
    wAmp: uniform(0),
    // the stone pass
    sX: uniform(0),
    sZ: uniform(0),
    sInv: uniform(1),
    sAmp: uniform(0),
    // the wake pass
    kX: uniform(0),
    kZ: uniform(0),
    kTx: uniform(1),
    kTz: uniform(0),
    kLen: uniform(0),
    kInvSig: uniform(1),
    kInvEnd: uniform(1),
    kAlong: uniform(0),
    kApart: uniform(0),
    kCap: uniform(1),
    // the routing: 1 with a ripple layer, and its band of still depth
    route: uniform(0),
    route0: uniform(1),
    routeInv: uniform(1 / 3),
  } as Record<string, TslNode> & { swell: TslNode[] };

  const F = (x: number): TslNode => float(x);
  /** The still surface at a cell: RIVER's for a river, else the level (the same node as before for a sea). */
  const stillAt = (at: TslNode): TslNode => (R ? R.load(at).r : U.level);
  /** A river's outflow face: the discharge out of a cell `hC` deep through its side, by its rating `c`. */
  const rating = (hC: TslNode, c: TslNode): TslNode => {
    const hp: TslNode = max(hC, 0).toVar();
    return select(hC.greaterThan(U.hDry), min(c.mul(pow(hp, F(5 / 3))), hp.mul(U.ucap)), F(0));
  };
  /** The solver's share of the hand's push where the still water is `still` metres deep (the routing). */
  const share = (still: TslNode): TslNode => {
    const t: TslNode = clamp(still.sub(U.route0).mul(U.routeInv), 0, 1).toVar();
    return F(1).sub(U.route.mul(t.mul(t).mul(F(3).sub(t.mul(2)))));
  };
  const cell = (): { i: TslNode; j: TslNode; at: (di: number, dj: number) => TslNode } => {
    const ij: TslNode = ivec2(screenCoordinate.xy).toVar();
    const i = ij.x;
    const j = ij.y;
    return {
      i,
      j,
      at: (di, dj) => ivec2(di === 0 ? i : i.add(int(di)).clamp(int(0), int(nx - 1)), dj === 0 ? j : j.add(int(dj)).clamp(int(0), int(ny - 1))),
    };
  };

  /** reference.ts gate(): 0 where the envelope on both sides is under e0 of the still depth over the sill. */
  const gate = (h0: TslNode, envA: TslNode, envB: TslNode, memA?: TslNode, memB?: TslNode): TslNode => {
    // (a river is all bore: the scheme's nonlinear, upwind branch everywhere, its momentum carried and its faces'
    // depth the donor's, as a river wants; the linear branch is for swell on a sea at rest)
    if (o.river && o.river.bore !== false) return F(1);
    const t: TslNode = max(envA, envB).div(max(h0, U.hDry)).sub(U.gate0).mul(U.gateInv).toVar();
    let s: TslNode = select(t.lessThanEqual(0), F(0), select(t.greaterThanEqual(1), F(1), t.mul(t).mul(F(3).sub(t.mul(2)))));
    // held open as far as the breaking memory on either side (T_h's .w on a sea)
    if (holdK > 0 && memA) s = max(s, memB ? max(memA, memB) : memA);
    return select(h0.greaterThan(U.hDry), s, F(1));
  };
  /** reference.ts fluxDepth(): the depth a face's discharge is taken over. */
  const fluxDepth = (th: TslNode, donor: TslNode, other: TslNode, h0: TslNode): TslNode => {
    const lin: TslNode = h0.add(U.upwind.mul(donor.sub(other).mul(0.5))).toVar();
    const hf = lin.add(th.mul(donor.sub(lin)));
    return select(th.greaterThanEqual(1), donor, min(hf, donor.mul(1.2)));
  };

  /** The incoming field at world (x, z) for an edge whose inward normal is (nx_, nz_): (x) the characteristic
   *  condition's share, sum (1 + cos alpha) / 2 a cos(...), over the components that come in by it; (y) the field
   *  itself, those components at their whole height; (zw) the same field times each component's heading, for the
   *  sponge's velocities. A component that leaves by the edge fades out of both over cos alpha from 0 to -0.35. */
  const incoming = (x: TslNode, z: TslNode, nxE: TslNode, nzE: TslNode): TslNode => {
    const acc: TslNode = vec4(0, 0, 0, 0).toVar();
    const dz: TslNode = z.sub(U.zRef).toVar();
    for (const s of U.swell) {
      const kk: TslNode = max(sqrt(s.y.mul(s.y).add(s.z.mul(s.z))), 1e-9);
      const cosA: TslNode = s.y.mul(nxE).add(s.z.mul(nzE)).div(kk).toVar();
      const w: TslNode = smoothstep(-0.35, 0, cosA);
      const e: TslNode = s.x.mul(cos(s.y.mul(x).add(s.z.mul(dz)).add(s.w))).mul(w).toVar();
      acc.assign(acc.add(vec4(e.mul(cosA.add(1).mul(0.5)), e, e.mul(s.y).div(kk), e.mul(s.z).div(kk))));
    }
    return acc;
  };
  /** One open face (the head of this file, and reference.ts THE SEA EDGE): the velocity out of the domain through
   *  it and its discharge, from the cell inside (surface, envelope, bed) and the incoming field at the face. */
  const openFace = (Hc: TslNode, zC: TslNode, x: TslNode, z: TslNode, nxE: number, nzE: number): TslNode => {
    const out: TslNode = vec2(0, 0).toVar();
    const hC: TslNode = Hc.x.sub(zC).toVar();
    const h0: TslNode = U.level.sub(zC).toVar();
    If(hC.greaterThan(U.hDry).and(h0.greaterThan(U.hDry)), () => {
      const zin: TslNode = incoming(x, z, F(nxE), F(nzE)).x.toVar();
      const dev = Hc.x.sub(U.level);
      const th: TslNode = gate(h0, Hc.y, abs(zin)).toVar();
      const c0: TslNode = sqrt(U.g.mul(h0)).toVar();
      const vs: TslNode = F(0).toVar();
      If(th.lessThan(1), () => {
        vs.assign(c0.div(h0).mul(dev.sub(zin.mul(2)))); // Flather
      });
      If(th.greaterThan(0), () => {
        const hin = max(h0.add(zin), U.hDry);
        const cb = sqrt(U.g.mul(hC));
        const cin = sqrt(U.g.mul(hin));
        const vn: TslNode = cb.sub(c0).mul(2).sub(cin.sub(c0).mul(4)).toVar(); // Riemann invariants
        vs.assign(vs.add(th.mul(vn.sub(vs))));
      });
      vs.assign(clamp(vs, U.ucap.negate(), U.ucap));
      out.assign(vec2(vs, vs.mul(fluxDepth(th, hC, hC, h0))));
    });
    return out;
  };
  /** The sponge at cell (i, j): (rate a second, and the inward normal of the open edge it answers to). Zero
   *  outside every open edge's band, and everywhere while the edges are closed. */
  const spongeAt = (i: TslNode, j: TslNode): TslNode => {
    const fi: TslNode = float(i).add(0.5).mul(U.dx);
    const fj: TslNode = float(j).add(0.5).mul(U.dx);
    const best: TslNode = vec4(0, 0, 0, 0).toVar();
    const one = (d: TslNode, on: TslNode, nxE: number, nzE: number): void => {
      const t: TslNode = max(F(1).sub(d.div(U.spongeW)), 0);
      const r: TslNode = t.mul(t).mul(U.spongeR).mul(on).mul(U.open).toVar();
      If(r.greaterThan(best.x), () => {
        best.assign(vec4(r, nxE, nzE, 0));
      });
    };
    one(fi, U.oMX, 1, 0);
    one(F(nx * dx).sub(fi), U.oPX, -1, 0);
    one(fj, U.oMZ, 0, 1);
    one(F(ny * dx).sub(fj), U.oPZ, 0, -1);
    return best;
  };

  // ---- pass 1: T_v(n+1) from T_h(n), T_v(n), BED (reference.ts velocityPass)
  const velocity = Fn(() => {
    const c = cell();
    const hasW: TslNode = c.i.greaterThan(int(0)).toVar();
    const hasE: TslNode = c.i.lessThan(int(nx - 1)).toVar();
    const hasN: TslNode = c.j.greaterThan(int(0)).toVar();
    const hasS: TslNode = c.j.lessThan(int(ny - 1)).toVar();
    const Hc: TslNode = H.load(c.at(0, 0)).toVar();
    const He: TslNode = H.load(c.at(1, 0)).toVar();
    const Hs: TslNode = H.load(c.at(0, 1)).toVar();
    const Vc: TslNode = V.load(c.at(0, 0)).toVar();
    const Vw: TslNode = V.load(c.at(-1, 0)).toVar();
    const Ve: TslNode = V.load(c.at(1, 0)).toVar();
    const Vn: TslNode = V.load(c.at(0, -1)).toVar();
    const Vs: TslNode = V.load(c.at(0, 1)).toVar();
    const Vne: TslNode = V.load(c.at(1, -1)).toVar();
    const Vsw: TslNode = V.load(c.at(-1, 1)).toVar();
    const zC: TslNode = B.load(c.at(0, 0)).r.toVar();
    const zE: TslNode = B.load(c.at(1, 0)).r.toVar();
    const zS: TslNode = B.load(c.at(0, 1)).r.toVar();
    // a river's still surface here and over the east and south faces, and its sides' data here (RIVER)
    const Rc: TslNode | null = R ? R.load(c.at(0, 0)).toVar() : null;
    const rE: TslNode | null = R ? R.load(c.at(1, 0)).r.toVar() : null;
    const rS: TslNode | null = R ? R.load(c.at(0, 1)).r.toVar() : null;

    const eC = Hc.x;
    const hC: TslNode = eC.sub(zC).toVar();
    const uC = Vc.x;
    const vC = Vc.y;
    const qxC = Vc.z;
    const qyC = Vc.w;
    // Beyond a wall there is no flow: zero, not the clamped edge texel.
    const uW: TslNode = select(hasW, Vw.x, F(0)).toVar();
    const qxW: TslNode = select(hasW, Vw.z, F(0)).toVar();
    const vN: TslNode = select(hasN, Vn.y, F(0)).toVar();
    const qyN: TslNode = select(hasN, Vn.w, F(0)).toVar();
    const half = (a: TslNode, b: TslNode): TslNode => a.add(b).mul(0.5).toVar();

    /** One face: the far cell's bed, surface and envelope; this face's own velocity; the four discharges that
     *  carry momentum to it (behind, ahead, and from the two sides) with the velocities they carry; the mean
     *  cross velocity for the friction. Writes the new velocity and discharge. */
    const face = (p: {
      exists: TslNode; zF: TslNode; eF: TslNode; envF: TslNode; memF: TslNode; own: TslNode; rF: TslNode | null;
      qBehind: TslNode; qAhead: TslNode; qSide1: TslNode; qSide2: TslNode;
      wBehind: TslNode; wAhead: TslNode; wSide1: TslNode; wSide2: TslNode;
      cross: TslNode; vel: TslNode; q: TslNode;
    }): void => {
      If(p.exists, () => {
        const sill: TslNode = max(zC, p.zF).toVar();
        const hL: TslNode = max(eC.sub(sill), 0).toVar();
        const hR: TslNode = max(p.eF.sub(sill), 0).toVar();
        If(hL.greaterThan(U.hDry).or(hR.greaterThan(U.hDry)), () => {
          // (a river: the still surface over the face, the mean of its two cells')
          const h0: TslNode = (Rc && p.rF ? Rc.x.add(p.rF).mul(0.5) : U.level).sub(sill).toVar();
          const th: TslNode = gate(h0, Hc.y, p.envF, Hc.w, p.memF).toVar();
          const us: TslNode = p.own.toVar();
          If(th.greaterThan(0), () => {
            const hbar = max(hC.add(p.eF.sub(p.zF)).mul(0.5), U.hDry);
            const wgt: TslNode = U.dtdx.mul(th).div(hbar).toVar();
            const cB: TslNode = select(p.qBehind.greaterThan(0), p.qBehind.mul(wgt), F(0)).toVar();
            const cA: TslNode = select(p.qAhead.lessThan(0), p.qAhead.negate().mul(wgt), F(0)).toVar();
            const c1: TslNode = select(p.qSide1.greaterThan(0), p.qSide1.mul(wgt), F(0)).toVar();
            const c2: TslNode = select(p.qSide2.lessThan(0), p.qSide2.negate().mul(wgt), F(0)).toVar();
            // convex: scaled to sum to 1 if they exceed it
            const r: TslNode = F(1).div(max(cB.add(cA).add(c1.add(c2)), 1)).toVar();
            const along = cB.mul(r).mul(p.wBehind.sub(p.own)).add(cA.mul(r).mul(p.wAhead.sub(p.own)));
            const side = c1.mul(r).mul(p.wSide1.sub(p.own)).add(c2.mul(r).mul(p.wSide2.sub(p.own)));
            us.assign(p.own.add(along.add(side)));
          });
          us.assign(us.sub(U.gdtdx.mul(p.eF.sub(eC))));
          const hf: TslNode = select(us.greaterThan(0), hL, hR).toVar();
          If(hf.greaterThan(U.hDry).and(us.notEqual(0)), () => {
            // Manning friction, implicit, in closed form
            const sp = sqrt(us.mul(us).add(p.cross.mul(p.cross)));
            const kf = U.gn2.div(hf.mul(pow(hf, F(1 / 3))));
            const slowed: TslNode = us.mul(2).div(F(1).add(sqrt(F(1).add(U.dt4.mul(kf.mul(sp)))))).toVar();
            us.assign(clamp(slowed, U.ucap.negate(), U.ucap));
            const other: TslNode = select(us.greaterThan(0), hR, hL).toVar();
            p.vel.assign(us);
            p.q.assign(us.mul(fluxDepth(th, hf, other, h0)));
          });
        });
      });
    };

    const uNew: TslNode = F(0).toVar();
    const qxNew: TslNode = F(0).toVar();
    const vNew: TslNode = F(0).toVar();
    const qyNew: TslNode = F(0).toVar();

    // u, through the east face (between C and E)
    face({
      exists: hasE, zF: zE, eF: He.x, envF: He.y, memF: He.w, own: uC, rF: rE,
      qBehind: half(qxW, qxC), qAhead: half(qxC, Ve.z),
      qSide1: half(qyN, select(hasN, Vne.w, F(0))), qSide2: half(qyC, Ve.w),
      wBehind: uW, wAhead: Ve.x,
      wSide1: select(hasN, Vn.x, uC).toVar(), wSide2: select(hasS, Vs.x, uC).toVar(),
      cross: vC.add(Ve.y).add(vN.add(select(hasN, Vne.y, F(0)))).mul(0.25).toVar(),
      vel: uNew, q: qxNew,
    });
    // v, through the south face (between C and S)
    face({
      exists: hasS, zF: zS, eF: Hs.x, envF: Hs.y, memF: Hs.w, own: vC, rF: rS,
      qBehind: half(qyN, qyC), qAhead: half(qyC, Vs.w),
      qSide1: half(qxW, select(hasW, Vsw.z, F(0))), qSide2: half(qxC, Vs.z),
      wBehind: vN, wAhead: Vs.y,
      wSide1: select(hasW, Vw.y, vC).toVar(), wSide2: select(hasE, Ve.y, vC).toVar(),
      cross: uC.add(Vs.x).add(uW.add(select(hasW, Vsw.x, F(0)))).mul(0.25).toVar(),
      vel: vNew, q: qyNew,
    });
    // The open edges that are stored: the south face of the last row (+z) and the east face of the last column
    // (+x) take the characteristic boundary condition (openFace).
    const xC: TslNode = U.x0.add(float(c.i).mul(U.dx)).toVar();
    const zCw: TslNode = U.z0.add(float(c.j).mul(U.dx)).toVar();
    // (only the sides the island opens are compiled: each is 32 cosines unrolled)
    if (edges.pz) {
      If(hasS.not().and(U.open.mul(U.oPZ).greaterThan(0.5)), () => {
        const f: TslNode = openFace(Hc, zC, xC, U.zRef, 0, -1);
        vNew.assign(f.x);
        qyNew.assign(f.y);
      });
    }
    if (edges.px) {
      If(hasE.not().and(U.open.mul(U.oPX).greaterThan(0.5)), () => {
        const f: TslNode = openFace(Hc, zC, xC.add(U.dx.mul(0.5)), zCw, -1, 0);
        uNew.assign(f.x);
        qxNew.assign(f.y);
      });
    }
    // A river's stored sides (the head of this file): the east face of the last column, the south face of the
    // last row. The inflow's discharge comes in (toward -x or -z), the outflow's goes out by its rating.
    if (Rc && river) {
      const side = (s: '+x' | '+z', has: TslNode, vel: TslNode, q: TslNode): void => {
        if (river.inflow === s) {
          If(has.not().and(Rc.y.greaterThan(0)), () => {
            q.assign(Rc.y.negate());
            vel.assign(clamp(Rc.y.negate().div(max(hC, 0.1)), U.ucap.negate(), U.ucap));
          });
        }
        if (river.outflow === s) {
          If(has.not().and(Rc.z.greaterThan(0)), () => {
            const out: TslNode = rating(hC, Rc.z).toVar();
            q.assign(out);
            vel.assign(out.div(max(hC, U.hDry)));
          });
        }
      };
      side('+x', hasE, uNew, qxNew);
      side('+z', hasS, vNew, qyNew);
    }
    // The sponge: the faces' velocities drawn toward the incoming field's (linear waves: u = eta sqrt(g / h) along
    // each component's heading), where the still water over the sill is at least 5 cm.
    if (sponge.width > 0) {
    const sp: TslNode = spongeAt(c.i, c.j).toVar();
    If(sp.x.greaterThan(0), () => {
      const keep: TslNode = exp(sp.x.mul(U.dt4).mul(-0.25)).toVar();
      const fieldAt = (fx: TslNode, fz: TslNode, zF: TslNode, axis: 0 | 1, vel: TslNode, q: TslNode): void => {
        const h0: TslNode = U.level.sub(max(zC, zF)).toVar();
        If(h0.greaterThan(0.05), () => {
          const fl: TslNode = incoming(fx, fz, sp.y, sp.z).toVar();
          const target: TslNode = (axis === 0 ? fl.z : fl.w).mul(sqrt(U.g.div(h0)));
          const nv: TslNode = target.add(vel.sub(target).mul(keep)).toVar();
          const was: TslNode = vel.toVar();
          vel.assign(nv);
          q.assign(select(abs(was).greaterThan(1e-9), q.mul(nv.div(was)), nv.mul(h0)));
        });
      };
      If(hasE, () => fieldAt(xC.add(U.dx.mul(0.5)), zCw, zE, 0, uNew, qxNew));
      If(hasS, () => fieldAt(xC, zCw.add(U.dx.mul(0.5)), zS, 1, vNew, qyNew));
    });
    }
    return vec4(uNew, vNew, qxNew, qyNew);
  });

  // ---- pass 2: T_h(n+1) from T_h(n) at C and T_v(n+1) at C, W, N (reference.ts heightPass)
  const height = Fn(() => {
    const c = cell();
    const Hc: TslNode = H.load(c.at(0, 0)).toVar();
    const Vc: TslNode = V.load(c.at(0, 0)).toVar();
    const qxW: TslNode = select(c.i.greaterThan(int(0)), V.load(c.at(-1, 0)).z, F(0)).toVar();
    const qyN: TslNode = select(c.j.greaterThan(int(0)), V.load(c.at(0, -1)).w, F(0)).toVar();
    const zb: TslNode = B.load(c.at(0, 0)).r.toVar();
    // the open edges that are not stored (the head of this file): the west face of column 0 and the north face of
    // row 0, from T_h(n) here, as the velocity pass works out the stored ones (their discharge is out of the domain)
    const xC: TslNode = U.x0.add(float(c.i).mul(U.dx)).toVar();
    const zCw: TslNode = U.z0.add(float(c.j).mul(U.dx)).toVar();
    if (edges.mx) {
      If(c.i.equal(int(0)).and(U.open.mul(U.oMX).greaterThan(0.5)), () => {
        qxW.assign(openFace(Hc, zb, xC.sub(U.dx.mul(0.5)), zCw, 1, 0).y.negate());
      });
    }
    if (edges.mz) {
      If(c.j.equal(int(0)).and(U.open.mul(U.oMZ).greaterThan(0.5)), () => {
        qyN.assign(openFace(Hc, zb, xC, zCw.sub(U.dx.mul(0.5)), 0, 1).y.negate());
      });
    }
    // a river's unstored sides (the head of this file): the inflow's discharge in (toward +x or +z), the outflow's
    // out by its rating from this cell's depth
    const Rc: TslNode | null = R ? R.load(c.at(0, 0)).toVar() : null;
    if (Rc && river) {
      const side = (s: '-x' | '-z', first: TslNode, q: TslNode): void => {
        if (river.inflow === s) {
          If(first.and(Rc.y.greaterThan(0)), () => {
            q.assign(Rc.y);
          });
        }
        if (river.outflow === s) {
          If(first.and(Rc.z.greaterThan(0)), () => {
            q.assign(rating(Hc.x.sub(zb), Rc.z).negate());
          });
        }
      };
      side('-x', c.i.equal(int(0)), qxW);
      side('-z', c.j.equal(int(0)), qyN);
    }
    const net: TslNode = Vc.z.sub(qxW).add(Vc.w.sub(qyN)).toVar();
    const etaNew: TslNode = Hc.x.sub(U.dtdx.mul(net)).toVar();
    // a river's surface is carried as its offset from the still surface (T_h's spare channel), and eta is that
    // plus the still surface: at 44 m a float32 holds a surface to 4 microns, and a river's slow last drift toward
    // its steady state (a few per cent of its discharge spread over its cells, under a micron a step) would round
    // away in eta and leave it standing where in and out still differ; the offset holds it to a hundredth of that.
    // (A compensated sum in eta itself is folded away by the shader compiler.)
    const dev: TslNode | null = Rc ? Hc.w.sub(U.dtdx.mul(net)).toVar() : null;
    if (Rc && dev) etaNew.assign(Rc.x.add(dev));
    // the sponge: the surface drawn toward the incoming field where the cell is wet (never under its bed)
    if (sponge.width > 0) {
      const sp: TslNode = spongeAt(c.i, c.j).toVar();
      If(sp.x.greaterThan(0).and(etaNew.sub(zb).greaterThan(U.hDry)).and(U.level.sub(zb).greaterThan(0.05)), () => {
        const keep: TslNode = exp(sp.x.mul(U.dt4).mul(-0.25));
        const target: TslNode = U.level.add(incoming(xC, zCw, sp.y, sp.z).y).toVar();
        etaNew.assign(max(target.add(etaNew.sub(target).mul(keep)), zb));
      });
    }
    // the envelope: the size of the last crest or trough here, fading over envSeconds
    const env = max(abs(etaNew.sub(Rc ? Rc.x : U.level)), Hc.y.mul(U.envKeep));
    const brk: TslNode = F(0).toVar();
    // the breaking memory (reference.ts), fading over `hold` seconds
    const mem: TslNode | null = holdK > 0 ? Hc.w.mul(U.memKeep).toVar() : null;
    If(net.lessThan(0), () => {
      const hh: TslNode = max(etaNew.sub(zb), BREAK_FLOOR).toVar();
      brk.assign(net.negate().div(hh.mul(sqrt(U.g.mul(hh)))));
      // a front that comes from breaking water (here, or the cell whose face brings the most water in, is breaking:
      // its gate open by its crests or its memory set) and still lifts the water as a bore does is breaking
      if (mem) {
        const h0: TslNode = U.level.sub(zb).toVar();
        If(brk.greaterThan(U.hold0).and(h0.greaterThan(U.hDry)), () => {
          const inW: TslNode = qxW;
          const inE: TslNode = Vc.z.negate();
          const inN: TslNode = qyN;
          const inS: TslNode = Vc.w.negate();
          const most: TslNode = max(max(inW, inE), max(inN, inS)).toVar();
          const none = most.lessThanEqual(0);
          const xSide = inW.equal(most).or(inE.equal(most));
          const di: TslNode = select(none, int(0), select(inW.equal(most), int(-1), select(inE.equal(most), int(1), int(0))));
          const dj: TslNode = select(none.or(xSide), int(0), select(inN.equal(most), int(-1), int(1)));
          const Hu: TslNode = H.load(ivec2(c.i.add(di).clamp(int(0), int(nx - 1)), c.j.add(dj).clamp(int(0), int(ny - 1)))).toVar();
          const t: TslNode = clamp(max(Hu.y, Hc.y).div(h0).sub(U.gate0).mul(U.gateInv), 0, 1).toVar();
          const was: TslNode = clamp(max(t.mul(t).mul(F(3).sub(t.mul(2))), max(Hu.w, Hc.w)).sub(0.25).mul(2), 0, 1).toVar();
          const l: TslNode = clamp(brk.sub(U.hold0).mul(U.holdInv), 0, 1).toVar();
          mem.assign(max(mem, was.mul(was).mul(F(3).sub(was.mul(2))).mul(l.mul(l).mul(F(3).sub(l.mul(2))))));
        });
      }
    });
    return vec4(etaNew, env, brk, dev ?? mem ?? 0);
  });

  // ---- the write pass (not a pass of the scheme: createSim's first state, setSurface, and a disturbance)
  const write = Fn(() => {
    const c = cell();
    const Hc: TslNode = H.load(c.at(0, 0)).toVar();
    const zb: TslNode = B.load(c.at(0, 0)).r.toVar();
    const x = U.x0.add(float(c.i).mul(U.dx)).sub(U.wX);
    const z = U.z0.add(float(c.j).mul(U.dx)).sub(U.wZ);
    const set = U.wMode.greaterThan(0.5);
    // (a disturbance is routed; the first state and setSurface are not)
    // (a river: its still surface in place of the level, untilted)
    const still: TslNode = R ? stillAt(c.at(0, 0)).toVar() : U.level;
    const hump: TslNode = U.wAmp.mul(exp(x.mul(x).add(z.mul(z)).mul(U.wInv).negate())).mul(select(set, F(1), share(still.sub(zb)))).toVar();
    const tilted = R ? still.add(hump) : U.level.add(U.wTilt.mul(U.x0.add(float(c.i).mul(U.dx)))).add(hump);
    const wet = Hc.x.sub(zb).greaterThan(U.hDry);
    const eta: TslNode = select(set, max(zb, tilted), select(wet, max(zb, Hc.x.add(hump)), Hc.x)).toVar();
    const dev = abs(eta.sub(still));
    // (a river: the offset from the still surface beside it, as the height pass carries it)
    return vec4(eta, select(set, dev, max(Hc.y, dev)), select(set, F(0), Hc.z), R ? select(set, eta.sub(still), Hc.w.add(eta.sub(Hc.x))) : select(set, F(0), Hc.w));
  });
  const zero = Fn(() => vec4(0, 0, 0, 0));
  const firstFlow = FLOW0 ? Fn(() => FLOW0.load(ivec2(screenCoordinate.xy))) : null;

  // ---- the stone pass (not a pass of the scheme; the head of this file)
  const stone = Fn(() => {
    const c = cell();
    const Hc: TslNode = H.load(c.at(0, 0)).toVar();
    // the cell's centre from the stone
    const cx: TslNode = U.x0.add(float(c.i).mul(U.dx)).sub(U.sX).toVar();
    const cz: TslNode = U.z0.add(float(c.j).mul(U.dx)).sub(U.sZ).toVar();
    const memo = (m: Map<string, TslNode>, di: number, dj: number, make: () => TslNode): TslNode => {
      const k = `${di},${dj}`;
      let n = m.get(k);
      if (!n) m.set(k, (n = make().toVar()));
      return n;
    };
    const depths = new Map<string, TslNode>();
    const east = new Map<string, TslNode>();
    const south = new Map<string, TslNode>();
    const limits = new Map<string, TslNode>();
    /** The depth of cell (i + di, j + dj); none beyond the grid. */
    const depthAt = (di: number, dj: number): TslNode =>
      memo(depths, di, dj, () => {
        const d = max(H.load(c.at(di, dj)).x.sub(B.load(c.at(di, dj)).r), 0);
        if (di === 0 && dj === 0) return d;
        const ii = c.i.add(int(di));
        const jj = c.j.add(int(dj));
        return select(ii.greaterThanEqual(int(0)).and(ii.lessThan(int(nx))).and(jj.greaterThanEqual(int(0)).and(jj.lessThan(int(ny)))), d, F(0));
      });
    const beds = new Map<string, TslNode>();
    const bedAt = (di: number, dj: number): TslNode => memo(beds, di, dj, () => B.load(c.at(di, dj)).r);
    /** A face carries the stone where both its cells hold water, and (routed) where its still water is shallow. */
    const carries = (a: TslNode, b: TslNode, di: number, dj: number, ei: number, ej: number): TslNode =>
      smoothstep(F(0.02), F(0.4), min(a, b)).mul(share(U.level.sub(max(bedAt(di, dj), bedAt(ei, ej)))));
    const bell = (x: TslNode, z: TslNode): TslNode => U.sAmp.mul(exp(x.mul(x).add(z.mul(z)).mul(U.sInv).negate()));
    /** What the stone would move through the east and the south face of cell (i + di, j + dj), m2. */
    const qe = (di: number, dj: number): TslNode =>
      memo(east, di, dj, () => {
        const x: TslNode = cx.add(U.dx.mul(di + 0.5)).toVar();
        const z: TslNode = cz.add(U.dx.mul(dj)).toVar();
        return bell(x, z).mul(x).mul(carries(depthAt(di, dj), depthAt(di + 1, dj), di, dj, di + 1, dj));
      });
    const qs = (di: number, dj: number): TslNode =>
      memo(south, di, dj, () => {
        const x: TslNode = cx.add(U.dx.mul(di)).toVar();
        const z: TslNode = cz.add(U.dx.mul(dj + 0.5)).toVar();
        return bell(x, z).mul(z).mul(carries(depthAt(di, dj), depthAt(di, dj + 1), di, dj, di, dj + 1));
      });
    /** How much of what it is asked for a cell can give: it never gives more than 0.8 of its depth. */
    const limit = (di: number, dj: number): TslNode =>
      memo(limits, di, dj, () => {
        const out = max(qe(di, dj), 0).add(max(qe(di - 1, dj).negate(), 0)).add(max(qs(di, dj), 0).add(max(qs(di, dj - 1).negate(), 0)));
        return min(depthAt(di, dj).mul(U.dx).mul(0.8).div(max(out, 1e-9)), 1);
      });
    const fe = (di: number, dj: number): TslNode => qe(di, dj).mul(select(qe(di, dj).greaterThan(0), limit(di, dj), limit(di + 1, dj)));
    const fs = (di: number, dj: number): TslNode => qs(di, dj).mul(select(qs(di, dj).greaterThan(0), limit(di, dj), limit(di, dj + 1)));
    const net: TslNode = fe(0, 0).sub(fe(-1, 0)).add(fs(0, 0).sub(fs(0, -1))).toVar();
    const eta: TslNode = Hc.x.sub(net.div(U.dx)).toVar();
    return vec4(eta, max(Hc.y, abs(eta.sub(stillAt(c.at(0, 0))))), Hc.z, R ? Hc.w.sub(net.div(U.dx)) : Hc.w);
  });

  // ---- the wake pass (not a pass of the scheme; the head of this file)
  const wake = Fn(() => {
    const c = cell();
    const Vc: TslNode = V.load(c.at(0, 0)).toVar();
    const Hc: TslNode = H.load(c.at(0, 0)).toVar();
    const He: TslNode = H.load(c.at(1, 0)).toVar();
    const Hs: TslNode = H.load(c.at(0, 1)).toVar();
    const zC: TslNode = B.load(c.at(0, 0)).r.toVar();
    const zE: TslNode = B.load(c.at(1, 0)).r.toVar();
    const zS: TslNode = B.load(c.at(0, 1)).r.toVar();
    // the cell's centre from the path's start
    const cx: TslNode = U.x0.add(float(c.i).mul(U.dx)).sub(U.kX).toVar();
    const cz: TslNode = U.z0.add(float(c.j).mul(U.dx)).sub(U.kZ).toVar();
    const end = (t: TslNode): TslNode => tanh(clamp(t.mul(U.kInvEnd), -8, 8));
    /** The push at (rx, rz) from the path's start: its x part (axis 0) or its z part (axis 1). */
    const pushAt = (rx: TslNode, rz: TslNode, axis: 0 | 1): TslNode => {
      const t: TslNode = rx.mul(U.kTx).add(rz.mul(U.kTz)).toVar();
      // across the path, in sigmas: positive on the side of (-tz, tx)
      const s: TslNode = rz.mul(U.kTx).sub(rx.mul(U.kTz)).mul(U.kInvSig).toVar();
      const g: TslNode = end(t).sub(end(t.sub(U.kLen))).mul(0.5).mul(exp(s.mul(s).mul(-0.5))).toVar();
      const along = U.kAlong.mul(g);
      // s exp(-s2 / 2) is exp(-1/2) at its greatest, one sigma out
      const apart = U.kApart.mul(g).mul(s).mul(Math.exp(0.5));
      return axis === 0 ? along.mul(U.kTx).sub(apart.mul(U.kTz)) : along.mul(U.kTz).add(apart.mul(U.kTx));
    };
    const face = (exists: TslNode, zF: TslNode, HF: TslNode, own: TslNode, q: TslNode, push: TslNode, di: number, dj: number): [TslNode, TslNode] => {
      const sill: TslNode = max(zC, zF).toVar();
      // (a river: the still surface over the face, as the velocity pass takes it)
      const still: TslNode = R ? stillAt(c.at(0, 0)).add(stillAt(c.at(di, dj))).mul(0.5).toVar() : U.level;
      const hL: TslNode = max(Hc.x.sub(sill), 0).toVar();
      const hR: TslNode = max(HF.x.sub(sill), 0).toVar();
      // thin water is not pushed: none under 5 cm, all of it from half a metre
      const d: TslNode = push.mul(smoothstep(F(0.05), F(0.5), min(hL, hR))).mul(share(still.sub(sill))).toVar();
      const most: TslNode = max(abs(own), U.kCap).toVar();
      const us: TslNode = clamp(own.add(d), most.negate(), most).toVar();
      const h0: TslNode = still.sub(sill).toVar();
      const fwd = us.greaterThan(0);
      const depth = fluxDepth(gate(h0, Hc.y, HF.y, Hc.w, HF.w), select(fwd, hL, hR), select(fwd, hR, hL), h0);
      const moved = exists.and(d.notEqual(0));
      return [select(moved, us, own), select(moved, us.mul(depth), q)];
    };
    const half = U.dx.mul(0.5);
    const [u, qx] = face(c.i.lessThan(int(nx - 1)), zE, He, Vc.x, Vc.z, pushAt(cx.add(half), cz, 0), 1, 0);
    const [w, qy] = face(c.j.lessThan(int(ny - 1)), zS, Hs, Vc.y, Vc.w, pushAt(cx, cz.add(half), 1), 0, 1);
    return vec4(u, w, qx, qy);
  });

  const quad = (name: string, node: TslNode): QuadMesh => {
    const m = new NodeMaterial();
    m.name = name;
    m.fragmentNode = node;
    m.blending = NoBlending;
    m.depthTest = false;
    m.depthWrite = false;
    m.toneMapped = false;
    return new QuadMesh(m);
  };
  const qVel = quad('water velocity pass', velocity());
  const qHgt = quad('water height pass', height());
  const qWrite = quad('water write pass', write());
  const qZero = quad('water zero pass', zero());
  const qFirst = firstFlow ? quad('water river first flow pass', firstFlow()) : null;
  // the warm start's copy (restore): a state from a DataTexture into a target, texel (i, j) to cell (i, j) as the
  // river's first flow is laid
  const WARM: TslNode = texture(new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType));
  const qCopy = quad('water warm copy pass', Fn(() => WARM.load(ivec2(screenCoordinate.xy)))());
  const qStone = quad('water stone pass', stone());
  const qWake = quad('water wake pass', wake());

  // ---- the swell (reference.ts setSwell: doubles here, float32 on the GPU)
  let time = 0;
  let steps = 0;
  let forcing = o.forcing;
  /** Seconds of forcing behind the ramp: it climbs while the forcing is on and falls while it is off. */
  let forced = 0;
  let seaEdge = o.seaEdge;
  let edgeSum = 0;
  let edgeWet = 0;
  const lvl = Math.fround(o.level);
  const edgeCell = (k: number): void => {
    const d = lvl - bed[k];
    if (d > 0) {
      edgeSum += d;
      edgeWet++;
    }
  };
  for (let i = 0; i < nx; i++) {
    if (edges.pz) edgeCell((ny - 1) * nx + i);
    if (edges.mz) edgeCell(i);
  }
  for (let j = 0; j < ny; j++) {
    if (edges.px) edgeCell(j * nx + nx - 1);
    if (edges.mx) edgeCell(j * nx);
  }
  const edgeDepth = edgeWet ? edgeSum / edgeWet : 1;
  const setSwell = (d = dt): void => {
    const t = time + 0.5 * d;
    const s = rampSeconds > 0 ? Math.min(1, Math.max(0, (forced + (forcing ? 0.5 * d : -0.5 * d)) / rampSeconds)) : forcing ? 1 : 0;
    const ramp = s * s * (3 - 2 * s);
    const c = Math.sqrt(GRAVITY * edgeDepth);
    for (let m = 0; m < SWELL_MAX; m++) {
      const w = o.swell[m];
      const u = U.swell[m].value as Vector4;
      if (!w || ramp === 0) {
        u.set(0, 0, 0, 0);
        continue;
      }
      const omega = (2 * Math.PI) / w.period;
      const dir = (w.dirDeg * Math.PI) / 180;
      const ph = w.phase - omega * t;
      const kx = (-omega / c) * Math.sin(dir);
      const kz = (-omega / c) * Math.cos(dir);
      const q = o.swellTile ? (2 * Math.PI) / o.swellTile : 0;
      u.set(w.amp * ramp, q ? Math.round(kx / q) * q : kx, q ? Math.round(kz / q) * q : kz, ph - 2 * Math.PI * Math.round(ph / (2 * Math.PI)));
    }
  };

  const into = (t: RenderTarget, q: QuadMesh): void => {
    renderer.setRenderTarget(t);
    q.render(renderer);
  };
  const flipH = (): void => {
    h = 1 - h;
    H.value = Ht[h].texture;
  };
  const flipV = (): void => {
    v = 1 - v;
    V.value = Vt[v].texture;
  };

  // the step's uniforms at k times the fixed step (k = 2: the floor's half rate, water/index.ts THE FLOOR), and back
  const stepUniforms = (k: number): void => {
    const d = dt * k;
    U.dt4.value = 4 * d;
    U.dtdx.value = d / dx;
    U.gdtdx.value = (GRAVITY * d) / dx;
    U.ucap.value = (cflCap * dx) / d;
    U.envKeep.value = 1 - d / envSeconds;
    U.memKeep.value = holdK > 0 ? 1 - d / holdK : 0;
  };
  const step = (n = 1, k = 1): void => {
    const was = renderer.getRenderTarget();
    const d = dt * k;
    if (k !== 1) stepUniforms(k);
    for (let s = 0; s < n; s++) {
      if (seaEdge === 'open') setSwell(d);
      into(Vt[1 - v], qVel);
      flipV();
      into(Ht[1 - h], qHgt);
      flipH();
      time += d;
      steps += k;
      forced = Math.min(rampSeconds, Math.max(0, forced + (forcing ? d : -d)));
    }
    if (k !== 1) stepUniforms(1);
    renderer.setRenderTarget(was);
  };

  const writePass = (mode: 0 | 1, tilt: number, x: number, z: number, sigma: number, amp: number): void => {
    U.wMode.value = mode;
    U.wTilt.value = tilt;
    U.wX.value = x;
    U.wZ.value = z;
    U.wInv.value = 1 / (2 * sigma * sigma);
    U.wAmp.value = amp;
    const was = renderer.getRenderTarget();
    into(Ht[1 - h], qWrite);
    flipH();
    renderer.setRenderTarget(was);
  };

  const stonePass: Solver['stone'] = (x, z, radius, depth) => {
    const sigma = Math.max(radius, 1e-3) / Math.SQRT2;
    U.sX.value = x;
    U.sZ.value = z;
    U.sInv.value = 1 / (2 * sigma * sigma);
    U.sAmp.value = depth / 2;
    const was = renderer.getRenderTarget();
    into(Ht[1 - h], qStone);
    flipH();
    renderer.setRenderTarget(was);
  };
  const wakePass: Solver['wake'] = (x0, z0, x1, z1, sigma, along, apart, cap) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (!(len > 1e-6) || !(sigma > 0)) return;
    U.kX.value = x0;
    U.kZ.value = z0;
    U.kTx.value = (x1 - x0) / len;
    U.kTz.value = (z1 - z0) / len;
    U.kLen.value = len;
    U.kInvSig.value = 1 / sigma;
    // the piece's ends are as soft as its sides
    U.kInvEnd.value = 1 / (0.8 * sigma);
    U.kAlong.value = along;
    U.kApart.value = apart;
    U.kCap.value = cap;
    const was = renderer.getRenderTarget();
    into(Vt[1 - v], qWake);
    flipV();
    renderer.setRenderTarget(was);
  };

  const reset: Solver['reset'] = (surface = {}) => {
    const was = renderer.getRenderTarget();
    into(Vt[0], qFirst ?? qZero);
    into(Vt[1], qFirst ?? qZero);
    renderer.setRenderTarget(was);
    writePass(1, surface.tilt ?? 0, surface.x ?? 0, surface.z ?? 0, surface.sigma ?? 1, surface.amp ?? 0);
    time = 0;
    steps = 0;
    forced = 0;
  };
  reset();

  const restore: Solver['restore'] = (Hd, Vd, at) => {
    if (Hd.length !== 4 * nx * ny || Vd.length !== 4 * nx * ny) throw new Error('water: restore wants four floats a cell');
    const was = renderer.getRenderTarget();
    const made: DataTexture[] = [];
    const lay = (data: Float32Array, t: RenderTarget): void => {
      const tex = new DataTexture(data, nx, ny, RGBAFormat, FloatType);
      tex.name = 'water warm state';
      tex.minFilter = tex.magFilter = NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      made.push(tex);
      WARM.value = tex;
      into(t, qCopy);
    };
    lay(Vd, Vt[1 - v]);
    flipV();
    lay(Hd, Ht[1 - h]);
    flipH();
    renderer.setRenderTarget(was);
    time = at;
    steps = Math.max(1, Math.round(at / dt));
    forced = forcing ? rampSeconds : 0;
    // (the uploads are done once the GPU has drawn the copies)
    void renderer.readRenderTargetPixelsAsync(Ht[h], 0, 0, 1, 1).then(() => made.forEach((t) => t.dispose()));
  };

  /** A texture as rows of 4 nx floats in cell order (WebGPU pads rows to 256 bytes; WebGL reads from the bottom). */
  const read = async (t: RenderTarget): Promise<Float32Array> => {
    const raw = (await renderer.readRenderTargetPixelsAsync(t, 0, 0, nx, ny)) as unknown as Float32Array;
    if (!(raw instanceof Float32Array)) throw new Error('water: the state texture did not read back as float32');
    // WebGPU copies rows at a pitch of 256 bytes and does not pad the last one, so the pitch cannot be had by
    // dividing the length by the rows (it was, and every width that is not a multiple of 16 read back garbage)
    const tight = 4 * nx;
    const padded = (Math.ceil((nx * 16) / 256) * 256) / 4;
    const stride = backend === 'webgl2' || raw.length < padded * (ny - 1) + tight ? tight : padded;
    if (raw.length < stride * (ny - 1) + tight) throw new Error(`water: the state texture read back ${raw.length} floats for ${nx} x ${ny}`);
    const out = new Float32Array(4 * nx * ny);
    for (let j = 0; j < ny; j++) {
      const src = (backend === 'webgl2' ? ny - 1 - j : j) * stride;
      out.set(raw.subarray(src, src + 4 * nx), j * 4 * nx);
    }
    return out;
  };

  return {
    warm: () => {
      warmDraw(renderer, qVel, Vt[0]);
      warmDraw(renderer, qHgt, Ht[0]);
    },
    nx,
    ny,
    dx,
    dt,
    level: o.level,
    bed,
    origin,
    edges,
    swellNow: U.swell,
    zRef: origin[1] + ny * dx,
    H,
    V,
    B,
    river,
    R,
    get rest() {
      return rest;
    },
    stillAt,
    setRiver: (still, inflow, out, flow) => {
      if (flow && flowData && flowTex) {
        flowData.set(flow);
        flowTex.needsUpdate = true;
      }
      if (!riverData || !riverTex) throw new Error('water: setRiver on a sea that is not a river');
      if (still.length !== nx * ny || inflow.length !== nx * ny || out.length !== nx * ny) throw new Error('water: setRiver wants a value a cell');
      for (let k = 0; k < nx * ny; k++) {
        riverData[4 * k] = still[k];
        riverData[4 * k + 1] = inflow[k];
        riverData[4 * k + 2] = out[k];
      }
      riverTex.needsUpdate = true;
      rest = Float32Array.from(still);
    },
    get time() {
      return time;
    },
    get steps() {
      return steps;
    },
    step,
    reset,
    disturb: (x, z, radius, amplitude) => writePass(0, 0, x, z, Math.max(radius, 1e-3), amplitude),
    stone: stonePass,
    wake: wakePass,
    setForcing: (on) => {
      forcing = on;
    },
    get forcing() {
      return forcing;
    },
    setRoute: (band) => {
      U.route.value = band ? 1 : 0;
      if (band) {
        U.route0.value = band[0];
        U.routeInv.value = 1 / Math.max(band[1] - band[0], 1e-3);
      }
    },
    setSeaEdge: (edge) => {
      seaEdge = edge;
      U.open.value = edge === 'open' ? 1 : 0;
    },
    gate: [gateE[0], gateE[1]],
    hold: holdK,
    get seaEdge() {
      return seaEdge;
    },
    readback: async () => ({ H: await read(Ht[h]), V: await read(Vt[v]) }),
    restore,
    flush: async () => {
      await renderer.readRenderTargetPixelsAsync(Ht[h], 0, 0, 1, 1);
    },
    dispose: () => {
      for (const t of [...Ht, ...Vt]) t.dispose();
      bedTex.dispose();
      riverTex?.dispose();
      flowTex?.dispose();
      for (const q of [qVel, qHgt, qWrite, qZero, qStone, qWake, qCopy, ...(qFirst ? [qFirst] : [])]) (q.material as NodeMaterial).dispose();
    },
  };
}
