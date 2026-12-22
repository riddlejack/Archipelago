// The scene pass's targets, one set for each render scale, made ahead of a governor step (renderer.ts, the render scale).
//
// A step changes the scene pass's size (Frame.setScale). Left to three, the pass's render target is resized in the
// step's frame: every texture behind it destroyed and made again at the new size (at his window, 295 MB at tier 0
// to 1, 131 at 1 to 2, 79 at 2 to 3), on the machine that is already too slow. Drawing every tier into a rectangle
// of full-size targets made nothing at a step, but cost 0.5 to 2.6 ms a frame at every lower tier (the clear, the
// resolve, the depth store and the water's copy stay full size). So each tier keeps targets of its own size, and the
// ones a step will need are made before it:
//
// - A set: the pass's colour (its resolve texture, and on WebGPU the multisampled texture three makes with it), its
//   depth (multisampled on WebGPU), on WebGL2 the multisampled renderbuffers three keeps per render target, and the
//   copies the water's viewport textures take of the pass (ViewportTextureNode: one per node, per set). The first
//   set is the pass's own, made by three at the first draw and adopted after it; the others are clones of it at
//   their size (same formats, same sample count: every pipeline made for the first serves them all).
// - Wanted: the set of the scale in force, of the next tier down and of the next tier up (ladderScales, governor.ts;
//   the still's 0.5 is tier 2's set). The reveal's compile makes them whole before the first frame (primeAll). After
//   that, a missing one is made a slice an animation frame (tick): its colour; its depth; its first clear (a clear
//   of the set drawn into it, so WebGPU's zero fill of a new texture and WebGL2's renderbuffers happen here, not in
//   the step's frame); its viewport copies. Down before up.
// - A step: the pass's render target is given the ready set's textures in place (ensure, before the draw): the same
//   RenderTarget object, so three's render context, render objects and pipelines stay; its size set to the set's so
//   PassNode.setSize finds nothing to resize; three's record of its size moved with it, so nothing is flagged for
//   re-making; the pass's texture nodes pointed at the new textures (their bindings follow; no pipeline, as formats
//   and samples are equal); WebGL2's multisampled framebuffer swapped with the set; the viewport copies keyed by set.
//   A set not ready when needed (a canvas resize, an antialias change) is finished at once, as three would have made
//   it, and counted (`late`).
// - Memory: a set not wanted (two tiers or more from the one in force) is dropped once it has gone unused for
//   DROP_MS and all sets together pass DROP_OVER times the set of the start scale (what main holds there); a set
//   whose size is no tier's any more (the canvas resized) is dropped at once.
//
// three r186 internals used: PassNode's _textures and _textureNodes, Renderer._textures (updateTexture, and its
// record of a render target's size), the WebGL2 backend's per-target msaaFrameBuffer / msaaRenderbuffers /
// depthRenderbuffer, ViewportTextureNode.getTextureForReference.
import { PerspectiveCamera, Scene, TextureSource, Vector2, ViewportTextureNode, type RenderTarget, type Texture, type WebGPURenderer } from 'three/webgpu';
import { ladderScales } from './governor';

/** A set two tiers or more away is dropped after this long unused, when the sets together pass DROP_OVER. */
const DROP_MS = 10000;
/** The sets' total against the set of the start scale, past which unwanted sets are dropped. */
const DROP_OVER = 1.5;
/**
 * BEHIND A CLIMB (November 10, 2026, the low-end plan's L3). A start at the floor (a phone's) holds a tiny set, so the
 * sets made on the way up all stayed (DROP_OVER of almost nothing is passed at once, but each waited DROP_MS): six or
 * seven alive 15 s in, 258 MB counted on a phone where three serve. A set not wanted that is smaller than the set in
 * force (left behind by a climb: two tiers or more below it) is dropped once it has gone unused for DROP_BELOW_MS,
 * whatever the total; a set not wanted above the one in force keeps the old rule (a step down from the top is the
 * likelier one). A dropped set is made again a slice a frame before it is wanted, as any; a step of two tiers down
 * that lands on one finishes it at once (counted `late`), as before. Nothing drawn changes. ?climbdrop=off: as before.
 */
const DROP_BELOW_MS = 2000;
const CLIMB_DROP = (() => {
  try {
    return new URLSearchParams(location.search).get('climbdrop') !== 'off';
  } catch {
    return true;
  }
})();
/** The slices of a set's making: colour, depth, first clear, viewport copies. */
const STEPS = 4;
const STEP_NAMES = ['colour', 'depth', 'clear', 'copies'];

