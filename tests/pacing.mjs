// Whether the camera keeps the screen's pace and the world is as sharp as there is time for (viewer/src/pacing.ts), on imitated computers.
//   node --experimental-strip-types tests/pacing.mjs [show]
import assert from 'node:assert/strict';
import { Skyline } from '../viewer/src/skyline.ts';
import { Pacer, Tardy, Whole, due, margin, strain } from '../viewer/src/pacing.ts';

const PX = 1440 * 810, show = process.argv.includes('show');
/** A screen of so many hertz. A world takes the page `page` ms and the card `fixed` + `each` a million pixels, in as many pieces as asked for, uneven by `noise`; a frame by itself `own`
 *  ms of the page and `last` of the card, whose answer is late by `over` ms. `others`: what another program takes of the card, 0 to 1, in turns of `turn` ms. From `at` seconds on, others. */
function live(name, { hz = 60, page = 6, fixed, each, own = 1.5, last = 1.5, seconds = 60, hitch = 0.01, others = 0, turn = 8, change = [], start = 1, goes = null, lo = 0.4, hi = 2, noise = 0.15, seed = 7, look = 'balanced', most = Infinity, over = 0, sleepy = 0 }) {
  let r = seed;
  const rand = () => (r = (r * 16807) % 2147483647) / 2147483647, g = new Pacer(start, lo, hi), slot = 1000 / hz, log = [];
  g.look = look; g.among(most);
  let t = 0, owed = 0, busy = 1, frames = 0, late = 0, soft = 0, worlds = 0, steps = 0, left = 0, calm = null;
  while (t < seconds) {
    const n = change.filter((c) => t >= c.at).reduce((a, c) => ({ ...a, ...c }), { page, fixed, each, others }), k = g.every, near = () => 1 - noise + rand() * noise * 2;
    if (goes && t > 8 && g.among(goes(t))) steps++;
    const only = (g.listening && g.most !== 1) || (left <= 1 && g.hush());
    let card = last + (only ? 0 : 1) * ((n.fixed + n.each * (PX * g.ratio ** 2) / 1e6) / k) * near();
    if (n.others) card = card / (1 - n.others) + (rand() < 0.5 ? turn * rand() : 0);
    // (a card that is not kept busy goes slower, down to `1 - sleepy` of its pace)
    if (sleepy) { card /= 1 - sleepy * (1 - busy); busy += (Math.min(1, card / slot) - busy) * 0.1; }
    g.card(card + over, only);
    let ms = Math.max(own + Math.min(5, n.page / k) * near(), card) + (rand() < hitch ? 40 : 0);
    owed += ms; ms = Math.max(1, Math.ceil(owed / slot - 0.02)) * slot; owed = Math.max(owed - ms, -slot * 0.3);
    t += ms / 1000;
    if (!only && --left <= 0) { left = k; if (t > seconds - 20) worlds++; }
    if (t > seconds - 20) { frames++; soft += g.ratio; if (ms > slot * 1.5) late++; }
    if (calm === null && ms <= slot * 1.5) { if ((g.inTime = (g.inTime ?? 0) + 1) > 20) calm = t; } else if (calm === null) g.inTime = 0;
    if (g.frame(ms / 1000, own + Math.min(5, n.page / k))) steps++;
    const say = `${t.toFixed(1)}s ${g.every}x${g.ratio.toFixed(2)}`; if (say.split(' ')[1] !== log.at(-1)?.split(' ')[1]) log.push(say);
  }
  const e = { fps: +(frames / 20).toFixed(1), world: +(worlds / 20).toFixed(1), ratio: +(soft / frames).toFixed(2), late: +(late / frames).toFixed(3), steps, calm: calm && +calm.toFixed(1), short: +g.short.toFixed(1), fits: g.fits(3) };
  if (show) console.log(`${name}: ${JSON.stringify(e)}\n   ${log.slice(0, 14).join(', ')}${log.length > 14 ? ` ... ${log.length}` : ''}`);
  return e;
}
let good = 0, all = 0;
const is = (what, yes, of) => { all++; if (show && !yes) console.log('   NOT', what); else { assert.ok(yes, `${what}: ${JSON.stringify(of)}`); good++; } };

