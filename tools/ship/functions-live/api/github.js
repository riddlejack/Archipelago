// GET /api/github: Jack's GitHub contribution calendar, fresh, for the footer's graph (site-notes-3, November 6, 2026;
// Jack, about 17:00: "We should also make sure that it updates dynamically based off of my GitHub page. It shouldn't be
// static."). A Pages Function on every deploy, preview and production (tools/ship/deploy.sh copies functions-live
// beside the upload; the preview adds its password, functions/_middleware.js). The site is static files and is built on
// the Mac, never at Cloudflare, so a scheduled rebuild could not run without the Mac; this asks GitHub instead.
//
// It reads the public calendar GitHub's own profile page loads (github.com/users/<name>/contributions, no token) and
// answers with only what the site's parser reads (site/src/lib/github-calendar.ts parseDays: each day's date, level and
// id, and each <tool-tip>'s count), a quarter of the page. Kept at the edge for an hour (the Cache API), so GitHub sees at most
// one request an hour per Cloudflare location; the browser keeps it for ten minutes.
// When GitHub fails (an error, a 429, no answer in 3 s, or its markup changed; site-notes-4, from proxy6's review): the
// last good copy, kept a week under a second key, with X-Calendar: stale; the failure itself is remembered five minutes,
// so views in that time do not each ask GitHub again. No good copy at all: 502, and the footer keeps the build's squares.
const USER = 'riddlejack';
const EDGE_S = 3600; // a fresh copy at the edge
const KEPT_S = 7 * 24 * 3600; // the last good copy, for when GitHub fails
const DOWN_S = 300; // how long a failure is remembered
const BROWSER_S = 600; // a fresh copy in the browser
const STALE_BROWSER_S = 300; // a stale copy in the browser
const TIMEOUT_MS = 3000;

export async function onRequestGet({ request, waitUntil }) {
  const at = (q) => new Request(new URL(`/api/github${q}`, request.url).toString());
  const key = at('');
  const keptKey = at('?kept');
  const downKey = at('?down');
  const cache = caches.default;

  const hit = await cache.match(key);
  if (hit) return withBrowser(hit, BROWSER_S);
  if (await cache.match(downKey)) return stale(cache, keptKey, 'GitHub failed in the last five minutes');

  let page;
  try {
    const r = await fetch(`https://github.com/users/${USER}/contributions`, {
      headers: { 'User-Agent': 'jackriddle-site footer (Cloudflare Pages Function)', Accept: 'text/html' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) return down(cache, downKey, keptKey, waitUntil, `GitHub answered ${r.status}`);
    page = await r.text();
  } catch {
    return down(cache, downKey, keptKey, waitUntil, `GitHub could not be reached in ${TIMEOUT_MS / 1000} s`);
  }
  // each day as a <td> with only the three attributes the parser reads, and each count as its <tool-tip>'s words
  const days = [];
  for (const m of page.matchAll(/<td\b[^>]*>/g)) {
    const date = /data-date="(\d{4}-\d{2}-\d{2})"/.exec(m[0])?.[1];
    const level = /data-level="([0-4])"/.exec(m[0])?.[1];
    const id = /\bid="([^"]+)"/.exec(m[0])?.[1];
    if (date && level) days.push(`<td data-date="${date}" data-level="${level}"${id ? ` id="${id}"` : ''}>`);
  }
  const tips = [];
  for (const m of page.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>\s*((?:No|[\d,]+) contributions?)\b/g)) tips.push(`<tool-tip for="${m[1]}">${m[2]}</tool-tip>`);
  if (days.length < 7 * 26) return down(cache, downKey, keptKey, waitUntil, 'no calendar in the page');
  const body = `${days.join('\n')}\n${tips.join('\n')}\n`;
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'X-Calendar': 'fresh' };
  waitUntil(
    Promise.all([
      cache.put(key, new Response(body, { headers: { ...headers, 'Cache-Control': `public, max-age=${EDGE_S}` } })),
      cache.put(keptKey, new Response(body, { headers: { ...headers, 'X-Calendar': 'stale', 'Cache-Control': `public, max-age=${KEPT_S}` } })),
    ]),
  );
  return new Response(body, { headers: { ...headers, 'Cache-Control': `public, max-age=${BROWSER_S}` } });
}

function withBrowser(r, s) {
  const out = new Response(r.body, r);
  out.headers.set('Cache-Control', `public, max-age=${s}`);
  return out;
}

async function down(cache, downKey, keptKey, waitUntil, why) {
  waitUntil(cache.put(downKey, new Response(why, { headers: { 'Content-Type': 'text/plain', 'Cache-Control': `public, max-age=${DOWN_S}` } })));
  return stale(cache, keptKey, why);
}

async function stale(cache, keptKey, why) {
  const kept = await cache.match(keptKey);
  if (kept) return withBrowser(kept, STALE_BROWSER_S);
  return new Response(why, { status: 502, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
