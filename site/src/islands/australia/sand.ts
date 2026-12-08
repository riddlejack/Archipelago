// The beach's sand at every distance the camera reaches (round three, builder 1; australia-log.md). His beach: from
// the lookout (his cover, australia-20260317-003) smooth, peach and soft, with a wide wet band behind the swash; close
// (his gull frame -001, and -002, -017) soft loose grains in low lumps, swash lines on the wet sand. The grains are the
// layers' CC0 set (def.ts), which fades into its mean by a few centimetres a pixel; what carries the sand beyond that
// is drawn here, each part by its own size so that it shows only while it spans eight device pixels or more and is
// gone by four (the manual's rule for relief; nothing crawls), and none of it repeats:
//   - the drifts: soft swells about 11 m across and lumps of 2.5 m (round two's), laid into the ground near the camera;
//   - the lumps: the dry sand's loose hummocks, a few millimetres high at 13 cm, 38 cm and 1.1 m (his gull frame);
//   - wind streaks: low ridges about a metre across drawn out along the record's wind (2.96 m/s from 199 degrees);
//   - wind ripples: crests 20 cm apart across that wind, sinuous, asymmetric, over most of the dry upper beach: what
//     carries the sand straight down from 100 m (8 device pixels a crest), gone from the lookout (his cover is smooth);
//   - swash marks (off since October 9, ?swash=on): thin lobate lines along the beach face where earlier swashes stopped, lighter ridges inside the wet
//     band (they drain first);
//   - the wet band's edge, made crisp and scalloped from the sea's memory (the manual, WATER: foamAt(xz).y).
// Only the drifts go into the geometry (the patches' vertex stage); the finer parts bend the shading normal only. In
// TSL, Perlin noise (three's MaterialX mx_noise_float) and sines: no texture, since the ground's fragment stage is at
// WebGPU's sixteen sampled textures.
import { Vector3 } from 'three/webgpu';
import { Fn, If, cameraPosition, clamp, dFdx, dFdy, float, floor, int, length, max, min, mix, mx_noise_float, normalize, positionWorld, sin, smoothstep, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { filteredPulsePeriodic } from '../tsl-helpers';
import { FP_OLD, keepCycles, pixelFoot } from '../footprint';
import type { GroundInputs, IslandContext, TslNode } from '../types';

/** The record's wind (2.96 m/s from 199, so toward bearing 19), in the slab's frame: -z faces bearing 40, +x 130. */
const TOWARD = ((19 - 40) * Math.PI) / 180;
const WX = Math.sin(TOWARD);
const WZ = -Math.cos(TOWARD);
/** Wind ripples' crest spacing, metres (coarse quartz and shell sand: 10 to 25 cm). At 20 cm a crest spans eight
 *  device pixels straight down from 100 m and under four from the lookout, where his cover's beach is smooth. */
const RIPPLE = 0.2;

/** `?sand=r3`: the sand as it was before round four's ladder (the engine's r4-E2 footprint, no metre-scale lumps,
 *  the band's edge crisp, no ripple shade, no coarse scale), for comparing in one build. */
export const SAND_R3 = typeof location !== 'undefined' && new URLSearchParams(location.search).get('sand') === 'r3';
/** The swash marks are off (his review 5 wanted the thin crack-like lines gone; seen by toggling them at a beach pose, October 9).
 *  `?swash=on` draws them, for comparing. */
const SWASH = typeof location !== 'undefined' && new URLSearchParams(location.search).get('swash') === 'on';
/** `?sandoff=hummocks,far,shade,low,drifts`: one of round four's rungs (or round five's sand seen low, the drifts'
 *  relief) left out, for the lab (read once). (The beach's second colour is off since round five: def.ts, ?beachdrift=on.) */
export const OFF = new Set((typeof location !== 'undefined' ? new URLSearchParams(location.search).get('sandoff') ?? '' : '').split(','));

/** `?filmaa=0`: the film cut at the pixel's middle, as before (FILM_AA in makeShore). */
const FILM_AA = typeof location === 'undefined' || new URLSearchParams(location.search).get('filmaa') !== '0';
/** `?shoremark=off` (water/surface.ts MARK_FALL): the film from the cells' memory alone, as before the mark. */
const MARK_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('shoremark') === 'off';
/** `?wetoff=edge,grade,still,ragged,matte,film`: the wet band's parts one at a time, for the lab (round five, builder wet): edge
 *  the still band's top as round four's gradient, grade
 *  the memory's edge as round three's crisp one, still the band under the beach's water table out, ragged its noise
 *  out, matte the wet layer's sheen (def.ts), film the film a swash leaves (makeShore). Read once. */
export const WET_OFF = new Set((typeof location !== 'undefined' ? new URLSearchParams(location.search).get('wetoff') ?? '' : '').split(','));
/** The still band's top (metres over the datum, before its scallops: round four's middle) and the least half-width of
 *  its edge in height (4 mm: on the beach face's 1 in 20, about 8 cm either side). */
const EDGE_TOP = 0.845;
const EDGE_SOFT = 0.004;
/** SHELF (December 3, Slate #486: "jagged edges that look like perfect staircases of the rock"): the band's dilation
 *  reads the memory 1.2 to 3.8 m down the slope and 2.2 m to either side of it. On a rock's flat top (the platform at
 *  the thin stack's foot, 2.31 m over the datum, sheer to the sea) the slope is nothing but in the heights' last 0.5 m
 *  samples before the edge, where its direction is whole: those samples read the sea 2.4 m below them and were painted
 *  wet, their outline the heights' own squares. No swash reaches ground as high (the highest cell of the beach the sea
 *  wets: 1.41 m), so the dilation fades out over these heights (just under the rocks' flat tops: the damp sand among the
 *  rubble, lower, keeps it). `?shelf2=0` as before. */
const SHELF_FROM: [number, number] = [2.05, 2.25];
const SHELF = typeof location === 'undefined' || new URLSearchParams(location.search).get('shelf2') !== '0';
/** The band at all (1) or none (0), live: on the lab page `window.__wetBand.value`, so that a frame with and one
 *  without it are of one frozen sea (the edge's width is measured from their difference). */
const BAND = uniform(1);
if (typeof window !== 'undefined' && /\/lab\//.test(window.location?.pathname ?? '')) (window as unknown as { __wetBand: unknown }).__wetBand = BAND;

/** The wind ripples' slope variance (their profile sin - 0.3 sin 2, 5.5 mm, 20 cm: 0.173^2 (1/2 + 0.18)). */
const RIPPLE_S2 = 0.0203;

/** 1 while a pattern `wavelength` metres long spans eight pixels or more, 0 by four. */
const keep = (foot: TslNode, wavelength: number): TslNode => float(1).sub(smoothstep(wavelength / 8, wavelength / 4, foot));

/**
 * The sea's memory on the beach, read once for each ground the material asks about: x the film (the first seconds after
 * the swash has drained, under no more than a few centimetres of water), y the wet band, z the memory here, w the
 * swash marks' place (the beach face from the band's foot up past its top). See def.ts for what each number means.
 */
export function makeShore(ctx: IslandContext, r2 = false): (g: GroundInputs) => TslNode {
  const asked = new WeakMap<GroundInputs, TslNode>();
  return (g) => {
    const known = asked.get(g);
    if (known) return known;
    // The sea is read when the material's graph is built (its first compile), not when the surface is made: the engine
    // mounts the sea after the ground (engine.ts), so ctx.water is still null in def.surface. (Read there, as round
    // two's code did, every ground had the still band of ?water=off: no film, no band from the swash.)
    const sea = ctx.water;
    // The band that stays damp between tides, under the beach's own water table: up to about 0.9 m over the datum (15 to
    // 20 m of the beach face), its top crisp and gently waved (noise of 11 m), as in his cover: no dry islands in it. Round two's (the still band, which is all
    // anyone saw: see above) ran out over 0.3 to 1.2 m; this one is crisper.
    const n11s: TslNode = g.noise(11);
    // (round four: its top a soft gradient over about two metres of the beach face, scalloped by the noise of 11 and
    // 2.5 m, where round three's edge was a few decimetres and stepped by the sea's grid at 300 m; ?sand=r3 for that)
    // (round five, his review 5: from the beach, 20 to 150 m off, that gradient was the band's cloudy, smeared top: the
    // switches showed it was this step, not the memory's edge, which lies under it. Now its top is a line: a few
    // centimetres of height (about 15 cm of the beach face), or, where a pixel spans more than that, the pixel's own
    // height across it, so that the edge is a pixel or two wide at any distance and never stepped by aliasing. Its
    // middle and its waves of 11 m are round four's; the lobes of 2.5 m are round three's (round four's, drawn
    // crisp, were teeth of 1.6 m on 2.5 from his lookout, where his cover's top is gently waved). ?wetoff=edge for
    // round four's gradient.)
    const top: TslNode = (SAND_R3
      ? g.height.add(n11s.r.sub(0.5).mul(0.16)).add(g.noise(2.5).g.sub(0.5).mul(0.03))
      : g.height.add(n11s.r.sub(0.5).mul(0.22)).add(g.noise(2.5).g.sub(0.5).mul(WET_OFF.has('edge') ? 0.08 : 0.03))).toVar();
    const halfWidth: TslNode = WET_OFF.has('edge') || SAND_R3 ? float(0) : max(length(vec2(dFdx(top), dFdy(top))), EDGE_SOFT).toVar();
    const tide = (SAND_R3
      ? float(1).sub(smoothstep(0.84, 0.92, top))
      : WET_OFF.has('edge')
        ? float(1).sub(smoothstep(0.74, 0.95, top))
        : float(1).sub(smoothstep(float(EDGE_TOP).sub(halfWidth), float(EDGE_TOP).add(halfWidth), top)))
      .mul(smoothstep(-0.6, -0.3, g.height)).toVar();
    const still = r2 ? float(1).sub(smoothstep(0.3, 1.2, g.height.add(n11s.r.sub(0.5).mul(0.6)))).mul(smoothstep(-0.6, -0.3, g.height)) : WET_OFF.has('still') && sea ? float(0) : tide;
    let v: TslNode;
    if (!sea) {
      // ?water=off: the still band alone
      v = vec4(0, still, 0, 0).toVar();
    } else {
      const xz: TslNode = g.position.xz;
      const WEBGL2 = ctx.backend === 'webgl2';
      const n11: TslNode = g.noise(11).toVar();
      const ragged: TslNode = WET_OFF.has('ragged') ? float(0) : g.noise(2.5).r.sub(0.5).mul(0.35).add(n11.g.sub(0.5).mul(0.5)).toVar();
      const down: TslNode = g.normal.xz.div(max(length(g.normal.xz), 1e-3)).toVar();
      const across: TslNode = vec2(down.y.negate(), down.x).toVar();
      const reach: TslNode = n11.r.mul(2.6).add(1.2).toVar();
      // FILM_AA (November 6, his review 6's "jagged line", what was left of it from his start view once the water's own
      // edge was mended, water/surface.ts HALF_MARK: single bright pixels every 5 or 6 px along the swash's edge at the
      // Dell, the wet layer's mirror). The film (below) is the sand the water left in the last second, shoreAt's memory
      // between its two edges, the water's (4 mm deep) and the high-water mark's; where the swash is still running up the two lie a few millimetres of depth apart, and from
      // 100 m a pixel there spans a few centimetres (the surface's level dives under the dry cells at the edge, so the
      // depth changes about ten times as fast as the beach's height), so the strip was read in the pixels whose middle
      // fell in it. Now the film is the pixel's share of it: under the mark less under the water, each step averaged over
      // the pixel by its own change across it (taken here, outside the branch, where derivatives are defined), kept to
      // 5 cm either side so that the step to no level at all, metres up the beach, is no edge (water/surface.ts
      // shoreEdgeAt). ?filmaa=0 as before.
      const filmAA = !WEBGL2 && FILM_AA && !MARK_OFF;
      const edge: TslNode = filmAA ? clamp(sea.shoreEdgeAt(xz, g.height), -0.05, 0.05).toVar() : vec2(0, 0);
      const share = (h: TslNode, at: number): TslNode =>
        clamp(h.sub(at).div(max(dFdx(h).abs().add(dFdy(h).abs()), 0.004)).add(0.5), 0, 1);
      const filmShare: TslNode = filmAA ? clamp(share(edge.y, 0.002).sub(share(edge.x, 0.006)), 0, 1).toVar() : float(0);
      v = Fn(() => {
        // (the still band first, out here: its edge's width is a derivative, which must not be taken inside the
        // branch below; outside the branch's heights the still band is 0 anyway)
        const out: TslNode = vec4(0, still, 0, 0).toVar();
        If(g.height.lessThan(4).and(g.height.greaterThan(-0.9)), () => {
          // (WebGL2: shoreAt's own textures take this draw over the backend's 16 units: the cells' read there)
          const here: TslNode = (WEBGL2 ? sea.foamAt(xz) : sea.shoreAt(xz, g.height)).y.toVar();
          const up: TslNode = sea.foamAt(xz.add(down.mul(reach))).y;
          const left: TslNode = sea.foamAt(xz.add(across.mul(2.2))).y;
          const right: TslNode = sea.foamAt(xz.sub(across.mul(2.2))).y;
          const above: TslNode = sea.foamAt(xz.sub(down.mul(1.6))).y;
          // (SHELF: not on ground no swash reaches, a rock's flat top over the sea)
          const near: TslNode = max(max(up, above), max(left, right)).mul(0.96);
          const kept: TslNode = max(here, SHELF ? near.mul(float(1).sub(smoothstep(SHELF_FROM[0], SHELF_FROM[1], g.height))) : near).toVar();
          // (not where the water still covers the cell: the memory is 1 there. The water's own height is not read, so the
          // ground's fragment stage keeps to WebGPU's sixteen sampled textures with the sea's foam field in it.)
          // (WebGL2: none. The cells' memory alone draws the film along the outline of the cells the solver still wets,
          // as stairs a cell (0.78 m) on a side; the high-water mark that lays it on the beach's own contour is in
          // shoreAt's texture (water/surface.ts MARK_FALL), which this draw has no unit for. October 28.)
          const film = WET_OFF.has('film') ? float(0) : filmAA ? filmShare :
            ctx.backend === 'webgl2' ? float(0) : smoothstep(0.86, 0.975, here.add(ragged.mul(0.04))).mul(float(1).sub(smoothstep(0.985, 0.998, here)));
          // the band's top edge crisp (a few decimetres) and scalloped by the memory's own lobes and the ragged noise
          // (round four: graded, the sand damper the more recently the swash left it, over a wider span of the memory
          // and pushed further by the ragged noise, so the edge is soft and scalloped at 300 m and not stepped by the
          // memory's 0.78 m cells; the band's body, where the memory is over 0.42, is as before)
          const damp = r2
            ? smoothstep(0.16, 0.42, kept.add(ragged.mul(kept.mul(float(1).sub(kept)).mul(1.2))))
            : SAND_R3 || WET_OFF.has('grade')
              ? smoothstep(0.25, 0.33, kept.add(ragged.mul(kept.mul(float(1).sub(kept)).mul(1.2))))
              : smoothstep(0.1, 0.42, kept.add(ragged.mul(kept.mul(float(1).sub(kept)).mul(1.8))));
          out.assign(vec4(film, max(damp, still), here, kept));
        });
        return out;
      })().toVar();
    }
    asked.set(g, v);
    return v;
  };
}

/** The shoreline's z by x (metres), from the file's heights: the first ground under the sea's still level going seaward
 *  from the far edge, every SHORE_STEP m of x, averaged over 24 m. For the swash marks' lines, which run along it. */
const SHORE_STEP = 4;
function shoreline(ctx: IslandContext, level: number): { z: TslNode; step: number; x0: number; n: number } | null {
  const hf = ctx.heightfield;
  if (!hf || !ctx.water) return null;
  const W = hf.width;
  const D = hf.depth;
  const n = Math.floor(W / SHORE_STEP) + 1;
  const raw: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + i * SHORE_STEP;
    let z = -D / 2;
    while (z < D / 2 && hf.baseHeightAt(x, z) >= level) z += 0.5;
    raw.push(z);
  }
  const k = Math.round(12 / SHORE_STEP);
  const smooth = raw.map((_, i) => {
    let sum = 0;
    let c = 0;
    for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) { sum += raw[j]; c++; }
    return sum / c;
  });
  return { z: uniformArray(smooth, 'float'), step: SHORE_STEP, x0: -W / 2, n };
}

