// (?wallshape=1, the plants lane, November 20, 2026) Wall A's reshaped sheet as the heath reads it: heath/sheet_table.py
// writes sheet-shape2.json from cliff/face-lookout-shape2.* (the alcove's talus and face at y 0 to 24, s 350 to 432;
// the cap's top and the crest at s 280 to 482). Fetched only under the switch (heath.ts), so the default build neither
// loads nor reads it.
//
// THE ALCOVE'S THICKET. His cover shows the alcove's mouth filled by one closed, mounded dark mass: from the arch's
// right jamb (s 359) it stands 12 to 14 m to s 394, falls fast to s 403 and runs out low on the talus's toe by s 411
// (round two's reading through his solved cameras: THICKET_TOP). The island had the slump there:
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
import { KIND, SKIN_YAW, packColour, vnoise } from './field';

interface Table {
  alcove: { y: [number, number, number]; stations: [number, number, number, number, number, number, number, number, number[], number[]][] };
  brow: { stations: [number, number, number, number, number, number, number][] };
}

/** A clump's foot within this many metres above the cap's top is left out (heath/kit.ts): its shade square, laid on
 *  the bank's plane, would hang over the cap's drop. The square reaches about 0.6 m plus the plant's height times the
 *  sun's reach (0.5 to 1 m tall) down the plane. */
export const CAP_KEEP = 0.9;

/** The thicket's top (y, metres): where his mass meets the rock, station by station (round two, November 20). Each
 *  station's sheet, y 3 to 22, projected through his solved cameras (DSC_9082 and the cover from his spot, DSC_9121
 *  from the second spot 36 m along the lookout) and read against his thicket's pixels there (green over the rock's
 *  grey in the shade); the three agree within about half a metre from s 378 to 410. Seen from his spot, s runs right
 *  to left across the frame: from the arch's right jamb (s 360 to 366, the wall there seen edge-on) the mass stands
 *  12 to 14 m to s 394, falls fast from s 397 to 403, and runs out as a low fringe on the talus's toe by s 411
 *  (round one had it low at the jamb and high toward s 420: the outline his frame shows mirrored). */
export const THICKET_TOP: [number, number][] = [[359, 10.5], [362, 12], [366, 12.5], [370, 12.4], [373, 11.6], [376, 12.2], [380, 13.4], [384, 13.6], [388, 13.6], [391, 13.1], [394, 12.3], [396, 11], [398, 9.2], [400, 8], [401.5, 6.8], [403, 5.8], [405, 5.2], [407, 4.7], [409, 4.3], [411, 3.9]];
/** How deep the mass stands out of the sheet (metres along the station's normal): at its foot (it ends about where
 *  the talus meets the sand, as his), at its middle and under its top. */
export const THICKET_DEPTH: [number, number, number] = [1.0, 4.2, 1.3];
/** The mass's foot over the ground (metres) along the wall: by the jamb his mass stands up off the cave's floor (dark
 *  floor and boulders under it), elsewhere it comes down to the talus's toe. */
export const THICKET_FOOT: [number, number][] = [[359, 0.8], [366, 0.4], [372, 1.2], [376, 2.2], [380, 2.6], [388, 2.8], [393, 2.2], [396, 0.6], [400, 0.2], [411, 0.2]];
/** The lobes' radii (metres), smallest and largest: a few big crowns, smaller ones between; and how close two lobes'
 *  centres may come, as a share of their radii's sum (well under 1: they overlap and merge, one mass, not rows). */
export const THICKET_R: [number, number] = [1.2, 2.8];
export const THICKET_GAP = 0.36;
/** The thicket's albedo (sRGB): far off and close up. The thicket stands in the cliff's shade, where the light is the
 *  sky's and the haze is blue, so the albedo that reads his dark neutral green from his spot (frame x 3000 to 3450,
 *  y 1550 to 1800, his mean 17, 23, 23) is olive, and close up (foot, P4) it read brown. Each record carries the near
 *  one (green, as his thicket is from the beach); the lobe material tints it to the far one from 80 to 220 m off
 *  (field.ts SKIN_FAR, lobes.ts skinTint). Far fits at his spot: (62, 62, 16) read (12, 30, 34), (76, 58, 8) read (15,
 *  25, 30), (80, 58, 4) reads (15, 23, 28); the haze sets the blue's floor there (an albedo's blue of 8 or 26 both read
 *  about 30). (A per-lobe sun test, as the green's plants have, found every lobe in shade: it is not needed.)
 *  And how far a lobe wanders, and how much a crown (a few lobes together) shares. */
export const THICKET_RGB: [number, number, number] = [80, 58, 4];
export const THICKET_RGB_NEAR: [number, number, number] = [54, 72, 18];
export const THICKET_VARY = 0.03;
/** The lobes in the mass's top quarter, where it meets the rock, take this share of their radius (round two had 0.8):
 *  smaller and more of them, so the outline against the wall is a ragged fringe of crowns, not a few big round tops. */
