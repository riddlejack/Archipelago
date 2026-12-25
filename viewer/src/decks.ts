// The decks of bridges as something to stand on. The ground does not know them, and a street may run over another, so whoever
// asks says whether they are on the upper one.
import { Cells } from './roads';
import type { WorldDoc } from './load';

const KERB = 0.15;
const WALKED = new Set(['foot', 'shared']);

interface Piece { ax: number; az: number; ay: number; ah: number; dx: number; dz: number; dy: number; dh: number; len2: number; road: [number, number] | null; /** metres to the nearer end at its start and at its end */ s0: number; s1: number; whole: number; /** how far it reaches past its two ends, in parts of its length */ before: number; after: number; /** where its middle line turns off to a corner of the deck, and metres right of it say nothing */ bent: boolean; deck: NonNullable<WorldDoc['decks']>[number] }

/** How wide open it is on the outer side of a bend, between a piece that runs (dx, dz) and the one that begins at p[j]. */
function bend(p: number[], j: number, dx: number, dz: number): number {
  const u = p[j + 4] - p[j], v = p[j + 6] - p[j + 2], m = Math.hypot(u, v);
  return m < 1e-3 ? 0.3 : (Math.hypot(u / m - dx, v / m - dz) / 2) * Math.max(p[j + 3], p[j + 7]) * 1.15 + 0.05;
}

/** Which way the middle line of a deck runs, so many metres along. */
function way(p: number[], at: number): [number, number] {
  for (let i = 0; i + 7 < p.length; i += 4) {
    const dx = p[i + 4] - p[i], dz = p[i + 6] - p[i + 2], l = Math.hypot(dx, dz);
    if (l > 1e-3 && (at <= l || i + 11 >= p.length)) return [dx / l, dz / l];
    at -= l;
  }
  return [0, 0];
}

/** metres over the ground: as low as this a deck is what one walks on there, and from HEAD on one walks under it, beams and all */
export const STEP_ON = 2.2;
const HEAD = 2.5;
export class Decks {
  private readonly pieces = new Cells<Piece>(16);
  readonly any: boolean;

