// Who each person is and what they put on: drawn from their seed, the kind of people they are of (folk.ts) and the air of
// the day, and kept as one row of a small texture that the shaders in person-look.ts and person-weave.ts paint from.
// Clothes are what is really worn: most of any crowd is in black, navy, grey, white, denim and beige.
import { HAIRS, HAIR_NAMES } from './person-body';
import { BOTTOMS, BOTTOM_NAMES, DRAPE_NAMES, TOPS, TOP_NAMES } from './person-cloth';
import { HATS, HAT_NAMES, PROPS, SHOES } from './person-gear';
import { Cut, HatPaint, Low, ShoePaint, Swim, Weave } from './person-weave';
import type { AirDoc, Cover, KinDoc, Style } from './folk';
import { mulberry } from './noise';
import { faceOf } from './person-kit';
import { past } from './person-past';
import type { Laying } from './person-rig';

/** Where and when: all that decides what people have on. */
export interface Place { air: AirDoc; kin: KinDoc[]; cc: string; /** the year the world shows, when that is long enough ago to see it in the clothes */ year?: number }
/** What is asked of somebody over what their seed would say. */
export interface Wish {
  female?: boolean; child?: boolean; look?: string; kin?: string; wear?: Style; cover?: Cover; /** hands and back are needed for something else */ free?: boolean;
  /** whoever has the same number goes about together and is of one kind; of one blood they are alike to look at too */
  clan?: number; blood?: boolean; /** which of those they are, so that no two put on the same colour */ nth?: number;
  /** years */ age?: number; /** a motorcyclist's helmet */ crash?: boolean;
  /** it rains on them; and whether they have an umbrella over them, where that is not left to them */ rain?: boolean; brolly?: boolean;
  /** a side's colours: shirt, trim, shorts, and the number on the back */
  kit?: readonly [shirt: number, trim: number, shorts: number, number: number];
  /** a bag on a strap across the chest */ strap?: boolean;
  /** they sit, and this is how: a robe lies on them as it fell on somebody who sits like that (viewer/tools/robes.py) */ laid?: Laying;
}

export interface Person {
  female: boolean; child: boolean; old: boolean;
  /** metres */
  height: number;
  /** years as 0..1 of ninety */
  age: number;
  /** how African, East Asian and European or West or South Asian the build of the face is; and which of the three heads they have */
  build: readonly [number, number, number]; family: 0 | 1 | 2;
  /** 0 the palest skin .. 1 the darkest; 0 straight .. 1 coily */
  tone: number; curl: number;
  prop: (typeof PROPS)[number];
  /** what they have on comes from a shop, in whatever colour they liked: no uniform, no robe, nothing a people wears in its own colours */
  chose: boolean;
  /** what they have on, by the names in person-cloth.ts and person-gear.ts */
  wears: { top: string; bottom: string; drape: string; hat: string; shoe: string; hair: string };
  row: number[];
  /** 0..1, for whatever else hangs on who they are */
  r: number;
}

/** Texels of a row. What is in them, in order:
 *  0 top, ear-rings (1 studs, 2 drops), hair, hat (shapes) | 1 shoe, prop (shapes), weight, size of the head | 2 skin, hair, top, what is under it | 3 bottom, second colour of the top, shoe, sole | 4 bag, hat, tights, socks
 *  5 cut of the top, of the bottom, weave of the top, seed | 6 beard (1 stubble, 2 whole and by its fraction longer, 3 a moustache, 4 that and the chin), glasses, years beyond sixty, female | 7 hem, collar's kind (1 a hood, 2 a quilted coat with one, 3 quilted; 4 and 5 open at the sides from the hip and from the waist), shade of the hair, dark | 8 ease, curly, head (0 African, 1 East Asian, 2 European or West or South Asian), age 0..1
 *  9 bottom, drape (shapes), pleats, kind of hat | 10 the neck: front, back, half width, shape | 11 sleeve (or less than 0: a strap), tie or kind of swimwear, kind of shoe and half the bottom's hem, open and detail | 12 bottom's second and third colour and weave, top's third colour
 *  13 drape: three colours, weave | 14 hat's second and third colour, weave, kind of drape | 15 number on the back, bag, ribbon, gloves | 16 how high trousers are tucked in, sleeves of what is under, hood is up, build of the face (African * 64 + East Asian of 63)
 *  17-20 how much of each shape the head has (person-kit.ts), then how cheerful they are, and how the hair is done where paint must say so (1 cornrows) */
export const LOOK_TEXELS = 21;

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** A colour in one float: eight bits a channel of the square root of its linear value, red lowest. */
export function pack(hex: number, k = 1): number {
  const c = (s: number) => Math.min(255, Math.round(Math.sqrt(lin(((hex >> s) & 255) / 255) * k) * 255));
  return c(16) + c(8) * 256 + c(0) * 65536;
}
const blend = (a: number, b: number, t: number): number => { let o = 0; for (const s of [16, 8, 0]) o |= Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s; return o; };
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------------------------------------ colours, with how often each is met

/** A colour a little otherwise: rounder toward its neighbours, paler or fuller, lighter or darker, as three numbers from 0 to 1 say. Gray stays gray. */
function tinged(c: number, [round, full, light]: readonly [number, number, number]): number {
  const R = c >> 16, G = (c >> 8) & 255, B = c & 255, mid = R * 0.3 + G * 0.59 + B * 0.11, t = (round - 0.5) * 0.44, a = 0.72 + full * 0.42, k = Math.min(0.84 + light * 0.32, 238 / Math.max(R, G, B)); // (white cloth is not whiter than white)
  // (t turns the colour about the line of grays, by up to thirteen degrees each way)
  const x = R - mid, y = G - mid, z = B - mid, s = Math.sin(t) / Math.sqrt(3), q = Math.cos(t), put = (v: number): number => Math.max(0, Math.min(255, Math.round((mid + a * v) * k)));
  return (put(x * q + (z - y) * s) << 16) | (put(y * q + (x - z) * s) << 8) | put(z * q + (y - x) * s);
}
/** Where in a row colours of cloth stand that may be the same as the top's, which is at TOP_HUE. */
const TOP_HUE = 10, CLOTHS = [10, 11, 12, 13, 17, 48, 49, 51, 52, 53, 56];
const rgb = (packed: number): [number, number, number] => [packed & 255, (packed >> 8) & 255, (packed >> 16) & 255];
/** How much a top's colour is one that is noticed across a street: 0 for black, gray, navy or white. */
export function loudness(who: Person): number { const c = rgb(who.row[TOP_HUE]); return Math.max(...c) - Math.min(...c); }
/** From 0, the same, to 1, nothing alike: how far apart the hues of two loud tops are. */
export function unlike(a: Person, b: Person): number {
  const [p, q] = [a, b].map((w) => { const c = rgb(w.row[TOP_HUE]), m = (c[0] + c[1] + c[2]) / 3, v = c.map((x) => x - m), l = Math.hypot(...v) || 1; return v.map((x) => x / l); });
  return (1 - p[0] * q[0] - p[1] * q[1] - p[2] * q[2]) / 2;
}
/** The same person with the `n`th other colour of top out of the wardrobe: three bright ones, then one that doesn't stand out. */
export function otherwise(who: Person, n: number, seed: number): Person {
  const dye = mulberry(Math.imul(Math.floor(seed) + 7, 2654435761) ^ 0x51c7), first = dye(), l = n <= BRIGHTER ? TOPS_LOUD : TOPS_QUIET;
  const c = tinged(l[(Math.floor(first * l.length) + n * 5) % l.length], [dye(), dye(), dye()]), row = who.row.slice(), was = row[TOP_HUE];
  for (const i of CLOTHS) if (row[i] === was) row[i] = pack(c);
  return { ...who, row };
}
/** How many bright ones are tried. Whoever goes on until one is free ends in the colour hardly anybody wears: purple stood before the eye in every sixth town. */
export const BRIGHTER = 3;
/** Tops that shops anywhere sell in any colour. What a people wears in its own colours is not among them, nor what a job hands out. */
const SHOPS = /^[mfc](Tee|Tank|Polo|Shirt|Blouse|Short|Sport|LongSport|Knit|Hood|Roll|Jacket|Zip|Rain|Cardigan|Coat|Trench|Puffer|Park|Down|Ski|Dress|Sun|Shift|Midi|Tunic)(Wide|In|Short|Open|ShortIn)?$/;
/** each as often as it is met (a prime number of them, so that steps of five reach all): reds, blues, greens, pinks, yellows and rusts, one purple */
const TOPS_LOUD = [0xb3402f, 0x2f4d86, 0xc9772e, 0x3f7f55, 0xc26a80, 0x2f7596, 0x8a3040, 0x7f9cc0, 0xd0aa40, 0x7d8a4a, 0x9c3a34, 0x4a76a8, 0xb98a78, 0x3a9088, 0xd6a0a4, 0x35588f, 0xa85a3a, 0x4f6f4a, 0x6b5478, 0x7a2a36, 0x8fb0cf, 0xb8923c, 0x2f6b8a];
const TOPS_QUIET = [0x1d2026, 0xe6e2d8, 0x2a3448, 0x8b8e92, 0xcfc6b5, 0x4a5a70, 0x23252a, 0xf0eee8, 0x5d6166, 0x3a4438, 0xb8b4aa];
type Hues = readonly (readonly [number, number])[];
const hues = (s: string): Hues => s.split(' ').map((q) => { const [h, w] = q.split(':'); return [parseInt(h, 16), Number(w ?? 1)] as const; });
// Faces at the colours measured on 960 people: L* 56 to 61, a* 11 to 12, b* 14 to 18 on average (Xiao and others, Skin
// Research and Technology 23, 2017). Dark skin is not in that study: the last four follow the same curve down, and are estimates.
const SKIN = [0xc7a492, 0xbf9a87, 0xb7907d, 0xad8671, 0x9f7760, 0x8a634d, 0x75513f, 0x604235, 0x4c352c];
const HAIR = [[0x15110f, 0x1a1512], [0x241a14, 0x2c1f17], [0x3b2a1c, 0x4d3521], [0x6b4c2c, 0x7d5c38], [0x9c7b4c, 0xb0925f], [0x6a3620, 0x7d4426]], GREY = [0x7d7b78, 0x93918d, 0xb4b2ad, 0x625f5c];
const LIGHT = hues('17181a:25 25272b:6 e9e7e1:21 d9d5cb:4 8b8e92:9 5d6166:4 232c45:12 38465f:5 c9b99a:4 cfc6b5:3 a9bccf:6 4b5240:3 6e5a45:2'), LIGHT2 = hues('8e2f2b:14 b3403a:7 2f5f9a:13 4f87b8:9 2f6b4a:9 6f7d5c:4 c98b2e:4 d9b13c:4 b5628a:7 d99aa8:8 6a4c86:4 c2613a:4 37888a:5');
const SHIRT = hues('eceae5:26 d5dde8:12 b9c8dc:14 e3dccd:8 9fb0c2:7 6e8199:7 2f3a52:9 1c1d20:7 c9b8a4:4 74806a:4 d9c3bd:3 8a4a44:2'), KNIT = hues('1d1e21:20 23283a:16 5f646b:14 9a9b9b:9 cfc6b5:11 8b7156:7 33463c:5 6b2f34:5 4b5a72:5 b3a189:4 7a5a63:2');
const OUTER = hues('131416:44 1d2433:16 2c3038:9 5a5e63:8 a58b66:6 7a6449:4 3c4433:8 cbbfa8:3 35302b:3'), OUTER2 = hues('8a2c29:15 c4452f:6 2b5580:16 3f7f9a:8 3a5d3f:12 c08a2b:8 94465f:8 5b4a78:5 d2cfc7:14 b5502c:6'), WOOL = hues('15161a:32 262b38:16 3c3f44:14 a5875f:16 6d5a45:6 5a5f66:7 cabfae:5 6e2c30:3 38483f:3');
const SUIT = hues('1b1d24:34 23293a:32 3b3e44:18 55585d:8 5b4a3a:4 7c7466:4'), DENIM = hues('27324a:26 34466a:20 1a1c22:24 4a6285:14 7b8fa8:8 1f2637:8'), CHINO = hues('1b1c20:30 262c3a:16 4a4a48:12 a3947a:14 6f6452:8 514538:6 5c6152:8 8b8c8c:4 cfc5b0:3'), TIGHT = hues('121214:66 1e1f24:10 2b3244:8 3a3330:4 4a4d52:6 5a3640:2 3c4a44:2'), SHORTS = hues('a99878:16 3b475c:18 1d1e21:26 687055:10 8b8c8c:12 c0b299:8 566f8f:8');
const DRESS = hues('17181b:22 2d3a55:14 e4dccb:9 8a3a3a:8 c98b7a:7 33463c:6 6b7f96:8 b9a0b8:5 d3b06a:5 b0563c:5 7a8a6a:5 3f6f8c:6'), LEATHER = hues('141313:48 2c2019:18 3e2b1e:14 5b3d25:12 8a6442:5 6b6860:3'), CANVAS = hues('e6e3dc:42 17181a:28 8a8c8e:8 2f3a4e:6 c9c0ae:7 7b3a34:3 3d5a7a:3 b9a3a0:3'), BAG = hues('161618:42 2b2622:10 5b3d28:12 8a6442:9 2f3b4c:9 6d2f2f:3 4c5344:5 b8a88c:7 d8d2c6:3'), TIE = hues('1e2b4c:5 6b1f2a:3 2b2b30:3 3f5c7d:2'), GIFT = hues('c8402f e07a2a e8b93a 3f8f5a 2f7fa8 274b8a 7b4a8c d8597a 36a39a e6e3dc 1d1e21');
/** three that go together: the ground, the figure, the third */
const WAX = [[0x1d2f6f, 0xe8a22b, 0xf0e6d2], [0x7a1f24, 0xe9b53c, 0x1b1b1d], [0x0f5a4e, 0xf0c23a, 0xe7e0cf], [0xc8581c, 0x1c2a5a, 0xf4e9cf], [0x5a2a6e, 0xf2b33d, 0xe8e1d4], [0x16161a, 0xc8302c, 0xf0c64a], [0x2a7fa8, 0xf4f0e2, 0x14213f], [0xa87826, 0x3a1c12, 0xeadfc6], [0x2b6b35, 0xe85a2a, 0xf3e8c8], [0xb03558, 0x1b2b52, 0xf4d9a4], [0xe6dcc4, 0x1f4f86, 0xb8472c], [0x15324a, 0xd86a2c, 0x7fb6b0]] as const;
const SARI = [[0x9c1f2e, 0xc79a3a, 0x2a1512], [0xb8472a, 0xd2a64a, 0x5a1a30], [0x1f5a4c, 0xc79a3a, 0x7a1a2a], [0x23407c, 0xc9a24e, 0x8a2238], [0x7a2458, 0xcda54a, 0x24305a], [0xd08a2a, 0x8a1f2c, 0xf0dca0], [0xe4d8bf, 0x9c2030, 0xc79a3a], [0x4a8a86, 0x8a2a44, 0xd8c08a], [0xc46a80, 0x5a2a5a, 0xe8d0a0], [0x3f6a35, 0xc8a040, 0xa8322a], [0x8aa6b8, 0x2a3a66, 0xe0d4b8], [0x5a3a7a, 0xc8a24a, 0xd87a9a]] as const;
const WOVEN = [[0x7a1e28, 0x1b1c2a, 0xd8932c], [0x1d2440, 0xb3283a, 0xd9a436], [0x8c2f5c, 0x2a5f4a, 0xe0a93c], [0x2a5a44, 0xc03a32, 0xe8c060], [0x201c22, 0xc8455a, 0x3f8f8a]] as const;
const PAIRS = [[0xb5628a, 0xe8d3a8], [0x2f6b8a, 0xe0c890], [0x7a2f4a, 0xd8b86a], [0x2c6a58, 0xe4c878], [0xc98b2e, 0x7a2030], [0x4a3f86, 0xd8a0b8], [0xe6dcc8, 0x8a3a3a], [0x1d2a4c, 0xc89a48], [0xc24a3c, 0xf0d090], [0x6f9a8a, 0x4a2a4a], [0x141417, 0xc8a04c], [0xd48a9a, 0x5a2a44]] as const;

