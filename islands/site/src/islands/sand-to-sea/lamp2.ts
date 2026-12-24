// The lighthouse at night (`?lamp2=1`, on by default since his yes to it that evening; Jack, November 30, 2026: "let's fix the lighthouse at night", then,
// of the first build, which lit it as in his edited long exposure: "we shouldn't just match the exposure of the lighthouse
// alone"). It is lit as in his two last plain frames, mallorca-20250406-015 and 016, whose dusk the arrival's hold has
// (sky, sea and rock): the tower ten times the headland's rock under the one exposure, the house three times.
//  - the tower's shaft runs from 168 185 202 on its left to 76 97 125 at its right edge: the afterglow from behind and 45
//    degrees left of his camera (bearing 272; the sun had set at 287), as a wrapped cosine; the drum 134 144 158, the
//    house's ashlar 86 89 95, the kiosk 128 149 172, the terrace wall 75 78 84
//  - the star: over the sky it adds about 1.2 exp(-r / 15 px) + 0.17 exp(-r / 27 px) in linear light (4096 px pixels, 16.5
//    to a metre at the tower), amber, the white only at the lamp itself; its rays stand about 20 degrees apart (18: the
//    points of a nine-bladed lens)
// `?lamp2=2` adds the long exposure's gathering, over the whole frame (descent-seam.ts: the exposure rises 1.4 times while
// the trails draw; 013's sky, sea and middle slopes). In 013 his edit also lifts the headland and the buildings on it
// about a stop more than its sky, which is not copied.
// Estimated: where each ray stands (nine are read off his sky, the rest filled in at 20 degrees), their lengths, and
// the shade side's colour (his right edge, which the sky's blue shares).
import * as THREE from 'three/webgpu';
import { atan, color, dot, exp, float, floor, fract, max, mix, normalLocal, positionLocal, sin, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { TslNode } from '../types';

/** on by default since Jack's yes to A (November 30, 2026: "approve across the board"); `?lamp2=0` is the island before it */
const MODE = typeof location !== 'undefined' ? (new URLSearchParams(location.search).get('lamp2') ?? '1') : '1';
/** the lighthouse as in his plain frames 015 and 016, under the island's own exposure */
export const LAMP2 = MODE === '1' || MODE === '2';
/** and the whole island's exposure rising while the trails draw, toward 013's (`?lamp2=2`; `&lampgain=` the rise) */
export const EXPOSE: number = MODE === '2' ? Number(new URLSearchParams(location.search).get('lampgain') ?? 1.4) : 1;

/** Each lighthouse material's gain at the dusk (its own colour times the light below times this, as emission). */
const GAIN: Record<string, [number, number, number]> = {
  tower: [0.21, 0.277, 0.382], render: [0.139, 0.203, 0.267], ashlar: [0.167, 0.182, 0.243], stone: [0.12, 0.13, 0.17], cream: [0.45, 0.65, 1.15],
  dome: [0.07, 0.054, 0.045], rubble: [0.119, 0.15, 0.263], flags: [0.072, 0.086, 0.14], gravel: [0.072, 0.086, 0.14], tiles: [0.09, 0.1, 0.15], roof: [0.09, 0.1, 0.15],
};
/** the terraces' own */
const WALLS = new Set(['stone', 'rubble', 'flags', 'gravel']);
/** toward the afterglow in the plan's frame (x is bearing 45, z bearing 135): bearing 272, 20 degrees up */
const GLOW = (() => {
  const a = ((272 - 45) * Math.PI) / 180, e = (20 * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
})();

/** Light the lighthouse's own materials by the long exposure: `k` 0 (day) to 1 (his frame). */
export function exposeLighthouse(mats: Record<string, THREE.Material>) {
  const k = uniform(0);
  const hl = dot(normalLocal.normalize(), vec3(GLOW.x, GLOW.y, GLOW.z)).mul(0.5).add(0.5);
  const s = smoothstep(0.42, 0.86, hl).mul(hl.mul(hl)).mul(1.6);
  // the low blocks at its right stand in the house's lee and are dim in his frame (100 to 130 where the house is 170)
  const lee = mix(float(1), float(0.3), smoothstep(7.2, 10, positionLocal.z))
    .mul(mix(float(1), float(0.1), smoothstep(14.5, 18, positionLocal.z))); // (and none by the car park: the burst there stays as it is)
  // and the terraces' walls fall off toward their foot, where our hill is darker than his: 1 at the house's terrace
  // (172.8 m), a half at the road, nothing under its slab
  const tier = float(0.1).add(smoothstep(167.2, 168, positionLocal.y).mul(0.4)).add(smoothstep(168.4, 172.2, positionLocal.y).mul(0.5));
  const lightOf = (shade: [number, number, number]): TslNode => mix(vec3(...shade), vec3(1, 1, 1), s).mul(lee);
  const tower = lightOf([0.17, 0.25, 0.3]), rest = lightOf([0.3, 0.34, 0.38]), walls = lightOf([0.72, 0.76, 0.8]).mul(tier);
  for (const [name, g] of Object.entries(GAIN)) {
    const m = mats[name] as THREE.MeshStandardNodeMaterial | undefined;
    if (!m) continue;
    const own: TslNode = m.colorNode ?? color(m.color);
    const gathered = own.mul(name === 'tower' ? tower : WALLS.has(name) ? walls : rest).mul(vec3(...g)).mul(k);
    m.emissiveNode = m.emissiveNode ? (m.emissiveNode as TslNode).add(gathered) : gathered;
  }
  return k;
}

/** The rays' bearings in the frame, degrees anticlockwise from its right, read off his sky from 11 to 180, and the rest
 *  at 20 degrees on; each a share of the halo's length. */
const RAY_FIRST = 11.5, RAYS = 18;

/** The star's light on the flare's card, for `d` 0 at its middle and 1 at its half side (0.0425 of the distance off:
 *  14.3 m, 236 of his pixels, at his tripod). */
export function starNode(strength: TslNode): TslNode {
  const p = uv().sub(0.5).mul(2);
  const d = p.length();
  const r = d.mul(236); // his pixels
  const th = atan(p.y, p.x).sub((RAY_FIRST * Math.PI) / 180);
  const turn = th.div((Math.PI * 2) / RAYS);
  const which = floor(turn.add(0.5)).add(RAYS).mod(RAYS);
  const len = fract(sin(which.mul(12.9898).add(3.7)).mul(43758.5453)); // each ray's own length
  const lean = fract(sin(which.mul(78.233).add(1.3)).mul(24634.634)).sub(0.5).mul(0.3); // and not quite evenly set
  const off = fract(turn.add(0.5)).sub(0.5).sub(lean); // -0.5 to 0.5 across the ray's share
  const ray = exp(off.mul(off).mul(-34)).sub(0.31);
  const q = p.mul(vec2(236, 320)).length(); // (the lamp's own burn is wider than it is tall)
  const core = exp(q.mul(q).div(-17 * 17)).mul(3.2); // the lamp behind the glass: white, amber at the panes' edges
  const halo = exp(r.div(-15)).mul(1.2).add(exp(r.div(-27)).mul(0.17))
    .mul(mix(float(1), float(0.8), smoothstep(0.2, 0.7, p.y.div(d.add(1e-4))))); // (less of it above the lamp than beside it)
  const rays = exp(r.div(mix(float(13), float(21), len)).negate()).mul(0.3).mul(ray).mul(smoothstep(24, 44, r));
  const light = max(halo.add(rays), 0).mul(smoothstep(1.0, 0.72, d));
  const tint = mix(vec3(1, 0.58, 0.41), vec3(1, 0.74, 0.62), smoothstep(40, 110, r));
  return tint.mul(light).add(mix(vec3(1, 0.9, 0.7), vec3(1, 0.5, 0.16), smoothstep(5, 20, q)).mul(core)).mul(strength);
}
