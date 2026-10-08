// Node materials for the sage: leaves (every blade of every plant), wood, and the shade the plants lay on the ground.
//
// The geometry is not in vertex buffers. A vertex knows only "blade number, corner"; the instance says which
// plant of the library it is drawing and how many of that plant's blades to keep; the vertex shader reads the
// blade's record from the library texture (library.ts) and builds the triangle. One draw is therefore "N blades of
// whatever plants these instances are", and every level of detail of every plant comes out of a few such draws.
//
// Shade comes from the material itself, since the island's shadow map is metres to a texel: each blade carries how
// much sky it sees (grown with the plant, by marching through its crown) and how deep it sits along the crown's own
// normal; blades on the far side of a crown, seen through it, are darker again. Nothing here reads or writes
// depth, offsets polygons or compares depths, so it is the same under standard and reversed-z depth.
// TSL only, both backends.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { FOOT_COLS, ROW_SLOTS, type Library } from './library';
import { PALETTE } from './palette';
import { swayOffset } from './sway';
import { DRY_LEAF, GRASS_BLADE, GRASS_SEED, INNER_LEAF, RABBIT_FLOWER, RABBIT_LEAF, SAGE_LEAF, SAGE_STALK } from './types';

// TSL's published types are narrower than its nodes: the graph is checked by running it on both backends.
/* eslint-disable @typescript-eslint/no-explicit-any */
const {
  Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraWorldMatrix, clamp, cos, cross, dot, float, floor, fract, ivec2, length, max, min, mix,
  modelViewMatrix, modelWorldMatrixInverse, mx_noise_float, normalize, positionGeometry, pow, select, sin, smoothstep, sqrt, texture, textureLoad,
  step, transformDirection, uniform, vec2, vec3, vec4,
} = TSL as any;

export interface SageUniforms {
  /** seconds on the island's clock */
  time: any;
  /** xy: the unit direction the wind blows towards in the sage's frame (x east, y south); z: its speed, m/s */
  wind: any;
  /** 0 holds everything still, 1 lets the wind move it */
  sway: any;
  /** unit vector towards the sun in the sage's frame (x east, y up, z south) */
  sun: any;
  /** per channel: the share of the light on open ground that is the sun's own (the rest is the sky's) */
  sunShare: any;
  /** how dark the ground goes straight under a closed crown, of what the open sky gives it */
  underCrown: any;
}

export function makeUniforms(): SageUniforms {
  return {
    time: uniform(0),
    wind: uniform(new THREE.Vector3(0.691, 0.723, 2.93)),
    sway: uniform(1),
    sun: uniform(new THREE.Vector3(-0.545, 0.755, 0.365)),
    sunShare: uniform(new THREE.Vector3(0.75, 0.72, 0.68)),
    underCrown: uniform(0.45),
  };
}

/** a sage leaf across its tip, metres, and its length over that: what a card is cut into (leafMaterial) */
const LEAF_W = 0.006, LEAF_ASPECT = 4;
/** the share of a fan's width that is leaf (the rest shows what is behind) */
const FAN_SHARE = 0.76;

/** the crown's body is its dark: the most of the sun that reaches a body leaf, how fast that falls with depth, the least, and the sky's share deep inside */
const BODY_SUN = 0.6, BODY_DEPTH = 0.85, BODY_FLOOR = 0.4, BODY_SKY = 0.88;

const c3 = (c: readonly [number, number, number]) => vec3(c[0], c[1], c[2]);

/** turn v about +y by the angle whose cosine and sine are c, s (a plant's yaw) */
const yawed = (v: any, c: any, s: any) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));

/** unit vector from a point of the sage's frame towards the eye: the camera's position, or its axis if it is orthographic */
const towardsEye = (p: any) => {
  const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
  const axis = modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(0, 0, 1, 0))).xyz;
  const ortho = cameraProjectionMatrix.element(3).element(3);
  return normalize(mix(eye.sub(p), axis, ortho));
};

/** three texels of a record: slot is the record's number within its plant, row0 the plant's first row */
const record = (tex: THREE.Texture, slot: any, row0: any) => {
  const r = floor(slot.add(0.5).div(ROW_SLOTS));
  const x = slot.sub(r.mul(ROW_SLOTS)).mul(3), y = r.add(row0);
  const at = (k: number) => textureLoad(tex, ivec2(vec2(x.add(k + 0.25), y.add(0.25))));
  return [at(0), at(1), at(2)];
};

