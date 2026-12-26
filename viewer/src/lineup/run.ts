// The whole finding, step after step, in one place: called by the worker, and by the tests without one.
import { type View } from './camera';
import { AWAY, Draw } from './draw';
import { Finder, type Found } from './find';
import type { Fields } from './lens';
import { type Picture, reading } from './reading';
import { type Moved, Settler } from './settle';
import type { Guess, Lined, Placed, Reading, Scene, Settled } from './types';

export interface Steps { depth?: (p: Picture) => Promise<{ near: Float32Array; w: number; h: number } | null>; shows?: (p: Picture) => Promise<Reading['shows']>; lens?: (p: Picture) => Promise<Fields | null>; onStep?: (name: string, done: number, now?: Placed) => void; stopped?: () => boolean; rest?: () => Promise<void>; /** false leaves the last step out */ settle?: boolean; plan?: typeof PLAN }
/** How many views are climbed from, how far apart they are, and for both climbs how many cameras a round and how many rounds. */
const PLAN = { starts: 24, metres: 9, first: [9, 8], second: 12 };
/** The same where the spot and the direction are known about: half as many to follow, and a few that look elsewhere, in case what is known is wrong. */
const NEAR = { starts: 12, metres: 6, first: [9, 7], second: 10 }, ELSEWHERE = 4;
/** Where the spot is held, a camera a few meters off costs as much as a clearly worse picture. */
const HOLD = 4;
/** By how much the best view has to beat every view from another spot or in another direction before the page may say that it fits: of 21 photos whose cameras are known the 10 that did were all right,
 *  and of the rest one in two was not (2026-12-26). */
const CLEAR = 0.35;
/** And from so many meters to the side it may not look the same (Tallinn, an open road: 'yes', 52 m off). */
const VAGUE = 45;
/** So many meters to each side the best camera is tried again; and by how much the fit drops there where the spot is just about told (measured on 29 finds in Chicago: 0.1 or less where the
 *  camera was 27 to 48 m off, 0.2 to 1 where it was right). */
