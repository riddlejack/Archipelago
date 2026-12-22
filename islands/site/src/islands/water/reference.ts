// The island engine's shallow-water scheme, proved on the CPU before it is ported to the GPU.
// Dependency-free; runs under plain `node` (v24 strips the types). Every stored value is a Float32Array and
// every arithmetic result is rounded with Math.fround, so what holds here holds in a float32 render target.
// The checks, with their numbers, are in reference.test.ts.
//
// CREDIT (for site/src/islands/SOURCES.md)
//   G. S. Stelling and S. P. A. Duinmeijer, "A staggered conservative scheme for every Froude number in rapidly
//     varied shallow water flows", Int. J. Numer. Meth. Fluids 43 (2003), 1329-1354: the staggered layout, the
//     upwinded face depth, the momentum-conserving advection, velocity pass then height pass. Written from the
//     paper; there is no code to take.
//   Saltreach, github.com/iamtechartist/coastal-simulation, MIT, (c) 2026 Techartist: its solver was read
//     (src/simulation.js, src/solver-kernels.ts). Two ideas are carried over, no code: the face depth is
//     measured above the higher of the two beds, so a dry raised cell is a wall until it is overtopped; and a
//     foam source should ask for water arriving at a front. Its +-5 m/s velocity clamp, fixed drag, flux
//     diffusion at steep fronts and sub-millimetre drain are not here: none is needed once momentum is advected.
//   lisyarus/webgpu-shallow-water, MIT, (c) 2024 Nikita Lisitsa: read as the virtual-pipes alternative and not
//     used. Pipes carry no momentum between cells (a dam-break comes out as a shelf, see the test "without the
//     advection terms"), and their four outflows per cell with a per-cell scale want one more texture and one
//     more pass than this scheme.
//   cankilic-gh/shore-water (no licence) was not opened for this file.
//   The switch between a breaking and a non-breaking set of equations on local wave height over depth is the
//     idea of M. Tonelli and M. Petti, Coastal Engineering 56 (2009), and M. Tissier et al., Coastal
//     Engineering 67 (2012), who switch a Boussinesq model to these equations where waves break. Idea only.
//
// GRID (staggered; +x right, +z toward the open sea; row 0 is the land edge at -z)
//   Cell (i, j), i in [0, nx), j in [0, ny), square, side dx metres, centre at
//     x = (i + 0.5) dx - nx dx / 2,   z = (j + 0.5) dx - ny dx / 2.
//   Its EAST face is the edge it shares with cell (i + 1, j); its SOUTH face the edge shared with (i, j + 1).
//
// TEXTURES (one static, two RGBA float32 state textures, each ping-ponged)
//   BED  R  zb    bed height at the cell CENTRE, metres, in the heights file's datum
//   T_h  R  eta   free surface at the cell CENTRE, metres. A dry cell holds eta == zb exactly.
//        G  env   wave envelope at the cell CENTRE, metres: the largest |eta - tide level| seen here lately
//                 (it fades over `envSeconds`). Read by the gate below.
//        B  brk   the breaking measure at the cell CENTRE, dimensionless. Written, never read by the solver:
//                 this is where the foam field goes; the foam step computes brk in passing and keeps foam here.
//        A  mem   the breaking memory at the cell CENTRE, 0 to 1: a broken front has just passed (below). Read by
//                 the gate. (On the GPU a river carries its surface offset here instead, and has no memory: its
//                 gate is always open.)
//   T_v  R  u     velocity through the EAST face, m/s, + toward +x
//        G  v     velocity through the SOUTH face, m/s, + toward +z (seaward)
//        B  qx    discharge through the EAST face per metre of face, m2/s
//        A  qy    discharge through the SOUTH face per metre of face, m2/s
//   The surface, not the depth, is the state: a lake at rest has the same bits in every wet cell, so the
//   pressure difference across every wet face is exactly zero and nothing ever starts to move.
//   The discharges are stored, not recomputed: the two cells that share a face read the same number, so what
//   leaves one enters the other, and volume changes only by the rounding of eta's own update.
//
// ONE STEP = TWO FRAGMENT PASSES. Each texel is computed from the previous textures at itself and its
// immediate neighbours; nothing else: no global sum, no sweep, no solve, no loop of data-dependent length.
//   1  velocityPass  T_h(n) at C, E, S;  T_v(n) at C, W, E, N, S, NE, SW;  BED at C, E, S   ->  T_v(n+1)
//        Per face. The sill is the higher of the two beds. The face is closed (u = 0, q = 0) unless one side's
//        surface stands more than hDry above the sill. Otherwise:
//          advect u with first-order upwind weights taken from the stored discharges (momentum-conserving);
//          add the pressure difference, -g dt (eta_far - eta_near) / dx;
//          apply Manning friction implicitly, in closed form: u = 2 u* / (1 + sqrt(1 + 4 dt k |U*|)),
//            k = g n^2 / h^(4/3), h the donor's depth above the sill;
//          q = u x (the donor's depth above the sill), the donor being the side u comes from.
//        At the sea edge the south face takes the characteristic boundary condition (below).
//   2  heightPass    T_h(n) at C;  T_v(n+1) at C, W, N;  BED at C                           ->  T_h(n+1)
//        eta -= dt (qxE - qxW + qyS - qyN) / dx;  env = max(|eta - level|, env (1 - dt / envSeconds));
//        brk from the same four discharges.
//   Beyond a wall there is no flow: a fetch at i = -1 or j = -1 must give u = v = q = 0 (not the clamped edge
//   texel), and the east face of the last column carries nothing.
//
// THE GATE (the one thing here that is not in Stelling and Duinmeijer)
//   These equations have no dispersion, so on their own they turn every swell into a bore long before it
//   reaches shallow water: on this bed the record's 1.8 m swell loses two thirds of its height on the way in
//   and "breaks" 250 m out. Real swell holds its shape until its height is most of the depth. So, per face,
//     th = smoothstep(e0, e1, max(env_near, env_far) / h0),   h0 = tide level - sill   (th = 1 if h0 <= 0)
//   and with th = 0 the two terms that steepen a wave are off: no advection, and the discharge is taken over
//   the still depth h0 instead of the donor's depth. With th = 1 the scheme is the plain one. Defaults
//   e0 = 0.25, e1 = 0.45: a wave whose crest stands 45% of the still depth above the tide level is breaking.
//   Where the gate is shut the upwind rule's damping is kept (the discharge depth is h0 + (donor - other) / 2,
//   `upwind` = 1): without it nothing damps the grid-scale ripples that rocks send out.
//   The lake at rest is untouched (u = 0 either way), and volume is conserved either way (a discharge is a
//   discharge). Params.gate = null gives the plain equations everywhere.
//
// THE BREAKING MEMORY (`hold`, `holdBreak`; T_h's A)
//   The gate asks only how high the crests stand over the depth, so it cannot tell a broken wave from a swell. Behind
//   a bar (the lookout's at x = 300: 2.1 m on the bar, a 3.4 m trough, a 2.5 m terrace) the waves break on the bar,
//   and on the terrace their crests stand 0.14 to 0.16 of the depth: the gate shuts, the bores turn back into a smooth
//   swell, and nothing breaks between the bar and the beach. Real broken waves keep their rollers there (Kennedy et
//   al., J. Waterway Port Coastal Ocean Eng. 126 (2000): once begun, a breaking event continues until the surface
//   rises at a fraction of the rate that began it; Tissier et al., Coastal Engineering 67 (2012): a front switched to
//   these equations stays breaking until it weakens). So a broken front carries its breaking with it, in the height
//   pass, where the cell rises (brk > 0):
//     was = max(gate(env / h0), mem) here or at the cell whose face brings the most water in (the front's back)
//     mem = max(mem (1 - dt / hold), smoothstep(0.25, 0.75, was) x smoothstep(holdBreak, brk)),   h0 = level - zb
//   and the gate at a face is at least the memory on either side. A front that arrives from breaking water and still
//   lifts the water as a bore does (brk over holdBreak: a captured bore of height H in depth h has brk about H / 3h)
//   is breaking, and the face ahead of it opens; one that weakens under holdBreak lets go, and the surf ends where the
//   bores end. The memory fades as exp(-t / hold) (2: a hundredth of it left when the next wave comes 8.65 s later, and
//   it cannot renew itself once under 0.25, so each wave must break on the bar for itself and a patch of water never
//   stays breaking because the last wave did). One more texel read (the inflow neighbour's T_h). Nothing at rest
//   (brk = 0, mem stays 0); volume untouched (mem is not water). hold = 0 (the default) is the gate alone; an island
//   turns it on (`water.hold`). The full-bay swell tests pass with hold = 2 as with 0 (WATER_HOLD=2 runs them): beyond
//   5 m of water the memory averages 0.003 and the rows' wave heights move under 1% (2.249 against 2.243 m at 5 m,
//   1.794 against 1.798 at 16 m); it doubles the set-up near the shore (29 cm against 15), and with it the films
//   on the beach whose float32 rounding is the volume ledger (3.0e-6 against 1.5e-6 over 20 minutes).
//   On the section above with the record's swell and [0.25, 0.45] (reference.test.ts):
//   held fronts reach the terrace's inner end (17% of the time there, none without), brk at the fronts (p98) 0.100
//   against 0.075, Hs 30 m out 1.12 m against 1.28. The foam (foam.ts) takes a held front as a broken bore.
//
// SEA EDGE (the south face of the last row)
//   'wall'  closed, like the other three edges (free-slip glass).
//   'open'  the swell and the tide level come in on the incoming characteristic and whatever the bay sends
//           back leaves on the outgoing one. With zin the incoming surface at this column, h0 the edge cell's
//           depth at the tide level, c = sqrt(g h):
//             gate shut:  v = sqrt(g / h0) (eta - level - 2 zin)                     (Flather)
//             gate open:  v = 2 (c(h) - c(h0)) - 4 (c(h0 + zin) - c(h0))             (Riemann invariants)
//           At rest with the swell off every bracket is exactly zero. Nothing else holds the level: no sponge
//           strip, no relaxation toward a target.
//
// WHAT KEEPS DEPTH NON-NEGATIVE, AND EVERY LIMIT IN THE SCHEME
//   cflCap  0.2     |u| <= cflCap dx / dt on every face. A face's discharge depth is at most 1.2 x its donor's
//                   depth above the sill, so the four faces of a cell can take out at most 4 x 0.2 x 1.2 = 0.96
//                   of its water in one step: depth cannot go negative, and nothing clamps eta. The ceiling
//                   is 14 m/s at 768 x 512 and dt = 1/60; the fastest flow the swell makes there is 8.6 m/s
//                   (a set landing on a stack's rock shelf). `counters.capped` counts faces at the ceiling:
//                   zero in every run of the tests, and the result is bit-identical with the ceiling removed.
//   1.2 x   -       the bound on the discharge depth just named. It binds where the gate is shut and the
//                   donor lies in a trough deeper than a sixth of the still depth: the troughs of the record's
//                   swell in 3.5 to 5.5 m of water, about 6% of wet face-steps (`counters.bound`). There the
//                   discharge is taken over 1.2 x the donor's depth instead of the still depth, a few percent
//                   less. Raising it to 1.5 (never reached) needs cflCap = 0.15, a ceiling of 10.5 m/s at
//                   768 x 512 and dt = 1/60: too near the flow, so that grid would need dt = 1/120.
//   hDry    1e-4 m  a face whose donor has less than this above the sill carries nothing.
//   convex  -       the four upwind advection weights are scaled to sum to 1 if they exceed it, so a face takes
//                   at most its upwind neighbours' velocity (`counters.convex`: 0 to 3 times in a swell run).
//   manning 0.025   bed friction (sand), s m^-1/3. The only dissipation that is not the upwind rule's own.
//                   Without it films reach 11 m/s and more; with it the fastest film is under 5 m/s.
//   No viscosity, no velocity clamp at a physical value, no sponge, no drain, no depth clamp.
//
// TIME STEP
//   The binding limit is the ceiling above: cflCap dx / dt must stay above the fastest flow. (The wave limit,
//   (|u| + sqrt(g h)) dt sqrt(2) / dx < 1, is looser: dt < 0.08 s at 768 x 512.)
//     768 x 512 (1.17 m cells): dt = 1/60 (ceiling 14 m/s): one step per frame at 60 Hz; at 120 Hz one step
//                               per frame at dt = 1/120, or one every other frame.
//     384 x 256 (2.34 m cells): dt = 1/60 (ceiling 28 m/s) or 1/30 (14 m/s, tested): one step per frame or fewer.
//
// PORTING NOTES
//   Any other pass that writes eta (a dropped stone, a wake) must also raise env to |eta - level| (setSurface
//   below does): the 1.2 x bound and the gate rest on env >= |eta - level|.
//   Nothing in the invariants depends on how the GPU rounds pow, sqrt or cos: at rest every product has a
//   zero factor, and volume rests on the stored discharges.

