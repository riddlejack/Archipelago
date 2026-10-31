// The land's wind-carved snow: what makes it read as snow from the orbit and not as felt. Made once at mount from
// the cut's rasters and the record's wind (no three here), into the heights themselves, so the ground mesh, its
// height texture, heightAt, the bank and everything stood on the snow agree.
//
//   sastrugi   ridges the wind cut, lying along it: a blunt prow facing the wind, a flat top and steep flanks, a
//              tail tapering down the wind; 0.6 to 3 m long, a hand to a forearm across, 3 to 13 cm high, in
//              fields on the exposed ground and gone where the snow is sheltered (by the pine, the bank's lee)
//   scoops     dishes the wind eroded between them, their steep wall upwind
//   waves      where the snow was laid down rather than cut: low drift crests across the wind, the gentle face to
//              the wind and the steep one in the lee
// Under the aurora the faces turned to the wind take the light (the key stands roughly that way on the record's
// nights), the lee shades; that, not a painted pattern, is what breaks the land's green into snow at 116 m.
//
// Two outputs: metres added to the heights (n x n, smoothed to what the grid can carry), and a texture of what the
// shading needs that the heights cannot hold (RGBA8, M x M over the slab, mipmapped by the material):
//   R, G  the slope's high-pass in x, z: the field's own slope less the slope ground.ts takes from the heights over
//         0.6 m. The material adds it, so the sum is the full slope near and, as the mips average it away, the
//         heights' own 0.6 m slope far: nothing crawls.
//   B     how hard the wind has worked the snow here, 0..1 (crust, sheen, a little more white)
//   A     the carved relief, 0.5 level (over 0.5 a ridge, under a scoop), for the sky a crest sees
import { noise } from './ground-tex';
import type { CutFrame } from './terrain';

export interface Carved {
  /** the texture's side */
  m: number;
  data: Uint8Array;
  /** the slope's scale in R, G: (byte - 127.5) / 127.5 * SLOPE_SPAN */
  slopeSpan: number;
}

/** texels a side over 60 m of slab (5.9 cm); a larger cut takes more, at the same size */
const M_60 = 1024;
const SLOPE_SPAN = 1.6;
/** his trail, as ground.ts draws it: from where he stood (this far from the pine's foot) to the pine's foot */
const TRAIL_FROM = [-3.4, 9.2];
/** the ridges' cells: along the wind, across it (metres) */
const SA = 3.0;
const SC = 1.3;
/** the whole relief's strength over the shapes' own numbers (fitted at the default orbit against his cover's spread) */
const GAIN = 1.7;
/** the drift crests' cells */
const DA = 5.5;
const DC = 5.0;

const carved = new WeakMap<Float32Array, Carved>();
/** what carveLand made for these heights (terrain.heights), or null */
export function carvedFor(heights: Float32Array): Carved | null {
  return carved.get(heights) ?? null;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** four numbers 0..1 for an integer cell */
function hash4(i: number, j: number, salt: number, out: number[]): void {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1);
  for (let k = 0; k < 4; k++) {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    h ^= h >>> 15;
    out[k] = (h >>> 8) / 16777216;
  }
}

/**
 * Carve the land's snow into `heights` (metres, n x n, row 0 at z = -size/2) and keep the shading's texture for
 * them (carvedFor). `wind` is the unit vector (slab x, z) the record's wind blows toward. Land only (the raster's
 * shore distance over 0), and only at true scale.
 */
