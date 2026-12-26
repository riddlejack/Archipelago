// Who is in a place and what they do there: the small object photocopy/folk.py writes and everything about people reads.
// The builder says who, how many and where, from the map, the weather and the calendar; the viewer decides each person
// from a seed and moves them. Everybody here is made up, and the receipt says so.

import type { CrushDoc } from './crush';

/** Kinds of doing. `where` in a spot is points, an area or a line, whichever that doing needs. */
export type Doing =
  // still, at points: [x, z, yaw]
  | 'bench' | 'cafe' | 'wait' | 'photo' | 'look' | 'fish' | 'stall' | 'queue' | 'talk' | 'pray' | 'camp' | 'perform' | 'guard' | 'sit' | 'steps' | 'terrace' | 'rail' | 'keep'
  // anywhere in an area
  | 'sunbathe' | 'swim' | 'wade' | 'paddle' | 'surf' | 'picnic' | 'play' | 'football' | 'basketball' | 'tennis' | 'golf' | 'farm' | 'herd' | 'market' | 'stroll' | 'ski' | 'skate' | 'dig' | 'exercise'
  // along a line
  | 'hike' | 'jog' | 'cycle' | 'ride' | 'promenade' | 'climb' | 'row';

/** What the day is like for anyone out in it. */
export interface AirDoc {
  /** degrees C as it feels, metres a second of wind, millimetres an hour falling, 0..1 of sunshine reaching the ground by day */
  feels: number; wind: number; wet: number; sun: number;
  /** what falls would be snow, and snow lies on the ground */
  snow: boolean;
}

/** A group of people alike in where they come from. Weights are relative; they need not sum to one. */
export interface KinDoc {
  /** 'local', 'visitor', or something more particular */
  id: string;
  /** the way of dressing of a region (WAYS in photocopy/folk_tables.py): how a keffiyeh or a turban is tied there, and in what colour */
  way?: string;
  /** share of everyone about */
  share: number;
  /** weights of nine skin tones, palest first */
  skin: number[];
  /** weights of black, dark brown, brown, light brown, blond, red */
  hair: number[];
  /** weights of straight, wavy, curly, coily */
  curl: number[];
  /** how African, East Asian and European/West or South Asian the build of the faces is, on average, summing to one: for picking among the modelled heads */
  face: [number, number, number];
  /** mean heights in metres: grown men, grown women */
  tall: [number, number];
  /** 0 slight .. 1 heavy, on average */
  heavy: number;
  /** weights of children under 12, 12 to 29, 30 to 59, 60 and over among those out and about */
  ages: [number, number, number, number];
  /** share of women among grown people out and about */
  women: number;
  /** weights of ways of dressing (STYLES) for women, men, children. Only what is worn there now, as often as it is worn there now */
  wear: { f: Partial<Record<Style, number>>; m: Partial<Record<Style, number>>; c: Partial<Record<Style, number>> };
  /** weights of what is on the head (COVERS), 'none' included; hats against sun, cold and rain are added by the weather on their own */
  cover: { f: Partial<Record<Cover, number>>; m: Partial<Record<Cover, number>> };
  /** 0 sober colours .. 1 strong ones */
  bright: number;
}

/** 'everyday' is the clothes most people on Earth have on, chosen by the weather; so are 'smart' and 'street'. The rest are worn somewhere in particular. */
export const STYLES = [
  'everyday', 'smart', 'street', 'sport', 'beach', 'hike', 'snow', 'work', 'hivis', 'school',
  'modest', // everyday clothes to the wrist and ankle, loose
  'robe', // thobe, dishdasha, jalabiya, kanzu: plain, to the ankle, men
  'abaya', 'djellaba', 'kaftan',
  'kurta', // knee-long tunic over trousers, men; with a waistcoat at times
  'salwar', // tunic, loose trousers and a scarf, women; men's shalwar kameez too
  'sari', 'sarong', // longyi, lungi, sarong, kain with a shirt or blouse
  'wrapper', // West and Central African printed cloth: wrapped skirt and top, or a dress
  'boubou', 'shuka', 'poncho', 'pollera', 'deel', 'chuba', 'aodai', 'yukata', 'hanbok', 'monk', 'habit', 'cassock',
  'vestment', 'bishop', 'choir', // what a priest says Mass in, white, and a bishop, with his mitre; and what clergy, monks and nuns wear who only attend
  'formal', // dark suits and black dresses, for a state occasion
] as const;
export type Style = (typeof STYLES)[number];