export const GRAVITY = 9.81;

const f = Math.fround;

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

export interface Params {
  /** Fixed step, seconds. */
  dt: number;
  /** Tide level, metres in the bed's datum. */
  level: number;
  /** Manning's n, s m^-1/3. 0 switches friction off. */
  manning: number;
  /** A face whose donor stands less than this above the sill carries nothing, metres. */
  hDry: number;
  /** |u| <= cflCap dx / dt. */
  cflCap: number;
  /** The sea edge (+z): a wall, or the characteristic open boundary. */
  seaEdge: 'wall' | 'open';
  /** Incoming swell at the open edge; empty for none. */
  swell: SwellComponent[];
  /** Seconds over which the swell fades in. */
  rampSeconds: number;
  /** false drops the advection terms (to show what they are for). */
  advection: boolean;
  /** The steepening gate [e0, e1] (see the header), or null for the plain nonlinear equations everywhere. */
  gate: [number, number] | null;
  /** Seconds over which the wave envelope fades. */
  envSeconds: number;
  /** The share of the upwind rule's damping kept where the gate is shut, 0 to 1. */
  upwind: number;
  /** THE BREAKING MEMORY (see the header): seconds over which it fades. 0 switches it off. */
  hold: number;
  /** The breaking measure between which a front that comes from breaking water keeps breaking. */
  holdBreak: [number, number];
}

