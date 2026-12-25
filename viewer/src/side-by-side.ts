// SHADERS MADE SIDE BY SIDE. A world is some hundred and fifty shaders. Asked for as they are first drawn, a browser makes them one
// after another while the page stands still: once before the first picture, and again whenever something new comes into view. Asked
// for without waiting, it makes several at once on other cores, and meanwhile what they draw is left out.
//
//   whole(frame)   draws a frame until nothing was left out of it: for a first picture, which has to have everything in it. What it drew
//                  before that is not fit to be kept: `spoilt` says so to whoever keeps something of a frame (shadow maps, temporal.ts).
//   moving(frame)  a frame on the move: what is new to it comes in a few frames later, and the page never stops for it. `came` is
//                  called when it has, again for whoever keeps something. Writing a shader is the page's own work, though, and so is handing over a picture: only
//                  so much that is new is begun in one frame (MOVING), and the card gets few shaders in one that it has not drawn with yet (NEW). The rest of a town
//                  that comes in while one looks at it (App.bring) once held the page for a second at a time.
//   rest(ms)       the camera rests: write some of the shaders for what is out of view (written.ts).
//   sparing(frame) for a world nobody sees yet: a few new things to a frame until all have been drawn once, so that the page is never held up.
//
// The frame itself says which part of its drawing may be done so: again(draw), what is drawn anew every time. All else, a texture painted
// once and kept, and any frame drawn outside of the two, waits for its shaders as three.js does by itself.
//
// A FIRST PICTURE IN SLICES. Its first frame used to do everything at once: write a hundred and fifty shaders and hand the card a gigabyte of
// pictures. On a slow Mac (GitHub's, 2026-12-24) that one call held the page for 14.5 s, half of it waiting for the card to take the pictures,
// and only then did the browser begin to make shaders. So `whole` now goes there in steps, and the page lives on between them:
//
//   gather   a frame that is never shown makes ready what is new, for SLICE milliseconds, and passes over what is ready; the browser makes the
//            first shaders while the page still writes the last. Where going over the whole city takes long by itself, a slice is as much longer:
//            a frame's own work once ate up the slice, and Safari's engine went over all of Soho again for each single shader, a minute long
//   send     large pictures (LARGE) get their room on the card at once, but what is in them follows one at a time, in the gaps
//   use      a card may make the last of a shader only when it first draws with it, in the midst of a frame. A hundred and fifty of those in one
//            frame took GitHub's Macs 7 to 14 s, and a card that is kept so long is taken away (Nairobi, 2026-12-24, was lost every time). So what
//            is new is drawn a few shaders to a frame, more or fewer as the card keeps up, and the next frame waits until it is done
//
// The frames that count are drawn after that, as before.
//
// Switches: ?shaders=wait has every shader waited for where it is first needed. ?slices=off does the first frame in one go, ?sips=off draws with all
// that is new at once.
import type * as THREE from 'three/webgpu';
import { waited as wanted } from './joint';
import { SPELL, breath, inSpells } from './breath';
import { Written } from './written';

/** milliseconds of a frame that makes things ready, and at most; bytes of a picture that is sent by itself; milliseconds of sending between two frames */
const FIRST = 8, MANY = 20, QUICK = 150, SLOW = 500; // shaders drawn with for the first time in the first such frame, and at most (one that kept the card for a third of a second may follow twenty it had by heart); milliseconds of the card after which there are more to the next, or fewer
const SLICE = 26, LONGEST = 900, LARGE = 1 << 18, SENDING = 24;
/** milliseconds of a slice while the page has something else to show, the globe or the paper */
const SPARED = 9;
/** how many of what is ready are gone over all the same in each pass, for the shadows and mirrors that they ask for */
const ASKERS = 3;
/** on the move: milliseconds of a frame that make new things ready (or that share of the frame, up to so many, where frames are long: five in each were one square of houses to a
 *  frame, and at eight frames a second whoever rode through Dumbo saw their water tanks hang in the sky), and shaders in it that the card has not drawn with before */
const MOVING = 5, SHARE = 0.25, MOST = 45, NEW = 2;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type Ask = (o: { scene: unknown }, promises?: Promise<unknown>[] | null) => unknown;

