// Sand to sea island, the worm toy: sand in the air. Two sets of soft sprites in the manner of the crests' veil
// (dust.ts): each sprite's whole flight is a function of the sequence's clock and its own seed, so any moment can be
// held and both backends draw the same thing.
//  - the billow: puffs at each stroke of the thumper, dust hopping on the trembling sand, the rim's dust sliding in,
//    and the two ground-hugging rings that roll out from the breach and from the dive, in the veil's tone;
//  - the pour: sand coming off the lip and the plates as the body rises, falling at a real grain's rate (which is
//    what makes 130 m of worm read as 130 m).
import * as THREE from 'three/webgpu';
import {
  cameraPosition, cos, dot, float, instancedBufferAttribute, max, mix, normalize, pow, saturate, sin, smoothstep, step,
  texture, uv, varying, vec2, vec3,
} from 'three/tsl';
import { WORM } from './worm-body';
import type { WormUniforms } from './worm-sand';

/** The sequence, seconds from the click: when each part ends. */
export const SEQ = { approach: 2.6, sink: 5.8, breach: 8.2, hold: 10.4, dive: 13.0, heal: 16.6 } as const;
/** The head is under the funnel's floor from this moment (60 percent of the sink). */
export const HEAD_AT = SEQ.approach + 0.6 * (SEQ.sink - SEQ.approach);
/** The thumper's strokes: the first, and the seconds between them. */
export const THUMP = { first: 0.5, period: 0.8, fall: 0.78 };
/** Where the lip waits under the funnel, and where it goes when it leaves, metres from the untouched sand. */
export const LIP = { deep: -46, wait: -8.5 };

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The lip's height over the untouched sand at a moment of the sequence. The same curve in JS and in the shader. */
export const lipAt = (t: number) =>
  LIP.deep + (LIP.wait - LIP.deep) * ss(HEAD_AT, HEAD_AT + 0.8, t) + (WORM.rise - LIP.wait) * ss(SEQ.sink, SEQ.breach, t)
  - (WORM.rise - LIP.deep) * ss(SEQ.hold, SEQ.dive, t);
const lipNode = (t: any): any =>
  float(LIP.deep).add(smoothstep(HEAD_AT, HEAD_AT + 0.8, t).mul(LIP.wait - LIP.deep)).add(smoothstep(SEQ.sink, SEQ.breach, t).mul(WORM.rise - LIP.wait))
    .sub(smoothstep(SEQ.hold, SEQ.dive, t).mul(WORM.rise - LIP.deep));
/** The funnel's rim, metres, at a moment of the sink. */
export const rimAt = (t: number) => WORM.mawR * WORM.rimK * Math.pow(ss(SEQ.approach, SEQ.sink, t), 0.9);

export interface WormDustOptions {
  U: WormUniforms;
  sunDir: [number, number, number];
  /** unit vector on the ground (x, z) the wind blows towards */
  windTo: [number, number];
  ground: { tex: THREE.Texture; min: [number, number]; size: [number, number] };
}

