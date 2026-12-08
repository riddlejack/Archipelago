// ?flora=1 (the Mallorca ground lane, November 19-20; docs/photography-run/islands/mallorca-ground-2026-11-19/FLORA.md):
// which survey crowns grow as carritx and which are left out, and the single tussocks in the joints of the bare ground
// where he stood. Pure functions of the crowns and the ground's heights, so the lane's node harness runs the same code.
import { leeYaw, type PlantRecord } from '../../kit/plants';
import { LEDGE_OUTLINE } from '../goats-ledge';
import { CARRITX_TUSSOCK } from './maquis';

/** the lighthouse in slab metres (meta.json `lighthouse`) */
export const LIGHTHOUSE_SLAB: [number, number] = [551.08, 610.85];
/** his tripod's GPS fix, world x, z (goats-ledge.ts TRIPOD) */
const TRIPOD: [number, number] = [-205, -200];
/** where his clips were shot from, world x, z: the knoll's end (4CA, 7C8), the summit by the tripod (1658, A6F1), the
 *  tripod, and the vantage up the ridge to the south (357F); REFERENCE-A/B and board/poses-clips.json */
const STATIONS: [number, number][] = [[-223.5, -216.8], [-224.5, -195.4], [-205, -200], [-183.5, -141.5]];
/** the brink's own drifts (goats-ledge.ts DRIFTS, slopeTufts): the goats' ledge thread plants there */
const DRIFTS = { x0: -214, x1: -146, z0: -244, z1: -201 };

/** inside the goats' ledge's outline (world x, z) */
export function insideLedge(x: number, z: number): boolean {
  let inside = false;
  const P = LEDGE_OUTLINE;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** A survey shrub crown on the goats' ledge packed from the north cliff's shade in the 2024 orthophoto: inside the
 *  ledge's outline and coloured as shadow from above (dark, bluer than green: the ledge's four are 26-29, 31-35,
 *  40-45). His frames (1663 over the ledge, his D7500 009 and 010) show turf, rosettes and silver Helichrysum there and
 *  no shrub mass. The ledge's own lentisks and pines (goats-ledge.ts ledgeCrowns: 58, 70, 52) are green and stay. */
export function ledgeShadow(x: number, z: number, c: number[]): boolean {
  const r = c[5] ?? 82, g = c[6] ?? 88, b = c[7] ?? 83;
  return b > g && 0.2126 * r + 0.7152 * g + 0.0722 * b < 50 && insideLedge(x, z);
}

