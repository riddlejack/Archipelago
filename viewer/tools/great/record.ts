// record.ts OUT < list.json : the site records (src/draft/great/site.ts) of places in Wikidata's list, for the bench. [{id, lat, lon, cc, kind, name, styles, year, height}]
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { Frame } from '../../src/draft/frame';
import { survey } from '../../src/draft/plot';
import { outlineAt, siteOf } from '../../src/draft/great/site';
import { lightSite, towerSite } from '../../src/draft/great/lights';
const out = process.argv[2], list = JSON.parse(readFileSync(0, 'utf8')) as { id: string; lat: number; lon: number; cc: string; kind: string; name: string; styles: string[]; year?: string; height?: string }[];
mkdirSync(out, { recursive: true });
let i = 0;
const one = async (): Promise<void> => {
  for (;;) {
    const q = list[i++]; if (!q) return;
    const f = `${out}/${q.id}.json`; if (existsSync(f)) continue;
    try {
      const frame = new Frame(q.lat, q.lon), half = 260, light = q.kind === 'lighthouse';
      const [b, s, l, pl] = await Promise.all([survey(frame, 'buildings', ['building', 'building_part'], half, 14), survey(frame, 'transportation', ['segment'], half, 14), survey(frame, 'base', ['land_use', 'infrastructure', ...(light ? ['land', 'water'] : [])], half, 13), light ? survey(frame, 'places', ['place'], half, 14) : []]), map: Record<string, typeof b> = {};
      for (const x of [...b, ...s, ...l, ...pl]) (map[x.layer] ??= []).push(x);
      const known = { kind: q.kind, name: q.name, styles: q.styles, year: q.year ? Number(q.year) : undefined, height: q.height ? Number(q.height) : undefined }, spot = (x: number, z: number): [number, number] => frame.spot(x, z);
      // (a light is found by rules of its own, and always; a tower that has no outline may be a dot among the map's masts)
      const o = light ? undefined : outlineAt((map.building ?? []).filter((x) => x.props.is_underground !== true), 0, 0, q.name, q.kind === 'lighthouse' || q.kind === 'tower' ? 8 : 60);
      const site = light ? lightSite(map, 0, 0, spot, q.cc ?? '', known, q.id) : o ? siteOf(o, map, spot, q.cc ?? '', known) : q.kind === 'tower' ? towerSite(map, 0, 0, spot, q.cc ?? '', known, q.id) : null;
      if (!site) { console.log('NONE', q.id, q.kind, q.name); continue; }
      writeFileSync(f, JSON.stringify(site, (_, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)));
      console.log('ok', q.id, q.kind, q.name, '|', site.kind, site.pieces.length, 'pieces', site.height, site.roof, light ? `${site.point ? 'DOT' : `outline of ${site.rings[0].length / 2}`} ${site.sea?.wet ? 'wet' : ''}` : '');
    } catch (e) { console.log('FAIL', q.id, (e as Error).message); }
  }
};
void Promise.all(Array.from({ length: 6 }, one)).then(() => process.exit(0));
