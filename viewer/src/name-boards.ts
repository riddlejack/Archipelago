// NAMES OF PUBLIC HOUSES. A church, a school, a library says on a board what it is called: on two posts by the pavement where it stands back behind a lawn,
// on its wall where it stands on the street. The names are the map's (draft/places.ts); the lettering is that of the street's own signs, in the same picture and
// the same draw. No arms, no crosses, no logos.
import type { CalledDoc } from './load';
import type { Furniture } from './furniture';
import { Edge } from './sign-plates';
import { hash } from './roads';
import type { Signs } from './roadside-signs';

/** ground and ink of a board, by what kind of house has it */
const LOOKS: Record<CalledDoc['k'], [number, number][]> = {
  worship: [[0x1c2a44, 0xe9e2cc], [0x4a1f22, 0xeadfc4], [0xe8e4d8, 0x24262a], [0x20342a, 0xe6dcc0]],
  school: [[0x1f3a5c, 0xf0efe8], [0xeeece4, 0x1f3a5c], [0x1f4a35, 0xf0eee4], [0xeae7dc, 0x3a2420]],
  civic: [[0xe9e7df, 0x25282c], [0x2c3a48, 0xeeece2], [0x3a3f42, 0xefede6]],
};
/** a line longer than this many letters is written on two, or three */
const LONG = 19;
const MOST = 48;

/** The words of a name in lines of nearly one length. */
export function lines(name: string): string[] {
  const s = name.replace(/\s*[([].*?[)\]]\s*/g, ' ').replace(/\s+/g, ' ').trim(), w = s.split(' '), n = Math.min(3, w.length, Math.ceil(s.length / LONG));
  if (n < 2) return [s];
  let best = [s], least = 1e9;
  const cut = (from: number, had: string[]): void => {
    if (had.length === n - 1) { const all = [...had, w.slice(from).join(' ')], long = Math.max(...all.map((q) => q.length)); if (long < least) { least = long; best = all; } return; }
    for (let i = from + 1; i <= w.length - (n - 1 - had.length); i++) cut(i, [...had, w.slice(from, i).join(' ')]);
  };
  cut(0, []);
  return best;
}

export function nameBoards(s: Signs, f: Furniture, called: readonly CalledDoc[]): void {
  for (const q of called.slice(0, MOST)) {
    const nx = Math.sin(q.yaw), nz = Math.cos(q.yaw), seed = hash(Math.round(q.x * 7 + q.z * 13), 610), looks = LOOKS[q.k], [ground, ink] = looks[Math.floor(seed * looks.length) % looks.length], say = lines(q.n), longest = Math.max(...say.map((l) => s.atlas.word(l, HAND).long));
    const board = (x: number, y: number, z: number, cap: number): void => {
      const w = longest * cap + cap * 2.2, h = cap * 2.05, top = y + ((say.length - 1) * h) / 2;
      // (one board, a strip to each line; the rim above and below the words is the first and the last strip's own)
      say.forEach((l, i) => s.plates.words(s.atlas.word(l, HAND), { x, y: top - i * h, z, yaw: q.yaw, seed: 0.5 }, w, h + 0.002, cap, ground, ink, Edge.none, 'rect', false));
      f.count.signs++;
    };
    // how far it is from the wall to where cars or people pass, straight out
    let room = 0;
    while (room < 26 && f.open(q.x + nx * (room + 0.5), q.z + nz * (room + 0.5)) && !f.onWalk(q.x + nx * (room + 0.5), q.z + nz * (room + 0.5))) room += 0.5;
    if (room > 5) {
      const cap = 0.13, half = (longest * cap + cap * 2.2) / 2;
      let done = false;
      for (const back of [1.4, 2.4, 3.6]) for (const side of [3.4, -3.4, 5.5, -5.5, 0]) {
        const x = q.x + nx * (room - back) + nz * side, z = q.z + nz * (room - back) - nx * side, ends = [half - 0.12, -(half - 0.12)].map((o) => [x + nz * o, z - nx * o]);
        if (done || ![...ends, [x, z]].every(([a, b]) => f.open(a, b) && !f.onWalk(a, b) && f.clear(a, b, 0.6))) continue;
        const h = cap * 2.05 * say.length, y = f.ground.height(x, z), low = 0.75;
        for (const [a, b] of ends) s.post(a, f.ground.height(a, b), b, q.yaw, low + h + 0.1 + y - f.ground.height(a, b));
        board(x + nx * 0.07, y + low + h / 2, z + nz * 0.07, cap);
        f.take(x, z, half);
        done = true;
      }
      if (done) continue;
    }
    // on the wall, beside where the door most likely is, no higher than one reads it from the pavement
    for (const side of [1.9, -1.9, 3.2, -3.2, 0.9]) {
      const x = q.x + nz * side, z = q.z - nx * side;
      let t = 0.8;
      while (t > -2.2 && !f.built.solid(x + nx * t, z + nz * t)) t -= 0.05;
      if (t <= -2.2 || t > 0.7) continue;
      const a = x + nx * (t + 0.05), b = z + nz * (t + 0.05), cap = Math.min(0.085, 1.9 / longest), y = f.ground.height(x + nx * 1.2, z + nz * 1.2);
      // (all of it on the wall, and none of it over a shop's window)
      const half = (longest * cap + cap * 2.2) / 2;
      if (![half, -half].every((o) => f.built.solid(a + nz * o - nx * 0.25, b - nx * o - nz * 0.25)) || (f.built.boards?.(a - nx * 0.2, b - nz * 0.2) ?? -Infinity) > -Infinity) continue;
      board(a + nx * 0.03, y + 1.95, b + nz * 0.03, cap);
      break;
    }
  }
}
const HAND = { bold: 11, narrow: 0.94 };
