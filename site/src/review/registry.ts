// The review registry as the panel reads it (November 7, 2026, bead site-7mu0): every registry/*.json, one per lane,
// gathered at build time, and every page of the site the Changes tab lists. The format is registry/README.md.
// Loaded only by board.ts, which only a build with REVIEW_BOARD loads (components/ReviewBoard.astro).

export interface Choice {
  value: string | null;
  label: string;
}

export interface Entry {
  id: string;
  /** a page key, '*' (every page), a prefix ending in * ('island:*' every island, '/photography/*' every room,
   *  '/projects/*' the index and every project page), or a list of these */
  page: string | string[];
  title: string;
  switch: string | null;
  values?: Choice[];
  look: string;
  eye?: string | null;
  anchor?: string | null;
  with?: Record<string, string> | null;
  bead?: string | null;
  apply?: 'reload' | 'live';
  noswitch?: string | null;
  added: string;
  reviewed: boolean;
  ruling?: string | null;
  /** a switch that only takes a part away, for comparing (traffic=off): listed, never counted as new */
  knob?: boolean;
  /** the branch the switch lives on while it hasn't landed on main (until then it does nothing here) */
  branch?: string | null;
  /** (filled here) the newer entry for the same switch on the same page, which this one gives way to */
  replacedBy?: string;
  /** the file it came from (filled here) */
  lane: string;
  /** what was wrong with it, when something was (filled here; the panel shows it) */
  fault?: string;
}

export interface SitePage {
  /** the registry's page key: a path, or island:<id> */
  key: string;
  name: string;
  group: 'Site' | 'Projects' | 'Islands' | 'Rooms';
  /** where a click goes */
  href: string;
}

const ISLAND_IDS = ['sand-to-sea', 'abisko', 'high-places', 'australia', 'holy-cities', 'wyoming'] as const;

/** Every page of the site, in the order the panel lists them. A new page is one line here. */
export const PAGES: readonly SitePage[] = [
  { key: '/', name: 'Home', group: 'Site', href: '/' },
  { key: '/about/', name: 'About', group: 'Site', href: '/about/' },
  { key: '/projects/', name: 'Projects', group: 'Site', href: '/projects/' },
  { key: '/404', name: 'Not found (404)', group: 'Site', href: '/no-such-page/' },
  ...(
    [
      ['stl-civic-hackathon', 'Civic AI Hackathon'],
      ['project-a', 'Project A'],
      ['alcaraz', 'Alcaraz'],
      ['project-b', 'Project B'],
      ['hamlindigo', 'Hamlindigo'],
      ['photography', 'Archipelago'],
      ['chicago-dinners', 'Chicago Dinners'],
      ['succession-trivia-prep', 'Succession trivia prep'],
      ['hedonics', 'Hedonics'],
    ] as const
  ).map(([slug, name]): SitePage => ({ key: `/projects/${slug}/`, name, group: 'Projects', href: `/projects/${slug}/` })),
  { key: 'island:sand-to-sea', name: 'Mallorca', group: 'Islands', href: '/lab/islands/?island=sand-to-sea' },
  { key: 'island:abisko', name: 'Abisko', group: 'Islands', href: '/lab/islands/?island=abisko' },
  { key: 'island:high-places', name: 'Hallstatt', group: 'Islands', href: '/lab/islands/?island=high-places' },
  { key: 'island:australia', name: 'Australia', group: 'Islands', href: '/lab/islands/?island=australia' },
  { key: 'island:holy-cities', name: 'Vatican', group: 'Islands', href: '/lab/islands/?island=holy-cities' },
  { key: 'island:wyoming', name: 'Wyoming', group: 'Islands', href: '/lab/islands/?island=wyoming' },
  { key: '/photography/abisko/', name: 'Abisko', group: 'Rooms', href: '/photography/abisko/' },
  { key: '/photography/arrakis/', name: 'Arrakis', group: 'Rooms', href: '/photography/arrakis/' },
  { key: '/photography/elevation/', name: 'Elevation', group: 'Rooms', href: '/photography/elevation/' },
  { key: '/photography/hallstatt/', name: 'Hallstatt', group: 'Rooms', href: '/photography/hallstatt/' },
  { key: '/photography/australia/', name: 'Australia', group: 'Rooms', href: '/photography/australia/' },
  { key: '/photography/holy-cities/', name: 'Holy Cities', group: 'Rooms', href: '/photography/holy-cities/' },
  { key: '/photography/wyoming/', name: 'Wyoming', group: 'Rooms', href: '/photography/wyoming/' },
];

/** Old addresses of a room that forward to its page today, so an entry filed under either is found. */
const ALIASES: Record<string, string> = {
  '/photography/high-places/': '/photography/elevation/',
  '/photography/sand-to-sea/': '/photography/arrakis/',
};

const KEYS = new Set(PAGES.map((p) => p.key));

