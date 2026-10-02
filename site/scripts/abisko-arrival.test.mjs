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
  DAY_BOUND,
  DAY_HYST,
  DISSOLVE_SPAN,
  GAP_VH,
  GONE_BY,
  STILL_OPAQUE,
  SWAP_LEAD,
  THIN_FROM,
  arrival,
  dayBound,
  dayLatch,
  dissolveAt,
  stillGeometry,
} from '../src/pages/photography/abisko/_arrival.ts';
import { groundAt } from '../src/components/room/ground.ts';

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
/** the title's height, px (_Abisko.astro: the name, its margin, two lines of the sentence) */
const callHeight = (w, h) => clamp(60, 0.064 * w, 104) * 0.95 + clamp(18, 0.03 * h, 30) + 2 * clamp(18, 0.0145 * w, 22) * 1.42;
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

    test(`${w}×${h}: the title is whole and near the middle of the screen as the day comes on`, () => {
      const footY = (1 - (t.dayOn - t.foot)) * h; // the gap's foot on screen at the beat
      const bottom = footY - (CALL_BOTTOM_VH / 100) * h;
      const top = bottom - callHeight(w, h);
      assert.ok(top > 0.25 * h && bottom < 0.75 * h, `title at ${(top / h).toFixed(2)} to ${(bottom / h).toFixed(2)} of the screen`);
      // and it stays whole on screen for a third of a screen of scrolling or more
      assert.ok(top / h >= 0.33);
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
      const callTop = gapH - (CALL_BOTTOM_VH / 100) * h - callHeight(w, h);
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
