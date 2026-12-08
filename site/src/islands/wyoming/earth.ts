// Wyoming island: the open ground near the camera. Made here, in the fragment stage, from nothing but the
// ground's real (east, north, up) and the breakup tile ground.ts makes at load: no photograph is in it.
//
// THREE BANDS, by how much ground a device pixel covers (`f`, metres; a grazing view counts as a quarter of its
// long side, as an anisotropic lookup does):
//   under 2 cm     the earth itself: pale silt with its grain, grit and stones (each a dome with a lit and a shaded
//                  side and a contact shadow), dry grass litter (straws), faint hoof-worn trails. The sage stands
//                  on this as geometry (sage/), and draws its own shade.
//   2 to 25 cm     the same earth, and on it the sage as paint: crowns and their shade drawn where the sage module
//                  has stopped (it draws shrubs down to 40 device px per metre; the paint comes in between 50 and
//                  40, as its plants shrink away). The painted stand is not the module's plants: the two dissolve.
//   beyond 60 cm   gone: ground.ts's far material, which holds the flat's colour as his photographs have it.
// Every layer leaves by its own size against `f` (a stone under a pixel is its mean colour), so nothing shimmers.
//
// The trails here are DRAWN, not surveyed: waving lines of a fixed bearing, broken along their length. With a
// GROUND MAP (groundMap: a cut whose cover is mapped, as the creek's flat) they are not: the map's trail is the only
// bare ground, hoof-churned dust; everywhere else the earth is under dry bunchgrass in his flat's gold-green (sward:
// its mean where a tuft is under a pixel, tufts and their shade where it is not, blades where a blade is), with
// forbs and the odd thistle in it; and the painted crowns are the placement's own (sage/place.ts), not a lattice.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, UnsignedByteType, type Texture } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { sampler, type FieldRasters, type Placement } from './sage';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { abs, clamp, cos, dFdx, dFdy, dot, float, floor, fract, length, max, min, mix, sin, smoothstep, sqrt, step, texture, vec2, vec3 } = TSL as any;
type N = any;

/**
 * Linear albedo. His dust in the cover photograph is about sRGB (147, 136, 129) in sun; the earth is set so that
 * a level sunlit patch of it comes out there through the island's light and tone curve (checked in the render).
 */
export const EARTH = {
  dust: [0.23, 0.182, 0.168],
  stained: [0.135, 0.115, 0.098], // under and between crowns: leaf litter worked into the silt; by eye
  stoneGrey: [0.31, 0.29, 0.26],
  stoneTan: [0.27, 0.225, 0.175],
  stoneDark: [0.105, 0.1, 0.098],
  straw: [0.37, 0.31, 0.19], // riders (wyoming-20250809-003): dry grass, sRGB 170, 144, 109, a little paler as single stems
  twig: [0.085, 0.072, 0.06],
  // the sage module's own plants as the island lights them, read back from the render at the rays pose (a patch of
  // crowns just inside its reach: mean linear 0.24, 0.24, 0.14 with its rabbitbrush in flower), so the paint takes over in their tone
  crown: [0.215, 0.228, 0.175],
  crownRabbit: [0.3, 0.29, 0.1],
  // the hill's dry grass: his crest in the cover photograph is about sRGB (198, 176, 145) in the sun
  gold: [0.43, 0.335, 0.21],
  // the flat's bunchgrass between the crowns: wyoming-20250811-023 in sun mean (126, 116, 90), its greener patches
  // (86, 85, 57); wyoming-20250811-011's straw (98 to 107, 93, 64). Albedo of the sward as a whole (its own shade in it)
  sward: [0.25, 0.2, 0.115],
  swardGreen: [0.16, 0.158, 0.075],
  thatch: [0.17, 0.142, 0.096],
  // forbs in flower (pale lilac and white asters, yarrow) and thistle heads (Cirsium, purple) in 011
  forb: [0.42, 0.38, 0.44],
  thistle: [0.2, 0.06, 0.2],
  // the trail's churned dust: 023 [500,480,100,80] mean (123, 114, 108) in shade and sun together
  churned: [0.17, 0.15, 0.135],
} as const;

