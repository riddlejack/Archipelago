// Sand to sea island: the scree's grit as a tile (round four, the proxy's fourth walk of November 7: at the close view
// at 2x the ground under the scree, round three's grit, read as "a smooth soft grey wash, no grit or fines readable";
// his "my number one gripe is that the elements look low resolution").
//
// His aprons below the cape's crags are broken limestone to the smallest size: chips of one to three and a half
// centimetres lying on their fines, each a flat broken flake of its own value (some pale, some weathered dark), tilted
// as it fell, and in the evening's low sun (12 degrees up) each throwing a shadow several times its thickness down the
// light. So, worked out once in a tile a metre square (TILE_M, GRIT_N texels a side, wrapping), no three.js here:
//  - THE FINES: grains of a few millimetres, their height a hash of each texel and of its neighbours, a little under
//    the chips' value;
//  - THE CHIPS: angular flakes (a polygon of five to eight corners, a little elongated), 1.2 to 3.6 cm across, the most
//    of them small, over half the tile, each a flat top tilted up to 17 degrees and bevelled at its edge, a tenth to a
//    sixth of its width thick; each its own value (a third a little under the fines', a half a little over, a sixth
//    weathered darker, a few paler), a later one lying over an earlier; a face turned to the sun's side of the sky a
//    little paler (in the crags' shade the chips read as flat pale flecks without it, a terrazzo);
//  - what the ground under them is shut from: the sky by what stands about a point (an occlusion of two rings of eight,
//    4 and 8 mm out, folded into the value: under the evening's light the aprons lie in the crags' shade, and there a
//    chip reads by its foot's dark rim on the fines), and the sun by marching up its way over the heights (the sun as
//    the island has it).
// The tile's four channels: R its value (VALUE_LO to VALUE_HI), G the sun kept (1 lit, 0 in a chip's shadow), B and A
// its slope along x and z (metres a metre, SLOPE_MAX either way), each read about its mean in cape-ground.ts, so that
// as the mipmaps average it away with distance the ground keeps round three's value: nothing changes but the detail.
// The tile is laid at its own size and again 2.73 times smaller for the fines between (two octaves).

/** The grit's limestone (cape-ground.ts: the cliffs' weathered limestone, nearly twice as pale as fines are; linear),
 *  over all but GRIT_MIX of the bare ground's own tone, at GRIT_GAIN; laid on the ground at GRIT_LAY of the bed's weight */
export const GRIT_LIME: [number, number, number] = [0.6, 0.57, 0.47];
export const GRIT_MIX = 0.92;
export const GRIT_GAIN = 0.9;
export const GRIT_LAY = 0.92;
/** The grit's colour over a bare ground's tone (linear), as cape-ground.ts lays it before its patches and flecks */
export const gritOver = (bare: [number, number, number]): [number, number, number] =>
  [0, 1, 2].map((c) => (bare[c] + (GRIT_LIME[c] - bare[c]) * GRIT_MIX) * GRIT_GAIN) as [number, number, number];
/** How much of the ground the grit is at a bed density (cape-ground.ts, without its half-metre noise) */
export const gritWeight = (bed: number): number => {
  const t = Math.min(1, Math.max(0, (bed - 0.06) / 0.56));
  return t * t * (3 - 2 * t) * GRIT_LAY;
};

export const GRIT_N = 512;
/** the tile's size, metres */
export const GRIT_TILE_M = 1.0;
export const VALUE_LO = 0.3;
export const VALUE_HI = 1.5;
export const SLOPE_MAX = 1.5;
/** the share of the tile the chips lie over */
const COVER = 0.5;

export interface GritPixels {
  data: Uint8Array;
  /** the mean of R and G as read (0..1) */
  valueMean: number;
  visMean: number;
  /** the share of the tile under a chip */
  cover: number;
  ms: number;
}

