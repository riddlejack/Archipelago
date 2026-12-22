// The Holy Cities island's materials: Tivoli travertine, the dome's lead, the square's setts, the roofs' tiles, and
// the evening's light on them. TSL node materials (three r186), one per MaterialId (types.ts).
//
// Nothing here is a photograph. Each stone is a few octaves of noise in world metres, coloured from Jack's frames
// (round two, October 8: resampled for the palm hour and checked beside them at 1:1; each box is x, y, w, h in
// pixels of the published rendition, a mean in linear light, as shown):
//   the travertine  DSC_6834 (-001, 2200 px; the façade at 09:12, overcast; cleaned in 1999): the giant order's shafts
//                   695,300,50,300 and 700,250,60,200, 193,189,186 and 192,190,187, a clean cream-grey; the walls
//                   set back between them 1027,260,16,330, 135,118,104, a warm tan; the pilasters 1458,300,30,300,
//                   172,162,152; the steps 300,1110,600,40, 184,183,181. Grey only low on the columns and under what
//                   projects: the soot of night one's look is gone
//   the setts       DSC_7159 (-20250414-004, 3200 px; the square from the dome, 12:12 the next day, also overcast): the
//                   retta 1150,1200,100,50 and 1000,1320,80,50, 157,161,164 and 150,152,152; the oval 920,1130,80,50,
//                   128,130,131. A mid grey, a little cool. Against the colonnade's shafts in the same frame
//                   (752,960,10,100, 182,180,180) they are 0.6 of them in linear light, which at the façade's exposure
//                   would put them near 125; shown on their own they are near 150. Set between the two: about 138 at
//                   that camera, 0.78 of the island's shafts there
//   the lead        DSC_7159's cupolas 790,1960,110,90 and 2360,1990,110,80, 147,148,151 and 136,136,138; the nave's
//                   roof 900,1830,300,40, 139,133,135
//   the tiles       DSC_7159's basilica roofs 1220,1900,290,180, 146,131,106 (old tiles under lichen); the cotto of
//                   the terrace over the façade 2600,1900,250,150, 168,151,144
//   the granite     DSC_7159's obelisk 1592,900,18,280, 132,123,116
// Estimated, all of it: how the weather lies is drawn, not surveyed.
//
// THE EVENING. The island's default hour is after sunset, when the basilica is lit as it is every night: floods on
// the roof wash the drum and the dome from below, floods on the sagrato wash the façade, the colonnade's aisles are
// lit from inside, the four standards round the obelisk light the paving, and the windows are lit from within. The
// engine has one shadowed light (the key: here the afterglow). The floods are not lights in the scene: each is a
// ring or a line evaluated in the material (the nearest point of the ring to the surface, the angle the surface
// turns to it, a soft falloff), added as light the stone gives back. They throw no shadows: a cornice lit from
// below shades nothing above it. Where they stand and how bright they are is drawn from how the place looks at
// night, not from a lighting plan.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, NearestFilter, RGBAFormat, RepeatWrapping, UnsignedByteType, type Material, type Node } from 'three/webgpu';
import {
  abs,
  Fn,
  If,
  atan,
  attribute,
  clamp,
  color,
  dot,
  exp,
  float,
  floor,
  fract,
  fwidth,
  hash,
  length,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalWorld,
  normalize,
  normalViewGeometry,
  normalWorldGeometry,
  positionGeometry,
  positionWorld,
  pow,
  select,
  sin,
  smoothstep,
  sqrt,
  step,
  texture,
  uv,
  vec2,
  vec3,
  vec4,
  cameraViewMatrix,
} from 'three/tsl';
import { SETB } from './basilica-kit';
import { BAY, C as ARM_C, LEVELS, R as ROW, U_E4 } from './colonnade-plan';
import { DRUM } from './dome-plates';
import { AXIS_BEARING, AXIS_S, DOME_ALONG, FLOOR_Y, SLAB, bearing } from './frame';
import { ATTIC as FACADE_ATTIC, END as FACADE_END, F as FACADE_F, FWD as FACADE_FWD, GATE as FACADE_GATE, HALF as FACADE_HALF, MID as FACADE_MID, OUT as FACADE_OUT, PASSAGE as FACADE_PASSAGE, STEP as FACADE_STEP } from './facade';
import { TONE_AT } from './loggia';
import { LEVELS as ORDER_LEVELS } from './basilica-order';
import { STONE_TILE, stoneFine, stoneRatio, tileUv } from './stone-tile';
import { LIGHT as FACE_LIGHT, facadeLightTexture } from './facade-light';
import { matMul, matRotY, matTranslate, type Mat4 } from './geom';
import { DISH, OVAL_HALF, OVAL_RIM_Y, RAMP, RETTA_BLEND, RETTA_KNOTS, STEPS_FOOT_Y } from './levels';
import { COARSE, FINE, GROUND, PLASTER_CELLS } from './occlusion';
import { OVAL } from './published';
import type { MaterialId } from './types';
import { FRONT, gustsHere, windClicks, windTime } from './wind';
import { STANCES } from './figures';

export type Hour = 'palm' | 'evening' | 'morning' | 'noon';

/** Site coordinates in the engine's world for this island's slab (def.ts siteToWorld): x = -south, z = along less the slab's middle. */
const WORLD_Z0 = -(SLAB.a0 + SLAB.a1) / 2;
const w = (along: number, south: number, y: number) => vec3(-south, y, along + WORLD_Z0);
/** The basilica's own frame (basilica-kit.ts SETB: x out of the façade toward the square, y over the floor, z south) in
 *  the world, as def.ts sets the model into it: the basilica is turned a little off the square's axis (its façade's
 *  middle stands about 2 m south of the obelisk's axis), so anything laid on the façade is placed in this frame. */
export const FACADE_TO_WORLD: Mat4 = (() => {
  const [ax, az] = bearing(AXIS_BEARING);
  return matMul(matTranslate((SLAB.s0 + SLAB.s1) / 2, 0, WORLD_Z0), matRotY(Math.atan2(-ax, az)), SETB);
})();
const onFacade = (x: number, y: number, z: number, dir = false): [number, number, number] => {
  const m = FACADE_TO_WORLD, t = dir ? 0 : 1;
  return [m[0] * x + m[4] * y + m[8] * z + m[12] * t, m[1] * x + m[5] * y + m[9] * z + m[13] * t, m[2] * x + m[6] * y + m[10] * z + m[14] * t];
};

type V3 = Node<'vec3'>;
type F = Node<'float'>;

/** Light from a horizontal ring (centre c, radius r) on a surface at p with normal n: the nearest point of the ring. */
function ring(p: V3, n: V3, c: V3, r: number, reach: number): F {
  const d = vec2(p.x.sub(c.x), p.z.sub(c.z));
  const rho = max(length(d), 0.001);
  const out = d.div(rho);
  const toLight = vec3(out.x.mul(float(r).sub(rho)), c.y.sub(p.y), out.y.mul(float(r).sub(rho)));
  const dist = max(length(toLight), 0.001);
  const facing = max(dot(n, toLight.div(dist)), 0);
  return facing.div(dist.div(reach).mul(dist.div(reach)).add(1));
}
/** Light from a level line from a to b (same height) on a surface at p with normal n: the nearest point of it. */
function line(p: V3, n: V3, a: V3, b: V3, reach: number): F {
  const ab = b.sub(a);
  const t = clamp(dot(p.sub(a), ab).div(dot(ab, ab)), 0, 1);
  const toLight = a.add(ab.mul(t)).sub(p);
  const dist = max(length(toLight), 0.001);
  const facing = max(dot(n, toLight.div(dist)), 0);
  return facing.div(dist.div(reach).mul(dist.div(reach)).add(1));
}
/** Light from a lamp at q. */
function lamp(p: V3, n: V3, q: V3, reach: number): F {
  const toLight = q.sub(p);
  const dist = max(length(toLight), 0.001);
  const facing = max(dot(n, toLight.div(dist)), 0);
  return facing.div(dist.div(reach).mul(dist.div(reach)).add(1));
}

/** The lamps of each hemicycle's middle aisle, as one ring: metres behind the first row's circle, height (under the
 *  vault, over the stylobate, which stands 0.48 m over the oval's rim), reach, gain. Drawn, not from a lighting plan. */
export const AISLE = { behind: 8.4, y: OVAL_RIM_Y + 0.48 + 9.2, reach: 9, gain: 1.5 } as const;

/** The four lamp standards round the obelisk and the lamps at the square's mouth (OpenStreetMap, data/plan.json), site coordinates. */
const LAMPS: [number, number][] = [
  [17, -17], [-17, 17], [16, 17], [-17, -17],
  [106, 42], [127, 38], [148, 35], [147, -35], [126, -38], [105, -41],
];

/** The evening's floods on a surface: warm light, as a colour to multiply the stone by. */
function floods(): V3 {
  const p = positionWorld;
  const n = normalize(normalWorld);
  const warm = vec3(1.0, 0.78, 0.52);
  const white = vec3(1.0, 0.9, 0.74);
  // the roof's floods round the drum, the lantern's own ring, the sagrato's line under the façade
  // (a near ring on the roof for the drum, a far one for the dome's fields, which no near light meets squarely)
  // (they are aimed: nothing of them falls below the roofs)
  const aloft = smoothstep(FLOOR_Y + 30, FLOOR_Y + 46, p.y);
  const dome = ring(p, n, w(DOME_ALONG, 0, FLOOR_Y + 46), 78, 70).mul(1.0).add(ring(p, n, w(DOME_ALONG, 0, FLOOR_Y + 55), 170, 190).mul(1.15)).mul(aloft);
  const lantern = ring(p, n, w(DOME_ALONG, 0, FLOOR_Y + 107.2), 6.6, 6).mul(1.1);
  const facade = line(p, n, w(-168, -58, STEPS_FOOT_Y + 1.5), w(-168, 58, STEPS_FOOT_Y + 1.5), 34).mul(1.5).mul(smoothstep(STEPS_FOOT_Y + 2.5, STEPS_FOOT_Y + 7, p.y));
  // the body's walls take a low wash from the ground beside them, so the church does not stand black under its dome
  const body = ring(p, n, w(DOME_ALONG, 0, -6), 135, 90).mul(0.42).mul(smoothstep(5, 20, p.y)).mul(float(1).sub(aloft));
  // each hemicycle's middle aisle, on the half of its circle that the arm stands on
  const aisle = (side: number): F => {
    const c = w(0, side * OVAL.centre, AISLE.y);
    const away = max(p.x.sub(c.x).mul(-side), 0).div(max(length(vec2(p.x.sub(c.x), p.z.sub(c.z))), 0.001));
    return ring(p, n, c, OVAL.radius + AISLE.behind, AISLE.reach).mul(smoothstep(0.28, 0.5, away)).mul(AISLE.gain);
  };
  let lamps: F = float(0);
  for (const [a, s] of LAMPS) if (a < SLAB.a1 - 4) lamps = lamps.add(lamp(p, n, w(a, s, 7.5), 13));
  return white.mul(dome.add(lantern)).add(warm.mul(facade.add(body).add(aisle(-1)).add(aisle(1)).add(lamps.mul(0.9))));
}

/** Broad tone, 1 +- amount, on a world-space scale in metres. */
const mottle = (scale: number, amount: number) => mx_fractal_noise_float(positionWorld.div(scale), 3, 2, 0.5).mul(amount).add(1);
/** Runs of weather down a surface: 0 to 1, long down the height, narrow across. */
const runs = (across: number, down: number) =>
  smoothstep(-0.15, 0.6, mx_noise_float(vec3(positionWorld.x.div(across), positionWorld.y.div(down), positionWorld.z.div(across))));

// --- the value range under the overcast (round two, October 8) ------------------------------------------------------------
// Under the palm hour's deck the sky is most of the light, so the stone is modelled by what it can see of the sky: the
// colonnade's aisles under their roof between four rows, the drum's walls between its buttresses, the streets and
// courts between the neighbours, the foot of everything standing on the paving and the paving round it. Each is a
// share of the sky (1 open) and goes to the material's ambient occlusion: the key's own shadows are the engine's.

