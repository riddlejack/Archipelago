// The street, Rome: the river seen looking down from the quay, and the evening's light on it.
//
// What the frame shows ("The bridge at dusk", 13 April): flat grey-green water (118,141,151) under a pale sky
// (197,219,237); the bridge's five arches upside down in it, each pier's reflection a bar and each arch a bay of the
// sky's light between two of them; the parapet lamps as short ladders of orange light below that, broken by the
// water. So the water is painted pale where the sky lies on it (paintWater, in the page), and after dusk the bridge
// is here only as its dark reflection, with the lamps' ladders under it (waterDusk, every frame).
//
// Estimated: that up the page is due west, so the low sun's path on the water leans right of it by the sun's
// bearing less 270 degrees (13 degrees at sunset on 13 April, when the sun bore 283); the bridge's size in the
// water; the lamps' places (one over each pier and each abutment, as the frame has them); the colours after dusk.
import { type Ctx, type Edges, type RGB, RAIL, clamp, css, hash, lerp, mix, noise, smooth } from './_street-kit';

const SKY_WATER: RGB = [152, 176, 190];
const MID_WATER: RGB = [138, 163, 178];
const DAY_WATER: RGB = [170, 186, 152];
const WALL_WATER: RGB = [232, 227, 214];
export const DUSK_WATER: RGB = [30, 47, 72];
const REFLECTION: RGB = [19, 28, 47];
const BANK: RGB = [13, 21, 37];
const LAMP: RGB = [255, 196, 118];

/** The water's own colour at a row: the evening sky's near the quay, the Arno's pale green toward the bank. */
function waterAt(E: Edges, y: number): RGB {
  const a = mix(SKY_WATER, MID_WATER, smooth(E.quay, E.quay + 2 * E.UH, y));
  return mix(a, DAY_WATER, smooth(E.bank - 1.5 * E.UH, E.bank - 0.35 * E.UH, y));
}

function lens(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  ctx.moveTo(x - w / 2, y);
  ctx.quadraticCurveTo(x, y - h, x + w / 2, y);
  ctx.quadraticCurveTo(x, y + h, x - w / 2, y);
}

