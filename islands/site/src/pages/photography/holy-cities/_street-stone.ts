// The street, Jerusalem: the Old City's paving seen looking down, and the sun that crosses it.
//
// What the frames show of the ground ("The green cart", 7 February: a ramped lane seen from above; "The policeman",
// 9 February: steps): limestone flags, each a different size, worn to a polish down the middle of the way, dull by
// the walls and wet-dark at the joints (laid here in a random bond of large flags, so that it reads as a floor
// under the eye and not as a wall's courses); short grooves cut across some of them for grip (the dark dashes in
// the green cart frame); round iron covers set in the paving; low steps with pale, rounded nosings. Their colours
// are sampled from those frames (lit paving 171,160,153 to 119,105,95) and lifted pale, as the room's other
// daylight grounds are, so the rail's dark ink reads: the pattern is the lane's, the tone is not.
//
// The paving is painted once into the page (paintStone) as it would be with light on all of it; the light is laid
// over it every frame (stoneLight): shade under the market's awnings, and slats of sun where the gaps between them
// let it through. A gap `h` metres up throws its patch h / tan(altitude) from the point under it, away from the
// sun's bearing (shadowOffset), so the patches lie where the computed sun puts them for the photograph in view and
// slide, each by its own height, as the minute changes. Hanging lamps and a wire of small bulbs stand in the beams;
// their shadows lie along the sun's bearing, stretched by 1 / tan(altitude). Where cloth is stretched over a gap the
// light comes through in its colour: the blue of the tarpaulin in "Out of the gate" (1,85,154) and the dull rose of
// the hung cloth in "The children in the market" (133,105,100).
//
// Estimated: the scale (M units to a metre), the awnings' heights (3.4 to 5.2 m) and where the gaps are, that the
// lane runs north to south, the lamps. The drain down the middle is as the brief has the frames; the round covers
// are the frame's.
import { type Ctx, type Edges, type Pt, type RGB, M, RAIL, blob, clamp, css, fillPoly, hash, lerp, line, mix, noise, poly, rad, rng, shadowOffset, tone } from './_street-kit';

/** The marble wall's foot at the head of the street, and the quay's coping at its end, in units. */
export const FOOT = 112;
export const COPING = 168;
/** Left of this (units) nothing darker than shade is laid: the rail's column and the title's. */
const CLEAR = 790;
const BLOCK = 1200;
/** The bond's grid: every flag is a whole number of these each way. */
const U = 60;
const ROWS = BLOCK / U;

const FLAGS: RGB[] = [[238, 226, 200], [232, 212, 178], [236, 218, 200], [228, 224, 212], [244, 237, 220], [222, 200, 164], [230, 220, 192], [226, 206, 186], [240, 230, 206]];
const STONE: RGB = [234, 222, 198];
const JOINT: RGB = [126, 104, 86];
const JOINT_PALE: RGB = [184, 168, 148];
const POLISH: RGB = [250, 246, 236];
const DULL: RGB = [214, 200, 178];
const MARBLE: RGB = [236, 231, 220];

/** Where the walked middle of the lane runs (and its drain), in units from the left. */
const drainX = (UW: number) => Math.round(UW * 0.585);
/** How worn the paving is at x: 1 down the walked middle, falling to nothing by the walls. */
const wearAt = (x: number, UW: number) => Math.exp(-(((x - drainX(UW)) / (UW * 0.2)) ** 2));

interface Flag { x: number; y: number; w: number; h: number; key: number; cover: boolean }
interface Bond { flags: Flag[]; step: boolean }
const bonds = new Map<string, Bond>();
/**
 * One block of the lane's paving, laid in a random bond: flags of two to seven grid squares by two to five, each
 * placed where the last ones left room, so no course runs across the lane and no joint runs far. The drain's run
 * down the walked middle is left clear; a round cover or two takes a square of its own. A block may begin with a
 * low step across the lane.
 */
function bond(b: number, UW: number): Bond {
  const id = `${b}|${Math.round(UW)}`;
  const got = bonds.get(id);
  if (got) return got;
  const dx = drainX(UW);
  const before = Math.ceil((dx + 150) / U);
  const x0 = dx - U - before * U;
  const cols = Math.ceil((UW + 150 - x0) / U);
  const top = FOOT + b * BLOCK;
  const occ = new Uint8Array(cols * ROWS);
  const flags: Flag[] = [];
  for (let r = 0; r < ROWS; r++) { occ[r * cols + before] = 1; occ[r * cols + before + 1] = 1; }
  const free = (c: number, r: number, w: number, h: number): boolean => {
    if (c < 0 || r < 0 || c + w > cols || r + h > ROWS) return false;
    for (let j = r; j < r + h; j++) for (let i = c; i < c + w; i++) if (occ[j * cols + i]) return false;
    return true;
  };
  const take = (c: number, r: number, w: number, h: number, cover: boolean): void => {
    for (let j = r; j < r + h; j++) for (let i = c; i < c + w; i++) occ[j * cols + i] = 1;
    flags.push({ x: x0 + c * U, y: top + r * U, w: w * U, h: h * U, key: (b * 131 + r) * 257 + c, cover });
  };
  const step = b > 0 && hash(b, 97, 3) < 0.62;
  // round covers, as the green cart frame has them: off the walked middle and clear of the rail's column
  for (let k = 0; k < 2; k++) {
    if (hash(b, k, 31) > 0.6) continue;
    const c = Math.floor((lerp(CLEAR + 60, UW - 260, hash(b, k, 32)) - x0) / U), r = 3 + Math.floor(hash(b, k, 33) * (ROWS - 7));
    if (Math.abs(x0 + (c + 1.5) * U - dx) < 260 || !free(c, r, 3, 3)) continue;
    take(c, r, 3, 3, true);
  }
  const WS = [2, 3, 3, 4, 4, 5, 5, 6, 7], HS = [2, 2, 3, 3, 3, 4, 4, 5];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < cols; c++) {
      if (occ[r * cols + c]) continue;
      let w = WS[Math.floor(hash(b * 64 + r, c, 301) * WS.length)], h = HS[Math.floor(hash(b * 64 + r, c, 302) * HS.length)];
      // a long flag lies one way or the other, never as a slab both ways
      if (w >= 6 && h >= 4) h = 3;
      let run = 0;
      while (c + run < cols && !occ[r * cols + c + run]) run++;
      w = Math.min(w, run);
      if (run - w === 1) w = run; // no sliver left beside it
      h = Math.min(h, ROWS - r);
      if (ROWS - r - h === 1) h++;
      while (h > 1 && !free(c, r, w, h)) h--;
      take(c, r, w, h, false);
    }
  }
  const out = { flags, step };
  if (bonds.size > 40) bonds.clear();
  bonds.set(id, out);
  return out;
}

