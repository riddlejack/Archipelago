// The section as painted, for the passage "Between the two shells" (_climb.ts): tone first (the sky, the stone seen
// beyond in daylight, the dark air inside, the gold of the inner shell, the cut masonry), then line in three weights
// over it. Everything is set out in metres (y up) and drawn under a transform, so a strip of the drawing at any size
// is the same drawing. The geometry is _climb-section.ts's (Letarouilly's plates); the stairs are _climb-route.ts's.
import { DRUM, LANTERN, OUTER_SHELL } from './_climb-data';
import { CUT_COPIES, D2R, buildInk, innerFace, intrados, pairs, ruleFlat, smooth, type Ink, type Pt } from './_climb-section';
import { OUTER_IN, ROOF, SHELLS_FOOT, STAIR_ARC, TOP_LANDING, stairArt, type StairArt } from './_climb-route';

/** The ground where nothing is drawn, and the inks. */
export const GROUND = 'rgb(13 8 6)';
const IVORY = '232 222 204';
const GOLD = '214 168 108';

export interface Painted {
  ink: Ink;
  cut: Path2D;
  air: Path2D;
  shell: Path2D;
  voids: Path2D;
  beyond: Path2D;
  roofs: Path2D;
  windows: Path2D;
  glazing: Path2D;
  reveal: Path2D;
  hatch: Path2D;
  art: StairArt;
  shafts: Path2D;
  shaftLines: Path2D;
  treadsFar: Path2D;
  treadsNear: Path2D;
  teeth: Path2D;
  teethFill: Path2D;
}

const poly = (p: Path2D, ps: Pt[], close = true) => {
  if (!ps.length) return;
  p.moveTo(ps[0][0], ps[0][1]);
  for (let i = 1; i < ps.length; i++) p.lineTo(ps[i][0], ps[i][1]);
  if (close) p.closePath();
};
const both = (p: Path2D, ps: Pt[]) => {
  poly(p, ps);
  poly(p, ps.map(([x, y]) => [-x, y] as Pt));
};
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const arcPts = (c: { cx: number; cy: number; r: number }, y0: number, y1: number, n = 60): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const y = y0 + ((y1 - y0) * i) / n;
    out.push([c.cx + Math.sqrt(Math.max(0, c.r ** 2 - (y - c.cy) ** 2)), y]);
  }
  return out;
};

