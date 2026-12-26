// The heights around a place that is searched, in two or three squares: fine where the photographer may have stood, coarse out to the farthest ridge.
import { tile } from '../draft/heights';
import { mercX, mercY, type Ground, type Relief } from './fit';

const PX = 512, ROUND = 40075016.686;

/** One square, `half` metres from its middle to its sides, off the map's zoom `z` (512 points to a tile). */
async function square(lat: number, lon: number, z: number, half: number, searched: number, signal?: AbortSignal): Promise<Relief> {
  const T = 2 ** z, round = T * PX, p = half / ((ROUND * Math.cos((lat * Math.PI) / 180)) / round), X = mercX(lon) * round, Y = mercY(lat) * round;
  const x0 = Math.floor(X - p), y0 = Math.max(0, Math.floor(Y - p)), w = Math.ceil(X + p) - x0, h = Math.min(round, Math.ceil(Y + p)) - y0, up = new Float32Array(w * h), jobs: Promise<void>[] = [];
  for (let ty = Math.floor(y0 / PX); ty * PX < y0 + h; ty++) for (let tx = Math.floor(x0 / PX); tx * PX < x0 + w; tx++) jobs.push(tile(z, ((tx % T) + T) % T, ty).then((t) => {
    signal?.throwIfAborted();
    if (!t) return; // (nothing there: the sea)
    const a = Math.max(0, tx * PX - x0), b = Math.min(w, (tx + 1) * PX - x0);
    for (let j = Math.max(0, ty * PX - y0); j < Math.min(h, (ty + 1) * PX - y0); j++) for (let i = a, o = (j + y0 - ty * PX) * PX + a + x0 - tx * PX; i < b; i++, o++) up[j * w + i] = t[o] > 0 ? t[o] : 0;
  }));
  await Promise.all(jobs);
  return { round, x0, y0, w, h, up, margin: half - searched };
}

/** A wide area for the first search: a point every 100 m or so within 10 km of it, every 200 m as far as one can see. */
export async function wide(lat: number, lon: number, radius: number, signal?: AbortSignal): Promise<Ground> {
  return { lat, lon, reliefs: await Promise.all([square(lat, lon, 9, radius + 10000, radius, signal), square(lat, lon, 8, radius + 62000, radius, signal)]) };
}
/** Around one spot that fitted, as fine as the survey has it. */
export async function close(lat: number, lon: number, signal?: AbortSignal): Promise<Ground> {
  const room = 1500;
  return { lat, lon, reliefs: await Promise.all([square(lat, lon, 12, 6500, room, signal), square(lat, lon, 11, 32000, room, signal), square(lat, lon, 9, 75000, room, signal)]) };
}
