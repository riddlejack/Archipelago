// How sharp the world is drawn, and over how many of the screen's frames (pieces.ts). Found out as it goes: nobody can ask a browser how fast a card is, or who else
// is using it.
//
// What is known after a third of a second is how long the screen's frames took. If they were late, the world costs more than it was given: what it costs is
// worked out from that, and the next plan is made for it. If they were in time it may cost less: a little less is taken for true until frames are late again,
// and then what it did cost is believed for a while, longer each time.
//
// The plan for a world that costs so much, in the order that hurts least:
//   1  as sharp as can be with a new world as often as `look` asks (LOOKS), in as many pieces as keep the screen's frames in time
//   2  under PLAIN pixels a side everybody sees it: the world may take twice as long first
//   3  then fewer pixels, down to `lo`
//   4  then the world takes as long as it takes, up to SLOWEST. The camera still goes at the screen's pace. `short` says how much too slow that is, for whoever
//      can take something out of the world (App.shed)
//
// Where none of that helps (another program has the card for a tenth of a second at a time, or the page itself is slow), it goes back to the best there was and lets it be.
//
// tests/pacing.mjs tries it on imitated computers. `?pieces=off` has govern.ts instead.

export type Look = 'sharp' | 'balanced' | 'smooth';
/** milliseconds from one world to the next */
const LOOKS: Record<Look, number> = { sharp: 62, balanced: 36, smooth: 17.5 };
const PLAIN = 0.8, SLOWEST = 350;
/** seconds that are judged together, frames at least; milliseconds of a frame that go to showing the last picture; how full a frame may be */
const SPELL = 0.45, FEW = 6, SHOW = 1.5, FULL = 0.93;
/** of what a world costs, what does not go by its pixels */
const FIXED = 0.4;
/** a frame is late from this many beats on, and so many may be; what is taken off the cost after a spell in time */
const LATE = 1.45, SOME = 0.05, LESS = 0.94;
const LISTEN = 14, HOLD = 5, LONGEST = 240, SOON = 9;

export class Pacer {
  every = 2;
  ratio: number;
  look: Look = 'balanced';
  /** frames that a world takes at least for the page's own work on it, whatever the card can do: what the card has time for in them is given to sharpness */
  least = 1;
  /** the screen's own beat, ms */
  beat = 1000 / 60;
  /** how many times longer than `look` asks one world takes though all that can be given up has been: 1 where all is well */
  short = 1;
  readonly trail: [number, number, number, number][] = [];
  private cost = 0;
  private readonly each: number[] = [];
  private spell = 0;
  private now = 0;
  private away = 0;
  private skip = 1;
  private floor = { cost: 0, until: 0, wait: HOLD };
  private seen = 1000 / 59;
  /** a way down that has not helped yet: how it began, the best there was, and for how many steps */
  private down: { ms: number; best: number; every: number; ratio: number; steps: number } | null = null;
  /** the last state that was in time, and whether more has been tried since */
  private good: { every: number; ratio: number; cost: number } | null = null;
  private tried = false;
  private rest = { until: 0, wait: 15 };

  private readonly lo: number;
  private readonly hi: number;

  constructor(ratio: number, lo: number, hi: number) { this.ratio = ratio; this.lo = lo; this.hi = hi; }

  /** ms from one world to the next as planned */
  get world(): number { return this.every * this.beat; }

  /** Frames that only show the last picture, before any plan is made: how fast this screen is. Where the world is drawn all the time and is too much for a frame, a
   *  screen of 120 a second looks like one of 60. */
  get listening(): boolean { return this.heard < LISTEN; }
  private heard = 0;
  /** ... and once more, when there is nothing else to draw */
  idle(dt: number): void { if (dt < 0.1) this.beats.push(dt * 1000); if (this.beats.length >= LISTEN - 2) { const m = this.beats.splice(0).sort((a, b) => a - b); this.seen = Math.min(this.seen, m[m.length >> 1]); this.hear(); } }
  private readonly beats: number[] = [];
  private hear(): void { this.beat = Math.min(1000 / 59, Math.max(1000 / 165, this.seen)); }

  /** One of the screen's frames took so many seconds. True when the world is to be drawn from another number of pixels. */
  frame(dt: number): boolean {
    this.now += dt;
    if (this.listening) { if (this.heard++ > 1) this.idle(dt); return false; }
    if (dt <= 0.3) this.away = 0; else if (++this.away < 3) return false;
    this.each.push(dt * 1000);
    this.spell += dt;
    if (this.spell < SPELL || this.each.length < FEW && this.spell < 1.2) return false;
    const t = this.each.splice(0).sort((a, b) => a - b), middle = t[t.length >> 1], told = t.filter((x) => x < middle * 3), ms = told.reduce((a, b) => a + b, 0) / told.length;
    this.spell = 0;
    if (this.skip) { this.skip--; return false; }
    // (the shortest frames there have been are the beat, but no screen that counts is slower than 60 a second)
    const quick = t[Math.floor(t.length * 0.25)];
    if (quick < this.seen) this.seen = quick;
    this.hear();
    const late = told.filter((x) => x > this.beat * LATE).length / told.length;
    return this.judge(ms, late > SOME && ms > this.beat * 1.04, told.length);
  }