type Tex = Texture & { renderTarget: RenderTarget | null; isRenderTargetTexture: boolean };
type TexturesInner = { get(o: object): Record<string, unknown>; has(o: object): boolean; updateTexture(t: Texture, o?: object): void };
type BackendInner = { isWebGLBackend?: boolean; get(o: object): Record<string, unknown>; gl?: WebGL2RenderingContext };
type PassInner = {
  renderTarget: RenderTarget;
  _textures: Record<string, Texture>;
  _textureNodes: Record<string, { updateTexture(): void }>;
  _previousTextureNodes?: Record<string, { updateTexture(): void }>;
};
type VNode = { generateMipmaps: boolean; getTextureForReference(r: object | null): Texture };
type GlMsaa = { msaaFrameBuffer?: WebGLFramebuffer; msaaRenderbuffers?: WebGLRenderbuffer[]; depthRenderbuffer?: WebGLRenderbuffer };

interface TargetSet {
  w: number;
  h: number;
  /** what the viewport copies are cached under while this set is the pass's */
  key: object;
  colour: Tex;
  depth: Tex;
  /** slices done (STEPS: ready) */
  step: number;
  gl: GlMsaa | null;
  used: number;
}

export interface TargetSlice {
  /** animation frame (three's frame id), what was made, its size, the CPU ms it took */
  frame: number;
  what: string;
  w: number;
  h: number;
  ms: number;
  late: boolean;
}
export interface TargetsInfo {
  sets: { w: number; h: number; ready: boolean; current: boolean; MB: number }[];
  /** the sets' estimated bytes together, and the start scale's set alone (main's) */
  MB: number;
  baseMB: number;
  late: number;
  dropped: number;
  slices: TargetSlice[];
}
export interface Targets {
  /** Before a draw: the set for `scale` given to the pass (finished at once, counted late, if it was not ready). */
  ensure: (scale: number) => void;
  /** After a draw: adopt the pass's first targets; then, if `frame` is a new animation frame and `slice`, one slice
   *  of a wanted set's making; then drop what is not wanted. */
  tick: (scale: number, frame: number, slice: boolean) => void;
  /** Make every wanted set whole now (the reveal's compile, before the first frame shown). */
  primeAll: (scale: number) => void;
  info: () => TargetsInfo;
  dispose: () => void;
}

// ---- the viewport copies, cached by set rather than by render target
const fbKey = new WeakMap<object, object>();
const fbNodes = new WeakMap<object, Set<VNode>>();
const keyTextures = new WeakMap<object, Texture[]>();
let patched = false;
function patchViewport(): void {
  if (patched) return;
  patched = true;
  const proto = ViewportTextureNode.prototype as unknown as VNode & { referenceNode?: { _cacheTextures: WeakMap<object, Texture> }; _cacheTextures: WeakMap<object, Texture> };
  const orig = proto.getTextureForReference;
  proto.getTextureForReference = function (this: typeof proto, reference: object | null = null): Texture {
    const key = reference ? fbKey.get(reference) : undefined;
    if (!key || !reference) return orig.call(this, reference);
    let nodes = fbNodes.get(reference);
    if (!nodes) fbNodes.set(reference, (nodes = new Set()));
    nodes.add(this);
    const cache = this.referenceNode ? this.referenceNode._cacheTextures : this._cacheTextures;
    const had = cache.has(key);
    const t = orig.call(this, key);
    if (!had) {
      // three's clone shares its image with every other clone: each set's copy gets its own, so a swap of sets is
      // not a change of size
      t.source = new TextureSource({ ...(t.image as object) });
      let list = keyTextures.get(key);
      if (!list) keyTextures.set(key, (list = []));
      list.push(t);
    }
    return t;
  };
}

