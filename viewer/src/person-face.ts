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
export const enum Kind { SKIN, EYE, LASH, GLASS }
/** Where in a row of looks the shares of the shapes stand; and in the last texel how cheerful somebody is and how their hair is done. */
export const FACE_TEXEL = 17;
/** What is painted on the bare body: `x` is what the vertex shader sends of it, `kinds` how much of a pixel is skin, hair, or wet. */
export interface Bare extends Paint { kit: Kit; clock: N; x: N; crease: N; kinds: N; level: 0 | 1 | 2 }

// ------------------------------------------------------------------------------------------------ in the vertex shader

const three = (u: N): N => vec3(u.bitAnd(uint(1023)).toFloat(), u.shiftRight(uint(10)).bitAnd(uint(1023)).toFloat(), u.shiftRight(uint(20)).bitAnd(uint(1023)).toFloat()).div(511).sub(1);
const byte = (u: N, at: number): N => u.shiftRight(uint(at)).bitAnd(uint(255)).toFloat().div(255);
const half = (u: N, at: number): N => u.shiftRight(uint(at)).bitAnd(uint(65535)).toFloat().div(65535);

/** Eyes shut for a moment every five seconds or so. */
const blinking = (clock: N, seed: N): N => { const t = fract(clock.mul(0.21).add(seed.mul(0.37))); return smoothstep(0.970, 0.982, t).mul(smoothstep(1.0, 0.986, t)); };

export interface HeadPoint { p: N; n: N; at: N; sky: N; uv: N; crease: N; extra: N }
/** A point of somebody's head. `from` is its first texel; near by every shape counts, further off the first few. */
export function headAt(kit: Kit, clock: N, level: 0 | 1 | 2, from: N, kind: N, look: (k: number) => N, hands: N): HeadPoint {
  const x = from.mod(HEAD_W), y = from.div(HEAD_W), load = (k: number): N => textureLoad(kit.heads, ivec2(x.add(k), y), int(0));
  const a = load(0).toVar(), many = [SHAPES, 8, 4][level], at = vec3(half(a.x, 0).sub(0.5).mul(0.4), half(a.x, 16).mul(0.4).add(1.4), half(a.y, 0).sub(0.5).mul(0.4)).toVar();
  const p = vec3(at).toVar(), n = three(a.z).toVar(), last = look(FACE_TEXEL + 3).toVar(), seed = look(5).w.toVar();
  for (let t = 0; t * 4 < many; t++) {
    const s = t * 4, f = Array.from(kit.far.subarray(s, s + 4)), g = Array.from(kit.tilt.subarray(s, s + 4));
    let w: N;
    if (s < WAYS) {
      const two = look(FACE_TEXEL + (t >> 1)), v = t & 1 ? two.zw : two.xy, hi = floor(v.div(4096)), lo = v.sub(hi.mul(4096));
      w = vec4(lo.x, hi.x, lo.y, hi.y).div(2047).sub(1).toVar();
    } else {
      // what the face is doing: lids, smile, mouth, brows
      const talk = step(1024, hands.mod(2048)).mul(smoothstep(-0.2, 0.3, sin(clock.mul(0.83).add(seed)))), say = sin(clock.mul(13).add(seed)).mul(0.5).add(sin(clock.mul(7.3).add(seed.mul(2.1))).mul(0.5)).add(0.35).clamp(0, 1).mul(talk);
      const mood = last.z, slow = sin(clock.mul(0.31).add(seed.mul(1.7))).mul(0.5).add(0.5);
      w = vec4(blinking(clock, seed), mood.mul(slow.mul(0.6).add(0.4)), say.mul(0.55), talk.mul(slow).mul(0.6).add(mood.mul(0.15))).toVar();
    }
    const d = load(1 + t).toVar(), q = [w.x, w.y, w.z, w.w], c = [d.x, d.y, d.z, d.w];
    for (let i = 0; i < 4; i++) p.addAssign(three(c[i]).mul(q[i].mul(f[i])));
    if (level < 2) { const e = load(1 + SHAPES / 4 + t).toVar(), k = [e.x, e.y, e.z, e.w]; for (let i = 0; i < 4; i++) n.addAssign(three(k[i]).mul(q[i].mul(g[i]))); }
  }
  n.assign(normalize(n));
  const lb = a.y.shiftRight(uint(24)), line = lb.bitAnd(uint(15)).toFloat().div(15).toVar(), beard = lb.shiftRight(uint(4)).bitAnd(uint(15)).toFloat().div(15).toVar(), tag = a.z.shiftRight(uint(30)).toFloat().toVar(), l6 = look(6).toVar();
  const uv = vec2(a.w.bitAnd(uint(4095)).toFloat(), a.w.shiftRight(uint(12)).bitAnd(uint(4095)).toFloat()).div(4095).toVar();
  // a full beard stands off the jaw
  p.addAssign(n.add(vec3(0, -0.5, 0.1)).mul(smoothstep(0.25, 0.9, beard).mul(select(l6.x.greaterThan(1.5), 0.0085, 0))));
  // glasses are there for those who wear them, and clear ones have nothing in the frame
  If(kind.greaterThan(Kind.GLASS - 0.5).and(l6.y.lessThan(0.5).or(l6.y.lessThan(1.5).and(tag.greaterThan(0.5)))), () => { p.assign(vec3(0, 1.62, 0)); });
  // eyes turn together, now here, now there
  If(kind.sub(Kind.EYE).abs().lessThan(0.5), () => {
    const t = clock.mul(0.45).add(seed.mul(3.3)), k = floor(t), g = vec2(fract(sin(k.mul(12.99).add(seed)).mul(437.5)), fract(sin(k.mul(78.2).add(seed)).mul(375.8))).sub(0.5);
    uv.subAssign(g.mul(vec2(0.16, 0.05)));
  });
  return { p, n, at, sky: byte(a.y, 16), uv, crease: byte(a.w, 24).sub(0.5).mul(0.12), extra: vec4(line, beard, tag, kind) };
}

