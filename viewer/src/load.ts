// Reads a world bundle: one JSON and a few gzipped arrays.
import { lean, unsealed, type Sealed } from './lean';
import * as THREE from 'three/webgpu';
import { aside } from './aside';
import { heights } from './ground-sums';
import { wayOf } from './squeeze-sums';
import type { FarHousesDoc } from './far-houses';
import type { StreetsDoc } from './outskirt-sums';
import { ask, blob, Missing } from './ask';

export interface Ring {
  half: number; cx: number; cz: number; cell: number;
  height: { file: string; min: number; max: number; n: number };
  colour: string; classes: { file: string; n: number }; sky: string | null;
  /** a town's streets past the near ring */ streets?: StreetsDoc;
}
export interface Pose {
  position: [number, number, number]; yaw: number; pitch: number; roll: number; vfov: number;
  /** where the lens's axis falls, as a share of the frame away from its middle */
  shift?: [number, number];
  /** the window slid over the picture plane, in window heights: how a cropped photo is held in the middle */
  slide?: [number, number];
  /** shot out of a window: how many metres before the lens its own house reaches (photocopy/corners.py) */
  clear?: number;
}
/** a post, a pole or a rail that the photo shows, as a real one (photocopy/sticks.py): both ends, its thickness from one to the other, where its wood is */
export interface Stick { a: [number, number, number]; b: [number, number, number]; r: number[]; bend?: number[]; row: number; long: number; past: number; rough: number }