/** The paving's level at a world point (levels.ts groundY, the same figures, for the shader). */
const MID_A = (SLAB.a0 + SLAB.a1) / 2;
const CLOSE = (Math.sqrt(3) / 2) * OVAL.radius;
const D1 = DISH.rim / (DISH.k * OVAL_HALF.across);
function groundAt(p: V3): F {
  const along = p.z.add(MID_A), south = p.x.negate();
  const d = max(length(vec2(along, south)), 0.001);
  const a = abs(along).div(d), s = abs(south).div(d);
  const R0 = OVAL.radius, C0 = OVAL.centre;
  const e = select(
    s.mul(CLOSE).lessThan(a.mul(2 * C0)),
    a.mul(-CLOSE).add(sqrt(max(float(4 * R0 * R0).sub(s.mul(s).mul(CLOSE * CLOSE)), 0))),
    s.mul(C0).add(sqrt(max(float(R0 * R0).sub(a.mul(a).mul(C0 * C0)), 0))),
  );
  const q = d.div(e);
  const x = d.mul(float(1).add(float(OVAL_HALF.across).div(e).sub(1).mul(q.mul(q))));
  const t = max(x.sub(D1), 0), l = OVAL_HALF.across - D1;
  const dish = select(x.lessThanEqual(D1), x.mul(x).mul(DISH.k), t.sub(t.mul(t).div(2 * l)).mul(2 * DISH.k * D1).add(DISH.k * D1 * D1));
  // west of the oval: the surveyed straight square and its easing into the rim, and the ramps (levels.ts)
  const w = clamp(along, RAMP.west, -OVAL_HALF.along), K = RETTA_KNOTS;
  const seg = (i: number): F => float(K[i][1]).add(w.sub(K[i][0]).mul((K[i + 1][1] - K[i][1]) / (K[i + 1][0] - K[i][0])));
  const tb = clamp(w.sub(RETTA_BLEND.from).div(-OVAL_HALF.along - RETTA_BLEND.from), 0, 1);
  const retta = select(w.lessThan(K[1][0]), seg(0), select(w.lessThan(K[2][0]), seg(1), seg(2))).sub(tb.mul(tb).mul(float(3).sub(tb.mul(2))).mul(RETTA_BLEND.drop));
  const ramp = float(RAMP.y).add(float(RAMP.at).sub(w).mul(RAMP.slope));
  const out = select(along.greaterThanEqual(-OVAL_HALF.along), float(DISH.rim), select(w.lessThan(RAMP.at), ramp, retta));
  return select(d.lessThan(e), dish, out);
}

/** The ground's rasters (occlusion.ts GROUND, PLASTER_CELLS), as textures over the same bytes, refreshed once baked. */
let rasters: { coarse: DataTexture; fine: DataTexture; plaster: DataTexture } | null = null;
function groundRasters(): { coarse: DataTexture; fine: DataTexture; plaster: DataTexture } {
  if (rasters) return rasters;
  const make = (data: Uint8Array, w: number, h: number, nearest = false) => {
    const t = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
    t.magFilter = nearest ? NearestFilter : LinearFilter;
    t.minFilter = nearest ? NearestFilter : LinearFilter;
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  };
  const r = { coarse: make(GROUND.coarse, COARSE.nx, COARSE.nz), fine: make(GROUND.fine, FINE.nx, FINE.nz), plaster: make(PLASTER_CELLS, COARSE.nx, COARSE.nz, true) };
  GROUND.baked.push(() => {
    r.coarse.needsUpdate = true;
    r.fine.needsUpdate = true;
    r.plaster.needsUpdate = true;
  });
  return (rasters = r);
}
const coarseAt = (x: F, z: F) => texture(groundRasters().coarse, vec2(x.sub(COARSE.x0).div(COARSE.nx * COARSE.cell), z.sub(COARSE.z0).div(COARSE.nz * COARSE.cell)));
const fineAt = (x: F, z: F) => texture(groundRasters().fine, vec2(x.sub(FINE.x0).div(FINE.nx * FINE.cell), z.sub(FINE.z0).div(FINE.nz * FINE.cell)));

/** The paving's share of the sky: what stands round it (the coarse raster) and the small things at its feet (the fine). */
const pavingOpen = (): F => coarseAt(positionWorld.x, positionWorld.z).r.mul(fineAt(positionWorld.x, positionWorld.z).r);

/** An upright face standing on the paving: the street or court it looks onto (the coarse raster's second channel, read
 *  a little in front of it), opening up with the height over the paving, and the darkening at its foot where it meets
 *  the stone. 1 for what faces up. */
function standingOpen(p: V3, n: V3): F {
  const upright = float(1).sub(abs(n.y));
  const h = p.y.sub(groundAt(p));
  const street = mix(coarseAt(p.x.add(n.x.mul(1.3)), p.z.add(n.z.mul(1.3))).g, float(1), smoothstep(0, 24, h));
  const foot = mix(float(0.58), float(1), smoothstep(0.02, 1.2, h));
  return mix(float(1), street.mul(foot), upright);
}

/** The colonnade's inside: how much of the sky a point under its roof sees through the four rows, from its depth
 *  between the first row and the fourth (colonnade-plan.ts R), its height under the soffit and its facing. A long
 *  gallery open at both sides (the section's view factors), each row passed letting through about 0.62 of what
 *  reaches it (Villani's intercolumniations: 12 3/4 palmi clear in 19 1/4), and the floor and the shafts giving
 *  back a little. 1 outside it. ESTIMATED: the rows' share and the bounce. */
function colonnadeOpen(p: V3, n: V3): F {
  const along = p.z.add(MID_A), south = p.x.negate();
  const soffit = OVAL_RIM_Y + LEVELS.soffit, tall = LEVELS.soffit - LEVELS.stylobate;
  const end = Math.cos(U_E4 * BAY);
  const under = float(1).sub(smoothstep(soffit + 0.3, soffit + 0.9, p.y));
  const h = clamp(float(soffit).sub(p.y), 0.2, tall);
  let open: F = float(1);
  for (const sg of [1, -1]) {
    const rs = south.mul(sg).sub(ARM_C);
    const rho = max(length(vec2(along, rs)), 0.01);
    const arm = smoothstep(end - 0.03, end + 0.03, rs.div(rho));
    const band = smoothstep(ROW[0] - 1.3, ROW[0] - 0.5, rho).mul(float(1).sub(smoothstep(ROW[3] + 0.5, ROW[3] + 1.3, rho)));
    const d1 = max(rho.sub(ROW[0]), 0.3), d2 = max(float(ROW[3]).sub(rho), 0.3);
    const l1 = length(vec2(h, d1)), l2 = length(vec2(h, d2));
    const t1 = pow(float(0.62), clamp(rho.sub(ROW[0] - 1.5).div(4.9), 0, 3));
    const t2 = pow(float(0.62), clamp(float(ROW[3] + 1.5).sub(rho).div(4.9), 0, 3));
    // a level surface sees both openings above their sills up to the soffit's edge; an upright one the opening it faces
    const up = float(1).sub(d1.div(l1)).mul(t1).add(float(1).sub(d2.div(l2)).mul(t2)).mul(0.5);
    const s1 = h.div(l1).mul(t1), s2 = h.div(l2).mul(t2);
    const nr = n.z.mul(along).sub(n.x.mul(sg).mul(rs)).div(rho);
    const side = max(nr.negate(), 0).mul(s1).add(max(nr, 0).mul(s2)).add(float(1).sub(abs(nr)).mul(s1.add(s2)).mul(0.5));
    const facing = mix(side, up, abs(n.y));
    const o = facing.add(float(1).sub(facing).mul(0.08));
    open = open.mul(mix(float(1), o, arm.mul(band).mul(under)));
  }
  return open;
}

/** The drum between its sixteen buttresses (DRUM.outside: the wall at 24.9 m, the paired columns' fronts at about
 *  29.1 m, from the order's base to its top): the wall and the buttresses' flanks see the sky between the buttresses
 *  either side (a fin's view factor in plan), the fronts see it all. The ribs and buttresses stand 11.25 degrees off
 *  the axis (dome.ts). ESTIMATED: the buttress taken as 1.9 m either side of its axis. */
function drumOpen(p: V3, n: V3): F {
  const O = DRUM.outside;
  const front = O.column[1] + 0.7, deep = front - O.face, half = 1.9;
  const dx = p.x, dz = p.z.sub(DOME_ALONG - MID_A);
  const rho = max(length(vec2(dx, dz)), 0.01);
  const u = atan(dx, dz).div(Math.PI / 8).sub(0.5);
  const s = abs(u.sub(floor(u.add(0.5)))).mul(Math.PI / 8).mul(rho);
  const sA = max(s.sub(half), 0.05), sB = max(rho.mul(Math.PI / 8).sub(s).sub(half), 0.05);
  const wall = sA.div(length(vec2(sA, deep))).add(sB.div(length(vec2(sB, deep)))).mul(0.5);
  const depth = clamp(float(front).sub(rho).div(deep), 0, 1);
  const o = mix(float(1), wall.add(float(1).sub(wall).mul(0.1)), depth.mul(float(1).sub(abs(n.y))));
  const gate = smoothstep(O.face - 1.2, O.face - 0.6, rho).mul(float(1).sub(smoothstep(O.projection, O.projection + 0.6, rho)))
    .mul(smoothstep(FLOOR_Y + O.base - 0.6, FLOOR_Y + O.base, positionWorld.y)).mul(float(1).sub(smoothstep(FLOOR_Y + O.top, FLOOR_Y + O.top + 0.6, positionWorld.y)));
  return mix(float(1), o, gate);
}

interface Stone {
  material: MeshStandardNodeMaterial;
  colour: V3;
}
const stone = (material: MeshStandardNodeMaterial, colour: V3): Stone => {
  material.colorNode = colour;
  return { material, colour };
};

/** A click's gust on the stones: the dust its front lifts, a pale ring that spreads from the click at the front's
 *  speed and fades with it (wind.ts). 0 to about 1. Drawn: a way to see the gust leave, not a thing surveyed. */
function gustDust(): F {
  const here = vec2(positionWorld.x, positionWorld.z);
  let dust: F = float(0);
  for (const c of windClicks) {
    const age = max(windTime.sub(c.z), 0);
    const off = length(here.sub(vec2(c.x, c.y))).sub(age.mul(FRONT.speed));
    const wide = age.mul(1.4).add(1.6);
    const band = exp(off.div(wide).mul(off.div(wide)).negate());
    dust = dust.add(band.mul(exp(age.div(-FRONT.life * 0.6))).mul(c.w));
  }
  return dust;
}

/** The frieze's inscription (round three, b3; DSC_6834 shows "PONT·MAX·AN·MD" and "CXII·PONT·VII" over the north bays):
 *  "IN HONOREM PRINCIPIS APOST PAVLVS V BVRGHESIVS ROMANVS PONT MAX AN MDCXII PONT VII", Roman capitals in a band
 *  1.3 m high centred on the façade between 41 m either side (where his frame's camera puts the first "PONT" at 12 m
 *  north and the last "VII" at 41 m, a third of the text, as a centred line would), laid in the façade's own frame.
 *
 *  CARVED (round six, October 10; his review 3 found the letters looked see-through, not cut into the stone). Until
 *  then the letters were a grey print, the stone's colour times 0.38, the same under any light, the courses and the
 *  weather showing through them. Now each stroke is V-cut, as stone cutters cut Roman capitals: two facets falling
 *  from the letter's edge to a line down its middle, each tilted CUT.tilt off the face. The sheet carries, from the
 *  letters' coverage, the distance in from their edge (a distance transform, once at mount): its slope along the line
 *  and down the band turns the face's normal into the facets' (the material's normal: the sky and the sun light them,
 *  so under the palm hour's deck the upper facets, turned down, go dark and the lower ones take the sky; at night the
 *  sagrato's floods light them from below), and how far down the groove a point lies (0 at the lip, 1 at the bottom,
 *  the stroke's own half-width the measure) gives the soot that lies in it and the sky it shuts out. Outside the
 *  letters nothing changes. Far off the sheet's mips average the two facets of a stroke to the face's own normal, so
 *  the relief fades into the letters' mean tone instead of crawling. DSC_6834 is the reference for tone and edge: at
 *  his frame's camera the cut letters read near black (about 33,29,26 against the frieze's 157,145,134) with a crisp
 *  edge, which a clean V in this stone would not give: the groove holds the dirt (CUT). `?carve=old` the print. */
