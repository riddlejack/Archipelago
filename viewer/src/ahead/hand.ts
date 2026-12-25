// The worker shaders are made ready in: no page waits for it, and it draws nothing.
import type { Ahead, Put } from './index';

// (what of WebGPU is used here; the types of all of it are a package of their own)
type Code = object;
interface Card { createShaderModule(d: { code: string }): Code; createBindGroupLayout(d: object): object; createPipelineLayout(d: object): object; createRenderPipelineAsync(d: object): Promise<object>; createComputePipelineAsync(d: object): Promise<object>; addEventListener(t: string, f: (e: Event) => void): void; destroy(): void }
interface Adapter { features: Set<string>; limits: Record<string, number>; requestDevice(d: object): Promise<Card> }

const FEATURES = ['core-features-and-limits', 'depth-clip-control', 'depth32float-stencil8', 'texture-compression-bc', 'texture-compression-bc-sliced-3d', 'texture-compression-etc2', 'texture-compression-astc', 'texture-compression-astc-sliced-3d', 'timestamp-query', 'indirect-first-instance', 'shader-f16', 'rg11b10ufloat-renderable', 'bgra8unorm-storage', 'float32-filterable', 'float32-blendable', 'clip-distances', 'dual-source-blending', 'subgroups', 'texture-formats-tier1', 'texture-formats-tier2'];

type Stage = { module: number } & Record<string, unknown>;
interface Told { layout: number[] | null; vertex?: Stage; fragment?: Stage; compute?: Stage; label?: string }

let made: Promise<{ device: Card; all: Ahead } | null> | null = null, busy = 0, ended = false, still = 0, haste = false;
const done = new Set<number>(), queue: number[] = [];

async function open(url: string): Promise<{ device: Card; all: Ahead } | null> {
  const adapter = await (navigator as unknown as { gpu?: { requestAdapter(o: object): Promise<Adapter | null> } }).gpu?.requestAdapter({ powerPreference: 'high-performance', featureLevel: 'compatibility', xrCompatible: false });
  if (!adapter) return null;
  const r = await fetch(url, { priority: 'low' } as RequestInit);
  if (!r.ok || !r.body) return null;
  // (a host may have unpacked it on the way, by its headers)
  const raw = await r.arrayBuffer(), head = new Uint8Array(raw, 0, 2), all = JSON.parse(await new Response(head[0] === 0x1f && head[1] === 0x8b ? new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip')) : raw).text()) as Ahead;
  // (the browser's store tells cards apart by all that was asked of them, so this one is asked for word by word as three.js asks: WebGPUBackend.init, GPUFeatureName)
  const device = await adapter.requestDevice({ requiredFeatures: FEATURES.filter((f) => adapter.features.has(f)), requiredLimits: {} });
  device.addEventListener('uncapturederror', (e) => e.preventDefault());
  return { device, all };
}

const codes = new Map<number, Code>(), groups = new Map<number, object>();
async function one(device: Card, all: Ahead, k: number): Promise<void> {
  const told = JSON.parse(all.pipes[k]) as Told;
  const code = (s: Stage | undefined) => {
    if (!s) return undefined;
    let m = codes.get(s.module);
    if (!m) codes.set(s.module, (m = device.createShaderModule({ code: all.codes[s.module].map((l) => all.lines[l]).join('\n') })));
    return { ...s, module: m };
  };
  const layout = told.layout ? device.createPipelineLayout({ bindGroupLayouts: told.layout.map((g) => {
    let l = groups.get(g);
    if (!l) groups.set(g, (l = device.createBindGroupLayout({ entries: JSON.parse(all.groups[g]) as object[] })));
    return l;
  }) }) : 'auto';
  const d = { ...told, layout, vertex: code(told.vertex), fragment: code(told.fragment), compute: code(told.compute) };
  // (what a card refuses here it is asked for again in the place, where it is seen)
  await (told.compute ? device.createComputePipelineAsync(d) : device.createRenderPipelineAsync(d)).catch(() => null);
}

self.onmessage = async ({ data }: MessageEvent<Put>): Promise<void> => {
  if ('rest' in data) { still = performance.now() + data.rest; return; }
  made ??= open(data.url).catch(() => null);
  const got = await made;
  if (!got || ended) return;
  haste ||= !!data.place;
  const { device, all } = got, own = data.place ? all.places[data.place] ?? [] : [], some = (data.place ? own : all.order).filter((k) => !done.has(k));
  for (const k of some) done.add(k);
  if (data.place) queue.unshift(...some); else queue.push(...some);
  const many = data.place ? 6 : 2;
  while (busy < many && queue.length) {
    busy++;
    void (async () => {
      for (let k = queue.shift(); k !== undefined; k = queue.shift()) {
        // (while somebody only looks at the globe there is no haste, and none of it while they turn it)
        while (!haste && performance.now() < still) await new Promise((f) => setTimeout(f, 100));
        await one(device, all, k).catch(() => null);
        if (!haste) await new Promise((f) => setTimeout(f, 12));
      }
      if (--busy === 0) { ended = true; device.destroy(); self.postMessage(done.size); }
    })();
  }
};
