// What is let into a pavement: steel hatches over cellars, gratings that a railway breathes through, lids of cast iron; and the dirt
// that gathers round the foot of whatever stands on it.
import * as THREE from 'three/webgpu';
import {
  abs, atan, attribute, cameraPosition, cos, float, floor, fract, length, max, mix, normalize, oneMinus, positionGeometry, select, sin, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3, vec4,
} from './nodes';
import { quad, still } from './instances';
import { lampLight } from './lamplight';
import { noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export const enum Iron { hatch, vent, box, valve }
/** Half its size in metres: along the street, and across it. */
export const HALF: Record<Iron, [number, number]> = { [Iron.hatch]: [0.72, 0.62], [Iron.vent]: [1.5, 0.62], [Iron.box]: [0.30, 0.22], [Iron.valve]: [0.13, 0.13] };
export interface Sheet { x: number; y: number; z: number; yaw: number; nx: number; nz: number; kind: Iron; seed: number }
export interface Foot { x: number; y: number; z: number; r: number; seed: number }

export function sheets(list: Sheet[]): THREE.Mesh {
  const geo = quad(list.length, { at: [list.flatMap((h) => [h.x, h.y, h.z, h.yaw]), 4], lie: [list.flatMap((h) => [h.nx, h.nz, h.kind, h.seed]), 4], big: [list.flatMap((h) => HALF[h.kind]), 2] });
  geo.setIndex([0, 2, 1, 0, 3, 2]); // face up
  const m = new THREE.MeshStandardNodeMaterial({ alphaTest: 0.5 });
  m.userData.snow = 'paved';
  const at = attribute('at', 'vec4') as N, lie = attribute('lie', 'vec4') as N, half = attribute('big', 'vec2') as N, n = normalize(vec3(lie.x, 1, lie.y)), cs = cos(at.w), sn = sin(at.w), q = positionGeometry.xy.mul(half) as N;
  const x = q.x.mul(cs).add(q.y.mul(sn)), z = q.y.mul(cs).sub(q.x.mul(sn)), w = at.xyz.add(vec3(x, x.mul(lie.x).add(z.mul(lie.y)).negate(), z)), d = cameraPosition.sub(w);
  m.positionNode = select(length(d).lessThan(90), w.add(n.mul(0.01)).add(d.mul(0.006)), vec3(0, -1e4, 0));
  const p = varying(q) as N, h = varying(half) as N, kind = varying(lie.z) as N, seed = varying(lie.w) as N, is = (k: number): N => step(abs(kind.sub(k)), 0.5);
  const far = varying(length(d)) as N, close = smoothstep(14, 4, far) as N, rim = max(abs(p.x).sub(h.x), abs(p.y).sub(h.y)).negate() as N, r = length(p) as N;
  const rust = texture(noiseTexture(), p.div(1.3).add(seed.mul(17))) as N, fine = texture(noiseTexture(), p.div(0.31).add(seed.mul(5))) as N;
  // a hatch: two leaves of plate rolled with little lozenges, that lie across each other
  const cell = vec2(p.x.add(p.y), p.x.sub(p.y)).div(0.042), odd = fract(floor(cell.x).add(floor(cell.y)).mul(0.5)).mul(2), c = fract(cell).sub(0.5), t = mix(c, c.yx, step(0.5, odd));
  const lozenge = smoothstep(0.02, -0.02, abs(t.x).mul(3.4).add(abs(t.y)).sub(0.42)).mul(close), leaf = smoothstep(0.004, 0.009, abs(p.x)), frame = step(rim, 0.045), hinge = smoothstep(0.003, 0.007, abs(rim.sub(0.045)));
  const hatch = mix(vec3(0.125, 0.122, 0.118), vec3(0.085, 0.060, 0.042), smoothstep(0.40, 0.80, rust.r).mul(0.6)).mul(mix(float(0.78), float(1.45), lozenge)).mul(fine.b.mul(0.4).add(0.8)).mul(leaf.mul(0.75).add(0.25)).mul(hinge.mul(0.7).add(0.3));
  // a grating: bars on edge a finger apart, tied across, and the dark under them
  const bar = smoothstep(0.17, 0.12, abs(fract(p.y.div(0.032)).sub(0.5))), tie = smoothstep(0.09, 0.06, abs(fract(p.x.div(0.10)).sub(0.5))), up = mix(float(0.36), max(bar, tie), smoothstep(12, 5, far)), panel = smoothstep(0.012, 0.02, abs(abs(p.x).sub(0.5))), sides = step(rim, 0.03);
  const flat = smoothstep(0.8, 0.3, varying(normalize(d).y)); // seen aslant the bars stand before each other, and one looks at their sides and not into the pit
  const vent = mix(mix(vec3(0.006, 0.006, 0.007), vec3(0.062, 0.058, 0.053), flat), vec3(0.115, 0.108, 0.10).mul(fine.b.mul(0.5).add(0.7)), max(up.mul(panel), sides).max(oneMinus(panel)));
  // cast iron, chequered; or a small round one with a cross on it
  const chk = abs(fract(p.div(0.036)).sub(0.5)), cast = max(smoothstep(0.36, 0.30, max(chk.x, chk.y)), step(rim, 0.022)).mul(smoothstep(0.002, 0.005, abs(rim.sub(0.024))));
  const box = mix(vec3(0.030, 0.027, 0.024), mix(vec3(0.095, 0.090, 0.084), vec3(0.082, 0.056, 0.038), smoothstep(0.45, 0.7, rust.r)), mix(float(0.6), cast, close));
  const ring = max(smoothstep(0.012, 0.009, abs(r.sub(0.10))), smoothstep(0.014, 0.010, abs(atan(p.y, p.x).mul(2).sin().mul(r)))), valve = mix(vec3(0.034, 0.030, 0.026), vec3(0.092, 0.084, 0.076), mix(float(0.6), ring, close));
  const metal = hatch.mul(is(Iron.hatch)).add(vent.mul(is(Iron.vent))).add(box.mul(is(Iron.box))).add(valve.mul(is(Iron.valve))).mul(seed.mul(0.35).add(0.82)) as N;
  m.colorNode = vec4(metal, select(kind.greaterThan(2.5), step(r, 0.128), float(1)));
  m.emissiveNode = metal.mul(lampLight(varying(w)));
  // each has sunk or tipped by its own hair
  m.normalNode = transformNormalToView(normalize(varying(n).add(vec3(seed.sub(0.5).mul(0.03), 0, fract(seed.mul(7)).sub(0.5).mul(0.03))).add(vec3(rust.g.sub(0.5), 0, rust.b.sub(0.5)).mul(is(Iron.hatch).mul(0.09)))));
  m.roughnessNode = mix(float(0.80), float(0.60), smoothstep(0.62, 0.42, rust.r).mul(is(Iron.vent).mul(-0.6).add(1))).add(frame.mul(0.05));
  m.metalnessNode = float(0.12);
  const mesh = still(geo, m);
  mesh.receiveShadow = true;
  return mesh;
}

/** Dirt and damp round the foot of a post, where brooms and shoes do not come. */
export function feet(list: Foot[]): THREE.Mesh {
  const geo = quad(list.length, { at: [list.flatMap((h) => [h.x, h.y, h.z, h.r]), 4], who: [list.map((h) => h.seed), 1] });
  geo.setIndex([0, 2, 1, 0, 3, 2]);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const at = attribute('at', 'vec4') as N, q = positionGeometry.xy.mul(at.w.mul(2.6).add(0.10)) as N, w = at.xyz.add(vec3(q.x, 0.006, q.y)), d = cameraPosition.sub(w), p = varying(q) as N, foot = varying(at.w) as N, seed = varying(attribute('who', 'float')) as N;
  m.positionNode = select(length(d).lessThan(45), w.add(d.mul(0.004)), vec3(0, -1e4, 0));
  const n = texture(noiseTexture(), p.div(0.9).add(seed.mul(13))) as N, off = length(p).sub(foot).div(foot.mul(1.6).add(0.10)) as N;
  // (it takes light away and has none of its own: a colour here would shine when the eye is open for the night)
  m.colorNode = vec4(vec3(0), oneMinus(smoothstep(0, float(0.55).add(n.b.mul(0.5)), off)).mul(0.58).mul(n.g.mul(0.5).add(0.7)).mul(smoothstep(45, 25, varying(length(d)))));
  const mesh = still(geo, m);
  mesh.renderOrder = -1;
  return mesh;
}
