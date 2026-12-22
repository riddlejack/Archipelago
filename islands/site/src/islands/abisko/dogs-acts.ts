// The resting team's acts: what a team of huskies does on the ice while the musher waits, from his
// photographs of 24 March 2025 (the dog on its back in the snow, abisko-20250324-004; the howler, -011) and
// from what sled dogs do between runs. Each act is one dog's, a few key poses on its own clock with the small
// motions between (the wriggle, the shake, the wag, the howl's swell). Between acts a dog is still: only its
// chest moves with its breath (dogs-husky.ts), too slowly to read as a tremble.
//
// A dog rests standing, lying or sitting; an act may leave it in another of these. Everything is a function of
// the act's own seconds, so a held clock shows the same frame.
import { blankPose, copyPose, lerpPose, type Pose, type Poser } from './dogs-pose';
import { standPose } from './dogs-gait';

export type Rest = 'stand' | 'lie' | 'sit';
export type ActKind = 'lie' | 'roll' | 'howl' | 'shake' | 'wag' | 'stretch';

const TAU = Math.PI * 2;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
/** 0 before a, 1 after b, eased */
const step = (t: number, a: number, b: number) => ease((t - a) / (b - a));

export interface Acts {
  /** the resting poses */
  rest: Record<Rest, Pose>;
  /** how long each act lasts and where it leaves the dog */
  length(kind: ActKind): number;
  ends(kind: ActKind, from: Rest): Rest;
  /** may this act start from this rest */
  can(kind: ActKind, from: Rest): boolean;
  /** the pose `t` seconds into the act, from the rest it began in */
  pose(kind: ActKind, from: Rest, t: number, out: Pose): Pose;
}

