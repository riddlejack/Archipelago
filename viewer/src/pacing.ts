// How sharp the world is drawn, and over how many of the screen's frames (pieces.ts). Found out as it goes: nobody can ask a browser how fast a card is, or who else
// is using it.
//
// What can be asked is when the card is done with what it was sent (`cardTime`). So of every frame it is known how long the card was at it, whoever else had it
// meanwhile, and that times the frames a world takes is what a world costs. Twice a second the plan is made anew for that. It goes both ways at once: a computer that
// is let go by another program, or a place that has come in, is as sharp a second later as it can be. (Before, the cost was guessed from frames that came late,
// and tried downwards one small step at a time. One long frame of the page's in twenty was enough to believe in a card five times slower than it was: Times Square on
// GitHub's Mac stood at the least sharpness with 7 new worlds a second, when 15 at twice the sharpness had been in time a minute before.)
//
// The plan for a world that costs so much, in the order that hurts least:
//   1  as sharp as can be with a new world as often as `look` asks (LOOKS), in as many pieces as keep the screen's frames in time
//   2  under PLAIN pixels a side everybody sees it: the world may take twice as long first
//   3  then fewer pixels, to SOFT, and three times as long; and fewer still, down to `lo`
//   4  then the world takes as long as it takes, up to SLOWEST. The camera still goes at the screen's pace. `short` says how much too slow that is, for whoever
//      can take something out of the world (App.shed)
//
// Under SOFT all is a blur, and that has to pay. By the Thames on GitHub's Mac a world took 55 to 75 ms at 0.65 a side and 55 to 170 at 0.4: what took so long there was how many things there
// are, not their pixels (2026-12-25). So what a world costs below SOFT is held against what it cost above it, and where that is no less by a fifth (PAYS) it goes back to SOFT and
// stays there for a while, longer each time.
//
// Frames that are late all the same, though the page had not much to do, make the plan more careful (`care`), but never by more than half: it may not be the world's fault.
// And where none is late it grows bolder, for what a card says it takes is too much on one that has time to spare: it goes to sleep, and wakes more slowly than it works. (Jack's MacBook, a flight
// over Chicago, 2026-12-26: 102 frames a second at 0.51 a side, when the whole world in every frame had 72 at 0.92.) Where that went too far is remembered for a while, longer each time.
//
// Where somebody goes so near to things that every frame has the whole world (`among`), there is nothing to plan but its pixels, and `Whole` below does that, as without pieces.
//
// tests/pacing.mjs tries it on imitated computers. `?pieces=off` has govern.ts instead.

