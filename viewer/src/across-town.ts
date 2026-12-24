// What a pane high over the street mirrors: the other towers, each with its own top against the sky, and the sky between them. A picture taken
// from where the eye stands (probe.ts) can't tell, for the eye sees none of that; and the plan of what stands right across the street ends at
// forty metres. So the ray goes on from the pane over a plan of the town that has every house's height and colour, until it meets one.
//
// The plan lies on the lamps' sheet (lamplight.ts), as walls have no free place to bind another picture.
import { Break, Fn, If, Loop, abs, cameraPosition, dot, float, floor, fract, length, max, mix, normalize, oneMinus, select, sin, smoothstep, step, vec2, vec3, vec4 } from './nodes';
import { TOWN, TOWN_HIGH, indoors, thrownKey, townAt, townFrame } from './lamplight';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** metres over the street from which on, and by which wholly, a pane goes by the plan; and the same for one that is too far from the eye to go by the picture */
const FROM = 24, BY = 40, AFAR: [number, number] = [3, 7];

/** How far a pane `above` metres over the street goes by the plan of the town, 0 to 1. `near`: how far it can go by the picture taken where the eye is (probe.ts), which has the boards in it. */
export const townShare = (above: N, near: N): N => max(smoothstep(FROM, BY, above), smoothstep(...AFAR, above).mul(oneMinus(near))).mul(step(1, townFrame.w));

/** how wide a pixel of the screen is, in metres at one metre */
const PIXEL = 0.0008;

const heightAt = (x: N, z: N): N => { const h = townAt(x, z).r.toVar(); return h.mul(h).mul(TOWN_HIGH); };

/**
 * What lies along `ray` from p, a pane in a wall that looks along n: its light, and in w 1 where a house stands there and 0 where the sky is.
 * `heaven` gives the sky's light for a direction.
 */
export const acrossTown = (at0: N, n0: N, above: N, ray0: N, heaven: (d: N) => N, sun: N): N => (Fn as N)(() => {
  const p = vec3(at0).toVar(), n = vec3(n0).toVar(), d = vec3(ray0).toVar(), y0 = p.y.sub(townFrame.z).toVar();
  const t = float(5).toVar(), last = float(2).toVar(), found = float(0).toVar(), top = float(0).toVar(), edge = float(TOWN / 2 - 4).toVar();
  // (a pane at the wall's face: the first steps go straight out, clear of what belongs to the house itself)
  const street = y0.sub(above).toVar(), x0 = p.x.add(n.x.mul(3)).toVar(), z0 = p.z.add(n.z.mul(3)).toVar();
  Loop(40, () => {
    const x = x0.add(d.x.mul(t)).toVar(), z = z0.add(d.z.mul(t)).toVar(), y = y0.add(d.y.mul(t)).toVar();
    If(y.greaterThan(townFrame.w).or(max(abs(x.sub(townFrame.x)), abs(z.sub(townFrame.y))).greaterThan(edge)), () => { Break(); });
    top.assign(heightAt(x, z).max(street));
    If(y.lessThan(top), () => { found.assign(1); Break(); });
    last.assign(t);
    t.addAssign(t.mul(0.1).clamp(4, 20));
  });
  const out = vec4(0).toVar();
  If(found.greaterThan(0.5), () => {
    const a = last.toVar(), b = t.toVar();
    Loop(5, () => {
      const m = a.add(b).mul(0.5).toVar(), under = step(y0.add(d.y.mul(m)), heightAt(x0.add(d.x.mul(m)), z0.add(d.z.mul(m))).max(street)).toVar();
      a.assign(mix(m, a, under)); b.assign(mix(b, m, under));
    });
    const x = x0.add(d.x.mul(b)).toVar(), z = z0.add(d.z.mul(b)).toVar(), y = y0.add(d.y.mul(b)).toVar(), e = float(3);
    // which way that wall looks: down the slope of the plan there, and where that is flat, back along the ray
    const slope = vec2(heightAt(x.sub(e), z).sub(heightAt(x.add(e), z)), heightAt(x, z.sub(e)).sub(heightAt(x, z.add(e)))).toVar(), back = vec2(d.x, d.z).negate();
    const m = normalize(select(length(slope).greaterThan(4), slope, back).add(vec2(1e-4, 0))).toVar();
    const deep = d.mul(2).toVar(), paint = townAt(x.add(deep.x), z.add(deep.z)).toVar(), c0 = paint.gba.mul(paint.gba).toVar(), c = mix(vec3(dot(c0, vec3(0.3, 0.6, 0.1))), c0, 0.6).toVar();
    const lit = max(dot(m, vec2(sun.x, sun.z)), 0).mul(smoothstep(4, 40, y).mul(0.65).add(0.35)), air = heaven(normalize(vec3(m.x, 0.55, m.y))).toVar();
    const wall = c.mul(thrownKey.mul(lit).mul(1 / Math.PI).add(air.mul(0.5))).toVar();
    // its floors and bays, as sharp as the way from the eye over the pane to that wall leaves them, and evened out beyond: a mirror of flat gray blocks is what gives painted glass away
    const kind = fract(sin(dot(floor(c0.mul(90)), vec3(12.9, 78.2, 37.7))).mul(437.5)).toVar(), high = mix(float(3.3), float(4.1), kind).toVar(), broad = mix(float(1.7), float(5.2), fract(kind.mul(7.3))).toVar();
    const blur = length(p.sub(cameraPosition)).add(b).mul(PIXEL).toVar(), side = x.mul(m.y).sub(z.mul(m.x)).toVar();
    const part = (at: N, one: N, share: N): N => { // how much of a pixel at `at` lies in the open part of a row that comes back every `one` metres
      const w = max(blur.div(one), 0.03).toVar(), f = abs(fract(at.div(one)).sub(0.5)).toVar();
      return mix(smoothstep(w.mul(0.5).negate(), w.mul(0.5), share.mul(0.5).sub(f)), share, smoothstep(0.45, 1.1, w));
    };
    const pane = part(y.sub(street), high, float(0.62)).mul(part(side, broad, mix(float(0.62), float(1), step(0.7, kind)))).toVar();
    const glass = air.mul(0.16).add(c.mul(air).mul(0.05)).add(vec3(1, 0.76, 0.50).mul(indoors).mul(0.14));
    // (down on the street itself there are no windows: asphalt and pavement under what sky they have)
    const road = step(heightAt(x, z), street.add(1)).toVar();
    out.assign(vec4(mix(mix(wall, glass, pane), air.mul(0.07), road), 1));
  });
  return out;
})();