/** One flag: its face, worn smooth and pale where the lane is walked, dull by the walls; its marks. */
function flag(ctx: Ctx, x: number, y: number, w: number, h: number, key: number, UW: number): void {
  const r = rng(key);
  const cx = x + w / 2, cy = y + h / 2;
  const wear = wearAt(cx, UW);
  const clear = x < CLEAR;
  const j = clear ? 1.1 + r() * 0.7 : 1.3 + r() * 1.5 - 0.5 * wear;
  // laid by eye: no edge is quite square to the next
  const d = () => (r() - 0.5) * 5;
  const q: Pt[] = [[x + j + d(), y + j + d()], [x + w - j + d(), y + j + d()], [x + w - j + d(), y + h - j + d()], [x + j + d(), y + h - j + d()]];
  // the stone: near one tone, a little its own, paler with wear and duller toward the walls
  const pick = FLAGS[Math.floor(clamp(r() * 0.75 + noise(x / 700, y / 560, 5) * 0.4 - 0.08) * (FLAGS.length - 0.01))];
  let base = mix(STONE, pick, 0.5);
  base = mix(mix(base, DULL, clear ? 0 : 0.5 * (1 - wear)), POLISH, 0.42 * wear);
  if (x < RAIL) base = mix(base, [240, 233, 216], 0.6); // under the rail's column the stones keep to the paler tones
  // a corner knocked off, on some
  let shape = q;
  if (r() < 0.2) {
    const c = Math.floor(r() * 4), k = 12 + r() * 22, a = q[c];
    const two: Pt[] = c === 0 ? [[a[0], a[1] + k], [a[0] + k, a[1]]] : c === 1 ? [[a[0] - k, a[1]], [a[0], a[1] + k]] : c === 2 ? [[a[0], a[1] - k], [a[0] - k, a[1]]] : [[a[0] + k, a[1]], [a[0], a[1] - k]];
    shape = [...q.slice(0, c), ...two, ...q.slice(c + 1)];
  }
  // the margin first, where the joint's damp has gone into the stone all round; then the worn face inside it,
  // its edge uneven. Nothing here is lit from one side: it lies flat under the eye
  fillPoly(ctx, shape, css(clear ? tone(base, 0.955) : mix(tone(base, 0.9), JOINT, 0.1 + 0.08 * wear)));
  {
    const m = 3 + r() * 3.5 + 2 * wear, pts: Pt[] = [];
    const nx = Math.max(2, Math.round(w / 64)), ny = Math.max(2, Math.round(h / 56));
    const jig = () => m * (0.4 + 1.2 * r());
    for (let i = 0; i <= nx; i++) pts.push([lerp(x + j + m, x + w - j - m, i / nx), y + j + jig()]);
    for (let i = 1; i <= ny; i++) pts.push([x + w - j - jig(), lerp(y + j + m, y + h - j - m, i / ny)]);
    for (let i = nx - 1; i >= 0; i--) pts.push([lerp(x + j + m, x + w - j - m, i / nx), y + h - j - jig()]);
    for (let i = ny - 1; i >= 1; i--) pts.push([x + j + jig(), lerp(y + j + m, y + h - j - m, i / ny)]);
    ctx.save(); ctx.beginPath(); poly(ctx, shape); ctx.clip();
    fillPoly(ctx, pts, css(base));
    // the dish feet have worn in it: a paler hollow, off its middle, on the walked stones
    if (wear > 0.25 && w > 150 && r() < 0.75) {
      const hw = w * (0.2 + 0.14 * r()), hh = h * (0.22 + 0.14 * r()), hx = cx + (r() - 0.5) * w * 0.2, hy = cy + (r() - 0.5) * h * 0.2, n = 9, hp: Pt[] = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, k = 0.75 + 0.5 * r(); hp.push([hx + Math.cos(a) * hw * k, hy + Math.sin(a) * hh * k]); }
      ctx.beginPath(); blob(ctx, hp); ctx.fillStyle = css(mix(base, POLISH, 0.16 + 0.3 * wear)); ctx.fill();
    }
    // a stain from one edge, on some: the stone's own darker bed
    if (r() < 0.3 && !clear) {
      const sx = x + r() * w, sy = y + r() * h, n = 8, sp: Pt[] = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, k = 0.6 + 0.7 * r(); sp.push([sx + Math.cos(a) * w * 0.3 * k, sy + Math.sin(a) * h * 0.3 * k]); }
      ctx.beginPath(); blob(ctx, sp); ctx.fillStyle = css(tone(base, 0.95)); ctx.fill();
    }
    ctx.restore();
  }
  // the gleam: where it is walked the stone shines in slivers lying along the lane, as the damp paving does in the frame
  if (r() < 0.2 + 0.8 * wear) {
    const n = 1 + Math.floor(r() * (1.5 + 4.5 * wear));
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const gl = Math.min(h - 24, h * (0.22 + 0.4 * r())), gx = x + 14 + r() * Math.max(4, w - 28), gy = y + 12 + r() * Math.max(4, h - gl - 24) + gl / 2, gw = 1.8 + r() * 3.6 * (0.5 + wear), tilt = (r() - 0.5) * 7;
      ctx.moveTo(gx - tilt, gy - gl / 2); ctx.quadraticCurveTo(gx + gw, gy, gx + tilt, gy + gl / 2); ctx.quadraticCurveTo(gx - gw * 0.6, gy, gx - tilt, gy - gl / 2);
    }
    ctx.fillStyle = css(mix(base, [255, 254, 248], 0.9)); ctx.fill();
  }
  // grooves cut across the way for grip, in rows, as the green cart frame shows them (its dark dashes)
  if (r() < 0.16 + 0.3 * wear && w > 110) {
    const rows = h > 170 ? 2 : 1, n = Math.max(1, Math.round(w / 96));
    ctx.fillStyle = css(mix(clear ? JOINT_PALE : JOINT, base, 0.25));
    for (let k = 0; k < rows; k++) {
      const gy = y + h * (rows === 2 ? 0.3 + 0.4 * k : 0.5) + (r() - 0.5) * 10;
      for (let i = 0; i < n; i++) { if (r() < 0.2) continue; const gx = x + ((i + 0.5) * w) / n + (r() - 0.5) * 12; ctx.fillRect(gx - 15, gy - 2.4, 26 + r() * 10, 4.8); }
    }
  }
  // a crack, on a few
  if (r() < 0.08 && !clear) {
    const pts: Pt[] = [];
    const a: Pt = [x + j + r() * w * 0.3, y + j], b: Pt = [x + w * (0.5 + 0.4 * r()), y + h - j];
    for (let i = 0; i <= 5; i++) pts.push([lerp(a[0], b[0], i / 5) + (i % 5 ? (r() - 0.5) * 14 : 0), lerp(a[1], b[1], i / 5)]);
    ctx.beginPath(); poly(ctx, pts, false); ctx.lineWidth = 1.3; ctx.strokeStyle = css(mix(JOINT, base, 0.3)); ctx.stroke();
  }
  // pits
  ctx.fillStyle = css(tone(base, 0.86));
  const pits = 2 + Math.floor(r() * 5 * (1.2 - wear));
  for (let i = 0; i < pits; i++) { const s = 1.2 + r() * 2.2; ctx.fillRect(x + 8 + r() * (w - 16), y + 8 + r() * (h - 16), s * (1 + r()), s); }
}

