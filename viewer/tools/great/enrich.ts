// enrich.ts SITES ARTICLES [PIXELS] : fills `known` of the bench's site records with what src/draft/great/facts.ts reads out of raw articles (ARTICLES/ID.LANG.txt, wikitext) and measures off
// photographs (PIXELS/ID.bin: width, height as two uint32, then rgba). It may be run again at any time: what the catalogue said is kept in ARTICLES/base/ID.json. enrich.sh does it all.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { SURE, colours, fitting, merge, parse, skyline } from '../../src/draft/great/facts';
import type { Known, Site } from '../../src/draft/great/site';
const [sites, articles, pixels = ''] = process.argv.slice(2), base = `${articles}/base`; mkdirSync(base, { recursive: true });
const texts = new Map<string, string[]>(); for (const f of readdirSync(articles)) { const m = /^(Q\d+)\.(\w\w)\.txt$/.exec(f); if (m) texts.set(m[1], [...(texts.get(m[1]) ?? []), m[2]]); }
const sizes = (existsSync(`${articles}/sizes.json`) ? JSON.parse(readFileSync(`${articles}/sizes.json`, 'utf8')) : {}) as Record<string, { height?: number[]; length?: number[]; width?: number[]; floors?: number[]; stuff?: string[] }>, tally: Record<string, number> = {}; let done = 0;
// (PIXELS/where.json: where walls and roofs are in each picture, as `where` of reading.ts tells it)
const wheres = (existsSync(`${pixels}/where.json`) ? JSON.parse(readFileSync(`${pixels}/where.json`, 'utf8')) : {}) as Record<string, { wall: number[]; roof: number[] }>;
const read = <T>(f: string): T => JSON.parse(readFileSync(f, 'utf8')) as T;
for (const f of readdirSync(sites)) {
  if (!f.endsWith('.json')) continue;
  const id = f.slice(0, -5), langs = (texts.get(id) ?? []).sort((a) => (a === 'en' ? -1 : 1)), site = read<Site>(`${sites}/${f}`), z = sizes[id], px = `${pixels}/${id}.bin`; if (!site.known || (!langs.length && !z && !existsSync(px))) continue;
  if (!existsSync(`${base}/${f}`)) { const { kind, name, styles, year, height } = site.known; writeFileSync(`${base}/${f}`, JSON.stringify({ kind, name, styles, year, height })); }
  const was = read<Known>(`${base}/${f}`); let got: Partial<Known> = {};
  for (const l of langs) got = merge(got, parse(readFileSync(`${articles}/${id}.${l}.txt`, 'utf8'), l, was.kind));
  // (the catalogue's own measures, brought to metres; some heights came in feet)
  if (z?.height?.length) { const h = Math.max(...z.height); if (h > 3 && h < 830) { was.height = Math.round(h * 100) / 100; got.top ??= was.height; } }
  if (z?.length?.length && z.width?.length) { got.length ??= z.length[0]; got.width ??= z.width[0]; } if (z?.floors?.length) got.storeys ??= z.floors[0]; if (z?.stuff?.length) got.stuff ??= z.stuff.slice(0, 2).join(', ');
  if (existsSync(px)) { const b = readFileSync(px), c = colours(b.subarray(8), b.readUInt32LE(0), b.readUInt32LE(4), was.kind, wheres[id]); if (c.sure >= SURE) { if (c.wall) got.wall = c.wall; if (c.roof) got.roof = c.roof; } const t = skyline(b.subarray(8), b.readUInt32LE(0), b.readUInt32LE(4)); if (t && t.sure >= SURE) got.rises = t; }
  const known = merge(was, fitting(got, site.rings[0], Math.max(site.height, ...site.pieces.map((p) => p.high)))); for (const k in known) if (known[k as keyof Known] === undefined) delete known[k as keyof Known];
  for (const k of Object.keys(known)) tally[k] = (tally[k] ?? 0) + 1; done++;
  site.known = known; writeFileSync(`${sites}/.${f}.tmp`, JSON.stringify(site)); renameSync(`${sites}/.${f}.tmp`, `${sites}/${f}`);
}
console.log(done, 'records', JSON.stringify(tally));
