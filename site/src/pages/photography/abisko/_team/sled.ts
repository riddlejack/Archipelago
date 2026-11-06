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
/** Jack's skin, a little warmer than the musher's (his headshot; the cold in his cheeks is drawn over it) */
const JACK_SKIN: RGBA = [234, 204, 182, 1];
const BLUE: RGBA = [60, 94, 178, 0.92];
const BLACKSUIT: RGBA = [30, 33, 40, 1];
const HAIR: RGBA = [58, 40, 28, 1];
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
  /** where his camera's lens is, sled units (the print the shutter hands you starts there: _team.ts) */
  lens: Pt = [0, 0];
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
    const facing = turn > 0.5;
    // Where the camera is (its origin: the eyecup's rear face, D7500_SIDE): at his eye, the eyecup against his brow;
    // or down in his lap, nose down; or, at the take-off, hanging from its strap at his chest.
    const camEye: Pt = [headC[0] + 0.1, headC[1] + 0.004 + 0.03 * j.pan];
    const camLap: Pt = [hip[0] + 0.26, hip[1] - 0.3];
    let camAt: Pt = [lerp(camLap[0], camEye[0], cam), lerp(camLap[1], camEye[1], cam)];
    let camA = lerp(0.62, -0.06 * j.pan, cam);
    const neck: Pt = [sh[0] + 0.05, sh[1] - 0.04];
    if (grab > 0) {
      const sw = j.swing ?? 0;
      const hang: Pt = [neck[0] + Math.sin(sw) * 0.25, neck[1] + Math.cos(sw) * 0.25];
      camAt = [lerp(camAt[0], hang[0], grab), lerp(camAt[1], hang[1], grab)];
      camA = lerp(camA, 0.15 - sw * 0.7, grab);
    }
    /** a point of the camera (its own units, D7500_SIDE's), where it is in the sled's */
    const onCam = (x: number, y: number): Pt => [camAt[0] + x * Math.cos(camA) - y * Math.sin(camA), camAt[1] + x * Math.sin(camA) + y * Math.cos(camA)];
    // turned to the viewer: the lens over his face
    const lensAt: Pt = facing ? [headC[0] + 0.005, headC[1] + 0.012] : onCam(D7500.lensFront, D7500.axis);
    const farC = (c: RGBA) => css(c, [242, 245, 248, 1], 0.3);
    // His hands as a photographer holds a camera: the right (the near side, the one we see) round the grip with a
    // finger on the release, the left (far) cupped under the lens. On the rail at the take-off.
    const farSh: Pt = [sh[0] + 0.05, sh[1] - 0.02];
    let lensHand: Pt = facing ? [lensAt[0] + 0.01, lensAt[1] + 0.075] : onCam(0.16, 0.118);
    if (grab > 0) lensHand = [lerp(lensHand[0], -1.92, grab), lerp(lensHand[1], S(-1.92, -0.76)[1], grab)];
    const elbowF = ik(farSh, lensHand, 0.36, 0.36, 1);
    ctx.fillStyle = farC(BLUE);
    ctx.fill(smoothPath(limbOutline([farSh, elbowF, lensHand], [0.065, 0.055, 0.04], [0.065, 0.055, 0.04])));
    ctx.fillStyle = farC([30, 32, 38, 1]);
    ctx.beginPath();
    ctx.ellipse(lensHand[0], lensHand[1], 0.042, 0.036, 0, 0, TAU);
    ctx.fill();
    // the torso: the blue suit with its black band across the middle (his snowsuit that day, IMG_1319)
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

    // The head, after his photograph on the site (the headshot) and IMG_1319 at the dog yard: a broad smile, a strong
    // brow and jaw, clean-shaven, and his dark brown hair, thick and wavy, swept up off the forehead and back.
    const face: Pt[] = facing
      ? [
          [headC[0] - 0.105, headC[1] - 0.03],
          [headC[0] - 0.095, headC[1] - 0.1],
          [headC[0] + 0.095, headC[1] - 0.1],
          [headC[0] + 0.105, headC[1] - 0.03],
          [headC[0] + 0.09, headC[1] + 0.07],
          [headC[0] + 0.045, headC[1] + 0.125],
          [headC[0], headC[1] + 0.135],
          [headC[0] - 0.045, headC[1] + 0.125],
          [headC[0] - 0.09, headC[1] + 0.07],
        ]
      : [
          [headC[0] - 0.11, headC[1] + 0.02],
          [headC[0] - 0.1, headC[1] - 0.09],
          [headC[0] + 0.07, headC[1] - 0.1],
          [headC[0] + 0.105, headC[1] - 0.05],
          [headC[0] + 0.11, headC[1] - 0.02],
          [headC[0] + 0.14, headC[1] + 0.025],
          [headC[0] + 0.115, headC[1] + 0.045],
          [headC[0] + 0.105, headC[1] + 0.08],
          [headC[0] + 0.095, headC[1] + 0.115],
          [headC[0] + 0.04, headC[1] + 0.14],
          [headC[0] - 0.03, headC[1] + 0.13],
        ];
    ctx.fillStyle = ink;
    contour(ctx, spline(face, true, 0.02), lw * 0.75, 602, { top: 1, bottom: 1.2, breaks: 0 });
    ctx.fillStyle = C(JACK_SKIN);
    ctx.fill(smoothPath(face));
    // the cold's colour in his cheeks
    ctx.fillStyle = 'rgba(214,120,110,0.22)';
    ctx.beginPath();
    if (facing) {
      for (const dx of [-0.055, 0.055]) {
        ctx.moveTo(headC[0] + dx + 0.03, headC[1] + 0.045);
        ctx.ellipse(headC[0] + dx, headC[1] + 0.045, 0.03, 0.02, 0, 0, TAU);
      }
    } else ctx.ellipse(headC[0] + 0.045, headC[1] + 0.05, 0.035, 0.024, 0, 0, TAU);
    ctx.fill();
    // the hair: a thick sweep up off the forehead and back over the crown, short at the sides
    const hair: Pt[] = facing
      ? [
          [headC[0] - 0.108, headC[1] - 0.01],
          [headC[0] - 0.122, headC[1] - 0.1],
          [headC[0] - 0.1, headC[1] - 0.175],
          [headC[0] - 0.035, headC[1] - 0.215],
          [headC[0] + 0.05, headC[1] - 0.222],
          [headC[0] + 0.11, headC[1] - 0.19],
          [headC[0] + 0.124, headC[1] - 0.1],
          [headC[0] + 0.108, headC[1] - 0.01],
          [headC[0] + 0.094, headC[1] - 0.085],
          [headC[0] + 0.05, headC[1] - 0.112],
          [headC[0] - 0.01, headC[1] - 0.12],
          [headC[0] - 0.07, headC[1] - 0.108],
          [headC[0] - 0.094, headC[1] - 0.085],
        ]
      : [
          [headC[0] - 0.115, headC[1] + 0.03],
          [headC[0] - 0.135, headC[1] - 0.06],
          [headC[0] - 0.12, headC[1] - 0.15],
          [headC[0] - 0.05, headC[1] - 0.205],
          [headC[0] + 0.04, headC[1] - 0.225],
          [headC[0] + 0.105, headC[1] - 0.2],
          [headC[0] + 0.125, headC[1] - 0.15],
          [headC[0] + 0.1, headC[1] - 0.105],
          [headC[0] + 0.06, headC[1] - 0.098],
          [headC[0] + 0.0, headC[1] - 0.085],
          [headC[0] - 0.035, headC[1] - 0.06],
          [headC[0] - 0.045, headC[1] - 0.0],
          [headC[0] - 0.075, headC[1] + 0.03],
        ];
    ctx.fillStyle = C(HAIR);
    ctx.fill(smoothPath(hair));
    // its waves: a lighter brown lock or two in the sweep, a darker line under it
    ctx.fillStyle = C([118, 86, 60, 0.7]);
    brush(ctx, facing ? [[headC[0] - 0.08, headC[1] - 0.15], [headC[0] - 0.01, headC[1] - 0.2], [headC[0] + 0.08, headC[1] - 0.18]] : [[headC[0] - 0.08, headC[1] - 0.16], [headC[0] + 0.0, headC[1] - 0.2], [headC[0] + 0.09, headC[1] - 0.18]], lw * 0.5, { seed: 603, tin: 0.2, tout: 0.3 });
    ctx.fillStyle = C([34, 22, 14, 0.6]);
    brush(ctx, facing ? [[headC[0] - 0.06, headC[1] - 0.125], [headC[0] + 0.02, headC[1] - 0.14], [headC[0] + 0.085, headC[1] - 0.115]] : [[headC[0] - 0.06, headC[1] - 0.12], [headC[0] + 0.02, headC[1] - 0.135], [headC[0] + 0.085, headC[1] - 0.12]], lw * 0.35, { seed: 606, tin: 0.2, tout: 0.3 });
    // his brow, an eye and the smile, when the camera is not in front of them
    ctx.fillStyle = ink;
    if (!facing && cam < 0.6) {
      brush(ctx, [[headC[0] + 0.03, headC[1] - 0.045], [headC[0] + 0.065, headC[1] - 0.05], [headC[0] + 0.095, headC[1] - 0.043]], lw * 0.45, { seed: 607, tin: 0.2, tout: 0.3 });
      ctx.beginPath();
      ctx.arc(headC[0] + 0.065, headC[1] - 0.012, 0.012, 0, TAU);
      ctx.fill();
      brush(ctx, [[headC[0] + 0.055, headC[1] + 0.078], [headC[0] + 0.085, headC[1] + 0.088], [headC[0] + 0.105, headC[1] + 0.075]], lw * 0.4, { seed: 608, tin: 0.2, tout: 0.2 });
    }
    if (facing && cam < 0.5) {
      for (const dx of [-0.042, 0.042]) {
        brush(ctx, [[headC[0] + dx - 0.022, headC[1] - 0.035], [headC[0] + dx + 0.022, headC[1] - 0.04]], lw * 0.45, { seed: 609, tin: 0.2, tout: 0.2 });
        ctx.beginPath();
        ctx.arc(headC[0] + dx, headC[1] - 0.004, 0.012, 0, TAU);
        ctx.fill();
      }
      // the smile, wide, the teeth showing
      ctx.fillStyle = C([250, 248, 244, 1]);
      ctx.fill(smoothPath([[headC[0] - 0.045, headC[1] + 0.066], [headC[0] + 0.045, headC[1] + 0.066], [headC[0], headC[1] + 0.094]]));
      ctx.fillStyle = ink;
      brush(ctx, [[headC[0] - 0.05, headC[1] + 0.062], [headC[0], headC[1] + 0.098], [headC[0] + 0.05, headC[1] + 0.062]], lw * 0.4, { seed: 604, tin: 0.2, tout: 0.2 });
    }

    // the strap, from his neck to the camera's lug, while it hangs or lies in his lap
    const slack = Math.max(grab, 1 - smooth(cam / 0.6));
    if (slack > 0.05 && !facing) {
      const lug = onCam(D7500.lug[0], D7500.lug[1]);
      ctx.strokeStyle = C([18, 20, 26, 0.85 * slack]);
      ctx.lineWidth = lw * 0.45;
      ctx.beginPath();
      ctx.moveTo(neck[0], neck[1]);
      ctx.quadraticCurveTo((neck[0] + lug[0]) / 2 - 0.03, (neck[1] + lug[1]) / 2 + 0.04, lug[0], lug[1]);
      ctx.stroke();
    }
    // the near arm, his right: the hand round the grip, a finger on the release (turned to the viewer, behind the
    // camera, only the glove at its side; in profile, in front of it)
    const nsh: Pt = [sh[0] - 0.02, sh[1] + 0.04];
    let gripHand: Pt = facing ? [lensAt[0] - 0.13, lensAt[1] + 0.035] : onCam(0.078, 0.05);
    if (grab > 0) gripHand = [lerp(gripHand[0], -1.78, grab), lerp(gripHand[1], S(-1.78, -0.62)[1], grab)];
    const elbowN = ik(nsh, gripHand, 0.36, 0.36, 1);
    const arm = limbOutline([nsh, elbowN, gripHand], [0.07, 0.06, 0.045], [0.075, 0.06, 0.045]);
    const drawArm = () => {
      const armPath = smoothPath(arm);
      ctx.fillStyle = ink;
      contour(ctx, spline(arm, true, 0.03), lw * 0.85, 604, { top: 0.8, bottom: 1.2, breaks: 0.1 });
      const ga = ctx.createLinearGradient(nsh[0], nsh[1], gripHand[0], gripHand[1]);
      ga.addColorStop(0, C(BLACKSUIT));
      ga.addColorStop(0.3, C(BLACKSUIT));
      ga.addColorStop(0.36, C(BLUE));
      ga.addColorStop(1, C(BLUE));
      ctx.fillStyle = ga;
      ctx.fill(armPath);
      // the suit's reflective stripe round the forearm
      ctx.fillStyle = 'rgba(232,236,242,0.85)';
      const sa = [lerp(elbowN[0], gripHand[0], 0.55), lerp(elbowN[1], gripHand[1], 0.55)] as Pt;
      const dx = gripHand[0] - elbowN[0];
      const dy = gripHand[1] - elbowN[1];
      const l = Math.hypot(dx, dy) || 1;
      brush(ctx, [[sa[0] - (dy / l) * 0.05, sa[1] + (dx / l) * 0.05], [sa[0] + (dy / l) * 0.05, sa[1] - (dx / l) * 0.05]], 0.012, { seed: 605, tin: 0.05, tout: 0.05, tremor: 0.1 });
      // the glove round the grip
      ctx.fillStyle = C([30, 32, 38, 1]);
      ctx.beginPath();
      ctx.ellipse(gripHand[0], gripHand[1], 0.042, 0.048, facing ? 0 : camA, 0, TAU);
      ctx.fill();
    };
    if (facing) drawArm();
    // the camera: his Nikon D7500 (D7500_SIDE, D7500_FRONT); its shutter's blades close and open as it fires
    const sk = j.shutter >= 0 ? 1 - Math.sin(Math.PI * clamp01(j.shutter / 0.14)) : 1;
    ctx.save();
    if (facing) {
      ctx.translate(lensAt[0], lensAt[1]);
      // (a size up turned to the viewer, so its lens and gold ring read over his face)
      ctx.scale(1.22, 1.22);
      drawD7500Front(ctx, C, lw / 1.22, sk);
      // the click: short ticks round the camera, fading
      if (j.shutter >= 0 && j.shutter < 0.45) {
        const k = j.shutter / 0.45;
        ctx.fillStyle = css(INK, [242, 245, 248, 1], 0, 1 - k);
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI / 2 + (i - 2) * 0.55;
          const r0 = 0.2 + 0.06 * k;
          brush(ctx, [[Math.cos(a) * r0 - 0.02, Math.sin(a) * r0 - 0.03], [Math.cos(a) * (r0 + 0.07) - 0.02, Math.sin(a) * (r0 + 0.07) - 0.03]], lw * 0.5, { seed: 610 + i, tin: 0.2, tout: 0.3 });
        }
      }
    } else {
      ctx.translate(camAt[0], camAt[1]);
      ctx.rotate(camA);
      drawD7500Side(ctx, C, lw);
    }
    ctx.restore();
    this.lens = lensAt;

    if (!facing) drawArm();

    const box: Pt[] = facing
      ? [[lensAt[0] - 0.2, lensAt[1] - 0.1], [lensAt[0] + 0.1, lensAt[1] - 0.1], [lensAt[0] + 0.1, lensAt[1] + 0.08], [lensAt[0] - 0.2, lensAt[1] + 0.08]]
      : [onCam(-0.02, -0.06), onCam(0.28, -0.06), onCam(0.28, 0.13), onCam(-0.02, 0.13)];
    const all: Pt[][] = [body, face, hair, arm, box];
    this.jackBox = boxOf(all);
    const hit = new Path2D();
    for (const p of all) hit.addPath(smoothPath(p));
    this.jackHit = hit;
    void t;
  }
}