const SLIDE = 25, DROP = 0.17;
/** Lets waiting messages in. A timer would cost 4 ms each time. */
function breath(): () => Promise<void> { const { port1, port2 } = new MessageChannel(); let on: (() => void) | null = null; port1.onmessage = () => { on?.(); on = null; }; return () => new Promise<void>((r) => { on = r; port2.postMessage(0); }); }
/** Shape, the photo's own outlines explained, and what it shows, in one number. */
const whole = ([shape, told, kinds]: [number, number, number]) => (kinds ? 0.5 * shape + 2 * told + 5 * kinds : shape + 0.5 * told); // (kinds is nothing where the second network is missing)
const turned = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
/** The likeliest that are not the same place and direction over again. */
function apart(all: Found[], most: number, metres: number, degrees: number): Found[] {
  const out: Found[] = [];
  for (const f of all) { if (out.length >= most) break; if (!out.some((o) => Math.hypot(o.view[0] - f.view[0], o.view[2] - f.view[2]) < metres && turned(o.view[3], f.view[3]) < degrees)) out.push(f); }
  return out;
}
/** A camera that is followed to the end, with the houses as the photo shows them from there. */
interface Lead extends Found { moved: Map<number, Moved> }
/** The browser may take the card away in the middle (Safari does at times): then all is drawn anew, once. */
export async function find(photo: Picture, scene: Scene, guess: Guess, by: Steps = {}, kept?: Draw): Promise<Lined> {
  try { return await search(photo, scene, guess, by, kept); } catch (e) { if (kept || !(e instanceof Error) || e.message !== AWAY) throw e; const l = await search(photo, scene, guess, by); l.seconds.again = 1; return l; }
}
async function search(photo: Picture, scene: Scene, guess: Guess, by: Steps, kept?: Draw): Promise<Lined> {
  const seconds: Record<string, number> = {}; let last = performance.now();
  const tick = (name: string) => { const t = performance.now(); seconds[name] = (seconds[name] ?? 0) + (t - last) / 1000; last = t; };
  const rest = by.rest ?? breath();
  const depth = by.depth ? await by.depth(photo).catch(() => null) : null, shows = by.shows ? await by.shows(photo).catch(() => null) : null, 
    // the largest network may still be on its way over a slow line: the search doesn't wait for it forever
    fields = by.lens ? await Promise.race([by.lens(photo).catch(() => null), new Promise<null>((f) => setTimeout(() => f(null), 15000))]) : null; tick('network');
  const read = reading(photo, depth, shows, fields), draw = kept ?? new Draw(scene, [guess.x, guess.z]); tick('ready');
  try {
    const f = new Finder(draw, scene, photo, read, guess), placed = (v: View): Placed => ({ position: [v[0], v[1], v[2]], yaw: ((v[3] % 360) + 360) % 360, pitch: v[4], roll: v[5], vfov: f.vfov(v) }); tick('tilt');
    const go = async <T>(g: Generator<number, T>, name: string): Promise<T> => { for (;;) { const s = g.next(); if (s.done) { tick(name); return s.value; } by.onStep?.(name, s.value); await rest(); if (by.stopped?.()) throw new DOMException('stopped', 'AbortError'); } };
    const near = guess.bearing != null && guess.error <= 40;
    const seen = await go(f.closer(await go(f.around(f.spots()), 'around'), 12, f.step), 'around'), { starts, metres, first, second } = by.plan ?? (near ? NEAR : PLAN);
    // The first look compares coarse all-round pictures. The likeliest two hundred are drawn once more, each through its own lens, before a few are followed further.
    const alike = (v: View[]) => f.looks(v, 4).map(whole), order = (a: Found[]) => a.sort((p, q) => q.score - p.score), told = guess.bearing != null, free = (a: Found[]) => order(a.map((o) => ({ view: o.view, score: o.score + f.known(o.view) }))).filter((o) => turned(o.view[3], guess.bearing!) > 25);
    const again = order(await go(f.again([...apart(seen, 200, f.step * 0.9, f.narrow ? 2 : 8), ...(told ? apart(free(seen), 40, f.step * 0.9, 8) : [])], alike), 'again')), space = Math.min(metres, Math.max(5, guess.error / 2)), picks = [...apart(again, starts, space, 10), ...(told ? apart(free(again), ELSEWHERE, space, 20) : [])];
    if (!picks.length) throw new Error('nothing to stand on there');
    by.onStep?.('around', 1, placed(picks[0].view));
    const wide = Math.min(9, Math.max(3, guess.error / 2));
    const best = order(await go(f.climb(picks.map((p) => p.view), first[1], [wide, 3, 1, 0.14], alike, 1, first[0]), 'climb'));
    by.onStep?.('climb', 0.5, placed(best[0].view)); const climbed = best.slice();
    // A map's roofs are often some meters wrong, and then a wrong camera, a step back and through a longer lens, explains them better than the right one does. So every
    // camera that is left gets the roofs that the photo shows from there, before they are compared.
    const both = (reach: number) => (v: View[]) => { const l = f.along(v, reach), a = f.looks(v, 2); return l.map((q, i) => 3 * q + whole(a[i])); }, settler = read.shows ? new Settler(draw, photo, read) : null;
    const eight = (v: View, b = 0) => { const c = Float64Array.from([...v, b]); c[6] *= settler!.k; return c; }, roofed = (v: View, turns = 2) => { const m = new Map<number, Moved>(); settler?.roofs(eight(v), m, turns); draw.bend(m); return m; };
    const rough = async (from: View, reach: number[], name: string): Promise<Lead> => { const moved = roofed(from), [o] = await go(f.climb([from], 9, reach, both(5)), name); return { ...o, moved }; };
    const polish = async (from: View, reach: number[], name: string): Promise<Lead> => {
      roofed(from); const [fine] = await go(f.climb([from], 9, reach, both(2)), name), moved = roofed(fine.view); return { view: fine.view, moved, score: both(2)([fine.view])[0] - f.known(fine.view) };
    };
    const leads: Lead[] = [], sharp: Lead[] = [], some = apart(best, second, 4, 5);
    for (const l of some) { leads.push(await rough(l.view, [4, 1.5, 0.6, 0.06], 'lines')); by.onStep?.('lines', leads.length / some.length / 2, placed(leads.reduce((a, b) => (b.score > a.score ? b : a)).view)); }
    const other: Found[] = order(leads.slice()), lead = apart(other, 4, 3, 4);
    for (const l of lead) { sharp.push(await polish(l.view, [1, 0.3, 0.25, 0.015], 'lines')); by.onStep?.('lines', 0.5 + sharp.length / lead.length / 2, placed(sharp.reduce((a, b) => (b.score > a.score ? b : a)).view)); }
    // Whoever knows the spot well and the direction roughly is mostly right to a few meters: turn, tilt and lens are looked for with the spot held. That is an answer
    // of its own, for where nothing else is sure, and it takes part in the choice.
    let hold: Lead | null = null; const stand = near ? f.given() : []; draw.bend(new Map());
    if (stand.length) {
      f.tied = HOLD; const round = order(await go(f.climb(stand, 9, [HOLD * 0.5, 5, 1.5, 0.12], alike), 'hold')), two: Lead[] = [];
      for (const o of apart(round, 2, 1, 5)) two.push(await polish((await rough(o.view, [HOLD * 0.4, 1.5, 0.6, 0.06], 'hold')).view, [HOLD * 0.15, 0.3, 0.25, 0.015], 'hold'));
      hold = two.reduce((a, b) => (b.score > a.score ? b : a)); f.tied = null;
    }
    // Where all that is seen stands far off, a step forward looks like a longer lens, and the picture fits as well from somewhere else. So the best one is tried from
    // SLIDE meters off on each side: what is better there is taken, and how much worse it gets tells how far off the spot may be.
    const found = sharp.reduce((a, b) => (b.score > a.score ? b : a)); draw.bend(found.moved);
    const round = f.aside(found.view, SLIDE), slid = !round.length ? [] : await go(f.climb(round, 8, [SLIDE * 0.15, 0.8, 0.5, 0.03], (v) => both(2)(v).map((s, i) => s - (Math.hypot(v[i][0] - found.view[0], v[i][2] - found.view[2]) < SLIDE * 0.75 ? 5 : 0))), 'slide');
    const drop = Math.abs(found.score - Math.max(...slid.map((l) => l.score), -9)), loose = Math.round(Math.min(60, SLIDE * Math.sqrt(DROP / Math.max(drop, 0.01))));
    const all: Lead[] = [...sharp, ...slid.map((l) => ({ ...l, moved: found.moved })), ...(hold ? [hold] : [])], judged = all.map((l) => { draw.bend(l.moved); return { look: f.looks([l.view])[0], line: f.along([l.view], 2)[0] }; });
    const views = all.map((s) => s.view), looks = judged.map((q) => q.look), line = judged.map((q) => q.line), shape = looks.map((l) => l[0]), clears = looks.map((l) => l[1]), sum = views.map((_, i) => shape[i] + 3 * line[i] - (line[i] < 0.12 ? 0.5 : 0)), bare = sum.map((_, i) => whole(looks[i]) + 3 * line[i] - f.lens(views[i])), rank = bare.map((q, i) => q + f.lens(views[i]) - f.known(views[i]) + (hold && i === views.length - 1 ? 0.2 : 0)), // (going elsewhere has to be earned)
      top = sum.map((_, i) => i).sort((a, b) => rank[b] - rank[a]), a = top[0];
    draw.bend(all[a].moved); const tells = f.tells(views[a]);
    const rivals = apart(climbed, 10, 20, 15).map((o) => o.view).filter((v) => Math.hypot(v[0] - views[a][0], v[2] - views[a][2]) > 35 || turned(v[3], views[a][3]) > 20).map((v) => { roofed(v, 1); return both(2)([v])[0] - f.lens(v); }); draw.bend(new Map());
    // how far ahead it is by the photo alone, whatever was known beforehand
    const clear = bare[a] - Math.max(-9, ...rivals, ...views.map((v, i) => (Math.hypot(v[0] - views[a][0], v[2] - views[a][2]) > 35 || turned(v[3], views[a][3]) > 20 ? bare[i] : -9)));
    tick('judge');
    // how much of what scored well looks the same way: the direction is often sure when the spot is not
    const votes = [...other.map((o) => [o.score - other[0].score, o.view[3]]), ...rank.slice(0, sharp.length).map((q, i) => [q - rank[a], views[i][3]])].map(([d, yaw]) => [Math.exp(d / 0.15), yaw]), agree = votes.reduce((t, [q, yaw]) => t + (turned(yaw, views[a][3]) < 10 ? q : 0), 0) / votes.reduce((t, [q]) => t + q, 0);
    // on fifty photos of Chicago 18 of 19 with a sum over 2.6 whose rivals all looked the same way were right, and no sum alone could tell. Lines alone never
    // make a 'yes': no right one had a shape under 1.77, and among white blocks one at 1.61 stood 35 m off
    const enough = tells.skyline > 0.015 || tells.inside > 1.5;
    const sure = depth && sum[a] > 2.6 && shape[a] > 1.7 && agree > 0.9 && enough && clears[a] > 0.2 && clear > CLEAR && loose < VAGUE ? 'yes' : sum[a] > 2.2 && agree > 0.75 ? 'maybe' : 'no';
    // The last step: the houses get the roofs that the photo shows, and the lines are laid on its own.
    const settled = async ({ view: from, moved }: Lead, loose: number): Promise<Settled> => {
      const plain: Settled = { pose: placed(from), bend: 0, houses: [], off: null, lies: null }, s = settler; if (!s || by.settle === false) return plain;
      const first = s.roofs(eight(from), new Map(), 1), then = s.roofs(eight(from), new Map(moved), 1); await rest();
      const o = s.settle(from, { spot: 0.8, roof: 1 }, moved), after = new Map(o.moved.map((m) => [m.part, m])); s.roofs(eight(o.view, o.bend), after, 2); const last = s.roofs(eight(o.view, o.bend), new Map(after), 1);
      // it may not run away, and has to be better than what it began with
      const good = o.lies[2] > o.lies[0] && !(last > then + 3) && Math.hypot(o.view[0] - from[0], o.view[2] - from[2]) < Math.max(4, 0.4 * loose), end = good ? last : then;
      const houses = [...(good ? after : moved).values()].filter((m) => Math.abs(m.roof) > 0.3 || Math.hypot(m.x, m.z) > 0.1).map(({ part, x, z, roof }) => ({ part: part % 1e7, x, z, roof })); draw.bend(new Map()); tick('settle');
      return { pose: good ? placed(o.view) : plain.pose, bend: good ? o.bend : 0, houses, off: Number.isNaN(first) || Number.isNaN(end) ? null : [first, end], lies: [o.lies[0], good ? o.lies[2] : o.lies[0]] };
    };
    const best1 = await settled(all[a], loose);
    // the spot held, where the answer is not sure
    const h = views.length - 1, held = hold && (sure === 'no' || (sure === 'maybe' && a !== h)) ? { ...(await settled(all[h], 0)), sum: sum[h], told: clears[h] } : null;
    // everything that may tell a right answer from a wrong one
    const rises = [...all[a].moved.values()].map((m) => { const [foot, roof] = draw.spans(Math.floor(m.part / 1e7), m.part % 1e7); return Math.log((roof - foot + m.roof) / (roof - foot)); }).sort((p, q) => p - q), apartFrom = (i: number) => Math.hypot(views[i][0] - views[a][0], views[i][2] - views[a][2]) > 6 || turned(views[i][3], views[a][3]) > 6;
    const signs = { shape: shape[a], told: clears[a], kinds: looks[a][2], line: line[a], clear, agree, loose, skyline: tells.skyline, inside: tells.inside, lens: f.lens(views[a]), known: f.known(views[a]), next: rank[a] - Math.max(-9, ...rank.filter((_, i) => i !== a && apartFrom(i))), hold: hold ? rank[a] - rank[views.length - 1] : 0, held: a === views.length - 1 ? 1 : 0, off: best1.off?.[0] ?? -1, end: best1.off?.[1] ?? -1, lies: best1.lies?.[0] ?? -1, laid: best1.lies?.[1] ?? -1, rises: rises.length, rise: rises[rises.length >> 1] ?? 0, spread: rises.length > 3 ? rises[Math.floor(rises.length * 0.8)] - rises[Math.floor(rises.length * 0.2)] : 0 };
    seconds.drawings = f.drawn; seconds.millions = draw.drawn / 1e6; seconds.card = draw.busy;
    return { ...best1, held, sure, match: line[a], shape: shape[a], told: clears[a], clear, agree, loose, signs, others: top.slice(1, 4).map((i) => placed(views[i])), net: !!depth, seconds };
  } finally { if (!kept) draw.close(); }
}
