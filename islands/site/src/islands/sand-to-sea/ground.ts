// Sand to sea island: the slab's ground as one material. The composed ground comes with sheets that say what each
// metre is (pipeline/island_sand_to_sea.py: masks.png = loose sand, vegetation, wetness; extra.png = road, building
// footprints, the cape's measured rock; normal.png = the ground's own normal at half a metre, so crest lines and the
// 50 cm survey's rock stay crisp on a 2 m mesh; on the cape the vegetation channel is the survey's own canopy). Here the sand (sand.ts) and the stone with what grows on it (rock.ts) are laid by those
// sheets, and the greening between the two ends is told where it stands: how far along the arc, how near water,
// how near the dunes' sand. The noises that break the sheets' edges are read from the grown noise tile (noise.png;
// sand.ts has the taps).
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, cross, dFdx, dFdy, dot, float, length, max, min, mix, normalWorld, normalWorldGeometry, normalize, positionWorld, property, saturate, select, smoothstep, texture, transformNormalToView, vec2, vec3, vec4,
} from 'three/tsl';
import { type CapeSheets, KARST, KX, KARST_LICHEN_M, KARST_LICHEN_ON, KARST_LICHEN_UP, KARST_LICHEN_Y, capeDaylight, capeInside, capeSurface, karstDay, karstFar, karstKnob, karstBounceU, karstColony, karstGainU, karstLichenOver, karstSkyU, karstSunU } from './cape-ground';
import { ANISO, FP_OLD } from '../footprint';
import type { RockTile } from '../rock-detail';
import { CLIFF2_OLD, CLIFF_OLD, CLIFF_SHADE_OLD, rockSurface } from './rock';
import { type RippleDirections, SAND_BOUNCE, SAND_SKY_SHARE, SHEEN, noiseTaps, rippleDirectionSheet, sandSurface } from './sand';
import { ledgeSurface } from './goats-ledge';
import { ROCK2_GAIN, ROCK2_ON, rock2Night } from './rock2';

/** The cuts: `t` the Tinfou-sized cut (the default), `a` the arc left to right, `b` the arc front to back. */
export type Layout = 'a' | 'b' | 't';

/** The layout the address asks for (`?layout=a|b`; `t` otherwise). */
export function layoutOf(q: URLSearchParams): Layout {
  const l = q.get('layout');
  return l === 'a' || l === 'b' ? l : 't';
}

/** The bake's folder for a layout and the address. Layout t's three joins without its middle third (Jack's third
 * review, October 9), `?cut=a|b|c`, are folders ta, tb, tc (pipeline/island_sand_to_sea.py LAYOUTS): a the short
 * cape, b the green saddle, c the outpost on a neck. They lie as t does, so the Layout id stays `t`. The cape alone
 * (his fifth review, October 9), `?extent=c|cb`, is folders c (the outpost) and cb (the outpost with the big hill);
 * they lie as t does too (meta.json's composition.kind is 'cape'). The cape with the big hill, cb, is the default from
 * October 10 (his pick); `?extent=t` is the composed slab with the dunes. */
export function layoutFolder(layout: Layout, q: URLSearchParams): string {
  // cb is the default (his pick, October 10, the larger one); `?extent=t` (or a `?cut=`) is the old composed slab
  const extent = q.get('extent') ?? (q.has('cut') ? null : 'cb');
  if (layout === 't' && (extent === 'c' || extent === 'cb')) return extent;
  const cut = q.get('cut');
  return layout === 't' && (cut === 'a' || cut === 'b' || cut === 'c') ? `t${cut}` : layout;
}

/** How a cut lies on the engine's slab: `t` lies as `a` does (the arc left to right, the far edge facing bearing 315).
 * Code that only needs the orientation (the worm's) is handed this. */
export function orientation(layout: Layout): 'a' | 'b' {
  return layout === 'b' ? 'b' : 'a';
}


export interface GroundOptions {
  layout: Layout;
  /** the composed slab's own length along the arc and width across it, metres (meta.json's size) */
  L: number;
  W: number;
  masks: THREE.Texture;
  aux: THREE.Texture;
  normal: THREE.Texture;
  ripples: THREE.Texture;
  rockTile: THREE.Texture;
  rockTone: THREE.Texture;
  /** which stone the two tiles are (rock.ts): 'cc0' stone.webp and stone-tone.webp, 'grown' rock.png and rock-tone.png */
  stone?: 'cc0' | 'grown';
  /** noise.png: four independent noises (sand.ts, noiseTaps) */
  noise: THREE.Texture;
  /** the composed slab's x from which the ground is the measured cape */
  capeFromX: number;
  /** the composed slab's x where the dune field ends (meta.json's composition.duneField.toX); left out, a quarter
   * of the slab's length before the cape, which is where both layouts have it to within 20 m */
  duneToX?: number;
  /** unit vectors in the engine's world */
  windTo: [number, number];
  sunDir: [number, number, number];
  windMs: number;
  /** the measured cape's ground from the orthophoto and the canopy (cape-ground.ts); left out, the cape is painted */
  cape?: CapeSheets | null;
  /** false: a slab with no sand (the cape alone): the sand's own sheets (his exemplar, the ripples' directions) are
   *  not fetched, and the sand, which the masks show nowhere, is worked out nowhere as before */
  sand?: false;
  /** the share of the scene's sky light (the fill and the environment) the sand takes; left out, SAND_SKY_SHARE.
   *  Under the dome the fill is the stronger lift the stone needs, so the sand takes less of it (def.ts) */
  sandSkyShare?: number;
  /** false: the roads are their own mesh (road.ts), not painted on the ground */
  paintRoads?: boolean;
  /** the cape's shading from its own 0.5 m relief (relief-shade.ts): the sun's light and the sky's kept, 1 off the
   *  detail window; left out (?relshade=0, ?relief=0), nothing is read */
  relShade?: { sun: any; sky: any } | null;
  /** how upright the drawn ground is, from the cape's detail window's own heights (drawn-up.ts); left out, the normal
   *  sheet's reading everywhere */
  drawnUp?: { up: any; k: any } | null;
  /** the rock's detail tile and the governor's tier for it (rock-detail.ts; E13); left out, none */
  rockDetail?: { tile: RockTile; tier: any } | null;
  /** the goats' ledge on the north cliff its own ground (goats-ledge.ts, November 7); left out (?ledge=old), cliff */
  ledge?: boolean;
}

