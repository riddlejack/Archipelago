// THE PICTURE SO FAR, for what is seen through: water bends the bed behind it. To hand it over, three.js ends the pass that draws the
// world, copies, and begins again; and a chip that draws in tiles (Apple's, every phone's) puts its whole picture back to memory and
// fetches it again for that. three did so once for every line of a shader that reads the picture, and once more for its depth: up
// to eight times a frame for the same picture. Here colour and depth are copied together, once.
import type * as THREE from 'three/webgpu';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** `colour` a viewportSharedTexture, `depth` a viewportDepthTexture of the same screen: whoever reads either first has both copied. */
export function oneCopy(renderer: THREE.WebGPURenderer, colour: N, depth: N): void {
  // every reading is a node of its own that knows the first: let that one count
  const kind = Object.getPrototypeOf(colour);
  kind.updateReference = function (this: N) { return this.getBase(); };
  const b = renderer.backend as N, copy = b.copyFramebufferToTexture, lay = b._copyFramebufferToTexture;
  if (!b.isWebGPUBackend || !copy || !lay) return;
  const first = colour.getBase(), second = depth.getBase(), alone = [kind.updateBefore, Object.getPrototypeOf(second).updateBefore];
  let at = -1, into: N = null, with_: THREE.Texture | null = null;
  const both = (frame: N): void => {
    if (at === frame.renderId) return;
    at = frame.renderId;
    const { renderer: r } = frame, target = r.getRenderTarget();
    with_ = null;
    if (target?.depthTexture) {
      const t = second.getTextureForReference(target);
      if (t.image.width !== target.width || t.image.height !== target.height) { t.image.width = target.width; t.image.height = target.height; t.needsUpdate = true; }
      r._textures.updateTexture(t, { renderTarget: target });
      if (b.get(t).texture.format === b.get(target.depthTexture).texture?.format) with_ = t;
    }
    if (!with_) alone[1].call(second, frame);
    alone[0].call(first, frame);
    with_ = null;
  };
  b.copyFramebufferToTexture = function (t: THREE.Texture, context: N, ...a: unknown[]) { into = context; return copy.call(this, t, context, ...a); };
  b._copyFramebufferToTexture = function (encoder: N, t: THREE.Texture, from: N, to: N, ...a: unknown[]) {
    lay.call(this, encoder, t, from, to, ...a);
    if (with_ && !(t as THREE.DepthTexture).isDepthTexture) lay.call(this, encoder, with_, this.get(into.depthTexture).texture, this.get(with_).texture, ...a);
  };
  kind.updateBefore = function (this: N, frame: N) { return this.getBase() === first ? both(frame) : alone[0].call(this, frame); };
  const deep = Object.getPrototypeOf(second);
  deep.updateBefore = function (this: N, frame: N) { return this.getBase() === second ? both(frame) : alone[1].call(this, frame); };
}
