// The water's cut walls (step 3d): where the slab's cut passes through the sea, the water is cut too. On every
// stretch of the border whose bed lies under the water, a wall of water from the bed's profile up to the
// surface, with a thin bright rim where the surface meets it. The manual is in types.ts (WATER).
//
// How it meets its neighbours. The wall is a strip between two lines that already exist:
//   its top vertices are the surface mesh's edge vertices (surface.ts): the same cells, the same x and z, and a
//   height worked out by the same arithmetic in the same order (`levelAt` below is that file's vertex stage, the
//   ripple layer's height included: the border's blocks always take all of it), so the two meshes share that
//   edge and nothing shows between them on a crest or in a trough;
//   its bottom vertices are the land skirt's top vertices (slab.ts skirtGeometry): the same samples of the
//   border's ground, so the wall stands on the earth face and never lies over it (nothing to z-fight).
// The two lines have different spacings (a water cell, a heights sample), so the strip is zipped between them:
// each triangle has two vertices on one line and one on the other. Where the ground rises through the water
// (a beach on a side face) the top line passes under the bottom one: those triangles turn their backs and are
// culled, and the last centimetres of water fade out as the surface's own waterline does (the same 4 mm to
// 4 cm, the same wet weights), so the wall tapers out with the run-up.
//
// The look is the surface's own water seen from the side, from the same two numbers (`water.look`: what a
// metre of water takes from red, green and blue, and the colour a deep column sends back), drawn the way the
// surface is drawn: one draw multiplies what stands behind the face by what the water lets through, a second
// adds the water's own light. Per pixel, with `down` metres of water above it and `up` metres to the bed:
//   path    how far the line of sight runs in the water before the bed: (up + half the column) / its fall
//   veil    exp(-absorption * (path + 1.15 column)): the bed behind, by the light that reached it and came out
//   light   deep * (1 - exp(-absorption * path)) * exp(-absorption * 0.8 down): the column's own light, as an
//           albedo under the engine's sun and sky, less of it and bluer the deeper the pixel
// so thin water over a beach is clear and takes red first (the sand shows through, aqua), a deep face is the
// surface's own blue at the top and navy by about six metres. On that: a clear aqua in the top metre (the
// light is strongest under the surface), a darker last metre over the bed, the rim.
// No refraction: the bed behind is drawn where it stands.
//
// Sorting. The two draws sit at the water's render order and half a step after it (as the surface's two do),
// without writing depth. Only the faces turned to the camera are drawn, and from above the water a wall and
// the surface never cover the same pixel, so their order does not matter; opaque things in front (a stack, the
// ground) hide the wall by the depth test, and what stands behind it under the water shows through it.
import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  Mesh,
  MeshPhysicalNodeMaterial,
  NodeMaterial,
  OneFactor,
  SrcColorFactor,
  ZeroFactor,
  type ColorRepresentation,
} from 'three/webgpu';
import {
  Fn,
  If,
  attribute,
  cameraPosition,
  dFdx,
  dFdy,
  exp,
  float,
  int,
  ivec2,
  length,
  max,
  mix,
  normalLocal,
  normalize,
  positionLocal,
  positionWorld,
  select,
  smoothstep,
  transformNormalToView,
  varyingProperty,
  vec2,
  vec3,
} from 'three/tsl';
import type { IslandContext, TslNode, WaterSpec, WaterWalls } from '../types';
import type { Ripples } from './ripples';
import type { WindSea } from './windsea';
import { fadeToBackdrop, farSides, openFadeOf, type Backdrop } from './backdrop';
import { lookLab } from './surface';
import type { Solver } from './solver';

/** As surface.ts: a cell is water when it holds more than this, and coverage fades in between these depths. */
const WET = 1e-3;
const FADE: [number, number] = [0.004, 0.04];
/** surface.ts's defaults for `water.look`: per metre for red, green and blue, and the deep column's albedo. */
const ABSORPTION: [number, number, number] = [0.5, 0.16, 0.09];
const DEEP = 0x2f5b8a;
/** The rim's albedo. */
const RIM = 0xe2f6f3;

/** `?walls=bands`: the option on any island's sea, for the check (0.8 m of ice over dark water, a flat top). */
const BANDS_CHECK: WaterWalls = {
  flat: true,
  bands: [
    { thickness: 0.8, color: 0xdcebf0, opacity: 0.96 },
    { thickness: 0, color: 0x0a2233, opacity: 0.96 },
  ],
};

