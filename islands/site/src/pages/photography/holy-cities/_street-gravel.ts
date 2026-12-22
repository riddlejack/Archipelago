// The street, Vienna: the Belvedere's gravel and lawn seen looking down, under the cloud of that hour.
//
// What the frame shows of the ground ("The nun at the Belvedere", 31 March): a wide path of pale grey gravel
// (213 to 229 grey), meeting a mown lawn (102,130,51; lighter and darker by the mower's passes) along a cut edge
// with a line of shade under it; long beds of white and violet pansies set into the lawn, and one round bed of bare
// earth; a storm sky (96,115,138 to 149,164,185). So: gravel as fine stipple with its tone, a lawn in the mower's
// stripes with a bed of pansies (paintGravel, in the page), and every frame the cloud's shadow crossing it
// (cloudShadow). Open-Meteo's archive (ERA5, modelled, not measured: _street-cloud.json) has 55 percent cloud at
// 15:00 and 47 at 16:00, wind 13 mph from the north-north-west (325 degrees), and 0.1 to 0.2 mm of rain in each of
// the three hours before: so a little over half the ground is in shadow at a time, the shadow moves toward the
// south-south-east (down the page and to the right, north being up), the gravel is damp in places and a few
// puddles hold the sky. Estimated: the cloud's speed across the ground (far slower here than the wind), the size
// of its shadows (a real cloud's shadow is wider and softer than a window), where the puddles and the damp are.
import { type Ctx, type Edges, type Pt, type RGB, RAIL, blob, clamp, css, hash, mix, noise, rng, smooth } from './_street-kit';

const GRAVEL: RGB = [239, 237, 231];
const DAMP: RGB = [220, 215, 206];
const DOTS: RGB[] = [[208, 203, 194], [250, 249, 245], [226, 218, 203], [198, 196, 192], [232, 226, 214]];
const LAWN: RGB[] = [[160, 186, 100], [140, 168, 84]];
const SKY: RGB = [208, 219, 233];

const lawnX = (E: Edges) => Math.round(E.UW * 0.6);
const lawnTop = (E: Edges) => E.path + 470;
/** How damp the gravel is at a place, about 0 to 1: nothing under the rail's column, coming on beyond it. */
const damp = (x: number, y: number) => noise(x / 420, y / 330, 41) + 0.22 * noise(x / 70, y / 60, 42) - 0.4 * (1 - smooth(RAIL - 60, RAIL + 420, x));

export interface Puddle { pts: Pt[]; cx: number; cy: number; r: number }
/** The puddles whose middles lie in rows y0 to y1 (units), give or take their size: few, each lying where the path
 *  dips, long and uneven as standing water is. */
export function puddles(E: Edges, y0: number, y1: number): Puddle[] {
  const out: Puddle[] = [];
  const P = 1150;
  for (let k = Math.floor((y0 - E.path - 400) / P); k <= Math.floor((y1 - E.path + 400) / P); k++) {
    if (k < 0 || hash(k, 0, 171) > 0.72) continue;
    const cx = RAIL + 230 + hash(k, 0, 172) * (lawnX(E) - RAIL - 520), cy = E.path + 220 + (k + 0.2 + 0.6 * hash(k, 0, 173)) * P, r = 64 + 60 * hash(k, 0, 174);
    const n = 22, pts: Pt[] = [], tilt = (hash(k, 0, 175) - 0.5) * 0.7, ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * 6.283;
      // its outline: two slow lobes and the gravel's own unevenness
      const q = r * (0.62 + 0.3 * noise(Math.cos(a) * 1.3 + k * 7.1, Math.sin(a) * 1.3, 176) + 0.22 * noise(Math.cos(a) * 3.4 + k * 3.3, Math.sin(a) * 3.4, 177));
      const px = Math.cos(a) * q * 1.75, py = Math.sin(a) * q * 0.62;
      pts.push([cx + px * ct - py * st, cy + px * st + py * ct]);
    }
    out.push({ pts, cx, cy, r });
  }
  return out;
}