/** An iron cover, round, in its square of stone (the green cart frame has four of them). */
function cover(ctx: Ctx, cx: number, cy: number, R: number, key: number): void {
  const r = rng(key);
  fillPoly(ctx, [[cx - R - 22, cy - R - 22], [cx + R + 22, cy - R - 20], [cx + R + 21, cy + R + 22], [cx - R - 21, cy + R + 21]], css(mix(STONE, FLAGS[3], 0.6)));
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.fillStyle = css([152, 142, 132]); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = css([112, 102, 94]); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, R - 9, 0, 6.2832); ctx.lineWidth = 1.5; ctx.stroke();
  ctx.lineWidth = 2.2; ctx.strokeStyle = css([126, 116, 106]);
  const a0 = r() * 3;
  for (let i = 0; i < 12; i++) { const a = a0 + (i / 12) * 6.2832; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12); ctx.lineTo(cx + Math.cos(a) * (R - 13), cy + Math.sin(a) * (R - 13)); ctx.stroke(); }
  ctx.beginPath(); ctx.arc(cx, cy, 7, 0, 6.2832); ctx.fillStyle = css([112, 102, 94]); ctx.fill();
}

/** Paints the paving for rows y0 to y1 of the sheet (units): the marble wall's foot, the flags in their random bond,
 *  the drain down the walked middle, the damp, the low steps, the quay's coping. The context draws in units. */
