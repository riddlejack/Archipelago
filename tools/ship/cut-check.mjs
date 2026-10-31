// The cut upload checked before it goes up (round nine, October 16, 2026; tools/ship/deploy.sh runs it). Fails (exit
// 1) on any of:
//   - a request that failed in the visits made on the cut (fetched.mjs's records in <cutFetched>): an answer of 400 or
//     more, or a network failure, except a request the browser itself gave up on (net::ERR_ABORTED: a page left
//     mid-load for the room, a film's range request let go) for a file the upload has;
//   - a file asked for in the visits made on the whole build (<buildFetched>) that the upload lacks (what a visitor
//     fetched before the cut must still be there);
//   - an exception thrown on the cut that the same island's visit on the whole build did not throw;
//   - a development host (127.0.0.1, localhost with a port) in any shipped page, script, style, JSON, text or XML.
// A media host request (media:<path>, fetched.mjs) is answered from MEDIA_DIR, the files deploy.sh sends to the bucket.
//
//   node tools/ship/cut-check.mjs <upload> <cutFetched> <buildFetched>
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [upload, cutFetched, buildFetched] = process.argv.slice(2);
if (!upload || !cutFetched || !buildFetched) { console.error('usage: cut-check.mjs <upload> <cutFetched> <buildFetched>'); process.exit(2); }

const read = (dir) => Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => [f.replace(/\.json$/, ''), JSON.parse(readFileSync(join(dir, f), 'utf8'))]));
/** the file a same-origin request is answered from, as a static host answers it */
const fileOf = (url) => {
  let p = decodeURIComponent(url.split('?')[0].split('#')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const abs = join(upload, p);
  if (existsSync(abs) && statSync(abs).isDirectory()) return join(abs, 'index.html');
  return abs;
};
const has = (url) => (url.startsWith('media:') ? !!process.env.MEDIA_DIR && existsSync(join(process.env.MEDIA_DIR, decodeURIComponent(url.slice(6).split('?')[0]))) : existsSync(fileOf(url)));

const problems = [];
const cut = read(cutFetched);
const whole = read(buildFetched);
let n = 0;
for (const [id, rec] of Object.entries(cut)) {
  for (const r of rec.requests) {
    n++;
    if (r.failed === 'net::ERR_ABORTED') { if (!has(r.url)) problems.push(`${id}: ${r.url} given up on and not in the upload`); }
    else if (r.failed) problems.push(`${id}: ${r.url} failed (${r.failed})`);
    else if ((r.status ?? 0) >= 400) problems.push(`${id}: ${r.url} answered ${r.status}`);
  }
  const before = new Set(whole[id]?.errors ?? []);
  for (const e of rec.errors ?? []) if (!before.has(e)) problems.push(`${id}: exception on the cut only: ${e}`);
  if (rec.upAt == null) problems.push(`${id}: the island never came up on the cut`);
  if (rec.roomAt == null) problems.push(`${id}: Enter never reached the room on the cut`);
}
for (const [id, rec] of Object.entries(whole)) {
  for (const r of rec.requests) if (!r.failed && (r.status ?? 0) < 400 && !has(r.url)) problems.push(`${id}: ${r.url} fetched on the whole build, not in the upload`);
}

const walk = (d, acc = []) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p, acc); else if (e.isFile()) acc.push(p); } return acc; };
const DEV_HOST = /127\.0\.0\.1|localhost:\d/;
let texts = 0;
for (const f of walk(upload)) {
  if (!/\.(html|js|mjs|css|json|txt|xml|webmanifest)$/.test(f)) continue;
  texts++;
  const t = readFileSync(f, 'utf8');
  const m = t.match(DEV_HOST);
  if (m) problems.push(`dev host in ${f.slice(upload.length)}: …${t.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ')}…`);
}

const uniq = [...new Set(problems)];
console.log(`cut check: ${Object.keys(cut).length} visits, ${n} requests on the cut; ${texts} text files searched for dev hosts; ${uniq.length} problems`);
for (const p of uniq.slice(0, 40)) console.log(`  ${p}`);
if (uniq.length > 40) console.log(`  … and ${uniq.length - 40} more`);
process.exit(uniq.length ? 1 : 0);
