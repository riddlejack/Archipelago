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
  Fn, abs, attribute, fwidth, cameraPosition, cameraProjectionMatrix, cameraWorldMatrix, clamp, cos, cross, dot, float, floor, fract, ivec2, length, max, mix,
  modelViewMatrix, modelWorldMatrixInverse, mx_noise_float, normalize, positionGeometry, pow, select, sin, smoothstep, sqrt, texture, textureLoad,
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
}

export function makeUniforms(): TreeUniforms {
  return {
    time: uniform(0),
    wind: uniform(new THREE.Vector3(0.695, 0.719, 2.9)),
    sway: uniform(1),
    sun: uniform(new THREE.Vector3(-0.545, 0.755, 0.365)),
    sunShare: uniform(new THREE.Vector3(0.75, 0.72, 0.68)),
    underCrown: uniform(0.5),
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
  const leaf = is(LEAF), dry = is(DRY), needle = is(NEEDLE).add(dry);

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
  // A leaf is a triangle with its point at the stalk and its wide end at the tip. A twig is a lance: pointed where it
  // leaves the branchlet and at its far end, with its one wide corner a third of the way out to one side (which side
  // is the blade's roll), so a spray of them has no flat ends to read as arrowheads.
  const wide = clamp(corner, 0, 1), c0 = float(1).sub(wide), c2 = clamp(corner.sub(1), 0, 1);
  const run = mix(c0.mul(2).sub(1).add(c2.mul(0.7)), wide.mul(2).sub(1), leaf);
  const across = mix(c2.mul(2), corner.sub(1.5).mul(2).mul(wide), leaf);
  const tipward = mix(run.mul(0.5).add(0.5), wide, leaf);
  const local = mid.add(half.mul(run).add(side.mul(across).mul(t1.w).mul(widK)).mul(shown));

  const cy = cos(iPos.w), sy = sin(iPos.w);
  const still = yawed(local.mul(iLod.w), cy, sy).add(iPos.xyz);
  const anchor = yawed(t0.xyz.mul(iLod.w), cy, sy).add(iPos.xyz);
  const bladeN = yawed(normalize(cross(dir, side)), cy, sy);
  // an aspen leaf quakes on its stalk: its wide end swings across its own face; a twig's point barely trembles
  const tremble = sin(U.time.mul(hash1(slot.add(iPos.x)).mul(7).add(9)).add(hash1(slot.mul(1.7).add(iPos.z)).mul(6.2832)));
  const free = mix(c0, wide, leaf);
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
  // a twig large enough on screen shows its needles: ranks raked forward off a darker stem, light and dark by turns
  // about the twig's own mean (so nothing changes as they fall under a pixel and are let go)
  const lie = vec3(c2, tipward, needle).toVarying('vTreeLie');
  const x = lie.x.div(max(float(1).sub(abs(lie.y.sub(0.35))).mul(1.5), 1e-3)).clamp(0, 1);
  const phase = lie.y.mul(13).add(x.mul(2.4));
  const seen = float(1).sub(smoothstep(0.22, 0.5, fwidth(phase))).mul(lie.z);
  const comb = mix(float(1), mix(0.74, 1.24, smoothstep(0.3, 0.7, abs(fract(phase).sub(0.5)).mul(2))).mul(mix(0.7, 1.04, smoothstep(0.06, 0.22, x))), seen);
  m.colorNode = albedo.mul(sunReach).toVarying('vTreeColour').mul(comb);
  m.aoNode = skyReach.div(sunReach).toVarying('vTreeSky');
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
  m.colorNode = U.sunShare.mul(lit).add(vec3(1).sub(U.sunShare).mul(open));
  m.opacityNode = float(1);
  return m;
}
