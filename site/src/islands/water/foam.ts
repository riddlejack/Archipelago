// The foam field and the wetness memory (step 3c): one more fragment pass beside the solver's two, over a
// float32 texture of the solver's own cells, ping-ponged. It reads the solver's textures and writes only its
// own: nothing here reaches the solver, so the sea is the same sea with or without it.
//
// A cell holds (foam, wet, ox, oz):
//   foam   how much white water lies on the cell, 0 to FOAM_MAX. The surface (surface.ts) makes a solid sheet of
//          it above about 0.8, lace between, threads under 0.3.
//   wet    the wetness memory: it climbs to 1 in 0.4 s while water covers the cell and falls away over `drying`
//          seconds after the water has gone. Never carried by the flow: it belongs to the ground.
//   ox, oz metres: where the water now over this cell came from, less where it is (material coordinates, as an
//          offset). The lace is drawn at (x + ox, z + oz), so the pattern rides the water, turns behind a stack
//          and stretches along the shore without a crossfade, and stands still when the water does. It relaxes
//          to zero over `REST` seconds, and faster where the pattern is strained (STRAIN), so that a shear draws
//          the lace out into streaks but never winds it up like marbled paper.
//
// A step of `dt` seconds (index.ts gives it the solver's steps a frame took, as one):
//   carried   foam and offset are read where the water was a step ago (semi-Lagrangian: back along the cell's
//             own velocity, between the four cells there; a cell that has never been wet, a stack or the cliff,
//             carries no weight, so nothing leaks into a wall or out of one)
//   born      where the solver's breaking measure is high in the cell or beside it (smoothstep(0.12, 0.4, brk),
//             taken over the cell's eight neighbours with less weight: a front is two or three cells wide);
//             at a wall (a dry neighbour whose ground stands over the water): where fast water runs along it,
//             and where water strikes it face-on (what comes in through the cell's far face, since the wall's
//             own face passes nothing);
//             and at the swash's edge: water a few centimetres deep that is moving, and most of all the cells
//             at its front (a dry neighbour that is beach, and the cell's velocity toward it)
//             and where the hand breaks the surface in open water: where the ripple layer (ripples.ts) is
//             steeper than RIPPLE_STEEP (a stone's dip, the trough under a fast pass), modestly
//             RISE (look.foaming.rise, off unless an island sets it): the front's and the wall's foam are born by
//             the metre the water rises in the cell (the solver's discharges in, over the cell's area), `rise` a
//             metre, in place of the rates a second: once a wave, by its height. The rates suit a beach, where a
//             bore passes a cell in a second; against a cliff the reflected swell stands on the ledge and held
//             them on for most of every wave (Sand to sea's foot: impact 1.5 a second on 57% of wet samples,
//             the front 0.6 on 25%, a white sheet whatever the life; October 13, r8-wallfoam)
//   dies      at exp(-dt / life): `life` seconds in the surf, fewer over deep water, and in a second or two on
//             the film of a few centimetres while it runs back down the sand; a film that has stopped (the top
//             of a swash's run) keeps its foam as the sand does
//   stranded  a cell the water has left altogether keeps what foam it had where it lies, for `STRAND` seconds,
//             and its offsets as they stood: the surface draws it on the sand (the line a swash leaves)
// With no forcing and a still sea every source is exactly 0 and the field stays exactly 0.
//
// Credits. The scheme of this pass (sources from a bore, an impact and an advancing edge; semi-Lagrangian
// transport of foam; material coordinates carried by the same velocity and slowly restored; a wetness memory
// that outlasts the water) follows src/simulation.js `transport` of Saltreach (iamtechartist/coastal-simulation,
// MIT, copyright (c) 2026 Techartist). The sources here are the solver's own breaking measure and walls.
// The lace's noise texture (laceTexture) is this file's; how the lace is cut from it is in surface.ts.
import {
  DataTexture,
  FloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  NoBlending,
  NoColorSpace,
  NodeMaterial,
  QuadMesh,
  RGBAFormat,
  RenderTarget,
  RepeatWrapping,
  UnsignedByteType,
  type WebGPURenderer,
} from 'three/webgpu';
import { Fn, If, clamp, float, floor, int, ivec2, length, max, min, mix, screenCoordinate, select, sin, smoothstep, texture, uniform, vec2, vec4 } from 'three/tsl';
import type { TslNode, WaterLook } from '../types';
import { warmDraw } from '../warm-pipelines';
import type { Ripples } from './ripples';
import type { WindSea } from './windsea';
import { BREAK_FLOOR, type Solver } from './solver';
import { GRAVITY } from './reference';

/** The most foam a cell holds: a little over 1, so that a fresh sheet stays whole for a moment. */
export const FOAM_MAX = 1.3;
/** A cell is under water when it holds more than this, metres. */
const H_WET = 2e-3;
/** Seconds over which the material coordinates relax to rest where the pattern is little strained. */
const REST = 6;
/** Strain (the offset's change a metre) the pattern may hold freely, and how hard more than that is let go
 *  (a second, for each unit of excess squared): a shear of 1 a second settles at a strain of about 0.6. */