/** Paints the gravel, the lawn's edge, the striped lawn and its bed for rows y0 to y1 (units). */
export function paintGravel(ctx: Ctx, E: Edges, y0: number, y1: number): void {
  if (y1 < E.path - 4) return;
  const UW = E.UW, a = Math.max(y0, E.path);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, a, UW, y1 - a); ctx.clip();
  ctx.fillStyle = css(GRAVEL); ctx.fillRect(0, a, UW, y1 - a);
  // damp places: the same stones, darker, their edge only where the stones' own edges are
  const D = 13;
  ctx.beginPath();
  for (let r = Math.floor(a / D) - 1; r <= Math.floor(y1 / D) + 1; r++) for (let c = Math.floor(RAIL / D); c < UW / D + 1; c++) {
    const x = (c + hash(r, c, 181) - 0.5) * D, y = (r + hash(r, c, 182) - 0.5) * D;
    // its edge is the stones' own: a stone is wet or it is not, more of them toward the middle
    if (damp(x, y) > 0.7 + 0.16 * hash(r, c, 180)) { const q = D * (0.5 + 0.35 * hash(r, c, 179)); ctx.moveTo(x + q, y); ctx.arc(x, y, q, 0, 6.2832); }
  }
  ctx.fillStyle = css(DAMP); ctx.fill();
  // the stones: fine stipple in five tones, a little larger and darker where feet have turned it over
  for (let t = 0; t < DOTS.length; t++) {
    ctx.beginPath();
    for (let r = Math.floor(a / D) - 1; r <= Math.floor(y1 / D) + 1; r++) for (let c = -1; c < UW / D + 1; c++) {
      const worn = noise(c / 20, r / 26, 43);
      for (let i = 0; i < 3; i++) {
        const h1 = hash(r * 4096 + c, i, 183);
        if (Math.floor(h1 * DOTS.length) !== t) continue;
        const x = (c + hash(r * 4096 + c, i, 184)) * D, y = (r + hash(r * 4096 + c, i, 185)) * D;
        if (x < RAIL && (t === 0 || t === 3) && i > 0) continue; // under the rail's column, fewer of the dark stones
        const s = 1.5 + 2.9 * hash(r * 4096 + c, i, 186) * (0.6 + 0.8 * worn);
        ctx.rect(x, y, s * (1 + 0.5 * hash(c, r, 187 + i)), s);
      }
    }
    ctx.fillStyle = css(DOTS[t]); ctx.fill();
  }
  // larger pebbles, each with its lit side
  for (let r = Math.floor(a / 60) - 1; r <= Math.floor(y1 / 60) + 1; r++) for (let c = Math.floor(RAIL / 60); c < UW / 60 + 1; c++) {
    if (hash(r, c, 188) > 0.3) continue;
    const x = (c + hash(r, c, 189)) * 60, y = (r + hash(r, c, 190)) * 60, s = 3.5 + 4.5 * hash(r, c, 191);
    ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.72, hash(r, c, 192) * 3, 0, 6.2832); ctx.fillStyle = css([196, 190, 180]); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x - s * 0.2, y - s * 0.2, s * 0.62, s * 0.4, hash(r, c, 192) * 3, 0, 6.2832); ctx.fillStyle = css([247, 245, 240]); ctx.fill();
  }
  // puddles: water lying in the gravel. Round each the stones are wet and dark, thinning outward stone by stone; the
  // water holds the sky (the storm sky of the frame, lighter toward one side); its edge is the stones' own, some
  // standing in the shallows, and nothing is drawn round it
  for (const p of puddles(E, y0, y1)) {
    const rr = rng(Math.round(p.cx * 3 + p.cy));
    const grow = (k: number): Pt[] => p.pts.map((q): Pt => [p.cx + (q[0] - p.cx) * k, p.cy + (q[1] - p.cy) * k]);
    // the damp margin: wet stones, most of them near the water
    ctx.fillStyle = css([204, 198, 187]);
    ctx.beginPath();
    for (let i = 0; i < 1300; i++) {
      const q = p.pts[Math.floor(rr() * p.pts.length)], t = 0.9 + 0.75 * rr() ** 1.8, s = 1.5 + rr() * 2.6;
      const x = p.cx + (q[0] - p.cx) * t + (rr() - 0.5) * 34, y = p.cy + (q[1] - p.cy) * t + (rr() - 0.5) * 20;
      ctx.moveTo(x + s, y); ctx.ellipse(x, y, s, s * 0.8, 0, 0, 6.2832);
    }
    ctx.fill();
    ctx.fillStyle = css([186, 181, 172]);
    ctx.beginPath();
    for (let i = 0; i < 520; i++) {
      const q = p.pts[Math.floor(rr() * p.pts.length)], t = 0.92 + 0.26 * rr() ** 1.6, s = 1.3 + rr() * 2.2;
      const x = p.cx + (q[0] - p.cx) * t + (rr() - 0.5) * 22, y = p.cy + (q[1] - p.cy) * t + (rr() - 0.5) * 12;
      ctx.moveTo(x + s, y); ctx.ellipse(x, y, s, s * 0.8, 0, 0, 6.2832);
    }
    ctx.fill();
    // the water: the sky in it
    ctx.save(); ctx.beginPath(); blob(ctx, p.pts); ctx.clip();
    const sg = ctx.createLinearGradient(p.cx - p.r * 1.6, p.cy - p.r * 0.5, p.cx + p.r * 1.6, p.cy + p.r * 0.5);
    sg.addColorStop(0, css([222, 230, 240])); sg.addColorStop(0.55, css(SKY)); sg.addColorStop(1, css([176, 190, 210]));
    ctx.fillStyle = sg; ctx.fillRect(p.cx - p.r * 2, p.cy - p.r * 1.4, p.r * 4, p.r * 2.8);
    // the shallows: the bed showing through at its edge
    ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(196,192,184,0.5)'; ctx.beginPath(); blob(ctx, p.pts); ctx.stroke();
    ctx.restore();
    // stones standing in the shallows and lying over the water's edge: the edge is theirs
    for (const [col, n, k0, k1] of [[[214, 209, 199], 150, 0.84, 1.04], [[236, 233, 226], 110, 0.8, 1.02], [[198, 193, 184], 90, 0.9, 1.05]] as [RGB, number, number, number][]) {
      ctx.fillStyle = css(col);
      ctx.beginPath();
      const ring = grow(1);
      for (let i = 0; i < n; i++) {
        const j = Math.floor(rr() * ring.length), u = rr(), qa = ring[j], qb = ring[(j + 1) % ring.length], t = k0 + (k1 - k0) * rr(), s = 1.6 + rr() * 3.4;
        const ex = qa[0] + (qb[0] - qa[0]) * u, ey = qa[1] + (qb[1] - qa[1]) * u;
        const x = p.cx + (ex - p.cx) * t, y = p.cy + (ey - p.cy) * t;
        ctx.moveTo(x + s, y); ctx.ellipse(x, y, s * (1 + 0.5 * rr()), s * 0.75, rr() * 3, 0, 6.2832);
      }
      ctx.fill();
    }
  }
  // the lawn: the mower's stripes, short blades, a cut edge with its line of shade, a bed of pansies
  const lx = lawnX(E), lt = lawnTop(E);
  if (y1 > lt - 20) {
    const R = 120;
    const panel = (g: number) => { ctx.beginPath(); ctx.moveTo(lx + g + R, lt + g); ctx.lineTo(UW + 40, lt + g); ctx.lineTo(UW + 40, y1 + 40); ctx.lineTo(lx + g, y1 + 40); ctx.lineTo(lx + g, lt + g + R); ctx.quadraticCurveTo(lx + g, lt + g, lx + g + R, lt + g); ctx.closePath(); };
    panel(-9); ctx.fillStyle = css([190, 184, 172]); ctx.fill();
    panel(-3); ctx.fillStyle = css([112, 100, 80]); ctx.fill();
    ctx.save(); panel(0); ctx.clip();
    for (let x = lx - 60, i = 0; x < UW + 40; x += 172, i++) { ctx.fillStyle = css(LAWN[i % 2]); ctx.fillRect(x, Math.max(a, lt), 172.5, y1 - Math.max(a, lt) + 2); }
    const C = 20;
    for (let t = 0; t < 3; t++) {
      ctx.beginPath();
      for (let r = Math.floor(Math.max(a, lt) / C) - 1; r <= Math.floor(y1 / C) + 1; r++) for (let c = Math.floor(lx / C) - 1; c < UW / C + 1; c++) for (let i = 0; i < 4; i++) {
        if (Math.floor(hash(r * 4096 + c, i, 201) * 3) !== t) continue;
        const x = (c + hash(r * 4096 + c, i, 202)) * C, y = (r + hash(r * 4096 + c, i, 203)) * C, len = 6 + 8 * hash(r * 4096 + c, i, 204);
        const stripe = Math.floor((x - lx + 60) / 172) % 2 ? 1 : -1; // the mower lays each pass the other way
        ctx.moveTo(x - 1.2, y); ctx.lineTo(x + (hash(r, c, 205 + i) - 0.5) * 5, y + stripe * len); ctx.lineTo(x + 1.2, y);
      }
      ctx.fillStyle = css([[120, 150, 70], [176, 198, 112], [150, 176, 90]][t] as RGB); ctx.fill();
    }
    // the bed: a long lozenge of earth along the lawn's edge, pansies in white and violet with their leaves
    for (let k = Math.floor((y0 - lt) / 1500) - 1; k <= Math.floor((y1 - lt) / 1500); k++) {
      if (k < 0) continue;
      const bx = lx + 330, top = lt + 200 + k * 1500, len = 980, hw = 84;
      if (top > y1 + 20 || top + len < y0 - 20) continue;
      ctx.beginPath(); (ctx as Ctx & { roundRect: (...a: number[]) => void }).roundRect(bx - hw, top, hw * 2, len, hw);
      ctx.fillStyle = css([150, 130, 106]); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = css([112, 98, 78]); ctx.stroke();
      const rr = rng(400 + k);
      for (let i = 0; i < 520; i++) {
        const v = rr(), u = (rr() - 0.5) * 2, half = hw * Math.min(1, Math.sin(Math.PI * clamp(v * 0.96 + 0.02)) * 3);
        const x = bx + u * half * 0.9, y = top + 14 + v * (len - 28), kind = rr();
        if (y < y0 - 12 || y > y1 + 12) { rr(); continue; }
        if (kind < 0.34) { ctx.beginPath(); ctx.ellipse(x, y, 7, 3.6, rr() * 3, 0, 6.2832); ctx.fillStyle = css([96, 134, 66]); ctx.fill(); continue; }
        const col: RGB = kind < 0.62 ? [250, 250, 246] : kind < 0.86 ? [142, 100, 186] : [92, 56, 136];
        const s = 5 + rr() * 2.6;
        ctx.fillStyle = css(col);
        for (let p = 0; p < 5; p++) { const an = (p / 5) * 6.283 + i; ctx.beginPath(); ctx.arc(x + Math.cos(an) * s * 0.62, y + Math.sin(an) * s * 0.62, s * 0.62, 0, 6.2832); ctx.fill(); }
        ctx.beginPath(); ctx.arc(x, y, s * 0.3, 0, 6.2832); ctx.fillStyle = css(kind < 0.62 ? [96, 64, 140] : [246, 214, 90]); ctx.fill();
      }
    }
    ctx.restore();
  }
  // the border where the Arno's grass ends: a cut edge, the earth under it, and a line of setts
  if (y0 < E.path + 40) {
    // (pale under the rail's column, where the rail's words pass over it)
    const edge = (pale: RGB, dark: RGB) => { const g = ctx.createLinearGradient(RAIL - 30, 0, RAIL + 400, 0); g.addColorStop(0, css(pale)); g.addColorStop(1, css(dark)); return g; };
    ctx.fillStyle = edge([214, 208, 196], [112, 100, 80]); ctx.fillRect(0, E.path, UW, 7);
    for (let x = -hash(5, 5, 211) * 60; x < UW; x += 58 + 30 * hash(Math.round(x), 1, 211)) {
      const w = 54 + 26 * hash(Math.round(x), 2, 211);
      ctx.fillStyle = css(mix([236, 233, 226], [220, 216, 206], hash(Math.round(x), 3, 211)));
      ctx.fillRect(x + 2, E.path + 9, w - 4, 22);
      ctx.fillStyle = css([252, 251, 247]); ctx.fillRect(x + 3, E.path + 9, w - 6, 2);
    }
    ctx.fillStyle = edge([222, 217, 207], [198, 192, 180]); ctx.fillRect(0, E.path + 31, UW, 3);
  }
  ctx.restore();
}

