// SHADERS MADE BEFOREHAND. A place in a city needs some sixty shaders before its first picture, three megabytes of text. A browser takes long over
// them (on GitHub's small Mac Safari's engine 45 seconds, strictly one after another; Chrome 28), and they were asked for only when the whole
// place was there. All that time before, while the place itself is being made, the graphics card had nothing to do.
//
// But nearly all of them are the same from place to place. So a list of what places asked for is kept, text and all, and of the place nearest
// to where one is going the browser makes them while the draft is still in the works. When three.js then asks for a shader that
// is there already, or on its way, it gets that one. Whatever is not on the list is made as ever; whatever is on it in vain is not begun
// any more once the place itself is there.
//
//   shaders/       beside the site's pages, written by site/tools/shaders.mjs when the site is packed: what most of a dozen places have, which is
//                  begun before anybody knows where one is going, and a file for each with what else it has
//   IndexedDB      what this browser asked for in the last few places by itself, for places after the first, and for a page without that file
//
// A list holds only for the program that wrote it: a line changed in one shader, and the old one would be made for nothing. So it bears the
// name of the built file.
//
// Three things make shaders alike that say the same. The names three.js gives to buffers count on through a visit (NodeBuffer_37490): here they
// are counted anew in each shader, which also lets the browser's own store on the disk know them again. Groups of bindings that are laid out
// alike share one layout. And numbers that differ from place to place are read from a list beside the shader (forehand-sums.ts): such a shader is
// a `Told` here, the pipeline and its list, and whoever sets it sets both.
//
// Switch: ?forehand=off (nothing is made ahead or kept; `own` leaves out what the site sends, `sent` what this browser keeps)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

import { fits, form, plain, read, type Form } from './forehand-sums';

/** One shader pipeline: which texts, which layouts of bindings, and all else it was asked for with, as JSON. */
type Pipe = [vertex: number, fragment: number, groups: number[], rest: string];
export interface Listed { program: string; texts: string[]; groups: string[]; pipes: Pipe[]; places: { at: [number, number]; /** so many of its pipes, from the start, are for the first picture */ first: number; pipes: number[] }[] }

interface Made { pipe: Pipe; asked: boolean; /** for the first picture */ first: boolean; is: Promise<N> | null; done: N }

/** how many places a browser keeps the list of */
const PLACES = 4;
/** the built file this is part of; in a page that is served from source there is none, and nothing is kept */
const PROGRAM = /assets\/([\w-]+\.js)/.exec(import.meta.url)?.[1] ?? '';

const said = (): string => new URLSearchParams(location.search).get('forehand') ?? '';
/** Safari's engine makes one at a time, and whoever asks the card for anything meanwhile waits until all are done that it was given. */
const alone = (): boolean => /AppleWebKit\//.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent);

/** A shader's text as it was asked for: by which form it is drawn, if by any, and with which numbers. */
class Text { constructor(readonly own: number, readonly form: number, readonly numbers: Float32Array<ArrayBuffer> | null, readonly group: number, readonly module: () => N) {} getCompilationInfo(): N { return this.module().getCompilationInfo(); } }
/** A pipeline and the numbers of its own that it is drawn with. */
class Told { constructor(readonly pipe: N, readonly group: number, readonly numbers: N) {} }
/** What stands for the numbers of one half of a shader among its bindings: 0 the corners', 1 the pixels'. */
const LISTED = [1, 2].map((visibility, binding) => ({ binding, visibility, buffer: {} }));

/** What the site sends: a list of what most places have, and which places it has, each in a file of its own with what is left. */
interface Sent { program: string; common: string; places: { at: [number, number]; file: string }[] }
function nearest<T extends { at: [number, number] }>(l: T[], at: [number, number]): T {
  const far = (p: [number, number]): number => { const x = ((p[1] - at[1] + 540) % 360) - 180; return (x * Math.cos((p[0] * Math.PI) / 180)) ** 2 + (p[0] - at[0]) ** 2; };
  return l.reduce((a, b) => (far(b.at) < far(a.at) ? b : a));
}
const numbered = (keys: Map<string, number>, k: string): number => { let n = keys.get(k); if (n === undefined) keys.set(k, (n = keys.size)); return n; };

export class Forehand {
  /** pipelines made ahead, how many of them were asked for, and how many were asked for that nobody had made */
  made = 0; met = 0; missed = 0;
  private readonly texts = new Map<string, number>();
  private readonly groups = new Map<string, number>();
  private readonly pipes = new Map<string, Made>();
  private readonly modules = new Map<number, N>();
  private readonly layouts = new Map<number, N>();
  private readonly forms = new Map<string, { t: number; form: Form }[]>();
  private readonly groupOf = new WeakMap<object, number>();
  private readonly groupsOf = new WeakMap<object, number[]>();
  private readonly make: { module: (d: N) => N; group: (d: N) => N; bind: (d: N) => N; buffer: (d: N) => N; write: (b: N, data: N) => void; layout: (d: N) => N; pipe: (d: N) => N; later: (d: N) => Promise<N> };
  private queue: string[] = [];
  private readonly later: string[] = [];
  private busy = 0;
  private over = false;