const hash1 = (x: any) => fract(sin(x.mul(12.9898)).mul(43758.5453));

/**
 * Leaves, stalks, flower heads and grass. Geometry attribute `position` = (blade number, corner 0|1|2, 0).
 * Instance attributes: iPos (the plant's foot in the sage's frame, its yaw), iLod (first row, blades kept, how much
 * larger each kept blade is drawn and the narrowest leaf this view can show (one number: lod.ts packLod), the plant's scale), iTint (hue -1..1, value -1..1, share of stalks, the plant's height).
 */
export function leafMaterial(lib: Library, U: SageUniforms): THREE.MeshLambertNodeMaterial {
  // blades are single sheets: both faces are drawn, and both go into a shadow map whichever face an engine draws there
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  const slot = positionGeometry.x, corner = positionGeometry.y;
  const iPos = attribute('iPos', 'vec4'), iLod = attribute('iLod', 'vec4'), iTint = attribute('iTint', 'vec4');
  const [t0, t1, t2] = record(lib.blades, slot, iLod.x);

  const skyI = floor(t0.w.add(0.5).div(32)), sky = skyI.div(31), deep = t0.w.sub(skyI.mul(32)).div(31);
  const kv = t2.z.add(0.5), valI = floor(kv.div(8)), kind = floor(kv).sub(valI.mul(8)), val = valI.div(127);
  const is = (k: number) => float(1).sub(abs(kind.sub(k)).clamp(0, 1));
  /** a needle has its point at the tip (grass, a stalk, a rabbitbrush leaf); a leaf has its point at the foot */
  const needle = is(SAGE_STALK).add(is(RABBIT_LEAF)).add(is(GRASS_BLADE));
  const stalk = is(SAGE_STALK);

  // the crown's outward normal, unfolded
  const ny = float(1).sub(abs(t2.x)).sub(abs(t2.y)), fold = max(ny.negate(), 0);
  const crownN = normalize(vec3(t2.x.add(select(t2.x.greaterThanEqual(0), fold.negate(), fold)), ny, t2.y.add(select(t2.y.greaterThanEqual(0), fold.negate(), fold))));

  // the blade's own frame: its axis, and the wide end's direction from the roll
  const len = max(length(t1.xyz), 1e-5), dir = t1.xyz.div(len);
  const sg = select(dir.z.greaterThanEqual(0), float(1), float(-1)), a = float(-1).div(sg.add(dir.z)), b = dir.x.mul(dir.y).mul(a);
  const b1 = vec3(sg.mul(dir.x).mul(dir.x).mul(a).add(1), sg.mul(b), sg.mul(dir.x).negate()), b2 = vec3(b, dir.y.mul(dir.y).mul(a).add(sg), dir.y.negate());
  const side = b1.mul(cos(t2.w)).add(b2.mul(sin(t2.w)));

  // thinning: blades past the kept count are gone, the last of the kept shrink away, the rest are drawn larger so
  // the crown keeps its cover; a field may also ask for fewer flowering stalks
  const keep = iLod.y;
  // (iLod.z is two numbers, lod.ts packLod: how much larger a kept blade is drawn, and the narrowest leaf the view can show, in the plant's own metres)
  const fineI = floor(iLod.z.add(0.5).div(8192)), grow0 = iLod.z.sub(fineI.mul(8192)).div(64), fine = fineI.mul(0.00025);
  // An enlarged leaf is cut into leaves (below), so part of it is open: it is drawn larger again by what the cutting
  // takes (across only once it is wider than a leaf and a half: 28% open; along as well once longer: half open), and
  // the crown keeps its cover. What is never cut (stalks, grass, needles, flower heads) is not.
  const single = clamp(needle.add(is(RABBIT_FLOWER)).add(is(GRASS_SEED)), 0, 1);
  const open = smoothstep(1.1, 1.3, grow0).mul(0.28).add(smoothstep(1.3, 1.5, grow0).mul(0.26)).mul(float(1).sub(single));
  const grow = grow0.div(sqrt(float(1).sub(open)));
  // (a stalk's second number is its own random, not a depth)
  const shown = clamp(keep.sub(slot).div(max(keep.mul(0.15), 1)), 0, 1).mul(mix(float(1), select(deep.greaterThan(iTint.z), float(0), float(1)), stalk));
  const depth = deep.mul(float(1).sub(stalk));
  // (a thinned plant's flowering stalks are fewer and only a little thicker: they thin out with distance, they do not turn to pickets)
  const lenK = mix(pow(grow, 0.85), pow(grow, 0.2), needle), widK = mix(mix(pow(grow, 1.15), pow(grow, 1.2), needle), pow(grow, 0.85), stalk);
  // a leaf that grows is drawn back into the crown, so the outline does not swell
  const mid = t0.xyz.add(t1.xyz.mul(0.5)).sub(crownN.mul(len.mul(lenK.sub(1)).mul(0.3)).mul(float(1).sub(needle)));
  const half = t1.xyz.mul(lenK.mul(0.5));
  const wide = step01(corner), across = corner.sub(1.5).mul(2).mul(wide); // 0 at the point; -1, +1 at the wide end's corners
  const local = mid.add(half.mul(wide.mul(2).sub(1)).add(side.mul(across).mul(t1.w).mul(widK)).mul(shown));

  const cy = cos(iPos.w), sy = sin(iPos.w);
  const still = yawed(local.mul(iLod.w), cy, sy).add(iPos.xyz);
  // the free end of a blade trembles a little in a gust: a leaf's tip, a needle's point
  const free = mix(wide, float(1).sub(wide), needle);
  const bladeN = yawed(normalize(cross(dir, side)), cy, sy);
  // (a flowering stalk bends with its crown, as one body: given its own readier bend it left the spray it stands on)
  const flex = float(1).add(is(GRASS_BLADE).add(is(GRASS_SEED)).mul(2.6)).add(is(RABBIT_LEAF).add(is(RABBIT_FLOWER)).mul(0.6));
  const tremble = sin(U.time.mul(hash1(slot.add(iPos.x)).mul(3).add(5.5)).add(hash1(slot.mul(1.7).add(iPos.z)).mul(6.2832)));
  const flutter = bladeN.mul(tremble).mul(free).mul(len).mul(U.wind.z.mul(0.012)).mul(float(1).sub(stalk.mul(0.7))).mul(U.sway);
  const placed = still.add(swayOffset(U)(still, iPos.xyz, iTint.w, flex)).add(flutter);
  m.positionNode = placed;

  // ---- shade and colour, worked out per vertex
  const eye = towardsEye(still);
  const crownW = yawed(crownN, cy, sy);
  /** 1 on the side of the crown that faces the eye, 0 on the far side seen through it */
  const near = smoothstep(-0.55, 0.3, dot(crownW, eye));
  const outward = bladeN.mul(select(dot(bladeN, crownW).greaterThanEqual(0), float(1), float(-1)));
  // a far blade stands for many: its own lightness is drawn towards the plant's middle, so a thinned crown does not sparkle
  const calm = clamp(grow.sub(1).div(5), 0, 0.65);
  // A crown shades as one rounded body, and thin leaves pass a little light, so the far side of it is not black. A
  // blade that is itself (not standing for many) keeps more of its own facing, and is not flat: it arches from foot
  // to tip (the normal leans back at the foot and forward at the tip) and is folded along its midrib (the two
  // halves face a little apart: worked out per pixel from where the pixel lies across the blade), so the light
  // changes along and across every leaf that is large enough on screen to show it.
  const dirW = yawed(dir, cy, sy), sideW = yawed(side, cy, sy);
  const arched = outward.add(dirW.mul(wide.mul(2).sub(1)).mul(mix(0.5, 0.2, needle)));
  const n = normalize(normalize(mix(arched, crownW, mix(0.46, 0.64, calm.div(0.65)))).add(U.sun.mul(0.36)));
  const vN = transformDirection(n, modelViewMatrix).toVarying('vSageN');
  const vSide = transformDirection(sideW, modelViewMatrix).mul(mix(0.55, 0.3, calm.div(0.65))).toVarying('vSageSide');
  const lie = vec2(across, wide).toVarying('vSageLie');
  // No leaf is ever drawn larger than a leaf. A triangle wider or longer than one leaf (the body's fascicles as they
  // are grown; any blade a thinned plant draws larger) is a card: the pixel shader cuts it into a fan of leaves from
  // the triangle's point, `fan` across by `rows` along, each a narrow wedge widening to its own tip with the card's
  // dark showing between. A leaf there is LEAF_W wide, or `fine` (about a pixel and a half) where that is wider.
  const leafW = max(float(LEAF_W), fine);
  const fanV = mix(max(floor(t1.w.mul(2).mul(widK).div(leafW).add(0.5)), 1), float(1), single).toVarying('vSageFan');
  const rowsV = mix(max(floor(len.mul(lenK).div(leafW.mul(LEAF_ASPECT)).add(0.5)), 1), float(1), single).toVarying('vSageRows');
  const cardV = hash1(slot.mul(0.731).add(iPos.x.mul(3.1)).add(iPos.z)).toVarying('vSageCard');
  const fan = floor(fanV.add(0.5)), rows = floor(rowsV.add(0.5));
  const cutA = step(1.5, fan), cutL = step(1.5, rows), cut = max(cutA, cutL);
  const u01 = clamp(lie.x.div(max(lie.y, 1e-4)).mul(0.5).add(0.5), 0, 0.9999);
  // rows along the card; a row holds as many leaves as its width has room for, and starts at its own place across
  // the fan, so no line of leaves runs from the point to the wide end
  const along0 = min(lie.y.mul(rows), rows.sub(0.001)), row = floor(along0), fb = along0.sub(row);
  const fanRow = max(floor(fan.mul(row.add(1)).div(rows).add(0.5)), 1);
  // (and leans its own way, by up to most of a leaf's width from foot to tip: the rows of a card do not comb)
  const fa0 = u01.mul(fanRow).add(hash1(row.mul(3.7).add(cardV.mul(29.1))).add(hash1(row.mul(9.1).add(cardV.mul(53.9))).sub(0.5).mul(fb).mul(1.7)).mul(cutL)), wedge = floor(fa0), fa = fa0.sub(wedge);
  const own = hash1(wedge.mul(2.11).add(row.mul(5.3)).add(cardV.mul(91.7)));
  // a leaf of a row widens from its foot and closes at its tip; leaves differ in width
  const shape = mix(float(1), min(fb.mul(0.55).add(0.45), float(1).sub(fb).mul(5)), cutL);
  const widthShare = hash1(own.mul(7.7).add(0.3)).mul(0.7).add(0.65).mul(FAN_SHARE).mul(shape);
  const inLeaf = step(abs(fa.sub(0.5)), widthShare.mul(0.5));
  m.opacityNode = mix(float(1), inLeaf, cut);
  m.alphaTest = 0.5;
  const keel = mix(clamp(lie.x.div(max(lie.y, 1e-4)).mul(3), -1, 1), fa.sub(0.5).mul(2.2).add(own.sub(0.5).mul(1.6)), cut);
  m.normalNode = normalize(vN.add(vSide.mul(keel)));

  const fromFoot = mix(wide, float(1).sub(wide), needle);
  const pick = (c: Record<number, readonly [number, number, number]>) => Object.entries(c).reduce((sum: any, [k, v]) => (sum ? sum.add(c3(v).mul(is(Number(k)))) : c3(v).mul(is(Number(k)))), null as any);
  const foot = pick({ [SAGE_LEAF]: PALETTE.sageFoot, [SAGE_STALK]: PALETTE.stalkFoot, [RABBIT_LEAF]: PALETTE.rabbitFoot, [RABBIT_FLOWER]: PALETTE.flowerFoot, [GRASS_BLADE]: PALETTE.grassFoot, [GRASS_SEED]: PALETTE.seedFoot, [DRY_LEAF]: PALETTE.dryFoot, [INNER_LEAF]: PALETTE.innerFoot });
  const tip = pick({ [SAGE_LEAF]: PALETTE.sageTip, [SAGE_STALK]: PALETTE.stalkTip, [RABBIT_LEAF]: PALETTE.rabbitTip, [RABBIT_FLOWER]: PALETTE.flowerTip, [GRASS_BLADE]: PALETTE.grassTip, [GRASS_SEED]: PALETTE.seedTip, [DRY_LEAF]: PALETTE.dryTip, [INNER_LEAF]: PALETTE.innerTip });
  const value = mix(val, float(0.5), calm).sub(0.5).mul(0.62).add(1).add(iTint.y.mul(0.1));
  const hue = iTint.x.add(hash1(slot.mul(0.37).add(3.1)).sub(0.5).mul(mix(0.9, 0.3, calm)));
  // hue: towards grey-blue (negative) or towards olive (positive); the flowers and the grass keep their own
  const lean = vec3(hue.mul(0.05).add(1), 1, hue.mul(-0.13).add(1));
  const albedo = mix(foot, tip, fromFoot.mul(0.85).add(0.08)).mul(value).mul(mix(lean, vec3(1), is(RABBIT_FLOWER).add(is(GRASS_BLADE)).add(is(GRASS_SEED)).mul(0.7)));

  // the sun reaches a blade less the deeper it sits and not at all through the whole crown; the sky reaches it by
  // what was measured when the plant was grown. Deep shade is warm: what light there is has come off other leaves.
  // (the floors are the light that comes up off the bright ground and through the leaves themselves: measured on his
  // crowns, the darkest fifth of a sunlit crown is a quarter of its brightest fifth in linear light, not black)
  // (the crown's body, under the outer sprays, is the crown's dark where the sun would have lit it: the sun reaches
  // it by its depth. In shade it is no darker than the sprays over it: what lights it there has come through the
  // leaves and up off the ground, so the far side of the crown is hardly darker than the near. Measured: a body lit
  // less than this took the crown's darkest fifth to (30,33,19) from the saddle, against his (62,60,48).)
  const body = is(INNER_LEAF);
  const sunReach = mix(
    max(float(1).sub(depth.mul(0.65)).mul(mix(0.56, 1, near)), 0.36),
    max(float(1).sub(depth.mul(BODY_DEPTH)).mul(mix(BODY_SUN * 0.82, BODY_SUN, near)), BODY_FLOOR), body);
  const skyReach = mix(mix(0.6, 1, sky).mul(mix(0.87, 1, near)), mix(BODY_SKY, 0.95, sky).mul(mix(0.9, 1, near)), body);
  const warm = mix(vec3(1.09, 1.02, 1.06), vec3(1), smoothstep(0.15, 0.8, sky.mul(near)));
  // (each leaf of a card has its own lightness, as each blade of a spray has)
  m.colorNode = albedo.mul(warm).mul(sunReach).toVarying('vSageColour').mul(mix(float(1), own.mul(0.36).add(0.82), cut));
  m.aoNode = skyReach.div(sunReach).toVarying('vSageSky');
  return m;
}

