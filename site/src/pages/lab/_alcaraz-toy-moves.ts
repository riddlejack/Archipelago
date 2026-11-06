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
  front: 0,
};
const pose = (o: Partial<Pose>): Pose => ({ ...base, ...o });
const R = Math.PI / 180;
const frac = (x: number) => ((x % 1) + 1) % 1;

/** The same picture facing the other way (r4): every quantity along the way he faces negated, so drawn at the other
 *  facing it is the same drawing. A turn swaps the facing at its middle, where the pose is square to the viewer. */
export function mirror(p: Pose): Pose {
  return {
    ...p,
    px: -p.px,
    lean: -p.lean,
    nod: -p.nod,
    yaw: -p.yaw,
    front: -p.front,
    fF: [-p.fF[0], p.fF[1], p.fF[2]],
    fB: [-p.fB[0], p.fB[1], p.fB[2]],
    hF: [-p.hF[0], p.hF[1]],
    hB: [-p.hB[0], p.hB[1]],
    eF: [-p.eF[0], p.eF[1]],
    eB: [-p.eB[0], p.eB[1]],
    rk: -p.rk,
  };
}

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

/** The rise from LAZY (anchor the chair) to the run's first stride (anchor the chair + RISE_DX): 0.62 s. (r4: it
 *  springs out of the chair into the run, the far foot already coming through, instead of stopping in READY.) */
export const RISE_T = 0.62;
export const RISE_DX = 92;
/** where the run's cycle starts as he leaves the chair: the near foot under him, the far one coming through */
export const RUN_PHI0 = 0.2;
const shiftX = (p: Pose, dx: number): Pose => ({ ...p, px: p.px + dx, fF: [p.fF[0] + dx, p.fF[1], p.fF[2]], fB: [p.fB[0] + dx, p.fB[1], p.fB[2]] });
export function rise(t: number): Pose {
  // keys in the chair's frame; the run's first stride moved onto the chair's frame by RISE_DX
  const go = shiftX(runAt(RUN_PHI0, 0), RISE_DX);
  const keys: [number, Pose, (x: number) => number][] = [
    [0, LAZY, smooth],
    [0.12, NOTICE, easeOut],
    [0.3, GATHER, smooth],
    [0.44, PUSH, easeIn],
    [RISE_T, go, easeOut],
  ];
  return keyed(keys, t);
}
/** Standing in front of the chair, his back to it, about to let himself drop (anchor: chair + SIT_DX): where the
 *  turn at the chair ends and the sit starts. */
export const SIT_DX = RISE_DX - 10;
export const SIT_START: Pose = pose({ px: 0, py: HIP - 12, lean: 4, twist: 0.4, nod: 4, fF: [14, BODY.ankle, 0], fB: [-12, BODY.ankle, 0], hF: [6, -125], hB: [-4, -126], eF: [-0.4, -1], rk: 14, lids: 0.3, brows: 0, mouth: -0.3 });
/** The slump (r4): from SIT_START (anchor chair + SIT_DX) he drops onto the seat, flops back past the slump with his
 *  legs sliding out and the near arm swinging up over the chair's back, comes up a touch and settles into LAZY. 0.95 s. */
