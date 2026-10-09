// The husky's gaits, as poses (dogs-pose.ts) by the moment of the stride: the working trot the team crosses at
// and comes home at (diagonal pairs, the back level), and the rotary gallop it crossed at before (?pace=gallop;
// the island's own, from dogs-rig.ts: left hind, right hind, then the fores the other way round, two moments in
// the air, the back flexing between a tucked pelvis and the chest). In stance a paw goes back exactly as fast as
// the dog goes forward, so nothing slides; the legs reach it by IK from the pelvis and from shoulder blades that
// swing.
//
// The stride is shorter than the low-poly team's (dogs-rig.ts ran 7 m/s at 2.5 strides a second): a leg of
// the wolf's proportions cannot sweep 0.56 m of ground in one stance. At 5.5 m/s and 3.1 strides a second a
// paw is down for 0.3 m, which the fore leg reaches with its blade.
//
// Jack, October 9, found them already too quick over the ice and wanted them slower. A tour team with two people on the sled keeps a trot on lake ice, not a gallop: the sled dog's
// travelling gait, the back still and the head low into the harness (his abisko-20250324-005). The fore leg is
// the limit: it stands nearly straight, so a fore paw is down for at most 0.4 m, and only with the chest let down
// into the harness and the stance under the shoulder rather than ahead of it (measured on the skeleton: past
// that the paw floats short of the ice at touch-down and lands sliding, as the trot of rounds one to three did by
// 5 cm). A long body would track up; this short one overreaches, so a hind leg turns out as it swings past.
import { blankPose, copyPose, type Pose, type Poser } from './dogs-pose';

const TAU = Math.PI * 2;
const fr = (x: number) => x - Math.floor(x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };

/** A smooth curve round the stride through (phase, value) keys (Catmull-Rom, periodic). */
export function keyed(keys: [number, number][]) {
  const k = keys.slice().sort((a, b) => a[0] - b[0]);
  const n = k.length;
  return (ph: number) => {
    const p = fr(ph);
    let i = n - 1;
    for (let j = 0; j < n; j++) if (k[j][0] <= p) i = j;
    const a = k[i], b = k[(i + 1) % n], z = k[(i - 1 + n) % n], c = k[(i + 2) % n];
    const ta = a[0] > p ? a[0] - 1 : a[0];
    let tb = b[0]; while (tb <= ta) tb += 1;
    let tz = z[0]; while (tz >= ta) tz -= 1;
    let tc = c[0]; while (tc <= tb) tc += 1;
    const u = (p - ta) / (tb - ta);
    const ma = ((b[1] - z[1]) / (tb - tz)) * (tb - ta);
    const mb = ((c[1] - a[1]) / (tc - ta)) * (tb - ta);
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a[1] + (u3 - 2 * u2 + u) * ma + (-2 * u3 + 3 * u2) * b[1] + (u3 - u2) * mb;
  };
}

export interface Gait {
  /** metres a second, strides a second, the share of a stride a paw is down */
  speed: number; freq: number; duty: number;
  /** the phase each paw touches down: hind left, hind right, fore left, fore right */
  touch: [number, number, number, number];
  /** how high a hind and a fore paw lift in the swing, metres */
  lift: [number, number];
  /** how much of the gallop's flexing back, bob and nod it has (0 a trot's level back) */
  flex: number;
  /** a fore paw's share of the stride down, where it is not a hind's (left out: duty) */
  foreDuty?: number;
  /** a trot's carriage (left out: the homecoming's): the body this much lower than standing, metres; the chest this
   *  much lower than the hips, radians at the pelvis; the rise and fall over a step, metres, with the phase of its
   *  lowest; how much of the gallop's tail wave it keeps */
  low?: number;
  lean?: number;
  bob?: [number, number];
  wave?: number;
  /** how far ahead of the shoulder joint a fore paw's stance is centred, metres (left out: 0.05); how far a hind leg
   *  turns out as it swings past its fore paw, radians (left out: none) */
  fore?: number;
  splay?: number;
  /** a paw leaves the ice and comes down to it again at the ice's own speed, so it neither scuffs back as it lifts
   *  nor skims as it lands (left out: the gallop's swing, which flicks back and reaches) */
  matched?: boolean;
  /** how hard a paw throws the snow it leaves, 1 at a gallop (dogs-wake.ts; left out: 1) */
  kick?: number;
}