let e = live('strong', { fixed: 2, each: 1 });
is('a strong card draws every pixel in every frame or two', e.ratio > 1.9 && e.world >= 30 && e.fps > 58, e);
// Jack's MacBook, Times Square: 1720 by 993 is 1.46 of this window
e = live('MacBook, 120 Hz', { hz: 120, page: 6, fixed: 8, each: 16 });
is('at 120 hertz the camera has them all, and the picture more than the 0.8 it had', e.fps > 112 && e.ratio >= 1.2 && e.world > 15, e);
e = live('MacBook, 120 Hz, the whole world in every frame', { hz: 120, page: 9, fixed: 3, each: 6, most: 1 });
is('where every frame has the whole world a quick screen gives way before the picture does', e.fps > 55 && e.ratio >= 1.15, e);
e = live('MacBook, 120 Hz, sharp', { hz: 120, page: 6, fixed: 8, each: 16, look: 'sharp' });
is('sharp is sharper', e.ratio > 1.25 && e.fps > 110, e);
e = live('MacBook, 60 Hz', { page: 6, fixed: 8, each: 16 });
is('and at 60', e.fps > 57 && e.ratio >= 1.2 && e.world > 13, e);
e = live("GitHub's Mac", { page: 32, fixed: 17, each: 23, own: 4, last: 3, noise: 0.25 });
is('a small Mac keeps the camera at the screen\'s pace', e.fps > 54 && e.world > 9, e);
e = live('a slow card', { page: 8, fixed: 40, each: 60, last: 3 });
is('a slow card too, as soft as it has to be', e.fps > 54 && e.calm < 4, e);
e = live('a very slow one', { page: 8, fixed: 150, each: 200, last: 4 });
is('and one that is far too slow says so', e.fps > 50 && e.short > 1.5, e);
for (const seed of [3, 7, 11, 19, 23, 31]) {
  e = live(`somebody else has two thirds of the card, ${seed}`, { hz: 120, page: 6, fixed: 8, each: 16, seed, change: [{ at: 20, others: 0.67 }], seconds: 60 });
  is('the camera is hardly slower then, and the world goes on', e.fps > 57 && e.world > 7 && e.ratio > 0.55, e);
}
e = live('and lets it go again', { page: 6, fixed: 8, each: 16, change: [{ at: 20, others: 0.6 }, { at: 40, others: 0 }], seconds: 110 });
is('what was given up comes back', e.fps > 57 && e.ratio >= 1.2 && e.world > 13, e);
e = live('a page that is slow by itself', { page: 6, own: 30, fixed: 4, each: 3 });
is('it does not get soft for nothing', e.ratio > 0.9, e);

// GitHub's Mac riding by the Thames: 620 things in a picture, and next to nothing of what they cost goes by their pixels
e = live('a card with too many things to draw', { page: 30, own: 20, fixed: 110, each: 8, last: 3, noise: 0.35, seconds: 70 });
is('it is no blur where that brings nothing', e.ratio > 0.6, e);
e = live('the same, the whole world in every frame', { page: 30, own: 20, fixed: 70, each: 6, last: 3, noise: 0.35, most: 1, seconds: 70 });
// (0.65 until 2026-12-26: a rule of its own, by which a ride with pieces and one without could not be compared. Now both are Whole's, which goes down to 0.5)
is('a ride has as many as without pieces, and no fewer', e.ratio >= 0.5, e);
// who walks a while, stands a while: six seconds each
e = live('MacBook, 120 Hz, now walking, now standing', { hz: 120, page: 6, fixed: 8, each: 16, seconds: 68, goes: (t) => (t % 12 < 6 ? 1 : Infinity) });
is('walking and standing are each as sharp as they were the last time, at once', e.fps > 72 && e.ratio > 0.9 && e.steps < 16, e);
e = live('a card with too many pixels to draw', { page: 8, fixed: 20, each: 500, last: 3, seconds: 70 });
is('but it is where the pixels are what costs', e.ratio < 0.5, e);

// Jack's MacBook, a flight over Chicago, 2026-12-26: 72 a second at 0.92 with the whole world in every frame. A card with time to spare goes to sleep, and its answer is late
for (const [sleepy, over] of [[0, 0], [0.4, 1], [0.6, 2]]) for (const seed of [3, 7, 11]) {
  e = live(`MacBook over Chicago, asleep by ${sleepy}, ${over} ms late, ${seed}`, { hz: 120, page: 6, fixed: 5, each: 9, sleepy, over, seed, start: 0.8 });
  is('what is drawn over several frames is sharper than what is drawn in each, and more often', e.ratio > 1.15 && e.fps > 105 && e.world > 14, e);
}

