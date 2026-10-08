// Node materials for the trees: foliage (every twig and leaf of every tree), wood, and the shade a tree lays on the
// ground. As with the sage, the geometry is not in vertex buffers: a vertex knows only "blade number, corner", the
// instance names its tree's rows in the library texture, and the vertex shader builds the triangle from the record.
//
// Shade comes from the material, since the island's shadow map is metres to a texel: every blade carries how much
// sky it sees and how deep it sits in the crown (under its bough, in towards the trunk), the far side of a crown
// seen through it is darker again, and a tree in a stand has its skirts shaded by its neighbours (the field's
// `crowd`). Nothing here reads, writes or compares depth beyond the ordinary test. TSL only, both backends.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { DEAD, DRY, LEAF, NEEDLE, PALE } from './grow';
import { ROW_SLOTS, SHADE_COLS, type Library } from './library';

/* eslint-disable @typescript-eslint/no-explicit-any */
const {
  Fn, abs, attribute, fwidth, cameraPosition, cameraProjectionMatrix, cameraWorldMatrix, clamp, cos, cross, dot, float, floor, fract, ivec2, length, max, min, mix,
  modelViewMatrix, modelWorldMatrixInverse, mx_noise_float, normalize, positionGeometry, pow, select, sin, smoothstep, sqrt, step, texture, textureLoad,
  transformDirection, uniform, vec2, vec3, vec4,
} = TSL as any;

const lin = (r: number, g: number, b: number): [number, number, number] => [r, g, b].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }) as [number, number, number];

/**
 * Albedos, linear, written as the sRGB they were read as. Sampled from Jack's frames (boxes x0,y0,x1,y1 in the crops):
 *   rays_trees_crop.jpg  conifers [700,380,750,470] mean (48,51,35), darkest fifth (28,31,18), lightest (75,78,61);
 *                        [545,430,590,520] (63,65,46) / (37,39,21) / (107,108,87); [1220,220,1290,330] (58,64,47)
 *                        aspen crowns [900,60,1000,110] (102,121,101); trunks [1180,75,1235,120] lightest (155,164,161)
 *   cover_trees_crop.jpg conifer [640,430,740,600] (47,54,30) / (31,41,21) / (71,73,49); aspen [770,410,840,470] (83,109,31)
 *   DSC_8047.jpg         spruce in shade [60,420,130,520] (16,23,24); cottonwood [195,300,240,370] (60,77,55), lightest (97,118,88)
 */
export const PALETTE = {
  needleIn: lin(58, 66, 50), needleOut: lin(102, 110, 80),
  dryIn: lin(92, 70, 50), dryOut: lin(138, 108, 76),
  leafFoot: lin(86, 114, 56), leafTip: lin(128, 152, 82),
  barkDark: lin(58, 50, 46), barkLight: lin(112, 100, 90),
  deadDark: lin(92, 86, 80), deadLight: lin(146, 140, 132),
  paleDark: lin(176, 178, 160), paleLight: lin(226, 226, 208), scar: lin(44, 42, 38),
};

export interface TreeUniforms {
  time: any;
  /** xy: the unit direction the wind blows towards (x east, y south); z: its speed, m/s */
  wind: any;
  /** 0 holds everything still, 1 lets the wind move it */
  sway: any;
  /** unit vector towards the sun (x east, y up, z south) */
  sun: any;
  /** per channel: the share of the light on open ground that is the sun's own */
  sunShare: any;
  /** how dark the ground goes at a trunk's foot under a closed crown, of what the open sky gives it */
  underCrown: any;
  /** device pixels to a metre of the trees' frame at one unit of depth (index.ts sets it each frame) */
  pxK: any;
}

export function makeUniforms(): TreeUniforms {
  return {
    time: uniform(0),
    wind: uniform(new THREE.Vector3(0.695, 0.719, 2.9)),
    sway: uniform(1),
    sun: uniform(new THREE.Vector3(-0.545, 0.755, 0.365)),
    sunShare: uniform(new THREE.Vector3(0.75, 0.72, 0.68)),
    underCrown: uniform(0.5),
    pxK: uniform(4000),
  };
}

