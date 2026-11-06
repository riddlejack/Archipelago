// The Alcaraz toy's moves (alcaraz-toy, November 5, 2026): his key poses and the clips made of them, each a pure
// function of its own clock, so a frame is the same however it is reached (a capture steps the clock frame by frame).
//
// Poses are in his frame (_alcaraz-toy-draw.ts Pose): x along the way he faces from his anchor, heights up from the
// floor, hands relative to the shoulder. A clip returns a pose and, where he travels, how far.

import { type Pose, type P, BODY, CHAIR, HIP, clamp, clamp01, easeIn, easeIn3, easeOut, easeOut3, lerp, lerpPose, racketCentre, smooth, solve } from './_alcaraz-toy-draw';

const base: Pose = {
  px: 0,
  py: HIP - 6,
  lean: 6,
  twist: 0.35,
  nod: 0,
  yaw: 0,
  fF: [22, BODY.ankle, 0],
  fB: [-20, BODY.ankle, 0],
  hF: [10, -126],
  hB: [-6, -128],
  eF: [-0.4, -1],
  eB: [-0.4, -1],
  rk: 70,
  lap: 0,
  behind: 0,
  rBack: 0,
  two: 0,
  lids: 0.12,
  brows: 0,
  mouth: 0,
  heelB: 0,
};
const pose = (o: Partial<Pose>): Pose => ({ ...base, ...o });

// ---------------------------------------------------------------- sitting (anchor: the chair's middle)
/** Slumped in the chair: slid forward, leaning back, the near arm hooked over the chair's back, the far hand on the
 *  racket across his lap, ankles crossed far out; lids half down. */
export const LAZY: Pose = pose({
  px: 26,
  py: CHAIR.seat + 12,
  lean: -26,
  twist: 0.3,
  nod: 14,
  fF: [196, 30, 46],
  fB: [184, BODY.ankle + 1, 34],
  hF: [-57, -18],
  hB: [74, -92],
  eF: [-0.5, 1],
  eB: [-0.2, -1],
  lap: 1,
  behind: 1,
  lids: 0.36,
  brows: -0.25,
  mouth: -0.35,
});
/** the same, a breath in: the chest up a touch */
export const LAZY_IN: Pose = { ...LAZY, lean: -24.5, py: LAZY.py + 1.5 };

/** Sitting up, alert: the moment the ball shows (anchor: the chair). */
const NOTICE: Pose = { ...LAZY, lean: -15, nod: 2, lids: 0, brows: 0.9, mouth: 0.25, hF: [-40, -40], eF: [-0.6, 0.6] };
/** Hands down, feet drawn in, weight forward over them, the near hand taking the racket. */
const GATHER: Pose = pose({
  px: 34,
  py: CHAIR.seat + 14,
  lean: 30,
  twist: 0.45,
  nod: -6,
  fF: [84, BODY.ankle, 0],
  fB: [58, BODY.ankle, 0],
  hF: [62, -66],
  hB: [36, -70],
  eF: [-0.2, -1],
  eB: [-0.2, -1],
  rk: 95,
  lap: 0.6,
  lids: 0,
  brows: 0.6,
  mouth: 0,
});
/** Halfway up, pushing off the seat */
const PUSH: Pose = pose({
  px: 58,
  py: CHAIR.seat + 52,
  lean: 34,
  twist: 0.45,
  nod: -10,
  fF: [84, BODY.ankle, 0],
  fB: [58, BODY.ankle, 0],
  hF: [64, -84],
  hB: [30, -96],
  rk: 110,
  lap: 0,
  lids: 0,
  brows: 0.4,
});

// ---------------------------------------------------------------- standing (anchor: under his pelvis)
/** Ready: knees soft, the racket held out in front in both hands. */
export const READY: Pose = pose({
  px: 0,
  py: HIP - 16,
  lean: 13,
  twist: 0.55,
  fF: [32, BODY.ankle, 0],
  fB: [-30, BODY.ankle, 0],
  hF: [40, -84],
  hB: [52, -78],
  eF: [-0.3, -1],
  eB: [-0.1, -1],
  rk: 128,
  two: 1,
  lids: 0.05,
  brows: 0.35,
});
/** Standing easy: the racket at his side. */
export const EASY: Pose = pose({ lids: 0.2, brows: 0, mouth: -0.4 });

