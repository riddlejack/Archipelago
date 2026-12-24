// The body of a bird: spread for the air, or folded to stand or swim. Same points in the same order either way.
import * as THREE from 'three/webgpu';
import { Flesh, arc, ease, line, mix, tone, type Body, type C3, type Dress, type Slice } from './life-shape';

type P2 = readonly [number, number];
const V = THREE.Vector3, D = Math.PI / 180;
export const TRUNK = 0, NAPE = 1, WINGL = 2, WINGR = 3, FAN = 4, SHANK = 5, BEAD = 7;

/** Lengths are shares of the whole bird, bill to tail; radii too. */
export interface Bird {
  bill: { len: number; r: number; hook: number; flat?: number }; head: number; neck: { len: number; r: number; /** its length when the bird stands */ stand: number };
  body: P2; tail: { len: number; root: number; tip: number; /** above 0 forked, below 0 wedged */ fork: number };
  /** wing: tip to tip, chord at the shoulder and the wrist, the wrist's place along it, how far forward it is held, the hand's sweep */
  wing: { span: number; root: number; wrist: number; at: number; fore: number; sweep: number; /** how the hand's feathers lie: longest at this share of the way out, and how far they part */ long: number; open: number; blunt: number };
  /** gliding: angle of arm and hand above level; flapping: how far, how often a second, and how much of its time */
  fly: { arm: number; hand: number; beat: number; hz: number; share: number; speed: number };
  /** standing: the back's slope, the neck's, the legs' length and how thick; `past` how far wingtips cross beyond the tail */
  stand: { lean: number; neck: number; leg: number; thick: number; past: number }; /** how much of it sits under the water */ draught?: number; trail?: number;
  webbed?: boolean; spread?: number;
}
const GULL: Bird = {
  bill: { len: .10, r: .020, hook: .25 }, head: .062, neck: { len: .06, r: .052, stand: .08 }, body: [.44, .098], tail: { len: .22, root: .045, tip: .10, fork: -.02 },
  wing: { span: 2.32, root: .25, wrist: .235, at: .43, fore: .10, sweep: 16, long: .94, open: .1, blunt: .1 }, fly: { arm: 14, hand: -7, beat: 30, hz: 2.7, share: .50, speed: 9 }, stand: { lean: 4, neck: 66, leg: .135, thick: .010, past: .06 }, draught: .35, webbed: true,
};
const EAGLE: Bird = {
  bill: { len: .058, r: .024, hook: 1 }, head: .058, neck: { len: .04, r: .062, stand: .05 }, body: [.44, .112], tail: { len: .29, root: .05, tip: .155, fork: -.06 },
  wing: { span: 2.42, root: .36, wrist: .37, at: .40, fore: .055, sweep: 4, long: .72, open: 1, blunt: .55 }, fly: { arm: 4, hand: 3, beat: 26, hz: 2.0, share: .10, speed: 11 }, stand: { lean: 56, neck: 80, leg: .10, thick: .017, past: -.05 },
};
const CROW: Bird = {
  bill: { len: .095, r: .024, hook: .3 }, head: .066, neck: { len: .05, r: .058, stand: .06 }, body: [.42, .105], tail: { len: .29, root: .05, tip: .12, fork: -.04 },
  wing: { span: 2.02, root: .33, wrist: .33, at: .39, fore: .07, sweep: 8, long: .70, open: .75, blunt: .5 }, fly: { arm: 5, hand: 2, beat: 34, hz: 3.4, share: .80, speed: 10 }, stand: { lean: 20, neck: 62, leg: .15, thick: .012, past: -.09 },
};
const DUCK: Bird = {
  bill: { len: .088, r: .022, hook: 0, flat: 1.5 }, head: .062, neck: { len: .10, r: .046, stand: .13 }, body: [.50, .128], tail: { len: .13, root: .05, tip: .055, fork: -.05 },
  wing: { span: 1.55, root: .22, wrist: .20, at: .42, fore: .07, sweep: 14, long: .92, open: .1, blunt: .15 }, fly: { arm: 6, hand: 0, beat: 40, hz: 7, share: 1, speed: 16 }, stand: { lean: 3, neck: 84, leg: .08, thick: .013, past: -.11 }, draught: .42, webbed: true,
};
const HERON: Bird = {
  bill: { len: .135, r: .015, hook: 0 }, head: .036, neck: { len: .10, r: .036, stand: .40 }, body: [.36, .080], tail: { len: .13, root: .035, tip: .06, fork: 0 },
  wing: { span: 1.92, root: .33, wrist: .33, at: .43, fore: .08, sweep: 4, long: .66, open: .45, blunt: .5 }, fly: { arm: 10, hand: -8, beat: 30, hz: 2.1, share: .9, speed: 9 }, stand: { lean: 28, neck: 100, leg: .40, thick: .010, past: -.12 }, trail: .22,
};
const FORMS: Record<string, Bird> = {
  gull: GULL,
  tern: { ...GULL, bill: { len: .115, r: .014, hook: 0 }, head: .050, neck: { len: .05, r: .042, stand: .06 }, body: [.38, .076], tail: { len: .32, root: .035, tip: .085, fork: .13 }, wing: { ...GULL.wing, span: 2.38, root: .19, wrist: .18, at: .40, sweep: 24, open: 0 }, fly: { arm: 10, hand: -4, beat: 36, hz: 2.9, share: .85, speed: 8 }, stand: { ...GULL.stand, leg: .06, past: .06 } },
  gannet: { ...GULL, bill: { len: .11, r: .022, hook: 0 }, tail: { len: .20, root: .04, tip: .05, fork: -.09 }, wing: { ...GULL.wing, span: 1.95, root: .20, wrist: .18, sweep: 18 }, fly: { arm: 6, hand: -4, beat: 26, hz: 2.5, share: .45, speed: 14 } },
  eagle: EAGLE,
  hawk: { ...EAGLE, bill: { len: .045, r: .020, hook: 1 }, wing: { ...EAGLE.wing, span: 2.35, root: .36, wrist: .35, open: .7 }, tail: { len: .30, root: .05, tip: .17, fork: 0 }, fly: { arm: 7, hand: 4, beat: 30, hz: 3.0, share: .12, speed: 9 } },
  osprey: { ...EAGLE, bill: { len: .045, r: .018, hook: 1 }, body: [.42, .092], wing: { ...EAGLE.wing, span: 2.65, root: .28, wrist: .27, at: .44, fore: .12, sweep: 15, long: .80, open: .55 }, tail: { len: .28, root: .045, tip: .13, fork: 0 }, fly: { arm: 13, hand: -9, beat: 28, hz: 2.4, share: .35, speed: 9 } },
  kite: { ...EAGLE, bill: { len: .045, r: .018, hook: 1 }, body: [.38, .086], wing: { ...EAGLE.wing, span: 2.6, root: .29, wrist: .29, at: .42, fore: .10, sweep: 12, open: .8 }, tail: { len: .40, root: .045, tip: .16, fork: .07 }, fly: { arm: 7, hand: -4, beat: 28, hz: 2.4, share: .15, speed: 8 } },
  vulture: { ...EAGLE, bill: { len: .055, r: .020, hook: .8 }, head: .042, neck: { len: .035, r: .042, stand: .12 }, body: [.52, .125], wing: { ...EAGLE.wing, span: 2.60, root: .42, wrist: .42, long: .66, open: 1.1, blunt: .7 }, tail: { len: .22, root: .05, tip: .12, fork: -.05 }, fly: { arm: 9, hand: 8, beat: 24, hz: 1.7, share: .03, speed: 12 }, stand: { ...EAGLE.stand, lean: 42 } },
  stork: { ...HERON, bill: { len: .18, r: .017, hook: 0 }, neck: { len: .22, r: .036, stand: .24 }, wing: { ...EAGLE.wing, span: 1.95, root: .31, wrist: .31, open: 1 }, fly: { arm: 5, hand: 3, beat: 28, hz: 2.0, share: .10, speed: 11 }, stand: { lean: 24, neck: 88, leg: .40, thick: .010, past: .02 }, trail: .20 },
  frigate: { ...GULL, bill: { len: .11, r: .014, hook: 1 }, head: .042, neck: { len: .05, r: .038, stand: .07 }, body: [.36, .066], tail: { len: .40, root: .030, tip: .11, fork: .20 }, wing: { span: 2.40, root: .20, wrist: .20, at: .42, fore: .17, sweep: 30, long: .97, open: 0, blunt: 0 }, fly: { arm: 13, hand: -8, beat: 24, hz: 1.9, share: .05, speed: 10 } },
  pelican: { ...GULL, bill: { len: .26, r: .026, hook: .2 }, head: .050, neck: { len: .08, r: .056, stand: .26 }, body: [.42, .110], tail: { len: .12, root: .05, tip: .08, fork: 0 }, wing: { ...EAGLE.wing, span: 1.75, root: .24, wrist: .24, at: .46, fore: .06, sweep: 6, open: .6 }, fly: { arm: 8, hand: -5, beat: 26, hz: 2.0, share: .35, speed: 11 }, stand: { lean: 18, neck: 92, leg: .10, thick: .016, past: 0 } },
  swift: { ...GULL, bill: { len: .025, r: .014, hook: 0 }, head: .070, neck: { len: .03, r: .070, stand: .03 }, body: [.50, .078], tail: { len: .28, root: .035, tip: .055, fork: .07 }, wing: { span: 2.45, root: .19, wrist: .185, at: .20, fore: .06, sweep: 30, long: 1, open: 0, blunt: 0 }, fly: { arm: 2, hand: -6, beat: 38, hz: 8, share: .55, speed: 17 } },
  swallow: { ...GULL, bill: { len: .035, r: .014, hook: 0 }, head: .068, neck: { len: .03, r: .066, stand: .03 }, body: [.38, .078], tail: { len: .44, root: .032, tip: .075, fork: .24 }, wing: { span: 1.85, root: .22, wrist: .20, at: .30, fore: .06, sweep: 22, long: .97, open: 0, blunt: .1 }, fly: { arm: 2, hand: -4, beat: 40, hz: 6, share: .65, speed: 11 }, stand: { lean: 26, neck: 50, leg: .05, thick: .010, past: .02 } },
  starling: { ...CROW, bill: { len: .12, r: .016, hook: 0 }, head: .072, body: [.46, .115], tail: { len: .20, root: .05, tip: .075, fork: 0 }, wing: { span: 1.78, root: .28, wrist: .24, at: .36, fore: .06, sweep: 16, long: .90, open: .1, blunt: .2 }, fly: { arm: 3, hand: 0, beat: 42, hz: 8, share: .75, speed: 14 }, stand: { lean: 24, neck: 58, leg: .14, thick: .012, past: -.08 } },
  crow: CROW,
  finch: { ...CROW, bill: { len: .075, r: .030, hook: .2 }, head: .098, neck: { len: .03, r: .086, stand: .03 }, body: [.46, .135], tail: { len: .33, root: .045, tip: .085, fork: .02 }, wing: { span: 1.55, root: .27, wrist: .23, at: .36, fore: .06, sweep: 14, long: .86, open: .15, blunt: .3 },
    fly: { arm: 3, hand: 0, beat: 44, hz: 9, share: .7, speed: 10 }, stand: { lean: 30, neck: 58, leg: .11, thick: .011, past: -.20 } },
  thrush: { ...CROW, bill: { len: .090, r: .018, hook: .1 }, head: .076, neck: { len: .04, r: .066, stand: .04 }, body: [.44, .118], tail: { len: .36, root: .045, tip: .080, fork: 0 }, wing: { span: 1.48, root: .27, wrist: .23, at: .36, fore: .06, sweep: 12, long: .82, open: .2, blunt: .3 },
    fly: { arm: 3, hand: 0, beat: 42, hz: 7, share: .8, speed: 11 }, stand: { lean: 26, neck: 66, leg: .16, thick: .011, past: -.22 } },
  wagtail: { ...CROW, bill: { len: .072, r: .013, hook: 0 }, head: .066, neck: { len: .03, r: .056, stand: .04 }, body: [.36, .088], tail: { len: .48, root: .030, tip: .045, fork: .01 }, wing: { span: 1.42, root: .23, wrist: .20, at: .36, fore: .06, sweep: 14, long: .84, open: .1, blunt: .25 },
    fly: { arm: 3, hand: 0, beat: 44, hz: 8, share: .55, speed: 10 }, stand: { lean: 8, neck: 62, leg: .13, thick: .008, past: -.33 } },
  dove: { ...CROW, bill: { len: .050, r: .012, hook: .2 }, head: .050, neck: { len: .05, r: .048, stand: .07 }, body: [.40, .108], tail: { len: .40, root: .045, tip: .095, fork: -.03 }, wing: { span: 1.66, root: .29, wrist: .25, at: .36, fore: .08, sweep: 16, long: .92, open: .15, blunt: .15 }, fly: { arm: 6, hand: 0, beat: 46, hz: 6, share: .85, speed: 13 }, stand: { lean: 12, neck: 78, leg: .065, thick: .010, past: -.16 } },
  kingfisher: { ...CROW, bill: { len: .17, r: .030, hook: 0 }, head: .105, neck: { len: .02, r: .088, stand: .03 }, body: [.40, .120], tail: { len: .27, root: .045, tip: .085, fork: 0 }, wing: { ...CROW.wing, span: 1.45, open: .2 }, stand: { lean: 46, neck: 74, leg: .05, thick: .013, past: -.12 } },
  magpie: { ...CROW, bill: { len: .070, r: .018, hook: .2 }, head: .050, body: [.30, .078], neck: { len: .04, r: .046, stand: .05 }, tail: { len: .54, root: .035, tip: .055, fork: -.20 }, wing: { ...CROW.wing, span: 1.25, root: .23, wrist: .24 }, stand: { lean: 16, neck: 60, leg: .11, thick: .009, past: -.36 } },
  pigeon: { ...CROW, bill: { len: .055, r: .013, hook: .2 }, head: .056, neck: { len: .06, r: .054, stand: .08 }, body: [.46, .125], tail: { len: .27, root: .05, tip: .12, fork: 0 }, wing: { span: 2.0, root: .32, wrist: .28, at: .36, fore: .08, sweep: 16, long: .92, open: .15, blunt: .15 }, fly: { arm: 6, hand: 0, beat: 46, hz: 6, share: .88, speed: 14 }, stand: { lean: 14, neck: 76, leg: .075, thick: .012, past: -.04 } },
  duck: DUCK,
  merganser: { ...DUCK, bill: { len: .090, r: .012, hook: .5 }, head: .054, neck: { len: .12, r: .038, stand: .12 }, body: [.54, .104], stand: { ...DUCK.stand, neck: 74 }, draught: .50 },
  coot: { ...DUCK, bill: { len: .075, r: .018, hook: 0 }, head: .064, neck: { len: .08, r: .046, stand: .11 }, body: [.52, .150], tail: { len: .08, root: .05, tip: .04, fork: 0 }, draught: .40 },
  ostrich: { ...HERON, bill: { len: .070, r: .020, hook: .1, flat: 1.3 }, head: .042, neck: { len: .50, r: .034, stand: .62 }, body: [.62, .215], tail: { len: .20, root: .07, tip: .10, fork: -.05 }, wing: { ...HERON.wing, span: 1.0, root: .30, wrist: .26, fore: 0 }, stand: { lean: 4, neck: 96, leg: .62, thick: .026, past: 0 }, trail: 0 },
  goose: { ...DUCK, bill: { len: .066, r: .021, hook: 0, flat: 1.2 }, head: .044, neck: { len: .26, r: .032, stand: .28 }, body: [.44, .112], wing: { span: 1.85, root: .25, wrist: .25, at: .42, fore: .07, sweep: 10, long: .86, open: .4, blunt: .25 }, fly: { arm: 7, hand: -2, beat: 32, hz: 3.4, share: 1, speed: 16 }, stand: { lean: 10, neck: 92, leg: .12, thick: .014, past: 0 } },
  swan: { ...DUCK, bill: { len: .070, r: .019, hook: 0, flat: 1.2 }, head: .034, neck: { len: .40, r: .027, stand: .48 }, body: [.42, .118], tail: { len: .09, root: .05, tip: .035, fork: -.06 }, wing: { span: 1.55, root: .24, wrist: .23, at: .42, fore: .06, sweep: 8, long: .84, open: .35, blunt: .25 }, fly: { arm: 7, hand: -2, beat: 30, hz: 2.9, share: 1, speed: 16 }, stand: { lean: 2, neck: 108, leg: .10, thick: .014, past: -.16 }, draught: .36 },
  heron: HERON,
  flamingo: { ...HERON, bill: { len: .085, r: .021, hook: 1.6 }, head: .032, neck: { len: .34, r: .020, stand: .52 }, body: [.30, .076], tail: { len: .06, root: .03, tip: .03, fork: 0 }, stand: { lean: 8, neck: 104, leg: .58, thick: .0075, past: 0 }, trail: .34 },
  ibis: { ...HERON, bill: { len: .21, r: .012, hook: 1.4 }, neck: { len: .16, r: .030, stand: .18 }, body: [.38, .090], wing: { ...HERON.wing, span: 1.65 }, fly: { arm: 5, hand: -2, beat: 32, hz: 4, share: .8, speed: 11 }, stand: { lean: 14, neck: 80, leg: .24, thick: .010, past: 0 }, trail: .06 },
  wader: { ...GULL, bill: { len: .19, r: .013, hook: 0 }, head: .056, body: [.44, .105], tail: { len: .15, root: .05, tip: .06, fork: 0 }, stand: { lean: 6, neck: 66, leg: .17, thick: .012, past: 0 } },
  plover: { ...GULL, bill: { len: .085, r: .014, hook: 0 }, head: .062, body: [.46, .112], tail: { len: .17, root: .05, tip: .07, fork: 0 }, stand: { lean: 14, neck: 72, leg: .20, thick: .012, past: 0 } },
  nightheron: { ...HERON, bill: { len: .12, r: .018, hook: 0 }, head: .056, neck: { len: .10, r: .056, stand: .10 }, body: [.44, .118], stand: { lean: 40, neck: 74, leg: .20, thick: .012, past: 0 } },
  auk: { ...DUCK, bill: { len: .125, r: .044, hook: .35 }, head: .088, neck: { len: .03, r: .080, stand: .04 }, body: [.52, .140], tail: { len: .10, root: .05, tip: .05, fork: -.05 }, wing: { ...DUCK.wing, span: 1.75, root: .20, wrist: .18 }, fly: { arm: 4, hand: 0, beat: 46, hz: 9, share: 1, speed: 17 }, stand: { lean: 62, neck: 86, leg: .07, thick: .018, past: -.1 } },
  cormorant: { ...DUCK, bill: { len: .085, r: .013, hook: 1 }, head: .038, neck: { len: .20, r: .036, stand: .24 }, body: [.42, .092], tail: { len: .22, root: .04, tip: .065, fork: -.05 }, wing: { ...CROW.wing, span: 1.60, root: .24, wrist: .24, open: .3 }, stand: { lean: 52, neck: 96, leg: .07, thick: .016, past: -.1 }, draught: .60 },
  parrot: { ...CROW, bill: { len: .040, r: .030, hook: 2.2 }, head: .052, neck: { len: .03, r: .050, stand: .04 }, body: [.32, .072], tail: { len: .58, root: .030, tip: .030, fork: -.36 }, wing: { span: 1.18, root: .22, wrist: .20, at: .36, fore: .06, sweep: 14, long: .88, open: .2, blunt: .15 }, fly: { arm: 3, hand: -6, beat: 34, hz: 4.6, share: .95, speed: 13 }, stand: { lean: 50, neck: 74, leg: .05, thick: .014, past: -.4 } },
  // the bill of a toucan is a third of the bird, deep, and bent only at its tip
  toucan: { ...CROW, bill: { len: .27, r: .052, hook: .55 }, head: .070, neck: { len: .04, r: .064, stand: .05 }, body: [.36, .100], tail: { len: .27, root: .04, tip: .075, fork: -.02 }, wing: { ...CROW.wing, span: 1.15, blunt: .5 }, stand: { lean: 44, neck: 70, leg: .07, thick: .013, past: -.20 } },
  hornbill: { ...CROW, bill: { len: .19, r: .042, hook: .95 }, head: .052, neck: { len: .09, r: .046, stand: .10 }, body: [.34, .088], tail: { len: .36, root: .04, tip: .085, fork: -.03 }, wing: { ...CROW.wing, span: 1.35, blunt: .5 }, stand: { lean: 40, neck: 74, leg: .06, thick: .013, past: -.26 } },
  beeeater: { ...CROW, bill: { len: .135, r: .015, hook: .7 }, head: .066, neck: { len: .03, r: .058, stand: .03 }, body: [.36, .088], tail: { len: .44, root: .035, tip: .050, fork: -.10 }, wing: { span: 1.60, root: .24, wrist: .21, at: .34, fore: .06, sweep: 20, long: .95, open: .05, blunt: .1 }, stand: { lean: 50, neck: 72, leg: .035, thick: .011, past: -.22 } },
  owl: { ...EAGLE, bill: { len: .022, r: .018, hook: 1.4 }, head: .128, neck: { len: .02, r: .122, stand: .02 }, body: [.52, .150], tail: { len: .22, root: .06, tip: .11, fork: 0 }, wing: { ...EAGLE.wing, span: 2.4, blunt: .7 }, stand: { lean: 72, neck: 90, leg: .05, thick: .022, past: -.02 } },
  cockatoo: { ...CROW, bill: { len: .045, r: .034, hook: 2.2 }, head: .076, neck: { len: .03, r: .070, stand: .05 }, body: [.44, .110], tail: { len: .30, root: .05, tip: .085, fork: -.03 }, wing: { ...CROW.wing, span: 1.95, open: .35, blunt: .5 }, fly: { arm: 4, hand: -4, beat: 36, hz: 4.2, share: .85, speed: 11 }, stand: { lean: 30, neck: 74, leg: .08, thick: .016, past: -.06 } },
  grouse: { ...CROW, bill: { len: .040, r: .017, hook: .6 }, head: .056, neck: { len: .05, r: .052, stand: .10 }, body: [.60, .165], tail: { len: .17, root: .06, tip: .07, fork: 0 }, wing: { ...CROW.wing, span: 1.6 }, stand: { lean: 10, neck: 78, leg: .11, thick: .017, past: -.12 } },
  penguin: { ...DUCK, bill: { len: .060, r: .017, hook: .3 }, head: .070, neck: { len: .05, r: .078, stand: .07 }, body: [.66, .135], tail: { len: .10, root: .04, tip: .02, fork: -.05 }, stand: { lean: 84, neck: 88, leg: .035, thick: .024, past: -.3 } },
};
export const birdForm = (name: string): Bird => FORMS[name] ?? CROW;
export const longLegged = (name: string) => birdForm(name).stand.leg > .2;

