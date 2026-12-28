// Which of a street's things the engine leaves out because a photo shows what stands there (draft/facts-lay.ts, told-things.ts). Both the draft and the page ask it.
import { saw, type Kinds, type Laid } from './draft/facts-lay';

/** parked, or part of the street's own floor: a photo says nothing of those that would still hold tomorrow */
const STAYS = /^(bicycle|roadster|scooter|classic|cub|motorcycle|moped|cover|stone|told)/;
/** Who tells of them, by how their names begin; the rest are `things`. */
const OF: [RegExp, Kinds[]][] = [[/^lamp/, ['lamps']], [/^(signal|walk|button|beacon|mast)/, ['signals']], [/^span pole/, ['signals', 'poles']], [/^pole/, ['poles']], [/^(sign|town sign|post (?!box))/, ['signs']], [/^wire/, ['wires', 'poles']]];
/** Does the engine leave that out, there? */
export function hushed(t: Pick<Laid, 'sight' | 'told'> | undefined, kind: string, x: number, z: number): boolean {
  if (!t?.told.length || STAYS.test(kind)) return false;
  const by = OF.find(([is]) => is.test(kind))?.[1] ?? ['things'];
  return by.some((k) => t.told.includes(k)) && saw(t.sight, x, z);
}