/**
 * Swash marks: thin lines along the shoreline where earlier swashes stopped, each family a run of cusps (lobes a few
 * metres across, concave to the sea), two families at different spacings, broken along their length. 0..1,
 * box-filtered over the pixel (filteredPulsePeriodic), so a line under a pixel wide fades to its share. Only on the
 * beach face along the main beach (where the shoreline runs within about 30 degrees of the slab's x).
 */
function swashLinesOf(line: ReturnType<typeof shoreline>): (g: GroundInputs) => TslNode {
  const asked = new WeakMap<GroundInputs, TslNode>();
  return (g) => {
    const known = asked.get(g);
    if (known) return known;
    let v: TslNode = float(0);
    if (line && SWASH) {
      const n25 = g.noise(2.5);
      const n11 = g.noise(11);
      const p: TslNode = g.position.xz;
      const u: TslNode = clamp(p.x.sub(line.x0).div(line.step), 0, line.n - 1.001).toVar();
      const i0: TslNode = floor(u).toVar();
      const z0: TslNode = line.z.element(int(i0));
      const z1: TslNode = line.z.element(int(i0).add(1));
      const shoreZ = mix(z0, z1, u.sub(i0));
      const along = float(1).sub(smoothstep(0.45, 0.65, z1.sub(z0).abs().div(line.step)));
      // metres landward of the shoreline, pushed into cusps
      const d: TslNode = shoreZ.sub(p.y).toVar();
      const cuspA = sin(p.x.div(5.3).add(n25.r.mul(2.5))).abs().mul(0.7).add(n11.g.sub(0.5).mul(1.2));
      const cuspB = sin(p.x.div(3.1).add(n25.a.mul(2.5)).add(1.7)).abs().mul(0.5).add(n11.b.sub(0.5).mul(1.6));
      const a = filteredPulsePeriodic(0, 0.05, d.add(cuspA), 2.3);
      const b = filteredPulsePeriodic(1.1, 1.135, d.add(cuspB), 3.7);
      // (round four: broken by the 11 m noise more than the 2.5 m, so a line runs on for metres and does not read as
      // short hairs from 100 m; and each line has a faint halo some 30 cm wide, the drier sand along its ridge, which
      // is what is left of it from 300 m)
      const broken = SAND_R3
        ? smoothstep(0.42, 0.62, n25.b.mul(0.7).add(n11.a.mul(0.3)))
        : smoothstep(0.36, 0.56, n11.a.mul(0.65).add(n25.b.mul(0.35)));
      const halo = SAND_R3 ? float(0) : filteredPulsePeriodic(-0.12, 0.17, d.add(cuspA), 2.3).mul(0.35);
      const face = smoothstep(0.5, 2, d).mul(float(1).sub(smoothstep(24, 32, d))).mul(smoothstep(0.1, 0.25, g.height));
      v = max(max(a, halo), b.mul(0.7)).mul(broken).mul(face).mul(along).toVar();
    }
    asked.set(g, v);
    return v;
  };
}

