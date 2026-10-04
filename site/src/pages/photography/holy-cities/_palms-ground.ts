// What stands behind the palms and lies under them (_palms.ts): the pale sky and the colonnade's light during the
// passage, and the square's paving as the section's ground.
//
// The sky and colonnade are after rome-first-20250413-009 ("The square, full"): a white overcast sky (237,247,255 in
// the frame), Bernini's colonnade as a pale curved band (its travertine 167,160,153, the lit shafts 223,218,211),
// drawn small and enlarged so it stands out of focus behind the fronds, as the backgrounds of Jack's frames do. Only
// what that frame shows: the attic's statues as soft marks, the entablature, the shafts and the dark between them.
//
// The paving: St Peter's Square is paved with sampietrini (small dark setts; drawn 12 cm deep, my estimate from
// Jack's frame rome-first-20250413-002), crossed by radiating bands of travertine (sources in _palms.ts). Drawn from
// above at PX_PER_M, each sett its own size and tone from a hash of its course and place (nothing repeats), the
// travertine bands in slabs with their bedding lines.
// It is drawn PALE: the setts' dark grey is taken up to a light ground so the rail's dark ink reads on it (every
// colour here is at luminance 0.65 or more; under the fronds' shadows, drawn by _palms.ts, the darkest pixel
// measured 0.46); the pattern is the square's, the tone is not.

export const PX_PER_M = 280;
const PITCH = 0.12 * PX_PER_M; // one sett and its joint
export const GROUND_HAZE = 'rgb(232,229,222)';
const JOINT = 'rgb(213,209,202)';
const SETTS = ['rgb(222,218,211)', 'rgb(226,222,215)', 'rgb(229,226,219)', 'rgb(232,229,223)', 'rgb(236,233,227)'];
const TRAVERTINE = 'rgb(244,241,234)';
const TRAVERTINE_LINE = 'rgb(222,217,207)';
/** The stand-in for the Western Wall's sunlit stone, above the passage on the lab page. */
export const STONE = 'rgb(203,190,167)';

export interface Rect { left: number; top: number; right: number; bottom: number }

function hash2(a: number, b: number): number {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** The sky and the colonnade, drawn into a small canvas (the caller enlarges it: that is its focus). Its foot is
 *  transparent over `foot` of its height, so the paving shows through as the scene lifts away. */
export function skyScene(W: number, H: number, foot: number): HTMLCanvasElement {
  const k = 1 / 5;
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(W * k));
  c.height = Math.max(2, Math.round(H * k));
  const g = c.getContext('2d')!;
  g.scale(c.width / W, c.height / H);
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, 'rgb(224,235,246)');
  sky.addColorStop(0.42, 'rgb(238,243,247)');
  sky.addColorStop(0.62, 'rgb(244,243,239)');
  sky.addColorStop(1, 'rgb(236,232,224)');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // the colonnade: a shallow arc across the window, drawn into its own small canvas and blurred (out of focus)
  const far = document.createElement('canvas');
  far.width = c.width; far.height = c.height;
  const q = far.getContext('2d')!;
  q.scale(c.width / W, c.height / H);
  const top = (x: number) => H * 0.535 - H * 0.03 * ((x / W - 0.6) * 2) ** 2;
  const colH = H * 0.15;
  const ent = H * 0.034;
  const step = Math.max(5, W / 84);
  // the shade between the shafts, then the shafts
  q.fillStyle = 'rgb(203,197,188)';
  q.beginPath();
  q.moveTo(-10, top(-10) + ent);
  for (let x = -10; x <= W + 10; x += 20) q.lineTo(x, top(x) + ent);
  for (let x = W + 10; x >= -10; x -= 20) q.lineTo(x, top(x) + ent + colH);
  q.closePath();
  q.fill();
  q.fillStyle = 'rgb(229,225,217)';
  for (let x = -step; x < W + step; x += step) q.fillRect(x, top(x) + ent, step * 0.5, colH);
  // the entablature and the attic, and the statues over the shafts
  q.fillStyle = 'rgb(224,219,210)';
  q.beginPath();
  q.moveTo(-10, top(-10));
  for (let x = -10; x <= W + 10; x += 20) q.lineTo(x, top(x));
  for (let x = W + 10; x >= -10; x -= 20) q.lineTo(x, top(x) + ent);
  q.closePath();
  q.fill();
  q.fillStyle = 'rgb(214,209,201)';
  for (let x = -step; x < W + step; x += step * 2) q.fillRect(x + step * 0.1, top(x) - H * 0.022, step * 0.42, H * 0.024);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  if ('filter' in g) g.filter = `blur(${Math.max(1, c.height / 190).toFixed(2)}px)`;
  g.drawImage(far, 0, 0);
  g.restore();
  // the square below it: light on a pale ground, nothing drawn in it
  const low = g.createLinearGradient(0, H * 0.6, 0, H);
  low.addColorStop(0, 'rgba(238,235,228,0)');
  low.addColorStop(0.42, 'rgba(238,235,228,1)');
  low.addColorStop(1, 'rgba(232,229,222,1)');
  g.fillStyle = low;
  g.fillRect(0, H * 0.6, W, H * 0.4);
  // the foot lets the paving through
  g.globalCompositeOperation = 'destination-out';
  const f = g.createLinearGradient(0, H * (1 - foot), 0, H);
  f.addColorStop(0, 'rgba(0,0,0,0)');
  f.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = f;
  g.fillRect(0, H * (1 - foot), W, H * foot + 2);
  return c;
}

