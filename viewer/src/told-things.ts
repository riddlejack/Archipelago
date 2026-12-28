// What a photo shows to stand in a street, put there from the facts of the place (draft/facts-lay.ts): it takes the place of whatever the engine would have made up where the photo looks.
import * as THREE from 'three/webgpu';
import * as P from './props';
import * as S from './roadside-shapes';
import { saw, type Laid, type Put } from './draft/facts-lay';
import type { Furniture } from './furniture';
import { pole } from './roadside-poles';
import { part } from './told-parts';
import { laidIn } from './told-walls';

const hex = (s: string | undefined, or: number): number => (s ? parseInt(s.replace('#', ''), 16) : or);
/** Compass degrees, the way a thing looks, as the engine turns things. */
const turned = (deg = 0): number => Math.PI - (deg * Math.PI) / 180;
const THINGS = (cc: string, rc: string): Record<string, () => P.Prop> => ({
  hydrant: () => P.hydrant(cc, rc), bench: () => P.bench(cc), bin: () => P.bin(cc), bollard: () => P.bollard(cc), post: () => P.letters(cc), racks: P.racks, shelter: P.shelter, stop: () => P.stopPole(cc),
  mailbox: () => S.mailbox(0x17181a, 0x7d6b55), cart: () => S.cart(0x23282a, 0x23282a), cart_green: () => S.cart(0x1d3a2b, 0x1d3a2b), cart_blue: () => S.cart(0x1f4b8c, 0x1f4b8c), cart_yellow: () => S.cart(0x23282a, 0xd0a51c), sacks: () => S.sacks(0x1b1c1e), cone: S.cone,
  cabinet: () => S.cabinet(0x8a8f88, 0.7, 1.2, 0.4), cabinet_green: () => S.cabinet(0x3c5a45, 0.9, 1.2, 0.4), cabinet_large: () => S.cabinet(0x8a8f88, 1.4, 1.5, 0.6), basket: S.basket, bicycle: P.bicycle,
});
const PLATES: Record<string, number> = { rect: 4, diamond: 4, octagon: 8, triangle: 3, round: 28 };

/** What a sign says, as the country's own signs (sign-faces.ts) have it. */
const WARN: Record<string, string> = { bend_left: 'bend L', bend_right: 'bend R', turn_left: 'turn L', turn_right: 'turn R', people: 'walk', crossroads: 'cross', junction: 'tee', side_road: 'side' };
const FACE: Record<string, string> = { yield: 'yield', no_entry: 'noentry', no_parking: 'nopark:A', no_stopping: 'nopark:B', parking: 'park' };
function faceName(told: string): string {
  const [k, more = ''] = told.split(':'), hand = more === 'left' ? 'L' : more === 'right' ? 'R' : 'U';
  return k === 'speed' ? told : k === 'one_way' ? `oneway:${hand}` : k === 'keep' || k === 'chevron' ? `${k}:${hand}` : k === 'warning' ? `warn:${WARN[more] ?? (more || 'mark')}` : FACE[k] ?? k;
}
/** black on what is pale, white on what is dark */
const inkOn = (c: number): number => (((c >> 16) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) > 120 ? 0x17191b : 0xe9e9e4);