// ------------------------------------------------------------------------------------------------ what each garment is

const CUTS: [string, Cut][] = [
  ['mBare fBare cBare', Cut.SWIM], ['mTee mTeeWide mTank mPolo fTee fTeeWide fTank fTeeIn fShort cTee cPolo fSport fLongSport', Cut.TEE], ['mShirt mShirtIn mShirtShort mShirtShortIn fShirt fBlouse cShirt mWork fWork', Cut.SHIRT],
  ['mKnit mHood fKnit fRoll fHood cHood cKnit fCardigan fChompa', Cut.KNIT], ['mBlazer fBlazer', Cut.SUIT], ['mCoat mCoatOpen fCoat fCoatOpen fTrench', Cut.COAT], ['mJacket mZip mRain fJacket fRain mPuffer fPuffer cPuffer mPark fPark fDown mSki fSki cSki', Cut.ZIP],
  ['fDress fSun fShift fMidi cDress', Cut.DRESS], ['mRobe cRobe', Cut.ROBE], ['mKurta mKameez fKameez cKurta', Cut.KURTA], ['fAbaya', Cut.ABAYA], ['mDjellaba fDjellaba', Cut.DJELLABA], ['mDeel fDeel mChuba fChuba mYukata fYukata fJeogori mJeogori', Cut.CROSSED], ['mShuka fShuka mMonk', Cut.DRAPED], ['mCassock', Cut.CASSOCK], ['mJersey fJersey mHoop', Cut.JERSEY],
];
const CUT: Record<string, Cut> = {};
for (const [l, c] of CUTS) for (const n of l.split(' ')) CUT[n] = c;
/** how wide a strap is, for what has no sleeves */
const STRAP: Record<string, number> = { mTank: 0.046, mHoop: 0.058, fTank: 0.020, fSport: 0.024, fSun: 0.013 };
/** cloth that ends higher than its shape does: skin from there down */
const SHORT: Record<string, number> = { fCholi: 1.195 };
const LOWS: [string, Low][] = [['mShorts mTrunks fShorts cShorts', Low.SHORTS], ['mKit fKit mJogger fJogger', Low.SPORT], ['fSkinny fChuri mChuri', Low.TIGHT], ['fBrief cBrief', Low.BRIEF], ['mCargo', Low.CARGO], ['mSalwar fSalwar mSkiPants fSkiPants', Low.PLAIN]];
const LOW: Record<string, Low> = {};
for (const [l, c] of LOWS) for (const n of l.split(' ')) LOW[n] = c;
const HEMS: Record<string, number> = { mShorts: 0.52, mTrunks: 0.60, mKit: 0.59, fShorts: 0.68, fKit: 0.64, cShorts: 0.54, fKnee: 0.48, fMidiSkirt: 0.27, fMaxiSkirt: 0.08, fSari: 0.045, fSarong: 0.09, mSarong: 0.105, mLungi: 0.50, fWrap: 0.11, fPollera: 0.42, fChima: 0.045, fCorte: 0.11, fPencil: 0.46, fPleated: 0.25 };
const FEET: Record<string, ShoePaint> = { sneaker: ShoePaint.SNEAKER, leather: ShoePaint.LEATHER, boot: ShoePaint.BOOT, flat: ShoePaint.FLAT, bare: ShoePaint.BARE, sandal: ShoePaint.SANDAL, flipflop: ShoePaint.FLIPFLOP, slipper: ShoePaint.SLIPPER, hiker: ShoePaint.BOOT, snow: ShoePaint.SNOW, ski: ShoePaint.SKI, rubber: ShoePaint.BOOT, tall: ShoePaint.BOOT };
export const HATPAINT: Record<string, HatPaint> = { mitre: HatPaint.MITRE, beanie: HatPaint.KNIT, cap: HatPaint.CAP, straw: HatPaint.STRAW, conical: HatPaint.STRAW, sunhat: HatPaint.FELT, cowboy: HatPaint.FELT, fedora: HatPaint.FELT, bowler: HatPaint.FELT, fez: HatPaint.PLAIN, pakol: HatPaint.PLAIN, fur: HatPaint.FUR, chullo: HatPaint.CHULLO, helmet: HatPaint.SKI, bike: HatPaint.BIKE, hard: HatPaint.HARD, dastar: HatPaint.WOUND, turban: HatPaint.WOUND, big: HatPaint.WOUND, wrap: HatPaint.WOUND, gele: HatPaint.PLAIN, tagelmust: HatPaint.WOUND, keffiyeh: HatPaint.AGAL, habit: HatPaint.HABIT };
/** Hats that are cloth over the head: what is left of the hair under them. */
export const UNDER: Record<string, string> = { hijab: 'none', shayla: 'none', niqab: 'none', habit: 'none', tagelmust: 'none', headscarf: 'none', dupatta: 'buzz', keffiyeh: 'none', pointed: 'buzz', hood: 'buzz', dastar: 'none', turban: 'none', big: 'none', wrap: 'none', gele: 'none', helmet: 'none' };

/** Usual people for a world whose builder said nothing of them. */
const ANYONE: KinDoc = { id: 'local', share: 1, skin: [2, 3, 3, 2, 2, 2, 2, 1, 1], hair: [40, 25, 18, 9, 6, 2], curl: [5, 3, 1, 1], face: [0.2, 0.25, 0.55], tall: [1.755, 1.625], heavy: 0.4, ages: [0.12, 0.3, 0.4, 0.18], women: 0.5, wear: { f: { everyday: 1 }, m: { everyday: 1 }, c: { everyday: 1 } }, cover: { f: { none: 1 }, m: { none: 1 } }, bright: 0.45 };
/** How hard it has to rain, 0 to 1, before somebody puts up what they have: one after another they do. */
export const opens = (seed: number): number => { const v = Math.sin(seed * 12.9898 + 4.1) * 43758.5453; return 0.05 + 0.40 * (v - Math.floor(v)); };
export const anyplace = (feels = 17): Place => ({ cc: '', air: { feels, wind: 2, wet: 0, sun: 0.6, snow: false }, kin: [ANYONE] });
const FEW_SHORTS = /^(IN|PK|BD|NP|LK|BT|AF|IR|IQ|SA|YE|OM|AE|QA|KW|BH|EG|SD|LY|DZ|MA|TN|MR|ML|NE|TD|ER|ET|SO|DJ|KE|TZ|UG|RW|NG|GH|SN|GM|GN|ZM|MW|BO|PE|EC|GT|MM|TJ|UZ|TM)$/, UMBRELLA = /^(JP|KR|CN|TW|HK|MO|SG|MY|TH|VN|PH|ID|IN|BD|LK|NP)$/;
/** How many of those on foot put one up, elsewhere: few where it blows and everybody has a hood. Our own estimates, as the colours are. */
const UMBRELLAS: Record<string, number> = { GB: 0.46, IE: 0.38, IS: 0.05, NO: 0.32, SE: 0.38, DK: 0.32, FI: 0.40, NL: 0.40, BE: 0.50, DE: 0.52, AT: 0.55, CH: 0.55, FR: 0.60, IT: 0.70, ES: 0.68, PT: 0.65, GR: 0.60, US: 0.52, CA: 0.45, AU: 0.48, NZ: 0.30, RU: 0.62, UA: 0.60, PL: 0.58, CZ: 0.56 };
/** The same in snow. */
const SNOWY: Record<string, number> = { JP: 0.62, KR: 0.60, CN: 0.42, TW: 0.8, HK: 0.8, IN: 0.35, IT: 0.40, ES: 0.45, FR: 0.28, GR: 0.35, PT: 0.45, GB: 0.22, DE: 0.17, AT: 0.17, CH: 0.15, US: 0.17, CA: 0.05, NO: 0.03, SE: 0.04, FI: 0.03, IS: 0.01, RU: 0.06, UA: 0.10, PL: 0.12, CZ: 0.14 };
const SOBER = [0x141416, 0x141416, 0x141416, 0x141416, 0x17181d, 0x1c2438, 0x1c2438, 0x3c4046, 0x4a1a20, 0x1f3328], BRIGHT = [0xb3202c, 0x2c5f9a, 0xd8a82a, 0x2f7a5a, 0xc8708a, 0x6a4a8a, 0xc25a34, 0xe4dcc8, 0x6fa8c0, 0x8a2a4a, 0x6f7f45];

