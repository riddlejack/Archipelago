// The ripple layer (round two, item 3): a linear, dispersive, damped field of small waves over the sea, for the
// hand (its wake and its stones) and for toys, beside the solver and never inside it. The solver's shallow-water
// equations have no dispersion: every length travels at sqrt(g h) together, so a stroke left two clean ridges
// that crossed the bay and were still sharp ten seconds later. Here every wavelength travels at its own speed, as
// on deep water (c = sqrt(g lambda / 2 pi)): the long waves lead, the short ones trail, and what the hand does
// spreads into a train that fades.
//
// The scheme is Tessendorf's iWave (J. Tessendorf, "Interactive Water Surfaces", Game Programming Gems 4, 2004;
// written from the paper, there is no code to take): the linearised surface h obeys
//   d2h/dt2 + a dh/dt = -g G(h)
// where G is the vertical derivative of the potential at the surface: in Fourier space a multiplication by |k|,
// so omega^2 = g |k|, deep water's dispersion. G is applied as a convolution with a small fixed kernel, and the
// time step is the leapfrog the paper uses:
//   h(n+1) = h(n) + (h(n) - h(n-1)) (1 - a dt) + nu lap(h(n) - h(n-1)) - g dt^2 / dx (G * h)(n)
// with h and h(n-1) in one RG float32 texture, ping-ponged; one fragment pass a step; land holds h = 0 (so the
// stacks and the beach reflect what reaches them). Two departures from the paper, both measured:
//   The kernel's weights. Tessendorf's (q^2 exp(-q^2) J0(q r), summed over q, normalised so the centre is 1, cut
//   at radius 6) has, once cut, a response that is not |k|: with its DC removed it runs from 1.05 |k| at k =
//   0.05 to 6.7 |k| at 0.5 rad a cell, and it is not zero at k = 0 (a flat rise would ring). The weights here are
//   the best fit to |k| that a disc of radius 6 can hold (113 taps; least squares on the relative error over 0.25
//   to 2 rad a cell, held positive everywhere, summing to zero): within 10% of |k| from 0.38 to 2 rad a cell
//   (waves 3 to 16 cells long), and below that it falls toward k^2 (longer waves travel no faster than about
//   16 cells' worth: 5.6 m/s on 1.25 m cells), which a radius of 6 cannot help.
//   The damping: a, the paper's single rate, plus nu, a damping of the motion's own Laplacian, so the shortest
//   waves (the grid's own, a few cells long) die in a few seconds while the train's body fades over about ten.
//   And an extra rate in water shallower than about 2.5 m (the solver owns the swash: the ripples fade before
//   they reach it, not reflect off it) and near the slab's border (the sea goes on past the cut: what reaches it
//   goes out, it does not come back).
//
// What the hand puts in (index.ts routes it: here where the still water is deep, to the solver on the swash,
// by a weight that runs from 0 at 1 m of still depth to 1 at 4 m, so the two share the band between):
//   a stone   the solver's stone's own shape as a displacement at rest: a dip `depth` deep that comes back to the
//             level at `radius`, under a raised rim, so it has no volume (a Laplacian of a Gaussian). Released,
//             it rebounds and sends out a ring train, the long rings first.
//   a wake    a chain of splashes along the pointer's path, carried from piece to piece so pieces laid end to end
//             are one chain: each splash the stone's shape (a dip under a rim, no volume), a few metres across and
//             the next a few metres on, a little off the path, dip and hump in turn, each jittered a little in
//             place, size and depth (a fixed sequence, so a stroke is the same every run). Why not a trough along
//             the path (round two's first wake, kept behind `wake: 'line'`): a fast stroke is a line source, and
//             a line's waves are plane waves that keep their crests parallel to it; the long ones (over about 20
//             m, where this kernel's speed stops growing with length) do not spread at all, and it left two
//             parallel creases that still read 3 and 5 s later (8 October 2026, his stroke). A chain of short
//             splashes throws rings, which spread in two dimensions and fade as they go; and dip and hump in turn
//             cancel along the path, so what the splashes put into waves long enough to run parallel to it sums
//             to about nothing (what is left is the jitter's share). Measured on his stroke (near cut, the mean
//             of 61 rows along the path, so a line's slope and not the rings'): 78, 67, 35 and 8.5 mm a metre at
//             1.5, 3, 5 and 10 s for the trough; 11, 6.6, 4.4 and 0.9 for the chain.
//   a hump    (`disturb`, for toys) the Gaussian it asks for. It has volume, which the kernel cannot carry well
//             (its longest waves travel together at about 4.5 m/s): toys should prefer stones.
// Everything goes in as a displacement of both h(n) and h(n-1), so the water answers on the frame the hand moves.
// The layer's cell is about 1.25 m (CELL): the hand's waves are 5 to 25 m long, which is where a radius-6 kernel
// on that cell is true; on Australia's own 0.625 m cells it looked the same and cost about six times as much.
//
// Drawn (surface.ts, walls.ts): a pass a frame (while awake) writes a half-float texture of (h, dh/dx, dh/dz)
// at the drawn instant (the state moved on by the fraction of a step the frame is past it: h + (h - h(n-1)) f,
// so the waves move every frame at 120 Hz though they step at 60), which the sheet reads once a pixel, filtered,
// for its normals, and once a vertex for its height; the cut walls read the same at their top.
//
// Asleep. With nothing put in for SLEEP seconds the layer stops stepping and clears its textures to exact zero:
// no passes at all, and the sheet's reads sit behind a uniform branch. A still sea is the still sea it was.
import { DataTexture, FloatType, HalfFloatType, LinearFilter, NearestFilter, NoBlending, NodeMaterial, QuadMesh, RGBAFormat, RGFormat, RenderTarget, type WebGPURenderer } from 'three/webgpu';
import { Fn, clamp, exp, float, int, ivec2, screenCoordinate, select, tanh, texture, uniform, vec2, vec4 } from 'three/tsl';
import type { TslNode } from '../types';
import { GRAVITY } from './solver';

