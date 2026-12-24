// How many pixels the world is drawn from, found out by trying (App.run asks once a frame).
//
// A frame that takes too long is drawn from fewer pixels. That helps a graphics card that has too many to paint. It does nothing where the
// time goes to the page's own work or to the number of things drawn, and there a visitor got a soft picture for nothing: on GitHub's Macs
// (2026-12-24, a rough draft in a window of 1440 by 810 at 2) a frame took 24.9 ms from 1152 by 648 and as long from 1728 by 972, and the
// old rule stayed at the lowest for good. So every step has to pay:
//
//   down   a frame is late (LATE): fewer pixels, as many times as it takes, down to `lo`; at once to there if the first step brought nothing
//   back   it got there and is not much quicker than from where it began (PAYS): the pixels come back, and it holds still for a while,
//          longer each time (HOLD). A frame that then takes much longer than when it was let be is a new matter
//   up     a frame is in time: a little more, if that was not too much lately. A frame is late but the picture is not whole: a little more
//          is tried now and then, and kept if it costs nothing (FREE)
//
// Frames are judged by the middle one of each spell (SPELL), for one that waits for a shader says nothing of the others, and the first spell
// after a step is not judged: the picture is built anew in it. `?govern=down` is the old rule, `?pixels=1.2` holds it at that many a side. tests/govern.mjs
// tries it on imitated computers.

const SPELL = 0.7, LATE = 21, GOOD = 17.6, PAYS = 0.86, FREE = 1.05, HOLD = 60, LONGEST = 600;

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
  /** where a way down began */
  private from: { ratio: number; ms: number } | null = null;
  /** a try for more: where it began, and what a frame took there */
  private trying: { ratio: number; ms: number } | null = null;
  private next = 0;
  private pause = 6;
  /** more than this was too much, until then */
  private top = { ratio: 9, until: 0, wait: 40 };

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
    if (dt > 0.25) return false; // the page was away, or something was being made
    this.each.push(dt * 1000);
    this.spell += dt;
    if (this.spell < SPELL) return false;
    const ms = this.each.sort((a, b) => a - b)[this.each.length >> 1], was = this.ratio;
    this.each.length = this.spell = 0;
    if (this.skip) { this.skip--; return false; }
    this.judge(ms);
    if (this.ratio === was) return false;
    this.skip = 1;
    return true;
  }

  private judge(ms: number): void {
    const { lo, hi, now } = this, T = this.trying;
    if (T) {
      this.trying = null;
      if (ms > Math.max(GOOD, (now < this.held ? Math.min(T.ms, this.let) : T.ms) * FREE)) { // too much: back, and not so soon again
        this.ratio = T.ratio;
        this.next = now + this.pause;
        this.pause = Math.min(LONGEST, this.pause * 2);
        if (T.ms > LATE) { this.held = Math.max(this.held, now + this.hold); }
        if (T.ms < GOOD) { this.top = { ratio: T.ratio * 1.01, until: now + this.top.wait, wait: Math.min(LONGEST, this.top.wait * 2) }; }
        return;
      }
      this.next = now;
    }
    if (ms > LATE) {
      const calm = !this.from && now < this.held && ms < this.let * 1.7;
      if (!calm && !T && this.ratio > lo) {
        const idle = this.from && ms > this.from.ms * 0.95;
        if (!this.from) this.from = { ratio: this.ratio, ms };
        this.ratio = idle ? lo : Math.max(lo, this.ratio * Math.max(0.72, Math.sqrt(17 / ms)));
        this.next = now + this.pause;
        return;
      }
      const F = this.from;
      this.from = null;
      if (F && ms > F.ms * PAYS) { // all of that for nothing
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
    if (ms < GOOD && now >= this.next && this.ratio < most * 0.999) { this.trying = { ratio: this.ratio, ms }; this.ratio = Math.min(most, this.ratio * 1.1); }
  }
}
