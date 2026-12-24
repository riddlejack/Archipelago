// One sound, by name, for aside.ts: `caw`, `engine-diesel`, `wave`, `siren:two:435:488:0.55`. The same name and seed make the same sound.
import { call, CALLS } from './sound-birds';
import { even, rand } from './sound-sums';
import { TOWN, sirens } from './sound-town';
import { WILD } from './sound-wild';

/** Everything there is a sound for, but the sirens, which are told by their notes. */
export const NAMES = [...Object.keys(CALLS), ...Object.keys(TOWN), ...Object.keys(WILD)];

export function soundOf({ what, seed, rate }: { what: string; seed: number; rate: number }): { chans: Float32Array[]; loops: boolean } {
  const r = rand(seed);
  if (CALLS[what]) return { chans: even([call(what, rate, r)], rate, false), loops: false };
  if (what.startsWith('siren:')) return { chans: even(sirens(what, rate), rate, true), loops: true };
  const [make, loops] = TOWN[what] ?? WILD[what], chans = make(rate, r);
  return { chans: what === 'street' ? chans : even(chans, rate, loops), loops };
}