export const COVERS = ['none', 'cap', 'sunhat', 'straw', 'conical', 'headscarf', 'hijab', 'niqab', 'dupatta', 'headwrap', 'turban', 'keffiyeh', 'skullcap', 'fez', 'kippah', 'pakol', 'beanie', 'fur', 'cowboy', 'bowler', 'chullo', 'helmet'] as const;
export type Cover = (typeof COVERS)[number];

export interface SpotDoc {
  do: Doing;
  /** how many people at once in the busiest hour of a day like this one, at this time of year and in this weather */
  n: number;
  /** The same if the warmest hour of the day felt like each of WARMTHS, dry and calm, at the time of year when that is usual: for a day other than the one the world
   *  was made for. Somebody may be there only then, and `n` be 0. */
  by?: number[];
  /** which clock they keep: a key of `hours` */
  hours: string;
  /** points as x, z, yaw (radians, 0 faces +z, positive toward +x) one after another. For 'cafe' they come in twos that face each other,
   *  the table standing midway. There are often more points than people: fill them from the first */
  at?: number[];
  /** these points lie in the middle of a street people take pictures from: no car is driven there */
  road?: boolean;
  /** for 'steps': how high the lowest tread lies, how wide they are, how many, how much each climbs and goes back; `at` is the middle of the lowest one's front and the way down */
  flight?: [y: number, wide: number, n: number, up: number, run: number];
  /** for 'keep' and 'rail': how high the floor is, behind the counters or at the rail; `at` is where they stand */
  floor?: number;
  /** for 'terrace', round terraces one on another: how high the ground lies, how much of the top something stands on (radius), then of each how wide (radius) and how high it is; `at` is their middle */
  rings?: number[];
  /** and its stairs: which way each goes down, radians, and how wide it is */
  ways?: number[];
  /** the outline of an area as x, z one after another */
  area?: number[];
  /** a way as x, z one after another */
  line?: number[];
  /** only these kin, by id; all of them when left out */
  kin?: string;
  /** the way of dressing this doing asks for, over what the kin would wear */
  wear?: Style;
  /** what they have on their heads for it: a straw hat in the paddies, a helmet on the piste */
  cover?: Cover;
  /** for 'football', which ball game it is when it is another one: cricket, baseball, rugby, gridiron, volleyball, hockey */
  sport?: string;
  /** what the map calls it, for the notes */
  name?: string;
}

export interface FolkDoc {
  air: AirDoc;
  kin: KinDoc[];
  /** share of the busiest hour, by local hour 0..23. 'street' is everyone on pavements */
  hours: Record<string, number[]>;
  /** how busy pavements are beside a usual town's: 1 is usual, 0 nobody */
  street: number;
  /** 0 Sunday .. 6 Saturday; rest is a day most people here are off work */
  day: { week: number; rest: boolean; month: number; feast?: string }; // feast: the holiday it is, by name
  /** how willing people were to be out at all in the weather it was made for, and to sit about, 0 to 1 */
  out?: number; sit?: number;
  /** set by the viewer in other weather: the crowds of `crush` beside those of the day it was made for */
  usual?: number;
  spots: SpotDoc[];
  /** the year the world shows, when it was built to match photos so old that clothes were others then */
  year?: number;
  /** what fills a whole square at some hour of this day (photocopy/gatherings.py); drawn by throng.ts */
  throngs?: ThrongDoc[];
  /** the crowds that are always here (photocopy/crush.py): they walk by walkers.ts and stand by throng.ts */
  crush?: CrushDoc[];
  /** squares where nobody may leave a scooter: x, z, how far round */
  clear?: [number, number, number][];
}

