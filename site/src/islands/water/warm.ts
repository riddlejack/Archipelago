// The warm start (round four, E6): a sea that is already in its steady state at the first frame. Measured from his
// Australia vantage (October 9), a sea mounted still takes about 90 s to build its surf (the white share of the
// nearshore water 0.00 at 2 and 10 s, 0.39 at 60 s, 0.58 at 92 s, his cover 0.64): the swell is faded in over 20 s
// and then crosses the shelf at a few metres a second, and the foam keeps 9 s of memory behind it. Nothing short of
// running those 90 s does it, and 90 s of steps takes seconds of GPU, so the state is baked: the sea run headless
// by pipeline/water_warm.mjs and its four textures (T_h, T_v, the foam, the film) written to one gzipped file under
// site/public/_islands/<name>/, which the mount lays in place of the first state before the reveal (ctx.hold). The
// clock starts at the baked time, so the swell's phases, the wind sea and the lace go on from there.
//
// The file: gzip of 'SEA1', a u32 header length, the header (JSON: below), then per channel its codes. Each channel
// is 16-bit codes, each less the plane's prediction from its neighbours (west + north - north-west; the first row
// from the west, the first column from the north), zigzagged, and written as two byte planes (low bytes, then high
// bytes), so the deflate sees long runs of small numbers: a smooth swell leaves only its curvature.
//   eta     T_h.x over wet cells as the surface less the still surface, in ETA_STEP; a dry cell is its bed exactly
//           (the bed is the solver's own) and codes as its prediction; a byte a cell after the planes marks the wet
//   lin     any other channel: value = off + code x scale (signed codes), scale the channel's STEP unless its range
//           needs more than 16 bits of them
//   const   a channel that is one value everywhere (the film's spare .w): no codes
// The header also carries the fingerprint (fingerprintOf): the grid, the bed, the swell and every option that makes
// the sea what it is. A file is used only where the mounted sea's fingerprint is the same, so a changed bed, grid,
// swell or foam setting (or a lab switch in the address: ?hold=0, ?spectrum=off) falls back to the still start
// instead of laying a state that belongs to another sea; the bake is then run again. WARM_STATES (warm-states.ts,
// written by the bake) lists the files by fingerprint, so a sea with no file asks for nothing.
//
// What is not baked: the ripple layer (the hand's, at rest) and the mirror (no state). The swell's set: the bake
// picks its time inside a set (pipeline/water_warm.mjs), so the first minute is no longer the lull every visit
// opened on (islands-core-2); every visit opens on the same set.

/** One channel of the file. `tex` 0..3 is T_h, T_v, the foam, the film; `ch` 0..3 the component. */
interface Channel {
  tex: number;
  ch: number;
  kind: 'eta' | 'lin' | 'const';
  off: number;
  scale: number;
}
export interface WarmHeader {
  v: 5;
  fp: string;
  island: string;
  nx: number;
  ny: number;
  /** The sea's clock at the bake (solver seconds). */
  time: number;
  /** A river: T_h's .w is its surface's offset from the still surface (solver.ts), not the breaking memory. */
  river: boolean;
  channels: Channel[];
}
export interface WarmState {
  header: WarmHeader;
  /** T_h, T_v, the foam, the film: four floats a cell, rows in cell order. */
  tex: [Float32Array, Float32Array, Float32Array, Float32Array];
}

const MAGIC = 0x31414553; // 'SEA1' little-endian
/** The surface's step over wet cells, metres (from the still surface, so a smooth swell over a rough bed stays
 *  smooth; coded as the depth it was 0.27 MB of Australia's 1.8). */
