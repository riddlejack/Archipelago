// The cut faces of Sand to sea on the cape alone (`?extent=c|cb`; Jack's fifth review, October 9). The cape is cut
// straight across its hill on the land side (a section up to 229 m high on c), and on its three sea sides through the
// sea bed. The engine's skirt drew that section as a flat tan wall in faint level bands, the largest single surface on
// the island whenever the camera turned to the land. Here it is the cape's own limestone cut through, as a road cut or
// a quarry face shows it: a clean cut, flat in geometry, whose depth is in the material.
//
// From the top down (the manual's skirt attributes: `depth` below the ground as drawn, `top`, the border's metres):
//   the soil: a dark litter line, then the red-brown terra rossa that lies thin over Mallorca's limestone under the
//     garrigue (0.1 to 0.9 m), filling broad hollows of the rock's top a metre to three and a half deep, with stones of
//     the rock in it and the shrubs' roots running down into the rock; the rock's top broken, with clay in its joints;
//   the rock: pale grey to cream limestone in banks of about 15 m (some massive, in two or three beds, some in beds of
//     a metre or two, a few thin-bedded), a few banks darker and cooler (the dolomitic bands) or warmer (iron), the
//     beds dipping a few degrees, each its own tone, with a marly parting under each bank (strong or faint: the eye
//     reads banks of 15 to 45 m) and a thin one under each bed, recessed, a lit lip under each; sparse joints that stop
//     at the beds, and master joints 30 m or so apart through some banks; the photographed set's worn rock (stone.webp,
//     the ground's own stone, rock.ts) at two sizes turned against each other for the grain;
//   toward the sea, where the sea meets the face (the shore at each end of the land's cut, the sea sides), a little
//     darker and wet at its level; darker toward the slab's base everywhere;
//   on the sea sides (the cut through the sea bed, behind the engine's water wall) a rind of sand in laminae.
// The colours are the ground's cliffs' (rock.ts limeCliff under LIME_GRADE: about 0.33 0.28 0.21 linear) moved toward
// grey and cream as the brief asks; neutral greys read lavender under the dome's blue light, so they lean warm.
//
// Cost (one draw, the engine's skirt, as before): four taps of the photographed set (relief and tone at 2.6 m and at
// 9.7 m) and six of the island's noise tile (sand.ts), all straight-line code, no branches.
import * as THREE from 'three/webgpu';
import {
  attribute, clamp, cos, cross, dFdx, dFdy, exp, float, floor, fract, fwidth, hash, max, mix, normalWorld, normalize, positionWorld,
  select, sin, smoothstep, step, texture, transformNormalToView, uv, vec2, vec3,
} from 'three/tsl';
import { NOISE_CELLS } from './sand';
import { KARST, karstOrToday } from './cape-ground';

/** What the faces read: the ground's own tiles (def.ts hands over what groundMaterial loaded and rock.ts prepared). */
export interface CutTiles {
  /** stone.webp: R,G the cliff set's normal (y down the rows); B,A the worn rock's */
  stone: THREE.Texture;
  /** stone-tone.webp: R the cliff's tone (128 = x1), G the worn rock's; B the cliff's AO, A the worn rock's */
  tone: THREE.Texture;
  /** noise.png: four independent noises (sand.ts noiseTaps) */
  noise: THREE.Texture;
  /** false under `?stone=grown`: the tiles are the grown ones, in another layout, and the faces go without */
  cc0: boolean;
}

/** The worn rock's mean AO as packed (stone.json; rock.ts STONE.wornAo). */
const WORN_AO = 0.9632;
const TAU = Math.PI * 2;

/** Linear albedo. */
// (?karst=1: the faces' pale neutral grey of his footage, rock.ts FACE_GREY and FACE_CREAM under the switch)
const CREAM = KARST ? [0.46, 0.452, 0.435] as const : [0.37, 0.338, 0.272] as const;
const GREY = KARST ? [0.37, 0.362, 0.35] as const : [0.335, 0.318, 0.282] as const;
// (round two: by night today's, as the cape's stone: cape-ground.ts karstDay)
const CREAM_T = [0.37, 0.338, 0.272] as const, GREY_T = [0.335, 0.318, 0.282] as const;
const DARK = [0.24, 0.229, 0.2] as const; // the dolomitic bands: cooler, darker
const WARM = [0.37, 0.312, 0.25] as const; // iron in the bed
const MARL = [0.215, 0.19, 0.155] as const; // the partings under the banks
const LITTER = [0.065, 0.048, 0.034] as const;
const ROSSA = [0.15, 0.072, 0.045] as const; // terra rossa, red-brown: sRGB about 108 76 59
const SAND = [0.42, 0.37, 0.29] as const;