export function paintStone(ctx: Ctx, E: Edges, y0: number, y1: number): void {
  const end = E.quay - COPING;
  if (y0 > E.quay + 30 || y1 < 0) return;
  const UW = E.UW;
  if (y1 > FOOT - 4 && y0 < end) {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, Math.max(y0, FOOT - 4), UW, Math.min(y1, end) - Math.max(y0, FOOT - 4)); ctx.clip();
    // the joints: paler under the rail's column and the title's, where ink has to read on every painted pixel
    const jg = ctx.createLinearGradient(CLEAR - 80, 0, CLEAR + 160, 0);
    jg.addColorStop(0, css(JOINT_PALE));
    jg.addColorStop(1, css(JOINT));
    ctx.fillStyle = jg;
    ctx.fillRect(0, y0, UW, y1 - y0);
    const dx = drainX(UW);
    for (let b = Math.floor((y0 - 40 - FOOT) / BLOCK); b <= Math.floor((y1 + 40 - FOOT) / BLOCK); b++) {
      if (b < 0) continue;
      const B = bond(b, UW);
      const by0 = FOOT + b * BLOCK;
      for (const f of B.flags) {
        if (f.y + f.h < y0 - 6 || f.y > y1 + 6) continue;
        if (f.cover) cover(ctx, f.x + f.w / 2, f.y + f.h / 2, 56 + 10 * hash(f.key, 34), f.key);
        else flag(ctx, f.x, f.y, f.w, f.h, f.key, UW);
      }
      // the drain: a run of long dished stones down the walked middle, and the line the water takes
      for (let k = 0; k < 4; k++) {
        const ya = by0 + (k * BLOCK) / 4 + (k ? Math.round((hash(b, k, 21) - 0.5) * 2) * U : 0), yb = by0 + ((k + 1) * BLOCK) / 4 + (k < 3 ? Math.round((hash(b, k + 1, 21) - 0.5) * 2) * U : 0);
        if (yb < y0 - 4 || ya > y1 + 4) continue;
        const base = mix(mix(STONE, FLAGS[(Math.floor(hash(b, k, 22) * 3) + 3) % FLAGS.length], 0.5), POLISH, 0.4);
        fillPoly(ctx, [[dx - 58, ya + 2], [dx + 58, ya + 2], [dx + 58, yb - 2], [dx - 58, yb - 2]], css(tone(base, 0.93)));
        fillPoly(ctx, [[dx - 50, ya + 7], [dx + 50, ya + 7], [dx + 50, yb - 7], [dx - 50, yb - 7]], css(base));
        fillPoly(ctx, [[dx - 24, ya + 7], [dx + 24, ya + 7], [dx + 24, yb - 7], [dx - 24, yb - 7]], css(tone(base, 0.955)));
        fillPoly(ctx, [[dx - 8, ya + 7], [dx + 8, ya + 7], [dx + 8, yb - 7], [dx - 8, yb - 7]], css(tone(base, 0.9)));
        if (hash(b, k, 23) < 0.3) {
          // a slotted stone where the drain goes under
          const gy = (ya + yb) / 2;
          ctx.fillStyle = css([118, 106, 94]);
          for (let s2 = -3; s2 <= 3; s2++) { ctx.beginPath(); (ctx as Ctx & { roundRect: (...a: number[]) => void }).roundRect(dx - 20, gy + s2 * 13 - 3.5, 40, 7, 3.5); ctx.fill(); }
        }
      }
      // the damp: where the lane is walked the stone holds a wet shine in long patches lying down the way, across
      // flags and joints alike (the gleam in the green cart frame); none by the walls or under the rail's column
      for (let k = 0; k < 9; k++) {
        const gx = dx + (hash(b, k, 311) + hash(b, k, 312) - 1) * UW * 0.26, gy = by0 + (k + hash(b, k, 313)) * (BLOCK / 9);
        const gw = 14 + 40 * hash(b, k, 314), gh = 160 + 360 * hash(b, k, 315);
        if (gx - gw < CLEAR + 40 || gy + gh < y0 || gy - gh > y1) continue;
        const rr = rng(b * 16 + k + 7000);
        for (const [sc, al] of [[1, 0.2], [0.5, 0.2]] as const) {
          const n = 11, pts: Pt[] = [];
          for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, q = 0.6 + 0.6 * rr(); pts.push([gx + Math.cos(a) * gw * sc * q, gy + Math.sin(a) * gh * sc * q]); }
          ctx.beginPath(); blob(ctx, pts); ctx.fillStyle = `rgba(255,253,246,${al})`; ctx.fill();
        }
      }
      // a low step across the lane where the block begins: the upper flags' worn nosing, the riser's lit face
      // (rough-tooled, as "The policeman" has the steps), and the shade it stands in at its foot
      if (B.step && by0 + 80 > y0 && by0 - 20 < y1) {
        const ry = by0;
        ctx.fillStyle = css([252, 249, 240]); ctx.fillRect(0, ry - 7, UW, 7);
        ctx.fillStyle = css(mix(JOINT_PALE, [236, 226, 206], 0.4)); ctx.fillRect(0, ry - 9, UW, 2);
        const rg = ctx.createLinearGradient(CLEAR - 80, 0, CLEAR + 200, 0);
        rg.addColorStop(0, css([247, 240, 224])); rg.addColorStop(1, css([240, 226, 198]));
        ctx.fillStyle = rg; ctx.fillRect(0, ry, UW, 36);
        const rr = rng(b + 9100);
        ctx.fillStyle = css([214, 196, 166]);
        for (let i = 0; i < UW / 5; i++) { const px = rr() * UW, py = ry + 3 + rr() * 30; if (px < CLEAR && i % 3) continue; ctx.fillRect(px, py, 2 + rr() * 5, 1.4 + rr() * 1.6); }
        for (let x2 = -hash(b, 5, 9) * 200; x2 < UW; x2 += 300 + 320 * hash(b, Math.round(x2), 6)) line(ctx, [x2, ry + 1], [x2 + 1, ry + 35], 1.5, css(x2 < CLEAR ? JOINT_PALE : JOINT));
        // its foot: the dark of the angle, then its shade thinning over the flags below
        const sh = (a: number): string => { const g = ctx.createLinearGradient(CLEAR - 120, 0, CLEAR + 260, 0); g.addColorStop(0, `rgba(96,72,62,${(a * 0.4).toFixed(3)})`); g.addColorStop(1, `rgba(96,72,62,${a.toFixed(3)})`); return g as unknown as string; };
        ctx.fillStyle = sh(0.85); ctx.fillRect(0, ry + 36, UW, 6);
        for (let i = 0; i < 6; i++) { ctx.fillStyle = sh(0.5 - i * 0.08); ctx.fillRect(0, ry + 42 + i * 13, UW, 13.5); }
      }
    }
    // by the far wall the paving is dull and holds the damp: a darker margin, its edge the flags' own, and the
    // line of the wall's foot
    {
      const a = Math.max(y0, FOOT), bb = Math.min(y1, end);
      ctx.beginPath();
      ctx.moveTo(UW + 4, a - 4);
      for (let y = Math.floor(a / 40) * 40 - 40; y <= bb + 40; y += 40) ctx.lineTo(UW - 96 - 70 * noise(3.7, y / 260, 77) - 16 * noise(9.1, y / 47, 78), y);
      ctx.lineTo(UW + 4, bb + 44);
      ctx.closePath();
      ctx.fillStyle = 'rgba(120,96,80,0.2)'; ctx.fill();
      ctx.fillStyle = 'rgba(96,74,62,0.3)'; ctx.fillRect(UW - 38, a, 38, bb - a);
      ctx.fillStyle = css([92, 76, 66]); ctx.fillRect(UW - 9, a, 9, bb - a);
    }
    ctx.restore();
  }
  // the marble wall's foot: the cathedral's white marble, a fillet of the green, a base course, and its shadow
  if (y0 < FOOT && y1 > 0) {
    ctx.fillStyle = css(MARBLE); ctx.fillRect(0, Math.max(0, y0), UW, 44 - Math.max(0, y0));
    ctx.fillStyle = css([148, 170, 152]); ctx.fillRect(0, 44, UW, 12);
    ctx.fillStyle = css([126, 150, 132]); ctx.fillRect(0, 54, UW, 2);
    ctx.fillStyle = css([244, 240, 231]); ctx.fillRect(0, 56, UW, 40);
    ctx.fillStyle = css([252, 250, 244]); ctx.fillRect(0, 56, UW, 4);
    ctx.fillStyle = css([214, 208, 196]); ctx.fillRect(0, 90, UW, 6);
    for (let x = -hash(7, 7) * 300; x < UW; x += 380 + 240 * hash(Math.round(x), 8)) line(ctx, [x, 57], [x, 95], 1.4, css([200, 193, 180]));
    // veins in the marble, a few
    for (let i = 0; i < Math.ceil(UW / 260); i++) { const vx = i * 260 + hash(i, 41) * 200; line(ctx, [vx, 60 + hash(i, 42) * 10], [vx + 40 + hash(i, 43) * 60, 86 - hash(i, 44) * 10], 1, css([226, 222, 214])); }
    ctx.fillStyle = css([170, 156, 138]); ctx.fillRect(0, 96, UW, FOOT - 96 - 4);
    ctx.fillStyle = css([194, 180, 160]); ctx.fillRect(0, FOOT - 6, UW, 3);
  }
  // the quay: big coping stones of travertine, their bedding and holes, an iron ring; then the wall's face going down
  if (y1 > end && y0 < E.quay + 30) {
    ctx.fillStyle = css(JOINT); ctx.fillRect(0, end, UW, COPING);
    let x = -hash(9, 9) * 300;
    for (let i = 0; x < UW; i++) {
      const w = 400 + 240 * hash(i, 51), base: RGB = x < RAIL ? [240, 235, 222] : mix([240, 235, 222], [228, 220, 202], hash(i, 52));
      fillPoly(ctx, [[x + 3, end + 4], [x + w - 3, end + 4], [x + w - 3, E.quay - 8], [x + 3, E.quay - 8]], css(base));
      const r = rng(900 + i);
      // travertine's bedding: long faint lines, and its holes as short dark dashes
      for (let k = 0; k < 7; k++) { const ly = end + 14 + r() * (COPING - 34), lx = x + 10 + r() * (w - 120); line(ctx, [lx, ly], [lx + 40 + r() * 160, ly + (r() - 0.5) * 3], 1.1, css(tone(base, 0.93))); }
      ctx.fillStyle = css(tone(base, 0.8));
      for (let k = 0; k < 22; k++) ctx.fillRect(x + 10 + r() * (w - 24), end + 12 + r() * (COPING - 30), 3 + r() * 9, 1.6 + r() * 1.4);
      line(ctx, [x + 6, end + 6], [x + w - 6, end + 6], 1.6, css([253, 251, 244]));
      x += w;
    }
    // the rounded edge and the face under it
    ctx.fillStyle = css([250, 247, 238]); ctx.fillRect(0, E.quay - 14, UW, 6);
    ctx.fillStyle = css([206, 198, 182]); ctx.fillRect(0, E.quay - 8, UW, 8);
    ctx.fillStyle = css([150, 146, 132]); ctx.fillRect(0, E.quay, UW, 18);
    ctx.fillStyle = css([112, 122, 116]); ctx.fillRect(0, E.quay + 18, UW, 7);
    for (let xx = -hash(3, 3) * 200; xx < UW; xx += 180 + 160 * hash(Math.round(xx), 4)) line(ctx, [xx, E.quay + 1], [xx, E.quay + 17], 1.3, css([124, 122, 110]));
    // a mooring ring, lying on the coping
    const rx = UW * 0.71, ry = E.quay - 78;
    ctx.beginPath(); ctx.ellipse(rx + 5, ry + 6, 30, 24, 0, 0, 6.2832); ctx.lineWidth = 7; ctx.strokeStyle = css([206, 198, 184]); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(rx, ry, 30, 24, 0, 0, 6.2832); ctx.lineWidth = 6; ctx.strokeStyle = css([112, 104, 98]); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(rx - 1, ry - 1, 30, 24, 0, 3.4, 5.2); ctx.lineWidth = 2; ctx.strokeStyle = css([170, 162, 154]); ctx.stroke();
    fillPoly(ctx, [[rx - 9, ry - 36], [rx + 9, ry - 36], [rx + 9, ry - 16], [rx - 9, ry - 16]], css([96, 90, 86]));
  }
}