/** rings and sides of the trunk; rows along the arm and round it; the hand's feathers and their rows */
export interface BirdNet { trunk: P2; bill: P2; arm: P2; quills: number; rows: number; fan: P2; shank: number; toes: number; bead: number }
export const FINE_BIRD: BirdNet = { trunk: [22, 12], bill: [5, 6], arm: [9, 10], quills: 10, rows: 4, fan: [3, 6], shank: 5, toes: 3, bead: 1 };
export const PLAIN_BIRD: BirdNet = { trunk: [9, 6], bill: [2, 3], arm: [3, 4], quills: 5, rows: 2, fan: [1, 2], shank: 3, toes: 0, bead: 0 };

export function growBird(form: string, c: Dress, folded: boolean, net: BirdNet): Body {
  const B = birdForm(form), f = new Flesh(), across = (n: number) => Array.from({ length: n }, (_, i) => i / (n - 1));
  // the trunk's spine, laid out straight: rump, body, neck, head
  const neckLen = folded ? B.neck.stand : B.neck.len, [bl, br] = B.body, hr = B.head, L = bl + neckLen + hr * 1.9, hs = 1 - (hr * 1.9) / L, ns = bl / L;
  const cons: P2[] = [[0, .012], [.05 * ns, br * .34], [.18 * ns, br * .66], [.42 * ns, br * .97], [.62 * ns, br], [.84 * ns, br * .82], [ns, Math.max(B.neck.r * 1.18, br * .52)]];
  if (neckLen > .16) cons.push([mix(ns, hs, .30), B.neck.r * 1.02], [mix(ns, hs, .75), B.neck.r * .92]);
  cons.push([hs, Math.min(B.neck.r, hr * .95)], [mix(hs, 1, .28), hr * .96], [mix(hs, 1, .55), hr], [mix(hs, 1, .82), hr * .74], [1, hr * .36]);
  const girth = line(cons), S = B.stand, lean = folded ? S.lean * D : 0, up = folded ? S.neck * D : 0;
  // which way the spine runs along it
  const way = (s: number) => (folded ? mix(mix(lean, up, ease(ns * .80, mix(ns, hs, neckLen > .16 ? .35 : .9), s)), -3 * D, ease(mix(ns, hs, neckLen > .16 ? .72 : .5), mix(hs, 1, .42), s)) : neckLen > .2 || !B.trail ? 0 : 0);
  const N = 90, path: { x: number; y: number }[] = [{ x: 0, y: 0 }];
  for (let i = 0; i < N; i++) { const a = way((i + .5) / N); path.push({ x: path[i].x + (Math.cos(a) * L) / N, y: path[i].y + (Math.sin(a) * L) / N }); }
  const on = (s: number) => { const q = Math.min(N - 1e-6, Math.max(0, s * N)), i = Math.floor(q), t = q - i; return { x: mix(path[i].x, path[i + 1].x, t), y: mix(path[i].y, path[i + 1].y, t), a: way(s) }; };
  // where the middle of the body stands over its feet, and how high
  const legLen = S.leg, mid = on(ns * (folded && S.lean > 40 ? .42 : .52)), floor = folded ? legLen + br * .95 : 0, ox = -mid.x, oy = (folded ? floor : 0) - mid.y;
  const at = (s: number, up = 0) => { const q = on(s); return { x: q.x + ox - Math.sin(q.a) * up, y: q.y + oy + Math.cos(q.a) * up, a: q.a }; };

  const rings = across(net.trunk[0]).map((q) => { const e = q < ns * 1.05 ? q : q; return e; });
  // more rings where the head turns into the face
  const spots = rings.map((q) => (q < .5 ? q * (ns / .5) * .96 : mix(ns * .96, 1, (q - .5) / .5)));
  const T: Slice[] = spots.map((s) => { const q = at(s), r = girth(s), inBody = ease(ns, ns * .6, s); return { x: q.x, y: q.y, a: q.a, w: r * mix(1, B.draught ? 1.14 : 1.04, inBody), up: r * mix(1, .92, inBody), dn: r * mix(1, B.draught && folded ? .95 : 1.02, inBody) }; });
  f.loft([{ ...T[0], x: T[0].x - .006, w: .001, up: .001, dn: .001 }, ...T, { ...T[T.length - 1], x: T[T.length - 1].x + .010, w: .001, up: .001, dn: .001 }], net.trunk[1], TRUNK, 1);
  const total = net.trunk[0] + 1;
  for (const p of f.pts) { const i = Math.round(p.t * total); p.t = i === 0 ? 0 : i === total ? 1 : spots[i - 1]; if (p.t > ns) { p.part = NAPE; } }

  // bill, hooked by bending down toward its tip
  const face = at(1), b = B.bill;
  f.loft(across(net.bill[0]).map((t): Slice => { const [x, y, a] = arc(b.len, face.a - .04, face.a - .04 - b.hook * .75, t), r = b.r * (t > .99 ? .12 : 1 - t * (b.flat ? .25 : .72)); return { x: face.x - .012 + x, y: face.y - hr * .08 + y, a, w: r * (b.flat ?? .8) * (b.flat ? 1 + t * .25 : 1), up: r * (b.flat ? 1 - t * .5 : 1), dn: r * (b.hook > 1.5 ? 1.5 : b.flat ? .8 : 1) }; }), net.bill[1], NAPE, 1, 9);
  // eyes
  if (net.bead) for (const s of [-1, 1]) {
    if (form === 'owl') { // both look ahead, out of a flat face
      const e = at(mix(hs, 1, .90), hr * .20), r = hr * .25;
      f.tube([-1, -.3, .5, 1].map((k) => new V(e.x - r * .15 + r * .7 * k, e.y, s * hr * .36)), (t) => r * Math.sqrt(Math.max(.001, 1 - (t * 2 - 1) ** 2)), 6, BEAD, s);
      continue;
    }
    const e = at(mix(hs, 1, .64), hr * .22), r = hr * .19;
    f.tube([-1, -.3, .5, 1].map((k) => new V(e.x, e.y, s * hr * .86 + s * r * .7 * k)), (t) => r * Math.sqrt(Math.max(.001, 1 - (t * 2 - 1) ** 2)), 6, BEAD, s);
  }

  // tail: a fan of feathers, shut when the bird stands
  const rump = at(.05 * ns, 0), tl = B.tail, shut = folded ? .42 : 1, ta = folded ? lean : 0;
  f.sheet(net.fan[0], net.fan[1], (r, q) => {
    const k = q * 2 - 1, len = tl.len * (1 + (tl.fork > 0 ? tl.fork * 1.9 * (Math.abs(k) ** 1.6 - .5) : tl.fork * 2.2 * Math.abs(k) ** 1.5) / Math.max(.3, tl.len * 2.2)), w = mix(tl.root, Math.max(tl.tip * shut, .02), r ** .8) * k;
    const x = .05 - (len + .10) * r, y = -Math.abs(k) * w * .10 - (folded ? 0 : .01 * r);
    return [rump.x + Math.cos(ta) * x - Math.sin(ta) * y, rump.y + girth(.05 * ns) * .35 + Math.sin(ta) * x + Math.cos(ta) * y, w];
  }, FAN);
  for (const p of f.pts) if (p.part === FAN && p.n.y < 0) p.n.negate();

  // wings
  const W = B.wing, sho = at(ns * .80, br * .30), half = W.span / 2 - br * .7, wr = half * W.at, bone = half * .20, flip = form === 'penguin';
  const [rows, seg] = net.arm;
  for (const s of [-1, 1]) {
    const part = s < 0 ? WINGL : WINGR, from = f.pts.length;
    // the arm: an aerofoil from the shoulder past the wrist, or the same skin wrapped round the bird's side
    const lead = line([[0, .02], [W.at, W.fore + .02], [W.at + .2, W.fore * .8], [1, -.1]]), sl: Slice[] = [];
    for (let i = 0; i <= rows; i++) sl.push({ x: 0, y: 0, a: 0, w: 1, up: 1, dn: 1 });
    f.loft(sl, seg, part, 1, s);
    const under: number[] = [];
    for (let i = 0; i <= rows; i++) for (let k = 0; k < seg; k++) {
      const p = f.pts[from + i * seg + k], q = i / rows, ang = ((k + .5) / seg) * Math.PI * 2, cx = Math.cos(ang), sy = Math.sin(ang);
      const along = (1 - cx) / 2; // 0 at the leading edge, 1 at the trailing one
      if (folded) {
        // shoulder to rump along the flank, widest a third of the way, pointed behind; the lens has an outer and an inner face
        const u = mix(.88, -.02, q), body = at(ns * u), g = girth(ns * u), wide = Math.sin(Math.PI * Math.min(.97, .10 + .90 * q) ** .72) ** .6 * (flip ? .42 : 1), hi = (flip ? .30 : .92) , lo = flip ? -.30 : -.42;
        const phi = mix(mix(.3, hi, wide), mix(.2, lo, wide), along), off = (sy > 0 ? 1.075 + .05 * Math.sin(Math.PI * along) : .93), shrink = mix(1, .9, q), wing = Math.max(g, br * mix(.86, .60, q)) * off * shrink;
        p.p.set(body.x - Math.sin(body.a) * wing * Math.sin(phi * 1.4), body.y + Math.cos(body.a) * wing * Math.sin(phi * 1.4), s * wing * Math.cos(phi * 1.4) * (B.draught ? 1.13 : 1.05));
        if (flip) { p.p.z = s * (g * 1.02 + .012 + (sy > 0 ? .012 : -.006) + q * .03); }
        p.local[0] = q; p.v = sy; p.side = along;
      } else {
        const r = q * (wr + bone), e = r / half, chord = mix(W.root, W.wrist, Math.min(1, r / wr)) * mix(1, .62, ease(wr, wr + bone, r)), thick = mix(.052, .020, q) * (.5 + br * 5), foil = Math.sin(Math.PI * along ** .55) * (sy > 0 ? 1 : .28);
        const x = lead(e) - along * chord, y = (sy > 0 ? 1 : -1) * thick * foil * .5 + .10 * chord * Math.sin(Math.PI * Math.min(1, along * 1.1)) * .6 - along * chord * .05;
        p.p.set(sho.x + x, sho.y + y, s * (sho2(br) + r));
        p.local[0] = x; p.local[1] = y; p.local[2] = r; p.v = sy; p.side = along;
      }
      p.t = q; p.local[3] = i === rows ? 1 : 0;
      under.push(from + i * seg + k);
    }
    reface(f, from, part, rows + 1, seg, s);
    // the hand's feathers, each its own blade, inmost first
    const wrist = { x: lead(W.at) - .02, r: wr };
    for (let i = 0; i < net.quills; i++) {
      const u = net.quills > 1 ? i / (net.quills - 1) : 0, wideAt = (net.quills > 6 ? 1 : 1.9) * mix(.052, .038, u) * (.55 + W.root * 1.4);
      const a = mix(8, 86 - W.sweep - 6 * W.open, u ** (.86 - .10 * W.open)) * D, reach = half - wr;
      // the inmost ends where the arm's own feathers do; from there they lengthen to a point, or to a rounded hand
      const grow = mix(u ** 1.2, u < W.long ? ease(-.15, W.long, u) : 1 - .30 * ((u - W.long) / (1.001 - W.long)) ** 2, W.blunt), long = mix(W.wrist * .80, reach - bone * .72, grow);
      f.sheet(net.rows, 1, (r, q) => {
        const k = q * 2 - 1;
        if (folded) {
          // stacked on the lower back, tips crossing over the tail
          const past = S.past + tl.len * .82, base = at(ns * mix(.34, .16, u)), g = girth(ns * mix(.34, .16, u)), len = (ns * mix(.34, .16, u)) * L + past * mix(.42, 1, u), run = r * len, fall = mix(.86, .30, r);
          const z = s * (mix(g * .86, br * .13, r ** .8) + .004 * u), h = mix(g * .62, girth(.05 * ns) * .5 + .012, r) + .004 * i / net.quills + k * -.022 * (1 - r * .8) * fall;
          if (flip) return [base.x, base.y, s * g * .5];
          return [base.x - Math.cos(lean) * run - Math.sin(lean) * h, base.y - Math.sin(lean) * run + Math.cos(lean) * h, z + s * k * -.010];
        }
        const cut = W.open > .3 ? mix(1, .52, ease(.35, .60, r) * u) : 1, w = wideAt * k * (r > .99 ? mix(.62, .20, Math.min(1, W.open * 1.6)) : mix(.8, 1.12, Math.min(1, r / .6))) * cut, l = long * r;
        const bx = wrist.x - .012 - (1 - u) * W.wrist * .22, br2 = wrist.r + bone * u, dx = -Math.cos(a), dr = Math.sin(a), curl = W.open * .10 * r * r * long * u;
        return [sho.x + bx + dx * l + dr * w, sho.y + .004 - .0022 * i + curl, s * (sho2(br) + br2 + dr * l - dx * w)];
      }, part, s);
      const n = (net.rows + 1) * 2;
      for (let q = f.pts.length - n; q < f.pts.length; q++) {
        const p = f.pts[q];
        p.local[3] = 2 + u; p.side = 2 + p.t; p.v = 1;
        if (!folded) { p.local[0] = p.p.x - sho.x; p.local[1] = p.p.y - sho.y; p.local[2] = Math.abs(p.p.z) - sho2(br); }
        if (p.n.y < 0 && !folded) p.n.negate();
        if (folded && p.n.z * s < 0) p.n.negate();
      }
    }
  }

  // legs: under the bird, or drawn up, or trailed behind by birds whose legs are long
  const trail = !folded && B.trail ? B.trail : 0;
  for (const s of [-1, 1]) {
    const hip = { x: 0, y: folded ? floor - br * .55 : -br * .5 }, z = s * br * .42, p: THREE.Vector3[] = [], rs: number[] = [], k = S.thick;
    if (folded) {
      const knee = Math.max(.012, legLen * .52);
      for (const [x, y, r] of [[.0, hip.y, k * 3.4], [-.01, legLen * .98, k * 2.6], [-.018, mix(knee, legLen, .35), k * 1.05], [-.022, knee, k * 1.12], [-.006, knee * .4, k * .9], [.0, .006, k * .95]] as const) { p.push(new V(x, y, z)); rs.push(r); }
    } else for (const q of [0, .2, .45, .7, .9, 1]) { p.push(new V(trail ? rump.x + .05 - q * (tl.len + trail) : 0, trail ? -br * .35 * (1 - q) - .005 : -br * .3, trail ? s * .012 : z * .4)); rs.push(trail ? k * 1.1 : 0); }
    f.tube(p, (t) => rs[Math.round(t * 5)], net.shank, SHANK, s);
    for (let i = 0; i < net.toes; i++) {
      const a = (i - 1) * .62, len = Math.min(.10, .05 + legLen * .16) * (i === 1 ? 1.1 : .92), o = folded ? new V(.0, .008, z) : p[5];
      f.sheet(1, 1, (r, q) => (folded ? [o.x + Math.cos(a) * len * r - .008, .007 - r * .004, o.z + Math.sin(a) * len * r + (q * 2 - 1) * k * (B.webbed && r > .5 ? 2.6 : 1.1)] : [o.x, o.y, o.z]), SHANK, s);
    }
  }
  for (const p of f.pts) if (p.part === NAPE) p.local[3] = p.side === 9 ? 1 : ease(ns, mix(hs, 1, .2), p.t); else if (p.part === BEAD) p.local[3] = 1;
  paintBird(f, B, c, form, { ns, hs });
  // pecking takes the neck down until the bill meets the ground
  const nk = at(ns * .94), bow = S.leg > .2 ? .25 : .62;
  return { flesh: f, facts: [
    sho.x, sho.y, sho2(br), wr, B.fly.arm * D, B.fly.hand * D, B.fly.beat * D, B.fly.hz, B.fly.share, W.fore, nk.x, nk.y,
    S.lean > 40 ? .8 : 1.35, floor - br * .95 + (B.draught ?? .3) * br * 1.95, 0, 0, 0, floor, bow, 0,
  ] };
}
const sho2 = (br: number) => br * .62;

