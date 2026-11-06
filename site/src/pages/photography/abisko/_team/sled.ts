// The sled behind the dogs, as the clips show it from the passenger's seat: a basket sled with a black
// brush bow curving round in front, a bag over the basket, a passenger (Jack) sitting at the front with
// his camera up, and the musher standing on the runner tails behind the handlebar. Seen from the side.
//
// Units as the dogs': the withers are 1. x forward, y down; the bow's tip on the ground is x = 0, and the
// runner tails end at x = −3.85.

import { type Pt, type RGBA, TAU, brush, clamp01, contour, css, ik, lerp, limbOutline, smooth, smoothPath, spline } from './ink';

const INK: RGBA = [22, 26, 34, 0.94];
const BAG: RGBA = [50, 60, 80, 0.95];
const SKIN: RGBA = [236, 214, 196, 1];
const BLUE: RGBA = [60, 94, 178, 0.92];
const BLACKSUIT: RGBA = [30, 33, 40, 1];
const HAIR: RGBA = [98, 70, 46, 1];
const PARKA: RGBA = [34, 38, 48, 1];
const PANTS: RGBA = [46, 50, 60, 1];
const SHADOW: RGBA = [96, 124, 172, 0.3];

export interface MusherPose {
  /** leaning into the bar, 0..1 */
  lean: number;
  /** the sled's bounce, units */
  bob: number;
  /** a kick off the snow: progress 0..1, or −1 */
  pedal: number;
  /** a wave: progress 0..1, or −1 */
  wave: number;
  /** standing up straighter, at a stop */
  up: number;
  /** weight shifting side to side, −1..1 */
  shift: number;
  /** looking round at the viewer */
  look: number;
}

export interface JackPose {
  /** the camera at his eye (1) or lowered to his lap (0) */
  cam: number;
  /** panning: −1..1 */
  pan: number;
  /** turned to the viewer, 0..1 */
  turn: number;
  /** the shutter: seconds since it fired, or −1 */
  shutter: number;
  /** the take-off's jolt (_team.ts LAUNCH): his hands off the camera onto the rail, 0..1; the camera hanging from its
   *  strap at his chest, its swing (radians); thrown back in the seat, 0..1 */
  grab?: number;
  swing?: number;
  jolt?: number;
}

export class Sled {
  musherHit: Path2D | null = null;
  jackHit: Path2D | null = null;
  musherBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  jackBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  bridle: Pt = [0, -0.2];
  tail: Pt = [-3.85, 0];

