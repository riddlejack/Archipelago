// THE PAINT ON THE ROAD: photocopy/markings.py for the draft, as the country's table of roads has it.
import type { Line as Mark, RoadLook, TrafficLook } from '../road-doc';
import { BIG, rank, type Strip, type Way } from './roads-net';
import { GROUND } from './roads-tar';

const COLOURS = ['white', 'yellow', 'red', 'blue', 'green', 'orange', 'lightblue', 'turquoise', 'brown', 'black', 'darkred', 'lightgreen'];
const SEEN = [[235, 235, 230], [224, 169, 42], [190, 50, 40], [40, 80, 170], [50, 130, 70], [225, 120, 40], [120, 170, 215], [60, 180, 180], [120, 80, 55], [20, 20, 20], [120, 30, 30], [140, 200, 130]];
/** A street's paint has these colors only: a told one goes to the nearest. */
const named = (c?: string): string => {
  if (!c || COLOURS.includes(c)) return c ?? 'white';
  const v = [0, 2, 4].map((i) => parseInt(c.replace('#', '').slice(i, i + 2), 16)), off = SEEN.map((s) => Math.hypot(...s.map((q, i) => q - v[i])));
  return COLOURS[off.indexOf(Math.min(...off))];
};
const DRIVEN = new Set(['cars', 'turn', 'bus']), PARKED = new Set(['park', 'angled', 'square', 'half']), TRACK = 0.87;
/** letters as they are drawn on a road, four wide and six tall, a point's y from the foot */
const GLYPHS: Record<string, string> = {
  A: '0,0 0,4.5 1,6 3,6 4,4.5 4,0|0,2.6 4,2.6', B: '0,0 0,6 3,6 4,5 4,4 3,3.1 0,3.1|3,3.1 4,2.2 4,1 3,0 0,0', E: '4,6 0,6 0,0 4,0|0,3 3.2,3', L: '0,6 0,0 4,0', O: '.8,0 0,1.2 0,4.8 .8,6 3.2,6 4,4.8 4,1.2 3.2,0 .8,0', P: '0,0 0,6 3,6 4,5 4,3.6 3,2.6 0,2.6',
  R: '0,0 0,6 3,6 4,5 4,3.8 3,2.9 0,2.9|2.2,2.9 4,0', S: '4,4.8 3.2,6 .8,6 0,4.9 .4,3.7 3.6,2.4 4,1.2 3.2,0 .8,0 0,1.2', T: '0,6 4,6|2,6 2,0', U: '0,6 0,1.2 .8,0 3.2,0 4,1.2 4,6', N: '0,0 0,6 4,0 4,6', W: '0,6 1,0 2,3.6 3,0 4,6',
  止: '2,6 2,0|2,3.4 3.6,3.4|.8,3.6 .8,0|0,0 4,0', ま: '.5,5 3.5,5|.7,3.7 3.3,3.7|2,6 2,1 1.3,.2 .5,.6 .8,1.5 2,1.6 3.6,.5', れ: '1,6 1,0|.1,4.4 1.6,4.4 .1,1.6|.8,2.8 2,4.4 2.9,4.2 2.7,1.2 3.2,.4 4,1',
};
const STOPS = new Set(['US', 'CA', 'JP', 'KR', 'MX', 'BR', 'AR', 'CL', 'ZA', 'TH']);
/** no_parking and the like are in the builder's table, and left out of the viewer's type */
type Look = RoadLook & { edge_open: [string, string, number, number, number, number]; edge_town: [string, string, number, number, number, number]; median_edge: string; no_parking: [string, string, string, number] };