  constructor(doc: Pick<WorldDoc, 'decks'>) {
    const all = doc.decks ?? [];
    this.any = all.length > 0;
    for (const deck of all) {
      const { p, road } = deck;
      let whole = 0, s = 0;
      for (let i = 4; i < p.length; i += 4) whole += Math.hypot(p[i] - p[i - 4], p[i + 2] - p[i - 2]);
      const from = way(p, Math.min(15, whole / 2)), to = way(p, Math.max(whole - 15, whole / 2));
      for (let i = 0; i + 7 < p.length; i += 4) {
        const dx = p[i + 4] - p[i], dz = p[i + 6] - p[i + 2], l = Math.hypot(dx, dz);
        if (l < 1e-3) continue;
        const q: Piece = { ax: p[i], ay: p[i + 1], az: p[i + 2], ah: p[i + 3], dx, dz, dy: p[i + 5] - p[i + 1], dh: p[i + 7] - p[i + 3], len2: l * l, road, s0: s, s1: s + l, whole, bent: (s < 14 && s < whole / 2 && dx * from[0] + dz * from[1] < 0.93 * l) || (s + l > whole - 14 && s > whole / 2 && dx * to[0] + dz * to[1] < 0.93 * l), deck, before: 0, after: 0 };
        s += l;
        // round a bend the pieces leave a wedge open on the outer side, as wide as the bend is sharp: whoever crossed it fell to the ground for a tenth of a second.
        // Where one deck ends and the next begins at an angle there is one too
        q.before = Math.max(0.02, Math.min(3, i > 0 ? bend(p, i - 4, dx / l, dz / l) : 0.35) / l);
        q.after = Math.max(0.02, Math.min(3, i + 11 < p.length ? bend(p, i + 4, dx / l, dz / l) : 0.35) / l);
        // filed under every cell it touches, once each
        const seen = new Set<string>(), h = Math.max(q.ah, q.ah + q.dh);
        for (let a = 0; a <= l + 4; a += 4) for (let v = -h; v <= h + 4; v += 4) {
          const f = Math.min(1, a / l), w = Math.min(h, v), x = q.ax + dx * f - (dz / l) * w, z = q.az + dz * f + (dx / l) * w, k = `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
          if (!seen.has(k)) { seen.add(k); this.pieces.add(x, z, q); }
        }
      }
    }
  }

  /** Every deck over or under this spot: how high it lies there, and how far right of its middle one is. */
  private at(x: number, z: number, f: (q: Piece, v: number, t: number, y: number) => void): void {
    if (!this.any) return;
    this.pieces.near(x, z, 0, (q) => {
      const t = ((x - q.ax) * q.dx + (z - q.az) * q.dz) / q.len2;
      if (t < -q.before || t > 1 + q.after) return;
      const l = Math.sqrt(q.len2), v = (-(x - q.ax) * q.dz + (z - q.az) * q.dx) / l;
      if (Math.abs(v) <= q.ah + q.dh * t + 0.05) f(q, v, t, q.ay + q.dy * Math.min(1, Math.max(0, t)));
    });
  }

  /** How high one stands on the highest deck over this spot, its pavement counted in; null where there is none. Told about how
   *  high they are (`by`), it is the deck nearest to that. On foot (`kerb`) one is up on whatever is raised for walkers there. */
  height(x: number, z: number, kerb = true, by?: number): number | null {
    let best: number | null = null;
    this.at(x, z, (q, v, t, y) => {
      if (q.deck.walk && !kerb) return;
      if (kerb) {
        const s = q.s0 + (q.s1 - q.s0) * t, own = q.deck.strips?.find((o) => o[2] > 0 && WALKED.has(o[3]) && v > o[0] - 0.05 && v < o[1] + 0.05);
        if (own) y += own[2];
        else if (q.road && (v < q.road[0] || v > q.road[1])) y += Math.max(0, KERB * Math.min(1, Math.min(s, q.whole - s) / 1.5));
      }
      if (best === null || (by === undefined ? y > best : Math.abs(y - by) < Math.abs(best - by))) best = y;
    });
    return best;
  }

  /** The same for somebody known to be up there: a step beside its edge, or in a crack between two decks, they still are. */
  aboard(x: number, z: number): number | null {
    let best = this.height(x, z);
    if (best === null) for (const [u, v] of [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) { const y = this.height(x + u, z + v); if (y !== null && (best === null || y > best)) best = y; }
    return best;
  }

  /** Is there too little room between the ground at `g` and a deck for somebody to stand up in, and too much for them to be on it? A way under the low
   *  end of a bridge had heads and shoulders come out of the road. */
  low(x: number, z: number, g: number): boolean {
    let on = false;
    this.at(x, z, (q, _v, _t, y) => { if (y - g >= STEP_ON && y - g < HEAD) on = true; });
    return on;
  }

  /** How far off the nearest deck is that p stands on, beside or over, if within `most` metres. (A walk round a tower lies outside the deck's own edges.) */
  from(p: { x: number; y: number; z: number }, most = 48): number {
    let best = Infinity;
    if (this.any) this.pieces.near(p.x, p.z, most, (q) => {
      const l = Math.sqrt(q.len2), t = ((p.x - q.ax) * q.dx + (p.z - q.az) * q.dz) / q.len2, f = Math.min(1, Math.max(0, t)), v = (-(p.x - q.ax) * q.dz + (p.z - q.az) * q.dx) / l, up = p.y - q.ay - q.dy * f;
      if (up > -1) best = Math.min(best, Math.hypot(up, Math.max(0, Math.abs(v) - q.ah - q.dh * f), (t - f) * l));
    });
    return best < most ? best : Infinity;
  }

  /** On the raised part of a deck, for walkers. */
  paved(x: number, z: number): boolean { const y = this.height(x, z); return y !== null && y > (this.height(x, z, false) ?? -Infinity) + 0.01; }

  /** What lies across the highest deck for wheels here, if it says so, and how far right of its middle one is. */
  private top(x: number, z: number): { across: NonNullable<Piece['deck']['strips']>; v: number } | null {
    let out: ReturnType<Decks['top']> = null, best = -1e9;
    this.at(x, z, (q, v, _t, y) => { if (!q.deck.walk && y > best) { best = y; out = q.deck.strips && !q.bent ? { across: q.deck.strips, v } : null; } });
    return out;
  }

  /** May one walk here, on a deck that says what lies across it? Null where none does. */
  walked(x: number, z: number): boolean | null {
    const d = this.top(x, z);
    return d && d.across.some((o) => WALKED.has(o[3]) && d.v > o[0] - 0.1 && d.v < o[1] + 0.1);
  }

  /** Well within a lane for cars, with nothing for walkers beside it, on a deck that says where they are? */
  driven(x: number, z: number): boolean {
    const d = this.top(x, z), slack = 0.8; // the line of a deck and that of the street on it are not quite one
    return !!d && !d.across.some((o) => WALKED.has(o[3]) && d.v > o[0] - slack && d.v < o[1] + slack) && d.across.some((o) => (o[3] === 'cars' || o[3] === 'bus') && d.v > o[0] + slack && d.v < o[1] - slack);
  }

  /** Kinds that may not go over this bridge, as traffic_tables.py calls them. */
  barred(x: number, z: number): string[] {
    let out: string[] = [];
    this.at(x, z, (q) => { if (q.deck.barred?.length) out = q.deck.barred; });
    return out;
  }
}
