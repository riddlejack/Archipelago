// The light through the water (round six, W4): what of the bed shows through the column, the short waves at the
// pixel near the eye, and the sun those waves focus on the bed.
//
// The bed through the column (bedTransmittance). One rule for every draw that asks how much of the bed's light comes
// back through the water: the surface's veil (surface.ts) and the bed occluder (occluder.ts, which skips shading the
// ground where none comes back). Beer-Lambert over the beam attenuation (the look's absorption plus its scattering,
// per metre), along the light's path in the water: down from the sun and back up to the eye, both refracted at a
// level surface, depth * (1 / cos(sun, refracted) + 1 / cos(view, refracted)). A ripple must not flicker the colour,
// so the path is the level surface's.
//
// The near ripples (makeNearRipples). The wind sea's tiles (windsea.ts) hold waves down to 10 cm; what is shorter
// (its residual) was roughness at every pixel, and where the wind sea fades (the surf, water under 2 m, which is most
// of a shore) there were no ripples at all and the water was a mirror: from 5 m over Australia's sea the light pass's
// colour varied by under one level (round six, W4: out-light/HANDOFF.md). Here fourteen short waves in closed form, a
// sum of sines whose wave vectors are whole numbers of cycles in a 4 m tile (so a read is exact and never needs a
// large argument): six from 2.5 to 10 cm (the residual's variance) and eight from 10 to 45 cm (the wind sea's finest
// tile's variance, standing in for it where the wind sea has faded). Each wave travels at its own speed (gravity and
// surface tension: omega^2 = g k + (sigma / rho) k^3), is bent by a slow warp of its own share (WARP: a sum of
// whole-cycle sines alone draws a lattice of diamonds; bent, each wave's crests wander and the net is irregular), and is kept while the pixel's footprint is under an eighth of
// its length, fading out by a quarter; what fades is handed back as roughness, so the far sea is as it was.
//
// The light on the bed (caustic). A ray of sunlight through a surface of slope s turns by about (1 - 1/n) s, so after
// a path a through the water it lands (1 - 1/n) a grad(h) from where it would have; the bed under a patch of surface
// is lit by the ratio of the patch's area to the area it lands on: 1 / det(I + (1 - 1/n) a H), H the surface's
// Hessian. The waves' Hessians are exact (closed form), so the pattern is a net of bright lines with dim cells
// between that focuses and sharpens with depth, moves with the waves and costs no pass. Its mean over the tile is
// worked out here for every strength (MEAN_N reads, a table) and divided out, so the bed is no brighter on the whole;
// its lines are drawn while the footprint is under a sixteenth of each wave and fade out by an eighth.
import { Vector4 } from "three/webgpu";
import {
  Fn,
  If,
  abs,
  clamp,
  cos,
  exp,
  float,
  floor,
  fract,
  int,
  max,
  mix,
  sin,
  smoothstep,
  sqrt,
  uniform,
  uniformArray,
  vec2,
  vec3,
} from "three/tsl";
import type { TslNode } from "../types";
import { seeded } from "./windsea";

/** Water's refractive index. */
export const INDEX = 1.333;

/** The beam attenuation the bed's picture fades by, per metre of path, red, green, blue: the look's absorption plus
 *  its scattering (types.ts WaterLook). */
export function beamOf(look: {
  absorption: [number, number, number];
  scattering: number;
}): [number, number, number] {
  const [r, g, b] = look.absorption;
  const s = look.scattering;
  return [r + s, g + s, b + s];
}

/** The path through the water per metre of depth for a view whose cosine to the level surface's normal is cosView, and
 *  a sun whose own (sunPath: 1 / cos of the refracted sun) is given. */
export function pathPerDepth(cosView: number, sunPath: number): number {
  const c = Math.min(1, Math.max(0.05, cosView));
  return sunPath + 1 / Math.sqrt(1 - (1 - c * c) / (INDEX * INDEX));
}

/**
 * BED TRANSMITTANCE (TSL): the share of the bed's light that comes back to the eye through `depth` metres of water,
 * per channel: exp(-beam * depth * (sunPath + 1 / cos(view, refracted))). `beam` a vec3 (beamOf), `cosView` the
 * view's cosine to the level surface's normal (clamped to 0.05), `sunPath` 1 / cos of the refracted sun (surface.ts
 * keeps it per frame, never over 2.5). The bed is lost to the picture where its largest channel is under 1/255.
 */
