// THE PAPER MODEL OF A PLACE: the houses as plain blocks on the bare ground, some seconds before the draft they belong to is there. It is made of what
// the draft has fetched for itself (make.ts), so nothing is asked for twice. The site draws it behind a photo that is being lined up (site/src/reveal/).
import type { Close } from './heights';
import { cut } from './houses-mesh';
import { drop } from './frame';
import type { Lend } from './helper';
import { pack, unpack, type Parcel } from './parcel';
import { overland, turn, type Land, type Shape } from './plot';
import type { Tower } from './towers';
import { skyline } from './towers';

/** Blocks as triangles, in meters round the spot: x east, y up from the ground there, z south. */
export interface Blocks {
  position: Float32Array; index: Uint32Array;
  /** for every point: 1 where somebody told the height of the house, 0 where it is a guess */
  sure: Uint8Array;
  /** the corners of the outlines, x and z, with where each house begins among them (one more than there are houses), and its foot and roof */
  ring: Float32Array; start: Uint32Array; foot: Float32Array; roof: Float32Array;
  /** where the triangles of each house begin in `index`, and their end */
  from: Uint32Array;
}
/** What is drawn flat on the ground of the near and the middle square: water in red, streets in green, 0 to 255, row after row from the northwest. */
export interface Marks { half: number; n: number; px: Uint8Array }
export interface Paper {
  /** the ground's squares, the finest first, each heights over the spot with the Earth's curve taken off; `up`: how high the spot lies above the sea */
  ground?: { /** the two near squares come first, the two wide ones after them */ lands: Land[]; up: number };
  houses?: Blocks;
  /** the towers past the edge of the map that was fetched */
  far?: Blocks;
  marks?: Marks[];
}

const n0 = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
interface Block { rings: number[][]; area: number; from: number; to: number; sure: boolean; far: boolean }

/** Points of an outline that are where the walls turn. */
function plain(p: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < p.length; i += 2) { const k = out.length; if (!k || Math.hypot(p[i] - out[k - 2], p[i + 1] - out[k - 1]) > 0.12) out.push(p[i], p[i + 1]); }
  if (out.length > 2 && Math.hypot(out[0] - out[out.length - 2], out[1] - out[out.length - 1]) < 0.12) out.length -= 2;
  return out;
}