export const GALLOP: Gait = { speed: 5.5, freq: 3.1, duty: 0.17, touch: [0, 0.07, 0.52, 0.44], lift: [0.09, 0.15], flex: 1 };
/** the trot the team came home at before (with ?pace=gallop) */
export const TROT: Gait = { speed: 2.4, freq: 2.9, duty: 0.42, touch: [0, 0.5, 0.5, 0], lift: [0.05, 0.07], flex: 0 };
/** The crossing: a working trot at 3.2 m/s (11.5 km/h), 2.8 strides a second, so a stride of 1.14 m; a hind paw
 *  down for 0.46 m and a fore for 0.4, with a moment in the air between the pairs. The pace is this number alone:
 *  a longer line takes longer. */
export const WORK: Gait = {
  speed: 3.2, freq: 2.8, duty: 0.4, foreDuty: 0.35, touch: [0, 0.5, 0.5, 0], lift: [0.06, 0.085], flex: 0,
  low: 0.03, lean: 0.05, bob: [0.008, 0.19], wave: 0.35, fore: -0.035, splay: 0.15, matched: true, kick: 0.55,
};
/** ... and the same trot easing home at 2.4 m/s, 2.5 strides a second */
export const HOMEWARD: Gait = { ...WORK, speed: 2.4, freq: 2.5, duty: 0.44, foreDuty: 0.4, lift: [0.055, 0.075], bob: [0.006, 0.21] };

// ---- the body over a gallop's stride (dogs-rig.ts, scaled to this dog) ----
const hipX = keyed([[0.0, 0.03], [0.12, 0.006], [0.27, -0.027], [0.44, -0.025], [0.62, -0.006], [0.8, 0.02], [0.93, 0.032]]);
const hipY = (ph: number) => -0.012 - 0.018 * Math.cos(TAU * (ph - 0.135)) + 0.004 * Math.cos(TAU * 2 * (ph - 0.9));
const shoY = (ph: number) => -0.01 - 0.02 * Math.cos(TAU * (ph - 0.59)) + 0.003 * Math.cos(TAU * 2 * (ph - 0.34));
/** the back's arch: roached when gathered, a shade hollow at full stretch (radians across the four bones) */
const arch = keyed([[0.0, 0.16], [0.14, 0.05], [0.3, -0.05], [0.44, -0.06], [0.6, 0.02], [0.78, 0.13], [0.9, 0.19]]);
// the hock: flexed hard only as the paw leaves (it trails, sole up), then opening through the swing so the leg
// folds under the belly with the long bone slanting back, not lying flat behind (which read as a knot)
const hockAng = (D: number) => keyed([[0, 0.3], [D * 0.5, -0.08], [D, -0.62], [D + 0.08, -0.95], [0.4, -1.02], [0.57, -0.72], [0.73, -0.3], [0.86, 0.08], [0.95, 0.33]]);
const wristAng = (D: number) => keyed([[0, 0.5], [D * 0.5, 0.25], [D, -0.42], [D + 0.1, -1.5], [0.48, -1.95], [0.66, -1.2], [0.83, 0.05], [0.94, 0.55]]);
const trotHock = (D: number) => keyed([[0, 0.38], [D * 0.5, 0.2], [D, -0.25], [D + 0.12, -0.7], [0.72, -0.45], [0.88, 0.1], [0.96, 0.4]]);
const trotWrist = (D: number) => keyed([[0, 0.25], [D * 0.5, 0.12], [D, -0.35], [D + 0.12, -1.1], [0.74, -0.6], [0.88, 0.1], [0.96, 0.3]]);