/** The layer's fixed step, seconds: one step a frame at 60 Hz, one every other frame at 120 Hz. */
export const RIPPLE_DT = 1 / 60;
/** A frame takes no more steps than this; what is left over is dropped. */
const MAX_STEPS = 2;
/** Seconds after the last thing put in at which the layer stops and clears. */
export const SLEEP = 15;
/** The base damping a, per second (the motion's amplitude falls as exp(-a t / 2)). */
export const DAMPING = 0.45;
/** The wind-down: over the last WIND_DOWN seconds before the layer sleeps, the whole field relaxes toward the
 *  still level at up to WIND_RATE a second (h and h(n-1) both, so it is not a damping of the motion: a damping
 *  that strong would overdamp the longest waves and hold them where they stand), so what is left (by then a few
 *  centimetres of long, low swell no eye can find under the wind's ripples) is under a millimetre when the
 *  textures are cleared, and the clear is never seen. */
const WIND_DOWN = 6;
const WIND_RATE = 1.5;
/** The damping of the motion's Laplacian, square metres a second: a wave k radians a metre long loses about
 *  NU k^2 / 2 of its amplitude a second more (a 2.5 m wave 0.38, a 5 m one 0.09, a 15 m one 0.01). */
const NU = 0.12;
/** The layer's cell, metres: the solver's cells taken CELL / cell at a time (whole, at least one; Australia's
 *  0.625 m cells two by two). The hand's waves are 5 to 25 m long, the band where the kernel is true is 3 to 16
 *  cells, and a step costs by its cells: at 1.25 m that band is 3.75 to 20 m and the step a quarter of the
 *  solver's grid's. `?ripcell=fine` keeps the solver's cells, for comparing. */
