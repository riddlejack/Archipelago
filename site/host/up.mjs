// Puts the packed site up at Cloudflare (Workers static assets), from any computer that has Node and is signed in there.
//   node up.mjs preview PACK                        a private preview: gate.js stands before every file, and only who has the link it prints gets in
//   node up.mjs public PACK                         says what would go up at photocopy.world (--name another.name for a site of one's own); with --go
//                                                   it is sent, and then anybody can open it
// PACK is the folder that site/tools/pack.mjs made or that comes out of Photocopy.zip; "Finished places" is found when it lies beside it.
//   --dry   lays everything out, lets wrangler check it and sends nothing
// Sign in once: npx wrangler@4 login (a page opens in the browser: press Allow). The preview's key is made here and kept in ~/.photocopy/preview.json.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import { copyFile, link, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WRANGLER = 'wrangler@4.177.0', MOST = 20000, LARGEST = 25 * 1024 * 1024; // files, and bytes of one, on the free plan
const here = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), has = (n) => args.includes(`--${n}`), end = (s) => { console.error(s); process.exit(1); };
const name = has('name') ? args[args.indexOf('--name') + 1] : 'photocopy.world', [what, pack] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--name');
if (!['preview', 'public'].includes(what) || !pack) end('node up.mjs preview PACK, or node up.mjs public PACK [--go]');
if (what === 'public' && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(name)) end('That is no name for a site: --name photocopy.world');
const wrangler = (a, o = {}) => spawnSync('npx', ['--yes', WRANGLER, ...a], { cwd: here, stdio: 'inherit', shell: process.platform === 'win32', ...o, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', ...o.env } });

// one at a time: whoever starts it again while it runs is told so, and nothing is sent twice
const home = join(homedir(), '.photocopy'), lock = join(home, 'up.lock');
await mkdir(home, { recursive: true });
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
for (let i = 0; ; i++) {
  if (await writeFile(lock, String(process.pid), { flag: 'wx' }).then(() => true, () => false)) break;
  const pid = Number(await readFile(lock, 'utf8').catch(() => ''));
  if (i || !pid || alive(pid)) end(`It is running already${pid ? ` (process ${pid})` : ''}: let that one finish. If none is, delete ${lock}`);
  await rm(lock, { force: true }); // (left by one that was stopped)
}
process.on('exit', () => rmSync(lock, { force: true }));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));

// everything a host serves, in one folder: linked, not copied, so it takes no room
const root = resolve(pack), out = resolve(here, '../out/site');
if (!(await stat(join(root, 'site/index.html')).catch(() => null))) end(`${root} is no pack: there is no site/index.html in it`);
const beside = [];
for (const e of await readdir(dirname(root), { withFileTypes: true })) {
  const at = join(dirname(root), e.name);
  if (e.isDirectory() && e.name.startsWith('Finished places')) beside.push({ at, made: (await stat(join(at, 'worlds/index.json')).catch(() => null))?.mtimeMs ?? 0 });
}
beside.sort((a, b) => a.made - b.made);
await rm(out, { recursive: true, force: true });
let count = 0, bytes = 0;
const lay = async (from, to) => {
  await mkdir(to, { recursive: true });
  for (const e of await readdir(from, { withFileTypes: true })) {
    const a = join(from, e.name), b = join(to, e.name);
    if (e.isDirectory()) { await lay(a, b); continue; }
    if (!e.isFile() || e.name === '.DS_Store' || e.name.startsWith('._')) continue;
    const { size } = await stat(a);
    if (size > LARGEST) end(`${a} is ${(size / 1048576).toFixed(1)} MB; Cloudflare takes files of up to 25`);
    if (await stat(b).catch(() => null)) await rm(b); else { count++; }
    bytes += size;
    await link(a, b).catch(() => copyFile(a, b));
  }
};
await lay(join(root, 'site'), out);
for (const f of beside) await lay(f.at, out); // (the newest last, so that its list of places counts)
await rm(join(out, '_headers'), { force: true });
await copyFile(join(here, '_headers'), join(out, '_headers'));
const worlds = JSON.parse(await readFile(join(out, 'worlds/index.json'), 'utf8').catch(() => '[]'));
console.log(`${count} files, ${(bytes / 1e6).toFixed(0)} MB, ${worlds.length} finished places${worlds.length ? `: ${worlds.map((w) => w.name).join(', ')}` : ' (is "Finished places" missing beside the pack?)'}`);
let small = 0;
for (const w of worlds) small += JSON.parse(await readFile(join(out, w.path, 'world.json'), 'utf8')).halves?.length ? 1 : 0;
if (small < worlds.length) console.log(`Only ${small} of them have the small pictures for phones: lay "Finished places for phones" beside the pack too`);
if (count > MOST) end(`Cloudflare's free plan takes ${MOST} files`);