export const DEFAULTS: Params = {
  dt: 1 / 60,
  level: 0,
  manning: 0.025,
  hDry: 1e-4,
  cflCap: 0.2,
  seaEdge: 'wall',
  swell: [],
  rampSeconds: 20,
  advection: true,
  gate: [0.25, 0.45],
  envSeconds: 20,
  upwind: 1,
  hold: 0,
  holdBreak: [0.03, 0.06],
};

/** What the two passes read: the previous state and the bed. Nothing in a pass writes to these. */
export interface Read {
  readonly nx: number;
  readonly ny: number;
  /** BED, one float per cell. */
  readonly bed: Float32Array;
  /** T_h, four floats per cell: eta, env, brk, spare. */
  readonly H: Float32Array;
  /** T_v, four floats per cell: u, v, qx, qy. */
  readonly V: Float32Array;
}

/** The uniforms of a step, all float32. */
export interface Uniforms {
  dt: number;
  /** dt / dx */
  dtdx: number;
  /** g dt / dx */
  gdtdx: number;
  /** dx */
  dx: number;
  g: number;
  /** g n^2 */
  gn2: number;
  hDry: number;
  /** cflCap dx / dt */
  ucap: number;
  level: number;
  open: boolean;
  advect: boolean;
  /** The steepening gate: e0 and 1 / (e1 - e0); gateOn false leaves the equations fully nonlinear. */
  gateOn: boolean;
  gate0: number;
  gateInv: number;
  /** 1 - dt / envSeconds */
  envKeep: number;
  /** The share of the upwind rule's damping kept where the gate is shut. */
  upwind: number;
  /** The breaking memory: on, 1 - dt / hold, and holdBreak as b0 and 1 / (b1 - b0). */
  holdOn: boolean;
  memKeep: number;
  hold0: number;
  holdInv: number;
  /** Swell at the sea edge: per component (1 + cos dir) / 2 x amplitude x ramp, the wavenumber along x, the phase now. */
  swellAmp: Float32Array;
  swellKx: Float32Array;
  swellPhase: Float32Array;
  /** x of column 0's centre. */
  x0: number;
}