/** degrees that the warmest hour of a day feels like, which SpotDoc.by goes by */
export const WARMTHS = [-10, 0, 10, 20, 30];
const between = (v: number, xs: number[], ys: number[]): number => { let i = 0; while (i < xs.length - 2 && v > xs[i + 1]) i++; return ys[i] + (ys[i + 1] - ys[i]) * Math.min(1, Math.max(0, (v - xs[i]) / (xs[i + 1] - xs[i]))); };
/** How willing people are to be out in some weather and to sit about in it, where nobody has worked it out for the climate they are used to (photocopy/folk.py `ease` and `idle` do). */
export const outIn = (a: AirDoc): number => between(a.feels, [-30, -18, -6, 4, 14, 28, 33, 38, 43, 48], [0.25, 0.45, 0.72, 0.9, 1, 1, 0.92, 0.72, 0.42, 0.2]) * between(a.wind, [0, 9, 14, 20], [1, 1, 0.6, 0.2]) * (a.snow ? between(a.wet, [0, 0.5, 2], [1, 0.8, 0.55]) : 1);
export const sitIn = (a: AirDoc): number => between(a.feels, [2, 9, 15, 20, 30, 35, 40, 45], [0.02, 0.12, 0.5, 1, 1, 0.6, 0.22, 0.04]) * between(a.wind, [0, 5, 9, 14], [1, 1, 0.55, 0.1]);

/** Another day than the one a world was made for. */
export interface Weather {
  air: AirDoc;
  /** what the warmest hour of that day feels like; the hour itself when left out */
  high?: number;
  day?: { week?: number; rest?: boolean };
  /** as in FolkDoc, when somebody has worked them out */
  out?: number; sit?: number;
}
const SITTING = /^(bench|cafe|sit|picnic|sunbathe|look|golf)$/, LEISURE = /^(leisure|beach|sport|exercise)$/;
/** How many a spot has in some other weather. Rain is not in it: who goes in from that is for doings.ts to say, from one minute to the next. */
export function crowdOf(s: SpotDoc, w: Weather, was: FolkDoc): number {
  const sits = SITTING.test(s.do), { air } = w, high = Math.max(w.high ?? air.feels, air.feels), off = LEISURE.test(s.hours) && w.day?.rest !== undefined ? (w.day.rest ? 1.6 : 1) / (was.day.rest ? 1.6 : 1) : 1;
  if (s.by) return between(high, WARMTHS, s.by) * off * (sits ? between(air.wind, [0, 5, 9, 14], [1, 1, 0.55, 0.1]) : between(air.wind, [0, 9, 14, 20], [1, 1, 0.6, 0.2]));
  // a world from before those numbers were kept
  const bathes = /^(sunbathe|swim|wade|paddle)$/.test(s.do) ? between(high, [17, 21, 26, 30], [0, 0.12, 0.7, 1]) / Math.max(0.3, between(was.air.feels, [17, 21, 26, 30], [0, 0.12, 0.7, 1])) : 1;
  return s.n * off * Math.min(3, bathes * (sits ? (w.sit ?? sitIn(air)) / Math.max(0.1, was.sit ?? sitIn(was.air)) : (w.out ?? outIn(air)) / Math.max(0.1, was.out ?? outIn(was.air))));
}

export interface ThrongDoc {
  name: string;
  /** the outline of where they are as x, z one after another, and the point all of them face */
  area: number[]; toward: [number, number];
  /** local hours; past midnight it is more than 24 */
  from: number; to: number;
  /** how many came, whether or not they all find room, and which share of them has a chair */
  n: number; seated: number;
  /** what share of them has brought a flag, and which: v or h for bands upright or lying, and their colours */
  flags?: [number, string[]];
  /** the place at the head of the steps before them, the middle of it, and how those are dressed who have chairs there: on the one side, and on the other */
  stage?: { area: number[]; at: [number, number]; wear: Style[] };
}