// ------------------------------------------------------------------------------------------------ in the fragment shader

const noise = (uv: N): N => texture(noiseTexture(), uv);

/** What a neck, arms and legs are, beside what the picture of a face makes of the same skin. */
export const bodyOf = (flesh: N): N => {
  const much = vec3(0.92, 0.84, 0.83), dark = smoothstep(0.20, 0.06, dot(flesh, vec3(0.3, 0.6, 0.1)));
  return flesh.mul(mix(much, much.pow(vec3(0.8)), dark));
};
export function paintHead(B: Bare): void {
  const { l, unpack, c, flesh, uv, x, kit, near, rough, slope, q, w, seed, kinds, level } = B;
  const lG = l(6).toVar(), lC = l(2), age = l(8).w.toVar(), hair = unpack(lC.y).toVar(), female = lG.w, line = x.x, tag = x.z, kind = x.w, luma = dot(flesh, vec3(0.3, 0.6, 0.1)).toVar(), dark = smoothstep(0.20, 0.06, luma).toVar();
  const fx = abs(q.x).toVar(), fy = q.y, ahead = smoothstep(0.035, 0.055, q.z);
  If(kind.lessThan(0.5), () => {
    const u = uv.x.clamp(0.006, 0.994), old = smoothstep(0.42, 0.80, age).toVar(), tile = (k: N): N => { const t = texture(kit.skin, vec2(u.add(k).mul(0.25), uv.y)).rgb; return t.mul(t).mul(2); };
    const much = mix(tile(female), tile(female.add(2)), old).toVar();
    // what colours pale skin shows less in dark, and the furrows show as much
    much.assign(mix(much, vec3(0.92, 0.84, 0.83), smoothstep(1.550, 1.505, fy)));
    const grey = dot(much, vec3(0.3, 0.6, 0.1));
    c.assign(flesh.mul(mix(much, mix(vec3(grey), much, 0.55).pow(vec3(0.8)), dark)));
    kinds.x.assign(1);
    rough.assign(mix(float(0.60), float(0.54), dark));
    if (level < 2) {
      const m = texture(kit.marks, vec2(u.mul(0.5), uv.y)).rgb.toVar();
      // lips: redder on the pale, browner and pinker inside on the dark
      const lips = m.g.mul(mix(float(0.75), float(0.95), female)), lip = mix(c.mul(vec3(0.92, 0.72, 0.71)), c.mul(vec3(0.96, 0.80, 0.82)), dark);
      c.assign(mix(c, lip, lips)); rough.assign(mix(rough, float(0.46), lips));
      // stubble under the skin for any man, on it for some, a beard for others
      const grain = near ? noise(vec2(q.x.mul(70), fy.mul(28)).add(seed)).b.toVar() : float(0.5), strand = near ? noise(vec2(q.x.mul(34), fy.mul(9)).add(seed)).b.toVar() : float(0.5), full = step(1.5, lG.x), some = step(0.5, lG.x).mul(oneMinus(full)), man = oneMinus(female).mul(smoothstep(0.16, 0.24, age));
      const jaw = max(m.b, x.y.mul(0.9)).toVar();
      c.assign(mix(c, mix(c.mul(vec3(0.70, 0.72, 0.76)), hair, 0.25), jaw.mul(man).mul(0.22)));
      c.assign(mix(c, hair, jaw.mul(some).mul(smoothstep(0.30, 0.75, grain.add(jaw.mul(0.25)))).mul(0.72)));
      const thick = smoothstep(0.16, 0.42, jaw.add(strand.sub(0.5).mul(0.34))).mul(full).mul(oneMinus(m.g.mul(1.6)).clamp(0, 1)).toVar();
      c.assign(mix(c, hair.mul(strand.mul(1.1).add(0.40)), thick)); rough.assign(mix(rough, float(0.80), thick)); kinds.x.subAssign(thick);
      if (near) slope.assign(vec2(strand.sub(0.5).mul(1.4), 0).mul(thick));
      // brows
      const slight = max(female, step(age, 0.16)).toVar(), brow = smoothstep(mix(float(0.10), float(0.22), slight), mix(float(0.62), float(0.85), slight), m.r).mul(mix(float(0.95), float(0.80), female)).mul(near ? noise(vec2(fx.mul(60).add(fy.mul(34)), fy.mul(26)).add(seed)).b.mul(0.7).add(0.62).clamp(0, 1) : 1);
      c.assign(mix(c, hair.mul(0.55), brow.mul(mix(float(0.92), float(0.60), smoothstep(0.7, 0.9, age)))));
    } else c.mulAssign(oneMinus(smoothstep(0.020, 0.010, length(vec2(fx.sub(0.031), fy.sub(1.636).mul(1.4)))).mul(ahead).mul(0.45)));
    // roots of hair, or hair cut to the skin
    const edge = near ? noise(vec2(q.x.mul(15).add(q.z.mul(21)), fy.mul(11))).b.sub(0.5).mul(0.016) : float(0), shave = near ? noise(vec2(q.x.add(q.z).mul(60), fy.mul(60))).b.mul(0.5).add(0.62).clamp(0, 1) : float(0.9);
    const roots = smoothstep(-0.006, 0.009, B.crease.add(edge)).mul(l(7).z).mul(shave).mul(select(abs(l(7).z.sub(0.45)).lessThan(0.01), smoothstep(1.722, 1.695, fy).mul(1.7), 1)).toVar();
    c.assign(mix(c, hair.mul(0.85), roots)); kinds.x.mulAssign(oneMinus(roots.mul(0.7))); rough.assign(mix(rough, float(0.75), roots));
    // the wet edge of the lid, and lashes at their roots
    if (level < 2) { const rim = smoothstep(0.35, 0.95, line); c.mulAssign(mix(vec3(1), mix(vec3(0.42, 0.33, 0.32), vec3(0.20, 0.16, 0.15), female), rim.mul(mix(float(0.6), float(0.9), smoothstep(1.629, 1.634, fy))))); }
    If(tag.greaterThan(0.5), () => { c.assign(select(tag.greaterThan(1.5), flesh.mul(vec3(0.75, 0.5, 0.45)), vec3(0.055, 0.016, 0.014))); kinds.x.assign(0); rough.assign(1); });
    if (near) {
      // pores, seen only from close to
      const fineness = smoothstep(0.0016, 0.0005, w), po = noise(uv.mul(vec2(11, 22))).toVar();
      slope.addAssign(po.rg.sub(0.5).mul(0.22).mul(fineness).mul(old.mul(0.7).add(0.6)).mul(kinds.x.max(0)));
      c.mulAssign(mix(float(1), po.b.mul(0.14).add(0.93), fineness));
    } else {
      // from further off glasses are paint
      If(lG.y.greaterThan(0.5), () => {
        const gx = fx.sub(0.0325), gy = fy.sub(1.6315), box = length(max(vec2(abs(gx).sub(0.0165), abs(gy).sub(0.0115)), 0)).sub(0.006), ring = smoothstep(w.add(0.0011), 0.0004, abs(box)).mul(ahead), lens = smoothstep(w, 0, box).mul(ahead), arm = smoothstep(w.add(0.0014), 0.0006, abs(fy.sub(1.636))).mul(smoothstep(0.052, 0.058, fx)).mul(smoothstep(-0.022, -0.012, q.z));
        c.assign(mix(mix(c, vec3(0.012), lens.mul(step(1.5, lG.y))), vec3(0.025, 0.02, 0.018), max(ring, arm).mul(0.8)));
      });
    }
  }).ElseIf(kind.lessThan(1.5), () => {
    const d = uv.sub(0.5).mul(2).toVar(), r = length(d).toVar(), soft = near ? w.mul(60).add(0.02) : float(0.08), h = l(7).w, turn = d.x.atan(d.y).mul(3.2);
    const brown = vec3(0.075, 0.034, 0.014), pale = mix(vec3(0.13, 0.19, 0.24), vec3(0.15, 0.15, 0.06), fract(seed.mul(3.1))), iris = select(h.greaterThan(0.5).or(fract(seed.mul(7.3)).lessThan(0.55)), brown, pale);
    const ray = near ? noise(vec2(turn, r.mul(0.7).add(seed))).b.mul(0.9).add(0.5) : float(1);
    c.assign(vec3(0.47, 0.43, 0.405).mul(mix(vec3(1), vec3(0.88, 0.62, 0.52), smoothstep(0.55, 0.95, r))).mul(mix(float(1), float(0.86), smoothstep(0.35, 0.6, age))));
    c.assign(mix(c, iris.mul(ray).mul(smoothstep(0.44, 0.34, r).mul(0.75).add(0.25)), smoothstep(soft.add(0.42), float(0.42).sub(soft), r)));
    c.assign(mix(c, vec3(0.004), smoothstep(soft.add(0.17), float(0.17).sub(soft), r)));
    // in the shade of the upper lid
    c.mulAssign(mix(float(1), float(0.38), smoothstep(0.05, 0.42, d.y)));
    rough.assign(0.07); kinds.z.assign(1);
  }).ElseIf(kind.lessThan(2.5), () => { c.assign(hair.mul(0.18).add(0.004)); rough.assign(0.7); })
    .Else(() => { c.assign(select(tag.greaterThan(0.5), vec3(0.010, 0.010, 0.012), select(fract(seed.mul(5.7)).lessThan(0.6), vec3(0.018, 0.015, 0.014), vec3(0.11, 0.055, 0.028)))); rough.assign(select(tag.greaterThan(0.5), 0.06, 0.32)); });
}