export function carveLand(heights: Float32Array, meta: Uint8Array, n: number, size: number, wind: [number, number], frame: CutFrame): Carved {
  const half = size / 2;
  const cell = size / (n - 1);
  const [wx, wz] = wind;
  const M = Math.round((M_60 * size) / 60);
  // the pine's foot on this cut (data/*.json vantage), and its frame: the ridges, scoops and drift crests are laid in
  // the 60 m cut's frame (a place here less frame.origin), so they keep their ground in a larger cut
  const PINE = frame.pine;
  const [ox, oz] = frame.origin;
  const trailFrom = [PINE[0] + TRAIL_FROM[0], PINE[1] + TRAIL_FROM[1]];
  const sdAt = (x: number, z: number): number => {
    const fc = Math.min(n - 1.001, Math.max(0, (x + half) / cell));
    const fr = Math.min(n - 1.001, Math.max(0, (z + half) / cell));
    const c0 = Math.floor(fc);
    const r0 = Math.floor(fr);
    const tc = fc - c0;
    const tr = fr - r0;
    const v = (r: number, c: number) => ((meta[(r * n + c) * 4] - 128) / 127) * 32;
    return (v(r0, c0) * (1 - tc) + v(r0, c0 + 1) * tc) * (1 - tr) + (v(r0 + 1, c0) * (1 - tc) + v(r0 + 1, c0 + 1) * tc) * tr;
  };
  const scaleAt = (x: number, z: number): number => {
    const c = Math.round(Math.min(n - 1, Math.max(0, (x + half) / cell)));
    const r = Math.round(Math.min(n - 1, Math.max(0, (z + half) / cell)));
    return (meta[(r * n + c) * 4 + 1] / 255) ** 2;
  };
  // the ground's broad slope, for where the wind meets it (windward: scoured; lee: laid down)
  const broadAt = (x: number, z: number): number => {
    const h = (xx: number, zz: number) => {
      const c = Math.round(Math.min(n - 1, Math.max(0, (xx + half) / cell)));
      const r = Math.round(Math.min(n - 1, Math.max(0, (zz + half) / cell)));
      return heights[r * n + c];
    };
    // rising down the wind is a face toward it
    return (h(x + wx * 1.5, z + wz * 1.5) - h(x - wx * 1.5, z - wz * 1.5)) / 3;
  };
  const tdx = PINE[0] - trailFrom[0];
  const tdz = PINE[1] - trailFrom[1];
  const tl2 = tdx * tdx + tdz * tdz;
  const trailDist = (x: number, z: number): number => {
    const t = Math.min(1, Math.max(0, ((x - trailFrom[0]) * tdx + (z - trailFrom[1]) * tdz) / tl2));
    return Math.hypot(x - trailFrom[0] - tdx * t, z - trailFrom[1] - tdz * t);
  };

  /**
   * How hard the wind works the snow at a place, 0 sheltered .. 1 scoured, and whether it may carve at all (the
   * shore's bank, the pine's well, where he walked and stood, the squeezed ground of the fells cut are left).
   */
  const workAt = (x: number, z: number): [number, number] => {
    const a = (x - ox) * wx + (z - oz) * wz;
    const c = -(x - ox) * wz + (z - oz) * wx;
    // fields of it, long down the wind, and gaps of laid-down snow between
    const f = 0.5 + 0.62 * noise(a / 15, c / 7.5, 701) + 0.34 * noise(a / 6, c / 3.2, 702) + 0.15 * noise((x - ox) / 2.5, (z - oz) / 2.5, 703);
    const face = broadAt(x, z) * 9;
    const work = Math.min(1, Math.max(0, f + face));
    const sd = sdAt(x, z);
    const dp = Math.hypot(x - PINE[0], z - PINE[1]);
    // (the pine's lee: a sheltered tail of laid-down snow down the wind from it)
    const la = (x - PINE[0]) * wx + (z - PINE[1]) * wz;
    const lc = Math.abs(-(x - PINE[0]) * wz + (z - PINE[1]) * wx);
    const lee = la > 0 ? Math.exp(-((lc / (1.6 + la * 0.25)) ** 2)) * Math.exp(-la / 9) : 0;
    const allow = smooth(0.7, 2.2, sd) * smooth(1.8, 3.6, dp) * (1 - 0.75 * lee)
      * (1 - 0.65 * Math.exp(-((trailDist(x, z) / 0.9) ** 2))) * smooth(0.45, 0.75, scaleAt(x, z));
    return [work, allow];
  };

  // ---- the field at the texture's resolution ----
  const dm = size / M;
  const F = new Float32Array(M * M);
  const W = new Float32Array(M * M);
  const r4 = [0, 0, 0, 0];
  const s4 = [0, 0, 0, 0];
  // the cells' own work, cached (a cell's ridge is decided by the work at its prow)
  const cellWork = new Map<number, number>();
  const workCell = (ia: number, ic: number, a0: number, c0: number): number => {
    const key = ia * 100003 + ic;
    let v = cellWork.get(key);
    if (v === undefined) {
      const x = a0 * wx - c0 * wz + ox;
      const z = a0 * wz + c0 * wx + oz;
      const [w, al] = workAt(x, z);
      v = w * al;
      cellWork.set(key, v);
    }
    return v;
  };
  for (let j = 0; j < M; j++) {
    const z = -half + (j + 0.5) * dm;
    for (let i = 0; i < M; i++) {
      const x = -half + (i + 0.5) * dm;
      const o = j * M + i;
      // land only (a little past the bank's inner edge is enough: the fade is in `allow`)
      if (sdAt(x, z) < 0.6) continue;
      const a = (x - ox) * wx + (z - oz) * wz;
      const c = -(x - ox) * wz + (z - oz) * wx;
      const [work, allow] = workAt(x, z);
      W[o] = work * allow;
      if (allow <= 0) continue;
      let ridge = 0;
      let scoop = 0;
      const ic0 = Math.floor(c / SC);
      for (let ic = ic0 - 1; ic <= ic0 + 1; ic++) {
        hash4(ic, 7, 11, s4);
        const ofs = s4[0] * SA;
        const ia0 = Math.floor((a - ofs) / SA);
        for (let ia = ia0 - 2; ia <= ia0 + 0; ia++) {
          hash4(ia, ic, 23, r4);
          const a0 = (ia + r4[0]) * SA + ofs;
          const c0 = (ic + 0.1 + 0.8 * r4[1]) * SC;
          const wk = workCell(ia, ic, a0, c0);
          if (wk <= 0.02) continue;
          // (a ridge where the wind works hard, a scoop now and then where it works less)
          const kind = r4[2];
          if (kind < wk * 0.8) {
            hash4(ia, ic, 37, s4);
            const L = 1.5 + 3.5 * s4[0] ** 1.4;
            const Wd = (0.24 + 0.16 * s4[1]) * Math.sqrt(L);
            const H = (0.05 + 0.12 * s4[2] ** 1.3) * (0.5 + 0.5 * wk);
            const th = (s4[3] - 0.5) * 0.3;
            const ct = Math.cos(th);
            const st = Math.sin(th);
            const da = a - a0;
            const dc = c - c0;
            const um = da * ct + dc * st;
            if (um < -0.08 || um > L) continue;
            const u = Math.max(0, um) / L;
            // (bent a little, and its outline wanders)
            const vm = -da * st + dc * ct - (r4[3] - 0.5) * 0.35 * L * u * u + 0.18 * Wd * noise(um / 0.35, ia * 7.1 + ic * 3.3, 741);
            const w = Wd * (1 - 0.65 * u ** 1.3);
            const q = Math.abs(vm) / w;
            if (q >= 1) continue;
            // a blunt prow (a few centimetres to its full height), a flat top with steep flanks, a long tail
            const prow = smooth(-0.08, 0.12, um);
            const tail = (1 - u) ** 1.1;
            const cross = smooth(1, 0.3, q);
            const hr = H * prow * tail * cross;
            // (where two meet they are one ridge, not a seam)
            ridge = Math.max(ridge, hr) + 0.25 * Math.min(ridge, hr);
          } else if (kind > 1 - 0.3 * wk) {
            hash4(ia, ic, 41, s4);
            const L = 1.0 + 2.0 * s4[0];
            const Wd = 0.25 + 0.3 * s4[1];
            const D = (0.025 + 0.04 * s4[2]) * wk;
            const um = a - a0;
            if (um < -0.07 || um > L) continue;
            const u = Math.max(0, um) / L;
            const q = Math.abs(c - c0 + 0.15 * Wd * noise(um / 0.4, ia * 3.7 + ic, 742)) / (Wd * (1 - 0.45 * u));
            if (q >= 1) continue;
            // its wall steep upwind, its floor rising gently down the wind
            scoop = Math.max(scoop, D * smooth(-0.07, 0.1, um) * (1 - u) ** 0.8 * smooth(1, 0.3, q));
          }
        }
      }
      // the wind slab's remnants: where it scoured, the old slab stands in plates a few centimetres proud, their
      // outlines drawn out down the wind, their edges steep
      const sp = 0.62 * noise(a / 3.8, c / 1.15, 731) + 0.3 * noise(a / 1.5, c / 0.45, 732) + 0.12 * noise(a / 0.6, c / 0.2, 733);
      const thr = 0.12 - 0.45 * (work - 0.5);
      const plate = smooth(thr - 0.06, thr + 0.06, sp) * (0.03 + 0.035 * work) * smooth(0.15, 0.5, work);
      // drift crests where the snow was moved and laid down: low crescents across the wind, a long gentle face to
      // windward, a crisp crest and a short steep slip face in the lee, the horns trailing down the wind
      let dune = 0;
      {
        const jc0 = Math.floor(c / DC);
        for (let jc = jc0 - 1; jc <= jc0 + 1; jc++) {
          hash4(jc, 3, 61, s4);
          const ofs = s4[0] * DA;
          const ja0 = Math.floor((a - ofs) / DA);
          for (let ja = ja0 - 1; ja <= ja0 + 1; ja++) {
            hash4(ja, jc, 67, r4);
            const a0 = (ja + 0.2 + 0.6 * r4[0]) * DA + ofs;
            const c0 = (jc + 0.2 + 0.6 * r4[1]) * DC;
            const key = -(ja * 100003 + jc) - 7;
            let lw = cellWork.get(key);
            if (lw === undefined) {
              const [w, al] = workAt(a0 * wx - c0 * wz + ox, a0 * wz + c0 * wx + oz);
              lw = al * (1 - 0.7 * w);
              cellWork.set(key, lw);
            }
            if (r4[2] > lw * 0.3) continue;
            hash4(ja, jc, 71, s4);
            const Wd = 2.2 + 3.0 * s4[0];
            const Lw = 1.6 + 2.0 * s4[1];
            const Ll = 0.35 + 0.3 * s4[2];
            const H = (0.06 + 0.1 * s4[3] ** 1.3) * (0.6 + 0.4 * lw);
            // (its crest wanders and breaks; one horn longer than the other)
            const v = c - c0 + 0.35 * Wd * noise(a / 3.3, c0 * 0.37, 761);
            const e = Math.abs(v) / Wd;
            if (e >= 1) continue;
            const bend = (r4[3] - 0.3) * 0.5 * Wd * (v > 0 ? 1 + r4[0] : 1 - 0.6 * r4[0]);
            const du = a - a0 - bend * e * e + 0.45 * noise(c / 1.3, a0 * 0.29, 762);
            if (du < -Lw || du > Ll) continue;
            const prof = du < 0 ? 1 - Math.abs(du / Lw) ** 1.4 : 1 - smooth(0, Ll, du);
            const along = smooth(1, 0.35, e) * (0.55 + 0.45 * smooth(-0.3, 0.3, noise(c / 1.9, a0 * 0.41, 763) + 0.15));
            dune = Math.max(dune, H * prof * along);
          }
        }
      }
      F[o] = ((ridge + plate - scoop) * allow + dune) * GAIN;
    }
  }

  // ---- what the heights take: the field box-filtered to the grid (its finest flanks are the texture's) ----
  const sampleF = (fx: number, fz: number): number => {
    // fx, fz in texels (centres at k + 0.5)
    const u = Math.min(M - 1.001, Math.max(0, fx - 0.5));
    const v = Math.min(M - 1.001, Math.max(0, fz - 0.5));
    const i0 = Math.floor(u);
    const j0 = Math.floor(v);
    const tu = u - i0;
    const tv = v - j0;
    const o = j0 * M + i0;
    return (F[o] * (1 - tu) + F[o + 1] * tu) * (1 - tv) + (F[o + M] * (1 - tu) + F[o + M + 1] * tu) * tv;
  };
  const added = new Float32Array(n * n);
  const k = cell / dm; // texels a cell
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      if (meta[i * 4] <= 128) continue;
      const fx = c * k;
      const fz = r * k;
      let s = 0;
      let wsum = 0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const w = (dx === 0 ? 2 : 1) * (dz === 0 ? 2 : 1);
          s += sampleF(fx + dx * k * 0.5, fz + dz * k * 0.5) * w;
          wsum += w;
        }
      }
      added[i] = s / wsum;
      heights[i] += added[i];
    }
  }

  // ---- the shading's texture: the slope's high-pass, the work, the relief ----
  // (the low-pass is the slope ground.ts takes from the heights: the grid's added metres, bilinear, over 0.6 m; so
  // the two add up to the field's own slope wherever the texture is read at its finest)
  const addAt = (x: number, z: number): number => {
    const fc = Math.min(n - 1.001, Math.max(0, (x + half) / cell));
    const fr = Math.min(n - 1.001, Math.max(0, (z + half) / cell));
    const c0 = Math.floor(fc);
    const r0 = Math.floor(fr);
    const tc = fc - c0;
    const tr = fr - r0;
    const i = r0 * n + c0;
    return (added[i] * (1 - tc) + added[i + 1] * tc) * (1 - tr) + (added[i + n] * (1 - tc) + added[i + n + 1] * tc) * tr;
  };
  const data = new Uint8Array(M * M * 4);
  const b8 = (v: number) => Math.round(Math.min(255, Math.max(0, v)));
  for (let j = 0; j < M; j++) {
    const z = -half + (j + 0.5) * dm;
    for (let i = 0; i < M; i++) {
      const x = -half + (i + 0.5) * dm;
      const o = j * M + i;
      let hx = 0;
      let hz = 0;
      if (W[o] > 0 || F[o] !== 0) {
        const gx = (F[j * M + Math.min(M - 1, i + 1)] - F[j * M + Math.max(0, i - 1)]) / (2 * dm);
        const gz = (F[Math.min(M - 1, j + 1) * M + i] - F[Math.max(0, j - 1) * M + i]) / (2 * dm);
        hx = gx - (addAt(x + 0.3, z) - addAt(x - 0.3, z)) / 0.6;
        hz = gz - (addAt(x, z + 0.3) - addAt(x, z - 0.3)) / 0.6;
      }
      data[o * 4] = b8(127.5 + (hx / SLOPE_SPAN) * 127.5);
      data[o * 4 + 1] = b8(127.5 + (hz / SLOPE_SPAN) * 127.5);
      data[o * 4 + 2] = b8(W[o] * 255);
      data[o * 4 + 3] = b8(127.5 + (F[o] / 0.35) * 127.5);
    }
  }
  const out: Carved = { m: M, data, slopeSpan: SLOPE_SPAN };
  carved.set(heights, out);
  return out;
}

