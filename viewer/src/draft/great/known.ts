// WHAT THE OPEN CATALOGUE KNOWS round a spot (Wikidata, CC0; baked by ../../../tools/great/known.py): which great buildings there are, of what manner, how old and how high.
import { json } from '../../ask';
import type { Frame } from '../frame';
import type { Known } from './site';

/** One of them, in metres of the draft's frame. */
export interface Listed { id: string; x: number; z: number; known: Known }
type Row = [string, number, number, string, string, string[]?, number?, number?];
let index: Promise<Set<string>> | null = null;

export async function listed(data: string, frame: Frame, reach: number): Promise<Listed[]> {
  const all = await (index ??= json<string[]>(`${data}tall/known/index.json`).then((l) => new Set(l), () => new Set<string>()));
  const la = Math.floor(frame.lat), lo = Math.floor(frame.lon), name = `${la >= 0 ? 'N' : 'S'}${String(Math.abs(la)).padStart(2, '0')}${lo >= 0 ? 'E' : 'W'}${String(Math.abs(lo)).padStart(3, '0')}`;
  if (!all.has(name)) return [];
  const rows = await json<Row[]>(`${data}tall/known/${name}.json`).catch(() => []), out: Listed[] = [];
  for (const [id, a, b, kind, word, styles = [], year, height] of rows) { const [x, z] = frame.plan(a, b); if (Math.max(Math.abs(x), Math.abs(z)) < reach) out.push({ id, x, z, known: { kind, name: word, styles, ...(year ? { year } : {}), ...(height ? { height } : {}) } }); }
  return out;
}