export interface Counters {
  /** Faces whose speed met the CFL ceiling. */
  capped: number;
  /** Faces whose advection weights were scaled back to sum to 1. */
  convex: number;
  /** Faces whose discharge depth met 1.2 x the donor's depth. */
  bound: number;
}

/** Diagnostics only; a GPU port has no such thing. */
export const counters: Counters = { capped: 0, convex: 0, bound: 0 };

function smooth01(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return f(f(t * t) * f(3 - f(2 * t)));
}

/** The steepening gate at a face: 0 where the wave envelope on both sides is under e0 of the still depth over
 * the sill, 1 beyond e1, and 1 wherever there is no still water (the beach); held open as far as the breaking memory
 * on either side. */
function gate(U: Uniforms, h0: number, envA: number, envB: number, memA: number, memB: number): number {
  if (!U.gateOn || !(h0 > U.hDry)) return 1;
  const th = smooth01(f(f(f((envA > envB ? envA : envB) / h0) - U.gate0) * U.gateInv));
  const mem = memA > memB ? memA : memB;
  return mem > th ? mem : th;
}

/** The depth a face's discharge is taken over. Gate open (th = 1): the donor's depth above the sill, the
 * upwind rule. Gate shut (th = 0): the still depth h0, plus `upwind` of what the upwind rule adds to the mean
 * of the two sides (the part that damps, without the part that steepens). Never more than 1.2 x the donor's. */
function fluxDepth(U: Uniforms, th: number, donor: number, other: number, h0: number): number {
  if (th >= 1) return donor;
  const lin = f(h0 + f(U.upwind * f(0.5 * f(donor - other))));
  const hf = f(lin + f(th * f(donor - lin)));
  const top = f(1.2 * donor);
  if (hf < top) return hf;
  counters.bound++;
  return top;
}

