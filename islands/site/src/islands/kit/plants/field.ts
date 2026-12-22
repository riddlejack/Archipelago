// Where the plants stand. No three.js here.
//
// One seeded field over the island's ENU metres (east, north): the same point always gets the same plant, whoever
// asks and in whatever order, so the island and the room draw the same sage. It is worked out a cell at a time
// (CELL metres square) and only for cells a camera has looked at.
//
// How it stays the same in any order: every plant is a candidate on a jittered grid, its place, size and rank fixed
// by a hash of its grid square alone. The large crowns are settled among themselves first (a candidate stands
// unless a higher-ranked candidate of its own layer is too close: a test that looks only at candidates, never at
// who else survived); the middle crowns then keep clear of the large that stand, the small of both, the grass of
// all three. Each layer of a cell needs only the layers above it in the cells around it.
import { hash2, valueNoise } from './rng';
import type { PlantInfo } from './library';
import { GRASS, RABBIT, binPlacement, type Placement } from './place';

/**
 * The library's plants as the field picks among them, each list sorted by radius (library.ts Library.roles, byEntry):
 * the seeded layers and placeFromField's kinds pick from a role (crowns: shrub; the rabbitbrush's patches: second;
 * tufts), a record (place.ts placeFromRecords) from its entry.
 */
export interface Lists { shrub: number[]; second: number[]; tuft: number[]; byEntry: number[][] }

export const CELL = 8;

/** A bare trail: a line of (east, north) points and the full width kept clear of crowns, metres. */
export interface Trail { points: [number, number][]; width: number }
export type Look = 'a' | 'b';

export interface FieldOptions {
  seed: number;
  look: Look;
  /** ground height, metres up, at (east, north) */
  heightAt: (east: number, north: number) => number;
  /** 0..1 at (east, north): how much of the full stand grows there (land cover, slope); 1 if absent */
  density?: (east: number, north: number) => number;
  trails: Trail[];
  /** nothing stands outside this rectangle [east0, north0, east1, north1] */
  bounds?: [number, number, number, number];
  /** the plants already placed from mapped fields (place.ts placeFromField): then the seeded layers, density and trails are not used */
  placement?: Placement;
}

/** floats per placed plant in a cell's list */
export const PLACED = 12;
/** offsets into a placed plant's record */
export const P_E = 0, P_N = 1, P_UP = 2, P_YAW = 3, P_SCALE = 4, P_PLANT = 5, P_HUE = 6, P_VAL = 7, P_STALKS = 8, P_SLOPE_E = 9, P_SLOPE_N = 10, P_RADIUS = 11;

export interface Cell {
  /** PLACED floats per plant: east, north, up, yaw, scale, library index, hue -1..1, value -1..1, share of stalks 0..1, the ground's slope east and north, crown radius */
  plants: Float32Array;
  count: number;
  /** lowest foot and highest top in the cell, metres up */
  low: number;
  high: number;
}

interface Layer { pitch: number; keep: number; r0: number; r1: number; kind: 0 | 1 | 2 | 3 }
interface LookSpec { layers: Layer[]; touch: number; stalks: number; rabbit: number }

// a: the closed flat of "Pointing the way through the sage" (wyoming-20250811-023): crowns touching, grass and
//    rabbitbrush in the gaps. b: the open brush of the family frame (wyoming-20250808-004): separate bushes on bare
//    earth with room to walk between them, little grass, few stalks.
const LOOKS: Record<Look, LookSpec> = {
  a: {
    layers: [
      { pitch: 1.95, keep: 0.95, r0: 0.66, r1: 1.05, kind: 0 },
      { pitch: 0.92, keep: 0.98, r0: 0.4, r1: 0.66, kind: 1 },
      { pitch: 0.55, keep: 0.92, r0: 0.27, r1: 0.4, kind: 2 },
      { pitch: 0.4, keep: 0.62, r0: 0.14, r1: 0.22, kind: 3 },
    ],
    touch: 0.66, stalks: 1, rabbit: 1 / 12,
  },
  b: {
    layers: [
      { pitch: 2.5, keep: 0.75, r0: 0.66, r1: 1.0, kind: 0 },
      { pitch: 1.4, keep: 0.92, r0: 0.4, r1: 0.66, kind: 1 },
      { pitch: 1.15, keep: 0.6, r0: 0.27, r1: 0.4, kind: 2 },
      { pitch: 0.75, keep: 0.3, r0: 0.14, r1: 0.22, kind: 3 },
    ],
    touch: 1.14, stalks: 0.4, rabbit: 1 / 12,
  },
};

