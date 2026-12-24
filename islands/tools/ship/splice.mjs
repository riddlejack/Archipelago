// Frames drawn again into a kept master (flight-capture.mjs --splice a-b: <master>/splice-a-b/) checked at the seam
// and laid in (Jack, October 30: re-render only from where a fix shows, onto what was recorded). The seam: the first
// kept frame after the splice (b+1) must follow the new frame b as it followed the old (the step between them, the
// mean absolute difference at 320 px wide in grey, within SEAM_K of the old step and of its neighbours'), and the
// spliced run must have no lurch of its own (a step over LURCH_K times its neighbours' median). With --apply, the old
// frames a to b move to <master>/replaced-a-b/ and the new take their place; then intros.mjs <id> --encode-only cuts
// the renditions again and publishes them.
//   node tools/ship/splice.mjs <master dir> <a>-<b> [--apply]
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const [dir, range] = process.argv.slice(2);
const [a, b] = range.split('-').map(Number);
const apply = process.argv.includes('--apply');
const sp = join(dir, `splice-${a}-${b}`);
const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
const n = meta.frames.length;
const f = (d, i) => join(d, `f${String(i).padStart(4, '0')}.jpg`);
for (let i = a; i <= b; i++) if (!existsSync(f(sp, i))) throw new Error(`no ${f(sp, i)}`);
const W = 320;
/** grey at W px wide */
const grey = (file) => execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `scale=${W}:-2:flags=area,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 });
const mad = (x, y) => { let s = 0; for (let k = 0; k < x.length; k++) s += Math.abs(x[k] - y[k]); return s / x.length; };
const median = (v) => { const s = [...v].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
const LURCH_K = 2, SEAM_K = 1.5;
// the run as it will be: new a..b, then the old b+1.. (and the old a-1 before, if any)
const lo = Math.max(0, a - 3), hi = Math.min(n - 1, b + 6);
const frames = [];
for (let i = lo; i <= hi; i++) frames.push(grey(i >= a && i <= b ? f(sp, i) : f(dir, i)));
const steps = frames.slice(1).map((x, k) => mad(frames[k], x));
const lurches = steps.map((s, k) => { const nb = steps.slice(Math.max(0, k - 4), k).concat(steps.slice(k + 1, k + 5)); return s > LURCH_K * median(nb) ? lo + k + 1 : null; }).filter((x) => x !== null);
const out = { seam: null, same: null, lurches };
if (b + 1 < n) {
  const oldB = grey(f(dir, b)), newB = grey(f(sp, b)), next = grey(f(dir, b + 1)), after = grey(f(dir, Math.min(n - 1, b + 2)));
  const across = mad(newB, next), was = mad(oldB, next), then = mad(next, after);
  out.seam = { across: +across.toFixed(3), was: +was.toFixed(3), next: +then.toFixed(3), ok: across <= SEAM_K * Math.max(was, then) };
  out.same = +mad(oldB, newB).toFixed(3); // the new frame b against the old (0: identical)
}
const ok = (!out.seam || out.seam.ok) && !lurches.length;
console.log(`${dir} ${a}-${b}: seam ${JSON.stringify(out.seam)}; new ${b} against old ${b} ${out.same}; lurches ${lurches.length ? lurches.join(',') : 'none'} in ${lo}-${hi}; ${ok ? 'ok' : 'NOT OK'}`);
if (apply) {
  if (!ok) { console.error('not laid in'); process.exit(1); }
  const rep = join(dir, `replaced-${a}-${b}`);
  mkdirSync(rep, { recursive: true });
  for (let i = a; i <= b; i++) { renameSync(f(dir, i), f(rep, i)); copyFileSync(f(sp, i), f(dir, i)); }
  console.log(`laid in: ${b - a + 1} frames (the old in ${rep})`);
}
