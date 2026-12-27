// A LOOK AT THE PHOTOGRAPH. Neither the map nor the catalogue says how many towers a church has or whether a palace has columns before its door, and that is the first thing anybody sees of it. Its article has a
// picture. The eye is the seeing half of TinyCLIP 39M (Wu et al. 2023, MIT license), its numbers packed to eight bits, 40 MB; what its answer means is told by the small table of reading.ts.
// It runs here, in the visitor's browser: nothing leaves the page.
import { LENGTH, type Seen } from './reading';

const SIDE = 224, LONG = 512, MEAN = [0.48145466, 0.4578275, 0.40821073], SPREAD = [0.26862954, 0.26130258, 0.27577711];
type Eye = (px: Float32Array) => Promise<{ e: Float32Array; p: Float32Array }>;
const open = new Map<string, Promise<{ eye: Eye; table: Float32Array }>>();
function wake(from: string): Promise<{ eye: Eye; table: Float32Array }> {
  let it = open.get(from); if (it) return it;
  it = (async () => {
    const get = async (f: string): Promise<ArrayBuffer> => { const r = await fetch(`${from}${f}`); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.arrayBuffer(); };
    const [ort, { default: machine }, net, table] = await Promise.all([import('onnxruntime-web'), import('../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url'), get('eye.onnx'), get('read.bin')]);
    ort.env.wasm.wasmPaths = { wasm: new URL(machine, location.href).href }; ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1; ort.env.logLevel = 'error';
    const s = await ort.InferenceSession.create(new Uint8Array(net), { executionProviders: ['wasm'], graphOptimizationLevel: 'basic' });
    return { table: new Float32Array(table), eye: async (px) => { const t = new ort.Tensor('float32', px, [1, 3, SIDE, SIDE]), o = await s.run({ [s.inputNames[0]]: t }), [e, p] = await Promise.all(['image_embeds', 'patches'].map(async (k) => Float32Array.from((await o[k].getData()) as Float32Array))); t.dispose(); return { e, p: p.subarray(LONG) }; /* (the first is the glance at the whole) */ } };
  })();
  it.catch(() => open.delete(from)); open.set(from, it); return it;
}
/** The net fetched and awake, before there is a picture. */
export const ready = async (from: string): Promise<void> => { await wake(from); };
/** Whether it is worth the forty megabytes: not for those who save them. */
export const willing = (): boolean => !(navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection?.saveData && !/2g|3g/.test((navigator as { connection?: { effectiveType?: string } }).connection?.effectiveType ?? '');
/** A square picture made small the way the pictures were from which the table learned: every canvas has a way of its own, and its answers tip over where two are about as likely. */
export function shrunk(q: ArrayLike<number>, from: number, to = SIDE): Uint8ClampedArray {
  const k = from / to, wide = 2 * Math.max(1, k), cubic = (x: number): number => { x = Math.abs(x); return x < 1 ? (1.5 * x - 2.5) * x * x + 1 : x < 2 ? ((-0.5 * x + 2.5) * x - 4) * x + 2 : 0; };
  const at = Array.from({ length: to }, (_, i) => { const mid = (i + 0.5) * k, a = Math.max(0, Math.floor(mid - wide + 0.5)), b = Math.min(from, Math.floor(mid + wide + 0.5)), w = Array.from({ length: b - a }, (_, j) => cubic((a + j + 0.5 - mid) / Math.max(1, k))), all = w.reduce((x, y) => x + y, 0); return { a, w: w.map((v) => v / all) }; });
  const mid = new Uint8ClampedArray(to * from * 3), out = new Uint8ClampedArray(to * to * 3);
  for (let y = 0; y < from; y++) for (let x = 0; x < to; x++) { const { a, w } = at[x]; for (let c = 0; c < 3; c++) { let v = 0; for (let j = 0; j < w.length; j++) v += w[j] * q[(y * from + a + j) * 4 + c]; mid[(y * to + x) * 3 + c] = v; } }
  for (let y = 0; y < to; y++) { const { a, w } = at[y]; for (let x = 0; x < to; x++) for (let c = 0; c < 3; c++) { let v = 0; for (let j = 0; j < w.length; j++) v += w[j] * mid[((a + j) * to + x) * 3 + c]; out[(y * to + x) * 3 + c] = v; } }
  return out;
}
/** What it sees in a photograph; null if it can't look. `from` the folder of the net, with its slash. */
export async function see(i: ImageBitmap, from: string): Promise<Seen | null> {
  // (whole, on gray: a tower must not be cut off)
  const m = Math.min(1000, Math.max(i.width, i.height)), k = m / Math.max(i.width, i.height), wide = Math.round(i.width * k), high = Math.round(i.height * k), { eye, table } = await wake(from);
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(m, m) : Object.assign(document.createElement('canvas'), { width: m, height: m }), g = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | null; if (!g) return null;
  g.fillStyle = '#808080'; g.fillRect(0, 0, m, m); g.imageSmoothingQuality = 'high'; g.drawImage(i, (m - wide) >> 1, (m - high) >> 1, wide, high);
  const q = shrunk(g.getImageData(0, 0, m, m).data, m), n = SIDE * SIDE, px = new Float32Array(3 * n); for (let c = 0; c < 3; c++) for (let j = 0; j < n; j++) px[c * n + j] = (q[j * 3 + c] / 255 - MEAN[c]) / SPREAD[c];
  if (table.length !== LENGTH) return null; const { e, p } = await eye(px); /* each made of length 1 */ for (const all of [e, p]) for (let a = 0; a < all.length; a += LONG) { let l = 0; for (let j = 0; j < LONG; j++) l += all[a + j] ** 2; l = Math.sqrt(l) || 1; for (let j = 0; j < LONG; j++) all[a + j] /= l; }
  return { e, p, table };
}