/** The swash marks for an island: a function of the ground, cached per ground (sand.ts's lines). */
export function makeSwashLines(ctx: IslandContext, level: number): (g: GroundInputs) => TslNode {
  // (made at the graph's first build, once the sea is mounted)
  let line: ReturnType<typeof shoreline> | undefined;
  let lines: ((g: GroundInputs) => TslNode) | null = null;
  return (g) => {
    if (line === undefined) line = shoreline(ctx, level);
    lines ??= swashLinesOf(line);
    return lines(g);
  };
}

/** The wet sand layer's weight: the band, lighter along the swash marks inside it (their ridges drain first). */
export function wetSandMask(g: GroundInputs, shore: (g: GroundInputs) => TslNode, lines: (g: GroundInputs) => TslNode, r2 = false): TslNode {
  const s = shore(g);
  if (r2) return s.y.mul(BAND);
  return s.y.mul(float(1).sub(lines(g).mul(0.28))).mul(BAND);
}

/** Where the wind ripples lie: patches of the dry upper beach above the swash's reach (0..1). `s` is makeShore's. */
function rippleFieldOf(g: GroundInputs, s: TslNode): TslNode {
  const h = g.height;
  const level = float(1).sub(smoothstep(0.08, 0.2, g.steep));
  return smoothstep(0.25, 0.6, g.noise(2.5).b.mul(0.6).add(g.noise(11).r.mul(0.4)))
    .mul(smoothstep(0.6, 1.0, h)).mul(float(1).sub(smoothstep(5, 7, h))).mul(level).mul(float(1).sub(s.y));
}

