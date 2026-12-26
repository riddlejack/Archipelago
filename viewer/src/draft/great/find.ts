// WHICH HOUSES OF A TOWN ARE GREAT BUILDINGS, and setting them down there. The map calls some of them church, mosque, castle; the open catalogue (known.ts) knows more, and how
// old; a light may be no more than a dot. Each gets its record (site.ts), is raised by rule (index.ts), and goes in with what people made by hand (../made.ts): so the map's own
// box goes, and the page draws it with the material that knows stone, slate and tile.
import type { Made } from '../made';
import { turn, within, type Land, type Plot, type Shape } from '../plot';
import { FACED } from '../marble';
import { CAPITOLS } from '../capitols';
import { fronts } from '../harmonic';
import { brief } from './brief';
import { shade, Work } from './work';
import { beacons, lightSite, lit, towerSite } from './lights';
import type { Listed } from './known';
import type { Raised } from './index';
import { middle, outlineAt, siteOf, type Site } from './site';

/** One to be raised: its record, where its middle lies, how much of the small things is worth making from where one stands. */
export interface Great { site: Site; x: number; z: number; reach: number; fine: 0 | 1 | 2 }
/** What came of it. `at` which of those that were asked for. */
export interface Stands { at: number; it: Raised; top: number }

const HOLY = /^(church|cathedral|chapel|basilica|mosque|synagogue|temple|shrine|monastery|abbey)$/, OTHER = /^(castle|palace|lighthouse|town_?hall|city_?hall|parliament)$/, NEAR = 260, MIDDLE = 520;
/** So many are thought of in a town, the nearest and greatest first: Rome has three hundred churches within a mile. */
const MANY = 40;
const area = (s: Shape): number => Math.abs(turn(s.p[0])) / 2;
/** Where another part of the draft has something better that was judged good: Notre-Dame's front, Italy's faced cathedrals, Saint Mark's, the capitols. */
function kept(lat: number, lon: number): { x: number; z: number; r: number }[] {
  const k = 111195 * Math.cos((lat * Math.PI) / 180), at = (a: number, b: number, r: number): { x: number; z: number; r: number } => ({ x: (b - lon) * k, z: (lat - a) * 111195, r });
  return [...fronts(lat, lon).map((f) => ({ x: f.x, z: f.z, r: 120 })), ...FACED.map(([a, b, r]) => at(a, b, r)), ...CAPITOLS.map(([a, b]) => at(a, b, 70)), at(45.434567, 12.339907, 90)].filter((q) => Math.hypot(q.x, q.z) < 3000);
}

