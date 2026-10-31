// The Abisko day's arrival (src/pages/photography/abisko/_arrival.ts), asserted as numbers across window
// sizes, from 1280×720 to 2560×1440 including Jack's (about 2000×1220), and the still layout on phones.
// Run from site/ with `npm test` or `node --test scripts/abisko-arrival.test.mjs` (Node 22.18+ strips the types).
//
// The order that must hold everywhere (Jack, October 2, 2026): the cloud covers the screen; the ground turns
// unseen under it; the cloud thins and goes, completely; then the day switches on in one beat (snow, frost,
// live ice and its title together); then the day's label and the first row come up.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  CALL_BOTTOM_VH,
  CALL_REST_PX,
  CALL_RUN,
  CALL_TOP_PX,
  PASSAGE_FROM,
  PASSAGE_TO,
  callScrolledAway,
  callStuck,
  DAY_BOUND,
  DAY_HYST,
  DISSOLVE_SPAN,
  GAP_VH,
  GONE_BY,
  ICE_DUSK_FROM,
  ICE_DUSK_GONE,
  STILL_OPAQUE,
  SWAP_LEAD,
  THIN_FROM,
  arrival,
  dayBound,
  dayLatch,
  dissolveAt,
  iceDusk,
  stillGeometry,
} from '../src/pages/photography/abisko/_arrival.ts';
import { groundAt, INK_FLIP_L } from '../src/components/room/ground.ts';

// the near cloud layer's rise (MOVING[3] in _day.ts)
const R = 1.5;
const C = 0.56;
const SIZES = [
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1728, 1117],
  [1920, 1080],
  [2000, 1220],
  [2560, 1440],
];
const clamp = (lo, x, hi) => Math.min(hi, Math.max(lo, x));
/** the title's height, px (_Abisko.astro: the name, its margin, two lines of the sentence; three on a phone) */
const callHeight = (w) => (w < 960 ? 40 + 10 + 3 * 16 * 1.45 : 52 + 10 + 2 * 17 * 1.45);
/** px from the gap's foot to the day label's words, and to the first row (measured: 36 + 8, and 134) */
const LABEL_TEXT = 44;
const FIRST_ROW = 134;
const NIGHT = { l: 0.17, c: 0.04, h: 160 };
const DAY = { l: 0.96, c: 0.012, h: 240 };

