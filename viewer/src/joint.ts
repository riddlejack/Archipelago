// MANY SHAPES, ONE JOB FOR THE CARD. A street in Chicago is parked with thirty kinds of car, each at up to four finenesses, on a dozen kinds of
// wheel, and every one of these was a mesh of its own, once more for its glass and up to four times for its shadow: 270 of the 580 things that
// a frame by the river asks the card for (a virtual Mac of GitHub's, 2026-12-25: 13 of the 49 ms of that frame, most of it the page's own). They
// wear three materials between them. So the shapes of one material lie one after another in one set of buffers (`Shapes`), and those that are drawn with it,
// in one list (`Herd`). three.js prepares that once, and what follows is one plain call to the card for each shape: where its triangles begin
// and which of the list are its own.
//
// WebGPU only: WebGL2 has no first instance. Switch: ?joint=off, every shape a mesh of its own, as before. (The islands' people have the same,
// personal-website site/src/islands/joint.ts.)
import * as THREE from 'three/webgpu';

const OFF = new URLSearchParams(globalThis.location?.search ?? '').get('joint') === 'off';
/** `on`: shapes can be drawn jointly here */
export const joint = { on: false };
/** Meshes whose shader the card has not drawn with yet, for whoever has something else to show until then (cars.ts); taken out by side-by-side.ts. `in`: the world's own picture.
 *  (A river's mirror has shaders of its own. By the Thames the cars had been in that, and so counted as there, long before the street could show them: shadows in the road, and then
 *  bodies with neither wheels nor windows; London on GitHub's Mac, 2026-12-25.) */
export const waited = { on: false, for: new Set<THREE.Object3D>(), in: null as THREE.RenderTarget | null };

/** Where a shape lies: on which page, and its triangles there. */
export interface Lot { page: Page; start: number; count: number }
interface Page { attributes: Record<string, THREE.BufferAttribute>; index: THREE.BufferAttribute; corners: number; numbers: number }

/** More of a list is filled: that much is sent, with what is still owed from before. */
function fill(a: THREE.BufferAttribute | THREE.InterleavedBuffer, from: number, to: number): void {
  // (the card takes whole fours of bytes)
  const step = Math.max(1, 4 / a.array.BYTES_PER_ELEMENT), owed = a.updateRanges[0];
  const start = Math.min(Math.floor(from / step) * step, owed?.start ?? Infinity), end = Math.max(Math.ceil(to / step) * step, owed ? owed.start + owed.count : 0);
  a.clearUpdateRanges();
  a.addUpdateRange(start, end - start);
  a.needsUpdate = true;
}

/** Shapes with the same attributes, one after another in lists that are made long enough for many: `room` corners a page, and three times as many
 *  numbers. A shape with more has a page to itself. */
export class Shapes {
  readonly pages: Page[] = [];
  private readonly at = new WeakMap<object, { page: Page; base: number }>();

  constructor(private readonly room: number) {}

  add(g: THREE.BufferGeometry): Lot {
    const first = g.attributes.position, n = first.count, ix = g.index!;
    // (its glass lies over the same corners)
    let own = this.at.get(first);
    const fits = (p: Page, corners: number): boolean => p.corners + corners <= p.attributes.position.count && p.numbers + ix.count <= p.index.count;
    if (!own || !fits(own.page, 0)) {
      let page = this.pages.find((p) => fits(p, n));
      if (!page) {
        const corners = Math.max(this.room, n), numbers = Math.max(this.room * 3, ix.count * 2), attributes: Page['attributes'] = {};
        for (const [k, a] of Object.entries(g.attributes)) attributes[k] = new THREE.BufferAttribute(new (a.array.constructor as Float32ArrayConstructor)(corners * a.itemSize), a.itemSize, a.normalized);
        this.pages.push((page = { attributes, index: new THREE.BufferAttribute(new Uint32Array(numbers), 1), corners: 0, numbers: 0 }));
      }
      own = { page, base: page.corners };
      this.at.set(first, own);
      for (const [k, a] of Object.entries(g.attributes)) {
        const to = page.attributes[k];
        (to.array as Float32Array).set(a.array as Float32Array, own.base * a.itemSize);
        fill(to, own.base * a.itemSize, (own.base + n) * a.itemSize);
      }
      page.corners += n;
    }
    const { page, base } = own, start = page.numbers;
    // (the card could be told to add the first corner by itself, but an Apple card does so wrongly from 65,536 on, and cars came out in shards: tests/joint.mjs)
    for (let i = 0, to = page.index.array as Uint32Array, from = ix.array; i < ix.count; i++) to[start + i] = from[i] + base;
    fill(page.index, start, start + ix.count);
    page.numbers += ix.count;
    return { page, start, count: ix.count };
  }
}