// ... and a fast flight there: from 20 s on no world may be shown for longer than three frames, or each frame has a whole one (a card asleep by a third)
{
  const over = { hz: 120, page: 6, fixed: 3, each: 9, sleepy: 0.3, over: 1, seconds: 60 }, few = live('a fast flight, three frames to a world', { ...over, goes: (t) => (t > 20 ? 3 : Infinity) }), one = live('... and one', { ...over, goes: (t) => (t > 20 ? 1 : Infinity) });
  is('three frames to a world are far more frames, and nearly as sharp', few.fps > one.fps * 1.5 && few.ratio > one.ratio * 0.8 && few.world > 34, [few, one]);
  const weak = live('a weak card that is not asked for it', { hz: 120, page: 6, fixed: 20, each: 40 });
  is('and a weak card is not asked for it', !weak.fits && few.fits, [weak, few]);
}

/** The world whole in every frame: page and card at the same time, the card's answer late by `over` ms. */
function whole(name, { hz = 60, page = 6, fixed, each, over = 1, seconds = 40, start = 1.4, change = [], noise = 0.1, slack = 0.3, look = 'auto' }) {
  let r = 7, t = 0, owed = 0, frames = 0, soft = 0, steps = 0, gone = null;
  const rand = () => (r = (r * 16807) % 2147483647) / 2147483647, g = new Whole(start, 0.4, 2), d = new Tardy(), slot = 1000 / hz, log = [];
  g.look = look;
  while (t < seconds) {
    const n = change.filter((c) => t >= c.at).reduce((a, c) => ({ ...a, ...c }), { page, fixed, each }), card = (n.fixed + n.each * (PX * g.ratio ** 2) / 1e6) * (1 - noise + rand() * noise * 2);
    g.card(card + over);
    let ms = Math.max(n.page, card) + (rand() < 0.02 ? 50 : 0);
    owed += ms; ms = Math.max(1, Math.ceil(owed / slot - 0.02)) * slot; owed = Math.max(owed - ms, -slot * slack);
    t += ms / 1000;
    if (t > seconds - 15) { frames++; soft += g.ratio; }
    if (d.frame(ms / 1000, n.page, g.ratio, g.look === 'sharp')) gone ??= +t.toFixed(1);
    if (g.frame(ms / 1000, n.page)) { steps++; log.push(`${t.toFixed(1)}s ${g.ratio.toFixed(2)}`); }
  }
  const e = { fps: +(frames / 15).toFixed(1), ratio: +(soft / frames).toFixed(2), steps, gone };
  if (show) console.log(`whole, ${name}: ${JSON.stringify(e)}\n   ${log.slice(0, 14).join(', ')}`);
  return e;
}
e = whole('MacBook at Tower Bridge', { hz: 120, page: 5, fixed: 3, each: 2.2, start: 0.8 });
is('a quick card is never taken over to the camera\'s own pace', e.gone === null, e);
is('what draws 110 a second at 0.8 is drawn at 2', e.ratio > 1.95 && e.fps > 55, e);
// (its frames go on in turn at one beat and at two: three.js hands over the next while the card is still at the last)
e = whole('MacBook at the Snake River', { hz: 120, page: 7, fixed: 5, each: 6.6, over: 2.5, start: 0.95, slack: 1 });
is('nor is one that is about as quick as it need be', e.gone === null, e);
is('eighty a second at 0.95 become more than sixty, sharper', e.ratio > 1 && e.fps > 60 && e.steps < 8, e);
e = whole('a middling card', { fixed: 4, each: 8 });
is('nor a middling one', e.gone === null, e);
is('as sharp as sixty a second allow, in few steps', e.ratio > 0.9 && e.ratio < 1.25 && e.fps > 55 && e.steps < 6, e);
e = whole('a slow opening', { fixed: 4, each: 3, change: [{ at: 0, page: 50, fixed: 30, each: 20 }, { at: 12, page: 6, fixed: 4, each: 3 }] });
is('nor one whose page was slow while the place came in', e.gone === null, e);
is('what was slow only while opening is forgotten', e.ratio > 1.6 && e.fps > 55, e);
e = whole("GitHub's Mac", { page: 32, fixed: 17, each: 23 });
is('one that is far too slow is, though the page takes most of the time', e.gone > 14 && e.gone < 20, e);
is('a card that is far too slow keeps something to look at', e.ratio >= 0.6 && e.fps > 24, e);
e = whole('a middling card, sharp', { fixed: 4, each: 8, look: 'sharp' });
is('who asks for sharp and has it stays', e.gone === null, e);
is('who asks for sharp has thirty a second and more pixels', e.ratio > 1.3 && e.fps > 28, e);
e = whole('a hopeless card', { page: 40, fixed: 60, each: 30 });
is('a hopeless card is taken over in the first seconds', e.gone !== null && e.gone < 8, e);
e = whole('one frame in two seconds', { page: 100, fixed: 1500, each: 600 });
is('and so is one that Whole takes no measure of', e.gone !== null && e.gone < 12, e);
e = whole('a hopeless card', { page: 40, fixed: 60, each: 30 });
const n = whole('a hopeless card, smooth', { page: 40, fixed: 60, each: 30, look: 'smooth' });
is('it is a blur only for who asks for smooth', e.ratio >= 0.5 && n.ratio < 0.42, [e, n]);

