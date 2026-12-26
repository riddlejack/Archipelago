// HOW NEAR THINGS ARE TO WHOEVER FLIES, outside the middle of a town (inside it roofs.ts knows it to 2.5 metres). A picture shown from elsewhere than it was drawn from comes apart where
// something is near (pacing.ts `strain`), so there every frame has to have the whole world, which costs half the frames or half the pixels; and where nothing is near it need not.
const BLOCK = 64, WIDE = 160;

/** What stands how high, block by block, ten kilometres across, for whoever flies out there (App.clear): beyond that the highest roof of the whole town used to stand for them all, and a flight at
 *  five hundred metres over Queens went as if between the towers of Manhattan, with the whole world in every frame. A block is as high as the highest in it. */
export class Skyline {
  private readonly top = new Float32Array(WIDE * WIDE).fill(-Infinity);

  take(x0: number, z0: number, x1: number, z1: number, y: number): void {
    const at = (v: number): number => Math.max(0, Math.min(WIDE - 1, Math.floor(v / BLOCK + WIDE / 2)));
    for (let j = at(z0), b = at(z1); j <= b; j++) for (let i = at(x0), a = at(x1); i <= a; i++) if (y > this.top[j * WIDE + i]) this.top[j * WIDE + i] = y;
  }

  /** Metres from there to the next block that is as high, or `most` if that is less. Off the map nobody knows, and it is none. */
  clear(x: number, y: number, z: number, most: number): number {
    const i = Math.floor(x / BLOCK + WIDE / 2), j = Math.floor(z / BLOCK + WIDE / 2), n = Math.min(4, Math.ceil(most / BLOCK));
    if (i < 0 || j < 0 || i >= WIDE || j >= WIDE) return 0;
    for (let v = Math.max(0, j - n); v <= Math.min(WIDE - 1, j + n); v++) for (let u = Math.max(0, i - n); u <= Math.min(WIDE - 1, i + n); u++) {
      const up = y - this.top[v * WIDE + u];
      if (up >= most) continue;
      const a = (u - WIDE / 2) * BLOCK, b = (v - WIDE / 2) * BLOCK;
      most = Math.min(most, Math.hypot(Math.max(a - x, 0, x - a - BLOCK), Math.max(0, up), Math.max(b - z, 0, z - b - BLOCK)));
    }
    return most;
  }
}
