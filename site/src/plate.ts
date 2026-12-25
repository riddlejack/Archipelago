// WHAT LIES ON THE GLASS while a finished place opens: its own first view, as a photocopy, which turns to color from the top down as far as the place is here.
// All that moves in it is moved by the browser's compositor (transform and opacity of layers that are painted already), so it goes on evenly while the page
// itself is busy for a second at a time with the place that opens under it.
import { el } from './dom';

const PAPER = [244, 244, 242], INK = [19, 19, 19];

/** A picture as a copier gives it back: dots on a slanted grid, grit, and more toner where it is darker than round about. */
export function toner(im: HTMLImageElement, c: HTMLCanvasElement, wide = 1800): void {
  const k = Math.min(1.5, wide / im.naturalWidth), w = (c.width = Math.round(im.naturalWidth * k)), h = (c.height = Math.round(im.naturalHeight * k)), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(im, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), p = d.data, l = new Float32Array(w * h), sum = new Float32Array((w + 1) * (h + 1)), r = 22;
  for (let y = 0, o = 0; y < h; y++) { let run = 0; for (let x = 0; x < w; x++, o++) { l[o] = (p[o * 4] * 0.3 + p[o * 4 + 1] * 0.59 + p[o * 4 + 2] * 0.11) / 255; run += l[o]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + run; } }
  const wave = Float32Array.from({ length: 256 }, (_, i) => Math.cos((i / 256) * 2 * Math.PI)), a = (Math.SQRT1_2 / 4.2) * 256;
  let dice = 7;
  for (let y = 0, o = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++, o++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), wide = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      dice = (Math.imul(dice, 1664525) + 1013904223) | 0;
      const ink = 0.92 - 1.02 * Math.sqrt(l[o]) + (wide - l[o]) * 1.9, dot = 0.5 + 0.25 * (wave[((x + y) * a) & 255] + wave[((x - y) * a) & 255]), cut = 0.7 * (1 - dot) + 0.3 * ((dice >>> 8) & 1023) / 1023;
      const t = Math.max(0, Math.min(1, (ink - cut) * 3.4 + 0.5));
      for (let i = 0; i < 3; i++) p[o * 4 + i] = PAPER[i] + (INK[i] - PAPER[i]) * t;
    }
  }
  g.putImageData(d, 0, 0);
}

export class Plate {
  private readonly copy = el('canvas');
  private readonly color = el('img', { alt: '', draggable: 'false' });
  private readonly held = el('div', {}, this.color);
  private readonly sheet = el('div', { class: 'over' }, this.held);
  readonly root = el('div', { class: 'plate', 'aria-hidden': 'true' }, this.copy, this.sheet);
  private asked = 0;

  /** Lay a picture on the glass. False where it can't be had. `finer` is the same picture for a sharp screen; it takes the place of the first one as soon as it is here. */
  async lay(url: string, finer?: string): Promise<boolean> {
    const n = ++this.asked, im = new Image();
    im.src = url;
    this.held.replaceChildren(this.color);
    try { await im.decode(); } catch { return false; }
    if (n !== this.asked) return false;
    toner(im, this.copy);
    this.color.src = url;
    await this.color.decode().catch(() => undefined);
    if (n !== this.asked) return false;
    this.far(0);
    this.root.setAttribute('data-on', '');
    if (finer && devicePixelRatio * innerWidth > im.naturalWidth * 1.3) {
      const f = el('img', { alt: '', draggable: 'false', src: finer });
      void f.decode().then(() => { if (n === this.asked) this.held.append(f); }, () => undefined);
    }
    return true;
  }
  /** So much of it is in color, 0 to 1. */
  far(v: number): void {
    const up = `${((v - 1) * 100).toFixed(2)}%`, down = `${((1 - v) * 100).toFixed(2)}%`;
    this.sheet.style.transform = `translateY(${up})`; // (a window that comes down over the picture, which itself stays where it is)
    this.held.style.transform = `translateY(${down})`;
  }
  clear(): void { this.asked++; this.root.removeAttribute('data-on'); this.far(0); }
}
