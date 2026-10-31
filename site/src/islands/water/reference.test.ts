// The nightly checks of the shallow-water scheme (reference.ts), all in float32.
//   node --test site/src/islands/water/reference.test.ts
//       24 minutes on the Mac Mini with other work running (about 35 ns per cell per step)
//   WATER_FULL=1 node --test site/src/islands/water/reference.test.ts
//       the same, with the 768 x 512 swell run for the whole 20 simulated minutes and the 768 x 512 lake for
//       10 (about 15 minutes more)
//   node --test --test-name-pattern="invariant" site/src/islands/water/reference.test.ts
//       the two invariants alone, 5 minutes
//   WATER_HOLD=2 node --test site/src/islands/water/reference.test.ts
//       the same with the breaking memory on (reference.ts THE BREAKING MEMORY; Australia's sea runs it at 2)
// Each test prints what it measured as a diagnostic line, so a pass still shows its numbers. The bed is read
// from ../australia/ when a test starts, and the line beginning "bed:" says which one it was.

// @ts-ignore node built-ins: the site carries no @types/node
import { test } from 'node:test';
// @ts-ignore
import assert from 'node:assert/strict';
// @ts-ignore
import { readFileSync } from 'node:fs';
// @ts-ignore
import { createHash } from 'node:crypto';
import * as W from './reference.ts';

const FULL = (globalThis as any).process?.env?.WATER_FULL === '1';
/** WATER_HOLD=s runs the full-bay tests and the invariants with the breaking memory on (hold = s seconds). */
const HOLD = Number((globalThis as any).process?.env?.WATER_HOLD ?? 0);
const g = W.GRAVITY;
const WIDTH = 900;

function loadBed(nx: number, ny: number): Float32Array {
  const meta = JSON.parse(readFileSync(new URL('../australia/heights.json', import.meta.url), 'utf8'));
  const buf = readFileSync(new URL('../australia/heights.bin', import.meta.url));
  return W.resampleBed(new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2), meta, nx, ny);
}

/** Which bed the numbers below were measured on. */
function bedLabel(): string {
  const meta = JSON.parse(readFileSync(new URL('../australia/heights.json', import.meta.url), 'utf8'));
  const sha = createHash('sha256').update(readFileSync(new URL('../australia/heights.bin', import.meta.url))).digest('hex');
  return `bed: australia/heights.bin ${meta.width} x ${meta.height}, ${meta.min_m} to ${meta.max_m} m, sha256 ${sha.slice(0, 12)}`;
}