export function createActs(poser: Poser): Acts {
  const R = (n: string) => poser.rest(n);
  const back = R('Back');
  const hipJ = R('BackLeg.L'), shoJ = R('FrontUpperLeg.L');
  const legs = poser.legs;

  const stand = standPose(poser);

  // ---- lying in harness, at ease: the chest on the snow, the fore legs out in front, the hips rolled onto one
  // side with both hind legs folded beside the belly (the stifle forward, the hock on the snow behind it, the
  // long bone flat on the snow and the paw forward), the tail laid round toward them ----
  const lie = copyPose(stand, blankPose());
  {
    lie.hip[1] = back.y - 0.315;
    lie.hip[0] = back.x + 0.03;
    lie.pitch[0] = 0.02; lie.pitch[1] = 0.03; lie.pitch[3] = 0.06;
    // the hips rolled onto the right side, the chest still upright on its breastbone
    lie.twist[0] = 0.42; lie.twist[1] = -0.16; lie.twist[2] = -0.12; lie.twist[3] = -0.06;
    lie.bend[0] = 0.1; lie.bend[1] = 0.05;
    lie.neck[0] = 0.3; lie.neck[3] = 0.08; lie.head[0] = -0.18; lie.ears = 0.15;
    for (let k = 0; k < 8; k++) { lie.tail[k * 2] = k === 0 ? -0.15 : 0.02; lie.tail[k * 2 + 1] = k < 6 ? -0.2 : -0.12; }
    for (let i = 0; i < 4; i++) {
      const L = lie.legs[i];
      if (i < 2) {
        // both hind paws to the left of the belly's line (the side the hips rolled away from)
        L.x = hipJ.x + (i ? 0.07 : 0.03); L.y = 0.025; L.z = i ? 0.02 : -0.13; L.da = 1.52; L.toe = 1.6; L.splay = i ? -0.15 : 0.55;
      } else {
        // the forearms along the snow, the paws ahead
        L.x = shoJ.x + 0.21; L.y = 0.03; L.z = (i === 3 ? 1 : -1) * 0.07; L.da = 1.5; L.toe = 1.62;
      }
    }
  }

  // ---- sitting: the pelvis down and tipped up, fore legs straight, hind legs folded under ----
  const sit = copyPose(stand, blankPose());
  {
    sit.hip[0] = back.x - 0.02; sit.hip[1] = 0.2;
    sit.pitch[0] = 0.72; sit.pitch[1] = -0.05; sit.pitch[2] = -0.04; sit.pitch[3] = -0.08;
    sit.neck[0] = -0.38; sit.neck[3] = -0.05; sit.head[0] = -0.1;
    for (let k = 0; k < 8; k++) { sit.tail[k * 2] = k === 0 ? -1.1 : 0.05; sit.tail[k * 2 + 1] = k ? 0.12 : 0; }
    for (let i = 0; i < 4; i++) {
      const L = sit.legs[i];
      if (i < 2) { L.x = back.x + 0.13; L.y = 0.03; L.z = (i ? 1 : -1) * 0.085; L.da = 1.45; L.toe = 1.62; L.splay = 0.08; }
      else { L.x = shoJ.x - 0.03; L.y = R('IKFrontLeg.L').y; L.da = legs[i].r3 - 0.05; L.toe = legs[i].r4; }
    }
  }

  // ---- on its back in the snow (his frame): legs folded in the air, head upside down ----
  const onBack = copyPose(lie, blankPose());
  {
    onBack.hip[1] = 0.07; onBack.hip[0] = back.x + 0.05;
    onBack.roll = Math.PI;
    onBack.twist[0] = 0; onBack.twist[1] = 0;
    onBack.pitch[0] = -0.05; onBack.pitch[3] = 0.08;
    // the neck turns the head part way back over, so it looks at the world sideways and upside down
    onBack.neck[0] = 0.15; onBack.neck[2] = -0.5; onBack.neck[5] = -0.4; onBack.head[0] = 0.1; onBack.head[2] = -0.3;
    onBack.jaw = 0.12; onBack.tongue = 0.35; onBack.ears = 0.7;
    for (let k = 0; k < 8; k++) { onBack.tail[k * 2] = -0.05; onBack.tail[k * 2 + 1] = 0.12; }
    for (let i = 0; i < 4; i++) {
      const L = onBack.legs[i];
      L.body = 1;
      if (i < 2) { L.x = 0.1; L.y = -0.2; L.z = 0; L.da = 0.9; L.toe = 1.3; L.splay = 0.25; }
      else { L.x = 0.08; L.y = -0.17; L.z = 0; L.da = -1.3; L.toe = -1.6; L.splay = 0.15; }
    }
  }
  // halfway over: on its side
  const onSide = lerpPose(lie, onBack, 0.5, blankPose());
  onSide.hip[1] = 0.12;

  // ---- the play bow: fore legs out on the snow, chest low, the rear up ----
  const bow = copyPose(stand, blankPose());
  {
    bow.hip[0] = back.x + 0.04; bow.hip[1] = back.y + 0.01;
    bow.pitch[0] = -0.42; bow.pitch[1] = 0.05; bow.pitch[2] = 0.04; bow.pitch[3] = 0.02;
    bow.neck[0] = 0.55; bow.neck[3] = 0.1; bow.head[0] = -0.05; bow.ears = 0.4;
    for (let k = 0; k < 8; k++) bow.tail[k * 2] = k === 0 ? -1.0 : -0.15;
    bow.legs[2].x = shoJ.x + 0.3; bow.legs[3].x = shoJ.x + 0.3;
    for (const i of [2, 3]) { bow.legs[i].y = 0.028; bow.legs[i].da = 1.45; bow.legs[i].toe = 1.6; }
  }
  // the hind stretch after it: the body forward over the fore paws, the hind legs out behind
  const reach = copyPose(stand, blankPose());
  {
    reach.hip[0] = back.x + 0.09; reach.hip[1] = back.y - 0.06;
    reach.pitch[0] = 0.08; reach.pitch[3] = -0.06;
    reach.neck[0] = 0.25; reach.head[0] = 0.05;
    for (const i of [0, 1]) { reach.legs[i].x = hipJ.x - 0.2; reach.legs[i].da = -0.25; reach.legs[i].toe = 0.4; }
    for (const i of [2, 3]) reach.legs[i].x = shoJ.x + 0.06;
  }

  const rest: Record<Rest, Pose> = { stand, lie, sit };
  const LENGTH: Record<ActKind, number> = { lie: 2.6, roll: 6.5, howl: 6, shake: 1.6, wag: 2.8, stretch: 4.2 };
  const tmp = blankPose(), tmp2 = blankPose();

  /** a sequence of key poses: [seconds, pose] eased one into the next */
  const keys = (t: number, k: [number, Pose][], out: Pose) => {
    if (t <= k[0][0]) return copyPose(k[0][1], out);
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i][0]) return lerpPose(k[i - 1][1], k[i][1], ease((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])), out);
    }
    return copyPose(k[k.length - 1][1], out);
  };

  // the moment a lying dog's fore end is down and its rear still up (lying down), and back (getting up)
  const halfDown = lerpPose(stand, lie, 0.5, blankPose());
  {
    // fore end first: the chest lowers before the hips
    halfDown.hip[1] = back.y - 0.06;
    halfDown.pitch[0] = -0.25;
    for (const i of [2, 3]) { halfDown.legs[i].x = shoJ.x + 0.2; halfDown.legs[i].y = 0.03; halfDown.legs[i].da = 1.3; halfDown.legs[i].toe = 1.55; }
  }

  const acts: Acts = {
    rest,
    length: (k) => LENGTH[k],
    ends(k, from) {
      if (k === 'lie' || k === 'roll') return 'lie';
      if (k === 'howl') return 'sit';
      if (k === 'stretch') return 'stand';
      return from;
    },
    can(k, from) {
      if (k === 'lie') return from === 'stand';
      if (k === 'roll') return from === 'lie';
      if (k === 'howl') return from !== 'lie';
      if (k === 'shake') return from === 'stand';
      if (k === 'stretch') return from !== 'stand';
      return true;
    },
    pose(k, from, t, out) {
      const base = rest[from];
      switch (k) {
        case 'lie': {
          // fore end down, then the hips; a settling sigh of the head
          keys(t, [[0, stand], [0.9, halfDown], [1.9, lie]], out);
          out.head[0] += 0.08 * Math.sin(Math.PI * clamp01((t - 1.8) / 0.8));
          return out;
        }
        case 'roll': {
          // over onto its side and its back, a wriggle with its legs paddling, and back down
          keys(t, [[0, lie], [0.7, onSide], [1.3, onBack], [5.0, onBack], [5.6, onSide], [6.4, lie]], out);
          const w = step(t, 1.3, 1.7) * (1 - step(t, 4.4, 5.0));
          const s = Math.sin(TAU * 1.6 * (t - 1.3));
          for (let k2 = 0; k2 < 4; k2++) out.bend[k2] += 0.13 * w * s * (k2 % 2 ? -1 : 1);
          out.roll += 0.18 * w * Math.sin(TAU * 0.8 * (t - 1.3));
          out.neck[2] += 0.15 * w * s;
          for (let i = 0; i < 4; i++) {
            const pad = Math.sin(TAU * 1.6 * (t - 1.3) + i * 1.7) * w;
            out.legs[i].x += 0.03 * pad; out.legs[i].y += 0.025 * pad;
          }
          return out;
        }
        case 'howl': {
          // down into a sit (if standing), head up to the sky, the howl's swell, head down again
          const sitAt = from === 'stand' ? 1.0 : 0;
          if (from === 'stand') keys(t, [[0, stand], [sitAt, sit]], tmp); else copyPose(sit, tmp);
          const up = step(t, sitAt + 0.3, sitAt + 1.0) * (1 - step(t, 5.2, 5.9));
          copyPose(tmp, out);
          out.neck[0] += 0.75 * up; out.neck[3] += 0.25 * up; out.head[0] += 0.55 * up;
          out.ears += 0.55 * up;
          // the howl: the mouth an O that swells and falls, twice
          const sw = up * (0.55 + 0.45 * Math.sin(Math.PI * clamp01((t - sitAt - 1.0) / 1.8)) + 0.35 * Math.sin(Math.PI * clamp01((t - sitAt - 2.9) / 1.6)));
          out.jaw += 0.2 * sw;
          out.pitch[3] += 0.06 * up;
          return out;
        }
        case 'shake': {
          // the shake runs from the head down to the tail: a fast twist, side to side, ears flapping
          copyPose(base, out);
          const env = step(t, 0, 0.15) * (1 - step(t, 1.05, 1.45));
          const f = 4.6;
          for (let k2 = 0; k2 < 4; k2++) out.twist[k2] += 0.3 * env * Math.sin(TAU * f * t - (3 - k2) * 0.5) * (k2 === 0 ? 0.5 : 0.6);
          for (let k2 = 0; k2 < 3; k2++) out.neck[k2 * 3 + 2] += 0.35 * env * Math.sin(TAU * f * t + 0.6);
          out.head[2] += 0.25 * env * Math.sin(TAU * f * t + 0.9);
          out.ears += 0.4 * env * (0.5 + 0.5 * Math.sin(TAU * f * t + 1.4));
          for (let k2 = 0; k2 < 8; k2++) out.tail[k2 * 2 + 1] += 0.25 * env * Math.sin(TAU * f * t - 2.2 - 0.3 * k2);
          // braced: a little lower, legs a shade apart
          out.hip[1] -= 0.02 * env;
          return out;
        }
        case 'wag': {
          copyPose(base, out);
          const env = step(t, 0, 0.3) * (1 - step(t, 2.3, 2.8));
          const f = 3.2;
          for (let k2 = 0; k2 < 8; k2++) out.tail[k2 * 2 + 1] += (k2 < 3 ? 0.32 : 0.12) * env * Math.sin(TAU * f * t - 0.35 * k2);
          // the tail lifts as it wags, and the hips go with it
          out.tail[0] -= 0.3 * env;
          out.bend[0] += 0.05 * env * Math.sin(TAU * f * t + Math.PI);
          // and the head turns to whoever it is wagging at
          out.neck[1] += 0.3 * env; out.head[1] += 0.15 * env;
          return out;
        }
        case 'stretch': {
          // from lying or sitting: up into the bow, a yawn, the hind stretch, and standing
          keys(t, [[0, base], [0.8, bow], [2.0, bow], [2.8, reach], [3.6, stand]], out);
          const yawn = Math.sin(Math.PI * clamp01((t - 0.9) / 1.0));
          out.jaw += 0.55 * yawn * yawn; out.tongue += 0.4 * yawn; out.ears += 0.4 * yawn; out.head[0] += 0.12 * yawn;
          return out;
        }
      }
      void tmp2;
      return out;
    },
  };
  return acts;
}