/** What comes in first while one is on the move, and what comes last. The ground, the water, the houses and the trees are asked for before anything that stands
 *  about: on a slow card the river's own shader once waited behind two hundred for street furniture, and somebody stood before a dry bed for half a
 *  minute. And a car's lamps are never there before the car. It holds for all that hangs on `o`. */
export function turn(o: THREE.Object3D, when: 'first' | 'last'): void { o.userData.turn = when === 'first' ? 1 : -1; }
const turns = new WeakMap<THREE.Object3D, number>();
function turnOf(o: THREE.Object3D): number {
  let n = turns.get(o);
  if (n === undefined) { n = 0; for (let q: THREE.Object3D | null = o; q; q = q.parent) if (q.userData.turn) { n = q.userData.turn as number; break; } turns.set(o, n); }
  return n;
}
/** what is first is not waited for longer than this, and what is last waits no longer than twice as long, for a card may refuse one of its shaders */
const PATIENCE = 8000;

export class SideBySide {
  private want: 'wait' | 'whole' | 'moving' = 'wait';
  private mode: 'wait' | 'whole' | 'moving' = 'wait';
  private readonly waits = new Set<Promise<unknown>>();
  /** milliseconds of a first picture: frames that made things ready, pictures sent, shaders waited for */
  private readonly spent = { frames: 0, sent: 0, waited: 0 };
  /** What a first picture came to, for whoever looks for what its time went to; from here on it counts anew. */
  told(): string {
    const { frames, uses, page, card } = this.made, { spent } = this, n = Math.round, was = this.was;
    this.was = { frames, uses, page, card };
    const say = `${frames - was.frames} frames ${n(spent.frames)}, sent ${n(spent.sent)}, waited ${n(spent.waited)}, ${uses - was.uses} uses ${n(page - was.page)} and the card ${n(card - was.card)}`;
    spent.frames = spent.sent = spent.waited = 0;
    return say;
  }
  private was = { frames: 0, uses: 0, page: 0, card: 0 };
  /** shaders made in `whole`, and on the move */
  readonly made = { whole: 0, moving: 0, frames: 0, uses: 0, page: 0, card: 0, warm: 0 };
  private readonly on: boolean;
  /** in slices: how long a frame may make things ready, for how long it has, how many it has, and whether it left any for the next */
  private gather = false;
  /** and whether a long shader may be written over several of them */
  private bites = false;
  private slice_ = SLICE;
  private making = 0;
  private fresh = 0;
  private left = false;
  private pass: unknown = null;
  private asked = 0;
  /** pictures that have their room on the card, and not yet what belongs in it */
  private readonly unsent = new Map<THREE.Texture, { options: unknown; mips: boolean }>();
  private send: (t: THREE.Texture) => void = () => undefined;

  /** while what is new is drawn with for the first time: the shaders that have been, how many more may be in this frame, and whether any had to wait */
  private readonly used = new WeakSet<object>();
  private room: number | null = null;
  private over = false;
  /** and whether that was in a map of shadows, which is only drawn again once it has been given up */
  private overShade = false;
  private done: (() => Promise<unknown>) | null = null;

  /** while things are brought in a few at a time: which have been, and since when this frame has been at it */
  private few: { had: Set<string>; since: number; left: number } | null = null;

  /** what mirrors the world is drawn once and kept, and in a frame that makes things ready much of it is missing: whether that was so, and who has it drawn again */
  private bare = false;
  private mirrors: (() => void) | null = null;
  private kept(context: N, camera: N): boolean { return !!wanted.in && !camera?.isOrthographicCamera && context?.renderTarget !== wanted.in; }
  private anew(): void { if (this.bare) { this.bare = false; this.mirrors?.(); } }