function bay(nx: number, params: Partial<W.Params>): W.Sim {
  const ny = (nx * 2) / 3;
  return W.createSim(loadBed(nx, ny), nx, ny, WIDTH / nx, { level: W.RECORD_LEVEL, hold: HOLD, ...params });
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------------------------------------
// Invariant 1: still water over uneven ground stays flat.
// ---------------------------------------------------------------------------------------------------------
function lakeAtRest(nx: number, seconds: number): { wet: number; m: W.Measure; differing: number } {
  const sim = bay(nx, { seaEdge: 'open', dt: 1 / 60 });
  const level = sim.uniforms.level;
  W.run(sim, seconds);
  let wet = 0;
  let differing = 0;
  for (let k = 0; k < sim.bed.length; k++) {
    if (sim.bed[k] < level) {
      wet++;
      if (sim.H[4 * k] !== level) differing++;
    } else if (sim.H[4 * k] !== sim.bed[k]) differing++;
  }
  return { wet, m: W.measure(sim), differing };
}

test('invariant 1: still water at -0.14 m over the real bed, sea edge open, 10 minutes: nothing moves', (t: any) => {
  t.diagnostic(bedLabel());
  for (const [nx, seconds] of [
    [384, 600],
    [768, FULL ? 600 : 60],
  ]) {
    const r = lakeAtRest(nx, seconds);
    t.diagnostic(
      `${nx} x ${(nx * 2) / 3}, ${seconds} s: ${r.wet} wet cells; max |eta - level| = ${r.m.maxOffLevel} m; max speed = ${r.m.maxSpeed} m/s; cells whose bits changed: ${r.differing}`,
    );
    assert.equal(r.m.maxOffLevel, 0);
    assert.equal(r.m.maxSpeed, 0);
    assert.equal(r.differing, 0);
    assert.equal(r.m.nonFinite, 0);
  }
});

// ---------------------------------------------------------------------------------------------------------
// Invariant 2: with the forcing off, volume holds.
// ---------------------------------------------------------------------------------------------------------
test('invariant 2: closed tank, a 3 m hump dropped in the bay on a tilted surface, 10 minutes: volume holds', (t: any) => {
  const sim = bay(384, { seaEdge: 'wall', dt: 1 / 60 });
  const level = sim.uniforms.level;
  W.setSurface(sim, (x, z) => level + (0.4 * x) / 450 + 3 * Math.exp(-(x * x + (z - 150) * (z - 150)) / (2 * 6 * 6)));
  const v0 = W.volume(sim);
  const capped0 = W.counters.capped;
  let worst = 0;
  let maxSpeed = 0;
  let minDepth = Infinity;
  let nonFinite = 0;
  for (let s = 0; s < 120; s++) {
    W.run(sim, 5);
    const m = W.measure(sim);
    worst = Math.max(worst, Math.abs(W.volume(sim) - v0) / v0);
    maxSpeed = Math.max(maxSpeed, m.maxSpeed);
    minDepth = Math.min(minDepth, m.minDepth);
    nonFinite += m.nonFinite;
  }
  const drift = (W.volume(sim) - v0) / v0;
  t.diagnostic(
    `volume ${v0.toFixed(0)} m3; drift after 10 min ${drift.toExponential(2)}, worst ${worst.toExponential(2)} of the volume (bar 1e-5); max speed ${maxSpeed.toFixed(2)} m/s; least depth ${minDepth} m; faces at the CFL ceiling ${W.counters.capped - capped0}`,
  );
  // The float32 floor: each cell's eta is rounded once a step, by up to half a unit in its last place (3e-8 m
  // for |eta| under 1 m, 1.2e-7 m at 3 m). The drift is exactly the sum of those roundings. In deep water they
  // cancel; nine tenths of what is left comes from cells under 1 mm deep, where an outflow too small to
  // register on the film's own cell still adds to the lower cell it drains into (measured over 5 minutes of
  // this case). It comes to about 1e-9 of the volume a minute.
  assert.ok(worst < 1e-5, `volume drifted by ${worst}`);
  assert.ok(minDepth >= 0, `negative depth ${minDepth}`);
  assert.equal(nonFinite, 0);
  assert.equal(W.counters.capped - capped0, 0);
});

// ---------------------------------------------------------------------------------------------------------
// The swell of the record, up the beach and back.
// ---------------------------------------------------------------------------------------------------------
interface SwellReport {
  maxSpeed: number;
  minDepth: number;
  nonFinite: number;
  capped: number;
  convex: number;
  highestWet: number;
  ledger: number;
  hsEdge: number;
  hsMid: number;
  hsShoalMax: number;
  hsShallow: number;
  ripple: number;
  /** The same spread taken from the rows' raw wave heights (shoaling left in). */
  rippleRaw: number;
  levelEarly: number;
  levelLate: number;
  setup: number;
  breakingShallowShare: number;
  roughOffshore: number;
  runupMax: number;
  runupMin: number;
  runupVertical: number;
  runupPeriod: number;
  runupCycles: number;
  borePeriod: number;
  parkedCells: number;
  /** Cells that would be parked but are still draining. */
  drainingCells: number;
  beachFilm: number;
}

function swellRun(nx: number, seconds: number, dt: number): SwellReport {
  const sim = bay(nx, { seaEdge: 'open', dt, swell: W.recordSwell() });
  const { ny, dx, bed } = sim;
  const n = nx * ny;
  const level = sim.uniforms.level;
  const capped0 = W.counters.capped;
  const convex0 = W.counters.convex;
  const v0 = W.volume(sim);
  // The transect: the column whose beach is widest (an unbroken rise from the waterline to +3.5 m) with open
  // water for 150 m seaward of it.
  let ti = 0;
  let tj = 0;
  let best = -1;
  for (let i = 8; i < nx - 8; i++) {
    let js = -1;
    for (let j = 0; j < ny; j++) {
      if (bed[j * nx + i] < level) {
        js = j;
        break;
      }
    }
    if (js < 0) continue;
    let open = true;
    for (let j = js; j < Math.min(ny, js + Math.round(150 / dx)); j++) if (bed[j * nx + i] >= level) open = false;
    if (!open) continue;
    let c = 0;
    for (let j = js - 1; j > 0; j--) {
      const z = bed[j * nx + i];
      if (z < 3.5 && z >= bed[(j + 1) * nx + i] - 0.02) c++;
      else break;
    }
    if (c > best) {
      best = c;
      ti = i;
      tj = js;
    }
  }
  // A gauge at the transect's still waterline: its depth, four times a second.
  const gauge = tj * nx + ti;
  const gaugeDepth: number[] = [];
  const offshore: number[] = [];
  for (let k = 0; k < n; k++) if (level - bed[k] > 3) offshore.push(k);
  const sum1 = new Float64Array(n);
  const sum2 = new Float64Array(n);
  let samples = 0;
  const statsFrom = Math.min(120, seconds / 3);
  const r: SwellReport = {
    maxSpeed: 0,
    minDepth: Infinity,
    nonFinite: 0,
    capped: 0,
    convex: 0,
    highestWet: -Infinity,
    ledger: 0,
    hsEdge: 0,
    hsMid: 0,
    hsShoalMax: 0,
    hsShallow: 0,
    ripple: 0,
    rippleRaw: 0,
    levelEarly: 0,
    levelLate: 0,
    setup: 0,
    breakingShallowShare: 0,
    roughOffshore: 0,
    runupMax: -Infinity,
    runupMin: Infinity,
    runupVertical: -Infinity,
    runupPeriod: 0,
    runupCycles: 0,
    borePeriod: 0,
    parkedCells: 0,
    drainingCells: 0,
    beachFilm: 0,
  };
  const runup: number[] = [];
  const levels: number[] = [];
  let brkShallow = 0;
  let brkDeep = 0;
  const everWet = new Uint8Array(n);
  const steps = Math.round(seconds / dt);
  const every = (s: number): number => Math.round(s / dt);
  for (let s = 1; s <= steps; s++) {
    W.step(sim);
    const time = s * dt;
    if (s % every(0.25) === 0 && time >= statsFrom) {
      // The landward-most cell of the transect under more than 1 cm of water, as metres up the beach.
      let jr = ny - 1;
      for (let j = 0; j < ny; j++) {
        const k = j * nx + ti;
        if (sim.H[4 * k] - bed[k] > 0.01) {
          jr = j;
          break;
        }
      }
      runup.push((tj - jr) * dx);
      if (bed[jr * nx + ti] > r.runupVertical) r.runupVertical = bed[jr * nx + ti];
      gaugeDepth.push(sim.H[4 * gauge] - bed[gauge]);
    }
    if (s % every(0.5) === 0 && time >= statsFrom) {
      samples++;
      for (let k = 0; k < n; k++) {
        const e = sim.H[4 * k];
        sum1[k] += e;
        sum2[k] += e * e;
        const b = smoothstep(0.06, 0.25, sim.H[4 * k + 2]);
        if (b > 0) {
          if (level - bed[k] < 3.5) brkShallow += b;
          else brkDeep += b;
        }
      }
    }
    if (s % every(1) === 0) {
      let m = 0;
      for (const k of offshore) m += sim.H[4 * k];
      levels.push(m / offshore.length - level);
      for (let k = 0; k < n; k++) {
        if (sim.H[4 * k] - bed[k] > 0.01) {
          everWet[k] = 1;
          if (bed[k] > r.highestWet) r.highestWet = bed[k];
        }
      }
    }
    if (s % every(2) === 0) {
      const m = W.measure(sim);
      r.maxSpeed = Math.max(r.maxSpeed, m.maxSpeed);
      r.minDepth = Math.min(r.minDepth, m.minDepth);
      r.nonFinite += m.nonFinite;
    }
  }
  r.capped = W.counters.capped - capped0;
  r.convex = W.counters.convex - convex0;
  r.ledger = Math.abs(W.volume(sim) - v0 + sim.outflow) / v0;
  // Wave height (4 x the standard deviation of eta) by row: the median over cells with still water.
  const hsRow: number[] = [];
  const depthRow: number[] = [];
  const meanRow: number[] = [];
  for (let j = 0; j < ny; j++) {
    const hs: number[] = [];
    const dp: number[] = [];
    const mn: number[] = [];
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (level - bed[k] > 0.3) {
        const mean = sum1[k] / samples;
        hs.push(4 * Math.sqrt(Math.max(0, sum2[k] / samples - mean * mean)));
        dp.push(level - bed[k]);
        mn.push(mean - level);
      }
    }
    const med = (a: number[]): number => a.sort((p, q) => p - q)[a.length >> 1];
    hsRow.push(hs.length > nx / 2 ? med(hs) : NaN);
    depthRow.push(hs.length > nx / 2 ? med(dp) : NaN);
    meanRow.push(hs.length > nx / 2 ? med(mn) : NaN);
  }
  let lo = Infinity;
  let hi = -Infinity;
  let loRaw = Infinity;
  let hiRaw = -Infinity;
  for (let j = 0; j < ny; j++) {
    if (!(depthRow[j] > 0)) continue;
    if (j >= ny - 1 - Math.round(20 / dx)) r.hsEdge = Math.max(r.hsEdge, hsRow[j]);
    if (depthRow[j] > 3.2 && hsRow[j] > r.hsShoalMax) r.hsShoalMax = hsRow[j];
    if (depthRow[j] < 1 && (r.hsShallow === 0 || depthRow[j] > 0.6)) {
      r.hsShallow = hsRow[j];
      r.setup = meanRow[j];
    }
    if (depthRow[j] > 5) {
      // Green's law, H h^(1/4) = constant along a ray (these equations have no dispersion; the test of the long
      // bump below holds it): the bed falls from 5 m to 16 m toward the sea edge since 1ef0775, and the swell
      // shoals smoothly across it (1.80 m at 16.4 m, 2.24 m at 5 m, no row out of order), which the raw rows read
      // as a 25% spread at hold 0. A node of a locked wave is a dip in H h^(1/4).
      const green = hsRow[j] * Math.pow(depthRow[j], 0.25);
      lo = Math.min(lo, green);
      hi = Math.max(hi, green);
      loRaw = Math.min(loRaw, hsRow[j]);
      hiRaw = Math.max(hiRaw, hsRow[j]);
    }
    if (Math.abs(depthRow[j] - 5) < 0.2) r.hsMid = hsRow[j];
  }
  // A wave locked between the sea edge and the beach would leave nodes: rows of low wave height in deep water,
  // once shoaling is taken out.
  r.ripple = (hi - lo) / (0.5 * (hi + lo));
  r.rippleRaw = (hiRaw - loRaw) / (0.5 * (hiRaw + loRaw));
  const mean = (a: number[]): number => a.reduce((p, q) => p + q, 0) / a.length;
  const third = Math.floor((levels.length - statsFrom) / 3);
  r.levelEarly = mean(levels.slice(statsFrom, statsFrom + third));
  r.levelLate = mean(levels.slice(levels.length - third));
  r.breakingShallowShare = brkShallow / (brkShallow + brkDeep);
  // Grid-scale roughness in deep water (still depth over 4.5 m): the surface less the mean of its four neighbours,
  // as a share of the swell. A smooth swell gives (k dx)^2 / 4; two-cell noise gives order 1.
  {
    let a = 0;
    let b = 0;
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        const deep = (q: number): boolean => level - bed[q] > 4.5;
        if (!(deep(k) && deep(k - 1) && deep(k + 1) && deep(k - nx) && deep(k + nx))) continue;
        const H = sim.H;
        const lap = H[4 * k] - 0.25 * (H[4 * (k - 1)] + H[4 * (k + 1)] + H[4 * (k - nx)] + H[4 * (k + nx)]);
        a += lap * lap;
        b += (H[4 * k] - level) * (H[4 * k] - level);
      }
    }
    r.roughOffshore = Math.sqrt(a / b);
  }
  // Run-up on the transect.
  const sorted = runup.slice().sort((p, q) => p - q);
  r.runupMax = sorted[sorted.length - 1];
  r.runupMin = sorted[0];
  // Rises of a series: counted when it has fallen by `swing` from its last high and then climbed as far again.
  const rises = (a: number[], swing: number): number => {
    let count = 0;
    let rising = false;
    let turn = a[0];
    for (const x of a) {
      if (rising) {
        if (x > turn) turn = x;
        else if (x < turn - swing) {
          rising = false;
          turn = x;
        }
      } else if (x < turn) turn = x;
      else if (x > turn + swing) {
        rising = true;
        turn = x;
        count++;
      }
    }
    return count;
  };
  // Bores at the still waterline (a 5 cm rise of depth), and the slower travel of the water's edge up and down
  // the beach (3 m, or a cell and a half).
  r.borePeriod = (gaugeDepth.length * 0.25) / Math.max(1, rises(gaugeDepth, 0.05));
  r.runupCycles = rises(runup, Math.max(3, 1.5 * dx));
  r.runupPeriod = (runup.length * 0.25) / Math.max(1, r.runupCycles);
  // The swell stops; five minutes later nothing may be parked on the slope. A cell is parked if it holds more
  // than 5 mm above the tide level's reach, a neighbour's surface lies more than 1 cm below its own, and its water
  // is not moving: no face of it carries 1e-4 m2/s (a 5 mm film at 2 cm/s). On this bed the run-up fills a hollow
  // behind the east end of the beach (x 370 m, z -45 m) whose outlet still runs at five minutes: 3 to 39 cells
  // there by the old count, each face carrying 8e-4 m2/s or more (hold 0 and 2, both grids), all gone by ten
  // minutes at 384 x 256. Those are counted as draining.
  for (const w of sim.params.swell) w.amp = 0;
  W.run(sim, 300);
  let film = 0;
  let beach = 0;
  for (let j = 1; j < ny - 1; j++) {
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (!everWet[k] || bed[k] < level + 0.3) continue;
      const d = sim.H[4 * k] - bed[k];
      beach++;
      film += d;
      if (d <= 0.005) continue;
      const e = sim.H[4 * k];
      const lower = (q: number): boolean => sim.H[4 * q] < e - 0.01;
      if (!(lower(k - 1) || lower(k + 1) || lower(k - nx) || lower(k + nx))) continue;
      const V = sim.V;
      const q = Math.max(Math.abs(V[4 * k + 2]), Math.abs(V[4 * k - 2]), Math.abs(V[4 * k + 3]), Math.abs(V[4 * (k - nx) + 3]));
      if (q < 1e-4) r.parkedCells++;
      else r.drainingCells++;
    }
  }
  r.beachFilm = beach ? film / beach : 0;
  {
    const m = W.measure(sim);
    r.nonFinite += m.nonFinite;
    r.minDepth = Math.min(r.minDepth, m.minDepth);
  }
  return r;
}

