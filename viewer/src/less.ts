// HOW MUCH IS PUT ON THE CARD. A phone gets less of everything that lies there. So does a computer whose graphics card has given up on a
// place once (`?less`, asked for by whoever opens it again): the largest copy of every picture is left out, the sun's maps are smaller, and
// the picture has at most a pixel for each of the window's own.

const q = new URLSearchParams(location.search);

/** a phone or a tablet */
export const PHONE = matchMedia('(pointer: coarse)').matches;
/** a computer that has to do with less (`?less=crags,…` is something else: parts of the ground's shader left out, to see what each costs) */
export let LESS = !PHONE && q.has('less') && !/[a-z]/.test(q.get('less') ?? '');
/** said before anything is put there */
export const lighten = (): void => { LESS = !PHONE; };

// Rounds of twelve products and sums each for every one of 65,536 threads, which no compiler can leave out.
const WORK = /* wgsl */`
@group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(1) var<uniform> rounds: vec4u;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) at: vec3u) {
  var v = vec4f(vec3f(at) * 1e-5, .7);
  for (var i = 0u; i < rounds.x; i++) { v = fma(v, vec4f(.9997), v.wxyz * vec4f(1e-4)); }
  out[at.x & 63u] = v;
}`;

/** How many billion products and sums a second the graphics card gets through beside whatever else has it: some 300 for the built-in graphics of an
 *  older laptop, 620 to 860 for GitHub's virtual Macs, by their makers' numbers 2,000 and up for real ones. It takes 20 to 150 ms, on a card of its own, and nobody sees it. NaN where that can't be told. */
export async function strength(): Promise<number> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const card = (navigator as any).gpu, adapter = await card?.requestAdapter({ powerPreference: 'high-performance' }), device = await adapter?.requestDevice();
    if (!device) return NaN;
    const pipe = await device.createComputePipelineAsync({ layout: 'auto', compute: { module: device.createShaderModule({ code: WORK }), entryPoint: 'main' } });
    const out = device.createBuffer({ size: 1024, usage: 128 }), few = 512, many = 16896;
    const task = (rounds: number) => {
      const ask = device.createBuffer({ size: 16, usage: 64 | 8 });
      device.queue.writeBuffer(ask, 0, new Uint32Array([rounds, 0, 0, 0]));
      const set = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: out } }, { binding: 1, resource: { buffer: ask } }] });
      return async (): Promise<number> => {
        const e = device.createCommandEncoder(), p = e.beginComputePass(), t = performance.now();
        p.setPipeline(pipe);
        p.setBindGroup(0, set);
        p.dispatchWorkgroups(1024);
        p.end();
        device.queue.submit([e.finish()]);
        await device.queue.onSubmittedWorkDone();
        return performance.now() - t;
      };
    };
    // (the best of several, for a card that has slept wakes slowly and others may want it; the difference of a long and a short one leaves out the way there and back)
    const short = task(few), long = task(many);
    let a = Infinity, b = Infinity;
    for (let k = 0, t = performance.now(); k < 6 && performance.now() - t < 120; k++) {
      a = Math.min(a, await short());
      if (a > 30) break; // (no card at all, but a program in its place)
      b = Math.min(b, await long());
    }
    device.destroy();
    if (a > 30) return (65536 * few * 12) / a / 1e6;
    return b - a > 0.05 ? (65536 * (many - few) * 12) / (b - a) / 1e6 : Infinity;
  } catch { return NaN; }
}

/** below this a card draws a street at a few frames a second with everything on it, and at so few points that it shows no difference */
const SLOW = 1000;

/** Whether this computer's card is a slow one or shares little memory with everything else that runs: then every place begins with less. (Chrome and its kin
 *  say how much memory there is, up to 8 GB; Intel's graphics from before Arc are slow whatever they say. The rest are tried, once a day.) */
export async function weak(): Promise<boolean> {
  const n = navigator as unknown as { deviceMemory?: number; gpu?: { requestAdapter(): Promise<{ info?: { vendor: string; architecture: string } } | null> } };
  if ((n.deviceMemory ?? 8) < 8) return true;
  const { vendor = '', architecture = '' } = (await n.gpu?.requestAdapter().catch(() => null))?.info ?? {};
  if (vendor === 'intel' && /^gen-/.test(architecture)) return true;
  if (architecture === 'swiftshader') return false; // (a program in place of a card, as our own tests have it: their pictures are to be those of a good one)
  let had: { card: string; day: number; s: number } | null = null;
  const card = `${vendor} ${architecture}`, day = Math.floor(Date.now() / 864e5);
  try { had = JSON.parse(localStorage.getItem('photocopy card') ?? 'null'); } catch { /* it is tried again */ }
  const s = had?.card === card && had.day === day ? had.s : await strength();
  if (Number.isFinite(s)) try { localStorage.setItem('photocopy card', JSON.stringify({ card, day, s: Math.round(s) })); } catch { /* it is tried again the next time */ }
  return s < SLOW;
}