/** Work the arm's normals out again once its points have been moved. */
function reface(f: Flesh, from: number, part: number, rings: number, seg: number, s: number): void {
  const P = f.pts, a = new V(), b = new V(), n = new V();
  for (let i = 0; i < rings; i++) for (let k = 0; k < seg; k++) {
    const q = P[from + i * seg + k], l = P[from + i * seg + ((k + seg - 1) % seg)].p, r = P[from + i * seg + ((k + 1) % seg)].p, u = P[from + Math.max(0, i - 1) * seg + k].p, d = P[from + Math.min(rings - 1, i + 1) * seg + k].p;
    n.crossVectors(a.subVectors(r, l), b.subVectors(d, u));
    if (n.lengthSq() < 1e-14) n.set(0, q.v, 0);
    q.n.copy(n.normalize());
    q.part = part;
  }
  // outward is away from the middle of each ring
  let sum = 0;
  for (let i = 0; i < rings; i++) {
    a.set(0, 0, 0);
    for (let k = 0; k < seg; k++) a.addScaledVector(P[from + i * seg + k].p, 1 / seg);
    for (let k = 0; k < seg; k++) sum += b.subVectors(P[from + i * seg + k].p, a).dot(P[from + i * seg + k].n);
  }
  if (sum < 0) for (let i = 0; i < rings * seg; i++) P[from + i].n.negate();
  void s;
}