const STRAIN: [number, number] = [0.3, 10];
/** Seconds foam lasts on sand the water has left, and on a film that has stopped running. */
const STRAND = 4.5;
/** Water thinner than the first of these is a film draining off the sand; by the second it is the sea. Metres. */
const FILM: [number, number] = [0.03, 0.1];
/** The breaking measure a front foams between. The measure is about a bore's height over twice the depth: the
 *  reference's header gives 0.06 to 0.25, which in a metre of water is every ripple; these keep it to bores. */
const BREAK: [number, number] = [0.12, 0.4];
/** Seconds foam lasts on that film while it runs (the backwash), and the speeds between which a film counts
 *  as stopped (foam lies on it as on the sand) and as running, m/s. */
const FILM_LIFE = 1.5;
/** Seconds the milky cloud under foam lasts over deep water outside the surf: a whitecap's bubble plume, whose
 *  larger bubbles rise out in a few seconds (stage B of Monahan's whitecaps decays over about that). */
const FILM_OPEN = 4;
const FILM_RUN: [number, number] = [0.12, 0.55];
/** Ground that stands less than this over the water beside it is a beach the water can run up; more than the
 *  pair below is a wall. Metres. */
const BEACH = 0.22;
const WALL: [number, number] = [0.25, 0.6];
/** ROLLER: the rate at which a face lifts the water, as a share of its depth a second, between which foam starts to
 *  ride it and rides it at `foaming.roller` of its speed (a bore's front in the surf lifts it by about 1 a second;
 *  the open swell's faces by under 0.1). */
const ROLL: [number, number] = [0.15, 0.6];
/** The ripple layer's slope between which the hand's foam is born (none under the first), and how much at most a second. */
const RIPPLE_STEEP: [number, number] = [0.3, 0.8];
const RIPPLE_FOAM = 1;
/** WARP: the waves its displacement is summed from, and how fast they drift, m/s. */
const WARP_WAVES = 8;
const WARP_DRIFT = 0.5;
/** The lace's noise: texels a side. */
export const LACE = 256;

/** The foam's numbers with their defaults (types.ts, WaterLook.foaming). */
export function foamingOf(l: WaterLook | undefined) {
  const f = l?.foaming;
  return {
    life: f?.life ?? ([6, 3] as [number, number]),
    breaking: f?.breaking ?? 3,
    impact: f?.impact ?? 2.5,
    swash: f?.swash ?? 0.9,
    drying: f?.drying ?? 45,
    dissipation: f?.dissipation ?? 3,
    roller: f?.roller ?? 0.9,
    // (undefined unless the island sets it: JSON leaves it out, so the warm start's fingerprint is as it was)
    rise: f?.rise,
    warp: f?.warp ? { metres: f.warp.metres, size: f.warp.size ?? 25 } : null,
    film: {
      life: f?.film?.life ?? 25,
      fill: f?.film?.fill ?? 0.4,
      stir: f?.film?.stir ?? 0.4,
      sand: f?.film?.sand ?? 0.06,
      spread: f?.film?.spread ?? 3,
      cloud: f?.film?.cloud ?? 0.6,
    },
  };
}

export interface Foam {
  /** (foam, wet, ox, oz) now, as a texture node that follows the ping-pong: `.load(ivec2(i, j))`. */
  readonly T: TslNode;
  /** The milky film now (FILM, above): (film, wet, loss, 0) a cell, as a texture node that follows its ping-pong. */
  readonly M: TslNode;
  /** The field at a world (x, z) node, between the four cell centres round it. */
  at: (xz: TslNode) => TslNode;
  /** One step of `dt` seconds from the solver's textures as they stand. */
  step: (dt: number) => void;
  /** No foam, the wetness of the water as it stands, the offsets at rest. */
  reset: () => void;
  /** Four floats a cell, rows in cell order. */
  readback: () => Promise<Float32Array>;
  /** The film's four floats a cell, the same way. */
  readbackFilm: () => Promise<Float32Array>;
  /** The warm start (warm.ts): the field and the film laid from rows in cell order (readback's layout), and WARP's
   *  clock set to the sea's (`time`, seconds), so the surf's sources are read where they were at the bake. */
  restore: (P: Float32Array, M: Float32Array, time?: number) => void;
  /** Ask for the pipelines of the passes the foam's step draws, ahead and without drawing them (warm-pipelines.ts: the
   *  reveal's compile, so the sea's first step before the first frame makes none on the page's thread). */
  warm: () => void;
  dispose: () => void;
}

/** Lab only (?foamrise=rise[,surfLife]): RISE (0 for the rates) and the surf's life over the look's, kept out of the
 *  warm start's fingerprint so the baked sea is laid and only the foam differs, settling in a few of its lives. */
export interface FoamLab { rise?: number; surfLife?: number }