export type Look = 'sharp' | 'balanced' | 'smooth';
/** milliseconds from one world to the next */
const LOOKS: Record<Look, number> = { sharp: 80, balanced: 45, smooth: 17.5 };
/** pixels a side that nobody calls blurred, on a screen that has two and on one that has one; and what is given up before the world gets really slow */
const PLAIN = [1.2, 0.85], SOFT = 0.65, SLOWEST = 350;
/** ... and fewer than this only for who asks for a smooth picture above all (Whole) */
const LEAST = 0.5;
/** seconds that are judged together, and frames at least; how full a frame may be */
const SPELL = 0.45, FEW = 6, FULL = 0.92;
/** of what a world costs, what does not go by its pixels */
const FIXED = 0.4;
/** how little of what the card says is believed at least, how fast it gets there, and seconds that the point is kept where frames came late (up to LONGEST) */
const BOLDEST = 0.35, BOLDER = 0.95, WARY = 20;
/** what the pixels under SOFT have to bring; how many spells it is watched for; seconds it is let be after they brought nothing, at first and at most */
const PAYS = 0.8, WATCHED = 5, LET_BE = 30, LONGEST = 300;
/** a frame is late from this many beats on, and so many may be */
const LATE = 1.45, SOME = 0.06, MOST_CARE = 1.5;
const LISTEN = 14, HUSH = 5;
/** the fullest pieces against the middle of them all */
const UNEVEN = 1.12;
const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;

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
  /** ms of the card: a whole world, as it is drawn now, and a frame that only shows the last one */
  cost = 0;
  show = 1.5;
  care = 1;
  readonly trail: [number, number, number, number, number][] = [];
  private readonly each: number[] = [];
  private readonly cards: number[] = [];
  private works = 0;
  private spell = 0;
  private now = 0;
  private away = 0;
  private skip = 1;
  private seen = 1000 / 59;
  private readonly lo: number;
  private readonly hi: number;

  constructor(ratio: number, lo: number, hi: number) { this.ratio = ratio; this.lo = lo; this.hi = hi; this.all = new Whole(ratio, lo, hi); }

  /** No more frames to a world than this. One: somebody goes so near to things that a picture shown from anywhere but where it was drawn comes apart; every frame has the whole world, as without
   *  pieces. Two or three: somebody flies fast, and it holds for so long and no longer (`fits`). */
  most = Infinity;
  /** What a world costs is known, so there is no waiting for a spell of late frames, or of soft ones, when that changes (App.fast): each way of going has the number of pixels it had last time.
   *  True when the world is to be drawn from another number of them. */
  among(most: number): boolean {
    if (most === this.most) return false;
    const { ratio, every, cost, all } = this, was = this.way, way = most === 1 ? 1 : most < 9 ? 2 : 0;
    this.most = most;
    if (way === was) return false;
    if (was !== 1) this.had[was] = { ratio, every, cost };
    this.way = way;
    this.each.length = this.cards.length = this.works = this.spell = 0;
    this.skip = 1;
    if (way === 1) {
      if (!this.gone) all.ratio = this.had[0]?.cost ? Math.max(this.lo, Math.min(this.hi, this.hi > 1.4 ? PLAIN[0] : this.hi, Math.max(this.bears(Math.max(this.step * 0.3, this.step * FULL)), SOFT))) : ratio;
      this.gone = true;
      all.again();
      this.ratio = all.ratio;
      this.every = 1;
      return this.ratio !== ratio;
    }
    const h = this.had[way], from = this.had[0];
    if (h?.cost) ({ ratio: this.ratio, every: this.every, cost: this.cost } = h);
    else if (way === 2 && from?.cost) {
      this.ratio = Math.max(this.lo, Math.min(this.hi, this.bears(most * this.room)));
      this.cost = from.cost * (FIXED + (1 - FIXED) * (this.ratio / from.ratio) ** 2);
    }
    if (way === 2) this.every = most;
    return this.ratio !== ratio;
  }
  /** Whether a world in so many frames is as sharp as a whole one in every frame would be, or nearly: else there is nothing to be had from it but a blur that moves smoothly. */
  fits(most: number): boolean {
    if (this.listening || !this.had[0]?.cost && !(this.way === 0 && this.cost)) return false;
    return this.bears(most * this.room) > Math.max(SOFT, this.gone && this.all.cost ? this.all.ratio : 0) * (this.way === 2 ? 0.8 : 0.9);
  }
  /** the pixels a side for which a world takes no more than so many ms of the card */
  private bears(budget: number): number {
    const { ratio, cost } = this.way === 1 || (this.way === 2 && !this.cost) ? this.had[0]! : this, k = (budget / (cost * this.care) - FIXED) / (1 - FIXED);
    return k > 0 ? ratio * Math.sqrt(k) : 0;
  }
  /** what one frame has to give to a world */
  private get room(): number { return Math.max(this.step * 0.3, this.step * FULL - this.show); }
  /** 0: as many frames to a world as the card needs, 1: one, 2: a few */
  private way = 0;
  private readonly had: ({ ratio: number; every: number; cost: number } | undefined)[] = [];
  /** who finds the pixels where every frame has the whole world, and whether that has been so before */
  private readonly all: Whole;
  private gone = false;
  /** ms from one world to the next as planned */
  get world(): number { return this.every * this.beat; }
  /** ms that a world takes where it may have as many frames as the card needs, or would take: as it was the last time, not what the card says it cost, which is more. 80 before the first */
  get apiece(): number { const h = this.way ? this.had[0] : this; return h?.cost ? h.every * this.beat : 80; }

  /** Frames that only show the last picture, before any plan is made: how fast this screen is. Where the world is drawn all the time and is too much for a frame, a
   *  screen of 120 a second looks like one of 60. */
  get listening(): boolean { return this.heard < LISTEN; }
  private heard = 0;
  /** ... and once more, when there is nothing else to draw */
  idle(dt: number): void { if (dt < 0.1) this.beats.push(dt * 1000); if (this.beats.length >= LISTEN - 2) { const m = this.beats.splice(0).sort((a, b) => a - b); this.seen = Math.min(this.seen, m[m.length >> 1]); this.hear(); } }
  private readonly beats: number[] = [];
  /** What a frame is to take: the screen's beat, or two of a quick screen where the card has other things to do for most of one. */
  private get step(): number { return this.beat < 12 && this.show > this.beat * 0.45 ? this.beat * 2 : this.beat; }
  private hear(): void { this.beat = Math.min(1000 / 59, Math.max(1000 / 165, this.seen)); }

  /** The card was at one frame for so many ms; `shown`: at one that only showed the last picture. */
  card(ms: number, shown = false): void { if (this.most === 1) { if (!shown) this.all.card(ms); } else if (ms < 400) (shown ? this.shows : this.cards).push(ms); }
  private readonly shows: number[] = [];

  /** Asked between two worlds: whether to let this frame go by with nothing new in it. A handful in a row, to hear what a frame takes that has nothing to do with the world:
   *  with another program on the card that is most of it, and it is not to be counted once for every piece. */
  hush(): boolean {
    if (this.now < this.ask || this.way === 2) return false; // (a handful of frames is too long for who flies fast)
    if (this.quiet++ < HUSH) return true;
    this.quiet = 0;
    this.ask = this.now + (this.every > 3 || this.ratio < 1 ? 3 : 12);
    this.shown();
    return false;
  }
  private quiet = 0;
  private ask = 6;
  private shown(): void { const c = this.shows.splice(0); if (c.length > 2) this.show += (mean(c) - this.show) * (this.heard === LISTEN ? 1 : 0.5); }

  /** One of the screen's frames took so many seconds, and the page itself had `work` ms to do in it. True when the world is to be drawn from another number of pixels. */
  frame(dt: number, work = 0): boolean {
    this.now += dt;
    if (this.most === 1) {
      const { all, ratio } = this;
      all.look = this.look === 'balanced' ? 'auto' : this.look;
      all.frame(dt, work);
      this.every = 1; this.ratio = all.ratio;
      this.short = all.ratio <= Math.max(this.lo, LEAST) * 1.03 && all.cost ? Math.max(1, all.cost / (2 * LOOKS.balanced)) : 1;
      return this.ratio !== ratio;
    }
    if (this.listening) {
      if (this.heard++ > 1) this.idle(dt);
      if (!this.listening) this.shown();
      return false;
    }
    if (dt <= 0.3) this.away = 0; else if (++this.away < 3) return false;
    this.each.push(dt * 1000);
    this.works += work;
    this.spell += dt;
    if (this.spell < SPELL || (this.each.length < Math.max(FEW, this.every) && this.spell < 1.2)) return false;
    const own = this.works / this.each.length, t = this.each.splice(0).sort((a, b) => a - b), c = this.cards.splice(0);
    this.works = this.spell = 0;
    if (this.skip) { this.skip--; return false; }
    const middle = t[t.length >> 1], told = t.filter((x) => x < middle * 3), ms = told.reduce((a, b) => a + b, 0) / told.length;
    // (the shortest frames there have been are the beat, but no screen that counts is slower than 60 a second)
    const quick = t[Math.floor(t.length * 0.25)];
    if (quick < this.seen) this.seen = quick;
    this.hear();
    // (where nobody says how long the card took, a late frame is as long as it was)
    const beat = this.step, late = told.filter((x) => x > beat * LATE).length / told.length > SOME && ms > beat * 1.04, page = own > ms * 0.6;
    const full = c.length >= FEW / 2 ? mean(c) : late && !page ? ms : Math.min(ms, beat) * 0.8;
    const cost = Math.max(1, (full - this.show) * UNEVEN * this.every);
    this.cost += (cost - this.cost) * (this.cost ? (cost > this.cost ? 0.7 : 0.45) : 1);
    this.weigh(cost);
    if (late && !page) {
      if (this.care < 1) this.wary = { at: Math.min(1, this.care * 1.08), until: this.now + this.wary.wait, wait: Math.min(LONGEST, this.wary.wait * 2) };
      this.care = Math.min(MOST_CARE, this.care * 1.12);
    } else if (!late) this.care = this.care > 1 ? Math.max(1, this.care * 0.985) : Math.max(this.now < this.wary.until ? Math.min(this.care, this.wary.at) : BOLDEST, this.care * BOLDER);
    return this.plan(ms);
  }

  private wary = { at: BOLDEST, until: 0, wait: WARY };
  /** what a world cost with pixels enough, and what it has cost since without */
  private above = 0;
  private below: number[] = [];
  private bare = { until: 0, wait: LET_BE };
  private weigh(cost: number): void {
    if (this.ratio >= SOFT * 0.85) { this.above += (cost - this.above) * (this.above ? 0.3 : 1); this.below.length = 0; return; }
    if (!this.above || this.below.push(cost) < WATCHED) return;
    const now = mean(this.below.splice(0).sort((a, b) => a - b).slice(1, -1));
    if (now > this.above * PAYS) this.bare = { until: this.now + this.bare.wait, wait: Math.min(LONGEST, this.bare.wait * 2) };
  }

  private plan(ms: number): boolean {
    const { ratio, every, hi, step: beat } = this, lo = this.now < this.bare.until ? Math.max(this.lo, Math.min(this.hi, SOFT)) : this.lo, cost = this.cost * this.care, room = this.room, plain = hi > 1.4 ? PLAIN[0] : Math.min(hi, PLAIN[1]);
    const at = (r: number): number => cost * (FIXED + (1 - FIXED) * (r / ratio) ** 2), most = (budget: number): number => { const k = (budget / cost - FIXED) / (1 - FIXED); return k > 0 ? ratio * Math.sqrt(k) : 0; };
    const frames = (x: number): number => Math.max(1, Math.round(x / beat - 0.1)), want = Math.min(this.most, Math.max(frames(LOOKS[this.look]), this.least));
    let r = most(want * room);
    if (this.way === 2) r = Math.max(SOFT, r);
    else if (r < plain) r = Math.min(plain, most(2 * want * room));
    if (r < SOFT) r = Math.min(SOFT, most(3 * want * room));
    r = Math.max(lo, Math.min(hi, r));
    // (another size is not for a trifle; and up it goes in steps, for what the pixels cost is only guessed)
    let need = cost;
    if (Math.abs(r / ratio - 1) > 0.1 || (r === hi && ratio !== hi) || (r === lo && ratio > lo * 1.03)) { this.ratio = Math.min(r, ratio * 1.4); need = at(this.ratio); this.cost = need / this.care; }
    const k = need / room;
    // (one frame less only where that is sure to do)
    this.every = Math.min(frames(SLOWEST), Math.ceil(every * 1.6), Math.max(1, Math.ceil(k - 0.03) < every ? Math.ceil(k + 0.12) : Math.ceil(k - 0.03)));
    this.every = Math.min(this.every, this.most);
    if (this.every > every && this.ratio === ratio && need / every < room * 1.03) this.every = every;
    this.short = this.ratio <= lo * 1.03 ? Math.max(1, (this.every * beat) / (2 * LOOKS.balanced)) : 1;
    if (this.every === every && this.ratio === ratio) return false;
    if (this.trail.push([Math.round(this.now), this.every, +this.ratio.toFixed(2), Math.round(ms), Math.round(this.cost)]) > 80) this.trail.shift();
    this.skip = this.ratio !== ratio ? 1 : 0;
    return this.ratio !== ratio;
  }
}