// (the stone, November 24; STONE-BRIEF.md step 5) In DSC_6834 the capitals stand about 0.6 of the frieze's height (75
// of about 120 px at "MAX"), where they stood 0.43 (0.83 m of the frieze's 1.9): the band is now 1.6 m, centred on the
// frieze, and the letters fill it as his do (caps about 1.1 m); the line's length is unchanged. (Version 5, November 29:
// 1.4 m higher with the raised order: his letters stand from 31.05 to 32.15 m, on a frieze from 30.5 to 32.6.)
// (Version 5: each piece laid where his frame has it, metres north of the axis, so no letter straddles a break of the
// entablature (facade.ts BREAK): from the second PONT to VII read off DSC_6834 (the P of the first 0.27 m north, clear of the
// model's step); the pieces south of it are not in his frame, set between the breaks at the same size: ESTIMATED.)
const INSCRIPTION = {
  pieces: [
    ['IN', -40.2, -38.4], ['HONOREM', -37.2, -28.9], ['PRINCIPIS·APOST', -27.75, -15.05], ['PAVLVS·V·BVRGHESIVS·ROMANVS', -14.25, 13.95],
    ['PONT', 14.75, 18.66], ['·', 18.78, 18.78], ['MAX', 18.91, 22.53], ['·', 22.68, 22.68], ['AN', 22.83, 25.04], ['·', 25.26, 25.26], ['MD', 25.49, 28.1],
    ['C', 28.65, 29.75], ['XII', 30.17, 32.51], ['·', 32.84, 32.84], ['PONT', 33.12, 37.45], ['VII', 38.05, 40.5],
  ] as readonly (readonly [string, number, number])[],
  half: 41, y0: FLOOR_Y + 30.93, y1: FLOOR_Y + 32.53,
} as const;
/** The cut: the facets' tilt off the face (a tangent: 1.15 is 49 degrees, a V of 82), the colour's multiplier at the
 *  groove's lip and at its bottom (the dirt the groove holds), and the sky it leaves there (the material's ambient
 *  occlusion: a V of that angle sees about 0.65 of the sky at its bottom). ESTIMATED; the tones set against DSC_6834
 *  at the descent's last frame. */
// (the stone, November 24: "cut deep and dark along its whole length". In linear light his letters are about 3% of the
// frieze round them (33 against 157 as photographed); at 0.36 to 0.14 of the stone, under the sky's share left at 0.92
// to 0.62, ours read a mid grey at the film's close framing. Now near black: the groove's dirt and its depth.)
const CUT = { tilt: 1.15, lip: 0.13, deep: 0.05, openLip: 0.72, openDeep: 0.32 } as const;
const CARVE_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('carve') === 'old';
/** the letters' weight on the sheet: 400, his pick (October 12), nearer his frieze's thin
 *  strokes (about an eighth of the letter's height); 600 from round three to then, `?carveweight=600` to set it beside */
const CARVE_WEIGHT = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('carveweight')) === '600' ? 600 : 400;
const SHEET = { w: 8192, h: 160 } as const;
let inscriptionTex: DataTexture | null = null;
function inscriptionSheet(): DataTexture {
  if (inscriptionTex) return inscriptionTex;
  const W = SHEET.w, H = SHEET.h, cv = new OffscreenCanvas(W, H), g = cv.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff';
  g.font = `${CARVE_WEIGHT} 160px "Times New Roman", Times, serif`;
  g.textBaseline = 'alphabetic';
  const gap = 25, at = (north: number) => ((north + INSCRIPTION.half) / (INSCRIPTION.half * 2)) * W;
  const dot = (x: number, y: number, r: number, k: number) => { g.beginPath(); g.ellipse(x, y, r * k, r, 0, 0, Math.PI * 2); g.fill(); };
  for (const [text, n0, n1] of INSCRIPTION.pieces) {
    if (text === '·') { dot(at(n0), 95, 7, 1); continue; }
    const words = text.split('·'), widths = words.map((w) => g.measureText(w).width), total = widths.reduce((p, q) => p + q, 0) + gap * 2 * (words.length - 1);
    g.save();
    g.translate(at(n0), 0);
    g.scale((at(n1) - at(n0)) / total, 1);
    let x = 0;
    words.forEach((w, k) => {
      g.fillText(w, x, 148);
      x += widths[k] + gap * 2;
      if (k < words.length - 1) dot(x - gap, 95, 8, 1);
    });
    g.restore();
  }
  const px = g.getImageData(0, 0, W, H).data, data = new Uint8Array(W * H * 4);
  if (CARVE_OLD) for (let k = 0; k < W * H; k++) data[k * 4] = data[k * 4 + 1] = data[k * 4 + 2] = data[k * 4 + 3] = px[k * 4];
  else carve(px, W, H, data);
  const t = new DataTexture(data, W, H, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return (inscriptionTex = t);
}
/** The cut's fields from the letters' coverage `px` (the canvas's red, 0 to 255) into `out`: R the coverage; G and B
 *  the facet's fall along the line (u) and down the band (v), 128 level and 127 a unit (the direction in from the
 *  nearest point of the letter's edge; 128 outside the letters); A how far down the groove (the distance in from the
 *  edge over the stroke's half-width there, 0 at the lip, 255 at the bottom). In metres of the façade: a texel is
 *  1.0 cm along the line and 0.81 cm down it. Each texel at the edge (part covered, or covered beside one that is not)
 *  places the edge inside itself from its coverage and the coverage's gradient (the glyph's own anti-aliasing), and
 *  every texel inside takes the nearest of those points, passed from texel to texel (dead reckoning, two sweeps);
 *  the facet's direction is that edge point's normal, so it turns smoothly round a bowl instead of stepping with the
 *  texels, and flips at the stroke's middle, which is the line where the facets meet. About 60 ms at mount (the dev
 *  server, headless, beside other threads; the island's whole build there is about 3.5 s). */
function carve(px: Uint8ClampedArray, W: number, H: number, out: Uint8Array): void {
  const hx = (INSCRIPTION.half * 2) / W, hy = (INSCRIPTION.y1 - INSCRIPTION.y0) / H, N = W * H;
  const cov = (x: number, y: number) => px[(Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4] / 255;
  // the edge points: where each edge texel puts the edge (metres), and the edge's normal there (pointing in)
  const ex = new Float32Array(N), ey = new Float32Array(N), enx = new Float32Array(N), eny = new Float32Array(N);
  const near = new Int32Array(N).fill(-1), dist = new Float32Array(N).fill(1e9);
  // only the rows that hold letters, and a texel either side
  let y0 = H, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4] > 0) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); break; }
  if (y1 < 0) return;
  y0 = Math.max(0, y0 - 1); y1 = Math.min(H - 1, y1 + 1);
  for (let y = y0; y <= y1; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x, c = px[k * 4] / 255;
      if (c === 0) continue;
      const edge = c < 1 || cov(x - 1, y) < 0.5 || cov(x + 1, y) < 0.5 || cov(x, y - 1) < 0.5 || cov(x, y + 1) < 0.5;
      if (!edge) continue;
      // the coverage's gradient (Sobel, per metre), pointing in
      const gx = (cov(x + 1, y - 1) + 2 * cov(x + 1, y) + cov(x + 1, y + 1) - cov(x - 1, y - 1) - 2 * cov(x - 1, y) - cov(x - 1, y + 1)) / hx;
      const gy = (cov(x - 1, y + 1) + 2 * cov(x, y + 1) + cov(x + 1, y + 1) - cov(x - 1, y - 1) - 2 * cov(x, y - 1) - cov(x + 1, y - 1)) / hy;
      const gl = Math.sqrt(gx * gx + gy * gy);
      if (gl < 1e-6) continue;
      const nx = gx / gl, ny = gy / gl, across = Math.abs(nx) * hx + Math.abs(ny) * hy;
      ex[k] = (x + 0.5) * hx - nx * (c - 0.5) * across;
      ey[k] = (y + 0.5) * hy - ny * (c - 0.5) * across;
      enx[k] = nx; eny[k] = ny;
      near[k] = k;
      const dx = (x + 0.5) * hx - ex[k], dy = (y + 0.5) * hy - ey[k];
      dist[k] = dx * dx + dy * dy;
    }
  }
  // pass the nearest edge point on through the letters, forward and back (squared distances)
  const take = (k: number, x: number, y: number, j: number) => {
    const e = near[j];
    if (e < 0) return;
    const dx = (x + 0.5) * hx - ex[e], dy = (y + 0.5) * hy - ey[e], d = dx * dx + dy * dy;
    if (d < dist[k]) { dist[k] = d; near[k] = e; }
  };
  for (let y = y0; y <= y1; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    if (px[k * 4] < 128) continue;
    if (x > 0) take(k, x, y, k - 1);
    if (y > 0) { take(k, x, y, k - W); if (x > 0) take(k, x, y, k - W - 1); if (x < W - 1) take(k, x, y, k - W + 1); }
  }
  for (let y = y1; y >= y0; y--) for (let x = W - 1; x >= 0; x--) {
    const k = y * W + x;
    if (px[k * 4] < 128) continue;
    if (x < W - 1) take(k, x, y, k + 1);
    if (y < H - 1) { take(k, x, y, k + W); if (x < W - 1) take(k, x, y, k + W + 1); if (x > 0) take(k, x, y, k + W - 1); }
  }
  // the distance in (0 outside), and the stroke's half-width about each texel: the deepest distance within about 15
  // cm, found on a grid four texels to a cell (the cells' deepest, then the deepest of the cells within 4 along the
  // line and 5 down it)
  const sd = new Float32Array(N), tmp = new Float32Array(N);
  for (let k = y0 * W; k < (y1 + 1) * W; k++) sd[k] = px[k * 4] >= 128 && near[k] >= 0 ? Math.sqrt(dist[k]) : 0;
  const CW = W >> 2, CH = (H + 3) >> 2, cell = new Float32Array(CW * CH), peak = new Float32Array(CW * CH);
  for (let y = y0; y <= y1; y++) for (let x = 0; x < W; x++) { const j = (y >> 2) * CW + (x >> 2); cell[j] = Math.max(cell[j], sd[y * W + x]); }
  for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) {
    let m = 0;
    for (let j = Math.max(0, cy - 5); j <= Math.min(CH - 1, cy + 5); j++) for (let i = Math.max(0, cx - 4); i <= Math.min(CW - 1, cx + 4); i++) m = Math.max(m, cell[j * CW + i]);
    peak[cy * CW + cx] = m;
  }
  // the facets' fall, weighted by the coverage, softened by a texel either way (a [1 2 1] filter each way), so that
  // the line where they meet does not step with the texels round a bowl
  const fu = new Float32Array(N), fv = new Float32Array(N);
  for (let k = y0 * W; k < (y1 + 1) * W; k++) {
    const e = near[k], on = px[k * 4] / 255;
    if (e >= 0) { fu[k] = enx[e] * on; fv[k] = eny[e] * on; }
  }
  for (const f of [fu, fv]) {
    for (let y = y0; y <= y1; y++) {
      const r = y * W;
      tmp[r] = (3 * f[r] + f[r + 1]) / 4;
      tmp[r + W - 1] = (3 * f[r + W - 1] + f[r + W - 2]) / 4;
      for (let k = r + 1; k < r + W - 1; k++) tmp[k] = (f[k - 1] + 2 * f[k] + f[k + 1]) / 4;
    }
    for (let y = y0; y <= y1; y++) {
      const up = y > 0 ? -W : 0, down = y < H - 1 ? W : 0;
      for (let k = y * W; k < (y + 1) * W; k++) f[k] = (tmp[k + up] + 2 * tmp[k] + tmp[k + down]) / 4;
    }
  }
  const enc = (s: number) => Math.round(128 + 127 * Math.max(-1, Math.min(1, s)));
  for (let k = 0; k < N; k++) {
    const c = px[k * 4], on = c / 255, x = k % W, y = (k - x) / W;
    out[k * 4] = c;
    out[k * 4 + 1] = enc(fu[k]);
    out[k * 4 + 2] = enc(fv[k]);
    out[k * 4 + 3] = c ? Math.round(255 * on * Math.min(1, sd[k] / Math.max(peak[(y >> 2) * CW + (x >> 2)], 1e-4))) : 0;
  }
}
/** The inscription at a point of the façade, for its geometric normal `n`: the colour's multiplier (`tone`), the sky
 *  left to it (`open`) and its normal (`normal`; the face's own outside the letters). */
