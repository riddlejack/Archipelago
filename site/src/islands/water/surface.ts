// The water's surface and its look (step 3b): one grid mesh over the solver's domain, a vertex per cell, lifted
// to eta in the vertex stage, and shaded as water: what lies under it seen through a column that takes red
// first, the sky mirrored by Fresnel's rule, the sun's glint, wind ripples that ride the flow.
//
// The waterline. A dry cell holds eta == zb, so a mesh lifted to eta alone would lie on the sand as a skin and
// meet it in a sawtooth. Instead:
//   a wet vertex stands at its eta; a dry vertex beside wet cells stands at their mean level (inside the
//   ground, where the depth test hides it), so the sheet runs level into the beach and the ground itself cuts it;
//   the pixel's level is the wet vertices' own (dry ones carry no weight), and its depth is that level less the
//   ground at the pixel, read from the island's heights at their full resolution;
//   coverage fades in between 4 mm and 4 cm of that depth, so the sheet is gone before it meets the ground.
//
// The picture, per pixel (all in scene-linear light, before the tone curve):
//   out = (under * mix(1, T (1 - F), cover) + cover * (scatter + F * sky + glint)) * (1 - foam) + foam * white
//   T        exp(-absorption * L), per channel (Beer-Lambert). L is the light's path in the water: down from
//            the sun and back up to the eye, depth * (1 / cos(sun, refracted) + 1 / cos(view, refracted)).
//            The depth is the solver's own, exact over the ground: level less the heights under the pixel.
//   scatter  deep * E * (1 - T): what the column itself sends back, building toward the deep colour as the bed
//            is lost. E is the light arriving: the sun through the swell's own slope (and its shadow: the
//            engine's map, filtered as the ground's is) plus the sky.
//   F        Fresnel for water (0.02 head on), averaged over the slopes a pixel cannot resolve
//            (Bruneton, Neyret and Holzschuch 2010, "Real-time realistic ocean lighting": their fit).
//   sky      the island's drawn sky in the mirror direction: light.ts skyTexture's upper half, in closed form.
//   glint    the sun in a GGX lobe as wide as the slopes inside the pixel, so it never aliases.
//   foam     the foam field's white water (foam.ts), cut into sheets, lace and threads (FOAM, below): a third
//            draw over the other two, so the lace is worked out once a pixel and only where there is foam.
//            Under foam the column is milky: T falls and `scatter` runs to the milk's colour.
//
// How `under` gets there (the route). `through`: two draws of the mesh, the first multiplying what is already
// in the frame by the transmittance (blend: zero, source colour), the second adding the light. Exact per
// channel, antialiased by the pass's own MSAA, the same on both backends, and no copy of the frame.
// The foam is laid over that with ordinary coverage (its colour times its coverage, plus what is there times
// the rest).
// `copy`: one draw that reads three's copy of the frame so far (viewportSharedTexture) at a place moved by the
// surface's slope: the bed's picture bends under the ripples. See the note at ROUTE below for which is used.
//
// Slopes. The swell's, from eta at the solver's resolution (a vertex a cell, central differences). On it, wind
// ripples from one tiling texture of slopes (a sum of sines round the wind's bearing, built here) laid at two
// scales that travel downwind at their own speeds and are carried by the water's own velocity (two phases of
// the flow, cross-faded), under gusts that pass at the wind's speed. The texture's mips average slopes, and
// what they average away comes back as roughness, so a far pixel holds a broad glitter and a near one facets.
import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DataTexture,
  FloatType,
  LightingModel,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  NoColorSpace,
  NodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RGBAFormat,
  RedFormat,
  RepeatWrapping,
  SrcColorFactor,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  ZeroFactor,
} from 'three/webgpu';
import {
  Fn,
  If,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  dFdx,
  dFdy,
  dot,
  exp,
  float,
  floor,
  int,
  ivec2,
  length,
  log2,
  max,
  min,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  reflect,
  screenUV,
  select,
  smoothstep,
  sqrt,
  texture,
  uniform,
  varyingProperty,
  vec2,
  vec3,
  vec4,
  vertexIndex,
  viewportSharedTexture,
} from 'three/tsl';
import type { IslandContext, TslNode, WaterLook } from '../types';
import { FOAM_MAX, LACE, laceTexture, type Foam } from './foam';
import type { Solver } from './solver';

/** A cell is drawn as water when it holds more than this, metres. */
const WET = 1e-3;
/** Coverage fades in between these depths, metres. */
const FADE: [number, number] = [0.004, 0.04];
/** Water's index, and what a head-on ray gives back: ((n - 1) / (n + 1))^2. */
const INDEX = 1.333;
const F0 = 0.02;
/** The ripple texture: texels a side, and the range its 8 bits hold, in units of its own rms slope. */
const RIPPLE = 256;
const RIPPLE_RANGE = 3;
/** Seconds one phase of the flow carries the ripples before it hands over to the other. */
const FLOW_PERIOD = 2.6;
/** Cells between the sheet's vertices (the address's ?wmesh overrides it, for measuring). */
const MESH_STRIDE = 2;
/** Foam lies on water deeper than this: it fades in between these depths, metres. */
const FOAM_FADE: [number, number] = [0.002, 0.012];
/** How much of the water's own colour gives way to the milk under thick foam. */
const MILK = 0.9;
/** The surface's own polish, as a GGX alpha squared: what is left when every ripple is resolved. */
const POLISH = 0.0009;