function checkSwell(t: any, nx: number, seconds: number, dt: number): void {
  t.diagnostic(bedLabel());
  const r = swellRun(nx, seconds, dt);
  t.diagnostic(
    `${nx} x ${(nx * 2) / 3}, ${seconds / 60} min at dt = 1/${Math.round(1 / dt)}: max speed ${r.maxSpeed.toFixed(2)} m/s; faces at the CFL ceiling ${r.capped}; advection weights scaled back ${r.convex} times; least depth ${r.minDepth} m; non-finite ${r.nonFinite}`,
  );
  t.diagnostic(
    `wave height (4 sigma): ${r.hsEdge.toFixed(2)} m at the sea edge, ${r.hsMid.toFixed(2)} m over 5 m of water, at most ${r.hsShoalMax.toFixed(2)} m before the break, ${r.hsShallow.toFixed(2)} m over 0.7 m; rows in deep water differ by ${(100 * r.ripple).toFixed(1)} % as H h^(1/4) (${(100 * r.rippleRaw).toFixed(1)} % raw)`,
  );
  t.diagnostic(
    `mean level in deep water: ${(100 * r.levelEarly).toFixed(2)} cm then ${(100 * r.levelLate).toFixed(2)} cm above the tide level; set-up near the shore ${(100 * r.setup).toFixed(1)} cm; volume ledger off by ${r.ledger.toExponential(1)}`,
  );
  t.diagnostic(
    `breaking: ${(100 * r.breakingShallowShare).toFixed(1)} % of the measure falls in under 3.5 m of still water; deep-water roughness ${r.roughOffshore.toFixed(4)} (a smooth swell: ${(((0.084 * WIDTH) / nx) ** 2 / 4).toFixed(4)})`,
  );
  t.diagnostic(
    `run-up on the widest beach: the water's edge (1 cm) moves between ${r.runupMin.toFixed(1)} and ${r.runupMax.toFixed(1)} m landward of the still waterline, reaching bed at ${r.runupVertical.toFixed(2)} m, up and back ${r.runupCycles} times, once every ${r.runupPeriod.toFixed(0)} s (the sets); a bore passes the still waterline every ${r.borePeriod.toFixed(1)} s; highest bed ever under 1 cm of water anywhere ${r.highestWet.toFixed(2)} m`,
  );
  t.diagnostic(
    `five minutes after the swell stops: ${r.parkedCells} cells parked on a slope (${r.drainingCells} still draining); mean film on the beach ${(1000 * r.beachFilm).toFixed(2)} mm`,
  );
  assert.equal(r.nonFinite, 0);
  assert.ok(r.minDepth >= 0, `negative depth ${r.minDepth}`);
  assert.equal(r.capped, 0, 'the CFL ceiling was reached');
  assert.ok(r.maxSpeed < 12, `max speed ${r.maxSpeed}`);
  // The ledger is eta's own float32 rounding (the next test proves it to 1e-12), and on this bed nearly all of it is
  // in films 0.1 to 1 mm deep on the beach and the rocks, where a float32 surface over a bed at 1 to 4.5 m is too
  // coarse to register a film's slow outflow while the lower cell it drains into registers it: 384 x 256 over
  // 20 minutes 1.5e-6 at hold 0 (1.53e-6 of it in those films, under 2e-8 in water deeper than 1 cm) and 3.0e-6
  // with the breaking memory (hold 2), whose higher set-up (29 cm against 15) wets more film over beds above 1 m.
  // About 6 m3 of a 2e6 m3 bay over 20 minutes; the open edge takes it out. (1e-6 held on the bed before 1ef0775.)
  assert.ok(r.ledger < 1e-5, `volume ledger ${r.ledger}`);
  // The swell arrives as recorded and is still whole where the water is 5 m deep.
  assert.ok(Math.abs(r.hsEdge / W.RECORD_HS - 1) < 0.1, `wave height at the sea edge ${r.hsEdge}`);
  assert.ok(r.hsMid > 0.9 * W.RECORD_HS, `wave height over 5 m ${r.hsMid}`);
  // It shoals, then breaks: higher before the break than at the edge, and well under that in the shallows.
  assert.ok(r.hsShoalMax > r.hsEdge, 'no shoaling');
  assert.ok(r.hsShallow < 0.7 * r.hsShoalMax, 'no breaking');
  assert.ok(r.breakingShallowShare > 0.85, `breaking in deep water: ${r.breakingShallowShare}`);
  // No wave locked between the edge and the beach, no creep of the level, no grid-scale chop.
  assert.ok(r.ripple < 0.15, `rows of deep water differ by ${r.ripple}`);
  // Creep is judged over 10 minutes or more: the mean level in deep water carries the bay's surf beat, +-3 cm at
  // about 110 s (the record's wave groups: 8.65 s against 8.0 and 9.3 s), fading to +-1 cm by 10 minutes, so
  // thirds of 67 s in a 5-minute run fall on its phases (768 x 512, 5 minutes, hold 0: 2.35 cm then 0.93 cm; the
  // 20-minute 384 x 256 run 0.13 then 0.19).
  if (seconds >= 600) assert.ok(Math.abs(r.levelLate - r.levelEarly) < 0.01, `level crept ${r.levelLate - r.levelEarly}`);
  assert.ok(Math.abs(r.levelLate) < 0.03, `level off by ${r.levelLate}`);
  assert.ok(r.roughOffshore < 0.05, `deep-water roughness ${r.roughOffshore}`);
  // Up the beach and back, and never up the cliff or onto a stack (their beds stand above 6 m).
  assert.ok(r.runupMax - r.runupMin > 8, `run-up excursion ${r.runupMax - r.runupMin}`);
  assert.ok(r.runupCycles >= seconds / 150, `the water's edge went up and back ${r.runupCycles} times`);
  assert.ok(r.borePeriod > 7 && r.borePeriod < 12, `a bore every ${r.borePeriod} s`);
  assert.ok(r.highestWet < 6, `water reached a bed at ${r.highestWet} m`);
  assert.equal(r.parkedCells, 0);
}