export function createFoam(renderer: WebGPURenderer, backend: 'webgpu' | 'webgl2', solver: Solver, look: WaterLook | undefined, ripples: Ripples | null = null, windsea: WindSea | null = null, lab: FoamLab | null = null): Foam {
  const { nx, ny, dx } = solver;
  const p = foamingOf(look);
  if (lab?.rise !== undefined) p.rise = lab.rise > 0 ? lab.rise : undefined;
  if (lab?.surfLife !== undefined && lab.surfLife > 0) p.life = [lab.surfLife, p.life[1]];
  const target = (name: string): RenderTarget => {
    const t = new RenderTarget(nx, ny, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    t.texture.name = name;
    return t;
  };
  const Pt = [target('water foam 0'), target('water foam 1')];
  const Mt = [target('water film 0'), target('water film 1')];
  let cur = 0;
  let curM = 0;
  const P: TslNode = texture(Pt[0].texture);
  const M: TslNode = texture(Mt[0].texture);
  const { H, V, B } = solver;
  const F = (x: number): TslNode => float(x);
  const [e0, e1] = solver.gate;

  /**
   * The surf at a cell (DISSIPATION, above): `zone`, how far the cell is inside the surf zone (its last waves'
   * crests against the still depth, as the gate reads them, from half its first number); `loss`, the bore's
   * dissipation there now, per second: th (r / h) q^2, where th is the gate (the scheme turns that share of the
   * wave into a bore that loses energy), r / h the rate at which the front lifts the cell over its depth (from
   * the breaking measure: brk c / dx), and q = min(env / (e1 h0), 1) the bore's height against the height at
   * which the gate has the wave all bore (a bore of height H loses rho g c H^3 / 4h a metre of front, so a
   * passage leaves about (H / H_sat)^3 of the foam a saturated bore leaves).
   * Where the solver's breaking memory holds a front (solver.ts, reference.ts THE BREAKING MEMORY: T_h's .w on a sea),
   * the front is a broken bore whatever its crests: th, q and the zone are at least the memory, so a bore that broke
   * on a bar foams along its front all the way in, and its roller carries the foam with the front.
   */
  const surfOf = (hC: TslNode, zbC: TslNode, envC: TslNode, brkC: TslNode, cell: TslNode, memC: TslNode | null): { zone: TslNode; loss: TslNode; rise: TslNode } => {
    // (a river's still depth is under its still surface, not the level: solver.ts, the river)
    const h0: TslNode = (solver.R ? solver.stillAt(cell) : F(solver.level)).sub(zbC).toVar();
    const ratio: TslNode = envC.div(max(h0, 0.05)).toVar();
    const shallow = h0.lessThan(0.05);
    let th: TslNode = select(shallow, F(1), smoothstep(e0, e1, ratio));
    let zoneOf: TslNode = select(shallow, F(1), smoothstep(e0 * 0.5, e1, ratio));
    let q: TslNode = min(ratio.div(e1), 1);
    if (memC) {
      th = max(th, memC);
      zoneOf = max(zoneOf, memC);
      q = max(q, memC);
    }
    const zone: TslNode = zoneOf.toVar();
    const rise: TslNode = brkC.mul(max(hC, BREAK_FLOOR).mul(GRAVITY).sqrt()).div(dx).toVar();
    return { zone, loss: th.mul(q).mul(q).mul(rise).toVar(), rise };
  };

  const U = {
    dt: uniform(1 / 120),
    dtdx: uniform(1 / 120 / dx),
    keepSurf: uniform(1),
    keepDeep: uniform(1),
    keepStrand: uniform(1),
    keepFilm: uniform(1),
    keepWet: uniform(1),
    keepRest: uniform(1),
    keepMilk: uniform(1),
    keepMilkOpen: uniform(1),
    spread: uniform(0),
    time: uniform(0),
  };

  /**
   * WARP (look.foaming.warp; off unless an island asks): where the surf's sources are read. The solver's breaking
   * stretches end where the bed and the swell put them, wave after wave, and the white water rides the flow straight
   * in with the swell; so a stretch's ends sweep ruled lines along the swell's travel and its front a ruled line
   * along the crest, and the foam lies in blocks. Real broken water's edges are ragged and curve. With a warp the
   * sources `born` reads (the breaking front, the bore's dissipation, the breaking memory: the surf, not the walls'
   * or the swash's foam, which are read where they are) are read `metres` off (rms), along the displacement of
   * WARP_WAVES waves of no divergence (nothing gathers or empties) at fixed random headings, wavelengths from half
   * `size` to twice it, drifting at WARP_DRIFT so the pattern changes from one set to the next. The foam alone sees
   * it; the solver does not. (The surf's zone and rise are read through it too, so the roller and the foam's life
   * follow the warped front: on Australia with those read where they are, its edges ran straighter, 0.109 against
   * 0.093 on straight runs along the axes, australia/water.ts.)
   */
  const warp = (() => {
    const e = p.warp;
    if (!e || !(e.metres > 0)) return null;
    let seed = 20261009;
    const rnd = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const amp = e.metres * Math.sqrt(2 / WARP_WAVES);
    const waves = Array.from({ length: WARP_WAVES }, (_, n) => {
      const lambda = e.size * Math.pow(4, (n + rnd()) / WARP_WAVES) * 0.5;
      const th = rnd() * 2 * Math.PI;
      const k = (2 * Math.PI) / lambda;
      return { kx: k * Math.cos(th), kz: k * Math.sin(th), w: k * WARP_DRIFT, ph: rnd() * 2 * Math.PI, ox: amp * Math.sin(th), oz: -amp * Math.cos(th) };
    });
    /** The displacement at world (x, z), metres. */
    return (x: TslNode, z: TslNode): TslNode => {
      let v: TslNode = vec2(0, 0);
      for (const q of waves) v = v.add(vec2(q.ox, q.oz).mul(sin(x.mul(q.kx).add(z.mul(q.kz)).sub(U.time.mul(q.w)).add(q.ph))));
      return v;
    };
  })();

  const transport = Fn(() => {
    const ij: TslNode = ivec2(screenCoordinate.xy).toVar();
    const i = ij.x;
    const j = ij.y;
    const at = (di: number, dj: number): TslNode => ivec2(i.add(int(di)).clamp(int(0), int(nx - 1)), j.add(int(dj)).clamp(int(0), int(ny - 1)));
    // the cell and its eight neighbours: the surface, the bed, the breaking measure
    const eta: TslNode[] = [];
    const zb: TslNode[] = [];
    const brk: TslNode[] = [];
    let envC: TslNode = F(0);
    let memC: TslNode | null = null;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const Hk: TslNode = H.load(at(di, dj)).toVar();
        eta.push(Hk.x);
        brk.push(Hk.z);
        if (di === 0 && dj === 0) {
          envC = Hk.y;
          if (solver.hold > 0) memC = Hk.w;
        }
        zb.push(B.load(at(di, dj)).r.toVar());
      }
    }
    const hC: TslNode = eta[4].sub(zb[4]).toVar();
    // where the cell's surf's sources are read (WARP; the cell itself without one)
    let src = { eta, zb, brk, envC, memC, ij: ij as TslNode };
    if (warp) {
      const xW: TslNode = float(i).add(0.5).mul(dx).add(solver.origin[0]);
      const zW: TslNode = float(j).add(0.5).mul(dx).add(solver.origin[1]);
      const off: TslNode = warp(xW, zW).div(dx).toVar();
      const w: TslNode = ivec2(int(clamp(floor(float(i).add(off.x).add(0.5)), 0, nx - 1)), int(clamp(floor(float(j).add(off.y).add(0.5)), 0, ny - 1))).toVar();
      const atW = (di: number, dj: number): TslNode => ivec2(w.x.add(int(di)).clamp(int(0), int(nx - 1)), w.y.add(int(dj)).clamp(int(0), int(ny - 1)));
      src = { eta: [], zb: [], brk: [], envC: F(0), memC: null, ij: w };
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const Hk: TslNode = H.load(atW(di, dj)).toVar();
          src.eta.push(Hk.x);
          src.brk.push(Hk.z);
          if (di === 0 && dj === 0) {
            src.envC = Hk.y;
            if (solver.hold > 0) src.memC = Hk.w;
          }
          src.zb.push(B.load(atW(di, dj)).r.toVar());
        }
      }
    }
    const surf = surfOf(src.eta[4].sub(src.zb[4]).toVar(), src.zb[4], src.envC, src.brk[4], src.ij, src.memC);
    const own: TslNode = P.load(ij).toVar();
    // (a drained cell's pattern belongs to the sand now: it stays where it lies)
    const out: TslNode = vec4(own.x.mul(U.keepStrand), own.y.mul(U.keepWet), own.zw).toVar();

    If(hC.greaterThan(H_WET), () => {
      // the cell's own velocity: the mean of its two faces each way (no flow through the slab's edge)
      const Vc: TslNode = V.load(ij).toVar();
      const uW: TslNode = select(i.greaterThan(int(0)), V.load(at(-1, 0)).x, F(0));
      const vN: TslNode = select(j.greaterThan(int(0)), V.load(at(0, -1)).y, F(0));
      const vel: TslNode = vec2(Vc.x.add(uW), Vc.y.add(vN)).mul(0.5).toVar();
      const speed: TslNode = length(vel).toVar();
      // ROLLER: on the rising face of a wave in the surf zone, white water rides the face toward where it is going
      // at the long wave's speed, sqrt(g h), not at the water's own (a few tenths of that): the share of it that
      // does goes from none where the face lifts the water by ROLL[0] of its depth a second to `roller` by ROLL[1].
      // A foam particle on a face that carries it at a share R of the face's speed is moved on by about R / (1 - R)
      // of the face's width as the face passes, so bores carry their foam in across the trough, where the gate has
      // shut and nothing new is born, and leave it on the inner bank and the beach.
      const lvl = (n: number): TslNode => select(eta[n].sub(zb[n]).greaterThan(H_WET), eta[n], eta[4]);
      const grad: TslNode = vec2(lvl(5).sub(lvl(3)), lvl(7).sub(lvl(1))).div(2 * dx).toVar();
      const steep: TslNode = length(grad).toVar();
      const roll: TslNode = smoothstep(ROLL[0], ROLL[1], surf.rise).mul(surf.zone).mul(smoothstep(1e-3, 1e-2, steep)).mul(p.roller);
      const faceVel: TslNode = grad.negate().div(max(steep, 1e-6)).mul(max(hC, BREAK_FLOOR).mul(GRAVITY).sqrt());
      // and over deep water outside the surf, the wind's drift (windsea.ts DRIFT): a whitecap's lane is carried on
      // downwind as it fades, and its lace drawn out along the wind
      const open: TslNode = smoothstep(1.5, 5, hC).mul(F(1).sub(surf.zone)).toVar();
      const drift: TslNode = windsea ? vec2(windsea.drift[0], windsea.drift[1]).mul(open) : vec2(0, 0);
      const carry: TslNode = mix(vel, faceVel, roll).add(drift).toVar();

      // ---- carried: where this water was a step ago (never more than two cells off)
      const px: TslNode = clamp(float(i).sub(clamp(carry.x.mul(U.dtdx), -2, 2)), 0, nx - 1).toVar();
      const pz: TslNode = clamp(float(j).sub(clamp(carry.y.mul(U.dtdx), -2, 2)), 0, ny - 1).toVar();
      const i0: TslNode = clamp(floor(px), 0, nx - 2).toVar();
      const j0: TslNode = clamp(floor(pz), 0, ny - 2).toVar();
      const fx: TslNode = px.sub(i0).toVar();
      const fz: TslNode = pz.sub(j0).toVar();
      const a: TslNode = ivec2(int(i0), int(j0)).toVar();
      const P00: TslNode = P.load(a).toVar();
      const P10: TslNode = P.load(a.add(ivec2(1, 0))).toVar();
      const P01: TslNode = P.load(a.add(ivec2(0, 1))).toVar();
      const P11: TslNode = P.load(a.add(ivec2(1, 1))).toVar();
      // ground that has never been wet carries nothing
      const known = (q: TslNode): TslNode => select(q.y.greaterThan(1e-4), F(1), F(0));
      const w00: TslNode = F(1).sub(fx).mul(F(1).sub(fz)).mul(known(P00)).toVar();
      const w10: TslNode = fx.mul(F(1).sub(fz)).mul(known(P10)).toVar();
      const w01: TslNode = F(1).sub(fx).mul(fz).mul(known(P01)).toVar();
      const w11: TslNode = fx.mul(fz).mul(known(P11)).toVar();
      const ws: TslNode = w00.add(w10).add(w01).add(w11).toVar();
      const carried: TslNode = P00.mul(w00).add(P10.mul(w10)).add(P01.mul(w01)).add(P11.mul(w11)).div(max(ws, 1e-6)).toVar();
      const moved: TslNode = vec2(px.sub(float(i)), pz.sub(float(j))).mul(dx);
      // how strained the pattern is here: the offset's change across the four cells (where all four are known)
      const ddx: TslNode = P10.zw.sub(P00.zw).add(P11.zw.sub(P01.zw)).div(2 * dx);
      const ddz: TslNode = P01.zw.sub(P00.zw).add(P11.zw.sub(P10.zw)).div(2 * dx);
      const allKnown: TslNode = known(P00).mul(known(P10)).mul(known(P01)).mul(known(P11));
      const excess: TslNode = max(length(vec4(ddx, ddz)).sub(STRAIN[0]), 0).mul(allKnown).toVar();
      const slack: TslNode = U.keepRest.div(excess.mul(excess).mul(STRAIN[1]).mul(U.dt).add(1));

      // ---- born
      // a breaking front, with its neighbours' (edges 0.75, corners 0.5)
      const share = [0.5, 0.75, 0.5, 0.75, 1, 0.75, 0.5, 0.75, 0.5];
      let bore: TslNode = F(0);
      for (let k = 0; k < 9; k++) {
        const wetK = select(src.eta[k].sub(src.zb[k]).greaterThan(H_WET), F(share[k]), F(0));
        bore = max(bore, smoothstep(BREAK[0], BREAK[1], src.brk[k]).mul(wetK));
      }
      // a dry neighbour is a wall where its ground stands over this water, and a beach where it hardly does.
      // Water struck against a wall: what comes in through the cell's opposite face (the wall's own face
      // passes nothing, so the cell's own speed is only what runs along it). Water running up a beach: the
      // cell's velocity toward the dry sand.
      const into = [Vc.y.negate(), Vc.x.negate(), uW, vN]; // toward the wall at north, west, east, south: in through the far face
      const toward = [vel.y.negate(), vel.x.negate(), vel.x, vel.y];
      let wall: TslNode = F(0);
      let strike: TslNode = F(0);
      let advance: TslNode = F(0);
      [1, 3, 5, 7].forEach((k, n) => {
        const dry = eta[k].sub(zb[k]).lessThanEqual(H_WET);
        const over: TslNode = zb[k].sub(eta[4]);
        const isWall: TslNode = select(dry, smoothstep(WALL[0], WALL[1], over), F(0)).toVar();
        wall = max(wall, isWall);
        strike = max(strike, isWall.mul(smoothstep(0.12, 0.8, into[n])));
        advance = max(advance, select(dry, F(1).sub(smoothstep(BEACH * 0.5, BEACH, over)), F(0)).mul(smoothstep(0.08, 0.5, toward[n])));
      });
      const wallV: TslNode = wall.toVar();
      const impact: TslNode = max(wallV.mul(smoothstep(0.25, 1.1, speed)), strike.mul(1.6));
      // the swash's edge: a few centimetres of water on the move, and most of all the cells at its front
      const front: TslNode = smoothstep(0.01, 0.04, hC).mul(F(1).sub(smoothstep(0.15, 0.5, hC)));
      const edge: TslNode = front.mul(smoothstep(0.2, 1.0, speed)).mul(F(1).sub(wallV)).add(advance.mul(5));
      // (the breaking measure is a rate over the depth, and runs away in a film: a front needs water to break in)
      // the surf's own dissipation: every bore's front where the gate has it breaking, in proportion to the energy
      // it loses there (DISSIPATION, above), so the whole surf zone whitens, not only the steepest crests
      let born: TslNode;
      if (p.rise !== undefined && p.rise > 0) {
        // RISE: where a front breaks (the bore's measure, as above) or the water strikes a wall, foam is born as the
        // water there rises, `rise` a metre of it: once a wave, by its height, however long the water stands high
        // (the solver's own continuity: the discharges into the cell over its area, so it is exactly the level's rise)
        const qW: TslNode = select(i.greaterThan(int(0)), V.load(at(-1, 0)).z, F(0));
        const qN: TslNode = select(j.greaterThan(int(0)), V.load(at(0, -1)).w, F(0));
        const lift: TslNode = max(qW.sub(Vc.z).add(qN.sub(Vc.w)).div(dx), 0);
        born = max(bore.mul(smoothstep(FILM[0], FILM[1], hC)), wallV).mul(lift).mul(p.rise).add(edge.mul(p.swash));
      } else {
        born = bore.mul(p.breaking).add(surf.loss.mul(p.dissipation)).mul(smoothstep(FILM[0], FILM[1], hC)).add(impact.mul(p.impact)).add(edge.mul(p.swash));
      }
      // the hand, where it breaks the surface in open water (exactly nothing while the ripples sleep)
      if (ripples) born = born.add(smoothstep(RIPPLE_STEEP[0], RIPPLE_STEEP[1], ripples.atCell(ij.x, ij.y).yz.length()).mul(RIPPLE_FOAM));
      // whitecaps where the wind sea's crests would fold over (windsea.ts; none in a light wind, none while unforced)
      if (windsea) born = born.add(windsea.whitecap(ij.x, ij.y));

      // ---- dies: slowly in the surf, sooner over deep water, and at once on the film the swash leaves on the
      // sand as it drains (the sand drinks it)
      // (a film that has stopped, the top of a swash's run, keeps its foam as the sand does: the line it leaves)
      const film: TslNode = mix(U.keepStrand, U.keepFilm, smoothstep(FILM_RUN[0], FILM_RUN[1], speed));
      // (deep water by the depth there, and only outside the surf zone: the lookout's surf breaks in 3 to 6 m)
      const keep: TslNode = mix(film, mix(U.keepSurf, U.keepDeep, smoothstep(1.5, 5, hC).mul(F(1).sub(surf.zone))), smoothstep(FILM[0] * 0.5, FILM[1], hC));
      out.assign(
        vec4(
          clamp(carried.x.mul(keep).add(born.mul(U.dt)), 0, FOAM_MAX),
          min(own.y.add(U.dt.mul(2.5)), 1),
          carried.zw.add(moved).mul(slack),
        ),
      );
    });
    return out;
  });

  /** The first state: no foam, wet where the water lies. */
  const first = Fn(() => {
    const ij: TslNode = ivec2(screenCoordinate.xy).toVar();
    const wet = H.load(ij).x.sub(B.load(ij).r).greaterThan(H_WET);
    return vec4(0, select(wet, F(1), F(0)), 0, 0);
  });

  /**
   * FILM. The milky water between the bores: bubbles and stirred sand that stay in the water after the foam on
   * top has gone, so the surf zone stays pale and the bed does not show through it. A cell holds (film, wet, loss):
   * film 0 to 1, how clouded the water is; wet, 1 if the cell was under water last step (what may be carried
   * from); loss, the surf's dissipation there (surfOf, kept for reading). A step: carried by the water's own
   * velocity (as the foam, from where the water was), spread a little (`film.spread`, m2/s: the surf's own
   * mixing), filled toward 1 under foam (`film.fill` a second, times the foam up to 1), by the dissipation
   * itself (`film.stir` times the loss) and by the waves' stirring of the bed inside the surf zone (`film.sand` a
   * second, times the zone), and gone at exp(-dt / `film.life`). Dry cells hold none. Nothing
   * reaches the solver, and with a still sea every term is 0.
   */
  const filmStep = Fn(() => {
    const ij: TslNode = ivec2(screenCoordinate.xy).toVar();
    const i = ij.x;
    const j = ij.y;
    const at = (di: number, dj: number): TslNode => ivec2(i.add(int(di)).clamp(int(0), int(nx - 1)), j.add(int(dj)).clamp(int(0), int(ny - 1)));
    const Hc: TslNode = H.load(ij).toVar();
    const zbC: TslNode = B.load(ij).r.toVar();
    const hC: TslNode = Hc.x.sub(zbC).toVar();
    const out: TslNode = vec4(0, 0, 0, 0).toVar();
    If(hC.greaterThan(H_WET), () => {
      const Vc: TslNode = V.load(ij).toVar();
      const uW: TslNode = select(i.greaterThan(int(0)), V.load(at(-1, 0)).x, F(0));
      const vN: TslNode = select(j.greaterThan(int(0)), V.load(at(0, -1)).y, F(0));
      const vel: TslNode = vec2(Vc.x.add(uW), Vc.y.add(vN)).mul(0.5).toVar();
      const px: TslNode = clamp(float(i).sub(clamp(vel.x.mul(U.dtdx), -2, 2)), 0, nx - 1).toVar();
      const pz: TslNode = clamp(float(j).sub(clamp(vel.y.mul(U.dtdx), -2, 2)), 0, ny - 1).toVar();
      const i0: TslNode = clamp(floor(px), 0, nx - 2).toVar();
      const j0: TslNode = clamp(floor(pz), 0, ny - 2).toVar();
      const fx: TslNode = px.sub(i0).toVar();
      const fz: TslNode = pz.sub(j0).toVar();
      const a: TslNode = ivec2(int(i0), int(j0)).toVar();
      const M00: TslNode = M.load(a).toVar();
      const M10: TslNode = M.load(a.add(ivec2(1, 0))).toVar();
      const M01: TslNode = M.load(a.add(ivec2(0, 1))).toVar();
      const M11: TslNode = M.load(a.add(ivec2(1, 1))).toVar();
      const w00: TslNode = F(1).sub(fx).mul(F(1).sub(fz)).mul(M00.y).toVar();
      const w10: TslNode = fx.mul(F(1).sub(fz)).mul(M10.y).toVar();
      const w01: TslNode = F(1).sub(fx).mul(fz).mul(M01.y).toVar();
      const w11: TslNode = fx.mul(fz).mul(M11.y).toVar();
      const ws: TslNode = w00.add(w10).add(w01).add(w11).toVar();
      const carried: TslNode = M00.x.mul(w00).add(M10.x.mul(w10)).add(M01.x.mul(w01)).add(M11.x.mul(w11)).div(max(ws, 1e-6)).toVar();
      // spread: the four neighbours that were wet, against the cell as it was
      const ownM: TslNode = M.load(ij).x;
      let lap: TslNode = F(0);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n: TslNode = M.load(at(di, dj));
        lap = lap.add(n.x.sub(ownM).mul(n.y));
      }
      const surf = surfOf(hC, zbC, Hc.y, Hc.z, ij, solver.hold > 0 ? Hc.w : null);
      const foamHere: TslNode = min(P.load(ij).x, 1);
      // (over deep water outside the surf the cloud is a whitecap's bubbles: they rise out in seconds, FILM_OPEN,
      // and nothing stirs them sideways; the surf's sand and mixing are the surf's)
      const open: TslNode = smoothstep(1.5, 5, hC).mul(F(1).sub(surf.zone)).toVar();
      const film: TslNode = carried.add(lap.mul(U.spread).mul(F(1).sub(open))).toVar();
      // (and the sand the waves stir off the bed wherever they are large against the depth: the surf zone's own
      // turbidity, `film.sand` a second times how far the cell is inside the zone)
      const source: TslNode = foamHere.mul(p.film.fill).mul(F(1).sub(open.mul(0.95))).add(surf.zone.mul(p.film.sand)).mul(F(1).sub(film)).add(surf.loss.mul(p.film.stir).mul(smoothstep(FILM[0], FILM[1], hC)));
      out.assign(vec4(clamp(film.mul(mix(U.keepMilk, U.keepMilkOpen, open)).add(source.mul(U.dt)), 0, 1), 1, surf.loss, 0));
    });
    return out;
  });
  const filmFirst = Fn(() => {
    const ij: TslNode = ivec2(screenCoordinate.xy).toVar();
    const wet = H.load(ij).x.sub(B.load(ij).r).greaterThan(H_WET);
    return vec4(0, select(wet, F(1), F(0)), 0, 0);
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
  const qStep = quad('water foam pass', transport());
  const qFirst = quad('water foam first pass', first());
  const qFilm = quad('water film pass', filmStep());
  const qFilmFirst = quad('water film first pass', filmFirst());
  // the warm start's copy (solver.ts restore)
  const WARM: TslNode = texture(new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType));
  const qCopy = quad('water foam warm copy pass', Fn(() => WARM.load(ivec2(screenCoordinate.xy)))());

  const into = (t: RenderTarget, q: QuadMesh): void => {
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(t);
    q.render(renderer);
    renderer.setRenderTarget(was);
  };
  const flip = (): void => {
    cur = 1 - cur;
    P.value = Pt[cur].texture;
  };
  const flipM = (): void => {
    curM = 1 - curM;
    M.value = Mt[curM].texture;
  };
  const step = (dt: number): void => {
    if (!(dt > 0)) return;
    U.dt.value = dt;
    U.dtdx.value = dt / dx;
    U.keepSurf.value = Math.exp(-dt / p.life[0]);
    U.keepDeep.value = Math.exp(-dt / p.life[1]);
    U.keepStrand.value = Math.exp(-dt / STRAND);
    U.keepFilm.value = Math.exp(-dt / FILM_LIFE);
    U.keepWet.value = Math.exp(-dt / p.drying);
    U.keepRest.value = Math.exp(-dt / REST);
    U.keepMilk.value = Math.exp(-dt / p.film.life);
    U.keepMilkOpen.value = Math.exp(-dt / FILM_OPEN);
    U.spread.value = Math.min(0.2, (p.film.spread * dt) / (dx * dx));
    // (WARP's clock, wrapped well short of where a float32 loses the drift's phase)
    U.time.value = (U.time.value + dt) % 3600;
    into(Pt[1 - cur], qStep);
    flip();
    into(Mt[1 - curM], qFilm);
    flipM();
  };
  const reset = (): void => {
    into(Pt[1 - cur], qFirst);
    flip();
    into(Mt[1 - curM], qFilmFirst);
    flipM();
  };
  reset();

  const restore: Foam['restore'] = (Pd, Md, time) => {
    if (Pd.length !== 4 * nx * ny || Md.length !== 4 * nx * ny) throw new Error('water: restore wants four floats a cell');
    if (time !== undefined && Number.isFinite(time)) U.time.value = time % 3600;
    const made: DataTexture[] = [];
    const lay = (data: Float32Array, t: RenderTarget): void => {
      const tex = new DataTexture(data, nx, ny, RGBAFormat, FloatType);
      tex.name = 'water foam warm state';
      tex.minFilter = tex.magFilter = NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      made.push(tex);
      WARM.value = tex;
      into(t, qCopy);
    };
    lay(Pd, Pt[1 - cur]);
    flip();
    lay(Md, Mt[1 - curM]);
    flipM();
    void renderer.readRenderTargetPixelsAsync(Pt[cur], 0, 0, 1, 1).then(() => made.forEach((t) => t.dispose()));
  };

  const at = (xz: TslNode): TslNode => {
    const u: TslNode = clamp(xz.x.sub(solver.origin[0]).div(dx).sub(0.5), 0, nx - 1).toVar();
    const v: TslNode = clamp(xz.y.sub(solver.origin[1]).div(dx).sub(0.5), 0, ny - 1).toVar();
    const i0: TslNode = clamp(floor(u), 0, nx - 2).toVar();
    const j0: TslNode = clamp(floor(v), 0, ny - 2).toVar();
    const fx = u.sub(i0);
    const fy = v.sub(j0);
    const a: TslNode = ivec2(int(i0), int(j0)).toVar();
    return mix(mix(P.load(a), P.load(a.add(ivec2(1, 0))), fx), mix(P.load(a.add(ivec2(0, 1))), P.load(a.add(ivec2(1, 1))), fx), fy);
  };

  const read = async (t: RenderTarget): Promise<Float32Array> => {
    const raw = (await renderer.readRenderTargetPixelsAsync(t, 0, 0, nx, ny)) as unknown as Float32Array;
    // the row pitch as in solver.ts's read: WebGPU pads every row but the last to 256 bytes
    const tight = 4 * nx;
    const padded = (Math.ceil((nx * 16) / 256) * 256) / 4;
    const stride = backend === 'webgl2' || raw.length < padded * (ny - 1) + tight ? tight : padded;
    const out = new Float32Array(4 * nx * ny);
    for (let j = 0; j < ny; j++) {
      const src = (backend === 'webgl2' ? ny - 1 - j : j) * stride;
      out.set(raw.subarray(src, src + 4 * nx), j * 4 * nx);
    }
    return out;
  };

  return {
    T: P,
    M,
    at,
    step,
    reset,
    readback: () => read(Pt[cur]),
    readbackFilm: () => read(Mt[curM]),
    restore,
    warm: () => {
      warmDraw(renderer, qStep, Pt[0]);
      warmDraw(renderer, qFilm, Mt[0]);
    },
    dispose: () => {
      for (const t of [...Pt, ...Mt]) t.dispose();
      for (const q of [qStep, qFirst, qFilm, qFilmFirst, qCopy]) (q.material as NodeMaterial).dispose();
    },
  };
}