describe('the Abisko day arrives in order', () => {
  const gap = GAP_VH / 100;
  const t = arrival(gap, R, C);

  test('cover, swap, thinning, gone, day on: in that order', () => {
    assert.ok(t.cover < t.swapStart && t.swapStart < t.swapEnd, 'the ground turns after the cover');
    assert.ok(t.swapEnd < t.thinFrom, `the ground is day (${t.swapEnd.toFixed(3)}) before the first pixel of cloud thins (${t.thinFrom.toFixed(3)})`);
    assert.ok(t.dissolveStart + 0.76 * DISSOLVE_SPAN <= t.dayOn, 'the day comes on after the last pixel of cloud has gone (measured: none at 0.76 of the span)');
    assert.ok(GONE_BY > THIN_FROM);
    assert.equal(dissolveAt(t.dissolveStart, t.dissolveStart), 0);
    assert.equal(dissolveAt(t.dissolveEnd, t.dissolveStart), 1);
  });

  for (const [w, h] of SIZES) {
    test(`${w}×${h}: the ground has turned before the cloud thins (the room's own ground maths)`, () => {
      const gapTop = 9000;
      const gapH = gap * h;
      const swap = ((t.cover + SWAP_LEAD - 0.5) * h) / gapH; // as _day.ts writes data-swap
      const at = (a) => groundAt(gapTop - h + a * h, h, [{ top: gapTop, height: gapH, from: 'dark', to: 'light', swap }], 'dark', NIGHT, DAY, DAY);
      assert.equal(at(t.cover).t, 0, 'night until the cloud covers the screen');
      assert.equal(at(t.thinFrom).t, 1, 'day by the first thinning');
      assert.equal(at(t.dayOn).t, 1);
    });

    test(`${w}×${h}: the day switches on before the day's label and the first row come up`, () => {
      const labelIn = t.foot + LABEL_TEXT / h;
      const rowIn = t.foot + FIRST_ROW / h;
      assert.ok(t.dayOn < labelIn, `day on ${t.dayOn.toFixed(3)} before the label's words ${labelIn.toFixed(3)}`);
      assert.ok(rowIn - t.dayOn >= 0.05, `the title stands alone for ${(rowIn - t.dayOn).toFixed(3)} of a screen before the first row`);
      assert.ok(rowIn - t.dayOn <= 1, 'and for no more than a screen');
    });

    test(`${w}×${h}: the title is pinned at the top of the column as the day comes on, and long enough after`, () => {
      const [from, to] = callStuck(gap, h, CALL_TOP_PX, callHeight(w));
      assert.ok(from < t.swapStart, 'pinned before anything of the day shows');
      // an unbroken scroll dismisses it CALL_RUN of a screen past the line: it is still pinned there, clear
      // of the gap's foot, and the day's label and first row are far below it
      assert.ok(t.dayOn + CALL_RUN + 0.1 < to, `pinned until ${to.toFixed(2)}`);
      const footY = (1 - (t.dayOn + CALL_RUN - t.foot)) * h;
      assert.ok(footY > CALL_TOP_PX + callHeight(w) + 0.3 * h, 'the first rows are well below the title when it goes');
    });
  }

  test('the latch: on at the line, off a little above it, never flickering between', () => {
    assert.equal(dayLatch(t.dayOn - 0.001, false, t.dayOn), false);
    assert.equal(dayLatch(t.dayOn, false, t.dayOn), true);
    assert.equal(dayLatch(t.dayOn - DAY_HYST + 0.001, true, t.dayOn), true);
    assert.equal(dayLatch(t.dayOn - DAY_HYST - 0.001, true, t.dayOn), false);
  });

  test('scrolling back up, nothing of the day is left where the cloud shows again', () => {
    assert.equal(dayBound(t.dayOn, t.dayOn), 1);
    assert.equal(dayBound(t.dayOn - DAY_HYST, t.dayOn), 1, 'full wherever the latch can be on');
    const gone = t.dayOn - DAY_HYST - DAY_BOUND;
    assert.equal(dayBound(gone, t.dayOn), 0);
    // measured: at 0.62 of the span the bank's mean alpha is under 6%
    assert.ok((gone - t.dissolveStart) / DISSOLVE_SPAN >= 0.6);
  });
});

describe('what dismisses the title, and when the bank may change', () => {
  test('a little scroll once it has come to rest; a third of a screen on if the scroll never rested', () => {
    for (const h of [720, 900, 1220, 1440]) {
      assert.equal(callScrolledAway(CALL_REST_PX, true, h), false);
      assert.equal(callScrolledAway(CALL_REST_PX + 1, true, h), true, 'down');
      assert.equal(callScrolledAway(-CALL_REST_PX - 1, true, h), true, 'or up');
      // one notch of a wheel is 40 px or more
      assert.equal(callScrolledAway(40, true, h), true);
      // the scroll that brought it in: not until it has run on a third of a screen
      assert.equal(callScrolledAway(0.29 * h, false, h), false);
      assert.equal(callScrolledAway(CALL_RUN * h + 1, false, h), true);
      assert.equal(callScrolledAway(-0.5 * h, false, h), false, 'going back up is the day leaving, not a dismissal');
    }
  });

  test('the governor\'s last tier changes the bank only with the passage off screen', () => {
    const gap = GAP_VH / 100;
    const t = arrival(gap, R, C);
    assert.ok(PASSAGE_FROM <= 0, 'before the moving bank rises');
    assert.ok(PASSAGE_TO > t.dissolveEnd, 'after the moving bank has gone');
    for (const [w, h] of [[1280, 720], [1440, 900], [2000, 1220], [2560, 1440]]) {
      // and after the still bank's foot has left the top of the screen
      const g = stillGeometry(gap * h, h, gap * h - (CALL_BOTTOM_VH / 100) * h - callHeight(w));
      assert.ok(PASSAGE_TO >= 1 + g.foot / h, `${w}×${h}: still foot leaves at ${(1 + g.foot / h).toFixed(2)}`);
    }
  });
});

