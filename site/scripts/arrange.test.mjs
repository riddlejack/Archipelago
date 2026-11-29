// Tests for an arranged room (src/components/room/arrange.ts, tools/arrange). Run from site/ with `npm test`.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { arrangeLayout, arranged } from '../src/components/room/arrange.ts';
import { roomLayout, scrollOrder } from '../src/components/room/room.ts';

const photo = (id) => ({ kind: 'photo', id });
const LAYOUT = [
  { id: 'a', ground: 'light', label: 'A', items: [photo('p1'), { kind: 'slot', name: 'drawing' }, { kind: 'row', cells: [{ id: 'p2' }, { slot: 'clip', ar: 0.56 }] }] },
  { id: 'b', ground: 'dark', items: [photo('p3')] },
];

describe('an arranged room', () => {
  test('takes the arrangement’s items and keeps the section as coded', () => {
    const items = [{ kind: 'slot', name: 'drawing' }, { ...photo('p3'), w: 0.5, align: 'left' }, { kind: 'row', cells: [{ id: 'p1', scale: 0.7 }, { slot: 'clip', ar: 0.56 }] }];
    const out = arrangeLayout('r', LAYOUT, { sections: { a: items } });
    assert.deepEqual(out[0], { id: 'a', ground: 'light', label: 'A', items });
    assert.equal(out[1], LAYOUT[1]);
    assert.deepEqual(scrollOrder(out), ['p3', 'p1']);
  });

  test('is refused when a drawing or a clip of the section is missing, doubled or new', () => {
    for (const items of [[photo('p1')], [{ kind: 'slot', name: 'drawing' }, { kind: 'slot', name: 'drawing' }], [{ kind: 'slot', name: 'other' }]])
      assert.throws(() => arrangeLayout('r', LAYOUT, { sections: { a: items } }), /out of date/);
    assert.throws(() => arrangeLayout('r', LAYOUT, { sections: { z: [] } }), /does not have/);
  });

  test('is read from ARRANGE_DIR, and a room without one is as coded', () => {
    const dir = mkdtempSync(join(tmpdir(), 'arrange-test-')), was = process.env.ARRANGE_DIR;
    process.env.ARRANGE_DIR = dir;
    try {
      const room = { id: 'r', title: 'R', trips: ['t'], ambient: 'neutral', layout: LAYOUT };
      assert.equal(arranged(room).layout, LAYOUT);
      writeFileSync(join(dir, 'r.json'), JSON.stringify({ room: 'r', sections: { b: [{ ...photo('p3'), w: 0.4 }] } }));
      const r = arranged(room);
      assert.deepEqual(r.layout[1].items, [{ kind: 'photo', id: 'p3', w: 0.4 }]);
      assert.equal(r.coded, LAYOUT);
    } finally {
      if (was === undefined) delete process.env.ARRANGE_DIR;
      else process.env.ARRANGE_DIR = was;
      rmSync(dir, { recursive: true });
    }
  });

  test('may name a photograph moved in from another room, once', () => {
    const room = { id: 'r', trips: ['t'], layout: [{ id: 'a', items: [photo('p1'), photo('guest')] }] };
    const sets = [{ trip: { id: 't' }, photos: [{ id: 'p1' }] }];
    assert.throws(() => roomLayout(room, sets), /guest/);
    assert.equal(roomLayout(room, sets, [{ id: 'guest' }]), room.layout);
    assert.throws(() => roomLayout({ ...room, layout: [{ id: 'a', items: [photo('guest'), photo('guest')] }] }, sets, [{ id: 'guest' }]), /twice/);
  });
});