  constructor(device: N) {
    this.make = {
      module: device.createShaderModule.bind(device), group: device.createBindGroupLayout.bind(device), layout: device.createPipelineLayout.bind(device),
      bind: device.createBindGroup.bind(device), buffer: device.createBuffer.bind(device), write: ((w) => (b: N, data: N) => w(b, 0, data))(device.queue.writeBuffer.bind(device.queue)),
      pipe: device.createRenderPipeline.bind(device), later: device.createRenderPipelineAsync.bind(device),
    };
    device.createShaderModule = (d: N): N => {
      const code = plain(d.code), own = numbered(this.texts, code);
      let t = own, told: Float32Array<ArrayBuffer> | null = null, group = 0;
      if (this.forms.size) {
        const r = read(code);
        for (const f of this.forms.get(r.bones) ?? []) if ((told = fits(f.form, r.numbers))) { t = f.t; group = f.form.group; break; }
      }
      return new Text(own, t, told, group, () => this.module(own, d.label));
    };
    for (const k of ['createComputePipeline', 'createComputePipelineAsync']) {
      const make = device[k].bind(device);
      device[k] = (d: N): N => make({ ...d, compute: { ...d.compute, module: real(d.compute.module) } });
    }
    sets();
    device.createBindGroupLayout = (d: N): N => {
      const g = numbered(this.groups, JSON.stringify(d.entries)), l = this.group(g);
      this.groupOf.set(l, g);
      return l;
    };
    device.createPipelineLayout = (d: N): N => {
      const l = this.make.layout(d), of = d.bindGroupLayouts.map((b: N) => this.groupOf.get(b));
      if (of.every((g: number | undefined) => g !== undefined)) this.groupsOf.set(l, of);
      return l;
    };
    device.createRenderPipeline = (d: N): N => {
      const a = this.asked(d);
      if (a?.p.done) return a.told(a.p.done);
      const made = this.make.pipe(native(d));
      if (a && a.p === a.own) a.p.done = made;
      return made;
    };
    device.createRenderPipelineAsync = (d: N): Promise<N> => {
      const a = this.asked(d), own = { ...native(d), multisample: { ...d.multisample } };
      if (!a) return this.make.later(own);
      if (a.p.done) return Promise.resolve(a.told(a.p.done));
      // (one that is on the list and not begun yet: as the list has it, for whoever asks next)
      return (a.p.is ?? this.begin(a.p, a.p === a.own ? this.make.later(own) : this.ready(a.p))).then(a.told, () => this.make.later(own));
    };
  }

  /** Make what a place of a list needed, a few at a time and in its order: at once what its first picture had, and the rest when this one has had its own. */
  ahead(list: Listed, place: Listed['places'][number]): void {
    if (list.program !== PROGRAM) return;
    const texts = new Map<number, number>(), groups = new Map<number, number>();
    const here = (own: Map<number, number>, all: Map<string, number>, from: string[], n: number): number => { let k = own.get(n); if (k === undefined) own.set(n, (k = numbered(all, from[n]))); return k; };
    for (const [i, n] of place.pipes.entries()) {
      const [v, f, g, rest] = list.pipes[n];
      for (const t of [v, f]) if (t >= 0 && !texts.has(t)) { const w = form(list.texts[t]); if (w) { const l = this.forms.get(w.bones) ?? []; this.forms.set(w.bones, l); l.push({ t: here(texts, this.texts, list.texts, t), form: w.form }); } }
      const pipe: Pipe = [here(texts, this.texts, list.texts, v), f < 0 ? -1 : here(texts, this.texts, list.texts, f), g.map((k) => here(groups, this.groups, list.groups, k)), rest], key = JSON.stringify(pipe);
      if (this.pipes.has(key)) continue;
      this.pipes.set(key, { pipe, asked: false, first: false, is: null, done: null });
      (i < place.first ? this.queue : this.later).push(key);
    }
    this.next();
  }
  /** The first picture is there. What it had no use for is dropped, and what one meets on the way comes next; not in Safari's engine, where the page would stop for each. */
  shown(): void { this.over = true; this.queue = alone() ? [] : this.later; this.next(); }

