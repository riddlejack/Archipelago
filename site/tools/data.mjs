// The site's data: what each region's houses, trees and streets look like, the place search, the famous sights. It is too large for the repository, so it comes as a few
// archives of a release (data.json says which, how large they are and what each is checked against).
//   node tools/data.mjs [DATA] [--only region,sights] [--from FOLDER_OR_ADDRESS]     fetches what DATA (site/data) lacks and unpacks it there
//   node tools/data.mjs [DATA] --check                                               only says what is missing, and what does not work without it
//   node tools/data.mjs DATA --pack OUT                                              makes the archives and prints what belongs in data.json (needs GNU tar)
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const HERE = fileURLToPath(new URL('../data', import.meta.url));
const list = JSON.parse(await readFile(new URL('../data.json', import.meta.url), 'utf8'));
const MB = (n) => `${Math.round(n / 1e6)} MB`;
const readJson = (f) => readFile(f, 'utf8').then(JSON.parse, () => null);

/** What DATA lacks: `{ name, need, lost }`, `need` where no place can be drawn without it, `lost` what a visitor goes without. */
export async function lacks(data) {
  const out = [];
  for (const p of [...list.packs, ...list.apart]) {
    const gone = p.has.filter((f) => !existsSync(join(data, f)));
    if (gone.length) out.push({ name: p.name, need: !!p.need, lost: p.lost, gone, fetched: !!p.sha256 || !!p.tool });
  }
  // a kit that the index doesn't name is never asked for: its towns get another region's houses, and nothing says so
  const index = await readJson(join(data, 'kits/index.json'));
  if (index) {
    const known = new Set(index.kits.map((k) => `${k.id}.json`)), there = new Set(await readdir(join(data, 'kits')));
    const unnamed = [...there].filter((f) => f.endsWith('.json') && f !== 'index.json' && !known.has(f)), absent = [...known].filter((f) => !there.has(f));
    if (unnamed.length) out.push({ name: 'kits/index.json', need: false, lost: `${unnamed.length} kits are not in the index and will not be used (${unnamed.slice(0, 3).join(', ')}): python -m photocopy.kits index --out ${data}`, gone: unnamed, fetched: false });
    if (absent.length) out.push({ name: 'kits', need: true, lost: `the index names ${absent.length} kits that are not there (${absent.slice(0, 3).join(', ')}), and places there cannot be drawn`, gone: absent, fetched: true });
  }
  return out;
}

/** The same in words, for whoever starts the site. */
export function told(all) {
  if (!all.length) return 'All of the site\u2019s data is there.';
  const line = (l) => `  ${l.need ? 'NEEDED ' : 'missing'}  ${l.name}: ${l.lost}`;
  return [`The site\u2019s data is not complete:`, ...all.map(line), ...(all.some((l) => l.fetched) ? ['Fetch it with:  npm run data   (in the folder site/)'] : [])].join('\n');
}

async function fetched(from, name, bytes, sum, to) {
  const local = !/^https?:/.test(from), hash = createHash('sha256');
  let n = 0, said = 0;
  const count = new Transform({ transform(b, _, next) { hash.update(b); n += b.length; if (process.stdout.isTTY ? Date.now() - said > 200 : n - said > 1e8) { said = process.stdout.isTTY ? Date.now() : n; process.stdout.write(`${process.stdout.isTTY ? '\r' : ''}  ${name}: ${MB(n)} of ${MB(bytes)}${process.stdout.isTTY ? '' : '\n'}`); } next(null, b); } });
  let body;
  if (local) body = createReadStream(join(from, name));
  else {
    const r = await fetch(`${from.replace(/\/$/, '')}/${name}`);
    if (!r.ok) throw Object.assign(new Error(`${r.status} for ${r.url}`), { final: r.status === 404 });
    body = Readable.fromWeb(r.body);
  }
  await pipeline(body, count, createWriteStream(to));
  if (process.stdout.isTTY) process.stdout.write('\r\x1b[K');
  if (hash.digest('hex') !== sum) throw new Error(`${name} arrived damaged (${n} of ${bytes} bytes)`);
}

