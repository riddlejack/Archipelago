// An island's sea: the solver (solver.ts, the scheme of reference.ts on the GPU), its plain surface
// (surface.ts), the stepping, and the checks that read the textures back. Mounted by the engine when the
// island's def has `water`; the manual is in types.ts (WATER).
import type { IslandContext, IslandWater, WaterSpec } from '../types';
import { createSolver, type SwellComponent } from './solver';
import { makeSurface } from './surface';
import { mountWalls } from './walls';

/** The solver's fixed step: seconds of island time. One step a frame at 120 Hz, two at 60 Hz. */
export const WATER_DT = 1 / 120;
/** No frame takes more steps than this; what is left over is dropped. */
const MAX_STEPS = 4;

/** reference.ts recordSwell: five components around the record (share of the energy, period as a multiple of
 *  the record's, direction off the record's in degrees, phase). Their energies sum to (Hs / 4)^2. Phases are
 *  fixed, so every visit is the same sea. */
const SPREAD: [number, number, number, number][] = [
  [0.4, 1, 0, 0.0],
  [0.18, 8.0 / 8.65, -5, 2.1],
  [0.18, 9.3 / 8.65, 5, 4.4],
  [0.12, 7.5 / 8.65, 7, 1.3],
  [0.12, 10.0 / 8.65, -7, 5.2],
];

function swellOf(spec: WaterSpec, upBearing: number): SwellComponent[] {
  const s = spec.swell;
  if (!s) return [];
  // The slab's -z faces `upBearing`; the swell travels toward `from + 180`. Degrees off -z, positive toward -x.
  let dir = (upBearing - (s.from + 180)) % 360;
  if (dir > 180) dir -= 360;
  if (dir <= -180) dir += 360;
  const m0 = (s.height / 4) * (s.height / 4);
  return SPREAD.map(([share, ratio, off, phase]) => ({ amp: Math.sqrt(2 * m0 * share), period: s.period * ratio, dirDeg: dir + off, phase }));
}

export interface StillResult {
  backend: string;
  steps: number;
  seconds: number;
  wetCells: number;
  /** Largest |eta - level| over wet cells, metres. Pass: exactly 0. */
  maxOffLevel: number;
  /** Largest face speed, m/s. Pass: exactly 0. */
  maxSpeed: number;
  /** Cells whose bits are not the first state's (with steps = 0: a render target that is not float32, or rows the wrong way up). */
  differing: number;
  nonFinite: number;
  pass: boolean;
  ms: number;
}
export interface VolumeResult {
  backend: string;
  steps: number;
  seconds: number;
  volume: number;
  /** (V - V0) / V0 at the end, and the largest |V - V0| / V0 at any reading (one every 5 s). Pass: under 1e-5. */
  drift: number;
  worst: number;
  /** Smallest eta - zb at any reading, metres. Pass: >= 0. */
  minDepth: number;
  maxSpeed: number;
  nan: boolean;
  pass: boolean;
  ms: number;
}
export interface WaterStats {
  time: number;
  steps: number;
  forcing: boolean;
  maxSpeed: number;
  /** Mean eta over cells deeper than 1 cm, metres. */
  meanLevel: number;
  /** Cells deeper than 1 cm. */
  wetCells: number;
  minDepth: number;
  maxBreak: number;
  nonFinite: number;
}
/** window.__island.water. The two invariants leave the sea as it was at mount (still, time 0). */
export interface WaterChecks {
  invariantStill: (steps?: number) => Promise<StillResult>;
  invariantVolume: (steps?: number) => Promise<VolumeResult>;
  stats: () => Promise<WaterStats>;
  /** Step the sea this many seconds off the frame loop (faster than real time), then ask for a frame. */
  run: (seconds: number) => Promise<number>;
}

export interface Water {
  api: IslandWater;
  /** Called by the engine before a frame's hooks with the island time that has passed. */
  advance: (seconds: number) => void;
  checks: WaterChecks;
  dispose: () => void;
}

