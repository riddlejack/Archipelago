#!/usr/bin/env node
// A PHOTO, AND YOUR OWN AI TO FIND WHERE IT WAS TAKEN, with nothing to copy and nothing to paste. The page opens with the photo in it; the page asks, your Claude looks, and what
// it says reaches the page word by word: with the first place it names the maps are fetched and the copy is begun.
//   node look.mjs photo.jpg [--site https://photocopy.world/] [--model opus] [--effort low] [--second opus] [--no-open] [--port 0]
// Two are asked, who don't hear each other: with a map in hand both look for the corner, and where they agree it is nearly always right. --second none asks only one.
// Everything runs on this computer. The page comes from --site through a small server that only this computer can reach; the photo goes to Claude, by your own account, and to
// nobody else. Claude Code has to be installed and signed in (`claude`). It is given no tools: it can look at the photo and answer, and nothing more.
// For tests: --play FILE has answers read from a file instead, a line of three equals signs between them, --pace so many letters a second after --think seconds; --keep DIR writes down every question with
// its pictures, the answer, and when it came.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const args = process.argv.slice(2), opt = (n, or) => { const i = args.indexOf(`--${n}`); return i < 0 ? or : args[i + 1]; }, flag = (n) => args.includes(`--${n}`);
const file = args[0] && !args[0].startsWith('--') ? resolve(args[0]) : null;
if (!file || !statSync(file, { throwIfNoEntry: false })?.isFile()) { console.error('Which photo? node look.mjs photo.jpg'); process.exit(1); }
const site = new URL(opt('site', 'https://photocopy.world/')), key = randomBytes(16).toString('hex'), t0 = Date.now(), since = () => ((Date.now() - t0) / 1000).toFixed(1);
const KINDS = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.heic': 'image/heic', '.heif': 'image/heif', '.tif': 'image/tiff', '.tiff': 'image/tiff' };

