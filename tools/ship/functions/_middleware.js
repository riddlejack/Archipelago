// The preview's password: a Pages Function in front of every request of a preview deploy (tools/ship/deploy.sh
// preview copies this folder to <work>/preview/functions, beside the upload, and runs Wrangler from there: Wrangler
// compiles ./functions of the folder it runs in, never a folder inside the upload). A production deploy carries functions-live's
// middleware instead (the same byte ranges, no password).
//
// HTTP Basic auth, one user and one password, both read from the Pages project's preview environment:
//   PREVIEW_USER, PREVIEW_PASSWORD (encrypted secrets in the Preview environment)
// Without both set, nothing is served (503). A wrong or missing credential answers 401 with WWW-Authenticate, so the
// browser asks once and then sends the credential with every request of the origin (the islands' data, the bundles,
// the photographs and the films' range requests included). Admitted requests go on to the static files.
// Pages ignores Range on static assets, so the preview serves single byte ranges for video and audio here, with the
// same code as production (_media-range.js, from tools/ship/functions-live, which deploy.sh copies in first).
// /robots.txt alone is answered without the credential (it disallows everything on a preview).

import { serveWithMediaRange } from './_media-range.js';

const REALM = 'preview';
const enc = new TextEncoder();

/** SHA-256 of both, compared in constant time (equal lengths whatever the inputs). */
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))));
  return crypto.subtle.timingSafeEqual(x, y);
}

/** [user, password] from an Authorization header, or null. */
function credential(header) {
  const m = /^Basic\s+([A-Za-z0-9+/]+={0,2})\s*$/i.exec(header ?? '');
  if (!m) return null;
  let raw;
  try { raw = atob(m[1]); } catch { return null; }
  const text = new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)));
  const i = text.indexOf(':');
  return i < 0 ? null : [text.slice(0, i), text.slice(i + 1)];
}

const plain = (status, body, extra = {}) => new Response(body, {
  status,
  headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...extra },
});

export async function onRequest({ request, env, next }) {
  if (new URL(request.url).pathname === '/robots.txt') return next();
  const user = env.PREVIEW_USER;
  const password = env.PREVIEW_PASSWORD;
  if (!user || !password) return plain(503, 'This preview has no password set.\n');
  const c = credential(request.headers.get('Authorization'));
  if (c) {
    const [okUser, okPassword] = await Promise.all([same(c[0], user), same(c[1], password)]);
    if (okUser && okPassword) return serveWithMediaRange(request, next, { cacheControl: 'private, no-store' });
  }
  return plain(401, 'This preview needs a password.\n', { 'WWW-Authenticate': `Basic realm="${REALM}", charset="UTF-8"` });
}
