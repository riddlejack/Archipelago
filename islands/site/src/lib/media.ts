// Where the site's biggest files are served (October 30, 2026; Jack put quality first). Cloudflare Pages takes no file over 25 MiB on any plan, so a file over it lives in an R2 bucket on his
// account behind an address of its own, the media host (tools/ship/MEDIA-HOST.md), which the build is told:
//
//   PUBLIC_MEDIA_BASE=https://media.jackriddle.com      (tools/ship/deploy.sh passes its MEDIA_BASE through)
//
// Only the folders in MEDIA_DIRS are served so, through mediaHref: a file in one of them that the code names with its
// size (the Wyoming films' manifests carry each file's bytes) comes from <base><its path under site/public> when it
// is over the limit, and from the site itself otherwise. With no media host, mediaHref answers null for a file over
// the limit and the code passes it over for a smaller encode. deploy.sh takes such files out of the upload either way
// (to the bucket when there is a host); a file over the limit anywhere else still stops the deploy.
// PUBLIC_MEDIA_OVER (bytes, at most Pages' 25 MiB) lowers the limit, to exercise the path before a file is over it.
// (October 30: the islands' intros, whose widest renditions run to 74 MB, and their loops, Mallorca's and Australia's
// wide at 40 and 120 MB at the quality of their stills; Jack: quality over the cap)
export const MEDIA_DIRS: readonly string[] = ['/_islands/wyoming/film/', '/_islands/abisko/intro/', '/_islands/abisko/fallback/', '/_islands/australia/intro/', '/_islands/australia/fallback/', '/_islands/high-places/intro/', '/_islands/high-places/fallback/', '/_islands/holy-cities/intro/', '/_islands/holy-cities/fallback/', '/_islands/sand-to-sea/intro/', '/_islands/sand-to-sea/fallback/', '/_islands/wyoming/intro/', '/_islands/wyoming/fallback/'];
export const PAGES_MAX = Math.min(Number(import.meta.env.PUBLIC_MEDIA_OVER) || 26214400, 26214400);
export const MEDIA_BASE: string = (import.meta.env.PUBLIC_MEDIA_BASE ?? '').replace(/\/$/, '');
declare const __MEDIA_LOCAL__: boolean | undefined;
/** (October 30) a build that is not published (astro.config.mjs: the dev server, Jack's review build) serves a file
 *  over the limit from the site itself when there is no media host, so the full-pixel films are seen before the bucket
 *  exists; a PUBLISH=1 build (and a node tool) passes it over */
const MEDIA_LOCAL: boolean = typeof __MEDIA_LOCAL__ === 'undefined' ? false : __MEDIA_LOCAL__;

/** The address a file of site/public is fetched from (`path` from its root, '/_islands/...'), or null: over the limit
 *  with no media host, in a published build. */
export function mediaHref(path: string, bytes: number): string | null {
  if (bytes <= PAGES_MAX || !MEDIA_DIRS.some((d) => path.startsWith(d))) return `${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`;
  return MEDIA_BASE ? MEDIA_BASE + path : MEDIA_LOCAL ? `${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}` : null;
}

/** Whether `href` is on another origin: a prefetch of it then needs crossorigin="anonymous", so the fetch() that
 *  follows (a CORS request, answered by the bucket's CORS rule) can use what it fetched. */
export const otherOrigin = (href: string): boolean => /^https?:\/\//.test(href) && new URL(href).origin !== location.origin;
