// SHADERS MADE SIDE BY SIDE. A world is some hundred and fifty shaders. Asked for as they are first drawn, a browser makes them one
// after another while the page stands still: once before the first picture, and again whenever something new comes into view. Asked
// for without waiting, it makes several at once on other cores, and meanwhile what they draw is left out.
//
//   whole(frame)   draws a frame until nothing was left out of it: for a first picture, which has to have everything in it. What it drew
//                  before that is not fit to be kept: `spoilt` says so to whoever keeps something of a frame (shadow maps, temporal.ts).
//   moving(frame)  a frame on the move: what is new to it comes in a few frames later, and the page never stops for it. `came` is
//                  called when it has, again for whoever keeps something.
//
// The frame itself says which part of its drawing may be done so: again(draw), what is drawn anew every time. All else, a texture painted
// once and kept, and any frame drawn outside of the two, waits for its shaders as three.js does by itself.
//
// Switch: ?shaders=wait has every shader waited for where it is first needed.
import type * as THREE from 'three/webgpu';

type Ask = (o: { scene: unknown }, promises?: Promise<unknown>[] | null) => unknown;

export class SideBySide {
  private want: 'wait' | 'whole' | 'moving' = 'wait';
  private mode: 'wait' | 'whole' | 'moving' = 'wait';
  private readonly waits = new Set<Promise<unknown>>();
  /** shaders made in `whole`, and on the move */
  readonly made = { whole: 0, moving: 0 };
  private readonly on: boolean;

  /** `scene`: on the move only what belongs to it may be left out, never one of the passes laid over the whole picture. */
  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, private readonly spoilt: () => void, private readonly came: () => void) {
    const p = (renderer as unknown as { _pipelines?: { getForRender?: Ask } })._pipelines, ask = p?.getForRender;
    this.on = !!ask && new URLSearchParams(location.search).get('shaders') !== 'wait';
    if (!this.on || !p || !ask) return;
    p.getForRender = (o, promises = null) => {
      if (promises || this.mode === 'wait' || (this.mode === 'moving' && o.scene !== scene)) return ask.call(p, o, promises);
      const got: Promise<unknown>[] = [], out = ask.call(p, o, got), mode = this.mode;
      for (const g of got) {
        this.made[mode]++;
        this.waits.add(g);
        void g.finally(() => { this.waits.delete(g); if (mode === 'moving' && !this.waits.size) this.came(); });
      }
      return out;
    };
  }

  again(draw: () => void): void {
    this.mode = this.want;
    try { draw(); } finally { this.mode = 'wait'; }
  }

  moving(frame: () => void): void { this.as('moving', frame); }

  async whole(frame: () => void): Promise<void> {
    for (let i = 0; this.on && i < 8; i++) {
      this.as('whole', frame);
      if (!this.waits.size) return;
      await Promise.all(this.waits);
      this.spoilt();
      await new Promise((r) => requestAnimationFrame(r)); // three.js draws shadows once a browser frame
    }
    frame();
  }

  private as(how: 'whole' | 'moving', frame: () => void): void {
    this.want = this.on ? how : 'wait';
    try { frame(); } finally { this.want = 'wait'; }
  }
}
