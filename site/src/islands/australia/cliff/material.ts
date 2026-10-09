// The cliff's rock: the band table from his cover, drawn per pixel over two CC0 scanned sets, lit by the sun, the
// sky and the sunlit beach in front (bounce.ts).
//
// The units, top down (bands.json's cliff and the survey's summary; heights per station, cast onto this face from
// his traced rows, face.ts's `units` and `beds`): the Hesse Clay cap in red-brown over the brink, its upper edge the
// ragged soil-slip edge; the bank of soil and heath above it; the gold upper face (yellow grainstone) bedded every
// metre or two with dark lichen-streaked partings and three darker beds (38, 35 and 33 m in his frame); the pale
// cream bed; the overhang and the gold-to-grey change; the pitted burrowed band under it; the grey clay-rich lower
// third, streaked by seeps and flowstone "shawls". The per-pixel bed coordinate maps the local units onto one
// regional table (face.ts `bedY`), so the fine beds run parallel to the measured ones and the dip between his
// columns is carried.
//
// Colour is a unit's albedo times the scanned sets' grain about their own mean (cliff_side for the beds' texture,
// worn_rock_natural_01 for the pits; Poly Haven, CC0), laid from the side by world position at two scales so no
// repeat shows, fading to that mean as the pixel's footprint grows (mipmaps, and the partings through
// filteredPulsePeriodic), so nothing crawls in orbit. Streaks are a noise drawn long down the wall.
//
// Light: the engine's sun with its shadow (the face is in its own shade at his minute), the drawn sky through the
// face's own sky share (face.ts: what the overhangs above leave of it, as the material's ao), and the sunlit beach's
// light thrown back (bounce.ts), which is what makes the shaded face gold.
import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, NoColorSpace, RGBAFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType, type Texture } from 'three/webgpu';
import { loadTexture } from '../../textures';
import { Fn, attribute, cameraPosition, cameraViewMatrix, clamp, cross, dFdx, dFdy, distance, dot, float, fwidth, max, min, mix, normalize, positionGeometry, positionWorld, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { filteredPulse, filteredPulsePeriodic } from '../../tsl-helpers';
import type { IslandContext, TslNode } from '../../types';
import { stripBounce } from './bounce';
import { REF } from './face';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const BASE = `${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/_textures`;

/** Albedos (sRGB), chosen so that under the island's light the face comes out as his cover has it (calibrated at his
 *  vantage: material.ts's head, the log). */
export const ALBEDO = {
  gold: 0xdbac7d,
  goldDeep: 0xbf9063,
  pale: 0xb89d80,
  burrowed: 0x8f7d68,
  grey: 0x968270,
  dark: 0x5e554c,
  cap: 0x6d5244,
  capTop: 0x7c5c48,
  bank: 0x7a6450,
  green: 0x5a5c3a,
  shrub: 0x2c3320,
  talus: 0x7d7262,
  seep: 0x2f2e2d,
  flow: 0xb8b2a8,
};
/** The beach and the sea in front (linear albedos for the light they throw back): def.ts's beach tint, and beyond
 *  the wet line the surf, which his cover and Sentinel-2 show white for 100 to 200 m out (the foam as he
 *  photographed it in the sun, 160,176,185, over clear water). */
export const SAND = new Color(0xd6b294);
export const SEA = new Color(0xa8b8c0);

/** His cover's marks on his wall (make_face.py's stain map; cliff.ts): dark, green, pale over the wall's s and y. */
export interface StainMap { texture: DataTexture; wall: number; s0: number; ds: number; ns: number; y0: number; dy: number; ny: number }
export interface CliffTextures { bedDiff: Texture; bedNor: Texture; pitDiff: Texture; pitNor: Texture; soil: Texture; noise: DataTexture; relief: Texture; stain?: StainMap | null }

export async function loadTextures(ctx: IslandContext): Promise<CliffTextures> {
  // decoded off the main thread, one decode per file shared by the cliff and the stacks (textures.ts)
  const load = (set: string, map: 'diff' | 'nor'): Promise<Texture> =>
    loadTexture(`${BASE}/${set}/${map}.webp`, {
      name: `australia cliff ${set}/${map}`,
      colorSpace: map === 'diff' ? SRGBColorSpace : NoColorSpace,
      anisotropy: ctx.governor.tier >= 2 ? 1 : Math.min(8, ctx.renderer.getMaxAnisotropy()),
    });
  // the close skin (round three): the stacks' scanned height of pitted limestone (stacks/material.ts, one decode
  // shared), read the same way
  const relief = loadTexture(`${BASE.replace(/_textures$/, 'australia/stacks')}/relief.webp`, {
    name: 'australia rock relief',
    colorSpace: NoColorSpace,
    anisotropy: ctx.governor.tier >= 2 ? 1 : Math.min(8, ctx.renderer.getMaxAnisotropy()),
  });
  const [bedDiff, bedNor, pitDiff, pitNor, soil, rel] = await Promise.all([
    load('cliff_side', 'diff'),
    load('cliff_side', 'nor'),
    load('worn_rock_natural_01', 'diff'),
    load('worn_rock_natural_01', 'nor'),
    load('brown_mud_leaves_01', 'diff'),
    relief,
  ]);
  const noise = noiseTexture();
  ctx.onDispose(() => [bedDiff, bedNor, pitDiff, pitNor, soil, noise, rel].forEach((t) => t.dispose()));
  return { bedDiff, bedNor, pitDiff, pitNor, soil, noise, relief: rel };
}

/** A tileable noise, 256 x 256, four channels of smoothed lattice noise (periods 8, 16, 32, 64 summed), mipmapped. */
function noiseTexture(): DataTexture {
  const n = 256;
  const data = new Uint8Array(n * n * 4);
  let seed = 20261008;
  const rand = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let ch = 0; ch < 4; ch++) {
    const sum = new Float32Array(n * n);
    let amp = 0.5;
    let total = 0;
    for (const period of [8, 16, 32, 64]) {
      const lat = Float32Array.from({ length: period * period }, rand);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const x = (i / n) * period;
          const y = (j / n) * period;
          const x0 = Math.floor(x);
          const y0 = Math.floor(y);
          const fx = x - x0;
          const fy = y - y0;
          const sx = fx * fx * (3 - 2 * fx);
          const sy = fy * fy * (3 - 2 * fy);
          const at = (a: number, b: number): number => lat[(b % period) * period + (a % period)];
          const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
          const bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
          sum[j * n + i] += (top + (bot - top) * sy) * amp;
        }
      }
      total += amp;
      amp *= 0.55;
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < n * n; k++) {
      lo = Math.min(lo, sum[k]);
      hi = Math.max(hi, sum[k]);
    }
    for (let k = 0; k < n * n; k++) data[k * 4 + ch] = Math.round((255 * (sum[k] - lo)) / (hi - lo));
    void total;
  }
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  t.name = 'australia cliff noise';
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const lin = (hex: number): N => {
  const c = new Color(hex);
  return vec3(c.r, c.g, c.b);
};