export function person(seed: number, place: Place, wish: Wish = {}): Person {
  const stir = (s: number, k: number) => { const q = mulberry(Math.imul(Math.floor(s) ^ Math.floor((s % 1) * 65536), 2654435761) ^ k); for (let i = 0; i < 3; i++) q(); return q; };
  /** their own luck, and that of whoever they go about with */
  let luckOf = stir(seed, 0x5bd1);
  const r = () => luckOf(), g = wish.clan === undefined ? stir(seed, 0x77f3) : stir(wish.clan, 0x77f3), has = (p: number) => r() < p;
  const of = (l: Hues): number => { let s = 0; for (const q of l) s += q[1]; let x = r() * s; for (const q of l) if ((x -= q[1]) < 0) return q[0]; return l[0][0]; }, any = <T>(l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(r() * l.length))];
  /** the colour one is seen in: friends and families who go about together are not all in the same one */
  const lot = wish.nth === undefined || wish.clan === undefined ? -1 : (stir(wish.clan, 0x4d1b)() + wish.nth * 0.382) % 1, mine = (l: Hues): number => { const u = r(); let s = 0; for (const q of l) s += q[1]; let x = (lot < 0 ? u : lot) * s; for (const q of l) if ((x -= q[1]) < 0) return q[0]; return l[0][0]; };
  /** one of 'a:3 b:1', by weight */
  const one = (s: string): string => { const l = s.split(' '), w = l.map((q) => Number(q.split(':')[1] ?? 1)); let x = r() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < l.length; i++) if ((x -= w[i]) < 0) return l[i].split(':')[0]; return l[0].split(':')[0]; };
  const weigh = (w: readonly number[], u: number): number => { let s = 0; for (const v of w) s += v; let q = u * s; for (let i = 0; i < w.length; i++) if ((q -= w[i]) < 0) return i; return 0; };
  const likely = <K extends string>(o: Partial<Record<K, number>>, none: K, u = r()): K => { const l = Object.entries(o) as [K, number][]; return l.length ? l[weigh(l.map((q) => q[1]), u)][0] : none; };
  /** what makes a face one's own, and what it has of the family's: chance of its own, so that nothing else about anybody hangs on it */
  const own = stir(seed, 0x3c6e), kins = wish.blood && wish.clan !== undefined ? stir(wish.clan, 0x3c6e) : null, about = (q: () => number) => (q() + q() + q() + q() - 2) * 1.73, luck = () => (kins ? about(kins) * 0.75 + about(own) * 0.66 : about(own));
  const bellish = (q: () => number) => (q() + q() + q()) / 1.5 - 1; // -1..1, thick in the middle

  // ---- who they are
  const kinU = g(), kin = place.kin.find((k) => k.id === wish.kin) ?? place.kin[weigh(place.kin.map((k) => k.share), kinU)] ?? ANYONE, way = kin.way ?? '', cc = place.cc, blood = wish.blood ? g : r;
  const f = wish.female ?? r() < kin.women, child = wish.child ?? false, m = !f, S = f ? 'f' : 'm';
  const ages = kin.ages, band = child ? 0 : 1 + weigh(ages.slice(1), wish.clan !== undefined && !wish.blood ? g() : r()), lived = wish.age ?? (!child && wish.wear === 'bishop' ? 50 + r() * 34 : !child && /^(vestment|choir)$/.test(wish.wear ?? '') ? 29 + r() * 50 : child ? 3.5 + r() * 9 : band === 1 ? 14 + r() * 16 : band === 2 ? 30 + r() ** 1.15 * 30 : 60 + r() ** 1.6 * 27), years = wish.kit && lived > 44 ? 17 + (lived % 27) : lived, old = years > 63;
  const toneU = blood(), tone = clamp((weigh(kin.skin, toneU) + 0.5 + (blood() - 0.5) * 0.9 + (r() - 0.5) * 0.3) / 9, 0, 1), t9 = clamp(tone * 9 - 0.5, 0, 8), skin = blend(SKIN[Math.floor(t9)], SKIN[Math.min(8, Math.ceil(t9))], t9 % 1), dark = tone > 0.4;
  const family = weigh(kin.face, blood()) as 0 | 1 | 2, curl = clamp((weigh(kin.curl, blood()) + r() * 0.9) / 3.6, 0, kin.curl[3] > 0.02 ? 1 : 0.7), fair = weigh(kin.hair, blood()), born = tone > 0.55 ? Math.min(fair, 1) : tone > 0.4 ? Math.min(fair, 2) : fair; // nobody dark is born blond
  // grey comes at about forty-five, later where hair is black; some of it is dyed
  const greys = smooth(-9, 26, years - [51, 47, 44][family] + bellish(r) * 11), dyed = f && years < 74 && has(0.55), hairHex = child || dyed ? any(HAIR[child && born > 1 ? Math.max(born, 3) : born]) : blend(any(HAIR[born]), any(GREY), greys);
  const up = child ? kin.tall[f ? 1 : 0] * (f ? 1.04 : 1) * (0.54 + (years - 3) * 0.0345) : years < 17 ? kin.tall[f ? 1 : 0] * (0.955 + (years - 14) * 0.015) : kin.tall[f ? 1 : 0] - Math.max(0, years - 55) * 0.0009;
  const height = child ? clamp(up * (1 + bellish(r) * 0.04), 0.88, 1.58) : up + (bellish(blood) * 0.6 + bellish(r) * 0.8) * 0.105;
  const heavy = child ? clamp(kin.heavy * 0.5 - 0.1 + bellish(r) * 0.25, -0.05, 0.6) : clamp(kin.heavy * 0.60 - 0.12 + bellish(r) * 0.42 + smooth(22, 55, years) * (f ? 0.15 : 0.24) - (years < 25 ? 0.08 : 0) - smooth(70, 88, years) * 0.10, -0.14, 0.95);

  // ---- the weather as they feel it
  const air = place.air, F = air.feels + bellish(r) * 5 - (old ? 2.5 : 0) - (f ? 0.8 : 0), damp = !air.snow && air.wet > 0.2, falls = air.snow && air.wet > 0.05, bright = air.sun > 0.45, photo = wish.look === 'photo';
  const plain = kin.bright, loud = (k = 1) => has((0.07 + 0.38 * plain) * k);
  let style: Style = wish.wear ?? likely(child ? kin.wear.c : f ? kin.wear.f : kin.wear.m, 'everyday');
  if (!wish.wear && style === 'beach') style = 'everyday'; // bathing things are for where people bathe, which says so
  if (style === 'beach' && F < 19) style = 'everyday';
  if (style === 'snow' && F > 12) style = 'hike';
  if ((place.year ?? 9999) < 1980 && /^(street|sport|hike)$/.test(style) && !wish.wear) style = 'everyday'; // nobody went about town in training clothes, or in a mountain jacket

  const O = {
    top: 'mTee', bottom: 'mStraight', drape: 'none', hat: 'none', shoe: 'sneaker', prop: 'none' as Person['prop'], cut: undefined as Cut | undefined, low: undefined as Low | undefined,
    weave: 0, A: 0xe9e7e1, B: 0x17181a, C: 0x17181a, inner: 0xe9e7e1, lowWeave: 0, a: 0x1b1c20, b: 0x17181a, c: 0x17181a, drapeWeave: 0, da: 0x333333, db: 0x17181a, dc: 0xe9e7e1, hatWeave: 0, ha: 0x17181a, hb: 0x17181a, hc: 0xe9e7e1,
    shoeHex: -1, sole: -1, tights: -1, sock: has(0.55) ? 0xe2e0da : 0x1c1c1f, sash: 0, chest: false, pleats: 0, under: false, swim: Swim.NONE as Swim, number: 0, gloves: -1, ribbon: 0, tuck: 0, scarf: false, hairOff: false, bald: false,
  };
  const set = (o: Partial<typeof O>) => Object.assign(O, o);

  // ---- everyday clothes, by how warm it is
  const was = past(place.year), first = was?.from ?? 9999;
  const topHue = () => (loud() ? mine(LIGHT2) : mine(LIGHT)), outHue = () => (has(0.04 + 0.34 * plain) ? mine(OUTER2) : mine(OUTER));
  const tee = (n: string) => { const p = r(); set({ top: n, A: topHue(), weave: p < 0.10 ? Weave.STRIPES : p < 0.42 ? Weave.PRINT : 0, B: 0 }); O.B = O.weave === Weave.STRIPES ? (O.A > 0x9a0000 ? of(hues('23283a 1b1b1d 8e2f2b 2f5f9a')) : 0xe2dfd6) : any([0xeae8e2, 0xeae8e2, 0x1b1b1d, 0x9a3a32, 0x2f4b7c, 0xc9a545]); if (O.weave === Weave.PRINT && Math.abs((O.A >> 16) - (O.B >> 16)) < 60) O.B = O.A >> 16 > 120 ? 0x1b1b1d : 0xe4e1d8; };
  const shirt = (n: string) => { const p = r(); set({ top: n, A: loud(0.5) ? mine(LIGHT2) : mine(SHIRT), weave: p < 0.20 ? Weave.CHECK : p < 0.36 ? Weave.PIN : p < 0.36 + 0.16 * plain && F > 20 ? Weave.LEAVES : 0 }); O.B = O.weave === Weave.PIN ? 0x3a4c70 : of(hues('23283a 1b1b1d 7a2c2a 2f4b7c 33463c')); O.C = 0xe6e2d8; if (O.weave === Weave.CHECK && (O.A >> 16) < 70) O.A = 0xc8c2b4; };
  const knit = (n: string) => { set({ top: n, A: loud(0.7) ? mine(LIGHT2) : mine(KNIT), weave: has(0.06) ? Weave.STRIPES : 0, inner: 0xe6e3da }); O.B = O.weave ? 0xe2dfd6 : 0xe6e3da; };
  const outer = (n: string) => { const c = CUT[n]; set({ top: n, A: c === Cut.COAT ? (n === 'fTrench' && has(0.6) ? 0xa58b66 : mine(WOOL)) : c === Cut.SUIT ? mine(SUIT) : outHue(), inner: c === Cut.SUIT ? of(SHIRT) : has(0.35) ? of(KNIT) : has(0.6) ? of(LIGHT) : topHue(), weave: 0, chest: c === Cut.ZIP && has(0.10) }); O.B = O.chest ? outHue() : of(TIE); };
  const jeans = (p: number) => { if (has(p)) { O.a = of(DENIM); O.low = Low.JEANS; } else O.a = of(CHINO); };
  const trousers = (w = 0.55) => {
    if (f) { O.bottom = one(years > 58 ? 'fStraight:5 fSkinny:1 fWide:2' : 'fSkinny:30 fStraight:26 fMom:14 fWide:20 fFlare:6 fJogger:4'); if (O.bottom === 'fSkinny' && has(0.45)) O.a = of(TIGHT); else if (O.bottom === 'fJogger') O.a = of(TIGHT); else jeans(O.bottom === 'fWide' ? 0.35 : 0.68); }
    else { O.bottom = one(years > 58 ? 'mStraight:7 mDress:3' : 'mStraight:44 mSlim:26 mWide:10 mJogger:9 mCargo:6 mDress:5'); if (O.bottom === 'mJogger') O.a = of(TIGHT); else if (O.bottom === 'mCargo' || O.bottom === 'mDress') O.a = of(CHINO); else jeans(w); }
  };
  const bareLegs = (modest: number): boolean => F > 23 && !(old && has(0.6)) && has(clamp((F - 21) / 9, 0, 1) * modest);
  const skirt = () => { O.bottom = one('fMidiSkirt:5 fKnee:3 fPleated:3 fMaxiSkirt:3 fPencil:2'); O.a = loud() ? of(LIGHT2) : of(DRESS); O.lowWeave = has(0.25) ? Weave.FLOWERS : 0; O.b = 0xe8e0d2; O.c = 0x4d5a3e; O.pleats = O.bottom === 'fPleated' ? 44 : 0; if (F < 15) O.tights = has(0.8) ? of(TIGHT) : -1; };
  const dress = () => { O.top = one(F > 26 ? 'fDress:4 fSun:4 fShift:3 fMidi:1' : F > 19 ? 'fDress:4 fMidi:3 fShift:2' : 'fMidi:1'); O.bottom = 'fLegs'; O.A = loud() ? mine(LIGHT2) : mine(DRESS); const p = r(); O.weave = p < 0.34 ? Weave.FLOWERS : p < 0.40 ? Weave.DOTS : p < 0.46 ? Weave.LEAVES : 0; O.B = O.A >> 16 > 140 ? of(LIGHT2) : 0xe8dcc8; O.C = 0x55654a; if (F < 17) O.tights = of(TIGHT); };
  const kid = () => {
    O.bottom = F > 22 && has(FEW_SHORTS.test(cc) ? 0.4 : 0.8) ? 'cShorts' : 'cLong'; O.a = O.bottom === 'cShorts' ? of(SHORTS) : has(0.6) ? of(DENIM) : of(TIGHT); if (O.bottom === 'cLong' && has(0.5)) O.low = Low.JEANS;
    const c = () => (has(0.62) ? mine(GIFT) : topHue());
    if (F > 19) { if (f && has(0.35)) { set({ top: 'cDress', bottom: 'cLegs', A: c(), weave: has(0.5) ? Weave.FLOWERS : has(0.4) ? Weave.DOTS : 0, B: 0xf0e8da, C: 0x55654a }); } else { tee('cTee'); O.A = c(); O.weave = has(0.5) ? Weave.PRINT : has(0.3) ? Weave.STRIPES : 0; O.B = O.A >> 16 > 150 ? 0x27324a : 0xeae8e2; } }
    else if (F > 10) { knit(has(0.6) ? 'cHood' : 'cKnit'); O.A = c(); O.B = 0xe6e3da; } else { set({ top: F < 1 && has(0.4) ? 'cSki' : 'cPuffer', A: has(0.6) ? of(GIFT) : outHue(), chest: has(0.2), B: outHue() }); }
  };
  /** the same, of a year gone by */
  const before = (q: NonNullable<typeof was>) => {
    const i = f ? 0 : 1, bold = has((0.12 + 0.30 * plain) * q.loud), strong = () => blend(mine(hues(q.bold)), 0x6a645c, 0.10 + 0.22 * r()), cloth = hues(q.cloth), k = one((f ? q.f : q.m)[F > 25 ? 0 : F > 18.5 ? 1 : F > 12 ? 2 : F > 5 ? 3 : 4]);
    O.bottom = years > 58 && first >= 1970 ? (f ? one('fStraight:5 fWide:2') : one('mStraight:5 mDress:5')) : one(q.legs[i]);
    if (!/Dress|Jogger|Legs/.test(O.bottom) && has(q.jeans[i] * (years > 58 ? 0.45 : 1))) { O.a = of(hues(q.denim)); O.low = Low.JEANS; } else O.a = O.bottom === 'fSkinny' || O.bottom === 'mJogger' ? of(TIGHT) : of(cloth);
    if (/Shirt|Blouse|Short/.test(k)) {
      shirt(k); if (bold) O.A = strong(); else if (O.A === 0x1c1d20) O.A = 0xe4dccb;
      O.weave = has(q.check) ? Weave.CHECK : O.weave === Weave.CHECK ? 0 : O.weave;
      // flannel: a strong ground, dark bars, a pale line
      if (O.weave === Weave.CHECK && first >= 1970 && has(0.75)) { O.A = strong(); O.B = any([0x17181a, 0x1c2438, 0x2a1c16, 0xd8d2c2]); O.C = O.B === 0xd8d2c2 ? 0x1c2438 : 0xd8c890; }
    } else if (/Tee|Tank|Polo/.test(k)) { tee(k); O.weave = k === 'mPolo' || has(q.print) ? O.weave || (k === 'mPolo' ? 0 : Weave.PRINT) : 0; if (bold) O.A = strong(); else if (O.A === 0x17181a && has(0.5) || (O.A & 255) < 60 && (O.A >> 16) > 140) O.A = 0xe4e0d6; if (O.weave && Math.abs((O.A >> 16) - (O.B >> 16)) < 60) O.B = O.A >> 16 > 120 ? 0x1b1b1d : 0xe4e1d8; }
    else if (/Knit|Hood|Card|Roll/.test(k)) { knit(k); O.A = bold ? strong() : mine(KNIT); O.weave = k === 'fKnit' || k === 'mKnit' ? (has(0.22) ? Weave.STRIPES : 0) : 0; if (O.weave) O.B = strong(); }
    else { outer(k); if (CUT[k] !== Cut.COAT) O.A = CUT[k] === Cut.SUIT && !f ? (first >= 1970 && has(0.5) ? mine(hues(q.outer)) : mine(SUIT)) : bold ? strong() : mine(hues(q.outer)); O.chest = CUT[k] === Cut.ZIP && has(q.two); if (O.chest) O.B = has(0.4) ? 0xe0dcd2 : strong(); O.inner = CUT[k] === Cut.SUIT || has(0.55) ? 0xe4e1d9 : has(0.5) ? of(hues('1b1b1e 5d6166 8a8c8e 2b3450')) : strong(); }
    if (!f && years > 30 && F > 0 && F < 25 && !/Shirt/.test(O.top) && has(q.suits)) { const cold = F < 9; outer(cold ? one('mCoat:2 mCoatOpen:3') : 'mBlazer'); O.inner = 0xe9e7e1; O.B = of(TIE); O.weave = !cold && has(q.ties) ? Weave.TIE : 0; O.bottom = 'mDress'; O.low = undefined; O.a = !cold && has(0.8) ? O.A : of(cloth); O.shoe = 'leather'; }
    if (f && has(q.skirts)) { if (F > 18.5 && has(0.5)) { dress(); if (first < 1962) O.top = has(first < 1946 ? 0.9 : 0.5) ? 'fMidi' : 'fDress'; } else { skirt(); O.bottom = one(q.skirt); O.pleats = O.bottom === 'fPleated' ? 44 : 0; if (!loud()) O.a = of(cloth); O.low = undefined; } }
    if (F <= 12) O.scarf = has(F < 5 ? 0.4 : 0.2);
  };
  const everyday = (young = false) => {
    if (child) { kid(); if (first < 1975 && /Puffer|Hood|Ski/.test(O.top)) knit('cKnit'); return; }
    if (was) return before(was);
    const youth = young || years < 26, few = FEW_SHORTS.test(cc) ? 0.10 : cc === 'JP' || cc === 'KR' || cc === 'CN' ? 0.5 : 0.75;
    trousers();
    if (f) {
      if (F > 25) { if (has(FEW_SHORTS.test(cc) ? 0.12 : 0.30)) return dress(); one('t:3 s:1') === 't' ? tee(one(`fTee:4 fTeeIn:3 fTeeWide:${youth ? 4 : 1} fTank:${few * 4}`)) : shirt(one('fShort:3 fBlouse:1')); if (O.top === 'fShort' || O.top === 'fTank') O.weave = has(0.2) ? Weave.FLOWERS : 0; if (bareLegs(few * 0.75)) { O.bottom = 'fShorts'; O.a = has(0.5) ? of(DENIM) : of(SHORTS); O.low = O.a === 0x34466a ? Low.JEANS : undefined; } else if (has(0.16)) skirt(); }
      else if (F > 18.5) { if (has(0.16)) return dress(); const k = one('fTee:4 fTeeIn:2 fShirt:3 fBlouse:2 fKnit:2 fCardigan:1'); k === 'fShirt' || k === 'fBlouse' ? shirt(k) : k === 'fKnit' || k === 'fCardigan' ? knit(k) : tee(k); if (has(0.14)) skirt(); }
      else if (F > 12) { const k = one('fKnit:4 fHood:3 fJacket:5 fCardigan:2 fBlazer:2 fTrench:2 fShirt:1 fRain:1'); k === 'fShirt' ? shirt(k) : /Knit|Hood|Card/.test(k) ? knit(k) : outer(k); if (has(0.12)) skirt(); }
      else if (F > 5) { outer(one('fCoat:4 fCoatOpen:4 fTrench:2 fJacket:2 fPuffer:5 fPark:2 fRain:1')); if (has(0.08)) skirt(); O.scarf = has(0.32); }
      else if (F > -8) { outer(one('fPuffer:5 fCoat:4 fPark:4 fDown:5')); O.scarf = has(0.5); } else { outer(one('fDown:6 fPark:4 fPuffer:2')); O.scarf = has(0.6); }
    } else {
      if (F > 25) { const k = one(`mTee:6 mTeeWide:${youth ? 5 : 1} mPolo:${years > 35 ? 3 : 1} mShirtShort:3 mShirt:1 mTank:${few * 0.7}`); /Shirt/.test(k) ? shirt(k) : tee(k); if (k === 'mPolo') O.weave = has(0.1) ? Weave.STRIPES : 0; if (bareLegs(few)) { O.bottom = 'mShorts'; O.a = of(SHORTS); O.low = Low.SHORTS; } }
      else if (F > 18.5) { const k = one('mTee:6 mTeeWide:2 mShirt:4 mShirtIn:1 mPolo:1 mHood:1'); /Shirt/.test(k) ? shirt(k) : k === 'mHood' ? knit(k) : tee(k); if (bareLegs(few)) { O.bottom = 'mShorts'; O.a = of(SHORTS); O.low = Low.SHORTS; } }
      else if (F > 12) { const k = one(`mHood:${youth ? 6 : 2} mKnit:3 mJacket:6 mZip:3 mShirt:2 mBlazer:1 mRain:1`); k === 'mShirt' ? shirt(k) : /Hood|Knit/.test(k) ? knit(k) : outer(k); }
      else if (F > 5) { outer(one('mJacket:4 mZip:4 mPuffer:5 mPark:4 mCoat:2 mCoatOpen:2 mRain:1')); O.scarf = has(0.15); }
      else if (F > -8) { outer(one('mPuffer:6 mPark:6 mCoat:3')); O.scarf = has(0.32); } else { outer(one('mPark:7 mPuffer:4')); O.scarf = has(0.45); }
    }
  };
  /** something over what is worn whatever the weather: a waistcoat, a jacket or a blanket for the cold */
  const over = (shawl: boolean) => { if (F < 17 && O.drape === 'none') { if (f && shawl) set({ drape: 'shawl', da: loud() ? of(LIGHT2) : of(KNIT), drapeWeave: has(0.4) ? Weave.CHECK : 0, db: of(KNIT), dc: 0xd8d2c4 }); else if (!f && has(0.7)) set({ drape: F < 9 ? 'gilet' : has(0.5) ? 'waistcoat' : 'gilet', da: of(OUTER) }); } };
  const print = (l: readonly (readonly number[])[]) => { const q = any(l); return { A: q[0], B: q[1], C: q[2] }; };
  /** cloth of three colours for the body, the skirt or trousers, and what is laid over */
  const all = (q: { A: number; B: number; C: number }, w: number) => set({ ...q, weave: w, a: q.A, b: q.B, c: q.C, lowWeave: w, da: q.A, db: q.B, dc: q.C, drapeWeave: w });
  const feet = (s: string, hex?: number) => { O.shoe = one(s); if (hex !== undefined) O.shoeHex = hex; };
  const islam = (kin.cover.f.hijab ?? 0) + (kin.cover.f.niqab ?? 0) > 0.3, hot = F > 20;

  const make: Partial<Record<Style, () => void>> = {
    smart: () => {
      if (child) return kid();
      if (f && first < 1970) return everyday();
      if (way === 'haredi' && m) { set({ top: 'mBlazer', bottom: 'mDress', A: 0x111113, a: 0x111113, inner: 0xf0eeea, weave: 0, shoe: 'leather', shoeHex: 0x141313 }); return; }
      const cold = F < 9;
      if (f) { if (cold) { outer(one('fCoat:3 fCoatOpen:3 fTrench:1')); } else if (F > 22 || has(0.4)) { shirt(one('fBlouse:3 fShirt:2')); O.weave = 0; } else { outer('fBlazer'); O.weave = 0; } O.bottom = one('fStraight:5 fWide:3 fPencil:2 fSkinny:1'); O.a = O.top === 'fBlazer' && has(0.5) ? O.A : of(hues('15161a:6 23293a:3 3b3e44:2 a3947a:1')); if (O.bottom === 'fPencil') O.tights = F < 18 ? 0x18181b : -1; feet('flat:5 leather:2 sneaker:1'); }
      else { if (cold) { outer(one('mCoat:2 mCoatOpen:3')); O.inner = 0xe9e7e1; O.B = of(TIE); O.weave = 0; } else if (F > 25 && has(0.75) || F > 20 && has(0.35)) { shirt(F > 26 && has(0.4) ? 'mShirtShortIn' : 'mShirtIn'); if (O.weave !== Weave.PIN) O.weave = 0; } else { outer('mBlazer'); O.weave = has(0.45) ? Weave.TIE : 0; } O.bottom = 'mDress'; O.a = O.top === 'mBlazer' && has(0.8) ? O.A : of(hues('15161a:5 23293a:4 3b3e44:4 a3947a:2')); feet('leather'); }
    },
    street: () => { everyday(true); if (child) return; if (m) { if (F > 18.5) tee('mTeeWide'); else if (F > 11) { knit('mHood'); } O.bottom = F > 25 && has(0.5) ? 'mShorts' : one('mWide:4 mCargo:3 mJogger:3 mSlim:1'); if (O.bottom !== 'mShorts') { O.a = has(0.45) ? of(DENIM) : of(hues('17181a:6 4a4a48:2 5c6152:2 a3947a:1')); O.low = O.bottom === 'mWide' && has(0.6) ? Low.JEANS : undefined; } } else { if (F > 18.5) tee(has(0.7) ? 'fTeeWide' : 'fTank'); else if (F > 11) knit('fHood'); O.bottom = one('fWide:5 fMom:3 fJogger:2 fSkinny:2'); O.low = undefined; if (O.bottom !== 'fSkinny') { O.a = has(0.6) ? of(DENIM) : of(TIGHT); if (has(0.6)) O.low = Low.JEANS; } } O.shoe = 'sneaker'; },
    sport: () => {
      if (child) { kid(); if (F > 12) { tee('cTee'); O.A = of(GIFT); O.weave = 0; O.bottom = F > 15 ? 'cShorts' : 'cLong'; O.a = 0x17181a; O.low = Low.SPORT; } return; }
      const h = has(0.45) ? mine(GIFT) : mine(LIGHT);
      if (f) { set({ top: F > 24 && !islam ? one('fSport:3 fTank:4 fTee:3') : F > 18 ? one('fTee:3 fLongSport:4') : F > 4 ? 'fLongSport' : 'fJacket', A: h, weave: 0, inner: h, bottom: F > 23 && !islam && has(0.55) ? 'fKit' : 'fSkinny', a: of(TIGHT), low: undefined }); if (O.bottom === 'fKit') O.low = Low.SPORT; }
      else set({ top: F > 26 && has(0.3) ? 'mTank' : F > 18 ? 'mTee' : F > 5 ? 'mZip' : 'mPuffer', A: h, weave: 0, inner: h, chest: F < 18 && has(0.4), bottom: F > 10 && has(clamp((F - 8) / 16, 0.05, 0.9)) ? 'mKit' : 'mJogger', a: of(hues('17181a:7 23283a:3 5d6166:2')), low: Low.SPORT, b: has(0.5) ? 0xe0ded8 : h });
      O.B = h > 0x9a0000 ? 0x1b1b1d : 0xe4e1d8; O.b = O.low === Low.SPORT && has(0.4) ? 0xdad8d2 : O.a; O.shoe = 'sneaker'; O.shoeHex = has(0.5) ? of(CANVAS) : of(GIFT);
    },
    beach: () => {
      const h = any([0x17181a, 0x17181a, 0x1f3a6a, 0x8e2f2b, 0x2f7f8a, 0xc2613a, 0xb5628a, 0x2f6b4a, 0xe4dccb, 0xd9b13c]), shy = islam || /^(IN|PK|BD|LK|NP|MM|ID|VN|KH|ET|KE|TZ|NG|GH|SN)$/.test(cc) && kin.id.startsWith('local'), w = r();
      O.shoe = one('bare:7 flipflop:4 sandal:1'); O.shoeHex = any([0x17181a, 0x2f4b7c, 0xc2613a, 0x5b3d28]);
      if (child) { if (f && !shy) set({ top: 'cBare', bottom: 'cBrief', A: of(GIFT), swim: Swim.ONE, weave: has(0.4) ? Weave.DOTS : 0, B: 0xf0e8da }); else if (shy) { kid(); return; } else set({ top: 'cBare', bottom: 'cShorts', a: of(GIFT), low: Low.SPORT, b: 0xeae8e2 }); O.a = f ? O.A : O.a; O.b = O.B; O.lowWeave = f ? O.weave : 0; return; }
      if (f) {
        if (islam) set({ top: 'fSwim', bottom: 'fSkinny', A: h > 0xc00000 ? 0x1f2a44 : h, a: 0x17181a, B: 0x4f87b8, weave: has(0.3) ? Weave.FLOWERS : 0, low: undefined }); else if (shy) { tee('fTeeWide'); O.bottom = has(0.5) ? 'fSkinny' : 'fKit'; O.a = 0x17181a; }
        else if (w < 0.62 && !(old && w > 0.12)) set({ top: 'fBare', bottom: 'fBrief', A: h, swim: Swim.BIKINI, weave: has(0.2) ? Weave.FLOWERS : has(0.12) ? Weave.STRIPES : 0, B: 0xe8e0d2, C: 0x2f6b4a }); else if (w < 0.80) set({ top: 'fBare', bottom: 'fBrief', A: h, swim: Swim.ONE, weave: has(0.25) ? Weave.LEAVES : 0, B: 0xe8e0d2, C: 0x2f6b4a });
        else if (w < 0.90) { dress(); if (F > 24) O.top = 'fSun'; } else { tee('fTank'); O.bottom = 'fShorts'; O.a = of(DENIM); O.low = Low.JEANS; }
        if (O.bottom === 'fBrief') set({ a: O.A, b: O.B, c: O.C, lowWeave: O.weave, low: Low.BRIEF });
      } else { if (shy || w > 0.80) tee(has(0.8) ? 'mTee' : 'mTank'); else set({ top: 'mBare' }); O.bottom = 'mTrunks'; O.low = Low.SPORT; O.a = h; O.b = has(0.3) ? 0xe4e1d8 : h; O.lowWeave = has(0.22) ? Weave.LEAVES : has(0.1) ? Weave.STRIPES : 0; if (O.lowWeave) { O.b = 0xe8e0d2; O.c = 0x2f6b4a; O.low = Low.SHORTS; } }
    },
    hike: () => {
      everyday(); const h = () => (has(0.6) ? of(OUTER2) : of(OUTER));
      if (child) { O.shoe = 'hiker'; return; }
      if (F < 19) set({ top: F < 3 ? S + 'Puffer' : F < 12 ? (f ? 'fRain' : 'mZip') : f ? 'fLongSport' : 'mZip', A: h(), chest: has(0.3), weave: 0 }); else if (has(0.8)) { tee(f ? 'fTee' : 'mTee'); O.weave = 0; O.A = has(0.5) ? h() : of(LIGHT); }
      O.B = h(); O.bottom = f ? one('fSkinny:4 fStraight:5') : 'mCargo'; if (F > 17 && has(0.55)) O.bottom = f ? 'fShorts' : 'mShorts'; O.a = of(hues('2b2d30:6 5a5a50:5 8a7c64:5 3a4438:3 17181a:4')); O.low = f ? undefined : /Shorts/.test(O.bottom) ? Low.SHORTS : Low.CARGO; O.scarf = false; feet('hiker:7 sneaker:3', of(hues('5b4a38 3a3b3d 6b5a44 2b2c2e')));
      O.sock = has(0.5) ? 0x5d6166 : 0xb8b2a4;
    },
    snow: () => { const h = has(0.7) ? of(OUTER2) : of(OUTER); set({ top: child ? 'cSki' : f ? 'fSki' : 'mSki', A: h, B: has(0.5) ? of(OUTER) : of(OUTER2), chest: has(0.45), weave: 0, bottom: child ? 'cLong' : f ? 'fSkiPants' : 'mSkiPants', a: has(0.72) ? 0x1a1b1e : of(OUTER2), low: Low.PLAIN, shoe: wish.cover === 'helmet' ? 'ski' : 'snow', shoeHex: any([0x1b1c1e, 0x5d6166, 0xd8d6d0]), gloves: 0x17181a, scarf: has(0.12) }); },
    work: () => { if (child) return kid(); const warmish = F > 23; if (warmish && has(0.55)) tee(f ? 'fTee' : 'mTee'); else if (F < 6) outer(f ? 'fJacket' : has(0.5) ? 'mPark' : 'mZip'); else shirt(f ? 'fWork' : 'mWork'); if (O.top.endsWith('Work')) { O.A = of(hues('3f4f66:5 5a6650:3 6b6255:3 8a97a5:3 2b3442:4 a08c6a:2')); O.weave = has(0.2) ? Weave.CHECK : 0; O.B = 0x23283a; } else O.weave = 0; O.bottom = f ? 'fStraight' : has(0.6) ? 'mCargo' : 'mStraight'; O.a = of(hues('2f3b4e:5 3a3c3e:4 5c5a4c:3 8a7a5c:2 27324a:4')); O.low = Low.CARGO; feet(hot && FEW_SHORTS.test(cc) ? 'sandal:3 leather:3 rubber:2 sneaker:3' : 'boot:6 hiker:3 sneaker:1', of(hues('3e2b1e 2b2622 5b4a38 1c1917'))); },
    hivis: () => { make.work!(); if (has(0.45) && F < 24) set({ top: f ? 'fRain' : 'mZip', A: has(0.55) ? 0xd8661f : 0xc3d62f, cut: Cut.HIVIS, weave: 0 }); else set({ drape: f ? 'vestF' : 'vest', da: has(0.5) ? 0xe06a1c : 0xc6da30 }); O.bottom = f ? 'fStraight' : 'mCargo'; O.low = has(0.4) ? Low.HIVIS : Low.CARGO; O.shoe = 'boot'; O.gloves = has(0.4) ? 0x3a3b3d : -1; },
    school: () => { const G = stir(cc.length ? cc.charCodeAt(0) * 91 + cc.charCodeAt(1) : 7, 5), h = [0x232c45, 0x232c45, 0x3b3e44, 0x5a2630, 0x24473a, 0x2f5f9a, 0x6b4a2c][Math.floor(G() * 7)], w = G() < 0.65 ? 0xeceae5 : 0xb9c8dc, small = child; set({ top: small ? (F < 15 ? 'cKnit' : G() < 0.5 ? 'cPolo' : 'cShirt') : F < 15 ? (f ? 'fCardigan' : 'mBlazer') : f ? 'fShort' : 'mShirtShortIn', A: F < 15 ? h : w, inner: w, B: h, weave: F < 15 && !small && m ? Weave.TIE : 0, bottom: small ? (f && G() < 0.85 ? 'cSkirt' : F > 18 ? 'cShorts' : 'cLong') : f ? 'fGym' : 'mDress', a: h, low: undefined, lowWeave: 0, pleats: f ? 36 : 0, shoe: 'leather', shoeHex: 0x141414, sock: 0xeae8e2, prop: has(0.7) ? 'backpack' : 'none' }); if (F < 5) outer(small ? 'cPuffer' : S + 'Puffer'); if (islam && !small && f) { O.bottom = 'fMaxiSkirt'; O.top = 'fTunic'; } },
    modest: () => { if (child) { if (f && has(0.5)) set({ top: 'cTunic', bottom: 'cLong', A: topHue(), a: of(TIGHT) }); else kid(); return; } if (m) { shirt(F > 8 ? 'mShirt' : 'mZip'); trousers(0.3); return; } const x = way === 'haredi' || way === 'dati'; if (x) { F > 14 ? shirt('fShirt') : knit('fKnit'); O.weave = 0; O.bottom = one('fMidiSkirt:5 fPleated:2 fPencil:2'); O.a = of(hues('15161a:6 23293a:4 3b3e44:2')); O.lowWeave = 0; O.tights = has(0.7) ? 0x2a2624 : -1; return; } const cold = F < 12, k = cold ? 'coat' : one('tunic:5 maxi:3 long:3'); O.A = loud() ? of(LIGHT2) : of(DRESS); O.weave = has(0.22 + 0.2 * plain) ? Weave.FLOWERS : 0; O.B = O.A >> 16 > 140 ? 0x6b3040 : 0xe0d2ba; O.C = 0x55654a; if (k === 'coat') { outer(one('fCoat:4 fTrench:3 fDown:1 fPark:1')); trousers(); O.scarf = false; } else if (k === 'tunic') { O.top = 'fTunic'; trousers(); } else if (k === 'maxi') { O.top = 'fMaxi'; O.bottom = 'fLegs'; } else { knit(F > 20 ? 'fShirt' : 'fKnit'); O.A = loud() ? of(LIGHT2) : of(SHIRT); O.bottom = has(0.6) ? 'fMaxiSkirt' : 'fWide'; O.a = of(DRESS); } },
    robe: () => { if (f) return make.abaya!(); const winter = F < 21, nile = way === 'egypt' || way === 'sudan', q = nile && way === 'egypt' ? of(hues('e4e0d6:3 8a97a5:4 6b7280:3 7a6a58:3 a89878:3 3f4a5a:2')) : winter ? of(hues('e4e2dc:4 5a5e63:3 8a7a62:2 3a3f4a:3 b8ad98:2')) : of(hues('eceae6:18 e2dccc:2 cfd4d8:1')); set({ top: child ? 'cRobe' : way === 'swahili' || way === 'tanzania' || way === 'oman' || nile || way === 'comoros' ? 'mKanzu' : 'mRobe', A: q, B: blend(q, 0x8a7a50, 0.4), bottom: child ? 'cLegs' : 'mLegs', weave: 0, cut: undefined }); if (O.top === 'mKanzu') O.cut = Cut.PLAIN; feet('sandal:8 leather:2 flipflop:2', any([0x3e2b1e, 0x141313, 0x8a6442])); if (F < 16) { if (has(0.5)) set({ drape: 'gilet', da: of(OUTER) }); else if (has(0.4)) set({ drape: 'blanket', da: 0x5a4632 }); } },
    abaya: () => { if (m) return make.robe!(); const gulf = /khaleej|saudi|yemen|oman|iraq|arab-gulf/.test(way), q = gulf || has(0.6) ? of(hues('0c0c0e:22 1a191d:4 2c2723:1 252a35:2 4a4038:1')) : of(hues('1a191d:3 2f3a4c:2 4a3a44:2 5a5246:2 33463c:1')); set({ top: 'fAbaya', bottom: 'fLegs', A: q, B: blend(q, 0xc0b8a8, 0.35), weave: has(0.25) ? 0.5 : 0 }); feet(hot ? 'sandal:4 flat:4 sneaker:3' : 'flat:3 sneaker:5'); },
    djellaba: () => { const q = f ? of(hues('7a2f4a:2 2c5a58:2 4a3f6a:2 b08a5a:3 8a8f96:2 1d2438:2 a8587a:2 6a7a4a:1 17181a:2')) : of(hues('6b5640:4 8a8a86:3 d8ceb8:4 4a4038:3 3a3f48:2')); set({ top: f ? 'fDjellaba' : 'mDjellaba', bottom: f ? 'fLegs' : 'mLegs', A: q, B: blend(q, f ? 0xe0c890 : 0x1a1512, 0.55), weave: f ? (has(0.15) ? Weave.BROCADE : 0) + 0.5 : has(0.55) ? Weave.PIN : 0 }); feet(m ? 'slipper:5 sandal:3 sneaker:3' : 'slipper:3 sandal:4 flat:3 sneaker:2', any([0xd8b848, 0xc9b99a, 0x8a5a30, 0x2b2622])); if (m && F < 17 && has(0.35)) O.hat = 'pointed'; },
    kaftan: () => {
      if (child) return kid();
      if (m) { const q = of(hues('eceae6:5 cfd6de:3 1d2a4c:3 6b7f96:2 4a5a4a:2 7a3a3a:1 2b2b30:2 b8a88c:2')); set({ top: 'mKaftan', bottom: 'mDress', A: q, a: q, B: blend(q, 0xe8d8a0, 0.6), weave: 0.5 * (has(0.3) ? 1 : 0), low: Low.PLAIN }); feet('leather:4 sandal:4 slipper:2'); return; }
      if (way === 'morocco' || way === 'oman' || way === 'algeria') { const q = any(PAIRS); set({ top: 'fKaftan', bottom: 'fLegs', A: q[0], B: q[1], C: q[1], weave: (has(0.4) ? Weave.BROCADE : 0) + 0.5 }); feet('slipper:3 sandal:4 flat:3'); return; }
      const ik = way !== 'turkmen' && way !== 'kurd' && has(0.5), q = any(ik ? [[0x1d2440, 0xd8932c, 0xb3283a], [0x17181a, 0xe8d8b0, 0x8c2f5c], [0x7a1e28, 0xe8c060, 0x1f4a5a], [0x2a5a44, 0xe8d8b0, 0xc8553a]] : PAIRS.map((v) => [v[0], v[1], v[1]])); set({ top: way === 'turkmen' ? 'fMaxi' : 'fTunic', bottom: way === 'turkmen' ? 'fLegs' : 'fSalwar', A: q[0], B: q[1], C: q[2], weave: ik ? Weave.IKAT : has(0.6) ? Weave.FLOWERS : 0.5, a: ik ? q[0] : q[0], lowWeave: ik ? Weave.IKAT : 0, b: q[1], c: q[2] }); feet('flat:5 sandal:4 slipper:1'); over(true);
    },
    kurta: () => { if (f) return make.salwar!(); const q = of(hues('eceae6:9 e4dcc8:4 b9c8dc:2 c98b2e:2 d8b0a0:1 7a8a6a:1 2f3a52:3 7a2f34:1 8a8f96:2 a8683a:1')); set({ top: child ? 'cKurta' : 'mKurta', A: q, B: blend(q, 0xc8a050, 0.6), weave: has(0.35) ? 0.5 : has(0.1) ? Weave.PIN : 0, bottom: child ? 'cLong' : one('mSalwar:4 mChuri:3 mStraight:3'), a: has(0.75) ? 0xe6e2d8 : q, low: Low.PLAIN }); if (O.bottom === 'mStraight') { O.a = of(DENIM); O.low = Low.JEANS; } if (!child && has(0.18)) set({ drape: 'waistcoat', da: of(hues('1d2433 2b2622 6b5a44 5a2630 3c4433')) }); feet('sandal:5 slipper:3 leather:2 flipflop:2'); over(false); },
    salwar: () => {
      if (child) { const q = print(SARI); set({ top: 'cKurta', bottom: 'cLong', ...q, weave: Weave.BUTI, a: q.B }); return; }
      if (m) { const q = of(hues('e4e2dc:6 8a97a5:4 6b7280:3 a89878:3 3f3a36:3 1f2126:3 5a6650:1 c8bca4:3')); set({ top: 'mKameez', bottom: 'mSalwar', A: q, a: q, B: q, weave: 0, low: Low.PLAIN }); feet('sandal:7 leather:2 slipper:2', any([0x2b2622, 0x5b3d28, 0x141313])); if (way === 'pathan' && has(0.4) || F < 18 && has(0.5)) set({ drape: 'waistcoat', da: of(hues('17181a 2b2622 1d2433 5a4a38')) }); else if (F < 14) set({ drape: 'blanket', da: of(hues('6b5a44 8a8a86 4a4038')) }); else if (has(0.15)) set({ drape: 'sash', da: of(hues('e4e2dc 8a7a62 3a3f3a')), drapeWeave: has(0.3) ? Weave.SHUKA : 0, db: 0x23283a, dc: 0xe4e2dc }); return; }
      const q = print(loud(1.3) ? SARI : PAIRS.map((v) => [v[0], v[1], v[1]])), p = r(); set({ top: 'fKameez', ...q, weave: p < 0.32 ? Weave.BUTI : p < 0.55 ? Weave.FLOWERS : p < 0.68 ? Weave.BROCADE : 0, bottom: one('fChuri:5 fSalwar:4 fStraight:1'), low: undefined, a: has(0.45) ? O.A : has(0.5) ? 0xe6e2d8 : q.B, lowWeave: 0, drape: 'dupatta', da: has(0.5) ? q.B : blend(q.A, 0xf0e8d8, 0.55), db: q.A, dc: q.C, drapeWeave: (has(0.3) ? Weave.BUTI : 0) + 0.5 }); if (has(0.6)) O.weave += 0.5; if (O.bottom === 'fStraight') { O.a = of(DENIM); O.low = Low.JEANS; } feet('sandal:6 flat:4 slipper:2 flipflop:2'); if (F < 16) { set({ top: 'fCardigan', A: of(KNIT), inner: q.A, weave: 0, bottom: 'fSalwar', a: q.A, drape: 'shawl', da: q.A, drapeWeave: 0.5 }); }
    },
    sari: () => {
      if (child) return make.salwar!();
      if (way === 'sudan' || way === 'moor' || way === 'touareg') { const q = any(PAIRS); set({ top: 'fMaxi', bottom: 'fLegs', A: q[0], B: q[1], C: q[1], weave: has(0.5) ? Weave.FLOWERS : 0, drape: 'shawl', da: q[0], db: q[1], dc: q[1], drapeWeave: has(0.5) ? Weave.FLOWERS : 0 }); feet('sandal'); return; }
      const q = print(SARI), p = r(), w = p < 0.4 ? Weave.BUTI : p < 0.6 ? Weave.FLOWERS : p < 0.68 ? Weave.CHECK : 0; all(q, w + 0.5); set({ top: 'fCholi', cut: Cut.PLAIN, A: has(0.6) ? q.B : q.C, weave: 0, bottom: 'fSari', drape: 'pallu' }); feet('sandal:6 flipflop:4 slipper:1'); if (F < 17) set({ top: 'fCardigan', cut: undefined, A: of(KNIT), inner: q.C });
    },
    sarong: () => {
      if (child) return kid();
      if (way === 'maya') { if (m) return everyday(); const q = any(WOVEN), z = any(WOVEN); set({ top: 'fHuipil', A: q[0], B: q[1], C: q[2], weave: has(0.65) ? Weave.FLOWERS : Weave.BANDS, bottom: 'fCorte', a: z[1], b: z[0], c: z[2], lowWeave: has(0.6) ? Weave.IKAT : Weave.BANDS, drape: has(0.3) ? 'bundle' : 'none', da: z[0], db: z[1], dc: z[2], drapeWeave: Weave.BANDS }); feet('sandal:6 flat:3'); if (F < 14) set({ top: 'fCardigan', A: of(KNIT), inner: q[0], weave: 0 }); return; }
      const pacific = /samoa|fiji|melanesia/.test(way), plaid = /bangladesh|east-india|burma|yemen|assam|south-india|tamil|ceylon|java|indi|somali/.test(way);
      if (m) {
        F > 24 && has(0.5) ? tee('mTee') : shirt(F > 24 ? 'mShirtShort' : 'mShirt'); if (pacific && has(0.6)) { set({ top: 'mShirtShort', A: of(LIGHT2), weave: Weave.LEAVES, B: 0xf0e8da, C: 0x24473a }); }
        const mundu = /south-india/.test(way) && has(0.5); O.bottom = pacific || /yemen/.test(way) || has(0.12) && plaid ? 'mLungi' : 'mSarong'; O.lowWeave = mundu ? 0.5 : pacific ? 0 : plaid || has(0.6) ? Weave.CHECK : 0; O.a = mundu ? 0xeceae4 : pacific ? of(hues('17181a 23283a 5d6166 6b5a44')) : of(hues('23407c:3 5a2630:3 24473a:3 3a3f48:3 6b7280:2 7a5a3a:2')); O.b = mundu ? 0xc79a3a : of(hues('17181a 2a3a66 e4e2dc 8a2a2a')); O.c = 0xd8d2c4; O.low = Low.PLAIN; feet('flipflop:6 sandal:5'); if (way === 'yemen' && has(0.6)) outer('mBlazer'); return;
      }
      const q = print(pacific ? PAIRS.map((v) => [v[0], v[1], v[1]]) : SARI), bali = way === 'bali'; set({ top: pacific ? 'fShort' : bali || way === 'java' ? 'fEingyi' : one('fEingyi:3 fTeeIn:2 fBlouse:1'), A: has(0.5) ? of(SHIRT) : blend(q.A, 0xf0e8d8, 0.35), weave: 0, B: q.B, bottom: 'fSarong', a: q.A, b: q.B, c: q.C, lowWeave: way === 'lao' ? Weave.BROCADE + 0.5 : pacific ? Weave.LEAVES : has(0.5) ? Weave.IKAT : Weave.FLOWERS, low: undefined }); if (O.top !== 'fShort' && O.top !== 'fTeeIn' && O.top !== 'fBlouse') O.cut = Cut.PLAIN; if (bali) set({ drape: 'none', C: 0xd8a030 }); feet('flipflop:5 sandal:5');
    },
    wrapper: () => {
      if (child) { const q = print(WAX); set({ top: 'cDress', bottom: 'cLegs', ...q, weave: Weave.WAX }); if (m) { kid(); O.weave = Weave.WAX; O.A = q.A; O.B = q.B; O.C = q.C; } feet('sandal:4 flipflop:4'); return; }
      if (m) { shirt('mShirtShort'); Object.assign(O, print(WAX)); O.weave = Weave.WAX; O.bottom = 'mStraight'; O.a = of(CHINO); feet('leather:3 sandal:4'); return; }
      const q = print(WAX), k = r(); all(q, Weave.WAX); if (k < 0.34) { set({ top: 'fWrapTop', cut: Cut.PLAIN, bottom: 'fWrap' }); } else if (k < 0.62) set({ top: 'fKaba', cut: Cut.PLAIN, bottom: 'fLegs' }); else { tee(has(0.6) ? 'fTee' : 'fTeeIn'); O.bottom = 'fWrap'; } if (has(0.14)) set({ drape: 'bundle', ...(has(0.5) ? { da: any(WAX)[0] } : {}) }); feet('sandal:6 flipflop:5 flat:2'); O.shoeHex = any([0x2b2622, 0x8a6442, 0x141313, 0xc89a48]); if (F < 16) { knit('fCardigan'); O.inner = q.A; }
    },
    boubou: () => {
      if (child) return kid();
      const rich = has(0.55), q = any(PAIRS), pale = of(hues('eceae6:4 8fb0cf:4 1d2a4c:2 4f87b8:3 c8b890:2 6b4a7a:1 2c6a58:1'));
      if (f) { const x = rich ? { A: q[0], B: q[1], C: q[1] } : print(WAX); set({ top: 'fBoubou', cut: Cut.PLAIN, bottom: 'fLegs', ...x, weave: rich ? Weave.BROCADE + 0.5 : Weave.WAX }); } else { const big = has(way === 'moor' || way === 'touareg' ? 0.8 : 0.42), c = way === 'moor' ? of(hues('8fb0cf:6 eceae6:4')) : pale; set({ top: 'mKaftan', bottom: 'mDress', A: c, a: c, B: blend(c, 0xe8d8a0, 0.6), weave: big ? 0 : 0.5, low: Low.PLAIN, drape: big ? 'agbada' : 'none', da: c, db: blend(c, 0xf0e0b0, 0.5), dc: c, drapeWeave: has(0.3) ? Weave.BROCADE : 0 }); }
      feet('sandal:5 slipper:5 leather:2', any([0xe4e2dc, 0x5b3d28, 0x141313, 0xc89a48]));
    },
    shuka: () => {
      if (way === 'sotho') { everyday(); const q = any(WOVEN); set({ drape: 'blanket', da: q[1], db: q[2], dc: q[0], drapeWeave: Weave.BROCADE + 0.5, scarf: false }); return; }
      const cloth = () => any([[0x9c1a1e, 0x14162a, 0xd8d2c4], [0x9c1a1e, 0x14162a, 0xd8d2c4], [0xa82a24, 0x2a1a5a, 0xe0b040], [0x5a2a7a, 0x16162a, 0xc86a9a], [0x23407c, 0x14162a, 0xc8302c]] as const), a = cloth(), b = cloth(); set({ top: f ? 'fShuka' : 'mShuka', bottom: f ? 'fLegs' : 'mLegs', A: a[0], B: a[1], C: a[2], weave: has(0.8) ? Weave.SHUKA : Weave.STRIPES, drape: has(F < 20 ? 0.75 : 0.45) ? 'blanket' : 'none', da: b[0], db: b[1], dc: b[2], drapeWeave: Weave.SHUKA }); if (child) set({ top: 'cTunic', bottom: 'cLegs', drape: 'none', weave: Weave.SHUKA }); if (child) O.cut = Cut.PLAIN; feet('sandal:9 sneaker:1', 0x1c1917);
    },
    poncho: () => { everyday(); if (child) return; if (m) shirt('mShirt'); O.weave = 0; O.scarf = false; if (way === 'ecuador') { set({ drape: 'poncho', da: has(0.7) ? 0x1d2440 : 0x7a1e28, drapeWeave: 0, bottom: 'mWide', a: 0xe6e2d8, low: Low.PLAIN }); } else { const q = any(WOVEN); set({ drape: 'poncho', da: q[0], db: q[1], dc: q[2], drapeWeave: Weave.BANDS, bottom: 'mStraight', a: 0x23242a, low: undefined }); } feet('sandal:5 leather:3 boot:2', 0x2b2622); },
    pollera: () => {
      if (m) return make.poncho!(); if (child) return kid();
      const h = of(LIGHT2), q = any(WOVEN); set({ top: F > 15 && has(0.4) ? 'fBlouse' : 'fChompa', cut: undefined, A: loud(1.4) ? of(LIGHT2) : of(KNIT), inner: has(0.6) ? 0xeceae5 : of(LIGHT2), weave: 0, bottom: way === 'ecuador' ? 'fMaxiSkirt' : 'fPollera', a: way === 'ecuador' ? 0x1b1c24 : has(0.25) ? 0x1b1c20 : h, b: any([0xe8c060, 0xeae8e2, 0xc8455a, 0x2a5a44]), c: q[2], lowWeave: 0.5, tights: has(0.5) ? 0x8a6a50 : -1 }); if (has(0.62)) set({ drape: 'bundle', da: q[0], db: q[1], dc: q[2], drapeWeave: Weave.BANDS }); else if (has(0.6)) set({ drape: 'shawl', da: of(hues('8a7a62 cfc6b5 7a2f4a 2c5a58 5d6166')), drapeWeave: 0 }); feet('flat:6 sandal:3 sneaker:2');
    },
    deel: () => { if (child) return kid(); const q = of(m ? hues('23407c:4 3a3f2c:3 5a3a2a:4 4a2a34:2 1d2433:3 6b5a34:2') : hues('7a2f4a:3 23407c:3 2c5a58:3 8a3a3a:2 5a3a6a:2 b08a3a:1')); set({ top: m ? 'mDeel' : 'fDeel', bottom: m ? 'mStraight' : 'fStraight', a: 0x1d1e22, low: Low.PLAIN, A: q, B: blend(q, 0xd8b060, 0.65), C: m ? any([0xe08a1c, 0xd8b030, 0x3f7f4a]) : any([0xd8b030, 0x2c5a8a, 0xc8455a]), weave: Weave.BROCADE, sash: m ? 4.5 : 2.5 }); feet('tall:6 boot:4', 0x2b1d14); O.tuck = 0.33; },
    chuba: () => {
      if (child) return kid();
      if (way === 'bhutan') { const q = any(WOVEN); if (m) set({ top: 'mChuba', bottom: 'mLegs', A: q[0], B: 0xeceae5, C: 0x3a2a24, weave: has(0.6) ? Weave.CHECK : Weave.BANDS, sash: 1.5, tights: 0x1b1c20, shoe: 'leather' }); else set({ top: 'fJeogori', cut: Cut.CROSSED, A: of(LIGHT2), B: q[2], weave: Weave.BROCADE, bottom: 'fSarong', a: q[0], b: q[1], c: q[2], lowWeave: Weave.BANDS, shoe: 'flat' }); if (O.top === 'mChuba' && O.weave === Weave.CHECK) O.B = 0x2a1a1a; return; }
      if (m) { set({ top: 'mChuba', bottom: 'mStraight', A: of(hues('2b211a:5 1b1a1c:4 4a3a2c:2 5a5248:2')), B: any([0x8a6a38, 0x5a2222, 0x4a3a2c]), C: any([0x7a2a2a, 0x2c3a5a, 0x9a5a30]), weave: 0, sash: 3.5, a: 0x1b1c20 }); feet('tall:4 boot:4 leather:2', 0x1c1512); O.tuck = 0.3; }
      else { set({ top: 'fChuba', bottom: 'fLegs', A: of(hues('17181a:5 2b211a:3 23283a:3 4a2630:2 3a3f48:2')), inner: any([0xd8b0b8, 0xb3283a, 0x6a9a9a, 0xe4dcc8, 0xc8659a, 0x4f87b8]), B: 0x141316, C: 0x5a4632, weave: has(0.3) ? Weave.BROCADE : 0, sash: 1.2, under: true, drape: years > 26 && has(0.75) ? 'apron' : 'none', da: 0x8a2a4a, db: 0x2f7f6a, dc: 0xe0a93c, drapeWeave: Weave.BANDS }); feet('flat:3 leather:3 sneaker:3'); if (F < 8 && has(0.6)) set({ top: 'fCoat', A: of(WOOL), drape: 'none', under: false, bottom: 'fMaxiSkirt', a: 0x1b1c20 }); }
    },
    aodai: () => { if (m || child) return everyday(); const q = any([[0xeceae5, 0xeceae5], [0xeceae5, 0xeceae5], [0xb3283a, 0xeceae5], [0xc8708a, 0xeceae5], [0x2f5f9a, 0xeceae5], [0x5a3a7a, 0xe4dcc8], [0xd8b04a, 0xeceae5], [0x24584a, 0x17181a]]); set({ top: 'fAodai', cut: Cut.PLAIN, A: q[0], B: blend(q[0], 0xf4e8c8, 0.75), C: 0x8a6a40, weave: has(0.4) && q[0] !== 0xeceae5 ? Weave.FLOWERS : 0, bottom: 'fWide', a: q[1], low: Low.PLAIN }); feet('flat:4 sandal:4', 0xd8d2c6); },
    yukata: () => { const q = f ? any([[0x23407c, 0xeceae5, 0xc8455a], [0xeceae5, 0x8a4a86, 0x3f7f4a], [0xc8708a, 0xf0e8da, 0x7a2f4a], [0x5a3a6a, 0xe4c8d8, 0xd8b04a], [0x2c6a6a, 0xf0e8da, 0xc8553a], [0x9c2a34, 0xf0dca0, 0x24473a]]) : any([[0x23283a, 0x5d6b86, 0x8a8a86], [0x3a3f48, 0x6b7280, 0x17181a], [0x4a5a6a, 0xc8ccd0, 0x23283a], [0x5a4a3a, 0x8a7a62, 0x17181a]]); if (child) { set({ top: 'cRobe', cut: Cut.CROSSED, bottom: 'cLegs', A: q[0], B: q[1], C: q[2], weave: Weave.FLOWERS }); feet('flipflop'); return; } set({ top: f ? 'fYukata' : 'mYukata', bottom: f ? 'fLegs' : 'mLegs', A: q[0], B: f ? blend(q[0], q[1], 0.5) : q[0], C: f ? any([0xd8a030, 0xc8455a, 0xe4dcc8, 0x2c5a8a]) : any([0x17181a, 0x8a7a62]), weave: f ? (has(0.75) ? Weave.LEAVES : Weave.FLOWERS) : has(0.6) ? Weave.PIN : 0, sash: f ? 9 : 3.5 }); feet('flipflop', f ? 0xc8455a : 0x17181a); O.sock = 0xeceae5; },
    hanbok: () => { if (child) return kid(); if (m) { set({ top: 'mJeogori', bottom: 'mSalwar', A: any([0xe4dcc8, 0x6b7f96, 0x4a5a7a]), B: 0xeceae5, C: 0x8a2a4a, weave: Weave.BROCADE, a: any([0x8a8f96, 0x5a4a5a, 0xcfc6b5]), low: Low.PLAIN, drape: has(0.4) ? 'waistcoat' : 'none', da: 0x2c3a5a }); feet('slipper'); return; } const q = any([[0xeceae5, 0xb3283a], [0xf0d8d8, 0x23407c], [0xd8c060, 0xb3283a], [0xb8d0c8, 0xc8708a], [0xe4dcc8, 0x5a3a7a], [0xc8a8c8, 0x2c5a8a]]); set({ top: 'fJeogori', bottom: 'fChima', A: q[0], B: q[1], C: q[1], weave: Weave.BROCADE, a: q[1], b: blend(q[1], 0xf0e0b0, 0.7), c: 0xe0c060, lowWeave: has(0.6) ? 0.5 : 0, low: undefined }); feet('slipper', 0xe4e2dc); },
    monk: () => { const lama = place.kin.some((k) => /tibet|bhutan|mongol/.test(k.way ?? '')) || way === 'nepal', east = /^(JP|KR|CN|TW|HK|VN)$/.test(cc), q = lama ? 0x5a1a24 : east ? of(hues('5d6166 8a7a62 6b5a44')) : cc === 'MM' ? 0x6a2218 : of(hues('b8601c:5 a84a18:3 c87a20:2')); O.bald = true; if (east && !lama) set({ top: 'mYukata', bottom: 'mLegs', A: q, B: q, C: blend(q, 0x14110e, 0.4), sash: 1.4, weave: 0 }); else if (f) set({ top: 'fMaxi', cut: Cut.PLAIN, bottom: 'fLegs', A: 0xd89aa0, B: 0xb8601c, drape: 'sash', da: 0xb8601c, weave: 0 }); else set({ top: 'mMonk', bottom: 'mLegs', A: q, B: q, weave: 0, drape: lama || has(0.5) ? 'sash' : 'none', da: blend(q, 0x1a0a0a, 0.12), drapeWeave: 0 }); if (child) set({ top: 'cTunic', cut: Cut.PLAIN, bottom: 'cLegs', A: q }); feet(lama ? 'leather:2 sneaker:2 sandal:1' : 'sandal:3 flipflop:3 bare:2', 0x4a2a1c); },
    habit: () => { if (m) return make.cassock!(); const q = any([0x1b1c20, 0x3a3f48, 0x23283a, 0x6b5a44, 0xd8d4ca]); set({ top: 'fHabit', cut: Cut.PLAIN, bottom: 'fLegs', A: q, weave: 0, hat: 'habit', ha: q === 0xd8d4ca ? 0x23283a : q, shoe: 'flat', shoeHex: 0x141313, tights: 0x1b1c20 }); },
    cassock: () => { if (f) return make.habit!(); set({ top: 'mCassock', bottom: 'mDress', A: 0x111113, a: 0x111113, C: has(0.8) ? 0x111113 : 0x7a1a4a, weave: 0, shoe: 'leather', shoeHex: 0x141313 }); },
    vestment: () => {
      if (f || child) return make.habit!();
      if (style === 'vestment' && has(0.16)) return make.choir!();
      const c = of(hues('f1eee6:8 e9e2d0:5 f4f1ea:5 e6dcc0:3 dcc994:2 d8bd78:1')), gold = has(0.76) ? any([0xb8923e, 0xb8923e, 0xa87c30]) : 0x8a2a30, bishop = style === 'bishop';
      set({ top: 'mAlb', bottom: 'mLegs', A: 0xf3f1ec, B: 0xe9e6de, weave: 0, cut: Cut.PLAIN, drape: 'chasuble', da: c, db: gold, dc: c, drapeWeave: 0, ribbon: has(0.8) ? 1 : 0, hat: bishop ? 'mitre' : has(0.14) ? 'kippah' : 'none', hb: gold, ha: bishop ? any([0xf1eee7, 0xf4f2ec, 0xe8e2d2]) : has(0.4) ? 0x8a1219 : 0x701c58, shoe: 'leather', shoeHex: 0x141313 });
    },
    bishop: () => make.vestment!(),
    choir: () => {
      if (f || child) return make.habit!();
      const rank = r(), q = rank < 0.34 ? 0x5c1c52 : rank < 0.42 ? 0x7c1420 : 0x131315;
      set({ top: 'mCassock', bottom: 'mDress', A: q, a: 0x131315, C: q, weave: 0, shoe: 'leather', shoeHex: 0x141313 });
      if (rank < 0.42) set({ hat: 'kippah', ha: q });
      if (rank < 0.36 || rank > 0.62) set({ drape: 'surplice', da: any([0xeceae4, 0xe6e2d8, 0xf0eee8]), drapeWeave: 0 });
    },
    formal: () => {
      if (child) return make.smart!();
      const dark = of(hues('121214:9 191a20:5 1d2230:4 2a2c30:2'));
      if (m) set({ top: 'mBlazer', bottom: 'mDress', A: dark, a: dark, inner: has(0.93) ? 0xeceae5 : 0xc8d4e2, B: has(0.5) ? of(hues('121214 1d2230 2b2d33')) : of(TIE), weave: Weave.TIE, low: undefined, shoe: 'leather', shoeHex: 0x141313 });
      else {
        make.smart!();
        const q = has(0.82) ? 0x141416 : of(hues('1d2230:3 e6e2d8:2 5a2630:1 3a4a5a:1'));
        set({ A: q, a: has(0.85) ? q : 0x141416, weave: 0, inner: has(0.6) ? 0x141416 : 0xe4e0d8 });
        if (has(0.24)) set({ hat: 'headscarf', ha: 0x131315, hb: 0x131315, hc: 0x131315, hatWeave: 0 });
      }
    },
  };
  (make[style] ?? everyday)();

  // ---- a side's colours
  // in hard frost nobody leaves a coat open or goes in thin shoes, and in the hardest wool gives way to down
  if (F < -4 && !child) {
    if (O.top === 'mCoatOpen') O.top = 'mCoat'; else if (O.top === 'fCoatOpen') O.top = 'fCoat';
    if (F < -18 && [Cut.COAT, Cut.KNIT, Cut.SUIT].includes(CUT[O.top]) && /^(everyday|street|smart|formal)$/.test(style) && has(CUT[O.top] === Cut.COAT ? 0.6 : 1)) outer(one(f ? 'fDown:6 fPark:3 fPuffer:1' : 'mPark:6 mPuffer:4'));
    if (F < -10 && /^(sneaker|leather|flat|slipper)$/.test(O.shoe)) { O.shoe = F < -18 && has(0.3) ? 'snow' : 'boot'; O.shoeHex = of(hues('1b1a1a:6 3a2c22:3 5b4a38:2 8a7458:1')); }
    if (F < -18 && /Coat|Down|Park|Puffer/.test(O.top)) O.scarf = O.scarf || has(0.4);
  }
  if (wish.kit) { const [a, b, c, n] = wish.kit; set({ top: child ? 'cTee' : f ? 'fJersey' : 'mJersey', cut: Cut.JERSEY, A: a, B: b, C: b, weave: 0, bottom: child ? 'cShorts' : f ? 'fKit' : 'mKit', a: c, b: b, low: Low.SPORT, lowWeave: 0, drape: 'none', scarf: false, number: n, tights: -1, sock: a, shoe: 'sneaker', prop: 'none', hat: 'none' }); }

  // ---- what is on the head: what is worn there anyway, then what the weather asks for
  const local = child ? 'none' : wish.cover ?? (O.hat !== 'none' || wish.kit ? 'none' : likely(f ? kin.cover.f : kin.cover.m, 'none'));
  const headcloth = () => { if (style === 'sari' && way !== 'sudan' && way !== 'moor') return { ha: O.da, hb: O.db, hc: O.dc, hatWeave: O.drapeWeave }; if (/abaya/.test(O.top.toLowerCase()) && has(0.75)) return { ha: O.A, hatWeave: 0 }; const q = loud() ? of(LIGHT2) : of(hues('17181a:6 cfc6b5:4 e4dccb:4 8a8f96:3 232c45:3 b0988a:4 6b5a54:3 4a5a66:2 7a5a63:2')); return { ha: q, hb: q >> 16 > 140 ? 0x8a4a54 : 0xe4dccb, hc: 0x5a6a5a, hatWeave: has(0.18) ? Weave.FLOWERS : 0 }; };
  const put: Partial<Record<Cover, () => void>> = {
    cap: () => set({ hat: 'cap', ha: has(0.7) ? of(hues('17181a:8 23283a:5 5d6166:3 a3947a:3 e4e1d8:3 3c4433:2')) : of(GIFT), hb: has(0.55) ? 0xe4e1d8 : O.ha }),
    sunhat: () => /andes|aymara|ecuador|tibet/.test(way) ? set({ hat: f ? 'fedora' : 'fedora', ha: of(hues('e4dccb:4 6b5a44:4 2b2622:4 a3947a:2')), hb: 0x17181a }) : set({ hat: 'sunhat', ha: of(hues('e4dccb:4 cfc0a0:3 23283a:2 17181a:2 8a7a62:2')) }), straw: () => set({ hat: 'straw', ha: 0xc8ac78, hb: any([0x17181a, 0x5a2630, 0x23283a]) }), conical: () => set({ hat: 'conical', ha: 0xcdb98a, ribbon: 1 }),
    headscarf: () => { set({ hat: 'headscarf', ...headcloth() }); O.hatWeave = has(0.5) ? Weave.FLOWERS : 0; }, hijab: () => set({ hat: /khaleej|saudi|yemen|iran/.test(way) || has(0.12) ? 'shayla' : 'hijab', ...headcloth() }), niqab: () => set({ hat: 'niqab', ha: has(0.92) ? (O.top === 'fAbaya' ? O.A : 0x0e0e10) : 0x3a3230, hatWeave: 0 }),
    dupatta: () => { const own = O.drape === 'dupatta' || O.drape === 'pallu'; set({ hat: 'dupatta', ...(own ? { ha: O.da, hb: O.db, hc: O.dc, hatWeave: O.drapeWeave } : headcloth()) }); if (O.drape === 'dupatta') O.drape = 'none'; else if (O.drape === 'pallu') O.drape = 'palluUp'; },
    headwrap: () => { const jew = way === 'dati' || way === 'haredi', same = O.weave === Weave.WAX || O.weave === Weave.BROCADE + 0.5, q = same && has(0.6) ? [O.A, O.B, O.C] : any(WAX); set({ hat: !jew && has(style === 'wrapper' || style === 'boubou' ? 0.16 : 0) ? 'gele' : 'wrap', ha: jew ? of(hues('23283a 5a2630 cfc6b5 17181a 6b7f96')) : has(same ? 0.8 : 0.45) ? q[0] : of(LIGHT2), hb: q[1], hc: q[2], hatWeave: jew ? 0 : same ? Math.floor(O.weave) : has(0.45) ? Weave.WAX : 0 }); },
    turban: () => { if (way === 'sikh' || way === 'asian-west' || way === 'punjab') set({ hat: 'dastar', ha: of(hues('17181a:5 23283a:6 c85a1c:3 7a1e28:3 e4e2dc:2 2f5f9a:2 5a5e63:2 3c4433:1')) }); else if (way === 'touareg' || way === 'moor' || way === 'sahel') set({ hat: 'tagelmust', ha: of(hues('17223e:4 17181a:4 e4e2dc:3 3a5a8a:2')) }); else if (/india/.test(way)) set({ hat: 'big', ha: of(hues('c8402a:4 d8932c:3 e4e2dc:3 b03558:2 3f7f4a:1')) }); else set({ hat: way === 'sudan' ? 'big' : 'turban', ha: of(hues('e4e2dc:7 8a8f96:1 3a3f48:1 cfc6b5:2')), hb: 0x5a4a5a, hatWeave: way === 'oman' ? Weave.BUTI : 0 }); },
    keffiyeh: () => { const white = /khaleej/.test(way) ? 0.8 : way === 'saudi' ? 0.25 : 0.12, p = r(); set({ hat: 'keffiyeh', ha: 0xe8e6e0, hb: /levant|iraq/.test(way) && has(0.45) ? 0x17181a : 0xa8242a, hatWeave: p < white ? 0 : Weave.KUFIYA }); },
    skullcap: () => { if (/uzbek|tajik|uyghur|turkmen|kyrgyz/.test(way)) set({ hat: 'kufi', ha: way === 'tajik' || has(0.7) ? 0x17181a : 0x24473a, hb: 0xe4e2dc, hc: 1 }); else if (/malay|java|aceh/.test(way)) set({ hat: 'kufi', ha: has(0.7) ? 0x121214 : 0xe4e2dc, hb: 0x121214 }); else if (way === 'nepal') set({ hat: 'kufi', ha: 0xb8a08a, hb: 0x5a2a3a, hatWeave: Weave.CHECK }); else if (/africa|nigeria|sene|sahel|swahili|tanz|coast|oman|comoros|sudan/.test(way)) set({ hat: 'kufi', ha: has(0.6) ? 0xe4e0d4 : of(PAIRS.map((v) => [v[0], 1] as const)), hb: 0x8a6a3a, hc: has(0.6) ? 1 : 0 }); else set({ hat: 'skullcap', ha: has(0.85) ? 0xe8e6e0 : 0x2b2b30 }); },
    fez: () => set({ hat: 'fez', ha: 0x7a1a20 }), kippah: () => set({ hat: 'kippah', ha: way === 'haredi' ? 0x121214 : of(hues('17181a:5 23283a:4 3a4a6a:2 6b5a44:1 e4e2dc:1')) }), pakol: () => set({ hat: 'pakol', ha: of(hues('8a7050:4 5a4632:3 8a8a86:2 cfc0a0:1')) }), beanie: () => set({ hat: 'beanie', ha: has(0.75) ? of(KNIT) : of(OUTER2) }), fur: () => set({ hat: 'fur', ha: of(hues('3a2a1e:4 17181a:3 6b5440:3 8a8480:1')) }),
    cowboy: () => set({ hat: 'cowboy', ha: F > 22 && has(0.6) ? 0xcfb988 : of(hues('2b2622:3 6b5440:3 cfc0a0:2 17181a:2')), hb: 0x2b1d14 }), bowler: () => (way === 'haredi' ? set({ hat: 'fedora', ha: 0x121214, hb: 0x1a1a1c }) : set({ hat: 'bowler', ha: of(hues('2b2018:4 17181a:3 6b5440:3 8a7a62:1')), hb: 0x141210 })), chullo: () => { const q = any(WOVEN); set({ hat: 'chullo', ha: q[0], hb: q[1], hc: q[2] }); },
    helmet: () => { const site = style === 'hivis' || style === 'work'; set(site ? { hat: 'hard', ha: any([0xe8c020, 0xeceae5, 0xe07a1c, 0x2f5f9a]) } : style === 'snow' ? { hat: 'helmet', ha: any([0x17181a, 0xeceae5, 0x5d6166, 0x8a2c29, 0x2b5580]), hb: any([0xc87a2a, 0x3a6a8a, 0x6a4a8a]) } : { hat: 'bike', ha: any([0x17181a, 0x17181a, 0xeceae5, 0xb3403a, 0x2f5f9a, 0xc3d62f]) }); },
  };
  if (wish.crash) set({ hat: 'helmet', ha: any([0x17181a, 0x17181a, 0x2b2d31, 0xeceae5, 0x8a2c29, 0x2b4a7d, 0xb9bdc0, 0xc8a028]), hb: 0x0b0c0e });
  else if (!O.bald) put[local as Cover]?.();
  // whoever covers her hair mostly covers arms and legs as well: long sleeves, and a tunic over anything tight
  if (f && !child && !wish.kit && /^(hijab|shayla|niqab)$/.test(O.hat) && has(0.94)) {
    const was = TOPS[O.top], short = !!was && was.sleeve < 0.3;
    if (/^(fDress|fSun|fShift)$/.test(O.top)) { O.top = 'fMaxi'; O.bottom = 'fLegs'; }
    else if (short) { O.top = has(0.45) ? 'fTunic' : F > 22 ? 'fShirt' : 'fBlouse'; O.chest = false; }
    if (/^(fShorts|fKnee|fPencil|fPleated|fLegs|fSkinny)$/.test(O.bottom) && TOPS[O.top].hem > 0.7) { O.bottom = has(0.3) ? 'fMaxiSkirt' : 'fWide'; O.a = of(hues('17181a:5 232c45:3 6b5a54:2 a3947a:2 e4dccb:1')); O.low = undefined; O.lowWeave = 0; }
  }
  if (style === 'hivis' && O.hat === 'none' && has(0.6)) put.helmet!();
  if (style === 'chuba' && O.hat === 'none' && has(0.2)) put.sunhat!();
  if (style === 'deel' && O.hat === 'none') F < -4 ? put.fur!() : has(0.5) && put.cowboy!();
  // a robe lies as it fell on somebody who sits just so
  if (wish.laid && /^(chasuble|surplice)$/.test(O.drape)) O.drape += wish.laid + (own() < 0.5 && O.drape === 'chasuble' ? '2' : '');
  if (wish.laid && /^(mAlb|mCassock)$/.test(O.top)) set({ top: `${O.top}In`, cut: O.top === 'mAlb' ? Cut.PLAIN : Cut.CASSOCK, bottom: `mGown${wish.laid}`, a: O.A, low: Low.SKIRT });
  const tops = TOPS[O.top] ? O.top : 'mTee', G = TOPS[tops], hooded = G.collar === 'hood';
  if (was && O.hat === 'none' && !child && !photo && !O.bald && !wish.kit && /^(everyday|smart|work|street)$/.test(style) && was.hats[f ? 0 : 1] && has(was.hatted[f ? 0 : 1] * (years > 40 || first >= 1970 ? 1 : 0.8))) {
    const h = one(was.hats[f ? 0 : 1]);
    if (h === 'fedora' || h === 'flat') set({ hat: h, ha: of(hues('3a3632:4 5b5a56:4 6b5a44:4 23262e:3 8a7d66:2')), hb: 0x1b1a1a }); else put[h as Cover]?.();
  }
  if (O.hat === 'none' && !photo && !O.bald && !wish.kit && !/vestment|bishop|choir|formal/.test(style)) {
    const u = r();
    if (child) { if (F < 7 && u < 0.7) set({ hat: 'beanie', ha: of(GIFT) }); else if (F > 24 && bright && u < 0.25) put.cap!(); }
    else if (F < -9) { if (u < 0.30 && /^(RU|MN|KZ|CN|KG|UA|BY|FI|CA|US|GL)$/.test(cc)) put.fur!(); else if (u < 0.80) put.beanie!(); else if (hooded) set({ hat: 'hood' }); } else if (F < 1) { if (u < 0.55) put.beanie!(); else if (hooded && falls) O.hat = 'hood'; } else if (F < 8) { if (u < 0.22) put.beanie!(); }
    else if (F > 21 && bright) { if (u < 0.09 + (style === 'hike' ? 0.4 : 0) + (style === 'beach' ? 0.08 : 0)) put.cap!(); else if (f && u < 0.16 + (style === 'beach' ? 0.1 : 0) || style === 'hike' && u < 0.6) put.sunhat!(); }
    else if (years < 28 && u < 0.05) put.cap!();
  }
  // ---- a day of rain: many came out in something for it
  if (damp && O.hat === 'none' && F < 27 && !wish.kit && !child && (!hooded && CUT[O.top] === Cut.ZIP || CUT[O.top] === Cut.TEE && F < 22) && has(0.6)) { const c = outHue(); set({ top: f ? 'fRain' : 'mRain', cut: undefined, weave: 0, A: c }); }
  if (O.hat === 'hood' || O.hat === 'pointed') set({ ha: O.A, hatWeave: O.hat === 'pointed' ? O.weave % 1 ? 0 : O.weave : 0, hb: O.B });
  if (O.scarf && O.drape === 'none' && !/^(hijab|shayla|niqab|headscarf|dupatta|keffiyeh|tagelmust|hood)$/.test(O.hat)) { const c = loud(1.2) ? of(LIGHT2) : of(KNIT); set({ drape: 'scarf', da: c, db: blend(c, c >> 16 > 120 ? 0x1b1b1d : 0xe4dccb, 0.7), dc: 0xc8a878, drapeWeave: has(0.25) ? Weave.CHECK : 0 }); }
  if (F < 1 && has(F < -15 ? 0.97 : 0.75)) O.gloves = has(0.8) ? of(hues('141416:7 23283a:1 2e211a:1')) : of(KNIT);

  if (first < 1962 && O.hat === 'cap') set({ hat: 'flat', ha: of(hues('3a3632:4 5b5a56:4 6b5a44:3')) });
  // ---- feet
  if (was && O.shoe === 'sneaker' && O.shoeHex < 0 && !child && !wish.kit && /^(everyday|smart|street|modest)$/.test(style) && F > -4 && !(F > 24 && has(0.2))) {
    O.shoe = style === 'street' ? 'sneaker' : one(was.shoes[f ? 0 : 1]);
    if (O.shoe === 'boot' && first >= 1989) O.shoeHex = of(hues('a87840:4 2b2622:5 5b3d28:3 141313:4')); else if (O.shoe === 'sneaker') O.shoeHex = has(0.7) ? 0xe6e3dc : of(CANVAS);
  }
  if (!(was && F > -4) && O.shoeHex < 0 && O.shoe === 'sneaker' && !child && style !== 'sport' && style !== 'street' && !wish.kit) {
    const k = r(), dressy = O.top === 'mBlazer' || /Coat/.test(O.top);
    if (air.snow && F < 3 && k < 0.34 || F < -15 && k < 0.7) O.shoe = 'snow'; else if (F < -4 || air.snow && F < 5) O.shoe = k < 0.62 ? 'boot' : k < 0.88 ? 'hiker' : 'sneaker'; else if (F > 24 && k < (FEW_SHORTS.test(cc) ? 0.5 : 0.24)) O.shoe = any(['sandal', 'sandal', 'flipflop']); else if (f && (O.bottom === 'fLegs' || /Skirt|Knee|Pencil|Pleat/.test(O.bottom))) O.shoe = k < 0.5 ? 'flat' : F < 14 ? 'tall' : 'sneaker'; else if (F < 12 && k < (f ? 0.42 : 0.24) && !/Shorts|Kit/.test(O.bottom)) O.shoe = 'boot'; else if (dressy && k < 0.75 || !f && years > 50 && k < 0.45) O.shoe = 'leather'; else if (f && k > 0.80) O.shoe = 'flat';
  }
  if (damp && air.wet > 3 && has(0.08)) O.shoe = 'rubber';
  if (child && (air.snow && F < 3 || F < -5)) O.shoe = 'snow';
  // no socks in court shoes under a skirt
  if (f && !child && O.shoe === 'leather' && O.tights < 0 && BOTTOMS[O.bottom]?.skirt) O.shoe = 'flat';
  const canvas = O.shoe === 'sneaker', slim = /Skinny|Churi|Slim|Jogger/.test(O.bottom) || O.bottom.startsWith('fL');
  const tuck = O.tuck || (O.shoe === 'snow' ? 0.27 : O.shoe === 'rubber' ? 0.34 : O.shoe === 'tall' && slim ? 0.39 : O.shoe === 'boot' && slim && O.bottom !== 'mSlim' ? 0.20 : 0);
  if (O.shoeHex < 0) O.shoeHex = canvas ? of(CANVAS) : of(LEATHER);
  if (O.sole < 0) O.sole = canvas ? (O.shoeHex === 0x17181a && has(0.5) ? 0x17181a : 0xdcd9d1) : /sandal|flipflop/.test(O.shoe) ? blend(O.shoeHex, 0x17181a, 0.4) : 0x131211;

  // ---- what they carry
  const rb = r(), longish = G.hem < 0.7 || O.drape !== 'none' && O.drape !== 'scarf', hasBag = O.prop !== 'none';
  if (wish.strap && !hasBag && !photo && !longish && !child) O.prop = 'crossbody';
  else if (!hasBag && !photo && !wish.kit) {
    if (style === 'hike') O.prop = rb < 0.75 ? (rb < 0.35 ? 'hikepack' : 'backpack') : 'none';
    else if (child) O.prop = rb < 0.10 && !G.quilt ? 'backpack' : 'none'; else if (/snow|sport|beach|hivis|monk|vestment|bishop|choir/.test(style)) O.prop = style === 'beach' && rb < 0.15 && O.swim === Swim.NONE ? 'tote' : 'none';
    else if (f) O.prop = rb < 0.22 ? (longish ? 'handbag' : 'tote') : rb < 0.40 ? 'handbag' : rb < 0.50 && !longish ? 'crossbody' : rb < 0.58 ? 'shopping' : rb < 0.66 + (years < 30 ? 0.08 : 0) && !longish ? 'backpack' : 'none';
    else O.prop = rb < (years < 35 ? 0.24 : 0.12) && !longish ? 'backpack' : rb < 0.30 ? 'shopping' : rb < 0.36 && !longish ? 'crossbody' : 'none';
    // a strap across the chest lies on a shirt, and would sink into anything thicker
    if (O.prop === 'crossbody' && /Hood|Puff|Coat|Park|Rain|Zip|Jacket|Knit|Blazer/.test(O.top)) O.prop = f ? 'handbag' : 'none';
  }
  if (first < 1980 && /backpack|tote/.test(O.prop) && style !== 'hike') O.prop = f ? 'handbag' : 'none';
  if (/bundle|agbada|chasuble|surplice|poncho|blanket|shawl|gilet/.test(O.drape) && O.prop !== 'umbrella' && O.prop !== 'none') O.prop = O.drape === 'gilet' ? O.prop : 'none';

  // ---- it rains now: up goes an umbrella, where that is usual, or a hood. Drawn from a stream of its own, so that they are who they were
  let cloth = -1, sort = 0;
  if (wish.rain) {
    const w = stir(seed, 0x5a1d), u = w(), v = w(), k = w();
    const usual = (air.snow ? SNOWY[cc] ?? 0.14 : UMBRELLA.test(cc) ? 0.88 : UMBRELLAS[cc] ?? 0.55) + (f ? 0.10 : 0) - (years < 26 ? 0.12 : 0) - clamp((air.wind - 5) * 0.035, 0, 0.35) - (/pack/.test(O.prop) ? 0.15 : 0);
    const takes = wish.brolly ?? (!child && !wish.kit && !photo && !/conical|helmet|bike|hard/.test(O.hat) && !/sport|snow|hivis|swim/.test(style) && u < (/vestment|bishop|choir/.test(style) ? 0.85 : usual));
    if (takes && !wish.free) {
      O.prop = 'umbrella';
      const own = cc === 'JP' ? 0.42 : cc === 'KR' ? 0.30 : /^(CN|TW|HK)$/.test(cc) ? 0.12 : 0.04, gay = (f ? 0.42 : 0.10) + (/^(CN|TH|VN|ID|MY|PH|LK|TW|KH|MM|LA|GH|NG|CO|EC|PE)$/.test(cc) ? 0.25 : 0);
      if (v < own) { cloth = 0xc9d0d2; sort = 1; } else { const l = k < gay ? BRIGHT : SOBER; cloth = l[Math.floor(w() * l.length)]; if (w() < (f ? 0.03 : 0.08)) sort = 2; }
      // those at an altar are handed white ones, and a miter does not go under it
      if (/vestment|bishop|choir/.test(style)) { cloth = k < 0.8 ? 0xdedcd4 : 0x141416; sort = 0; if (O.hat === 'mitre') set({ hat: 'kippah', ha: 0x701c58 }); }
    } else if (wish.brolly === undefined && O.hat === 'none' && !wish.kit && hooded && O.drape !== 'scarf' && u < 0.9 + (child ? 0.1 : 0)) set({ hat: 'hood', ha: O.A, hatWeave: 0, hb: O.B });
  }

  // ---- hair, beard, glasses
  // drawn afresh from here on, so that nobody has other hair or a beard because it is colder and they have more on
  luckOf = stir(seed, 0x2b7f);
  const rh = r(), coily = curl > 0.72, curly = curl > 0.44;
  let hair = child ? (f ? (coily ? (rh < 0.5 ? 'bun' : 'afro') : rh < 0.4 ? 'pony' : rh < 0.65 ? 'bob' : 'long') : coily ? 'buzz' : 'child')
    : f ? (coily ? (rh < 0.30 ? 'afro' : rh < 0.55 ? 'lowBun' : rh < 0.72 ? 'bun' : rh < 0.86 ? 'long' : 'buzz') : old ? (rh < 0.5 ? 'bob' : rh < 0.75 ? 'lowBun' : 'curly') : curly ? (rh < 0.5 ? 'wavy' : rh < 0.7 ? 'pony' : rh < 0.85 ? 'lowBun' : 'curly') : rh < 0.32 ? 'long' : rh < 0.46 ? 'wavy' : rh < 0.62 ? 'bob' : rh < 0.80 ? 'pony' : rh < 0.92 ? 'lowBun' : 'bun')
      : coily ? (rh < 0.68 ? 'buzz' : rh < 0.86 ? 'none' : 'curly') : '';
  if (!hair) { const bald = smooth(28, 78, years) * [0.5, 0.42, 0.72][family], q = r(); hair = rh < bald * 0.18 ? 'none' : rh < bald ? 'thin' : curly ? (q < 0.5 ? 'curly' : q < 0.8 ? 'crop' : 'buzz') : q < 0.42 ? 'crop' : q < 0.72 ? 'sidePart' : q < 0.84 ? 'wavyMan' : q < 0.95 ? 'buzz' : 'curly'; }
  // how it is worn now, by the young more than the old: shaved sides, a fringe, plaits
  const now = own(), young = smooth(58, 30, years);
  if (child) { if (f && coily) hair = now < 0.35 ? 'braids' : now < 0.6 ? 'puff' : now < 0.75 ? 'cornrows' : hair; else if (f && now < 0.25) hair = 'fringe'; else if (coily && now < 0.35) hair = 'coils'; }
  else if (f && coily) { if (now < 0.30 + 0.25 * young) hair = now < 0.22 ? 'braids' : now < 0.34 ? 'puff' : now < 0.44 ? 'cornrows' : now < 0.52 ? 'locs' : 'curls'; }
  else if (f) { if (curly && ['wavy', 'curly'].includes(hair) && now < 0.6) hair = 'curls'; else if (!curly && ['long', 'bob'].includes(hair) && now < 0.16 + 0.22 * young) hair = 'fringe'; }
  else if (coily) { if (hair === 'curly' || (hair === 'buzz' && now < 0.45 * young)) hair = now < 0.62 ? 'coils' : now < 0.8 ? 'locs' : 'cornrows'; }
  else if (['crop', 'sidePart', 'buzz', 'wavyMan'].includes(hair) && now < 0.42 * young) hair = now < 0.24 ? 'fade' : 'quiff';
  // long straight hair in one plait down the back or in two, as is the way with what they wear
  if (f && !coily && years > 4) {
    const two = /pollera|chuba/.test(style) || way === 'maya', south = /sari|salwar|kurta/.test(style);
    if (now < (style === 'pollera' ? 0.85 : two ? 0.6 : south ? (child ? 0.7 : old ? 0.2 : 0.48) : child ? 0.16 : old ? 0 : 0.045)) hair = two || (child && now < 0.5 * (south ? 0.7 : 0.16)) ? 'plaits' : 'plait';
  }
  if (was && !child && !(f && (coily || old)) && !/^(none|thin|plait|plaits)$/.test(hair)) { const l = was.hair[f ? 0 : coily ? 2 : 1]; if (l && !(old && !f && first >= 1970)) hair = one(l); if (curl > 0.44 && !coily && /^(long|bob|fringe|sidePart|crop)$/.test(hair) && has(0.6)) hair = f ? 'curls' : 'curly'; }
  if (O.bald) hair = 'none';
  const bare = hair, hat = O.hat;
  // one sees into a hood as far as the hair over the brow
  if (hat === 'hood') hair = /^(none|thin|buzz)$/.test(hair) || coily ? (hair === 'none' ? 'none' : 'buzz') : 'crop';
  else if (hat !== 'none') hair = UNDER[hat] ?? (['pony', 'bun', 'puff'].includes(hair) ? 'lowBun' : hair === 'curls' ? 'wavy' : hair === 'fringe' ? 'long' : ['long', 'wavy', 'bob', 'lowBun', 'braids', 'locs', 'cornrows', 'plait', 'plaits'].includes(hair) ? hair : hair === 'none' ? 'none' : f || coily || hair === 'buzz' || hair === 'fade' ? 'buzz' : 'under');
  // a bishop is no young man: under a miter there is gray hair round the ears, or a bald one's wreath
  if (hat === 'mitre' && !coily && stir(seed, 0x2a11)() < 0.85) hair = 'under';
  const beardy = way === 'sikh' || way === 'haredi' ? 1 : /pathan|pakistan|saudi|khaleej|oman/.test(way) || local === 'skullcap' ? 0.72 : family === 1 ? 0.10 : 0.34, rbz = r(), shaven = f || child || years < 18 || O.bald, whole = shaven ? 0 : rbz < beardy * 0.45 || beardy === 1 ? 2 : rbz < beardy ? 1 : 0;
  // of those with a beard some let it grow; a moustache, or that and a chin, where they are worn
  const trims = stir(seed, 0x1f35), tash = /^(IN|PK|BD|NP|LK|TR|IQ|SY|JO|EG|IR|AZ|MX|GT|HN|SV|BO|PE)$/.test(cc) ? 0.30 : 0.05, u = trims(), beard = shaven ? 0 : whole === 2 ? (beardy === 1 ? 2.35 + 0.6 * u : beardy > 0.5 ? 2 + 0.6 * u * u : u < 0.16 ? 4 : 2 + 0.3 * u * u) : u < tash * (0.5 + smooth(24, 50, years)) ? 3 : whole;
  const rings = f ? (trims() < (/^(IN|PK|BD|NP|LK|NG|GH|SN|ML|ET|KE|BR|CO|MX|GT|PE|BO)$/.test(cc) ? 0.85 : child ? 0.16 : 0.5) ? (trims() < (child ? 0.05 : 0.45) ? 2 : 1) : 0) : !child && years < 45 && trims() < 0.05 ? 1 : 0;
  const dim = !bright || F < -20 || wish.rain, shades = dim || child || hat === 'niqab' ? 0 : style === 'snow' ? 0 : /vestment|bishop|choir/.test(style) ? 0.04 : [0.12, 0.09, 0.26][family] * (F > 18 ? 1 : 0.5), glasses = child ? (has(0.08) ? 1 : 0) : has(shades) ? 2 : has((old ? 0.45 : family === 1 ? 0.36 : 0.17) * (kin.bright > 0.6 ? 0.6 : 1)) ? 1 : 0;

  // a young child's head is nearly as big as a grown-up's
  const headScale = child ? 1 + (1.75 / height - 1) * 0.62 : f ? 1.02 + (1.63 / height - 1) * 0.4 : 1 + (1.76 / height - 1) * 0.4;
  const cut = O.cut ?? CUT[tops] ?? Cut.PLAIN, low = O.low ?? LOW[O.bottom] ?? (G.hem < 0 ? Low.PLAIN : /Skirt|Knee|Pencil|Pleat|Gym|Sari|Sarong|Lungi|Wrap|Pollera|Chima|Corte/.test(O.bottom) ? Low.SKIRT : /Legs|none/.test(O.bottom) ? Low.PLAIN : Low.CHINO), N = G.neck, strap = STRAP[tops];
  const collar = G.quilt ? (G.collar === 'hood' ? 2 : 3) : G.collar === 'hood' ? 1 : tops === 'fAodai' ? 5 : /Kurta|Kameez/.test(tops) ? 4 : 0, detail = O.chest ? 3 : clamp(O.sash, 0, 9.4), bag = PROPS.indexOf(O.prop), fold = O.drape === 'none' ? 0 : /waistcoat|gilet/.test(O.drape) ? 1 : O.drape.startsWith('vest') ? 2 : O.drape === 'agbada' ? 0.3 : O.drape.startsWith('chasuble') ? 0.5 : /shawl|blanket|poncho|surplice/.test(O.drape) ? 0.4 : 0;
  // no two shops sell quite the same blue, and no two have washed it as often: whoever has the same colour on out of the few there are here does not have the same one
  const ownClothes = !wish.kit && !/hivis|monk|vestment|bishop|choir|formal/.test(style) && !/Shuka|Monk/.test(tops);
  if (ownClothes) {
    // (what is cut from the same cloth stays the same: a hood, a lining, the trousers of a suit)
    const dye = stir(seed, 0x2b91), { A, a } = O, tops = [dye(), dye(), dye()] as const, lows = [dye(), dye(), dye()] as const;
    for (const k of ['A', 'inner', 'B', 'C', 'a', 'b', 'c', 'ha', 'hb', 'da', 'db'] as const) if (O[k] === A) O[k] = tinged(A, tops); else if (O[k] === a) O[k] = tinged(a, lows);
  }
  // how far a brim reaches ahead, and whether all round; without a hat where the hair is parted
  const brim = HATS[hat]?.brim, part = hat === 'none' ? HAIRS[hair]?.part : undefined;
  const row = [
    TOP_NAMES.indexOf(tops), (child || years > 60 ? 0 : r() * 0) + rings, HAIR_NAMES.indexOf(hair), HAT_NAMES.indexOf(hat),
    SHOES.indexOf(O.shoe) + (f || child ? SHOES.length : 0), bag, /[a-z](Fold|Knees)\d?$/.test(O.drape) ? Math.min(heavy, 0.20) : heavy, headScale,
    pack(skin), pack(hairHex), pack(O.A), pack(O.inner),
    pack(O.a), pack(O.B), pack(O.shoeHex), pack(O.sole),
    pack(((c) => (cloth < 0 ? c : cloth))(of(BAG))), pack(O.ha), O.tights < 0 ? -1 : pack(O.tights), pack(O.sock),
    cut, low, O.weave, r() * 100,
    beard, glasses, smooth(48, 72, years), f ? 1 : 0,
    SHORT[tops] ?? G.hem, collar, bare === 'none' ? 0.2 : bare === 'thin' ? 0.45 : bare === 'buzz' || hat !== 'none' ? 0.82 : 0.93, dark || born < 1 ? 1 : 0,
    G.ease, coily || ['curly', 'afro', 'curls', 'coils', 'puff'].includes(hair) ? 1 : 0, family, years / 90,
    BOTTOM_NAMES.indexOf(O.bottom), DRAPE_NAMES.indexOf(O.drape), O.pleats, HATPAINT[hat] ?? (hat === 'kufi' && O.hc === 1 ? HatPaint.EMBROIDERED : HatPaint.PLAIN),
    N[0], N[1], strap && f ? Math.min(N[2], 0.087 - strap) : N[2], tops === 'mShuka' || tops === 'fShuka' || tops === 'mMonk' ? 9 : N[3],
    G.sleeve || -(strap ?? 0), cut === Cut.SWIM || low === Low.BRIEF ? O.swim : G.tie ?? 0, FEET[O.shoe] + (HEMS[O.bottom] ?? (/Legs|Brief/.test(O.bottom) ? 0.95 : 0.05)) / 2, (G.open ? 10 : 0) + detail,
    pack(O.b), pack(O.c), O.lowWeave, pack(O.C),
    pack(O.da), pack(O.db), pack(O.dc), O.drapeWeave,
    pack(O.hb), pack(O.hc), O.hatWeave, fold,
    O.number, O.prop === 'umbrella' ? 7 + sort * 10 + opens(seed) : bag, O.ribbon, O.gloves < 0 ? -1 : pack(O.gloves),
    tuck, (O.under ? 1 : 0) + (brim ? brim[0] * 2 + (brim[1] > 0.03 ? 0.25 : 0) : part !== undefined ? 0.25 + part : 0), /^(hood|pointed|hijab|shayla|niqab|habit|tagelmust)$/.test(hat) ? 1 : hat === 'headscarf' ? 0.4 : 0, Math.round(kin.face[0] * 63) * 64 + Math.round(kin.face[1] * 63),
    ...faceOf({ build: kin.face.map((v, i) => v * 0.35 + (i === family ? 0.65 : 0)), female: f, years, heavy, luck }), 0.12 + own() ** 1.6 * (child ? 0.8 : 0.55), hair === 'cornrows' ? 1 : 0,
  ];
  return { female: f, child, old, height, age: years / 90, build: kin.face, family, tone, curl, prop: O.prop, chose: ownClothes && SHOPS.test(tops) && /^(none|scarf|gilet.*|waistcoat.*)$/.test(O.drape), wears: { top: tops, bottom: O.bottom, drape: O.drape, hat, shoe: O.shoe, hair }, row, r: r() };
}