function inscribed(n: V3): { tone: F; open: F; normal: V3 } {
  const p = positionWorld;
  // in the façade's frame: out of its face (dx), along it to the north (the reader's right: -z of the frame), up
  const c = onFacade(FACADE_F + FACADE_FWD, 0, 0), ox = onFacade(1, 0, 0, true), oz = onFacade(0, 0, 1, true);
  const rel = vec2(p.x.sub(c[0]), p.z.sub(c[2]));
  const out = rel.x.mul(ox[0]).add(rel.y.mul(ox[2])), south = rel.x.mul(oz[0]).add(rel.y.mul(oz[2]));
  const u = south.negate().add(INSCRIPTION.half).div(INSCRIPTION.half * 2), v = float(INSCRIPTION.y1).sub(p.y).div(INSCRIPTION.y1 - INSCRIPTION.y0);
  const facing = n.x.mul(ox[0]).add(n.z.mul(ox[2]));
  const inside = smoothstep(0.85, 0.95, facing).mul(step01(u)).mul(step01(v)).mul(smoothstep(-2.5, -2, out)).mul(smoothstep(4, 3.5, out));
  const sheet = texture(inscriptionSheet(), vec2(clamp(u, 0, 1), clamp(v, 0, 1)));
  if (CARVE_OLD) return { tone: float(1).sub(sheet.r.mul(inside).mul(0.62)), open: float(1), normal: n };
  // the letter's edge held to about a pixel where the sheet is magnified (a texel wider than a pixel); its mean below
  const texels = max(fwidth(u).mul(SHEET.w), fwidth(v).mul(SHEET.h));
  const letter = clamp(sheet.r.sub(0.5).mul(max(float(1).div(max(texels, 0.05)), 1)).add(0.5), 0, 1).mul(inside);
  // how far down the groove, as a share of the letters here (the sheet's A is weighted by their coverage)
  const deep = clamp(sheet.a.div(max(sheet.r, 0.02)), 0, 1);
  // the facets: the face's normal turned by the groove's slope, along the line to the north and down the band
  const slope = vec2(sheet.g, sheet.b).mul(255 / 127).sub(128 / 127).mul(inside.mul(CUT.tilt));
  const normal = normalize(n.add(vec3(-oz[0], 0, -oz[2]).mul(slope.x)).add(vec3(0, -1, 0).mul(slope.y)));
  return {
    tone: mix(float(1), mix(float(CUT.lip), float(CUT.deep), deep), letter),
    open: mix(float(1), mix(float(CUT.openLip), float(CUT.openDeep), deep), letter),
    normal,
  };
}
const step01 = (t: F): F => smoothstep(-0.002, 0.0, t).mul(smoothstep(1.002, 1.0, t));

/** `then()` where `on`, else `other`, the pixel's work done only there. */
export const where = <T>(on: unknown, other: T, then: () => T): T => Fn(() => {
  const out = (other as unknown as F).toVar();
  If(on as never, () => { out.assign(then() as never); });
  return out;
})() as unknown as T;
/** A riser's face, `fr` of the way down it: the bed of the stone along it, its pale nose, the warm shade at its foot
 *  (the straight steps' and the fan's, steps-fan.ts). */
export function bedAndFoot(p: V3, fr: F): V3 {
  // (only at its foot and its nose, where it tells: neither reaches past these)
  const worn = where(fr.greaterThan(0.7).or(fr.lessThan(0.25)), float(0) as F, () => mx_noise_float(vec3(p.x.mul(1.1), floor(p.y.mul(5.35)), 3.3)).mul(0.5).add(mx_noise_float(vec3(p.x.mul(7), floor(p.y.mul(5.35)), 9.1)).mul(0.3)));
  const bed = mx_noise_float(vec3(p.x.mul(0.8), p.y.mul(26), p.z)).mul(0.05).add(mx_noise_float(vec3(p.x.mul(3), p.y.mul(60), p.z)).mul(0.03));
  const pits = smoothstep(0.3, 0.6, mx_noise_float(vec3(p.x.mul(14), p.y.mul(38), p.z))).mul(0.1);
  const foot = smoothstep(0.8, 0.94, fr.add(worn.mul(0.06))).mul(worn.mul(0.5).add(0.55));
  const nose = smoothstep(0.16, 0.06, fr.add(worn.mul(0.05))).mul(0.09);
  return mix(vec3(0.965, 0.96, 0.96), vec3(0.64, 0.565, 0.535), foot).mul(float(1).add(nose).add(bed.mul(1.5)).sub(pits)) as unknown as V3;
}

/** The sagrato's and the steps' paving (round three, b3: DSC_6834's steps pale and worn with dark joints, 166,164,162
 *  beside the ambo; at the descent's middle the sagrato read as a blank white plate): level faces in travertine slabs
 *  1.0 m along the axis by 1.6 m across breaking joint, each its own tone, worn paler where feet go; the risers in
 *  blocks about 2 m long, their joints faint, a little greyer than the treads. The joints fade where they are under a pixel or so. */
function paved(c: V3, n: V3, on: F): V3 {
  const p = positionWorld;
  const level = smoothstep(0.6, 0.85, n.y);
  const pz = p.z.div(1.0), prow = floor(pz), px = p.x.div(1.6).add(prow.mul(0.5));
  const pf = max(fwidth(pz), fwidth(px));
  const pj = max(smoothstep(0.95, 0.985, abs(fract(pz).sub(0.5)).mul(2)), smoothstep(0.972, 0.99, abs(fract(px).sub(0.5)).mul(2))).mul(float(1).sub(smoothstep(0.25, 0.6, pf)));
  const rq = p.x.div(2.0).add(hash(floor(p.y.div(0.17)).mul(3.1)));
  const rj = smoothstep(0.965, 0.99, abs(fract(rq).sub(0.5)).mul(2)).mul(float(1).sub(smoothstep(0.25, 0.6, fwidth(rq)))).mul(0.14);
  const slab = mix(hash(floor(rq).mul(7.3).add(floor(p.y.div(0.17)).mul(1.7))), hash(prow.mul(13.7).add(floor(px).mul(5.1))), level).sub(0.5);
  // (the front's stone shares this material and is most of the picture: no noise of the paving's on a pixel above it)
  const wear = where(on.greaterThan(0).and(level.greaterThan(0)), float(0), () => mx_noise_float(p.mul(vec3(0.35, 1, 0.35))).mul(0.5).add(mx_noise_float(p.mul(3.1)).mul(0.25)));
  const joint = mix(rj, pj, level);
  // treads washed paler than the risers (his: the treads near white, the risers a step greyer)
  // (November 29: in his November 22 edit the two are one pale tone, 194,190,188 over the flight)
  const face = mix(float(1.15), float(1.0), level);
  const broad = where(on.greaterThan(0), float(0), () => mx_noise_float(p.mul(0.08)).mul(0.06));
  // (November 29, Jack: "the normal stairs that are kind of going this way parallel lines": his show every step as a line, a
  // pale worn nose over a thin warm shade at each riser's foot, broken along it; ours had only the blocks' ends, as
  // dashes. Over the two long flights (levels.ts PLATFORM), the bed of the stone running along them.)
  const z1 = step(11.3, p.z).mul(step(p.z, 15.1)), z2 = step(16.9, p.z).mul(step(p.z, 21.5));
  const fr = fract(mix(float(5.75).sub(p.y).div(1.32 / 7), float(7.17).sub(p.y).div(1.3 / 7), z1));
  const rise = z1.add(z2).mul(float(1).sub(level));
  const line = where(rise.greaterThan(0), vec3(1, 1, 1), () => mix(vec3(1, 1, 1), bedAndFoot(p, fr), rise));
  // (November 29, the day's broadcast from above: behind a white border along the steps' top the sagrato is grey slabs
  // between white bands, and a strip of rose-brown stone as wide as the fan's lane carries the lane on to the altar's stair.)
  const sag = level.mul(step(-20.6, p.z)).mul(step(p.z, 10.2));
  const side = abs(p.x.add(AXIS_S)), bar = (at: number, half: number): F => step(abs(p.z.sub(at)), float(half)) as unknown as F;
  const bands = max(max(bar(6.9, 0.5), bar(-5.8, 0.5)), bar(-10, 0.6));
  const lane = step(side, float(1.15)).mul(level).mul(step(5.8, p.z)).mul(step(p.z, 11.4));
  const ground = mix(mix(vec3(1, 1, 1), vec3(0.6, 0.595, 0.6), sag.mul(float(1).sub(bands))), vec3(0.64, 0.53, 0.46), lane);
  // (his: the flights a step greyer a little way out from the fan, where they are walked on and washed less)
  // (version 5, from under its edge: the landing between them 198 and the riser under it 152 as photographed, against 236 and
  // 193 as it was, which drew a white line across the foot of the frame)
  const landing = level.mul(step(15.02, p.z)).mul(step(p.z, 17.02));
  const soiled = float(1).sub(smoothstep(8.5, 12, side).mul(rise).mul(0.16)).mul(float(1).sub(landing.mul(0.3))).mul(float(1).sub(z2.mul(float(1).sub(level)).mul(0.22)));
  return c.mul(ground).mul(soiled).mul(face.add(slab.mul(mix(float(0.16), float(0.05), rise))).add(wear.mul(0.06).mul(level)).add(broad)).mul(float(1).sub(joint.mul(0.55))).mul(line);
}

/** The façade's windows (round three, b3: in DSC_6834 the loggia's windows are glazed, white glazing bars in panes
 *  about 0.55 by 0.62 m, the glass grey with the overcast; the doors and the mezzanine's openings are dark inside).
 *  The opening's back faces turned to the square, from the loggia up, are glass and bars; the rest is a dark interior,
 *  never black. */
function facadeGlass(): Stone {
  // (the stone, November 24; DIFFERENCES.md item 10) DSC_6834 at 1:1: the loggia's glass a grey-blue of the overcast
  // (108,116,127 as photographed beside the second column), its leading dark (about 55) and about a twentieth of a pane
  // wide; the doors' depths and the mezzanine's openings near black (51,41,33). Round three's white bars read as a
  // cage. The panes take the sky (glossy), the leading does not.
  const m = new MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0 });
  const p = positionWorld, n = normalize(normalWorld);
  const glazed = smoothstep(0.6, 0.9, n.z).mul(smoothstep(FLOOR_Y + 16.6, FLOOR_Y + 17.0, p.y));
  const gx = p.x.div(0.55), gy = p.y.div(0.62);
  const fw = max(fwidth(gx), fwidth(gy));
  const bw = float(0.06);
  const bars = max(smoothstep(float(1).sub(bw).sub(fw), float(1).sub(bw), abs(fract(gx).sub(0.5)).mul(2)), smoothstep(float(1).sub(bw).sub(fw), float(1).sub(bw), abs(fract(gy).sub(0.5)).mul(2)));
  const barShare = mix(bars, float(0.12), smoothstep(0.3, 0.8, fw));
  // (the panes a grey-blue with the pale curtains behind them, 98,100,104 at his spot; 0x3e464f read 62,70,78)
  // (November 29: 153,154,157 in his November 22 edit, against 89,92,97 as it was)
  const pane = color(0xaaaaac).mul(mx_noise_float(p.mul(vec3(0.7, 0.4, 0.7))).mul(0.12).add(1));
  // (round 2: the doors' depths and the mezzanine's openings near black, as his are (8 to 20 as photographed): darker,
  // and little of the sky reaches in)
  const colour = mix(color(0x0e0d0c), mix(pane, color(0x22201e), barShare), glazed);
  m.roughnessNode = mix(float(0.8), mix(float(0.1), float(0.65), barShare), glazed);
  m.aoNode = mix(float(0.3), float(1), glazed);
  return stone(m, colour);
}

/** Tivoli travertine as it stands in Rome: ashlar in courses about a metre high, each block its own tone; pale
 *  where the rain washes it, grey in the runs below every ledge, and black where the rain never comes (under the
 *  cornices, in the capitals' leaves, in the niches), which is where the stone keeps its soot. Coloured from Jack's
 *  frame of the lower order on Palm Sunday (DSC_6834, overcast): shafts about 193,192,191, walls 181,174,169, the
 *  entablature's underside 125,111,99, the capitals 97,88,80, under a balcony 58,45,34. `shelter` is the model's
 *  own reckoning of where that is (occlusion.ts), with the surface's facing for the parts it does not cover. */
/** The travertine's patina where it is set back: DSC_6834's walls between the columns (round two, the façade: resampled
 *  less red and less saturated, its wall field 145,131,119 at 2043,597,30,60 and 141,126,113 at 762,314,16,300; the
 *  frieze 141,130,117 at 1200,30,300,30 and the architrave 145,133,123 at 1300,120,200,40, against its shafts'
 *  194,192,189). */
