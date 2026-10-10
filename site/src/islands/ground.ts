// The ground's material and the cut faces' (the manual is in types.ts, THE GROUND'S MATERIAL).
//
// How it is put together, for whoever changes it:
//   - One texture at the heightfield's resolution (RGBA half float, made here from the heights when the island
//     mounts) carries the ground's own normal (x and z), how much sky each sample sees beyond its own slope,
//     and how far it lies below the highest ground within 12 m. Shading reads it per pixel, so a wall is one
//     clean plane whatever the triangles under it do.
//   - A layer is sampled only where its weight is above zero (a branch per layer, explicit gradients inside
//     it), so most pixels pay for one layer.
//   - No texture's low frequencies reach the screen: every sample is divided by the same texture read at a
//     small mip (its own blur), and what is left multiplies the layer's tint. Repeats of a 16 m tile across a
//     900 m slab are then repeats of fine detail only, which the eye does not find; the slow variation is drawn
//     noise from one small texture, not a repeat of anything.
//   - Everything fine enough to alias is faded by its own footprint on the screen (fwidth): beds, their groups,
//     laminations, joints, partings, ledges, sparkle. Each is whole while its period is four pixels or more and
//     gone into its mean by two (`band`), so a wall that is small on the screen is its mean colour, not a
//     moiré. Two frames 0.2 degrees of orbit apart must differ by the orbit only.
//   - A value read in more than one block (an If and what follows it, or two Ifs side by side) is held in a
//     variable (toVar) made before the first of them. three (r186) writes a shared node's temporary where the
//     node is first built; built inside an If, the temporary is assigned only when that branch runs and reads
//     as zero everywhere after it. (The cut faces' normal was first built inside the coarse scale's block: once
//     a face was small enough for that scale to be skipped, the normal was normalize(0 + push), which is NaN
//     where the push is zero and straight up or down where a ledge pushes: black lines and moiré.)
//   - No NaN from here whatever the footprint: lengths are guarded where they are divided by (`unit`), and the
//     shading normal cannot be pushed through its own surface (`bend`).
//   - One Fn writes the colour and, into properties, the normal, the roughness, the occlusion, the light
//     multiplier and the sparkle; the material's other slots read those. three builds the colour first, the
//     lights after it (so the sun's light can be multiplied where its shadow is received), and an emissive
//     term before the lights (so nothing here is emissive).
import {
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardNodeMaterial,
  NoColorSpace,
  RGBAFormat,
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
  type ColorRepresentation,
  type Texture,
} from 'three/webgpu';
import {
  Fn,
  If,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  cross,
  dFdx,
  dFdy,
  dot,
  exp2,
  float,
  floor,
  fract,
  fwidth,
  hash,
  log2,
  max,
  min,
  mix,
  normalWorldGeometry,
  normalize,
  positionWorld,
  property,
  smoothstep,
  texture,
  uniform,
  uv as uvAttribute,
  vec2,
  vec3,
} from 'three/tsl';
import type { Patches, ReliefHook } from './cdlod';
import { ANISO, CLOSE_TEXELS, GONE_TEXELS, KEEP_CYCLES, pixelFoot } from './footprint';
import type { Heightfield } from './heightfield';
import type { GroundBedding, GroundInputs, GroundLayer, GroundSpec, GroundSurface, IslandContext, Ramp } from './types';
import { loadTexture, previewOf } from './textures';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const TEXTURES = `${(import.meta.env?.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/_textures`;

/** The address of a shared ground map (`_islands/_textures/<id>/<map>.webp`; drawn first from its level-3 preview,
 *  textures.ts). */
export const groundTextureUrl = (id: string, map: 'diff' | 'nor' | 'arm'): string => `${TEXTURES}/${id}/${map}.webp`;

/** Every map a ground spec will load, for fetching and decoding them before makeGround asks (engine.ts). */
export function groundTextureUrls(spec: GroundSpec): string[] {
  const out = new Set<string>();
  for (const l of spec.layers) {
    out.add(groundTextureUrl(l.texture, 'diff'));
    if (l.normal !== false) out.add(groundTextureUrl(l.texture, 'nor'));
    if (l.arm !== false) out.add(groundTextureUrl(l.texture, 'arm'));
  }
  return [...out];
}
const RAD = Math.PI / 180;
/** The mip at which a 2K map is 8 texels across: the "own blur" every sample is divided by. */
const LOW_TEXELS = 8;
/** The wavelengths (metres) the one noise texture is read at; `GroundInputs.noise` gives the nearest. */
const NOISE_LADDER = [2.5, 11, 45, 170];
/** Metres the "below the local top" raster looks round each sample. */
const TOP_REACH = 12;

// ---------------------------------------------------------------------------------------------------------
// data made on the CPU