export interface PhotoDoc {
  /** the people in it, cut out, and how far from the camera they stood */
  /** `apart`: a picture whose shade says which lot of people each pixel is nearest to, counted from 1, and how far off each lot stands */
  people?: { file: string; distance: number; apart?: { file: string; distances: number[] } };
  /** one over the distance of each of its pixels (photocopy/unfold.py) */
  /** false: the houses in it have been told of, and stand on their own */
  fronts?: boolean;
  unfold?: { file: string; width: number; height: number; top: number; cut?: string; sticks?: { file: string; height: number; each: Stick[] } };
  id?: string; file: string; thumb?: string; width: number; height: number; title?: string; pose: Pose; when?: string; credit?: string; licence?: string; url?: string;
  fit?: { method: string; rms_px?: number; at_px?: number; median_px?: number; points?: number; confidence?: string };
  person?: { position: [number, number, number]; height: number; cutout?: string } | null;
  old?: boolean;
  /** how long its shutter stood open, seconds, where that was long enough to blur what moves */
  shutter?: number;
  /** hardly any sky in the frame: what stands above the land is buildings or trees */
  skyless?: boolean;
  /** what its own sky held (photocopy/skies.py): the sort of cloud, how much of the sky, and a picture of it seen through the photo's own frame */
  sky?: { kind: string; /** not told by night */ cover?: number; high?: number; /** by night, how strong the aurora was */ glow?: number; file?: string; /** the photo with nothing but sky in it */ paint?: string; /** what a metre of its air took of green light */ air?: number; /** at dusk, how red its clouds burned, 0..1 */ blush?: number };
}
/** What grows near the eye here (photocopy/plants.py says how it is chosen). Numbers by class are plants a square metre. */
export interface PlantsDoc {
  kind: string; season: number; straw: number; scanned: boolean; sward: number[][];
  /** where the heights came from space and no laser: the share of the low bushes that stand where it shows nothing */
  sparse?: number;
  /** the share of the woods' seedlings that have broad leaves (photocopy/floor.py) */
  young?: number;
  /** how far woods stand on walls here, 0 to 1 (photocopy/steepwood.py) */
  clings?: number;
  /** bushes a photo shows, also where nothing taller than a knee would stand before a viewpoint: x, z, how tall, how broad */
  shown?: [number, number, number, number][];
  /** a bed of reeds that a photo shows at the water's edge: x, z and how tall from the bed they root in */
  reeds?: [number, number, number][];
  /** flowers and bushes put by hand (touches.py): which of the kinds each is, x, z and how tall */
  set?: { kinds: (PlantsDoc['bushes'][number] & Partial<PlantsDoc['flowers'][number]>)[]; at: [number, number, number, number][] };
  /** squares in which a photo says how tall a bush may be, in twentieths of a metre, 255 where it does not (unfold.py, `ceiling`) */
  ceiling?: { x: number; z: number; cell: number; n: number; tops: string }[];
  /** leaves that lie on the ground (plant-leaves.ts) */
  fallen?: import('./plant-leaves').FallenDoc;
  /** the tufts its grass is drawn with, and which of them each row of `sward` wears (photocopy/tufts.py) */
  tufts?: import('./plant-tuft').TuftDoc[]; tuft?: number[];
  bushes: { form: string; latin?: string; leaf: Rgb; h: [number, number]; per: Record<string, number>; wide: number; bloom: Rgb | null; wet: [number, number] | null; /** metres above a sheltered sea's tide */ salt?: [number, number] | null; slope: number; fed?: [number, number] | null; brush?: import('./plant-bush').BrushDoc }[];
  flowers: { form: string; colour: Rgb; eye: Rgb; size: number; h: [number, number]; per: Record<string, number>; months: [number, number] }[];
  /** `top`: a cattail's brown head, or a plume */
  edge: { reed: number; sedge: number; h: [number, number]; leaf: Rgb; top?: 'head' | 'plume' } | null;
  /** the same place in its twelve months, January first: how brown its wild grass and its lawns stand, how much of what fell from the trees still lies, the share of trees that drop their leaves.
   *  `now` is the month it was made for. A month tells only what differs then; a bush: its form, leaf, flowers and which of `brushes` it wears */
  year?: { now: number; wild: number[]; lawn: number[]; fallen: number[]; leafy: number; brushes: Record<string, import('./plant-bush').BrushDoc>;
    months: { straw: number; sward?: number[][]; flowers?: PlantsDoc['flowers']; edge?: Rgb; bushes: ([string, Rgb, Rgb | null, string | null] | null)[] }[] };
  /** hedges and beds, each plant where it was put (photocopy/garden.py): `row` floats for each, its kind, x, z, height, turn, width, lightness and, since rows have eight, the height of the soil of a raised bed (or -1e9). `box`: how long and how broad a piece of hedge is, metres, how ragged, how long its leaves are and how they are set */
  garden?: { kinds: { form: string; leaf: Rgb; bloom: Rgb | null; h: [number, number]; /** the months it flowers in, and what it is in winter: green, twigs, gone */ months?: [number, number]; winter?: string; /** seen from no farther, metres */ reach?: number; box?: number[]; /** its clipped face out of the library, and how many metres that picture is across */ face?: { file: string; across: number }; brush?: import('./plant-bush').BrushDoc }[]; file: string; row?: number };
  /** vineyards told by their parcels (draft/vineyards.ts), whose vines are planted where a visitor comes by: which of the garden's `kinds` they are, metres from row to row, along a row, and from a parcel's edge to its first one; of each parcel its outline and holes, which way its rows run, how light it is */
  vines?: { kind?: number; /** only seen from afar (photocopy/vines.py): those near by stand in `garden` one by one */ far?: { leaf: number[]; tall: number; bare: boolean }; apart: number; along: number; edge: number; parcels: { p: number[][]; way: [number, number]; tone: number; /** made up where the map tells nothing: only where none of its own lies */ wild?: true }[] };
  /** a byte a metre of the near ring: 0 nothing known, 1-250 a bush's height in cm, 254 cut grass, 255 built on */
  low?: { file: string; n: number };
  /** the same squares: how well a river feeds what grows there, 0 to 255; on a bar, how far it is from bare stones to turf */
  feed?: { file: string; n: number };
  /** how hard the wind off the sea cuts what grows here, 0 to 255, in squares of `cell` metres */
  blown?: { file: string; n: number; cell: number; /** scrub closes over the grass there: no beast grazes it */ scrub?: boolean };
}
type Rgb = [number, number, number];
/** One surface a world holds, by docs/photocopy/MATERIALS.md's fields. */
export interface ViewDoc { name: string; x: number; y: number; z: number; yaw: number; pitch: number; /** of a draft: how much there is to see */ score?: number; /** more of what one looks at from there, which no lamp may stand before: x, z and half its breadth */ shows?: [number, number, number][]; /** x, z and half the breadth of the great house it looks at, down a street or over a square: no lamp stands before that */ great?: [number, number, number]; /** somebody chose it by hand */ told?: boolean; /** its lens in degrees from top to bottom, if not 48 */ lens?: number; /** metres before it where nobody stands about, if the place says so */ clear?: number }
/** x, z of its foot, its middle `y` over the ground, the way it faces, its size in metres, its post's colour and breadth, and its face as a picture */
export interface PostedDoc { x: number; z: number; y: number; yaw: number; w: number; h: number; out: 'rect' | 'disc' | 'up' | 'down'; post: string; broad: number; face: string }
export interface CalledDoc { n: string; k: 'worship' | 'school' | 'civic'; x: number; z: number; /** the way its board looks */ yaw: number }
export interface TowardSun { az: number; km: number[]; low: number[]; mid: number[]; high: number[] }

