// govsim.mjs (October 28, 2026; the devices audit): the islands' quality governor (site/src/islands/governor.ts, the
// real class, imported as it is) driven on a modelled display and GPU, so its policy can be seen on displays this Mac's
// headless Chrome cannot be (it runs every page at 60 Hz) and compared policy against policy on the same frames.
// No browser, no GPU: a model. Its costs come from measured GPU times; what it shows is the governor's decisions and
// the pacing those decisions give, not a frame rate anyone measured.
//
//   node tools/page-checks/govsim.mjs [--hz 120] [--gpu 15.4,26,15.4] [--policy sixty|old|both] [--seconds 60]
//        [--px 9.6e6] [--dpr 2] [--aastep] [--json]
//
// --gpu    the island's GPU ms a frame at tier 0 with MSAA at the window's device pixels, for each third of the run
//          (rest, the low flight, rest again by default: Australia's October 10 numbers 15.4, 26, 15.4 with the surf
//          building to 18.2 not modelled). A cost may be a range a:b, ramped across its third.
// --px     the drawing buffer at tier 0 (his window: 4000 x 2400 = 9.6e6); --dpr its pixels per CSS px (for the boosts).
// --detailcost  each detail rung's GPU cost over the one below (THE DETAIL RUNGS; default 1.3,1.4); none: --detailcost 99,99.
//
// The model. A display at --hz; the engine's loop as engine.ts runs it (a frame drawn when the stride's periods have
// passed since the last drawn one, by the frames' own timestamps); a drawn frame costs the main thread 2 ms and the GPU
// the island's cost at the render scale (cost x (0.35 + 0.65 x scale^2): a quarter of the pixels saved 40 to 65% on
// October 10), less 13% for the antialias step's post pass, each frame jittered (lognormal, 6%) and one in 40 a
// shadow redraw at 1.5x; the GPU works one frame at a time and the next animation frame waits while it is more than
// a period behind (one frame in flight); a frame begun at vsync t is shown at t + 2 periods (Chrome's pipeline), or at
// the first vsync after its GPU work ends where that is later. The governor is fed
// the GPU's submit-to-done ms, as engine.ts feeds it on WebGPU.
//
// Prints per policy: the states held (tier, boost, stride: seconds and share), the changes with their reasons, and the
// shown frames' pacing (intervals between shown frames: the share at the state's own interval, the share at any
// other interval, which is judder, and frames per second shown).
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i < 0 ? d : process.argv[i + 1];
};
const has = (k) => process.argv.includes(`--${k}`);
const HZ = Number(arg('hz', 120));
const SECONDS = Number(arg('seconds', 60));
const PX = Number(arg('px', 9.6e6));
const DPR = Number(arg('dpr', 2));
const DETAILC = String(arg('detailcost', '1.3,1.4')).split(',').map(Number);
// --query  more of the governor's address for the sixty policy (e.g. steps=tiers: without THE SMALL STEPS)
const QUERY = String(arg('query', ''));
const GPU = String(arg('gpu', '15.4,26,15.4')).split(',').map((s) => s.split(':').map(Number));
const POLICIES = arg('policy', 'both') === 'both' ? ['old', 'sixty'] : [arg('policy', 'sixty')];
const AASTEP = has('aastep');
const JSON_OUT = has('json');

// a virtual clock under the governor's performance.now()
let NOW = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => NOW }, configurable: true, writable: true });
const { IslandGovernor } = await import(pathToFileURL(join(here, '../../site/src/islands/governor.ts')).href);

// a seeded random, so both policies see the same frames
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const gauss = (r) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());

function costAt(t) {
  const third = SECONDS / GPU.length;
  const i = Math.min(GPU.length - 1, Math.floor(t / third));
  const [a, b = a] = GPU[i];
  const f = (t - i * third) / third;
  return a + (b - a) * f;
}