/**
 * The ripples' statistics, as a multiplier on the sun's light (the ground's `direct`): what a pixel holding many
 * ripples shows that a flat sand does not (sand-at-distance, section 3 C). Two terms, over the ripples' slope
 * variance s2 along the wind:
 *   - the facets seen: from a low eye the faces toward the camera fill more of the pixel than the faces away, so the
 *     pixel takes their light: + s2 (Lw Vw) / (Ly Vy) (L the sun, V the eye, w along the wind, y up). A normal map
 *     never draws this (every facet fills the same pixels), so it is added wherever ripples lie, drawn or not: rippled
 *     sand is a touch brighter looking down-sun along the wind, a touch darker looking up it, smooth sand neither.
 *   - the slope lost: a pixel of tilted facets takes less sun than a level one by s2 / 2; while the ripples are drawn
 *     the normal does that, so only as they fade (the relief's own rippleKeep).
 * The dry sand's roughness is 0.95 already: the ripples' variance moves its lobe by under one part in a hundred
 * (Toksvig: alpha^2 + s2), so it is not carried there. Lumps and streaks: their variance is a tenth of the ripples'.
 */
export function makeSandShade(ctx: IslandContext, shore: (g: GroundInputs) => TslNode): (g: GroundInputs) => TslNode {
  const sun = uniform(ctx.sunDirection);
  return (g) => {
    if (SAND_R3 || OFF.has('shade') || g.position !== positionWorld) return float(1);
    const px: TslNode = dFdx(g.position);
    const py: TslNode = dFdy(g.position);
    const dAlong = vec2(px.x.mul(WX).add(px.z.mul(WZ)), py.x.mul(WX).add(py.z.mul(WZ)));
    const lost = float(1).sub(keepCycles(length(dAlong).div(RIPPLE * 0.75)));
    const field = rippleFieldOf(g, shore(g));
    const V = normalize(cameraPosition.sub(positionWorld));
    const facing = sun.x.mul(WX).add(sun.z.mul(WZ)).mul(V.x.mul(WX).add(V.z.mul(WZ)))
      .div(max(sun.y, 0.15).mul(max(V.y, 0.08))).clamp(-3, 3);
    return float(1).add(field.mul(facing.sub(lost.mul(0.5))).mul(RIPPLE_S2));
  };
}