export interface CliffMaterialOptions {
  /** Scale on the light the beach throws back (the calibration against his pixels). */
  bounce: number;
  /** Scale on the sky's light (the material's ao: the drawn sky's lower half is the sea's and the sky's colour,
   *  where the face's lower half sees the beach, which `bounce` carries). */
  sky: number;
}

/**
 * The cliff's material. Vertex attributes (face.ts): position and normal with their morph targets `coarse` and
 * `coarseNormal` and the `morph` range; `cliff` (s + wall x 10000, talus share, sky share, his-frame weight);
 * `units` (the grey change, the pale bed's top, the brink, the cap's top); `beds` (the three dark beds, the
 * photographed marks); `bounce` (height over the beach, where its sunlit part begins and ends, the beach's height).
 */
export function cliffMaterial(ctx: IslandContext, tex: CliffTextures, o: CliffMaterialOptions): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'australia cliff';
  const lean = ctx.governor.tier >= 2;

  // ---- the morph (vertex): each vertex slides to the next level's place as its distance nears its range's end
  const P: N = positionGeometry;
  const range: N = attribute('morph', 'vec2');
  const k: N = smoothstep(range.x, range.y, distance(cameraPosition, P));
  m.positionNode = mix(P, attribute('coarse', 'vec3'), k);
  const nGeo: N = normalize(mix(attribute('normal', 'vec3'), attribute('coarseNormal', 'vec3'), k)).toVarying('vCliffN');

  const A: N = attribute('cliff', 'vec4');
  const U4: N = attribute('units', 'vec4');
  const B4: N = attribute('beds', 'vec3');
  const MK: N = attribute('marks', 'vec4');
  const BO: N = attribute('bounce', 'vec3');
  const SEAW: N = attribute('sea', 'vec2');
  const LUMA = vec3(0.2126, 0.7152, 0.0722);

  const wp: N = positionWorld;
  const nW: N = normalize(nGeo);
  // triplanar weights and the three planes' coordinates in metres (walls: along and up; top: x and z)
  const bx: N = max(nW.x.abs().pow(4).sub(0.02), 0);
  const by: N = max(nW.y.abs().pow(4).sub(0.02), 0);
  const bz: N = max(nW.z.abs().pow(4).sub(0.02), 0);
  const bsum: N = bx.add(by).add(bz).max(1e-4);
  const wx: N = bx.div(bsum).toVar();
  const wy: N = by.div(bsum).toVar();
  const wz: N = bz.div(bsum).toVar();
  const mx: N = vec2(wp.z, wp.y);
  const mz: N = vec2(wp.x, wp.y);
  const my: N = vec2(wp.x, wp.z);
  const low = (t: Texture): number => Math.max(0, Math.log2(((t.image as { width?: number } | null)?.width ?? 2048) / 8));
  /** A set's grain about its own mean at one scale (metres a repeat), as a colour ratio. */
  const grain = (t: Texture, mm: N, scale: number, off: [number, number], contrast: number): N => {
    const p: N = mm.div(scale).add(vec2(...off));
    const sharp: N = texture(t, p).rgb;
    const blur: N = texture(t, p).level(float(low(t))).rgb;
    const g: N = dot(sharp, LUMA).div(max(dot(blur, LUMA), float(0.012)));
    return mix(vec3(g), sharp.div(max(blur, vec3(0.012))), 0.2).clamp(0.35, 2.2).pow(contrast);
  };
  // the rock's grain from the side only (the walls; a ledge's top takes the nearer wall's), the soil's from above
  const wxz: N = wx.add(wz).max(1e-4);
  const side = (f: (mm: N) => N): N => f(mx).mul(wx.div(wxz)).add(f(mz).mul(wz.div(wxz)));

  /** The noise texture read so that its features are about sizeS metres along and sizeY metres up. */
  const nS = (sizeS: number, sizeY: number, ss: N, yy: N): N => texture(tex.noise, vec2(ss.div(sizeS * 8), yy.div(sizeY * 8)));
  const nX = (size: number, xz: N): N => texture(tex.noise, xz.div(size * 8));

  // ---- the close skin: the scanned height (relief.webp, 1.36 m of pitted limestone) from the side at two scales
  // that never line up (stretched along the beds as the stacks have it), and its own mean five mips blurrier: their
  // difference is the cavity (pits dark, lips a little light), which goes to 0 as the pixel's footprint grows, so far
  // off the face keeps its colour and nothing crawls; the height bends the normal (normal() below)
  const rAt = (mm: N, sx: number, sy: number, off: [number, number], bias: number): N => {
    const tt = texture(tex.relief, vec2(mm.x.div(sx), mm.y.div(sy)).add(vec2(...off)));
    return (bias ? tt.bias(float(bias)) : tt).r;
  };
  const rWall = (mm: N, bias: number): N => rAt(mm, 3.0, 2.0, [0.23, 0.61], bias).mul(0.6).add(rAt(mm, 7.1, 5.3, [0.67, 0.13], bias).mul(0.4));
  const rh: N = side((mm) => rWall(mm, 0));
  const rlow: N = side((mm) => rWall(mm, 5));
  // deepest in the burrowed band under the change, least on the cap and the bank, none on the talus
  const kGrey: N = U4.x;
  const burrow: N = smoothstep(kGrey.sub(6), kGrey.sub(4.5), wp.y).mul(float(1).sub(smoothstep(kGrey.sub(0.5), kGrey, wp.y)));
  const reliefK: N = burrow.mul(0.7).add(0.45).mul(float(1).sub(A.y)).mul(float(1).sub(smoothstep(U4.z.sub(0.1), U4.z.add(0.1), wp.y).mul(0.6)));

  const colour = Fn(() => {
    // the wall's own coordinate along it, and the regional bed height (the local units mapped onto one table)
    const sAlong: N = A.x.sub(A.x.div(10000).floor().mul(10000)).toVar();
    const y: N = wp.y;
    const kG: N = U4.x;
    const kP: N = max(U4.y, kG.add(0.5));
    const kC: N = max(B4.z, kP.add(1));
    const kB: N = max(B4.y, kC.add(0.5));
    const kA: N = max(B4.x, kB.add(0.5));
    const seg = (a: N, b: N, ra: number, rb: number): N => clamp(y.sub(a).div(b.sub(a)), 0, 1).mul(rb - ra);
    const yb0: N = float(REF.grey).add(min(y.sub(kG), 0)).add(seg(kG, kP, REF.grey, REF.pale)).add(seg(kP, kC, REF.pale, REF.c))
      .add(seg(kC, kB, REF.c, REF.b)).add(seg(kB, kA, REF.b, REF.a)).add(max(y.sub(kA), 0));
    const brink: N = U4.z;
    const capTop: N = U4.w;
    // weathering along the wall: patches tens of metres long, smaller ones, and the beds' own wander. Each field is
    // the noise read at two scales whose ratio is not a fraction, so its repeat is never seen
    const n2 = (sizeS: number, sizeY: number, ss: N, yy: N): N => nS(sizeS, sizeY, ss, yy).mul(0.6).add(nS(sizeS * 0.382, sizeY * 0.447, ss.add(71.3), yy.add(13.1)).mul(0.4));
    const big: N = n2(34, 18, sAlong, yb0).toVar();
    const mid: N = n2(7, 3.5, sAlong, yb0).toVar();
    const yb: N = yb0.add(mid.r.sub(0.5).mul(0.6)).add(big.b.sub(0.5).mul(0.8)).toVar();

    // ---- the units: the grey lower third, the burrowed band, the pale bed, the gold face
    const gold: N = mix(lin(ALBEDO.goldDeep), lin(ALBEDO.gold), smoothstep(0.25, 0.75, big.r).mul(0.85).add(mid.g.mul(0.15))).toVar();
    const lower: N = mix(lin(ALBEDO.grey), lin(ALBEDO.burrowed), smoothstep(REF.grey - 6.5, REF.grey - 4, yb).mul(0.75)).toVar();
    // over the change: the pale cream bed (its lower part, his lightest band), a greyer gold over it, the notch's
    // dark line at the base of the gold face
    const face: N = mix(lower, lin(ALBEDO.pale), smoothstep(REF.grey - 0.2, REF.grey + 0.2, yb)).toVar();
    face.assign(mix(face, mix(gold, lin(ALBEDO.grey), 0.35), smoothstep(REF.grey + 1.1, REF.grey + 1.6, yb)));
    face.assign(mix(face, gold, smoothstep(REF.pale - 0.1, REF.pale + 0.5, yb)));
    face.mulAssign(float(1).sub(filteredPulse(REF.pale - 0.55, REF.pale - 0.15, yb).mul(0.45)));
    // big weathering: whole stretches a little lighter or greyer
    face.mulAssign(mix(vec3(0.84, 0.86, 0.9), vec3(1.1, 1.06, 1.0), smoothstep(0.3, 0.7, big.a)));
    // the three dark beds he photographed (the upper pair close together), coming and going along the wall
    const darkBed = (at: number, thick: number): N => filteredPulse(at - thick / 2, at + thick / 2, yb);
    const darks: N = darkBed(REF.a, 0.5).add(darkBed(REF.b, 0.3)).add(darkBed(REF.b + 0.75, 0.25)).add(darkBed(REF.c, 0.45)).clamp(0, 1);
    face.assign(mix(face, lin(ALBEDO.dark), darks.mul(smoothstep(0.25, 0.7, mid.b).mul(0.3).add(0.2))));
    // the fine beds: each its own tone (beds of 0.6 to 2 m: two sets of different thickness laid over each other);
    // a few partings, soft
    const v: N = yb.div(1.07).add(4096);
    const v2: N = yb.div(0.61).add(4096.3);
    const tone: N = texture(tex.noise, vec2(v.floor().mul(0.137), sAlong.div(310))).b.mul(0.2).add(0.9);
    const tone2: N = texture(tex.noise, vec2(v2.floor().mul(0.211), sAlong.div(190))).g.mul(0.1).add(0.95);
    face.mulAssign(mix(float(1), tone, float(1).sub(smoothstep(0.25, 0.5, fwidth(v)))));
    face.mulAssign(mix(float(1), tone2, float(1).sub(smoothstep(0.25, 0.5, fwidth(v2)))));
    const p1: N = filteredPulsePeriodic(0.0, 0.05, v.add(0.025), 1).mul(smoothstep(0.5, 0.7, n2(11, 1.1, sAlong, yb).g));
    face.mulAssign(float(1).sub(p1.mul(0.18)));
    // streaks down the wall: dark stains of every width, long under the brink and in the lower third
    const st1: N = n2(4.2, 30, sAlong, yb).a;
    const st2: N = n2(9.5, 45, sAlong.add(17), yb).r;
    const streak: N = max(smoothstep(0.6, 0.86, st1), smoothstep(0.6, 0.84, st2).mul(0.85));
    const under: N = float(1).sub(smoothstep(0, 14, brink.sub(y))).mul(0.5).add(float(1).sub(smoothstep(REF.grey - 6, REF.grey + 2, yb)).mul(0.5)).add(0.25);
    face.mulAssign(float(1).sub(streak.mul(under).mul(smoothstep(0.35, 0.65, big.g).mul(0.22).add(0.14))));
    // and pale ones (salt and flowstone) in the lower third
    const pale: N = smoothstep(0.66, 0.86, n2(5.5, 12, sAlong.add(53), yb).g).mul(float(1).sub(smoothstep(REF.grey - 3, REF.grey + 1, yb)));
    face.assign(mix(face, lin(ALBEDO.flow), pale.mul(0.1)));
    // ---- the photographed marks: the seep's stain spreading from its recess and running down, the flowstone
    // shawls, green on the ledges
    const lobes: N = n2(3.6, 5, sAlong, yb).r.mul(0.45).add(n2(1.3, 1.7, sAlong.add(9), yb).g.mul(0.35)).add(n2(0.5, 0.6, sAlong.add(3), yb).b.mul(0.2));
    const drip: N = smoothstep(0.4, 0.75, n2(2.4, 14, sAlong, yb).g);
    // the stain: dark where the mark is strong, its edge broken into lobes, runs of it carried down by the drips
    // (round three) the stain is streaks: dark lines a metre or less across running down from the recess and the
    // beds over it, many and broken, with a dark head only where the mark is strongest, holed by the lobes
    const lines1: N = smoothstep(0.5, 0.7, n2(1.1, 16, sAlong, yb).g);
    const lines2: N = smoothstep(0.55, 0.75, n2(0.45, 7, sAlong.add(31), yb).r);
    const lines: N = max(lines1, lines2.mul(0.8));
    // In his frame the marks are his own (make_face.py's stain map from the cover: dark, green, pale), the edges
    // broken by the lines so that close to they are runs and drips, not a soft blot
    const SM = tex.stain;
    const stn: N = SM
      ? texture(SM.texture, vec2(sAlong.sub(SM.s0 - SM.ds / 2).div(SM.ns * SM.ds), y.sub(SM.y0 - SM.dy / 2).div(SM.ny * SM.dy))).rgb
          .mul(step(float(SM.wall * 10000 - 0.5), A.x).mul(step(A.x, float(SM.wall * 10000 + 9999))))
      : vec3(0);
    // the stain's edge broken at a few decimetres and finer (the noise fades to its mean with the footprint, so far
    // off the edge is the map's own and near to it is ragged, never the map's half-metre steps)
    const fine: N = nS(0.35, 0.5, sAlong.add(5.1), yb).g.mul(0.6).add(nS(0.12, 0.16, sAlong.add(2.3), yb).b.mul(0.4));
    const seep: N = smoothstep(0.3, 0.6, stn.r.add(lines.sub(0.5).mul(0.3)).add(lobes.sub(0.5).mul(0.15)).add(fine.sub(0.5).mul(0.5)));
    const seepCol: N = mix(lin(ALBEDO.seep), lin(0x2a3324), smoothstep(0.1, 0.5, stn.g).mul(0.7));
    face.assign(mix(face, seepCol, seep.mul(mix(float(0.75), float(0.92), drip))));
    // the flowstone shawl and the pale scars: a pale grey film, ribbed down the wall
    const ribs: N = smoothstep(0.35, 0.75, n2(0.6, 6, sAlong.add(11), yb).g);
    face.assign(mix(face, lin(ALBEDO.flow), smoothstep(0.25, 0.6, stn.b.add(fine.sub(0.5).mul(0.4))).mul(ribs.mul(0.35).add(0.35))));
    // moss on the wet rock
    face.assign(mix(face, lin(ALBEDO.green), smoothstep(0.25, 0.6, stn.g.add(lobes.sub(0.5).mul(0.3)).add(fine.sub(0.5).mul(0.5))).mul(0.75)));
    face.assign(mix(face, lin(ALBEDO.green), smoothstep(0.7, 0.85, MK.z.mul(0.5).add(n2(1.4, 0.8, sAlong, yb).b.mul(0.7))).mul(0.5)));
    // the alcove's back: deep shade the bake's wall leaves too little room to make (his 44,38,35)
    face.mulAssign(mix(float(1), float(0.55), MK.w));
    // seeps of our own beyond his frame, in the lower half (modelled)
    const ownSeep: N = smoothstep(0.64, 0.8, n2(19, 60, sAlong, float(0)).a).mul(float(1).sub(A.w)).mul(float(1).sub(smoothstep(REF.grey - 2, REF.grey + 9, yb)));
    face.assign(mix(face, lin(ALBEDO.seep), ownSeep.mul(max(lines, smoothstep(0.55, 0.7, lobes))).mul(0.7)));

    // ---- the cap: red-brown clay over the brink; its upper edge ragged (the soil-slip edge)
    const rag: N = big.g.sub(0.5).mul(1.6).add(mid.r.sub(0.5).mul(0.8));
    const brinkLine: N = brink.add(mid.a.sub(0.5).mul(0.3));
    const inCap: N = smoothstep(brinkLine.sub(0.05), brinkLine.add(0.05), y);
    const capCol: N = mix(lin(ALBEDO.cap), lin(ALBEDO.capTop), smoothstep(brink, capTop, y).mul(0.5).add(mid.g.mul(0.35)));
    const aboveCap: N = smoothstep(capTop.add(rag).sub(0.3), capTop.add(rag).add(0.3), y);
    // ---- the bank: heath over brown soil, bare where the soil has slipped
    const heathy: N = smoothstep(0.38, 0.6, nX(2.2, wp.xz).r.mul(0.65).add(nX(0.7, wp.xz.add(7.1)).g.mul(0.35)));
    const bankCol: N = mix(lin(ALBEDO.bank), lin(ALBEDO.green), heathy.mul(0.85));
    const top: N = mix(capCol, bankCol, aboveCap);
    const albedo: N = mix(face, top, inCap).toVar();
    // ---- the talus: soil and rubble under the slump's shrubs, dark green where it is grown over
    const talus: N = A.y;
    const grown: N = smoothstep(0.25, 0.55, nX(1.8, wp.xz).b.mul(0.6).add(nX(0.6, wp.xz.add(3.3)).g.mul(0.4)));
    const rubble: N = mix(lin(ALBEDO.talus), lin(ALBEDO.shrub), grown.mul(0.9).add(0.05));
    albedo.assign(mix(albedo, rubble, talus));

    // ---- the scanned grain
    const isRock: N = float(1).sub(talus).mul(float(1).sub(inCap.mul(aboveCap)));
    const bed = (mm: N): N => grain(tex.bedDiff, mm, 4.7, [0.13, 0.37], 0.38).mul(grain(tex.bedDiff, mm, 13, [0.61, 0.07], 0.22));
    const pitBand: N = smoothstep(REF.grey - 6, REF.grey - 4.5, yb).mul(float(1).sub(smoothstep(REF.grey - 0.5, REF.grey, yb)));
    const pc: N = pitBand.mul(0.7).add(0.3);
    const pit = (mm: N): N => grain(tex.pitDiff, mm, 1.6, [0.29, 0.71], pc).mul(grain(tex.pitDiff, mm, 5.1, [0.83, 0.19], pc.mul(0.6)));
    const rockGrain: N = side((mm) => bed(mm).mul(pit(mm)));
    const soilGrain: N = grain(tex.soil, my, 3.1, [0.4, 0.2], 0.8);
    albedo.mulAssign(mix(soilGrain, rockGrain, isRock));
    albedo.mulAssign(clamp(float(1).add(rh.sub(rlow).mul(reliefK).mul(2.4)), 0.3, 1.25));
    return albedo;
  });
  const albedo: N = colour().toVar();
  m.colorNode = albedo;

  // ---- normals: the face's own, the sets' relief, the partings as grooves
  const normal = Fn(() => {
    const bump = (t: Texture, mm: N, scale: number, off: [number, number], Uv: N, Vv: N, kk: number): N => {
      const s: N = texture(t, mm.div(scale).add(vec2(...off))).rg.mul(2).sub(1);
      return Uv.mul(s.x).add(Vv.mul(s.y)).mul(kk);
    };
    const push: N = vec3(0).toVar();
    push.addAssign(bump(tex.bedNor, mx, 4.7, [0.13, 0.37], vec3(0, 0, 1), vec3(0, 1, 0), 0.75).mul(wx));
    push.addAssign(bump(tex.bedNor, mz, 4.7, [0.13, 0.37], vec3(1, 0, 0), vec3(0, 1, 0), 0.75).mul(wz));
    if (!lean) {
      push.addAssign(bump(tex.pitNor, mx, 1.6, [0.29, 0.71], vec3(0, 0, 1), vec3(0, 1, 0), 0.9).mul(wx));
      push.addAssign(bump(tex.pitNor, mz, 1.6, [0.29, 0.71], vec3(1, 0, 0), vec3(0, 1, 0), 0.9).mul(wz));
    }
    push.addAssign(bump(tex.pitNor, my, 2.3, [0.5, 0.1], vec3(1, 0, 0), vec3(0, 0, -1), 0.6).mul(wy));
    const nb: N = normalize(nW.add(push));
    // the close skin's height (8 cm at full depth) bends the normal: the surface gradient from screen derivatives
    const hm: N = rh.mul(reliefK).mul(0.08);
    const dpx: N = dFdx(wp);
    const dpy: N = dFdy(wp);
    const r1: N = cross(dpy, nb);
    const r2: N = cross(nb, dpx);
    const det: N = dot(dpx, r1);
    const grad: N = r1.mul(dFdx(hm)).add(r2.mul(dFdy(hm))).mul(det.sign());
    return (cameraViewMatrix as N).transformDirection(normalize(nb.mul(det.abs().max(1e-12)).sub(grad)));
  });
  m.normalNode = normal();
  m.roughnessNode = float(0.95);
  // the sky the face sees past the overhangs above it
  m.aoNode = clamp(A.z, 0.3, 1).mul(o.sky);
  // the sunlit beach and sea in front, thrown back
  const back: N = stripBounce(ctx, {
    normal: nW,
    seaward: SEAW,
    height: BO.x,
    near: BO.y,
    far: BO.z,
    ground: SAND,
    sea: SEA,
  });
  m.emissiveNode = albedo.mul(back).mul(o.bounce).mul(float(1).sub(MK.w.mul(0.8)));
  // lab: ?cliffdebug=marks shows the photographed marks (seep red, flowstone green, alcove blue), unlit
  if (ctx.query.get('cliffdebug') === 'marks') {
    m.colorNode = vec3(0);
    m.emissiveNode = vec3(MK.x, MK.y, MK.w).add(vec3(0.05));
  }
  return m;
}
