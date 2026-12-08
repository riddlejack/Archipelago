// The islands' intro flights, one line each (flight28, October 28, 2026; Jack asked for an intro flight on every island, four seconds at most, its views copied by him). Each island's flight is recorded by flight-capture.mjs as two masters with margin
// (7680 x 2880 for windows up to 8:3, 7680 x 1920 for those up to 4:1), each at 60 and 72 frames a second, cut into the
// renditions a window crops (flight-capture.mjs, RENDITIONS), and published to site/public/_islands/<id>/intro/ and
// site/src/islands/page/intros.json for the page (intro.ts, behind ?intro=film).
//
//   node tools/ship/intros.mjs [island ...] [--base http://127.0.0.1:4890] [--work <dir>] [--fps 60,72] [--encode-only]
//        [--publish-only] [--again] [--detail max] [--no-cap]
// --encode-only cuts the renditions again from the kept frames (a change of CRF or of RENDITIONS); --publish-only
// publishes what is there. A master whose films are made is kept (a queue stopped part way goes on from there);
// --again records it anyway. Under ISLAND_WAIT_LOCK=1 each capture starts only on a free timing lock (cdp.mjs).
//
// A static build of the site must be served on --base (tools/ship/review-build.sh). Frames are kept in --work (default
// ~/.local/share/archipelago-review/flight-work/intros/<id>/<master>-<fps>/); about 1 GB an island. Once an island's
// line changes, record it again; its old films go.

/** His two lines for each island (the page's own, as C copies them): where the flight starts (the whole island) and
 *  where live control begins. `secs`: the flight's length. null: not chosen yet.
 *  All six are his: High places' of October 28, then all six again on the evening of October 29
 *  (docs/ideation/2026-10-29-islands-review-evening.verbatim.md). Each end is the island's start view (page/starts.ts)
 *  once its intro is recorded. Sand to sea's waits on his pick for Mallorca's extended sea (he may move both ends once that is decided). */
export const INTROS = {
  'high-places': { from: 'high-places 6403.41,2464.86,2956.71 h66.6 p-18.0 f30', to: 'high-places 1994.99,57.47,681.07 h64.7 p-1.1 f30', secs: 4 },
  // `via`: eyes the flight passes between his two, where his straight line between them would go through the island
  // (the path is a centripetal Catmull-Rom through every key: flight-path.mjs); his start and end stay as he gave them
  // (its end his November 5 view, the same eye turned a little left and up: October 29's was 'h-92.5 p-11.5')
  'sand-to-sea': { from: 'sand-to-sea -1321.29,1293.07,-303.81 h-91.8 p-36.4 f30', to: 'sand-to-sea -302.51,219.86,-224.03 h-93.8 p-9.3 f30', secs: 4 },
  abisko: { from: 'abisko -93.16,136.78,259.96 h-19.1 p-24.7 f32', to: 'abisko 4.99,2.87,54.91 h-2.9 p-9.1 f32', secs: 4 },
  // his straight line went through the headland's scanned rock beside his end view (cliff B, 2.45 to 2.9 s); bent west
  // through the gap between the stack and the headland's wall and down its west face, at least 6.6 m from any mesh
  // until the last metres into his view (October 29, the draft's probe: flight-work/bend.mjs)
  australia: { from: 'australia 871.31,461.24,763.99 h49.0 p-22.6 f32', via: ['australia 326.50,32.00,-51.00 h105.0 p-10.0 f32'], to: 'australia 329.03,11.75,-107.11 h120.6 p-6.4 f32', secs: 4 },
  'holy-cities': { from: 'holy-cities -20.01,418.18,744.52 h-0.6 p-29.9 f32', to: 'holy-cities 6.34,2.55,129.02 h9.7 p2.0 f32', secs: 4 },
  wyoming: { from: 'wyoming -44.31,617.51,953.56 h0.1 p-37.5 f32', to: 'wyoming -100.73,-21.71,160.50 h4.4 p-11.5 f32', secs: 4 },
};