/** The band's sheen seen low (below): its share of the wet layer's film at the lowest views, on the damp band and
 *  where the swash has been in the last minute. `?wetsheen=0` for none (step one alone), or a factor on both. */
const SHEEN = (() => {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('wetsheen') : null;
  return q !== null && Number.isFinite(Number(q)) ? Number(q) : 1;
})();
const SHEEN_DAMP = 0.27;
const SHEEN_SWASH = 0.96;

/**
 * The ground's wetness (def.ts): the film, and the wet band's sheen when it is seen low (round five, step two). Real
 * wet sand takes the sky as a sheen when seen within a few degrees of its plane and is matte from above; the band's
 * own roughness (0.6) is the matte, right from his lookout, where the beach lies 10 to 18 degrees below the eye. So
 * the band takes a share of the film (the engine's wetness: its roughness toward the wet layer's 0.05, its albedo
 * toward 0.88 of itself), all of it at 3 degrees and under, none from 7 degrees: his lookout is as it was.
 */
export function makeWetness(shore: (g: GroundInputs) => TslNode): (g: GroundInputs) => TslNode {
  return (g) => {
    const s = shore(g);
    if (SAND_R3 || SHEEN <= 0 || g.position !== positionWorld) return s.x;
    const V = normalize(cameraPosition.sub(positionWorld));
    const low = float(1).sub(smoothstep(0.05, 0.12, V.dot(g.normal)));
    // (most where the swash has been in the last minute, the sand saturated, little on the damp band above it: the
    // memory, kept, over 0.2 to 0.6, about 23 to 72 s; seen low the swash's strip shines and the band above is matte)
    const share = mix(float(Math.min(1, SHEEN * SHEEN_DAMP)), float(Math.min(1, SHEEN * SHEEN_SWASH)), smoothstep(0.2, 0.6, s.w));
    return max(s.x, s.y.mul(low).mul(share).mul(BAND));
  };
}