/** 0 at corner 0 (the point), 1 at corners 1 and 2 (the wide end) */
function step01(corner: any) { return clamp(corner, 0, 1); }

/**
 * Wood: each segment a tapering ribbon turned to the eye and shaded round. Geometry attribute `position` =
 * (segment number, -1|+1 across, 0|1 along). Instance attributes as the leaves', with iLod = (first row, segments
 * kept, width factor, the plant's scale).
 */
export function woodMaterial(lib: Library, U: SageUniforms): THREE.MeshLambertNodeMaterial {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  const slot = positionGeometry.x, u = positionGeometry.y, v = positionGeometry.z;
  const iPos = attribute('iPos', 'vec4'), iLod = attribute('iLod', 'vec4'), iTint = attribute('iTint', 'vec4');
  const [t0, t1, t2] = record(lib.wood, slot, iLod.x);
  const cy = cos(iPos.w), sy = sin(iPos.w);
  const sway = swayOffset(U);
  const end = (p: any) => { const w = yawed(p.mul(iLod.w), cy, sy).add(iPos.xyz); return w.add(sway(w, iPos.xyz, iTint.w, float(1))); };
  const a = end(t0.xyz), b = end(t1.xyz);
  const p = mix(a, b, v);
  const eye = towardsEye(p);
  const axis = normalize(b.sub(a));
  const across = normalize(cross(axis, eye));
  const shown = clamp(iLod.y.sub(slot).div(max(iLod.y.mul(0.12), 1)), 0, 1);
  const rad = mix(t0.w, t1.w, v).mul(iLod.w).mul(iLod.z).mul(shown);
  // each ribbon runs most of its own half-width past its ends, so where a limb turns the joint is closed, not a notch
  m.positionNode = p.add(across.mul(u).mul(rad)).add(axis.mul(v.mul(2).sub(1)).mul(rad).mul(0.9));
  // round: the normal swings from one edge through the eye to the other
  const n = normalize(eye.mul(sqrt(float(1).sub(u.mul(u).mul(0.72)))).add(across.mul(u).mul(0.85)));
  m.normalNode = normalize(transformDirection(n, modelViewMatrix).toVarying('vWoodN'));
  // shreddy bark: long streaks along the branch, broken across it
  const st = vec2(u.mul(1.6).add(t2.w.mul(37)), t2.z.add(mix(float(0), length(t1.xyz.sub(t0.xyz)), v)).mul(34)).toVarying('vWoodSt');
  const grain = smoothstep(0.2, 0.8, mx_noise_float(st).mul(0.5).add(0.5).mul(0.7).add(mx_noise_float(st.mul(vec2(3.1, 4.3))).mul(0.5).add(0.5).mul(0.3)));
  const live = mix(c3(PALETTE.barkDark), c3(PALETTE.barkLight), grain);
  const dead = mix(c3(PALETTE.deadDark), c3(PALETTE.deadLight), grain);
  const reach = mix(0.62, 1, t2.x).toVarying('vWoodSky');
  m.colorNode = mix(live, dead, t2.y.toVarying('vWoodDead')).mul(mix(0.78, 1, reach));
  // under a crown the wood is lit from below as much as from above, by the bright ground round the plant
  m.aoNode = reach.mul(1.7);
  return m;
}

