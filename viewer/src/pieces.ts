// THE WORLD IN PIECES. A frame used to be all or nothing: the camera could only move once the whole world had been drawn from its new place. Times Square is
// 14 ms of an M5 Pro, 60 of a small Mac, and half a second of either while another program has the card: then every step of the camera takes half a second too.
//
// So the two are apart. The world is drawn from where the camera stood when it was begun, a piece of it in each of the screen's frames, into pictures that nobody
// sees; and every one of those frames shows the last whole picture from where the camera is by now (temporal.ts, SHOWN LATER). That takes a millisecond or
// two. The camera goes at the screen's own pace whatever the world costs, and the world may cost more: it can be drawn sharper than a frame has time for.
//
// A PIECE is any of: what the page works out for a frame, spread over its yields (app.ts, frame); a face of a mirror; the sun's maps; so many of the things in
// view, in their order; the shade in corners; the light; what is built up. The things are parted in _renderObjectDirect, where each that has had its turn is
// passed over: what the card draws is the same, in several passes that each go on from what the one before left. three.js counts the browser's frames and
// draws shadow maps and such once in each: all the pieces of a world bear the number of the frame it was begun in.
//
// HOW MUCH TO A FRAME. All that is drawn is weighed (its corners, its pixels), and each frame takes its share of what the last world weighed: a half where the
// world is to take two frames, a tenth where it is to take ten. How many is for govern.ts to say.
//
// Whoever draws a frame at once (a photo, a first picture, a film) has the world that was begun thrown away: `drop`.
//
// Switches: ?pieces=off draws all of it in each frame, as before. ?pieces=4 takes four frames always.
import { writing } from './written';
import { cornersSeen } from './houses-seen';
import * as THREE from 'three/webgpu';
import type { Temporal } from './temporal';
import type { Finish } from './finish';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What a thing weighs, in corners: a draw by itself, and a pixel of a pass over the whole picture (from GitHub's Mac, Times Square). */
const DRAW = 900;
const PASS = { gather: 0.55, light: 0.2, built: 0.42 };

/** A camera as it stands, to be put back. */
class Stand {
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly m = [0, 1, 2, 3].map(() => new THREE.Matrix4());
  private near = 0.1; private far = 1; private fov = 50; private aspect = 1; private also: unknown;
  private view: THREE.PerspectiveCamera['view'] = null;
  save(c: THREE.PerspectiveCamera): this {
    this.p.copy(c.position); this.q.copy(c.quaternion);
    [c.projectionMatrix, c.projectionMatrixInverse, c.matrixWorld, c.matrixWorldInverse].forEach((m, i) => this.m[i].copy(m));
    this.near = c.near; this.far = c.far; this.fov = c.fov; this.aspect = c.aspect;
    this.view = c.view ? { ...c.view } : null;
    this.also = c.userData.also;
    return this;
  }
  load(c: THREE.PerspectiveCamera): void {
    c.position.copy(this.p); c.quaternion.copy(this.q);
    [c.projectionMatrix, c.projectionMatrixInverse, c.matrixWorld, c.matrixWorldInverse].forEach((m, i) => m.copy(this.m[i]));
    c.near = this.near; c.far = this.far; c.fov = this.fov; c.aspect = this.aspect;
    c.view = this.view;
    c.userData.also = this.also;
  }
}

export class Pieces {
  /** the screen's frames to a world, and what a frame may take: a share of what the last world weighed */
  every = 1;
  /** the page works no longer than this on the world in one frame, milliseconds, if it can stop */
  page = 6;
  private until = Infinity;
  private whole = 0;
  private spent = 0;
  private room = 0;
  private work: Generator<void, void> | null = null;
  private had: Set<string> | null = null;
  private over = 0;
  private drawn = 0;
  private readonly live = new Stand();
  private readonly eye = new Stand();
  private readonly tick = { id: 0, time: 0, own: { id: 0, time: 0 } };
  /** for looking at: worlds drawn, the frames each took, and what pieces they were in */
  readonly told = { worlds: 0, frames: 0, took: 0, passes: 0, weights: [] as number[] };
  /** milliseconds the page itself needed for a world, of late */
  busy = 0;
  private at = 0;
  /** the page's clock when the world that is shown was begun, and its own (motion.ts) */
  shownAt = 0;

  constructor(private readonly renderer: THREE.WebGPURenderer, scene: THREE.Scene, private readonly pass: THREE.PassNode, private readonly temporal: Temporal, private readonly finish: Finish, private readonly camera: THREE.PerspectiveCamera, private readonly rain: { later: boolean; over(): void }) {
    const r = renderer as N, draw = r._renderObjectDirect, p = pass as N, before = p.updateBefore.bind(p);
    r._renderObjectDirect = (o: THREE.Mesh, m: THREE.Material, s: THREE.Scene, ...rest: N[]): void => {
      if (this.had && s === scene && r._currentRenderContext?.renderTarget === p.renderTarget) {
        const k = `${o.id}/${m.uuid}/${rest[2]?.start ?? ''}/${rest[4] ?? ''}`;
        if (this.had.has(k)) return;
        if (this.drawn && (this.spent >= this.room || performance.now() > this.until)) { this.over++; return; }
        this.had.add(k);
        this.drawn++;
      }
      this.spent += weight(o, rest[2]);
      draw.call(renderer, o, m, s, ...rest);
    };
    // (what is asked for while the last picture is shown is there already; and so is what light and shade ask for, once the pieces are all drawn: three.js would draw the whole world
    // once more for them, in one go)
    p.updateBefore = (f: N) => (this.temporal.held || this.there ? false : before(f));
    this.scene = before;
    // (three.js keeps a thing's shader by how many pictures deep it is drawn. The world's own pass is as deep as whoever asks for it first, so it is given one depth for good: drawn
    // whole or in pieces, what was made for one is there for the other)
    const kept = r._renderContexts, get = kept.get.bind(kept);
    kept.get = (t: unknown, mrt: unknown, depth: number) => get(t, mrt, t && t === p.renderTarget ? 77 : depth);
  }
  private readonly scene: (f: N) => unknown;
  /** the world's own pass has been drawn in pieces, and is being read */
  private there = false;

  /** a world has been begun and is not whole yet */
  get on(): boolean { return !!this.work; }

  /** how much of the world that was begun is still to be drawn, going by what the last one weighed */
  get left(): number { return this.work ? Math.max(0, 1 - this.sum / Math.max(1, this.whole)) : 1; }
  /** The frames that a world begun now will take: as many as are planned, and as much more or less as it has been of late. (Going by the last world alone was two metres wrong for a rider whenever
   *  the plan had changed.) */
  get expected(): number { return Math.max(1, this.every * this.pace); }
  private pace = 1;
  private plan = 1;
  /** the frames that what is still to be drawn will take, at the pace it has gone so far */
  get frames(): number { return (this.count * this.left) / Math.max(0.01, 1 - this.left); }

  /** One of the screen's frames: go on with the world for a share of it. `begin` says how a world is drawn. True when one was made whole. */
  step(begin: () => Generator<void, void>): boolean {
    const f = this.frame, { tick } = this, from = performance.now();
    const wrote = writing.ms;
    this.until = this.every > 1 ? performance.now() + this.page : Infinity;
    this.live.save(this.camera);
    this.spent = 0;
    this.room = this.every <= 1 ? Infinity : Math.max(1, (this.whole || 0) / this.every);
    let done = false;
    tick.own.id = f.frameId; tick.own.time = f.time;
    if (!this.work) {
      this.sum = this.count = this.at = 0;
      this.fresh = true;
      this.told.weights.length = 0;
      this.plan = this.every;
      this.work = begin();
    } else { this.eye.load(this.camera); f.frameId = tick.id; f.time = tick.time; }
    try {
      for (;;) {
        if (this.work.next().done) { done = true; break; }
        if (this.fresh) { this.fresh = false; tick.id = f.frameId; tick.time = f.time; }
        if (this.every > 1 && (this.spent >= this.room || performance.now() > this.until)) break;
      }
    } finally {
      this.sum += this.spent;
      this.count++;
      this.told.weights.push(Math.round(this.spent));
      this.eye.save(this.camera);
      this.live.load(this.camera);
      if (f.frameId < tick.own.id) f.frameId = tick.own.id;
      f.time = Math.max(f.time, tick.own.time);
    }
    this.told.frames++;
    this.at += performance.now() - from - (writing.ms - wrote); // (a shader for something else that was written meanwhile is not its doing)
    if (done) { this.busy += (Math.min(this.at, 150) - this.busy) * (this.busy ? 0.15 : 1); this.work = null; this.whole = this.sum; this.told.worlds++; this.told.took = this.count; if (this.plan > 1) this.pace += (Math.min(3, this.count / this.plan) - this.pace) * 0.4; }
    return done;
  }
  private sum = 0;
  private count = 0;
  private fresh = false;
  private get frame(): { frameId: number; time: number; renderer: unknown } { return (this.renderer as N)._nodes.nodeFrame; }

  /** A world drawn all at once, for what it weighs. */
  atOnce(draw: () => void): void {
    this.drop();
    this.spent = 0;
    draw();
    const n = this.renderer.getDrawingBufferSize(new THREE.Vector2()), k = (this.pass as N).getResolutionScale() ** 2;
    this.whole = this.spent + n.x * n.y * ((PASS.gather + PASS.light) * k + PASS.built);
  }

  /** told when what was begun is thrown away */
  dropped: (() => void) | null = null;
  /** Throw away what was begun. */
  drop(): void {
    if (!this.work) return;
    const w = this.work;
    this.work = null;
    this.had = null;
    this.live.save(this.camera);
    this.eye.load(this.camera);
    try { w.return(); this.temporal.end(); this.dropped?.(); } finally { this.live.load(this.camera); }
  }

  /** The world's own pass, light and shade, piece by piece. `each` draws one (app.ts has its shaders made side by side). */
  *world(each: (draw: () => void) => void): Generator<void, void> {
    const { renderer, pass, temporal, finish } = this, p = pass as N, size = renderer.getDrawingBufferSize(new THREE.Vector2()), k = p.getResolutionScale();
    const drawn = size.x * k * size.y * k;
    this.had = new Set();
    this.rain.later = true;
    try {
      for (let first = true; ; first = false) {
        this.over = this.drawn = 0;
        p.autoClear = first;
        each(() => this.within(1, () => { this.scene({ renderer, frameId: this.frame.frameId }); }));
        this.told.passes++;
        if (!this.over) break;
        yield;
      }
    } finally { this.had = null; p.autoClear = true; this.rain.later = false; }
    each(() => this.within(1, () => this.rain.over()));
    yield;
    each(() => this.within(2, () => finish.ahead(renderer)));
    this.spent += PASS.gather * drawn;
    yield;
    each(() => this.within(1, () => temporal.ahead.lit(renderer)));
    this.spent += PASS.light * drawn;
    yield;
    each(() => this.within(1, () => temporal.ahead.resolve(renderer)));
    this.spent += PASS.built * Math.min(size.x * size.y, temporal.most);
  }

  /** As if it were asked for from within the picture on the screen, `deep` pictures down: three.js keeps its shaders by that, and by the colours that picture is in. */
  private within(deep: number, draw: () => void): void {
    this.there = true;
    const r = this.renderer as N, was = [r.toneMapping, r.outputColorSpace, r.getRenderTarget()];
    r._callDepth += deep;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.ColorManagement.workingColorSpace;
    try { draw(); } finally { this.there = false; r._callDepth -= deep; [r.toneMapping, r.outputColorSpace] = was as [THREE.ToneMapping, string]; r.setRenderTarget(was[2]); }
  }
}

/** Corners sent to the card. */
function weight(o: THREE.Mesh, group: { count: number } | null): number {
  const g = o.geometry as THREE.InstancedBufferGeometry | undefined;
  if (!g?.attributes) return DRAW;
  const all = group?.count ?? cornersSeen(o) ?? g.index?.count ?? g.attributes.position?.count ?? 0, n = Math.min(all, g.drawRange.count);
  const times = (o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : g.isInstancedBufferGeometry ? Math.min(g.instanceCount, 1e6) : 1;
  return DRAW + n * times;
}