const CELL = 1.25;
/** The routing weight by still depth: none of the hand's push here under the first, all of it from the second, metres. */
export const ROUTE: [number, number] = [1, 4];
/** Extra damping in shallow water: SHALLOW_RATE a second at and under the first depth, none from the second. */
const SHALLOW: [number, number] = [0.6, 2.5];
const SHALLOW_RATE = 5;
/** Extra damping near the slab's border: BORDER_RATE a second at the edge, none BORDER metres in. */
const BORDER = 12.5;
const BORDER_RATE = 6;
/** The wake's chain (the head of this file), in the wake's own sigma and depth: each splash a stone's shape whose
 *  dip comes back to the level at CHAIN_RADIUS sigmas (at least CHAIN_MIN_CELLS of the layer's cells), CHAIN_DEPTH
 *  times the wake's depth, the next CHAIN_GAP sigmas on (at least 1.5 radii), off the path by up to CHAIN_SIDE
 *  sigmas either way, dip and hump in turn, each jittered by up to these shares of the gap, the radius and the
 *  depth (CHAIN_JITTER). At most CHAIN_MAX splashes a piece. Chosen 8 October 2026 by eye from his stroke's fixed
 *  camera on Australia (the near cut: sigma 3.2 m, so splashes 3.9 m to the level, 5.8 m apart, 1.55 m deep at a
 *  full pass): radii of 0.5 to 1 sigma at up to 1.2 times the depth read as a faint row of dots from that
 *  distance at 1.5 s; twice the depth at 0.7 sigma left its foam as a dotted line at 3 s; 1.4 sigma at 1.9 times
 *  read about as this, with heights up to 1.1 m against 0.95. */
const CHAIN_RADIUS = 1.2;
const CHAIN_MIN_CELLS = 1.6;
const CHAIN_GAP = 1.8;
const CHAIN_SIDE = 0.25;
const CHAIN_DEPTH = 1.6;
const CHAIN_JITTER: [number, number, number] = [0.35, 0.2, 0.3];
const CHAIN_MAX = 16;

/**
 * The vertical-derivative kernel (the head of this file): weights of the offsets (i, j), i >= j >= 0, i^2 + j^2
 * <= 36, each standing for its eight (or four) mirror images; the centre's weight is minus the sum of all the
 * others, so a flat field gives nothing. Fitted 8 October 2026 (least squares, relative error, k from 0.25 to
 * 2 rad a cell, the response kept above 0.3 |k| everywhere, flat at 2 beyond): its response is 0.62 |k| at 0.2,
 * 1.01 at 0.4, 1.09 at 0.5, 0.93 at 1, 1.03 at 1.5, 0.92 at 2 (along x; the diagonal within 0.08), never under
 * 0.16 |k|, at most 2.41 (the step is stable while g dt^2 / dx times that is under 4: 0.1 here).
 */
const KERNEL: [number, number, number][] = [
  [1, 0, -0.157538], [1, 1, -0.118041], [2, 0, -0.0537716], [2, 1, -0.0347706], [2, 2, 0.00335096], [3, 0, 0.0104272],
  [3, 1, 0.0117779], [3, 2, 0.00090104], [3, 3, -0.0213986], [4, 0, -0.0174113], [4, 1, -0.0118835], [4, 2, -0.00120697],
  [4, 3, 0.0218518], [4, 4, -0.0129942], [5, 0, 0.0304585], [5, 1, 0.00248473], [5, 2, -0.00133929], [5, 3, -0.0255319],
  [6, 0, -0.0388329],
];

/** Every mirror image of (i, j) under the square's eight symmetries, once each. */
function mirrors(i: number, j: number): [number, number][] {
  const seen = new Set<string>();
  const out: [number, number][] = [];
  for (const [a, b] of [[i, j], [j, i]]) {
    for (const sa of [1, -1]) {
      for (const sb of [1, -1]) {
        const k = `${a * sa},${b * sb}`;
        if (!seen.has(k)) {
          seen.add(k);
          out.push([a * sa, b * sb]);
        }
      }
    }
  }
  return out;
}

