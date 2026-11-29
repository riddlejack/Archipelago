// What a page says about itself to a search engine and to a link shared in a message: its description and its share
// picture (round nine, October 16, 2026, docs/photography-run/TODO-2026-10-15.md 5a). components/SiteHead.astro
// writes the tags; pages/share/[id].jpg.ts makes the pictures at build time.
//
// The pictures: the islands page's is the poster of the island a plain address opens (the first shown in words.ts
// ORDER, Sand to sea since October 21, 2026: the still the page paints first), a room's is its declared cover (_home.ts ROOMS, the photograph Enter lands on), each as a 1200 px wide JPEG
// at /share/<id>.jpg (the renditions are AVIF and WebP only, which not every link preview reads). A cover this build
// may not show (publishable() in a publish build, displayable() else) gets no picture.
//
// Every description below is Jack's words (2026-10-19, the wording page).
import { ROOMS } from '../pages/photography/_home/_home';
import { ORDER, PLACE, ROOM_OF, STANDING, type IslandId } from '../islands/page/words';
import { HIDDEN_ROOMS } from './live';
import { buildMode, displayable, publishable, type Photo } from './content';

export type ShareId = 'islands' | IslandId;

/** Jack's words (2026-10-19, the wording page); first drafts: every string in this record. The islands page's reuses his standing line (words.ts STANDING,
 *  ruled October 5) behind a first sentence of the builder's; a room's names the room and its dates (the rooms' own,
 *  _home.ts) and him. The three whose name was a place (Abisko, Australia, Wyoming until November 29) say the place in the
 *  line. */
const DESCRIPTION: Record<ShareId, (r: { title: string; dates: string }) => string> = {
  islands: () => `Six rooms of photographs, each behind an island you can visit. ${STANDING}`,
  abisko: (r) => `${r.title}, ${r.dates}: the aurora over Abisko’s frozen lake, in photographs by Jack Riddle.`,
  'sand-to-sea': (r) => `${r.title}, ${r.dates}: from the Sahara's dunes to the lighthouse at Cap de Formentor, in photographs by Jack Riddle.`,
  'high-places': (r) => `${r.title}, ${r.dates}: Hallstatt at dawn and the monasteries of Meteora, in photographs by Jack Riddle.`,
  australia: (r) => `${r.title}, ${r.dates}: Australia’s Great Ocean Road and its coast, in photographs by Jack Riddle.`,
  'holy-cities': (r) => `${r.title}, ${r.dates}: Rome, Florence and Jerusalem, in photographs by Jack Riddle.`,
  wyoming: (r) => `${r.title}, ${r.dates}: riding at Moosehead Ranch in Wyoming, under the Tetons, in photographs by Jack Riddle.`,
};

export interface Share {
  title: string;
  description: string;
  /** root-relative; SiteHead makes it absolute against the site */
  image?: string;
  imageWidth?: number;
  imageHeight?: number;
  imageAlt?: string;
}

/** A share picture on its own, for a main-site page that has a description but no `share` of its own
 *  (components/kit/Page.astro `image`; lib/projects.ts shareImage). */
export type ShareImage = Required<Pick<Share, 'image' | 'imageWidth' | 'imageHeight' | 'imageAlt'>>;

const shown = (): Photo[] => (buildMode(process.env.PUBLISH) === 'publish' ? publishable() : displayable());

/** The cover a share picture is made from, when this build may show it. */
export function shareCover(id: IslandId): Photo | null {
  const cover = ROOMS[ROOM_OF[id]].cover;
  return shown().find((p) => p.id === cover) ?? null;
}

/** The island a plain address of the islands page opens (lab/islands.astro, firstShown): its poster is the page's
 *  share picture (pages/share/[id].jpg.ts). */
export const firstIsland = (): IslandId => ORDER.find((id) => !HIDDEN_ROOMS.includes(id)) ?? ORDER[0];

/** The share picture's width; its height follows the source's shape. */
export const SHARE_W = 1200;

export function share(id: ShareId, title: string): Share {
  if (id === 'islands') {
    return { title, description: DESCRIPTION.islands({ title, dates: '' }), image: '/share/islands.jpg', imageWidth: SHARE_W, imageHeight: SHARE_W / 2, imageAlt: `The ${PLACE[firstIsland()]} island` };
  }
  const r = ROOMS[ROOM_OF[id]];
  const p = shareCover(id);
  return {
    title,
    description: DESCRIPTION[id]({ title: r.title, dates: r.dates }),
    ...(p ? { image: `/share/${id}.jpg`, imageWidth: SHARE_W, imageHeight: Math.round((SHARE_W * p.height) / p.width), imageAlt: p.title ?? p.place } : {}),
  };
}

/** Every share picture this build makes (pages/share/[id].jpg.ts). */
export function shareIds(): ShareId[] {
  return ['islands', ...ORDER.filter((id) => shareCover(id))];
}

