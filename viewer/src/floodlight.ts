// Lamps hidden round the feet of great monuments, that throw light up their walls after dark (floodlight.py says where such a one stands,
// how broad and how high it is, and in what colour it is lit). Nothing is asked of the graphics card by day.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, abs, clamp, cos, dot, exp, float, length, max, mix, oneMinus, renderGroup, smoothstep, sqrt, uniform, uniformArray, vec2, vec3 } from './nodes';
import { lampStrength } from './lamplight';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface Lit { x: number; z: number; r: number; y: number; high: number; tone: string }

const MOST = 12;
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

/** What their lamps throw on a wall at p that faces n0, carved so that it looks along n1. Multiply by the colour of the wall. */
export const flood = (p0: N, n0: N, n1: N): N => (Fn as N)(() => {
  const sum = vec3(0).toVar();
  If(many.greaterThan(0).and(lampStrength.greaterThan(0)), () => {
    const p = vec3(p0).toVar(), n = vec3(n0).toVar(), m = vec3(n1).toVar(), side = sqrt(max(oneMinus(n.y.mul(n.y)), 0)).toVar();
    // from below and a little before the wall: what looks down over a lamp is brightest, the top of a ledge gets none, and what is carved throws it up or down
    const falls = clamp(side.mul(0.72).sub(m.y.mul(0.85)), 0.015, 1.1).toVar(), along = dot(p.xz, vec2(n.z.negate(), n.x).div(max(side, 0.05))).toVar();
    Loop({ start: 0, end: many, type: 'int' }, ({ i }: { i: N }) => {
      const w = whereN.element(i).toVar(), c = toneN.element(i).toVar(), up = p.y.sub(w.y).toVar();
      If(length(p.xz.sub(w.xz)).lessThan(w.w).and(up.greaterThan(-1.5)).and(up.lessThan(c.w.add(3))), () => {
        // one lamp every few metres: bright tongues that run together higher up. A second row on the ledges keeps the upper storeys lit
        const h = max(up, 0).div(c.w).toVar(), each = clamp(c.w.mul(0.16), 3.2, 11).toVar(), tongue = abs(cos(along.div(each).mul(Math.PI))).pow(3).toVar();
        const near = exp(max(up, 0).div(each).mul(-0.9)).toVar(), much = mix(float(0.40), float(1), exp(h.mul(-3.5))).mul(mix(float(1), tongue.mul(1.7).add(0.35), near.mul(side)));
        sum.addAssign(c.rgb.mul(much).mul(smoothstep(-0.1, 0.5, up)));
      });
    });
    sum.mulAssign(falls.mul(lampStrength).mul(0.42));
  });
  return sum;
})();