// ---- Jack's camera, the Nikon D7500 with the AF-S DX NIKKOR 18-300mm f/3.5-5.6G ED VR (the lens his D7500 frames at
// Abisko carry, EXIF "18.0-300.0 mm f/3.5-5.6", at 18 mm) ----
// Drawn from the photographer figure's measured outlines (pipeline/photographer_kit.py on claude/photographer-figure-
// 3aec38: Nikon's published 135.5 x 104 x 72.5 mm, the shell's outlines fitted to Wikimedia Commons photographs of the
// D7500, the 18-300's lathe profile, 83 x 120 mm), in millimetres in the camera's own frame (origin at the eyecup's
// rear face, z forward along the lens, y up, x toward the photographer's left), scaled to the drawing at MM units a
// millimetre (a little over life against his head, so it reads at the strip's size).
const MM = 0.0014;
const AX_Y = -36.2;
/** the lens's radius by its length from the F-mount flange at z = 65 mm (the 18-300 at 18 mm, no hood) */
const LENS_R: [number, number][] = [[0, 31.4], [1, 32.2], [8, 35], [14, 38.8], [19.8, 41.5], [33, 41.5], [33.6, 41], [48.5, 41], [49.2, 41.3], [58, 41.3], [58.6, 41.5], [108, 41.5], [108.8, 40.6], [113.5, 40.6], [114.5, 40], [119.2, 40], [120, 39.2]];
const FLANGE = 65;
/** in the drawing's units, camera-local (x forward, y down): where the lens's front glass is, the lens axis's height,
 * the strap's lug */