export function mountWater(ctx: IslandContext, spec: WaterSpec): Water {
  const { width, depth } = ctx.slab;
  const nx = spec.grid?.[0] ?? 768;
  const ny = spec.grid?.[1] ?? Math.round((nx * depth) / width);
  const dx = width / nx;
  if (Math.abs(depth / ny - dx) > 1e-6 * dx) throw new Error(`island ${ctx.def.id}: water cells must be square (${nx} x ${ny} over ${width} x ${depth} m)`);
  // The bed at cell centres, as reference.ts resampleBed takes it: bilinear between the heights' samples.
  const bed = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const z = (j + 0.5) * dx - depth / 2;
    for (let i = 0; i < nx; i++) bed[j * nx + i] = ctx.heightAt((i + 0.5) * dx - width / 2, z);
  }
  const upBearing = ctx.def.heights?.meta.up_bearing_deg ?? ctx.def.extent?.upBearingDeg ?? 0;
  const edge = spec.open === null ? 'wall' : 'open';
  const solver = createSolver(ctx.renderer, ctx.backend, {
    nx,
    ny,
    dx,
    bed,
    level: spec.level,
    dt: WATER_DT,
    seaEdge: edge,
    swell: swellOf(spec, upBearing),
    forcing: spec.forcing ?? true,
  });
  const surface = makeSurface(ctx, solver);
  ctx.world.add(surface.mesh);
  mountWalls(ctx, solver, spec);

  let acc = 0;
  let busy = false;
  const advance = (seconds: number): void => {
    if (busy) return;
    acc += seconds;
    let n = Math.round(acc / WATER_DT);
    if (n > MAX_STEPS) {
      n = MAX_STEPS;
      acc = 0;
    } else acc -= n * WATER_DT;
    if (n > 0) solver.step(n);
  };

  // ---- checks (doubles on the CPU, from the textures read back; reference.ts measure and volume)
  const level32 = Math.fround(spec.level);
  const hDry = 1e-4;
  const measure = (H: Float32Array, V: Float32Array) => {
    const m = { maxSpeed: 0, minDepth: Infinity, nonFinite: 0, maxOffLevel: 0, wetCells: 0, wetDeep: 0, levelSum: 0, maxBreak: 0, volume: 0, differing: 0 };
    let vol = 0;
    for (let k = 0; k < nx * ny; k++) {
      const c = 4 * k;
      const eta = H[c];
      if (!Number.isFinite(eta + V[c] + V[c + 1] + V[c + 2] + V[c + 3] + H[c + 1] + H[c + 2])) m.nonFinite++;
      const d = eta - bed[k];
      vol += d;
      if (d < m.minDepth) m.minDepth = d;
      if (d > hDry) {
        m.wetCells++;
        const off = Math.abs(eta - level32);
        if (off > m.maxOffLevel) m.maxOffLevel = off;
      }
      if (d > 0.01) {
        m.wetDeep++;
        m.levelSum += eta;
      }
      if (eta !== (bed[k] < level32 ? level32 : bed[k])) m.differing++;
      const s = Math.max(Math.abs(V[c]), Math.abs(V[c + 1]));
      if (s > m.maxSpeed) m.maxSpeed = s;
      if (H[c + 2] > m.maxBreak) m.maxBreak = H[c + 2];
    }
    m.volume = vol * dx * dx;
    return m;
  };
  const read = async () => {
    const r = await solver.readback();
    return measure(r.H, r.V);
  };
  /** Steps in runs of at most `chunk`, the GPU's queue drained between them. */
  const run = async (steps: number, chunk = 240): Promise<void> => {
    for (let done = 0; done < steps; ) {
      const n = Math.min(chunk, steps - done);
      solver.step(n);
      done += n;
      await solver.flush();
    }
  };
  /** One check at a time, the frame loop's stepping held off, and the sea put back as it was at mount. */
  const guarded = async <T>(fn: () => Promise<T>): Promise<T> => {
    if (busy) throw new Error('water: a check is already running');
    busy = true;
    const forcing = solver.forcing;
    try {
      return await fn();
    } finally {
      solver.setSeaEdge(edge);
      solver.setForcing(forcing);
      solver.reset();
      acc = 0;
      busy = false;
      ctx.requestFrame();
    }
  };
  const checks: WaterChecks = {
    invariantStill: (steps = 72000) =>
      guarded(async () => {
        const t0 = performance.now();
        solver.setForcing(false);
        solver.reset();
        await run(steps);
        const m = await read();
        return {
          backend: ctx.backend,
          steps,
          seconds: steps * WATER_DT,
          wetCells: m.wetCells,
          maxOffLevel: m.maxOffLevel,
          maxSpeed: m.maxSpeed,
          differing: m.differing,
          nonFinite: m.nonFinite,
          pass: m.maxOffLevel === 0 && m.maxSpeed === 0 && m.differing === 0 && m.nonFinite === 0,
          ms: Math.round(performance.now() - t0),
        };
      }),
    invariantVolume: (steps = 72000) =>
      guarded(async () => {
        const t0 = performance.now();
        // reference.test.ts, invariant 2: a closed tank, the level tilted 0.4 m from the middle to the right
        // edge, a 3 m hump 6 m wide dropped in the bay
        solver.setForcing(false);
        solver.setSeaEdge('wall');
        solver.reset({ tilt: 0.4 / (width / 2), x: 0, z: depth / 4, sigma: 6, amp: 3 });
        const first = await read();
        const v0 = first.volume;
        let worst = 0;
        let maxSpeed = 0;
        let minDepth = first.minDepth;
        let nonFinite = first.nonFinite;
        let last = first;
        const every = Math.round(5 / WATER_DT);
        for (let done = 0; done < steps; ) {
          const n = Math.min(every, steps - done);
          await run(n);
          done += n;
          last = await read();
          worst = Math.max(worst, Math.abs(last.volume - v0) / v0);
          maxSpeed = Math.max(maxSpeed, last.maxSpeed);
          minDepth = Math.min(minDepth, last.minDepth);
          nonFinite += last.nonFinite;
        }
        const drift = (last.volume - v0) / v0;
        return {
          backend: ctx.backend,
          steps,
          seconds: steps * WATER_DT,
          volume: v0,
          drift,
          worst,
          minDepth,
          maxSpeed,
          nan: nonFinite > 0 || !Number.isFinite(drift),
          pass: worst < 1e-5 && minDepth >= 0 && nonFinite === 0 && Number.isFinite(drift),
          ms: Math.round(performance.now() - t0),
        };
      }),
    stats: async () => {
      const m = await read();
      return {
        time: solver.time,
        steps: solver.steps,
        forcing: solver.forcing,
        maxSpeed: m.maxSpeed,
        meanLevel: m.wetDeep ? m.levelSum / m.wetDeep : NaN,
        wetCells: m.wetDeep,
        minDepth: m.minDepth,
        maxBreak: m.maxBreak,
        nonFinite: m.nonFinite,
      };
    },
    run: async (seconds) => {
      if (busy) throw new Error('water: a check is running');
      busy = true;
      try {
        await run(Math.round(seconds / WATER_DT));
      } finally {
        busy = false;
        ctx.requestFrame();
      }
      return solver.time;
    },
  };

  const api: IslandWater = {
    surface: solver.H,
    velocity: solver.V,
    bed: solver.B,
    grid: [nx, ny],
    cell: dx,
    level: spec.level,
    get time() {
      return solver.time;
    },
    setForcing: (on) => solver.setForcing(on),
    disturb: (x, z, radius, amplitude) => {
      solver.disturb(x, z, radius, amplitude);
      ctx.requestFrame();
    },
    readback: async () => {
      const r = await solver.readback();
      return { nx, ny, cell: dx, time: solver.time, bed, surface: r.H, velocity: r.V };
    },
  };

  return {
    api,
    advance,
    checks,
    dispose: () => {
      solver.dispose();
      surface.dispose();
    },
  };
}
