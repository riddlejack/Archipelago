// WHERE THE OPEN MAPS ARE READ, changed without a new build. A site may keep data/sources.json beside its kits:
//   { "drafts": "on",             "resting" while nobody is to make new rough copies
//     "moved": { "https://their.store/tiles/": "https://a.copy/tiles/" },     what begins with the one is read at the other
//     "release": "2026-12-16.0",  this release of the map, in place of the newest
//     "hourly": 60 }              rough copies one visitor makes in an hour
// All of it may be missing, and so may the file. Each worker is told of it once (`settle`); where nobody was told, all stays as it is written in the code.
export interface Sources { drafts?: 'on' | 'resting'; moved?: Record<string, string>; release?: string; hourly?: number }

let told: Promise<Sources> | null = null, at = '';
/** The folder that file lies in, with the kits: '' where nobody was told. */
export const folder = (): string => at;
/** Reads the file, once; `data`: the whole address of the folder it lies in. */
export const settle = (data: string): Promise<Sources> => ((at ||= data), told ??= fetch(`${data}sources.json`, { cache: 'no-cache' }).then((r) => (r.ok && /json/.test(r.headers.get('content-type') ?? '') ? (r.json() as Promise<Sources>) : {})).then((s) => s ?? {}, () => ({})));
/** Takes over what the page around this one has read. */
export const heard = (s: Promise<Sources>): void => { told ??= s; };
export const sources = async (): Promise<Sources> => (await told) ?? {};
/** Where an address is to be read now. */
export async function moved(url: string): Promise<string> {
  const from = told && (await told).moved;
  for (const [was, is] of Object.entries(from ?? {})) if (was.length > 8 && url.startsWith(was)) return is + url.slice(was.length);
  return url;
}
