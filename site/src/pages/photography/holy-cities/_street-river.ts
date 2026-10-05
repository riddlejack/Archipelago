// The street, Rome: the river at dusk, drawn from frame rome-first-20250413-012 ("The bridge at dusk") and nothing
// else: a pale stone bridge of five round arches on cutwater piers, a balustraded parapet with pale winged figures on
// pedestals over the piers and at the ends, embankment walls with a stair at each end, plane trees in April leaf down
// the right bank, on the left a long pale building with a square tower, a stone pine and a round-crowned tree, lamps
// along the far embankment seen over the parapet, their reflections in still green water, a stony bank with grass at
// the near left. The bridge is not named: Jack has not confirmed which it is. The land and water are painted once in
// daylight tones and darkened by the sky's light for the sun's height; sky, sun, lamps and reflections are drawn
// every frame. Estimated: which way the view faces (the sun is put on the skyline where the frame's sky comes lowest).
import { type Ctx, type Layer, type MakeLayer, type Pt, type RGB, clamp, css, fillPoly, hash, lerp, line, mix, pen, pick, poly, rng, smooth, tone, wobble } from './_street-kit';

/** The picture's horizon (the eye's level: the parapet's line), the waterline, and the lens (frame: 30 mm on DX). */
export const RIVER = { horizon: 452, water: 596, f: 2500, sunsetX: 900 } as const;

const ARCH: readonly [number, number][] = [[330, 112], [640, 122], [980, 130], [1310, 122], [1620, 112]]; // centre x, radius
const ARCH_Y = 602;
const PARAPET = 430, CORNICE = 462;
const BRIDGE_L = 150, BRIDGE_R = 1800;

/** The lamps the frame shows over the parapet and at the bridge's ends, left to right (x, y, size). */
export const RIVER_LAMPS: readonly [number, number, number][] = [
  [388, 446, 0.8], [424, 444, 0.8], [662, 420, 1], [694, 422, 1], [996, 414, 1.1], [1284, 416, 1], [1604, 420, 1], [1632, 421, 0.9], [1812, 424, 0.9], [1900, 440, 0.7],
];

type Stop = [number, RGB, RGB, RGB]; // sun's height, zenith, middle, horizon
// The sky from a low sun to the end of civil dusk. The frame's own sky (a pale grey-blue under thin cloud, warm low
// down) is the stop at -3.5; the others are a clear April evening's order of colours, set by eye: not recorded.
const SKY: Stop[] = [
  [10, [150, 184, 214], [190, 208, 218], [232, 222, 196]],
  [4, [128, 164, 204], [196, 200, 204], [246, 212, 160]],
  [0.5, [104, 138, 188], [204, 184, 178], [250, 184, 118]],
  [-1.5, [84, 112, 166], [176, 150, 160], [240, 158, 112]],
  [-3.5, [60, 82, 132], [112, 116, 150], [200, 150, 136]],
  [-6, [15, 21, 44], [26, 33, 62], [58, 60, 92]],
];
function skyAt(alt: number): [RGB, RGB, RGB] {
  if (alt >= SKY[0][0]) return [SKY[0][1], SKY[0][2], SKY[0][3]];
  for (let i = 1; i < SKY.length; i++) if (alt >= SKY[i][0]) {
    const a = SKY[i - 1], b = SKY[i], t = (a[0] - alt) / (a[0] - b[0]);
    return [mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)];
  }
  const l = SKY[SKY.length - 1];
  return [l[1], l[2], l[3]];
}
/** What the sky's light does to the land and the water under it: the colour they are multiplied by. */
export function riverShade(alt: number): RGB {
  const stops: [number, RGB][] = [[10, [255, 250, 240]], [3, [255, 238, 214]], [0, [236, 204, 184]], [-1.2, [176, 164, 182]], [-3.5, [112, 118, 156]], [-6, [50, 57, 92]]];
  if (alt >= 10) return stops[0][1];
  for (let i = 1; i < stops.length; i++) if (alt >= stops[i][0]) return mix(stops[i - 1][1], stops[i][1], (stops[i - 1][0] - alt) / (stops[i - 1][0] - stops[i][0]));
  return stops[stops.length - 1][1];
}