function paintBird(f: Flesh, B: Bird, c: Dress, form: string, o: { ns: number; hs: number }): void {
  const has = (k: string, d: C3): C3 => c[k] ?? d, back = has('back', [.2, .2, .2]), belly = has('belly', back), head = has('head', back), neck = has('neck', head), breast = has('breast', belly), wing = has('wing', back), tip = has('tip', wing);
  const under = has('under', belly), tail = has('tail', back), bill = has('bill', [.05, .05, .05]), leg = has('leg', bill), rump = has('rump', back), dark: C3 = [.005, .005, .005], black = form === 'gull' || form === 'gannet';
  for (const p of f.pts) {
    let k: C3 = back, occ = 1, mark = -1;
    if (p.part === TRUNK) {
      const q = p.t / o.ns, v = p.v;
      k = tone(belly, back, ease(-.05, .42, v));
      k = tone(k, breast, ease(.62, .86, q) * ease(.55, .1, v));
      k = tone(k, rump, ease(.22, .10, q));
      k = tone(k, neck, ease(.93, 1.0, q) * (c.breast ? .5 : 1));
      occ = mix(.6, 1, ease(-1, -.1, v));
      mark = q * 9;
    } else if (p.part === NAPE && p.side === 9) k = tone(bill, dark, p.v < -.2 && p.t < .9 ? .25 : 0); else if (p.part === NAPE) {
      const q = (p.t - o.ns) / (1 - o.ns), h = ease(mix(o.hs, 1, -.35), mix(o.hs, 1, -.02), p.t);
      k = tone(neck, head, h);
      if (form === 'ostrich') k = tone(breast, k, ease(.10, .22, q)); // feathered to the foot of its neck
      if (c.neck && form === 'duck') k = h > .5 ? head : neck;
      if (c.cap && p.v > .12 && p.t > mix(o.hs, 1, .02)) k = c.cap;
      if (c.mask && p.t > mix(o.hs, 1, .45) && Math.abs(p.v - .1) < .6) k = c.mask;
      if (c.cheek && p.t > mix(o.hs, 1, .1) && p.t < mix(o.hs, 1, .62) && p.v < .1) k = c.cheek;
      if (c.crest && p.v > .6 && p.t > mix(o.hs, 1, -.3) && p.t < mix(o.hs, 1, .7)) k = c.crest;
      if (form === 'owl') { // a pale disc with a dark rim, and streaks down from the crown
        const d = (p.t - o.hs) / (1 - o.hs);
        k = tone(k, tone(has('cheek', head), dark, ease(.16, .02, Math.abs(d - .40)) * .6), ease(.18, .36, d) * ease(.80, .45, p.v - d * .6));
      }
      mark = q * 9;
    } else if (p.part === BEAD) { k = form === 'owl' && p.t < .9 ? has('eye', [.62, .30, .02]) : dark; mark = -2; } else if (p.part === FAN) { k = p.v > .5 ? tail : tail; k = tone(k, tone(tail, dark, .45), Math.abs(p.v * 2 - 1) > .9 ? 0 : 0); mark = 300 + p.v * 6; } else if (p.part === SHANK) k = p.t < .3 && B.stand.leg < .2 ? belly : leg; else if (p.side >= 2) {
      // a flight feather: r along it
      const r = p.side - 2, u = p.local[3] - 2;
      k = black ? tone(wing, tip, ease(.42 + (1 - u) * .7, .55 + (1 - u) * .7, r)) : form === 'tern' ? tone(wing, tip, ease(.4, 1, r) * u) : tone(wing, tip, .35 + .65 * ease(0, .35, r));
      if (black && r > .97 && u > .5) k = [.75, .75, .73];
      occ = mix(.8, 1, r); mark = 200.5;
    } else {
      const outer = p.v > 0, along = p.side;
      k = outer ? tone(wing, back, ease(.35, 0, p.t) * .6) : under;
      if (!black && form !== 'tern' && along > .62) k = tone(k, tip, outer ? .55 : .35); // the flight feathers behind the coverts
      if (black && along > .8) k = tone(k, [.78, .78, .76], .9);
      occ = outer ? 1 : .85; mark = 200 + along * 3 + (along > .55 ? p.t * 14 : 0);
    }
    p.colour = k; p.occ = occ; p.mark = mark;
  }
}