/** The great buildings within reach. `free` says whether a spot is nobody's yet. */
export function greats(map: Plot['map'], list: readonly Listed[], frame: Plot['frame'], cc: string, reach: number, free: (s: Shape) => boolean): Great[] {
  const away = kept(frame.lat, frame.lon), houses = (map.building ?? []).filter((s) => s.kind === 3 && s.p[0]?.length >= 6 && !s.cut && !s.props.made), taken = new Set<Shape>(), found: { d: number; make: (local: Plot['map']) => Site | null; x: number; z: number; r: number }[] = [];
  const spot = (x: number, z: number): [number, number] => frame.spot(x, z), ours = (x: number, z: number): boolean => !away.some((q) => Math.hypot(q.x - x, q.z - z) < q.r);
  const about = (x: number, z: number, r: number): Plot['map'] => { const out: Plot['map'] = {}; for (const k of ['building', 'building_part', 'segment', 'land_use', 'infrastructure', 'water', 'land', 'place', 'light']) { const l = map[k]; if (l) out[k] = k === 'segment' || k === 'water' || k === 'land' ? l.filter((s) => s.p.some((p) => { for (let i = 0; i < p.length; i += 2) if (Math.abs(p[i] - x) < r && Math.abs(p[i + 1] - z) < r) return true; return s.kind === 3 && within(s.p, x, z); })) : l.filter((s) => s.p[0] && Math.abs(s.p[0][0] - x) < r && Math.abs(s.p[0][1] - z) < r); } return out; };
  const add = (s: Shape, known?: Listed['known']): void => { if (taken.has(s) || !free(s)) return; const [x, z] = middle(s.p[0]), a = area(s), r = Math.sqrt(a); if (!ours(x, z)) return; taken.add(s); found.push({ d: Math.max(0, Math.hypot(x, z) - r) / Math.sqrt(8 + r), x, z, r, make: (local) => siteOf(s, local, spot, cc, known) }); };
  const lights: [number, number][] = [], shine = (x: number, z: number, known?: Listed['known'], id?: string): void => { if (lights.some(([a, b]) => Math.hypot(a - x, b - z) < 90) || !ours(x, z)) return; lights.push([x, z]); found.push({ d: Math.max(0, Math.hypot(x, z) - 20) / 7, x, z, r: 20, make: (local) => lightSite(local, x, z, spot, cc, known, id) }); };
  for (const q of list) {
    if (q.known.kind === 'lighthouse') { shine(q.x, q.z, q.known, q.id); continue; }
    const s = outlineAt(near(houses, q.x, q.z, 160), q.x, q.z, q.known.name, q.known.kind === 'tower' ? 8 : 60);
    if (s) add(s, q.known); else if (q.known.kind === 'tower' && ours(q.x, q.z)) found.push({ d: Math.hypot(q.x, q.z) / 6, x: q.x, z: q.z, r: 8, make: (local) => towerSite(local, q.x, q.z, spot, cc, q.known, q.id) });
  }
  for (const q of beacons(map)) if (Math.max(Math.abs(q.p[0][0]), Math.abs(q.p[0][1])) < reach) shine(q.p[0][0], q.p[0][1]);
  for (const s of houses) {
    const w = String(s.props.class ?? ''), holy = HOLY.test(w);
    if (s.props.class === 'lighthouse' || (lit(s) && area(s) < 700 && !holy)) { const [x, z] = middle(s.p[0]); shine(x, z); continue; }
    if ((holy && area(s) > 45) || (OTHER.test(w) && area(s) > 90)) add(s);
  }
  found.sort((a, b) => a.d - b.d);
  const out: Great[] = [];
  for (const q of found.slice(0, MANY)) {
    const site = q.make(about(q.x, q.z, Math.max(150, q.r * 1.5 + 100))); if (!site || !brief(site).kind) continue;
    const [x, z] = frame.plan(site.lat, site.lon); if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 1.5)) continue;
    let r = 0; const p = site.rings[0]; for (let i = 0; i < p.length; i += 2) r = Math.max(r, Math.hypot(p[i], p[i + 1]));
    const d = Math.hypot(x, z) - r; out.push({ site, x, z, reach: r, fine: d < NEAR && out.length < 3 ? 2 : d < MIDDLE && out.length < 10 ? 1 : 0 });
  }
  return out;
}
/** What their articles and photographs tell (facts.ts): how many towers, how high, of what stone and color. The masons wait for it a moment and no longer; without an answer they work from the map. */
export async function learn(all: readonly Great[], list: readonly Listed[], data: string, wait = 9000): Promise<void> {
  const some = all.slice(0, FIRST).filter((g) => g.reach > 5); if (!some.length || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  let late = false; const work = (async (): Promise<void> => {
    const [{ fetchFacts, fitting, merge }, eye] = await Promise.all([import('./facts'), import('./eye')]), see = eye.willing() ? (i: ImageBitmap, kind: string) => (/church|cathedral|basilica|abbey|chapel|monastery/.test(kind) ? eye.towers(i, `${data}eye/`) : Promise.resolve(null)) : undefined, found = await fetchFacts(some.map(({ site: s }) => { const q = list.find((l) => l.known === s.known); return q ? { id: q.id, cc: s.cc, kind: q.known.kind } : { name: s.name, lat: s.lat, lon: s.lon, cc: s.cc, kind: s.kind }; }), { wait: 4000, see });
    if (late) return; some.forEach(({ site: s }, i) => { const f = found[i]; if (f) s.known = merge(s.known ?? { kind: s.kind, styles: [] }, fitting(f.known, s.rings[0], s.height)); });
  })();
  await Promise.race([work.catch((e) => console.warn('draft: no facts', e)), new Promise((ok) => setTimeout(ok, wait))]); late = true;
}
const near = (all: Shape[], x: number, z: number, r: number): Shape[] => all.filter((s) => Math.abs(s.p[0][0] - x) < r + 60 && Math.abs(s.p[0][1] - z) < r + 60);

/** How many triangles they may have among them; past the first number they are made plainer. And, for a machine that is slow with it, seconds after which no more are begun. */
const PLAINER = 450_000, TRIANGLES = 1_000_000, HURRY = 3, ENOUGH = 25;
/** All of them, the nearest first (helper.ts: beside the rest of the draft). */
export function raised(all: readonly { site: Site; fine: 0 | 1 | 2 }[], raise: (s: Site, fine: 0 | 1 | 2) => Raised | null): Stands[] {
  const t0 = performance.now(), out: Stands[] = []; let many = 0;
  for (const [at, { site, fine }] of all.entries()) {
    if (performance.now() - t0 > ENOUGH * 1000 || many > TRIANGLES) break;
    try {
      const it = raise(site, many > PLAINER || performance.now() - t0 > HURRY * 1000 ? 0 : fine); if (!it) continue;
      let top = 0; for (let i = 1; i < it.position.length; i += 3) top = Math.max(top, it.position[i]);
      many += it.index.length / 3; out.push({ at, it, top });
    } catch (e) { console.warn('draft: could not raise', site.id, e); }
  }
  return out;
}

/** Makes the ground under one fit to stand on. The survey saw its roof, or what lay there before, and leaves a heap that comes up through the floor: Formentor's light had a hill in its
 *  parlour. What rises over the lie of the land ten metres round about is taken off up to six metres out, and inside its walls the ground stays below the floor. Gives back how high the floor lies. */
function bedded(land: Land, ground: Plot['ground'], ring: number[]): number {
  const { half, cell, n, h } = land, m = ring.length / 2, sign = turn(ring) > 0 ? 1 : -1, out: [number, number][] = [];
  for (let i = 0; i < m; i++) {
    const a = i * 2, b = ((i + 1) % m) * 2, dx = ring[b] - ring[a], dz = ring[b + 1] - ring[a + 1], l = Math.hypot(dx, dz) || 1;
    for (let k = 0, steps = Math.max(1, Math.round(l / 4)); k < steps; k++) { const t = (k + 0.5) / steps, x = ring[a] + dx * t + ((dz / l) * sign) * 10, z = ring[a + 1] + dz * t - ((dx / l) * sign) * 10; if (!within([ring], x, z) && gap(ring, x, z) > 8) out.push([x, z]); }
  }
  let lie = (_x: number, _z: number): number => Infinity;
  if (out.length > 5) { // a plane through what lies round it, twice, the second time without what stands far off the first
    let use = out.map(([x, z]) => [x - ring[0], z - ring[1], ground(x, z)]);
    for (let turnn = 0; turnn < 2; turnn++) {
      const s = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (const [x, z, y] of use) { s[0] += x * x; s[1] += x * z; s[2] += x; s[3] += z * z; s[4] += z; s[5]++; s[6] += x * y; s[7] += z * y; s[8] += y; }
      const [xx, xz, xo, zz, zo, oo, xy, zy, oy] = s, det = xx * (zz * oo - zo * zo) - xz * (xz * oo - zo * xo) + xo * (xz * zo - zz * xo); if (Math.abs(det) < 1e-3) break;
      const a = (xy * (zz * oo - zo * zo) - xz * (zy * oo - zo * oy) + xo * (zy * zo - zz * oy)) / det, b = (xx * (zy * oo - oy * zo) - xy * (xz * oo - zo * xo) + xo * (xz * oy - zy * xo)) / det, c = (oy - a * xo - b * zo) / oo;
      lie = (x, z) => a * (x - ring[0]) + b * (z - ring[1]) + c;
      const off = use.map(([x, z, y]) => Math.abs(y - (a * x + b * z + c))), usual = [...off].sort((p, q) => p - q)[Math.floor(off.length * 0.6)] + 0.3, kept = use.filter((_, i) => off[i] <= 2 * usual); if (kept.length < 5) break; use = kept;
    }
  }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < ring.length; i += 2) { x0 = Math.min(x0, ring[i]); x1 = Math.max(x1, ring[i]); z0 = Math.min(z0, ring[i + 1]); z1 = Math.max(z1, ring[i + 1]); }
  const at = (v: number): number => Math.max(0, Math.min(n - 1, Math.round((v + half) / cell - 0.5))), near = Math.max(Math.abs(x0), Math.abs(x1), Math.abs(z0), Math.abs(z1)) < half - 8, inner: number[] = [];
  if (near) for (let j = at(z0 - 6); j <= at(z1 + 6); j++) for (let i = at(x0 - 6); i <= at(x1 + 6); i++) {
    const x = (i + 0.5) * cell - half, z = (j + 0.5) * cell - half, o = j * n + i, on = within([ring], x, z), d = on ? 0 : gap(ring, x, z); if (d > 6) continue;
    if (on) inner.push(o);
    const most = lie(x, z) + 0.25 + Math.max(0, d - 3) * 0.9; if (h[o] > most) h[o] = most;
  }
  const under: number[] = []; for (let i = 0; i < ring.length; i += 2) under.push(ground(ring[i], ring[i + 1])); under.sort((a, b) => a - b);
  // (a little above the middle of the lie of the land, as the finished places have it: photocopy/byrule.py)
  const foot = under[Math.floor((under.length - 1) * 0.6)];
  for (const o of inner) h[o] = Math.min(h[o], foot - 0.25);
  return foot;
}
const gap = (p: ArrayLike<number>, x: number, z: number): number => { let d = Infinity; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], t = Math.max(0, Math.min(1, ((x - p[j]) * dx + (z - p[j + 1]) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(p[j] + dx * t - x, p[j + 1] + dz * t - z)); } return d; };