/** The rise from LAZY (anchor the chair) to READY (anchor the chair + RISE_DX): 0.62 s. */
export const RISE_T = 0.62;
export const RISE_DX = 92;
export function rise(t: number): Pose {
  // keys in the chair's frame; READY moved onto the chair's frame by RISE_DX
  const ready = { ...READY, px: READY.px + RISE_DX, fF: [READY.fF[0] + RISE_DX, READY.fF[1], 0] as [number, number, number], fB: [READY.fB[0] + RISE_DX, READY.fB[1], 0] as [number, number, number] };
  const keys: [number, Pose, (x: number) => number][] = [
    [0, LAZY, smooth],
    [0.12, NOTICE, easeOut],
    [0.3, GATHER, smooth],
    [0.44, PUSH, easeIn],
    [RISE_T, ready, easeOut3],
  ];
  return keyed(keys, t);
}
/** Sitting down, READY-ish easy stance (anchor chair + RISE_DX) back to LAZY: 0.9 s. */
export const SIT_T = 0.95;
export function sit(t: number): Pose {
  const easy = { ...EASY, px: RISE_DX - 10, fF: [RISE_DX - 10 + EASY.fF[0], BODY.ankle, 0] as [number, number, number], fB: [RISE_DX - 10 + EASY.fB[0], BODY.ankle, 0] as [number, number, number] };
  const lower: Pose = { ...PUSH, lids: 0.15, brows: 0, rk: 80, lap: 0, mouth: -0.3 };
  const down: Pose = { ...GATHER, lean: 12, lids: 0.3, brows: -0.1, lap: 1, mouth: -0.3 };
  const back: Pose = { ...LAZY, hF: [-36, -50], eF: [-0.6, 0.6], lids: 0.3, mouth: -0.5, fF: [176, BODY.ankle, 30], fB: [170, BODY.ankle, 30] };
  return keyed(
    [
      [0, easy, smooth],
      [0.22, lower, smooth],
      [0.42, down, easeOut],
      [0.68, back, smooth],
      [SIT_T, LAZY, smooth],
    ],
    t,
  );
}

function keyed(keys: [number, Pose, (x: number) => number][], t: number): Pose {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, a] = keys[i - 1];
      const [t1, b, e] = keys[i];
      return lerpPose(a, b, e((t - t0) / (t1 - t0)));
    }
  }
  return keys[keys.length - 1][1];
}

// ---------------------------------------------------------------- the walk (a quick jog), by distance
/** stride: the distance one step carries the pelvis */
export const STRIDE = 104;
/** The jog at a distance travelled d (units, signed: negative is a back-pedal) with its weight w (0 standing .. 1 full
 *  stride; a start and a stop ramp it). The pose is in a frame whose anchor travels with the pelvis. */
export function jog(d: number, w: number, holding: 'side' | 'ready'): Pose {
  const c = (((d / (2 * STRIDE)) % 1) + 1) % 1; // the cycle, 0..1 (two steps)
  const foot = (o: number): [number, number, number] => {
    const u = (c + o) % 1;
    const L = STRIDE * w;
    if (u < 0.5) {
      // stance: planted, sliding back under him
      const k = u / 0.5;
      return [L / 2 - k * L, BODY.ankle, 0];
    }
    const k = (u - 0.5) / 0.5;
    const e = smooth(k);
    const lift = Math.sin(Math.PI * k) * 26 * w;
    // toes down as it leaves, up as it reaches
    const ang = lerp(-18, 14, e) * w * Math.sin(Math.PI * Math.min(1, k * 1.2));
    return [-L / 2 + e * L, BODY.ankle + lift, ang];
  };
  const fF = foot(0);
  const fB = foot(0.5);
  const bob = (Math.cos(4 * Math.PI * c) * 0.5 + 0.5) * 7 * w;
  const sw = Math.sin(2 * Math.PI * c) * w; // the arms' swing, opposite the near leg
  const ready = holding === 'ready';
  return pose({
    px: 0,
    py: HIP - 10 - bob,
    lean: 9 * w + 3,
    twist: ready ? 0.5 : 0.3,
    fF,
    fB,
    hF: ready ? [40 + sw * 6, -86] : [16 - sw * 26, -122 + Math.abs(sw) * 8],
    hB: ready ? [50 + sw * 6, -80] : [-8 + sw * 34, -122 + Math.abs(sw) * 10],
    rk: ready ? 125 : 58 - sw * 10,
    two: ready ? 1 : 0,
    lids: 0.05,
    brows: 0.3,
  });
}

// ---------------------------------------------------------------- the forehand, on the contact's clock
/** where the strings meet the ball at contact, from his anchor (forward, up): the racket head's middle at contact */
export function contactAt(low = 0): P {
  return racketCentre(solve(forehand(0, low)));
}
/** how long before contact the swing begins (its take-back) */
export const SWING_LEAD = 0.5;
export const SWING_TAIL = 0.9;

/** The forehand at time u from contact (negative before). Keys after the ready position: the take-back (racket up and
 *  back, the far hand pointing at the ball), the drop (the racket's head falls below his hand), contact (arm out in
 *  front, strings square), the brush up and over, and the finish over the far shoulder. Hands move on arcs round the
 *  shoulder, so the racket's path is a swing and not a slide. */
