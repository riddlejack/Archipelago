// What a car's lacquer, chrome and glass mirror: not the open sky alone but the street it stands in. The road, the kerb and a
// row of cars over the way, house fronts up to a skyline, and only then the sky. Each is a plane or two that a ray is met with
// by arithmetic, lit by the sun, the sky and the street's own lamps, so it costs no picture and no second drawing.
import * as THREE from 'three/webgpu';
import { pmremTexture } from 'three/tsl';
import {
  abs, clamp, dot, exp, float, floor, fract, fwidth, max, min, mix, nodeObject, oneMinus, positionWorld, sin, smoothstep, step, vec3,
} from './nodes';
import { indoors, lampHeads, lampLight } from './lamplight';
import type { Sky } from './sky';
import { cityShare } from './probe';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Where the walls stand, by the car: across it, along it, metres to each side and how high; and the point's own place in the car. */
export interface Setting { left: N; ahead: N; /** left distance, left height, right distance, right height */ walls: N; at: N; tar: N }

/** One up to `lo`, nothing from `hi` on. */
export const drop = (hi: N, lo: N, v: N): N => oneMinus(smoothstep(lo, hi, v));
const hash = (v: N): N => fract(sin(v.mul(127.1)).mul(43758.5453));

/** The light that comes from direction d onto the point being shaded, as seen in something this rough. */
export function street(sky: Sky, s: Setting, d: N, rough: N, heaven: N): N {
  const side = dot(d, s.left).toVar(), on = side.sign().toVar(), y = max(s.at.y, 0.02).toVar();
  const D = max(mix(s.walls.z, s.walls.x, step(0, side)).sub(s.at.x.mul(on)), 0.4).toVar(), H = mix(s.walls.w, s.walls.y, step(0, side)).toVar();
  const run = dot(d, s.ahead).toVar(), tw = min(D.div(max(abs(side), 1e-3)), 400).toVar(), soft = rough.mul(rough).mul(0.9).add(0.004).toVar();
  // along the wall, in the world's own metres, so that the houses stand still while the car goes by
  const along = dot(positionWorld, s.ahead).add(run.mul(tw)).toVar(), rise = y.add(d.y.mul(tw)).toVar();
  const sun = max(sky.sunDir.y, 0), key = sky.key.div(Math.PI);

  // the road, darker under the car itself, and paler past the kerb
  const tg = y.div(max(d.y.negate(), 1e-3)).toVar(), reach = abs(side).mul(tg).toVar(), g = positionWorld.add(d.mul(min(tg, 60))).toVar();
  const out = max(max(reach.add(s.at.x.mul(on)).sub(s.at.w), abs(s.at.z.add(run.mul(tg))).sub(2.3)), 0);
  const near = oneMinus(exp(out.mul(-3.5))).mul(0.93).add(0.07);
  const kerb = smoothstep(-0.15, 0.15, reach.sub(D.sub(2.6))).mul(step(D, 40));
  const road = mix(s.tar, vec3(0.27, 0.262, 0.25), kerb).mul(key.mul(sun).mul(0.55).add(sky.around(float(1)).mul(0.85)).mul(near).add(lampLight(g, float(0)))).toVar();

  // the fronts over the way: each house its own colour, windows in rows, shops along the foot of them
  const fuzz = clamp(fwidth(along).mul(0.9).add(tw.mul(soft)), 0.02, 40).toVar(), lot = along.div(7.6).add(on.mul(13)).toVar(), house = hash(floor(lot)).toVar();
  const wall = mix(mix(vec3(0.42, 0.37, 0.30), vec3(0.24, 0.13, 0.09), step(0.45, house)), vec3(0.50, 0.49, 0.46), step(0.72, house)).toVar();
  const crisp = drop(1.6, 0.25, fuzz).toVar();
  const bay = fract(along.div(2.5)).toVar(), storey = fract(rise.div(3.3)).toVar(), e = min(fuzz.mul(0.4), 0.3).add(0.02);
  const box = (v: N, a: number, b: number): N => smoothstep(float(a).sub(e), float(a).add(e), v).mul(drop(float(b).add(e), float(b).sub(e), v));
  const pane = mix(float(0.22), box(bay, 0.28, 0.72).mul(box(storey, 0.30, 0.78)), crisp).toVar();
  const room = hash(floor(along.div(2.5)).add(floor(rise.div(3.3)).mul(17)).add(on.mul(3))), shop = drop(3.7, 3.3, rise).toVar(), lit = hash(floor(along.div(5)).add(on.mul(7)));
  const facing = max(dot(sky.sunDir, s.left).mul(on.negate()), 0), light = key.mul(facing).mul(0.55).add(sky.around(float(0)).mul(0.8)).toVar();
  const at = positionWorld.add(d.mul(tw));
  // no two rooms are lit alike: some by one lamp, the ceiling most, and a sash across the pane
  const glow = hash(room.mul(91)), dim = glow.mul(glow).mul(0.85).add(0.12).mul(mix(float(1), smoothstep(0.22, 0.8, storey).mul(0.75).add(0.4).mul(oneMinus(box(storey, 0.525, 0.55).mul(0.85))).mul(oneMinus(box(bay, 0.49, 0.51).mul(step(0.5, house)).mul(0.8))), crisp));
  const front = mix(wall.mul(light.add(lampLight(at, rise))), sky.around(float(0.6)).mul(0.10).add(vec3(1, 0.72, 0.42).mul(step(0.62, room)).mul(indoors).mul(dim)), pane.mul(oneMinus(shop))).toVar();
  // a lit ceiling, and below it shelves and people in the way
  const goods = mix(float(0.65), mix(hash(floor(along.div(0.55)).add(floor(rise.div(0.42)).mul(31))).mul(0.55).add(0.12), float(1.35), smoothstep(1.7, 2.3, rise)), drop(0.5, 0.12, max(fuzz, fwidth(rise))));
  const window = box(fract(along.div(5)), 0.08, 0.92).mul(smoothstep(0.35, 0.6, rise)).mul(drop(3.1, 2.8, rise));
  front.assign(mix(front, mix(wall.mul(light).mul(0.5), sky.around(float(0.4)).mul(0.13).add(mix(vec3(1, 0.80, 0.55), vec3(0.85, 0.93, 1), step(0.7, lit)).mul(step(0.35, lit)).mul(indoors).mul(goods).mul(3.2)), window.mul(mix(float(0.7), float(1), crisp))), shop));

  // cars at the kerb over there
  const tc = max(D.sub(3.4), 0.5).div(max(abs(side), 1e-3)), ac = dot(positionWorld, s.ahead).add(run.mul(tc)), yc = y.add(d.y.mul(tc)), car = fract(ac.div(5.9)), who = hash(floor(ac.div(5.9)).add(on.mul(5)));
  const top = mix(float(0.92), float(1.42), smoothstep(0.16, 0.36, car).mul(drop(0.86, 0.66, car))), fc = clamp(fwidth(ac).mul(0.5).add(tc.mul(soft)), 0.02, 3);
  const body = smoothstep(0.04, 0.10, car).mul(drop(0.97, 0.90, car)).mul(drop(top.add(fc), top.sub(fc), yc)).mul(step(9, D)).mul(step(D, 26)).mul(step(0.18, who)).toVar();
  const coach = mix(vec3(who.mul(who).mul(0.4)), sky.around(float(0.7)).mul(0.12), smoothstep(0.86, 0.98, yc)).mul(light.add(sky.around(float(0.5)).mul(0.4)).add(lampLight(at, float(1)))).mul(smoothstep(0.0, 0.5, yc));

  const skyline = H.mul(house.mul(0.3).add(0.8)).toVar(), blur = max(fuzz.mul(0.8), 0.08);
  const standing = mix(front, coach, body), built = drop(skyline.add(blur), skyline.sub(blur), rise).mul(step(0.5, H));
  const over = mix(heaven, standing, built), low = drop(soft.mul(1.2).add(0.002), soft.mul(-1.2).sub(0.002), rise.div(max(tw, 1)));
  return mix(over, mix(road, coach, body.mul(step(0, yc))), low).add(lampHeads(positionWorld, d, y, tw).mul(drop(0.4, 0.1, rough)));
}