/**
 * The ground's map for a cut whose cover is mapped: one RGBA sheet at `cell` metres, R the hoof-worn trail, G the dry
 * grass, B the crowns of the placement (each a disc of its own crown), A the share of those that are rabbitbrush.
 * geo: [east0, north0, 1 / width in metres, 1 / height in metres] (u east, v north).
 */
export interface GroundMap { tex: Texture; geo: [number, number, number, number] }
export function groundMap(f: Partial<FieldRasters>, placement: Placement | null, rect: [number, number, number, number], cell = 0.5): GroundMap {
  const [e0, n0, e1, n1] = rect;
  const W = Math.ceil((e1 - e0) / cell), H = Math.ceil((n1 - n0) / cell);
  const d = new Uint8Array(W * H * 4);
  const trail = sampler(f.trail as never), grass = sampler(f.grass as never, 0.5);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const e = e0 + (i + 0.5) * cell, n = n0 + (j + 0.5) * cell, k = (j * W + i) * 4;
    d[k] = Math.round(255 * Math.min(1, trail(e, n)));
    d[k + 1] = Math.round(255 * Math.min(1, grass(e, n)));
  }
  if (placement) {
    const P = placement, crown = new Float32Array(W * H), rabbit = new Float32Array(W * H);
    for (let q = 0; q < P.count; q++) {
      if (P.kind[q] === 3) continue; // grass: the sward is the paint's own
      const r = P.radius[q] * 0.92, ce = (P.east[q] - e0) / cell, cn = (P.north[q] - n0) / cell, rc = r / cell;
      for (let j = Math.max(0, Math.floor(cn - rc - 1)); j <= Math.min(H - 1, Math.ceil(cn + rc + 1)); j++)
        for (let i = Math.max(0, Math.floor(ce - rc - 1)); i <= Math.min(W - 1, Math.ceil(ce + rc + 1)); i++) {
          const t = Math.max(0, Math.min(1, rc + 0.5 - Math.hypot(i + 0.5 - ce, j + 0.5 - cn)));
          const at = j * W + i;
          if (t > crown[at]) { crown[at] = t; rabbit[at] = P.kind[q] === 4 ? 1 : 0; }
        }
    }
    for (let at = 0; at < W * H; at++) { d[at * 4 + 2] = Math.round(255 * crown[at]); d[at * 4 + 3] = Math.round(255 * rabbit[at]); }
  }
  const tex = new DataTexture(d, W, H, RGBAFormat, UnsignedByteType);
  tex.colorSpace = NoColorSpace; tex.flipY = false; tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter; tex.magFilter = LinearFilter; tex.anisotropy = 4;
  tex.needsUpdate = true;
  return { tex, geo: [e0, n0, 1 / (W * cell), 1 / (H * cell)] };
}

export interface NearUniforms {
  camReal: N;
  camFwd: N;
  pxPerRad: N;
  sun: N;
  /** 1 when the sage module is mounted (the paint then stands back where its plants are). */
  sageOn: N;
  /** How closed the stand is: 1 the closed flat (look a), about 0.55 the open brush (look b). */
  stand: N;
  nearOn: N;
  /** Where the module's plants stand at all (east, north, radius), and the size on screen under which it draws no shrub. */
  zone: N;
  sageCut: N;
}

const c3 = (c: readonly number[]): N => vec3(c[0], c[1], c[2]);

/** Two numbers 0..1 for a cell (Hoskins' hash without sine; the cell index is wrapped at 1024, so its inputs stay small). */
const hash = (cell: N, ox: number, oy: number): N => {
  const p = cell.sub(floor(cell.div(1024)).mul(1024)).add(vec2(ox, oy));
  const p3 = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const q = p3.add(dot(p3, vec3(p3.y, p3.z, p3.x).add(33.33)));
  return fract(vec2(q.x.add(q.y), q.x.add(q.z)).mul(vec2(q.z, q.y)));
};