/** The same for a world that is drawn whole in every frame: as sharp as goes in a sixtieth of a second, also on a screen that is quicker than that. (govern.ts guesses from late frames: on
 *  Jack's MacBook it saw 110 frames a second for eighty seconds and left Tower Bridge at 0.8.) */
export class Whole {
  ratio: number;
  cost = 0;
  private care = 1;
  private readonly cards: number[] = [];
  private frames = 0;
  private late = 0;
  private works = 0;
  private spell = 0;
  private skip = 1;
  /** frames that came quicker than sixty a second would, of late */
  private quick = 0;
  /** seconds and number of the frames that nothing held up; and how much of what the card says it takes is so (it answers a little after it is done) */
  private brisk = 0;
  private brisks = 0;
  private truly = 1;
  /** how often that was asked. (The first answer counts whole: what the card said while a place opened was believed for ten seconds, and arriving at Tower Bridge on Jack's MacBook the picture went
   *  from 1.37 pixels a side down to 0.76 and up again by an eighth every two seconds, though eighty and more frames a second came all along. 2026-12-26) */
  private told = 0;
  /** the last step up: from how many pixels, and what a frame cost with them */
  private rose: { ratio: number; cost: number } | null = null;
  private still = FIXED;
  /** `sharp`: thirty frames a second will do. `smooth`: any number of pixels will. Else not so few that all is a blur, for the little that the last of them cost */
  look: Look | 'auto' = 'auto';
  private readonly lo: number;
  private readonly hi: number;
  constructor(ratio: number, lo: number, hi: number) { this.ratio = ratio; this.lo = lo; this.hi = hi; }

