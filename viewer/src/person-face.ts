// Faces, hair, hands and feet as they are drawn: how a head is put together from the shapes in people.bin, what a face does
// (blinks, looks about, smiles a little, talks), how skin and hair are coloured, and how light falls on both.
import * as THREE from 'three/webgpu';
import {
  If, abs, clamp, dot, float, floor, fract, int, ivec2, length, max, mix, normalize, normalView, oneMinus, positionViewDirection, pow, select, sin, smoothstep, step, texture, textureLoad, transformNormalToView, uint, vec2, vec3, vec4,
} from './nodes';
import { HEAD_W, SHAPES, WAYS, type Kit } from './person-kit';
import { noiseTexture } from './noise';
import type { Paint } from './person-weave';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What a point of the head belongs to. */
export const enum Kind { SKIN, EYE, LASH, GLASS, BEARD }
/** Where in a row of looks the shares of the shapes stand; and in the last texel how cheerful somebody is and how their hair is done. */
export const FACE_TEXEL = 17;
/** What is painted on the bare body: `x` is what the vertex shader sends of it, `kinds` how much of a pixel is skin, hair, or wet. */
export interface Bare extends Paint { kit: Kit; clock: N; x: N; crease: N; kinds: N; level: 0 | 1 | 2 }

// ------------------------------------------------------------------------------------------------ in the vertex shader

const three = (u: N): N => vec3(u.bitAnd(uint(1023)).toFloat(), u.shiftRight(uint(10)).bitAnd(uint(1023)).toFloat(), u.shiftRight(uint(20)).bitAnd(uint(1023)).toFloat()).div(511).sub(1);
const byte = (u: N, at: number): N => u.shiftRight(uint(at)).bitAnd(uint(255)).toFloat().div(255);
const half = (u: N, at: number): N => u.shiftRight(uint(at)).bitAnd(uint(65535)).toFloat().div(65535);

/** A number of somebody's own, 0 to 1. */
const own = (seed: N, k: number): N => fract(sin(seed.mul(k)).mul(913.7));
/** Eyes shut for a moment every five seconds or so. */
const blinking = (clock: N, seed: N): N => { const t = fract(clock.mul(0.21).add(seed.mul(0.37))); return smoothstep(0.970, 0.982, t).mul(smoothstep(1.0, 0.986, t)); };

/** Whether hair grows here on somebody with this sort of beard: 2 and up all of it, 3 only over the lip, 4 there and on the chin. */
const whiskers = (sort: N, at: N): N => { const lip = step(1.5650, at.y).mul(step(at.x.abs(), 0.032)), k = floor(sort); return select(k.lessThan(2.5), float(1), select(k.lessThan(3.5), lip, max(lip, step(at.x.abs(), at.y.sub(1.52).mul(-0.1).add(0.021))))); };

