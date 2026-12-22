// What the Salzbergbahn and the place at its top are made of: galvanised and painted steel, the stair's grating,
// the stations' concrete, glass, the cars' paint. One material, chosen per vertex by `part` (PART below), coloured
// by `tint` (linear), with uv in metres along the face (town-material.ts Build).
//
// As the town's (town-material.ts): every repeated pattern is box-filtered over the pixel's footprint, so a grating
// or a formwork joint finer than a pixel greys to its share of the face instead of flickering as the orbit drifts.
// The stair's treads are 0.2 m apart up a 570 m flight: from the lake each is a pixel or two, and a tread's top
// lit and its underside dark would stripe and crawl; so a STEP face takes the flight's own light (its normal eased
// to the sky's) as its treads shrink toward a pixel, and only close to does each tread show its own faces.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, clamp, dot, float, floor, fract, fwidth, length, max, mix, mx_noise_float, normalize, normalWorld, positionWorld, pow, sin, smoothstep, step, uv, vec3 } from 'three/tsl';
import { filteredPulsePeriodic } from '../tsl-helpers';
import type { TslNode } from '../types';
import { srgb, type Env } from './light';

/** 0 paint, 1 galvanised steel, 2 grating, 3 glass, 4 concrete, 5 rail head, 6 a stair's tread, 7 dark (the inside
 *  of a station, a shadowed underside), 8 the skywalk's deck plate, 9 corrugated sheet (the top station's roofs; its
 *  ribs run along v, down the fall), 10 sawn timber (fences, a stair's edging), 11 concrete inside a hall lit by its
 *  own lamps, 12 corrugated sheet the same (a hall's ceiling), 13 a lamp (a fluorescent tube, its own light) */
export const PART = { PAINT: 0, STEEL: 1, GRATE: 2, GLASS: 3, CONCRETE: 4, RAIL: 5, STEP: 6, DARK: 7, PLATE: 8, SHEET: 9, TIMBER: 10, INSIDE: 11, INSIDE_SHEET: 12, LAMP: 13 } as const;

let flatDeck: boolean | null = null;
const deckFlat = () => (flatDeck ??= typeof location !== 'undefined' && new URLSearchParams(location.search).get('deck') === 'flat');