const PATINA = 0x96806c;
/** (November 29) The façade's colour and shelter, set on his November 22 edit of DSC_6834 (photo, then ours at his spot
 *  before and after, 2000x1200): shafts 217,213,212 (197,193,188; 216,212,209), their shaded side 214,212,212 (174,171,168;
 *  207,204,201), walls 171,153,138 (126,107,91; 171,153,138), frieze 193,180,171 (157,144,132; 188,176,166), capitals
 *  128,114,105 (82,68,60; 127,114,105). In that edit shade is a warm light tone, not a dark one, and the attic and the
 *  outer bays are nearly as pale as the shafts: so the patina is lighter and pinker (`patina`, the share of it on the
 *  middle's flat faces `field`, on the outer bays `outer`, on the entablature `above`, on the attic `attic`), and what
 *  the relief hides is darkened less: `deep` and `openDeep` the colour and the sky's light where the relief occludes
 *  (`deepPil`, `openDeepPil` on the pilasters and capitals), `openHid` where it stands behind the front-most
 *  stone, `shut` and `pilShut` the patina where the bake finds it set back, `hollow`, `hollowSoot` and
 *  `hollowOpen` the capitals' hollows, `under` a face turned down, `south` and `southShaft` the light's fall from south
 *  to north (on a shaft it now runs the other way: his are lit evenly across). */
const FACE = { patina: 0xb79f8a, field: 0.8, outer: 0.45, above: 0.45, attic: 0, deep: 0.18, deepPil: 0.05, openDeep: 0.27, openDeepPil: 0.12, openHid: 0.13, shut: 0.7, south: 0.1, southShaft: -0.1, hollow: 0.3, hollowSoot: 0.2, hollowOpen: 0.25, under: 0.22, pilShut: 0.1 } as const;
// (round three, b3: at the last frame, his frame's camera, DSC_6834's wall field reads 136,116,99 and 121,105,92 where the
// island's read 144,132,121 and 152,143,133: the old patina 0x9c8a7c was too blue for his warm tan, the "mauve" the
// director saw. The patina is now less blue and a little darker; the shafts, which matched, are not touched.)
/** The façade (FACADE: 116 m across, its front 32.4 m west of the slab's middle (world z), its wall plane a few metres behind, from the portico's floor up):
 *  every flat face of it turned to the square carries the patina in part, the shafts (round) and the steps not. In
 *  DSC_6834 the wall field, the architrave, the frieze and the attic are all a warm grey well under the shafts'
 *  cream, not only where the bake finds them set back. */
const FACADE_FIELD = { z0: -40, z1: -31.5, half: 61, share: 0.7 } as const;

/** (The stone, November 24, 2026: STONE-BRIEF.md step 3) How far a point of the façade lies behind its own wall's
 *  face, in metres (0 on the face or in front of it): the openings' reveals, heads and sills, the niches, the doors'
 *  depths, the attic's windows. The wall's face is facade.ts's plane (F, and F + FWD across the middle part), read in
 *  the façade's own frame; nothing more than 4 m back (the terrace's roof behind the attic) and nothing over the attic's
 *  cornice or past the façade's ends counts. From the geometry, the same from every side. */
function behindWall(p: V3): F {
  const o = onFacade(0, 0, 0), ox = onFacade(1, 0, 0, true), oz = onFacade(0, 0, 1, true);
  const rx = p.x.sub(o[0]), rz = p.z.sub(o[2]);
  const x = rx.mul(ox[0]).add(rz.mul(ox[2])), v = rx.mul(oz[0]).add(rz.mul(oz[2]));
  const y = p.y.sub(FLOOR_Y);
  // (version 6: the gates' bays stand forward of the wall beside them, their attic less)
  const outer = select(y.lessThan(ORDER_LEVELS.entablature), float(FACADE_F + FACADE_OUT), float(FACADE_F + FACADE_ATTIC));
  const plane = select(abs(v).lessThan(FACADE_MID - 0.05), float(FACADE_F + FACADE_FWD), select(abs(v).lessThan(FACADE_STEP), float(FACADE_F), outer));
  const inside = smoothstep(FACADE_END - 0.02, FACADE_END - 0.2, abs(v)).mul(smoothstep(ORDER_LEVELS.atticCornice + 0.6, ORDER_LEVELS.atticCornice, y)).mul(smoothstep(ORDER_LEVELS.ground - 1.2, ORDER_LEVELS.ground - 0.6, y));
  const d = plane.sub(x);
  // (carving round 3) the end gates' passages count to their depth (facade.ts PASSAGE), elsewhere 4 m as before
  const passage = smoothstep(4.6, 4.0, abs(abs(v).sub(FACADE_GATE))).mul(smoothstep(18.5, 17.5, y));
  const far = mix(float(4.0), float(FACADE_PASSAGE + 1.5), passage);
  return d.mul(inside).mul(smoothstep(far, far.sub(0.8), d));
}

/** (Round 2, November 24: depth from light) The façade's relief occlusion at a point (facade-light.ts): `occ` the share
 *  of the sky its relief hides (0 to about 0.9), `hidden` how far it stands behind the front-most stone there (the wall
 *  behind a column, a door's depths; 0 to 1), `on` where the field covers it, `south` the normal toward the south (the
 *  left as one faces the façade, where the palm hour's deck is brighter). Read at the surface's own place in the
 *  façade's frame, a little off it along its normal, so a reveal or a soffit reads the hollow it faces. */
function facadeLight(p: V3, n: V3): { occ: F; hidden: F; on: F; south: F } {
  const o = onFacade(0, 0, 0), ox = onFacade(1, 0, 0, true), oz = onFacade(0, 0, 1, true);
  const rx = p.x.sub(o[0]), rz = p.z.sub(o[2]);
  const bx = rx.mul(ox[0]).add(rz.mul(ox[2])), bz = rx.mul(oz[0]).add(rz.mul(oz[2])), by = p.y.sub(FLOOR_Y);
  const south = n.x.mul(oz[0]).add(n.z.mul(oz[2]));
  const { cell, z0, y0, nz, ny, x0, xs } = FACE_LIGHT;
  const at = texture(facadeLightTexture(), vec2(bz.add(south.mul(0.18)).sub(z0).div(nz * cell), by.add(n.y.mul(0.18)).sub(y0).div(ny * cell)));
  const on = smoothstep(x0 - 0.6, x0, bx).mul(smoothstep(FACADE_F + FACADE_FWD + 4.6, FACADE_F + FACADE_FWD + 3.9, bx)).mul(smoothstep(FACADE_HALF + 0.8, FACADE_HALF + 0.2, abs(bz)))
    .mul(smoothstep(y0 + 0.3, y0 + 1, by)).mul(smoothstep(y0 + ny * cell - 0.3, y0 + ny * cell - 1, by));
  const hidden = smoothstep(0.2, 1.6, float(x0).add(at.g.mul(xs)).sub(bx));
  return { occ: at.r, hidden, on, south };
}

/** The foot of the giant order's capital over the order's own foot (basilica-kit.ts orderTemplate y1), metres. */
const ORDER_BELL = ORDER_LEVELS.order - 3.25 * ((ORDER_LEVELS.order - ORDER_LEVELS.base) / 27.48);

