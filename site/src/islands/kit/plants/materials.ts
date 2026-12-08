// Node materials for the kit's plants: leaves (every blade of every plant), wood, and the shade the plants lay on the
// ground (wyoming/sage materials.ts, with the colours read from the library's palette instead of PALETTE).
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
//
// COLOUR PER SPECIES. A blade record has no room for a species (types.ts, field 10). The instance's first row names
// its library plant, the library lays its plants entry by entry, so the row says the entry (groupOf); the entry's
// row of the palette (species.ts paletteData) holds each kind's foot and tip colour, its readiness to bend and its
// plain share, the wood's colours and how a card is cut. Wyoming's entries give the sage's PALETTE to the float
// (checked in node: the kit-core handoff), and the sage's flex and plain by kind.
// TSL only, both backends.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { FOOT_COLS, ROW_SLOTS, type Library } from './library';
import { PAL_CUT, PAL_WOOD } from './species';
import { swayOffset } from './sway';
import { LAB_SHADE_OFF, dropBelow, groundKeep, laid, planeKeep, sunShareHere, sunStrip, underKeep, type GroundSource } from './ground-shade';
import { BLADE, DRY, FLOWER, INNER, LEAF, NEEDLE, SEED, STALK } from './types';

// TSL's published types are narrower than its nodes: the graph is checked by running it on both backends.
/* eslint-disable @typescript-eslint/no-explicit-any */
const {
  Fn, If, abs, atan, attribute, cameraPosition, screenCoordinate, cameraProjectionMatrix, cameraWorldMatrix, clamp, cos, cross, dot, float, floor, fract, fwidth, ivec2, length, max, min, mix,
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
  /**
   * The split between the plants drawn as themselves and the far level (far.ts), as the last selection saw the view:
   * selRow the w row of its projection times view times the sage's own world matrix (w at a point of the sage's
   * frame), selPxK device pixels per metre at w = 1 (a plant's size on screen is selPxK / w), farOn 1 once the far
   * level is drawn (0: every plant is drawn as itself and nothing is dithered), farCut the size under which nothing is drawn.
   */
  selRow: any;
  selPxK: any;
  farOn: any;
  farCut: any;
  /** how many times farCut the cut rises to where the sight line grazes the ground (grazeCut; PlantsOptions.grazeCut) */
  grazeK: any;
}

/**
 * The far level's pictures are FAR_T device pixels across a plant's bounding ball (far.ts), so a small cushion's are
 * finer to the metre than an old mound's. A plant is the far level's alone while it is smaller on screen than its
 * own pictures (FAR_K0 of their pixels to the metre) and drawn as itself alone from FAR_K1 of them; between, the two
 * share its pixels. Each plant's ball is in its instance, packed with its yaw (packYaw).
 */
export const FAR_K0 = 1, FAR_K1 = 1.25;
// (FAR_T, packYaw and bakedPx live in pack.ts, which the worker reads without three.js)
import { FAR_T, packYaw, bakedPx } from './pack';
export { FAR_T, packYaw, bakedPx };
const yawOf = (w: any) => w.sub(floor(w.div(8)).mul(8));
const rhoOf = (w: any) => floor(w.div(8)).div(512);

export function makeUniforms(): SageUniforms {
  return {
    time: uniform(0),
    wind: uniform(new THREE.Vector3(0.691, 0.723, 2.93)),
    sway: uniform(1),
    sun: uniform(new THREE.Vector3(-0.545, 0.755, 0.365)),
    sunShare: uniform(new THREE.Vector3(0.75, 0.72, 0.68)),
    underCrown: uniform(0.45),
    selRow: uniform(new THREE.Vector4(0, 0, 0, 1)),
    selPxK: uniform(1),
    farOn: uniform(0),
    farCut: uniform(1.5),
    grazeK: uniform(8),
  };
}

/**
 * A blade drawn many times larger (a thinned plant in the middle distance) is a spray, not a leaf: from BLOB0 to
 * BLOB1 times larger it turns into a card facing the eye (leafMaterial). BLOB_AREA: the card's inscribed circle,
 * squared, is the enlarged blade's leaf area over this (half of it is seen from a random side; the rounded card's
 * leaves cover about 0.45 of its triangle); BLOB_SINK: how far into the crown, in that radius, the card is set back
 * (so the outline does not swell); BLOB_FINE: its cut leaves are this many times the narrowest a pixel can show.
 * A spray's light comes from the crown's shape alone, without the leaves' lean toward the sun (at his 007 seat,
 * facing into the 16:41 sun, the lean lifted the rows past 30 m to 1.2 times the near rows; his are 0.7 of them).
 */