export interface HeadPoint { p: N; n: N; at: N; sky: N; uv: N; crease: N; extra: N }
/** A point of somebody's head. `from` is its first texel; near by every shape counts, further off the first few. */
export function headAt(kit: Kit, clock: N, level: 0 | 1 | 2, from: N, kind: N, look: (k: number) => N, hands: N): HeadPoint {
  const x = from.mod(HEAD_W), y = from.div(HEAD_W), load = (k: number): N => textureLoad(kit.heads, ivec2(x.add(k), y), int(0));
  const a = load(0).toVar(), many = [SHAPES, 8, 4][level], at = vec3(half(a.x, 0).sub(0.5).mul(0.4), half(a.x, 16).mul(0.4).add(1.4), half(a.y, 0).sub(0.5).mul(0.4)).toVar();
  const p = vec3(at).toVar(), n = three(a.z).toVar(), last = look(FACE_TEXEL + 3).toVar(), seed = look(5).w.toVar();
  const talks = float(0).toVar();
  for (let t = 0; t * 4 < many; t++) {
    const s = t * 4, f = Array.from(kit.far.subarray(s, s + 4)), g = Array.from(kit.tilt.subarray(s, s + 4));
    let w: N;
    if (s < WAYS) {
      const two = look(FACE_TEXEL + (t >> 1)), v = t & 1 ? two.zw : two.xy, hi = floor(v.div(4096)), lo = v.sub(hi.mul(4096));
      w = vec4(lo.x, hi.x, lo.y, hi.y).div(2047).sub(1).toVar();
    } else {
      // what the face is doing: lids, smile, mouth, brows
      const talk = step(1024, hands.mod(2048)).mul(smoothstep(-0.2, 0.3, sin(clock.mul(0.83).add(seed)))), say = sin(clock.mul(13).add(seed)).mul(0.5).add(sin(clock.mul(7.3).add(seed.mul(2.1))).mul(0.5)).add(0.35).clamp(0, 1).mul(talk);
      talks.assign(talk); const mood = last.z, slow = sin(clock.mul(0.31).add(seed.mul(1.7))).mul(0.5).add(0.5);
      w = vec4(max(blinking(clock, seed), own(seed, 3.7).mul(0.11).sub(0.01).add(smoothstep(0.6, 0.95, look(8).w).mul(0.08))), mood.mul(slow.mul(0.6).add(0.4)).add(0.18), say.mul(0.62).sub(oneMinus(talk).mul(0.10)), talk.mul(slow).mul(0.6).add(mood.mul(0.15)).add(0.22)).toVar();
    }
    const d = load(1 + t).toVar(), q = [w.x, w.y, w.z, w.w], c = [d.x, d.y, d.z, d.w];
    for (let i = 0; i < 4; i++) p.addAssign(three(c[i]).mul(q[i].mul(f[i])));
    if (level < 2) { const e = load(1 + SHAPES / 4 + t).toVar(), k = [e.x, e.y, e.z, e.w]; for (let i = 0; i < 4; i++) n.addAssign(three(k[i]).mul(q[i].mul(g[i]))); }
  }
  n.assign(normalize(n));
  const lb = a.y.shiftRight(uint(24)), line = lb.bitAnd(uint(15)).toFloat().div(15).toVar(), beard = lb.shiftRight(uint(4)).bitAnd(uint(15)).toFloat().div(15).toVar(), tag = a.z.shiftRight(uint(30)).toFloat().toVar(), l6 = look(6).toVar();
  const uv = vec2(a.w.bitAnd(uint(4095)).toFloat(), a.w.shiftRight(uint(12)).bitAnd(uint(4095)).toFloat()).div(4095).toVar();
  // a full beard stands off the jaw
  const chin = smoothstep(1.556, 1.530, at.y).mul(smoothstep(0.025, 0.060, at.z)).toVar();
  p.addAssign(n.add(vec3(0, -0.5, 0.1)).mul(level === 0 ? 0.004 : 0.0085).add(vec3(0, -0.030, 0.004).mul(chin).mul(fract(l6.x))).mul(smoothstep(0.25, 0.9, beard)).mul(select(l6.x.greaterThan(1.5), whiskers(l6.x, at), 0)).mul(step(kind, 0.5)));
  // glasses are there for those who wear them, and clear ones have nothing in the frame; and ear-rings, studs or drops
  If(kind.sub(Kind.GLASS).abs().lessThan(0.5), () => {
    const ring = look(0).y.toVar();
    If(tag.greaterThan(1.5), () => { p.y.subAssign(step(1.5, ring).mul(uv.y.sub(0.4).max(0)).mul(0.030)); If(ring.lessThan(0.5), () => { p.assign(vec3(0, 1.62, 0)); }); })
      .ElseIf(l6.y.lessThan(0.5).or(l6.y.lessThan(1.5).and(tag.greaterThan(0.5))), () => { p.assign(vec3(0, 1.62, 0)); });
  });
  if (level === 0) If(kind.greaterThan(Kind.BEARD - 0.5), () => {
    // a strip of beard hangs from where it is rooted: x across it, y down it
    const lip = smoothstep(1.562, 1.567, at.y).mul(smoothstep(0.034, 0.028, at.x.abs())).toVar(), go = normalize(vec3(n.x.mul(0.45).add(at.x.sign().mul(lip).mul(0.8)), -1, n.z.mul(0.55))).toVar(), across = normalize(n.cross(go)).toVar(), long = line.mul(0.006).add(0.008).add(fract(l6.x).mul(0.016).mul(chin)).mul(mix(float(1), float(0.55), lip)).toVar(), full = smoothstep(0.15, 0.70, beard).max(lip).toVar(); // at the edge of a beard they are short and fine
    long.mulAssign(full.mul(0.65).add(0.35));
    p.addAssign(vec3(0, -0.030, 0.004).mul(chin).mul(fract(l6.x)).mul(0.8));
    p.addAssign(go.mul(long.mul(uv.y)).add(across.mul(uv.x.sub(0.5)).mul(chin.mul(fract(l6.x)).mul(0.008).add(0.0075)).mul(uv.y.mul(-0.35).add(1)).mul(full.mul(0.55).add(0.45))));
    n.assign(normalize(n.add(vec3(0, 0.25, 0)).add(across.mul(uv.x.sub(0.5)).mul(0.5))));
    If(l6.x.lessThan(1.5).or(whiskers(l6.x, at).lessThan(0.5)), () => { p.assign(vec3(0, 1.62, 0)); });
    uv.assign(vec2(uv.x.mul(0.94).add(0.03).add(tag.mul(0.5).floor()).mul(0.125).add(0.5), uv.y.mul(0.42).add(0.02)));
  });
  // teeth are there only while the mouth is open
  If(kind.sub(Kind.LASH).abs().lessThan(0.5).and(tag.greaterThan(2.5)), () => { p.assign(select(talks.lessThan(0.02), vec3(0, 1.60, 0), p.sub(vec3(0, 0, 0.0015)))); });
  // eyes turn together, now here, now there
  If(kind.sub(Kind.EYE).abs().lessThan(0.5), () => {
    const t = clock.mul(0.45).add(seed.mul(3.3)), k = floor(t), g = vec2(fract(sin(k.mul(12.99).add(seed)).mul(437.5)), fract(sin(k.mul(78.2).add(seed)).mul(375.8))).sub(0.5);
    line.assign(uv.x); beard.assign(uv.y); // where on the ball it is, whichever way it looks
    uv.subAssign(g.mul(vec2(0.16, 0.05)));
  });
  // with few points left, the inside of a nostril or a mouth would spread its shade and its slant over half the face
  if (level) If(kind.lessThan(0.5), () => {
    const inner = smoothstep(0.050, 0.028, at.x.abs()).mul(smoothstep(1.525, 1.545, at.y)).mul(smoothstep(1.650, 1.625, at.y)).mul(smoothstep(0.045, 0.065, at.z)).toVar();
    n.assign(normalize(mix(n, normalize(vec3(at.x.mul(13), at.y.sub(1.605).mul(5), 1)), inner.mul(0.85))));
  });
  return { p, n, at, sky: level ? byte(a.y, 16).max(0.68) : byte(a.y, 16), uv, crease: byte(a.w, 24).sub(0.5).mul(0.12), extra: vec4(line, beard, tag, kind) };
}

// ------------------------------------------------------------------------------------------------ in the fragment shader

const noise = (uv: N): N => texture(noiseTexture(), uv);