/** The sun's place in the picture for its height and for its bearing off the bearing it sets at (degrees). */
export const sunAt = (alt: number, offAz: number): Pt => [RIVER.sunsetX + RIVER.f * Math.tan((offAz * Math.PI) / 180), RIVER.horizon - RIVER.f * Math.tan((alt * Math.PI) / 180)];

/** The sky, behind everything already drawn (the caller sets destination-over): gradient, the sun's glow, the disc. */
export function riverSky(ctx: Ctx, alt: number, offAz: number): void {
  const [z, m, h] = skyAt(alt);
  const [sx, sy] = sunAt(alt, offAz);
  // the disc, then the glow round where the sun is or went under, then the sky itself: back to front reversed
  if (alt > -1.2) {
    ctx.beginPath();
    ctx.arc(sx, sy, 15, 0, 6.3);
    ctx.fillStyle = css(mix([255, 250, 226], [255, 206, 140], smooth(6, 0, alt)));
    ctx.fill();
  }
  const k = smooth(-10, -1, alt) * (1 - 0.45 * smooth(2, 10, alt));
  if (k > 0.01) {
    const gy = Math.min(sy, RIVER.horizon + 30);
    const g = ctx.createRadialGradient(sx, gy, 0, sx, gy, 900);
    const c = mix([255, 170, 96], [255, 226, 170], smooth(-2, 6, alt));
    g.addColorStop(0, css(c, 0.8 * k));
    g.addColorStop(0.25, css(c, 0.36 * k));
    g.addColorStop(1, css(c, 0));
    ctx.save();
    ctx.translate(0, gy);
    ctx.scale(1, 0.5);
    ctx.translate(0, -gy);
    ctx.fillStyle = g;
    ctx.fillRect(-200, gy - 1900, 2400, 3800);
    ctx.restore();
  }
  // darker away from the sun, on the left: the rail's column stands there
  const side = ctx.createLinearGradient(0, 0, 900, 0);
  const d = smooth(-2, -6, alt);
  side.addColorStop(0, `rgba(8,12,30,${(0.5 * d).toFixed(3)})`);
  side.addColorStop(1, 'rgba(8,12,30,0)');
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, 900, 620);
  const g = ctx.createLinearGradient(0, 0, 0, 620);
  g.addColorStop(0, css(z));
  g.addColorStop(0.5, css(m));
  g.addColorStop(0.78, css(h));
  g.addColorStop(1, css(h));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 2000, 620);
}

const STONE: RGB[] = [[216, 208, 192], [208, 200, 182], [222, 214, 200], [200, 192, 176], [212, 202, 186]];

function crown(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, c: RGB, seed: number): void {
  // a tree's crown in leaf: a scalloped outline of small lobes, a few darker lobes under, lighter ones at the top
  const r = rng(seed);
  const pts: Pt[] = [];
  const n = 22;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, k = 0.86 + 0.2 * r();
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k * (Math.sin(a) > 0 ? 0.7 : 1)]);
  }
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const ox = mx - cx, oy = my - cy, d = Math.hypot(ox, oy) || 1, bulge = 0.16 * Math.min(rx, ry) * (0.6 + r());
    if (i === 0) ctx.moveTo(a[0], a[1]);
    ctx.quadraticCurveTo(mx + (ox / d) * bulge, my + (oy / d) * bulge, b[0], b[1]);
  }
  ctx.closePath();
  ctx.fillStyle = css(c);
  ctx.fill();
  for (let i = 0; i < 9; i++) {
    const a = r() * 6.3, d = Math.sqrt(r()) * 0.7, x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d * 0.8, s = Math.min(rx, ry) * (0.2 + r() * 0.2);
    ctx.beginPath();
    ctx.ellipse(x, y, s * 1.3, s * 0.7, 0, Math.PI, 0);
    ctx.quadraticCurveTo(x, y + s * 0.5, x - s * 1.3, y);
    ctx.fillStyle = css(tone(c, y < cy ? 1.13 : 0.84));
    ctx.fill();
  }
}

