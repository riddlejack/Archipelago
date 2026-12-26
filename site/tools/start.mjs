// From a fresh clone to the site in one go: what it is built with, its data, the page, and then it is served. What is there already is not done again.
//   npm start                      all of it
//   npm start -- --port 8081       what comes after -- goes to tools/serve.mjs; --data DIR takes the data from DIR and fetches nothing
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HERE, lacks } from './data.mjs';

const site = fileURLToPath(new URL('..', import.meta.url)), viewer = join(site, '../viewer'), args = process.argv.slice(2);
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 20 || (major === 20 && minor < 19)) { console.error(`This needs Node 20.19 or later, and here is ${process.versions.node}: https://nodejs.org`); process.exit(1); }
const run = (what, args, cwd = site) => { const t = spawnSync(what, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' && what === 'npm' }); if (t.error) console.error(t.error.message); if (t.error || t.status) process.exit(t.status || 1); };
for (const d of [site, viewer]) if (!existsSync(join(d, 'node_modules/.package-lock.json'))) run('npm', ['ci', '--no-audit', '--no-fund'], d);
if (!args.includes('--data')) {
  spawnSync(process.execPath, [join(site, 'tools/data.mjs')], { cwd: site, stdio: 'inherit' });
  if ((await lacks(HERE)).some((l) => l.need)) process.exit(1); // (anything else can be missing: the site starts, and says so)
}
/** When the newest file under these was changed. */
const newest = (...at) => Math.max(...at.map((p) => (statSync(p).isDirectory() ? Math.max(0, ...readdirSync(p).filter((f) => f !== 'node_modules').map((f) => newest(join(p, f)))) : statSync(p).mtimeMs)));
const page = join(site, 'dist/index.html');
if (!existsSync(page) || statSync(page).mtimeMs < newest(join(site, 'src'), join(site, 'index.html'), join(site, 'view.html'), join(site, 'vite.config.ts'), join(viewer, 'src'), join(viewer, 'public'))) run('npm', ['run', 'build']);
run(process.execPath, [join(site, 'tools/serve.mjs'), ...args]);