/** Smooth noise, four independent fields, tiling: 16 features across the texture, a second octave of 32. */
function noiseTexture(): DataTexture {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  let seed = 0x9e3779b9;
  const rnd = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const field = (cells: number): ((u: number, v: number) => number) => {
    const g = new Float32Array(cells * cells);
    for (let k = 0; k < g.length; k++) g[k] = rnd();
    const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
    return (u, v) => {
      const x = u * cells;
      const y = v * cells;
      const i = Math.floor(x);
      const j = Math.floor(y);
      const fx = fade(x - i);
      const fy = fade(y - j);
      const at = (a: number, b: number): number => g[(((b % cells) + cells) % cells) * cells + (((a % cells) + cells) % cells)];
      const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
      const bot = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
      return top + (bot - top) * fy;
    };
  };
  for (let c = 0; c < 4; c++) {
    const a = field(16);
    const b = field(32);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const v = a(x / S, y / S) * 0.68 + b(x / S, y / S) * 0.32;
        // value noise crowds the middle: spread it
        data[(y * S + x) * 4 + c] = Math.max(0, Math.min(255, Math.round(((v - 0.5) * 1.9 + 0.5) * 255)));
      }
    }
  }
  const t = new DataTexture(data, S, S, RGBAFormat, UnsignedByteType);
  t.name = 'island ground noise';
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * The heightfield as shading reads it. R, G: the unit normal's x and z. B: how much sky the sample sees beyond
 * its own slope (1 on open ground and on a clean wall, about a half at a wall's foot). A: metres below the
 * highest ground within TOP_REACH.
 */
function terrainTexture(hf: Heightfield): DataTexture {
  const { nx, nz, width, depth, y } = hf;
  const n = nx * nz;
  const out = new Uint16Array(n * 4);
  const nor = new Float32Array(3);
  const cellX = width / (nx - 1);
  const cellZ = depth / (nz - 1);

  // the highest ground within reach: a running maximum along x, then along z
  const rx = Math.max(1, Math.round(TOP_REACH / cellX));
  const rz = Math.max(1, Math.round(TOP_REACH / cellZ));
  const rowMax = new Float32Array(n);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let m = -Infinity;
      const a = Math.max(0, i - rx);
      const b = Math.min(nx - 1, i + rx);
      for (let k = a; k <= b; k++) if (y[j * nx + k] > m) m = y[j * nx + k];
      rowMax[j * nx + i] = m;
    }
  }
  const top = new Float32Array(n);
  for (let j = 0; j < nz; j++) {
    const a = Math.max(0, j - rz);
    const b = Math.min(nz - 1, j + rz);
    for (let i = 0; i < nx; i++) {
      let m = -Infinity;
      for (let k = a; k <= b; k++) if (rowMax[k * nx + i] > m) m = rowMax[k * nx + i];
      top[j * nx + i] = m;
    }
  }

  // the sky each sample sees, on every second sample: eight bearings, nine reaches, the horizon against the
  // sample's own plane (a wall does not shade itself; what stands over it does)
  const step = 2;
  const sx = Math.floor((nx - 1) / step) + 1;
  const sz = Math.floor((nz - 1) / step) + 1;
  const sky = new Float32Array(sx * sz);
  const reaches = [2, 4, 7, 11, 16, 23, 32, 45, 62];
  const dirs: [number, number][] = [];
  for (let k = 0; k < 8; k++) dirs.push([Math.cos((k + 0.5) * (Math.PI / 4)), Math.sin((k + 0.5) * (Math.PI / 4))]);
  const sinOf = (t: number): number => t / Math.sqrt(1 + t * t);
  for (let b = 0; b < sz; b++) {
    const j = Math.min(nz - 1, b * step);
    for (let a = 0; a < sx; a++) {
      const i = Math.min(nx - 1, a * step);
      const h0 = y[j * nx + i];
      hf.normalAt(i, j, nor, 0);
      let open = 0;
      let own = 0;
      for (const [dx, dz] of dirs) {
        // the sample's own plane rises this much per metre on this bearing
        const plane = Math.max(0, -(nor[0] * dx + nor[2] * dz) / Math.max(nor[1], 0.05));
        let horizon = plane;
        for (const r of reaches) {
          const ii = Math.round(i + (dx * r) / cellX);
          const jj = Math.round(j + (dz * r) / cellZ);
          if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) break;
          const t = (y[jj * nx + ii] - h0) / r;
          if (t > horizon) horizon = t;
        }
        open += 1 - sinOf(horizon) + 0.02;
        own += 1 - sinOf(plane) + 0.02;
      }
      sky[b * sx + a] = Math.min(1, open / own);
    }
  }
  const skyAt = (i: number, j: number): number => {
    const u = Math.min(sx - 1, i / step);
    const v = Math.min(sz - 1, j / step);
    const a = Math.min(sx - 2, Math.floor(u));
    const b = Math.min(sz - 2, Math.floor(v));
    const fu = u - a;
    const fv = v - b;
    const p = sky[b * sx + a] + (sky[b * sx + a + 1] - sky[b * sx + a]) * fu;
    const q = sky[(b + 1) * sx + a] + (sky[(b + 1) * sx + a + 1] - sky[(b + 1) * sx + a]) * fu;
    return p + (q - p) * fv;
  };

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      hf.normalAt(i, j, nor, 0);
      out[k * 4] = DataUtils.toHalfFloat(nor[0]);
      out[k * 4 + 1] = DataUtils.toHalfFloat(nor[2]);
      out[k * 4 + 2] = DataUtils.toHalfFloat(skyAt(i, j));
      out[k * 4 + 3] = DataUtils.toHalfFloat(Math.max(0, top[k] - y[k]));
    }
  }
  const t = new DataTexture(out, nx, nz, RGBAFormat, HalfFloatType);
  t.name = 'island terrain';
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * How steep the ground is (1 - the normal's y), smoothed over about a sample and a half each way. Layers are
 * laid by this, not by the sharp normal: where a wall meets a beach the sharp slope changes within one sample,
 * and a threshold on it follows the grid in teeth a metre wide.
 */
function steepTexture(hf: Heightfield): DataTexture {
  const { nx, nz } = hf;
  const nor = new Float32Array(3);
  let a = new Float32Array(nx * nz);
  let b = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      hf.normalAt(i, j, nor, 0);
      a[j * nx + i] = 1 - nor[1];
    }
  }
  const taps = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16];
  for (let pass = 0; pass < 2; pass++) {
    const along = pass === 0 ? 1 : nx;
    const count = pass === 0 ? nx : nz;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const at = pass === 0 ? i : j;
        const k = j * nx + i;
        let v = 0;
        for (let q = -2; q <= 2; q++) v += a[k + Math.max(-at, Math.min(count - 1 - at, q)) * along] * taps[q + 2];
        b[k] = v;
      }
    }
    [a, b] = [b, a];
  }
  const out = new Uint8Array(nx * nz);
  for (let k = 0; k < out.length; k++) out[k] = Math.round(Math.max(0, Math.min(1, a[k])) * 255);
  const t = new DataTexture(out, nx, nz, RedFormat, UnsignedByteType);
  t.name = 'island steepness';
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = NoColorSpace;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------------------------------------------------
// small TSL pieces

const lin = (c: ColorRepresentation): N => {
  const k = new Color(c); // sRGB hex in, linear out
  return vec3(k.r, k.g, k.b);
};
const LUMA = vec3(0.2126, 0.7152, 0.0722);
/** A world direction in the camera's space (what a material's normalNode is given). */
const toView = (n: N): N => (cameraViewMatrix as N).transformDirection(n);
/** A vector at unit length; the zero vector stays zero (normalize would make it NaN). */
const unit = (v: N): N => v.div(max(v.length(), 1e-20));
/** A unit normal `n` leant by `push`, never past its own surface: what is left always faces at least a little the way `n` does, so it has a length. */
const bend = (n: N, push: N): N => {
  const bent = n.add(push).toVar();
  return normalize(bent.add(n.mul(max(float(0.05).sub(dot(bent, n)), 0))));
};
/**
 * How much of a repeating pattern shows, from its footprint (fwidth of its coordinate, in periods a pixel):
 * all of it while a period is four pixels or more, none by two. What is left is the pattern's mean.
 */
const band = (footprint: N): N => float(1).sub(smoothstep(0.25, 0.5, footprint));
/** 0 at a, 1 at b, either order. */
const ramp = (v: N, [a, b]: Ramp): N => (a <= b ? smoothstep(a, b, v) : float(1).sub(smoothstep(b, a, v)));
/** A hash of a 2D cell, 0..1 (Dave Hoskins, "hash without sine"; holds for cell numbers into the hundreds of thousands). */
const hash21 = (p: N): N => {
  const p3 = fract(vec3(p.x, p.y, p.x).mul(0.1031)).toVar();
  p3.addAssign(dot(p3, p3.yzx.add(33.33)));
  return fract(p3.x.add(p3.y).mul(p3.z));
};

interface Loaded {
  def: GroundLayer;
  diff: Texture;
  nor: Texture | null;
  arm: Texture | null;
  /** The mip level that is LOW_TEXELS across. */
  low: number;
}

interface Sampled {
  /** What multiplies the tint: detail about 1. */
  detail: N;
  /** The normal's push, world. */
  push: N;
  rough: N;
  occ: N;
}

/**
 * One projection of a layer's set. `m` is the position on the projection's plane in metres, `mx` and `my` its
 * screen derivatives, U and V the world directions of the plane's two axes, `near` 0..1 how much the close
 * scale shows. Everything is read with explicit gradients or levels, so it may sit in a branch. The three
 * scales are three blocks side by side: the position and its derivatives are held in variables here, ahead of
 * them; U, V, `near` and `foot` must come as constants or as variables made outside (the head note on blocks).
 */