describe('the still bank (reduced motion, phones)', () => {
  const STILL = [
    [390, 844],
    [360, 640],
    [430, 932],
    [1280, 720],
    [1440, 900],
    [2000, 1220],
  ];
  for (const [w, h] of STILL) {
    test(`${w}×${h}: bank, clean white, title, live ice; the ground turns unseen`, () => {
      const gapH = (GAP_VH / 100) * h;
      const callTop = gapH - (CALL_BOTTOM_VH / 100) * h - callHeight(w);
      const g = stillGeometry(gapH, h, callTop);
      assert.ok(g.solidTo >= STILL_OPAQUE * h + 0.05 * h, 'the bank has a solid part');
      assert.ok(g.panelTop < g.solidTo, 'the panel begins under the bank\'s solid part');
      assert.ok(g.foot <= callTop, 'the title stands on clean white, below the bank\'s foot');
      assert.ok(g.iceTop < callTop, 'the ice is live under the title');
      // while the ground turns, the screen is the bank's solid part and the panel, top to bottom
      for (const a of [g.cover + SWAP_LEAD, g.swapEnd]) {
        assert.ok((a - 1) * h >= STILL_OPAQUE * h, 'the top of the screen is under solid cloud or the panel');
        assert.ok(a * h <= g.panelSolidEnd, 'the bottom of the screen is on the panel');
      }
      // the canvas of the still bank stays under a phone's 4096 px at twice the resolution
      if (w < 768) assert.ok(g.foot * 2 <= 4096);
    });
  }
});

// The day's far end (Jack, October 3, 2026): the ice goes on through the whole white day, and what bounds it
// at the bottom is the ground: whole while the ground is day, gone before the ground reads as twilight.
describe('the ice at the day\'s far end is bounded by the ground, at every window size', () => {
  const BLUE = { l: 0.36, c: 0.06, h: 268 };
  for (const [w, h] of SIZES) {
    test(`${w}×${h}: whole on the white below the last row, gone before the inks turn`, () => {
      const gapTop = 17000;
      const gapH = 1.5 * h; // the dusk gap is 150vh (_room.ts)
      const at = (y) => groundAt(y, h, [{ top: gapTop, height: gapH, from: 'light', to: 'dark' }], 'light', NIGHT, DAY, BLUE);
      // the last row in the upper half of the screen, the open white under it: the ground is day, the ice whole
      assert.equal(iceDusk(at(gapTop - h * 0.5).t), 1);
      assert.equal(iceDusk(at(gapTop - h * 0.5 + 0.04 * gapH).t), 1, 'and still whole a little into the gap');
      // scrolling on, it only ever fades, and it has gone while the ground is still pale (the day inks)
      let last = 1;
      let goneAt = null;
      for (let y = gapTop - h * 0.5; y < gapTop + gapH; y += 4) {
        const g = at(y);
        const k = iceDusk(g.t);
        assert.ok(k <= last + 1e-9, 'never back');
        last = k;
        if (k === 0 && goneAt === null) goneAt = g;
        if (g.bg.l <= INK_FLIP_L) assert.equal(k, 0, 'no ice once the room\'s inks have turned to night');
      }
      assert.ok(goneAt && goneAt.bg.l > INK_FLIP_L + 0.04, `gone at a ground of lightness ${goneAt?.bg.l.toFixed(2)}`);
      // and every bit of the range's foot (the gap's foot) is off screen until long after
      const footOnScreen = gapTop + gapH - h;
      assert.equal(iceDusk(at(footOnScreen).t), 0);
    });
  }
  test('the numbers', () => {
    assert.ok(ICE_DUSK_FROM < 1 && ICE_DUSK_GONE < ICE_DUSK_FROM);
    assert.equal(iceDusk(1), 1);
    assert.equal(iceDusk(ICE_DUSK_GONE), 0);
  });
});