if (what === 'public') { // chats and feeds show the picture of a link only from a whole address
  const at = join(out, 'index.html'), html = await readFile(at, 'utf8'), site = `https://${name}`;
  const tags = [`<link rel="canonical" href="${site}/">`, `<meta property="og:url" content="${site}/">`, `<meta property="og:image" content="${site}/card.jpg">`, '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">'];
  if (!html.includes('</head>')) end('index.html has no head');
  await rm(at); // (it is a link to the pack's own)
  await writeFile(at, html.replace(/<meta property="og:(url|image|image:width|image:height)" content="[^"]*">\s*/g, '').replace('</head>', `${tags.join('\n')}\n</head>`));
  if (!has('go') && !has('dry')) { console.log(`\nNothing was sent. With --go this becomes public at ${site} and https://www.${name}, for everybody.`); process.exit(0); }
}

const kept = join(home, 'preview.json'), send = ['deploy', '-c', what === 'public' ? 'wrangler.public.jsonc' : 'wrangler.jsonc'];
let key = '';
if (what === 'preview') {
  key = JSON.parse(await readFile(kept, 'utf8').catch(() => '{}')).KEY ?? '';
  if (key.length < 20) { key = randomBytes(18).toString('base64url'); await writeFile(kept, JSON.stringify({ KEY: key }), { mode: 0o600 }); }
  send.push('--secrets-file', kept);
} else send.push('--domain', name, '--domain', `www.${name}`);
if (has('dry')) process.exit(wrangler([...send, '--dry-run', '--outdir', join(tmpdir(), 'photocopy-dry')]).status ?? 1);

const who = wrangler(['whoami'], { stdio: 'pipe', encoding: 'utf8' });
if (who.status || /not authenticated/i.test(`${who.stdout}${who.stderr}`)) end(`Not signed in at Cloudflare yet. Run this, and press Allow on the page that opens:\n  npx ${WRANGLER} login`);
const told = join(tmpdir(), `photocopy-up-${process.pid}.ndjson`);
if (wrangler(send, { env: { WRANGLER_OUTPUT_FILE_PATH: told } }).status) end('It did not go up. What is there now stays as it was.');
const lines = (await readFile(told, 'utf8').catch(() => '')).split('\n').filter(Boolean).map((l) => JSON.parse(l)), went = lines.find((l) => l.type === 'deploy');
await rm(told, { force: true });
const base = what === 'public' ? `https://${name}` : went?.targets?.map((t) => (t.startsWith('http') ? t : `https://${t}`)).find((t) => t.includes('workers.dev'));
if (!base) end('It is up, but wrangler did not say where: look above for its address');

// is it really there, and is the door shut?
const pass = {}, ask = (p) => fetch(base + p, { redirect: 'manual', headers: pass }), faults = [];
const must = async (p, want, why) => { let r; for (let i = 0; i < 20; i++) { r = await ask(p).catch(() => null); if (r?.status === want) return r; await new Promise((f) => setTimeout(f, 3000)); } faults.push(`${p.replace(key || '\0', 'KEY')} answers ${r?.status ?? 'nothing'}, not ${want}: ${why}`); return r; };
if (what === 'preview') {
  await must('/', 403, 'the door is open to everybody');
  await must('/worlds/index.json', 403, 'the door is open to everybody');
  pass.cookie = (await must(`/?key=${key}`, 303, 'the link does not open the door'))?.headers.get('set-cookie')?.split(';')[0] ?? '';
}
await must('/', 200, 'the front page');
await must('/data/kits/index.json', 200, 'the rough copies');
for (const w of worlds) await must(`/${w.path}world.json`, 200, w.name);
if (faults.length) end(`It is up, but not as it should be:\n  ${faults.join('\n  ')}`);
console.log(what === 'public' ? `\nPublic now: ${base}` : `\nUp, and shut to everybody without this link:\n${base}/?key=${key}`);