export const THICKET_RIM = 0.6;
export const THICKET_CROWN_VARY = 0.26;

/** The mouth's stations, where the slump's and the talus clumps' lobes give way to the thicket: its own span and round
 *  one's (s 366 to 421), so nothing round one cleared from the sand by s 421 comes back. */
const MOUTH: [number, number] = [Math.min(359, THICKET_TOP[0][0]), Math.max(421, THICKET_TOP[THICKET_TOP.length - 1][0])];

/** THE FOOT PAST THE THICKET (the proxy fixes, November 20). From the mouth's end (s 421) to the brow table's end
 *  (s 482, x 138 to 81) the slump's shrubs stood on the beach at the wall's foot as a row of separate dark balls (P2 and
 *  the sea: 272 lobes at x 98 to 140, z -90 to -72, y 2 to 4), and from his spot, where s runs right to left, as teal
 *  blobs on the sand left of the alcove. His cover shows bare sand along the foot there: the thicket runs out on the
 *  talus's toe by s 411 and nothing stands on the beach past it. So with the thicket those lobes are left out
 *  (heath.ts; ?footRow=1 keeps them). Only the slump's lobes on the beach (under FOOT_BARE_Y) go: the bank's heath
 *  above is the clumps', not the slump's. */
const FOOT_BARE_Y = 12;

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

  /** True for a point on the beach at the wall's foot past the thicket's low end (FOOT_BARE: the brow's stations from
   *  the mouth's end, s 421, to its last, s 482; under y 12, within 25 m out of the wall). */
  bareFoot(x: number, y: number, z: number): boolean {
    if (y > FOOT_BARE_Y) return false;
    const n = this.nearest(this.b.stations, x, z, 25);
    if (!n || Math.abs(n.along) > 1.5) return false;
    return this.b.stations[n.i][0] > MOUTH[1] && n.o > -2;
  }

  /** True for a point in the thicket's mouth (MOUTH's stations, within 25 m out of the wall, under y 20: the rock over
   *  the thicket's top bare, as his). */
  inMouth(x: number, y: number, z: number): boolean {
    if (y > 20) return false;
    const n = this.nearest(this.a.stations, x, z, 25);
    if (!n || Math.abs(n.along) > 1.5) return false;
    const s = this.a.stations[n.i][0];
    return s >= MOUTH[0] && s <= MOUTH[1] && n.o > -2;
  }

  /** Wall A's alcove station at a fractional s: its point, normal and ground, between the table's stations. */
  private stationAt(s: number): { i: number; f: number; x: number; z: number; nx: number; nz: number; yg: number } {
    const A = this.a.stations;
    const k = Math.min(A.length - 1.001, Math.max(0, s - A[0][0])), i = Math.floor(k), f = k - i;
    const a = A[i], b = A[i + 1];
    const nx = a[3] + (b[3] - a[3]) * f, nz = a[4] + (b[4] - a[4]) * f, nl = Math.hypot(nx, nz) || 1;
    return { i, f, x: a[1] + (b[1] - a[1]) * f, z: a[2] + (b[2] - a[2]) * f, nx: nx / nl, nz: nz / nl, yg: a[5] + (b[5] - a[5]) * f };
  }

  /**
   * The thicket (round two), as lobes (LOBE records, KIND.SLUMP) pushed to `out`: one closed mass over the alcove's
   * talus and face, from the jamb (THICKET_TOP's first station) to its low fringe (its last), its top on THICKET_TOP,
   * standing THICKET_DEPTH out of the sheet (shallow at the toe, deepest at mid height, rounding in under the top) with
   * crowns of a few metres bulging out of it. Round one laid its lobes on a lattice, a row a metre up the talus, each a
   * flattened dome: from his spot they read as rows of pillows. Here they are thrown at random over the mass (most near
   * its surface), the larger first, each kept only where no lobe already stands within THICKET_GAP of their radii's
   * sum, so they overlap and merge at uneven spacing, a few big crowns among smaller ones; rounder (vertical radius
   * near the horizontal), and a crown's lobes share a tone, THICKET_RGB_NEAR's (the material tints it far off).
   * Returns the lobes pushed.
   */
  thicket(out: Records, rand: () => number, keepOff: KeepOff | null): number {
    const s0 = THICKET_TOP[0][0], s1 = THICKET_TOP[THICKET_TOP.length - 1][0];
    const [R0, R1] = THICKET_R;
    const before = out.count;
    // candidates: a jittered grid over the mass's face (s, y), 0.45 m, each with its own depth share and radius
    type Cand = { s: number; y: number; k: number; r: number };
    const cand: Cand[] = [];
    for (let s = s0; s <= s1; s += 0.45) {
      const yg = this.stationAt(s).yg + lerpTable(THICKET_FOOT, s);
      const top = lerpTable(THICKET_TOP, s);
      for (let y = yg; y < top; y += 0.45) {
        const cs = s + (rand() - 0.5) * 0.45, cy = y + (rand() - 0.5) * 0.45;
        // big crowns where a slow noise says so, small lobes between; smaller toward the top and the two ends
        const crown = vnoise(cs / 7, cy / 5, 20261121);
        const t = (cy - yg) / Math.max(0.5, top - yg);
        const end = Math.min(1, (cs - s0) / 4, (s1 - cs) / 5);
        const r = (R0 + (R1 - R0) * Math.min(1, Math.max(0, crown * 1.2 - 0.1 + (rand() - 0.5) * 0.5))) * (t > 0.75 ? THICKET_RIM : 1) * (0.75 + 0.25 * Math.max(0, end));
        // (most near the mass's surface: a share of its depth, 1 at the surface)
        cand.push({ s: cs, y: cy, k: 1 - 0.75 * rand() ** 2, r });
      }
    }
    // shuffled, then the larger first (a stable sort keeps the shuffle among equals)
    for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const c = cand[i]; cand[i] = cand[j]; cand[j] = c; }
    cand.sort((a, b) => b.r - a.r);
    // the lobes kept, hashed by 2 m cells for the spacing test
    const CELL = 2, kept: number[] = [], grid = new Map<number, number[]>();
    const key = (x: number, y: number, z: number): number => (Math.floor(x / CELL) + 512) * 1048576 + (Math.floor(y / CELL) + 64) * 1024 + (Math.floor(z / CELL) + 512);
    const reach = Math.ceil((R1 * 2 * THICKET_GAP) / CELL);
    const clear = (x: number, y: number, z: number, r: number): boolean => {
      const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), cz = Math.floor(z / CELL);
      for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) for (let c = -reach; c <= reach; c++) {
        const l = grid.get((cx + a + 512) * 1048576 + (cy + b + 64) * 1024 + (cz + c + 512));
        if (!l) continue;
        for (const q of l) {
          const d = Math.hypot(kept[q] - x, kept[q + 1] - y, kept[q + 2] - z);
          if (d < THICKET_GAP * (r + kept[q + 3])) return false;
        }
      }
      return true;
    };
    for (const c of cand) {
      const st = this.stationAt(c.s);
      const top = lerpTable(THICKET_TOP, c.s);
      const foot = st.yg + lerpTable(THICKET_FOOT, c.s);
      const rv = c.r * (0.82 + 0.2 * rand());
      // its top under the mass's top (where the mass meets the rock), its bottom not far into the sand
      const y = Math.min(c.y, top - 0.7 * rv);
      if (y < foot + 0.25 * rv) continue;
      const t = (y - foot) / Math.max(0.5, top - foot);
      // the depth: shallow at the toe, fullest at mid height, rounding in under the top; crowns bulge out of it
      const D = THICKET_DEPTH;
      const depth = (t < 0.45 ? D[0] + (D[1] - D[0]) * Math.sin((t / 0.45) * Math.PI * 0.5) : D[2] + (D[1] - D[2]) * Math.sqrt(Math.max(0, 1 - ((t - 0.45) / 0.55) ** 2))) * (0.8 + 0.45 * vnoise(c.s / 5, y / 4, 20261122));
      const os = this.offsetAt(st.i, y) * (1 - st.f) + this.offsetAt(st.i + 1, y) * st.f;
      // its centre in from the surface by about half its radius, so its cap makes the surface
      const o = os + Math.max(0.3 * c.r, depth * c.k - 0.6 * c.r);
      const px = st.x + st.nx * o, pz = st.z + st.nz * o;
      if (!clear(px, y, pz, c.r)) continue;
      if (keepOff?.(px, pz, c.r, false)) continue;
      const q = kept.length;
      kept.push(px, y, pz, c.r);
      const g = key(px, y, pz);
      const l = grid.get(g);
      if (l) l.push(q); else grid.set(g, [q]);
      // the tone: the crown's (a slow noise over the mass), the lobe's own, a little darker low down
      const v = 1 + (vnoise(c.s / 3.5, y / 3, 20261123) * 2 - 1) * THICKET_CROWN_VARY + (rand() * 2 - 1) * THICKET_VARY - 0.1 * (1 - t);
      const rgb = THICKET_RGB_NEAR;
      const ra = c.r * (0.95 + 0.15 * rand());
      // its yaw is the mass's outward normal here (field.ts SKIN_YAW; the draw kept so the lobes after it are as before)
      void rand();
      const yaw = Math.min(7.999, Math.max(SKIN_YAW + 0.001, 2 * Math.PI + Math.atan2(st.nz, st.nx)));
      out.push(px, y, pz, yaw + 8 * KIND.SLUMP, ra * 1.06, ra * 0.94, rv, packColour(rgb[0] * v, rgb[1] * v, rgb[2] * v));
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
