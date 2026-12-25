// Lamps hidden round the feet of great monuments, that throw light up their walls after dark (floodlight.py says where such a one stands,
// how broad and how high it is, and in what colour it is lit). Nothing is asked of the graphics card by day.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, abs, clamp, cos, dot, exp, float, length, max, mix, normalize, oneMinus, renderGroup, smoothstep, sqrt, step, uniform, uniformArray, vec2, vec3 } from './nodes';
import { indoors } from './lamplight';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface Lit { x: number; z: number; r: number; y: number; high: number; tone: string }

const MOST = 12, WARM = new THREE.Color('#ffca88');
const where = Array.from({ length: MOST }, () => new THREE.Vector4()), tone = Array.from({ length: MOST }, () => new THREE.Vector4());
const whereN = (uniformArray as N)(where, 'vec4').setGroup(renderGroup), toneN = (uniformArray as N)(tone, 'vec4').setGroup(renderGroup), many = uniform(0, 'int').setGroup(renderGroup) as N;

/** The monuments of the world one is in. */
export function floodlit(list: Lit[]): void {
  many.value = Math.min(MOST, list.length);
  list.slice(0, MOST).forEach((q, i) => {
    const c = new THREE.Color(q.tone);
    where[i].set(q.x, q.y, q.z, q.r);
    tone[i].set(c.r, c.g, c.b, q.high);
  });
}

/** How bright lamps at the foot of a wall `high` metres tall make it `up` metres above them. */
const wash = (m: N, out: N, side: N, along: N, up: N, high: N, mast: N): N => {
  // a lamp stands before the wall a third as far off as that is high, on the ground: it meets the foot squarely and the top at a slant, so that every ledge and carving there
  // stands out by what lies under it; what looks up gets nothing
  // (a television tower carries its own, all the way up)
  const back = max(high.mul(mix(float(0.34), float(1.3), mast)), 3).toVar(), h = max(up, 0).div(back).toVar(), way = normalize(vec3(out.x.mul(step(0.05, side)), h.negate().sub(0.25), out.y.mul(step(0.05, side)))).toVar();
  const meets = max(dot(m, way), 0).toVar();
  // others stand close under it, one every few metres: tongues of light that run together higher up
  const each = clamp(high.mul(0.16), 3.2, 11).toVar(), near = exp(max(up, 0).div(each).mul(-1.1)).toVar(), tongue = abs(cos(along.div(each).mul(Math.PI))).pow(3).toVar();
  return meets.div(h.mul(h).mul(0.16).add(1)).mul(0.85).add(tongue.mul(near).mul(side).mul(0.9)).add(0.03);
};

/** What their lamps throw on a wall at p that faces n0, carved so that it looks along n1. Multiply by the colour of the wall. */
export const flood = (p0: N, n0: N, n1: N): N => (Fn as N)(() => {
  const sum = vec3(0).toVar();
  If(many.greaterThan(0).and(indoors.greaterThan(0)), () => {
    const p = vec3(p0).toVar(), n = vec3(n0).toVar(), m = vec3(n1).toVar(), side = sqrt(max(oneMinus(n.y.mul(n.y)), 0)).toVar();
    const out = n.xz.div(max(side, 0.05)).toVar(), along = dot(p.xz, vec2(out.y.negate(), out.x)).toVar();
    Loop({ start: 0, end: many, type: 'int' }, ({ i }: { i: N }) => {
      const w = whereN.element(i).toVar(), c = toneN.element(i).toVar(), up = p.y.sub(w.y).toVar();
      If(length(p.xz.sub(w.xz)).lessThan(w.w).and(up.greaterThan(-1.5)).and(up.lessThan(c.w.add(3))), () => {
        const mast = smoothstep(90, 200, c.w).toVar();
        sum.addAssign(c.rgb.mul(wash(m, out, side, along, up, c.w, mast)).mul(mast.mul(0.8).add(1)).mul(smoothstep(-0.1, 0.5, up)));
      });
    });
    sum.mulAssign(indoors.mul(0.42));
  });
  return sum;
})();

/** The same for a church or a castle among the houses, which knows its own foot and height. */
export const footlights = (p: N, n0: N, n1: N, up0: N, high0: N): N => {
  const n = vec3(n0).toVar(), up = float(up0).toVar(), high = clamp(high0, 9, 60).toVar(), side = sqrt(max(oneMinus(n.y.mul(n.y)), 0)).toVar(), out = n.xz.div(max(side, 0.05)).toVar();
  return vec3(WARM.r, WARM.g, WARM.b).mul(wash(vec3(n1), out, side, dot(p.xz, vec2(out.y.negate(), out.x)), up, high, float(0))).mul(smoothstep(-0.1, 0.5, up)).mul(indoors.mul(0.36));
};
