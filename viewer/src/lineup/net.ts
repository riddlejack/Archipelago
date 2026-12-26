// The network that says what is nearer than what in a photo: Depth Anything V2, small (Yang et al. 2024, Apache 2.0), its numbers packed
// to four bits each, 19 MB. And a second one that says what is what: EfficientViT-B1 (Cai et al. 2023, Apache 2.0) trained on ADE20K,
// its 150 answers added up to the five of reading.ts, 10 MB. Both run here, on the visitor's graphics card or, without one, on the processor. No photo leaves the page.
import * as ort from 'onnxruntime-web';
import machine from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import { type Picture, resize } from './reading';

const LONG = 518, MEAN = [0.485, 0.456, 0.406], SPREAD = [0.229, 0.224, 0.225];
const ready = new Map<string, Promise<ort.InferenceSession>>();
/** Fetches the network ahead of time, so that it is there when the photo is. */
export function warm(from: string, side = 28, tall = side): Promise<ort.InferenceSession> {
  const there = ready.get(from); if (there) return there;
  const now = (async () => {
    ort.env.wasm.wasmPaths = { wasm: new URL(machine, location.href).href }; ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1; ort.env.logLevel = 'error';
    const got = await fetch(from);
    if (!got.ok) throw new Error(`the network is not there: ${got.status}`);
    const bytes = new Uint8Array(await got.arrayBuffer()), gpu = await (navigator as { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu?.requestAdapter().catch(() => null);
    const make = (providers: string[]) => ort.InferenceSession.create(bytes, { executionProviders: providers, graphOptimizationLevel: providers[0] === 'wasm' ? 'basic' : 'all' });
    if (gpu?.features.has('shader-f16')) try { const s = await make(['webgpu']); await run(s, new Float32Array(3 * side * tall), side, tall); return s; } catch { /* then without */ }
    return make(['wasm']);
  })().catch((e) => { ready.delete(from); throw e; });
  ready.set(from, now); return now;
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
/** The second network lies beside the first. */
export const beside = (near: string): string => new URL('kinds.onnx', near).href;
const SQUARE = 512;
/** Both networks fetched and tried. The first does without the second. */
export const both = async (near: string): Promise<void> => { const second = warm(beside(near), SQUARE).catch(() => null); await warm(near); await second; };
/** How likely every pixel is sky, a house, green, road or water. The photo lies in the upper left of a square; what is beside it is cut off again. */
export async function kinds(p: Picture, from: string): Promise<{ map: Float32Array; w: number; h: number }> {
  const s = await warm(from, SQUARE), k = SQUARE / Math.max(p.w, p.h), w = Math.round(p.w * k), h = Math.round(p.h * k), a = new Float32Array(3 * SQUARE * SQUARE), one = new Float32Array(p.w * p.h);
  for (let c = 0; c < 3; c++) { for (let i = 0; i < one.length; i++) one[i] = p.data[i * 4 + c] / 255; const small = resize(one, p.w, p.h, w, h), at = c * SQUARE * SQUARE; a.fill(MEAN[c], at, at + SQUARE * SQUARE); for (let y = 0; y < h; y++) a.set(small.subarray(y * w, (y + 1) * w), at + y * SQUARE); }
  const { near: all, w: side } = await run(s, a, SQUARE, SQUARE), W = Math.max(1, Math.round((w * side) / SQUARE)), H = Math.max(1, Math.round((h * side) / SQUARE)), n = all.length / side / side, map = new Float32Array(n * W * H);
  for (let c = 0; c < n; c++) for (let y = 0; y < H; y++) map.set(all.subarray((c * side + y) * side, (c * side + y) * side + W), (c * H + y) * W);
  if (map.some((v) => Number.isNaN(v)) || !map.some((v) => v > 0.01)) throw new Error('the network said nothing');
  return { map, w: W, h: H };
}
