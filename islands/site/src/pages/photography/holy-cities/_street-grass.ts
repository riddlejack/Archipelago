// The street, Florence: winter grass by the river in low sun, and the shadows of bare trees lying across it.
//
// What the frames show of the ground ("Two men on the grass", 16 February): rough grass lit from low on the left,
// each blade catching, yellow-green with straw in it (35,52,13 to 102,130,51 in the frame's deep exposure; drawn
// pale, as the room's daylight grounds are); the river behind; bare branches at the frames' edges, the trees in
// winter. "The wedding couple" has pale paving. So: the river's bank, grass in blades (paintGrass, in the page), a
// paved walk under the rail's column (pale stone, so the rail's ink reads; it runs on to the right and is lost in the grass), and every frame the shadows of bare
// trees standing off the page to the left (branchShadows): each bough and twig thrown h / tan(altitude) from the
// point under it, away from the computed sun for the photograph in view, so the shadows turn and lengthen with the
// minute. The trees' places and shapes are estimated; none is drawn, only its shadow.
import { type Ctx, type Edges, type Pt, type RGB, M, RAIL, css, fillPoly, hash, line, mix, noise, rng, shadowOffset, smooth, tone } from './_street-kit';

const GRASS: RGB = [170, 184, 100];
const BLADES: RGB[] = [[118, 146, 66], [146, 170, 82], [180, 199, 100], [200, 212, 126], [218, 210, 148]];
const EARTH: RGB = [132, 116, 92];
const WALK: RGB[] = [[236, 231, 219], [231, 225, 211], [240, 236, 226], [228, 224, 214]];
const WALK_JOINT: RGB = [190, 183, 168];
/** How far right of the rail's column the walk's stone runs on before it is all grass, units. */
const WALK_OUT = 400;

/** The water's edge at a place across the window (units down the sheet): it wanders, as a bank does. */
export const bankY = (E: Edges, x: number) => E.bank + 60 * (noise(x / 230, 0.5, 7) - 0.5) + 16 * (noise(x / 52, 0.5, 8) - 0.5);

function bankPath(ctx: Ctx, E: Edges, off: number, foot: number): void {
  ctx.moveTo(-20, bankY(E, -20) + off);
  for (let x = 0; x <= E.UW + 20; x += 20) ctx.lineTo(x, bankY(E, x) + off);
  ctx.lineTo(E.UW + 20, foot);
  ctx.lineTo(-20, foot);
  ctx.closePath();
}