  card(ms: number): void { if (ms < 400) this.cards.push(ms); }
  /** What was heard last was of something else. */
  again(): void { this.cards.length = this.frames = this.late = this.works = this.spell = this.brisk = this.brisks = 0; this.skip = 1; }

  frame(dt: number, work = 0): boolean {
    if (dt > 0.3) return false;
    this.frames++;
    this.works += work;
    this.spell += dt;
    if (dt < 0.045) { this.brisk += dt; this.brisks++; }
    const beats = this.look === 'sharp' ? 2 : 1;
    if (dt < 0.0125) this.quick = Math.min(40, this.quick + 1);
    // (on a screen that is quicker than sixty a second one frame late is late by half as much)
    if (dt > (beats - 1) / 60 + (this.quick > 20 ? 0.0295 : 0.021)) this.late++;
    if (this.spell < SPELL || this.frames < FEW) return false;
    const c = this.cards.splice(0).sort((a, b) => a - b), late = this.late / this.frames, page = this.works / this.frames, each = (this.brisk / Math.max(1, this.brisks)) * 1000;
    this.brisk = this.brisks = this.spell = this.frames = this.late = this.works = 0;
    if (this.skip) { this.skip--; return false; }
    if (c.length < FEW / 2) return false;
    // (a frame in which something was made says nothing of the others)
    // Nor can the card be longer at a frame than there is from one to the next. On a quicker screen that says what it truly took. (Jack's MacBook had eighty a second where sixty
    // would do, 2026-12-25: a fifth more pixels to be had.)
    const said = mean(c.slice(0, Math.max(3, Math.ceil(c.length * 0.9))));
    if (each) this.truly += (Math.max(0.6, Math.min(1, each / said)) - this.truly) * Math.max(0.15, 1 / ++this.told);
    const cost = said * this.truly;
    this.cost += (cost - this.cost) * (this.cost ? 0.5 : 1);
    if (this.rose) {
      // (what does not go with the pixels, by what the last step up truly cost)
      const { ratio: r0, cost: c0 } = this.rose, by = (cost - c0) / (this.ratio ** 2 - r0 ** 2);
      this.still += (Math.max(FIXED, Math.min(0.7, 1 - (by * this.ratio ** 2) / cost)) - this.still) * 0.6;
      this.rose = null; this.cost = cost;
    }
    // late though the card had time: it hands its frames over later than it says. (Not where it is the page that takes so long)
    if (late > SOME && page < 11 && this.cost < 17 * beats) this.care = Math.min(MOST_CARE, this.care * 1.08); else if (late <= SOME) this.care = Math.max(1, this.care * 0.99);
    const { ratio, hi } = this, lo = this.look === 'smooth' ? this.lo : Math.max(this.lo, Math.min(this.hi, LEAST)), room = (1000 / 60) * beats * FULL / this.care, most = (budget: number): number => { const of = budget > this.cost ? this.still : FIXED, k = (budget / this.cost - of) / (1 - of); return k > 0 ? ratio * Math.sqrt(k) : 0; };
    let r = most(room);
    // (where sixty a second are out of reach they are not worth every last pixel)
    if (r < SOFT) r = Math.min(SOFT, Math.max(r, most(room * 2)));
    r = Math.max(lo, Math.min(hi, r));
    if (Math.abs(r / ratio - 1) < 0.1 && !(r === hi && ratio !== hi)) return false;
    this.ratio = Math.max(ratio * 0.65, Math.min(r, ratio * 1.4));
    this.rose = this.ratio > ratio * 1.05 ? { ratio, cost: this.cost } : null;
    this.cost *= FIXED + (1 - FIXED) * (this.ratio / ratio) ** 2;
    this.skip = 1;
    return true;
  }
}