const ETA_STEP = 5e-4;
/** A river's offset less the decoded surface's (float rounding at the river's height), metres. */
const RIVER_OFFSET_STEP = 1e-5;
/** Each channel's step (T_h, T_v, the foam, the film; four components each), as fine as the sea needs and no finer:
 *  the low bits under it are noise that deflate cannot shrink (at 16 bits a channel the bake of Australia's steady
 *  sea was 5.5 MB). Metres for heights and offsets, m/s, m2/s; the breaking measure, the memory (a river's surface
 *  offset, metres), the foam, the wetness and the film are near 0 to 1. Round six doubled the steps of the envelope,
 *  the breaking measure and memory, the velocities and discharges, the foam and the film (a bit a cell each: Australia
 *  1.50 to 1.29 MB; the frame from his vantage within 0.24 of 255 on average at 2 s), the surface's own step kept for the swash's films. */
const STEP = [
  [0, 1e-2, 2e-3, 4e-3],
  [1e-2, 1e-2, 2e-2, 2e-2],
  [8e-3, 4e-3, 5e-2, 5e-2],
  [8e-3, 4e-3, 1e-2, 1e-2],
];
/** Part of every fingerprint: raise it when a change to the passes (solver.ts, foam.ts) changes what a sea's steady
 *  state is, so that every bake falls back to the still start until it is run again. */
export const WARM_SCHEME = 1;

// ---- the fingerprint
/** Two 32-bit hashes (FNV-1a and a multiply-rotate one) over the words of the arrays and the JSON of `parts`.
 *  `portable`: every number in `parts` taken to 10 significant digits first. The swell's numbers come from Math.exp and
 *  Math.cos, whose last bits differ between browser engines (and between Chrome and Node), so the exact fingerprint
 *  found a bake only in Chrome: Firefox and Safari opened Australia on a still sea for a minute and a half (the
 *  devices audit, October 28). The arrays (the bed: heights and bilinear sums) hash the same in every engine. */
export function fingerprintOf(parts: unknown, arrays: (Float32Array | null)[], portable = false): string {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  const word = (w: number): void => {
    a = Math.imul(a ^ w, 0x01000193);
    b = Math.imul((b ^ w) + 0x7f4a7c15, 0x85ebca6b);
    b ^= b >>> 13;
  };
  const text = portable ? JSON.stringify(parts, (_k, v) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toPrecision(10)) : v)) : JSON.stringify(parts);
  for (let k = 0; k < text.length; k++) word(text.charCodeAt(k));
  for (const arr of arrays) {
    if (!arr) {
      word(0xdead);
      continue;
    }
    const u = new Uint32Array(arr.buffer, arr.byteOffset, arr.length);
    word(u.length);
    for (let k = 0; k < u.length; k++) word(u[k]);
  }
  const hex = (x: number): string => (x >>> 0).toString(16).padStart(8, '0');
  return hex(a) + hex(b);
}

/** A code's prediction from its west, north and north-west neighbours (codes already laid). */
function predict(codes: Int32Array, k: number, i: number, j: number, nx: number): number {
  if (i > 0 && j > 0) return codes[k - 1] + codes[k - nx] - codes[k - nx - 1];
  if (i > 0) return codes[k - 1];
  if (j > 0) return codes[k - nx];
  return 0;
}

/**
 * What a channel's value is coded against, from the channels laid before it (the same decoded values on both sides):
 * the envelope against the surface's own distance from the still water (it is that wherever the last crest has
 * faded, on all dry ground among others), the discharges against the velocity times the upwind cell's depth (the
 * velocity pass's own product, near enough). Zero for the rest.
 */
function referenceOf(t: number, c: number, dec: Float32Array[], bed: Float32Array, still: (k: number) => number, nx: number, n: number, river: boolean): ((k: number) => number) | null {
  const H = dec[0];
  const V = dec[1];
  if (t === 0 && c === 1) return (k) => Math.abs(H[4 * k] - still(k));
  // a river's offset is the surface less the still surface, which the height pass keeps it (to float rounding)
  if (t === 0 && c === 3 && river) return (k) => H[4 * k] - still(k);
  if (t === 1 && (c === 2 || c === 3)) {
    // solver.ts fluxDepth where the gate is open (th = 1, most of a surf bay): the donor's depth over the face's sill;
    // 0 on the last column's or row's own face (an edge's)
    const along = c === 2 ? 1 : nx;
    return (k) => {
      const vel = V[4 * k + c - 2];
      if (vel === 0 || k + along >= n || (c === 2 && (k + 1) % nx === 0)) return 0;
      const sill = Math.max(bed[k], bed[k + along]);
      const hL = Math.max(H[4 * k] - sill, 0);
      const hR = Math.max(H[4 * (k + along)] - sill, 0);
      return vel * (vel > 0 ? hL : hR);
    };
  }
  return null;
}
/** Channels not stored, laid as 0: the film's loss (every step writes it afresh from the others and no pass reads it
 *  back; kept for the checks), and the lace's offsets ox, oz (round six: 0.28 MB of Australia's 1.78; they relax to 0
 *  over foam.ts REST, 6 s, so the lace starts unstreaked and is drawn out again by the flow within seconds; Australia
 *  was already over its wire cap). */