test('swell of the record, 384 x 256, 20 minutes: shoals, breaks, runs up, drains back, level holds', (t: any) => {
  checkSwell(t, 384, 1200, 1 / 60);
});

test(`swell of the record, 768 x 512, ${FULL ? 20 : 5} minutes`, (t: any) => {
  checkSwell(t, 768, FULL ? 1200 : 300, 1 / 60);
});

// What moves the volume: every cell's rounding of its own update, eta - dt (net) / dx, and nothing else. The stored
// discharges make every face's flux the same number for both its cells, so the sum of what each cell should have
// gained, taken exactly, is what came through the sea edge; the ledger less the sum of the roundings is zero
// but for the doubles' own summing.
test('the volume ledger is the float32 rounding of eta and nothing else (192 x 128, the record\'s swell, 5 minutes)', (t: any) => {
  const sim = bay(192, { seaEdge: 'open', dt: 1 / 60, swell: W.recordSwell() });
  const { nx, ny, bed } = sim;
  const v0 = W.volume(sim);
  const dtdx = sim.uniforms.dt / sim.dx;
  let rounding = 0;
  let deep = 0;
  for (let s = 0; s < 18000; s++) {
    W.step(sim);
    const Hn = sim.H;
    const Ho = sim.H2;
    const V = sim.V;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const c = 4 * k;
        const net = V[c + 2] - (i > 0 ? V[c - 2] : 0) + (V[c + 3] - (j > 0 ? V[c - 4 * nx + 3] : 0));
        const err = Hn[c] - Ho[c] + dtdx * net;
        rounding += err;
        if (Hn[c] - bed[k] > 0.01) deep += err;
      }
    }
  }
  const scale = (sim.dx * sim.dx) / v0;
  const ledger = (W.volume(sim) - v0 + sim.outflow) / v0;
  t.diagnostic(
    `ledger ${ledger.toExponential(3)} of the volume; the cells' own roundings sum to ${(rounding * scale).toExponential(3)} (${(deep * scale).toExponential(1)} of it in water deeper than 1 cm); the two differ by ${Math.abs(ledger - rounding * scale).toExponential(1)}`,
  );
  assert.ok(Math.abs(ledger - rounding * scale) < 1e-12, 'the volume moved by something other than rounding');
  assert.ok(Math.abs(deep * scale) < 1e-7, 'rounding beyond the films');
});