/** The sky and the bare ground as something this rough mirrors them: the scene's own environment, whichever it is by then. */
class HeavenNode extends THREE.TempNode {
  constructor(private readonly dir: N, private readonly rough: N) { super('vec3'); }
  static get type(): string { return 'HeavenNode'; }
  setup(builder: N): N { return builder.environmentNode ? pmremTexture(builder.environmentNode.value, this.dir, this.rough) : vec3(0.3); }
}
export const heaven = (dir: N, rough: N): N => nodeObject(new HeavenNode(dir, rough));

/** Stands in for the scene's environment in a material: three asks it for light from a direction at a roughness. */
class StreetNode extends THREE.TempNode {
  constructor(private readonly sky: Sky, private readonly setting: () => Setting) { super('vec3'); }
  static get type(): string { return 'StreetNode'; }
  setup(builder: N): N {
    const dir = builder.context.getUV(this, builder), rough = builder.context.getTextureLevel(this), env = builder.environmentNode;
    const heaven = env ? pmremTexture(env.value, dir, rough) : vec3(0.3);
    // what falls on a dull surface from all round is much the same with the houses in it
    if (rough.isConstNode || rough.node?.isConstNode) return heaven;
    // lacquer is what one judges a car by: it mirrors a little more than its due
    // the street itself is in the scene's environment where it has been drawn (probe.ts), and need not be made up
    return mix(street(this.sky, this.setting(), dir.toVar(), rough, heaven), heaven, cityShare(positionWorld)).mul(mix(float(1), float(1.5), drop(0.3, 0.1, rough)));
  }
}
export const streetLight = (sky: Sky, setting: () => Setting): N => nodeObject(new StreetNode(sky, setting));