function sampleSet(L: Loaded, mIn: N, mxIn: N, myIn: N, U: N, V: N, near: N, foot: N, lean: boolean, turn: number): Sampled {
  const m = mIn.toVar();
  const mx = mxIn.toVar();
  const my = myIn.toVar();
  const d = L.def;
  const relief = d.relief ?? 1;
  const side0 = (L.diff.image as { width?: number } | null)?.width ?? 2048;
  /** From the side (turn 0) the set may only slide along the wall: its beds must stay level. */
  const side = turn === 0;
  interface Place { at: N; gx: N; gy: N; next: N | null; t: N | null }
  const place = (scale: number, c = 1, s = 0, ox = 0, oy = 0): Place => {
    const r = (v: N): N => (s === 0 ? v : vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c))));
    const at = r(m).div(scale).add(vec2(ox, oy));
    const gx = r(mx).div(scale);
    const gy = r(my).div(scale);
    if (!side) return { at, gx, gy, next: null, t: null };
    // Along a wall the repeat is broken outright: the wall is cut into lengths of about a tile and a third, each
    // reading the set from its own place along it, cross-faded over the last fifth of a length. Beds run on
    // through (the slide is along the wall only); the blocks and cracks between them never line up twice.
    const run = at.x.div(1.37).add(4096.5);
    const cell = floor(run);
    const t = smoothstep(0.8, 1, fract(run)).toVar();
    return { at: at.add(vec2(hash(cell).mul(7.13), 0)), gx, gy, next: at.add(vec2(hash(cell.add(1)).mul(7.13), 0)), t };
  };
  const read = (map: Texture, p: Place): N => {
    const v = texture(map, p.at).grad(p.gx, p.gy).toVar();
    if (p.next && p.t) {
      const { next, t } = p;
      If(t.greaterThan(0.004), () => {
        v.assign(mix(v, texture(map, next).grad(p.gx, p.gy), t));
      });
    }
    return v;
  };
  /** 0 while a scale's texels are near the pixel's size, 1 once GONE_TEXELS[1] of them share a pixel (footprint.ts:
   *  twelve and forty-eight from round four, on Wyoming's footprint; six and twenty-four under ?fp=old). */
  const gone = (scale: number): N => smoothstep(GONE_TEXELS[0], GONE_TEXELS[1], foot.div(scale / side0));
  const colour = (scale: number, c = 1, s = 0, ox = 0, oy = 0, strength = 1): N => {
    const p = place(scale, c, s, ox, oy);
    const sharp = read(L.diff, p).rgb;
    const blur = texture(L.diff, p.at).level(float(L.low)).rgb;
    // mostly light and dark: a scan's hue wandering from its own mean reads as veins once the tint is another rock's
    const grey = dot(sharp, LUMA).div(max(dot(blur, LUMA), float(0.012)));
    const ratio = mix(vec3(grey), sharp.div(max(blur, vec3(0.012))), d.hue ?? 0.25).clamp(0.3, 2.6);
    const shaped = (d.contrast ?? 1) * strength === 1 ? ratio : ratio.pow((d.contrast ?? 1) * strength);
    // A scale shows only while its texels are near the pixel's size. Once many of them share a pixel what is
    // left of the map is its blotches, tens of texels wide, and those are what the eye finds repeating; past
    // GONE_TEXELS the scale is gone, and the next coarser one (or the drawn noise) carries the ground. The
    // same for its relief. (The map is mipmapped and read with its gradients, so it does not alias before then.)
    return mix(shaped, vec3(1), gone(scale));
  };
  const bump = (scale: number, c = 1, s = 0, ox = 0, oy = 0): N => {
    if (!L.nor) return vec3(0);
    const t = read(L.nor, place(scale, c, s, ox, oy)).rg.mul(2).sub(1);
    // the map's own axes on this plane: turned by the same angle as the lookup
    const u2 = s === 0 ? U : U.mul(c).sub(V.mul(s));
    const v2 = s === 0 ? V : U.mul(s).add(V.mul(c));
    return u2.mul(t.x).add(v2.mul(t.y)).mul(float(1).sub(gone(scale)));
  };

  // (a scale that has faded right out is not read at all: from the orbit that is the fine one, on most ground)
  const detail = vec3(1).toVar();
  const push = vec3(0).toVar();
  const rough = float(L.arm ? (d.roughness ?? 1) * 0.85 : (d.roughness ?? 0.92)).toVar();
  const occ = float(1).toVar();
  const fineGone = gone(d.tile).toVar();
  If(fineGone.lessThan(0.995), () => {
    detail.assign(colour(d.tile));
    push.assign(bump(d.tile).mul(relief));
    if (L.arm) {
      const arm = read(L.arm, place(d.tile));
      rough.assign(mix(arm.g.mul(d.roughness ?? 1).clamp(0.05, 1), rough, fineGone));
      occ.assign(mix(arm.r, float(1), fineGone));
    }
  });
  const coarse = d.coarse ?? 4.3;
  if (coarse > 0 && !lean) {
    // the coarse scale: the same set several times larger, turned (from above) or slid (from the side)
    const c = side ? 1 : Math.cos(turn);
    const s = side ? 0 : Math.sin(turn);
    If(gone(d.tile * coarse).lessThan(0.995), () => {
      // (from the side its light and dark count for half: a crack four times its size is a vein)
      detail.mulAssign(colour(d.tile * coarse, c, s, 0.37, 0.61, side ? 0.5 : 1));
      push.addAssign(bump(d.tile * coarse, c, s, 0.37, 0.61).mul(relief * 0.55));
    });
  }
  if (d.close) {
    const close = d.close;
    If(near.greaterThan(0.01), () => {
      const c = side ? 1 : Math.cos(1.1);
      const s = side ? 0 : Math.sin(1.1);
      detail.mulAssign(mix(vec3(1), colour(close, c, s, 0.13, 0.29), near));
      push.addAssign(bump(close, c, s, 0.13, 0.29).mul(near).mul(relief));
    });
  }
  return { detail, push, rough, occ };
}

