// A room's "Next room" link, from the islands' order (islands/page/words.ts ORDER, Jack's review 9, October 15, 2026:
// Abisko, Sand to sea, High places, Australia, Holy Cities, Wyoming), the same list and the same names and addresses
// the site bar shows (components/SiteBar.astro). Hidden rooms are skipped; the last room wraps to the first, as the
// islands page's arrows do.
import { ROOMS } from '../pages/photography/_home/_home';
import { HIDDEN_ROOMS } from './live';
import { ORDER, ROOM_OF, type IslandId } from '../islands/page/words';

export function nextRoom(id: IslandId): { title: string; href: string } {
  const shown = ORDER.filter((x) => !HIDDEN_ROOMS.includes(x) || x === id);
  const next = shown[(shown.indexOf(id) + 1) % shown.length];
  const r = ROOMS[ROOM_OF[next]];
  return { title: r.title, href: r.href ?? `/photography/${next}/` };
}