export interface Band { c: number; slope: number; width: number }

/** The paving between window rows y0 and y1, the page having travelled `gy0` (the page offset of the window's top).
 *  Setts wholly under a rectangle in `skip` are not drawn. */
export function drawPaving(ctx: CanvasRenderingContext2D, W: number, y0: number, y1: number, gy0: number, skip: Rect[], bands: Band[]): void {
  ctx.fillStyle = JOINT;
  ctx.fillRect(0, y0, W, y1 - y0);
  const r0 = Math.floor((y0 + gy0) / PITCH), r1 = Math.floor((y1 + gy0) / PITCH);
  // each course is walked from a fixed origin left of the window, so a sett's size and tone never depend on the window
  const round = typeof (ctx as { roundRect?: unknown }).roundRect === 'function';
  for (let tone = 0; tone < SETTS.length; tone++) {
    ctx.beginPath();
    for (let r = r0; r <= r1; r++) {
      const y = r * PITCH - gy0;
      let x = -PITCH * (1 + hash2(r, 7));
      for (let c = 0; x < W; c++) {
        const h = hash2(r, c);
        const wide = PITCH * (0.72 + 0.62 * hash2(c + 101, r));
        const x0 = x;
        x += wide;
        if (x < 0) continue;
        // tone: the sett's own, over slow patches of wear
        const patch = 0.5 + 0.5 * Math.sin(x0 / 310 + Math.sin((y + gy0) / 270) * 1.7 + r * 0.05);
        if (Math.min(4, Math.floor((0.62 * h + 0.38 * patch) * 5)) !== tone) continue;
        const cx = x0 + wide / 2, cy = y + PITCH / 2;
        let under = false;
        for (let i = 0; i < skip.length; i++) { const s = skip[i]; if (cx > s.left + PITCH && cx < s.right - PITCH && cy > s.top + PITCH && cy < s.bottom - PITCH) { under = true; break; } }
        if (under) continue;
        const a = hash2(c, r + 911), b = hash2(r + 53, c + 17);
        const l = 0.8 + a * 1.8, t = 0.8 + b * 2, rr = 0.8 + (1 - a) * 1.6, bb = 0.8 + (1 - b) * 1.8;
        const ya = Math.max(y0, y + t), yb = Math.min(y1, y + PITCH - bb);
        if (yb - ya < 1) continue;
        if (round) ctx.roundRect(x0 + l, ya, wide - l - rr, yb - ya, 3 + 3 * h);
        else ctx.rect(x0 + l, ya, wide - l - rr, yb - ya);
      }
    }
    ctx.fillStyle = SETTS[tone];
    ctx.fill();
  }
  // the travertine bands, in slabs, with the stone's bedding lines along them
  for (let i = 0; i < bands.length; i++) {
    const B = bands[i];
    const xa = B.c + B.slope * (y0 + gy0), xb = B.c + B.slope * (y1 + gy0);
    if (Math.max(xa, xb) + B.width < 0 || Math.min(xa, xb) - B.width > W) continue;
    const hw = B.width / 2;
    ctx.fillStyle = TRAVERTINE;
    ctx.beginPath();
    ctx.moveTo(xa - hw, y0); ctx.lineTo(xa + hw, y0); ctx.lineTo(xb + hw, y1); ctx.lineTo(xb - hw, y1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = TRAVERTINE_LINE;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(xa - hw, y0); ctx.lineTo(xb - hw, y1);
    ctx.moveTo(xa + hw, y0); ctx.lineTo(xb + hw, y1);
    const slab = 1.5 * PX_PER_M;
    for (let s = Math.floor((y0 + gy0) / slab); s <= Math.floor((y1 + gy0) / slab) + 1; s++) {
      const y = s * slab + hash2(s, i + 3) * 60 - gy0;
      if (y > y0 && y < y1) { const x = B.c + B.slope * (y + gy0); ctx.moveTo(x - hw, y); ctx.lineTo(x + hw, y); }
    }
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath();
    const cell = 46;
    for (let q = Math.floor((y0 + gy0) / cell); q <= Math.floor((y1 + gy0) / cell); q++) {
      for (let j = 0; j < 3; j++) {
        const h = hash2(q * 3 + j, i + 31);
        const y = (q + hash2(q, j + 5 + i)) * cell - gy0;
        if (y <= y0 + 1 || y >= y1 - 1) continue;
        const x = B.c + B.slope * (y + gy0) + (h - 0.5) * (B.width - 30);
        const len = 6 + hash2(j + i, q) * 26;
        // the bedding runs along the band
        ctx.moveTo(x, y); ctx.lineTo(x + B.slope * len, Math.min(y1, y + len));
      }
    }
    ctx.stroke();
  }
}