/** The scene pass's sets (above), for one PassNode (`sp`), whose MSAA colour is stored when `storeColour`. */
export function passTargets(renderer: WebGPURenderer, sp: unknown, storeColour: boolean): Targets {
  patchViewport();
  const R = renderer as unknown as { _textures: TexturesInner; backend: BackendInner };
  const P = sp as PassInner;
  const rt = P.renderTarget;
  const glb = R.backend.isWebGLBackend === true;
  const sets = new Map<string, TargetSet>();
  let cur: TargetSet | null = null;
  const firstKey = {};
  fbKey.set(rt, firstKey);
  const db = new Vector2();
  const sizeAt = (s: number): [number, number] => {
    renderer.getDrawingBufferSize(db);
    return [Math.floor(db.x * s), Math.floor(db.y * s)];
  };
  const k = (w: number, h: number): string => w + 'x' + h;
  const slices: TargetSlice[] = [];
  let late = 0;
  let dropped = 0;
  let base = 0;
  let lastSliceFrame = -1;
  /** set by ensure when it swapped sets: no slice is made in a step's own frame */
  let swapped = false;
  const blank = new Scene();
  const blankCamera = new PerspectiveCamera();
  const usage = (globalThis as unknown as { GPUTextureUsage?: { TRANSIENT_ATTACHMENT?: number } }).GPUTextureUsage;
  const transient = usage?.TRANSIENT_ATTACHMENT !== undefined;
  /** estimated bytes: resolve 8 a pixel, depth 4 a sample, MSAA colour 8 a sample unless transient (WebGPU) or a
   *  renderbuffer (WebGL2: counted), each viewport copy 8 */
  const bytes = (s: TargetSet): number => {
    const n = rt.samples > 1 ? rt.samples : 1;
    const msaa = n > 1 && (glb || storeColour || !transient) ? 8 * n : 0;
    const copies = keyTextures.get(s.key)?.length ?? 0;
    return s.w * s.h * (8 + 4 * n + msaa + 8 * copies);
  };

  const attach = (s: TargetSet): void => {
    if (s === cur) return;
    const be = glb ? (R.backend.get(rt) as GlMsaa) : null;
    if (be && cur) cur.gl = { msaaFrameBuffer: be.msaaFrameBuffer, msaaRenderbuffers: be.msaaRenderbuffers, depthRenderbuffer: be.depthRenderbuffer };
    const was = cur;
    rt.textures[0] = s.colour;
    rt.depthTexture = s.depth as unknown as RenderTarget['depthTexture'];
    // the setter lets go of the old depth's owner: every set's textures keep the pass's target as theirs
    if (was) was.depth.renderTarget = rt;
    s.depth.renderTarget = rt;
    rt.width = s.w;
    rt.height = s.h;
    rt.viewport.set(0, 0, s.w, s.h);
    rt.scissor.set(0, 0, s.w, s.h);
    if (R._textures.has(rt)) {
      const td = R._textures.get(rt);
      td.width = s.w;
      td.height = s.h;
    }
    P._textures.output = s.colour;
    P._textures.depth = s.depth;
    for (const n of Object.values(P._textureNodes)) n.updateTexture();
    for (const n of Object.values(P._previousTextureNodes ?? {})) n.updateTexture();
    if (be) {
      const g = s.gl ?? {};
      be.msaaFrameBuffer = g.msaaFrameBuffer;
      be.msaaRenderbuffers = g.msaaRenderbuffers;
      be.depthRenderbuffer = g.depthRenderbuffer;
    }
    fbKey.set(rt, s.key);
    cur = s;
  };

  const newSet = (w: number, h: number): TargetSet => {
    const from = cur as TargetSet;
    const clone = (t: Tex, name: string): Tex => {
      const c = t.clone() as Tex;
      c.source = new TextureSource({ width: w, height: h, depth: 1 });
      c.isRenderTargetTexture = true;
      c.renderTarget = rt;
      c.name = name;
      return c;
    };
    const s: TargetSet = { w, h, key: {}, colour: clone(from.colour, from.colour.name), depth: clone(from.depth, 'depth'), step: 0, gl: null, used: 0 };
    sets.set(k(w, h), s);
    return s;
  };

  const doStep = (s: TargetSet, frame: number, isLate: boolean): void => {
    const t0 = performance.now();
    const sampleCount = rt.samples === 0 ? 1 : rt.samples;
    if (s.step === 0) R._textures.updateTexture(s.colour, { sampleCount });
    else if (s.step === 1) R._textures.updateTexture(s.depth, { sampleCount });
    else if (s.step === 2) {
      const was = cur as TargetSet;
      const prev = renderer.getRenderTarget();
      // an empty scene drawn into the set: its pass clears every attachment with the store ops of a real frame
      // (renderer.clear() stores the multisampled colour, which three makes a transient attachment)
      const ac = renderer.autoClear;
      attach(s);
      renderer.setRenderTarget(rt);
      renderer.autoClear = true;
      try {
        renderer.render(blank, blankCamera);
      } finally {
        renderer.autoClear = ac;
        renderer.setRenderTarget(prev);
        attach(was);
      }
    } else if (s.step === 3) {
      const nodes = fbNodes.get(rt);
      if (nodes && nodes.size) {
        const was = fbKey.get(rt) as object;
        const prev = renderer.getRenderTarget();
        fbKey.set(rt, s.key);
        renderer.setRenderTarget(rt);
        try {
          for (const n of nodes) {
            const t = n.getTextureForReference(rt);
            const im = t.image as { width: number; height: number };
            if (im.width !== s.w || im.height !== s.h) {
              im.width = s.w;
              im.height = s.h;
              t.needsUpdate = true;
            }
            const g = t.generateMipmaps;
            t.generateMipmaps = n.generateMipmaps;
            R._textures.updateTexture(t, { renderTarget: rt });
            t.generateMipmaps = g;
          }
        } finally {
          fbKey.set(rt, was);
          renderer.setRenderTarget(prev);
        }
      }
    }
    slices.push({ frame, what: STEP_NAMES[s.step], w: s.w, h: s.h, ms: Math.round((performance.now() - t0) * 100) / 100, late: isLate });
    if (slices.length > 96) slices.shift();
    s.step++;
  };

  const dropSet = (s: TargetSet): void => {
    sets.delete(k(s.w, s.h));
    s.colour.dispose();
    s.depth.dispose();
    for (const t of keyTextures.get(s.key) ?? []) t.dispose();
    keyTextures.delete(s.key);
    const gl = R.backend.gl;
    if (glb && gl && s.gl) {
      if (s.gl.msaaFrameBuffer) gl.deleteFramebuffer(s.gl.msaaFrameBuffer);
      for (const b of s.gl.msaaRenderbuffers ?? []) gl.deleteRenderbuffer(b);
      if (s.gl.depthRenderbuffer) gl.deleteRenderbuffer(s.gl.depthRenderbuffer);
    }
    dropped++;
  };

  /** the scales wanted besides the one in force: the next tier down, then the next up */
  const neighbours = (scale: number): number[] => {
    const L = ladderScales();
    let i = L.indexOf(scale);
    if (i < 0) i = L.reduce((b, v, j) => (Math.abs(v - scale) < Math.abs(L[b] - scale) ? j : b), 0);
    return [L[i + 1], L[i - 1]].filter((v): v is number => v !== undefined && v !== scale);
  };

  const adopt = (): void => {
    if (cur || !R._textures.has(rt) || !rt.depthTexture) return;
    const s: TargetSet = { w: rt.width, h: rt.height, key: firstKey, colour: rt.texture as Tex, depth: rt.depthTexture as unknown as Tex, step: STEPS, gl: null, used: performance.now() };
    sets.set(k(s.w, s.h), s);
    cur = s;
  };

  const ensure = (scale: number): void => {
    if (!cur) return;
    const [w, h] = sizeAt(scale);
    let s = cur;
    if (s.w !== w || s.h !== h) {
      s = sets.get(k(w, h)) ?? newSet(w, h);
      if (s.step < STEPS) late++;
      while (s.step < STEPS) doStep(s, -1, true);
      attach(s);
      swapped = true;
    }
    s.used = performance.now();
    if (!base) base = bytes(s);
  };

  const tick = (scale: number, frame: number, slice: boolean): void => {
    adopt();
    if (!cur) return;
    if (!base) base = bytes(cur);
    const wanted = new Set<string>([k(cur.w, cur.h)]);
    const order: [number, number][] = [];
    for (const sc of neighbours(scale)) {
      const wh = sizeAt(sc);
      wanted.add(k(wh[0], wh[1]));
      order.push(wh);
    }
    if (swapped) {
      // the step's frame: nothing made in it; the next slice waits a frame more
      swapped = false;
      lastSliceFrame = frame + 1;
    } else if (slice && frame > lastSliceFrame) {
      for (const [w, h] of order) {
        const s = sets.get(k(w, h)) ?? newSet(w, h);
        if (s.step < STEPS) {
          doStep(s, frame, false);
          lastSliceFrame = frame;
          break;
        }
      }
    }
    const ladder = new Set(ladderScales().map((sc) => k(...sizeAt(sc))));
    let total = 0;
    for (const s of sets.values()) total += bytes(s);
    const now = performance.now();
    for (const [key, s] of [...sets]) {
      if (s === cur || wanted.has(key)) continue;
      const behind = CLIMB_DROP && s.w * s.h < cur.w * cur.h && now - s.used > DROP_BELOW_MS;
      if (!ladder.has(key) || behind || (total > DROP_OVER * base && now - s.used > DROP_MS)) {
        total -= bytes(s);
        dropSet(s);
      }
    }
  };

  const primeAll = (scale: number): void => {
    adopt();
    if (!cur) return;
    for (const sc of neighbours(scale)) {
      const [w, h] = sizeAt(sc);
      const s = sets.get(k(w, h)) ?? newSet(w, h);
      while (s.step < STEPS) doStep(s, -1, false);
    }
  };

  const info = (): TargetsInfo => {
    const MB = (b: number): number => Math.round(b / 104857.6) / 10;
    let total = 0;
    const list = [...sets.values()].map((s) => {
      const b = bytes(s);
      total += b;
      return { w: s.w, h: s.h, ready: s.step >= STEPS, current: s === cur, MB: MB(b) };
    });
    return { sets: list, MB: MB(total), baseMB: MB(base), late, dropped, slices: slices.slice() };
  };
  (globalThis as unknown as { __islandTargets?: () => TargetsInfo }).__islandTargets = info;

  return {
    ensure,
    tick,
    primeAll,
    info,
    dispose: () => {
      // the set in force goes with the render target (three's own dispose); the others here
      for (const s of [...sets.values()]) if (s !== cur) dropSet(s);
      if (cur) for (const t of keyTextures.get(cur.key) ?? []) t.dispose();
    },
  };
}
