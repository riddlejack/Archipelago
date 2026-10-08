// Sand to sea island, the worm toy: the worm's measures, shared by its body, its sand and its dust.
export const WORM = {
  /** the lip's crest, its radius (the maw is 40 m across at the lip, 36 m inside it) */
  lipR: 21.4,
  mouthR: 18,
  /** the body under its plates */
  bodyR: 19,
  /** metres of body behind the lip, and the last stretch of it that thins to the tail */
  length: 330,
  taper: 110,
  /** metres the sand is pushed down by the body where it stands in it, under the untouched sand */
  push: 3,
};

/** The body under its plates `s` metres behind the lip (before the taper): a neck under the lip, a shoulder, a long
 *  gentle thinning. */
export const coreR = (s: number) => WORM.bodyR + 1.6 * Math.exp(-(((s - 30) / 16) ** 2)) - 1.8 * Math.min(1, Math.max(0, (s - 60) / 200));
