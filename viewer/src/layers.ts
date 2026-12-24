// SMALLER COPIES OF ONE LAYER. A picture of many layers that is filled one at a time, like the shop names (signs.ts: 256 of them), says which one
// changed, and three.js sends only that. But then it draws the smaller copies of every layer anew: 2304 drawing passes for one name, twice in the
// time of twenty frames as a street comes near. GitHub's Mac counted 251 passes a frame there (Soho, 2026-12-24), and those frames took half a
// second. Here only the layer that changed gets its smaller copies again, nine passes. They are drawn straight away and not kept as render bundles,
// which now and then hang the card in Safari's engine (mips.ts).
//
// `texture.userData.blank`: nothing is in it yet but zeros, which is what the card gives by itself; so it is neither sent nor made smaller.
//
// Switch: ?layers=all makes them all, as three.js does.
import type * as THREE from 'three/webgpu';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export function layerByLayer(renderer: THREE.WebGPURenderer): void {
  const b = renderer.backend as N, device = b.device as N, pass = b.isWebGPUBackend ? b.textureUtils?._getPassUtils?.() : null;
  if (!device || !pass?.getTransferPipeline || !pass.mipmapSampler || !pass.noFlipUniformBuffer || new URLSearchParams(location.search).get('layers') === 'all') return;
  const update = b.updateTexture, mips = b.generateMipmaps;
  /** of a picture just sent: the layers that were in it; none if there was nothing to send */
  const part = new WeakMap<THREE.Texture, number[]>(), made = new WeakMap<object, Map<number, { descriptor: N; from: N }[]>>();

  const passes = (t: N, layer: number) => {
    const of = made.get(t) ?? new Map<number, { descriptor: N; from: N }[]>();
    made.set(t, of);
    let list = of.get(layer);
    if (list) return list;
    of.set(layer, (list = []));
    const pipeline = pass.getTransferPipeline(t.format, '2d-array');
    for (let level = 1; level < t.mipLevelCount; level++) {
      const from = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: pass.mipmapSampler }, { binding: 1, resource: t.createView({ dimension: '2d-array', baseMipLevel: level - 1, mipLevelCount: 1 }) }, { binding: 2, resource: { buffer: pass.noFlipUniformBuffer } }] });
      list.push({ descriptor: { colorAttachments: [{ view: t.createView({ dimension: '2d', baseMipLevel: level, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 }), loadOp: 'clear', storeOp: 'store' }] }, from });
    }
    return list;
  };

  b.updateTexture = function (t: N, options: N) {
    part.delete(t);
    if (!t.isDataArrayTexture) return update.call(this, t, options);
    const some = [...(t.layerUpdates as Set<number>)];
    if (some.length) part.set(t, some);
    else if (t.userData.blank) { part.set(t, []); return; }
    t.userData.blank = false;
    update.call(this, t, options);
  };
  b.generateMipmaps = function (t: N, ...more: N[]) {
    const some = part.get(t), on = b.get(t).texture as N;
    if (!some || !on || (on.textureBindingViewDimension ?? '2d-array') !== '2d-array') return mips.call(this, t, ...more);
    if (!some.length) return;
    const e = device.createCommandEncoder({ label: 'smaller copies of a layer' });
    for (const layer of some) for (const p of passes(on, layer)) {
      const r = e.beginRenderPass(p.descriptor);
      r.setPipeline(pass.getTransferPipeline(on.format, '2d-array'));
      r.setBindGroup(0, p.from);
      r.draw(3, 1, 0, layer); // (the shader takes the layer from the number of the instance)
      r.end();
    }
    device.queue.submit([e.finish()]);
  };
}