class Paint {
  readonly rows: number[] = [];
  put(q: Way, s0: number, t0: number, s1: number, t1: number, w0: number, colour: string, r0 = 0.3, r1 = r0, w1 = w0, along = 0): void {
    const a = q.line.at(s0, t0), b = q.line.at(s1, t1);
    this.rows.push(a[0], a[1], b[0], b[1], w0, w1, Math.max(0, COLOURS.indexOf(colour)), r0, r1, q.deck ? q.deck(s0) : GROUND, q.deck ? q.deck(s1) : GROUND, along);
  }
  along(q: Way, spans: [number, number][], t: number, width: number, colour: string, dash: [number, number] | null = null, wear = 0.3): void {
    if (!width) return;
    const [on, off] = dash ?? [0, 0];
    for (const [a, b] of spans) {
      if (b - a < 0.4) continue;
      const marks: [number, number][] = [];
      if (!on) marks.push([a, b]); else for (let k = Math.floor(a / (on + off)) * (on + off) + off / 2; k < b; k += on + off) marks.push([Math.max(a, k), Math.min(b, k + on)]);
      for (const [c, d] of marks) {
        if (d - c < Math.min(0.4, on || 1)) continue;
        const n = Math.max(1, Math.ceil((d - c) / 2.4));
        for (let i = 0; i < n; i++) this.put(q, c + ((d - c) * i) / n, t, c + ((d - c) * (i + 1)) / n, t, width, colour, wear, wear, width, ((d - c) * i) / n);
      }
    }
  }
  across(q: Way, s: number, a: number, b: number, width: number, colour: string, dash: [number, number] | null = null, base = 0.3): void {
    const lo = Math.min(a, b), hi = Math.max(a, b), [on, off] = dash ?? [hi - lo, 0];
    for (let c = lo; c < hi - 0.1; c += on + off) {
      const d = Math.min(c + on, hi), n = Math.max(1, Math.round((d - c) / 0.4));
      for (let i = 0; i < n; i++) { const u = c + ((d - c) * i) / n, v = c + ((d - c) * (i + 1)) / n; this.put(q, s, u, s, v, width, colour, worn(q, u, base), worn(q, v, base), width, u - c); }
    }
  }
}

/** How far the tyres have rubbed off what is painted there, 0 to 1. */
function worn(q: Way, t: number, base = 0.3): number {
  let m = 0;
  for (const [a, z, use] of q.x) if (DRIVEN.has(use) && a - 0.3 <= t && t <= z + 0.3) m = Math.max(m, Math.exp(-(((Math.abs(t - (a + z) / 2) - TRACK) / 0.3) ** 2)));
  return Math.min(1, base + 0.62 * m * ({ motorway: 1, trunk: 1, primary: 1, secondary: 0.9, tertiary: 0.8 }[q.cls] ?? 0.55));
}

function free(q: Way, shut: [number, number][]): [number, number][] {
  const out: [number, number][] = [], end = q.line.length;
  let at = 0;
  for (const [a, b] of [...shut].sort((p, r) => p[0] - r[0])) { if (a > at + 0.3) out.push([at, Math.min(a, end)]); at = Math.max(at, b); if (at >= end) break; }
  if (at < end - 0.3) out.push([at, end]);
  return out;
}

