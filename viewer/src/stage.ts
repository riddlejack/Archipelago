// One place after another: going on past the edge of a world into its neighbour, without a stop. While one draws near the edge of the
// square that has its streets in full, the next world is opened out of sight, in a frame of its own laid over the page, and drawn as it
// will be seen from there. Once the next has more to show around one than this has, it takes over: the same spot on Earth, the same
// speed and hour, the same keys held down. Then the first is let go.
//
// Which world comes next: a finished one of the atlas (atlas.json) that covers the ground ahead; else whatever `draft` gives.
// Switch: ?join=off, or ?join=on where it would be left out (phones, which have no room for two worlds).
import type { App } from './app';
import type { AtlasDoc } from './atlas';
import type { Coming, Pose, WorldDoc } from './load';
import type { Ride } from './ride';
import { heard, type Sources } from './sources';

type Ring = { half: number; cx: number; cz: number };
type RideState = Ride['state'];

/** All that goes on from one world to the next. `up`: metres above the sea of whatever `y` in here is counted from. */
export interface Baton {
  lat: number; lon: number; up: number;
  mode: 'ride' | 'walk'; pose: Pose; ride: RideState | null; keys: string[];
  ms: number; passing: boolean; chosen: boolean; clock: number; eye: number; sound: boolean; rain: number; /** the day whose weather was asked for, by the clocks there */ date?: string | null; bare: boolean;
}

const D = Math.PI / 180, A = 6378137, E2 = 0.00669437999014;
/** World metres (geo.py's plan, to a few millimetres within two kilometres of the anchor) of a place, and back. */
export function plan(a: { lat: number; lon: number }, lat: number, lon: number): { x: number; z: number } {
  const p = lat * D, m = ((lat + a.lat) / 2) * D, w = 1 - E2 * Math.sin(m) ** 2, l = (lon - a.lon) * D;
  const N = A / Math.sqrt(1 - E2 * Math.sin(p) ** 2), M = (A * (1 - E2)) / w ** 1.5;
  return { x: l * N * Math.cos(p), z: -((lat - a.lat) * D * M + 0.5 * N * l * l * Math.sin(p) * Math.cos(p)) };
}
export function spot(a: { lat: number; lon: number }, x: number, z: number): { lat: number; lon: number } {
  let lat = a.lat - z / 111132, lon = a.lon + x / (111320 * Math.cos(a.lat * D));
  for (let i = 0; i < 4; i++) { const q = plan(a, lat, lon); lat += (q.z - z) / 111132; lon += (x - q.x) / (111320 * Math.cos(lat * D)); }
  return { lat, lon };
}
/** How far inside a ring a spot is; below zero outside. */
export const inside = (r: Ring, x: number, z: number): number => r.half - Math.max(Math.abs(x - r.cx), Math.abs(z - r.cz));

type Files = Record<string, string>;
interface Next { frame: HTMLIFrameElement; at: string; /** what `draft` gave for it */ files: Files | null; app: Promise<App | null>; ready: App | null }

export class Stage {
  /** Where the open maps are read (sources.ts), for the pages in the frames. */
  sources: Promise<Sources> | null = null;
  /** Asked for the world around a spot where there is no finished one: its address, or its files by name as in a single-file export, each an address. */
  draft: ((lat: number, lon: number) => Promise<string | Files | null>) | null = null;
  /** The page that shows a world in a frame; this very page where nothing else is said. */
  page: string | null = null;
  /** Asked for the address that opens a world as it stands, for links; the page's own where nothing else is said. */
  address: ((a: App) => string) | null = null;
  /** Told that one has gone over into another world. */
  onOver: ((a: App, at: string) => void) | null = null;
  /** Told of a draft's files once no world needs them any more: they are a hundred megabytes. */
  onDone: ((f: Files) => void) | null = null;
  /** The graphics card is a weak one or has given up on a place: whatever is opened from now on puts less there (less.ts), and never two worlds at once. */
  less = false;
  /** why a frame did not open */
  trouble = '';
  /** files for the frame that is being opened, taken by load.ts in there */
  giving: Files | null = null;
  /** a frame that is open already and waits to be told its world (`early`) */
  private spare: { frame: HTMLIFrameElement; app: Next['app']; world: Promise<string | Files>; tell: (w: string | Files) => void; /** when, for which card, and whether anybody has begun to tell it something */ since: number; less: boolean; used: boolean; due: () => void } | null = null;
  next: Next | null = null;
  /** the frame that is seen, once it is not the page itself */
  shown: HTMLIFrameElement | null = null;
  private held: Files | null = null;
  private worlds: Promise<{ path: string; at: { lat: number; lon: number }; ring: Ring | null }[]> | null = null;
  private readonly bad = new Set<string>();
  private wait: ((a: App) => void) | null = null;