/** Beds, laminations, joints, the cap and the foot: a colour multiplier and a push on the normal. */
function bedding(B: GroundBedding, o: { yb: N; at: N; tangent: N; below: N; height: N | null; n: (w: number) => N; tint: N }): { tone: N; push: N; groove: N } {
  const T = B.thickness;
  const relief = B.relief ?? 0.6;
  const tones = B.tones ?? [0xcacaca, 0xffffff];
  const v = o.yb.div(T).add(4096);
  const i = floor(v);
  const f = fract(v);
  const fw = fwidth(v);
  // The beds show while one is four pixels thick or more; by two they are their mean tone, and so are their
  // ledges, partings and joints (a bed under two pixels cannot be drawn: its tone, taken per pixel, is noise
  // that crawls as the camera turns, and its ledge lights alternate rows as floor and as ceiling).
  const beds = band(fw).toVar();
  // one bed to the next: a step a tenth of a bed wide, or a pixel and a half
  const w = max(fw.mul(1.5), float(0.1));
  const t = f.sub(float(1).sub(w)).div(w).clamp(0, 1);
  const k = t.mul(t).mul(float(3).sub(t.mul(2)));
  const h0 = hash(i);
  const h1 = hash(i.add(1));
  const tone = mix(lin(tones[0]), lin(tones[1]), mix(float(0.5), mix(h0, h1, k), beds)).toVar();
  // groups of beds, about four at a time, share a slower tone
  const vg = o.yb.div(T * 3.7).add(4096.37);
  const fg = fwidth(vg);
  const wg = max(fg.mul(1.5), float(0.05));
  const kg = smoothstep(float(1).sub(wg), float(1), fract(vg));
  tone.mulAssign(mix(float(0.5), mix(hash(floor(vg).add(71)), hash(floor(vg).add(72)), kg), band(fg)).mul(0.34).add(0.83));
  // the ledge: each bed stands a little proud of or behind the next; the step's riser turns the normal up or down
  const proud = hash(i.add(1).add(503)).sub(hash(i.add(503)));
  const rise = proud.mul(t.mul(float(1).sub(t)).mul(6)).div(w.mul(T)).mul(relief * 0.55);
  const lift: N = rise.negate().clamp(-0.75, 0.75).mul(beds);
  const push = vec3(0, lift, 0).toVar();
  // the parting: a dark seam where two beds meet. Two in five have none; the rest come and go along the wall
  const wide = max(fw.mul(0.9), float(0.045));
  const line = float(1).sub(smoothstep(0, wide, min(f, float(1).sub(f))));
  const seam = smoothstep(0.4, 1, hash(i.add(f.step(0.5)).add(907))).mul(smoothstep(0.3, 0.62, o.n(11).r));
  const groove = line.mul(seam).mul(float(0.045).div(wide)).mul(beds).toVar();
  if (B.lamination) {
    const v2 = o.yb.div(B.lamination).add(4096);
    const seen = band(fwidth(v2));
    const w2 = max(fwidth(v2).mul(1.5), float(0.18));
    const k2 = smoothstep(float(1).sub(w2), float(1), fract(v2));
    const l = mix(hash(floor(v2).add(1301)), hash(floor(v2).add(1302)), k2);
    tone.mulAssign(mix(float(1), l.mul(0.22).add(0.89), seen));
    const t2 = fract(v2).sub(float(1).sub(w2)).div(w2).clamp(0, 1);
    const p2 = hash(floor(v2).add(1802)).sub(hash(floor(v2).add(1801)));
    push.y.subAssign(p2.mul(t2.mul(float(1).sub(t2)).mul(6)).div(w2.mul(B.lamination)).mul(relief * 0.08).mul(seen).clamp(-0.6, 0.6));
  }
  const spacing = B.joints ?? 6;
  if (spacing > 0) {
    // Vertical joints, staggered from bed to bed like courses of stone; each a dark line the normal folds into.
    // Two sets of vertical planes at right angles (x and z), each shown on the walls that cross it: a line of
    // either is then upright on any wall.
    const joints = (coordinate: N, share: N, salt: number): void => {
      const a = coordinate.div(spacing).add(h0.mul(7.31)).add(4096 + salt);
      const j = floor(a);
      const cell = vec2(j, i.add(salt));
      const where = hash21(cell).mul(0.7).add(0.15);
      const dist = fract(a).sub(where);
      const fa = fwidth(a);
      const half = max(fa.mul(0.9), float(0.03 / spacing));
      const crack = float(1).sub(smoothstep(half.mul(0.5), half.mul(1.5), dist.abs()));
      const there = hash21(cell.add(vec2(13.7, 5.1))).step(0.55);
      // (staggered by the bed, so gone with the beds; and by its own spacing along the wall)
      const seen = band(fa).mul(beds).mul(there).mul(float(0.03 / spacing).div(half).clamp(0.25, 1)).mul(share);
      groove.addAssign(crack.mul(seen).mul(0.6));
      push.addAssign(o.tangent.mul(dist.sign().mul(crack).mul(seen).mul(relief * 0.5)));
    };
    joints(o.at.x, o.tangent.x.mul(o.tangent.x), 0);
    joints(o.at.z, o.tangent.z.mul(o.tangent.z), 37);
  }
  if (B.cap) {
    // the wall's top: weathered rock and soil, its lower edge ragged
    const edge = o.n(11).g.sub(0.5).mul(B.cap.depth * 0.5);
    const cap = float(1).sub(smoothstep(B.cap.depth * 0.5, B.cap.depth * 1.3, o.below.add(edge)));
    tone.assign(mix(tone, lin(B.cap.tint).div(o.tint).mul(tone.mul(0.35).add(0.65)), cap));
  }
  if (B.foot && o.height) {
    const edge = o.n(11).b.sub(0.5).mul(B.foot.height * 0.9);
    const foot = float(1).sub(smoothstep(B.foot.height * 0.35, B.foot.height, o.height.add(edge)));
    tone.assign(mix(tone, lin(B.foot.tint).div(o.tint).mul(tone.mul(0.4).add(0.6)), foot.mul(0.85)));
  }
  const stain = B.stain ?? 0.3;
  if (stain > 0) {
    // streaks: noise drawn long down the wall, strongest under the top
    const s = o.n(11).a.mul(0.6).add(o.n(2.5).g.mul(0.4));
    const under = float(1).sub(smoothstep(0, 30, o.below)).mul(0.6).add(0.4);
    tone.mulAssign(float(1).sub(smoothstep(0.5, 0.8, s).mul(under).mul(stain)));
  }
  return { tone, push, groove };
}

// ---------------------------------------------------------------------------------------------------------

export interface Ground extends GroundSurface {
  material: MeshStandardNodeMaterial;
  faces: MeshStandardNodeMaterial;
  /** Lower tiers shed the coarse scale, sparkle and anisotropy. Returns true when the class changed (the meshes
   *  then wear the other pair, made unseen at the compile: `material` and `faces` stay the mount's). */
  setTier: (tier: number) => boolean;
  /** `spec.relief` for the patches' vertex stage (cdlod.ts), or null. */
  relief: ReliefHook | null;
  dispose: () => void;
}

/**
 * Build the ground's material and the cut faces' from a spec. Needs the engine's heightfield. `drawn` is the
 * patches' detail windows when the ground is drawn as patches (cdlod.ts): inside a loaded window the ground's
 * own normal is taken from the window's heights, not the file's.
 */