/** One talk with an AI. `say` gives it words and pictures (base64 JPEG or PNG) and hands on what it answers, bit by bit. */
function claude(model) {
  const p = spawn(opt('claude', 'claude'), ['-p', '--model', model, '--effort', opt('effort', 'low'), '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence',
    '--system-prompt', 'You find out where photos were taken. You answer in the form you are asked for, at once and with nothing before it.',
    '--input-format', 'stream-json', '--output-format', 'stream-json', '--include-partial-messages', '--verbose'], { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'inherit'] });
  let rest = '', now = null, gone = null;
  const end = (why) => { gone = why; now?.no(new Error(why)); now = null; };
  p.on('error', (e) => end(e.code === 'ENOENT' ? 'Claude Code is not installed here (the command `claude` was not found).' : String(e.message)));
  p.on('exit', () => end('Claude Code has ended.'));
  p.stdin.on('error', () => undefined);
  p.stdout.setEncoding('utf8').on('data', (d) => {
    const lines = (rest + d).split('\n');
    rest = lines.pop();
    for (const l of lines) {
      let m;
      try { m = JSON.parse(l); } catch { continue; }
      if (m.type === 'stream_event' && m.event?.delta?.type === 'text_delta') now?.hear(m.event.delta.text);
      else if (m.type === 'result') { const { yes, no } = now ?? {}; now = null; if (m.is_error) no?.(new Error(String(m.result ?? 'It gave no answer.'))); else yes?.(); }
    }
  });
  return {
    end: () => p.kill(),
    say: (words, pictures, hear) => new Promise((yes, no) => {
      if (gone) return no(new Error(gone));
      if (now) return no(new Error('It is still answering.'));
      now = { hear, yes, no };
      p.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: [...pictures.map(({ kind, data }) => ({ type: 'image', source: { type: 'base64', media_type: kind, data } })), { type: 'text', text: words }] } })}\n`);
    }),
  };
}
/** Answers from a file, as fast as an AI would give them. */
function played(path) {
  const all = readFileSync(path, 'utf8').split(/^===\n/m), wait = (s) => new Promise((f) => setTimeout(f, 1000 * s)), pace = +opt('pace', 250);
  return { end: () => undefined, say: async (words, pictures, hear) => { const text = all.shift(); if (!text) throw new Error('No more answers in the file.'); await wait(+opt('think', 3)); for (const w of text.match(/\S+\s*/g) ?? []) { await wait(w.length / pace); hear(w); } } };
}

// (they start at once: by the time the page asks, they are there)
const first = opt('model', 'opus'), other = opt('second', first), voices = opt('play') ? opt('play').split(',').map(played) : [first, ...(other === 'none' ? [] : [other])].map(claude);
const kept = opt('keep') ? resolve(opt('keep')) : null;
if (kept) mkdirSync(kept, { recursive: true });
const body = async (q) => { const all = []; let n = 0; for await (const c of q) { if ((n += c.length) > 4e7) throw new Error('too much'); all.push(c); } return JSON.parse(Buffer.concat(all).toString('utf8')); };
const server = createServer(async (q, r) => {
  const { port } = server.address(), u = new URL(q.url, `http://127.0.0.1:${port}`);
  // (only the page this computer has open may ask: no other site, and nobody through a name that leads here)
  if (q.headers.host !== `127.0.0.1:${port}`) { r.writeHead(421); return r.end(); }
  if (u.pathname.startsWith('/look/')) {
    if (q.headers['x-look'] !== key) { r.writeHead(403); return r.end(); }
    if (u.pathname === '/look/photo') { r.writeHead(200, { 'content-type': KINDS[extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': statSync(file).size, 'cache-control': 'no-store' }); return createReadStream(file).pipe(r); }
    if (u.pathname !== '/look/say' || q.method !== 'POST') { r.writeHead(404); return r.end(); }
    try {
      const { voice = 1, words, pictures = [] } = await body(q), from = since(), ai = voices[voice - 1];
      if (!ai) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      const send = (o) => r.write(`data: ${JSON.stringify(o)}\n\n`);
      let first = null, answer = '';
      try { await ai.say(words, pictures, (text) => { first ??= since(); answer += text; send({ text }); }); send({ done: true }); } catch (e) { console.error(e.message); send({ error: e.message }); }
      console.log(`${voice}: asked after ${from} s with ${pictures.length} pictures, first word after ${first ?? '-'} s, answered after ${since()} s`);
      if (kept) {
        const names = pictures.map(({ kind, data }, i) => { const n = `${voice}-${from}-${i}.${kind.split('/')[1]}`; writeFileSync(join(kept, n), Buffer.from(data, 'base64')); return n; });
        appendFileSync(join(kept, 'talk.jsonl'), `${JSON.stringify({ voice, from: +from, first: +first, end: +since(), pictures: names, words, answer })}\n`);
      }
      return r.end();
    } catch { if (!r.headersSent) r.writeHead(400); return r.end(); }
  }
  // everything else is the site's own
  if (q.method !== 'GET' && q.method !== 'HEAD') { r.writeHead(405); return r.end(); }
  const stop = new AbortController();
  r.on('close', () => stop.abort());
  try {
    const head = Object.fromEntries(['range', 'if-none-match', 'accept'].filter((k) => q.headers[k]).map((k) => [k, q.headers[k]]));
    if (head.range) head['accept-encoding'] = 'identity';
    u.searchParams.delete('look'); // (the key is nobody else's business)
    const a = await fetch(new URL(`.${u.pathname}${u.search}`, site), { method: q.method, headers: head, signal: stop.signal });
    const keep = Object.fromEntries([...a.headers].filter(([k]) => !/^(content-encoding|transfer-encoding|connection|keep-alive|set-cookie|strict-transport-security|alt-svc)$/.test(k) && !(k === 'content-length' && a.headers.has('content-encoding'))));
    r.writeHead(a.status, keep);
    if (a.body && q.method === 'GET') await pipeline(Readable.fromWeb(a.body), r); else r.end();
  } catch { if (!r.headersSent) r.writeHead(502); r.end(); }
});
server.listen(+opt('port', 0), '127.0.0.1', () => {
  const at = `http://127.0.0.1:${server.address().port}/?look=${key}${opt('with') ? `&${opt('with')}` : ''}`;
  console.log(at);
  if (!flag('no-open')) { const [cmd, ...more] = process.platform === 'darwin' ? ['open'] : process.platform === 'win32' ? ['cmd', '/c', 'start', ''] : ['xdg-open']; spawn(cmd, [...more, at.replace(/&/g, process.platform === 'win32' ? '^&' : '&')], { stdio: 'ignore', detached: true }).on('error', () => console.log('Open that address in your browser.')).unref(); }
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { for (const v of voices) v.end(); process.exit(0); });