  private judge(ms: number, late: boolean, n: number): boolean {
    const { now } = this, was = { every: this.every, ratio: this.ratio };
    if (late) {
      const cost = Math.max((ms - SHOW) * this.every, this.cost * 1.03), D = this.down;
      // how good a state is: frames in time first, new worlds second
      const worth = ms + 0.2 * this.every * ms;
      if (now < this.rest.until) return false;
      // a little more was tried and was too much: back to what went well, and not so soon again
      const G = this.good;
      if (!D && G && this.tried && (G.every !== this.every || G.ratio !== this.ratio)) {
        this.tried = false;
        this.every = G.every; this.ratio = G.ratio; this.cost = G.cost;
        this.floor = { cost: G.cost, until: now + Math.min(this.floor.wait, this.ratio < PLAIN ? SOON : LONGEST), wait: Math.min(LONGEST, this.floor.wait * 1.7) };
        return this.told(was, ms);
      }
      this.tried = false;
      if (!D) this.down = { ms: worth, best: worth, ...was, steps: 0 };
      else {
        if (worth < D.best * 0.97) { D.best = worth; D.every = was.every; D.ratio = was.ratio; D.steps = 0; }
        else if (++D.steps >= 3) { // it is not the world that takes so long
          this.every = D.every; this.ratio = D.ratio;
          this.cost = (this.beat * FULL - SHOW) * this.every;
          this.rest = { until: now + this.rest.wait, wait: Math.min(LONGEST, this.rest.wait * 2) };
          this.down = null;
          return this.told(was, ms);
        }
      }
      // (a single spell of the many in which something was made is no reason to believe it for long)
      this.floor = { cost, until: now + Math.min(this.floor.wait, this.ratio < PLAIN ? SOON : LONGEST), wait: Math.min(LONGEST, this.floor.wait * 1.7) };
      this.cost = cost;
    } else {
      this.down = null;
      if (n < 4) return false;
      this.good = { ...was, cost: this.cost || (this.beat * FULL - SHOW) * this.every };
      if (!this.cost) this.cost = (this.beat * FULL - SHOW) * this.every;
      const least = now < this.floor.until ? this.floor.cost : 0;
      if (now > this.floor.until + 60) this.floor.wait = HOLD;
      this.cost = Math.max(least, this.cost * LESS);
      this.plan();
      if (this.every !== was.every || this.ratio !== was.ratio) this.tried = true;
      return this.told(was, ms);
    }
    this.plan();
    return this.told(was, ms);
  }

  private told(was: { every: number; ratio: number }, ms: number): boolean {
    if (this.every === was.every && this.ratio === was.ratio) return false;
    if (this.trail.push([Math.round(this.now), this.every, +this.ratio.toFixed(2), Math.round(ms)]) > 80) this.trail.shift();
    this.skip = this.ratio !== was.ratio ? 1 : 0;
    return this.ratio !== was.ratio;
  }

  private plan(): void {
    const { cost, ratio, lo, hi, beat } = this, room = beat * FULL - SHOW;
    const at = (r: number): number => cost * (FIXED + (1 - FIXED) * (r / ratio) ** 2), most = (budget: number): number => { const k = (budget / cost - FIXED) / (1 - FIXED); return k > 0 ? ratio * Math.sqrt(k) : 0; };
    const frames = (ms: number): number => Math.max(1, Math.round(ms / beat - 0.1)), want = Math.max(frames(LOOKS[this.look]), this.least);
    let r = most(want * room);
    if (r < PLAIN) r = Math.min(PLAIN, most(2 * want * room));
    r = Math.max(lo, Math.min(hi, r));
    // (another size is another picture, begun anew: not for a trifle)
    if (Math.abs(r / ratio - 1) > 0.09 || (r === hi && ratio !== hi) || (r === lo && ratio > lo * 1.03)) { this.ratio = Math.min(r, ratio * 1.25); this.cost = at(this.ratio); }
    const need = Math.max(1, Math.ceil(this.cost / room - 0.02));
    this.every = Math.min(frames(SLOWEST), need);
    this.short = this.ratio <= lo * 1.03 ? Math.max(1, (need * beat) / (2 * LOOKS.balanced)) : 1;
  }
}
