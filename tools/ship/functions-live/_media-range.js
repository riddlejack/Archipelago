// Single byte ranges for video and audio, for both deploys (moved here from the preview's password middleware,
// November 21, 2026). Cloudflare Pages ignores Range on static files: a request for bytes=0-1 of a film answers 200
// with the whole file and no Accept-Ranges (tested November 21 on a deploy without the password: 200 every time, a
// 0.4 MB and a 19 MB film alike), and Safari plays a <video> only from 206 answers. So a Pages Function slices them:
//   production  functions-live/_middleware.js, run only for media addresses (_routes.json, written by deploy.sh);
//   preview     functions/_middleware.js, behind its password.
// The underscore keeps this file a module, not a route. Sizes come from media-sizes.json (preview-media-sizes.mjs,
// written from the upload by deploy.sh), because Wrangler's local asset server omits Content-Length; only files in
// that manifest, or answers that carry their length, are sliced.

import mediaSizes from './media-sizes.json';

/** The asset's answer to `request`, as 206 with the bytes asked for when it is a single range of a video or audio
 *  file; else the answer as it is. `cacheControl`, when given, replaces the asset's Cache-Control on 206 and 416. */
export async function serveWithMediaRange(request, next, { cacheControl } = {}) {
  const response = await next();
  if (request.method !== 'GET' || response.status !== 200 || !response.body) return response;

  const range = /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get('Range') ?? '');
  const type = response.headers.get('Content-Type') ?? '';
  const encoding = response.headers.get('Content-Encoding');
  const size = Number(response.headers.get('Content-Length')) || mediaSizes[new URL(request.url).pathname];
  const media = /^(audio|video)\//i.test(type) && (!encoding || encoding === 'identity') && Number.isSafeInteger(size) && size > 0;
  if (!media) return response;
  if (!range) {
    // say so on the whole answer too, so a player knows it may ask for ranges
    const headers = new Headers(response.headers);
    headers.set('Accept-Ranges', 'bytes');
    return new Response(response.body, { status: 200, headers });
  }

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
  if (cacheControl) headers.set('Cache-Control', cacheControl);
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