/** How much of what a picture shown from elsewhere can bear is asked of it: over 1 it is seen to come apart, and the world is to be drawn whole in each frame, however few there are and
 *  however coarse. `speed` and `turn`: metres and turns (radians) a second; `takes`: ms from one world to the next; `clear`: metres to what is near. Things that are near go apart by the way the
 *  camera has gone, over how far off they are; and turning, one side of the picture comes in empty: a twenty-fifth of its width is the most that nobody sees. (GitHub's Mac, 2026-12-25: a
 *  flight between Chicago's towers with their roofs in strips, a ride at Dumbo with a tenth of the picture a smear.)
 *  A fifteenth of the way to what is near is as far as its edge can go without being seen to fray, and `clear` is half that way: 0.13 (0.35 and 0.2 until films of 2026-12-26). */
export function strain(speed: number, turn: number, takes: number, clear: number): number { return Math.max(((speed * takes) / 1000 / clear) / 0.13, ((turn * takes) / 2000) / 0.045); }
/** The same for who goes by, `across` radians a second, before somebody who may stand still: what they uncover nobody has seen, and a street's breadth of it between two worlds was shreds beside a
 *  cyclist (Times Square on GitHub's Mac, a world every eighth of a second, 2026-12-26). At 1 it is a seventeenth of a radian: a car at 25 km/h five metres off, where a world takes 40 ms. */