export function bedTransmittance(
  beam: TslNode,
  depth: TslNode,
  cosView: TslNode,
  sunPath: TslNode,
): TslNode {
  const cosV: TslNode = clamp(cosView, 0.05, 1);
  const cosVt: TslNode = sqrt(
    float(1).sub(
      float(1)
        .sub(cosV.mul(cosV))
        .div(INDEX * INDEX),
    ),
  );
  return exp(
    beam.mul(max(depth, 0).mul(sunPath.add(float(1).div(cosVt)))).negate(),
  );
}

/** The depth, metres, past which no channel of the bed comes back over `floor` (default 1/255): bedTransmittance's
 *  own rule on the CPU, for a view's cosine and a sun path. */
export function bedHiddenDepth(
  beam: [number, number, number],
  cosView: number,
  sunPath: number,
  floor = 1 / 255,
): number {
  return (
    -Math.log(floor) / (Math.min(...beam) * pathPerDepth(cosView, sunPath))
  );
}

/** The near ripples' tile, metres: every wave is a whole number of cycles in it. */
const TILE = 4;
/** The two bands' wavelengths, metres: the wind sea's residual, and its finest tile's (windsea.ts). */
const BANDS: [number, number][] = [
  [0.025, 0.1],
  [0.1, 0.45],
];
/** Waves in each band. */
const PER: [number, number] = [6, 8];
/** The spread of the waves round the wind's heading, radians (rms). */
const SPREAD = 1;
/** Surface tension over density, m^3/s^2. */
const SIGMA_RHO = 7.4e-5;
/** A caustic's peak: a patch lands on no less than this share of its area (the sun's own width blurs the rest). */
const FOCUS_FLOOR = 0.12;
/** The caustic's strength (1 - 1/n) a sqrt(mean H^2) the mean table runs to, and its reads. */
const MEAN_MAX = 3;
const MEAN_N = 32;
const MEAN_READS = 12000;
/** The sun's width seen from under the water, radians (0.0093 / n). */
const SUN_WIDTH = 0.0093 / INDEX;

interface Wave {
  m: [number, number];
  k: number;
  ux: number;
  uz: number;
  lambda: number;
  /** the slope's amplitude, A k */
  s: number;
  omega: number;
  phase: number;
  band: number;
  /** how far this wave is bent by the warp (WARP), -1 to 1 */
  bend: number;
}

export interface NearRipples {
  /** the slope variance each band holds at full amplitude */
  readonly mss: [number, number];
  /** Sets the waves' phases for island time t (seconds). */
  update: (t: number) => void;
  /** 1 while drawn (tiers shed them). */
  readonly on: TslNode;
  /** (dh/dx, dh/dz) at a world (x, z), each wave kept by the footprint `foot` (metres), the long band times `long`; and
   *  the slope variance the waves not kept would have added (both for amplitude 1). */
  slope: (
    xz: TslNode,
    foot: TslNode,
    long: TslNode,
    warp: (() => TslNode) | null,
  ) => { slope: TslNode; lost: TslNode };
  /** The sun on the bed under a path of `path` metres through the water (mean 1): the waves at amplitude `amp`, the
   *  long band times `long`, kept by the footprint `foot`. */
  caustic: (
    xz: TslNode,
    foot: TslNode,
    path: TslNode,
    amp: TslNode,
    long: TslNode,
    warp: (() => TslNode) | null,
  ) => TslNode;
}

/**
 * The near ripples for a wind heading (x, z) and each band's slope variance.
 */
