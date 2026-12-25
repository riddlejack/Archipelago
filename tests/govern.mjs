// What the viewer does about frames that take too long (viewer/src/govern.ts), on imitated computers.
//   node --experimental-strip-types tests/govern.mjs [show]
import assert from 'node:assert/strict';
import { Governor } from '../viewer/src/govern.ts';

const PX = 1440 * 810; // CSS pixels of the window
/** `flow`: a late frame is shown at the next beat and the one after it is begun meanwhile, as browsers do: one of 19 ms misses a beat in seven, not every second one.
 *  A screen of so many hertz; the page's own milliseconds; the card's, as fixed + per million pixels; from `at` seconds on, others. */
function live(name, { hz = 60, page, fixed, each, seconds = 90, hitch = 0.02, change = [], start = 2, lo = 0.4, hi = 2, noise = 0.06, serial = false, flow = false, /** how often a beat is missed, whatever is drawn */ miss = 0, seed = 7 }) {
  let r = seed;
  const rand = () => (r = (r * 16807) % 2147483647) / 2147483647, g = new Governor(start, lo, hi), slot = 1000 / hz, log = [];
  let t = 0, owed = 0, steps = 0, soft = 0, frames = 0, late = 0, least = 9;
  while (t < seconds) {
    const now = change.filter((c) => t >= c.at).reduce((a, c) => ({ ...a, ...c }), { page, fixed, each }), mp = (PX * g.ratio ** 2) / 1e6;
    const card = now.fixed + now.each * mp;
    let ms = (serial ? now.page + card : Math.max(now.page, card)) * (1 - noise + rand() * noise * 2) + (rand() < hitch ? 60 : 0) + (miss && rand() < miss ? slot : 0);
    if (flow) { owed += ms; ms = Math.max(1, Math.ceil(owed / slot - 0.02)) * slot; owed = Math.max(owed - ms, -slot * 0.3); } else ms = Math.ceil(ms / slot - 0.02) * slot;
    t += ms / 1000;
    if (t > seconds - 20) { frames++; soft += g.ratio; if (ms > 20) late++; }
    if (t > 15) least = Math.min(least, g.ratio);
    if (g.frame(ms / 1000)) { steps++; log.push(`${t.toFixed(1)}s ${g.ratio.toFixed(2)}`); }
  }
  const end = { ratio: soft / frames, fps: frames / 20, steps, late: late / frames, least };
  if (process.argv.includes('show')) console.log(`${name}: ${end.fps.toFixed(1)} frames a second at ${end.ratio.toFixed(2)}, ${(end.late * 100).toFixed(1)}% late, ${steps} steps, never under ${end.least.toFixed(2)}\n   ${log.join(', ')}`);
  return end;
}
let good = 0;
const is = (what, yes, of) => { if (process.argv.includes('show') && !yes) console.log('   NOT', what); else { assert.ok(yes, `${what}: ${JSON.stringify(of)}`); good++; } };

let e = live('strong', { page: 5, fixed: 3, each: 2 });
is('a strong card keeps every pixel', e.ratio > 1.99 && !e.steps, e);
e = live('weak card', { page: 6, fixed: 4, each: 12 });
is('a card with too much to paint gets less', e.ratio < 1.05 && e.ratio > 0.7 && e.fps > 50, e);
e = live('slow page', { page: 40, fixed: 5, each: 3 });
is('where the page is slow the picture stays whole', e.ratio > 1.95, e);
e = live("GitHub's Mac", { page: 24, fixed: 8, each: 7.2, seconds: 150 });
is('and where both have a say, it is as fine as costs nothing', e.ratio > 1.2, e);
e = live('60 Hz, 24 ms of card', { page: 6, fixed: 3, each: 4.6 });
is('one late frame in two is worth fewer pixels', e.fps > 52 && e.ratio > 1.1, e);
e = live('a phone that saves its battery', { hz: 30, page: 6, fixed: 3, each: 2 });
is('a screen of 30 hertz is no slow card', e.ratio > 1.95, e);
e = live('a slow opening', { page: 60, fixed: 5, each: 2, change: [{ at: 12, page: 6 }] });
is('what was slow only while opening is whole again', e.ratio > 1.99 && e.fps > 54, e);
e = live('a heavy corner', { page: 6, fixed: 4, each: 2, change: [{ at: 20, each: 14 }, { at: 45, each: 2 }], seconds: 180 });
is('and so is what was slow at one corner', e.ratio > 1.9 && e.fps > 57, e);
e = live('a slow page, then a slow card', { page: 30, fixed: 5, each: 2, change: [{ at: 20, page: 6, fixed: 5, each: 14 }] });
is('a card that is asked for more later is still helped', e.ratio < 1.1 && e.fps > 45, e);
e = live('120 Hz', { hz: 120, page: 5, fixed: 3, each: 2.4 });
is('a fast screen asks for no less', e.ratio > 1.99, e);
// GitHub's Mac in Soho: three cores for the page, the card and all else, frames of any length, and the shaders still being made in the first half minute
const soho = [3, 7, 11, 19, 23, 31, 41, 59].map((seed) => live(`Soho, ${seed}`, { page: 30, fixed: 10, each: 9, serial: true, noise: 0.35, hitch: 0.08, change: [{ at: 0, page: 70 }, { at: 25, page: 30 }], seconds: 120, seed }));
const fine = soho.filter((e) => e.ratio < 1.3).length;
is('a noisy machine that gains by fewer pixels finds that out in the end', fine >= 7, soho);
e = live('four frames a second', { page: 20, fixed: 60, each: 60, seconds: 60 });
is('frames of a third of a second are late too', e.ratio < 0.6, e);
// Jack's MacBook, 2026-12-24: its own 4 ms and so many a million pixels, on a screen of 60 hertz
for (const [place, page, fixed, each] of [['Times Square', 9, 8, 3.2], ['the Sample Gates', 9, 5, 3.6], ['Tower Bridge', 9, 3, 3.9], ['Dumbo', 9, 6, 4]]) {
  e = live(place, { page, fixed, each, flow: true, hitch: 0.003, seconds: 120 });
  is(`${place}: hardly a beat in twenty is missed`, e.fps > 56.5 && e.ratio > 1, e);
}
// and as it was measured there the same day, in a window of 2056 by 1147 on its screen of 120 hertz (its frames differ so much that
// at 60 a second one in fifteen came a beat late: sixty is not enough, they have to be even): busy for the first ten seconds, and once at a stand for one
for (const [place, page, fixed, each, least, seconds] of [['Times Square at 120 Hz', 9, 9.4, 8.4, 0.75, 60], ['Nairobi at 120 Hz', 8, 8, 6, 0.95, 60]]) {
  const all = [7, 11, 19, 23, 31, 41].map((seed) => live(`${place}, ${seed}`, { hz: 120, start: 1, page, fixed, each, flow: true, hitch: 0.003, noise: 0.15, seed, seconds, change: [{ at: 0, fixed: fixed + 4 }, { at: 5.5, page: 100 }, { at: 6.4, page }, { at: 10, fixed }] }));
  is(`${place}: sixty even frames, and no softer than they need`, all.every((e) => e.fps > 57 && e.late < 0.045 && e.ratio > least), all);
}
e = live('beats missed for another reason', { page: 6, fixed: 4, each: 2, flow: true, start: 1.5, hi: 1.5, hitch: 0, miss: 0.05, seconds: 400 });
is('late beats that no pixels cure cost little on the way and none in the end', e.ratio > 1.25 && e.least > 0.9, e);
console.log(`govern: ${good} of 19`);