// ---------------------------------------------------------------------------------------------------------
// Pass 1: T_v(n+1) at texel (i, j) from T_h(n), T_v(n), BED. Writes u, v, qx, qy to out[o .. o + 3].
// ---------------------------------------------------------------------------------------------------------
export function velocityPass(i: number, j: number, R: Read, U: Uniforms, out: Float32Array, o: number): void {
  const nx = R.nx;
  const ny = R.ny;
  const H = R.H;
  const V = R.V;
  const bed = R.bed;
  const k = j * nx + i;
  const c4 = 4 * k;
  const w4 = c4 - 4;
  const e4 = c4 + 4;
  const n4 = c4 - 4 * nx;
  const s4 = c4 + 4 * nx;
  const hasW = i > 0;
  const hasE = i < nx - 1;
  const hasN = j > 0;
  const hasS = j < ny - 1;
  const hDry = U.hDry;

  const zC = bed[k];
  const eC = H[c4];
  const hC = f(eC - zC);
  const uC = V[c4];
  const vC = V[c4 + 1];
  const qxC = V[c4 + 2];
  const qyC = V[c4 + 3];
  // Beyond a wall there is no flow; a texel fetch off the texture must return these, not the clamped edge.
  const uW = hasW ? V[w4] : 0;
  const qxW = hasW ? V[w4 + 2] : 0;
  const vN = hasN ? V[n4 + 1] : 0;
  const qyN = hasN ? V[n4 + 3] : 0;

  // ---- u, through the east face (between C and E) ----
  let uNew = 0;
  let qxNew = 0;
  if (hasE) {
    const zE = bed[k + 1];
    const eE = H[e4];
    const sill = zC > zE ? zC : zE;
    const dL = f(eC - sill);
    const dR = f(eE - sill);
    const hL = dL > 0 ? dL : 0;
    const hR = dR > 0 ? dR : 0;
    if (hL > hDry || hR > hDry) {
      const th = gate(U, f(U.level - sill), H[c4 + 1], H[e4 + 1], H[c4 + 3], H[e4 + 3]);
      let us = uC;
      if (U.advect && th > 0) {
        const uE = V[e4];
        const qxE = V[e4 + 2];
        const qyE = V[e4 + 3];
        const uN = hasN ? V[n4] : uC;
        const uS = hasS ? V[s4] : uC;
        const qyNE = hasN ? V[n4 + 7] : 0;
        const hE = f(eE - zE);
        const hbar0 = f(0.5 * f(hC + hE));
        const hbar = hbar0 > hDry ? hbar0 : hDry;
        const wgt = f(f(U.dtdx * th) / hbar);
        // The discharge through the centre of C and of E (along x) and through the two corners (along z).
        const qbC = f(0.5 * f(qxW + qxC));
        const qbE = f(0.5 * f(qxC + qxE));
        const qbN = f(0.5 * f(qyN + qyNE));
        const qbS = f(0.5 * f(qyC + qyE));
        let cW = qbC > 0 ? f(qbC * wgt) : 0;
        let cE = qbE < 0 ? f(-qbE * wgt) : 0;
        let cN = qbN > 0 ? f(qbN * wgt) : 0;
        let cS = qbS < 0 ? f(-qbS * wgt) : 0;
        const sum = f(f(cW + cE) + f(cN + cS));
        if (sum > 1) {
          const r = f(1 / sum);
          cW = f(cW * r);
          cE = f(cE * r);
          cN = f(cN * r);
          cS = f(cS * r);
          counters.convex++;
        }
        const ax = f(f(cW * f(uW - uC)) + f(cE * f(uE - uC)));
        const az = f(f(cN * f(uN - uC)) + f(cS * f(uS - uC)));
        us = f(uC + f(ax + az));
      }
      us = f(us - f(U.gdtdx * f(eE - eC)));
      const hf = us > 0 ? hL : hR;
      if (hf > hDry && us !== 0) {
        if (U.gn2 > 0) {
          const vE = V[e4 + 1];
          const vNE = hasN ? V[n4 + 5] : 0;
          const vb = f(0.25 * f(f(vC + vE) + f(vN + vNE)));
          const sp = f(Math.sqrt(f(f(us * us) + f(vb * vb))));
          const kf = f(U.gn2 / f(hf * f(Math.cbrt(hf))));
          us = f(f(2 * us) / f(1 + f(Math.sqrt(f(1 + f(f(4 * U.dt) * f(kf * sp)))))));
        }
        if (us > U.ucap) {
          us = U.ucap;
          counters.capped++;
        } else if (us < -U.ucap) {
          us = -U.ucap;
          counters.capped++;
        }
        uNew = us;
        qxNew = f(us * fluxDepth(U, th, hf, us > 0 ? hR : hL, f(U.level - sill)));
      }
    }
  }

  // ---- v, through the south face (between C and S) ----
  let vNew = 0;
  let qyNew = 0;
  if (hasS) {
    const zS = bed[k + nx];
    const eS = H[s4];
    const sill = zC > zS ? zC : zS;
    const dL = f(eC - sill);
    const dR = f(eS - sill);
    const hL = dL > 0 ? dL : 0;
    const hR = dR > 0 ? dR : 0;
    if (hL > hDry || hR > hDry) {
      const th = gate(U, f(U.level - sill), H[c4 + 1], H[s4 + 1], H[c4 + 3], H[s4 + 3]);
      let vs = vC;
      const uS = V[s4];
      if (U.advect && th > 0) {
        const vS = V[s4 + 1];
        const qyS = V[s4 + 3];
        const qxS = V[s4 + 2];
        const vW = hasW ? V[w4 + 1] : vC;
        const vE = hasE ? V[e4 + 1] : vC;
        const qxSW = hasW ? V[s4 - 2] : 0;
        const hS = f(eS - zS);
        const hbar0 = f(0.5 * f(hC + hS));
        const hbar = hbar0 > hDry ? hbar0 : hDry;
        const wgt = f(f(U.dtdx * th) / hbar);
        const qbC = f(0.5 * f(qyN + qyC));
        const qbS = f(0.5 * f(qyC + qyS));
        const qbW = f(0.5 * f(qxW + qxSW));
        const qbE = f(0.5 * f(qxC + qxS));
        let cN = qbC > 0 ? f(qbC * wgt) : 0;
        let cS = qbS < 0 ? f(-qbS * wgt) : 0;
        let cW = qbW > 0 ? f(qbW * wgt) : 0;
        let cE = qbE < 0 ? f(-qbE * wgt) : 0;
        const sum = f(f(cW + cE) + f(cN + cS));
        if (sum > 1) {
          const r = f(1 / sum);
          cW = f(cW * r);
          cE = f(cE * r);
          cN = f(cN * r);
          cS = f(cS * r);
          counters.convex++;
        }
        const az = f(f(cN * f(vN - vC)) + f(cS * f(vS - vC)));
        const ax = f(f(cW * f(vW - vC)) + f(cE * f(vE - vC)));
        vs = f(vC + f(az + ax));
      }
      vs = f(vs - f(U.gdtdx * f(eS - eC)));
      const hf = vs > 0 ? hL : hR;
      if (hf > hDry && vs !== 0) {
        if (U.gn2 > 0) {
          const uSW = hasW ? V[s4 - 4] : 0;
          const ub = f(0.25 * f(f(uC + uS) + f(uW + uSW)));
          const sp = f(Math.sqrt(f(f(vs * vs) + f(ub * ub))));
          const kf = f(U.gn2 / f(hf * f(Math.cbrt(hf))));
          vs = f(f(2 * vs) / f(1 + f(Math.sqrt(f(1 + f(f(4 * U.dt) * f(kf * sp)))))));
        }
        if (vs > U.ucap) {
          vs = U.ucap;
          counters.capped++;
        } else if (vs < -U.ucap) {
          vs = -U.ucap;
          counters.capped++;
        }
        vNew = vs;
        qyNew = f(vs * fluxDepth(U, th, hf, vs > 0 ? hR : hL, f(U.level - sill)));
      }
    }
  } else if (U.open && hC > hDry) {
    // The sea edge. h0: this cell's depth at the tide level; hin: with the incoming swell on it.
    const h0 = f(U.level - zC);
    if (h0 > hDry) {
      const x = f(U.x0 + f(i * U.dx));
      let zin = 0;
      const amp = U.swellAmp;
      for (let m = 0; m < amp.length; m++) {
        zin = f(zin + f(amp[m] * f(Math.cos(f(f(U.swellKx[m] * x) + U.swellPhase[m])))));
      }
      // Linear where the gate is shut (the Flather condition), the Riemann invariants where it is open.
      const dev = f(eC - U.level);
      const th = gate(U, h0, H[c4 + 1], Math.abs(zin), H[c4 + 3], 0);
      const c0 = f(Math.sqrt(f(U.g * h0)));
      let vs = 0;
      if (th < 1) vs = f(f(c0 / h0) * f(dev - f(2 * zin)));
      if (th > 0) {
        const hin0 = f(h0 + zin);
        const hin = hin0 > hDry ? hin0 : hDry;
        const cb = f(Math.sqrt(f(U.g * hC)));
        const cin = f(Math.sqrt(f(U.g * hin)));
        const vn = f(f(2 * f(cb - c0)) - f(4 * f(cin - c0)));
        vs = f(vs + f(th * f(vn - vs)));
      }
      if (vs > U.ucap) {
        vs = U.ucap;
        counters.capped++;
      } else if (vs < -U.ucap) {
        vs = -U.ucap;
        counters.capped++;
      }
      vNew = vs;
      qyNew = f(vs * fluxDepth(U, th, hC, hC, h0));
    }
  }

  out[o] = uNew;
  out[o + 1] = vNew;
  out[o + 2] = qxNew;
  out[o + 3] = qyNew;
}