/**
 * The shade a plant lays on the ground: one flat square per plant, multiplying what is under it. The plant's crown
 * from above, in three layers of height (library.ts, feet), is slid along the sun's direction by each layer's
 * height, which is the crown's shadow for any sun and any turn of the plant; straight under the crown the sky is
 * shut out as well. Drawn after the ground, before anything else transparent; it writes no depth.
 * Geometry `position` = corner (-1..1, 0, -1..1). Instance attributes: iPos (foot, yaw), iFoot (tile, the tile's
 * half-width in metres, the crown's height, the square's half-width), iSlope (the ground's rise per metre east and south).
 */
export function shadeMaterial(lib: Library, U: SageUniforms, lift: number): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.DstColorFactor; m.blendDst = THREE.ZeroFactor;
  m.blendEquationAlpha = THREE.AddEquation; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
  m.toneMapped = false; m.fog = false;
  const iPos = attribute('iPos', 'vec4'), iFoot = attribute('iFoot', 'vec4'), iSlope = attribute('iSlope', 'vec4');
  const off = vec2(positionGeometry.x, positionGeometry.z).mul(iFoot.w);
  m.positionNode = vec3(iPos.x.add(off.x), iPos.y.add(off.x.mul(iSlope.x)).add(off.y.mul(iSlope.y)).add(lift), iPos.z.add(off.y));
  // back into the plant's own frame
  const cy = cos(iPos.w), sy = sin(iPos.w);
  const q = vec2(off.x.mul(cy).sub(off.y.mul(sy)), off.y.mul(cy).add(off.x.mul(sy))).toVarying('vShadeQ');
  const sunQ = vec2(U.sun.x.mul(cy).sub(U.sun.z.mul(sy)), U.sun.z.mul(cy).add(U.sun.x.mul(sy))).div(max(U.sun.y, 0.26)).toVarying('vShadeSun');
  const tile = iFoot.x.toVarying('vShadeTile'), half = iFoot.y.toVarying('vShadeHalf'), tall = iFoot.z.toVarying('vShadeTall');
  const tx = tile.sub(floor(tile.add(0.5).div(FOOT_COLS)).mul(FOOT_COLS)), ty = floor(tile.add(0.5).div(FOOT_COLS));
  const read = (height: number) => {
    const uv = q.add(sunQ.mul(tall.mul(height))).div(half.mul(2)).add(0.5);
    const inside = smoothstep(0, 0.03, min(min(uv.x, uv.y), min(float(1).sub(uv.x), float(1).sub(uv.y))));
    const pad = 0.5 / 64;
    return texture(lib.feet, vec2(tx.add(clamp(uv.x, pad, 1 - pad)).div(FOOT_COLS), ty.add(clamp(uv.y, pad, 1 - pad)).div(lib.feetRows))).mul(inside);
  };
  const lit = float(1).sub(read(0.22).r.mul(0.92)).mul(float(1).sub(read(0.55).g.mul(0.92))).mul(float(1).sub(read(0.85).b.mul(0.92)));
  const open = float(1).sub(read(0).a.mul(float(1).sub(U.underCrown)));
  const k = U.sunShare.mul(lit).add(vec3(1).sub(U.sunShare).mul(open));
  m.colorNode = k;
  m.opacityNode = float(1);
  return m;
}
