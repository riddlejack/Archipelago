// The leaf sheet: twenty-one sprays drawn when the world opens, one for each kind of foliage. Each stands on its twig, foot at
// the bottom of its square. Red is how light a leaf is (under about a quarter it is twig), green and blue the way it is
// tilted, alpha where there is any. Its smaller copies are made here too, each holding the same share of leaf as the first,
// so a crown neither thins nor thickens as it goes away.
import * as THREE from 'three/webgpu';
import { mulberry } from './noise';
import { CELL } from './tree-grow';

export const SHEET = 5;
type Leaf = 'delta' | 'round' | 'lobed' | 'lance' | 'oval' | 'palmate' | 'heart' | 'fan';
interface Spray {
  /** leaf: shape, length and width in 384ths of the square */
  leaf: Leaf; len: number; wid: number;
  /** side twigs, the angle they leave at, their longest reach (of the square), and twigs on them */
  twigs: number; angle: number; reach: number; sub: number;
  /** a leaf every so many units along a twig, how far it stands off, how much it hangs */
  gap: number; off: number; hang?: number;
}

export function leafSheet(size = 384): THREE.DataTexture {
  const S = size / 384, cv = document.createElement('canvas');
  cv.width = cv.height = size * SHEET;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  let r = mulberry(4);
  g.lineCap = 'round';
  const ink = (tone: number, nx: number, ny: number) => `rgb(${Math.round(255 * Math.min(1, Math.max(0, tone)))},${Math.round(127.5 + 127 * Math.max(-1, Math.min(1, nx)))},${Math.round(127.5 + 127 * Math.max(-1, Math.min(1, ny)))})`;

  const half = (shape: Leaf, L: number, W: number, s: number) => {
    g.beginPath();
    g.moveTo(0, 0);
    if (shape === 'delta') { g.bezierCurveTo(L * 0.02, s * W * 0.55, L * 0.16, s * W * 0.62, L * 0.30, s * W * 0.46); g.quadraticCurveTo(L * 0.62, s * W * 0.20, L, 0); }
    else if (shape === 'round') g.bezierCurveTo(-L * 0.02, s * W * 0.72, L * 0.86, s * W * 0.72, L, 0);
    else if (shape === 'oval') { g.quadraticCurveTo(L * 0.35, s * W * 0.95, L, 0); }
    else if (shape === 'lance') { g.quadraticCurveTo(L * 0.42, s * W * 1.0, L, 0); }
    else if (shape === 'heart') { g.bezierCurveTo(-L * 0.10, s * W * 0.20, -L * 0.10, s * W * 0.62, L * 0.22, s * W * 0.60); g.quadraticCurveTo(L * 0.66, s * W * 0.48, L * 1.04, 0); }
    else if (shape === 'fan') { g.lineTo(L * 0.30, s * W * 0.06); g.lineTo(L * 0.80, s * W * 0.72); g.quadraticCurveTo(L * 1.05, s * W * 0.40, L * 0.98, s * W * 0.08); g.lineTo(L * 0.78, 0); }
    else if (shape === 'palmate') { // a plane's or a maple's: two broad points a side and one ahead
      g.lineTo(L * 0.04, s * W * 0.20); g.lineTo(-L * 0.02, s * W * 0.52); g.lineTo(L * 0.22, s * W * 0.42); g.lineTo(L * 0.42, s * W * 0.76); g.lineTo(L * 0.52, s * W * 0.32); g.lineTo(L * 0.72, s * W * 0.26); g.lineTo(L, 0);
    } else { // three lobes a side
      g.lineTo(L * 0.10, s * W * 0.18); g.lineTo(L * 0.16, s * W * 0.46); g.lineTo(L * 0.34, s * W * 0.26);
      g.lineTo(L * 0.50, s * W * 0.58); g.lineTo(L * 0.62, s * W * 0.24); g.lineTo(L * 0.84, s * W * 0.32); g.lineTo(L, 0);
    }
    g.closePath();
    g.fill();
  };
  const leaf = (shape: Leaf, x: number, y: number, a: number, L: number, W: number, tone: number, tx = 0, ty = 0) => {
    // a leaf seen partly edge on is narrower, and its two halves face different ways
    const roll = (r() - 0.5) * 1.7, pitch = (r() - 0.5) * 1.1, c = Math.cos(a), s = Math.sin(a), k = 0.35 + 0.65 * Math.cos(roll * 0.9);
    g.save();
    g.translate(x, y);
    g.rotate(a);
    for (const q of [-1, 1]) {
      const across = Math.sin(roll) * 0.8 + q * 0.32, along = Math.sin(pitch) * 0.6;
      g.fillStyle = ink(tone * (q > 0 ? 1 : 0.88), c * along - s * across + tx, -(s * along + c * across) + ty);
      half(shape, L, W * k, q);
    }
    g.restore();
  };
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, tone: number, nx = 0, ny = 0) => {
    g.strokeStyle = ink(tone, nx, ny);
    g.lineWidth = w;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  };
  const cell = (i: number, draw: () => void) => {
    r = mulberry(4 + i * 7); // its own chance, so that a new picture leaves the others as they were
    g.save();
    g.beginPath();
    g.rect((i % SHEET) * size + 3, Math.floor(i / SHEET) * size + 3, size - 6, size - 6);
    g.clip();
    g.translate((i % SHEET) * size + size / 2, Math.floor(i / SHEET) * size + size * 0.985);
    g.scale(S, S); // from here the square is 384 wide, its foot at 0, 0 and up is minus y
    draw();
    g.restore();
  };

  const spray = (p: Spray) => () => {
    // each side twig is a small spray of its own, at its own depth and tilt, with air between it and the next
    type Twig = { depth: number; tx: number; ty: number; leaves: [number, number, number, number][]; wood: [number, number, number, number, number][] };
    const all: Twig[] = [];
    const run = (tw: Twig, x: number, y: number, a: number, L: number, w: number, bare: number, sub: number) => {
      const steps = Math.max(3, Math.round(L / 11)), d = L / steps;
      let since = 0;
      for (let i = 0; i < steps; i++) {
        const nx = x + Math.cos(a) * d, ny = y + Math.sin(a) * d, t = (i + 1) / steps;
        tw.wood.push([x, y, nx, ny, w * (1 - 0.7 * t) + 0.8]);
        x = nx; y = ny;
        a += (r() - 0.5) * 0.22;
        since += d;
        while (since > p.gap) {
          since -= p.gap;
          if (t > bare) for (const s of [-1, 1]) if (r() < 0.9) {
            let b = a + s * (0.75 + r() * 0.75);
            if (p.hang) b += (Math.PI / 2 - b) * p.hang * (0.6 + 0.4 * r());
            tw.leaves.push([x + Math.cos(b) * p.off, y + Math.sin(b) * p.off, b, 0.72 + r() * 0.5]);
          }
        }
        if (sub > 0 && t > bare && i < steps - 1 && r() < (sub * 1.2) / steps) run(tw, x, y, a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.35), L * (0.30 + 0.16 * r()) * (1.25 - t * 0.6), w * 0.6, 0, 0);
      }
      tw.leaves.push([x, y, a, 1.05]);
    };
    const twig = (depth = r()): Twig => { const t = { depth, tx: (r() - 0.5) * 1.1, ty: (r() - 0.5) * 1.1, leaves: [], wood: [] }; all.push(t); return t; };
    const stem = twig(0.6);
    run(stem, 0, 0, -Math.PI / 2, 300, 6, 0.55, 0);
    const on = stem.wood;
    for (let k = 0; k < p.twigs; k++) {
      const t = 0.10 + 0.76 * ((k + 0.6 * r()) / p.twigs), s = k % 2 ? 1 : -1, L = 384 * p.reach * (Math.sin(Math.PI * (0.25 + 0.55 * t)) * 0.95 + 0.05) * (0.32 + 0.90 * r()); // uneven, so a spray is never the shape of a leaf
      const q = on[Math.min(on.length - 1, Math.floor(t * on.length))];
      run(twig(), q[0], q[1], -Math.PI / 2 + s * (p.angle + (r() - 0.5) * 0.35) * (1 - 0.30 * t), L, 3.4, 0.30, p.sub);
    }
    all.sort((a, b) => a.depth - b.depth);
    for (const t of all) {
      for (const [x0, y0, x1, y1, w] of t.wood) line(x0, y0, x1, y1, w, 0.10 + 0.07 * r());
      for (const [x, y, a, q] of t.leaves) leaf(p.leaf, x, y, a, p.len * q, p.wid * q, 0.20 + 0.44 * t.depth + 0.40 * r(), t.tx, t.ty);
    }
  };

  /** Needles on twigs: `n` a unit length, each `l` long. */
  const needles = (x: number, y: number, a: number, L: number, l: number, n: number, w: number, open: number, tone: number) => {
    const m = Math.round(L * n), c = Math.cos(a), s = Math.sin(a);
    line(x, y, x + c * L, y + s * L, 2.4, 0.13);
    for (let i = 0; i < m; i++) {
      const t = i / m, px = x + c * L * t, py = y + s * L * t, q = i % 2 ? 1 : -1, b = a + q * (open * (0.55 + 0.6 * r())) * (1 - 0.35 * t), k = l * (0.75 + 0.45 * r()) * (1.05 - 0.35 * t);
      line(px, py, px + Math.cos(b) * k, py + Math.sin(b) * k, w, tone * (0.55 + 0.65 * r()), Math.cos(b) * 0.55, -Math.sin(b) * 0.55);
    }
  };
  const fan = (twigs: number, angle: number, reach: number, sub: number, draw: (x: number, y: number, a: number, L: number, tone: number) => void, stem = 330) => () => {
    const all: [number, number, number, number, number][] = [];
    for (let k = 0; k < twigs; k++) {
      const t = 0.02 + 0.88 * (k / twigs), s = k % 2 ? 1 : -1, L = 384 * reach * (1.02 - 0.80 * t) * (0.75 + 0.4 * r()) * (t < 0.12 ? 0.75 : 1), a = -Math.PI / 2 + s * angle * (1 + (r() - 0.5) * 0.3);
      all.push([0, -stem * t, a, L, r()]);
      for (let j = 0; j < sub; j++) {
        const q = 0.22 + 0.62 * ((j + r() * 0.6) / sub), b = a + (j % 2 ? 1 : -1) * (0.55 + 0.25 * r());
        all.push([Math.cos(a) * L * q, -stem * t + Math.sin(a) * L * q, b, L * (0.52 - 0.32 * q) * (0.8 + 0.5 * r()), r()]);
      }
    }
    all.push([0, 0, -Math.PI / 2, stem + 26, 0.8]);
    all.sort((a, b) => a[4] - b[4]);
    all.forEach(([x, y, a, L, d]) => draw(x, y, a, L, 0.34 + 0.62 * d));
  };

  cell(CELL.oak, spray({ leaf: 'lobed', len: 27, wid: 20, twigs: 9, angle: 0.95, reach: 0.42, sub: 3, gap: 17, off: 5 }));
  cell(CELL.aspen, spray({ leaf: 'round', len: 18, wid: 17, twigs: 10, angle: 0.85, reach: 0.4, sub: 3, gap: 13, off: 8, hang: 0.25 }));
  cell(CELL.cottonwood, spray({ leaf: 'delta', len: 24, wid: 24, twigs: 9, angle: 0.8, reach: 0.42, sub: 3, gap: 15, off: 8, hang: 0.3 }));
  cell(CELL.olive, spray({ leaf: 'lance', len: 27, wid: 6.8, twigs: 11, angle: 0.72, reach: 0.42, sub: 3, gap: 10, off: 2 }));
  cell(CELL.eucalyptus, spray({ leaf: 'lance', len: 42, wid: 7.6, twigs: 9, angle: 0.75, reach: 0.42, sub: 3, gap: 14, off: 4, hang: -0.35 }));
  cell(CELL.tropical, spray({ leaf: 'oval', len: 36, wid: 14.5, twigs: 10, angle: 0.95, reach: 0.42, sub: 3, gap: 16, off: 4 }));
  cell(CELL.willow, spray({ leaf: 'lance', len: 34, wid: 6.2, twigs: 11, angle: 0.5, reach: 0.44, sub: 3, gap: 9.5, off: 2 }));
  cell(CELL.sage, spray({ leaf: 'lance', len: 19, wid: 6.4, twigs: 13, angle: 0.55, reach: 0.42, sub: 3, gap: 8.5, off: 1 }));
  cell(CELL.maquis, spray({ leaf: 'oval', len: 20, wid: 9.5, twigs: 12, angle: 0.8, reach: 0.42, sub: 4, gap: 10.5, off: 2 }));
  cell(CELL.shrub, spray({ leaf: 'oval', len: 25, wid: 13, twigs: 10, angle: 0.82, reach: 0.42, sub: 3, gap: 12.5, off: 3 }));
  cell(CELL.spruce, fan(17, 0.95, 0.47, 4, (x, y, a, L, tone) => needles(x, y, a, L, 10.5, 0.62, 2.3, 0.95, tone)));
  cell(CELL.cedar, fan(17, 0.8, 0.44, 5, (x, y, a, L, tone) => needles(x, y, a, L, 8, 0.6, 3.2, 0.7, tone)));
  cell(CELL.cypress, fan(24, 0.46, 0.46, 5, (x, y, a, L, tone) => needles(x, y, a, L, 7.5, 0.55, 3.6, 0.6, tone)));
  cell(CELL.pine, () => { // tufts of long needles at the ends of a few twigs
    const tuft = (x: number, y: number, a: number, q: number, tone: number) => {
      for (let i = 0; i < 74; i++) {
        const b = a + (r() + r() + r() - 1.5) * 1.75, back = r() * 26 * q, k = 62 * q * (0.7 + 0.45 * r()), px = x - Math.cos(a) * back, py = y - Math.sin(a) * back, bend = b + (r() - 0.5) * 0.3;
        const mx = px + Math.cos(b) * k * 0.5, my = py + Math.sin(b) * k * 0.5, v = tone * (0.5 + 0.7 * r());
        line(px, py, mx, my, 2.3, v, Math.cos(b) * 0.6, -Math.sin(b) * 0.6);
        line(mx, my, mx + Math.cos(bend) * k * 0.5, my + Math.sin(bend) * k * 0.5, 1.7, v * 1.05, Math.cos(b) * 0.6, -Math.sin(b) * 0.6);
      }
    };
    const ends: [number, number, number, number, number][] = [];
    for (let k = 0; k < 11; k++) {
      const s = k % 2 ? 1 : -1, t = 0.16 + 0.70 * (k / 11), a = -Math.PI / 2 + s * (0.95 - 0.4 * t) * (0.8 + 0.4 * r()), L = 384 * 0.34 * (1.05 - 0.6 * t) * (0.6 + 0.6 * r());
      line(0, -300 * t, Math.cos(a) * L, -300 * t + Math.sin(a) * L, 3.4, 0.12);
      ends.push([Math.cos(a) * L, -300 * t + Math.sin(a) * L, a - s * 0.25, 0.8 + 0.35 * r(), r()]);
    }
    line(0, 0, 0, -305, 5.5, 0.12);
    ends.push([0, -312, -Math.PI / 2, 1.05, 1]);
    ends.sort((a, b) => a[4] - b[4]).forEach(([x, y, a, q, d]) => tuft(x, y, a, q * 0.86, 0.36 + 0.64 * d));
  });
  cell(CELL.palm, () => { // a whole frond, foot to tip
    for (let k = 0; k < 74; k++) for (const s of [-1, 1]) {
      const t = 0.03 + 0.95 * ((k + r() * 0.5) / 74), y = -372 * t, a = -Math.PI / 2 + s * (1.18 - 0.62 * t + (r() - 0.5) * 0.14), L = 384 * 0.50 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.80)) ** 0.7 * (0.9 + 0.18 * r()) + 6, v = 0.45 + 0.45 * r();
      g.save(); g.translate(0, y); g.rotate(a);
      for (const q of [-1, 1]) { g.fillStyle = ink(v * (q > 0 ? 1.05 : 0.8), q * 0.4 * Math.cos(a), s * q * 0.4); half('lance', L, 4.2, q); }
      g.restore();
    }
    line(0, 0, 0, -372, 5, 0.62);
  });

  cell(CELL.plane, spray({ leaf: 'palmate', len: 39, wid: 37, twigs: 9, angle: 0.95, reach: 0.40, sub: 2, gap: 22, off: 9, hang: 0.2 }));
  cell(CELL.heart, spray({ leaf: 'heart', len: 25, wid: 26, twigs: 10, angle: 0.85, reach: 0.41, sub: 3, gap: 15, off: 8, hang: 0.3 }));
  cell(CELL.fan, spray({ leaf: 'fan', len: 25, wid: 30, twigs: 9, angle: 0.75, reach: 0.40, sub: 2, gap: 11, off: 9, hang: 0.25 }));
  cell(CELL.feather, () => { // leaves of many leaflets, hung along each twig
    const leafy = (x: number, y: number, a: number, L: number, tone: number, tx: number, ty: number) => {
      const n = Math.round(L / 7.5), bend = (r() - 0.5) * 0.5;
      for (let i = 0; i < n; i++) {
        const nx = x + Math.cos(a) * 7.5, ny = y + Math.sin(a) * 7.5;
        line(x, y, nx, ny, 1.6, 0.2); x = nx; y = ny; a += bend / n;
        if (i) for (const s of [-1, 1]) leaf('lance', x, y, a + s * 1.12, 15 * Math.sin(Math.PI * (0.25 + 0.65 * (i / n))) + 3, 5.6, tone * (0.85 + 0.3 * r()), tx, ty);
      }
    };
    const all: (() => void)[] = [];
    line(0, 0, 0, -290, 5, 0.13);
    for (let k = 0; k < 34; k++) {
      const t = 0.12 + 0.86 * (k / 34), s = k % 2 ? 1 : -1, a = -Math.PI / 2 + s * (0.95 - 0.45 * t + (r() - 0.5) * 0.5), q = r(), tx = (r() - 0.5) * 1.1, ty = (r() - 0.5) * 1.1, run = r() < 0.55 ? 40 + 60 * r() : 0, L = 70 + 55 * r();
      all.push(() => { const x = Math.cos(a) * run, y = -300 * t + Math.sin(a) * run; line(0, -300 * t, x, y, 2.6, 0.13); leafy(x, y, a + (r() - 0.5) * 0.7, L, 0.30 + 0.55 * q, tx, ty); });
    }
    for (const f of all) f();
  });
  cell(CELL.blossom, () => { // bunches of small flowers along bare twigs
    const flower = (x: number, y: number, R: number, v: number) => {
      const nx = (r() - 0.5) * 1.2, ny = (r() - 0.5) * 1.2, sq = 0.6 + 0.4 * r(), a0 = r() * 6.28;
      for (let i = 0; i < 5; i++) {
        const a = a0 + i * 1.2566;
        g.fillStyle = ink(v * (0.88 + 0.2 * r()), nx + Math.cos(a) * 0.25, ny - Math.sin(a) * 0.25);
        g.beginPath(); g.ellipse(x + Math.cos(a) * R * 0.52, y + Math.sin(a) * R * 0.52 * sq, R * 0.50, R * 0.40, a, 0, 6.29); g.fill();
      }
      g.fillStyle = ink(v * 0.62, nx, ny); g.beginPath(); g.arc(x, y, R * 0.18, 0, 6.29); g.fill();
    };
    line(0, 0, 0, -320, 5, 0.12);
    for (let k = 0; k < 15; k++) {
      const t = 0.08 + 0.88 * (k / 15), s = k % 2 ? 1 : -1, a = -Math.PI / 2 + s * (0.9 - 0.35 * t) * (0.8 + 0.4 * r()), L = 150 * (1.1 - 0.55 * t) * (0.6 + 0.5 * r());
      line(0, -320 * t, Math.cos(a) * L, -320 * t + Math.sin(a) * L, 2.8, 0.12);
      for (let j = 0; j < 7; j++) {
        const q = 0.12 + 0.88 * ((j + r()) / 7), v = 0.55 + 0.42 * r();
        for (let i = 0; i < 4; i++) flower(Math.cos(a) * L * q + (r() - 0.5) * 30, -320 * t + Math.sin(a) * L * q + (r() - 0.5) * 30, 8.5 + 3.5 * r(), v * (0.85 + 0.25 * r()));
      }
    }
  });

  cell(CELL.bare, () => { // winter: twigs on twigs
    const grow = (x: number, y: number, a: number, L: number, w: number, n: number) => {
      const steps = Math.max(3, Math.round(L / 16)), v = 0.42 + 0.40 * r();
      for (let i = 0; i < steps; i++) {
        const nx = x + (Math.cos(a) * L) / steps, ny = y + (Math.sin(a) * L) / steps, t = (i + 1) / steps;
        line(x, y, nx, ny, Math.max(1.7, w * (1 - 0.6 * t)), v, Math.sin(a) * 0.5 * (r() - 0.2), 0.3);
        x = nx; y = ny;
        a += (r() - 0.5) * 0.24;
        if (n > 0 && t > 0.08) for (const s of [-1, 1]) if (r() < (n > 1 ? 0.55 : 0.30)) grow(x, y, a + s * (0.45 + 0.4 * r()), L * (0.34 + 0.24 * r()) * (1.15 - 0.6 * t), w * 0.55, n - 1);
      }
    };
    grow(0, 0, -Math.PI / 2, 330, 6, 2);
  });

  // straight colours with the holes filled by a middling leaf, so small copies keep their colour at the edges
  const N = size * SHEET, im = g.getImageData(0, 0, N, N).data, base = new Uint8Array(im.buffer);
  for (let i = 0; i < base.length; i += 4) if (base[i + 3] < 24) { base[i] = 135; base[i + 1] = base[i + 2] = 128; }
  const mips = [{ data: base, width: N, height: N }];
  const CUT = 128, want = new Float32Array(SHEET * SHEET);
  const cover = (d: Uint8Array, n: number, c: number, k: number) => {
    const q = n / SHEET, x0 = (c % SHEET) * q, y0 = Math.floor(c / SHEET) * q;
    let s = 0;
    for (let y = y0; y < y0 + q; y++) for (let i = (y * n + x0) * 4 + 3, e = i + q * 4; i < e; i += 4) if (d[i] * k >= CUT) s++;
    return s / (q * q);
  };
  for (let c = 0; c < SHEET * SHEET; c++) want[c] = cover(base, N, c, 1);
  let soft = base; // each copy is halved from the unsharpened one above it
  for (let n = N >> 1; n >= SHEET * 3; n >>= 1) {
    const m = n * 2, d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const a = (y * 2 * m + x * 2) * 4, b = a + 4, c = a + m * 4, e = c + 4, o = (y * n + x) * 4;
      const wa = soft[a + 3] + 2, wb = soft[b + 3] + 2, wc = soft[c + 3] + 2, we = soft[e + 3] + 2, w = wa + wb + wc + we;
      for (let k = 0; k < 3; k++) d[o + k] = (soft[a + k] * wa + soft[b + k] * wb + soft[c + k] * wc + soft[e + k] * we) / w;
      d[o + 3] = w / 4 - 2;
    }
    soft = d;
    const sharp = d.slice();
    for (let c = 0; c < SHEET * SHEET; c++) {
      if (!want[c]) continue;
      let lo = 0.3, hi = 5;
      for (let i = 0; i < 9; i++) { const k = (lo + hi) / 2; if (cover(d, n, c, k) < want[c]) lo = k; else hi = k; }
      const q = n / SHEET, x0 = (c % SHEET) * q, y0 = Math.floor(c / SHEET) * q;
      for (let y = y0; y < y0 + q; y++) for (let x = x0; x < x0 + q; x++) { const i = (y * n + x) * 4 + 3; sharp[i] = Math.min(255, d[i] * hi); }
    }
    mips.push({ data: sharp, width: n, height: n });
  }
  const t = new THREE.DataTexture(base, N, N);
  t.mipmaps = mips as never;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = false;
  t.anisotropy = 4;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}