export type StripUse = 'cars' | 'turn' | 'bus' | 'cycle' | 'park' | 'angled' | 'square' | 'half' | 'edge' | 'foot' | 'rail' | 'tram' | 'verge';
export interface WorldDoc {
  /** what a photo shows to stand in its streets, and where that photo was taken (draft/facts-lay.ts) */ told?: Pick<import('./draft/facts-lay').Laid, 'sight' | 'told' | 'put' | 'camera'>;
  id: string; title: string | null; place: Record<string, string>;
  /** a great city's houses that have no front of their own */ far_houses?: FarHousesDoc;
  /** a draft of which only the ground, the water and the sky are there. What is on it comes piece by piece (`Source.given`): `late` names the files that are told of
   *  already, `houses` says whether there will be any. All its papers come in `Source.rest` */
  lies?: { late: string[]; houses: boolean };
  /** where a river has cut its bank (photocopy/scar.py): x, z and the bare earth's height at each point of an edge, in centimetres */
  scars?: number[][] | null;
  /** churches, schools and other public houses with their names, before the wall that looks on the street (draft/places.ts) */
  called?: CalledDoc[];
  /** road signs that a photo shows (photocopy/posted.py) */
  posted?: PostedDoc[];
  anchor: { lat: number; lon: number; elevation: number; precise: boolean };
  time: { utc: string; offset_h: number; /** by its name in the tz database, for other days than the world's own */ zone?: string };
  sun: { alt: number; az: number }; moon: { alt: number; az: number; lit: number };
  weather: Record<string, number> | null;
  /** the year of hours round it (weather.ts) */
  year?: import('./weather').YearDoc | null;
  /** the haze of that hour (photocopy/sources/air.py): see Air in atmosphere.ts */
  air?: { near: number; depth: number; tint: [number, number, number]; white: [number, number, number] } | null;
  /** at dusk and dawn: how much cloud lay along the way to the sun, 0..1, at so many km, layer by layer */
  toward_sun?: TowardSun | null;
  /** squares in which a photo looks out over whatever would stand seven metres tall (unfold.py, `overlooked`) */
  overlooked?: { x: number; z: number; cell: number; n: number; bits: string }[];
  /** who is about here and what they do */
  /** the year it is to look like, where that is before 2000 */
  era?: number;
  /** the old middle of a town (photocopy/oldtowns.py) */
  old?: boolean;
  /** a draft in a land where every sill is full of geraniums: Alsace, the Alps */
  flowers?: boolean;
  folk?: import('./folk').FolkDoc;
  /** how disturbed the Earth's magnetic field was, 0 to 9; what aurora follows */
  kp?: number | null;
  rings: Ring[]; marks?: string;
  /** kerbs, pavements and road paint (photocopy/paving.py) */
  paving?: import('./paving').PavingDoc;
  /** the ground close to the photographer, finer than the near ring and laid into it (photocopy/close.py) */
  close?: Pick<Ring, 'half' | 'cx' | 'cz' | 'cell' | 'height' | 'sky'> | null;
  buildings?: {
    vertices: number; triangles: number; count: number; walls: number; stride: number; position: string; origin: string; normal: string; uv: string; kind: string; index: string; building: string;
    row: string; rows: string; facts: string; spans: string; shops: { n: string | null; k: number; c: string; /** what the map calls it */ t?: string; /** who has the floors over this wall's shops, told with the first of them */ up?: string[] }[]; shop_row: number;
    /** what stands on the roofs (photocopy/rooftops.py) */
    items?: string;
  };
  /** lit boards on the fronts of a bright square (photocopy/screens.py) */
  screens?: import('./screens').Board[];
  /** which of them stand before whoever arrives, no house between */
  screens_first?: number[];
  /** flags on their poles (photocopy/flags.py) */
  flags?: import('./flags').FlagRow[];
  /** the houses past the near mile, as blocks (afield.ts) */
  afield?: string;
  /** outlines, x z x z ..., of ground that a landmark brings with it (a fountain's pool): nobody puts up a post there */
  bare?: number[][];
  /** lamps on strings round signs (photocopy/things.py, `bulbs`): x, y, z, radius, and the colour of the light, seven numbers to each */
  bulbs?: { count: number; file: string };
  /** geysers and hot springs (photocopy/geysers.py) */
  springs?: import('./springs').SpringsDoc;
  /** the moving water of fountains (photocopy/fountains.py) */
  fountains?: import('./fountains').FountainDoc[];
  /** what carries the bridges (photocopy/kit.py) */
  bridges?: import('./bridges').BridgesDoc;
  /** great buildings that are raised by rule when the world opens, from the record of each site alone (byrule.ts): where the middle of its outline stands, how much of the small things is made, how far its wall goes down below that ground */
  great?: { site: import('./draft/great/site').Site; x: number; y: number; z: number; fine: 0 | 1 | 2; deep: number }[];
  /** `turned`: how far along autumn was, 0 to 1, in the woods a photo of this very season shows, and how many metres above the sea they stand */
  trees?: { file: string; count: number; /** what lies on the near ground, for trees that are put up before `rings` can tell */ on?: string; turned?: [number, number]; library?: import('./tree-bank').BankDoc[]; /** how those that shed their leaves stand, as a photo shows */ leaves?: import('./tree-grow').Leaves; /** what color some of them were seen to be: where they stand (x, z), and that (linear) */ own?: number[][]; /** and when that was, 1 to 13: it says nothing of other seasons. Not told: it holds all year */ seen?: number };
  cliffs?: import('./cliffs').CliffsDoc;
  bigwalls?: import('./bigwall').BigWallDoc[];
  /** surfaces lent by the library (materials.ts): `steep` is the slope that the full swing of a tilt stands for */
  materials?: { steep: number; list: import('./materials').Surface[] };
  column?: import('./afar').ColumnDoc | null;
  /** how light the ground before the walls is (photocopy/thrown.py) */
  thrown?: { map: string; half: number; cx: number; cz: number; full: number } | null;
  /** where snow lies in patches, if it does */
  snow?: import('./afar').SnowDoc | null;
  /** the building materials its houses are laid in (facing.ts); which is whose stands in the buildings' facts */
  facing?: { steep: number; foot?: string; list: import('./materials').Surface[] };
  reliefs?: import('./relief').ReliefDoc[];
  plants?: PlantsDoc;
  /** by kind of ground: the square on most of it, the one in patches between, the share of the second, how much of its colour is its own (photocopy/floor.py) */
  floor?: Record<string, [string, string, number, number]>;
  /** which animals live here, and how they look (photocopy/life.py) */
  life?: import('./life').LifeDoc;
  water?: import('./water').WaterDoc;
  look?: number | null;
  /** the best places round about to stand, best first */
  views?: ViewDoc[];
  /** where somebody stands to look: x, z, eye height, compass bearing or null */
  stands?: [number, number, number, number | null][];
  /** where a thing told in parts leaves nobody room to walk or stand: x, z, how wide */
  inTheWay?: [number, number, number][];
  /** drives before houses: where cars stand on them (x, z, which way they look), and where they come to the street */
  drives?: { cars: [number, number, number][]; mouths: [number, number][] };
  /** car parks' bays: x, z, which way whoever stands there faces, and 1 where the laser met a car or -1 where nobody knows (photocopy/carparks.py) */
  bays?: [number, number, number, 1 | -1, number?][];
  ocean: { level: number } | null;
  /** the four-metre squares of breakwaters: x, z, x, z ... (photocopy/armour.py) */
  armour?: number[];
  /** c class, w width, n name, p x y z ..., o one way: 1 along the line, -1 against it */
  streets: { c: string; w: number; n: string | null; p: number[]; o?: -1 | 1; /** it runs over a bridge */ b?: 1; /** through open country, no town near */ f?: 1; /** houses in gardens along it, a drive to each */ g?: 1; /** a private one */ v?: 1; /** shops along it: how much of its kerb is parked full in the day, 0 to 1 */ s?: number; /** cars and riders on a hundred metres of it by day, where that is known better than from its class */ k?: number; /** on a campus, its wires under the ground */ u?: 1; /** its speed limit by the map, km/h */ l?: number; /** its strips from left to right: photocopy/lanes.py */ x?: [number, number, StripUse, -1 | 0 | 1][] }[];
  /** how roads look here (road_tables.py) and what drives on them (traffic_tables.py) */
  roads?: import('./road-doc').RoadLook;
  traffic?: import('./road-doc').TrafficLook;
  /** what plies on the river (photocopy/boats.py) */
  boats?: import('./boats').BoatsDoc;
  /** the tracks of an elevated railway (photocopy/elevated.py), and what runs on them (trains.ts) */
  elevated?: import('./trains').ElevatedDoc;
  /** the tracks of ordinary railways on the ground (railway.ts) */
  railways?: import('./railway').RailwayDoc;
  /** the middle lines of the stone round basins, x and z in turn (basins.py): nobody stands in it */
  rims?: number[][];
  /** the decks of bridges: x, y, z of the middle and half the width, station by station; and the two edges of the carriageway, metres to the right */
  decks?: { p: number[]; road: [number, number] | null; /** for people only: cars go under it */ walk?: boolean; /** people come to see it, and walk over it for that */ sight?: boolean; /** where on it one walks, if that is known: metres to the right */ foot?: [number, number];
    /** what lies across it: from, to (metres right of its middle), metres over the deck, use, lanes along it and back (lanes.py, strips_of) */
    strips?: [number, number, number, StripUse | 'shared', number, number][]; /** kinds that may not go over it */ barred?: string[] }[];
  /** in a draft: where bars are painted for people to cross. Elsewhere they walk over as they like, and no globe or sign stands there */ zebras?: [number, number][];
  things: [string, number, number, number, { sort: string; colour?: string; letters?: string }?][];
  /** which lamps stand along the footpaths, where somebody has looked */
  lamps?: string;
  /** Where somebody saw that no lamp stands, whatever the map or a guess says: x, z and how far round. */
  unlit?: [number, number, number][];
  labels: { name: string; kind: string; x: number; y: number; z: number }[];
  /** tracks in the streets and what runs on them (trams.ts; photocopy/trams.py) */
  trams?: import('./trams').TramsDoc;
  /** true things to be told at a spot, written by people (photocopy/touches.py) */
  stories?: { title: string; text: string; x: number; y: number; z: number }[];
  /** the great buildings a rough copy raised by rule: the middle of each front, the bearing one looks along when facing it, metres to its top and across */
  greats?: { name: string; kind: string; x: number; y: number; z: number; front: number; top: number; reach: number }[];
  peaks?: { name: string; x: number; y: number; z: number; elevation: number | null }[];
  photos: PhotoDoc[];
  /** files that lie elsewhere because other worlds have the same: name, and address from the world's folder or the site's root */
  files?: Record<string, string>;
  /** of those, the pictures that lie beside themselves at half their size too, as NAME.half.webp (photocopy/publish.py) */
  halves?: string[];
  receipt: { part: string; how: 'surveyed' | 'mapped' | 'inferred' | 'invented'; source: string; detail: string }[];
  credits: { name: string; url: string }[];
}