function travertine(o: { inscription?: boolean; paving?: boolean; hollows?: boolean; tile?: 'wall' | 'shaft' } = {}): { stone: Stone; shelter: F } {
  const m = new MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0 });
  // (round six) the façade's variant takes the inscription's facets as its normal (normalNode, below); everything
  // the stone's colour and shelter read from the facing is the surface's own, so the letters change nothing else
  const n = o.inscription ? normalize(normalWorldGeometry) : normalize(normalWorld);
  const upright = float(1).sub(abs(n.y));
  const under = smoothstep(-0.2, -0.7, n.y);
  const top = smoothstep(0.45, 0.85, n.y);
  const baked = attribute('soot', 'float');
  // the courses: blocks 1.04 m high and 2.3 m long breaking joint; they fade to their mean where a course is
  // under three pixels or so, and they are an upright wall's (a ledge's top is one stone)
  const course = positionWorld.y.div(1.04), length = uv().x.div(2.3);
  const row = floor(course), along = length.add(row.mul(0.5));
  const fine = max(fwidth(course), fwidth(length));
  const near = float(1).sub(smoothstep(0.3, 0.8, fine)).mul(smoothstep(0.4, 0.8, upright));
  let block = hash(floor(along).add(row.mul(57))).sub(0.5).mul(near);
  let joint = max(smoothstep(0.93, 0.985, abs(fract(course).sub(0.5)).mul(2)), smoothstep(0.972, 0.994, abs(fract(along).sub(0.5)).mul(2))).mul(near);
  // (DIFFERENCES.md item 2) in DSC_6834 the giant order's shafts and the pilasters read as solid drums and the walls
  // show no grid: no courses on the columns and pilasters, the wall's a fifth as strong, no block's own tone (the tile
  // has the stone's)
  if (o.tile) {
    block = block.mul(0);
    joint = joint.mul(o.hollows || o.tile === 'shaft' ? 0 : 0.2);
  }
  // (the stone, November 24) the façade's travertine is his: the tile of his shafts (stone-tile.ts), round each column
  // by its angle and height, each column turned and lifted its own way; flat on every other face in metres, along the
  // façade and back into it by height (continuous round a corner), a level face by along and back. The pores under it
  // (stoneFine) the same way, at their own 0.64 m.
  let grain: V3 | null = null, pores: F | null = null;
  // (on a column the bake's shelter lies on its long faces as wedges from ring to ring: DSC_6834's shafts are clean
  // to the astragal, so only the capital and the base keep it; and his astragals are pale rings, where the bake's
  // shelter under the leaves drew each one as a black band: the capital's from its bell's foot up, 0.2 m over ORDER_BELL)
  let soot: F = baked;
  // (round 2) the façade's relief occlusion (facadeLight, above); on the front's flat faces it takes over from the
  // per-vertex shelter, whose 0.8 x 0.5 m cells drew faint blocks on the walls
  const fl = o.tile ? facadeLight(positionWorld, n) : null;
  if (fl && o.tile === 'wall' && !o.hollows) soot = baked.mul(float(1).sub(fl.on.mul(0.65)));
  if (o.tile) {
    const p = positionWorld;
    const ox = onFacade(1, 0, 0, true), oz = onFacade(0, 0, 1, true);
    const south = p.x.mul(oz[0]).add(p.z.mul(oz[2])), out = p.x.mul(ox[0]).add(p.z.mul(ox[2]));
    if (o.tile === 'shaft') {
      const g = positionGeometry;
      // (0 toward the square; the seam, where the angle wraps, faces the wall and is buried in it); the column's own
      // axis in metres along the façade, the same for every pixel of it, turns and lifts its tile
      const axis = south.sub(g.z);
      const turn = atan(g.z, g.x);
      grain = stoneRatio(vec2(turn.div(2 * Math.PI).add(axis.mul(0.173)), g.y.div(-STONE_TILE.up).add(axis.mul(0.291))));
      pores = stoneFine(vec2(turn.mul(STONE_TILE.r), g.y));
      soot = baked.mul(smoothstep(ORDER_BELL + 0.32, ORDER_BELL + 0.62, g.y).add(smoothstep(ORDER_LEVELS.base + 1.38, ORDER_LEVELS.base + 0.78, g.y)));
    } else {
      const level = abs(n.y).greaterThan(0.7);
      grain = stoneRatio(select(level, tileUv(south.add(5.3), out.add(2.9)), tileUv(south.add(out).add(3.7), p.y.add(4.1))));
      pores = stoneFine(select(level, vec2(south, out), vec2(south.add(out), p.y)));
    }
  }
  // broad patches of weather; the runs down what stands upright, narrow ones inside broad ones; and where the
  // rain washes it pale. (Four noises in all: the stone is most of the picture and is paid for on every pixel.)
  // (the tiled stone: his tile carries the mottling and its own streaks, so of the four only the narrow runs stay,
  // for the dirt that runs down under what projects)
  const patch = o.tile ? float(0.5) : smoothstep(-0.35, 0.5, mx_noise_float(positionWorld.div(11)));
  // (the tiled stone's narrow runs only tint its drips: no noise where there is no drip to tint)
  const narrow = o.tile ? where(soot.greaterThan(0.04).and(upright.greaterThan(0)), float(0) as F, () => runs(0.5, 6.5)) : runs(0.5, 6.5), broad = o.tile ? float(0.5) : runs(2.6, 15);
  const streak = o.tile ? float(0) : narrow.mul(broad).mul(upright);
  // shut in from the sky: the reckoning (less on what lies level: a step's tread is washed), and anything that
  // faces down; the crust's edge is ragged, and below it the dirt runs down in narrow streaks
  // (the tiled stone: and every recess behind the wall's face, by its depth; the crust's ragged edge is the grain's)
  const behind = o.tile && o.tile !== 'shaft' ? behindWall(positionWorld) : null;
  const recess = behind ? smoothstep(0.03, 0.9, behind) : null;
  const deepRecess = behind ? smoothstep(0.9, 3.0, behind) : null;
  const sheltered = clamp(soot.mul(float(1).sub(top.mul(0.75))).add(under.mul(o.tile ? FACE.under : 0.7)), 0, 1);
  const shelter = recess ? max(sheltered, recess.mul(0.55)) : sheltered;
  const rough = grain ? grain.x.add(grain.y).add(grain.z).div(3).sub(1).mul(-3.5).add(1) : mx_noise_float(positionWorld.div(1.8)).mul(0.4).add(1);
  const crust = clamp(shelter.mul(rough).sub(0.18), 0, 1);
  const drip = smoothstep(0.04, 0.3, soot).mul(float(1).sub(smoothstep(0.5, 0.9, crust))).mul(narrow).mul(upright);
  const wash = float(1).sub(broad).mul(upright).mul(float(1).sub(crust));
  // (round two) the stone as DSC_6834 has it since the cleaning: a clean cream-grey where it stands open, a warm
  // tan where it is set back and shut in (the walls between the columns), grey and darker only in the deepest
  // shelter; the runs and drips faint
  let c: V3 = mix(color(0xd3d1ce), color(0xc6c2bd), patch).mul(float(1).add(block.mul(0.08)));
  c = mix(c, color(0xa8a49d), streak.mul(0.18));
  c = mix(c, color(0xdddbd6), wash.mul(0.1));
  c = mix(c, color(0xbdb9b2), top.mul(0.25));
  // (not on the sagrato's steps, below the portico's floor: DSC_6834 has them a clean light grey, risers and treads)
  const stepsBelow = smoothstep(FLOOR_Y - 0.3, FLOOR_Y + 0.8, positionWorld.y);
  // (how fast the normal turns across a pixel: a shaft's does, a flat face's does not; `length` is shadowed above)
  const dn = fwidth(n);
  const curved = smoothstep(0.002, 0.006, sqrt(dot(dn, dn)));
  // (the stone, November 24) how much of it: DSC_6834 at his spot has the walls between the giant columns a warm tan
  // (as photographed 143,130,116 left of the banner, 110,95,82 by the fourth column's mezzanine), but the outer bays
  // (172,160,151 in the niche bay), the frieze (169,156,148) and the piers (180,174,169, near the shafts' 192 to 200)
  // pale: the tiled stone takes the field at 0.8 between the columns, 0.25 in the outer bays, 0.3 from the order's
  // top up, none on the pilasters; and what the bake finds shut in takes it only from a real shelter (0.08 up, all by
  // 0.45), where any trace of one (0.005 to 0.12) took it all and darkened every pier beside its wall
  const fv = (() => {
    const o0 = onFacade(0, 0, 0), oz = onFacade(0, 0, 1, true);
    return positionWorld.x.sub(o0[0]).mul(oz[0]).add(positionWorld.z.sub(o0[2]).mul(oz[2]));
  })();
  const share = o.tile ? (o.hollows ? float(0) : mix(mix(float(FACE.outer), float(FACE.field), smoothstep(29.0, 28.0, abs(fv))), mix(float(FACE.above), float(FACE.attic), smoothstep(ORDER_LEVELS.atticFoot - 0.9, ORDER_LEVELS.atticFoot, positionWorld.y.sub(FLOOR_Y))), smoothstep(ORDER_LEVELS.order - 0.1, ORDER_LEVELS.order + 0.3, positionWorld.y.sub(FLOOR_Y)))) : float(FACADE_FIELD.share);
  const field = smoothstep(FACADE_FIELD.z0 - 1, FACADE_FIELD.z0, positionWorld.z).mul(float(1).sub(smoothstep(FACADE_FIELD.z1, FACADE_FIELD.z1 + 1, positionWorld.z)))
    .mul(float(1).sub(smoothstep(FACADE_FIELD.half - 1, FACADE_FIELD.half, abs(positionWorld.x)))).mul(smoothstep(FLOOR_Y - 0.5, FLOOR_Y + 0.5, positionWorld.y))
    .mul(smoothstep(0.96, 0.995, n.z)).mul(float(1).sub(curved)).mul(share);
  const shut = o.tile ? smoothstep(0.08, 0.45, shelter) : smoothstep(0.005, 0.12, shelter);
  // (version 7: the middle loggia's pieces carry their own tone in their uv, loggia.ts TONE: the patina a quarter, a gain, a warmth)
  const own = o.tile === 'wall' && !o.hollows ? step(TONE_AT - 1, uv().y) : null;
  c = mix(c, color(o.tile ? FACE.patina : PATINA), max(shut.mul(o.hollows ? FACE.pilShut : o.tile ? FACE.shut : 0.85), field).mul(float(1).sub(top)).mul(stepsBelow).mul(own ? own.mul(-0.75).add(1) : 1));
  if (own) c = c.mul(mix(vec3(1, 1, 1), mix(vec3(1, 1, 1), vec3(1, 0.86, 0.75), uv().x).mul(uv().y.sub(TONE_AT)), own));
  c = mix(c, color(0x948a80), drip.mul(0.15));
  c = mix(c, color(0x7a6a5d), smoothstep(0.55, 1, crust).mul(0.5));
  // (the paving below the portico's floor only: the sagrato, the steps, the façade's foot beside them)
  const paving = o.paving ? float(1).sub(stepsBelow) : null;
  // (the stone) his travertine's grain through all of it (on the steps' worn slabs a little less), and the dirt that
  // the recesses hold, more the deeper they go (DSC_6834: the reveals and the mezzanine's openings dark, the doors'
  // depths near black)
  if (grain) c = c.mul(paving ? mix(grain, mix(vec3(1, 1, 1), grain, 0.6), paving) : grain);
  // (round 2: the pores warm, a brown in the pits rather than a grey speckle: colbase.jpg)
  if (pores) {
    const pm = paving ? mix(pores, float(1), paving.mul(0.5)) : pores;
    c = c.mul(vec3(1, 1, 1).sub(vec3(0.8, 1.0, 1.25).mul(float(1).sub(pm))));
  }
  if (recess && deepRecess) c = c.mul(float(1).sub(recess.mul(0.2)).sub(deepRecess.mul(0.25)));
  // (carving round 3) a gate's passage dims as it goes back to where the openings' dark takes over at 3 m (facade.ts
  // gate(); his cover: the right gate's vault going into shade)
  const tunnel = behind ? smoothstep(0.8, 3.0, behind) : null;
  if (tunnel) c = c.mul(float(1).sub(tunnel.mul(0.6)));
  // (round 2: depth from light) the strip beside each column and pilaster, the grey band under every ledge, cornice and
  // balcony, the reveals and the doors deep: where the relief hides the sky the stone is darker and greyer (his cover:
  // the wall beside the fourth column 110 against 143 in the open field), and what stands behind the front-most stone
  // darker still
  const faceOcc = fl && o.tile !== 'shaft' ? clamp(fl.occ.mul(fl.on).mul(float(1).sub(top.mul(0.5))), 0, 1) : null;
  const faceHid = fl && o.tile !== 'shaft' ? fl.hidden.mul(fl.on) : null;
  // (the field's occlusion is 0.1 to 0.25 in the open wall, from the mouldings round it, and 0.45 to 0.55 beside a
  // column or under the entablature: the darkening starts above the open wall's)
  const faceDeep = faceOcc ? smoothstep(0.1, 0.6, faceOcc) : null;
  if (faceDeep) {
    c = c.mul(float(1).sub(faceDeep.mul(o.hollows ? FACE.deepPil : FACE.deep)));
    // (carving round 3: his shade is a warm brown, 110,95,82 beside the fourth column, not a grey: the shift warm, was
    // toward blue 0.92, 0.96, 1)
    c = mix(c, c.mul(vec3(0.97, 0.93, 0.86)), smoothstep(0.3, 0.7, faceOcc!));
  }
  // (carving round 3) the front's stone a little warmer over the whole field: his walls' red over blue 1.14 to 1.23 (the
  // niche bay, the left of the banner, the gate bay) against round 2's 1.06 to 1.23
  if (fl && o.tile === 'wall' && !o.hollows) c = c.mul(mix(vec3(1, 1, 1), vec3(1.015, 0.985, 0.97), fl.on));
  // (November 29) the shafts and the pilasters nearly neutral and paler (his 217,213,212), and a soffit's shade a warm
  // brown (his under the cornice 97,77,65; lighter since his camera was put right, which sees the soffits whole)
  if (fl && o.hollows) c = c.mul(mix(vec3(1, 1, 1), o.tile === 'shaft' ? vec3(1.16, 1.135, 1.165) : vec3(1.22, 1.195, 1.215), fl.on));
  if (fl && !o.hollows) c = c.mul(mix(vec3(1, 1, 1), own ? mix(vec3(1, 0.74, 0.58), vec3(1.7, 1.42, 1.22), own) : vec3(1, 0.74, 0.58), under.mul(0.85)));
  c = c.mul(float(1).sub(joint.mul(paving ? mix(float(0.28), float(0.1), paving) : 0.28)));
  if (paving) c = mix(c, paved(c, n, paving), paving);
  const cut = o.inscription ? inscribed(n) : null;
  if (cut) c = c.mul(cut.tone);
  // (b5) the carved capitals: DSC_6834's leaves are a pale grey on their faces (150 to 180) over hollows near black
  // (40 to 60) where the soot sits between them; the part's own shelter per vertex says where (basilica-kit.ts
  // capitalSoot), and it darkens what the sun lights as well as the sky
  // (round 2, November 24) the bell between the leaves dark and the leaves pale the further they stand from it, read
  // from the capital's own shape (basilica-kit.ts kalathos: the bell's radius over the astragal, the giant order's
  // column and pilaster alike, k = 1) in the part's own frame: smooth, the same from every side, where the bake's
  // cells drew dark dashes and a hard black ring at the astragal; the bake keeps only the deep undersides
  let hollow: F | null = null;
  if (o.hollows) {
    const g = positionGeometry, h = g.y.sub(ORDER_BELL), t = clamp(h.div(2.74), 0, 1);
    const kal = float(0.07).add(t.mul(0.09)).add(pow(t, 5).mul(0.24));
    const depth = o.tile === 'shaft' ? sqrt(g.x.mul(g.x).add(g.z.mul(g.z))).sub(kal.add(1.385 * 0.86)) : g.x.sub(kal.add(0.45));
    const zone = smoothstep(ORDER_BELL + 0.27, ORDER_BELL + 0.39, g.y).mul(float(1).sub(smoothstep(ORDER_BELL + 2.63, ORDER_BELL + 2.72, g.y)));
    hollow = zone.mul(float(1).sub(smoothstep(0.02, 0.09, depth)));
    // (November 29: the capital's own warm tone, 128,114,105)
    c = c.mul(mix(vec3(1, 1, 1), vec3(1.06, 0.89, 0.77), zone)).mul(float(1).sub(hollow.mul(FACE.hollow))).mul(float(1).sub(smoothstep(0.5, 1.0, soot).mul(FACE.hollowSoot)));
  }
  // the sky's light falls off with the shelter; and the key's shadow is looked up a little off the surface, which
  // keeps the shadow map's own grain off the upright faces
  // (round two) and the colonnade's aisles, the drum's recesses, the streets and the feet (the value range, above)
  let open = float(1).sub(shelter.mul(0.55)).mul(colonnadeOpen(positionWorld, n)).mul(drumOpen(positionWorld, n)).mul(standingOpen(positionWorld, n));
  // (the stone) a recess sees less of the sky the deeper it goes (STONE-BRIEF.md step 3)
  if (recess && deepRecess) open = open.mul(float(1).sub(recess.mul(0.35)).sub(deepRecess.mul(0.3)));
  if (tunnel) open = open.mul(float(1).sub(tunnel.mul(0.6)));
  // (round 2) the relief's occlusion as the sky's light falling off; and the deck brighter on the south (his cover: lit
  // from the left, each shaft turning grey to its right)
  if (faceDeep) open = open.mul(float(1).sub(faceDeep.mul(o.hollows ? FACE.openDeepPil : FACE.openDeep)));
  if (hollow) open = open.mul(float(1).sub(hollow.mul(FACE.hollowOpen)));
  if (faceHid) open = open.mul(float(1).sub(faceHid.mul(FACE.openHid)));
  if (fl) open = open.mul(fl.south.mul(o.tile === 'shaft' ? FACE.southShaft : FACE.south).add(1));
  m.aoNode = cut ? open.mul(cut.open) : open;
  // the letters' facets, in view space as the material's normal is
  if (cut && !CARVE_OLD) m.normalNode = normalize(cameraViewMatrix.mul(vec4(cut.normal, 0)).xyz);
  m.receivedShadowPositionNode = positionWorld.add(n.mul(0.35));
  return { stone: stone(m, c), shelter };
}

