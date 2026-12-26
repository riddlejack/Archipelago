// How far what moves by itself went in this frame. temporal.ts builds the picture up over frames and finds where a pixel was by the camera alone; somebody
// who walks by four metres off goes ten pixels a frame, so their past was looked for in the wrong place: edges in speckles, a striped shirt smeared across
// whoever walked beside it. A material that knows how far its points went (people, cars) says so, and is followed.
//
//   m.userData.step = varying(stepped(world, shift))     in the vertex stage: where the point is, and how far it came since the last frame, metres
//
// It travels in the alpha of the scene's picture, where markMoving wrote a plain 2 for whatever moves: of a half float's bits there, thirteen say how far
// across and down, and that costs no picture more. Two and no more (`packed` of what went too far) still says: it moves, nobody knows where to. Something
// see-through drawn over it later takes that number down, and it is read as another step: a wrong one, which the tests in temporal.ts turn away.
//
// Fifty pixels are far for a sixtieth of a second and not for an eighth: on a computer that draws eight worlds a second, a car going by at six metres goes a
// hundred. So the longer the time between two frames, the longer and the coarser the steps that can be told (`reach`).
//
// BEHIND GLASS. A room behind a pane is worked out by the pane's own shader (facade.ts), and lies on it as a painting would for whoever asks the depth. Walking by a
// shop a metre off, one saw its shelves go another way than the glass they were followed with: their past was laid on in the wrong place, and all of the window was streaks
// (Jack's MacBook, 2026-12-25). The codes that no step needs, some two hundred at the end, say how many times farther off than the pane it is what one sees there (`beyond`).
// `?panes=flat`: as before.
//
// `?motion=off`: nothing is followed.
import { Matrix4, Vector2 } from 'three/webgpu';
import { abs, float, floatBitsToUint, floor, log2, max, min, select, sqrt, uint, uintBitsToFloat, uniform, vec2, vec4 } from 'three/tsl';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** `?motion=off` */
export const FOLLOWED = !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('motion') === 'off');

/** From the world to the last frame's picture, by its unmoved camera; and the size of the picture built up, pixels. temporal.ts sets both. */
export const last = { clip: uniform(new Matrix4()), size: uniform(new Vector2(1, 1)) };

/** How many times fifty pixels a step may be long: in the frame being drawn, and in the picture that is shown (temporal.ts). */
export const reach = { now: uniform(1), shown: uniform(1) };

/** The frames as things move in them: which one this is, and the seconds since the one before, 0 where time stands still. */
export const beat = { no: 0, dt: 0, was: NaN, since: uniform(0),
  /** Before anything is moved to where it is at `clock`. */
  begin(clock: number): void { const d = clock - this.was; this.dt = d > 0 && d < 0.3 ? d : 0; this.since.value = this.dt; reach.now.value = Math.min(4, Math.max(1, this.dt * 30)); },
  /** Once the frame is drawn. */
  end(clock: number): void { this.was = clock; this.no++; } };

/** Pixels right and down that a point at `world` went since the last frame, having gone `shift` metres in the world: what the camera did is left out. */
export function stepped(world: N, shift: N): N {
  const at = (p: N): N => { const c = last.clip.mul(vec4(p, 1)).toVar() as N; return c.xy.div(max(c.w, 0.05)); };
  return at(world).sub(at(world.sub(shift))).mul(last.size).mul(vec2(0.5, -0.5));
}

/** Steps are kept finer the shorter they are: the nth is A n + B n² pixels, 50 at the last. */
const A = 0.25, B = 0.0095, MOST = 61, SIDE = MOST * 2 + 1, FAR = 50;
/** Under this it is as good as still. */
const STILL = 0.06;

/** the bits of a number from 2 up that a half float keeps whole: ten of its fraction, and which power of two */
const spelt = (code: N): N => uintBitsToFloat(code.shiftRight(uint(10)).add(uint(128)).shiftLeft(uint(23)).bitOr(code.bitAnd(uint(1023)).shiftLeft(uint(13))) as never) as N;
const spell = (alpha: N): N => { const bits = (floatBitsToUint(max(alpha, 1) as never) as N).toVar(); return float(bits.shiftRight(uint(23)).bitAnd(uint(255)).sub(uint(127)).max(uint(1)).sub(uint(1)).mul(uint(1024)).add(bits.shiftRight(uint(13)).bitAnd(uint(1023)))).toVar(); };
/** twice as far off is so many codes (at 72 the last said nine times, and with the nose at a window the far wall of a shop is twelve and more); the first of them, which says as far as the pane; and how many there are */
const TWICE = 40, PANE = SIDE * SIDE + 1, LAST = 15 * 1024 - 1 - PANE;
const FLAT = typeof location !== 'undefined' && new URLSearchParams(location.search).get('panes') === 'flat';
/** The alpha for what stands still and is seen through a pane, `times` as far off as that. */
export const beyond = (times: N): N => (FLAT ? float(1) : select((times as N).greaterThan(1.02), spelt(uint(floor(log2(max(times, 1)).mul(TWICE).add(0.5)).min(LAST).add(PANE))), float(1)));
/** How many times farther off than its pane an alpha says something is, as a power of two; and whether it says so. */
export function further(alpha: N): { by: N; said: N } { const code = spell(alpha).sub(PANE).toVar(); return { by: code.div(TWICE), said: (alpha as N).greaterThan(2).and(code.greaterThan(-0.5)) }; }

/** The alpha for a step in pixels: 1 for what stands still, 2 for what went further than can be said. */
export function packed(step: N): N {
  const s = (step as N).div(reach.now).toVar(), q = abs(s).toVar() as N, most = max(q.x, q.y).toVar() as N;
  const n = min(floor(sqrt(q.mul(4 * B).add(A * A)).sub(A).div(2 * B).add(0.5)), float(MOST)).mul(s.sign()).add(MOST).toVar() as N;
  const code = uint(n.x.add(n.y.mul(SIDE)).add(1.5)).toVar() as N;
  const said = spelt(code);
  return select(most.mul(reach.now).lessThan(STILL), float(1), select(most.lessThan(FAR), said, float(2)));
}

/** The step an alpha tells of, pixels, and in z whether it tells of one. */
export function unpacked(alpha: N): { step: N; known: N } {
  const code = spell(alpha);
  const c = code.sub(1), y = floor(c.div(SIDE).add(0.5 / SIDE)).toVar() as N, n = vec2(c.sub(y.mul(SIDE)), y).sub(MOST).toVar() as N, m = abs(n).toVar() as N;
  return { step: m.mul(A).add(m.mul(m).mul(B)).mul(n.sign()).mul(reach.now), known: (alpha as N).greaterThanEqual(2).and(code.greaterThan(0.5)).and(c.lessThan(SIDE * SIDE)) };
}