/** Paints the water for rows y0 to y1 (units): its tone, and the ripples as drawn lines of light and of shade. */
export function paintWater(ctx: Ctx, E: Edges, y0: number, y1: number): void {
  const a = Math.max(y0, E.quay), b = Math.min(y1, E.bank + 80);
  if (b <= a) return;
  for (let y = Math.floor(a / 20) * 20; y < b; y += 20) { ctx.fillStyle = css(waterAt(E, y + 10)); ctx.fillRect(0, y, E.UW, 20.5); }
  // the swell: long shapes of the sky's lighter and deeper tones lying along the water
  for (const dark of [0, 1]) {
    ctx.beginPath();
    for (let r = Math.floor(a / 90) - 1; r <= Math.floor(b / 90) + 1; r++) {
      for (let c = -1; c < E.UW / 520 + 1; c++) {
        if ((hash(r, c, 76) < 0.5 ? 1 : 0) !== dark) continue;
        const w = 320 + 700 * hash(r, c, 77), x = c * 520 + hash(r, c, 78) * 520, y = r * 90 + hash(r, c, 79) * 90;
        if (y < E.quay + 50 || y > E.bank + 10) continue;
        lens(ctx, x, y, w, 9 + 22 * hash(r, c, 80));
      }
    }
    ctx.fillStyle = dark ? 'rgba(96,124,142,0.3)' : 'rgba(214,228,236,0.4)';
    ctx.fill();
  }
  // ripples: long lenses in rows that drift out of step, lighter where the water tilts to the sky, darker where it tilts away
  for (const dark of [0, 1]) {
    ctx.beginPath();
    for (let r = Math.floor(a / 34) - 1; r <= Math.floor(b / 34) + 1; r++) {
      for (let c = -1; c < E.UW / 130 + 1; c++) {
        const h1 = hash(r, c, 81);
        if ((h1 < 0.5 ? 1 : 0) !== dark || hash(r, c, 82) < 0.22) continue;
        const band = noise(c / 5 + r * 0.13, r / 9, 4);
        const w = 40 + 150 * hash(r, c, 83) * (0.4 + band), x = c * 130 + hash(r, c, 84) * 130 + r * 17, y = r * 34 + hash(r, c, 85) * 34;
        if (y < E.quay + 30 || y > E.bank + 30) continue;
        lens(ctx, x, y, w, 1.5 + 2.6 * hash(r, c, 86));
      }
    }
    ctx.fillStyle = dark ? 'rgba(84,112,130,0.4)' : 'rgba(255,255,255,0.62)';
    ctx.fill();
  }
  // the near bank's wall in the water, down the left side as the frame has the banks: pale travertine by day
  ctx.beginPath();
  ctx.moveTo(-10, a);
  for (let y = a; y <= b + 8; y += 8) ctx.lineTo(wallEdge(y, 0), y);
  ctx.lineTo(-10, b + 8);
  ctx.closePath();
  ctx.fillStyle = css(WALL_WATER);
  ctx.fill();
  for (const dark of [0, 1]) {
    ctx.beginPath();
    for (let r = Math.floor(a / 30) - 1; r <= Math.floor(b / 30) + 1; r++) for (let c = 0; c < 4; c++) {
      if ((hash(r, c, 87) < 0.5 ? 1 : 0) !== dark || hash(r, c, 88) < 0.3) continue;
      const y = r * 30 + hash(r, c, 89) * 30;
      if (y < E.quay + 30 || y > E.bank + 20) continue;
      lens(ctx, c * 110 + hash(r, c, 90) * 110, y, 50 + 110 * hash(r, c, 75), 1.6 + 2 * hash(r, c, 74));
    }
    ctx.fillStyle = dark ? 'rgba(206,198,180,0.8)' : 'rgba(250,248,242,0.9)';
    ctx.fill();
  }
  // where the wall's reflection ends it breaks into slivers on the water
  ctx.beginPath();
  for (let y = Math.floor(a / 24) * 24; y < b; y += 24) if (hash(y, 3, 73) < 0.6 && y > E.quay + 40) lens(ctx, wallEdge(y, 0) + 30 + 30 * hash(y, 4, 73), y + 8, 40 + 50 * hash(y, 5, 73), 2.6);
  ctx.fillStyle = css(WALL_WATER);
  ctx.fill();
}
/** The edge of the bank wall's reflection, in units from the left, at a row and a time. */
const wallEdge = (y: number, t: number) => RAIL + 22 + 14 * Math.sin(y * 0.021 + t * 1.1) + 7 * Math.sin(y * 0.057 - t * 0.9) + 3 * Math.sin(y * 0.14 + t * 1.9);

/** Where the bridge lies in the water, in units. */
export function bridgeSpan(E: Edges): { top: number; feet: number; deck: number; foot: number; ladders: number } {
  const top = E.quay + 0.93 * E.UH;
  return { top, feet: top + 0.06 * E.UH, deck: top + 0.31 * E.UH, foot: top + 0.44 * E.UH, ladders: top + 0.44 * E.UH };
}
const SPANS = [1, 1.06, 1, 0.8];
const PIER = 0.034;
/** The piers' middles and the arches' half widths, in units, across a river a little wider than the window. */
function arches(E: Edges): { piers: number[]; bays: { cx: number; a: number }[]; pw: number } {
  const x0 = RAIL + 20, x1 = 1.07 * E.UW, pw = PIER * E.UW;
  const total = SPANS.reduce((s, v) => s + v, 0);
  const unit = (x1 - x0 - pw * (SPANS.length + 1)) / total;
  const piers: number[] = [], bays: { cx: number; a: number }[] = [];
  let x = x0;
  for (let i = 0; i < SPANS.length; i++) { piers.push(x + pw / 2); x += pw; bays.push({ cx: x + (SPANS[i] * unit) / 2, a: (SPANS[i] * unit) / 2 }); x += SPANS[i] * unit; }
  piers.push(x + pw / 2);
  return { piers, bays, pw };
}
/** The lamps' places along the bridge: one over each pier, clear of the rail's column. */
export const lampXs = (E: Edges): number[] => arches(E).piers.filter((x) => x > RAIL + 120 && x < E.UW - 40);

