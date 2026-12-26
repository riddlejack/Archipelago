// SHADERS WRITTEN WHILE ONE STANDS. Whatever comes into view for the first time needs its shader, and writing that is the page's own work: 30 to 300 milliseconds
// each on a quick computer, in which nothing else can happen. A ride of ninety metres through Dumbo asked for fifty, two seconds and more in all, and on GitHub's slow
// Mac those were its stops, up to a second and a half long (2026-12-25). Every one of them was for something that had been there all along, only out of view, or hidden
// because it was too far off: people by the river, the awnings of the next street.
//
//   ahead   while the camera rests, what has not been drawn yet is written, a bite in each frame: three goes over a shader in stages (setup, analyze, generate, each for
//           both halves), and between two of them a frame can be shown. People first, for theirs are by far the longest; then what is near
//   write   what is needed at once goes the same way, over as many frames as it takes, and meanwhile is left out as it was before (side-by-side.ts)
//
// It is written within the very pass that will draw with it, for what comes out depends on that: its outputs, its lights. The card gets nothing until it is drawn.
//
// Switch: ?written=wanted. Every shader waits then until its thing is first in view, and is written in one go. (GitHub's Mac, a ride at Dumbo, 2026-12-25: 31 frames a second and 8 stops with it, 20 and 12 without.)
import type * as THREE from 'three/webgpu';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type Task = { object: N; material: N; work: Generator<void, void> };

const HALVES = ['fragment', 'vertex'];

/** milliseconds of the page that went to it so far: whoever measures what a picture of the world costs takes them off again (app.ts, pieces.ts) */
export const writing = { ms: 0 };

export class Written {
  readonly on: boolean;
  /** whether three is as it is known here */
  readonly can: boolean;
  /** written ahead, and in how many bites */
  readonly made = { ahead: 0, near: 0, bites: 0, ms: 0, longest: 0 };
  private readonly begun = new Map<string, Task>();
  private list: { o: N; m: N }[] | null = null;
  /** one thing for each shader that has been written, for the card to draw with it once (side-by-side.ts) */
  readonly fresh: { o: N; m: N }[] = [];
  private readonly texts = new Set<unknown>();
  /** materials and things that have been, so that nothing is gone over twice */
  private readonly had = new Set<string>();

  constructor(private readonly r: N, private readonly scene: THREE.Scene) {
    const n = r._nodes;
    this.can = !!(n?._createNodeBuilder && n._createNodeBuilderState && n.nodeBuilderCache && n.getForRenderCacheKey && r._objects?.createRenderObject);
    this.on = this.can && new URLSearchParams(location.search).get('written') !== 'wanted';
  }

  /** Is there still something to be written? */
  get left(): boolean { return this.on && (!this.list || this.list.length > 0 || this.begun.size > 0 || this.fresh.length > 0); }
  /** Is all of it written? */
  get done(): boolean { return !!this.list && !this.list.length && !this.begun.size; }
  /** More of the world is there than before: look over all of it again. */
  again(): void { this.list = null; }

  /** A thing that is wanted now. True once its shader is written; so long as it is not, call again in the next frame. */
  write(object: N, material: N, camera: N, lights: N, clipping: N, ms: number): boolean {
    const id = `${object.id}/${material.id}`;
    const t = this.begun.get(id) ?? this.start(id, object, material, camera, lights, clipping);
    if (!this.bite(t, ms)) return false;
    this.begun.delete(id); this.had.add(id); this.made.near++;
    return true;
  }

  /** Has somebody begun with it and not come to its end? */
  halfway(object: N, material: N): boolean { return this.begun.size > 0 && this.begun.has(`${object.id}/${material.id}`); }

  /** Go on with what nobody has asked for yet, for about so long. */
  ahead(camera: N, lights: N, clipping: N, ms: number): void {
    if (!this.on) return;
    const until = performance.now() + ms;
    this.list ??= this.missing(camera);
    while (performance.now() < until) {
      let id = this.begun.keys().next().value as string | undefined;
      if (id === undefined) {
        const next = this.list.shift();
        if (!next) return;
        id = `${next.o.id}/${next.m.id}`;
        if (this.had.has(id) || !next.o.parent || next.o.material !== next.m) continue;
        this.start(id, next.o, next.m, camera, lights, clipping);
      }
      if (this.bite(this.begun.get(id)!, until - performance.now())) { this.begun.delete(id); this.had.add(id); this.made.ahead++; }
    }
  }