/** Below this depth the breaking measure divides by this depth instead, metres. */
export const BREAK_FLOOR = 0.05;

// ---------------------------------------------------------------------------------------------------------
// Pass 2: T_h(n+1) at texel (i, j) from T_h(n) at the same texel and T_v(n+1) at C, W, N.
// Writes eta, brk, spare, spare to out[o .. o + 3].
//
// The breaking measure: brk = max(0, d eta / dt) x (dx / c) / h, with c = sqrt(g h): the share of its own
// depth by which the cell rises in the time a long wave takes to cross it. A captured bore is two or three
// cells wide on any grid, so there brk is about (bore height / depth) / 3 whatever dx is; under an unbroken
// swell it is a k dx / h, a few hundredths, and falls with dx. It costs no texture read beyond the four
// discharges the height update already has. The foam step can take smoothstep(0.06, 0.25, brk) as its source.
// ---------------------------------------------------------------------------------------------------------
export function heightPass(i: number, j: number, R: Read, U: Uniforms, out: Float32Array, o: number): void {
  const nx = R.nx;
  const V = R.V;
  const k = j * nx + i;
  const c4 = 4 * k;
  const eta = R.H[c4];
  const qxE = V[c4 + 2];
  const qyS = V[c4 + 3];
  const qxW = i > 0 ? V[c4 - 2] : 0;
  const qyN = j > 0 ? V[c4 - 4 * nx + 3] : 0;
  const net = f(f(qxE - qxW) + f(qyS - qyN));
  const etaNew = f(eta - f(U.dtdx * net));
  // The envelope: the size of the last crest or trough here, fading over envSeconds.
  const dev = Math.abs(f(etaNew - U.level));
  const held = f(R.H[c4 + 1] * U.envKeep);
  const env = dev > held ? dev : held;
  let brk = 0;
  // the breaking memory fades over `hold` seconds
  let mem = f(R.H[c4 + 3] * U.memKeep);
  if (net < 0) {
    const d = f(etaNew - R.bed[k]);
    const h = d > BREAK_FLOOR ? d : BREAK_FLOOR;
    brk = f(-net / f(h * f(Math.sqrt(f(U.g * h)))));
    // THE BREAKING MEMORY: a front that comes from breaking water (here, or the cell whose face brings the most water
    // in, is breaking: its gate open or its memory set) and still lifts the water as a bore does is breaking
    if (U.holdOn && brk > U.hold0) {
      const h0 = f(U.level - R.bed[k]);
      if (h0 > U.hDry) {
        const H = R.H;
        const inW = qxW;
        const inE = f(-qxE);
        const inN = qyN;
        const inS = f(-qyS);
        let up = c4;
        let most = 0;
        if (inW > most && i > 0) { most = inW; up = c4 - 4; }
        if (inE > most && i < nx - 1) { most = inE; up = c4 + 4; }
        if (inN > most && j > 0) { most = inN; up = c4 - 4 * nx; }
        if (inS > most && j < R.ny - 1) { most = inS; up = c4 + 4 * nx; }
        const envUp = H[up + 1] > H[c4 + 1] ? H[up + 1] : H[c4 + 1];
        const memUp = H[up + 3] > H[c4 + 3] ? H[up + 3] : H[c4 + 3];
        const byCrest = smooth01(f(f(f(envUp / h0) - U.gate0) * U.gateInv));
        const was = byCrest > memUp ? byCrest : memUp;
        const lift = smooth01(f(f(brk - U.hold0) * U.holdInv));
        const now = f(smooth01(f(f(was - 0.25) * 2)) * lift);
        if (now > mem) mem = now;
      }
    }
  }
  out[o] = etaNew;
  out[o + 1] = env;
  out[o + 2] = brk;
  out[o + 3] = mem;
}

// ---------------------------------------------------------------------------------------------------------
// The driver: what the engine's frame loop does with two render targets per texture.
// ---------------------------------------------------------------------------------------------------------
export interface Sim {
  readonly nx: number;
  readonly ny: number;
  /** Cell side, metres. */
  readonly dx: number;
  readonly params: Params;
  readonly bed: Float32Array;
  /** T_h now. */
  H: Float32Array;
  /** T_v now. */
  V: Float32Array;
  /** The other render target of each pair. */
  H2: Float32Array;
  V2: Float32Array;
  /** Simulated seconds. */
  time: number;
  steps: number;
  /** Cubic metres that have left through the sea edge so far (bookkeeping in doubles; not part of the scheme). */
  outflow: number;
  /** Mean still depth along the sea edge, metres (sets the swell's wavenumbers). */
  readonly edgeDepth: number;
  readonly uniforms: Uniforms;
}

