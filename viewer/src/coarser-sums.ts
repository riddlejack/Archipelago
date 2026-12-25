// Rock far off, drawn with fewer corners (Cliffs.update). A tile of cliff has a corner every metre or two, however far away it stands: a canyon's walls were
// two million triangles for two hundred thousand pixels, and on a weak card that cost more than all of their colour.
// @ts-expect-error (three ships it without its types)
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { OUT } from './cliff-sums';


export interface CoarserAsk { tiles: { xyz: Float32Array; nk: Int8Array; rgba: Uint8Array; idx: Uint32Array }[] }
/** all steps one behind the other, and where each begins; a step that saves nothing begins where the next does */
export interface Coarser { idx: Uint32Array; from: number[] }

export async function coarser({ tiles }: CoarserAsk): Promise<Coarser[]> {
  await MeshoptSimplifier.ready;
  return tiles.map(({ xyz, nk, rgba, idx }) => {
    const n = xyz.length / 3, looks = new Float32Array(n * 6), parts: Uint32Array[] = [], from = [0];
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) { looks[i * 6 + k] = nk[i * 4 + k] / 127; looks[i * 6 + 3 + k] = rgba[i * 4 + k] / 255; }
    }
    let last = idx;
    for (const out of OUT) {
      // (which way it looks and how it is painted count too, or the light on a wall changes with the step: a corner turned by a right angle is as bad as one that is out by half of what it may be)
      const [got] = MeshoptSimplifier.simplifyWithAttributes(last, xyz, 3, looks, 6, [out * 0.35, out * 0.35, out * 0.35, out * 0.9, out * 0.9, out * 0.9], null, 0, out, ['LockBorder', 'ErrorAbsolute']);
      const worth = got.length < last.length * 0.8;
      if (worth) { parts.push(got); last = got; }
      from.push(from[from.length - 1] + (worth ? got.length : 0));
    }
    const all = new Uint32Array(from[from.length - 1]);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return { idx: all, from };
  });
}
