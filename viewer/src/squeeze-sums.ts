// NUMBERS UNPACKED. A world's files of numbers are turned about before they are squeezed, each in the way that packs it
// smallest, and say in the head of the file which way that was (photocopy/squeeze.py, which tells of the ways). The browser
// undoes the squeezing by itself; this undoes the turning, in a worker, to the same bytes the world was made with.

const COLUMNS = 1, STEPS = 2, LAND = 3;
export interface Way { kind: number; wide: number; across: number }

/** How a file was turned, out of its first bytes; null for a plain one. */
export function wayOf(head: Uint8Array): Way | null {
  if (head.length < 22 || head[0] !== 0x1f || head[1] !== 0x8b || !(head[3] & 4) || head[12] !== 0x50 || head[13] !== 0x43) return null;
  return { kind: head[16], wide: head[17], across: new DataView(head.buffer, head.byteOffset).getUint32(18, true) };
}

export function unturn({ raw, way: { kind, wide, across } }: { raw: ArrayBuffer; way: Way }): ArrayBuffer {
  const b = new Uint8Array(raw), n = b.length / wide;
  if (kind === LAND) {
    // each height was told from the ones before it, over it and between: down the columns once gives the rows of differences the ground is read from
    const out = new Uint8Array(b.length), up = new Uint16Array(across);
    for (let i = 0, c = 0; i < n; i++) {
      const z = b[i] | (b[n + i] << 8), d = (up[c] += (z >> 1) ^ -(z & 1));
      out[i] = (d & 0xffff) >> 8; out[n + i] = d & 255;
      if (++c === across) c = 0;
    }
    return out.buffer;
  }
  if (kind !== COLUMNS && kind !== STEPS) throw new Error('this world was packed by a newer Photocopy: use the viewer that came with it');
  const rows = n / across, out = wide === 1 ? new Uint8Array(n) : wide === 2 ? new Uint16Array(n) : new Uint32Array(n), n2 = 2 * n, n3 = 3 * n, step = kind === STEPS;
  for (let c = 0, i = 0; c < across; c++) for (let r = 0, k = c, was = 0; r < rows; r++, k += across, i++) {
    let v = b[i];
    if (wide > 1) v |= b[n + i] << 8;
    if (wide > 2) v |= (b[n2 + i] << 16) | (b[n3 + i] << 24);
    if (step) v = was = (was + ((v >>> 1) ^ -(v & 1))) | 0;
    out[k] = v;
  }
  return out.buffer;
}
