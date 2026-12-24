// Do the numbers that travel in one parcel (viewer/src/parcel.ts) reach the card as they would by themselves? Buffers are made, written to,
// bound, let go and made anew at random, on two make-believe cards, one of them with the parcel; whenever something is handed in, every
// bound buffer must read the same on both.   node --experimental-strip-types tests/parcel.mjs
import { inParcels } from '../viewer/src/parcel.ts';

globalThis.GPUBufferUsage = { UNIFORM: 64, COPY_DST: 8, VERTEX: 32 };
globalThis.location = { search: '' };
let seed = 7;
const dice = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 4294967296) * n); };

const card = () => {
  const c = { calls: 0 }, waiting = [];
  c.device = {
    createBuffer: ({ size, usage }) => ({ bytes: new Uint8Array(size), size, usage, destroy() { this.gone = true; } }),
    createBindGroup: ({ entries }) => entries.map((e) => { const { buffer, offset = 0, size = buffer.size - offset } = e.resource; if (offset % 256) throw new Error('not where a plot may begin'); return () => (buffer.gone ? null : buffer.bytes.slice(offset, offset + size)); }),
    queue: {
      writeBuffer(b, to, data, from = 0, size) {
        c.calls++;
        const one = data.BYTES_PER_ELEMENT ?? 1, all = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data), part = all.slice(from * one, size === undefined ? undefined : (from + size) * one);
        if (part.length % 4 || to % 4 || to + part.length > b.size) throw new Error('a write WebGPU would refuse');
        b.bytes.set(part, to);
      },
      submit() {},
    },
  };
  return c;
};
const plain = card(), packed = card();
inParcels(packed.device);
const both = [plain.device, packed.device], things = [];
let looked = 0;
for (let frame = 0; frame < 300; frame++) {
  for (let i = dice(12); i--;) {
    const size = 16 * (1 + dice(dice(8) ? 20 : 300)), usage = dice(9) ? 72 : 40, buffers = both.map((d) => d.createBuffer({ size, usage, label: `n${things.length}` }));
    things.push({ size, buffers, groups: both.map((d, k) => d.createBindGroup({ layout: 0, entries: [{ binding: 0, resource: { buffer: buffers[k] } }] })) });
  }
  for (let i = dice(60); i-- && things.length;) {
    const t = things[dice(things.length)], n = 4 * (1 + dice(t.size / 4)), to = 4 * dice((t.size - n) / 4 + 1), kind = dice(3), bytes = Uint8Array.from({ length: n + 8 }, () => dice(256));
    both.forEach((d, k) => {
      if (kind === 0) d.queue.writeBuffer(t.buffers[k], to, new Uint32Array(bytes.buffer), 2, n / 4);
      else if (kind === 1) d.queue.writeBuffer(t.buffers[k], 0, new Float32Array(Math.floor(t.size / 4)).fill(bytes[0] / 7), 0);
      else d.queue.writeBuffer(t.buffers[k], to, bytes.buffer, 4, n);
    });
  }
  if (dice(3) === 0 && things.length) things.splice(dice(things.length), 1)[0].buffers.forEach((b) => b.destroy());
  for (const d of both) d.queue.submit([]);
  for (const t of things) {
    const [a, b] = t.groups.map((g) => g[0]());
    looked++;
    if (a.length !== b.length || a.some((v, i) => v !== b[i])) { console.log(`BAD  after ${frame} frames a buffer of ${t.size} bytes reads otherwise`); process.exit(1); }
  }
}
console.log(`ok   ${looked} looks at ${things.length} buffers, all alike; ${packed.calls} writes in place of ${plain.calls}`);
