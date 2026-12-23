// THE SKYLINE: towers that stand past the edge of what a draft has the map of. photocopy/tall.py picks out every tall building on Earth
// beforehand, nine bytes each in a file to a square degree; here those that rise over what is near are set out as plain blocks.
import { Frame } from './frame';
import type { Shape } from './plot';

const FAR = 11000, MOST = 1800, BYTES = 9, USES = ['', 'residential', 'commercial', 'industrial', 'civic'];
const name = (lat: number, lon: number): string => `${lat < 0 ? 'S' : 'N'}${String(Math.abs(lat)).padStart(2, '0')}${lon < 0 ? 'W' : 'E'}${String(Math.abs(lon)).padStart(3, '0')}`;
let index: Promise<Record<string, number>> | null = null;

export interface Tower { x: number; z: number; wide: number; deep: number; high: number; use: string; id: string }

/** The towers between `reach` and some eleven kilometres, those that stand highest over the horizon first. None where the site has no such files. */
export async function towers(data: string, frame: Frame, reach: number): Promise<Tower[]> {
  index ??= fetch(`${data}tall/index.json`).then((r) => (r.ok ? (r.json() as Promise<Record<string, number>>) : {})).catch(() => ({}));
  const all = await index, names = new Map<string, [number, number]>(), out: Tower[] = [];
  for (const a of [-FAR, 0, FAR]) for (const b of [-FAR, 0, FAR]) { const [lat, lon] = frame.spot(a, b), p = Math.floor(lat), q = Math.floor(((lon + 540) % 360) - 180); if (all[name(p, q)]) names.set(name(p, q), [p, q]); }
  await Promise.all([...names].map(async ([n, [p, q]]) => {
    const r = await fetch(`${data}tall/${n}.bin`);
    if (!r.ok) return;
    const v = new DataView(await r.arrayBuffer());
    for (let o = 0; o + BYTES <= v.byteLength; o += BYTES) {
      const [x, z] = frame.plan(p + (v.getUint16(o + 2, true) + 0.5) / 65536, q + (v.getUint16(o, true) + 0.5) / 65536), d = Math.hypot(x, z), high = v.getUint16(o + 6, true) / 10;
      if (d < reach + 60 || d > FAR || high < d * 0.009) continue;
      out.push({ x, z, wide: v.getUint8(o + 4), deep: v.getUint8(o + 5), high, use: USES[v.getUint8(o + 8)] ?? '', id: `${n}/${o / BYTES}` });
    }
  }));
  return out.sort((a, b) => b.high / Math.hypot(b.x, b.z) - a.high / Math.hypot(a.x, a.z)).slice(0, MOST);
}

/** They stand square to the streets, as most of the houses here do: what is told of each is only the box round it, north up. */
export function skyline(all: Tower[], houses: Shape[]): Shape[] {
  // which way the walls run hereabouts, a right angle round
  let c = 0, s = 0;
  for (const { p } of houses) if (p.length) for (let o = p[0], i = 0, j = o.length - 2; i < o.length; j = i, i += 2) { const dx = o[i] - o[j], dz = o[i + 1] - o[j + 1], L = Math.hypot(dx, dz); if (L < 6) continue; const a = 4 * Math.atan2(dz, dx); c += L * Math.cos(a); s += L * Math.sin(a); }
  const turned = Math.atan2(s, c) / 4, u = Math.cos(turned), v = Math.sin(turned), k = Math.abs(u), l = Math.abs(v), det = k * k - l * l;
  return all.map((t) => {
    // the block whose box that is
    let a = (t.wide * k - t.deep * l) / det, b = (t.deep * k - t.wide * l) / det;
    if (!(det > 0.35) || a < 0.3 * t.wide || b < 0.3 * t.deep) a = b = Math.min(t.wide, t.deep) / (k + l);
    a /= 2; b /= 2;
    return { layer: 'building', kind: 3, id: `far/${t.id}`, props: { id: `far/${t.id}`, height: t.high, '@far': true, ...(t.use ? { subtype: t.use } : {}) }, p: [Float64Array.from([[-a, -b], [a, -b], [a, b], [-a, b]].flatMap(([x, z]) => [t.x + x * u - z * v, t.z + x * v + z * u]))] };
  });
}