/**
 * The ground's form field (ground-tex.ts formField: n x n RGBA8, texel centres on the grid's vertices) and the
 * carving packed into one texture at the carving's size (the top's material is at the fragment stage's limit of
 * sixteen textures): R, G the slope's high-pass (as above), B how much of the sky the snow sees from its forms with
 * the wind's work folded in as a little more white ((byte - 127.5) / 127.5 * 0.4 added to 1), A formField's A.
 */
export function packForm(form: Uint8Array, n: number, c: Carved): Uint8Array {
  const m = c.m;
  const out = new Uint8Array(m * m * 4);
  const b8 = (v: number) => Math.round(Math.min(255, Math.max(0, v)));
  for (let j = 0; j < m; j++) {
    // (the carving's texel centre, in the grid's vertex units)
    const fr = Math.min(n - 1.001, Math.max(0, ((j + 0.5) / m) * (n - 1)));
    const r0 = Math.floor(fr);
    const tr = fr - r0;
    for (let i = 0; i < m; i++) {
      const fc = Math.min(n - 1.001, Math.max(0, ((i + 0.5) / m) * (n - 1)));
      const c0 = Math.floor(fc);
      const tc = fc - c0;
      const at = (k: number) => {
        const o = r0 * n + c0;
        return (form[o * 4 + k] * (1 - tc) + form[(o + 1) * 4 + k] * tc) * (1 - tr) + (form[(o + n) * 4 + k] * (1 - tc) + form[(o + n + 1) * 4 + k] * tc) * tr;
      };
      const o = j * m + i;
      const work = c.data[o * 4 + 2] / 255;
      const vis = (at(0) / 255 - 0.5) * 0.2 + (at(1) / 255 - 0.5) * 0.24 + (work - 0.3) * 0.16 + 0.035;
      out[o * 4] = c.data[o * 4];
      out[o * 4 + 1] = c.data[o * 4 + 1];
      out[o * 4 + 2] = b8(127.5 + (vis / 0.4) * 127.5);
      out[o * 4 + 3] = b8(at(3));
    }
  }
  return out;
}