/**
 * The lace's noise: four fields that tile, one a channel, each a sum of 56 sines with whole numbers of cycles a
 * tile (6 to 26: waves 10 to 43 texels long, in every direction), then ranked, so that every value from 0 to 1
 * is as common as any other and a threshold t leaves the share 1 - t of the ground above it.
 */
export function laceTexture(): DataTexture {
  const N = LACE;
  const data = new Uint8Array(N * N * 4);
  const field = new Float32Array(N * N);
  const order = new Uint32Array(N * N);
  let seed = 20261008;
  const rnd = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let ch = 0; ch < 4; ch++) {
    field.fill(0);
    for (let c = 0; c < 56; c++) {
      const cycles = 6 * Math.pow(26 / 6, rnd());
      const dir = rnd() * 2 * Math.PI;
      const kx = Math.round(cycles * Math.cos(dir));
      const kz = Math.round(cycles * Math.sin(dir));
      const k = Math.hypot(kx, kz);
      const phase = rnd() * 2 * Math.PI;
      if (k < 1) continue;
      // equal variance an octave, so every size of hole is there
      const amp = Math.sqrt(-Math.log(1 - 0.98 * rnd())) / Math.sqrt(k);
      const stepX = (2 * Math.PI * kx) / N;
      const cs = Math.cos(stepX);
      const sn = Math.sin(stepX);
      for (let j = 0; j < N; j++) {
        const p0 = (2 * Math.PI * kz * j) / N + phase;
        let co = Math.cos(p0);
        let si = Math.sin(p0);
        const row = j * N;
        for (let i = 0; i < N; i++) {
          field[row + i] += amp * co;
          const c2 = co * cs - si * sn;
          si = si * cs + co * sn;
          co = c2;
        }
      }
    }
    for (let q = 0; q < N * N; q++) order[q] = q;
    order.sort((x, y) => field[x] - field[y]);
    for (let r = 0; r < N * N; r++) data[4 * order[r] + ch] = Math.round((r / (N * N - 1)) * 255);
  }
  const t = new DataTexture(data, N, N, RGBAFormat, UnsignedByteType);
  t.name = 'water lace';
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
