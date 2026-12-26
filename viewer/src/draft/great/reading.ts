// WHAT A PHOTOGRAPH TELLS OF A BUILDING. eye.ts turns a picture into 512 numbers; here is what they say, by one small table of straight sums (read.bin, 147 kB): whether it is a ruin; how many towers, where they stand and how they
// end; whether a castle has battlements, pointed roofs or no roof at all; what a palace has before its door, how it is roofed, what rises over it; in whose manner it is built, what kind of front
// a church shows, how a lighthouse is painted and whether its shaft is round, and whether walls are white, gray or brick. The table holds
// no building. It was fitted on 1,100 open photographs sorted by hand and, for the manners, on 6,000 more whose building's style stands in the open catalogue. On buildings it was not fitted on
// it is right, all together and where it is surer than for the other half: towers 79 and 94 of a hundred, where a single one stands 72 and 81, their tops 87 and 99, castles 88 and 94, roofs 77 and 93, what rises over a palace 86
// and 98, what stands before its door 73 and 87, manners of churches 68 and 81, of palaces 64 and 77, fronts of churches 56 and 72, paint of lighthouses 78 and 95. Where it isn't sure the habit of the land has the say, and what an article tells goes over what is seen.
import { brief, LANDS_OF, type Kind } from './brief';
import type { Known, Site } from './site';

const WIDE = 512, YEARS = [1000, 1150, 1250, 1400, 1500, 1600, 1700, 1780, 1850, 1900, 1930, 1960];
const HEADS = {
  outside: ['out', 'in', 'in', 'in', 'in'], ruin: ['ruin', 'whole'], towers: ['two', 'one', 'none', 'dome'], place: ['front', 'side', 'cross'], cap: ['spire', 'flat', 'dome'], sort: ['castle', 'palace'], modern: ['modern', 'old'], castle: ['battlements', 'pointed roofs', 'walls under roofs', 'roofless'],
  mid: ['portico', 'pediment', 'plain front', 'loggia'], roof: ['flat roof', 'steep roof', 'mansard roof'], top: ['plain', 'tower', 'corner', 'dome'], church: ['gothic', 'romanesque', 'baroque', 'classical', 'byzantine', 'modern'], civic: ['gothic', 'renaissance', 'baroque', 'classical', 'eclectic', 'modern'],
  front: ['two-storey front', 'temple front', 'columned porch', 'arcaded porch', 'curved gable', 'simple front', 'tower'], paint: ['white tower', 'red tower', 'tower of natural stone', 'tower of natural brick', 'white tower with red bands', 'white tower with black bands'], shaft: ['round shaft', 'square shaft', 'frame'], wing: ['church', 'wing'], tint: ['white', 'gray', 'yellow', 'red', 'tan'], over: ['dome', 'none'],
  parts: ['sky', 'tree', 'ground', 'wall', 'tower', 'dome', 'roof'],
} as const;
type Head = keyof typeof HEADS;
/** The two that also weigh the land and the year. */
const SIDE = LANDS_OF.length + YEARS.length + 2, sided = (h: Head): boolean => h === 'church' || h === 'civic';
const FROM = ((): Record<Head, number> => { let n = 0; const o = {} as Record<Head, number>; for (const h of Object.keys(HEADS) as Head[]) { o[h] = n; n += HEADS[h].length * (WIDE + 1 + (sided(h) ? SIDE : 0)); } return o; })();
/** How many numbers the table has. */
export const LENGTH = FROM.parts + HEADS.parts.length * (WIDE + 1);
/** What was seen, of length 1, and the table that reads it; `p` the same for each of 14 by 14 squares of the picture, row by row. */
export interface Seen { e: Float32Array; table: Float32Array; p?: Float32Array }
/** Where in a photograph walls and roofs are: shares, 0 to 1, on 14 by 14 squares over the picture laid whole on a square. */
export interface Where { wall: ArrayLike<number>; roof: ArrayLike<number> }
/** Told by words alone: each square is nearer to "a stone facade", "a church tower", "green leaves of a tree" or the others, as the net's own words have it (after Zhou et al. 2022, MaskCLIP). */
export function where(s: Seen): Where | undefined {
  if (!s.p) return undefined; const n = s.p.length / WIDE, wall = new Float32Array(n), roof = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = sums({ e: s.p.subarray(i * WIDE, (i + 1) * WIDE), table: s.table }, 'parts'), top = Math.max(...v), e = v.map((q) => Math.exp(q - top)), all = e.reduce((a, b) => a + b, 0); wall[i] = (e[3] + e[4] + e[5]) / all; roof[i] = e[6] / all; }
  return { wall, roof };
}

