// SMALLER COPIES OF ONE LAYER. A picture of many layers that is filled one at a time, like the shop names (signs.ts: 256 of them), says which one
// changed, and three.js sends only that. But then it draws the smaller copies of every layer anew: 2304 drawing passes for one name, twice in the
// time of twenty frames as a street comes near. GitHub's Mac counted 251 passes a frame there (Soho, 2026-12-24), and those frames took half a
// second. Here only the layer that changed gets its smaller copies again, nine passes. They are drawn straight away and not kept as render bundles,
// which now and then hang the card in Safari's engine (mips.ts).
//
// And where the page itself has what is in the layers, a byte a spot, as with those names, it makes the copies: while a place opens all the names of a
// street came in one frame, and their two thousand passes kept GitHub's Mac at it for 6.7 seconds, with a dozen frames waiting behind them, until the
// browser gave the card up (Times Square, 2026-12-25). A name's copies are a tenth of a millisecond's reckoning.
//
// `texture.userData.blank`: nothing is in it yet but zeros, which is what the card gives by itself; so it is neither sent nor made smaller.
//
// Switch: ?layers=all makes them all, as three.js does.
import type * as THREE from 'three/webgpu';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The next smaller copy of `layers` pictures of w by h, one after another: each spot the mean of what it covers, as the card reads it between spots. */
export function halved(from: Uint8Array, w: number, h: number, layers: number): Uint8Array<ArrayBuffer> {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8Array(W * H * layers), even = w === 2 * W && h === 2 * H;
  const side = (n: number, N: number) => Array.from({ length: N }, (_, i) => { const at = ((i + 0.5) * n) / N - 0.5, k = Math.max(0, Math.floor(at)); return [k, Math.min(n - 1, k + 1), at - Math.floor(at)] as const; }), across = side(w, W), down = side(h, H);
  for (let l = 0, o = 0; l < layers; l++) for (let j = 0; j < H; j++) {
    const base = l * w * h, r0 = base + down[j][0] * w, r1 = base + down[j][1] * w, v = down[j][2];
    if (even) for (let i = 0, a = r0, b = r1; i < W; i++, a += 2, b += 2) out[o++] = (from[a] + from[a + 1] + from[b] + from[b + 1] + 2) >> 2;
    else for (let i = 0; i < W; i++) { const [a, b, u] = across[i]; out[o++] = Math.round((from[r0 + a] * (1 - u) + from[r0 + b] * u) * (1 - v) + (from[r1 + a] * (1 - u) + from[r1 + b] * u) * v); }
  }
  return out;
}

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
    const { data, width: w, height: h } = (t.image ?? {}) as { data?: Uint8Array; width: number; height: number };
    if (on.format === 'r8unorm' && data instanceof Uint8Array && on.width === w && on.height === h) {
      some.sort((p, q) => p - q);
      for (let i = 0, j = 0; i < some.length; i = j) { // (layers beside one another go together)
        for (j = i + 1; j < some.length && some[j] === some[j - 1] + 1; ) j++;
        let of: Uint8Array = data.subarray(some[i] * w * h, (some[j - 1] + 1) * w * h);
        for (let level = 1, a = w, b = h; level < on.mipLevelCount; level++) {
          of = halved(of, a, b, j - i); a = Math.max(1, a >> 1); b = Math.max(1, b >> 1);
          device.queue.writeTexture({ texture: on, mipLevel: level, origin: [0, 0, some[i]] }, of, { bytesPerRow: a, rowsPerImage: b }, [a, b, j - i]);
        }
      }
      return;
    }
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