export function makeNearRipples(
  heading: [number, number],
  mss: [number, number],
  seed = 7,
): NearRipples {
  const { rnd, gauss } = seeded(seed);
  const toward = Math.atan2(heading[1], heading[0]);
  const waves: Wave[] = [];
  const used = new Set<string>();
  BANDS.forEach(([lo, hi], band) => {
    const PER_BAND = PER[band];
    for (let i = 0; i < PER_BAND; i++) {
      // stratified in log wavelength, turned round the wind
      for (let tries = 0; tries < 50; tries++) {
        const lambda = lo * Math.pow(hi / lo, (i + rnd()) / PER_BAND);
        const th = toward + gauss() * SPREAD;
        const n = TILE / lambda;
        const m: [number, number] = [
          Math.round(n * Math.cos(th)),
          Math.round(n * Math.sin(th)),
        ];
        const key = m.join(",");
        if (
          (m[0] === 0 && m[1] === 0) ||
          used.has(key) ||
          used.has(`${-m[0]},${-m[1]}`)
        )
          continue;
        used.add(key);
        const k = (2 * Math.PI * Math.hypot(m[0], m[1])) / TILE;
        const s = Math.sqrt((2 * mss[band]) / PER_BAND);
        waves.push({
          m,
          k,
          ux: m[0] / Math.hypot(m[0], m[1]),
          uz: m[1] / Math.hypot(m[0], m[1]),
          lambda: (2 * Math.PI) / k,
          s,
          omega: Math.sqrt(9.81 * k + SIGMA_RHO * k * k * k),
          phase: rnd(),
          band,
          bend: 2 * rnd() - 1,
        });
        break;
      }
    }
  });

  // ---- the caustic's mean over the tile for each strength x = (1 - 1/n) a (the Hessian at amplitude 1): MEAN_READS
  // places, the waves' Hessians at each, 1 / max(|J|, FOCUS_FLOOR) averaged
  const hs: [number, number, number][] = [];
  for (let r = 0; r < MEAN_READS; r++) {
    const x = rnd() * TILE;
    const z = rnd() * TILE;
    let hxx = 0;
    let hzz = 0;
    let hxz = 0;
    for (const w of waves) {
      const th = 2 * Math.PI * ((w.m[0] * x + w.m[1] * z) / TILE + w.phase);
      const sn = -w.s * w.k * Math.sin(th);
      hxx += sn * w.ux * w.ux;
      hzz += sn * w.uz * w.uz;
      hxz += sn * w.ux * w.uz;
    }
    hs.push([hxx, hzz, hxz]);
  }
  const means: number[] = [];
  for (let q = 0; q < MEAN_N; q++) {
    const a = (q / (MEAN_N - 1)) * MEAN_MAX;
    let sum = 0;
    for (const [hxx, hzz, hxz] of hs) {
      const J = (1 + a * hxx) * (1 + a * hzz) - a * a * hxz * hxz;
      sum += 1 / Math.max(Math.abs(J), FOCUS_FLOOR);
    }
    means.push(sum / hs.length);
  }
  const uMean = uniformArray(means, "float");

  // ---- the phases, a turn each, as the clock runs
  const uPhase = Array.from({ length: Math.ceil(waves.length / 4) }, () =>
    uniform(new Vector4()),
  );
  const update = (t: number): void => {
    waves.forEach((w, i) => {
      const p = w.phase - (w.omega * t) / (2 * Math.PI);
      (uPhase[i >> 2].value as Vector4).setComponent(i & 3, p - Math.floor(p));
    });
  };
  update(0);
  const on = uniform(1);
  const component = (i: number): TslNode => {
    const v = uPhase[i >> 2];
    return [v.x, v.y, v.z, v.w][i & 3];
  };
  const turn = (xz: TslNode, i: number, warp: TslNode | null): TslNode => {
    const w = waves[i];
    const at: TslNode = fract((warp ? xz.add(warp.mul(w.bend)) : xz).div(TILE));
    return fract(at.x.mul(w.m[0]).add(at.y.mul(w.m[1])).add(component(i))).mul(
      2 * Math.PI,
    );
  };

  // Each band is worked out only where the pixel can hold its longest wave (a branch: over the far sea and from the
  // orbit nothing of it runs, and the band's whole variance is roughness, as it was).
  const bandOf = (band: number): { i: number; w: Wave }[] =>
    waves.map((w, i) => ({ i, w })).filter((o) => o.w.band === band);
  const longest = (band: number): number =>
    Math.max(...bandOf(band).map((o) => o.w.lambda));

  const slope = (
    xz: TslNode,
    foot: TslNode,
    long: TslNode,
    warp: (() => TslNode) | null,
  ): { slope: TslNode; lost: TslNode } => {
    // (in a Fn of its own: the branches need a stack to be built on)
    const r: TslNode = Fn(() => {
      const sxz: TslNode = vec2(0, 0).toVar();
      const lost: TslNode = float(0).toVar();
      [0, 1].forEach((band) => {
        const list = bandOf(band);
        const weight: TslNode = band === 1 ? long : float(1);
        const whole = list.reduce((v, o) => v + (o.w.s * o.w.s) / 2, 0);
        const bandLost: TslNode = weight.mul(weight).mul(whole).toVar();
        If(foot.lessThan(longest(band) / 4).and(on.greaterThan(0.5)), () => {
          let sx: TslNode = float(0);
          let sz: TslNode = float(0);
          let l: TslNode = float(0);
          const bent: TslNode | null = warp ? warp().toVar() : null;
          for (const { i, w } of list) {
            const kept: TslNode = float(1).sub(
              smoothstep(w.lambda / 8, w.lambda / 4, foot),
            );
            const c: TslNode = cos(turn(xz, i, bent)).mul(kept.mul(w.s));
            sx = sx.add(c.mul(w.ux));
            sz = sz.add(c.mul(w.uz));
            l = l.add(
              float(1)
                .sub(kept)
                .mul((w.s * w.s) / 2),
            );
          }
          sxz.addAssign(vec2(sx, sz).mul(weight));
          bandLost.assign(l.mul(weight).mul(weight));
        });
        lost.addAssign(bandLost);
      });
      return vec3(sxz, lost);
    })().toVar();
    return { slope: r.xy, lost: r.z };
  };

  const all = waves.reduce((v, w) => v + w.s * w.s * w.k * w.k, 0);
  const caustic = (
    xz: TslNode,
    footAt: TslNode,
    path: TslNode,
    amp: TslNode,
    long: TslNode,
    warp: (() => TslNode) | null,
  ): TslNode => {
    // the sun's own width (0.53 degrees, 0.0069 rad once refracted) blurs the net on the bed by path * 0.0069: a wave
    // whose lines that blurs away gives the bed only its mean, as one under the pixel does
    return Fn(() => {
      const foot: TslNode = max(footAt, path.mul(SUN_WIDTH)).toVar();
      const out: TslNode = float(1).toVar();
      If(
        foot
          .lessThan(longest(1) / 8)
          .and(amp.greaterThan(1e-3))
          .and(on.greaterThan(0.5)),
        () => {
          const H: TslNode = vec3(0, 0, 0).toVar();
          const held: TslNode = float(0).toVar();
          [1, 0].forEach((band) => {
            const weight: TslNode = band === 1 ? long : float(1);
            If(foot.lessThan(longest(band) / 8), () => {
              let hxx: TslNode = float(0);
              let hzz: TslNode = float(0);
              let hxz: TslNode = float(0);
              let hd: TslNode = float(0);
              const bent: TslNode | null = warp ? warp().toVar() : null;
              for (const { i, w } of bandOf(band)) {
                const kept: TslNode = float(1)
                  .sub(smoothstep(w.lambda / 16, w.lambda / 8, foot))
                  .mul(weight);
                const sn: TslNode = sin(turn(xz, i, bent))
                  .mul(kept)
                  .mul(-w.s * w.k);
                hxx = hxx.add(sn.mul(w.ux * w.ux));
                hzz = hzz.add(sn.mul(w.uz * w.uz));
                hxz = hxz.add(sn.mul(w.ux * w.uz));
                // the share of the Hessian's variance kept (each wave's is (s k)^2 / 2)
                hd = hd.add(kept.mul(kept).mul(w.s * w.s * w.k * w.k));
              }
              H.addAssign(vec3(hxx, hzz, hxz));
              held.addAssign(hd);
            });
          });
          const a: TslNode = path
            .mul(1 - 1 / INDEX)
            .mul(amp)
            .toVar();
          const J: TslNode = float(1)
            .add(a.mul(H.x))
            .mul(float(1).add(a.mul(H.y)))
            .sub(a.mul(a).mul(H.z).mul(H.z));
          const I: TslNode = float(1).div(max(abs(J), FOCUS_FLOOR));
          // the mean at this strength, as the kept waves have it (their share of the Hessian's variance)
          const share: TslNode = sqrt(held.div(all)).toVar();
          const x: TslNode = clamp(
            a.mul(share).mul((MEAN_N - 1) / MEAN_MAX),
            0,
            MEAN_N - 1.001,
          ).toVar();
          const q: TslNode = floor(x);
          const lo: TslNode = float(
            uMean.element(int(q)) as unknown as TslNode,
          );
          const hi: TslNode = float(
            uMean.element(int(q).add(1)) as unknown as TslNode,
          );
          const mean: TslNode = mix(lo, hi, x.sub(q));
          // what is left of the pattern once its waves are under the pixel is its mean
          out.assign(mix(float(1), I.div(mean), share));
        },
      );
      return out;
    })();
  };

  return { mss, update, on, slope, caustic };
}
