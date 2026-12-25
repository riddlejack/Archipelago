// How many pixels the world is drawn from, found out by trying (App.run asks once a frame).
//
// A frame that takes too long is drawn from fewer pixels. That helps a graphics card that has too many to paint. It does nothing where the
// time goes to the page's own work or to the number of things drawn, and there a visitor got a soft picture for nothing: on GitHub's Macs
// (2026-12-24, a rough draft in a window of 1440 by 810 at 2) a frame took 24.9 ms from 1152 by 648 and as long from 1728 by 972, and the
// old rule stayed at the lowest for good. So every step has to pay:
//
//   down   a frame is late (LATE): fewer pixels, as many times as it takes, down to `lo`; at once to there if the first step brought nothing
//   back   it got there and is not much quicker than from where it began (PAYS): the pixels come back, and it holds still for a while,
//          longer each time (HOLD). A frame that then takes much longer than when it was let be is a new matter. If with all its pixels
//          back it is slower after all (the shaders were still being made when it was tried), it goes down again there and then
//   up     a frame is in time: a little more, if that was not too much lately. A frame is late but the picture is not whole: a little more
//          is tried now and then, and kept if it costs nothing (FREE), nor all such tries together much (SUM)
//
// Frames are judged by what one of a spell (SPELL) takes on average, without those that waited for a shader (WAITED times the middle one), for
// they say nothing of the others. Not by the middle one itself: a screen shows a frame at its next beat, so where each takes 19 ms, six of
// seven come after 16.7 and one after 33, and the middle one is in time until every second beat is missed. Twelve of thirteen places stood
// at 18 to 25 ms a frame on a MacBook that way (2026-12-24), as sharp as could be and never smooth.
//
// Nor is the average all: 60 frames a second with every twelfth a beat late are five jerks a second (the same MacBook, once the average was the rule).
// So how far frames outlast BEAT, on average, counts beside it (`jerk`, over some spells, for one spell has too few of them): over JERKY a little is
// given up, over CALM no more is tried. Late beats that stay after a quarter of the pixels is gone (GIVEN) are not the card's; the pixels come back. The first spell after a step is not judged: the picture is built anew in it. `?govern=down` is the old rule, `?pixels=1.2` holds it at that many a side. tests/govern.mjs
// tries it on imitated computers.

const SPELL = 0.7, WAITED = 2.5, LATE = 18, GOOD = 17.2, PAYS = 0.86, FREE = 1.05, SUM = 1.12, HOLD = 15, LONGEST = 600, SUDDEN = 1.6;
const BEAT = 20, JERKY = 0.2, CALM = 0.12, GIVEN = 0.75, FEW = 20;

export class Governor {
  private readonly each: number[] = [];
  private spell = 0;
  /** seconds: the time so far, and until when nothing is taken away or tried */
  private now = 0;
  private held = 0;
  private hold = HOLD;
  /** what a frame took when it was let be */
  private let = 0;
  private skip = 1;
  /** frames in a row that were longer than any should be */
  private away = 0;
  /** where the pixels came back from for want of a gain, and what a frame took there */
  private doubt: { ratio: number; ms: number } | null = null;
  /** the last changes, for whoever asks: seconds, pixels a side before, what a frame took with them */
  readonly trail: [number, number, number][] = [];
  /** where a way down began */
  private from: { ratio: number; ms: number } | null = null;
  /** a try for more: where it began, and what a frame took there */
  private trying: { ratio: number; ms: number } | null = null;
  private next = 0;
  private pause = 6;
  /** more than this was too much, until then: not long at first, for much is late only while the place is still opening */
  private top = { ratio: 9, until: 0, wait: 12 };
  /** what a frame took in the last spell, and whether the one after it was far worse */
  private before = 1e9;
  private sudden = false;

  /** by how many ms a frame outlasts BEAT, on average since the last step, and over how many spells */
  private jerk = 0;
  private spells = 0;
  /** what there was before pixels were given up for that, and until when it is let be */
  private smooth: number | null = null;
  /** how long it then stays there */
  private rest = 5;
  private bear = { until: 0, wait: 60 };

  /** pixels a CSS pixel, a side */
  ratio: number;
  private readonly lo: number;
  private readonly hi: number;
  /** what it was begun with: more is for frames in time only */
  private readonly whole: number;

  constructor(ratio: number, lo: number, hi: number) { this.ratio = ratio; this.lo = lo; this.hi = hi; this.whole = ratio; }