export function bustle(across: number, takes: number): number { return (across * takes) / 1000 / 0.06; }

/** How much larger a picture has to be, each way, to be shown turned by so much (radians, sideways and upward; `kx`, `ky`: the lens, one over the tangent of half its angle) with nothing missing,
 *  and how far it may be turned then: a sixth more is the most. It is more than the angle on the side one turns to; and as everything there is nearer to the plane of the lens, it is farther from the
 *  middle above and below too: the corners had seven hundredths missing where only the sides had been thought of (2026-12-26). */
export function margin(across: number, up: number, kx: number, ky: number): { x: number; y: number; sideways: number; upward: number } {
  const bears = (k: number): number => 0.16 / k / (1 + 1.16 / (k * k)), sideways = Math.min(bears(kx), across), upward = Math.min(bears(ky), up);
  const needs = (a: number, k: number, b: number, l: number): number => (1 + a * k) / (1 - a / k) / (1 - b / l);
  return { x: needs(sideways, kx, upward, ky), y: needs(upward, ky, sideways, kx), sideways, upward };
}

/** A world is drawn from where the camera will be when it is whole (App.foresee), as far ahead as it is thought to take. A slow computer's worlds are not alike: where one is done sooner, the
 *  camera has yet a metre or two to go. Shown from behind its own place a picture has a rim missing all round (GitHub's Mac, a ride at Skógafoss, 2026-12-25: the lower third a blur); shown
 *  from before it none. So none is made whole before its time, and the last picture serves meanwhile. `lead`: metres the camera has yet to go to where the world is drawn from, `speed`: metres a
 *  second that way, `left`: seconds until it is whole, `clear`: metres that are free about the camera. `anew`: it will not get there, it has braked or turned off. */