export interface Crossing { q: Way; at: number; how: string; lights: boolean }
/** Lays it all. `mapped`: crossings of the map by the way they lie on; `lights`: where signals stand. Sets each way's stops, and hands back where people cross. */
export function markings(ways: Way[], look_: RoadLook, t: TrafficLook, cc: string, mapped: { q: Way; at: number; how: string | null; lights: boolean }[], lights: [number, number][], half: number, lanes: Way[] = [], /** laid in stone, whatever the map says of it */ stone: (q: Way) => boolean = () => false, /** somebody saw where people cross there */ seen: (x: number, z: number) => boolean = () => false): { rows: Float32Array; cross: Crossing[] } {
  const look = look_ as Look, P = new Paint(), keep = t.left ? -1 : 1, shut = new Map<Way, [number, number][]>(ways.map((q) => [q, []])), luck = (q: Way, n: number) => (((q.seed * (5.13 + 2.91 * n) + 0.271 * n) % 1) + 1) % 1;
  type Arm = { q: Way; s: number; away: 1 | -1; mouth: number; length: number; signal: boolean; minor: boolean; n: number; cross: Crossing | null };
  const arms: Arm[] = [], knots = new Set(ways.flatMap((q) => q.knots.map((k) => k.k)));
  const main = (q: Way): boolean => !['service', 'living_street', 'unknown'].includes(q.cls);
  const fast = (q: Way): boolean => q.cls === 'motorway' || (q.cls === 'trunk' && q.roads[0].r.sub === 'link');
  for (const k of knots) {
    const here = k.arms.filter((a) => main(a.q) && shut.has(a.q));
    if (here.length < 3 || here.every((a) => fast(a.q))) continue;
    const signal = lights.some(([x, z]) => Math.hypot(x - k.x, z - k.z) < 24), top = Math.min(...here.map((a) => rank(a.q.cls)));
    const ways_ = here.map((a) => { const w = a.q.line.way(Math.min(Math.max(a.s + a.away * 1.5, 0), a.q.line.length), 1.5); return [w[0] * a.away, w[1] * a.away]; });
    here.forEach((a, i) => {
      const { q, s, away } = a;
      let mouth = 0;
      here.forEach((o, j) => { if (o.q === q || i === j) return; const c = Math.abs(ways_[i][0] * ways_[j][0] + ways_[i][1] * ways_[j][1]); if (c < 0.8) mouth = Math.max(mouth, o.q.half / Math.max(Math.sqrt(1 - Math.min(c, 0.9) ** 2), 0.5)); });
      mouth ||= q.half;
      let length = away > 0 ? q.line.length - s : s;
      for (const o of q.knots) if (o.k.arms.filter((b) => main(b.q)).length > 2) { const d = (o.s - s) * away; if (d > 1 && d < length) length = d; }
      const S = shut.get(q)!;
      if (mouth + 1 > length) { S.push([Math.min(s, s + away * length), Math.max(s, s + away * length)]); return; }
      S.push([Math.min(s, s + away * (mouth + 0.4)), Math.max(s, s + away * (mouth + 0.4))]);
      arms.push({ q, s, away, mouth, length, signal, minor: rank(q.cls) > top, n: here.length, cross: null });
    });
  }
  const [kind, bar, gap, deep] = look.crossing, cross: Crossing[] = [];
  for (const m of mapped) if (shut.has(m.q) && !cross.some((o) => o.q === m.q && Math.abs(o.at - m.at) < 5)) cross.push({ q: m.q, at: m.at, how: m.how ?? kind, lights: m.lights });
  for (const a of arms) {
    a.cross = cross.find((c) => c.q === a.q && (c.at - a.s) * a.away > 0 && (c.at - a.s) * a.away < a.mouth + 9) ?? null;
    const busy = (BIG.has(a.q.cls) && !fast(a.q)) || a.q.cls === 'residential';
    if (!a.cross && a.q.town && busy && !stone(a.q) && a.length > a.mouth + 14 && (a.signal || luck(a.q, 3 + (Math.round(a.s) % 7)) < look.crossing_share) && !seen(...a.q.line.at(a.s))) cross.push((a.cross = { q: a.q, at: a.s + a.away * (a.mouth + 0.9 + deep / 2), how: kind, lights: a.signal }));
  }
  for (const { q, at, how } of cross) {
    const lo = q.x[0][0] + 0.35, hi = q.x[q.x.length - 1][1] - 0.35, base = 0.12 + 0.3 * q.age * (0.5 + luck(q, 5)), wide = how !== 'lines' || kind === 'lines' ? bar : 0.3;
    if (how === 'lines') for (const e of [-1, 1]) P.across(q, at + (e * deep) / 2, lo, hi, wide, 'white', null, base);
    else {
      const n = Math.max(2, Math.round((hi - lo + gap) / (wide + gap))), step = (hi - lo + gap) / n;
      for (let i = 0; i < n; i++) { const c = lo + wide / 2 + i * step; P.put(q, at - deep / 2, c, at + deep / 2, c, wide, how === 'zebra_yellow' ? 'yellow' : 'white', worn(q, c, base)); }
    }
    shut.get(q)!.push([at - deep / 2 - 0.5, at + deep / 2 + 0.5]);
  }

  // ---- who waits where
  const all = t.priority === 'all_way_stop';
  for (const { q, s, away, mouth, length, signal, minor, n, cross: found } of arms) {
    const toward = -away;
    if ((q.one && q.one !== toward) || q.roads[0].r.told?.lines) continue;
    const [lo, hi] = side(q, toward, keep);
    if (hi - lo < 1.6) continue;
    const back = found ? Math.abs(found.at - s) + deep / 2 + (keep > 0 ? 1.2 : 1) : mouth + 0.6;
    if (back > length - 3) continue;
    const at = s + away * back;
    q.stops.push([at, toward]);
    const equal = !minor && !signal;
    if (!(signal || minor || (equal && all && luck(q, 8) < 0.75)) || (!signal && stone(q))) continue;
    shut.get(q)!.push([Math.min(s, at + away * 0.3), Math.max(s, at + away * 0.3)]);
    const stop = signal || all || (STOPS.has(cc) && minor);
    if (stop || look.give_way === 'none') { if (signal || BIG.has(q.cls) || luck(q, 9) < 0.6) P.across(q, at, lo, hi, look.stop_line_width, 'white', null, 0.22 + 0.2 * q.age); }
    else if (look.give_way === 'teeth') for (let c = lo + 0.15; c < hi - 0.5; c += 0.75) P.put(q, at - away * 0.1, c + 0.27, at + away * 0.6, c + 0.27, 0.55, 'white', 0.25 + 0.2 * q.age, 0.25 + 0.2 * q.age, 0.02);
    else for (const e of look.give_way === 'dashes_double' ? [0, 0.5] : [0]) P.across(q, at + away * e, lo, hi, look.give_way === 'dashes_double' ? 0.2 : 0.4, 'white', [0.6, 0.3], 0.22 + 0.2 * q.age);
    const mine = q.x.filter((r) => DRIVEN.has(r[2]) && (r[3] === toward || (r[3] === 0 && r[2] !== 'turn'))), space = length - back;
    if (signal && mine.length >= 2 && space > 22 && luck(q, 10) < look.arrows_share) {
      mine.sort((a, b) => (a[0] + a[1] - b[0] - b[1]) * toward);
      mine.forEach((r, i) => { const turn = i === 0 && n > 3 ? -1 : i === mine.length - 1 ? 1 : 0; for (const more of space > 40 ? [6, 24] : [6]) arrow(P, q, at + away * more, (r[0] + r[1]) / 2, toward, turn, turn === 0 || mine.length === 2 || keep * turn > 0, 0.3 + 0.25 * q.age); });
    } else if (stop && !signal && space > 12 && mine.length) {
      const say = cc === 'JP' ? '止まれ' : look.words.find((v) => ['STOP', 'ALTO', 'PARE', 'SLOW'].includes(v)) ?? 'STOP';
      if (say !== 'SLOW' && luck(q, 11) < (cc === 'US' ? 0.55 : ['JP', 'MX', 'BR'].includes(cc) ? 0.45 : 0.15)) { const r = mine[keep * toward > 0 ? mine.length - 1 : 0]; word(P, q, say, at + away * 2.2, (r[0] + r[1]) / 2, toward, 0.3 + 0.3 * q.age, Math.min(2, (r[1] - r[0]) * 0.62)); }
    }
  }

  // the Far East's lanes have no kerb: a white line on either side tells walkers from cars, tarred as they are from wall to wall
  const sided = ({ JP: 0.85, KR: 0.45, TW: 0.5 } as Record<string, number>)[cc] ?? 0;
  for (const q of lanes) if (!q.deck && q.cls !== 'service' && 2 * q.half >= 2.8 && luck(q, 18) < sided) {
    // (each side's line opens only where a lane comes in on that side: past the wall across from a side lane it goes on, as it does where the same street goes on under another number)
    for (const e of [-1, 1]) {
      const gaps = q.knots.flatMap(({ s, k }): [number, number][] => {
        const [tx, tz] = q.line.way(s, 1), wide = Math.max(0, ...k.arms.map((a) => {
          if (a.q === q) return 0;
          const w = a.q.line.way(Math.min(Math.max(a.s + a.away * 1.5, 0), a.q.line.length), 1.5), on = (w[0] * tx + w[1] * tz) * a.away, off = (w[1] * tx - w[0] * tz) * a.away;
          return Math.abs(on) > 0.85 || off * e < 0 ? 0 : a.q.half / Math.max(Math.abs(off), 0.5) + 0.6;
        }));
        return wide ? [[s - wide, s + wide]] : [];
      });
      P.along(q, free(q, gaps), e * q.half, 0.15, 'white', null, 0.1 + 0.34 * q.age);
    }
  }

  // ---- lines along the road
  for (const q of ways) {
    const x = q.x, parked = x.some((r) => PARKED.has(r[2])), told = q.roads[0].r.told;
    if (told?.lines) { for (const l of told.lines) P.along(q, free(q, shut.get(q)!), l.at * (told.turned ? -1 : 1), l.w ?? 0.12, named(l.color), l.dash ?? null, 0.16 + 0.34 * q.age); continue; }
    // (nobody paints dashes on setts: one lay by itself in a square of Trastevere)
    if (!parked && !q.deck && (stone(q) || [...q.roads[0].r.said].some((v) => /paving_stones|sett|cobble/.test(v)))) continue;
    if ((['service', 'unknown', 'living_street'].includes(q.cls) || (['residential', 'unclassified'].includes(q.cls) && !q.town && 2 * q.half < look.middle_from)) && !parked) continue;
    const open = free(q, shut.get(q)!), old = 0.16 + 0.34 * q.age, a = x[0][0], z = x[x.length - 1][1], roadway = x.reduce((s, r) => s + (DRIVEN.has(r[2]) ? r[1] - r[0] : 0), 0), big = BIG.has(q.cls), deck = !!q.deck;
    // (in North America any street with shops on it has its yellow middle, and a line that keeps the parked cars to their side)
    const shops = /^(US|CA)$/.test(cc) && q.town && q.roads.some(({ r }) => r.full);
    const striped = big || deck || (luck(q, 12) < (shops ? 0.9 : q.town ? 0.12 : 0.5) && roadway > (shops ? 5.6 : look.middle_from));
    for (let i = 0; i + 1 < x.length; i++) {
      const [, v, u0, d0] = x[i], [, , u1, d1] = x[i + 1], has = (u: string) => u0 === u || u1 === u, some = (S: Set<string>) => S.has(u0) || S.has(u1);
      if (DRIVEN.has(u0) && DRIVEN.has(u1)) {
        if (has('turn')) { const e = u1 === 'turn' ? 1 : -1; P.along(q, open, v - e * 0.1, 0.1, look.middle_colour, null, old); P.along(q, open, v + e * 0.1, 0.1, look.middle_colour, [look.lane[0], look.lane[1]], old); }
        else if (d0 === d1) { if (has('bus') && u0 !== u1) P.along(q, open, v, t.bus_lane ? 0.2 : 0.15, 'white', luck(q, 13) < 0.6 ? null : [3, 1], old); else if (striped || q.one) P.along(q, open, v, look.lane[2], 'white', [look.lane[0], look.lane[1]], old); }
        else if (striped && roadway >= (shops ? 5.6 : look.middle_from)) middle(P, q, open, v, look, old);
      } else if (some(PARKED) && some(DRIVEN)) {
        if (shops && luck(q, 14) < 0.8) P.along(q, open, v, 0.1, 'white', null, old);
        else if (q.town && look.parking_marks !== 'none' && luck(q, 14) < ({ line: 0.4, box: 0.5, T: 0.2 }[look.parking_marks] ?? 0.8) * (big ? 1 : 0.6)) P.along(q, open, v, 0.1, 'white', look.parking_marks === 'box' ? [1, 1] : null, old);
      } else if (has('cycle') && some(DRIVEN)) P.along(q, open, v, 0.15, 'white', luck(q, 15) < 0.7 ? null : [1, 1], old);
      else if (has('cycle') && some(PARKED)) P.along(q, open, v, 0.1, 'white', null, old);
      else if (has('edge') && some(DRIVEN)) {
        const [colour, k, on, off, width, share] = !q.town || deck ? look.edge_open : look.edge_town;
        if ((big || deck) && (deck || luck(q, 16) < share + (share >= 0.3 && ['motorway', 'trunk'].includes(q.cls) ? 0.5 : 0))) P.along(q, open, v, width || 0.1, q.one && v < 0 === q.one * keep > 0 ? look.median_edge : colour, k === 'dash' ? [on, off] : null, old * 0.7);
      }
    }
    // by the kerb of a town: a line now and then, and where one may not stop
    if (q.town && !deck && big && DRIVEN.has(x[0][2]) && DRIVEN.has(x[x.length - 1][2]) && luck(q, 16) < look.edge_town[5]) for (const v of [a + 0.45, z - 0.45]) P.along(q, open, v, look.edge_town[4], look.edge_town[0], look.edge_town[1] === 'dash' ? [look.edge_town[2], look.edge_town[3]] : null, old);
    const [colour, k, where, share] = look.no_parking ?? ['none', 'none', 'none', 0];
    const often = k === 'double' && q.roads.some(({ r }) => r.full) ? 0.95 : share * (big ? 1.3 : 0.8); // (a street of shops has them from end to end)
    if (where === 'road' && share && q.kerbed && !deck && (k === 'double' || luck(q, 17) < often)) {
      const spans = luck(q, 17) < often ? open : open.flatMap(([b, c]): [number, number][] => (c - b > 14 ? [...(b > 1 ? [[b, b + 6] as [number, number]] : []), ...(c < q.line.length - 1 ? [[c - 6, c] as [number, number]] : [])] : []));
      for (const [r, v, e] of [[x[0], a, 1], [x[x.length - 1], z, -1]] as [Strip, number, number][]) if (!PARKED.has(r[2]) || spans !== open) for (const o of k === 'double' ? [0.25, 0.43] : [0.25]) P.along(q, spans, v + e * o, 0.075, colour, k === 'dash' ? [1, 1] : null, old * 0.8);
    }
    // lanes with a colour of their own, and what is written on them
    for (const r of x) {
      const mid = (r[0] + r[1]) / 2;
      if (r[2] === 'cycle') {
        if (t.cycle_colour && t.cycle_where === 'whole') P.along(q, [[0, q.line.length]], mid, r[1] - r[0] - 0.1, t.cycle_colour, null, 0.12 + 0.2 * q.age);
        for (const [c, d] of open) for (let s = c + 6; s < d - 3; s += 70) bicycle(P, q, s, mid, r[3] || 1, old);
      } else if (r[2] === 'bus') {
        if (t.bus_lane) P.along(q, open, mid, r[1] - r[0] - 0.25, t.bus_lane, null, 0.3 + 0.25 * q.age);
        for (const [c, d] of open) for (let s = c + 14; s < d - 12; s += 80) word(P, q, 'BUS', s, mid, r[3] || 1, old, 1.9);
      } else if ((r[2] === 'angled' || r[2] === 'square') && look.parking_marks !== 'none') {
        const lean = r[2] === 'angled' ? 0.8 : Math.PI / 2, pitch = 2.55 / Math.sin(lean), right = mid > 0, kerb = right ? r[1] - 0.1 : r[0] + 0.1, inner = right ? r[0] : r[1], way = q.one || (right ? keep : -keep);
        for (const [c, d] of open) for (let s = c + 1; s < d - 1; s += pitch) { const e = lean < 1.5 ? s - (way * Math.abs(kerb - inner)) / Math.tan(lean) : s; if (e >= c && e <= d) P.put(q, s, kerb, e, inner, 0.1, 'white', old * 0.7); }
      }
    }
  }
  const lim = half - 6, rows: number[] = [];
  for (let i = 0; i < P.rows.length; i += 12) if (Math.max(Math.abs(P.rows[i]), Math.abs(P.rows[i + 1]), Math.abs(P.rows[i + 2]), Math.abs(P.rows[i + 3])) < lim) for (let c = 0; c < 12; c++) rows.push(P.rows[i + c]);
  return { rows: new Float32Array(rows), cross };
}

