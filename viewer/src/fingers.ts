// What a hand does on a trackpad and what on a mouse wheel: the browser says "wheel" to both. Two fingers sliding are to turn the head, as a drag does, and
// a pinch or a wheel is to bring one nearer or farther.
export type Turned = { how: 'slide'; dx: number; dy: number } | { how: 'zoom'; v: number };

/** one notch of a wheel on a Mac, before it hurries */
const NOTCH = 4.000244140625;

export class Fingers {
  private last = -1e9;
  private wheel = false;

  /** `slide` in pixels, as the fingers go; `zoom` above nought is away, and one notch of a wheel is about 0.16. */
  read(e: WheelEvent): Turned {
    const px = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1, x = e.deltaX * px, y = e.deltaY * px;
    if (e.ctrlKey) return { how: 'zoom', v: clamp(y, 40) * 0.0096 };
    // (what a hand has begun it goes on with: a quick slide has steps as long as a wheel's)
    if (e.timeStamp - this.last > 250) this.wheel = isWheel(e);
    this.last = e.timeStamp;
    return this.wheel ? { how: 'zoom', v: clamp(y || x, 240) * 0.0016 } : { how: 'slide', dx: -clamp(x, 120), dy: -clamp(y, 120) };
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