async function get(data, only, from) {
  await mkdir(data, { recursive: true });
  const mark = join(data, '.packs.json'), have = (await readJson(mark)) ?? {}, bad = [];
  for (const p of list.packs) try {
    if (only && !only.includes(p.name)) continue;
    if (have[p.name] === p.sha256 && p.has.every((f) => existsSync(join(data, f)))) { console.log(`${p.name}: there already`); continue; }
    if (!have[p.name] && p.has.every((f) => existsSync(join(data, f)))) { console.log(`${p.name}: something of your own is there, left as it is`); continue; }
    console.log(`${p.name}: ${p.what} (${MB(p.bytes)})`);
    const part = join(data, `.${p.file}.part`);
    for (let go = 1; ; go++) {
      try { await fetched(from ?? list.from, p.file, p.bytes, p.sha256, part); break; } catch (e) {
        await rm(part, { force: true });
        if (go > 3 || e.final || e.code === 'ENOENT') throw new Error(`${p.name} could not be fetched: ${e.message}${e.cause ? ` (${e.cause.message ?? e.cause.code})` : ''}`);
        console.log(`  ${e.message}; again`);
        await new Promise((f) => setTimeout(f, 2000 * go));
      }
    }
    const t = spawnSync('tar', ['-xzf', `.${p.file}.part`], { cwd: data, stdio: ['ignore', 'inherit', 'inherit'] }); // (macOS, Linux and Windows 10 all have it)
    await rm(part, { force: true });
    if (t.error || t.status) throw new Error(`${p.name} could not be unpacked${t.error ? `: ${t.error.message}` : ''}`);
    have[p.name] = p.sha256;
    await writeFile(mark, JSON.stringify(have));
  } catch (e) { bad.push(e.message); } // (the others may come all the same)
  if (!only || only.includes('lineup')) {
    const t = spawnSync(process.execPath, [fileURLToPath(new URL('network.mjs', import.meta.url)), data], { stdio: ['ignore', 'inherit', 'pipe'] });
    if (t.status) bad.push(`lineup could not be fetched: ${/Error: (.*)/.exec(String(t.stderr))?.[1] ?? 'no answer'}`);
  }
  if (bad.length) { console.error(bad.join('\n')); process.exitCode = 1; }
}

async function pack(data, out) {
  await mkdir(out, { recursive: true });
  const credits = new URL('../credits/', import.meta.url); // (whose work it is goes along with it)
  for (const f of await readdir(credits)) await copyFile(new URL(f, credits), join(data, f.slice(0, -4), 'CREDITS.txt'));
  for (const p of list.packs) {
    const to = join(out, p.file), t = spawnSync('tar', ['--sort=name', '--owner=0', '--group=0', '--numeric-owner', '--mtime=2026-01-01', '--mode=u=rwX,go=rX', '-C', data, '--exclude=church.bin', '--use-compress-program=gzip -n', '-cf', to, ...p.holds], { stdio: ['ignore', 'inherit', 'inherit'] });
    if (t.status) throw new Error(`${p.file}: tar failed`);
    const hash = createHash('sha256');
    for await (const b of createReadStream(to)) hash.update(b);
    console.log(`"${p.name}": "bytes": ${(await stat(to)).size}, "sha256": "${hash.digest('hex')}"`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2), arg = (n) => { const i = args.indexOf(`--${n}`); return i < 0 ? null : args.splice(i, 2)[1] ?? ''; }, only = arg('only')?.split(','), from = arg('from'), out = arg('pack'), check = args.includes('--check'), data = resolve(args.find((a) => !a.startsWith('--')) ?? HERE);
  const odd = only?.filter((n) => n !== 'lineup' && !list.packs.some((p) => p.name === n));
  try {
    if (odd?.length) throw new Error(`there is no ${odd.join(', ')}; there are ${[...list.packs.map((p) => p.name), 'lineup'].join(', ')}`);
    if (out) await pack(data, resolve(out));
    else {
      if (!check) await get(data, only, from);
      const l = await lacks(data);
      console.log(told(only ? l.filter((q) => only.includes(q.name)) : l));
      if (check && l.some((q) => q.need)) process.exitCode = 1;
    }
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
