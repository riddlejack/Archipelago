// LINING UP BY ITSELF: what viewer/src/lineup/ needs to find the photo's exact camera, put together from the pieces of the paper. All of it runs in the visitor's
// browser; the photo is seen by nobody but a small network that was fetched to it.
import { under } from './tops';
import type { Blocks, Paper } from '../../../viewer/src/draft/paper';
import type { Grid, Guess, House, Lined, Placed, Scene } from '../../../viewer/src/lineup';
import type { Then } from '../../../viewer/src/lineup/years';
import { DATA } from '../places';
import type { Sheet } from './sheet';
import type { Camera } from './view';

const NET = new URL('lineup/near.onnx', DATA).href;
const finder = () => import('../../../viewer/src/lineup');
/** Somebody has a photo in hand: the network is on its way by the time there is a place for it. */
export function warm(): void { if (!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) void finder().then((f) => f.warmUp(NET)).catch(() => undefined); }

/** The lowest row of the sky in each column of a photo (read already, where a camera was looked for). */
export const reads = (picture: HTMLImageElement, signal: AbortSignal): Promise<Float32Array | null> => finder().then((f) => f.readPhoto(picture, NET, signal)).then((r) => r.skyline, () => null);

/** THE PHOTO, LOOKED AT BEFORE ANYBODY KNOWS WHERE IT IS FROM: the networks have done their part by the time there is a place to hold it against. Where the open sky ends in it, column by
 *  column as shares of its height (NaN: no sky there), and what else it shows, most of it first. */
export async function study(url: string, signal: AbortSignal): Promise<{ edge: number[]; shows: string[] } | null> {
  const picture = new Image();
  picture.src = url;
  await picture.decode();
  const r = await (await finder()).readPhoto(picture, NET, signal), share = [0, 0, 0, 0, 0], names = ['sky', 'houses', 'trees or hills', 'open ground', 'water'];
  if (r.shows) for (let i = 0, n = r.shows.w * r.shows.h; i < r.shows.map.length; i++) share[Math.floor(i / n)] += r.shows.map[i];
  const all = share.reduce((a, b) => a + b, 0), high = r.skyline.length ? picture.naturalHeight / picture.naturalWidth * r.skyline.length : 1;
  return { edge: Array.from(r.skyline, (y) => y / high), shows: names.map((n, i) => ({ n, v: all ? share[i] / all : 0 })).filter((x) => x.n !== 'sky' && x.v > 0.06).sort((a, b) => b.v - a.v).map((x) => x.n) };
}

/** Nothing more is looked for: the network makes room for the copy. */
export const cool = (): void => { void finder().then((f) => f.release()).catch(() => undefined); };