export interface Near {
  albedo: N;
  /** Added to the ground's slope (d up / d east, d up / d north). */
  slope: N;
  /** 1 where the near material stands whole, 0 where the far material does. */
  weight: N;
}

/**
 * `P`: the fragment's real (east, north, up). `grow`: 0..1, how much of the full stand of sage grows here (cover,
 * slope, forest edge: ground.ts). `grass`: 0..1, the hill's grass country (dry gold grass, the sage scattered at
 * about a third of its stand). Returns the near albedo, its slope and its weight against the far material.
 * `parts`: a ground whose camera never comes near enough for them, or whose plants always stand as geometry, leaves
 * layers out of the graph altogether (the flat cut's orbit: flat.ts): `litter: false` the straws and the finest
 * stones, `crowns: false` the sage as paint.
 */
export function nearEarth(P: N, noise: Texture, U: NearUniforms, grow: N, grass: N = float(0), parts: { crowns?: boolean; litter?: boolean; map?: GroundMap; foot?: N } = {}): Near {
  const p = P.xy;
  const M = parts.map;
  const mapped = M ? texture(M.tex, vec2(p.x.sub(M.geo[0]).mul(M.geo[2]), p.y.sub(M.geo[1]).mul(M.geo[3]))) : null;
  // `foot`: the caller's own footprint (creek.ts THE FOOTPRINT: from the sight line and the smoothed slope, so it does
  // not jump from one facet of the survey's ground to the next as the screen's derivatives do)
  const a = parts.foot ? null : length(dFdx(P));
  const b = parts.foot ? null : length(dFdy(P));
  const f = parts.foot ?? max(max(a, b).mul(0.25), min(a, b));
  /** 1 while a thing `size` metres across is well over a pixel, 0 once it is under one. */
  const seen = (size: number): N => float(1).sub(smoothstep(size * 0.45, size * 1.4, f));
  const sunXY = U.sun.xy.div(max(U.sun.z, 0.2));

  // ---- the silt: grain (3 mm to 5 cm, the tile's own octaves less their mean), clods, patches
  const uv0 = p.div(0.43);
  const g0 = texture(noise, uv0);
  const grain = g0.r.sub(texture(noise, uv0).bias(3).r);
  const g1 = texture(noise, p.div(2.9).add(vec2(0.31, 0.77)));
  const g2 = texture(noise, vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6))).div(23).add(vec2(0.67, 0.21)));
  const stain = smoothstep(0.38, 0.68, g2.g.add(g1.g.sub(0.5).mul(0.35)));
  let albedo: N = mix(c3(EARTH.dust), c3(EARTH.stained), stain.mul(0.45));
  albedo = albedo.mul(float(1).add(grain.mul(2.6).mul(seen(0.006))).add(g1.r.sub(0.5).mul(0.42).mul(seen(0.04))).add(g2.r.sub(0.5).mul(0.3)));
  // quartz in the silt: single bright grains
  albedo = albedo.add(smoothstep(0.66, 0.74, g0.g).mul(seen(0.004)).mul(0.07));
  let slope: N = g0.ba.sub(0.5).mul(1.5).mul(seen(0.006)).add(g1.ba.sub(0.5).mul(0.7).mul(seen(0.04)));

  // ---- the hill's dry grass: tufts over the silt (5 to 30 cm, thicker and thinner by the few metres), each a
  // spray of pale blades (two sets of streaks 2 mm across and a hand long on crossing bearings); past the size
  // of a tuft, its mean cover
  const t1 = texture(noise, p.div(0.61).add(vec2(0.23, 0.47)));
  const t2 = texture(noise, p.div(5.3).add(vec2(0.71, 0.13)));
  const tuft = smoothstep(0.3, 0.52, t1.r.mul(0.6).add(t2.g.mul(0.4)).add(g2.r.sub(0.5).mul(0.2)));
  const streaks = (kx: number, ky: number, ox: number, oy: number): N => texture(noise, vec2(p.x.mul(kx).add(p.y.mul(ky)).div(0.21), p.y.mul(kx).sub(p.x.mul(ky)).div(2.7)).add(vec2(ox, oy)));
  const blade = streaks(0.94, 0.342, 0.1, 0.6).r.add(streaks(0.5, -0.866, 0.7, 0.2).g).mul(0.5).sub(0.5);
  const swardTone = float(0.84).add(t2.r.sub(0.5).mul(0.3)).add(blade.mul(1.7).mul(seen(0.004))).add(t1.g.sub(0.5).mul(0.6).mul(seen(0.03))).add(grain.mul(1.2).mul(seen(0.006)));
  let grassy: N;
  let trailM: N = float(0);
  if (mapped) {
    // the map's trail, its edge broken by the tufts that lean over it; off it the sward closes the ground: tufts
    // where a tuft shows (thatch and shade between them), its mean where it does not; greener and drier by the
    // map's grass and by patches of a few metres to a few tens
    trailM = smoothstep(0.3, 0.7, mapped.r.add(t1.r.sub(0.5).mul(0.5)).add(g1.g.sub(0.5).mul(0.3)));
    const green = smoothstep(0.35, 0.75, g2.g.mul(0.6).add(t1.b.mul(0.2)).add(mapped.g.mul(0.25)).sub(0.05));
    const swardC = mix(c3(EARTH.sward), c3(EARTH.swardGreen), green.mul(0.55)).mul(float(0.9).add(t2.r.sub(0.5).mul(0.3)));
    // each tuft a fountain of blades from one crown (a lattice of cells a tuft each, two pitches turned apart so no
    // row shows): pale tips round a dark heart, the thatch of last year's blades between; past a tuft's size, the mean
    let tuftA: N = float(0), tuftL: N = float(0);
    for (const [cell, turn, ox, oy] of [[0.27, 0.0, 0.3, 0.7], [0.19, 0.61, 4.1, 2.3], [0.37, 1.13, 7.7, 5.9]] as [number, number, number, number][]) {
      const c = Math.cos(turn), sn = Math.sin(turn);
      const qt = vec2(p.x.mul(c).sub(p.y.mul(sn)), p.x.mul(sn).add(p.y.mul(c))).add(vec2(ox, oy)).div(cell);
      const id = floor(qt), h1 = hash(id, ox, oy), h2 = hash(id, oy + 1.7, ox);
      const dd = fract(qt).sub(h1.mul(0.5).add(0.25));
      const ang = TSL.atan(dd.y, dd.x);
      const spokes = cos(ang.mul(float(9).add(h2.y.mul(6)))).mul(0.5).add(0.5);
      // ragged: blades reach out unevenly, and the breakup moves the whole edge
      const rr = length(dd).div(h2.x.mul(0.2).add(0.42)).add(spokes.sub(0.5).mul(0.3)).add(grain.mul(3));
      const m = float(1).sub(smoothstep(0.55, 1.05, rr)).mul(step(h2.y, 0.93));
      const light = float(1.08).sub(rr.mul(0.3)).add(spokes.sub(0.5).mul(0.3).mul(seen(0.004)));
      tuftL = mix(tuftL, light, m.mul(step(tuftA, m)));
      tuftA = max(tuftA, m);
    }
    const shown = seen(0.06);
    const tufted = mix(swardC.mul(0.95), mix(mix(c3(EARTH.thatch), swardC, 0.4).mul(float(0.88).add(grain.mul(2).mul(seen(0.006)))), swardC.mul(tuftL.mul(0.6).add(0.42)), tuftA.mul(0.8)), shown);
    grassy = float(1).sub(trailM).mul(clamp(mapped.g.mul(0.3).add(0.78), 0, 1));
    albedo = mix(albedo, tufted, grassy);
  } else {
    grassy = grass.mul(mix(float(0.8), tuft, seen(0.08)));
    albedo = mix(albedo, c3(EARTH.gold).mul(swardTone), grassy);
  }
  slope = slope.add(t1.ba.sub(0.5).mul(1.3).mul(grassy).mul(seen(0.03)));

  // ---- hoof-worn trails, drawn: waving lines 45 m apart on one bearing (toward the gate), and a fainter set across
  const worn = (k: [number, number], wk: [number, number], amp: number, half: number, seed: number): N => {
    const ph = dot(p, vec2(wk[0], wk[1])).add(seed);
    const u = dot(p, vec2(k[0], k[1])).add(sin(ph).mul(amp));
    const grad = length(vec2(k[0], k[1]).add(vec2(wk[0], wk[1]).mul(cos(ph).mul(amp))));
    const dist = abs(sin(u)).div(max(abs(cos(u)).mul(grad), 1e-3));
    // broken along its length: a stretch here, none there
    const on = smoothstep(0.5, 0.62, texture(noise, p.div(190).add(vec2(seed * 0.37, 0.4))).g);
    return float(1).sub(smoothstep(half * 0.55, half, dist)).mul(on);
  };
  let trail: N;
  if (mapped) {
    // hoof-churned: the prints (crescents a hand across, any bearing, pressed darker with a lifted rim) and loose
    // pale dust kicked over them, clods between
    const q = p.div(0.23), id = floor(q), h1 = hash(id, 3.3, 7.9), h2 = hash(id, 41.1, 17.7);
    const d = fract(q).sub(h1.mul(0.5).add(0.25));
    const a0 = h2.x.mul(6.283), ax = vec2(cos(a0), sin(a0));
    const rr = length(d), along = dot(d, ax).div(max(rr, 1e-4));
    const crescent = float(1).sub(smoothstep(0.03, 0.09, abs(rr.sub(0.17).add(g1.g.sub(0.5).mul(0.1))))).mul(smoothstep(-0.2, 0.3, along)).mul(step(h2.y, 0.35)).mul(seen(0.03));
    const kicked = smoothstep(0.45, 0.7, g1.r.add(grain.mul(2)));
    const churned = c3(EARTH.churned).mul(float(1.05).add(grain.mul(2).mul(seen(0.006))).add(kicked.mul(0.18)).sub(crescent.mul(0.1)));
    albedo = mix(albedo, churned, trailM);
    slope = slope.add(d.div(max(rr, 1e-4)).mul(crescent).mul(trailM).mul(0.8));
    trail = trailM;
  } else {
    trail = max(worn([0.0494, 0.0494], [0.021, -0.013], 2.2, 0.21, 1.3), worn([-0.019, 0.047], [0.017, 0.012], 1.8, 0.17, 4.1).mul(0.7)).mul(seen(0.3));
    albedo = mix(albedo, c3(EARTH.dust).mul(float(1.1).add(grain.mul(1.5).mul(seen(0.006)))), trail.mul(0.6));
  }
  const loose = float(1).sub(trail.mul(0.8)).mul(float(1).sub(grassy.mul(0.7)));

  // ---- stones: one at most in each cell of a lattice and kept inside it; three lattices of unlike pitch
  const stones = (cell: number, r0: number, r1: number, share: number, ox: number, oy: number): void => {
    const q = p.add(vec2(ox, oy)).div(cell);
    const id = floor(q);
    const h1 = hash(id, 0, 0);
    const h2 = hash(id, 37.2, 91.7);
    const r = mix(float(r0), float(r1), h2.x.mul(h2.x)).div(cell);
    const centre = h1.sub(0.5).mul(float(1).sub(r.mul(2.2))).add(0.5);
    // not round: squeezed along its own axis
    const d0 = fract(q).sub(centre);
    const ang = h1.x.mul(6.283);
    const ax = vec2(cos(ang), sin(ang));
    const along = dot(d0, ax);
    const d = d0.add(ax.mul(along).mul(h2.y.mul(0.9)));
    const t = length(d).div(r);
    const aa = max(f.div(r.mul(cell)), 0.06);
    const there = step(h1.y, share).mul(seen(r1 * 1.2)).mul(loose);
    const m = float(1).sub(smoothstep(float(1).sub(aa), float(1).add(aa), t)).mul(there);
    const tone = h2.x.add(h1.x).mul(0.5);
    const kind = mix(mix(c3(EARTH.stoneGrey), c3(EARTH.stoneTan), smoothstep(0.3, 0.7, h2.y)), c3(EARTH.stoneDark), step(0.86, h1.x));
    // its shade on the earth beside it, away from the sun
    const ts = length(d.add(sunXY.mul(r).mul(0.55))).div(r);
    const shade = float(1).sub(smoothstep(0.75, 1.3, ts)).mul(there).mul(float(1).sub(m));
    albedo = mix(albedo.mul(float(1).sub(shade.mul(0.5))), kind.mul(float(0.72).add(tone.mul(0.5))).mul(float(1).add(grain.mul(1.2))), m);
    // a dome: the slope of sqrt(1 - t^2), outward and down
    slope = slope.sub(d.div(max(length(d), 1e-4)).mul(min(t.div(sqrt(max(float(1).sub(t.mul(t)), 0.06))), 3)).mul(0.75).mul(m));
  };

  // ---- litter: dry straws, one at most in a cell, any bearing; more where the earth is stained
  const straws = (cell: number, share: N, ox: number, oy: number): void => {
    const q = p.add(vec2(ox, oy)).div(cell);
    const id = floor(q);
    const h1 = hash(id, 5.1, 13.7);
    const h2 = hash(id, 71.9, 23.3);
    const ang = h1.x.mul(3.1416);
    const dir = vec2(cos(ang), sin(ang));
    const d = fract(q).sub(h2.mul(0.24).add(0.38));
    const al = dot(d, dir);
    const half = h1.y.mul(0.2).add(0.14);
    const dist = length(vec2(max(abs(al).sub(half), 0), dot(d, vec2(dir.y.negate(), dir.x)))).mul(cell);
    const wide = h2.x.mul(0.0012).add(0.0014);
    const m = float(1)
      .sub(smoothstep(wide.sub(f.mul(0.5)), wide.add(f.mul(0.5)).add(1e-4), dist))
      .mul(min(wide.mul(2).div(max(f, 1e-4)), 1))
      .mul(step(h2.y, share))
      .mul(seen(cell * 0.25))
      .mul(loose);
    const tone = mix(c3(EARTH.straw), c3(EARTH.twig), step(0.72, h1.y)).mul(float(0.75).add(h2.x.mul(0.5)));
    albedo = mix(albedo, tone, m.mul(0.9));
  };

  // ---- forbs and the odd thistle in the sward (a flower head at most in a cell, kept inside it)
  if (mapped) {
    const heads = (cell: number, r: number, share: number, tone: readonly number[], ox: number, oy: number): void => {
      const q = p.add(vec2(ox, oy)).div(cell), id = floor(q), h1 = hash(id, ox, oy), h2 = hash(id, oy, ox + 3.7);
      const d = fract(q).sub(h1.mul(0.7).add(0.15)).mul(cell);
      const m = float(1).sub(smoothstep(r * 0.7, r * 1.1 + 1e-4, length(d).add(f.mul(0.3)))).mul(step(h2.x, share)).mul(seen(r * 2)).mul(grassy);
      albedo = mix(albedo, c3(tone).mul(float(0.8).add(h2.y.mul(0.4))), m);
    };
    heads(0.53, 0.012, 0.22, EARTH.forb, 0.7, 2.3);
    heads(0.71, 0.01, 0.18, [0.46, 0.44, 0.36], 3.1, 0.4);
    heads(2.3, 0.022, 0.16, EARTH.thistle, 1.9, 5.3);
  }
  const littered = clamp(stain.mul(0.7).add(0.22), 0, 1);
  stones(1.13, 0.035, 0.15, 0.2, 11.3, 7.1);
  stones(0.31, 0.012, 0.06, 0.38, 3.7, 1.9);
  if (parts.litter !== false) {
    stones(0.083, 0.005, 0.02, 0.5, 0.41, 0.17);
    straws(0.093, littered, 0.13, 0.57);
    straws(0.137, littered.mul(0.8), 5.31, 2.9);
    straws(0.071, littered.mul(0.6), 1.77, 8.3);
  }
  const weight = float(1).sub(smoothstep(0.22, 0.6, f)).mul(U.nearOn);
  if (parts.crowns === false) return { albedo, slope, weight };

  // ---- the sage as paint, where the module's plants have stopped: px per metre as the module measures it
  const depth = max(dot(P.sub(U.camReal), U.camFwd), 0.5);
  const pxm = U.pxPerRad.div(depth);
  // (and, with the hill cut, only inside its true circle: beyond it the stand is always paint)
  const planted = U.sageOn.mul(float(1).sub(smoothstep(U.zone.z.sub(14), U.zone.z.sub(2), length(P.xy.sub(U.zone.xy)))));
  const paint = mix(float(1), float(1).sub(smoothstep(U.sageCut, U.sageCut.mul(1.25), pxm)), planted);
  if (mapped) {
    // the placement's own crowns (groundMap), each lobed by the breakup, its shade beside it away from the sun
    const leafM = texture(noise, p.div(0.97).add(vec2(0.11, 0.83)));
    const crownM = smoothstep(0.35, 0.65, mapped.b.add(leafM.r.sub(0.5).mul(0.4)));
    const shM = texture(M!.tex, vec2(p.x.add(sunXY.x.mul(0.6)).sub(M!.geo[0]).mul(M!.geo[2]), p.y.add(sunXY.y.mul(0.6)).sub(M!.geo[1]).mul(M!.geo[3]))).b;
    const toneM = mix(c3(EARTH.crown), c3(EARTH.crownRabbit), mapped.a).mul(mix(float(0.6), float(1.15), smoothstep(0.3, 0.65, leafM.g)));
    albedo = mix(albedo.mul(float(1).sub(smoothstep(0.3, 0.6, shM).mul(paint).mul(0.45))), toneM, crownM.mul(paint));
    slope = mix(slope, leafM.ba.sub(0.5).mul(2.2), crownM.mul(paint));
    return { albedo, slope, weight };
  }
  const keep = grow.mul(U.stand).mul(mix(float(1), float(0.3), grass));
  const leaf = texture(noise, p.div(0.97).add(vec2(0.11, 0.83)));
  const leafy = texture(noise, p.div(3.7).add(vec2(0.57, 0.39)));
  let crown: N = float(0);
  let crownTone: N = c3(EARTH.crown);
  let crownSlope: N = vec2(0, 0);
  let under: N = float(0);
  // the sun's ground bearing in the lattice's turned frame, and a turned offset back to (east, north)
  const sunC = vec2(sunXY.x.mul(0.891).sub(sunXY.y.mul(0.454)), sunXY.x.mul(0.454).add(sunXY.y.mul(0.891)));
  const back = (v: N): N => vec2(v.x.mul(0.891).add(v.y.mul(0.454)), v.y.mul(0.891).sub(v.x.mul(0.454)));
  const CELL = 1.95;
  // the lattice is turned off the compass and bent by the breakup, so its rows do not draw lines across a slope
  const bend = texture(noise, p.div(41).add(vec2(0.43, 0.07))).rg.sub(0.5).mul(7);
  const pc = vec2(p.x.mul(0.891).sub(p.y.mul(0.454)), p.x.mul(0.454).add(p.y.mul(0.891))).add(bend);
  const q = pc.div(CELL);
  const id0 = floor(q);
  const fp = fract(q);
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const g = vec2(i, j);
      const id = id0.add(g);
      const h1 = hash(id, 0.7, 4.3);
      const h2 = hash(id, 17.3, 59.1);
      const r = mix(float(0.62), float(1.02), h2.x);
      const d = fp.sub(g).sub(h1.mul(0.92).add(0.04)).mul(CELL);
      const there = step(h2.y, keep.mul(0.93));
      // a crown is lobed, not a disc: its edge moves in and out with the breakup
      const t = length(d).div(r).add(leafy.r.sub(0.5).mul(0.5)).add(leaf.g.sub(0.5).mul(0.22));
      const m = float(1).sub(smoothstep(0.82, 1.0, t)).mul(there);
      const top = step(crown, m);
      crownTone = mix(crownTone, mix(c3(EARTH.crown), c3(EARTH.crownRabbit), step(0.94, h1.x)).mul(float(0.8).add(h1.y.mul(0.4))), top.mul(step(0.01, m)));
      crownSlope = mix(crownSlope, back(d).div(r).mul(min(t, 1.2)).mul(-0.85), top.mul(step(0.01, m)));
      crown = max(crown, m);
      // its shade on the ground: the crown again, moved away from the sun by its height
      const ds = d.add(sunC.mul(r).mul(0.62));
      under = max(under, float(1).sub(smoothstep(0.7, 1.08, length(ds).div(r).add(leafy.g.sub(0.5).mul(0.4)))).mul(there));
    }
  }
  // the middle crowns in the gaps: one at most in a cell, two lattices
  for (const [cell, ox, oy] of [[1.27, 0.61, 3.3], [0.89, 7.7, 2.1]] as [number, number, number][]) {
    const qm = p.add(vec2(ox, oy)).div(cell);
    const id = floor(qm);
    const h1 = hash(id, 9.1, 2.7);
    const h2 = hash(id, 43.3, 77.7);
    const r = mix(float(0.27), float(0.36), h2.x).mul(1.27 / cell > 1 ? 1 : 1.35);
    const rc = r.div(cell);
    const d = fract(qm).sub(h1.sub(0.5).mul(float(1).sub(rc.mul(2.1))).add(0.5)).mul(cell);
    const there = step(h2.y, keep.mul(0.8)).mul(float(1).sub(crown));
    const t = length(d).div(r).add(leaf.r.sub(0.5).mul(0.45));
    const m = float(1).sub(smoothstep(0.8, 1.0, t)).mul(there);
    crownTone = mix(crownTone, c3(EARTH.crown).mul(float(0.85).add(h1.y.mul(0.4))), step(crown, m).mul(step(0.01, m)));
    crownSlope = mix(crownSlope, d.div(r).mul(-0.8), step(crown, m).mul(step(0.01, m)));
    crown = max(crown, m);
    under = max(under, float(1).sub(smoothstep(0.75, 1.1, length(d.add(sunXY.mul(r).mul(0.6))).div(r))).mul(there));
  }
  // a crown's own inside: sprays of leaf in light, and the dark between them (at a size that holds 20 px to a bush)
  const spray = smoothstep(0.34, 0.62, leaf.r.mul(0.6).add(leafy.g.mul(0.4)).add(grain.mul(1.5).mul(seen(0.012))));
  const crownAlbedo = crownTone.mul(mix(float(0.55), float(1.2), spray));
  const painted = crown.mul(paint);
  albedo = mix(albedo.mul(float(1).sub(under.mul(paint).mul(0.5))), crownAlbedo, painted);
  slope = mix(slope, crownSlope.add(leaf.ba.sub(0.5).mul(2.2)).add(leafy.ba.sub(0.5).mul(1.2)), painted);

  return { albedo, slope, weight };
}