function blocks(shapes: Shape[], reach: number): Block[] {
  const parts = new Map<string, Shape[]>(), out: Block[] = [], guess: Block[] = [];
  for (const s of shapes) if (s.layer === 'building_part') { const k = String(s.props.building_id ?? ''); if (k) (parts.get(k) ?? (parts.set(k, []), parts.get(k)!)).push(s); }
  const make = (s: Shape): Block | null => {
    const pr = s.props;
    if (s.kind !== 3 || !s.p.length || pr.is_underground === true || n0(pr.level) < 0 || pr.class === 'bridge_structure') return null;
    const p = s.p[0], far = !!pr['@far'];
    if (!far && Math.hypot(p[0], p[1]) > reach) return null;
    const rings = [plain(p)], area = Math.abs(turn(rings[0])) / 2;
    if (rings[0].length < 6 || area < 5) return null;
    for (const h of s.p.slice(1)) { const q = plain(h); if (q.length >= 6 && Math.abs(turn(q)) > 18) rings.push(q); }
    const floors = Math.min(130, n0(pr.num_floors)), told = n0(pr.height) || floors * 3.2, from = n0(pr.min_height) || n0(pr.min_floor) * 3.1;
    return { rings, area, from, to: told > 1.5 ? told : 0, sure: told > 1.5, far };
  };
  for (const s of shapes) {
    if (s.layer !== 'building') continue;
    const whole = make(s);
    if (!whole) continue;
    const got = (parts.get(String(s.props.id ?? '')) ?? []).map(make).filter((q): q is Block => !!q && q.to > q.from), low = got.filter((q) => q.from < 1);
    if (got.length && low.reduce((a, q) => a + q.area, 0) > 0.55 * whole.area) { out.push(...got); continue; }
    if (got.length) { // the parts are only what rises over it
      const body = Math.max(3, Math.min(whole.to || 1e9, ...got.map((q) => (q.from > 2 ? q.from : q.to))));
      out.push({ ...whole, to: body, sure: true }, ...got.filter((q) => q.to > body + 0.4).map((q) => ({ ...q, from: Math.max(q.from, body) })));
      continue;
    }
    out.push(whole);
    if (!whole.to) guess.push(whole);
  }
  // what nobody told: as high as the houses round it that are about as large, or what such a house usually has
  const cells = new Map<string, Block[]>(), W = 140, built = new Map<string, number>(), C = 60;
  // (and where hardly any is told: a quarter that is mostly roofs has streets of four floors and more, one of gardens has not)
  if (guess.length) for (const b of out) if (b.from < 1) { const k = `${Math.floor(b.rings[0][0] / C)} ${Math.floor(b.rings[0][1] / C)}`; built.set(k, (built.get(k) ?? 0) + b.area); }
  const cover = (x: number, z: number): number => { let a = 0; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) a += built.get(`${Math.floor(x / C) + p} ${Math.floor(z / C) + q}`) ?? 0; return a / (9 * C * C); };
  for (const b of out) if (b.sure && !b.far && b.from < 1) { const k = `${Math.floor(b.rings[0][0] / W)} ${Math.floor(b.rings[0][1] / W)}`, l = cells.get(k); if (l) l.push(b); else cells.set(k, [b]); }
  for (const b of guess) {
    const [x, z] = b.rings[0], i = Math.floor(x / W), j = Math.floor(z / W), near = [-1, 0, 1].flatMap((q) => [-1, 0, 1].flatMap((p) => cells.get(`${i + p} ${j + q}`) ?? [])).filter((k) => Math.hypot(k.rings[0][0] - x, k.rings[0][1] - z) < W && k.area > 0.5 * b.area && k.area < 2 * b.area).map((k) => k.to).sort((p, q) => p - q);
    b.to = near.length > 2 ? near[near.length >> 1] : b.area < 45 ? 3 : b.area > 110 && cover(x, z) > 0.42 ? 13 : b.area < 260 ? 6.5 : 8;
  }
  return out;
}

function raise(all: Block[], ground: (x: number, z: number) => number): Blocks {
  const position: number[] = [], index: number[] = [], sure: number[] = [], ring: number[] = [], start: number[] = [0], from: number[] = [0], foot: number[] = [], roof: number[] = [];
  for (const b of all) {
    let low = Infinity, x0 = 0, z0 = 0;
    const o = b.rings[0];
    for (let i = 0; i < o.length; i += 2) { const y = ground(o[i], o[i + 1]); if (y < low) { low = y; x0 = o[i]; z0 = o[i + 1]; } }
    if (b.far) low = ground(x0, z0) || -drop(x0, z0);
    // (the walls go into the ground a little: it isn't as level as they are)
    const y0 = low + b.from - (b.from < 1 ? 0.6 : 0), y1 = low + b.to, flat: number[] = [], holes: number[] = [], first = position.length / 3;
    for (const r of b.rings) {
      if (flat.length) holes.push(flat.length / 2);
      const at = position.length / 3, n = r.length / 2;
      for (let i = 0; i < n; i++) { flat.push(r[2 * i], r[2 * i + 1]); position.push(r[2 * i], y0, r[2 * i + 1], r[2 * i], y1, r[2 * i + 1]); sure.push(+b.sure, +b.sure); }
      for (let i = 0; i < n; i++) { const a = at + 2 * i, c = at + 2 * ((i + 1) % n); index.push(a, c, a + 1, c, c + 1, a + 1); }
    }
    for (const t of cut(flat, holes, true)) index.push(...t.map((i) => first + 2 * i + 1));
    if (b.from > 1) for (const t of cut(flat, holes, false)) index.push(...t.map((i) => first + 2 * i));
    ring.push(...o); start.push(ring.length / 2); foot.push(low + b.from); roof.push(y1); from.push(index.length);
  }
  return { position: Float32Array.from(position), index: Uint32Array.from(index), sure: Uint8Array.from(sure), ring: Float32Array.from(ring), start: Uint32Array.from(start), from: Uint32Array.from(from), foot: Float32Array.from(foot), roof: Float32Array.from(roof) };
}

