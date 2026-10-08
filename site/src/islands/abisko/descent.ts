// The island's descent: the door to the Abisko room.
//
// descend() takes the camera from wherever the orbit is down to the `vantage` view (standing where the
// photograph was taken, looking up at the pine), and by default a bank of cloud rises over the window during
// the last second of the way; the page swaps the room in under it. ascend() is the way back: the cloud thins
// and the camera rises to the orbit it left. `cover: false` is the literal arrival, kept behind that switch:
// the camera simply rests at the vantage, uncovered.
//
// THE PATH
//   The orbit is a point on a sphere about the island's centre; the vantage is a point on a small sphere
//   about the pine. One clock (3.4 s, up to 3.9 s from the far side; eased in and out, zero speed and zero
//   acceleration at both ends) runs every part of that description from the one to the other: the point looked
//   at (the island's centre to the pine), the azimuth (the shorter way round, and ahead of the rest, so the
//   turn is made while the camera is still far and the last metres come straight in), the elevation (behind
//   the rest, so the camera stays over the scrub until it is close), the logarithm of the distance (the island
//   grows evenly), the field of view. Because the camera always looks at a point within the pine's own reach,
//   the pine is in frame all the way; because its distance from that point only falls to the vantage's own, it
//   never comes nearer the pine than the vantage is. If the orbit was turning, the turn is carried into the
//   path and eased out over the first 1.2 s, so nothing stops when the path begins (and the orbit handed back
//   by ascend() is the one that turn ends on). The ground is checked along the path when it is laid, and the
//   path is raised over it in one smooth arch wherever it would come within 1.2 m (on this cut only from the
//   orbit's lowest give). The camera is put there with the rig's free view on every frame, and the orbit is
//   given back with the rig's setView at exactly the pose the ascent ends on.
//
// THE HAND
//   The rig leaves its free view on any press, move or wheel, and has no lock. So while a descent runs, and
//   while the camera rests at the vantage, presses, moves and the wheel over the island's host are stopped on
//   their way down to it (capture listeners on the window; releases pass, so a drag that was under way when
//   the descent began still ends for the rig). Nothing else on the page is touched.
//
// THE CLOUD
//   One sheet fixed to the window, drawn last in the island's own scene, no depth test; not drawn at all
//   while covered() is 0. Two banks and a veil of wisps, in window heights, so it is the same cloud at any
//   size. Each bank is a heap of rounded turrets (domes over scattered points, eight sizes in two readings, on
//   a slow profile of heads along the window) worn at its surface by finer fields, and lit from above by its
//   own density: clear air over a point lights it with the aurora's colour, cloud over it puts it in shade.
//   The far bank is large, soft and slow and leads; the near one is detailed and solid below its surface, so
//   it covers the window; the veil is torn strands in the air just over the near bank. Every field is read in
//   its bank's own frame, so a bank rises as a body, and drifts and folds on its own clock while it holds.
//   While it rises the body keeps a soft modelling; over the last 0.6 s that eases out, and the window ends on
//   exactly BODY, which the engine shows as sRGB 121, 146, 141 (its dither adds one to a channel on some
//   pixels), the same at every minute of the record: the aurora lights only the tops. Coming back, the
//   modelling returns first and the banks part in pieces.
//   Cost: the noise is not computed per pixel. One draw at mount bakes four tileable fields into a 1024 px
//   half-float texture, and a fragment reads it 20 times (far bank 9, near bank 10, veil 1; 11 at tier 3 and
//   up, where the far bank is left out). With the whole window cloud at 4000 x 2400 that is about 1 ms a frame.
import {
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  NoBlending,
  NodeMaterial,
  PlaneGeometry,
  QuadMesh,
  RenderTarget,
  RepeatWrapping,
  RGBAFormat,
  Vector3,
} from 'three/webgpu';
import { Fn, clamp, cos, dot, float, floor, fract, hash, min, mix, mod, positionGeometry, screenSize, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { IslandContext } from '../types';
import type { Env } from './env';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** A free camera: metres in the slab's frame, degrees. */
export interface DescentView {
  position: [number, number, number];
  target: [number, number, number];
  fov?: number;
}

export type DescentPhase = 'orbit' | 'down' | 'rest' | 'up';

export interface Descent {
  /** Down to the vantage; resolves when the window is wholly cloud, or with `cover: false` when the camera rests. */
  descend(o?: { cover?: boolean }): Promise<void>;
  /** The cloud thins and the camera rises to the orbit it left; resolves when the orbit has the camera again. */
  ascend(): Promise<void>;
  /** 0 no cloud (not drawn) ... 1 the window is the even cloud. */
  covered(): number;
  /** For the checks: where the descent is. `path` is 0 on the orbit and 1 at the vantage, by the clock. */
  state(): { phase: DescentPhase; path: number; cover: number };
  /** For the checks: n + 1 rows along the path from the orbit as it stands, or from a given orbit (degrees,
   *  metres): [seconds, x, y, z, metres over the ground, target x, y, z, field of view]. */
  samples(n?: number, from?: { az: number; el: number; dist: number }): number[][];
}

/** The path's length, seconds; and how much longer it is from the far side, where the camera has half a turn
 *  to make on the way (nothing from within 60 degrees of the vantage's side, all of it from straight behind). */
const PATH_S = 3.4;
const TURN_S = 0.5;
/** The cloud begins to rise this long before the camera rests, and has the window this long after it begins. */
const COVER_LEAD_S = 1.0;
const COVER_S = 1.6;
/** Coming back: the cloud is gone this long after it begins to thin; the camera starts up when the descent's
 *  own overlap is left of that. */
const THIN_S = 1.6;
/** A drifting orbit's turn is eased out over this long once the path has begun. */
const DRIFT_OUT_S = 1.2;
/** How the parts run against the clock's eased 0..1: the turn ahead, the elevation behind, the centre ahead. */
const AZ_LEAD = 1.4;
const EL_LAG = 2;
const PIVOT_LEAD = 1.5;
/** The least height over the ground anywhere on the path, metres. */
const MIN_CLEAR = 1.2;

/** The cloud, in window heights. The near bank's edge line runs from below the window to above it. */
const EDGE_0 = -0.62;
const EDGE_1 = 1.5;
/** The edge comes in moving and slows as it fills (1 would be a steady rise). */
const RISE_EASE = 1.5;
/** From this share of the rise the surface's structure eases out, to the even colour at 1. */
const SETTLE_FROM = 0.6;
/** The bank's inside, and so the window when it is covered: linear, before the engine's tone curve. */
const BODY: [number, number, number] = [0.1582, 0.2336, 0.2168];
/** The shade under a turret and in the creases. */
const SHADE: [number, number, number] = [0.0382, 0.0553, 0.0665];
/** How much of the aurora's light a top takes, and how far its colour is pushed toward the curtains' own green
 *  (the light on the ground is the whole sky's; a top faces the curtain over it). */
const SKY_GAIN = 1.3;
const TOP_TINT: [number, number, number] = [0.78, 1.06, 0.86];
/** How much of the surface's wear the body under it keeps while the bank rises. */
const INNER = 0.42;
const NOISE_PX = 1024;

const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
/** Zero speed and zero acceleration at both ends. */
const ease = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** How far a turn of one radian a second carries while it is eased out, seconds. */
const carried = (s: number): number => {
  const x = Math.min(1, Math.max(0, s / DRIFT_OUT_S));
  return DRIFT_OUT_S * (x - x * x * x + (x * x * x * x) / 2);
};
const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** One laid path: every part's start, and the vantage's. */
interface Path {
  pivot0: Vector3;
  pivot1: Vector3;
  az0: number;
  el0: number;
  el1: number;
  ld0: number;
  ld1: number;
  fov0: number;
  fov1: number;
  /** the orbit's own turn when the path began, radians a second */
  w: number;
  /** the turn the path makes, radians */
  dAz: number;
  /** its length, seconds */
  T: number;
  /** an arch over ground that came too near, metres at its crown */
  lift: number;
  /** what the orbit is given back as: degrees and metres, or null when the camera was at a free view */
  orbit: { az: number; el: number; dist: number } | null;
  /** the free view the path left, when it was one */
  free: DescentView | null;
}

// ---- the noise, baked once: r a fractal field, g domes in four sizes, b and a two slow fields. No field's
// finest cell is under 16 texels: a lattice drawn finer than that shows as a grid when the texture is enlarged.
function bakeNode(): N {
  const rnd = (cell: N, period: N, seed: N): N => {
    const c: N = mod(cell.add(period), period);
    return hash(c.x.add(c.y.mul(389)).add(seed.mul(4099)));
  };
  /** Gradient noise on a lattice that repeats every `period` cells. */
  const gradient = Fn(([p, period, seed]: N[]) => {
    const i: N = floor(p);
    const f: N = fract(p);
    const u: N = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10));
    const corner = (ox: number, oy: number): N => {
      const a = rnd(i.add(vec2(ox, oy)), period, seed).mul(Math.PI * 2);
      return dot(vec2(cos(a), sin(a)), f.sub(vec2(ox, oy)));
    };
    return mix(mix(corner(0, 0), corner(1, 0), u.x), mix(corner(0, 1), corner(1, 1), u.x), u.y);
  });
  /** A round dome over one scattered point in every cell: 1 at a top, creased where two domes meet. */
  const domes = Fn(([p, period, seed]: N[]) => {
    const i: N = floor(p);
    const f: N = fract(p);
    let near: N = null;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const c = i.add(vec2(ox, oy));
        const r = vec2(ox, oy).add(vec2(rnd(c, period, seed), rnd(c, period, seed.add(7)))).sub(f);
        const d = dot(r, r);
        near = near ? min(near, d) : d;
      }
    }
    return clamp(near.mul(1.15), 0, 1).oneMinus();
  });
  const fractal = (p: N, period: number, seed: number, octaves: number, gain: number): N => {
    let sum: N = float(0);
    let amp = 1;
    let total = 0;
    for (let k = 0; k < octaves; k++) {
      const s = period * 2 ** k;
      sum = sum.add(gradient(p.mul(s), float(s), float(seed + k * 13)).mul(amp));
      total += amp;
      amp *= gain;
    }
    return sum.div(total).mul(1.3).add(0.5);
  };
  const p = uv();
  const heap = domes(p.mul(6), float(6), float(71))
    .mul(0.52)
    .add(domes(p.mul(12), float(12), float(83)).mul(0.27))
    .add(domes(p.mul(24), float(24), float(97)).mul(0.14))
    .add(domes(p.mul(48), float(48), float(109)).mul(0.07));
  return clamp(vec4(fractal(p, 4, 3, 5, 0.55), heap, fractal(p, 2, 31, 5, 0.5), fractal(p, 3, 57, 5, 0.5)), 0, 1);
}