  draw(ctx: CanvasRenderingContext2D, m: MusherPose, j: JackPose, paper: RGBA, lw: number, t: number) {
    const C = (c: RGBA, a = 1, fade = 0) => css(c, paper, fade, a);
    const ink = C(INK);
    const far = (c: RGBA) => css(c, paper, 0.38);
    const by = -m.bob;
    const S = (x: number, y: number): Pt => [x, y + by * clamp01((x + 3.9) / 1.5)];

    // ---- the far side, paler and a little up the page: runner, stanchions, rail, the bar's upright ----
    const dz = -0.07;
    ctx.fillStyle = far(INK);
    brush(ctx, [S(-3.85, dz - 0.03), S(-2.2, dz - 0.03), S(-0.5, dz - 0.03), S(-0.16, dz - 0.1), S(0.0, dz - 0.3), S(-0.08, dz - 0.43)], lw * 1.05, { seed: 501, tin: 0.02, tout: 0.15 });
    for (const [i, x] of [-0.62, -1.38, -2.12, -2.82].entries()) brush(ctx, [S(x + 0.04, dz - 0.04), S(x, dz - 0.62)], lw * 0.75, { seed: 510 + i, tin: 0.1, tout: 0.1 });
    brush(ctx, [S(-2.9, dz - 0.92), S(-2.3, dz - 0.7), S(-1.4, dz - 0.63), S(-0.6, dz - 0.6), S(-0.3, dz - 0.5)], lw * 0.8, { seed: 515, tin: 0.05, tout: 0.2 });
    brush(ctx, [S(-2.84, dz - 0.3), S(-2.9, dz - 0.9), S(-2.93, dz - 1.44), S(-2.8, dz - 1.55)], lw * 0.95, { seed: 520, tin: 0.05, tout: 0.1 });

    // ---- Jack, seated in the basket at the front ----
    this.drawJack(ctx, j, S, C, lw, t);

    // ---- the near side: the bag between the bed and the rail, a reindeer skin over the rail where Jack
    // sits, the stanchions, the rail sweeping forward into the brush bow, the runner ----
    const rail: Pt[] = [S(-2.92, -0.93), S(-2.4, -0.72), S(-1.5, -0.64), S(-0.72, -0.6), S(-0.42, -0.52)];
    const bag: Pt[] = [S(-2.86, -0.3), S(-2.88, -0.86), ...rail.slice(1, 4), S(-0.5, -0.52), S(-0.5, -0.3)];
    const bagPath = smoothPath(bag);
    ctx.fillStyle = C(BAG);
    ctx.fill(bagPath);
    ctx.save();
    ctx.clip(bagPath);
    const g = ctx.createLinearGradient(0, -0.9 + by, 0, -0.3 + by);
    g.addColorStop(0, 'rgba(190,206,230,0.28)');
    g.addColorStop(0.4, 'rgba(190,206,230,0.04)');
    g.addColorStop(1, 'rgba(10,14,24,0.25)');
    ctx.fillStyle = g;
    ctx.fill(bagPath);
    // the bag's seam and its strap, a little lighter
    ctx.fillStyle = 'rgba(184,198,220,0.4)';
    brush(ctx, [S(-0.7, -0.52), S(-1.6, -0.55), S(-2.7, -0.6)], lw * 0.45, { seed: 531, tin: 0.2, tout: 0.2 });
    brush(ctx, [S(-1.75, -0.62), S(-1.73, -0.3)], lw * 0.5, { seed: 534, tin: 0.1, tout: 0.1 });
    ctx.restore();
    ctx.fillStyle = ink;
    // the bed
    brush(ctx, [S(-0.5, -0.3), S(-1.7, -0.31), S(-2.88, -0.3)], lw * 0.9, { seed: 532, tin: 0.03, tout: 0.03 });
    // stanchions: runner to rail
    for (const [i, x] of [-0.62, -1.38, -2.12, -2.82].entries()) brush(ctx, [S(x + 0.04, -0.03), S(x + 0.02, -0.3), S(x, -0.66 - (x < -2.5 ? 0.12 : 0))], lw * 0.95, { seed: 540 + i, tin: 0.05, tout: 0.05 });
    // the rail and the brush bow round the front
    brush(ctx, rail, lw * 1.0, { seed: 533, tin: 0.05, tout: 0.02 });
    ctx.fillStyle = C([16, 18, 24, 0.96]);
    brush(ctx, [S(-0.42, -0.52), S(-0.1, -0.44), S(0.16, -0.32), S(0.24, -0.2), S(0.12, -0.1), S(-0.02, -0.08)], lw * 1.9, { seed: 560, tin: 0.08, tout: 0.3 });
    // the near runner: long and thin, curling up at the front
    ctx.fillStyle = ink;
    brush(ctx, [S(-3.86, -0.03), S(-2.4, -0.028), S(-0.5, -0.03), S(-0.18, -0.1), S(-0.02, -0.3), S(-0.1, -0.43)], lw * 1.3, { seed: 550, tin: 0.02, tout: 0.12 });
    // the foot pads on the runner tails
    ctx.fillStyle = C([70, 78, 94, 0.85]);
    brush(ctx, [S(-3.82, -0.07), S(-3.45, -0.075), S(-3.08, -0.07)], lw * 1.2, { seed: 551, tin: 0.05, tout: 0.05 });
    // the brake: a bar hinged at the back stanchion, its claw over the snow, and the drag mat behind
    ctx.fillStyle = ink;
    brush(ctx, [S(-2.84, -0.22), S(-3.15, -0.12), S(-3.3, -0.02)], lw * 0.75, { seed: 552, tin: 0.05, tout: 0.2 });
    ctx.fillStyle = C([44, 48, 58, 0.8]);
    brush(ctx, [S(-3.86, -0.02), S(-4.06, 0.0), S(-4.24, 0.006)], lw * 1.1, { seed: 553, tin: 0.05, tout: 0.4 });
    // the bridle under the bow, to the gangline
    ctx.fillStyle = C([196, 64, 48, 0.9]);
    brush(ctx, [S(-0.62, -0.05), S(-0.2, -0.14), S(0.12, -0.2)], lw * 0.55, { seed: 561, tin: 0.05, tout: 0.05 });
    this.bridle = S(0.12, -0.2);
    this.tail = S(-3.6, 0);

    // ---- the musher on the runner tails, between the handlebar's uprights ----
    this.drawMusher(ctx, m, S, C, lw, t);

    // the near upright of the handlebar and its top, in front of him
    ctx.fillStyle = ink;
    brush(ctx, [S(-2.84, -0.3), S(-2.9, -0.95), S(-2.93, -1.46), S(-2.8, -1.57), S(-2.66, -1.57)], lw * 1.15, { seed: 570, tin: 0.04, tout: 0.08 });
    // the snow hook hanging off the bar on its line
    ctx.fillStyle = C([196, 64, 48, 0.8]);
    brush(ctx, [S(-2.9, -1.0), S(-2.84, -0.82), S(-2.83, -0.7)], lw * 0.4, { seed: 571, tin: 0.05, tout: 0.05 });
    ctx.fillStyle = ink;
    brush(ctx, [S(-2.83, -0.7), S(-2.83, -0.6), S(-2.78, -0.56)], lw * 0.7, { seed: 572, tin: 0.05, tout: 0.3 });
  }