export function steelMaterial(env: Env, side: THREE.Side = THREE.DoubleSide) {
  const part = attribute('part', 'float');
  const tint = attribute('tint', 'vec3');
  const m = uv();
  const u = m.x, v = m.y;
  const fu = fwidth(u), fv = fwidth(v);
  const fw = max(fu, fv);
  const is = (k: number) => float(1).sub(step(0.5, abs(part.sub(k))));
  // how much a fine pattern keeps: all of it while its cells span a few pixels, none once a pixel spans them
  const keep = (cell: number) => float(1).sub(smoothstep(cell * 0.3, cell, fw));

  // galvanised steel: the zinc's dull mottle and its streaks of weather down the face
  const mottle = mx_noise_float(positionWorld.mul(vec3(1.3, 0.4, 1.3))).mul(0.5).add(0.5);
  const steel = tint.mul(mix(float(1), mix(0.84, 1.08, mottle), keep(0.6)));
  // a grating of flat bars, 3.4 cm apart one way and 10 cm the other: the gaps show the dark below
  const barsU = filteredPulsePeriodic(0, 0.009, u, 0.034), barsV = filteredPulsePeriodic(0, 0.012, v, 0.1);
  const grateCover = clamp(barsU.add(barsV).sub(barsU.mul(barsV)).add(0.18), 0, 1);
  const grate = mix(srgb(0x1c1e1f), tint, grateCover);
  // concrete in its formwork: lifts 1.2 m tall, panels 2.4 m wide, a cloud of tone over the face
  const cloud = mx_noise_float(positionWorld.mul(0.35)).mul(0.5).add(0.5);
  const joints = filteredPulsePeriodic(0, 0.025, v, 1.2).add(filteredPulsePeriodic(0, 0.02, u, 2.4));
  const concrete = tint.mul(mix(0.88, 1.06, cloud)).mul(float(1).sub(clamp(joints, 0, 1).mul(0.22)));
  // the rail's head, worn bright where the wheels run
  const head = smoothstep(0.6, 0.9, normalWorld.y);
  const rail = mix(tint, srgb(0xb9bcbd), head);
  // the skywalk's plate: pale, with its welded seams every 1.5 m. Seen from its own deck it was one flat sheet of
  // grey (the proxy's walk 4): now each panel a tone of its own, the weather's mottle over a metre or so, the
  // anti-slip coat's grit close to (gone to its mean once a pixel spans it), dirt gathered a few centimetres either
  // side of each seam. `?deck=flat` as before.
  const seams = filteredPulsePeriodic(0, 0.012, u, 1.5).add(filteredPulsePeriodic(0, 0.012, v, 1.5));
  let plate: TslNode = tint.mul(mix(0.93, 1.03, cloud)).mul(float(1).sub(clamp(seams, 0, 1).mul(0.3)));
  if (!deckFlat()) {
    const panel = fract(sin(floor(u.div(1.5)).mul(12.9898).add(floor(v.div(1.5)).mul(78.233))).mul(43758.5453));
    const weather = mx_noise_float(positionWorld.mul(vec3(1.1, 1.1, 1.1))).mul(0.5).add(0.5);
    const grit = mx_noise_float(positionWorld.mul(45)).mul(0.5).add(0.5);
    const dirt = filteredPulsePeriodic(0, 0.06, u.add(0.024), 1.5).add(filteredPulsePeriodic(0, 0.06, v.add(0.024), 1.5));
    plate = tint.mul(mix(0.9, 1.04, cloud)).mul(mix(0.94, 1.03, panel)).mul(mix(0.92, 1.04, weather))
      .mul(mix(float(1), mix(0.88, 1.07, grit), keep(0.04)))
      .mul(float(1).sub(clamp(seams, 0, 1).mul(0.35))).mul(float(1).sub(clamp(dirt, 0, 1).mul(0.07)));
  }

  // corrugated sheet: a rib every 177 mm across the fall (the shadowed flank of each a band of darker sheet), a lap
  // every 2.5 m down it, weathering in streaks down the fall; the ribs grey to their mean once under ~3 pixels
  const ribs = filteredPulsePeriodic(0, 0.075, u, 0.177);
  const laps = filteredPulsePeriodic(0, 0.03, v, 2.5);
  const streak = mx_noise_float(vec3(u.mul(2.2), v.mul(0.15), 0.5)).mul(0.5).add(0.5);
  const sheet = tint.mul(mix(float(0.93), mix(1.04, 0.8, ribs), keep(0.5))).mul(float(1).sub(laps.mul(0.25)))
    .mul(mix(0.9, 1.05, streak));
  // sawn timber, weathered: its grain along u, a board's tone of its own
  const grain = mx_noise_float(vec3(u.mul(0.6), v.mul(14), 1.5)).mul(0.5).add(0.5);
  const timber = tint.mul(mix(float(1), mix(0.8, 1.1, grain), keep(0.08)));

  let albedo: TslNode = tint;
  albedo = mix(albedo, sheet, is(PART.SHEET));
  albedo = mix(albedo, timber, is(PART.TIMBER));
  albedo = mix(albedo, steel, is(PART.STEEL));
  albedo = mix(albedo, grate, is(PART.GRATE));
  albedo = mix(albedo, concrete, is(PART.CONCRETE).add(is(PART.INSIDE)));
  albedo = mix(albedo, sheet, is(PART.INSIDE_SHEET));
  albedo = mix(albedo, rail, is(PART.RAIL));
  albedo = mix(albedo, grate, is(PART.STEP));
  albedo = mix(albedo, plate, is(PART.PLATE));
  albedo = mix(albedo, srgb(0x0e1113), is(PART.GLASS));

  // the treads' light: their own faces close to, the flight's (the sky's way up) once a tread is under ~4 pixels
  const footprint = length(fwidth(positionWorld));
  const far = smoothstep(0.012, 0.05, footprint).mul(is(PART.STEP));
  const n = normalize(mix(normalWorld, vec3(0, 1, 0), far));
  // the inside of a station or a shadowed underside: a little of the sky only
  let lit: TslNode = env.shade(albedo, n).mul(mix(float(1), float(0.35), is(PART.DARK)));
  // (F1, the proxy's walk of November 7: the top station's hall "a flat black void". The photograph from the track,
  // 2014: its hall grey under rows of fluorescent tubes, lit in daylight. Inside, a face takes the tubes' even white
  // light and a quarter of the day's; a tube is its own light)
  const inside = is(PART.INSIDE).add(is(PART.INSIDE_SHEET));
  lit = mix(lit, albedo.mul(vec3(0.6, 0.6, 0.57)).add(lit.mul(0.25)), inside);
  lit = mix(lit, tint.mul(2.4), is(PART.LAMP));

  // glass gives back the sky, more of it the flatter it is seen (Schlick's falloff from a 4 % reflectance)
  const view = normalize(cameraPosition.sub(positionWorld));
  const cosI = abs(dot(normalWorld, view));
  const fres = float(0.04).add(float(0.96).mul(pow(float(1).sub(cosI), 5))).mul(0.85).add(0.1);
  const sky = (env.uSky as TslNode).mul(fres);
  const mat = new THREE.MeshBasicNodeMaterial({ side });
  mat.colorNode = mix(lit, lit.add(sky), is(PART.GLASS));
  return mat;
}

/** The skywalk's wire mesh between its posts: see-through, a fine square mesh close to, a faint grey veil far off
 *  (the wires' share of the panel, filtered, as the panel's opacity). */
export function meshInfillMaterial(env: Env) {
  const m = uv();
  const wiresU = filteredPulsePeriodic(0, 0.003, m.x, 0.05), wiresV = filteredPulsePeriodic(0, 0.003, m.y, 0.05);
  const cover = clamp(wiresU.add(wiresV).sub(wiresU.mul(wiresV)), 0, 1);
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
  mat.colorNode = env.shade(srgb(0x8d9396), normalWorld);
  // (a veil of at least 12 %: the mesh's wires are finer than a pixel from anywhere but the deck.) At most 1: past it
  // the blend took more than all of the frame behind (1.6 x the wire over -0.6 x the trees), so the wires close to
  // drew as dark blue lines with magenta fringes over the yellow beech (the proxy's walk 4, the deck's foot).
  mat.opacityNode = clamp(cover.mul(1.6), 0.12, 1);
  return mat;
}
