// Sand to sea island, the worm toy: sand in the air. Three sets of soft sprites in the manner of the crests' veil
// (dust.ts): each sprite's whole flight is a function of the sequence's clock and its own seed, so any moment can be
// held and both backends draw the same thing. As in the veil, no sprite is drawn smaller than about a dozen pixels:
// from the island's own distance a small one is made that large and that much fainter, so dust is a haze from far
// and never dots or hairs.
//  - the billow: a ring of dust at each stroke of the thumper, dust hopping on the buzzing sand, the rim's dust
//    sliding in, and the two ground-hugging rings that roll out from the breach and from the dive;
//  - the wormsign's crest: dust thrown off the mound as it comes down the wind, hanging behind it as a wake;
//  - the pour: sand coming off the lip and the plates' skirts as the body rises, falling at a real grain's rate
//    (which is what makes 130 m of worm read as 130 m). It is over before the worm stands still.
import * as THREE from 'three/webgpu';
import {
  cameraPosition, cos, dot, float, instancedBufferAttribute, max, mix, normalize, pow, saturate, sin, smoothstep, step,
  texture, uv, varying, vec2, vec3,
} from 'three/tsl';
import { SKIRTS, WORM, spineNode } from './worm-body';
import type { WormUniforms } from './worm-sand';

/** The sequence, seconds from the click: when each part ends. */
export const SEQ = { approach: 2.6, sink: 5.8, breach: 8.2, hold: 10.4, dive: 13.0, heal: 16.6 } as const;
/** The head is under the funnel's floor from this moment (60 percent of the sink). */
export const HEAD_AT = SEQ.approach + 0.6 * (SEQ.sink - SEQ.approach);
/** The thumper: the moment its foot goes in, its first stroke, the seconds between strokes, and where in a stroke
 *  the weight lands. */
export const THUMP = { plant: 0.08, first: 0.2, period: 0.7, fall: 0.78 };
/** The wormsign: when the mound sets out and when it is under the thumper, and how far up the wind it sets out (at
 *  most; less where the dunes end sooner). */
export const SIGN_RUN = { from: 0.3, to: 2.75, length: 210 };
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