/** a swing's travel 0..1, the paw still going back as it leaves and already coming back as it lands */
const swingE = (s: number, m: number) => m * (s * s * s - 2 * s * s + s) + (-2 * s * s * s + 3 * s * s) + m * (s * s * s - s * s);

/** A gait as a function of the stride's phase: writes the pose. `swap` leads with the other side. */
export function gaitPose(poser: Poser, base: Pose) {
  const R = (n: string) => poser.rest(n);
  const hipJ = R('BackLeg.L'), shoJ = R('FrontUpperLeg.L');
  const feet = [R('IKBackLeg.L'), R('IKBackLeg.R'), R('IKFrontLeg.L'), R('IKFrontLeg.R')];
  const rigs = poser.legs;
  const cache = new Map<Gait, { hock: (p: number) => number; wrist: (p: number) => number }>();
  return (g: Gait, ph: number, swap: boolean, out: Pose, amount = 1) => {
    copyPose(base, out);
    let c = cache.get(g);
    const DF = g.foreDuty ?? g.duty;
    if (!c) { c = g.flex ? { hock: hockAng(g.duty), wrist: wristAng(DF) } : { hock: trotHock(g.duty), wrist: trotWrist(DF) }; cache.set(g, c); }
    const f = g.flex;
    // the pelvis forward and back under the dog, the back bending between it and the chest
    out.hip[0] += f * hipX(ph) * amount;
    const [bob1, bob0] = g.bob ?? [0.007, 0];
    out.hip[1] += (f ? hipY(ph) : -0.008 - (g.low ?? 0) - bob1 * Math.cos(TAU * 2 * (ph - bob0))) * amount;
    const a = f * arch(ph) * amount * 0.6;
    // the arch: the pelvis tucks (nose down), the lumbar rises, the chest comes back level
    const bob = f ? (shoY(ph) - hipY(ph)) / 0.37 : 0;
    out.pitch[0] += -a * 0.9 + bob * amount - (g.lean ?? 0) * amount;
    out.pitch[1] += a * 0.7;
    out.pitch[2] += a * 0.5;
    out.pitch[3] += -a * 0.3;
    // the neck gives against the chest so the head rides nearly level, with a nod as the fores land
    const nod = (f ? 0.06 * Math.sin(TAU * (ph - 0.2)) : 0.03 * Math.sin(TAU * 2 * (ph - 0.1))) * amount;
    out.neck[0] += -(out.pitch[0] + out.pitch[1] + out.pitch[2] + out.pitch[3] - base.pitch[0] - base.pitch[1] - base.pitch[2] - base.pitch[3]) * 0.7 + nod;
    out.head[0] += -nod * 0.6;
    // the tail streams: each bone a little late on the one before, so a wave runs down the brush
    const wave = (g.wave ?? 1) * amount;
    for (let k = 0; k < 8; k++) out.tail[k * 2] += (0.05 + 0.03 * k) * Math.sin(TAU * (ph - 0.33 - 0.06 * k)) * wave;
    for (let i = 0; i < 4; i++) {
      const hind = i < 2;
      // the side that leads swaps with `swap` (each dog leads with its own)
      const touch = g.touch[swap ? [1, 0, 3, 2][i] : i];
      const psi = fr(ph - touch);
      const foot = feet[i];
      const D = hind ? g.duty : DF;
      const stance = (g.speed / g.freq) * D;
      const centre = hind ? hipJ.x + 0.015 : shoJ.x + (g.fore ?? 0.05);
      const A = centre + stance / 2;
      let x: number, y: number, swing = 0;
      if (psi < D) { x = A - stance * (psi / D); y = 0; }
      else {
        const s = (psi - D) / (1 - D);
        swing = s;
        if (hind) {
          x = A - stance + stance * (g.matched ? swingE(s, -(1 - D) / D) : swingE(Math.pow(s, 0.9), -1.5));
          y = g.lift[0] * Math.pow(Math.sin(Math.PI * s), 0.85) + 0.015 * Math.sin(TAU * s);
        } else {
          // a fore paw flicks up behind the elbow as it leaves, then comes through low
          x = A - stance + stance * (g.matched ? swingE(s, -(1 - D) / D) : swingE(Math.pow(s, 1.15), -2));
          y = g.lift[1] * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.62)), 0.85);
        }
      }
      const L = out.legs[i];
      const da = hind ? c.hock(psi) : c.wrist(psi);
      // the gait's foot place, blended in by `amount` from the base pose's
      L.x += (x - L.x) * amount;
      L.y += (foot.y + y - L.y) * amount;
      // a hind paw reaching forward passes outside the fore legs (in the gathered moment all four are under the
      // body, and in one plane they would pass through each other); a fore paw in the air tucks in a little
      const wide = hind ? 0.03 * smooth((swing - 0.35) * 3) * smooth((1 - swing) * 5) : -0.012 * smooth(swing * 6) * smooth((1 - swing) * 4);
      L.z = foot.z + Math.sign(foot.z) * wide * amount * g.flex;
      // (the leg is solved in its girdle's plane, so only a turn of the leg takes the paw out of line)
      if (hind && g.splay) L.splay += g.splay * smooth((swing - 0.15) * 4) * smooth((1 - swing) * 6) * amount;
      L.da += (da - L.da) * amount;
      // toes flat while down, curling with the long bone in the air
      const rig = rigs[i];
      const air = smooth(swing * 8) * smooth((1 - swing) * 6);
      const toe = rig.r4 + air * (da - rig.r3 + (hind ? 0.5 : 0.9));
      L.toe += (toe - L.toe) * amount;
      if (!hind) {
        // the shoulder blade swings with its leg: forward as the paw reaches, back as it leaves
        const reach = Math.max(-1, Math.min(1, (x - centre) / (stance / 2 + 0.05)));
        out.blade[i - 2] += 0.38 * reach * amount;
      }
    }
  };
}