/** What a joint mesh draws, four numbers a call: how many corners' numbers, how many instances, the first of the numbers, the first instance. */
export interface Calls { n: number; list: number[] }
const known = new WeakMap<THREE.BufferGeometry, Calls>();

/** One of a herd: whose triangles, and their records (`n` of them at the head of `data`). */
export interface Member { lot: Lot; clear: Lot | null; data: Float32Array; n: number }
interface Part { page: Page; mesh: THREE.Mesh; over: THREE.Mesh[]; data: Float32Array; buffer: THREE.InstancedInterleavedBuffer; calls: Calls; clear: Calls }

/** Everything that wears one material, seen by one kind of camera (a layer): a mesh for each page, and one for each thing that is drawn over its glass. */
export class Herd {
  readonly members: Member[] = [];
  private readonly parts: Part[] = [];
  changed = false;
  /** `names`: the records' attributes, four numbers each. `made` hands over each new mesh. */
  constructor(private readonly names: string[], readonly material: THREE.Material, private readonly glass: THREE.Material[], private readonly made: (m: THREE.Mesh, glass: boolean) => void) {}

  private part(page: Page): Part {
    let p = this.parts.find((q) => q.page === page);
    if (!p) {
      const mesh = (m: THREE.Material, glass: boolean): THREE.Mesh => { const o = new THREE.Mesh(new THREE.BufferGeometry(), m); o.frustumCulled = o.visible = false; this.made(o, glass); return o; };
      p = { page, mesh: mesh(this.material, false), over: this.glass.map((m) => mesh(m, true)), data: new Float32Array(0), buffer: null!, calls: { n: 0, list: [] }, clear: { n: 0, list: [] } };
      this.parts.push(p);
    }
    return p;
  }