interface Bank {
  /** how far its edge line stands over the near bank's, and how fast it rises against it */
  lead: number;
  pace: number;
  /** the size of its turrets: larger is finer */
  f: number;
  /** how far the heads stand over the valleys between them, and the turrets over their creases */
  heads: number;
  turrets: number;
  /** from a turret's surface to where the bank is solid */
  depth: number;
  /** how deeply the finer field wears the surface */
  wear: number;
  /** the softness of its outline */
  soft: number;
  alpha: number;
  /** sideways, window heights a second */
  drift: number;
  seed: number;
  /** read the finest field too */
  fine: boolean;
  /** toward the shade, for the far bank */
  dim: number;
}

const FAR: Bank = { lead: 0.2, pace: 0.9, f: 1.7, heads: 0.26, turrets: 0.2, depth: 0.3, wear: 0.55, soft: 0.9, alpha: 0.86, drift: -0.011, seed: 2.3, fine: false, dim: 0.3 };
const NEAR: Bank = { lead: 0, pace: 1, f: 3, heads: 0.22, turrets: 0.16, depth: 0.16, wear: 0.8, soft: 0.2, alpha: 1, drift: 0.02, seed: 0.6, fine: true, dim: 0 };

export function createDescent(ctx: IslandContext, env: Env, vantage: () => DescentView): Descent {
  const { rig, camera } = ctx;
  const lean = env.tier >= 3;

  // ---- the cloud
  const noise = new RenderTarget(NOISE_PX, NOISE_PX, {
    type: HalfFloatType,
    format: RGBAFormat,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
  });
  noise.texture.wrapS = noise.texture.wrapT = RepeatWrapping;
  noise.texture.name = 'abisko cloud noise';
  let baked = false;
  const bake = (): void => {
    baked = true;
    const m = new NodeMaterial();
    m.name = 'abisko cloud noise bake';
    m.fragmentNode = bakeNode();
    m.blending = NoBlending;
    m.depthTest = false;
    m.depthWrite = false;
    const quad = new QuadMesh(m);
    const was = ctx.renderer.getRenderTarget();
    ctx.renderer.setRenderTarget(noise);
    quad.render(ctx.renderer);
    ctx.renderer.setRenderTarget(was);
    m.dispose();
  };

  const uEdge = uniform(-3);
  const uSettle = uniform(1);
  const uThin = uniform(0);
  const uClock = uniform(0);
  const body = vec3(...BODY);
  const shade = vec3(...SHADE);
  const sky = (env.uSkyLight as N).mul(vec3(...TOP_TINT));

  const read = (p: N): N => texture(noise.texture, p);
  /** p turned by a radians and scaled, as texture coordinates. */
  const turn = (p: N, a: number, s: number): N => {
    const c = Math.cos(a) * s;
    const k = Math.sin(a) * s;
    return vec2(p.x.mul(c).sub(p.y.mul(k)), p.x.mul(k).add(p.y.mul(c)));
  };
  // the window in its own heights: x from the middle, y up from the bottom edge
  const P: N = vec2(uv().x.sub(0.5).mul(screenSize.x.div(screenSize.y)), uv().y);

  /** One bank: its opacity, its colour, and for the veil its surface's height over the pixel, its fold and its finest field. */
  const bank = (L: Bank): { a: N; c: N; over: N; fold: N; fine: N } => {
    const edge = uEdge.mul(L.pace).add(L.lead);
    // the bank's own frame: sideways with its drift, up from its edge line
    const q: N = vec2(P.x.add(uClock.mul(L.drift)).add(L.seed * 1.9), P.y.sub(edge));
    // the heads: a slow profile along the window, two sizes, changing slowly
    const hA = read(vec2(q.x.mul(0.15 * L.f).add(L.seed * 0.37), uClock.mul(0.0035).add(0.29 + L.seed * 0.13))).b;
    const hB = read(vec2(q.x.mul(0.34 * L.f).add(L.seed * 0.71), uClock.mul(-0.005).add(0.61 + L.seed * 0.07))).a;
    const top = smoothstep(0.3, 0.7, hA.mul(0.6).add(hB.mul(0.4))).sub(0.5).mul(L.heads);
    // the fold: every field below is read a little off its place, by a slow field that itself moves
    const slow = read(turn(q, 0.45 + L.seed, 0.1 * L.f).add(vec2(uClock.mul(0.004), L.seed * 0.53)));
    const fold = slow.zw.sub(0.5).mul(0.55 / L.f);
    // where the thinning opens first: a broad field, so the bank parts in pieces
    const part = smoothstep(0.25, 0.75, slow.x);
    const fine = L.fine ? read(turn(q.add(fold), -0.8 + L.seed, 1.45 * L.f).add(vec2(L.seed, uClock.mul(0.014)))) : null;

    /** The density dy above the pixel, and the surface's height over that point. */
    const at = (dy: number): { d: N; rel: N } => {
      const p = vec2(q.x, q.y.add(dy)).add(fold);
      const heap = read(turn(p, -0.35 + L.seed, 0.135 * L.f).add(vec2(L.seed * 0.43, uClock.mul(-0.006)))).y;
      const puff = read(turn(p.add(fold.mul(0.6)), 2.3 + L.seed, 0.66 * L.f).add(vec2(0.37 + L.seed, uClock.mul(-0.011)))).y;
      // window heights, positive inside the bank: the heads, and on them turrets of two sizes
      const rel = top.add(heap.sub(0.62).mul(L.turrets)).add(puff.sub(0.62).mul(L.turrets * 0.45)).sub(q.y).sub(dy);
      const wisp = read(turn(p, 1.1 + L.seed, 0.27 * L.f).add(vec2(L.seed * 0.21, uClock.mul(0.009)))).x;
      const n = fine ? wisp.mul(0.48).add(fine.x.mul(0.22)).add(fine.y.mul(0.3)) : wisp.mul(0.6).add(puff.mul(0.4));
      // the finer field wears the surface hardest, the body under it less, the clear air above not at all
      const worn = mix(INNER, 1, smoothstep(L.depth * 0.5, L.depth * 2.2, rel).oneMinus()).mul(smoothstep(-0.9 * L.depth, 0.15 * L.depth, rel));
      const core = smoothstep(-0.1 * L.depth, L.depth, rel);
      const d = core
        .add(n.sub(0.56).mul(L.wear * 1.5).mul(worn).mul(uSettle))
        .sub(uThin.mul(2.2).mul(float(1).sub(part.mul(0.6))));
      return { d, rel };
    };
    const here = at(0);
    const above = at(0.07 / L.f);
    const a = smoothstep(0.5 - 0.45 * L.soft, 0.5 + 0.45 * L.soft, here.d).mul(L.alpha);
    // light from above: 0.5 inside the bank, more where the air over the point is clearer, less under cloud;
    // a turret's crown is lighter than its foot; and broad lighter and darker reaches run through the body, so
    // its inside is not one tone until it settles
    const crown = smoothstep(0, L.depth * 3.5, here.rel).oneMinus().mul(0.12).mul(uSettle);
    const lit = here.d.sub(above.d).mul(1.25).add(crown).add(slow.x.sub(0.5).mul(0.4).mul(uSettle)).add(0.5);
    // the lit side has a knee and no ceiling, so a broad crown keeps its modelling
    const bright = body.mul(0.55).add(sky.mul(SKY_GAIN));
    const up = lit.mul(2).sub(1).max(0);
    let c: N = mix(mix(shade, body, clamp(lit.mul(2), 0, 1)), bright, up.div(up.add(1)));
    if (L.dim > 0) c = mix(c, shade.add(sky.mul(0.06)), L.dim);
    return { a, c, over: here.rel, fold, fine };
  };

  const near = bank(NEAR);
  // the veil: thin torn streaks in the air just over the near bank's surface, running ahead of it
  const veilQ: N = vec2(P.x.add(uClock.mul(0.045)), P.y.sub(uEdge)).add(near.fold.mul(2.2));
  const streak = read(vec2(veilQ.x.mul(0.27).add(veilQ.y.mul(0.11)), veilQ.y.mul(0.5).sub(veilQ.x.mul(0.07)).add(uClock.mul(0.012)))).x;
  const band = smoothstep(-0.4, -0.04, near.over).mul(smoothstep(-0.03, 0.12, near.over).oneMinus());
  // broken into strands by the near bank's finest field (already read)
  const strands = near.fine ? smoothstep(0.28, 0.72, near.fine.x) : float(0.6);
  const veilA = smoothstep(0.5, 0.8, streak).mul(strands).mul(band).mul(0.62).mul(uSettle).mul(uThin.oneMinus());
  const veilC = mix(body, body.mul(0.55).add(sky.mul(SKY_GAIN)), 0.35);

  // far bank, veil, near bank, one over the other
  let rgb: N = veilC.mul(veilA);
  let alpha: N = veilA;
  if (!lean) {
    const far = bank(FAR);
    rgb = veilC.mul(veilA).add(far.c.mul(far.a).mul(veilA.oneMinus()));
    alpha = veilA.add(far.a.mul(veilA.oneMinus()));
  }
  rgb = near.c.mul(near.a).add(rgb.mul(near.a.oneMinus()));
  alpha = near.a.add(alpha.mul(near.a.oneMinus()));

  const material = new MeshBasicNodeMaterial();
  material.name = 'abisko cloud cover';
  // fixed to the window: the sheet's corners are the window's, whatever the camera
  material.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
  material.colorNode = rgb.div(alpha.max(1e-4));
  material.opacityNode = alpha;
  material.transparent = true;
  material.depthTest = false;
  material.depthWrite = false;
  material.side = DoubleSide;
  material.fog = false;
  const cloud = new Mesh(new PlaneGeometry(2, 2), material);
  cloud.name = 'abisko cloud cover';
  cloud.frustumCulled = false;
  cloud.renderOrder = ctx.order.afterWater + 100;
  ctx.world.add(cloud);
  // drawn (clear) for the island's first two frames, so its program is ready before the first descent
  let warm = 2;

  // ---- the path
  const P1 = new Vector3();
  const T1 = new Vector3();
  const tmp = new Vector3();
  const ground = (x: number, z: number): number => {
    const hw = ctx.slab.width / 2;
    const hd = ctx.slab.depth / 2;
    const g = ctx.heightAt(Math.min(hw, Math.max(-hw, x)), Math.min(hd, Math.max(-hd, z)));
    return Number.isFinite(g) ? g : 0;
  };

  const at = { position: [0, 0, 0] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 0 };
  /** The camera s seconds along a path. */
  const pose = (p: Path, s: number, out = at): typeof at => {
    const u = ease(s / p.T);
    const az = p.az0 + p.w * carried(s) + p.dAz * (1 - Math.pow(1 - u, AZ_LEAD));
    const el = p.el0 + (p.el1 - p.el0) * Math.pow(u, EL_LAG);
    const dist = Math.exp(p.ld0 + (p.ld1 - p.ld0) * u);
    const k = 1 - Math.pow(1 - u, PIVOT_LEAD);
    const tx = p.pivot0.x + (p.pivot1.x - p.pivot0.x) * k;
    const ty = p.pivot0.y + (p.pivot1.y - p.pivot0.y) * k;
    const tz = p.pivot0.z + (p.pivot1.z - p.pivot0.z) * k;
    const c = Math.cos(el);
    const arch = Math.sin(Math.PI * u * u * u);
    out.position[0] = tx + dist * Math.sin(az) * c;
    out.position[1] = ty + dist * Math.sin(el) + p.lift * arch * arch;
    out.position[2] = tz + dist * Math.cos(az) * c;
    out.target[0] = tx;
    out.target[1] = ty;
    out.target[2] = tz;
    out.fov = p.fov0 + (p.fov1 - p.fov0) * u;
    return out;
  };

  /** Lay a path to the vantage from an orbit (radians, metres, about a centre), turning w radians a second. */
  const lay = (pivot0: Vector3, az0: number, el0: number, dist0: number, fov0: number, w: number): Path => {
    const v = vantage();
    P1.fromArray(v.position);
    T1.fromArray(v.target);
    tmp.copy(P1).sub(T1);
    const dist1 = tmp.length();
    const az1 = Math.atan2(tmp.x, tmp.z);
    // the turn runs from where the eased-out drift leaves the orbit, the shorter way; from straight behind,
    // the way the orbit was already turning
    const azB = az0 + w * carried(DRIFT_OUT_S);
    let dAz = wrap(az1 - azB);
    if (Math.abs(dAz) > Math.PI * 0.94 && w !== 0 && Math.sign(dAz) !== Math.sign(w)) dAz += Math.sign(w) * 2 * Math.PI;
    const p: Path = {
      pivot0: pivot0.clone(),
      pivot1: T1.clone(),
      az0,
      el0,
      el1: Math.asin(tmp.y / dist1),
      ld0: Math.log(dist0),
      ld1: Math.log(dist1),
      fov0,
      fov1: v.fov ?? fov0,
      w,
      dAz,
      T: PATH_S + TURN_S * smooth((Math.abs(dAz) - Math.PI / 3) / ((Math.PI * 2) / 3)),
      lift: 0,
      orbit: null,
      free: null,
    };
    // the ground under the path: one arch over anything that comes too near (its crown late, where the path is low)
    const probe = { position: [0, 0, 0] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 0 };
    let lift = 0;
    for (let i = 1; i < 64; i++) {
      const s = (i / 64) * p.T;
      pose(p, s, probe);
      const short = ground(probe.position[0], probe.position[2]) + MIN_CLEAR - probe.position[1];
      if (short <= 0) continue;
      const u = ease(s / p.T);
      const arch = Math.sin(Math.PI * u * u * u);
      lift = Math.max(lift, Math.min(30, short / Math.max(0.02, arch * arch)));
    }
    p.lift = lift;
    return p;
  };

  // ---- the state
  let phase: DescentPhase = 'orbit';
  let path: Path | null = null;
  /** seconds along the path */
  let along = 0;
  /** the cloud's rise 0..1, and its thinning 0..1 on the way back */
  let rise = 0;
  let thin = 0;
  let wantCover = false;
  /** on the way back, how long the camera waits under the thinning cloud */
  let wait = 0;
  let lastT = -1;
  let lastAz = rig.az;
  /** the orbit's own turn, radians a second, as last seen */
  let turning = 0;
  const waiters: { done: () => boolean; resolve: () => void }[] = [];
  const when = (done: () => boolean): Promise<void> =>
    new Promise((resolve) => {
      if (done()) resolve();
      else waiters.push({ done, resolve });
    });
  const release = (all = false): void => {
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (all || waiters[i].done()) waiters.splice(i, 1)[0].resolve();
    }
  };

  const place = (): void => {
    if (!path) return;
    const v = pose(path, along);
    rig.setFree(v.position, v.target, v.fov);
  };

  const showCloud = (): void => {
    if (warm > 0) return;
    const on = rise > 0;
    if (cloud.visible !== on) cloud.visible = on;
    if (!on) return;
    uEdge.value = EDGE_0 + (EDGE_1 - EDGE_0) * (1 - Math.pow(1 - rise, RISE_EASE));
    uSettle.value = Math.max(1 - smooth((rise - SETTLE_FROM) / (1 - SETTLE_FROM)), smooth(thin / 0.3));
    // the structure comes back first, then the bank parts over the rest of the time
    uThin.value = Math.pow(thin, 1.2);
  };

  const begin = (): void => {
    camera.getWorldDirection(tmp);
    if (rig.isFree) {
      // a free view (the lab's): its own point on a sphere about a point straight ahead of it
      const v = vantage();
      const d = Math.max(2, camera.position.distanceTo(T1.fromArray(v.target)));
      const pivot = camera.position.clone().addScaledVector(tmp, d);
      path = lay(pivot, Math.atan2(-tmp.x, -tmp.z), Math.asin(Math.min(1, Math.max(-1, -tmp.y))), d, camera.fov, 0);
      path.free = { position: camera.position.toArray(), target: pivot.toArray(), fov: camera.fov };
    } else {
      const w = Math.min(0.5, Math.max(-0.5, turning));
      const pivot = camera.position.clone().addScaledVector(tmp, rig.dist);
      path = lay(pivot, rig.az, rig.el, rig.dist, camera.fov, w);
    }
    along = 0;
    phase = 'down';
    ctx.requestFrame();
  };

  /** The camera rests at the vantage: the path from here on is the one back, to where the drift was eased out. */
  const rest = (): void => {
    if (!path) return;
    path.az0 += path.w * carried(DRIFT_OUT_S);
    path.w = 0;
    if (!path.free) path.orbit = { az: (path.az0 * 180) / Math.PI, el: (path.el0 * 180) / Math.PI, dist: Math.exp(path.ld0) };
    phase = 'rest';
  };

  const handBack = (): void => {
    if (path?.orbit) rig.setView(path.orbit);
    else if (path?.free) rig.setFree(path.free.position, path.free.target, path.free.fov);
    lastAz = rig.az;
    turning = 0;
    path = null;
    phase = 'orbit';
    ctx.requestFrame();
  };

  const stop = ctx.onFrame((_dt, t) => {
    // island seconds since the last frame: none while the island is paused
    const step = lastT < 0 ? 0 : Math.max(0, t - lastT);
    lastT = t;
    if (!baked) bake();
    if (warm > 0) {
      if (--warm === 0) cloud.visible = false;
      // a still tier may draw one frame and stop: ask for the one that takes the sheet out again
      else if (ctx.governor.spec.still) ctx.requestFrame();
    }

    if (phase === 'orbit') {
      if (rig.isFree) turning = 0;
      else if (step > 0) {
        // a jump (setView from the page) is not a turn
        const w = (rig.az - lastAz) / step;
        turning = Math.abs(w) > 4 ? 0 : w;
      }
      lastAz = rig.az;
      return;
    }
    if (phase === 'down') {
      const T = path ? path.T : PATH_S;
      along = Math.min(T, along + step);
      if (wantCover && along >= T - COVER_LEAD_S) rise = Math.min(1, rise + step / COVER_S);
      place();
      if (along >= T) rest();
    } else if (phase === 'rest') {
      if (wantCover && rise < 1) rise = Math.min(1, rise + step / COVER_S);
      // a release let through to the rig takes it off the free view: put it back before the frame is drawn
      if (!rig.isFree) place();
    } else {
      if (rise > 0) {
        thin = Math.min(1, thin + step / THIN_S);
        if (thin >= 1) {
          rise = 0;
          thin = 0;
        }
      }
      wait -= step;
      if (wait <= 0) along = Math.max(0, along - step);
      place();
      if (along <= 0 && rise === 0) handBack();
    }
    if (rise > 0) uClock.value += step;
    showCloud();
    release();
    // a still tier draws only when asked: ask while anything here is moving
    if (ctx.governor.spec.still && (phase === 'down' || phase === 'up' || (rise > 0 && rise < 1))) ctx.requestFrame();
  });

  // ---- the hand: nothing reaches the rig while the camera is off the orbit
  const overIsland = (e: Event): boolean => {
    const canvas = ctx.renderer.domElement;
    const host = canvas.parentElement ?? canvas;
    return e.target instanceof Node && host.contains(e.target);
  };
  const hold = (e: Event): void => {
    if (phase === 'orbit' || !overIsland(e)) return;
    e.stopPropagation();
    if (e.type === 'wheel' && e.cancelable) e.preventDefault();
  };
  const held = ['pointerdown', 'pointermove', 'wheel'] as const;
  for (const type of held) window.addEventListener(type, hold, { capture: true, passive: false });

  ctx.onDispose(() => {
    stop();
    for (const type of held) window.removeEventListener(type, hold, { capture: true });
    noise.dispose();
    // nobody is left waiting on an island that has gone
    release(true);
    phase = 'orbit';
    path = null;
  });

  const descent: Descent = {
    descend(o = {}) {
      const cover = o.cover !== false;
      if (phase === 'up') return when(() => phase === 'orbit').then(() => descent.descend(o));
      if (phase === 'orbit') {
        wantCover = cover;
        begin();
      } else if (cover) wantCover = true;
      if (wantCover) ctx.requestFrame();
      const covering = wantCover;
      return when(() => phase === 'rest' && (!covering || rise >= 1));
    },
    ascend() {
      if (phase === 'orbit') return Promise.resolve();
      if (phase === 'down') return when(() => phase === 'rest' && (!wantCover || rise >= 1)).then(() => descent.ascend());
      if (phase === 'rest') {
        // the descent's own overlap, the other way: the camera starts up while the last of the cloud thins
        wait = rise > 0 ? Math.max(0, THIN_S - COVER_LEAD_S) : 0;
        wantCover = false;
        phase = 'up';
        ctx.requestFrame();
      }
      return when(() => phase === 'orbit');
    },
    covered: () => (thin > 0 ? rise * (1 - thin) : rise),
    state: () => ({ phase, path: path ? along / path.T : 0, cover: thin > 0 ? rise * (1 - thin) : rise }),
    samples(n = 64, from) {
      let p: Path;
      if (from) {
        const t = ctx.def.camera?.target ?? [0, 0, 0];
        p = lay(new Vector3(t[0], t[1], t[2]), (from.az * Math.PI) / 180, (from.el * Math.PI) / 180, from.dist, ctx.def.camera?.fov ?? camera.fov, 0);
      } else if (path) p = path;
      else {
        camera.getWorldDirection(tmp);
        p = lay(camera.position.clone().addScaledVector(tmp, rig.dist), rig.az, rig.el, rig.dist, camera.fov, 0);
      }
      const rows: number[][] = [];
      const v = { position: [0, 0, 0] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 0 };
      for (let i = 0; i <= n; i++) {
        const s = (i / n) * p.T;
        pose(p, s, v);
        rows.push([s, ...v.position, v.position[1] - ground(v.position[0], v.position[2]), ...v.target, v.fov]);
      }
      return rows;
    },
  };
  return descent;
}