export function createSim(bed: Float32Array, nx: number, ny: number, dx: number, params: Partial<Params> = {}): Sim {
  if (bed.length !== nx * ny) throw new Error(`water: ${bed.length} bed cells for ${nx} x ${ny}`);
  const p: Params = { ...DEFAULTS, ...params };
  const n = nx * ny;
  const level = f(p.level);
  const H = new Float32Array(4 * n);
  for (let k = 0; k < n; k++) {
    const eta = bed[k] > level ? bed[k] : level;
    H[4 * k] = eta;
    H[4 * k + 1] = Math.abs(f(eta - level));
  }
  let sum = 0;
  let wet = 0;
  for (let i = 0; i < nx; i++) {
    const d = level - bed[(ny - 1) * nx + i];
    if (d > 0) {
      sum += d;
      wet++;
    }
  }
  const comps = p.swell.length;
  const sim: Sim = {
    nx,
    ny,
    dx,
    params: p,
    bed,
    H,
    V: new Float32Array(4 * n),
    H2: new Float32Array(4 * n),
    V2: new Float32Array(4 * n),
    time: 0,
    steps: 0,
    outflow: 0,
    edgeDepth: wet ? sum / wet : 1,
    uniforms: {
      dt: f(p.dt),
      dtdx: f(p.dt / dx),
      gdtdx: f((GRAVITY * p.dt) / dx),
      dx: f(dx),
      g: f(GRAVITY),
      gn2: f(GRAVITY * p.manning * p.manning),
      hDry: f(p.hDry),
      ucap: f((p.cflCap * dx) / p.dt),
      level,
      open: p.seaEdge === 'open',
      advect: p.advection,
      gateOn: p.gate !== null,
      gate0: f(p.gate ? p.gate[0] : 0),
      gateInv: f(p.gate ? 1 / (p.gate[1] - p.gate[0]) : 0),
      envKeep: f(1 - p.dt / p.envSeconds),
      upwind: f(p.upwind),
      holdOn: p.gate !== null && p.hold > 0,
      memKeep: f(p.hold > 0 ? 1 - p.dt / p.hold : 0),
      hold0: f(p.holdBreak[0]),
      holdInv: f(1 / (p.holdBreak[1] - p.holdBreak[0])),
      swellAmp: new Float32Array(comps),
      swellKx: new Float32Array(comps),
      swellPhase: new Float32Array(comps),
      x0: f(0.5 * dx - 0.5 * nx * dx),
    },
  };
  return sim;
}

/** The swell uniforms for the step that starts at sim.time (computed in doubles, handed over as float32). */
function setSwell(sim: Sim): void {
  const p = sim.params;
  const U = sim.uniforms;
  const t = sim.time + 0.5 * p.dt;
  const s = p.rampSeconds > 0 ? Math.min(1, t / p.rampSeconds) : 1;
  const ramp = s * s * (3 - 2 * s);
  const c = Math.sqrt(GRAVITY * sim.edgeDepth);
  for (let m = 0; m < p.swell.length; m++) {
    const w = p.swell[m];
    const omega = (2 * Math.PI) / w.period;
    const dir = (w.dirDeg * Math.PI) / 180;
    U.swellAmp[m] = 0.5 * (1 + Math.cos(dir)) * w.amp * ramp;
    U.swellKx[m] = (-omega / c) * Math.sin(dir);
    const ph = w.phase - omega * t;
    U.swellPhase[m] = ph - 2 * Math.PI * Math.round(ph / (2 * Math.PI));
  }
}

export function step(sim: Sim): void {
  const nx = sim.nx;
  const ny = sim.ny;
  const U = sim.uniforms;
  if (U.open) setSwell(sim);
  const R: Read = { nx, ny, bed: sim.bed, H: sim.H, V: sim.V };
  let o = 0;
  const V2 = sim.V2;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      velocityPass(i, j, R, U, V2, o);
      o += 4;
    }
  }
  sim.V2 = sim.V;
  sim.V = V2;
  const R2: Read = { nx, ny, bed: sim.bed, H: sim.H, V: sim.V };
  const H2 = sim.H2;
  o = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      heightPass(i, j, R2, U, H2, o);
      o += 4;
    }
  }
  sim.H2 = sim.H;
  sim.H = H2;
  if (U.open) {
    let q = 0;
    const row = 4 * (ny - 1) * nx;
    for (let i = 0; i < nx; i++) q += sim.V[row + 4 * i + 3];
    sim.outflow += q * sim.dx * U.dt;
  }
  sim.time += sim.params.dt;
  sim.steps++;
}

/** Writes a surface into T_h: eta = max(zb, surface(x, z)), and the envelope with it. Anything that writes eta
 * (a dropped stone, a wake) must also raise env to |eta - level|: the gate's bound on the flux depth rests on it. */
export function setSurface(sim: Sim, surface: (x: number, z: number) => number): void {
  const { nx, ny, dx, bed, H } = sim;
  const level = sim.uniforms.level;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const s = f(surface((i + 0.5) * dx - 0.5 * nx * dx, (j + 0.5) * dx - 0.5 * ny * dx));
      const eta = s > bed[k] ? s : bed[k];
      const dev = Math.abs(f(eta - level));
      H[4 * k] = eta;
      if (dev > H[4 * k + 1]) H[4 * k + 1] = dev;
    }
  }
}

export function run(sim: Sim, seconds: number): void {
  const n = Math.round(seconds / sim.params.dt);
  for (let s = 0; s < n; s++) step(sim);
}