/** Files packed inside a single-file export, by name; empty when the world is a folder. */
export const packed: Record<string, string> = (globalThis as { __PHOTOCOPY__?: Record<string, string> }).__PHOTOCOPY__
  ?? (new URLSearchParams(location.search).has('joined') ? (parent as unknown as { photocopyStage?: { giving: Record<string, string> | null } }).photocopyStage?.giving : null) ?? {}; // (or handed to a frame by stage.ts)

/** What a draft's place has in common with its neighbours, known some seconds before the draft is there (draft/make.ts). */
export interface Coming { files: Record<string, string>; facing: Skins; materials: Skins; trees: import('./tree-bank').BankDoc[]; city: boolean;
  /** who lives there and what they drive */ life: Pick<WorldDoc, 'folk' | 'traffic'> & { cc: string };
  /** the hour and the weather it will have, near enough: the sky and the lens are made with them while the maps are on their way (App.dawn) */ eve?: Eve }
export type Eve = Pick<WorldDoc, 'anchor' | 'place' | 'weather' | 'time' | 'sun' | 'moon'> & { /** the kinds of its trees and bushes, by number: none that stands there is another */ grows: number[]; /** the squares its ground lies on, but for the innermost */ lies: { cx: number; cz: number; half: number }[];
  /** how it is laid out, and what lies on it wherever nobody built (App.dawn) */ ground?: Pick<WorldDoc, 'rings' | 'cliffs' | 'floor' | 'plants'> };