/**
 * ROUTE. 'through', unless the address says ?water=copy (kept for looking at; WebGPU only was tried).
 * The copy route was built and measured first (4000x2400, WebGPU, tier 0, the default orbit, 8 October 2026):
 * its frame took about twice the through route's (medians 15 to 19 ms against 9 ms on a shared GPU, where no
 * water at all took 5). three's copy in the middle of a pass has to end the 4x MSAA half-float pass, resolve
 * and store it, copy the resolve, and load every sample back. It also has no scene depth to test its moved
 * sample against (the pass's depth is multisampled and cannot be read while it is drawn into), so a sample is
 * only known to be under water by the island's heights. So the bed's picture is tinted, not bent.
 */
type Route = 'through' | 'copy';
type Part = 'veil' | 'light' | 'whole' | 'foam';

export interface WaterSurface {
  mesh: Mesh;
  dispose: () => void;
}

/** The look's numbers with their defaults (types.ts, WaterLook). */
function lookOf(l: WaterLook | undefined) {
  return {
    absorption: l?.absorption ?? [0.5, 0.16, 0.09],
    deep: new Color(l?.deep ?? 0x2f5b8a),
    crest: l?.crest ?? 0.3,
    slope: l?.ripple?.slope ?? 0.13,
    tiles: l?.ripple?.tiles ?? [23, 5.3],
    wind: l?.wind ?? { speed: 3, from: 0 },
    refraction: l?.refraction ?? 1,
    foam: new Color(l?.foam ?? 0xeef1ee),
    milk: new Color(l?.milk ?? 0xa9d2d0),
    lace: l?.lace?.tiles ?? ([9.7, 2.6, 0.67] as [number, number, number]),
    warp: l?.lace?.warp ?? 0.7,
  };
}

/**
 * Slopes of a wind-ruffled surface that tiles: 104 sines whose wave vectors are whole numbers of cycles a tile
 * (4 to 36), within about half a radian of the wind's heading, each with its own share of the slope's variance.
 * R and G hold d/dx and d/dz in units of the pattern's rms slope (0.5 is level), B its height.
 */