// ------------------------------------------------------------------------------------------------------------------
// The light on the paving

/** The sun the layout is set out for: the first street frame's minute ("Two men at a stall", 10:46 on 7 February). */
const REF = { az: 158.8, alt: 40.4 };
const CELL = 410;
const SHADE: RGB = [112, 86, 84];
const SHADE_A = 0.22;
const WASH: RGB = [255, 250, 228];
const CLOTHS: RGB[] = [[40, 120, 210], [176, 110, 104]];

export interface Gap { id: number; quad: Pt[]; h: number; cloth: number; lamp: { s: Pt; zb: number; zt: number } | null; wire: boolean }
/** The awnings' cover, top and foot (units, where its shadow lies under the reference sun). */
export const coverSpan = (E: Edges): [number, number] => [FOOT + 250, E.quay - COPING - 1250];

function gapsOf(j: number, E: Edges): Gap[] {
  const [c0] = coverSpan(E);
  const out: Gap[] = [];
  const UW = E.UW;
  const mk = (id: number, cy: number, d: number, xa: number, xb: number, skew: number, cloth: number, h: number, lampOk: boolean, wire: boolean): void => {
    // a gap from wall to wall goes on past the window at the same slant, so it still crosses when the sun moves round
    if (xa < 0 && xb > UW) { const m = (xa + xb) / 2, k = 9000 / (xb - xa); xa = m - 4500; xb = m + 4500; skew *= k; }
    const far = xb - xa > 5000;
    const sk = (k: number) => (hash(id, k, 62) - 0.5) * 30;
    const quad: Pt[] = [[xa + sk(5), cy - d / 2 - skew + sk(1) * 0.4], [xb + sk(6), cy - d / 2 + skew + sk(2) * 0.4], [xb + sk(7), cy + d / 2 + skew + sk(3) * 0.4], [xa + sk(8), cy + d / 2 - skew + sk(4) * 0.4]];
    let lamp: Gap['lamp'] = null;
    const lx = lerp(Math.max(xa, CLEAR), Math.min(xb, UW - 80), 0.2 + 0.6 * hash(id, 10, 61));
    void far;
    if (lampOk && lx >= CLEAR && lx < xb - 60) lamp = { s: [lx + 40, cy + d * 0.36 + skew * ((lx - xa) / (xb - xa) * 2 - 1)], zb: 2.3 + 0.5 * hash(id, 12, 61), zt: h - 0.25 };
    out.push({ id, quad, h, cloth, lamp, wire });
  };
  const kind = j === 0 ? 0.1 : hash(j, 1, 61);
  const cy = c0 + (j + 0.3 + 0.25 * hash(j, 2, 61)) * CELL;
  const h = 3.4 + 1.8 * hash(j, 9, 61);
  if (kind < 0.42) {
    // a run of slits, as between sheets laid over the lane: thin slats of sun, a little askew
    const n = 2 + Math.floor(hash(j, 3, 61) * 2.4), full = hash(j, 4, 61) < 0.6 || j === 0;
    const xa = full ? -80 : (0.05 + 0.4 * hash(j, 5, 61)) * UW, xb = full ? UW + 80 : xa + (0.4 + 0.3 * hash(j, 6, 61)) * UW;
    const skew = (hash(j, 7, 61) - 0.5) * 150;
    for (let i = 0; i < n; i++) mk(j * 8 + i, cy + i * (64 + 30 * hash(j, 20 + i, 61)), 24 + 22 * hash(j, 30 + i, 61), xa + i * 30, xb - i * 46, skew, 0, h, false, full && i === 0 && hash(j, 13, 61) < 0.7);
  } else if (kind < 0.76) {
    // an open place between two awnings: a wide patch, and a lamp hanging in it
    const w = (0.3 + 0.36 * hash(j, 5, 61)) * UW, cx = (0.3 + 0.55 * hash(j, 6, 61)) * UW;
    mk(j * 8, cy, 130 + 150 * hash(j, 4, 61), cx - w / 2, cx + w / 2, (hash(j, 7, 61) - 0.5) * 110, 0, h, true, false);
    if (hash(j, 14, 61) < 0.6) mk(j * 8 + 1, cy + 250 + 60 * hash(j, 15, 61), 26 + 20 * hash(j, 16, 61), -80, UW + 80, (hash(j, 17, 61) - 0.5) * 120, 0, h + 0.5, false, false);
  } else {
    // cloth stretched over the way: the sun comes through in its colour; a slit of plain sun beside it
    const w = (0.24 + 0.2 * hash(j, 5, 61)) * UW, cx = Math.max(CLEAR + w / 2, (0.45 + 0.4 * hash(j, 6, 61)) * UW);
    mk(j * 8, cy, 170 + 130 * hash(j, 4, 61), cx - w / 2, cx + w / 2, (hash(j, 7, 61) - 0.5) * 60, 1 + Math.floor(hash(j, 8, 61) * 2), h, false, false);
    mk(j * 8 + 1, cy + 230, 30 + 20 * hash(j, 16, 61), -80, UW + 80, (hash(j, 17, 61) - 0.5) * 130, 0, h + 0.4, false, hash(j, 18, 61) < 0.5);
  }
  return out;
}