export function due(lead: number, speed: number, left: number, clear: number): 'go' | 'wait' | 'anew' {
  const slack = 0.04 * clear;
  if (lead <= slack + Math.max(0, speed) * left) return 'go';
  // (who has all but stopped just before it has it as it is: waiting for somebody who comes no nearer, nothing would move any more)
  return lead <= speed * (left + 0.7) ? 'wait' : lead > slack * 3 ? 'anew' : 'go';
}

/** pictures a second under which a computer is too slow for the whole world in each; pixels a side from which on there is nothing left to give; seconds after a place opened in which the
 *  page is still busy with what comes in */
const ENOUGH = 40, BARE = 0.66, COMING = 15;
/** Says when to go over from Whole to Pacer: the world has as few pixels as it may, or nearly, and still comes less than forty times a second, two seconds in a row. Or it comes so
 *  seldom that Whole takes no measure of it. (While a place is still coming in, the page's own work holds up any computer, and that passes.) A computer that keeps up never hears of it. */
export class Tardy {
  private slow = 0;
  private open = 0;
  private n = 0;
  private s = 0;
  private work = 0;
  /** `sharp`: whoever asks for that is content with half as many */
  frame(dt: number, work: number, ratio: number, sharp = false): boolean {
    dt = Math.min(dt, 0.5); // (a page that was put away and comes back is late once)
    this.n++; this.s += dt; this.open += dt; this.work += work;
    if (this.s < 1) return false;
    const rate = this.n / this.s, slow = rate < (sharp ? ENOUGH / 2 : ENOUGH) && (ratio <= BARE || rate < 5) && (this.open > COMING || this.work < this.s * 600);
    this.slow = slow ? this.slow + 1 : 0;
    this.n = this.s = this.work = 0;
    return this.slow >= 2;
  }
}

/** For what is done now and then and nobody misses at once, a square of a mirror: a tenth of the page's time at most. As the sun went down in London one of six squares of polished steel was drawn
 *  anew in every eighth picture of a ride: 85 ms each on GitHub's Mac, and a hitch each time. */
export class Tenth {
  private free = 0;
  get ready(): boolean { return performance.now() >= this.free; }
  /** it was at it since then */
  spent(from: number): void { const now = performance.now(); this.free = now + 9 * (now - from); }
}

/** Tells `each` how many ms the card was at what one frame sent it: from when it could begin until it was done. `ask` after the frame's last job. */
export function cardTime(queue: { onSubmittedWorkDone(): Promise<unknown> } | undefined, each: (ms: number, shown: boolean) => void): { ask(shown: boolean): void } {
  let free = 0, waiting = 0;
  return {
    ask(shown) {
      if (!queue || waiting > 3) return;
      const from = performance.now();
      waiting++;
      queue.onSubmittedWorkDone().then(() => {
        const now = performance.now();
        waiting--;
        each(now - Math.max(from, free), shown);
        free = now;
      }, () => { waiting--; });
    },
  };
}
