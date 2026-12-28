// WHAT A PHOTO SHOWS OF A PLACE, in plain words: the file that whoever has looked at one (an agent, a small network, a person) writes, and that a draft is drawn from (`?facts=NAME`, or handed
// over with the spot). docs/photocopy/FACTS.md says what may stand in it. Lengths are meters: `a` ahead of the camera along the street, `l` to its right, `h` over the ground.
//
// Nothing in it is trusted. What is missing, null or "cannot tell" leaves the engine its own guess, and so does what makes no sense, which is told of. An empty list is a fact as well: somebody
// looked, and there is none.

export type Spot2 = [number, number];
export type Leaves = 'bare' | 'young' | 'full' | 'turning';
export interface CameraFix { turn?: number; tilt?: number; roll?: number; up?: number; ahead?: number; right?: number; lens?: number }
export interface StreetFact {
  line: Spot2[]; width?: number; surface?: string; /** 0 new and dark, 1 old, pale and patched */ age?: number; kerb?: boolean; /** paved beside the kerb, left and right of the line */ walk?: Spot2; to_wall?: boolean;
  lanes?: number; parking?: Spot2; /** how full of cars that is, 0 to 1 */ parked?: number; oneway?: boolean; lines?: { at: number; w?: number; dash?: Spot2; color?: string }[];
}
export interface HouseFact {
  /** its number on the map */ id?: string; /** a spot in it, should the map have numbered it anew */ spot?: Spot2; gone?: boolean; /** a from, a to, l from, l to */ box?: number[]; outline?: Spot2[];
  /** where its walls end */ eaves?: number; floors?: number; roof?: string; /** from there to the ridge */ rise?: number; wall?: string; wall_color?: string; roof_cover?: string; roof_color?: string;
  window?: Spot2; panes?: Spot2; sill?: number; bay?: number; storey?: number; ground_storey?: number; frame_color?: string; shutter_color?: string; trim_color?: string; /** the head of its windows */ arch?: string; /** what goes round them */ surround?: string; use?: string; row?: boolean; porch?: boolean; blank?: boolean;
}
type At = { a: number; l: number };
/** Something solid. With a `kind` it is drawn as that, as large as the box, its face to `faces`. */
export interface BoxFact extends At {
  w: number; d: number; h: number; up?: number; color?: string; /** of what, where it isn't painted or metal */ made?: string; kind?: string; faces?: string; /** what else of it has a color: roof of a dormer, rail of a balcony, stripes of an awning, frame of a window */ color2?: string;
  /** of a dormer or a window */ top?: string; /** panes across and up */ panes?: Spot2; /** of a balcony or railing */ fill?: string; /** on a board */ text?: string; ink?: string;
}
export interface Facts {
  format: 1;
  /** where the camera was said to stand */ at: { lat: number; lon: number };
  /** and how it looked, before `camera` puts that right */ photo: { yaw: number; pitch?: number; roll?: number; vfov?: number; up?: number; /** its width by its height */ shape?: number; /** the day it was taken: 2020-05-02 */ date?: string };
  /** the way `a` runs, a compass bearing; else that of the street */ axis?: number;
  camera?: CameraFix; /** how far the photo shows anything */ reach?: number;
  streets?: StreetFact[]; crossings?: Spot2[]; ground?: { class: string; ring: Spot2[] }[]; houses?: HouseFact[]; shops?: (At & { name?: string; category?: string })[];
  trees?: (At & { h: number; r?: number; kind?: string; color?: string; /** as it stands in the photo, where that isn't as `leaves` has it */ leaves?: Leaves })[]; /** how the trees that shed their leaves stand */ leaves?: Leaves; hedges?: { line: Spot2[]; h: number; color?: string }[]; bushes?: (At & { h: number; w?: number; kind?: string; color?: string; bloom?: string })[];
  fences?: { line: Spot2[]; h: number; style?: string; color?: string }[]; lamps?: (At & { kind?: string; color?: string })[]; poles?: (At & { h?: number; r?: number; color?: string; transformer?: boolean })[];
  wires?: { line: number[][]; n?: number; h?: number }[]; signs?: (At & { h?: number; /** what it says, in one word of FACES, some with a number or a hand after a colon */ face?: string; /** the words on it, where it is a board of words */ text?: string; ink?: string; shape?: string; w?: number; tall?: number; color?: string; faces?: string })[]; signals?: (At & { h?: number; arm?: number })[];
  things?: (At & { kind: string })[]; boxes?: BoxFact[];
}

