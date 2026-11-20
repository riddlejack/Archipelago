// (?wallshape=1, the plants lane, November 20, 2026) Wall A's reshaped sheet as the heath reads it: heath/sheet_table.py
// writes sheet-shape2.json from cliff/face-lookout-shape2.* (the alcove's talus and face at y 0 to 24, s 350 to 432;
// the cap's top and the crest at s 280 to 482). Fetched only under the switch (heath.ts), so the default build neither
// loads nor reads it.
//
// THE ALCOVE'S THICKET. His cover shows the alcove's mouth (s 370 to 417) filled by one closed, mounded dark mass,
// its top climbing to y 11 to 14 near s 385 to 392 and falling to the beach toward s 417, its front 2 to 6 m in front
// of the wall at y 3 to 13 (SHAPE-FULLRES.md section 6, alcove-DSC_9082-vs-cover.jpg). The island had the slump there:
// separate rounded shrubs on the heightfield's foot. On the reshaped sheet the talus runs out 10 to 15 m in front of the
// heightfield's wall, so the heightfield's ground under it (y 3.4) is inside the rock: those shrubs stood buried, and
// what showed was a carpet of domes over the talus. So here the thicket is grown on the sheet: lobes rooted on its
// talus and face, filling the space from the rock out to the mass's front, its top following his outline; the slump's
// lobes the rock covers, and the slump's and the talus clumps' lobes in the mouth, are left out (heath.ts).
//
// THE CAP'S TOP. The bank's plants (heath/kit.ts) leave out a clump with no clump below it within 2.5 m, so its
// shade, laid on its plane, does not run out over the cap's drop. On the reshaped bank (60 to 65 degrees, its slip's
// clumps sparse) that left its lower metres bare above the cap: a rust band where his heath runs down to the edge.
// With the sheet the rule is the cap itself: a clump is left out only within CAP_KEEP metres above the cap's top.
import type { KeepOff, Records } from './field';
import { KIND, packColour } from './field';

interface Table {
  alcove: { y: [number, number, number]; stations: [number, number, number, number, number, number, number, number, number[], number[]][] };
  brow: { stations: [number, number, number, number, number, number, number][] };
}

/** A clump's foot within this many metres above the cap's top is left out (heath/kit.ts): its shade square, laid on
 *  the bank's plane, would hang over the cap's drop. The square reaches about 0.6 m plus the plant's height times the
 *  sun's reach (0.5 to 1 m tall) down the plane. */
export const CAP_KEEP = 0.9;

/** The thicket's top (y, metres) along the wall: his outline (SHAPE-FULLRES section 6), stations and heights. */
export const THICKET_TOP: [number, number][] = [[366, 4.5], [370, 8], [376, 10.5], [383, 13], [388, 13.6], [393, 13], [400, 11.6], [406, 9.6], [412, 7], [417, 5], [421, 3.6]];
/** How far the mass's front stands in front of the sheet (metres), at its foot, its middle and under its top. */
export const THICKET_FRONT: [number, number, number] = [3.4, 5.2, 2.2];
/** The thicket's albedo (sRGB), set against his cover in the cliff's shade at his spot (frame x 3000 to 3450, y 1550
 *  to 1800: his mean 17, 23, 23). The shade's light is the sky's and the haze is blue, so the albedo is olive: (72, 58,
 *  38) read (14, 26, 37) there, (88, 52, 26) read (20, 20, 31), the slump's green (57, 72, 44) teal (11, 34, 38), and
 *  the per-channel fit through those three, (76, 58, 8), (15, 25, 30) against his (17, 23, 23), but brown where the
 *  sun reaches it close up (foot, P4). This is between that and the slump's green. And how far a lobe wanders. */
export const THICKET_RGB: [number, number, number] = [62, 62, 16];
export const THICKET_VARY = 0.16;