export interface StoneLight {
  gaps: { g: Gap; pts: Pt[]; wrap: number }[];
  shade: [number, number];
}
/** Where the light lies for a sun: every gap whose patch can reach rows y0 to y1, moved to where that sun throws it. */
export function stoneLayout(E: Edges, y0: number, y1: number, az: number, alt: number, clock: number): StoneLight {
  const [c0, c1] = coverSpan(E);
  const d = (h: number): Pt => { const a = shadowOffset(h, az, alt), b = shadowOffset(h, REF.az, REF.alt); return [a[0] - b[0], a[1] - b[1]]; };
  const reach = 1300;
  const gaps: StoneLight['gaps'] = [];
  const jMax = Math.floor((c1 - c0 - 200) / CELL);
  for (let j = Math.max(0, Math.floor((y0 - reach - c0) / CELL)); j <= Math.min(jMax, Math.floor((y1 + reach - c0) / CELL)); j++) {
    for (const g of gapsOf(j, E)) {
      const o = d(g.h);
      // the cloth's edges stir a little in the air
      // the lane goes on to either side of the window: as the sun moves round, the patch that leaves on one side
      // is followed by its like from the other (the same gap, a window and a half along)
      let wrap = 0;
      if (g.quad[1][0] - g.quad[0][0] < 5000) { const P = E.UW * 1.5, cx = (g.quad[0][0] + g.quad[1][0]) / 2 + o[0]; wrap = (((cx + P * 0.25) % P) + P) % P - P * 0.25 - cx; if (g.cloth && cx + wrap < CLEAR + 200) wrap += P * 0.5; }
      const pts = g.quad.map((p, i): Pt => [p[0] + o[0] + wrap, p[1] + o[1] + 5 * Math.sin(clock * (0.5 + 0.11 * i) + g.id * 1.7 + i * 2.1)]);
      if (Math.max(pts[2][1], pts[3][1]) < y0 - 40 || Math.min(pts[0][1], pts[1][1]) > y1 + 40) continue;
      gaps.push({ g, pts, wrap });
    }
  }
  const o = d(4.4);
  return { gaps, shade: [c0 + o[1], c1 + o[1]] };
}