const SKIP = new Set(['3,2', '2,2', '2,3']);

// ---- writing (the bake: checks.state)
export async function packState(island: string, fp: string, nx: number, ny: number, time: number, bed: Float32Array, still: (k: number) => number, river: boolean, tex: Float32Array[]): Promise<Uint8Array> {
  const n = nx * ny;
  const channels: Channel[] = [];
  const planes: Uint16Array[] = [];
  /** The wet cells' mask, a byte a cell after the surface's planes. */
  const masks = new Map<number, Uint8Array>();
  // the decoded values, channel by channel, as the reader will have them (for the references)
  const dec = [new Float32Array(4 * n), new Float32Array(4 * n), new Float32Array(4 * n), new Float32Array(4 * n)];
  const codes = new Int32Array(n);
  for (let t = 0; t < 4; t++) {
    for (let c = 0; c < 4; c++) {
      const src = tex[t];
      const out = dec[t];
      let ch: Channel;
      if (t === 0 && c === 0) {
        // the surface over wet cells, the bed under dry ones (exactly: the mask says which)
        const mask = new Uint8Array(n);
        for (let j = 0; j < ny; j++) {
          for (let i = 0; i < nx; i++) {
            const k = j * nx + i;
            if (src[4 * k] - bed[k] > 0) {
              mask[k] = 1;
              codes[k] = Math.max(-32767, Math.min(32767, Math.round((src[4 * k] - still(k)) / ETA_STEP)));
              out[4 * k] = Math.max(bed[k], still(k) + codes[k] * ETA_STEP);
            } else {
              codes[k] = (predict(codes, k, i, j, nx) << 16) >> 16;
              out[4 * k] = bed[k];
            }
          }
        }
        masks.set(planes.length, mask);
        ch = { tex: t, ch: c, kind: 'eta', off: 0, scale: ETA_STEP };
      } else {
        const ref = referenceOf(t, c, dec, bed, still, nx, n, river);
        const val = (k: number): number => src[4 * k + c] - (ref ? ref(k) : 0);
        let lo = Infinity;
        let hi = -Infinity;
        if (!SKIP.has(`${t},${c}`)) {
          for (let k = 0; k < n; k++) {
            const x = val(k);
            if (x < lo) lo = x;
            if (x > hi) hi = x;
          }
        }
        if (!(hi > lo)) {
          const off = Number.isFinite(lo) ? lo : 0;
          channels.push({ tex: t, ch: c, kind: 'const', off, scale: 0 });
          for (let k = 0; k < n; k++) out[4 * k + c] = (ref ? ref(k) : 0) + off;
          continue;
        }
        const off = 0.5 * (lo + hi);
        const scale = Math.max(t === 0 && c === 3 && river ? RIVER_OFFSET_STEP : STEP[t][c], (hi - lo) / 65530);
        for (let k = 0; k < n; k++) {
          codes[k] = Math.max(-32767, Math.min(32767, Math.round((val(k) - off) / scale)));
          out[4 * k + c] = (ref ? ref(k) : 0) + off + codes[k] * scale;
        }
        ch = { tex: t, ch: c, kind: 'lin', off, scale };
      }
      // less the plane's prediction, zigzagged into 16 bits
      const z = new Uint16Array(n);
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const k = j * nx + i;
          const d = codes[k] - predict(codes, k, i, j, nx);
          const w = ((d << 16) >> 16) | 0; // wrap into int16
          z[k] = ((w << 1) ^ (w >> 31)) & 0xffff;
        }
      }
      channels.push(ch);
      planes.push(z);
    }
  }
  const header: WarmHeader = { v: 5, fp, island, nx, ny, time, river, channels };
  const head = new TextEncoder().encode(JSON.stringify(header));
  const body = new Uint8Array(8 + head.length + planes.length * 2 * n + masks.size * n);
  const dv = new DataView(body.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, head.length, true);
  body.set(head, 8);
  let o = 8 + head.length;
  planes.forEach((z, p) => {
    for (let k = 0; k < n; k++) body[o + k] = z[k] & 0xff;
    o += n;
    for (let k = 0; k < n; k++) body[o + k] = z[k] >>> 8;
    o += n;
    const mask = masks.get(p);
    if (mask) {
      body.set(mask, o);
      o += n;
    }
  });
  const gz = new Blob([body]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(gz).arrayBuffer());
}

