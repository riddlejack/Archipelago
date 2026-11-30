// Tests for an arranged room (src/components/room/arrange.ts, tools/arrange). Run from site/ with `npm test`.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { arrangeLayout, arranged, cropped } from '../src/components/room/arrange.ts';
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

  test('may move a clip from one section to another, and is refused without it', () => {
    const drawing = { kind: 'slot', name: 'drawing' }, clip = { kind: 'row', cells: [{ id: 'p2' }, { slot: 'clip', ar: 0.56 }] };
    assert.equal(arrangeLayout('r', LAYOUT, { sections: { a: [photo('p1'), drawing], b: [clip, photo('p3')] } })[1].items[0], clip);
    assert.throws(() => arrangeLayout('r', LAYOUT, { sections: { a: [photo('p1'), drawing] } }), /out of date/);
    assert.throws(() => arrangeLayout('r', LAYOUT, { sections: { b: [clip] } }), /out of date/);
  });

  test('keeps a section drawn inside a passage, which an older arrangement does not name and the viewer does not step through', () => {
    const inside = { id: 'in', drawnIn: 'passage', items: [photo('p4')] }, layout = [LAYOUT[0], inside, LAYOUT[1]];
    const out = arrangeLayout('r', layout, { sections: { b: [{ ...photo('p3'), w: 0.5 }] } });
    assert.equal(out[1], inside);
    assert.deepEqual(scrollOrder(out), ['p1', 'p2', 'p3']);
    const room = (items) => ({ id: 'r', trips: ['t'], layout: [{ ...inside, items }] }), sets = [{ trip: { id: 't' }, photos: [{ id: 'p4' }, { id: 'p5' }] }];
    assert.ok(roomLayout(room([photo('p4')]), sets));
    assert.throws(() => roomLayout(room([{ kind: 'row', cells: [{ id: 'p4' }, { slot: 'clip', ar: 1 }] }]), sets), /photographs and rows of photographs only/);
  });

  test('may put its drawings in any section, or set them aside, but not its first and last sections’ own, and its ending stays last', () => {
    const slot = (name, more = {}) => ({ kind: 'slot', name, ...more });
    const layout = [
      { id: 'open', ground: 'light', items: [slot('head')] },
      { id: 'a', ground: 'light', items: [photo('p1'), slot('toy')] },
      { id: 'b', ground: 'light', items: [photo('p2'), slot('foot', { end: true })] },
      { id: 'close', ground: 'light', items: [slot('tail')] },
    ];
    const out = arrangeLayout('r', layout, { sections: { a: [photo('p1')], b: [slot('toy'), photo('p2'), slot('foot')] } });
    assert.deepEqual(out[2].items.map((i) => i.name ?? i.id), ['toy', 'p2', 'foot']);
    assert.ok(arrangeLayout('r', layout, { sections: { a: [photo('p1')] }, aside: [slot('toy')] }));
    assert.throws(() => arrangeLayout('r', layout, { sections: { a: [photo('p1')] } }), /out of date/);
    assert.throws(() => arrangeLayout('r', layout, { sections: { open: [], a: [slot('head'), photo('p1'), slot('toy')] } }), /open is out of date/);
    assert.throws(() => arrangeLayout('r', layout, { sections: { open: [] }, aside: [slot('head')] }), /open is out of date/);
    assert.throws(() => arrangeLayout('r', layout, { sections: { b: [slot('foot'), photo('p2')] } }), /foot is its ending/);
    assert.deepEqual(arrangeLayout('r', layout, { sections: { a: [photo('p1'), slot('toy'), slot('foot')], b: [photo('p2')] }, order: ['open', 'b', 'a', 'close'] }).map((s) => s.id), ['open', 'b', 'a', 'close']);
    assert.throws(() => arrangeLayout('r', layout, { sections: {}, order: ['open', 'b', 'a', 'close'] }), /foot is its ending/);
    assert.throws(() => arrangeLayout('r', layout, { sections: {}, order: ['a', 'open', 'b', 'close'] }), /first and last/);
    assert.throws(() => arrangeLayout('r', layout, { sections: {}, order: ['open', 'a', 'close'] }), /its sections/);
  });

  test('keeps a scene that is its part’s own at that part’s head or foot', () => {
    const layout = [
      { id: 'open', items: [] },
      { id: 'a', items: [{ kind: 'slot', name: 'mist', stays: 'first' }, photo('p1')] },
      { id: 'b', items: [photo('p2')] },
      { id: 'close', items: [] },
    ];
    assert.ok(arrangeLayout('r', layout, { sections: { a: [{ kind: 'slot', name: 'mist' }, photo('p2')], b: [photo('p1')] }, order: ['open', 'b', 'a', 'close'] }));
    assert.throws(() => arrangeLayout('r', layout, { sections: { a: [photo('p1'), { kind: 'slot', name: 'mist' }] } }), /mist is a's own scene/);
    assert.throws(() => arrangeLayout('r', layout, { sections: { a: [photo('p1')], b: [{ kind: 'slot', name: 'mist' }, photo('p2')] } }), /mist is a's own scene/);
    assert.throws(() => arrangeLayout('r', layout, { sections: { a: [photo('p1')] }, aside: [{ kind: 'slot', name: 'mist' }] }), /mist is a's own scene/);
  });

  test('keeps a passage after the ground it starts from, and a section inside it before it', () => {
    const layout = [
      { id: 'open', ground: 'dark', items: [] },
      { id: 'a', ground: 'light', gap: { slot: 'dawn' }, items: [photo('p1')] },
      { id: 'b', ground: 'light', items: [photo('p2')] },
      { id: 'in', drawnIn: 'dusk', items: [photo('p3')] },
      { id: 'c', ground: 'dark', gap: { slot: 'dusk' }, items: [photo('p4')] },
      { id: 'd', ground: 'light', items: [photo('p6')] },
      { id: 'close', ground: 'dark', items: [] },
    ];
    const order = (...ids) => arrangeLayout('r', layout, { sections: {}, order: ['open', ...ids, 'close'] });
    assert.ok(order('a', 'b', 'd', 'in', 'c'));
    assert.throws(() => order('b', 'a', 'in', 'c', 'd'), /dawn starts from a dark/);
    assert.throws(() => order('a', 'in', 'b', 'c', 'd'), /drawn in the passage dusk/);
    assert.throws(() => order('in', 'c', 'a', 'b', 'd'), /dusk starts from a light/);
    layout[2].follows = 'a';
    assert.ok(order('a', 'b', 'd', 'in', 'c'));
    assert.throws(() => order('a', 'd', 'b', 'in', 'c'), /drawn out of a/);
  });

  test('shows a photograph’s crop, once it has been cut, with all else of it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'arrange-test-')), was = process.env.ARRANGE_DIR, cwd = process.cwd();
    process.env.ARRANGE_DIR = dir;
    process.chdir(dir);
    try {
      const p = { id: 'p1', title: 'T', width: 6000, height: 4000, renditions: { lqip_hex: '#123456', sizes: [{ w: 480, avif: 'a', webp: 'b' }] } };
      assert.equal(cropped(p), p);
      writeFileSync(join(dir, 'crops.json'), JSON.stringify({ p1: { cx: 0.5, cy: 0.5, w: 0.5, ar: 1, key: 'k' } }));
      assert.throws(() => cropped(p), /has not been cut/);
      mkdirSync(join(dir, 'public/photos/p1/crop-k'), { recursive: true });
      writeFileSync(join(dir, 'public/photos/p1/crop-k/crop.json'), JSON.stringify({ width: 3000, height: 3000, widths: [480, 3000] }));
      const c = cropped(p);
      assert.deepEqual([c.id, c.title, c.width, c.height, c.renditions.sizes[1].webp], ['p1', 'T', 3000, 3000, '/photos/p1/crop-k/3000.webp']);
      assert.equal(cropped({ ...p, id: 'p2' }).width, 6000);
    } finally {
      process.chdir(cwd);
      if (was === undefined) delete process.env.ARRANGE_DIR;
      else process.env.ARRANGE_DIR = was;
      rmSync(dir, { recursive: true });
    }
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