const D7500 = { lensFront: (FLANGE + 120) * MM, axis: -AX_Y * MM, lug: [18 * MM, 8.6 * MM] as Pt };
const sideP = (z: number, y: number): Pt => [z * MM, -y * MM];

/** The side it is seen from in the sled (the grip side, his right): eyecup, the prism's hump and flash, the cowl over
 *  the mount, the long zoom with its two ribbed rings and the gold ring, the grip's front with its red stripe. */
function drawD7500Side(ctx: CanvasRenderingContext2D, C: (c: RGBA, a?: number, fade?: number) => string, lw: number) {
  const top = LENS_R.map(([h, r]) => sideP(FLANGE + h, AX_Y + r));
  const bot = LENS_R.map(([h, r]) => sideP(FLANGE + h, AX_Y - r)).reverse();
  // the lens: the barrel, then its rings
  ctx.fillStyle = C([20, 21, 25, 1]);
  ctx.beginPath();
  ctx.moveTo(...sideP(FLANGE + 6, AX_Y + 34));
  for (const p of top) if (p[0] > (FLANGE + 6) * MM) ctx.lineTo(...p);
  for (const p of bot) if (p[0] > (FLANGE + 6) * MM) ctx.lineTo(...p);
  ctx.closePath();
  ctx.fill();
  // the zoom ring (58.6 to 108 mm) and the focus ring (19.8 to 33): ribbed rubber, a shade darker, its ribs lit
  for (const [h0, h1, n] of [[58.6, 108, 9], [19.8, 33, 3]] as [number, number, number][]) {
    ctx.fillStyle = C([12, 12, 14, 1]);
    ctx.fillRect(...sideP(FLANGE + h0, AX_Y + 41.5), (h1 - h0) * MM, 83 * MM);
    ctx.fillStyle = 'rgba(170,180,200,0.22)';
    for (let i = 0; i < n; i++) {
      const z = FLANGE + h0 + ((i + 0.5) * (h1 - h0)) / n;
      ctx.fillRect(...sideP(z, AX_Y + 40.5), lw * 0.35, 81 * MM);
    }
  }
  // the gold ring by the front, and the front ring
  ctx.fillStyle = C([201, 162, 71, 1]);
  ctx.fillRect(...sideP(FLANGE + 113.6, AX_Y + 40.6), 1.4 * MM, 81.2 * MM);
  ctx.fillStyle = 'rgba(190,200,220,0.35)';
  ctx.fillRect(...sideP(FLANGE + 119.2, AX_Y + 39), 0.8 * MM, 78 * MM);
  // the light along the barrel's top
  ctx.fillStyle = 'rgba(200,212,232,0.2)';
  ctx.fillRect(...sideP(FLANGE + 20, AX_Y + 40), 98 * MM, 9 * MM);
  // the body: the eyecup, the back, the hump of the prism and its flash, the cowl down to the lens, the grip's front
  // and the base
  const body: [number, number][] = [
    [0, -9], [0, 10.4], [4.5, 10.4], [5, 12.8], [7, 18], [9, 21.6], [11.5, 23.4], [14, 23.8], [66, 23.8], [71.5, 23], [74.3, 21.2],
    [76.7, 14], [77.2, 12.2], [76, 11], [74.6, 8.5], [72.5, 4], [70, 1], [66, -2], [66, -70], [71.5, -76], [68.5, -79], [64, -80.5],
    [6, -80.5], [3.5, -78], [3.5, -12],
  ];
  ctx.fillStyle = C([26, 27, 31, 1]);
  ctx.beginPath();
  body.forEach(([z, y], i) => (i ? ctx.lineTo(...sideP(z, y)) : ctx.moveTo(...sideP(z, y))));
  ctx.closePath();
  ctx.fill();
  // the grip, nearest us: its rubber from the body's middle to its rounded front (GRIP_ZF), over the lens's root
  const grip: [number, number][] = [
    [34, 6], [60, 8.6], [66, 6], [69.8, 3.5], [72.6, 0], [74.6, -5], [75.8, -12], [75.8, -25], [75.2, -45], [74, -65], [71.5, -76], [68.5, -79],
    [64, -80.5], [34, -80.5],
  ];
  ctx.fillStyle = C([17, 17, 19, 1]);
  ctx.beginPath();
  grip.forEach(([z, y], i) => (i ? ctx.lineTo(...sideP(z, y)) : ctx.moveTo(...sideP(z, y))));
  ctx.closePath();
  ctx.fill();
  // the grip's lit front edge and its red stripe (Nikon's red mark wrapped round the grip's curve, 9 to 23 mm down)
  ctx.strokeStyle = 'rgba(160,172,196,0.32)';
  ctx.lineWidth = lw * 0.4;
  ctx.beginPath();
  ctx.moveTo(...sideP(72.6, 0));
  ctx.quadraticCurveTo(...sideP(76.4, -20), ...sideP(74, -65));
  ctx.stroke();
  ctx.strokeStyle = C([196, 44, 48, 1]);
  ctx.lineWidth = lw * 0.75;
  ctx.beginPath();
  ctx.moveTo(...sideP(75.4, -9));
  ctx.lineTo(...sideP(75.9, -23));
  ctx.stroke();
  // the prism's top, lit; the shutter release on the grip's top, its silver collar; the eyecup's rubber; the lug
  ctx.fillStyle = 'rgba(200,212,232,0.26)';
  ctx.fillRect(...sideP(14, 23.8), 52 * MM, 2.4 * MM);
  ctx.fillStyle = C([150, 154, 162, 1]);
  ctx.fillRect(...sideP(53, 11.2), 9 * MM, 2.6 * MM);
  ctx.fillStyle = C([30, 31, 35, 1]);
  ctx.fillRect(...sideP(54.5, 13.6), 6 * MM, 2.4 * MM);
  ctx.fillStyle = C([12, 12, 14, 1]);
  ctx.fillRect(...sideP(0, 10.4), 10.5 * MM, 19.4 * MM);
  ctx.fillStyle = 'rgba(160,170,190,0.5)';
  ctx.beginPath();
  ctx.arc(...sideP(D7500_LUG[0], D7500_LUG[1]), 1.8 * MM, 0, TAU);
  ctx.fill();
}
const D7500_LUG: [number, number] = [18, -8.6];