  constructor(private readonly root: Window, private readonly q: URLSearchParams) {}

  /** The one of this page: made by the first world, found by those in frames. */
  static of(q: URLSearchParams): Stage | null {
    const w = window as unknown as { photocopyStage?: Stage; parent: { photocopyStage?: Stage } };
    if (q.has('joined')) { const s = w.parent.photocopyStage ?? null; if (s?.sources) heard(s.sources); return s; }
    if (q.get('join') === 'off' || q.has('still') || (q.get('join') !== 'on' && matchMedia('(pointer: coarse)').matches)) return null;
    return (w.photocopyStage ??= new Stage(window, q));
  }

  private known(): NonNullable<Stage['worlds']> {
    return (this.worlds ??= fetch(this.q.get('atlas') ?? './atlas.json').then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? (r.json() as Promise<AtlasDoc>) : null)).catch(() => null)
      .then((d) => d?.worlds.map((w) => ({ path: w.path, at: w, ring: w.ground?.find((g) => g.half <= 600) ?? null })) ?? []));
  }

  /** Whatever covers a spot best, other than `not`. */
  private async find(lat: number, lon: number, not: string): Promise<string | Files | null> {
    let best: string | null = null, deep = 60;
    for (const w of await this.known()) {
      if (same(w.path, not) || this.bad.has(w.path) || Math.abs(lat - w.at.lat) > 0.02 || Math.abs(lon - w.at.lon) > 0.04) continue;
      if (!w.ring) w.ring = await fetch(`${w.path.replace(/\/?$/, '/')}world.json`).then((r) => r.json()).then((d: { rings: Ring[] }) => d.rings[0], () => ({ half: 0, cx: 0, cz: 0 }));
      const p = plan(w.at, lat, lon), d = inside(w.ring!, p.x, p.z);
      if (d > deep) { deep = d; best = w.path; }
    }
    return best ?? (await this.draft?.(lat, lon).catch(() => null)) ?? null;
  }

  private asking = false;
  /** Have the world around a spot opened, out of sight; `from` is as things will be there. */
  async ahead(lat: number, lon: number, here: string, from: Baton): Promise<void> {
    if (this.asking || this.less) return;
    this.asking = true;
    try {
      const w = await this.find(lat, lon, here), at = typeof w === 'string' ? w : w ? `${lat.toFixed(4)},${lon.toFixed(4)}` : '';
      if (!w || (this.next && same(this.next.at, at))) return this.done(w && typeof w !== 'string' ? w : null);
      this.drop();
      const next = this.next = this.frame(w, at);
      const app = await next.app;
      if (this.next !== next) return;
      if (!app?.show) { this.bad.add(at); this.drop(); return; }
      await app.show.warm(from);
      if (this.next === next) next.ready = app;
    } catch (e) {
      console.warn('the next place did not open', e);
      if (this.next) this.bad.add(this.next.at);
      this.drop();
    } finally {
      this.asking = false;
    }
  }
  private frame(w: string | Files | null, at: string): Next {
    const spare = this.spare;
    if (w && spare) {
      this.spare = null;
      spare.due();
      spare.tell(w);
      // (THE VERY PROMISE THE FRAME WAS OPENED WITH: it began with the ground alone and may stand before the last of its files is here. A new one was never kept then, and the page waited
      // for good: the suburb on Jack's MacBook, four times of four, 2026-12-25)
      return { frame: spare.frame, at, files: typeof w === 'string' ? null : w, ready: null, app: spare.app };
    }
    const doc = this.root.document, frame = doc.createElement('iframe'), here = new URL(this.root.location.href), u = new URL(this.page ?? here.href, here);
    u.search = here.search;
    u.hash = '';
    for (const k of ['photo', 'ride', 'sound', 'day', 'rain', 'when']) u.searchParams.delete(k);
    u.searchParams.set('world', typeof w === 'string' ? w : './');
    u.searchParams.set('joined', '');
    if (!w) u.searchParams.set('early', '');
    if (this.less) u.searchParams.set('less', '');
    this.giving = typeof w === 'string' ? null : w;
    this.trouble = '';
    frame.allow = 'autoplay; fullscreen; clipboard-write; gamepad';
    frame.title = 'The next place';
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;opacity:0;pointer-events:none;z-index:20;transition:opacity .28s linear';
    const next = this.awaited(frame, w, at);
    frame.src = u.href;
    doc.body.append(frame);
    return next;
  }
  private awaited(frame: HTMLIFrameElement, w: string | Files | null, at: string): Next {
    // (four minutes from when it knows its world: a frame may have waited for one much longer than that)
    return { frame, at, files: typeof w === 'string' ? null : w, ready: null, app: new Promise((done) => { this.wait = done; this.due = () => { setTimeout(() => done(null as never), 240000); }; if (w) this.due(); }) };
  }
  private due = (): void => undefined;
  /** A world is on its way and nobody knows yet which files it has: open its frame now, so that the program is read, the graphics card found and
   *  what all worlds share laid ready meanwhile. `first` then gives it its files. Not on a phone, which has no room for that beside the making of a draft. */
  early(): void {
    if (this.fresh) return;
    if (this.spare || this.q.get('early') === 'off' || matchMedia('(pointer: coarse)').matches) return;
    let tell!: (w: string | Files) => void;
    const world = new Promise<string | Files>((f) => { tell = f; });
    const { frame, app } = this.frame(null, '');
    this.spare = { frame, app, world, tell, since: performance.now(), less: this.less, used: false, due: this.due };
    let soon!: (c: Coming) => void;
    this.sooner = { is: new Promise((f) => { soon = f; }), tell: soon };
    let ground!: (f: Files) => void;
    this.ground = { is: new Promise((f) => { ground = f; }), tell: ground };
    this.pieces = []; this.fitting = null;
    this.telling = world;
  }
  /** Whether a frame waits that nobody has told anything, opened before anybody chose a place. After half an hour, or on a card that is to have less since, it is opened anew. */
  get fresh(): boolean { const s = this.spare; return !!s && !s.used && s.less === this.less && performance.now() - s.since < 1.8e6; }
  /** Its card is gone, as after a computer's sleep: it is no use to anybody. */
  stale(w: Window): void { if (this.spare?.frame.contentWindow === w && this.fresh) this.unspare(); }
  private telling: Promise<string | Files> | null = null;
  /** What is known of that world before it is there: it is told to the frame that waits, so that the pictures are open by then. */
  private sooner: { is: Promise<Coming>; tell: (c: Coming) => void } | null = null;
  soon(c: Coming): void { if (this.spare) this.spare.used = true; this.sooner?.tell(c); }
  coming(): Promise<Coming> { return this.sooner?.is ?? new Promise(() => undefined); }
  /** whether a frame waits for a world (none does on a phone) */
  get waits(): boolean { return !!this.spare; }
  /** That world with its ground, its water and its sky alone, while its houses and trees are being made (`lies` in its papers, load.ts): the frame that waits begins to put it up. */
  private ground: { is: Promise<Files>; tell: (f: Files) => void } | null = null;
  lies(f: Files): void { if (this.spare) this.spare.used = true; this.ground?.tell(f); }
  /** ... and what that lacks, as it comes: whoever puts it up is told of each, also of those that came before they asked. */
  private pieces: [Files, Partial<WorldDoc>][] = [];
  private fitting: ((f: Files, doc: Partial<WorldDoc>) => void) | null = null;
  piece(f: Files, doc: Partial<WorldDoc>): void { if (this.fitting) this.fitting(f, doc); else this.pieces.push([f, doc]); }
  fit(on: (f: Files, doc: Partial<WorldDoc>) => void): void { this.fitting = on; for (const p of this.pieces.splice(0)) on(...p); }
  lying(): Promise<Files> { return this.ground?.is ?? new Promise(() => undefined); }
  /** Asked by a frame that was opened early: which world it is to show. */
  told(): Promise<string | Files> { return this.telling ?? new Promise(() => undefined); }
  /** The first world of a page that shows all of them in frames (site/). It is up to that page to show it. */
  first(w: string | Files, at: string): { frame: HTMLIFrameElement; app: Promise<App | null> } {
    const { spare } = this;
    this.spare = null;
    this.close();
    this.spare = spare;
    const n = this.frame(w, at);
    this.shown = n.frame;
    this.held = n.files;
    return n;
  }
  private unspare(): void {
    if (!this.spare) return;
    try { (this.spare.frame.contentWindow as unknown as { photocopy?: App } | null)?.photocopy?.quit(); } catch { /* it had not come so far */ }
    this.spare.frame.remove();
    this.spare = this.telling = this.sooner = this.ground = null;
  }
  /** What was told of the world that is on its way is of no use: a new frame waits for another. */
  anew(): void { if (this.spare && !this.fresh) { this.unspare(); this.early(); } }
  /** Let go of every world; not of a frame that waits for its first one. */
  close(): void {
    this.drop();
    if (!this.fresh) this.unspare();
    const f = this.shown;
    this.shown = null;
    if (!f) return;
    try { (f.contentWindow as unknown as { photocopy?: App } | null)?.photocopy?.quit(); } catch { /* it had not come so far */ }
    f.remove();
    this.done(this.held);
    this.held = null;
  }
  private done(f: Files | null): void { if (f) this.onDone?.(f); }
  /** Said by a world in a frame once it is open. */
  arrived(a: App): void { this.wait?.(a); this.wait = null; }
  failed(why = ''): void { this.trouble = why; this.wait?.(null as never); this.wait = null; }

  private drop(): void { const n = this.next; this.next = null; n?.ready?.quit(); n?.frame.remove(); this.done(n?.files ?? null); }

  /** Go over into the next one. */
  async over(from: App, b: Baton): Promise<void> {
    const n = this.next, app = n?.ready;
    if (!n || !app?.show) return;
    this.next = null;
    await app.show.take(b);
    n.frame.style.opacity = '1';
    n.frame.style.pointerEvents = 'auto';
    n.frame.contentWindow?.focus();
    const was = this.shown, old = this.held;
    this.shown = n.frame;
    this.held = n.files;
    (this.root as unknown as { photocopy: App }).photocopy = app;
    this.root.document.title = n.frame.contentDocument?.title ?? this.root.document.title;
    // a link to the page is one to where one is now
    const u = new URL(this.root.location.href);
    u.hash = '';
    if (this.onOver) this.onOver(app, n.at);
    else if (!/^-?\d/.test(n.at)) { u.searchParams.set('world', n.at); this.root.history.replaceState(null, '', u); }
    setTimeout(() => {
      from.quit();
      if (was) was.remove();
      else for (const e of [...this.root.document.body.children]) if (e !== this.shown && e !== this.next?.frame && e.tagName !== 'SCRIPT') e.remove();
      this.done(old);
    }, 420);
  }
}

const same = (a: string, b: string): boolean => a.replace(/\/$/, '') === b.replace(/\/$/, '');