// --- the statues (October 29: Jack's review found them wearing the brick pattern of the wall beneath, where real ones would be solid carved marble) --------------------------------------------------
// Each figure is one block, carved: no courses, no joints. The colonnade's and the corridors' saints and the façade's
// thirteen are travertine, the island's (the same cream-grey, the same light); Peter and Paul at the foot of the steps
// are white marble (the Vatican's pages, figures.ts). What the carving gives the weather instead: the travertine's
// pits and the long vugs of its bedding, small and dark (they hold the dirt); grime gathered in the hollows of the
// folds, under the mantle's lip, under the chin and the arms and the books (the part's shelter, occlusion.ts's grid
// with the carving's own hollows added, figures.ts carveShelter); the tops and the projecting fronts washed paler by
// the rain; and the dirt that runs down from the hollows in streaks. The grain, the pits and the streaks are one
// baked tile (STATUE_TILE), sampled from the three planes of the world (three reads and one for the streaks): no
// noise is reckoned per pixel. ESTIMATED, all of it: the tones are set beside the island's travertine (the shafts'
// cream for the clean stone, its patina for the grime), not measured off a photograph of a statue.

/** The baked tile: 256 texels square, repeating. R the stone's grain (0.5 its mean), G its pits and vugs (0 none, 1 a
 *  deep one: round pits a few texels across and longer vugs lying along u, the bedding), B streaks running along v
 *  (narrow across, long along), A broad blotches. Its mipmaps carry the means, so far off the pits are a tone.
 *  (October 29, second pass: the pits read as speckle from five to fifteen metres, dark dots too many and too sharp.
 *  Now about a third as many, smaller and soft-edged, gathered in patches with clean stone between, as travertine's
 *  are; and the marble's tile carries no pits at all in G but a faint vein, a thin line wandering across the block.) */
const STATUE_TILE = 256;
const statueTex: (DataTexture | null)[] = [null, null];
function statueTile(marble = false): DataTexture {
  const had = statueTex[marble ? 1 : 0];
  if (had) return had;
  const N = STATUE_TILE, data = new Uint8Array(N * N * 4);
  const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // a repeating value noise on a lattice of `cells` (cells across the tile, along u) by `cellsV`
  const lattice = (seed: number) => (i: number, j: number) => { const h = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453; return h - Math.floor(h); };
  const noise = (u: number, v: number, cu: number, cv: number, seed: number) => {
    const L = lattice(seed), x = (u / N) * cu, y = (v / N) * cv, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), w = (a: number, m: number) => ((a % m) + m) % m;
    const a = L(w(i, cu), w(j, cv)), b = L(w(i + 1, cu), w(j, cv)), c = L(w(i, cu), w(j + 1, cv)), d = L(w(i + 1, cu), w(j + 1, cv));
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const pits = new Float32Array(N * N);
  let seed = 17;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pit = (cx: number, cy: number, rx: number, ry: number, depth: number) => {
    for (let dy = Math.floor(-ry - 1); dy <= Math.ceil(ry + 1); dy++) for (let dx = Math.floor(-rx - 1); dx <= Math.ceil(rx + 1); dx++) {
      const e = ((dx + cx - Math.round(cx)) / rx) ** 2 + ((dy + cy - Math.round(cy)) / ry) ** 2;
      if (e >= 1) continue;
      const k = (((Math.round(cy) + dy) % N + N) % N) * N + (((Math.round(cx) + dx) % N + N) % N);
      pits[k] = Math.max(pits[k], depth * Math.sqrt(1 - e));
    }
  };
  // (a pit is kept only where the patches allow it: the density wanders over the block)
  for (let q = 0; q < 900 && !marble; q++) {
    const u = rnd() * N, v = rnd() * N, r = 0.5 + 1.3 * rnd() ** 2.8, d = 0.22 + 0.38 * rnd(), keep = rnd();
    if (keep < 1.6 * (noise(u, v, 5, 5, 9) - 0.42)) pit(u, v, r, r * (0.55 + 0.4 * rnd()), d);
  }
  for (let q = 0; q < 5 && !marble; q++) pit(rnd() * N, rnd() * N, 2.5 + 4 * rnd(), 0.7 + 0.6 * rnd(), 0.3 + 0.2 * rnd());
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
    const k = v * N + u;
    const grain = 0.55 * noise(u, v, 64, 64, 1) + 0.3 * noise(u, v, 128, 128, 2) + 0.15 * noise(u, v, 16, 16, 3);
    const streak = 0.7 * noise(u, v, 48, 2, 4) + 0.3 * noise(u, v, 96, 4, 5);
    const blotch = 0.65 * noise(u, v, 4, 4, 6) + 0.35 * noise(u, v, 8, 8, 7);
    data[k * 4] = Math.round(255 * grain);
    // (the pits soft-edged: the square root of the cone, then eased, so a pit fades in rather than starting at once)
    const pk = Math.min(1, pits[k]);
    const vein = marble ? 1 - ss(0.0, 0.022, Math.abs(noise(u, v, 3, 3, 11) + 0.45 * noise(u, v, 9, 9, 12) - 0.72)) : 0;
    data[k * 4 + 1] = Math.round(255 * (marble ? vein : pk * pk * (3 - 2 * pk)));
    data[k * 4 + 2] = Math.round(255 * streak);
    data[k * 4 + 3] = Math.round(255 * blotch);
  }
  const t = new DataTexture(data, N, N, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  statueTex[marble ? 1 : 0] = t;
  return t;
}

/** The statues' stone: `marble` for Peter and Paul. Its shelter (for the evening's floods) beside it. */
function statue(marble = false): { stone: Stone; shelter: F } {
  const m = new MeshStandardNodeMaterial({ roughness: marble ? 0.62 : 0.86, metalness: 0 });
  const n = normalize(normalWorld);
  const upright = float(1).sub(abs(n.y));
  const top = smoothstep(0.3, 0.9, n.y), under = smoothstep(-0.15, -0.75, n.y);
  const baked = attribute('soot', 'float');
  // the tile from the three planes of the world, each weighted by how squarely the surface faces it (a tile is 0.7 m
  // of travertine: a texel about 2.7 mm, the pits 2 to 9 mm, the vugs up to 4 cm; the marble's grain twice as fine)
  const p = positionWorld.div(marble ? 1.4 : 0.7);
  const wq = pow(abs(n), vec3(4)), wn = wq.div(wq.x.add(wq.y).add(wq.z));
  const tile = statueTile(marble);
  const t = texture(tile, p.zy).mul(wn.x).add(texture(tile, p.xz).mul(wn.y)).add(texture(tile, p.xy).mul(wn.z));
  const grain = t.r.sub(0.5), pit = marble ? float(0) : t.g, vein = marble ? t.g : float(0), blotch = t.a;
  // the streaks run down: long in height, narrow round the figure
  const streak = smoothstep(0.5, 0.82, texture(tile, vec2(positionWorld.x.add(positionWorld.z).div(1.1), positionWorld.y.div(5.5))).b);
  // shut in: the bake with the carving's hollows (less on what lies level and takes the rain), and what faces down
  const shelter = clamp(baked.mul(float(1).sub(top.mul(0.55))).add(under.mul(0.45)), 0, 1);
  const exposed = float(1).sub(smoothstep(0.0, 0.22, baked));
  let c: V3 = marble
    ? mix(color(0xdedcd8), color(0xd3d0cb), blotch).mul(grain.mul(0.05).add(1))
    : mix(color(0xd5d2ce), color(0xc6c1ba), blotch).mul(grain.mul(0.11).add(1));
  c = c.mul(float(1).sub(pit.mul(0.2)).sub(vein.mul(0.07)));
  // the rain's wash on the tops and on what stands proud
  c = mix(c, color(marble ? 0xeeece8 : 0xe0ddd8), top.mul(0.3).add(exposed.mul(upright).mul(0.14)));
  // the grime in the hollows, warm grey over the travertine, cooler on the marble; black only in the deepest
  c = mix(c, color(marble ? 0x8e8b86 : 0x8a7c6e), smoothstep(0.04, 0.5, shelter).mul(0.8));
  c = mix(c, color(marble ? 0x55524e : 0x54483f), smoothstep(0.45, 1.0, shelter).mul(0.62));
  // and below the hollows, down what stands upright, the runs
  const runs = streak.mul(upright).mul(float(1).sub(top)).mul(smoothstep(0.02, 0.3, baked).mul(0.6).add(0.4));
  c = mix(c, color(marble ? 0xa6a39e : 0x978e84), runs.mul(marble ? 0.16 : 0.3));
  m.aoNode = float(1).sub(shelter.mul(0.65)).mul(float(1).sub(pit.mul(0.15)));
  m.roughnessNode = float(marble ? 0.62 : 0.86).add(pit.mul(0.1)).sub(top.mul(marble ? 0.06 : 0.02));
  // (the key's shadow looked up a little off the surface, less than the walls' 0.35 m: a fold is smaller than that)
  m.receivedShadowPositionNode = positionWorld.add(n.mul(0.08));
  return { stone: stone(m, c), shelter };
}

function lead(): Stone {
  const m = new MeshStandardNodeMaterial({ roughness: 0.58, metalness: 0.25 });
  // sheets about 0.9 m wide dressed over rolls, in courses about 2.3 m long (estimated from DSC_7194); the rolls
  // and the courses' laps show only close up, so they fade where a sheet is under three pixels
  const sheet = vec2(uv().x.div(0.9), uv().y.div(2.3));
  const edge = abs(fract(sheet).sub(0.5)).mul(2);
  const fine = max(fwidth(sheet.x), fwidth(sheet.y));
  const near = float(1).sub(smoothstep(0.12, 0.4, fine));
  const roll = smoothstep(0.86, 0.97, edge.x).mul(near);
  const lap = smoothstep(0.9, 0.985, edge.y).mul(near);
  // the rain's runs go down the dome: long down its height, a sheet or two wide round it (metres of arc at the
  // dome's girth, about the dome's own axis, so fields and ribs weather as one surface)
  const axis = w(DOME_ALONG, 0, 0);
  const round = atan(positionWorld.x.sub(axis.x), positionWorld.z.sub(axis.z)).mul(25);
  const run = (across: number, down: number, seed: number) => smoothstep(-0.1, 0.55, mx_noise_float(vec2(round.div(across).add(seed), positionWorld.y.div(down))));
  const pale = run(1.3, 17, 0);
  const dark = run(1.9, 23, 41.7).mul(float(1).sub(pale));
  const perSheet = hash(floor(sheet.x).add(floor(sheet.y).mul(57))).sub(0.5).mul(0.08).mul(near);
  const base = mix(mix(color(0x8c9095), color(0xb2b5b7), pale.mul(0.6)), color(0x63676c), dark.mul(0.45));
  return stone(m, base.mul(mottle(7, 0.08).add(perSheet)).mul(float(1).add(roll.mul(0.22)).sub(lap.mul(0.18))));
}

