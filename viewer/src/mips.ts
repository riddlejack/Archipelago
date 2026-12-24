// The smaller copies of a picture, made without render bundles.
//
// three.js records the drawing of each smaller copy into a render bundle, runs it, and keeps it. In Safari's engine that now and then
// hangs the graphics card: the system starts it anew, and the page has lost its world. Times Square went that way every time, at the
// picture of the flags; Marrakech every second time. A single triangle gains nothing by being recorded, so here it is drawn straight
// away, and what comes out is the same to the last bit (tests/pictures.mjs). `?mips=bundles` leaves it to three.js.
import type * as THREE from 'three/webgpu';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
interface Step { to: N; from: N; layer: number }

export function plainMips(renderer: THREE.WebGPURenderer): void {
  const utils = (renderer.backend as N).textureUtils, tools = utils?._getPassUtils?.();
  if (!tools?._mipmapCreateBundles || new URLSearchParams(location.search).get('mips') === 'bundles') return;
  const device = tools.device, known = new WeakMap<N, { pipeline: N; steps: Step[] }>();
  tools.generateMipmaps = (t: N, encoder: N = null): void => {
    let k = known.get(t);
    if (!k) {
      const dimension = t.textureBindingViewDimension || '2d-array', pipeline = tools.getTransferPipeline(t.format, dimension), layout = pipeline.getBindGroupLayout(0), steps: Step[] = [];
      for (let m = 1; m < t.mipLevelCount; m++) {
        const above = t.createView({ dimension, baseMipLevel: m - 1, mipLevelCount: 1 });
        const from = device.createBindGroup({ layout, entries: [{ binding: 0, resource: tools.mipmapSampler }, { binding: 1, resource: above }, { binding: 2, resource: { buffer: tools.noFlipUniformBuffer } }] });
        for (let layer = 0; layer < t.depthOrArrayLayers; layer++) steps.push({ from, layer, to: t.createView({ dimension: '2d', baseMipLevel: m, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 }) });
      }
      known.set(t, k = { pipeline, steps });
    }
    const e = encoder ?? device.createCommandEncoder({ label: 'mipmaps' });
    for (const s of k.steps) {
      const p = e.beginRenderPass({ colorAttachments: [{ view: s.to, loadOp: 'clear', storeOp: 'store' }] });
      p.setPipeline(k.pipeline);
      p.setBindGroup(0, s.from);
      p.draw(3, 1, 0, s.layer);
      p.end();
    }
    if (!encoder) device.queue.submit([e.finish()]);
  };
}