/** Paints the land and the water in daylight tones; the sky is left clear. */
export function paintRiver(mk: MakeLayer): Layer {
  const { layer, ctx } = mk(0, 150, 2000, 1050);
  const W = RIVER.water;
  const r = rng(77);

  // --- the left bank: a long pale building with a square tower, a scaffolded block, a low brick wall under them
  fillPoly(ctx, [[0, 372], [470, 372], [470, 470], [0, 470]], css([206, 190, 164]));
  fillPoly(ctx, [[0, 362], [470, 362], [470, 374], [0, 374]], css([180, 164, 140]));
  for (let fl = 0; fl < 3; fl++) for (let x = 14; x < 462; x += 19) fillPoly(ctx, [[x, 386 + fl * 26], [x + 7, 386 + fl * 26], [x + 7, 400 + fl * 26], [x, 400 + fl * 26]], css([112, 102, 96]));
  fillPoly(ctx, [[214, 300], [262, 300], [262, 372], [214, 372]], css([186, 150, 122]));
  fillPoly(ctx, [[208, 292], [268, 292], [268, 302], [208, 302]], css([214, 198, 172]));
  for (let x = 220; x < 258; x += 9) fillPoly(ctx, [[x, 308], [x + 4, 308], [x + 4, 326], [x, 326]], css([96, 84, 78]));
  line(ctx, [238, 292], [238, 246], 1.4, css([70, 66, 64]));
  // the scaffolded block: a grid of poles over sheeting (the frame's left)
  fillPoly(ctx, [[330, 330], [470, 318], [470, 372], [330, 372]], css([176, 190, 200]));
  for (let x = 336; x < 470; x += 11) line(ctx, [x, 330 - (x - 330) * 0.085], [x, 372], 0.8, css([120, 132, 144]));
  for (let y = 338; y < 372; y += 8) line(ctx, [330, y], [470, y - 6], 0.8, css([120, 132, 144]));
  // a stone pine: bare trunk, flat crown
  pen(ctx, [[300, 470], [304, 420], [296, 384]], 5, css([84, 66, 54]), 0.7);
  pen(ctx, [[304, 412], [326, 388]], 3, css([84, 66, 54]), 0.4);
  crown(ctx, 300, 376, 84, 22, [70, 96, 66], 3);
  // a round-crowned tree, in leaf
  crown(ctx, 590, 400, 132, 96, [84, 110, 70], 4);
  crown(ctx, 520, 430, 70, 54, [76, 102, 66], 5);
  // the low brick wall along the left bank's upper road, and the embankment's face under it
  fillPoly(ctx, [[0, 446], [150, 452], [150, 600], [0, 640]], css([188, 176, 158]));
  fillPoly(ctx, [[0, 430], [150, 440], [150, 456], [0, 448]], css([150, 110, 88]));

  // --- the right bank: plane trees in new leaf, the avenue running back, and the far embankment wall
  for (let i = 0; i < 16; i++) {
    const u = i / 15, x = lerp(2030, 930, u), top = lerp(170, 398, Math.pow(u, 0.8)), ry = lerp(150, 34, u);
    crown(ctx, x, top + ry, lerp(150, 46, u), ry, mix([82, 108, 66], [104, 124, 92], u), 20 + i);
  }
  for (let i = 0; i < 9; i++) { const u = i / 8, x = lerp(1960, 1180, u); pen(ctx, [[x, 470], [x - 4, lerp(330, 420, u)]], lerp(8, 3, u), css([70, 60, 52]), 0.6); }
  fillPoly(ctx, [[900, 440], [2000, 404], [2000, 470], [900, 470]], css([86, 106, 70]));
  // distant roofs in the gap of the trees
  fillPoly(ctx, [[760, 418], [900, 414], [930, 440], [760, 446]], css([196, 190, 180]));
  fillPoly(ctx, [[790, 408], [850, 404], [850, 418], [790, 420]], css([170, 150, 130]));

  // --- the water: the sky's own pale green-grey, darker toward the near bank
  const g = ctx.createLinearGradient(0, W, 0, 1200);
  g.addColorStop(0, css([168, 184, 176]));
  g.addColorStop(0.35, css([150, 170, 164]));
  g.addColorStop(1, css([118, 140, 138]));
  ctx.fillStyle = g;
  ctx.fillRect(0, W - 40, 2000, 1200 - W + 40);

  // --- the far bank seen through the arches: a pale quay, its wall
  fillPoly(ctx, [[150, 520], [1800, 520], [1800, 572], [150, 572]], css([150, 160, 140]));
  fillPoly(ctx, [[150, 548], [1800, 548], [1800, 574], [150, 574]], css([190, 184, 168]));

  // --- the bridge: its face of pale stone in courses, the arches cut through it
  ctx.save();
  ctx.beginPath();
  poly(ctx, [[BRIDGE_L, CORNICE], [BRIDGE_R, CORNICE], [BRIDGE_R, W + 2], [BRIDGE_L, W + 2]]);
  for (const [cx, rad] of ARCH) { ctx.moveTo(cx + rad, ARCH_Y); ctx.arc(cx, ARCH_Y, rad, 0, Math.PI, true); ctx.closePath(); }
  ctx.clip('evenodd');
  ctx.fillStyle = css([150, 142, 128]);
  ctx.fillRect(BRIDGE_L, CORNICE, BRIDGE_R - BRIDGE_L, W - CORNICE + 2);
  for (let y = CORNICE; y < W; y += 13) {
    let x = BRIDGE_L - r() * 40;
    while (x < BRIDGE_R) {
      const len = 26 + r() * 40;
      ctx.fillStyle = css(tone(pick(r, STONE), 0.95 + 0.08 * r()));
      ctx.fillRect(x + 0.6, y + 0.6, len - 1.2, 11.8);
      x += len;
    }
  }
  // the weather on it: dark streaks down from the cornice, green at the piers' feet (the frame's staining)
  for (let i = 0; i < 70; i++) {
    const x = BRIDGE_L + r() * (BRIDGE_R - BRIDGE_L), len = 12 + r() * 70;
    pen(ctx, wobble([x, CORNICE + 2], [x + (r() - 0.5) * 6, CORNICE + len], 3, 1.5, r), 1.5 + r() * 3.5, css([150, 140, 122], 0.75), 0.1);
  }
  ctx.restore();
  // each arch's ring of voussoirs and the shade inside it
  for (const [cx, rad] of ARCH) {
    for (let i = 0; i < 20; i++) {
      const a0 = Math.PI + (Math.PI * i) / 20, a1 = Math.PI + (Math.PI * (i + 1)) / 20;
      fillPoly(ctx, [[cx + Math.cos(a0) * rad, ARCH_Y + Math.sin(a0) * rad], [cx + Math.cos(a0) * (rad + 15), ARCH_Y + Math.sin(a0) * (rad + 15)], [cx + Math.cos(a1) * (rad + 15), ARCH_Y + Math.sin(a1) * (rad + 15)], [cx + Math.cos(a1) * rad, ARCH_Y + Math.sin(a1) * rad]], css(tone([224, 216, 202], 0.94 + 0.1 * hash(i, cx))));
    }
    ctx.beginPath(); ctx.arc(cx, ARCH_Y, rad, Math.PI, 0); ctx.lineWidth = 2.2; ctx.strokeStyle = css([110, 102, 92]); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, ARCH_Y, rad + 15, Math.PI, 0); ctx.lineWidth = 1; ctx.strokeStyle = css([140, 132, 118]); ctx.stroke();
    // the soffit's shade: a crescent inside the arch on its left
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, ARCH_Y, rad - 1, Math.PI, 0); ctx.closePath(); ctx.clip();
    ctx.beginPath(); ctx.arc(cx, ARCH_Y, rad, Math.PI, 0); ctx.arc(cx + 20, ARCH_Y + 6, rad, 0, Math.PI, true); ctx.closePath();
    ctx.fillStyle = css([132, 126, 114]); ctx.fill('evenodd');
    ctx.restore();
  }
  // the piers: cutwaters on plinths at the water, weeds on them
  for (let i = 0; i < ARCH.length - 1; i++) {
    const x = (ARCH[i][0] + ARCH[i][1] + ARCH[i + 1][0] - ARCH[i + 1][1]) / 2;
    fillPoly(ctx, [[x - 20, 500], [x + 20, 500], [x + 26, W - 14], [x - 26, W - 14]], css([214, 206, 190]));
    fillPoly(ctx, [[x, 500], [x + 20, 500], [x + 26, W - 14], [x, W - 14]], css([194, 186, 170]));
    pen(ctx, [[x, 500], [x, W - 14]], 1.2, css([150, 142, 128]), 0.8);
    fillPoly(ctx, [[x - 46, W - 14], [x + 46, W - 14], [x + 52, W + 4], [x - 52, W + 4]], css([176, 168, 150]));
    line(ctx, [x - 46, W - 14], [x + 46, W - 14], 1.2, css([118, 110, 98]));
    for (let k = 0; k < 9; k++) { const wx = x - 44 + r() * 88; pen(ctx, [[wx, W - 13], [wx + (r() - 0.5) * 8, W - 22 - r() * 12]], 2.4, css([92, 118, 70]), 0.1); }
  }
  // the cornice and the parapet: a balustrade of small balusters between solid dies
  fillPoly(ctx, [[BRIDGE_L - 30, CORNICE - 6], [BRIDGE_R + 30, CORNICE - 6], [BRIDGE_R + 30, CORNICE + 4], [BRIDGE_L - 30, CORNICE + 4]], css([226, 220, 206]));
  line(ctx, [BRIDGE_L - 30, CORNICE + 4], [BRIDGE_R + 30, CORNICE + 4], 1.4, css([124, 116, 104]));
  fillPoly(ctx, [[BRIDGE_L - 30, PARAPET], [BRIDGE_R + 30, PARAPET], [BRIDGE_R + 30, CORNICE - 6], [BRIDGE_L - 30, CORNICE - 6]], css([208, 200, 186]));
  for (let x = BRIDGE_L - 26; x < BRIDGE_R + 26; x += 7) line(ctx, [x, PARAPET + 6], [x, CORNICE - 9], 2.2, css([150, 142, 130]));
  fillPoly(ctx, [[BRIDGE_L - 30, PARAPET - 2], [BRIDGE_R + 30, PARAPET - 2], [BRIDGE_R + 30, PARAPET + 5], [BRIDGE_L - 30, PARAPET + 5]], css([230, 224, 212]));
  line(ctx, [BRIDGE_L - 30, PARAPET + 5], [BRIDGE_R + 30, PARAPET + 5], 0.9, css([140, 132, 120]));
  // the figures on their pedestals: pale, winged, each standing differently (drawn as the frame shows them: small)
  const figs = [176, 226, 486, 512, 806, 826, 1146, 1466, 1778, 1806];
  figs.forEach((x, i) => {
    fillPoly(ctx, [[x - 8, PARAPET - 26], [x + 8, PARAPET - 26], [x + 9, PARAPET + 4], [x - 9, PARAPET + 4]], css([222, 216, 202]));
    line(ctx, [x - 9, PARAPET - 26], [x + 9, PARAPET - 26], 1, css([150, 142, 128]));
    const lean = (hash(i, 5) - 0.5) * 5, top = PARAPET - 64 - hash(i, 6) * 5;
    fillPoly(ctx, [[x - 6, PARAPET - 26], [x + 6, PARAPET - 26], [x + 4 + lean, top + 10], [x - 4 + lean, top + 10]], css([236, 232, 222]));
    ctx.beginPath(); ctx.arc(x + lean, top + 6, 3.6, 0, 6.3); ctx.fillStyle = css([236, 232, 222]); ctx.fill();
    const side = hash(i, 7) < 0.5 ? -1 : 1;
    pen(ctx, [[x + lean, top + 14], [x + lean + side * 12, top + 4], [x + lean + side * 15, top + 22]], 5, css([228, 224, 212]), 0.2);
    pen(ctx, [[x + lean, top + 16], [x + lean - side * 8, top + 26]], 3, css([228, 224, 212]), 0.3);
    line(ctx, [x + 6, PARAPET - 26], [x + 4 + lean, top + 10], 0.8, css([150, 144, 132]));
  });
  // the lamp posts over the parapet (their lights are drawn every frame)
  for (const [x, y, s] of RIVER_LAMPS) { line(ctx, [x, y + 4], [x, y + 30 * s], 1.4 * s, css([52, 50, 50])); line(ctx, [x - 4 * s, y + 3], [x + 4 * s, y + 3], 1.6 * s, css([52, 50, 50])); }

  // --- the embankment walls at the bridge's ends, each with its stair
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? 0 : BRIDGE_R, x1 = side < 0 ? BRIDGE_L : 2000;
    const out = side < 0 ? x0 : x1, inn = side < 0 ? x1 : x0;
    fillPoly(ctx, [[inn, CORNICE - 4], [out, CORNICE + (side < 0 ? -10 : -24)], [out, side < 0 ? 690 : 640], [inn, W + 4]], css([198, 190, 174]));
    for (let y = CORNICE + 8; y < 640; y += 16) line(ctx, [inn, y], [out, y + (side < 0 ? 4 : -6)], 0.8, css([168, 160, 144]));
    pen(ctx, [[inn - side * 6, W - 6], [inn + side * 104, CORNICE + 10]], 9, css([222, 214, 198]), 0.8);
    pen(ctx, [[inn - side * 6, W], [inn + side * 104, CORNICE + 16]], 1.6, css([128, 120, 106]), 0.8);
    for (let k = 0; k < 14; k++) { const u = k / 14; line(ctx, [inn + side * 104 * u, lerp(W - 2, CORNICE + 14, u)], [inn + side * 104 * u, lerp(W - 2, CORNICE + 14, u) - 7], 0.8, css([150, 142, 128])); }
  }
  // the lower quays at the water's edge
  fillPoly(ctx, [[0, 640], [150, 600], [330, 604], [120, 660], [0, 700]], css([178, 172, 156]));
  fillPoly(ctx, [[2000, 648], [1800, 598], [1640, 602], [1900, 660], [2000, 700]], css([170, 164, 150]));
  line(ctx, [0, 700], [330, 604], 1.6, css([110, 104, 94]));
  line(ctx, [2000, 700], [1640, 602], 1.6, css([110, 104, 94]));

  // --- reflections, drawn as broken strokes: the bridge's face and piers, the arches' light completing their rounds
  const dash = (x: number, y: number, len: number, w: number, c: string) => { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.lineWidth = w; ctx.strokeStyle = c; ctx.lineCap = 'round'; ctx.stroke(); };
  for (let y = W + 6; y < W + 250; y += 5 + (y - W) * 0.03) {
    const d = (y - W) / 250, my = W - (y - W) * 0.92; // the height this row mirrors
    let x = 60 + r() * 30;
    while (x < 1960) {
      const len = (16 + r() * 60) * (1 - d * 0.4);
      const mid = x + len / 2;
      let stone = my > PARAPET - 4 && mid > BRIDGE_L - 20 && mid < BRIDGE_R + 20;
      for (const [cx, rad] of ARCH) if (Math.hypot(mid - cx, my - ARCH_Y) < rad && my < ARCH_Y) stone = false;
      if (stone && r() > d * 0.55) dash(x, y + (r() - 0.5) * 2, len, 2.2 + r() * 2.4, css(mix([206, 200, 184], [150, 166, 158], d * 0.7), 0.9 - d * 0.5));
      x += len + 4 + r() * 22 * (0.4 + d);
    }
  }
  // the trees' dark in the water on the right, the buildings' on the left
  for (let i = 0; i < 300; i++) {
    const u = r(), x = lerp(1010, 2000, Math.sqrt(u)), depth = lerp(40, 330, (x - 1000) / 1000) * (0.3 + 0.7 * r());
    dash(x - 30, W + 8 + depth * r(), 20 + r() * 70, 2 + r() * 3, css([84, 108, 84], 0.5));
  }
  for (let i = 0; i < 110; i++) dash(r() * 520, W + 46 + r() * 150, 20 + r() * 60, 2 + r() * 3, css([176, 170, 152], 0.5));
  // the sky's light lying on the water in long pale strokes
  for (let i = 0; i < 150; i++) { const y = W + 30 + Math.pow(r(), 0.7) * 560; dash(r() * 1960, y, 30 + r() * (60 + (y - W) * 0.35), 1.2 + r() * 1.6, css([214, 226, 220], 0.32)); }

  // --- the near left: a stony bank with tufts of grass
  fillPoly(ctx, [[0, 1040], [90, 1052], [170, 1096], [250, 1160], [262, 1200], [0, 1200]], css([150, 146, 134]));
  for (let i = 0; i < 26; i++) {
    const x = r() * 236, y = 1066 + r() * 130;
    if (y < 1040 + x * 0.55) continue;
    ctx.beginPath(); ctx.ellipse(x, y, 9 + r() * 14, 5 + r() * 6, r() - 0.5, 0, 6.3); ctx.fillStyle = css(tone([176, 172, 160], 0.85 + r() * 0.3)); ctx.fill();
    ctx.lineWidth = 0.9; ctx.strokeStyle = css([104, 100, 92]); ctx.stroke();
  }
  for (const [tx, ty] of [[40, 1046], [150, 1090], [228, 1150], [330, 1010], [396, 1040]] as Pt[]) for (let k = 0; k < 16; k++) pen(ctx, [[tx + (r() - 0.5) * 34, ty + 6], [tx + (r() - 0.5) * 60, ty - 12 - r() * 26]], 2.6, css(tone([98, 132, 70], 0.8 + r() * 0.4)), 0.05);
  void clamp;
  return layer;
}