export async function makeGround(ctx: IslandContext, spec: GroundSpec, drawn: { detail: Patches['detail'] } | null = null): Promise<Ground> {
  const hf = ctx.heightfield;
  if (!hf) throw new Error(`island ${ctx.def.id}: the ground material needs the engine's heightfield (def.heights)`);
  if (spec.layers.length === 0) throw new Error(`island ${ctx.def.id}: a ground with no layers`);
  const { width: W, depth: D } = ctx.slab;

  // ---- textures
  // decoded off the main thread (textures.ts): an <img> would be decoded inside the first frame
  const sets = new Map<string, Promise<Texture>>();
  let bytes = 0;
  const load = (id: string, map: 'diff' | 'nor' | 'arm'): Promise<Texture> => {
    const url = groundTextureUrl(id, map);
    let p = sets.get(url);
    if (!p) {
      p = loadTexture(url, { name: `${id}/${map}`, colorSpace: map === 'diff' ? SRGBColorSpace : NoColorSpace });
      sets.set(url, p);
    }
    return p;
  };
  // the maps are fetched and decoded on other threads while this one bakes the heights' textures
  const loading: Promise<Loaded[]> = Promise.all(
    spec.layers.map(async (def) => {
      const [diff, nor, arm] = await Promise.all([
        load(def.texture, 'diff'),
        def.normal === false ? null : load(def.texture, 'nor'),
        def.arm === false ? null : load(def.texture, 'arm'),
      ]);
      const side = (diff.image as { width?: number } | null)?.width ?? 2048;
      return { def, diff, nor, arm, low: Math.max(0, Math.log2(side / LOW_TEXELS)) };
    }),
  );
  loading.catch(() => undefined);
  const terrain = terrainTexture(hf);
  const steepness = steepTexture(hf);
  const noiseTex = noiseTexture();
  const loaded = await loading;
  // what came over the wire for the first frame: the previews where the maps were drawn from them (textures.ts)
  for (const url of sets.keys()) {
    const pre = previewOf(url);
    const name = (u: string) => performance.getEntriesByName(new URL(u, location.href).href).pop() as PerformanceResourceTiming | undefined;
    const e = (pre && name(pre)) || name(url);
    bytes += e?.encodedBodySize || e?.transferSize || 0;
  }
  const textures = [...new Set(loaded.flatMap((l) => [l.diff, l.nor, l.arm]).filter((t): t is Texture => t !== null))];
  const maxAniso = ctx.renderer.getMaxAnisotropy();
  const setAnisotropy = (a: number): void => {
    for (const t of textures) {
      if (t.anisotropy !== a) {
        t.anisotropy = a;
        t.needsUpdate = true;
      }
    }
  };

  const bedrock = loaded.find((l) => l.def.bedrock) ?? null;
  const perimeter = 2 * (W + D);
  // where the sun is, for the sparkle (the engine's own vector, read every frame)
  const sunToward = uniform(ctx.sunDirection);

  /** What both materials read of the ground at a point (xz anywhere on the slab, y the ground's). */
  const inputs = (at: N, height: N | null): GroundInputs & { raw: N } => {
    const suv = at.xz.div(vec2(W, D)).add(0.5).clamp(0.5 / hf.nx, 1 - 0.5 / hf.nx);
    const raw = texture(terrain, suv);
    const normal = normalize(vec3(raw.r, max(float(1).sub(dot(raw.rg, raw.rg)), 0.0009).sqrt(), raw.g)).toVar();
    // inside a loaded detail window (the ground itself, not a cut face), the window's own normal
    const detail = drawn?.detail;
    if (detail && height === null) {
      const w = detail.weight(at.xz).toVar();
      If(w.greaterThan(0), () => {
        normal.assign(normalize(mix(normal, detail.normal(at.xz), w)));
      });
    }
    const cache = new Map<number, N>();
    const noise = (wavelength: number): N => {
      // four reads at most, whatever is asked: the nearest rung of the ladder (callers take different channels)
      const rung = NOISE_LADDER.reduce((a, b) => (Math.abs(Math.log(b / wavelength)) < Math.abs(Math.log(a / wavelength)) ? b : a));
      let v = cache.get(rung);
      if (!v) {
        // each rung reads the one texture at its own angle and offset
        const k = NOISE_LADDER.indexOf(rung) + 1;
        const a = 0.6 + k * 1.93;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const p = vec2(at.x.mul(c).sub(at.z.mul(s)), at.x.mul(s).add(at.z.mul(c))).div(16 * rung).add(vec2(0.137 * k, 0.719 * k));
        v = texture(noiseTex, p).toVar();
        cache.set(rung, v);
      }
      return v;
    };
    const y = height ?? at.y;
    const steep = texture(steepness, suv).r.toVar();
    return { position: height ? vec3(at.x, height, at.z) : at, height: y, normal, steep, uv: suv, below: raw.a, sky: raw.b, noise, raw };
  };

  // ---- the graph
  const build = (lean: boolean): { ground: MeshStandardNodeMaterial; faces: MeshStandardNodeMaterial } => {
    /** A layer's weight from its ramps and mask. */
    const weight = (d: GroundLayer, g: GroundInputs): N => {
      let w: N = float(1);
      const e = d.edge ? g.noise(d.edge.wavelength).r.sub(0.5).mul(2) : null;
      const metres = e && d.edge?.metres ? e.mul(d.edge.metres) : float(0);
      if (d.height) w = w.mul(ramp(g.height.add(metres), d.height));
      if (d.below) w = w.mul(ramp(g.below.add(metres), d.below));
      if (d.slope) {
        // degrees from level, as steepness (1 - cosine): no arc cosine per pixel
        const push = e && d.edge?.degrees ? e.mul(d.edge.degrees * RAD * 0.6) : float(0);
        w = w.mul(ramp(g.steep.add(push), [1 - Math.cos(d.slope[0] * RAD), 1 - Math.cos(d.slope[1] * RAD)]));
      }
      if (d.mask) w = w.mul(d.mask(g));
      return w;
    };

    const tintOf = (d: GroundLayer, g: GroundInputs): N => {
      const amount = d.tone ?? 0.12;
      const slow = g.noise(45).g.add(g.noise(170).b).sub(1); // -1..1, mostly near 0
      let tint: N = lin(d.tint);
      // patches of the second colour: tens of metres across, their edges broken at a few metres and at one
      if (d.drift) tint = mix(tint, lin(d.drift), smoothstep(0.46, 0.6, g.noise(45).a.mul(0.5).add(g.noise(11).a.mul(0.32)).add(g.noise(2.5).a.mul(0.18))));
      return tint.mul(float(1).add(slow.mul(amount)));
    };

    // ------------------------------------------------------------------------------------------- the ground
    const gNormal = property('vec3', 'groundNormal');
    const gRough = property('float', 'groundRough');
    const gOcc = property('float', 'groundOcc');
    const gDirect = property('vec3', 'groundDirect');
    const gGlint = property('float', 'groundGlint');

    const groundColour = Fn(() => {
      const wp = positionWorld;
      const px = dFdx(wp).toVar();
      const py = dFdy(wp).toVar();
      const g = inputs(wp, null);
      // (every rung of the noise is read here first, where every later reader finds it: the tints, the bedding and
      // the island's own hooks read it inside blocks; see the head note on blocks)
      for (const rung of NOISE_LADDER) g.noise(rung);
      // metres a pixel covers here (Wyoming's footprint, footprint.ts: the long axis under ?fp=old), for the scales' fades
      // and the close scale; the sparkle keeps the long axis (a facet narrower than the pixel along the view would twinkle)
      const foot = pixelFoot(px, py).toVar();
      const long = max(px.length(), py.length()).toVar();
      // On a wall the texture's normal is not enough: a wall a few samples wide is, in that texture, a blend of
      // itself with the level ground above and below, and shades as a barrel. So how far the normal leans is taken
      // from the triangle itself (crisp at the wall's top and foot), and which way it faces from the texture
      // (smooth from one column of triangles to the next).
      const flat = unit(cross(px, py)).toVar();
      flat.assign(flat.mul(flat.y.sign()));
      const wall = smoothstep(0.3, 0.55, float(1).sub(flat.y));
      const horizontal = g.normal.xz.add(flat.xz.mul(0.02));
      const facing = horizontal.div(max(horizontal.length(), 1e-5));
      const tilt = max(float(1).sub(flat.y.mul(flat.y)), 0).sqrt();
      g.normal.assign(normalize(mix(g.normal, vec3(facing.x.mul(tilt), flat.y, facing.y.mul(tilt)), wall)));

      const albedo = vec3(0).toVar();
      const push = vec3(0).toVar();
      const rough = float(0).toVar();
      const occ = float(0).toVar();
      const spark = float(0).toVar();
      const wetDark = float(0).toVar();
      const wetRough = float(0).toVar();

      // What shows of each layer: its weight, less what the layers above it take. A layer wholly covered (the
      // seabed under the heath, the sand under a wall) is not read.
      const shows: N[] = [];
      let uncovered: N = float(1);
      for (let index = loaded.length - 1; index >= 0; index--) {
        const own = index === 0 ? float(1) : weight(loaded[index].def, g).toVar();
        shows[index] = own.mul(uncovered).toVar();
        uncovered = uncovered.mul(float(1).sub(own));
      }
      const taken = float(0).toVar();

      loaded.forEach((L, index) => {
        const d = L.def;
        const w = shows[index];
        If(w.greaterThan(0.004), () => {
          const tint = tintOf(d, g).toVar();
          const near = (d.close ? float(1).sub(smoothstep((d.close / 2048) * CLOSE_TEXELS[0], (d.close / 2048) * CLOSE_TEXELS[1], foot)) : float(0)).toVar();
          const colour = vec3(0).toVar();
          const bumped = vec3(0).toVar();
          const r = float(0).toVar();
          const o = float(0).toVar();
          if (d.projection === 'sides') {
            const warp = d.bedding ? g.noise(170).r.sub(0.5).mul(2 * (d.bedding.warp ?? 2)).add(g.noise(45).r.sub(0.5).mul(0.5 * (d.bedding.warp ?? 2))) : float(0);
            const yb = wp.y.add(warp).add(wp.x.mul(0.011)).add(wp.z.mul(0.006)).toVar();
            const ybx = px.y.add(px.x.mul(0.011)).toVar();
            const yby = py.y.add(py.x.mul(0.011)).toVar();
            // how much of each projection: the sides by the normal's lean, the top where the ground is level
            const n = g.normal;
            const bx = max(n.x.abs().pow(3).sub(0.03), 0).toVar();
            const bz = max(n.z.abs().pow(3).sub(0.03), 0).toVar();
            const by = max(n.y.abs().pow(3).sub(0.03), 0).toVar();
            const sum = bx.add(bz).add(by).max(1e-4);
            bx.divAssign(sum);
            bz.divAssign(sum);
            by.divAssign(sum);
            const add = (b: N, s: Sampled): void => {
              colour.addAssign(s.detail.mul(b));
              bumped.addAssign(s.push.mul(b));
              r.addAssign(s.rough.mul(b));
              o.addAssign(s.occ.mul(b));
            };
            If(bz.greaterThan(0.004), () => {
              add(bz, sampleSet(L, vec2(wp.x, yb), vec2(px.x, ybx), vec2(py.x, yby), vec3(1, 0, 0), vec3(0, 1, 0), near, foot, lean, 0));
            });
            If(bx.greaterThan(0.004), () => {
              add(bx, sampleSet(L, vec2(wp.z, yb), vec2(px.z, ybx), vec2(py.z, yby), vec3(0, 0, 1), vec3(0, 1, 0), near, foot, lean, 0));
            });
            If(by.greaterThan(0.004), () => {
              add(by, sampleSet(L, vec2(wp.x, wp.z.negate()), vec2(px.x, px.z.negate()), vec2(py.x, py.z.negate()), vec3(1, 0, 0), vec3(0, 0, -1), near, foot, lean, 0.6));
            });
            if (d.bedding) {
              const side = float(1).sub(by);
              const tangent = normalize(cross(vec3(0, 1, 0), n).add(vec3(1e-4, 0, 0))).toVar();
              const beds = bedding(d.bedding, { yb, at: wp, tangent, below: g.below, height: wp.y, n: g.noise, tint: lin(d.tint) });
              colour.mulAssign(mix(vec3(1), beds.tone, side.mul(0.85).add(0.15)));
              colour.mulAssign(float(1).sub(beds.groove.mul(side).mul(0.55)));
              bumped.addAssign(beds.push.mul(side));
              o.mulAssign(float(1).sub(beds.groove.mul(side).mul(0.5)));
            }
          } else {
            const s = sampleSet(L, vec2(wp.x, wp.z.negate()), vec2(px.x, px.z.negate()), vec2(py.x, py.z.negate()), vec3(1, 0, 0), vec3(0, 0, -1), near, foot, lean, 0.6);
            colour.assign(s.detail);
            bumped.assign(s.push);
            r.assign(s.rough);
            o.assign(s.occ);
          }
          albedo.addAssign(colour.mul(tint).mul(w));
          push.addAssign(bumped.mul(w));
          rough.addAssign(r.mul(w));
          occ.addAssign(o.mul(w));
          spark.addAssign(float(lean ? 0 : (d.sparkle ?? 0)).mul(w));
          wetDark.addAssign(float(d.wet?.darken ?? 0.55).mul(w));
          wetRough.addAssign(float(d.wet?.roughness ?? 0.3).mul(w));
          taken.addAssign(w);
        });
      });
      // (the slivers left out, under four parts in a thousand each, are shared among what was read)
      const whole = float(1).div(max(taken, 0.5));
      albedo.mulAssign(whole);
      push.mulAssign(whole);
      rough.mulAssign(whole);
      occ.mulAssign(whole);
      spark.mulAssign(whole);
      wetDark.mulAssign(whole);
      wetRough.mulAssign(whole);

      // wet ground: darker, a little richer, smoother (its fine relief stays)
      if (spec.wetness) {
        const wet = spec.wetness(g).clamp(0, 1).toVar();
        albedo.mulAssign(mix(float(1), wetDark, wet));
        rough.assign(mix(rough, wetRough, wet));
      }
      // the island's last word on the colour (GroundSpec.albedo: Australia's heath seen low)
      if (spec.albedo) albedo.assign(spec.albedo(g, albedo, { dx: px, dy: py, foot }));

      const normal = bend(g.normal, push).toVar();
      // ROUND TWO, relief finer than any raster (the manual): its slope bends the normal (Mikkelsen 2010, "Bump
      // Mapping Unparametrized Surfaces on the GPU": the surface gradient from the screen derivatives of the
      // height), whole while its shortest wavelength spans eight pixels or more and gone by four (KEEP_CYCLES; from
      // round four on Wyoming's footprint, the long axis under ?fp=old: footprint.ts), so it never crawls. (The patches' vertex stage lays the same metres into the geometry near the camera: cdlod.ts.)
      // (the island's other hook read before the relief's block: whatever it shares with the relief is made out here)
      const direct = (spec.direct ? vec3(spec.direct(g)) : vec3(1)).toVar();
      if (spec.relief) {
        const scale = spec.reliefScale ?? 0.1;
        // Worked out only where it can show: a footprint under its fade's end (beyond, its fade is 0) and where the
        // spec says it can be other than zero. Its derivatives are taken out here, after the block.
        const hb = float(0).toVar();
        let where: N = foot.lessThan(scale * KEEP_CYCLES[1]);
        if (spec.reliefWhere) where = where.and(spec.reliefWhere(g));
        If(where, () => {
          hb.assign(spec.relief!(g).mul(float(1).sub(smoothstep(scale * KEEP_CYCLES[0], scale * KEEP_CYCLES[1], foot))));
        });
        const r1 = cross(py, normal);
        const r2 = cross(normal, px);
        const det = dot(px, r1);
        const grad = r1.mul(dFdx(hb)).add(r2.mul(dFdy(hb))).mul(det.sign());
        normal.assign(bend(normal, unit(normal.mul(det.abs()).sub(grad)).sub(normal)));
      }

      // Sparkle: facets in cells that follow the pixel's footprint (two sizes, cross-faded), each a small disc
      // with its own lean of up to about seventeen degrees. A facet glints when the sun, the eye and its lean
      // line up, and lets go as the camera turns: the glitter is a patch of the ground toward the sun's
      // reflection that travels with the orbit, not a dusting everywhere. It is not a term of its own but a
      // multiplier on the sun's light where the material receives its shadow (below): none in shade, and none
      // of the dots a leaning facet would otherwise pick out of the sky's light.
      gGlint.assign(0);
      if (!lean && loaded.some((l) => (l.def.sparkle ?? 0) > 0)) {
        If(spark.greaterThan(0.002), () => {
          const level = log2(long.mul(3.2).max(1e-4)).toVar();
          const l0 = floor(level);
          const fade = level.sub(l0);
          const half = normalize(sunToward.add(normalize(cameraPosition.sub(wp))));
          const facet = (lv: N, share: N): N => {
            const size = exp2(lv);
            const p = wp.xz.div(size);
            const id = floor(p);
            const h = hash21(id);
            const h2 = hash21(id.add(vec2(57.3, 19.1)));
            const h3 = hash21(id.add(vec2(7.7, 91.9)));
            const centre = vec2(h2, h3).mul(0.4).add(0.3);
            const disc = float(1).sub(smoothstep(0.2, 0.36, fract(p).sub(centre).length()));
            const on = disc.mul(h.step(float(1).sub(spark.mul(0.45)))).mul(share);
            const lean2 = vec2(h2, h3).sub(0.5).mul(0.6);
            const turned = normalize(normal.add(vec3(lean2.x, 0, lean2.y)));
            // a lobe about two degrees wide
            return on.mul(max(dot(turned, half), 0).pow(900));
          };
          const glint = facet(l0, float(1).sub(fade)).add(facet(l0.add(1), fade));
          gGlint.assign(glint.mul(5));
        });
      }

      gNormal.assign(toView(normal));
      gRough.assign(rough.clamp(0.04, 1));
      gOcc.assign(occ.mul(g.sky));
      gDirect.assign(direct);
      return albedo;
    });

    const ground = new MeshStandardNodeMaterial({ metalness: 0 });
    ground.name = `island ground${lean ? ' (lean)' : ''}`;
    ground.colorNode = groundColour();
    ground.normalNode = gNormal;
    ground.roughnessNode = gRough;
    ground.aoNode = gOcc;
    // The sun's light as the ground receives it: its shadow, times the island's own light node, times the
    // sparkle (a glinting facet is ground the sun lights several times over). three builds the lights after the
    // colour, so the properties are written by then; an emissive term is built before them and could not be
    // kept out of the shade.
    (ground as unknown as { receivedShadowNode: unknown }).receivedShadowNode = (shadow: N) => vec3(shadow).mul(gDirect).mul(gGlint.add(1));

    // ---------------------------------------------------------------------------------------- the cut faces
    const fNormal = property('vec3', 'faceNormal');
    const fRough = property('float', 'faceRough');
    const fOcc = property('float', 'faceOcc');
    const fDirect = property('vec3', 'faceDirect');

    const faceColour = Fn(() => {
      const wp = positionWorld;
      const top = attribute('top', 'float');
      const run = uvAttribute().x; // metres along the border
      const g = inputs(wp, top);
      const under = top.sub(wp.y).max(0); // metres under the surface
      // (variables, made here: both are read inside the scales' blocks and after them; see the head note on blocks)
      const nFace = unit(normalWorldGeometry).toVar();
      const tangent = normalize(cross(vec3(0, 1, 0), nFace).add(vec3(1e-4, 0, 0))).toVar();
      const foot = pixelFoot(dFdx(wp), dFdy(wp)).toVar();

      const albedo = vec3(0.2, 0.16, 0.12).toVar();
      const push = vec3(0).toVar();
      const rough = float(0.95).toVar();
      const occ = float(1).toVar();
      if (bedrock) {
        const d = bedrock.def;
        const warp = d.bedding ? g.noise(170).r.sub(0.5).mul(2 * (d.bedding.warp ?? 2)).add(g.noise(45).r.sub(0.5).mul(0.5 * (d.bedding.warp ?? 2))) : float(0);
        const yb = wp.y.add(warp).add(wp.x.mul(0.011)).add(wp.z.mul(0.006)).toVar();
        // the set on the face: a whole number of repeats round the border, so no corner shows a join
        const fit = perimeter / Math.max(1, Math.round(perimeter / d.tile)) / d.tile;
        const m = vec2(run.div(fit), yb);
        const near = (d.close ? float(1).sub(smoothstep((d.close / 2048) * CLOSE_TEXELS[0], (d.close / 2048) * CLOSE_TEXELS[1], foot)) : float(0)).toVar();
        const s = sampleSet(bedrock, m, dFdx(m), dFdy(m), tangent, vec3(0, 1, 0), near, foot, lean, 0);
        const colour = s.detail.toVar();
        push.assign(s.push);
        rough.assign(s.rough);
        occ.assign(s.occ);
        if (d.bedding) {
          const beds = bedding(d.bedding, { yb, at: wp, tangent, below: under, height: null, n: g.noise, tint: lin(d.tint) });
          colour.mulAssign(beds.tone);
          colour.mulAssign(float(1).sub(beds.groove.mul(0.55)));
          push.addAssign(beds.push);
          occ.mulAssign(float(1).sub(beds.groove.mul(0.5)));
        }
        albedo.assign(colour.mul(tintOf(d, g)));
      }
      // darker with depth: from the datum down to the base
      const deep = smoothstep(0, Math.max(1, -ctx.slab.baseY), wp.y.negate());
      albedo.mulAssign(mix(float(1), float(spec.depthShade ?? 0.5), deep));

      // the rinds: whatever lies on top here shows as a band under the surface, its lower edge uneven
      const grain = g.noise(2.5).a.mul(0.22).add(0.89);
      const cover = float(1).toVar(); // how much of the surface is still unclaimed by the layers above
      for (let index = loaded.length - 1; index >= 0; index--) {
        const d = loaded[index].def;
        const w = index === 0 ? float(1) : weight(d, g);
        const here = w.mul(cover).toVar();
        cover.mulAssign(float(1).sub(w));
        if (!d.rind || d.bedrock) continue;
        const depth = d.rind.depth;
        const uneven = g.noise(11).b.mul(0.9).add(0.55);
        const edge = max(fwidth(under).mul(1.2), float(depth * 0.06));
        const band = float(1).sub(smoothstep(float(depth).mul(uneven), float(depth).mul(uneven).add(edge), under));
        const tint = d.rind.tint ? lin(d.rind.tint) : tintOf(d, g).mul(0.82);
        const k = here.mul(band);
        albedo.assign(mix(albedo, tint.mul(grain), k));
        push.mulAssign(float(1).sub(k.mul(0.85)));
        rough.assign(mix(rough, float(d.roughness ?? 0.92), k));
        occ.assign(mix(occ, float(1), k));
      }

      fNormal.assign(toView(bend(nFace, push)));
      fRough.assign(rough.clamp(0.04, 1));
      fOcc.assign(occ);
      fDirect.assign(spec.direct ? vec3(spec.direct(g)) : vec3(1));
      return albedo;
    });

    const faces = new MeshStandardNodeMaterial({ metalness: 0 });
    faces.name = `island cut faces${lean ? ' (lean)' : ''}`;
    faces.colorNode = faceColour();
    faces.normalNode = fNormal;
    faces.roughnessNode = fRough;
    faces.aoNode = fOcc;
    if (spec.direct) (faces as unknown as { receivedShadowNode: unknown }).receivedShadowNode = (shadow: N) => shadow.mul(fDirect);
    return { ground, faces };
  };

  // Two classes: full (tiers 0 and 1) and lean (2 and up). The materials handed out (`material`, `faces`) are the
  // mount's tier's; the other class is a second pair, cloned from the handed-out one when the island's compile first
  // runs (by then the patches and the slab have put their vertex stages on it) with its own colour, normal,
  // roughness, occlusion and received-shadow nodes, and made unseen in the compile's frame by twins of the meshes
  // that wear the handed-out pair (ctx.forCompile: the same geometry, so the same pipelines). A step of class then
  // swaps the meshes' material and builds nothing: on October 10 the rebuild in place took one frame of 100 to 117
  // ms of script and made two pipelines (Australia, forced steps 1 to 2 and 2 to 1). ?groundlean=build (lab): as
  // before, the nodes swapped in place and made again at the step.
  const leanAt = (tier: number): boolean => tier >= 2;
  const rebuildInPlace = typeof location !== 'undefined' && new URLSearchParams(location.search).get('groundlean') === 'build';
  const mountLean = leanAt(ctx.governor.tier);
  let lean = mountLean;
  const first = build(lean);
  const material = first.ground;
  const faces = first.faces;
  const applyAniso = (tier: number): void => setAnisotropy(tier === 0 ? Math.min(ANISO, maxAniso) : tier === 1 ? Math.min(4, maxAniso) : 1);
  applyAniso(ctx.governor.tier);
  type Pair = { ground: MeshStandardNodeMaterial; faces: MeshStandardNodeMaterial };
  const handed: Pair = { ground: material, faces };
  let other: Pair | null = null;
  /** the class's nodes onto `to` (from a fresh build, which is disposed after) */
  const takeNodes = (to: MeshStandardNodeMaterial, from: MeshStandardNodeMaterial): void => {
    to.colorNode = from.colorNode;
    to.normalNode = from.normalNode;
    to.roughnessNode = from.roughnessNode;
    to.aoNode = from.aoNode;
    (to as unknown as { receivedShadowNode: unknown }).receivedShadowNode = (from as unknown as { receivedShadowNode: unknown }).receivedShadowNode;
    to.name = from.name;
    to.needsUpdate = true;
    from.dispose();
  };
  const otherPair = (): Pair => {
    if (other) return other;
    const next = build(!mountLean);
    const g = handed.ground.clone() as MeshStandardNodeMaterial;
    const f = handed.faces.clone() as MeshStandardNodeMaterial;
    takeNodes(g, next.ground);
    takeNodes(f, next.faces);
    other = { ground: g, faces: f };
    return other;
  };
  /** every mesh wearing pair `from` made to wear `to` (the ground's patches, the slab's skirt and body) */
  const wearing = (from: Pair, to: Pair): void => {
    ctx.scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      if (m.material === from.ground) m.material = to.ground;
      else if (m.material === from.faces) m.material = to.faces;
    });
  };
  const pairOf = (isLean: boolean): Pair => (isLean === mountLean ? handed : otherPair());
  if (!rebuildInPlace)
    ctx.forCompile(() => {
      // twins wearing the class not in force, drawn in the compile's unseen frame
      const shown = pairOf(lean);
      const unseen = pairOf(!lean);
      const twins: Mesh[] = [];
      ctx.scene.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh || !m.visible) return;
        const to = m.material === shown.ground ? unseen.ground : m.material === shown.faces ? unseen.faces : null;
        if (!to) return;
        const t = new Mesh(m.geometry, to);
        t.name = `${m.name || 'ground'} (compile twin)`;
        t.matrixAutoUpdate = false;
        t.matrix.copy(m.matrixWorld);
        t.matrixWorld.copy(m.matrixWorld);
        t.frustumCulled = false;
        t.renderOrder = m.renderOrder;
        t.layers.mask = m.layers.mask;
        t.castShadow = m.castShadow;
        t.receiveShadow = m.receiveShadow;
        twins.push(t);
      });
      for (const t of twins) ctx.scene.add(t);
      return () => {
        for (const t of twins) ctx.scene.remove(t);
      };
    });

  // The anisotropy is the mount's tier's and stays: three takes a sampler's new anisotropy only with the texture's
  // new version, which uploads every map again and makes its mips (on October 8 with <img> maps that was 470 to
  // 580 ms of Australia's frame at each step of the governor, the freeze on a fast zoom; 20 to 70 ms decoded).
  const setTier = (tier: number): boolean => {
    if (leanAt(tier) === lean) return false;
    if (rebuildInPlace) {
      lean = leanAt(tier);
      const next = build(lean);
      takeNodes(material, next.ground);
      takeNodes(faces, next.faces);
      return true;
    }
    const from = pairOf(lean);
    lean = leanAt(tier);
    wearing(from, pairOf(lean));
    return true;
  };

  const relief: ReliefHook | null = spec.relief
    ? {
        at: (p: N) => {
          const g = inputs(p, null);
          return { h: spec.relief!(g), normal: g.normal };
        },
        scale: spec.reliefScale ?? 0.1,
      }
    : null;

  return {
    material,
    faces,
    megabytes: Math.round((bytes / 1048576) * 100) / 100,
    setTier,
    relief,
    dispose: () => {
      // both pairs: whichever the meshes do not wear at the end is not reached by the scene's own disposal
      for (const m of [handed.ground, handed.faces, other?.ground, other?.faces]) m?.dispose();
      for (const t of textures) t.dispose();
      terrain.dispose();
      steepness.dispose();
      noiseTex.dispose();
    },
  };
}