test('twice the step (384 x 256 at dt = 1/30, 5 minutes) is still clear of the CFL ceiling', (t: any) => {
  const sim = bay(384, { seaEdge: 'open', dt: 1 / 30, swell: W.recordSwell() });
  const capped0 = W.counters.capped;
  let maxSpeed = 0;
  let nonFinite = 0;
  let minDepth = Infinity;
  for (let s = 0; s < 60; s++) {
    W.run(sim, 5);
    const m = W.measure(sim);
    maxSpeed = Math.max(maxSpeed, m.maxSpeed);
    nonFinite += m.nonFinite;
    minDepth = Math.min(minDepth, m.minDepth);
  }
  t.diagnostic(`max speed ${maxSpeed.toFixed(2)} m/s against a ceiling of ${sim.uniforms.ucap.toFixed(1)} m/s; faces at the ceiling ${W.counters.capped - capped0}`);
  assert.equal(nonFinite, 0);
  assert.ok(minDepth >= 0);
  assert.equal(W.counters.capped - capped0, 0);
});

// ---------------------------------------------------------------------------------------------------------
// Analytic cases.
// ---------------------------------------------------------------------------------------------------------
test('dam-break onto a dry slope (frictionless) follows the Ritter solution in the falling frame', (t: any) => {
  // A reservoir 1 m deep on a bed rising at 1 in 20, let go at x = 80 m. In the frame falling down the slope
  // the flow is Ritter's: h = (2 c0 - xi / t)^2 / (9 g) for -c0 t < xi < 2 c0 t, xi = x - 80 + g S t^2 / 2.
  const dx = 0.1;
  const nx = 1200;
  const ny = 3;
  const S = 0.05;
  const xd = 80;
  const bed = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) bed[j * nx + i] = S * ((i + 0.5) * dx - xd);
  const sim = W.createSim(bed, nx, ny, dx, { level: -100, dt: 0.002, manning: 0 });
  for (let k = 0; k < nx * ny; k++) if (((k % nx) + 0.5) * dx < xd) sim.H[4 * k] = Math.fround(bed[k] + 1);
  const c0 = Math.sqrt(g);
  const capped0 = W.counters.capped;
  for (const T of [2, 4]) {
    W.run(sim, T - sim.time);
    const time = sim.time;
    let l1 = 0;
    let released = 0;
    let front = 0;
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * dx;
      const xi = x - xd + 0.5 * g * S * time * time;
      const exact = xi < -c0 * time ? 1 : xi > 2 * c0 * time ? 0 : (2 * c0 - xi / time) ** 2 / (9 * g);
      const h = sim.H[4 * (nx + i)] - bed[nx + i];
      if (x > 30) {
        l1 += Math.abs(h - exact) * dx;
        released += Math.abs(1 - exact) * dx;
      }
      if (h > 1e-3) front = x + dx / 2;
    }
    // Ritter's tip is a film: where it is 2 cm deep is the fair place to compare a front.
    const at = (depth: number): number => xd + (2 * c0 - Math.sqrt(9 * g * depth)) * time - 0.5 * g * S * time * time;
    t.diagnostic(
      `t = ${time.toFixed(1)} s: depth error (L1) ${(100 * l1 / released).toFixed(2)} % of the water released; front (1 mm) at ${front.toFixed(1)} m; exact: 2 cm deep at ${at(0.02).toFixed(1)} m, 1 mm at ${at(0.001).toFixed(1)} m, tip ${at(0).toFixed(1)} m`,
    );
    assert.ok(l1 / released < 0.02, `depth error ${l1 / released}`);
    assert.ok(front > xd && Math.abs(front - at(0.02)) < 0.2 * (at(0.02) - xd), `front at ${front}`);
  }
  assert.equal(W.counters.capped - capped0, 0);
  assert.ok(W.measure(sim).minDepth >= 0);
});