  private missing(camera: N): { o: N; m: N }[] {
    const out: { o: N; m: N; far: number }[] = [], r = this.r, chain = r._objects.getChainMap(null), context = r._currentRenderContext, at = camera.position;
    this.scene.traverse((o: N) => {
      const m = o.material, g = o.geometry;
      if (!m || Array.isArray(m) || !m.isNodeMaterial || !g?.attributes?.position || this.had.has(`${o.id}/${m.id}`)) return;
      // (three draws these twice, each side for itself)
      if (m.transparent && m.side === 2 && m.forceSinglePass === false) return;
      if (chain.get([o, m, context, this.lights]) !== undefined) return;
      const b = g.boundingSphere, e = o.matrixWorld.elements, far = b ? Math.max(0, Math.hypot(b.center.x + e[12] - at.x, b.center.z + e[14] - at.z) - b.radius) : 100;
      out.push({ o, m, far: /^people/.test(o.name) ? -1 : Number.isFinite(far) ? far : 100 });
    });
    return out.sort((a, b) => a.far - b.far);
  }
  private anew(state: N, o: N, m: N): void {
    if (this.texts.has(state)) return;
    this.texts.add(state);
    const text = `${state.vertexShader}${state.fragmentShader}`;
    if (this.texts.has(text)) return;
    this.texts.add(text);
    this.fresh.push({ o, m });
  }
  /** the lights of the pass, for they are part of what a shader is known by */
  lights: N = null;

  private start(id: string, object: N, material: N, camera: N, lights: N, clipping: N): Task {
    const t = { object, material, work: this.stages(object, material, camera, lights, clipping) };
    this.begun.set(id, t);
    return t;
  }

  /** For so long at least, or until it is done: then true. */
  private bite(t: Task, ms: number): boolean {
    const from = performance.now();
    for (;;) {
      const one = performance.now();
      let done = true;
      try { done = !!t.work.next().done; } catch (e) { console.warn('a shader could not be written ahead', t.object.name || t.object.id, e); } // (three writes it anew when it is drawn, and says what is wrong)
      const now = performance.now();
      this.made.bites++; this.made.longest = Math.max(this.made.longest, now - one); this.made.ms += now - one; writing.ms += now - one;
      if (done) return true;
      if (now - from > ms) return false;
    }
  }

  /** What three does in NodeManager.getForRender and NodeBuilder.build (0.186), with a rest after each stage. */
  private *stages(object: N, material: N, camera: N, lights: N, clipping: N): Generator<void, void> {
    const r = this.r, nodes = r._nodes, all = r._objects;
    const o = all.createRenderObject(nodes, r._geometries, r, object, material, this.scene, camera, lights, r._currentRenderContext, clipping, null);
    // (it only lends its name to the shader: nothing of it goes to the card, and nobody else gets to know it)
    o.onDispose = () => all._renderObjects.delete(o);
    try {
      const key = nodes.getForRenderCacheKey(o);
      if (nodes.nodeBuilderCache.has(key)) { this.anew(nodes.nodeBuilderCache.get(key), object, material); return; }
      const b = nodes._createNodeBuilder(o, material);
      b.prebuild();
      yield;
      for (const stage of ['setup', 'analyze', 'generate']) {
        b.setBuildStage(stage);
        if (b.context.position?.isNode) b.flowNodeFromShaderStage('vertex', b.context.position);
        for (const half of HALVES) {
          b.setBuildStage(stage);
          b.setShaderStage(half);
          for (const n of b.flowNodes[half]) if (stage === 'generate') b.flowNode(n); else n.build(b);
          yield;
        }
      }
      b.setBuildStage(null); b.setShaderStage(null);
      b.buildCode(); b.buildUpdateNodes();
      if (!nodes.nodeBuilderCache.has(key)) nodes.nodeBuilderCache.set(key, nodes._createNodeBuilderState(b));
      this.anew(nodes.nodeBuilderCache.get(key), object, material);
    } finally { o.dispose(); }
  }
}
