// The site's own globe (site/src/earth.ts), moved by a script instead of by a hand: film.at(t) shows it as it is t seconds in, and film.mjs photographs it.
import { Earth } from '../../site/src/earth';
import '../../viewer/src/style.css';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const earth = new Earth(document.body.insertBefore(document.createElement('div'), document.getElementById('names'))) as any, EARTH = 6371000;
earth.asleep = true; // nothing turns by itself
type Key = { t: number; lat: number; lon: number; /** metres the window's shorter side spans */ span: number };
type Name = { from: number; lat: number; lon: number; place: string; by: string; dx?: number; dy?: number };
const smooth = (k: number): number => k * k * k * (k * (6 * k - 15) + 10);

(window as unknown as { globe: unknown }).globe = {
  earth,
  shine: (l: unknown[]) => earth.shine(l),
  /** ask for the maps of every height that will be passed */
  async ready(keys: Key[]): Promise<void> {
    for (let t = 0; t <= keys[keys.length - 1].t; t += 0.12) {
      this.at(t, keys);
      if (earth.px < 0.0009) continue;
      for (let i = 0; i < 40; i++) { earth.streets.want(earth.view); await new Promise((r) => setTimeout(r, 60)); if (!earth.streets.asked.size) break; }
    }
    await new Promise((r) => setTimeout(r, 700)); // (what has come fades in)
  },
  stand(lat: number, lon: number, span: number): void {
    earth.bound = true;
    earth.flight = null; earth.slide = null; earth.shift = [0, 0];
    earth.lat = lat; earth.lon = lon; earth.R = (Math.min(innerWidth, innerHeight) * EARTH) / span;
    earth.dirty = false;
    earth.draw();
  },
  at(t: number, keys: Key[], names: Name[] = [], shift: [number, number] = [0, 0]): void {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const a = keys[i], b = keys[i + 1] ?? a, k = b === a ? 0 : smooth(Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))));
    const span = Math.exp(Math.log(a.span) + (Math.log(b.span) - Math.log(a.span)) * k), far = b.span / a.span; // (straight up from a place, or straight down on it: aside only as fast as the view grows)
    const m = far > 3 || far < 1 / 3 ? (span - a.span) / (b.span - a.span) : k;
    this.stand(a.lat + (b.lat - a.lat) * m, a.lon + (b.lon - a.lon) * m, span);
    if (shift[0] || shift[1]) { earth.shift = shift; earth.draw(); }
    const el = document.getElementById('names')!;
    el.replaceChildren(...names.filter((n) => t >= n.from).flatMap((n) => {
      const [x, y, f] = earth.project(n.lat, n.lon);
      if (f < 0.05) return [];
      const dot = document.createElement('i'), d = document.createElement('div'), by = document.createElement('small');
      dot.style.left = d.style.left = `${x}px`; dot.style.top = d.style.top = `${y}px`;
      d.style.marginLeft = `${n.dx ?? 16}px`; d.style.marginTop = `${n.dy ?? -20}px`;
      d.textContent = n.place; by.textContent = n.by; d.append(by);
      return [dot, d];
    }));
  },
};