test('without the advection terms the same dam-break is wrong (what they are for)', (t: any) => {
  const dx = 0.1;
  const nx = 1200;
  const ny = 3;
  const bed = new Float32Array(nx * ny);
  const run = (advection: boolean): number => {
    const sim = W.createSim(bed, nx, ny, dx, { level: -100, dt: 0.002, manning: 0, advection });
    for (let k = 0; k < nx * ny; k++) if (((k % nx) + 0.5) * dx < 80) sim.H[4 * k] = 1;
    W.run(sim, 2);
    let l1 = 0;
    let released = 0;
    const c0 = Math.sqrt(g);
    for (let i = 300; i < nx; i++) {
      const xi = (i + 0.5) * dx - 80;
      const exact = xi < -c0 * 2 ? 1 : xi > 4 * c0 ? 0 : (2 * c0 - xi / 2) ** 2 / (9 * g);
      l1 += Math.abs(sim.H[4 * (nx + i)] - exact) * dx;
      released += Math.abs(1 - exact) * dx;
    }
    return l1 / released;
  };
  const withAdvection = run(true);
  const without = run(false);
  t.diagnostic(
    `flat bed, t = 2 s: depth error (L1) ${(100 * withAdvection).toFixed(2)} % of the water released with advection, ${(100 * without).toFixed(1)} % without (it comes out as a 0.5 m shelf moving at 2.2 m/s)`,
  );
  assert.ok(withAdvection < 0.02 && without > 5 * withAdvection);
});

