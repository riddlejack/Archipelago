// ONE SHADER FOR THE FRAME AND FOR WHAT MIRRORS IT. The frame's own pass puts out four pictures at once (reuse.ts); the water's mirror, the glass of a street
// and polished steel draw the same world with the same materials into one. So three made each material's shader twice, word for word the same but for the
// last three lines, and making one takes the page 20 to 200 milliseconds: 2.8 seconds of the nine that a first view of Chicago spent on that (2026-12-25).
//
// A shader may put out more than there is room for, the rest is let go. So these pictures are drawn as the pass would draw them: with its list of outputs, and
// with its own target in hand while a shader is written. What the card makes of it is still one for each kind of target.
//
// Switch: ?alike=off makes them twice.
import type * as THREE from 'three/webgpu';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

let pass: { target: N; outputs: N; id: number | null } | null = null;
/** the target that is drawn on as if it were the pass's */
let on: N = null;

/** `target`: the pass's own, `outputs`: what it puts out (`mrt`). */
export function alikeTo(renderer: THREE.WebGPURenderer, target: THREE.RenderTarget, outputs: unknown): void {
  const r = renderer as N, nodes = r._nodes, backend = r.backend, contexts = r._renderContexts;
  if (!backend.isWebGPUBackend || backend.compatibilityMode === true || !nodes?.getForRender || !backend.getRenderCacheKey || !contexts?.get || new URLSearchParams(location.search).get('alike') === 'off') return;
  const first = !nodes.alike;
  pass = { target, outputs, id: null };
  if (!first) return;
  nodes.alike = true;
  const made = nodes.getForRender, key = backend.getRenderCacheKey, context = contexts.get;
  // (a shader is known by its material, and by the number of the kind of picture it is drawn on)
  contexts.get = function (t: N, outputs: N, ...more: N[]) {
    const c = context.call(this, t, outputs, ...more);
    if (t && pass && outputs === pass.outputs && (t === on || t === pass.target)) c.id = pass.id ??= c.id;
    return c;
  };
  nodes.getForRender = function (a: N, b: N) { // (asked several times for each thing drawn: no list of what was asked is made)
    if (!on || !pass || r._renderTarget !== on) return made.call(this, a, b);
    r._renderTarget = pass.target;
    try { return made.call(this, a, b); } finally { r._renderTarget = on; }
  };
  // (three tells pipelines of one shader apart by the first picture alone)
  backend.getRenderCacheKey = function (o: N) { const all = o.context.textures; return key.call(this, o) + (all && all.length > 1 ? `,${all.length}` : ''); };
}

/** Draw on `target`, which is set already, with the pass's own shaders. */
export function alike(renderer: THREE.WebGPURenderer, target: THREE.RenderTarget, draw: () => void): void {
  if (!pass) return draw();
  const r = renderer as N, was = r.getMRT();
  target.texture.name = 'output'; // (by its name a picture has its place among the outputs, and is laid over what is there as the material says)
  r.setMRT(pass.outputs);
  on = target;
  try { draw(); } finally { on = null; r.setMRT(was); }
}
