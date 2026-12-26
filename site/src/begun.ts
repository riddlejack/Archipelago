// THE COPY, BEGUN ON A GUESS. Where a photo was taken is known only after it has been held against the houses, and a copy takes as long again. But the place that was guessed first is
// nearly always the right one, to some meters: of 50 photos nobody had told the page about, 46 were taken within 120 m of it. So the whole copy is begun there at once. Its paper is what
// the photo is held against, its houses wait for what the photo shows of their roofs, and when the spot is known it stands already. If the photo is from elsewhere it is thrown away.
import type { Top } from '../../viewer/src/draft/maker';
import type { Paper } from '../../viewer/src/draft/paper';

/** So far from its middle a copy is as good as one that was made round the camera, meters. */
export const NEAR = 120;
/** What the making of a copy is told, and tells (main.ts, `making`). */
export interface Making { signal: AbortSignal; later: Promise<Top[]>; paper: (p: Paper) => void; /** what a visitor would see of it, once it is wanted */ show: (f: () => void) => void }

export class Begun {
  /** its files; null where it came to nothing, or nobody wanted it */
  readonly files: Promise<Record<string, string> | null>;
  /** somebody wants it */
  kept = false;
  /** it came to nothing */
  failed = false;
  private readonly papers: Paper[] = [];
  private readonly hears = new Set<(p: Paper) => void>();
  private readonly stop = new AbortController();
  private held: (() => void)[] = [];
  private tell!: (t: Top[]) => void;
  constructor(readonly lat: number, readonly lon: number, signal: AbortSignal, make: (o: Making) => Promise<Record<string, string>>, /** what was made of it is let go */ private readonly undo: (files: Record<string, string> | null) => void) {
    signal.addEventListener('abort', () => this.drop(), { once: true, signal: this.stop.signal });
    const over = AbortSignal.any([signal, this.stop.signal]), later = new Promise<Top[]>((f) => { this.tell = f; });
    this.files = make({
      signal: over, later,
      paper: (p) => { if (over.aborted) return; this.papers.push(p); for (const f of this.hears) f(p); },
      show: (f) => { if (over.aborted) return; if (this.kept) f(); else this.held.push(f); },
    }).catch((e: unknown) => { if (!over.aborted) console.warn('not begun', e); this.failed = true; return null; });
  }
  /** Whether that spot lies well inside it. */
  holds({ lat, lon }: { lat: number; lon: number }, within = NEAR): boolean { return !this.failed && !this.stop.signal.aborted && Math.hypot(lat - this.lat, (lon - this.lon) * Math.cos((lat * Math.PI) / 180)) * 111195 <= within; }
  /** Each piece of its paper, those that are there already at once. */
  hear(on: (p: Paper) => void, signal?: AbortSignal): void {
    for (const p of this.papers) on(p);
    if (signal?.aborted) return;
    this.hears.add(on);
    signal?.addEventListener('abort', () => this.hears.delete(on), { once: true });
  }
  /** It is the one: its houses go up as the photo shows them. */
  keep(tops: Top[] = []): void {
    this.kept = true;
    this.tell(tops);
    for (const f of this.held.splice(0)) f();
  }
  drop(): void {
    if (this.kept || this.stop.signal.aborted) return;
    this.stop.abort();
    this.held = [];
    void this.files.then((f) => this.undo(f));
  }
}