  private grow(p: Part, floats: number): void {
    const f = this.names.length * 4;
    p.data = new Float32Array(Math.ceil((floats * 1.5) / f / 32) * 32 * f);
    p.buffer = new THREE.InstancedInterleavedBuffer(p.data, f, 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
    const own = this.names.map((_, i) => new THREE.InterleavedBufferAttribute(p.buffer, 4, i * 4));
    for (const [m, calls] of [[p.mesh, p.calls] as const, ...p.over.map((o) => [o, p.clear] as const)]) {
      const g = new THREE.InstancedBufferGeometry();
      g.index = p.page.index;
      for (const [k, a] of Object.entries(p.page.attributes)) g.setAttribute(k, a);
      this.names.forEach((k, i) => g.setAttribute(k, own[i]));
      known.set(g, calls);
      // (the old one isn't disposed of: three.js would take the page's lists off the card with it)
      m.geometry = g;
    }
  }

  /** Lay the members' records one after another, if any has others than it had. */
  gather(): void {
    if (!this.changed) return;
    this.changed = false;
    const f = this.names.length * 4, need = new Map<Page, number>();
    for (const s of this.members) if (s.n) need.set(s.lot.page, (need.get(s.lot.page) ?? 0) + s.n);
    for (const [page, n] of need) { const p = this.part(page); if (n * f > p.data.length) this.grow(p, n * f); }
    for (const p of this.parts) {
      const { calls, clear } = p;
      let at = 0;
      calls.n = clear.n = 0;
      for (const { lot, clear: c, data, n } of this.members) if (n && lot.page === p.page) {
        p.data.set(data.subarray(0, n * f), at * f);
        for (const [to, l] of [[calls, lot], [clear, c]] as const) if (l?.count) {
          const o = to.n++ * 4, { list } = to;
          list[o] = l.count; list[o + 1] = n; list[o + 2] = l.start; list[o + 3] = at;
        }
        at += n;
      }
      for (const [m, to] of [[p.mesh, calls] as const, ...p.over.map((o) => [o, clear] as const)]) {
        m.visible = to.n > 0;
        if (to.n) (m.geometry as THREE.InstancedBufferGeometry).instanceCount = at;
      }
      if (at) { p.buffer.clearUpdateRanges(); p.buffer.addUpdateRange(0, at * f); p.buffer.needsUpdate = true; }
    }
  }
}

/** For whoever wants each shape by itself (take.ts): the plain geometries that a joint one stands for, or null if it is none. */
export function apart(g: THREE.BufferGeometry): THREE.InstancedBufferGeometry[] | null {
  const calls = known.get(g);
  return calls ? Array.from({ length: calls.n }, (_, i) => {
    const [count, n, start, first] = calls.list.slice(i * 4, i * 4 + 4), out = new THREE.InstancedBufferGeometry();
    out.setIndex(new THREE.BufferAttribute((g.index!.array as Uint32Array).slice(start, start + count), 1));
    const lists = new Map<THREE.InterleavedBuffer, THREE.InstancedInterleavedBuffer>();
    for (const [k, a] of Object.entries(g.attributes)) {
      const { data, offset } = a as THREE.InterleavedBufferAttribute;
      if (!data) { out.setAttribute(k, a); continue; }
      if (!lists.has(data)) lists.set(data, new THREE.InstancedInterleavedBuffer((data.array as Float32Array).slice(first * data.stride, (first + n) * data.stride), data.stride, 1));
      out.setAttribute(k, new THREE.InterleavedBufferAttribute(lists.get(data)!, a.itemSize, offset));
    }
    out.instanceCount = n;
    return out;
  }) : null;
}

interface Pass { drawIndexed?: (count: number, times: number, start: number, base: number, first: number) => void }
interface Drawn { geometry: THREE.BufferGeometry; context: unknown }
interface Info { update: (o: unknown, count: number, times: number) => void }
interface Backend { isWebGPUBackend?: boolean; draw: (ro: Drawn, info: Info) => void; get: (o: unknown) => { currentPass?: Pass } }

/** From now on this renderer draws joint geometries by their calls. */
export function jointly(renderer: THREE.WebGPURenderer): void {
  const { backend } = renderer as unknown as { backend: Backend };
  joint.on = !OFF && backend.isWebGPUBackend === true;
  if (!joint.on) return;
  const draw = backend.draw.bind(backend);
  backend.draw = (ro, info) => {
    const calls = known.get(ro.geometry);
    if (!calls) return draw(ro, info);
    const pass = calls.n ? backend.get(ro.context).currentPass : undefined;
    if (!pass) return;
    let sent = 0;
    // (three asks for everything at once: that one call is answered with these)
    pass.drawIndexed = () => {
      delete pass.drawIndexed;
      for (let i = 0, { list, n } = calls; i < n * 4; i += 4) {
        pass.drawIndexed!(list[i], list[i + 1], list[i + 2], 0, list[i + 3]);
        sent += list[i] * list[i + 1];
      }
    };
    try { draw(ro, { update: (o) => info.update(o, sent, 1) }); } finally { delete pass.drawIndexed; }
  };
}