interface Skins { list: import('./materials').Surface[]; steep?: number }
/** The files of a draft, for a frame that was opened before they were made. */
export const hand = (files: Record<string, string>): void => { Object.assign(packed, files); };

/** A draft's own files as they lie in the memory of the page that made it, by address (draft/index.ts): a hundred megabytes that need not go into the browser's
 *  store and back. Whoever asks gets a copy, since they may send it on to a worker. */
export type Warm = Map<string, ArrayBufferView>;
const warm = (at: string): ArrayBuffer => {
  const b = (parent as unknown as { photocopyWarm?: Warm }).photocopyWarm?.get(at);
  if (!b) throw new Error('this draft was let go of');
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

export class Source {
  done = 0;
  total = 0;
  /** bytes that are here */
  bytes = 0;
  onProgress: (f: number) => void = () => {};
  constructor(readonly base: string) {}

  /** the whole of a world's papers, where only its ground came first (`lies`) */
  rest?: Promise<WorldDoc>;
  /** files that come before that, one by one */
  readonly awaited = new Set<string>();
  private readonly slots = new Map<string, { is: Promise<unknown>; tell: (v?: unknown) => void }>();
  private slot(name: string): { is: Promise<unknown>; tell: (v?: unknown) => void } {
    let s = this.slots.get(name);
    if (!s) { let tell!: (v?: unknown) => void; this.slots.set(name, (s = { is: new Promise((f) => { tell = f; }), tell })); }
    return s;
  }
  /** Some of those files have come, or a part of the papers that was not there. */
  given(files: Record<string, string>, doc: Partial<WorldDoc>): void {
    hand(files);
    for (const n of Object.keys(files)) this.slot(n).tell();
    for (const [k, v] of Object.entries(doc)) this.slot(`its ${k}`).tell(v);
  }
  /** whether a file is still on its way from whoever makes it (`lies`) */
  missing(name: string): boolean { return this.awaited.has(name) && !packed[name]; }
  private async here(name: string): Promise<void> { if (this.awaited.has(name) && !packed[name]) await Promise.race([this.slot(name).is, this.rest]); }
  /** a part of the papers that a world came without */
  part<K extends keyof WorldDoc>(k: K): Promise<WorldDoc[K]> { return Promise.race([this.slot(`its ${k}`).is as Promise<WorldDoc[K]>, this.rest!.then((all) => all[k])]); }

  /** where files lie that several worlds share (`files` in world.json), by name: seen from the world's folder, or from the site's root */
  private kept: Record<string, string> = {};

  /** the pictures to take at half their size (lean.ts) */
  private small = new Set<string>();

  url(name: string): string {
    const own = this.kept[name], at = this.small.has(name) ? own.replace(/\.webp$/, '.half.webp') : own;
    return packed[name] ?? (at ? (at[0] === '/' ? at : this.base + at) : this.base + name);
  }

  private async track<T>(p: Promise<T>): Promise<T> {
    this.total++;
    try {
      return await p;
    } finally {
      this.done++;
      this.onProgress(this.done / this.total);
    }
  }

  private readonly early = new Map<string, Promise<Blob>>();

  /** those that may come after the others */
  private readonly late = new Set<string>();

  /** Ask now for files that will be wanted: they come side by side, while the page still works on others. `late`: behind all that was asked for without it. */
  ahead(names: Iterable<string>, late = false): void {
    for (const n of names) if (!this.early.has(n) && !packed[n] && !this.awaited.has(n)) {
      if (late) this.late.add(n);
      const p = this.track(this.get(n));
      p.catch(() => undefined); // whoever wants it hears of it
      this.early.set(n, p);
    }
  }
  private async get(name: string): Promise<Blob> {
    await this.here(name);
    const whole = async (r: Response): Promise<Blob> => { const b = await blob(r); this.bytes += b.size; return b; };
    try { return await ask(this.url(name), whole, this.late.has(name) ? { priority: 'low' } : {}); } catch (e) {
      // a picture that is there only at its whole size comes at that, and costs nobody the place
      const at = packed[name];
      if (!(e instanceof Missing) || !(at?.endsWith('#half') || this.small.has(name))) throw e;
      if (at) packed[name] = at.replace('/half/', '/lib/').replace('#half', ''); else this.small.delete(name);
      return ask(this.url(name), whole);
    }
  }
  private take(name: string): Promise<Blob> {
    const p = this.early.get(name);
    this.early.delete(name);
    return p ?? this.track(this.get(name));
  }

  async json<T>(name: string): Promise<T> {
    const got = await ask(this.url(name), (r) => r.json() as Promise<T>);
    // (never from another site, whoever wrote the world)
    if (name === 'world.json') this.kept = Object.fromEntries(Object.entries((got as WorldDoc).files ?? {}).filter(([, at]) => typeof at === 'string' && /^(\/(?![\/\\])|\.\.?\/|\w)[\w./-]*$/.test(at)));
    const { halves } = got as WorldDoc;
    if (name === 'world.json' && Array.isArray(halves) && lean()) this.small = new Set(halves.filter((n) => this.kept[n]?.endsWith('.webp') && !packed[n]));
    return got;
  }

  async bin(name: string): Promise<ArrayBuffer> {
    await this.here(name);
    if (packed[name]?.startsWith('warm:')) return warm(packed[name]);
    if (packed[name]?.endsWith('#raw')) return (await this.take(name)).arrayBuffer(); // (made in this browser a moment ago: draft/)
    const file = await this.take(name), way = wayOf(new Uint8Array(await file.slice(0, 22).arrayBuffer()));
    const raw = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return way ? aside('unturn', { raw, way }, [raw]) : raw;
  }

  /** a picture for a worker to open */
  async sealed(name: string): Promise<Sealed> {
    const file = await this.take(name);
    return { file, half: !!packed[name]?.endsWith('#half') || this.small.has(name) }; // (`#half`: draft/shelf.ts)
  }
  async bitmap(name: string): Promise<ImageBitmap> { return unsealed(await this.sealed(name)); }

  async texture(name: string, srgb: boolean, into?: THREE.Texture): Promise<THREE.Texture> { const { is, there } = this.blank(name, srgb, into); await there; return is; }
  /** The same at once, with nothing on it yet: a material can be made with it, and its shader, but nobody may see it before it is `there`. */
  blank(name: string, srgb: boolean, t = Source.empty(srgb)): { is: THREE.Texture; there: Promise<void> } {
    return { is: t, there: this.bitmap(name).then((b) => { t.image = b; t.needsUpdate = true; }) };
  }

  static empty(srgb: boolean): THREE.Texture {
    const t = new THREE.Texture();
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.flipY = false;
    t.anisotropy = 8;
    return t;
  }

  /** heights read before, by file */
  readonly lands = new Map<string, Float32Array>();

  async heights(h: Ring['height']): Promise<Float32Array> {
    const was = this.lands.get(h.file);
    if (was) return was;
    return heights(new Uint8Array(await this.bin(h.file)), h.n, h.min, h.max);
  }
}

/** What a world seen from above can do without: a third of a town's megabytes. (The shape of cliffs is cut by the pictures of their rock.) */
const NEARBY = ['paving', 'facing', 'plants', 'marks', 'bulbs', 'scars', 'garden'];

/** Every file of its own that a world is drawn from, or `first` those of its first picture from above (App.furnish). Its photos come when they are looked at. */
export function files(doc: WorldDoc, first = false): Set<string> {
  const out = new Set<string>(), look = (v: unknown): void => {
    if (typeof v === 'string') { if (/^[\w-]+(\.[\w-]+)*\.(gzb|webp)$/.test(v)) out.add(v); } else if (v && typeof v === 'object') for (const x of Object.values(v)) look(x);
  };
  for (const [k, v] of Object.entries(doc)) if (!['photos', 'files', 'receipt', 'credits', 'peaks', 'folk', 'streets', 'labels', 'stories', 'greats', 'year', 'trams'].includes(k) && !(first && (NEARBY.includes(k) || (k === 'materials' && !doc.cliffs)))) look(v);
  if (first) for (const { tile } of doc.trees?.library ?? []) if (tile) out.delete(tile.file);
  return out;
}

/** The shared close-up layers (viewer/public/detail), cut from their sheets into array textures. */
export async function detailLayers(src: Source): Promise<{ albedo: THREE.DataArrayTexture; relief: THREE.DataArrayTexture; crag: THREE.Texture }> {
  const cut = async (name: string) => {
    const N = 512, { data, layers } = await aside('cutLayers', { image: await src.sealed(name), N, most: 26 }); // (the last row is not full)
    const t = new THREE.DataArrayTexture(data, N, N, layers);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  const [albedo, relief, crag] = await Promise.all([cut('detail/albedo.webp'), cut('detail/relief.webp'), src.texture('detail/crag.webp', false)]);
  crag.wrapS = crag.wrapT = THREE.RepeatWrapping;
  crag.needsUpdate = true;
  return { albedo, relief, crag };
}