const c3 = (c: readonly [number, number, number]) => vec3(c[0], c[1], c[2]);
const yawed = (v: any, c: any, s: any) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
const towardsEye = (p: any) => {
  const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
  const axis = modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(0, 0, 1, 0))).xyz;
  const ortho = cameraProjectionMatrix.element(3).element(3);
  return normalize(mix(eye.sub(p), axis, ortho));
};
const record = (tex: THREE.Texture, slot: any, row0: any) => {
  const r = floor(slot.add(0.5).div(ROW_SLOTS));
  const x = slot.sub(r.mul(ROW_SLOTS)).mul(3), y = r.add(row0);
  const at = (k: number) => textureLoad(tex, ivec2(vec2(x.add(k + 0.25), y.add(0.25))));
  return [at(0), at(1), at(2)];
};
const hash1 = (x: any) => fract(sin(x.mul(12.9898)).mul(43758.5453));
const hash4 = (x: any) => fract(sin(vec4(x, x.add(17.13), x.add(31.71), x.add(59.3)).mul(12.9898)).mul(43758.5453));
/** the narrowest a needle or a leaf is drawn, device pixels; a needle tuft's and an aspen leaf's own width, metres; a tuft's length over its width; how much wider than its twig a spray is */
const FINE_PX = 1.6, NEEDLE_W = 0.005, LEAF_W = 0.08, NEEDLE_ASPECT = 3.5, SPRAY = 2;

/**
 * The wind on a tree: one displacement over the tree's own frame, shared by foliage and wood, so nothing parts from
 * what it grows on. The stem bends from the foot by the square of the height (the foot never moves); each bough bobs
 * by the square of its distance out from the stem, its phase running slowly up and round the crown, so the tiers
 * move apart from one another and each bough moves whole. Gusts are trains 46 m long riding downwind.
 * p: the point's anchor (x east, y up, z south). foot: the tree's foot. tall: its height. flex: how readily it gives.
 */
export function swayOffset(U: TreeUniforms) {
  return Fn(([p, foot, tall, flex]: any[]) => {
    const dir = U.wind.xy, speed = U.wind.z;
    const rel = p.sub(foot);
    const h = rel.y.div(tall).clamp(0, 1.3);
    const along = dot(foot.xz, dir), across = dot(foot.xz, vec2(dir.y.negate(), dir.x));
    const gust = sin(along.sub(U.time.mul(speed)).mul(6.2832 / 46).add(sin(across.mul(0.07)).mul(1.3))).mul(0.5).add(0.5);
    const push = speed.mul(speed).mul(U.sway).mul(flex);
    // a 15 m conifer's top moves about 6 cm at 3 m/s
    const lean = float(0.35).add(gust.mul(0.65)).mul(push).mul(0.00045).mul(h.mul(h)).mul(tall);
    const out = length(rel.xz);
    const phase = rel.y.mul(0.7).add(rel.x.mul(0.25)).add(rel.z.mul(0.2)).add(foot.x.mul(0.7)).add(foot.z.mul(0.37));
    const bob = sin(U.time.mul(2.1).add(phase)).mul(0.6).add(sin(U.time.mul(3.4).add(phase.mul(1.7))).mul(0.4)).mul(float(0.45).add(gust.mul(0.55)));
    // a bough's tip 2.5 m out rides about 2.5 cm up and down at 3 m/s
    const reach = out.mul(out).mul(push).mul(0.0005);
    const drift = lean.add(bob.mul(reach).mul(0.5));
    return vec3(dir.x.mul(drift), bob.mul(reach), dir.y.mul(drift));
  });
}

/**
 * Foliage. Geometry attribute `position` = (blade number, corner 0|1|2, 0). Instance attributes: iPos (the foot,
 * yaw), iLod (first row, blades kept, how much larger each kept blade is drawn, the tree's scale), iTint (hue -1..1,
 * value -1..1, crowd 0..1, the tree's height in metres).
 */
