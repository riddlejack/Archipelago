// GET /api/github: Jack's GitHub contribution calendar, fresh, for the footer's graph (site-notes-3, November 6, 2026;
// Jack, about 17:00: "We should also make sure that it updates dynamically based off of my GitHub page. It shouldn't be
// static."). A Pages Function on every deploy, preview and production (tools/ship/deploy.sh copies functions-live
// beside the upload; the preview adds its password, functions/_middleware.js). The site is static files and is built on
// the Mac, never at Cloudflare, so a scheduled rebuild could not run without the Mac; this asks GitHub instead.
//
// It reads the public calendar GitHub's own profile page loads (github.com/users/<name>/contributions, no token) and
// answers with only what the site's parser reads (site/src/lib/github-calendar.ts parseDays: each day's date, level and
// id, and each <tool-tip>'s count), a quarter of the page. Kept at the edge for an hour (the Cache API), so GitHub sees at most
// one request an hour per Cloudflare location; the browser keeps it for ten minutes. GitHub down or its markup changed:
// 502, and the footer keeps the squares the build drew.
const USER = 'riddlejack';
const EDGE_S = 3600;
const BROWSER_S = 600;

export async function onRequestGet({ request, waitUntil }) {
  const key = new Request(new URL('/api/github', request.url).toString());
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) {
    const r = new Response(hit.body, hit);
    r.headers.set('Cache-Control', `public, max-age=${BROWSER_S}`);
    return r;
  }
  let page;
  try {
    const r = await fetch(`https://github.com/users/${USER}/contributions`, {
      headers: { 'User-Agent': 'jackriddle-site footer (Cloudflare Pages Function)', Accept: 'text/html' },
    });
    if (!r.ok) return fail(`GitHub answered ${r.status}`);
    page = await r.text();
  } catch {
    return fail('GitHub could not be reached');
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
  if (days.length < 7 * 26) return fail('no calendar in the page');
  const res = new Response(`${days.join('\n')}\n${tips.join('\n')}\n`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': `public, max-age=${BROWSER_S}`,
      'X-Robots-Tag': 'noindex',
    },
  });
  const kept = new Response(res.clone().body, res);
  kept.headers.set('Cache-Control', `public, max-age=${EDGE_S}`);
  waitUntil(cache.put(key, kept));
  return res;
}

function fail(why) {
  return new Response(why, { status: 502, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
