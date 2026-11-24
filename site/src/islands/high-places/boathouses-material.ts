// What the water's edge is made of, drawn from each face's own measures (uv in metres): weathered boards with
// their seams, grain and knots; shingle in courses and corrugated sheet; dressed stone in blocks with its joints,
// run-off and the dark of the waterline; round timber; the quay's paving. One material for the whole edge.
// Per vertex: `part` (below), `tint` (linear), `habit` (x how silvered the wood is, y the eave's height over the
// wall's foot, z the piece's own seed).
//
// Seams, gaps, laps, joints and arrises are bands and ramps repeated along the face's metres, box-filtered over
// the pixel's footprint (tsl-helpers.ts, town-material.ts), so from above and far off they grey to their share of
// the face instead of flickering as the orbit drifts (Jack, October 8, on the coastline's flicker).
// A shade given to each board, shingle or block by its cell fades to the mean once the cells shrink under a
// pixel. Rows staggered by a random amount are staggered instead by a few fixed phases chosen by filtered bands,
// so every coordinate a filter sees is continuous. All of it is built outside any If().
import * as THREE from 'three/webgpu';
import { abs, attribute, clamp, dot, float, floor, fract, fwidth, max, min, mix, normalWorld, positionWorld, sin, smoothstep, step, uv, vec2, vec3 } from 'three/tsl';
import { filteredPulsePeriodic } from '../tsl-helpers';
import type { TslNode } from '../types';
import { srgb, type Env } from './light';

import { cellContrast, filteredRampPeriodic } from './town-material';

/** the quay's top as the yard's gravel (before his review of the hallstatt-town branch, H4); default the road's asphalt */
const QUAY_GRAVEL = typeof location !== 'undefined' && new URLSearchParams(location.search).get('quay') === 'gravel';
const QUAY_EDGE_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('quayedge') === 'old' ? 1 : 0;

/** 1 upright boards, 2 shingle, 4 corrugated sheet, 5 dressed stone, 6 plain, 7 planks lying along u, 8 round
 *  timber, 10 the quay's paving, 11 glass, 12 the pebbles under the water at the wall's foot */
export const PART = { BOARD: 1, SHINGLE: 2, SHEET: 4, STONE: 5, PLAIN: 6, PLANK: 7, PILE: 8, PAVE: 10, GLASS: 11, PEBBLE: 12 } as const;

const hash = (p: TslNode) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453));

/** A row's stagger out of a few fixed phases (fractions of the period along u), one to each row of height `rh` in
 *  turn: each phase's pattern is weighted by a filtered band selecting its rows. */
/** A line's width as drawn: its own `w` metres, widened to about a pixel and a half while the pixel is small beside
 *  the period it repeats in (so a seam reads as a crisp line from the tripod, as it did), and back to `w` as the
 *  period comes down toward a pixel (so far off the pattern greys to its true share and nothing flickers). The
 *  band is still box-filtered at whatever width it is given. */
function lineWidth(w: number, footprint: TslNode, period: number, from = 0.3, to = 0.85): TslNode {
  return mix(footprint.mul(1.4).add(w), float(w), smoothstep(from, to, footprint.div(period)));
}

function staggered(phases: number[], rh: number, v: TslNode, pattern: (phase: number) => TslNode): TslNode {
  const n = phases.length;
  let out: TslNode = float(0);
  phases.forEach((ph, i) => { out = out.add(pattern(ph).mul(filteredPulsePeriodic(i * rh, (i + 1) * rh, v, n * rh))); });
  return out;
}