/** What of the street's width is driven by those who go that way. */
function side(q: Way, d: number, keep: number): [number, number] {
  const r = q.x.filter((v) => ['cars', 'bus', 'cycle'].includes(v[2]) && v[3] === d);
  if (r.length) return [Math.min(...r.map((v) => v[0])) + 0.1, Math.max(...r.map((v) => v[1])) - 0.1];
  const all = q.x.filter((v) => DRIVEN.has(v[2])), lo = all.length ? Math.min(...all.map((v) => v[0])) : -q.half, hi = all.length ? Math.max(...all.map((v) => v[1])) : q.half, mid = (lo + hi) / 2;
  return q.one ? [lo, hi] : d * keep > 0 ? [mid + 0.1, hi - 0.1] : [lo + 0.1, mid - 0.1];
}

function middle(P: Paint, q: Way, open: [number, number][], v: number, look: Look, old: number): void {
  const [kind, on, off, width] = (q.town ? look.middle_town : look.middle_open) as Mark, [banned, ban] = look.middle_ban;
  if (kind === 'none') return;
  for (const [a, b] of open) {
    let cut: [number, number, string, string][] = [[a, b, kind, look.middle_colour]];
    if (kind === 'dash' && q.line.length > 30) { // near a junction, and where the road bends too much to see, nobody may cross it
      const near = q.town ? 12 : 30, by = (s: number) => q.stops.some(([e]) => Math.abs(e - s) < 3), lo = a + (by(a) ? near : 0), hi = b - (by(b) ? near : 0);
      cut = [];
      if (lo >= hi) cut.push([a, b, ban, banned]);
      else {
        if (lo > a) cut.push([a, lo, ban, banned]);
        const n = Math.max(1, Math.round((hi - lo) / 24));
        for (let i = 0; i < n; i++) {
          const c = lo + ((hi - lo) * i) / n, d = lo + ((hi - lo) * (i + 1)) / n, p = q.line.way(Math.max(c - 20, 0)), r = q.line.way(Math.min(d + 20, q.line.length)), tight = !q.town && p[0] * r[0] + p[1] * r[1] < 0.95, last = cut[cut.length - 1], k = tight ? ban : kind, colour = tight ? banned : look.middle_colour;
          if (last && last[2] === k && last[3] === colour) last[1] = d; else cut.push([c, d, k, colour]);
        }
        if (hi < b) cut.push([hi, b, ban, banned]);
      }
    }
    const w = width || 0.1, dash: [number, number] = [on || 3, off || 6];
    for (const [c, d, k, colour] of cut) {
      if (['double', 'double_dash', 'solid_dash'].includes(k)) [-0.05 - w / 2, 0.05 + w / 2].forEach((o, i) => P.along(q, [[c, d]], v + o, w, colour, k === 'double_dash' || (k === 'solid_dash' && i) ? dash : null, old));
      else P.along(q, [[c, d]], v, w, colour, k === 'dash' ? dash : null, old);
    }
  }
}