// ------------------------------------------------------------------------------------------------ what may be written
type Is = (v: unknown) => unknown; // the value, or undefined where it is none
/** Nobody could tell. */
const mute = (v: unknown): boolean => v === undefined || v === null || (typeof v === 'string' && /^\s*(cannot tell|can.?t tell|not sure|unsure|unknown|n\/?a|none given|\?|)\s*$/i.test(v));
const num = (lo: number, hi: number): Is => (v) => (typeof v === 'number' && v >= lo && v <= hi ? v : undefined);
const flag: Is = (v) => (typeof v === 'boolean' ? v : undefined);
const word = (...l: string[]): Is => (v) => (typeof v === 'string' && l.includes(v.trim().toLowerCase()) ? v.trim().toLowerCase() : undefined);
const color: Is = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : undefined);
const text = (most: number, like = /^[^\p{C}<>]*$/u): Is => (v) => (typeof v === 'string' && v.length <= most && like.test(v) ? v.trim() : undefined);
const all = (n: number, is: Is): Is => (v) => { if (!Array.isArray(v) || v.length !== n) return undefined; const q = v.map(is); return q.includes(undefined) ? undefined : q; };
const FAR = 500, off = num(-FAR, FAR), spot = all(2, off);
const run = (least: number, is: Is = spot): Is => (v) => { if (!Array.isArray(v) || v.length < least || v.length > 400) return undefined; const q = v.map(is); return q.includes(undefined) ? undefined : q; };
const box: Is = (v) => { const q = all(4, off)(v) as number[] | undefined; return q && q[1] - q[0] >= 0.5 && q[3] - q[2] >= 0.5 ? q : undefined; };

export const SURFACES = ['asphalt', 'concrete', 'paving_stones', 'sett', 'cobblestone', 'gravel', 'dirt'];
export const GROUND = ['grass', 'soil', 'gravel', 'paving', 'asphalt', 'sand', 'rock', 'field', 'forest', 'scrub', 'cobble', 'snow'];
export const WALLS = ['brick_red', 'brick_yellow', 'brick_brown', 'brick_white', 'brick_painted', 'brick_modern', 'plaster', 'lime', 'siding', 'boards', 'stone', 'sandstone', 'rubble', 'granite', 'concrete', 'metal', 'zinc'];
export const COVERS = ['tile', 'flat_tile', 's_tile', 'slate', 'shingle', 'metal', 'zinc', 'felt', 'gravel', 'stone', 'wood', 'thatch'];
export const USES = ['house', 'flats', 'shop', 'civic', 'church', 'shed', 'garage', 'tower'];
/** in the order in which the engine counts them */
export const ARCH = ['flat', 'segment', 'round', 'pointed'], SURROUND = ['none', 'frame', 'lintel', 'hood'];
export const LAMP = ['cobra', 'led', 'bracket', 'blade', 'slim', 'acorn', 'globe', 'twin', 'saucer', 'crook', 'column', 'candelabrum', 'wall', 'span', 'poled'];
export const THING = ['hydrant', 'bench', 'bin', 'bollard', 'post', 'racks', 'shelter', 'stop', 'mailbox', 'cone', 'cabinet', 'cabinet_green', 'cabinet_large', 'basket', 'bicycle', 'cart', 'cart_green', 'cart_blue', 'cart_yellow', 'sacks'];
export const FENCES = ['boards', 'slats', 'rails', 'railings', 'mesh', 'gate', 'brick', 'stone', 'plaster', 'block', 'both'];
export const FACES = ['stop', 'yield', 'priority', 'no_entry', 'no_parking', 'no_stopping', 'parking', 'crossing', 'speed', 'one_way', 'keep', 'chevron', 'warning'];
/** what a warning can warn of */
export const WARNED = ['bend_left', 'bend_right', 'turn_left', 'turn_right', 'bends', 'people', 'signals', 'hump', 'children', 'deer', 'crossroads', 'junction', 'side_road'];
export const PARTS = ['dormer', 'chimney', 'balcony', 'awning', 'canopy', 'board', 'shutter', 'railing', 'steps', 'planter', 'window', 'door', 'heap'];
export const MADE = ['plaster', 'brick', 'stone', 'rubble', 'wood', 'metal'];
export const BUSHES = ['sclero', 'twigs', 'briar', 'hydrangea', 'lavender', 'aster', 'geranium'];
const at = { a: off, l: off }, kind = text(60, /^[\w-]*$/), STATE = word('bare', 'young', 'full', 'turning');

