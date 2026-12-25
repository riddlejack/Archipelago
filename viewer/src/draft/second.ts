// A SECOND MAP'S SHOPS. OpenStreetMap's own dots for shops, offices and public houses, which people set who stood before them: the first map's list (places.ts)
// has far more names, this one knows better which door is whose. Read as the Shortbread tiles the OpenStreetMap Foundation serves; four small pieces a town. A
// draft never waits for them longer than for all else.
import { Frame, merc } from './frame';
import { read } from './mvt';
import type { Shape } from './plot';
import { ask } from '../ask';

/** where they are read, and where if that store is silent: the same kind of tiles, of the same map */
const STORES = ['https://vector.openstreetmap.org/shortbread_v1/14/', 'https://tiles.versatiles.org/tiles/osm/14/'];
const ZOOM = 14;

export async function second(frame: Frame, half: number): Promise<Shape[]> {
  const n = 2 ** ZOOM, a = merc(...frame.spot(-half, -half)), b = merc(...frame.spot(half, half)), jobs: Promise<Shape[]>[] = [];
  const get = (x: number, y: number, k = 0): Promise<ArrayBuffer | null> => ask(`${STORES[k]}${x}/${y}${k ? '' : '.mvt'}`, (r) => r.arrayBuffer()).catch((e) => { if (k + 1 < STORES.length) return get(x, y, k + 1); console.warn('draft: no second map', e); return null; });
  for (let x = Math.floor(a[0] * n); x <= Math.floor(b[0] * n); x++) for (let y = Math.floor(a[1] * n); y <= Math.floor(b[1] * n); y++) jobs.push(get(((x % n) + n) % n, y).then((d) => {
    const layer = d && read(d, new Set(['pois'])).pois, out: Shape[] = [];
    for (const f of layer ? layer.features : []) {
      if (f.kind !== 1 || !f.props.name) continue;
      const [px, py] = f.parts[0], E = layer!.extent;
      if (px < 0 || py < 0 || px >= E || py >= E) continue;
      const v = (y + py / E) / n, p = frame.plan((Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) * 180) / Math.PI, ((x + px / E) / n) * 360 - 180);
      if (Math.max(Math.abs(p[0]), Math.abs(p[1])) < half) out.push({ layer: 'second', kind: 1, id: '', p: [Float64Array.from(p)], props: f.props });
    }
    return out;
  }));
  // (tile after tile, and not as they happen to come in: a claim to a house is settled by who comes first, and the same town had other shops on every visit)
  const all = (await Promise.all(jobs)).flat();
  all.forEach((s, i) => { s.id = `second/${i}`; });
  return all;
}
