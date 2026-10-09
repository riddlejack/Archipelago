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
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, NearestFilter, RGBAFormat, UnsignedByteType, type Material, type Node } from 'three/webgpu';
import {
  abs,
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
import { AXIS_BEARING, DOME_ALONG, FLOOR_Y, SLAB, bearing } from './frame';
import { F as FACADE_F, FWD as FACADE_FWD } from './facade';
import { matMul, matRotY, matTranslate, type Mat4 } from './geom';
import { DISH, OVAL_HALF, OVAL_RIM_Y, RAMP, RETTA_BLEND, RETTA_KNOTS, STEPS_FOOT_Y } from './levels';
import { COARSE, FINE, GROUND, PLASTER_CELLS } from './occlusion';
import { OVAL } from './published';
import type { MaterialId } from './types';
import { FRONT, gustsHere, windClicks, windTime } from './wind';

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
 *  "IN HONOREM PRINCIPIS APOST PAVLVS V BVRGHESIVS ROMANVS PONT MAX AN MDCXII PONT VII", Roman capitals 1.3 m high
 *  centred on the façade between 41 m either side (where his frame's camera puts the first "PONT" at 12 m north and
 *  the last "VII" at 41 m, a third of the text, as a centred line would), laid in the façade's own frame. Cut letters read dark: a multiplier on the stone. */
const INSCRIPTION = { text: 'IN·HONOREM·PRINCIPIS·APOST·PAVLVS·V·BVRGHESIVS·ROMANVS·PONT·MAX·AN·MDCXII·PONT·VII', half: 41, y0: FLOOR_Y + 29.6, y1: FLOOR_Y + 30.9 } as const;
let inscriptionTex: DataTexture | null = null;
function inscriptionSheet(): DataTexture {
  if (inscriptionTex) return inscriptionTex;
  const W = 8192, H = 160, cv = new OffscreenCanvas(W, H), g = cv.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff';
  g.font = '600 150px "Times New Roman", Times, serif';
  g.textBaseline = 'alphabetic';
  const words = INSCRIPTION.text.split('·');
  const gap = 34, widths = words.map((w) => g.measureText(w).width), total = widths.reduce((a, b) => a + b, 0) + gap * 2 * (words.length - 1);
  g.save();
  g.scale(W / total, 1);
  let x = 0;
  words.forEach((w, k) => {
    g.fillText(w, x, 140);
    x += widths[k];
    if (k < words.length - 1) {
      g.beginPath();
      g.arc(x + gap, 92, 9, 0, Math.PI * 2);
      g.fill();
      x += gap * 2;
    }
  });
  g.restore();
  const px = g.getImageData(0, 0, W, H).data, data = new Uint8Array(W * H * 4);
  for (let k = 0; k < W * H; k++) data[k * 4] = data[k * 4 + 1] = data[k * 4 + 2] = data[k * 4 + 3] = px[k * 4];
  const t = new DataTexture(data, W, H, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return (inscriptionTex = t);
}
function inscribed(n: V3): F {
  const p = positionWorld;
  // in the façade's frame: out of its face (dx), along it to the north (the reader's right: -z of the frame), up
  const c = onFacade(FACADE_F + FACADE_FWD, 0, 0), ox = onFacade(1, 0, 0, true), oz = onFacade(0, 0, 1, true);
  const rel = vec2(p.x.sub(c[0]), p.z.sub(c[2]));
  const out = rel.x.mul(ox[0]).add(rel.y.mul(ox[2])), south = rel.x.mul(oz[0]).add(rel.y.mul(oz[2]));
  const u = south.negate().add(INSCRIPTION.half).div(INSCRIPTION.half * 2), v = float(INSCRIPTION.y1).sub(p.y).div(INSCRIPTION.y1 - INSCRIPTION.y0);
  const facing = n.x.mul(ox[0]).add(n.z.mul(ox[2]));
  const inside = smoothstep(0.85, 0.95, facing).mul(step01(u)).mul(step01(v)).mul(smoothstep(-2.5, -2, out)).mul(smoothstep(4, 3.5, out));
  const letter = texture(inscriptionSheet(), vec2(clamp(u, 0, 1), clamp(v, 0, 1))).r;
  return float(1).sub(letter.mul(inside).mul(0.62));
}
const step01 = (t: F): F => smoothstep(-0.002, 0.0, t).mul(smoothstep(1.002, 1.0, t));

/** The capitals' acanthus (round three, b3): two rows of eight leaves round the bell, lobed and ribbed, their tips
 *  curling out, and the volutes' spirals over them; drawn in the column's own frame (its geometry: the giant order's
 *  bell from 24.23 to 26.97 m over its foot) as a tone (deep shade between the leaves, as DSC_6834 has them dark with
 *  soot) and a normal that bends round each leaf's swell, so the leaves take the light from any side. A pilaster
 *  carries the same leaves across its face. Drawn, not surveyed: a Corinthian capital's usual rhythm. */
function acanthus(): { tone: F; normal: V3 } {
  const pg = positionGeometry;
  const h = pg.y.sub(24.23);
  // round the bell by its angle (a column's geometry stands on its own axis; a pilaster's face, built out from x = 0
  // along z, takes about three leaves across from the same formula)
  const a = atan(pg.z, pg.x).mul(1.25);
  const sp = (2 * Math.PI * 1.25) / 8;
  const zone = smoothstep(-0.03, 0.03, h).mul(smoothstep(2.76, 2.7, h));
  const row = (shift: number, h0: number, L: number) => {
    const uu = fract(a.div(sp).sub(shift).add(0.5)).mul(2).sub(1);
    const v = h.sub(h0).div(L);
    const vc = clamp(v, 0, 1);
    const w = pow(max(sin(vc.mul(Math.PI * 0.85).add(0.2)), 0.001), 0.6).mul(0.9);
    const lobed = w.mul(abs(sin(vc.mul(Math.PI * 3.5))).mul(0.22).add(0.78));
    const e = fwidth(uu).mul(1.2).add(0.04);
    const inside = smoothstep(lobed.add(e), lobed.sub(e), abs(uu)).mul(smoothstep(-0.02, 0.02, v)).mul(smoothstep(1.06, 1.0, v));
    const groove = smoothstep(0.55, 0.95, sin(abs(uu).mul(2.2).sub(vc.mul(4)).mul(Math.PI * 2))).mul(inside).mul(smoothstep(0.15, 0.3, abs(uu)));
    const rib = smoothstep(0.09, 0.0, abs(uu)).mul(inside);
    const swell = uu.div(max(lobed, 0.2)).mul(inside);
    const curl = smoothstep(0.72, 0.98, v).mul(inside);
    return { inside, groove, rib, swell, curl };
  };
  const A = row(0, 0.04, 1.05), B = row(0.5, 0.42, 1.3);
  const leaf = max(A.inside, B.inside);
  // the volutes: a spiral under each horn of the abacus and a smaller one over each face, between the upper leaves
  const vu = fract(a.div(sp).add(0.5)).sub(0.5).mul(sp), vv = h.sub(2.28);
  const r = sqrt(vu.mul(vu).add(vv.mul(vv)));
  const spiral = smoothstep(0.32, 0.27, r).mul(smoothstep(0.55, 0.9, sin(atan(vv, vu).add(r.mul(Math.PI * 2 / 0.09)))));
  const scroll = smoothstep(0.32, 0.27, r).mul(float(1).sub(B.inside));
  const tone = float(0.58).add(leaf.mul(0.47)).add(scroll.mul(0.3)).sub(A.groove.add(B.groove).mul(0.22)).add(A.rib.add(B.rib).mul(0.06)).sub(spiral.mul(0.3)).sub(A.curl.add(B.curl).mul(0.08));
  // the swell round each leaf, across the bell (its tangent) and up at the curling tips
  const ng = normalWorldGeometry;
  const tangent = normalize(vec3(ng.z.negate(), 0, ng.x).add(vec3(0.0001, 0, 0)));
  const bend = tangent.mul(A.swell.mul(A.inside).add(B.swell.mul(B.inside.mul(float(1).sub(A.inside)))).mul(0.55)).add(vec3(0, 1, 0).mul(A.curl.add(B.curl).mul(0.5)));
  const view = cameraViewMatrix.mul(vec4(bend.mul(zone), 0)).xyz;
  return { tone: mix(float(1), tone, zone), normal: normalize(normalViewGeometry.add(view)) };
}

/** The sagrato's and the steps' paving (round three, b3: DSC_6834's steps pale and worn with dark joints, 166,164,162
 *  beside the ambo; at the descent's middle the sagrato read as a blank white plate): level faces in travertine slabs
 *  1.0 m along the axis by 1.6 m across breaking joint, each its own tone, worn paler where feet go; the risers in
 *  blocks about 2 m long, their joints faint, a little greyer than the treads. The joints fade where they are under a pixel or so. */
function paved(c: V3, n: V3): V3 {
  const p = positionWorld;
  const level = smoothstep(0.6, 0.85, n.y);
  const pz = p.z.div(1.0), prow = floor(pz), px = p.x.div(1.6).add(prow.mul(0.5));
  const pf = max(fwidth(pz), fwidth(px));
  const pj = max(smoothstep(0.95, 0.985, abs(fract(pz).sub(0.5)).mul(2)), smoothstep(0.972, 0.99, abs(fract(px).sub(0.5)).mul(2))).mul(float(1).sub(smoothstep(0.25, 0.6, pf)));
  const rq = p.x.div(2.0).add(hash(floor(p.y.div(0.17)).mul(3.1)));
  const rj = smoothstep(0.965, 0.99, abs(fract(rq).sub(0.5)).mul(2)).mul(float(1).sub(smoothstep(0.25, 0.6, fwidth(rq)))).mul(0.45);
  const slab = mix(hash(floor(rq).mul(7.3).add(floor(p.y.div(0.17)).mul(1.7))), hash(prow.mul(13.7).add(floor(px).mul(5.1))), level).sub(0.5);
  const wear = mx_noise_float(p.mul(vec3(0.35, 1, 0.35))).mul(0.5).add(mx_noise_float(p.mul(3.1)).mul(0.25));
  const joint = mix(rj, pj, level);
  // treads washed paler than the risers (his: the treads near white, the risers a step greyer)
  const face = mix(float(0.92), float(0.97), level);
  const broad = mx_noise_float(p.mul(0.08)).mul(0.06);
  return c.mul(face.add(slab.mul(0.16)).add(wear.mul(0.06).mul(level)).add(broad)).mul(float(1).sub(joint.mul(0.55)));
}

/** The façade's windows (round three, b3: in DSC_6834 the loggia's windows are glazed, white glazing bars in panes
 *  about 0.55 by 0.62 m, the glass grey with the overcast; the doors and the mezzanine's openings are dark inside).
 *  The opening's back faces turned to the square, from the loggia up, are glass and bars; the rest is a dark interior,
 *  never black. */
function facadeGlass(): Stone {
  const m = new MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0 });
  const p = positionWorld, n = normalize(normalWorld);
  const glazed = smoothstep(0.6, 0.9, n.z).mul(smoothstep(FLOOR_Y + 16.6, FLOOR_Y + 17.0, p.y));
  const gx = p.x.div(0.55), gy = p.y.div(0.62);
  const fw = max(fwidth(gx), fwidth(gy));
  const bw = float(0.11);
  const bars = max(smoothstep(float(1).sub(bw).sub(fw), float(1).sub(bw), abs(fract(gx).sub(0.5)).mul(2)), smoothstep(float(1).sub(bw.mul(0.9)).sub(fw), float(1).sub(bw.mul(0.9)), abs(fract(gy).sub(0.5)).mul(2)));
  const barShare = mix(bars, float(0.2), smoothstep(0.3, 0.8, fw));
  const pane = color(0x50565e).mul(mx_noise_float(p.mul(vec3(0.7, 0.4, 0.7))).mul(0.12).add(1));
  const colour = mix(color(0x2c2b2a), mix(pane, color(0xd2d0ca), barShare), glazed);
  m.roughnessNode = mix(float(0.7), mix(float(0.12), float(0.6), barShare), glazed);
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
// (round three, b3: at the last frame, his frame's camera, DSC_6834's wall field reads 136,116,99 and 121,105,92 where the
// island's read 144,132,121 and 152,143,133: the old patina 0x9c8a7c was too blue for his warm tan, the "mauve" the
// director saw. The patina is now less blue and a little darker; the shafts, which matched, are not touched.)
/** The façade (FACADE: 116 m across, its front 32.4 m west of the slab's middle (world z), its wall plane a few metres behind, from the portico's floor up):
 *  every flat face of it turned to the square carries the patina in part, the shafts (round) and the steps not. In
 *  DSC_6834 the wall field, the architrave, the frieze and the attic are all a warm grey well under the shafts'
 *  cream, not only where the bake finds them set back. */
const FACADE_FIELD = { z0: -40, z1: -31.5, half: 61, share: 0.7 } as const;
function travertine(o: { inscription?: boolean; carve?: boolean; paving?: boolean } = {}): { stone: Stone; shelter: F } {
  const m = new MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0 });
  const carved = o.carve ? acanthus() : null;
  if (carved) m.normalNode = carved.normal;
  const n = normalize(normalWorld);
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
  const block = hash(floor(along).add(row.mul(57))).sub(0.5).mul(near);
  const joint = max(smoothstep(0.93, 0.985, abs(fract(course).sub(0.5)).mul(2)), smoothstep(0.972, 0.994, abs(fract(along).sub(0.5)).mul(2))).mul(near);
  // broad patches of weather; the runs down what stands upright, narrow ones inside broad ones; and where the
  // rain washes it pale. (Four noises in all: the stone is most of the picture and is paid for on every pixel.)
  const patch = smoothstep(-0.35, 0.5, mx_noise_float(positionWorld.div(11)));
  const narrow = runs(0.5, 6.5), broad = runs(2.6, 15);
  const streak = narrow.mul(broad).mul(upright);
  // shut in from the sky: the reckoning (less on what lies level: a step's tread is washed), and anything that
  // faces down; the crust's edge is ragged, and below it the dirt runs down in narrow streaks
  const shelter = clamp(baked.mul(float(1).sub(top.mul(0.75))).add(under.mul(0.7)), 0, 1);
  const crust = clamp(shelter.mul(mx_noise_float(positionWorld.div(1.8)).mul(0.4).add(1)).sub(0.18), 0, 1);
  const drip = smoothstep(0.04, 0.3, baked).mul(float(1).sub(smoothstep(0.5, 0.9, crust))).mul(narrow).mul(upright);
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
  const field = smoothstep(FACADE_FIELD.z0 - 1, FACADE_FIELD.z0, positionWorld.z).mul(float(1).sub(smoothstep(FACADE_FIELD.z1, FACADE_FIELD.z1 + 1, positionWorld.z)))
    .mul(float(1).sub(smoothstep(FACADE_FIELD.half - 1, FACADE_FIELD.half, abs(positionWorld.x)))).mul(smoothstep(FLOOR_Y - 0.5, FLOOR_Y + 0.5, positionWorld.y))
    .mul(smoothstep(0.96, 0.995, n.z)).mul(float(1).sub(curved)).mul(FACADE_FIELD.share);
  c = mix(c, color(PATINA), max(smoothstep(0.005, 0.12, shelter).mul(0.85), field).mul(float(1).sub(top)).mul(stepsBelow));
  c = mix(c, color(0x948a80), drip.mul(0.15));
  c = mix(c, color(0x7a6a5d), smoothstep(0.55, 1, crust).mul(0.5));
  // (the paving below the portico's floor only: the sagrato, the steps, the façade's foot beside them)
  const paving = o.paving ? float(1).sub(stepsBelow) : null;
  c = c.mul(float(1).sub(joint.mul(paving ? mix(float(0.28), float(0.1), paving) : 0.28)));
  if (paving) c = mix(c, paved(c, n), paving);
  if (carved) c = c.mul(carved.tone);
  if (o.inscription) c = c.mul(inscribed(n));
  // the sky's light falls off with the shelter; and the key's shadow is looked up a little off the surface, which
  // keeps the shadow map's own grain off the upright faces
  // (round two) and the colonnade's aisles, the drum's recesses, the streets and the feet (the value range, above)
  m.aoNode = float(1).sub(shelter.mul(0.55)).mul(colonnadeOpen(positionWorld, n)).mul(drumOpen(positionWorld, n)).mul(standingOpen(positionWorld, n));
  m.receivedShadowPositionNode = positionWorld.add(n.mul(0.35));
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
type Variant = 'cotto' | 'coppi' | 'glass' | 'shutterGreen' | 'shutterBrown' | 'facadeStone' | 'capital' | 'facadeGlass';
/** Parts that take their own variant of their material (def.ts), by the part's name. */
export const PART_VARIANTS: Record<string, Variant> = {
  'basilica.facade.terrace': 'cotto',
  'context.roof': 'coppi',
  'context.front.glass': 'glass',
  'context.front.shutter.green': 'shutterGreen',
  'context.front.shutter.brown': 'shutterBrown',
  // round three, b3: the façade's near detail at the descent's last frame, and the sagrato's and the steps' paving
  // (one variant for the façade and the steps, one for the capitals of its columns and pilasters: each variant is a
  // pipeline compiled at mount, and the island must appear within 2 s)
  'basilica.facade': 'facadeStone',
  'basilica.steps': 'facadeStone',
  'basilica.facade.column': 'capital',
  'basilica.facade.pilaster': 'capital',
  'basilica.facade.opening': 'facadeGlass',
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
    facadeStone: travertine({ inscription: true, paving: true }).stone, capital: travertine({ carve: true }).stone, facadeGlass: facadeGlass(),
  };
  if (hour === 'evening') {
    const light = floods();
    for (const [k, v] of Object.entries(extra)) v.material.emissiveNode = k === 'glass' ? vec3(1.0, 0.72, 0.4).mul(0.06) : v.colour.mul(light);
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