/**
 * The composed slab's own coordinates (x along the arc from the dune end, z across from the front edge) from a world
 * position. Layouts T and A lie with the arc left to right: world x = xs - L/2, world z = W/2 - zs. Layout B has
 * the dune end nearest: world x = W/2 - zs, world z = L/2 - xs.
 */
export function slabCoords(layout: Layout, L: number, W: number) {
  const p = positionWorld;
  return orientation(layout) === 'a'
    ? { xs: p.x.add(L / 2), zs: float(W / 2).sub(p.z) }
    : { xs: float(L / 2).sub(p.z), zs: float(W / 2).sub(p.x) };
}

/** The same, for a point in JS. */
export function slabToWorld(layout: Layout, L: number, W: number, xs: number, zs: number): [number, number] {
  return orientation(layout) === 'a' ? [xs - L / 2, W / 2 - zs] : [W / 2 - zs, L / 2 - xs];
}

/** And back: the slab's own metres from a world point. */
export function worldToSlab(layout: Layout, L: number, W: number, x: number, z: number): [number, number] {
  return orientation(layout) === 'a' ? [x + L / 2, W / 2 - z] : [L / 2 - z, W / 2 - x];
}

function sheet(t: THREE.Texture, srgb = false) {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = FP_OLD ? 4 : ANISO; // (round four: 16; 4 under ?fp=old, footprint.ts)
  t.needsUpdate = true;
  return t;
}

/** `?ribs=1`: the cliffs' terminator on the sheet's normal, as before round three's B7 (the streaks) */
const RIB_SWITCH = typeof location !== 'undefined' && new URLSearchParams(location.search).get('ribs') === '1' ? 0 : 1;
/** Lab (round nine, r9-cliff, the cliff's grey smudges): `?capek=0` lays none of the cape's sheets; `?gdbg=` shows one
 *  of the ground's terms unlit (albedo, capek, ao, rock, cape, term, kept, up, nyf, ny, nys, macro) */
const _gq = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const LAB_CAPEK = _gq.get('capek') === '0' ? 0 : 1;
const GDBG = _gq.get('gdbg');
const _ff = (_gq.get('facefill') ?? '').split(',').map(Number);
/** Round nine, second pass (r9-cliff2): the cape's faces lit as rough stone, their shade warm, as his photographs have
 *  them (createGroundMaterial, the faces' shade). `?facefill=old` (or `?cliff2=old`) as before; lab: ?facefill=r,g,b
 *  (the warm light a face turned from the sun takes back, a share of its colour), ?faceskykeep= (the sky's share kept
 *  there), ?facefillto= (the incidence it is gone by), ?faceflat= (the share of the sun's light on a ramp), ?faceflatto=
 *  (the incidence the ramp is whole by); ?gdbg=ndl (the sun's incidence, red lit, green turned away), ?gdbg=fshade */
/** Night of November 6 (E12, Jack: "the ground textures have the clear kind of hexagons"): how upright the ground is
 *  was the steeper of the mesh's normal and the drawn triangle's own (round eight), and the triangle's is one value
 *  over each triangle, so on the cape's middling slopes (35 to 55 degrees) the cape's sheets came and went triangle by
 *  triangle and drew the mesh's triangulation as a patchwork of pale and dark diamonds. Now the second reading is the
 *  drawn ground's own normal a metre across: on the cape's detail window, the window's heights (drawn-up.ts), which
 *  know the lighthouse's seated terraces; elsewhere the half-metre sheet's normal read a size down. Both are smooth
 *  across the triangles. `?capegate=old` the triangles' reading, as before; `?capegate=sheet` the sheet's alone (E12's
 *  first fix, which called a levelled terrace under the precinct's stair a face: E14's view). */
