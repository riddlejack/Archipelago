// Lists sent to the graphics card without waiting for it, in Safari's engine.
//
// three.js makes every list of numbers (a mesh's corners, where a tree stands) as a buffer that is open to the page from the start, writes into
// it and shuts it. In Chrome that costs next to nothing. In Safari's engine the page asks another process for the opened buffer and stands still
// until that has done all it was asked before: 7 ms for each on an Apple M1, and a town has two thousand of them. Opening a draft of Soho the
// page stood still for 26 of its 92 seconds in `getMappedRange` alone, up to four seconds at a time (GitHub's Mac, 2026-12-24).
//
// So there a buffer is made shut and what goes into it is sent after it, which nobody waits for. The card gets the same bytes in the same order.
// `?buffers=mapped` leaves it to three.js in every browser, `?buffers=sent` sends in every browser.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Whether the page runs in Safari's engine: in Safari, and in every browser of a phone by Apple. */
const safari = (): boolean => /AppleWebKit\//.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent);

export function sentAfter(device: N): void {
  const how = new URLSearchParams(location.search).get('buffers');
  if (!device?.createBuffer || how === 'mapped' || (how !== 'sent' && !safari())) return;
  const make = device.createBuffer.bind(device), { COPY_DST } = (globalThis as N).GPUBufferUsage;
  // one piece of memory to write in, as large as the largest list so far: each buffer is opened, filled and shut in one go, and `writeBuffer` has
  // taken its copy when it returns
  let desk = new ArrayBuffer(1 << 16);
  device.createBuffer = (d: N): N => {
    if (!d.mappedAtCreation || !(d.usage & COPY_DST)) return make(d);
    const { size } = d, buffer = make({ label: d.label, size, usage: d.usage });
    let own: ArrayBuffer | null = null;
    buffer.getMappedRange = (): ArrayBuffer => {
      if (size > desk.byteLength) desk = new ArrayBuffer(Math.ceil(size / 65536) * 65536);
      new Uint8Array(desk, 0, size).fill(0); // (what nobody writes is nought, as in a new buffer)
      return (own = desk);
    };
    buffer.unmap = (): void => {
      if (own) device.queue.writeBuffer(buffer, 0, own, 0, size);
      own = null;
      delete buffer.getMappedRange; delete buffer.unmap;
    };
    return buffer;
  };
}