/** The far dry sand's share (def.ts, beachFar): 0 while a pixel covers under 1.5 cm, 1 from 4 cm (the beach's 2 m
 *  scale is whole to 1.2 cm and gone by 4.8 cm; the far layer's 8.6 m scale is sharp from 1.5 cm on), and back to 0
 *  over 4.5 to 7 cm, where the beach's own scales have gone and the sand is smooth: his cover from the lookout (5 to
 *  9 cm a pixel on the beach) has a high-passed spread of 0.4 levels on the dry sand at the site's 3200 px, and the
 *  scan whole there was a grit of 2 (measured at his vantage). Past it the sand is carried by its metre-sized parts.
 *  On the ground only; a cut face keeps the beach. */
export function farSand(g: GroundInputs): TslNode {
  if (OFF.has('far') || g.position !== positionWorld) return float(0);
  const f = pixelFoot(dFdx(g.position), dFdy(g.position));
  return smoothstep(0.015, 0.04, f).mul(float(1).sub(smoothstep(0.045, 0.07, f)));
}

/**
 * The dry sand seen low (round five, builder sandfar; his review 5: from the beach, the distant sand looked coarse). From an eye a few metres up, the dry sand from about 30 m on was
 * the layers' mean colour under the soft drifts and nothing else: the far layer goes by 7 cm a pixel (farSand, for
 * his lookout), and a drawn pattern can hold only while it spans eight pixels down the screen, where a pixel there
 * reaches a metre or more of sand. A camera sees more than that: each pixel averages its long strip of sand, so the
 * rows are uncorrelated, but across the view it resolves a few centimetres, and the sand reads as a fine streaky grain.
 * His frame australia-20260317-002 (Gibson Steps beach, 13:52, 80 mm), brought to the site's pixel at a 50 degree
 * view, has that across the view: 0.18 to 0.2% of the sand's brightness pixel to pixel at 56 to 226 m, where the render had
 * 0.09 to 0.15%. A mipmapped map read with the ground's sixteen-fold anisotropy does that average itself, and never
 * crawls: so the dry sand is the same CC0 set again at a large scale (37 m: its texels near the pixel's width there,
 * so it holds to 130 to 200 m from an eye 2 to 3.5 m up), only where the view is low (the pixel's long axis over 6
 * to 10 times its short: under 6 to 10 degrees), taking over as the far layer goes. His lookout sees the beach 10 to
 * 18 degrees down (the long axis under six times the short), so it has none of it. `?sandoff=low` without it; lab numbers (read once):
 * `?grazetile=` its scale (m), `?grazec=` its light and dark.
 */
const qnum = (name: string, fallback: number): number => {
  const v = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get(name)) : NaN;
  return Number.isFinite(v) && v > 0 ? v : fallback;
};
export const GRAZE_TILE = qnum('grazetile', 37);
export const GRAZE_CONTRAST = qnum('grazec', 0.6);
/** Its bump (round five, builder sandfar2): 0.15, where sandfar had the beach's far 0.35. The bump is what put the
 *  rows apart: row-to-row spread (gy) at 40 to 80 / 80 to 160 m from P3 and 40 to 80 from L1, against his frame -002's
 *  0.43 to 0.57%: 0.68/0.69/0.82 at 0.35, 0.59/0.44/0.57 at 0.15, 0.57/0.33/0.47 with none, 0.51/0.20/0.35 without the
 *  layer; across the view (gx, his 0.18 to 0.20%) 0.21/0.16/0.29 at 0.15, 0.15/0.08/0.26 without it. `?grazer=` (lab). */
export const GRAZE_RELIEF = qnum('grazer', 0.15);

/** The dry sand seen low: its share (def.ts, beachLow). */
export function lowSand(g: GroundInputs): TslNode {
  if (OFF.has('low') || g.position !== positionWorld) return float(0);
  const px: TslNode = dFdx(g.position);
  const py: TslNode = dFdy(g.position);
  const a = length(px);
  const b = length(py);
  const f = pixelFoot(px, py);
  const low = smoothstep(6, 10, max(a, b).div(max(min(a, b), 1e-6)));
  return low.mul(smoothstep(0.045, 0.07, f));
}

/**
 * Metres of relief on the beach. On the patches' vertex stage only the drifts; on the ground's fragment stage (where
 * the ground's position is three's positionWorld itself) the finer parts too, each by its own size against the pixel.
 */