/** No camera is looked for farther out than this, meters. */
const FAR = 330;
/** The paper as it came so far, in the finder's terms. */
export class Known {
  private readonly houses: House[] = [];
  private readonly ground: Scene['ground'] = [];
  private readonly floors: Grid[] = [];
  /** tells the houses that stood when the photo was taken from the younger ones, which hide what it shows; null where nobody knows, or not yet */
  private sift: ((houses: House[]) => Then) | null = null;
  private asked: Promise<unknown> = Promise.resolve();
  /** Asks for the years the houses round a spot were built in, as soon as there is a spot. Only the spot goes out, as it does for the map. */
  async since(year: number, { lat, lon }: { lat: number; lon: number }): Promise<void> {
    const cc = lat > 50.75 && lat < 53.6 && lon > 3.35 && lon < 7.23 ? 'NL' : lat > 41.3 && lat < 51.1 && lon > -5.2 && lon < 9.6 ? 'FR' : ''; // (over a border the register has nothing, and all houses stay)
    const come = Promise.all([import('../../../viewer/src/lineup/years'), import('../../../viewer/src/draft/frame')]).then(([y, f]) => y.ledger(new f.Frame(lat, lon), cc, year)).then((s) => { this.sift = s; });
    this.asked = come.catch(() => undefined);
    await come;
  }
  /** The years are here, or were waited for long enough. */
  years(ms: number): Promise<unknown> { return Promise.race([this.asked, new Promise((f) => setTimeout(f, ms))]); }
  /** Which of these houses are younger than the photo: a 1 for each. */
  young(b: Blocks): Uint8Array | null {
    if (!this.sift) return null;
    const all = apart(b), old = new Set(this.sift(all).houses);
    return Uint8Array.from(all, (h) => +!old.has(h));
  }
  /** The houses that the finder bent to the photo, as the paper takes them. */
  bent(all: Lined['houses']): Parameters<Sheet['bend']>[0] {
    const { houses = [] } = this.scene;
    return all.flatMap(({ part, x, z, roof }) => { const h = houses[part]; return h ? [{ x: h.ring[0], z: h.ring[1], foot: h.foot, corners: h.ring.length / 2, east: x, south: z, roof: h.roof + roof }] : []; });
  }
  /** houses close enough to tell a street by */
  near = 0;
  private close = false;
  private afar = false;
  /** nothing more will come */
  whole = false;
  add(p: Paper): void {
    for (const b of [p.houses, p.far]) if (b) this.build(b);
    for (const { half, cell, n, h } of p.ground?.lands ?? []) this.ground.push({ x0: cell / 2 - half, z0: cell / 2 - half, step: cell, w: n, h: n, height: h });
    // (the towers far off may come before the houses close by: without those there is no street to know)
    this.close ||= !!p.houses;
    this.afar ||= !!p.far;
    this.whole = this.ground.length > 2 && this.close && this.afar;
  }
  private build(b: Blocks): void {
    for (const h of apart(b)) { this.houses.push(h); if (Math.hypot(h.ring[0], h.ring[1]) < 200) this.near++; }
  }
  /** The streets and the water have come, and with them the bridges: `span` is how high they lie. Whoever stands where one runs over the water stands on it:
   *  a photo with nothing near in it can't tell that from the view of a boat, and there are few boats. */
  marked(span: (x: number, z: number) => number): void {
    for (const [i, g] of this.ground.entries()) {
      if (g.step > 8) continue;
      let height: Float32Array | null = null;
      const from = (o: number): number => Math.max(0, Math.ceil((-FAR - o) / g.step)), to = (o: number, n: number): number => Math.min(n, (FAR - o) / g.step);
      for (let v = from(g.z0); v < to(g.z0, g.h); v++) for (let u = from(g.x0); u < to(g.x0, g.w); u++) { const y = span(g.x0 + u * g.step, g.z0 + v * g.step); if (y === y) (height ??= Float32Array.from(g.height))[v * g.w + u] = y; }
      if (height) this.ground[i] = { ...g, height };
    }
    this.come();
  }
  private come: () => void = () => undefined;
  private readonly drawn = new Promise<void>((f) => { this.come = f; });
  streets(ms: number): Promise<unknown> { return Promise.race([this.drawn, new Promise((f) => setTimeout(f, ms))]); }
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
  /** a camera high up: the house it stands on or in ends under its feet, or its walls would hide what the photo shows */
  high: { x: number; y: number; z: number } | null = null;
  get scene(): Scene {
    const town = this.near > 40, then = this.sift?.(this.houses);
    if (then) console.debug('houses:', then.younger, 'of', this.houses.length, 'younger than the photo:', then.credit);
    return { houses: this.high ? outside(then?.houses ?? this.houses, this.high) : then?.houses ?? this.houses, floors: this.floors, ground: [...this.ground].sort((a, b) => a.step - b.step).slice(0, town ? 2 : 4).map((g, i) => thin(g, [4, 4, 2, 4][i])) };
  }
}
/** Without what somebody high up stands in. */
const outside = (all: House[], at: { x: number; y: number; z: number }): House[] => all.filter((h) => !under({ ring: h.ring as Float32Array, start: Uint32Array.of(0, h.ring.length / 2), foot: Float32Array.of(h.foot), roof: Float32Array.of(h.roof) }, [at]).size);
const apart = ({ ring, start, foot, roof }: Blocks): House[] => Array.from(foot, (y, i) => ({ ring: ring.slice(2 * start[i], 2 * start[i + 1]), foot: y, roof: roof[i] }));

function thin(g: Grid, by: number): Grid {
  const w = Math.floor(g.w / by), h = Math.floor(g.h / by), height = new Float32Array(w * h);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) { let s = 0; for (let b = 0; b < by; b++) for (let a = 0; a < by; a++) s += g.height[(j * by + b) * g.w + i * by + a]; height[k] = s / (by * by); }
  return { x0: g.x0 + ((by - 1) / 2) * g.step, z0: g.z0 + ((by - 1) / 2) * g.step, step: g.step * by, w, h, height };
}

export const camera = ({ position: [x, y, z], yaw, pitch, roll, vfov }: Placed): Camera => ({ x, y, z, yaw, pitch, roll, vfov });
export async function look(picture: HTMLImageElement, known: Known, guess: Guess, signal: AbortSignal, onGuess: (c: Camera) => void): Promise<Lined> {
  await Promise.all([known.years(3000), known.streets(new URLSearchParams(location.search).has('patient') ? 60000 : 2500)]);
  const t0 = performance.now(), r = await (await finder()).lineUp({ picture, scene: known.scene, guess, net: NET, signal, onGuess: (p) => onGuess(camera(p)), onStep: (s, part) => { if (part === 1) console.debug('camera:', s, Math.round(performance.now() - t0)); } });
  console.debug('camera:', r.sure, r.match.toFixed(2), r.shape.toFixed(2), JSON.stringify(r.pose), 'agree', r.agree.toFixed(2), 'loose', r.loose, JSON.stringify(r.seconds));
  return r;
}