export interface RippleOptions {
  /** The solver's grid: cells across and along, the cell's side in metres, the bed at every cell centre
   *  (row-major, row 0 at -z), and the still level. */
  nx: number;
  ny: number;
  dx: number;
  bed: Float32Array;
  level: number;
  /** The base damping a, per second. Default DAMPING. */
  damping?: number;
  /** The solver's domain's -x, -z corner, world metres (default: the grid centred on the origin). */
  origin?: [number, number];
  /** Solver cells to a side of the layer's cell. Default: the whole number nearest CELL metres, at least 1. */
  scale?: number;
  /** The wake's source: 'chain' (default), splashes along the path; 'line', round two's first trough along it. */
  wake?: 'chain' | 'line';
}

export interface Ripples {
  /** The layer's own grid: cells across and along, and the cell's side, metres (`scale` solver cells). Its cell
   *  (I, J) has its centre at x = (I + 0.5) dx - W / 2, z = (J + 0.5) dx - D / 2. */
  readonly nx: number;
  readonly ny: number;
  readonly dx: number;
  readonly scale: number;
  /** 1 while the layer is awake, 0 while it sleeps (its textures exact zero). */
  readonly awake: TslNode;
  /** The drawn field (h, dh/dx, dh/dz, 0) at a world (x, z) node, filtered between the four cells round it (one
   *  read): for a fragment stage. */
  at: (xz: TslNode) => TslNode;
  /** The same at the centre of the solver's cell (i, j) (int nodes), from a texture node of its own: for a vertex
   *  stage, or a pass over the solver's cells (three r186 on WebGL2 wants one texture node per stage of a
   *  material). The sheet and the cut walls both read their heights here, so they agree to the bit. */
  atCell: (i: TslNode, j: TslNode) => TslNode;
  readonly asleep: boolean;
  /** Seconds the layer has stepped since its last reset. */
  readonly time: number;
  readonly steps: number;
  /** Step by the island time that has passed, and write the drawn field for the instant reached. */
  advance: (seconds: number) => void;
  stone: (x: number, z: number, radius: number, depth: number) => void;
  wake: (x0: number, z0: number, x1: number, z1: number, sigma: number, depth: number) => void;
  hump: (x: number, z: number, sigma: number, amplitude: number) => void;
  /** Everything to exact zero, asleep. */
  reset: () => void;
  /** (h, h(n-1)) of every cell, rows in cell order. */
  readback: () => Promise<{ h: Float32Array; prev: Float32Array }>;
  setDamping: (a: number) => void;
  dispose: () => void;
}