export function sandRelief(g: GroundInputs, shore: (g: GroundInputs) => TslNode, lines: (g: GroundInputs) => TslNode, r2 = false): TslNode {
  const h = g.height;
  const level = float(1).sub(smoothstep(0.08, 0.2, g.steep));
  // the dry upper beach: above the swash's reach, under the rock
  const upper = smoothstep(0.7, 1.9, h).mul(float(1).sub(smoothstep(5, 7, h))).mul(level).toVar();
  const n11 = g.noise(11);
  const n25 = g.noise(2.5);
  // the drifts (round two's): swells about 11 m across, 12 cm high, and lumps of 2.5 m
  const drifts = OFF.has('drifts') ? float(0) : n11.b.sub(0.5).mul(0.24).add(n25.g.sub(0.5).mul(0.06)).mul(upper);
  if (r2 || g.position !== positionWorld) return drifts;

  const p: TslNode = g.position.xz;
  const px: TslNode = dFdx(g.position).toVar();
  const py: TslNode = dFdy(g.position).toVar();
  const foot = pixelFoot(px, py).toVar();
  // (round four, the engine's r4-E2: each drawn band fades by its own frequency on the screen, which is how a pattern
  // no hardware filters is band-limited (footprint.ts, keepCycles): a ripple whose crests run along the view keeps
  // its detail far out, one across it fades by the long axis; the isotropic lumps by the long axis. ?fp=old: every
  // band by the long axis at 8 to 4 px.)
  const long = max(length(px), length(py)).toVar();
  const dAlong = vec2(px.x.mul(WX).add(px.z.mul(WZ)), py.x.mul(WX).add(py.z.mul(WZ))).toVar();
  const dAcross = vec2(px.x.mul(-WZ).add(px.z.mul(WX)), py.x.mul(-WZ).add(py.z.mul(WX))).toVar();
  const lumpKeep = (wavelength: number): TslNode => (FP_OLD ? keep(foot, wavelength) : keepCycles(long.div(wavelength)));
  const streakKeep = FP_OLD ? keep(foot, 0.9) : keepCycles(max(length(vec2(dAcross.x.div(0.9), dAlong.x.div(7))), length(vec2(dAcross.y.div(0.9), dAlong.y.div(7)))));
  // (the warp bends the crests by up to a third of their spacing again: 0.75 of a spacing is the shortest a crest gets)
  const rippleKeep = FP_OLD ? keep(foot, RIPPLE * 0.8) : keepCycles(length(dAlong).div(RIPPLE * 0.75));
  const harmonicKeep = FP_OLD ? float(1) : keepCycles(length(dAlong).div(RIPPLE * 0.375));
  const along = p.x.mul(WX).add(p.y.mul(WZ)).toVar();
  const across = p.x.mul(-WZ).add(p.y.mul(WX)).toVar();
  // where the sea has not smoothed it: the dry sand, and less of it on the band's damp sand
  const s = shore(g);
  const dry = smoothstep(0.3, 0.8, h).mul(float(1).sub(smoothstep(5, 7, h))).mul(level).mul(float(1).sub(s.y.mul(0.85))).toVar();

  // the lumps: low loose hummocks at 1.1 m, 38 and 13 cm, a few millimetres (his cover's beach is smooth at 2 cm a
  // pixel from the lookout: nothing larger may be strong)
  // (round four: the two larger rungs raised and one added, each its height near in proportion to its size, so that
  // each shades the sand by about as much where it spans its eight pixels: slopes near 0.02 to 0.025 at 1.1 and
  // 3.3 m, where round three's 1.1 m was 0.004 and nothing of the dry sand was left once the ripples had gone. The
  // 13 and 38 cm rungs stay near round three's: close up the ripples are the sand. The 3.3 m hummocks carry the dry
  // sand from 150 to 400 m. ?sand=r3 for round three's.)
  const lumps = SAND_R3
    ? mx_noise_float(p.div(1.1).add(vec2(41.9, 23.3))).mul(0.004).mul(lumpKeep(1.1))
      .add(mx_noise_float(p.div(0.38)).mul(0.003).mul(lumpKeep(0.38)))
      .add(mx_noise_float(p.div(0.13).add(vec2(17.3, 5.1))).mul(0.0015).mul(lumpKeep(0.13)))
    : mx_noise_float(p.div(3.3).add(vec2(7.1, 61.7))).mul(OFF.has('hummocks') ? 0 : 0.085).mul(lumpKeep(3.3))
      .add(mx_noise_float(p.div(1.1).add(vec2(41.9, 23.3))).mul(0.024).mul(lumpKeep(1.1)))
      .add(mx_noise_float(p.div(0.38)).mul(0.005).mul(lumpKeep(0.38)))
      .add(mx_noise_float(p.div(0.13).add(vec2(17.3, 5.1))).mul(0.0015).mul(lumpKeep(0.13)));
  // wind streaks: low ridges about 0.9 m across, 7 m long, along the wind, in some places more than others
  const streakField = smoothstep(0.3, 0.7, n11.r.mul(0.6).add(n25.a.mul(0.4)));
  const streaks = mx_noise_float(vec2(across.div(0.9), along.div(7))).mul(0.011).mul(streakField).mul(streakKeep);
  // wind ripples: crests across the wind, sinuous (their phase pushed by noise at 2.5 m and at a metre), the lee
  // steeper than the stoss, in patches of the dry upper beach
  const warp = n25.r.sub(0.5).mul(2.4).add(mx_noise_float(vec2(across.div(1.1), along.div(0.6)).add(vec2(3.7, 9.2))).mul(0.6));
  const theta = along.div(RIPPLE).add(warp).mul(2 * Math.PI).toVar();
  // (above the swash's reach, which smooths them: not inside the wet band, and from 0.8 m over the datum)
  const rippleField = rippleFieldOf(g, s);
  const ripples = sin(theta).sub(sin(theta.mul(2)).mul(0.3).mul(harmonicKeep)).mul(0.0055).mul(rippleField).mul(rippleKeep);
  // swash marks: ridges of a few millimetres along the lines
  const marks = lines(g).mul(0.0025).mul(keep(foot, 0.05)).mul(level);

  return drifts.add(lumps.add(streaks).mul(dry)).add(ripples).add(marks);
}