const BLOB0 = 2.2, BLOB1 = 3.6, BLOB_AREA = 4.7, BLOB_SINK = 0.8, BLOB_FINE = 1.5;
// (a leaf across its tip, metres, and its length over that, what a card is cut into: the species' cut, read from the
// palette. The sage's: 0.006 m and 4.)
/** the share of a fan's width that is leaf (the rest shows what is behind) */
const FAN_SHARE = 0.76;

/** the crown's body is its dark: the most of the sun that reaches a body leaf, how fast that falls with depth, the least, and the sky's share deep inside */
const BODY_SUN = 0.58, BODY_DEPTH = 0.85, BODY_FLOOR = 0.31, BODY_SKY = 0.76;

/**
 * The library entry of an instance from the first row it names: the entries' runs of rows start at `starts`
 * (library.ts bladeRow0, woodRow0), so the entry is how many starts the row has passed. An empty entry has no run.
 */
const groupOf = (row0: any, starts: number[], counts: number[]) => {
  let g: any = float(0), last = 0;
  for (let k = 1; k < starts.length; k++) {
    if (!counts[k]) continue;
    g = g.add(step(starts[k] - 0.5, row0).mul(k - last));
    last = k;
  }
  return g;
};
/** a texel of the palette: column col of entry `group`'s row */
const palAt = (lib: Library, col: any, group: any) => textureLoad(lib.palette, ivec2(vec2(col.add(0.25), group.add(0.25))));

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

/** device pixels per metre at a foot (the sage's frame), as the last selection measured it */
export const selSize = (U: SageUniforms, foot: any) => U.selPxK.div(max(dot(U.selRow.xyz, foot).add(U.selRow.w), 0.05));
/** 0..1: how much of a plant at this size is the far level's (0 over FAR_K1 of its pictures' pixels to the metre, 1 under FAR_K0); 0 while the far level is off. w: the instance's packed yaw */
export const farShare = (U: SageUniforms, s: any, w: any) => {
  const k = s.div(float(FAR_T).div(max(rhoOf(w), 0.05).mul(2)));
  const t = clamp(float(FAR_K1).sub(k).div(FAR_K1 - FAR_K0), 0, 1);
  // (a plant with no far pictures, a tuft of grass, has a ball of 0 packed with its yaw (index.ts yawW: far.ts takes
  // pictures of shrubs only): it is never the far level's. Read as the 0.05 m floor it was dissolved into a card that
  // does not exist from 480 px a metre down, so every tuft past about 8 m was gone while the stats counted it drawn.)
  return t.mul(t).mul(float(3).sub(t.mul(2))).mul(U.farOn).mul(step(0.5 / 512, rhoOf(w)));
};
/**
 * The far level's cut at a plant's foot: U.farCut where the eye looks down on it, rising to GRAZE_CUT times that as the
 * sight line from the eye to the foot grazes (from GRAZE1 down to GRAZE0 of its sine). A card a few pixels across
 * seen edge-on to the ground is a pebble, and a field of them a cobbled wall; there the ground's own stand paint
 * (creek.ts groundMaterial) is the stand, and the card shrinks away into it as the cut passes it.
 */
export const GRAZE_CUT = 8, GRAZE0 = 0.012, GRAZE1 = 0.045;
// (the rise is U.grazeK, GRAZE_CUT unless a mount asks otherwise (PlantsOptions.grazeCut): a mount whose ground does
// not paint the stand there keeps its cards down to its own cut at every angle)
export const grazeCut = (U: SageUniforms, foot: any) => {
  const d = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.sub(foot);
  const sinE = d.y.div(max(length(d), 0.01));
  return U.farCut.mul(mix(U.grazeK, float(1), smoothstep(GRAZE0, GRAZE1, sinE)));
};
/** the yaw out of an instance's packed fourth number */
export { yawOf };
/** a plant's own number 0..1 from its foot, the same in every material that draws it */
export const footHash = (foot: any) => fract(sin(dot(foot.xz, vec2(12.9898, 78.233)).mul(0.0137).add(foot.y.mul(0.31))).mul(43758.5453));
/**
 * The dissolve between a plant drawn as itself and its far card: each pixel a number 0..1 (interleaved gradient
 * noise, turned by the plant's own number so neighbours do not share a pattern); the far card keeps the pixels
 * under the far share, the plant itself the rest, so in the band between the two sizes every pixel is one or the other.
 */