/** The lamps' light and their trembling reflections: `on` per lamp 0 to 1, `stir` per lamp 0 to 1 (the pointer's). */
export function riverLamps(ctx: Ctx, on: readonly number[], stir: readonly number[], t: number): void {
  const W = RIVER.water;
  ctx.globalCompositeOperation = 'lighter';
  RIVER_LAMPS.forEach(([x, y, s], i) => {
    const k = on[i] ?? 0;
    if (k <= 0.01) return;
    const R = 40 * s;
    const g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, `rgba(255,200,120,${(0.75 * k).toFixed(3)})`);
    g.addColorStop(0.3, `rgba(255,170,90,${(0.24 * k).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - R, y - R, R * 2, R * 2);
    ctx.beginPath(); ctx.arc(x, y, 3.3 * s, 0, 6.3); ctx.fillStyle = `rgba(255,236,190,${k.toFixed(3)})`; ctx.fill();
    // the reflection: a ladder of short strokes under the lamp's mirror point, each sliding on the water
    const my = W + (W - y) * 0.94, d = stir[i] ?? 0;
    for (let j = 0; j < 12; j++) {
      const u = j / 11, yy = my - 34 * s + u * 104 * s + Math.sin(t * 0.9 + j) * 1.2;
      const wob = Math.sin(t * (1.3 + hash(i, j) * 1.4) + j * 1.9 + i) * (2.2 + u * 3.4) + d * Math.sin(t * 7 + j * 2.4 + i) * (10 + 26 * hash(j, i));
      const len = (5 + 9 * Math.sin(Math.PI * clamp(u * 0.9 + 0.05)) + 3 * Math.sin(t * 1.7 + j * 0.8)) * s * (1 - d * 0.45);
      const a = k * (0.34 + 0.5 * Math.sin(Math.PI * clamp(u * 0.9 + 0.05))) * (1 - 0.3 * d);
      ctx.beginPath();
      ctx.moveTo(x + wob - len, yy);
      ctx.lineTo(x + wob + len, yy);
      ctx.lineWidth = 2.6 * s;
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(255,190,112,${a.toFixed(3)})`;
      ctx.stroke();
      if (d > 0.05) { ctx.beginPath(); ctx.moveTo(x - wob * 1.4 - len * 0.4, yy + 3); ctx.lineTo(x - wob * 1.4 + len * 0.4, yy + 3); ctx.strokeStyle = `rgba(255,190,112,${(a * d * 0.7).toFixed(3)})`; ctx.stroke(); }
    }
  });
  ctx.globalCompositeOperation = 'source-over';
}

/** The water's own slow light: pale strokes that drift and come and go, so that the river is never a still picture. */
export function riverShimmer(ctx: Ctx, t: number, k: number, px: number, py: number): void {
  const W = RIVER.water;
  ctx.lineCap = 'round';
  for (let i = 0; i < 130; i++) {
    const y = W + 26 + Math.pow(hash(i, 1), 0.8) * 570, depth = (y - W) / 570;
    const x = ((hash(i, 2) * 2400 + t * (5 + 12 * depth) * (hash(i, 3) < 0.5 ? 1 : -0.6)) % 2400 + 2400) % 2400 - 200;
    let a = (0.5 + 0.5 * Math.sin(t * (0.7 + hash(i, 4)) + i * 2.3)) * k * 0.62;
    const near = Math.hypot(x - px, (y - py) * 2);
    if (near < 240) a = Math.min(0.9, a + (1 - near / 240) * 0.5 * k);
    if (a < 0.02) continue;
    const len = 14 + 60 * depth * hash(i, 5) + 10;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.lineWidth = 1 + 1.6 * depth;
    ctx.strokeStyle = `rgba(186,200,226,${a.toFixed(3)})`;
    ctx.stroke();
  }
}