const own = (x: number, z: number, s: number) => { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };
const step01 = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function toPolyline(x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < STATIONS.length; i++) {
    const [ax, az] = STATIONS[i], [bx, bz] = STATIONS[i + 1];
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

/** single tussocks a square metre of open, gentle, soil-pocketed ground (lab: ?jointDensity). Counted by eye in his
 *  frames from where he stood: 7C8's and 4CA's foreground about 5 to 6 in 60 to 80 m2, 357F's (t5.5) 8 to 10 in about
 *  150, 1658's 3 to 4 in about 25: about one in 10 m2 of the bare ground between the rocks */
export const JOINT_DENSITY = 0.1;
/** how far either side of the line through his stations (knoll, summit, tripod, the vantage) they grow, metres */
const REACH = [22, 32];
/** the slope (degrees) they fade from and stop at: the knoll's and the ridge's ground between the rocks is 16 to 35
 *  degrees in the survey's half-metre heights (the tenth and the median over the knoll to 357F), the faces 45 and over */
const SLOPE = [32, 45];
/** the roughness (metres: the ground's step from its neighbours a metre off, and its bend) over which they thin to
 *  three tenths: the median of that ground is 0.5, its rough tenth 1.3 (the rock heads and the clints' edges) */
const ROUGH = [0.6, 1.3];

/**
 * The single tussocks in the joints (?flora=1, round two): on the bare ground of the knoll, the summit and the ridge
 * where he stood, outside every crown's planting, at about his density (JOINT_DENSITY), more in the hollows where soil
 * gathers (the ground below the mean of its neighbours a metre off), fewer on the rougher ground (ROUGH), fading on
 * the steeper ground and none on the faces (SLOPE), none within 6.5 m of his tripod (its view's near ground, as slopeTufts) and
 * none in the brink's drifts (DRIFTS, the ledge thread's). `crowns`: world x, z and the radius each crown's own plants
 * spread over. Records in the kit's frame (east = x, north = -z); `windFromDeg` the bearing the wind blows from (maquisRecords'). The road and the buildings lie outside REACH.
 */
export function jointTussocks(heightAt: (x: number, z: number) => number, crowns: { x: number; z: number; r: number }[], density = JOINT_DENSITY, windFromDeg = 0): PlantRecord[] {
  const out: PlantRecord[] = [];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of STATIONS) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  x0 -= REACH[1]; x1 += REACH[1]; z0 -= REACH[1]; z1 += REACH[1];
  // the crowns near the ridge, in 4 m bins
  const near = new Map<string, { x: number; z: number; r: number }[]>();
  const key = (i: number, j: number) => `${i},${j}`;
  for (const c of crowns) {
    if (c.x < x0 - 8 || c.x > x1 + 8 || c.z < z0 - 8 || c.z > z1 + 8) continue;
    const k = key(Math.floor(c.x / 4), Math.floor(c.z / 4));
    (near.get(k) ?? near.set(k, []).get(k)!).push(c);
  }
  const inCrown = (x: number, z: number) => {
    const i0 = Math.floor(x / 4), j0 = Math.floor(z / 4);
    for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) for (const c of near.get(key(i, j)) ?? []) if (Math.hypot(x - c.x, z - c.z) < c.r + 0.4) return true;
    return false;
  };
  const STEP = 1;
  for (let gx = x0; gx < x1; gx += STEP) for (let gz = z0; gz < z1; gz += STEP) {
    const x = gx + own(gx, gz, 1) * STEP, z = gz + own(gx, gz, 2) * STEP;
    const d = toPolyline(x, z);
    if (d > REACH[1]) continue;
    if (x > DRIFTS.x0 && x < DRIFTS.x1 && z > DRIFTS.z0 && z < DRIFTS.z1) continue;
    if (Math.hypot(x - TRIPOD[0], z - TRIPOD[1]) < 6.5) continue;
    const h = heightAt(x, z);
    const ex = heightAt(x + 0.5, z) - heightAt(x - 0.5, z), ez = heightAt(x, z + 0.5) - heightAt(x, z - 0.5);
    const deg = (Math.atan(Math.hypot(ex, ez)) * 180) / Math.PI;
    if (deg > SLOPE[1]) continue;
    const ring = (heightAt(x + 1, z) + heightAt(x - 1, z) + heightAt(x, z + 1) + heightAt(x, z - 1)) / 4;
    // (a hollow a metre across, the ground below its neighbours: soil; a knob or a step: rock)
    const hollow = ring - h;
    const rough = Math.abs(hollow) + Math.abs(heightAt(x + 1, z) - heightAt(x - 1, z) - 2 * ex) + Math.abs(heightAt(x, z + 1) - heightAt(x, z - 1) - 2 * ez);
    const pocket = Math.max(0.2, Math.min(1.8, 1 + hollow * 4)) * (1 - 0.7 * step01(ROUGH[0], ROUGH[1], rough));
    const p = density * STEP * STEP * (1 - step01(SLOPE[0], SLOPE[1], deg)) * (1 - step01(REACH[0], REACH[1], d)) * pocket;
    if (own(x, z, 3) > p) continue;
    if (inCrown(x, z)) continue;
    const w = 0.6 + 0.7 * own(x, z, 4);
    out.push({
      east: x, north: -z, species: CARRITX_TUSSOCK.name, width: w,
      yaw: leeYaw(windFromDeg, (own(x, z, 5) - 0.5) * 2),
      hue: (own(x, z, 6) - 0.5) * 0.6, value: (own(x, z, 7) - 0.5) * 0.6,
    });
  }
  return out;
}

export { TRIPOD as FLORA_TRIPOD };