const CAPE_GATE = _gq.get('capegate');
const CAPE_GATE_OLD = CAPE_GATE === 'old';
const FACE_FILL_OLD = CLIFF2_OLD || _gq.get('facefill') === 'old';
const FACE_FILL: [number, number, number] = _ff.length === 3 && _ff.every(Number.isFinite) ? (_ff as [number, number, number]) : [0.22, 0.2, 0.165];
const FACE_SKY_KEEP = Number(_gq.get('faceskykeep') ?? 0.7);
const FACE_FILL_TO = Number(_gq.get('facefillto') ?? 0.35);
const FACE_FLAT = Number(_gq.get('faceflat') ?? 0.5);
const FACE_FLAT_TO = Number(_gq.get('faceflatto') ?? 0.35);

export function createGroundMaterial(o: GroundOptions) {
  const { xs, zs } = slabCoords(o.layout, o.L, o.W);
  // the sheets' row 0 is the front edge (zs = 0) and three flips images, so v runs the other way
  const uvS = vec2(xs.div(o.L), float(1).sub(zs.div(o.W)));
  const M = texture(sheet(o.masks), uvS);
  const A = texture(sheet(o.aux), uvS);
  const nS = texture(sheet(o.normal), uvS).xyz.mul(2).sub(1);
  const macroNormal = normalize(orientation(o.layout) === 'a' ? vec3(nS.x, nS.y, nS.z.negate()) : vec3(nS.z.negate(), nS.y, nS.x.negate()));

  const noise = noiseTaps(o.noise);
  const p = positionWorld;
  // Across the middle the slab greens, and three slow measures say how far along a metre of it is.
  //  - The arc: 0 where the dune field's last tongues lie, 1 where the measured cape begins, bent by a slow noise
  //    so that nothing changes along a line (the same bend turns the foothills' ochre to the cape's limestone).
  //  - Water near at hand: the wetness sheet read small (its copies 16 m and 64 m a texel), which is a blurred
  //    distance to the wadi's threads and to the cove; it reaches further downstream, where the bed is wide.
  //  - Sand near at hand: the sand sheet read small, for the dust that lies between the stones beside the dunes.
  const bend = noise.solid(p, 17, 11, 0.63, 0.81);
  const turn = noise.solid(p, 75, 40, 0.13, 0.47).mul(130).add(bend.mul(28));
  const arcFrom = (o.duneToX ?? o.capeFromX - 0.25 * o.L) - 110;
  const arc = saturate(xs.add(turn.mul(0.6)).sub(arcFrom).div(o.capeFromX - arcFrom));
  const near = texture(o.masks, uvS).level(float(4)), broad = texture(o.masks, uvS).level(float(6));
  const downstream = saturate(float(1).sub(zs.div(o.W)));
  // where the sand lies: the sheet's edge broken at three sizes and taken over a wide step, so a sand sheet thins
  // over the gravel instead of ending on a line (inside the dune field the sheet is 1 and none of this is seen)
  const grain = noise.at(p.x.div(1.4), p.z.div(1.4), 0.69, 0.33);
  const ragged = noise.at(p.x.div(6.5), p.z.div(6.5), 0.25, 0.95).z.mul(0.14).add(grain.w.mul(0.05));
  const sandK = smoothstep(0.3, 0.66, M.r.add(ragged).add(bend.mul(0.1)));
  const damp = smoothstep(0.03, 0.2, near.b.mul(mix(float(0.8), float(1.8), downstream)).add(broad.b.mul(downstream).mul(0.5)).add(ragged.mul(0.12)))
    .mul(smoothstep(0.8, 3.5, p.y)); // (nothing grows in the wash of the sea)
  const dusting = saturate(broad.r.mul(1.2).add(smoothstep(0.02, 0.36, M.r.add(ragged)).mul(0.8)));
  const green = saturate(arc.add(damp.mul(0.25)).sub(broad.r.mul(0.2)));

  // (each surface is told how much of it shows, and does not read its tiles where that is nothing)
  // which way the ripples lie (the Tinfou cut's sheet, ripple-dir.png: the record's wind steered by the dunes; on the
  // other cuts the record's wind). Its row 0 is the front edge (zs = 0) on the 2 m grid, read unflipped.
  let rippleDir: RippleDirections | undefined;
  if (o.layout === 't' && o.sand !== false) {
    const dirSheet = rippleDirectionSheet(`${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/sand-to-sea/t/ripple-dir.png`);
    const nx = Math.round(o.L / 2) + 1, nz = Math.round(o.W / 2) + 1;
    rippleDir = {
      ...dirSheet,
      ready: dirSheet.ready,
      uv: (xz: any) => vec2(xz.x.add(o.L / 2).div(2).add(0.5).div(nx), float(o.W / 2).sub(xz.y).div(2).add(0.5).div(nz)),
    };
  }
  const sand = sandSurface({ ripples: o.ripples, noise: o.noise, windTo: o.windTo, sunDir: o.sunDir, windMs: o.windMs, macroNormal, shows: sandK, rippleDir, exemplar: o.sand !== false });
  // The measured cape from the real place (cape-ground.ts): its own colour and plants wherever its sheets lie, on land,
  // off the sand, and never on a cliff: every sheet is top-down, so on steep ground (the mesh's own normal, which a
  // top-down sheet cannot streak) the weight falls away and the cliffs take rock.ts's stone from the side.
  // Round eight (his review of October 13, the black blotches on the sea cliffs, each round a bush): how upright the
  // ground is, the steeper of the mesh's normal and the drawn triangle's own. The patches' normals are their heights'
  // differences a quad apart, and where a face is steeper than a quad can follow both ends of the quad stand on the
  // ledges above and below and call the face between them gentle; the triangle knows it is a face. And none on a
  // cliff's ledges either: on the half-metre relief the faces are broken into ledges and steps, gentle each at its own
  // size, and there the orthophoto is the aerial photograph's own shade and its bushes' dark crowns, which drew
  // near-black blotches round every plant standing on a ledge. (?cliffgate=old: as before)
  const facet = normalize(cross(dFdx(p), dFdy(p)));
  // (E12: the sheet's normal a size down, smooth across the triangles; ?capegate=old the triangle's own, which steps)
  const sheetUp = normalize(texture(sheet(o.normal), uvS).bias(float(1)).xyz.mul(2).sub(1)).y;
  // (the window's reading only where the two disagree, which is where the terraces were seated: elsewhere they are the
  // same ground, and the sheet's is the smoother of the two)
  const drawnUp = o.drawnUp && CAPE_GATE !== 'sheet'
    ? mix(sheetUp, o.drawnUp.up, o.drawnUp.k.mul(smoothstep(0.1, 0.25, abs(o.drawnUp.up.sub(sheetUp))))) : sheetUp;
  const upright = CAPE_GATE_OLD ? min(normalWorldGeometry.y, abs(facet.y)) : min(normalWorldGeometry.y, drawnUp);
  // the ground's slope over about 8 m (the half-metre sheet's normal read four sizes down): a ledge on a cliff is
  // steep ground at that size, a slope on the cape's tops is not
  const broadUp = normalize(texture(sheet(o.normal), uvS).level(float(4)).xyz.mul(2).sub(1)).y;
  const broadK = smoothstep(0.7, 0.85, broadUp);
  const capeK0 = o.cape
    ? capeInside(o.cape, xs).mul(A.b).mul(LAB_CAPEK).mul(CLIFF_OLD ? smoothstep(0.55, 0.8, normalWorld.y) : smoothstep(0.55, 0.8, upright).mul(broadK))
      .mul(float(1).sub(sandK)).mul(smoothstep(0.4, 1.6, p.y))
    : float(0);
  const cape = o.cape ? capeSurface({
    sheets: o.cape, xs, zs, layout: o.layout, macroNormal, noise: o.noise, rockTone: o.rockTone, sunDir: o.sunDir,
    stoneTile: o.stone === 'grown' ? null : o.rockTile, shows: capeK0, detail: o.rockDetail ?? null,
    // (?karst=1: how near a brink: where the ground at hand is a top but the same 8 m read leans over, a face is within
    // a few metres; on an even slope the two agree and it is no brink. The brink's lichen grows there)
    brink: KARST ? smoothstep(0.04, 0.16, sheetUp.sub(broadUp)) : undefined,
  }) : null;
  // (and none where the sheets hold no stone: the orthophoto's black shore, cape-ground.ts stoneSeen; round nine. Read
  // from the bare tone the cape's branch reads anyway, so it costs no tap across the screen)
  const capeK = cape && !CLIFF_SHADE_OLD ? capeK0.mul(cape.stoneSeen) : capeK0;
  // The foothills' ochre gives way to the cape's limestone over a few hundred metres and along no line: the bake's
  // own weight (aux.b) steps where the measured ground begins, which would draw a ruled edge down a cliff.
  const limestone = smoothstep(o.capeFromX - 330, o.capeFromX + 60, xs.add(turn));
  const rock = rockSurface({
    tile: o.rockTile, tone: o.rockTone, noise: o.noise, macroNormal, limestone, detail: o.rockDetail ?? null, upright: CLIFF_OLD ? undefined : upright, broad: CLIFF_OLD ? undefined : broadK, vegetation: M.g, green, damp, dusting, grain, sunDir: o.sunDir, stone: o.stone,
    // (the faces' streaks gather where the relief takes the sky away: its gullies, where the water runs)
    gully: o.relShade ? saturate(float(1).sub(o.relShade.sky).mul(2.5)) : undefined,
    shows: float(1).sub(sandK).mul(float(1).sub(capeK)), // (under the cape's own ground the stone is not worked out at all)
  });

  const rockColor: any = cape ? mix(rock.color, cape.color, capeK) : rock.color;
  const rockNormal: any = cape ? normalize(mix(rock.normal, cape.normal, capeK)) : rock.normal;
  const rockRough: any = cape ? mix(rock.roughness, cape.roughness, capeK) : rock.roughness;

  const wet = M.b.mul(smoothstep(-1.5, 0.3, p.y)); // only the land's wetness; under the sea it is the sea's business
  const paintRoads = o.paintRoads === false ? 0 : 1;
  const road = smoothstep(0.35, 0.65, A.r).mul(paintRoads);
  const kerb = smoothstep(0.12, 0.3, A.r).mul(float(1).sub(smoothstep(0.38, 0.6, A.r))).mul(paintRoads); // the mask's own edge

  // (KARST, round two) the bare stone's share here: not sand, road or plants painted on the ground. Its light is his
  // low sun's (cape-ground.ts KARST_SUN, KARST_SKY), by day only (karstDay); lab ?karstdbg=sun shows it
  // (made fresh at each use: the light's reads are built inside the shadow's branches, and a node shared with them is
  // assigned there only)
  // (and above the sea: the sea bed's stone shows through the shallows, and lifting it turned the sea paler)
  const stoneMaskAt = () => float(1).sub(sandK).mul(float(1).sub(road)).mul(float(1).sub(smoothstep(0.15, 0.45, cape ? mix(M.g, cape.veg, capeK) : M.g)))
    .mul(smoothstep(-0.6, 0.4, p.y));
  // (round four: and let go near at hand, cape-ground.ts KARST_NEAR. Worked out once, set down in a property by a gate
  // the colour reads first, outside every branch, and read from that property by the colour, the sky, the bounce and
  // the sun, as the cape's own outputs are: made fresh at each use it was worked out five times a pixel. ?kx=lightfresh
  // as before)
  // (round five, November 21: out. Jack: the cream "looks like we've basically repainted certain parts of the rock",
  // and up close it "goes back to being gray". The stone's own warm light (KARST_SUN, SKY, GAIN, BOUNCE, faded in from
  // 20 to 60 m by karstFar) is not in the shader unless the lab asks for it (?kwarm=1): code in this one large shader
  // costs every pixel whether its branch runs or not (KARST.md, R4.3). The rock is the grey stone with the karst tiles
  // at every distance.)
  const STONE_LIGHT = KARST && _gq.get('kwarm') === '1';
  const stoneLightP: any = STONE_LIGHT ? property('float') : null;
  const stoneLightGate = stoneLightP ? Fn(() => { stoneLightP.assign(stoneMaskAt().mul(karstDay()).mul(karstFar(p))); return float(0); })() : null;
  const stoneLightAt = STONE_LIGHT && !KX.has('light')
    ? (KX.has('lightfresh') ? () => stoneMaskAt().mul(karstDay()).mul(karstFar(p)) : () => stoneLightP!.add(stoneLightGate))
    : null;
  let color: any = mix(rockColor, sand.color, sandK);
  // the goats' ledge (goats-ledge.ts): its turf, its stone and lichen, where the cape's gate called it cliff
  const ledge = o.ledge ? ledgeSurface({ noise: o.noise, macroNormal, rock: rockColor, rockNormal, cape: cape ? capeK : undefined }) : null;
  if (ledge) color = mix(color, ledge.color, ledge.k);
  // (?karst=1) the brink's lichen where the cape's own ground gives way to the cliff's stone and the goats' ledge's: the
  // last metres before the north brink, where he stood at 19:10, are steep at 8 m and so are not the cape's sheets'.
  // The karst tone tile's B at the cape's 1.2 m: one more read of a texture already bound, so no sampler is added
  // (round four: only under ?klichen=1, cape-ground.ts KARST_LICHEN_ON; its code cost frame time where it drew nothing)
  if (KARST && KARST_LICHEN_ON && !KX.has('lichen') && o.rockTone && o.stone !== 'grown') {
    // (round two: on what stands for his block tops, by height: the survey's half metre makes the ground at his feet a
    // shoulder of 75 to 80 degrees, so a gate by slope either left his feet bare or let it down the rounded face below
    // (cape-ground.ts KARST_LICHEN_Y, KARST_LICHEN_UP))
    const zone = karstKnob(p).mul(smoothstep(KARST_LICHEN_Y[0], KARST_LICHEN_Y[1], p.y)).mul(smoothstep(KARST_LICHEN_UP[0], KARST_LICHEN_UP[1], normalWorldGeometry.y))
      .mul(float(1).sub(smoothstep(0.15, 0.45, M.g))).mul(float(1).sub(capeK)).mul(float(1).sub(sandK));
    // (laid from the axis the ground most faces, one read: from above on that shoulder it was drawn out four times
    // down the fall, round dots into long drops)
    const an = abs(normalWorldGeometry);
    const luv = select(an.y.greaterThanEqual(max(an.x, an.z)), p.xz, select(an.x.greaterThan(an.z), p.zy, p.xy)).div(KARST_LICHEN_M).add(0.37);
    // (round four: read and worked out only where it grows at all, the knob's 16 m; elsewhere zone is 0 and the stone is
    // as it was, so the branch changes no pixel. It was a read and four sines over the whole ground)
    const lIn = property('vec3'), lOut = property('vec3'), lZone = property('float'), lUv = property('vec2');
    const lDx = property('vec2'), lDy = property('vec2'), lFar = property('float');
    // (the colour as it stands here: the Fn is built later, when `color` names what follows it)
    const colorIn = color;
    const lichenGate = Fn(() => {
      lIn.assign(colorIn);
      lZone.assign(zone);
      lUv.assign(luv);
      lDx.assign(dFdx(luv));
      lDy.assign(dFdy(luv));
      lFar.assign(smoothstep(0.02, 0.08, length(dFdx(p)).max(length(dFdy(p)))));
      lOut.assign(lIn);
      If(lZone.greaterThan(0), () => {
        const lt = texture(o.rockTone, lUv).grad(lDx, lDy);
        const li = karstLichenOver(lt.z, lZone, dot(lIn, vec3(0.2126, 0.7152, 0.0722)), lFar, karstColony(p));
        // (round two: the crust mosaic first, on the knob's block tops only here, then the lichen in it)
        const lc = mix(mix(lIn, lIn.mul(vec3(0.29, 0.27, 0.24)), li.crust.mul(smoothstep(0.0, 0.05, lZone))), li.col, li.k);
        // (lab: ?karstdbg=1 where it grows, the lichen's weight and the tile's lichen as red, green and blue)
        lOut.assign(_gq.get('karstdbg') === '1' ? vec3(lZone, li.k, lt.z) : lc);
      });
      return float(0);
    })();
    color = lOut.add(lichenGate);
  }
  color = color.mul(mix(float(1), float(0.56), saturate(wet.mul(1.15)))); // wet sand and wet stone are darker
  color = mix(color, vec3(0.2, 0.195, 0.19), road);
  // (the kerb at the cape's stone's own value: a pale line along every road read as paint once the stone was his grey)
  color = mix(color, cape ? vec3(0.26, 0.25, 0.235) : vec3(0.6, 0.57, 0.5), kerb.mul(0.85));
  const normal = normalize(mix(ledge ? mix(mix(rockNormal, sand.normal, sandK), ledge.normal, ledge.k) : mix(rockNormal, sand.normal, sandK), macroNormal, road));
  // The faces' shade (round nine, r9-cliff2). The long blue-grey smears down the cape's lit faces, darkest by the
  // plants up top (Jack, review 9: they looked like a cliff fault, not a deliberate shadow), are the light alone: on a mid grey (?gdbg=grey) they are all there, in the stone's colour (?gdbg=albedo)
  // nearly none; the terminator, the sun's shadow map, the stone's normal and the water streaks each change them by
  // under 3% (?gshadow=term, ?gshadow=0, ?gdbg=flatn, ?streaks=0, from the jack-review's view -150,10,450). They have no
  // caster. The faces stand mostly square to the evening sun (incidence 0.6 to 0.8), and the half-metre survey's ribs
  // and grooves down them turn a little from it: Lambert takes a groove at 0.3 to under half its neighbours' light,
  // and what is left there is more the day's blue sky than the sun, so each groove is a soft blue-grey line. Two
  // things, both on the limestone's faces only (rock.face, off the cape's sheets and the sand):
  //  - its stone is rough, and rough stone lit from the side does not darken as fast as Lambert has it (Oren and
  //    Nayar): the sun's light on a face is mixed half with a ramp that is whole by 20 degrees of incidence, scaled so
  //    a face at 0.7 keeps its light (receivedShadowNode, below; the terminator and cast shadows stay as they were);
  //  - a side turned from the sun faces the lit rock beside it and is lit by it: his 1242 has the shaded faces at
  //    146 128 103 against the lit at 202 179 149, warmer than the lit, not bluer. So over the first 20 degrees either
  //    side of turning away it takes back a warm grey share of its colour and keeps 70% of the sky.
  // From -150,10,450 on a face: the streaks' energy across the face (column profile, 5 to 80 px) 2.6 to 1.5, the
  // darkest eighth 29 to 18 code values under the median and 6.8 to 4.1 bluer than the rest; the mean 164 to 166.
  const faceShade = cape && !FACE_FILL_OLD
    ? float(1).sub(smoothstep(0.0, FACE_FILL_TO, dot(normal, sand.uniforms.sun))).mul(rock.face).mul(float(1).sub(capeK)).mul(float(1).sub(sandK)).mul(ledge ? float(1).sub(ledge.k) : float(1))
    : null;

  const m = new THREE.MeshPhysicalNodeMaterial();
  // (KARST: the stone's albedo by day, cape-ground.ts KARST_GAIN; at most 0.9)
  m.colorNode = stoneLightAt && !KX.has('gain') ? color.mul(mix(float(1), karstGainU, stoneLightAt())).min(vec3(0.9)) : color;
  // (?rock2=1: the stone a little brighter by night, rock2.ts; nothing in the shader without it)
  if (ROCK2_ON && ROCK2_GAIN) m.colorNode = (m.colorNode as any).mul(rock2Night(stoneMaskAt())).min(vec3(0.9));
  m.normalNode = transformNormalToView(normal);
  m.roughnessNode = mix(ledge ? mix(mix(rockRough, float(sand.roughness), sandK), ledge.roughness, ledge.k) : mix(rockRough, float(sand.roughness), sandK), float(0.42), saturate(wet.mul(0.9))).mul(mix(float(1), float(0.9), road));
  m.metalness = 0;
  m.specularIntensity = 0.25;
  m.sheenNode = vec3(...SHEEN).mul(sandK).mul(sand.sheen);
  m.sheenRoughness = 0.55;
  // The island's fill is the open sky (def.ts): right for stone, scrub and the lighthouse in shade. A shaded sand
  // face among dunes sees little sky and a great deal of lit sand, so the sand takes only a share of the fill and is
  // given its neighbours' warm bounce instead.
  m.aoNode = mix(float(1), float(o.sandSkyShare ?? SAND_SKY_SHARE), sandK).mul(cape ? mix(float(1), float(cape.skyShare), capeK) : float(1))
    .mul(o.relShade ? mix(o.relShade.sky, float(1), sandK) : float(1)) // (the relief's sky: gully floors and joints see less)
    .mul(faceShade ? mix(float(1), float(FACE_SKY_KEEP), faceShade) : float(1)) // (the faces' shade: below)
    .mul(stoneLightAt && !KX.has('ao') ? mix(float(1), karstSkyU, stoneLightAt()) : float(1)); // (KARST: the stone's share of the sky)
  // (the gravel beside the dunes stands in that bounce as well: its shaded sides are warm, not slate)
  m.emissiveNode = sand.emissive.mul(sandK).mul(float(1).sub(wet)).add(sand.color.mul(vec3(...SAND_BOUNCE)).mul(sandK))
    .add(rock.color.mul(vec3(0.06, 0.03, 0.01)).mul(dusting).mul(float(1).sub(sandK)))
    .add(cape ? cape.bounce.mul(capeK).mul(stoneLightAt && !KX.has('bounce') ? mix(float(1), karstBounceU, stoneLightAt()) : float(1)) : vec3(0)) // (the cape's: its share of the sky's light given back warm, cape-ground.ts; KARST: the stone keeps karstBounceU of it)
    // (and the faces' (round five): the light the sunlit cape throws back into them, as the cape's ground has it. Under
    // the dome's blue sky alone a shaded face read mauve; his faces in shade are a warm grey)
    .add(cape ? rock.color.mul(vec3(0.1, 0.075, 0.04)).mul(capeDaylight).mul(rock.face).mul(float(1).sub(capeK)).mul(ledge ? float(1).sub(ledge.k) : float(1)) : vec3(0))
    .add(faceShade ? rock.color.mul(vec3(...FACE_FILL)).mul(capeDaylight).mul(faceShade) : vec3(0));
  // A soft terminator. The shadow map is drawn from the 2 m mesh's faces turned from the sun (lit faces are culled
  // from it), so a face turned from the sun reads its own depth back and breaks into a dotted lattice; the half-metre
  // sheet's normal can call such a face lit (at a crisp brink it did, all along every slip face). So direct light
  // comes in over the first few degrees of the sun on the mesh's own normal, the surface the map holds: nothing where
  // the mesh turns from the sun (no lattice can show), whole by eight degrees. Over a rounded brink that normal turns
  // slowly, so the shade grades across the lee instead of stopping at a line; the sheet's normal still shades the
  // ripples and the rolls inside it. (It was a switch over one to six degrees on the sheet's normal.)
  const meshIncidence = dot(normalize(normalWorldGeometry), sand.uniforms.sun);
  const incidence = dot(macroNormal, sand.uniforms.sun);
  // (off the sand, the stone and the cape keep the old switch on the sheet's normal: its 50 cm survey stood on a 2 m
  // mesh has faces the mesh cannot see)
  // (round three, B7: on the cliffs that switch drew the long blue-grey streaks down every face at a grazing sun. The
  // sheet's half-metre normal turns its ribs from the sun in thin lines while the stone is shaded on its own normal
  // (rock.ts: the mesh's on steep ground), which calls them lit, so the switch cut lines of shade down lit faces.
  // B4 read them as the mesh's cast shadows because receiveShadow off took them: it took this switch with it. On
  // steep ground the switch now reads the normal the stone is shaded with; cast shadows come from the map as before.)
  const steep = smoothstep(0.8, 0.52, macroNormal.y).mul(float(1).sub(sandK)).mul(RIB_SWITCH);
  const terminator = mix(mix(smoothstep(0.02, 0.11, incidence), smoothstep(0.0, 0.1, dot(normal, sand.uniforms.sun)), steep),
    smoothstep(0.0, 0.14, meshIncidence), sandK);
  // And sand is rough: a face turned a little from a low sun does not go dark as fast as a smooth sheet would (grains
  // facing the light still catch it), so its direct light is lifted, by a sixth across the lit backs. This is what
  // holds the lit backs at his frame's tones at 16:43, when the sun stands 25 degrees up. The lift is the same over
  // every lit back, so a back turned to the sun is brighter than one turned from it, as Lambert has it: the bodies keep
  // their modelling. (It was a third at a grazing sun falling to nothing at 37 degrees, which took most of the
  // difference between a back's swells away; the dunes read flat from the orbit.) Not in the lees: a face near the
  // terminator keeps its shade, the deep brown of his frame's lee.
  const rough = mix(float(1), float(1.17), sandK.mul(smoothstep(0.06, 0.24, incidence)));
  // (on the cape, what stands toward the sun shades the ground behind it: the canopy marched toward the light)
  const kept = cape ? mix(float(1), cape.sunKept, capeK) : float(1);
  // (and the relief's own shade on the cape: what stands up-sun of a ledge's foot, a wall's or a crag's, at 0.5 m)
  const relSun = o.relShade ? mix(o.relShade.sun, float(1), sandK) : float(1);
  // (and the faces' stone is rough, the faces' shade above: the grooves on a sunlit face keep more of the sun. Nothing
  // where the sun is shadowed or turned away: a cast shadow and the terminator stay as they were)
  const ndl = dot(normal, sand.uniforms.sun);
  const faceFlat = faceShade !== null && FACE_FLAT > 0
    ? mix(float(1), ndl.mul(1 - FACE_FLAT).add(smoothstep(0.0, FACE_FLAT_TO, ndl).mul(FACE_FLAT)).div(ndl.max(0.02)).div(1 - FACE_FLAT + FACE_FLAT / 0.7), rock.face.mul(float(1).sub(capeK)).mul(float(1).sub(sandK)))
    : float(1);
  // (KARST, round two: the stone's direct light at his low sun's colour, cape-ground.ts KARST_SUN)
  const sunTint: any = stoneLightAt && !KX.has('tint') ? mix(vec3(1), vec3(karstSunU), stoneLightAt()) : float(1);
  m.receivedShadowNode = Fn(([shadow]: any[]) => shadow.mul(terminator).mul(rough).mul(kept).mul(relSun).mul(faceFlat).mul(sunTint));
  // (lab, r9-cliff: ?gshadow=0 the map's shadow left out, ?gshadow=term the terminator alone left out, ?gdbg=grey the
  // ground's light on a mid grey; ?gdbg=flatn the ground lit on the mesh's own normal)
  if (_gq.get('gshadow') === '0') m.receivedShadowNode = Fn(() => terminator.mul(rough).mul(kept).mul(relSun));
  if (_gq.get('gshadow') === 'term') m.receivedShadowNode = Fn(([shadow]: any[]) => shadow.mul(rough).mul(kept).mul(relSun));
  // (lab, KARST round two: ?karstdbg=sun, the bare stone's share in red and its direct light alone in green, for
  // reading lit and shaded stone apart in a frame)
  if (_gq.get('karstdbg') === 'sun') {
    // (the green kept low so the tone map does not swallow the red where the sun is strong)
    m.colorNode = vec3(0, 0.1, 0);
    m.emissiveNode = vec3(stoneMaskAt().mul(0.6), 0, 0);
    m.aoNode = float(0);
    m.specularIntensity = 0;
    m.sheenNode = vec3(0);
  }
  // (lab: ?karstdbg=day, the stone's day weight in red and the cape's day in green, unlit)
  if (_gq.get('karstdbg') === 'day' && stoneLightAt) {
    m.colorNode = vec3(0);
    m.emissiveNode = vec3(stoneLightAt().mul(0.6), karstDay().mul(0.6), 0);
    m.aoNode = float(0);
    m.specularIntensity = 0;
    m.sheenNode = vec3(0);
  }
  const GSET = new Set((GDBG ?? '').split(','));
  if (GSET.has('grey')) m.colorNode = vec3(0.3);
  if (GSET.has('flatn')) m.normalNode = transformNormalToView(normalize(normalWorldGeometry));
  if (GSET.has('facetn')) m.normalNode = transformNormalToView(facet.mul(facet.y.sign()));
  if (GDBG && !GSET.has('grey') && !GSET.has('flatn') && !GSET.has('facetn')) {
    const v: any = GDBG === 'albedo' ? color : GDBG === 'capek' ? vec3(capeK) : GDBG === 'ao' ? vec3(m.aoNode as any)
      : GDBG === 'rock' ? rock.color : GDBG === 'cape' ? (cape ? cape.color : vec3(1, 0, 1)) : GDBG === 'term' ? vec3(terminator)
      : GDBG === 'kept' ? vec3(kept) : GDBG === 'up' ? vec3(upright) : GDBG === 'nyf' ? vec3(abs(facet.y)) : GDBG === 'dup' ? vec3(drawnUp) : GDBG === 'dupk' ? vec3(o.drawnUp ? o.drawnUp.k : float(0)) : GDBG === 'ny' ? vec3(normalWorldGeometry.y)
      : GDBG === 'nys' ? vec3(normalWorld.y) : GDBG === 'macro' ? vec3(macroNormal.y) : GDBG === 'emis' ? (m.emissiveNode as any)
      : GDBG === 'sandk' ? vec3(sandK) : GDBG === 'wet' ? vec3(wet) : GDBG === 'kerb' ? vec3(kerb) : GDBG === 'road' ? vec3(road)
      : GDBG === 'dusting' ? vec3(dusting) : GDBG === 'mixc' ? rockColor : GDBG === 'face' ? vec3(rock.face) : GDBG === 'ndl' ? vec3(saturate(dot(normal, sand.uniforms.sun)), saturate(dot(normal, sand.uniforms.sun).negate()), 0)
      : GDBG === 'fshade' ? vec3(faceShade ?? float(0)) : vec3(1, 0, 1);
    m.outputNode = vec4(v, 1);
  }
  // (what the material fills in after it is made: the reveal waits for it, def.ts)
  return Object.assign(m, { sandUniforms: sand.uniforms, ready: rippleDir ? rippleDir.ready : Promise.resolve() });
}
