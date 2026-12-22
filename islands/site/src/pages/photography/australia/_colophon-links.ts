// The addresses the Australia room's colophon links its credits to (October 21, 2026), and a notice split where its
// names stand so each can be a link. The addresses are the sources' own, as the room's records give them
// (atmosphere/records/generated/australia/*.json, _tripmap.json) or as the islands' sources do (site/src/islands/SOURCES.md).
export const OPEN_METEO_ARCHIVE = 'https://open-meteo.com/en/docs/historical-weather-api';
export const CC_BY = 'https://creativecommons.org/licenses/by/4.0/';
export const OSM = 'https://www.openstreetmap.org/copyright';
export const ASTRONOMY_ENGINE = 'https://github.com/cosinekitty/astronomy';

/** `text` cut into pieces at each of `links`' names (first occurrence of each), the named pieces carrying their address. */
export function linkParts(text: string, links: Record<string, string>): { text: string; href?: string }[] {
  const at = Object.entries(links)
    .map(([name, href]) => ({ name, href, i: text.indexOf(name) }))
    .filter((x) => x.i >= 0)
    .sort((a, b) => a.i - b.i);
  const out: { text: string; href?: string }[] = [];
  let k = 0;
  for (const x of at) {
    if (x.i < k) continue;
    if (x.i > k) out.push({ text: text.slice(k, x.i) });
    out.push({ text: x.name, href: x.href });
    k = x.i + x.name.length;
  }
  if (k < text.length) out.push({ text: text.slice(k) });
  return out;
}
