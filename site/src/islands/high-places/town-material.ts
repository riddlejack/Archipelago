// What a Hallstatt house is made of, drawn from the mesh's own measures (uv in metres along the wall and up it):
// rendered walls with windows by the storey, boarded gables, slate or shingle in courses. One material for the
// fitted town and the buildings modelled by hand. Per vertex: `part` (0 rendered wall, 1 boarded gable wall,
// 2 roof, 3 roof edge and soffit, 4 boathouse or shed, 5 dressed stone, 6 plain: no windows) and `tint` (the wall's
// or the roof's own colour, linear).
import * as THREE from 'three/webgpu';
import { abs, attribute, float, floor, fract, max, mix, mx_noise_float, normalWorld, positionWorld, smoothstep, step, uv, vec2, vec3 } from 'three/tsl';
import { srgb, type Env } from './light';

const STOREY = 2.85;
const BAY = 2.9;

export function townMaterial(env: Env) {
  const part = attribute('part', 'float');
  const tint = attribute('tint', 'vec3');
  // the house's habit: x 0 rendered to the eaves, 1 boarded above the ground floor; y 1 a timber gallery to each
  // upper floor; z the timber's own shade
  const habit = attribute('habit', 'vec3');
  const m = uv(); // metres
  const is = (k: number) => float(1).sub(smoothstep(0.4, 0.6, abs(part.sub(k))));

  // a window to the bay and the storey: glass, a pale frame, shutters on some houses
  const bay = vec2(fract(m.x.div(BAY)).sub(0.5).mul(BAY), fract(m.y.div(STOREY)).mul(STOREY).sub(1.55));
  const house = floor(m.x.div(BAY)).add(floor(m.y.div(STOREY)).mul(7.0));
  const glassBox = step(abs(bay.x), 0.46).mul(step(abs(bay.y), 0.62));
  const frameBox = step(abs(bay.x), 0.56).mul(step(abs(bay.y), 0.72));
  const bars = max(step(abs(bay.x), 0.035), step(abs(bay.y.sub(0.12)), 0.035));
  const shutterBox = step(abs(abs(bay.x).sub(0.83)), 0.25).mul(step(abs(bay.y), 0.68));
  const tall = step(1.2, m.y); // none in the plinth
  const sky = mix(vec3(0.03, 0.045, 0.06), env.uSky.mul(0.5), smoothstep(-0.6, 0.6, bay.y).mul(0.6));
  const pane = mix(sky, vec3(0.75, 0.74, 0.7), bars);
  const grain = mx_noise_float(positionWorld.mul(vec3(2.2, 0.5, 2.2))).mul(0.5).add(0.5);
  const render = tint.mul(mix(0.9, 1.03, grain)).mul(mix(0.82, 1.0, smoothstep(0.0, 1.6, m.y))); // damp at the foot
  const shutter = mix(srgb(0x3f5a3a), srgb(0x5a4030), step(0.5, fract(house.mul(0.37)))).mul(mix(0.8, 1.0, fract(m.y.div(0.11))));
  // boards: upright, a hand wide, weathered unevenly
  const board = fract(m.x.div(0.17));
  const boards = (c: any) => c.mul(mix(0.72, 1.0, smoothstep(0.0, 0.12, board))).mul(mix(0.82, 1.08, mx_noise_float(vec2(floor(m.x.div(0.17)), m.y.mul(0.6))).mul(0.5).add(0.5)));
  const timber = mix(srgb(0x4a382a), srgb(0x7a6048), habit.z);
  const upper = step(STOREY + 0.25, m.y).mul(habit.x);
  let wall: any = mix(render, boards(timber), upper);
  wall = mix(wall, shutter, shutterBox.mul(tall).mul(step(0.35, fract(tint.x.mul(91.7)))).mul(float(1).sub(upper)));
  wall = mix(wall, vec3(0.78, 0.77, 0.73), frameBox.mul(tall));
  wall = mix(wall, pane, glassBox.mul(tall));
  // a gallery along each upper floor: a rail of turned balusters under a dark hand-rail, the floor's edge below it
  const lift = fract(m.y.div(STOREY)).mul(STOREY);
  const rail = step(STOREY + 0.2, m.y).mul(step(lift, 1.02)).mul(habit.y);
  const balusters = mix(0.45, 1.0, step(0.35, fract(m.x.div(0.14))));
  const railCol = timber.mul(0.8).mul(mix(balusters, 1.0, max(step(0.9, lift), step(lift, 0.12))));
  wall = mix(wall, railCol, rail);

  const gable = boards(tint);
  const shed = boards(mix(srgb(0x6d5a48), srgb(0x8b7a66), grain));

  // courses of slate or shingle, a third of a metre deep, each slate its own shade
  const course = fract(m.y.div(0.3));
  const slateId = vec2(floor(m.x.div(0.24).add(floor(m.y.div(0.3)).mul(0.5))), floor(m.y.div(0.3)));
  const each = mx_noise_float(slateId.mul(3.7)).mul(0.5).add(0.5);
  const roof = tint.mul(mix(0.78, 1.12, each)).mul(mix(0.66, 1.0, smoothstep(0.0, 0.22, course)));

  const stoneBlock = vec2(floor(m.x.div(0.62).add(floor(m.y.div(0.34)).mul(0.5))), floor(m.y.div(0.34)));
  const joint = smoothstep(0.0, 0.07, fract(m.y.div(0.34))).mul(smoothstep(0.0, 0.05, fract(m.x.div(0.62).add(floor(m.y.div(0.34)).mul(0.5)))));
  const stone = tint.mul(mix(0.84, 1.08, mx_noise_float(stoneBlock.mul(2.3)).mul(0.5).add(0.5))).mul(mix(0.74, 1.0, joint));

  let albedo: any = wall;
  albedo = mix(albedo, gable, is(1));
  albedo = mix(albedo, roof, is(2));
  albedo = mix(albedo, tint.mul(0.55), is(3));
  albedo = mix(albedo, shed, is(4));
  albedo = mix(albedo, stone, is(5));
  albedo = mix(albedo, tint, is(6));
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  mat.colorNode = env.shade(albedo, normalWorld);
  return mat;
}

/** A small mesh builder in the slab's frame: flat-shaded faces with metres for uv, a part and a tint each. */
export class Build {
  pos: number[] = [];
  nor: number[] = [];
  uvs: number[] = [];
  part: number[] = [];
  tint: number[] = [];
  habit: number[] = [];

  /** A flat polygon (convex, counter-clockwise seen from outside), uv from two axes in its plane. */
  face(pts: THREE.Vector3[], part: number, colour: THREE.Color, uAxis?: THREE.Vector3, origin?: THREE.Vector3) {
    if (pts.length < 3) return;
    const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0])).normalize();
    const u = (uAxis ?? (Math.abs(n.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n))).clone().normalize();
    const v = new THREE.Vector3().crossVectors(n, u).normalize();
    const o = origin ?? pts[0];
    const put = (p: THREE.Vector3) => {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
      const d = new THREE.Vector3().subVectors(p, o);
      this.uvs.push(d.dot(u), d.dot(v));
      this.part.push(part);
      this.tint.push(colour.r, colour.g, colour.b);
      this.habit.push(0, 0, 0.5);
    };
    for (let i = 1; i < pts.length - 1; i++) { put(pts[0]); put(pts[i]); put(pts[i + 1]); }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('part', new THREE.Float32BufferAttribute(this.part, 1));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 3));
    g.setAttribute('habit', new THREE.Float32BufferAttribute(this.habit, 3));
    g.computeBoundingSphere();
    return g;
  }
}
