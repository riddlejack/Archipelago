// Rock detail for every island (night of November 6-7, 2026; Jack's E13: "some level of randomness generated or some
// like dynamic texture that could apply to the side of the mountain so that the rock everywhere was more intricate
// instead of just smooth ... without tanking performance"; the method and its sources are in the lane's research,
// Portfolio/builds/ground-and-rock-2026-11-06/E13-research.md).
//
// One tile a set (pipeline/rock_detail_tile.py: the photographed set's height recovered from its normal map, packed as
// its slopes, its height and a cavity term), laid three ways at once so that no copy of it can be found:
//  - biplanar (Quilez): the two projections a face most looks along, never the third, each weighted to nothing before
//    it hands over, so a face takes at most two reads where triplanar takes three;
//  - hex-tiled (Mikkelsen 2022, "Practical Real-Time Hex-Tiling"): the plane cut into hexagons about a lattice's
//    corners, each corner reading the tile shifted and turned by its own hash, the three nearest blended with weights
//    to the 7th (so most of a cell is one read) and any read under 4% of the blend skipped. A turned copy of a slope is
//    turned back before it is summed, which a normal map cannot do but slopes can: the slope is linear, so the blend is
//    the slope of the blended height;
//  - at two sizes, the finer let go as the pixel's footprint grows past its grain.
// The slopes bend the caller's normal by Mikkelsen's surface gradient (no tangents: each projection's slope is put
// back in the world's axes), and the cavity darkens the hollows.
//
// Tier A as above; tier B (the governor's tier 2): the major projection only and no hexagons, one read a size, each
// size turned by a fixed angle so the two do not line up. Off at tier 3 and up (the caller's uniform).
import * as THREE from 'three/webgpu';
import { Fn, If, abs, float, fract, max, pow, property, saturate, select, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { hash2, hexTaps } from './abisko/stochastic';
import { pixelFoot } from './footprint';
import { loadTexture } from './textures';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface RockTile {
  tex: THREE.Texture;
  /** the slope a channel's full swing stands for: slope = (c * 2 - 1) * K */
  K: number;
  /** RMS slope of the tile as packed (strengths are set against it) */
  rms: number;
  name: string;
}

const BASE = () => `${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/_rock`;

/** A rock detail tile (site/public/_islands/_rock/<set>.webp and .json), or null where it is not there. */
export async function loadRockTile(set: string, anisotropy = 4): Promise<RockTile | null> {
  try {
    const meta = await fetch(`${BASE()}/${set}.json`).then((r) => (r.ok ? r.json() : null));
    if (!meta) return null;
    const tex = await loadTexture(`${BASE()}/${set}.webp`, { colorSpace: THREE.NoColorSpace, preview: false, anisotropy, name: `rock detail ${set}` });
    return { tex, K: meta.K, rms: meta.rmsSlope, name: set };
  } catch {
    return null;
  }
}

/** The governor's say (one per material): 1 tier A, 0.5 tier B, 0 none. Set it from ctx.governor (`rockDetailTier`). */
export function detailTierUniform(): N {
  return uniform(1);
}

/** What the governor's tier gives the detail: tier 0 and 1 the whole of it, tier 2 the cheap one, tier 3 and up none. */
export function rockDetailTier(tier: number): number {
  return tier <= 1 ? 1 : tier === 2 ? 0.5 : 0;
}

export interface RockDetailIn {
  /** world position and the unit world normal to bend */
  p: N;
  n: N;
  /** dFdx and dFdy of p, taken outside any branch (sand.ts, tapWhere's rule) */
  dpx: N;
  dpy: N;
  tile: RockTile;
  /** metres a tile, finest first (one size or two) */
  sizes: number[];
  /** the RMS slope wanted at each size where it is whole */
  slope: number[];
  /** the cavity's darkening at each size (0..1 of the albedo at the deepest hollow) */
  cavity: number[];
  /** 1: the major plane alone at every tier (the cheaper read, for broad ground); default 2 at tier A */
  planes?: 1 | 2;
  /** 0..1 how much of the detail this pixel takes; 0 reads nothing */
  shows: N;
  /** detailTierUniform() */
  tier: N;
  salt?: number;
  /** a size is whole while this share of a tile spans 3 pixels, and its reads stop by 1.4 (default 1/24) */
  grain?: number;
}

export interface RockDetailOut {
  /** the surface gradient in world axes, to bend a normal with `bend` */
  grad: N;
  /** an albedo multiplier about 1 (the hollows darker) */
  tone: N;
}

const CELL = 1.0; // the hex lattice's spacing in tiles: each cell shows about a tile (fewer borders, fewer double reads)
const MIN_W = 0.05;

/** The slope (in the plane's own u, v) and the cavity of one size on one plane, hex-tiled: vec4(du, dv, cavity, 0). */
function hexRead(t: RockTile, uv: N, gx: N, gy: N, salt: number): N {
  return Fn(() => {
    const acc = property('vec4');
    acc.assign(vec4(0));
    const T = hexTaps(uv.div(CELL));
    const w = T.w.map((x: N) => pow(max(x, 0), 7));
    const sum = w[0].add(w[1]).add(w[2]).max(1e-6);
    for (let i = 0; i < 3; i++) {
      const wi = w[i].div(sum).toVar();
      If(wi.greaterThan(MIN_W), () => {
        const h = hash2(T.ids[i], salt);
        // (the turn from the same hash, as a unit vector: no sine or cosine)
        const rv = vec2(fract(h.x.mul(13.71).add(h.y.mul(7.29))), fract(h.y.mul(11.3).add(h.x.mul(5.17)))).mul(2).sub(1);
        const rn = rv.div(rv.length().max(1e-3));
        const c = rn.x, s = rn.y;
        const cen = T.at[i].mul(CELL);
        const d = uv.sub(cen);
        const rot = (v: N): N => (vec2 as N)(c.mul(v.x).sub(s.mul(v.y)), s.mul(v.x).add(c.mul(v.y)));
        const tap = texture(t.tex, rot(d).add(cen).add(h)).grad(rot(gx), rot(gy));
        const sl = tap.xy.mul(2).sub(1).mul(t.K);
        // (back from the turned copy's axes: the transpose of the turn)
        const g = vec2(c.mul(sl.x).add(s.mul(sl.y)), s.negate().mul(sl.x).add(c.mul(sl.y)));
        acc.addAssign(vec4(g, tap.w.sub(0.5).mul(2), 1).mul(wi));
      });
    }
    return acc.div(acc.w.max(1e-6));
  })();
}

/** One plain read (tier B): the tile turned by a fixed angle. */
function plainRead(t: RockTile, uv: N, gx: N, gy: N, angle: number): N {
  const c = Math.cos(angle), s = Math.sin(angle);
  const rot = (v: N) => vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)));
  const tap = texture(t.tex, rot(uv)).grad(rot(gx), rot(gy));
  const sl = tap.xy.mul(2).sub(1).mul(t.K);
  return vec4(sl.x.mul(c).add(sl.y.mul(s)), sl.x.mul(-s).add(sl.y.mul(c)), tap.w.sub(0.5).mul(2), 1);
}