interface Cand { e: number; n: number; r: number; rank: number; h: number; rabbit: boolean }

export class Field {
  private readonly spec: LookSpec;
  private readonly kept = new Map<string, Cand[]>();
  private readonly cands = new Map<string, Cand[]>();
  private readonly cells = new Map<string, Cell>();
  private readonly fixed = new Map<string, Cell>();
  private readonly segs: { ax: number; ay: number; bx: number; by: number; half: number }[] = [];
  private readonly bins: Map<string, number[]> | null;

  constructor(private readonly plants: PlantInfo[], private readonly lists: Lists, private readonly o: FieldOptions) {
    this.spec = LOOKS[o.look];
    this.bins = o.placement ? binPlacement(o.placement, CELL) : null;
    for (const t of o.trails) for (let i = 0; i + 1 < t.points.length; i++) this.segs.push({ ax: t.points[i][0], ay: t.points[i][1], bx: t.points[i + 1][0], by: t.points[i + 1][1], half: t.width / 2 });
  }

  /** metres from (e, n) to the nearest trail's edge (negative on the trail); Infinity with no trail */
  trailEdge(e: number, n: number): number {
    let best = Infinity;
    for (const s of this.segs) {
      const ex = s.bx - s.ax, ey = s.by - s.ay, l2 = ex * ex + ey * ey || 1;
      const t = Math.max(0, Math.min(1, ((e - s.ax) * ex + (n - s.ay) * ey) / l2));
      best = Math.min(best, Math.hypot(e - s.ax - ex * t, n - s.ay - ey * t) - s.half);
    }
    return best;
  }

  /** where brush is thick and where it opens: 0..1, slow over the flat */
  private stand(e: number, n: number): number {
    const s = this.o.seed;
    return valueNoise(e * 0.06 + 31, n * 0.06 + 7, s) * 0.6 + valueNoise(e * 0.17 + 3, n * 0.17 + 51, s + 1) * 0.4;
  }

  /** a layer's candidates whose grid squares touch the cell, each with its own tests already passed */
  private candidates(li: number, ci: number, cj: number): Cand[] {
    const key = li + ':' + ci + ':' + cj;
    const hit = this.cands.get(key);
    if (hit) return hit;
    const L = this.spec.layers[li], s = this.o.seed * 31 + li * 977;
    const g0 = Math.floor((ci * CELL) / L.pitch), g1 = Math.ceil(((ci + 1) * CELL) / L.pitch), h0 = Math.floor((cj * CELL) / L.pitch), h1 = Math.ceil(((cj + 1) * CELL) / L.pitch);
    const out: Cand[] = [];
    const b = this.o.bounds;
    for (let gj = h0; gj < h1; gj++) for (let gi = g0; gi < g1; gi++) {
      const e = (gi + 0.5 + (hash2(gi, gj, s) - 0.5) * 0.92) * L.pitch, n = (gj + 0.5 + (hash2(gi, gj, s + 1) - 0.5) * 0.92) * L.pitch;
      if (e < ci * CELL || e >= (ci + 1) * CELL || n < cj * CELL || n >= (cj + 1) * CELL) continue;
      if (b && (e < b[0] || n < b[1] || e > b[2] || n > b[3])) continue;
      const stand = this.stand(e, n);
      // old big sage in patches; the small and the grass thicker where the big is thin
      const share = L.kind === 0 ? 0.45 + 1.6 * Math.max(0, stand - 0.3) : L.kind === 3 ? 1.25 - 0.6 * stand : 0.8 + 0.4 * (1 - stand);
      const dens = this.o.density ? this.o.density(e, n) : 1;
      if (hash2(gi, gj, s + 2) >= L.keep * Math.min(1, share) * dens) continue;
      const rabbit = L.kind !== 0 && L.kind !== 3 && hash2(gi, gj, s + 3) < this.spec.rabbit * (L.kind === 1 ? 1.3 : 1);
      const u = hash2(gi, gj, s + 4);
      const r = rabbit ? 0.27 + 0.27 * u : L.r0 + (L.r1 - L.r0) * u ** 1.4;
      if (this.trailEdge(e, n) < r * (L.kind === 3 ? 0.4 : 0.8)) continue;
      out.push({ e, n, r, rank: hash2(gi, gj, s + 5), h: hash2(gi, gj, s + 6), rabbit });
    }
    this.cands.set(key, out);
    return out;
  }