  /** `scene`: on the move only what belongs to it may be left out, never one of the passes laid over the whole picture. */
  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, private readonly spoilt: () => void, private readonly came: () => void) {
    const p = (renderer as unknown as { _pipelines?: { getForRender?: Ask } })._pipelines, ask = p?.getForRender;
    this.on = !!ask && new URLSearchParams(location.search).get('shaders') !== 'wait';
    const r = renderer as unknown as { _renderObjectDirect?: (o: THREE.Object3D, m: THREE.Material, s: THREE.Scene, ...rest: unknown[]) => void; _currentRenderContext?: { id: number } | null }, draw = r._renderObjectDirect;
    if (draw) r._renderObjectDirect = (o, m, s, ...rest) => {
      const f = this.few;
      if (f && s === scene) {
        const k = `${o.id}/${m.uuid}/${r._currentRenderContext?.id}/${rest[4] ?? ''}`;
        if (f.had.has(k)) return;
        if (f.since && performance.now() - f.since > SPELL) { f.left++; return; }
        f.since ||= performance.now();
        f.had.add(k);
      }
      draw.call(renderer, o, m, s, ...rest);
    };
    // Three throws a finished shader away with the last thing that uses it. The mirrors draw the same things on pictures of two kinds by turns, and each time the last of a kind had
    // gone over to the other, its shader was thrown away, to be made anew at the next turn: twelve times over for six materials in thirty metres of a ride through Dumbo, and a card
    // needs up to a second for one (2026-12-25). So what has been made is kept, for as long as the page has its card. `?made=dropped`
    const keep = p as unknown as { _releasePipeline?: () => void; _releaseProgram?: () => void } | undefined;
    if (keep?._releasePipeline && keep._releaseProgram && new URLSearchParams(location.search).get('made') !== 'dropped') keep._releasePipeline = keep._releaseProgram = () => undefined;
    if (!this.on || !p || !ask) return;
    p.getForRender = (o, promises = null) => {
      if (promises || this.mode === 'wait' || (this.mode === 'moving' && o.scene !== scene)) return ask.call(p, o, promises);
      const got: Promise<unknown>[] = [], out = ask.call(p, o, got), mode = this.mode;
      for (const g of got) {
        this.made[mode]++;
        this.waits.add(g);
        const shy = !!this.shy;
        void g.finally(() => { this.waits.delete(g); if (mode === 'moving' && !shy) this.missed = true; });
      }
      return out;
    };
    if ((renderer.backend as N).isWebGPUBackend && new URLSearchParams(location.search).get('slices') !== 'off') { this.slice(renderer as N, scene); this.sip(renderer.backend as N, scene); }
  }

  private sip(b: N, scene: THREE.Scene): void {
    const mine = this, draw = b.draw;
    if (!draw || !b.device?.queue || new URLSearchParams(location.search).get('sips') === 'off') return;
    wanted.on = true;
    this.done = () => b.device.queue.onSubmittedWorkDone();
    b.draw = function (o: N, info: N) {
      const p = this.get(o.pipeline).pipeline;
      if (mine.shy && o.object === mine.shy) { mine.once(this, o, info, p); return; }
      if (mine.mode === 'moving' && o.scene === scene) {
        if (!p) mine.waited(o.object);
        else if (!mine.used.has(p)) { if (!mine.fresher || mine.behind(o.object)) { mine.missed = mine.left = true; mine.waited(o.object); return; } mine.fresher--; }
      } else if (mine.room !== null && o.scene === scene) {
        if (mine.mirrors && mine.kept(o.context, o.camera)) mine.bare = true; // (only what is new goes into it now)
        if (!p || mine.used.has(p)) return;
        if (!mine.room) { mine.over = true; if (o.camera?.isOrthographicCamera) mine.overShade = true; return; }
        mine.room--;
      }
      if (p) mine.used.add(p);
      if (p && wanted.for.size && o.scene === scene && (!wanted.in || o.context?.renderTarget === wanted.in)) wanted.for.delete(o.object);
      draw.call(this, o, info);
    };
  }

  /** on the move: how many shaders new to the card may still go into this frame, and whether something was left out of one since `came` was last called */
  private fresher = NEW;
  private missed = false;
  /** of the frame before and of this one: whether something that comes first was not there yet, and whether anything was not */
  private lacks = { first: false, any: false };
  private lacking = { first: false, any: false };
  private since = { first: 0, any: 0 };
  private waited(o: THREE.Object3D): void { const n = turnOf(o); if (n >= 0) this.lacking.any = true; if (n > 0) this.lacking.first = true; }
  private behind(o: THREE.Object3D): boolean { const n = turnOf(o); return n < 0 ? this.lacks.any : n === 0 && this.lacks.first; }

  private drawing = false;
  /** what the card is at while the page itself has nothing to do: how many shaders it still makes, and how many times it has drawn with new ones; null: nothing */
  get atWork(): string | null { return this.waits.size || this.drawing ? `${this.waits.size} ${this.made.uses}` : null; }
  /** how many shaders new to the card go into one frame now */
  private pace = FIRST;
  /** Draw with every shader once, a few to a frame that is never shown. */
  private async use(frame: () => void): Promise<void> {
    if (!this.done) return;
    // (as many as the card kept up with the last time)
    for (let k = 0; k < 90; k++) {
      const n = (this.room = this.pace); this.over = this.overShade = false; this.fresh = this.making = 0;
      const begun = performance.now();
      try { this.as('whole', frame); } finally { this.room = null; }
      const from = performance.now();
      this.drawing = true;
      await this.done().finally(() => { this.drawing = false; });
      const ms = performance.now() - from;
      this.anew();
      this.made.uses++; this.made.page += from - begun; this.made.card += ms;
      // (every map of shadows drawn anew each time was most of what this took)
      if (this.overShade || !this.over) this.spoilt();
      if (!this.over) return;
      this.pace = ms < QUICK ? Math.min(MANY, n * 2) : ms > SLOW ? Math.max(3, n >> 1) : n;
      await new Promise((r) => requestAnimationFrame(r));
    }
  }

  private slice(r: N, scene: THREE.Scene): void {
    const { _objects: O, _textures: T, backend: b } = r, direct = r._renderObjectDirect, keys: unknown[] = [];
    if (!O?.getChainMap || !T?.updateTexture || !direct) return;
    const mine = this, written = (this.written = new Written(r, scene));
    const wrapped = function (this: N, object: N, material: N, of: N, camera: N, lights: N, group: N, clipping: N, id: N) {
      if (mine.mode === 'whole') {
        keys[0] = object; keys[1] = material; keys[2] = this._currentRenderContext; keys[3] = lights;
        const ready = O.getChainMap(id).get(keys) !== undefined;
        if (!ready) {
          if (mine.mirrors && of === scene && mine.kept(this._currentRenderContext, camera)) mine.bare = true;
          if (mine.fresh && mine.making > mine.slice_) { mine.left = true; return; }
          mine.fresh++;
          const from = performance.now(), before = mine.making;
          // (while the page has something else to show, the longest go over several frames: that of a town's walls held the paper model up for half a second)
          if ((mine.bites || written.halfway(object, material)) && written.can && of === scene && id === null && !camera.isOrthographicCamera && this._currentRenderContext?.renderTarget === wanted.in && !written.write(object, material, camera, lights, clipping, mine.bites ? Math.max(0, mine.slice_ - before) : Infinity)) {
            mine.making = before + performance.now() - from;
            mine.left = true;
            return;
          }
          direct.call(this, object, material, of, camera, lights, group, clipping, id);
          mine.making = before + performance.now() - from; // (it may have asked for shadows or a mirror, and those for more)
          return;
        } else if (mine.gather && of === scene) {
          if (mine.pass !== this._currentRenderContext) { mine.pass = this._currentRenderContext; mine.asked = 0; }
          if (++mine.asked > ASKERS) { if (mine.mirrors && mine.kept(this._currentRenderContext, camera)) mine.bare = true; return; }
        }
      }
      if (mine.mode === 'moving' && of === scene) {
        keys[0] = object; keys[1] = material; keys[2] = this._currentRenderContext; keys[3] = lights;
        if (O.getChainMap(id).get(keys) === undefined) {
          if (mine.making > mine.spare || mine.behind(object)) { mine.missed = mine.left = true; mine.waited(object); return; }
          const from = performance.now(), before = mine.making;
          // (a long one goes over several frames, and the thing itself comes when it is written)
          if (written.on && id === null && !camera.isOrthographicCamera && this._currentRenderContext?.renderTarget === wanted.in && !written.write(object, material, camera, lights, clipping, mine.spare - mine.making)) {
            mine.making = before + performance.now() - from;
            mine.missed = mine.left = true; mine.waited(object);
            return;
          }
          direct.call(this, object, material, of, camera, lights, group, clipping, id);
          mine.making = before + performance.now() - from;
          return;
        }
        // while the camera rests: in the pass itself, before the first thing of it is drawn
        if (mine.resting && id === null && this._currentRenderContext?.renderTarget === wanted.in && !camera.isOrthographicCamera) {
          const ms = mine.resting;
          mine.resting = 0;
          written.lights = lights;
          written.ahead(camera, lights, clipping, ms);
          if (written.done) mine.warm((o, m) => direct.call(this, o, m, of, camera, lights, null, clipping, null));
        }
      }
      direct.call(this, object, material, of, camera, lights, group, clipping, id);
    };
    if (r._handleObjectFunction === direct) r._handleObjectFunction = wrapped;
    r._renderObjectDirect = wrapped;

    const data = b.updateTexture, mips = b.generateMipmaps, update = T.updateTexture;
    b.updateTexture = function (t: N, options: N) {
      if (mine.mode !== 'whole' || t.isRenderTargetTexture || t.isCubeTexture || !(options.width * options.height * (options.depth ?? 1) * 4 > LARGE)) return data.call(this, t, options);
      mine.unsent.set(t, { options, mips: false });
    };
    b.generateMipmaps = function (t: N, ...more: N[]) {
      const u = mine.unsent.get(t);
      if (u) u.mips = true; else mips.call(this, t, ...more);
    };
    this.send = (t) => {
      const u = this.unsent.get(t);
      if (!u) return;
      this.unsent.delete(t);
      data.call(b, t, u.options);
      if (u.mips) mips.call(b, t);
      // slim.ts may have put a smaller one in its place: whoever holds the first has to look again
      T.get(t).version = ++t.version;
    };
    // whoever paints with one before its turn has it sent at once
    T.updateTexture = function (t: N, options?: N) { if (mine.unsent.has(t) && mine.mode !== 'whole') mine.send(t); return update.call(this, t, options); };
  }

  /** Send some of what waits, for so long. */
  private sending(ms: number): void {
    const from = performance.now();
    for (const t of this.unsent.keys()) { this.send(t); if (performance.now() - from > ms) break; }
    this.spent.sent += performance.now() - from;
  }

  /** When the card has done all it was given. */
  async through(): Promise<void> { await this.done?.(); }

  again(draw: () => void): void {
    this.mode = this.want;
    try { draw(); } finally { this.mode = 'wait'; }
  }

  /** what is written before anybody sees it (written.ts), and for how many milliseconds of this frame */
  written: Written | null = null;
  private resting = 0;
  /** The camera rests, and a frame that took so long is about to be drawn: some of it may go to shaders for what is not in view yet. */
  rest(frame: number): void { this.resting = this.written?.left ? Math.min(MOST, Math.max(MOVING, frame * SHARE)) : 0; }

  /** what is out of view and drawn all the same, on three corners in one pixel, for the card to have its shader ready */
  private shy: N = null;
  private shyly = { since: 0, busy: false, drawn: false };
  /** A card makes the last of a shader when it first draws with it, and until it has nothing else is shown: up to a second and a half in a ride on GitHub's Mac, with the page idle. So
   *  whoever stands has that done too, one after another, each when the card is through with the last. */
  private warm(draw: (o: N, m: N) => void): void {
    const w = this.shyly, q = this.written!.fresh, now = performance.now();
    if (w.busy || !q.length) return;
    const { o, m } = q[0], index = o.geometry?.index, n = index ? index.count : (o.geometry?.attributes.position?.count ?? 0);
    w.since ||= now; w.drawn = false;
    if (n >= 3 && o.parent && o.material === m && now - w.since < 4000) {
      this.shy = o;
      try { draw(o, m); } catch (e) { w.drawn = true; console.warn('not drawn ahead', o.name || o.id, e); } finally { this.shy = null; }
      if (!w.drawn) return; // (the browser is still at it)
    }
    q.shift(); w.since = 0;
    if (w.drawn && this.done) { w.busy = true; void this.done().finally(() => { w.busy = false; }); }
  }
  private once(b: N, o: N, info: N, p: N): void {
    if (!p) return;
    this.shyly.drawn = true;
    if (this.used.has(p)) return;
    this.used.add(p); this.made.warm++;
    const pass = b.get(o.context).currentPass, { width, height, scissor } = o.context;
    if (!pass) return;
    pass.setScissorRect(0, 0, 1, 1);
    o.getDrawParameters = () => ({ vertexCount: 3, firstVertex: 0, instanceCount: 1, firstInstance: 0 });
    o.getIndirect = () => null;
    try { Object.getPrototypeOf(b).draw.call(b, o, info); } finally { delete o.getDrawParameters; delete o.getIndirect; if (scissor) b.updateScissor(o.context); else pass.setScissorRect(0, 0, width, height); }
  }

  private spare = MOVING;
  private before = 0;
  moving(frame: () => void): void {
    this.left = false; this.making = 0; this.fresher = NEW;
    const now = performance.now(), { first, any } = this.lacking;
    this.spare = Math.min(MOST, Math.max(MOVING, (now - this.before) * SHARE));
    this.before = now;
    if (!first) this.since.first = now;
    if (!any) this.since.any = now;
    this.lacks = { first: first && now - this.since.first < PATIENCE, any: any && now - this.since.any < 2 * PATIENCE };
    this.lacking = { first: false, any: false };
    this.as('moving', frame);
    if (!this.missed || this.left || this.waits.size) return;
    this.missed = false;
    this.came();
  }

  /** Before all is there that the first picture shows: make ready what is, a slice to each of the screen's frames, until that is done or `enough` says so. */
  async begin(frame: () => void, enough: () => boolean): Promise<void> {
    const next = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, SPARED))); // (what is waited for comes in by steps, a file, then its picture: with nothing between two frames each step took one)
    this.bites = new URLSearchParams(location.search).get('bites') !== 'off';
    for (let k = 0; this.on && k < 400 && !enough(); k++) {
      this.left = false; this.fresh = this.making = 0; this.gather = true; this.made.frames++; this.slice_ = SPARED;
      const from = performance.now();
      this.as('whole', () => this.again(frame));
      this.spent.frames += performance.now() - from;
      this.sending(SENDING);
      this.spoilt();
      await next();
      if (!this.left && !this.unsent.size) break;
    }
    this.gather = this.bites = false; this.slice_ = SLICE;
  }

  /** `mirrors`: what street glass and steel mirror is to be whole as well, and this has it drawn again. (A picture to keep once had it drawn after all this, in one go: 42 shaders that
   *  the card had not drawn with before in a single command, 12 to 14 s of GitHub's Mac, and at Saint-Émilion the card was taken away three times out of three, 2026-12-25.) */
  async whole(frame: () => void, mirrors: (() => void) | null = null): Promise<void> {
    this.mirrors = mirrors; this.bare = false;
    try { await this.entire(frame); } finally { this.mirrors = null; }
  }
  private async entire(frame: () => void): Promise<void> {
    const next = () => new Promise((r) => requestAnimationFrame(r)); // three.js draws shadows once a browser frame
    for (let i = 0, k = 0; this.on && i < 8 && k < 1000; k++) {
      this.left = false; this.fresh = this.making = 0; this.made.frames++;
      const from = performance.now();
      this.as('whole', frame);
      this.anew();
      this.spent.frames += performance.now() - from;
      // (each slice goes over the whole place first. Where that takes a third of a second by itself, slices no longer than that cost GitHub's Mac 15 s of 50)
      this.slice_ = Math.min(LONGEST, Math.max(SLICE, 3 * (performance.now() - from - this.making)));
      if (this.left || this.gather) {
        this.gather = this.left; // (after the last slice comes a frame that counts)
        this.sending(SENDING);
        this.spoilt();
        await next();
        if (!this.gather) await this.settle(frame, next);
        continue;
      }
      i++;
      if (!this.waits.size && !this.unsent.size) return;
      await this.settle(frame, next);
    }
    this.gather = false;
    while (this.unsent.size) this.sending(1e3);
    frame();
  }

  /** Until all that was asked for is there, and has been drawn with once. */
  private async settle(frame: () => void, next: () => Promise<unknown>): Promise<void> {
    while (this.unsent.size) { this.sending(SENDING); await next(); }
    const from = performance.now();
    await Promise.all(this.waits);
    this.spent.waited += performance.now() - from;
    this.spoilt();
    await next();
    await this.use(frame);
    await next();
  }

  async sparing(frame: () => Generator<void, void>): Promise<void> {
    const f = (this.few = { had: new Set<string>(), since: 0, left: 0 });
    this.want = this.on ? 'whole' : 'wait';
    try {
      do { f.since = f.left = 0; await inSpells(frame()); await Promise.all(this.waits); await breath(true); } while (f.left);
    } finally { this.few = null; this.want = 'wait'; }
    this.spoilt();
  }

  private as(how: 'whole' | 'moving', frame: () => void): void {
    this.want = this.on ? how : 'wait';
    try { frame(); } finally { this.want = 'wait'; }
  }
}