export function stand(f: Furniture, t: Pick<Laid, 'sight' | 'told' | 'put'>): void {
  const { put, sight } = t, y = (x: number, z: number): number => f.ground.height(x, z), cc = (f.doc.place.cc ?? '').toUpperCase(), rc = (f.doc.place.rc ?? '').toUpperCase(), seen = (x: number, z: number): boolean => saw(sight, x, z);
  // (their wires and their lights go with them)
  if (t.told.includes('wires') || t.told.includes('poles')) f.lines.splice(0, Infinity, ...f.lines.filter((w) => !seen(w.a[0], w.a[2]) && !seen(w.b[0], w.b[2]) && !seen((w.a[0] + w.b[0]) / 2, (w.a[2] + w.b[2]) / 2)));
  if (t.told.includes('lamps')) { f.lights.splice(0, Infinity, ...f.lights.filter((q) => !seen(q.x, q.z))); f.glows.splice(0, Infinity, ...f.glows.filter((q) => !seen(q.x, q.z))); }
  for (const [i, q] of put.lamps.entries()) f.lamp(q.kind as P.LampKind, { x: q.x, z: q.z, yaw: turned(q.yaw) }, i, 0, { sort: q.kind, colour: q.color });
  for (const q of put.poles) {
    const a = turned(q.yaw), g = y(q.x, q.z), { h = 9, r = 0.14 } = q;
    if (q.can) f.stock(`pole ${q.can}`, () => pole(f.side, 1)).add(q.x, g, q.z, a);
    else f.stock(`pole told ${h} ${r} ${q.color}`, () => P.both((k, near) => k.paint(hex(q.color, 0x7a7770), 0.9).bar([[0, 0, 0], [0, h, 0]], r, r * 0.66, near ? 12 : 5), 60, 400, h / 2, h / 2 + 0.5)).add(q.x, g, q.z, a);
  }
  for (const { a, b, sag, r } of put.wires) f.lines.push({ a: [a[0], y(a[0], a[2]) + a[1], a[2]], b: [b[0], y(b[0], b[2]) + b[1], b[2]], sag, r: r ?? 0.009 });
  const make = THINGS(cc, rc);
  for (const q of put.things) if (make[q.kind]) f.stock(q.kind, make[q.kind]).add(q.x, y(q.x, q.z), q.z, turned(q.yaw));
  for (const [i, q] of put.signs.entries()) {
    const a = turned(q.yaw), g = y(q.x, q.z), n = PLATES[q.shape] ?? 4;
    if (q.h > 0.3) f.stock(`post told ${q.h}`, () => S.post(q.h + q.tall / 2, 0x83888c)).add(q.x, g, q.z, a);
    const front = { x: q.x + Math.sin(a) * 0.05, y: g + q.h, z: q.z + Math.cos(a) * 0.05, yaw: a, seed: 0.4 };
    if (q.face) { const b = f.signs.atlas.board(faceName(q.face)); f.signs.plates.face(b, front, q.w / b.w); continue; }
    if (q.text) { const c = hex(q.color, 0xe8e8e4), t = f.signs.atlas.word(q.text); f.signs.plates.words(t, front, q.w, q.tall, Math.min(q.tall * 0.62, (q.w * 0.9) / t.long), c, q.ink ? hex(q.ink, 0) : inkOn(c)); continue; }
    f.stock(`plate told ${i}`, () => P.both((k) => { k.paint(hex(q.color, 0xe8e8e4), 0.5).made('coach'); if (q.shape === 'rect') k.box(q.w, q.tall, 0.02, 0, q.h, 0.075); else k.shape(new THREE.CylinderGeometry(q.w / 2, q.w / 2, 0.02, n).rotateY(n === 8 ? Math.PI / 8 : 0).rotateX(Math.PI / 2).translate(0, q.h, 0.075)); }, 60, 260, q.h, q.w)).add(q.x, g, q.z, a);
  }
  const plain = put.solids.filter((q) => !q.kind && laidIn(q) === null);
  if (plain.length) f.stock('solids told', () => P.both((k) => { for (const q of plain) solid(k, q, y); }, 1e4, 2e4, 3, 150)).add(0, 0, 0, 0);
  for (const [i, q] of put.solids.entries()) {
    if (!q.kind) continue;
    const a = turned(q.yaw), g = y(q.x, q.z);
    f.stock(`part told ${i}`, () => P.both((k, near) => part(k, q, near), 45, 400, q.h / 2, Math.hypot(q.w, q.d, q.h) / 2)).add(q.x, g + q.up, q.z, a);
    if (q.kind === 'board' && q.text) {
      const t = f.signs.atlas.word(q.text), out = q.d / 2 + 0.035, c = hex(q.color, 0xe8e8e4), h = q.h * 0.86, w = q.w * 0.96;
      f.signs.plates.words(t, { x: q.x + Math.sin(a) * out, y: g + q.up + q.h / 2, z: q.z + Math.cos(a) * out, yaw: a, seed: 0.5 }, w, h, Math.min(h * 0.62, (w * 0.92) / t.long), c, q.ink ? hex(q.ink, 0) : inkOn(c), 0, 'rect', false);
    }
  }
}

/** One plain body. What stands on the ground goes down to the lowest of it under its corners: a heap on a slope stood in the air on one side. (Worn like the painted iron of a street, a
 *  white canopy was blotched from end to end) */
function solid(k: P.Kit, q: Put['solids'][number], ground: (x: number, z: number) => number): void {
  const a = turned(q.yaw), g = ground(q.x, q.z), c = Math.cos(a), s = Math.sin(a), low = q.up ? g : Math.min(g, ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => { const u = (i * q.w) / 2, v = (j * q.d) / 2; return ground(q.x + u * c + v * s, q.z - u * s + v * c); })) - 0.15, h = g + q.up + q.h - (low + q.up);
  k.paint(hex(q.color, 0x999999), 0.85).made('coach').shape(new THREE.BoxGeometry(q.w, h, q.d).translate(0, h / 2, 0).rotateY(a).translate(q.x, low + q.up, q.z));
}