export const SIT_T = 0.95;
export function sit(t: number): Pose {
  const start = shiftX(SIT_START, SIT_DX);
  const drop = pose({ px: 60, py: CHAIR.seat + 46, lean: 22, twist: 0.4, nod: -4, fF: [104, BODY.ankle, 0], fB: [80, BODY.ankle, 0], hF: [42, -88], hB: [30, -96], eF: [-0.3, -1], eB: [-0.3, -1], rk: 64, lap: 0.35, lids: 0.22, brows: 0.25, mouth: 0 });
  const land = pose({ px: 32, py: CHAIR.seat + 16, lean: 4, twist: 0.38, nod: 8, fF: [124, BODY.ankle, 0], fB: [104, BODY.ankle, 0], hF: [26, -62], hB: [52, -84], eF: [-0.4, -1], eB: [-0.2, -1], rk: 80, lap: 0.85, lids: 0.3, brows: 0, mouth: -0.2 });
  const flop: Pose = { ...LAZY, lean: -31, nod: 20, py: LAZY.py - 2, fF: [172, 22, 32], fB: [164, BODY.ankle + 1, 30], hF: [-46, -4], eF: [-0.6, 0.8], lids: 0.45, mouth: -0.45 };
  const settle: Pose = { ...LAZY, lean: -23.5, nod: 12, py: LAZY.py + 1.5, lids: 0.34 };
  return keyed(
    [
      [0, start, smooth],
      [0.13, drop, smooth],
      [0.28, land, easeOut],
      [0.54, flop, smooth],
      [0.76, settle, smooth],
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

// ---------------------------------------------------------------- the run (r4), by distance
// A lazy athlete's run: long easy strides with a float between them (each foot down a little over a third of the
// cycle), the pelvis dropping as a foot takes his weight and rising off it, the heel kicking up behind and the knee
// driving through; a forward lean; the shoulders rolling against the hips; the free arm swinging bent at the elbow
// opposite its leg; the racket carried loose in the near hand, head up, its swing lagging the arm's.
// The cycle is two steps, driven by the distance he covers (so a planted foot stays put on the floor): phase 0 is the
// near foot coming down.

/** pelvis travel per step at a full run, and the run's top speed (units, units/s): about 3 steps a second */
export const RUN_L = 168;
export const RUN_V = 580;
/** a foot's share of the cycle on the floor (the rest it swings; both off the floor for a moment after each step) */
const RUN_S = 0.36;
/** the run at speed fraction q (0 just starting .. 1 full): its step and its weight (how much of the bounce, kick
 *  and swing there is) */
export function runStride(q: number): { L: number; w: number } {
  const k = clamp01(q);
  return { L: lerp(84, RUN_L, k), w: lerp(0.55, 1, k) };
}
/** the hand on a bent arm swinging from the shoulder: the upper arm `a` degrees forward of straight down, the forearm
 *  bent `bend` degrees on from it */
function swingArm(a: number, bend: number): P {
  const e: P = [Math.sin(a * R) * BODY.upper, -Math.cos(a * R) * BODY.upper];
  const b = (a + bend) * R;
  return [e[0] + Math.sin(b) * BODY.fore, e[1] - Math.cos(b) * BODY.fore];
}
/** The run at cycle phase phi with step L and weight w. In a frame whose anchor travels with the pelvis. */
export function run(phi: number, L: number, w: number): Pose {
  const c = frac(phi);
  const st = RUN_S * 2 * L; // the pelvis' travel while one foot is down
  const lf = 0.42 * st; // the foot comes down this far ahead of the pelvis
  const lb = st - lf; // and leaves this far behind
  const peelH = Math.sin(30 * R) * 30 * w; // the ankle's rise as the heel peels up onto the ball of the foot
  const foot = (o: number): [number, number, number] => {
    const u = frac(c + o);
    if (u < RUN_S) {
      const k = u / RUN_S;
      const peel = smooth((k - 0.55) / 0.45);
      const ang = 10 * w * (1 - smooth(k / 0.22)) - 30 * w * peel;
      return [lf - k * st - peel * 4 * w, BODY.ankle + peel * peelH, ang];
    }
    const k = (u - RUN_S) / (1 - RUN_S);
    const x = lerp(-lb - 4 * w, lf, smooth(Math.pow(k, 0.85)));
    // the heel kicks up behind early in the swing, then the shin reaches forward and comes down
    const kick = Math.pow(Math.sin(Math.PI * Math.pow(k, 0.72)), 1.3) * 54 * w;
    const y = BODY.ankle + kick + peelH * (1 - smooth(k / 0.35));
    const ang = lerp(-30, 10, smooth(k * 1.15)) * w;
    return [x, y, ang];
  };
  // the pelvis: lowest as each foot takes his weight (mid-stance), highest in the float, when he is off the floor
  const dip = 0.5 + 0.5 * Math.cos(4 * Math.PI * (c - RUN_S / 2));
  const fl = (c % 0.5) - RUN_S;
  const air = fl > 0 ? Math.sin((Math.PI * fl) / (0.5 - RUN_S)) * 9 * w : 0;
  const sw = -Math.cos(2 * Math.PI * c); // the near arm: back as the near foot lands (-1), forward at mid-cycle (+1)
  const roll = Math.sin(2 * Math.PI * c);
  const lean = 12 + 10 * w + 2 * w * Math.cos(4 * Math.PI * (c - 0.3));
  const fF = foot(0);
  const fB = foot(0.5);
  return pose({
    px: 0,
    py: HIP - 8 - 11 * w * dip + air,
    lean,
    twist: 0.4 + 0.14 * w * roll,
    // the head stays level, riding the bounce a beat late
    nod: -lean * 0.45 - 2 * w * Math.cos(4 * Math.PI * (c - 0.32)),
    fF: [fF[0], fF[1] + air, fF[2]],
    fB: [fB[0], fB[1] + air, fB[2]],
    // near arm: carries the racket, swinging less; far arm: loose, swinging well through
    hF: swingArm(-4 + 26 * w * sw, 58 + 22 * (0.5 + 0.5 * sw)),
    hB: swingArm(-8 - 36 * w * sw, 96),
    eF: [-0.7, -0.6],
    eB: [-0.7, -0.6],
    rk: 128 + 18 * w * roll,
    two: 0,
    lids: 0.1,
    brows: 0.25,
    mouth: -0.15,
  });
}
/** The run at speed fraction q: the stride and weight that go with it. */
export function runAt(phi: number, q: number): Pose {
  const { L, w } = runStride(q);
  return run(phi, L, w);
}

// ---------------------------------------------------------------- the walk back (r4), by distance
// A saunter: a foot always down (both between steps), heel first, rolling through onto the toe; the pelvis highest
// as he passes over the planted foot; upright, a touch slouched; the racket hanging from the near hand and swinging a
// beat behind the arm like a pendulum. Phase 0: the near heel comes down.
export const WALK_L = 112;
export const WALK_V = 255;
const WALK_S = 0.62;
export function walk(phi: number, L: number, w: number): Pose {
  const c = frac(phi);
  const st = WALK_S * 2 * L;
  const lf = 0.5 * st;
  const lb = st - lf;
  const peelH = Math.sin(24 * R) * 30 * w;
  const foot = (o: number): [number, number, number] => {
    const u = frac(c + o);
    if (u < WALK_S) {
      const k = u / WALK_S;
      const peel = smooth((k - 0.66) / 0.34);
      const ang = 14 * w * (1 - smooth(k / 0.2)) - 24 * w * peel;
      return [lf - k * st - peel * 3 * w, BODY.ankle + peel * peelH, ang];
    }
    const k = (u - WALK_S) / (1 - WALK_S);
    const x = lerp(-lb - 3 * w, lf, smooth(k));
    const y = BODY.ankle + Math.sin(Math.PI * Math.pow(k, 0.8)) * 15 * w + peelH * (1 - smooth(k / 0.3));
    const ang = lerp(-24, 14, smooth(k)) * w;
    return [x, y, ang];
  };
  // over the planted foot the pelvis is highest (an inverted pendulum), lowest with both feet down
  const rise = 0.5 + 0.5 * Math.cos(4 * Math.PI * (c - WALK_S / 2 + 0.06));
  const sw = -Math.cos(2 * Math.PI * c);
  const roll = Math.sin(2 * Math.PI * c);
  return pose({
    px: 0,
    py: HIP - 9 + 4 * w * rise,
    lean: 1 + 1 * w * Math.cos(4 * Math.PI * c),
    twist: 0.36 + 0.06 * w * roll,
    nod: 7 + 1.5 * w * Math.cos(4 * Math.PI * (c - 0.1)),
    fF: foot(0),
    fB: foot(0.5),
    hF: swingArm(4 + 10 * w * sw, 16),
    hB: swingArm(-14 * w * sw, 22),
    eF: [-0.5, -1],
    eB: [-0.5, -1],
    // the racket hangs, swinging a beat behind the hand
    rk: 16 + 14 * w * Math.sin(2 * Math.PI * c - 1.9),
    lids: 0.32,
    brows: -0.1,
    mouth: -0.4,
  });
}
/** standing at a walk's end, the racket hanging */
export const CARRY: Pose = pose({ px: 0, py: HIP - 8, lean: 2, twist: 0.36, nod: 6, fF: [14, BODY.ankle, 0], fB: [-14, BODY.ankle, 0], hF: swingArm(4, 16), hB: swingArm(0, 22), eF: [-0.5, -1], eB: [-0.5, -1], rk: 16, lids: 0.3, brows: -0.1, mouth: -0.4 });

// ---------------------------------------------------------------- the turn (r4)
// He turns toward the viewer: the head goes first, then the shoulders, then the hips and feet, stepping round. At
// the middle (TURN_FLIP) he is square to the viewer (front 1: the shoulders and hips spread, the arms at his sides,
// the racket hanging straight down), the one pose that is its own mirror; there the facing flips and the second half
// runs in the new facing, from the mirror of the middle to where the turn goes.
export const TURN_T = 0.48;
export const TURN_FLIP = 0.24;
export const TURN_MID: Pose = pose({
  px: 0,
  py: HIP - 8,
  lean: 0,
  twist: 1,
  front: 1,
  nod: 2,
  yaw: -0.15,
  fF: [-10, BODY.ankle, 0],
  fB: [10, BODY.ankle, 0],
  hF: [-7, -127],
  hB: [7, -127],
  eF: [-0.3, -1],
  eB: [0.3, -1],
  rk: 0,
  lids: 0.28,
  brows: 0,
  mouth: -0.3,
});
/** The turn at time u (0..TURN_T) from pose a (the old facing) to pose b (the new): the pose, and whether the facing
 *  has flipped (from TURN_FLIP on, the pose is in the new facing). */
export function turn(u: number, a: Pose, b: Pose): { pose: Pose; flipped: boolean } {
  // the head leads: a quarter in, he is already looking round past the viewer
  const lead: Pose = { ...lerpPose(a, TURN_MID, 0.3), yaw: a.yaw - 0.5, front: 0.25 };
  if (u < TURN_FLIP) {
    const p = keyed(
      [
        [0, a, smooth],
        [0.1, lead, easeIn],
        [TURN_FLIP, TURN_MID, easeOut],
      ],
      u,
    );
    // the near foot steps round first
    p.fF = [p.fF[0], p.fF[1] + Math.sin(Math.PI * clamp01((u - 0.04) / 0.18)) * 10, p.fF[2]];
    return { pose: p, flipped: false };
  }
  const m = mirror(TURN_MID);
  const p = keyed(
    [
      [TURN_FLIP, m, smooth],
      [TURN_T, b, smooth],
    ],
    u,
  );
  // then the far foot
  p.fB = [p.fB[0], p.fB[1] + Math.sin(Math.PI * clamp01((u - TURN_FLIP) / 0.18)) * 10, p.fB[2]];
  return { pose: p, flipped: true };
}

/** (r3) the quick jog by distance, kept for the model sheet's old address: now the run */
export const STRIDE = RUN_L;
export function jog(d: number, w: number, _holding: 'side' | 'ready'): Pose {
  return run(d / (2 * RUN_L), RUN_L, w);
}

// ---------------------------------------------------------------- the forehand, on the contact's clock
/** where the strings meet the ball at contact, from his anchor (forward, up): the racket head's middle at contact */
export function contactAt(low = 0): P {
  return racketCentre(solve(forehand(0, low)));
}
/** (r4) how long before contact his front foot plants: the run ends there and the stroke's own keys begin, his
 *  racket already going back (the approach turns his shoulders and takes it back while he runs in) */
export const PLANT_T = 0.3;
/** how long before contact the swing begins (its take-back); r4: the plant */
export const SWING_LEAD = PLANT_T;
export const SWING_TAIL = 0.9;
/** The plant: the front foot down ahead, the back foot behind, weight back and low, shoulders turned side on, the
 *  racket on its way back and up, the far hand out toward the ball. */
export const PLANT: Pose = pose({
  px: -10,
  py: HIP - 22,
  lean: 10,
  twist: 0.2,
  nod: -2,
  fF: [52, BODY.ankle, 0],
  fB: [-44, BODY.ankle, 0],
  hF: [-58, -46],
  hB: [62, -50],
  eF: [-0.6, -0.8],
  eB: [0, -1],
  rk: 172,
  lids: 0.06,
  brows: -0.2,
  mouth: 0,
  heelB: 4,
});
/** the pose's lower body (pelvis and feet) from a, the rest from b */
export function legsFrom(a: Pose, b: Pose): Pose {
  return { ...b, px: a.px, py: a.py, fF: a.fF, fB: a.fB, heelB: a.heelB, front: a.front };
}

/** The forehand at time u from contact (negative before). Keys after the ready position: the take-back (racket up and
 *  back, the far hand pointing at the ball), the drop (the racket's head falls below his hand), contact (arm out in
 *  front, strings square), the brush up and over, and the finish over the far shoulder. Hands move on arcs round the
 *  shoulder, so the racket's path is a swing and not a slide. */
export function forehand(u: number, low = 0): Pose {
  // low: 0..1, the ball lower than usual; he bends his knees for it
  const dip = low * 40;
  const k: [number, Pose, (x: number) => number][] = [
    [-PLANT_T, { ...PLANT, py: PLANT.py - dip * 0.5 }, smooth],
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