/** Arms and legs have less blood near the surface than a face: as measured on the same people (see SKIN in person-dress.ts). */
const LIMB = (): N => vec3(0.94, 1.0, 0.95);
export const bodyOf = (flesh: N): N => {
  const much = LIMB(), dark = smoothstep(0.20, 0.06, dot(flesh, vec3(0.3, 0.6, 0.1)));
  return flesh.mul(mix(much, much.pow(vec3(0.8)), dark));
};
export function paintHead(B: Bare): void {
  const { l, unpack, c, flesh, uv, x, kit, near, rough, slope, q, w, seed, kinds, level } = B;
  const lG = l(6).toVar(), lC = l(2), age = l(8).w.toVar(), hair = unpack(lC.y).toVar(), female = lG.w.toVar(), line = x.x, tag = x.z, kind = x.w, luma = dot(flesh, vec3(0.3, 0.6, 0.1)).toVar(), dark = smoothstep(0.20, 0.06, luma).toVar();
  const fx = abs(q.x).toVar(), fy = q.y, ahead = smoothstep(0.035, 0.055, q.z), at = (cx: number, cy: number, rx: number, ry: number): N => smoothstep(1, 0, length(vec2(fx.sub(cx).div(rx), fy.sub(cy).div(ry)))).mul(ahead);
  If(kind.lessThan(0.5), () => {
    const u = uv.x.clamp(0.004, 0.996).toVar(), old = smoothstep(0.42, 0.80, age).toVar(), few = smoothstep(0.24, 0.12, age).toVar(), tile = (k: N, du = 0, dv = 0): N => { const t = texture(kit.skin, vec2(u.add(k).add(du).mul(0.25), uv.y.add(dv))).rgb; return t.mul(t).mul(2); };
    const much = mix(tile(female), tile(female.add(2)), old).toVar();
    // from further off a nostril is a hint of shade, not a black spot
    const afar = smoothstep(0.0012, 0.0032, w).toVar();
    much.assign(max(much, vec3(0.66, 0.58, 0.55).mul(afar)));
    // where the brows were taken out of the picture it is bleached, and the lids in it are sore
    much.assign(mix(much, much.min(vec3(1.02)), smoothstep(1.630, 1.638, fy).mul(smoothstep(1.690, 1.672, fy)).mul(ahead)));
    much.assign(mix(much, vec3(dot(much, vec3(0.3, 0.6, 0.1))).mul(vec3(1.05, 0.98, 0.96)), at(0.031, 1.630, 0.030, 0.024).mul(1.6).min(0.65)));
    // a neck runs into the trunk below it, whatever the picture has there
    much.assign(mix(much, LIMB(), smoothstep(1.550, 1.505, fy)));
    const grey = dot(much, vec3(0.3, 0.6, 0.1)).toVar();
    // what colours pale skin shows less in dark, and the furrows show as much; a child has none of either
    much.assign(mix(much, vec3(grey.mul(0.5).add(0.5)), few.mul(0.55)));
    c.assign(flesh.mul(mix(much, mix(vec3(grey), much, 0.55).pow(vec3(0.8)), dark)));
    // blood near the surface at the nose, the cheeks and the ears; pale round the eyes, or darker there in dark skin
    const ear = smoothstep(0.0735, 0.079, fx).mul(smoothstep(1.665, 1.655, fy)), rosy = own(seed, 1.3).toVar(), blood = at(0, 1.597, 0.032, 0.026).mul(0.8).add(at(0.043, 1.600, 0.027, 0.024).mul(few.mul(0.5).add(0.65))).add(at(0, 1.533, 0.020, 0.014).mul(0.4)).add(ear.mul(0.75)).mul(rosy.mul(0.6).add(0.35)).min(1).mul(old.mul(-0.35).add(1));
    c.mulAssign(mix(vec3(1), mix(vec3(1.06, 0.84, 0.82), vec3(1.02, 0.90, 0.88), dark), blood));
    c.mulAssign(mix(vec3(1), mix(vec3(0.95, 0.90, 0.92), vec3(0.80, 0.78, 0.80), dark), at(0.029, 1.628, 0.021, 0.018).mul(old.mul(0.4).add(own(seed, 2.1).mul(0.5)).add(0.25))));
    c.mulAssign(mix(vec3(1), vec3(0.84, 0.82, 0.83), dark.mul(smoothstep(1.655, 1.70, fy)).mul(0.6)));
    kinds.x.assign(1);
    // some shine and some do not, and most at the brow and down the nose
    const oily = own(seed, 4.9), zone = at(0, 1.62, 0.022, 0.050).max(at(0, 1.685, 0.050, 0.026));
    rough.assign(mix(float(0.60), float(0.565), dark).sub(oily.mul(0.07)).sub(zone.mul(0.022)).add(old.mul(0.05)).add(ear.mul(0.08)));
    if (level < 2) {
      const m = texture(kit.marks, vec2(u.mul(0.5), uv.y)).rgb.toVar(), wide = smoothstep(0.0004, 0.0020, w).toVar();
      // lips: redder on the pale, browner and pinker inside on the dark
      const lips = m.g.mul(mix(float(0.62), float(0.85), female)).mul(mix(float(1), float(0.6), max(few, old))).toVar(), low = smoothstep(1.5625, 1.557, fy), lip = mix(c.mul(vec3(0.93, 0.74, 0.74)), mix(c.mul(vec3(0.72, 0.62, 0.66)), c.mul(vec3(1.10, 0.84, 0.86)), low), dark);
      // painted by some
      const rouge = step(own(seed, 15.1), 0.30).mul(female).mul(smoothstep(0.17, 0.21, age)).mul(0.65).toVar();
      c.assign(mix(c, lip, lips)); c.assign(mix(c, mix(vec3(0.30, 0.045, 0.050), vec3(0.34, 0.13, 0.12), own(seed, 16.7)).mul(luma.mul(1.3).add(0.42)), m.g.mul(rouge).mul(0.85))); rough.assign(mix(rough, float(0.52), lips.mul(0.8)));
      // stubble under the skin for any man, on it for some, a beard for others
      const strand = near ? noise(vec2(q.x.mul(34), fy.mul(9)).add(seed)).b.toVar() : float(0.5), full = step(1.5, lG.x).mul(whiskers(lG.x, q)).toVar(), some = step(0.5, lG.x).mul(oneMinus(full)), man = oneMinus(female).mul(smoothstep(0.16, 0.24, age));
      const jaw = x.y.mul(oneMinus(m.g.mul(1.6)).clamp(0, 1)).toVar(), bristle = smoothstep(mix(float(0.42), float(0.12), wide), mix(float(0.62), float(0.42), wide), m.b);
      c.assign(mix(c, mix(c.mul(vec3(0.72, 0.74, 0.78)), hair, 0.25), jaw.mul(man).mul(oneMinus(few)).mul(0.24)));
      c.assign(mix(c, hair.mul(0.8), jaw.mul(some).mul(0.22).add(bristle.mul(some).mul(0.60)).clamp(0, 0.85)));
      // (far off so few points carry it that a hard edge would make it a disc)
      const thick = (near ? smoothstep(0.10, 0.36, jaw.add(strand.sub(0.5).mul(0.30))) : smoothstep(0.0, B.level === 1 ? 0.55 : 0.95, jaw).mul(B.level === 1 ? 0.9 : 0.62)).mul(full).toVar();
      // round a beard the hairs stand ever thinner, and end nowhere
      c.assign(mix(c, mix(c.mul(vec3(0.72, 0.74, 0.78)), hair, 0.55), smoothstep(0, 0.30, jaw).mul(full).mul(strand.mul(0.5).add(0.35))));
      c.assign(mix(c, hair.mul(strand.mul(0.9).add(0.35)), thick.mul(0.9))); rough.assign(mix(rough, float(0.80), thick)); kinds.x.subAssign(thick);
      if (near) slope.assign(vec2(strand.sub(0.5).mul(1.0), 0).mul(thick));
      // brows: so many of their hairs as somebody has
      const bush = own(seed, 6.3), least = mix(bush.mul(-0.16).add(0.24), bush.mul(-0.16).add(0.23), female).mul(mix(float(1), float(0.40), wide)).toVar(), brow = smoothstep(least.sub(0.10), least.add(mix(float(0.14), float(0.03), wide)), max(m.r, texture(kit.marks, vec2(u.mul(0.5), uv.y.add(bush.mul(0.003).add(0.002)))).r.mul(mix(float(0.75), float(1), wide)))).mul(mix(float(0.98), float(0.66), max(few, smoothstep(0.75, 0.95, age).mul(female)))).toVar();
      rough.assign(mix(rough, float(0.80), brow)); kinds.x.mulAssign(oneMinus(brow));
      c.assign(mix(c, mix(hair.mul(0.42), c.mul(0.35), 0.08), brow.mul(mix(smoothstep(least, 0.80, m.r).mul(0.24).add(0.70), float(0.98), wide))));
      if (near) {
        // furrows and folds are as deep as they are dark
        const g = vec3(0.3, 0.6, 0.1), over = (du: number, dv: number): N => dot(mix(tile(female, du, dv), tile(female.add(2), du, dv), old), g), deep = mix(float(0.7), float(2.0), old).mul(oneMinus(few.mul(0.8))).mul(oneMinus(thick)).mul(smoothstep(0.0022, 0.0006, w));
        slope.addAssign(vec2(over(1.5 / 384, 0).sub(grey).mul(q.x.sign()), over(0, 1.5 / 768).sub(grey).negate()).mul(deep));
        // lines down the lips
        const pucker = noise(vec2(q.x.mul(52), fy.mul(5)).add(seed)).b.sub(0.5).mul(lips).toVar(); slope.x.addAssign(pucker.mul(0.6)); c.mulAssign(pucker.mul(0.22).add(1));
        // freckles where the skin is pale enough, a mole or two on anybody, and the spots of age
        const speck = noise(q.xy.mul(vec2(17, 17)).add(seed)).toVar(), pale = smoothstep(0.24, 0.34, luma).mul(step(own(seed, 5.5), 0.22)).mul(at(0, 1.612, 0.075, 0.040)), spots = smoothstep(0.66, 0.76, noise(q.xy.mul(15).add(q.z.mul(9)).add(seed.mul(1.7))).r).mul(smoothstep(0.62, 0.85, age));
        c.mulAssign(mix(vec3(1), vec3(0.76, 0.62, 0.50), smoothstep(0.62, 0.74, speck.r).mul(pale).mul(0.7)));
        c.mulAssign(mix(vec3(1), vec3(0.74, 0.64, 0.54), spots.mul(0.45).mul(oneMinus(thick))));
        for (let i = 0; i < 2; i++) { const mx = own(seed, 7.1 + i).sub(0.5).mul(0.13), my = own(seed, 11.3 + i).mul(0.11).add(1.545), big = own(seed, 13.7 + i).pow(2).mul(0.0010).add(0.0005); c.assign(mix(c, c.mul(vec3(0.42, 0.32, 0.28)), smoothstep(big, big.mul(0.45), length(vec2(q.x.sub(mx), fy.sub(my)))).mul(ahead).mul(oneMinus(few)))); }
      }
    } else c.mulAssign(oneMinus(smoothstep(0.020, 0.010, length(vec2(fx.sub(0.031), fy.sub(1.636).mul(1.4)))).mul(ahead).mul(0.45)));
    // a brim keeps the sun off the brow, and off the nose where it reaches far; without one a hat still sits in its own shade
    If(l(0).w.greaterThan(0.5), () => {
      const code = fract(l(16).y).toVar(), all = step(0.25, code), brim = code.sub(all.mul(0.25)).mul(2).toVar(), over = mix(float(0.085).add(brim).sub(q.z).mul(smoothstep(-0.01, 0.05, q.z)), brim.add(0.012), all);
      c.mulAssign(oneMinus(smoothstep(-0.022, 0.026, over.mul(1.05).sub(float(1.684).sub(fy))).mul(brim.greaterThan(0.01).select(0.62, 0))));
      c.mulAssign(oneMinus(smoothstep(1.655, 1.690, fy).mul(0.35)));
    });
    // roots of hair, or hair cut to the skin; at the edge they stand further apart, and a few finer ones before it
    const crop = select(fy.greaterThan(1.722), q.xz, vec2(q.x.atan(q.z.add(0.012)).mul(0.085), fy)).toVar();
    const shade = l(7).z.toVar(), side = smoothstep(0.052, 0.066, fx).toVar(), fine = near ? mix(noise(vec2(q.x.mul(46), fy.mul(7))).b, noise(vec2(fy.mul(42).add(q.z.mul(20)), q.z.mul(7).sub(fy.mul(4)))).b, side).toVar() : float(0.5), grain = near ? smoothstep(0.38, 0.62, noise(crop.mul(47)).b.add(noise(crop.yx.mul(vec2(131, 109))).g).mul(0.5)).sub(0.5).mul(smoothstep(0.0011, 0.0004, w)).mul(0.26).add(0.80) : float(0.9);
    const cr = B.crease.toVar(), shorn = step(abs(shade.sub(0.82)), 0.01).mul(step(l(0).w, 0.5)).toVar(), thick = smoothstep(-0.004, mix(float(0.013), float(0.034), shorn), cr.add(fine.sub(0.5).mul(0.020))), wisp = near ? smoothstep(0.60, 0.72, fine).mul(smoothstep(-0.013, 0.002, cr)).mul(0.45) : float(0);
    // hair shades the skin it stands over: a finger's breadth of the brow, and the sides of a face between long hair
    const under = smoothstep(-0.022, -0.001, cr).mul(0.75).max(smoothstep(0.046, 0.070, fx).mul(female).mul(smoothstep(1.500, 1.530, fy)).mul(0.8)).mul(step(0.3, shade)).mul(oneMinus(shorn)).toVar();
    c.mulAssign(mix(vec3(1), mix(vec3(0.62, 0.50, 0.47), vec3(0.66, 0.62, 0.60), dark), under));
    const roots = max(thick.mul(grain), wisp).mul(mix(shade, noise(crop.mul(29)).r.mul(0.20).add(0.52), shorn)).mul(select(abs(shade.sub(0.45)).lessThan(0.01), smoothstep(1.722, 1.695, fy).mul(1.7), 1)).toVar();
    // a bald head: a horseshoe of what still grows, cut short; above it skin that is blotched by the sun, and shines
    const bare = step(abs(shade.sub(0.2)), 0.02).mul(step(l(0).w, 0.5)).toVar(), sides = smoothstep(1.728, 1.694, fy).mul(smoothstep(0.050, 0.020, q.z)).mul(thick).toVar();
    roots.assign(max(roots, sides.mul(bare).mul(step(0.28, own(seed, 21.3))).mul(grain).mul(0.52)));
    const dome = bare.mul(smoothstep(1.690, 1.725, fy)).toVar(), blotch = noise(q.xz.mul(7).add(seed)).r.sub(0.5).toVar();
    c.mulAssign(mix(vec3(1), mix(vec3(1.10, 0.96, 0.94), vec3(0.84, 0.78, 0.76), smoothstep(-0.24, 0.24, blotch)), dome.mul(0.5)));
    c.assign(mix(c, mix(hair.mul(0.75), c.mul(hair).mul(1.6), 0.25), roots)); kinds.x.mulAssign(oneMinus(roots.mul(0.7))); rough.assign(mix(mix(rough, float(0.44), dome), float(0.75), roots));
    if (near) {
      // the edge of the lids: lashes root along the upper one, the lower is pink and wet; and the dark where the lips meet
      const rim = smoothstep(0.30, 0.95, line), upper = smoothstep(1.6290, 1.6335, fy), eyes = smoothstep(1.600, 1.608, fy);
      c.mulAssign(mix(vec3(1), mix(mix(vec3(0.82, 0.66, 0.62), vec3(0.66, 0.56, 0.53), dark), mix(vec3(0.26, 0.20, 0.19), vec3(0.13, 0.10, 0.10), female.mul(oneMinus(few))), upper), rim.mul(eyes).mul(mix(float(0.55), float(1), upper))));
      c.mulAssign(mix(vec3(1), vec3(0.36, 0.22, 0.21), smoothstep(0.25, 0.9, line).mul(oneMinus(eyes)).mul(0.9).mul(oneMinus(afar.mul(0.6)))));
      c.mulAssign(mix(vec3(1), vec3(0.66, 0.50, 0.48), at(0.0245, 1.5625, 0.0075, 0.0055)));
      rough.assign(mix(rough, float(0.30), smoothstep(0.55, 0.9, line).mul(eyes).mul(oneMinus(upper))));
    }
    if (near) If(tag.greaterThan(0.5), () => { c.assign(select(tag.greaterThan(1.5), flesh.mul(vec3(0.75, 0.5, 0.45)), mix(mix(vec3(0.045, 0.012, 0.011), vec3(0.20, 0.065, 0.058), smoothstep(1.560, 1.550, fy)), flesh.mul(vec3(0.42, 0.24, 0.23)), smoothstep(0.011, 0.019, fx)))); kinds.x.assign(0); rough.assign(1); });
    if (near) {
      // pores, seen only from close to
      const fineness = smoothstep(0.0016, 0.0005, w), round = q.x.atan(q.z.add(0.012)).mul(0.085).toVar(), po = noise(vec2(round, fy).mul(21)).toVar(), po2 = noise(vec2(round, fy).mul(74)).toVar();
      slope.addAssign(po.rg.sub(0.5).mul(0.035).add(po2.rg.sub(0.5).mul(0.12)).mul(fineness).mul(old.mul(0.7).add(0.7)).mul(oneMinus(max(few, dark).mul(0.75))).mul(kinds.x.max(0)));
      c.mulAssign(mix(float(1), po2.b.mul(0.16).add(0.92), fineness)); rough.addAssign(po.b.sub(0.5).mul(dark.mul(-0.09).add(0.12)).mul(fineness));
    } else {
      // from further off glasses are paint
      If(lG.y.greaterThan(0.5), () => {
        const gx = fx.sub(0.0325), gy = fy.sub(1.6315), box = length(max(vec2(abs(gx).sub(0.0165), abs(gy).sub(0.0115)), 0)).sub(0.006), ring = smoothstep(w.add(0.0011), 0.0004, abs(box)).mul(ahead), lens = smoothstep(w, 0, box).mul(ahead), arm = smoothstep(w.add(0.0014), 0.0006, abs(fy.sub(1.636))).mul(smoothstep(0.052, 0.058, fx)).mul(smoothstep(-0.022, -0.012, q.z));
        c.assign(mix(mix(c, vec3(0.012), lens.mul(step(1.5, lG.y))), vec3(0.025, 0.02, 0.018), max(ring, arm).mul(0.8)));
      });
    }
  }).ElseIf(kind.lessThan(1.5), () => {
    const d = uv.sub(0.5).mul(2).toVar(), on = x.xy.sub(0.5).mul(2).toVar(), r = length(d).toVar(), soft = near ? w.mul(45).add(0.015) : float(0.08), h = l(7).w, turn = d.x.atan(d.y).mul(3.2);
    const brown = mix(vec3(0.050, 0.022, 0.010), vec3(0.095, 0.045, 0.018), own(seed, 8.3)), pale = mix(vec3(0.042, 0.062, 0.080), vec3(0.060, 0.055, 0.024), fract(seed.mul(3.1))), iris = select(h.greaterThan(0.5).or(fract(seed.mul(7.3)).lessThan(0.55)), brown.mul(dark.mul(-0.45).add(1)), pale);
    const ray = near ? noise(vec2(turn, r.mul(0.7).add(seed))).b.mul(1.1).add(0.42) : float(1);
    // the white is not white: duller with age and in the dark-skinned, redder toward the corners
    c.assign(mix(vec3(0.40, 0.365, 0.345), vec3(0.32, 0.27, 0.235), max(dark.mul(0.8), smoothstep(0.45, 0.9, age))).mul(mix(vec3(1), vec3(0.88, 0.58, 0.50), smoothstep(0.50, 0.85, abs(on.x)))));
    c.assign(mix(c, iris.mul(ray).mul(smoothstep(0.50, 0.33, r).mul(0.88).add(0.12)).mul(d.y.mul(-0.9).add(1)), smoothstep(soft.add(0.475), float(0.475).sub(soft), r)));
    c.assign(mix(c, vec3(0.003), smoothstep(soft.add(0.20), float(0.20).sub(soft), r)));
    // in the shade of the upper lid and its lashes, and in the corners
    c.mulAssign(mix(float(1), float(0.30), smoothstep(0.02, 0.46, on.y))); c.mulAssign(mix(float(1), float(0.55), smoothstep(0.45, 0.80, abs(on.x))));
    // the sky in it
    const up = normalize(vec3(on, 0.75)).toVar();
    c.addAssign(vec3(0.05, 0.06, 0.07).mul(smoothstep(0.20, 0.32, up.y).mul(smoothstep(0.52, 0.40, up.y))).mul(smoothstep(0.55, 0.30, abs(up.x))));
    rough.assign(0.06); kinds.z.assign(1);
  }).ElseIf(kind.lessThan(2.5), () => {
    c.assign(mix(hair, vec3(0.02), 0.6).mul(0.16).add(0.002)); rough.assign(0.7);
    // teeth, with a line between one and the next, and gum above
    If(tag.greaterThan(2.5), () => {
      const g = fract(uv.x.mul(8)).sub(0.5).abs(), tall = uv.y.sub(0.5).abs().mul(2);
      c.assign(mix(vec3(0.46, 0.40, 0.32), vec3(0.40, 0.31, 0.20), smoothstep(0.4, 0.9, age)).mul(smoothstep(0.5, 0.45, g).mul(0.6).add(0.4)).mul(smoothstep(0.75, 0.15, uv.x)).mul(0.9)); c.assign(mix(c, vec3(0.16, 0.05, 0.045), smoothstep(0.70, 0.80, tall))); rough.assign(0.25);
    });
  }).ElseIf(kind.greaterThan(3.5), () => {
    // hairs of a beard
    const m = texture(kit.marks, uv).g; c.assign(hair.mul(m.mul(1.1).add(0.32)).mul(smoothstep(0, 0.4, fract(uv.y.mul(2))).mul(0.35).add(0.70))); rough.assign(0.8); kinds.y.assign(m.mul(1.2)); slope.assign(vec2(m.sub(0.5).mul(0.5), 0));
  }).ElseIf(kind.greaterThan(2.5).and(tag.greaterThan(1.5)), () => { c.assign(mix(vec3(0.55, 0.36, 0.12), vec3(0.50, 0.50, 0.52), step(0.6, own(seed, 9.7)))); rough.assign(0.22);
  }).Else(() => { c.assign(select(tag.greaterThan(0.5), vec3(0.010, 0.010, 0.012), select(fract(seed.mul(5.7)).lessThan(0.6), vec3(0.018, 0.015, 0.014), vec3(0.11, 0.055, 0.028)))); rough.assign(select(tag.greaterThan(0.5), 0.06, 0.32)); });
}

