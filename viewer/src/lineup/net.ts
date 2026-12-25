// The network that says what is nearer than what in a photo: Depth Anything V2, small (Yang et al. 2024, Apache 2.0), its numbers packed
// to four bits each, 19 MB. It runs here, on the visitor's graphics card or, without one, on the processor. No photo leaves the page.
import * as ort from 'onnxruntime-web';
import machine from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import { type Picture, resize } from './reading';

const LONG = 518, MEAN = [0.485, 0.456, 0.406], SPREAD = [0.229, 0.224, 0.225];
let ready: Promise<ort.InferenceSession> | null = null;
/** Fetches the network ahead of time, so that it is there when the photo is. */
export function warm(from: string): Promise<ort.InferenceSession> {
  return (ready ??= (async () => {
    ort.env.wasm.wasmPaths = { wasm: new URL(machine, location.href).href }; ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1; ort.env.logLevel = 'error';
    const got = await fetch(from);
    if (!got.ok) throw new Error(`the network is not there: ${got.status}`);
    const bytes = new Uint8Array(await got.arrayBuffer()), gpu = await (navigator as { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu?.requestAdapter().catch(() => null);
    const make = (providers: string[]) => ort.InferenceSession.create(bytes, { executionProviders: providers, graphOptimizationLevel: providers[0] === 'wasm' ? 'basic' : 'all' });
    if (gpu?.features.has('shader-f16')) try { const s = await make(['webgpu']); await run(s, new Float32Array(3 * 14 * 14 * 4), 28, 28); return s; } catch { /* then without */ }
    return make(['wasm']);
  })().catch((e) => { ready = null; throw e; }));
}
async function run(s: ort.InferenceSession, a: Float32Array, w: number, h: number): Promise<{ near: Float32Array; w: number; h: number }> {
  const input = new ort.Tensor('float32', a, [1, 3, h, w]), out = await s.run({ [s.inputNames[0]]: input }), t = out[s.outputNames[0]], near = Float32Array.from((await t.getData()) as Float32Array);
  input.dispose(); t.dispose();
  return { near, w: t.dims[t.dims.length - 1], h: t.dims[t.dims.length - 2] };
}
export async function nearness(p: Picture, from: string): Promise<{ near: Float32Array; w: number; h: number }> {
  const s = await warm(from), k = LONG / Math.max(p.w, p.h), w = Math.round((p.w * k) / 14) * 14, h = Math.round((p.h * k) / 14) * 14, a = new Float32Array(3 * w * h), one = new Float32Array(p.w * p.h);
  for (let c = 0; c < 3; c++) { for (let i = 0; i < one.length; i++) one[i] = (p.data[i * 4 + c] / 255 - MEAN[c]) / SPREAD[c]; a.set(resize(one, p.w, p.h, w, h), c * w * h); }
  const out = await run(s, a, w, h);
  if (!out.near.some((v) => v > 0) || out.near.some((v) => Number.isNaN(v))) throw new Error('the network said nothing');
  return out;
}
