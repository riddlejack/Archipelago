// What an island's first frame waits for that its own code asks for late, asked for at the mount instead
// (islands-load-r8, r8-bytes, October 13, 2026).
//
// WHY. Over a real link the first frame waits on bytes, and on three islands it waits on them in a chain: a file is
// asked for only once the one before it has arrived and been read (Australia's stacks bake after the heights and the
// water, its kit and cliff face after the bake, its heath after those; High places' trees, geology and buildings one
// after another after its mount). At 50 Mbit/s and a 30 ms round trip
// (tools/page-checks/tserve.mjs, load.mjs) the link sat idle for about a second of each of those loads.
//
// HOW. `preloadFirst(id, q, stage)` (engine.ts, at the mount, the heights and the ground) puts a `<link rel=preload as=fetch crossorigin>` in the head
// for each file below, so it downloads with the rest from the start; the island's own fetch() (or textures.ts's)
// of the same address later takes the preloaded response instead of asking again. Nothing is drawn sooner or
// differently: the island reads its files exactly as before, only sooner. WHEN: not before the stage the first
// frame waits on first, or they share the link with it and it ends later (asked for at the mount, Australia's 10.7 MB
// held its heights.bin from 0.96 s to 2.44 s and Sand to sea's 3.1 MB cape its ground textures by 0.7 s, both on one
// cold load at 50 Mbit/s): Australia's after its heights, High places' at the mount (which comes after its
// loader's own first files). Sand to sea's cape heights (3.1 MB, asked for after its build) were tried after its
// ground: its first frame came no sooner (3 cold loads each, 3971 ms before, 4059 after), so it is not listed. A file the island does not then fetch
// within a few seconds makes Chrome warn ("preloaded using link preload but not used"); that warning means a list
// below has gone stale (a file renamed or no longer read at the first frame), so mend the list.
//
// THE LISTS are the files each island's first frame fetched after its mount, at its default (`load.mjs` on a cold
// load; out-bytes/files.mjs on the lead's scratchpad prints them). A query that changes which files an island reads
// (its `off` keys) skips the preload for that island, so a lab variant never downloads what it will not use.
// Not listed: Sand to sea (see WHEN); Abisko, Holy Cities and Wyoming, which ask for everything at their mount already (Wyoming's river files a little later,
// on a link that is full from the mount to its first frame, so asking sooner would only reorder the bytes).

const ROOT = `${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/`;

interface First {
  /** Paths under /_islands/, or absolute addresses (a bundled file's hashed url). */
  files: string[];
  /** Query keys under which the island reads other files than these: no preload. */
  off: string[];
  /** The engine's stage after which they are asked for (see WHEN). */
  after: Stage;
}

export type Stage = 'mount' | 'heights' | 'ground';

const FIRST: Record<string, First> = {
  australia: {
    files: [
      // (the cliff lane's wrap-up, November 21, 2026) the reshaped cliff is the default: its bake and face sheet
      // (australia/wallshape.ts); ?wallshape=0 reads the old ones, so it skips the preload
      'australia/stacks/lookout-shape.bake.bin',
      'australia/stacks/relief.webp',
      'australia/kit/diff.webp',
      'australia/kit/nor.webp',
      new URL('./australia/cliff/face-lookout-shape2.bin', import.meta.url).href,
      'australia/heath/edges.png',
      'australia/heath/leaves.webp',
    ],
    off: ['cut', 'bake', 'ground', 'stacks', 'cliff', 'heath', 'kit', 'wallshape'],
    after: 'heights',
  },
  'high-places': {
    files: [
      'high-places/trees.bin',
      'high-places/bowl-village/geology.json',
      'high-places/bowl-village/geology.png',
      'high-places/bowl-village/geology-2.png',
      'high-places/buildings.json',
      'high-places/buildings.bin',
    ],
    off: ['cut', 'ground', 'trees', 'buildings'],
    after: 'mount',
  },
};

const asked = new Set<string>();

/** At `stage`, ask for the files the island's first frame will fetch late (the lists above), together. Once per
 *  address. `?preload=off` (any value) leaves them to the island's own order. */
export function preloadFirst(id: string, q: URLSearchParams, stage: Stage): void {
  const first = FIRST[id];
  if (!first || first.after !== stage || q.has('preload') || first.off.some((k) => q.has(k)) || typeof document === 'undefined') return;
  for (const f of first.files) {
    const href = new URL(/^(\/|https?:)/.test(f) ? f : ROOT + f, location.href).href;
    if (asked.has(href)) continue;
    asked.add(href);
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'fetch';
    // fetch()'s own mode (cors, same-origin credentials), without which the preload is not the response it takes
    link.crossOrigin = 'anonymous';
    link.href = href;
    document.head.appendChild(link);
  }
}
