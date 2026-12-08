import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [upload, output] = process.argv.slice(2);
if (!upload || !output) throw new Error('usage: preview-media-sizes.mjs <upload> <manifest>');

const sizes = {};
function collect(dir, urlPath) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const url = urlPath + '/' + encodeURIComponent(entry.name);
    if (entry.isDirectory()) collect(path, url);
    else if (entry.isFile() && /\.(mp4|webm|m4a)$/i.test(entry.name)) sizes[url] = statSync(path).size;
  }
}

collect(upload, '');
writeFileSync(output, JSON.stringify(sizes));