  /** the plants of one layer that stand in a cell */
  private layer(li: number, ci: number, cj: number): Cand[] {
    const key = li + ':' + ci + ':' + cj;
    const hit = this.kept.get(key);
    if (hit) return hit;
    const L = this.spec.layers[li];
    const mine = this.candidates(li, ci, cj);
    const rivals: Cand[] = [], taken: Cand[] = [];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (di || dj) rivals.push(...this.candidates(li, ci + di, cj + dj));
      for (let k = 0; k < li; k++) taken.push(...this.layer(k, ci + di, cj + dj));
    }
    rivals.push(...mine);
    const grass = L.kind === 3;
    const touch = grass ? 1 : this.spec.touch;
    const out = mine.filter((c) => {
      for (const q of taken) {
        // grass stands in the gaps and under a crown's edge, never in its middle; crowns keep their distance
        const d = grass ? q.r * 0.82 : (c.r + q.r) * this.spec.touch;
        if ((q.e - c.e) ** 2 + (q.n - c.n) ** 2 < d * d) return false;
      }
      for (const q of rivals) {
        if (q === c || q.rank <= c.rank) continue;
        const d = (c.r + q.r) * touch * (grass ? 0.6 : 1);
        if ((q.e - c.e) ** 2 + (q.n - c.n) ** 2 < d * d) return false;
      }
      return true;
    });
    this.kept.set(key, out);
    return out;
  }

  /** the library plant nearest a wanted crown radius among a species, picked by h among those within a seventh of it;
   *  with a wanted height (a record's), the one among those whose height at that radius is nearest it */
  private pick(list: number[], r: number, h: number, tall = NaN): number {
    let lo = 0, hi = list.length;
    for (let i = 0; i < list.length; i++) { if (this.plants[list[i]].radius < r / 1.14) lo = i + 1; if (this.plants[list[i]].radius <= r * 1.14) hi = i + 1; }
    if (hi <= lo) { lo = Math.max(0, Math.min(list.length - 1, lo)); if (lo > 0 && Math.abs(this.plants[list[lo - 1]].radius - r) < Math.abs(this.plants[list[lo]].radius - r)) lo--; return list[lo]; }
    if (Number.isFinite(tall)) {
      let best = list[lo], miss = Infinity;
      for (let i = lo; i < hi; i++) { const p = this.plants[list[i]], d = Math.abs(p.params.height * (r / p.radius) - tall); if (d < miss) { miss = d; best = list[i]; } }
      return best;
    }
    return list[lo + Math.min(hi - lo - 1, Math.floor(h * (hi - lo)))];
  }

  /** The plants of cell (ci, cj): east ci*CELL .. (ci+1)*CELL, north cj*CELL .. (cj+1)*CELL. Worked out once. */
  cell(ci: number, cj: number): Cell {
    const key = ci + ':' + cj;
    const hit = this.fixed.get(key) ?? this.cells.get(key);
    if (hit) return hit;
    // (at: the plant's index in a given placement, whose records may name its entry, plant, height, yaw and tint; -1 seeded)
    const all: { c: Cand; kind: number; at: number }[] = [];
    const P0 = this.o.placement;
    if (P0 && this.bins) {
      for (const i of this.bins.get(key) ?? []) {
        const k = P0.kind[i];
        all.push({ c: { e: P0.east[i], n: P0.north[i], r: P0.radius[i], rank: P0.rank[i], h: P0.h[i], rabbit: k === RABBIT }, kind: k === GRASS ? 3 : k === RABBIT ? 1 : k, at: i });
      }
    } else this.spec.layers.forEach((L, li) => { for (const c of this.layer(li, ci, cj)) all.push({ c, kind: L.kind, at: -1 }); });
    const given = (a: Float32Array | undefined, i: number) => (i >= 0 && a ? a[i] : NaN);
    const plants = new Float32Array(all.length * PLACED);
    let low = Infinity, high = -Infinity;
    const s = this.o.seed;
    all.forEach(({ c, kind, at }, i) => {
      const entry = at >= 0 && P0!.entry ? P0!.entry[at] : -1, named = at >= 0 && P0!.plant ? P0!.plant[at] : -1;
      const list = entry >= 0 ? this.lists.byEntry[entry] : kind === 3 ? this.lists.tuft : c.rabbit ? this.lists.second : this.lists.shrub;
      const pi = named >= 0 ? named : this.pick(list, c.r, c.h, given(P0?.height, at));
      const p = this.plants[pi];
      const scale = Math.max(0.84, Math.min(1.18, c.r / p.radius));
      const up = this.o.heightAt(c.e, c.n);
      const o = i * PLACED;
      // greyer and greener stretches of the flat, and each plant its own way within them
      const patch = valueNoise(c.e * 0.045 + 80, c.n * 0.045 + 13, s + 9) - 0.5;
      plants[o + P_E] = c.e; plants[o + P_N] = c.n; plants[o + P_UP] = up;
      const yaw = given(P0?.yaw, at), hue = given(P0?.hue, at), val = given(P0?.val, at);
      plants[o + P_YAW] = Number.isFinite(yaw) ? ((yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) : c.h * 97.13 % (Math.PI * 2);
      plants[o + P_SCALE] = scale; plants[o + P_PLANT] = pi;
      plants[o + P_HUE] = Number.isFinite(hue) ? Math.max(-1, Math.min(1, hue)) : Math.max(-1, Math.min(1, patch * 2.2 + (c.rank - 0.5) * 1.1));
      plants[o + P_VAL] = Number.isFinite(val) ? Math.max(-1, Math.min(1, val)) : Math.max(-1, Math.min(1, (hash2(Math.round(c.e * 64), Math.round(c.n * 64), s + 21) - 0.5) * 1.5 + patch * 0.8));
      plants[o + P_STALKS] = this.spec.stalks * (0.55 + 0.45 * valueNoise(c.e * 0.09 + 5, c.n * 0.09 + 40, s + 14) + (c.h - 0.5) * 0.3);
      plants[o + P_SLOPE_E] = (this.o.heightAt(c.e + 0.5, c.n) - this.o.heightAt(c.e - 0.5, c.n));
      plants[o + P_SLOPE_N] = (this.o.heightAt(c.e, c.n + 0.5) - this.o.heightAt(c.e, c.n - 0.5));
      plants[o + P_RADIUS] = p.radius * scale;
      low = Math.min(low, up - 0.1); high = Math.max(high, up + p.top * scale);
    });
    const cell: Cell = { plants, count: all.length, low: all.length ? low : 0, high: all.length ? high : 0 };
    this.cells.set(key, cell);
    if (this.cells.size > 6000) { // far more than any view holds: let the oldest go (they are worked out again the same if asked for)
      let drop = 1500;
      for (const k of this.cells.keys()) { this.cells.delete(k); if (--drop === 0) break; }
      if (this.kept.size > 60000) { this.kept.clear(); this.cands.clear(); }
    }
    return cell;
  }

  has(ci: number, cj: number): boolean { const k = ci + ':' + cj; return this.fixed.has(k) || this.cells.has(k); }

  /** cells already worked out elsewhere (prepare.ts: the same numbers, made in a worker), kept for the field's life */
  adopt(cells: Map<string, Cell>): void { for (const [k, c] of cells) this.fixed.set(k, c); }
}