const patterns = (e: Pick<Entry, 'page'>): string[] => (Array.isArray(e.page) ? e.page : [e.page]).map((p) => ALIASES[p] ?? p);
const fits = (pat: string, key: string): boolean => pat === '*' || pat === key || (pat.endsWith('*') && key.startsWith(pat.slice(0, -1)));
/** Does this entry belong on the page with this key? */
export const onPage = (e: Pick<Entry, 'page'>, key: string | null): boolean => !!key && patterns(e).some((p) => fits(p, key));
/** An entry for more than one page (a pattern or a list), which the Changes tab lists once, not under every page. */
export const isWide = (e: Pick<Entry, 'page'>): boolean => patterns(e).length > 1 || patterns(e).some((p) => p.endsWith('*'));
/** The pages an entry is on, in the list's order. */
export const pagesOf = (e: Pick<Entry, 'page'>): SitePage[] => PAGES.filter((p) => onPage(e, p.key));
/** In a few words, where a wide entry is: "every island", "every room", "every page". */
export function scopeOf(e: Pick<Entry, 'page'>): string {
  const names: Record<string, string> = { '*': 'every page', 'island:*': 'every island', '/photography/*': 'every room', '/projects/*': 'Projects and every project' };
  return patterns(e).map((p) => names[p] ?? PAGES.find((x) => x.key === p)?.name ?? p).join(', ');
}

const files = import.meta.glob<{ default: { lane?: string; entries?: unknown[] } }>('./registry/*.json', { eager: true });

function read(): Entry[] {
  const out: Entry[] = [];
  const seen = new Set<string>();
  for (const [path, mod] of Object.entries(files)) {
    const file = path.replace(/^.*\//, '').replace(/\.json$/, '');
    const data = mod.default ?? (mod as unknown as { lane?: string; entries?: unknown[] });
    const lane = typeof data.lane === 'string' ? data.lane : file;
    for (const raw of Array.isArray(data.entries) ? data.entries : []) {
      const e = { ...(raw as Partial<Entry>), lane } as Entry;
      const faults: string[] = [];
      if (!e.id) faults.push('no id');
      else if (seen.has(e.id)) faults.push(`id ${e.id} twice`);
      seen.add(e.id);
      e.page = Array.isArray(e.page) ? e.page.map((p) => ALIASES[p] ?? p) : (ALIASES[e.page] ?? e.page);
      const bad = e.page ? patterns(e).filter((p) => !(p === '*' || KEYS.has(p) || (p.endsWith('*') && [...KEYS].some((k) => fits(p, k))))) : ['(none)'];
      if (bad.length) faults.push(`unknown page ${bad.join(', ')}`);
      if (!e.title) faults.push('no title');
      if (!e.look) faults.push('no look line');
      if (e.switch === undefined) faults.push('no switch field');
      if (e.switch && (!Array.isArray(e.values) || e.values.length < 2)) faults.push('a switch with fewer than two values');
      if (e.switch === null && !e.noswitch) faults.push('no switch and no noswitch line');
      e.reviewed = e.reviewed === true;
      e.knob = e.knob === true;
      if (faults.length) e.fault = faults.join('; ');
      out.push(e);
    }
  }
  out.sort((a, b) => (a.added < b.added ? 1 : a.added > b.added ? -1 : 0));
  // a lane that registers a switch again (a new default, new values) replaces another file's older entry for it on the
  // same page; one lane's several entries for one switch (the same fix at two views) all stay
  const newest = new Map<string, Entry>();
  for (const e of out) {
    if (!e.switch) continue;
    const k = `${e.switch.toLowerCase()}|${patterns(e).join(',')}`;
    const first = newest.get(k);
    if (!first) newest.set(k, e);
    else if (first.lane !== e.lane) e.replacedBy = first.title;
  }
  return out;
}

export const ENTRIES: readonly Entry[] = read();

/** The page key of an address (and, on the islands pages, the island in view). */
export function pageKey(path: string, island: string | null): string | null {
  const p = path.replace(/index\.html$/, '').replace(/([^/])$/, '$1/');
  if (island && (p === '/photography/' || p === '/lab/islands/' || /^\/lab\/island-/.test(p))) return `island:${island}`;
  const aliased = ALIASES[p] ?? p;
  if (KEYS.has(aliased)) return aliased;
  if (document.querySelector('[data-vf]')) return '/404';
  return null;
}

export function entriesFor(key: string | null): Entry[] {
  return ENTRIES.filter((e) => onPage(e, key));
}

/** A change he has to look at: not ruled, not a knob, not given way to a newer entry. */
export const isNew = (e: Entry): boolean => !e.reviewed && !e.knob && !e.replacedBy;

export const isIslandId = (s: string | null): s is (typeof ISLAND_IDS)[number] => !!s && (ISLAND_IDS as readonly string[]).includes(s);
