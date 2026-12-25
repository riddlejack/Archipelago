import { Fn, If, abs, float, floor, fract, max, min, mix, mod, select, sin, smoothstep, step, vec3 } from 'three/tsl';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const h1 = (n: N): N => fract(sin(n.mul(127.1)).mul(43758.5453));
const h2 = (a: N, b: N): N => fract(sin(a.mul(127.1).add(b.mul(311.7))).mul(43758.5453));

/** How much of a band from a to b a pixel w wide covers that lies at x. */
const cover = (x: N, a: N, b: N, w: N): N => min(x.add(w.mul(0.5)), b).sub(max(x.sub(w.mul(0.5)), a)).div(w).clamp(0, 1);

/**
 * What a tower wears after dark besides its windows. About a third of the tall ones in a big city are dressed: the top washed with light, a line round
 * the parapet, tubes down the corners, fins lit from below, or a sign under the roof. Without them a skyline at dusk is a wall of punched cards.
 *
 * `u` along the wall and `long` its length, `y` over the ground and `top` the height of the building; `own` a number of the house's, 0 to 1.
 * `du`, `dv`: metres to a pixel.
 */
export const dressed = Fn(([u, long, y, top, own, du, dv]: N[]) => {
  const out = vec3(0).toVar();
  const kind = h1(own.mul(977).add(3)).toVar(), hue = h1(own.mul(571).add(11)).toVar();
  const warm = vec3(1, 0.80, 0.52), cool = vec3(0.80, 0.90, 1);
  const color = select(hue.lessThan(0.36), warm, select(hue.lessThan(0.62), cool, select(hue.lessThan(0.74), vec3(0.16, 0.38, 1), select(hue.lessThan(0.82), vec3(0.10, 0.85, 0.62), select(hue.lessThan(0.91), vec3(1, 0.13, 0.10), vec3(0.85, 0.16, 0.95)))))).toVar();
  const down = top.sub(y).toVar(); // from the parapet
  const rim = cover(down, float(0.25), float(0.75), dv);
  // the top, washed from lamps on its ledge: brightest at their foot
  const deep = top.mul(0.07).clamp(6, 22).toVar(), wash = step(0, deep.sub(down)).mul(mix(float(0.25), float(1), down.div(deep).clamp(0, 1).pow(1.6))).mul(smoothstep(-0.6, 0.6, abs(fract(u.div(3)).sub(0.5)).sub(0.12)).mul(0.5).add(0.5));
  If(kind.lessThan(0.13), () => { out.assign(color.mul(wash.mul(0.55).add(rim.mul(0.8)))); })
    .ElseIf(kind.lessThan(0.20), () => { out.assign(color.mul(max(rim.mul(2.4), cover(down, float(4), float(4.4), dv).mul(1.6)))); })
    .ElseIf(kind.lessThan(0.27), () => { // tubes down two corners and round the top
      out.assign(color.mul(max(rim, cover(u, float(0.1), float(0.55), du).mul(step(12, y))).mul(2.2)));
    })
    .ElseIf(kind.lessThan(0.33), () => { // its fins, lit from below storey by storey in the upper half
      const each = float(4.5), fin = cover(abs(fract(u.div(each)).sub(0.5)).mul(each), float(-1), float(0.22), du), part = smoothstep(0.35, 0.6, y.div(top));
      out.assign(color.mul(fin).mul(part).mul(fract(y.div(28)).oneMinus().pow(1.5).mul(0.8).add(0.25)).mul(1.7));
    });
  // a sign under the roof: strokes on a grid, alike on both sides as most letters are; from across a harbor nobody can read more
  If(kind.greaterThan(0.80).and(long.greaterThan(16)).and(down.lessThan(22)), () => {
    const high = top.mul(0.036).clamp(3.5, 9).toVar(), many = min(floor(long.mul(0.62).div(high.mul(0.86))), float(9)).toVar(), wide = high.mul(0.86);
    const x = u.sub(long.mul(0.5)).div(wide).add(many.mul(0.5)).toVar(), v = down.sub(high.mul(0.6)).div(high).toVar(); // v 0 at the top of the letters, 1 at their foot
    const letter = floor(x).toVar(), cx = fract(x).div(0.78).toVar(), in_ = step(0, x).mul(step(x, many)).mul(step(cx, 1)).mul(step(0, v)).mul(step(v, 1));
    const gx = floor(cx.mul(5)).toVar(), gy = floor(v.mul(5)).toVar(), side = min(gx, float(4).sub(gx)), stem = step(side, 0.5); // both stems, or a bar at top, middle or foot
    const pick = h2(letter.add(own.mul(131)), own.mul(17)).toVar(), bar = step(mod(gy, 2), 0.5).mul(step(0.35, h1(pick.mul(19).add(gy))));
    const drawn = max(stem.mul(step(h1(pick.mul(7).add(gx)), 0.85)), bar), blur = smoothstep(0.12, 0.45, max(du.div(wide), dv.div(high))); // too far to be told apart: a glowing strip
    out.addAssign(select(hue.lessThan(0.3), vec3(1, 0.10, 0.07), select(hue.lessThan(0.6), vec3(0.95, 0.97, 1), select(hue.lessThan(0.8), vec3(0.10, 0.36, 1), vec3(1, 0.62, 0.10)))).mul(in_).mul(mix(drawn, float(0.6), blur)).mul(4.2));
  });
  return out;
});