function arrow(P: Paint, q: Way, s: number, t: number, d: number, turn: number, through: boolean, wear: number): void {
  const L = 4, bit = (a: number, b: number, c: number, e: number, w0: number, w1 = w0) => P.put(q, s + d * a, t + d * b, s + d * c, t + d * e, w0, 'white', worn(q, t + d * b, wear * 0.8), worn(q, t + d * e, wear * 0.8), w1);
  if (through) { bit(0, 0, L * 0.62, 0, 0.15); bit(L * 0.62, 0, L, 0, 0.62, 0.02); }
  if (turn) { const k = L * 0.38; if (!through) bit(0, 0, k, 0, 0.15); bit(k - 0.1, 0, k + 0.5, turn * 0.28, 0.17); bit(k + 0.46, turn * 0.24, k + 0.62, turn * 0.42, 0.3); bit(k + 0.62, turn * 0.4, k + 0.72, turn * 0.95, 0.95, 0.03); }
}

function word(P: Paint, q: Way, say: string, s: number, t: number, d: number, wear: number, wide: number): void {
  const tall = say === '止まれ', n = tall ? 1 : say.length, cell = tall ? 1.3 : Math.min(wide / Math.max(n, 2.2), 0.62), high = tall ? 1.5 : 2.4, stroke = n > 1 ? 0.11 : 0.15, k = (cell * (tall ? 1 : 0.76)) / 4;
  [...say].forEach((ch, i) => {
    const x0 = tall ? -cell / 2 : (-n * cell) / 2 + i * cell + cell * 0.12, y0 = tall ? i * 1.9 : 0;
    for (const part of (GLYPHS[ch] ?? '').split('|')) { const p = part.split(' ').filter(Boolean).map((v) => v.split(',').map(Number)); for (let j = 0; j + 1 < p.length; j++) P.put(q, s + d * (y0 + (p[j][1] / 6) * high), t + d * (x0 + p[j][0] * k), s + d * (y0 + (p[j + 1][1] / 6) * high), t + d * (x0 + p[j + 1][0] * k), stroke, 'white', wear); }
  });
}

function bicycle(P: Paint, q: Way, s: number, t: number, d: number, wear: number): void {
  const bit = (p: number[], r: number[]) => P.put(q, s + d * p[0], t + d * p[1], s + d * r[0], t + d * r[1], 0.055, 'white', wear);
  for (const off of [-0.32, 0.32]) for (let k = 0; k < 10; k++) { const at = (i: number) => [0.32 + 0.32 * Math.sin((i * Math.PI) / 5), off + 0.22 * Math.cos((i * Math.PI) / 5)]; bit(at(k), at(k + 1)); }
  const a = [0.32, -0.32], b = [0.36, -0.02], c = [0.95, 0.2], e = [0.98, -0.14], g = [0.32, 0.32];
  for (const [p, r] of [[a, b], [b, c], [c, e], [e, a], [e, b], [c, g], [c, [1.2, 0.16]], [[1.2, 0.16], [1.2, 0.3]], [e, [1.14, -0.17]], [[1.14, -0.28], [1.14, -0.06]]]) bit(p, r);
}