export function buildPainted(): Painted {
  const ink = buildInk();
  // the cut
  const cut = new Path2D();
  for (const [o, s] of CUT_COPIES) for (const ps of ruleFlat(o, s, 0.04)) poly(cut, ps);
  // the air inside: the crossing and the arms under the vaults; the drum and the dome; the eye and the lantern
  const air = new Path2D();
  poly(air, rect(-60, -10, 60, 46.2));
  const side: Pt[] = [];
  for (let y = 46; y <= DRUM.eye.y; y += 0.25) side.push([y < 80.78 ? innerFace(y, 21.1) : intrados(y), y]);
  side.push([DRUM.eye.r, DRUM.eye.y], [DRUM.eye.r, LANTERN.panel], [LANTERN.r, LANTERN.panel], [LANTERN.r, LANTERN.entablature[1]]);
  for (let a = 0; a <= 90; a += 6) side.push([3.356 * Math.cos(a * D2R), 114.425 + 3.356 * Math.sin(a * D2R)]);
  poly(air, [...side, ...side.slice().reverse().map(([x, y]) => [-x, y] as Pt)]);
  // the inner shell seen from inside: the gold ground of its mosaics
  const shell = new Path2D();
  const dome: Pt[] = [];
  for (let y = DRUM.attic.top; y <= DRUM.eye.y; y += 0.25) dome.push([intrados(y), y]);
  poly(shell, [...dome, ...dome.slice().reverse().map(([x, y]) => [-x, y] as Pt)]);
  // the voids in the cut that are not the church's air: between the shells, the passage through the footing
  const voids = new Path2D();
  both(voids, [...arcPts(STAIR_ARC, SHELLS_FOOT - 0.3, TOP_LANDING), [3.6, TOP_LANDING], [3.6, 105.5], [8.42, 104.6], [11.62, 102.9], [13.2, 101.9], ...arcPts(OUTER_IN, 101.8, SHELLS_FOOT - 0.3).map(([x, y]) => [x + 0.2, y] as Pt)]);
  both(voids, rect(20.9, 51.8, 29.9, 56.2));
  // stone seen beyond the cut, in daylight: the dome's ribs, the drum and its buttresses, the lantern, the spire
  const beyond = new Path2D();
  const rib = smooth(pairs(OUTER_SHELL.rib));
  both(beyond, [...rib, [25.6, 79.4], [25.6, 47], [0, 47], [0, 106]]);
  const O = DRUM.outside;
  both(beyond, rect(24.7, O.base - 1.6, O.projection - 0.4, O.cornice));
  both(beyond, rect(24.7, O.cornice, O.projection, O.top));
  both(beyond, rect(24.7, O.top, O.atticProjection, O.atticTop));
  poly(beyond, rect(-LANTERN.order.projection, 106.5, LANTERN.order.projection, LANTERN.order.cornice));
  poly(beyond, rect(-7.6, 106.5, 7.6, LANTERN.balustrade.top));
  poly(beyond, [[-4.4, LANTERN.order.cornice], [4.4, LANTERN.order.cornice], [4.4, 118.6], [2.7, 119.2], [2.1, 120.3], [0.72, 125.15], [0.42, 127.7], [-0.42, 127.7], [-0.72, 125.15], [-2.1, 120.3], [-2.7, 119.2], [-4.4, 118.6]]);
  const ball: Pt[] = [];
  for (let a = 0; a < 360; a += 10) ball.push([LANTERN.ball.r * Math.cos(a * D2R), LANTERN.ball.y + LANTERN.ball.r * Math.sin(a * D2R)]);
  poly(beyond, ball);
  poly(beyond, rect(-0.09, 130.5, 0.09, 132.75));
  // the roofs beyond, either side
  const roofs = new Path2D();
  both(roofs, rect(29.5, 44, 60, 48.6));
  // daylight: the far windows of the drum and of the lantern
  const windows = new Path2D();
  const glazing = new Path2D();
  const R = DRUM.order.r;
  for (let j = 1; j < 8; j++) {
    const pw = 22.5 * j;
    const a = (DRUM.window.openHalf / R) / D2R;
    poly(windows, rect(R * Math.cos((pw + a) * D2R), DRUM.window.sill, R * Math.cos((pw - a) * D2R), DRUM.window.head));
    // the glazing's bars: a mullion and three transoms
    poly(glazing, [[R * Math.cos(pw * D2R), DRUM.window.sill], [R * Math.cos(pw * D2R), DRUM.window.head]], false);
    for (const f of [0.25, 0.5, 0.75]) {
      const y = DRUM.window.sill + (DRUM.window.head - DRUM.window.sill) * f;
      poly(glazing, [[R * Math.cos((pw + a) * D2R), y], [R * Math.cos((pw - a) * D2R), y]], false);
    }
    const b = 0.55 / LANTERN.r / D2R;
    const xa = LANTERN.r * Math.cos((pw - b) * D2R);
    const xb = LANTERN.r * Math.cos((pw + b) * D2R);
    const top = LANTERN.window[1] - 0.6;
    const ps: Pt[] = [[xa, LANTERN.window[0] + 0.2], [xa, top]];
    for (let i = 0; i <= 10; i++) ps.push([xa + ((xb - xa) * i) / 10, top + 0.5 * Math.sin((Math.PI * i) / 10)]);
    ps.push([xb, LANTERN.window[0] + 0.2]);
    poly(windows, ps);
  }
  // the window the section passes through: its far reveal, in daylight from outside
  const reveal = new Path2D();
  both(reveal, rect(21.7, 60.4, 24.7, 67));
  // the engraver's hatching over the cut
  const hatch = new Path2D();
  for (let c = -80; c < 200; c += 0.34) {
    hatch.moveTo(-50, c + 50);
    hatch.lineTo(50, c - 50);
  }
  // the stairs
  const art = stairArt();
  const shafts = new Path2D();
  const shaftLines = new Path2D();
  const treadsFar = new Path2D();
  const treadsNear = new Path2D();
  for (const s of art.shafts) {
    poly(shafts, s.outline);
    for (const w of [...s.walls, ...s.newel]) poly(shaftLines, w, false);
    for (const [x0, y0, x1, y1] of s.far) poly(treadsFar, [[x0, y0], [x1, y1]], false);
    for (const [x0, y0, x1, y1] of s.near) poly(treadsNear, [[x0, y0], [x1, y1]], false);
  }
  for (const d of art.doors) poly(shafts, rect(d[0], d[1], d[2], d[3]));
  const teeth = new Path2D();
  poly(teeth, art.teeth, false);
  poly(teeth, art.roofSteps, false);
  const teethFill = new Path2D();
  poly(teethFill, [...art.roofSteps, [art.roofSteps[art.roofSteps.length - 1][0], ROOF]]);
  return { ink, cut, air, shell, voids, beyond, roofs, windows, glazing, reveal, hatch, art, shafts, shaftLines, treadsFar, treadsNear, teeth, teethFill };
}