  /** A frame took so many seconds. True when `ratio` is another than before. */
  frame(dt: number): boolean {
    this.now += dt;
    if (dt <= 0.25) this.away = 0; else if (++this.away < 4) return false; // the page was away, or something was being made; but not time after time
    this.each.push(dt * 1000);
    this.spell += dt;
    if (this.spell < SPELL) return false;
    const middle = this.each.sort((a, b) => a - b)[this.each.length >> 1], told = this.each.filter((t) => t < middle * WAITED), ms = told.reduce((a, b) => a + b, 0) / told.length, was = this.ratio;
    this.each.length = this.spell = 0;
    if (this.skip) { this.skip--; return false; }
    this.jerk += (told.reduce((a, t) => a + Math.max(0, t - BEAT), 0) / told.length - this.jerk) * Math.max(0.25, 1 / (++this.spells + 1));
    // late by a beat missed now and then, while all other frames are in time: that is for the count over several spells, not for this one
    const rest = told.filter((t) => t < BEAT), even = rest.length ? rest.reduce((a, b) => a + b, 0) / rest.length : ms;
    this.judge(ms > FEW || even > GOOD ? ms : this.now < this.bear.until ? even : Math.min(ms, LATE));
    if (this.ratio === was) return false;
    if (this.trail.push([Math.round(this.now), +was.toFixed(2), Math.round(ms)]) > 60) this.trail.shift();
    this.skip = 1;
    this.jerk = this.spells = 0;
    return true;
  }

  private judge(ms: number): void {
    // one spell far worse than the last is something being made, or another program: only when the next is as bad it is a matter of pixels
    if (ms > LATE && ms > this.before * SUDDEN && !this.sudden) { this.sudden = true; return; }
    this.sudden = false;
    this.before = ms;
    const { lo, hi, now } = this, T = this.trying, D = this.doubt;
    this.doubt = null;
    if (D && ms > LATE && D.ms < ms * PAYS) { this.ratio = D.ratio; this.let = D.ms; this.next = now; this.pause = 6; return; }
    if (T) {
      this.trying = null;
      if (ms > Math.max(GOOD, Math.min((now < this.held ? Math.min(T.ms, this.let) : T.ms) * FREE, (this.let || 1e9) * SUM))) { // too much: back, and not so soon again
        this.ratio = T.ratio;
        this.next = now + this.pause;
        this.pause = Math.min(LONGEST, this.pause * 2);
        if (T.ms > LATE) { this.held = Math.max(this.held, now + this.hold); }
        if (T.ms < GOOD) { this.top = { ratio: T.ratio * 1.01, until: now + this.top.wait, wait: Math.min(LONGEST, this.top.wait * 2) }; }
        return;
      }
      this.next = now;
    }
    const eager = now < this.bear.until || this.jerk < CALM;
    if (this.spells > 5 && this.jerk < CALM) this.smooth = null; // it helped
    if (ms <= LATE && !this.from && this.jerk > JERKY && now >= this.bear.until) {
      this.smooth ??= this.ratio;
      const less = Math.max(lo, this.ratio * 0.92);
      if (less < this.smooth * GIVEN || less === this.ratio) { // it is not the card
        this.ratio = this.smooth;
        this.smooth = null;
        this.top.until = now;
        this.bear = { until: now + this.bear.wait, wait: Math.min(LONGEST, this.bear.wait * 2) };
      } else {
        this.top = { ...this.top, ratio: less * 1.01, until: now + this.rest };
        this.rest = Math.min(LONGEST, this.rest * 2);
        this.ratio = less;
      }
      this.next = now;
      return;
    }
    if (ms > LATE) {
      const calm = !this.from && now < this.held && ms < this.let * 1.7;
      if (!calm && !T && this.ratio > lo) {
        const idle = this.from && ms > this.from.ms * 0.95;
        if (!this.from) this.from = { ratio: this.ratio, ms };
        this.ratio = idle ? lo : Math.max(lo, this.ratio * Math.max(0.72, Math.sqrt(15 / ms)));
        this.next = now + this.pause;
        return;
      }
      const F = this.from;
      this.from = null;
      if (F && ms > F.ms * PAYS) { // all of that for nothing
        this.doubt = { ratio: this.ratio, ms };
        this.ratio = F.ratio;
        this.let = Math.max(ms, F.ms);
        this.held = now + this.hold;
        this.hold = Math.min(LONGEST, this.hold * 2);
        this.next = Math.max(this.next, this.held);
        return;
      }
      if (F) { this.let = ms; this.held = now + this.hold; this.next = now; }
      if (now >= this.next && this.ratio < this.whole) { this.trying = { ratio: this.ratio, ms }; this.ratio = Math.min(this.whole, this.ratio * 1.2); }
      return;
    }
    if (this.from) { this.top = { ratio: this.from.ratio * 0.97, until: now + this.top.wait, wait: Math.min(LONGEST, this.top.wait * 2) }; this.from = null; this.next = now + this.pause; }
    const most = now < this.top.until ? Math.min(hi, this.top.ratio) : hi;
    if (ms < GOOD && eager && now >= this.next && this.ratio < most * 0.999) { this.trying = { ratio: this.ratio, ms }; this.ratio = Math.min(most, this.ratio * 1.1); }
  }
}