export function createCapeCutFaces(ctx: { slab: { baseY: number } }, tiles: CutTiles): THREE.Material {
  const baseY = ctx.slab.baseY;
  const v3 = (c: readonly [number, number, number]) => vec3(c[0], c[1], c[2]);
  // the island's noise tile as sand.ts reads it (the ground's material has set it up: repeat, linear, no mips)
  const at = (u: any, v: any, ou: number, ov: number): any =>
    texture(tiles.noise, vec2(u, v).div(NOISE_CELLS).add(vec2(ou, ov))).level(float(0)).mul(2).sub(1);
  /** A line of half-width hw (metres) centred where d is 0, box-filtered over a footprint fw (metres). */
  const line = (d: any, hw: any, fw: any): any => clamp(d.add(fw.mul(0.5)), hw.negate(), hw).sub(clamp(d.sub(fw.mul(0.5)), hw.negate(), hw)).div(fw);
  /** The same line among others `spacing` apart: once the spacing is near a pixel, their mean (`share` of them drawn). */
  const lines = (d: any, hw: any, fw: any, spacing: any, on: any = float(1), share = 1): any =>
    mix(line(d, hw, fw).mul(on), hw.mul(2 * share).div(spacing), smoothstep(0.35, 1.0, fw.div(spacing)));
  /** The slope across a recessed line (metres from its middle, its half-width): a lit lip under it, a shaded one over
   *  it; nothing once the line is under about a pixel. Its sign is the normal's lean along d. */
  const groove = (d: any, hw: any, fw: any, k = 1): any => {
    const g = d.div(hw.mul(1.6));
    return g.mul(exp(g.mul(g).negate())).mul(1.4 * k).mul(float(1).sub(smoothstep(0.5, 1.5, fw.div(hw))));
  };
  /** Signed distance (in the period's units) from the nearest whole number of a coordinate. */
  const nearest = (f: any): any => select(f.lessThan(0.5), f, f.sub(1));

  const p = positionWorld;
  const s = uv().x; // metres round the border (continuous round the corners)
  const y = p.y;
  const dTop = max(attribute('depth', 'float'), 0); // metres below the ground as drawn (0 on its edge)
  const top = attribute('top', 'float');
  const nf = normalize(normalWorld);
  const along = normalize(cross(vec3(0, 1, 0), nf)); // the way s runs on this face
  const fs = max(fwidth(s), 1e-4);
  const fy = max(fwidth(y), 1e-4);
  const land = smoothstep(-0.5, 1.5, top); // a column under land (soil on top), or under the sea (sand)

  // ---- the noises (the island's tile; each tap four independent ones)
  const nB = at(s.div(260), y.div(180), 0.13, 0.41); // broad: tone, the beds' warp, master joints' lean, panels
  const nM = at(s.div(38), y.div(26), 0.57, 0.23); // middle: iron, the sand's depth, the hollows' depth, partings' swell
  const nF = at(s.div(4.5), y.div(3.2), 0.31, 0.77); // a few metres: the soil's depth, joints' wander, the wet line
  const nP = at(s.div(9), y.div(60), 0.71, 0.19); // along the cut, near level down it: the soil's hollows and depth
  const nS = at(s.div(0.4), y.div(0.55), 0.43, 0.67); // fine: the soil's stones, roots, grain

  // ---- the beds: a plane dipping a few degrees (3.4 along the land's cut, 1.7 across it), wandering a little
  const u = y.sub(p.z.mul(0.06)).add(p.x.mul(0.03)).add(nB.y.mul(7));
  const fu = max(fwidth(u), 1e-4);
  // banks about 15 m, their thickness wandering along the beds' own coordinate (one tap of a line through the tile)
  const nU = at(u.mul(0.011), float(3.7), 0.29, 0.53);
  const BANK = 15;
  const bankV = u.add(nU.x.mul(9)).add(nM.y.mul(1.5)).div(BANK); // (each parting wanders a metre or two along the cut)
  const bankI = floor(bankV);
  const w = fract(bankV);
  const hb = hash(bankI.add(11));
  // massive (two or three beds), in beds of a metre or two, or thin-bedded
  const nk = select(hb.lessThan(0.45), select(hb.lessThan(0.2), float(2), float(3)), select(hb.lessThan(0.8), float(7), float(14)));
  // the beds inside a bank: of different thickness (a warp of the bank's own coordinate, fixed at its two ends)
  const a = hash(bankI.add(23)).mul(0.55).add(0.25);
  const m = floor(hash(bankI.add(29)).mul(2.99)).add(1);
  const ph = hash(bankI.add(31)).mul(TAU);
  const arg = m.mul(w).mul(TAU).add(ph);
  const bedV = w.add(a.mul(sin(arg).sub(sin(ph))).div(m.mul(TAU))).mul(nk);
  const bedI = floor(bedV);
  const bedThick = float(BANK).div(nk.mul(a.mul(cos(arg)).add(1))); // metres, here
  const dBed = nearest(fract(bedV)).mul(bedThick); // metres from the nearest bed's parting
  const dBank = nearest(w).mul(BANK);
  const bedKey = bankI.mul(37).add(bedI);
  const bedSeen = float(1).sub(smoothstep(0.3, 0.8, fu.div(bedThick))); // a bed under a couple of pixels: its mean

  // the partings: a marly band under each bank (10 to 25 cm), a thin one under each bed (1.5 to 4.5 cm)
  const hwBank = hash(bankI.add(41)).mul(0.15).add(0.1).mul(smoothstep(-0.6, 0.6, nM.w).mul(0.85).add(0.15)); // (pinching and swelling along the cut)
  const hwBed = hash(bedKey.add(3)).mul(0.03).add(0.015);
  // some banks' partings are strong, some faint (the banks amalgamate): what the eye takes for a bank is 15 to 45 m
  const hp = hash(bankI.add(43));
  const bankStr = select(hp.lessThan(0.35), float(0.22), select(hp.lessThan(0.7), float(0.6), float(1)));
  const bankLine = lines(dBank, hwBank, fu, float(BANK)).mul(bankStr);
  // (a parting a few centimetres across is all but lost from far off: past a few times its width it fades to 40%)
  const bedLine = lines(dBed, hwBed, fu, bedThick).mul(float(1).sub(bankLine)).mul(float(1).sub(smoothstep(1, 4, fu.div(hwBed)).mul(0.6)));

  // ---- joints: in each bed its own few, irregular and a little oblique, closer in thin beds; open and clay-filled
  // near the top. (Evenly spaced and in every bed they drew a brick wall: these are sparse, hairline to 2.5 cm.)
  const hs = hash(bedKey.add(7));
  const sp = select(hb.lessThan(0.45), float(7.0), select(hb.lessThan(0.8), float(3.5), float(1.8))).mul(hs.mul(0.9).add(0.6));
  const jTilt = hash(bedKey.add(17)).sub(0.5).mul(0.5);
  const jU = s.add(y.mul(jTilt)).div(sp).add(hash(bedKey.add(13)).mul(7.3)).add(nF.y.mul(0.1)).add(nS.y.mul(0.006));
  const jI = floor(jU);
  const dJ = nearest(fract(jU)).mul(sp);
  // (fewer in thinner beds: offset joints in beds a metre thick read as courses of masonry)
  const jOn = step(select(hb.lessThan(0.45), float(0.5), select(hb.lessThan(0.8), float(0.62), float(0.8))), hash(jI.mul(1.37).add(bedKey.mul(0.71))));
  const broken = smoothstep(3, 0.8, dTop).mul(land); // the top of the rock, broken and with clay in its joints
  const hwJ = hash(jI.add(bedKey.mul(0.3)).add(5)).mul(0.017).add(0.008).mul(broken.mul(1.5).add(1));
  const fj = max(fs, fy.mul(jTilt.abs()));
  const joint = lines(dJ, hwJ, fj, sp, jOn, 0.45).mul(bedSeen).mul(float(1).sub(smoothstep(1, 4, fj.div(hwJ)).mul(0.7)));
  // master joints through whole banks, about 31 m apart, wandering; each panel between them its own tone
  const MJ = 31;
  const mU = s.add(nB.z.mul(9)).add(hash(bankI.add(71)).mul(2)).div(MJ); // (straight, stepped a little at each bank)
  const mI = floor(mU);
  const mF = fract(mU);
  const dM = nearest(mF).mul(MJ);
  const mOn = step(0.6, hash(mI.add(7))).mul(step(0.45, hash(mI.mul(3.1).add(bankI.mul(0.7))))); // (through some banks, not all)
  const master = lines(dM, float(0.07), fs, float(MJ), mOn, 0.5).mul(float(1).sub(smoothstep(1, 4, fs.div(0.07)).mul(0.5)));
  const panel = mix(hash(mI.add(50)), hash(mI.add(51)), smoothstep(0, 0.06, mF)); // (continuous across each joint)

  // ---- the photographed set's worn rock (the ground's own, rock.ts), upright, at two sizes turned against each other,
  // each bed its own stretch of the finer: its pits and grain near, its tone and a softer relief farther. (The cliff
  // set's blocks, laid at their 5.75 m, repeated into a grid of bricks down the whole face.)
  const qA = vec2(s, y.negate()).div(2.6);
  const off = vec2(hash(bedKey.add(0.25)), hash(bedKey.add(0.75)));
  const gAx = dFdx(qA), gAy = dFdy(qA);
  const stA = texture(tiles.stone, qA.add(off)).grad(gAx, gAy);
  const tnA = texture(tiles.tone, qA.add(off)).grad(gAx, gAy);
  const qB = vec2(s.mul(0.92).sub(y.mul(0.39)), s.mul(0.39).add(y.mul(0.92)).negate()).div(9.7).add(vec2(0.37, 0.61));
  const gBx = dFdx(qB), gBy = dFdy(qB);
  const stB = texture(tiles.stone, qB).grad(gBx, gBy);
  const tnB = texture(tiles.tone, qB).grad(gBx, gBy);
  const cc0 = tiles.cc0 ? 1 : 0;
  const tileTone = mix(float(1), tnA.y.mul(2).sub(1).mul(0.8).add(1).mul(tnB.y.mul(2).sub(1).mul(1.2).add(1)), cc0);
  const tileAo = mix(float(1), tnA.w.div(WORN_AO).min(1.1).mul(tnB.w.div(WORN_AO).min(1.1)), cc0);

  // ---- the rock's colour
  const hc = hash(bankI.add(53));
  const pale = mix(karstOrToday(v3(CREAM), v3(CREAM_T)), karstOrToday(v3(GREY), v3(GREY_T)), hash(bankI.add(59)));
  const bankCol = select(hc.lessThan(0.15), v3(DARK).mul(hash(bankI.add(61)).mul(0.25).add(0.88)), select(hc.greaterThan(0.88), v3(WARM), pale));
  const bedTone = mix(float(1), hash(bedKey.add(0.5)).mul(0.16).add(0.92), bedSeen);
  let rock: any = bankCol.mul(bedTone).mul(panel.mul(0.06).add(0.97)).mul(nB.x.mul(0.12).add(1)).mul(nM.z.mul(0.06).add(1)).mul(tileTone);
  rock = rock.mul(mix(vec3(1), vec3(1.1, 0.95, 0.84), smoothstep(0.3, 0.75, nM.x).mul(0.55))); // iron
  rock = mix(rock, v3(MARL).mul(nF.z.mul(0.1).add(1)), bankLine.mul(0.8));
  rock = rock.mul(float(1).sub(bedLine.mul(0.3)));
  const jointCol = mix(rock.mul(0.6), v3(ROSSA), broken.mul(0.6));
  rock = mix(rock, jointCol, joint);
  rock = rock.mul(float(1).sub(master.mul(0.4)));

  const fine = float(1).sub(smoothstep(0.02, 0.06, max(fs, fy))); // what is finer than a few centimetres: only near
  // stones of the rock in the clay: greyish, not white, each with a darker rim where the clay meets it
  const clast = smoothstep(0.5, 0.56, nS.x).mul(fine);
  const clastRim = smoothstep(0.42, 0.5, nS.x).sub(smoothstep(0.54, 0.6, nS.x)).max(0).mul(fine);
  const stoneInClay = mix(v3(ROSSA), karstOrToday(v3(GREY), v3(GREY_T)), 0.45).mul(nS.z.mul(0.15).add(0.9));

  // ---- the soil under the garrigue: a dark litter line, red-brown below with crumbs and stones, its foot ragged
  // the soil fills hollows of the rock's top (the epikarst): broad and rounded, a metre to three and a half deep, 5 to
  // 15 m across; elsewhere 0.1 to 0.9 m. (Pockets and pipes drawn under the soil line hung there like drops of paint.)
  const hollow = smoothstep(0.15, 0.75, nP.x);
  const soilT = nP.w.mul(0.25).add(0.45).add(nF.x.mul(0.15)).max(0.1).add(hollow.mul(hollow).mul(nM.w.mul(1.25).add(2.25)));
  const hT = max(fwidth(dTop).mul(0.5), 0.004);
  const inSoil = float(1).sub(smoothstep(soilT.sub(hT), soilT.add(hT), dTop.add(nS.w.mul(0.05)).add(nF.w.mul(0.14)))).mul(land);
  let soil: any = mix(v3(LITTER), v3(ROSSA), smoothstep(0.03, 0.2, dTop)).mul(nS.z.mul(0.18).add(1)).mul(mix(float(1), tnA.y.mul(2), 0.8 * (tiles.cc0 ? 1 : 0)));
  soil = mix(soil, stoneInClay, clast.mul(smoothstep(0.12, 0.3, dTop)).mul(0.6)).mul(float(1).sub(clastRim.mul(smoothstep(0.12, 0.3, dTop)).mul(0.3)));
  // the shrubs' roots: thin, mostly downward, tapering, each to its own depth (a few to a metre and a half into the rock)
  const RS = 0.32;
  const rU = s.add(nS.y.mul(0.06)).add(nF.y.mul(0.25)).div(RS);
  const rI = floor(rU);
  const rLen = soilT.add(hash(rI.add(3)).mul(hash(rI.add(4))).mul(1.5));
  const rK = clamp(float(1).sub(dTop.div(rLen)), 0, 1); // 1 at the top, 0 at its tip
  const roots = line(nearest(fract(rU)).mul(RS), rK.mul(0.007).add(0.0015), fs).mul(step(0.55, hash(rI.add(9)))).mul(step(0.001, rK))
    .mul(fine).mul(land).mul(0.75);

  // ---- on the sea sides: the sea bed's sand over the rock, in laminae
  const sandT = nM.y.mul(0.9).add(2.1);
  const inSand = float(1).sub(smoothstep(sandT.sub(hT), sandT.add(hT), dTop)).mul(float(1).sub(land));
  const lam = smoothstep(-0.3, 0.6, sin(y.mul(TAU / 0.09).add(nF.y.mul(3))).mul(float(1).sub(smoothstep(0.01, 0.03, fy))));
  const sand = v3(SAND).mul(nS.z.mul(0.06).add(0.97)).mul(lam.mul(0.08).add(0.94));

  let col: any = mix(rock, soil, inSoil);
  col = mix(col, vec3(0.055, 0.04, 0.026), roots);
  col = mix(col, sand, inSand);
  // Toward the sea, where the sea meets the face (the shore at each end of the land's cut, and the sea sides): a
  // little darker over the last several metres and wet (smoother) at its level. Not across the land's section, which
  // the sea does not touch: there it drew a waterline. Darker toward the slab's base everywhere, as the engine's faces are.
  const shore = float(1).sub(smoothstep(15, 60, top));
  const wetTop = nF.y.mul(1.2).add(2.2);
  const wet = float(1).sub(smoothstep(wetTop.sub(1.4), wetTop, y)).mul(smoothstep(-8, -1, y).mul(0.6).add(0.4)).mul(shore);
  const nearSea = float(1).sub(smoothstep(0, nF.x.mul(3).add(9), y)).mul(shore);
  col = col.mul(float(1).sub(nearSea.mul(0.12))).mul(mix(float(1), float(0.72), wet));
  col = col.mul(mix(float(1), float(0.72), smoothstep(-6, Math.max(1, -baseY), y.negate())));

  // ---- the relief: the worn rock's grain, the partings' and joints' grooves
  const flatK = float(cc0).mul(float(1).sub(inSoil.mul(0.5)));
  const sl = stA.zw.mul(2).sub(1).mul(1.1).add(stB.zw.mul(2).sub(1).mul(0.55)).mul(flatK);
  const upLean = sl.y.negate()
    .sub(groove(dBed, hwBed, fu).mul(bedSeen))
    .sub(groove(dBank, hwBank, fu, 1.3).mul(bankStr));
  const sideLean = sl.x.sub(groove(dJ, hwJ, fj).mul(jOn).mul(bedSeen)).sub(groove(dM, float(0.07), fs).mul(mOn));
  const n = normalize(nf.add(along.mul(sideLean)).add(vec3(0, 1, 0).mul(upLean)));

  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = 'sand to sea cut faces';
  mat.colorNode = col;
  mat.normalNode = transformNormalToView(n);
  mat.roughnessNode = mix(float(0.92), float(0.5), wet.mul(float(1).sub(inSand)));
  mat.metalness = 0;
  mat.aoNode = tileAo.mul(float(1).sub(bankLine.mul(0.5))).mul(float(1).sub(bedLine.mul(0.3))).mul(float(1).sub(joint.mul(0.5)))
    .mul(float(1).sub(master.mul(0.4)));
  return mat;
}