/** A box of the drawing (metres) in which the far wall's lines are left out, fading over `feather` round it. */
export interface Quiet { x0: number; y0: number; x1: number; y1: number; feather: number }

/** A small repeatable noise for the sky's cloud. */
const hash = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * Paint the section. `ctx` is already transformed so that metres (x east of the axis, y up) land on the page; `px` is
 * one CSS pixel in metres. `yLo`, `yHi`: the heights this strip covers (for the sky's cloud, drawn only where seen).
 */
export function paintSection(ctx: CanvasRenderingContext2D, P: Painted, px: number, xLo: number, xHi: number, yLo: number, yHi: number, yBot: number, yTop: number, quiets: Quiet[] = []) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // the sky at noon on 14 April 2025: a full overcast (his two frames from the top show it), kept low in the drawing's
  // dark key, a little lighter toward the east and toward the roofs
  const sky = ctx.createLinearGradient(0, yTop, 0, 44);
  sky.addColorStop(0, 'rgb(56 63 74)');
  sky.addColorStop(0.55, 'rgb(72 79 88)');
  sky.addColorStop(1, 'rgb(96 100 104)');
  ctx.fillStyle = sky;
  ctx.fillRect(xLo, yLo, xHi - xLo, yHi - yLo);
  // cloud: broad soft lights and darks, drifting nowhere
  for (let i = 0; i < 46; i++) {
    const cx = -20 + hash(i) * 62;
    const cy = 50 + hash(i + 50) * (yTop - 46);
    const r = 5 + hash(i + 100) * 11;
    if (cy + r < yLo || cy - r > yHi) continue;
    const light = hash(i + 150) > 0.42;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(2.2, 0.62);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, light ? 'rgba(150,156,162,0.14)' : 'rgba(30,34,42,0.15)');
    g.addColorStop(1, light ? 'rgba(150,156,162,0)' : 'rgba(30,34,42,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 7);
    ctx.fill();
    ctx.restore();
  }
  // stone beyond, in the overcast's even light: lighter up the dome's shoulder
  const stone = ctx.createLinearGradient(0, 47, 0, 128);
  stone.addColorStop(0, 'rgb(52 47 42)');
  stone.addColorStop(0.5, 'rgb(62 57 52)');
  stone.addColorStop(1, 'rgb(74 70 66)');
  ctx.fillStyle = stone;
  ctx.fill(P.beyond);
  ctx.fillStyle = 'rgb(46 41 36)';
  ctx.fill(P.roofs);
  // the air inside: near black, warm
  const dark = ctx.createLinearGradient(0, yBot, 0, 118);
  dark.addColorStop(0, 'rgb(27 17 11)');
  dark.addColorStop(0.45, 'rgb(20 12 8)');
  dark.addColorStop(1, 'rgb(15 10 7)');
  ctx.fillStyle = dark;
  ctx.fill(P.air);
  // the inner shell: the gold ground of the mosaics, brightest on the west and north-west, where the windows' light falls
  const gold = ctx.createRadialGradient(2, 88, 2, 2, 84, 34);
  gold.addColorStop(0, 'rgba(126,88,40,0.62)');
  gold.addColorStop(0.5, 'rgba(92,60,26,0.46)');
  gold.addColorStop(1, 'rgba(52,32,14,0.3)');
  ctx.fillStyle = gold;
  ctx.fill(P.shell);
  // the drum's far wall catches the windows' light: a soft lift between the pedestal and the attic
  const lift = ctx.createLinearGradient(0, DRUM.gallery, 0, DRUM.attic.top);
  lift.addColorStop(0, 'rgba(120,96,70,0)');
  lift.addColorStop(0.5, 'rgba(120,96,70,0.2)');
  lift.addColorStop(1, 'rgba(120,96,70,0.05)');
  ctx.fillStyle = lift;
  ctx.fillRect(-21.3, DRUM.gallery, 42.6, DRUM.attic.top - DRUM.gallery);
  // daylight
  // daylight in the far windows: the overcast, brighter low in each opening where the sky is nearer the sun's side
  const day = ctx.createLinearGradient(0, 61.2, 0, 66.5);
  day.addColorStop(0, 'rgb(214 216 210)');
  day.addColorStop(1, 'rgb(158 166 172)');
  // (no far window is lit inside a quiet box: the rail's words stand there, and daylight would put them out)
  ctx.save();
  if (quiets.length) {
    const keep = new Path2D();
    keep.rect(xLo - 1, yLo - 1, xHi - xLo + 2, yHi - yLo + 2);
    for (const q of quiets) keep.rect(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0);
    ctx.clip(keep, 'evenodd');
  }
  ctx.fillStyle = day;
  ctx.fill(P.windows);
  ctx.strokeStyle = 'rgb(60 52 44 / 0.9)';
  ctx.lineWidth = 1.6 * px;
  ctx.stroke(P.glazing);
  ctx.restore();
  ctx.fillStyle = 'rgb(11 7 5)';
  ctx.fill(P.voids);
  for (const s of [1, -1]) {
    const g = ctx.createLinearGradient(s * 21.7, 0, s * 24.7, 0);
    g.addColorStop(0, 'rgb(86 76 64)');
    g.addColorStop(1, 'rgb(168 168 162)');
    ctx.fillStyle = g;
    ctx.fillRect(s > 0 ? 21.7 : -24.7, 60.4, 3.0, 6.6);
  }
  // line: the elevation beyond, three weights. The gold catches more where the light is.
  const farLines = (c: CanvasRenderingContext2D) => {
    const orn = c.createRadialGradient(-4, 78, 4, 0, 78, 50);
    orn.addColorStop(0, `rgb(${GOLD} / 0.95)`);
    orn.addColorStop(0.45, `rgb(${GOLD} / 0.62)`);
    orn.addColorStop(1, `rgb(${GOLD} / 0.42)`);
    c.strokeStyle = orn;
    c.lineWidth = 0.7 * px;
    c.stroke(P.ink.d.orn);
    c.strokeStyle = `rgb(${IVORY} / 0.4)`;
    c.lineWidth = 0.75 * px;
    c.stroke(P.ink.d.fine);
    c.strokeStyle = `rgb(${IVORY} / 0.72)`;
    c.lineWidth = 1.05 * px;
    c.stroke(P.ink.d.elev);
  };
  const here = quiets.filter((q) => q.x1 + q.feather > xLo && q.x0 - q.feather < xHi && q.y1 + q.feather > yLo && q.y0 - q.feather < yHi);
  if (here.length) {
    // where words stand on the far wall its lines are left out, fading over `feather`: drawn on a sheet of their own,
    // rubbed out there with a soft-edged shape, and laid on the tone (nothing is put behind the words)
    const cv = document.createElement('canvas');
    cv.width = ctx.canvas.width;
    cv.height = ctx.canvas.height;
    const c = cv.getContext('2d')!;
    c.setTransform(ctx.getTransform());
    c.lineJoin = 'round';
    c.lineCap = 'round';
    farLines(c);
    c.globalCompositeOperation = 'destination-out';
    // nested boxes, each rubbing a little more: full inside the words' box, nothing at the feather's edge
    const N = 12;
    for (const quiet of here) {
      for (let i = 0; i < N; i++) {
        const g = (quiet.feather * (N - 1 - i)) / (N - 1);
        c.fillStyle = `rgba(0,0,0,${i === N - 1 ? 1 : 0.22})`;
        c.beginPath();
        c.roundRect(quiet.x0 - g, quiet.y0 - g, quiet.x1 - quiet.x0 + 2 * g, quiet.y1 - quiet.y0 + 2 * g, g);
        c.fill();
      }
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cv, 0, 0);
    ctx.restore();
    cv.width = 0;
  } else farLines(ctx);
  // the cut: stone in tone, hatched, the heaviest line, its weight a little uneven as a pen's is
  ctx.fillStyle = 'rgb(70 56 43)';
  ctx.fill(P.cut);
  ctx.save();
  ctx.clip(P.cut);
  ctx.strokeStyle = `rgb(${IVORY} / 0.13)`;
  ctx.lineWidth = 0.6 * px;
  ctx.stroke(P.hatch);
  // the cut's own shade: darker low in each mass, as an inked wash pools
  const wash = ctx.createLinearGradient(0, 47, 0, 126);
  wash.addColorStop(0, 'rgba(20,12,8,0.34)');
  wash.addColorStop(0.5, 'rgba(20,12,8,0.12)');
  wash.addColorStop(1, 'rgba(20,12,8,0)');
  ctx.fillStyle = wash;
  ctx.fillRect(xLo, yLo, xHi - xLo, yHi - yLo);
  ctx.restore();
  ctx.strokeStyle = `rgb(${IVORY} / 0.92)`;
  ctx.lineWidth = 1.5 * px;
  ctx.stroke(P.cut);
  ctx.setLineDash([31 * px, 13 * px, 57 * px, 9 * px, 17 * px, 29 * px, 83 * px, 21 * px]);
  ctx.strokeStyle = `rgb(${IVORY} / 0.55)`;
  ctx.lineWidth = 2.3 * px;
  ctx.stroke(P.cut);
  ctx.setLineDash([]);
  // the stairs: shafts cut away in the masonry, their treads; the steps between the shells and at the roof
  ctx.fillStyle = 'rgb(11 7 5)';
  ctx.fill(P.shafts);
  ctx.fillStyle = 'rgb(70 56 43)';
  ctx.fill(P.teethFill);
  ctx.strokeStyle = `rgb(${GOLD} / 0.34)`;
  ctx.lineWidth = 0.7 * px;
  ctx.stroke(P.treadsFar);
  ctx.strokeStyle = `rgb(${IVORY} / 0.6)`;
  ctx.lineWidth = 0.8 * px;
  ctx.stroke(P.treadsNear);
  ctx.strokeStyle = `rgb(${IVORY} / 0.7)`;
  ctx.lineWidth = 0.9 * px;
  ctx.stroke(P.shaftLines);
  ctx.strokeStyle = `rgb(${IVORY} / 0.92)`;
  ctx.lineWidth = 1.2 * px;
  ctx.stroke(P.teeth);
}

/** The newel of a spiral stair over the figure, when he is on its far side (metres). */
export function paintNewel(ctx: CanvasRenderingContext2D, x: number, y0: number, y1: number, px: number) {
  ctx.fillStyle = 'rgb(11 7 5)';
  ctx.fillRect(x - 0.07, y0, 0.14, y1 - y0);
  ctx.strokeStyle = `rgb(${IVORY} / 0.7)`;
  ctx.lineWidth = 0.9 * px;
  ctx.beginPath();
  ctx.moveTo(x - 0.07, y0);
  ctx.lineTo(x - 0.07, y1);
  ctx.moveTo(x + 0.07, y0);
  ctx.lineTo(x + 0.07, y1);
  ctx.stroke();
}
