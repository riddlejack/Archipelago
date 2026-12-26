// The network that says what is nearer than what in a photo: Depth Anything V2, small (Yang et al. 2024, Apache 2.0), its numbers packed
// to four bits each, 19 MB. And a second one that says what is what: EfficientViT-B1 (Cai et al. 2023, Apache 2.0) trained on ADE20K,
// its 150 answers added up to the five of reading.ts, 10 MB. Both run here, on the visitor's graphics card or, without one, on the processor. The third, GeoCalib (Veicht et al. 2024, Apache 2.0), says which way
// is up and how far over the horizon each pixel looks, 33 MB with its numbers in eight bits. No photo leaves the page.
import * as ort from 'onnxruntime-web';
import machine from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import type { Fields } from './lens';
import { type Picture, resize } from './reading';

const LONG = 518, MEAN = [0.485, 0.456, 0.406], SPREAD = [0.229, 0.224, 0.225];
const ready = new Map<string, Promise<ort.InferenceSession>>();
/** One thing at a time: on a graphics card the runtime steps out of its own memory when one network starts while another is still at work, and then neither ever answers. */
let last: Promise<unknown> = Promise.resolve(), broken = false;
function alone<T>(what: () => Promise<T>, patience = 45): Promise<T> {
  const now = last.then(async () => {
    if (broken) throw new Error('the networks have stopped');
    let clock: ReturnType<typeof setTimeout> | undefined; const late = new Promise<never>((_, no) => { clock = setTimeout(() => { broken = true; no(new Error('a network does not answer')); }, patience * 1000); });
    try { return await Promise.race([what(), late]); } finally { clearTimeout(clock); }
  });
  last = now.catch(() => null); return now;
}
/** Fetches the network ahead of time, so that it is there when the photo is. */
export function warm(from: string, side = 28, tall = side): Promise<ort.InferenceSession> {
  const there = ready.get(from); if (there) return there;
  const now = (async () => {
    ort.env.wasm.wasmPaths = { wasm: new URL(machine, location.href).href }; ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1; ort.env.logLevel = 'error';
    const parts = await Promise.all((from.endsWith('lens.onnx') ? [`${from}.0`, `${from}.1`] : [from]).map(async (u) => { const got = await fetch(u); if (!got.ok) throw new Error(`the network is not there: ${got.status}`); return got.blob(); }));
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer()), gpu = await (navigator as { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu?.requestAdapter().catch(() => null);
    const make = (providers: string[]) => alone(() => ort.InferenceSession.create(bytes, { executionProviders: providers, graphOptimizationLevel: providers[0] === 'wasm' ? 'basic' : 'all' }));
    if (gpu?.features.has('shader-f16')) try { const s = await make(['webgpu']); await run(s, new Float32Array(3 * side * tall), side, tall); return s; } catch { /* then without */ }
    return make(['wasm']);
  })().catch((e) => { ready.delete(from); throw e; });
  ready.set(from, now); return now;
}
async function run(s: ort.InferenceSession, a: Float32Array, w: number, h: number): Promise<{ near: Float32Array; w: number; h: number }> {
  return alone(async () => {
    const input = new ort.Tensor('float32', a, [1, 3, h, w]), out = await s.run({ [s.inputNames[0]]: input }), t = out[s.outputNames[0]], near = Float32Array.from((await t.getData()) as Float32Array);
    input.dispose(); t.dispose();
    return { near, w: t.dims[t.dims.length - 1], h: t.dims[t.dims.length - 2] };
  });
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
/** And the third, in two pieces, since hosts take no file over 25 MB. */
export const under = (near: string): string => new URL('lens.onnx', near).href;
const SQUARE = 512;
/** All networks fetched and tried. The first does without the others. */
export const both = async (near: string): Promise<void> => { const more = [warm(beside(near), SQUARE), warm(under(near), 416, 320)].map((q) => q.catch(() => null)); await warm(near); await Promise.all(more); };
/** How likely every pixel is sky, a house, green, road or water. The photo lies in the upper left of a square; what is beside it is cut off again. */
export async function kinds(p: Picture, from: string): Promise<{ map: Float32Array; w: number; h: number }> {
  const s = await warm(from, SQUARE), k = SQUARE / Math.max(p.w, p.h), w = Math.round(p.w * k), h = Math.round(p.h * k), a = new Float32Array(3 * SQUARE * SQUARE), one = new Float32Array(p.w * p.h);
  for (let c = 0; c < 3; c++) { for (let i = 0; i < one.length; i++) one[i] = p.data[i * 4 + c] / 255; const small = resize(one, p.w, p.h, w, h), at = c * SQUARE * SQUARE; a.fill(MEAN[c], at, at + SQUARE * SQUARE); for (let y = 0; y < h; y++) a.set(small.subarray(y * w, (y + 1) * w), at + y * SQUARE); }
  const { near: all, w: side } = await run(s, a, SQUARE, SQUARE), W = Math.max(1, Math.round((w * side) / SQUARE)), H = Math.max(1, Math.round((h * side) / SQUARE)), n = all.length / side / side, map = new Float32Array(n * W * H);
  for (let c = 0; c < n; c++) for (let y = 0; y < H; y++) map.set(all.subarray((c * side + y) * side, (c * side + y) * side + W), (c * H + y) * W);
  if (map.some((v) => Number.isNaN(v)) || !map.some((v) => v > 0.01)) throw new Error('the network said nothing');
  return { map, w: W, h: H };
}
/** Which way is up at every pixel, and how far over the horizon it looks (see lens.ts). The network wants the shorter side 320 long and both a multiple of 32. */
export async function camera(p: Picture, from: string): Promise<Fields> {
  const s = await warm(from, 416, 320), k = 320 / Math.min(p.w, p.h), [w, h] = [p.w, p.h].map((v) => Math.min(640, Math.max(32, Math.round((v * k) / 32) * 32))), a = new Float32Array(3 * w * h), one = new Float32Array(p.w * p.h);
  for (let c = 0; c < 3; c++) { for (let i = 0; i < one.length; i++) one[i] = p.data[i * 4 + c] / 255; a.set(resize(one, p.w, p.h, w, h), c * w * h); }
  const got = await alone(async () => {
    const input = new ort.Tensor('float32', a, [1, 3, h, w]), out = await s.run({ [s.inputNames[0]]: input }), of = async (name: string) => { const t = out[name], v = Float32Array.from((await t.getData()) as Float32Array); t.dispose(); return v; };
    const all = { w, h, up: await of('up_field'), upSure: await of('up_confidence'), over: await of('latitude_field'), overSure: await of('latitude_confidence') }; input.dispose(); return all;
  });
  if (got.up.some((v) => Number.isNaN(v)) || !got.upSure.some((v) => v > 0.01)) throw new Error('the network said nothing');
  return got;
}
