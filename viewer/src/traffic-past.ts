// A world set to a day of long ago by its address (&when=1978-02-07): what drove then is worked back from what drives today, by the lines photocopy/traffic_tables.py
// has for a world that is built for such a day (`dated`; tests/test_traffic_past.py holds the two together).
import type { WorldDoc } from './load';
import type { TrafficLook } from './road-doc';

type Line = [year: number, share: number][];
/** how much of today's share a kind of body had, and how old the cars were */
const SUV: Line = [[1965, 0.01], [1980, 0.04], [1990, 0.1], [1995, 0.16], [1998, 0.24], [2002, 0.36], [2008, 0.55], [2015, 0.78], [2021, 1]];
const THEN: Record<string, Line> = {
  suv: SUV, suv_small: SUV, minivan: [[1983, 0], [1990, 0.6], [1996, 1.1], [2005, 1.4], [2021, 1]], pickup_big: [[1960, 0.6], [1995, 0.8], [2021, 1]],
  ebike: [[2005, 0], [2013, 0.15], [2021, 1]], cargo_bike: [[1995, 0.1], [2010, 0.35], [2021, 1]],
};
/** China and Vietnam came to work by bicycle */
const ASIA: Record<string, Line> = { bicycle: [[1985, 14], [1995, 9], [2005, 3], [2014, 1]], ebike: [[1998, 0], [2008, 0.8], [2014, 1]] };
const AGE: Line = [[1970, 0.45], [1995, 0.67], [2010, 0.87], [2021, 1]];
const PAINTED: [number, Record<string, number>][] = [
  [1972, { white: 17, black: 3, grey: 4, silver: 5, blue: 17, red: 13, green: 14, brown: 11, beige: 11, yellow: 7, orange: 4 }], [1987, { white: 20, black: 8, grey: 11, silver: 11, blue: 18, red: 16, green: 2.5, brown: 6, beige: 7, yellow: 0.7, orange: 0.4 }],
  [1995, { white: 19, black: 9, grey: 7, silver: 8, blue: 15, red: 17, green: 13, brown: 3, beige: 7.5, yellow: 0.8, orange: 0.3 }], [2003, { white: 16, black: 13, grey: 11, silver: 21, blue: 14, red: 11, green: 6, brown: 1.6, beige: 5, yellow: 0.8, orange: 0.6 }],
];

const along = (l: Line, y: number): number => { if (y <= l[0][0]) return l[0][1]; for (let i = 1; i < l.length; i++) if (y <= l[i][0]) return l[i - 1][1] + ((l[i][1] - l[i - 1][1]) * (y - l[i - 1][0])) / (l[i][0] - l[i - 1][0]); return l[l.length - 1][1]; };
const one = (w: Record<string, number>): Record<string, number> => { const s = Object.values(w).reduce((a, v) => a + v, 0) || 1; return Object.fromEntries(Object.entries(w).filter(([, v]) => v > 0).map(([k, v]) => [k, v / s])); };

/** The same place's traffic as it was in another year. */
export function dated<T extends Partial<TrafficLook>>(t: T, year: number, cc = ''): T {
  if (year >= 2016) return t;
  const then = cc === 'CN' || cc === 'VN' ? { ...THEN, ...ASIA } : THEN;
  const back = (b?: Record<string, number>): Record<string, number> | undefined => {
    if (!b) return b;
    const now = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, then[k] ? v * along(then[k], year) : v]));
    // who drives one of those now drove a saloon, a hatchback or an estate
    const gone = ['suv', 'suv_small', 'minivan', 'pickup_big'].reduce((a, k) => a + (k in b ? Math.max(0, b[k] - now[k]) : 0), 0), s = (now.sedan ?? 0) + 0.01, h = (now.hatch ?? 0) + 0.005, e = Math.max(now.wagon ?? 0, 0.14 * (s + h));
    for (const [k, v] of [['sedan', s], ['hatch', h], ['wagon', e]] as const) now[k] = (now[k] ?? 0) + (gone * v) / (s + h + e);
    return one(now);
  };
  const out: T = { ...t, year, bodies: back(t.bodies), bodies_open: back(t.bodies_open), livery: { ...t.livery } };
  if (cc !== 'CU') { // (there the cars of then are the cars of now)
    const i = Math.max(0, PAINTED.findLastIndex(([y]) => y <= year)), [y0, w0] = PAINTED[i], p = one(w0), [y1, w1] = PAINTED[i + 1] ?? [2016, t.colours ?? p], q = one(w1), u = Math.min(1, Math.max(0, (year - y0) / (y1 - y0)));
    out.colours = one(Object.fromEntries([...new Set([...Object.keys(p), ...Object.keys(q)])].map((k) => [k, (p[k] ?? 0) + ((q[k] ?? 0) - (p[k] ?? 0)) * u])));
    out.age = (t.age ?? 12) * along(AGE, year);
    out.old_share = Math.min(t.old_share ?? 0.14, Math.min(0.6, Math.max(0.02, 0.035 * (out.age - 8))));
  }
  if (year < 2007) delete out.livery!.bicycle; // nobody lent them by the hour
  return out;
}

/** Set a world's people, traffic and shops back to the year of a moment, where that is before their own. Again whenever a part of its papers comes in late. */
export function setBack(doc: WorldDoc, ms: number): void {
  const year = new Date(ms).getUTCFullYear(), own = new Date(doc.time.utc).getUTCFullYear(), before = (its?: number): boolean => year < (its ?? own);
  if (doc.traffic && before(doc.traffic.year)) doc.traffic = dated(doc.traffic, year, (doc.place.cc ?? '').toUpperCase());
  if (doc.folk && before(doc.folk.year)) doc.folk = { ...doc.folk, year };
  if (year < 2000 && before(doc.era)) doc.era = year;
}