function rippleTexture(heading: [number, number]): DataTexture {
  const N = RIPPLE;
  const sx = new Float32Array(N * N);
  const sz = new Float32Array(N * N);
  const hh = new Float32Array(N * N);
  let seed = 20260317;
  const rnd = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const wind = Math.atan2(heading[1], heading[0]);
  for (let c = 0; c < 104; c++) {
    // more of the variance in the longer waves, a tail of short ones
    const cycles = 4 * Math.pow(9, Math.pow(rnd(), 1.5));
    // about half a radian either side of the wind (three uniforms make a bell)
    const off = (rnd() + rnd() + rnd() - 1.5) * 1.1;
    // no two components alike: a Rayleigh-like share each
    const share = Math.sqrt(-Math.log(1 - 0.98 * rnd()));
    const kx = Math.round(cycles * Math.cos(wind + off));
    const kz = Math.round(cycles * Math.sin(wind + off));
    const k = Math.hypot(kx, kz);
    const phase = rnd() * 2 * Math.PI;
    if (k < 1) continue;
    const step = (2 * Math.PI * kx) / N;
    const cs = Math.cos(step);
    const sn = Math.sin(step);
    for (let j = 0; j < N; j++) {
      const p0 = (2 * Math.PI * kz * j) / N + phase;
      let co = Math.cos(p0);
      let si = Math.sin(p0);
      const row = j * N;
      for (let i = 0; i < N; i++) {
        sx[row + i] += ((share * kx) / k) * co;
        sz[row + i] += ((share * kz) / k) * co;
        hh[row + i] += (share * si) / k;
        const c2 = co * cs - si * sn;
        si = si * cs + co * sn;
        co = c2;
      }
    }
  }
  let m2 = 0;
  let h2 = 0;
  for (let q = 0; q < N * N; q++) {
    m2 += sx[q] * sx[q] + sz[q] * sz[q];
    h2 += hh[q] * hh[q];
  }
  const ks = 1 / Math.sqrt(m2 / (N * N));
  const kh = 1 / Math.sqrt(h2 / (N * N));
  const data = new Uint8Array(N * N * 4);
  const pack = (v: number): number => Math.max(0, Math.min(255, Math.round((0.5 + v / (2 * RIPPLE_RANGE)) * 255)));
  for (let q = 0; q < N * N; q++) {
    data[4 * q] = pack(sx[q] * ks);
    data[4 * q + 1] = pack(sz[q] * ks);
    data[4 * q + 2] = pack(hh[q] * kh);
    data[4 * q + 3] = 255;
  }
  const t = new DataTexture(data, N, N, RGBAFormat, UnsignedByteType);
  t.name = 'water ripples';
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** The lighting model of a material that only wants the sun's shadow from the engine's lights: the picture is `shade(sun)`. */
class WaterLight extends LightingModel {
  private readonly lit: TslNode;
  constructor(private readonly shade: (sun: TslNode) => TslNode) {
    super();
    this.lit = float(1).toVar('waterSun');
  }
  direct(input: Parameters<LightingModel['direct']>[0]): void {
    const shadow = (input as unknown as { lightNode: { shadowNode: TslNode | null } }).lightNode.shadowNode;
    if (shadow !== null) this.lit.mulAssign(shadow);
  }
  finish(input: Parameters<LightingModel['finish']>[0]): void {
    (input as unknown as { context: { outgoingLight: TslNode } }).context.outgoingLight.rgb.assign(this.shade(this.lit));
  }
}

export function makeSurface(ctx: IslandContext, solver: Solver, foam: Foam, foaming = true): WaterSurface {
  const { nx, ny, dx } = solver;
  const W = ctx.slab.width;
  const D = ctx.slab.depth;
  const look = lookOf(ctx.def.water?.look);
  const route: Route = ctx.query.get('water') === 'copy' ? 'copy' : 'through';
  const F = (x: number): TslNode => float(x);

  // ---- the grid: a vertex at the centre of every `stride`-th cell (and of the last), the outermost ring moved
  // out to the slab's edge. Slopes are still the solver's own, cell to cell; only the sheet's facets are wider.
  const stride = Math.max(1, Math.round(Number(ctx.query.get('wmesh') ?? MESH_STRIDE)) || MESH_STRIDE);
  const mx = Math.ceil((nx - 1) / stride) + 1;
  const my = Math.ceil((ny - 1) / stride) + 1;
  const pos = new Float32Array(mx * my * 3);
  for (let jm = 0; jm < my; jm++) {
    const j = Math.min(jm * stride, ny - 1);
    const z = j === 0 ? -D / 2 : j === ny - 1 ? D / 2 : (j + 0.5) * dx - D / 2;
    for (let im = 0; im < mx; im++) {
      const i = Math.min(im * stride, nx - 1);
      const k = 3 * (jm * mx + im);
      pos[k] = i === 0 ? -W / 2 : i === nx - 1 ? W / 2 : (i + 0.5) * dx - W / 2;
      pos[k + 2] = z;
    }
  }
  const idx = new Uint32Array((mx - 1) * (my - 1) * 6);
  let o = 0;
  for (let j = 0; j < my - 1; j++) {
    for (let i = 0; i < mx - 1; i++) {
      const a = j * mx + i;
      idx[o++] = a;
      idx[o++] = a + mx;
      idx[o++] = a + 1;
      idx[o++] = a + 1;
      idx[o++] = a + mx;
      idx[o++] = a + mx + 1;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(pos, 3));
  geometry.setIndex(new BufferAttribute(idx, 1));

  // ---- the ground under the pixel: the island's heights as they are (the solver's bed is coarser)
  const hf = ctx.heightfield;
  const fw = hf ? hf.nx : nx + 1;
  const fh = hf ? hf.nz : ny + 1;
  let fine: Float32Array;
  if (hf) fine = hf.y;
  else {
    fine = new Float32Array(fw * fh);
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) fine[j * fw + i] = ctx.heightAt((i / (fw - 1) - 0.5) * W, (j / (fh - 1) - 0.5) * D);
  }
  const fineTex = new DataTexture(fine, fw, fh, RedFormat, FloatType);
  fineTex.name = 'water ground';
  fineTex.minFilter = fineTex.magFilter = NearestFilter;
  fineTex.generateMipmaps = false;
  fineTex.needsUpdate = true;
  const G: TslNode = texture(fineTex);
  /** The ground at a world (x, z): the heights between their four samples. */
  const groundAt = (xz: TslNode): TslNode => {
    const u: TslNode = clamp(xz.x.div(W).add(0.5).mul(fw - 1), 0, fw - 1).toVar();
    const v: TslNode = clamp(xz.y.div(D).add(0.5).mul(fh - 1), 0, fh - 1).toVar();
    const i0: TslNode = clamp(floor(u), 0, fw - 2).toVar();
    const j0: TslNode = clamp(floor(v), 0, fh - 2).toVar();
    const fx = u.sub(i0);
    const fy = v.sub(j0);
    const a: TslNode = ivec2(int(i0), int(j0)).toVar();
    const g00 = G.load(a).r;
    const g10 = G.load(a.add(ivec2(1, 0))).r;
    const g01 = G.load(a.add(ivec2(0, 1))).r;
    const g11 = G.load(a.add(ivec2(1, 1))).r;
    return mix(mix(g00, g10, fx), mix(g01, g11, fx), fy);
  };

  // ---- the wind and the ripples
  // The slab's -z faces `up`; a bearing b is the direction (sin(b - up), -cos(b - up)) in (x, z).
  const up = ctx.def.heights?.meta.up_bearing_deg ?? ctx.def.extent?.upBearingDeg ?? 0;
  const toward = ((look.wind.from + 180 - up) * Math.PI) / 180;
  const heading: [number, number] = [Math.sin(toward), -Math.cos(toward)];
  const rippleTex = rippleTexture(heading);
  const RIP: TslNode = texture(rippleTex);
  const laceTex = laceTexture();
  const LAC: TslNode = texture(laceTex);
  const plainFoam = ctx.query.get('lace') === 'off';
  const [tileA, tileB] = look.tiles;
  // the second scale is the first turned, so the two never line up
  const turn = 0.31;
  const cB = Math.cos(turn);
  const sB = Math.sin(turn);
  // each scale travels downwind at about the speed of its own middle wavelength, sqrt(g L / 2 pi), a tenth of a tile
  const speedA = Math.sqrt((9.81 * tileA * 0.1) / (2 * Math.PI));
  const speedB = Math.sqrt((9.81 * tileB * 0.1) / (2 * Math.PI));
  const gustTile = 190;

  // ---- what changes frame by frame
  const uSun = uniform(new Vector3(1, 1, 1));
  const uSunDir = uniform(new Vector3(0, 1, 0));
  const uSunPath = uniform(1.2);
  const uDriftA = uniform(new Vector2());
  const uDriftB = uniform(new Vector2());
  const uDriftG = uniform(new Vector2());
  /** (seconds into phase 0, seconds into phase 1, both about their middles; weight of phase 0; spare). */
  const uFlow = uniform(new Vector4(0, 0, 1, 0));
  /** 1 while the fine scale is laid, and while the bed's picture is bent (tiers shed them). */
  const uFine = uniform(1);
  const uBend = uniform(1);
  /** 1 while the lace's finest scale is cut (tiers shed it; the foam itself stays). */
  const uLaceFine = uniform(1);
  const sunColour = new Color();
  const wrap = (v: number): number => v - Math.floor(v);
  const perFrame = (): void => {
    const t = solver.time;
    sunColour.copy(ctx.sun.color).multiplyScalar(ctx.sun.intensity);
    uSun.value.set(sunColour.r, sunColour.g, sunColour.b);
    uSunDir.value.copy(ctx.sunDirection).normalize();
    // the sun's path down to a metre of depth, after Snell: 1 / cos of the refracted ray; never more than 2.5 m
    const sinT = Math.sqrt(Math.max(0, 1 - uSunDir.value.y * uSunDir.value.y)) / INDEX;
    uSunPath.value = Math.min(2.5, 1 / Math.sqrt(1 - sinT * sinT));
    uDriftA.value.set(wrap((heading[0] * speedA * t) / tileA), wrap((heading[1] * speedA * t) / tileA));
    // the fine scale lies in its own turned frame
    const bx = (cB * heading[0] - sB * heading[1]) * speedB * t;
    const bz = (sB * heading[0] + cB * heading[1]) * speedB * t;
    uDriftB.value.set(wrap(bx / tileB), wrap(bz / tileB));
    uDriftG.value.set(wrap((heading[0] * look.wind.speed * t) / gustTile), wrap((heading[1] * look.wind.speed * t) / gustTile));
    const p0 = wrap(t / FLOW_PERIOD);
    const p1 = wrap(t / FLOW_PERIOD + 0.5);
    uFlow.value.set((p0 - 0.5) * FLOW_PERIOD, (p1 - 0.5) * FLOW_PERIOD, 1 - Math.abs(2 * p0 - 1), 0);
  };
  perFrame();
  const stopFrame = ctx.onFrame(perFrame);
  const setTier = (tier: number): void => {
    uBend.value = tier >= 1 ? 0 : 1;
    uFine.value = tier >= 1 ? 0 : 1;
    rippleTex.anisotropy = tier >= 2 ? 1 : 8;
    rippleTex.needsUpdate = true;
    uLaceFine.value = tier >= 1 ? 0 : 1;
    laceTex.anisotropy = tier >= 2 ? 2 : 8;
    laceTex.needsUpdate = true;
  };
  if (ctx.governor.tier !== 0) setTier(ctx.governor.tier);
  const stopTier = ctx.governor.onChange((tier) => setTier(tier));

  // ---- the sky the water mirrors: light.ts skyTexture, upper half (the island's own colours, or its fill's)
  const skySpec = ctx.def.light?.sky;
  const fillSky = new Color(ctx.def.light?.fill?.sky ?? 0xbdd3f2);
  const zenith = new Color(skySpec ? (skySpec.zenith ?? 0x5473a3) : fillSky);
  const horizon = new Color(skySpec ? (skySpec.horizon ?? 0x94a3b5) : fillSky);
  const skyK = skySpec ? (skySpec.intensity ?? 1) : (ctx.def.light?.fill?.intensity ?? 1.25) / Math.PI;
  const glow = skySpec ? (skySpec.glow ?? 0.6) : 0;
  const zen = vec3(zenith.r * skyK, zenith.g * skyK, zenith.b * skyK);
  const hor = vec3(horizon.r * skyK, horizon.g * skyK, horizon.b * skyK);
  const skyIn = (dir: TslNode): TslNode => {
    const base = mix(zen, hor, pow(F(1).sub(clamp(dir.y, 0, 1)), 2.6));
    const toSun: TslNode = max(dot(dir, uSunDir), 0).toVar();
    const t2 = toSun.mul(toSun);
    const t6 = t2.mul(t2).mul(t2);
    return base.mul(F(1).add(F(glow).mul(t6.add(pow(toSun, 40).mul(0.6)))));
  };
  /** What the whole sky lays on a level surface, as a radiance (the cosine-weighted mean of the above, near enough). */
  const skyMean = vec3(
    (zenith.r * 0.62 + horizon.r * 0.38) * skyK,
    (zenith.g * 0.62 + horizon.g * 0.38) * skyK,
    (zenith.b * 0.62 + horizon.b * 0.38) * skyK,
  );
  const absorb = vec3(look.absorption[0], look.absorption[1], look.absorption[2]);
  const deep = vec3(look.deep.r, look.deep.g, look.deep.b);
  const foamColour = vec3(look.foam.r, look.foam.g, look.foam.b);
  const milkColour = vec3(look.milk.r, look.milk.g, look.milk.b);

  /**
   * One material of the surface. `part`: 'veil' multiplies the frame by the water's transmittance, 'light'
   * adds what the water sends back (the two draws of the `through` route); 'whole' is the copy route's one draw;
   * 'foam' lays the white water over whichever went before (FOAM below).
   */
  const make = (part: Part): NodeMaterial => {
    const vWet: TslNode = varyingProperty('float', 'waterWet');
    const vEta: TslNode = varyingProperty('float', 'waterEta');
    const vSlope: TslNode = varyingProperty('vec2', 'waterSlope');
    const vFlow: TslNode = varyingProperty('vec2', 'waterFlow');
    const vMilk: TslNode = varyingProperty('float', 'waterMilk');

    const material = new NodeMaterial();
    material.name = `water ${part}`;
    material.transparent = true;
    material.depthWrite = false;
    material.lights = part !== 'veil';

    material.positionNode = Fn(() => {
      const k: TslNode = int(vertexIndex).toVar();
      const jm: TslNode = k.div(int(mx)).toVar();
      const im: TslNode = k.sub(jm.mul(int(mx)));
      const i: TslNode = im.mul(int(stride)).clamp(int(0), int(nx - 1)).toVar();
      const j: TslNode = jm.mul(int(stride)).clamp(int(0), int(ny - 1)).toVar();
      // the cell and its eight neighbours
      const eta: TslNode[] = [];
      const wet: TslNode[] = [];
      let zC: TslNode = F(0);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const at = ivec2(i.add(int(di)).clamp(int(0), int(nx - 1)), j.add(int(dj)).clamp(int(0), int(ny - 1)));
          const Hk: TslNode = solver.H.load(at).toVar();
          const zk: TslNode = solver.B.load(at).r.toVar();
          eta.push(Hk.x);
          wet.push(select(Hk.x.sub(zk).greaterThan(WET), F(1), F(0)).toVar());
          if (di === 0 && dj === 0) zC = zk;
        }
      }
      let wsum: TslNode = F(0);
      let esum: TslNode = F(0);
      for (let n = 0; n < 9; n++) {
        wsum = wsum.add(wet[n]);
        esum = esum.add(wet[n].mul(eta[n]));
      }
      const count: TslNode = wsum.toVar();
      const wetC = wet[4].greaterThan(0.5);
      // a dry vertex beside the water stands at the water's level; one far from it is tucked under the ground
      const y: TslNode = select(wetC, eta[4], select(count.greaterThan(0.5), esum.div(max(count, 1)), zC.sub(0.5))).toVar();
      const lvl = (n: number): TslNode => select(wet[n].greaterThan(0.5), eta[n], y);
      // d eta / dx and d eta / dz by central differences
      vSlope.assign(vec2(lvl(5).sub(lvl(3)), lvl(7).sub(lvl(1))).div(2 * dx));
      vWet.assign(wet[4]);
      vEta.assign(wet[4].mul(eta[4]));
      // the cell's own velocity: its east and south faces'
      if (part === 'light' || part === 'whole') vFlow.assign(solver.V.load(ivec2(i, j)).xy.mul(wet[4]));
      // the foam over the cell, for the milk under it
      if (part !== 'foam') vMilk.assign(foam.T.load(ivec2(i, j)).x.mul(wet[4]));
      return vec3(positionLocal.x, y, positionLocal.z);
    })();

    /**
     * FOAM: (coverage, shade) of the white water at the pixel, for the 'foam' draw. The foam field gives an
     * amount and the place the water came from (foam.ts); the lace is cut from one tiling texture of four ranked
     * noise fields (foam.ts laceTexture) read at that place, at four sizes:
     *   a broad read (41 m) that bends the place by a couple of metres and makes the amount patchy
     *   the lace proper (9.7 m a tile: holes 20 cm to 2 m), wrinkled by a finer read turned against it (2.6 m)
     *   the finer read's own threads (holes 5 to 50 cm)
     *   the finest (0.67 m, tier 0 only): pinholes in thin foam and the grain of a sheet
     * Threads are contours of the noise (where a field crosses its middle), as wide as the amount allows; a
     * sheet is where another field stands over a level that falls as the amount rises, so its holes are of
     * every size and close one by one; thin foam's threads are broken by a fourth. Every cut is as wide as the
     * pixel (its footprint on the pattern, in the field's own units), so an edge is sharp at any zoom, and each
     * size gives way to its mean share as its waves pass under the pixel: from far off the foam is its amount.
     * Nothing here moves by itself: the pattern is fixed to the water.
     * Credit: cutting lace from noise contours (threads where 1 - |2n - 1| nears 1, as wide as the amount; a
     * sheet where a second field stands over a falling level; threads broken where foam is thin; pinholes), in
     * place of even Voronoi cells, follows `laceLayer` and `lace` in shaders.js of reality-js (aiimpl/reality-js,
     * MIT, copyright (c) 2026 ai_impl). Its noise is computed per pixel and re-forms on a clock; this one is a
     * texture read at the water's own material coordinates and does not.
     */
    const lace = Fn(() => {
      const wetW: TslNode = max(vWet, 1e-4);
      const here: TslNode = positionWorld.xz;
      const depth: TslNode = vEta.div(wetW).sub(groundAt(here));
      const cover: TslNode = smoothstep(FOAM_FADE[0], FOAM_FADE[1], depth).mul(smoothstep(0, 0.12, vWet)).toVar();
      const field: TslNode = foam.at(here).toVar();
      const q: TslNode = here.add(field.zw).toVar();
      const gx: TslNode = dFdx(q).toVar();
      const gy: TslNode = dFdy(q).toVar();
      const out: TslNode = vec2(0, 1).toVar();
      if (plainFoam) {
        const plain: TslNode = smoothstep(0.1, 0.5, field.x).mul(cover);
        out.assign(vec2(plain, 1));
        return out;
      }
      const [T1, T2, T3] = look.lace;
      const T0 = 41;
      // the pattern's metres under a pixel (the short way across it, or an eighth of the long way)
      const lx: TslNode = length(gx);
      const ly: TslNode = length(gy);
      const foot: TslNode = max(min(lx, ly), max(lx, ly).div(8)).toVar();
      /** One read of the noise at `tile` metres a repeat, turned by `turn` radians; never in the pixel's own
       *  derivatives (the read sits in a branch), so they are handed over. */
      const tap = (at: TslNode, tile: number, turn: number): TslNode => {
        const c = Math.cos(turn) / tile;
        const sn = Math.sin(turn) / tile;
        const r = (v: TslNode): TslNode => vec2(v.x.mul(c).sub(v.y.mul(sn)), v.x.mul(sn).add(v.y.mul(c)));
        return LAC.sample(r(at)).grad(r(gx), r(gy));
      };
      /** 1 while a size's waves (10 to 43 texels) are wider than the pixel, 0 once they are under it. */
      const kept = (tile: number): TslNode => F(1).sub(smoothstep(1, 3.2, log2(max(foot.mul(LACE / tile), 1e-6))));
      /** v over t, the cut as wide as `a` either side. */
      const over = (v: TslNode, t: TslNode, a: TslNode): TslNode => smoothstep(t.sub(a), t.add(a), v);
      If(field.x.mul(cover).greaterThan(0.012), () => {
        const k1: TslNode = kept(T1).toVar();
        const k2: TslNode = kept(T2).toVar();
        const S0: TslNode = tap(q, T0, 0).toVar();
        const cov: TslNode = clamp(field.x.mul(S0.b.mul(1.1).add(0.45)), 0, FOAM_MAX).toVar();
        const qw: TslNode = q.add(S0.rg.sub(0.5).mul(look.warp)).toVar();
        const S1: TslNode = tap(qw, T1, 0).toVar();
        const S2: TslNode = tap(qw, T2, 1.1).toVar();
        // a ranked field's slope is about 0.1 a texel; a contour's measure 1 - |2n - 1| has twice that
        const per1 = (0.1 * LACE) / T1;
        const per2 = (0.1 * LACE) / T2;
        // threads: the lace proper, wrinkled by the finer read
        const r1: TslNode = F(1).sub(S1.r.add(S2.r.sub(0.5).mul(0.25)).mul(2).sub(1).abs());
        const w1: TslNode = clamp(cov.mul(0.42).add(0.015), 0, 0.5).toVar();
        const a1: TslNode = max(foot.mul(k2.mul(0.25 * per2).add(per1)), 0.008);
        const t1: TslNode = mix(w1, over(r1, F(1).sub(w1), a1), k1);
        // and the finer read's own
        const r2: TslNode = F(1).sub(S2.g.mul(2).sub(1).abs());
        const w2: TslNode = clamp(cov.mul(0.34).add(0.01), 0, 0.45).toVar();
        const t2: TslNode = mix(w2, over(r2, F(1).sub(w2), max(foot.mul(per2), 0.008)), k2);
        // the sheet: the share s of the ground where a field stands over 1 - s
        const s: TslNode = smoothstep(0.45, 0.8, cov).toVar();
        const ab: TslNode = max(foot.mul(k2.mul(0.2 * per2).add(per1)).mul(0.5), 0.006).toVar();
        // (the broad read's holes are metres across, and are what is left of the lace from the far orbit)
        const sheetOf: TslNode = over(S1.b.add(S0.a.sub(0.5).mul(0.8)).add(S2.b.sub(0.5).mul(0.2)), mix(ab.add(1.3), ab.negate().sub(0.3), s), ab);
        const whole: TslNode = mix(s, sheetOf, max(k1, kept(T0))).toVar();
        // thin foam's threads are broken
        const unbroken: TslNode = mix(clamp(cov.mul(0.8).add(0.44), 0, 1), smoothstep(0.5, 0.62, S1.a.add(cov.mul(0.8))), k1).toVar();
        const white: TslNode = F(1).sub(F(1).sub(whole).mul(F(1).sub(t1.mul(unbroken))).mul(F(1).sub(t2.mul(unbroken).mul(0.85)))).toVar();
        // lumps: the sheet's own light and dark
        const lump: TslNode = S2.a.sub(0.5).mul(k2).mul(0.5).toVar();
        If(uLaceFine.greaterThan(0.5), () => {
          const k3: TslNode = kept(T3).toVar();
          const S3: TslNode = tap(qw, T3, 2.3).toVar();
          const a3: TslNode = max(foot.mul((0.05 * LACE) / T3), 0.01);
          // pinholes, fewer as the foam thickens
          white.mulAssign(mix(F(1), over(S3.r, F(0.2), a3), F(1).sub(s).mul(0.75).mul(k3)));
          lump.addAssign(S3.a.sub(0.5).mul(k3).mul(0.3));
        });
        // under the threads, where there is foam enough, a thin veil of bubbles too small to draw
        const veil: TslNode = smoothstep(0.2, 0.8, cov).mul(0.3);
        const alpha: TslNode = mix(veil, F(1), white.mul(mix(0.86, 0.97, s))).mul(smoothstep(0.02, 0.1, cov)).mul(cover);
        out.assign(vec2(alpha, clamp(lump.mul(1.1).add(mix(0.84, 0.94, s)), 0.3, 1.15)));
      });
      return out;
    });

    const picture = (sunLit: TslNode | null): TslNode => {
      const wetW: TslNode = max(vWet, 1e-4);
      const level: TslNode = vEta.div(wetW).toVar();
      const here: TslNode = positionWorld.xz;
      // the pixel's level is the wet vertices' (a dry vertex carries no weight), its depth that level over the ground
      const depth: TslNode = level.sub(groundAt(here)).toVar();
      const cover: TslNode = smoothstep(FADE[0], FADE[1], depth).mul(smoothstep(0, 0.12, vWet)).toVar();
      const h: TslNode = max(depth, 0).toVar();
      const toEye: TslNode = cameraPosition.sub(positionWorld).toVar();
      const range: TslNode = length(toEye).toVar();
      const V: TslNode = toEye.div(range).toVar();
      const swell: TslNode = vSlope.toVar();

      // ---- the path through the water, by the level surface (a ripple must not flicker the colour)
      const cosV: TslNode = clamp(V.y, 0.05, 1);
      const cosVt: TslNode = sqrt(F(1).sub(F(1).sub(cosV.mul(cosV)).div(INDEX * INDEX)));
      const path: TslNode = h.mul(uSunPath.add(F(1).div(cosVt)));
      const T: TslNode = exp(absorb.mul(path).negate()).toVar();
      // the milk: water that foam has just left, or lies on, is full of bubbles; they send the light back
      // before the column can colour it. None in water too thin to hold any.
      const milk: TslNode = smoothstep(0.02, 0.6, vMilk.div(wetW)).mul(F(1).sub(exp(h.mul(-3)))).mul(MILK).toVar();

      if (part === 'veil') {
        // Fresnel by the swell's slope, every ripple inside the mean
        const Ns: TslNode = normalize(vec3(swell.x.negate(), 1, swell.y.negate()));
        const mu: TslNode = clamp(dot(Ns, V), 0, 1);
        const sigma = look.slope * Math.SQRT1_2;
        const Fm = pow(F(1).sub(mu), 5 * Math.exp(-2.69 * sigma)).div(1 + 22.7 * Math.pow(sigma, 1.5));
        const Fr = F(F0).add(Fm.mul(1 - F0));
        return mix(vec3(1, 1, 1), T.mul(F(1).sub(Fr)).mul(F(1).sub(milk)), cover);
      }

      // ---- ripples: a pixel's footprint on the water, metres (the short way across it, or an eighth of the long way)
      const ddx: TslNode = dFdx(here);
      const ddy: TslNode = dFdy(here);
      const lx: TslNode = length(ddx);
      const ly: TslNode = length(ddy);
      const foot: TslNode = max(min(lx, ly), max(lx, ly).div(8)).toVar();
      const flow: TslNode = vFlow.div(wetW).toVar();
      // the gusts: slow patches of more and less ruffled water, passing at the wind's speed
      const gust: TslNode = RIP.sample(here.div(gustTile).sub(uDriftG)).b;
      // thin water carries none; a breaking front is all foam
      const ruffle: TslNode = F(look.slope).mul(F(0.5).add(gust)).mul(smoothstep(0.02, 0.5, h)).toVar();
      const two = (uv: TslNode, carried: TslNode): TslNode => {
        const a = RIP.sample(uv.sub(carried.mul(uFlow.x))).rg;
        const b = RIP.sample(uv.sub(carried.mul(uFlow.y))).rg;
        return mix(b, a, uFlow.z).sub(0.5).mul(2 * RIPPLE_RANGE);
      };
      const sA: TslNode = two(here.div(tileA).sub(uDriftA), flow.div(tileA));
      const hereB: TslNode = vec2(here.x.mul(cB).sub(here.y.mul(sB)), here.x.mul(sB).add(here.y.mul(cB)));
      const flowB: TslNode = vec2(flow.x.mul(cB).sub(flow.y.mul(sB)), flow.x.mul(sB).add(flow.y.mul(cB)));
      // the fine scale is not read at all once a tier has shed it
      const gB: TslNode = Fn(() => {
        const g: TslNode = vec2(0, 0).toVar();
        If(uFine.greaterThan(0.5), () => {
          g.assign(two(hereB.div(tileB).sub(uDriftB), flowB.div(tileB)));
        });
        return g;
      })().toVar();
      const sBw: TslNode = vec2(gB.x.mul(cB).add(gB.y.mul(sB)), gB.y.mul(cB).sub(gB.x.mul(sB)));
      // each scale holds half the variance; the texture's waves are 8 to 64 texels long, and a mip of footprint f
      // has averaged away those shorter than about 2 f
      const kept = (tile: number): TslNode => F(1).sub(smoothstep(1.5, 5, log2(max(foot.mul(RIPPLE / tile), 1e-6))));
      const lostA: TslNode = F(1).sub(kept(tileA));
      const lostB: TslNode = mix(F(1), F(1).sub(kept(tileB)), uFine);
      const ripple: TslNode = sA.add(sBw).mul(Math.SQRT1_2).mul(ruffle).toVar();
      const slope: TslNode = swell.add(ripple).toVar();
      const N: TslNode = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
      // GGX alpha squared: the polish, the slopes the mips took (alpha^2 = the mean square slope), and the change
      // of the resolved slope across the pixel (Kaplanyan and others' specular antialiasing: half the squared
      // derivative, capped)
      const sdx: TslNode = dFdx(slope);
      const sdy: TslNode = dFdy(slope);
      const across: TslNode = min(dot(sdx, sdx).add(dot(sdy, sdy)).mul(0.5), 0.09);
      const lost: TslNode = ruffle.mul(ruffle).mul(lostA.add(lostB).mul(0.5));
      const a2: TslNode = clamp(F(POLISH).add(lost).add(across), POLISH, 0.25).toVar();

      // ---- the mirror: mean Fresnel over the slopes inside the pixel (Bruneton's fit), the sky where the mirror points
      const mu: TslNode = clamp(dot(N, V), 0, 1).toVar();
      const sigma: TslNode = sqrt(a2.mul(0.5));
      const Fm: TslNode = pow(F(1).sub(mu), exp(sigma.mul(-2.69)).mul(5)).div(F(1).add(pow(sigma, 1.5).mul(22.7)));
      const Fr: TslNode = F(F0).add(Fm.mul(1 - F0)).toVar();
      const R: TslNode = reflect(V.negate(), N).toVar();
      // a facet that mirrors downward shows other water, which shows the sky lower down: fold it up
      const Rup: TslNode = normalize(vec3(R.x, R.y.abs().add(sqrt(a2).mul(0.5)), R.z));
      const mirror: TslNode = skyIn(Rup).mul(Fr);

      // ---- the sun's glint
      const lit: TslNode = sunLit ?? F(1);
      const L: TslNode = uSunDir;
      const Hv: TslNode = normalize(L.add(V)).toVar();
      const nh: TslNode = clamp(dot(N, Hv), 0, 1);
      const nl: TslNode = clamp(dot(N, L), 0, 1);
      const vh: TslNode = clamp(dot(V, Hv), 0.05, 1);
      const dd: TslNode = nh.mul(nh).mul(a2.sub(1)).add(1);
      const Dggx: TslNode = a2.div(dd.mul(dd).mul(Math.PI));
      const Fh: TslNode = F(F0).add(pow(F(1).sub(vh), 5).mul(1 - F0));
      // Kelemen's visibility, 1 / (4 (v.h)^2)
      const glint: TslNode = uSun.mul(lit).mul(nl).mul(Dggx).mul(Fh).div(vh.mul(vh).mul(4));

      // ---- the column's own light
      const Ns: TslNode = normalize(vec3(swell.x.negate(), 1, swell.y.negate()));
      const crest: TslNode = F(1).add(clamp(level.sub(ctx.def.water?.level ?? 0), -1, 1.5).mul(look.crest));
      const arriving: TslNode = uSun.mul(lit).mul(max(dot(Ns, L), 0)).div(Math.PI).add(skyMean).toVar();
      const scatter: TslNode = deep.mul(arriving).mul(F(1).sub(T)).mul(F(1).sub(Fr)).mul(crest);
      const milky: TslNode = mix(scatter, milkColour.mul(arriving).mul(F(1).sub(Fr)), milk);
      const sent: TslNode = milky.add(mirror).add(glint).mul(cover);
      if (part === 'light') return sent;

      // ---- the copy route: the frame so far, read where the bent ray lands. A ray through a surface of slope s
      // turns by about (1 - 1 / n) s, so the bed's picture moves depth * (1 - 1 / n) * s; never more than half
      // the depth, and not at all if the place it would be read from is dry.
      const move: TslNode = ripple.add(swell).mul(h).mul((1 - 1 / INDEX) * look.refraction).mul(uBend).toVar();
      const far: TslNode = length(move);
      const capped: TslNode = move.mul(min(F(1), h.mul(0.5).div(max(far, 1e-5)))).toVar();
      const wetThere: TslNode = smoothstep(0.02, 0.2, level.sub(groundAt(here.add(capped))));
      const moved: TslNode = capped.mul(wetThere);
      const VP: TslNode = cameraProjectionMatrix.mul(cameraViewMatrix);
      const c0: TslNode = VP.mul(vec4(positionWorld, 1)).toVar();
      const c1: TslNode = VP.mul(vec4(positionWorld.x.add(moved.x), positionWorld.y, positionWorld.z.add(moved.y), 1)).toVar();
      const shift: TslNode = c1.xy.div(c1.w).sub(c0.xy.div(c0.w)).mul(vec2(0.5, -0.5));
      const under: TslNode = viewportSharedTexture(screenUV.add(shift)).rgb;
      return under.mul(mix(vec3(1, 1, 1), T.mul(F(1).sub(Fr)).mul(F(1).sub(milk)), cover)).add(sent);
    };

    if (part === 'foam') {
      const white: TslNode = lace().toVar();
      material.opacityNode = white.x;
      // lit as a matt white thing lying on the swell: the sun (and its shadow) and the sky, times its own lumps
      const lit = (sun: TslNode): TslNode => {
        const Ns: TslNode = normalize(vec3(vSlope.x.negate(), 1, vSlope.y.negate()));
        // its lumps shade themselves: a hollow has the sky's light and little of the sun's
        const arriving: TslNode = uSun.mul(sun).mul(max(dot(Ns, uSunDir), 0)).mul(white.y).div(Math.PI).add(skyMean);
        return foamColour.mul(arriving).mul(white.x);
      };
      material.setupLightingModel = () => new WaterLight(lit) as unknown as ReturnType<NodeMaterial['setupLightingModel']>;
      // over what is there: the colour comes already multiplied by the coverage
      material.blending = CustomBlending;
      material.blendEquation = AddEquation;
      material.blendSrc = OneFactor;
      material.blendDst = OneMinusSrcAlphaFactor;
      material.blendSrcAlpha = ZeroFactor;
      material.blendDstAlpha = OneFactor;
    } else if (part === 'veil') {
      material.colorNode = picture(null);
      material.blending = CustomBlending;
      material.blendEquation = AddEquation;
      material.blendSrc = ZeroFactor;
      material.blendDst = SrcColorFactor;
      material.blendSrcAlpha = ZeroFactor;
      material.blendDstAlpha = OneFactor;
    } else {
      material.setupLightingModel = () => new WaterLight(picture) as unknown as ReturnType<NodeMaterial['setupLightingModel']>;
      if (part === 'light') {
        material.blending = CustomBlending;
        material.blendEquation = AddEquation;
        material.blendSrc = OneFactor;
        material.blendDst = OneFactor;
        material.blendSrcAlpha = ZeroFactor;
        material.blendDstAlpha = OneFactor;
      }
    }
    return material;
  };

  const materials: NodeMaterial[] = [];
  const sheet = (part: Part, order: number): Mesh => {
    const material = make(part);
    materials.push(material);
    const m = new Mesh(geometry, material);
    m.name = material.name;
    m.renderOrder = order;
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = part !== 'veil';
    return m;
  };
  let mesh: Mesh;
  if (route === 'copy') mesh = sheet('whole', ctx.order.water);
  else {
    mesh = sheet('veil', ctx.order.water);
    // the second draw rides on the first (the engine adds and frees one object)
    mesh.add(sheet('light', ctx.order.water + 0.5));
  }
  if (foaming) mesh.add(sheet('foam', ctx.order.water + 0.75));
  mesh.name = 'water surface';

  return {
    mesh,
    dispose: () => {
      stopFrame();
      stopTier();
      fineTex.dispose();
      rippleTex.dispose();
      laceTex.dispose();
    },
  };
}