/** An island's keys in order: his start, any `via`, his end. */
export const keysOf = (c) => [c.from, ...(c.via ?? []), c.to];

/** THE DETAIL a flight is drawn at (November 6; Jack, November 5, on his 1080p monitor: "the bushes just look like
 *  they're made of a different material entirely"): the live island's own, at the top of its detail rungs (governor.ts
 *  THE DETAIL RUNGS: what an idle Mac's island climbs to; its shadow maps, its antialias), so the film hands over to
 *  the island it shows. Until then max detail (detail.ts, flight-capture.mjs's default): every plant chosen as if the
 *  picture were several times as tall and SMAA in place of MSAA, which drew Mallorca's maquis as a dark speckle without
 *  its flowering shrubs and agaves, and made the films' foliage noise the encoder smeared. */
const DETAIL = ['--detail', 'live', '--extra', '&detailrung=2'];
/** --detail max (November 22, Australia's re-record on the reshaped cliff): the flight at max detail again, as before
 *  November 6. At live detail Australia's master (3840 x 1440, 8:3) ended with the green's plants still off (heath/kit.ts,
 *  APRON_FAR and APRON_SEEN: on only past a larger share of the screen than they stay on at), so the near heath and its
 *  shade came in at the hand-over (intro.mjs's jump 28 levels at 64 x 38, against 4.49 for the max-detail film of
 *  November 6); at 1000 x 600 the same flight ended with them on. Max detail draws them at any distance. */
/** THE CAP (November 22, the launch walk): every rendition under Pages' 25 MiB (flight-capture.mjs --cap), since no
 *  media host serves the larger ones (lib/media.ts, tools/ship/MEDIA-HOST.md) and a published build passes them over
 *  for the next one down: Wyoming's 16:9 2880s were 43 and 38 MB, so his laptop played the 2160 at 1.11x. --no-cap
 *  keeps the old encode (quality over the cap, for a media host). */
const detailOf = (argv) => (argv.includes('--detail') && argv[argv.indexOf('--detail') + 1] === 'max' ? ['--detail', 'max'] : DETAIL);

/** The masters: their window (CSS px at 2: device px are twice) and the buckets they are cut into. */
const MASTERS = [
  { name: 'm1', window: '3840x1440', buckets: '16,20,27' },
  { name: 'm40', window: '3840x960', buckets: '40' },
];

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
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
      // a master already made on these lines (its films encoded) is kept, unless --again: a queue stopped part way
      // starts where it was
      const made = join(out, 'meta.json'), was = existsSync(made) ? JSON.parse(readFileSync(made, 'utf8')) : null;
      if (!encodeOnly && !argv.includes('--again') && was?.films?.length && was.keys?.map((k) => k.line).join('|') === keysOf(c).join('|')) { console.log(`${id} ${m.name} at ${fps} fps: kept`); continue; }
      const args = ['tools/ship/flight-capture.mjs', '--base', base, '--island', id, ...keysOf(c).flatMap((k) => ['--key', k]), '--secs', String(c.secs), '--ramp', '0.3',
        '--window', m.window, '--dpr', '2', '--fps', fps, '--warm', '3', '--sheet', '16', '--cols', '4', '--encode', 'renditions', '--buckets', m.buckets, '--name', 'intro', '--keep', '--out', out, ...detailOf(argv), ...(argv.includes('--no-cap') ? [] : ['--cap', '25']), ...(encodeOnly ? ['--no-capture'] : [])];
      console.log(`${id} ${m.name} at ${fps} fps`);
      const r = spawnSync('node', args, { cwd: ROOT, stdio: 'inherit' });
      if (r.status !== 0) { console.error(`${id} ${m.name} ${fps}: failed`); process.exit(1); }
    }
    const r = spawnSync('node', ['tools/ship/flight-capture.mjs', '--island', id, '--out', dirs[0], '--publish', 'renditions', '--masters', dirs.join(',')], { cwd: ROOT, stdio: 'inherit' });
    if (r.status !== 0) process.exit(1);
  }
}