export interface Ring { x: number; y: number; t: number }

/** The water's moving light by day: glints that come and go along the ripples, and the low sun's path. */
export function waterDay(ctx: Ctx, E: Edges, y0: number, y1: number, clock: number, sun: { alt: number; tilt: number }, k: number): void {
  const a = Math.max(y0, E.quay + 30), b = Math.min(y1, E.bank + 20);
  if (b <= a || k < 0.02) return;
  ctx.beginPath();
  for (let r = Math.floor(a / 40) - 1; r <= Math.floor(b / 40) + 1; r++) {
    for (let c = -1; c < E.UW / 150 + 1; c++) {
      const ph = hash(r, c, 91) * 6.283, sp = 0.5 + hash(r, c, 92);
      const on = Math.sin(clock * 0.9 * sp + ph);
      if (on < 0.1) continue;
      const x = c * 150 + hash(r, c, 93) * 150 + 26 * Math.sin(clock * 0.35 * sp + ph), y = r * 40 + hash(r, c, 94) * 40 + 3 * Math.sin(clock * 0.7 + ph);
      if (y < a || y > b) continue;
      lens(ctx, x, y, (30 + 110 * hash(r, c, 95)) * on, 1.4 + 2.2 * on);
    }
  }
  ctx.fillStyle = `rgba(255,255,255,${(0.72 * k).toFixed(3)})`;
  ctx.fill();
  // the sun's path: sparks of it down the water toward the eye, leaning by the sun's bearing, going as it goes under
  const up = smooth(-0.85, 1.4, sun.alt) * k;
  if (up < 0.02) return;
  const warm = mix([255, 214, 160], [255, 250, 226], smooth(0, 6, sun.alt));
  const tan = Math.tan((sun.tilt * Math.PI) / 180);
  for (const pass of [0, 1]) {
    ctx.beginPath();
    for (let i = 0; i < 420; i++) {
      const s = hash(i, 1, 96), ph = hash(i, 2, 96) * 6.283, sp = 0.6 + hash(i, 3, 96);
      const on = Math.sin(clock * 2.1 * sp + ph);
      if (on < (pass ? 0.55 : -0.2)) continue;
      const y = y0 + s * E.UH * 1.05;
      if (y < E.quay + 34 || y > b) continue;
      const g = (hash(i, 4, 96) + hash(i, 5, 96) + hash(i, 6, 96) - 1.5) / 1.5;
      const x = E.UW * 0.6 + tan * (y - y0 - E.UH * 0.5) + g * (90 + 190 * s) * (0.5 + 0.5 * up);
      if (x < RAIL + 40) continue;
      const w = (26 + 90 * hash(i, 7, 96)) * (0.6 + 0.4 * on) * (pass ? 0.6 : 1);
      lens(ctx, x + 8 * Math.sin(clock * 0.6 + ph), y, w, pass ? 2.8 : 5.2);
    }
    ctx.fillStyle = pass ? `rgba(255,255,250,${up.toFixed(3)})` : css(warm, 0.78 * up);
    ctx.fill();
  }
}

/** The water after dusk: what light is left on the ripples, the bridge's dark reflection with its arches upside
 *  down, the lamps' ladders coming on, and the rings a pointer leaves. */
