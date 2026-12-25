// What a hand does on a trackpad and what on a mouse: the browser says "wheel" to both. Two fingers sliding and a wheel turning are to take one on or back,
// and aside they turn the head; a pinch is to bring one nearer or farther.
export type Turned = { how: 'go'; ahead: number; aside: number } | { how: 'zoom'; v: number };

/** one notch of a wheel on a Mac, before it hurries */
const NOTCH = 4.000244140625;
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');

export class Fingers {
  private last = -1e9;
  private wheel = false;

  /** `ahead` and `aside` in pixels, as the fingers push, and one notch of a wheel is some 100 of them; `zoom` above nought is away. */
  read(e: WheelEvent): Turned {
    const px = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1, x = e.deltaX * px, y = e.deltaY * px;
    if (e.ctrlKey) return { how: 'zoom', v: clamp(y, 40) * 0.0096 };
    // (what a hand has begun it goes on with: a quick slide has steps as long as a wheel's)
    if (e.timeStamp - this.last > 250) this.wheel = isWheel(e);
    this.last = e.timeStamp;
    // fingers that push away from oneself push the page up, on every trackpad; a wheel does so on a Mac, and elsewhere it is the other way about
    if (this.wheel) return { how: 'go', ahead: (MAC ? 1 : -1) * Math.sign(y) * Math.min(240, Math.max(60, Math.abs(y))) * (y ? 1 : 0), aside: -clamp(x, 120) };
    // (no hand slides quite straight: what goes along with it a little is not meant)
    return { how: 'go', ahead: Math.abs(y) < Math.abs(x) * 0.6 ? 0 : clamp(y, 120), aside: Math.abs(x) < Math.abs(y) * 0.6 ? 0 : -clamp(x, 120) };
  }
}

const clamp = (v: number, most: number): number => Math.max(-most, Math.min(most, v));

function isWheel(e: WheelEvent): boolean {
  if (e.deltaMode) return true; // Firefox counts a wheel in lines, fingers in pixels
  if (e.deltaX && e.deltaY) return false;
  const d = Math.abs(e.deltaY || e.deltaX), told = Math.abs((e as WheelEvent & { wheelDelta?: number }).wheelDelta ?? 0);
  if (d && Math.abs(d / NOTCH - Math.round(d / NOTCH)) < 1e-6) return true;
  return d >= 48 && (!told || told % 120 === 0); // a wheel goes by whole notches; fingers begin small
}