export function edgeMaterial(env: Env) {
  const part = attribute('part', 'float');
  const tint = attribute('tint', 'vec3');
  const habit = attribute('habit', 'vec3');
  const m = uv();
  const p = positionWorld;
  const is = (k: number) => float(1).sub(step(0.5, abs(part.sub(k))));
  const fu = fwidth(m.x), fv = fwidth(m.y);
  const fw = max(fu, fv);
  const seed = habit.z;

  // boards a hand wide: `a` across them, `b` along. Each its own shade; a dark seam; grain in long streaks; knots;
  // silvered where the weather reaches, brown under the eave; damp and green at the foot.
  const boards = (a: TslNode, b: TslNode, fa: TslNode, under: TslNode, foot: TslNode) => {
    const BW = 0.155;
    const along = a.add(seed.mul(31.0 * BW)); // metres across the boards, each piece starting at its own place
    const id = floor(along.div(BW));
    const each = hash(vec2(id, floor(seed.mul(57.0))));
    const eachK = mix(float(0.5), each, cellContrast(fa.div(BW)));
    const far = float(1).sub(smoothstep(0.3, 0.85, fa.div(BW)));
    // the seam: about a centimetre and a third of dark at each board's edge
    const sw = lineWidth(0.013, fa, BW);
    const seam = filteredPulsePeriodic(0, sw, along.add(sw.mul(0.5)), BW);
    const grain = env.n(vec2(a.mul(21.0).add(id.mul(1.7)), b.mul(1.25).add(each.mul(9.0)))).r;
    const knot = smoothstep(0.84, 0.9, env.n(vec2(a.mul(19.0).add(id.mul(3.3)), b.mul(7.5))).b);
    const blotch = env.n(vec2(a, b).mul(0.33).add(seed.mul(40.0))).g;
    const silver = mix(srgb(0x74776f), srgb(0xa5a69d), eachK);
    const amt = clamp(habit.x.mul(mix(0.3, 1.0, under)).mul(mix(0.6, 1.25, blotch)), 0, 1);
    let c: TslNode = mix(tint.mul(mix(0.74, 1.2, eachK)), silver, amt);
    c = c.mul(mix(0.78, 1.1, grain)).mul(mix(float(1), float(0.6), knot.mul(far)));
    c = mix(c, c.mul(vec3(0.5, 0.6, 0.46)), foot.mul(0.85));
    return c.mul(mix(float(1), float(0.36), seam)).mul(mix(float(0.95), float(1), far));
  };
  const drop = habit.y.sub(m.y); // metres under the eave
  const wallBoards = boards(m.x, m.y, fu, smoothstep(0.05, 1.0, drop), float(1).sub(smoothstep(0.0, 0.75, m.y.add(env.n(m.mul(1.4)).a.mul(0.3)))));
  const planks = boards(m.y, m.x, fv, float(1), float(0));

  // shingle: courses a hand and a half deep, each shingle its own width's shade, the butt's shadow on the course
  // below; the courses break joint over three phases
  const CH = 0.21, SWD = 0.13;
  const PH = [0, 0.37, 0.71];
  const row = floor(m.y.div(CH));
  const rowPhase = mix(mix(float(PH[0]), float(PH[1]), step(0.5, fract(row.div(3)).mul(3))), float(PH[2]), step(1.5, fract(row.div(3)).mul(3)));
  const sEach = mix(float(0.5), hash(vec2(floor(m.x.div(SWD).add(rowPhase)), row)), cellContrast(max(fu.div(SWD), fv.div(CH))));
  const gw = lineWidth(0.014, fu, SWD);
  const sGap = staggered(PH, CH, m.y, (ph) => filteredPulsePeriodic(0, gw, m.x.add(gw.mul(0.5)).add(ph * SWD), SWD));
  const butt = filteredRampPeriodic(0.7 * CH, CH, m.y, CH);
  const moss = smoothstep(0.55, 0.82, env.n(m.mul(0.45).add(seed.mul(13.0))).g);
  let shingle: TslNode = tint.mul(mix(0.7, 1.22, sEach)).mul(mix(0.86, 1.1, env.n(vec2(m.x.mul(3.0), m.y.mul(0.45))).r));
  shingle = shingle.mul(mix(float(1), float(0.5), butt)).mul(mix(float(1), float(0.6), sGap));
  shingle = mix(shingle, srgb(0x4c5a30).mul(mix(0.5, 0.9, sEach)), moss.mul(0.45));

  // corrugated sheet: ribs down the slope, the sheets' laps, rust coming down from them (the ribs are a sine, which
  // fades to its own mean as it shrinks under a pixel)
  const RIB = 0.1;
  const rFar = float(1).sub(smoothstep(0.25, 0.7, fu.div(RIB)));
  const rib = sin(m.x.mul((Math.PI * 2) / RIB)).mul(0.5).add(0.5);
  const lapV = filteredPulsePeriodic(0, lineWidth(0.016, fv.mul(0.54), 1.9, 0.15, 0.5), m.y, 1.9);
  const lapU = filteredPulsePeriodic(0, lineWidth(0.016, fu.mul(0.54), 0.9, 0.15, 0.5), m.x, 0.9);
  const rust = smoothstep(0.56, 0.84, env.n(vec2(m.x.mul(1.3).add(seed.mul(9.0)), m.y.mul(0.22))).b);
  let sheet: TslNode = tint.mul(mix(float(0.91), mix(float(0.66), float(1.16), rib), rFar)).mul(mix(0.9, 1.08, env.n(m.mul(0.8)).g));
  sheet = mix(sheet, srgb(0x5c4332).mul(mix(0.7, 1.0, mix(float(0.5), rib, rFar))), rust.mul(0.55));
  sheet = sheet.mul(mix(float(1), float(0.55), max(lapV, lapU.mul(0.6))));

  // dressed stone: courses a foot high, each block its own length's tone and warmth, pillowed to its joints, the
  // joints dark; rain's run-off down from the coping. The courses break joint over four phases.
  const SH = 0.34, SL = 0.78;
  const SPH = [0, 0.43, 0.81, 0.24];
  const sr = floor(m.y.div(SH));
  const q4 = fract(sr.div(4)).mul(4);
  const srPhase = mix(mix(mix(float(SPH[0]), float(SPH[1]), step(0.5, q4)), float(SPH[2]), step(1.5, q4)), float(SPH[3]), step(2.5, q4));
  const bid = vec2(floor(m.x.div(SL).add(srPhase)), sr);
  const keep = cellContrast(max(fu.div(SL), fv.div(SH)));
  const bEach = mix(float(0.5), hash(bid), keep), bWarm = mix(float(0.5), hash(bid.add(3.7)), keep);
  const jFar = float(1).sub(smoothstep(0.3, 0.9, fw.div(SH)));
  // joints a couple of centimetres wide, along the courses and between the blocks
  const jw = lineWidth(0.019, fw.mul(0.72), SH, 0.22, 0.65);
  const jH = filteredPulsePeriodic(0, jw, m.y.add(jw.mul(0.5)), SH);
  const jU = staggered(SPH, SH, m.y, (ph) => filteredPulsePeriodic(0, jw, m.x.add(jw.mul(0.5)).add(ph * SL), SL));
  const joint = jH.add(jU).sub(jH.mul(jU));
  // each block's upper arris catches the sky, its lower one lies in the joint's shadow
  const arrisTop = filteredRampPeriodic(SH - 0.05, SH - 0.012, m.y, SH);
  const arrisBot = float(1).sub(filteredRampPeriodic(0.012, 0.07, m.y, SH));
  const relief = env.n(m.mul(5.0).add(bEach.mul(20.0))).b, fine = env.n(m.mul(23.0)).a;
  const tooled = env.n(vec2(m.x.mul(2.5).add(bEach.mul(7.0)), m.y.mul(46.0))).g;
  const run = smoothstep(0.55, 0.85, env.n(vec2(m.x.mul(0.9), m.y.mul(0.12))).r);
  let stone: TslNode = tint.mul(mix(0.68, 1.16, bEach)).mul(mix(vec3(1.07, 1.0, 0.88), vec3(0.93, 1.0, 1.06), bWarm));
  stone = stone.mul(mix(0.84, 1.1, relief)).mul(mix(0.9, 1.07, fine)).mul(mix(float(1), mix(float(0.9), float(1.08), tooled), jFar));
  stone = stone.mul(mix(float(1), float(1.16), arrisTop)).mul(mix(float(1), float(0.76), arrisBot));
  stone = mix(stone, tint.mul(0.24), joint).mul(mix(float(1), float(0.7), run.mul(0.7)));

  // round timber: grain up it, checks, the head bleached
  const pg = env.n(vec2(m.x.mul(28.0).add(seed.mul(50.0)), m.y.mul(1.1))).r;
  const check = smoothstep(0.8, 0.86, env.n(vec2(m.x.mul(55.0), m.y.mul(0.45).add(seed.mul(20.0)))).g);
  let pile: any = mix(tint, srgb(0x9a9b92), smoothstep(0.5, 1.9, p.y).mul(habit.x)).mul(mix(0.68, 1.16, pg)).mul(mix(float(1), float(0.55), check));

  // the quay's top: the ground's own yard, so the two read as one from above
  const grit = env.n(p.xz.mul(3.1)).b;
  const patch = env.n(p.xz.mul(0.011)).g.mul(0.4).add(env.n(p.xz.mul(0.05).add(3.7)).r.mul(0.6));
  // (the yard's gravel is gone from the town: his review of the hallstatt-town branch, H4, "the gray, kind of grainy
  // texture ... so it matches up with the road". The quay's top is the lakeside road's asphalt, as the street mesh's
  // (ground.ts paving), running to the concrete edge, as on Seestraße toward Lahn (Commons, 2019). `?quay=gravel`: before)
  const asphaltBlot = env.n(p.xz.mul(0.13).add(7.7));
  const pave = QUAY_GRAVEL
    ? mix(srgb(0x8f8a7c), srgb(0xb3ac9c), grit).mul(mix(0.85, 1.0, patch)).mul(mix(0.84, 1.1, env.n(p.xz.mul(13.0)).a)).mul(mix(0.9, 1.06, env.n(p.xz.mul(1.3)).r))
    : mix(srgb(0x5b5c5a), srgb(0x71706b), smoothstep(0.3, 0.75, asphaltBlot.r)).mul(mix(0.94, 1.05, asphaltBlot.g)).mul(mix(0.95, 1.04, env.n(p.xz.mul(1.7).add(3.1)).b));

  // the bank's pebbles through clear shallow water: pale, each a few fingers across, greener and dimmer as it deepens
  const pb = env.n(p.xz.mul(17.0)), pb2 = env.n(p.xz.mul(5.0).add(4.1));
  const pebble = mix(srgb(0x86877a), srgb(0xb4b3a4), smoothstep(0.3, 0.7, pb.r)).mul(mix(0.84, 1.08, pb2.g)).mul(mix(float(0.85), float(1), smoothstep(0.35, 0.5, pb.b)))
    .mul(mix(vec3(0.82, 0.9, 0.84), vec3(0.4, 0.58, 0.52), smoothstep(0.0, 0.25, p.y.negate())));

  const plain = tint.mul(mix(0.9, 1.07, env.n(m.mul(9.0)).g));
  let albedo: any = plain;
  albedo = mix(albedo, wallBoards, is(PART.BOARD));
  albedo = mix(albedo, shingle, is(PART.SHINGLE));
  albedo = mix(albedo, sheet, is(PART.SHEET));
  albedo = mix(albedo, stone, is(PART.STONE));
  albedo = mix(albedo, planks, is(PART.PLANK));
  albedo = mix(albedo, pile, is(PART.PILE));
  // (THE QUAY'S EDGE, boathouses.ts: the grime of the water's run along its inland edge, as the streets' own; uv v is
  // the metres to it, 0 under `?quayedge=old`'s far quads, where it reads as before)
  albedo = mix(albedo, QUAY_GRAVEL ? pave : pave.mul(mix(float(0.84), float(1), max(smoothstep(0.0, 0.35, m.y), float(QUAY_EDGE_OLD)))), is(PART.PAVE));
  // the waterline: everything that stands in the lake is dark and a little green for a hand or two above it
  const lap = p.y.add(env.n(p.xz.mul(2.3)).r.mul(0.14));
  const wet = float(1).sub(smoothstep(0.03, 0.3, lap));
  albedo = mix(albedo, albedo.mul(vec3(0.4, 0.5, 0.38)), wet.mul(0.9));
  albedo = mix(albedo, pebble, is(PART.PEBBLE));
  // under an eave the wall is in its shadow
  const ao = mix(float(1), mix(float(0.58), float(1), smoothstep(0.0, 0.6, drop)), is(PART.BOARD));
  const glass = mix(vec3(0.02, 0.03, 0.04), (env.uSky as any).mul(0.45), smoothstep(0.0, 0.7, m.y).mul(0.6));
  // one-sided: the kit winds every face outward (from the piece's inside), so a roof's underside never fights its
  // top for the depth from far off
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  mat.colorNode = mix(env.shadeTown(albedo, normalWorld, ao, undefined, min(is(PART.SHINGLE).add(is(PART.SHEET)), 1)), glass, is(PART.GLASS));
  return mat;
}