/** Turned to the viewer: the front, the grip on our left (his right), the hump with the flash and "Nikon" on its
 *  plate, the 18-300's face round the lens axis (its gold ring, the glass and its colour), the red stripe, the badge.
 *  Origin: the lens axis. `sk`: the glass's aperture, 1 open, smaller while the shutter's blades close. */
function drawD7500Front(ctx: CanvasRenderingContext2D, C: (c: RGBA, a?: number, fade?: number) => string, lw: number, sk: number) {
  const fp = (x: number, y: number): Pt => [x * MM, -(y - AX_Y) * MM];
  const outline: [number, number][] = [
    [-76, 7.6], [-81.6, 0], [-82.6, -20], [-82, -60], [-80, -76], [-75, -80.5], [49, -80.5], [53.9, -76], [53.9, -10], [48.5, -5],
    [48.5, 7.6], [21.6, 7.6], [18.4, 23.8], [-18.4, 23.8], [-21.6, 7.6],
  ];
  ctx.fillStyle = C([26, 27, 31, 1]);
  ctx.beginPath();
  outline.forEach(([x, y], i) => (i ? ctx.lineTo(...fp(x, y)) : ctx.moveTo(...fp(x, y))));
  ctx.closePath();
  ctx.fill();
  // the grip's rubber (our left), the release on its top, the mode dial on the left shoulder
  ctx.fillStyle = C([17, 17, 19, 1]);
  ctx.beginPath();
  ([[-76, 7.6], [-81.6, 0], [-82.6, -20], [-82, -60], [-80, -76], [-75, -80.5], [-48, -80.5], [-46, 4]] as [number, number][]).forEach(([x, y], i) => (i ? ctx.lineTo(...fp(x, y)) : ctx.moveTo(...fp(x, y))));
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = C([150, 154, 162, 1]);
  ctx.fillRect(...fp(-68, 11), 11 * MM, 3.4 * MM);
  ctx.fillStyle = C([30, 31, 35, 1]);
  ctx.fillRect(...fp(46, 13.5), -18 * MM, 6 * MM);
  // the red stripe, high on the grip's front
  ctx.strokeStyle = C([196, 44, 48, 1]);
  ctx.lineWidth = lw * 0.75;
  ctx.beginPath();
  ctx.moveTo(...fp(-80.5, -12));
  ctx.quadraticCurveTo(...fp(-70, -9), ...fp(-58, -14));
  ctx.stroke();
  // the prism's plate and "Nikon" on it (a line of white at this size), the flash's lit top, the badge
  ctx.fillStyle = 'rgba(200,212,232,0.26)';
  ctx.fillRect(...fp(-18.4, 23.8), 36.8 * MM, 2.2 * MM);
  ctx.fillStyle = C([236, 238, 242, 1]);
  ctx.fillRect(...fp(-11, 17.2), 22 * MM, 3.6 * MM);
  ctx.fillStyle = 'rgba(236,238,242,0.75)';
  ctx.fillRect(...fp(37.5, -12.7), 13 * MM, 2.4 * MM);
  // the lens's face: the barrel's rim, the gold ring, the glass with its colour and a glint
  const R = (r: number) => r * MM;
  ctx.fillStyle = C([20, 21, 25, 1]);
  ctx.beginPath();
  ctx.arc(0, 0, R(41.5), 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(170,180,200,0.35)';
  ctx.lineWidth = lw * 0.4;
  ctx.beginPath();
  ctx.arc(0, 0, R(40.4), 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = C([201, 162, 71, 1]);
  ctx.lineWidth = lw * 0.45;
  ctx.beginPath();
  ctx.arc(0, 0, R(38.2), 0, TAU);
  ctx.stroke();
  ctx.fillStyle = C([10, 12, 18, 1]);
  ctx.beginPath();
  ctx.arc(0, 0, R(35.5), 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(110,140,200,0.8)';
  ctx.beginPath();
  ctx.arc(0, 0, R(24) * sk, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(150,110,190,0.55)';
  ctx.beginPath();
  ctx.arc(R(6) * sk, R(5) * sk, R(11) * sk, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(-R(10), -R(10), R(5) * sk, 0, TAU);
  ctx.fill();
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