const WIDE: Record<string, number> = { motorway: 13, trunk: 12, primary: 11, secondary: 10, tertiary: 9, residential: 7.5, unclassified: 6.5, living_street: 6, pedestrian: 6, service: 4, track: 3, footway: 1.8, path: 1.4, steps: 2, cycleway: 2.2 };
/** Water and streets as one sees them on a plan, for one square. Drawn here point by point: a canvas in a worker waits for the page at each turn, two seconds of it while a globe is on the screen. */
export function marks(half: number, n: number, shapes: Shape[]): Marks {
  const px = new Uint8Array(n * n * 2), k = n / (2 * half), at = (v: number): number => (v + half) * k;
  // a band `w` pixels wide round a line, its corners and ends round
  const band = (r: ArrayLike<number>, w: number, c: number): void => {
    const reach = w / 2 + 1; // (half a pixel more on each side: a path has to hang together on a plan as coarse as this)
    for (let i = 2; i < r.length; i += 2) {
      const x0 = at(r[i - 2]), y0 = at(r[i - 1]), dx = at(r[i]) - x0, dy = at(r[i + 1]) - y0, l2 = dx * dx + dy * dy || 1e-9;
      const top = Math.max(0, Math.floor(Math.min(y0, y0 + dy) - reach)), low = Math.min(n - 1, Math.ceil(Math.max(y0, y0 + dy) + reach));
      if (Math.max(x0, x0 + dx) + reach < 0 || Math.min(x0, x0 + dx) - reach > n) continue;
      for (let y = top; y <= low; y++) {
        // (where along the row it is near enough: a long street across the square is not asked for at every point of its box)
        const Y = y + 0.5 - y0, a = Math.max(0, Math.min(1, dy ? (Y - reach) / dy : 0)), b = Math.max(0, Math.min(1, dy ? (Y + reach) / dy : 1)), slant = reach * Math.sqrt(1 + (dx * dx) / Math.max(dy * dy, 1e-9));
        const mid = dy ? x0 + (Y / dy) * dx : 0, from = Math.max(Math.min(x0 + dx * a, x0 + dx * b) - reach, dy ? mid - slant : -1), to = Math.min(Math.max(x0 + dx * a, x0 + dx * b) + reach, dy ? mid + slant : n);
        for (let x = Math.max(0, Math.floor(from - 0.5)), end = Math.min(n - 1, Math.ceil(to)); x <= end; x++) {
          const X = x + 0.5 - x0, t = Math.max(0, Math.min(1, (X * dx + Y * dy) / l2)), v = 255 * Math.min(1, reach - Math.hypot(X - t * dx, Y - t * dy)), o = 2 * (y * n + x) + c;
          if (v > px[o]) px[o] = v;
        }
      }
    }
  };
  // an area with its holes: four lines to a row, each with the very length it covers
  const area = (rings: ArrayLike<number>[]): void => {
    const S = 4, hits = new Map<number, number[]>();
    for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      let x0 = at(r[j]), y0 = at(r[j + 1]) * S - 0.5, x1 = at(r[i]), y1 = at(r[i + 1]) * S - 0.5;
      if (y0 > y1) [x0, y0, x1, y1] = [x1, y1, x0, y0];
      for (let y = Math.max(0, Math.ceil(y0)), end = Math.min(n * S, y1); y < end; y++) { const x = x0 + ((y - y0) / (y1 - y0)) * (x1 - x0), l = hits.get(y); if (l) l.push(x); else hits.set(y, [x]); }
    }
    for (const [y, l] of hits) {
      l.sort((p, q) => p - q);
      const row = 2 * n * Math.floor(y / S);
      for (let i = 0; i + 1 < l.length; i += 2) {
        const from = Math.max(0, l[i]), to = Math.min(n, l[i + 1]);
        for (let x = Math.floor(from); x < to; x++) px[row + 2 * x] = Math.min(255, px[row + 2 * x] + (255.9 / S) * (Math.min(to, x + 1) - Math.max(from, x)));
      }
    }
  };
  for (const s of shapes) {
    const cls = String(s.props.class ?? ''), sub = String(s.props.subtype ?? '');
    if (s.layer === 'water') {
      if (cls === 'swimming_pool' || sub === 'physical' || s.props.is_intermittent === true) continue;
      if (s.kind === 3) area(s.p); else if (s.kind === 2 && /river|stream|canal/.test(cls || sub)) for (const r of s.p) band(r, Math.max((cls === 'river' ? 9 : cls === 'canal' ? 7 : 1.6) * k, 0.8), 0);
    } else if (s.layer === 'segment' && s.kind === 2 && WIDE[cls] && WIDE[cls] * k > 0.7 && !/tunnel/.test(JSON.stringify(s.props.road_flags ?? ''))) for (const r of s.p) band(r, Math.max(WIDE[cls] * k, 2.4), 1); // (thinner than that a path breaks up into beads)
  }
  return { half, n, px };
}
/** What of a house the paper asks. */
const TOLD = ['id', 'building_id', 'is_underground', 'level', 'class', '@far', 'num_floors', 'height', 'min_height', 'min_floor'];
export const housed = ({ all, lands, reach }: { all: Parcel; lands: Land[]; reach: number }): Blocks => raise(blocks(unpack(all), reach), overland(lands));

