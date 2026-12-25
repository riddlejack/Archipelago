// LINING UP BY ITSELF: what viewer/src/lineup/ needs to find the photo's exact camera, put together from the pieces of the paper. All of it runs in the visitor's
// browser; the photo is seen by nobody but a small network that was fetched to it.
import type { Blocks, Paper } from '../../../viewer/src/draft/paper';
import type { Grid, Guess, House, Lined, Placed, Scene } from '../../../viewer/src/lineup';
import { DATA } from '../places';
import type { Camera } from './view';

const NET = new URL('lineup/near.onnx', DATA).href;
const finder = () => import('../../../viewer/src/lineup');
/** Somebody has a photo in hand: the network is on its way by the time there is a place for it. */
export function warm(): void { if (!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) void finder().then((f) => f.warmUp(NET)).catch(() => undefined); }

/** Nothing more is looked for: the network makes room for the copy. */
export const cool = (): void => { void finder().then((f) => f.release()).catch(() => undefined); };

/** The paper as it came so far, in the finder's terms. */
export class Known {
  private readonly houses: House[] = [];
  private readonly ground: Scene['ground'] = [];
  private readonly floors: Grid[] = [];
  /** houses close enough to tell a street by */
  near = 0;
  /** nothing more will come */
  whole = false;
  add(p: Paper): void {
    for (const b of [p.houses, p.far]) if (b) this.build(b);
    for (const { half, cell, n, h } of p.ground?.lands ?? []) this.ground.push({ x0: cell / 2 - half, z0: cell / 2 - half, step: cell, w: n, h: n, height: h });
    this.whole = this.ground.length > 2 && (this.whole || !!p.far);
  }
  private build({ ring, start, foot, roof }: Blocks): void {
    for (let i = 0; i + 1 < start.length; i++) {
      this.houses.push({ ring: ring.slice(2 * start[i], 2 * start[i + 1]), foot: foot[i], roof: roof[i] });
      if (Math.hypot(ring[2 * start[i]], ring[2 * start[i] + 1]) < 200) this.near++;
    }
  }
  /** Another level one may stand on, meters: `h` over the squares of a grid round the spot, NaN where there is none. */
  floor(half: number, step: number, h: (x: number, z: number) => number): void {
    const n = Math.round((2 * half) / step), height = new Float32Array(n * n), at = (i: number) => step / 2 - half + i * step;
    let any = false;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { height[j * n + i] = h(at(i), at(j)); any ||= !Number.isNaN(height[j * n + i]); }
    if (any) this.floors.push({ x0: step / 2 - half, z0: step / 2 - half, step, w: n, h: n, height });
  }
  /** Whether there is enough to look for the camera: the houses of a street, or else the hills all round. */
  get ready(): boolean { return this.whole || this.near > 40; }
  /** (the ground a good deal coarser than it is: edges of houses and hills are looked at, not pebbles, and a slow card has to draw it hundreds of times) */
  get scene(): Scene { const town = this.near > 40; return { houses: this.houses, floors: this.floors, ground: [...this.ground].sort((a, b) => a.step - b.step).slice(0, town ? 2 : 4).map((g, i) => thin(g, [4, 4, 2, 4][i])) }; }
}

function thin(g: Grid, by: number): Grid {
  const w = Math.floor(g.w / by), h = Math.floor(g.h / by), height = new Float32Array(w * h);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) { let s = 0; for (let b = 0; b < by; b++) for (let a = 0; a < by; a++) s += g.height[(j * by + b) * g.w + i * by + a]; height[k] = s / (by * by); }
  return { x0: g.x0 + ((by - 1) / 2) * g.step, z0: g.z0 + ((by - 1) / 2) * g.step, step: g.step * by, w, h, height };
}

export const camera = ({ position: [x, y, z], yaw, pitch, roll, vfov }: Placed): Camera => ({ x, y, z, yaw, pitch, roll, vfov });
export async function look(picture: HTMLImageElement, known: Known, guess: Guess, signal: AbortSignal, onGuess: (c: Camera) => void): Promise<Lined> {
  const t0 = performance.now(), r = await (await finder()).lineUp({ picture, scene: known.scene, guess, net: NET, signal, onGuess: (p) => onGuess(camera(p)), onStep: (s, part) => { if (part === 1) console.debug('camera:', s, Math.round(performance.now() - t0)); } });
  console.debug('camera:', r.sure, r.match.toFixed(2), r.shape.toFixed(2), JSON.stringify(r.pose), 'agree', r.agree.toFixed(2), JSON.stringify(r.seconds));
  return r;
}