export function paintHair(B: Bare): void {
  const { l, unpack, c, uv, kit, near, rough, slope, q, seed, kinds, crease } = B, hair = unpack(l(2).y).toVar();
  c.assign(hair); rough.assign(0.82); kinds.y.assign(1);
  if (!near) return;
  If(crease.greaterThan(1.9), () => {
    const m = texture(kit.marks, uv).g, t = crease.sub(2).div(0.9), s = noise(vec2(uv.x.mul(29).add(t.mul(7)), uv.y.mul(1.3))).b;
    c.assign(hair.mul(m.mul(1.35).add(0.18)).mul(t.mul(0.24).add(0.82)).mul(s.mul(1.1).add(0.50)));
    slope.assign(vec2(m.sub(0.5).mul(0.9), 0)); kinds.y.assign(m.mul(s).mul(2.4));
  }).Else(() => {
    const s = noise(vec2(uv.x.mul(13), uv.y.mul(0.9).add(seed))).b, t = noise(vec2(uv.x.mul(4.1), uv.y.mul(1.7).add(seed))).r;
    c.mulAssign(s.mul(1.2).add(0.22).mul(t.mul(0.6).add(0.62)));
    slope.assign(vec2(s.sub(0.5).mul(1.7), t.sub(0.5).mul(0.5))); kinds.y.assign(s.mul(1.3));
    const way = l(FACE_TEXEL + 3).w.toVar();
    If(way.equal(1), () => {
      // cornrows: plaits from the brow to the nape, bare skin between them
      const a = q.x.div(q.y.sub(1.60).max(0.02).mul(0.5).add(0.055)).mul(9), i = floor(a), v = fract(a).sub(0.5).toVar(), run = q.z.sub(q.y.mul(0.6)).mul(95).add(i.mul(0.37)), knit = fract(run.add(abs(v).mul(1.1))).sub(0.5).abs().mul(2);
      const skin = smoothstep(0.36, 0.46, abs(v));
      c.assign(mix(hair.mul(knit.mul(0.9).add(0.35)), B.flesh.mul(0.62), skin)); slope.assign(vec2(v.mul(-3.2), knit.sub(0.5).mul(0.8)).mul(oneMinus(skin))); kinds.y.assign(oneMinus(skin));
    }).ElseIf(l(8).y.greaterThan(0.5), () => {
      // curls: laid from above on top of the head and round it below, so that they are the same size everywhere
      const over = smoothstep(1.70, 1.765, q.y), curl = (d: number) => mix(noise(vec2(uv.x.mul(19), q.y.mul(19)).add(seed).add(d)), noise(q.xz.mul(19).add(seed).add(d)), over), k = curl(0).toVar();
      c.assign(hair.mul(k.g.mul(0.9).add(0.35))); kinds.y.assign(0.25);
      slope.assign(curl(0.004).rg.sub(k.rg).mul(9).add(k.bg.sub(0.5).mul(1.2)));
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
    super.direct(data, builder);
    const { lightDirection, lightColor, reflectedLight } = data, k = this.kinds, from = dot(normalView, lightDirection).toVar(), lit = clamp(from, 0, 1);
    const round = clamp(from.add(0.32).div(1.32), 0, 1).pow(1.5).sub(lit).max(0);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(this.own).mul(vec3(1.0, 0.42, 0.28)).mul(round).mul(k.x).mul(0.55 / Math.PI));
    const T = normalize(transformNormalToView(this.strand)), H = normalize(lightDirection.add(positionViewDirection)), one = (shift: number, much: number): N => { const d = dot(normalize(T.add(normalView.mul(shift))), H); return pow(oneMinus(d.mul(d)).max(0), much); };
    const band = one(0.10, 44).mul(0.010).add(one(-0.12, 12).mul(this.own).mul(0.28)).mul(smoothstep(-0.25, 0.35, from)).mul(k.y);
    reflectedLight.directSpecular.addAssign(lightColor.mul(band));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(this.own).mul(clamp(from.add(0.4).div(1.4), 0, 1).sub(lit).max(0)).mul(k.y).mul(0.6 / Math.PI));
  }
}