export function paintHair(B: Bare): void {
  strands(B);
  const { l, unpack, c, q, seed, crease, kinds, flesh } = B, hair = unpack(l(2).y), lum = dot(hair, vec3(0.3, 0.6, 0.1)).toVar();
  // among so many hairs light goes in and does not come out: black ones are blacker than anything worn; and what hangs down shades itself
  c.mulAssign(smoothstep(0.012, 0.16, lum).mul(0.52).add(0.48));
  // hair falls in sections a few fingers wide, each turned a little its own way, so that the shine breaks up from one to the next
  if (B.level < 2) {
    const lay = noise(vec2(q.x.mul(8).add(q.z.mul(5)).add(seed), q.y.mul(0.9))), some = l(8).y.greaterThan(0.5).select(0.25, 1);
    B.slope.addAssign(vec2(lay.r.sub(0.5).mul(1.5), lay.g.sub(0.5).mul(0.5)).mul(some).mul(smoothstep(0.10, 0.40, lum).mul(-0.45).add(1))); c.mulAssign(lay.b.sub(0.5).mul(smoothstep(0.10, 0.40, lum).mul(-0.6).add(1)).mul(some).add(1).max(0.35));
  }
  c.mulAssign(smoothstep(1.42, 1.70, q.y).mul(0.30).add(0.70));
  // the parting, not quite straight
  const code = fract(l(16).y).toVar(), line = code.sub(0.25).add(sin(q.z.mul(70).add(seed)).mul(0.0016)), parted = step(0.15, code).mul(step(l(0).w, 0.5)).mul(smoothstep(0.0028, 0.0006, abs(q.x.sub(line))).mul(0.75)).mul(smoothstep(1.700, 1.722, q.y)).mul(smoothstep(-0.075, -0.045, q.z)).mul(step(crease, 1.9)).toVar();
  c.assign(mix(c, flesh.mul(0.72), parted.mul(0.85))); kinds.y.mulAssign(oneMinus(parted));
}
function strands(B: Bare): void {
  const { l, unpack, c, uv, kit, near, rough, slope, q, seed, kinds, crease } = B, hair = unpack(l(2).y).toVar();
  c.assign(hair); rough.assign(select(l(8).y.greaterThan(0.5), 0.96, 0.82)); kinds.y.assign(1);
  if (!near) {
    // the shade between the hairs, and from a few metres off the hairs themselves, in strands that lie the way the shell runs
    const s = noise(vec2(uv.x.mul(B.level === 1 ? 38 : 24), uv.y.mul(0.8).add(seed))).b.toVar(), t = noise(vec2(uv.x.mul(11), uv.y.mul(0.6).add(seed))).r.toVar();
    c.mulAssign(smoothstep(1.52, 1.76, q.y).mul(0.42).add(0.52)); // lighter where the sky gets at it
    const deep = mix(float(1), float(0.42), smoothstep(0.05, 0.40, dot(hair, vec3(0.3, 0.6, 0.1)))).toVar(); // white hair has little shade between the strands
    c.mulAssign(s.sub(0.5).mul(1.9).mul(deep).add(1).max(0.2).mul(t.sub(0.5).mul(1.6).mul(deep).add(1).max(0.3))); kinds.y.assign(s.mul(1.5));
    slope.assign(vec2(s.sub(0.5).mul(1.1), 0));
    // toward its edge it thins out, one strand further than the next
    const edge = smoothstep(0.30, 0.95, crease.min(1.2).add(s.sub(0.5).mul(1.1))).mul(step(crease, 1.5)).mul(smoothstep(1.475, 1.51, q.y)).toVar(); // (what hangs ends on the shoulders)
    c.assign(mix(c, B.flesh.mul(0.80), edge.mul(0.88))); kinds.y.mulAssign(oneMinus(edge));
    return;
  }
  If(crease.greaterThan(1.9), () => {
    // a lock: each hair its own shade, dark at the root and between the locks, lighter toward the ends
    const m = texture(kit.marks, uv).g, t = crease.sub(2).div(0.9), s = noise(vec2(uv.x.mul(21).add(t.mul(7)), uv.y.mul(1.3))).b, along = fract(uv.y.mul(2)).toVar(), grey = dot(hair, vec3(0.3, 0.6, 0.1));
    c.assign(hair.mul(m.mul(1.15).add(0.28)).mul(t.mul(0.34).add(0.74)).mul(s.mul(0.8).add(0.62)).mul(smoothstep(-0.05, 0.55, along).mul(0.35).add(0.72)));
    c.assign(mix(c, c.mul(vec3(1.22, 1.08, 0.92)), smoothstep(0.4, 1, along).mul(step(0.03, grey))));
    slope.assign(vec2(m.sub(0.5).mul(0.5), s.sub(0.5).mul(0.35))); kinds.y.assign(m.mul(t.mul(0.8).add(0.3)).mul(l(8).y.greaterThan(0.5).select(0.5, 1.9)));
  }).Else(() => {
    const s = noise(vec2(uv.x.mul(52), uv.y.mul(0.9).add(seed))).b.mul(0.7).add(0.15), t = noise(vec2(uv.x.mul(17), uv.y.mul(0.7).add(seed))).r;
    c.mulAssign(s.mul(1.2).add(0.22).mul(t.mul(0.6).add(0.62)));
    slope.assign(vec2(s.sub(0.5).mul(1.7), t.sub(0.5).mul(0.5))); kinds.y.assign(s.mul(1.3));
    const way = l(FACE_TEXEL + 3).w.toVar();
    If(way.equal(1), () => {
      // cornrows: plaits from the brow to the nape, bare skin between them
      const a = q.x.div(q.y.sub(1.60).max(0.02).mul(0.5).add(0.055)).mul(9), i = floor(a), v = fract(a).sub(0.5).toVar(), run = q.z.sub(q.y.mul(0.6)).mul(95).add(i.mul(0.37)), knit = fract(run.add(abs(v).mul(1.1))).sub(0.5).abs().mul(2);
      const skin = smoothstep(0.36, 0.46, abs(v));
      c.assign(mix(hair.mul(knit.mul(0.9).add(0.35)), B.flesh.mul(0.62), skin)); slope.assign(vec2(v.mul(-3.2), knit.sub(0.5).mul(0.8)).mul(oneMinus(skin))); kinds.y.assign(oneMinus(skin));
    }).ElseIf(l(8).y.greaterThan(0.5), () => {
      // curls: laid from above on top of the head and round it below, so that they are the same size everywhere; what hangs is strands again
      const over = smoothstep(1.70, 1.765, q.y), curl = (d: number) => mix(noise(vec2(uv.x, q.y).mul(19).add(seed).add(d)), noise(q.xz.mul(19).add(seed).add(d)), over), k = curl(0).toVar(), round = smoothstep(1.59, 1.65, q.y);
      c.assign(mix(c, hair.mul(k.g.mul(0.6).add(0.52)), round)); kinds.y.assign(0.25);
      slope.assign(mix(slope, curl(0.004).rg.sub(k.rg).mul(6).add(k.bg.sub(0.5).mul(0.9)), round));
    });
  });
}