function paving(gusts: F | null): Stone {
  const m = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  // sampietrini: setts about 11 cm, each its own grey, dark joints; they fade to their mean where a sett is under
  // two pixels (from across the square the paving is one worn blue-grey, and so it is here)
  const g = vec2(positionWorld.x, positionWorld.z).div(0.11);
  const cell = floor(g);
  const f = abs(fract(g).sub(0.5)).mul(2);
  const fine = max(fwidth(g.x), fwidth(g.y));
  const near = float(1).sub(smoothstep(0.25, 0.7, fine));
  const sett = hash(cell.x.add(cell.y.mul(131.7))).sub(0.5).mul(0.22).mul(near);
  const joint = smoothstep(0.82, 0.96, max(f.x, f.y)).mul(0.35).mul(near);
  // where feet and wheels have polished it, and where the damp lies
  const worn = mx_fractal_noise_float(vec3(positionWorld.x.div(23), 0, positionWorld.z.div(23)), 3, 2, 0.5);
  // the hour's gusts, drawn faintly on the stones as they cross (wind.ts): what the wind lifts, lighter
  const tone = float(1).add(worn.mul(0.025)).add(sett).sub(joint).add(gustDust().mul(0.5)).add(gusts ? gusts.mul(0.05) : float(0));
  m.roughnessNode = float(0.9).sub(smoothstep(0.1, 0.6, worn).mul(0.08));
  // (round two) what stands round it and at its feet shuts out part of the sky (the value range, above)
  m.aoNode = pavingOpen();
  // each sett a little warmer or cooler than the next (basalt, worn), their mean the albedo below
  const hue = mix(float(0.5), hash(cell.x.mul(17.31).add(cell.y.mul(57.13))), near);
  return stone(m, mix(color(SETTS.cool), color(SETTS.warm), hue).mul(tone));
}
/** The setts' albedo (round two, the hue): a warm-neutral mid grey. DSC_7159 has them 157,161,164 and 150,152,152
 *  (boxes 1150,1200,100,50 and 1000,1320,80,50), a hair cool, but that frame's white balance is cooler than the palm
 *  morning's: the travertine of its colonnade reads 180,178,179 where DSC_6834's façade reads 191,188,185, about 2.5
 *  of b* warmer. Carried to the palm morning's balance, which the island's travertine is set by, the setts are b* +1
 *  to +1.5, a warm-neutral grey (their pixels at 1:1 from DSC_7159's eye were b* -1.4 before, the slate blue). */
const SETTS = { cool: 0x797a7b, warm: 0x807c77 };

/** Roofs: the basilica's old tiles under lichen and the colonnade's (DSC_7159), the cotto of the terrace over the
 *  façade, and the neighbours' coppi (night one's colour, theirs to change). */
const TILES = {
  tile: { fresh: 0x8e8274, lichen: 0x7c796e, amount: 0.6 },
  cotto: { fresh: 0xa98575, lichen: 0x8f8178, amount: 0.35 },
  coppi: { fresh: 0x8c6d5b, lichen: 0x6c655d, amount: 0.75 },
} as const;
function tile(kind: keyof typeof TILES = 'tile'): Stone {
  const k = TILES[kind];
  const m = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  // pan tiles: rows about 0.4 m down the slope (v), a cover every 0.22 m across it (u)
  const t = vec2(uv().x.div(0.22), uv().y.div(0.4));
  const fine = max(fwidth(t.x), fwidth(t.y));
  const near = float(1).sub(smoothstep(0.2, 0.6, fine));
  const round = abs(sin(t.x.mul(Math.PI))).mul(0.3).mul(near);
  const each = hash(floor(t.x).add(floor(t.y).mul(91.3))).sub(0.5).mul(0.3).mul(near);
  const lichen = smoothstep(0.1, 0.7, mx_fractal_noise_float(positionWorld.div(5), 3, 2, 0.5));
  return stone(m, mix(color(k.fresh), color(k.lichen), lichen.mul(k.amount)).mul(float(0.86).add(round.mul(0.7)).add(each.mul(0.7))).mul(mottle(9, 0.06)));
}

function plain(hex: number, roughness: number, metalness = 0): Stone {
  return stone(new MeshStandardNodeMaterial({ roughness, metalness }), color(hex).mul(mottle(6, 0.05)));
}

/** The neighbours' plaster: each mass its own colour (occlusion.ts PLASTER, as photographed, read a metre inside its
 *  own wall from the plaster raster), darker where its street or court is narrow, at its foot, and under its cornice
 *  (what faces down sees only the street). `hex` in place of the raster (the evening's one dark tone). */
function plaster(hex?: number): Stone {
  const n = normalize(normalWorld);
  let base: V3;
  if (hex === undefined) {
    const p = positionWorld.sub(n.mul(1.0));
    const cell = vec2(floor(p.x.sub(COARSE.x0).div(COARSE.cell)).add(0.5).div(COARSE.nx), floor(p.z.sub(COARSE.z0).div(COARSE.cell)).add(0.5).div(COARSE.nz));
    const srgb = texture(groundRasters().plaster, cell).rgb;
    // sRGB to linear, then the gain from as photographed to albedo: the façade's shafts are 194,192,189 in DSC_6834
    // and the travertine that renders them so is 211,209,206, 1.21 in linear light
    base = pow(srgb, vec3(2.2)).mul(PLASTER_GAIN);
  } else base = color(hex);
  const st = stone(new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 }), base.mul(mottle(6, 0.05)));
  st.material.aoNode = standingOpen(positionWorld, n).mul(float(1).sub(smoothstep(-0.2, -0.7, n.y).mul(0.55)));
  return st;
}
const PLASTER_GAIN = 1.21;

/** The neighbours' window glass (part `context.front.glass`): dark grey-blue, set back in its reveal, glossy enough to
 *  take a little of the overcast and more of it at a grazing angle, never black. */
function glass(): Stone {
  const st = stone(new MeshStandardNodeMaterial({ roughness: 0.14, metalness: 0 }), color(0x343c45));
  st.material.aoNode = standingOpen(positionWorld, normalize(normalWorld));
  return st;
}
/** The neighbours' shutters (persiane, parts `context.front.shutter.green` and `.brown`): matte painted wood. */
function shutter(hex: number): Stone {
  const st = plain(hex, 0.85);
  st.material.aoNode = standingOpen(positionWorld, normalize(normalWorld));
  return st;
}

/** The variants some parts take in place of their material. */
type Variant = 'cotto' | 'coppi' | 'glass' | 'shutterGreen' | 'shutterBrown' | 'facadeStone' | 'capital' | 'shaft' | 'facadeGlass' | 'statue' | 'marble';
/** Parts that take their own variant of their material (def.ts), by the part's name. */
export const PART_VARIANTS: Record<string, Variant> = {
  'basilica.facade.terrace': 'cotto',
  'context.roof': 'coppi',
  'context.front.glass': 'glass',
  'context.front.shutter.green': 'shutterGreen',
  'context.front.shutter.brown': 'shutterBrown',
  // round three, b3: the façade's near detail at the descent's last frame, and the sagrato's and the steps' paving
  // (one variant for the façade and the steps: each variant is a pipeline compiled at mount, and the island must appear
  // within 2 s); the capitals of its columns and pilasters, carved in b5 (basilica-kit.ts), take one more: their
  // hollows dark with soot, as his are
  'basilica.facade': 'facadeStone',
  'basilica.steps': 'facadeStone',
  'basilica.facade.opening': 'facadeGlass',
  // (the stone, November 24: his travertine wrapped round each column by angle, so the columns take one more)
  'basilica.facade.column': 'shaft',
  'basilica.facade.pilaster': 'capital',
  // (October 29) every figure is one carved block, not coursed ashlar (the statues, above): two pipelines more
  ...Object.fromEntries(Array.from({ length: STANCES }, (_, k) => [`colonnade.saint.${k}`, `basilica.figure.${k}`, `basilica.corridor.saint.${k}`]).flat().map((name) => [name, 'statue' as const])),
  'basilica.figure.peter': 'marble',
  'basilica.figure.paul': 'marble',
  // (November 23; the stone, November 24) the balconies' balusters take the façade's variant, its stone (its
  // inscription and paving do not reach them)
  'basilica.facade.baluster': 'facadeStone',
};

/** The island's materials for an hour, and the variants some parts take by name (PART_VARIANTS). */
export function makeMaterials(hour: Hour, wind?: { down: [number, number]; gust: number }): { byId: Record<MaterialId, Material>; variants: Record<Variant, Material> } {
  // the gusts are drawn on the square only: the oval, and the straight square up to the steps
  const onSquare = (): F => {
    const o = w(0, 0, 0);
    const oval = smoothstep(108, 92, length(vec2(positionWorld.x.sub(o.x), positionWorld.z.sub(o.z))));
    const straight = smoothstep(62, 48, abs(positionWorld.x.sub(o.x))).mul(smoothstep(o.z.sub(152), o.z.sub(140), positionWorld.z)).mul(smoothstep(o.z.sub(60), o.z.sub(75), positionWorld.z));
    return max(oval, straight);
  };
  const gusts = wind ? gustsHere(wind.down, wind.gust).mul(onSquare()) : null;
  const trav = travertine();
  const carvedStone = statue(), carvedMarble = statue(true);
  const stones: Record<MaterialId, Stone> = {
    travertine: trav.stone,
    lead: lead(),
    tile: tile(),
    paving: paving(gusts),
    granite: plain(0x8e857e, 0.6),
    gilt: plain(0xd2a23c, 0.32, 1),
    bronze: plain(0x3f4a40, 0.5, 0.7),
    // the neighbours' walls: Roman ochre by day, kept low so that at dusk they stand back from the lit church
    plaster: plaster(hour === 'evening' ? 0x6f665a : undefined),
    opening: plain(0x101216, 0.35),
    water: plain(0x5f8796, 0.12),
    strata: plain(0x5a4c40, 0.95),
    garden: plain(0x3d4a34, 0.95),
  };
  const extra: Record<Variant, Stone> = {
    cotto: tile('cotto'), coppi: tile('coppi'), glass: glass(), shutterGreen: shutter(0x3f4b3c), shutterBrown: shutter(0x5b4434),
    facadeStone: travertine({ inscription: true, paving: true, tile: 'wall' }).stone,
    capital: travertine({ hollows: true, tile: 'wall' }).stone,
    shaft: travertine({ hollows: true, tile: 'shaft' }).stone,
    facadeGlass: facadeGlass(),
    statue: carvedStone.stone, marble: carvedMarble.stone,
  };
  if (hour === 'evening') {
    const light = floods();
    for (const [k, v] of Object.entries(extra)) v.material.emissiveNode = k === 'glass' ? vec3(1.0, 0.72, 0.4).mul(0.06) : v.colour.mul(light);
    // (the statues' floods fall off in their hollows as the travertine's do, so the carving reads at night too)
    carvedStone.stone.material.emissiveNode = carvedStone.stone.colour.mul(light).mul(float(1.12).sub(carvedStone.shelter.mul(0.4)));
    carvedMarble.stone.material.emissiveNode = carvedMarble.stone.colour.mul(light).mul(float(1.12).sub(carvedMarble.shelter.mul(0.4)));
    for (const id of Object.keys(stones) as MaterialId[]) {
      const { material, colour } = stones[id];
      if (id === 'opening') {
        // lit from within: the drum's windows and the lantern fully, the lamps' lanterns, and the rest of the
        // church's windows only faintly (at night its walls are floodlit and most of its windows are dark)
        const p = positionWorld;
        const axis = w(DOME_ALONG, 0, 0);
        const underDome = smoothstep(36, 30, length(vec2(p.x.sub(axis.x), p.z.sub(axis.z)))).mul(smoothstep(FLOOR_Y + 48, FLOOR_Y + 56, p.y));
        const lampGlass = smoothstep(11, 9, p.y).mul(smoothstep(WORLD_Z0 - 70, WORLD_Z0 - 55, p.z));
        material.emissiveNode = vec3(1.0, 0.72, 0.4).mul(max(max(underDome.mul(2.6), lampGlass.mul(3.2)), 0.06));
        continue;
      }
      if (id === 'strata' || id === 'garden') continue;
      // gilt has nothing to mirror in the void: it takes the floods as a matte gold would
      // (the travertine's floods fall off a little where the stone is shut in, so its recesses read at night too)
      const lit = id === 'travertine' ? colour.mul(light).mul(float(1.12).sub(trav.shelter.mul(0.4))) : colour.mul(light).mul(id === 'gilt' ? 1.6 : 1);
      // the gust's dust catches what light there is over the dark square
      material.emissiveNode = id === 'paving' ? lit.add(vec3(0.5, 0.47, 0.42).mul(gustDust().mul(0.11).add(gusts ? gusts.mul(0.016) : float(0)))) : lit;
    }
  }
  const out = {} as Record<MaterialId, Material>;
  for (const id of Object.keys(stones) as MaterialId[]) out[id] = stones[id].material;
  const variants = {} as Record<Variant, Material>;
  for (const k of Object.keys(extra) as Variant[]) variants[k] = extra[k].material;
  return { byId: out, variants };
}