export interface LampState { a: number; v: number }

/** Lays the lane's light: the shade into `low` (a small canvas drawn in units through its transform; soft when it is
 *  scaled up, as light is), then the shadows of the lamps and the wire and the dust in the beams into `ctx`. */
export function stoneLight(
  ctx: Ctx, low: Ctx, E: Edges, y0: number, y1: number, L: StoneLight, sun: { az: number; alt: number; k: number }, clock: number,
  lamps: Map<number, LampState>, stir: { x: number; y: number; e: number }, flush: () => void,
): void {
  const k = sun.k;
  const [s0, s1] = L.shade;
  // the awnings' shade, its two ends scalloped as a valance is
  if (s1 > y0 - 40 && s0 < y1 + 40) {
    low.beginPath();
    low.moveTo(-10, s0);
    for (let x = -10; x <= E.UW + 100; x += 92) low.quadraticCurveTo(x + 46, s0 + 22 + 6 * Math.sin(clock * 0.6 + x * 0.01), x + 92, s0 + 4 * Math.sin(x * 0.07));
    low.lineTo(E.UW + 100, s1);
    for (let x = E.UW + 100; x >= -10; x -= 92) low.quadraticCurveTo(x - 46, s1 + 22 + 6 * Math.sin(clock * 0.55 + x * 0.013), x - 92, s1 + 4 * Math.sin(x * 0.05));
    low.closePath();
    // deeper away from the rail's column, which keeps to the pale end
    const sg = low.createLinearGradient(RAIL - 40, 0, RAIL + 560, 0);
    sg.addColorStop(0, css(SHADE, SHADE_A));
    sg.addColorStop(1, css(SHADE, 0.62));
    low.fillStyle = sg;
    low.fill();
    // the sun through the gaps: the shade taken out, and the stone washed pale where it lies
    low.globalCompositeOperation = 'destination-out';
    for (const { g, pts } of L.gaps) { low.beginPath(); poly(low, pts); low.fillStyle = `rgba(0,0,0,${(g.cloth ? 0.55 * k : k).toFixed(3)})`; low.fill(); }
    low.globalCompositeOperation = 'source-over';
    for (const { g, pts } of L.gaps) {
      low.beginPath(); poly(low, pts);
      low.fillStyle = g.cloth ? css(CLOTHS[g.cloth - 1], 0.34 * k) : css(WASH, 0.82 * k);
      low.fill();
    }
  }
  flush();
  if (k < 0.03) return;
  const dir = shadowOffset(1 / M, sun.az, sun.alt); // one unit of height, as a shadow
  const cot = Math.hypot(dir[0], dir[1]);
  const ang = Math.atan2(dir[1], dir[0]);
  const ref = shadowOffset(1 / M, REF.az, REF.alt);
  ctx.save();
  // only where the sun is: the open gaps' patches
  ctx.beginPath();
  let any = false;
  for (const { g, pts } of L.gaps) if (!g.cloth) { poly(ctx, pts); any = true; }
  if (any) {
    ctx.clip();
    ctx.fillStyle = css([92, 84, 108], 0.42 * k);
    ctx.strokeStyle = css([92, 84, 108], 0.42 * k);
    for (const { g, pts, wrap } of L.gaps) {
      if (g.cloth) continue;
      if (g.lamp) {
        const lm = g.lamp;
        let st = lamps.get(g.id);
        if (!st) { st = { a: 0.05 * Math.sin(g.id), v: 0 }; lamps.set(g.id, st); }
        const len = (lm.zt - lm.zb) * M;
        // the lamp's foot: its shadow under the reference sun, moved as its own height moves it, swung on its cord
        const bx = lm.s[0] + wrap + (dir[0] - ref[0]) * lm.zb * M + Math.sin(st.a) * len, by = lm.s[1] + (dir[1] - ref[1]) * lm.zb * M;
        (g.lamp as { at?: Pt }).at = [bx, by];
        const tx = lm.s[0] + wrap - ref[0] * lm.zb * M + dir[0] * lm.zt * M, ty = lm.s[1] - ref[1] * lm.zb * M + dir[1] * lm.zt * M;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(bx + dir[0] * 0.5 * M, by + dir[1] * 0.5 * M); ctx.lineTo(tx, ty); ctx.stroke();
        // the lantern: a finial, a six-sided glass, a cap and its ring, drawn upright and laid along the sun's bearing
        ctx.save();
        ctx.translate(bx, by); ctx.rotate(ang); ctx.scale(cot, 1);
        const u = 0.5 * M, w = 0.15 * M;
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(u * 0.06, -w * 0.12); ctx.lineTo(u * 0.1, -w * 0.5); ctx.lineTo(u * 0.2, -w * 0.82); ctx.lineTo(u * 0.62, -w); ctx.lineTo(u * 0.7, -w * 1.12);
        ctx.lineTo(u * 0.78, -w * 0.6); ctx.lineTo(u * 0.9, -w * 0.3); ctx.lineTo(u, -w * 0.1);
        ctx.lineTo(u, w * 0.1); ctx.lineTo(u * 0.9, w * 0.3); ctx.lineTo(u * 0.78, w * 0.6); ctx.lineTo(u * 0.7, w * 1.12); ctx.lineTo(u * 0.62, w); ctx.lineTo(u * 0.2, w * 0.82); ctx.lineTo(u * 0.1, w * 0.5); ctx.lineTo(u * 0.06, w * 0.12);
        ctx.closePath();
        ctx.fill();
        // the glass lets light through between its bars
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        for (const s2 of [-1, 1]) { ctx.beginPath(); ctx.moveTo(u * 0.25, s2 * w * 0.12); ctx.lineTo(u * 0.6, s2 * w * 0.14); ctx.lineTo(u * 0.6, s2 * w * 0.82); ctx.lineTo(u * 0.25, s2 * w * 0.66); ctx.closePath(); ctx.fill(); }
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = css([92, 84, 108], 0.42 * k);
        ctx.restore();
      }
      if (g.wire) {
        // a wire of small bulbs slung across the way under the gap
        const st = lamps.get(-g.id - 1) ?? { a: 0, v: 0 };
        lamps.set(-g.id - 1, st);
        const ya = lerp(g.quad[0][1], g.quad[3][1], 0.3), yb = lerp(g.quad[1][1], g.quad[2][1], 0.3), zE = g.h - 0.3;
        const o: Pt = [(dir[0] - ref[0]) * zE * M, (dir[1] - ref[1]) * zE * M];
        // straight between its ends as a plan has it; its sag hangs lower, so the sag's shadow lies nearer the sun
        const at = (t: number): Pt => { const sag = 0.16 * 4 * t * (1 - t); return [lerp(-60, E.UW + 60, t) - dir[0] * sag * M + Math.sin(st.a) * sag * M * 2.2, lerp(ya, yb, t) + o[1] - dir[1] * sag * M]; };
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) { const p = at(i / 40); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
        ctx.stroke();
        const nB = Math.round(E.UW / 150);
        for (let i = 1; i < nB; i++) {
          const p = at(i / nB);
          if (p[0] < CLEAR) continue;
          ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(ang); ctx.beginPath(); ctx.ellipse(-9 * cot, 0, 11 * cot, 7.5, 0, 0, 6.2832); ctx.fill(); ctx.restore();
        }
      }
    }
  }
  ctx.restore();
  // dust in the beams: each mote stands some way up its beam, so it lies toward the sun from its patch
  ctx.fillStyle = css([255, 247, 222], 0.9 * k);
  ctx.beginPath();
  for (const { g, pts } of L.gaps) {
    if (g.cloth) continue;
    const n = Math.round(10 + 26 * Math.min(1, Math.abs(pts[1][0] - pts[0][0]) / E.UW));
    for (let i = 0; i < n; i++) {
      const sp = 0.5 + hash(g.id, i, 71);
      const u = (hash(g.id, i, 72) + clock * 0.006 * sp + 0.02 * Math.sin(clock * 0.31 * sp + i)) % 1;
      const v = 0.5 + 0.5 * Math.sin(clock * 0.17 * sp + i * 2.3) * 0.9;
      const z = ((hash(g.id, i, 73) + 1 - ((clock * 0.012 * sp) % 1)) % 1) * 1.5; // metres up, sinking
      let x = lerp(lerp(pts[0][0], pts[1][0], u), lerp(pts[3][0], pts[2][0], u), v) - dir[0] * z * M * 0.22;
      let y = lerp(lerp(pts[0][1], pts[1][1], u), lerp(pts[3][1], pts[2][1], u), v) - dir[1] * z * M * 0.22;
      if (y < y0 - 10 || y > y1 + 10 || x < -10 || x > E.UW + 10) continue;
      if (stir.e > 0.01) {
        const ddx = x - stir.x, ddy = y - stir.y, dd = Math.hypot(ddx, ddy);
        if (dd < 320) { const f = (1 - dd / 320) ** 2 * stir.e * 90, a = Math.atan2(ddy, ddx) + 1.1 + clock * 1.3 * sp; x += Math.cos(a) * f; y += Math.sin(a) * f; }
      }
      const r = (1.3 + 1.9 * hash(g.id, i, 74)) * (0.75 + 0.35 * Math.sin(clock * 1.4 * sp + i));
      ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.2832);
    }
  }
  ctx.fill();
}