/** The dog standing square, head up, ears pricked, tail carried in a loose sickle. */
export function standPose(poser: Poser, tailCarry = 1): Pose {
  const p = blankPose();
  const back = poser.rest('Back');
  p.hip[0] = back.x; p.hip[1] = back.y; p.hip[2] = back.z;
  p.neck[0] = 0.12; p.neck[3] = 0.05; p.head[0] = -0.12;
  // the wolf's tail hangs; a husky's is carried (the tail points back, so a negative pitch raises it)
  for (let k = 0; k < 8; k++) p.tail[k * 2] = k === 0 ? -0.75 * tailCarry : -(0.1 + 0.025 * k) * tailCarry;
  const feet = ['IKBackLeg.L', 'IKBackLeg.R', 'IKFrontLeg.L', 'IKFrontLeg.R'];
  poser.legs.forEach((rig, i) => {
    const f = poser.rest(feet[i]);
    Object.assign(p.legs[i], { x: f.x, y: f.y, z: f.z, body: 0, da: rig.r3, toe: rig.r4, splay: 0 });
  });
  return p;
}

/** The running dog's head and face: low and forward, the mouth open, tongue out, ears back; and its tail, by
 *  `tail` (left out: as the face), let out behind or, near 0, still carried up over the back. */
export function runFace(p: Pose, amount: number, tail = amount): void {
  p.neck[0] -= 0.22 * amount; p.neck[3] -= 0.08 * amount; p.head[0] += 0.2 * amount;
  p.jaw += 0.24 * amount; p.tongue += 0.9 * amount; p.ears += 0.45 * amount;
  // the tail out behind, a little below level, its curl let out
  p.tail[0] += 0.3 * tail;
  for (let k = 1; k < 8; k++) p.tail[k * 2] += (0.1 + 0.02 * k) * tail;
}

export { copyPose };