// ---- reading (the mount)
/** The file's bytes (gzipped, or already inflated by a server that decoded it) as the four textures. */
export async function unpackState(bytes: ArrayBuffer, bed: Float32Array, still: (k: number) => number): Promise<WarmState> {
  let raw = new Uint8Array(bytes);
  if (raw[0] === 0x1f && raw[1] === 0x8b) {
    const s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
    raw = new Uint8Array(await new Response(s).arrayBuffer());
  }
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('water: the warm state is not a SEA1 file');
  const len = dv.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + len))) as WarmHeader;
  if (header.v !== 5) throw new Error(`water: the warm state is version ${header.v}, this reads 5`);
  const { nx, ny } = header;
  const n = nx * ny;
  if (bed.length !== n) throw new Error(`water: the warm state is ${nx} x ${ny}, the sea ${bed.length} cells`);
  const tex: WarmState['tex'] = [new Float32Array(4 * n), new Float32Array(4 * n), new Float32Array(4 * n), new Float32Array(4 * n)];
  let o = 8 + len;
  const codes = new Int32Array(n);
  for (const ch of header.channels) {
    const dst = tex[ch.tex];
    if (ch.kind === 'const') {
      const ref = referenceOf(ch.tex, ch.ch, tex, bed, still, nx, n, header.river);
      for (let k = 0; k < n; k++) dst[4 * k + ch.ch] = (ref ? ref(k) : 0) + ch.off;
      continue;
    }
    if (o + 2 * n > raw.length) throw new Error('water: the warm state is short');
    const lo = raw.subarray(o, o + n);
    const hi = raw.subarray(o + n, o + 2 * n);
    o += 2 * n;
    const eta = ch.kind === 'eta';
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const z = lo[k] | (hi[k] << 8);
        const d = (z >>> 1) ^ -(z & 1);
        const p = i > 0 && j > 0 ? codes[k - 1] + codes[k - nx] - codes[k - nx - 1] : i > 0 ? codes[k - 1] : j > 0 ? codes[k - nx] : 0;
        codes[k] = ((p + d) << 16) >> 16;
      }
    }
    if (eta) {
      if (o + n > raw.length) throw new Error('water: the warm state is short');
      const mask = raw.subarray(o, o + n);
      o += n;
      for (let k = 0; k < n; k++) dst[4 * k] = mask[k] ? Math.max(bed[k], still(k) + codes[k] * ch.scale) : bed[k];
    } else {
      const ref = referenceOf(ch.tex, ch.ch, tex, bed, still, nx, n, header.river);
      if (ref) for (let k = 0; k < n; k++) dst[4 * k + ch.ch] = ref(k) + ch.off + codes[k] * ch.scale;
      else for (let k = 0; k < n; k++) dst[4 * k + ch.ch] = ch.off + codes[k] * ch.scale;
    }
  }
  return { header, tex };
}