  private drawMusher(ctx: CanvasRenderingContext2D, m: MusherPose, S: (x: number, y: number) => Pt, C: (c: RGBA, a?: number, fade?: number) => string, lw: number, t: number) {
    const ink = C(INK);
    const lean = m.lean * (1 - m.up);
    const by = S(-3.5, 0)[1];
    // hips back over the runners, knees bent, the back leaning in so the hands meet the bar
    const hip: Pt = [-3.5 + 0.1 * lean + 0.03 * m.shift, -1.3 + 0.06 * lean - 0.06 * m.up + by + 0.02 * Math.abs(m.shift)];
    const theta = 0.32 + 0.34 * lean - 0.12 * m.up;
    const sh: Pt = [hip[0] + Math.sin(theta) * 0.8, hip[1] - Math.cos(theta) * 0.8];
    const headC: Pt = [sh[0] + Math.sin(theta * 0.5) * 0.3 + 0.03, sh[1] - Math.cos(theta * 0.5) * 0.3];
    const footFar: Pt = [-3.28, -0.085 + by];
    let footNear: Pt = [-3.46, -0.085 + by];
    if (m.pedal >= 0) {
      // the near foot steps down beside the runner, pushes back along the snow, and comes back up
      const p = m.pedal;
      const down = smooth(p / 0.25) * smooth((1 - p) / 0.25);
      const back = p < 0.25 ? 0 : p < 0.75 ? smooth((p - 0.25) / 0.5) : 1 - smooth((p - 0.75) / 0.25);
      footNear = [-3.38 - back * 0.8, lerp(-0.085 + by, 0.02, down) - Math.sin(Math.PI * clamp01((p - 0.75) / 0.25)) * 0.14];
    }
    const thigh = 0.64;
    const shin = 0.64;
    const farHip: Pt = [hip[0] + 0.06, hip[1] - 0.03];
    const kneeF = ik(farHip, footFar, thigh, shin, -1);
    const kneeN = ik(hip, footNear, thigh, shin, -1);
    const hand: Pt = [-2.8, -1.55 + by];
    const farSh: Pt = [sh[0] + 0.05, sh[1] - 0.02];
    const elbowF = ik(farSh, [hand[0] + 0.05, hand[1] - 0.01], 0.42, 0.42, 1);
    // far leg and arm, paler
    const farC = (c: RGBA) => css(c, [242, 245, 248, 1], 0.32);
    ctx.fillStyle = farC(PANTS);
    ctx.fill(smoothPath(limbOutline([farHip, kneeF, footFar], [0.12, 0.085, 0.065], [0.13, 0.095, 0.065])));
    ctx.fillStyle = farC(INK);
    ctx.fill(smoothPath(bootPts(footFar)));
    ctx.fillStyle = farC(PARKA);
    ctx.fill(smoothPath(limbOutline([farSh, elbowF, hand], [0.085, 0.07, 0.05], [0.09, 0.07, 0.05])));
    // near leg, with a paper rim where it crosses the far one
    const legOut = limbOutline([hip, kneeN, footNear], [0.13, 0.09, 0.066], [0.14, 0.1, 0.066]);
    const legPath = smoothPath(legOut);
    ctx.strokeStyle = C([242, 245, 248, 1]);
    ctx.lineWidth = lw * 1.3;
    ctx.stroke(legPath);
    ctx.fillStyle = C(PANTS);
    ctx.fill(legPath);
    ctx.fillStyle = C(INK);
    ctx.fill(smoothPath(bootPts(footNear)));
    // the parka: hip-length and full, flared at the hem, a hood's fur at the collar
    const mid: Pt = [(hip[0] + sh[0]) / 2 - 0.02, (hip[1] + sh[1]) / 2];
    const hem: Pt = [hip[0] - 0.03, hip[1] + 0.2];
    const body = limbOutline([hem, hip, mid, sh], [0.2, 0.2, 0.21, 0.16], [0.24, 0.24, 0.23, 0.17]);
    const bodyPath = smoothPath(body);
    ctx.fillStyle = C(PARKA);
    ctx.fill(bodyPath);
    ctx.save();
    ctx.clip(bodyPath);
    const g = ctx.createLinearGradient(sh[0] - 0.25, sh[1] - 0.1, sh[0] + 0.15, sh[1] + 0.45);
    g.addColorStop(0, 'rgba(160,180,210,0.3)');
    g.addColorStop(0.5, 'rgba(160,180,210,0)');
    ctx.fillStyle = g;
    ctx.fill(bodyPath);
    // the parka's hem band and a pocket flap, lighter
    ctx.fillStyle = 'rgba(160,178,206,0.35)';
    brush(ctx, [[hem[0] - 0.22, hem[1] - 0.06], [hem[0] + 0.2, hem[1] - 0.04]], lw * 0.5, { seed: 594, tin: 0.1, tout: 0.1 });
    brush(ctx, [[mid[0] - 0.02, mid[1] + 0.12], [mid[0] + 0.14, mid[1] + 0.14]], lw * 0.45, { seed: 595, tin: 0.1, tout: 0.1 });
    ctx.restore();
    // the near arm: on the bar, or up in a wave
    const nsh: Pt = [sh[0] - 0.01, sh[1] + 0.03];
    let elbowN: Pt;
    let handN: Pt;
    if (m.wave >= 0) {
      const w = smooth(m.wave / 0.18) * smooth((1 - m.wave) / 0.2);
      const elbowUp: Pt = [nsh[0] + 0.3, nsh[1] - 0.2];
      const sw = Math.sin(m.wave * TAU * 3.5) * 0.5 * smooth((m.wave - 0.12) / 0.1);
      const handUp: Pt = [elbowUp[0] + Math.sin(sw) * 0.4, elbowUp[1] - Math.cos(sw) * 0.4];
      const eBar = ik(nsh, hand, 0.42, 0.42, 1);
      elbowN = [lerp(eBar[0], elbowUp[0], w), lerp(eBar[1], elbowUp[1], w)];
      handN = [lerp(hand[0], handUp[0], w), lerp(hand[1], handUp[1], w)];
    } else {
      handN = [hand[0] - 0.03, hand[1] + 0.01];
      elbowN = ik(nsh, handN, 0.42, 0.42, 1);
    }
    const armPath = smoothPath(limbOutline([nsh, elbowN, handN], [0.09, 0.075, 0.055], [0.1, 0.075, 0.055]));
    ctx.strokeStyle = C([242, 245, 248, 1]);
    ctx.lineWidth = lw * 0.8;
    ctx.stroke(armPath);
    ctx.fillStyle = C(PARKA);
    ctx.fill(armPath);
    // mitt
    ctx.fillStyle = C(INK);
    ctx.beginPath();
    ctx.ellipse(handN[0], handN[1], 0.06, 0.05, 0, 0, TAU);
    ctx.fill();
    // the head: a face in profile under a dark hat with a fold, the fur of the hood behind; turning to
    // the viewer, a face to the front
    const look = m.look;
    // the hood, up, behind the face
    ctx.fillStyle = C(PARKA);
    ctx.beginPath();
    ctx.ellipse(headC[0] - (look < 0.5 ? 0.05 : 0), headC[1] - 0.01, 0.2, 0.21, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = C(SKIN);
    const facePts: Pt[] =
      look < 0.5
        ? [
            [headC[0] - 0.12, headC[1] + 0.02],
            [headC[0] - 0.1, headC[1] - 0.1],
            [headC[0] + 0.08, headC[1] - 0.09],
            [headC[0] + 0.14, headC[1] - 0.01],
            [headC[0] + 0.155, headC[1] + 0.03],
            [headC[0] + 0.12, headC[1] + 0.05],
            [headC[0] + 0.1, headC[1] + 0.12],
            [headC[0] - 0.02, headC[1] + 0.15],
          ]
        : [
            [headC[0] - 0.12, headC[1] - 0.02],
            [headC[0] - 0.09, headC[1] - 0.11],
            [headC[0] + 0.09, headC[1] - 0.11],
            [headC[0] + 0.12, headC[1] - 0.02],
            [headC[0] + 0.09, headC[1] + 0.11],
            [headC[0], headC[1] + 0.15],
            [headC[0] - 0.09, headC[1] + 0.11],
          ];
    ctx.fillStyle = ink;
    contour(ctx, spline(facePts, true, 0.02), lw * 0.75, 591, { top: 1, bottom: 1.2, breaks: 0 });
    ctx.fillStyle = C(SKIN);
    ctx.fill(smoothPath(facePts));
    ctx.fillStyle = ink;
    if (look < 0.5) {
      ctx.beginPath();
      ctx.arc(headC[0] + 0.06, headC[1] - 0.005, 0.014, 0, TAU);
      ctx.fill();
    } else {
      for (const dx of [-0.045, 0.045]) {
        ctx.beginPath();
        ctx.arc(headC[0] + dx, headC[1] + 0.0, 0.014, 0, TAU);
        ctx.fill();
      }
      brush(ctx, [[headC[0] - 0.04, headC[1] + 0.065], [headC[0], headC[1] + 0.085], [headC[0] + 0.04, headC[1] + 0.065]], lw * 0.45, { seed: 592, tin: 0.2, tout: 0.2 });
    }
    // the fur ruff round the hood's opening, over the edge of the face
    ctx.fillStyle = C([206, 200, 190, 1]);
    const ruffC: Pt = [headC[0] + (look < 0.5 ? 0.0 : 0), headC[1] + 0.01];
    const a0 = look < 0.5 ? -2.0 : -Math.PI;
    const a1 = look < 0.5 ? 1.9 : Math.PI;
    // a soft band first, then fine hairs over it
    ctx.strokeStyle = C([206, 200, 190, 0.8]);
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.ellipse(ruffC[0], ruffC[1], 0.15, 0.155, 0, a0, a1);
    ctx.stroke();
    for (let i = 0; i <= 30; i++) {
      const a = a0 + ((a1 - a0) * i) / 30;
      const r0 = 0.13 + 0.02 * Math.sin(i * 3.7);
      const l = 0.045 + 0.02 * Math.sin(i * 1.9);
      const b: Pt = [ruffC[0] + Math.cos(a) * r0, ruffC[1] + Math.sin(a) * r0];
      const e: Pt = [ruffC[0] + Math.cos(a + 0.12) * (r0 + l), ruffC[1] + Math.sin(a + 0.12) * (r0 + l)];
      brush(ctx, [b, e], 0.011, { seed: 590 + i, tin: 0.1, tout: 0.8, tremor: 0.15, step: 0.015 });
    }
    const hat: Pt[] = [
      [headC[0] - 0.2, headC[1] - 0.05],
      [headC[0] - 0.1, headC[1] - 0.22],
      [headC[0] + 0.08, headC[1] - 0.2],
    ];
    // bounds
    const hit = new Path2D();
    const all: Pt[][] = [body, facePts, hat, legOut, limbOutline([nsh, elbowN, handN], [0.08, 0.07, 0.06], [0.09, 0.07, 0.06])];
    this.musherBox = boxOf(all);
    for (const p of all) hit.addPath(smoothPath(p));
    this.musherHit = hit;
    void t;
    void SHADOW;
  }

  private drawJack(ctx: CanvasRenderingContext2D, j: JackPose, S: (x: number, y: number) => Pt, C: (c: RGBA, a?: number, fade?: number) => string, lw: number, t: number) {
    const ink = C(INK);
    const by = S(-2.2, 0)[1];
    const cam = j.cam;
    const turn = j.turn;
    const hip: Pt = [-2.3, -0.46 + by];
    const grab = j.grab ?? 0;
    const theta = 0.08 + 0.1 * cam + 0.04 * j.pan - 0.24 * (j.jolt ?? 0);
    const sh: Pt = [hip[0] + Math.sin(theta) * 0.8, hip[1] - Math.cos(theta) * 0.8];
    const headC: Pt = [sh[0] + 0.07 + 0.03 * cam, sh[1] - 0.25 - 0.01 * j.pan];
    // where the camera is: at his eye, or down in his lap
    const camEye: Pt = [headC[0] + 0.2, headC[1] + 0.005 + 0.03 * j.pan];
    const camLap: Pt = [hip[0] + 0.42, hip[1] - 0.3];
    let camAt: Pt = [lerp(camLap[0], camEye[0], cam), lerp(camLap[1], camEye[1], cam)];
    let camA = lerp(0.5, -0.06 * j.pan, cam);
    // the take-off: both hands go to the rail and the camera drops onto its strap, swinging at his chest
    const neck: Pt = [sh[0] + 0.05, sh[1] - 0.04];
    if (grab > 0) {
      const sw = j.swing ?? 0;
      const hang: Pt = [neck[0] + 0.05 + Math.sin(sw) * 0.26, neck[1] + Math.cos(sw) * 0.26];
      camAt = [lerp(camAt[0], hang[0], grab), lerp(camAt[1], hang[1], grab)];
      camA = lerp(camA, 0.25 - sw * 0.8, grab);
    }
    const farC = (c: RGBA) => css(c, [242, 245, 248, 1], 0.3);
    // the far arm (behind): hand at the camera's grip
    const farSh: Pt = [sh[0] + 0.05, sh[1] - 0.02];
    let gripF: Pt = turn > 0.5 ? [camAt[0] - 0.02, camAt[1] + 0.05] : [camAt[0] - 0.04, camAt[1] + 0.03];
    if (grab > 0) gripF = [lerp(gripF[0], -1.92, grab), lerp(gripF[1], S(-1.92, -0.76)[1], grab)];
    const elbowF = ik(farSh, gripF, 0.36, 0.34, 1);
    ctx.fillStyle = farC(BLUE);
    ctx.fill(smoothPath(limbOutline([farSh, elbowF, gripF], [0.065, 0.055, 0.04], [0.065, 0.055, 0.04])));
    // the torso: the blue jacket with the suit's black band across the middle
    const mid: Pt = [(hip[0] + sh[0]) / 2, (hip[1] + sh[1]) / 2];
    const body = limbOutline([[hip[0], hip[1] + 0.1], hip, mid, sh], [0.17, 0.17, 0.18, 0.14], [0.19, 0.19, 0.19, 0.15]);
    const bodyPath = smoothPath(body);
    ctx.fillStyle = ink;
    contour(ctx, spline(body, true, 0.03), lw * 0.9, 601, { top: 0.7, bottom: 1.3, breaks: 0.2 });
    const g = ctx.createLinearGradient(0, sh[1], 0, hip[1]);
    g.addColorStop(0, C(BLUE));
    g.addColorStop(0.42, C(BLUE));
    g.addColorStop(0.47, C(BLACKSUIT));
    g.addColorStop(0.7, C(BLACKSUIT));
    g.addColorStop(0.75, C(BLUE));
    g.addColorStop(1, C(BLUE));
    ctx.fillStyle = g;
    ctx.fill(bodyPath);
    ctx.save();
    ctx.clip(bodyPath);
    const g2 = ctx.createLinearGradient(sh[0] + 0.15, 0, sh[0] - 0.2, 0);
    g2.addColorStop(0, 'rgba(255,255,255,0.18)');
    g2.addColorStop(0.5, 'rgba(255,255,255,0)');
    g2.addColorStop(1, 'rgba(20,30,60,0.25)');
    ctx.fillStyle = g2;
    ctx.fill(bodyPath);
    ctx.restore();
    // the collar
    ctx.fillStyle = C(BLACKSUIT);
    ctx.fill(smoothPath([[sh[0] - 0.1, sh[1] + 0.02], [sh[0] - 0.08, sh[1] - 0.07], [sh[0] + 0.07, sh[1] - 0.06], [sh[0] + 0.1, sh[1] + 0.03]]));

    // the head
    const facing = turn > 0.5;
    const face: Pt[] = facing
      ? [
          [headC[0] - 0.105, headC[1] - 0.02],
          [headC[0] - 0.09, headC[1] - 0.1],
          [headC[0] + 0.09, headC[1] - 0.1],
          [headC[0] + 0.105, headC[1] - 0.02],
          [headC[0] + 0.08, headC[1] + 0.1],
          [headC[0], headC[1] + 0.135],
          [headC[0] - 0.08, headC[1] + 0.1],
        ]
      : [
          [headC[0] - 0.11, headC[1] + 0.02],
          [headC[0] - 0.1, headC[1] - 0.09],
          [headC[0] + 0.07, headC[1] - 0.1],
          [headC[0] + 0.12, headC[1] - 0.02],
          [headC[0] + 0.14, headC[1] + 0.02],
          [headC[0] + 0.11, headC[1] + 0.045],
          [headC[0] + 0.09, headC[1] + 0.11],
          [headC[0] - 0.02, headC[1] + 0.14],
        ];
    ctx.fillStyle = ink;
    contour(ctx, spline(face, true, 0.02), lw * 0.75, 602, { top: 1, bottom: 1.2, breaks: 0 });
    ctx.fillStyle = C(SKIN);
    ctx.fill(smoothPath(face));
    // hair: brown, swept, a little wild
    const hair: Pt[] = facing
      ? [
          [headC[0] - 0.115, headC[1] - 0.0],
          [headC[0] - 0.12, headC[1] - 0.12],
          [headC[0] - 0.02, headC[1] - 0.18],
          [headC[0] + 0.1, headC[1] - 0.15],
          [headC[0] + 0.12, headC[1] - 0.03],
          [headC[0] + 0.06, headC[1] - 0.09],
          [headC[0] - 0.06, headC[1] - 0.08],
        ]
      : [
          [headC[0] - 0.12, headC[1] + 0.04],
          [headC[0] - 0.13, headC[1] - 0.1],
          [headC[0] - 0.03, headC[1] - 0.18],
          [headC[0] + 0.1, headC[1] - 0.16],
          [headC[0] + 0.12, headC[1] - 0.09],
          [headC[0] + 0.04, headC[1] - 0.07],
          [headC[0] - 0.04, headC[1] - 0.06],
          [headC[0] - 0.05, headC[1] + 0.02],
        ];
    ctx.fillStyle = C(HAIR);
    ctx.fill(smoothPath(hair));
    ctx.fillStyle = C([60, 42, 28, 0.6]);
    brush(ctx, [[headC[0] - 0.1, headC[1] - 0.12], [headC[0] + 0.0, headC[1] - 0.16], [headC[0] + 0.1, headC[1] - 0.13]], lw * 0.4, { seed: 603, tin: 0.2, tout: 0.3 });
    // an ear, or eyes, when the camera is down
    ctx.fillStyle = ink;
    if (!facing && cam < 0.6) {
      ctx.beginPath();
      ctx.arc(headC[0] + 0.065, headC[1] - 0.01, 0.013, 0, TAU);
      ctx.fill();
    }
    if (facing && cam < 0.5) {
      for (const dx of [-0.04, 0.04]) {
        ctx.beginPath();
        ctx.arc(headC[0] + dx, headC[1] - 0.005, 0.013, 0, TAU);
        ctx.fill();
      }
    }

    // the strap, from his neck to the camera's lug, while it hangs or lies in his lap
    const slack = Math.max(grab, 1 - smooth(cam / 0.6));
    if (slack > 0.05 && !facing) {
      const lug: Pt = [camAt[0] - 0.05 * Math.cos(camA) + 0.06 * Math.sin(camA), camAt[1] - 0.05 * Math.sin(camA) - 0.06 * Math.cos(camA)];
      ctx.strokeStyle = C([18, 20, 26, 0.85 * slack]);
      ctx.lineWidth = lw * 0.45;
      ctx.beginPath();
      ctx.moveTo(neck[0], neck[1]);
      ctx.quadraticCurveTo((neck[0] + lug[0]) / 2 - 0.03, (neck[1] + lug[1]) / 2 + 0.04, lug[0], lug[1]);
      ctx.stroke();
    }
    // the camera: a dark body and lens in profile; turned to the viewer, its face with the lens round
    ctx.save();
    ctx.translate(camAt[0], camAt[1]);
    if (facing) {
      ctx.translate(-0.17, 0);
      ctx.fillStyle = C([24, 26, 30, 1]);
      ctx.fill(smoothPath([[-0.13, -0.06], [-0.11, -0.1], [-0.02, -0.11], [0.02, -0.14], [0.08, -0.14], [0.1, -0.1], [0.13, -0.08], [0.13, 0.07], [-0.13, 0.07]]));
      // the lens, its glass, and the shutter's blades closing and opening
      ctx.fillStyle = C([12, 12, 14, 1]);
      ctx.beginPath();
      ctx.arc(0.0, 0.0, 0.07, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(110,140,190,0.9)';
      const sk = j.shutter >= 0 ? 1 - Math.sin(Math.PI * clamp01(j.shutter / 0.14)) : 1;
      ctx.beginPath();
      ctx.arc(0, 0, 0.042 * sk, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      ctx.arc(-0.014, -0.014, 0.01 * sk, 0, TAU);
      ctx.fill();
      // the click: four short ticks round the camera, fading
      if (j.shutter >= 0 && j.shutter < 0.45) {
        const k = j.shutter / 0.45;
        ctx.fillStyle = css(INK, [242, 245, 248, 1], 0, 1 - k);
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI / 2 + (i - 2) * 0.55;
          const r0 = 0.19 + 0.06 * k;
          brush(ctx, [[Math.cos(a) * r0, Math.sin(a) * r0 - 0.03], [Math.cos(a) * (r0 + 0.07), Math.sin(a) * (r0 + 0.07) - 0.03]], lw * 0.5, { seed: 610 + i, tin: 0.2, tout: 0.3 });
        }
      }
    } else {
      ctx.rotate(camA);
      ctx.fillStyle = C([24, 26, 30, 1]);
      // body with the prism hump, and the lens forward
      ctx.fill(smoothPath([[-0.08, -0.06], [-0.04, -0.07], [-0.02, -0.11], [0.04, -0.11], [0.06, -0.07], [0.08, -0.06], [0.08, 0.06], [-0.08, 0.06]]));
      ctx.fillRect(0.07, -0.05, 0.15, 0.1);
      ctx.fillStyle = C([60, 64, 72, 1]);
      ctx.fillRect(0.13, -0.052, 0.025, 0.104);
      ctx.fillStyle = 'rgba(150,170,210,0.6)';
      ctx.fillRect(0.215, -0.04, 0.012, 0.08);
    }
    ctx.restore();

    // the near arm: the left hand under the lens
    const nsh: Pt = [sh[0] - 0.02, sh[1] + 0.04];
    let lensHand: Pt = facing ? [camAt[0] - 0.05, camAt[1] + 0.07] : [camAt[0] + Math.cos(camA) * 0.14 - Math.sin(camA) * 0.06, camAt[1] + Math.sin(camA) * 0.14 + Math.cos(camA) * 0.06];
    // (on the rail at the take-off: the near rail where it passes him)
    if (grab > 0) lensHand = [lerp(lensHand[0], -1.78, grab), lerp(lensHand[1], S(-1.78, -0.62)[1], grab)];
    const elbowN = ik(nsh, lensHand, 0.36, 0.34, 1);
    const arm = limbOutline([nsh, elbowN, lensHand], [0.07, 0.06, 0.045], [0.075, 0.06, 0.045]);
    const armPath = smoothPath(arm);
    ctx.fillStyle = ink;
    contour(ctx, spline(arm, true, 0.03), lw * 0.85, 604, { top: 0.8, bottom: 1.2, breaks: 0.1 });
    const ga = ctx.createLinearGradient(nsh[0], nsh[1], lensHand[0], lensHand[1]);
    ga.addColorStop(0, C(BLACKSUIT));
    ga.addColorStop(0.3, C(BLACKSUIT));
    ga.addColorStop(0.36, C(BLUE));
    ga.addColorStop(1, C(BLUE));
    ctx.fillStyle = ga;
    ctx.fill(armPath);
    // the suit's reflective stripe round the forearm
    ctx.fillStyle = 'rgba(232,236,242,0.85)';
    const sa = [lerp(elbowN[0], lensHand[0], 0.55), lerp(elbowN[1], lensHand[1], 0.55)] as Pt;
    const dx = lensHand[0] - elbowN[0];
    const dy = lensHand[1] - elbowN[1];
    const l = Math.hypot(dx, dy) || 1;
    brush(ctx, [[sa[0] - (dy / l) * 0.05, sa[1] + (dx / l) * 0.05], [sa[0] + (dy / l) * 0.05, sa[1] - (dx / l) * 0.05]], 0.012, { seed: 605, tin: 0.05, tout: 0.05, tremor: 0.1 });
    ctx.fillStyle = C([30, 32, 38, 1]);
    ctx.beginPath();
    ctx.ellipse(lensHand[0], lensHand[1], 0.045, 0.04, 0, 0, TAU);
    ctx.fill();

    const all: Pt[][] = [body, face, hair, arm, [[camAt[0] - 0.12, camAt[1] - 0.12], [camAt[0] + 0.24, camAt[1] - 0.12], [camAt[0] + 0.24, camAt[1] + 0.08], [camAt[0] - 0.12, camAt[1] + 0.08]]];
    this.jackBox = boxOf(all);
    const hit = new Path2D();
    for (const p of all) hit.addPath(smoothPath(p));
    this.jackHit = hit;
    void t;
  }
}

function bootPts(f: Pt): Pt[] {
  return [
    [f[0] - 0.12, f[1] + 0.012],
    [f[0] - 0.11, f[1] - 0.13],
    [f[0] + 0.04, f[1] - 0.12],
    [f[0] + 0.1, f[1] - 0.05],
    [f[0] + 0.19, f[1] + 0.012],
  ];
}

function boxOf(all: Pt[][]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const pts of all)
    for (const [x, y] of pts) {
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  return { x0, y0, x1, y1 };
}
