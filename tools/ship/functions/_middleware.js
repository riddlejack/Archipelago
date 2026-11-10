// The preview's password: a Pages Function in front of every request of a preview deploy (tools/ship/deploy.sh
// preview copies this folder to <work>/preview/functions, beside the upload, and runs Wrangler from there: Wrangler
// compiles ./functions of the folder it runs in, never a folder inside the upload). A production deploy carries none.
//
// HTTP Basic auth, one user and one password, both read from the Pages project's preview environment:
//   PREVIEW_USER, PREVIEW_PASSWORD (encrypted secrets in the Preview environment)
// Without both set, nothing is served (503). A wrong or missing credential answers 401 with WWW-Authenticate, so the
// browser asks once and then sends the credential with every request of the origin (the islands' data, the bundles,
// the photographs and the films' range requests included). Admitted requests go on to the static files.
// Pages ignores Range on static assets, so the preview serves single byte ranges for video and audio here.
// /robots.txt alone is answered without the credential (it disallows everything on a preview).

import mediaSizes from './media-sizes.json';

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

async function serveWithMediaRange(request, next) {
  const response = await next();
  if (request.method !== 'GET' || response.status !== 200 || !response.body) return response;

  const range = /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get('Range') ?? '');
  if (!range) return response;
  const type = response.headers.get('Content-Type') ?? '';
  const encoding = response.headers.get('Content-Encoding');
  // Wrangler's local asset server omits Content-Length. The manifest is generated from this exact upload.
  const size = Number(response.headers.get('Content-Length')) || mediaSizes[new URL(request.url).pathname];
  if (!/^(audio|video)\//i.test(type) || (encoding && encoding !== 'identity') ||
      !Number.isSafeInteger(size) || size <= 0) return response;

  const ifRange = request.headers.get('If-Range');
  const etag = response.headers.get('ETag');
  if (ifRange && !(etag?.startsWith('"') && ifRange === etag) &&
      ifRange !== response.headers.get('Last-Modified')) return response;

  const [, first, last] = range;
  if ((!first && !last) || (first && last && Number(last) < Number(first))) return response;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  const headers = new Headers(response.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'private, no-store');
  headers.delete('Content-Length');
  if (start >= size) {
    await response.body.cancel();
    headers.set('Content-Range', `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }

  const reader = response.body.getReader();
  let offset = 0;
  const slice = new ReadableStream({
    async pull(controller) {
      while (offset <= end) {
        const { value, done } = await reader.read();
        if (done) throw new Error('Media asset ended before the requested range');
        const chunkStart = offset;
        offset += value.byteLength;
        if (offset <= start) continue;
        controller.enqueue(value.subarray(Math.max(0, start - chunkStart), end + 1 - chunkStart));
        if (offset > end) {
          controller.close();
          await reader.cancel().catch(() => {});
        }
        return;
      }
    },
    cancel(reason) { return reader.cancel(reason); },
  });
  const { readable, writable } = new FixedLengthStream(end - start + 1);
  // The readable side propagates write errors to the client.
  slice.pipeTo(writable).catch(() => {});
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  return new Response(readable, { status: 206, headers });
}

export async function onRequest({ request, env, next }) {
  if (new URL(request.url).pathname === '/robots.txt') return next();
  const user = env.PREVIEW_USER;
  const password = env.PREVIEW_PASSWORD;
  if (!user || !password) return plain(503, 'This preview has no password set.\n');
  const c = credential(request.headers.get('Authorization'));
  if (c) {
    const [okUser, okPassword] = await Promise.all([same(c[0], user), same(c[1], password)]);
    if (okUser && okPassword) return serveWithMediaRange(request, next);
  }
  return plain(401, 'This preview needs a password.\n', { 'WWW-Authenticate': `Basic realm="${REALM}", charset="UTF-8"` });
}