/** x: how far down the hand, how much it is the back of it, and that again across. */
export function paintHand(B: Bare): void {
  const { l, unpack, c, flesh, uv, x, near, rough, kinds, crease, w, slope } = B, glove = l(15).w.toVar(), luma = dot(flesh, vec3(0.3, 0.6, 0.1)), dark = smoothstep(0.20, 0.06, luma), palm = smoothstep(0.25, -0.35, x.y).toVar();
  c.assign(flesh); rough.assign(0.55); kinds.x.assign(1);
  // palms are pale in the darkest hand, knuckles and finger ends redder than the rest
  c.assign(mix(c, mix(c.mul(vec3(1.10, 0.93, 0.88)), vec3(0.42, 0.25, 0.18), dark.mul(0.75)), palm));
  const tip = uv.y.div(20), end = smoothstep(0.020, 0.004, tip).mul(step(0.085, x.x));
  c.mulAssign(mix(vec3(1), mix(vec3(1.06, 0.84, 0.80), vec3(0.72, 0.68, 0.68), dark), max(end.mul(0.7), crease.max(0).mul(oneMinus(palm)).mul(0.65))));
  if (near) {
    const across = uv.x.mul(2), a = tip.sub(0.0072).div(0.0062), nail = smoothstep(1.12, 0.92, length(vec2(across.div(0.66), a).abs().pow(vec2(2.6)))).mul(smoothstep(0.35, 0.6, x.y)).mul(step(0.08, x.x)).mul(smoothstep(0.0022, 0.0009, w)).toVar();
    c.assign(mix(c, mix(flesh.mul(vec3(1.12, 0.92, 0.90)).add(vec3(0.04, 0.025, 0.02)), vec3(0.55, 0.46, 0.40), smoothstep(-0.55, -0.8, a)), nail.mul(0.8))); rough.assign(mix(rough, float(0.28), nail));
    const po = noise(vec2(x.x.mul(20), x.y.add(uv.x)).mul(1.3)); slope.assign(po.rg.sub(0.5).mul(0.35)); c.mulAssign(po.b.mul(0.22).add(0.89));
  }
  If(glove.greaterThan(-0.5), () => { c.assign(unpack(glove)); rough.assign(0.7); kinds.x.assign(0); });
}

