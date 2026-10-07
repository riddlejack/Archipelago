// The wall of Jerusalem's ground (_candles-ground.ts) and what stands on it (_candles-lights.ts) share one plan of its
// ledges: projecting stone courses, every 640 to 1,040 px down the page, the candles' trays standing on them and the
// courses of ashlar laid between them. Deterministic from the page's top, so both sides agree without talking.

/** How far a ledge stands out from the wall, px (its front face is LEDGE_H tall, its top at y - LEDGE_H / 2). */
export const LEDGE_OUT = 18;
export const LEDGE_H = 26;

const frac = (x: number) => x - Math.floor(x);
const hash = (k: number) => frac(Math.sin(k * 91.345 + 47.853) * 43758.5453);

/** The ledges' middles (document px) from `top` to `bottom`, with the first at FIRST px down the page. */
const FIRST = 420;
export function ledgesBetween(top: number, bottom: number): number[] {
  const out: number[] = [];
  let y = FIRST;
  for (let k = 0; y < bottom && k < 400; k++) {
    if (y >= top) out.push(y);
    y += 640 + 400 * hash(k);
  }
  return out;
}

/** The top of the ledge whose middle is y: where a tray or a candle stands. */
export const ledgeTop = (y: number) => y - LEDGE_H / 2;
