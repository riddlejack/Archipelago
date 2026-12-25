// HOW FAR A WORLD HAS BEEN PUT UP, 0 to 1, for whoever shows it to somebody who waits (`photocopy.raised`), and when each step was done, for whoever looks for
// what the time went to: every step is a mark in the browser's own record, performance.getEntriesByName('raised: water').
//
// The shares are those of the seconds each step takes in a town. A step that a world has no need of is passed at once: the number only ever goes on.

/** what is done, in its order, and how much of the whole has been done by then */
const BY = {
  papers: 0.02, card: 0.06, ground: 0.24, water: 0.27, plants: 0.31, houses: 0.4, rocks: 0.42, life: 0.44, streets: 0.56, trimmings: 0.6, things: 0.64, sky: 0.68, ready: 0.7,
} as const;
export type Step = keyof typeof BY;

export class Raised {
  value = 0;
  done(step: Step): void {
    performance.mark(`raised: ${step}`);
    this.to(BY[step]);
  }
  /** What a step was held up by, for whoever looks. */
  static note(what: string): void { performance.mark(`raised: . ${what}`); }
  /** The first picture, `n` of `of` shaders or thereabouts: what is left after `ready`. */
  drawing(share: number): void { this.to(BY.ready + (1 - BY.ready) * Math.min(1, share) * 0.98); }
  whole(): void { performance.mark('raised: whole'); this.value = 1; }
  private to(v: number): void { this.value = Math.max(this.value, v); }
}