function mulberry(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createWormDust(o: WormDustOptions) {
  const { U } = o;
  const rnd = mulberry(20251008);
  const R = (a: number, b: number) => a + (b - a) * rnd();
  const groundAt = (xz: any): any => texture(o.ground.tex, xz.sub(vec2(...o.ground.min)).div(vec2(...o.ground.size))).r;
  const sun = vec3(...o.sunDir);
  /** Forward scattering, as the veil's: brightest with the sun behind the dust. */
  const lit = (pos: any, base: [number, number, number], glow: number): any => {
    const c = dot(normalize(cameraPosition.sub(pos)), sun.negate());
    const g = 0.5;
    const hg = float(1 - g * g).div(pow(float(1 + g * g).sub(c.mul(2 * g)), 1.5));
    return vec3(...base).add(vec3(0.9, 0.63, 0.34).mul(hg).mul(glow));
  };

  // ---- the billow: [angle, born, life, r0], [speed out, lift, size at birth, size at the end], strength
  const A: number[] = [], B: number[] = [], S: number[] = [];
  const burst = (n: number, f: () => [number, number, number, number, number, number, number, number, number]) => {
    for (let i = 0; i < n; i++) { const v = f(); A.push(v[0], v[1], v[2], v[3]); B.push(v[4], v[5], v[6], v[7]); S.push(v[8]); }
  };
  const TAU = Math.PI * 2;
  // a ring of dust at each stroke of the thumper, until the hole takes it
  for (let k = 0; THUMP.first + (k + THUMP.fall) * THUMP.period < HEAD_AT; k++) {
    const t = THUMP.first + (k + THUMP.fall) * THUMP.period;
    burst(70, () => [R(0, TAU), t + R(0, 0.05), R(0.8, 1.4), R(0.1, 0.4), R(3, 8), R(0.3, 1.4), 0.8, R(3.5, 6.5), 0.85]);
  }
  // wormsign: a wake of dust that comes in down the wind from a quarter of a kilometre off and reaches the thumper
  // as the sand begins to sag (it is what a visitor sees from the island's own distance while the thumper pumps)
  const upwind = Math.atan2(-o.windTo[1], -o.windTo[0]);
  burst(900, () => {
    const d = R(14, 250);
    return [upwind + R(-7, 7) / d, 0.25 + (1 - d / 250) * (SEQ.approach - 0.1) + R(-0.12, 0.12), R(1.3, 2.3), d, R(-7, -2), R(1, 4.5), 3, R(8, 15), 0.62];
  });
  // and dust hopping off the trembling sand
  burst(420, () => [R(0, TAU), R(0.7, SEQ.sink - 0.6), R(1.0, 1.8), R(1, 30), R(-0.5, 0.8), R(0.6, 2.2), 1.6, R(4, 7), 0.42]);
  // the rim eating outward: dust thrown where the lip breaks, sliding in with the sand
  burst(700, () => { const t = R(SEQ.approach + 0.3, SEQ.sink); return [R(0, TAU), t, R(1.1, 2.0), rimAt(t) * R(0.8, 1.05), R(-5, -1), R(0.5, 3), 2.2, R(6, 11), 0.5]; });
  // the breach: a ring that rolls out along the ground
  burst(1300, () => [R(0, TAU), SEQ.sink + R(0, 1.3) * R(0.3, 1), R(3.2, 5.2), R(15, 26), R(9, 27), R(3, 15), R(6, 9), R(22, 34), 0.62]);
  // the dive: the sand closing over it throws another
  burst(1100, () => { const t = SEQ.dive + R(-0.9, 0.35); return [R(0, TAU), t, Math.min(R(2.6, 3.6), SEQ.heal - 0.15 - t), R(3, 22), R(7, 22), R(3, 13), R(6, 9), R(20, 30), 0.6]; });
  const nB = S.length;
  const aA = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(A), 4), 'vec4');
  const aB = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(B), 4), 'vec4');
  const aS = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(S), 1), 'float');
  const age = saturate(U.tau.sub(aA.y).div(aA.z));
  const live = step(aA.y, U.tau).mul(step(U.tau, aA.y.add(aA.z)));
  const slowed = float(1).sub(float(1).sub(age).mul(float(1).sub(age))); // out fast, then it hangs
  const out = aA.w.add(aB.x.mul(aA.z).mul(slowed).mul(0.5));
  const xz = U.c.add(vec2(cos(aA.x), sin(aA.x)).mul(out)).add(U.wind.mul(age.mul(aA.z).mul(1.6)));
  const size = mix(aB.z, aB.w, pow(age, 0.6));
  const bpos = vec3(xz.x, groundAt(xz).add(size.mul(0.24)).add(aB.y.mul(slowed)), xz.y);
  const bm = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  bm.positionNode = bpos;
  bm.scaleNode = size.mul(live);
  const soft = pow(smoothstep(1.0, 0.0, uv().sub(0.5).length().mul(2)), 1.5);
  bm.opacityNode = soft.mul(varying(smoothstep(0.0, 0.1, age).mul(pow(float(1).sub(age), 1.5)).mul(aS).mul(live))).mul(0.26);
  bm.colorNode = varying(lit(bpos, [0.6, 0.39, 0.18], 0.07));
  bm.fog = false;
  const billow = new THREE.Sprite(bm);
  billow.count = nB;
  billow.frustumCulled = false;

  // ---- the pour: [bearing, phase, metres down the body where it leaves, seed]. It leaves from the lip and from each
  // plate's proud edge, so it hangs under the rings in curtains.
  const nP = 14000;
  const P = new Float32Array(nP * 4);
  for (let i = 0; i < nP; i++) P.set([R(0, TAU), rnd(), rnd() < 0.3 ? R(0.5, 3) : 5 + Math.floor(R(0, 8)) * WORM.segment + R(0, 1.5), rnd()], i * 4);
  const aP = instancedBufferAttribute(new THREE.InstancedBufferAttribute(P, 4), 'vec4');
  const life = aP.w.mul(1.4).add(1.8);
  const pAge = aP.y.add(U.tau.div(life)).fract();
  const fell = pAge.mul(life); // seconds since it left the hide
  const left = U.tau.sub(fell); // the moment it left
  // it leaves from where the body was then, above the sand
  const y0 = U.groundY.add(lipNode(left)).sub(aP.z);
  const above = smoothstep(1, 6, y0.sub(U.groundY));
  // nearly all of it comes off as the body climbs; a thin fall goes on into the hold, and none once it turns to dive
  const shed = smoothstep(SEQ.sink, SEQ.sink + 0.5, left).mul(mix(float(1), float(0.12), smoothstep(SEQ.breach - 0.7, SEQ.breach + 0.5, left)))
    .mul(float(1).sub(smoothstep(SEQ.hold - 1.0, SEQ.hold - 0.3, left)));
  const VT = 30; // a grain's terminal speed, metres a second
  const drop = fell.mul(VT).sub(float(1).sub(fell.mul(-9.8 / VT).exp()).mul((VT * VT) / 9.8));
  const outP = float(WORM.bodyR + 1.6).add(fell.mul(aP.w.mul(1.6).add(0.4)));
  const pxz = U.c.add(U.off).add(vec2(cos(aP.x), sin(aP.x)).mul(outP)).add(U.wind.mul(fell.mul(1.2)));
  const tall = mix(float(2.4), float(7), pAge).mul(aP.w.mul(0.5).add(0.75));
  const floor = groundAt(pxz).add(tall.mul(0.3));
  const ppos = vec3(pxz.x, max(y0.sub(drop), floor), pxz.y);
  const pm = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  pm.positionNode = ppos;
  const shown = above.mul(shed);
  // a falling sheet is taller than it is wide
  pm.scaleNode = vec2(tall.mul(0.3), tall).mul(step(0.004, shown));
  pm.opacityNode = pow(smoothstep(1.0, 0.0, uv().sub(0.5).length().mul(2)), 1.2).mul(varying(smoothstep(0.0, 0.06, pAge).mul(pow(float(1).sub(pAge), 1.2)).mul(shown))).mul(float(1).sub(smoothstep(SEQ.hold, SEQ.hold + 0.9, U.tau))).mul(0.15);
  pm.colorNode = varying(lit(ppos, [0.6, 0.39, 0.17], 0.07));
  pm.fog = false;
  const pour = new THREE.Sprite(pm);
  pour.count = nP;
  pour.frustumCulled = false;
  return { billow, pour };
}