export function foliageMaterial(lib: Library, U: TreeUniforms): THREE.MeshLambertNodeMaterial {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  const slot = positionGeometry.x, corner = positionGeometry.y;
  const iPos = attribute('iPos', 'vec4'), iLod = attribute('iLod', 'vec4'), iTint = attribute('iTint', 'vec4');
  const [t0, t1, t2] = record(lib.blades, slot, iLod.x);
  const skyI = floor(t0.w.add(0.5).div(32)), sky = skyI.div(31), deep = t0.w.sub(skyI.mul(32)).div(31);
  const kv = t2.z.add(0.5), valI = floor(kv.div(8)), kind = floor(kv).sub(valI.mul(8)), val = valI.div(127);
  const is = (k: number) => float(1).sub(abs(kind.sub(k)).clamp(0, 1));
  const leaf = is(LEAF), dry = is(DRY);

  const ny = float(1).sub(abs(t2.x)).sub(abs(t2.y)), fold = max(ny.negate(), 0);
  const crownN = normalize(vec3(t2.x.add(select(t2.x.greaterThanEqual(0), fold.negate(), fold)), ny, t2.y.add(select(t2.y.greaterThanEqual(0), fold.negate(), fold))));
  const len = max(length(t1.xyz), 1e-5), dir = t1.xyz.div(len);
  const sg = select(dir.z.greaterThanEqual(0), float(1), float(-1)), a = float(-1).div(sg.add(dir.z)), b = dir.x.mul(dir.y).mul(a);
  const b1 = vec3(sg.mul(dir.x).mul(dir.x).mul(a).add(1), sg.mul(b), sg.mul(dir.x).negate()), b2 = vec3(b, dir.y.mul(dir.y).mul(a).add(sg), dir.y.negate());
  const side = b1.mul(cos(t2.w)).add(b2.mul(sin(t2.w)));

  // thinning: blades past the kept count are gone, the last of the kept shrink away, the rest are drawn larger
  const keep = iLod.y, grow = iLod.z;
  const shown = clamp(keep.sub(slot).div(max(keep.mul(0.15), 1)), 0, 1);
  const lenK = pow(grow, 0.9), widK = pow(grow, 1.1);
  // a blade that grows is drawn back into the crown, so the outline does not swell
  const mid = t0.xyz.add(t1.xyz.mul(0.5)).sub(crownN.mul(len.mul(lenK.sub(1)).mul(0.32)));
  const half = t1.xyz.mul(lenK.mul(0.5));
  // Every blade is a triangle with its point where it leaves its twig (or stalk), widening to its far end. An aspen's
  // is a leaf. A conifer's is the card a spray of needles is cut from (below), so it is drawn SPRAY times wider than
  // the twig: the cutting leaves a kite of raked needles inside it and none of the triangle's own outline.
  const wide = clamp(corner, 0, 1), run = wide.mul(2).sub(1), across = corner.sub(1.5).mul(2).mul(wide), tipward = wide;
  const halfW = t1.w.mul(widK).mul(mix(float(SPRAY), float(1), leaf));
  const local = mid.add(half.mul(run).add(side.mul(across).mul(halfW)).mul(shown));

  const cy = cos(iPos.w), sy = sin(iPos.w);
  const still = yawed(local.mul(iLod.w), cy, sy).add(iPos.xyz);
  const anchor = yawed(t0.xyz.mul(iLod.w), cy, sy).add(iPos.xyz);
  const bladeN = yawed(normalize(cross(dir, side)), cy, sy);
  // an aspen leaf quakes on its stalk: its wide end swings across its own face; a twig's point barely trembles
  const tremble = sin(U.time.mul(hash1(slot.add(iPos.x)).mul(7).add(9)).add(hash1(slot.mul(1.7).add(iPos.z)).mul(6.2832)));
  const free = wide;
  // (a far blade stands for many and does not tremble as one: the tremble is of the blade's own length and dies with thinning)
  const flutter = bladeN.mul(tremble).mul(free).mul(len).mul(U.wind.z).mul(mix(0.006, 0.11, leaf)).mul(U.sway).div(grow.mul(grow));
  m.positionNode = still.add(swayOffset(U)(anchor, iPos.xyz, iTint.w, mix(float(1), float(1.5), leaf))).add(flutter);

  // ---- shade and colour, per vertex
  const eye = towardsEye(still);
  const crownW = yawed(crownN, cy, sy);
  const near = smoothstep(-0.55, 0.3, dot(crownW, eye));
  const outward = bladeN.mul(select(dot(bladeN, crownW).greaterThanEqual(0), float(1), float(-1)));
  const calm = clamp(grow.sub(1).div(5), 0, 1);
  const n = normalize(normalize(mix(outward, crownW, mix(mix(0.66, 0.5, leaf), 0.86, calm))).add(U.sun.mul(mix(0.22, 0.55, leaf))));
  m.normalNode = normalize(transformDirection(n, modelViewMatrix).toVarying('vTreeN'));

  const foot = c3(PALETTE.needleIn).mul(is(NEEDLE)).add(c3(PALETTE.dryIn).mul(dry)).add(c3(PALETTE.leafFoot).mul(leaf));
  const tip = c3(PALETTE.needleOut).mul(is(NEEDLE)).add(c3(PALETTE.dryOut).mul(dry)).add(c3(PALETTE.leafTip).mul(leaf));
  const value = mix(val, float(0.5), calm.mul(0.7)).sub(0.5).mul(0.6).add(1).add(iTint.y.mul(0.1));
  const hue = iTint.x.add(hash1(slot.mul(0.37).add(3.1)).sub(0.5).mul(mix(0.7, 0.2, calm)));
  // hue: towards blue-green (negative, a spruce) or towards olive (positive)
  const lean = mix(vec3(hue.mul(0.07).add(1), 1, hue.mul(-0.2).add(1)), vec3(1), dry);
  const albedo = mix(foot, tip, tipward.mul(0.8).add(0.1)).mul(value).mul(lean);

  // the sun reaches a blade less the deeper it sits; the sky by what was reckoned when the tree was grown; and in a
  // stand the neighbours take both from the lower crown
  const hfrac = still.y.sub(iPos.y).div(iTint.w).clamp(0, 1);
  const crowd = iTint.z;
  // (an aspen's leaves pass light: the inside of its crown is green, not dark)
  const sunReach = max(float(1).sub(deep.mul(mix(0.8, 0.55, leaf))).mul(mix(mix(0.5, 0.7, leaf), 1, near)).mul(mix(float(1), smoothstep(0.08, 0.7, hfrac), crowd.mul(0.8))), mix(0.17, 0.3, leaf));
  const skyReach = mix(0.52, 1, sky).mul(mix(0.72, 1, near)).mul(mix(float(1), mix(0.5, 1, hfrac), crowd));
  // No blade is drawn as a plain triangle once it is larger than a needle tuft (a leaf): the pixel shader cuts the
  // card into a fan of slivers from its point, `fan` across by `rows` along, a sliver to a cell, each FINE_PX wide
  // on screen or a tuft's own width where that is wider. No two are alike: each has its own foot, length (it may lie
  // over the row above), lean, curl and width, and a pixel asks the six that can reach it (the sage's leaves, the
  // same way). A conifer's cells stop short at the fan's sides, so the spray is a ragged kite. Edges are a ramp a
  // pixel wide, which alpha to coverage turns into covered samples.
  const lie = vec2(across, wide).toVarying('vTreeLie');
  const fine = float(FINE_PX).mul(mix(max(modelViewMatrix.mul(vec4(anchor, 1)).z.negate(), 0.1), float(1), cameraProjectionMatrix.element(3).element(3))).div(U.pxK).div(iLod.w);
  const unitW = max(mix(float(NEEDLE_W), float(LEAF_W), leaf), fine);
  const cutV = vec4(
    max(floor(halfW.mul(2).div(unitW).add(0.5)), 1),
    max(floor(len.mul(lenK).div(unitW.mul(mix(float(NEEDLE_ASPECT), float(1.15), leaf))).add(0.5)), 1),
    hash1(slot.mul(0.731).add(iPos.x.mul(3.1)).add(iPos.z)), leaf).toVarying('vTreeCut');
  const fan = floor(cutV.x.add(0.5)), rows = floor(cutV.y.add(0.5)), card = cutV.z, lf = cutV.w;
  const cut = clamp(fan.add(rows).sub(2), 0, 1), cutL = clamp(rows.sub(1), 0, 1);
  const u01 = clamp(lie.x.div(max(lie.y, 1e-4)).mul(0.5).add(0.5), 0, 0.9999);
  const pxU = fwidth(u01), pxL = fwidth(lie.y).mul(rows);
  const along0 = lie.y.mul(rows).add(hash1(card.mul(17.3)).sub(0.5).mul(cutL)), row0 = floor(along0);
  const sliver = (dr: number, dc: number) => {
    const r = row0.add(dr), y = along0.sub(r);
    const fr = max(floor(fan.mul(r.add(1)).div(rows).add(0.5)), 1);
    const shift = hash1(r.mul(3.7).add(card.mul(29.1))).mul(cutL);
    const x = u01.mul(fr).add(shift), c = floor(x).add(dc);
    const h = hash4(c.mul(2.11).add(r.mul(5.3)).add(card.mul(91.7)));
    const t = y.sub(h.w.mul(0.35).mul(cutL)).div(mix(mix(0.85, 1, h.x), mix(0.75, 1.5, h.x), cutL));
    const lean = h.z.sub(0.5).mul(2.2), curl = fract(h.y.mul(7.3)).sub(0.5);
    const off = x.sub(c.add(0.5).add(h.y.sub(0.5).mul(0.5)).add(lean.mul(t)).add(curl.mul(t).mul(t)));
    // a needle tuft is a lance, a leaf is round; (below zero outside its length, so nothing is left of it there)
    const shape = mix(min(t.mul(5).add(0.35), float(1).sub(t).mul(3)), min(t.mul(float(1).sub(t)).mul(6.4), 1), lf);
    const uc = c.add(0.5).sub(shift).div(fr).mul(2).sub(1);
    const alive = step(r.add(0.5).div(rows), float(1.08).sub(pow(abs(uc), 1.5).mul(0.8).mul(float(1).sub(lf))).add(h.z.sub(0.5).mul(0.25)));
    const halfS = fract(h.x.mul(5.7)).mul(0.5).add(0.7).mul(mix(0.8, 0.92, lf)).mul(0.5).mul(shape);
    const alpha = clamp(halfS.sub(abs(off)).div(max(pxU.mul(fr), 1e-4)).add(0.5), 0, 1).mul(clamp(t.div(max(pxL, 1e-4)).add(0.5), 0, 1)).mul(alive);
    return { alpha, own: h.w };
  };
  let { alpha: cover, own } = sliver(0, 0);
  for (const [dr, dc] of [[0, -1], [0, 1], [-1, 0], [-1, -1], [-1, 1]]) {
    const k = sliver(dr, dc);
    own = select(k.alpha.greaterThan(cover), k.own, own); cover = max(cover, k.alpha);
  }
  m.opacityNode = mix(float(1), cover, cut);
  m.alphaTest = 0.01;
  m.alphaToCoverage = true;
  // each sliver has its own lightness, and a spray is darker at its stem than at its tips
  const tone = mix(float(1), own.mul(0.6).add(0.7), cut).mul(mix(0.82, 1.08, lie.y));
  m.colorNode = albedo.mul(sunReach).toVarying('vTreeColour').mul(tone);
  m.aoNode = skyReach.div(sunReach).toVarying('vTreeSky');
  return m;
}

