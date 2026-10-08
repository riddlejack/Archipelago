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
import { MeshStandardNodeMaterial, type Material, type Node } from 'three/webgpu';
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
  positionWorld,
  sin,
  smoothstep,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { DOME_ALONG, FLOOR_Y, SLAB } from './frame';
import { OVAL_RIM_Y, STEPS_FOOT_Y } from './levels';
import { OVAL } from './published';
import type { MaterialId } from './types';
import { FRONT, gustsHere, windClicks, windTime } from './wind';

export type Hour = 'palm' | 'evening' | 'morning' | 'noon';

/** Site coordinates in the engine's world for this island's slab (def.ts siteToWorld): x = -south, z = along less the slab's middle. */
const WORLD_Z0 = -(SLAB.a0 + SLAB.a1) / 2;
const w = (along: number, south: number, y: number) => vec3(-south, y, along + WORLD_Z0);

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

/** Tivoli travertine as it stands in Rome: ashlar in courses about a metre high, each block its own tone; pale
 *  where the rain washes it, grey in the runs below every ledge, and black where the rain never comes (under the
 *  cornices, in the capitals' leaves, in the niches), which is where the stone keeps its soot. Coloured from Jack's
 *  frame of the lower order on Palm Sunday (DSC_6834, overcast): shafts about 193,192,191, walls 181,174,169, the
 *  entablature's underside 125,111,99, the capitals 97,88,80, under a balcony 58,45,34. `shelter` is the model's
 *  own reckoning of where that is (occlusion.ts), with the surface's facing for the parts it does not cover. */
/** The travertine's patina where it is set back: DSC_6834's walls between the columns. */
const PATINA = 0xa18b78;
function travertine(): { stone: Stone; shelter: F } {
  const m = new MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0 });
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
  c = mix(c, color(PATINA), smoothstep(0.005, 0.12, shelter).mul(float(1).sub(top)).mul(stepsBelow).mul(0.85));
  c = mix(c, color(0x948a80), drip.mul(0.15));
  c = mix(c, color(0x7a6a5d), smoothstep(0.55, 1, crust).mul(0.5));
  c = c.mul(float(1).sub(joint.mul(0.28)));
  // the sky's light falls off with the shelter; and the key's shadow is looked up a little off the surface, which
  // keeps the shadow map's own grain off the upright faces
  m.aoNode = float(1).sub(shelter.mul(0.55));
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
  return stone(m, color(SETTS).mul(tone));
}
/** The setts' albedo: DSC_7159's mid grey, a little cool. */
const SETTS = 0x787b7e;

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

/** Parts that take their own variant of their material (def.ts), by the part's name. */
export const PART_VARIANTS: Record<string, 'cotto' | 'coppi'> = { 'basilica.facade.terrace': 'cotto', 'context.roof': 'coppi' };

/** The island's materials for an hour, and the variants some parts take by name (PART_VARIANTS). */
export function makeMaterials(hour: Hour, wind?: { down: [number, number]; gust: number }): { byId: Record<MaterialId, Material>; variants: Record<'cotto' | 'coppi', Material> } {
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
    plaster: plain(hour === 'evening' ? 0x6f665a : 0xc9ad84, 0.92),
    opening: plain(0x101216, 0.35),
    water: plain(0x5f8796, 0.12),
    strata: plain(0x5a4c40, 0.95),
    garden: plain(0x3d4a34, 0.95),
  };
  const extra: Record<'cotto' | 'coppi', Stone> = { cotto: tile('cotto'), coppi: tile('coppi') };
  if (hour === 'evening') {
    const light = floods();
    for (const v of Object.values(extra)) v.material.emissiveNode = v.colour.mul(light);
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
  return { byId: out, variants: { cotto: extra.cotto.material, coppi: extra.coppi.material } };
}