export function forehand(u: number, low = 0): Pose {
  // low: 0..1, the ball lower than usual; he bends his knees for it
  const dip = low * 40;
  const k: [number, Pose, (x: number) => number][] = [
    [-SWING_LEAD, { ...READY }, smooth],
    [
      -0.24,
      pose({
        px: -12,
        py: HIP - 20 - dip * 0.5,
        lean: 8,
        twist: 0.05,
        fF: [52, BODY.ankle, 0],
        fB: [-44, BODY.ankle, 0],
        hF: [-74, -26],
        hB: [70, -36],
        eF: [-0.6, -0.8],
        eB: [0, -1],
        rk: 200,
        lids: 0.1,
        brows: -0.3,
        mouth: 0,
      }),
      smooth,
    ],
    [
      -0.09,
      pose({
        px: -6,
        py: HIP - 26 - dip,
        lean: 10,
        twist: 0.15,
        fF: [52, BODY.ankle, 0],
        fB: [-44, BODY.ankle, 0],
        hF: [-56, -82],
        hB: [56, -54],
        eF: [-0.3, -1],
        eB: [0, -1],
        rk: 315,
        lids: 0.1,
        brows: -0.4,
      }),
      easeIn,
    ],
    [
      0,
      pose({
        px: 10,
        py: HIP - 22 - dip,
        lean: 14,
        twist: 0.75,
        fF: [52, BODY.ankle, 0],
        fB: [-44, BODY.ankle, 0],
        hF: [64, -96 - dip * 0.2],
        hB: [26, -60],
        eF: [-0.2, -1],
        eB: [0, -1],
        rk: 452,
        lids: 0,
        brows: -0.5,
        mouth: 0.55,
        heelB: 12,
      }),
      easeIn3,
    ],
    [
      0.1,
      pose({
        px: 14,
        py: HIP - 16,
        lean: 10,
        twist: 0.95,
        fF: [52, BODY.ankle, 0],
        fB: [-36, BODY.ankle + 3, 0],
        hF: [62, 6],
        hB: [8, -44],
        eF: [0.2, -1],
        eB: [0, -1],
        rk: 520,
        lids: 0,
        brows: -0.2,
        mouth: 0.4,
        heelB: 30,
      }),
      easeOut,
    ],
    [
      0.3,
      pose({
        px: 16,
        py: HIP - 12,
        lean: 6,
        twist: 1,
        fF: [52, BODY.ankle, 0],
        fB: [-26, BODY.ankle + 8, 0],
        hF: [6, -2],
        hB: [6, -30],
        eF: [1, 0.6],
        eB: [0, -1],
        rk: 680,
        rBack: 1,
        lids: 0,
        brows: 0.1,
        mouth: 0.1,
        heelB: 46,
      }),
      easeOut3,
    ],
    [
      SWING_TAIL,
      pose({
        px: 14,
        py: HIP - 8,
        lean: 2,
        twist: 0.9,
        fF: [52, BODY.ankle, 0],
        fB: [-22, BODY.ankle + 6, 0],
        hF: [6, -6],
        hB: [8, -40],
        eF: [1, 0.6],
        eB: [0, -1],
        rk: 684,
        rBack: 1,
        lids: 0.1,
        brows: 0.2,
        mouth: -0.6,
        heelB: 40,
      }),
      smooth,
    ],
  ];
  return arcKeyed(k, u);
}

/** keyed, with the near hand moving on an arc round the shoulder (angle and reach interpolated, not x and y) */
function arcKeyed(keys: [number, Pose, (x: number) => number][], t: number): Pose {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, a] = keys[i - 1];
      const [t1, b, e] = keys[i];
      const k = e((t - t0) / (t1 - t0));
      const o = lerpPose(a, b, k);
      o.hF = arcLerp(a.hF, b.hF, k);
      o.rBack = k < 0.5 ? a.rBack : b.rBack;
      return o;
    }
  }
  return keys[keys.length - 1][1];
}
function arcLerp(a: P, b: P, k: number): P {
  const aa = Math.atan2(a[1], a[0]);
  let ab = Math.atan2(b[1], b[0]);
  // the forehand turns the hand forward and up (counter-clockwise in his y-up frame): take that way round
  while (ab < aa - Math.PI) ab += Math.PI * 2;
  while (ab > aa + Math.PI) ab -= Math.PI * 2;
  const ra = Math.hypot(a[0], a[1]);
  const rb = Math.hypot(b[0], b[1]);
  const ang = lerp(aa, ab, k);
  const r = lerp(ra, rb, k);
  return [Math.cos(ang) * r, Math.sin(ang) * r];
}

/** A small split step: a hop onto the balls of his feet as the ball is let go. */
export function splitHop(u: number): number {
  // u 0..0.28 s: up 9 units and down
  const k = clamp01(u / 0.28);
  return Math.sin(Math.PI * k) * 9;
}

/** A shrug, hands out: the ball went away (anchor under him). 0.7 s */
export function shrug(u: number): Pose {
  const s = pose({ hF: [34, -92], hB: [30, -96], eF: [-1, -0.3], eB: [-1, -0.3], rk: 40, lids: 0.15, brows: 0.8, mouth: -0.1, yaw: -0.3 });
  const k = smooth(u / 0.25) * (1 - smooth((u - 0.5) / 0.25));
  return lerpPose(EASY, s, k);
}

export { lerpPose };
export const easing = { smooth, easeIn, easeOut, easeIn3, easeOut3, clamp };