/** `speed:50`, `one_way:left`, `keep:right`, `chevron:left`, `warning:bend_left`; the others are one word */
const face: Is = (v) => {
  const [k, more = '', ...rest] = typeof v === 'string' ? v.trim().toLowerCase().split(':') : [''], left = more === 'left' || more === 'right';
  return !rest.length && FACES.includes(k) && (k === 'speed' ? /^\d{1,3}$/.test(more) : k === 'one_way' ? left || more === 'ahead' : k === 'keep' || k === 'chevron' ? left : k === 'warning' ? !more || WARNED.includes(more) : !more) ? (more ? `${k}:${more}` : k) : undefined;
};

/** `!`: without it the whole thing is nothing. */
type Fields = Record<string, Is | Fields[]>;
const LINE: Fields = { 'at!': num(-30, 30), w: num(0.03, 1.5), dash: all(2, num(0.05, 40)), color };
const LISTS: Record<string, Fields | Is> = {
  streets: { 'line!': run(2), width: num(1.5, 60), surface: word(...SURFACES), age: num(0, 1), kerb: flag, walk: all(2, num(0, 20)), to_wall: flag, lanes: num(1, 10), parking: all(2, num(0, 7)), parked: num(0, 1), oneway: flag, lines: [LINE] },
  crossings: spot, ground: { 'class!': word(...GROUND), 'ring!': run(3) },
  houses: { id: text(80), spot, gone: flag, box, outline: run(3), eaves: num(1.5, 450), floors: num(1, 130), roof: word('flat', 'gable', 'hip', 'mansard'), rise: num(0, 40), wall: word(...WALLS), wall_color: color, roof_cover: word(...COVERS), roof_color: color,
    window: all(2, num(0.15, 9)), panes: all(2, num(1, 9)), sill: num(0, 4), bay: num(0.8, 16), storey: num(2, 9), ground_storey: num(1.5, 14), frame_color: color, shutter_color: color, trim_color: color, arch: word(...ARCH), surround: word(...SURROUND), use: word(...USES), row: flag, porch: flag, blank: flag },
  shops: { 'a!': off, 'l!': off, name: text(60), category: text(40, /^[\w &-]*$/) },
  trees: { 'a!': off, 'l!': off, 'h!': num(0.4, 110), r: num(0.1, 30), kind, color, leaves: STATE }, hedges: { 'line!': run(2), 'h!': num(0.15, 15), color }, bushes: { 'a!': off, 'l!': off, 'h!': num(0.1, 8), w: num(0.1, 12), kind: word(...BUSHES), color, bloom: color },
  fences: { 'line!': run(2), 'h!': num(0.15, 12), style: word(...FENCES), color }, lamps: { ...at, 'a!': off, 'l!': off, kind: word(...LAMP), color }, poles: { 'a!': off, 'l!': off, h: num(0.5, 80), r: num(0.02, 2), color, transformer: flag },
  wires: { 'line!': (v) => run(2, all(3, off))(v) ?? run(2)(v), n: num(1, 12), h: num(1, 80) }, signs: { 'a!': off, 'l!': off, h: num(0, 40), face, text: text(40), ink: color, shape: word('rect', 'round', 'triangle', 'diamond', 'octagon'), w: num(0.05, 20), tall: num(0.05, 20), color, faces: word('me', 'away', 'street') },
  signals: { 'a!': off, 'l!': off, h: num(1, 12), arm: num(-20, 20) }, things: { 'a!': off, 'l!': off, 'kind!': word(...THING) }, boxes: { 'a!': off, 'l!': off, 'w!': num(0.02, 80), 'd!': num(0.02, 80), 'h!': num(0.02, 120), up: num(0, 120), color, made: word(...MADE), kind: word(...PARTS), faces: word('me', 'away', 'left', 'right', 'street'), color2: color, top: word('gable', 'flat', 'round', 'shed'), panes: all(2, num(1, 12)), fill: word('bars', 'glass', 'solid'), text: text(60), ink: color },
};
const CAMERA: Fields = { turn: num(-60, 60), tilt: num(-45, 45), roll: num(-45, 45), up: num(0.2, 120), ahead: num(-60, 60), right: num(-60, 60), lens: num(5, 150) };
const PHOTO: Fields = { date: text(10, /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/), 'yaw!': num(-360, 720), pitch: num(-89, 89), roll: num(-180, 180), vfov: num(5, 150), up: num(0.2, 120), shape: num(0.2, 6) };
/** So many of a kind are no street any more. */
const MOST = 500;