/** a hash of three integers to 0..1 */
function hash3(i: number, j: number, k: number): number {
  let h = (Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(k | 0, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * The grit's tile for a sun (unit vector to it, world: x and z are the tile's u and v), RGBA bytes, GRIT_N square.
 */
export function gritPixels(sun: [number, number, number], seed = 1907): GritPixels {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const N = GRIT_N, NN = N * N, texel = GRIT_TILE_M / N;
  const wrap = (i: number) => ((i % N) + N) % N;
  let s = seed >>> 0;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);

  // the fines: a grain of a texel and of three, under half a millimetre high, faint in value
  const H = new Float32Array(NN), V = new Float32Array(NN);
  const g1 = new Float32Array(NN);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) g1[j * N + i] = hash3(i, j, seed);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let a = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) a += g1[wrap(j + dj) * N + wrap(i + di)];
    const k = j * N + i;
    H[k] = (0.25 * g1[k] + 0.75 * (a / 9)) * 0.0006;
    V[k] = 0.88 + 0.1 * (a / 9 - 0.5) + 0.06 * (g1[k] - 0.5);
  }

  // the chips, until they lie over two fifths of the tile
  const top = new Uint8Array(NN);
  let covered = 0;
  for (let n = 0; n < 6000 && covered < COVER * NN; n++) {
    // (its width, 1.2 to 3.6 cm, the most of them small: numbers falling as d^-2.2)
    const e = -1.2, D = Math.pow(Math.pow(0.012, e) + rnd() * (Math.pow(0.036, e) - Math.pow(0.012, e)), 1 / e);
    const R = D / 2 / texel;
    const cx = rnd() * N, cz = rnd() * N;
    // its outline: five to eight corners about it, a little elongated along a turn of its own
    const nv = 5 + Math.floor(rnd() * 4), turn = rnd() * Math.PI * 2, along = 0.62 + 0.38 * rnd();
    const ca = Math.cos(turn), sa = Math.sin(turn);
    const pts: [number, number][] = [];
    const a0 = rnd() * Math.PI * 2;
    for (let v = 0; v < nv; v++) {
      const a = a0 + (v + (rnd() - 0.5) * 0.6) * ((Math.PI * 2) / nv), rr = R * (0.75 + 0.3 * rnd());
      const lx = Math.cos(a) * rr, lz = Math.sin(a) * rr * along;
      pts.push([lx * ca - lz * sa, lx * sa + lz * ca]);
    }
    // (its edges as lines: inward normals and offsets; a point is inside where every edge has it on its inner side)
    const edges = pts.map((p, v) => {
      const q = pts[(v + 1) % nv];
      let nx = -(q[1] - p[1]), nz = q[0] - p[0];
      const l = Math.hypot(nx, nz) || 1;
      nx /= l; nz /= l;
      // (inward: toward the middle)
      if (nx * -p[0] + nz * -p[1] < 0) { nx = -nx; nz = -nz; }
      return { nx, nz, d: -(nx * p[0] + nz * p[1]) };
    });
    // its thickness, a tenth to a sixth of its width (a flake); its top tilted up to 17 degrees; its bevel a third of its radius
    const thick = D * (0.1 + 0.08 * rnd()), tilt = 0.3 * Math.sqrt(rnd()), ta = rnd() * Math.PI * 2;
    const tx = Math.cos(ta) * tilt, tz = Math.sin(ta) * tilt, bevel = Math.max(1, R * 0.35);
    // its value: most within a sixth of the stone's, a tenth weathered darker, a few paler
    const u = rnd();
    const val = u < 0.15 ? 0.72 + 0.13 * rnd() : u < 0.5 ? 0.85 + 0.13 * rnd() : u < 0.92 ? 0.98 + 0.17 * rnd() : 1.2 + 0.1 * rnd();
    const ext = Math.ceil(R * 1.1) + 1;
    for (let dz = -ext; dz <= ext; dz++) for (let dx = -ext; dx <= ext; dx++) {
      const px = Math.floor(cx) + dx + 0.5 - cx, pz = Math.floor(cz) + dz + 0.5 - cz;
      let inD = Infinity;
      for (const ed of edges) inD = Math.min(inD, ed.nx * px + ed.nz * pz + ed.d);
      if (inD <= 0) continue;
      const i = wrap(Math.floor(cx) + dx), j = wrap(Math.floor(cz) + dz), k = j * N + i;
      const b = Math.min(1, inD / bevel), prof = b * b * (3 - 2 * b);
      const h = H[k] * 0.3 + Math.max(0.0004, thick * prof + (tx * px + tz * pz) * texel * prof);
      if (h <= H[k]) continue;
      if (!top[k]) covered++;
      top[k] = 1;
      H[k] = h;
      // (its own value, a little grain over it, its fresh edge a shade paler)
      V[k] = val * (0.97 + 0.06 * g1[k]) * (1 + 0.06 * (1 - b));
    }
  }

  // the sky: shut by what stands about a point, two rings of eight (at 2 and 5 texels)
  const occ = new Float32Array(NN);
  const ring: [number, number, number][] = [];
  for (const r of [2, 4]) for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    ring.push([Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r), r * texel]);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, h0 = H[k];
    let o = 0;
    for (const [di, dj, dd] of ring) o += Math.min(1, Math.max(0, H[wrap(j + dj) * N + wrap(i + di)] - h0) / dd);
    occ[k] = o / ring.length;
  }

  // the sun: up its way over the heights a texel a step, shut where anything stands over the ray; soft over a
  // fifth of a millimetre
  const flat = Math.hypot(sun[0], sun[2]) || 1;
  const su = sun[0] / flat, sv = sun[2] / flat, tanS = Math.max(sun[1], 0.02) / flat;
  const maxH = H.reduce((m, v) => Math.max(m, v), 0);
  const steps = Math.min(64, Math.ceil(maxH / tanS / texel) + 1);
  const vis = new Float32Array(NN);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, h0 = H[k];
    let over = -Infinity;
    for (let st = 1; st <= steps; st++) {
      const qi = wrap(Math.round(i + su * st)), qj = wrap(Math.round(j + sv * st));
      over = Math.max(over, H[qj * N + qi] - h0 - st * texel * tanS);
      if (over > 0.0002) break;
    }
    vis[k] = 1 - Math.min(1, Math.max(0, over / 0.0002));
  }

  // out: the value with the sky's shutting folded in, the sun kept, the slope
  const data = new Uint8Array(NN * 4);
  let vSum = 0, sSum = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i;
    const sx = (H[j * N + wrap(i + 1)] - H[j * N + wrap(i - 1)]) / (2 * texel), sz = (H[wrap(j + 1) * N + i] - H[wrap(j - 1) * N + i]) / (2 * texel);
    // (and a face turned toward the sun's side of the sky a little paler, one turned from it a little darker: in the
    // crags' shade the sky there is the brightest, and without it the chips read as flat pale flecks, a terrazzo)
    const toward = Math.min(0.3, Math.max(-0.3, -0.5 * (sx * su + sz * sv)));
    const value = V[k] * (1 - Math.min(0.6, 1.1 * occ[k])) * (1 + toward);
    const r = Math.round(255 * Math.min(1, Math.max(0, (value - VALUE_LO) / (VALUE_HI - VALUE_LO))));
    const g = Math.round(255 * vis[k]);
    data[k * 4] = r;
    data[k * 4 + 1] = g;
    data[k * 4 + 2] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + sx / (2 * SLOPE_MAX))));
    data[k * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + sz / (2 * SLOPE_MAX))));
    vSum += r;
    sSum += g;
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { data, valueMean: vSum / NN / 255, visMean: sSum / NN / 255, cover: covered / NN, ms: Math.round(t1 - t0) };
}