/**
 * The far form: what a tree is where its blades are too few to carry it (index.ts draws it under 400 kept blades,
 * and alone below FAR_LO pixels to the metre). Three alpha-cut triangles: two upright and crossed (a conifer's a
 * spire of drooping tiers with ragged ends, point up; an aspen's a crown of bunches on a pale stem, point down) and
 * one level at the crown's skirt (the crown from above). Geometry `position` = (card 0|1|2, corner 0|1|2, 0).
 * Instance attributes: iPos (the foot, yaw), iShape (height, radius, the share of the height below the crown, 1 for
 * an aspen), iTint (as the foliage's, but its last: 0..1 as the tree's own blades come in over it, when it is their dark inside).
 */
export function spireMaterial(U: TreeUniforms): THREE.MeshLambertNodeMaterial {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  const card = positionGeometry.x, corner = positionGeometry.y;
  const iPos = attribute('iPos', 'vec4'), iShape = attribute('iShape', 'vec4'), iTint = attribute('iTint', 'vec4');
  const tall = iShape.x, R = iShape.y, base = iShape.z, aspen = iShape.w;
  const level = clamp(card.sub(1), 0, 1), wide = clamp(corner, 0, 1), sgn = corner.sub(1.5).mul(2).mul(wide);
  const xU = sgn.mul(mix(1.3, 1.8, aspen)), yU = mix(float(1.04).mul(float(1).sub(wide)), wide.mul(1.04), aspen);
  const ang = corner.mul(2.0944), xL = cos(ang).mul(2.3), zL = sin(ang).mul(2.3);
  const yL = base.add(float(1).sub(base).mul(mix(0.1, 0.55, aspen)));
  const turn = iPos.w.add(card.mul(1.5708)), ct = cos(turn), st = sin(turn);
  const p = yawed(vec3(mix(xU, xL, level).mul(R), mix(yU, yL, level).mul(tall), level.mul(zL).mul(R)), ct, st).add(iPos.xyz);
  m.positionNode = p.add(swayOffset(U)(p, iPos.xyz, tall, float(1)));
  const out = yawed(vec3(mix(sgn, xL.mul(0.4), level), 0, level.mul(zL).mul(0.4)), ct, st);
  const n = normalize(out.mul(0.75).add(vec3(0, mix(0.5, 1, level), 0)).add(towardsEye(p).mul(0.35)).add(U.sun.mul(0.25)));
  m.normalNode = normalize(transformDirection(n, modelViewMatrix).toVarying('vSpireN'));

  const q = vec3(mix(xU, xL, level), mix(yU, zL, level), level).toVarying('vSpireAt');
  const k = vec4(base, aspen, tall, fract(iPos.x.mul(0.37).add(iPos.z.mul(0.73)))).toVarying('vSpireOf');
  const rad = R.toVarying('vSpireR');
  const x = q.x, ax = abs(x), kb = k.x, seed = k.w, crown = max(float(1).sub(kb), 0.05);
  // a conifer side on: tiers that droop outward, each bough its own length, its end in two or three teeth
  const yy = q.y.sub(kb).div(crown);
  const prof = pow(clamp(float(1).sub(yy), 0, 1), 0.8).mul(smoothstep(-0.04, 0.04, yy));
  const b = yy.mul(max(k.z.mul(crown).mul(1.5), 4)).add(ax.mul(2.2)).add(seed.mul(7)).add(sin(yy.mul(9).add(seed.mul(40))).mul(0.5));
  const band = floor(b), f = b.sub(band), fw = fwidth(b), far = smoothstep(0.35, 0.9, fw), sideOf = step(0, x);
  const hb = hash1(band.mul(3.1).add(sideOf.mul(1.7)).add(seed.mul(57)));
  const tooth = hash1(band.mul(5.3).add(floor(f.mul(3)).mul(2.9)).add(sideOf.mul(11)).add(seed.mul(13)));
  // (where the tiers are under a pixel they are let go for their mean)
  const reach = prof.mul(mix(hb.mul(0.4).add(0.6).mul(tooth.mul(0.3).add(0.7)), float(0.68), far));
  const out01 = ax.div(max(reach, 1e-3)), th = mix(float(1), float(0.5), smoothstep(0.35, 1, out01));
  const tiers = mix(clamp(f.div(max(fw, 1e-4)).add(0.5), 0, 1).mul(clamp(th.sub(f).div(max(fw, 1e-4)).add(0.5), 0, 1)), th, far);
  const pxX = max(fwidth(x), 1e-4);
  const aCon = clamp(reach.sub(ax).div(pxX).add(0.5), 0, 1).mul(tiers);
  const lightCon = mix(mix(0.6, 1.12, clamp(f.div(th), 0, 1)), float(0.86), far).mul(mix(0.72, 1, clamp(out01, 0, 1)));
  // an aspen side on: bunches of leaves about the crown's middle, sky between the outer ones, a pale stem under it
  const cyc = kb.add(crown.mul(0.52)), e = vec2(x, q.y.sub(cyc).div(crown.mul(0.5))), rr = length(e);
  const lump = (v: any, grid: number) => hash4(floor(v.x.mul(grid).add(seed.mul(9))).mul(7.1).add(floor(v.y.mul(grid).add(seed.mul(5))).mul(13.7)).add(seed.mul(31)));
  const bunch = lump(e, 3.1);
  const aLeaf = clamp(bunch.x.mul(0.34).add(0.7).sub(rr).div(max(fwidth(rr), 1e-4)).add(0.5), 0, 1).mul(step(bunch.y, mix(1.0, 0.8, smoothstep(0.35, 0.9, rr))));
  const stem = clamp(float(0.09).div(max(rad, 0.05)).sub(ax).div(pxX).add(0.5), 0, 1).mul(step(q.y, cyc)).mul(step(0, q.y)).mul(float(1).sub(aLeaf));
  // either from above
  const rl = length(q.xy), star = lump(q.xy, 2.7);
  const aTop = clamp(star.x.mul(0.3).add(0.72).sub(rl).div(max(fwidth(rl), 1e-4)).add(0.5), 0, 1);
  const isLevel = step(0.5, q.z), isAspen = step(0.5, k.y);
  m.opacityNode = mix(mix(aCon, max(aLeaf, stem), isAspen), aTop, isLevel);
  m.alphaTest = 0.01;
  m.alphaToCoverage = true;

  const hue = iTint.x, lean = vec3(hue.mul(0.07).add(1), 1, hue.mul(-0.2).add(1));
  const albedo = mix(mix(c3(PALETTE.needleIn), c3(PALETTE.needleOut), 0.4), mix(c3(PALETTE.leafFoot), c3(PALETTE.leafTip), 0.5), aspen).mul(iTint.y.mul(0.1).add(1)).mul(lean);
  const hf = mix(yU, yL, level).clamp(0, 1), crowd = iTint.z;
  const sunReach = max(float(0.5).mul(mix(float(1), smoothstep(0.08, 0.7, hf), crowd.mul(0.8))), 0.17);
  const skyReach = float(0.74).mul(mix(float(1), mix(0.5, 1, hf), crowd));
  const light = mix(mix(lightCon, mix(0.8, 1.1, bunch.z), isAspen), mix(0.75, 1.1, clamp(rl, 0, 1)).mul(mix(0.85, 1.1, star.z)), isLevel);
  m.colorNode = mix(albedo.mul(sunReach).mul(mix(float(1), float(0.5), iTint.w)).toVarying('vSpireColour').mul(light), c3(PALETTE.paleLight).mul(0.45), stem.mul(isAspen).mul(float(1).sub(isLevel)));
  m.aoNode = skyReach.div(sunReach).toVarying('vSpireSky');
  return m;
}