  /** What this visit asked for, as part of a list. */
  list(at: [number, number], before: Listed | null = null): Listed {
    const texts = new Map<string, number>(), groups = new Map<string, number>(), pipes = new Map<string, number>(), own = { t: [...this.texts.keys()], g: [...this.groups.keys()] };
    const put = (p: Pipe, t: string[], g: string[]): number => numbered(pipes, JSON.stringify([numbered(texts, t[p[0]]), p[1] < 0 ? -1 : numbered(texts, t[p[1]]), p[2].map((k) => numbered(groups, g[k])), p[3]]));
    const near = (p: [number, number]): boolean => Math.abs(p[0] - at[0]) < 0.02 && Math.abs(p[1] - at[1]) < 0.03;
    const asked = [...this.pipes.values()].filter((p) => p.asked).sort((a, b) => +b.first - +a.first), places = [{ at, first: asked.filter((p) => p.first).length, pipes: asked.map((p) => put(p.pipe, own.t, own.g)) }];
    if (before?.program === PROGRAM) for (const p of before.places.filter((q) => !near(q.at)).slice(0, PLACES - 1)) places.push({ at: p.at, first: p.first, pipes: p.pipes.map((n) => put(before.pipes[n], before.texts, before.groups)) });
    return { program: PROGRAM, texts: [...texts.keys()], groups: [...groups.keys()], pipes: [...pipes.keys()].map((k) => JSON.parse(k) as Pipe), places };
  }

  private module(t: number, label = ''): N {
    let m = this.modules.get(t);
    if (!m) this.modules.set(t, (m = this.make.module({ label, code: this.text(this.texts, t) })));
    return m;
  }
  private group(g: number): N {
    let l = this.layouts.get(g);
    if (!l) this.layouts.set(g, (l = this.make.group({ entries: JSON.parse(this.text(this.groups, g)) })));
    return l;
  }
  private readonly kept = new Map<Map<string, number>, string[]>();
  private text(from: Map<string, number>, n: number): string {
    let l = this.kept.get(from);
    if (!l || l.length <= n) this.kept.set(from, (l = [...from.keys()]));
    return l[n];
  }

  /** Who has what is asked for: `p` by the list, or `own` as three.js wrote it; and `told` hands its numbers over with it. */
  private asked(d: N): { p: Made; own: Made; told: (pipe: N) => N } | null {
    const v = d.vertex.module as N, f = d.fragment ? (d.fragment.module as N) : null, g = typeof d.layout === 'object' ? this.groupsOf.get(d.layout) : undefined;
    if (!g || !(v instanceof Text) || (f && !(f instanceof Text))) return null;
    const { module: _v, ...vertex } = d.vertex, { module: _f, ...fragment } = d.fragment ?? {};
    const rest = JSON.stringify([vertex, d.fragment ? fragment : null, d.primitive, d.depthStencil, d.multisample]);
    const have = (a: number, b: number): Made | undefined => this.pipes.get(JSON.stringify([a, b, g, rest])), lists = [v.numbers, f?.numbers ?? null];
    const own = have(v.own, f ? f.own : -1);
    // (one half may be drawn by a form and the other as it is)
    const all = lists.some(Boolean) && [v, f].every((t) => !t?.numbers || t.group === g.length) ? have(v.form, f ? f.form : -1) : undefined;
    let p = all ?? own;
    if (!p) { const pipe: Pipe = [v.own, f ? f.own : -1, g, rest]; this.pipes.set(JSON.stringify(pipe), (p = { pipe, asked: false, first: false, is: null, done: null })); }
    if (!p.asked) if (p.is || p.done) this.met++; else this.missed++;
    if (!p.asked) p.first = !this.over;
    p.asked = true;
    if (!all) return { p, own: p, told: (pipe) => pipe };
    return { p, own: own ?? ({} as Made), told: (pipe) => new Told(pipe, g.length, this.make.bind({ layout: this.group(this.beside(p!.pipe)!), entries: lists.flatMap((l, binding) => (l ? [{ binding, resource: { buffer: this.numbers(l) } }] : [])) })) };
  }
  private numbers(l: Float32Array): N {
    const buffer = this.make.buffer({ label: 'numbers of a place', size: l.byteLength, usage: 0x40 | 0x8 }); // UNIFORM | COPY_DST
    this.make.write(buffer, l);
    return buffer;
  }
  /** The layout of a shader's own numbers, if it is a form. */
  private beside([v, f]: Pipe): number | null {
    const l = LISTED.filter((_, i) => [v, f][i] >= 0 && this.text(this.texts, [v, f][i]).startsWith('// ') && form(this.text(this.texts, [v, f][i])));
    return l.length ? numbered(this.groups, JSON.stringify(l)) : null;
  }
  private begin(p: Made, made: Promise<N>): Promise<N> {
    p.is = made;
    made.then((m) => { p.done ??= m; }, () => { p.is = null; });
    return made;
  }