export function waterDusk(ctx: Ctx, E: Edges, y0: number, y1: number, clock: number, V: number, lampOn: (i: number) => number, rings: Ring[]): void {
  const a = Math.max(y0, E.quay + 26), b = Math.min(y1, E.bank + 20);
  if (b <= a || V < 0.02) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, a, E.UW, b - a); ctx.clip();
  const B = bridgeSpan(E), A = arches(E);
  const disturb = (x: number, y: number): number => {
    let d = 0;
    for (const r of rings) { const R = 250 * (1 - Math.exp(-r.t * 1.1)), dd = Math.abs(Math.hypot(x - r.x, (y - r.y) / 0.8) - R); if (dd < 46) d += (1 - dd / 46) * Math.exp(-r.t * 0.9); }
    return Math.min(1, d);
  };
  // the sky's last light on the water: palest far off, by the quay, going down to the deep blue under the bridge
  const g = ctx.createLinearGradient(0, E.quay, 0, B.foot + 0.5 * E.UH);
  const span = B.foot + 0.5 * E.UH - E.quay;
  g.addColorStop(0, css([118, 146, 166], V));
  g.addColorStop((B.top - E.quay) / span, css([88, 118, 144], V));
  g.addColorStop((B.foot - E.quay) / span, css([52, 76, 106], V));
  g.addColorStop(1, css(DUSK_WATER, V));
  ctx.fillStyle = g;
  ctx.fillRect(0, a, E.UW, Math.min(b, B.foot + 0.5 * E.UH) - a);
  // the swell: long slow shapes, lighter and deeper
  for (const dark of [0, 1]) {
    ctx.beginPath();
    for (let r = Math.floor(a / 80) - 1; r <= Math.floor(b / 80) + 1; r++) {
      for (let c = -1; c < E.UW / 480 + 1; c++) {
        if ((hash(r, c, 106) < 0.5 ? 1 : 0) !== dark) continue;
        const ph = hash(r, c, 107) * 6.283;
        const w = (300 + 640 * hash(r, c, 108)) * (0.8 + 0.2 * Math.sin(clock * 0.4 + ph)), x = c * 480 + hash(r, c, 109) * 480 + 50 * Math.sin(clock * 0.21 + ph), y = r * 80 + hash(r, c, 110) * 80 + 6 * Math.sin(clock * 0.5 + ph);
        lens(ctx, x, y, w, 8 + 20 * hash(r, c, 113));
      }
    }
    ctx.fillStyle = dark ? css([12, 20, 38], 0.3 * V) : css([150, 184, 208], 0.16 * V);
    ctx.fill();
  }
  // glints along the ripples
  ctx.beginPath();
  for (let r = Math.floor(a / 38) - 1; r <= Math.floor(b / 38) + 1; r++) {
    for (let c = -1; c < E.UW / 140 + 1; c++) {
      const ph = hash(r, c, 101) * 6.283, sp = 0.5 + hash(r, c, 102);
      const on = Math.sin(clock * 0.8 * sp + ph);
      if (on < -0.15) continue;
      const x = c * 140 + hash(r, c, 103) * 140 + 30 * Math.sin(clock * 0.3 * sp + ph), y = r * 38 + hash(r, c, 104) * 38 + 3 * Math.sin(clock * 0.6 + ph);
      lens(ctx, x, y, (36 + 130 * hash(r, c, 105)) * (0.5 + 0.5 * on), 1.3 + 2.4 * (0.5 + 0.5 * on));
    }
  }
  ctx.fillStyle = css([164, 196, 220], 0.5 * V);
  ctx.fill();
  // the bridge, upside down: pier feet at the top, the arches closing downward to the deck, then the parapet's comb
  const wob = (y: number) => { const rel = clamp((y - B.top) / (B.foot - B.top)), amp = 1.5 + 9 * rel * rel; return amp * Math.sin(y * 0.045 + clock * 1.7) + amp * 0.4 * Math.sin(y * 0.15 - clock * 1.1); };
  if (B.foot > a - 20 && B.top < b) {
    // a reflection, not a cut-out: a little lighter than black, laid in thin rows that the ripple pushes out of
    // line, each row's ends its own, so every edge of it is broken as the water breaks it
    ctx.fillStyle = css(REFLECTION, 0.86 * V);
    const f = (B.deck - 0.025 * E.UH - B.feet) / Math.max(...A.bays.map((q) => q.a));
    const solid = B.top + 0.8 * (B.foot - B.top);
    // a reflection, drawn as the water holds it: each side of each pier wanders with the ripple, more the further
    // from the bridge, and slivers of it lie loose beside it
    const openAt = (q: { cx: number; a: number }, y: number): number => { if (y < B.feet) return q.a; const t = (y - B.feet) / f; return t < q.a ? Math.sqrt(q.a * q.a - t * t) : 0; };
    const rag = (y: number, i: number): number => { const rel = clamp((y - B.top) / (B.foot - B.top)), amp = 3.5 + 10 * rel; return wob(y) + amp * (0.55 * Math.sin(y * 0.19 + i * 2.1 + clock * (1.3 + 0.17 * i)) + 0.3 * Math.sin(y * 0.47 - i * 1.3 + clock * 2.2) + 0.15 * Math.sin(y * 1.1 + i + clock * 3.1)); };
    const T0 = B.top + 12, STEP = 3;
    ctx.beginPath();
    for (let i = 0; i <= A.bays.length; i++) {
      const L = A.bays[i - 1], R = A.bays[i];
      // (where an arch has closed, the two sides are one line)
      const side = (q: { cx: number; a: number }, y: number, s: number, own: number, both: number) => { const o = openAt(q, y), k = clamp(o / 60); return q.cx + s * o + rag(y, both) * (1 - k) + rag(y, own) * k; };
      const xl = (y: number) => (L ? side(L, y, 1, i * 2, 50 + i - 1) : -100), xr = (y: number) => (R ? side(R, y, -1, i * 2 + 1, 50 + i) : E.UW + 100);
      ctx.moveTo(xl(T0), T0);
      for (let y = T0; y <= solid; y += STEP) ctx.lineTo(xl(y), y);
      ctx.lineTo(xl(solid), solid + 1);
      ctx.lineTo(xr(solid), solid + 1);
      for (let y = solid; y >= T0; y -= STEP) ctx.lineTo(xr(y), y);
      ctx.closePath();
    }
    // the pier feet's far ends, and slivers loose in the bays beside the piers
    A.piers.forEach((px, i) => {
      for (let y = B.top - 14; y < T0 + 4; y += 6.5) { const o = Math.sin(y * 1.9 + clock * 1.3 + i); if (o > -0.3) lens(ctx, px + rag(y, i) + 6 * o, y, A.pw * (0.7 + 0.25 * o), 3.4); }
      for (let y = T0; y < solid; y += 17) { const o = Math.sin(y * 0.61 + i * 1.7 + clock * 0.9), q = A.bays[Math.min(A.bays.length - 1, i)], side = i === A.bays.length ? -1 : hash(i, Math.round(y), 131) < 0.5 && i > 0 ? -1 : 1, qq = side > 0 ? q : A.bays[i - 1]; if (o > 0.35 && qq) lens(ctx, qq.cx - side * (openAt(qq, y) - 16 - 24 * o) + rag(y, i), y, 30 + 40 * o, 2.2); }
    });
    ctx.fill();
    // and the sky's light lying in slivers across it
    ctx.beginPath();
    for (let r = Math.floor(B.top / 30); r <= Math.floor(B.foot / 30); r++) for (let c = -1; c < E.UW / 210 + 1; c++) {
      const ph = hash(r, c, 121) * 6.283, on = Math.sin(clock * 0.7 * (0.6 + hash(r, c, 122)) + ph);
      if (on < 0.2) continue;
      const x = c * 210 + hash(r, c, 123) * 210 + 20 * Math.sin(clock * 0.3 + ph), y = r * 30 + hash(r, c, 124) * 30;
      if (x < RAIL + 60) continue;
      lens(ctx, x, y, (40 + 110 * hash(r, c, 125)) * on, 1.2 + 1.8 * on);
    }
    ctx.fillStyle = css([96, 128, 158], 0.34 * V);
    ctx.fill();
    // toward its foot the reflection breaks into rungs: the parapet, then the balusters, the statues a little lower
    ctx.beginPath();
    for (let y = solid; y < Math.min(B.foot, b); y += 7) {
      const rel = (y - B.top) / (B.foot - B.top), dx = wob(y);
      if (Math.sin(y * 1.9 + clock * 0.9) > 1.6 - 2.6 * (rel - 0.8) / 0.2) continue;
      if (rel < 0.9) ctx.rect(-100 + dx, y, E.UW + 200, 4.6);
      else { for (let x = -40 + ((y * 7) % 13); x < E.UW + 40; x += 26) ctx.rect(x + dx, y, 15, 4.6); for (const p of A.piers) ctx.rect(p - 13 + dx, y, 26, 4.6); }
    }
    ctx.fill();
  }
  // the near bank in the water, down its left side as the frame has the banks: not a wall of black but the same
  // water, deep blue-black where the bank's dark lies in it (deepest at the bank, thinning out into the river),
  // with the ripple's lines showing through and the dark's far edge breaking into slivers
  {
    // (in thin bands, each reaching as far as the ripple lets it there, so its far edge is the water's and not a line)
    const BAND = 12;
    for (let y = Math.floor(a / BAND) * BAND; y < b; y += BAND) {
      const reach = RAIL + 170 + 130 * (noise(y / 190, clock * 0.06, 61) - 0.5) + 34 * Math.sin(y * 0.13 + clock * 0.8) + 16 * Math.sin(y * 0.37 - clock * 1.3);
      const g2 = ctx.createLinearGradient(0, 0, reach, 0);
      g2.addColorStop(0, css(BANK, 0.9 * V));
      g2.addColorStop(clamp((RAIL - 30) / reach, 0.05, 0.95), css(BANK, 0.86 * V));
      g2.addColorStop(1, css(BANK, 0));
      ctx.fillStyle = g2;
      ctx.fillRect(0, y, reach, BAND + 0.3);
    }
    ctx.fillStyle = css(BANK, 0.55 * V);
    ctx.beginPath();
    for (let y = Math.floor(a / 11) * 11; y < b; y += 11) { const on = Math.sin(y * 0.7 + clock * 1.2), ex = wallEdge(y, clock); if (on > -0.5) lens(ctx, ex + 70 + 70 * on + 40 * Math.sin(y * 0.13), y + 5, 150 + 110 * on, 3.2); }
    ctx.fill();
    // and the river's own tone reaching in between them
    ctx.beginPath();
    for (let y = Math.floor(a / 17) * 17; y < b; y += 17) { const on = Math.sin(y * 0.43 - clock * 0.9); if (on > 0) lens(ctx, wallEdge(y, clock) + 10 + 60 * on, y + 9, 110 + 90 * on, 2.2); }
    ctx.fillStyle = css([62, 88, 120], 0.4 * V);
    ctx.fill();
    ctx.fillStyle = css(BANK, 0.55 * V);
    // the swell under the bank's dark: long shapes a little lighter and a little deeper, moving
    for (const dark of [0, 1]) {
      ctx.beginPath();
      for (let r = Math.floor(a / 64) - 1; r <= Math.floor(b / 64) + 1; r++) for (let c = -1; c < 2; c++) {
        if ((hash(r, c, 118) < 0.5 ? 1 : 0) !== dark) continue;
        const ph = hash(r, c, 119) * 6.283;
        lens(ctx, c * 260 + hash(r, c, 120) * 260 + 30 * Math.sin(clock * 0.23 + ph), r * 64 + hash(r, c, 126) * 64 + 5 * Math.sin(clock * 0.5 + ph), (200 + 260 * hash(r, c, 127)) * (0.85 + 0.15 * Math.sin(clock * 0.4 + ph)), 6 + 10 * hash(r, c, 128));
      }
      ctx.fillStyle = dark ? css([6, 10, 20], 0.34 * V) : css([34, 50, 76], 0.5 * V);
      ctx.fill();
    }
    // the ripple's lines: the little of the sky the dark water keeps
    ctx.beginPath();
    for (let r = Math.floor(a / 30) - 1; r <= Math.floor(b / 30) + 1; r++) for (let c = 0; c < 4; c++) {
      const ph = hash(r, c, 114) * 6.283, on = Math.sin(clock * 0.7 * (0.6 + hash(r, c, 129)) + ph);
      if (on < -0.1) continue;
      lens(ctx, c * 105 + hash(r, c, 115) * 105 + 14 * Math.sin(clock * 0.3 + ph), r * 30 + hash(r, c, 116) * 30 + 2 * Math.sin(clock * 0.6 + ph), (36 + 80 * hash(r, c, 117)) * (0.5 + 0.5 * on), 1.3 + 0.9 * on);
    }
    ctx.fillStyle = css([44, 64, 94], 0.9 * V);
    ctx.fill();
  }
  // the lamps: each a ladder of warm rungs running down the water from under the parapet, trembling; they kindle
  // from the top, one lamp after another
  const xs = lampXs(E);
  xs.forEach((lx, i) => {
    const on = lampOn(i);
    if (on < 0.02) return;
    const len = (0.34 + 0.2 * hash(i, 1, 111)) * E.UH, n = Math.floor(len / 13);
    const top = B.ladders - 0.03 * E.UH;
    if (top > b || top + len < a) return;
    for (const halo of [1, 0]) {
      ctx.beginPath();
      for (let r = 0; r < n * Math.min(1, on * 1.3); r++) {
        const y = top + r * 13 + 2 * Math.sin(clock * 1.3 + r);
        if (y < a - 6 || y > b + 6) continue;
        const u = r / n;
        if (Math.sin(clock * (1.1 + 0.3 * hash(i, r, 112)) + r * 1.7 + i * 2.3) < -0.55 - 0.3 * (1 - u)) continue;
        const dst = disturb(lx, y);
        const w = (74 * (1 - u) ** 0.6 + 16) * (0.8 + 0.3 * Math.sin(clock * 2.3 + r * 0.9 + i)) * (halo ? 2.1 : 1) * (1 + dst);
        const x = lx + (4 + 22 * u) * Math.sin(clock * 1.9 + r * 0.8 + i * 1.3) + dst * 44 * Math.sin(clock * 9 + r * 2.1);
        lens(ctx, x, y, w, halo ? 7 : 4.2);
      }
      ctx.fillStyle = halo ? css([232, 120, 52], 0.34 * on * V) : css(LAMP, 0.96 * on * V);
      ctx.fill();
    }
    // the lamp itself, upside down at the ladder's head: one bright bead
    const hy = top - 9;
    if (hy > a && hy < b) { ctx.beginPath(); lens(ctx, lx + 2 * Math.sin(clock * 1.9 + i), hy, 44, 11); ctx.fillStyle = css([255, 226, 170], on * V); ctx.fill(); }
  });
  ctx.restore();
}

/** The rings a pointer leaves on the water, by day or after dusk. */
export function waterRings(ctx: Ctx, E: Edges, rings: Ring[], V: number): void {
  if (!rings.length) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, E.quay + 26, E.UW, E.bank - E.quay); ctx.clip();
  for (const r of rings) {
    const life = Math.exp(-r.t * 0.9);
    for (let j = 0; j < 3; j++) {
      const R = 250 * (1 - Math.exp(-Math.max(0, r.t - j * 0.28) * 1.1));
      if (R < 4) continue;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, R, R * 0.8, 0, 0, 6.2832);
      ctx.lineWidth = 3.2 - j * 0.7;
      const c: RGB = r.x < RAIL + R ? mix([255, 255, 255], [44, 64, 92], V) : mix([255, 255, 255], [140, 178, 208], V);
      ctx.strokeStyle = css(c, clamp(life * (0.85 - j * 0.2)));
      ctx.stroke();
    }
  }
  ctx.restore();
}

export const _lerp = lerp;
