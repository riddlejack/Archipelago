// The island's cover: the bank of cloud that closes over the descent (the manual in types.ts, DESCENT).
//
// The engine flies the camera from the orbit to where he stood (def.ts, `descent`) and calls `cover(progress)`
// on every frame of the flight, progress 0 to 1 on its clock; on the way back the same numbers run down from 1
// to 0. The cloud is a pure function of that number: from RISE_FROM it rises from below the window and at 1 it has
// the whole window, the even colour COVER_SRGB, which is `descent.colour`. There the engine lays that colour over
// the canvas and the page hands it to the room, which opens under the same colour. Coming back, the same rise runs
// backwards: the bank sinks out of the window as the camera climbs out of it, its modelling returning first.
// (Night one's own path and clock, descend() and ascend() here, gave way to the engine's flight on October 8.)
//
// THE CLOUD
//   One sheet fixed to the window, drawn last in the island's own scene, no depth test; not drawn at all
//   while covered() is 0. Two banks and a veil of wisps, in window heights, so it is the same cloud at any
//   size. Each bank is a heap of rounded turrets (domes over scattered points, eight sizes in two readings, on
//   a slow profile of heads along the window) worn at its surface by finer fields, and lit from above by its
//   own density: clear air over a point lights it with the aurora's colour, cloud over it puts it in shade.
//   The far bank is large, soft and slow and leads; the near one is detailed and solid below its surface, so
//   it covers the window; the veil is torn strands in the air just over the near bank. Every field is read in
//   its bank's own frame, so a bank rises as a body, and drifts and folds on its own clock while it shows.
//   While it rises the body keeps a soft modelling; over the last share of the rise that eases out, and the
//   window ends on exactly BODY, the same at every minute of the record (the aurora lights only the tops).
//   BODY is COVER_SRGB taken back through the engine's tone curve at the island's exposure (renderer.ts,
//   beforeToneMapping), so the canvas under the engine's layer is the layer's colour.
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
} from 'three/webgpu';
import { Fn, clamp, cos, dot, float, floor, fract, hash, min, mix, mod, positionGeometry, screenSize, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { beforeToneMapping } from '../renderer';
import type { IslandContext } from '../types';
import type { Env } from './env';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The window at progress 1, as shown (the director's ruling: the room's own join), and as `descent.colour`. */
export const COVER_SRGB: [number, number, number] = [121, 146, 141];
export const COVER_HEX = '#79928d';

export interface Cover {
  /** The engine's call (descent.cover): progress 0 to 1 on its clock, either way. */
  cover(progress: number): void;
  /** 0 no cloud (not drawn) ... 1 the window is the even cloud. */
  covered(): number;
  /** For the checks: the progress last given, and the cloud's rise from it. */
  state(): { progress: number; cover: number };
}

/** The share of the descent's clock before the cloud begins to rise. It rises from below the window, so it
 *  shows from about 0.65 (the last third of the flight), has the whole window from about 0.91, as the camera
 *  comes down to standing height before the pine, and is even at 1. */
const RISE_FROM = 0.62;
/** The cloud, in window heights. The near bank's edge line runs from below the window to above it. */
const EDGE_0 = -0.62;
const EDGE_1 = 1.5;
/** The edge comes in moving and slows to rest as it fills (1 would be a steady rise). */
const RISE_EASE = 1.5;
/** From this share of the rise the surface's structure eases out, to the even colour at 1. */
const SETTLE_FROM = 0.6;
/** The shade under a turret and in the creases: linear, before the engine's tone curve. */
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

export function createCover(ctx: IslandContext, env: Env): Cover {
  const lean = env.tier >= 3;
  // the bank's inside, and so the window when it is covered: COVER_SRGB before the engine's tone curve
  const BODY = beforeToneMapping(COVER_SRGB, ctx.exposure);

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
      const d = core.add(n.sub(0.56).mul(L.wear * 1.5).mul(worn).mul(uSettle));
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
  const veilA = smoothstep(0.5, 0.8, streak).mul(strands).mul(band).mul(0.62).mul(uSettle);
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

  // ---- the rise, from the engine's progress
  let progress = 0;
  let rise = 0;
  const show = (): void => {
    if (warm > 0) return;
    const on = rise > 0;
    if (cloud.visible !== on) cloud.visible = on;
    if (!on) return;
    uEdge.value = EDGE_0 + (EDGE_1 - EDGE_0) * (1 - Math.pow(1 - rise, RISE_EASE));
    uSettle.value = 1 - smooth((rise - SETTLE_FROM) / (1 - SETTLE_FROM));
  };

  let lastT = -1;
  const stop = ctx.onFrame((_dt, t) => {
    // island seconds since the last frame: none while the island is paused
    const step = lastT < 0 ? 0 : Math.max(0, t - lastT);
    lastT = t;
    if (!baked) bake();
    if (warm > 0) {
      if (--warm === 0) show();
      // a still tier may draw one frame and stop: ask for the one that takes the sheet out again
      else if (ctx.governor.spec.still) ctx.requestFrame();
    }
    // the banks drift and fold on their own clock while they show
    if (rise > 0) uClock.value += step;
  });
  ctx.onDispose(() => {
    stop();
    noise.dispose();
  });

  return {
    cover(p) {
      progress = Math.min(1, Math.max(0, p));
      rise = Math.min(1, Math.max(0, (progress - RISE_FROM) / (1 - RISE_FROM)));
      show();
    },
    covered: () => rise,
    state: () => ({ progress, cover: rise }),
  };
}