/** `?sand017=0`: the sand under the water as before round seven (makeSubmerged, below, left out). */
export const SAND017 = !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('sand017') === '0');

/** The sand under the water (an albedo, sRGB, as a layer's tint), and the metres below the still waterline over which
 *  the bed comes to it from the layers' own colour (the wet band's and the seabed's 196,147,118). Fitted (makeSubmerged). */
export const SUBMERGED = 0xc3b09b;
const SUBMERGED_BY = 0.12;

const linear = (hex: number): [number, number, number] =>
  [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];

/**
 * ROUND SEVEN (builder sand-017): the sand under the water, against his photograph australia-20260317-017 (taken from
 * high on the cliff, looking down onto the beach: the swash's wet sand peach, then under the water a pale sand that
 * reads through it as 180,183,172 / 154,180,168 / 124,179,172 / 110,172,168 / 88,155,166 as the water deepens). The
 * engine fitted the water's beam to that photograph (water/light.ts; australia/water.ts's absorption and scattering,
 * untouched here) and left the bed: the seabed layer was the wet band's colour (def.ts: "sand that is always wet"), so
 * under 15-30, 30-50 and 50-80 cm of water (the engine's measure: 12 m over the waterline straight down, foam off,
 * the sea warmed 120 s, linear means by the water's own depth bins, ?waterdebug=bins) it read 147,166,151 /
 * 111,147,140 / 80,138,139 against his 124,179,172 / 110,172,168 / 88,155,166, and drawn with the water hidden
 * 199,166,141 / 187,149,126 / 180,137,117 where his reads through the water at G 180, B 168 or more.
 * So under the still waterline the sand comes, over its first 12 cm of depth, to one paler and greyer colour,
 * SUBMERGED (195,176,155; linear 0.55,0.43,0.33 against the seabed's 0.55,0.29,0.18): fitted by least squares on
 * the three bins from a measured Jacobian (out-sand/tools/solve2.py on the lead's scratchpad), one colour darkened by
 * a scalar per depth; the fit wanted no darkening by depth (the scalars came out at 1 or a touch over), so there is
 * none. Measured after: 147,176,164 / 109,172,171 / 79,159,165 (rms against his 8.9 levels, from 20.1); with the
 * water hidden 199,178,158 / 186,179,168 / 179,167,157. What the bed cannot reach: the shallowest bin's red (147
 * against his 124) comes from the sand above the still waterline under the run-up (the swash zone, kept: his cover
 * reads it from the lookout) and the water's own column, not from the bed below the line (a quarter more gain there
 * moved it by under 4 levels); the deepest bin's red (79 against 88) would ask for a redder sand with depth,
 * which is the water's red absorption (1.25 a metre), not the sand's. Within the first 12 cm the gain also lifts what
 * the beach's and the wet band's layers still give there (their height ramp runs to 36 cm under the line), so the
 * shallowest submerged sand is 10 to 30% paler than SUBMERGED: the pale band at the water's edge in his photograph.
 * His vantage's sea crops move by under half a level (198.5,195.5,194.2 to 198.3,195.8,194.6; 117.7,165.2,197.8 to
 * 117.7,165.5,198.2); the start view by 0.34 levels mean (0.5% of pixels over 8, all in the shallows).
 * `seabed`: the seabed layer's tint (def.ts), which the sand under the water replaces as a gain on the layers' albedo,
 * so the scan's grains stay. `rock`: the limestone layer's mask (def.ts), so the stacks' and the cliff's feet under
 * water keep their own colour. The ground's last word on the colour (GroundSpec.albedo): the albedo in, the albedo out.
 */
export function makeSubmerged(level: number, seabed: number, rock: (g: GroundInputs) => TslNode): (g: GroundInputs, albedo: TslNode) => TslNode {
  const to = linear(SUBMERGED);
  const from = linear(seabed);
  const gain = uniform(new Vector3(to[0] / from[0], to[1] / from[1], to[2] / from[2]));
  const by = uniform(SUBMERGED_BY);
  if (typeof window !== 'undefined' && /\/lab\//.test(window.location?.pathname ?? '')) (window as unknown as { __sand017: unknown }).__sand017 = { gain, by };
  return (g, albedo) => {
    // (above the still waterline the share is 0: the swash zone and the wet band as they were)
    const under = clamp(float(level).sub(g.height).div(by), 0, 1);
    return albedo.mul(mix(vec3(1), gain, under.mul(float(1).sub(rock(g)))));
  };
}