/** Hands over each part of the paper as soon as what it is made of is there. Whatever can't be had is left out: the draft tells of that itself. */
export function paper(from: { /** the two near squares of it, some seconds before the rest */ close: Promise<Close>; ground: Promise<{ lands: Land[]; up: number }>; houses: Promise<Shape[]>; far: Promise<Tower[]>; map: Promise<{ near: Shape[]; mid: Shape[] }> }, reach: number, lend: Lend, give: (p: Paper) => void): void {
  const nothing = (e: unknown): void => { console.warn('paper', e); };
  // (the draft goes on working on these heights: the paper keeps them as they were surveyed)
  const land = from.ground.then(({ lands, up }) => ({ up, lands: lands.map((l) => ({ ...l, h: l.h.slice() })) }));
  const lay = ({ lands, up }: Close): void => give({ ground: { lands: lands.map((l) => ({ ...l, h: l.h.slice() })), up } });
  const near_ = Promise.race([from.close, land.then(({ lands, up }) => ({ lands: lands.slice(0, 2), up }))]), over = near_.then((c) => { lay(c); return c.lands.map((l) => ({ ...l, h: l.h.slice() })); }), whole = Promise.all([land, over]).then(([{ lands, up }]) => { lay({ lands: lands.slice(2), up }); return overland(lands); });
  Promise.all([over, from.houses]).then(async ([lands, all]) => give({ houses: await lend('blocks', { all: pack(all, TOLD), lands, reach }) })).catch(nothing);
  Promise.all([whole, from.far, from.houses]).then(([g, all, near]) => { give({ far: raise(blocks(skyline(all, near), reach), g) }); }).catch(nothing);
  from.map.then(({ near, mid }) => give({ marks: [marks(512, 1024, near), marks(4096, 1024, [...mid, ...near])] })).catch(nothing);
}