function sums(s: Seen, h: Head, side?: readonly number[]): number[] {
  const k = HEADS[h].length, t = FROM[h]; return HEADS[h].map((_, c) => { let v = s.table[t + k * WIDE + c]; for (let i = 0; i < WIDE; i++) v += s.e[i] * s.table[t + c * WIDE + i]; if (side) for (const i of side) v += s.table[t + k * (WIDE + 1) + c * SIDE + i]; return v; });
}
/** The likeliest answer and how likely it is, among those allowed. */
function answer<H extends Head>(s: Seen, h: H, o: { side?: readonly number[]; of?: readonly string[] } = {}): { is: (typeof HEADS)[H][number]; p: number } {
  const v = sums(s, h, o.side), ok = HEADS[h].map((q) => !o.of || o.of.includes(q)), top = Math.max(...v.filter((_, i) => ok[i])), e = v.map((q, i) => (ok[i] ? Math.exp(q - top) : 0)), all = e.reduce((a, b) => a + b, 0), i = e.indexOf(1);
  return { is: HEADS[h][i] as (typeof HEADS)[H][number], p: 1 / all };
}
/** How likely one answer is among all. */
function odds<H extends Head>(s: Seen, h: H, is: (typeof HEADS)[H][number], side?: readonly number[]): number { const v = sums(s, h, side), top = Math.max(...v), e = v.map((q) => Math.exp(q - top)); return e[(HEADS[h] as readonly string[]).indexOf(is)] / e.reduce((a, b) => a + b, 0); }
/** Catalogue's words for a manner, as the readers' classes. */
const WORDS: Record<'church' | 'civic', [string, RegExp][]> = {
  church: [['gothic', /gothic|perpendicular|manueline/], ['romanesque', /romanesque|norman arch|pre-?roman/], ['baroque', /baroque|rococo|churriguer|mannerism|renaissance/], ['classical', /classic|palladian|georgian|greek revival|empire style/], ['byzantine', /byzantine|russian|orthodox/], ['modern', /modern|brutal|contemporary|art deco|expression|international|functional/]],
  civic: [['gothic', /gothic|medieval|tudor/], ['renaissance', /renaissance|mannerism|palladian/], ['baroque', /baroque|rococo/], ['classical', /classic|georgian|greek revival|federal|empire style/], ['eclectic', /eclectic|beaux|second empire|histor|revival|nouveau|romantic|moderni/], ['modern', /modern|brutal|contemporary|art deco|international|functional/]],
};
/** Whether a picture shows a building from outside: under 0 it likely doesn't, under `WITHIN` it is an altar, a staircase, a platform, a street. */
export function outside(seen: Seen): number { const o = sums(seen, 'outside'); return o[0] - Math.max(...o.slice(1)); }
export const WITHIN = -0.03;
/** What the photograph adds to the record of a building; an empty record if it shows its inside, a detail, or nothing sure. */
export function readings(s: Site, seen: Seen): Partial<Known> {
  const k = s.known, out: Partial<Known> = {}, says: string[] = [], o = sums(seen, 'outside'), b = brief(s);
  if (b.kind === 'lighthouse') { // (one far off over the sea is mostly landscape: it still shows how it is painted)
    if (o[0] - Math.max(o[1], o[2], o[3]) < -0.01) return out; const had = (k?.says ?? []).join(' '), c = answer(seen, 'paint'), q = answer(seen, 'shaft');
    if (!/white|red|black|yellow|unpainted|natural|gr[ae]y/.test(had) && c.p > 0.45) says.push(c.is); if (!/square|octagon|skelet|cylind|round|conical/.test(had) && q.p > (q.is === 'square shaft' ? 0.8 : 0.65)) says.push(q.is === 'frame' ? 'skeletal tower' : q.is); if (says.length) out.says = says; return out;
  }
  if (o[0] - Math.max(...o.slice(1)) < -0.005) return out;
  // of an abbey one mostly sees the long house, not the church
  if (b.kind === 'church' && /abbey|monastery|priory|convent|friary/i.test(`${k?.kind ?? ''}`) && answer(seen, 'wing').is === 'wing' && answer(seen, 'wing').p > 0.65 && sums(seen, 'ruin')[0] - sums(seen, 'ruin')[1] < 0.032) return { kind: 'palace', towers: 0, domes: 0, says: ['convent', 'plain front', 'steep roof'] };
  // (the same look tells a great dome over a palace or a hall; nothing modern, whose round roofs are something else)
  if (/^(palace|townhall|parliament|museum|theatre)$/.test(b.kind) && k?.domes === undefined && b.manner !== 'modern' && b.year < 1930) { const q = answer(seen, 'over'); if (q.is === 'dome' && q.p > 0.7) { out.domes = 1; says.push('dome'); } }
  let kind: Kind = b.kind; const church = kind === 'church'; if (!church && !/^(castle|palace|townhall|theatre|museum|parliament)$/.test(kind)) return out;
  if (!church) { const q = answer(seen, 'sort'); const r = answer(seen, 'roof'), c = answer(seen, 'castle');
    // (a castle with high roofs and round towers is no palace, one with a flat roof is)
    if (kind === 'castle' && q.is === 'palace' && q.p > 0.8 && r.is !== 'steep roof' && c.is !== 'pointed roofs') { kind = 'palace'; out.kind = 'palace'; } else if (kind !== 'castle' && q.is === 'castle' && q.p > (/castle|schloss|ch[âa]teau|castello|castillo|zamek/i.test(s.name) ? 0.6 : 0.85) && answer(seen, 'modern').is === 'old') { kind = 'castle'; out.kind = 'castle'; } }
  // the manner: which of those the catalogue names is the one that shows, or, where it names none, which it is
  const h = church ? 'church' : 'civic', styles = k?.styles ?? [], class_ = (q: string): string[] => WORDS[h].filter(([, r]) => r.test(q.toLowerCase())).map(([c]) => c), named = [...new Set(styles.flatMap(class_))], y = k?.year;
  const side = [Math.max(0, LANDS_OF.indexOf(b.land === 'levante' ? 'iberia' : b.land)), LANDS_OF.length + (y === undefined ? YEARS.length + 1 : YEARS.filter((q) => y >= q).length)];
  // (where the East begins, a church is an Eastern one by habit; its photograph may know better)
  const west = church && !styles.length && /byzantine|orthodox/.test(b.manner) && odds(seen, h, 'byzantine', side) < 0.2 ? HEADS.church.filter((q) => q !== 'byzantine') : undefined;
  if (!styles.length) { const m = answer(seen, h, { side, of: west }); if (m.p > 0.45 || west) out.styles = [m.is === 'baroque' && church && y !== undefined && y < 1600 ? 'renaissance' : m.is === 'classical' ? 'neoclassical' : m.is === 'byzantine' && b.land === 'russia' ? 'russian' : m.is]; }
  else if (styles.length > 1 && named.length > 1) { const m = answer(seen, h, { side, of: named }), it = styles.filter((q) => class_(q).includes(m.is)); if (m.p > 0.5 && it.length < styles.length) out.styles = it; }
  const said = (k?.says ?? []).join(' ').toLowerCase(), modern = !church && kind !== 'castle' && answer(seen, 'modern').is === 'modern';
  if (church) {
    const u = sums(seen, 'ruin'); if (u[0] - u[1] > 0.032 && (y ?? 1300) < 1900) says.push('roofless');
    const t = answer(seen, 'towers'), pair = k?.rises && k.rises.sure > 0.7 && k.rises.many === 2 && t.is !== 'two' && t.p < 0.7, n = k?.towers ?? (pair ? 2 : t.p > 0.45 ? { two: 2, one: 1, none: 0, dome: undefined }[t.is] : undefined); /* (two alike against the sky are two) */ if (n !== undefined && k?.towers === undefined) { out.towers = n; if (n === 2) says.push('twin towers'); } const spired = /(crossing|central) tower/.test(said); /* (a tower told of there leaves no room for a dome) */ if (t.is === 'dome' && t.p > 0.5 && !spired && k?.towers === undefined && k?.domes === undefined) { out.domes = 1; says.push('crossing dome'); }
    if (out.domes === undefined && !spired && k?.domes === undefined && !/orthodox|byzantine/.test(b.manner)) { const q = answer(seen, 'over'); if (q.is === 'dome' && q.p > 0.65) { out.domes = 1; says.push('dome'); } }
    { const f = answer(seen, 'front'), now = brief({ ...s, known: { ...(k ?? { kind: s.kind, styles: [] }), ...out } }).manner; if (/renaissance|baroque|classical/.test(now) && !/portico|bell gable|front/.test(said) && f.p > ({ 'two-storey front': 0.6, 'columned porch': 0.5, 'simple front': 0.45 } as Record<string, number>)[f.is]) says.push(f.is); }
    // (older churches: only whether a porch stands before the front, or none where some portico is told of)
    if (/gothic|romanesque|vernacular|eclectic/.test(b.manner)) { const f = answer(seen, 'front'); if (/porch$/.test(f.is) && f.p > 0.65 && !/portico|porch/.test(said)) says.push(f.is); else if (f.is === 'simple front' && f.p > 0.7) says.push(f.is); }
    if (n === 1 && !/(front|side|crossing|central|ridge) t|campanile/.test(said)) { const q = answer(seen, 'place'); if (q.p > 0.55) says.push(`${{ front: 'front', side: 'side', cross: 'crossing' }[q.is]} tower`); }
    if (n && !/spires|topped|domed towers/.test(said)) { const q = answer(seen, 'cap'), helm = k?.rises && k.rises.sure > 0.7 && k.rises.cap > 0.45; /* (what narrows against the sky is not flat, whatever it looks like) */ if (q.p > 0.5 && !(helm && q.is === 'flat')) says.push({ spire: 'pointed spires', flat: 'flat-topped towers', dome: 'domed towers' }[q.is]); }
  } else if (kind === 'castle') { const q = answer(seen, 'castle'); if (q.p > (q.is === 'battlements' ? 0.75 : 0.5)) says.push(q.is, ...(q.is === 'roofless' ? [] : ['whole'])); }
  else {
    if (modern) { if (!styles.length) out.styles = ['modern']; } else {
      const m = answer(seen, 'mid'), r = answer(seen, 'roof'), t0 = answer(seen, 'top'), c = answer(seen, 'castle'), t = t0.is === 'tower' && kind === 'palace' && r.is === 'steep roof' && c.is === 'pointed roofs' && c.p > 0.9 ? { is: 'corner' as const, p: t0.p } : t0; if (m.p > { portico: 0.5, pediment: 0.75, loggia: 0.6, 'plain front': 0.6 }[m.is] && !/portico|pediment|colonnade|loggia/.test(said)) says.push(m.is); if (r.p > (r.is === 'flat roof' ? 0.7 : 0.55) && !/mansard|flat roof/.test(said)) says.push(r.is);
      if (k?.towers === undefined && k?.domes === undefined && !/tower|dome/.test(said) && t.p > 0.5) { if (t.is === 'dome') { out.domes = 1; out.towers = 0; says.push('dome'); } else { out.domes = 0; out.towers = { plain: 0, tower: 1, corner: 2 }[t.is]; if (t.is !== 'plain') says.push(t.is === 'tower' ? 'central tower' : 'corner towers'); if (t !== t0) says.push('turreted'); } } }
  }
  // of what color it is, seen as a person sees it: a white wall in the shade measures gray, and brick against the light measures brown
  { const q = answer(seen, 'tint'), w = /^#[0-9a-f]{6}$/i.test(k?.wall ?? '') ? [1, 3, 5].map((i) => parseInt(k!.wall!.slice(i, i + 2), 16)) : null, hi = w ? Math.max(...w) : 0, dull = !w || hi - Math.min(...w) < 34;
    if (q.is === 'white' && q.p > 0.6 && dull && !/brick|sandstone|granite/.test(k?.stuff ?? '')) {
      if (w) out.wall = `#${w.map((v) => Math.round((v * Math.max(hi, 228)) / hi).toString(16).padStart(2, '0')).join('')}`; else if (q.p > 0.7) out.wall = '#e4e0d5'; if (q.p > 0.75 && !k?.stuff) out.stuff = 'plaster';
    }
    else if (q.is === 'red' && q.p > 0.7 && !k?.stuff && (!w || (dull || w[0] < w[2] * 1.45)) && !says.includes('modern')) { out.stuff = 'red brick'; out.wall = undefined; } }
  if (says.length) out.says = says; return out;
}
/** The record with what was seen: a manner that shows goes over a list of them, a kind over the map's. */
export function sighted(s: Site, seen: Seen): Known { const k: Known = s.known ?? { kind: s.kind, styles: [] }, r = readings(s, seen); return { ...k, ...r, says: [...new Set([...(k.says ?? []), ...(r.says ?? [])])] }; }