  private next(): void {
    const most = alone() ? 1 : Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2));
    while (this.busy < most && this.queue.length) {
      const p = this.pipes.get(this.queue.shift()!)!;
      if (p.is || p.done) continue;
      this.busy++; this.made++;
      const on = (): void => { this.busy--; this.next(); };
      this.begin(p, this.ready(p)).then(on, on);
    }
  }
  /** One of the list, made as it stands there. */
  private ready({ pipe }: Made): Promise<N> {
    const [v, f, g, rest] = pipe, [vertex, fragment, primitive, depthStencil, multisample] = JSON.parse(rest), own = this.beside(pipe);
    // (an empty place in a list of vertex buffers or targets is null in JSON, and that is what WebGPU takes for one)
    const d: N = { label: 'made beforehand', layout: this.make.layout({ bindGroupLayouts: (own === null ? g : [...g, own]).map((k) => this.group(k)) }), vertex: { ...vertex, module: this.module(v) }, primitive, multisample };
    if (fragment) d.fragment = { ...fragment, module: this.module(f) };
    if (depthStencil) d.depthStencil = depthStencil;
    return this.make.later(d);
  }
}

/** What three.js asks for, with the browser's own modules in it. */
const real = (m: N): N => (m instanceof Text ? m.module() : m);
const native = (d: N): N => ({ ...d, vertex: { ...d.vertex, module: real(d.vertex.module) }, ...(d.fragment ? { fragment: { ...d.fragment, module: real(d.fragment.module) } } : {}) });

/** From now on whoever draws may be given a `Told` for a pipeline. */
function sets(): void {
  const P = (globalThis as N).GPURenderPassEncoder?.prototype;
  if (!P || P.setPipeline.told) return;
  const set = P.setPipeline;
  P.setPipeline = function (this: N, p: N): void {
    if (p instanceof Told) { set.call(this, p.pipe); this.setBindGroup(p.group, p.numbers); } else set.call(this, p);
  };
  P.setPipeline.told = true;
}

/** The list this browser wrote itself. */
const store = (): Promise<IDBObjectStore> => new Promise((done, no) => {
  const r = indexedDB.open('photocopy-shaders', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('lists'); };
  r.onsuccess = () => done(r.result.transaction('lists', 'readwrite').objectStore('lists'));
  r.onerror = () => no(r.error);
});
const answer = <T>(r: IDBRequest<T>): Promise<T> => new Promise((done, no) => { r.onsuccess = () => done(r.result); r.onerror = () => no(r.error); });
const packed = async (l: Listed): Promise<Blob> => new Response(new Blob([JSON.stringify(l)]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
const opened = async (b: Blob): Promise<Listed> => new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).json() as Promise<Listed>;
const own = async (): Promise<Listed | null> => { try { const b = await answer((await store()).get('own') as IDBRequest<Blob | undefined>); return b ? await opened(b) : null; } catch { return null; } };

/** The lists of the site, on their way before there is a graphics card. */
export class Lists {
  private readonly all: Promise<Sent | null>;
  readonly common: Promise<Listed | null>;
  private readonly own: Promise<Listed | null>;
  constructor(private readonly from: string | null) {
    const how = said(), off = !PROGRAM || how === 'off';
    this.own = off || how === 'sent' ? Promise.resolve(null) : own();
    this.all = off || !from || how === 'own' ? Promise.resolve(null) : this.get<Sent>('index.json').then((l) => (l?.program === PROGRAM && l.places.length ? l : null));
    this.common = this.all.then((l) => l && this.get<Listed>(l.common));
  }
  private get<T>(file: string): Promise<T | null> { return fetch(new URL(file, new URL(this.from!, location.href))).then((r) => (r.ok ? (r.json() as Promise<T>) : null)).catch(() => null); }
  /** Where one is going is known: what this browser had there or near by, and the nearest place of the site. */
  async towards(f: Forehand, at: [number, number]): Promise<void> {
    void this.own.then((l) => l && f.ahead(l, nearest(l.places, at)));
    const l = await this.all, near = l && await this.get<Listed>(nearest(l.places, at).file);
    await this.common;
    if (near) f.ahead(near, near.places[0]);
  }
}

/** Takes over a new graphics card, and begins with what most places have. */
export function forehand(device: N, lists: Lists): Forehand | null {
  if (!device?.createRenderPipelineAsync || said() === 'off') return null;
  const f = new Forehand(device);
  void lists.common.then((l) => l && f.ahead(l, l.places[0]));
  return f;
}
/** Keep what this visit asked for, for the next. */
export async function keep(f: Forehand, at: [number, number]): Promise<void> {
  if (!PROGRAM || said() === 'sent' || !f.missed) return;
  try { const b = await packed(f.list(at, await own())); await answer((await store()).put(b, 'own')); } catch { /* a private window, or no room: it is made anew next time */ }
}