// A ride on a slow computer: worlds of now 27 of the screen's frames and now five, a few more or less than planned, each drawn from where the rider should be by then. How far ahead of the
// rider is the one that is shown, at worst, and how far behind?
function ride(wait, brake = Infinity) {
  const plans = [14, 14, 20, 20, 15, 11, 7, 6, 5, 5, 4, 4, 14, 19, 10, 5, 8, 13, 24, 27, 7, 6], beat = 1 / 40, seen = { ahead: 0, behind: 0, worlds: 0, anew: 0 };
  let x = 0, v = 5, n = 0, to = null, shown = null, seed = 5, cur = 0;
  for (let f = 0; f < 6000; f++) {
    v = f > brake ? Math.max(0, v - 8 * beat) : 5; x += v * beat;
    const plan = plans[seen.worlds % plans.length];
    if (to === null) { to = x + v * plan * beat; n = 0; seed = (seed * 16807) % 2147483647; cur = Math.max(2, Math.round(plan * (0.7 + (0.6 * seed) / 2147483647))); }
    const left = 1 - n / cur, frames = (n * left) / (1 - left), how = wait && n && (left <= 0.35 || frames <= 2) ? due(to - x, v, frames * beat, 3) : 'go';
    if (how === 'anew') { to = null; seen.anew++; continue; }
    if (how === 'go' && ++n >= cur) { seen.worlds++; seen.ahead = Math.max(seen.ahead, to - x); shown = to; to = null; }
    if (shown !== null) seen.behind = Math.max(seen.behind, x - shown);
  }
  return seen;
}
const soon = ride(false), then = ride(true);
is('shown as soon as it is whole, a world can be ahead of the rider', soon.ahead > 0.7, soon);
is('it is not shown before the rider is there', then.ahead < 0.2, then);
is('and that costs next to nothing', then.worlds > soon.worlds * 0.93 && then.behind < soon.behind + 0.3, [soon, then]);
let far = 0, near = 0;
for (let k = 0; k < 40; k++) { far = Math.max(far, ride(false, 600 + k * 7).ahead); near = Math.max(near, ride(true, 600 + k * 7).ahead); }
is('nor is one shown that was drawn for where somebody who brakes would have been', near < 0.45 && far > 1.5, [far, near]);
is('and nobody waits for somebody who stands', [0, 0.05, 0.2, 0.36, 0.5, 2].every((m) => due(m, 0, 0.1, 3) !== 'wait'), 'waits');
// What a picture shown from elsewhere can bear: speed, turning, ms from world to world, metres to what is near
is('a quick computer turns and rides at the camera\'s own pace', strain(0, 1.5, 25, 3) < 0.6 && strain(5.5, 0.5, 33, 3) < 0.6, 'quick');
is('a slow one looks about at it too, and one not quite as slow walks', strain(0, 0.15, 350, 3) < 0.7 && strain(1.4, 0.1, 150, 3) < 0.6, 'slow');
is('but does not whirl round on it, ride on it, or fly on it between towers', strain(0, 1, 250, 3) > 1 && strain(5.5, 0, 250, 3) > 1 && strain(76, 0, 100, 10) > 1, 'whole');
is('and flies on it high above the town', strain(130, 0, 140, 250) < 0.6, 'high');
// A card that says it takes half as long again as it does: what one is taken to go meanwhile is by the worlds there are, not by that; and it is known also while every frame has the whole world
{
  const g = new Pacer(1, 0.5, 2), go = (s) => { for (let i = 0; i < s * 120; i++) { g.hush(); g.card(8.4); g.frame(1 / 120, 2); } };
  g.beat = 1000 / 120; go(20);
  const apart = g.apiece, said = g.cost;
  g.among(1); go(3);
  is('the time to the next world is the one it takes', apart > 0 && apart < 60, [apart, said]);
  is('and is not forgotten where every frame has the whole world', g.every === 1 && g.apiece === apart, [g.apiece, apart]);
}
// The margin of a picture that is shown turned: every corner of the window lies in it
{
  let most = 0, turned = 9;
  for (const [across, up] of [[0.03, 0], [0.5, 0], [0, 0.04], [0, 0.5], [0.05, 0.02], [0.5, 0.5]]) for (const [kx, ky] of [[1.22, 2.17], [2.4, 1.35], [1.8, 1.8]]) {
    const m = margin(across, up, kx, ky);
    turned = Math.min(turned, across ? m.sideways / Math.min(across, 0.05) : 9, up ? m.upward / Math.min(up, 0.05) : 9);
    for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [0, 1]]) for (const s of [1, -1]) {
      // (a corner's way in space, turned sideways, then upward, and where that is in the larger picture)
      const x = i / kx, y = j / ky, a = m.sideways * s, b = m.upward * s, X = x * Math.cos(a) + Math.sin(a), Z = Math.cos(a) - x * Math.sin(a), Y = y * Math.cos(b) + Z * Math.sin(b), W = Z * Math.cos(b) - y * Math.sin(b);
      most = Math.max(most, Math.abs((X / W) * kx) / m.x - 1, Math.abs((Y / W) * ky) / m.y - 1);
    }
  }
  is('no corner is missing by more than half a hundredth', most < 0.01, most);
  is('and it may be turned by three degrees at least', turned > 0.99, turned);
}
// How near things are to whoever flies outside the middle of a town, by the block
{
  const sky = new Skyline();
  sky.take(2000, 2000, 2030, 2030, 200); sky.take(-3000, 0, -2990, 10, 15);
  is('a tower far below is as far as it is below', Math.abs(sky.clear(2010, 500, 2010, 1000) - 300) < 1, sky.clear(2010, 500, 2010, 1000));
  is('beside it one is no farther from it than one is', sky.clear(2130, 100, 2010, 1000) <= 100 && sky.clear(2130, 100, 2010, 1000) > 0, sky.clear(2130, 100, 2010, 1000));
  is('over open country nothing is near', sky.clear(3000, 100, -3000, 240) === 240, sky.clear(3000, 100, -3000, 240));
  is('and off the map nobody knows', sky.clear(9000, 100, 0, 240) === 0, sky.clear(9000, 100, 0, 240));
}
// Arriving: a second in which things are still made, five of flight, then one stands. The card says a quarter more than a frame takes, and a little on top, as Jack's MacBook does.
for (const [name, fixed, each, least] of [['Tower Bridge', 7.4, 0.9, 1], ['Dumbo', 5.5, 1.2, 1]]) {
  let low = 0, soon = 0;
  for (let seed = 1; seed <= 20; seed++) {
    let r = seed * 7919, t = 0, owed = 0, busy = 1, lowest = 9, hit = 0;
    const rand = () => (r = (r * 16807) % 2147483647) / 2147483647, g = new Whole(1.37, 0.4, 2), slot = 1000 / 120;
    while (t < 30) {
      const open = t < 1.2, fly = t < 6, card = ((fixed * (fly ? 1.15 : 1) + each * 2.358 * g.ratio ** 2 * (fly ? 1.2 : 1)) * (0.88 + rand() * 0.24) + (open && rand() < 0.5 ? rand() * 14 : 0)) / (1 - 0.25 * (1 - busy));
      g.card(card * 1.25 + 1 + (open ? rand() * 8 : 0));
      let ms = Math.max(card, open ? 6 + rand() * 14 : 5) + (rand() < 0.01 ? 25 : 0);
      owed += ms; ms = Math.max(1, Math.ceil(owed / slot - 0.02)) * slot; owed = Math.max(owed - ms, -slot * 0.3); busy += (Math.min(1, card / ms) - busy) * 0.1; t += ms / 1000;
      if (t < 7) lowest = Math.min(lowest, g.ratio);
      if (!hit && t > 6 && g.ratio >= 1.15) hit = t - 6;
      g.frame(ms / 1000, open ? 6 + rand() * 10 : 5);
    }
    low += lowest / 20; soon += (hit || 24) / 20;
  }
  is(`arriving at ${name} it is not soft first`, low > least && soon < 7, { low, soon });
}
console.log(`pacing: ${good} of ${all}`);
