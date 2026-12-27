// What the site says when its data is missing (site/tools/data.mjs, site/data.json): never nothing. node tests/site-data.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lacks, told } from '../site/tools/data.mjs';
let bad = 0;
const is = (what, ok) => { if (!ok) bad++; console.log(ok ? 'good' : 'BAD ', what); };
const { packs, apart } = JSON.parse(readFileSync(new URL('../site/data.json', import.meta.url), 'utf8')), all = [...packs, ...apart], tool = fileURLToPath(new URL('../site/tools/data.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'site-data-'));
try {
  is('every piece says what is lost without it, and by which files it is known', all.every((p) => p.lost && p.has.length));
  is('every pack has its size and its sum', packs.every((p) => p.bytes > 0 && /^[0-9a-f]{64}$/.test(p.sha256)));
  const none = await lacks(dir);
  is('an empty folder lacks all of them', none.length === all.length);
  is('and that is told, each with what does not work', all.every((p) => told(none).includes(p.lost)));
  const check = spawnSync(process.execPath, [tool, dir, '--check'], { encoding: 'utf8' });
  is('--check fails there', check.status === 1);
  const gone = spawnSync(process.execPath, [tool, dir, '--only', 'reading', '--from', join(dir, 'nowhere')], { encoding: 'utf8' });
  is('a pack that cannot be had is an error', gone.status !== 0 && (gone.stderr + gone.stdout).includes('reading'));
  writeFileSync(join(dir, 'reading.tar.gz'), 'not the pack');
  const wrong = spawnSync(process.execPath, [tool, join(dir, 'to'), '--only', 'reading', '--from', dir], { encoding: 'utf8' });
  is('one that is damaged is not unpacked', wrong.status !== 0 && (await lacks(join(dir, 'to'))).some((l) => l.name === 'reading'));
  for (const p of all) for (const f of p.has) { const at = join(dir, 'full', f); mkdirSync(dirname(at), { recursive: true }); if (/\.\w+$/.test(f)) writeFileSync(at, f === 'kits/index.json' ? '{"kits":[]}' : 'x'); else { mkdirSync(at, { recursive: true }); writeFileSync(join(at, 'x'), 'x'); } }
  const full = await lacks(join(dir, 'full'));
  is('a full folder lacks nothing', !full.length);
  if (full.length) console.log(full);
} finally { rmSync(dir, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);
