// WHILE A ROUGH COPY IS MADE: some four seconds after the click its houses and hills are known, long before their walls and trees are. So the plan of the
// streets that lies on the glass folds up into a paper model, which can be turned by hand meanwhile. When the copy is there it stands behind the glass, seen
// from the very same spot, and the lamp turns the paper into the place.
// How it moves and is drawn is in paper-model.ts, which a worker has; here is what of it belongs to the page.
import type { Paper } from '../../viewer/src/draft/paper';
import type { Pose } from '../../viewer/src/load';
import { calm, el, fingers, wait } from './dom';
import { PaperModel, type Pace, type PaperSays, type PaperWord, type Setting } from './paper-model';
import PaperWorker from './paper-worker?worker';

/** milliseconds a worker has for its first word: then the page draws the paper itself */
const PATIENCE = 4000;

export class Rise {
  readonly root = el('div', { class: 'rise', 'aria-hidden': 'true' });
  /** where words to the model go; until somebody listens they are kept */
  private tell: ((w: PaperWord) => void) | null = null;
  private kept: PaperWord[] = [];
  private worker: Worker | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private still = false;
  private ended = false;
  /** how it went, once it stands, and whether a worker drew it */
  pace: (Pace & { aside: boolean }) | null = null;
  private shown!: (ok: boolean) => void;
  /** true once the paper covers what is under it; false if it never will */
  readonly there = new Promise<boolean>((f) => { this.shown = f; });

  /** `metres`: so much ground the plan shows across the shorter side of the window, with its middle in the middle. */
  constructor(private readonly metres: number, signal: AbortSignal) {
    signal.addEventListener('abort', () => this.end(), { once: true });
    addEventListener('resize', this.fit);
    this.hands();
    if (new URLSearchParams(location.search).get('paper') === 'page' || !('transferControlToOffscreen' in HTMLCanvasElement.prototype)) { this.here(); return; }
    try {
      const worker = (this.worker = new PaperWorker()), canvas = el('canvas'), off = canvas.transferControlToOffscreen();
      const late = setTimeout(() => this.here(), PATIENCE);
      worker.onerror = () => { clearTimeout(late); if (this.tell) this.end(); else this.here(); };
      worker.onmessage = ({ data }: MessageEvent<PaperSays>) => {
        if (!('ready' in data)) return this.hear(data);
        clearTimeout(late);
        if (this.tell || this.ended) return;
        if (!data.ready) return this.here();
        this.listen((w) => worker.postMessage(w));
      };
      this.root.append((this.canvas = canvas));
      worker.postMessage({ canvas: off, as: this.setting }, [off]);
    } catch { this.here(); }
  }
  private get setting(): Setting { return { metres: this.metres, calm, small: matchMedia('(pointer: coarse)').matches, cores: navigator.hardwareConcurrency || 4, w: innerWidth, h: innerHeight, dots: devicePixelRatio }; }
  /** The page draws it, for want of a worker that can. */
  private here(): void {
    if (this.tell || this.ended) return;
    this.worker?.terminate();
    this.worker = null;
    this.canvas?.remove();
    try {
      const model = new PaperModel(this.setting, (w) => this.hear(w));
      this.root.append((this.canvas = model.canvas));
      this.listen((w) => model.hear(w));
    } catch { this.end(); } // (no card for it: the plan stays)
  }
  private listen(tell: (w: PaperWord) => void): void {
    this.tell = tell;
    for (const w of this.kept.splice(0)) tell(w);
  }
  private send(w: PaperWord): void { if (this.ended) return; if (this.tell) this.tell(w); else this.kept.push(w); }

  private hear(w: PaperSays): void {
    if (this.ended) return;
    if ('begun' in w) {
      this.root.setAttribute('data-on', '');
      void wait(calm ? 30 : 320).then(() => this.shown(!this.ended));
    } else if ('pose' in w) {
      if (w.pose) this.root.setAttribute('data-still', '');
      this.posed?.(w.pose);
    } else if ('stands' in w) {
      this.pace = { ...w.pace, aside: !!this.worker };
      if (w.stands) {
        const { width, height } = w.stands, still = el('canvas', { width: String(width), height: String(height) });
        still.getContext('bitmaprenderer')!.transferFromImageBitmap(w.stands);
        this.canvas!.after(still);
        this.leave();
        this.canvas = still;
      }
      this.stood();
    }
  }
  /** The card has its memory back. */
  private leave(): void {
    const { worker } = this;
    this.tell?.({ quit: true });
    if (worker) setTimeout(() => worker.terminate(), this.tell ? 1000 : 0); // (it closes itself, if it still hears)
    this.tell = () => {};
    this.canvas?.remove();
    this.worker = null;
  }

  /** One more piece of the model (viewer/src/draft/paper.ts). */
  add(p: Paper): void { if (!this.still) this.send({ add: p }); }

  private hands(): void {
    const on = new Map<number, [number, number]>(), { root } = this;
    root.addEventListener('pointerdown', (e) => { on.set(e.pointerId, [e.clientX, e.clientY]); try { root.setPointerCapture(e.pointerId); } catch { /* gone already */ } this.turn(0, 0); }); // (held, it no longer turns by itself)
    root.addEventListener('pointermove', (e) => {
      const p = on.get(e.pointerId);
      if (!p || this.still) return;
      const was = [...on.values()], gap = was.length > 1 ? Math.hypot(was[0][0] - was[1][0], was[0][1] - was[1][1]) : 0;
      on.set(e.pointerId, [e.clientX, e.clientY]);
      if (on.size > 1) { const v = [...on.values()], d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]); if (gap > 10 && d > 10) this.nearer(d / gap); return; }
      this.turn((e.clientX - p[0]) * 0.22, (e.clientY - p[1]) * 0.16);
    });
    const off = (e: PointerEvent): void => { on.delete(e.pointerId); };
    root.addEventListener('pointerup', off);
    root.addEventListener('pointercancel', off);
    root.addEventListener('wheel', (e) => { e.preventDefault(); if (this.still) return; if (e.ctrlKey || !fingers(e)) this.nearer(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))); else this.turn(-e.deltaX * 0.15, -e.deltaY * 0.1); }, { passive: false });
  }
  private turn(yaw: number, tilt: number): void { this.send({ turn: [yaw, tilt] }); }
  private nearer(by: number): void { this.send({ nearer: by }); }
  private readonly fit = (): void => this.send({ size: [innerWidth, innerHeight, devicePixelRatio] });

  private posed: ((p: Pose | null) => void) | null = null;
  /** No hand turns it from now on, and it says from where it will be seen: the copy is put up behind it for just that view, while it still folds up, quicker now (`stands`). Null where there is no paper. */
  hold(): Promise<Pose | null> {
    this.still = true;
    if (this.ended) return Promise.resolve(null);
    const pose = new Promise<Pose | null>((f) => { this.posed = f; });
    this.send({ hold: true });
    void wait(6000).then(() => { this.posed?.(null); this.stood(); }); // (nobody waits for a paper that says no more)
    return pose;
  }
  private stood!: () => void;
  /** once it stands, after `hold` */
  readonly stands = new Promise<void>((f) => { this.stood = f; });

  end(): void {
    if (this.ended) return;
    this.ended = true;
    this.shown(false);
    this.posed?.(null);
    this.stood();
    removeEventListener('resize', this.fit);
    this.leave();
    this.kept = [];
    this.root.remove();
  }
}