/** The cloud's cover at a place and time, 0 (sun) to 1 (shadow): two sizes of soft cloud drifting from 325 degrees. */
export function cover(x: number, y: number, t: number): number {
  const wx = 0.57 * 62 * t, wy = 0.82 * 62 * t;
  const n = 0.64 * noise((x - wx) / 1150, (y - wy) / 860, 51) + 0.36 * noise((x - wx * 1.25) / 430, (y - wy * 1.25) / 340, 52);
  return smooth(0.42, 0.56, n);
}

/** Fills `img` (gw by gh cells of `cell` units, its top-left at (0, y0)) with the cloud's shadow: its strength `k`,
 *  opened round the pointer's patch of sun. */
export function cloudShadow(img: ImageData, cell: number, y0: number, t: number, k: number, spot: { x: number; y: number; k: number }): void {
  const d = img.data, gw = img.width, gh = img.height;
  for (let j = 0; j < gh; j++) {
    const y = y0 + (j + 0.5) * cell;
    for (let i = 0; i < gw; i++) {
      const x = (i + 0.5) * cell;
      let c = cover(x, y, t);
      if (spot.k > 0.01) { const dd = ((x - spot.x) ** 2 + (y - spot.y) ** 2) / (300 * 300); c *= 1 - spot.k * Math.exp(-dd * 1.2); }
      const o = (j * gw + i) * 4;
      // lighter over the rail's column, which keeps to the pale end
      d[o] = 56; d[o + 1] = 64; d[o + 2] = 92; d[o + 3] = Math.round(255 * (0.24 + 0.2 * smooth(RAIL - 60, RAIL + 520, x)) * k * c);
    }
  }
}