const EMPTY = { members: new Float32Array(0), groups: new Float32Array(0), spans: new Float32Array(0) };
/** Two errands: the nearest, and the rest. */
export const FIRST = 8;
/** Their places are theirs from now on, while the masons are still at work: the map's houses there are told so (houses.ts leaves them out), its pieces go, and the ground is made fit to stand on. The stone comes with `follow`. */
export function seated(all: readonly Great[], { map, ground, lands }: Pick<Plot, 'map' | 'ground' | 'lands'>): Made[] {
  return all.map(({ site, x, z, reach }): Made => {
    const top = site.height || site.known?.height || 16, ring = site.rings[0].map((v, i) => v + (i % 2 ? z : x)), size = Math.abs(turn(ring)) / 2, mine = (s: Shape): boolean => {
      if (!s.p[0] || s.kind !== 3 || Math.abs(s.p[0][0] - x) > 2 * reach + 40 || Math.abs(s.p[0][1] - z) > 2 * reach + 40) return false;
      const [a, b] = middle(s.p[0]); return within([ring], a, b) && area(s) < size * 1.02;
    };
    if (!site.point) for (const s of map.building ?? []) if (mine(s)) { s.props.made = site.name || 'a great building'; s.props.height = top; }
    map.building_part = map.building_part?.filter((s) => !mine(s));
    const foot = bedded(lands[0], ground, ring); let low = foot; for (let i = 0; i < ring.length; i += 2) low = Math.min(low, ground(ring[i], ring[i + 1]));
    return { name: site.name, at: [site.lat, site.lon], top, reach, x, z, takes: null, raw: true, foot, deep: Math.min(30, foot - low + 1.5), part: EMPTY as unknown as Made['part'] };
  });
}
function built(m: Made, site: Site, it: Raised | null): void {
  const part = founded(site, it, m.deep ?? 1); m.corners = part.position.length / 3; m.triangles = part.index.length / 3; m.part = { ...EMPTY, ...part };
}
/** What was made meanwhile goes up in the places kept for it. Where nothing came of one, plain walls of its stone stand: the map's house has gone. */
export function follow(places: Made[], all: readonly Great[], got: readonly Stands[]): void {
  places.forEach((m, i) => { const q = got.find((r) => r.at === i); if (q) m.top = q.top; built(m, all[i].site, q?.it ?? null); });
}

export type Mesh = Omit<Raised, 'front' | 'door'>;
/** With a wall of its own stone under all its outline, so far down. */
export function founded(site: Site, it: Raised | null, deep: number): Mesh {
  const w = new Work(0), r = site.rings[0], ring: [number, number][] = [], wall = brief(site).wall; for (let i = r.length - 2; i >= 0; i -= 2) ring.push([r[i], r[i + 1]]);
  w.use(shade(wall, 0.82)).prism(ring, -deep, 0.03, false);
  if (!it) w.use(wall).prism(ring, 0, site.height || 9);
  const b = w.pack(); if (!it) return b;
  const n = it.position.length / 3, both = <T extends Float32Array | Uint8Array | Int8Array | Uint32Array>(p: T, q: T): T => { const o = new (p.constructor as new (n: number) => T)(p.length + q.length); o.set(p); o.set(q, p.length); return o; };
  for (let i = 0; i < b.index.length; i++) b.index[i] += n;
  return { position: both(it.position, b.position), normal: both(it.normal, b.normal), stuff: both(it.stuff, b.stuff), colour: both(it.colour, b.colour), size: both(it.size, b.size), arc: both(it.arc, b.arc), water: both(it.water, b.water), index: both(it.index, b.index) };
}