export function createRipples(renderer: WebGPURenderer, backend: 'webgpu' | 'webgl2', o: RippleOptions): Ripples {
  const W = o.nx * o.dx;
  const D = o.ny * o.dx;
  const [OX, OZ] = o.origin ?? [-W / 2, -D / 2];
  const scale = Math.max(1, Math.round(o.scale ?? CELL / o.dx));
  const nx = Math.ceil(o.nx / scale);
  const ny = Math.ceil(o.ny / scale);
  const dx = scale * o.dx;

  // ---- the cells' constants: (wet, extra damping a second, the routing weight, 0), from the solver's bed
  // averaged over the scale x scale cells each covers
  const lvl = Math.fround(o.level);
  const ss = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const cells = new Float32Array(4 * nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      let sum = 0;
      for (let q = 0; q < scale; q++) {
        for (let p = 0; p < scale; p++) sum += o.bed[Math.min(o.ny - 1, j * scale + q) * o.nx + Math.min(o.nx - 1, i * scale + p)];
      }
      const d = lvl - sum / (scale * scale);
      const edge = Math.min(i + 0.5, j + 0.5, nx - 0.5 - i, ny - 0.5 - j) * dx;
      const b = Math.max(0, (BORDER - edge) / BORDER);
      cells[4 * k] = d > 0 ? 1 : 0;
      cells[4 * k + 1] = SHALLOW_RATE * (1 - ss(SHALLOW[0], SHALLOW[1], d)) + BORDER_RATE * b * b;
      cells[4 * k + 2] = d > 0 ? ss(ROUTE[0], ROUTE[1], d) : 0;
    }
  }
  const cellTex = new DataTexture(cells, nx, ny, RGBAFormat, FloatType);
  cellTex.name = 'ripples cells';
  cellTex.minFilter = cellTex.magFilter = NearestFilter;
  cellTex.generateMipmaps = false;
  cellTex.needsUpdate = true;
  const C: TslNode = texture(cellTex);

  const state = (name: string): RenderTarget => {
    const t = new RenderTarget(nx, ny, { type: FloatType, format: RGFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    t.texture.name = name;
    return t;
  };
  const St = [state('ripples 0'), state('ripples 1')];
  let cur = 0;
  const S: TslNode = texture(St[0].texture);
  const drawTarget = new RenderTarget(nx, ny, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
  drawTarget.texture.name = 'ripples drawn';
  const packTarget = new RenderTarget(nx, ny, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
  packTarget.texture.name = 'ripples readback';

  const U = {
    keep: uniform(1 - (o.damping ?? DAMPING) * RIPPLE_DT),
    fade: uniform(1),
    dt: uniform(RIPPLE_DT),
    nu: uniform((NU / (dx * dx)) * RIPPLE_DT),
    gdt2: uniform((GRAVITY * RIPPLE_DT * RIPPLE_DT) / dx),
    f: uniform(0),
    awake: uniform(0),
    x0: uniform(OX + 0.5 * dx),
    z0: uniform(OZ + 0.5 * dx),
    dx: uniform(dx),
    // the source pass: mode 0 stone, 1 wake, 2 hump
    mode: uniform(0),
    sX: uniform(0),
    sZ: uniform(0),
    sInv: uniform(1),
    sAmp: uniform(0),
    kTx: uniform(1),
    kTz: uniform(0),
    kLen: uniform(0),
    kInvEnd: uniform(1),
  };
  const F = (x: number): TslNode => float(x);
  const cellOf = (): { ij: TslNode; at: (di: number, dj: number) => TslNode } => {
    const ij: TslNode = ivec2(screenCoordinate.xy).toVar();
    return {
      ij,
      at: (di, dj) => ivec2(di === 0 ? ij.x : ij.x.add(int(di)).clamp(int(0), int(nx - 1)), dj === 0 ? ij.y : ij.y.add(int(dj)).clamp(int(0), int(ny - 1))),
    };
  };

  // ---- the step (the head of this file)
  const stepNode = Fn(() => {
    const c = cellOf();
    const here: TslNode = S.load(c.ij).toVar();
    const h: TslNode = here.x;
    const v: TslNode = here.x.sub(here.y).toVar();
    // the four nearest, whole (for the motion's Laplacian), then the rest of the disc by heights alone
    const near = [S.load(c.at(1, 0)).toVar(), S.load(c.at(-1, 0)).toVar(), S.load(c.at(0, 1)).toVar(), S.load(c.at(0, -1)).toVar()];
    let conv: TslNode = F(0);
    let total = 0;
    for (const [i, j, w] of KERNEL) {
      const imgs = mirrors(i, j);
      let sum: TslNode;
      if (i === 1 && j === 0) sum = near[0].x.add(near[1].x).add(near[2].x).add(near[3].x);
      else {
        sum = F(0);
        for (const [a, b] of imgs) sum = sum.add(S.load(c.at(a, b)).x);
      }
      conv = conv.add(sum.mul(w));
      total += w * imgs.length;
    }
    // the centre's weight makes the sum zero
    conv = conv.sub(h.mul(total));
    let lap: TslNode = v.mul(-4);
    for (const n of near) lap = lap.add(n.x.sub(n.y));
    const cell: TslNode = C.load(c.ij).toVar();
    const keep: TslNode = U.keep.sub(cell.y.mul(U.dt));
    const kept: TslNode = cell.x.mul(U.fade);
    const next: TslNode = h.add(v.mul(keep)).add(lap.mul(U.nu)).sub(conv.mul(U.gdt2)).mul(kept);
    return vec4(next, h.mul(kept), 0, 0);
  });

  // ---- what the hand and the toys put in (the head of this file), weighted by the routing weight
  const end = (t: TslNode): TslNode => tanh(clamp(t.mul(U.kInvEnd), -8, 8));
  const sourceNode = Fn(() => {
    const c = cellOf();
    const here: TslNode = S.load(c.ij).toVar();
    const cell: TslNode = C.load(c.ij).toVar();
    const rx: TslNode = U.x0.add(float(c.ij.x).mul(U.dx)).sub(U.sX).toVar();
    const rz: TslNode = U.z0.add(float(c.ij.y).mul(U.dx)).sub(U.sZ).toVar();
    // stone and hump: by the distance from the point
    const q: TslNode = rx.mul(rx).add(rz.mul(rz)).mul(U.sInv).toVar();
    const bell: TslNode = exp(q.negate()).toVar();
    const stone: TslNode = U.sAmp.mul(F(1).sub(q)).mul(bell).negate();
    const hump: TslNode = U.sAmp.mul(bell);
    // the wake: along the piece and across it (in sigmas, as the solver's wake pass)
    const t: TslNode = rx.mul(U.kTx).add(rz.mul(U.kTz)).toVar();
    const s2: TslNode = rz.mul(U.kTx).sub(rx.mul(U.kTz)).toVar();
    const qs: TslNode = s2.mul(s2).mul(U.sInv).toVar();
    const along: TslNode = end(t).sub(end(t.sub(U.kLen))).mul(0.5);
    const wake: TslNode = U.sAmp.mul(along).mul(F(1).sub(qs.mul(2))).mul(exp(qs.negate())).negate();
    const s: TslNode = select(U.mode.lessThan(0.5), stone, select(U.mode.lessThan(1.5), wake, hump)).mul(cell.z).toVar();
    return vec4(here.x.add(s), here.y.add(s), 0, 0);
  });

  // ---- the drawn field: (h, dh/dx, dh/dz) at the drawn instant
  const drawNode = Fn(() => {
    const c = cellOf();
    const at = (di: number, dj: number): TslNode => {
      const p: TslNode = S.load(c.at(di, dj));
      return p.x.add(p.x.sub(p.y).mul(U.f));
    };
    const h: TslNode = at(0, 0);
    const sx: TslNode = at(1, 0).sub(at(-1, 0)).div(2 * dx);
    const sz: TslNode = at(0, 1).sub(at(0, -1)).div(2 * dx);
    return vec4(h, sx, sz, 0);
  });
  const packNode = Fn(() => {
    const c = cellOf();
    const p: TslNode = S.load(c.ij);
    return vec4(p.x, p.y, 0, 0);
  });
  const zeroNode = Fn(() => vec4(0, 0, 0, 0));

  const materials: NodeMaterial[] = [];
  const quad = (name: string, node: TslNode): QuadMesh => {
    const m = new NodeMaterial();
    materials.push(m);
    m.name = name;
    m.fragmentNode = node;
    m.blending = NoBlending;
    m.depthTest = false;
    m.depthWrite = false;
    m.toneMapped = false;
    return new QuadMesh(m);
  };
  const qStep = quad('ripples step pass', stepNode());
  const qSource = quad('ripples source pass', sourceNode());
  const qDraw = quad('ripples drawn pass', drawNode());
  const qPack = quad('ripples readback pass', packNode());
  const qZero = quad('ripples zero pass', zeroNode());

  const into = (t: RenderTarget, q: QuadMesh): void => {
    renderer.setRenderTarget(t);
    q.render(renderer);
  };
  const flip = (): void => {
    cur = 1 - cur;
    S.value = St[cur].texture;
  };

  let time = 0;
  let steps = 0;
  let acc = 0;
  let asleep = true;
  let lastIn = -Infinity;
  let dirty = false;
  let base = o.damping ?? DAMPING;
  // the wake's chain: metres to the next splash along the path, the next one's sign, and a fixed sequence for
  // the jitter (mulberry32), so a stroke's splashes are the same every run
  const wakeMode = o.wake ?? 'chain';
  let chainNext = 0;
  let chainSign = -1;
  let seed = 0x5eed7a11;
  const rnd = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };

  const clear = (): void => {
    const was = renderer.getRenderTarget();
    into(St[0], qZero);
    into(St[1], qZero);
    into(drawTarget, qZero);
    renderer.setRenderTarget(was);
    cur = 0;
    S.value = St[0].texture;
    acc = 0;
    asleep = true;
    dirty = false;
    U.awake.value = 0;
  };
  clear();

  const wakeUp = (): void => {
    lastIn = time;
    if (asleep) {
      asleep = false;
      acc = 0;
      U.awake.value = 1;
    }
    dirty = true;
  };
  const source = (mode: number): void => {
    wakeUp();
    U.mode.value = mode;
    const was = renderer.getRenderTarget();
    into(St[1 - cur], qSource);
    flip();
    renderer.setRenderTarget(was);
  };

  const advance = (seconds: number): void => {
    if (asleep || !(seconds >= 0)) return;
    acc += seconds;
    let n = Math.floor(acc / RIPPLE_DT + 1e-9);
    if (n > MAX_STEPS) {
      n = MAX_STEPS;
      acc = 0;
    } else acc -= n * RIPPLE_DT;
    if (acc < 0) acc = 0;
    const was = renderer.getRenderTarget();
    const since = Math.max(0, Math.min(1, (time - lastIn - (SLEEP - WIND_DOWN)) / WIND_DOWN));
    U.keep.value = 1 - base * RIPPLE_DT;
    U.fade.value = 1 - WIND_RATE * since * since * (3 - 2 * since) * RIPPLE_DT;
    for (let k = 0; k < n; k++) {
      into(St[1 - cur], qStep);
      flip();
      time += RIPPLE_DT;
      steps++;
    }
    if (time - lastIn > SLEEP) {
      renderer.setRenderTarget(was);
      clear();
      return;
    }
    if (n > 0 || dirty) {
      U.f.value = Math.min(1, acc / RIPPLE_DT);
      into(drawTarget, qDraw);
      dirty = false;
    }
    renderer.setRenderTarget(was);
  };

  const drawnVertex: TslNode = texture(drawTarget.texture);
  const drawnPixel: TslNode = texture(drawTarget.texture);
  // the layer covers nx dx by ny dx from the slab's -x, -z corner (a little past the far edges when the solver's
  // cells do not divide by the scale)
  const uOf = (x: TslNode): TslNode => x.sub(OX).div(nx * dx);
  const vOf = (z: TslNode): TslNode => z.sub(OZ).div(ny * dx);
  const at = (xz: TslNode): TslNode => drawnPixel.sample(vec2(uOf(xz.x), vOf(xz.y))).level(0);
  const atCell = (i: TslNode, j: TslNode): TslNode =>
    drawnVertex.sample(vec2(uOf(float(i).add(0.5).mul(o.dx).add(OX)), vOf(float(j).add(0.5).mul(o.dx).add(OZ)))).level(0);

  const read = async (): Promise<{ h: Float32Array; prev: Float32Array }> => {
    const was = renderer.getRenderTarget();
    into(packTarget, qPack);
    renderer.setRenderTarget(was);
    const raw = (await renderer.readRenderTargetPixelsAsync(packTarget, 0, 0, nx, ny)) as unknown as Float32Array;
    if (!(raw instanceof Float32Array)) throw new Error('ripples: the readback was not float32');
    // the row pitch as in solver.ts's read
    const tight = 4 * nx;
    const padded = (Math.ceil((nx * 16) / 256) * 256) / 4;
    const stride = backend === 'webgl2' || raw.length < padded * (ny - 1) + tight ? tight : padded;
    const h = new Float32Array(nx * ny);
    const prev = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      const src = (backend === 'webgl2' ? ny - 1 - j : j) * stride;
      for (let i = 0; i < nx; i++) {
        h[j * nx + i] = raw[src + 4 * i];
        prev[j * nx + i] = raw[src + 4 * i + 1];
      }
    }
    return { h, prev };
  };

  return {
    nx,
    ny,
    dx,
    scale,
    awake: U.awake,
    at,
    atCell,
    get asleep() {
      return asleep;
    },
    get time() {
      return time;
    },
    get steps() {
      return steps;
    },
    advance,
    stone: (x, z, radius, depth) => {
      const sigma = Math.max(radius, 1e-3) / Math.SQRT2;
      U.sX.value = x;
      U.sZ.value = z;
      U.sInv.value = 1 / (2 * sigma * sigma);
      U.sAmp.value = depth;
      source(0);
    },
    wake: (x0, z0, x1, z1, sigma, depth) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      if (!(len > 1e-6) || !(sigma > 0) || depth === 0) return;
      if (wakeMode === 'line') {
        U.sX.value = x0;
        U.sZ.value = z0;
        U.kTx.value = (x1 - x0) / len;
        U.kTz.value = (z1 - z0) / len;
        U.kLen.value = len;
        U.sInv.value = 1 / (2 * sigma * sigma);
        U.kInvEnd.value = 1 / (0.8 * sigma);
        U.sAmp.value = depth;
        source(1);
        return;
      }
      // the chain (the head of this file): splashes every CHAIN_GAP sigmas along the path, carried from piece to
      // piece, dip and hump in turn
      const tx = (x1 - x0) / len;
      const tz = (z1 - z0) / len;
      const radius = Math.max(CHAIN_RADIUS * sigma, CHAIN_MIN_CELLS * dx);
      const gap = Math.max(CHAIN_GAP * sigma, 1.5 * radius);
      const j = (w: number): number => 1 + w * (2 * rnd() - 1);
      let s = chainNext;
      for (let n = 0; s <= len; n++) {
        if (n >= CHAIN_MAX) {
          s = len;
          break;
        }
        const off = CHAIN_SIDE * sigma * (2 * rnd() - 1);
        const r = radius * j(CHAIN_JITTER[1]);
        U.sX.value = x0 + tx * s - tz * off;
        U.sZ.value = z0 + tz * s + tx * off;
        U.sInv.value = 1 / (r * r);
        U.sAmp.value = chainSign * CHAIN_DEPTH * depth * j(CHAIN_JITTER[2]);
        source(0);
        chainSign = -chainSign;
        s += gap * j(CHAIN_JITTER[0]);
      }
      chainNext = s - len;
    },
    hump: (x, z, sigma, amplitude) => {
      U.sX.value = x;
      U.sZ.value = z;
      U.sInv.value = 1 / (2 * Math.max(sigma, 1e-3) ** 2);
      U.sAmp.value = amplitude;
      source(2);
    },
    reset: () => {
      clear();
      chainNext = 0;
      chainSign = -1;
      seed = 0x5eed7a11;
      time = 0;
      steps = 0;
      lastIn = -Infinity;
    },
    readback: read,
    setDamping: (a) => {
      base = a;
    },
    dispose: () => {
      for (const t of [...St, drawTarget, packTarget]) t.dispose();
      cellTex.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
