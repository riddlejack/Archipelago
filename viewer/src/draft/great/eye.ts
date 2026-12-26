// A LOOK AT THE PHOTOGRAPH. Neither the map nor the catalogue says how many towers a church has, and that is the first thing anybody sees of it. Its article has a picture. The eye is the seeing half of
// TinyCLIP 39M (Wu et al. 2023, MIT license), its numbers packed to eight bits, 40 MB; what it sees is told by one small table (church.bin) that was fitted on the words "a church with two towers"
// and the like and on 78 open photographs sorted by hand. Tried on photographs it was not fitted on, it is right in four of five where it is sure, and it is sure of two in three. How the towers end
// (a spire, flat, a small dome) it tells better: right in nine of ten where it is sure, and sure of three in four (59 photographs).
// It runs here, in the visitor's browser: nothing leaves the page.
import type { Known } from './site';

const SIDE = 224, MEAN = [0.48145466, 0.4578275, 0.40821073], SPREAD = [0.26862954, 0.26130258, 0.27577711], WIDE = 512, /** by so much the first answer must beat the second */ SURE = 0.2;
const SAYS: Partial<Known>[] = [{ towers: 2, says: ['twin towers'] }, { towers: 1 }, { towers: 0 }, { domes: 1, says: ['crossing dome'] }];
const CAPS: Partial<Known>[] = [{ says: ['pointed spires'] }, { says: ['flat-topped towers'] }, { says: ['domed towers'] }];
type Eye = (px: Float32Array) => Promise<Float32Array>;
const open = new Map<string, Promise<{ eye: Eye; table: Float32Array }>>();
function wake(from: string): Promise<{ eye: Eye; table: Float32Array }> {
  let it = open.get(from); if (it) return it;
  it = (async () => {
    const get = async (f: string): Promise<ArrayBuffer> => { const r = await fetch(`${from}${f}`); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.arrayBuffer(); };
    const [ort, { default: machine }, net, table] = await Promise.all([import('onnxruntime-web'), import('../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url'), get('eye.onnx'), get('church.bin')]);
    ort.env.wasm.wasmPaths = { wasm: new URL(machine, location.href).href }; ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1; ort.env.logLevel = 'error';
    const s = await ort.InferenceSession.create(new Uint8Array(net), { executionProviders: ['wasm'], graphOptimizationLevel: 'basic' });
    return { table: new Float32Array(table), eye: async (px) => { const t = new ort.Tensor('float32', px, [1, 3, SIDE, SIDE]), o = await s.run({ [s.inputNames[0]]: t }), e = Float32Array.from((await o[s.outputNames[0]].getData()) as Float32Array); t.dispose(); return e; } };
  })();
  it.catch(() => open.delete(from)); open.set(from, it); return it;
}
/** What the table makes of what the eye saw: how many towers, and how they end; null for either if it isn't sure. A second table lies behind the first. */
export function tell(seen: Float32Array, table: Float32Array): Partial<Known> | null {
  const a = asked(seen, table, SAYS), b = a?.towers === 0 || a?.domes ? null : asked(seen, table.subarray(SAYS.length * (WIDE + 1)), CAPS); return a || b ? { ...a, ...((a?.says || b) && { says: [...(a?.says ?? []), ...(b?.says ?? [])] }) } : null;
}
function asked(seen: Float32Array, table: Float32Array, SAYS: readonly Partial<Known>[]): Partial<Known> | null {
  let l = 0; for (const v of seen) l += v * v; l = Math.sqrt(l) || 1;
  const s = SAYS.map((_, c) => { let v = table[SAYS.length * WIDE + c]; for (let i = 0; i < WIDE; i++) v += (seen[i] / l) * table[c * WIDE + i]; return v; }), by = s.map((_, i) => i).sort((a, b) => s[b] - s[a]);
  return s[by[0]] - s[by[1]] > SURE ? SAYS[by[0]] : null;
}
/** Whether it is worth the forty megabytes: not for those who save them. */
export const willing = (): boolean => !(navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection?.saveData && !/2g|3g/.test((navigator as { connection?: { effectiveType?: string } }).connection?.effectiveType ?? '');
/** The towers and domes of the church in a photograph; null if it can't say. `from` the folder of the net, with its slash. */
export async function towers(i: ImageBitmap, from: string): Promise<Partial<Known> | null> {
  const { eye, table } = await wake(from), c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(SIDE, SIDE) : Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE }), g = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | null; if (!g) return null;
  // (whole, on gray: a tower must not be cut off)
  const k = SIDE / Math.max(i.width, i.height); g.fillStyle = '#808080'; g.fillRect(0, 0, SIDE, SIDE); g.imageSmoothingQuality = 'high'; g.drawImage(i, (SIDE - i.width * k) / 2, (SIDE - i.height * k) / 2, i.width * k, i.height * k);
  const q = g.getImageData(0, 0, SIDE, SIDE).data, n = SIDE * SIDE, px = new Float32Array(3 * n); for (let c = 0; c < 3; c++) for (let j = 0; j < n; j++) px[c * n + j] = (q[j * 4 + c] / 255 - MEAN[c]) / SPREAD[c];
  return tell(await eye(px), table);
}