/**
 * Wood: each segment a tapering ribbon turned to the eye and shaded round. Geometry `position` = (segment number,
 * -1|+1 across, 0|1 along). Instance attributes as the foliage's, with iLod = (first row, segments kept, 1, scale).
 */
export function woodMaterial(lib: Library, U: TreeUniforms): THREE.MeshLambertNodeMaterial {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  const slot = positionGeometry.x, u = positionGeometry.y, v = positionGeometry.z;
  const iPos = attribute('iPos', 'vec4'), iLod = attribute('iLod', 'vec4'), iTint = attribute('iTint', 'vec4');
  const [t0, t1, t2] = record(lib.wood, slot, iLod.x);
  const cy = cos(iPos.w), sy = sin(iPos.w);
  const sway = swayOffset(U);
  const flex = mix(float(1), float(1.5), clamp(t2.y.sub(1), 0, 1));
  const end = (p: any) => { const w = yawed(p.mul(iLod.w), cy, sy).add(iPos.xyz); return w.add(sway(w, iPos.xyz, iTint.w, flex)); };
  const a = end(t0.xyz), b = end(t1.xyz);
  const p = mix(a, b, v);
  const eye = towardsEye(p);
  const axis = normalize(b.sub(a));
  const ac = cross(axis, eye);
  const across = ac.div(max(length(ac), 1e-4));
  const shown = clamp(iLod.y.sub(slot).div(max(iLod.y.mul(0.12), 1)), 0, 1);
  const rad = mix(t0.w, t1.w, v).mul(iLod.w).mul(iLod.z).mul(shown);
  m.positionNode = p.add(across.mul(u).mul(rad)).add(axis.mul(v.mul(2).sub(1)).mul(rad).mul(0.6));
  const n = normalize(eye.mul(sqrt(float(1).sub(u.mul(u).mul(0.72)))).add(across.mul(u).mul(0.85)));
  m.normalNode = normalize(transformDirection(n, modelViewMatrix).toVarying('vTWoodN'));
  const run = t2.z.add(mix(float(0), length(t1.xyz.sub(t0.xyz)), v));
  const st = vec2(u.mul(1.5).add(t2.w.mul(37)), run.mul(9)).toVarying('vTWoodSt');
  const type = t2.y.toVarying('vTWoodType');
  const grain = smoothstep(0.2, 0.8, mx_noise_float(st.mul(vec2(1, 2.6))).mul(0.5).add(0.5).mul(0.65).add(mx_noise_float(st.mul(vec2(3.1, 9))).mul(0.5).add(0.5).mul(0.35)));
  const bark = mix(c3(PALETTE.barkDark), c3(PALETTE.barkLight), grain);
  const dead = mix(c3(PALETTE.deadDark), c3(PALETTE.deadLight), grain);
  // an aspen's bark: pale and smooth, with dark scars lying across the stem and a rough dark butt
  const scars = smoothstep(0.28, 0.5, mx_noise_float(st.mul(vec2(0.9, 0.55)).add(vec2(0, 11))).mul(0.6).add(mx_noise_float(st.mul(vec2(2.2, 0.21))).mul(0.4)));
  const butt = float(1).sub(smoothstep(0.2, 1.3, run.toVarying('vTWoodRun')));
  const pale = mix(mix(c3(PALETTE.paleDark), c3(PALETTE.paleLight), grain), c3(PALETTE.scar), max(scars.mul(0.85), butt.mul(grain.mul(0.5).add(0.3))));
  const isDead = float(1).sub(abs(type.sub(DEAD)).clamp(0, 1)), isPale = float(1).sub(abs(type.sub(PALE)).clamp(0, 1));
  const reach = t2.x.toVarying('vTWoodSky');
  m.colorNode = mix(mix(bark, dead, isDead), pale, isPale).mul(mix(0.55, 1, reach));
  m.aoNode = mix(0.75, 1.4, reach);
  return m;
}