// ---------------------------------------------------------------------------------------------------------
// The bed, and measurements (doubles; none of this is the scheme).
// ---------------------------------------------------------------------------------------------------------
export interface HeightsFile {
  width: number;
  height: number;
  size_m: number[];
  min_m: number;
  max_m: number;
}

/** The heights file (samples on the border, row 0 at -z) resampled bilinearly to nx x ny cell centres. */
export function resampleBed(values: Uint16Array, meta: HeightsFile, nx: number, ny: number): Float32Array {
  const w = meta.width;
  const h = meta.height;
  if (values.length !== w * h) throw new Error(`water: ${values.length} samples for ${w} x ${h}`);
  const span = (meta.max_m - meta.min_m) / 65535;
  const bed = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const v = ((j + 0.5) / ny) * (h - 1);
    const j0 = Math.min(h - 2, Math.floor(v));
    const fv = v - j0;
    for (let i = 0; i < nx; i++) {
      const u = ((i + 0.5) / nx) * (w - 1);
      const i0 = Math.min(w - 2, Math.floor(u));
      const fu = u - i0;
      const k = j0 * w + i0;
      const a = values[k] + (values[k + 1] - values[k]) * fu;
      const b = values[k + w] + (values[k + w + 1] - values[k + w]) * fu;
      bed[j * nx + i] = meta.min_m + (a + (b - a) * fv) * span;
    }
  }
  return bed;
}

/** Water in the tank, cubic metres. */
export function volume(sim: Sim): number {
  let s = 0;
  const n = sim.nx * sim.ny;
  for (let k = 0; k < n; k++) s += sim.H[4 * k] - sim.bed[k];
  return s * sim.dx * sim.dx;
}

export interface Measure {
  /** Largest |u| or |v| on any face, m/s. */
  maxSpeed: number;
  /** Largest face speed where the donor is under 5 cm deep, m/s. */
  maxFilmSpeed: number;
  /** Smallest eta - zb over all cells (negative would be a fault), metres. */
  minDepth: number;
  /** Cells holding a NaN or an infinity in either texture. */
  nonFinite: number;
  /** Largest |eta - level| over cells deeper than hDry, metres. */
  maxOffLevel: number;
  /** Cells deeper than 1 cm. */
  wetCells: number;
  /** Highest bed under more than 1 cm of water, metres. */
  highestWetBed: number;
  /** Largest breaking measure. */
  maxBreak: number;
}

export function measure(sim: Sim): Measure {
  const n = sim.nx * sim.ny;
  const H = sim.H;
  const V = sim.V;
  const bed = sim.bed;
  const level = sim.uniforms.level;
  const m: Measure = {
    maxSpeed: 0,
    maxFilmSpeed: 0,
    minDepth: Infinity,
    nonFinite: 0,
    maxOffLevel: 0,
    wetCells: 0,
    highestWetBed: -Infinity,
    maxBreak: 0,
  };
  for (let k = 0; k < n; k++) {
    const c = 4 * k;
    const eta = H[c];
    const u = V[c];
    const v = V[c + 1];
    const qx = V[c + 2];
    const qy = V[c + 3];
    if (!Number.isFinite(eta + u + v + qx + qy + H[c + 1] + H[c + 2])) m.nonFinite++;
    const d = eta - bed[k];
    if (d < m.minDepth) m.minDepth = d;
    if (d > sim.params.hDry) {
      const off = Math.abs(eta - level);
      if (off > m.maxOffLevel) m.maxOffLevel = off;
    }
    if (d > 0.01) {
      m.wetCells++;
      if (bed[k] > m.highestWetBed) m.highestWetBed = bed[k];
    }
    const au = Math.abs(u);
    const av = Math.abs(v);
    if (au > m.maxSpeed) m.maxSpeed = au;
    if (av > m.maxSpeed) m.maxSpeed = av;
    if (au > 0 && Math.abs(qx) < 0.05 * au && au > m.maxFilmSpeed) m.maxFilmSpeed = au;
    if (av > 0 && Math.abs(qy) < 0.05 * av && av > m.maxFilmSpeed) m.maxFilmSpeed = av;
    if (H[c + 2] > m.maxBreak) m.maxBreak = H[c + 2];
  }
  return m;
}

/** The record for 17 March 2026, 2 pm, at the Twelve Apostles (Open-Meteo Marine): swell 1.78 m significant,
 * 8.65 s, from 217 degrees; sea level -0.14 m. The slab's -z axis points to bearing 40, so the swell travels
 * 3 degrees off -z toward -x. Five components around the record: their energies sum to (Hs / 4)^2, their
 * energy-weighted direction is 3 degrees and period 8.67 s. Phases are fixed, so every run is the same sea. */
export const RECORD_LEVEL = -0.14;
export const RECORD_HS = 1.78;
export function recordSwell(hs: number = RECORD_HS): SwellComponent[] {
  const m0 = (hs / 4) * (hs / 4);
  const parts: Array<[number, number, number, number]> = [
    // share of the energy, period, direction, phase
    [0.4, 8.65, 3, 0.0],
    [0.18, 8.0, -2, 2.1],
    [0.18, 9.3, 8, 4.4],
    [0.12, 7.5, 10, 1.3],
    [0.12, 10.0, -4, 5.2],
  ];
  return parts.map(([share, period, dirDeg, phase]) => ({ amp: Math.sqrt(2 * m0 * share), period, dirDeg, phase }));
}