/** The file with all that is left out which says nothing or makes no sense; `said`: what that was. Throws only where there is no knowing what place it is of. */
export function check(raw: unknown): { facts: Facts; said: string[] } {
  const said: string[] = [], short = (v: unknown): string => { const s = JSON.stringify(v) ?? ''; return s.length > 50 ? `${s.slice(0, 48)}…` : s; }, isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  const one = (v: unknown, f: Fields | Is, where: string): unknown => {
    if (typeof f === 'function') { const q = f(v); if (q === undefined) said.push(`${where}: ${short(v)} makes no sense`); return q; }
    if (!isObject(v)) { said.push(`${where}: ${short(v)} makes no sense`); return undefined; }
    const out: Record<string, unknown> = {};
    for (const [key, is] of Object.entries(f)) {
      const must = key.endsWith('!'), k = must ? key.slice(0, -1) : key, w = v[k];
      if (`${k}!` in f && !must) continue;
      if (mute(w)) { if (must) { said.push(`${where}: no ${k}`); return undefined; } if (typeof w === 'string' && k === 'name') out[k] = ''; continue; }
      const q = Array.isArray(is) ? list(w, is[0], `${where} ${k}`) : one(w, is, `${where} ${k}`);
      if (q !== undefined) out[k] = q; else if (must) return undefined;
    }
    return out;
  };
  const list = (v: unknown, f: Fields | Is, where: string): unknown[] | undefined => {
    if (mute(v)) return undefined;
    if (!Array.isArray(v)) { said.push(`${where}: is no list`); return undefined; }
    if (v.length > MOST) said.push(`${where}: ${v.length}, of which the first ${MOST} count`);
    const l = v.slice(0, MOST).map((q, i) => (mute(q) ? undefined : one(q, f, `${where} ${i + 1}`))).filter((q) => q !== undefined);
    return l.length || !v.length ? l : undefined; // (a list of which nothing is left says nothing, and not that there is none)
  };
  if (!isObject(raw)) throw new Error('facts: that is no file of facts');
  if (raw.format !== undefined && raw.format !== 1) throw new Error(`facts: written in format ${short(raw.format)}, and this reads format 1`);
  const p = isObject(raw.at) ? raw.at : {}, lat = num(-89.9, 89.9)(p.lat) as number | undefined, lon = num(-180, 180)(p.lon) as number | undefined, photo = one(raw.photo ?? {}, PHOTO, 'photo') as Facts['photo'] | undefined;
  if (lat === undefined || lon === undefined) throw new Error('facts: "at" doesn\'t say where the camera stood');
  if (!photo) throw new Error('facts: "photo" doesn\'t say which way the camera looked');
  const facts: Facts = { format: 1, at: { lat, lon }, photo };
  for (const [k, is] of [['axis', num(-360, 720)], ['reach', num(5, FAR)]] as const) if (!mute(raw[k])) { const v = one(raw[k], is, k); if (v !== undefined) facts[k] = v as number; }
  if (!mute(raw.leaves)) facts.leaves = one(raw.leaves, STATE, 'leaves') as Leaves | undefined;
  if (!mute(raw.camera)) facts.camera = one(raw.camera, CAMERA, 'camera') as CameraFix | undefined;
  for (const [k, f] of Object.entries(LISTS)) { const l = list(raw[k], f, k); if (l) (facts as unknown as Record<string, unknown>)[k] = l; }
  // (a house has to be told from the others, or have a place of its own)
  if (facts.houses) facts.houses = facts.houses.filter((h, i) => { const ok = !!(h.id || h.spot || h.box || h.outline); if (!ok) said.push(`houses ${i + 1}: which one?`); return ok; });
  const known = new Set(['format', 'at', 'photo', 'axis', 'reach', 'camera', 'leaves', 'country', 'note', ...Object.keys(LISTS)]);
  for (const k of Object.keys(raw)) if (!known.has(k)) said.push(`${k}: not known here`);
  return { facts, said };
}