/**
 * The shade a tree lays on the ground: one strip per tree along the sun's bearing, multiplying what is under it by
 * the tree's own shadow (library.ts, shadows), stretched if the sun stands other than where the library reckoned it;
 * round the foot the sky is shut out as well. It follows the ground at four stations along its length. Drawn after
 * the ground, before anything else transparent; it writes no depth.
 * Geometry `position` = (-1..1 across, 0, 0..1 along). Instance attributes: iPos (foot), iFoot (tile, half-width,
 * length beyond the foot, crown radius; metres), iSlope (the ground's height above the foot at the three farther
 * stations, and its rise per metre across).
 */
export function shadeMaterial(lib: Library, U: TreeUniforms, lift: number): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.DstColorFactor; m.blendDst = THREE.ZeroFactor;
  m.blendEquationAlpha = THREE.AddEquation; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
  m.toneMapped = false; m.fog = false;
  const iPos = attribute('iPos', 'vec4'), iFoot = attribute('iFoot', 'vec4'), iSlope = attribute('iSlope', 'vec4');
  const u = positionGeometry.x, v = positionGeometry.z;
  const level = max(length(U.sun.xz), 1e-4), away = U.sun.xz.div(level).negate();
  const stretch = level.div(max(U.sun.y, 0.2)).div(lib.cot);
  const a0 = v.mul(iFoot.z.add(iFoot.y)).sub(iFoot.y);
  const along = a0.mul(select(a0.greaterThan(0), stretch, float(1))), cross1 = u.mul(iFoot.y);
  const v3 = v.mul(3);
  const h = iSlope.x.mul(clamp(v3, 0, 1)).add(iSlope.y.sub(iSlope.x).mul(clamp(v3.sub(1), 0, 1))).add(iSlope.z.sub(iSlope.y).mul(clamp(v3.sub(2), 0, 1)));
  m.positionNode = vec3(
    iPos.x.add(away.x.mul(along)).sub(away.y.mul(cross1)),
    iPos.y.add(h).add(cross1.mul(iSlope.w)).add(lift),
    iPos.z.add(away.y.mul(along)).add(away.x.mul(cross1)),
  );
  const tile = iFoot.x.toVarying('vTShadeTile'), crownR = iFoot.w.toVarying('vTShadeCrown');
  const uv = vec2(u.mul(0.5).add(0.5), v).toVarying('vTShadeUv');
  const from = vec2(cross1, along).toVarying('vTShadeFrom');
  const tx = tile.sub(floor(tile.add(0.5).div(SHADE_COLS)).mul(SHADE_COLS)), ty = floor(tile.add(0.5).div(SHADE_COLS));
  const padU = 0.5 / 48, padV = 0.5 / 192;
  const cover = texture(lib.shadows, vec2(tx.add(clamp(uv.x, padU, 1 - padU)).div(SHADE_COLS), ty.add(clamp(uv.y, padV, 1 - padV)).div(lib.shadeRows))).r;
  const lit = float(1).sub(cover.mul(0.86));
  const open = float(1).sub(float(1).sub(U.underCrown).mul(float(1).sub(smoothstep(crownR.mul(0.25), crownR.mul(1.1), length(from)))));
  // (iPos.w: 1 for a tree alone, less in a stand, where five and six shades lie over one another: each is weakened
  // so that together they come to about one tree's shade, since the light can only be stopped once)
  m.colorNode = pow(U.sunShare.mul(lit).add(vec3(1).sub(U.sunShare).mul(open)), vec3(iPos.w.toVarying('vTShadeW')));
  m.opacityNode = float(1);
  return m;
}