/** The walls, added to `ctx.world` (which frees their geometry and materials with the island). */
export function mountWalls(ctx: IslandContext, solver: Solver, spec: WaterSpec, ripples: Ripples | null = null, windsea: WindSea | null = null, backdrop: Backdrop | null = null): void {
  const lab = ctx.query.get('walls');
  if (lab === 'off' || (spec.walls === false && lab !== 'bands')) return;
  const opts: WaterWalls = lab === 'bands' ? BANDS_CHECK : spec.walls || {};
  const flat = opts.flat === true;
  const { nx, ny, dx } = solver;
  // the slab (the skirt's border) and the solver's domain (round three, `water.domain`): a face of the domain gets
  // a wall only where it lies on the slab's border, and only along the domain's stretch of it
  const W = ctx.slab.width;
  const D = ctx.slab.depth;
  const [OX, OZ] = solver.origin;
  const DW = nx * dx;
  const DD = ny * dx;
  const level = spec.level;

  // ---- the two lines of each face, walked as the skirt walks them (left to right seen from outside)
  // the land skirt's samples: engine.ts hands buildSlab these counts and this height
  const own = !!(ctx.def.ground && ctx.def.borderHeight);
  const hf = ctx.heightfield;
  const coarse = Math.max(W, D) / 1024;
  const sx = hf && !own ? hf.nx : Math.round(W / coarse) + 1;
  const sz = hf && !own ? hf.nz : Math.round(D / coarse) + 1;
  const borderHeight = own && ctx.def.borderHeight ? ctx.def.borderHeight : ctx.heightAt;
  // the surface mesh's vertex of cell (i, j): surface.ts, the outermost ring moved out to the domain's edge
  const vx = (i: number): number => (i === 0 ? OX : i === nx - 1 ? OX + DW : (i + 0.5) * dx + OX);
  const vz = (j: number): number => (j === 0 ? OZ : j === ny - 1 ? OZ + DD : (j + 0.5) * dx + OZ);
  const on = (a: number, b: number): boolean => Math.abs(a - b) < 0.5 * dx;
  const faces: { n: [number, number, number]; length: number; samples: number; at: (t: number) => [number, number]; cells: number; cell: (m: number) => [number, number]; along: (x: number, z: number) => number; border: boolean; range: [number, number] }[] = [
    { n: [0, 0, 1], length: W, samples: sx, at: (t) => [(t - 0.5) * W, D / 2], cells: nx, cell: (m) => [m, ny - 1], along: (x) => x + W / 2, border: on(OZ + DD, D / 2), range: [OX + W / 2, OX + DW + W / 2] },
    { n: [1, 0, 0], length: D, samples: sz, at: (t) => [W / 2, (0.5 - t) * D], cells: ny, cell: (m) => [nx - 1, ny - 1 - m], along: (_x, z) => D / 2 - z, border: on(OX + DW, W / 2), range: [D / 2 - OZ - DD, D / 2 - OZ] },
    { n: [0, 0, -1], length: W, samples: sx, at: (t) => [(0.5 - t) * W, -D / 2], cells: nx, cell: (m) => [nx - 1 - m, 0], along: (x) => W / 2 - x, border: on(OZ, -D / 2), range: [W / 2 - OX - DW, W / 2 - OX] },
    { n: [-1, 0, 0], length: D, samples: sz, at: (t) => [-W / 2, (t - 0.5) * D], cells: ny, cell: (m) => [0, m], along: (_x, z) => z + D / 2, border: on(OX, -W / 2), range: [OZ + D / 2, OZ + DD + D / 2] },
  ];
  // how far above the still level the water may come on a face (run-up, a toy's hump): ground higher than this
  // gets no wall
  const reach = flat ? 0 : 3 + 2 * (spec.swell?.height ?? 0);

  const pos: number[] = [];
  const nor: number[] = [];
  const cells: number[] = [];
  const wall: number[] = [];
  const idx: number[] = [];
  // (where the sea runs on past the slab, `water.far`, an open side has no wall: the far sea lies past it, and a wall's
  // top stood over it on the crests as a bright line along the slab's edge)
  // (with `?seacut=line` a side the land is cut on keeps its wall: no far sea lies past it, backdrop.ts)
  const E = farSides(ctx, solver);
  const farSide = (n: [number, number, number]): boolean => (n[0] > 0 ? E.px : n[0] < 0 ? E.mx : n[2] > 0 ? E.pz : E.mz);
  for (const f of faces) {
    if (!f.border) continue;
    if (farSide(f.n)) continue;
    // the skirt's samples along the domain's stretch of this side (one more at each end)
    const N = f.samples;
    const k0 = Math.max(0, Math.floor((f.range[0] / f.length) * (N - 1)));
    const k1 = Math.min(N - 1, Math.ceil((f.range[1] / f.length) * (N - 1)));
    const K = k1 - k0 + 1;
    const M = f.cells;
    if (K < 2) continue;
    // the bottom line
    const bx = new Float64Array(K);
    const by = new Float64Array(K);
    const bz = new Float64Array(K);
    const bs = new Float64Array(K);
    for (let k = 0; k < K; k++) {
      const t = (k0 + k) / (N - 1);
      const [x, z] = f.at(t);
      bx[k] = x;
      bz[k] = z;
      by[k] = borderHeight(x, z);
      bs[k] = t * f.length;
    }
    const groundAt = (s: number): number => {
      const u = Math.min(Math.max((s / f.length) * (N - 1) - k0, 0), K - 1);
      const k = Math.min(Math.floor(u), K - 2);
      return by[k] + (by[k + 1] - by[k]) * (u - k);
    };
    // the top line
    const ts = new Float64Array(M);
    const tg = new Float64Array(M);
    for (let m = 0; m < M; m++) {
      const [i, j] = f.cell(m);
      ts[m] = f.along(vx(i), vz(j));
      tg[m] = groundAt(ts[m]);
    }
    // vertices are made when a kept triangle first asks for them
    const topId = new Int32Array(M).fill(-1);
    const botId = new Int32Array(K).fill(-1);
    const push = (x: number, y: number, z: number, a: [number, number], b: [number, number], mixf: number, isTop: number, ground: number): number => {
      pos.push(x, y, z);
      nor.push(f.n[0], f.n[1], f.n[2]);
      cells.push(a[0], a[1], b[0], b[1]);
      wall.push(mixf, isTop, ground);
      return pos.length / 3 - 1;
    };
    const top = (m: number): number => {
      if (topId[m] < 0) {
        const c = f.cell(m);
        topId[m] = push(vx(c[0]), level, vz(c[1]), c, c, 0, 1, tg[m]);
      }
      return topId[m];
    };
    let under = 0;
    const bottom = (k: number): number => {
      if (botId[k] < 0) {
        // the two cells of the top line this sample lies between, and how far along
        while (under < M - 2 && ts[under + 1] < bs[k]) under++;
        const span = ts[under + 1] - ts[under];
        const mixf = span > 0 ? Math.min(Math.max((bs[k] - ts[under]) / span, 0), 1) : 0;
        botId[k] = push(bx[k], by[k], bz[k], f.cell(under), f.cell(under + 1), mixf, 0, by[k]);
      }
      return botId[k];
    };
    const limit = level + reach;
    let m = 0;
    let k = 0;
    while (m < M - 1 || k < K - 1) {
      if (k === K - 1 || (m < M - 1 && ts[m + 1] <= bs[k + 1])) {
        if (Math.min(tg[m], tg[m + 1], by[k]) < limit) idx.push(top(m), bottom(k), top(m + 1));
        m++;
      } else {
        if (Math.min(tg[m], by[k], by[k + 1]) < limit) idx.push(top(m), bottom(k), bottom(k + 1));
        k++;
      }
    }
  }
  if (idx.length === 0) return;

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  // the two cells whose level the vertex takes (a top vertex: its own cell twice) and how far between them
  geometry.setAttribute('cells', new BufferAttribute(new Float32Array(cells), 4));
  // (the mix between the two cells, 1 on the top line, world y of the border's ground at the vertex)
  geometry.setAttribute('wall', new BufferAttribute(new Float32Array(wall), 3));
  geometry.setIndex(new BufferAttribute(new Uint32Array(idx), 1));

  const F = (x: number): TslNode => float(x);
  const rgb = (c: ColorRepresentation): TslNode => {
    const k = new Color(c);
    return vec3(k.r, k.g, k.b);
  };
  // the surface's look (types.ts WaterLook, step 3b); read loosely so that this file stands without that type
  const look = lookLab(spec.look, ctx.query) as { absorption?: [number, number, number]; scattering?: number; deep?: ColorRepresentation } | undefined;
  const absorption = look?.absorption ?? ABSORPTION;
  const absorb: TslNode = vec3(absorption[0], absorption[1], absorption[2]);
  // the beam attenuation of what is seen through the water (absorption and scattering; surface.ts T)
  const sc = look?.scattering ?? 0;
  const beam: TslNode = vec3(absorption[0] + sc, absorption[1] + sc, absorption[2] + sc);
  const deepColour = new Color(look?.deep ?? DEEP);
  const deep: TslNode = vec3(deepColour.r, deepColour.g, deepColour.b);
  // the clear water just under the surface: the deep colour turned a little toward green, lighter and paler
  const hsl = { h: 0, s: 0, l: 0 };
  deepColour.getHSL(hsl);
  const aquaColour = new Color().setHSL(hsl.h - 0.055, hsl.s * 0.72, Math.min(0.64, hsl.l + 0.24));
  const aqua: TslNode = vec3(aquaColour.r, aquaColour.g, aquaColour.b);

  /** surface.ts's vertex stage for cell (i, j): where that mesh's vertex stands, and whether the cell is wet.
   *  Kept term for term (the neighbours' order, the sums) so that both meshes come to the same number. */
  const levelAt = (i: TslNode, j: TslNode): { y: TslNode; wet: TslNode } => {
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
    let y: TslNode = select(wetC, eta[4], select(count.greaterThan(0.5), esum.div(max(count, 1)), zC.sub(0.5))).toVar();
    // as surface.ts: the wind sea's height where the cell is wet (the border's vertices are all fine)
    if (windsea) y = y.add(windsea.lift(i, j, wet[4]));
    if (ripples) {
      // as surface.ts: the ripple layer's height where the cell is wet (the border's vertices take all of it)
      const lift: TslNode = F(0).toVar();
      If(ripples.awake.greaterThan(0.5), () => {
        lift.assign(ripples.atCell(i, j).x.mul(wet[4]));
      });
      return { y: y.add(lift), wet: wet[4] };
    }
    return { y, wet: wet[4] };
  };

  /** The open sides' fade (backdrop.ts): a wall along an open side goes with the surface there. */
  const openFade = openFadeOf(ctx, solver, backdrop);
  /** One of the two draws: 'veil' multiplies the frame by what the water lets through, 'light' adds its own. */
  const make = (part: 'veil' | 'light'): NodeMaterial => {
    const vTop: TslNode = varyingProperty('float', 'wallTop');
    const vGround: TslNode = varyingProperty('float', 'wallGround');
    const vWet: TslNode = varyingProperty('float', 'wallWet');
    let material: NodeMaterial;
    if (part === 'veil') {
      material = new NodeMaterial();
      material.lights = false;
    } else {
      // lit by the engine's sun, its shadow and the sky as any ground is; no mirror (the surface has that)
      const lit = new MeshPhysicalNodeMaterial();
      lit.roughness = 1;
      lit.metalness = 0;
      lit.specularIntensity = 0;
      material = lit;
    }
    material.name = `water wall ${part}`;
    material.transparent = true;
    material.depthWrite = false;

    material.positionNode = Fn(() => {
      const c: TslNode = attribute('cells', 'vec4');
      const w: TslNode = attribute('wall', 'vec3');
      const isTop = w.y.greaterThan(0.5);
      let top: TslNode;
      if (flat) {
        top = F(level);
        vWet.assign(1);
      } else {
        const a = levelAt(int(c.x.add(0.5)).toVar(), int(c.y.add(0.5)).toVar());
        const b = levelAt(int(c.z.add(0.5)).toVar(), int(c.w.add(0.5)).toVar());
        top = select(isTop, a.y, mix(a.y, b.y, w.x)).toVar();
        vWet.assign(mix(a.wet, b.wet, w.x));
      }
      vTop.assign(top);
      vGround.assign(w.z);
      return vec3(positionLocal.x, select(isTop, top, positionLocal.y), positionLocal.z);
    })();

    // ---- everything is measured on the face, in metres
    const y: TslNode = positionWorld.y;
    /** Below the surface line, above the bed's profile, and the water's whole depth at this place on the border. */
    const down: TslNode = max(vTop.sub(y), 0);
    const up: TslNode = max(y.sub(vGround), 0);
    const column: TslNode = max(vTop.sub(vGround), 0);
    /** Metres a pixel covers on the face. */
    const px: TslNode = max(length(vec2(dFdx(y), dFdy(y))), 1e-4);
    const cover: TslNode = smoothstep(FADE[0], FADE[1], vTop.sub(vGround)).mul(smoothstep(0, 0.12, vWet));
    // darker in the last metre over the bed, where there is water enough above for it to be dark
    const shade: TslNode = F(1).sub(F(0.45).mul(F(1).sub(smoothstep(0, 1.3, up))).mul(smoothstep(0.6, 3, down)));

    /** What of the frame behind is let through, and the wall's own albedo (both rgb). */
    let through: TslNode;
    let albedo: TslNode;
    if (opts.bands && opts.bands.length > 0) {
      // bands from the top down, each line between two a pixel wide unless the band asks for a blend
      const bands = opts.bands;
      let colour: TslNode = rgb(bands[0].color);
      let opacity: TslNode = F(bands[0].opacity ?? 0.92);
      let edge = 0;
      for (let b = 0; b + 1 < bands.length; b++) {
        edge += bands[b].thickness;
        const half: TslNode = max(F(bands[b].blend ?? 0), px.mul(1.5)).mul(0.5);
        const t: TslNode = smoothstep(F(edge).sub(half), F(edge).add(half), down);
        colour = mix(colour, rgb(bands[b + 1].color), t);
        opacity = mix(opacity, F(bands[b + 1].opacity ?? 0.92), t);
      }
      through = vec3(F(1).sub(opacity));
      albedo = colour.mul(opacity).mul(shade);
    } else {
      // the line of sight falls `sink` a metre and reaches the bed after `path` metres of water (the bed taken
      // as level from here in, and never nearer than half the column: the cut is not a pane of glass on sand)
      const sink: TslNode = max(normalize(positionWorld.sub(cameraPosition)).y.negate(), 0.2);
      const path: TslNode = up.add(column.mul(0.5)).div(sink);
      const kept: TslNode = exp(beam.mul(path).negate());
      through = kept.mul(exp(beam.mul(column.mul(1.15)).negate())).mul(shade);
      const body: TslNode = deep.mul(F(1).sub(kept)).mul(exp(absorb.mul(down.mul(0.8)).negate()));
      // the top metre: the light is strongest just under the surface
      const glow: TslNode = aqua.mul(exp(down.div(-3.5))).mul(F(1).sub(kept.y)).mul(0.65);
      albedo = body.add(glow).mul(shade);
    }
    // the rim: a line along the top edge, a tenth of a metre or a pixel and a half, whichever is wider
    if (opts.rim !== false) {
      const width: TslNode = max(F(0.12), px.mul(1.5));
      const rim: TslNode = F(1).sub(smoothstep(width.mul(0.4), width, down));
      albedo = mix(albedo, rgb(RIM), rim.mul(0.8));
      through = through.mul(F(1).sub(rim.mul(0.8)));
    }

    material.blending = CustomBlending;
    material.blendEquation = AddEquation;
    material.blendSrcAlpha = ZeroFactor;
    material.blendDstAlpha = OneFactor;
    if (part === 'veil') {
      material.colorNode = mix(vec3(1, 1, 1), through, cover);
      material.blendSrc = ZeroFactor;
      material.blendDst = SrcColorFactor;
    } else {
      material.colorNode = albedo.mul(cover);
      // Lit as a body of water, not as a painted board: the light comes down through the surface, so the
      // normal leans well up. The face away from the sun is darker and never black.
      material.normalNode = transformNormalToView(normalize(normalLocal.mul(0.36).add(vec3(0, 0.93, 0))));
      material.blendSrc = OneFactor;
      material.blendDst = OneFactor;
    }
    // with the surface, over to what stands behind the slab (backdrop.ts; `ctx.water.toBackdrop`)
    if (backdrop) fadeToBackdrop(ctx, material, part === 'veil' ? 'multiply' : 'add', backdrop, undefined, openFade);
    return material;
  };

  const sheet = (part: 'veil' | 'light', order: number): Mesh => {
    const m = new Mesh(geometry, make(part));
    m.name = `water wall ${part}`;
    m.renderOrder = order;
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = part === 'light';
    return m;
  };
  const mesh = sheet('veil', ctx.order.water);
  // the second draw rides on the first, as the surface's does (the engine frees both with the island)
  mesh.add(sheet('light', ctx.order.water + 0.5));
  mesh.name = 'water walls';
  ctx.world.add(mesh);
}