/** The moments sand jumps round the thumper: its foot going in, then each time the weight lands, until the hole takes it. */
const LANDS = (() => {
  const out = [THUMP.plant];
  for (let k = 0; THUMP.first + (k + THUMP.fall) * THUMP.period < HEAD_AT; k++) out.push(THUMP.first + (k + THUMP.fall) * THUMP.period);
  return out;
})();
/** How far a ring has spread `age` seconds after its stroke, metres. */
const ringR = (age: number) => 24 * (1 - Math.exp(-age / 0.7));
/** The rings on the sand at a moment, newest first, three at most: [radius, strength, width]. */
export function ringsNow(tau: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let k = LANDS.length - 1; k >= 0 && out.length < 3; k--) {
    const age = tau - LANDS[k];
    if (age > 0 && age < 2) out.push([ringR(age), ss(0, 0.06, age) * (1 - ss(0.7, 2, age)) * (k === 0 ? 0.8 : 1), 1.3 + age * 1.5]);
  }
  return out;
}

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
  /** The least a sprite at `pos` may measure, metres: about a dozen pixels of the window, a little more as it ages. */
  const least = (pos: any, age: any): any => cameraPosition.sub(pos).length().mul(0.0052).mul(age.mul(0.9).add(0.55));
  const disc = (k: number): any => pow(smoothstep(1.0, 0.0, uv().sub(0.5).length().mul(2)), k);

  // ---- the billow: [angle, born, life, r0], [speed out, lift, size at birth, size at the end], strength
  const A: number[] = [], B: number[] = [], S: number[] = [];
  const burst = (n: number, f: () => [number, number, number, number, number, number, number, number, number]) => {
    for (let i = 0; i < n; i++) { const v = f(); A.push(v[0], v[1], v[2], v[3]); B.push(v[4], v[5], v[6], v[7]); S.push(v[8]); }
  };
  const TAU = Math.PI * 2;
  // a ring of dust at each stroke of the thumper, keeping pace with the ring on the sand (15 to 24 m, then it hangs)
  for (const t of LANDS) {
    burst(90, () => { const life = R(1.3, 1.9); return [R(0, TAU), t + R(0, 0.04), life, R(0.5, 1.5), (2 * R(15, 24)) / life, R(0.3, 1.2), 1.6, R(5, 8), 0.75]; });
  }
  // and dust hopping off the buzzing sand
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
  const sizeNear = mix(aB.z, aB.w, pow(age, 0.6));
  const bg = groundAt(xz);
  const size = max(sizeNear, least(vec3(xz.x, bg, xz.y), age));
  const bpos = vec3(xz.x, bg.add(size.mul(0.24)).add(aB.y.mul(slowed)), xz.y);
  const bm = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  bm.positionNode = bpos;
  bm.scaleNode = size.mul(live);
  bm.opacityNode = disc(1.5).mul(varying(smoothstep(0.0, 0.1, age).mul(pow(float(1).sub(age), 1.5)).mul(aS).mul(live).mul(sizeNear.div(size).pow(1.5)))).mul(0.26);
  bm.colorNode = varying(lit(bpos, [0.6, 0.39, 0.18], 0.07));
  bm.fog = false;
  const billow = new THREE.Sprite(bm);
  billow.count = nB;
  billow.frustumCulled = false;

  // ---- the wormsign's crest: [share of the road from the thumper, metres to the side, two seeds]. Each is thrown as
  // the mound passes under it, carried on a little way, and hangs as the wake.
  const nG = 800;
  const G = new Float32Array(nG * 4);
  for (let i = 0; i < nG; i++) G.set([rnd(), (rnd() + rnd() + rnd() - 1.5) * 13, rnd(), rnd()], i * 4);
  const aG = instancedBufferAttribute(new THREE.InstancedBufferAttribute(G, 4), 'vec4');
  const gBorn = float(SIGN_RUN.to).sub(aG.x.mul(SIGN_RUN.to - SIGN_RUN.from)).add(aG.z.sub(0.5).mul(0.18));
  const gLife = aG.w.mul(1.0).add(1.3);
  const gAge = saturate(U.tau.sub(gBorn).div(gLife));
  const gLive = step(gBorn, U.tau).mul(step(U.tau, gBorn.add(gLife)));
  const gSlow = float(1).sub(float(1).sub(gAge).mul(float(1).sub(gAge)));
  const side = vec2(U.wind.y.negate(), U.wind.x);
  const gxz = U.c.sub(U.wind.mul(aG.x.mul(U.signLen).sub(gSlow.mul(aG.z.mul(14).add(6))))).add(side.mul(aG.y.mul(gAge.mul(0.5).add(1))));
  const gNear = mix(float(3.5), aG.w.mul(5).add(9), pow(gAge, 0.6));
  const gg = groundAt(gxz);
  const gSize = max(gNear, least(vec3(gxz.x, gg, gxz.y), gAge));
  // it leaves from the mound's back, whose height there it starts at
  const crest = U.sign.mul(aG.y.mul(aG.y).div(-242).exp()).mul(float(1).sub(gAge));
  const gpos = vec3(gxz.x, gg.add(gSize.mul(0.24)).add(crest).add(aG.w.mul(4).add(1).mul(gSlow)), gxz.y);
  const gm = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  gm.positionNode = gpos;
  // the mound is still growing when it sets out: the first of its dust is thin
  const gK = smoothstep(SIGN_RUN.from, SIGN_RUN.from + 0.7, gBorn).mul(0.75).add(0.25);
  gm.scaleNode = gSize.mul(gLive);
  gm.opacityNode = disc(1.5).mul(varying(smoothstep(0.0, 0.12, gAge).mul(pow(float(1).sub(gAge), 1.4)).mul(gK).mul(gLive).mul(gNear.div(gSize).pow(1.5)))).mul(0.3);
  gm.colorNode = varying(lit(gpos, [0.62, 0.41, 0.19], 0.08));
  gm.fog = false;
  const sign = new THREE.Sprite(gm);
  sign.count = nG;
  sign.frustumCulled = false;

  // ---- the pour: [bearing, phase, metres down the body where it leaves, seed]. It leaves from the lip and from each
  // plate's skirt, where the body was at that moment (the spine's lean and all), and falls as soft sheets.
  const nP = 6000;
  const P = new Float32Array(nP * 4);
  for (let i = 0; i < nP; i++) P.set([R(0, TAU), rnd(), rnd() < 0.3 ? R(0.5, 4) : SKIRTS[Math.floor(R(0, SKIRTS.length))] + R(-0.5, 1.5), rnd()], i * 4);
  const aP = instancedBufferAttribute(new THREE.InstancedBufferAttribute(P, 4), 'vec4');
  const life = aP.w.mul(1.4).add(1.8);
  const pAge = aP.y.add(U.tau.div(life)).fract();
  const fell = pAge.mul(life); // seconds since it left the hide
  const left = U.tau.sub(fell); // the moment it left
  const h0 = lipNode(left).sub(aP.z); // how high over the untouched sand it left from
  const above = smoothstep(1, 6, h0);
  // it comes off as the body climbs, and none once the climb is done
  const shed = smoothstep(SEQ.sink, SEQ.sink + 0.5, left).mul(float(1).sub(smoothstep(SEQ.breach - 0.6, SEQ.breach + 0.3, left)));
  const VT = 30; // a grain's terminal speed, metres a second
  const drop = fell.mul(VT).sub(float(1).sub(fell.mul(-9.8 / VT).exp()).mul((VT * VT) / 9.8));
  const outP = float(WORM.bodyR + 1.8).sub(aP.z.mul(0.015)).add(fell.mul(aP.w.mul(1.6).add(0.4)));
  const pxz = U.c.add(spineNode(U, h0, aP.z)).add(vec2(cos(aP.x), sin(aP.x)).mul(outP)).add(U.wind.mul(fell.mul(1.2)));
  const tallNear = mix(float(3.2), float(8), pAge).mul(aP.w.mul(0.5).add(0.75));
  const pg = groundAt(pxz);
  const grown = max(float(1), least(vec3(pxz.x, U.groundY.add(h0), pxz.y), pAge).div(tallNear.mul(0.55)));
  const tall = tallNear.mul(grown);
  const ppos = vec3(pxz.x, max(U.groundY.add(h0).sub(drop), pg.add(tall.mul(0.3))), pxz.y);
  const pm = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  pm.positionNode = ppos;
  const shown = above.mul(shed);
  // a falling sheet is taller than it is wide
  pm.scaleNode = vec2(tall.mul(0.55), tall).mul(step(0.004, shown));
  pm.opacityNode = disc(1.2).mul(varying(smoothstep(0.0, 0.06, pAge).mul(pow(float(1).sub(pAge), 1.2)).mul(shown).mul(grown.pow(-1.6))))
    .mul(float(1).sub(smoothstep(SEQ.breach + 0.2, SEQ.breach + 1.3, U.tau))).mul(0.17);
  pm.colorNode = varying(lit(ppos, [0.6, 0.39, 0.17], 0.07));
  pm.fog = false;
  const pour = new THREE.Sprite(pm);
  pour.count = nP;
  pour.frustumCulled = false;
  return { billow, sign, pour };
}
