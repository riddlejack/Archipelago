// What this is, and whose work it stands on.
import type { WorldDoc } from '../../viewer/src/load';
import { inFull } from './cost';
import { DATA } from './places';
import { el, icon } from './dom';

const ALWAYS: [string, string, string][] = [
  ['© OpenStreetMap contributors, Overture Maps Foundation', 'https://www.openstreetmap.org/copyright', 'streets, buildings, land and place names, Open Database License'],
  ['Mapterhorn', 'https://mapterhorn.com/attribution', 'heights of the ground, out of the open surveys of many countries'],
  ['Copernicus Sentinel-2', 'https://sentinel.esa.int/web/sentinel/missions/sentinel-2', 'colors of the ground, seen by satellite, European Union'],
  ['Canopy Height Maps v2, Meta and World Resources Institute', 'https://source.coop/tge-labs/meta-chm-v2', 'where trees stand and how tall they are, read from satellite pictures, © Vantor, copy by Taylor Geospatial, CC BY 4.0'],
  ['NASA Blue Marble', 'https://visibleearth.nasa.gov/', 'the Earth from outside'],
  ['Ansel Adams, The Tetons and the Snake River, 1942', 'https://catalog.archives.gov/id/519904', 'the photo on the front page, National Archives, public domain'],
  ['BD TOPO, © IGN', 'https://geoservices.ign.fr/bdtopo', 'age, floors and walls of houses in France, Licence Ouverte 2.0'],
  ['Kadaster', 'https://www.pdok.nl', 'age of houses in the Netherlands, public domain'],
  ['Building Footprints, City of Chicago', 'https://data.cityofchicago.org', 'age of houses there, to match older photos'],
  ['Building Footprints, City of New York', 'https://data.cityofnewyork.us', 'age of houses there, to match older photos'],
  ['Depth Anything V2', 'https://github.com/DepthAnything/Depth-Anything-V2', 'the small network in your browser that helps line up a photo, Apache 2.0'],
  ['libheif', 'https://github.com/strukturag/libheif', 'opens iPhone photos, LGPL 3'],
  ['Natural Earth', 'https://www.naturalearthdata.com', 'coasts on the globe'],
  ['Libre Franklin', 'https://github.com/impallari/Libre-Franklin', 'the typeface, by Impallari Type, SIL Open Font License'],
];

export function about(doc: WorldDoc | null, to?: string): void {
  const from = document.activeElement as HTMLElement | null, a = (name: string, url: string) => (/^https:\/\//.test(url) ? el('a', { href: url, target: '_blank', rel: 'noopener' }, name) : name);
  const cost = el('div', {}), search = el('pre', {}), own = doc?.credits.filter((c) => c.name) ?? [];
  const dialog = el('dialog', { class: 'about', 'aria-label': 'About Photocopy' },
    el('button', { type: 'button', class: 'shut', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('shut')),
    el('h2', {}, 'A copy of the world that anyone can correct'),
    el('p', {}, 'Choose a place, and your own browser builds a rough copy of it: the shape of the ground, every mapped street and building, the trees and houses that belong to that part of the world. All of it comes from open data. What nobody has measured or mapped is guessed, and each place says which is which. A rough copy stays in your browser and is gone when you leave it. It joins the shared world only if you work on it and choose to send it in.'),
    el('p', {}, 'People then make places better. They hand one to their coding agent, which looks at open photos and writes down what the program got wrong. An automatic review compares before and after with real photos, and if it’s better, everyone gets it.'),
    cost,
    el('p', {}, 'Photocopy is open source. It also runs on your own computer, where it can stand you inside a photo of yours, on the spot where you took it. ', a('The code is on GitHub', 'https://github.com/riddlejack/Archipelago'), '.'),
    el('p', {}, 'Nothing here counts visitors or sets cookies. Your browser asks public servers for the pieces of map around the places you open, and asks Photon, a free address search by komoot, when you look for a street address.'),
    el('h3', {}, 'Whose data this is made of'),
    el('ul', {}, ...ALWAYS.map(([n, u, w]) => el('li', {}, a(n, u), `: ${w}`))),
    own.length > 0 && el('h3', {}, `And ${doc?.title ?? 'this place'}`), own.length > 0 && el('ul', {}, ...own.map((c) => el('li', {}, a(c.name, c.url)))),
    el('details', {}, el('summary', {}, 'The place search'), search));
  void inFull().then((c) => { if (!c) return; cost.replaceWith(c); if (to) dialog.querySelector(`#${to}`)?.scrollIntoView(); });
  void fetch(`${DATA}places/CREDITS.txt`).then((r) => (r.ok ? r.text() : '')).then((t) => { search.textContent = t || 'Overture Maps and OpenStreetMap contributors, Open Database License.'; }, () => {});
  dialog.addEventListener('close', () => { dialog.remove(); from?.focus?.(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
}