/** A plane's (u, v) of a world vector: plane 0 looks along x (u = z, v = y), 1 along y (u = x, v = z), 2 along z (u = x, v = y). */
const uvOf = (k: N, v: N) => select(k.lessThan(0.5), v.zy, select(k.lessThan(1.5), v.xz, v.xy));
/** And a plane's slope back in the world's axes. */
const worldOf = (k: N, g: N) => select(k.lessThan(0.5), vec3(0, g.y, g.x), select(k.lessThan(1.5), vec3(g.x, 0, g.y), vec3(g.x, g.y, 0)));
const axisOf = (k: N, a: N) => select(k.lessThan(0.5), a.x, select(k.lessThan(1.5), a.y, a.z));

export function rockDetail(i: RockDetailIn): RockDetailOut {
  const salt = i.salt ?? 1;
  const grainK = i.grain ?? 1 / 24;
  const out = Fn(() => {
    const P = property('vec3'), Nn = property('vec3'), DX = property('vec3'), DY = property('vec3');
    const res = property('vec4'); // the world gradient, and the cavity's darkening
    P.assign(i.p);
    Nn.assign(i.n);
    DX.assign(i.dpx);
    DY.assign(i.dpy);
    res.assign(vec4(0));
    const shows = float(i.shows).toVar();
    If(shows.greaterThan(0).and(i.tier.greaterThan(0)), () => {
      const foot = pixelFoot(DX, DY).max(1e-5);
      // a size is whole while its grain spans 3 pixels and gone by 1.4 (so the read is skipped beyond)
      const seen = i.sizes.map((s) => smoothstep(1.4, 3.0, float(s * grainK).div(foot)).toVar());
      // the planes: the axis the face most looks along, and the next; each weighted to nothing before it hands over
      // (Quilez's remap: the second plane's |n| is under 1/sqrt 3 wherever it would change places with the third)
      const a = abs(Nn);
      const ma = select(a.x.greaterThan(a.y).and(a.x.greaterThan(a.z)), float(0), select(a.y.greaterThan(a.z), float(1), float(2))).toVar();
      const mi = select(a.x.lessThan(a.y).and(a.x.lessThan(a.z)), float(0), select(a.y.lessThan(a.z), float(1), float(2)));
      const me = select(mi.equal(ma), ma.add(1).mod(3), float(3).sub(ma).sub(mi)).toVar();
      const wOf = (k: N) => pow(saturate(axisOf(k, a).sub(0.5773).div(1 - 0.5773)), 4);
      const w0 = wOf(ma), w1 = wOf(me);
      const ws = w0.add(w1).max(1e-5);
      const wa = w0.div(ws).toVar(), wb = w1.div(ws).toVar();
      // (1 tier A; 0.75 both planes without the hexagons, a lab step between; 0.5 tier B)
      const tierA = i.tier.greaterThan(0.9);
      const twoPlanes = i.tier.greaterThan(0.6);
      // tier B: the major plane alone
      if (i.planes === 1) {
        wa.assign(1);
        wb.assign(0);
      } else {
        If(twoPlanes.not(), () => {
          wa.assign(1);
          wb.assign(0);
        });
      }
      const plane = (kp: N, wk: N, pi: number) => {
        If(wk.greaterThan(0.03), () => {
          const uvW = uvOf(kp, P), gxW = uvOf(kp, DX), gyW = uvOf(kp, DY);
          for (let si = 0; si < i.sizes.length; si++) {
            const size = i.sizes[si];
            const amp = i.slope[si] / Math.max(i.tile.rms, 1e-3);
            If(seen[si].greaterThan(0), () => {
              const uv = uvW.div(size), gx = gxW.div(size), gy = gyW.div(size);
              const r = property('vec4');
              If(tierA, () => {
                r.assign(hexRead(i.tile, uv, gx, gy, salt * 31 + si * 7 + pi * 3));
              }).Else(() => {
                r.assign(plainRead(i.tile, uv, gx, gy, 0.7 + si * 1.9));
              });
              const kw = seen[si].mul(wk);
              // (a size's slope is per tile; the world's is per metre: the height scales with the tile, so the slope does not)
              res.addAssign(vec4(worldOf(kp, r.xy.mul(amp)), r.z.mul(i.cavity[si])).mul(kw));
            });
          }
        });
      };
      plane(ma, wa, 0);
      plane(me, wb, 1);
      res.mulAssign(shows);
    });
    return res;
  })();
  return { grad: out.xyz, tone: float(1).add(out.w.min(0).mul(1)).add(out.w.max(0).mul(0.35)) };
}

/** The normal bent by a surface gradient (Mikkelsen 2020): n - (g - n (n . g)), normalized. */
export function bend(n: N, g: N): N {
  return n.sub(g.sub(n.mul(n.dot(g)))).normalize();
}
