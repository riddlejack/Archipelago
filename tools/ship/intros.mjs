// The islands' intro flights, one line each (flight28, October 28, 2026; Jack asked for an intro flight on every island, four seconds at most, its views copied by him). Each island's flight is recorded by flight-capture.mjs as two masters with margin
// (7680 x 2880 for windows up to 8:3, 7680 x 1920 for those up to 4:1), each at 60 and 72 frames a second, cut into the
// renditions a window crops (flight-capture.mjs, RENDITIONS), and published to site/public/_islands/<id>/intro/ and
// site/src/islands/page/intros.json for the page (intro.ts, behind ?intro=film).
//
//   node tools/ship/intros.mjs [island ...] [--base http://127.0.0.1:4890] [--work <dir>] [--fps 60,72] [--encode-only]
//        [--publish-only]
// --encode-only cuts the renditions again from the kept frames (a change of CRF or of RENDITIONS); --publish-only
// publishes what is there.
//
// A static build of the site must be served on --base (tools/ship/review-build.sh). Frames are kept in --work (default
// ~/.local/share/archipelago-review/flight-work/intros/<id>/<master>-<fps>/); about 1 GB an island. Once an island's
// line changes, record it again; its old films go.

/** His two lines for each island (the page's own, as C copies them): where the flight starts (the whole island) and
 *  where live control begins. `secs`: the flight's length. null: not chosen yet. */
export const INTROS = {
  'high-places': { from: 'high-places 5434.49,1772.48,3678.13 h57.3 p-13.5 f30', to: 'high-places 2336.97,152.37,910.33 h66.9 p0.9 f30', secs: 4 },
  'sand-to-sea': null,
  abisko: null,
  australia: null,
  'holy-cities': null,
  wyoming: null,
};

/** The masters: their window (CSS px at 2: device px are twice) and the buckets they are cut into. */
const MASTERS = [
  { name: 'm1', window: '3840x1440', buckets: '16,20,27' },
  { name: 'm40', window: '3840x960', buckets: '40' },
];

import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// run as a script (not imported for INTROS): compared as URLs, since the repository's path has a space
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const argv = process.argv.slice(2);
  const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i < 0 ? fallback : argv[i + 1]; };
  const ids = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
  const base = opt('base', 'http://127.0.0.1:4890');
  const work = opt('work', join(homedir(), '.local/share/archipelago-review/flight-work/intros'));
  const rates = opt('fps', '60,72').split(',');
  const only = argv.includes('--publish-only');
  const encodeOnly = argv.includes('--encode-only');
  for (const id of ids.length ? ids : Object.keys(INTROS)) {
    const c = INTROS[id];
    if (!c) { console.log(`${id}: no lines yet`); continue; }
    const dirs = [];
    for (const m of MASTERS) for (const fps of rates) {
      const out = join(work, id, `${m.name}-${fps}`);
      dirs.push(out);
      if (only) continue;
      const args = ['tools/ship/flight-capture.mjs', '--base', base, '--island', id, '--key', c.from, '--key', c.to, '--secs', String(c.secs), '--ramp', '0.3',
        '--window', m.window, '--dpr', '2', '--fps', fps, '--warm', '3', '--sheet', '16', '--cols', '4', '--encode', 'renditions', '--buckets', m.buckets, '--name', 'intro', '--keep', '--out', out, ...(encodeOnly ? ['--no-capture'] : [])];
      console.log(`${id} ${m.name} at ${fps} fps`);
      const r = spawnSync('node', args, { cwd: ROOT, stdio: 'inherit' });
      if (r.status !== 0) { console.error(`${id} ${m.name} ${fps}: failed`); process.exit(1); }
    }
    const r = spawnSync('node', ['tools/ship/flight-capture.mjs', '--island', id, '--out', dirs[0], '--publish', 'renditions', '--masters', dirs.join(',')], { cwd: ROOT, stdio: 'inherit' });
    if (r.status !== 0) process.exit(1);
  }
}