function run(policy) {
  NOW = 0;
  const V = 1000 / HZ;
  const gov = new IslandGovernor(policy === 'old' ? '?policy=old' : QUERY ? `?${QUERY}` : '');
  gov.aaStep = AASTEP;
  gov.aaFloor = true;
  gov.setStart({ adapter: 'apple m5 pro', backend: 'webgpu', pixels: PX, cores: 14, memory: 24 }, null, null, gov.aaFloor);
  gov.prime(Array.from({ length: 60 }, () => V));
  gov.setBoosts(PX, DPR, true);
  const r = rng(7);
  let last = 0;
  let lastDrawn = 0;
  let gpuFree = 0;
  let lastShown = 0;
  const shown = []; // [interval ms, state key]
  const held = new Map();
  let t = 0;
  const end = SECONDS * 1000;
  while (t < end) {
    NOW = t;
    const raw = last ? t - last : 0;
    last = t;
    const stride = gov.stride;
    const due = stride === 1 || !lastDrawn || t - lastDrawn >= gov.period * (stride - 0.5);
    let next = t + V;
    let drew = false;
    if (due) {
      const sp = gov.spec;
      const scale = sp.scale;
      let g = costAt(t / 1000) * (0.35 + 0.65 * scale * scale);
      if (gov.postAA) g *= 0.87;
      for (let d = 0; d < (gov.detail ?? 0); d++) g *= DETAILC[d] ?? 1;
      if (gov.tier >= 3) g *= 0.95;
      g *= Math.exp(0.06 * gauss(r));
      if (r() < 1 / 40) g *= 1.5;
      const cpu = 2 * Math.exp(0.1 * gauss(r));
      const submit = t + cpu;
      const start = Math.max(submit, gpuFree);
      const done = start + g;
      gpuFree = done;
      gov.gpu(done - submit);
      // Chrome's pipeline shows a frame begun at vsync t no sooner than t + 2 periods, later only if its GPU work ends later
      const showAt = Math.max(t + 2 * V, Math.ceil(done / V - 1e-6) * V);
      const key = `t${gov.tier}${gov.postAA ? "aa" : ""}${gov.boost || gov.sub ? ` x${sp.scale}` : ""}${gov.detail ? ` d${gov.detail}` : ""} /${stride}`;
      if (lastShown) shown.push([showAt - lastShown, key, stride]);
      lastShown = showAt;
      lastDrawn = t;
      drew = true;
      // one frame in flight: the next animation frame waits while the GPU is more than a period behind
      next = Math.max(next, Math.ceil((done - V) / V - 1e-6) * V, Math.ceil(submit / V - 1e-6) * V);
    }
    gov.tick(raw, t, drew);
    const key = `tier ${gov.tier}${gov.postAA ? ' post-aa' : ''}${gov.boost || gov.sub ? ` x${gov.spec.scale}` : ''}${gov.detail ? ` d${gov.detail}` : ''} @${Math.round(HZ / gov.stride)} Hz`;
    held.set(key, (held.get(key) ?? 0) + (next - t));
    t = next;
  }
  NOW = end;
  // pacing: an interval at the drawn state's own (stride x V) is even; anything else is judder
  let even = 0;
  const byState = new Map();
  for (const [iv, key, stride] of shown) {
    const ok = Math.abs(iv - stride * V) < 0.5;
    if (ok) even++;
    const e = byState.get(key) ?? [0, 0];
    e[0]++;
    if (!ok) e[1]++;
    byState.set(key, e);
  }
  const fps = shown.length / SECONDS;
  return {
    policy,
    held: [...held].map(([k, ms]) => ({ state: k, s: Math.round(ms / 100) / 10, share: Math.round((ms / end) * 100) })),
    changes: gov.changes.map((c) => ({ at: Math.round(c.at / 100) / 10, tier: c.tier, boost: c.boost ?? null, lock: c.lock, postAA: c.postAA, why: c.why })),
    judderByState: Object.fromEntries([...byState].map(([k, [n, j]]) => [k, `${n} shown, ${Math.round((j / n) * 1000) / 10}% judder`])),
    shown: { frames: shown.length, fps: Math.round(fps * 10) / 10, even: Math.round((even / shown.length) * 1000) / 10, judder: Math.round(((shown.length - even) / shown.length) * 1000) / 10 },
  };
}

const out = POLICIES.map(run);
if (JSON_OUT) console.log(JSON.stringify({ hz: HZ, gpu: GPU, px: PX, dpr: DPR, out }, null, 1));
else
  for (const o of out) {
    console.log(`\n== ${o.policy} at ${HZ} Hz, GPU ${GPU.map((g) => g.join(':')).join(', ')} ms at tier 0, ${(PX / 1e6).toFixed(1)} MP`);
    for (const h of o.held) console.log(`  ${h.state.padEnd(24)} ${String(h.s).padStart(5)} s  ${String(h.share).padStart(3)}%`);
    console.log(`  shown: ${o.shown.fps} fps, ${o.shown.even}% of intervals even, ${o.shown.judder}% judder`);
    for (const [k, v] of Object.entries(o.judderByState)) console.log(`    ${k.padEnd(14)} ${v}`);
    for (const c of o.changes) console.log(`  ${String(c.at).padStart(5)} s  t${c.tier}${c.postAA ? ' aa' : ''}${c.boost ? ` x${c.boost}` : ''} ${c.lock}: ${c.why}`);
  }