test('a small pulse over a long submerged bump: Green\'s law and the travel time', (t: any) => {
  // 4 m of water, a bump 2 m high with 100 m ramps and a 100 m top. A 1 cm pulse crosses it.
  const dx = 0.5;
  const nx = 1600;
  const ny = 3;
  const depthAt = (x: number): number => {
    const ramp = (a: number, b: number): number => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (x - a) / (b - a))));
    return 4 - 2 * (ramp(300, 400) - ramp(500, 600));
  };
  const bed = new Float32Array(nx * ny);
  for (let k = 0; k < nx * ny; k++) bed[k] = -depthAt(((k % nx) + 0.5) * dx);
  const a = 0.01;
  const x0 = 150;
  const pulse = (x: number): number => a * Math.exp(-((x - x0) ** 2) / 200);
  for (const gate of [null, W.DEFAULTS.gate]) {
    const sim = W.createSim(bed, nx, ny, dx, { level: 0, dt: 0.02, manning: 0, gate });
    for (let k = 0; k < nx * ny; k++) {
      const i = k % nx;
      sim.H[4 * k] = Math.fround(pulse((i + 0.5) * dx));
      const u = Math.sqrt(g / 4) * pulse((i + 1) * dx);
      sim.V[4 * k] = Math.fround(u);
      sim.V[4 * k + 2] = Math.fround(4 * u);
    }
    const probes = [450.25, 700.25].map((x) => ({ x, i: Math.round(x / dx - 0.5), crest: 0, at: 0 }));
    while (sim.time < 130) {
      W.step(sim);
      for (const p of probes) {
        const e = sim.H[4 * (nx + p.i)];
        if (e > p.crest) {
          p.crest = e;
          p.at = sim.time;
        }
      }
    }
    for (const p of probes) {
      let travel = 0;
      for (let q = 0; q < 20000; q++) travel += (p.x - x0) / 20000 / Math.sqrt(g * depthAt(x0 + ((p.x - x0) * (q + 0.5)) / 20000));
      const green = a * Math.pow(4 / depthAt(p.x), 0.25);
      t.diagnostic(
        `${gate ? 'gate shut (linear)' : 'no gate (nonlinear)'}, x = ${p.x} m over ${depthAt(p.x)} m: crest ${(1000 * p.crest).toFixed(3)} mm against Green's ${(1000 * green).toFixed(3)} mm; arrives at ${p.at.toFixed(2)} s against ${travel.toFixed(2)} s`,
      );
      assert.ok(Math.abs(p.crest / green - 1) < 0.02);
      assert.ok(Math.abs(p.at / travel - 1) < 0.01);
    }
    let back = 0;
    for (let i = 0; i < 500; i++) back = Math.max(back, Math.abs(sim.H[4 * (nx + i)]));
    assert.ok(back < 0.02 * a, `the bump sent back ${back / a} of the pulse`);
  }
});

test('the open edge: a pulse sent at it leaves, and a swell enters at its own height', (t: any) => {
  const dx = 1.171875;
  const nx = 3;
  const ny = 512;
  const bed = new Float32Array(nx * ny).fill(-7.5);
  for (const amp of [0.05, 0.8]) {
    const sim = W.createSim(bed, nx, ny, dx, { level: 0, dt: 1 / 60, manning: 0, seaEdge: 'open' });
    const zc = 400;
    const pulse = (z: number): number => amp * Math.exp(-((z - zc) ** 2) / 450);
    for (let k = 0; k < nx * ny; k++) {
      const j = Math.floor(k / nx);
      const e = pulse((j + 0.5) * dx);
      sim.H[4 * k] = Math.fround(e);
      sim.H[4 * k + 1] = Math.fround(e);
      const v = Math.sqrt(g / 7.5) * pulse((j + 1) * dx);
      sim.V[4 * k + 1] = Math.fround(v);
      sim.V[4 * k + 3] = Math.fround(7.5 * v);
    }
    W.run(sim, 45);
    let left = 0;
    for (let j = 0; j < ny; j++) left = Math.max(left, Math.abs(sim.H[4 * (j * nx + 1)]));
    t.diagnostic(`a ${amp} m pulse through the edge: ${(100 * left / amp).toFixed(2)} % of it left in the channel`);
    assert.ok(left < 0.03 * amp);
  }
  for (const amp of [0.1, 0.89]) {
    const sim = W.createSim(bed, nx, ny, dx, {
      level: 0,
      dt: 1 / 60,
      manning: 0,
      seaEdge: 'open',
      rampSeconds: 10,
      swell: [{ amp, period: 8.65, dirDeg: 0, phase: 0 }],
    });
    const jp = ny - 1 - Math.round(150 / dx);
    let hi = -Infinity;
    let lo = Infinity;
    while (sim.time < 60) {
      W.step(sim);
      if (sim.time > 35) {
        const e = sim.H[4 * (jp * nx + 1)];
        hi = Math.max(hi, e);
        lo = Math.min(lo, e);
      }
    }
    t.diagnostic(`a ${amp} m swell, 150 m in from the edge: crest ${hi.toFixed(4)} m, trough ${lo.toFixed(4)} m`);
    // The upwind rule's damping grows with the swell: about 3% of a 0.89 m swell over 150 m of 1.17 m cells.
    assert.ok(Math.abs((hi - lo) / (2 * amp) - 1) < 0.05);
  }
});

