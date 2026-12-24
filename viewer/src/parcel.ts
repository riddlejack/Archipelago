// ONE PARCEL IN PLACE OF FIVE HUNDRED LETTERS. Whatever is drawn has a few numbers of its own (where it stands, mostly), and three.js keeps
// them on the graphics card in a small buffer for each thing. In a city some 530 of those change with every frame, and each is sent by itself:
// the page hands it over, the browser checks it, puts it by, and has the card copy it, which cost more than drawing the thing did.
//
// Here the small buffers are plots in large ones of a quarter of a megabyte. What is written to them is only noted down on the page, and goes
// off in a few long pieces just before the card is given something to do. The card sees no difference: writes to a buffer count from the next
// `submit` on, whoever comes last wins, and both are as they were.
//
// Switch: ?parcel=off

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** a plot begins where WebGPU lets a shader's numbers begin on every card */
const PLOT = 256, PAGE = 1024;
/** larger ones stay by themselves; and a gap of so many plots is sent along rather than begin another piece */
const MOST = 16, GAP = 12;

interface Page { buffer: N; own: Uint8Array<ArrayBuffer>; /** the same, by fours */ floats: Float32Array<ArrayBuffer>; dirty: Uint8Array; from: number; to: number; next: number; }

/** What three.js takes for a buffer. */
class Plot {
  readonly page: Page; readonly at: number; readonly size: number; readonly usage: number; readonly label: string; readonly destroy: () => void;
  constructor(page: Page, at: number, size: number, usage: number, label: string, destroy: () => void) { this.page = page; this.at = at; this.size = size; this.usage = usage; this.label = label; this.destroy = destroy; }
}

/** `on` may be set, to time one against the other: off, each write goes by itself again */
export interface Parcels { on: boolean }

export function inParcels(device: N): Parcels {
  const how: Parcels = { on: true };
  if (!device?.createBuffer || new URLSearchParams(location.search).get('parcel') === 'off') return how;
  const { UNIFORM, COPY_DST } = (globalThis as N).GPUBufferUsage, { queue } = device;
  const make = device.createBuffer.bind(device), bind = device.createBindGroup.bind(device), write = queue.writeBuffer.bind(queue), submit = queue.submit.bind(queue);
  const pages: Page[] = [], free: number[][] = Array.from({ length: MOST + 1 }, () => []), waiting: Page[] = [];

  const plot = (size: number, usage: number, label: string): Plot => {
    const n = Math.ceil(size / PLOT), again = free[n].pop();
    let page = pages[pages.length - 1], at: number;
    if (again !== undefined) { page = pages[Math.floor(again / PAGE)]; at = again % PAGE; } else {
      if (!page || page.next + n > PAGE) {
        const own = new Uint8Array(PLOT * PAGE);
        page = { buffer: make({ label: 'many things\' own numbers', size: PLOT * PAGE, usage }), own, floats: new Float32Array(own.buffer), dirty: new Uint8Array(PAGE), from: PAGE, to: 0, next: 0 };
        pages.push(page);
      }
      at = page.next;
      page.next += n;
    }
    const where = pages.indexOf(page) * PAGE + at;
    let gone = false;
    if (again !== undefined) { page.own.fill(0, at * PLOT, (at + n) * PLOT); note(page, at, n); } // (a new buffer is nought all over)
    return new Plot(page, at * PLOT, size, usage, label, () => { if (!gone) free[n].push(where); gone = true; });
  };
  const note = (p: Page, at: number, n: number): void => {
    if (!how.on) return write(p.buffer, at * PLOT, p.own, at * PLOT, n * PLOT);
    if (p.from > p.to) waiting.push(p);
    p.dirty.fill(1, at, at + n);
    if (at < p.from) p.from = at;
    if (at + n > p.to) p.to = at + n;
  };
  const send = (): void => {
    for (const p of waiting) {
      const { dirty, from, to } = p;
      for (let i = from; i < to;) {
        // (`i` is one to be sent: go on to the last one that has no great gap before it)
        let end = i + 1;
        for (let k = end; k < to && k <= end + GAP; k++) if (dirty[k]) end = k + 1;
        write(p.buffer, i * PLOT, p.own, i * PLOT, (end - i) * PLOT);
        for (i = end; i < to && !dirty[i];) i++;
      }
      dirty.fill(0, from, to);
      p.from = PAGE; p.to = 0;
    }
    waiting.length = 0;
  };

  device.createBuffer = (d: N): N => (d.usage === (UNIFORM | COPY_DST) && !d.mappedAtCreation && d.size <= PLOT * MOST ? plot(d.size, d.usage, d.label ?? '') : make(d));
  device.createBindGroup = (d: N): N => {
    if (d.entries.some((e: N) => e.resource?.buffer instanceof Plot)) {
      const entries = d.entries.map((e: N) => {
        const b = e.resource?.buffer;
        return b instanceof Plot ? { binding: e.binding, resource: { buffer: b.page.buffer, offset: b.at + (e.resource.offset ?? 0), size: e.resource.size ?? b.size - (e.resource.offset ?? 0) } } : e;
      });
      return bind({ label: d.label, layout: d.layout, entries });
    }
    return bind(d);
  };
  queue.writeBuffer = (b: N, to: number, data: N, from = 0, size?: number): void => {
    if (!(b instanceof Plot)) return write(b, to, data, from, size);
    if (data instanceof Float32Array && size === undefined && !from && !(to & 3)) { // (nearly all of them)
      if (to + data.byteLength > b.size) throw new RangeError(`${data.byteLength} bytes at ${to} of ${b.size}: ${b.label}`);
      b.page.floats.set(data, (b.at + to) >> 2);
      return note(b.page, (b.at + to) >> 8, ((b.at + to + data.byteLength + PLOT - 1) >> 8) - ((b.at + to) >> 8));
    }
    const one = ArrayBuffer.isView(data) ? ((data as N).BYTES_PER_ELEMENT ?? 1) : 1, bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset + from * one, size === undefined ? data.byteLength - from * one : size * one) : new Uint8Array(data, from, size);
    if (to + bytes.length > b.size) throw new RangeError(`${bytes.length} bytes at ${to} of ${b.size}: ${b.label}`);
    b.page.own.set(bytes, b.at + to);
    const first = Math.floor((b.at + to) / PLOT);
    note(b.page, first, Math.ceil((b.at + to + bytes.length) / PLOT) - first);
  };
  queue.submit = (list: N): void => { if (waiting.length) send(); submit(list); };
  return how;
}