/** Moves the lamps and the wire on their cords: pendulums in still air, pushed aside by a passing pointer. */
export function stepLamps(L: StoneLight, lamps: Map<number, LampState>, dt: number, clock: number, ptr: { x: number; y: number; on: boolean; speed: number }): void {
  for (const { g, pts } of L.gaps) {
    const ids: [number, Pt | undefined, number][] = [];
    if (g.lamp) ids.push([g.id, (g.lamp as { at?: Pt }).at, 1.4]);
    if (g.wire) ids.push([-g.id - 1, [ptr.x, (pts[0][1] + pts[2][1]) / 2], 2.4]);
    for (const [id, at, len] of ids) {
      const st = lamps.get(id);
      if (!st || !at) continue;
      const w0 = Math.sqrt(9.8 / len) * 0.75;
      let acc = -w0 * w0 * st.a - 2 * 0.06 * w0 * st.v + 0.035 * Math.sin(clock * (0.5 + 0.13 * (id & 7)) + id * 1.7) + 0.02 * Math.sin(clock * 1.7 + id * 2.6);
      if (ptr.on) {
        const d = Math.hypot(at[0] - ptr.x, at[1] - ptr.y);
        if (d < 240) acc += (at[0] >= ptr.x ? 1 : -1) * (1 - d / 240) * (1.2 + Math.min(4, ptr.speed / 300));
      }
      st.v += acc * dt;
      st.a = clamp(st.a + st.v * dt, -0.42, 0.42);
    }
  }
  if (lamps.size > 80) lamps.clear();
}

export const drainAt = drainX;
export const _rad = rad;