/** x: across a toe in half widths, how far from its end, and how far from the ankle. */
export function paintFoot(B: Bare, skin: N): void {
  const { flesh, x, w, y, kinds } = B, tip = x.y.div(20), a = tip.sub(0.0075).div(0.0062), toes = step(0.12, x.z);
  const nail = smoothstep(1.12, 0.92, length(vec2(x.x.mul(2).div(0.62), a).abs().pow(vec2(2.6)))).mul(toes).mul(smoothstep(0.004, 0.012, y)).mul(smoothstep(0.0022, 0.0009, w));
  kinds.x.assign(0.8);
  skin.assign(mix(skin, flesh.mul(vec3(1.12, 0.93, 0.90)).add(vec3(0.04, 0.03, 0.025)), nail.mul(0.7)));
}

// ------------------------------------------------------------------------------------------------ light

/** Light on people: a little of it goes round into the shaded side of skin, and reddens there; hair shines in bands across its strands. */
export class BodyLight extends THREE.PhysicalLightingModel {
  /** `own` the colour, `kinds` how much is skin, hair and wet, `strand` which way hair runs, in the world */
  constructor(private readonly own: N, private readonly kinds: N, private readonly strand: N) { super(); }
  override direct(data: N, builder: N): void {
    const { lightDirection, lightColor, reflectedLight } = data, k = this.kinds, before = reflectedLight.directSpecular.toVar();
    super.direct(data, builder);
    // the dull shine of any rough thing would lie as a gray veil on dark hair: all of its shine is in the bands
    reflectedLight.directSpecular.assign(mix(reflectedLight.directSpecular, before, k.y.clamp(0, 1).mul(0.9)));
    const from = dot(normalView, lightDirection).toVar(), lit = clamp(from, 0, 1);
    const round = clamp(from.add(0.32).div(1.32), 0, 1).pow(1.5).sub(lit).max(0);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(this.own).mul(vec3(1.0, 0.42, 0.28)).mul(round).mul(k.x).mul(0.55 / Math.PI));
    const T = normalize(transformNormalToView(this.strand)), H = normalize(lightDirection.add(positionViewDirection)), one = (shift: number, much: number): N => { const d = dot(normalize(T.add(normalView.mul(shift))), H); return pow(oneMinus(d.mul(d)).max(0), much); };
    const band = one(0.10, 60).mul(0.030).add(one(-0.12, 14).mul(this.own.add(0.012)).mul(0.42)).mul(smoothstep(-0.25, 0.35, from)).mul(k.y);
    reflectedLight.directSpecular.addAssign(lightColor.mul(band));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(this.own).mul(clamp(from.add(0.4).div(1.4), 0, 1).sub(lit).max(0)).mul(k.y).mul(0.6 / Math.PI));
  }
}