export const dissolve = (share: any, own: any, far: boolean) => {
  const px = floor(screenCoordinate.xy);
  const h = fract(fract(dot(px, vec2(0.06711056, 0.00583715))).mul(52.9829189).add(own));
  return far ? step(h, share) : step(share, h);
};
/** four numbers 0..1 from one */
const hash4 = (x: any) => fract(sin(vec4(0, 1.3, 2.7, 4.1).add(x.mul(12.9898))).mul(43758.5453));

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
  // (field 10 is kind + 8 * value + 1024 * dry: a dead straw blade of a tuft is a BLADE in every way but its colour,
  // which it reads from its entry's DRY slot; a tuft has no leaves, so its DRY slot is free for it (grow.ts growGrass))
  const kv1 = t2.z.add(0.5), dryI = floor(kv1.div(1024)), kv = kv1.sub(dryI.mul(1024));
  const valI = floor(kv.div(8)), kind = floor(kv).sub(valI.mul(8)), val = valI.div(127);
  const is = (k: number) => float(1).sub(abs(kind.sub(k)).clamp(0, 1));
  // this plant's entry, and its palette for this kind: foot (w: flex), tip (w: plain), the cut (width, aspect, tip lobes)
  const group = groupOf(iLod.x, lib.bladeRow0, lib.byEntry.map((l) => l.length));
  const palK = mix(kind, float(DRY), dryI);
  const pFoot = palAt(lib, palK.mul(2), group), pTip = palAt(lib, palK.mul(2).add(1), group), pCut = palAt(lib, float(PAL_CUT), group);
  /** a needle has its point at the tip (grass, a stalk, a rabbitbrush leaf); a leaf has its point at the foot */
  const needle = is(STALK).add(is(NEEDLE)).add(is(BLADE));
  const stalk = is(STALK);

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
  // (a flower head drawn larger is a card too: it is cut into heads, short and round, not into leaves)
  const single = clamp(needle.add(is(SEED)), 0, 1);
  const open = smoothstep(1.1, 1.3, grow0).mul(0.28).add(smoothstep(1.3, 1.5, grow0).mul(0.26)).mul(float(1).sub(single));
  const grow = grow0.div(sqrt(float(1).sub(open)));
  // a spray, not a shard: how far this blade has turned into a card facing the eye (0: the blade as itself), and the
  // card's size, the radius of the circle inside its triangle in the plant's metres
  const blob = smoothstep(BLOB0, BLOB1, grow0).mul(clamp(is(LEAF).add(is(DRY)).add(is(INNER)).add(is(NEEDLE)), 0, 1));
  const rIn = sqrt(len.mul(t1.w).mul(grow0).mul(grow0).div(BLOB_AREA));
  // (a stalk's second number is its own random, not a depth)
  const shown = clamp(keep.sub(slot).div(max(keep.mul(0.15), 1)), 0, 1).mul(mix(float(1), select(deep.greaterThan(iTint.z), float(0), float(1)), stalk));
  const depth = deep.mul(float(1).sub(stalk));
  // (a thinned plant's flowering stalks are fewer and only a little thicker: they thin out with distance, they do not turn to pickets)
  // A grass blade (BLADE) thinned is widened by grow^1.8, so with its length's grow^0.2 the tuft's cover holds (a kept
  // blade stands for grow^2 of them); and it is never drawn narrower than about a pixel (`fine` is 1.6 px): a blade of
  // 1 to 2 mm is under half a pixel past 5 m, and drawn true it broke into a stipple of dots and the tuft vanished
  // into the soil. A real tussock's blades overlap until its silhouette is near solid, so the widening is truer than
  // the stipple. (Measured on the study page, ?species=poa&look=australia: heath-look handoff.)
  const bladeW = max(pow(grow, 1.8), fine.mul(0.4).div(max(t1.w, 1e-5)));
  const lenK = mix(pow(grow, 0.85), pow(grow, 0.2), needle), widK = mix(mix(mix(pow(grow, 1.15), pow(grow, 1.2), needle), pow(grow, 0.85), stalk), bladeW, is(BLADE));
  // a leaf that grows is drawn back into the crown, so the outline does not swell
  const mid = t0.xyz.add(t1.xyz.mul(0.5)).sub(crownN.mul(len.mul(lenK.sub(1)).mul(0.3)).mul(float(1).sub(needle)));
  const half = t1.xyz.mul(lenK.mul(0.5));
  const wide = step01(corner), across = corner.sub(1.5).mul(2).mul(wide); // 0 at the point; -1, +1 at the wide end's corners
  const local = mid.add(half.mul(wide.mul(2).sub(1)).add(side.mul(across).mul(t1.w).mul(widK)).mul(shown));

  const yaw = yawOf(iPos.w), cy = cos(yaw), sy = sin(yaw);
  const wedge = yawed(local.mul(iLod.w), cy, sy).add(iPos.xyz);
  // the spray's card: about the blade's middle, set back into the crown, turned to the eye and rolled at random; its
  // corners in units of the inscribed circle are the point (0, -2) and the wide end (-sqrt 3, 1), (sqrt 3, 1)
  const roll = hash1(slot.mul(1.913).add(iPos.z.mul(0.37)).add(iPos.x)).sub(0.5).mul(1.3);
  const bx = across.mul(Math.sqrt(3)), by = wide.mul(3).sub(2);
  const ox = bx.mul(cos(roll)).sub(by.mul(sin(roll))), oy = bx.mul(sin(roll)).add(by.mul(cos(roll)));
  const camR = normalize(modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(1, 0, 0, 0))).xyz);
  const camU = normalize(modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(0, 1, 0, 0))).xyz);
  const sprayMid = t0.xyz.add(t1.xyz.mul(0.5)).sub(crownN.mul(rIn.mul(BLOB_SINK)));
  const spray = yawed(sprayMid.mul(iLod.w), cy, sy).add(iPos.xyz).add(camR.mul(ox).add(camU.mul(oy)).mul(rIn.mul(iLod.w).mul(shown)));
  const still = mix(wedge, spray, blob);
  // the free end of a blade trembles a little in a gust: a leaf's tip, a needle's point
  const free = mix(wide, float(1).sub(wide), needle);
  const bladeN = yawed(normalize(cross(dir, side)), cy, sy);
  // (a flowering stalk bends with its crown, as one body: given its own readier bend it left the spray it stands on)
  // (the sage's: 1, and 3.6 for grass blades and seeds, 1.6 for needles and heads; the palette's foot w by kind)
  const flex = pFoot.w;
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
  const n = normalize(normalize(mix(arched, crownW, mix(0.46, 0.64, calm.div(0.65)))).add(U.sun.mul(float(0.36).mul(float(1).sub(blob)))));
  const vN = transformDirection(n, modelViewMatrix).toVarying('vSageN');
  const vSide = transformDirection(sideW, modelViewMatrix).mul(mix(0.55, 0.3, calm.div(0.65))).toVarying('vSageSide');
  const lie = vec3(across, wide, blob).toVarying('vSageLie');
  // No leaf is ever drawn larger than a leaf. A triangle wider or longer than one leaf (the body's fascicles as they
  // are grown; any blade a thinned plant draws larger) is a card: the pixel shader cuts it into a fan of leaves from
  // the triangle's point, `fan` across by `rows` along, each a narrow wedge widening to its own tip with the card's
  // dark showing between. A leaf there is the cut's width, or `fine` (about a pixel and a half) where that is wider.
  const leafW = max(pCut.x, fine.mul(mix(float(1), BLOB_FINE, blob)));
  // (a spray's card is cut whatever its blade was: as wide as its triangle, rows along its height)
  const fanS = max(floor(rIn.mul(2 * Math.sqrt(3)).div(leafW).add(0.5)), 2), rowsS = max(floor(rIn.mul(3).div(leafW.mul(pCut.y)).add(0.5)), 2);
  const fanV = mix(mix(max(floor(t1.w.mul(2).mul(widK).div(leafW).add(0.5)), 1), float(1), single), fanS, blob).toVarying('vSageFan');
  const rowsV = mix(mix(max(floor(len.mul(lenK).div(leafW.mul(mix(pCut.y, float(1.3), is(FLOWER)))).add(0.5)), 1), float(1), single), rowsS, blob).toVarying('vSageRows');
  const cardV = hash1(slot.mul(0.731).add(iPos.x.mul(3.1)).add(iPos.z)).toVarying('vSageCard');
  // A grass blade drawn wider than two of itself (a thinned tuft keeps few blades, each standing for many: bladeW
  // above) is cut along its length into strands, each a true blade or about a pixel and a half wide, of their own
  // lengths from the wide end: a bundle of blades of ragged heights, not a strap (a strap read as a green star at 30 m).
  // (no varying of its own: an island's clipping planes leave the leaves no location to spare, so it rides with the
  // tip's lobes, 16 to a strand: vSageLobes below)
  const strandsN = mix(float(1), max(floor(t1.w.mul(widK).div(max(t1.w, fine.mul(0.5))).add(0.5)), 1), is(BLADE));
  const fan = floor(fanV.add(0.5)), rows = floor(rowsV.add(0.5));
  const cutA = step(1.5, fan), cutL = step(1.5, rows), cut = max(cutA, cutL);
  const u01 = clamp(lie.x.div(max(lie.y, 1e-4)).mul(0.5).add(0.5), 0, 0.9999);
  // A card is rows of cells, a leaf to a cell, and no two leaves alike: each has its own foot (across its cell and
  // along it), its own length (from most of a row to a row and a half: a long one lies over the row above), its own
  // lean (up to a cell's width from foot to tip, with the card's own bias) and its own curl, so a card is a ragged
  // spray, not a comb. A leaf may lie over its neighbours' cells: a pixel asks the six leaves that can reach it (its
  // own cell's, the two beside it, and the same three of the row below). The rows of a card start at the card's own
  // place along it, so the rows of neighbouring cards do not line up either.
  // The leaf's edge is a ramp one pixel wide (the pixel's size in cells, from the card's own smooth coordinates),
  // which alpha to coverage turns into covered samples under MSAA: the cut edges are antialiased as the triangles'
  // own are, and a leaf that moves a part of a pixel changes its pixels by that part, not by all or nothing.
  const pxU = fwidth(u01), pxL = fwidth(lie.y).mul(rows);
  const along0 = lie.y.mul(rows).add(hash1(cardV.mul(17.3)).sub(0.5).mul(cutL)), row0 = floor(along0);
  const bias = hash1(cardV.mul(41.3)).sub(0.5).mul(0.8);
  const leafIn = (dr: number, dc: number) => {
    const r = row0.add(dr), y = along0.sub(r);
    const fr = max(floor(fan.mul(r.add(1)).div(rows).add(0.5)), 1);
    const x = u01.mul(fr).add(hash1(r.mul(3.7).add(cardV.mul(29.1))).mul(cutL));
    const c = floor(x).add(dc);
    const h = hash4(c.mul(2.11).add(r.mul(5.3)).add(cardV.mul(91.7)));
    const t = y.sub(h.w.mul(0.35).mul(cutL)).div(mix(mix(0.8, 1, h.x), mix(0.7, 1.45, h.x), cutL));
    const lean = h.z.sub(0.5).mul(mix(0.9, 1.9, cutL)).add(bias.mul(cutL)), curl = fract(h.y.mul(7.3)).sub(0.5).mul(1.2);
    const off = x.sub(c.add(0.5).add(h.y.sub(0.5).mul(0.5)).add(lean.mul(t)).add(curl.mul(t).mul(t)));
    // a leaf widens from its foot and closes at its tip; leaves differ in width
    const shape = min(mix(float(1), t.mul(0.6).add(0.4), cutL), float(1).sub(t).mul(mix(6, 4, cutL)));
    const halfW = fract(h.x.mul(5.7)).mul(0.7).add(0.72).mul(mix(0.86, FAN_SHARE, cutL)).mul(0.5).mul(shape);
    const alpha = clamp(halfW.sub(abs(off)).div(max(pxU.mul(fr), 1e-4)).add(0.5), 0, 1).mul(clamp(t.div(max(pxL, 1e-4)).add(0.5), 0, 1));
    return { alpha, own: h.w, keel: off.div(max(halfW, 0.05)) };
  };
  // (a spray's leaves are a pixel or two across: its own cell's leaf alone. The five neighbours cost five times as
  // much per pixel and are not seen at that size. Nor are they asked where the pixel is wholly inside its own cell's
  // leaf: none can raise an alpha of 1, so the answer is the same (heath-cost: frame pairs at the ladder's six poses
  // equal to the pixel). Everything read after the branch is a variable made before it.)
  const cutOut = Fn(() => {
    const c0 = leafIn(0, 0);
    const a = c0.alpha.toVar('sageCutA'), o = c0.own.toVar('sageCutOwn'), kk = c0.keel.toVar('sageCutKeel');
    If(lie.z.lessThan(0.5).and(a.lessThan(1)), () => {
      for (const [dr, dc] of [[0, -1], [0, 1], [-1, 0], [-1, -1], [-1, 1]]) {
        const k = leafIn(dr, dc), more = k.alpha.greaterThan(a);
        o.assign(select(more, k.own, o)); kk.assign(select(more, k.keel, kk)); a.assign(max(a, k.alpha));
      }
    });
    return vec3(a, o, kk);
  })();
  const leafA = cutOut.x, own = cutOut.y, leafKeel = cutOut.z;
  // A leaf drawn as itself (not cut from a card) is its species': a wedge from a narrow foot, its broad tip cut into
  // the cut's lobes (big sagebrush's three: Artemisia tridentata), or rounded (0 lobes: an oval leaf). The tip's edge
  // is a ramp a pixel wide, as the cut leaves' are.
  const leafy = is(LEAF).add(is(DRY)).add(is(INNER)).toVarying('vSageLeafy');
  const uTip = lie.x.div(max(lie.y, 1e-4));
  // (a rabbitbrush head the same way: a narrow cylinder of florets with a rounded top)
  const head = is(FLOWER).toVarying('vSageHead');
  const lobesStrands = pCut.z.add(strandsN.mul(16)).toVarying('vSageLobes');
  const strands = floor(lobesStrands.add(0.5).div(16)), lobes = lobesStrands.sub(strands.mul(16));
  const roundTip = float(0.72).add(sqrt(max(float(1).sub(uTip.mul(uTip)), 0)).mul(0.28));
  const leafTip = select(lobes.greaterThan(0.5), float(0.8).add(cos(uTip.mul(lobes).mul(Math.PI)).mul(0.5).add(0.5).mul(0.2)), roundTip);
  const tipEdge = mix(leafTip, roundTip, head);
  // (and a head's sides run straight up from where the wedge reaches half its width: a narrow cylinder, not a chip)
  const sides = mix(float(1), clamp(float(0.5).sub(abs(lie.x)).div(max(fwidth(lie.x), 1e-4)).add(0.5), 0, 1), head);
  const tipA = mix(float(1), clamp(tipEdge.sub(lie.y).div(max(fwidth(lie.y), 1e-4)).add(0.5), 0, 1), clamp(leafy.add(head), 0, 1)).mul(sides);
  // (the far level's share of this plant, by its size as the last selection saw it: the plant keeps the other pixels)
  const nearKeep = dissolve(farShare(U, selSize(U, iPos.xyz), iPos.w).toVarying('vSageFar'), footHash(iPos.xyz).toVarying('vSageOwn'), false);
  // a spray's card is rounded off: a ragged circle a little larger than the one inside its triangle
  const pb = vec2(lie.x.mul(Math.sqrt(3)), lie.y.mul(3).sub(2)), rr = length(pb), ang = atan(pb.y, pb.x.add(1e-4)); // (atan2 of 0, 0 can be NaN on a GPU: a black pixel)
  const rim = float(1.1).add(sin(ang.mul(5).add(cardV.mul(6.283))).mul(0.1)).add(sin(ang.mul(9).add(cardV.mul(17.1))).mul(0.06));
  const rounded = clamp(rim.sub(rr).div(max(fwidth(rr), 1e-4)).add(0.5), 0, 1);
  // (the strands of a cut grass blade: lie.x runs across the triangle in proportion to its width there, so the strands
  // are parallel to the blade and the narrowing toward the point leaves the middle ones longest)
  const stranded = step(1.5, strands);
  const sx = lie.x.mul(0.5).add(0.5).mul(strands), sc = floor(sx), sh = hash1(sc.mul(1.731).add(cardV.mul(37.1)));
  const sFrom = float(1).sub(mix(float(0.45), float(1), sh)), sAlong = lie.y.sub(sFrom);
  const sHalf = float(0.36).mul(clamp(sAlong.div(max(float(1).sub(sFrom).mul(0.35), 1e-3)), 0.25, 1));
  const strandA = clamp(sHalf.sub(abs(fract(sx).sub(0.5))).div(max(fwidth(sx), 1e-4)).add(0.5), 0, 1).mul(clamp(sAlong.div(max(fwidth(lie.y), 1e-4)).add(0.5), 0, 1));
  m.opacityNode = mix(mix(tipA, leafA, cut), strandA, stranded).mul(mix(float(1), rounded, lie.z)).mul(nearKeep);
  // (three turns the ramp into coverage itself where the material asks for alpha to coverage: NodeMaterial, alphaTest)
  m.alphaTest = 0.01;
  m.alphaToCoverage = true;
  const keel = mix(clamp(lie.x.div(max(lie.y, 1e-4)).mul(3), -1, 1), clamp(leafKeel, -1, 1).mul(1.1).add(own.sub(0.5).mul(1.6)), cut);
  m.normalNode = normalize(vN.add(vSide.mul(keel)));

  // (a grass blade's colour runs with its height in the tuft, the foot's dark at the ground to the tip's at the top:
  // a blade is two triangles, and foot to tip along each put the foot's colour again at its middle)
  const tuftUp = clamp(local.y.mul(iLod.w).div(max(iTint.w, 0.05)), 0, 1);
  const fromFoot = mix(mix(wide, float(1).sub(wide), needle), tuftUp, is(BLADE));
  // (the kind's colours for this plant's entry: the sage picked them from PALETTE by kind; the same numbers for Wyoming)
  const foot = pFoot.xyz, tip = pTip.xyz;
  const value = mix(val, float(0.5), calm).sub(0.5).mul(0.45).add(1).add(iTint.y.mul(0.16));
  const hue = iTint.x.add(hash1(slot.mul(0.37).add(3.1)).sub(0.5).mul(mix(0.9, 0.3, calm)));
  // Bush to bush the brush is greyer (negative: the leaf's colour drawn part of the way to its own grey, a little
  // blue) or greener (positive: olive), and a bush in flower is paler and yellower towards its tips, by its share
  // of stalks. The flowers and the grass keep their own (the palette's tip w by kind: the sage's 0.7 for heads, blades, seeds).
  const grey = clamp(hue.negate(), 0, 1), green = clamp(hue, 0, 1), plain = pTip.w;
  const lean = vec3(1, green.mul(0.02).add(1), float(1).sub(green.mul(0.19)).add(grey.mul(0.07)));
  const bloom = mix(vec3(1), vec3(1.1, 1.06, 0.9), iTint.z.mul(fromFoot).mul(is(LEAF)));
  const base = mix(foot, tip, fromFoot.mul(0.85).add(0.08));
  const albedo = mix(base, vec3(dot(base, vec3(0.3, 0.6, 0.1))), grey.mul(0.45).mul(float(1).sub(plain))).mul(value).mul(mix(lean, vec3(1), plain)).mul(bloom);

  // the sun reaches a blade less the deeper it sits and not at all through the whole crown; the sky reaches it by
  // what was measured when the plant was grown. Deep shade is warm: what light there is has come off other leaves.
  // (the floors are the light that comes up off the bright ground and through the leaves themselves: measured on his
  // crowns, the darkest fifth of a sunlit crown is a quarter of its brightest fifth in linear light, not black)
  // (the crown's body, under the outer sprays, is the crown's dark where the sun would have lit it: the sun reaches
  // it by its depth. In shade it is no darker than the sprays over it: what lights it there has come through the
  // leaves and up off the ground, so the far side of the crown is hardly darker than the near. Measured: a body lit
  // less than this took the crown's darkest fifth to (30,33,19) from the saddle, against his (62,60,48).)
  const body = is(INNER);
  // (Where the dark is: his crowns are silver on top and dark BETWEEN the sprays. So the outer sprays keep most of
  // their light whichever way they face, and lose it only down in a fold between lobes or under the crown's edge,
  // where little sky reaches (`inFold`); the body under them, which is what the eye meets between the sprays, is lit
  // by its depth alone and goes properly dark under a closed top.)
  const inFold = mix(0.8, 1, smoothstep(0.2, 0.7, sky));
  const sunReach = mix(
    max(float(1).sub(depth.mul(0.5)).mul(mix(0.7, 1, near)).mul(inFold), 0.5),
    max(float(1).sub(depth.mul(BODY_DEPTH)).mul(mix(BODY_SUN * 0.82, BODY_SUN, near)), BODY_FLOOR), body);
  const skyReach = mix(mix(0.68, 1, sky).mul(mix(0.9, 1, near)), mix(BODY_SKY, 0.95, sky).mul(mix(0.9, 1, near)), body);
  // (measured on his crowns: the darkest fifth is as red as the mean and less green than a leaf's own shade would be)
  const warm = mix(vec3(1.2, 1.04, 1.28), vec3(1), smoothstep(0.15, 0.8, sky.mul(near)));
  // (each leaf of a card has its own lightness, as each blade of a spray has)
  m.colorNode = albedo.mul(warm).mul(sunReach).toVarying('vSageColour').mul(mix(float(1), own.mul(0.36).add(0.82), cut)).mul(mix(float(1), sh.mul(0.4).add(0.8), stranded));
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
  const yaw = yawOf(iPos.w), cy = cos(yaw), sy = sin(yaw);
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
  // (the plant's entry by its first wood row, and its wood colours from the palette)
  const group = groupOf(iLod.x, lib.woodRow0, lib.byEntry.map((l) => l.length));
  const woodPal = (k: number) => palAt(lib, float(PAL_WOOD + k), group).xyz;
  const live = mix(woodPal(0), woodPal(1), grain);
  const dead = mix(woodPal(2), woodPal(3), grain);
  const reach = mix(0.74, 1, t2.x).toVarying('vWoodSky');
  // (2: a felted stem, the rabbitbrush's green-grey)
  const deadV = t2.y.toVarying('vWoodDead');
  const stemC = woodPal(4).mul(grain.mul(0.16).add(0.92));
  m.colorNode = mix(mix(live, dead, clamp(deadV, 0, 1)), stemC, step(1.5, deadV)).mul(mix(0.86, 1, reach));
  // shredded: a ribbon's edges are torn in long strips, each side its own, so a stem is not a clean band
  const uu = u.toVarying('vWoodU');
  // (each side its own strip: one noise at that side's offset, 0 or 7. A select between two noises paid for both.)
  const tearR = t2.w.mul(91).toVarying('vWoodR');
  const edge = mix(0.55, 1, smoothstep(-0.35, 0.3, mx_noise_float(vec2(tearR.add(select(uu.greaterThan(0), float(0), float(7))), st.y.mul(0.9)))));
  const nearKeep = dissolve(farShare(U, selSize(U, iPos.xyz), iPos.w).toVarying('vWoodFar'), footHash(iPos.xyz).toVarying('vWoodOwn'), false);
  m.opacityNode = clamp(edge.sub(abs(uu)).div(max(fwidth(uu), 1e-4)).add(0.5), 0, 1).mul(nearKeep);
  m.alphaTest = 0.01;
  m.alphaToCoverage = true;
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
 * half-width in metres, the crown's height, the square's half-width), iSlope (the ground's rise per metre east and
 * south; z: 1 where the foot stands off the engine's ground).
 * With `ground` (round seven, ground-shade.ts): the geometry is shadeGrid's (u -1..1 across, 0, v 0..1 along), a strip
 * along the sun's bearing laid on the engine's ground vertex by vertex, every fragment over it faded out; a plant
 * whose foot stands off that ground (iSlope.z) keeps the plane.
 */
export function shadeMaterial(lib: Library, U: SageUniforms, lift: number, far = false, ground: GroundSource | null = null): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.DstColorFactor; m.blendDst = THREE.ZeroFactor;
  m.blendEquationAlpha = THREE.AddEquation; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
  m.toneMapped = false; m.fog = false;
  const iPos = attribute('iPos', 'vec4'), iFoot = attribute('iFoot', 'vec4'), iSlope = attribute('iSlope', 'vec4');
  // (the far level's: only the plants smaller than their own pictures as the last selection saw them, the rest are the near plants' own; none under the cut)
  const sz = selSize(U, iPos.xyz);
  const shown = far ? step(sz.mul(max(rhoOf(iPos.w), 0.05).mul(2)), float(FAR_T * FAR_K0)).mul(step(grazeCut(U, iPos.xyz), sz)) : float(1);
  const onGround = !!ground?.groundHeight;
  // on the ground: a strip from the crown's footprint (its corners' reach, and a little) to the end of its top
  // layer's shadow (read at 0.85 of the height, below); else the old square, iFoot.w either way of the foot
  const side = iFoot.y.mul(1.42).add(0.1);
  const off = onGround
    ? sunStrip(U.sun, positionGeometry.x, positionGeometry.z, side, side, iFoot.z.mul(0.85).mul(length(U.sun.xz)).div(max(U.sun.y, 0.26)).add(side)).mul(shown)
    : vec2(positionGeometry.x, positionGeometry.z).mul(iFoot.w).mul(shown);
  const planeY = iPos.y.add(off.x.mul(iSlope.x)).add(off.y.mul(iSlope.y));
  const at = vec2(iPos.x.add(off.x), iPos.z.add(off.y));
  const wy = onGround ? laid(ground!, at, planeY, iSlope.z, lift) : planeY.add(lift);
  m.positionNode = vec3(at.x, wy, at.y);
  // on the ground: how far below the foot it lies here (THE SHADE ON A SLOPE, ground-shade.ts)
  const drop = (onGround ? dropBelow(iPos.y, wy.sub(lift), iSlope.z) : float(0)).toVarying('vShadeDrop');
  const atV = vec3(at.x, wy, at.y).toVarying('vShadeAt');
  // back into the plant's own frame
  const yaw = yawOf(iPos.w), cy = cos(yaw), sy = sin(yaw);
  const q = vec2(off.x.mul(cy).sub(off.y.mul(sy)), off.y.mul(cy).add(off.x.mul(sy))).toVarying('vShadeQ');
  const sunQ = vec2(U.sun.x.mul(cy).sub(U.sun.z.mul(sy)), U.sun.z.mul(cy).add(U.sun.x.mul(sy))).div(max(U.sun.y, 0.26)).toVarying('vShadeSun');
  const tile = iFoot.x.toVarying('vShadeTile'), half = iFoot.y.toVarying('vShadeHalf'), tall = iFoot.z.toVarying('vShadeTall');
  const tx = tile.sub(floor(tile.add(0.5).div(FOOT_COLS)).mul(FOOT_COLS)), ty = floor(tile.add(0.5).div(FOOT_COLS));
  const read = (height: number, below: any = drop) => {
    const uv = q.add(sunQ.mul(tall.mul(height).add(below))).div(half.mul(2)).add(0.5);
    const inside = smoothstep(0, 0.03, min(min(uv.x, uv.y), min(float(1).sub(uv.x), float(1).sub(uv.y))));
    const pad = 0.5 / 64;
    return texture(lib.feet, vec2(tx.add(clamp(uv.x, pad, 1 - pad)).div(FOOT_COLS), ty.add(clamp(uv.y, pad, 1 - pad)).div(lib.feetRows))).mul(inside);
  };
  const lit = float(1).sub(read(0.22).r.mul(0.84)).mul(float(1).sub(read(0.55).g.mul(0.84))).mul(float(1).sub(read(0.85).b.mul(0.84)));
  const open = onGround
    ? float(1).sub(read(0, float(0)).a.mul(float(1).sub(U.underCrown)).mul(underKeep(drop, tall)))
    : float(1).sub(read(0).a.mul(float(1).sub(U.underCrown)));
  const share = onGround ? sunShareHere(U.sun, U.sunShare, atV) : U.sunShare;
  const k = share.mul(lit).add(vec3(1).sub(share).mul(open));
  // (a kept plane: its shade fades with its drop as the shade under a crown does, ground-shade.ts THE DROP ON A KEPT PLANE)
  const offV = iSlope.z.toVarying('vShadeOff');
  m.colorNode = onGround ? mix(vec3(1), k, groundKeep(ground!, atV, lift, offV).mul(planeKeep(drop, tall, offV))) : k;
  if (LAB_SHADE_OFF) m.colorNode = vec3(1);
  m.opacityNode = float(1);
  return m;
}