/** Paints the bank, the grass and the walk for rows y0 to y1 (units). */
export function paintGrass(ctx: Ctx, E: Edges, y0: number, y1: number): void {
  if (y1 < E.bank - 90 || y0 > E.path + 12) return;
  const UW = E.UW, foot = Math.min(y1 + 2, E.path);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, y0, UW, Math.min(y1, E.path + 8) - y0); ctx.clip();
  if (y0 < E.bank + 140) {
    // the water's edge: a pale line where it laps, wet earth, then the turf's cut lip
    ctx.beginPath(); bankPath(ctx, E, -5, foot); ctx.fillStyle = css([226, 232, 224]); ctx.fill();
    ctx.beginPath(); bankPath(ctx, E, 0, foot); ctx.fillStyle = css(tone(EARTH, 0.8)); ctx.fill();
    ctx.beginPath(); bankPath(ctx, E, 9, foot); ctx.fillStyle = css(EARTH); ctx.fill();
    // stones in the earth
    for (let x = 0; x < UW; x += 26) {
      if (hash(Math.round(x), 2, 121) > 0.5) continue;
      const by = bankY(E, x) + 14 + hash(Math.round(x), 3, 121) * 22, s = 4 + hash(Math.round(x), 4, 121) * 9;
      ctx.beginPath(); ctx.ellipse(x, by, s, s * 0.62, 0, 0, 6.2832); ctx.fillStyle = css(mix(EARTH, [214, 206, 190], 0.4 + 0.5 * hash(Math.round(x), 5, 121))); ctx.fill();
    }
    ctx.beginPath(); bankPath(ctx, E, 44, foot); ctx.fillStyle = css(tone(GRASS, 0.72)); ctx.fill();
  }
  ctx.beginPath(); bankPath(ctx, E, 50, foot); ctx.fillStyle = css(GRASS); ctx.fill();
  // The walk's pale stone does not stop at the rail's column (it did, at a kerb, and the step in tone stood at the
  // rail's edge): it runs on to the right and is lost in the grass over WALK_OUT, the turf's colour coming over the
  // flags and the blades thickening, so there is no edge to it anywhere.
  const out = (c: RGB): CanvasGradient => {
    const g = ctx.createLinearGradient(RAIL - 30, 0, RAIL + WALK_OUT, 0);
    for (let i = 0; i <= 8; i++) { const t = i / 8; g.addColorStop(t, css(c, 1 - t * t * (3 - 2 * t))); }
    return g;
  };
  // under the rail's column the walk's own pale stone runs up to the water: the bank's dark earth is not laid
  // behind the rail's words
  if (y0 < E.bank + 160) {
    ctx.beginPath();
    ctx.moveTo(-10, bankY(E, -10) - 6);
    for (let x = 0; x <= RAIL + WALK_OUT; x += 20) ctx.lineTo(x, bankY(E, x) - 6);
    for (let x = RAIL + WALK_OUT; x >= -10; x -= 20) ctx.lineTo(x, bankY(E, x) + 82);
    ctx.closePath();
    ctx.fillStyle = out([241, 237, 228]); ctx.fill();
  }
  // the walk: pale flags in files
  const wTop = (x: number) => bankY(E, x) + 78;
  if (y1 > E.bank) {
    const reach = RAIL + WALK_OUT;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(-10, wTop(0) - 26);
    for (let x = 0; x <= reach; x += 20) ctx.lineTo(x, wTop(x) - 26);
    ctx.lineTo(reach, foot); ctx.lineTo(-10, foot); ctx.closePath(); ctx.clip();
    ctx.fillStyle = css(WALK_JOINT); ctx.fillRect(0, y0, reach, y1 - y0);
    const files = [0, 176, RAIL - 34, RAIL + 150, RAIL + 330, reach + 60];
    for (let f = 0; f < files.length - 1; f++) {
      const span = 230 + (f % 3) * 24;
      for (let k = Math.floor((y0 - E.bank) / span) - 1; k <= Math.floor((y1 - E.bank) / span) + 1; k++) {
        const ya = E.bank + k * span + (f % 2 ? 90 : 0) + (hash(k, f, 131) - 0.5) * 50, yb = E.bank + (k + 1) * span + (f % 2 ? 90 : 0) + (hash(k + 1, f, 131) - 0.5) * 50;
        const base = WALK[Math.floor(hash(k, f, 132) * WALK.length)];
        const r = rng(k * 2 + f + 5000);
        fillPoly(ctx, [[files[f] + 3, ya + 3], [files[f + 1] - 3, ya + 3 + r() * 2], [files[f + 1] - 3, yb - 3], [files[f] + 3, yb - 3 - r() * 2]], css(base));
        line(ctx, [files[f] + 6, ya + 5], [files[f + 1] - 6, ya + 5], 1.4, css([250, 248, 242]));
        ctx.fillStyle = css(tone(base, 0.9));
        for (let i = 0; i < 9; i++) ctx.fillRect(files[f] + 10 + r() * 150, ya + 10 + r() * (yb - ya - 20), 2 + r() * 5, 1.5 + r() * 1.5);
      }
    }
    // the walk's head, by the water: a kerb across
    if (y0 < E.bank + 160) {
      ctx.beginPath(); ctx.moveTo(-10, wTop(0) - 26);
      for (let x = 0; x <= reach; x += 20) ctx.lineTo(x, wTop(x) - 26);
      for (let x = reach; x >= -10; x -= 20) ctx.lineTo(x, wTop(x) + 4);
      ctx.closePath(); ctx.fillStyle = css([243, 239, 230]); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-10, wTop(0) + 3);
      for (let x = 0; x <= reach; x += 20) ctx.lineTo(x, wTop(x) + 3);
      ctx.lineWidth = 2; ctx.strokeStyle = css([212, 206, 192]); ctx.stroke();
    }
    // the turf's colour coming over the stone, none under the rail and all of it by the walk's far reach
    const turf = ctx.createLinearGradient(RAIL - 30, 0, reach, 0);
    for (let i = 0; i <= 8; i++) { const t = i / 8; turf.addColorStop(t, css(GRASS, t * t * (3 - 2 * t))); }
    ctx.fillStyle = turf; ctx.fillRect(RAIL - 30, y0, reach - RAIL + 32, y1 - y0);
    ctx.restore();
  }
  // the blades: each one a sliver with its own lean, length and tone; thatch and bare places come and go slowly
  const C = 34;
  for (let t = 0; t < BLADES.length; t++) {
    ctx.beginPath();
    for (let r = Math.floor(y0 / C) - 1; r <= Math.floor(y1 / C) + 1; r++) {
      for (let c = Math.floor((RAIL - 40) / C); c < UW / C + 1; c++) {
        const patch = noise(c / 9, r / 8, 9), thatch = noise(c / 4.3 + 30, r / 3.7, 10), bare = noise(c / 6 + 9, r / 6, 11);
        const wind = (noise(c / 14, r / 11, 12) - 0.5) * 1.6;
        const n = bare > 0.78 ? 3 : 9;
        for (let i = 0; i < n; i++) {
          const h1 = hash(r * 4096 + c, i, 141);
          const pick = Math.min(4, Math.max(0, Math.floor((h1 * 0.62 + patch * 0.5 + (thatch > 0.66 ? 0.3 : 0) - 0.06) * 5)));
          if (pick !== t) continue;
          const bx = (c + hash(r * 4096 + c, i, 142)) * C, by = (r + hash(r * 4096 + c, i, 143)) * C;
          // (none on the walk under the rail; more and more of them over the stone to the right of it)
          if (bx < RAIL - 2 + 10 * hash(r, i, 144) || hash(r * 4096 + c, i, 144) > smooth(RAIL - 60, RAIL + 0.8 * WALK_OUT, bx)) continue;
          if (by < bankY(E, bx) + 34 + 22 * hash(c, i, 145) || by > E.path + 7) continue;
          const len = 13 + 21 * hash(r * 4096 + c, i, 146), lean = (hash(r * 4096 + c, i, 147) - 0.5) * 1.5 + wind, w = 1.5 + 1.3 * hash(r * 4096 + c, i, 148);
          ctx.moveTo(bx - w, by); ctx.lineTo(bx + lean * len * 0.6, by - len); ctx.lineTo(bx + w, by);
        }
      }
    }
    ctx.fillStyle = css(BLADES[t]);
    ctx.fill();
  }
  // bare places: a few dabs of earth; and reeds standing out over the water at the bank
  ctx.beginPath();
  for (let r = Math.floor(y0 / C) - 1; r <= Math.floor(y1 / C) + 1; r++) for (let c = Math.floor(RAIL / C) + 1; c < UW / C + 1; c++) {
    if (noise(c / 6 + 9, r / 6, 11) <= 0.78) continue;
    for (let i = 0; i < 3; i++) { const x = (c + hash(r * 4096 + c, i, 151)) * C, y = (r + hash(r * 4096 + c, i, 152)) * C; if (y > bankY(E, x) + 60 && y < E.path - 8) { ctx.moveTo(x + 5, y); ctx.ellipse(x, y, 3 + 4 * hash(r, c, 153 + i), 1.6 + 1.5 * hash(c, r, 154 + i), 0, 0, 6.2832); } }
  }
  ctx.fillStyle = css(mix(EARTH, GRASS, 0.35)); ctx.fill();
  if (y0 < E.bank + 120) {
    for (const t of [0, 4, 1]) {
      ctx.beginPath();
      for (let x = RAIL + 10; x < UW; x += 13) {
        if (hash(Math.round(x), t, 161) > 0.42 || noise(x / 140, 3, 13) < 0.42) continue;
        const by = bankY(E, x) + 30 + hash(Math.round(x), 1, 162) * 16, len = 32 + 50 * hash(Math.round(x), 2, 162), lean = (hash(Math.round(x), 3, 162) - 0.5) * 0.9;
        ctx.moveTo(x - 2.2, by); ctx.lineTo(x + lean * len, by - len); ctx.lineTo(x + 2.2, by);
      }
      ctx.fillStyle = css(BLADES[t]); ctx.fill();
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------------------------------------------------------------
// The shadows of the trees

interface Seg { a: [number, number, number]; b: [number, number, number]; w: number }
const TREE_CELL = 1500;
const trees = new Map<number, { x: number; y: number; segs: Seg[] }>();

function tree(j: number): { x: number; y: number; segs: Seg[] } {
  let t = trees.get(j);
  if (t) return t;
  const r = rng(7000 + j);
  const segs: Seg[] = [];
  const trunk = 2.3 + r() * 1.2;
  const grow = (a: [number, number, number], dir: [number, number, number], len: number, w: number, depth: number): void => {
    const b: [number, number, number] = [a[0] + dir[0] * len, a[1] + dir[1] * len, a[2] + dir[2] * len];
    segs.push({ a, b, w });
    if (depth >= 5 || w < 0.008) return;
    const kids = depth === 0 ? 3 + Math.floor(r() * 2) : r() < 0.72 ? 2 : 3;
    for (let k = 0; k < kids; k++) {
      const spread = depth === 0 ? 0.75 : 0.5, th = r() * 6.283;
      let d: [number, number, number] = [dir[0] + Math.cos(th) * spread * (0.6 + r()), dir[1] + Math.sin(th) * spread * (0.6 + r()), dir[2] + (depth === 0 ? -0.25 : 0.12 * (r() - 0.4))];
      const n = Math.hypot(d[0], d[1], d[2]);
      d = [d[0] / n, d[1] / n, Math.max(-0.05, d[2] / n)];
      // a kink part way: boughs are not straight
      const mid: [number, number, number] = [b[0] + d[0] * len * 0.36 + (r() - 0.5) * 0.25, b[1] + d[1] * len * 0.36 + (r() - 0.5) * 0.25, b[2] + d[2] * len * 0.36];
      segs.push({ a: b, b: mid, w: w * 0.66 });
      grow(mid, d, len * (0.42 + 0.3 * r()), w * 0.6, depth + 1);
    }
  };
  grow([0, 0, 0], [(r() - 0.5) * 0.12, (r() - 0.5) * 0.12, 1], trunk, 0.17 + r() * 0.08, 0);
  // the first segment is the trunk itself; the boughs carry the crown up
  t = { x: -(140 + r() * 900), y: (j + r()) * TREE_CELL, segs: segs.map((s) => ({ a: s.a, b: s.b, w: s.w })) };
  // lift the crown: boughs rise as they spread
  const seen = new Set<[number, number, number]>();
  for (const s of t.segs) for (const p of [s.a, s.b]) { if (seen.has(p)) continue; seen.add(p); if (p[2] > trunk * 0.98) p[2] += 0.55 * Math.hypot(p[0], p[1]); }
  trees.set(j, t);
  if (trees.size > 40) trees.delete(trees.keys().next().value as number);
  return t;
}

/** Draws the trees' shadows for rows y0 to y1 (units) into `ctx`, opaque: the caller lays them over the ground at
 *  the strength it wants. Branches move in the air a little, and more where the pointer stirs it. */
export function branchShadows(ctx: Ctx, E: Edges, y0: number, y1: number, az: number, alt: number, clock: number, gust: { x: number; y: number; e: number }): void {
  const u = shadowOffset(1, az, alt); // the shadow of one metre of height
  const reach = 15 * Math.abs(u[1]) + 400;
  ctx.strokeStyle = '#000';
  ctx.lineCap = 'round';
  const lo = Math.floor((Math.min(y0, y0 + (u[1] > 0 ? -reach : 0)) - 200) / TREE_CELL), hi = Math.floor((y1 + (u[1] < 0 ? reach : 0) + 200) / TREE_CELL);
  const at = (t: { x: number; y: number }, p: [number, number, number]): Pt => {
    const zr = Math.max(0, p[2] - 2.4) / 8;
    let x = t.x + p[0] * M + u[0] * p[2] + zr * 34 * Math.sin(clock * 0.8 + p[0] * 0.5 + p[1] * 0.4 + t.y) + zr * 14 * Math.sin(clock * 1.7 + p[1] * 1.3);
    let y = t.y + p[1] * M + u[1] * p[2] + zr * 22 * Math.cos(clock * 0.63 + p[0] * 0.4 - p[1] * 0.5 + t.y);
    if (gust.e > 0.01) {
      const d = Math.hypot(x - gust.x, y - gust.y);
      if (d < 520) { const f = (1 - d / 520) ** 2 * gust.e * (0.3 + zr) * 70; x += f * Math.sin(clock * 3.1 + p[2]); y += f * 0.6 * Math.cos(clock * 2.6 + p[0]); }
    }
    return [x, y];
  };
  for (let j = lo; j <= hi; j++) {
    const t = tree(j);
    if (t.y < E.bank + 200 || t.y > E.path + 2600) continue;
    for (const s of t.segs) {
      const a = at(t, s.a), b = at(t, s.b);
      if (Math.max(a[1], b[1]) < y0 - 30 || Math.min(a[1], b[1]) > y1 + 30 || Math.max(a[0], b[0]) < -30 || Math.min(a[0], b[0]) > E.UW + 30) continue;
      ctx.lineWidth = Math.max(3.4, s.w * M);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
  }
}

/** The outline the shadows are kept to: the ground from the bank down (they do not lie on the water). */
export function shadowClip(ctx: Ctx, E: Edges, foot: number): void {
  ctx.beginPath();
  bankPath(ctx, E, 6, foot);
  ctx.clip();
}
