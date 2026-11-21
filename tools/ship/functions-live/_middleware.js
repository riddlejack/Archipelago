// Production's middleware (November 21, 2026): the films' and sounds' byte ranges (_media-range.js says why), no
// password. tools/ship/deploy.sh production writes the upload's _routes.json so Pages runs Functions only for
// /api/github and the media addresses (*.mp4, *.webm, *.m4a): every other file is served static, with no Function
// invocation counted. A preview deploy replaces this file with tools/ship/functions/_middleware.js (the password,
// then the same ranges).

import { serveWithMediaRange } from './_media-range.js';

export function onRequest({ request, next }) {
  return serveWithMediaRange(request, next);
}