// The breaking memory, on a section like the lookout's at x = 300 (a bar 1.9 m deep, a trough of 3.4 m, a terrace of
// 2.5 m, a 1:8 beach): the record's swell breaks on the bar; without the memory the gate shuts over the terrace, where
// the crests stand only 0.15 of the depth, and the bores turn back into a smooth swell: nothing breaks on the terrace.
function terraceRun(hold: number, hs: number): { held: number; inner: number; brk98: number; hsIn: number; hsOut: number } {
  const dx = 0.78125;
  const nx = 3;
  const ny = 420;
  const level = -0.14;
  const bed = new Float32Array(nx * ny);
  const depthAt = (d: number): number => {
    // d: metres out from the still waterline
    if (d < 22) return d / 8;
    if (d < 100) return 2.5;
    if (d < 115) return 2.5 + (0.9 * (d - 100)) / 15;
    if (d < 140) return 3.4;
    if (d < 165) return 3.4 - (1.5 * (d - 140)) / 25;
    if (d < 180) return 1.9;
    if (d < 260) return 1.9 + (4.1 * (d - 180)) / 80;
    return 6;
  };
  const jw = 20;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) bed[j * nx + i] = Math.fround(level - depthAt((j - jw) * dx));
  const sim = W.createSim(bed, nx, ny, dx, { level, dt: 1 / 120, seaEdge: 'open', gate: [0.25, 0.45], hold, swell: W.recordSwell(hs) });
  const rowAt = (d: number): number => jw + Math.round(d / dx);
  let held = 0;
  let inner = 0;
  let n = 0;
  let m = 0;
  const brks: number[] = [];
  const s1 = [0, 0];
  const s2 = [0, 0];
  const rows = [rowAt(95), rowAt(30)];
  while (sim.time < 200) {
    W.step(sim);
    if (sim.time < 80 || sim.steps % 3) continue;
    for (let j = rowAt(30); j <= rowAt(95); j++) {
      const k = 4 * (j * nx + 1);
      if (sim.H[k + 3] > 0.5) held++;
      brks.push(sim.H[k + 2]);
      n++;
    }
    if (sim.H[4 * (rows[1] * nx + 1) + 3] > 0.5) inner++;
    rows.forEach((j, r) => {
      const e = sim.H[4 * (j * nx + 1)];
      s1[r] += e;
      s2[r] += e * e;
    });
    m++;
  }
  brks.sort((x, y) => x - y);
  const hsAt = (r: number): number => 4 * Math.sqrt(s2[r] / m - (s1[r] / m) ** 2);
  return { held: held / n, inner: inner / m, brk98: brks[Math.floor(0.98 * brks.length)], hsIn: hsAt(0), hsOut: hsAt(1) };
}

test('the breaking memory: a bore that breaks on the bar keeps breaking across the terrace behind it', (t: any) => {
  const off = terraceRun(0, W.RECORD_HS);
  const on = terraceRun(2, W.RECORD_HS);
  const calm = terraceRun(2, 0.4);
  for (const [name, r] of [['without the memory', off], ['with it', on], ['with it, a 0.4 m swell', calm]] as const) {
    t.diagnostic(
      `${name}: a front held on the terrace ${(100 * r.held).toFixed(1)} % of the time (30 m out ${(100 * r.inner).toFixed(1)} %); ` +
        `brk p98 ${r.brk98.toFixed(3)}; Hs ${r.hsIn.toFixed(2)} m 95 m out, ${r.hsOut.toFixed(2)} m 30 m out`,
    );
  }
  assert.equal(off.held, 0, 'without the memory nothing is held');
  assert.ok(on.inner > 0.04, 'with it the broken fronts reach the inner end of the terrace');
  assert.ok(on.brk98 > 1.2 * off.brk98, 'and stay bores on the way (their fronts lift the water faster)');
  assert.ok(on.hsOut < 0.92 * off.hsOut, 'and lose height to breaking as they cross it');
  assert.ok(calm.held < 0.005, 'a swell that does not break holds nothing');
});

test('the CFL ceiling changes nothing while it is never reached', () => {
  const sum = (cflCap: number): number => {
    const sim = bay(192, { seaEdge: 'open', dt: 1 / 60, swell: W.recordSwell(), cflCap });
    W.run(sim, 120);
    let s = 0;
    for (let k = 0; k < sim.H.length; k += 4) s += sim.H[k] * ((k % 977) + 1);
    return s;
  };
  assert.equal(sum(W.DEFAULTS.cflCap), sum(1e6));
});

// ---------------------------------------------------------------------------------------------------------
// The GPU constraint: each pass reads the previous textures at the texel's 3 x 3 neighbourhood and nowhere else.
// (Last in the file: handing the passes a Proxy slows every later call of them several times over.)
// ---------------------------------------------------------------------------------------------------------
test('each pass reads only the 3 x 3 neighbourhood of its texel', () => {
  const nx = 24;
  const ny = 16;
  const bed = new Float32Array(nx * ny);
  let seed = 7;
  const rnd = (): number => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < bed.length; k++) bed[k] = -2 + 2.6 * rnd();
  const sim = W.createSim(bed, nx, ny, 1, { level: 0, seaEdge: 'open', dt: 0.01, swell: W.recordSwell(0.4) });
  W.setSurface(sim, () => 0.3 * rnd());
  for (let s = 0; s < 40; s++) W.step(sim);
  let i0 = 0;
  let j0 = 0;
  let farthest = 0;
  const watch = (a: Float32Array, per: number): Float32Array =>
    new Proxy(a, {
      get(target, prop) {
        if (typeof prop === 'string' && prop.charCodeAt(0) >= 48 && prop.charCodeAt(0) <= 57) {
          const k = Math.floor(Number(prop) / per);
          const d = Math.max(Math.abs((k % nx) - i0), Math.abs(Math.floor(k / nx) - j0));
          if (d > farthest) farthest = d;
        }
        return Reflect.get(target, prop);
      },
    });
  const R: W.Read = { nx, ny, bed: watch(sim.bed, 1), H: watch(sim.H, 4), V: watch(sim.V, 4) };
  const out = new Float32Array(4);
  for (j0 = 0; j0 < ny; j0++) {
    for (i0 = 0; i0 < nx; i0++) {
      W.velocityPass(i0, j0, R, sim.uniforms, out, 0);
      W.heightPass(i0, j0, R, sim.uniforms, out, 0);
    }
  }
  assert.equal(farthest, 1);
});