const lerpTable = (t: [number, number][], s: number): number => {
  if (s <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (s <= t[i][0]) { const f = (s - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * f; }
  return t[t.length - 1][1];
};

export class Sheet {
  private readonly a: Table['alcove'];
  private readonly b: Table['brow'];
  constructor(t: Table) {
    this.a = t.alcove;
    this.b = t.brow;
  }

  /** The nearest station of a list to (x, z) (stations about a metre apart along the wall): its index, the point's
   *  offset along the station's normal and along the wall, or null beyond `reach` metres. */
  private nearest(list: readonly { 1: number; 2: number; 3: number; 4: number }[], x: number, z: number, reach: number): { i: number; o: number; along: number } | null {
    let best = reach * reach, bi = -1;
    for (let i = 0; i < list.length; i++) {
      const d = (list[i][1] - x) ** 2 + (list[i][2] - z) ** 2;
      if (d < best) { best = d; bi = i; }
    }
    if (bi < 0) return null;
    const r = list[bi], dx = x - r[1], dz = z - r[2];
    return { i: bi, o: dx * r[3] + dz * r[4], along: dx * -r[4] + dz * r[3] };
  }

  /** The cap's top under a point of wall A's bank (y), or null away from the reshaped stretch. */
  capAt(x: number, z: number): number | null {
    const n = this.nearest(this.b.stations, x, z, 25);
    return n ? this.b.stations[n.i][5] : null;
  }

  /** The sheet's offset along the normal at alcove station index i and height y (the table's rows, linear). */
  private offsetAt(i: number, y: number): number {
    const [y0, dy, n] = this.a.y;
    const t = Math.min(n - 1.001, Math.max(0, (y - y0) / dy)), k = Math.floor(t), f = t - k;
    const o = this.a.stations[i][8];
    return o[k] * (1 - f) + o[k + 1] * f;
  }

  /** True where a lobe of vertical radius rv centred at (x, y, z) lies inside the sheet's rock (in the alcove table's
   *  reach: s 350 to 432, y under 24): its centre more than rv behind the sheet. */
  buried(x: number, y: number, z: number, rv: number): boolean {
    if (y > this.a.y[0] + this.a.y[1] * (this.a.y[2] - 1)) return false;
    const n = this.nearest(this.a.stations, x, z, 30);
    if (!n || Math.abs(n.along) > 1.5) return false;
    return n.o < this.offsetAt(n.i, y) - rv;
  }

  /** True for a point in the thicket's mouth (stations THICKET_TOP spans, within 25 m out of the wall, under y 20: the
   *  rock over the thicket's top bare, as his). */
  inMouth(x: number, y: number, z: number): boolean {
    if (y > 20) return false;
    const n = this.nearest(this.a.stations, x, z, 25);
    if (!n || Math.abs(n.along) > 1.5) return false;
    const s = this.a.stations[n.i][0];
    return s >= THICKET_TOP[0][0] && s <= THICKET_TOP[THICKET_TOP.length - 1][0] && n.o > -2;
  }

  /**
   * The thicket, as lobes (LOBE records, KIND.SLUMP) pushed to `out`: on a lattice along the wall (about 0.9 m), up it
   * (about 1.1 m) and out from it (about 1.5 m), every lobe between the sheet and the mass's front, the front at
   * THICKET_FRONT from the sheet (most at mid height, round under the top, out onto the sand at the foot), the top at
   * THICKET_TOP. Returns the lobes pushed.
   */
  thicket(out: Records, rand: () => number, keepOff: KeepOff | null): number {
    const A = this.a.stations;
    const s0 = THICKET_TOP[0][0], s1 = THICKET_TOP[THICKET_TOP.length - 1][0];
    const before = out.count;
    for (let i = 0; i < A.length; i++) {
      const st = A[i];
      if (st[0] < s0 || st[0] > s1) continue;
      const [, x0, z0, nx, nz, yg] = st;
      // (two columns a station, half a metre apart along the wall, each its own top)
      for (let c = 0; c < 2; c++) {
        const s = st[0] + (c - 0.5) * 0.9 + (rand() - 0.5) * 0.3;
        const ax = -nz * (s - st[0]), az = nx * (s - st[0]);
        const top = lerpTable(THICKET_TOP, s) + (rand() - 0.5) * 0.9;
        const foot = yg + 0.2;
        if (top < foot + 0.8) continue;
        for (let y = foot + 0.4 + rand() * 0.5; y < top - 0.35; y += 1.0 + rand() * 0.25) {
          const t = (y - foot) / (top - foot);
          // the front: out at the foot, fullest at mid height, rounding in under the top
          const front = t < 0.5 ? THICKET_FRONT[0] + (THICKET_FRONT[1] - THICKET_FRONT[0]) * Math.sin(t * Math.PI) : THICKET_FRONT[2] + (THICKET_FRONT[1] - THICKET_FRONT[2]) * Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2));
          const os = this.offsetAt(i, y);
          const reach = front * (0.85 + 0.3 * rand());
          for (let d = 0.5 + rand() * 0.4; d < reach; d += 1.3 + rand() * 0.4) {
            const last = d + 1.3 > reach;
            const ra = (last ? 1.15 : 1.4) + 0.5 * rand();
            const rv = Math.min(1.35, (0.85 + 0.45 * rand()) * (t > 0.85 ? 0.8 : 1));
            const o = os + d + (last ? -0.2 : 0);
            const px = x0 + ax + nx * o, pz = z0 + az + nz * o;
            if (keepOff?.(px, pz, ra, false)) continue;
            const v = 1 + (rand() * 2 - 1) * THICKET_VARY - 0.12 * (1 - t);
            const yaw = rand() * 6.283;
            out.push(px, y, pz, yaw + 8 * KIND.SLUMP, ra * 1.1, ra * 0.9, rv, packColour(THICKET_RGB[0] * v, THICKET_RGB[1] * v, THICKET_RGB[2] * v));
          }
        }
      }
    }
    return out.count - before;
  }
}

let loading: Promise<Sheet | null> | null = null;
/** The table, fetched once (heath.ts starts it as its module loads under the switch). */
export function loadSheet(url: string): Promise<Sheet | null> {
  if (!loading) {
    loading = fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((t: Table | null) => (t ? new Sheet(t) : null))
      .catch(() => null);
  }
  return loading;
}
