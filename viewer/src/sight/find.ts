// Which sight of the world a photo shows, and the very camera it was taken with, from openly licensed photos whose own cameras are known (locate/sights.py writes the files).
//   sight.json   which sights there are: number, latitude, longitude, how many photos
//   prints.bin   the fingerprints of all their photos, sight after sight
//   ID.bin       one sight: a length, that much JSON (name, middle, photos: page, author, license, where, which way), then of each photo its points: x, y (a 64th of
//                a pixel), what each looks like (four bits a number), which way from the camera it lies and how far (a logarithm)
import type { Points } from '../street/sums.ts';
import { cameraOf, type Found, type Told } from './sums.ts';

export interface Known { print: number; points: number; looks: number; reach: number; photos: number; sights: [id: number, lat: number, lon: number, photos: number][] }
interface Sight { name: string; org: [number, number]; /** metres: how firmly the sight lies on the map */ loose: number; photos: [page: string, author: string, license: string, east: number, north: number, up: number, bearing: number][] }
export interface RawCamera { lat: number; lon: number; up: number; bearing: number; pitch: number; roll: number; focal: number; points: number; first: number; loose: number; rival: number; tied: number; near: number; span: number; sight: string; credit: { page: string; author: string; license: string }[] }

const EARTH = 111195, DEG = 180 / Math.PI, /** photos most alike that say which sights to try, and how many of those */ LOOK = 16, TRY = 3, /** photos of a sight that are compared */ MOST = 24;

export function sightsLike(known: Known, prints: ArrayBuffer, print: Float32Array): { id: number; rows: { row: number; alike: number }[]; worth: number }[] {
  const all = new Int8Array(prints), n = known.print, out: { id: number; rows: { row: number; alike: number }[]; worth: number }[] = [];
  let at = 0;
  for (const [id, , , many] of known.sights) {
    const rows = Array.from({ length: many }, (_, row) => { let s = 0; for (let k = 0, p = (at + row) * n; k < n; k++) s += print[k] * all[p + k]; return { row, alike: s / 127 }; });
    at += many; out.push({ id, rows: rows.sort((a, b) => b.alike - a.alike), worth: 0 });
  }
  const line = out.flatMap((s) => s.rows.slice(0, LOOK).map((r) => r.alike)).sort((a, b) => b - a)[LOOK] ?? -1;
  for (const s of out) s.worth = s.rows.reduce((v, r) => v + Math.max(0, r.alike - line), 0);
  return out.filter((s) => s.worth > 0).sort((a, b) => b.worth - a.worth).slice(0, TRY);
}

export function open(known: Known, file: ArrayBuffer): { sight: Sight; told: (row: number) => Told } {
  const long = new DataView(file).getUint32(0, true), sight = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, long))) as Sight, { points: n, looks: m, reach } = known, size = n * (4 + m / 2 + 8);
  return { sight, told: (row) => {
    const at = 4 + long + row * size, xy = Float32Array.from(new Uint16Array(file, at, 2 * n), (v) => v / 64), four = new Uint8Array(file, at + 4 * n, (n * m) / 2), looks = new Float32Array(n * m), way = new Uint16Array(file, at + 4 * n + (n * m) / 2, 4 * n), world = new Float64Array(3 * n), [, , , ...from] = sight.photos[row];
    for (let i = 0; i < four.length; i++) { looks[2 * i] = ((four[i] << 28) >> 28) / (7 * reach); looks[2 * i + 1] = ((four[i] << 24) >> 28) / (7 * reach); }
    let k = 0;
    for (; k < n && way[4 * k + 3]; k++) { const far = 0.05 * Math.exp((way[4 * k + 3] / 65535) * Math.log(4e5)); for (let i = 0; i < 3; i++) world[3 * k + i] = from[i] + (way[4 * k + i] / 32767 - 1) * far; }
    return { n: k, xy, looks, world };
  } };
}

const asked = (f: Found, sight: Sight, rows: number[]): RawCamera => {
  const { turn: t, at } = f, lat = sight.org[0] + at[1] / EARTH, flat = Math.hypot(t[6], t[7]) || 1e-9, level = [t[7] / flat, -t[6] / flat], down = [t[7] * 0 - t[8] * level[1], t[8] * level[0] - t[6] * 0, t[6] * level[1] - t[7] * level[0]];
  const near = sight.photos.map((p, i) => ({ i, far: Math.hypot(p[3] - at[0], p[4] - at[1], p[5] - at[2]) })).sort((a, b) => a.far - b.far);
  return {
    lat, lon: sight.org[1] + at[0] / EARTH / Math.cos(sight.org[0] / DEG), up: at[2], bearing: (Math.atan2(t[6], t[7]) * DEG + 360) % 360, pitch: Math.asin(Math.max(-1, Math.min(1, t[8]))) * DEG,
    roll: Math.atan2(t[0] * down[0] + t[1] * down[1] + t[2] * down[2], t[0] * level[0] + t[1] * level[1]) * DEG, focal: f.focal / 640, points: f.points, first: f.first, loose: f.loose, rival: f.rival, tied: sight.loose, near: near[0].far, span: f.span, sight: sight.name,
    credit: rows.slice(0, 3).map((r) => { const [page, author, license] = sight.photos[r]; return { page, author, license }; }),
  };
};

/** `file` fetches one of the files; `mine` gives the photo's points when they are ready. */
export async function sightOf(known: Known, prints: ArrayBuffer, print: Float32Array, mine: () => Promise<{ points: Points; w: number; h: number }>, file: (name: string) => Promise<ArrayBuffer>): Promise<RawCamera | null> {
  const line = sightsLike(known, prints, print), files = line.map((s) => file(`${s.id}.bin`));
  for (const f of files) f.catch(() => undefined);
  const { points, w, h } = await mine();
  let best: RawCamera | null = null;
  for (const [i, s] of line.entries()) {
    const { sight, told } = open(known, await files[i]), rows = s.rows.slice(0, MOST).map((r) => r.row), f = cameraOf(points, w, h, rows.map(told), known.looks);
    if (f && (!best || f.first > best.first)) best = asked(f, sight, rows);
    if (best && best.first >= 40) break;
  }
  return best;
}
